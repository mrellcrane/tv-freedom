/**
 * Minimal weather lookup for the TV Freedom home screen.
 *
 * Uses Open-Meteo (free, zero API key) with automatic location detection via
 * Cloudflare's `request.cf` geo metadata, or an optional custom city/ZIP configured
 * in the iPhone remote settings.
 */

export interface WeatherResult {
  ok: boolean;
  temp?: number;
  high?: number;
  low?: number;
  unit?: "F" | "C";
  condition?: string;
  code?: number;
  isDay?: boolean;
  city?: string;
  updatedAt?: string;
}

interface GeoResponse {
  results?: Array<{
    name?: string;
    admin1?: string;
    latitude?: number;
    longitude?: number;
  }>;
}

interface ForecastResponse {
  current?: {
    temperature_2m?: number;
    weather_code?: number;
    is_day?: number;
  };
  daily?: {
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
  };
}

function describeWeatherCode(code: number, isDay: boolean): string {
  if (code === 0) return isDay ? "Clear" : "Clear";
  if (code === 1) return "Mostly Clear";
  if (code === 2) return "Partly Cloudy";
  if (code === 3) return "Cloudy";
  if (code === 45 || code === 48) return "Foggy";
  if (code >= 51 && code <= 57) return "Drizzle";
  if (code >= 61 && code <= 67) return "Rain";
  if (code >= 71 && code <= 77) return "Snow";
  if (code >= 80 && code <= 82) return "Showers";
  if (code === 85 || code === 86) return "Snow Showers";
  if (code >= 95) return "Storms";
  return "Clear";
}

async function geocodeCity(query: string): Promise<{ lat: number; lon: number; label: string } | null> {
  const clean = query.trim().slice(0, 120);
  if (!clean) return null;

  if (/^\d+\s+/.test(clean)) {
    try {
      const censusUrl =
        `https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=${encodeURIComponent(clean)}` +
        `&benchmark=Public_AR_Current&format=json`;
      const resp = await fetch(censusUrl, {
        headers: { "User-Agent": "TvFreedom/1.0" },
        cf: { cacheTtl: 86400, cacheEverything: true },
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          result?: {
            addressMatches?: Array<{
              coordinates?: { x?: number; y?: number };
              addressComponents?: { city?: string };
            }>;
          };
        };
        const m = data.result?.addressMatches?.[0];
        if (m?.coordinates && typeof m.coordinates.y === "number" && typeof m.coordinates.x === "number") {
          return {
            lat: m.coordinates.y,
            lon: m.coordinates.x,
            label: m.addressComponents?.city || clean,
          };
        }
      }
    } catch {
      // Fall back to Open-Meteo
    }
  }

  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(clean)}&count=1&language=en&format=json`;
  const resp = await fetch(url, {
    headers: { "User-Agent": "TvFreedom/1.0" },
    cf: { cacheTtl: 86400, cacheEverything: true },
  });
  if (!resp.ok) return null;
  const data = (await resp.json()) as GeoResponse;
  const first = data.results?.[0];
  if (!first || typeof first.latitude !== "number" || typeof first.longitude !== "number") {
    return null;
  }
  return {
    lat: first.latitude,
    lon: first.longitude,
    label: first.name || clean,
  };
}

export async function getMinimalWeather(request: Request, cityOverride: string, unitRaw: string): Promise<WeatherResult> {
  const unit: "F" | "C" = unitRaw.toUpperCase() === "C" ? "C" : "F";
  let lat: number | null = null;
  let lon: number | null = null;
  let city = "";

  if (cityOverride.trim()) {
    const geo = await geocodeCity(cityOverride).catch(() => null);
    if (geo) {
      lat = geo.lat;
      lon = geo.lon;
      city = geo.label;
    }
  }

  if (lat === null || lon === null) {
    const cf = (request as Request & { cf?: Record<string, unknown> }).cf;
    const cfLat = Number(cf?.latitude);
    const cfLon = Number(cf?.longitude);
    if (Number.isFinite(cfLat) && Number.isFinite(cfLon)) {
      lat = cfLat;
      lon = cfLon;
      city = typeof cf?.city === "string" ? cf.city : "";
    }
  }

  if (lat === null || lon === null) {
    return { ok: false };
  }

  // Round to 2 decimals (~1 km) for high edge cache hit rate while preserving privacy
  const rLat = Math.round(lat * 100) / 100;
  const rLon = Math.round(lon * 100) / 100;
  const unitParam = unit === "C" ? "celsius" : "fahrenheit";
  const forecastUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${rLat}&longitude=${rLon}` +
    `&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min` +
    `&temperature_unit=${unitParam}&timezone=auto&forecast_days=1`;

  const resp = await fetch(forecastUrl, {
    headers: { "User-Agent": "TvFreedom/1.0" },
    cf: { cacheTtl: 900, cacheEverything: true },
  });
  if (!resp.ok) return { ok: false };
  const data = (await resp.json()) as ForecastResponse;
  const cur = data.current;
  if (!cur || typeof cur.temperature_2m !== "number") return { ok: false };

  const code = typeof cur.weather_code === "number" ? cur.weather_code : 0;
  const isDay = cur.is_day !== 0;
  const highRaw = data.daily?.temperature_2m_max?.[0];
  const lowRaw = data.daily?.temperature_2m_min?.[0];

  return {
    ok: true,
    temp: Math.round(cur.temperature_2m),
    high: typeof highRaw === "number" ? Math.round(highRaw) : undefined,
    low: typeof lowRaw === "number" ? Math.round(lowRaw) : undefined,
    unit,
    condition: describeWeatherCode(code, isDay),
    code,
    isDay,
    city,
    updatedAt: new Date().toISOString(),
  };
}
