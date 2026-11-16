import os
import sys

_core_dir = os.path.dirname(os.path.abspath(__file__))
if _core_dir not in sys.path:
    sys.path.insert(0, _core_dir)
try:
    os.chdir(_core_dir)
except Exception:
    pass

_dll_dir = os.path.join(os.path.dirname(sys.executable), "DLLs")
if os.path.exists(_dll_dir) and hasattr(os, "add_dll_directory"):
    try:
        os.add_dll_directory(_dll_dir)
    except Exception:
        pass

import json
import re
import time
import socket
import signal
import shutil
import tempfile
import threading
import subprocess
import urllib.parse
import urllib.request
import psutil
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from http.server import HTTPServer, BaseHTTPRequestHandler
from socketserver import ThreadingMixIn

class ThreadedHTTPServer(ThreadingMixIn, HTTPServer):
    daemon_threads = True
    allow_reuse_address = True
from link_to_xray import parse_link_to_outbound

try:
    import ssl
except Exception:
    ssl = None

CORE_DIR = os.path.dirname(os.path.abspath(__file__))
REAL_CORE_DIR = os.path.realpath(CORE_DIR).lower()
ACTIVE_CONFIG = os.path.join(CORE_DIR, "active_config.json")
STATE_FILE = os.path.join(CORE_DIR, "state.json")
PID_FILE = os.path.join(CORE_DIR, "west_service.pid")
SERVERS_CACHE_FILE = os.path.join(CORE_DIR, "default_servers.json")
COUNTRY_CHECK_FILE = os.path.join(CORE_DIR, "country_check.json")
PROBE_PORT_BASE = 55600

XRAY_PROC_NAMES = ('xraycore.exe', 'xray.exe', 'xraycore', 'xray', 'xray-linux-64')

def find_xray_binary():
    """
    Locates the Xray executable cross-platform (Linux & Windows).
    Checks:
    1. WEST_XRAY_BIN environment variable
    2. Local core/ directory (xray, xraycore on Linux; xraycore.exe, xray.exe on Windows)
    3. System PATH (shutil.which)
    4. Standard Linux install locations (/usr/local/bin, /usr/bin, /opt/xray)
    """
    env_bin = os.environ.get("WEST_XRAY_BIN")
    if env_bin and os.path.isfile(env_bin):
        if os.name != "nt":
            try:
                os.chmod(env_bin, os.stat(env_bin).st_mode | 0o755)
            except Exception:
                pass
        return env_bin

    if os.name == "nt":
        names = ["xraycore.exe", "xray.exe"]
    else:
        names = ["xray", "xraycore", "xray-linux-64", "xraycore.exe", "xray.exe"]

    for name in names:
        p = os.path.join(CORE_DIR, name)
        if os.path.isfile(p):
            if os.name != "nt":
                try:
                    os.chmod(p, os.stat(p).st_mode | 0o755)
                except Exception:
                    pass
            return p

    for name in names:
        found = shutil.which(name)
        if found and os.path.isfile(found):
            return found

    if os.name != "nt":
        for sys_path in [
            "/usr/local/bin/xray",
            "/usr/bin/xray",
            "/opt/xray/xray",
            "/usr/local/bin/xraycore",
            "/usr/bin/xraycore",
            os.path.expanduser("~/.local/bin/xray"),
            os.path.expanduser("~/bin/xray")
        ]:
            if os.path.isfile(sys_path):
                return sys_path

    return os.path.join(CORE_DIR, "xraycore.exe" if os.name == "nt" else "xray")

XRAY_EXE = find_xray_binary()

SOCKS_PORT = 55551
HTTP_PORT = 55552
US_SOCKS_PORT = 55553
US_HTTP_PORT = 55554
SERVICE_PORT = 10850
CREATION_FLAGS = 0x08000000 if os.name == "nt" else 0

DOMAIN_ROUTES_FILE = os.path.join(CORE_DIR, "domain_routes.json")
LOCK_FILE = os.path.join(CORE_DIR, "service.lock")
SHUTDOWN_TOKEN_FILE = os.path.join(CORE_DIR, "shutdown_token")
XRAY_STDERR_LOG = os.path.join(CORE_DIR, "xray_stderr.log")
WATCHDOG_LOG = os.path.join(CORE_DIR, "watchdog.log")
CRASH_LOG = os.path.join(CORE_DIR, "crash.log")
SERVICE_STARTED_AT = time.time()
domain_routes = {}
domain_routes_lock = threading.Lock()

xray_process = None
current_server = None
log_buffer = deque(maxlen=150)
log_lock = threading.Lock()
xray_lock = threading.RLock()

watchdog_paused = False
consecutive_probe_failures = 0
last_failover_time = 0
last_failover_event = None
server_pool = []
server_pool_lock = threading.Lock()

locked_country = None
last_exit_country = None
country_check_lock = threading.Lock()
country_check_state = {"state": "idle", "progress": {"done": 0, "total": 0}, "results": [], "finishedAt": None}

latest_pac_content = None

def get_default_pac_script():
    global latest_pac_content
    if latest_pac_content:
        return latest_pac_content
    return f"""function FindProxyForURL(url, host) {{
  if (!host) return 'DIRECT';
  host = host.toLowerCase().replace(/\\.$/, '');
  if (host.charCodeAt(0) === 91 && host.charCodeAt(host.length - 1) === 93) host = host.slice(1, -1);
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '0.0.0.0' ||
      /^(127\\.|10\\.|192\\.168\\.|169\\.254\\.|172\\.(1[6-9]|2\\d|3[01])\\.)/.test(host)) return 'DIRECT';
  if (/(\\.|^)(youtube\\.com|googlevideo\\.com|ytimg\\.com|ggpht\\.com|youtu\\.be)$/.test(host)) return 'DIRECT';
  if (/(\\.|^)(gosuslugi\\.ru|sberbank\\.ru|tbank\\.ru|tinkoff\\.ru|vtb\\.ru|yandex\\.ru|ya\\.ru|vk\\.com|vkvideo\\.ru|dzen\\.ru|ozon\\.ru|wildberries\\.ru|avito\\.ru|kinopoisk\\.ru)$/.test(host)) return 'DIRECT';
  if (/(\\.|^)(gemini\\.google\\.com|tasks\\.google\\.com|tasks-pa\\.clients6\\.google\\.com|tasks\\.sandbox\\.google\\.com|aistudio\\.google\\.com|generativelanguage\\.googleapis\\.com|proactivebackend-pa\\.googleapis\\.com)$/.test(host)) {{
    return 'SOCKS5 127.0.0.1:{US_SOCKS_PORT}; SOCKS 127.0.0.1:{US_SOCKS_PORT}; PROXY 127.0.0.1:{US_HTTP_PORT}; DIRECT';
  }}
  if (/(\\.|^)(openai\\.com|chatgpt\\.com|anthropic\\.com|claude\\.ai|deepseek\\.com|twitter\\.com|x\\.com|instagram\\.com|rutracker\\.org|notion\\.so|discord\\.com|discord\\.gg)$/.test(host)) {{
    return 'SOCKS5 127.0.0.1:{SOCKS_PORT}; SOCKS 127.0.0.1:{SOCKS_PORT}; PROXY 127.0.0.1:{HTTP_PORT}; DIRECT';
  }}
  return 'DIRECT';
}}"""

def load_server_pool():
    global server_pool
    # 1. From SERVERS_CACHE_FILE
    if os.path.exists(SERVERS_CACHE_FILE):
        try:
            with open(SERVERS_CACHE_FILE, "r", encoding="utf-8") as f:
                srvs = json.load(f)
                if isinstance(srvs, list) and srvs:
                    with server_pool_lock:
                        server_pool = srvs
                    return
        except Exception:
            pass

    # 2. Extract from ../default_data.js if SERVERS_CACHE_FILE not found
    default_data_file = os.path.join(CORE_DIR, "..", "default_data.js")
    if os.path.exists(default_data_file):
        try:
            with open(default_data_file, "r", encoding="utf-8") as f:
                content = f.read()
            idx = content.find("servers:")
            if idx != -1:
                start = content.find("[", idx)
                if start != -1:
                    depth = 0
                    end = -1
                    for i in range(start, len(content)):
                        if content[i] == "[":
                            depth += 1
                        elif content[i] == "]":
                            depth -= 1
                            if depth == 0:
                                end = i + 1
                                break
                    if end != -1:
                        srvs = json.loads(content[start:end])
                        if isinstance(srvs, list) and srvs:
                            with server_pool_lock:
                                server_pool = srvs
                            with open(SERVERS_CACHE_FILE, "w", encoding="utf-8") as sf:
                                json.dump(srvs, sf, ensure_ascii=False, indent=2)
                            return
        except Exception:
            pass

_alive_cache = {}
_alive_cache_lock = threading.Lock()
_ALIVE_TTL = 60

def _server_alive(server):
    if not server or not server.get("raw"):
        return False
    if (server.get("proto") or "").lower() in ("hy2", "hysteria2"):
        return False
    sid = server.get("id")
    now = time.time()
    with _alive_cache_lock:
        hit = _alive_cache.get(sid)
        if hit and now - hit[0] < _ALIVE_TTL:
            return hit[1]
    result = validate_connectivity_for(server)
    with _alive_cache_lock:
        _alive_cache[sid] = (now, result)
    return result

def validate_connectivity_for(server, timeout=4.0):
    probe_ports = _acquire_probe_port()
    if not probe_ports:
        return False
    cfg = generate_probe_config(server, probe_ports)
    if not cfg:
        _release_probe_port(probe_ports)
        return False
    probe_dir = tempfile.mkdtemp(prefix="westprobe_")
    proc = None
    try:
        probe_exe = os.path.join(probe_dir, os.path.basename(XRAY_EXE))
        try:
            shutil.copy2(XRAY_EXE, probe_exe)
        except Exception:
            _release_probe_port(probe_ports)
            return False
        if os.name != "nt":
            try:
                os.chmod(probe_exe, os.stat(probe_exe).st_mode | 0o755)
            except Exception:
                pass
        cfg_path = os.path.join(probe_dir, "probe_config.json")
        with open(cfg_path, "w", encoding="utf-8") as f:
            json.dump(cfg, f, ensure_ascii=False)
        proc = subprocess.Popen(
            [probe_exe, "run", "--path", cfg_path, "--asset-dir", CORE_DIR],
            creationflags=CREATION_FLAGS,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL
        )
        deadline = time.time() + 3.0
        while time.time() < deadline:
            if proc.poll() is not None:
                break
            if is_port_listening(probe_ports[0]):
                break
            time.sleep(0.1)
        alive = False
        if is_port_listening(probe_ports[0]):
            time.sleep(0.2)
            r = probe_via_socks(probe_ports[0], "cloudflare.com", "/cdn-cgi/trace", timeout=timeout, read_bytes=512)
            alive = r["ok"]
        return alive
    except Exception:
        return False
    finally:
        if proc:
            try:
                proc.terminate()
                proc.wait(timeout=2)
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass
        shutil.rmtree(probe_dir, ignore_errors=True)
        _release_probe_port(probe_ports)

_probe_port_lock = threading.Lock()
_probe_port_next = PROBE_PORT_BASE + 250

def _acquire_probe_port():
    global _probe_port_next
    with _probe_port_lock:
        for _ in range(50):
            p = _probe_port_next
            _probe_port_next = PROBE_PORT_BASE + 250 if _probe_port_next >= PROBE_PORT_BASE + 300 else _probe_port_next + 1
            if can_bind_port(p):
                return (p,)
    return None

def _release_probe_port(ports):
    pass

def generate_probe_config(server, ports):
    try:
        ob = parse_link_to_outbound(server.get("raw"))
    except Exception:
        return None
    if not ob:
        return None
    tag = "probe_out"
    ob["tag"] = tag
    ob["mux"] = {"enabled": False, "concurrency": -1}
    return {
        "log": {"loglevel": "none"},
        "dns": {"servers": ["https://1.1.1.1/dns-query", "1.1.1.1", "8.8.8.8"], "queryStrategy": "UseIPv4"},
        "inbounds": [{
            "tag": "probe_in",
            "protocol": "socks",
            "listen": "127.0.0.1",
            "port": ports[0],
            "sniffing": {"enabled": True, "destOverride": ["http", "tls"]},
            "settings": {"udp": False, "auth": "noauth", "userLevel": 0}
        }],
        "outbounds": [ob, {"protocol": "freedom", "tag": "direct"}],
        "routing": {"domainStrategy": "AsIs", "rules": [
            {"type": "field", "inboundTag": ["probe_in"], "port": 53, "outboundTag": "direct"},
            {"type": "field", "inboundTag": ["probe_in"], "outboundTag": tag}
        ]}
    }

def load_state():
    global current_server, domain_routes, locked_country
    if os.path.exists(STATE_FILE):
        try:
            with open(STATE_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                current_server = data.get("activeServer")
                locked_country = data.get("lockedCountry")
        except Exception:
            pass
    if os.path.exists(DOMAIN_ROUTES_FILE):
        try:
            with open(DOMAIN_ROUTES_FILE, "r", encoding="utf-8") as f:
                routes = json.load(f)
                if isinstance(routes, dict):
                    domain_routes = {str(k): v for k, v in routes.items() if k and isinstance(v, str)}
        except Exception:
            pass
    if not domain_routes:
        domain_routes = {d: "srv_46" for d in [
            "gemini.google.com", "aistudio.google.com", "alkalimakersuite-pa.clients6.google.com",
            "generativelanguage.googleapis.com", "makersuite.google.com", "bard.google.com",
            "deepmind.google", "notebooklm.google.com", "aisandbox-pa.googleapis.com",
            "proactivebackend-pa.googleapis.com", "cloudaicompanion.googleapis.com",
            "tasks.google.com", "tasks.sandbox.google.com", "tasks-pa.clients6.google.com",
            "geminiweb-pa.clients6.google.com", "geminiweb-pa.clients.google.com",
            "waa-pa.clients6.google.com", "push.clients6.google.com", "content-push.googleapis.com",
            "accounts.google.com", "gemini.gstatic.com", "people-pa.clients6.google.com",
            "signaler-pa.clients6.google.com", "appsgenaiserver-pa.clients6.google.com"
        ]}

def save_state():
    try:
        with open(STATE_FILE, "w", encoding="utf-8") as f:
            json.dump({
                "activeServer": current_server,
                "lockedCountry": locked_country,
                "pid": xray_process.pid if xray_process else None
            }, f, ensure_ascii=False, indent=2)
    except Exception:
        pass
    try:
        with open(DOMAIN_ROUTES_FILE, "w", encoding="utf-8") as f:
            json.dump(domain_routes, f, ensure_ascii=False, indent=2)
    except Exception:
        pass

def is_port_listening(port, host="127.0.0.1"):
    try:
        s = socket.create_connection((host, port), timeout=0.15)
        s.close()
        return True
    except Exception:
        return False

def can_bind_port(port, host="127.0.0.1"):
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 0)
        s.bind((host, port))
        s.close()
        return True
    except OSError:
        return False

def release_service_port():
    """If an old west_service is holding port 10850, terminate it so we can bind."""
    try:
        my_pid = os.getpid()
        for conn in psutil.net_connections(kind='tcp'):
            if conn.laddr and conn.laddr.port == SERVICE_PORT and conn.status in (psutil.CONN_LISTEN, 'LISTEN'):
                if conn.pid and conn.pid != my_pid:
                    try:
                        p = psutil.Process(conn.pid)
                        name = p.name().lower()
                        cmd = " ".join(p.cmdline() or []).lower()
                        if ("python" in name) and ("west_service" in cmd):
                            p.terminate()
                            try:
                                p.wait(timeout=1.0)
                            except Exception:
                                p.kill()
                    except Exception:
                        pass
    except Exception:
        pass

    if not can_bind_port(SERVICE_PORT):
        try:
            my_pid = os.getpid()
            for p in psutil.process_iter(['pid', 'name']):
                try:
                    name = (p.info.get('name') or '').lower()
                    if name.startswith('python') and p.pid != my_pid:
                        cmd = " ".join(p.cmdline() or []).lower()
                        if "west_service" in cmd:
                            p.terminate()
                            try:
                                p.wait(timeout=1.0)
                            except Exception:
                                p.kill()
                except Exception:
                    pass
        except Exception:
            pass

    deadline = time.time() + 2.5
    while time.time() < deadline:
        if can_bind_port(SERVICE_PORT):
            break
        time.sleep(0.05)

def generate_xray_config(outbound_obj, custom_routes=None, pool=None):
    if custom_routes is None:
        with domain_routes_lock:
            custom_routes = dict(domain_routes)
    if pool is None:
        with server_pool_lock:
            pool = list(server_pool)

    outbound_obj["tag"] = "main"
    outbound_obj["mux"] = {"enabled": False, "concurrency": -1}
    if "streamSettings" not in outbound_obj:
        outbound_obj["streamSettings"] = {}
    if "sockopt" not in outbound_obj["streamSettings"]:
        outbound_obj["streamSettings"]["sockopt"] = {}
    outbound_obj["streamSettings"]["sockopt"]["tcpKeepAliveInterval"] = 15

    server_map = {s.get("id"): s for s in pool if s.get("id")}
    outbounds = [outbound_obj]
    added_tags = {"main", "direct", "dns-out"}

    us_server = None
    for d in ("gemini.google.com", "geminiweb-pa.clients6.google.com"):
        v = custom_routes.get(d)
        if v and v not in ("direct", "default") and v in server_map:
            us_server = server_map[v]
            break
    if not us_server:
        for v in custom_routes.values():
            if isinstance(v, str) and v in server_map and country_of(server_map[v])[1] != "Другое":
                us_server = server_map[v]
                break

    us_tag = None
    if us_server:
        us_tag = f"out_{us_server['id']}"
        if us_tag not in added_tags:
            us_out = parse_link_to_outbound(us_server.get("raw"))
            if us_out:
                us_out["tag"] = us_tag
                us_out["mux"] = {"enabled": False, "concurrency": -1}
                if "streamSettings" not in us_out:
                    us_out["streamSettings"] = {}
                if "sockopt" not in us_out["streamSettings"]:
                    us_out["streamSettings"]["sockopt"] = {}
                us_out["streamSettings"]["sockopt"]["tcpKeepAliveInterval"] = 15
                outbounds.append(us_out)
                added_tags.add(us_tag)

    for sid in set(s for s in custom_routes.values() if isinstance(s, str)):
        if not sid or sid == "direct":
            continue
        tag = f"out_{sid}"
        if tag in added_tags:
            continue
        if sid in server_map:
            s_obj = server_map[sid]
            c_out = parse_link_to_outbound(s_obj.get("raw"))
            if c_out:
                c_out["tag"] = tag
                c_out["mux"] = {"enabled": False, "concurrency": -1}
                if "streamSettings" not in c_out:
                    c_out["streamSettings"] = {}
                if "sockopt" not in c_out["streamSettings"]:
                    c_out["streamSettings"]["sockopt"] = {}
                c_out["streamSettings"]["sockopt"]["tcpKeepAliveInterval"] = 15
                outbounds.append(c_out)
                added_tags.add(tag)

    outbounds.append({
        "protocol": "freedom",
        "tag": "direct",
        "settings": {"domainStrategy": "UseIPv4"},
        "streamSettings": {"sockopt": {"tcpKeepAliveInterval": 15}}
    })
    outbounds.append({"protocol": "dns", "tag": "dns-out"})

    inbounds = [
        {
            "tag": "socks-in",
            "protocol": "socks",
            "listen": "127.0.0.1",
            "port": SOCKS_PORT,
            "sniffing": {
                "enabled": True,
                "destOverride": ["http", "tls"]
            },
            "settings": {"udp": True, "auth": "noauth", "userLevel": 0},
            "streamSettings": {
                "sockopt": {"tcpKeepAliveInterval": 15}
            }
        },
        {
            "tag": "http-in",
            "protocol": "http",
            "listen": "127.0.0.1",
            "port": HTTP_PORT,
            "sniffing": {
                "enabled": True,
                "destOverride": ["http", "tls"]
            },
            "settings": {"userLevel": 0},
            "streamSettings": {
                "sockopt": {"tcpKeepAliveInterval": 15}
            }
        }
    ]

    all_inbound_tags = ["socks-in", "http-in"]
    if us_tag and us_tag in added_tags:
        inbounds.append({
            "tag": "us-socks-in",
            "protocol": "socks",
            "listen": "127.0.0.1",
            "port": US_SOCKS_PORT,
            "sniffing": {
                "enabled": True,
                "destOverride": ["http", "tls"]
            },
            "settings": {"udp": True, "auth": "noauth", "userLevel": 0},
            "streamSettings": {
                "sockopt": {"tcpKeepAliveInterval": 15}
            }
        })
        inbounds.append({
            "tag": "us-http-in",
            "protocol": "http",
            "listen": "127.0.0.1",
            "port": US_HTTP_PORT,
            "sniffing": {
                "enabled": True,
                "destOverride": ["http", "tls"]
            },
            "settings": {"userLevel": 0},
            "streamSettings": {
                "sockopt": {"tcpKeepAliveInterval": 15}
            }
        })
        all_inbound_tags.extend(["us-socks-in", "us-http-in"])

    routing_rules = [
        {
            "type": "field",
            "inboundTag": all_inbound_tags,
            "port": 53,
            "outboundTag": "dns-out"
        },
        {
            "type": "field",
            "outboundTag": "direct",
            "port": 53,
            "network": "udp,tcp"
        }
    ]

    if us_tag and us_tag in added_tags:
        routing_rules.append({
            "type": "field",
            "inboundTag": ["us-socks-in", "us-http-in"],
            "outboundTag": us_tag
        })

    # Domain-specific routes sorted by length descending so subdomains take precedence over parent domains
    sorted_routes = sorted(custom_routes.items(), key=lambda x: len(x[0]), reverse=True)
    rule_groups = []
    for dom, sid in sorted_routes:
        if not sid:
            continue
        clean_d = dom.strip().lower()
        if not clean_d:
            continue
        tag = "direct" if sid == "direct" else (f"out_{sid}" if f"out_{sid}" in added_tags else "main")
        if rule_groups and rule_groups[-1]["tag"] == tag:
            rule_groups[-1]["domains"].append(f"domain:{clean_d}")
        else:
            rule_groups.append({"tag": tag, "domains": [f"domain:{clean_d}"]})

    for rg in rule_groups:
        routing_rules.append({
            "type": "field",
            "inboundTag": ["socks-in", "http-in"],
            "domain": rg["domains"],
            "outboundTag": rg["tag"]
        })

    routing_rules.append({
        "type": "field",
        "inboundTag": ["socks-in", "http-in"],
        "outboundTag": "main"
    })

    return {
        "log": {"loglevel": "warning"},
        "dns": {
            "hosts": {
                "dns.google": "8.8.8.8",
                "cloudflare-dns.com": "1.1.1.1",
                "one.one.one.one": "1.1.1.1"
            },
            "servers": [
                "https://1.1.1.1/dns-query",
                "https://8.8.8.8/dns-query",
                "https://dns.google/dns-query",
                "1.1.1.1",
                "8.8.8.8",
                "9.9.9.9"
            ],
            "queryStrategy": "UseIPv4"
        },
        "policy": {
            "levels": {
                "0": {
                    "handshake": 4,
                    "connIdle": 300,
                    "uplinkOnly": 2,
                    "downlinkOnly": 5,
                    "bufferSize": 512
                },
                "8": {
                    "handshake": 4,
                    "connIdle": 300,
                    "uplinkOnly": 2,
                    "downlinkOnly": 5,
                    "bufferSize": 512
                }
            }
        },
        "inbounds": inbounds,
        "outbounds": outbounds,
        "routing": {
            "domainStrategy": "AsIs",
            "rules": routing_rules
        }
    }

def capture_stream(stream):
    try:
        for line in iter(stream.readline, b""):
            text = line.decode("utf-8", "ignore").strip()
            if text:
                with log_lock:
                    log_buffer.append(text)
    except Exception:
        pass
    finally:
        try:
            stream.close()
        except Exception:
            pass

def get_west_xray_pids():
    """
    Finds ONLY West Client's own xraycore processes cross-platform (Windows & Linux).
    STRICT RULE: Do NOT kill or touch external VPNs, v2RayTun, or other xraycore instances running for other tools.
    Only target West Client's own xraycore running active_config.json or located in West Client core dir.
    """
    pids = set()

    # 1. Check PID from state.json
    if os.path.exists(STATE_FILE):
        try:
            with open(STATE_FILE, "r", encoding="utf-8") as f:
                st = json.load(f)
                saved_pid = st.get("pid")
                if saved_pid and isinstance(saved_pid, int):
                    pids.add(saved_pid)
        except Exception:
            pass

    # 2. Port owner inspection (find any process holding 55551, 55552, 55553, 55554)
    try:
        for conn in psutil.net_connections(kind='tcp'):
            if conn.laddr and conn.laddr.port in (SOCKS_PORT, HTTP_PORT, US_SOCKS_PORT, US_HTTP_PORT):
                if conn.pid:
                    pids.add(conn.pid)
    except Exception:
        pass

    # 3. Fast name-filtered process inspection via psutil (~0.005s)
    psutil_ok = False
    try:
        for p in psutil.process_iter(['pid', 'name']):
            try:
                name = (p.info.get('name') or '').lower()
                if name in XRAY_PROC_NAMES or name.startswith('xray'):
                    pids.add(p.pid)
            except (psutil.NoSuchProcess, psutil.AccessDenied):
                pass
        psutil_ok = True
    except Exception:
        psutil_ok = False

    # 4. Fallback ONLY if psutil failed or is unavailable
    if not psutil_ok and not pids:
        if os.name == "nt":
            try:
                ps_cmd = [
                    "powershell", "-NoProfile", "-Command",
                    "Get-CimInstance Win32_Process | Where-Object { ($_.Name -like '*xray*') -and ($_.CommandLine -like '*active_config.json*') } | Select-Object -ExpandProperty ProcessId"
                ]
                res = subprocess.run(ps_cmd, capture_output=True, text=True, timeout=5, creationflags=CREATION_FLAGS)
                for line in res.stdout.split():
                    if line.strip().isdigit():
                        pids.add(int(line.strip()))
            except Exception:
                pass
        else:
            # POSIX fallback via /proc and pgrep
            try:
                if os.path.isdir("/proc"):
                    for entry in os.listdir("/proc"):
                        if entry.isdigit():
                            pid = int(entry)
                            cmdline_path = f"/proc/{pid}/cmdline"
                            try:
                                with open(cmdline_path, "rb") as cf:
                                    raw_cmd = cf.read().decode("utf-8", "ignore").replace("\x00", " ").lower()
                                if "active_config.json" in raw_cmd and "xray" in raw_cmd:
                                    pids.add(pid)
                            except Exception:
                                pass
            except Exception:
                pass
            if not pids:
                try:
                    p_res = subprocess.run(["pgrep", "-f", "active_config.json"], capture_output=True, text=True, timeout=3)
                    for line in p_res.stdout.split():
                        if line.strip().isdigit():
                            pids.add(int(line.strip()))
                except Exception:
                    pass

    # Strict safety filter: verify every PID is genuinely a West Client xraycore process
    verified_pids = []
    for pid in list(pids):
        is_safe = False
        try:
            proc = psutil.Process(pid)
            name = proc.name().lower()
            if not (name in XRAY_PROC_NAMES or name.startswith('xray')):
                continue

            exe_path = ""
            try:
                exe_path = os.path.realpath(proc.exe() or "").lower()
            except Exception:
                pass

            cmd = ""
            try:
                cmd = " ".join(proc.cmdline() or []).lower()
            except Exception:
                pass

            if (REAL_CORE_DIR in exe_path) or ("active_config.json" in cmd) or ("west client" in exe_path) or ("west client" in cmd):
                is_safe = True
        except (psutil.NoSuchProcess, psutil.AccessDenied, Exception):
            if os.name == "nt":
                try:
                    ps_verify = [
                        "powershell", "-NoProfile", "-Command",
                        f"(Get-CimInstance Win32_Process | Where-Object {{ $_.ProcessId -eq {pid} }} | Select-Object -ExpandProperty CommandLine)"
                    ]
                    v_res = subprocess.run(ps_verify, capture_output=True, text=True, timeout=3, creationflags=CREATION_FLAGS)
                    v_out = v_res.stdout.lower()
                    if "active_config.json" in v_out or "west client" in v_out:
                        is_safe = True
                except Exception:
                    pass
            else:
                try:
                    cmd_file = f"/proc/{pid}/cmdline"
                    if os.path.exists(cmd_file):
                        with open(cmd_file, "rb") as cf:
                            c_bytes = cf.read().decode("utf-8", "ignore").replace("\x00", " ").lower()
                        if "active_config.json" in c_bytes or REAL_CORE_DIR in c_bytes:
                            is_safe = True
                except Exception:
                    pass
        if is_safe:
            verified_pids.append(pid)

    return verified_pids

def stop_xray():
    global xray_process
    # 1. Terminate tracked xray_process
    if xray_process:
        try:
            xray_process.terminate()
            xray_process.wait(timeout=1.0)
        except Exception:
            try:
                xray_process.kill()
            except Exception:
                pass
        xray_process = None

    # 2. Terminate any orphan West Client xraycore running active_config.json
    orphan_pids = get_west_xray_pids()
    for pid in orphan_pids:
        try:
            p = psutil.Process(pid)
            p.terminate()
            try:
                p.wait(timeout=1.0)
            except (psutil.TimeoutExpired, Exception):
                p.kill()
        except psutil.NoSuchProcess:
            pass
        except Exception:
            if os.name == "nt":
                try:
                    subprocess.run(["taskkill", "/F", "/PID", str(pid)], capture_output=True, creationflags=CREATION_FLAGS)
                except Exception:
                    pass
            else:
                try:
                    os.kill(pid, signal.SIGKILL)
                except Exception:
                    pass

    # 3. Wait for inbound ports to be released and freely bindable
    deadline = time.time() + 2.5
    while time.time() < deadline:
        if can_bind_port(SOCKS_PORT) and can_bind_port(HTTP_PORT) and can_bind_port(US_SOCKS_PORT) and can_bind_port(US_HTTP_PORT):
            break
        time.sleep(0.05)

    save_state()

def start_xray(server_obj, retry_on_bind=True, validate_connectivity=True):
    global xray_process, current_server
    if not server_obj or not server_obj.get("raw"):
        return False, "Не указан raw-конфиг сервера"

    proto = (server_obj.get("proto") or "").lower()
    if proto in ("hy2", "hysteria2"):
        return False, "Протокол Hysteria2 не поддерживается встроенным ядром Xray — выберите VLESS / VMess / Trojan / SS узел"

    outbound = parse_link_to_outbound(server_obj["raw"])
    if not outbound:
        return False, "Не удалось распознать формат ссылки сервера"

    cfg = generate_xray_config(outbound)
    with open(ACTIVE_CONFIG, "w", encoding="utf-8") as f:
        json.dump(cfg, f, ensure_ascii=False, indent=2)

    stop_xray()
    with log_lock:
        log_buffer.clear()

    # Pre-verify ports are released and freely bindable
    deadline = time.time() + 2.0
    while time.time() < deadline:
        if can_bind_port(SOCKS_PORT) and can_bind_port(HTTP_PORT) and can_bind_port(US_SOCKS_PORT) and can_bind_port(US_HTTP_PORT):
            break
        time.sleep(0.05)

    xray_bin = find_xray_binary()
    if not os.path.isfile(xray_bin):
        return False, f"Исполняемый файл Xray не найден ({xray_bin}). Поместите бинарник xray в папку core/ или установите в систему."

    if os.name != "nt":
        try:
            os.chmod(xray_bin, os.stat(xray_bin).st_mode | 0o755)
        except Exception:
            pass

    creation_flags = 0x08000000 if os.name == "nt" else 0
    try:
        xray_process = subprocess.Popen(
            [xray_bin, "run", "--path", ACTIVE_CONFIG, "--asset-dir", CORE_DIR],
            creationflags=creation_flags,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE
        )
        threading.Thread(target=capture_stream, args=(xray_process.stdout,), daemon=True).start()
        threading.Thread(target=capture_stream, args=(xray_process.stderr,), daemon=True).start()

        # Wait up to 3.0 seconds for xray to bind to SOCKS port or exit on error
        for _ in range(30):
            exit_code = xray_process.poll()
            if exit_code is not None:
                with log_lock:
                    err_text = " ".join(list(log_buffer)[-5:])
                if retry_on_bind and ("listen tcp" in err_text or "bind:" in err_text or "Only one usage" in err_text):
                    stop_xray()
                    time.sleep(0.25)
                    return start_xray(server_obj, retry_on_bind=False, validate_connectivity=validate_connectivity)
                xray_process = None
                save_state()
                return False, f"Xray завершился с кодом {exit_code}: {err_text or 'Неизвестная ошибка конфигурации'}"
            if is_port_listening(SOCKS_PORT):
                break
            time.sleep(0.1)

        exit_code = xray_process.poll()
        if exit_code is not None:
            with log_lock:
                err_text = " ".join(list(log_buffer)[-5:])
            if retry_on_bind and ("listen tcp" in err_text or "bind:" in err_text or "Only one usage" in err_text):
                stop_xray()
                time.sleep(0.25)
                return start_xray(server_obj, retry_on_bind=False, validate_connectivity=validate_connectivity)
            xray_process = None
            save_state()
            return False, f"Xray завершился с кодом {exit_code}: {err_text or 'Ошибка запуска'}"

        if validate_connectivity:
            # Active connectivity probe to verify real TLS/data throughput through the newly bound core
            time.sleep(0.15)
            alive = test_socks_proxy_alive(SOCKS_PORT, timeout=3.5)
            if not alive:
                time.sleep(0.2)
                alive = test_socks_proxy_alive(SOCKS_PORT, timeout=3.5)

            if not alive:
                # User choice is authoritative: keep the selected server active even if
                # the probe fails. Report the real status instead of silently rolling back.
                current_server = server_obj
                save_state()
                with log_lock:
                    log_buffer.append(f"[Switch] {server_obj.get('name')} applied, but traffic probe failed")
                return True, f"Активен: {server_obj.get('name')} (трафик не проверен — узел может быть заблокирован)"

        current_server = server_obj
        save_state()
        return True, "OK"
    except Exception as e:
        xray_process = None
        save_state()
        return False, str(e)

def test_socks_proxy_alive(port=SOCKS_PORT, timeout=4.0):
    try:
        s = socket.create_connection(("127.0.0.1", port), timeout=timeout)
        s.sendall(b"\x05\x01\x00")
        r1 = s.recv(2)
        if r1 != b"\x05\x00":
            s.close()
            return False

        target_host = "cloudflare.com"
        target_port = 443
        domain_bytes = target_host.encode("ascii")
        req = b"\x05\x01\x00\x03" + bytes([len(domain_bytes)]) + domain_bytes + target_port.to_bytes(2, "big")
        s.sendall(req)

        # Accurately read entire SOCKS5 reply frame (RFC 1928)
        reply_head = b""
        while len(reply_head) < 4:
            chunk = s.recv(4 - len(reply_head))
            if not chunk:
                s.close()
                return False
            reply_head += chunk

        if reply_head[1] != 0:
            s.close()
            return False

        atyp = reply_head[3]
        if atyp == 1:
            bytes_to_read = 6  # IPv4 (4) + port (2)
        elif atyp == 3:
            l_byte = s.recv(1)
            if not l_byte:
                s.close()
                return False
            bytes_to_read = l_byte[0] + 2  # Domain + port
        elif atyp == 4:
            bytes_to_read = 18  # IPv6 (16) + port (2)
        else:
            s.close()
            return False

        rem = b""
        while len(rem) < bytes_to_read:
            chunk = s.recv(bytes_to_read - len(rem))
            if not chunk:
                break
            rem += chunk

        # Socket buffer is clean; start TLS probe
        ctx = ssl.create_default_context()
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
        ss = ctx.wrap_socket(s, server_hostname=target_host)
        ss.settimeout(timeout)
        ss.sendall(b"HEAD /cdn-cgi/trace HTTP/1.1\r\nHost: cloudflare.com\r\nConnection: close\r\n\r\n")
        data = ss.recv(64)
        ss.close()
        return len(data) > 0 and b"HTTP/" in data
    except Exception:
        return False

def watchdog_loop():
    global consecutive_probe_failures
    last_probe_time = 0
    while True:
        try:
            time.sleep(3.0)
            if watchdog_paused:
                continue
            if not current_server:
                continue

            # Check 1: Process liveness — restart THE SAME server if xray died
            is_dead = (xray_process is None) or (xray_process.poll() is not None) or not is_port_listening(SOCKS_PORT)
            if is_dead:
                with log_lock:
                    log_buffer.append(f"[Watchdog] Xraycore stopped or port {SOCKS_PORT} down. Restarting the same server...")
                start_xray(current_server, validate_connectivity=False)
                continue

            # Check 2: Exit-country probe (every 15s) — status only, never switches servers
            now = time.time()
            if now - last_probe_time >= 15:
                last_probe_time = now
                info = probe_exit_country(SOCKS_PORT, timeout=3.5)
                if info["ok"]:
                    consecutive_probe_failures = 0
                    update_exit_country(info.get("loc"))
                else:
                    time.sleep(1.0)
                    info2 = probe_exit_country(SOCKS_PORT, timeout=3.5)
                    if info2["ok"]:
                        consecutive_probe_failures = 0
                        update_exit_country(info2.get("loc"))
                    else:
                        consecutive_probe_failures += 1
                        with log_lock:
                            log_buffer.append(f"[Watchdog] Connectivity probe failed ({consecutive_probe_failures}) — server NOT switched (manual mode)")
        except Exception:
            time.sleep(2.0)

def tcp_ping(host, port, timeout=2.0):
    if not host or not port:
        return None
    t0 = time.time()
    try:
        s = socket.create_connection((host, int(port)), timeout=timeout)
        s.close()
        return round((time.time() - t0) * 1000)
    except Exception:
        return None

COUNTRY_WORDS_PY = {
    "united kingdom": "GB", "united states": "US", "usa": "US", "england": "GB",
    "london": "GB", "germany": "DE", "deutschland": "DE", "frankfurt": "DE",
    "berlin": "DE", "netherlands": "NL", "amsterdam": "NL", "holland": "NL",
    "finland": "FI", "helsinki": "FI", "sweden": "SE", "stockholm": "SE",
    "poland": "PL", "warsaw": "PL", "latvia": "LV", "riga": "LV",
    "france": "FR", "paris": "FR", "italy": "IT", "milan": "IT", "rome": "IT",
    "czech": "CZ", "praha": "CZ", "austria": "AT", "vienna": "AT",
    "spain": "ES", "madrid": "ES", "turkey": "TR", "istanbul": "TR",
    "japan": "JP", "tokyo": "JP", "singapore": "SG", "canada": "CA",
    "toronto": "CA", "russia": "RU", "moscow": "RU", "moldova": "MD",
    "romania": "RO", "bucharest": "RO", "kazakhstan": "KZ", "almaty": "KZ",
    "hong kong": "HK", "switzerland": "CH", "zurich": "CH", "belgium": "BE",
    "brussels": "BE", "denmark": "DK", "copenhagen": "DK", "norway": "NO",
    "oslo": "NO", "israel": "IL", "dubai": "AE", "ukraine": "UA", "budapest": "HU"
}

COUNTRY_NAMES_PY = {
    "US": "United States", "GB": "United Kingdom", "SE": "Sweden", "DE": "Germany",
    "NL": "Netherlands", "FI": "Finland", "PL": "Poland", "LV": "Latvia", "FR": "France",
    "IT": "Italy", "CZ": "Czechia", "AT": "Austria", "ES": "Spain", "TR": "Turkey",
    "JP": "Japan", "SG": "Singapore", "CA": "Canada", "RU": "Russia", "MD": "Moldova",
    "RO": "Romania", "KZ": "Kazakhstan", "AU": "Australia", "HK": "Hong Kong",
    "CH": "Switzerland", "BE": "Belgium", "DK": "Denmark", "NO": "Norway", "IL": "Israel",
    "AE": "UAE", "UA": "Ukraine", "HU": "Hungary", "BG": "Bulgaria", "BR": "Brazil", "IN": "India"
}

_FLAG_RE = re.compile("[\U0001F1E6-\U0001F1FF]{2}")

def iso_from_flag(flag):
    if not flag:
        return None
    chars = [c for c in flag if 0x1F1E6 <= ord(c) <= 0x1F1FF]
    if len(chars) >= 2:
        return "".join(chr(ord("A") + ord(c) - 0x1F1E6) for c in chars[:2])
    return None

def country_of(server):
    if not server:
        return None, "Неизвестно"
    code = iso_from_flag(server.get("flag"))
    if not code:
        m = _FLAG_RE.search(server.get("name") or "")
        if m:
            code = iso_from_flag(m.group(0))
    if not code:
        text = ((server.get("name") or "") + " " + (server.get("host") or "")).lower()
        for word, iso in COUNTRY_WORDS_PY.items():
            if word in text:
                code = iso
                break
    if not code:
        return None, "Другое"
    return code, COUNTRY_NAMES_PY.get(code, code)

def detect_foreign_tun():
    """Detect a third-party VPN TUN adapter that hijacks all OS traffic.
    West Client only needs browser-level PAC; a TUN from v2RayTun/Happ/Sing-box breaks it."""
    if os.name != "nt":
        return None
    try:
        res = subprocess.run(
            ["powershell", "-NoProfile", "-Command",
             "Get-NetAdapter | Where-Object { $_.Status -eq 'Up' -and "
             "($_.InterfaceDescription -match 'TAP|TUN|Wintun|sing-tun|WireGuard') } | "
             "Select-Object -ExpandProperty Name"],
            capture_output=True, text=True, timeout=4, creationflags=CREATION_FLAGS
        )
        for line in (res.stdout or "").splitlines():
            name = line.strip()
            if name:
                return name
    except Exception:
        pass
    return None

def probe_via_socks(port, host, path, timeout=4.0, read_bytes=1024, extra_headers=""):
    result = {"ok": False, "status": "", "body": "", "latencyMs": None}
    sock = None
    try:
        t0 = time.time()
        sock = socket.create_connection(("127.0.0.1", port), timeout=timeout)
        sock.sendall(b"\x05\x01\x00")
        if sock.recv(2) != b"\x05\x00":
            return result
        domain_bytes = host.encode("ascii")
        sock.sendall(b"\x05\x01\x00\x03" + bytes([len(domain_bytes)]) + domain_bytes + (443).to_bytes(2, "big"))
        reply_head = b""
        while len(reply_head) < 4:
            chunk = sock.recv(4 - len(reply_head))
            if not chunk:
                return result
            reply_head += chunk
        if reply_head[1] != 0:
            return result
        atyp = reply_head[3]
        if atyp == 1:
            remaining = 6
        elif atyp == 3:
            l_byte = sock.recv(1)
            if not l_byte:
                return result
            remaining = l_byte[0] + 2
        elif atyp == 4:
            remaining = 18
        else:
            return result
        while remaining > 0:
            chunk = sock.recv(remaining)
            if not chunk:
                break
            remaining -= len(chunk)
        if ssl is None:
            return result
        ctx = ssl.create_default_context()
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
        ss = ctx.wrap_socket(sock, server_hostname=host)
        sock = None
        ss.settimeout(timeout)
        request = f"GET {path} HTTP/1.1\r\nHost: {host}\r\n{extra_headers}Connection: close\r\n\r\n"
        ss.sendall(request.encode("ascii"))
        data = b""
        while len(data) < read_bytes:
            chunk = ss.recv(min(2048, read_bytes - len(data)))
            if not chunk:
                break
            data += chunk
        try:
            ss.close()
        except Exception:
            pass
        result["latencyMs"] = round((time.time() - t0) * 1000)
        text = data.decode("utf-8", "ignore")
        result["ok"] = text.startswith("HTTP/")
        result["status"] = text.split("\r\n", 1)[0] if text else ""
        result["body"] = text[:4000]
        return result
    except Exception:
        return result
    finally:
        if sock:
            try:
                sock.close()
            except Exception:
                pass

def probe_exit_country(port, timeout=4.0):
    r = probe_via_socks(port, "cloudflare.com", "/cdn-cgi/trace", timeout=timeout, read_bytes=1024)
    loc = None
    if r["ok"]:
        m = re.search(r"loc=([A-Za-z]{2})", r["body"])
        if m:
            loc = m.group(1).upper()
    return {"ok": r["ok"], "loc": loc, "latencyMs": r["latencyMs"]}

GEMINI_BLOCK_MARKERS = ("isn't available in your country", "not available in your country", "gemini.google.com/unavailable", "/unavailable?")

def probe_gemini(port, timeout=6.0):
    r = probe_via_socks(port, "gemini.google.com", "/", timeout=timeout, read_bytes=8192,
                        extra_headers="User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36\r\nAccept: */*\r\n")
    low = (r["status"] + " " + r["body"][:2000]).lower()
    blocked = r["ok"] and any(marker in low for marker in GEMINI_BLOCK_MARKERS)
    return {"ok": r["ok"] and not blocked, "httpOk": r["ok"], "blocked": blocked, "latencyMs": r["latencyMs"]}

def update_exit_country(loc):
    global last_exit_country
    last_exit_country = loc
    if loc and locked_country and loc != locked_country:
        with log_lock:
            log_buffer.append(f"[Watchdog] Exit country mismatch: locked {locked_country}, actual {loc}")

def load_country_check_cache():
    global country_check_state
    if os.path.exists(COUNTRY_CHECK_FILE):
        try:
            with open(COUNTRY_CHECK_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, dict) and isinstance(data.get("results"), list):
                data["state"] = "done"
                data.setdefault("progress", {"done": 0, "total": 0})
                country_check_state = data
        except Exception:
            pass

def _finish_country_check(results):
    global country_check_state
    results.sort(key=lambda e: (not e["full"], e["latencyMs"] if e["latencyMs"] is not None else 10 ** 9, e["name"]))
    with country_check_lock:
        progress = country_check_state.get("progress", {"done": 0, "total": 0})
        snapshot = {"state": "done", "progress": progress, "results": results, "finishedAt": int(time.time())}
        country_check_state = snapshot
    try:
        with open(COUNTRY_CHECK_FILE, "w", encoding="utf-8") as f:
            json.dump(snapshot, f, ensure_ascii=False, indent=2)
    except Exception:
        pass

def _cleanup_stale_probe_dirs():
    try:
        tmp = tempfile.gettempdir()
        for name in os.listdir(tmp):
            if name.startswith("westprobe_"):
                shutil.rmtree(os.path.join(tmp, name), ignore_errors=True)
    except Exception:
        pass

def run_country_check():
    global country_check_state
    with country_check_lock:
        if country_check_state.get("state") == "running":
            return
    _cleanup_stale_probe_dirs()
    try:
        _run_country_check_inner()
    except Exception as e:
        with country_check_lock:
            country_check_state = {"state": "error", "progress": {"done": 0, "total": 0}, "results": [], "finishedAt": int(time.time()), "error": str(e)}

def _run_country_check_inner():
    global country_check_state
    with server_pool_lock:
        pool = list(server_pool)
    if not pool:
        load_server_pool()
        with server_pool_lock:
            pool = list(server_pool)
    pool = [s for s in pool if s.get("raw") and (s.get("proto") or "").lower() not in ("hy2", "hysteria2")]

    by_country = {}
    for s in pool:
        iso, cname = country_of(s)
        if not iso:
            continue
        by_country.setdefault(iso, {"name": cname, "items": []})["items"].append(s)

    results_map = {iso: {"code": iso, "name": grp["name"], "full": False, "bestServerId": None, "bestServerName": None, "latencyMs": None, "exitCountry": None, "geminiOk": False, "nodesChecked": 0, "reason": None} for iso, grp in by_country.items()}

    if not by_country:
        _finish_country_check([])
        return

    with country_check_lock:
        country_check_state = {"state": "running", "progress": {"done": 0, "total": 0}, "results": [], "finishedAt": None}

    ping_res = {}
    with ThreadPoolExecutor(max_workers=30) as ex:
        futs = {ex.submit(tcp_ping, s.get("host"), s.get("port", 443), 1.5): s.get("id") for s in pool}
        for fut, sid in futs.items():
            try:
                ping_res[sid] = fut.result()
            except Exception:
                ping_res[sid] = None

    def node_score(s):
        lat = ping_res.get(s.get("id"))
        if lat is None:
            return 10 ** 9
        sni = (s.get("sni") or "").lower()
        penalty = 0
        if "cendora.ru" in sni or "videofriend" in sni or "anicdn.fun" in sni:
            penalty += 5000
        if any(x in sni for x in ("ibm.com", "farmerly.cc", "cloudflare", "fastly")):
            penalty -= 200
        return lat + penalty

    probe_nodes = []
    port_cursor = PROBE_PORT_BASE
    for iso in sorted(by_country.keys()):
        items = sorted(by_country[iso]["items"], key=node_score)
        picked = [s for s in items if ping_res.get(s.get("id")) is not None][:3]
        for s in picked:
            while port_cursor < PROBE_PORT_BASE + 250 and not can_bind_port(port_cursor):
                port_cursor += 1
            if port_cursor >= PROBE_PORT_BASE + 250:
                break
            probe_nodes.append({"port": port_cursor, "iso": iso, "countryName": by_country[iso]["name"], "server": s})
            port_cursor += 1

    inbounds, outbounds, rules = [], [], []
    valid_nodes = []
    for n in probe_nodes:
        srv = n["server"]
        # Skip protocols the bundled core cannot start (e.g. ss-2022 with broken keys):
        # one bad node must never break the whole probe config.
        if (srv.get("proto") or "").lower() in ("ss", "shadowsocks"):
            continue
        ob = parse_link_to_outbound(srv.get("raw"))
        if not ob:
            continue
        tag = f"probe_{n['port']}"
        ob["tag"] = tag
        ob["mux"] = {"enabled": False, "concurrency": -1}
        outbounds.append(ob)
        inbounds.append({
            "tag": tag + "_in",
            "protocol": "socks",
            "listen": "127.0.0.1",
            "port": n["port"],
            "sniffing": {"enabled": True, "destOverride": ["http", "tls"]},
            "settings": {"udp": False, "auth": "noauth", "userLevel": 0}
        })
        rules.append({"type": "field", "inboundTag": [tag + "_in"], "outboundTag": tag})
        valid_nodes.append(n)

    if not valid_nodes:
        for entry in results_map.values():
            entry["reason"] = "Нет узлов с TCP-доступом"
        _finish_country_check(list(results_map.values()))
        return

    probe_cfg = {
        "log": {"loglevel": "none"},
        "dns": {
            "hosts": {"dns.google": "8.8.8.8", "cloudflare-dns.com": "1.1.1.1", "one.one.one.one": "1.1.1.1"},
            "servers": ["https://1.1.1.1/dns-query", "https://8.8.8.8/dns-query", "1.1.1.1", "8.8.8.8"],
            "queryStrategy": "UseIPv4"
        },
        "inbounds": inbounds,
        "outbounds": outbounds,
        "routing": {"domainStrategy": "AsIs", "rules": rules}
    }

    with country_check_lock:
        country_check_state["progress"] = {"done": 0, "total": len(valid_nodes)}

    probe_dir = tempfile.mkdtemp(prefix="westprobe_")
    proc = None
    try:
        probe_exe = os.path.join(probe_dir, os.path.basename(XRAY_EXE))
        shutil.copy2(XRAY_EXE, probe_exe)
        if os.name != "nt":
            try:
                os.chmod(probe_exe, os.stat(probe_exe).st_mode | 0o755)
            except Exception:
                pass
        cfg_path = os.path.join(probe_dir, "probe_config.json")
        with open(cfg_path, "w", encoding="utf-8") as f:
            json.dump(probe_cfg, f, ensure_ascii=False)
        proc = subprocess.Popen(
            [probe_exe, "run", "--path", cfg_path, "--asset-dir", CORE_DIR],
            creationflags=CREATION_FLAGS,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE
        )
        err_lines = deque(maxlen=20)
        def _drain_err(stream):
            try:
                for line in iter(stream.readline, b""):
                    t = line.decode("utf-8", "ignore").strip()
                    if t:
                        err_lines.append(t)
            except Exception:
                pass
        threading.Thread(target=_drain_err, args=(proc.stderr,), daemon=True).start()

        first_port = valid_nodes[0]["port"]
        booted = False
        deadline = time.time() + 6.0
        while time.time() < deadline:
            if proc.poll() is not None:
                break
            if is_port_listening(first_port):
                booted = True
                break
            time.sleep(0.15)
        if not booted:
            err_text = " ".join(list(err_lines)[-3:])
            # Isolate the offending outbound: drop nodes until the core starts.
            # One malformed subscription entry must not void the whole check.
            dropped = 0
            while valid_nodes and dropped < 8:
                valid_nodes.pop()
                dropped += 1
                if not valid_nodes:
                    break
                inbounds, outbounds, rules = [], [], []
                for n in valid_nodes:
                    ob = parse_link_to_outbound(n["server"].get("raw"))
                    if not ob:
                        continue
                    tag = f"probe_{n['port']}"
                    ob["tag"] = tag
                    ob["mux"] = {"enabled": False, "concurrency": -1}
                    outbounds.append(ob)
                    inbounds.append({"tag": tag + "_in", "protocol": "socks", "listen": "127.0.0.1", "port": n["port"],
                                     "sniffing": {"enabled": True, "destOverride": ["http", "tls"]},
                                     "settings": {"udp": False, "auth": "noauth", "userLevel": 0}})
                    rules.append({"type": "field", "inboundTag": [tag + "_in"], "outboundTag": tag})
                probe_cfg["inbounds"] = inbounds
                probe_cfg["outbounds"] = outbounds
                probe_cfg["routing"]["rules"] = rules
                with open(cfg_path, "w", encoding="utf-8") as f:
                    json.dump(probe_cfg, f, ensure_ascii=False)
                try:
                    proc.terminate(); proc.wait(timeout=2)
                except Exception:
                    pass
                err_lines.clear()
                proc = subprocess.Popen([probe_exe, "run", "--path", cfg_path, "--asset-dir", CORE_DIR],
                    creationflags=CREATION_FLAGS, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
                threading.Thread(target=_drain_err, args=(proc.stderr,), daemon=True).start()
                deadline = time.time() + 6.0
                while time.time() < deadline:
                    if proc.poll() is not None:
                        break
                    if is_port_listening(valid_nodes[0]["port"]):
                        booted = True
                        break
                    time.sleep(0.15)
                if booted:
                    err_text = " ".join(list(err_lines)[-3:])
                    break
            if not booted:
                for entry in results_map.values():
                    entry["reason"] = "Тестовое ядро не запустилось: " + (err_text or "неизвестная ошибка")
                _finish_country_check(list(results_map.values()))
                return
        time.sleep(0.4)

        def probe_node(n):
            out = {"iso": n["iso"], "id": n["server"].get("id"), "name": n["server"].get("name"), "traffic": False, "gemini": False, "blocked": False, "loc": None, "latency": None}
            cf = probe_exit_country(n["port"], timeout=5.0)
            out["traffic"] = cf["ok"]
            out["loc"] = cf.get("loc")
            out["latency"] = cf.get("latencyMs")
            if cf["ok"]:
                g = probe_gemini(n["port"], timeout=7.0)
                out["gemini"] = g["ok"]
                out["blocked"] = g.get("blocked", False)
            with country_check_lock:
                if country_check_state.get("state") == "running":
                    country_check_state["progress"]["done"] += 1
            return out

        node_results = []
        with ThreadPoolExecutor(max_workers=16) as ex:
            futs = [ex.submit(probe_node, n) for n in valid_nodes]
            for fut in futs:
                try:
                    node_results.append(fut.result())
                except Exception:
                    pass

        for r in node_results:
            entry = results_map.get(r["iso"])
            if not entry:
                continue
            entry["nodesChecked"] += 1
            loc_ok = (not r["loc"]) or (r["loc"] == r["iso"])
            if r["traffic"] and r["gemini"] and loc_ok:
                if not entry["full"] or (r["latency"] is not None and (entry["latencyMs"] is None or r["latency"] < entry["latencyMs"])):
                    entry["full"] = True
                    entry["bestServerId"] = r["id"]
                    entry["bestServerName"] = r["name"]
                    entry["latencyMs"] = r["latency"]
                    entry["exitCountry"] = r["loc"] or r["iso"]
                    entry["geminiOk"] = True
                    entry["reason"] = None

        for iso, entry in results_map.items():
            if entry["full"]:
                continue
            checked = [r for r in node_results if r["iso"] == iso]
            if not checked:
                entry["reason"] = "Нет узлов с TCP-доступом"
            elif any(r["blocked"] for r in checked):
                entry["reason"] = "Gemini заблокирован в этом регионе"
            elif any(r["traffic"] for r in checked):
                mism = next((r["loc"] for r in checked if r["traffic"] and r["loc"] and r["loc"] != iso), None)
                entry["reason"] = f"Страна выхода не совпадает (фактически {mism})" if mism else "Трафик проходит, но Gemini не открывается"
            else:
                entry["reason"] = "Узлы не пропускают реальный трафик"

        _finish_country_check(list(results_map.values()))
    finally:
        if proc:
            try:
                proc.terminate()
                proc.wait(timeout=3)
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass
        shutil.rmtree(probe_dir, ignore_errors=True)

class CoreHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        return

    def send_cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_cors()
        self.end_headers()

    def send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_cors()
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        global current_server, xray_process
        parsed_url = urllib.parse.urlparse(self.path)
        path = parsed_url.path

        if path == "/status":
            is_running = (xray_process is not None and xray_process.poll() is None) or is_port_listening(SOCKS_PORT)
            with country_check_lock:
                full_count = len([r for r in (country_check_state.get("results") or []) if r.get("full")])
                check_state = country_check_state.get("state")
                check_finished = country_check_state.get("finishedAt")
            resp = {
                "online": True,
                "xrayRunning": is_running,
                "activeServer": current_server,
                "socksPort": SOCKS_PORT,
                "httpPort": HTTP_PORT,
                "usSocksPort": US_SOCKS_PORT,
                "usHttpPort": US_HTTP_PORT,
                "usTunnelActive": is_port_listening(US_SOCKS_PORT),
                "domainRoutesCount": len(domain_routes),
                "watchdogActive": True,
                "failoverEvent": last_failover_event,
                "lockedCountry": locked_country,
                "exitCountry": last_exit_country,
                "countryCheck": {"state": check_state, "finishedAt": check_finished, "fullCount": full_count}
            }
            self.send_json(200, resp)

        elif path == "/domain_routes":
            with domain_routes_lock:
                self.send_json(200, {"success": True, "domainRoutes": domain_routes})

        elif path == "/check_countries":
            with country_check_lock:
                snapshot = {
                    "state": country_check_state.get("state"),
                    "progress": country_check_state.get("progress"),
                    "results": country_check_state.get("results"),
                    "finishedAt": country_check_state.get("finishedAt"),
                    "error": country_check_state.get("error")
                }
            self.send_json(200, {"success": True, **snapshot})

        elif path == "/probe_active":
            if not is_port_listening(SOCKS_PORT):
                self.send_json(200, {"success": True, "active": False})
                return
            info = probe_exit_country(SOCKS_PORT, timeout=4.0)
            if info["ok"]:
                gem = probe_gemini(SOCKS_PORT, timeout=6.0)
            else:
                gem = {"ok": False, "blocked": False, "latencyMs": None}
            self.send_json(200, {
                "success": True,
                "active": info["ok"],
                "exitCountry": info.get("loc"),
                "latencyMs": info.get("latencyMs"),
                "geminiOk": gem.get("ok", False),
                "geminiBlocked": gem.get("blocked", False),
                "lockedCountry": locked_country
            })

        elif path in ("/pac", "/pac.js", "/proxy.pac"):
            pac_str = get_default_pac_script()
            body = pac_str.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/x-ns-proxy-autoconfig; charset=utf-8")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        elif path == "/diagnose":
            is_running = (xray_process is not None and xray_process.poll() is None) or is_port_listening(SOCKS_PORT)

            srv_ping = None
            srv_reachable = False
            h = current_server.get("host") if current_server else None
            p = current_server.get("port") if current_server else None
            if current_server and not h and current_server.get("raw"):
                try:
                    u = urllib.parse.urlparse(current_server["raw"])
                    h = u.hostname
                    p = u.port or 443
                except Exception:
                    pass

            if h and p:
                srv_ping = tcp_ping(h, p, timeout=2.5)
                srv_reachable = srv_ping is not None

            doh_ok = False
            try:
                s = socket.create_connection(("1.1.1.1", 443), timeout=1.5)
                s.close()
                doh_ok = True
            except Exception:
                pass

            us_alive = False
            if is_port_listening(US_SOCKS_PORT):
                us_alive = test_socks_proxy_alive(US_SOCKS_PORT, timeout=3.5)

            with log_lock:
                recent_logs = list(log_buffer)[-30:]

            recs = []
            has_mitm_error = any("REALITY: received real certificate" in line for line in recent_logs)
            proto = (current_server.get("proto") or "").lower() if current_server else ""

            if not is_running:
                recs.append("Встроенное ядро Xray не запущено. Выберите узел связи в списке для запуска.")
            if current_server and not srv_reachable:
                recs.append(f"Сервер {current_server.get('name', '')} ({h}:{p}) недоступен по TCP. Нажмите «⚡ Мин. пинг» для выбора доступного сервера.")
            if has_mitm_error:
                recs.append(f"Ошибка проверки ключей Reality у текущего сервера (REALITY: received real certificate). Ключи узла устарели или перехвачены ТСПУ. Нажмите «⚡ Мин. пинг» для автоматического переключения на узел с действующими ключами (UK, Finland, DE).")
            if proto in ("hysteria2", "hy2"):
                recs.append("Протокол Hysteria2 использует UDP, который может фильтроваться или замедляться провайдером. При задержках переключитесь на VLESS Reality.")
            if not doh_ok:
                recs.append("Порт 443 к Cloudflare DoH (1.1.1.1) недоступен. Проверьте интернет-соединение.")
            if not us_alive and is_port_listening(US_SOCKS_PORT):
                recs.append("US-туннель Gemini не проходит проверку: узлы США недоступны при активном системном TUN (v2RayTun). Выключите режим TUN у v2RayTun или выберите другой US-узел.")
            if locked_country and last_exit_country and last_exit_country != locked_country:
                recs.append(f"Фактическая страна выхода — {last_exit_country}, хотя выбрана {locked_country}. Узел сменил локацию или трафик перехватывает системный TUN стороннего VPN (v2RayTun/Happ). Переподключитесь или выберите другой узел страны {locked_country}.")
            tun_name = detect_foreign_tun()
            if tun_name:
                recs.append(f"Обнаружен системный TUN-адаптер '{tun_name}' (сторонний VPN). Он перехватывает трафик всей ОС и может ломать туннель расширения. Для работы только в браузере выключите TUN/системный прокси у {tun_name} — расширению он не нужен.")
            if not recs:
                recs.append("Все узлы связи работают штатно. Пинг минимальный, соединение стабильно.")

            resp = {
                "westService": {"online": True, "port": SERVICE_PORT},
                "xrayCore": {
                    "running": is_running,
                    "pid": xray_process.pid if (xray_process and xray_process.poll() is None) else None,
                    "socksPort": SOCKS_PORT,
                    "httpPort": HTTP_PORT,
                    "logs": recent_logs
                },
                "activeServer": {
                    "server": current_server,
                    "reachable": srv_reachable,
                    "ping": srv_ping
                },
                "network": {
                    "dohReachable": doh_ok
                },
                "usTunnelAlive": us_alive,
                "recommendations": recs
            }
            self.send_json(200, resp)

        else:
            self.send_response(404)
            self.end_headers()

    def do_POST(self):
        global current_server, server_pool, locked_country
        parsed_url = urllib.parse.urlparse(self.path)
        path = parsed_url.path

        try:
            content_length = int(self.headers.get("Content-Length", 0))
        except (ValueError, TypeError):
            content_length = 0

        body = self.rfile.read(content_length) if content_length > 0 else b"{}"

        try:
            data = json.loads(body.decode("utf-8")) if body else {}
        except Exception:
            data = {}

        if path == "/select_server":
            global watchdog_paused
            watchdog_paused = True
            try:
                server = data.get("server")
                success, msg = start_xray(server)
                if success:
                    locked_country = country_of(server)[0]
                    info = probe_exit_country(SOCKS_PORT, timeout=4.0)
                    update_exit_country(info.get("loc"))
                    save_state()
                resp = {"success": success, "message": msg, "activeServer": current_server, "lockedCountry": locked_country, "exitCountry": last_exit_country}
                self.send_json(200 if success else 400, resp)
            finally:
                watchdog_paused = False

        elif path == "/sync_servers":
            srvs = data.get("servers", [])
            if srvs and isinstance(srvs, list):
                with server_pool_lock:
                    server_pool = srvs
                try:
                    with open(SERVERS_CACHE_FILE, "w", encoding="utf-8") as f:
                        json.dump(srvs, f, ensure_ascii=False, indent=2)
                except Exception:
                    pass
                self.send_json(200, {"success": True, "count": len(srvs)})
            else:
                self.send_json(400, {"success": False, "error": "Invalid servers list"})

        elif path == "/set_pac":
            pac_str = data.get("pac") or data.get("pacScript") or ""
            if pac_str:
                global latest_pac_content
                latest_pac_content = str(pac_str)
                self.send_json(200, {"success": True})
            else:
                self.send_json(400, {"success": False, "error": "Empty pac"})

        elif path == "/set_domain_routes":
            routes = data.get("domainRoutes", {})
            if isinstance(routes, dict):
                routes = {str(k): v for k, v in routes.items() if k and isinstance(v, str)}
                with domain_routes_lock:
                    global domain_routes
                    domain_routes = routes
                try:
                    with open(DOMAIN_ROUTES_FILE, "w", encoding="utf-8") as f:
                        json.dump(routes, f, ensure_ascii=False, indent=2)
                except Exception:
                    pass
                if current_server:
                    ok, msg = start_xray(current_server)
                    self.send_json(200 if ok else 500, {"success": ok, "message": msg, "count": len(routes)})
                else:
                    self.send_json(200, {"success": True, "count": len(routes)})
            else:
                self.send_json(400, {"success": False, "error": "Invalid domainRoutes"})

        elif path == "/check_countries":
            srvs = data.get("servers")
            if srvs and isinstance(srvs, list):
                with server_pool_lock:
                    server_pool = srvs
                try:
                    with open(SERVERS_CACHE_FILE, "w", encoding="utf-8") as f:
                        json.dump(srvs, f, ensure_ascii=False, indent=2)
                except Exception:
                    pass
            with country_check_lock:
                busy = country_check_state.get("state") == "running"
            if not busy:
                threading.Thread(target=run_country_check, daemon=True).start()
            self.send_json(200, {"success": True, "started": not busy})

        elif path == "/ping_server":
            host = data.get("host")
            port = data.get("port")
            if not host and data.get("raw"):
                try:
                    u = urllib.parse.urlparse(data["raw"])
                    host = u.hostname
                    port = u.port or 443
                except Exception:
                    pass

            latency = tcp_ping(host, port, timeout=2.5)
            if latency is not None:
                self.send_json(200, {"success": True, "latency": latency})
            else:
                self.send_json(200, {"success": False, "error": "Timeout / Host unreachable"})

        elif path == "/ping_servers":
            servers = data.get("servers", [])
            results = {}

            def check_srv(s):
                sid = s.get("id")
                h = s.get("host")
                p = s.get("port", 443)
                lat = tcp_ping(h, p, timeout=2.0)
                return sid, lat, s

            with ThreadPoolExecutor(max_workers=25) as executor:
                futures = [executor.submit(check_srv, s) for s in servers if s.get("id")]
                raw_results = []
                for f in futures:
                    try:
                        sid, lat, s = f.result()
                        results[sid] = lat
                        if lat is not None:
                            raw_results.append((sid, lat, s))
                    except Exception:
                        pass

            # Smart min ping ranking:
            # Nodes with known broken SNI like 'cendora.ru' (Reality MITM error) are penalized,
            # prioritizing verified working nodes (ibm.com, anicdn, farmerly, etc.)
            def score_node(item):
                sid, lat, s = item
                sni = (s.get("sni") or "").lower()
                proto = (s.get("proto") or "").lower()
                name = (s.get("name") or "").lower()
                penalty = 0
                if "cendora.ru" in sni:
                    penalty += 5000  # Deprioritize known broken Reality keys
                if "videofriend" in sni:
                    penalty += 5000  # Deprioritize dead grpc-tunnel
                if "anicdn.fun" in sni:
                    penalty += 5000  # Deprioritize failing Finland TCP
                if proto in ("hy2", "hysteria2"):
                    penalty += 1000  # Deprioritize UDP due to TSPU packet drop
                # If latency is unrealistically low (< 10ms) for an international endpoint,
                # it is a local middlebox/CDN edge ACK rather than a genuine overseas tunnel:
                if lat < 10 and not ("russia" in name or "🇷🇺" in name or ".ru" in sni):
                    penalty += 400
                # Prioritize verified reliable domains (ibm.com, fastly, farmerly, etc.)
                if any(x in sni for x in ("ibm.com", "farmerly.cc", "cloudflare", "fastly", "yandex-api.store")):
                    penalty -= 200
                return lat + penalty

            raw_results.sort(key=score_node)
            selectable = [item for item in raw_results if (item[2].get("proto") or "").lower() not in ("hy2", "hysteria2")]
            min_id = selectable[0][0] if selectable else None
            min_lat = results.get(min_id) if min_id else None

            self.send_json(200, {
                "success": True,
                "results": results,
                "minPingId": min_id,
                "minLatency": min_lat
            })

        elif path == "/fetch_sub":
            url = data.get("url", "").strip()
            if not url:
                self.send_json(400, {"success": False, "error": "URL не указан"})
                return

            req = urllib.request.Request(url, headers={
                "User-Agent": "v2rayNG/1.8.5",
                "Accept": "*/*"
            })
            # Context for cases where subscription endpoint has custom/expired SSL cert
            ssl_ctx = None
            if ssl is not None:
                try:
                    ssl_ctx = ssl.create_default_context()
                    ssl_ctx.check_hostname = False
                    ssl_ctx.verify_mode = ssl.CERT_NONE
                except Exception:
                    ssl_ctx = None

            try:
                open_kwargs = {"timeout": 10}
                if ssl_ctx is not None:
                    open_kwargs["context"] = ssl_ctx
                # Direct connection: ignore system proxy env (v2RayTun/Happ TUN or PAC) so subscription
                # fetching never depends on third-party VPN clients.
                direct_opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
                with direct_opener.open(req, **open_kwargs) as res:
                    raw_text = res.read().decode("utf-8", "ignore")
                    headers_dict = dict(res.headers.items())
                    self.send_json(200, {
                        "success": True,
                        "data": raw_text,
                        "headers": headers_dict
                    })
            except Exception as e:
                self.send_json(200, {"success": False, "error": str(e)})

        elif path == "/shutdown":
            self.send_json(200, {"success": True, "message": "West Service shutting down"})
            def do_shutdown():
                time.sleep(0.2)
                stop_xray()
                try:
                    if os.path.exists(PID_FILE):
                        os.remove(PID_FILE)
                except Exception:
                    pass
                os._exit(0)
            threading.Thread(target=do_shutdown, daemon=True).start()

        else:
            self.send_response(404)
            self.end_headers()

def sig_handler(signum, frame):
    stop_xray()
    try:
        if os.path.exists(PID_FILE):
            os.remove(PID_FILE)
    except Exception:
        pass
    sys.exit(0)

def main():
    global current_server
    try:
        try:
            signal.signal(signal.SIGTERM, sig_handler)
            signal.signal(signal.SIGINT, sig_handler)
        except Exception:
            pass

        try:
            with open(PID_FILE, "w", encoding="utf-8") as pf:
                pf.write(str(os.getpid()))
        except Exception:
            pass

        load_state()
        load_server_pool()
        load_country_check_cache()
        if not can_bind_port(SERVICE_PORT):
            release_service_port()
        stop_xray()  # Terminate any orphaned West Client xraycore before starting

        # Start HTTP API FIRST: status/selection/failover respond immediately
        # while the core itself is still booting or probing nodes.
        server = ThreadedHTTPServer(("127.0.0.1", SERVICE_PORT), CoreHandler)
        api_thread = threading.Thread(target=server.serve_forever, daemon=True)
        api_thread.start()

        if current_server:
            ok, _ = start_xray(current_server)
            if not ok:
                current_server = None
        if not current_server:
            # Default working UK server
            default_link = "vless://185e2bb3-2934-48d0-bbd5-dd20d16e83ee@104.194.141.56:443?encryption=none&flow=xtls-rprx-vision&type=tcp&security=reality&sni=ibm.com&fp=firefox&sid=359a73eef9d34266&pbk=twBuhDINIiFlIGYOJydRfRTbIXXo90hnjX0t2atMwik#%F0%9F%87%AC%F0%9F%87%A7%20%F0%9F%A4%96%20%E2%99%BE%EF%B8%8F%20United%20Kingdom%20%7C%20TCP-1%20%28AI%29"
            default_srv = {
                "id": "srv_7",
                "name": "🇬🇧 🤖 ♾️ United Kingdom | TCP-1 (AI)",
                "flag": "🇬🇧",
                "proto": "vless",
                "host": "104.194.141.56",
                "port": 443,
                "type": "tcp",
                "security": "reality",
                "sni": "ibm.com",
                "path": "",
                "raw": default_link
            }
            ok, _ = start_xray(default_srv)
            if not ok:
                with log_lock:
                    log_buffer.append("[Start] Default server failed to start — select a server manually in the extension")

        # Start automated background watchdog
        watchdog_t = threading.Thread(target=watchdog_loop, daemon=True)
        watchdog_t.start()

        try:
            api_thread.join()
        except KeyboardInterrupt:
            stop_xray()
            server.server_close()
    except Exception as e:
        import traceback
        with open(os.path.join(CORE_DIR, "crash.log"), "w", encoding="utf-8") as f:
            traceback.print_exc(file=f)
    finally:
        stop_xray()
        try:
            if os.path.exists(PID_FILE):
                os.remove(PID_FILE)
        except Exception:
            pass

if __name__ == "__main__":
    main()
