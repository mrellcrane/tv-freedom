import { DurableObject } from "cloudflare:workers";
import { BackdropMode } from "./backdrops";
import { isValidGooglePhotosUrl } from "./google-photos";
import {
  findActiveTvSession,
  getJellyfinConfig,
  getJellyfinHome,
  playItemOnSession,
  resolvePlayTarget,
  searchJellyfin,
} from "./jellyfin";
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
  slideshowPaused: boolean;
}

export interface Env {
  TV_HUB: DurableObjectNamespace<TvHub>;
  REMOTE_PASSWORD: string;
  DEVICE_TOKEN: string;
  SESSION_SECRET: string;
  DIAG_TOKEN?: string;
  JELLYFIN_URL?: string;
  JELLYFIN_API_KEY?: string;
  JELLYFIN_USER_ID?: string;
  GOOGLE_OAUTH_CLIENT_ID?: string;
  GOOGLE_OAUTH_CLIENT_SECRET?: string;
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
  "smart_launch_app",
  "list_apps",
  "smart_home",
  "lg_connect",
  "lg_list_inputs",
  "lg_switch_input",
  "smart_switch_input",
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

const ALLOWED_TV_ACTIONS = new Set([
  "next_photo",
  "prev_photo",
  "frame_toggle",
  "frame_on",
  "frame_off",
  "pause_toggle",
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
      slideshowPaused: Boolean(stored?.slideshowPaused),
    };
  }

  private async getActiveSleepTimerEndsAt(): Promise<number | null> {
    const endsAt = await this.ctx.storage.get<number>("sleepTimerEndsAt");
    if (typeof endsAt === "number" && endsAt > Date.now()) {
      return endsAt;
    }
    if (typeof endsAt === "number") {
      await this.ctx.storage.delete("sleepTimerEndsAt");
    }
    return null;
  }

  private async cancelSleepTimerQuietly(): Promise<void> {
    const existing = await this.ctx.storage.get<number>("sleepTimerEndsAt");
    if (typeof existing === "number") {
      await this.ctx.storage.delete("sleepTimerEndsAt");
      try {
        await this.ctx.storage.deleteAlarm();
      } catch {
        // ignore
      }
      this.broadcastUi({ type: "sleepTimer", sleepTimerEndsAt: null });
    }
  }

  async alarm(): Promise<void> {
    const endsAt = await this.ctx.storage.get<number>("sleepTimerEndsAt");
    if (typeof endsAt !== "number") return;
    const now = Date.now();
    if (endsAt > now + 2000) {
      await this.ctx.storage.setAlarm(endsAt);
      return;
    }
    await this.ctx.storage.delete("sleepTimerEndsAt");
    this.broadcastUi({ type: "sleepTimer", sleepTimerEndsAt: null });
    await this.appendCloudLog("Sleep timer expired — turning TV off");
    const res = await this.sendOnnCommand("lg_power_off", {});
    if (!res.ok) {
      await this.appendCloudLog(`Sleep timer power-off note: ${String(res.error || "TV may already be off")}`);
    }
  }

  private resolveOnnInputId(
    cfg: RemoteConfig,
    inputs: unknown[] | undefined
  ): { onnInputId: string; isOnnActive: boolean | null } {
    let onnId = cfg.onnInputId || "";
    const list = Array.isArray(inputs) ? (inputs as Array<Record<string, unknown>>) : [];
    if (!onnId) {
      for (const dev of list) {
        const id = typeof dev?.id === "string" ? dev.id : "";
        const label = typeof dev?.label === "string" ? dev.label.toLowerCase() : "";
        let match = label.includes("onn");
        if (!match && Array.isArray(dev?.subList)) {
          for (const sub of dev.subList as Array<Record<string, unknown>>) {
            const brand = typeof sub?.brandName === "string" ? sub.brandName.toLowerCase() : "";
            const osd = typeof sub?.osdName === "string" ? sub.osdName.toLowerCase() : "";
            if (brand.includes("onn") || osd.includes("onn") || osd === "living room") {
              match = true;
              break;
            }
          }
        }
        if (match && id) {
          onnId = id;
          break;
        }
      }
    }
    let isOnnActive: boolean | null = null;
    if (onnId && list.length > 0) {
      const found = list.find((d) => d && d.id === onnId);
      if (found && typeof found.connected === "boolean") {
        isOnnActive = found.connected;
      }
    }
    return { onnInputId: onnId, isOnnActive };
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Reliably wakes the Onn 4K Plus (and triggers LG TV HDMI-CEC One Touch Play) on the first tap.
   * On Onn APK v0.2.1+, MainActivity clears setTurnScreenOn(false) onStop() to prevent standby
   * auto-wakes. When waking from Deep Doze, the first wake_all intent delivers onNewIntent() which
   * re-arms setTurnScreenOn(true) for 2.5s; a second wake_screen pulse ~550ms later lands inside
   * that armed window so ActivityTaskManager immediately turns the display on.
   */
  private async wakeOnnReliably(): Promise<Record<string, unknown>> {
    const t0 = Date.now();
    const first = await this.sendOnnCommand("wake_all", {});
    if (!first.ok) return first;

    await this.delay(550);
    const hb1 = await this.ctx.storage.get<Record<string, unknown>>("lastHeartbeat");
    if (hb1?.isInteractive === true) {
      return { ...first, wakePulses: 1, rttMs: Date.now() - t0 };
    }

    await this.sendOnnCommand("wake_screen", {});
    await this.delay(750);
    const hb2 = await this.ctx.storage.get<Record<string, unknown>>("lastHeartbeat");
    if (hb2?.isInteractive === true) {
      return { ...first, wakePulses: 2, rttMs: Date.now() - t0 };
    }

    await this.sendOnnCommand("wake_screen", {});
    return { ...first, wakePulses: 3, rttMs: Date.now() - t0 };
  }

  private async handleSmartLaunchApp(pkg: string): Promise<Record<string, unknown>> {
    const t0 = Date.now();
    const [cfg, hb, inputs] = await Promise.all([
      this.loadConfig(),
      this.ctx.storage.get<Record<string, unknown>>("lastHeartbeat"),
      this.ctx.storage.get<unknown[]>("lastInputs"),
    ]);

    const lgRegistered = Boolean(hb?.lgRegistered);
    const isInteractive = hb?.isInteractive !== false;
    const { onnInputId, isOnnActive } = this.resolveOnnInputId(cfg, inputs);

    let wokeTv = false;
    let switchedInput = false;

    if (!lgRegistered && !isInteractive) {
      // TV is off: wake Onn + LG TV via HDMI-CEC One Touch Play, then launch app
      const w = await this.wakeOnnReliably();
      if (!w.ok) return w;
      wokeTv = true;
      await this.delay(700);
    } else if (lgRegistered && (!isInteractive || isOnnActive === false)) {
      // TV is on another HDMI input (e.g. Switch 2): switch LG back to Onn + wake Onn
      if (onnInputId) {
        const sw = await this.sendOnnCommand("lg_switch_input", { inputId: onnInputId });
        if (sw.ok) switchedInput = true;
      }
      if (!isInteractive) {
        await this.sendOnnCommand("wake_screen", {});
        wokeTv = true;
      }
      await this.delay(650);
    }

    const launchRes = await this.sendOnnCommand("launch_app", { pkg });
    return {
      ...launchRes,
      wokeTv,
      switchedInput,
      rttMs: Date.now() - t0,
    };
  }

  private async handleSmartSwitchInput(inputId: string): Promise<Record<string, unknown>> {
    const t0 = Date.now();
    const hb = await this.ctx.storage.get<Record<string, unknown>>("lastHeartbeat");
    if (hb?.lgRegistered === true) {
      return this.sendOnnCommand("lg_switch_input", { inputId });
    }

    // TV is asleep/off: wake TV via Onn CEC, wait for LG SSAP to register, then switch input
    const w = await this.wakeOnnReliably();
    if (!w.ok) return w;

    let lgReady = false;
    for (let i = 0; i < 12; i++) {
      await this.delay(650);
      const curHb = await this.ctx.storage.get<Record<string, unknown>>("lastHeartbeat");
      if (curHb?.lgRegistered === true) {
        lgReady = true;
        break;
      }
      if (i === 5 && curHb?.lgState !== "connecting" && curHb?.lgState !== "registering") {
        await this.sendOnnCommand("lg_connect", {});
      }
    }

    if (!lgReady) {
      await this.sendOnnCommand("lg_connect", {});
      await this.delay(1000);
    }

    const sw = await this.sendOnnCommand("lg_switch_input", { inputId });
    return { ...sw, wokeTv: true, rttMs: Date.now() - t0 };
  }

  /**
   * Resolves a Jellyfin movie/episode (via query, itemId, or resume), wakes/switches TV to Onn,
   * launches Jellyfin for Android TV, waits for its active remote-control session, and starts playback.
   */
  private async handleJellyfinSmartPlay(req: {
    resume?: boolean;
    itemId?: string;
    query?: string;
    startPositionTicks?: number;
  }): Promise<Record<string, unknown>> {
    const t0 = Date.now();
    const jfCfg = getJellyfinConfig(this.env);
    if (!jfCfg) {
      return { ok: false, error: "Jellyfin is not configured yet (set JELLYFIN_URL and JELLYFIN_API_KEY in Cloudflare)" };
    }

    const target = await resolvePlayTarget(jfCfg, req);
    if (!target.ok) {
      return { ok: false, error: target.error };
    }

    const hadSessionBefore = await findActiveTvSession(jfCfg);
    const launchRes = await this.handleSmartLaunchApp("org.jellyfin.androidtv");
    if (!launchRes.ok) {
      return { ok: false, error: String(launchRes.error || "Failed to launch Jellyfin on Onn") };
    }

    let session = hadSessionBefore;
    if (session) {
      // Give Jellyfin a brief moment to come to foreground if another app was open
      await this.delay(450);
      const fresh = await findActiveTvSession(jfCfg);
      if (fresh) session = fresh;
    }

    if (!session) {
      // Poll Jellyfin /Sessions while Android TV app boots and connects its WebSocket
      for (let i = 0; i < 20; i++) {
        await this.delay(600);
        const found = await findActiveTvSession(jfCfg);
        if (found) {
          session = found;
          break;
        }
      }
    }

    if (!session) {
      await this.appendCloudLog(`Jellyfin Play: opened app, timed out waiting for TV session (${target.item.name})`);
      return {
        ok: false,
        openedApp: true,
        item: target.item,
        error: "Opened Jellyfin on TV, but its remote session did not register in time. Make sure you're signed in to Jellyfin on the Onn.",
      };
    }

    const playRes = await playItemOnSession(jfCfg, session.id, target.item.id, target.startPositionTicks);
    if (!playRes.ok) {
      await this.appendCloudLog(`Jellyfin Play failed: ${playRes.error}`);
      return { ok: false, error: playRes.error, item: target.item };
    }

    const label = target.item.subtitle ? `${target.item.subtitle}` : target.item.name;
    await this.appendCloudLog(`Jellyfin Play: ${label} (${session.deviceName})`);
    return {
      ok: true,
      item: target.item,
      resumed: Boolean(target.startPositionTicks),
      session: { client: session.client, deviceName: session.deviceName },
      wokeTv: Boolean(launchRes.wokeTv),
      switchedInput: Boolean(launchRes.switchedInput),
      rttMs: Date.now() - t0,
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
    const [config, heartbeat, heartbeatAt, inputs, volume, installedApps, logs, sleepTimerEndsAt] = await Promise.all([
      this.loadConfig(),
      this.ctx.storage.get<Record<string, unknown>>("lastHeartbeat"),
      this.ctx.storage.get<number>("lastHeartbeatAt"),
      this.ctx.storage.get<unknown[]>("lastInputs"),
      this.ctx.storage.get<Record<string, unknown>>("lastVolume"),
      this.ctx.storage.get<InstalledApp[]>("installedApps"),
      this.ctx.storage.get<string[]>("logs"),
      this.getActiveSleepTimerEndsAt(),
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
      sleepTimerEndsAt,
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
      case "launch_app":
      case "smart_launch_app": {
        const pkg = String(args.pkg || "").trim();
        const app = String(args.app || "").trim().toLowerCase();
        if (pkg) {
          if (!PKG_RE.test(pkg)) return { ok: false, error: "Invalid package name" };
          return { ok: true, cmd, args: { pkg } };
        }
        if (cmd === "launch_app" && app && /^[a-z0-9_-]{1,32}$/.test(app)) {
          return { ok: true, cmd, args: { app } };
        }
        return { ok: false, error: "Missing valid app or pkg" };
      }
      case "lg_switch_input":
      case "smart_switch_input": {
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
        integrations: {
          jellyfinConfigured: Boolean(getJellyfinConfig(this.env)),
          googleHomeConfigured: Boolean(
            this.env.GOOGLE_OAUTH_CLIENT_ID && this.env.GOOGLE_OAUTH_CLIENT_SECRET
          ),
        },
        logs: s.logs,
      });
    }

    // Internal cloud log append (called by Worker entrypoint / Google Home handler)
    if (request.method === "POST" && path === "/cloud-log") {
      let body: { message?: string };
      try {
        body = (await request.json()) as { message?: string };
      } catch {
        return Response.json({ ok: false }, { status: 400 });
      }
      const msg = String(body.message || "").replace(/[\x00-\x1f\x7f]/g, "").trim().slice(0, 200);
      if (msg) await this.appendCloudLog(msg);
      return Response.json({ ok: true });
    }

    // 3b. Jellyfin 12.4 Quick Play & Search endpoints
    if (request.method === "GET" && path === "/api/jellyfin/home") {
      const jfCfg = getJellyfinConfig(this.env);
      if (!jfCfg) {
        return Response.json({ ok: true, configured: false, resume: [], nextUp: [], activeSession: null });
      }
      const home = await getJellyfinHome(jfCfg);
      if (!home.ok) {
        return Response.json({ ok: false, configured: true, error: home.error }, { status: 502 });
      }
      return Response.json({
        ok: true,
        configured: true,
        resume: home.resume,
        nextUp: home.nextUp,
        activeSession: home.activeSession,
      });
    }

    if (request.method === "GET" && path === "/api/jellyfin/search") {
      const jfCfg = getJellyfinConfig(this.env);
      if (!jfCfg) {
        return Response.json({ ok: false, configured: false, error: "Jellyfin not configured" }, { status: 503 });
      }
      const q = (url.searchParams.get("q") || "").trim();
      const res = await searchJellyfin(jfCfg, q, 15);
      if (!res.ok) {
        return Response.json({ ok: false, error: res.error }, { status: 502 });
      }
      return Response.json({ ok: true, items: res.items });
    }

    if (request.method === "POST" && path === "/api/jellyfin/play") {
      let body: { resume?: boolean; itemId?: string; query?: string; startPositionTicks?: number };
      try {
        body = (await request.json()) as typeof body;
      } catch {
        return Response.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
      }
      const res = await this.handleJellyfinSmartPlay({
        resume: Boolean(body.resume),
        itemId: typeof body.itemId === "string" ? body.itemId.trim() : undefined,
        query: typeof body.query === "string" ? body.query.trim() : undefined,
        startPositionTicks:
          typeof body.startPositionTicks === "number" && Number.isFinite(body.startPositionTicks)
            ? body.startPositionTicks
            : undefined,
      });
      return Response.json(res, { status: res.ok ? 200 : 502 });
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

    // 4. Send allowlisted command to Onn (with cloud orchestration for smart_launch_app & smart_switch_input)
    if (request.method === "POST" && path === "/api/cmd") {
      let body: { cmd?: string; args?: Record<string, unknown> };
      try {
        body = (await request.json()) as { cmd?: string; args?: Record<string, unknown> };
      } catch {
        return Response.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
      }
      const rawCmd = String(body.cmd || "");
      const rawArgs = body.args || {};
      if (rawCmd === "smart_launch_app") {
        const clean = this.sanitizeCommand(rawCmd, rawArgs);
        if (!clean.ok) return Response.json({ ok: false, error: clean.error });
        const res = await this.handleSmartLaunchApp(String(clean.args.pkg || ""));
        return Response.json(res);
      }
      if (rawCmd === "smart_switch_input") {
        const clean = this.sanitizeCommand(rawCmd, rawArgs);
        if (!clean.ok) return Response.json({ ok: false, error: clean.error });
        const res = await this.handleSmartSwitchInput(String(clean.args.inputId || ""));
        return Response.json(res);
      }
      if (rawCmd === "wake_all") {
        let p = this.inFlight.get("wake_all_reliable");
        if (!p) {
          p = this.wakeOnnReliably().finally(() => {
            if (this.inFlight.get("wake_all_reliable") === p) {
              this.inFlight.delete("wake_all_reliable");
            }
          });
          this.inFlight.set("wake_all_reliable", p);
        }
        return Response.json(await p);
      }
      if (rawCmd === "lg_power_off") {
        await this.cancelSleepTimerQuietly();
      }
      const res = await this.sendOnnCommand(rawCmd, rawArgs);
      return Response.json(res);
    }

    // 4b. Cloudflare Durable Object Sleep Timer (survives closing Safari/PWA)
    if (request.method === "POST" && path === "/api/sleep-timer") {
      let body: { minutes?: number; addMinutes?: number };
      try {
        body = (await request.json()) as { minutes?: number; addMinutes?: number };
      } catch {
        return Response.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
      }

      if (typeof body.addMinutes === "number" && Number.isFinite(body.addMinutes)) {
        const add = Math.max(1, Math.min(180, Math.round(body.addMinutes)));
        const current = (await this.getActiveSleepTimerEndsAt()) || Date.now();
        const endsAt = Math.min(Date.now() + 360 * 60_000, current + add * 60_000);
        await this.ctx.storage.put("sleepTimerEndsAt", endsAt);
        await this.ctx.storage.setAlarm(endsAt);
        await this.appendCloudLog(`Sleep timer extended by +${add}m`);
        this.broadcastUi({ type: "sleepTimer", sleepTimerEndsAt: endsAt });
        return Response.json({ ok: true, sleepTimerEndsAt: endsAt });
      }

      const mins = Number(body.minutes ?? 0);
      if (!Number.isFinite(mins) || mins <= 0) {
        await this.cancelSleepTimerQuietly();
        await this.appendCloudLog("Sleep timer cancelled");
        return Response.json({ ok: true, sleepTimerEndsAt: null });
      }
      const clamped = Math.max(1, Math.min(360, Math.round(mins)));
      const endsAt = Date.now() + clamped * 60_000;
      await this.ctx.storage.put("sleepTimerEndsAt", endsAt);
      await this.ctx.storage.setAlarm(endsAt);
      await this.appendCloudLog(`Sleep timer set for ${clamped}m`);
      this.broadcastUi({ type: "sleepTimer", sleepTimerEndsAt: endsAt });
      return Response.json({ ok: true, sleepTimerEndsAt: endsAt });
    }

    // 4c. Instant Couch Controls for TV Home Screen (Frame Mode, Next/Prev Photo, Pause Slideshow)
    if (request.method === "POST" && path === "/api/tv-action") {
      let body: { action?: string };
      try {
        body = (await request.json()) as { action?: string };
      } catch {
        return Response.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
      }
      const action = String(body.action || "").trim().toLowerCase();
      if (!ALLOWED_TV_ACTIONS.has(action)) {
        return Response.json({ ok: false, error: `TV action not allowlisted: ${action}` }, { status: 400 });
      }
      const cfg = await this.loadConfig();
      if (action === "pause_toggle") {
        const nextCfg: RemoteConfig = { ...cfg, slideshowPaused: !cfg.slideshowPaused };
        await this.ctx.storage.put("config", nextCfg);
        await this.pushConfigToOnn(nextCfg);
        this.broadcastUi({ type: "config", config: nextCfg });
        return Response.json({ ok: true, action, slideshowPaused: nextCfg.slideshowPaused, config: nextCfg });
      }

      const prevSeq = (await this.ctx.storage.get<number>("tvActionSeq")) || 0;
      const nextSeq = prevSeq + 1;
      await Promise.all([
        this.ctx.storage.put("tvActionSeq", nextSeq),
        this.ctx.storage.put("tvAction", action),
      ]);
      // Push sync_config immediately so Onn WebView triggers refreshCloudPrefs within ~80ms
      await this.pushConfigToOnn(cfg);
      return Response.json({ ok: true, action, seq: nextSeq });
    }

    // 5. Read / update cloud config (app shortcuts + custom HDMI labels + weather & display prefs)
    if (request.method === "GET" && path === "/weather-prefs") {
      const [cfg, tvActionSeq, tvAction, sleepTimerEndsAt] = await Promise.all([
        this.loadConfig(),
        this.ctx.storage.get<number>("tvActionSeq"),
        this.ctx.storage.get<string>("tvAction"),
        this.getActiveSleepTimerEndsAt(),
      ]);
      return Response.json({
        weatherCity: cfg.weatherCity,
        weatherUnit: cfg.weatherUnit,
        backdropMode: cfg.backdropMode,
        showPlanes: cfg.showPlanes,
        photosAlbumUrl: cfg.photosAlbumUrl,
        slideshowPaused: cfg.slideshowPaused,
        tvActionSeq: typeof tvActionSeq === "number" ? tvActionSeq : 0,
        tvAction: typeof tvAction === "string" ? tvAction : "",
        sleepTimerEndsAt,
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

      if (typeof body.slideshowPaused === "boolean") {
        next.slideshowPaused = body.slideshowPaused;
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
