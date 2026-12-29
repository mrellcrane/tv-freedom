package com.tvfreedom.testapp;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.InputMethod;
import android.content.Intent;
import android.graphics.Bitmap;
import android.hardware.HardwareBuffer;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Log;
import android.view.Display;
import android.view.KeyEvent;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.SurroundingText;
import java.io.ByteArrayOutputStream;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONArray;

/**
 * AccessibilityService for TV Freedom on Android TV OS 14 (API 34):
 * - Injects D-pad, OK, Back, and Home globally without root or ADB.
 * - Types text into active TV inputs via Android 13+ Accessibility InputMethod (with ACTION_SET_TEXT fallback).
 * - Captures on-demand non-DRM screen snapshots via Android 11+ takeScreenshot().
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

    public static final class ScreenshotPayload {
        public final byte[] jpegBytes;
        public final int width;
        public final int height;

        public ScreenshotPayload(byte[] jpegBytes, int width, int height) {
            this.jpegBytes = jpegBytes;
            this.width = width;
            this.height = height;
        }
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

    /**
     * Injects text into the active text box without replacing Gboard.
     * Primary: Android 13+ Accessibility InputMethod (commitText + performEditorAction).
     * Fallback: AccessibilityNodeInfo ACTION_SET_TEXT (+ ACTION_IME_ENTER).
     */
    public static String typeText(String rawText, boolean submit) {
        RemoteAccessibilityService svc = instance;
        if (svc == null) {
            throw new IllegalStateException("RemoteAccessibilityService is not enabled/connected");
        }
        String text = rawText == null ? "" : rawText;
        if (text.length() > 256) text = text.substring(0, 256);

        // 1. Primary path: Android 13+ (API 33+) Accessibility InputMethod
        if (Build.VERSION.SDK_INT >= 33) {
            InputMethod ime = svc.getInputMethod();
            if (ime != null) {
                InputMethod.AccessibilityInputConnection ic = ime.getCurrentInputConnection();
                if (ic != null) {
                    if (!text.isEmpty()) {
                        ic.commitText(text, 1, null);
                    }
                    String submitInfo = "";
                    if (submit) {
                        EditorInfo ei = ime.getCurrentInputEditorInfo();
                        int imeAction = ei != null ? (ei.imeOptions & EditorInfo.IME_MASK_ACTION) : EditorInfo.IME_ACTION_UNSPECIFIED;
                        if (imeAction != EditorInfo.IME_ACTION_NONE && imeAction != EditorInfo.IME_ACTION_UNSPECIFIED) {
                            ic.performEditorAction(imeAction);
                            submitInfo = ", editorAction=" + imeAction;
                        } else {
                            ic.performEditorAction(EditorInfo.IME_ACTION_SEARCH);
                            long now = SystemClock.uptimeMillis();
                            ic.sendKeyEvent(new KeyEvent(now, now, KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_ENTER, 0));
                            ic.sendKeyEvent(new KeyEvent(now, now, KeyEvent.ACTION_UP, KeyEvent.KEYCODE_ENTER, 0));
                            submitInfo = ", SEARCH+ENTER";
                        }
                    }
                    return "IME commitText (" + text.length() + " chars" + submitInfo + ")";
                }
            }
        }

        // 2. Fallback path: editable AccessibilityNodeInfo ACTION_SET_TEXT
        AccessibilityNodeInfo target = svc.findEditableTarget();
        if (target == null) {
            throw new IllegalStateException("No active text box found (focus a search/text field on the TV first)");
        }
        try {
            if (!text.isEmpty()) {
                String existing = "";
                CharSequence cur = target.getText();
                if (cur != null && !target.isShowingHintText()) {
                    existing = cur.toString();
                }
                Bundle args = new Bundle();
                args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, existing + text);
                boolean ok = target.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args);
                if (!ok) {
                    throw new IllegalStateException("Focused text box rejected ACTION_SET_TEXT");
                }
            }
            if (submit && Build.VERSION.SDK_INT >= 30) {
                target.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER.getId());
            }
            return "Node ACTION_SET_TEXT (" + text.length() + " chars" + (submit ? ", submitted" : "") + ")";
        } finally {
            target.recycle();
        }
    }

    /** Deletes `count` characters before the cursor in the active text field. */
    public static String deleteText(int count) {
        RemoteAccessibilityService svc = instance;
        if (svc == null) {
            throw new IllegalStateException("RemoteAccessibilityService is not enabled/connected");
        }
        int n = Math.max(1, Math.min(64, count));

        if (Build.VERSION.SDK_INT >= 33) {
            InputMethod ime = svc.getInputMethod();
            if (ime != null) {
                InputMethod.AccessibilityInputConnection ic = ime.getCurrentInputConnection();
                if (ic != null) {
                    if (n == 1) {
                        long now = SystemClock.uptimeMillis();
                        ic.sendKeyEvent(new KeyEvent(now, now, KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_DEL, 0));
                        ic.sendKeyEvent(new KeyEvent(now, now, KeyEvent.ACTION_UP, KeyEvent.KEYCODE_DEL, 0));
                    } else {
                        ic.deleteSurroundingText(n, 0);
                    }
                    return "IME backspace (" + n + ")";
                }
            }
        }

        AccessibilityNodeInfo target = svc.findEditableTarget();
        if (target == null) {
            throw new IllegalStateException("No active text box found");
        }
        try {
            CharSequence cur = target.getText();
            String s = (cur != null && !target.isShowingHintText()) ? cur.toString() : "";
            String next = s.length() <= n ? "" : s.substring(0, s.length() - n);
            Bundle args = new Bundle();
            args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, next);
            target.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args);
            return "Node backspace (" + n + ")";
        } finally {
            target.recycle();
        }
    }

    /** Clears all text in the active text field. */
    public static String clearText() {
        RemoteAccessibilityService svc = instance;
        if (svc == null) {
            throw new IllegalStateException("RemoteAccessibilityService is not enabled/connected");
        }

        if (Build.VERSION.SDK_INT >= 33) {
            InputMethod ime = svc.getInputMethod();
            if (ime != null) {
                InputMethod.AccessibilityInputConnection ic = ime.getCurrentInputConnection();
                if (ic != null) {
                    SurroundingText st = ic.getSurroundingText(512, 512, 0);
                    if (st != null && st.getText() != null) {
                        int total = st.getText().length();
                        if (total > 0) {
                            ic.deleteSurroundingText(512, 512);
                        }
                    } else {
                        ic.deleteSurroundingText(512, 512);
                    }
                    return "IME cleared text";
                }
            }
        }

        AccessibilityNodeInfo target = svc.findEditableTarget();
        if (target == null) {
            throw new IllegalStateException("No active text box found");
        }
        try {
            Bundle args = new Bundle();
            args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, "");
            target.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args);
            return "Node cleared text";
        } finally {
            target.recycle();
        }
    }

    /**
     * Captures a live on-demand JPEG screenshot via Android 11+ AccessibilityService.takeScreenshot().
     * Respects Android FLAG_SECURE (DRM video remains black) and never persists images to disk.
     */
    public static ScreenshotPayload captureScreenshotJpeg(int maxWidth, int quality) throws Exception {
        RemoteAccessibilityService svc = instance;
        if (svc == null) {
            throw new IllegalStateException("RemoteAccessibilityService is not enabled/connected");
        }
        if (Build.VERSION.SDK_INT < 30) {
            throw new UnsupportedOperationException("takeScreenshot requires Android 11+ (API 30)");
        }

        final CountDownLatch latch = new CountDownLatch(1);
        final AtomicReference<ScreenshotPayload> out = new AtomicReference<>();
        final AtomicReference<String> err = new AtomicReference<>();

        svc.takeScreenshot(Display.DEFAULT_DISPLAY, svc.getMainExecutor(), new TakeScreenshotCallback() {
            @Override
            public void onSuccess(ScreenshotResult result) {
                HardwareBuffer hb = null;
                Bitmap hw = null;
                Bitmap soft = null;
                Bitmap scaled = null;
                try {
                    hb = result.getHardwareBuffer();
                    hw = Bitmap.wrapHardwareBuffer(hb, result.getColorSpace());
                    if (hw == null) {
                        err.set("Bitmap.wrapHardwareBuffer returned null");
                        return;
                    }
                    soft = hw.copy(Bitmap.Config.ARGB_8888, false);
                    if (soft == null) {
                        err.set("Failed to copy hardware bitmap to software ARGB_8888");
                        return;
                    }
                    int srcW = soft.getWidth();
                    int srcH = soft.getHeight();
                    int dstW = Math.min(maxWidth, srcW);
                    int dstH = Math.max(1, (int) Math.round((double) srcH * dstW / Math.max(1, srcW)));
                    Bitmap toEncode = soft;
                    if (dstW < srcW) {
                        scaled = Bitmap.createScaledBitmap(soft, dstW, dstH, true);
                        toEncode = scaled;
                    }
                    ByteArrayOutputStream baos = new ByteArrayOutputStream();
                    toEncode.compress(Bitmap.CompressFormat.JPEG, quality, baos);
                    byte[] bytes = baos.toByteArray();
                    // Keep payload comfortably under Cloudflare WebSocket 1 MiB message ceiling
                    if (bytes.length > 420 * 1024) {
                        baos.reset();
                        toEncode.compress(Bitmap.CompressFormat.JPEG, 60, baos);
                        bytes = baos.toByteArray();
                    }
                    out.set(new ScreenshotPayload(bytes, toEncode.getWidth(), toEncode.getHeight()));
                } catch (Throwable t) {
                    err.set("Screenshot encode failed: " + t.getMessage());
                } finally {
                    if (scaled != null && !scaled.isRecycled()) scaled.recycle();
                    if (soft != null && !soft.isRecycled()) soft.recycle();
                    if (hw != null && !hw.isRecycled()) hw.recycle();
                    if (hb != null) {
                        try { hb.close(); } catch (Exception ignored) {}
                    }
                    latch.countDown();
                }
            }

            @Override
            public void onFailure(int errorCode) {
                err.set("takeScreenshot failed (errorCode=" + errorCode + ")");
                latch.countDown();
            }
        });

        if (!latch.await(6, TimeUnit.SECONDS)) {
            throw new IllegalStateException("Timed out waiting for Android takeScreenshot callback");
        }
        if (err.get() != null) {
            throw new IllegalStateException(err.get());
        }
        ScreenshotPayload payload = out.get();
        if (payload == null) {
            throw new IllegalStateException("Empty screenshot result");
        }
        return payload;
    }

    private AccessibilityNodeInfo findEditableTarget() {
        AccessibilityNodeInfo focused = findFocus(AccessibilityNodeInfo.FOCUS_INPUT);
        if (focused != null) {
            if (focused.isEditable()) return focused;
            focused.recycle();
        }
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) return null;
        try {
            return findEditableRecursive(root, 0, new int[]{0});
        } finally {
            root.recycle();
        }
    }

    private AccessibilityNodeInfo findEditableRecursive(AccessibilityNodeInfo node, int depth, int[] visited) {
        if (node == null || depth > 12 || visited[0] > 250) return null;
        visited[0]++;
        if (node.isEditable() && node.isVisibleToUser()) {
            return AccessibilityNodeInfo.obtain(node);
        }
        int count = node.getChildCount();
        for (int i = 0; i < count; i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child == null) continue;
            try {
                AccessibilityNodeInfo found = findEditableRecursive(child, depth + 1, visited);
                if (found != null) return found;
            } finally {
                child.recycle();
            }
        }
        return null;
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

        // Never bring MainActivity to front while the Onn is asleep or entering standby
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        if (pm != null && !pm.isInteractive()) return;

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
