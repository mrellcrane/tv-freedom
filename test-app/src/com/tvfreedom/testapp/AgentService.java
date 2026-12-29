package com.tvfreedom.testapp;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.pm.ServiceInfo;
import android.media.AudioManager;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Base64;
import android.util.Log;
import android.view.KeyEvent;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Step 3 foreground agent service:
 * - 3a: Holds persistent outbound WebSocket to the local test relay with heartbeats + wake tests.
 * - 3b: Bridges allowlisted key commands to localhost Android TV Remote Protocol v2 (127.0.0.1).
 * - 3c: Bridges allowlisted LG TV commands (wss://:3001 / ws://:3000) + CEC wake + WOL.
 */
public final class AgentService extends Service {
    private static final String TAG = "TvFreedomTest";
    private static final String CHANNEL_ID = "tvfreedom_test_agent";
    private static final int NOTIF_ID = 3001;

    public static final String ACTION_RECONNECT = "com.tvfreedom.testapp.RECONNECT";
    public static final String ACTION_UI_UPDATE = "com.tvfreedom.testapp.UI_UPDATE";
    public static final String ACTION_TV_HOME_UPDATED = "com.tvfreedom.testapp.TV_HOME_UPDATED";
    public static final String ACTION_RELOAD_TV_HOME = "com.tvfreedom.testapp.RELOAD_TV_HOME";
    public static final String ACTION_SWITCH_INPUT = "com.tvfreedom.testapp.SWITCH_INPUT";
    public static final String ACTION_REFRESH_INPUTS = "com.tvfreedom.testapp.REFRESH_INPUTS";
    public static final String ACTION_CONNECT_LG = "com.tvfreedom.testapp.CONNECT_LG";

    private static final Map<String, String[]> ALLOWED_APPS;
    static {
        Map<String, String[]> m = new HashMap<>();
        m.put("youtube", new String[]{"com.google.android.youtube.tv", "com.google.android.youtube"});
        m.put("jellyfin", new String[]{"org.jellyfin.androidtv"});
        m.put("spotify", new String[]{"com.spotify.tv.android", "com.spotify.music"});
        m.put("self", new String[]{"com.tvfreedom.testapp"});
        ALLOWED_APPS = Collections.unmodifiableMap(m);
    }

    private static final Deque<String> LOG_RING = new ArrayDeque<>();
    private static volatile String lastRelayState = "stopped";
    private static volatile String lastAtvState = "disconnected";
    private static volatile String lastLgState = "disconnected";
    private static volatile String lastLgTransport = "";
    private static volatile long heartbeatCount = 0;

    private final ExecutorService cmdExec = Executors.newSingleThreadExecutor();
    private final ScheduledExecutorService sched = Executors.newSingleThreadScheduledExecutor();

    private PowerManager.WakeLock partialWakeLock;
    private WifiManager.WifiLock wifiLock;
    private AtvRemoteClient atvClient;
    private LgTvClient lgClient;

    private volatile SimpleWebSocket relayWs;
    private volatile boolean destroyed;
    private volatile long startedElapsedMs;
    private volatile int reconnectBackoffSec = 1;
    private volatile boolean connectingRelay;

    private final BroadcastReceiver powerStateReceiver = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            final String action = intent == null ? "" : String.valueOf(intent.getAction());
            // Dispatch off main thread so WebSocket logging/heartbeat never hit NetworkOnMainThreadException
            cmdExec.submit(() -> {
                log("SYS EVENT: " + action);
                sendHeartbeatNow();
            });
            if (Intent.ACTION_SCREEN_OFF.equals(action)) {
                // Probe LG TV at 6s and 22s (after LG Quick Start+ shutdown): stays connected on HDMI_1 (Switch 2),
                // disconnects cleanly if the TV was powered off with the physical LG remote.
                sched.schedule(() -> cmdExec.submit(AgentService.this::probeLgAfterScreenOff), 6, TimeUnit.SECONDS);
                sched.schedule(() -> cmdExec.submit(AgentService.this::probeLgAfterScreenOff), 22, TimeUnit.SECONDS);
            } else if (Intent.ACTION_SCREEN_ON.equals(action)) {
                // If user turned TV back on with the physical LG remote, auto-reconnect LG SSAP
                sched.schedule(() -> cmdExec.submit(AgentService.this::reconnectLgIfAwake), 3, TimeUnit.SECONDS);
            }
        }
    };

    public static synchronized String getLogSnapshot() {
        StringBuilder sb = new StringBuilder();
        for (String line : LOG_RING) {
            sb.append(line).append('\n');
        }
        return sb.toString();
    }

    public static String getStatusSummary() {
        return "Cloud: " + lastRelayState
                + " | LG: " + lastLgState
                + (lastLgTransport.isEmpty() ? "" : " [" + lastLgTransport + "]");
    }

    public static boolean isRelayConnected() {
        return "connected".equals(lastRelayState);
    }

    public static boolean isLgReady() {
        return "registered".equals(lastLgState);
    }

    public static String getLastLgState() {
        return lastLgState;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        startedElapsedMs = SystemClock.elapsedRealtime();
        startAsForeground();
        acquireLocksIfEnabled();

        IntentFilter filter = new IntentFilter();
        filter.addAction(Intent.ACTION_SCREEN_ON);
        filter.addAction(Intent.ACTION_SCREEN_OFF);
        filter.addAction(PowerManager.ACTION_DEVICE_IDLE_MODE_CHANGED);
        registerReceiver(powerStateReceiver, filter);

        File certDir = new File(getFilesDir(), "atvr");
        atvClient = new AtvRemoteClient(certDir, new AtvRemoteClient.Events() {
            @Override public void onLog(String message) { log(message); }
            @Override public void onStateChanged(String state, boolean pairedReady) {
                lastAtvState = state;
                notifyUi();
                sendHeartbeatNow();
            }
        });

        lgClient = new LgTvClient(new LgTvClient.Events() {
            @Override public void onLog(String message) { log(message); }
            @Override public void onStateChanged(String state, boolean registered, String transport) {
                lastLgState = state;
                lastLgTransport = transport == null ? "" : transport;
                notifyUi();
                sendHeartbeatNow();
                if (registered) {
                    cmdExec.submit(AgentService.this::refreshAndCacheLgInputsQuietly);
                }
            }
            @Override public void onClientKeySaved(String clientKey) {
                Prefs.setLgClientKey(AgentService.this, clientKey);
                log("LG: saved reusable client-key locally.");
            }
        });

        // Auto-reconnect ATVRP control channel if a saved pairing cert already exists (tests reboot persistence!)
        if (new File(certDir, "atvr_client.cert.der").isFile()) {
            cmdExec.submit(() -> {
                try {
                    atvClient.connectControl();
                } catch (Exception e) {
                    log("ATVRP auto-connect on start failed: " + e.getMessage());
                }
            });
        }

        // Auto-connect LG TV if already configured and paired
        if (!Prefs.getLgIp(this).isEmpty() && !Prefs.getLgClientKey(this).isEmpty()) {
            cmdExec.submit(() -> {
                try {
                    lgClient.connect(Prefs.getLgIp(this), Prefs.getLgClientKey(this));
                } catch (Exception e) {
                    log("LG auto-connect on start failed: " + e.getMessage());
                }
            });
        }

        sched.scheduleWithFixedDelay(this::heartbeatTick, 5, 25, TimeUnit.SECONDS);
        log("AgentService started (API " + Build.VERSION.SDK_INT + ").");
        scheduleRelayConnect(0);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null) {
            String action = intent.getAction();
            if (ACTION_RECONNECT.equals(action)) {
                log("Manual reconnect requested.");
                reconnectBackoffSec = 1;
                closeRelayQuietly();
                scheduleRelayConnect(0);
            } else if (ACTION_SWITCH_INPUT.equals(action)) {
                String inputId = intent.getStringExtra("inputId");
                if (inputId != null && !inputId.trim().isEmpty()) {
                    cmdExec.submit(() -> switchLgInputFromUi(inputId.trim()));
                }
            } else if (ACTION_REFRESH_INPUTS.equals(action)) {
                cmdExec.submit(this::refreshAndCacheLgInputsQuietly);
            } else if (ACTION_RELOAD_TV_HOME.equals(action)) {
                cmdExec.submit(() -> fetchAndCacheTvHome(true));
            } else if (ACTION_CONNECT_LG.equals(action)) {
                cmdExec.submit(() -> {
                    String ip = Prefs.getLgIp(this);
                    if (!ip.isEmpty()) {
                        try {
                            lgClient.connect(ip, Prefs.getLgClientKey(this));
                        } catch (Exception e) {
                            log("LG connect from UI failed: " + e.getMessage());
                        }
                    }
                });
            }
        }
        return START_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        destroyed = true;
        try { unregisterReceiver(powerStateReceiver); } catch (Exception ignored) {}
        closeRelayQuietly();
        if (atvClient != null) atvClient.closeAll();
        if (lgClient != null) lgClient.disconnect();
        releaseLocks();
        sched.shutdownNow();
        cmdExec.shutdownNow();
        lastRelayState = "stopped";
        notifyUi();
        super.onDestroy();
    }

    private void startAsForeground() {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm != null) {
            NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID, "TV Freedom Test Agent", NotificationManager.IMPORTANCE_LOW);
            nm.createNotificationChannel(ch);
        }
        Notification.Builder nb = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);
        Notification n = nb
                .setContentTitle("TV Freedom Step 3 Test Agent")
                .setContentText("Testing persistent connection, ATVRP v2, and LG control")
                .setSmallIcon(android.R.drawable.stat_sys_data_bluetooth)
                .setOngoing(true)
                .build();
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(NOTIF_ID, n);
        }
    }

    private synchronized void acquireLocksIfEnabled() {
        releaseLocks();
        WifiManager wm = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
        if (wm != null) {
            int mode = Build.VERSION.SDK_INT >= 29
                    ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                    : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
            wifiLock = wm.createWifiLock(mode, "tvfreedom:wifilock");
            wifiLock.setReferenceCounted(false);
            wifiLock.acquire();
        }
        if (Prefs.getHoldWakeLock(this)) {
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            if (pm != null) {
                partialWakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "tvfreedom:agent");
                partialWakeLock.setReferenceCounted(false);
                partialWakeLock.acquire();
            }
        }
        log("Locks updated: wifiLock=ON, partialWakeLock=" + Prefs.getHoldWakeLock(this));
    }

    private synchronized void releaseLocks() {
        if (partialWakeLock != null && partialWakeLock.isHeld()) {
            try { partialWakeLock.release(); } catch (Exception ignored) {}
        }
        partialWakeLock = null;
        if (wifiLock != null && wifiLock.isHeld()) {
            try { wifiLock.release(); } catch (Exception ignored) {}
        }
        wifiLock = null;
    }

    private void scheduleRelayConnect(int delaySec) {
        if (destroyed) return;
        sched.schedule(this::connectRelayNow, delaySec, TimeUnit.SECONDS);
    }

    private void connectRelayNow() {
        if (destroyed || connectingRelay) return;
        SimpleWebSocket existing = relayWs;
        if (existing != null && existing.isOpen()) return;

        String url = Prefs.getRelayUrl(this);
        String token = Prefs.getRelayToken(this);
        if (url.isEmpty() || token.isEmpty()) {
            lastRelayState = "unconfigured";
            notifyUi();
            return;
        }

        connectingRelay = true;
        lastRelayState = "connecting";
        notifyUi();
        try {
            Map<String, String> headers = new HashMap<>();
            headers.put("Authorization", "Bearer " + token);
            headers.put("X-Device-Name", Build.MODEL);
            SimpleWebSocket ws = new SimpleWebSocket(URI.create(url), false, headers, new SimpleWebSocket.Listener() {
                @Override public void onOpen() {
                    reconnectBackoffSec = 1;
                    lastRelayState = "connected";
                    log("Relay CONNECTED to " + url);
                    notifyUi();
                    sendHeartbeatNow();
                    // Now that Wi-Fi is confirmed up, auto-reconnect LG TV if awake, paired & not yet registered
                    cmdExec.submit(AgentService.this::reconnectLgIfAwake);
                    if (!Prefs.getTvHomeCacheFile(AgentService.this).isFile()) {
                        cmdExec.submit(() -> fetchAndCacheTvHome(false));
                    }
                }

                @Override public void onMessage(String text) {
                    cmdExec.submit(() -> handleRelayCommand(text));
                }

                @Override public void onClose(int code, String reason) {
                    lastRelayState = "disconnected (" + code + ")";
                    log("Relay CLOSED: code=" + code + " " + reason);
                    notifyUi();
                    scheduleReconnectWithBackoff();
                }

                @Override public void onError(Throwable t) {
                    lastRelayState = "error";
                    log("Relay ERROR: " + t.getMessage());
                    notifyUi();
                    scheduleReconnectWithBackoff();
                }
            });
            relayWs = ws;
            ws.connect(6000);
        } catch (Exception e) {
            relayWs = null;
            lastRelayState = "retry (" + e.getMessage() + ")";
            log("Relay connect failed: " + e.getMessage());
            notifyUi();
            scheduleReconnectWithBackoff();
        } finally {
            connectingRelay = false;
        }
    }

    private void scheduleReconnectWithBackoff() {
        if (destroyed) return;
        int wait = reconnectBackoffSec;
        reconnectBackoffSec = Math.min(reconnectBackoffSec * 2, 15);
        scheduleRelayConnect(wait);
    }

    private void closeRelayQuietly() {
        SimpleWebSocket s = relayWs;
        relayWs = null;
        if (s != null) s.close();
    }

    private void heartbeatTick() {
        if (destroyed) return;
        SimpleWebSocket s = relayWs;
        if (s == null || !s.isOpen()) {
            connectRelayNow();
            return;
        }
        try {
            s.sendPing("hb".getBytes());
        } catch (Exception e) {
            log("Relay ping failed: " + e.getMessage());
            closeRelayQuietly();
            scheduleReconnectWithBackoff();
            return;
        }
        sendHeartbeatNow();
    }

    private void sendHeartbeatNow() {
        SimpleWebSocket s = relayWs;
        if (s == null || !s.isOpen()) return;
        try {
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            boolean interactive = pm != null && pm.isInteractive();
            boolean idle = pm != null && pm.isDeviceIdleMode();
            boolean ignoringOpt = pm != null && pm.isIgnoringBatteryOptimizations(getPackageName());

            heartbeatCount++;
            JSONObject hb = new JSONObject();
            hb.put("type", "heartbeat");
            hb.put("seq", heartbeatCount);
            hb.put("ts", System.currentTimeMillis());
            hb.put("uptimeSec", (SystemClock.elapsedRealtime() - startedElapsedMs) / 1000L);
            hb.put("isInteractive", interactive);
            hb.put("isDeviceIdle", idle);
            hb.put("ignoringBatteryOpt", ignoringOpt);
            hb.put("holdingWakeLock", Prefs.getHoldWakeLock(this));
            hb.put("atvState", atvClient != null ? atvClient.getState() : "none");
            hb.put("atvReady", atvClient != null && atvClient.isReady());
            hb.put("a11yConnected", RemoteAccessibilityService.isConnected());
            hb.put("lgState", lgClient != null ? lgClient.getState() : "none");
            hb.put("lgRegistered", lgClient != null && lgClient.isRegistered());
            hb.put("lgTransport", lgClient != null ? lgClient.getTransport() : "");
            hb.put("lgIp", Prefs.getLgIp(this));
            hb.put("lgMacConfigured", !Prefs.getLgMac(this).isEmpty());
            hb.put("lgHasClientKey", !Prefs.getLgClientKey(this).isEmpty());
            hb.put("tvHomeVersion", Prefs.getTvHomeVersion(this));
            s.sendText(hb.toString());
            notifyUi();
        } catch (Exception e) {
            log("Heartbeat send error: " + e.getMessage());
        }
    }

    private void sendReply(String id, String cmd, boolean ok, Object data, String error) {
        SimpleWebSocket s = relayWs;
        if (s == null || !s.isOpen()) return;
        try {
            JSONObject resp = new JSONObject();
            resp.put("type", "result");
            resp.put("id", id);
            resp.put("cmd", cmd);
            resp.put("ok", ok);
            if (data != null) resp.put("data", data);
            if (error != null) resp.put("error", error);
            s.sendText(resp.toString());
        } catch (Exception ignored) {}
    }

    /** Strictly allowlisted command handler (no arbitrary shell commands, URLs, or intents). */
    private void handleRelayCommand(String raw) {
        String id = "";
        String cmd = "";
        try {
            JSONObject msg = new JSONObject(raw);
            id = msg.optString("id", "");
            cmd = msg.optString("cmd", "");
            JSONObject args = msg.optJSONObject("args");
            if (args == null) args = new JSONObject();

            log("CMD -> " + cmd);
            switch (cmd) {
                case "ping": {
                    JSONObject d = new JSONObject();
                    d.put("pongTs", System.currentTimeMillis());
                    PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
                    d.put("isInteractive", pm != null && pm.isInteractive());
                    d.put("isDeviceIdle", pm != null && pm.isDeviceIdleMode());
                    sendReply(id, cmd, true, d, null);
                    break;
                }
                case "set_wakelock": {
                    boolean enabled = args.optBoolean("enabled", true);
                    Prefs.setHoldWakeLock(this, enabled);
                    acquireLocksIfEnabled();
                    sendReply(id, cmd, true, new JSONObject().put("holdingWakeLock", enabled), null);
                    sendHeartbeatNow();
                    break;
                }
                case "configure_lg": {
                    String ip = args.optString("ip", "").trim();
                    String mac = args.optString("mac", "").trim();
                    if (!ip.isEmpty()) {
                        if (!ip.matches("^\\d{1,3}(\\.\\d{1,3}){3}$")) {
                            throw new IllegalArgumentException("Invalid IPv4 format");
                        }
                        Prefs.setLgIp(this, ip);
                    }
                    if (!mac.isEmpty()) {
                        LgTvClient.buildWolMagicPacket(mac); // validate MAC format
                        Prefs.setLgMac(this, mac);
                    }
                    log("Saved LG config: ip=" + Prefs.getLgIp(this) + " macSet=" + !Prefs.getLgMac(this).isEmpty());
                    sendReply(id, cmd, true, new JSONObject().put("lgIp", Prefs.getLgIp(this)), null);
                    sendHeartbeatNow();
                    break;
                }
                case "atv_pair_start": {
                    atvClient.startPairing();
                    sendReply(id, cmd, true, "PIN should now be on TV screen", null);
                    break;
                }
                case "atv_pair_pin": {
                    String pin = args.optString("pin", "");
                    atvClient.submitPairingPin(pin);
                    sendReply(id, cmd, true, "ATVRP paired and control connecting", null);
                    break;
                }
                case "atv_connect": {
                    atvClient.connectControl();
                    sendReply(id, cmd, true, "ATVRP control connecting", null);
                    break;
                }
                case "atv_key": {
                    String key = args.optString("key", "").toUpperCase(Locale.US);
                    atvClient.sendKeyByName(key);
                    sendReply(id, cmd, true, "Sent key " + key, null);
                    break;
                }
                case "a11y_key": {
                    String key = args.optString("key", "").toUpperCase(Locale.US);
                    int mediaKeyCode = mapMediaKey(key);
                    if (mediaKeyCode != 0) {
                        AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE);
                        if (am == null) throw new IllegalStateException("AudioManager unavailable");
                        long now = SystemClock.uptimeMillis();
                        am.dispatchMediaKeyEvent(new KeyEvent(now, now, KeyEvent.ACTION_DOWN, mediaKeyCode, 0));
                        am.dispatchMediaKeyEvent(new KeyEvent(now, now, KeyEvent.ACTION_UP, mediaKeyCode, 0));
                        sendReply(id, cmd, true, "Dispatched media " + key, null);
                    } else {
                        boolean performed = RemoteAccessibilityService.performKey(key);
                        sendReply(id, cmd, performed, "Accessibility key " + key + " -> " + performed,
                                performed ? null : "performGlobalAction returned false for " + key);
                    }
                    break;
                }
                case "a11y_actions": {
                    sendReply(id, cmd, true, RemoteAccessibilityService.listSystemActions(), null);
                    break;
                }
                case "type_text": {
                    String text = args.optString("text", "");
                    boolean submit = args.optBoolean("submit", false);
                    String res = RemoteAccessibilityService.typeText(text, submit);
                    sendReply(id, cmd, true, res, null);
                    break;
                }
                case "text_backspace": {
                    int count = args.optInt("count", 1);
                    String res = RemoteAccessibilityService.deleteText(count);
                    sendReply(id, cmd, true, res, null);
                    break;
                }
                case "text_clear": {
                    String res = RemoteAccessibilityService.clearText();
                    sendReply(id, cmd, true, res, null);
                    break;
                }
                case "take_screenshot": {
                    int maxW = Math.max(320, Math.min(1920, args.optInt("maxWidth", 1280)));
                    int q = Math.max(40, Math.min(92, args.optInt("quality", 80)));
                    RemoteAccessibilityService.ScreenshotPayload shot =
                            RemoteAccessibilityService.captureScreenshotJpeg(maxW, q);
                    JSONObject d = new JSONObject();
                    d.put("mime", "image/jpeg");
                    d.put("width", shot.width);
                    d.put("height", shot.height);
                    d.put("bytes", shot.jpegBytes.length);
                    d.put("b64", Base64.encodeToString(shot.jpegBytes, Base64.NO_WRAP));
                    log("Captured screenshot (" + shot.width + "x" + shot.height + ", " + shot.jpegBytes.length + " bytes)");
                    sendReply(id, cmd, true, d, null);
                    break;
                }
                case "lg_button": {
                    String button = args.optString("button", "");
                    sendReply(id, cmd, true, lgClient.sendPointerButton(button), null);
                    break;
                }
                case "launch_app": {
                    String pkg = args.optString("pkg", "").trim();
                    String appKey = args.optString("app", "").toLowerCase(Locale.US);
                    String launched = !pkg.isEmpty() ? launchPackageValidated(pkg) : launchAllowlistedApp(appKey);
                    sendReply(id, cmd, true, "Launched " + launched, null);
                    break;
                }
                case "list_apps": {
                    sendReply(id, cmd, true, listInstalledTvApps(), null);
                    break;
                }
                case "smart_home": {
                    String requestedInput = args.optString("inputId", "").trim();
                    String summary = performSmartHome(requestedInput);
                    sendReply(id, cmd, true, summary, null);
                    break;
                }
                case "sync_config": {
                    Prefs.setCachedConfigJson(this, args.toString());
                    String oid = args.optString("onnInputId", "").trim();
                    if (!oid.isEmpty() && oid.matches("^[A-Za-z0-9_.-]{1,64}$")) {
                        Prefs.setOnnInputId(this, oid);
                    }
                    String remoteUiVer = args.optString("tvHomeVersion", "").trim();
                    log("Synced cloud config locally (" + args.toString().length() + " bytes)");
                    notifyUi();
                    sendReply(id, cmd, true, "Config cached locally", null);
                    if ((!remoteUiVer.isEmpty() && !remoteUiVer.equals(Prefs.getTvHomeVersion(this)))
                            || !Prefs.getTvHomeCacheFile(this).isFile()) {
                        fetchAndCacheTvHome(true);
                    }
                    break;
                }
                case "reload_tv_home": {
                    String ver = fetchAndCacheTvHome(true);
                    sendReply(id, cmd, ver != null, ver != null ? ("Reloaded TV Home " + ver) : null,
                            ver != null ? null : "Failed to fetch /tv-home from cloud");
                    break;
                }
                case "lg_connect": {
                    String ip = Prefs.getLgIp(this);
                    if (ip.isEmpty()) throw new IllegalStateException("Set LG TV IP first");
                    lgClient.connect(ip, Prefs.getLgClientKey(this));
                    sendReply(id, cmd, true, "Connecting to LG TV at " + ip, null);
                    break;
                }
                case "lg_list_inputs": {
                    JSONObject res = lgClient.listInputs();
                    cacheInputsFromResponse(res);
                    sendReply(id, cmd, true, res, null);
                    break;
                }
                case "lg_switch_input": {
                    String inputId = args.optString("inputId", "");
                    JSONObject res = lgClient.switchInput(inputId);
                    sendReply(id, cmd, true, res, null);
                    break;
                }
                case "lg_volume_up": {
                    sendReply(id, cmd, true, lgClient.volumeUp(), null);
                    break;
                }
                case "lg_volume_down": {
                    sendReply(id, cmd, true, lgClient.volumeDown(), null);
                    break;
                }
                case "lg_get_volume": {
                    sendReply(id, cmd, true, lgClient.getVolume(), null);
                    break;
                }
                case "lg_mute": {
                    boolean mute = args.optBoolean("mute", true);
                    sendReply(id, cmd, true, lgClient.setMute(mute), null);
                    break;
                }
                case "lg_power_off": {
                    JSONObject res = lgClient.powerOff();
                    sendReply(id, cmd, true, res, null);
                    // Close LG socket immediately so lgRegistered flips to false (avoiding stale ON state)
                    lgClient.disconnect();
                    break;
                }
                case "wake_screen": {
                    String res = triggerAndroidScreenWake();
                    sendReply(id, cmd, true, res, null);
                    break;
                }
                case "wake_wol": {
                    String mac = Prefs.getLgMac(this);
                    String ip = Prefs.getLgIp(this);
                    if (mac.isEmpty()) throw new IllegalStateException("Set LG TV MAC address first");
                    String res = LgTvClient.sendWakeOnLan(mac, ip);
                    log("WOL: " + res);
                    sendReply(id, cmd, true, res, null);
                    break;
                }
                case "wake_all": {
                    StringBuilder summary = new StringBuilder();
                    String mac = Prefs.getLgMac(this);
                    if (!mac.isEmpty()) {
                        try {
                            summary.append("WOL: ").append(LgTvClient.sendWakeOnLan(mac, Prefs.getLgIp(this))).append("; ");
                        } catch (Exception e) {
                            summary.append("WOL err: ").append(e.getMessage()).append("; ");
                        }
                    }
                    summary.append(triggerAndroidScreenWake()).append("; ");
                    if (atvClient != null && atvClient.isReady()) {
                        try {
                            atvClient.sendKeyByName("WAKEUP");
                            summary.append("ATVRP WAKEUP sent");
                        } catch (Exception e) {
                            summary.append("ATVRP err: ").append(e.getMessage());
                        }
                    } else {
                        summary.append("ATVRP not connected");
                    }
                    log("WAKE_ALL: " + summary);
                    sendReply(id, cmd, true, summary.toString(), null);
                    break;
                }
                default:
                    throw new IllegalArgumentException("Command not allowlisted: " + cmd);
            }
        } catch (Exception e) {
            log("CMD ERR [" + cmd + "]: " + e.getMessage());
            sendReply(id, cmd, false, null, e.getMessage());
        }
    }

    private static int mapMediaKey(String key) {
        switch (key) {
            case "PLAY_PAUSE": return KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE;
            case "NEXT": return KeyEvent.KEYCODE_MEDIA_NEXT;
            case "PREVIOUS": return KeyEvent.KEYCODE_MEDIA_PREVIOUS;
            case "REWIND": return KeyEvent.KEYCODE_MEDIA_REWIND;
            case "FAST_FORWARD": return KeyEvent.KEYCODE_MEDIA_FAST_FORWARD;
            case "STOP": return KeyEvent.KEYCODE_MEDIA_STOP;
            default: return 0;
        }
    }

    private String launchPackageValidated(String pkg) {
        if (!pkg.matches("^[a-zA-Z][a-zA-Z0-9_]*(\\.[a-zA-Z0-9_]+)+$")) {
            throw new IllegalArgumentException("Invalid package name");
        }
        PackageManager pm = getPackageManager();
        Intent i = pm.getLeanbackLaunchIntentForPackage(pkg);
        if (i == null) i = pm.getLaunchIntentForPackage(pkg);
        if (i == null) {
            throw new IllegalStateException("App not installed on Onn: " + pkg);
        }
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (!RemoteAccessibilityService.startActivityFromService(i)) {
            startActivity(i);
        }
        return pkg;
    }

    private JSONArray listInstalledTvApps() throws Exception {
        PackageManager pm = getPackageManager();
        Set<String> seen = new HashSet<>();
        List<JSONObject> items = new ArrayList<>();

        String[] cats = new String[]{Intent.CATEGORY_LEANBACK_LAUNCHER, Intent.CATEGORY_LAUNCHER};
        for (String cat : cats) {
            Intent query = new Intent(Intent.ACTION_MAIN);
            query.addCategory(cat);
            List<ResolveInfo> list = pm.queryIntentActivities(query, 0);
            for (ResolveInfo ri : list) {
                if (ri.activityInfo == null) continue;
                String pkg = ri.activityInfo.packageName;
                if (pkg == null || seen.contains(pkg)) continue;
                seen.add(pkg);
                CharSequence lbl = ri.loadLabel(pm);
                String name = lbl != null ? lbl.toString().trim() : pkg;
                if (name.isEmpty()) name = pkg;
                JSONObject o = new JSONObject();
                o.put("name", name);
                o.put("pkg", pkg);
                items.add(o);
            }
        }
        Collections.sort(items, Comparator.comparing(o -> o.optString("name", "").toLowerCase(Locale.US)));
        JSONArray arr = new JSONArray();
        for (JSONObject o : items) arr.put(o);
        return arr;
    }

    private String fetchAndCacheTvHome(boolean force) {
        String relayUrl = Prefs.getRelayUrl(this);
        String token = Prefs.getRelayToken(this);
        if (relayUrl.isEmpty() || token.isEmpty()) return null;
        File cacheFile = Prefs.getTvHomeCacheFile(this);
        if (!force && cacheFile.isFile()) return Prefs.getTvHomeVersion(this);

        HttpURLConnection conn = null;
        try {
            String httpUrl = relayUrl
                    .replaceFirst("^wss://", "https://")
                    .replaceFirst("^ws://", "http://")
                    .replaceFirst("/onn$", "/tv-home");
            if (!httpUrl.endsWith("/tv-home")) return null;

            conn = (HttpURLConnection) new URL(httpUrl).openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(8000);
            conn.setRequestProperty("Authorization", "Bearer " + token);

            int code = conn.getResponseCode();
            if (code != 200) {
                log("TV Home fetch failed: HTTP " + code);
                return null;
            }
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            try (InputStream in = conn.getInputStream()) {
                byte[] buf = new byte[4096];
                int n;
                while ((n = in.read(buf)) >= 0) baos.write(buf, 0, n);
            }
            String html = new String(baos.toByteArray(), StandardCharsets.UTF_8);
            if (!html.contains("<html") || !html.contains("</html>")) {
                log("TV Home fetch rejected: invalid HTML payload");
                return null;
            }
            String ver = conn.getHeaderField("X-Tv-Home-Version");
            if (ver == null || ver.trim().isEmpty()) ver = "cached-" + html.length();

            File tmp = new File(cacheFile.getParentFile(), "tv_home.html.tmp");
            try (FileOutputStream out = new FileOutputStream(tmp)) {
                out.write(html.getBytes(StandardCharsets.UTF_8));
            }
            if (!tmp.renameTo(cacheFile)) {
                try (FileOutputStream out = new FileOutputStream(cacheFile)) {
                    out.write(html.getBytes(StandardCharsets.UTF_8));
                }
                tmp.delete();
            }
            Prefs.setTvHomeVersion(this, ver.trim());
            log("Cached cloud TV Home UI (" + ver.trim() + ", " + html.length() + " bytes)");
            Intent i = new Intent(ACTION_TV_HOME_UPDATED);
            i.setPackage(getPackageName());
            sendBroadcast(i);
            return ver.trim();
        } catch (Exception e) {
            log("TV Home fetch error: " + e.getMessage());
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private void cacheInputsFromResponse(JSONObject res) {
        if (res == null) return;
        autoDetectOnnInputId(res);
        JSONObject payload = res.optJSONObject("payload");
        if (payload != null) {
            JSONArray devices = payload.optJSONArray("devices");
            if (devices != null) {
                Prefs.setCachedInputsJson(this, devices.toString());
                notifyUi();
            }
        }
    }

    private void refreshAndCacheLgInputsQuietly() {
        try {
            if (lgClient == null) return;
            if (!lgClient.isRegistered()) {
                String ip = Prefs.getLgIp(this);
                String key = Prefs.getLgClientKey(this);
                if (!ip.isEmpty() && !key.isEmpty()) {
                    lgClient.connect(ip, key);
                    Thread.sleep(900);
                }
            }
            if (lgClient.isRegistered()) {
                JSONObject res = lgClient.listInputs();
                cacheInputsFromResponse(res);
                log("Cached LG HDMI inputs for Home screen.");
            }
        } catch (Exception e) {
            log("Refresh LG inputs failed: " + e.getMessage());
        }
    }

    private void probeLgAfterScreenOff() {
        try {
            if (destroyed || lgClient == null || !lgClient.isRegistered()) return;
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            if (pm != null && pm.isInteractive()) return; // Woke back up already
            // If the user switched to another HDMI input (e.g. Switch 2), getVolume() succeeds in ~30ms.
            // If the LG TV was powered off with the physical remote, this throws/times out -> disconnect cleanly.
            lgClient.getVolume();
        } catch (Exception e) {
            log("LG unreachable after screen off (TV likely off): " + e.getMessage());
            if (lgClient != null) lgClient.disconnect();
        }
    }

    private void reconnectLgIfAwake() {
        try {
            if (destroyed || lgClient == null || lgClient.isRegistered()) return;
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            if (pm != null && !pm.isInteractive()) return;
            String ip = Prefs.getLgIp(this);
            String key = Prefs.getLgClientKey(this);
            if (!ip.isEmpty() && !key.isEmpty()) {
                lgClient.connect(ip, key);
            }
        } catch (Exception e) {
            log("LG auto-reconnect while awake failed: " + e.getMessage());
        }
    }

    private void switchLgInputFromUi(String inputId) {
        try {
            if (lgClient == null) return;
            if (!lgClient.isRegistered()) {
                String ip = Prefs.getLgIp(this);
                String key = Prefs.getLgClientKey(this);
                if (!ip.isEmpty() && !key.isEmpty()) {
                    lgClient.connect(ip, key);
                    Thread.sleep(800);
                }
            }
            if (lgClient.isRegistered()) {
                lgClient.switchInput(inputId);
                log("Home screen switched LG TV -> " + inputId);
            } else {
                log("Cannot switch input " + inputId + ": LG TV not connected.");
            }
        } catch (Exception e) {
            log("Switch input error: " + e.getMessage());
        }
    }

    private void autoDetectOnnInputId(JSONObject listInputsResp) {
        try {
            if (listInputsResp == null) return;
            JSONObject payload = listInputsResp.optJSONObject("payload");
            if (payload == null) return;
            JSONArray devices = payload.optJSONArray("devices");
            if (devices == null) return;
            String deviceName = Settings.Global.getString(getContentResolver(), Settings.Global.DEVICE_NAME);
            String deviceNameLower = deviceName == null ? "" : deviceName.trim().toLowerCase(Locale.US);
            for (int i = 0; i < devices.length(); i++) {
                JSONObject dev = devices.optJSONObject(i);
                if (dev == null) continue;
                String id = dev.optString("id", "");
                String label = dev.optString("label", "").toLowerCase(Locale.US);
                boolean looksLikeOnn = label.contains("onn");
                if (!looksLikeOnn) {
                    JSONArray sub = dev.optJSONArray("subList");
                    if (sub != null) {
                        for (int j = 0; j < sub.length(); j++) {
                            JSONObject s = sub.optJSONObject(j);
                            if (s == null) continue;
                            String brand = s.optString("brandName", "").toLowerCase(Locale.US);
                            String osd = s.optString("osdName", "").toLowerCase(Locale.US);
                            if (brand.contains("onn") || osd.contains("onn")
                                    || (!deviceNameLower.isEmpty() && osd.equals(deviceNameLower))) {
                                looksLikeOnn = true;
                                break;
                            }
                        }
                    }
                }
                if (looksLikeOnn && !id.isEmpty()) {
                    Prefs.setOnnInputId(this, id);
                    log("Auto-detected Onn HDMI input: " + id);
                    return;
                }
            }
        } catch (Exception ignored) {}
    }

    private String performSmartHome(String requestedInputId) throws Exception {
        StringBuilder sb = new StringBuilder();
        String targetInput = requestedInputId != null && !requestedInputId.isEmpty()
                ? requestedInputId
                : Prefs.getOnnInputId(this);

        if (lgClient != null && lgClient.isRegistered()) {
            if (targetInput.isEmpty()) {
                try {
                    autoDetectOnnInputId(lgClient.listInputs());
                    targetInput = Prefs.getOnnInputId(this);
                } catch (Exception ignored) {}
            }
            if (!targetInput.isEmpty()) {
                try {
                    lgClient.switchInput(targetInput);
                    sb.append("LG->").append(targetInput).append("; ");
                } catch (Exception e) {
                    sb.append("LG switch err: ").append(e.getMessage()).append("; ");
                }
            }
        }

        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        if (pm != null && !pm.isInteractive()) {
            triggerAndroidScreenWake();
            sb.append("Woke Onn; ");
            try { Thread.sleep(350); } catch (InterruptedException ignored) {}
        }

        if (RemoteAccessibilityService.isConnected()) {
            boolean ok = RemoteAccessibilityService.performKey("HOME");
            sb.append("HOME=").append(ok);
        } else {
            sb.append("HOME skipped (Accessibility not connected)");
        }
        return sb.toString();
    }

    private String launchAllowlistedApp(String appKey) {
        String[] pkgs = ALLOWED_APPS.get(appKey);
        if (pkgs == null) throw new IllegalArgumentException("App not allowlisted: " + appKey);

        // Try ATVRP v2 app link first for supported streaming apps (bypasses Android 14 background activity restrictions)
        if (atvClient != null && atvClient.isReady()) {
            String link = null;
            if ("youtube".equals(appKey)) link = "https://www.youtube.com";
            else if ("spotify".equals(appKey)) link = "https://open.spotify.com";
            if (link != null) {
                try {
                    atvClient.sendLaunchAppLink(link);
                    return appKey + " (via ATVRP app_link)";
                } catch (Exception e) {
                    log("ATVRP app_link failed, falling back to Intent: " + e.getMessage());
                }
            }
        }

        PackageManager pm = getPackageManager();
        for (String pkg : pkgs) {
            Intent i = pm.getLeanbackLaunchIntentForPackage(pkg);
            if (i == null) i = pm.getLaunchIntentForPackage(pkg);
            if (i != null) {
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                if (!RemoteAccessibilityService.startActivityFromService(i)) {
                    startActivity(i);
                }
                return pkg;
            }
        }
        throw new IllegalStateException("App not installed on Onn: " + appKey);
    }

    @SuppressWarnings("deprecation")
    private String triggerAndroidScreenWake() {
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        if (pm != null) {
            PowerManager.WakeLock wl = pm.newWakeLock(
                    PowerManager.SCREEN_BRIGHT_WAKE_LOCK
                            | PowerManager.ACQUIRE_CAUSES_WAKEUP
                            | PowerManager.ON_AFTER_RELEASE,
                    "tvfreedom:screenwake");
            wl.acquire(5000L);
        }
        Intent wakeIntent = new Intent(this, MainActivity.class);
        wakeIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        wakeIntent.putExtra("wake_trigger", true);
        if (!RemoteAccessibilityService.startActivityFromService(wakeIntent)) {
            startActivity(wakeIntent);
        }
        log("Triggered Android screen wake + MainActivity (HDMI-CEC One Touch Play)");
        return "Screen wake lock + Activity wake triggered";
    }

    private void log(String message) {
        String ts = new SimpleDateFormat("HH:mm:ss", Locale.US).format(new Date());
        String line = "[" + ts + "] " + message;
        Log.i(TAG, line);
        synchronized (LOG_RING) {
            LOG_RING.addLast(line);
            while (LOG_RING.size() > 60) LOG_RING.removeFirst();
        }
        notifyUi();
        SimpleWebSocket s = relayWs;
        if (s != null && s.isOpen()) {
            try {
                JSONObject ev = new JSONObject();
                ev.put("type", "log");
                ev.put("line", line);
                s.sendText(ev.toString());
            } catch (Exception ignored) {}
        }
    }

    private void notifyUi() {
        Intent i = new Intent(ACTION_UI_UPDATE);
        i.setPackage(getPackageName());
        sendBroadcast(i);
    }
}
