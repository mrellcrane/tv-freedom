/**
 * Shared Google Photos album extractor + on-demand EXIF GPS reverse geocoder
 * for TV Freedom's "My Photos" display mode.
 *
 * Security:
 *  - Strictly allowlists `photos.app.goo.gl` and `photos.google.com` HTTPS URLs only (prevents SSRF).
 *  - Per-photo EXIF lookup strictly allowlists `https://lh3.googleusercontent.com/pw/...` only.
 *  - Album URL is stored privately in Cloudflare Durable Object storage (never in git).
 *  - Served only via authenticated `/my-photos.json` and `/my-photo-meta.json`
 *    (HMAC-scoped device token or iPhone session cookie).
 */

export interface PersonalPhotoItem {
  url: string;
  base: string;
  width: number;
  height: number;
  portrait: boolean;
  dateLabel: string;
  location: string;
  mediaType?: "video";
  videoUrls?: string[];
  durationSec?: number;
}

export interface PersonalPhotosFeed {
  ok: boolean;
  configured: boolean;
  albumTitle: string;
  count: number;
  videoCount?: number;
  totalReported?: number;
  pagesFetched?: number;
  truncated?: boolean;
  paginationError?: string;
  items: PersonalPhotoItem[];
  updatedAt: string;
  error?: string;
}

const GOOGLE_PHOTOS_URL_RE =
  /^https:\/\/(photos\.app\.goo\.gl\/[A-Za-z0-9_-]{4,64}|photos\.google\.com\/share\/[A-Za-z0-9_?=&%-]{8,256})$/;
const LH3_BASE_RE = /^https:\/\/lh3\.googleusercontent\.com\/pw\/[A-Za-z0-9_-]{16,260}$/;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MAX_PHOTOS = 10000;
const MAX_PAGES = 40; // Initial HTML + up to 39 snAcKc RPC calls (stays safely under CF Workers 50-subrequest limit)
const FEED_CACHE_TTL_MS = 10 * 60 * 1000;

const feedCache = new Map<string, { expiresAt: number; feed: PersonalPhotosFeed }>();

export function isValidGooglePhotosUrl(raw: string): boolean {
  return GOOGLE_PHOTOS_URL_RE.test(raw.trim());
}

export function isValidGooglePhotoBase(raw: string): boolean {
  return LH3_BASE_RE.test(raw.trim());
}

function cleanAlbumTitle(raw: string): string {
  const s = raw
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .trim();
  // Strip trailing " · Aug 26, 2011 – Dec 27, 2026" date range if present for a cleaner TV caption
  const dotIdx = s.indexOf(" · ");
  const clean = dotIdx > 0 ? s.slice(0, dotIdx).trim() : s;
  return clean || "My Photos";
}

function formatPhotoDate(utcMs: number, tzOffsetMs: number): string {
  if (!Number.isFinite(utcMs) || utcMs < 631152000000 || utcMs > 4102444800000) return "";
  const tz = Number.isFinite(tzOffsetMs) && Math.abs(tzOffsetMs) <= 50400000 ? tzOffsetMs : 0;
  const d = new Date(utcMs + tz);
  const mon = MONTHS[d.getUTCMonth()];
  const day = d.getUTCDate();
  const yr = d.getUTCFullYear();
  return `${mon} ${day}, ${yr}`;
}

function extractEntryExtensions(entry: unknown[]): Record<string, unknown> | null {
  for (let i = entry.length - 1; i >= 2; i--) {
    const candidate = entry[i];
    if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) {
      return candidate as Record<string, unknown>;
    }
  }
  return null;
}

function buildVideoStreamUrls(base: string, width: number, height: number): string[] {
  const shortSide = Math.min(width, height);
  if (shortSide >= 1080) {
    return [`${base}=m37`, `${base}=m22`, `${base}=m18`];
  }
  if (shortSide >= 720) {
    return [`${base}=m22`, `${base}=m18`];
  }
  return [`${base}=m18`];
}

function appendItemsFromList(
  list: unknown[],
  albumTitle: string,
  seen: Set<string>,
  out: PersonalPhotoItem[]
): number {
  let added = 0;
  for (const entry of list) {
    if (out.length >= MAX_PHOTOS) break;
    if (!Array.isArray(entry) || !Array.isArray(entry[1])) continue;
    const media = entry[1] as unknown[];
    const base = typeof media[0] === "string" ? media[0] : "";
    const w = Number(media[1]);
    const h = Number(media[2]);
    if (!isValidGooglePhotoBase(base) || seen.has(base) || !Number.isFinite(w) || !Number.isFinite(h) || w < 300 || h < 300) {
      continue;
    }
    seen.add(base);
    const portrait = h > w;
    const sizedUrl = portrait ? `${base}=w1600-h1440` : `${base}=w2560-h1440`;
    const ts = typeof entry[2] === "number" ? entry[2] : NaN;
    const tz = typeof entry[4] === "number" ? entry[4] : 0;

    // Extension 76647426 = real video metadata ([durationMs, ...]).
    // Extension 146008172 = iPhone Live Photo / Motion Photo (intentionally kept as crisp still photo).
    const ext = extractEntryExtensions(entry);
    const videoExt = ext && Array.isArray(ext["76647426"]) ? (ext["76647426"] as unknown[]) : null;
    const isLivePhoto = Boolean(ext && ext["146008172"]);
    const isVideo = Boolean(videoExt && !isLivePhoto);
    const rawDurMs = isVideo && videoExt && typeof videoExt[0] === "number" ? videoExt[0] : NaN;
    const durationSec = Number.isFinite(rawDurMs) && rawDurMs > 0 ? Math.max(1, Math.round(rawDurMs / 1000)) : undefined;

    out.push({
      url: sizedUrl,
      base,
      width: w,
      height: h,
      portrait,
      dateLabel: formatPhotoDate(ts, tz),
      location: albumTitle,
      ...(isVideo
        ? {
            mediaType: "video" as const,
            videoUrls: buildVideoStreamUrls(base, w, h),
            ...(durationSec !== undefined ? { durationSec } : {}),
          }
        : {}),
    });
    added++;
  }
  return added;
}

interface InitDataResult {
  items: PersonalPhotoItem[];
  seen: Set<string>;
  nextPageToken: string;
  albumMediaKey: string;
  authKey: string;
  totalReported?: number;
}

function extractItemsFromInitData(html: string, albumTitle: string): InitDataResult {
  const items: PersonalPhotoItem[] = [];
  const seen = new Set<string>();
  const blockRe = /AF_initDataCallback\(\{key:\s*'([^']+)'[\s\S]*?data:([\s\S]*?),\s*sideChannel:/g;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(html)) !== null) {
    if (!m[2].includes("lh3.googleusercontent.com/pw/")) continue;
    try {
      const parsed = JSON.parse(m[2]) as unknown[];
      if (!Array.isArray(parsed)) continue;
      const list =
        Array.isArray(parsed[1]) && parsed[1].length > 0 && Array.isArray((parsed[1] as unknown[])[0])
          ? (parsed[1] as unknown[])
          : (parsed.find((x) => Array.isArray(x) && x.length > 0 && Array.isArray((x as unknown[])[0])) as
              | unknown[]
              | undefined);
      if (!Array.isArray(list)) continue;
      appendItemsFromList(list, albumTitle, seen, items);
      if (items.length > 0) {
        const nextPageToken = typeof parsed[2] === "string" ? parsed[2].trim() : "";
        const albumMeta = Array.isArray(parsed[3]) ? (parsed[3] as unknown[]) : null;
        const albumMediaKey = albumMeta && typeof albumMeta[0] === "string" ? albumMeta[0].trim() : "";
        const authKey = albumMeta && typeof albumMeta[19] === "string" ? albumMeta[19].trim() : "";
        const totalReported =
          albumMeta && typeof albumMeta[21] === "number" && Number.isFinite(albumMeta[21]) ? albumMeta[21] : undefined;
        return { items, seen, nextPageToken, albumMediaKey, authKey, totalReported };
      }
    } catch {
      // Fall through to next block or regex fallback
    }
  }
  return { items, seen, nextPageToken: "", albumMediaKey: "", authKey: "" };
}

interface WizData {
  fSid: string;
  bl: string;
  at: string;
}

function extractWizData(html: string): WizData {
  const fSid = (html.match(/"FdrFJe"\s*:\s*"([^"]+)"/) || [])[1] || "";
  const bl = (html.match(/"cfb2h"\s*:\s*"([^"]+)"/) || [])[1] || "";
  const at = (html.match(/"SNlM0e"\s*:\s*"([^"]+)"/) || [])[1] || "";
  return { fSid, bl, at };
}

function extractCookieHeader(headers: Headers): string {
  const rawList: string[] = [];
  const getSetCookie = (headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  if (typeof getSetCookie === "function") {
    rawList.push(...getSetCookie.call(headers));
  } else {
    const single = headers.get("set-cookie");
    if (single) rawList.push(single);
  }
  const pairs: string[] = [];
  for (const raw of rawList) {
    const pair = raw.split(";")[0]?.trim();
    if (pair && pair.includes("=")) pairs.push(pair);
  }
  return pairs.join("; ");
}

function parseBatchExecutePayload(text: string, rpcId: string): unknown[] | null {
  const cleaned = text.replace(/^\)\]\}'\s*/, "");
  const lines = cleaned.split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("[") || !trimmed.includes("wrb.fr")) continue;
    try {
      const frames = JSON.parse(trimmed) as unknown[];
      if (!Array.isArray(frames)) continue;
      for (const frame of frames) {
        if (
          Array.isArray(frame) &&
          frame[0] === "wrb.fr" &&
          frame[1] === rpcId &&
          typeof frame[2] === "string" &&
          frame[2].length > 0
        ) {
          const inner = JSON.parse(frame[2]) as unknown;
          if (Array.isArray(inner)) return inner;
        }
      }
    } catch {
      // continue scanning lines
    }
  }
  return null;
}

async function fetchAlbumPage(
  albumMediaKey: string,
  pageToken: string,
  authKey: string,
  wiz: WizData,
  cookieHeader: string,
  reqId: number
): Promise<{ data: unknown[] | null; error?: string }> {
  const params = new URLSearchParams({
    rpcids: "snAcKc",
    "source-path": `/share/${albumMediaKey}`,
    hl: "en",
    rt: "c",
    _reqid: String(reqId),
  });
  if (wiz.fSid) params.set("f.sid", wiz.fSid);
  if (wiz.bl) params.set("bl", wiz.bl);

  const endpoint = `https://photos.google.com/_/PhotosUi/data/batchexecute?${params.toString()}`;
  const rpcPayload = JSON.stringify([albumMediaKey, pageToken, null, authKey || null]);
  const fReq = JSON.stringify([[["snAcKc", rpcPayload, null, "generic"]]]);
  const bodyParams = new URLSearchParams({ "f.req": fReq });
  if (wiz.at) bodyParams.set("at", wiz.at);

  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
    Origin: "https://photos.google.com",
    Referer: `https://photos.google.com/share/${albumMediaKey}${authKey ? `?key=${encodeURIComponent(authKey)}` : ""}`,
    "User-Agent":
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept-Language": "en-US,en;q=0.9",
  };
  if (cookieHeader) headers.Cookie = cookieHeader;

  const resp = await fetch(endpoint, {
    method: "POST",
    headers,
    body: bodyParams.toString(),
  });
  if (!resp.ok) {
    return { data: null, error: `batchexecute HTTP ${resp.status}` };
  }

  const text = await resp.text();
  const payload = parseBatchExecutePayload(text, "snAcKc");
  if (!payload) {
    return { data: null, error: "No snAcKc payload in batchexecute response" };
  }
  return { data: payload };
}

export async function getGooglePhotosFeed(albumUrl: string, forceRefresh = false): Promise<PersonalPhotosFeed> {
  const nowIso = new Date().toISOString();
  const cleanUrl = albumUrl.trim();
  if (!cleanUrl) {
    return { ok: true, configured: false, albumTitle: "", count: 0, items: [], updatedAt: nowIso };
  }
  if (!isValidGooglePhotosUrl(cleanUrl)) {
    return {
      ok: false,
      configured: false,
      albumTitle: "",
      count: 0,
      items: [],
      updatedAt: nowIso,
      error: "Only https://photos.app.goo.gl/... or https://photos.google.com/share/... links are allowed",
    };
  }

  if (!forceRefresh) {
    const cached = feedCache.get(cleanUrl);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.feed;
    }
  }

  try {
    // Minimal non-browser UA ensures Firebase Dynamic Links redirects cleanly via HTTP 302.
    // Do not edge-cache the HTML so nextPageToken, f.sid, and cookies stay synchronized for batchexecute.
    const resp = await fetch(cleanUrl, {
      redirect: "follow",
      headers: {
        "User-Agent": "curl/8.5.0",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });

    if (!resp.ok) {
      return {
        ok: false,
        configured: true,
        albumTitle: "",
        count: 0,
        items: [],
        updatedAt: nowIso,
        error: `Google Photos returned HTTP ${resp.status}`,
      };
    }

    const html = await resp.text();
    const titleMatch = html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i);
    const albumTitle = titleMatch ? cleanAlbumTitle(titleMatch[1]) : "My Photos";

    // Primary structured parser (extracts exact photo capture date + timezone offset + pagination token)
    const init = extractItemsFromInitData(html, albumTitle);
    const items = init.items;
    const seen = init.seen;
    let nextPageToken = init.nextPageToken;
    let albumMediaKey = init.albumMediaKey;
    let authKey = init.authKey;
    let totalReported = init.totalReported;
    let pagesFetched = items.length > 0 ? 1 : 0;
    let paginationError: string | undefined;

    // Fallback to redirected share URL if albumMediaKey/authKey weren't in parsed[3]
    try {
      const finalUrl = new URL(resp.url);
      const pathMatch = finalUrl.pathname.match(/\/share\/([^/?#]+)/);
      if (!albumMediaKey && pathMatch) albumMediaKey = decodeURIComponent(pathMatch[1]);
      if (!authKey) authKey = finalUrl.searchParams.get("key") || "";
    } catch {
      // ignore URL parse error
    }

    // Follow Google Photos' batchexecute (snAcKc) pagination beyond the initial ~300 SSR items
    if (nextPageToken && albumMediaKey) {
      const wiz = extractWizData(html);
      const cookieHeader = extractCookieHeader(resp.headers);
      const seenTokens = new Set<string>();
      let reqId = 100000 + Math.floor(Math.random() * 800000);

      while (nextPageToken && pagesFetched < MAX_PAGES && items.length < MAX_PHOTOS) {
        if (seenTokens.has(nextPageToken)) break;
        seenTokens.add(nextPageToken);

        const pageRes = await fetchAlbumPage(albumMediaKey, nextPageToken, authKey, wiz, cookieHeader, reqId);
        reqId += 100000;
        if (!pageRes.data) {
          paginationError = pageRes.error || "Pagination failed";
          break;
        }

        pagesFetched++;
        const pageList = Array.isArray(pageRes.data[1]) ? (pageRes.data[1] as unknown[]) : null;
        const added = pageList ? appendItemsFromList(pageList, albumTitle, seen, items) : 0;

        if (totalReported === undefined && Array.isArray(pageRes.data[3])) {
          const cnt = (pageRes.data[3] as unknown[])[21];
          if (typeof cnt === "number" && Number.isFinite(cnt)) totalReported = cnt;
        }

        nextPageToken = typeof pageRes.data[2] === "string" ? pageRes.data[2].trim() : "";
        if (added === 0) break;
      }
    }

    // Fallback regex parser in case Google Photos alters its AF_initDataCallback wrapper
    if (items.length === 0) {
      const re = /\["(https:\/\/lh3\.googleusercontent\.com\/pw\/[^"]+)",(\d+),(\d+)/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(html)) !== null) {
        const base = m[1];
        const w = Number(m[2]);
        const h = Number(m[3]);
        if (!isValidGooglePhotoBase(base) || seen.has(base) || !Number.isFinite(w) || !Number.isFinite(h) || w < 300 || h < 300) {
          continue;
        }
        seen.add(base);
        const portrait = h > w;
        const sizedUrl = portrait ? `${base}=w1600-h1440` : `${base}=w2560-h1440`;
        items.push({
          url: sizedUrl,
          base,
          width: w,
          height: h,
          portrait,
          dateLabel: "",
          location: albumTitle,
        });
        if (items.length >= MAX_PHOTOS) break;
      }
      if (items.length > 0) pagesFetched = 1;
    }

    const videoCount = items.reduce((n, it) => n + (it.mediaType === "video" ? 1 : 0), 0);
    const truncated = Boolean(nextPageToken && (pagesFetched >= MAX_PAGES || items.length >= MAX_PHOTOS));
    const feed: PersonalPhotosFeed = {
      ok: true,
      configured: true,
      albumTitle,
      count: items.length,
      videoCount,
      ...(totalReported !== undefined ? { totalReported } : {}),
      pagesFetched,
      ...(truncated ? { truncated } : {}),
      ...(paginationError ? { paginationError } : {}),
      items,
      updatedAt: nowIso,
    };

    if (!paginationError && items.length > 0) {
      feedCache.set(cleanUrl, { expiresAt: Date.now() + FEED_CACHE_TTL_MS, feed });
    }
    return feed;
  } catch (err) {
    return {
      ok: false,
      configured: true,
      albumTitle: "",
      count: 0,
      items: [],
      updatedAt: nowIso,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Lightweight zero-dependency EXIF GPS IFD (tag 0x8825) parser for JPEG & HEIF headers.
 * Works directly on a 64 KB HTTP Range slice of the original Google Photos download.
 */
function parseExifGps(bytes: Uint8Array): { lat: number; lon: number } | null {
  const len = bytes.length;
  const view = new DataView(bytes.buffer, bytes.byteOffset, len);
  let search = 0;

  while (search + 14 < len) {
    // Find "Exif\0\0" (0x45 0x78 0x69 0x66 0x00 0x00)
    let idx = -1;
    for (let i = search; i <= len - 14; i++) {
      if (
        bytes[i] === 0x45 &&
        bytes[i + 1] === 0x78 &&
        bytes[i + 2] === 0x69 &&
        bytes[i + 3] === 0x66 &&
        bytes[i + 4] === 0x00 &&
        bytes[i + 5] === 0x00
      ) {
        idx = i;
        break;
      }
    }
    if (idx < 0) return null;
    search = idx + 6;

    const tiff = idx + 6;
    const isBE = bytes[tiff] === 0x4d && bytes[tiff + 1] === 0x4d; // "MM"
    const isLE = bytes[tiff] === 0x49 && bytes[tiff + 1] === 0x49; // "II"
    if (!isBE && !isLE) continue;

    const le = isLE;
    const u16 = (off: number): number => (tiff + off + 2 <= len ? view.getUint16(tiff + off, le) : -1);
    const u32 = (off: number): number => (tiff + off + 4 <= len ? view.getUint32(tiff + off, le) : -1);

    if (u16(2) !== 42) continue;
    const ifd0 = u32(4);
    if (ifd0 < 8 || tiff + ifd0 + 2 > len) continue;
    const n0 = u16(ifd0);
    if (n0 <= 0 || n0 > 200) continue;

    let gpsOff = -1;
    for (let i = 0; i < n0; i++) {
      const e = ifd0 + 2 + i * 12;
      if (tiff + e + 12 > len) break;
      if (u16(e) === 0x8825) {
        gpsOff = u32(e + 8);
        break;
      }
    }
    if (gpsOff < 0 || tiff + gpsOff + 2 > len) return null;

    const ng = u16(gpsOff);
    if (ng <= 0 || ng > 100) return null;

    let latRef = "";
    let lonRef = "";
    let lat: number | null = null;
    let lon: number | null = null;

    const readRat = (off: number): number => {
      const num = u32(off);
      const den = u32(off + 4);
      return den > 0 ? num / den : 0;
    };

    for (let i = 0; i < ng; i++) {
      const e = gpsOff + 2 + i * 12;
      if (tiff + e + 12 > len) break;
      const tag = u16(e);
      const valOff = u32(e + 8);
      if (tag === 1) {
        latRef = String.fromCharCode(bytes[tiff + e + 8]);
      } else if (tag === 3) {
        lonRef = String.fromCharCode(bytes[tiff + e + 8]);
      } else if (tag === 2 && valOff >= 0 && tiff + valOff + 24 <= len) {
        lat = readRat(valOff) + readRat(valOff + 8) / 60 + readRat(valOff + 16) / 3600;
      } else if (tag === 4 && valOff >= 0 && tiff + valOff + 24 <= len) {
        lon = readRat(valOff) + readRat(valOff + 8) / 60 + readRat(valOff + 16) / 3600;
      }
    }

    if (lat === null || lon === null || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      return null;
    }
    if (latRef === "S") lat = -lat;
    if (lonRef === "W") lon = -lon;
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) {
      return null;
    }
    return { lat, lon };
  }

  return null;
}

function formatNominatimPlace(addr: Record<string, string | undefined>): string {
  const locality =
    addr.city ||
    addr.town ||
    addr.village ||
    addr.hamlet ||
    addr.municipality ||
    addr.natural ||
    addr.leisure ||
    addr.county ||
    addr.state ||
    "";
  const cc = (addr.country_code || "").toLowerCase();
  const iso = addr["ISO3166-2-lvl4"] || "";

  let region = "";
  if ((cc === "us" || cc === "ca") && iso.includes("-")) {
    region = iso.split("-")[1] || "";
  } else if (addr.country) {
    region = addr.country;
  }

  if (locality && region && locality.toLowerCase() !== region.toLowerCase()) {
    return `${locality}, ${region}`;
  }
  return locality || region || "";
}

export interface PhotoPlaceResult {
  place: string;
  /** "ok" | "no-gps" | "img-http-NNN" | "geo-failed" | "invalid" | "error" */
  reason: string;
  /** True when the failure is transient and the TV should retry later */
  retry: boolean;
}

function formatPhotonPlace(props: Record<string, string | undefined>): string {
  const locality = props.city || props.town || props.village || props.locality || props.district || props.county || props.state || "";
  const cc = (props.countrycode || "").toUpperCase();
  let region = "";
  if ((cc === "US" || cc === "CA") && props.state) {
    region = US_CA_ABBR[props.state] || props.state;
  } else if (props.country) {
    region = props.country;
  }
  if (locality && region && locality.toLowerCase() !== region.toLowerCase()) return `${locality}, ${region}`;
  return locality || region || "";
}

const US_CA_ABBR: Record<string, string> = {
  Alabama: "AL", Alaska: "AK", Arizona: "AZ", Arkansas: "AR", California: "CA", Colorado: "CO",
  Connecticut: "CT", Delaware: "DE", Florida: "FL", Georgia: "GA", Hawaii: "HI", Idaho: "ID",
  Illinois: "IL", Indiana: "IN", Iowa: "IA", Kansas: "KS", Kentucky: "KY", Louisiana: "LA",
  Maine: "ME", Maryland: "MD", Massachusetts: "MA", Michigan: "MI", Minnesota: "MN",
  Mississippi: "MS", Missouri: "MO", Montana: "MT", Nebraska: "NE", Nevada: "NV",
  "New Hampshire": "NH", "New Jersey": "NJ", "New Mexico": "NM", "New York": "NY",
  "North Carolina": "NC", "North Dakota": "ND", Ohio: "OH", Oklahoma: "OK", Oregon: "OR",
  Pennsylvania: "PA", "Rhode Island": "RI", "South Carolina": "SC", "South Dakota": "SD",
  Tennessee: "TN", Texas: "TX", Utah: "UT", Vermont: "VT", Virginia: "VA", Washington: "WA",
  "West Virginia": "WV", Wisconsin: "WI", Wyoming: "WY", "District of Columbia": "DC",
  "British Columbia": "BC", Alberta: "AB", Ontario: "ON", Quebec: "QC", Manitoba: "MB",
  Saskatchewan: "SK", "Nova Scotia": "NS", "New Brunswick": "NB",
};

async function reverseGeocode(lat: number, lon: number): Promise<string> {
  const latQ = lat.toFixed(2);
  const lonQ = lon.toFixed(2);
  const ua = "TVFreedom/1.0 (personal TV home screen; https://github.com/mrellcrane/tv-freedom)";

  // 1. OpenStreetMap Nominatim
  try {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latQ}&lon=${lonQ}&zoom=14&accept-language=en`,
      { headers: { "User-Agent": ua, Referer: "https://tv-freedom-remote.ellcrane.workers.dev/" }, cf: { cacheTtl: 86400 * 30, cacheEverything: true } }
    );
    if (r.ok) {
      const j = (await r.json()) as { address?: Record<string, string | undefined> };
      if (j.address) {
        const p = formatNominatimPlace(j.address);
        if (p) return p;
      }
    }
  } catch {
    // fall through to Photon
  }

  // 2. Komoot Photon (OSM-based) fallback
  try {
    const r = await fetch(`https://photon.komoot.io/reverse?lat=${latQ}&lon=${lonQ}&lang=en`, {
      headers: { "User-Agent": ua },
      cf: { cacheTtl: 86400 * 30, cacheEverything: true },
    });
    if (r.ok) {
      const j = (await r.json()) as { features?: Array<{ properties?: Record<string, string | undefined> }> };
      const props = j.features && j.features[0] && j.features[0].properties;
      if (props) {
        const p = formatPhotonPlace(props);
        if (p) return p;
      }
    }
  } catch {
    // give up
  }
  return "";
}

/**
 * Fetches the first 64 KB of a Google Photo original download, parses EXIF GPS coordinates,
 * and reverse-geocodes them into a clean human-readable place name (e.g., "Seattle, WA").
 */
export async function resolvePhotoPlace(baseUrl: string): Promise<PhotoPlaceResult> {
  const clean = baseUrl.trim();
  if (!isValidGooglePhotoBase(clean)) return { place: "", reason: "invalid", retry: false };

  try {
    // NOTE: no cacheEverything here — edge-caching a Range request can return a full multi-MB file
    const imgResp = await fetch(`${clean}=d`, {
      redirect: "follow",
      headers: {
        Range: "bytes=0-131071",
        "User-Agent": "curl/8.5.0",
      },
    });
    if (!imgResp.ok && imgResp.status !== 206) {
      return { place: "", reason: `img-http-${imgResp.status}`, retry: true };
    }

    const full = new Uint8Array(await imgResp.arrayBuffer());
    const buf = full.length > 131072 ? full.subarray(0, 131072) : full;
    const gps = parseExifGps(buf);
    if (!gps) return { place: "", reason: "no-gps", retry: false };

    const place = await reverseGeocode(gps.lat, gps.lon);
    if (!place) return { place: "", reason: "geo-failed", retry: true };
    return { place, reason: "ok", retry: false };
  } catch (err) {
    return { place: "", reason: "error: " + (err instanceof Error ? err.message : String(err)), retry: true };
  }
}
