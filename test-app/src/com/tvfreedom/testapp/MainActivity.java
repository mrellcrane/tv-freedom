package com.tvfreedom.testapp;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/**
 * Simple TV-friendly UI for Step 3 feasibility testing.
 * Supports one-line ADB configuration via intent extras so no TV typing is needed:
 *   adb shell am start -n com.tvfreedom.testapp/.MainActivity \
 *       --es relay_url ws://<mac-ip>:8765/onn --es relay_token <TOKEN> \
 *       --es lg_ip <tv-ip> --es lg_mac <tv-mac>
 */
public final class MainActivity extends Activity {
    private TextView statusView;
    private TextView logView;
    private EditText relayUrlInput;
    private EditText relayTokenInput;
    private EditText lgIpInput;
    private EditText lgMacInput;

    private final BroadcastReceiver uiReceiver = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            refreshUi();
        }
    };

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

        buildUi();
        applyIntentConfig(getIntent());
        startAgent(false);
        refreshUi();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (intent != null && intent.getBooleanExtra("wake_trigger", false)) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        }
        if (applyIntentConfig(intent)) {
            startAgent(true);
        }
        refreshUi();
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
        refreshUi();
    }

    @Override
    protected void onPause() {
        super.onPause();
        try { unregisterReceiver(uiReceiver); } catch (Exception ignored) {}
    }

    private boolean applyIntentConfig(Intent intent) {
        if (intent == null) return false;
        boolean changed = false;
        String rUrl = intent.getStringExtra("relay_url");
        if (rUrl != null && !rUrl.trim().isEmpty()) {
            Prefs.setRelayUrl(this, rUrl);
            relayUrlInput.setText(rUrl.trim());
            changed = true;
        }
        String rTok = intent.getStringExtra("relay_token");
        if (rTok != null && !rTok.trim().isEmpty()) {
            Prefs.setRelayToken(this, rTok);
            relayTokenInput.setText(rTok.trim());
            changed = true;
        }
        String lgIp = intent.getStringExtra("lg_ip");
        if (lgIp != null && !lgIp.trim().isEmpty()) {
            Prefs.setLgIp(this, lgIp);
            lgIpInput.setText(lgIp.trim());
            changed = true;
        }
        String lgMac = intent.getStringExtra("lg_mac");
        if (lgMac != null && !lgMac.trim().isEmpty()) {
            Prefs.setLgMac(this, lgMac);
            lgMacInput.setText(lgMac.trim());
            changed = true;
        }
        return changed;
    }

    private void startAgent(boolean forceReconnect) {
        Intent svc = new Intent(this, AgentService.class);
        if (forceReconnect) {
            svc.setAction(AgentService.ACTION_RECONNECT);
        }
        if (Build.VERSION.SDK_INT >= 26) {
            startForegroundService(svc);
        } else {
            startService(svc);
        }
    }

    private void buildUi() {
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(Color.parseColor("#0F172A"));

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(48, 36, 48, 36);
        scroll.addView(root);

        TextView title = new TextView(this);
        title.setText("TV Freedom — Step 3 Feasibility Test App");
        title.setTextColor(Color.WHITE);
        title.setTextSize(24);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        root.addView(title);

        statusView = new TextView(this);
        statusView.setTextColor(Color.parseColor("#38BDF8"));
        statusView.setTextSize(15);
        statusView.setPadding(0, 12, 0, 18);
        root.addView(statusView);

        relayUrlInput = addField(root, "Test Relay WebSocket URL (e.g. ws://10.0.0.X:8765/onn)", Prefs.getRelayUrl(this));
        relayTokenInput = addField(root, "Test Relay Token (printed in MacBook terminal)", Prefs.getRelayToken(this));
        lgIpInput = addField(root, "LG TV Local IP (optional — can also set from browser)", Prefs.getLgIp(this));
        lgMacInput = addField(root, "LG TV MAC Address (optional — for WOL test)", Prefs.getLgMac(this));

        LinearLayout btnRow = new LinearLayout(this);
        btnRow.setOrientation(LinearLayout.HORIZONTAL);
        btnRow.setPadding(0, 16, 0, 16);
        root.addView(btnRow);

        Button saveBtn = makeButton("Save & Connect");
        saveBtn.setOnClickListener(v -> {
            Prefs.setRelayUrl(this, relayUrlInput.getText().toString());
            Prefs.setRelayToken(this, relayTokenInput.getText().toString());
            Prefs.setLgIp(this, lgIpInput.getText().toString());
            Prefs.setLgMac(this, lgMacInput.getText().toString());
            startAgent(true);
            refreshUi();
        });
        btnRow.addView(saveBtn);

        Button battBtn = makeButton("Battery Settings");
        battBtn.setOnClickListener(v -> {
            try {
                startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
            } catch (Exception ignored) {
                startActivity(new Intent(Settings.ACTION_SETTINGS));
            }
        });
        btnRow.addView(battBtn);

        TextView logHeader = new TextView(this);
        logHeader.setText("Live Agent Log:");
        logHeader.setTextColor(Color.parseColor("#94A3B8"));
        logHeader.setTextSize(14);
        logHeader.setPadding(0, 12, 0, 6);
        root.addView(logHeader);

        logView = new TextView(this);
        logView.setTextColor(Color.parseColor("#E2E8F0"));
        logView.setBackgroundColor(Color.parseColor("#1E293B"));
        logView.setTypeface(Typeface.MONOSPACE);
        logView.setTextSize(12);
        logView.setPadding(16, 16, 16, 16);
        root.addView(logView);

        setContentView(scroll);
    }

    private EditText addField(LinearLayout parent, String label, String initial) {
        TextView tv = new TextView(this);
        tv.setText(label);
        tv.setTextColor(Color.parseColor("#CBD5E1"));
        tv.setTextSize(13);
        tv.setPadding(0, 8, 0, 2);
        parent.addView(tv);

        EditText et = new EditText(this);
        et.setText(initial);
        et.setTextColor(Color.WHITE);
        et.setHintTextColor(Color.parseColor("#64748B"));
        et.setBackgroundColor(Color.parseColor("#1E293B"));
        et.setPadding(14, 10, 14, 10);
        et.setSingleLine(true);
        parent.addView(et);
        return et;
    }

    private Button makeButton(String text) {
        Button b = new Button(this);
        b.setText(text);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, 0, 20, 0);
        b.setLayoutParams(lp);
        return b;
    }

    private void refreshUi() {
        if (statusView != null) {
            statusView.setText(AgentService.getStatusSummary());
        }
        if (logView != null) {
            logView.setText(AgentService.getLogSnapshot());
        }
    }
}
