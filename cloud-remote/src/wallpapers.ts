/**
 * Wallpaper feed for the TV Freedom home screen.
 *
 * Combines:
 *  1. Live Bing Daily 16:9 landscapes (last ~15 days, cached 6 hours at Cloudflare edge)
 *  2. Curated Google Chromecast Ambient Mode + Unsplash 16:9 scenic landscapes
 *
 * Zero API keys, zero sensitive data, and graceful fallback if Bing is unreachable.
 */

export interface WallpaperItem {
  url: string;
  title: string;
  credit: string;
  source: "Bing Daily" | "Curated";
}

export const CURATED_WALLPAPERS: WallpaperItem[] = [
  {
    url: "https://lh6.googleusercontent.com/-YNlHO0F-y_U/UoazYeYqMvI/AAAAAAAAVqg/h8tLY6Zwktw/s1920-w1920-h1080-c/MoraineLake.jpg",
    title: "Moraine Lake",
    credit: "Aravind Ravisankar",
    source: "Curated",
  },
  {
    url: "https://lh5.googleusercontent.com/-F1T9flY075Y/U0Mgnwr2AJI/AAAAAAAJBJY/eeooel6-ZXY/s1920-w1920-h1080-c/Trey%2BRatcliff%2B-%2BQueenstown%2BAurora%2BAustralis.jpg",
    title: "Queenstown Aurora Australis",
    credit: "Trey Ratcliff",
    source: "Curated",
  },
  {
    url: "https://lh4.googleusercontent.com/-bEYj5hwZ1G8/U0MSbgTqo4I/AAAAAAAJF9c/ijCLJ4jvSuU/s1920-w1920-h1080-c/Approaching%2BYosemite.jpg",
    title: "Approaching Yosemite",
    credit: "Trey Ratcliff",
    source: "Curated",
  },
  {
    url: "https://lh4.googleusercontent.com/-h782AeqXwL4/U0MTcwzNuyI/AAAAAAAJBlg/B0ICHy6uj-I/s1920-w1920-h1080-c/Across%2Bthe%2BAlaskan%2BFjords.jpg",
    title: "Across the Alaskan Fjords",
    credit: "Trey Ratcliff",
    source: "Curated",
  },
  {
    url: "https://lh4.googleusercontent.com/-3Swi7wFMOME/UO5TfJnFHEI/AAAAAAAAE7w/E-dFl6rGAro/s1920-w1920-h1080-c/Horseshoe%2BBend%2BSunset.jpg",
    title: "Horseshoe Bend Sunset",
    credit: "Romain Guy",
    source: "Curated",
  },
  {
    url: "https://lh6.googleusercontent.com/-3LiF-MBl6OE/UO5TXZ724aI/AAAAAAAAE50/JWLqdeEM9QY/s1920-w1920-h1080-c/Colorado%2BRiver%2BSunset.jpg",
    title: "Colorado River Sunset",
    credit: "Romain Guy",
    source: "Curated",
  },
  {
    url: "https://lh5.googleusercontent.com/-rF8zodn1xAI/U_yjoZyDgcI/AAAAAAAB-38/U62D7hi4-NU/s1920-w1920-h1080-c/20140204_Iceland_0234_5_6_32bit.jpg",
    title: "Icelandic Highlands",
    credit: "Colby Brown",
    source: "Curated",
  },
  {
    url: "https://lh5.googleusercontent.com/-5inyrU95-M4/UTrLw33X2FI/AAAAAAAAdvw/A48rORvWG_g/s1920-w1920-h1080-c/20130307-%252812_35_23%2529-tahoe-iq180-16274.jpg",
    title: "Lake Tahoe",
    credit: "Aravind Krishnaswamy",
    source: "Curated",
  },
  {
    url: "https://lh6.googleusercontent.com/-f6OToCJWRrg/UUsOySkJXoI/AAAAAAAATgk/DWwubrzxFPY/s1920-w1920-h1080-c/MountainSplendor.jpg",
    title: "Mountain Splendor",
    credit: "Alistair Nicol",
    source: "Curated",
  },
  {
    url: "https://lh5.googleusercontent.com/-hWK_1zxD5Uw/UmnZCLjfmxI/AAAAAAAAUb0/QViF9TLUCDM/s1920-w1920-h1080-c/HerbertLake-2.jpg",
    title: "Herbert Lake",
    credit: "Aravind Ravisankar",
    source: "Curated",
  },
  {
    url: "https://lh4.googleusercontent.com/-oMSn89uorIA/UktkPI4oEVI/AAAAAAAAVqo/d_0ZasIPfnc/s1920-w1920-h1080-c/PatriciaLake.jpg",
    title: "Patricia Lake",
    credit: "Aravind Ravisankar",
    source: "Curated",
  },
  {
    url: "https://lh6.googleusercontent.com/-i4e_A0G2XE8/T-3JTkaWWBI/AAAAAAAAYo0/fUubashRUxU/s1920-w1920-h1080-c/050907-0078-TamalpaisSunset.jpg",
    title: "Mount Tamalpais Sunset",
    credit: "Patrick Smith",
    source: "Curated",
  },
  {
    url: "https://lh3.googleusercontent.com/-36YdSRh6q9w/TgtZEChvrkI/AAAAAAAJA0M/zVvIUAdwQ3Q/s1920-w1920-h1080-c/976865336_a%2Bview%2Bof%2Bqueenstown.jpg",
    title: "A View of Queenstown",
    credit: "Trey Ratcliff",
    source: "Curated",
  },
  {
    url: "https://lh5.googleusercontent.com/--L7AhWZit78/TysVss3ThoI/AAAAAAAARho/n2ToQ-2Kw7g/s1920-w1920-h1080-c/GGB-MarshallBeach-lightSky.jpg",
    title: "Golden Gate from Marshall Beach",
    credit: "Joe Azure",
    source: "Curated",
  },
  {
    url: "https://lh4.googleusercontent.com/-3FonOuZnam0/VA8AWKnghyI/AAAAAAAA938/OJPovwgFd74/s1920-w1920-h1080-c/rainier-bridge-07-22-2014.jpg",
    title: "Mount Rainier",
    credit: "Jeff Moreau",
    source: "Curated",
  },
  {
    url: "https://lh3.googleusercontent.com/-6rBZbgkCtuw/UjoKEecXVbI/AAAAAAAALF8/slKFWg2p5Ik/s1920-w1920-h1080-c/Mono-Lake-Tufa-State-Park.png",
    title: "Mono Lake Tufa",
    credit: "Kelly DeLay",
    source: "Curated",
  },
  {
    url: "https://lh5.googleusercontent.com/-aqAzpcuVQ78/URskKwHK_oI/AAAAAAAALvw/-tqkwx8OaU8/s1920-w1920-h1080-c/Bonzai%2BRock%2BSunset.jpg",
    title: "Bonsai Rock Sunset",
    credit: "Romain Guy",
    source: "Curated",
  },
  {
    url: "https://lh6.googleusercontent.com/-Bm8YwGRxgzI/U0MfR72bkDI/AAAAAAAJKHE/TKs1mWF8US4/s1920-w1920-h1080-c/Trey%2BRatcliff%2B-%2BChina%2B2011%2B-%2BA%2BGreat%2BWall%2Bat%2BSunset.jpg",
    title: "Great Wall at Sunset",
    credit: "Trey Ratcliff",
    source: "Curated",
  },
  {
    url: "https://lh3.googleusercontent.com/-m3p3BqCIHFo/UO5TjnJe1UI/AAAAAAAALsU/selrswTfUb0/s1920-w1920-h1080-c/Lone%2BPine%2BSunset.jpg",
    title: "Lone Pine Sunset",
    credit: "Romain Guy",
    source: "Curated",
  },
  {
    url: "https://lh6.googleusercontent.com/-WiGnP1yACq0/T2-Ib08jHdI/AAAAAAABFaw/uRs4YlY_qss/s1920-w1920-h1080-c/TwilightRocks_SanMateoCoast-2.jpg",
    title: "San Mateo Coast at Twilight",
    credit: "Joe Azure",
    source: "Curated",
  },
  {
    url: "https://lh4.googleusercontent.com/-WbNq4f1kE7Y/Tu9tVtXGCYI/AAAAAAABFWY/N9NL1MKUt4A/s1920-w1920-h1080-c/DunesEdge.jpg",
    title: "Dunes Edge",
    credit: "Joe Azure",
    source: "Curated",
  },
  {
    url: "https://lh3.googleusercontent.com/-Nqk_FdA42Zc/Tjs-KP7DWkI/AAAAAAAAEns/7Ut-bahz1P8/s1920-w1920-h1080-c/GoldenFalls-1920b.jpg",
    title: "Golden Falls",
    credit: "Patrick Smith",
    source: "Curated",
  },
  {
    url: "https://lh5.googleusercontent.com/-6_QxmRRnJO8/TwjqsB2kshI/AAAAAAABFZw/__-irT00R2k/s1920-w1920-h1080-c/SealRocks-sunset-beach-rock.jpg",
    title: "Seal Rocks Sunset",
    credit: "Joe Azure",
    source: "Curated",
  },
  {
    url: "https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=1920&q=75&fm=webp",
    title: "Alpine Lake Reflection",
    credit: "Unsplash",
    source: "Curated",
  },
  {
    url: "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1920&q=75&fm=webp",
    title: "Misty Mountain Peaks",
    credit: "Unsplash",
    source: "Curated",
  },
  {
    url: "https://images.unsplash.com/photo-1506748686214-e9df14d4d9d0?auto=format&fit=crop&w=1920&q=75&fm=webp",
    title: "Golden Valley Horizon",
    credit: "Unsplash",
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

function cleanBingCopyright(raw: string): { location: string; credit: string } {
  const s = raw.trim();
  const m = s.match(/^(.*?)\s*\((©[^)]+)\)\s*$/);
  if (m) {
    return {
      location: m[1].trim(),
      credit: m[2].replace(/^©\s*/, "").trim(),
    };
  }
  return { location: s, credit: "Bing Daily" };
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
      url = `https://www.bing.com${img.urlbase}_1920x1080.jpg`;
    } else if (typeof img.url === "string" && img.url.startsWith("/")) {
      url = `https://www.bing.com${img.url}`;
    }
    if (!url) continue;

    const parsed = cleanBingCopyright(String(img.copyright || ""));
    const title = String(img.title || "").trim() || parsed.location || "Bing Daily Landscape";
    out.push({
      url,
      title,
      credit: parsed.credit || "Bing Daily",
      source: "Bing Daily",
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
