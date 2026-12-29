export const MANIFEST_JSON = JSON.stringify(
  {
    name: "TV Freedom Remote",
    short_name: "TV Remote",
    description: "Private cloud remote for Living Room LG TV & Onn 4K Plus",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#090d16",
    theme_color: "#090d16",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any maskable",
      },
    ],
  },
  null,
  2
);

export const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#38bdf8"/>
      <stop offset="100%" stop-color="#818cf8"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="112" fill="url(#bg)"/>
  <circle cx="256" cy="256" r="154" fill="none" stroke="url(#accent)" stroke-width="24"/>
  <circle cx="256" cy="256" r="56" fill="url(#accent)"/>
  <path d="M256 124 L276 154 L236 154 Z" fill="#e2e8f0"/>
  <path d="M256 388 L276 358 L236 358 Z" fill="#e2e8f0"/>
  <path d="M124 256 L154 236 L154 276 Z" fill="#e2e8f0"/>
  <path d="M388 256 L358 236 L358 276 Z" fill="#e2e8f0"/>
</svg>`;

export function renderAppHtml(authenticated: boolean): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <meta name="apple-mobile-web-app-title" content="TV Remote" />
  <meta name="theme-color" content="#090d16" />
  <link rel="manifest" href="/manifest.json" />
  <link rel="icon" type="image/svg+xml" href="/icon.svg" />
  <link rel="apple-touch-icon" href="/icon.svg" />
  <title>TV Remote</title>
  <style>
    :root {
      --bg: #090d16;
      --surface: #131a2b;
      --surface2: #1c263d;
      --border: #283552;
      --text: #f8fafc;
      --muted: #94a3b8;
      --accent: #38bdf8;
      --ok: #22c55e;
      --warn: #f59e0b;
      --bad: #ef4444;
    }
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    html, body {
      margin: 0;
      padding: 0;
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", system-ui, sans-serif;
      min-height: 100dvh;
      overscroll-behavior: none;
    }
    body {
      padding: max(14px, env(safe-area-inset-top)) 16px max(22px, env(safe-area-inset-bottom));
      display: flex;
      justify-content: center;
    }
    .shell {
      width: 100%;
      max-width: 430px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .hidden { display: none !important; }

    /* Login */
    .login-card {
      margin-top: 18vh;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 24px;
      padding: 26px 22px;
      display: flex;
      flex-direction: column;
      gap: 14px;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
    }
    .login-card h1 { margin: 0; font-size: 22px; letter-spacing: -0.02em; }
    .login-card p { margin: 0; font-size: 14px; color: var(--muted); }
    input[type="password"], input[type="text"], select {
      width: 100%;
      background: #0b1120;
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 13px 14px;
      font-size: 16px;
      outline: none;
    }
    input:focus, select:focus { border-color: var(--accent); }

    /* Buttons */
    button {
      font-family: inherit;
      color: var(--text);
      background: var(--surface2);
      border: 1px solid var(--border);
      border-radius: 16px;
      font-weight: 600;
      font-size: 15px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      transition: transform 0.08s ease, background 0.12s ease, border-color 0.12s ease;
      user-select: none;
      -webkit-user-select: none;
    }
    button:active { transform: scale(0.95); background: #273654; }
    button.primary { background: #0284c7; border-color: #38bdf8; }
    button.primary:active { background: #0369a1; }
    button.power-on { background: #14532d; border-color: #22c55e; color: #dcfce7; }
    button.power-off { background: #450a0a; border-color: #ef4444; color: #fecaca; }
    button.ghost { background: transparent; border-color: transparent; color: var(--muted); }

    /* Status Header */
    .topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .status-group { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 10px;
      border-radius: 999px;
      background: var(--surface);
      border: 1px solid var(--border);
      font-size: 12px;
      font-weight: 600;
      color: var(--muted);
    }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--muted); }
    .pill.ok { color: #bbf7d0; border-color: #166534; }
    .pill.ok .dot { background: var(--ok); }
    .pill.warn { color: #fde68a; border-color: #854d0e; }
    .pill.warn .dot { background: var(--warn); }
    .pill.bad { color: #fecaca; border-color: #7f1d1d; }
    .pill.bad .dot { background: var(--bad); }

    .icon-btn {
      width: 38px;
      height: 38px;
      border-radius: 12px;
      font-size: 17px;
      background: var(--surface);
    }

    /* Power + Volume Bar */
    .control-bar {
      display: grid;
      grid-template-columns: 56px 1fr 1fr 1fr;
      gap: 8px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 20px;
      padding: 8px;
    }
    .control-bar button { height: 46px; border-radius: 14px; font-size: 15px; }
    .control-bar button.muted { background: #7f1d1d; border-color: #ef4444; }
    .power-toggle { font-size: 20px !important; padding: 0; }
    .power-toggle.is-on { background: #450a0a; border-color: #ef4444; color: #fecaca; }
    .power-toggle.is-off { background: #14532d; border-color: #22c55e; color: #dcfce7; }

    /* HDMI Inputs */
    .section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 2px;
    }
    .section-title {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--muted);
      font-weight: 700;
    }
    .inputs-row {
      display: flex;
      gap: 8px;
      overflow-x: auto;
      padding-bottom: 2px;
      scrollbar-width: none;
    }
    .inputs-row::-webkit-scrollbar { display: none; }
    .input-chip {
      flex: 1 0 auto;
      min-width: 120px;
      height: 44px;
      padding: 0 14px;
      border-radius: 14px;
      background: var(--surface);
      font-size: 14px;
    }
    .input-chip.active {
      background: rgba(56, 189, 248, 0.16);
      border-color: var(--accent);
      color: #e0f2fe;
    }

    /* App Shortcuts */
    .apps-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
    }
    .app-btn {
      height: 52px;
      border-radius: 16px;
      font-size: 14px;
      font-weight: 700;
      border-width: 1px;
      position: relative;
      overflow: hidden;
    }

    /* D-Pad */
    .dpad-wrap {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 28px;
      padding: 16px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 14px;
    }
    .dpad-ring {
      width: 236px;
      height: 236px;
      border-radius: 50%;
      background: radial-gradient(circle at center, #1e293b 0%, #111827 72%);
      border: 1px solid #334155;
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: inset 0 2px 14px rgba(0, 0, 0, 0.55);
    }
    .dpad-dir {
      position: absolute;
      width: 72px;
      height: 62px;
      border-radius: 20px;
      background: transparent;
      border-color: transparent;
      font-size: 22px;
      color: #cbd5e1;
    }
    .dpad-dir:active { background: rgba(56, 189, 248, 0.18); color: #fff; }
    .dpad-up { top: 6px; left: 50%; transform: translateX(-50%); }
    .dpad-up:active { transform: translateX(-50%) scale(0.94); }
    .dpad-down { bottom: 6px; left: 50%; transform: translateX(-50%); }
    .dpad-down:active { transform: translateX(-50%) scale(0.94); }
    .dpad-left { left: 6px; top: 50%; transform: translateY(-50%); width: 62px; height: 72px; }
    .dpad-left:active { transform: translateY(-50%) scale(0.94); }
    .dpad-right { right: 6px; top: 50%; transform: translateY(-50%); width: 62px; height: 72px; }
    .dpad-right:active { transform: translateY(-50%) scale(0.94); }
    .dpad-ok {
      width: 90px;
      height: 90px;
      border-radius: 50%;
      background: linear-gradient(145deg, #26344f, #1a2438);
      border: 1px solid #475569;
      font-size: 16px;
      font-weight: 700;
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
    }
    .nav-row {
      width: 100%;
      display: grid;
      grid-template-columns: 1fr 1.25fr 1fr;
      gap: 10px;
    }
    .nav-row button { height: 50px; border-radius: 16px; font-size: 15px; }
    .media-row {
      width: 100%;
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
    }
    .media-row button { height: 42px; border-radius: 13px; font-size: 14px; background: #141c2f; }
    .kbd-bar {
      width: 100%;
      display: flex;
      gap: 6px;
      align-items: center;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 18px;
      padding: 6px;
    }
    .kbd-bar input {
      flex: 1;
      min-width: 0;
      height: 40px;
      padding: 0 12px;
      border-radius: 12px;
      font-size: 15px;
    }
    .kbd-btn {
      height: 40px;
      padding: 0 12px;
      border-radius: 12px;
      font-size: 14px;
      flex: 0 0 auto;
    }
    .shot-preview {
      width: 100%;
      border-radius: 12px;
      border: 1px solid var(--border);
      display: none;
    }

    /* Toast */
    .toast {
      position: fixed;
      bottom: max(18px, env(safe-area-inset-bottom));
      left: 50%;
      transform: translateX(-50%);
      background: rgba(15, 23, 42, 0.94);
      border: 1px solid var(--border);
      color: var(--text);
      padding: 9px 16px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 600;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.18s ease;
      z-index: 40;
      max-width: 90vw;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .toast.show { opacity: 1; }
    .toast.err { border-color: var(--bad); color: #fecaca; }

    /* Settings Sheet */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(2, 6, 23, 0.78);
      backdrop-filter: blur(6px);
      -webkit-backdrop-filter: blur(6px);
      display: flex;
      align-items: flex-end;
      justify-content: center;
      z-index: 50;
    }
    .modal {
      width: 100%;
      max-width: 460px;
      max-height: 88dvh;
      overflow-y: auto;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 26px 26px 0 0;
      padding: 20px 18px max(24px, env(safe-area-inset-bottom));
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .modal h2 { margin: 0; font-size: 18px; }
    .modal h3 { margin: 0 0 8px; font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--accent); }
    .setting-block {
      background: #0d1424;
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .list-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 0;
      border-bottom: 1px solid rgba(51, 65, 85, 0.45);
    }
    .list-item:last-child { border-bottom: none; }
    .small { font-size: 12px; color: var(--muted); }
    .row { display: flex; gap: 8px; align-items: center; }
    .row > * { flex: 1; }
    .btn-sm { height: 36px; padding: 0 12px; font-size: 13px; border-radius: 10px; flex: 0 0 auto !important; }
  </style>
</head>
<body>
  <div class="shell">
    <!-- Login View -->
    <div id="loginView" class="login-card ${authenticated ? "hidden" : ""}">
      <h1>TV Freedom Remote</h1>
      <p>Sign in with your remote password to control your Living Room LG TV &amp; Onn 4K Plus.</p>
      <form id="loginForm" style="display:flex;flex-direction:column;gap:12px;">
        <input id="pwInput" type="password" autocomplete="current-password" placeholder="Remote password" required />
        <button type="submit" class="primary" style="height:48px;">Unlock Remote</button>
      </form>
      <div id="loginErr" class="small" style="color:#fca5a5;"></div>
    </div>

    <!-- Remote View -->
    <div id="remoteView" class="${authenticated ? "" : "hidden"}" style="display:flex;flex-direction:column;gap:14px;">
      <div class="topbar">
        <div class="status-group">
          <span id="onnPill" class="pill"><span class="dot"></span>Onn: …</span>
          <span id="lgPill" class="pill"><span class="dot"></span>LG: …</span>
        </div>
        <div style="display:flex;gap:6px;">
          <button class="icon-btn" title="Refresh" onclick="refreshAll()">↻</button>
          <button class="icon-btn" title="Settings" onclick="openSettings()">⚙</button>
        </div>
      </div>

      <!-- Smart Power + Volume -->
      <div class="control-bar">
        <button id="powerBtn" class="power-toggle is-on" aria-label="Power" title="Toggle TV Power" onclick="togglePower()">⏻</button>
        <button onclick="sendCmd('lg_volume_down')">Vol −</button>
        <button id="muteBtn" onclick="toggleMute()">Mute</button>
        <button onclick="sendCmd('lg_volume_up')">Vol +</button>
      </div>

      <!-- Dynamic HDMI Inputs -->
      <div>
        <div class="section-head" style="margin-bottom:6px;">
          <span class="section-title">HDMI Inputs</span>
          <button class="btn-sm" style="height:26px;padding:0 10px;font-size:12px;" onclick="refreshInputs(false, true)">↻ Refresh</button>
        </div>
        <div id="inputsRow" class="inputs-row">
          <button class="input-chip" onclick="refreshInputs(false, true)">Tap to load HDMI inputs</button>
        </div>
      </div>

      <!-- App Shortcuts -->
      <div>
        <div class="section-head" style="margin-bottom:6px;">
          <span class="section-title">Apps</span>
          <button class="ghost" style="font-size:12px;padding:2px 6px;" onclick="openSettings()">Edit</button>
        </div>
        <div id="appsGrid" class="apps-grid"></div>
      </div>

      <!-- D-Pad + Nav + Playback -->
      <div class="dpad-wrap">
        <div class="dpad-ring">
          <button class="dpad-dir dpad-up" aria-label="Up" onclick="navKey('DPAD_UP')">▲</button>
          <button class="dpad-dir dpad-left" aria-label="Left" onclick="navKey('DPAD_LEFT')">◀</button>
          <button class="dpad-ok" aria-label="OK" onclick="navKey('DPAD_CENTER')">OK</button>
          <button class="dpad-dir dpad-right" aria-label="Right" onclick="navKey('DPAD_RIGHT')">▶</button>
          <button class="dpad-dir dpad-down" aria-label="Down" onclick="navKey('DPAD_DOWN')">▼</button>
        </div>

        <div class="nav-row">
          <button onclick="navKey('BACK')">← Back</button>
          <button class="primary" onclick="goHome()">⌂ Home</button>
          <button onclick="navKey('PLAY_PAUSE')">⏯ Play</button>
        </div>

        <div class="media-row">
          <button onclick="navKey('PREVIOUS')" aria-label="Previous">⏮</button>
          <button onclick="navKey('REWIND')" aria-label="Rewind">⏪</button>
          <button onclick="navKey('FAST_FORWARD')" aria-label="Fast Forward">⏩</button>
          <button onclick="navKey('NEXT')" aria-label="Next">⏭</button>
        </div>
      </div>

      <!-- iPhone Keyboard Input -->
      <form class="kbd-bar" onsubmit="sendTvText(event, true)">
        <input id="tvTextInput" type="text" placeholder="Type on TV…" autocomplete="off" autocorrect="on" enterkeyhint="search" />
        <button type="submit" class="primary kbd-btn" title="Send &amp; Search">Send</button>
        <button type="button" class="kbd-btn" title="Backspace" onclick="sendTvBackspace()">⌫</button>
        <button type="button" class="kbd-btn" title="Clear TV text box" onclick="sendTvClear()">✕</button>
      </form>
    </div>
  </div>

  <!-- Settings Modal -->
  <div id="settingsModal" class="modal-backdrop hidden" onclick="if(event.target===this) closeSettings()">
    <div class="modal">
      <div style="display:flex;align-items:center;justify-content:space-between;">
        <h2>Remote Settings</h2>
        <button class="btn-sm" onclick="closeSettings()">Done</button>
      </div>

      <div class="setting-block">
        <h3>TV Display Mode</h3>
        <div id="modeGrid" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <button class="mode-opt" data-mode="landscapes" style="height:44px;font-size:13px;" onclick="setBackdropMode('landscapes')">🏔 Landscapes</button>
          <button class="mode-opt" data-mode="museum" style="height:44px;font-size:13px;" onclick="setBackdropMode('museum')">🖼 Museum Art</button>
          <button class="mode-opt" data-mode="earth" style="height:44px;font-size:13px;" onclick="setBackdropMode('earth')">🌍 Live Earth</button>
          <button class="mode-opt" data-mode="living" style="height:44px;font-size:13px;" onclick="setBackdropMode('living')">🌦 Living Sky</button>
          <button class="mode-opt" data-mode="photos" style="height:44px;font-size:13px;grid-column:1 / -1;" onclick="setBackdropMode('photos')">📸 My Google Photos</button>
        </div>
        <div class="row" style="margin-top:4px;">
          <input id="photosAlbumInput" type="text" placeholder="Google Photos share link (photos.app.goo.gl/…)" />
          <button class="btn-sm primary" onclick="savePhotosAlbum()">Save</button>
        </div>
        <button id="planesToggleBtn" style="height:40px;font-size:13px;margin-top:2px;" onclick="toggleShowPlanes()">✈ Planes Overhead: ON</button>
      </div>

      <div class="setting-block">
        <h3>App Shortcuts</h3>
        <div id="settingsAppsList"></div>
        <div class="row" style="margin-top:4px;">
          <select id="installedAppSelect">
            <option value="">Load apps from Onn…</option>
          </select>
          <button class="btn-sm" onclick="loadInstalledApps()">Scan Onn</button>
        </div>
        <div class="row">
          <input id="newAppName" type="text" placeholder="Display name (e.g. Plex)" />
          <input id="newAppPkg" type="text" placeholder="Package (e.g. com.plexapp.android)" />
        </div>
        <button class="primary" style="height:40px;" onclick="addAppShortcut()">+ Add App Shortcut</button>
      </div>

      <div class="setting-block">
        <h3>Rename HDMI Inputs</h3>
        <div id="settingsInputsList" class="small">Connect to LG TV to see HDMI inputs.</div>
        <div class="row" style="margin-top:4px;">
          <button style="height:40px;" onclick="refreshInputs(false, true)">↻ Refresh Inputs</button>
          <button class="primary" style="height:40px;" onclick="saveInputLabels()">Save Labels</button>
        </div>
      </div>

      <div class="setting-block">
        <h3>Home Location &amp; Weather</h3>
        <div class="small">Used for Weather &amp; Flight Radar center (city, ZIP, or exact street address).</div>
        <div class="row">
          <input id="weatherCityInput" type="text" placeholder="Auto-detect (or street address)" />
          <select id="weatherUnitSelect" style="flex:0 0 82px;">
            <option value="F">°F</option>
            <option value="C">°C</option>
          </select>
        </div>
        <button class="primary" style="height:40px;" onclick="saveWeatherConfig()">Save Location &amp; Weather</button>
      </div>

      <div class="setting-block">
        <h3>LG TV Connection</h3>
        <div class="row">
          <input id="lgIpInput" type="text" placeholder="LG TV IP (e.g. 10.0.0.88)" />
          <input id="lgMacInput" type="text" placeholder="LG MAC (optional)" />
        </div>
        <div class="row">
          <button style="height:40px;" onclick="saveLgConfig()">Save LG Config</button>
          <button class="primary" style="height:40px;" onclick="sendCmd('lg_connect', { force: true })">Reconnect / Pair LG</button>
        </div>
      </div>

      <div class="setting-block">
        <h3>TV Home Screen, Screenshot &amp; Logs</h3>
        <div id="diagText" class="small">Status: —</div>
        <div class="row">
          <button class="primary" style="height:40px;" onclick="sendCmd('reload_tv_home')">↻ Reload TV UI</button>
          <button style="height:40px;" onclick="grabScreenshot()">📸 TV Screenshot</button>
        </div>
        <img id="shotPreview" class="shot-preview" alt="Live TV Screenshot" />
        <div class="row">
          <button style="height:36px;" onclick="copyLogs()">Copy Logs</button>
        </div>
        <pre id="logsBox" style="margin:0;background:#080d18;border:1px solid var(--border);border-radius:12px;padding:10px;font-size:11px;color:#cbd5e1;max-height:160px;overflow-y:auto;white-space:pre-wrap;font-family:ui-monospace,monospace;">(no logs yet)</pre>
        <button class="power-off" style="height:40px;" onclick="logout()">Sign Out</button>
      </div>
    </div>
  </div>

  <div id="toast" class="toast"></div>

<script>
const STATE = {
  authenticated: ${authenticated ? "true" : "false"},
  onnConnected: false,
  heartbeat: null,
  heartbeatAgeSec: null,
  inputs: [],
  volume: null,
  installedApps: [],
  logs: [],
  config: { apps: [], inputLabels: {}, onnInputId: "" },
  ws: null,
  toastTimer: null,
};

function showToast(msg, isErr = false) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.className = "toast show" + (isErr ? " err" : "");
  clearTimeout(STATE.toastTimer);
  STATE.toastTimer = setTimeout(() => el.classList.remove("show"), 2000);
}

function haptic() {
  if (navigator.vibrate) navigator.vibrate(12);
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
    ...opts,
  });
  if (res.status === 401) {
    STATE.authenticated = false;
    document.getElementById("loginView").classList.remove("hidden");
    document.getElementById("remoteView").classList.add("hidden");
    throw new Error("Session expired — please sign in again");
  }
  return res.json();
}

document.getElementById("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const pw = document.getElementById("pwInput").value;
  const errEl = document.getElementById("loginErr");
  errEl.textContent = "";
  try {
    const r = await fetch("/api/login", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: pw }),
    }).then((x) => x.json());
    if (!r.ok) {
      errEl.textContent = r.error || "Invalid password";
      return;
    }
    document.getElementById("pwInput").value = "";
    STATE.authenticated = true;
    document.getElementById("loginView").classList.add("hidden");
    document.getElementById("remoteView").classList.remove("hidden");
    bootRemote();
  } catch (err) {
    errEl.textContent = String(err);
  }
});

async function logout() {
  await fetch("/api/logout", { method: "POST", credentials: "same-origin" });
  if (STATE.ws) { STATE.ws.close(); STATE.ws = null; }
  closeSettings();
  document.getElementById("remoteView").classList.add("hidden");
  document.getElementById("loginView").classList.remove("hidden");
}

async function sendCmd(cmd, args = {}, silent = false) {
  haptic();
  try {
    const r = await api("/api/cmd", {
      method: "POST",
      body: JSON.stringify({ cmd, args }),
    });
    if (!r.ok) {
      if (!silent) showToast(r.error || "Command failed", true);
    } else if (!silent) {
      if (cmd === "lg_volume_up" || cmd === "lg_volume_down") {
        const vol = r.data?.payload?.volume;
        if (typeof vol === "number") showToast("Volume: " + vol);
      } else if (cmd === "lg_mute") {
        showToast(args.mute ? "Muted" : "Unmuted");
      } else if (cmd === "lg_switch_input") {
        showToast("Switched input");
      } else if (cmd === "launch_app") {
        showToast("Launched");
      }
    }
    return r;
  } catch (err) {
    if (!silent) showToast(err.message || String(err), true);
    return { ok: false, error: String(err) };
  }
}

function navKey(key) {
  sendCmd("a11y_key", { key }, true);
}

async function goHome() {
  showToast("Returning to Onn Home…");
  const r = await sendCmd("smart_home", {}, true);
  if (!r.ok) {
    showToast(r.error || "Home failed", true);
    return;
  }
  // If TV Freedom is already on screen in full-screen Frame mode, wake the app dock cleanly
  setTimeout(() => sendCmd("a11y_key", { key: "DPAD_LEFT" }, true), 180);
}

let powerBusyUntil = 0;
let powerOnRunId = 0;
let wakingTv = false;
let lastAutoInputsAt = 0;
let lastAutoVolAt = 0;
const AUTO_LG_REFRESH_COOLDOWN_MS = 5000;

async function togglePower() {
  if (Date.now() < powerBusyUntil) return;
  powerBusyUntil = Date.now() + 2000;
  const tvIsOn = Boolean(STATE.heartbeat?.lgRegistered);
  if (tvIsOn) {
    wakingTv = false;
    powerOnRunId++;
    await powerOff();
  } else {
    await powerOn();
  }
}

async function powerOn() {
  const runId = ++powerOnRunId;
  wakingTv = true;
  showToast("Waking TV…");
  const r = await sendCmd("wake_all", {}, true);
  if (runId !== powerOnRunId) return;
  if (!r.ok) {
    wakingTv = false;
    showToast(r.error || "Wake failed", true);
    return;
  }

  // Step 1 (~3.2s): If first wake did not flip screen interactive yet, send one clean wake_screen retry
  setTimeout(async () => {
    if (runId !== powerOnRunId || !wakingTv) return;
    if (STATE.heartbeat?.lgRegistered) {
      wakingTv = false;
      showToast("TV is on");
      return;
    }
    if (STATE.heartbeat?.isInteractive === false) {
      showToast("Retrying wake…");
      await sendCmd("wake_screen", {}, true);
    }
  }, 3200);

  // Step 2 (~6.2s): Only ask Onn to connect LG if Onn hasn't already auto-connected on SCREEN_ON
  setTimeout(async () => {
    if (runId !== powerOnRunId || !wakingTv) return;
    if (STATE.heartbeat?.lgRegistered) {
      wakingTv = false;
      showToast("TV is on");
      return;
    }
    const st = STATE.heartbeat?.lgState;
    if (st !== "connecting" && st !== "registering") {
      showToast("Connecting LG TV…");
      await sendCmd("lg_connect", {}, true);
    }
  }, 6200);

  // Step 3 (~9.5s): Final gentle state check if still waiting
  setTimeout(() => {
    if (runId !== powerOnRunId || !wakingTv) return;
    wakingTv = false;
    if (!STATE.heartbeat?.lgRegistered) {
      refreshAll(true);
    }
  }, 9500);
}

async function powerOff() {
  showToast("Turning TV off…");
  const r = await sendCmd("lg_power_off", {}, true);
  if (!r.ok) showToast(r.error || "Power off failed", true);
}

async function toggleMute() {
  const currentlyMuted = Boolean(STATE.volume?.muteStatus);
  await sendCmd("lg_mute", { mute: !currentlyMuted });
}

async function refreshInputs(silent = false, force = false) {
  const now = Date.now();
  if (!force && silent && now - lastAutoInputsAt < AUTO_LG_REFRESH_COOLDOWN_MS) return;
  lastAutoInputsAt = now;
  const r = await sendCmd("lg_list_inputs", force ? { force: true } : {}, true);
  if (r.ok && r.data?.payload?.devices) {
    STATE.inputs = r.data.payload.devices;
    renderInputs();
  } else if (!silent && !r.ok) {
    showToast(r.error || "Could not refresh inputs", true);
  }
}

async function refreshVolume(silent = true, force = false) {
  const now = Date.now();
  if (!force && silent && now - lastAutoVolAt < AUTO_LG_REFRESH_COOLDOWN_MS) return;
  lastAutoVolAt = now;
  await sendCmd("lg_get_volume", force ? { force: true } : {}, silent);
}

async function refreshAll(silent = false) {
  try {
    const s = await api("/api/state");
    applyState(s);
    if (s.onnConnected) {
      const hb = s.heartbeat;
      if (hb?.lgRegistered) {
        refreshVolume(true, !silent);
        if (!silent || !s.inputs || s.inputs.length === 0) {
          refreshInputs(true, !silent);
        }
      } else if (
        hb?.isInteractive === true &&
        hb?.lgIp &&
        hb?.lgHasClientKey &&
        hb?.lgState !== "connecting" &&
        hb?.lgState !== "registering"
      ) {
        // Only auto-connect LG when the Onn is actually awake (avoids 10s timeouts while TV is off)
        sendCmd("lg_connect", {}, true);
      }
    }
    if (!silent) showToast("Synced");
  } catch (err) {
    if (!silent) showToast(err.message || String(err), true);
  }
}

function applyState(s) {
  if (!s || !s.ok) return;
  STATE.onnConnected = Boolean(s.onnConnected);
  STATE.heartbeat = s.heartbeat || null;
  STATE.heartbeatAgeSec = s.heartbeatAgeSec ?? null;
  if (Array.isArray(s.inputs)) STATE.inputs = s.inputs;
  if (s.volume) STATE.volume = s.volume;
  if (Array.isArray(s.installedApps)) STATE.installedApps = s.installedApps;
  if (Array.isArray(s.logs)) STATE.logs = s.logs;
  if (s.config) STATE.config = s.config;
  renderAll();
}

function copyLogs() {
  const text = (STATE.logs || []).join("\\n") || "(no logs)";
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => showToast("Logs copied"), () => showToast("Copy failed", true));
  } else {
    showToast("Select text in box to copy");
  }
}

async function sendTvText(e, submit) {
  if (e) e.preventDefault();
  const inp = document.getElementById("tvTextInput");
  const text = inp.value;
  if (!text && !submit) return;
  const r = await sendCmd("type_text", { text, submit: Boolean(submit) }, true);
  if (r.ok) {
    inp.value = "";
    inp.blur();
    showToast("Sent to TV");
  } else {
    showToast(r.error || "Type failed (focus a TV text box)", true);
  }
}

async function sendTvBackspace() {
  const r = await sendCmd("text_backspace", { count: 1 }, true);
  if (!r.ok) showToast(r.error || "Backspace failed", true);
}

async function sendTvClear() {
  document.getElementById("tvTextInput").value = "";
  const r = await sendCmd("text_clear", {}, true);
  showToast(r.ok ? "Cleared TV field" : (r.error || "Clear failed"), !r.ok);
}

async function grabScreenshot() {
  showToast("Capturing TV screen…");
  try {
    const res = await fetch("/api/screenshot?t=" + Date.now(), { credentials: "same-origin" });
    if (!res.ok) {
      let msg = "Screenshot failed (" + res.status + ")";
      try { const j = await res.json(); if (j.error) msg = j.error; } catch {}
      showToast(msg, true);
      return;
    }
    const blob = await res.blob();
    const img = document.getElementById("shotPreview");
    if (img.dataset.objUrl) URL.revokeObjectURL(img.dataset.objUrl);
    const u = URL.createObjectURL(blob);
    img.dataset.objUrl = u;
    img.src = u;
    img.style.display = "block";
    showToast("Screenshot captured");
  } catch (err) {
    showToast(err.message || String(err), true);
  }
}

function renderAll() {
  const onnPill = document.getElementById("onnPill");
  const lgPill = document.getElementById("lgPill");
  const hb = STATE.heartbeat;

  if (!STATE.onnConnected) {
    onnPill.className = "pill bad";
    onnPill.innerHTML = '<span class="dot"></span>Onn: Offline';
  } else if (hb && hb.isInteractive === false) {
    onnPill.className = "pill warn";
    onnPill.innerHTML = '<span class="dot"></span>Onn: Asleep';
  } else {
    onnPill.className = "pill ok";
    onnPill.innerHTML = '<span class="dot"></span>Onn: Online';
  }

  if (!STATE.onnConnected || !hb) {
    lgPill.className = "pill";
    lgPill.innerHTML = '<span class="dot"></span>LG: —';
  } else if (hb.lgRegistered) {
    const volStr = typeof STATE.volume?.volume === "number" ? " · Vol " + STATE.volume.volume : "";
    lgPill.className = "pill ok";
    lgPill.innerHTML = '<span class="dot"></span>LG: Ready' + volStr;
  } else {
    lgPill.className = "pill warn";
    lgPill.innerHTML = '<span class="dot"></span>LG: ' + (hb.lgState || "Standby");
  }

  const powerBtn = document.getElementById("powerBtn");
  if (powerBtn) {
    const tvIsOn = Boolean(hb?.lgRegistered);
    powerBtn.className = "power-toggle " + (tvIsOn ? "is-on" : "is-off");
    powerBtn.title = tvIsOn ? "Turn TV Off" : "Turn TV On";
    powerBtn.setAttribute("aria-label", tvIsOn ? "Turn TV Off" : "Turn TV On");
  }

  const muteBtn = document.getElementById("muteBtn");
  const isMuted = Boolean(STATE.volume?.muteStatus);
  muteBtn.className = isMuted ? "muted" : "";
  muteBtn.textContent = isMuted ? "Unmute" : "Mute";

  renderInputs();
  renderApps();

  const diag = document.getElementById("diagText");
  if (diag) {
    diag.textContent = STATE.onnConnected
      ? "Onn online · UI: " + (hb?.tvHomeVersion || "—") + " · A11y: " + (hb?.a11yConnected ? "ON" : "OFF") + " · LG: " + (hb?.lgState || "—")
      : "Onn disconnected from Cloudflare";
  }
  const logsBox = document.getElementById("logsBox");
  if (logsBox) {
    logsBox.textContent = STATE.logs && STATE.logs.length ? STATE.logs.join("\\n") : "(no logs yet)";
    logsBox.scrollTop = logsBox.scrollHeight;
  }
}

function getInputLabel(dev) {
  const custom = STATE.config?.inputLabels?.[dev.id];
  return custom || dev.label || dev.id;
}

function renderInputs() {
  const row = document.getElementById("inputsRow");
  row.innerHTML = "";
  if (!STATE.inputs || STATE.inputs.length === 0) {
    const b = document.createElement("button");
    b.className = "input-chip";
    b.textContent = "Tap Refresh to load HDMI inputs";
    b.onclick = () => refreshInputs(false, true);
    row.appendChild(b);
  } else {
    STATE.inputs.forEach((dev) => {
      const b = document.createElement("button");
      b.className = "input-chip" + (dev.connected ? " active" : "");
      b.textContent = getInputLabel(dev);
      b.onclick = () => sendCmd("lg_switch_input", { inputId: dev.id });
      row.appendChild(b);
    });
  }
  if (!document.getElementById("settingsModal").classList.contains("hidden")) {
    renderSettings();
  }
}

function renderApps() {
  const grid = document.getElementById("appsGrid");
  grid.innerHTML = "";
  const apps = STATE.config?.apps || [];
  apps.forEach((app) => {
    const b = document.createElement("button");
    b.className = "app-btn";
    b.textContent = app.name;
    b.style.background = app.color + "26";
    b.style.borderColor = app.color + "88";
    b.onclick = () => sendCmd("launch_app", { pkg: app.pkg });
    grid.appendChild(b);
  });
}

/* Settings Modal */
function openSettings() {
  renderSettings();
  document.getElementById("settingsModal").classList.remove("hidden");
  refreshAll(true);
  if (STATE.heartbeat?.lgIp && !document.getElementById("lgIpInput").value) {
    document.getElementById("lgIpInput").value = STATE.heartbeat.lgIp;
  }
}

function closeSettings() {
  document.getElementById("settingsModal").classList.add("hidden");
}

function renderSettings() {
  const list = document.getElementById("settingsAppsList");
  list.innerHTML = "";
  (STATE.config.apps || []).forEach((app, idx) => {
    const row = document.createElement("div");
    row.className = "list-item";
    row.innerHTML = '<div><strong>' + escapeHtml(app.name) + '</strong><div class="small">' + escapeHtml(app.pkg) + '</div></div>';
    const del = document.createElement("button");
    del.className = "btn-sm power-off";
    del.textContent = "Remove";
    del.onclick = () => removeAppShortcut(idx);
    row.appendChild(del);
    list.appendChild(row);
  });

  const sel = document.getElementById("installedAppSelect");
  sel.innerHTML = '<option value="">Pick an installed Onn app…</option>';
  (STATE.installedApps || []).forEach((a) => {
    const opt = document.createElement("option");
    opt.value = a.pkg;
    opt.textContent = a.name + " (" + a.pkg + ")";
    opt.dataset.name = a.name;
    sel.appendChild(opt);
  });
  sel.onchange = () => {
    const chosen = sel.options[sel.selectedIndex];
    if (chosen && chosen.value) {
      document.getElementById("newAppPkg").value = chosen.value;
      document.getElementById("newAppName").value = chosen.dataset.name || "";
    }
  };

  const inList = document.getElementById("settingsInputsList");
  inList.innerHTML = "";
  if (!STATE.inputs || STATE.inputs.length === 0) {
    inList.textContent = "No HDMI inputs loaded yet — tap Refresh on the remote first.";
  } else {
    STATE.inputs.forEach((dev) => {
      const wrap = document.createElement("div");
      wrap.className = "row";
      wrap.style.marginBottom = "6px";
      const lbl = document.createElement("span");
      lbl.className = "small";
      lbl.style.flex = "0 0 70px";
      lbl.textContent = dev.id;
      const inp = document.createElement("input");
      inp.type = "text";
      inp.dataset.inputId = dev.id;
      inp.placeholder = dev.label || dev.id;
      inp.value = STATE.config?.inputLabels?.[dev.id] || "";
      wrap.appendChild(lbl);
      wrap.appendChild(inp);
      inList.appendChild(wrap);
    });
  }

  const wc = document.getElementById("weatherCityInput");
  const wu = document.getElementById("weatherUnitSelect");
  if (wc && document.activeElement !== wc) wc.value = STATE.config?.weatherCity || "";
  if (wu) wu.value = STATE.config?.weatherUnit === "C" ? "C" : "F";

  const curMode = STATE.config?.backdropMode || "landscapes";
  document.querySelectorAll("#modeGrid .mode-opt").forEach((btn) => {
    const active = btn.dataset.mode === curMode;
    btn.classList.toggle("primary", active);
  });

  const pBtn = document.getElementById("planesToggleBtn");
  if (pBtn) {
    const on = STATE.config?.showPlanes !== false;
    pBtn.textContent = "✈ Planes Overhead: " + (on ? "ON" : "OFF");
    pBtn.classList.toggle("primary", on);
  }

  const pa = document.getElementById("photosAlbumInput");
  if (pa && document.activeElement !== pa) {
    pa.value = STATE.config?.photosAlbumUrl || "";
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
}

async function saveConfig(partial) {
  const r = await api("/api/config", { method: "PUT", body: JSON.stringify(partial) });
  if (r.ok && r.config) {
    STATE.config = r.config;
    renderAll();
    renderSettings();
    showToast("Saved & synced to Onn");
  } else {
    showToast(r.error || "Save failed", true);
  }
}

async function addAppShortcut() {
  const name = document.getElementById("newAppName").value.trim();
  const pkg = document.getElementById("newAppPkg").value.trim();
  if (!name || !pkg) {
    showToast("Enter app name & package", true);
    return;
  }
  const palette = ["#0284c7", "#7c3aed", "#dc2626", "#16a34a", "#d97706", "#db2777"];
  const color = palette[(STATE.config.apps.length) % palette.length];
  const nextApps = [...(STATE.config.apps || []), { id: pkg, name, pkg, color }];
  await saveConfig({ apps: nextApps });
  document.getElementById("newAppName").value = "";
  document.getElementById("newAppPkg").value = "";
}

async function removeAppShortcut(idx) {
  const nextApps = (STATE.config.apps || []).filter((_, i) => i !== idx);
  if (nextApps.length === 0) {
    showToast("Keep at least one app", true);
    return;
  }
  await saveConfig({ apps: nextApps });
}

async function loadInstalledApps() {
  showToast("Scanning Onn apps…");
  const r = await sendCmd("list_apps", {}, true);
  if (r.ok && Array.isArray(r.data)) {
    STATE.installedApps = r.data;
    renderSettings();
    showToast("Found " + r.data.length + " apps");
  } else {
    showToast(r.error || "Scan failed", true);
  }
}

async function saveInputLabels() {
  const inputs = document.querySelectorAll("#settingsInputsList input[data-input-id]");
  const labels = {};
  inputs.forEach((el) => {
    const val = el.value.trim();
    if (val) labels[el.dataset.inputId] = val;
  });
  await saveConfig({ inputLabels: labels });
}

async function saveWeatherConfig() {
  const weatherCity = (document.getElementById("weatherCityInput")?.value || "").trim();
  const weatherUnit = document.getElementById("weatherUnitSelect")?.value === "C" ? "C" : "F";
  await saveConfig({ weatherCity, weatherUnit });
}

async function setBackdropMode(backdropMode) {
  await saveConfig({ backdropMode });
}

async function savePhotosAlbum() {
  const photosAlbumUrl = (document.getElementById("photosAlbumInput")?.value || "").trim();
  await saveConfig({ photosAlbumUrl, ...(photosAlbumUrl ? { backdropMode: "photos" } : {}) });
}

async function toggleShowPlanes() {
  const next = STATE.config?.showPlanes === false;
  await saveConfig({ showPlanes: next });
}

async function saveLgConfig() {
  const ip = document.getElementById("lgIpInput").value.trim();
  const mac = document.getElementById("lgMacInput").value.trim();
  const r = await sendCmd("configure_lg", { ip, mac }, true);
  showToast(r.ok ? "LG config saved" : (r.error || "Failed"), !r.ok);
}

/* Live WebSocket to Durable Object */
function connectLiveWs() {
  if (!STATE.authenticated) return;
  if (STATE.ws) { try { STATE.ws.close(); } catch {} }
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(proto + "//" + location.host + "/api/live");
  STATE.ws = ws;
  ws.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === "state") applyState(msg.state);
      else if (msg.type === "status") {
        STATE.onnConnected = Boolean(msg.onnConnected);
        renderAll();
      } else if (msg.type === "heartbeat") {
        const wasLgReady = Boolean(STATE.heartbeat?.lgRegistered);
        STATE.onnConnected = Boolean(msg.onnConnected);
        STATE.heartbeat = msg.heartbeat;
        renderAll();
        if (msg.heartbeat?.lgRegistered) {
          if (wakingTv) {
            wakingTv = false;
            showToast("TV is on");
          }
          if (!wasLgReady || STATE.inputs.length === 0) {
            refreshInputs(true, false);
            refreshVolume(true, false);
          }
        }
      } else if (msg.type === "inputs") {
        STATE.inputs = msg.inputs || [];
        renderInputs();
      } else if (msg.type === "volume") {
        STATE.volume = msg.volume;
        renderAll();
      } else if (msg.type === "config") {
        STATE.config = msg.config;
        renderAll();
      }
    } catch {}
  };
  ws.onclose = () => {
    if (STATE.authenticated) setTimeout(connectLiveWs, 3000);
  };
}

function bootRemote() {
  refreshAll(true);
  connectLiveWs();
}

if (STATE.authenticated) {
  bootRemote();
}
</script>
</body>
</html>`;
}
