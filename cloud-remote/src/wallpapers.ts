/**
 * High-resolution 16:9 wallpaper feed for the TV Freedom home screen.
 *
 * Combines:
 *  1. Live Bing Daily UHD landscapes resized to crisp 2560x1440 @ q=92 (last ~15 days, cached 6h at edge)
 *  2. Verified high-res 2560x1440 @ q=90 curated scenic landscapes
 *
 * Every entry includes a clean real-world geographic `location` (no "Bing Daily" prefix
 * and no photographer copyright clutter). Zero API keys, zero sensitive data.
 */

export interface WallpaperItem {
  url: string;
  location: string;
  source: "Bing" | "Curated";
}

export const CURATED_WALLPAPERS: WallpaperItem[] = [
  {
    url: "https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Lago di Braies, Dolomites, Italy",
    source: "Curated",
  },
  {
    url: "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Kluane National Park, Yukon, Canada",
    source: "Curated",
  },
  {
    url: "https://images.unsplash.com/photo-1506748686214-e9df14d4d9d0?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Yosemite Valley, California",
    source: "Curated",
  },
  {
    url: "https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Blue Ridge Mountains, Virginia",
    source: "Curated",
  },
  {
    url: "https://images.unsplash.com/photo-1469474968028-56623f02e42e?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Ciucaș Mountains, Romania",
    source: "Curated",
  },
  {
    url: "https://images.unsplash.com/photo-1433086966358-54859d0ed716?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Multnomah Falls, Oregon",
    source: "Curated",
  },
  {
    url: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "North Shore, Oahu, Hawaii",
    source: "Curated",
  },
  {
    url: "https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Swiss Alps, Switzerland",
    source: "Curated",
  },
  {
    url: "https://images.unsplash.com/photo-1472214103451-9374bd1c798e?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Scottish Highlands, Scotland",
    source: "Curated",
  },
  {
    url: "https://images.unsplash.com/photo-1500534314209-a25ddb2bd429?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Dolomites, South Tyrol, Italy",
    source: "Curated",
  },
  {
    url: "https://images.unsplash.com/photo-1454496522488-7a8e488e8606?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Himalayas, Nepal",
    source: "Curated",
  },
  {
    url: "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Bernese Oberland, Switzerland",
    source: "Curated",
  },
  {
    url: "https://images.unsplash.com/photo-1439066615861-d1af74d74000?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Banff National Park, Alberta, Canada",
    source: "Curated",
  },
  {
    url: "https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Lake Como, Lombardy, Italy",
    source: "Curated",
  },
  {
    url: "https://images.unsplash.com/photo-1493246507139-91e8fad9978e?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Moraine Lake, Banff, Canada",
    source: "Curated",
  },
  {
    url: "https://images.unsplash.com/photo-1518837695005-2083093ee35b?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Pacific Coast, California",
    source: "Curated",
  },
  {
    url: "https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Olympic National Park, Washington",
    source: "Curated",
  },
  {
    url: "https://images.unsplash.com/photo-1531366936337-7c912a4589a7?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Tromsø, Northern Norway",
    source: "Curated",
  },
  {
    url: "https://images.unsplash.com/photo-1465056836041-7f43ac27dcb5?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Mount Cook, South Island, New Zealand",
    source: "Curated",
  },
  {
    url: "https://images.unsplash.com/photo-1504893524553-b855bce32c67?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Skógafoss, Southern Iceland",
    source: "Curated",
  },
  {
    url: "https://images.unsplash.com/photo-1509316975850-ff9c5deb0cd9?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Sierra Nevada, California",
    source: "Curated",
  },
  {
    url: "https://images.unsplash.com/photo-1542224566-6e85f2e6772f?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Seceda Ridge, Dolomites, Italy",
    source: "Curated",
  },
];

interface BingImageEntry {
  url?: string;
  urlbase?: string;
  title?: string;
  copyright?: string;
}

interface BingArchiveResponse {
  images?: BingImageEntry[];
}

/**
 * Extracts only the clean place/location from Bing's copyright string,
 * stripping photographer/agency attribution like "(© Photographer/Getty Images)".
 */
function extractBingLocation(raw: string, fallbackTitle: string): string {
  const s = raw.trim();
  const stripped = s.replace(/\s*\(©[^)]*\)\s*$/i, "").trim();
  if (stripped) return stripped;
  return fallbackTitle.trim();
}

async function fetchBingBatch(idx: number, count: number): Promise<WallpaperItem[]> {
  const endpoint = `https://www.bing.com/HPImageArchive.aspx?format=js&idx=${idx}&n=${count}&mkt=en-US`;
  const resp = await fetch(endpoint, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; TvFreedom/1.0)" },
    cf: { cacheTtl: 21600, cacheEverything: true },
  });
  if (!resp.ok) return [];
  const data = (await resp.json()) as BingArchiveResponse;
  if (!Array.isArray(data.images)) return [];

  const out: WallpaperItem[] = [];
  for (const img of data.images) {
    let url = "";
    if (typeof img.urlbase === "string" && img.urlbase.startsWith("/")) {
      // Request crisp 2560x1440 @ q=92 derived from Bing's 4K UHD master (~1.5 MB vs compressed 330 KB 1080p)
      url = `https://www.bing.com${img.urlbase}_UHD.jpg&w=2560&h=1440&rs=1&c=4&qlt=92`;
    } else if (typeof img.url === "string" && img.url.startsWith("/")) {
      url = `https://www.bing.com${img.url}`;
    }
    if (!url) continue;

    const location = extractBingLocation(String(img.copyright || ""), String(img.title || ""));
    out.push({
      url,
      location,
      source: "Bing",
    });
  }
  return out;
}

export async function getWallpaperFeed(): Promise<{
  updatedAt: string;
  bingCount: number;
  curatedCount: number;
  items: WallpaperItem[];
}> {
  const [batch1, batch2] = await Promise.all([
    fetchBingBatch(0, 8).catch(() => []),
    fetchBingBatch(8, 7).catch(() => []),
  ]);

  const seen = new Set<string>();
  const bingItems: WallpaperItem[] = [];
  for (const item of [...batch1, ...batch2]) {
    if (!seen.has(item.url)) {
      seen.add(item.url);
      bingItems.push(item);
    }
  }

  const items: WallpaperItem[] = [...bingItems];
  for (const item of CURATED_WALLPAPERS) {
    if (!seen.has(item.url)) {
      seen.add(item.url);
      items.push(item);
    }
  }

  return {
    updatedAt: new Date().toISOString(),
    bingCount: bingItems.length,
    curatedCount: CURATED_WALLPAPERS.length,
    items,
  };
}
