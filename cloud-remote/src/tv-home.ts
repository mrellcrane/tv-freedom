/**
 * Cloud-served, offline-cached 10-foot TV Home Screen for the Onn 4K Plus.
 *
 * Adaptive Dual-Layout Engine:
 *  - Normal Display Modes (Landscapes, Museum Gallery, Live Earth, Living Weather):
 *      Full-bleed 65" background behind floating top clock/weather/radar & lower glass app shelf.
 *  - My Google Photos Mode (`mode === "photos"`):
 *      Asymmetric Split-Canvas Layout — Left Glass Dock (~30%) for clock, weather, apps, HDMI inputs,
 *      live flight radar & controls, paired with a 100% unobstructed Right Photo Showcase (~70%)
 *      with real EXIF GPS location & capture date cleanly stamped on the photo.
 *  - Ambient Photo Frame Mode (all modes):
 *      Smoothly hides controls (or slides Left Dock away & expands Showcase edge-to-edge) for pure 65" art/photos.
 */

import { LIVE_EARTH_VIEWS, MOOD_LANDSCAPES, MUSEUM_ARTWORKS } from "./backdrops";
import { CURATED_WALLPAPERS } from "./wallpapers";

/** Update this timestamp whenever deploying a new TV Home UI (version hash updates automatically). */
export const TV_HOME_UPDATED = "Dec 29, 4:10 PM";

function computeVersionHash(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return "v-" + (h >>> 0).toString(16).padStart(8, "0");
}

function safeJsonEmbed(obj: unknown): string {
  return JSON.stringify(obj).replace(/</g, "\\u003c");
}

const EMBEDDED_CURATED_JSON = safeJsonEmbed(CURATED_WALLPAPERS);
const EMBEDDED_MUSEUM_JSON = safeJsonEmbed(MUSEUM_ARTWORKS);
const EMBEDDED_EARTH_JSON = safeJsonEmbed(LIVE_EARTH_VIEWS);
const EMBEDDED_MOOD_JSON = safeJsonEmbed(MOOD_LANDSCAPES);

const RAW_TV_HOME_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
  <title>TV Freedom</title>
  <style>
    :root {
      --text: #f8fafc;
      --muted: rgba(203, 213, 225, 0.78);
      --focus-ring: rgba(255, 255, 255, 0.96);
      --glow-rgb: 139, 92, 246;
      --glass: rgba(10, 15, 28, 0.56);
      --glass-strong: rgba(14, 22, 40, 0.84);
      --glass-border: rgba(255, 255, 255, 0.16);
      --dock-bg: rgba(9, 14, 26, 0.74);
      --card-bg: rgba(17, 25, 44, 0.62);
      --card-focus: rgba(24, 36, 62, 0.92);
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
      background: #060a13;
      transition: background 0.6s ease;
    }

    body.mode-museum { background: #14110e; }
    body.mode-earth { background: #000000; }

    /* Soft deeply blurred ambient color wash (shown behind Split View in My Photos mode) */
    .ambient-wash {
      position: fixed;
      inset: -8%;
      width: 116%;
      height: 116%;
      z-index: 0;
      object-fit: cover;
      filter: blur(44px) brightness(0.30) saturate(1.32);
      opacity: 0;
      transition: opacity 1.2s ease;
      pointer-events: none;
    }
    body.layout-split .ambient-wash.ready {
      opacity: 1;
    }
    body.ambient .ambient-wash {
      opacity: 0 !important;
    }

    /* ==================== SHARED SHOWCASE STAGE ==================== */
    /* Default (Landscapes, Museum, Live Earth, Living Sky): Full-Bleed 65" edge-to-edge */
    .showcase {
      position: fixed;
      inset: 0;
      z-index: 1;
      border-radius: 0;
      overflow: hidden;
      background: linear-gradient(135deg, #090f1d 0%, #10192e 100%);
      border: 0 solid rgba(255, 255, 255, 0.14);
      box-shadow: none;
      transition:
        left 0.68s cubic-bezier(0.22, 1, 0.36, 1),
        top 0.68s cubic-bezier(0.22, 1, 0.36, 1),
        right 0.68s cubic-bezier(0.22, 1, 0.36, 1),
        bottom 0.68s cubic-bezier(0.22, 1, 0.36, 1),
        border-radius 0.68s ease,
        border-width 0.68s ease,
        border-color 0.68s ease,
        box-shadow 0.68s ease;
    }
    /* Split View (ONLY in My Google Photos mode when not in full-screen Ambient Frame) */
    body.layout-split:not(.ambient) .showcase {
      top: 16px;
      right: 18px;
      bottom: 16px;
      left: 306px;
      border-radius: 20px;
      border-width: 1.5px;
      box-shadow: 0 20px 56px rgba(0, 0, 0, 0.62);
    }

    /* Museum Gallery Mat framing (Full-Bleed mode) */
    body.mode-museum .showcase {
      top: 14px;
      right: 20px;
      bottom: 14px;
      left: 20px;
      border: 12px solid #ece6da;
      border-radius: 3px;
      background: #171410;
      box-shadow:
        0 18px 54px rgba(0, 0, 0, 0.80),
        0 0 0 1.5px rgba(20, 17, 13, 0.9);
    }
    body.mode-museum.ambient .showcase {
      top: 22px;
      right: 34px;
      bottom: 22px;
      left: 34px;
      border-width: 15px;
    }
    body.mode-earth .showcase {
      background: #000000;
    }

    .space-stars {
      position: absolute;
      inset: 0;
      z-index: 0;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.8s ease;
      background-image:
        radial-gradient(1px 1px at 8% 14%, rgba(255,255,255,0.65), transparent),
        radial-gradient(1.2px 1.2px at 22% 38%, rgba(255,255,255,0.45), transparent),
        radial-gradient(1px 1px at 14% 72%, rgba(255,255,255,0.55), transparent),
        radial-gradient(1.5px 1.5px at 84% 18%, rgba(210,235,255,0.7), transparent),
        radial-gradient(1px 1px at 91% 46%, rgba(255,255,255,0.5), transparent),
        radial-gradient(1.2px 1.2px at 78% 76%, rgba(255,255,255,0.45), transparent),
        radial-gradient(1px 1px at 34% 12%, rgba(255,255,255,0.4), transparent),
        radial-gradient(1px 1px at 66% 10%, rgba(255,255,255,0.5), transparent),
        radial-gradient(1.3px 1.3px at 95% 82%, rgba(200,225,255,0.55), transparent),
        radial-gradient(1px 1px at 5% 48%, rgba(255,255,255,0.4), transparent);
    }
    body.mode-earth .space-stars { opacity: 1; }

    .bg-stage {
      position: absolute;
      inset: 0;
      z-index: 1;
      overflow: hidden;
    }
    .museum-bezel {
      position: absolute;
      inset: 0;
      z-index: 999999;
      pointer-events: none;
      opacity: 0;
      box-shadow: inset 0 0 24px rgba(0, 0, 0, 0.44), inset 0 2px 6px rgba(0, 0, 0, 0.35);
      transition: opacity 0.6s ease;
    }
    body.mode-museum .museum-bezel { opacity: 1; }

    .bg-slot {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      opacity: 0;
      z-index: 1;
      overflow: hidden;
      will-change: opacity;
      backface-visibility: hidden;
      -webkit-backface-visibility: hidden;
    }
    .bg-blur {
      position: absolute;
      inset: -6%;
      width: 112%;
      height: 112%;
      object-fit: cover;
      filter: blur(28px) brightness(0.42) saturate(1.24);
      transform: translate3d(0, 0, 0) scale(1.06);
      display: none;
    }
    .bg-slot.is-portrait .bg-blur { display: block; }
    .bg-img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: center center;
      transform: translate3d(0, 0, 0) scale(1.0);
      will-change: transform;
      backface-visibility: hidden;
      -webkit-backface-visibility: hidden;
    }
    .bg-slot.is-portrait .bg-img {
      object-fit: contain;
      padding: 10px 0;
      filter: drop-shadow(0 16px 42px rgba(0, 0, 0, 0.72));
    }
    .bg-vid {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: center center;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.45s ease;
      transform: translate3d(0, 0, 0);
      backface-visibility: hidden;
      -webkit-backface-visibility: hidden;
    }
    .bg-vid.ready {
      opacity: 1;
    }
    .bg-slot.is-portrait .bg-vid {
      object-fit: contain;
      padding: 10px 0;
      filter: drop-shadow(0 16px 42px rgba(0, 0, 0, 0.72));
    }
    .bg-img.fit-contain {
      object-fit: contain;
      padding: 18px;
    }
    .bg-img.drift {
      animation: kenBurns 44s ease-in-out infinite alternate;
    }
    @keyframes kenBurns {
      from { transform: translate3d(0, 0, 0) scale(1.0); }
      to   { transform: translate3d(-0.8%, -0.6%, 0) scale(1.055); }
    }

    #weatherCanvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      z-index: 2;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.8s ease;
    }
    body.mode-living #weatherCanvas { opacity: 1; }

    /* Soft readability scrim inside Showcase */
    .showcase-scrim {
      position: absolute;
      inset: 0;
      z-index: 3;
      pointer-events: none;
      background:
        linear-gradient(180deg, rgba(4, 8, 18, 0.42) 0%, rgba(4, 8, 18, 0.0) 24%),
        linear-gradient(0deg, rgba(4, 8, 18, 0.80) 0%, rgba(4, 8, 18, 0.44) 30%, rgba(4, 8, 18, 0.0) 58%);
      transition: opacity 0.7s ease, background 0.6s ease;
    }
    body.layout-split .showcase-scrim {
      background: linear-gradient(0deg, rgba(4, 8, 18, 0.66) 0%, rgba(4, 8, 18, 0.22) 18%, rgba(4, 8, 18, 0) 36%);
    }
    body.ambient .showcase-scrim {
      background: linear-gradient(0deg, rgba(4, 8, 18, 0.64) 0%, rgba(4, 8, 18, 0.16) 24%, rgba(4, 8, 18, 0) 44%);
    }
    body.mode-earth:not(.ambient) .showcase-scrim {
      background: linear-gradient(0deg, rgba(0, 0, 0, 0.72) 0%, rgba(0, 0, 0, 0.22) 28%, rgba(0, 0, 0, 0) 54%);
    }

    /* Subtle dynamic brand focus aura */
    .brand-aura {
      position: fixed;
      inset: 0;
      z-index: 2;
      pointer-events: none;
      background: radial-gradient(
        ellipse 62% 44% at 38% 88%,
        rgba(var(--glow-rgb), 0.20) 0%,
        rgba(var(--glow-rgb), 0.06) 44%,
        rgba(var(--glow-rgb), 0) 76%
      );
      transition: opacity 0.65s ease;
    }
    body.layout-split .brand-aura {
      background: radial-gradient(
        ellipse 42% 56% at 14% 40%,
        rgba(var(--glow-rgb), 0.22) 0%,
        rgba(var(--glow-rgb), 0.05) 48%,
        rgba(var(--glow-rgb), 0) 78%
      );
    }
    body.ambient .brand-aura { opacity: 0; }

    /* ==================== ON-PHOTO LOCATION & DATE STAMP (Split View Google Photos) ==================== */
    .photo-stamp-bar {
      position: absolute;
      left: 18px;
      right: 18px;
      bottom: 14px;
      z-index: 5;
      display: none;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
      pointer-events: none;
      transition: opacity 0.55s ease, transform 0.55s ease;
    }
    body.layout-split:not(.ambient) .photo-stamp-bar {
      display: flex;
    }
    .photo-stamp {
      display: flex;
      flex-direction: column;
      gap: 2px;
      max-width: 68%;
      text-shadow: 0 2px 14px rgba(0, 0, 0, 0.94), 0 1px 4px rgba(0, 0, 0, 0.92);
    }
    .photo-stamp.empty {
      visibility: hidden;
    }
    .photo-stamp-main {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 15px;
      font-weight: 700;
      letter-spacing: 0.01em;
      color: rgba(255, 255, 255, 0.96);
    }
    .photo-stamp-main svg {
      width: 14px;
      height: 14px;
      flex: 0 0 auto;
      color: #7dd3fc;
      filter: drop-shadow(0 1px 4px rgba(0, 0, 0, 0.85));
    }
    .photo-stamp-main.no-pin svg {
      display: none;
    }
    .photo-stamp-text {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .photo-stamp-date {
      font-size: 11.5px;
      font-weight: 500;
      color: rgba(226, 232, 240, 0.86);
      letter-spacing: 0.02em;
    }
    .photo-stamp-date:empty {
      display: none;
    }
    /* Version tag lives at the bottom-left of the Left Dock (off the photo) */
    .dock-ver {
      font-size: 9px;
      line-height: 11px;
      font-family: ui-monospace, "SFMono-Regular", Menlo, monospace;
      color: rgba(148, 163, 184, 0.62);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      padding: 0 2px;
    }

    /* ==================== FLOATING FLIGHT RADAR (Full-Bleed & Ambient Modes) ==================== */
    .planes-pill {
      position: fixed;
      top: 16px;
      left: 50%;
      transform: translate3d(-50%, -8px, 0);
      z-index: 6;
      display: inline-flex;
      align-items: center;
      gap: 11px;
      padding: 6px 15px 6px 8px;
      border-radius: 20px;
      background: rgba(8, 13, 24, 0.64);
      backdrop-filter: blur(18px);
      -webkit-backdrop-filter: blur(18px);
      border: 1px solid rgba(255, 255, 255, 0.16);
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.54);
      opacity: 0;
      pointer-events: none;
      max-width: 58vw;
      transition: opacity 0.5s ease, transform 0.5s cubic-bezier(0.22, 1, 0.36, 1), top 0.5s ease;
    }
    .planes-pill.has-plane {
      opacity: 1;
      transform: translate3d(-50%, 0, 0);
    }
    /* In Split View (non-ambient), the Flight Radar lives inside the Left Glass Dock instead! */
    body.layout-split:not(.ambient) .planes-pill {
      opacity: 0 !important;
      transform: translate3d(-50%, -12px, 0) !important;
    }
    body.mode-museum .planes-pill { top: 28px; }
    body.mode-museum.ambient .planes-pill { top: 40px; }
    /* My Photos Frame mode: tuck radar into top-right corner so it never covers centered portrait photos */
    body.mode-photos.ambient .planes-pill {
      left: auto;
      right: 18px;
      transform: translate3d(0, -8px, 0);
    }
    body.mode-photos.ambient .planes-pill.has-plane {
      opacity: 0.9;
      transform: translate3d(0, 0, 0);
    }
    .ambient-right.no-pin .loc-pin-icon { display: none; }

    .radar-wrap {
      width: 56px;
      height: 56px;
      flex: 0 0 56px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .radar-svg {
      width: 56px;
      height: 56px;
      display: block;
      filter: drop-shadow(0 2px 8px rgba(0, 0, 0, 0.5));
    }
    .plane-text {
      display: flex;
      flex-direction: column;
      gap: 1.5px;
      min-width: 0;
      flex: 1 1 auto;
    }
    .plane-main {
      font-size: 12px;
      font-weight: 700;
      color: rgba(248, 250, 252, 0.97);
      letter-spacing: 0.01em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .plane-route {
      font-size: 11px;
      font-weight: 700;
      color: #7dd3fc;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .plane-route:empty { display: none; }
    .plane-sub {
      font-size: 10px;
      font-weight: 500;
      color: rgba(226, 232, 240, 0.86);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .plane-meta {
      font-size: 9.5px;
      font-weight: 500;
      color: rgba(148, 163, 184, 0.85);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* ==================== AMBIENT FULL-SCREEN HUD (All Modes) ==================== */
    .ambient-hud {
      position: fixed;
      left: 42px;
      right: 42px;
      bottom: 28px;
      z-index: 6;
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 24px;
      opacity: 0;
      transform: translate3d(0, 12px, 0);
      pointer-events: none;
      transition: opacity 0.8s ease, transform 0.8s ease;
    }
    body.mode-museum.ambient .ambient-hud {
      left: 60px;
      right: 60px;
      bottom: 44px;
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
      font-size: 46px;
      font-weight: 200;
      letter-spacing: 0.015em;
      line-height: 1;
      color: rgba(255, 255, 255, 0.96);
      text-shadow: 0 3px 22px rgba(0, 0, 0, 0.78);
    }
    .ambient-meta {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13.5px;
      font-weight: 500;
      color: rgba(241, 245, 249, 0.90);
      text-shadow: 0 2px 12px rgba(0, 0, 0, 0.88);
    }
    .ambient-right-wrap {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 3px;
      max-width: 48vw;
      text-align: right;
    }
    .ambient-right {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      max-width: 100%;
      font-size: 14.5px;
      font-weight: 600;
      color: rgba(255, 255, 255, 0.95);
      text-shadow: 0 2px 14px rgba(0, 0, 0, 0.92);
    }
    .ambient-right svg {
      width: 14px;
      height: 14px;
      flex: 0 0 auto;
      opacity: 0.90;
    }
    .ambient-right.empty { visibility: hidden; }
    .ambient-sub {
      font-size: 11.5px;
      font-weight: 500;
      color: rgba(226, 232, 240, 0.80);
      text-shadow: 0 1px 10px rgba(0, 0, 0, 0.92);
    }
    .ambient-sub:empty { display: none; }

    /* Shared weather chip */
    .weather-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      color: rgba(255, 255, 255, 0.94);
    }
    .weather-chip:empty { display: none; }
    .weather-sep { opacity: 0.48; }
    .w-svg {
      width: 14px;
      height: 14px;
      flex: 0 0 auto;
      filter: drop-shadow(0 1px 4px rgba(0, 0, 0, 0.65));
    }

    /* Live satellite dot */
    .live-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #4ade80;
      box-shadow: 0 0 8px rgba(74, 222, 128, 0.9);
      flex: 0 0 auto;
      display: none;
      animation: pulseLive 2.2s ease-in-out infinite;
    }
    body.mode-earth .live-dot { display: inline-block; }
    body.mode-earth .loc-pin-icon { display: none; }
    @keyframes pulseLive {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.45; transform: scale(0.85); }
    }

    /* ============================================================================
     * LAYOUT A: CLASSIC FULL-BLEED OVERLAY (Landscapes, Museum, Live Earth, Living Sky)
     * ============================================================================ */
    .full-screen {
      position: fixed;
      inset: 0;
      z-index: 4;
      display: flex;
      flex-direction: column;
      padding: 20px 34px 18px;
      opacity: 1;
      transform: translate3d(0, 0, 0);
      transition: opacity 0.65s ease, transform 0.65s ease;
    }
    body.mode-museum .full-screen {
      padding: 32px 46px 28px;
    }
    body.layout-split .full-screen,
    body.ambient .full-screen {
      opacity: 0;
      transform: translate3d(0, 16px, 0);
      pointer-events: none;
    }
    body.layout-split .full-screen {
      display: none;
    }

    .full-topbar {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
    }
    .full-brand {
      font-size: 15.5px;
      font-weight: 700;
      letter-spacing: 0.01em;
      color: rgba(248, 250, 252, 0.90);
      text-shadow: 0 2px 12px rgba(0, 0, 0, 0.84);
      padding-top: 4px;
    }
    .full-clock-group {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      line-height: 1.05;
    }
    .full-clock {
      font-size: 36px;
      font-weight: 300;
      color: rgba(255, 255, 255, 0.96);
      letter-spacing: 0.015em;
      text-shadow: 0 2px 18px rgba(0, 0, 0, 0.74);
    }
    .full-meta-sub {
      display: flex;
      align-items: center;
      gap: 7px;
      margin-top: 4px;
      font-size: 12px;
      font-weight: 500;
      color: rgba(241, 245, 249, 0.88);
      text-shadow: 0 1px 10px rgba(0, 0, 0, 0.88);
    }
    .hero-spacer {
      flex: 1 1 auto;
      min-height: 44px;
    }
    .full-shelf {
      display: flex;
      flex-direction: column;
    }
    .full-section-label {
      display: flex;
      align-items: center;
      gap: 7px;
      font-size: 12.5px;
      font-weight: 700;
      letter-spacing: 0.04em;
      color: rgba(248, 250, 252, 0.92);
      text-shadow: 0 2px 10px rgba(0, 0, 0, 0.88);
      margin: 2px 0 3px 4px;
    }
    .sec-svg {
      width: 13.5px;
      height: 13.5px;
      opacity: 0.88;
      filter: drop-shadow(0 1px 4px rgba(0, 0, 0, 0.7));
    }
    .row-scroll {
      display: flex;
      align-items: flex-start;
      gap: 18px;
      padding: 10px 16px 10px;
      margin: 0 -14px;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .row-scroll::-webkit-scrollbar { display: none; }

    /* Full-Bleed 16:9 Floating App Banner Cards */
    .app-slot {
      flex: 0 0 200px;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 6px;
      outline: none;
      cursor: pointer;
    }
    .app-tile {
      width: 200px;
      height: 112px;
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
      width: 56px;
      height: 56px;
      border-radius: 13px;
      object-fit: contain;
      filter: drop-shadow(0 6px 14px rgba(0, 0, 0, 0.45));
    }
    .app-monogram {
      font-size: 30px;
      font-weight: 800;
      color: rgba(255, 255, 255, 0.92);
      text-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
    }
    .app-slot .app-name {
      font-size: 13.5px;
      font-weight: 600;
      color: rgba(248, 250, 252, 0.76);
      padding-left: 4px;
      max-width: 196px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      text-shadow: 0 2px 10px rgba(0, 0, 0, 0.88);
      transition: color 0.15s ease, transform 0.15s ease;
    }
    .app-slot.focused .app-name {
      color: #ffffff;
      transform: translateY(2px);
    }

    /* Full-Bleed HDMI Input Cards */
    .full-input-card {
      flex: 0 0 auto;
      min-width: 220px;
      height: 60px;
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
    .full-input-card.focused {
      transform: scale(1.06);
      background: var(--glass-strong);
      border-color: var(--focus-ring);
      box-shadow:
        0 0 0 2px var(--focus-ring),
        0 14px 34px rgba(0, 0, 0, 0.64),
        0 0 28px rgba(var(--glow-rgb), 0.56);
    }

    /* Full-Bleed Bottom Bar */
    .full-bottom-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-top: 6px;
      min-width: 0;
    }
    .full-util-row {
      display: flex;
      align-items: center;
      gap: 7px;
      padding: 4px 2px;
      flex: 0 0 auto;
    }
    .full-util-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 7px 11px;
      border-radius: 999px;
      background: rgba(8, 13, 24, 0.56);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      border: 1.5px solid rgba(255, 255, 255, 0.16);
      color: rgba(241, 245, 249, 0.90);
      font-size: 11.5px;
      font-weight: 600;
      outline: none;
      cursor: pointer;
      white-space: nowrap;
      transition: transform 0.14s ease, border-color 0.14s ease, background 0.14s ease, color 0.14s ease, box-shadow 0.18s ease;
    }
    .full-util-btn svg {
      width: 12.5px;
      height: 12.5px;
      opacity: 0.90;
      flex: 0 0 auto;
    }
    .full-util-btn.focused {
      transform: scale(1.06);
      background: rgba(24, 36, 58, 0.92);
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
      text-shadow: 0 1px 10px rgba(0, 0, 0, 0.94);
    }
    .photo-location {
      display: inline-flex;
      align-items: center;
      justify-content: flex-end;
      gap: 5px;
      max-width: 100%;
      font-size: 11px;
      font-weight: 500;
      color: rgba(248, 250, 252, 0.90);
      overflow: hidden;
    }
    .photo-location svg {
      width: 11.5px;
      height: 11.5px;
      flex: 0 0 auto;
      opacity: 0.85;
    }
    .photo-location-text {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .photo-location.empty { visibility: hidden; }
    .ver-tag {
      font-size: 9.5px;
      font-family: ui-monospace, "SFMono-Regular", Menlo, monospace;
      color: rgba(203, 213, 225, 0.72);
      white-space: nowrap;
    }

    /* ============================================================================
     * LAYOUT B: ASYMMETRIC SPLIT-CANVAS LEFT DOCK (ONLY in My Google Photos Mode)
     * ============================================================================ */
    .split-dock {
      position: fixed;
      top: 16px;
      left: 16px;
      bottom: 16px;
      width: 274px;
      z-index: 5;
      display: none;
      flex-direction: column;
      gap: 8px;
      padding: 15px 14px 12px;
      border-radius: 20px;
      background: var(--dock-bg);
      backdrop-filter: blur(22px);
      -webkit-backdrop-filter: blur(22px);
      border: 1.5px solid rgba(255, 255, 255, 0.13);
      box-shadow: 0 18px 46px rgba(0, 0, 0, 0.56);
      transform: translate3d(0, 0, 0);
      opacity: 1;
      transition: transform 0.68s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.52s ease;
    }
    body.layout-split .split-dock {
      display: flex;
    }
    body.layout-split.ambient .split-dock {
      transform: translate3d(-320px, 0, 0);
      opacity: 0;
      pointer-events: none;
    }

    .dock-header {
      display: flex;
      flex-direction: column;
      gap: 3px;
      padding: 0 2px 7px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    }
    .dock-top-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
    }
    .dock-clock {
      font-size: 31px;
      font-weight: 300;
      line-height: 1;
      letter-spacing: 0.01em;
      color: #ffffff;
    }
    .dock-brand {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: rgba(148, 163, 184, 0.85);
    }
    .dock-meta-sub {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11.5px;
      font-weight: 500;
      color: rgba(226, 232, 240, 0.86);
      white-space: nowrap;
      overflow: hidden;
    }
    .dock-section-label {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: rgba(148, 163, 184, 0.86);
      margin: 2px 0 -2px 2px;
    }
    .dock-apps {
      display: flex;
      flex-direction: column;
      gap: 7px;
    }
    .app-row-card {
      height: 48px;
      border-radius: 13px;
      background: var(--card-bg);
      border: 1.5px solid rgba(255, 255, 255, 0.10);
      padding: 5px 10px 5px 6px;
      display: flex;
      align-items: center;
      gap: 10px;
      outline: none;
      cursor: pointer;
      transition: transform 0.14s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.15s ease, background 0.15s ease, box-shadow 0.18s ease;
    }
    .app-row-card.focused {
      transform: scale(1.03);
      background: var(--card-focus);
      border-color: var(--focus-ring);
      box-shadow:
        0 0 0 1.5px var(--focus-ring),
        0 8px 24px rgba(0, 0, 0, 0.56),
        0 0 24px rgba(var(--glow-rgb), 0.58);
    }
    .app-thumb {
      width: 66px;
      height: 36px;
      border-radius: 8px;
      overflow: hidden;
      flex: 0 0 66px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(15, 23, 42, 0.8);
      border: 1px solid rgba(255, 255, 255, 0.12);
    }
    .app-thumb .app-icon {
      width: 24px;
      height: 24px;
      border-radius: 6px;
    }
    .app-thumb .app-monogram {
      font-size: 16px;
    }
    .app-row-card .app-name {
      font-size: 14px;
      font-weight: 700;
      color: rgba(241, 245, 249, 0.86);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      flex: 1 1 auto;
    }
    .app-row-card.focused .app-name { color: #ffffff; }
    .app-chevron {
      width: 13px;
      height: 13px;
      opacity: 0.28;
      flex: 0 0 auto;
      transition: opacity 0.14s ease, transform 0.14s ease;
    }
    .app-row-card.focused .app-chevron {
      opacity: 0.92;
      transform: translateX(2px);
    }

    .dock-inputs {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .dock-input-card {
      height: 44px;
      border-radius: 12px;
      background: var(--card-bg);
      border: 1.5px solid rgba(255, 255, 255, 0.10);
      padding: 6px 11px;
      display: flex;
      align-items: center;
      gap: 10px;
      outline: none;
      cursor: pointer;
      transition: transform 0.14s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.15s ease, background 0.15s ease, box-shadow 0.18s ease;
    }
    .dock-input-card.focused {
      transform: scale(1.03);
      background: var(--card-focus);
      border-color: var(--focus-ring);
      box-shadow:
        0 0 0 1.5px var(--focus-ring),
        0 8px 22px rgba(0, 0, 0, 0.52),
        0 0 22px rgba(var(--glow-rgb), 0.54);
    }
    .input-glyph {
      width: 22px;
      height: 22px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: rgba(241, 245, 249, 0.90);
      flex: 0 0 auto;
    }
    .input-meta {
      display: flex;
      flex-direction: column;
      gap: 1px;
      min-width: 0;
      flex: 1 1 auto;
    }
    .input-title {
      font-size: 13.5px;
      font-weight: 700;
      color: var(--text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .full-input-card .input-title { font-size: 15px; }
    .input-sub {
      font-size: 10.5px;
      color: var(--muted);
    }
    .full-input-card .input-sub { font-size: 11.5px; }

    .dock-spacer {
      flex: 1 1 auto;
      min-height: 2px;
    }

    /* Live Mini Flight Radar inside Left Dock */
    .dock-radar {
      display: none;
      align-items: center;
      gap: 9px;
      padding: 6px 9px 6px 6px;
      border-radius: 14px;
      background: rgba(6, 12, 24, 0.72);
      border: 1px solid rgba(125, 211, 252, 0.20);
      min-width: 0;
    }
    .dock-radar.has-plane { display: flex; }
    .dock-radar .radar-wrap { width: 52px; height: 52px; flex: 0 0 52px; }
    .dock-radar .radar-svg { width: 52px; height: 52px; }
    .dock-radar .plane-main { font-size: 11px; }
    .dock-radar .plane-route { font-size: 10.5px; }
    .dock-radar .plane-sub { font-size: 9.5px; }
    .dock-radar .plane-meta { font-size: 9px; }

    /* Compact 2-Row Utility Controls inside Left Dock */
    .util-stack {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding-top: 4px;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
    }
    .util-grid-3 {
      display: grid;
      grid-template-columns: 1.35fr 1fr 0.85fr;
      gap: 6px;
    }
    .util-grid-4 {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 5px;
    }
    .util-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      height: 29px;
      padding: 0 7px;
      border-radius: 9px;
      background: rgba(22, 32, 54, 0.72);
      border: 1.5px solid rgba(255, 255, 255, 0.11);
      color: rgba(226, 232, 240, 0.90);
      font-size: 10.5px;
      font-weight: 600;
      outline: none;
      cursor: pointer;
      white-space: nowrap;
      overflow: hidden;
      transition: transform 0.13s ease, border-color 0.13s ease, background 0.13s ease, color 0.13s ease, box-shadow 0.16s ease;
    }
    .util-btn svg {
      width: 11px;
      height: 11px;
      opacity: 0.88;
      flex: 0 0 auto;
    }
    .util-btn.focused {
      transform: scale(1.06);
      background: rgba(30, 50, 84, 0.96);
      border-color: var(--focus-ring);
      color: #ffffff;
      box-shadow:
        0 0 0 1.5px var(--focus-ring),
        0 6px 16px rgba(0, 0, 0, 0.45),
        0 0 18px rgba(var(--glow-rgb), 0.50);
    }

    /* ==================== OVERLAY MODALS ==================== */
    .modal-bg {
      position: fixed;
      inset: 0;
      background: rgba(2, 6, 23, 0.78);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      display: none;
      align-items: center;
      justify-content: center;
      z-index: 50;
    }
    .modal-bg.open { display: flex; }
    .modal-card {
      width: 660px;
      max-height: 82vh;
      background: rgba(15, 23, 42, 0.95);
      border: 1.5px solid rgba(255, 255, 255, 0.18);
      border-radius: 22px;
      padding: 22px 26px;
      display: flex;
      flex-direction: column;
      gap: 14px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.75);
    }
    .modal-title { font-size: 20px; font-weight: 800; margin: 0; }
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
      background: rgba(30, 58, 95, 0.94);
      border-color: var(--focus-ring);
      color: #ffffff;
    }
    .modal-pkg { font-size: 11.5px; color: var(--muted); font-weight: 400; }

    .mode-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 11px;
      padding: 4px 2px;
    }
    .mode-card {
      padding: 13px 15px;
      border-radius: 15px;
      background: rgba(30, 41, 59, 0.72);
      border: 2px solid rgba(255, 255, 255, 0.10);
      display: flex;
      flex-direction: column;
      gap: 5px;
      cursor: pointer;
      transition: transform 0.14s ease, border-color 0.14s ease, background 0.14s ease, box-shadow 0.14s ease;
    }
    .mode-card.active {
      border-color: rgba(56, 189, 248, 0.55);
      background: rgba(14, 42, 71, 0.75);
    }
    .mode-card.focused {
      transform: scale(1.03);
      background: rgba(30, 58, 95, 0.96);
      border-color: var(--focus-ring);
      box-shadow: 0 0 0 1.5px var(--focus-ring), 0 10px 28px rgba(0, 0, 0, 0.55);
    }
    .mode-card-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .mode-card-title {
      font-size: 15px;
      font-weight: 700;
      color: #ffffff;
      display: flex;
      align-items: center;
      gap: 7px;
    }
    .mode-card-badge {
      font-size: 9.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      padding: 2px 7px;
      border-radius: 999px;
      background: rgba(56, 189, 248, 0.22);
      color: #7dd3fc;
      border: 1px solid rgba(56, 189, 248, 0.45);
    }
    .mode-card-desc {
      font-size: 11.5px;
      line-height: 1.35;
      color: rgba(203, 213, 225, 0.82);
    }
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
    .modal-actions .util-btn {
      height: 34px;
      padding: 0 14px;
      font-size: 12.5px;
      border-radius: 999px;
    }
    .toast {
      position: fixed;
      bottom: 22px;
      left: 50%;
      transform: translateX(-50%);
      background: rgba(10, 15, 28, 0.94);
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
  <!-- Soft ambient color wash (Split View background) -->
  <img id="ambientWash" class="ambient-wash" alt="" decoding="async" referrerpolicy="no-referrer" />

  <!-- SHARED SHOWCASE STAGE (Full-Bleed for normal modes; Right Showcase for My Photos; Full-Screen for Ambient) -->
  <main class="showcase">
    <div class="space-stars"></div>
    <div id="bgStage" class="bg-stage">
      <div id="bgSlot0" class="bg-slot">
        <img id="bgBlur0" class="bg-blur" alt="" decoding="async" referrerpolicy="no-referrer" />
        <img id="bg0" class="bg-img" alt="" decoding="async" referrerpolicy="no-referrer" />
        <video id="bgVid0" class="bg-vid" muted autoplay playsinline preload="auto" disablepictureinpicture></video>
      </div>
      <div id="bgSlot1" class="bg-slot">
        <img id="bgBlur1" class="bg-blur" alt="" decoding="async" referrerpolicy="no-referrer" />
        <img id="bg1" class="bg-img" alt="" decoding="async" referrerpolicy="no-referrer" />
        <video id="bgVid1" class="bg-vid" muted autoplay playsinline preload="auto" disablepictureinpicture></video>
      </div>
      <div class="museum-bezel"></div>
    </div>
    <canvas id="weatherCanvas"></canvas>
    <div class="showcase-scrim"></div>

    <!-- On-Photo Location + Date Stamp (Google Photos Split View) -->
    <div class="photo-stamp-bar">
      <div id="photoStamp" class="photo-stamp empty">
        <div id="photoStampMain" class="photo-stamp-main">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
          <span id="photoStampText" class="photo-stamp-text"></span>
        </div>
        <div id="photoStampDate" class="photo-stamp-date"></div>
      </div>
    </div>
  </main>

  <div class="brand-aura"></div>

  <!-- LAYOUT A: FULL-BLEED HUD (Landscapes, Museum Gallery, Live Earth, Living Weather) -->
  <div class="full-screen">
    <div class="full-topbar">
      <div class="full-brand">TV Freedom</div>
      <div class="full-clock-group">
        <div id="fullClock" class="full-clock">--:--</div>
        <div class="full-meta-sub">
          <span id="fullDate"></span>
          <span id="fullWeather" class="weather-chip"></span>
        </div>
      </div>
    </div>

    <div class="hero-spacer"></div>

    <div class="full-shelf">
      <div class="full-section-label">
        <svg class="sec-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="15" rx="2"/><polyline points="17 2 12 7 7 2"/></svg>
        TV Apps
      </div>
      <div id="fullAppsRow" class="row-scroll"></div>

      <div class="full-section-label">
        <svg class="sec-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/></svg>
        HDMI Inputs
      </div>
      <div id="fullInputsRow" class="row-scroll"></div>

      <div class="full-bottom-bar">
        <div id="fullUtilRow" class="full-util-row">
          <div class="full-util-btn" data-action="mode">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/></svg>
            <span id="fullModeBtnLabel">Landscapes</span>
          </div>
          <div class="full-util-btn" data-action="ambient">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
            Frame
          </div>
          <div class="full-util-btn" data-action="next_photo">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/></svg>
            Next
          </div>
          <div class="full-util-btn" data-action="refresh">Inputs</div>
          <div class="full-util-btn" data-action="all_apps">Apps</div>
          <div class="full-util-btn" data-action="settings">Settings</div>
          <div class="full-util-btn" data-action="status">Status</div>
        </div>
        <div class="photo-meta">
          <div id="photoLocation" class="photo-location empty">
            <span class="live-dot"></span>
            <svg class="loc-pin-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
            <span id="photoLocationText" class="photo-location-text"></span>
          </div>
          <div class="ver-tag">__TV_HOME_VER__ · __TV_HOME_UPDATED__</div>
        </div>
      </div>
    </div>
  </div>

  <!-- LAYOUT B: LEFT GLASS DOCK (ONLY in My Google Photos Mode) -->
  <aside class="split-dock">
    <div class="dock-header">
      <div class="dock-top-row">
        <div id="dockClock" class="dock-clock">--:--</div>
        <div class="dock-brand">TV Freedom</div>
      </div>
      <div class="dock-meta-sub">
        <span id="dockDate"></span>
        <span id="dockWeather" class="weather-chip"></span>
      </div>
    </div>

    <div class="dock-section-label">
      <svg class="sec-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="15" rx="2"/><polyline points="17 2 12 7 7 2"/></svg>
      TV Apps
    </div>
    <div id="splitAppsRow" class="dock-apps"></div>

    <div class="dock-section-label">
      <svg class="sec-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/></svg>
      HDMI Inputs
    </div>
    <div id="splitInputsRow" class="dock-inputs"></div>

    <div class="dock-spacer"></div>

    <!-- Live Moving Mini Flight Radar inside Left Dock -->
    <div id="dockRadar" class="dock-radar">
      <div id="dockRadarWrap" class="radar-wrap"></div>
      <div class="plane-text">
        <div id="dockPlaneMain" class="plane-main"></div>
        <div id="dockPlaneRoute" class="plane-route"></div>
        <div id="dockPlaneSub" class="plane-sub"></div>
        <div id="dockPlaneMeta" class="plane-meta"></div>
      </div>
    </div>

    <div class="util-stack">
      <div id="splitUtilRow1" class="util-grid-3">
        <div class="util-btn" data-action="mode">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/></svg>
          <span id="splitModeBtnLabel">My Photos</span>
        </div>
        <div class="util-btn" data-action="ambient">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
          Frame
        </div>
        <div class="util-btn" data-action="next_photo">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/></svg>
          Next
        </div>
      </div>
      <div id="splitUtilRow2" class="util-grid-4">
        <div class="util-btn" data-action="refresh">Inputs</div>
        <div class="util-btn" data-action="all_apps">Apps</div>
        <div class="util-btn" data-action="settings">Settings</div>
        <div class="util-btn" data-action="status">Status</div>
      </div>
      <div class="dock-ver">__TV_HOME_VER__ · __TV_HOME_UPDATED__</div>
    </div>
  </aside>

  <!-- FLOATING TOP-CENTER FLIGHT RADAR (Full-Bleed & Ambient Modes) -->
  <div id="floatRadar" class="planes-pill">
    <div id="floatRadarWrap" class="radar-wrap"></div>
    <div class="plane-text">
      <div id="floatPlaneMain" class="plane-main"></div>
      <div id="floatPlaneRoute" class="plane-route"></div>
      <div id="floatPlaneSub" class="plane-sub"></div>
      <div id="floatPlaneMeta" class="plane-meta"></div>
    </div>
  </div>

  <!-- AMBIENT FULL-SCREEN HUD (All Modes) -->
  <div class="ambient-hud">
    <div class="ambient-left">
      <div id="ambientClock" class="ambient-clock">--:--</div>
      <div class="ambient-meta">
        <span id="ambientDate"></span>
        <span id="ambientWeather" class="weather-chip"></span>
      </div>
    </div>
    <div class="ambient-right-wrap">
      <div id="ambientLocation" class="ambient-right empty">
        <span class="live-dot"></span>
        <svg class="loc-pin-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
        <span id="ambientLocationText" class="photo-location-text"></span>
      </div>
      <div id="ambientSub" class="ambient-sub"></div>
    </div>
  </div>

  <!-- Mode Picker / All Apps / Status Modal -->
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
const TV_PREFS_URL = "__TV_PREFS_URL__";
const PLANES_URL = "__PLANES_URL__";
const PHOTOS_FEED_URL = "__PHOTOS_FEED_URL__";
const PHOTO_META_URL = "__PHOTO_META_URL__";

const FALLBACK_WALLPAPERS = __EMBEDDED_CURATED_JSON__;
const MUSEUM_ARTWORKS = __EMBEDDED_MUSEUM_JSON__;
const LIVE_EARTH_VIEWS = __EMBEDDED_EARTH_JSON__;
const MOOD_LANDSCAPES = __EMBEDDED_MOOD_JSON__;

const SHUFFLE_MS = 35000;
const EARTH_SHUFFLE_MS = 60000;
const AMBIENT_IDLE_MS = 60000;

const DISPLAY_MODES = [
  {
    id: "landscapes",
    shortLabel: "Landscapes",
    title: "Landscapes",
    icon: "🏔",
    desc: "Ultra-crisp 2560×1440 photography behind your apps with clean geographic locations.",
  },
  {
    id: "museum",
    shortLabel: "Museum",
    title: "Museum Gallery",
    icon: "🖼",
    desc: "Masterpiece paintings from the Art Institute of Chicago framed in a warm gallery mat.",
  },
  {
    id: "earth",
    shortLabel: "Live Earth",
    title: "Live Earth",
    icon: "🌍",
    desc: "Real-time NOAA GOES-18 & GOES-19 satellite views of Planet Earth from orbit.",
  },
  {
    id: "living",
    shortLabel: "Living Sky",
    title: "Living Weather",
    icon: "🌦",
    desc: "Mood-matched landscapes with subtle live rain, snow, mist, or starlight synced to your weather.",
  },
  {
    id: "photos",
    shortLabel: "My Photos",
    title: "My Google Photos",
    icon: "📸",
    desc: "Split-screen photo showcase with unobstructed photos on the right, showing photo location & date.",
    spanFull: true,
  },
];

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

let rows = [];
let focusRow = 0;
let focusCol = 0;
let modalOpen = false;
let modalItems = [];
let modalIdx = 0;
let toastTimer = null;
let lastGridKey = "";
let ambientMode = false;
let ambientIdleTimer = null;

/* ==================== Display Mode State ==================== */
let backdropMode = "landscapes";
let lastCloudBackdropMode = "";
let landscapePool = FALLBACK_WALLPAPERS.slice();
let personalPhotosPool = [];
let personalAlbumTitle = "";
let hasPersonalAlbum = false;
let bingLoadedCount = 0;
let lastWeatherData = null;
let slideshowPaused = false;
let lastCloudSlideshowPaused = null;
let lastHandledTvActionSeq = null;
let photoHistory = [];
let photoHistoryIdx = -1;

// Cache of resolved EXIF GPS place names keyed by photo base URL
const photoPlaceCache = {};
const photoPlaceInFlight = {};

function isSplitLayout() {
  return backdropMode === "photos";
}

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
  setTimeout(resizeWeatherCanvas, 720);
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

/* ==================== Living Weather Atmospheric Canvas ==================== */
const weatherCanvas = document.getElementById("weatherCanvas");
const wCtx = weatherCanvas ? weatherCanvas.getContext("2d") : null;
let weatherAnimId = null;
let weatherParticles = [];
let weatherEffectType = "clear";
let lastCanvasFrame = 0;

function deriveWeatherMood() {
  const w = lastWeatherData;
  if (!w || !w.ok) {
    const hr = new Date().getHours();
    return hr >= 20 || hr < 6 ? "night" : "clear";
  }
  const c = Number(w.code || 0);
  if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95) return "rain";
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return "snow";
  if (w.isDay === false) return "night";
  if (c === 3 || c === 45 || c === 48) return "cloudy";
  return "clear";
}

function resizeWeatherCanvas() {
  if (!weatherCanvas) return;
  const parent = weatherCanvas.parentElement;
  const w = Math.max(320, parent ? parent.clientWidth : (window.innerWidth || 960));
  const h = Math.max(240, parent ? parent.clientHeight : (window.innerHeight || 540));
  if (weatherCanvas.width !== w || weatherCanvas.height !== h) {
    weatherCanvas.width = w;
    weatherCanvas.height = h;
    if (backdropMode === "living") initWeatherParticles(deriveWeatherMood());
  }
}

function initWeatherParticles(mood) {
  weatherEffectType = mood;
  weatherParticles = [];
  if (!weatherCanvas) return;
  const W = weatherCanvas.width || 960;
  const H = weatherCanvas.height || 540;

  if (mood === "rain") {
    for (let i = 0; i < 55; i++) {
      weatherParticles.push({
        x: Math.random() * W,
        y: Math.random() * H,
        len: 14 + Math.random() * 20,
        speed: 8 + Math.random() * 7,
        alpha: 0.14 + Math.random() * 0.22,
      });
    }
  } else if (mood === "snow") {
    for (let i = 0; i < 48; i++) {
      weatherParticles.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: 1.4 + Math.random() * 2.8,
        vy: 0.45 + Math.random() * 0.9,
        vx: -0.3 + Math.random() * 0.6,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.28 + Math.random() * 0.45,
      });
    }
  } else if (mood === "night") {
    for (let i = 0; i < 46; i++) {
      weatherParticles.push({
        x: Math.random() * W,
        y: Math.random() * (H * 0.62),
        r: 0.7 + Math.random() * 1.4,
        phase: Math.random() * Math.PI * 2,
        speed: 0.015 + Math.random() * 0.025,
      });
    }
  } else if (mood === "cloudy") {
    for (let i = 0; i < 5; i++) {
      weatherParticles.push({
        x: Math.random() * W,
        y: H * (0.14 + Math.random() * 0.42),
        rx: 180 + Math.random() * 220,
        ry: 38 + Math.random() * 44,
        vx: 0.16 + Math.random() * 0.22,
        alpha: 0.055 + Math.random() * 0.045,
      });
    }
  } else {
    for (let i = 0; i < 24; i++) {
      weatherParticles.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: 1.2 + Math.random() * 2.2,
        vx: 0.12 + Math.random() * 0.25,
        vy: -0.15 - Math.random() * 0.2,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.14 + Math.random() * 0.22,
      });
    }
  }
}

function renderWeatherFrame(ts) {
  if (backdropMode !== "living" || document.hidden || !wCtx || !weatherCanvas) {
    weatherAnimId = null;
    return;
  }
  weatherAnimId = requestAnimationFrame(renderWeatherFrame);
  if (ts - lastCanvasFrame < 32) return;
  lastCanvasFrame = ts;

  const W = weatherCanvas.width;
  const H = weatherCanvas.height;
  wCtx.clearRect(0, 0, W, H);

  if (weatherEffectType === "rain") {
    wCtx.lineCap = "round";
    wCtx.lineWidth = 1.1;
    for (let i = 0; i < weatherParticles.length; i++) {
      const p = weatherParticles[i];
      wCtx.strokeStyle = "rgba(198, 228, 255, " + p.alpha.toFixed(3) + ")";
      wCtx.beginPath();
      wCtx.moveTo(p.x, p.y);
      wCtx.lineTo(p.x - p.len * 0.18, p.y + p.len);
      wCtx.stroke();
      p.x -= p.speed * 0.18;
      p.y += p.speed;
      if (p.y > H + 24) {
        p.y = -24;
        p.x = Math.random() * (W + 80);
      }
    }
  } else if (weatherEffectType === "snow") {
    for (let i = 0; i < weatherParticles.length; i++) {
      const p = weatherParticles[i];
      p.phase += 0.025;
      p.x += p.vx + Math.sin(p.phase) * 0.35;
      p.y += p.vy;
      if (p.y > H + 10) { p.y = -10; p.x = Math.random() * W; }
      if (p.x < -10) p.x = W + 10;
      if (p.x > W + 10) p.x = -10;
      wCtx.fillStyle = "rgba(241, 248, 255, " + p.alpha.toFixed(3) + ")";
      wCtx.beginPath();
      wCtx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      wCtx.fill();
    }
  } else if (weatherEffectType === "night") {
    for (let i = 0; i < weatherParticles.length; i++) {
      const p = weatherParticles[i];
      p.phase += p.speed;
      const a = 0.14 + (Math.sin(p.phase) * 0.5 + 0.5) * 0.58;
      wCtx.fillStyle = "rgba(232, 244, 255, " + a.toFixed(3) + ")";
      wCtx.beginPath();
      wCtx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      wCtx.fill();
    }
  } else if (weatherEffectType === "cloudy") {
    for (let i = 0; i < weatherParticles.length; i++) {
      const p = weatherParticles[i];
      p.x += p.vx;
      if (p.x - p.rx > W) p.x = -p.rx;
      const g = wCtx.createRadialGradient(p.x, p.y, p.ry * 0.2, p.x, p.y, p.rx);
      g.addColorStop(0, "rgba(226, 238, 252, " + p.alpha.toFixed(3) + ")");
      g.addColorStop(1, "rgba(226, 238, 252, 0)");
      wCtx.fillStyle = g;
      wCtx.beginPath();
      wCtx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, Math.PI * 2);
      wCtx.fill();
    }
  } else {
    for (let i = 0; i < weatherParticles.length; i++) {
      const p = weatherParticles[i];
      p.phase += 0.02;
      p.x += p.vx;
      p.y += p.vy;
      if (p.y < -10) { p.y = H + 10; p.x = Math.random() * W; }
      if (p.x > W + 10) p.x = -10;
      const a = p.alpha * (0.55 + 0.45 * Math.sin(p.phase));
      wCtx.fillStyle = "rgba(255, 244, 214, " + a.toFixed(3) + ")";
      wCtx.beginPath();
      wCtx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      wCtx.fill();
    }
  }
}

function syncWeatherCanvas() {
  if (backdropMode === "living" && !document.hidden) {
    resizeWeatherCanvas();
    const mood = deriveWeatherMood();
    if (!weatherParticles.length || weatherEffectType !== mood) {
      initWeatherParticles(mood);
    }
    if (!weatherAnimId) {
      lastCanvasFrame = 0;
      weatherAnimId = requestAnimationFrame(renderWeatherFrame);
    }
  } else {
    if (weatherAnimId) {
      cancelAnimationFrame(weatherAnimId);
      weatherAnimId = null;
    }
    if (wCtx && weatherCanvas) wCtx.clearRect(0, 0, weatherCanvas.width, weatherCanvas.height);
  }
}

window.addEventListener("resize", resizeWeatherCanvas);

/* ==================== Bulletproof Multi-Mode Showcase Engine ==================== */
let wallpaperDeck = [];
let failedUrls = new Set();
let activeBgSlot = -1;
let zCounter = 10;
let preloadedItem = null;
let preloadedImg = null;
let preloadingInFlight = false;
let currentPhotoUrl = "";
let currentPhotoMeta = null;
let lastPhotoError = "";
let shuffleTimer = null;
let cleanupTimer = null;
let hiddenAt = 0;
let transitionSeq = 0;
let earthIdx = 0;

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

function getActivePool() {
  if (backdropMode === "museum") {
    return MUSEUM_ARTWORKS;
  }
  if (backdropMode === "earth") {
    const bucket = Math.floor(Date.now() / (10 * 60 * 1000));
    return LIVE_EARTH_VIEWS.map((v) => ({
      ...v,
      url: v.url + "?t=" + bucket,
    }));
  }
  if (backdropMode === "living") {
    const mood = deriveWeatherMood();
    const matched = MOOD_LANDSCAPES.filter((x) => x.mood === mood);
    return matched.length ? matched : MOOD_LANDSCAPES;
  }
  if (backdropMode === "photos") {
    return personalPhotosPool.length ? personalPhotosPool : landscapePool;
  }
  return landscapePool;
}

function nextPhotoFromDeck() {
  const pool = getActivePool();
  if (!pool.length) return null;

  if (backdropMode === "earth") {
    const item = pool[earthIdx % pool.length];
    earthIdx = (earthIdx + 1) % pool.length;
    return item;
  }

  const healthy = pool.filter((x) => x && x.url && !failedUrls.has(x.url));
  const sourcePool = healthy.length ? healthy : pool;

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

async function resolvePhotoPlaceForItem(item) {
  if (!item || !item.base || !PHOTO_META_URL || PHOTO_META_URL.indexOf("https://") !== 0) return;
  const base = item.base;
  if (Object.prototype.hasOwnProperty.call(photoPlaceCache, base) || photoPlaceInFlight[base]) return;
  photoPlaceInFlight[base] = true;
  try {
    const sep = PHOTO_META_URL.includes("?") ? "&" : "?";
    const resp = await fetch(PHOTO_META_URL + sep + "u=" + encodeURIComponent(base), { cache: "no-store" });
    if (resp.ok) {
      const data = await resp.json();
      const place = data && typeof data.place === "string" ? data.place.trim() : "";
      if (place || !(data && data.retry)) {
        photoPlaceCache[base] = place;
      }
      if (currentPhotoMeta && currentPhotoMeta.base === base) {
        updatePhotoLocation(currentPhotoMeta);
      }
    }
  } catch {
    // Ignore transient errors — photo date still renders cleanly
  } finally {
    delete photoPlaceInFlight[base];
  }
}

const VIDEO_MAX_PLAY_MS = 60000;
let videoEndTimer = null;

function isVideoItem(item) {
  return Boolean(item && item.mediaType === "video" && Array.isArray(item.videoUrls) && item.videoUrls.length > 0);
}

function formatVideoDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  if (!s) return "";
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return mins + ":" + String(rem).padStart(2, "0");
}

function stopSlotVideo(slotIdx) {
  const vid = document.getElementById("bgVid" + slotIdx);
  if (!vid) return;
  vid.onplaying = null;
  vid.ontimeupdate = null;
  vid.onerror = null;
  vid.onended = null;
  vid.classList.remove("ready");
  try { vid.pause(); } catch {}
  if (vid.getAttribute("src")) {
    vid.removeAttribute("src");
    try { vid.load(); } catch {}
  }
}

function stopAllSlotVideos() {
  clearTimeout(videoEndTimer);
  videoEndTimer = null;
  stopSlotVideo(0);
  stopSlotVideo(1);
}

function startSlotVideo(slotIdx, item, seq) {
  clearTimeout(videoEndTimer);
  videoEndTimer = null;
  // Always release the other slot's video first so at most one MediaCodec decoder is active on the Onn 4K Plus
  stopSlotVideo(slotIdx === 0 ? 1 : 0);

  if (!isVideoItem(item) || document.hidden) {
    stopSlotVideo(slotIdx);
    return;
  }

  const vid = document.getElementById("bgVid" + slotIdx);
  if (!vid) return;

  stopSlotVideo(slotIdx);

  const durSec = typeof item.durationSec === "number" && item.durationSec > 0 ? item.durationSec : 0;
  const shouldLoop = durSec === 0 || durSec <= Math.round(SHUFFLE_MS / 1000);
  const urls = item.videoUrls;

  vid.muted = true;
  vid.defaultMuted = true;
  vid.playsInline = true;
  vid.loop = shouldLoop;
  vid.setAttribute("muted", "");
  vid.setAttribute("playsinline", "");

  const tryIndex = (idx) => {
    if (seq !== transitionSeq || document.hidden) {
      stopSlotVideo(slotIdx);
      return;
    }
    if (idx >= urls.length) {
      stopSlotVideo(slotIdx);
      return;
    }
    const streamUrl = urls[idx];
    if (typeof streamUrl !== "string" || streamUrl.indexOf("https://") !== 0) {
      tryIndex(idx + 1);
      return;
    }

    let revealed = false;
    const revealVideo = () => {
      if (revealed || seq !== transitionSeq) return;
      revealed = true;
      vid.ontimeupdate = null;
      vid.classList.add("ready");
    };

    vid.ontimeupdate = () => {
      if (seq !== transitionSeq) return;
      if (vid.currentTime > 0.02) revealVideo();
    };
    vid.onplaying = () => {
      if (seq !== transitionSeq) return;
      if (vid.currentTime > 0.02) {
        revealVideo();
      } else {
        setTimeout(() => {
          if (seq === transitionSeq && !vid.paused) revealVideo();
        }, 120);
      }
    };
    vid.onerror = () => {
      if (seq !== transitionSeq) return;
      tryIndex(idx + 1);
    };
    vid.onended = () => {
      if (seq !== transitionSeq || vid.loop) return;
      if (slideshowPaused) {
        try {
          vid.currentTime = 0;
          const rp = vid.play();
          if (rp && typeof rp.catch === "function") rp.catch(() => {});
        } catch {}
        return;
      }
      clearTimeout(videoEndTimer);
      videoEndTimer = setTimeout(() => {
        if (seq === transitionSeq && !document.hidden && !slideshowPaused) {
          advanceWallpaper(false);
        }
      }, 900);
    };

    vid.src = streamUrl;
    if (slideshowPaused) {
      try { vid.load(); } catch {}
      return;
    }
    try {
      const p = vid.play();
      if (p && typeof p.catch === "function") {
        p.catch((err) => {
          if (seq !== transitionSeq || slideshowPaused) return;
          if (err && err.name === "NotAllowedError") {
            lastPhotoError = "Video autoplay blocked by WebView";
            stopSlotVideo(slotIdx);
            return;
          }
          tryIndex(idx + 1);
        });
      }
    } catch {
      tryIndex(idx + 1);
    }
  };

  tryIndex(0);
}

function syncActiveVideoPauseState() {
  if (activeBgSlot < 0 || !isVideoItem(currentPhotoMeta)) return;
  const vid = document.getElementById("bgVid" + activeBgSlot);
  if (!vid) return;
  if (slideshowPaused) {
    try { vid.pause(); } catch {}
  } else if (!document.hidden) {
    if (vid.getAttribute("src")) {
      vid.muted = true;
      vid.defaultMuted = true;
      try {
        const p = vid.play();
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch {}
    } else {
      startSlotVideo(activeBgSlot, currentPhotoMeta, transitionSeq);
    }
  }
}

function updatePhotoLocation(item) {
  const albumOrLoc = item && typeof item.location === "string" ? item.location.trim() : "";
  const dateLabel = item && typeof item.dateLabel === "string" ? item.dateLabel.trim() : "";
  const resolvedPlace = item && item.base && typeof photoPlaceCache[item.base] === "string"
    ? photoPlaceCache[item.base].trim()
    : "";
  const vidTag = isVideoItem(item)
    ? ("▶ " + (formatVideoDuration(item.durationSec) || "Video"))
    : "";

  // Full-Bleed footer caption & Ambient HUD caption
  let loc = albumOrLoc;
  let sub = "";
  let stampMain = "";
  let stampSub = "";
  let stampHasPin = true;

  if (backdropMode === "photos") {
    if (resolvedPlace) {
      stampMain = resolvedPlace;
      stampSub = dateLabel;
      stampHasPin = true;
      loc = resolvedPlace;
      sub = dateLabel || albumOrLoc;
    } else if (dateLabel) {
      stampMain = dateLabel;
      stampSub = albumOrLoc;
      stampHasPin = false;
      loc = dateLabel;
      sub = albumOrLoc;
    } else {
      stampMain = albumOrLoc;
      stampSub = "";
      stampHasPin = false;
      loc = albumOrLoc;
      sub = "";
    }
    if (vidTag) {
      stampSub = stampSub ? (stampSub + " · " + vidTag) : vidTag;
      sub = sub ? (sub + " · " + vidTag) : vidTag;
    }
  } else if (backdropMode === "museum" && item && item.museum) {
    sub = item.museum;
  } else if (backdropMode === "living" && loc) {
    const cond = lastWeatherData && lastWeatherData.ok && lastWeatherData.condition
      ? lastWeatherData.condition
      : deriveWeatherMood();
    sub = "Living Sky · " + cond;
  }

  // Update On-Photo Stamp (Split View Google Photos)
  const stEl = document.getElementById("photoStamp");
  const stMain = document.getElementById("photoStampMain");
  const stTxt = document.getElementById("photoStampText");
  const stDate = document.getElementById("photoStampDate");
  if (stTxt) stTxt.textContent = stampMain;
  if (stDate) stDate.textContent = stampSub;
  if (stMain) stMain.classList.toggle("no-pin", !stampHasPin);
  if (stEl) stEl.classList.toggle("empty", !stampMain && !stampSub);

  // Update Full-Bleed bottom-right & Ambient HUD bottom-right
  const el = document.getElementById("photoLocation");
  const txt = document.getElementById("photoLocationText");
  const aEl = document.getElementById("ambientLocation");
  const aTxt = document.getElementById("ambientLocationText");
  const aSub = document.getElementById("ambientSub");
  if (txt) txt.textContent = loc;
  if (el) el.classList.toggle("empty", !loc);
  if (aTxt) aTxt.textContent = loc;
  if (aEl) aEl.classList.toggle("empty", !loc);
  if (aEl) aEl.classList.toggle("no-pin", backdropMode === "photos" && !stampHasPin);
  if (aSub) aSub.textContent = sub;
}

function isValidImageDims(w, h) {
  const longSide = Math.max(w || 0, h || 0);
  const shortSide = Math.min(w || 0, h || 0);
  return longSide >= 800 && shortSide >= 360;
}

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
    }, 15000);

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
      if (!isValidImageDims(img.naturalWidth, img.naturalHeight)) {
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
      if (backdropMode !== "earth") failedUrls.add(candidate.url);
      lastPhotoError = (candidate.location || "Photo") + ": " + (err && err.message ? err.message : "load failed");
    }
  }
  return null;
}

async function preloadNextInBackground() {
  if (document.hidden || preloadingInFlight || preloadedItem) return;
  const targetMode = backdropMode;
  preloadingInFlight = true;
  try {
    const res = await fetchValidNextPhoto(5);
    if (res && backdropMode === targetMode) {
      preloadedItem = res.item;
      preloadedImg = res.img;
      // Prefetch GPS place name while queued so it appears immediately on crossfade (photos only)
      if (res.item && res.item.base && !isVideoItem(res.item)) {
        resolvePhotoPlaceForItem(res.item);
      }
    }
  } finally {
    preloadingInFlight = false;
  }
}

function crossfadeToItem(item, decodedRef) {
  const mySeq = ++transitionSeq;
  const nextSlotIdx = activeBgSlot === 0 ? 1 : 0;
  const prevSlotIdx = activeBgSlot;
  const incomingSlot = document.getElementById("bgSlot" + nextSlotIdx);
  const incoming = document.getElementById("bg" + nextSlotIdx);
  const incomingBlur = document.getElementById("bgBlur" + nextSlotIdx);
  const outgoingSlot = prevSlotIdx >= 0 && prevSlotIdx !== nextSlotIdx ? document.getElementById("bgSlot" + prevSlotIdx) : null;
  const outgoingImg = prevSlotIdx >= 0 && prevSlotIdx !== nextSlotIdx ? document.getElementById("bg" + prevSlotIdx) : null;
  if (!incomingSlot || !incoming) return;

  if (outgoingSlot) {
    outgoingSlot.style.transition = "none";
    outgoingSlot.style.opacity = "1";
  }

  const useContain = item && item.fit === "contain";
  const isVid = isVideoItem(item);

  // Start EXIF GPS place lookup immediately if not already cached (still photos only)
  if (item && item.base && !isVid) {
    resolvePhotoPlaceForItem(item);
  }

  const commitReveal = () => {
    if (mySeq !== transitionSeq) return;
    if (!isValidImageDims(incoming.naturalWidth, incoming.naturalHeight)) return;

    clearTimeout(cleanupTimer);
    stopSlotVideo(nextSlotIdx);

    const isPortrait = Boolean(item && item.portrait) || (backdropMode === "photos" && incoming.naturalHeight > incoming.naturalWidth);
    const allowDrift = !useContain && !isPortrait && !isVid && backdropMode !== "museum";

    incomingSlot.style.transition = "none";
    incomingSlot.style.opacity = "0";
    incomingSlot.classList.toggle("is-portrait", isPortrait);
    if (incomingBlur) {
      incomingBlur.src = isPortrait ? item.url : "";
    }
    incoming.classList.remove("drift");
    incoming.classList.toggle("fit-contain", Boolean(useContain));
    incomingSlot.style.zIndex = String(++zCounter);

    void incomingSlot.offsetWidth;

    requestAnimationFrame(() => {
      if (mySeq !== transitionSeq) return;
      incomingSlot.style.transition = "opacity 1.5s ease-in-out";
      incomingSlot.style.opacity = "1";
      if (allowDrift) incoming.classList.add("drift");

      activeBgSlot = nextSlotIdx;
      currentPhotoUrl = item.url;
      currentPhotoMeta = item;
      updatePhotoLocation(item);

      // Release outgoing video decoder before starting incoming video (outgoing still <img> holds the crossfade)
      if (prevSlotIdx >= 0 && prevSlotIdx !== nextSlotIdx) {
        stopSlotVideo(prevSlotIdx);
      }

      if (isVid) {
        startSlotVideo(nextSlotIdx, item, mySeq);
        const durMs = typeof item.durationSec === "number" && item.durationSec > 0 ? item.durationSec * 1000 : 0;
        const slideMs = durMs > SHUFFLE_MS ? Math.min(durMs, VIDEO_MAX_PLAY_MS) : SHUFFLE_MS;
        restartShuffleTimer(slideMs);
      } else {
        restartShuffleTimer();
      }

      const wash = document.getElementById("ambientWash");
      if (wash && backdropMode === "photos") {
        wash.src = item.url;
        wash.classList.add("ready");
      }

      cleanupTimer = setTimeout(() => {
        if (activeBgSlot !== nextSlotIdx) return;
        if (outgoingSlot) {
          outgoingSlot.style.transition = "none";
          outgoingSlot.style.opacity = "0";
          outgoingSlot.classList.remove("is-portrait");
        }
        if (outgoingImg) {
          outgoingImg.classList.remove("drift", "fit-contain");
        }
        decodedRef = null;
        preloadNextInBackground();
      }, 1700);
    });
  };

  incoming.onload = () => {
    incoming.onload = null;
    incoming.onerror = null;
    if (mySeq !== transitionSeq) return;
    if (typeof incoming.decode === "function") {
      incoming.decode().then(commitReveal, () => {
        if (backdropMode !== "earth") failedUrls.add(item.url);
      });
    } else {
      commitReveal();
    }
  };
  incoming.onerror = () => {
    incoming.onload = null;
    incoming.onerror = null;
    if (backdropMode !== "earth") failedUrls.add(item.url);
  };

  if (incoming.src === item.url && incoming.complete && isValidImageDims(incoming.naturalWidth, incoming.naturalHeight)) {
    incoming.onload = null;
    incoming.onerror = null;
    commitReveal();
  } else {
    incoming.src = item.url;
  }
}

function recordPhotoInHistory(item) {
  if (!item || !item.url) return;
  if (photoHistoryIdx >= 0 && photoHistoryIdx < photoHistory.length - 1) {
    photoHistory = photoHistory.slice(0, photoHistoryIdx + 1);
  }
  const last = photoHistory[photoHistory.length - 1];
  if (!last || last.url !== item.url) {
    photoHistory.push(item);
    if (photoHistory.length > 30) photoHistory.shift();
  }
  photoHistoryIdx = photoHistory.length - 1;
}

function showPhotoToast(item) {
  if (!item) return;
  const place = item.base && photoPlaceCache[item.base];
  const msg = place || item.dateLabel || item.location;
  if (msg) showToast(msg);
}

function previousWallpaper() {
  restartShuffleTimer();
  if (photoHistoryIdx > 0 && photoHistory[photoHistoryIdx - 1]) {
    photoHistoryIdx -= 1;
    const prev = photoHistory[photoHistoryIdx];
    crossfadeToItem(prev, null);
    showPhotoToast(prev);
  } else {
    showToast("Already at first photo");
  }
}

async function advanceWallpaper(manual) {
  if (manual) restartShuffleTimer();

  // If user stepped backward in history, step forward cleanly before pulling a new photo
  if (photoHistoryIdx >= 0 && photoHistoryIdx < photoHistory.length - 1) {
    photoHistoryIdx += 1;
    const nextHist = photoHistory[photoHistoryIdx];
    crossfadeToItem(nextHist, null);
    if (manual) showPhotoToast(nextHist);
    return;
  }

  if (preloadedItem && preloadedImg) {
    const item = preloadedItem;
    const ref = preloadedImg;
    preloadedItem = null;
    preloadedImg = null;
    recordPhotoInHistory(item);
    crossfadeToItem(item, ref);
    if (manual) showPhotoToast(item);
    return;
  }

  if (manual) showToast("Loading…");
  const res = await fetchValidNextPhoto(5);
  if (res) {
    recordPhotoInHistory(res.item);
    crossfadeToItem(res.item, res.img);
    if (manual) showPhotoToast(res.item);
  }
}

function restartShuffleTimer(customMs) {
  if (shuffleTimer) clearTimeout(shuffleTimer);
  if (document.hidden || slideshowPaused) {
    shuffleTimer = null;
    return;
  }
  const interval = typeof customMs === "number" && customMs >= 5000
    ? customMs
    : (backdropMode === "earth" ? EARTH_SHUFFLE_MS : SHUFFLE_MS);
  shuffleTimer = setTimeout(() => {
    shuffleTimer = null;
    if (!document.hidden && !slideshowPaused) {
      Promise.resolve(advanceWallpaper(false)).finally(() => {
        if (!shuffleTimer && !document.hidden && !slideshowPaused) {
          restartShuffleTimer();
        }
      });
    }
  }, interval);
}

function applyBackdropMode(nextMode, announce) {
  const valid = DISPLAY_MODES.find((m) => m.id === nextMode);
  if (!valid) return;
  const wasSplit = isSplitLayout();
  const changed = backdropMode !== valid.id;
  backdropMode = valid.id;
  const nowSplit = isSplitLayout();

  document.body.classList.remove("mode-landscapes", "mode-museum", "mode-earth", "mode-living", "mode-photos");
  document.body.classList.add("mode-" + backdropMode);
  document.body.classList.toggle("layout-split", nowSplit);

  const fLbl = document.getElementById("fullModeBtnLabel");
  const sLbl = document.getElementById("splitModeBtnLabel");
  if (fLbl) fLbl.textContent = valid.shortLabel;
  if (sLbl) sLbl.textContent = valid.shortLabel;

  if (wasSplit !== nowSplit) {
    focusRow = 0;
    focusCol = 0;
    renderRows(true);
    setTimeout(resizeWeatherCanvas, 720);
  }

  syncWeatherCanvas();

  if (changed) {
    stopAllSlotVideos();
    wallpaperDeck = [];
    photoHistory = [];
    photoHistoryIdx = -1;
    preloadedItem = null;
    preloadedImg = null;
    earthIdx = 0;
    restartShuffleTimer();
    if (backdropMode === "photos" && personalPhotosPool.length === 0) {
      if (announce) showToast("Loading Google Photos album…");
      refreshPersonalPhotos(true);
    } else {
      advanceWallpaper(false);
      if (announce) showToast(valid.icon + " " + valid.title + " mode");
    }
  }
}

async function refreshPersonalPhotos(advanceIfReady) {
  if (!PHOTOS_FEED_URL || PHOTOS_FEED_URL.indexOf("https://") !== 0) return;
  try {
    const resp = await fetch(PHOTOS_FEED_URL, { cache: "no-store" });
    if (!resp.ok) return;
    const data = await resp.json();
    if (!data || !data.ok) return;
    hasPersonalAlbum = Boolean(data.configured);
    personalAlbumTitle = typeof data.albumTitle === "string" ? data.albumTitle : "";
    const valid = Array.isArray(data.items)
      ? data.items.filter((x) => x && typeof x.url === "string" && x.url.indexOf("https://") === 0)
      : [];
    personalPhotosPool = valid;
    if (backdropMode === "photos") {
      if (valid.length > 0) {
        wallpaperDeck = shuffleArray(personalPhotosPool);
        preloadedItem = null;
        preloadedImg = null;
        if (advanceIfReady || activeBgSlot === -1) {
          advanceWallpaper(false);
        } else {
          preloadNextInBackground();
        }
      } else if (advanceIfReady) {
        showToast("Add Google Photos link in iPhone Settings");
      }
    }
  } catch {
    // Offline — keep existing pool
  }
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

    landscapePool = valid;
    bingLoadedCount = typeof data.bingCount === "number" ? data.bingCount : 0;
    if (backdropMode === "landscapes") {
      wallpaperDeck = shuffleArray(landscapePool);
      if (activeBgSlot === -1) {
        advanceWallpaper(false);
      } else if (!preloadedItem) {
        preloadNextInBackground();
      }
    }
  } catch {
    // Offline — keep embedded curated pool seamlessly
  }
}

/* ==================== Live Moving Mini Radar Map ==================== */
let showPlanes = true;
let lastCloudShowPlanes = null;
let lastPlanesData = null;
let planesFetchedAt = 0;
let planesTimer = null;
let planesAnimTimer = null;

function compassDirectionName(deg) {
  const dirs = ["North", "NE", "East", "SE", "South", "SW", "West", "NW"];
  const idx = Math.round((((Number(deg) || 0) % 360 + 360) % 360) / 45) % 8;
  return dirs[idx];
}

function extrapolatePosition(dxMi, dyMi, heading, speedMph, dtSec) {
  const spd = Number(speedMph) || 0;
  if (spd <= 0 || dtSec <= 0) {
    return {
      dxMi: Number(dxMi) || 0,
      dyMi: Number(dyMi) || 0,
      distMi: Math.round(Math.hypot(Number(dxMi) || 0, Number(dyMi) || 0) * 10) / 10,
    };
  }
  const rad = ((Number(heading) || 0) * Math.PI) / 180;
  const movedMi = (spd / 3600) * dtSec;
  const nx = (Number(dxMi) || 0) + Math.sin(rad) * movedMi;
  const ny = (Number(dyMi) || 0) + Math.cos(rad) * movedMi;
  return {
    dxMi: nx,
    dyMi: ny,
    distMi: Math.round(Math.hypot(nx, ny) * 10) / 10,
  };
}

function buildMiniRadarSvg(plane, blips, dtSec, clipId) {
  const liveMain = extrapolatePosition(plane.dxMi, plane.dyMi, plane.heading, plane.speedMph, dtSec);
  const dist = liveMain.distMi;
  const rangeMi = dist <= 2.2 ? 3 : dist <= 5.2 ? 6 : 12;
  const cx = 40;
  const cy = 40;
  const maxR = 31;
  const scale = maxR / rangeMi;

  function toXY(dxMi, dyMi) {
    let x = cx + (Number(dxMi) || 0) * scale;
    let y = cy - (Number(dyMi) || 0) * scale;
    const vx = x - cx;
    const vy = y - cy;
    const d = Math.hypot(vx, vy);
    if (d > maxR) {
      x = cx + (vx / d) * maxR;
      y = cy + (vy / d) * maxR;
    }
    return { x, y };
  }

  let blipsSvg = "";
  (Array.isArray(blips) ? blips : []).forEach((b) => {
    if (!b) return;
    if (Math.abs((b.dxMi || 0) - (plane.dxMi || 0)) < 0.05 && Math.abs((b.dyMi || 0) - (plane.dyMi || 0)) < 0.05) {
      return;
    }
    const lb = extrapolatePosition(b.dxMi, b.dyMi, b.heading, b.speedMph, dtSec);
    const pos = toXY(lb.dxMi, lb.dyMi);
    const rad = (((Number(b.heading) || 0) - 90) * Math.PI) / 180;
    const tx = pos.x + Math.cos(rad) * 4.5;
    const ty = pos.y + Math.sin(rad) * 4.5;
    blipsSvg +=
      '<line x1="' + pos.x.toFixed(1) + '" y1="' + pos.y.toFixed(1) + '" x2="' + tx.toFixed(1) + '" y2="' + ty.toFixed(1) + '" stroke="rgba(125,211,252,0.45)" stroke-width="1.1" stroke-linecap="round"/>' +
      '<circle cx="' + pos.x.toFixed(1) + '" cy="' + pos.y.toFixed(1) + '" r="1.7" fill="rgba(186,230,253,0.65)"/>';
  });

  const pPos = toXY(liveMain.dxMi, liveMain.dyMi);
  const hdg = Number(plane.heading) || 0;
  const rad = ((hdg - 90) * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);

  const trailX = pPos.x - ux * 12;
  const trailY = pPos.y - uy * 12;
  const tipX = pPos.x + ux * 16;
  const tipY = pPos.y + uy * 16;
  const wingAngle1 = rad + Math.PI * 0.78;
  const wingAngle2 = rad - Math.PI * 0.78;
  const w1x = tipX + Math.cos(wingAngle1) * 4.8;
  const w1y = tipY + Math.sin(wingAngle1) * 4.8;
  const w2x = tipX + Math.cos(wingAngle2) * 4.8;
  const w2y = tipY + Math.sin(wingAngle2) * 4.8;

  const svg =
    '<svg class="radar-svg" viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg">' +
      '<defs>' +
        '<clipPath id="' + clipId + '"><circle cx="40" cy="40" r="35"/></clipPath>' +
      '</defs>' +
      '<circle cx="40" cy="40" r="36" fill="rgba(4, 10, 22, 0.84)" stroke="rgba(125, 211, 252, 0.36)" stroke-width="1.2"/>' +
      '<circle cx="40" cy="40" r="18" fill="none" stroke="rgba(148, 163, 184, 0.22)" stroke-width="0.9" stroke-dasharray="2 2.5"/>' +
      '<line x1="40" y1="6" x2="40" y2="74" stroke="rgba(148, 163, 184, 0.16)" stroke-width="0.8"/>' +
      '<line x1="6" y1="40" x2="74" y2="40" stroke="rgba(148, 163, 184, 0.16)" stroke-width="0.8"/>' +
      '<text x="40" y="11.5" text-anchor="middle" fill="rgba(148, 163, 184, 0.78)" font-size="6.5" font-weight="700" font-family="system-ui,sans-serif">N</text>' +
      '<g clip-path="url(#' + clipId + ')">' +
        blipsSvg +
        '<circle cx="40" cy="40" r="7.5" fill="rgba(74, 222, 128, 0.18)"/>' +
        '<path d="M36.3 40.3 L40 36.8 L43.7 40.3 L42.7 40.3 L42.7 43.4 L37.3 43.4 L37.3 40.3 Z" fill="#4ade80" stroke="#052e16" stroke-width="0.6"/>' +
        '<line x1="' + trailX.toFixed(1) + '" y1="' + trailY.toFixed(1) + '" x2="' + pPos.x.toFixed(1) + '" y2="' + pPos.y.toFixed(1) + '" stroke="rgba(125,211,252,0.45)" stroke-width="1.3" stroke-dasharray="2 2" stroke-linecap="round"/>' +
        '<line x1="' + pPos.x.toFixed(1) + '" y1="' + pPos.y.toFixed(1) + '" x2="' + tipX.toFixed(1) + '" y2="' + tipY.toFixed(1) + '" stroke="#38bdf8" stroke-width="1.8" stroke-linecap="round"/>' +
        '<polyline points="' + w1x.toFixed(1) + ',' + w1y.toFixed(1) + ' ' + tipX.toFixed(1) + ',' + tipY.toFixed(1) + ' ' + w2x.toFixed(1) + ',' + w2y.toFixed(1) + '" fill="none" stroke="#7dd3fc" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<g transform="translate(' + pPos.x.toFixed(1) + ',' + pPos.y.toFixed(1) + ') rotate(' + hdg + ') scale(0.48) translate(-12,-12)">' +
          '<path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z" fill="#ffffff" stroke="#0c4a6e" stroke-width="0.9"/>' +
        '</g>' +
      '</g>' +
    '</svg>';

  return { svg, liveDistMi: liveMain.distMi, rangeMi };
}

function renderPlanes() {
  const dockEl = document.getElementById("dockRadar");
  const fltEl = document.getElementById("floatRadar");
  const p = showPlanes && lastPlanesData && lastPlanesData.ok ? lastPlanesData.closest : null;
  if (!p) {
    if (dockEl) dockEl.classList.remove("has-plane");
    if (fltEl) fltEl.classList.remove("has-plane");
    return;
  }

  const dtSec = planesFetchedAt ? Math.max(0, Math.min(26, (Date.now() - planesFetchedAt) / 1000)) : 0;
  const dockRadar = buildMiniRadarSvg(p, lastPlanesData.blips, dtSec, "rcDock");
  const fltRadar = buildMiniRadarSvg(p, lastPlanesData.blips, dtSec, "rcFlt");

  const flight = p.displayFlight || p.callsign || "Aircraft";
  const fromPlace = (p.originCity || p.origin || "").trim();
  const toPlace = (p.destCity || p.dest || "").trim();
  const routeStr = fromPlace && toPlace ? (fromPlace + " → " + toPlace) : "";

  const subParts = [];
  if (p.aircraft) subParts.push(p.aircraft);
  if (typeof p.altFt === "number" && p.altFt > 0) subParts.push(p.altFt.toLocaleString() + " ft");
  const subStr = subParts.join(" · ");

  const distStr = dockRadar.liveDistMi < 1 ? dockRadar.liveDistMi.toFixed(1) : String(dockRadar.liveDistMi);
  const metaParts = [distStr + " mi away", "Heading " + compassDirectionName(p.heading)];
  if (typeof p.speedMph === "number" && p.speedMph > 0) metaParts.push(p.speedMph + " mph");
  const metaStr = metaParts.join(" · ");

  const targets = [
    ["dockRadarWrap", dockRadar.svg, "dockPlaneMain", "dockPlaneRoute", "dockPlaneSub", "dockPlaneMeta"],
    ["floatRadarWrap", fltRadar.svg, "floatPlaneMain", "floatPlaneRoute", "floatPlaneSub", "floatPlaneMeta"],
  ];
  targets.forEach(([wId, svg, mId, rId, sId, mtId]) => {
    const w = document.getElementById(wId);
    const m = document.getElementById(mId);
    const r = document.getElementById(rId);
    const s = document.getElementById(sId);
    const mt = document.getElementById(mtId);
    if (w) w.innerHTML = svg;
    if (m) m.textContent = flight;
    if (r) r.textContent = routeStr;
    if (s) s.textContent = subStr;
    if (mt) mt.textContent = metaStr;
  });

  if (dockEl) dockEl.classList.add("has-plane");
  if (fltEl) fltEl.classList.add("has-plane");
}

async function refreshPlanes() {
  if (!showPlanes || document.hidden || !PLANES_URL || PLANES_URL.indexOf("https://") !== 0) return;
  try {
    const resp = await fetch(PLANES_URL, { cache: "no-store" });
    if (!resp.ok) return;
    const data = await resp.json();
    if (data && typeof data.ok === "boolean") {
      lastPlanesData = data;
      planesFetchedAt = Date.now();
      renderPlanes();
    }
  } catch {
    // Offline — keep last reading quietly
  }
}

function restartPlanesTimer() {
  if (planesTimer) clearInterval(planesTimer);
  if (planesAnimTimer) clearInterval(planesAnimTimer);
  if (document.hidden || !showPlanes) {
    planesTimer = null;
    planesAnimTimer = null;
    return;
  }
  planesTimer = setInterval(() => {
    if (!document.hidden && showPlanes) refreshPlanes();
  }, 20000);
  planesAnimTimer = setInterval(() => {
    if (!document.hidden && showPlanes && lastPlanesData && lastPlanesData.ok && lastPlanesData.closest) {
      renderPlanes();
    }
  }, 500);
}

function applyShowPlanes(nextOn, announce) {
  const on = Boolean(nextOn);
  const changed = showPlanes !== on;
  showPlanes = on;
  if (!showPlanes) {
    renderPlanes();
    restartPlanesTimer();
  } else {
    restartPlanesTimer();
    refreshPlanes();
  }
  if (changed && announce) {
    showToast(showPlanes ? "✈ Planes Overhead ON" : "✈ Planes Overhead OFF");
  }
}

async function refreshCloudPrefs(fromSync) {
  if (!TV_PREFS_URL || TV_PREFS_URL.indexOf("https://") !== 0) return;
  try {
    const resp = await fetch(TV_PREFS_URL, { cache: "no-store" });
    if (!resp.ok) return;
    const data = await resp.json();
    const m = data && typeof data.backdropMode === "string" ? data.backdropMode : "";
    if (m && (!lastCloudBackdropMode || m !== lastCloudBackdropMode)) {
      const wasInitial = !lastCloudBackdropMode;
      lastCloudBackdropMode = m;
      if (m !== backdropMode) {
        applyBackdropMode(m, !wasInitial && Boolean(fromSync));
      }
    }
    if (data && typeof data.showPlanes === "boolean") {
      if (lastCloudShowPlanes === null || data.showPlanes !== lastCloudShowPlanes) {
        const wasInitial = lastCloudShowPlanes === null;
        lastCloudShowPlanes = data.showPlanes;
        if (data.showPlanes !== showPlanes) {
          applyShowPlanes(data.showPlanes, !wasInitial && Boolean(fromSync));
        }
      }
    }
    if (data && typeof data.hasPhotosAlbum === "boolean") {
      const albumChanged = data.hasPhotosAlbum !== hasPersonalAlbum;
      hasPersonalAlbum = data.hasPhotosAlbum;
      if (hasPersonalAlbum && (albumChanged || personalPhotosPool.length === 0)) {
        refreshPersonalPhotos(backdropMode === "photos");
      } else if (!hasPersonalAlbum) {
        personalPhotosPool = [];
      }
    }
    if (data && typeof data.slideshowPaused === "boolean") {
      if (lastCloudSlideshowPaused === null || data.slideshowPaused !== lastCloudSlideshowPaused) {
        const wasInitial = lastCloudSlideshowPaused === null;
        lastCloudSlideshowPaused = data.slideshowPaused;
        if (data.slideshowPaused !== slideshowPaused) {
          slideshowPaused = data.slideshowPaused;
          restartShuffleTimer();
          syncActiveVideoPauseState();
          if (!wasInitial && fromSync) {
            showToast(slideshowPaused ? "⏸ Slideshow paused" : "▶ Slideshow resumed");
          }
        }
      }
    }
    if (data && typeof data.tvActionSeq === "number") {
      const seq = data.tvActionSeq;
      if (lastHandledTvActionSeq === null) {
        lastHandledTvActionSeq = seq;
      } else if (seq > lastHandledTvActionSeq) {
        lastHandledTvActionSeq = seq;
        const act = typeof data.tvAction === "string" ? data.tvAction : "";
        if (act === "next_photo") {
          advanceWallpaper(true);
        } else if (act === "prev_photo") {
          previousWallpaper();
        } else if (act === "frame_toggle") {
          if (modalOpen) closeModal();
          setAmbientMode(!ambientMode);
          if (!ambientMode) showToast("Frame Mode OFF");
        } else if (act === "frame_on") {
          if (modalOpen) closeModal();
          setAmbientMode(true);
        } else if (act === "frame_off") {
          setAmbientMode(false);
          showToast("Frame Mode OFF");
        }
      }
    }
  } catch {
    // Offline — keep current mode
  }
}

/* ==================== Minimal Weather ==================== */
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
  const targets = [
    document.getElementById("fullWeather"),
    document.getElementById("dockWeather"),
    document.getElementById("ambientWeather"),
  ];
  if (!w || !w.ok || typeof w.temp !== "number") {
    targets.forEach((el) => { if (el) el.innerHTML = ""; });
    return;
  }
  const icon = weatherIconSvg(w.code, w.isDay);
  const cond = w.condition ? " " + w.condition : "";
  const html = '<span class="weather-sep">·</span>' + icon + '<span>' + w.temp + '°' + cond + '</span>';
  targets.forEach((el) => { if (el) el.innerHTML = html; });
}

async function refreshWeather() {
  if (!WEATHER_URL || WEATHER_URL.indexOf("https://") !== 0) return;
  try {
    const resp = await fetch(WEATHER_URL, { cache: "no-store" });
    if (!resp.ok) return;
    const data = await resp.json();
    if (data && data.ok) {
      const prevMood = deriveWeatherMood();
      lastWeatherData = data;
      renderWeather(data);
      const nextMood = deriveWeatherMood();
      if (backdropMode === "living") {
        syncWeatherCanvas();
        if (prevMood !== nextMood) {
          wallpaperDeck = [];
          preloadedItem = null;
          preloadedImg = null;
          advanceWallpaper(false);
        }
      }
    }
  } catch {
    // Offline — keep last reading or hide gracefully
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    clearTimeout(ambientIdleTimer);
    if (shuffleTimer) { clearTimeout(shuffleTimer); shuffleTimer = null; }
    if (planesTimer) { clearInterval(planesTimer); planesTimer = null; }
    if (planesAnimTimer) { clearInterval(planesAnimTimer); planesAnimTimer = null; }
    stopAllSlotVideos();
    syncWeatherCanvas();
  } else {
    const awayMs = hiddenAt ? Date.now() - hiddenAt : 0;
    hiddenAt = 0;
    setAmbientMode(false);
    if (awayMs >= 8000) {
      advanceWallpaper(false);
    } else {
      if (activeBgSlot >= 0 && isVideoItem(currentPhotoMeta) && !slideshowPaused) {
        startSlotVideo(activeBgSlot, currentPhotoMeta, transitionSeq);
      }
      if (activeBgSlot >= 0 && !preloadedItem) {
        preloadNextInBackground();
      }
    }
    restartShuffleTimer();
    restartPlanesTimer();
    if (showPlanes) refreshPlanes();
    resetAmbientTimer();
    syncWeatherCanvas();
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
  ["fullClock", "dockClock", "ambientClock"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.textContent = timeStr;
  });
  ["fullDate", "dockDate", "ambientDate"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.textContent = dateStr;
  });
}
updateClock();
setInterval(updateClock, 15000);

function tintGlass(hex) {
  const rgb = hexToRgbTuple(hex);
  return "linear-gradient(135deg, rgba(" + rgb + ",0.65) 0%, rgba(10,15,28,0.85) 100%)";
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

const GAMEPAD_SVG = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><line x1="6" y1="12" x2="10" y2="12"/><line x1="8" y1="10" x2="8" y2="14"/><line x1="15" y1="13" x2="15.01" y2="13"/><line x1="18" y1="11" x2="18.01" y2="11"/><rect x="2" y="6" width="20" height="12" rx="6"/></svg>';
const HDMI_SVG = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="15" rx="2"/><polyline points="17 2 12 7 7 2"/></svg>';
const CHEVRON_SVG = '<svg class="app-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>';

function renderRows(force) {
  const visInputs = getVisibleInputs();
  const split = isSplitLayout();
  const gridKey = JSON.stringify({ split, apps: state.apps, visInputs });
  if (!force && gridKey === lastGridKey) return;
  lastGridKey = gridKey;

  const nextRows = [];

  if (split) {
    // ===== SPLIT VIEW (My Google Photos): Vertical Dock Rows =====
    const appsRowEl = document.getElementById("splitAppsRow");
    appsRowEl.innerHTML = "";
    (state.apps || []).forEach((app) => {
      const card = document.createElement("div");
      card.className = "app-row-card";
      card._glowRgb = appBrandGlowRgb(app);
      card._isSidebarItem = true;

      const thumb = document.createElement("div");
      thumb.className = "app-thumb";
      if (app.bannerDataUri) {
        const img = document.createElement("img");
        img.className = "app-banner";
        img.src = app.bannerDataUri;
        thumb.appendChild(img);
      } else if (app.iconDataUri) {
        thumb.style.background = tintGlass(app.color);
        const img = document.createElement("img");
        img.className = "app-icon";
        img.src = app.iconDataUri;
        thumb.appendChild(img);
      } else {
        thumb.style.background = tintGlass(app.color);
        const mono = document.createElement("div");
        mono.className = "app-monogram";
        mono.textContent = (app.name || "?").slice(0, 1).toUpperCase();
        thumb.appendChild(mono);
      }

      const name = document.createElement("div");
      name.className = "app-name";
      name.textContent = app.name;

      card.appendChild(thumb);
      card.appendChild(name);
      card.insertAdjacentHTML("beforeend", CHEVRON_SVG);
      card._onActivate = () => {
        showToast("Opening " + app.name + "…");
        if (bridge) bridge.launchApp(app.pkg);
      };
      card.onclick = () => card._onActivate();
      appsRowEl.appendChild(card);
      nextRows.push([card]);
    });

    const inputsRowEl = document.getElementById("splitInputsRow");
    inputsRowEl.innerHTML = "";
    if (visInputs.length === 0) {
      const card = document.createElement("div");
      card.className = "dock-input-card";
      card._glowRgb = "56, 189, 248";
      card._isSidebarItem = true;
      card.innerHTML = '<div class="input-glyph">' + HDMI_SVG + '</div><div class="input-meta"><div class="input-title">Sync LG Inputs</div><div class="input-sub">Tap to refresh HDMI</div></div>';
      card._onActivate = () => {
        showToast("Syncing LG HDMI inputs…");
        if (bridge) bridge.refreshInputs();
      };
      card.onclick = () => card._onActivate();
      inputsRowEl.appendChild(card);
      nextRows.push([card]);
    } else {
      visInputs.forEach((inp) => {
        const card = document.createElement("div");
        card.className = "dock-input-card";
        card._glowRgb = inp.isGame ? "99, 102, 241" : "56, 189, 248";
        card._isSidebarItem = true;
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
        nextRows.push([card]);
      });
    }

    const utilRow1Nodes = Array.from(document.querySelectorAll("#splitUtilRow1 .util-btn"));
    const utilRow2Nodes = Array.from(document.querySelectorAll("#splitUtilRow2 .util-btn"));
    [...utilRow1Nodes, ...utilRow2Nodes].forEach((btn) => {
      btn._glowRgb = "56, 189, 248";
      btn._onActivate = () => handleUtility(btn.dataset.action);
      btn.onclick = () => btn._onActivate();
    });
    nextRows.push(utilRow1Nodes);
    nextRows.push(utilRow2Nodes);
  } else {
    // ===== FULL-BLEED (Landscapes, Museum, Live Earth, Living Sky): Horizontal Shelf Rows =====
    const appsRowEl = document.getElementById("fullAppsRow");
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
    if (appNodes.length) nextRows.push(appNodes);

    const inputsRowEl = document.getElementById("fullInputsRow");
    inputsRowEl.innerHTML = "";
    const inputNodes = [];
    if (visInputs.length === 0) {
      const card = document.createElement("div");
      card.className = "full-input-card";
      card._glowRgb = "56, 189, 248";
      card.innerHTML = '<div class="input-glyph">' + HDMI_SVG + '</div><div class="input-meta"><div class="input-title">Sync LG Inputs</div><div class="input-sub">Tap to refresh HDMI</div></div>';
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
        card.className = "full-input-card";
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
    nextRows.push(inputNodes);

    const utilNodes = Array.from(document.querySelectorAll("#fullUtilRow .full-util-btn"));
    utilNodes.forEach((btn) => {
      btn._glowRgb = "56, 189, 248";
      btn._onActivate = () => handleUtility(btn.dataset.action);
      btn.onclick = () => btn._onActivate();
    });
    nextRows.push(utilNodes);
  }

  rows = nextRows;
  focusRow = Math.min(focusRow, Math.max(0, rows.length - 1));
  focusCol = Math.min(focusCol, Math.max(0, (rows[focusRow] || []).length - 1));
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
  if (action === "mode") {
    openModeModal();
  } else if (action === "ambient") {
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

function openModeModal() {
  clearTimeout(ambientIdleTimer);
  document.getElementById("modalTitle").textContent = "Display Mode";
  const body = document.getElementById("modalBody");
  body.innerHTML = "";

  const grid = document.createElement("div");
  grid.className = "mode-grid";
  modalItems = [];
  let activeIdx = 0;

  DISPLAY_MODES.forEach((m, idx) => {
    const isAct = m.id === backdropMode;
    if (isAct) activeIdx = idx;

    const card = document.createElement("div");
    card.className = "mode-card" + (isAct ? " active" : "");
    if (m.spanFull) card.style.gridColumn = "1 / -1";
    card.innerHTML =
      '<div class="mode-card-top">' +
        '<div class="mode-card-title"><span>' + m.icon + '</span><span>' + m.title + '</span></div>' +
        (isAct ? '<span class="mode-card-badge">Active</span>' : '') +
      '</div>' +
      '<div class="mode-card-desc">' + m.desc + '</div>';
    card._onActivate = () => {
      closeModal();
      applyBackdropMode(m.id, true);
    };
    card.onclick = () => card._onActivate();
    grid.appendChild(card);
    modalItems.push(card);
  });
  body.appendChild(grid);

  const actions = document.getElementById("modalActions");
  actions.innerHTML = "";
  const planesBtn = makeModalBtn("✈ Planes Overhead: " + (showPlanes ? "ON" : "OFF"), () => {
    closeModal();
    applyShowPlanes(!showPlanes, true);
  });
  const closeBtn = makeModalBtn("Close", closeModal);
  actions.appendChild(planesBtn);
  actions.appendChild(closeBtn);
  modalItems.push(planesBtn, closeBtn);

  modalOpen = true;
  modalIdx = activeIdx;
  document.getElementById("modalBg").classList.add("open");
  applyModalFocus();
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
  const curPool = getActivePool();
  const curPlace = currentPhotoMeta && currentPhotoMeta.base && photoPlaceCache[currentPhotoMeta.base];
  const curLabel = curPlace || (currentPhotoMeta && (currentPhotoMeta.dateLabel || currentPhotoMeta.location)) || "Photo";
  const wpInfo = currentPhotoMeta
    ? (curLabel + " (" + curPool.length + " in " + backdropMode + ")")
    : ("Loading (" + curPool.length + " in " + backdropMode + ")");
  const nextInfo = preloadedItem ? ("Ready: " + (preloadedItem.dateLabel || preloadedItem.location || "Photo")) : "Preloading…";
  const weatherInfo = lastWeatherData && lastWeatherData.ok
    ? (lastWeatherData.temp + "°" + lastWeatherData.unit + " " + lastWeatherData.condition + (lastWeatherData.city ? " (" + lastWeatherData.city + ")" : ""))
    : "Unavailable";
  pre.textContent =
    "Cloud: " + (state.cloudConnected ? "Connected" : "Offline") +
    " | LG TV: " + (state.lgReady ? "Ready" : state.lgState) +
    " | Accessibility: " + (state.a11yConnected ? "ON" : "OFF") +
    "\\nHome Override: " + (state.overrideHome ? "ON" : "Paused") +
    " | LG IP: " + (state.lgIp || "(not set)") +
    "\\nDisplay Mode: " + backdropMode + " (" + (isSplitLayout() ? "Split View" : "Full-Bleed") + ") | Weather: " + weatherInfo +
    "\\nNow Showing: " + wpInfo +
    "\\nNext Up: " + nextInfo + (lastPhotoError ? (" | Last skip: " + lastPhotoError) : "") +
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

  // In full-screen Frame mode: Right arrow skips to next photo; any other key returns!
  if (ambientMode) {
    if (k === "ArrowRight") {
      advanceWallpaper(true);
    } else {
      setAmbientMode(false);
    }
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

  const curRow = rows[focusRow] || [];
  const curNode = curRow[focusCol];

  if (k === "ArrowRight") {
    if (curRow.length > 1 && focusCol < curRow.length - 1) {
      focusCol += 1;
      applyFocus();
    } else if (curNode && curNode._isSidebarItem) {
      setAmbientMode(true);
    }
  } else if (k === "ArrowLeft") {
    if (focusCol > 0) {
      focusCol -= 1;
      applyFocus();
    }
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
    if (curNode && curNode._onActivate) curNode._onActivate();
  }
});

let lastCloudConnected = false;
let lastWeatherFetchAt = 0;
let lastPrefsFetchAt = 0;
let trailingPrefsTimer = null;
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
  renderRows(false);
  if (lastCloudConnected && (!wasConnected || !currentPhotoUrl || bingLoadedCount === 0)) {
    refreshWallpaperFeed();
    if (!currentPhotoUrl) advanceWallpaper(false);
  }
  const now = Date.now();
  if (lastCloudConnected) {
    const elapsed = now - lastPrefsFetchAt;
    if (elapsed > 150) {
      lastPrefsFetchAt = now;
      clearTimeout(trailingPrefsTimer);
      trailingPrefsTimer = null;
      refreshCloudPrefs(true);
    } else if (!trailingPrefsTimer) {
      trailingPrefsTimer = setTimeout(() => {
        trailingPrefsTimer = null;
        lastPrefsFetchAt = Date.now();
        refreshCloudPrefs(true);
      }, 180);
    }
  }
  if (lastCloudConnected && now - lastWeatherFetchAt > 15000) {
    lastWeatherFetchAt = now;
    refreshWeather();
  }
};

function pullState() {
  if (!bridge) {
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
  renderRows(false);
}

pullState();
document.body.classList.add("mode-landscapes");
advanceWallpaper(false);
restartShuffleTimer();
restartPlanesTimer();
resetAmbientTimer();
refreshWallpaperFeed();
refreshPersonalPhotos(false);
refreshWeather();
refreshPlanes();
refreshCloudPrefs(false);
lastWeatherFetchAt = Date.now();
lastPrefsFetchAt = Date.now();
setInterval(refreshWallpaperFeed, 6 * 60 * 60 * 1000);
setInterval(() => refreshPersonalPhotos(false), 30 * 60 * 1000);
setInterval(refreshWeather, 20 * 60 * 1000);
</script>
</body>
</html>`;

export const TV_HOME_VERSION = computeVersionHash(
  RAW_TV_HOME_HTML +
    EMBEDDED_CURATED_JSON +
    EMBEDDED_MUSEUM_JSON +
    EMBEDDED_EARTH_JSON +
    EMBEDDED_MOOD_JSON +
    TV_HOME_UPDATED
);

export function renderTvHomeHtml(workerOrigin: string, photosToken = "", feedsToken = ""): string {
  const safeOrigin = workerOrigin.replace(/\/+$/, "");
  const feedUrl = safeOrigin ? `${safeOrigin}/wallpapers.json` : "";
  const weatherUrl = safeOrigin && feedsToken ? `${safeOrigin}/weather.json?k=${encodeURIComponent(feedsToken)}` : "";
  const prefsUrl = safeOrigin ? `${safeOrigin}/tv-prefs.json` : "";
  const planesUrl = safeOrigin && feedsToken ? `${safeOrigin}/planes.json?k=${encodeURIComponent(feedsToken)}` : "";
  const photosUrl = safeOrigin && photosToken ? `${safeOrigin}/my-photos.json?k=${encodeURIComponent(photosToken)}` : "";
  const photoMetaUrl = safeOrigin && photosToken ? `${safeOrigin}/my-photo-meta.json?k=${encodeURIComponent(photosToken)}` : "";
  return RAW_TV_HOME_HTML
    .replace(/__TV_HOME_VER__/g, () => TV_HOME_VERSION)
    .replace(/__TV_HOME_UPDATED__/g, () => TV_HOME_UPDATED)
    .replace(/__WALLPAPER_FEED_URL__/g, () => feedUrl)
    .replace(/__WEATHER_URL__/g, () => weatherUrl)
    .replace(/__TV_PREFS_URL__/g, () => prefsUrl)
    .replace(/__PLANES_URL__/g, () => planesUrl)
    .replace(/__PHOTOS_FEED_URL__/g, () => photosUrl)
    .replace(/__PHOTO_META_URL__/g, () => photoMetaUrl)
    .replace(/__EMBEDDED_CURATED_JSON__/g, () => EMBEDDED_CURATED_JSON)
    .replace(/__EMBEDDED_MUSEUM_JSON__/g, () => EMBEDDED_MUSEUM_JSON)
    .replace(/__EMBEDDED_EARTH_JSON__/g, () => EMBEDDED_EARTH_JSON)
    .replace(/__EMBEDDED_MOOD_JSON__/g, () => EMBEDDED_MOOD_JSON);
}
