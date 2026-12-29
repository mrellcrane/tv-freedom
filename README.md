# tv-freedom

An ad-free, lightweight TV experience and iPhone web remote for an **LG 65UQ8000AUB** (unrooted webOS) paired with an **Onn 4K Plus** (Google TV) and **Cloudflare Workers**.

See [AGENTS.md](./AGENTS.md) for full architecture details, rules, and always-on instructions, and [SETUP.md](./SETUP.md) for verified hardware/network details and the settings change/undo log.

---

## Current Status

- **Active Phase:** Complete! (Steps 1–6 all passed & verified; ready for daily use and cloud-only Antigravity dev)
- **Hardware Return Deadline:** Jan 31 *(Onn 4K Plus confirmed **KEEP**)*

### Build Progress
- [x] **Step 1:** Basic setup (Wi-Fi on same LAN, Onn updated to Android TV OS 14, LG SIMPLINK + Turn on via Wi-Fi ON, Onn HDMI-CEC ON, Developer Mode + Wireless Debugging ON)
- [x] **Step 2:** Projectivy Launcher installed from Play Store, Accessibility Service + Override current launcher ON — confirmed boots into Projectivy and intercepts Home button from other apps after a full restart (`launcherx` untouched)
- [x] **Step 3:** Tiny Onn test app — all feasibility tests (3a, 3b, 3c + Jellyfin) passed & visually confirmed on TV
- [x] **Step 4:** Pass/fail review — **GO** to keep Onn 4K Plus and proceed to Step 5
- [x] **Step 5:** Cloudflare Workers + Durable Objects (`TvHub`) iPhone PWA remote deployed (`cloud-remote/`), secured with Cloudflare secrets, connected to Onn over persistent `wss://`, and verified working end-to-end from iPhone
- [x] **Step 6:** Cloud-served, offline-cached **TV Freedom** home screen (`cloud-remote/src/tv-home.ts` rendered in a locked-down Android WebView with native JS bridge, inspired by `free-my-tv` MIT License — see [NOTICE](./NOTICE)): auto-downloads and hot-reloads UI updates straight from Cloudflare with zero APK reinstalls, works 100% offline from local disk cache, shows live dynamic LG HDMI inputs, keeps `launcherx` untouched via safe Accessibility Home interception, and includes GitHub Actions CI for 100% cloud-only deploys of `cloud-remote/`.

### Phase 3 Pass/Fail Test Checklist
- [x] **3a — Connection & Wake:** **PASS** — Foreground service + partial WakeLock + Wi-Fi lock stayed connected with zero drops through 2-minute TV standby/Onn sleep (`ping` 10 ms while `isInteractive=false`), 60s on `HDMI_1` (`ping` 7 ms while Onn slept), and auto-reconnected after full cold reboot (`BootReceiver`) without ADB.
- [x] **3b — Input Control:** **PASS (via Android 14 AccessibilityService; localhost ATVRP v2 blocked)** — `com.google.android.tv.remote.service` v7.1 blocks control connections to `127.0.0.1:6466` / self-IP, **but** Android 14 `AccessibilityService` (`GLOBAL_ACTION_DPAD_*`, `BACK`, `HOME`) + `AudioManager` media playback (`PLAY_PAUSE`) + background app launching (`Jellyfin`, `YouTube`, `Spotify`) passed across all 3 core apps + Projectivy (6–56 ms) and survived a full reboot with zero root and zero ADB.
- [x] **3c — LG TV Control (Pairing & Inputs):** **PASS** — Paired over `wss://10.0.0.88:3001` using an unsigned webOS 22+ manifest (required to avoid `403 blacklisted certificate`), saved reusable `client-key` (auto-reconnected after reboot with no prompt), listed live dynamic HDMI inputs (`HDMI_1` = `Switch2 Game Console`, `HDMI_2` = `Onn OTT`), and switched inputs cleanly.
- [x] **3c — LG TV Control (Audio):** **PASS** — Volume up/down (`16 -> 17 -> 16`), read volume, and mute/unmute all succeeded in 27–72 ms.
- [x] **3c — LG TV Control (Power):** **PASS (via HDMI-CEC SIMPLINK; Wi-Fi WOL did not wake)** — `ssap://system/turnOff` powered off the TV (and slept the Onn via CEC). Waking the Onn (`wake_screen`) powered the LG TV back on via HDMI-CEC SIMPLINK 2/2 times (including from 2.5-minute standby). Standalone Wi-Fi Wake-on-LAN (`wake_wol`) did not wake the TV over Wi-Fi.

---

## Project Overview

### Hardware & Services
- **TV:** LG 65UQ8000AUB (webOS, unrooted)
- **Streaming Box:** Onn 4K Plus (Google TV, 2 GB RAM, 16 GB storage)
- **Phone Remote:** iPhone 15 Pro Max (web app pinned to Home Screen)
- **Media:** Existing Jellyfin server (unchanged)
- **Cloud:** Cloudflare Workers (+ Durable Objects for persistent Onn connection)
- **Other HDMI Devices:** Dynamic (e.g., Nintendo Switch 2, Xbox — not hardcoded)
- **Dev Machine:** Personal MacBook (build/install only; not needed for daily use)

### Goals
1. **Ad-free home screen on the Onn:** Jellyfin, Spotify, YouTube, plus dynamic LG HDMI input buttons (auto-labeled if reported by webOS, otherwise renameable from the phone).
2. **iPhone web remote:** Power, volume, mute, D-pad, OK, Back, Home (returns to Onn from consoles), playback, HDMI inputs, and direct app shortcuts.
3. **Cloud-first & offline-capable:** Easy to add/remove apps in the cloud, with the home screen layout cached locally on the Onn.