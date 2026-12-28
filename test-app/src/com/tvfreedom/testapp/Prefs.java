package com.tvfreedom.testapp;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.File;

/** Private on-device storage for runtime test configuration and LG client-key (nothing hardcoded). */
public final class Prefs {
    private static final String FILE = "tv_freedom_test_prefs";

    private static SharedPreferences sp(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }

    public static String getRelayUrl(Context ctx) { return sp(ctx).getString("relay_url", ""); }
    public static void setRelayUrl(Context ctx, String v) { sp(ctx).edit().putString("relay_url", v == null ? "" : v.trim()).apply(); }

    public static String getRelayToken(Context ctx) { return sp(ctx).getString("relay_token", ""); }
    public static void setRelayToken(Context ctx, String v) { sp(ctx).edit().putString("relay_token", v == null ? "" : v.trim()).apply(); }

    public static String getLgIp(Context ctx) { return sp(ctx).getString("lg_ip", ""); }
    public static void setLgIp(Context ctx, String v) { sp(ctx).edit().putString("lg_ip", v == null ? "" : v.trim()).apply(); }

    public static String getLgMac(Context ctx) { return sp(ctx).getString("lg_mac", ""); }
    public static void setLgMac(Context ctx, String v) { sp(ctx).edit().putString("lg_mac", v == null ? "" : v.trim()).apply(); }

    public static String getLgClientKey(Context ctx) { return sp(ctx).getString("lg_client_key", ""); }
    public static void setLgClientKey(Context ctx, String v) { sp(ctx).edit().putString("lg_client_key", v == null ? "" : v.trim()).apply(); }

    public static boolean getHoldWakeLock(Context ctx) { return sp(ctx).getBoolean("hold_wakelock", true); }
    public static void setHoldWakeLock(Context ctx, boolean v) { sp(ctx).edit().putBoolean("hold_wakelock", v).apply(); }

    public static String getOnnInputId(Context ctx) { return sp(ctx).getString("onn_input_id", ""); }
    public static void setOnnInputId(Context ctx, String v) { sp(ctx).edit().putString("onn_input_id", v == null ? "" : v.trim()).apply(); }

    public static String getCachedConfigJson(Context ctx) { return sp(ctx).getString("cached_config_json", ""); }
    public static void setCachedConfigJson(Context ctx, String v) { sp(ctx).edit().putString("cached_config_json", v == null ? "" : v).apply(); }

    public static String getCachedInputsJson(Context ctx) { return sp(ctx).getString("cached_inputs_json", ""); }
    public static void setCachedInputsJson(Context ctx, String v) { sp(ctx).edit().putString("cached_inputs_json", v == null ? "" : v).apply(); }

    public static boolean getOverrideHome(Context ctx) { return sp(ctx).getBoolean("override_home", true); }
    public static void setOverrideHome(Context ctx, boolean v) { sp(ctx).edit().putBoolean("override_home", v).apply(); }

    public static String getTvHomeVersion(Context ctx) { return sp(ctx).getString("tv_home_version", ""); }
    public static void setTvHomeVersion(Context ctx, String v) { sp(ctx).edit().putString("tv_home_version", v == null ? "" : v.trim()).apply(); }

    public static File getTvHomeCacheFile(Context ctx) {
        return new File(ctx.getApplicationContext().getFilesDir(), "tv_home.html");
    }
}
