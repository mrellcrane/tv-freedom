/**
 * Live "Planes Overhead" ADS-B radar lookup for the TV Freedom home screen.
 *
 * Uses free, zero-API-key community ADS-B feeds (opendata.adsb.fi with adsb.lol fallback)
 * plus adsbdb.com callsign-to-route resolution, using Cloudflare's automatic geo
 * coordinates (or optional saved weatherCity override).
 */

export interface OverheadPlane {
  callsign: string;
  displayFlight: string;
  airline: string;
  aircraft: string;
  origin: string;
  originCity: string;
  dest: string;
  destCity: string;
  altFt: number;
  speedMph: number;
  distMi: number;
  heading: number;
}

export interface PlanesResult {
  ok: boolean;
  count: number;
  closest: OverheadPlane | null;
  nearby: OverheadPlane[];
  updatedAt: string;
}

interface RawAircraft {
  flight?: string;
  r?: string;
  t?: string;
  desc?: string;
  alt_baro?: number | string;
  gs?: number;
  track?: number;
  dst?: number;
}

interface AdsbResponse {
  ac?: RawAircraft[];
  aircraft?: RawAircraft[];
}

interface GeoResponse {
  results?: Array<{ latitude?: number; longitude?: number }>;
}

interface AdsbDbRoute {
  response?: {
    flightroute?: {
      airline?: { name?: string };
      origin?: { iata_code?: string; municipality?: string };
      destination?: { iata_code?: string; municipality?: string };
    };
  };
}

const ICAO_AIRLINES: Record<string, string> = {
  ASA: "Alaska",
  DAL: "Delta",
  UAL: "United",
  AAL: "American",
  SWA: "Southwest",
  JBU: "JetBlue",
  SKW: "SkyWest",
  QXE: "Horizon",
  FFT: "Frontier",
  NKS: "Spirit",
  HAL: "Hawaiian",
  AAY: "Allegiant",
  SCX: "Sun Country",
  ACA: "Air Canada",
  WJA: "WestJet",
  BAW: "British Airways",
  DLH: "Lufthansa",
  AFR: "Air France",
  KLM: "KLM",
  VIR: "Virgin Atlantic",
  ANA: "ANA",
  JAL: "JAL",
  EVA: "EVA Air",
  KAL: "Korean Air",
  AAR: "Asiana",
  CPA: "Cathay Pacific",
  SIA: "Singapore",
  UAE: "Emirates",
  QTR: "Qatar",
  FDX: "FedEx",
  UPS: "UPS",
  GTI: "Atlas Air",
  EJA: "NetJets",
};

function titleCaseAircraft(raw: string): string {
  const s = raw.trim();
  if (!s) return "";
  // Normalize ALL-CAPS manufacturer prefixes cleanly (e.g. "BOEING 737-800" -> "Boeing 737-800")
  return s
    .replace(/\bBOEING\b/gi, "Boeing")
    .replace(/\bAIRBUS\b/gi, "Airbus")
    .replace(/\bEMBRAER\b/gi, "Embraer")
    .replace(/\bBOMBARDIER\b/gi, "Bombardier")
    .replace(/\bCESSNA\b/gi, "Cessna")
    .replace(/\bDE HAVILLAND\b/gi, "De Havilland")
    .replace(/\bMCDONNELL DOUGLAS\b/gi, "MD")
    .replace(/\bGULFSTREAM\b/gi, "Gulfstream")
    .replace(/\bPIPER\b/gi, "Piper")
    .replace(/\bCIRRUS\b/gi, "Cirrus")
    .replace(/\bBEECH\b/gi, "Beech")
    .replace(/\s+/g, " ")
    .slice(0, 34);
}

function formatDisplayFlight(callsign: string, airlineName: string): string {
  const cs = callsign.trim().toUpperCase();
  if (!cs) return "";
  const m = cs.match(/^([A-Z]{3})(\d+[A-Z]?)$/);
  if (m) {
    const prefix = m[1];
    const num = m[2];
    const shortAirline =
      ICAO_AIRLINES[prefix] ||
      (airlineName ? airlineName.replace(/\s+(Airlines?|Air Lines?|Airways)$/i, "").trim() : prefix);
    return `${shortAirline} ${num}`;
  }
  return cs;
}

async function geocodeCityCoords(query: string): Promise<{ lat: number; lon: number } | null> {
  const clean = query.trim().slice(0, 64);
  if (!clean) return null;
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(clean)}&count=1&language=en&format=json`;
  const resp = await fetch(url, {
    headers: { "User-Agent": "TvFreedom/1.0" },
    cf: { cacheTtl: 86400, cacheEverything: true },
  });
  if (!resp.ok) return null;
  const data = (await resp.json()) as GeoResponse;
  const first = data.results?.[0];
  if (!first || typeof first.latitude !== "number" || typeof first.longitude !== "number") return null;
  return { lat: first.latitude, lon: first.longitude };
}

async function fetchAdsbNearby(lat: number, lon: number, radiusNm: number): Promise<RawAircraft[]> {
  const endpoints = [
    `https://opendata.adsb.fi/api/v2/lat/${lat}/lon/${lon}/dist/${radiusNm}`,
    `https://api.adsb.lol/v2/lat/${lat}/lon/${lon}/dist/${radiusNm}`,
  ];
  for (const url of endpoints) {
    try {
      const resp = await fetch(url, {
        headers: { "User-Agent": "TvFreedom/1.0" },
        cf: { cacheTtl: 15, cacheEverything: true },
      });
      if (!resp.ok) continue;
      const data = (await resp.json()) as AdsbResponse;
      const list = data.ac || data.aircraft;
      if (Array.isArray(list)) return list;
    } catch {
      // Try next fallback ADS-B source
    }
  }
  return [];
}

async function lookupRoute(callsign: string): Promise<{
  airline: string;
  origin: string;
  originCity: string;
  dest: string;
  destCity: string;
} | null> {
  const cs = callsign.trim().toUpperCase();
  if (!/^[A-Z]{3}\d{1,4}[A-Z]?$/.test(cs)) return null;
  try {
    const resp = await fetch(`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(cs)}`, {
      headers: { "User-Agent": "TvFreedom/1.0" },
      cf: { cacheTtl: 10800, cacheEverything: true },
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as AdsbDbRoute;
    const fr = data.response?.flightroute;
    if (!fr) return null;
    return {
      airline: String(fr.airline?.name || "").trim(),
      origin: String(fr.origin?.iata_code || "").trim(),
      originCity: String(fr.origin?.municipality || "").trim(),
      dest: String(fr.destination?.iata_code || "").trim(),
      destCity: String(fr.destination?.municipality || "").trim(),
    };
  } catch {
    return null;
  }
}

export async function getOverheadPlanes(request: Request, cityOverride: string): Promise<PlanesResult> {
  const nowIso = new Date().toISOString();
  let lat: number | null = null;
  let lon: number | null = null;

  if (cityOverride.trim()) {
    const geo = await geocodeCityCoords(cityOverride).catch(() => null);
    if (geo) {
      lat = geo.lat;
      lon = geo.lon;
    }
  }
  if (lat === null || lon === null) {
    const cf = (request as Request & { cf?: Record<string, unknown> }).cf;
    const cfLat = Number(cf?.latitude);
    const cfLon = Number(cf?.longitude);
    if (Number.isFinite(cfLat) && Number.isFinite(cfLon)) {
      lat = cfLat;
      lon = cfLon;
    }
  }
  if (lat === null || lon === null) {
    return { ok: false, count: 0, closest: null, nearby: [], updatedAt: nowIso };
  }

  const rLat = Math.round(lat * 100) / 100;
  const rLon = Math.round(lon * 100) / 100;
  const rawList = await fetchAdsbNearby(rLat, rLon, 12);

  // Filter to airborne aircraft with valid numeric altitude & distance
  const airborne = rawList
    .filter((a) => {
      if (!a || a.alt_baro === "ground") return false;
      const alt = Number(a.alt_baro);
      const dst = Number(a.dst);
      if (!Number.isFinite(alt) || alt < 400) return false;
      if (!Number.isFinite(dst) || dst > 12) return false;
      const cs = String(a.flight || a.r || "").trim();
      return cs.length >= 3;
    })
    .sort((a, b) => Number(a.dst ?? 99) - Number(b.dst ?? 99));

  if (airborne.length === 0) {
    return { ok: true, count: 0, closest: null, nearby: [], updatedAt: nowIso };
  }

  // Prefer closest commercial airline flight if one is within 2 nm of the absolute closest plane
  const topCandidates = airborne.slice(0, 5);
  const top3Raw = topCandidates.slice(0, 3);

  const enriched = await Promise.all(
    top3Raw.map(async (a, idx): Promise<OverheadPlane> => {
      const callsign = String(a.flight || a.r || "").trim().toUpperCase();
      // Only perform route lookup for top 2 closest flights to stay ultra-fast
      const route = idx < 2 ? await lookupRoute(callsign) : null;
      const airline = route?.airline || "";
      const aircraft = titleCaseAircraft(String(a.desc || a.t || ""));
      const altFt = Math.round(Number(a.alt_baro) / 100) * 100;
      const speedMph = Number.isFinite(Number(a.gs)) ? Math.round(Number(a.gs) * 1.15078) : 0;
      const distMi = Math.round(Number(a.dst ?? 0) * 1.15078 * 10) / 10;
      const heading = Number.isFinite(Number(a.track)) ? Math.round(Number(a.track)) : 0;

      return {
        callsign,
        displayFlight: formatDisplayFlight(callsign, airline),
        airline,
        aircraft,
        origin: route?.origin || "",
        originCity: route?.originCity || "",
        dest: route?.dest || "",
        destCity: route?.destCity || "",
        altFt,
        speedMph,
        distMi,
        heading,
      };
    })
  );

  // If #2 has a resolved commercial route and is nearly as close as #1 (within 2.5 mi), showcase it!
  let closest = enriched[0];
  if (
    enriched.length >= 2 &&
    !closest.origin &&
    enriched[1].origin &&
    enriched[1].distMi <= closest.distMi + 2.5
  ) {
    closest = enriched[1];
  }

  return {
    ok: true,
    count: airborne.length,
    closest,
    nearby: enriched,
    updatedAt: nowIso,
  };
}
