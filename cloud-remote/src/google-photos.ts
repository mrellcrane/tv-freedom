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
}

export interface PersonalPhotosFeed {
  ok: boolean;
  configured: boolean;
  albumTitle: string;
  count: number;
  items: PersonalPhotoItem[];
  updatedAt: string;
  error?: string;
}

const GOOGLE_PHOTOS_URL_RE =
  /^https:\/\/(photos\.app\.goo\.gl\/[A-Za-z0-9_-]{4,64}|photos\.google\.com\/share\/[A-Za-z0-9_?=&%-]{8,256})$/;
const LH3_BASE_RE = /^https:\/\/lh3\.googleusercontent\.com\/pw\/[A-Za-z0-9_-]{16,260}$/;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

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

function extractItemsFromInitData(html: string, albumTitle: string): PersonalPhotoItem[] {
  const items: PersonalPhotoItem[] = [];
  const seen = new Set<string>();
  const blockRe = /AF_initDataCallback\(\{key:\s*'([^']+)'[\s\S]*?data:([\s\S]*?),\s*sideChannel:/g;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(html)) !== null) {
    if (!m[2].includes("lh3.googleusercontent.com/pw/")) continue;
    try {
      const parsed = JSON.parse(m[2]) as unknown[];
      if (!Array.isArray(parsed)) continue;
      const list = parsed.find((x) => Array.isArray(x) && x.length > 0 && Array.isArray((x as unknown[])[0]));
      if (!Array.isArray(list)) continue;
      for (const entry of list) {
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
        items.push({
          url: sizedUrl,
          base,
          width: w,
          height: h,
          portrait,
          dateLabel: formatPhotoDate(ts, tz),
          location: albumTitle,
        });
        if (items.length >= 400) break;
      }
      if (items.length > 0) return items;
    } catch {
      // Fall through to next block or regex fallback
    }
  }
  return items;
}

export async function getGooglePhotosFeed(albumUrl: string): Promise<PersonalPhotosFeed> {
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

  try {
    // Minimal non-browser UA ensures Firebase Dynamic Links redirects cleanly via HTTP 302
    const resp = await fetch(cleanUrl, {
      redirect: "follow",
      headers: {
        "User-Agent": "curl/8.5.0",
        "Accept-Language": "en-US,en;q=0.9",
      },
      cf: { cacheTtl: 1800, cacheEverything: true },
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

    // Primary structured parser (extracts exact photo capture date + timezone offset)
    let items = extractItemsFromInitData(html, albumTitle);

    // Fallback regex parser in case Google Photos alters its AF_initDataCallback wrapper
    if (items.length === 0) {
      const re = /\["(https:\/\/lh3\.googleusercontent\.com\/pw\/[^"]+)",(\d+),(\d+)/g;
      const seen = new Set<string>();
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
        if (items.length >= 400) break;
      }
    }

    return {
      ok: true,
      configured: true,
      albumTitle,
      count: items.length,
      items,
      updatedAt: nowIso,
    };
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
