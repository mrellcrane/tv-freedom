package com.tvfreedom.testapp;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Color;
import android.graphics.Outline;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewOutlineProvider;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextClock;
import android.widget.TextView;
import android.widget.Toast;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * TV Freedom — Ad-free, lightweight Google TV home screen (inspired by free-my-tv, MIT License).
 *
 * - Renders core apps from the cloud-synced config (cached locally for offline use).
 * - Renders live dynamic LG HDMI inputs (auto-labeled by webOS, renameable from iPhone remote).
 * - Switches LG HDMI inputs locally over LAN even when the internet is offline.
 * - Keeps stock Google TV (launcherx) untouched; uses safe Accessibility Home interception.
 */
public final class MainActivity extends Activity {
    private TextView cloudPill;
    private TextView lgPill;
    private LinearLayout appsRow;
    private LinearLayout inputsRow;
    private String lastContentFingerprint = "";

    private final BroadcastReceiver uiReceiver = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            refreshUi(false);
        }
    };

    private static final class AppTile {
        final String name;
        final String pkg;
        final int accentColor;
        AppTile(String name, String pkg, int accentColor) {
            this.name = name;
            this.pkg = pkg;
            this.accentColor = accentColor;
        }
    }

    private static final class InputTile {
        final String id;
        final String label;
        final String portSubtitle;
        final boolean isGame;
        InputTile(String id, String label, String portSubtitle, boolean isGame) {
            this.id = id;
            this.label = label;
            this.portSubtitle = portSubtitle;
            this.isGame = isGame;
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (Build.VERSION.SDK_INT >= 27) {
            setTurnScreenOn(true);
            setShowWhenLocked(true);
        } else {
            getWindow().addFlags(
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                            | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED);
        }

        buildHomeLayout();
        boolean reconfigured = applyIntentConfig(getIntent());
        startAgent(reconfigured ? AgentService.ACTION_RECONNECT : null);
        refreshUi(true);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (intent != null && intent.getBooleanExtra("wake_trigger", false)) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        }
        if (applyIntentConfig(intent)) {
            startAgent(AgentService.ACTION_RECONNECT);
        }
        refreshUi(false);
    }

    @Override
    protected void onResume() {
        super.onResume();
        IntentFilter f = new IntentFilter(AgentService.ACTION_UI_UPDATE);
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(uiReceiver, f, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(uiReceiver, f);
        }
        refreshUi(false);
    }

    @Override
    protected void onPause() {
        super.onPause();
        try { unregisterReceiver(uiReceiver); } catch (Exception ignored) {}
    }

    @Override
    public void onBackPressed() {
        // Stay on the Home screen when Back is pressed (standard TV launcher behavior)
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

    private void triggerSwitchInput(String inputId) {
        Intent svc = new Intent(this, AgentService.class);
        svc.setAction(AgentService.ACTION_SWITCH_INPUT);
        svc.putExtra("inputId", inputId);
        if (Build.VERSION.SDK_INT >= 26) {
            startForegroundService(svc);
        } else {
            startService(svc);
        }
        Toast.makeText(this, "Switching to " + inputId + "…", Toast.LENGTH_SHORT).show();
    }

    private void buildHomeLayout() {
        GradientDrawable bg = new GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                new int[]{Color.parseColor("#060A13"), Color.parseColor("#0F172A"), Color.parseColor("#111C33")});

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackground(bg);
        root.setPadding(dp(52), dp(34), dp(52), dp(28));
        root.setClipChildren(false);
        root.setClipToPadding(false);

        // --- Header Bar ---
        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams hdrLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        hdrLp.bottomMargin = dp(26);
        header.setLayoutParams(hdrLp);

        LinearLayout brandGroup = new LinearLayout(this);
        brandGroup.setOrientation(LinearLayout.HORIZONTAL);
        brandGroup.setGravity(Gravity.CENTER_VERTICAL);
        brandGroup.setLayoutParams(new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));

        TextView brand = new TextView(this);
        brand.setText("TV Freedom");
        brand.setTextColor(Color.parseColor("#F8FAFC"));
        brand.setTextSize(TypedValue.COMPLEX_UNIT_SP, 26);
        brand.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        brandGroup.addView(brand);

        cloudPill = makeStatusPill();
        lgPill = makeStatusPill();
        brandGroup.addView(cloudPill);
        brandGroup.addView(lgPill);
        header.addView(brandGroup);

        TextClock clock = new TextClock(this);
        clock.setFormat12Hour("h:mm a");
        clock.setFormat24Hour("HH:mm");
        clock.setTextColor(Color.parseColor("#CBD5E1"));
        clock.setTextSize(TypedValue.COMPLEX_UNIT_SP, 24);
        clock.setTypeface(Typeface.create("sans-serif-light", Typeface.NORMAL));
        header.addView(clock);
        root.addView(header);

        // --- Apps Section ---
        root.addView(makeSectionLabel("APPS"));
        HorizontalScrollView appsScroll = new HorizontalScrollView(this);
        appsScroll.setHorizontalScrollBarEnabled(false);
        appsScroll.setClipChildren(false);
        appsScroll.setClipToPadding(false);
        appsScroll.setPadding(dp(4), dp(10), dp(4), dp(18));

        appsRow = new LinearLayout(this);
        appsRow.setOrientation(LinearLayout.HORIZONTAL);
        appsRow.setClipChildren(false);
        appsRow.setClipToPadding(false);
        appsScroll.addView(appsRow);
        root.addView(appsScroll);

        // --- HDMI Inputs Section ---
        root.addView(makeSectionLabel("HDMI INPUTS"));
        HorizontalScrollView inputsScroll = new HorizontalScrollView(this);
        inputsScroll.setHorizontalScrollBarEnabled(false);
        inputsScroll.setClipChildren(false);
        inputsScroll.setClipToPadding(false);
        inputsScroll.setPadding(dp(4), dp(10), dp(4), dp(18));

        inputsRow = new LinearLayout(this);
        inputsRow.setOrientation(LinearLayout.HORIZONTAL);
        inputsRow.setClipChildren(false);
        inputsRow.setClipToPadding(false);
        inputsScroll.addView(inputsRow);
        root.addView(inputsScroll);

        // Spacer pushes utility bar neatly to bottom
        View spacer = new View(this);
        spacer.setLayoutParams(new LinearLayout.LayoutParams(1, 0, 1f));
        root.addView(spacer);

        // --- Subtle Bottom Utility Row ---
        LinearLayout utilRow = new LinearLayout(this);
        utilRow.setOrientation(LinearLayout.HORIZONTAL);
        utilRow.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
        utilRow.setClipChildren(false);
        utilRow.setClipToPadding(false);

        utilRow.addView(makeUtilityButton("↻  Refresh Inputs", () -> {
            startAgent(AgentService.isLgReady() ? AgentService.ACTION_REFRESH_INPUTS : AgentService.ACTION_CONNECT_LG);
            Toast.makeText(this, "Syncing LG HDMI inputs…", Toast.LENGTH_SHORT).show();
        }));
        utilRow.addView(makeUtilityButton("⊞  All Apps", this::showAllAppsDialog));
        utilRow.addView(makeUtilityButton("⚙  TV Settings", () -> {
            try {
                startActivity(new Intent(Settings.ACTION_SETTINGS));
            } catch (Exception e) {
                Toast.makeText(this, "Could not open Settings", Toast.LENGTH_SHORT).show();
            }
        }));
        utilRow.addView(makeUtilityButton("ⓘ  Status & Setup", this::showStatusDialog));

        root.addView(utilRow);
        setContentView(root);
    }

    private TextView makeStatusPill() {
        TextView tv = new TextView(this);
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        tv.setTypeface(Typeface.DEFAULT_BOLD);
        tv.setPadding(dp(11), dp(4), dp(11), dp(4));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.leftMargin = dp(12);
        tv.setLayoutParams(lp);
        return tv;
    }

    private void styleStatusPill(TextView tv, String label, boolean ok) {
        tv.setText("●  " + label);
        tv.setTextColor(ok ? Color.parseColor("#86EFAC") : Color.parseColor("#CBD5E1"));
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(99));
        bg.setColor(ok ? Color.parseColor("#132A22") : Color.parseColor("#1E293B"));
        bg.setStroke(dp(1), ok ? Color.parseColor("#166534") : Color.parseColor("#334155"));
        tv.setBackground(bg);
    }

    private TextView makeSectionLabel(String text) {
        TextView tv = new TextView(this);
        tv.setText(text);
        tv.setTextColor(Color.parseColor("#94A3B8"));
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        tv.setTypeface(Typeface.DEFAULT_BOLD);
        tv.setLetterSpacing(0.12f);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(4);
        lp.leftMargin = dp(6);
        tv.setLayoutParams(lp);
        return tv;
    }

    private void refreshUi(boolean forceRebuild) {
        styleStatusPill(cloudPill, AgentService.isRelayConnected() ? "Cloud" : "Offline", AgentService.isRelayConnected());
        styleStatusPill(lgPill, AgentService.isLgReady() ? "LG TV" : "LG Standby", AgentService.isLgReady());

        String cfgJson = Prefs.getCachedConfigJson(this);
        String inputsJson = Prefs.getCachedInputsJson(this);
        String onnInputId = Prefs.getOnnInputId(this);
        String fp = cfgJson + "|" + inputsJson + "|" + onnInputId;
        if (!forceRebuild && fp.equals(lastContentFingerprint)) {
            return;
        }
        lastContentFingerprint = fp;

        rebuildAppCards(cfgJson);
        rebuildInputCards(cfgJson, inputsJson, onnInputId);

        if (getCurrentFocus() == null && appsRow.getChildCount() > 0) {
            View first = appsRow.getChildAt(0);
            first.post(first::requestFocus);
        }
    }

    private void rebuildAppCards(String cfgJson) {
        List<AppTile> apps = parseAppTiles(cfgJson);
        appsRow.removeAllViews();
        for (AppTile app : apps) {
            appsRow.addView(makeAppCard(app));
        }
    }

    private void rebuildInputCards(String cfgJson, String inputsJson, String onnInputId) {
        Map<String, String> customLabels = parseCustomInputLabels(cfgJson);
        List<InputTile> inputs = parseInputTiles(inputsJson, customLabels, onnInputId);
        inputsRow.removeAllViews();

        if (inputs.isEmpty()) {
            inputsRow.addView(makeActionInputCard("Connect / Refresh LG Inputs", "Tap to pair or sync HDMI devices", () -> {
                startAgent(AgentService.isLgReady() ? AgentService.ACTION_REFRESH_INPUTS : AgentService.ACTION_CONNECT_LG);
                Toast.makeText(this, "Syncing with LG TV…", Toast.LENGTH_SHORT).show();
            }));
            return;
        }

        for (InputTile tile : inputs) {
            inputsRow.addView(makeInputCard(tile));
        }
    }

    private View makeAppCard(AppTile app) {
        FrameLayout card = new FrameLayout(this);
        card.setFocusable(true);
        card.setFocusableInTouchMode(true);
        card.setClickable(true);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(236), dp(138));
        lp.rightMargin = dp(20);
        card.setLayoutParams(lp);

        int baseBg = blendDark(app.accentColor, 0.22f);
        int focusedBg = blendDark(app.accentColor, 0.36f);
        card.setBackground(makeCardBg(baseBg, Color.parseColor("#26344E"), 1));

        PackageManager pm = getPackageManager();
        Drawable banner = null;
        Drawable icon = null;
        try {
            banner = pm.getApplicationBanner(app.pkg);
            if (banner == null) icon = pm.getApplicationIcon(app.pkg);
        } catch (Exception ignored) {}

        LinearLayout inner = new LinearLayout(this);
        inner.setOrientation(LinearLayout.VERTICAL);
        inner.setGravity(Gravity.CENTER);
        inner.setPadding(dp(16), dp(14), dp(16), dp(14));
        card.addView(inner, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        if (banner != null) {
            ImageView iv = new ImageView(this);
            iv.setImageDrawable(banner);
            iv.setScaleType(ImageView.ScaleType.CENTER_CROP);
            iv.setClipToOutline(true);
            iv.setOutlineProvider(new ViewOutlineProvider() {
                @Override public void getOutline(View view, Outline outline) {
                    outline.setRoundRect(0, 0, view.getWidth(), view.getHeight(), dp(12));
                }
            });
            LinearLayout.LayoutParams ivLp = new LinearLayout.LayoutParams(dp(176), dp(82));
            ivLp.bottomMargin = dp(10);
            iv.setLayoutParams(ivLp);
            inner.addView(iv);
        } else if (icon != null) {
            ImageView iv = new ImageView(this);
            iv.setImageDrawable(icon);
            iv.setScaleType(ImageView.ScaleType.FIT_CENTER);
            LinearLayout.LayoutParams ivLp = new LinearLayout.LayoutParams(dp(56), dp(56));
            ivLp.bottomMargin = dp(10);
            iv.setLayoutParams(ivLp);
            inner.addView(iv);
        }

        TextView label = new TextView(this);
        label.setText(app.name);
        label.setTextColor(Color.parseColor("#F8FAFC"));
        label.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        label.setTypeface(Typeface.DEFAULT_BOLD);
        label.setMaxLines(1);
        label.setEllipsize(TextUtils.TruncateAt.END);
        label.setGravity(Gravity.CENTER);
        inner.addView(label);

        attachFocusEffect(card, baseBg, focusedBg, app.accentColor);
        card.setOnClickListener(v -> launchPackage(app.pkg, app.name));
        return card;
    }

    private View makeInputCard(InputTile tile) {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.HORIZONTAL);
        card.setGravity(Gravity.CENTER_VERTICAL);
        card.setFocusable(true);
        card.setFocusableInTouchMode(true);
        card.setClickable(true);
        card.setPadding(dp(20), dp(16), dp(22), dp(16));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(250), dp(86));
        lp.rightMargin = dp(18);
        card.setLayoutParams(lp);

        int baseBg = Color.parseColor("#131D31");
        int focusedBg = Color.parseColor("#1B2C49");
        card.setBackground(makeCardBg(baseBg, Color.parseColor("#283956"), 1));

        TextView glyph = new TextView(this);
        glyph.setText(tile.isGame ? "🎮" : "📺");
        glyph.setTextSize(TypedValue.COMPLEX_UNIT_SP, 26);
        LinearLayout.LayoutParams gLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        gLp.rightMargin = dp(14);
        glyph.setLayoutParams(gLp);
        card.addView(glyph);

        LinearLayout textCol = new LinearLayout(this);
        textCol.setOrientation(LinearLayout.VERTICAL);
        TextView title = new TextView(this);
        title.setText(tile.label);
        title.setTextColor(Color.parseColor("#F8FAFC"));
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setMaxLines(1);
        title.setEllipsize(TextUtils.TruncateAt.END);
        textCol.addView(title);

        TextView sub = new TextView(this);
        sub.setText(tile.portSubtitle);
        sub.setTextColor(Color.parseColor("#94A3B8"));
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        textCol.addView(sub);
        card.addView(textCol);

        attachFocusEffect(card, baseBg, focusedBg, Color.parseColor("#38BDF8"));
        card.setOnClickListener(v -> triggerSwitchInput(tile.id));
        return card;
    }

    private View makeActionInputCard(String titleText, String subText, Runnable action) {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_VERTICAL);
        card.setFocusable(true);
        card.setFocusableInTouchMode(true);
        card.setClickable(true);
        card.setPadding(dp(20), dp(14), dp(22), dp(14));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(270), dp(82));
        lp.rightMargin = dp(18);
        card.setLayoutParams(lp);

        int baseBg = Color.parseColor("#131D31");
        int focusedBg = Color.parseColor("#1B2C49");
        card.setBackground(makeCardBg(baseBg, Color.parseColor("#283956"), 1));

        TextView title = new TextView(this);
        title.setText(titleText);
        title.setTextColor(Color.parseColor("#E2E8F0"));
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        card.addView(title);

        TextView sub = new TextView(this);
        sub.setText(subText);
        sub.setTextColor(Color.parseColor("#94A3B8"));
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        card.addView(sub);

        attachFocusEffect(card, baseBg, focusedBg, Color.parseColor("#38BDF8"));
        card.setOnClickListener(v -> action.run());
        return card;
    }

    private View makeUtilityButton(String label, Runnable onClick) {
        TextView btn = new TextView(this);
        btn.setText(label);
        btn.setTextColor(Color.parseColor("#CBD5E1"));
        btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        btn.setTypeface(Typeface.DEFAULT_BOLD);
        btn.setFocusable(true);
        btn.setFocusableInTouchMode(true);
        btn.setClickable(true);
        btn.setPadding(dp(16), dp(10), dp(16), dp(10));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.rightMargin = dp(14);
        btn.setLayoutParams(lp);

        int baseBg = Color.parseColor("#111A2C");
        int focusedBg = Color.parseColor("#1E293B");
        btn.setBackground(makePillBg(baseBg, Color.parseColor("#24324B"), 1));
        btn.setOnFocusChangeListener((v, hasFocus) -> {
            btn.setBackground(makePillBg(
                    hasFocus ? focusedBg : baseBg,
                    hasFocus ? Color.parseColor("#38BDF8") : Color.parseColor("#24324B"),
                    hasFocus ? 2 : 1));
            btn.setTextColor(hasFocus ? Color.WHITE : Color.parseColor("#CBD5E1"));
            v.animate().scaleX(hasFocus ? 1.05f : 1f).scaleY(hasFocus ? 1.05f : 1f).setDuration(100).start();
        });
        btn.setOnClickListener(v -> onClick.run());
        return btn;
    }

    private void attachFocusEffect(View card, int baseBg, int focusedBg, int focusStrokeColor) {
        card.setOnFocusChangeListener((v, hasFocus) -> {
            v.setBackground(makeCardBg(
                    hasFocus ? focusedBg : baseBg,
                    hasFocus ? Color.parseColor("#38BDF8") : Color.parseColor("#26344E"),
                    hasFocus ? 3 : 1));
            v.setElevation(hasFocus ? dp(10) : 0);
            v.animate()
                    .scaleX(hasFocus ? 1.07f : 1f)
                    .scaleY(hasFocus ? 1.07f : 1f)
                    .setDuration(110)
                    .start();
        });
    }

    private GradientDrawable makeCardBg(int fillColor, int strokeColor, int strokeDp) {
        GradientDrawable d = new GradientDrawable();
        d.setCornerRadius(dp(18));
        d.setColor(fillColor);
        d.setStroke(dp(strokeDp), strokeColor);
        return d;
    }

    private GradientDrawable makePillBg(int fillColor, int strokeColor, int strokeDp) {
        GradientDrawable d = new GradientDrawable();
        d.setCornerRadius(dp(12));
        d.setColor(fillColor);
        d.setStroke(dp(strokeDp), strokeColor);
        return d;
    }

    private void launchPackage(String pkg, String displayName) {
        try {
            PackageManager pm = getPackageManager();
            Intent i = pm.getLeanbackLaunchIntentForPackage(pkg);
            if (i == null) i = pm.getLaunchIntentForPackage(pkg);
            if (i == null) {
                Toast.makeText(this, displayName + " is not installed", Toast.LENGTH_SHORT).show();
                return;
            }
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception e) {
            Toast.makeText(this, "Could not open " + displayName, Toast.LENGTH_SHORT).show();
        }
    }

    private void showAllAppsDialog() {
        PackageManager pm = getPackageManager();
        Set<String> seen = new HashSet<>();
        List<AppTile> found = new ArrayList<>();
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
                found.add(new AppTile(name, pkg, Color.parseColor("#0284C7")));
            }
        }
        Collections.sort(found, Comparator.comparing(a -> a.name.toLowerCase(Locale.US)));

        String[] names = new String[found.size()];
        for (int i = 0; i < found.size(); i++) names[i] = found.get(i).name;

        new AlertDialog.Builder(this)
                .setTitle("All Installed Apps")
                .setItems(names, (d, which) -> launchPackage(found.get(which).pkg, found.get(which).name))
                .setNegativeButton("Close", null)
                .show();
    }

    private void showStatusDialog() {
        boolean overrideOn = Prefs.getOverrideHome(this);
        String msg = AgentService.getStatusSummary()
                + "\nAccessibility: " + (RemoteAccessibilityService.isConnected() ? "Connected" : "OFF")
                + "\nHome Override: " + (overrideOn ? "ON" : "Paused")
                + "\nLG IP: " + (Prefs.getLgIp(this).isEmpty() ? "(not set)" : Prefs.getLgIp(this))
                + "\n\nRecent Log:\n" + AgentService.getLogSnapshot();

        ScrollView sv = new ScrollView(this);
        TextView tv = new TextView(this);
        tv.setText(msg);
        tv.setTypeface(Typeface.MONOSPACE);
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        tv.setPadding(dp(20), dp(14), dp(20), dp(14));
        sv.addView(tv);

        new AlertDialog.Builder(this)
                .setTitle("TV Freedom Status")
                .setView(sv)
                .setPositiveButton("Close", null)
                .setNeutralButton(overrideOn ? "Pause Home Override" : "Enable Home Override", (d, w) -> {
                    boolean next = !overrideOn;
                    Prefs.setOverrideHome(this, next);
                    Toast.makeText(this, "Home Override " + (next ? "ON" : "PAUSED"), Toast.LENGTH_SHORT).show();
                })
                .setNegativeButton("Reconnect Cloud/LG", (d, w) -> {
                    startAgent(AgentService.ACTION_RECONNECT);
                    startAgent(AgentService.ACTION_CONNECT_LG);
                    Toast.makeText(this, "Reconnecting…", Toast.LENGTH_SHORT).show();
                })
                .show();
    }

    private List<AppTile> parseAppTiles(String cfgJson) {
        List<AppTile> out = new ArrayList<>();
        if (cfgJson != null && !cfgJson.isEmpty()) {
            try {
                JSONObject cfg = new JSONObject(cfgJson);
                JSONArray arr = cfg.optJSONArray("apps");
                if (arr != null) {
                    for (int i = 0; i < arr.length(); i++) {
                        JSONObject o = arr.optJSONObject(i);
                        if (o == null) continue;
                        String name = o.optString("name", "").trim();
                        String pkg = o.optString("pkg", "").trim();
                        String colorStr = o.optString("color", "#0284C7");
                        if (!name.isEmpty() && !pkg.isEmpty()) {
                            int c;
                            try { c = Color.parseColor(colorStr); } catch (Exception e) { c = Color.parseColor("#0284C7"); }
                            out.add(new AppTile(name, pkg, c));
                        }
                    }
                }
            } catch (Exception ignored) {}
        }
        if (out.isEmpty()) {
            out.add(new AppTile("Jellyfin", "org.jellyfin.androidtv", Color.parseColor("#7C3AED")));
            out.add(new AppTile("YouTube", "com.google.android.youtube.tv", Color.parseColor("#DC2626")));
            out.add(new AppTile("Spotify", "com.spotify.tv.android", Color.parseColor("#16A34A")));
        }
        return out;
    }

    private Map<String, String> parseCustomInputLabels(String cfgJson) {
        Map<String, String> map = new HashMap<>();
        if (cfgJson == null || cfgJson.isEmpty()) return map;
        try {
            JSONObject cfg = new JSONObject(cfgJson);
            JSONObject labels = cfg.optJSONObject("inputLabels");
            if (labels != null) {
                JSONArray names = labels.names();
                if (names != null) {
                    for (int i = 0; i < names.length(); i++) {
                        String k = names.optString(i, "");
                        String v = labels.optString(k, "").trim();
                        if (!k.isEmpty() && !v.isEmpty()) map.put(k, v);
                    }
                }
            }
        } catch (Exception ignored) {}
        return map;
    }

    private List<InputTile> parseInputTiles(String inputsJson, Map<String, String> customLabels, String onnInputId) {
        List<InputTile> out = new ArrayList<>();
        if (inputsJson == null || inputsJson.isEmpty()) return out;
        try {
            JSONArray devices = new JSONArray(inputsJson);
            for (int i = 0; i < devices.length(); i++) {
                JSONObject dev = devices.optJSONObject(i);
                if (dev == null) continue;
                String id = dev.optString("id", "").trim();
                if (id.isEmpty()) continue;
                // Hide the Onn's own HDMI port on the Onn's home screen
                if (!onnInputId.isEmpty() && id.equalsIgnoreCase(onnInputId)) continue;

                String label = customLabels.containsKey(id)
                        ? customLabels.get(id)
                        : dev.optString("label", id).trim();
                if (label.isEmpty()) label = id;

                int port = dev.optInt("port", 0);
                String sub = port > 0 ? ("HDMI " + port) : id.replace('_', ' ');
                String lower = label.toLowerCase(Locale.US);
                boolean isGame = lower.contains("switch") || lower.contains("xbox")
                        || lower.contains("play") || lower.contains("game") || lower.contains("console");
                out.add(new InputTile(id, label, sub, isGame));
            }
        } catch (Exception ignored) {}
        return out;
    }

    private static int blendDark(int accent, float ratio) {
        int baseR = 16, baseG = 24, baseB = 40;
        int r = (int) (baseR * (1f - ratio) + Color.red(accent) * ratio);
        int g = (int) (baseG * (1f - ratio) + Color.green(accent) * ratio);
        int b = (int) (baseB * (1f - ratio) + Color.blue(accent) * ratio);
        return Color.rgb(Math.min(255, r), Math.min(255, g), Math.min(255, b));
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
