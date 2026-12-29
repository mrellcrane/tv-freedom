package com.tvfreedom.testapp;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Base64;
import android.view.KeyEvent;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * TV Freedom — Cloud-served, offline-cached lightweight Google TV home screen
 * (inspired by free-my-tv, MIT License).
 *
 * - Loads locally cached `tv_home.html` (synced automatically from Cloudflare `/tv-home`).
 * - Works 100% offline using cached HTML + cached apps + cached LG HDMI inputs.
 * - Exposes a strictly allowlisted `window.TvFreedom` bridge to launch apps and switch LG inputs.
 * - Blocks all external WebView navigation so untrusted content can never access the bridge.
 */
public final class MainActivity extends Activity {
    private static final String LOCAL_BASE_URL = "https://tv-freedom.local/";
    private static final Map<String, String> BANNER_CACHE = new ConcurrentHashMap<>();
    private static final Map<String, String> ICON_CACHE = new ConcurrentHashMap<>();

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Runnable clearWakeRunnable = this::clearWakeFlags;

    private WebView webView;
    private volatile boolean pageLoaded = false;

    private final BroadcastReceiver uiReceiver = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (intent == null) return;
            String action = intent.getAction();
            if (AgentService.ACTION_TV_HOME_UPDATED.equals(action)) {
                loadHomeHtml();
            } else {
                pushStateToWebView();
            }
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Never leave setTurnScreenOn(true) or FLAG_KEEP_SCREEN_ON active on the Home screen,
        // otherwise HDMI-CEC / display changes during LG TV standby wake the Onn and turn the TV back on.
        clearWakeFlags();
        applyWakeTriggerIfRequested(getIntent());

        setupWebView();
        boolean reconfigured = applyIntentConfig(getIntent());
        startAgent(reconfigured ? AgentService.ACTION_RECONNECT : null);
        loadHomeHtml();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        applyWakeTriggerIfRequested(intent);
        if (applyIntentConfig(intent)) {
            startAgent(AgentService.ACTION_RECONNECT);
        }
        pushStateToWebView();
    }

    private void applyWakeTriggerIfRequested(Intent intent) {
        if (intent == null || !intent.getBooleanExtra("wake_trigger", false)) {
            return;
        }
        // Consume the extra immediately so system recreations can never replay a wake
        intent.removeExtra("wake_trigger");
        if (Build.VERSION.SDK_INT >= 27) {
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        mainHandler.removeCallbacks(clearWakeRunnable);
        mainHandler.postDelayed(clearWakeRunnable, 2500L);
    }

    private void clearWakeFlags() {
        mainHandler.removeCallbacks(clearWakeRunnable);
        if (Build.VERSION.SDK_INT >= 27) {
            setTurnScreenOn(false);
            setShowWhenLocked(false);
        }
        getWindow().clearFlags(
                WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                        | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                        | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    @Override
    protected void onResume() {
        super.onResume();
        IntentFilter f = new IntentFilter();
        f.addAction(AgentService.ACTION_UI_UPDATE);
        f.addAction(AgentService.ACTION_TV_HOME_UPDATED);
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(uiReceiver, f, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(uiReceiver, f);
        }
        if (webView != null) webView.requestFocus();
        pushStateToWebView();
    }

    @Override
    protected void onPause() {
        super.onPause();
        clearWakeFlags();
        try { unregisterReceiver(uiReceiver); } catch (Exception ignored) {}
    }

    @Override
    protected void onStop() {
        super.onStop();
        clearWakeFlags();
    }

    @Override
    protected void onDestroy() {
        mainHandler.removeCallbacks(clearWakeRunnable);
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        // Handled inside WebView (closes modals; stays on Home screen)
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event != null && event.getAction() == KeyEvent.ACTION_DOWN && webView != null && pageLoaded) {
            String jsKey = mapAndroidKeyToJs(event.getKeyCode());
            if (jsKey != null) {
                webView.evaluateJavascript(
                        "window.dispatchEvent(new KeyboardEvent('keydown',{key:'" + jsKey + "',bubbles:true,cancelable:true}));",
                        null);
                return true;
            }
        }
        if (event != null && event.getAction() == KeyEvent.ACTION_UP && mapAndroidKeyToJs(event.getKeyCode()) != null) {
            return true;
        }
        return super.dispatchKeyEvent(event);
    }

    private static String mapAndroidKeyToJs(int keyCode) {
        switch (keyCode) {
            case KeyEvent.KEYCODE_DPAD_UP: return "ArrowUp";
            case KeyEvent.KEYCODE_DPAD_DOWN: return "ArrowDown";
            case KeyEvent.KEYCODE_DPAD_LEFT: return "ArrowLeft";
            case KeyEvent.KEYCODE_DPAD_RIGHT: return "ArrowRight";
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_ENTER:
            case KeyEvent.KEYCODE_NUMPAD_ENTER: return "Enter";
            case KeyEvent.KEYCODE_BACK:
            case KeyEvent.KEYCODE_ESCAPE: return "Backspace";
            default: return null;
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void setupWebView() {
        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#060A13"));
        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setMediaPlaybackRequiresUserGesture(true);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // Hard security lock: never allow navigating away to external URLs
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pageLoaded = true;
                pushStateToWebView();
            }
        });

        webView.addJavascriptInterface(new TvBridge(), "TvFreedom");
        setContentView(webView);
        webView.requestFocus();
    }

    private void loadHomeHtml() {
        if (webView == null) return;
        pageLoaded = false;
        String html = readCachedHtml();
        if (html == null || html.isEmpty()) {
            html = FALLBACK_HTML;
        }
        webView.loadDataWithBaseURL(LOCAL_BASE_URL, html, "text/html", "UTF-8", null);
    }

    private String readCachedHtml() {
        File f = Prefs.getTvHomeCacheFile(this);
        if (!f.isFile()) return null;
        try (FileInputStream in = new FileInputStream(f);
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[4096];
            int n;
            while ((n = in.read(buf)) >= 0) out.write(buf, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        } catch (Exception e) {
            return null;
        }
    }

    private void pushStateToWebView() {
        if (webView == null || !pageLoaded) return;
        String json = buildStateJson();
        webView.post(() -> {
            if (webView != null && pageLoaded) {
                webView.evaluateJavascript("window.onTvFreedomState && window.onTvFreedomState(" + json + ");", null);
            }
        });
    }

    private boolean applyIntentConfig(Intent intent) {
        if (intent == null) return false;
        boolean changed = false;
        String rUrl = intent.getStringExtra("relay_url");
        if (rUrl != null && !rUrl.trim().isEmpty()) {
            Prefs.setRelayUrl(this, rUrl);
            changed = true;
        }
        String rTok = intent.getStringExtra("relay_token");
        if (rTok != null && !rTok.trim().isEmpty()) {
            Prefs.setRelayToken(this, rTok);
            changed = true;
        }
        String lgIp = intent.getStringExtra("lg_ip");
        if (lgIp != null && !lgIp.trim().isEmpty()) {
            Prefs.setLgIp(this, lgIp);
            changed = true;
        }
        String lgMac = intent.getStringExtra("lg_mac");
        if (lgMac != null && !lgMac.trim().isEmpty()) {
            Prefs.setLgMac(this, lgMac);
            changed = true;
        }
        return changed;
    }

    private void startAgent(String action) {
        Intent svc = new Intent(this, AgentService.class);
        if (action != null) svc.setAction(action);
        if (Build.VERSION.SDK_INT >= 26) {
            startForegroundService(svc);
        } else {
            startService(svc);
        }
    }

    private String buildStateJson() {
        try {
            JSONObject root = new JSONObject();
            root.put("cloudConnected", AgentService.isRelayConnected());
            root.put("lgReady", AgentService.isLgReady());
            root.put("lgState", AgentService.getLastLgState());
            root.put("a11yConnected", RemoteAccessibilityService.isConnected());
            root.put("overrideHome", Prefs.getOverrideHome(this));
            root.put("lgIp", Prefs.getLgIp(this));
            root.put("onnInputId", Prefs.getOnnInputId(this));
            root.put("tvHomeVersion", Prefs.getTvHomeVersion(this));
            root.put("logs", AgentService.getLogSnapshot());

            JSONArray appsOut = new JSONArray();
            JSONObject inputLabels = new JSONObject();
            String cfgJson = Prefs.getCachedConfigJson(this);
            if (!cfgJson.isEmpty()) {
                try {
                    JSONObject cfg = new JSONObject(cfgJson);
                    JSONArray cfgApps = cfg.optJSONArray("apps");
                    if (cfgApps != null) {
                        for (int i = 0; i < cfgApps.length(); i++) {
                            JSONObject a = cfgApps.optJSONObject(i);
                            if (a == null) continue;
                            appsOut.put(enrichAppJson(a));
                        }
                    }
                    JSONObject lbls = cfg.optJSONObject("inputLabels");
                    if (lbls != null) inputLabels = lbls;
                } catch (Exception ignored) {}
            }
            if (appsOut.length() == 0) {
                appsOut.put(enrichAppJson(new JSONObject().put("name", "Jellyfin").put("pkg", "org.jellyfin.androidtv").put("color", "#7c3aed")));
                appsOut.put(enrichAppJson(new JSONObject().put("name", "YouTube").put("pkg", "com.google.android.youtube.tv").put("color", "#dc2626")));
                appsOut.put(enrichAppJson(new JSONObject().put("name", "Spotify").put("pkg", "com.spotify.tv.android").put("color", "#16a34a")));
            }
            root.put("apps", appsOut);
            root.put("inputLabels", inputLabels);

            JSONArray inputsOut = new JSONArray();
            String inputsJson = Prefs.getCachedInputsJson(this);
            if (!inputsJson.isEmpty()) {
                try { inputsOut = new JSONArray(inputsJson); } catch (Exception ignored) {}
            }
            root.put("inputs", inputsOut);
            return root.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    private JSONObject enrichAppJson(JSONObject src) throws Exception {
        JSONObject o = new JSONObject();
        String name = src.optString("name", "");
        String pkg = src.optString("pkg", "");
        String color = src.optString("color", "#0284c7");
        o.put("name", name);
        o.put("pkg", pkg);
        o.put("color", color);
        String banner = getBannerDataUri(pkg);
        if (banner != null && !banner.isEmpty()) {
            o.put("bannerDataUri", banner);
        } else {
            String icon = getIconDataUri(pkg);
            if (icon != null && !icon.isEmpty()) o.put("iconDataUri", icon);
        }
        return o;
    }

    private String getBannerDataUri(String pkg) {
        if (pkg == null || pkg.isEmpty()) return "";
        if (BANNER_CACHE.containsKey(pkg)) return BANNER_CACHE.get(pkg);
        String res = "";
        try {
            Drawable d = getPackageManager().getApplicationBanner(pkg);
            if (d != null) res = drawableToDataUri(d, 320, 180);
        } catch (Exception ignored) {}
        BANNER_CACHE.put(pkg, res);
        return res;
    }

    private String getIconDataUri(String pkg) {
        if (pkg == null || pkg.isEmpty()) return "";
        if (ICON_CACHE.containsKey(pkg)) return ICON_CACHE.get(pkg);
        String res = "";
        try {
            Drawable d = getPackageManager().getApplicationIcon(pkg);
            if (d != null) res = drawableToDataUri(d, 128, 128);
        } catch (Exception ignored) {}
        ICON_CACHE.put(pkg, res);
        return res;
    }

    private static String drawableToDataUri(Drawable d, int maxW, int maxH) {
        Bitmap bmp;
        if (d instanceof BitmapDrawable && ((BitmapDrawable) d).getBitmap() != null) {
            Bitmap src = ((BitmapDrawable) d).getBitmap();
            int w = Math.min(maxW, Math.max(1, src.getWidth()));
            int h = Math.min(maxH, Math.max(1, src.getHeight()));
            bmp = Bitmap.createScaledBitmap(src, w, h, true);
        } else {
            int w = d.getIntrinsicWidth() > 0 ? Math.min(maxW, d.getIntrinsicWidth()) : maxW;
            int h = d.getIntrinsicHeight() > 0 ? Math.min(maxH, d.getIntrinsicHeight()) : maxH;
            bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
            Canvas c = new Canvas(bmp);
            d.setBounds(0, 0, w, h);
            d.draw(c);
        }
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        bmp.compress(Bitmap.CompressFormat.PNG, 90, baos);
        return "data:image/png;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
    }

    /** Strictly allowlisted JS bridge exposed only to our locally-cached TV Home HTML. */
    private final class TvBridge {
        @JavascriptInterface
        public String getStateJson() {
            return buildStateJson();
        }

        @JavascriptInterface
        public String getInstalledAppsJson() {
            try {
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
                        if (pkg == null || seen.contains(pkg) || getPackageName().equals(pkg)) continue;
                        seen.add(pkg);
                        CharSequence lbl = ri.loadLabel(pm);
                        String name = lbl != null ? lbl.toString().trim() : pkg;
                        if (name.isEmpty()) name = pkg;
                        items.add(new JSONObject().put("name", name).put("pkg", pkg));
                    }
                }
                Collections.sort(items, Comparator.comparing(o -> o.optString("name", "").toLowerCase(Locale.US)));
                JSONArray arr = new JSONArray();
                for (JSONObject o : items) arr.put(o);
                return arr.toString();
            } catch (Exception e) {
                return "[]";
            }
        }

        @JavascriptInterface
        public void launchApp(String pkg) {
            if (pkg == null || !pkg.matches("^[a-zA-Z][a-zA-Z0-9_]*(\\.[a-zA-Z0-9_]+)+$")) return;
            runOnUiThread(() -> {
                try {
                    PackageManager pm = getPackageManager();
                    Intent i = pm.getLeanbackLaunchIntentForPackage(pkg);
                    if (i == null) i = pm.getLaunchIntentForPackage(pkg);
                    if (i == null) {
                        Toast.makeText(MainActivity.this, "App not installed: " + pkg, Toast.LENGTH_SHORT).show();
                        return;
                    }
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(i);
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Failed to open app", Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public void switchInput(String inputId) {
            if (inputId == null || !inputId.matches("^[A-Za-z0-9_.-]{1,64}$")) return;
            runOnUiThread(() -> {
                Intent svc = new Intent(MainActivity.this, AgentService.class);
                svc.setAction(AgentService.ACTION_SWITCH_INPUT);
                svc.putExtra("inputId", inputId);
                if (Build.VERSION.SDK_INT >= 26) startForegroundService(svc);
                else startService(svc);
            });
        }

        @JavascriptInterface
        public void refreshInputs() {
            runOnUiThread(() -> startAgent(
                    AgentService.isLgReady() ? AgentService.ACTION_REFRESH_INPUTS : AgentService.ACTION_CONNECT_LG));
        }

        @JavascriptInterface
        public void openSystemSettings() {
            runOnUiThread(() -> {
                try { startActivity(new Intent(Settings.ACTION_SETTINGS)); } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void toggleHomeOverride() {
            runOnUiThread(() -> {
                boolean next = !Prefs.getOverrideHome(MainActivity.this);
                Prefs.setOverrideHome(MainActivity.this, next);
                pushStateToWebView();
            });
        }

        @JavascriptInterface
        public void reconnectAll() {
            runOnUiThread(() -> {
                startAgent(AgentService.ACTION_RECONNECT);
                startAgent(AgentService.ACTION_CONNECT_LG);
                startAgent(AgentService.ACTION_RELOAD_TV_HOME);
            });
        }
    }

    /** Minimal built-in fallback shown only before the first cloud TV Home sync completes. */
    private static final String FALLBACK_HTML =
            "<!doctype html><html><head><meta charset='utf-8'/><style>"
            + "body{margin:0;height:100vh;display:flex;flex-direction:column;justify-content:center;align-items:center;"
            + "background:#060a13;color:#f8fafc;font-family:sans-serif;gap:16px}"
            + "button{background:#1e293b;color:#fff;border:2px solid #38bdf8;border-radius:14px;padding:14px 24px;font-size:18px;font-weight:700}"
            + "</style></head><body>"
            + "<h1>TV Freedom</h1>"
            + "<div style='color:#94a3b8'>Syncing home screen from Cloudflare…</div>"
            + "<div style='display:flex;gap:14px'>"
            + "<button onclick=\"TvFreedom.launchApp('org.jellyfin.androidtv')\">Jellyfin</button>"
            + "<button onclick=\"TvFreedom.launchApp('com.google.android.youtube.tv')\">YouTube</button>"
            + "<button onclick=\"TvFreedom.launchApp('com.spotify.tv.android')\">Spotify</button>"
            + "<button onclick=\"TvFreedom.openSystemSettings()\">Settings</button>"
            + "</div></body></html>";
}
