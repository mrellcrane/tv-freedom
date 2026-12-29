/**
 * Cloud-served, offline-cached 10-foot TV Home Screen for the Onn 4K Plus.
 *
 * 4 Selectable Display Modes (switchable from TV Home Screen OR iPhone Remote):
 *  1. Landscapes  — 2560x1440 Bing UHD + curated scenic photography (location-only caption)
 *  2. Museum Art  — 18 verified Art Institute of Chicago masterpieces in a gallery mat frame
 *  3. Live Earth  — Real-time NOAA GOES-18 & GOES-19 satellite views of Planet Earth from orbit
 *  4. Living Sky  — Real-weather & time-of-day reactive photography + subtle animated atmosphere
 *
 * Plus:
 *  - Bulletproof off-DOM preloaded monotonic z-index crossfades (zero black flash)
 *  - Auto-entering Ambient Photo Frame mode (60s idle, Back, Up from top row, or Frame button)
 *  - Minimal edge-cached local weather + Dynamic brand-colored focus glow
 */

import { LIVE_EARTH_VIEWS, MOOD_LANDSCAPES, MUSEUM_ARTWORKS } from "./backdrops";
import { CURATED_WALLPAPERS } from "./wallpapers";

/** Update this timestamp whenever deploying a new TV Home UI (version hash updates automatically). */
export const TV_HOME_UPDATED = "Dec 28, 6:45 PM";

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
      transition: background 0.6s ease;
    }

    /* Museum Gallery wall backdrop */
    body.mode-museum {
      background: radial-gradient(ellipse at 50% 24%, #2b2620 0%, #171410 62%, #0b0a08 100%);
    }

    /* Live Earth pure OLED deep space backdrop */
    body.mode-earth {
      background: #000000;
    }

    /* Subtle starfield visible only in Live Earth mode */
    .space-stars {
      position: fixed;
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
    body.mode-earth .space-stars {
      opacity: 1;
    }

    /* Full-bleed monotonically layered wallpaper stage (zero black flash) */
    .bg-stage {
      position: fixed;
      inset: 0;
      z-index: 0;
      overflow: hidden;
      background: transparent;
      transition: inset 0.65s cubic-bezier(0.22, 1, 0.36, 1), border-width 0.65s ease, box-shadow 0.65s ease, border-radius 0.65s ease;
    }

    /* Samsung Frame TV / Gallery Mat styling for Museum Art mode */
    body.mode-museum .bg-stage {
      inset: 14px 20px;
      border: 9px solid #ece6da;
      border-radius: 3px;
      box-shadow:
        0 14px 48px rgba(0, 0, 0, 0.78),
        0 0 0 1.5px rgba(20, 17, 13, 0.85),
        inset 0 0 22px rgba(0, 0, 0, 0.45);
    }
    body.mode-museum.ambient .bg-stage {
      inset: 22px 34px;
      border-width: 14px;
    }
    /* Subtle inner gallery shadow over artwork */
    .museum-bezel {
      position: absolute;
      inset: 0;
      z-index: 999999;
      pointer-events: none;
      opacity: 0;
      box-shadow: inset 0 0 20px rgba(0, 0, 0, 0.42), inset 0 2px 6px rgba(0, 0, 0, 0.35);
      transition: opacity 0.6s ease;
    }
    body.mode-museum .museum-bezel {
      opacity: 1;
    }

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
    .bg-slot.is-portrait .bg-blur {
      display: block;
    }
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
      transition: object-position 0.65s ease;
    }
    .bg-slot.is-portrait .bg-img {
      object-fit: contain;
      padding: 10px 0 10px;
      filter: drop-shadow(0 16px 42px rgba(0, 0, 0, 0.72));
    }
    .bg-img.fit-contain {
      object-fit: contain;
      padding: 8px 0 42px;
    }
    body.ambient .bg-img.fit-contain {
      padding: 18px 0 24px;
    }
    .bg-img.drift {
      animation: kenBurns 38s linear forwards;
    }
    @keyframes kenBurns {
      from { transform: translate3d(0, 0, 0) scale(1.0); }
      to { transform: translate3d(0, 0, 0) scale(1.042); }
    }

    /* Living Sky atmospheric weather canvas (active only in mode-living) */
    #weatherCanvas {
      position: fixed;
      inset: 0;
      width: 100vw;
      height: 100vh;
      z-index: 1;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.8s ease;
    }
    body.mode-living #weatherCanvas {
      opacity: 1;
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
    body.mode-earth .bg-scrim {
      background:
        linear-gradient(
          180deg,
          rgba(0, 0, 0, 0.15) 0%,
          rgba(0, 0, 0, 0.0) 35%,
          rgba(0, 0, 0, 0.36) 72%,
          rgba(0, 0, 0, 0.72) 100%
        );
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
          rgba(4, 8, 18, 0.58) 100%
        );
      transition: opacity 0.85s ease;
    }
    body.mode-museum.ambient .ambient-scrim {
      inset: 22px 34px;
      margin: 14px;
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
      padding: 24px 40px 20px;
      display: flex;
      flex-direction: column;
      transition: opacity 0.75s cubic-bezier(0.22, 1, 0.36, 1), transform 0.75s cubic-bezier(0.22, 1, 0.36, 1);
    }
    body.mode-museum .screen {
      padding: 32px 46px 28px;
    }
    body.ambient .screen {
      opacity: 0;
      transform: translate3d(0, 18px, 0);
      pointer-events: none;
    }

    /* Minimal top bar */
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
      text-shadow: 0 2px 12px rgba(0, 0, 0, 0.82);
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
      text-shadow: 0 2px 18px rgba(0, 0, 0, 0.72);
    }
    .meta-sub {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-top: 4px;
      font-size: 12px;
      font-weight: 500;
      color: rgba(241, 245, 249, 0.86);
      letter-spacing: 0.02em;
      text-shadow: 0 1px 10px rgba(0, 0, 0, 0.85);
    }
    .weather-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      color: rgba(255, 255, 255, 0.94);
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
      filter: drop-shadow(0 1px 4px rgba(0, 0, 0, 0.65));
    }

    /* Open upper-canvas breathing room so artwork / planet / landscape shines through */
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
      font-size: 12.5px;
      font-weight: 700;
      letter-spacing: 0.04em;
      color: rgba(248, 250, 252, 0.92);
      text-shadow: 0 2px 10px rgba(0, 0, 0, 0.88);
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
      padding: 11px 16px 11px;
      margin: 0 -14px;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .row-scroll::-webkit-scrollbar { display: none; }

    /* Sleek 16:9 floating app banner cards with dynamic brand focus glow */
    .app-slot {
      flex: 0 0 200px;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 7px;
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
      color: rgba(248, 250, 252, 0.74);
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

    /* Frosted Glass HDMI Input Cards */
    .input-card {
      flex: 0 0 auto;
      min-width: 220px;
      height: 62px;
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

    /* Bottom utility bar + clean photo location & version (never clipped) */
    .bottom-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-top: 6px;
      min-width: 0;
    }
    .util-row {
      display: flex;
      align-items: center;
      gap: 7px;
      padding: 4px 2px;
      flex: 0 0 auto;
    }
    .util-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 7px 11px;
      border-radius: 999px;
      background: rgba(8, 13, 24, 0.54);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      border: 1.5px solid rgba(255, 255, 255, 0.15);
      color: rgba(241, 245, 249, 0.90);
      font-size: 11.5px;
      font-weight: 600;
      outline: none;
      cursor: pointer;
      white-space: nowrap;
      transition: transform 0.14s ease, border-color 0.14s ease, background 0.14s ease, color 0.14s ease, box-shadow 0.18s ease;
    }
    .util-btn svg {
      width: 12.5px;
      height: 12.5px;
      opacity: 0.90;
      flex: 0 0 auto;
    }
    .util-btn.focused {
      transform: scale(1.06);
      background: rgba(24, 36, 58, 0.90);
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
    .photo-location.empty {
      visibility: hidden;
    }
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
    body.mode-earth .live-dot {
      display: inline-block;
    }
    body.mode-earth .loc-pin-icon {
      display: none;
    }
    @keyframes pulseLive {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.45; transform: scale(0.85); }
    }
    .ver-tag {
      font-size: 9.5px;
      font-family: ui-monospace, "SFMono-Regular", Menlo, monospace;
      color: rgba(203, 213, 225, 0.72);
      white-space: nowrap;
    }

    /* Ambient Photo Frame HUD (visible only in body.ambient) */
    .ambient-hud {
      position: fixed;
      left: 44px;
      right: 44px;
      bottom: 32px;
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
    body.mode-museum.ambient .ambient-hud {
      left: 62px;
      right: 62px;
      bottom: 48px;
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
      text-shadow: 0 3px 22px rgba(0, 0, 0, 0.76);
    }
    .ambient-meta {
      display: flex;
      align-items: center;
      gap: 9px;
      font-size: 13.5px;
      font-weight: 500;
      color: rgba(241, 245, 249, 0.90);
      text-shadow: 0 2px 12px rgba(0, 0, 0, 0.88);
    }
    .ambient-right-wrap {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 2px;
      max-width: 48vw;
      text-align: right;
    }
    .ambient-right {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      max-width: 100%;
      font-size: 13.5px;
      font-weight: 500;
      color: rgba(248, 250, 252, 0.92);
      text-shadow: 0 2px 14px rgba(0, 0, 0, 0.92);
    }
    .ambient-right svg {
      width: 13.5px;
      height: 13.5px;
      flex: 0 0 auto;
      opacity: 0.86;
    }
    .ambient-right.empty {
      visibility: hidden;
    }
    .ambient-sub {
      font-size: 11px;
      color: rgba(226, 232, 240, 0.72);
      text-shadow: 0 1px 10px rgba(0, 0, 0, 0.9);
    }
    .ambient-sub:empty {
      display: none;
    }

    /* Live "Planes Overhead" floating top-center glass radar card (Home & Ambient) */
    .planes-pill {
      position: fixed;
      top: 18px;
      left: 50%;
      transform: translate3d(-50%, -8px, 0);
      z-index: 4;
      display: inline-flex;
      align-items: center;
      gap: 12px;
      padding: 7px 16px 7px 9px;
      border-radius: 20px;
      background: rgba(8, 13, 24, 0.62);
      backdrop-filter: blur(18px);
      -webkit-backdrop-filter: blur(18px);
      border: 1px solid rgba(255, 255, 255, 0.16);
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.54);
      opacity: 0;
      pointer-events: none;
      max-width: 60vw;
      transition: opacity 0.55s ease, transform 0.55s cubic-bezier(0.22, 1, 0.36, 1), top 0.5s ease;
    }
    .planes-pill.visible {
      opacity: 1;
      transform: translate3d(-50%, 0, 0);
    }
    body.ambient .planes-pill.visible {
      opacity: 0.88;
    }
    body.mode-museum .planes-pill {
      top: 30px;
    }
    body.mode-museum.ambient .planes-pill {
      top: 42px;
    }
    .radar-wrap {
      width: 60px;
      height: 60px;
      flex: 0 0 60px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .radar-svg {
      width: 60px;
      height: 60px;
      display: block;
      filter: drop-shadow(0 2px 8px rgba(0, 0, 0, 0.5));
    }
    .plane-text {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .plane-main {
      font-size: 12.5px;
      font-weight: 700;
      color: rgba(248, 250, 252, 0.97);
      letter-spacing: 0.01em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .plane-route {
      color: #7dd3fc;
      font-weight: 700;
    }
    .plane-sub {
      font-size: 10.5px;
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

    /* Overlay Modal (Mode Picker / All Apps / Status) */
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
      background: rgba(30, 58, 95, 0.94);
      border-color: var(--focus-ring);
      color: #ffffff;
    }
    .modal-pkg { font-size: 11.5px; color: var(--muted); font-weight: 400; }

    /* 2x2 Display Mode Picker Cards */
    .mode-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      padding: 4px 2px;
    }
    .mode-card {
      padding: 15px 16px;
      border-radius: 16px;
      background: rgba(30, 41, 59, 0.72);
      border: 2px solid rgba(255, 255, 255, 0.10);
      display: flex;
      flex-direction: column;
      gap: 6px;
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
      font-size: 16px;
      font-weight: 700;
      color: #ffffff;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .mode-card-badge {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      padding: 3px 8px;
      border-radius: 999px;
      background: rgba(56, 189, 248, 0.22);
      color: #7dd3fc;
      border: 1px solid rgba(56, 189, 248, 0.45);
    }
    .mode-card-desc {
      font-size: 12px;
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
  <div class="space-stars"></div>
  <div id="bgStage" class="bg-stage">
    <div id="bgSlot0" class="bg-slot">
      <img id="bgBlur0" class="bg-blur" alt="" decoding="async" referrerpolicy="no-referrer" />
      <img id="bg0" class="bg-img" alt="" decoding="async" referrerpolicy="no-referrer" />
    </div>
    <div id="bgSlot1" class="bg-slot">
      <img id="bgBlur1" class="bg-blur" alt="" decoding="async" referrerpolicy="no-referrer" />
      <img id="bg1" class="bg-img" alt="" decoding="async" referrerpolicy="no-referrer" />
    </div>
    <div class="museum-bezel"></div>
  </div>
  <canvas id="weatherCanvas"></canvas>
  <div class="bg-scrim"></div>
  <div class="ambient-scrim"></div>
  <div class="brand-aura"></div>

  <div class="screen">
    <div class="topbar">
      <div class="brand-group">
        <div class="brand">TV Freedom</div>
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
          <div id="modeBtn" class="util-btn" data-action="mode">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/></svg>
            <span id="modeBtnLabel">Landscapes</span>
          </div>
          <div class="util-btn" data-action="ambient">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
            Frame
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
            Apps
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
            <span class="live-dot"></span>
            <svg class="loc-pin-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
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
    <div class="ambient-right-wrap">
      <div id="ambientLocation" class="ambient-right empty">
        <span class="live-dot"></span>
        <svg class="loc-pin-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
        <span id="ambientLocationText" class="photo-location-text"></span>
      </div>
      <div id="ambientSub" class="ambient-sub"></div>
    </div>
  </div>

  <!-- Live Planes Overhead Floating Radar Card -->
  <div id="planesPill" class="planes-pill">
    <div id="radarWrap" class="radar-wrap"></div>
    <div class="plane-text">
      <div id="planeMain" class="plane-main"></div>
      <div id="planeSub" class="plane-sub"></div>
      <div id="planeMeta" class="plane-meta"></div>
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
    desc: "Ultra-crisp 2560×1440 photography from around the world with clean geographic locations.",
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
    desc: "Shuffles your shared Google Photos album with smart ambient framing for vertical photos.",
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

/* ==================== Display Mode State ==================== */
let backdropMode = "landscapes";
let lastCloudBackdropMode = "";
let landscapePool = FALLBACK_WALLPAPERS.slice();
let bingLoadedCount = 0;
let lastWeatherData = null;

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
  const w = Math.max(640, window.innerWidth || 960);
  const h = Math.max(360, window.innerHeight || 540);
  if (weatherCanvas.width !== w || weatherCanvas.height !== h) {
    weatherCanvas.width = w;
    weatherCanvas.height = h;
  }
}

function initWeatherParticles(mood) {
  weatherEffectType = mood;
  weatherParticles = [];
  resizeWeatherCanvas();
  const W = weatherCanvas ? weatherCanvas.width : 960;
  const H = weatherCanvas ? weatherCanvas.height : 540;

  if (mood === "rain") {
    for (let i = 0; i < 62; i++) {
      weatherParticles.push({
        x: Math.random() * W,
        y: Math.random() * H,
        len: 14 + Math.random() * 20,
        speed: 8 + Math.random() * 7,
        alpha: 0.14 + Math.random() * 0.22,
      });
    }
  } else if (mood === "snow") {
    for (let i = 0; i < 54; i++) {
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
    for (let i = 0; i < 55; i++) {
      weatherParticles.push({
        x: Math.random() * W,
        y: Math.random() * (H * 0.62),
        r: 0.7 + Math.random() * 1.4,
        phase: Math.random() * Math.PI * 2,
        speed: 0.015 + Math.random() * 0.025,
      });
    }
  } else if (mood === "cloudy") {
    for (let i = 0; i < 6; i++) {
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
    // Clear sunny day: subtle floating warm dust/light motes
    for (let i = 0; i < 28; i++) {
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
  // Cap around ~30fps so Onn GPU stays cool and butter-smooth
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

window.addEventListener("resize", () => {
  if (backdropMode === "living") initWeatherParticles(deriveWeatherMood());
});

/* ==================== Bulletproof Multi-Mode Backdrop Engine ==================== */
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

let personalPhotosPool = [];
let personalAlbumTitle = "";
let hasPersonalAlbum = false;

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

function updatePhotoLocation(item) {
  let loc = item && typeof item.location === "string" ? item.location.trim() : "";
  let sub = "";
  if (backdropMode === "museum" && item && item.museum) {
    sub = item.museum;
  } else if (backdropMode === "living" && loc) {
    const cond = lastWeatherData && lastWeatherData.ok && lastWeatherData.condition
      ? lastWeatherData.condition
      : deriveWeatherMood();
    sub = "Living Sky · " + cond;
  } else if (backdropMode === "photos" && personalPhotosPool.length) {
    sub = personalPhotosPool.length + " photos";
  }

  const el = document.getElementById("photoLocation");
  const txt = document.getElementById("photoLocationText");
  const aEl = document.getElementById("ambientLocation");
  const aTxt = document.getElementById("ambientLocationText");
  const aSub = document.getElementById("ambientSub");
  if (txt) txt.textContent = loc;
  if (el) el.classList.toggle("empty", !loc);
  if (aTxt) aTxt.textContent = loc;
  if (aEl) aEl.classList.toggle("empty", !loc);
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

  const commitReveal = () => {
    if (mySeq !== transitionSeq) return;
    if (!isValidImageDims(incoming.naturalWidth, incoming.naturalHeight)) return;

    clearTimeout(cleanupTimer);

    const isPortrait = Boolean(item && item.portrait) || (backdropMode === "photos" && incoming.naturalHeight > incoming.naturalWidth);
    const allowDrift = !useContain && !isPortrait && backdropMode !== "museum";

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

  if (manual) showToast("Loading…");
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
  const interval = backdropMode === "earth" ? EARTH_SHUFFLE_MS : SHUFFLE_MS;
  shuffleTimer = setInterval(() => {
    if (!document.hidden) advanceWallpaper(false);
  }, interval);
}

function applyBackdropMode(nextMode, announce) {
  const valid = DISPLAY_MODES.find((m) => m.id === nextMode);
  if (!valid) return;
  const changed = backdropMode !== valid.id;
  backdropMode = valid.id;

  document.body.classList.remove("mode-landscapes", "mode-museum", "mode-earth", "mode-living", "mode-photos");
  document.body.classList.add("mode-" + backdropMode);

  const lbl = document.getElementById("modeBtnLabel");
  if (lbl) lbl.textContent = valid.shortLabel;

  syncWeatherCanvas();

  if (changed) {
    wallpaperDeck = [];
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
    // Offline — keep existing photos pool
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

let showPlanes = true;
let lastCloudShowPlanes = null;
let lastPlanesData = null;
let planesFetchedAt = 0;
let planesTimer = null;
let planesAnimTimer = null;

function escText(s) {
  return String(s || "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
}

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

function buildMiniRadarSvg(plane, blips, dtSec) {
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

  // Nearby secondary traffic blips (also dead-reckoned live!)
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

  // Highlighted closest plane live position, trail behind, and forward heading vector + arrow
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
        '<clipPath id="radarClip"><circle cx="40" cy="40" r="35"/></clipPath>' +
      '</defs>' +
      '<circle cx="40" cy="40" r="36" fill="rgba(4, 10, 22, 0.78)" stroke="rgba(125, 211, 252, 0.36)" stroke-width="1.2"/>' +
      '<circle cx="40" cy="40" r="18" fill="none" stroke="rgba(148, 163, 184, 0.22)" stroke-width="0.9" stroke-dasharray="2 2.5"/>' +
      '<line x1="40" y1="6" x2="40" y2="74" stroke="rgba(148, 163, 184, 0.16)" stroke-width="0.8"/>' +
      '<line x1="6" y1="40" x2="74" y2="40" stroke="rgba(148, 163, 184, 0.16)" stroke-width="0.8"/>' +
      '<text x="40" y="11.5" text-anchor="middle" fill="rgba(148, 163, 184, 0.78)" font-size="6.5" font-weight="700" font-family="system-ui,sans-serif">N</text>' +
      '<g clip-path="url(#radarClip)">' +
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
  const pill = document.getElementById("planesPill");
  const radarWrap = document.getElementById("radarWrap");
  const mainEl = document.getElementById("planeMain");
  const subEl = document.getElementById("planeSub");
  const metaEl = document.getElementById("planeMeta");
  if (!pill || !mainEl || !subEl) return;

  const p = showPlanes && lastPlanesData && lastPlanesData.ok ? lastPlanesData.closest : null;
  if (!p) {
    pill.classList.remove("visible");
    return;
  }

  const dtSec = planesFetchedAt ? Math.max(0, Math.min(26, (Date.now() - planesFetchedAt) / 1000)) : 0;
  const radar = buildMiniRadarSvg(p, lastPlanesData.blips, dtSec);
  if (radarWrap) {
    radarWrap.innerHTML = radar.svg;
  }

  const flight = escText(p.displayFlight || p.callsign || "Aircraft");
  const fromPlace = (p.originCity || p.origin || "").trim();
  const toPlace = (p.destCity || p.dest || "").trim();
  const routeHtml =
    fromPlace && toPlace
      ? ' <span class="plane-route">· ' + escText(fromPlace) + " → " + escText(toPlace) + "</span>"
      : "";
  mainEl.innerHTML = flight + routeHtml;

  const subParts = [];
  if (p.aircraft) subParts.push(p.aircraft);
  if (typeof p.altFt === "number" && p.altFt > 0) subParts.push(p.altFt.toLocaleString() + " ft");
  const distStr = radar.liveDistMi < 1 ? radar.liveDistMi.toFixed(1) : String(radar.liveDistMi);
  subParts.push(distStr + " mi away");
  subEl.textContent = subParts.join(" · ");

  if (metaEl) {
    const mParts = ["Heading " + compassDirectionName(p.heading)];
    if (typeof p.speedMph === "number" && p.speedMph > 0) mParts.push(p.speedMph + " mph");
    mParts.push(radar.rangeMi + " mi map");
    metaEl.textContent = mParts.join(" · ");
  }

  pill.classList.add("visible");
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
    // Offline or temporarily unreachable — quietly hide or keep last reading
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
  // Smooth live dead-reckoning glide across the radar map every 500ms between ADS-B refreshes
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
      if (hasPersonalAlbum && (albumChanged || personalPhotosPool.length === 0 || fromSync)) {
        refreshPersonalPhotos(backdropMode === "photos");
      } else if (!hasPersonalAlbum) {
        personalPhotosPool = [];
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
    if (shuffleTimer) {
      clearInterval(shuffleTimer);
      shuffleTimer = null;
    }
    if (planesTimer) {
      clearInterval(planesTimer);
      planesTimer = null;
    }
    if (planesAnimTimer) {
      clearInterval(planesAnimTimer);
      planesAnimTimer = null;
    }
    syncWeatherCanvas();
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
  const wpInfo = currentPhotoMeta
    ? ((currentPhotoMeta.location || "Photo") + " (" + curPool.length + " in " + backdropMode + ")")
    : ("Loading (" + curPool.length + " in " + backdropMode + ")");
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
    "\\nDisplay Mode: " + backdropMode + " | Weather: " + weatherInfo +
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
      setAmbientMode(true);
    }
  } else if (k === "Enter" || k === " ") {
    const node = rows[focusRow] && rows[focusRow][focusCol];
    if (node && node._onActivate) node._onActivate();
  }
});

let lastCloudConnected = false;
let lastWeatherFetchAt = 0;
let lastPrefsFetchAt = 0;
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
  if (lastCloudConnected && now - lastPrefsFetchAt > 1500) {
    lastPrefsFetchAt = now;
    refreshCloudPrefs(true);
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

export function renderTvHomeHtml(workerOrigin: string, photosToken = ""): string {
  const safeOrigin = workerOrigin.replace(/\/+$/, "");
  const feedUrl = safeOrigin ? `${safeOrigin}/wallpapers.json` : "";
  const weatherUrl = safeOrigin ? `${safeOrigin}/weather.json` : "";
  const prefsUrl = safeOrigin ? `${safeOrigin}/tv-prefs.json` : "";
  const planesUrl = safeOrigin ? `${safeOrigin}/planes.json` : "";
  const photosUrl = safeOrigin && photosToken ? `${safeOrigin}/my-photos.json?k=${encodeURIComponent(photosToken)}` : "";
  return RAW_TV_HOME_HTML
    .replace(/__TV_HOME_VER__/g, () => TV_HOME_VERSION)
    .replace(/__TV_HOME_UPDATED__/g, () => TV_HOME_UPDATED)
    .replace(/__WALLPAPER_FEED_URL__/g, () => feedUrl)
    .replace(/__WEATHER_URL__/g, () => weatherUrl)
    .replace(/__TV_PREFS_URL__/g, () => prefsUrl)
    .replace(/__PLANES_URL__/g, () => planesUrl)
    .replace(/__PHOTOS_FEED_URL__/g, () => photosUrl)
    .replace(/__EMBEDDED_CURATED_JSON__/g, () => EMBEDDED_CURATED_JSON)
    .replace(/__EMBEDDED_MUSEUM_JSON__/g, () => EMBEDDED_MUSEUM_JSON)
    .replace(/__EMBEDDED_EARTH_JSON__/g, () => EMBEDDED_EARTH_JSON)
    .replace(/__EMBEDDED_MOOD_JSON__/g, () => EMBEDDED_MOOD_JSON);
}
