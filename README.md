# tv-freedom

An ad-free, lightweight TV experience and iPhone web remote for an **LG 65UQ8000AUB** (unrooted webOS) paired with an **Onn 4K Plus** (Google TV) and **Cloudflare Workers**.

See [AGENTS.md](./AGENTS.md) for full architecture details, rules, and always-on instructions, and [SETUP.md](./SETUP.md) for verified hardware/network details and the settings change/undo log.

---

## Current Status

- **Active Phase:** Step 3 — Build and run tiny Onn feasibility test app (tests 3a, 3b, 3c)
- **Hardware Return Deadline:** Jan 31

### Build Progress
- [x] **Step 1:** Basic setup (Wi-Fi on same LAN, Onn updated to Android TV OS 14, LG SIMPLINK + Turn on via Wi-Fi ON, Onn HDMI-CEC ON, Developer Mode + Wireless Debugging ON)
- [x] **Step 2:** Projectivy Launcher installed from Play Store, Accessibility Service + Override current launcher ON — confirmed boots into Projectivy and intercepts Home button from other apps after a full restart (`launcherx` untouched)
- [ ] **Step 3:** Tiny Onn test app — feasibility tests (see checklist below)
- [ ] **Step 4:** Pass/fail review before Jan 31 return deadline
- [ ] **Step 5:** Build Cloudflare Workers remote and connect to the Onn app
- [ ] **Step 6:** Build custom lightweight home screen (or keep Projectivy if good enough)

### Phase 3 Pass/Fail Test Checklist
- [ ] **3a — Connection & Wake:** Onn app stays connected (or wakes reliably) while asleep and while the TV is on another HDMI input
- [ ] **3b — Input Control:** Onn app can reliably send D-pad, OK, Back, and Home to other apps (Jellyfin, Spotify, YouTube)
- [ ] **3c — LG TV Control (Pairing & Inputs):** Onn app pairs with LG webOS over LAN and lists/switches dynamic HDMI inputs
- [ ] **3c — LG TV Control (Audio):** Onn app controls TV volume and mute
- [ ] **3c — LG TV Control (Power):** Onn app powers the TV off and reliably powers it back on (HDMI-CEC SIMPLINK wake + Wake-on-LAN fallback)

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