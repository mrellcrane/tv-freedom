import { DurableObject } from "cloudflare:workers";
import { BackdropMode } from "./backdrops";
import { isValidGooglePhotosUrl } from "./google-photos";
import { TV_HOME_UPDATED, TV_HOME_VERSION } from "./tv-home";

export interface AppShortcut {
  id: string;
  name: string;
  pkg: string;
  color: string;
}

export interface InstalledApp {
  name: string;
  pkg: string;
}

export interface RemoteConfig {
  apps: AppShortcut[];
  inputLabels: Record<string, string>;
  onnInputId: string;
  weatherCity: string;
  weatherUnit: "F" | "C";
  backdropMode: BackdropMode;
  showPlanes: boolean;
  photosAlbumUrl: string;
}

export interface Env {
  TV_HUB: DurableObjectNamespace<TvHub>;
  REMOTE_PASSWORD: string;
  DEVICE_TOKEN: string;
  SESSION_SECRET: string;
  DIAG_TOKEN?: string;
}

const DEFAULT_APPS: AppShortcut[] = [
  { id: "jellyfin", name: "Jellyfin", pkg: "org.jellyfin.androidtv", color: "#7c3aed" },
  { id: "youtube", name: "YouTube", pkg: "com.google.android.youtube.tv", color: "#dc2626" },
  { id: "spotify", name: "Spotify", pkg: "com.spotify.tv.android", color: "#16a34a" },
];

const ALLOWED_COMMANDS = new Set([
  "ping",
  "set_wakelock",
  "configure_lg",
  "a11y_key",
  "launch_app",
  "list_apps",
  "smart_home",
  "lg_connect",
  "lg_list_inputs",
  "lg_switch_input",
  "lg_volume_up",
  "lg_volume_down",
  "lg_get_volume",
  "lg_mute",
  "lg_power_off",
  "wake_screen",
  "wake_wol",
  "wake_all",
  "sync_config",
  "reload_tv_home",
  "type_text",
  "text_backspace",
  "text_clear",
  "take_screenshot",
]);

const ALLOWED_KEYS = new Set([
  "DPAD_UP",
  "DPAD_DOWN",
  "DPAD_LEFT",
  "DPAD_RIGHT",
  "DPAD_CENTER",
  "BACK",
  "HOME",
  "PLAY_PAUSE",
  "NEXT",
  "PREVIOUS",
  "REWIND",
  "FAST_FORWARD",
  "STOP",
]);

interface PendingRequest {
  resolve: (value: Record<string, unknown>) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface LoginBucket {
  fails: number[];
  lockedUntil: number;
}

type LoginGuardStore = Record<string, LoginBucket>;

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_IP_MAX_FAILS = 5;
const LOGIN_IP_LOCK_MS = 15 * 60 * 1000;
const LOGIN_IP_SEVERE_FAILS = 10;
const LOGIN_IP_SEVERE_LOCK_MS = 30 * 60 * 1000;
const LOGIN_GLOBAL_MAX_FAILS = 20;
const LOGIN_GLOBAL_LOCK_MS = 15 * 60 * 1000;
const DEFAULT_LOG_TZ = "America/Los_Angeles";
const READ_CACHE_MS = 2500;

const PKG_RE = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/;
const INPUT_ID_RE = /^[A-Za-z0-9_.-]{1,64}$/;
const IPV4_RE = /^\d{1,3}(\.\d{1,3}){3}$/;
const MAC_RE = /^([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function isValidTimeZone(tz: string): boolean {
  if (!tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

function formatClockTime(tz: string): string {
  const safeTz = isValidTimeZone(tz) ? tz : DEFAULT_LOG_TZ;
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: safeTz,
      hourCycle: "h23",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(11, 19);
  }
}

function maskIpForLog(ip: string): string {
  const s = ip.trim();
  if (s.includes(".")) {
    const parts = s.split(".");
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.x.x`;
  }
  if (s.includes(":")) {
    const parts = s.split(":");
    return `${parts.slice(0, 2).join(":")}:*`;
  }
  return "client";
}

export class TvHub extends DurableObject<Env> {
  private pending = new Map<string, PendingRequest>();
  private inFlight = new Map<string, Promise<Record<string, unknown>>>();
  private readCache = new Map<string, { at: number; res: Record<string, unknown> }>();
  private cachedLogTz: string | null = null;
  private cmdSeq = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Allow lightweight keepalive pings without waking the Durable Object from hibernation
    this.ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair("ping", "pong")
    );
  }

  private async getLogTimeZone(): Promise<string> {
    if (this.cachedLogTz) return this.cachedLogTz;
    const stored = await this.ctx.storage.get<string>("logTimezone");
    const tz = stored && isValidTimeZone(stored) ? stored : DEFAULT_LOG_TZ;
    this.cachedLogTz = tz;
    return tz;
  }

  private async appendCloudLog(message: string): Promise<void> {
    const tz = await this.getLogTimeZone();
    await this.appendLog(`[${formatClockTime(tz)}] CLOUD: ${message}`);
  }

  private async handleLoginGuard(
    action: string,
    rawIp: string
  ): Promise<{ allowed: boolean; retryAfterSec?: number }> {
    const now = Date.now();
    const ip = (rawIp || "unknown").trim().slice(0, 64) || "unknown";
    const store: LoginGuardStore = { ...((await this.ctx.storage.get<LoginGuardStore>("loginGuard")) || {}) };

    // Prune stale buckets so Durable Object storage stays tiny
    for (const [k, b] of Object.entries(store)) {
      if (!b || !Array.isArray(b.fails)) {
        delete store[k];
        continue;
      }
      b.fails = b.fails.filter((ts) => now - ts < LOGIN_WINDOW_MS);
      if (b.fails.length === 0 && (!b.lockedUntil || b.lockedUntil <= now)) {
        delete store[k];
      }
    }
    const keys = Object.keys(store);
    if (keys.length > 100) {
      for (const k of keys.slice(0, keys.length - 100)) {
        if (k !== "__global__" && k !== ip) delete store[k];
      }
    }

    const globalBucket = store["__global__"];
    const ipBucket = store[ip];
    const activeLockUntil = Math.max(globalBucket?.lockedUntil || 0, ipBucket?.lockedUntil || 0);

    if (action === "check") {
      if (activeLockUntil > now) {
        return { allowed: false, retryAfterSec: Math.ceil((activeLockUntil - now) / 1000) };
      }
      return { allowed: true };
    }

    if (action === "success") {
      if (store[ip]) {
        delete store[ip];
        await this.ctx.storage.put("loginGuard", store);
      }
      return { allowed: true };
    }

    if (action === "fail") {
      const nextIp: LoginBucket = ipBucket ? { ...ipBucket, fails: [...ipBucket.fails] } : { fails: [], lockedUntil: 0 };
      const nextGlobal: LoginBucket = globalBucket
        ? { ...globalBucket, fails: [...globalBucket.fails] }
        : { fails: [], lockedUntil: 0 };

      nextIp.fails.push(now);
      nextGlobal.fails.push(now);

      let newlyLocked = false;
      if (nextIp.fails.length >= LOGIN_IP_SEVERE_FAILS) {
        nextIp.lockedUntil = Math.max(nextIp.lockedUntil, now + LOGIN_IP_SEVERE_LOCK_MS);
        newlyLocked = true;
      } else if (nextIp.fails.length >= LOGIN_IP_MAX_FAILS) {
        nextIp.lockedUntil = Math.max(nextIp.lockedUntil, now + LOGIN_IP_LOCK_MS);
        newlyLocked = true;
      }

      if (nextGlobal.fails.length >= LOGIN_GLOBAL_MAX_FAILS) {
        nextGlobal.lockedUntil = Math.max(nextGlobal.lockedUntil, now + LOGIN_GLOBAL_LOCK_MS);
        newlyLocked = true;
      }

      store[ip] = nextIp;
      store["__global__"] = nextGlobal;
      await this.ctx.storage.put("loginGuard", store);

      const lockUntil = Math.max(nextIp.lockedUntil, nextGlobal.lockedUntil);
      if (newlyLocked && lockUntil > now) {
        await this.appendCloudLog(
          `Login rate-limited for ${maskIpForLog(ip)} (${nextIp.fails.length} failed attempts)`
        );
      }
      if (lockUntil > now) {
        return { allowed: false, retryAfterSec: Math.ceil((lockUntil - now) / 1000) };
      }
      return { allowed: true };
    }

    return { allowed: true };
  }

  private async loadConfig(): Promise<RemoteConfig> {
    const stored = await this.ctx.storage.get<Partial<RemoteConfig>>("config");
    const bm = stored?.backdropMode;
    const backdropMode: BackdropMode =
      bm === "museum" || bm === "earth" || bm === "living" || bm === "photos" ? bm : "landscapes";
    return {
      apps: Array.isArray(stored?.apps) && stored.apps.length > 0 ? stored.apps : DEFAULT_APPS,
      inputLabels: stored?.inputLabels && typeof stored.inputLabels === "object" ? stored.inputLabels : {},
      onnInputId: typeof stored?.onnInputId === "string" ? stored.onnInputId : "",
      weatherCity: typeof stored?.weatherCity === "string" ? stored.weatherCity : "",
      weatherUnit: stored?.weatherUnit === "C" ? "C" : "F",
      backdropMode,
      showPlanes: typeof stored?.showPlanes === "boolean" ? stored.showPlanes : true,
      photosAlbumUrl: typeof stored?.photosAlbumUrl === "string" ? stored.photosAlbumUrl : "",
    };
  }

  private getOnnSocket(): WebSocket | null {
    const sockets = this.ctx.getWebSockets("onn");
    return sockets.length > 0 ? sockets[sockets.length - 1] : null;
  }

  private broadcastUi(payload: Record<string, unknown>): void {
    const text = JSON.stringify(payload);
    for (const ws of this.ctx.getWebSockets("ui")) {
      try {
        ws.send(text);
      } catch {
        // Ignore stale UI sockets
      }
    }
  }

  private async buildState(): Promise<Record<string, unknown>> {
    const onnWs = this.getOnnSocket();
    const [config, heartbeat, heartbeatAt, inputs, volume, installedApps, logs] = await Promise.all([
      this.loadConfig(),
      this.ctx.storage.get<Record<string, unknown>>("lastHeartbeat"),
      this.ctx.storage.get<number>("lastHeartbeatAt"),
      this.ctx.storage.get<unknown[]>("lastInputs"),
      this.ctx.storage.get<Record<string, unknown>>("lastVolume"),
      this.ctx.storage.get<InstalledApp[]>("installedApps"),
      this.ctx.storage.get<string[]>("logs"),
    ]);

    const hbAgeSec = typeof heartbeatAt === "number"
      ? Math.round(((Date.now() - heartbeatAt) / 1000) * 10) / 10
      : null;

    return {
      ok: true,
      onnConnected: onnWs !== null,
      heartbeat: heartbeat ?? null,
      heartbeatAgeSec: hbAgeSec,
      inputs: Array.isArray(inputs) ? inputs : [],
      volume: volume ?? null,
      installedApps: Array.isArray(installedApps) ? installedApps : [],
      config,
      logs: Array.isArray(logs) ? logs : [],
    };
  }

  private async appendLog(line: string): Promise<void> {
    const logs = (await this.ctx.storage.get<string[]>("logs")) || [];
    logs.push(line);
    if (logs.length > 80) logs.splice(0, logs.length - 80);
    await this.ctx.storage.put("logs", logs);
  }

  private sanitizeCommand(
    cmd: string,
    rawArgs: Record<string, unknown>
  ): { ok: true; cmd: string; args: Record<string, unknown>; force?: boolean } | { ok: false; error: string } {
    if (!ALLOWED_COMMANDS.has(cmd)) {
      return { ok: false, error: `Command not allowlisted: ${cmd}` };
    }
    const args = rawArgs && typeof rawArgs === "object" ? rawArgs : {};

    switch (cmd) {
      case "a11y_key": {
        const key = String(args.key || "").trim().toUpperCase();
        if (!ALLOWED_KEYS.has(key)) {
          return { ok: false, error: `Key not allowlisted: ${key}` };
        }
        return { ok: true, cmd, args: { key } };
      }
      case "launch_app": {
        const pkg = String(args.pkg || "").trim();
        const app = String(args.app || "").trim().toLowerCase();
        if (pkg) {
          if (!PKG_RE.test(pkg)) return { ok: false, error: "Invalid package name" };
          return { ok: true, cmd, args: { pkg } };
        }
        if (app && /^[a-z0-9_-]{1,32}$/.test(app)) {
          return { ok: true, cmd, args: { app } };
        }
        return { ok: false, error: "Missing valid app or pkg" };
      }
      case "lg_switch_input": {
        const inputId = String(args.inputId || "").trim();
        if (!INPUT_ID_RE.test(inputId)) {
          return { ok: false, error: "Invalid inputId" };
        }
        return { ok: true, cmd, args: { inputId } };
      }
      case "lg_connect":
      case "lg_list_inputs":
      case "lg_get_volume": {
        return { ok: true, cmd, args: {}, force: Boolean(args.force) };
      }
      case "lg_mute": {
        return { ok: true, cmd, args: { mute: Boolean(args.mute) } };
      }
      case "set_wakelock": {
        return { ok: true, cmd, args: { enabled: Boolean(args.enabled) } };
      }
      case "configure_lg": {
        const out: Record<string, unknown> = {};
        const ip = String(args.ip || "").trim();
        const mac = String(args.mac || "").trim();
        if (ip) {
          if (!IPV4_RE.test(ip)) return { ok: false, error: "Invalid IPv4 format" };
          out.ip = ip;
        }
        if (mac) {
          if (!MAC_RE.test(mac)) return { ok: false, error: "Invalid MAC address format" };
          out.mac = mac.toUpperCase();
        }
        return { ok: true, cmd, args: out };
      }
      case "smart_home": {
        const inputId = String(args.inputId || "").trim();
        if (inputId && !INPUT_ID_RE.test(inputId)) {
          return { ok: false, error: "Invalid inputId" };
        }
        return { ok: true, cmd, args: inputId ? { inputId } : {} };
      }
      case "type_text": {
        const cleanText = String(args.text || "").replace(/[\x00-\x1f\x7f]/g, "").slice(0, 256);
        const submit = Boolean(args.submit);
        if (!cleanText && !submit) {
          return { ok: false, error: "Empty text" };
        }
        return { ok: true, cmd, args: { text: cleanText, submit } };
      }
      case "text_backspace": {
        const rawCount = Number(args.count ?? 1);
        const count = Number.isFinite(rawCount) ? Math.max(1, Math.min(64, Math.round(rawCount))) : 1;
        return { ok: true, cmd, args: { count } };
      }
      case "text_clear": {
        return { ok: true, cmd, args: {} };
      }
      case "take_screenshot": {
        const rawW = Number(args.maxWidth ?? 1280);
        const rawQ = Number(args.quality ?? 80);
        const maxWidth = Number.isFinite(rawW) ? Math.max(320, Math.min(1920, Math.round(rawW))) : 1280;
        const quality = Number.isFinite(rawQ) ? Math.max(40, Math.min(92, Math.round(rawQ))) : 80;
        return { ok: true, cmd, args: { maxWidth, quality } };
      }
      case "sync_config": {
        return { ok: true, cmd, args };
      }
      default:
        return { ok: true, cmd, args: {} };
    }
  }

  private async sendOnnCommand(
    cmd: string,
    args: Record<string, unknown>,
    timeoutMs = 12000
  ): Promise<Record<string, unknown>> {
    const clean = this.sanitizeCommand(cmd, args);
    if (!clean.ok) return { ok: false, error: clean.error };

    const ws = this.getOnnSocket();
    if (!ws) {
      return { ok: false, error: "Onn 4K Plus is not connected" };
    }

    // Invalidate short-lived read caches when mutating LG state
    if (
      clean.cmd === "lg_switch_input" ||
      clean.cmd === "lg_power_off" ||
      clean.cmd === "lg_connect" ||
      clean.cmd === "smart_home"
    ) {
      this.readCache.delete("lg_list_inputs");
      this.readCache.delete("lg_get_volume");
    } else if (
      clean.cmd === "lg_volume_up" ||
      clean.cmd === "lg_volume_down" ||
      clean.cmd === "lg_mute"
    ) {
      this.readCache.delete("lg_get_volume");
    }

    // Prevent redundant lg_connect calls from tearing down an active or connecting LG socket
    if (clean.cmd === "lg_connect" && !clean.force) {
      const [hb, hbAt] = await Promise.all([
        this.ctx.storage.get<Record<string, unknown>>("lastHeartbeat"),
        this.ctx.storage.get<number>("lastHeartbeatAt"),
      ]);
      const hbAgeMs = typeof hbAt === "number" ? Date.now() - hbAt : Infinity;
      if (hb && hbAgeMs < 35000 && hb.lgRegistered === true) {
        return { ok: true, cmd: "lg_connect", data: "LG TV already connected", skipped: true };
      }
      if (hb && hbAgeMs < 12000 && (hb.lgState === "connecting" || hb.lgState === "registering")) {
        return { ok: true, cmd: "lg_connect", data: "LG TV connection already in progress", skipped: true };
      }
    }

    // Serve fresh cached response for rapid duplicate reads across tabs/heartbeats
    const isCacheableRead = clean.cmd === "lg_list_inputs" || clean.cmd === "lg_get_volume";
    if (isCacheableRead && !clean.force) {
      const cached = this.readCache.get(clean.cmd);
      if (cached && Date.now() - cached.at < READ_CACHE_MS) {
        return { ...cached.res, cached: true };
      }
    }

    // Coalesce concurrent identical read/connect commands into a single Onn round-trip
    const isCoalesced =
      clean.cmd === "lg_list_inputs" ||
      clean.cmd === "lg_get_volume" ||
      (clean.cmd === "lg_connect" && !clean.force);
    if (isCoalesced) {
      const existing = this.inFlight.get(clean.cmd);
      if (existing) return existing;
    }

    // For smart_home, inject configured onnInputId if caller did not specify one
    let finalArgs = clean.args;
    if (clean.cmd === "smart_home" && !finalArgs.inputId) {
      const cfg = await this.loadConfig();
      if (cfg.onnInputId) {
        finalArgs = { inputId: cfg.onnInputId };
      }
    }

    this.cmdSeq += 1;
    const reqId = `c${Date.now().toString(36)}_${this.cmdSeq}`;
    const t0 = Date.now();

    const p = new Promise<Record<string, unknown>>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(reqId);
        resolve({ ok: false, error: `Timed out waiting for Onn reply to '${clean.cmd}'` });
      }, timeoutMs);

      this.pending.set(reqId, {
        resolve: (res) => {
          clearTimeout(timer);
          const out: Record<string, unknown> = { ...res, rttMs: Date.now() - t0 };
          if (isCacheableRead && Boolean(out.ok)) {
            this.readCache.set(clean.cmd, { at: Date.now(), res: out });
          }
          resolve(out);
        },
        timer,
      });

      try {
        ws.send(JSON.stringify({ id: reqId, cmd: clean.cmd, args: finalArgs }));
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(reqId);
        resolve({ ok: false, error: err instanceof Error ? err.message : String(err) });
      }
    });

    if (isCoalesced) {
      this.inFlight.set(clean.cmd, p);
      p.finally(() => {
        if (this.inFlight.get(clean.cmd) === p) {
          this.inFlight.delete(clean.cmd);
        }
      });
    }

    return p;
  }

  private async pushConfigToOnn(config: RemoteConfig): Promise<void> {
    const ws = this.getOnnSocket();
    if (!ws) return;
    try {
      ws.send(
        JSON.stringify({
          id: `cfg_${Date.now().toString(36)}`,
          cmd: "sync_config",
          args: { ...config, tvHomeVersion: TV_HOME_VERSION },
        })
      );
    } catch {
      // Ignore if socket just closed
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    // 0. Internal brute-force rate-limit guard (called only by Worker entrypoint)
    if (request.method === "POST" && path === "/login-guard") {
      let body: { action?: string; ip?: string };
      try {
        body = (await request.json()) as { action?: string; ip?: string };
      } catch {
        return Response.json({ allowed: true });
      }
      const res = await this.handleLoginGuard(String(body.action || ""), String(body.ip || ""));
      return Response.json(res);
    }

    // 1. Onn 4K Plus outbound WebSocket (already authenticated by Worker entrypoint)
    if (path === "/onn") {
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return new Response("Expected WebSocket", { status: 426 });
      }
      // Learn Onn's local IANA timezone from Cloudflare edge metadata so CLOUD logs match device time
      const cfTz = (request as Request & { cf?: Record<string, unknown> }).cf?.timezone;
      if (typeof cfTz === "string" && isValidTimeZone(cfTz)) {
        this.cachedLogTz = cfTz;
        await this.ctx.storage.put("logTimezone", cfTz);
      }

      // Close any existing Onn connections so we always hold one clean socket
      for (const old of this.ctx.getWebSockets("onn")) {
        try {
          old.close(1000, "Replaced by newer Onn connection");
        } catch {
          // ignore
        }
      }

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server, ["onn"]);

      await this.appendCloudLog("Onn connected");
      const cfg = await this.loadConfig();
      try {
        server.send(JSON.stringify({ id: "cfg_init", cmd: "sync_config", args: { ...cfg, tvHomeVersion: TV_HOME_VERSION } }));
      } catch {
        // ignore
      }
      this.broadcastUi({ type: "status", onnConnected: true });

      return new Response(null, { status: 101, webSocket: client });
    }

    // 2. iPhone live status WebSocket
    if (path === "/api/live") {
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return new Response("Expected WebSocket", { status: 426 });
      }
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server, ["ui"]);
      const state = await this.buildState();
      try {
        server.send(JSON.stringify({ type: "state", state }));
      } catch {
        // ignore
      }
      return new Response(null, { status: 101, webSocket: client });
    }

    // 3. State snapshot & read-only diagnostics
    if (request.method === "GET" && path === "/api/state") {
      return Response.json(await this.buildState());
    }

    if (request.method === "GET" && path === "/api/diag") {
      const s = await this.buildState();
      return Response.json({
        ok: true,
        tvHomeVersionDeployed: TV_HOME_VERSION,
        tvHomeUpdated: TV_HOME_UPDATED,
        onnConnected: s.onnConnected,
        heartbeat: s.heartbeat,
        heartbeatAgeSec: s.heartbeatAgeSec,
        inputs: s.inputs,
        volume: s.volume,
        logs: s.logs,
      });
    }

    if (request.method === "GET" && path === "/api/screenshot") {
      const maxWidth = Number(url.searchParams.get("w") || 1280);
      const quality = Number(url.searchParams.get("q") || 80);
      const res = await this.sendOnnCommand("take_screenshot", { maxWidth, quality }, 12000);
      const data = res.data as Record<string, unknown> | undefined;
      if (!res.ok || !data || typeof data.b64 !== "string") {
        return Response.json(
          { ok: false, error: String(res.error || "Screenshot capture failed (update Onn APK to v0.2.0+)") },
          { status: 502 }
        );
      }
      const bin = atob(data.b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      return new Response(bytes, {
        status: 200,
        headers: {
          "Content-Type": "image/jpeg",
          "Cache-Control": "no-store",
          "X-Screenshot-Width": String(data.width || ""),
          "X-Screenshot-Height": String(data.height || ""),
        },
      });
    }

    // 4. Send allowlisted command to Onn
    if (request.method === "POST" && path === "/api/cmd") {
      let body: { cmd?: string; args?: Record<string, unknown> };
      try {
        body = (await request.json()) as { cmd?: string; args?: Record<string, unknown> };
      } catch {
        return Response.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
      }
      const res = await this.sendOnnCommand(String(body.cmd || ""), body.args || {});
      return Response.json(res);
    }

    // 5. Read / update cloud config (app shortcuts + custom HDMI labels + weather & display prefs)
    if (request.method === "GET" && path === "/weather-prefs") {
      const cfg = await this.loadConfig();
      return Response.json({
        weatherCity: cfg.weatherCity,
        weatherUnit: cfg.weatherUnit,
        backdropMode: cfg.backdropMode,
        showPlanes: cfg.showPlanes,
        photosAlbumUrl: cfg.photosAlbumUrl,
      });
    }

    if (request.method === "GET" && path === "/api/config") {
      return Response.json({ ok: true, config: await this.loadConfig() });
    }

    if (request.method === "PUT" && path === "/api/config") {
      let body: Partial<RemoteConfig>;
      try {
        body = (await request.json()) as Partial<RemoteConfig>;
      } catch {
        return Response.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
      }

      const current = await this.loadConfig();
      const next: RemoteConfig = { ...current };

      if (Array.isArray(body.apps)) {
        const cleaned: AppShortcut[] = [];
        for (const item of body.apps.slice(0, 24)) {
          if (!item || typeof item !== "object") continue;
          const name = String(item.name || "").trim().slice(0, 32);
          const pkg = String(item.pkg || "").trim();
          const color = COLOR_RE.test(String(item.color || "")) ? String(item.color) : "#0284c7";
          const id = String(item.id || pkg).replace(/[^a-zA-Z0-9_.-]/g, "").slice(0, 48);
          if (name && PKG_RE.test(pkg)) {
            cleaned.push({ id: id || pkg, name, pkg, color });
          }
        }
        if (cleaned.length > 0) next.apps = cleaned;
      }

      if (body.inputLabels && typeof body.inputLabels === "object") {
        const labels: Record<string, string> = {};
        for (const [k, v] of Object.entries(body.inputLabels)) {
          const key = k.trim();
          const val = String(v || "").trim().slice(0, 32);
          if (INPUT_ID_RE.test(key) && val) {
            labels[key] = val;
          }
        }
        next.inputLabels = labels;
      }

      if (typeof body.onnInputId === "string") {
        const oid = body.onnInputId.trim();
        next.onnInputId = INPUT_ID_RE.test(oid) ? oid : "";
      }

      if (typeof body.weatherCity === "string") {
        next.weatherCity = body.weatherCity.replace(/[\x00-\x1f\x7f]/g, "").trim().slice(0, 120);
      }

      if (body.weatherUnit === "C" || body.weatherUnit === "F") {
        next.weatherUnit = body.weatherUnit;
      }

      if (
        body.backdropMode === "landscapes" ||
        body.backdropMode === "museum" ||
        body.backdropMode === "earth" ||
        body.backdropMode === "living" ||
        body.backdropMode === "photos"
      ) {
        next.backdropMode = body.backdropMode;
      }

      if (typeof body.showPlanes === "boolean") {
        next.showPlanes = body.showPlanes;
      }

      if (typeof body.photosAlbumUrl === "string") {
        const raw = body.photosAlbumUrl.trim();
        if (!raw) {
          next.photosAlbumUrl = "";
        } else if (isValidGooglePhotosUrl(raw)) {
          next.photosAlbumUrl = raw;
        } else {
          return Response.json(
            { ok: false, error: "Enter a valid Google Photos share link (https://photos.app.goo.gl/...)" },
            { status: 400 }
          );
        }
      }

      await this.ctx.storage.put("config", next);
      await this.pushConfigToOnn(next);
      this.broadcastUi({ type: "config", config: next });
      return Response.json({ ok: true, config: next });
    }

    return new Response("Not Found", { status: 404 });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const tags = this.ctx.getTags(ws);
    if (!tags.includes("onn")) {
      return; // UI sockets are read-only subscribers; commands go over authenticated POST /api/cmd
    }
    if (typeof message !== "string") return;

    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(message) as Record<string, unknown>;
    } catch {
      return;
    }

    const type = String(msg.type || "");
    if (type === "heartbeat") {
      await Promise.all([
        this.ctx.storage.put("lastHeartbeat", msg),
        this.ctx.storage.put("lastHeartbeatAt", Date.now()),
      ]);
      // Auto-push updated TV Home UI version after a Cloudflare Worker deploy!
      const reportedVer = typeof msg.tvHomeVersion === "string" ? msg.tvHomeVersion.trim() : "";
      if (reportedVer !== TV_HOME_VERSION) {
        const cfg = await this.loadConfig();
        try {
          ws.send(
            JSON.stringify({
              id: `cfg_${Date.now().toString(36)}`,
              cmd: "sync_config",
              args: { ...cfg, tvHomeVersion: TV_HOME_VERSION },
            })
          );
          await this.appendCloudLog(
            `Pushed TV Home update (${reportedVer || "none"} -> ${TV_HOME_VERSION})`
          );
        } catch {
          await this.pushConfigToOnn(cfg);
        }
      }
      this.broadcastUi({ type: "heartbeat", heartbeat: msg, onnConnected: true });
      return;
    }

    if (type === "log") {
      const line = String(msg.line || "");
      if (line) await this.appendLog(line);
      return;
    }

    if (type === "result") {
      const reqId = String(msg.id || "");
      const cmd = String(msg.cmd || "");
      const ok = Boolean(msg.ok);
      const data = msg.data as Record<string, unknown> | undefined;

      if (ok && cmd === "lg_list_inputs" && data) {
        const payload = data.payload as Record<string, unknown> | undefined;
        if (payload && Array.isArray(payload.devices)) {
          await this.ctx.storage.put("lastInputs", payload.devices);
          this.broadcastUi({ type: "inputs", inputs: payload.devices });
        }
      } else if (ok && (cmd === "lg_get_volume" || cmd === "lg_volume_up" || cmd === "lg_volume_down" || cmd === "lg_mute") && data) {
        const payload = data.payload as Record<string, unknown> | undefined;
        if (payload) {
          const prev = (await this.ctx.storage.get<Record<string, unknown>>("lastVolume")) || {};
          const vs = (payload.volumeStatus as Record<string, unknown> | undefined) || payload;
          const merged = {
            ...prev,
            ...(typeof vs.volume === "number" ? { volume: vs.volume } : {}),
            ...(typeof vs.muteStatus === "boolean" ? { muteStatus: vs.muteStatus } : {}),
          };
          await this.ctx.storage.put("lastVolume", merged);
          this.broadcastUi({ type: "volume", volume: merged });
        }
      } else if (ok && cmd === "list_apps" && Array.isArray(msg.data)) {
        const apps = msg.data as InstalledApp[];
        await this.ctx.storage.put("installedApps", apps);
      }

      const waiter = this.pending.get(reqId);
      if (waiter) {
        this.pending.delete(reqId);
        waiter.resolve(msg);
      }
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    const tags = this.ctx.getTags(ws);
    if (tags.includes("onn")) {
      const remaining = this.ctx.getWebSockets("onn").filter((s) => s !== ws);
      if (remaining.length === 0) {
        await this.appendCloudLog(`Onn disconnected (${code} ${reason})`);
        this.broadcastUi({ type: "status", onnConnected: false });
      }
    }
    try {
      ws.close(code, reason);
    } catch {
      // ignore
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws, 1011, "error");
  }
}
