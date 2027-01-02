/**
 * Jellyfin 12.4 API client & TV remote-playback helper for tv-freedom.
 *
 * Uses `Authorization: MediaBrowser Token="..."` (required by Jellyfin 12.x;
 * never sends legacy `X-Emby-Token`). Credentials come strictly from
 * Cloudflare Worker secrets (`JELLYFIN_URL`, `JELLYFIN_API_KEY`).
 */

export interface JellyfinConfig {
  url: string;
  apiKey: string;
  userId?: string;
}

export interface JellyfinItem {
  id: string;
  name: string;
  type: "Movie" | "Series" | "Episode" | string;
  seriesName?: string;
  seriesId?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  year?: number;
  playbackPositionTicks?: number;
  runTimeTicks?: number;
  progressPct?: number;
  subtitle?: string;
}

export interface JellyfinSession {
  id: string;
  client: string;
  deviceName: string;
  deviceId: string;
  userName?: string;
  supportsRemoteControl: boolean;
  supportsMediaControl: boolean;
  playableMediaTypes: string[];
  lastActivityDate: string;
  nowPlaying?: {
    id: string;
    name: string;
    seriesName?: string;
    type?: string;
    isPaused: boolean;
  };
}

export interface JellyfinChannelEntry {
  key: string;
  names: string[];
  number: string;
}

interface RawJfItem {
  Id?: string;
  Name?: string;
  Type?: string;
  SeriesName?: string;
  SeriesId?: string;
  ParentIndexNumber?: number;
  IndexNumber?: number;
  ProductionYear?: number;
  RunTimeTicks?: number;
  UserData?: {
    PlaybackPositionTicks?: number;
    PlayedPercentage?: number;
    Played?: boolean;
  };
}

interface RawJfSession {
  Id?: string;
  Client?: string;
  DeviceName?: string;
  DeviceId?: string;
  UserName?: string;
  SupportsRemoteControl?: boolean;
  SupportsMediaControl?: boolean;
  PlayableMediaTypes?: string[];
  LastActivityDate?: string;
  NowPlayingItem?: {
    Id?: string;
    Name?: string;
    SeriesName?: string;
    Type?: string;
  };
  PlayState?: {
    IsPaused?: boolean;
  };
}

const cachedUserIds = new Map<string, { userId: string; at: number }>();
const USER_CACHE_TTL_MS = 10 * 60 * 1000;

export function getJellyfinConfig(env: {
  JELLYFIN_URL?: string;
  JELLYFIN_API_KEY?: string;
  JELLYFIN_USER_ID?: string;
}): JellyfinConfig | null {
  const rawUrl = (env.JELLYFIN_URL || "").trim().replace(/\/+$/, "");
  const apiKey = (env.JELLYFIN_API_KEY || "").trim();
  if (!rawUrl || !apiKey) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  } catch {
    return null;
  }
  return {
    url: rawUrl,
    apiKey,
    userId: (env.JELLYFIN_USER_ID || "").trim() || undefined,
  };
}

function buildAuthHeader(apiKey: string): string {
  // Jellyfin 12 requires `Authorization: MediaBrowser Token="..."`
  const safe = apiKey.replace(/["\r\n]/g, "");
  return `MediaBrowser Client="TV Freedom", Device="Cloudflare", DeviceId="tv-freedom-cloud", Version="1.0.0", Token="${safe}"`;
}

async function jfFetch<T>(
  cfg: JellyfinConfig,
  path: string,
  options: { method?: string; body?: unknown; timeoutMs?: number } = {}
): Promise<{ ok: true; status: number; data: T } | { ok: false; status: number; error: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);
  try {
    const headers: Record<string, string> = {
      Authorization: buildAuthHeader(cfg.apiKey),
      Accept: "application/json",
    };
    let bodyStr: string | undefined;
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
      bodyStr = JSON.stringify(options.body);
    }
    const resp = await fetch(`${cfg.url}${path}`, {
      method: options.method || "GET",
      headers,
      body: bodyStr,
      signal: controller.signal,
    });
    if (!resp.ok) {
      const text = (await resp.text().catch(() => "")).slice(0, 200);
      return {
        ok: false,
        status: resp.status,
        error: text || `Jellyfin HTTP ${resp.status}`,
      };
    }
    if (resp.status === 204) {
      return { ok: true, status: 204, data: undefined as T };
    }
    const ct = resp.headers.get("content-type") || "";
    if (ct.includes("application/json")) {
      const data = (await resp.json()) as T;
      return { ok: true, status: resp.status, data };
    }
    const text = await resp.text().catch(() => "");
    return { ok: true, status: resp.status, data: text as unknown as T };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function resolveUserId(cfg: JellyfinConfig): Promise<string | null> {
  if (cfg.userId) return cfg.userId;
  const cached = cachedUserIds.get(cfg.url);
  if (cached && Date.now() - cached.at < USER_CACHE_TTL_MS) {
    return cached.userId;
  }
  const res = await jfFetch<Array<{ Id?: string; Policy?: { IsAdministrator?: boolean } }>>(cfg, "/Users");
  if (!res.ok || !Array.isArray(res.data) || res.data.length === 0) return null;
  const admin = res.data.find((u) => u.Policy?.IsAdministrator && u.Id) || res.data.find((u) => u.Id);
  if (!admin?.Id) return null;
  cachedUserIds.set(cfg.url, { userId: admin.Id, at: Date.now() });
  return admin.Id;
}

function mapItem(raw: RawJfItem): JellyfinItem {
  const pos = typeof raw.UserData?.PlaybackPositionTicks === "number" ? raw.UserData.PlaybackPositionTicks : 0;
  const rt = typeof raw.RunTimeTicks === "number" ? raw.RunTimeTicks : 0;
  const pct =
    typeof raw.UserData?.PlayedPercentage === "number"
      ? Math.round(raw.UserData.PlayedPercentage)
      : rt > 0 && pos > 0
      ? Math.min(99, Math.round((pos / rt) * 100))
      : 0;

  let subtitle = "";
  if (raw.Type === "Episode") {
    const epTag =
      typeof raw.ParentIndexNumber === "number" && typeof raw.IndexNumber === "number"
        ? `S${raw.ParentIndexNumber}E${raw.IndexNumber}`
        : "";
    subtitle = [raw.SeriesName || "", epTag, raw.Name || ""].filter(Boolean).join(" · ");
  } else if (raw.Type === "Movie") {
    subtitle = raw.ProductionYear ? `Movie · ${raw.ProductionYear}` : "Movie";
  } else if (raw.Type === "Series") {
    subtitle = raw.ProductionYear ? `TV Series · ${raw.ProductionYear}` : "TV Series";
  }

  return {
    id: String(raw.Id || ""),
    name: String(raw.Name || ""),
    type: String(raw.Type || ""),
    seriesName: raw.SeriesName || undefined,
    seriesId: raw.SeriesId || undefined,
    seasonNumber: typeof raw.ParentIndexNumber === "number" ? raw.ParentIndexNumber : undefined,
    episodeNumber: typeof raw.IndexNumber === "number" ? raw.IndexNumber : undefined,
    year: typeof raw.ProductionYear === "number" ? raw.ProductionYear : undefined,
    playbackPositionTicks: pos > 0 ? pos : undefined,
    runTimeTicks: rt > 0 ? rt : undefined,
    progressPct: pct > 0 ? pct : undefined,
    subtitle,
  };
}

function mapSession(raw: RawJfSession): JellyfinSession {
  return {
    id: String(raw.Id || ""),
    client: String(raw.Client || ""),
    deviceName: String(raw.DeviceName || ""),
    deviceId: String(raw.DeviceId || ""),
    userName: raw.UserName || undefined,
    supportsRemoteControl: Boolean(raw.SupportsRemoteControl),
    supportsMediaControl: Boolean(raw.SupportsMediaControl),
    playableMediaTypes: Array.isArray(raw.PlayableMediaTypes) ? raw.PlayableMediaTypes : [],
    lastActivityDate: String(raw.LastActivityDate || ""),
    nowPlaying: raw.NowPlayingItem?.Id
      ? {
          id: raw.NowPlayingItem.Id,
          name: String(raw.NowPlayingItem.Name || ""),
          seriesName: raw.NowPlayingItem.SeriesName || undefined,
          type: raw.NowPlayingItem.Type || undefined,
          isPaused: Boolean(raw.PlayState?.IsPaused),
        }
      : undefined,
  };
}

function scoreTvSession(s: JellyfinSession): number {
  if (!s.supportsRemoteControl) return -1;
  if (!s.playableMediaTypes.some((t) => t.toLowerCase() === "video")) return -1;

  const client = s.client.toLowerCase();
  const device = s.deviceName.toLowerCase();

  // Never hijack a desktop web browser tab
  if (client === "jellyfin web" && !device.includes("tv") && !device.includes("living room")) {
    return -1;
  }

  let score = 0;
  if (client.includes("android tv") || client.includes("androidtv")) score += 100;
  if (device.includes("living room") || device.includes("onn")) score += 50;
  if (client.includes("webos") || device.includes("lg") || device.includes("tv")) score += 20;
  if (s.nowPlaying) score += 15;
  return score;
}

/** Finds the best active, remotely controllable TV session (prefers Onn 4K Plus Android TV). */
export async function findActiveTvSession(cfg: JellyfinConfig): Promise<JellyfinSession | null> {
  const res = await jfFetch<RawJfSession[]>(cfg, "/Sessions");
  if (!res.ok || !Array.isArray(res.data)) return null;

  const candidates = res.data
    .map(mapSession)
    .map((s) => ({ s, score: scoreTvSession(s), ts: Date.parse(s.lastActivityDate) || 0 }))
    .filter((x) => x.score >= 0);

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.ts - a.ts;
  });

  // Ensure the top session isn't stale if multiple exist; Jellyfin only marks SupportsRemoteControl=true
  // while the client's websocket is connected, so top candidate is live.
  return candidates[0].s;
}

export async function getJellyfinHome(cfg: JellyfinConfig): Promise<{
  ok: true;
  resume: JellyfinItem[];
  nextUp: JellyfinItem[];
  activeSession: JellyfinSession | null;
} | { ok: false; error: string }> {
  const userId = await resolveUserId(cfg);
  if (!userId) return { ok: false, error: "Could not resolve Jellyfin user" };

  const [resumeRes, nextUpRes, activeSession] = await Promise.all([
    jfFetch<{ Items?: RawJfItem[] }>(
      cfg,
      `/Users/${encodeURIComponent(userId)}/Items/Resume?Limit=8&MediaTypes=Video&Fields=UserData`
    ),
    jfFetch<{ Items?: RawJfItem[] }>(
      cfg,
      `/Shows/NextUp?UserId=${encodeURIComponent(userId)}&Limit=10&Fields=UserData`
    ),
    findActiveTvSession(cfg),
  ]);

  if (!resumeRes.ok && !nextUpRes.ok) {
    return { ok: false, error: resumeRes.ok ? nextUpRes.error : resumeRes.error };
  }

  const resume = resumeRes.ok && Array.isArray(resumeRes.data?.Items)
    ? resumeRes.data.Items.map(mapItem).filter((i) => i.id)
    : [];
  const resumeIds = new Set(resume.map((r) => r.id));
  const nextUp = nextUpRes.ok && Array.isArray(nextUpRes.data?.Items)
    ? nextUpRes.data.Items.map(mapItem).filter((i) => i.id && !resumeIds.has(i.id))
    : [];

  return { ok: true, resume, nextUp, activeSession };
}

function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseSeasonEpisodeQuery(rawQuery: string): {
  baseQuery: string;
  season?: number;
  episode?: number;
} {
  const q = rawQuery.trim();
  const sxe = q.match(/\bs(?:eason)?\s*(\d{1,2})\s*(?:e(?:p(?:isode)?)?|x)\s*(\d{1,3})\b/i);
  if (sxe) {
    const base = q.replace(sxe[0], "").replace(/\s+/g, " ").trim();
    return {
      baseQuery: base || q,
      season: Number(sxe[1]),
      episode: Number(sxe[2]),
    };
  }
  return { baseQuery: q };
}

export async function searchJellyfin(
  cfg: JellyfinConfig,
  rawQuery: string,
  limit = 12
): Promise<{ ok: true; items: JellyfinItem[] } | { ok: false; error: string }> {
  const userId = await resolveUserId(cfg);
  if (!userId) return { ok: false, error: "Could not resolve Jellyfin user" };

  const { baseQuery } = parseSeasonEpisodeQuery(rawQuery);
  const clean = baseQuery.trim().slice(0, 100);
  if (!clean) return { ok: true, items: [] };

  const qs = new URLSearchParams({
    searchTerm: clean,
    Recursive: "true",
    IncludeItemTypes: "Movie,Series,Episode",
    Limit: String(Math.max(1, Math.min(25, limit))),
    Fields: "UserData",
  });

  const res = await jfFetch<{ Items?: RawJfItem[] }>(
    cfg,
    `/Users/${encodeURIComponent(userId)}/Items?${qs.toString()}`
  );
  if (!res.ok) return { ok: false, error: res.error };

  const normQ = normalizeText(clean);
  const mapped = (Array.isArray(res.data?.Items) ? res.data.Items : [])
    .map(mapItem)
    .filter((i) => i.id && i.name);

  mapped.sort((a, b) => {
    const score = (item: JellyfinItem): number => {
      const n = normalizeText(item.name);
      const sn = normalizeText(item.seriesName || "");
      let s = 0;
      if (n === normQ) s += 100;
      else if (n.startsWith(normQ)) s += 65;
      else if (n.includes(normQ)) s += 40;
      else if (sn === normQ) s += 30;

      if (item.type === "Series" || item.type === "Movie") s += 25;
      if ((item.playbackPositionTicks || 0) > 0) s += 5;
      return s;
    };
    return score(b) - score(a);
  });

  return { ok: true, items: mapped };
}

/** Resolves a Series ID into its Next Up episode (or specific S/E, or S1E1 fallback). */
export async function resolveSeriesEpisode(
  cfg: JellyfinConfig,
  userId: string,
  seriesId: string,
  wantedSeason?: number,
  wantedEpisode?: number
): Promise<JellyfinItem | null> {
  if (typeof wantedSeason === "number" && typeof wantedEpisode === "number") {
    const epRes = await jfFetch<{ Items?: RawJfItem[] }>(
      cfg,
      `/Shows/${encodeURIComponent(seriesId)}/Episodes?UserId=${encodeURIComponent(userId)}&Season=${wantedSeason}&Fields=UserData`
    );
    if (epRes.ok && Array.isArray(epRes.data?.Items)) {
      const exact = epRes.data.Items.find((e) => e.IndexNumber === wantedEpisode && e.Id);
      if (exact) return mapItem(exact);
    }
  }

  // First check Next Up for this series (includes in-progress episode if partially watched!)
  const nextUpRes = await jfFetch<{ Items?: RawJfItem[] }>(
    cfg,
    `/Shows/NextUp?UserId=${encodeURIComponent(userId)}&SeriesId=${encodeURIComponent(seriesId)}&Limit=1&Fields=UserData`
  );
  if (nextUpRes.ok && Array.isArray(nextUpRes.data?.Items) && nextUpRes.data.Items[0]?.Id) {
    return mapItem(nextUpRes.data.Items[0]);
  }

  // Fallback: first episode of the series
  const firstRes = await jfFetch<{ Items?: RawJfItem[] }>(
    cfg,
    `/Shows/${encodeURIComponent(seriesId)}/Episodes?UserId=${encodeURIComponent(userId)}&Limit=1&Fields=UserData`
  );
  if (firstRes.ok && Array.isArray(firstRes.data?.Items) && firstRes.data.Items[0]?.Id) {
    return mapItem(firstRes.data.Items[0]);
  }
  return null;
}

/** Resolves a play request ({ resume, itemId, query }) into a concrete playable Movie or Episode. */
export async function resolvePlayTarget(
  cfg: JellyfinConfig,
  req: { resume?: boolean; itemId?: string; query?: string; startPositionTicks?: number }
): Promise<{ ok: true; item: JellyfinItem; startPositionTicks?: number } | { ok: false; error: string }> {
  const userId = await resolveUserId(cfg);
  if (!userId) return { ok: false, error: "Could not resolve Jellyfin user" };

  if (req.resume) {
    const res = await jfFetch<{ Items?: RawJfItem[] }>(
      cfg,
      `/Users/${encodeURIComponent(userId)}/Items/Resume?Limit=1&MediaTypes=Video&Fields=UserData`
    );
    if (res.ok && Array.isArray(res.data?.Items) && res.data.Items[0]?.Id) {
      const item = mapItem(res.data.Items[0]);
      return { ok: true, item, startPositionTicks: computeResumeTicks(item) };
    }
    const nextRes = await jfFetch<{ Items?: RawJfItem[] }>(
      cfg,
      `/Shows/NextUp?UserId=${encodeURIComponent(userId)}&Limit=1&Fields=UserData`
    );
    if (nextRes.ok && Array.isArray(nextRes.data?.Items) && nextRes.data.Items[0]?.Id) {
      const item = mapItem(nextRes.data.Items[0]);
      return { ok: true, item, startPositionTicks: computeResumeTicks(item) };
    }
    return { ok: false, error: "Nothing in Continue Watching or Next Up" };
  }

  if (req.itemId) {
    const cleanId = req.itemId.replace(/[^a-zA-Z0-9_-]/g, "");
    if (!cleanId) return { ok: false, error: "Invalid itemId" };
    const itemRes = await jfFetch<RawJfItem>(
      cfg,
      `/Users/${encodeURIComponent(userId)}/Items/${encodeURIComponent(cleanId)}`
    );
    if (!itemRes.ok || !itemRes.data?.Id) {
      return { ok: false, error: itemRes.ok ? "Item not found" : itemRes.error };
    }
    const mapped = mapItem(itemRes.data);
    if (mapped.type === "Series") {
      const ep = await resolveSeriesEpisode(cfg, userId, mapped.id);
      if (!ep) return { ok: false, error: `No episodes found for ${mapped.name}` };
      return { ok: true, item: ep, startPositionTicks: computeResumeTicks(ep) };
    }
    const startTicks =
      typeof req.startPositionTicks === "number" && req.startPositionTicks >= 0
        ? req.startPositionTicks
        : computeResumeTicks(mapped);
    return { ok: true, item: mapped, startPositionTicks: startTicks };
  }

  const rawQuery = (req.query || "").trim();
  if (!rawQuery) {
    return { ok: false, error: "Missing query, itemId, or resume flag" };
  }

  const { season, episode } = parseSeasonEpisodeQuery(rawQuery);
  const searchRes = await searchJellyfin(cfg, rawQuery, 10);
  if (!searchRes.ok) return searchRes;
  if (searchRes.items.length === 0) {
    return { ok: false, error: `No Jellyfin match found for "${rawQuery}"` };
  }

  const top = searchRes.items[0];
  if (top.type === "Series") {
    const ep = await resolveSeriesEpisode(cfg, userId, top.id, season, episode);
    if (!ep) return { ok: false, error: `No episodes found for ${top.name}` };
    return { ok: true, item: ep, startPositionTicks: computeResumeTicks(ep) };
  }

  return { ok: true, item: top, startPositionTicks: computeResumeTicks(top) };
}

function computeResumeTicks(item: JellyfinItem): number | undefined {
  const pos = item.playbackPositionTicks || 0;
  // Resume if at least 10 seconds in (100,000,000 ticks = 10s) and < 95% watched
  if (pos < 100_000_000) return undefined;
  if (item.runTimeTicks && pos / item.runTimeTicks > 0.95) return undefined;
  return pos;
}

/** Sends PlayNow to a specific active Jellyfin TV session. */
export async function playItemOnSession(
  cfg: JellyfinConfig,
  sessionId: string,
  itemId: string,
  startPositionTicks?: number
): Promise<{ ok: true } | { ok: false; error: string }> {
  const qs = new URLSearchParams({
    playCommand: "PlayNow",
    itemIds: itemId,
  });
  if (typeof startPositionTicks === "number" && startPositionTicks > 0) {
    qs.set("startPositionTicks", String(Math.floor(startPositionTicks)));
  }
  const res = await jfFetch<unknown>(
    cfg,
    `/Sessions/${encodeURIComponent(sessionId)}/Playing?${qs.toString()}`,
    { method: "POST" }
  );
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true };
}

/** Sends an idempotent playstate command (Pause, Unpause, Stop, NextTrack, PreviousTrack) if TV is actively playing. */
export async function sendSessionPlaystate(
  cfg: JellyfinConfig,
  command: "Pause" | "Unpause" | "PlayPause" | "Stop" | "NextTrack" | "PreviousTrack"
): Promise<{ ok: true; handled: boolean; sessionId?: string } | { ok: false; error: string }> {
  const session = await findActiveTvSession(cfg);
  if (!session || !session.nowPlaying) {
    return { ok: true, handled: false };
  }
  const res = await jfFetch<unknown>(
    cfg,
    `/Sessions/${encodeURIComponent(session.id)}/Playing/${command}`,
    { method: "POST" }
  );
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, handled: true, sessionId: session.id };
}

function buildSpokenNames(rawName: string): string[] {
  const clean = rawName.trim();
  if (!clean) return [];
  const names = new Set<string>([clean]);

  // Spoken-friendly variant without punctuation (e.g. "Thor: Ragnarok" -> "Thor Ragnarok")
  const noPunct = clean
    .replace(/&/g, " and ")
    .replace(/[:'"!?,.–—-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (noPunct && noPunct !== clean) names.add(noPunct);

  // Short title before colon (e.g. "Silo: ..." or "Movie: Subtitle") if distinctive enough
  const colonIdx = clean.indexOf(":");
  if (colonIdx > 4) {
    const prefix = clean.slice(0, colonIdx).trim();
    if (prefix.length >= 5) names.add(prefix);
  }

  return Array.from(names).slice(0, 4);
}

/**
 * Builds up to 28 Google Home `availableChannels` entries from Jellyfin:
 * Channel 1 = "Continue Watching" / "Resume Jellyfin", followed by top
 * Continue Watching, Next Up, and Recently Added shows & movies.
 * Using SeriesId for shows ensures "change TV to Silo" always plays the latest Next Up episode.
 */
export async function getGoogleHomeChannels(cfg: JellyfinConfig): Promise<JellyfinChannelEntry[]> {
  const channels: JellyfinChannelEntry[] = [
    {
      key: "jf_resume",
      names: ["Continue Watching", "Resume Jellyfin", "Jellyfin Resume"],
      number: "1",
    },
  ];

  const userId = await resolveUserId(cfg);
  if (!userId) return channels;

  const [resumeRes, nextUpRes, latestRes] = await Promise.all([
    jfFetch<{ Items?: RawJfItem[] }>(
      cfg,
      `/Users/${encodeURIComponent(userId)}/Items/Resume?Limit=10&MediaTypes=Video`
    ),
    jfFetch<{ Items?: RawJfItem[] }>(
      cfg,
      `/Shows/NextUp?UserId=${encodeURIComponent(userId)}&Limit=15`
    ),
    jfFetch<RawJfItem[]>(
      cfg,
      `/Users/${encodeURIComponent(userId)}/Items/Latest?Limit=16&IncludeItemTypes=Movie,Series`
    ),
  ]);

  const seenNorm = new Set<string>(["continue watching", "resume jellyfin", "jellyfin resume"]);
  const seenKeys = new Set<string>(["jf_resume"]);

  const addEntry = (id: string, title: string) => {
    if (channels.length >= 28) return;
    const cleanId = id.trim();
    const cleanTitle = title.trim();
    if (!cleanId || !cleanTitle) return;
    const key = `jf_item_${cleanId}`;
    const norm = normalizeText(cleanTitle);
    if (!norm || seenKeys.has(key) || seenNorm.has(norm)) return;
    seenKeys.add(key);
    seenNorm.add(norm);
    channels.push({
      key,
      names: buildSpokenNames(cleanTitle),
      number: String(channels.length + 1),
    });
  };

  const addItems = (items: RawJfItem[] | undefined) => {
    if (!Array.isArray(items)) return;
    for (const raw of items) {
      if (raw.Type === "Episode" && raw.SeriesId && raw.SeriesName) {
        addEntry(raw.SeriesId, raw.SeriesName);
      } else if (raw.Id && raw.Name) {
        addEntry(raw.Id, raw.Name);
      }
    }
  };

  if (resumeRes.ok) addItems(resumeRes.data?.Items);
  if (nextUpRes.ok) addItems(nextUpRes.data?.Items);
  if (latestRes.ok) addItems(latestRes.data);

  return channels;
}
