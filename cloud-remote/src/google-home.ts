/**
 * Google Home Cloud-to-Cloud Smart Home integration for tv-freedom.
 *
 * Provides:
 *  - OAuth 2.0 Authorization Code flow (`/google/oauth/authorize`, `/google/oauth/token`)
 *    protected by `REMOTE_PASSWORD` (with Durable Object brute-force lockout) and
 *    dedicated Cloudflare secrets (`GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`).
 *  - Smart Home fulfillment (`/google/fulfillment`) handling SYNC, QUERY, EXECUTE, DISCONNECT
 *    for:
 *      1. `living-room-tv` (`action.devices.types.TV`) — Power, Volume/Mute, Apps,
 *         Dynamic LG HDMI Inputs, Playback Transport, and Jellyfin Continue Watching /
 *         Next Up titles via the Channel trait.
 *      2. `jellyfin-continue-watching` (`action.devices.types.SCENE`) — One-command
 *         resume scene usable directly by voice or inside Google Home Automations.
 */

import { timingSafeEqualStr } from "./auth";
import type { Env, RemoteConfig } from "./hub";
import {
  findActiveTvSession,
  getGoogleHomeChannels,
  getJellyfinConfig,
  sendSessionPlaystate,
} from "./jellyfin";

const enc = new TextEncoder();

const AUTH_CODE_TTL_SEC = 300; // 5 minutes
const ACCESS_TOKEN_TTL_SEC = 3600; // 1 hour
const REFRESH_TOKEN_TTL_SEC = 60 * 60 * 24 * 365 * 2; // 2 years

const TV_DEVICE_ID = "living-room-tv";
const SCENE_RESUME_ID = "jellyfin-continue-watching";

const ALLOWED_GOOGLE_REDIRECT_PREFIXES = [
  "https://oauth-redirect.googleusercontent.com/r/",
  "https://oauth-redirect-sandbox.googleusercontent.com/r/",
];

function toHex(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function randomHex(byteLen: number): string {
  const b = new Uint8Array(byteLen);
  crypto.getRandomValues(b);
  return toHex(b.buffer);
}

async function hmacHex(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return toHex(sig);
}

function oauthSigningKey(env: Env): string {
  return `gh-oauth:${env.SESSION_SECRET || ""}:${env.GOOGLE_OAUTH_CLIENT_SECRET || ""}`;
}

function isAllowedGoogleRedirectUri(uri: string): boolean {
  if (!uri || uri.length > 512) return false;
  return ALLOWED_GOOGLE_REDIRECT_PREFIXES.some((prefix) => uri.startsWith(prefix));
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function noStoreHeaders(contentType: string): HeadersInit {
  return {
    "Content-Type": contentType,
    "Cache-Control": "no-store",
    Pragma: "no-cache",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
  };
}

async function mintAuthCode(env: Env, clientId: string): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + AUTH_CODE_TTL_SEC;
  const nonce = randomHex(12);
  const sig = await hmacHex(`code:${exp}:${nonce}:${clientId}`, oauthSigningKey(env));
  return `tvfc.${exp}.${nonce}.${sig}`;
}

async function verifyAuthCode(
  env: Env,
  code: string,
  clientId: string
): Promise<boolean> {
  const parts = code.split(".");
  if (parts.length !== 4 || parts[0] !== "tvfc") return false;
  const [, expStr, nonce, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  if (!/^[0-9a-f]{24}$/.test(nonce) || !/^[0-9a-f]{64}$/.test(sig)) return false;
  const expected = await hmacHex(`code:${expStr}:${nonce}:${clientId}`, oauthSigningKey(env));
  return timingSafeEqualStr(sig, expected);
}

async function mintOpaqueToken(
  env: Env,
  kind: "access" | "refresh",
  ttlSec: number
): Promise<string> {
  const prefix = kind === "access" ? "tvfa" : "tvfr";
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const nonce = randomHex(16);
  const sig = await hmacHex(`${prefix}:${exp}:${nonce}`, oauthSigningKey(env));
  return `${prefix}.${exp}.${nonce}.${sig}`;
}

export async function verifyOpaqueToken(
  env: Env,
  token: string,
  kind: "access" | "refresh"
): Promise<boolean> {
  if (!env.SESSION_SECRET || !env.GOOGLE_OAUTH_CLIENT_SECRET) return false;
  const prefix = kind === "access" ? "tvfa" : "tvfr";
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== prefix) return false;
  const [, expStr, nonce, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  if (!/^[0-9a-f]{32}$/.test(nonce) || !/^[0-9a-f]{64}$/.test(sig)) return false;
  const expected = await hmacHex(`${prefix}:${expStr}:${nonce}`, oauthSigningKey(env));
  return timingSafeEqualStr(sig, expected);
}

function renderOAuthPage(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  error?: string;
}): string {
  const errHtml = params.error
    ? `<div class="err">${escapeHtml(params.error)}</div>`
    : "";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>Link TV Freedom to Google Home</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100dvh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      background: #0b1120;
      color: #f8fafc;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif;
    }
    .card {
      width: 100%;
      max-width: 390px;
      background: #131c31;
      border: 1px solid #263450;
      border-radius: 22px;
      padding: 24px 20px;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
    }
    h1 { margin: 0 0 8px; font-size: 21px; }
    p { margin: 0 0 18px; color: #94a3b8; font-size: 14px; line-height: 1.45; }
    input {
      width: 100%;
      height: 46px;
      padding: 0 14px;
      border-radius: 13px;
      border: 1px solid #334155;
      background: #0b1120;
      color: #f8fafc;
      font-size: 16px;
      margin-bottom: 12px;
    }
    button {
      width: 100%;
      height: 48px;
      border-radius: 14px;
      border: none;
      background: #0284c7;
      color: #fff;
      font-size: 16px;
      font-weight: 600;
      cursor: pointer;
    }
    button:active { opacity: 0.9; }
    .err {
      margin-bottom: 12px;
      padding: 10px 12px;
      border-radius: 12px;
      background: rgba(239, 68, 68, 0.16);
      border: 1px solid rgba(239, 68, 68, 0.45);
      color: #fecaca;
      font-size: 13px;
    }
  </style>
</head>
<body>
  <div class="card">
    <h1>Link TV Freedom</h1>
    <p>Enter your TV Freedom remote password to authorize Google Home to control your Living Room TV, HDMI inputs, apps, and Jellyfin playback.</p>
    ${errHtml}
    <form method="POST" action="/google/oauth/authorize">
      <input type="hidden" name="client_id" value="${escapeHtml(params.clientId)}" />
      <input type="hidden" name="redirect_uri" value="${escapeHtml(params.redirectUri)}" />
      <input type="hidden" name="state" value="${escapeHtml(params.state)}" />
      <input type="password" name="password" placeholder="Remote password" autocomplete="current-password" required autofocus />
      <button type="submit">Authorize Google Home</button>
    </form>
  </div>
</body>
</html>`;
}

/** Handles GET & POST /google/oauth/authorize */
export async function handleGoogleOAuthAuthorize(request: Request, env: Env): Promise<Response> {
  if (!env.GOOGLE_OAUTH_CLIENT_ID || !env.GOOGLE_OAUTH_CLIENT_SECRET || !env.REMOTE_PASSWORD || !env.SESSION_SECRET) {
    return new Response(
      "Google Home OAuth secrets are not configured yet (set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in Cloudflare).",
      { status: 503, headers: noStoreHeaders("text/plain; charset=utf-8") }
    );
  }

  const expectedClientId = env.GOOGLE_OAUTH_CLIENT_ID.trim();
  const url = new URL(request.url);
  if (request.method === "GET") {
    const clientId = (url.searchParams.get("client_id") || "").trim();
    const redirectUri = url.searchParams.get("redirect_uri") || "";
    const state = url.searchParams.get("state") || "";
    const responseType = url.searchParams.get("response_type") || "";

    if (responseType !== "code") {
      await logHubNote(env, `Google OAuth GET: bad response_type=${responseType}`);
      return new Response("Unsupported response_type", { status: 400, headers: noStoreHeaders("text/plain") });
    }
    if (!(await timingSafeEqualStr(clientId, expectedClientId))) {
      await logHubNote(env, "Google OAuth GET: invalid client_id");
      return new Response("Invalid client_id", { status: 400, headers: noStoreHeaders("text/plain") });
    }
    if (!isAllowedGoogleRedirectUri(redirectUri)) {
      await logHubNote(env, `Google OAuth GET: disallowed redirect_uri host`);
      return new Response("Invalid redirect_uri", { status: 400, headers: noStoreHeaders("text/plain") });
    }

    return new Response(renderOAuthPage({ clientId, redirectUri, state }), {
      status: 200,
      headers: noStoreHeaders("text/html; charset=utf-8"),
    });
  }

  if (request.method === "POST") {
    const form = await request.formData();
    const clientId = String(form.get("client_id") || "").trim();
    const redirectUri = String(form.get("redirect_uri") || "");
    const state = String(form.get("state") || "");
    const password = String(form.get("password") || "");

    if (!(await timingSafeEqualStr(clientId, expectedClientId))) {
      await logHubNote(env, "Google OAuth POST: invalid client_id");
      return new Response("Invalid client_id", { status: 400, headers: noStoreHeaders("text/plain") });
    }
    if (!isAllowedGoogleRedirectUri(redirectUri)) {
      await logHubNote(env, "Google OAuth POST: invalid redirect_uri");
      return new Response("Invalid redirect_uri", { status: 400, headers: noStoreHeaders("text/plain") });
    }

    const clientIp = (request.headers.get("CF-Connecting-IP") || "unknown").slice(0, 64);
    const stub = env.TV_HUB.get(env.TV_HUB.idFromName("living-room"));

    try {
      const guardResp = await stub.fetch("https://internal/login-guard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check", ip: clientIp }),
      });
      if (guardResp.ok) {
        const guard = (await guardResp.json()) as { allowed?: boolean; retryAfterSec?: number };
        if (guard.allowed === false) {
          const mins = Math.max(1, Math.ceil((guard.retryAfterSec || 900) / 60));
          return new Response(
            renderOAuthPage({
              clientId,
              redirectUri,
              state,
              error: `Too many failed attempts. Try again in ${mins} minute(s).`,
            }),
            { status: 429, headers: noStoreHeaders("text/html; charset=utf-8") }
          );
        }
      }
    } catch {
      // continue
    }

    const pwOk = await timingSafeEqualStr(password, env.REMOTE_PASSWORD);
    if (!pwOk) {
      await logHubNote(env, "Google OAuth POST: wrong remote password");
      try {
        await stub.fetch("https://internal/login-guard", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "fail", ip: clientIp }),
        });
      } catch {
        // ignore
      }
      return new Response(
        renderOAuthPage({
          clientId,
          redirectUri,
          state,
          error: "Incorrect password. Please try again.",
        }),
        { status: 401, headers: noStoreHeaders("text/html; charset=utf-8") }
      );
    }

    try {
      await stub.fetch("https://internal/login-guard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "success", ip: clientIp }),
      });
    } catch {
      // ignore
    }

    const code = await mintAuthCode(env, clientId);
    await logHubNote(env, "Google OAuth POST: password OK -> redirecting with code");
    const target = new URL(redirectUri);
    target.searchParams.set("code", code);
    if (state) target.searchParams.set("state", state);
    return Response.redirect(target.toString(), 302);
  }

  return new Response("Method Not Allowed", { status: 405 });
}

/** Handles POST /google/oauth/token */
export async function handleGoogleOAuthToken(request: Request, env: Env): Promise<Response> {
  if (request.method !== "POST") {
    return Response.json({ error: "invalid_request" }, { status: 405, headers: noStoreHeaders("application/json") });
  }
  if (!env.GOOGLE_OAUTH_CLIENT_ID || !env.GOOGLE_OAUTH_CLIENT_SECRET || !env.SESSION_SECRET) {
    return Response.json({ error: "server_error" }, { status: 503, headers: noStoreHeaders("application/json") });
  }

  const ct = (request.headers.get("Content-Type") || "").toLowerCase();
  const params = new Map<string, string>();
  if (ct.includes("application/json")) {
    try {
      const body = (await request.json()) as Record<string, unknown>;
      for (const [k, v] of Object.entries(body || {})) {
        params.set(k, String(v ?? ""));
      }
    } catch {
      await logHubNote(env, "Google OAuth token: invalid JSON body");
      return Response.json({ error: "invalid_request" }, { status: 400, headers: noStoreHeaders("application/json") });
    }
  } else {
    const text = await request.text();
    const sp = new URLSearchParams(text);
    for (const [k, v] of sp.entries()) {
      params.set(k, v);
    }
  }

  let clientId = (params.get("client_id") || "").trim();
  let clientSecret = (params.get("client_secret") || "").trim();

  // Also support HTTP Basic auth header (Google Home option)
  const auth = request.headers.get("Authorization") || "";
  const hasBasic = auth.startsWith("Basic ");
  let basicSecretAlt = "";
  if (hasBasic) {
    try {
      const decoded = atob(auth.slice(6).trim());
      const idx = decoded.indexOf(":");
      if (idx > 0) {
        const rawId = decoded.slice(0, idx);
        const rawSec = decoded.slice(idx + 1);
        if (!clientId) clientId = rawId.trim();
        if (!clientSecret) clientSecret = rawSec.trim();
        try {
          basicSecretAlt = decodeURIComponent(rawSec).trim();
        } catch {
          // raw Basic auth secret contains literal '%', which is valid
        }
      }
    } catch {
      // ignore malformed Basic header
    }
  }

  const expId = env.GOOGLE_OAUTH_CLIENT_ID.trim();
  const expSec = env.GOOGLE_OAUTH_CLIENT_SECRET.trim();
  const [idOk, secOkRaw, secOkAlt] = await Promise.all([
    timingSafeEqualStr(clientId, expId),
    timingSafeEqualStr(clientSecret, expSec),
    basicSecretAlt ? timingSafeEqualStr(basicSecretAlt, expSec) : Promise.resolve(false),
  ]);
  const secOk = secOkRaw || secOkAlt;
  if (!idOk || !secOk) {
    await logHubNote(
      env,
      `Google OAuth token: invalid_client (idOk=${idOk}, secOk=${secOk}, gotSecLen=${clientSecret.length}, expSecLen=${expSec.length}, basic=${hasBasic}, keys=${Array.from(params.keys()).join(",")})`
    );
    return Response.json({ error: "invalid_client" }, { status: 401, headers: noStoreHeaders("application/json") });
  }

  const grantType = params.get("grant_type") || "";

  if (grantType === "authorization_code") {
    const code = (params.get("code") || "").trim();
    const redirectUri = (params.get("redirect_uri") || "").trim();
    if (redirectUri && !isAllowedGoogleRedirectUri(redirectUri)) {
      await logHubNote(env, "Google OAuth token: invalid redirect_uri on /token");
      return Response.json({ error: "invalid_grant" }, { status: 400, headers: noStoreHeaders("application/json") });
    }
    const codeOk = await verifyAuthCode(env, code, clientId);
    if (!codeOk) {
      await logHubNote(env, `Google OAuth token: invalid_grant (code verification failed, hasRedirect=${Boolean(redirectUri)})`);
      return Response.json({ error: "invalid_grant" }, { status: 400, headers: noStoreHeaders("application/json") });
    }
    const [accessToken, refreshToken] = await Promise.all([
      mintOpaqueToken(env, "access", ACCESS_TOKEN_TTL_SEC),
      mintOpaqueToken(env, "refresh", REFRESH_TOKEN_TTL_SEC),
    ]);
    await logHubNote(env, "Google OAuth token: issued access + refresh tokens");
    return Response.json(
      {
        token_type: "Bearer",
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_in: ACCESS_TOKEN_TTL_SEC,
      },
      { status: 200, headers: noStoreHeaders("application/json") }
    );
  }

  if (grantType === "refresh_token") {
    const refreshToken = (params.get("refresh_token") || "").trim();
    const valid = await verifyOpaqueToken(env, refreshToken, "refresh");
    if (!valid) {
      await logHubNote(env, "Google OAuth token: invalid refresh_token");
      return Response.json({ error: "invalid_grant" }, { status: 400, headers: noStoreHeaders("application/json") });
    }
    const accessToken = await mintOpaqueToken(env, "access", ACCESS_TOKEN_TTL_SEC);
    return Response.json(
      {
        token_type: "Bearer",
        access_token: accessToken,
        expires_in: ACCESS_TOKEN_TTL_SEC,
      },
      { status: 200, headers: noStoreHeaders("application/json") }
    );
  }

  await logHubNote(env, `Google OAuth token: unsupported grant_type=${grantType}`);
  return Response.json(
    { error: "unsupported_grant_type" },
    { status: 400, headers: noStoreHeaders("application/json") }
  );
}

// ============================================================================
// Google Home Smart Home Fulfillment (SYNC / QUERY / EXECUTE / DISCONNECT)
// ============================================================================

interface HubStateSnapshot {
  onnConnected: boolean;
  heartbeat: Record<string, unknown> | null;
  inputs: Array<Record<string, unknown>>;
  volume: { volume?: number; muteStatus?: boolean } | null;
  config: RemoteConfig;
}

async function fetchHubState(env: Env): Promise<HubStateSnapshot> {
  const stub = env.TV_HUB.get(env.TV_HUB.idFromName("living-room"));
  const resp = await stub.fetch("https://internal/api/state");
  return (await resp.json()) as HubStateSnapshot;
}

async function runHubCmd(
  env: Env,
  cmd: string,
  args: Record<string, unknown> = {}
): Promise<Record<string, unknown>> {
  const stub = env.TV_HUB.get(env.TV_HUB.idFromName("living-room"));
  const resp = await stub.fetch("https://internal/api/cmd", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cmd, args }),
  });
  return (await resp.json()) as Record<string, unknown>;
}

async function runHubJellyfinPlay(
  env: Env,
  body: { resume?: boolean; itemId?: string; query?: string }
): Promise<Record<string, unknown>> {
  const stub = env.TV_HUB.get(env.TV_HUB.idFromName("living-room"));
  const resp = await stub.fetch("https://internal/api/jellyfin/play", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return (await resp.json()) as Record<string, unknown>;
}

async function logHubNote(env: Env, message: string): Promise<void> {
  try {
    const stub = env.TV_HUB.get(env.TV_HUB.idFromName("living-room"));
    await stub.fetch("https://internal/cloud-log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message }),
    });
  } catch {
    // ignore
  }
}

function buildAvailableApplications(config: RemoteConfig): Array<{
  key: string;
  names: Array<{ name_synonym: string[]; lang: string }>;
}> {
  const apps: Array<{ key: string; names: Array<{ name_synonym: string[]; lang: string }> }> = [];
  const seenKeys = new Set<string>();

  for (const app of config.apps || []) {
    const key = app.pkg;
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);
    const syns = new Set<string>([app.name]);
    const lower = app.name.toLowerCase();
    if (lower.includes("jellyfin")) {
      syns.add("Jellyfin");
      syns.add("Jelly Fin");
    } else if (lower.includes("youtube")) {
      syns.add("YouTube");
      syns.add("YouTube TV");
    } else if (lower.includes("spotify")) {
      syns.add("Spotify");
    }
    apps.push({
      key,
      names: [{ name_synonym: Array.from(syns), lang: "en" }],
    });
  }

  // Also allow "Hey Google, open Home on the TV" to return to TV Freedom home screen
  apps.push({
    key: "tv_freedom_home",
    names: [{ name_synonym: ["Home", "Home Screen", "TV Freedom"], lang: "en" }],
  });

  return apps;
}

function buildAvailableInputs(
  inputs: Array<Record<string, unknown>>,
  config: RemoteConfig
): Array<{
  key: string;
  names: Array<{ name_synonym: string[]; lang: string }>;
}> {
  const result: Array<{ key: string; names: Array<{ name_synonym: string[]; lang: string }> }> = [];
  const seen = new Set<string>();

  const list = Array.isArray(inputs) ? inputs : [];
  for (const dev of list) {
    const id = typeof dev?.id === "string" ? dev.id.trim() : "";
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const customLabel = (config.inputLabels?.[id] || "").trim();
    const rawLabel = typeof dev?.label === "string" ? dev.label.trim() : "";
    const niceHdmi = id.replace(/^HDMI_/i, "HDMI ");

    const syns = new Set<string>();
    if (customLabel) syns.add(customLabel);

    // Extract connected HDMI-CEC device brand/OSD names reported by LG webOS
    if (Array.isArray(dev?.subList)) {
      for (const sub of dev.subList as Array<Record<string, unknown>>) {
        const brand = typeof sub?.brandName === "string" ? sub.brandName.trim() : "";
        const osd = typeof sub?.osdName === "string" ? sub.osdName.trim() : "";
        if (brand) syns.add(brand);
        if (osd && osd.toLowerCase() !== "living room") syns.add(osd);
        if (brand.toLowerCase().includes("switch")) {
          syns.add("Switch");
          syns.add("Switch 2");
          syns.add("Nintendo Switch");
        }
        if (brand.toLowerCase().includes("xbox") || osd.toLowerCase().includes("xbox")) {
          syns.add("Xbox");
        }
        if (brand.toLowerCase().includes("onn") || rawLabel.toLowerCase().includes("onn")) {
          syns.add("Onn");
          syns.add("Google TV");
        }
      }
    }

    if (rawLabel) {
      syns.add(rawLabel);
      if (rawLabel.toLowerCase().includes("switch")) {
        syns.add("Switch");
        syns.add("Switch 2");
        syns.add("Nintendo Switch");
      }
      if (rawLabel.toLowerCase().includes("onn")) {
        syns.add("Onn");
        syns.add("Google TV");
      }
    }

    if (config.onnInputId && id === config.onnInputId) {
      syns.add("Onn");
      syns.add("Google TV");
    }

    syns.add(niceHdmi);
    if (niceHdmi !== id) syns.add(id);

    result.push({
      key: id,
      names: [{ name_synonym: Array.from(syns).slice(0, 6), lang: "en" }],
    });
  }

  // Fallback defaults if LG hasn't cached inputs yet during initial link
  if (result.length === 0) {
    result.push(
      { key: "HDMI_1", names: [{ name_synonym: ["HDMI 1", "Switch", "Switch 2"], lang: "en" }] },
      { key: "HDMI_2", names: [{ name_synonym: ["HDMI 2", "Onn", "Google TV"], lang: "en" }] }
    );
  }

  return result;
}

function isTvOnFromState(state: HubStateSnapshot): boolean {
  const hb = state.heartbeat;
  if (!hb) return false;
  return hb.lgRegistered === true || hb.isInteractive === true;
}

async function handleSync(requestId: string, env: Env): Promise<Record<string, unknown>> {
  const jfCfg = getJellyfinConfig(env);
  const [state, jfChannels] = await Promise.all([
    fetchHubState(env),
    jfCfg ? getGoogleHomeChannels(jfCfg).catch(() => []) : Promise.resolve([]),
  ]);

  const traits: string[] = [
    "action.devices.traits.OnOff",
    "action.devices.traits.Volume",
    "action.devices.traits.AppSelector",
    "action.devices.traits.InputSelector",
    "action.devices.traits.TransportControl",
    "action.devices.traits.MediaState",
  ];

  const attributes: Record<string, unknown> = {
    commandOnlyOnOff: false,
    volumeMaxLevel: 100,
    volumeCanMuteAndUnmute: true,
    volumeDefaultPercentage: 16,
    levelStepSize: 3,
    commandOnlyVolume: false,
    availableApplications: buildAvailableApplications(state.config),
    availableInputs: buildAvailableInputs(state.inputs, state.config),
    orderedInputs: false,
    commandOnlyInputSelector: true,
    transportControlSupportedCommands: ["PAUSE", "RESUME", "STOP", "NEXT", "PREVIOUS"],
    supportActivityState: true,
    supportPlaybackState: true,
  };

  if (jfChannels.length > 0) {
    traits.push("action.devices.traits.Channel");
    attributes.availableChannels = jfChannels;
    attributes.commandOnlyChannels = true;
  }

  const devices: Array<Record<string, unknown>> = [
    {
      id: TV_DEVICE_ID,
      type: "action.devices.types.TV",
      traits,
      name: {
        defaultNames: ["TV Freedom Living Room TV"],
        name: "Living Room TV",
        nicknames: ["TV", "LG TV", "Living Room TV"],
      },
      roomHint: "Living Room",
      willReportState: false,
      attributes,
      deviceInfo: {
        manufacturer: "TV Freedom",
        model: "LG 65UQ8000AUB + Onn 4K Plus",
        hwVersion: "1.0",
        swVersion: "1.0",
      },
    },
  ];

  if (jfCfg) {
    devices.push({
      id: SCENE_RESUME_ID,
      type: "action.devices.types.SCENE",
      traits: ["action.devices.traits.Scene"],
      name: {
        defaultNames: ["Continue Watching"],
        name: "Continue Watching",
        nicknames: ["Resume Jellyfin", "Continue Watching"],
      },
      roomHint: "Living Room",
      willReportState: false,
      attributes: {
        sceneReversible: false,
      },
    });
  }

  await logHubNote(env, `Google Home SYNC (${devices.length} devices, ${jfChannels.length} Jellyfin channels)`);

  return {
    requestId,
    payload: {
      agentUserId: "tv-freedom-owner",
      devices,
    },
  };
}

async function handleQuery(
  requestId: string,
  env: Env,
  requestedDevices: Array<{ id?: string }>
): Promise<Record<string, unknown>> {
  const jfCfg = getJellyfinConfig(env);
  const [state, jfSession] = await Promise.all([
    fetchHubState(env),
    jfCfg ? findActiveTvSession(jfCfg).catch(() => null) : Promise.resolve(null),
  ]);

  const online = state.onnConnected;
  const tvOn = isTvOnFromState(state);
  const vol = typeof state.volume?.volume === "number" ? state.volume.volume : 16;
  const isMuted = Boolean(state.volume?.muteStatus);

  let playbackState = "STOPPED";
  if (jfSession?.nowPlaying) {
    playbackState = jfSession.nowPlaying.isPaused ? "PAUSED" : "PLAYING";
  }

  const devicesOut: Record<string, Record<string, unknown>> = {};
  for (const d of requestedDevices || []) {
    const id = String(d?.id || "");
    if (id === TV_DEVICE_ID) {
      devicesOut[id] = {
        status: online ? "SUCCESS" : "OFFLINE",
        online,
        on: tvOn,
        currentVolume: vol,
        isMuted,
        activityState: tvOn ? "ACTIVE" : "STANDBY",
        playbackState,
      };
    } else if (id === SCENE_RESUME_ID) {
      devicesOut[id] = {
        status: online ? "SUCCESS" : "OFFLINE",
        online,
      };
    } else if (id) {
      devicesOut[id] = {
        status: "ERROR",
        errorCode: "deviceNotFound",
      };
    }
  }

  return {
    requestId,
    payload: {
      devices: devicesOut,
    },
  };
}

async function stepLgVolume(env: Env, delta: number): Promise<{ ok: boolean; volume?: number; muteStatus?: boolean }> {
  // Clamp to max 12 steps per single voice command as an audio safety guard
  const steps = Math.min(12, Math.abs(Math.round(delta)));
  const cmd = delta > 0 ? "lg_volume_up" : "lg_volume_down";
  let lastVol: number | undefined;
  let lastMute: boolean | undefined;
  let anyOk = steps === 0;

  for (let i = 0; i < steps; i++) {
    const res = await runHubCmd(env, cmd, {});
    if (!res.ok) {
      if (i === 0) return { ok: false };
      break;
    }
    anyOk = true;
    const data = res.data as Record<string, unknown> | undefined;
    const payload = data?.payload as Record<string, unknown> | undefined;
    const vs = (payload?.volumeStatus as Record<string, unknown> | undefined) || payload;
    if (typeof vs?.volume === "number") lastVol = vs.volume;
    if (typeof vs?.muteStatus === "boolean") lastMute = vs.muteStatus;
  }

  return { ok: anyOk, volume: lastVol, muteStatus: lastMute };
}

function matchAppPackage(config: RemoteConfig, key?: string, name?: string): string | null {
  const apps = config.apps || [];
  const k = (key || "").trim();
  const n = (name || "").trim().toLowerCase();

  if (k === "tv_freedom_home" || n === "home" || n === "home screen" || n === "tv freedom") {
    return "tv_freedom_home";
  }
  for (const app of apps) {
    if (k && (app.pkg === k || app.id.toLowerCase() === k.toLowerCase())) {
      return app.pkg;
    }
  }
  if (n) {
    for (const app of apps) {
      const an = app.name.toLowerCase();
      if (an === n || an.includes(n) || n.includes(an)) {
        return app.pkg;
      }
    }
  }
  return null;
}

async function handleExecute(
  requestId: string,
  env: Env,
  commands: Array<{
    devices?: Array<{ id?: string }>;
    execution?: Array<{ command?: string; params?: Record<string, unknown> }>;
  }>,
  ctx?: ExecutionContext
): Promise<Record<string, unknown>> {
  const state = await fetchHubState(env);
  if (!state.onnConnected) {
    const allIds = (commands || [])
      .flatMap((c) => (c.devices || []).map((d) => String(d.id || "")))
      .filter(Boolean);
    return {
      requestId,
      payload: {
        commands: [
          {
            ids: allIds.length > 0 ? allIds : [TV_DEVICE_ID],
            status: "OFFLINE",
            errorCode: "deviceOffline",
          },
        ],
      },
    };
  }

  const results: Array<Record<string, unknown>> = [];

  for (const cmdGroup of commands || []) {
    const ids = (cmdGroup.devices || []).map((d) => String(d.id || "")).filter(Boolean);
    for (const exec of cmdGroup.execution || []) {
      const command = String(exec?.command || "");
      const params = (exec?.params || {}) as Record<string, unknown>;

      // Scene: Activate Continue Watching
      if (command === "action.devices.commands.ActivateScene" || ids.includes(SCENE_RESUME_ID)) {
        await logHubNote(env, "Google Home: ActivateScene (Continue Watching)");
        const playTask = runHubJellyfinPlay(env, { resume: true });
        if (ctx) {
          // Wait briefly for quick success; if cold-starting TV/Jellyfin takes >5s, let waitUntil finish cleanly
          const race = await Promise.race([
            playTask.then((r) => ({ done: true as const, r })),
            new Promise<{ done: false }>((resolve) => setTimeout(() => resolve({ done: false }), 5500)),
          ]);
          if (!race.done) {
            ctx.waitUntil(playTask.then(() => undefined).catch(() => undefined));
            results.push({ ids, status: "SUCCESS", states: { online: true } });
            continue;
          }
          if (race.r.ok) {
            results.push({ ids, status: "SUCCESS", states: { online: true } });
          } else {
            results.push({ ids, status: "ERROR", errorCode: "hardError" });
          }
        } else {
          const r = await playTask;
          results.push(
            r.ok
              ? { ids, status: "SUCCESS", states: { online: true } }
              : { ids, status: "ERROR", errorCode: "hardError" }
          );
        }
        continue;
      }

      if (command === "action.devices.commands.OnOff") {
        const wantOn = Boolean(params.on);
        await logHubNote(env, `Google Home: OnOff -> ${wantOn ? "ON" : "OFF"}`);
        const res = await runHubCmd(env, wantOn ? "wake_all" : "lg_power_off", {});
        results.push(
          res.ok
            ? {
                ids,
                status: "SUCCESS",
                states: {
                  online: true,
                  on: wantOn,
                  activityState: wantOn ? "ACTIVE" : "STANDBY",
                },
              }
            : { ids, status: "ERROR", errorCode: "hardError" }
        );
        continue;
      }

      if (command === "action.devices.commands.mute") {
        const mute = Boolean(params.mute);
        await logHubNote(env, `Google Home: mute -> ${mute}`);
        const res = await runHubCmd(env, "lg_mute", { mute });
        results.push(
          res.ok
            ? {
                ids,
                status: "SUCCESS",
                states: {
                  online: true,
                  isMuted: mute,
                  currentVolume: typeof state.volume?.volume === "number" ? state.volume.volume : 16,
                },
              }
            : { ids, status: "ERROR", errorCode: "hardError" }
        );
        continue;
      }

      if (command === "action.devices.commands.volumeRelative") {
        const rel = Number(params.relativeSteps ?? 0);
        const steps = rel === 0 ? 0 : rel > 0 ? Math.max(1, Math.min(10, Math.round(rel))) : -Math.max(1, Math.min(10, Math.round(Math.abs(rel))));
        await logHubNote(env, `Google Home: volumeRelative (${steps})`);
        const r = await stepLgVolume(env, steps);
        results.push(
          r.ok
            ? {
                ids,
                status: "SUCCESS",
                states: {
                  online: true,
                  currentVolume: r.volume ?? state.volume?.volume ?? 16,
                  isMuted: r.muteStatus ?? false,
                },
              }
            : { ids, status: "ERROR", errorCode: "hardError" }
        );
        continue;
      }

      if (command === "action.devices.commands.setVolume") {
        const requested = Math.max(0, Math.min(60, Math.round(Number(params.volumeLevel ?? 16))));
        await logHubNote(env, `Google Home: setVolume -> ${requested}`);
        const curRes = await runHubCmd(env, "lg_get_volume", {});
        const data = curRes.data as Record<string, unknown> | undefined;
        const payload = data?.payload as Record<string, unknown> | undefined;
        const vs = (payload?.volumeStatus as Record<string, unknown> | undefined) || payload;
        const curVol = typeof vs?.volume === "number" ? vs.volume : state.volume?.volume ?? 16;
        const delta = requested - curVol;
        const r = await stepLgVolume(env, delta);
        results.push(
          r.ok
            ? {
                ids,
                status: "SUCCESS",
                states: {
                  online: true,
                  currentVolume: r.volume ?? requested,
                  isMuted: r.muteStatus ?? false,
                },
              }
            : { ids, status: "ERROR", errorCode: "hardError" }
        );
        continue;
      }

      if (
        command === "action.devices.commands.appSelect" ||
        command === "action.devices.commands.appSearch"
      ) {
        const newAppKey = typeof params.newApplication === "string" ? params.newApplication : "";
        const newAppName = typeof params.newApplicationName === "string" ? params.newApplicationName : "";
        const pkg = matchAppPackage(state.config, newAppKey, newAppName);
        await logHubNote(env, `Google Home: appSelect (${newAppName || newAppKey} -> ${pkg || "not found"})`);
        if (!pkg) {
          results.push({ ids, status: "ERROR", errorCode: "noAvailableApp" });
          continue;
        }
        const res =
          pkg === "tv_freedom_home"
            ? await runHubCmd(env, "smart_home", {})
            : await runHubCmd(env, "smart_launch_app", { pkg });
        results.push(
          res.ok
            ? {
                ids,
                status: "SUCCESS",
                states: { online: true, on: true, currentApplication: pkg },
              }
            : { ids, status: "ERROR", errorCode: "hardError" }
        );
        continue;
      }

      if (command === "action.devices.commands.SetInput") {
        const newInput = String(params.newInput || "").trim();
        await logHubNote(env, `Google Home: SetInput -> ${newInput}`);
        if (!newInput) {
          results.push({ ids, status: "ERROR", errorCode: "unsupportedInput" });
          continue;
        }
        const res = await runHubCmd(env, "smart_switch_input", { inputId: newInput });
        results.push(
          res.ok
            ? { ids, status: "SUCCESS", states: { online: true, on: true, currentInput: newInput } }
            : { ids, status: "ERROR", errorCode: "hardError" }
        );
        continue;
      }

      if (
        command === "action.devices.commands.mediaPause" ||
        command === "action.devices.commands.mediaResume" ||
        command === "action.devices.commands.mediaStop" ||
        command === "action.devices.commands.mediaNext" ||
        command === "action.devices.commands.mediaPrevious"
      ) {
        const jfCfg = getJellyfinConfig(env);
        let handledByJf = false;
        const jfMap: Record<string, "Pause" | "Unpause" | "Stop" | "NextTrack" | "PreviousTrack"> = {
          "action.devices.commands.mediaPause": "Pause",
          "action.devices.commands.mediaResume": "Unpause",
          "action.devices.commands.mediaStop": "Stop",
          "action.devices.commands.mediaNext": "NextTrack",
          "action.devices.commands.mediaPrevious": "PreviousTrack",
        };
        const keyMap: Record<string, string> = {
          "action.devices.commands.mediaPause": "PLAY_PAUSE",
          "action.devices.commands.mediaResume": "PLAY_PAUSE",
          "action.devices.commands.mediaStop": "STOP",
          "action.devices.commands.mediaNext": "NEXT",
          "action.devices.commands.mediaPrevious": "PREVIOUS",
        };
        const playbackMap: Record<string, string> = {
          "action.devices.commands.mediaPause": "PAUSED",
          "action.devices.commands.mediaResume": "PLAYING",
          "action.devices.commands.mediaStop": "STOPPED",
          "action.devices.commands.mediaNext": "PLAYING",
          "action.devices.commands.mediaPrevious": "PLAYING",
        };

        await logHubNote(env, `Google Home: ${command.split(".").pop()}`);
        if (jfCfg && jfMap[command]) {
          const jfRes = await sendSessionPlaystate(jfCfg, jfMap[command]);
          if (jfRes.ok && jfRes.handled) handledByJf = true;
        }
        if (!handledByJf) {
          const res = await runHubCmd(env, "a11y_key", { key: keyMap[command] });
          if (!res.ok) {
            results.push({ ids, status: "ERROR", errorCode: "hardError" });
            continue;
          }
        }
        results.push({
          ids,
          status: "SUCCESS",
          states: { online: true, playbackState: playbackMap[command] || "PLAYING" },
        });
        continue;
      }

      if (command === "action.devices.commands.selectChannel") {
        const code = String(params.channelCode || "").trim();
        const name = String(params.channelName || "").trim();
        const num = String(params.channelNumber || "").trim();
        await logHubNote(env, `Google Home: selectChannel (${name || code || num})`);

        let playBody: { resume?: boolean; itemId?: string; query?: string } | null = null;
        if (code === "jf_resume" || num === "1") {
          playBody = { resume: true };
        } else if (code.startsWith("jf_item_")) {
          playBody = { itemId: code.slice("jf_item_".length) };
        } else if (name) {
          playBody = { query: name };
        }

        if (!playBody) {
          results.push({ ids, status: "ERROR", errorCode: "noAvailableChannel" });
          continue;
        }

        const playTask = runHubJellyfinPlay(env, playBody);
        if (ctx) {
          const race = await Promise.race([
            playTask.then((r) => ({ done: true as const, r })),
            new Promise<{ done: false }>((resolve) => setTimeout(() => resolve({ done: false }), 5500)),
          ]);
          if (!race.done) {
            ctx.waitUntil(playTask.then(() => undefined).catch(() => undefined));
            results.push({
              ids,
              status: "SUCCESS",
              states: { online: true, on: true, playbackState: "PLAYING" },
            });
            continue;
          }
          results.push(
            race.r.ok
              ? { ids, status: "SUCCESS", states: { online: true, on: true, playbackState: "PLAYING" } }
              : { ids, status: "ERROR", errorCode: "channelSwitchFailed" }
          );
        } else {
          const r = await playTask;
          results.push(
            r.ok
              ? { ids, status: "SUCCESS", states: { online: true, on: true, playbackState: "PLAYING" } }
              : { ids, status: "ERROR", errorCode: "channelSwitchFailed" }
          );
        }
        continue;
      }

      results.push({ ids, status: "ERROR", errorCode: "functionNotSupported" });
    }
  }

  return {
    requestId,
    payload: {
      commands: results,
    },
  };
}

/** Handles POST /google/fulfillment */
export async function handleGoogleFulfillment(
  request: Request,
  env: Env,
  ctx?: ExecutionContext
): Promise<Response> {
  if (request.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const auth = request.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) {
    await logHubNote(env, "Google Home fulfillment: 401 missing Bearer token");
    return Response.json({ error: "unauthorized" }, { status: 401, headers: noStoreHeaders("application/json") });
  }
  const token = auth.slice(7).trim();
  const valid = await verifyOpaqueToken(env, token, "access");
  if (!valid) {
    await logHubNote(env, "Google Home fulfillment: 401 invalid/expired token");
    return Response.json({ error: "invalid_token" }, { status: 401, headers: noStoreHeaders("application/json") });
  }

  let body: {
    requestId?: string;
    inputs?: Array<{
      intent?: string;
      payload?: Record<string, unknown>;
    }>;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    await logHubNote(env, "Google Home fulfillment: 400 invalid JSON");
    return Response.json({ error: "invalid_json" }, { status: 400, headers: noStoreHeaders("application/json") });
  }

  const requestId = String(body.requestId || "");
  const input = Array.isArray(body.inputs) ? body.inputs[0] : undefined;
  const intent = String(input?.intent || "");

  try {
    if (intent === "action.devices.SYNC") {
      const out = await handleSync(requestId, env);
      return Response.json(out, { headers: noStoreHeaders("application/json") });
    }

    if (intent === "action.devices.QUERY") {
      const devs = (input?.payload?.devices as Array<{ id?: string }>) || [];
      const out = await handleQuery(requestId, env, devs);
      return Response.json(out, { headers: noStoreHeaders("application/json") });
    }

    if (intent === "action.devices.EXECUTE") {
      const cmds = (input?.payload?.commands as Array<{
        devices?: Array<{ id?: string }>;
        execution?: Array<{ command?: string; params?: Record<string, unknown> }>;
      }>) || [];
      const out = await handleExecute(requestId, env, cmds, ctx);
      return Response.json(out, { headers: noStoreHeaders("application/json") });
    }

    if (intent === "action.devices.DISCONNECT") {
      await logHubNote(env, "Google Home account unlinked (DISCONNECT)");
      return Response.json({}, { headers: noStoreHeaders("application/json") });
    }

    await logHubNote(env, `Google Home fulfillment: unsupported intent=${intent}`);
    return Response.json(
      { requestId, payload: { errorCode: "notSupported" } },
      { status: 400, headers: noStoreHeaders("application/json") }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await logHubNote(env, `Google Home fulfillment error (${intent}): ${msg.slice(0, 120)}`);
    return Response.json(
      { requestId, payload: { errorCode: "hardError" } },
      { status: 500, headers: noStoreHeaders("application/json") }
    );
  }
}
