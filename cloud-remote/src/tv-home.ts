/**
 * Cloud-served, offline-cached 10-foot TV Home Screen for the Onn 4K Plus.
 *
 * Features:
 *  - High-resolution 2560x1440 Bing UHD + curated scenic landscape photography
 *  - Bulletproof off-DOM preloaded crossfade engine (zero black flash, zero blank glitches)
 *  - Clean geographic photo location only (no "Bing Daily" prefix or photographer clutter)
 *  - Auto-entering Ambient Photo Frame mode (60s idle or Back/Up/button)
 *  - Minimal edge-cached local weather next to the clock & in Ambient mode
 *  - Dynamic brand-colored focus glow (Jellyfin purple, YouTube red, Spotify green, etc.)
 *
 * Edit this file from any cloud Antigravity session and push to `main`:
 * GitHub Actions deploys to Cloudflare Workers, and the Onn automatically
 * downloads, caches locally for offline use, and hot-reloads the new TV UI.
 */

import { CURATED_WALLPAPERS } from "./wallpapers";

/** Update this timestamp whenever deploying a new TV Home UI (version hash updates automatically). */
export const TV_HOME_UPDATED = "Dec 28, 5:53 PM";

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
      --muted: rgba(226, 232, 240, 0.76);
      --focus-ring: rgba(255, 255, 255, 0.96);
      --glow-rgb: 139, 92, 246;
      --glass: rgba(10, 15, 28, 0.52);
      --glass-strong: rgba(15, 23, 42, 0.80);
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

    /* Full-bleed monotonically layered wallpaper stage (zero black flash) */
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
      transform: translate3d(0, 0, 0) scale(1.0);
      will-change: opacity, transform;
      backface-visibility: hidden;
      -webkit-backface-visibility: hidden;
    }
    .bg-img.drift {
      animation: kenBurns 36s linear forwards;
    }
    @keyframes kenBurns {
      from { transform: translate3d(0, 0, 0) scale(1.0); }
      to { transform: translate3d(0, 0, 0) scale(1.045); }
    }

    /* Cinematic gradient scrim: vivid upper photo, crisp lower UI; lightens in Ambient mode */
    .bg-scrim {
      position: fixed;
      inset: 0;
      z-index: 1;
      pointer-events: none;
      background:
        linear-gradient(
          180deg,
          rgba(4, 8, 18, 0.34) 0%,
          rgba(4, 8, 18, 0.02) 24%,
          rgba(4, 8, 18, 0.08) 46%,
          rgba(4, 8, 18, 0.50) 72%,
          rgba(4, 8, 18, 0.80) 100%
        );
      transition: opacity 0.85s ease;
    }
    body.ambient .bg-scrim {
      opacity: 0;
    }

    /* Subtle edge vignette visible only in Ambient Photo Frame mode */
    .ambient-scrim {
      position: fixed;
      inset: 0;
      z-index: 1;
      pointer-events: none;
      opacity: 0;
      background:
        linear-gradient(
          180deg,
          rgba(4, 8, 18, 0.0) 0%,
          rgba(4, 8, 18, 0.0) 64%,
          rgba(4, 8, 18, 0.56) 100%
        );
      transition: opacity 0.85s ease;
    }
    body.ambient .ambient-scrim {
      opacity: 1;
    }

    /* Soft dynamic brand-colored floor glow synced to focused card */
    .brand-aura {
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      height: 44vh;
      z-index: 1;
      pointer-events: none;
      background: radial-gradient(
        ellipse 60% 75% at 32% 100%,
        rgba(var(--glow-rgb), 0.24) 0%,
        rgba(var(--glow-rgb), 0.06) 46%,
        rgba(var(--glow-rgb), 0) 78%
      );
      transition: opacity 0.7s ease;
    }
    body.ambient .brand-aura {
      opacity: 0;
    }

    .screen {
      position: relative;
      z-index: 2;
      width: 100%;
      height: 100%;
      padding: 22px 38px 18px;
      display: flex;
      flex-direction: column;
      transition: opacity 0.75s cubic-bezier(0.22, 1, 0.36, 1), transform 0.75s cubic-bezier(0.22, 1, 0.36, 1);
    }
    body.ambient .screen {
      opacity: 0;
      transform: translate3d(0, 18px, 0);
      pointer-events: none;
    }

    /* Minimal Projectivy-style top bar */
    .topbar {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
    }
    .brand-group {
      display: flex;
      align-items: center;
      gap: 9px;
      padding-top: 4px;
    }
    .brand {
      font-size: 16px;
      font-weight: 700;
      letter-spacing: 0.01em;
      color: rgba(248, 250, 252, 0.90);
      text-shadow: 0 2px 12px rgba(0, 0, 0, 0.78);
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
      background: rgba(8, 13, 24, 0.44);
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
      box-shadow: 0 0 8px rgba(74, 222, 128, 0.72);
    }

    .clock-group {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      line-height: 1.05;
    }
    .clock {
      font-size: 36px;
      font-weight: 300;
      color: rgba(255, 255, 255, 0.95);
      letter-spacing: 0.015em;
      text-shadow: 0 2px 18px rgba(0, 0, 0, 0.68);
    }
    .meta-sub {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-top: 4px;
      font-size: 12px;
      font-weight: 500;
      color: rgba(241, 245, 249, 0.84);
      letter-spacing: 0.02em;
      text-shadow: 0 1px 10px rgba(0, 0, 0, 0.82);
    }
    .weather-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      color: rgba(255, 255, 255, 0.92);
    }
    .weather-chip:empty {
      display: none;
    }
    .weather-sep {
      opacity: 0.45;
    }
    .w-svg {
      width: 15px;
      height: 15px;
      flex: 0 0 auto;
      filter: drop-shadow(0 1px 4px rgba(0, 0, 0, 0.6));
    }

    /* Open upper-canvas breathing room so the high-res landscape shines through */
    .hero-spacer {
      flex: 1 1 auto;
      min-height: 48px;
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
      font-size: 12.5px;
      font-weight: 700;
      letter-spacing: 0.04em;
      color: rgba(248, 250, 252, 0.90);
      text-shadow: 0 2px 10px rgba(0, 0, 0, 0.85);
      margin: 2px 0 3px 4px;
    }
    .sec-svg {
      width: 14px;
      height: 14px;
      opacity: 0.88;
      filter: drop-shadow(0 1px 4px rgba(0, 0, 0, 0.7));
    }

    .row-scroll {
      display: flex;
      align-items: flex-start;
      gap: 18px;
      padding: 12px 16px 12px;
      margin: 0 -14px;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .row-scroll::-webkit-scrollbar { display: none; }

    /* Sleek 16:9 floating app banner cards with dynamic brand focus glow */
    .app-slot {
      flex: 0 0 202px;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 8px;
      outline: none;
      cursor: pointer;
    }
    .app-tile {
      width: 202px;
      height: 114px;
      border-radius: 15px;
      overflow: hidden;
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--glass);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      border: 1.5px solid rgba(255, 255, 255, 0.16);
      box-shadow: 0 10px 26px rgba(0, 0, 0, 0.48);
      transition: transform 0.16s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.16s ease, box-shadow 0.2s ease;
    }
    .app-slot.focused .app-tile {
      transform: scale(1.075);
      border-color: var(--focus-ring);
      box-shadow:
        0 0 0 2px var(--focus-ring),
        0 16px 38px rgba(0, 0, 0, 0.72),
        0 0 30px rgba(var(--glow-rgb), 0.66),
        0 0 64px rgba(var(--glow-rgb), 0.30);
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
      width: 58px;
      height: 58px;
      border-radius: 14px;
      object-fit: contain;
      filter: drop-shadow(0 6px 14px rgba(0, 0, 0, 0.45));
    }
    .app-monogram {
      font-size: 32px;
      font-weight: 800;
      letter-spacing: -0.02em;
      color: rgba(255, 255, 255, 0.92);
      text-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
    }
    .app-name {
      font-size: 14px;
      font-weight: 600;
      color: rgba(248, 250, 252, 0.72);
      padding-left: 4px;
      max-width: 198px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      text-shadow: 0 2px 10px rgba(0, 0, 0, 0.85);
      transition: color 0.15s ease, transform 0.15s ease;
    }
    .app-slot.focused .app-name {
      color: #ffffff;
      transform: translateY(2px);
    }

    /* Frosted Glass HDMI Input Cards */
    .input-card {
      flex: 0 0 auto;
      min-width: 224px;
      height: 64px;
      border-radius: 15px;
      background: var(--glass);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border: 1.5px solid var(--glass-border);
      box-shadow: 0 8px 22px rgba(0, 0, 0, 0.42);
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 18px;
      outline: none;
      cursor: pointer;
      transition: transform 0.16s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.16s ease, box-shadow 0.2s ease, background 0.16s ease;
    }
    .input-card.focused {
      transform: scale(1.06);
      background: var(--glass-strong);
      border-color: var(--focus-ring);
      box-shadow:
        0 0 0 2px var(--focus-ring),
        0 14px 34px rgba(0, 0, 0, 0.64),
        0 0 28px rgba(var(--glow-rgb), 0.56);
    }
    .input-glyph {
      width: 24px;
      height: 24px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: rgba(241, 245, 249, 0.9);
      flex: 0 0 auto;
    }
    .input-meta {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .input-title {
      font-size: 15px;
      font-weight: 700;
      color: var(--text);
      white-space: nowrap;
    }
    .input-sub {
      font-size: 11.5px;
      color: var(--muted);
    }

    /* Bottom utility bar + clean photo location (never clipped) */
    .bottom-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      margin-top: 6px;
      min-width: 0;
    }
    .util-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 4px 2px;
      flex: 0 0 auto;
    }
    .util-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 7px 12px;
      border-radius: 999px;
      background: rgba(8, 13, 24, 0.50);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      border: 1.5px solid rgba(255, 255, 255, 0.15);
      color: rgba(241, 245, 249, 0.88);
      font-size: 12px;
      font-weight: 600;
      outline: none;
      cursor: pointer;
      white-space: nowrap;
      transition: transform 0.14s ease, border-color 0.14s ease, background 0.14s ease, color 0.14s ease, box-shadow 0.18s ease;
    }
    .util-btn svg {
      width: 13px;
      height: 13px;
      opacity: 0.88;
      flex: 0 0 auto;
    }
    .util-btn.focused {
      transform: scale(1.06);
      background: rgba(24, 36, 58, 0.88);
      border-color: var(--focus-ring);
      color: #ffffff;
      box-shadow:
        0 0 0 1.5px var(--focus-ring),
        0 8px 22px rgba(0, 0, 0, 0.52),
        0 0 22px rgba(var(--glow-rgb), 0.50);
    }

    .photo-meta {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 2px;
      min-width: 0;
      flex: 1 1 auto;
      text-align: right;
      text-shadow: 0 1px 10px rgba(0, 0, 0, 0.92);
    }
    .photo-location {
      display: inline-flex;
      align-items: center;
      justify-content: flex-end;
      gap: 5px;
      max-width: 100%;
      font-size: 11.5px;
      font-weight: 500;
      color: rgba(248, 250, 252, 0.88);
      overflow: hidden;
    }
    .photo-location svg {
      width: 12px;
      height: 12px;
      flex: 0 0 auto;
      opacity: 0.82;
    }
    .photo-location-text {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .photo-location.empty {
      visibility: hidden;
    }
    .ver-tag {
      font-size: 10px;
      font-family: ui-monospace, "SFMono-Regular", Menlo, monospace;
      color: rgba(203, 213, 225, 0.72);
      white-space: nowrap;
    }

    /* Ambient Photo Frame HUD (visible only in body.ambient) */
    .ambient-hud {
      position: fixed;
      left: 42px;
      right: 42px;
      bottom: 30px;
      z-index: 4;
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 24px;
      opacity: 0;
      transform: translate3d(0, 10px, 0);
      pointer-events: none;
      transition: opacity 0.85s ease, transform 0.85s ease;
    }
    body.ambient .ambient-hud {
      opacity: 1;
      transform: translate3d(0, 0, 0);
    }
    .ambient-left {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .ambient-clock {
      font-size: 48px;
      font-weight: 200;
      letter-spacing: 0.015em;
      line-height: 1;
      color: rgba(255, 255, 255, 0.95);
      text-shadow: 0 3px 22px rgba(0, 0, 0, 0.72);
    }
    .ambient-meta {
      display: flex;
      align-items: center;
      gap: 9px;
      font-size: 14px;
      font-weight: 500;
      color: rgba(241, 245, 249, 0.88);
      text-shadow: 0 2px 12px rgba(0, 0, 0, 0.85);
    }
    .ambient-right {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      max-width: 44vw;
      font-size: 14px;
      font-weight: 500;
      color: rgba(248, 250, 252, 0.90);
      text-shadow: 0 2px 14px rgba(0, 0, 0, 0.88);
      padding-bottom: 3px;
    }
    .ambient-right svg {
      width: 14px;
      height: 14px;
      flex: 0 0 auto;
      opacity: 0.86;
    }
    .ambient-right.empty {
      visibility: hidden;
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
      width: 660px;
      max-height: 82vh;
      background: rgba(15, 23, 42, 0.94);
      border: 1.5px solid rgba(255, 255, 255, 0.18);
      border-radius: 22px;
      padding: 22px 26px;
      display: flex;
      flex-direction: column;
      gap: 14px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.72);
    }
    .modal-title {
      font-size: 20px;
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
      padding: 11px 15px;
      border-radius: 12px;
      background: rgba(30, 41, 59, 0.75);
      border: 2px solid transparent;
      font-size: 15px;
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
    .modal-pkg { font-size: 11.5px; color: var(--muted); font-weight: 400; }
    .modal-pre {
      background: rgba(2, 6, 23, 0.85);
      border-radius: 12px;
      padding: 13px;
      font-family: ui-monospace, monospace;
      font-size: 11.5px;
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
      bottom: 22px;
      left: 50%;
      transform: translateX(-50%);
      background: rgba(10, 15, 28, 0.92);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      border: 1.5px solid rgba(255, 255, 255, 0.30);
      color: #f8fafc;
      padding: 8px 16px;
      border-radius: 999px;
      font-size: 13px;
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
  <div class="ambient-scrim"></div>
  <div class="brand-aura"></div>

  <div class="screen">
    <div class="topbar">
      <div class="brand-group">
        <div class="brand">TV Freedom</div>
        <div id="cloudPill" class="pill"><span class="dot"></span>Cloud</div>
        <div id="lgPill" class="pill"><span class="dot"></span>LG TV</div>
      </div>
      <div class="clock-group">
        <div id="clock" class="clock">--:--</div>
        <div class="meta-sub">
          <span id="dateLine"></span>
          <span id="weatherWrap" class="weather-chip"></span>
        </div>
      </div>
    </div>

    <div class="hero-spacer"></div>

    <div class="shelf">
      <div class="section-label">
        <svg class="sec-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="15" rx="2"/><polyline points="17 2 12 7 7 2"/></svg>
        TV Apps
      </div>
      <div id="appsRow" class="row-scroll"></div>

      <div class="section-label">
        <svg class="sec-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/></svg>
        HDMI Inputs
      </div>
      <div id="inputsRow" class="row-scroll"></div>

      <div class="bottom-bar">
        <div id="utilRow" class="util-row">
          <div class="util-btn" data-action="ambient">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
            Photo Frame
          </div>
          <div class="util-btn" data-action="next_photo">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/></svg>
            Next
          </div>
          <div class="util-btn" data-action="refresh">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            Inputs
          </div>
          <div class="util-btn" data-action="all_apps">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>
            All Apps
          </div>
          <div class="util-btn" data-action="settings">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
            Settings
          </div>
          <div class="util-btn" data-action="status">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
            Status
          </div>
        </div>
        <div class="photo-meta">
          <div id="photoLocation" class="photo-location empty">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
            <span id="photoLocationText" class="photo-location-text"></span>
          </div>
          <div id="verTag" class="ver-tag">__TV_HOME_VER__ · __TV_HOME_UPDATED__</div>
        </div>
      </div>
    </div>
  </div>

  <!-- Ambient Photo Frame HUD -->
  <div class="ambient-hud">
    <div class="ambient-left">
      <div id="ambientClock" class="ambient-clock">--:--</div>
      <div class="ambient-meta">
        <span id="ambientDate"></span>
        <span id="ambientWeather" class="weather-chip"></span>
      </div>
    </div>
    <div id="ambientLocation" class="ambient-right empty">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
      <span id="ambientLocationText" class="photo-location-text"></span>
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
const WEATHER_URL = "__WEATHER_URL__";
const FALLBACK_WALLPAPERS = __EMBEDDED_CURATED_JSON__;
const SHUFFLE_MS = 35000;
const AMBIENT_IDLE_MS = 60000;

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
let ambientMode = false;
let ambientIdleTimer = null;

/* ==================== Ambient Photo Frame Mode ==================== */
function setAmbientMode(on) {
  if (on && modalOpen) return;
  ambientMode = Boolean(on);
  document.body.classList.toggle("ambient", ambientMode);
  if (ambientMode) {
    clearTimeout(ambientIdleTimer);
    ambientIdleTimer = null;
  } else {
    resetAmbientTimer();
  }
}

function resetAmbientTimer() {
  clearTimeout(ambientIdleTimer);
  if (document.hidden || modalOpen || ambientMode) return;
  ambientIdleTimer = setTimeout(() => {
    if (!document.hidden && !modalOpen) {
      setAmbientMode(true);
    }
  }, AMBIENT_IDLE_MS);
}

/* ==================== Bulletproof Zero-Flash Wallpaper Engine ==================== */
let wallpaperPool = FALLBACK_WALLPAPERS.slice();
let wallpaperDeck = [];
let failedUrls = new Set();
let activeBgSlot = -1;
let zCounter = 10;
let preloadedItem = null;
let preloadedImg = null; // keep reference so WebView memory cache holds decoded image
let preloadingInFlight = false;
let currentPhotoUrl = "";
let currentPhotoMeta = null;
let bingLoadedCount = 0;
let lastPhotoError = "";
let shuffleTimer = null;
let cleanupTimer = null;
let hiddenAt = 0;
let transitionSeq = 0;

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
  const healthy = wallpaperPool.filter((x) => x && x.url && !failedUrls.has(x.url));
  const sourcePool = healthy.length ? healthy : wallpaperPool;
  if (!sourcePool.length) return null;

  while (wallpaperDeck.length > 0) {
    const candidate = wallpaperDeck.shift();
    if (candidate && candidate.url && !failedUrls.has(candidate.url) && candidate.url !== currentPhotoUrl) {
      return candidate;
    }
  }

  wallpaperDeck = shuffleArray(sourcePool);
  if (wallpaperDeck.length > 1 && wallpaperDeck[0].url === currentPhotoUrl) {
    wallpaperDeck.push(wallpaperDeck.shift());
  }
  return wallpaperDeck.shift() || null;
}

function updatePhotoLocation(item) {
  const loc = item && typeof item.location === "string" ? item.location.trim() : "";
  const el = document.getElementById("photoLocation");
  const txt = document.getElementById("photoLocationText");
  const aEl = document.getElementById("ambientLocation");
  const aTxt = document.getElementById("ambientLocationText");
  if (txt) txt.textContent = loc;
  if (el) el.classList.toggle("empty", !loc);
  if (aTxt) aTxt.textContent = loc;
  if (aEl) aEl.classList.toggle("empty", !loc);
}

/**
 * Fetches and decodes a high-res image completely off-DOM before ever touching
 * a visible layer. Rejects broken, tiny, or undecodable images cleanly.
 */
function fetchAndDecodeOffDom(item) {
  return new Promise((resolve, reject) => {
    if (!item || !item.url) {
      reject(new Error("Missing URL"));
      return;
    }
    const img = new Image();
    img.referrerPolicy = "no-referrer";
    img.decoding = "async";

    let settled = false;
    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      img.onload = null;
      img.onerror = null;
      reject(new Error("Timed out loading image"));
    }, 14000);

    const fail = (reason) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      img.onload = null;
      img.onerror = null;
      reject(new Error(reason));
    };

    const succeed = () => {
      if (settled) return;
      if (!img.naturalWidth || img.naturalWidth < 960 || !img.naturalHeight || img.naturalHeight < 500) {
        fail("Image too small (" + img.naturalWidth + "x" + img.naturalHeight + ")");
        return;
      }
      settled = true;
      clearTimeout(timeout);
      img.onload = null;
      img.onerror = null;
      resolve({ item, img });
    };

    img.onload = () => {
      if (typeof img.decode === "function") {
        img.decode().then(succeed, () => fail("Image decode failed"));
      } else {
        succeed();
      }
    };
    img.onerror = () => fail("Network/HTTP error");
    img.src = item.url;
  });
}

async function fetchValidNextPhoto(maxAttempts) {
  for (let i = 0; i < maxAttempts; i++) {
    const candidate = nextPhotoFromDeck();
    if (!candidate) return null;
    try {
      const res = await fetchAndDecodeOffDom(candidate);
      lastPhotoError = "";
      return res;
    } catch (err) {
      failedUrls.add(candidate.url);
      lastPhotoError = (candidate.location || "Photo") + ": " + (err && err.message ? err.message : "load failed");
    }
  }
  return null;
}

async function preloadNextInBackground() {
  if (document.hidden || preloadingInFlight || preloadedItem) return;
  preloadingInFlight = true;
  try {
    const res = await fetchValidNextPhoto(5);
    if (res) {
      preloadedItem = res.item;
      preloadedImg = res.img;
    }
  } finally {
    preloadingInFlight = false;
  }
}

/**
 * Strictly monotonic z-index crossfade:
 *  - Incoming slot always receives zIndex = ++zCounter (strictly on top of outgoing).
 *  - Outgoing stays 100% opaque untouched underneath for the entire fade.
 *  - After incoming finishes fading to opacity: 1, outgoing is hidden with transition:none
 *    while still sitting BELOW incoming. Incoming's zIndex is NEVER lowered.
 */
function crossfadeToItem(item, decodedRef) {
  const mySeq = ++transitionSeq;
  const nextSlot = activeBgSlot === 0 ? 1 : 0;
  const prevSlot = activeBgSlot;
  const incoming = document.getElementById("bg" + nextSlot);
  const outgoing = prevSlot >= 0 && prevSlot !== nextSlot ? document.getElementById("bg" + prevSlot) : null;
  if (!incoming) return;

  // If a rapid manual skip happens mid-crossfade, lock the current front photo at opacity 1
  // before mutating the hidden slot's src so nothing can ever reveal the dark backdrop.
  if (outgoing) {
    outgoing.style.transition = "none";
    outgoing.style.opacity = "1";
  }

  const commitReveal = () => {
    if (mySeq !== transitionSeq) return;
    if (!incoming.naturalWidth || incoming.naturalWidth < 960) return;

    clearTimeout(cleanupTimer);

    // Prepare incoming strictly on top at opacity 0 with zero transition
    incoming.style.transition = "none";
    incoming.style.opacity = "0";
    incoming.classList.remove("drift");
    incoming.style.zIndex = String(++zCounter);

    // Force style flush so opacity:0 + new zIndex commit before fade starts
    void incoming.offsetWidth;

    requestAnimationFrame(() => {
      if (mySeq !== transitionSeq) return;
      incoming.style.transition = "opacity 1.6s ease-in-out";
      incoming.style.opacity = "1";
      incoming.classList.add("drift");

      activeBgSlot = nextSlot;
      currentPhotoUrl = item.url;
      currentPhotoMeta = item;
      updatePhotoLocation(item);

      cleanupTimer = setTimeout(() => {
        if (activeBgSlot !== nextSlot) return;
        if (outgoing) {
          outgoing.style.transition = "none";
          outgoing.style.opacity = "0";
          outgoing.classList.remove("drift");
        }
        // Release off-DOM ref and preload next photo cleanly in background
        decodedRef = null;
        preloadNextInBackground();
      }, 1780);
    });
  };

  // Load into incoming DOM img (instant cache hit from off-DOM Image), decode before reveal
  incoming.onload = () => {
    incoming.onload = null;
    incoming.onerror = null;
    if (mySeq !== transitionSeq) return;
    if (typeof incoming.decode === "function") {
      incoming.decode().then(commitReveal, () => {
        // Keep current outgoing photo safely visible; never blank to navy
        failedUrls.add(item.url);
      });
    } else {
      commitReveal();
    }
  };
  incoming.onerror = () => {
    incoming.onload = null;
    incoming.onerror = null;
    failedUrls.add(item.url);
  };

  if (incoming.src === item.url && incoming.complete && incoming.naturalWidth >= 960) {
    incoming.onload = null;
    incoming.onerror = null;
    commitReveal();
  } else {
    incoming.src = item.url;
  }
}

async function advanceWallpaper(manual) {
  if (manual) restartShuffleTimer();

  if (preloadedItem && preloadedImg) {
    const item = preloadedItem;
    const ref = preloadedImg;
    preloadedItem = null;
    preloadedImg = null;
    crossfadeToItem(item, ref);
    if (manual && item.location) showToast(item.location);
    return;
  }

  if (manual) showToast("Loading next photo…");
  const res = await fetchValidNextPhoto(5);
  if (res) {
    crossfadeToItem(res.item, res.img);
    if (manual && res.item.location) showToast(res.item.location);
  }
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
    } else if (!preloadedItem) {
      preloadNextInBackground();
    }
  } catch {
    // Offline or unreachable — keep current wallpaper and curated fallback seamlessly
  }
}

/* ==================== Minimal Weather ==================== */
let lastWeatherData = null;

function weatherIconSvg(code, isDay) {
  const c = Number(code || 0);
  if (c === 0 || c === 1) {
    if (!isDay) {
      return '<svg class="w-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
    }
    return '<svg class="w-svg" viewBox="0 0 24 24" fill="none" stroke="#fde047" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>';
  }
  if (c === 2) {
    return '<svg class="w-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="M20 12h2"/><path d="m19.07 4.93-1.41 1.41"/><path d="M15.947 12.65a4 4 0 0 0-5.925-4.128"/><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z"/></svg>';
  }
  if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) {
    return '<svg class="w-svg" viewBox="0 0 24 24" fill="none" stroke="#7dd3fc" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 16.2A4.5 4.5 0 0 0 17.5 8h-1.8A7 7 0 1 0 4 14.9"/><line x1="8" y1="19" x2="8" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/><line x1="16" y1="19" x2="16" y2="21"/></svg>';
  }
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) {
    return '<svg class="w-svg" viewBox="0 0 24 24" fill="none" stroke="#e0f2fe" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 17.58A5 5 0 0 0 18 8h-1.26A8 8 0 1 0 4 16.25"/><line x1="8" y1="16" x2="8.01" y2="16"/><line x1="8" y1="20" x2="8.01" y2="20"/><line x1="12" y1="18" x2="12.01" y2="18"/><line x1="12" y1="22" x2="12.01" y2="22"/><line x1="16" y1="16" x2="16.01" y2="16"/><line x1="16" y1="20" x2="16.01" y2="20"/></svg>';
  }
  if (c >= 95) {
    return '<svg class="w-svg" viewBox="0 0 24 24" fill="none" stroke="#fcd34d" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 16.9A5 5 0 0 0 18 7h-1.26a8 8 0 1 0-11.62 9"/><polyline points="13 11 9 17 15 17 11 23"/></svg>';
  }
  return '<svg class="w-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg>';
}

function renderWeather(w) {
  const topEl = document.getElementById("weatherWrap");
  const ambEl = document.getElementById("ambientWeather");
  if (!w || !w.ok || typeof w.temp !== "number") {
    if (topEl) topEl.innerHTML = "";
    if (ambEl) ambEl.innerHTML = "";
    return;
  }
  const icon = weatherIconSvg(w.code, w.isDay);
  const cond = w.condition ? " " + w.condition : "";
  const html = '<span class="weather-sep">·</span>' + icon + '<span>' + w.temp + '°' + cond + '</span>';
  if (topEl) topEl.innerHTML = html;
  if (ambEl) ambEl.innerHTML = html;
}

async function refreshWeather() {
  if (!WEATHER_URL || WEATHER_URL.indexOf("https://") !== 0) return;
  try {
    const resp = await fetch(WEATHER_URL, { cache: "no-store" });
    if (!resp.ok) return;
    const data = await resp.json();
    if (data && data.ok) {
      lastWeatherData = data;
      renderWeather(data);
    }
  } catch {
    // Offline — keep last reading or hide gracefully
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    clearTimeout(ambientIdleTimer);
    if (shuffleTimer) {
      clearInterval(shuffleTimer);
      shuffleTimer = null;
    }
  } else {
    const awayMs = hiddenAt ? Date.now() - hiddenAt : 0;
    hiddenAt = 0;
    setAmbientMode(false);
    if (awayMs >= 8000) {
      advanceWallpaper(false);
    } else if (activeBgSlot >= 0 && !preloadedItem) {
      preloadNextInBackground();
    }
    restartShuffleTimer();
    resetAmbientTimer();
  }
});

/* ==================== Dynamic Brand Focus Glow ==================== */
function hexToRgbTuple(hex) {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex || "")) return "56, 189, 248";
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return r + ", " + g + ", " + b;
}

function appBrandGlowRgb(app) {
  const pkg = String(app?.pkg || "").toLowerCase();
  const name = String(app?.name || "").toLowerCase();
  if (pkg.includes("jellyfin") || name.includes("jellyfin")) return "139, 92, 246";
  if (pkg.includes("youtube") || name.includes("youtube")) return "239, 68, 68";
  if (pkg.includes("spotify") || name.includes("spotify")) return "34, 197, 94";
  if (pkg.includes("netflix") || name.includes("netflix")) return "229, 9, 20";
  if (pkg.includes("plex") || name.includes("plex")) return "245, 158, 11";
  if (pkg.includes("disney") || name.includes("disney")) return "59, 130, 246";
  return hexToRgbTuple(app?.color);
}

function setGlowRgb(rgb) {
  document.documentElement.style.setProperty("--glow-rgb", rgb || "56, 189, 248");
}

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
  const timeStr = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const dateStr = now.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
  document.getElementById("clock").textContent = timeStr;
  document.getElementById("dateLine").textContent = dateStr;
  const ac = document.getElementById("ambientClock");
  const ad = document.getElementById("ambientDate");
  if (ac) ac.textContent = timeStr;
  if (ad) ad.textContent = dateStr;
}
updateClock();
setInterval(updateClock, 15000);

function tintGlass(hex) {
  const rgb = hexToRgbTuple(hex);
  return "linear-gradient(135deg, rgba(" + rgb + ",0.58) 0%, rgba(10,15,28,0.74) 100%)";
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

const GAMEPAD_SVG = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><line x1="6" y1="12" x2="10" y2="12"/><line x1="8" y1="10" x2="8" y2="14"/><line x1="15" y1="13" x2="15.01" y2="13"/><line x1="18" y1="11" x2="18.01" y2="11"/><rect x="2" y="6" width="20" height="12" rx="6"/></svg>';
const HDMI_SVG = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="15" rx="2"/><polyline points="17 2 12 7 7 2"/></svg>';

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
    slot._glowRgb = appBrandGlowRgb(app);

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
    card._glowRgb = "56, 189, 248";
    card.innerHTML = '<div class="input-glyph">' + HDMI_SVG + '</div><div class="input-meta"><div class="input-title">Connect / Refresh LG Inputs</div><div class="input-sub">Tap to pair or sync HDMI devices</div></div>';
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
      card._glowRgb = inp.isGame ? "99, 102, 241" : "56, 189, 248";
      const glyph = document.createElement("div");
      glyph.className = "input-glyph";
      glyph.innerHTML = inp.isGame ? GAMEPAD_SVG : HDMI_SVG;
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
    btn._glowRgb = "56, 189, 248";
    btn._onActivate = () => handleUtility(btn.dataset.action);
    btn.onclick = () => btn._onActivate();
  });

  rows = [appNodes, inputNodes, utilNodes];
  focusRow = Math.min(focusRow, rows.length - 1);
  focusCol = Math.min(focusCol, Math.max(0, rows[focusRow].length - 1));
  applyFocus();
}

function applyFocus() {
  let activeGlow = "56, 189, 248";
  rows.forEach((r, ri) => {
    r.forEach((node, ci) => {
      const isF = !modalOpen && ri === focusRow && ci === focusCol;
      node.classList.toggle("focused", isF);
      if (isF) {
        if (node._glowRgb) activeGlow = node._glowRgb;
        node.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
      }
    });
  });
  setGlowRgb(activeGlow);
}

function handleUtility(action) {
  if (action === "ambient") {
    setAmbientMode(true);
  } else if (action === "next_photo") {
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
  clearTimeout(ambientIdleTimer);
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
  clearTimeout(ambientIdleTimer);
  document.getElementById("modalTitle").textContent = "TV Freedom Status (" + "__TV_HOME_VER__" + " · __TV_HOME_UPDATED__)";
  const body = document.getElementById("modalBody");
  body.innerHTML = "";
  const pre = document.createElement("pre");
  pre.className = "modal-pre";
  const wpInfo = currentPhotoMeta
    ? ((currentPhotoMeta.location || "Photo") + " (" + wallpaperPool.length + " photos, " + bingLoadedCount + " live)")
    : ("Loading (" + wallpaperPool.length + " photos)");
  const nextInfo = preloadedItem ? ("Ready: " + (preloadedItem.location || "Photo")) : "Preloading…";
  const weatherInfo = lastWeatherData && lastWeatherData.ok
    ? (lastWeatherData.temp + "°" + lastWeatherData.unit + " " + lastWeatherData.condition + (lastWeatherData.city ? " (" + lastWeatherData.city + ")" : ""))
    : "Unavailable";
  pre.textContent =
    "Cloud: " + (state.cloudConnected ? "Connected" : "Offline") +
    " | LG TV: " + (state.lgReady ? "Ready" : state.lgState) +
    " | Accessibility: " + (state.a11yConnected ? "ON" : "OFF") +
    "\\nHome Override: " + (state.overrideHome ? "ON" : "Paused") +
    " | LG IP: " + (state.lgIp || "(not set)") +
    "\\nWeather: " + weatherInfo +
    "\\nPhoto: " + wpInfo +
    "\\nNext Photo: " + nextInfo + (lastPhotoError ? (" | Last skip: " + lastPhotoError) : "") +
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
  resetAmbientTimer();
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

  // First keypress in Ambient Photo Frame mode wakes the UI cleanly without launching anything
  if (ambientMode) {
    setAmbientMode(false);
    return;
  }

  resetAmbientTimer();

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

  if (k === "Backspace" || k === "Escape") {
    setAmbientMode(true);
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
      applyFocus();
    } else {
      // Pressing Up from the top Apps row gently enters Ambient Photo Frame mode
      setAmbientMode(true);
    }
  } else if (k === "Enter" || k === " ") {
    const node = rows[focusRow] && rows[focusRow][focusCol];
    if (node && node._onActivate) node._onActivate();
  }
});

let lastCloudConnected = false;
let lastWeatherFetchAt = 0;
let selfReloadRequested = false;
window.onTvFreedomState = function (next) {
  if (!next || typeof next !== "object") return;
  const wasConnected = lastCloudConnected;
  state = { ...state, ...next };
  lastCloudConnected = Boolean(state.cloudConnected);
  if (
    bridge &&
    !selfReloadRequested &&
    typeof state.tvHomeVersion === "string" &&
    state.tvHomeVersion &&
    state.tvHomeVersion !== "__TV_HOME_VER__"
  ) {
    selfReloadRequested = true;
    bridge.reconnectAll();
    return;
  }
  renderStatus();
  renderRows(false);
  if (lastCloudConnected && (!wasConnected || !currentPhotoUrl || bingLoadedCount === 0)) {
    refreshWallpaperFeed();
    if (!currentPhotoUrl) advanceWallpaper(false);
  }
  if (lastCloudConnected && Date.now() - lastWeatherFetchAt > 15000) {
    lastWeatherFetchAt = Date.now();
    refreshWeather();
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
resetAmbientTimer();
refreshWallpaperFeed();
refreshWeather();
lastWeatherFetchAt = Date.now();
setInterval(refreshWallpaperFeed, 6 * 60 * 60 * 1000);
setInterval(refreshWeather, 20 * 60 * 1000);
</script>
</body>
</html>`;

export const TV_HOME_VERSION = computeVersionHash(RAW_TV_HOME_HTML + EMBEDDED_CURATED_JSON + TV_HOME_UPDATED);

export function renderTvHomeHtml(workerOrigin: string): string {
  const safeOrigin = workerOrigin.replace(/\/+$/, "");
  const feedUrl = safeOrigin ? `${safeOrigin}/wallpapers.json` : "";
  const weatherUrl = safeOrigin ? `${safeOrigin}/weather.json` : "";
  return RAW_TV_HOME_HTML
    .replace(/__TV_HOME_VER__/g, () => TV_HOME_VERSION)
    .replace(/__TV_HOME_UPDATED__/g, () => TV_HOME_UPDATED)
    .replace(/__WALLPAPER_FEED_URL__/g, () => feedUrl)
    .replace(/__WEATHER_URL__/g, () => weatherUrl)
    .replace(/__EMBEDDED_CURATED_JSON__/g, () => EMBEDDED_CURATED_JSON);
}
