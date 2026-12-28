package com.tvfreedom.testapp;

import java.io.IOException;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.URI;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * LG webOS SSAP local LAN client (tries wss://:3001 first, falls back to ws://:3000)
 * plus Wake-on-LAN UDP magic packet sender.
 */
public final class LgTvClient {
    public interface Events {
        void onLog(String message);
        void onStateChanged(String state, boolean registered, String transport);
        void onClientKeySaved(String clientKey);
    }

    private interface ResponseCallback {
        void onResponse(JSONObject msg);
    }

    private static final Set<String> ALLOWED_POINTER_BUTTONS = Collections.unmodifiableSet(
            new HashSet<>(Arrays.asList(
                    "UP", "DOWN", "LEFT", "RIGHT", "ENTER", "BACK", "HOME",
                    "PLAY", "PAUSE", "STOP", "REWIND", "FASTFORWARD",
                    "VOLUMEUP", "VOLUMEDOWN", "MUTE"
            )));

    private final Events events;
    private final AtomicInteger nextId = new AtomicInteger(1);
    private final Map<String, ResponseCallback> pending = new ConcurrentHashMap<>();

    private volatile SimpleWebSocket ws;
    private volatile SimpleWebSocket pointerWs;
    private volatile String state = "disconnected";
    private volatile String transport = "";
    private volatile boolean registered = false;

    public LgTvClient(Events events) {
        this.events = events;
    }

    public String getState() { return state; }
    public String getTransport() { return transport; }
    public boolean isRegistered() { return registered && ws != null && ws.isOpen(); }

    public synchronized void connect(String tvIp, String savedClientKey) throws Exception {
        disconnect();
        if (tvIp == null || !tvIp.matches("^\\d{1,3}(\\.\\d{1,3}){3}$")) {
            throw new IllegalArgumentException("Invalid LG TV IPv4 address");
        }

        updateState("connecting", false, "");
        Exception lastErr = null;
        String[] endpoints = new String[]{
                "wss://" + tvIp + ":3001",
                "ws://" + tvIp + ":3000"
        };

        for (String url : endpoints) {
            try {
                events.onLog("LG: trying " + url + "...");
                SimpleWebSocket candidate = new SimpleWebSocket(
                        URI.create(url),
                        true, // LG local LAN self-signed cert on :3001
                        null,
                        new SimpleWebSocket.Listener() {
                            @Override public void onOpen() {
                                events.onLog("LG: WebSocket connected via " + url + ", sending register...");
                                updateState("registering", false, url);
                                try {
                                    sendRegister(savedClientKey);
                                } catch (Exception e) {
                                    events.onLog("LG: register send failed: " + e.getMessage());
                                }
                            }

                            @Override public void onMessage(String text) {
                                handleIncoming(text, url);
                            }

                            @Override public void onClose(int code, String reason) {
                                registered = false;
                                updateState("disconnected", false, transport);
                                events.onLog("LG: closed (code=" + code + " " + reason + ")");
                            }

                            @Override public void onError(Throwable t) {
                                registered = false;
                                updateState("error", false, transport);
                                events.onLog("LG: socket error: " + t.getMessage());
                            }
                        }
                );
                this.ws = candidate;
                candidate.connect(5000);
                this.transport = url;
                return;
            } catch (Exception e) {
                lastErr = e;
                events.onLog("LG: failed " + url + " (" + e.getMessage() + ")");
                this.ws = null;
            }
        }
        updateState("error", false, "");
        throw new IOException("Could not connect to LG TV on :3001 or :3000: "
                + (lastErr != null ? lastErr.getMessage() : "unknown error"));
    }

    private void sendRegister(String savedClientKey) throws JSONException, IOException {
        JSONObject payload = buildRegisterPayload(savedClientKey);
        JSONObject req = new JSONObject();
        req.put("id", "register_0");
        req.put("type", "register");
        req.put("payload", payload);
        SimpleWebSocket s = this.ws;
        if (s == null) throw new IOException("LG socket not open");
        s.sendText(req.toString());
    }

    private void handleIncoming(String text, String url) {
        try {
            JSONObject msg = new JSONObject(text);
            String type = msg.optString("type", "");
            String id = msg.optString("id", "");
            JSONObject payload = msg.optJSONObject("payload");

            if ("register_0".equals(id)) {
                if ("response".equals(type) && payload != null && "PROMPT".equals(payload.optString("pairingType"))) {
                    updateState("waiting_tv_accept", false, url);
                    events.onLog("LG: Pairing prompt shown on LG TV — press ACCEPT with the LG remote!");
                } else if ("registered".equals(type)) {
                    String key = payload != null ? payload.optString("client-key", "") : "";
                    if (!key.isEmpty()) {
                        events.onClientKeySaved(key);
                    }
                    registered = true;
                    updateState("registered", true, url);
                    events.onLog("LG: REGISTERED and ready via " + url + "!");
                } else if ("error".equals(type)) {
                    registered = false;
                    updateState("pairing_error", false, url);
                    events.onLog("LG: pairing rejected/error: " + msg.optString("error", text));
                }
                return;
            }

            ResponseCallback cb = pending.remove(id);
            if (cb != null) {
                cb.onResponse(msg);
            }
        } catch (Exception e) {
            events.onLog("LG: failed to parse incoming message: " + e.getMessage());
        }
    }

    public JSONObject request(String uri, JSONObject payload, long timeoutMs) throws Exception {
        SimpleWebSocket s = this.ws;
        if (s == null || !s.isOpen() || !registered) {
            throw new IOException("LG TV not connected/registered (state=" + state + ")");
        }
        String id = "req_" + nextId.getAndIncrement();
        JSONObject msg = new JSONObject();
        msg.put("id", id);
        msg.put("type", "request");
        msg.put("uri", uri);
        if (payload != null) {
            msg.put("payload", payload);
        }

        CountDownLatch latch = new CountDownLatch(1);
        AtomicReference<JSONObject> resultRef = new AtomicReference<>();
        pending.put(id, resp -> {
            resultRef.set(resp);
            latch.countDown();
        });

        s.sendText(msg.toString());
        if (!latch.await(timeoutMs, TimeUnit.MILLISECONDS)) {
            pending.remove(id);
            throw new IOException("LG request timed out: " + uri);
        }
        return resultRef.get();
    }

    public JSONObject listInputs() throws Exception {
        return request("ssap://tv/getExternalInputList", null, 6000);
    }

    public JSONObject switchInput(String inputId) throws Exception {
        if (inputId == null || !inputId.matches("^[A-Za-z0-9_.-]{1,64}$")) {
            throw new IllegalArgumentException("Invalid inputId");
        }
        JSONObject p = new JSONObject();
        p.put("inputId", inputId);
        return request("ssap://tv/switchInput", p, 6000);
    }

    public JSONObject volumeUp() throws Exception {
        return request("ssap://audio/volumeUp", null, 5000);
    }

    public JSONObject volumeDown() throws Exception {
        return request("ssap://audio/volumeDown", null, 5000);
    }

    public JSONObject getVolume() throws Exception {
        return request("ssap://audio/getVolume", null, 5000);
    }

    public JSONObject setMute(boolean mute) throws Exception {
        JSONObject p = new JSONObject();
        p.put("mute", mute);
        return request("ssap://audio/setMute", p, 5000);
    }

    public JSONObject powerOff() throws Exception {
        return request("ssap://system/turnOff", null, 5000);
    }

    /** Send a remote button over LG webOS pointer input socket (also tests SIMPLINK CEC forwarding). */
    public synchronized String sendPointerButton(String rawButton) throws Exception {
        String btn = rawButton == null ? "" : rawButton.trim().toUpperCase(Locale.US);
        if (!ALLOWED_POINTER_BUTTONS.contains(btn)) {
            throw new IllegalArgumentException("LG button not allowlisted: " + btn);
        }
        SimpleWebSocket pws = this.pointerWs;
        if (pws == null || !pws.isOpen()) {
            JSONObject resp = request("ssap://com.webos.service.networkinput/getPointerInputSocket", null, 6000);
            JSONObject payload = resp.optJSONObject("payload");
            String socketPath = payload != null ? payload.optString("socketPath", "") : "";
            if (socketPath.isEmpty()) {
                throw new IOException("No socketPath from getPointerInputSocket: " + resp);
            }
            events.onLog("LG: connecting pointer socket " + socketPath);
            SimpleWebSocket next = new SimpleWebSocket(
                    URI.create(socketPath),
                    true,
                    null,
                    new SimpleWebSocket.Listener() {
                        @Override public void onOpen() { events.onLog("LG: pointer socket OPEN"); }
                        @Override public void onMessage(String text) {}
                        @Override public void onClose(int code, String reason) {
                            events.onLog("LG: pointer socket closed (" + code + ")");
                        }
                        @Override public void onError(Throwable t) {
                            events.onLog("LG: pointer socket error: " + t.getMessage());
                        }
                    });
            next.connect(5000);
            this.pointerWs = next;
            pws = next;
        }
        pws.sendText("type:button\nname:" + btn + "\n\n");
        return "Sent LG button " + btn;
    }

    public synchronized void disconnect() {
        registered = false;
        pending.clear();
        SimpleWebSocket p = this.pointerWs;
        this.pointerWs = null;
        if (p != null) p.close();
        SimpleWebSocket s = this.ws;
        this.ws = null;
        if (s != null) s.close();
        updateState("disconnected", false, transport);
    }

    private void updateState(String newState, boolean isReg, String url) {
        this.state = newState;
        this.registered = isReg;
        if (url != null && !url.isEmpty()) this.transport = url;
        events.onStateChanged(newState, isReg, this.transport);
    }

    /** Build and send Wake-on-LAN magic packets (6x 0xFF + 16x MAC) over local LAN UDP. */
    public static String sendWakeOnLan(String macAddress, String tvIp) throws Exception {
        byte[] packet = buildWolMagicPacket(macAddress);
        String broadcast = deriveSubnetBroadcast(tvIp);

        try (DatagramSocket ds = new DatagramSocket()) {
            ds.setBroadcast(true);
            String[] targets = broadcast != null
                    ? new String[]{broadcast, "255.255.255.255"}
                    : new String[]{"255.255.255.255"};
            int[] ports = new int[]{9, 7};

            for (int burst = 0; burst < 3; burst++) {
                for (String host : targets) {
                    InetAddress addr = InetAddress.getByName(host);
                    for (int port : ports) {
                        ds.send(new DatagramPacket(packet, packet.length, addr, port));
                    }
                }
                if (burst < 2) Thread.sleep(100);
            }
        }
        return "Sent 3x WOL magic packets to " + (broadcast != null ? broadcast + " & " : "") + "255.255.255.255 (ports 9,7)";
    }

    public static byte[] buildWolMagicPacket(String macAddress) {
        if (macAddress == null) throw new IllegalArgumentException("MAC address required");
        String clean = macAddress.trim().replace(":", "").replace("-", "").toUpperCase(Locale.US);
        if (!clean.matches("^[0-9A-F]{12}$")) {
            throw new IllegalArgumentException("Invalid MAC address format");
        }
        byte[] mac = new byte[6];
        for (int i = 0; i < 6; i++) {
            mac[i] = (byte) Integer.parseInt(clean.substring(i * 2, i * 2 + 2), 16);
        }
        byte[] packet = new byte[6 + 16 * 6];
        for (int i = 0; i < 6; i++) packet[i] = (byte) 0xFF;
        for (int i = 0; i < 16; i++) {
            System.arraycopy(mac, 0, packet, 6 + i * 6, 6);
        }
        return packet;
    }

    private static String deriveSubnetBroadcast(String ipv4) {
        if (ipv4 == null || !ipv4.matches("^\\d{1,3}(\\.\\d{1,3}){3}$")) return null;
        int lastDot = ipv4.lastIndexOf('.');
        return ipv4.substring(0, lastDot) + ".255";
    }

    private static JSONObject buildRegisterPayload(String savedClientKey) throws JSONException {
        JSONObject payload = new JSONObject();
        payload.put("forcePairing", false);
        payload.put("pairingType", "PROMPT");
        if (savedClientKey != null && !savedClientKey.isEmpty()) {
            payload.put("client-key", savedClientKey);
        }

        JSONArray perms = new JSONArray(new String[]{
                "LAUNCH", "LAUNCH_WEBAPP", "APP_TO_APP", "CLOSE", "TEST_OPEN", "TEST_PROTECTED",
                "CONTROL_AUDIO", "CONTROL_DISPLAY", "CONTROL_INPUT_JOYSTICK",
                "CONTROL_INPUT_MEDIA_RECORDING", "CONTROL_INPUT_MEDIA_PLAYBACK",
                "CONTROL_INPUT_TV", "CONTROL_POWER", "READ_APP_STATUS", "READ_CURRENT_CHANNEL",
                "READ_INPUT_DEVICE_LIST", "READ_NETWORK_STATE", "READ_RUNNING_APPS",
                "READ_TV_CHANNEL_LIST", "WRITE_NOTIFICATION_TOAST", "READ_POWER_STATE",
                "READ_COUNTRY_INFO", "READ_SETTINGS", "CONTROL_TV_SCREEN", "CONTROL_TV_STANBY",
                "CONTROL_TV_POWER", "CONTROL_WOL"
        });

        // Omit legacy 2014 signed/signatures block (blacklisted with 403 on newer LG webOS firmware).
        JSONObject manifest = new JSONObject();
        manifest.put("manifestVersion", 1);
        manifest.put("appVersion", "1.1");
        manifest.put("permissions", perms);

        payload.put("manifest", manifest);
        return payload;
    }
}
