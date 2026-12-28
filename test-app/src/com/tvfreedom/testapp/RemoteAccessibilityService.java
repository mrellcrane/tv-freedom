package com.tvfreedom.testapp;

import android.accessibilityservice.AccessibilityService;
import android.content.Intent;
import android.os.Build;
import android.os.SystemClock;
import android.util.Log;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.json.JSONArray;

/**
 * AccessibilityService for TV Freedom on Android TV OS 14 (API 34):
 * - Injects D-pad, OK, Back, and Home globally without root or ADB.
 * - Exempts app launching from Android 14 Background Activity Launch (BAL) restrictions.
 * - Safely intercepts stock Google TV launcher (launcherx) without disabling/removing it.
 */
public final class RemoteAccessibilityService extends AccessibilityService {
    private static final String TAG = "TvFreedomTest";
    private static final String STOCK_LAUNCHER_1 = "com.google.android.apps.tv.launcherx";
    private static final String STOCK_LAUNCHER_2 = "com.google.android.tvlauncher";

    private static volatile RemoteAccessibilityService instance;
    private static volatile long lastInterceptMs = 0L;

    private static final Map<String, Integer> ALLOWED_ACTIONS;
    static {
        Map<String, Integer> m = new HashMap<>();
        m.put("BACK", GLOBAL_ACTION_BACK);
        m.put("HOME", GLOBAL_ACTION_HOME);
        m.put("DPAD_UP", GLOBAL_ACTION_DPAD_UP);
        m.put("DPAD_DOWN", GLOBAL_ACTION_DPAD_DOWN);
        m.put("DPAD_LEFT", GLOBAL_ACTION_DPAD_LEFT);
        m.put("DPAD_RIGHT", GLOBAL_ACTION_DPAD_RIGHT);
        m.put("DPAD_CENTER", GLOBAL_ACTION_DPAD_CENTER);
        ALLOWED_ACTIONS = Collections.unmodifiableMap(m);
    }

    public static boolean isConnected() {
        return instance != null;
    }

    public static boolean performKey(String keyName) {
        RemoteAccessibilityService svc = instance;
        if (svc == null) {
            throw new IllegalStateException("RemoteAccessibilityService is not enabled/connected");
        }
        String k = keyName == null ? "" : keyName.trim().toUpperCase(Locale.US);
        if ("HOME".equals(k) && Prefs.getOverrideHome(svc)) {
            svc.launchHomeScreenNow();
            return true;
        }
        Integer action = ALLOWED_ACTIONS.get(k);
        if (action == null) {
            throw new IllegalArgumentException("Key not allowlisted for Accessibility: " + k);
        }
        return svc.performGlobalAction(action);
    }

    public static JSONArray listSystemActions() {
        RemoteAccessibilityService svc = instance;
        if (svc == null) {
            throw new IllegalStateException("RemoteAccessibilityService is not enabled/connected");
        }
        JSONArray arr = new JSONArray();
        if (Build.VERSION.SDK_INT >= 30) {
            List<AccessibilityNodeInfo.AccessibilityAction> actions = svc.getSystemActions();
            if (actions != null) {
                for (AccessibilityNodeInfo.AccessibilityAction a : actions) {
                    arr.put(a.getId() + ":" + a.getLabel());
                }
            }
        }
        return arr;
    }

    public static boolean startActivityFromService(Intent intent) {
        RemoteAccessibilityService svc = instance;
        if (svc == null) return false;
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        svc.startActivity(intent);
        return true;
    }

    private void launchHomeScreenNow() {
        Intent home = new Intent(this, MainActivity.class);
        home.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_CLEAR_TOP
                | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        startActivity(home);
    }

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        instance = this;
        Log.i(TAG, "RemoteAccessibilityService connected.");
        try {
            Intent svc = new Intent(this, AgentService.class);
            if (Build.VERSION.SDK_INT >= 26) {
                startForegroundService(svc);
            } else {
                startService(svc);
            }
        } catch (Exception e) {
            Log.w(TAG, "Failed to ensure AgentService on a11y connect: " + e.getMessage());
        }
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event == null) return;
        if (event.getEventType() != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return;
        if (!Prefs.getOverrideHome(this)) return;

        CharSequence pkgCs = event.getPackageName();
        if (pkgCs == null) return;
        String pkg = pkgCs.toString();
        if (STOCK_LAUNCHER_1.equals(pkg) || STOCK_LAUNCHER_2.equals(pkg)) {
            long now = SystemClock.uptimeMillis();
            if (now - lastInterceptMs < 400L) return;
            lastInterceptMs = now;
            Log.i(TAG, "Intercepted stock launcher (" + pkg + ") -> bringing TV Freedom Home to front.");
            launchHomeScreenNow();
        }
    }

    @Override
    public void onInterrupt() {
        // Nothing to interrupt
    }

    @Override
    public boolean onUnbind(Intent intent) {
        if (instance == this) instance = null;
        Log.i(TAG, "RemoteAccessibilityService unbound.");
        return super.onUnbind(intent);
    }

    @Override
    public void onDestroy() {
        if (instance == this) instance = null;
        super.onDestroy();
    }
}
