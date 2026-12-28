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

### Step 3 Progress (In Progress — Ready for Local MacBook Takeover)
- **Built & pushed:**
  - `test-app/` (zero-Gradle Android 14 APK, compiled via GitHub Actions run `52399591494` at commit `bbd4a04` with ATVRP v2 `X509ExtendedKeyManager` fix + `<queries>` for YouTube/Jellyfin/Spotify).
  - `test-relay/server.py` (local LAN relay & web console, Python 3 stdlib only, Bearer token auth).
- **Already done on user's MacBook (`10.0.0.159`):**
  - `adb` (v37.0.3) installed via Homebrew and already paired with Onn (`10.0.0.35`) via Android 14 Wireless Debugging (`adb devices` auto-connects).
  - Repo cloned at `~/tv-freedom`.
- **What still needs to be run to finish Step 3:**
  1. Download/install latest `TvFreedomTest.apk` from GitHub Actions run `52399591494` (or run `./test-app/build.sh` if Android SDK present; note `adb uninstall com.tvfreedom.testapp` before `adb install` when switching CI ephemeral debug keys).
  2. Start `python3 ~/tv-freedom/test-relay/server.py` and launch the Onn app with its printed `adb shell am start` command.
  3. **Test 3b:** Pair ATVRP v2 (`127.0.0.1:6467`, ask user for 6-char hex PIN on TV), verify control channel connects (`127.0.0.1:6466`), test D-pad/OK/Back/Home inside YouTube/Jellyfin/Spotify, and test reboot persistence.
  4. **Test 3c:** Configure LG TV (`10.0.0.88`, MAC `88:16:5F:84:94:26`), pair over LAN (`wss://:3001` or `ws://:3000`, ask user to click Accept on LG TV), test `getExternalInputList`, `switchInput`, volume/mute, `powerOff`, and CEC wake + WOL power on.
  5. **Test 3a:** Put Onn to sleep AND switch LG TV to another HDMI input, wait a couple minutes, verify heartbeats/ping + reliable wake back to Onn.
  6. Update `README.md` checklist & `SETUP.md`, push to `main`, and pause for **Step 4** pass/fail review before Jan 31.
