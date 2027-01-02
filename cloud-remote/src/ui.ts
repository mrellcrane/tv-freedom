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
      min-width: 38px;
      height: 38px;
      padding: 0 10px;
      border-radius: 12px;
      font-size: 16px;
      background: var(--surface);
    }
    .icon-btn.sleep-active {
      background: rgba(99, 102, 241, 0.22);
      border-color: #818cf8;
      color: #e0e7ff;
      font-size: 13px;
      font-weight: 700;
      padding: 0 11px;
    }
    .repeat-btn {
      touch-action: none;
      -webkit-touch-callout: none;
      user-select: none;
      -webkit-user-select: none;
    }
    .repeat-btn.is-pressed {
      transform: scale(0.94);
      background: rgba(56, 189, 248, 0.22) !important;
      border-color: var(--accent) !important;
      color: #fff !important;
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

    /* Couch Frame & Display Bar */
    .couch-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 20px;
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .couch-row {
      display: grid;
      grid-template-columns: 1.15fr 40px 40px 40px 1.45fr;
      gap: 6px;
    }
    .couch-row button {
      height: 40px;
      border-radius: 12px;
      font-size: 13px;
      padding: 0 6px;
      background: #141d31;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .couch-row button.active-pill {
      background: rgba(56, 189, 248, 0.2);
      border-color: var(--accent);
      color: #e0f2fe;
    }
    .couch-modes {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      padding-top: 2px;
    }
    .couch-mode-chip {
      flex: 1 0 calc(33.33% - 6px);
      height: 36px;
      border-radius: 11px;
      font-size: 12px;
      padding: 0 8px;
      background: #0d1424;
    }
    .couch-mode-chip.active {
      background: #0284c7;
      border-color: #38bdf8;
      color: #fff;
    }

    /* D-Pad & Touchpad */
    .dpad-wrap {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 28px;
      padding: 14px 16px 16px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 14px;
    }
    .nav-mode-seg {
      display: inline-grid;
      grid-template-columns: 1fr 1fr;
      background: #0b1120;
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 3px;
      width: 196px;
    }
    .nav-mode-seg button {
      height: 30px;
      border-radius: 9px;
      border: none;
      background: transparent;
      color: var(--muted);
      font-size: 12px;
      font-weight: 700;
    }
    .nav-mode-seg button.active {
      background: var(--surface2);
      color: var(--text);
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35);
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
    .dpad-dir:active, .dpad-dir.is-pressed { background: rgba(56, 189, 248, 0.18); color: #fff; }
    .dpad-up { top: 6px; left: 50%; transform: translateX(-50%); }
    .dpad-up:active, .dpad-up.is-pressed { transform: translateX(-50%) scale(0.94); }
    .dpad-down { bottom: 6px; left: 50%; transform: translateX(-50%); }
    .dpad-down:active, .dpad-down.is-pressed { transform: translateX(-50%) scale(0.94); }
    .dpad-left { left: 6px; top: 50%; transform: translateY(-50%); width: 62px; height: 72px; }
    .dpad-left:active, .dpad-left.is-pressed { transform: translateY(-50%) scale(0.94); }
    .dpad-right { right: 6px; top: 50%; transform: translateY(-50%); width: 62px; height: 72px; }
    .dpad-right:active, .dpad-right.is-pressed { transform: translateY(-50%) scale(0.94); }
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
    .touchpad {
      width: 100%;
      height: 236px;
      border-radius: 24px;
      background: radial-gradient(circle at center, #1b263d 0%, #0e1526 82%);
      border: 1px solid #334155;
      position: relative;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: inset 0 2px 18px rgba(0, 0, 0, 0.6);
      touch-action: none;
      -webkit-touch-callout: none;
      user-select: none;
      -webkit-user-select: none;
      cursor: pointer;
    }
    .touchpad-hint {
      font-size: 13px;
      font-weight: 600;
      color: rgba(148, 163, 184, 0.72);
      pointer-events: none;
      text-align: center;
      letter-spacing: 0.01em;
    }
    .tp-edge {
      position: absolute;
      font-size: 16px;
      color: rgba(148, 163, 184, 0.35);
      pointer-events: none;
      transition: color 0.12s ease, transform 0.12s ease, text-shadow 0.12s ease;
    }
    .tp-edge.flash {
      color: #38bdf8;
      text-shadow: 0 0 14px rgba(56, 189, 248, 0.9);
      transform: scale(1.28);
    }
    .tp-up { top: 10px; left: 50%; margin-left: -8px; }
    .tp-down { bottom: 10px; left: 50%; margin-left: -8px; }
    .tp-left { left: 14px; top: 50%; margin-top: -10px; }
    .tp-right { right: 14px; top: 50%; margin-top: -10px; }
    .tp-ripple {
      position: absolute;
      width: 54px;
      height: 54px;
      margin-left: -27px;
      margin-top: -27px;
      border-radius: 50%;
      background: rgba(56, 189, 248, 0.38);
      border: 1px solid rgba(56, 189, 248, 0.75);
      pointer-events: none;
      animation: tpRipple 0.34s ease-out forwards;
    }
    @keyframes tpRipple {
      0% { transform: scale(0.35); opacity: 0.95; }
      100% { transform: scale(1.7); opacity: 0; }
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
    .color-swatch {
      width: 34px !important;
      min-width: 34px;
      height: 34px;
      padding: 2px !important;
      border-radius: 10px !important;
      background: #0b1120;
      border: 1px solid var(--border);
      cursor: pointer;
      flex: 0 0 auto !important;
    }
    .color-swatch::-webkit-color-swatch-wrapper { padding: 0; }
    .color-swatch::-webkit-color-swatch { border: none; border-radius: 7px; }
    .app-meta { min-width: 0; flex: 1; }
    .app-meta .small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .app-actions { display: flex; gap: 4px; flex: 0 0 auto; align-items: center; }
    .btn-xs {
      height: 32px;
      min-width: 32px;
      padding: 0 8px;
      font-size: 13px;
      border-radius: 9px;
      flex: 0 0 auto !important;
    }
    .btn-xs:disabled { opacity: 0.35; pointer-events: none; }
    .sleep-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
    }
    .sleep-grid button { height: 46px; font-size: 14px; }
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
    .jf-list { display: flex; flex-direction: column; gap: 8px; }
    .jf-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 14px;
      background: #141c2f;
      border: 1px solid rgba(51, 65, 85, 0.7);
      text-align: left;
      width: 100%;
    }
    .jf-item:active { background: #1e293b; }
    .jf-item-meta { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2px; }
    .jf-item-title {
      font-size: 14px;
      font-weight: 600;
      color: var(--text);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .jf-item-sub {
      font-size: 12px;
      color: var(--muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .jf-play-pill {
      flex: 0 0 auto;
      padding: 5px 10px;
      border-radius: 999px;
      background: rgba(124, 58, 237, 0.25);
      border: 1px solid rgba(139, 92, 246, 0.6);
      color: #ddd6fe;
      font-size: 12px;
      font-weight: 700;
    }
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
          <button id="jfBtn" class="icon-btn" title="Play on Jellyfin" onclick="openJellyfinModal()">🎬</button>
          <button id="sleepBtn" class="icon-btn" title="Sleep Timer" onclick="openSleepModal()">🌙</button>
          <button class="icon-btn" title="Refresh" onclick="refreshAll()">↻</button>
          <button class="icon-btn" title="Settings" onclick="openSettings()">⚙</button>
        </div>
      </div>

      <!-- Smart Power + Volume (Hold Vol + / − to repeat) -->
      <div class="control-bar">
        <button id="powerBtn" class="power-toggle" aria-label="Power" title="Toggle TV Power" onclick="togglePower()">⏻</button>
        <button class="repeat-btn" data-repeat-cmd="lg_volume_down" data-repeat-ms="210" aria-label="Volume Down">Vol −</button>
        <button id="muteBtn" onclick="toggleMute()">Mute</button>
        <button class="repeat-btn" data-repeat-cmd="lg_volume_up" data-repeat-ms="210" aria-label="Volume Up">Vol +</button>
      </div>

      <!-- Dynamic HDMI Inputs (Smart Wake + Switch) -->
      <div>
        <div class="section-head" style="margin-bottom:6px;">
          <span class="section-title">HDMI Inputs</span>
          <button class="btn-sm" style="height:26px;padding:0 10px;font-size:12px;" onclick="refreshInputs(false, true)">↻ Refresh</button>
        </div>
        <div id="inputsRow" class="inputs-row">
          <button class="input-chip" onclick="refreshInputs(false, true)">Tap to load HDMI inputs</button>
        </div>
      </div>

      <!-- Smart App Shortcuts -->
      <div>
        <div class="section-head" style="margin-bottom:6px;">
          <span class="section-title">Apps</span>
          <div style="display:flex;gap:6px;align-items:center;">
            <button class="btn-sm" style="height:26px;padding:0 10px;font-size:12px;background:rgba(124,58,237,0.22);border-color:rgba(139,92,246,0.55);color:#ddd6fe;" onclick="openJellyfinModal()">🎬 Play Jellyfin</button>
            <button class="ghost" style="font-size:12px;padding:2px 6px;" onclick="openSettings()">Edit</button>
          </div>
        </div>
        <div id="appsGrid" class="apps-grid"></div>
      </div>

      <!-- Couch Frame & Display Bar -->
      <div class="couch-card">
        <div class="couch-row">
          <button title="Toggle Full-Screen Frame Mode" onclick="sendTvAction('frame_toggle')">🖼 Frame</button>
          <button title="Previous Photo" aria-label="Previous Photo" onclick="sendTvAction('prev_photo')">⏮</button>
          <button id="couchPauseBtn" title="Pause / Resume Slideshow" aria-label="Pause Slideshow" onclick="sendTvAction('pause_toggle')">⏸</button>
          <button title="Next Photo" aria-label="Next Photo" onclick="sendTvAction('next_photo')">⏭</button>
          <button id="couchModeBtn" title="Switch Display Mode" onclick="toggleCouchModes()">🏔 Mode ▾</button>
        </div>
        <div id="couchModesDrawer" class="couch-modes hidden">
          <button class="couch-mode-chip" data-mode="landscapes" onclick="pickCouchMode('landscapes')">🏔 Landscapes</button>
          <button class="couch-mode-chip" data-mode="museum" onclick="pickCouchMode('museum')">🖼 Museum</button>
          <button class="couch-mode-chip" data-mode="earth" onclick="pickCouchMode('earth')">🌍 Earth</button>
          <button class="couch-mode-chip" data-mode="living" onclick="pickCouchMode('living')">🌦 Sky</button>
          <button class="couch-mode-chip" data-mode="photos" onclick="pickCouchMode('photos')">📸 Photos</button>
        </div>
      </div>

      <!-- D-Pad / Swipe Touchpad + Nav + Playback -->
      <div class="dpad-wrap">
        <div class="nav-mode-seg" role="tablist" aria-label="Navigation Mode">
          <button id="navModeBtnDpad" class="active" onclick="setNavMode('dpad')">Buttons</button>
          <button id="navModeBtnPad" onclick="setNavMode('touchpad')">Touchpad</button>
        </div>

        <div id="dpadRing" class="dpad-ring">
          <button class="dpad-dir dpad-up repeat-btn" data-repeat-key="DPAD_UP" data-repeat-ms="165" aria-label="Up">▲</button>
          <button class="dpad-dir dpad-left repeat-btn" data-repeat-key="DPAD_LEFT" data-repeat-ms="165" aria-label="Left">◀</button>
          <button class="dpad-ok" aria-label="OK" onclick="navKey('DPAD_CENTER')">OK</button>
          <button class="dpad-dir dpad-right repeat-btn" data-repeat-key="DPAD_RIGHT" data-repeat-ms="165" aria-label="Right">▶</button>
          <button class="dpad-dir dpad-down repeat-btn" data-repeat-key="DPAD_DOWN" data-repeat-ms="165" aria-label="Down">▼</button>
        </div>

        <div id="touchpadSurface" class="touchpad hidden" aria-label="Swipe Touchpad">
          <span id="tpEdgeUp" class="tp-edge tp-up">▲</span>
          <span id="tpEdgeDown" class="tp-edge tp-down">▼</span>
          <span id="tpEdgeLeft" class="tp-edge tp-left">◀</span>
          <span id="tpEdgeRight" class="tp-edge tp-right">▶</span>
          <div class="touchpad-hint">Swipe to navigate · Tap for OK</div>
        </div>

        <div class="nav-row">
          <button onclick="navKey('BACK')">← Back</button>
          <button class="primary" onclick="goHome()">⌂ Home</button>
          <button onclick="navKey('PLAY_PAUSE')">⏯ Play</button>
        </div>

        <div class="media-row">
          <button onclick="navKey('PREVIOUS')" aria-label="Previous">⏮</button>
          <button class="repeat-btn" data-repeat-key="REWIND" data-repeat-ms="220" aria-label="Rewind">⏪</button>
          <button class="repeat-btn" data-repeat-key="FAST_FORWARD" data-repeat-ms="220" aria-label="Fast Forward">⏩</button>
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

  <!-- Jellyfin Quick Play Sheet -->
  <div id="jellyfinModal" class="modal-backdrop hidden" onclick="if(event.target===this) closeJellyfinModal()">
    <div class="modal">
      <div style="display:flex;align-items:center;justify-content:space-between;">
        <h2>🎬 Play on Jellyfin</h2>
        <button class="btn-sm" onclick="closeJellyfinModal()">Done</button>
      </div>

      <div class="setting-block">
        <form class="row" onsubmit="searchJellyfinUi(event)">
          <input id="jfSearchInput" type="search" placeholder="Search movie or show (e.g. Silo)…" autocomplete="off" enterkeyhint="search" />
          <button type="submit" class="btn-sm primary">Search</button>
        </form>
        <div class="row" style="margin-top:2px;">
          <button class="primary" style="height:40px;background:#7c3aed;border-color:#8b5cf6;" onclick="playJellyfinOnTv({ resume: true }, 'Continue Watching')">▶ Resume Latest</button>
          <button class="btn-sm" style="height:40px;" onclick="loadJellyfinHome(true)">↻ Refresh</button>
        </div>
        <div id="jfStatusText" class="small">Wakes TV, opens Jellyfin on the Onn 4K Plus, and starts playing directly.</div>
      </div>

      <div id="jfSearchBlock" class="setting-block hidden">
        <h3>Search Results</h3>
        <div id="jfSearchList" class="jf-list"></div>
      </div>

      <div id="jfResumeBlock" class="setting-block hidden">
        <h3>Continue Watching</h3>
        <div id="jfResumeList" class="jf-list"></div>
      </div>

      <div id="jfNextUpBlock" class="setting-block hidden">
        <h3>Next Up</h3>
        <div id="jfNextUpList" class="jf-list"></div>
      </div>
    </div>
  </div>

  <!-- Sleep Timer Sheet -->
  <div id="sleepModal" class="modal-backdrop hidden" onclick="if(event.target===this) closeSleepModal()">
    <div class="modal">
      <div style="display:flex;align-items:center;justify-content:space-between;">
        <h2>🌙 Sleep Timer</h2>
        <button class="btn-sm" onclick="closeSleepModal()">Done</button>
      </div>
      <div class="setting-block">
        <div id="sleepStatusText" class="small">Turn off the LG TV automatically — runs in Cloudflare even if you lock your phone or close Safari.</div>
        <div class="sleep-grid" style="margin-top:4px;">
          <button onclick="setSleepTimer(15)">15 min</button>
          <button onclick="setSleepTimer(30)">30 min</button>
          <button onclick="setSleepTimer(45)">45 min</button>
          <button onclick="setSleepTimer(60)">60 min</button>
          <button onclick="setSleepTimer(90)">90 min</button>
          <button onclick="setSleepTimer(120)">2 hr</button>
        </div>
        <div id="sleepActiveRow" class="row hidden" style="margin-top:6px;">
          <button class="primary" style="height:42px;" onclick="extendSleepTimer(15)">+15 min</button>
          <button class="power-off" style="height:42px;" onclick="setSleepTimer(0)">Cancel Timer</button>
        </div>
      </div>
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
          <input id="newAppColor" type="color" class="color-swatch" value="#0284c7" title="Accent color" />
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
  lastStateAt: 0,
  stateSyncPromise: null,
  inputs: [],
  volume: null,
  installedApps: [],
  logs: [],
  config: { apps: [], inputLabels: {}, onnInputId: "", slideshowPaused: false },
  sleepTimerEndsAt: null,
  sleepTickTimer: null,
  ws: null,
  wsReconnectTimer: null,
  wsPingTimer: null,
  lastHiddenAt: 0,
  lastResumeAt: 0,
  resumeBound: false,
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
  const { timeoutMs = 15000, headers: extraHeaders, ...fetchOpts } = opts;
  for (let attempt = 0; attempt < 2; attempt++) {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const res = await fetch(path, {
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", ...(extraHeaders || {}) },
        ...fetchOpts,
        ...(ctrl ? { signal: ctrl.signal } : {}),
      });
      if (timer) clearTimeout(timer);
      if (res.status === 401) {
        STATE.authenticated = false;
        document.getElementById("loginView").classList.remove("hidden");
        document.getElementById("remoteView").classList.add("hidden");
        throw new Error("Session expired — please sign in again");
      }
      return res.json();
    } catch (err) {
      if (timer) clearTimeout(timer);
      const isAbort = err && err.name === "AbortError";
      // iOS standalone PWAs often fail the very first fetch right after resuming from background
      // with a stale HTTP/2 or TLS socket ("Load failed"). Retry once cleanly on network error.
      if (attempt === 0 && !isAbort && err instanceof TypeError) {
        await new Promise((r) => setTimeout(r, 250));
        continue;
      }
      if (isAbort) throw new Error("Request timed out");
      throw err;
    }
  }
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
  STATE.authenticated = false;
  clearTimeout(STATE.wsReconnectTimer);
  clearTimeout(STATE.wsPingTimer);
  await fetch("/api/logout", { method: "POST", credentials: "same-origin" });
  if (STATE.ws) { try { STATE.ws.close(); } catch {} STATE.ws = null; }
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

async function ensureFreshState(maxWaitMs = 2500) {
  if (STATE.lastStateAt && Date.now() - STATE.lastStateAt <= 4000) return;
  const syncP = STATE.stateSyncPromise || refreshAll(true);
  try {
    await Promise.race([
      syncP,
      new Promise((resolve) => setTimeout(resolve, maxWaitMs)),
    ]);
  } catch {}
}

async function togglePower() {
  if (Date.now() < powerBusyUntil) return;
  powerBusyUntil = Date.now() + 2500;
  // On iPhone PWA cold start or resume from background, refresh state before deciding ON vs OFF
  await ensureFreshState(2500);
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

  // Step 1 (~2.6s): Pull fresh state in case the live WS was still reconnecting after PWA resume
  setTimeout(async () => {
    if (runId !== powerOnRunId || !wakingTv) return;
    if (!STATE.heartbeat?.lgRegistered) {
      await refreshAll(true);
    }
    if (runId !== powerOnRunId || !wakingTv) return;
    if (STATE.heartbeat?.lgRegistered) {
      wakingTv = false;
      showToast("TV is on");
    }
  }, 2600);

  // Step 2 (~5.5s): Retry wake if Onn is still asleep, or nudge LG connect if awake
  setTimeout(async () => {
    if (runId !== powerOnRunId || !wakingTv) return;
    if (!STATE.heartbeat?.lgRegistered) {
      await refreshAll(true);
    }
    if (runId !== powerOnRunId || !wakingTv) return;
    if (STATE.heartbeat?.lgRegistered) {
      wakingTv = false;
      showToast("TV is on");
      return;
    }
    if (STATE.heartbeat?.isInteractive === false) {
      showToast("Retrying wake…");
      await sendCmd("wake_all", {}, true);
      return;
    }
    const st = STATE.heartbeat?.lgState;
    if (st !== "connecting" && st !== "registering") {
      showToast("Connecting LG TV…");
      await sendCmd("lg_connect", {}, true);
    }
  }, 5500);

  // Step 3 (~9.0s): Final gentle state check if still waiting
  setTimeout(() => {
    if (runId !== powerOnRunId || !wakingTv) return;
    wakingTv = false;
    if (!STATE.heartbeat?.lgRegistered) {
      refreshAll(true);
    }
  }, 9000);
}

async function powerOff() {
  showToast("Turning TV off…");
  const r = await sendCmd("lg_power_off", {}, true);
  if (r.ok) {
    // Optimistically reflect OFF immediately so backgrounding the PWA right away never leaves stale ON state
    if (STATE.heartbeat) {
      STATE.heartbeat = { ...STATE.heartbeat, lgRegistered: false, lgState: "disconnected" };
      renderAll();
    }
  } else {
    showToast(r.error || "Power off failed", true);
    refreshAll(true);
  }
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
  if (silent && STATE.stateSyncPromise) return STATE.stateSyncPromise;
  const run = (async () => {
    try {
      const s = await api("/api/state", { timeoutMs: 8000 });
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
  })();
  STATE.stateSyncPromise = run;
  run.finally(() => {
    if (STATE.stateSyncPromise === run) STATE.stateSyncPromise = null;
  });
  return run;
}

function applyState(s) {
  if (!s || !s.ok) return;
  STATE.lastStateAt = Date.now();
  STATE.onnConnected = Boolean(s.onnConnected);
  STATE.heartbeat = s.heartbeat || null;
  STATE.heartbeatAgeSec = s.heartbeatAgeSec ?? null;
  if (Array.isArray(s.inputs)) STATE.inputs = s.inputs;
  if (s.volume) STATE.volume = s.volume;
  if (Array.isArray(s.installedApps)) STATE.installedApps = s.installedApps;
  if (Array.isArray(s.logs)) STATE.logs = s.logs;
  if (s.config) STATE.config = s.config;
  if ("sleepTimerEndsAt" in s) STATE.sleepTimerEndsAt = s.sleepTimerEndsAt || null;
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
  renderCouchBar();
  renderSleepTimer();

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

async function smartSwitchInput(dev) {
  const label = getInputLabel(dev);
  const tvOff = !STATE.heartbeat?.lgRegistered;
  showToast(tvOff ? ("Waking TV & switching to " + label + "…") : ("Switching to " + label + "…"));
  const r = await sendCmd("smart_switch_input", { inputId: dev.id }, true);
  if (!r.ok) {
    showToast(r.error || "Input switch failed", true);
  } else {
    showToast(r.wokeTv ? ("TV on · " + label) : ("Switched to " + label));
    setTimeout(() => refreshInputs(true, true), 1200);
  }
}

async function smartLaunchApp(app) {
  const hb = STATE.heartbeat;
  const tvOff = !hb?.lgRegistered && hb?.isInteractive === false;
  const onOtherInput = hb?.lgRegistered && hb?.isInteractive === false;
  if (tvOff) {
    showToast("Waking TV & opening " + app.name + "…");
  } else if (onOtherInput) {
    showToast("Switching to Onn & opening " + app.name + "…");
  } else {
    showToast("Opening " + app.name + "…");
  }
  const r = await sendCmd("smart_launch_app", { pkg: app.pkg }, true);
  if (!r.ok) {
    showToast(r.error || ("Failed to open " + app.name), true);
  } else if (r.wokeTv || r.switchedInput) {
    showToast("Opened " + app.name);
  }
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
      b.onclick = () => smartSwitchInput(dev);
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
    b.onclick = () => smartLaunchApp(app);
    grid.appendChild(b);
  });
}

/* Couch Frame & Display Bar */
const MODE_META = {
  landscapes: { icon: "🏔", label: "Landscapes" },
  museum: { icon: "🖼", label: "Museum" },
  earth: { icon: "🌍", label: "Earth" },
  living: { icon: "🌦", label: "Sky" },
  photos: { icon: "📸", label: "Photos" },
};

function renderCouchBar() {
  const curMode = STATE.config?.backdropMode || "landscapes";
  const meta = MODE_META[curMode] || MODE_META.landscapes;
  const modeBtn = document.getElementById("couchModeBtn");
  if (modeBtn) modeBtn.textContent = meta.icon + " " + meta.label + " ▾";

  const paused = Boolean(STATE.config?.slideshowPaused);
  const pauseBtn = document.getElementById("couchPauseBtn");
  if (pauseBtn) {
    pauseBtn.textContent = paused ? "▶" : "⏸";
    pauseBtn.classList.toggle("active-pill", paused);
    pauseBtn.title = paused ? "Resume Slideshow" : "Pause Slideshow";
  }

  document.querySelectorAll("#couchModesDrawer .couch-mode-chip").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.mode === curMode);
  });
}

function toggleCouchModes() {
  const drawer = document.getElementById("couchModesDrawer");
  if (drawer) drawer.classList.toggle("hidden");
}

async function pickCouchMode(mode) {
  haptic();
  await saveConfig({ backdropMode: mode });
  const drawer = document.getElementById("couchModesDrawer");
  if (drawer) drawer.classList.add("hidden");
}

async function sendTvAction(action) {
  haptic();
  try {
    const r = await api("/api/tv-action", {
      method: "POST",
      body: JSON.stringify({ action }),
    });
    if (!r.ok) {
      showToast(r.error || "Action failed", true);
      return;
    }
    if (r.config) {
      STATE.config = r.config;
      renderCouchBar();
    }
    if (action === "frame_toggle") showToast("Toggled Frame Mode");
    else if (action === "next_photo") showToast("Next photo");
    else if (action === "prev_photo") showToast("Previous photo");
    else if (action === "pause_toggle") showToast(r.slideshowPaused ? "Slideshow paused" : "Slideshow resumed");
  } catch (err) {
    showToast(err.message || String(err), true);
  }
}

/* Cloudflare Sleep Timer */
function formatRemaining(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  if (totalSec < 60) return totalSec + "s";
  const mins = Math.ceil(totalSec / 60);
  if (mins < 60) return mins + "m";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? (h + "h " + m + "m") : (h + "h");
}

function renderSleepTimer() {
  const btn = document.getElementById("sleepBtn");
  const statusEl = document.getElementById("sleepStatusText");
  const activeRow = document.getElementById("sleepActiveRow");
  const endsAt = STATE.sleepTimerEndsAt;
  const rem = typeof endsAt === "number" ? endsAt - Date.now() : 0;

  clearTimeout(STATE.sleepTickTimer);
  STATE.sleepTickTimer = null;

  if (rem > 1000) {
    const label = formatRemaining(rem);
    if (btn) {
      btn.className = "icon-btn sleep-active";
      btn.textContent = "🌙 " + label;
      btn.title = "Sleep Timer: " + label + " remaining";
    }
    if (statusEl) {
      const endStr = new Date(endsAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      statusEl.textContent = "TV will turn off in " + label + " (at " + endStr + ") — runs in Cloudflare even if you lock your phone.";
    }
    if (activeRow) activeRow.classList.remove("hidden");
    const nextTick = rem < 75000 ? 1000 : 15000;
    STATE.sleepTickTimer = setTimeout(renderSleepTimer, nextTick);
  } else {
    STATE.sleepTimerEndsAt = null;
    if (btn) {
      btn.className = "icon-btn";
      btn.textContent = "🌙";
      btn.title = "Sleep Timer";
    }
    if (statusEl) {
      statusEl.textContent = "Turn off the LG TV automatically — runs in Cloudflare even if you lock your phone or close Safari.";
    }
    if (activeRow) activeRow.classList.add("hidden");
  }
}

function openSleepModal() {
  renderSleepTimer();
  document.getElementById("sleepModal").classList.remove("hidden");
}

function closeSleepModal() {
  document.getElementById("sleepModal").classList.add("hidden");
}

async function setSleepTimer(minutes) {
  haptic();
  try {
    const r = await api("/api/sleep-timer", {
      method: "POST",
      body: JSON.stringify({ minutes }),
    });
    if (!r.ok) {
      showToast(r.error || "Sleep timer failed", true);
      return;
    }
    STATE.sleepTimerEndsAt = r.sleepTimerEndsAt || null;
    renderSleepTimer();
    showToast(minutes > 0 ? ("Sleep timer set: " + minutes + "m") : "Sleep timer cancelled");
    closeSleepModal();
  } catch (err) {
    showToast(err.message || String(err), true);
  }
}

async function extendSleepTimer(addMinutes) {
  haptic();
  try {
    const r = await api("/api/sleep-timer", {
      method: "POST",
      body: JSON.stringify({ addMinutes }),
    });
    if (!r.ok) {
      showToast(r.error || "Extend failed", true);
      return;
    }
    STATE.sleepTimerEndsAt = r.sleepTimerEndsAt || null;
    renderSleepTimer();
    showToast("Added +" + addMinutes + "m to sleep timer");
  } catch (err) {
    showToast(err.message || String(err), true);
  }
}

/* Navigation Mode: Buttons vs Apple TV Swipe Touchpad */
function setNavMode(mode) {
  const isPad = mode === "touchpad";
  try { localStorage.setItem("tvf_nav_mode", isPad ? "touchpad" : "dpad"); } catch {}
  document.getElementById("dpadRing")?.classList.toggle("hidden", isPad);
  document.getElementById("touchpadSurface")?.classList.toggle("hidden", !isPad);
  document.getElementById("navModeBtnDpad")?.classList.toggle("active", !isPad);
  document.getElementById("navModeBtnPad")?.classList.toggle("active", isPad);
}

function flashTouchpadEdge(dir) {
  const map = {
    DPAD_UP: "tpEdgeUp",
    DPAD_DOWN: "tpEdgeDown",
    DPAD_LEFT: "tpEdgeLeft",
    DPAD_RIGHT: "tpEdgeRight",
  };
  const el = document.getElementById(map[dir]);
  if (!el) return;
  el.classList.add("flash");
  clearTimeout(el._flashTimer);
  el._flashTimer = setTimeout(() => el.classList.remove("flash"), 160);
}

function spawnTouchpadRipple(pad, clientX, clientY) {
  const rect = pad.getBoundingClientRect();
  const dot = document.createElement("div");
  dot.className = "tp-ripple";
  dot.style.left = (clientX - rect.left) + "px";
  dot.style.top = (clientY - rect.top) + "px";
  pad.appendChild(dot);
  setTimeout(() => dot.remove(), 360);
}

function initTouchpad() {
  const pad = document.getElementById("touchpadSurface");
  if (!pad || pad.dataset.bound) return;
  pad.dataset.bound = "1";

  let activeId = null;
  let anchorX = 0;
  let anchorY = 0;
  let startX = 0;
  let startY = 0;
  let startAt = 0;
  let swiped = false;
  const STEP_PX = 36;

  pad.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    activeId = e.pointerId;
    anchorX = startX = e.clientX;
    anchorY = startY = e.clientY;
    startAt = Date.now();
    swiped = false;
    try { pad.setPointerCapture(e.pointerId); } catch {}
  });

  pad.addEventListener("pointermove", (e) => {
    if (e.pointerId !== activeId) return;
    const dx = e.clientX - anchorX;
    const dy = e.clientY - anchorY;
    if (Math.abs(dx) < STEP_PX && Math.abs(dy) < STEP_PX) return;
    swiped = true;
    let dir;
    if (Math.abs(dx) >= Math.abs(dy)) {
      dir = dx > 0 ? "DPAD_RIGHT" : "DPAD_LEFT";
    } else {
      dir = dy > 0 ? "DPAD_DOWN" : "DPAD_UP";
    }
    anchorX = e.clientX;
    anchorY = e.clientY;
    flashTouchpadEdge(dir);
    navKey(dir);
  });

  const finish = (e, cancelled) => {
    if (e.pointerId !== activeId) return;
    activeId = null;
    try { pad.releasePointerCapture(e.pointerId); } catch {}
    if (!cancelled && !swiped) {
      const dist = Math.hypot(e.clientX - startX, e.clientY - startY);
      if (dist < 16 && Date.now() - startAt < 350) {
        spawnTouchpadRipple(pad, e.clientX, e.clientY);
        navKey("DPAD_CENTER");
      }
    }
  };

  pad.addEventListener("pointerup", (e) => finish(e, false));
  pad.addEventListener("pointercancel", (e) => finish(e, true));
  pad.addEventListener("contextmenu", (e) => e.preventDefault());
}

/* Press-and-Hold Auto-Repeat (Volume, D-Pad, Rewind/Fast Forward) */
function initHoldRepeat() {
  document.querySelectorAll(".repeat-btn").forEach((btn) => {
    if (btn.dataset.repeatBound) return;
    btn.dataset.repeatBound = "1";
    const key = btn.dataset.repeatKey || "";
    const cmd = btn.dataset.repeatCmd || "";
    const intervalMs = Math.max(120, Number(btn.dataset.repeatMs || 180));

    let holdTimer = null;
    let repTimer = null;
    let activeId = null;
    let inFlight = false;

    const fireOnce = () => {
      if (inFlight) return;
      inFlight = true;
      const p = key ? sendCmd("a11y_key", { key }, true) : sendCmd(cmd, {}, false);
      Promise.resolve(p).finally(() => { inFlight = false; });
    };

    const stop = () => {
      clearTimeout(holdTimer);
      clearInterval(repTimer);
      holdTimer = null;
      repTimer = null;
      activeId = null;
      btn.classList.remove("is-pressed");
    };

    btn.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      stop();
      activeId = e.pointerId;
      btn.classList.add("is-pressed");
      try { btn.setPointerCapture(e.pointerId); } catch {}
      fireOnce();
      holdTimer = setTimeout(() => {
        if (activeId === null) return;
        repTimer = setInterval(() => {
          if (activeId === null) { stop(); return; }
          fireOnce();
        }, intervalMs);
      }, 360);
    });

    btn.addEventListener("pointerup", stop);
    btn.addEventListener("pointercancel", stop);
    btn.addEventListener("lostpointercapture", stop);
    btn.addEventListener("contextmenu", (e) => e.preventDefault());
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
  const apps = STATE.config.apps || [];
  apps.forEach((app, idx) => {
    const row = document.createElement("div");
    row.className = "list-item";

    const swatch = document.createElement("input");
    swatch.type = "color";
    swatch.className = "color-swatch";
    swatch.value = /^#[0-9a-fA-F]{6}$/.test(app.color || "") ? app.color : "#0284c7";
    swatch.title = "Change accent color";
    swatch.onchange = () => updateAppColor(idx, swatch.value);

    const meta = document.createElement("div");
    meta.className = "app-meta";
    meta.innerHTML = '<strong>' + escapeHtml(app.name) + '</strong><div class="small">' + escapeHtml(app.pkg) + '</div>';

    const actions = document.createElement("div");
    actions.className = "app-actions";

    const up = document.createElement("button");
    up.className = "btn-xs";
    up.textContent = "↑";
    up.title = "Move up";
    up.disabled = idx === 0;
    up.onclick = () => moveAppShortcut(idx, -1);

    const down = document.createElement("button");
    down.className = "btn-xs";
    down.textContent = "↓";
    down.title = "Move down";
    down.disabled = idx === apps.length - 1;
    down.onclick = () => moveAppShortcut(idx, 1);

    const del = document.createElement("button");
    del.className = "btn-xs power-off";
    del.textContent = "✕";
    del.title = "Remove app";
    del.onclick = () => removeAppShortcut(idx);

    actions.appendChild(up);
    actions.appendChild(down);
    actions.appendChild(del);

    row.appendChild(swatch);
    row.appendChild(meta);
    row.appendChild(actions);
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
  const pickedColor = document.getElementById("newAppColor")?.value || "";
  if (!name || !pkg) {
    showToast("Enter app name & package", true);
    return;
  }
  const palette = ["#0284c7", "#7c3aed", "#dc2626", "#16a34a", "#d97706", "#db2777"];
  const color = /^#[0-9a-fA-F]{6}$/.test(pickedColor)
    ? pickedColor
    : palette[(STATE.config.apps.length) % palette.length];
  const nextApps = [...(STATE.config.apps || []), { id: pkg, name, pkg, color }];
  await saveConfig({ apps: nextApps });
  document.getElementById("newAppName").value = "";
  document.getElementById("newAppPkg").value = "";
  const colorEl = document.getElementById("newAppColor");
  if (colorEl) colorEl.value = palette[(nextApps.length) % palette.length];
}

async function moveAppShortcut(idx, delta) {
  const apps = [...(STATE.config.apps || [])];
  const target = idx + delta;
  if (target < 0 || target >= apps.length) return;
  const tmp = apps[idx];
  apps[idx] = apps[target];
  apps[target] = tmp;
  await saveConfig({ apps });
}

async function updateAppColor(idx, color) {
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) return;
  const apps = (STATE.config.apps || []).map((a, i) => (i === idx ? { ...a, color } : a));
  await saveConfig({ apps });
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
  clearTimeout(STATE.wsReconnectTimer);
  STATE.wsReconnectTimer = null;
  clearTimeout(STATE.wsPingTimer);
  STATE.wsPingTimer = null;
  if (STATE.ws) {
    const old = STATE.ws;
    STATE.ws = null;
    try { old.close(); } catch {}
  }
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(proto + "//" + location.host + "/api/live");
  STATE.ws = ws;
  ws.onmessage = (ev) => {
    if (STATE.ws !== ws) return;
    if (ev.data === "pong") {
      clearTimeout(STATE.wsPingTimer);
      STATE.wsPingTimer = null;
      return;
    }
    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === "state") applyState(msg.state);
      else if (msg.type === "status") {
        STATE.onnConnected = Boolean(msg.onnConnected);
        renderAll();
      } else if (msg.type === "heartbeat") {
        const wasLgReady = Boolean(STATE.heartbeat?.lgRegistered);
        STATE.lastStateAt = Date.now();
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
      } else if (msg.type === "sleepTimer") {
        STATE.sleepTimerEndsAt = msg.sleepTimerEndsAt || null;
        renderSleepTimer();
      }
    } catch {}
  };
  ws.onclose = () => {
    if (STATE.ws !== ws) return;
    STATE.ws = null;
    clearTimeout(STATE.wsPingTimer);
    STATE.wsPingTimer = null;
    if (STATE.authenticated && !document.hidden) {
      clearTimeout(STATE.wsReconnectTimer);
      STATE.wsReconnectTimer = setTimeout(connectLiveWs, 2500);
    }
  };
}

function handleAppResume(forceWs = false) {
  if (!STATE.authenticated) return;
  const now = Date.now();
  if (!forceWs && now - STATE.lastResumeAt < 600) return;
  STATE.lastResumeAt = now;

  const hiddenForMs = STATE.lastHiddenAt ? (now - STATE.lastHiddenAt) : 0;
  STATE.lastHiddenAt = 0;

  // Always pull fresh state so Power button & status pills reflect live TV state immediately
  refreshAll(true);

  const ws = STATE.ws;
  if (forceWs || !ws || ws.readyState !== WebSocket.OPEN || hiddenForMs >= 4000) {
    connectLiveWs();
    return;
  }

  // Probe existing socket with lightweight ping (Durable Object auto-responds "pong")
  clearTimeout(STATE.wsPingTimer);
  try {
    ws.send("ping");
    STATE.wsPingTimer = setTimeout(() => {
      STATE.wsPingTimer = null;
      if (STATE.authenticated && !document.hidden) connectLiveWs();
    }, 1500);
  } catch {
    connectLiveWs();
  }
}

function bindResumeHandlers() {
  if (STATE.resumeBound) return;
  STATE.resumeBound = true;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      STATE.lastHiddenAt = Date.now();
    } else {
      handleAppResume(false);
    }
  });
  window.addEventListener("pageshow", (e) => {
    handleAppResume(Boolean(e.persisted));
  });
  window.addEventListener("focus", () => {
    if (!document.hidden) handleAppResume(false);
  });
  window.addEventListener("online", () => {
    handleAppResume(true);
  });
}

let jfLoadedOnce = false;
let jfBusy = false;

function openJellyfinModal() {
  haptic();
  document.getElementById("jellyfinModal").classList.remove("hidden");
  loadJellyfinHome(!jfLoadedOnce);
}

function closeJellyfinModal() {
  document.getElementById("jellyfinModal").classList.add("hidden");
}

function renderJfItems(containerId, blockId, items) {
  const block = document.getElementById(blockId);
  const list = document.getElementById(containerId);
  list.textContent = "";
  if (!Array.isArray(items) || items.length === 0) {
    block.classList.add("hidden");
    return;
  }
  block.classList.remove("hidden");
  for (const item of items) {
    const btn = document.createElement("button");
    btn.className = "jf-item";
    const meta = document.createElement("div");
    meta.className = "jf-item-meta";
    const title = document.createElement("div");
    title.className = "jf-item-title";
    title.textContent = item.type === "Episode" && item.seriesName
      ? item.seriesName
      : (item.name || "Untitled");
    const sub = document.createElement("div");
    sub.className = "jf-item-sub";
    const bits = [];
    if (item.type === "Episode") {
      if (typeof item.seasonNumber === "number" && typeof item.episodeNumber === "number") {
        bits.push("S" + item.seasonNumber + "E" + item.episodeNumber);
      }
      if (item.name) bits.push(item.name);
    } else if (item.subtitle) {
      bits.push(item.subtitle);
    }
    if (typeof item.progressPct === "number" && item.progressPct > 0) {
      bits.push(item.progressPct + "%");
    }
    sub.textContent = bits.join(" · ") || item.type || "";

    meta.appendChild(title);
    meta.appendChild(sub);

    const pill = document.createElement("span");
    pill.className = "jf-play-pill";
    pill.textContent = item.progressPct ? "▶ Resume" : "▶ Play";

    btn.appendChild(meta);
    btn.appendChild(pill);
    btn.onclick = () => playJellyfinOnTv({ itemId: item.id }, title.textContent);
    list.appendChild(btn);
  }
}

async function loadJellyfinHome(force = false) {
  const statusEl = document.getElementById("jfStatusText");
  if (!force && jfLoadedOnce) return;
  statusEl.textContent = "Loading your Jellyfin library…";
  try {
    const r = await api("/api/jellyfin/home");
    if (!r.ok) {
      statusEl.textContent = r.error || "Could not reach Jellyfin.";
      return;
    }
    jfLoadedOnce = true;
    if (!r.configured) {
      statusEl.textContent = "Set JELLYFIN_URL and JELLYFIN_API_KEY secrets in Cloudflare Workers to enable Jellyfin Quick Play.";
      renderJfItems("jfResumeList", "jfResumeBlock", []);
      renderJfItems("jfNextUpList", "jfNextUpBlock", []);
      return;
    }
    const sessText = r.activeSession
      ? "TV session ready (" + r.activeSession.deviceName + ")"
      : "Will wake TV & open Jellyfin automatically";
    statusEl.textContent = sessText;
    renderJfItems("jfResumeList", "jfResumeBlock", r.resume || []);
    renderJfItems("jfNextUpList", "jfNextUpBlock", r.nextUp || []);
  } catch (err) {
    statusEl.textContent = err.message || String(err);
  }
}

async function searchJellyfinUi(ev) {
  if (ev) ev.preventDefault();
  const input = document.getElementById("jfSearchInput");
  const q = (input.value || "").trim();
  const statusEl = document.getElementById("jfStatusText");
  if (!q) {
    document.getElementById("jfSearchBlock").classList.add("hidden");
    return;
  }
  haptic();
  statusEl.textContent = 'Searching Jellyfin for "' + q + '"…';
  try {
    const r = await api("/api/jellyfin/search?q=" + encodeURIComponent(q));
    if (!r.ok) {
      statusEl.textContent = r.error || "Search failed";
      return;
    }
    const items = r.items || [];
    renderJfItems("jfSearchList", "jfSearchBlock", items);
    statusEl.textContent = items.length > 0
      ? "Found " + items.length + " match" + (items.length === 1 ? "" : "es") + " — tap any title to play on TV."
      : 'No matches for "' + q + '".';
  } catch (err) {
    statusEl.textContent = err.message || String(err);
  }
}

async function playJellyfinOnTv(payload, label) {
  if (jfBusy) return;
  jfBusy = true;
  haptic();
  const statusEl = document.getElementById("jfStatusText");
  const niceLabel = label || payload.query || "Jellyfin";
  statusEl.textContent = "Starting " + niceLabel + " on Living Room TV…";
  showToast("Starting " + niceLabel + "…");
  try {
    const r = await api("/api/jellyfin/play", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    if (!r.ok) {
      const msg = r.error || "Failed to start Jellyfin playback";
      statusEl.textContent = msg;
      showToast(msg, true);
      return;
    }
    const playingName = r.item?.subtitle || r.item?.name || niceLabel;
    statusEl.textContent = "Playing: " + playingName;
    showToast("Playing " + playingName);
    closeJellyfinModal();
  } catch (err) {
    const msg = err.message || String(err);
    statusEl.textContent = msg;
    showToast(msg, true);
  } finally {
    jfBusy = false;
  }
}

function bootRemote() {
  let savedNav = "dpad";
  try { savedNav = localStorage.getItem("tvf_nav_mode") || "dpad"; } catch {}
  setNavMode(savedNav);
  initTouchpad();
  initHoldRepeat();
  bindResumeHandlers();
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
