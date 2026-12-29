# SETUP.md — Verified Hardware Baseline & Change Log

This file records verified device details, network baseline info, settings changed during setup, and undo steps so future sessions do not need to re-ask for them.

> **Security note:** Never store passwords, PINs, tokens, or pairing keys here. Local LAN IPs/MACs below are for reference and Step 3 testing only — **do not hardcode them into app source code** (always load from local app config or LAN discovery).

---

## Verified Device & Network Baseline (Step 1)

### Home Network (LAN)
- **Subnet:** `10.0.0.0/24` (`255.255.255.0`)
- **Gateway:** `10.0.0.1`
- Both the LG TV and Onn 4K Plus are confirmed on the same Wi-Fi LAN (DHCP / Automatic IP — IPs below may change over time unless reserved on the router).

### LG 65UQ8000AUB (TV)
- **Current local IPv4:** `10.0.0.88` (DHCP)
- **Wi-Fi MAC address:** `88:16:5F:84:94:26` *(needed for Step 3c Wake-on-LAN fallback test)*
- **IPv6:** Enabled
- **Verified Settings (all were already ON by default):**
  - `General → Devices → HDMI Settings → SIMPLINK (HDMI-CEC)`: **ON** *(note: no separate Auto Power Sync toggle on this webOS menu)*
  - `General → Devices → External Devices → TV On With Mobile → Turn on via Wi-Fi`: **ON**
  - `General → Devices → External Devices → TV On With Mobile → Turn on via Bluetooth`: **OFF**

### Onn 4K Plus (`Living Room`)
- **Model:** `onn. 4K Plus Streaming`
- **Device name:** `Living Room`
- **Android TV OS version:** `14` (fully updated as of Dec 28, 2026)
- **Build:** `URO4.260304.092.16202347`
- **Security patch level:** September 1, 2026
- **Kernel:** `5.15.196-android14-11`
- **Current local IPv4:** `10.0.0.35` (DHCP)
- **Verified Settings:**
  - `Settings → Display & Sound → HDMI-CEC → Enable HDMI-CEC`: **Enabled** *(already ON by default)*
  - `Settings → System → Developer options`: **Unlocked** *(changed in Step 1)*
  - `Settings → System → Developer options → Wireless debugging`: **Enabled** *(changed in Step 1; Android 14 native pairing-code flow with dynamic port)*

---

## Settings Change Log & Undo Steps

### Step 1 Changes
- **LG TV:** No settings changed (SIMPLINK and Turn on via Wi-Fi were already ON).
- **Onn 4K Plus:**
  - Unlocked **Developer options** (`Settings → System → About → Android TV OS build` × 7).
  - Enabled **Wireless debugging** (`Settings → System → Developer options → Wireless debugging`).
- **How to undo Step 1:**
  - On the Onn, go to `Settings → System → Developer options` and toggle **Enable developer options** **OFF** (this disables Wireless debugging as well).
  - *(Reminder: turn off Wireless debugging once installation/testing is complete unless strictly required and approved.)*

### Step 2 Changes & Verified Result (Launcher Test — PASSED)
- **Installed:** **Projectivy Launcher** (from Google Play Store — avoids Android 14 Restricted Settings block on Accessibility Services).
- **Settings changed on Onn:**
  - Enabled Projectivy's Accessibility Service (`Projectivy Settings → Accessibility service → Show Accessibility settings → Services → Projectivy Launcher → Enable`).
  - Enabled `Projectivy Settings → General → Override current launcher` (**ON**).
  - Stock Google TV launcher (`com.google.android.apps.tv.launcherx`) was **not** disabled or removed.
- **Verified after full restart (`Settings → System → Restart`):**
  - Boots directly into Projectivy Launcher automatically.
  - Projectivy Accessibility service stays **Enabled: Yes** and **Started: Yes**.
  - Pressing **Home** from inside other apps returns directly to Projectivy Launcher.
- **How to undo Step 2:**
  - Disable Projectivy's Accessibility Service (`Settings → System → Accessibility → Services → Projectivy Launcher → Disable`) or uninstall Projectivy Launcher under `Settings → Apps`. Stock Google TV returns immediately.

### Step 3 Changes & Verified Results (Feasibility Test — PASSED)
- **Installed:**
  - `com.tvfreedom.testapp` (`TvFreedomTest.apk`, GitHub Actions run `52402859311`, commit `09d5227`) on Onn 4K Plus.
  - Official **Jellyfin for Android TV** (`org.jellyfin.androidtv` `v0.20.3` from `jellyfin/jellyfin-androidtv` GitHub Releases).
- **Settings changed on Onn:**
  - Appended `com.tvfreedom.testapp/com.tvfreedom.testapp.RemoteAccessibilityService` to `secure enabled_accessibility_services` alongside Projectivy (`com.spocky.projengmenu/com.spocky.projengmenu.services.ProjectivyAccessibilityService`).
  - Backed-up pre-Step-3 value of `enabled_accessibility_services`:
    `com.spocky.projengmenu/com.spocky.projengmenu.services.ProjectivyAccessibilityService`
  - **How to undo Step 3:** Uninstall `com.tvfreedom.testapp` (either via Settings → Apps or `adb uninstall com.tvfreedom.testapp`) and verify `enabled_accessibility_services` contains only Projectivy.
- **Verified Hardware & Protocol Facts (Dec 28, 2026):**
  - **3b (Input Injection & App Launch):**
    - `com.google.android.tv.remote.service` (`v7.1.1035172387`) allows pairing on `127.0.0.1:6467` (PIN succeeded and stored cert), **but drops all control connections on port `6466` from the Onn itself** (`127.0.0.1`, `10.0.0.35`, `::1`) immediately after `accept()`. External LAN peers (`10.0.0.159`) are accepted.
    - **Verified working replacement (zero root, zero ADB):** Android 14 `AccessibilityService.performGlobalAction()` with `GLOBAL_ACTION_DPAD_UP/DOWN/LEFT/RIGHT/CENTER` (API 33+), `GLOBAL_ACTION_BACK`, and `GLOBAL_ACTION_HOME`, plus `AudioManager.dispatchMediaKeyEvent(KEYCODE_MEDIA_PLAY_PAUSE)`. Confirmed pixel-exact D-pad/OK/Back/Home movement across Projectivy, YouTube (`com.google.android.youtube.tv`), and Spotify (`com.spotify.tv.android`) in 6–15 ms.
    - Launching apps from the background foreground service is blocked by Android 14 Background Activity Launch (BAL) restrictions *unless* launched from the `AccessibilityService` context — confirmed `YouTube → Spotify → Home` switches cleanly in 22–32 ms via `RemoteAccessibilityService`.
    - Verified `launch_app` (`org.jellyfin.androidtv`, 56 ms) + `DPAD_CENTER` (9 ms), `BACK` (10 ms), and `HOME` (9 ms, returning to Projectivy) inside Jellyfin as well.
    - User visually confirmed TV power off/on via CEC, HDMI input switching, and Projectivy Launcher active after reboot.
  - **3c (LG 65UQ8000AUB webOS SSAP):**
    - Uses **`wss://10.0.0.88:3001`** (self-signed LAN TLS).
    - Firmware **blacklists** the legacy 2014 `test-signing-cert` `signed`/`signatures` manifest (`403 Pairing rejected: blacklisted certificate detected`). Sending a clean **unsigned manifest** with `pairingType: "PROMPT"` pairs cleanly and returns a reusable `client-key` (auto-reconnected after power cycles and full Onn reboot with no prompt).
    - Note: unsigned manifest returns `401 insufficient permissions` on `ssap://com.webos.service.networkinput/getPointerInputSocket` (not needed since Android 14 Accessibility handles Onn D-pad/Back/Home).
    - `ssap://tv/getExternalInputList` returns live device metadata: `HDMI_1` (`"Switch2 Game Console"`, `brandName: "Switch2"`) and `HDMI_2` (`"Onn OTT"`, SIMPLINK `osdName: "Living Room"`, `physicalAddress: 0x2000`).
    - `switchInput`, `volumeUp`, `volumeDown`, `getVolume` (sound output: `tv_external_speaker`), `setMute`, and `system/turnOff` all work in 27–255 ms (input switch ~100–2000 ms).
    - **Power On:** `wake_screen` (Android screen wake lock + Activity launch → HDMI-CEC SIMPLINK One Touch Play) reliably powered on the LG TV **2/2 times** (including from 2.5-minute standby). Standalone Wi-Fi Wake-on-LAN (`wake_wol`) did **not** wake the LG TV over Wi-Fi.
  - **3a (Persistent Connection, Sleep, Other HDMI, Reboot):**
    - Turning off the LG TV via `system/turnOff` or switching to `HDMI_1` puts the Onn into `isInteractive=false` sleep via HDMI-CEC, **and** the foreground service (with `PARTIAL_WAKE_LOCK` + `WIFI_MODE_FULL_LOW_LATENCY`) maintained the outbound WebSocket with zero drops through 2 minutes of TV standby (`ping` 10 ms) and 60s on `HDMI_1` (`ping` 7 ms).
    - Switching back to `HDMI_2` automatically woke the Onn (`isInteractive=true`) and `HOME` returned to Projectivy.
    - Full cold reboot (`adb reboot`, wireless ADB disconnected afterward): `BootReceiver` auto-started `AgentService`, reconnected to the relay automatically, kept `RemoteAccessibilityService` active (`a11yConnected=true`), and auto-reconnected to the LG TV with saved `client-key` (`lgRegistered=true`) — post-reboot D-pad (7–21 ms) and LG volume (28 ms) passed with ADB disconnected.

### Step 5 Changes & Verified Results (Cloudflare Workers + iPhone PWA Remote — PASSED)
- **Cloudflare Worker deployed (`cloud-remote/`):**
  - Worker: `tv-freedom-remote` (`https://tv-freedom-remote.ellcrane.workers.dev`)
  - Durable Object: `TvHub` (SQLite-backed `new_sqlite_classes`, WebSocket Hibernation API)
  - Secrets stored strictly in Cloudflare (never in git): `REMOTE_PASSWORD`, `DEVICE_TOKEN`, `SESSION_SECRET`.
- **Upgraded Onn Agent APK installed:** GitHub Actions run `52407016642` (added TLS SNI for Cloudflare `wss://`, `smart_home`, `list_apps`, media playback keys, local cloud-config cache); `RemoteAccessibilityService` re-enabled alongside Projectivy.
- **Verified live from iPhone 15 Pro Max:**
  - Signed in via `REMOTE_PASSWORD` (30-day `HttpOnly; Secure; SameSite=Strict` signed cookie).
  - Onn connected over persistent outbound `wss://tv-freedom-remote.ellcrane.workers.dev/onn` and cached cloud config locally.
  - Re-paired LG TV (`wss://10.0.0.88:3001`, saved reusable `client-key`); live status (`Onn: Online`, `LG: Ready · Vol 16`), HDMI inputs, app shortcuts, D-pad/OK/Back/Home, and volume controls confirmed working from iPhone.
- **How to undo Step 5:**
  - Delete Worker: `cd ~/tv-freedom/cloud-remote && ./node_modules/.bin/wrangler delete`
  - Uninstall Onn app: `adb uninstall com.tvfreedom.testapp` (or via Onn Settings → Apps).

### Step 6 Changes & Verified Results (Cloud-Served, Offline-Cached TV Freedom Home Screen — PASSED)
- **Installed:** Final **TV Freedom** APK (`com.tvfreedom.testapp`, GitHub Actions run `52412643822`, commit `477b2e9`), full-screen locked-down WebView with allowlisted `window.TvFreedom` JS bridge, MIT attribution in `NOTICE`.
- **Cloud-Served + Offline-Cached TV UI (`cloud-remote/src/tv-home.ts`):**
  - Served at authenticated `GET /tv-home` (`Bearer DEVICE_TOKEN`), auto-versioned via content hash (`X-Tv-Home-Version`).
  - Onn caches the HTML to `filesDir/tv_home.html` for instant 100% offline boot & local LAN LG HDMI switching.
  - Verified live zero-touch cloud hot-reload (`v-f5c9d30c → v-a93d2dee` in 62 ms) after deploying a CSS edit to Cloudflare — **no MacBook, no ADB, and no APK rebuild needed for future TV home screen iterations!**
- **Settings changed on Onn:**
  - Switched `secure enabled_accessibility_services` to `com.tvfreedom.testapp/com.tvfreedom.testapp.RemoteAccessibilityService` (Projectivy remains installed as a fallback if ever needed; stock `com.google.android.apps.tv.launcherx` remains completely untouched).
- **Verified:**
  - Boots directly into **TV Freedom** home screen (`mCurrentFocus = com.tvfreedom.testapp/.MainActivity`), auto-connects to Cloudflare (`● Cloud`) and LG TV (`● LG TV`), caches cloud apps + HDMI inputs, and intercepts physical Home button presses from other apps.
- **Cloud-only future development (no MacBook required — ACTIVE):**
  - Edit `cloud-remote/src/tv-home.ts` (TV home screen) or `cloud-remote/src/ui.ts` (iPhone remote) from any cloud Antigravity session and push to `main`.
  - `.github/workflows/deploy-cloud-remote.yml` automatically typechecks and deploys `cloud-remote/` to Cloudflare Workers using GitHub Actions secrets `CLOUDFLARE_API_TOKEN` (scoped `tv-freedom-github-actions` token) and `CLOUDFLARE_ACCOUNT_ID` (both configured on `mrellcrane/tv-freedom`).
- **How to undo Step 6 / Restore Projectivy or Stock Google TV:**
  - Inside **TV Freedom → Status & Setup**, tap **Pause Home Override** to temporarily return to stock Google TV, OR disable `TV Freedom` under `Settings → System → Accessibility → Services`.
  - To re-enable Projectivy instead: enable **Projectivy Launcher** under `Settings → System → Accessibility → Services`.
- **Final Security Step (Turn off Developer options / Wireless debugging):**
  - On the Onn: click **Settings** (bottom bar of TV Freedom) → **System → Developer options → Enable developer options → OFF**.

### Post-Step-6 Upgrade: APK `v0.2.0` & Projectivy-Style Wallpapers (Dec 28, 2026)
- **Installed:** **TV Freedom `v0.2.0`** (`com.tvfreedom.testapp`, GitHub Actions run `52423594742`, commit `0bf9837`):
  - **On-demand TV screenshots (VERIFIED):** Android 14 `AccessibilityService.takeScreenshot()` (`android:canTakeScreenshot="true"`) exposed via authenticated read-only `GET /api/screenshot` (`Bearer $TV_FREEDOM_REMOTE_PASSWORD` or iPhone session cookie). Verified capturing live `1280×720` (`94 KB`) JPEG from the Onn over Cloudflare without saving anything to disk.
  - **Live diagnostics & logs (VERIFIED):** Authenticated read-only `GET /api/diag` (`Bearer $TV_FREEDOM_REMOTE_PASSWORD`) + live logs viewer inside iPhone Web Remote → Settings.
  - **iPhone keyboard typing:** Android 14 `AccessibilityService` InputMethod (`flagInputMethodEditor`) + `ACTION_SET_TEXT` fallback wired to `type_text`, `text_backspace`, `text_clear` and the **Type on TV…** bar on the iPhone remote *(needs per-app verification in Jellyfin, YouTube, Spotify)*.
  - **Wallpaper disk cache:** WebView changed from `LOAD_NO_CACHE` to `LOAD_DEFAULT` so shuffling landscape photos cache locally on the Onn.
- **Cloud TV Home Screen (`v-71080767`, verified via live screenshot):**
  - Projectivy-style floating glass layout with 30-second zero-delay preloaded crossfades through 40 16:9 landscapes (**14 live Bing Daily** via `/wallpapers.json` + **26 curated Chromecast/Unsplash** landscapes).
  - Re-rotated `DEVICE_TOKEN` on Cloudflare + Onn cleanly during `v0.2.0` install.

### APK `v0.2.1` Fix: Standby Auto-Wake & LG Power-State Tracking (Dec 29, 2026)
- **Installed:** **TV Freedom `v0.2.1`** (`com.tvfreedom.testapp`, GitHub Actions run `52558289360`, commit `c1dd642`), re-rotated `DEVICE_TOKEN` and re-paired LG TV (`wss://10.0.0.88:3001`).
- **Root cause fixed:** Leaving `setTurnScreenOn(true)` and `FLAG_KEEP_SCREEN_ON` permanently active on `MainActivity` (without `android:configChanges`) plus running stock-launcher interception without checking `PowerManager.isInteractive()` caused the Onn to wake itself ~15–20s after LG TV shutdown (when LG Quick Start+ drops HDMI) and turn the TV back on via HDMI-CEC.
- **Verified fixes:**
  - Turning the TV off via **either** the iPhone Power button or the physical LG remote now cleanly puts the Onn to sleep (`SYS EVENT: android.intent.action.SCREEN_OFF`, `isInteractive=false`) and keeps the LG TV off.
  - `lg_power_off` disconnects the LG socket immediately, and the post-standby LG probe (6s + 22s after `ACTION_SCREEN_OFF`) cleanly detects physical-remote power-offs once LG Quick Start+ finishes shutting down (~22s), updating `lgRegistered=false` so the iPhone Power button stays accurate without breaking Switch 2 (`HDMI_1`) control.
  - Cloud TV Home UI (`v-7e480743`, Google Photos Split View with live EXIF location/date stamp and bottom-left version tag) verified via live screenshot; iPhone **Home** button now also exits full-screen Frame Mode automatically.

