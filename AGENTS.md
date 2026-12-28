# AGENTS.md — Project Instructions for `tv-freedom`

Always follow these instructions, hardware constraints, architecture notes, build order, and strict rules in every session working on this repository.

---

## 1. Project Overview & Hardware

- **TV:** LG 65UQ8000AUB (webOS, unrooted — **do NOT root**)
- **Streaming box:** Onn 4K Plus (Google TV, 2 GB RAM, 16 GB storage), permanently connected to one HDMI port on the LG TV
- **Computer:** Older personal MacBook — used for building/installing only; **never required for daily use**
- **Phone:** iPhone 15 Pro Max — remote runs as a web app pinned to the Home Screen (PWA)
- **Media server:** Jellyfin on a virtual media server (**leave as is**)
- **Cloud:** Cloudflare Workers (source code lives in this private GitHub repository, `mrellcrane/tv-freedom`)
- **Other HDMI devices:** Dynamic (usually Nintendo Switch 2, sometimes Xbox — **never hardcode HDMI port numbers or static labels**)
- **Hardware Return Deadline:** **Jan 31** (all core feasibility tests in Step 3 must be reviewed in Step 4 before this date)

### Verified Baseline (Details in `SETUP.md`)
- **Home LAN:** `10.0.0.0/24` (Gateway `10.0.0.1`), both TV and Onn on Wi-Fi (DHCP).
- **LG 65UQ8000AUB:** Local IP `10.0.0.88` (DHCP), Wi-Fi MAC `88:16:5F:84:94:26`; `SIMPLINK (HDMI-CEC)` = ON (no separate Auto Power Sync toggle), `TV On With Mobile → Turn on via Wi-Fi` = ON.
- **Onn 4K Plus (`Living Room`):** Android TV OS **14** (Build `URO4.260304.092.16202347`, patch Sep 1, 2026), local IP `10.0.0.35` (DHCP); `Enable HDMI-CEC` = ON; Developer Mode unlocked with Android 14 **Wireless debugging** enabled (temporary — turn off when setup/testing is done).
- **Step 2 Launcher Test (PASSED):** Projectivy Launcher (installed from Google Play Store, Accessibility Service ON, `Override current launcher` ON) boots directly into Projectivy after a full restart, keeps Accessibility enabled/started, and intercepts the Home button from other apps without touching `com.google.android.apps.tv.launcherx`.
- **Keep `SETUP.md` updated** whenever new verified hardware/network facts, settings changes, or undo steps are learned. Never hardcode IPs/MACs from `SETUP.md` into app source code.

---

## 2. Goals

1. **Ad-free, lightweight home screen on the Onn:**
   - Core apps: Jellyfin, Spotify, YouTube
   - LG HDMI input buttons (auto-labeled if LG webOS reports connected device names; otherwise renameable from the iPhone web app)
2. **iPhone web remote:**
   - Controls: Power, Volume, Mute, D-pad, OK, Back, Home (must also return to the Onn when viewing another HDMI input such as a console), Playback (play/pause, etc.), HDMI input switcher, and direct shortcuts for Jellyfin, Spotify, and YouTube.
3. **Maintainability & Offline Resilience:**
   - Easy way to add/remove apps later.
   - Keep as much logic/configuration in the cloud (Cloudflare) as possible, while caching the home screen layout locally on the Onn so it still works offline.

---

## 3. Architecture (Known vs. Untested)

High-level data flow:

```text
iPhone (Web App)
   │ HTTPS / WSS (authenticated, fixed allowlisted commands)
   ▼
Cloudflare Workers + Durable Objects (remote UI, auth, settings, layout, command relay)
   ▲ Persistent outbound WSS connection (initiated by Onn — no inbound ports open)
   │
Onn 4K Plus App (local agent + cached layout)
   ├── Local LAN WebSocket (wss://:3001 or ws://:3000) ──► LG 65UQ8000AUB (webOS SSAP)
   ├── Localhost Android TV Remote Protocol v2 (127.0.0.1:6466/6467) ──► Onn input injection
   └── HDMI-CEC (SIMPLINK) wake + LAN Wake-on-LAN (fallback) ──► LG power on
```

### Architecture Refinements & What We Know
- **Cloudflare Durable Objects are required for the persistent connection:** Standard stateless Cloudflare Workers cannot hold a long-lived connection open between requests. A Cloudflare Durable Object (using the WebSocket Hibernation API) is needed so the Onn app holds one persistent outbound `wss://` socket and the iPhone relays commands to that same Durable Object.
- **Sending keys to other apps on unrooted Google TV:** Regular Android apps cannot directly inject `KeyEvent`s (D-pad, OK, Back, Home) into other apps (`INJECT_EVENTS` is a system permission), and an `AccessibilityService` cannot reliably send arbitrary D-pad navigation into third-party TV apps (like YouTube or Jellyfin).
  - **Preferred approach:** Have the Onn app pair once with Google TV's built-in **Android TV Remote Service** over localhost (`127.0.0.1:6467` for one-time PIN pairing, `127.0.0.1:6466` for commands). This sends real D-pad, OK, Back, Home, playback, and wake keys to *any* app without root and without leaving ADB/network debugging turned on.
  - **Fallback to evaluate only if localhost pairing fails:** Local ADB over TCP (undesirable because it requires keeping network debugging on) or hybrid Accessibility + MediaSession controls (limited D-pad support).
- **LG webOS local control (SSAP):** Newer webOS firmware often prefers/requires `wss://` on port `3001` (with a self-signed cert) instead of plain `ws://` on port `3000`. Pairing prompts once on the TV and returns a reusable `client-key`. WebSocket SSAP can list inputs (`getExternalInputList`), switch inputs (`switchInput`), control volume/mute, and power the TV **off** (`system/turnOff`), but cannot power the TV **on** (the webOS server sleeps when the TV is off).
- **Powering on:** Waking the Onn triggers HDMI-CEC (SIMPLINK) One Touch Play to power on the TV and switch to the Onn's HDMI port. Fallback is sending a LAN Wake-on-LAN (WOL) magic packet from the Onn to the LG TV's MAC address (requires LG "Turn on via Wi-Fi" / "Mobile TV On" enabled).

### What Still Needs Testing (Validated in Step 3)
- Whether the Onn app's foreground service and outbound WebSocket stay alive (or wake reliably) when the Onn is asleep or when the TV is on another HDMI input (e.g., Switch 2 / Xbox).
- Whether Android TV Remote Protocol v2 works over `127.0.0.1` on the Onn 4K Plus across reboots.
- Whether this specific LG 65UQ8000AUB firmware uses port `3001` (`wss`) or `3000` (`ws`), whether `getExternalInputList` reports live device names, and whether CEC wake + WOL fallback work reliably from cold standby.

### Upstream Reference (`simbasjungles/free-my-tv`, MIT License)
- We base our Android build approach (zero-Gradle `build.sh` using JDK + Android SDK build-tools) and our planned Step 6 custom home screen UI on [`simbasjungles/free-my-tv`](https://github.com/simbasjungles/free-my-tv) (MIT License — retain attribution).
- **Mandatory safety divergence from upstream `free-my-tv`:** Never adopt `free-my-tv`'s default Google TV `HomeMode.java` flow that runs `pm disable-user` on `com.google.android.apps.tv.launcherx` or requires leaving local ADB (`127.0.0.1:5555`) open. Always use Accessibility-based Home-button interception (verified in Step 2) and keep `launcherx` untouched.

---

## 4. Build Order (One Step at a Time)

**Never skip ahead.** Complete one step at a time, wait for the user's result/confirmation before moving to the next step, and update the **Current Status** section in `README.md` after each phase completes.

1. **Step 1 — Basic setup:** Wi-Fi, system updates, SIMPLINK (HDMI-CEC), Developer Mode, and Network Debugging on the Onn.
2. **Step 2 — Launcher test:** Install Projectivy Launcher and test whether it takes over the Home button after a full restart.
3. **Step 3 — Tiny Onn feasibility test app:** Build a minimal test app on the Onn (using `free-my-tv`'s zero-Gradle `build.sh` style, compiled via GitHub Actions) to verify:
   - **(a)** Staying connected and/or waking reliably while the Onn is asleep or while the TV is on another HDMI input.
   - **(b)** Sending D-pad, OK, Back, and Home commands to other apps (e.g., YouTube, Jellyfin, Spotify).
   - **(c)** Pairing with the LG TV over LAN, listing/switching HDMI inputs, controlling volume/mute, and powering the TV off and back on (CEC + WOL fallback).
4. **Step 4 — Pass/fail review:** Review Step 3 results against the **Jan 31** hardware return deadline before building more.
5. **Step 5 — Cloud remote:** Build the Cloudflare Workers (+ Durable Objects) iPhone web remote and connect it to the Onn app.
6. **Step 6 — Home screen:** Build the custom lightweight home screen (adapted from `free-my-tv`'s MIT UI with safe Accessibility Home interception, live LG HDMI inputs, and local layout cache on the Onn), or keep Projectivy Launcher if it meets all goals.

---

## 5. Strict Rules (Non-Negotiable)

1. **Never disable or remove `com.google.android.apps.tv.launcherx`** — disabling or uninstalling the stock Google TV launcher risks boot loops and broken system flows.
2. **Security on the remote:**
   - Always require login/authentication on the web remote.
   - Allowlist fixed commands only (never accept arbitrary shell commands, intents, or raw URLs from the client).
   - Never hardcode passwords, tokens, PINs, or keys in the repository (use Cloudflare secrets / local encrypted storage).
3. **Network safety:**
   - Never open router ports or expose ADB, the Onn, or the LG TV directly to the internet.
   - Turn off Network/USB Debugging on the Onn as soon as setup/installation is done, unless strictly required (if strictly required, explicitly explain why and get user approval first).
4. **Safe changes & transparency:**
   - Before running or asking the user to run any command, show the exact command and explain what it does in plain language.
   - Always back up existing settings/state before making changes, and provide clear undo steps.
5. **Communication style:**
   - Use plain language — avoid unnecessary jargon.
   - Clearly separate **what we know** from **what we still need to test**.
   - Wait for the user's result after each step before advancing to the next.
