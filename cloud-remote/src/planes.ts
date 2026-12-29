/**
 * Live "Planes Overhead" ADS-B radar lookup for the TV Freedom home screen.
 *
 * Uses free, zero-API-key community ADS-B feeds (opendata.adsb.fi with adsb.lol fallback)
 * plus adsbdb.com callsign-to-route resolution, using Cloudflare's automatic geo
 * coordinates (or optional saved weatherCity override).
 *
 * Computes exact relative North/East distance (dxMi, dyMi) from home so the TV
 * can render a live mini radar scope showing home, nearby traffic, and flight direction.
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
  dxMi: number; // +East / -West miles from home
  dyMi: number; // +North / -South miles from home
  heading: number; // 0=North, 90=East, 180=South, 270=West
}

export interface RadarBlip {
  dxMi: number;
  dyMi: number;
  heading: number;
  speedMph: number;
  distMi: number;
}

export interface PlanesResult {
  ok: boolean;
  count: number;
  closest: OverheadPlane | null;
  nearby: OverheadPlane[];
  blips: RadarBlip[];
  updatedAt: string;
}

interface RawAircraft {
  flight?: string;
  r?: string;
  t?: string;
  desc?: string;
  lat?: number;
  lon?: number;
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
      origin?: { iata_code?: string; municipality?: string; latitude?: number; longitude?: number };
      destination?: { iata_code?: string; municipality?: string; latitude?: number; longitude?: number };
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

const ICAO_AIRCRAFT_TYPES: Record<string, string> = {
  B737: "Boeing 737-700",
  B738: "Boeing 737-800",
  B739: "Boeing 737-900",
  B38M: "Boeing 737 MAX 8",
  B39M: "Boeing 737 MAX 9",
  B752: "Boeing 757-200",
  B753: "Boeing 757-300",
  B763: "Boeing 767-300",
  B764: "Boeing 767-400",
  B772: "Boeing 777-200",
  B77L: "Boeing 777-200LR",
  B77W: "Boeing 777-300ER",
  B788: "Boeing 787-8",
  B789: "Boeing 787-9",
  B78X: "Boeing 787-10",
  B744: "Boeing 747-400",
  B748: "Boeing 747-8",
  A319: "Airbus A319",
  A320: "Airbus A320",
  A20N: "Airbus A320neo",
  A321: "Airbus A321",
  A21N: "Airbus A321neo",
  A332: "Airbus A330-200",
  A333: "Airbus A330-300",
  A339: "Airbus A330-900",
  A359: "Airbus A350-900",
  A35K: "Airbus A350-1000",
  A388: "Airbus A380",
  BCS1: "Airbus A220-100",
  BCS3: "Airbus A220-300",
  E170: "Embraer E170",
  E75L: "Embraer E175",
  E75S: "Embraer E175",
  E190: "Embraer E190",
  E195: "Embraer E195",
  CRJ2: "CRJ-200",
  CRJ7: "CRJ-700",
  CRJ9: "CRJ-900",
  DH8D: "Dash 8-400",
  C172: "Cessna 172",
  C182: "Cessna 182",
  C208: "Cessna Caravan",
  PC12: "Pilatus PC-12",
  SR22: "Cirrus SR22",
  B190: "Beech 1900",
  MD11: "MD-11",
};

function friendlyAircraftName(descRaw: string, typeRaw: string): string {
  const code = typeRaw.trim().toUpperCase();
  if (code && ICAO_AIRCRAFT_TYPES[code]) {
    return ICAO_AIRCRAFT_TYPES[code];
  }
  const s = descRaw.trim();
  if (!s) return code;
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
    .slice(0, 32);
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

function computeRelativeMiles(
  homeLat: number,
  homeLon: number,
  planeLat: unknown,
  planeLon: unknown
): { dxMi: number; dyMi: number; distMi: number } | null {
  const pLat = Number(planeLat);
  const pLon = Number(planeLon);
  if (!Number.isFinite(pLat) || !Number.isFinite(pLon)) return null;
  const dyMi = (pLat - homeLat) * 69.0;
  const dxMi = (pLon - homeLon) * 69.0 * Math.cos((homeLat * Math.PI) / 180);
  const distMi = Math.hypot(dxMi, dyMi);
  return {
    dxMi: Math.round(dxMi * 100) / 100,
    dyMi: Math.round(dyMi * 100) / 100,
    distMi: Math.round(distMi * 10) / 10,
  };
}

async function geocodeCityCoords(query: string): Promise<{ lat: number; lon: number } | null> {
  const clean = query.trim().slice(0, 120);
  if (!clean) return null;

  // If it looks like a street address (has leading street number + space), try US Census exact address geocoder first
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
          result?: { addressMatches?: Array<{ coordinates?: { x?: number; y?: number } }> };
        };
        const coords = data.result?.addressMatches?.[0]?.coordinates;
        if (coords && typeof coords.y === "number" && typeof coords.x === "number") {
          return { lat: coords.y, lon: coords.x };
        }
      }
    } catch {
      // Fall back to Open-Meteo geocoder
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
  if (!first || typeof first.latitude !== "number" || typeof first.longitude !== "number") return null;
  return { lat: first.latitude, lon: first.longitude };
}

function haversineMi(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  return 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function bearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = Math.PI / 180;
  const p1 = lat1 * toRad;
  const p2 = lat2 * toRad;
  const dl = (lon2 - lon1) * toRad;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function isRoutePlausible(
  planeLat: number,
  planeLon: number,
  heading: number | null,
  origLat: unknown,
  origLon: unknown,
  destLat: unknown,
  destLon: unknown
): boolean {
  const oLat = Number(origLat);
  const oLon = Number(origLon);
  const dLat = Number(destLat);
  const dLon = Number(destLon);
  if (!Number.isFinite(oLat) || !Number.isFinite(oLon) || !Number.isFinite(dLat) || !Number.isFinite(dLon)) {
    return false;
  }
  const directMi = haversineMi(oLat, oLon, dLat, dLon);
  const toPlaneMi = haversineMi(oLat, oLon, planeLat, planeLon);
  const fromPlaneMi = haversineMi(planeLat, planeLon, dLat, dLon);

  // Reject stale schedules in another region (e.g., LA -> SF or ATL -> PHL reported over Seattle)
  if (toPlaneMi + fromPlaneMi > directMi * 1.28 + 55) {
    return false;
  }

  // When cruising well away from both airports, reject obviously reversed return legs
  if (heading !== null && toPlaneMi > 30 && fromPlaneMi > 30) {
    const toDest = bearingDeg(planeLat, planeLon, dLat, dLon);
    const diff = Math.abs(((heading - toDest + 540) % 360) - 180);
    if (diff > 80) {
      return false;
    }
  }
  return true;
}

async function fetchAdsbNearby(lat: number, lon: number, radiusNm: number): Promise<RawAircraft[]> {
  const endpoints = [
    `https://opendata.adsb.fi/api/v2/lat/${lat}/lon/${lon}/dist/${radiusNm}`,
    `https://api.adsb.lol/v2/lat/${lat}/lon/${lon}/dist/${radiusNm}`,
  ];
  let fallbackEmpty: RawAircraft[] = [];
  for (const url of endpoints) {
    try {
      const resp = await fetch(url, {
        headers: { "User-Agent": "TvFreedom/1.0" },
        cf: { cacheTtl: 15, cacheEverything: true },
      });
      if (!resp.ok) continue;
      const data = (await resp.json()) as AdsbResponse;
      const list = data.ac || data.aircraft;
      if (Array.isArray(list)) {
        if (list.length > 0) return list;
        fallbackEmpty = list;
      }
    } catch {
      // Try fallback ADS-B source
    }
  }
  return fallbackEmpty;
}

async function lookupRoute(
  callsign: string,
  planeLat: number,
  planeLon: number,
  heading: number | null
): Promise<{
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

    const airline = String(fr.airline?.name || "").trim();
    const plausible = isRoutePlausible(
      planeLat,
      planeLon,
      heading,
      fr.origin?.latitude,
      fr.origin?.longitude,
      fr.destination?.latitude,
      fr.destination?.longitude
    );
    if (!plausible) {
      // Keep airline name if useful, but drop the stale/impossible city pair!
      return { airline, origin: "", originCity: "", dest: "", destCity: "" };
    }

    return {
      airline,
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
    return { ok: false, count: 0, closest: null, nearby: [], blips: [], updatedAt: nowIso };
  }

  const rLat = Math.round(lat * 100) / 100;
  const rLon = Math.round(lon * 100) / 100;
  const rawList = await fetchAdsbNearby(rLat, rLon, 12);

  // Filter to airborne aircraft with valid numeric altitude & coordinates
  const airborne = rawList
    .map((a) => {
      if (!a || a.alt_baro === "ground") return null;
      const alt = Number(a.alt_baro);
      if (!Number.isFinite(alt) || alt < 400) return null;
      const rel = computeRelativeMiles(lat!, lon!, a.lat, a.lon);
      if (!rel || rel.distMi > 14) return null;
      const cs = String(a.flight || a.r || "").trim();
      if (cs.length < 3) return null;
      return { raw: a, rel };
    })
    .filter((x): x is { raw: RawAircraft; rel: { dxMi: number; dyMi: number; distMi: number } } => x !== null)
    .sort((a, b) => a.rel.distMi - b.rel.distMi);

  if (airborne.length === 0) {
    return { ok: true, count: 0, closest: null, nearby: [], blips: [], updatedAt: nowIso };
  }

  const blips: RadarBlip[] = airborne.slice(0, 8).map((entry) => ({
    dxMi: entry.rel.dxMi,
    dyMi: entry.rel.dyMi,
    heading: Number.isFinite(Number(entry.raw.track)) ? Math.round(Number(entry.raw.track)) : 0,
    speedMph: Number.isFinite(Number(entry.raw.gs)) ? Math.round(Number(entry.raw.gs) * 1.15078) : 0,
    distMi: entry.rel.distMi,
  }));

  const top3Raw = airborne.slice(0, 3);
  const enriched = await Promise.all(
    top3Raw.map(async (entry, idx): Promise<OverheadPlane> => {
      const a = entry.raw;
      const callsign = String(a.flight || a.r || "").trim().toUpperCase();
      const heading = Number.isFinite(Number(a.track)) ? Math.round(Number(a.track)) : 0;
      const validHeading = Number.isFinite(Number(a.track)) ? heading : null;
      const route =
        idx < 2 && typeof a.lat === "number" && typeof a.lon === "number"
          ? await lookupRoute(callsign, a.lat, a.lon, validHeading)
          : null;
      const airline = route?.airline || "";
      const aircraft = friendlyAircraftName(String(a.desc || ""), String(a.t || ""));
      const altFt = Math.round(Number(a.alt_baro) / 100) * 100;
      const speedMph = Number.isFinite(Number(a.gs)) ? Math.round(Number(a.gs) * 1.15078) : 0;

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
        distMi: entry.rel.distMi,
        dxMi: entry.rel.dxMi,
        dyMi: entry.rel.dyMi,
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
    blips,
    updatedAt: nowIso,
  };
}
