/**
 * Cloud-served, offline-cached 10-foot TV Home Screen for the Onn 4K Plus.
 *
 * Projectivy-inspired floating glass layout with shuffling 16:9 Bing Daily
 * + curated Chromecast/Unsplash landscape photography (30s crossfade cycle).
 *
 * Edit this file from any cloud Antigravity session and push to `main`:
 * GitHub Actions deploys to Cloudflare Workers, and the Onn automatically
 * downloads, caches locally for offline use, and hot-reloads the new TV UI
 * — zero APK rebuilds, zero ADB, zero MacBook required!
 */

import { CURATED_WALLPAPERS } from "./wallpapers";

/** Update this timestamp whenever deploying a new TV Home UI (version hash updates automatically). */
export const TV_HOME_UPDATED = "Dec 28, 4:34 PM";

function computeVersionHash(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return "v-" + (h >>> 0).toString(16).padStart(8, "0");
}

const EMBEDDED_CURATED_JSON = JSON.stringify(CURATED_WALLPAPERS).replace(/</g, "\\u003c");

const RAW_TV_HOME_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
  <title>TV Freedom</title>
  <style>
    :root {
      --text: #f8fafc;
      --muted: rgba(226, 232, 240, 0.72);
      --focus-ring: rgba(255, 255, 255, 0.96);
      --focus-glow: rgba(56, 189, 248, 0.34);
      --glass: rgba(10, 15, 28, 0.54);
      --glass-strong: rgba(15, 23, 42, 0.78);
      --glass-border: rgba(255, 255, 255, 0.16);
    }
    * { box-sizing: border-box; user-select: none; -webkit-user-select: none; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100vw;
      height: 100vh;
      overflow: hidden;
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Roboto", "Segoe UI", system-ui, sans-serif;
      background: linear-gradient(135deg, #060a13 0%, #0f172a 52%, #111c33 100%);
    }

    /* Full-bleed preloaded double-buffered wallpaper stage */
    .bg-stage {
      position: fixed;
      inset: 0;
      z-index: 0;
      overflow: hidden;
      background: linear-gradient(135deg, #060a13 0%, #0f172a 52%, #111c33 100%);
    }
    .bg-img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      opacity: 0;
      z-index: 1;
      transform: scale(1.0);
      transition: opacity 1.5s ease-in-out;
      will-change: opacity, transform;
    }
    .bg-img.visible {
      opacity: 1;
    }
    .bg-img.front {
      z-index: 2;
    }
    .bg-img.drift {
      animation: kenBurns 34s linear forwards;
    }
    @keyframes kenBurns {
      from { transform: scale(1.0); }
      to { transform: scale(1.055); }
    }

    /* Cinematic gradient scrim: keeps upper landscape vivid, lower UI crisp */
    .bg-scrim {
      position: fixed;
      inset: 0;
      z-index: 1;
      pointer-events: none;
      background:
        linear-gradient(
          180deg,
          rgba(4, 8, 18, 0.34) 0%,
          rgba(4, 8, 18, 0.02) 22%,
          rgba(4, 8, 18, 0.06) 44%,
          rgba(4, 8, 18, 0.48) 70%,
          rgba(4, 8, 18, 0.80) 100%
        );
    }

    .screen {
      position: relative;
      z-index: 2;
      width: 100%;
      height: 100%;
      padding: 26px 48px 22px;
      display: flex;
      flex-direction: column;
    }

    /* Minimal Projectivy-style top bar */
    .topbar {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
    }
    .brand-group {
      display: flex;
      align-items: center;
      gap: 10px;
      padding-top: 4px;
    }
    .brand {
      font-size: 17px;
      font-weight: 700;
      letter-spacing: 0.01em;
      color: rgba(248, 250, 252, 0.88);
      text-shadow: 0 2px 10px rgba(0, 0, 0, 0.72);
      margin-right: 4px;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.02em;
      background: rgba(8, 13, 24, 0.42);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border: 1px solid rgba(255, 255, 255, 0.14);
      color: rgba(226, 232, 240, 0.85);
    }
    .pill .dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #94a3b8;
    }
    .pill.ok {
      border-color: rgba(74, 222, 128, 0.35);
      color: #dcfce7;
    }
    .pill.ok .dot {
      background: #4ade80;
      box-shadow: 0 0 8px rgba(74, 222, 128, 0.7);
    }

    .clock-group {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      line-height: 1.05;
    }
    .clock {
      font-size: 38px;
      font-weight: 300;
      color: rgba(255, 255, 255, 0.94);
      letter-spacing: 0.015em;
      text-shadow: 0 2px 18px rgba(0, 0, 0, 0.65);
    }
    .date-line {
      font-size: 12px;
      font-weight: 500;
      color: rgba(241, 245, 249, 0.76);
      letter-spacing: 0.04em;
      margin-top: 3px;
      text-shadow: 0 1px 10px rgba(0, 0, 0, 0.75);
    }

    /* Open upper-canvas breathing room so the photo shines through */
    .hero-spacer {
      flex: 1 1 auto;
      min-height: 44px;
    }

    /* Lower floating shelf */
    .shelf {
      display: flex;
      flex-direction: column;
    }
    .section-label {
      display: flex;
      align-items: center;
      gap: 7px;
      font-size: 13px;
      font-weight: 700;
      letter-spacing: 0.04em;
      color: rgba(248, 250, 252, 0.9);
      text-shadow: 0 2px 10px rgba(0, 0, 0, 0.8);
      margin: 2px 0 4px 4px;
    }
    .section-glyph {
      opacity: 0.85;
      font-size: 14px;
    }

    .row-scroll {
      display: flex;
      align-items: flex-start;
      gap: 20px;
      padding: 14px 18px 16px;
      margin: 0 -14px;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .row-scroll::-webkit-scrollbar { display: none; }

    /* Projectivy-style 16:9 floating app banner cards */
    .app-slot {
      flex: 0 0 232px;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 9px;
      outline: none;
      cursor: pointer;
    }
    .app-tile {
      width: 232px;
      height: 130px;
      border-radius: 16px;
      overflow: hidden;
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--glass);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      border: 1.5px solid rgba(255, 255, 255, 0.16);
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.48);
      transition: transform 0.14s ease, border-color 0.14s ease, box-shadow 0.14s ease;
    }
    .app-slot.focused .app-tile {
      transform: scale(1.08);
      border-color: var(--focus-ring);
      box-shadow:
        0 0 0 2.5px var(--focus-ring),
        0 18px 42px rgba(0, 0, 0, 0.72),
        0 0 28px var(--focus-glow);
    }
    .app-banner {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .app-icon-wrap {
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .app-icon {
      width: 66px;
      height: 66px;
      border-radius: 16px;
      object-fit: contain;
      filter: drop-shadow(0 6px 14px rgba(0, 0, 0, 0.45));
    }
    .app-monogram {
      font-size: 36px;
      font-weight: 800;
      letter-spacing: -0.02em;
      color: rgba(255, 255, 255, 0.92);
      text-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
    }
    .app-name {
      font-size: 15px;
      font-weight: 600;
      color: rgba(248, 250, 252, 0.74);
      padding-left: 4px;
      max-width: 228px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      text-shadow: 0 2px 10px rgba(0, 0, 0, 0.85);
      transition: color 0.14s ease, transform 0.14s ease;
    }
    .app-slot.focused .app-name {
      color: #ffffff;
      transform: translateY(2px);
    }

    /* Frosted Glass HDMI Input Cards */
    .input-card {
      flex: 0 0 auto;
      min-width: 248px;
      height: 74px;
      border-radius: 16px;
      background: var(--glass);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border: 1.5px solid var(--glass-border);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 12px 20px;
      outline: none;
      cursor: pointer;
      transition: transform 0.14s ease, border-color 0.14s ease, box-shadow 0.14s ease, background 0.14s ease;
    }
    .input-card.focused {
      transform: scale(1.06);
      background: var(--glass-strong);
      border-color: var(--focus-ring);
      box-shadow:
        0 0 0 2px var(--focus-ring),
        0 14px 34px rgba(0, 0, 0, 0.62),
        0 0 22px var(--focus-glow);
    }
    .input-glyph {
      font-size: 26px;
      line-height: 1;
    }
    .input-meta {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .input-title {
      font-size: 16px;
      font-weight: 700;
      color: var(--text);
      white-space: nowrap;
    }
    .input-sub {
      font-size: 12px;
      color: var(--muted);
    }

    /* Bottom utility bar + subtle wallpaper credit */
    .bottom-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      margin-top: 6px;
    }
    .util-row {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 4px 2px;
    }
    .util-btn {
      padding: 8px 14px;
      border-radius: 999px;
      background: rgba(8, 13, 24, 0.5);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      border: 1.5px solid rgba(255, 255, 255, 0.15);
      color: rgba(241, 245, 249, 0.88);
      font-size: 13px;
      font-weight: 600;
      outline: none;
      cursor: pointer;
      white-space: nowrap;
      transition: transform 0.12s ease, border-color 0.12s ease, background 0.12s ease, color 0.12s ease, box-shadow 0.12s ease;
    }
    .util-btn.focused {
      transform: scale(1.06);
      background: rgba(24, 36, 58, 0.86);
      border-color: var(--focus-ring);
      color: #ffffff;
      box-shadow: 0 0 0 1.5px var(--focus-ring), 0 8px 22px rgba(0, 0, 0, 0.5);
    }

    .photo-meta {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 2px;
      text-align: right;
      max-width: 340px;
      opacity: 0.78;
      text-shadow: 0 1px 8px rgba(0, 0, 0, 0.9);
    }
    .photo-caption {
      font-size: 12px;
      font-weight: 500;
      color: rgba(248, 250, 252, 0.88);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 340px;
    }
    .ver-tag {
      font-size: 10px;
      font-family: ui-monospace, "SFMono-Regular", Menlo, monospace;
      color: rgba(203, 213, 225, 0.65);
    }

    /* Overlay Modal (All Apps / Status) */
    .modal-bg {
      position: fixed;
      inset: 0;
      background: rgba(2, 6, 23, 0.78);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      display: none;
      align-items: center;
      justify-content: center;
      z-index: 50;
    }
    .modal-bg.open { display: flex; }
    .modal-card {
      width: 680px;
      max-height: 82vh;
      background: rgba(15, 23, 42, 0.94);
      border: 1.5px solid rgba(255, 255, 255, 0.18);
      border-radius: 22px;
      padding: 24px 28px;
      display: flex;
      flex-direction: column;
      gap: 14px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.72);
    }
    .modal-title {
      font-size: 22px;
      font-weight: 800;
      margin: 0;
    }
    .modal-list {
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 8px;
      max-height: 54vh;
      padding: 4px;
    }
    .modal-item {
      padding: 12px 16px;
      border-radius: 12px;
      background: rgba(30, 41, 59, 0.75);
      border: 2px solid transparent;
      font-size: 16px;
      font-weight: 600;
      color: #e2e8f0;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .modal-item.focused {
      background: rgba(30, 58, 95, 0.92);
      border-color: var(--focus-ring);
      color: #ffffff;
    }
    .modal-pkg { font-size: 12px; color: var(--muted); font-weight: 400; }
    .modal-pre {
      background: rgba(2, 6, 23, 0.85);
      border-radius: 12px;
      padding: 14px;
      font-family: ui-monospace, monospace;
      font-size: 12px;
      color: #cbd5e1;
      overflow-y: auto;
      max-height: 44vh;
      white-space: pre-wrap;
      margin: 0;
    }
    .modal-actions {
      display: flex;
      gap: 10px;
      justify-content: flex-end;
    }
    .toast {
      position: fixed;
      bottom: 24px;
      left: 50%;
      transform: translateX(-50%);
      background: rgba(10, 15, 28, 0.9);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      border: 1.5px solid rgba(255, 255, 255, 0.3);
      color: #f8fafc;
      padding: 9px 18px;
      border-radius: 999px;
      font-size: 14px;
      font-weight: 600;
      opacity: 0;
      transition: opacity 0.16s ease;
      pointer-events: none;
      z-index: 60;
      box-shadow: 0 12px 30px rgba(0, 0, 0, 0.55);
    }
    .toast.show { opacity: 1; }
  </style>
</head>
<body>
  <div id="bgStage" class="bg-stage">
    <img id="bg0" class="bg-img" alt="" decoding="async" referrerpolicy="no-referrer" />
    <img id="bg1" class="bg-img" alt="" decoding="async" referrerpolicy="no-referrer" />
  </div>
  <div class="bg-scrim"></div>

  <div class="screen">
    <div class="topbar">
      <div class="brand-group">
        <div class="brand">TV Freedom</div>
        <div id="cloudPill" class="pill"><span class="dot"></span>Cloud</div>
        <div id="lgPill" class="pill"><span class="dot"></span>LG TV</div>
      </div>
      <div class="clock-group">
        <div id="clock" class="clock">--:--</div>
        <div id="dateLine" class="date-line"></div>
      </div>
    </div>

    <div class="hero-spacer"></div>

    <div class="shelf">
      <div class="section-label"><span class="section-glyph">📺</span>TV Apps</div>
      <div id="appsRow" class="row-scroll"></div>

      <div class="section-label"><span class="section-glyph">🔌</span>HDMI Inputs</div>
      <div id="inputsRow" class="row-scroll"></div>

      <div class="bottom-bar">
        <div id="utilRow" class="util-row">
          <div class="util-btn" data-action="next_photo">🖼 &nbsp;Next Photo</div>
          <div class="util-btn" data-action="refresh">↻ &nbsp;Refresh Inputs</div>
          <div class="util-btn" data-action="all_apps">⊞ &nbsp;All Apps</div>
          <div class="util-btn" data-action="settings">⚙ &nbsp;Settings</div>
          <div class="util-btn" data-action="status">ⓘ &nbsp;Status</div>
        </div>
        <div class="photo-meta">
          <div id="photoCaption" class="photo-caption"></div>
          <div id="verTag" class="ver-tag">__TV_HOME_VER__ · __TV_HOME_UPDATED__</div>
        </div>
      </div>
    </div>
  </div>

  <!-- All Apps / Status Modal -->
  <div id="modalBg" class="modal-bg">
    <div class="modal-card">
      <h2 id="modalTitle" class="modal-title"></h2>
      <div id="modalBody"></div>
      <div id="modalActions" class="modal-actions"></div>
    </div>
  </div>

  <div id="toast" class="toast"></div>

<script>
const bridge = window.TvFreedom || null;
const WALLPAPER_FEED_URL = "__WALLPAPER_FEED_URL__";
const FALLBACK_WALLPAPERS = __EMBEDDED_CURATED_JSON__;
const SHUFFLE_MS = 30000;

let state = {
  cloudConnected: false,
  lgReady: false,
  lgState: "disconnected",
  a11yConnected: false,
  overrideHome: true,
  lgIp: "",
  apps: [
    { name: "Jellyfin", pkg: "org.jellyfin.androidtv", color: "#7c3aed" },
    { name: "YouTube", pkg: "com.google.android.youtube.tv", color: "#dc2626" },
    { name: "Spotify", pkg: "com.spotify.tv.android", color: "#16a34a" },
  ],
  inputs: [],
  inputLabels: {},
  onnInputId: "",
  logs: "",
};

let rows = [[], [], []];
let focusRow = 0;
let focusCol = 0;
let modalOpen = false;
let modalItems = [];
let modalIdx = 0;
let toastTimer = null;
let lastGridKey = "";

/* ==================== Preloaded Zero-Delay Wallpaper Engine ==================== */
let wallpaperPool = FALLBACK_WALLPAPERS.slice();
let wallpaperDeck = [];
let activeBgSlot = -1;
let preloadedSlot = -1;
let preloadedItem = null;
let currentPhotoUrl = "";
let currentPhotoMeta = null;
let bingLoadedCount = 0;
let lastPhotoError = "";
let shuffleTimer = null;
let fadeFinishTimer = null;
let hiddenAt = 0;
let loadSeq = 0;

function shuffleArray(list) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function nextPhotoFromDeck() {
  if (!wallpaperPool.length) return null;
  if (!wallpaperDeck.length) {
    wallpaperDeck = shuffleArray(wallpaperPool);
    if (wallpaperDeck.length > 1 && wallpaperDeck[0].url === currentPhotoUrl) {
      wallpaperDeck.push(wallpaperDeck.shift());
    }
  }
  return wallpaperDeck.shift();
}

function updatePhotoCaption(item) {
  const el = document.getElementById("photoCaption");
  if (!el) return;
  if (!item) {
    el.textContent = "";
    return;
  }
  const parts = [];
  if (item.source === "Bing Daily") parts.push("Bing Daily");
  if (item.title) parts.push(item.title);
  if (item.credit && item.credit !== "Bing Daily" && item.credit !== "Unsplash") {
    parts.push(item.credit);
  }
  el.textContent = parts.join(" · ");
}

function getHiddenSlot() {
  return activeBgSlot === 0 ? 1 : 0;
}

function loadIntoSlot(slot, item, retriesLeft, mySeq, onReady) {
  const el = document.getElementById("bg" + slot);
  if (!el || !item || !item.url) return;

  el.onload = null;
  el.onerror = null;
  el.classList.remove("visible", "front", "drift");

  el.onload = () => {
    if (mySeq !== loadSeq) return;
    el.onload = null;
    el.onerror = null;
    lastPhotoError = "";
    const done = () => {
      if (mySeq !== loadSeq) return;
      onReady(slot, item);
    };
    if (typeof el.decode === "function") {
      el.decode().then(done, done);
    } else {
      done();
    }
  };

  el.onerror = () => {
    if (mySeq !== loadSeq) return;
    el.onload = null;
    el.onerror = null;
    lastPhotoError = "Failed: " + (item.title || item.url);
    if (retriesLeft > 0) {
      const fallback = nextPhotoFromDeck();
      if (fallback) {
        loadIntoSlot(slot, fallback, retriesLeft - 1, mySeq, onReady);
      }
    }
  };

  // Load directly on the real DOM <img> so WebView LOAD_NO_CACHE never downloads twice
  el.src = item.url;
}

function preloadNextInBackground() {
  if (document.hidden || activeBgSlot === -1) return;
  const hidden = getHiddenSlot();
  if (preloadedSlot === hidden && preloadedItem) return;
  const next = nextPhotoFromDeck();
  if (!next) return;
  const mySeq = ++loadSeq;
  preloadedSlot = -1;
  preloadedItem = null;
  loadIntoSlot(hidden, next, 4, mySeq, (readySlot, readyItem) => {
    preloadedSlot = readySlot;
    preloadedItem = readyItem;
  });
}

function revealSlot(slot, item) {
  const incoming = document.getElementById("bg" + slot);
  if (!incoming) return;
  const prevSlot = activeBgSlot;
  const outgoing = prevSlot >= 0 && prevSlot !== slot ? document.getElementById("bg" + prevSlot) : null;

  clearTimeout(fadeFinishTimer);
  if (preloadedSlot === slot) {
    preloadedSlot = -1;
    preloadedItem = null;
  }

  // Place incoming cleanly on top while outgoing stays 100% opaque underneath (zero dark gap!)
  if (outgoing) outgoing.classList.remove("front");
  incoming.classList.remove("drift", "visible");
  incoming.classList.add("front");
  void incoming.offsetWidth;
  incoming.classList.add("visible", "drift");

  activeBgSlot = slot;
  currentPhotoUrl = item.url;
  currentPhotoMeta = item;
  updatePhotoCaption(item);

  fadeFinishTimer = setTimeout(() => {
    incoming.classList.remove("front");
    if (outgoing) {
      outgoing.classList.remove("visible", "drift", "front");
    }
    preloadNextInBackground();
  }, 1650);
}

function advanceWallpaper(manual) {
  if (manual) {
    restartShuffleTimer();
  }
  // Instant 0ms crossfade when next photo is already preloaded in the hidden DOM layer!
  if (preloadedSlot !== -1 && preloadedItem && preloadedSlot !== activeBgSlot) {
    const slot = preloadedSlot;
    const item = preloadedItem;
    revealSlot(slot, item);
    if (manual) showToast(item.title || "Next photo");
    return;
  }

  // Initial load or rapid manual skip: load directly into hidden slot while current stays visible
  const item = nextPhotoFromDeck();
  if (!item) return;
  const targetSlot = getHiddenSlot();
  const mySeq = ++loadSeq;
  preloadedSlot = -1;
  preloadedItem = null;
  if (manual) showToast("Loading next photo…");
  loadIntoSlot(targetSlot, item, 4, mySeq, (readySlot, readyItem) => {
    revealSlot(readySlot, readyItem);
  });
}

function restartShuffleTimer() {
  if (shuffleTimer) clearInterval(shuffleTimer);
  if (document.hidden) {
    shuffleTimer = null;
    return;
  }
  shuffleTimer = setInterval(() => {
    if (!document.hidden) advanceWallpaper(false);
  }, SHUFFLE_MS);
}

async function refreshWallpaperFeed() {
  if (!WALLPAPER_FEED_URL || WALLPAPER_FEED_URL.indexOf("https://") !== 0) return;
  try {
    const resp = await fetch(WALLPAPER_FEED_URL, { cache: "no-store" });
    if (!resp.ok) return;
    const data = await resp.json();
    if (!data || !Array.isArray(data.items) || data.items.length === 0) return;

    const valid = data.items.filter((x) => x && typeof x.url === "string" && x.url.indexOf("https://") === 0);
    if (!valid.length) return;

    wallpaperPool = valid;
    bingLoadedCount = typeof data.bingCount === "number" ? data.bingCount : 0;
    wallpaperDeck = shuffleArray(wallpaperPool);

    if (activeBgSlot === -1) {
      advanceWallpaper(false);
    } else if (preloadedSlot === -1) {
      preloadNextInBackground();
    }
  } catch {
    // Offline or unreachable — keep curated gallery or dark gradient seamlessly
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    if (shuffleTimer) {
      clearInterval(shuffleTimer);
      shuffleTimer = null;
    }
  } else {
    const awayMs = hiddenAt ? Date.now() - hiddenAt : 0;
    hiddenAt = 0;
    if (awayMs >= 8000) {
      advanceWallpaper(false);
    } else if (activeBgSlot >= 0 && preloadedSlot === -1) {
      preloadNextInBackground();
    }
    restartShuffleTimer();
  }
});

/* ==================== UI Helpers ==================== */
function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2000);
}

function updateClock() {
  const now = new Date();
  document.getElementById("clock").textContent = now.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
  document.getElementById("dateLine").textContent = now.toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}
updateClock();
setInterval(updateClock, 15000);

function tintGlass(hex) {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex || "")) hex = "#0284c7";
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return "linear-gradient(135deg, rgba(" + r + "," + g + "," + b + ",0.58) 0%, rgba(10,15,28,0.74) 100%)";
}

function renderStatus() {
  const cPill = document.getElementById("cloudPill");
  cPill.className = "pill" + (state.cloudConnected ? " ok" : "");
  cPill.innerHTML = '<span class="dot"></span>' + (state.cloudConnected ? "Cloud" : "Offline");

  const lPill = document.getElementById("lgPill");
  lPill.className = "pill" + (state.lgReady ? " ok" : "");
  lPill.innerHTML = '<span class="dot"></span>' + (state.lgReady ? "LG TV" : "LG Standby");
}

function getVisibleInputs() {
  const onnId = (state.onnInputId || "").toUpperCase();
  const labels = state.inputLabels || {};
  return (state.inputs || [])
    .filter((d) => d && d.id && d.id.toUpperCase() !== onnId)
    .map((d) => {
      const label = labels[d.id] || d.label || d.id;
      const port = d.port ? "HDMI " + d.port : d.id.replace("_", " ");
      const low = label.toLowerCase();
      const isGame = /switch|xbox|play|game|console/.test(low);
      return { id: d.id, label, port, isGame };
    });
}

function renderRows(force) {
  const visInputs = getVisibleInputs();
  const gridKey = JSON.stringify({ apps: state.apps, visInputs });
  if (!force && gridKey === lastGridKey) return;
  lastGridKey = gridKey;

  const appsRowEl = document.getElementById("appsRow");
  appsRowEl.innerHTML = "";
  const appNodes = [];
  (state.apps || []).forEach((app) => {
    const slot = document.createElement("div");
    slot.className = "app-slot";

    const tile = document.createElement("div");
    tile.className = "app-tile";
    if (app.bannerDataUri) {
      const img = document.createElement("img");
      img.className = "app-banner";
      img.src = app.bannerDataUri;
      tile.appendChild(img);
    } else if (app.iconDataUri) {
      const wrap = document.createElement("div");
      wrap.className = "app-icon-wrap";
      wrap.style.background = tintGlass(app.color);
      const img = document.createElement("img");
      img.className = "app-icon";
      img.src = app.iconDataUri;
      wrap.appendChild(img);
      tile.appendChild(wrap);
    } else {
      const wrap = document.createElement("div");
      wrap.className = "app-icon-wrap";
      wrap.style.background = tintGlass(app.color);
      const mono = document.createElement("div");
      mono.className = "app-monogram";
      mono.textContent = (app.name || "?").slice(0, 1).toUpperCase();
      wrap.appendChild(mono);
      tile.appendChild(wrap);
    }

    const name = document.createElement("div");
    name.className = "app-name";
    name.textContent = app.name;

    slot.appendChild(tile);
    slot.appendChild(name);
    slot._onActivate = () => {
      showToast("Opening " + app.name + "…");
      if (bridge) bridge.launchApp(app.pkg);
    };
    slot.onclick = () => slot._onActivate();
    appsRowEl.appendChild(slot);
    appNodes.push(slot);
  });

  const inputsRowEl = document.getElementById("inputsRow");
  inputsRowEl.innerHTML = "";
  const inputNodes = [];
  if (visInputs.length === 0) {
    const card = document.createElement("div");
    card.className = "input-card";
    card.innerHTML = '<div class="input-glyph">📺</div><div class="input-meta"><div class="input-title">Connect / Refresh LG Inputs</div><div class="input-sub">Tap to pair or sync HDMI devices</div></div>';
    card._onActivate = () => {
      showToast("Syncing LG HDMI inputs…");
      if (bridge) bridge.refreshInputs();
    };
    card.onclick = () => card._onActivate();
    inputsRowEl.appendChild(card);
    inputNodes.push(card);
  } else {
    visInputs.forEach((inp) => {
      const card = document.createElement("div");
      card.className = "input-card";
      const glyph = document.createElement("div");
      glyph.className = "input-glyph";
      glyph.textContent = inp.isGame ? "🎮" : "📺";
      const meta = document.createElement("div");
      meta.className = "input-meta";
      const title = document.createElement("div");
      title.className = "input-title";
      title.textContent = inp.label;
      const sub = document.createElement("div");
      sub.className = "input-sub";
      sub.textContent = inp.port;
      meta.appendChild(title);
      meta.appendChild(sub);
      card.appendChild(glyph);
      card.appendChild(meta);
      card._onActivate = () => {
        showToast("Switching to " + inp.label + "…");
        if (bridge) bridge.switchInput(inp.id);
      };
      card.onclick = () => card._onActivate();
      inputsRowEl.appendChild(card);
      inputNodes.push(card);
    });
  }

  const utilNodes = Array.from(document.querySelectorAll("#utilRow .util-btn"));
  utilNodes.forEach((btn) => {
    btn._onActivate = () => handleUtility(btn.dataset.action);
    btn.onclick = () => btn._onActivate();
  });

  rows = [appNodes, inputNodes, utilNodes];
  focusRow = Math.min(focusRow, rows.length - 1);
  focusCol = Math.min(focusCol, Math.max(0, rows[focusRow].length - 1));
  applyFocus();
}

function applyFocus() {
  rows.forEach((r, ri) => {
    r.forEach((node, ci) => {
      const isF = !modalOpen && ri === focusRow && ci === focusCol;
      node.classList.toggle("focused", isF);
      if (isF) {
        node.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
      }
    });
  });
}

function handleUtility(action) {
  if (action === "next_photo") {
    advanceWallpaper(true);
  } else if (action === "refresh") {
    showToast("Refreshing LG inputs…");
    if (bridge) bridge.refreshInputs();
  } else if (action === "all_apps") {
    openAllAppsModal();
  } else if (action === "settings") {
    if (bridge) bridge.openSystemSettings();
  } else if (action === "status") {
    openStatusModal();
  }
}

function openAllAppsModal() {
  let installed = [];
  try {
    if (bridge) installed = JSON.parse(bridge.getInstalledAppsJson() || "[]");
  } catch {}
  document.getElementById("modalTitle").textContent = "All Installed Apps";
  const body = document.getElementById("modalBody");
  body.innerHTML = "";
  const list = document.createElement("div");
  list.className = "modal-list";
  modalItems = [];
  installed.forEach((a) => {
    const item = document.createElement("div");
    item.className = "modal-item";
    item.innerHTML = '<span></span><span class="modal-pkg"></span>';
    item.children[0].textContent = a.name;
    item.children[1].textContent = a.pkg;
    item._onActivate = () => {
      closeModal();
      showToast("Opening " + a.name + "…");
      if (bridge) bridge.launchApp(a.pkg);
    };
    item.onclick = () => item._onActivate();
    list.appendChild(item);
    modalItems.push(item);
  });
  body.appendChild(list);

  const actions = document.getElementById("modalActions");
  actions.innerHTML = "";
  const closeBtn = makeModalBtn("Close", closeModal);
  actions.appendChild(closeBtn);
  modalItems.push(closeBtn);

  modalOpen = true;
  modalIdx = 0;
  document.getElementById("modalBg").classList.add("open");
  applyModalFocus();
}

function openStatusModal() {
  document.getElementById("modalTitle").textContent = "TV Freedom Status (" + "__TV_HOME_VER__" + ")";
  const body = document.getElementById("modalBody");
  body.innerHTML = "";
  const pre = document.createElement("pre");
  pre.className = "modal-pre";
  const wpInfo = currentPhotoMeta
    ? (currentPhotoMeta.source + " — " + currentPhotoMeta.title + " (" + wallpaperPool.length + " photos, " + bingLoadedCount + " Bing Daily)")
    : ("Loading (" + wallpaperPool.length + " photos)");
  const nextInfo = preloadedItem ? ("Ready: " + preloadedItem.title) : "Preloading…";
  pre.textContent =
    "Cloud: " + (state.cloudConnected ? "Connected" : "Offline") +
    " | LG TV: " + (state.lgReady ? "Ready" : state.lgState) +
    " | Accessibility: " + (state.a11yConnected ? "ON" : "OFF") +
    "\\nHome Override: " + (state.overrideHome ? "ON" : "Paused") +
    " | LG IP: " + (state.lgIp || "(not set)") +
    "\\nWallpaper: " + wpInfo +
    "\\nNext Photo: " + nextInfo + (lastPhotoError ? (" | " + lastPhotoError) : "") +
    "\\n\\nRecent Log (newest at bottom):\\n" + (state.logs || "(no logs yet)");
  body.appendChild(pre);

  const actions = document.getElementById("modalActions");
  actions.innerHTML = "";
  modalItems = [];

  const toggleBtn = makeModalBtn(state.overrideHome ? "Pause Home Override" : "Enable Home Override", () => {
    if (bridge) bridge.toggleHomeOverride();
    closeModal();
    pullState();
    showToast("Toggled Home Override");
  });
  const reconBtn = makeModalBtn("Reconnect & Refresh UI", () => {
    if (bridge) bridge.reconnectAll();
    closeModal();
    showToast("Reconnecting & checking for UI updates…");
  });
  const closeBtn = makeModalBtn("Close", closeModal);
  [toggleBtn, reconBtn, closeBtn].forEach((b) => {
    actions.appendChild(b);
    modalItems.push(b);
  });

  modalOpen = true;
  modalIdx = 2;
  document.getElementById("modalBg").classList.add("open");
  requestAnimationFrame(() => { pre.scrollTop = pre.scrollHeight; });
  applyModalFocus();
}

function makeModalBtn(label, fn) {
  const b = document.createElement("div");
  b.className = "util-btn";
  b.textContent = label;
  b._onActivate = fn;
  b.onclick = fn;
  return b;
}

function closeModal() {
  modalOpen = false;
  modalItems = [];
  document.getElementById("modalBg").classList.remove("open");
  applyFocus();
}

function applyModalFocus() {
  modalItems.forEach((el, i) => {
    const isF = i === modalIdx;
    el.classList.toggle("focused", isF);
    if (isF) el.scrollIntoView({ block: "nearest" });
  });
}

window.addEventListener("keydown", (e) => {
  const k = e.key;
  if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter", " ", "Backspace", "Escape"].includes(k)) {
    return;
  }
  e.preventDefault();
  if (modalOpen) {
    if (k === "Backspace" || k === "Escape") {
      closeModal();
    } else if (k === "ArrowDown" || k === "ArrowRight") {
      modalIdx = (modalIdx + 1) % Math.max(1, modalItems.length);
      applyModalFocus();
    } else if (k === "ArrowUp" || k === "ArrowLeft") {
      modalIdx = (modalIdx - 1 + modalItems.length) % Math.max(1, modalItems.length);
      applyModalFocus();
    } else if (k === "Enter" || k === " ") {
      if (modalItems[modalIdx] && modalItems[modalIdx]._onActivate) {
        modalItems[modalIdx]._onActivate();
      }
    }
    return;
  }

  if (k === "ArrowRight") {
    const len = rows[focusRow].length;
    if (len > 0) focusCol = Math.min(len - 1, focusCol + 1);
    applyFocus();
  } else if (k === "ArrowLeft") {
    focusCol = Math.max(0, focusCol - 1);
    applyFocus();
  } else if (k === "ArrowDown") {
    if (focusRow < rows.length - 1) {
      focusRow += 1;
      focusCol = Math.min(focusCol, Math.max(0, rows[focusRow].length - 1));
    }
    applyFocus();
  } else if (k === "ArrowUp") {
    if (focusRow > 0) {
      focusRow -= 1;
      focusCol = Math.min(focusCol, Math.max(0, rows[focusRow].length - 1));
    }
    applyFocus();
  } else if (k === "Enter" || k === " ") {
    const node = rows[focusRow] && rows[focusRow][focusCol];
    if (node && node._onActivate) node._onActivate();
  }
});

let lastCloudConnected = false;
window.onTvFreedomState = function (next) {
  if (!next || typeof next !== "object") return;
  const wasConnected = lastCloudConnected;
  state = { ...state, ...next };
  lastCloudConnected = Boolean(state.cloudConnected);
  renderStatus();
  renderRows(false);
  if (lastCloudConnected && (!wasConnected || !currentPhotoUrl || bingLoadedCount === 0)) {
    refreshWallpaperFeed();
    if (!currentPhotoUrl) advanceWallpaper(false);
  }
};

function pullState() {
  if (!bridge) {
    renderStatus();
    renderRows(true);
    return;
  }
  try {
    const raw = bridge.getStateJson();
    if (raw) {
      state = { ...state, ...JSON.parse(raw) };
      lastCloudConnected = Boolean(state.cloudConnected);
    }
  } catch {}
  renderStatus();
  renderRows(false);
}

pullState();
advanceWallpaper(false);
restartShuffleTimer();
refreshWallpaperFeed();
setInterval(refreshWallpaperFeed, 6 * 60 * 60 * 1000);
</script>
</body>
</html>`;

export const TV_HOME_VERSION = computeVersionHash(RAW_TV_HOME_HTML + EMBEDDED_CURATED_JSON + TV_HOME_UPDATED);

export function renderTvHomeHtml(workerOrigin: string): string {
  const safeOrigin = workerOrigin.replace(/\/+$/, "");
  const feedUrl = safeOrigin ? `${safeOrigin}/wallpapers.json` : "";
  return RAW_TV_HOME_HTML
    .replace(/__TV_HOME_VER__/g, () => TV_HOME_VERSION)
    .replace(/__TV_HOME_UPDATED__/g, () => TV_HOME_UPDATED)
    .replace(/__WALLPAPER_FEED_URL__/g, () => feedUrl)
    .replace(/__EMBEDDED_CURATED_JSON__/g, () => EMBEDDED_CURATED_JSON);
}
