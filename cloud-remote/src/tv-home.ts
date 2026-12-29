/**
 * Cloud-served, offline-cached 10-foot TV Home Screen for the Onn 4K Plus.
 *
 * Edit this file from any cloud Antigravity session and push to `main`:
 * GitHub Actions deploys to Cloudflare Workers, and the Onn automatically
 * downloads, caches locally for offline use, and hot-reloads the new TV UI
 * — zero APK rebuilds, zero ADB, zero MacBook required!
 */

/** Update this timestamp whenever deploying a new TV Home UI (version hash updates automatically). */
export const TV_HOME_UPDATED = "Dec 28, 4:02 PM";

function computeVersionHash(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return "v-" + (h >>> 0).toString(16).padStart(8, "0");
}

const RAW_TV_HOME_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
  <title>TV Freedom</title>
  <style>
    :root {
      --bg1: #060a13;
      --bg2: #0f172a;
      --bg3: #111c33;
      --text: #f8fafc;
      --muted: #94a3b8;
      --focus: #38bdf8;
      --card-border: rgba(148, 163, 184, 0.22);
      --pill-bg: #111a2c;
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
      background: linear-gradient(135deg, var(--bg1) 0%, var(--bg2) 52%, var(--bg3) 100%);
    }
    .screen {
      width: 100%;
      height: 100%;
      padding: 36px 56px 32px;
      display: flex;
      flex-direction: column;
    }

    /* Header */
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 28px;
    }
    .brand-group {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .brand {
      font-size: 30px;
      font-weight: 800;
      letter-spacing: -0.02em;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 5px 13px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 700;
      background: rgba(30, 41, 59, 0.85);
      border: 1px solid rgba(148, 163, 184, 0.28);
      color: #cbd5e1;
    }
    .pill .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #94a3b8;
    }
    .pill.ok {
      background: rgba(19, 42, 34, 0.9);
      border-color: #166534;
      color: #86efac;
    }
    .pill.ok .dot { background: #22c55e; }
    .ver-pill {
      display: inline-flex;
      align-items: center;
      padding: 5px 12px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      font-family: ui-monospace, "SFMono-Regular", Menlo, monospace;
      background: rgba(15, 23, 42, 0.7);
      border: 1px solid rgba(148, 163, 184, 0.2);
      color: #94a3b8;
    }
    .clock {
      font-size: 28px;
      font-weight: 300;
      color: #cbd5e1;
      letter-spacing: 0.02em;
    }

    /* Sections */
    .section-label {
      font-size: 13px;
      font-weight: 700;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--muted);
      margin: 4px 0 14px 4px;
    }
    .row-scroll {
      display: flex;
      align-items: center;
      gap: 24px;
      padding: 16px 18px 28px;
      margin: -8px -12px 0;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .row-scroll::-webkit-scrollbar { display: none; }

    /* App Cards */
    .app-card {
      flex: 0 0 256px;
      height: 162px;
      border-radius: 20px;
      border: 2px solid var(--card-border);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
      padding: 14px 16px;
      outline: none;
      cursor: pointer;
      transition: transform 0.13s ease, border-color 0.13s ease, box-shadow 0.13s ease;
    }
    .app-card.focused {
      transform: scale(1.07);
      border: 3px solid var(--focus);
      box-shadow: 0 14px 36px rgba(56, 189, 248, 0.28);
    }
    .app-banner {
      width: 192px;
      height: 88px;
      border-radius: 13px;
      object-fit: cover;
      background: rgba(2, 6, 23, 0.35);
    }
    .app-icon {
      width: 66px;
      height: 66px;
      border-radius: 16px;
      object-fit: contain;
    }
    .app-name {
      font-size: 18px;
      font-weight: 700;
      line-height: 1.3;
      color: var(--text);
      max-width: 100%;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* HDMI Input Cards */
    .input-card {
      flex: 0 0 auto;
      min-width: 300px;
      height: 94px;
      border-radius: 18px;
      background: rgba(19, 29, 49, 0.92);
      border: 2px solid rgba(40, 57, 86, 0.95);
      display: flex;
      align-items: center;
      gap: 16px;
      padding: 16px 24px;
      outline: none;
      cursor: pointer;
      transition: transform 0.13s ease, border-color 0.13s ease, box-shadow 0.13s ease, background 0.13s ease;
    }
    .input-card.focused {
      transform: scale(1.06);
      background: #1b2c49;
      border: 3px solid var(--focus);
      box-shadow: 0 12px 30px rgba(56, 189, 248, 0.24);
    }
    .input-glyph {
      font-size: 30px;
      line-height: 1;
    }
    .input-meta {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .input-title {
      font-size: 18px;
      font-weight: 700;
      color: var(--text);
      white-space: nowrap;
    }
    .input-sub {
      font-size: 13px;
      color: var(--muted);
    }

    .spacer { flex: 1; }

    /* Bottom Utility Bar */
    .util-row {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 6px 4px;
    }
    .util-btn {
      padding: 10px 18px;
      border-radius: 13px;
      background: var(--pill-bg);
      border: 1.5px solid #24324b;
      color: #cbd5e1;
      font-size: 14px;
      font-weight: 700;
      outline: none;
      cursor: pointer;
      transition: transform 0.11s ease, border-color 0.11s ease, background 0.11s ease, color 0.11s ease;
    }
    .util-btn.focused {
      transform: scale(1.06);
      background: #1e293b;
      border: 2.5px solid var(--focus);
      color: #ffffff;
    }

    /* Overlay Modal (All Apps / Status) */
    .modal-bg {
      position: fixed;
      inset: 0;
      background: rgba(2, 6, 23, 0.84);
      display: none;
      align-items: center;
      justify-content: center;
      z-index: 50;
    }
    .modal-bg.open { display: flex; }
    .modal-card {
      width: 680px;
      max-height: 82vh;
      background: #0f172a;
      border: 2px solid #334155;
      border-radius: 22px;
      padding: 24px 28px;
      display: flex;
      flex-direction: column;
      gap: 14px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65);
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
      background: #162033;
      border: 2px solid transparent;
      font-size: 16px;
      font-weight: 600;
      color: #e2e8f0;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .modal-item.focused {
      background: #1e3252;
      border-color: var(--focus);
      color: #ffffff;
    }
    .modal-pkg { font-size: 12px; color: var(--muted); font-weight: 400; }
    .modal-pre {
      background: #020617;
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
      gap: 12px;
      justify-content: flex-end;
    }
    .toast {
      position: fixed;
      bottom: 26px;
      right: 52px;
      background: rgba(15, 23, 42, 0.95);
      border: 1.5px solid var(--focus);
      color: #f8fafc;
      padding: 10px 18px;
      border-radius: 999px;
      font-size: 14px;
      font-weight: 600;
      opacity: 0;
      transition: opacity 0.16s ease;
      pointer-events: none;
      z-index: 60;
    }
    .toast.show { opacity: 1; }
  </style>
</head>
<body>
  <div class="screen">
    <div class="header">
      <div class="brand-group">
        <div class="brand">TV Freedom</div>
        <div id="cloudPill" class="pill"><span class="dot"></span>Cloud</div>
        <div id="lgPill" class="pill"><span class="dot"></span>LG TV</div>
        <div id="verPill" class="ver-pill">__TV_HOME_VER__ · __TV_HOME_UPDATED__</div>
      </div>
      <div id="clock" class="clock">--:--</div>
    </div>

    <div class="section-label">Apps</div>
    <div id="appsRow" class="row-scroll"></div>

    <div class="section-label">HDMI Inputs</div>
    <div id="inputsRow" class="row-scroll"></div>

    <div class="spacer"></div>

    <div id="utilRow" class="util-row">
      <div class="util-btn" data-action="refresh">↻ &nbsp;Refresh Inputs</div>
      <div class="util-btn" data-action="all_apps">⊞ &nbsp;All Apps</div>
      <div class="util-btn" data-action="settings">⚙ &nbsp;TV Settings</div>
      <div class="util-btn" data-action="status">ⓘ &nbsp;Status &amp; Setup</div>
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

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2000);
}

function updateClock() {
  const now = new Date();
  const str = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  document.getElementById("clock").textContent = str;
}
updateClock();
setInterval(updateClock, 15000);

function blendDark(hex, ratio) {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex || "")) hex = "#0284c7";
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const br = 16, bg = 24, bb = 40;
  const nr = Math.round(br * (1 - ratio) + r * ratio);
  const ng = Math.round(bg * (1 - ratio) + g * ratio);
  const nb = Math.round(bb * (1 - ratio) + b * ratio);
  return "rgb(" + nr + "," + ng + "," + nb + ")";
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
    const card = document.createElement("div");
    card.className = "app-card";
    card.style.background = blendDark(app.color, 0.24);
    if (app.bannerDataUri) {
      const img = document.createElement("img");
      img.className = "app-banner";
      img.src = app.bannerDataUri;
      card.appendChild(img);
    } else if (app.iconDataUri) {
      const img = document.createElement("img");
      img.className = "app-icon";
      img.src = app.iconDataUri;
      card.appendChild(img);
    }
    const name = document.createElement("div");
    name.className = "app-name";
    name.textContent = app.name;
    card.appendChild(name);
    card._onActivate = () => {
      showToast("Opening " + app.name + "…");
      if (bridge) bridge.launchApp(app.pkg);
    };
    card.onclick = () => card._onActivate();
    appsRowEl.appendChild(card);
    appNodes.push(card);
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
  if (action === "refresh") {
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
  pre.textContent =
    "Cloud: " + (state.cloudConnected ? "Connected" : "Offline") +
    " | LG TV: " + (state.lgReady ? "Ready" : state.lgState) +
    " | Accessibility: " + (state.a11yConnected ? "ON" : "OFF") +
    "\\nHome Override: " + (state.overrideHome ? "ON" : "Paused") +
    " | LG IP: " + (state.lgIp || "(not set)") +
    "\\n\\nRecent Log:\\n" + (state.logs || "(no logs yet)");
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

window.onTvFreedomState = function (next) {
  if (!next || typeof next !== "object") return;
  state = { ...state, ...next };
  renderStatus();
  renderRows(false);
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
    }
  } catch {}
  renderStatus();
  renderRows(false);
}

pullState();
</script>
</body>
</html>`;

export const TV_HOME_VERSION = computeVersionHash(RAW_TV_HOME_HTML + TV_HOME_UPDATED);
export const TV_HOME_HTML = RAW_TV_HOME_HTML
  .replace(/__TV_HOME_VER__/g, TV_HOME_VERSION)
  .replace(/__TV_HOME_UPDATED__/g, TV_HOME_UPDATED);
