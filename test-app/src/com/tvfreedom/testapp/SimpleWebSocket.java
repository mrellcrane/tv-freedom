package com.tvfreedom.testapp;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.util.Base64;
import java.util.Collections;
import java.util.Map;
import javax.net.ssl.SNIHostName;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLParameters;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/**
 * Lightweight pure-Java RFC 6455 WebSocket client supporting ws:// and wss://.
 * Optional trustSelfSigned is ONLY for local LAN devices (such as LG webOS :3001).
 */
public final class SimpleWebSocket {
    public interface Listener {
        void onOpen();
        void onMessage(String text);
        void onClose(int code, String reason);
        void onError(Throwable t);
    }

    private final URI uri;
    private final boolean trustSelfSigned;
    private final Map<String, String> extraHeaders;
    private final Listener listener;
    private final SecureRandom rng = new SecureRandom();
    private final Object writeLock = new Object();

    private volatile Socket socket;
    private volatile OutputStream out;
    private volatile boolean open;
    private volatile boolean closed;

    public SimpleWebSocket(URI uri, boolean trustSelfSigned, Map<String, String> extraHeaders, Listener listener) {
        this.uri = uri;
        this.trustSelfSigned = trustSelfSigned;
        this.extraHeaders = extraHeaders;
        this.listener = listener;
    }

    public boolean isOpen() {
        return open && !closed;
    }

    public void connect(int timeoutMs) throws IOException {
        String scheme = uri.getScheme();
        boolean tls = "wss".equalsIgnoreCase(scheme);
        String host = uri.getHost();
        int port = uri.getPort();
        if (port < 0) port = tls ? 443 : 80;
        String path = uri.getRawPath();
        if (path == null || path.isEmpty()) path = "/";
        if (uri.getRawQuery() != null && !uri.getRawQuery().isEmpty()) {
            path = path + "?" + uri.getRawQuery();
        }

        Socket sock;
        if (tls) {
            try {
                SSLContext ctx = SSLContext.getInstance("TLS");
                if (trustSelfSigned) {
                    ctx.init(null, new TrustManager[]{new X509TrustManager() {
                        @Override public void checkClientTrusted(X509Certificate[] c, String a) {}
                        @Override public void checkServerTrusted(X509Certificate[] c, String a) {}
                        @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
                    }}, rng);
                } else {
                    ctx.init(null, null, rng);
                }
                SSLSocket ssl = (SSLSocket) ctx.getSocketFactory().createSocket();
                if (!trustSelfSigned && host != null && !host.matches("^\\d{1,3}(\\.\\d{1,3}){3}$") && !host.contains(":")) {
                    SSLParameters params = ssl.getSSLParameters();
                    params.setServerNames(Collections.singletonList(new SNIHostName(host)));
                    params.setEndpointIdentificationAlgorithm("HTTPS");
                    ssl.setSSLParameters(params);
                }
                ssl.connect(new InetSocketAddress(host, port), timeoutMs);
                ssl.setSoTimeout(timeoutMs);
                ssl.startHandshake();
                ssl.setSoTimeout(0);
                sock = ssl;
            } catch (GeneralSecurityException e) {
                throw new IOException("TLS setup failed: " + e.getMessage(), e);
            }
        } else {
            sock = new Socket();
            sock.connect(new InetSocketAddress(host, port), timeoutMs);
        }

        sock.setTcpNoDelay(true);
        sock.setKeepAlive(true);
        this.socket = sock;
        this.out = sock.getOutputStream();
        BufferedInputStream in = new BufferedInputStream(sock.getInputStream());

        byte[] nonce = new byte[16];
        rng.nextBytes(nonce);
        String wsKey = Base64.getEncoder().encodeToString(nonce);

        boolean defaultPort = (tls && port == 443) || (!tls && port == 80);
        StringBuilder req = new StringBuilder();
        req.append("GET ").append(path).append(" HTTP/1.1\r\n");
        req.append("Host: ").append(host);
        if (!defaultPort) req.append(":").append(port);
        req.append("\r\n");
        req.append("Upgrade: websocket\r\n");
        req.append("Connection: Upgrade\r\n");
        req.append("Sec-WebSocket-Key: ").append(wsKey).append("\r\n");
        req.append("Sec-WebSocket-Version: 13\r\n");
        if (extraHeaders != null) {
            for (Map.Entry<String, String> e : extraHeaders.entrySet()) {
                req.append(e.getKey()).append(": ").append(e.getValue()).append("\r\n");
            }
        }
        req.append("\r\n");

        sock.setSoTimeout(timeoutMs);
        out.write(req.toString().getBytes(StandardCharsets.US_ASCII));
        out.flush();

        String statusLine = readAsciiLine(in);
        if (statusLine == null || !statusLine.contains(" 101")) {
            closeQuietly();
            throw new IOException("WebSocket upgrade failed: " + statusLine);
        }
        // Drain remaining HTTP response headers
        while (true) {
            String line = readAsciiLine(in);
            if (line == null || line.isEmpty()) break;
        }
        sock.setSoTimeout(0);

        open = true;
        listener.onOpen();

        Thread reader = new Thread(() -> readLoop(in), "ws-reader-" + host + ":" + port);
        reader.setDaemon(true);
        reader.start();
    }

    public void sendText(String text) throws IOException {
        sendFrame(0x1, text.getBytes(StandardCharsets.UTF_8));
    }

    public void sendPing(byte[] payload) throws IOException {
        sendFrame(0x9, payload == null ? new byte[0] : payload);
    }

    public void close() {
        if (closed) return;
        closed = true;
        open = false;
        try {
            sendFrame(0x8, new byte[0]);
        } catch (IOException ignored) {
        }
        closeQuietly();
    }

    private void sendFrame(int opcode, byte[] payload) throws IOException {
        OutputStream o = this.out;
        if (o == null || closed) throw new IOException("WebSocket closed");
        byte[] mask = new byte[4];
        rng.nextBytes(mask);

        ByteArrayOutputStream frame = new ByteArrayOutputStream(payload.length + 14);
        frame.write(0x80 | (opcode & 0x0F));
        int len = payload.length;
        if (len < 126) {
            frame.write(0x80 | len);
        } else if (len < 65536) {
            frame.write(0x80 | 126);
            frame.write((len >> 8) & 0xFF);
            frame.write(len & 0xFF);
        } else {
            frame.write(0x80 | 127);
            long l = len;
            for (int i = 7; i >= 0; i--) {
                frame.write((int) ((l >>> (i * 8)) & 0xFF));
            }
        }
        frame.write(mask);
        byte[] masked = new byte[len];
        for (int i = 0; i < len; i++) {
            masked[i] = (byte) (payload[i] ^ mask[i & 3]);
        }
        frame.write(masked);

        synchronized (writeLock) {
            o.write(frame.toByteArray());
            o.flush();
        }
    }

    private void readLoop(InputStream in) {
        ByteArrayOutputStream frag = new ByteArrayOutputStream();
        int fragOpcode = -1;
        try {
            while (!closed) {
                int b0 = in.read();
                if (b0 < 0) break;
                int b1 = readByte(in);
                boolean fin = (b0 & 0x80) != 0;
                int opcode = b0 & 0x0F;
                boolean masked = (b1 & 0x80) != 0;
                long len = b1 & 0x7F;
                if (len == 126) {
                    len = ((readByte(in) & 0xFF) << 8) | (readByte(in) & 0xFF);
                } else if (len == 127) {
                    len = 0;
                    for (int i = 0; i < 8; i++) {
                        len = (len << 8) | (readByte(in) & 0xFFL);
                    }
                }
                if (len > 4 * 1024 * 1024) {
                    throw new IOException("WebSocket frame too large: " + len);
                }
                byte[] maskKey = null;
                if (masked) {
                    maskKey = readExact(in, 4);
                }
                byte[] data = readExact(in, (int) len);
                if (masked) {
                    for (int i = 0; i < data.length; i++) {
                        data[i] = (byte) (data[i] ^ maskKey[i & 3]);
                    }
                }

                if (opcode == 0x8) { // Close
                    int code = 1000;
                    String reason = "";
                    if (data.length >= 2) {
                        code = ((data[0] & 0xFF) << 8) | (data[1] & 0xFF);
                        if (data.length > 2) {
                            reason = new String(data, 2, data.length - 2, StandardCharsets.UTF_8);
                        }
                    }
                    open = false;
                    closed = true;
                    closeQuietly();
                    listener.onClose(code, reason);
                    return;
                } else if (opcode == 0x9) { // Ping -> reply Pong
                    try { sendFrame(0xA, data); } catch (IOException ignored) {}
                } else if (opcode == 0xA) { // Pong
                    // keepalive ack
                } else if (opcode == 0x1 || opcode == 0x2) { // Text / Binary
                    if (fin) {
                        if (opcode == 0x1) {
                            listener.onMessage(new String(data, StandardCharsets.UTF_8));
                        }
                    } else {
                        frag.reset();
                        frag.write(data);
                        fragOpcode = opcode;
                    }
                } else if (opcode == 0x0) { // Continuation
                    frag.write(data);
                    if (fin && fragOpcode == 0x1) {
                        listener.onMessage(new String(frag.toByteArray(), StandardCharsets.UTF_8));
                        frag.reset();
                        fragOpcode = -1;
                    }
                }
            }
            if (!closed) {
                open = false;
                closed = true;
                closeQuietly();
                listener.onClose(1006, "EOF");
            }
        } catch (Throwable t) {
            boolean wasClosed = closed;
            open = false;
            closed = true;
            closeQuietly();
            if (!wasClosed) {
                listener.onError(t);
            }
        }
    }

    private static int readByte(InputStream in) throws IOException {
        int b = in.read();
        if (b < 0) throw new EOFException("Unexpected EOF");
        return b;
    }

    private static byte[] readExact(InputStream in, int len) throws IOException {
        byte[] buf = new byte[len];
        int off = 0;
        while (off < len) {
            int n = in.read(buf, off, len - off);
            if (n < 0) throw new EOFException("Unexpected EOF");
            off += n;
        }
        return buf;
    }

    private static String readAsciiLine(InputStream in) throws IOException {
        ByteArrayOutputStream line = new ByteArrayOutputStream();
        int prev = -1;
        while (true) {
            int b = in.read();
            if (b < 0) return line.size() == 0 ? null : line.toString("US-ASCII");
            if (b == '\n') {
                byte[] arr = line.toByteArray();
                int len = arr.length;
                if (len > 0 && prev == '\r') len--;
                return new String(arr, 0, len, StandardCharsets.US_ASCII);
            }
            line.write(b);
            prev = b;
        }
    }

    private void closeQuietly() {
        Socket s = this.socket;
        this.socket = null;
        if (s != null) {
            try { s.close(); } catch (IOException ignored) {}
        }
    }
}
