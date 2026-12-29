/**
 * Shared Google Photos album extractor for TV Freedom's "My Photos" display mode.
 *
 * Security:
 *  - Strictly allowlists `photos.app.goo.gl` and `photos.google.com` HTTPS URLs only (prevents SSRF).
 *  - Album URL is stored privately in Cloudflare Durable Object storage (never in git).
 *  - Served only via authenticated `/my-photos.json` (HMAC-scoped device token or iPhone session cookie).
 */

export interface PersonalPhotoItem {
  url: string;
  width: number;
  height: number;
  portrait: boolean;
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

const GOOGLE_PHOTOS_URL_RE = /^https:\/\/(photos\.app\.goo\.gl\/[A-Za-z0-9_-]{4,64}|photos\.google\.com\/share\/[A-Za-z0-9_?=&%-]{8,256})$/;

export function isValidGooglePhotosUrl(raw: string): boolean {
  return GOOGLE_PHOTOS_URL_RE.test(raw.trim());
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

    const re = /\["(https:\/\/lh3\.googleusercontent\.com\/pw\/[^"]+)",(\d+),(\d+)/g;
    const seen = new Set<string>();
    const items: PersonalPhotoItem[] = [];

    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      const base = m[1];
      const w = Number(m[2]);
      const h = Number(m[3]);
      if (!base || seen.has(base) || !Number.isFinite(w) || !Number.isFinite(h) || w < 300 || h < 300) {
        continue;
      }
      seen.add(base);
      const portrait = h > w;
      const sizedUrl = portrait ? `${base}=w1600-h1440` : `${base}=w2560-h1440`;
      items.push({
        url: sizedUrl,
        width: w,
        height: h,
        portrait,
        location: albumTitle,
      });
      if (items.length >= 400) break;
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
