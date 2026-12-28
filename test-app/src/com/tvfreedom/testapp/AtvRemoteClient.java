package com.tvfreedom.testapp;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.math.BigInteger;
import java.net.InetSocketAddress;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.security.cert.Certificate;
import java.security.cert.X509Certificate;
import java.security.interfaces.RSAPublicKey;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.net.Socket;
import java.security.Principal;
import java.security.PrivateKey;
import javax.net.ssl.KeyManager;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLEngine;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509ExtendedKeyManager;
import javax.net.ssl.X509TrustManager;

/**
 * Pure-Java Android TV Remote Protocol v2 client targeting localhost (127.0.0.1:6467 pairing,
 * 127.0.0.1:6466 control). No root and no ADB required.
 */
public final class AtvRemoteClient {
    public interface Events {
        void onLog(String message);
        void onStateChanged(String state, boolean pairedReady);
    }

    public static final Map<String, Integer> ALLOWED_KEYS;
    static {
        Map<String, Integer> m = new HashMap<>();
        m.put("HOME", 3);
        m.put("BACK", 4);
        m.put("DPAD_UP", 19);
        m.put("DPAD_DOWN", 20);
        m.put("DPAD_LEFT", 21);
        m.put("DPAD_RIGHT", 22);
        m.put("DPAD_CENTER", 23);
        m.put("VOLUME_UP", 24);
        m.put("VOLUME_DOWN", 25);
        m.put("POWER", 26);
        m.put("PLAY_PAUSE", 85);
        m.put("STOP", 86);
        m.put("NEXT", 87);
        m.put("PREVIOUS", 88);
        m.put("REWIND", 89);
        m.put("FAST_FORWARD", 90);
        m.put("MUTE", 164);
        m.put("SLEEP", 223);
        m.put("WAKEUP", 224);
        ALLOWED_KEYS = Collections.unmodifiableMap(m);
    }

    private static final String HOST = "127.0.0.1";
    private static final int CONTROL_PORT = 6466;
    private static final int PAIRING_PORT = 6467;
    private static final int FEATURES_WANTED = 1 | 2 | 32 | 64 | 512; // PING | KEY | POWER | VOLUME | APP_LINK

    private final File certDir;
    private final Events events;

    private volatile SelfSignedCert clientCert;
    private volatile SSLSocket pairingSocket;
    private volatile X509Certificate pairingServerCert;

    private final Object controlWriteLock = new Object();
    private volatile SSLSocket controlSocket;
    private volatile OutputStream controlOut;
    private volatile boolean controlReady;
    private volatile String state = "disconnected";
    private volatile int negotiatedFeatures = FEATURES_WANTED;

    public AtvRemoteClient(File certDir, Events events) {
        this.certDir = certDir;
        this.events = events;
    }

    public String getState() {
        return state;
    }

    public boolean isReady() {
        return controlReady && controlSocket != null && !controlSocket.isClosed();
    }

    private synchronized SelfSignedCert ensureCert() throws IOException, GeneralSecurityException {
        if (clientCert == null) {
            clientCert = SelfSignedCert.loadOrCreate(certDir, "tv-freedom-test");
        }
        return clientCert;
    }

    private SSLContext buildSslContext() throws IOException, GeneralSecurityException {
        SelfSignedCert cert = ensureCert();
        X509Certificate[] chain = new X509Certificate[]{cert.certificate};

        // Always present our client certificate regardless of server CertificateRequest issuers list
        // (default Android/Conscrypt KeyManagerFactory filters self-signed certs when issuers is non-empty).
        X509ExtendedKeyManager km = new X509ExtendedKeyManager() {
            @Override public String[] getClientAliases(String keyType, Principal[] issuers) { return new String[]{"client"}; }
            @Override public String chooseClientAlias(String[] keyType, Principal[] issuers, Socket socket) { return "client"; }
            @Override public String chooseEngineClientAlias(String[] keyType, Principal[] issuers, SSLEngine engine) { return "client"; }
            @Override public String[] getServerAliases(String keyType, Principal[] issuers) { return new String[0]; }
            @Override public String chooseServerAlias(String keyType, Principal[] issuers, Socket socket) { return null; }
            @Override public X509Certificate[] getCertificateChain(String alias) { return chain; }
            @Override public PrivateKey getPrivateKey(String alias) { return cert.privateKey; }
        };

        // Localhost 127.0.0.1 Android TV Remote Service uses a device self-signed cert.
        TrustManager[] tm = new TrustManager[]{new X509TrustManager() {
            @Override public void checkClientTrusted(X509Certificate[] c, String a) {}
            @Override public void checkServerTrusted(X509Certificate[] c, String a) {}
            @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
        }};

        SSLContext ctx = SSLContext.getInstance("TLS");
        ctx.init(new KeyManager[]{km}, tm, new SecureRandom());
        return ctx;
    }

    /** Step 1 of pairing: connect to 127.0.0.1:6467 so the 6-hex-char PIN appears on screen. */
    public synchronized void startPairing() throws Exception {
        closePairing();
        updateState("pairing_connecting", false);
        events.onLog("ATVRP: connecting to " + HOST + ":" + PAIRING_PORT + " for pairing...");

        SSLSocket sock = null;
        try {
            SSLContext ctx = buildSslContext();
            sock = (SSLSocket) ctx.getSocketFactory().createSocket();
            sock.connect(new InetSocketAddress(HOST, PAIRING_PORT), 6000);
            sock.setSoTimeout(10000);
            sock.startHandshake();

            Certificate[] peers = sock.getSession().getPeerCertificates();
            if (peers == null || peers.length == 0 || !(peers[0] instanceof X509Certificate)) {
                throw new IOException("No peer X.509 certificate from Android TV Remote Service");
            }
            pairingServerCert = (X509Certificate) peers[0];
            pairingSocket = sock;

            OutputStream out = sock.getOutputStream();
            InputStream in = new BufferedInputStream(sock.getInputStream());

            // 1. PairingRequest
            ProtoWire.Writer req = new ProtoWire.Writer()
                    .varint(1, 2)
                    .varint(2, 200)
                    .message(10, new ProtoWire.Writer()
                            .string(1, "atvremote")
                            .string(2, "TV Freedom"));
            ProtoWire.writeDelimited(out, req.toByteArray());

            List<ProtoWire.Field> ack = readPairingMessage(in);
            if (ProtoWire.findFirst(ack, 11) == null) {
                throw new IOException("Expected pairing_request_ack");
            }

            // 2. Options
            ProtoWire.Writer enc = new ProtoWire.Writer().varint(1, 3).varint(2, 6);
            ProtoWire.Writer opt = new ProtoWire.Writer()
                    .varint(1, 2)
                    .varint(2, 200)
                    .message(20, new ProtoWire.Writer()
                            .message(1, enc)
                            .varint(3, 1));
            ProtoWire.writeDelimited(out, opt.toByteArray());

            List<ProtoWire.Field> serverOpt = readPairingMessage(in);
            if (ProtoWire.findFirst(serverOpt, 20) == null) {
                throw new IOException("Expected server options");
            }

            // 3. Configuration
            ProtoWire.Writer cfg = new ProtoWire.Writer()
                    .varint(1, 2)
                    .varint(2, 200)
                    .message(30, new ProtoWire.Writer()
                            .message(1, new ProtoWire.Writer().varint(1, 3).varint(2, 6))
                            .varint(2, 1));
            ProtoWire.writeDelimited(out, cfg.toByteArray());

            List<ProtoWire.Field> cfgAck = readPairingMessage(in);
            if (ProtoWire.findFirst(cfgAck, 31) == null) {
                throw new IOException("Expected configuration_ack");
            }

            updateState("pairing_waiting_pin", false);
            events.onLog("ATVRP: PIN should now be visible on TV screen! Submit the 6-char hex PIN.");
        } catch (Exception e) {
            if (sock != null) {
                try { sock.close(); } catch (IOException ignored) {}
            }
            pairingSocket = null;
            pairingServerCert = null;
            updateState("disconnected", false);
            throw e;
        }
    }

    /** Step 2 of pairing: compute SHA-256 challenge and submit 6-char hex PIN. */
    public synchronized void submitPairingPin(String rawPin) throws Exception {
        String pin = rawPin == null ? "" : rawPin.trim().toUpperCase(Locale.US);
        if (!pin.matches("^[0-9A-F]{6}$")) {
            throw new IllegalArgumentException("PIN must be exactly 6 hex characters (0-9, A-F)");
        }
        SSLSocket sock = pairingSocket;
        X509Certificate serverCert = pairingServerCert;
        if (sock == null || sock.isClosed() || serverCert == null) {
            throw new IllegalStateException("No active pairing session — click Start Pairing first");
        }

        SelfSignedCert client = ensureCert();
        byte[] secretHash = computePairingSecret(client.certificate, serverCert, pin);

        OutputStream out = sock.getOutputStream();
        InputStream in = new BufferedInputStream(sock.getInputStream());

        ProtoWire.Writer secretMsg = new ProtoWire.Writer()
                .varint(1, 2)
                .varint(2, 200)
                .message(40, new ProtoWire.Writer().bytes(1, secretHash));
        ProtoWire.writeDelimited(out, secretMsg.toByteArray());

        List<ProtoWire.Field> ack = readPairingMessage(in);
        if (ProtoWire.findFirst(ack, 41) == null) {
            throw new IOException("Expected secret_ack");
        }

        closePairing();
        events.onLog("ATVRP: Pairing SUCCEEDED! Waiting briefly then connecting control channel on port " + CONTROL_PORT + "...");
        Thread.sleep(600);
        connectControl();
    }

    public static byte[] computePairingSecret(X509Certificate clientCert, X509Certificate serverCert, String pinHex)
            throws GeneralSecurityException {
        RSAPublicKey clientPub = (RSAPublicKey) clientCert.getPublicKey();
        RSAPublicKey serverPub = (RSAPublicKey) serverCert.getPublicKey();

        byte[] pinBytes = hexToBytes(pinHex);
        if (pinBytes.length != 3) {
            throw new IllegalArgumentException("PIN must be 6 hex characters");
        }

        MessageDigest sha = MessageDigest.getInstance("SHA-256");
        sha.update(unsignedBigEndian(clientPub.getModulus()));
        sha.update(unsignedBigEndian(clientPub.getPublicExponent()));
        sha.update(unsignedBigEndian(serverPub.getModulus()));
        sha.update(unsignedBigEndian(serverPub.getPublicExponent()));
        sha.update(pinBytes, 1, 2); // last 2 bytes (4 hex chars)
        byte[] digest = sha.digest();

        if ((digest[0] & 0xFF) != (pinBytes[0] & 0xFF)) {
            throw new SecurityException("PIN checksum mismatch (check for typo in 6-char hex PIN)");
        }
        return digest;
    }

    public static byte[] unsignedBigEndian(BigInteger val) {
        byte[] b = val.toByteArray();
        if (b.length > 1 && b[0] == 0) {
            return Arrays.copyOfRange(b, 1, b.length);
        }
        return b;
    }

    private static byte[] hexToBytes(String hex) {
        int len = hex.length();
        byte[] out = new byte[len / 2];
        for (int i = 0; i < len; i += 2) {
            out[i / 2] = (byte) Integer.parseInt(hex.substring(i, i + 2), 16);
        }
        return out;
    }

    private List<ProtoWire.Field> readPairingMessage(InputStream in) throws IOException {
        byte[] raw = ProtoWire.readDelimited(in);
        List<ProtoWire.Field> fields = ProtoWire.parse(raw);
        ProtoWire.Field statusField = ProtoWire.findFirst(fields, 2);
        long status = statusField == null ? -1 : statusField.varint;
        if (status != 200) {
            throw new IOException("ATVRP pairing error status=" + status);
        }
        return fields;
    }

    public synchronized void connectControl() throws Exception {
        closeControl();
        updateState("connecting", false);
        events.onLog("ATVRP: connecting control channel " + HOST + ":" + CONTROL_PORT + "...");

        SSLSocket sock = null;
        try {
            SSLContext ctx = buildSslContext();
            sock = (SSLSocket) ctx.getSocketFactory().createSocket();
            sock.connect(new InetSocketAddress(HOST, CONTROL_PORT), 6000);
            sock.setSoTimeout(8000);
            sock.startHandshake();
            Certificate[] localSent = sock.getSession().getLocalCertificates();
            events.onLog("ATVRP: TLS handshake OK (" + sock.getSession().getProtocol()
                    + ", clientCertSent=" + (localSent != null && localSent.length > 0) + ")");
            sock.setSoTimeout(0);
            sock.setTcpNoDelay(true);
            sock.setKeepAlive(true);
        } catch (Exception e) {
            if (sock != null) {
                try { sock.close(); } catch (IOException ignored) {}
            }
            updateState("disconnected", false);
            throw e;
        }

        this.controlSocket = sock;
        this.controlOut = sock.getOutputStream();

        SSLSocket activeSock = sock;
        Thread reader = new Thread(() -> controlReadLoop(activeSock), "atvrp-control");
        reader.setDaemon(true);
        reader.start();
    }

    private void controlReadLoop(SSLSocket sock) {
        try {
            InputStream in = new BufferedInputStream(sock.getInputStream());
            while (!sock.isClosed()) {
                byte[] raw = ProtoWire.readDelimited(in);
                List<ProtoWire.Field> fields = ProtoWire.parse(raw);

                ProtoWire.Field cfgField = ProtoWire.findFirst(fields, 1);
                if (cfgField != null && cfgField.bytes != null) {
                    List<ProtoWire.Field> cfg = ProtoWire.parse(cfgField.bytes);
                    ProtoWire.Field code1 = ProtoWire.findFirst(cfg, 1);
                    int serverFeatures = code1 != null ? (int) code1.varint : FEATURES_WANTED;
                    negotiatedFeatures = (serverFeatures & FEATURES_WANTED);
                    if (negotiatedFeatures == 0) negotiatedFeatures = FEATURES_WANTED;

                    ProtoWire.Writer reply = new ProtoWire.Writer()
                            .message(1, new ProtoWire.Writer()
                                    .varint(1, negotiatedFeatures)
                                    .message(2, new ProtoWire.Writer()
                                            .varint(3, 1)
                                            .string(4, "1")
                                            .string(5, "atvremote")
                                            .string(6, "1.0.0")));
                    sendControlMessage(reply.toByteArray());
                    continue;
                }

                ProtoWire.Field setActiveField = ProtoWire.findFirst(fields, 2);
                if (setActiveField != null) {
                    ProtoWire.Writer reply = new ProtoWire.Writer()
                            .message(2, new ProtoWire.Writer().varint(1, negotiatedFeatures));
                    sendControlMessage(reply.toByteArray());
                    if (!controlReady) {
                        controlReady = true;
                        updateState("connected", true);
                        events.onLog("ATVRP: control channel ACTIVE (features=" + negotiatedFeatures + ")");
                    }
                    continue;
                }

                ProtoWire.Field pingField = ProtoWire.findFirst(fields, 8);
                if (pingField != null && pingField.bytes != null) {
                    List<ProtoWire.Field> ping = ProtoWire.parse(pingField.bytes);
                    ProtoWire.Field val1 = ProtoWire.findFirst(ping, 1);
                    long v = val1 != null ? val1.varint : 0;
                    ProtoWire.Writer pong = new ProtoWire.Writer()
                            .message(9, new ProtoWire.Writer().varint(1, v));
                    sendControlMessage(pong.toByteArray());
                    continue;
                }

                ProtoWire.Field startField = ProtoWire.findFirst(fields, 40);
                if (startField != null) {
                    boolean started = true;
                    if (startField.bytes != null) {
                        List<ProtoWire.Field> sf = ProtoWire.parse(startField.bytes);
                        ProtoWire.Field b = ProtoWire.findFirst(sf, 1);
                        if (b != null) started = b.varint != 0;
                    }
                    controlReady = true;
                    updateState(started ? "connected" : "connected_standby", true);
                    events.onLog("ATVRP: remote_start started=" + started);
                    continue;
                }

                ProtoWire.Field errField = ProtoWire.findFirst(fields, 3);
                if (errField != null) {
                    events.onLog("ATVRP: received remote_error from TV");
                }
            }
        } catch (Exception e) {
            if (controlSocket == sock) {
                controlReady = false;
                updateState("disconnected", false);
                events.onLog("ATVRP: control closed (" + e.getMessage() + ") — if never paired, click Start Pairing.");
            }
        } finally {
            try { sock.close(); } catch (IOException ignored) {}
        }
    }

    public void sendKeyByName(String keyName) throws IOException {
        Integer code = ALLOWED_KEYS.get(keyName);
        if (code == null) {
            throw new IllegalArgumentException("Key not allowlisted: " + keyName);
        }
        sendKeyCode(code);
    }

    public void sendKeyCode(int keyCode) throws IOException {
        if (!isReady()) {
            throw new IOException("ATVRP control channel not connected (state=" + state + ")");
        }
        ProtoWire.Writer msg = new ProtoWire.Writer()
                .message(10, new ProtoWire.Writer()
                        .varint(1, keyCode)
                        .varint(2, 3)); // SHORT
        sendControlMessage(msg.toByteArray());
    }

    public void sendLaunchAppLink(String appLink) throws IOException {
        if (!isReady()) {
            throw new IOException("ATVRP control channel not connected (state=" + state + ")");
        }
        ProtoWire.Writer msg = new ProtoWire.Writer()
                .message(90, new ProtoWire.Writer().string(1, appLink));
        sendControlMessage(msg.toByteArray());
    }

    private void sendControlMessage(byte[] payload) throws IOException {
        OutputStream out = controlOut;
        if (out == null) throw new IOException("Control stream closed");
        synchronized (controlWriteLock) {
            ProtoWire.writeDelimited(out, payload);
        }
    }

    public synchronized void closePairing() {
        SSLSocket s = pairingSocket;
        pairingSocket = null;
        pairingServerCert = null;
        if (s != null) {
            try { s.close(); } catch (IOException ignored) {}
        }
    }

    public synchronized void closeControl() {
        controlReady = false;
        SSLSocket s = controlSocket;
        controlSocket = null;
        controlOut = null;
        if (s != null) {
            try { s.close(); } catch (IOException ignored) {}
        }
    }

    public void closeAll() {
        closePairing();
        closeControl();
        updateState("disconnected", false);
    }

    private void updateState(String newState, boolean ready) {
        this.state = newState;
        events.onStateChanged(newState, ready);
    }
}
