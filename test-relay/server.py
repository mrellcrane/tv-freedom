#!/usr/bin/env python3
"""
Local LAN Step 3 Feasibility Test Relay & Web Console (Python 3 stdlib only — zero pip deps).
Simulates Cloudflare's outbound-WebSocket relay on your home Wi-Fi so we can test:
  3a: Persistent outbound connection, heartbeats, and wake while Onn sleeps or TV is on another input.
  3b: Localhost Android TV Remote Protocol v2 (D-pad, OK, Back, Home) inside YouTube/Jellyfin/Spotify.
  3c: LG webOS SSAP pairing, dynamic HDMI input list/switching, volume/mute, power off/on (CEC + WOL).

Security:
  - Runs on local LAN only (never open router ports).
  - Generates a fresh random session token at startup (never hardcoded).
  - Only forwards fixed allowlisted commands.
"""

import asyncio
import base64
import hashlib
import hmac
import json
import os
import secrets
import socket
import struct
import time
from collections import deque

HOST = "0.0.0.0"
PORT = int(os.environ.get("TV_FREEDOM_PORT", "8765"))
TOKEN = os.environ.get("TV_FREEDOM_TOKEN", "").strip() or secrets.token_hex(4).upper()
WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

ALLOWED_COMMANDS = {
    "ping",
    "set_wakelock",
    "configure_lg",
    "atv_pair_start",
    "atv_pair_pin",
    "atv_connect",
    "atv_key",
    "a11y_key",
    "a11y_actions",
    "launch_app",
    "lg_connect",
    "lg_list_inputs",
    "lg_switch_input",
    "lg_button",
    "lg_volume_up",
    "lg_volume_down",
    "lg_get_volume",
    "lg_mute",
    "lg_power_off",
    "wake_screen",
    "wake_wol",
    "wake_all",
}


class RelayState:
    def __init__(self):
        self.onn_writer = None
        self.onn_peer = None
        self.onn_connected_at = None
        self.last_heartbeat = None
        self.last_heartbeat_at = None
        self.logs = deque(maxlen=150)
        self.pending = {}
        self.cmd_seq = 0
        self.last_inputs = []

    def add_log(self, line: str):
        ts = time.strftime("%H:%M:%S")
        if not line.startswith("["):
            line = f"[{ts}] {line}"
        self.logs.append(line)
        print(line, flush=True)


STATE = RelayState()


def get_lan_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.0.0.1", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def ws_make_frame(opcode: int, payload: bytes) -> bytes:
    header = bytearray([0x80 | (opcode & 0x0F)])
    n = len(payload)
    if n < 126:
        header.append(n)
    elif n < 65536:
        header.append(126)
        header.extend(struct.pack("!H", n))
    else:
        header.append(127)
        header.extend(struct.pack("!Q", n))
    return bytes(header) + payload


async def ws_read_frame(reader: asyncio.StreamReader):
    hdr = await reader.readexactly(2)
    b0, b1 = hdr[0], hdr[1]
    opcode = b0 & 0x0F
    masked = (b1 & 0x80) != 0
    length = b1 & 0x7F
    if length == 126:
        length = struct.unpack("!H", await reader.readexactly(2))[0]
    elif length == 127:
        length = struct.unpack("!Q", await reader.readexactly(8))[0]
    if length > 4 * 1024 * 1024:
        raise ValueError("Frame too large")
    mask = await reader.readexactly(4) if masked else b""
    data = bytearray(await reader.readexactly(length))
    if masked:
        for i in range(length):
            data[i] ^= mask[i & 3]
    return opcode, bytes(data)


async def handle_onn_websocket(reader: asyncio.StreamReader, writer: asyncio.StreamWriter, headers: dict):
    auth = headers.get("authorization", "")
    if not auth.startswith("Bearer ") or not hmac.compare_digest(auth[7:].strip(), TOKEN):
        writer.write(b"HTTP/1.1 401 Unauthorized\r\nContent-Length: 12\r\n\r\nUnauthorized")
        await writer.drain()
        writer.close()
        return

    ws_key = headers.get("sec-websocket-key", "")
    if not ws_key:
        writer.write(b"HTTP/1.1 400 Bad Request\r\nContent-Length: 11\r\n\r\nMissing key")
        await writer.drain()
        writer.close()
        return

    accept = base64.b64encode(hashlib.sha1((ws_key + WS_GUID).encode("ascii")).digest()).decode("ascii")
    resp = (
        "HTTP/1.1 101 Switching Protocols\r\n"
        "Upgrade: websocket\r\n"
        "Connection: Upgrade\r\n"
        f"Sec-WebSocket-Accept: {accept}\r\n\r\n"
    )
    writer.write(resp.encode("ascii"))
    await writer.drain()

    if STATE.onn_writer is not None:
        try:
            STATE.onn_writer.close()
        except Exception:
            pass

    peer = writer.get_extra_info("peername")
    STATE.onn_writer = writer
    STATE.onn_peer = f"{peer[0]}:{peer[1]}" if peer else "unknown"
    STATE.onn_connected_at = time.time()
    STATE.add_log(f"RELAY: Onn connected from {STATE.onn_peer}")

    try:
        while True:
            opcode, payload = await ws_read_frame(reader)
            if opcode == 0x8:  # Close
                break
            elif opcode == 0x9:  # Ping -> Pong
                writer.write(ws_make_frame(0xA, payload))
                await writer.drain()
            elif opcode == 0xA:  # Pong
                continue
            elif opcode == 0x1:  # Text
                msg = json.loads(payload.decode("utf-8"))
                mtype = msg.get("type")
                if mtype == "heartbeat":
                    STATE.last_heartbeat = msg
                    STATE.last_heartbeat_at = time.time()
                elif mtype == "log":
                    STATE.add_log(msg.get("line", ""))
                elif mtype == "result":
                    req_id = msg.get("id", "")
                    if msg.get("cmd") == "lg_list_inputs" and msg.get("ok"):
                        data = msg.get("data") or {}
                        pl = data.get("payload") or {}
                        if isinstance(pl.get("devices"), list):
                            STATE.last_inputs = pl["devices"]
                    fut = STATE.pending.pop(req_id, None)
                    if fut and not fut.done():
                        fut.set_result(msg)
    except (asyncio.IncompleteReadError, ConnectionResetError, BrokenPipeError):
        pass
    except Exception as exc:
        STATE.add_log(f"RELAY: Onn socket error: {exc}")
    finally:
        if STATE.onn_writer is writer:
            STATE.onn_writer = None
            STATE.onn_peer = None
            STATE.add_log("RELAY: Onn disconnected")
        try:
            writer.close()
        except Exception:
            pass


async def send_onn_command(cmd: str, args: dict):
    if cmd not in ALLOWED_COMMANDS:
        return {"ok": False, "error": f"Command not allowlisted: {cmd}"}
    if STATE.onn_writer is None:
        return {"ok": False, "error": "Onn is not connected to test relay"}

    STATE.cmd_seq += 1
    req_id = f"c{STATE.cmd_seq}"
    loop = asyncio.get_running_loop()
    fut = loop.create_future()
    STATE.pending[req_id] = fut

    t0 = time.monotonic()
    payload = json.dumps({"id": req_id, "cmd": cmd, "args": args or {}}).encode("utf-8")
    try:
        STATE.onn_writer.write(ws_make_frame(0x1, payload))
        await STATE.onn_writer.drain()
        result = await asyncio.wait_for(fut, timeout=12.0)
        result["rttMs"] = int((time.monotonic() - t0) * 1000)
        return result
    except asyncio.TimeoutError:
        STATE.pending.pop(req_id, None)
        return {"ok": False, "error": f"Timed out waiting for Onn reply to '{cmd}'"}
    except Exception as exc:
        STATE.pending.pop(req_id, None)
        return {"ok": False, "error": str(exc)}


def http_response(status: str, content_type: str, body: bytes) -> bytes:
    hdr = (
        f"HTTP/1.1 {status}\r\n"
        f"Content-Type: {content_type}\r\n"
        f"Content-Length: {len(body)}\r\n"
        "Cache-Control: no-store\r\n"
        "Connection: close\r\n\r\n"
    )
    return hdr.encode("ascii") + body


async def handle_client(reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
    try:
        req_line = await asyncio.wait_for(reader.readline(), timeout=10.0)
        if not req_line:
            writer.close()
            return
        parts = req_line.decode("ascii", errors="replace").strip().split(" ")
        if len(parts) < 2:
            writer.close()
            return
        method, path = parts[0], parts[1].split("?", 1)[0]

        headers = {}
        while True:
            line = await asyncio.wait_for(reader.readline(), timeout=10.0)
            if not line or line in (b"\r\n", b"\n"):
                break
            decoded = line.decode("ascii", errors="replace").strip()
            if ":" in decoded:
                k, v = decoded.split(":", 1)
                headers[k.strip().lower()] = v.strip()

        if path == "/onn" and headers.get("upgrade", "").lower() == "websocket":
            await handle_onn_websocket(reader, writer, headers)
            return

        content_len = int(headers.get("content-length", "0") or "0")
        body = await reader.readexactly(content_len) if content_len > 0 else b""

        if method == "GET" and path == "/":
            writer.write(http_response("200 OK", "text/html; charset=utf-8", DASHBOARD_HTML.encode("utf-8")))
            await writer.drain()
            writer.close()
            return

        # All /api/* endpoints require Bearer token authentication
        if path.startswith("/api/"):
            auth = headers.get("authorization", "")
            if not auth.startswith("Bearer ") or not hmac.compare_digest(auth[7:].strip(), TOKEN):
                writer.write(http_response("401 Unauthorized", "application/json", b'{"ok":false,"error":"Unauthorized"}'))
                await writer.drain()
                writer.close()
                return

            if method == "GET" and path == "/api/state":
                now = time.time()
                hb_age = None if STATE.last_heartbeat_at is None else round(now - STATE.last_heartbeat_at, 1)
                data = {
                    "ok": True,
                    "onnConnected": STATE.onn_writer is not None,
                    "onnPeer": STATE.onn_peer,
                    "heartbeat": STATE.last_heartbeat,
                    "heartbeatAgeSec": hb_age,
                    "inputs": STATE.last_inputs,
                    "logs": list(STATE.logs),
                }
                writer.write(http_response("200 OK", "application/json", json.dumps(data).encode("utf-8")))
                await writer.drain()
                writer.close()
                return

            if method == "POST" and path == "/api/cmd":
                req = json.loads(body.decode("utf-8") or "{}")
                res = await send_onn_command(req.get("cmd", ""), req.get("args") or {})
                writer.write(http_response("200 OK", "application/json", json.dumps(res).encode("utf-8")))
                await writer.drain()
                writer.close()
                return

        writer.write(http_response("404 Not Found", "text/plain", b"Not Found"))
        await writer.drain()
        writer.close()
    except Exception:
        try:
            writer.close()
        except Exception:
            pass


DASHBOARD_HTML = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>TV Freedom — Step 3 Test Console</title>
<style>
  :root { --bg:#0f172a; --card:#1e293b; --muted:#94a3b8; --accent:#38bdf8; --ok:#22c55e; --bad:#ef4444; --warn:#f59e0b; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:-apple-system,system-ui,sans-serif; background:var(--bg); color:#f1f5f9; padding:16px; max-width:920px; margin-inline:auto; }
  h1 { font-size:20px; margin:0 0 12px; }
  h2 { font-size:15px; margin:0 0 10px; color:var(--accent); text-transform:uppercase; letter-spacing:.04em; }
  .card { background:var(--card); border-radius:12px; padding:14px; margin-bottom:14px; border:1px solid #334155; }
  .row { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-bottom:8px; }
  input { background:#0f172a; color:#f8fafc; border:1px solid #475569; border-radius:8px; padding:8px 10px; font-size:14px; }
  button { background:#334155; color:#f8fafc; border:1px solid #475569; border-radius:8px; padding:9px 12px; font-size:14px; cursor:pointer; font-weight:600; }
  button:hover { background:#475569; }
  button.primary { background:#0284c7; border-color:#38bdf8; }
  button.danger { background:#991b1b; border-color:#ef4444; }
  .pill { display:inline-block; padding:4px 10px; border-radius:999px; font-size:12px; font-weight:700; background:#334155; }
  .pill.ok { background:#14532d; color:#86efac; }
  .pill.bad { background:#7f1d1d; color:#fca5a5; }
  .pill.warn { background:#78350f; color:#fde68a; }
  .dpad { display:grid; grid-template-columns:repeat(3,64px); gap:8px; justify-content:start; margin:8px 0; }
  .dpad button { height:48px; }
  .empty { visibility:hidden; }
  pre { background:#020617; color:#cbd5e1; padding:10px; border-radius:8px; font-size:12px; overflow:auto; max-height:260px; margin:0; white-space:pre-wrap; }
  .small { font-size:12px; color:var(--muted); }
</style>
</head>
<body>
  <h1>TV Freedom — Step 3 Feasibility Test Console</h1>

  <div class="card">
    <h2>Login (Session Token)</h2>
    <div class="row">
      <input id="tok" type="password" placeholder="Enter 8-char token from MacBook terminal" style="flex:1;min-width:200px" />
      <button class="primary" onclick="saveToken()">Unlock Console</button>
      <span id="authStatus" class="pill">Locked</span>
    </div>
  </div>

  <div class="card">
    <h2>Test 3a — Persistent Connection, Sleep &amp; Wake</h2>
    <div class="row">
      <span id="onnPill" class="pill bad">Onn: Disconnected</span>
      <span id="hbPill" class="pill">Heartbeat: —</span>
      <span id="scrPill" class="pill">Screen: —</span>
      <span id="dozePill" class="pill">Doze: —</span>
      <span id="wlPill" class="pill">WakeLock: —</span>
    </div>
    <div class="row">
      <button class="primary" onclick="sendCmd('ping')">Ping Onn (Measure RTT)</button>
      <button onclick="sendCmd('set_wakelock', {enabled:true})">WakeLock ON</button>
      <button onclick="sendCmd('set_wakelock', {enabled:false})">WakeLock OFF (Test Doze)</button>
      <button class="primary" onclick="sendCmd('wake_screen')">Wake Screen (CEC)</button>
      <button class="primary" onclick="sendCmd('wake_wol')">Wake LG (WOL)</button>
      <button class="primary" onclick="sendCmd('wake_all')">Combo Wake All</button>
    </div>
    <div id="lastResult" class="small">Last reply: —</div>
  </div>

  <div class="card">
    <h2>Test 3b — Android TV Remote (127.0.0.1)</h2>
    <div class="row">
      <span id="atvPill" class="pill">ATVRP: —</span>
      <button class="primary" onclick="sendCmd('atv_pair_start')">1. Start Pairing (Show PIN)</button>
      <input id="pin" placeholder="6-char hex PIN" maxlength="6" style="width:130px;text-transform:uppercase" />
      <button class="primary" onclick="submitPin()">2. Submit PIN</button>
      <button onclick="sendCmd('atv_connect')">Reconnect Control</button>
    </div>
    <div class="row">
      <span class="small">Launch app to test keys inside:</span>
      <button onclick="sendCmd('launch_app',{app:'youtube'})">YouTube</button>
      <button onclick="sendCmd('launch_app',{app:'jellyfin'})">Jellyfin</button>
      <button onclick="sendCmd('launch_app',{app:'spotify'})">Spotify</button>
      <button onclick="sendCmd('launch_app',{app:'self'})">Test App</button>
    </div>
    <div class="dpad">
      <button class="empty"></button>
      <button onclick="atvKey('DPAD_UP')">▲</button>
      <button class="empty"></button>
      <button onclick="atvKey('DPAD_LEFT')">◀</button>
      <button class="primary" onclick="atvKey('DPAD_CENTER')">OK</button>
      <button onclick="atvKey('DPAD_RIGHT')">▶</button>
      <button class="empty"></button>
      <button onclick="atvKey('DPAD_DOWN')">▼</button>
      <button class="empty"></button>
    </div>
    <div class="row">
      <button onclick="atvKey('BACK')">Back</button>
      <button class="primary" onclick="atvKey('HOME')">Home</button>
      <button onclick="atvKey('PLAY_PAUSE')">Play / Pause</button>
      <button onclick="atvKey('SLEEP')">Sleep Onn</button>
      <button onclick="atvKey('WAKEUP')">Wakeup Onn</button>
    </div>
  </div>

  <div class="card">
    <h2>Test 3c — LG 65UQ8000AUB (LAN SSAP + Power)</h2>
    <div class="row">
      <span id="lgPill" class="pill">LG: —</span>
      <input id="lgIp" placeholder="LG TV IP (e.g. 10.0.0.88)" style="width:180px" />
      <input id="lgMac" placeholder="LG MAC (e.g. 88:16:...)" style="width:190px" />
      <button onclick="saveLg()">Save LG Config</button>
      <button class="primary" onclick="sendCmd('lg_connect')">Connect / Pair LG</button>
    </div>
    <div class="row">
      <button class="primary" onclick="listInputs()">List HDMI Inputs</button>
      <button onclick="sendCmd('lg_volume_down')">Vol −</button>
      <button onclick="sendCmd('lg_volume_up')">Vol +</button>
      <button onclick="sendCmd('lg_mute',{mute:true})">Mute</button>
      <button onclick="sendCmd('lg_mute',{mute:false})">Unmute</button>
      <button onclick="sendCmd('lg_get_volume')">Get Vol</button>
      <button class="danger" onclick="sendCmd('lg_power_off')">Power Off LG</button>
    </div>
    <div id="inputsRow" class="row"></div>
    <pre id="inputsJson" style="max-height:140px;margin-top:6px;display:none"></pre>
  </div>

  <div class="card">
    <h2>Live Log</h2>
    <pre id="logBox">Enter your session token above to start polling...</pre>
  </div>

<script>
let token = sessionStorage.getItem('tvf_token') || '';
if (token) document.getElementById('tok').value = token;

function saveToken() {
  token = document.getElementById('tok').value.trim();
  sessionStorage.setItem('tvf_token', token);
  pollState();
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json', ...(opts.headers || {}) }
  });
  return res.json();
}

async function sendCmd(cmd, args = {}) {
  const box = document.getElementById('lastResult');
  box.textContent = 'Running ' + cmd + '...';
  try {
    const r = await api('/api/cmd', { method: 'POST', body: JSON.stringify({ cmd, args }) });
    box.textContent = 'Last reply (' + cmd + ', ' + (r.rttMs ?? '?') + 'ms): ' + JSON.stringify(r);
    pollState();
    return r;
  } catch (e) {
    box.textContent = 'Error: ' + e;
  }
}

function atvKey(key) { sendCmd('atv_key', { key }); }
function submitPin() {
  const pin = document.getElementById('pin').value.trim();
  sendCmd('atv_pair_pin', { pin });
}
function saveLg() {
  sendCmd('configure_lg', {
    ip: document.getElementById('lgIp').value.trim(),
    mac: document.getElementById('lgMac').value.trim()
  });
}
async function listInputs() {
  const r = await sendCmd('lg_list_inputs');
  if (r && r.ok) {
    const pre = document.getElementById('inputsJson');
    pre.style.display = 'block';
    pre.textContent = JSON.stringify(r.data, null, 2);
  }
}

function setPill(id, text, cls) {
  const el = document.getElementById(id);
  el.textContent = text;
  el.className = 'pill ' + (cls || '');
}

async function pollState() {
  if (!token) return;
  try {
    const s = await api('/api/state');
    if (!s.ok) {
      setPill('authStatus', 'Invalid token', 'bad');
      return;
    }
    setPill('authStatus', 'Unlocked', 'ok');
    setPill('onnPill', s.onnConnected ? ('Onn: Connected (' + s.onnPeer + ')') : 'Onn: Disconnected', s.onnConnected ? 'ok' : 'bad');
    const hb = s.heartbeat;
    if (hb) {
      setPill('hbPill', 'HB #' + hb.seq + ' (' + s.heartbeatAgeSec + 's ago)', s.heartbeatAgeSec < 20 ? 'ok' : 'warn');
      setPill('scrPill', hb.isInteractive ? 'Screen: ON' : 'Screen: ASLEEP', hb.isInteractive ? 'ok' : 'warn');
      setPill('dozePill', hb.isDeviceIdle ? 'Doze: IDLE' : 'Doze: Active', hb.isDeviceIdle ? 'warn' : 'ok');
      setPill('wlPill', hb.holdingWakeLock ? 'WakeLock: ON' : 'WakeLock: OFF', hb.holdingWakeLock ? 'ok' : 'warn');
      setPill('atvPill', 'ATVRP: ' + hb.atvState, hb.atvReady ? 'ok' : 'warn');
      setPill('lgPill', 'LG: ' + hb.lgState + (hb.lgTransport ? ' (' + hb.lgTransport + ')' : ''), hb.lgRegistered ? 'ok' : 'warn');
      if (hb.lgIp && !document.getElementById('lgIp').value) document.getElementById('lgIp').value = hb.lgIp;
    }
    const row = document.getElementById('inputsRow');
    row.innerHTML = '';
    (s.inputs || []).forEach(dev => {
      const b = document.createElement('button');
      b.textContent = (dev.label || dev.id) + ' [' + dev.id + ']' + (dev.connected ? ' ●' : '');
      b.onclick = () => sendCmd('lg_switch_input', { inputId: dev.id });
      row.appendChild(b);
    });
    const logBox = document.getElementById('logBox');
    logBox.textContent = (s.logs || []).join('\\n');
    logBox.scrollTop = logBox.scrollHeight;
  } catch (e) {}
}

setInterval(pollState, 1500);
if (token) pollState();
</script>
</body>
</html>
"""


async def main():
    lan_ip = get_lan_ip()
    server = await asyncio.start_server(handle_client, HOST, PORT)
    print("=" * 68)
    print("TV Freedom — Step 3 Local Feasibility Test Relay")
    print("=" * 68)
    print(f"Open in MacBook or iPhone browser : http://{lan_ip}:{PORT}")
    print(f"Session Token (type to unlock)    : {TOKEN}")
    print(f"Onn Relay WebSocket URL           : ws://{lan_ip}:{PORT}/onn")
    print("-" * 68)
    print("One-line command to configure & launch the Onn test app (run in a 2nd terminal):")
    print(
        "adb shell am start -n com.tvfreedom.testapp/.MainActivity "
        f"--es relay_url ws://{lan_ip}:{PORT}/onn "
        f"--es relay_token {TOKEN}"
    )
    print("=" * 68)
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    asyncio.run(main())
