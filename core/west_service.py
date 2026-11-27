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
import base64
import socket
import signal
import shutil
import tempfile
import threading
import subprocess
import urllib.parse
import urllib.request
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from http.server import HTTPServer, BaseHTTPRequestHandler
from socketserver import ThreadingMixIn

try:
    import psutil
except Exception:
    psutil = None

if os.name == "nt":
    import ctypes
    import ctypes.wintypes as _wintypes
else:
    ctypes = None
    _wintypes = None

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
WORKING_SERVERS_FILE = os.path.join(CORE_DIR, "working_servers.json")
SUB_META_FILE = os.path.join(CORE_DIR, "subscription.json")
XPNET_MIRROR_URLS = (
    "https://xpnet-reserve.space/sub/FDffPVcmqpN42V4-",
    "https://xpnetsub.space/sub/FDffPVcmqpN42V4-"
)
DEFAULT_SUBSCRIPTION_URLS = []
RU_BYPASS_DOMAINS = [
    "domain:gosuslugi.ru", "domain:mos.ru", "domain:nalog.gov.ru", "domain:rzd.ru", "domain:tutu.ru",
    "domain:avito.ru", "domain:avito.st", "domain:auto.ru", "domain:drom.ru",
    "domain:ozon.ru", "domain:ozone.ru", "domain:ozonusercontent.com",
    "domain:wildberries.ru", "domain:wb.ru", "domain:wbbasket.ru", "domain:wb-basket.ru", "domain:wbstatic.net",
    "domain:yandex.ru", "domain:yandex.net", "domain:yastatic.net", "domain:ya.ru", "domain:kinopoisk.ru",
    "domain:mail.ru", "domain:mailcdn.ru", "domain:imgsmail.ru",
    "domain:vk.com", "domain:vk.ru", "domain:vk-portal.net", "domain:userapi.com",
    "domain:vkuseraudio.net", "domain:vkuserlive.net", "domain:vkuservideo.net", "domain:vkvideo.ru",
    "domain:ok.ru", "domain:okcdn.ru", "domain:mycdn.me", "domain:max.ru", "domain:oneme.ru",
    "domain:rutube.ru", "domain:okko.tv", "domain:premier.one", "domain:smotrim.ru", "domain:rustore.ru",
    "domain:2gis.ru", "domain:2gis.com", "domain:dzen.ru",
    "domain:mts.ru", "domain:t2.ru", "domain:tele2.ru", "domain:beeline.ru", "domain:megafon.ru",
    "domain:funpay.com", "domain:yougame.biz",
    "domain:sberbank.ru", "domain:sber.ru", "domain:sberbank.com", "domain:sbrf.ru",
    "domain:tbank.ru", "domain:tinkoff.ru", "domain:t-bank-app.ru", "domain:tbank-online.com", "domain:tinkoffcdn.ru", "domain:cdn-tinkoff.ru",
    "domain:sovcombank.ru", "domain:sovcombank.com", "domain:sovcombank.business", "domain:halvacard.ru", "domain:gethalva.ru",
    "domain:alfabank.ru", "domain:alfabank.com", "domain:alfa-bank.ru", "domain:alfa-bank.com", "domain:aclub.ru",
    "domain:vtb.ru", "domain:vtb.com", "domain:vtb24.ru"
]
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
GEMINI_SERVICE_DOMAINS = [
    "gemini.google.com", "aistudio.google.com", "alkalimakersuite-pa.clients6.google.com",
    "generativelanguage.googleapis.com", "makersuite.google.com", "bard.google.com",
    "deepmind.google", "notebooklm.google.com", "aisandbox-pa.googleapis.com",
    "proactivebackend-pa.googleapis.com", "cloudaicompanion.googleapis.com",
    "tasks.google.com", "tasks.sandbox.google.com", "tasks-pa.clients6.google.com",
    "geminiweb-pa.clients6.google.com", "geminiweb-pa.clients.google.com",
    "waa-pa.clients6.google.com", "push.clients6.google.com", "content-push.googleapis.com",
    "accounts.google.com", "gemini.gstatic.com", "people-pa.clients6.google.com",
    "signaler-pa.clients6.google.com", "appsgenaiserver-pa.clients6.google.com",
    "ai.google.dev", "generativeai.google", "geller-pa.googleapis.com",
    "jules.google.com", "labs.google", "opal.withgoogle.com",
    "oauthaccountmanager.googleapis.com", "robinfrontend-pa.clients6.google.com"
]
GEMINI_BLOCKED_COUNTRIES = {"RU", "BY", "CN", "HK", "MO", "IR", "KP", "SY"}
domain_routes = {}
domain_routes_lock = threading.Lock()

xray_process = None
current_server = None
log_buffer = deque(maxlen=150)
log_lock = threading.Lock()
xray_lock = threading.RLock()

watchdog_paused = False
consecutive_probe_failures = 0
consecutive_gemini_failures = 0
last_failover_time = 0
last_failover_event = None
server_pool = []
server_pool_lock = threading.Lock()

locked_country = None
last_exit_country = None
exit_mismatch = False
country_lock_misses = 0
us_exit_country = None
us_declared_country = None
last_domain_routes_sig = None
outbound_interface = None
tun_active = False
last_sub_refresh_at = 0
subscription_url = ""
preferred_gemini_server = None
working_servers = {}
working_servers_lock = threading.Lock()
server_failure_cache = {}
server_failure_lock = threading.Lock()
country_check_lock = threading.Lock()
country_check_state = {"state": "idle", "progress": {"done": 0, "total": 0}, "results": [], "finishedAt": None}

latest_pac_content = None
PAC_FILE = os.path.join(CORE_DIR, "pac.js")


def load_pac_from_disk():
    """Restore the PAC pushed by the extension before the last restart.

    The service kept the pushed PAC in RAM only: after any restart (watchdog,
    reboot, autostart) /pac.js silently served the built-in fallback policy, so
    the browser routed by a rule set the user never chose.
    """
    global latest_pac_content
    try:
        if os.path.exists(PAC_FILE):
            with open(PAC_FILE, "r", encoding="utf-8") as f:
                content = f.read()
            if content and "FindProxyForURL" in content:
                latest_pac_content = content
                return content
    except Exception:
        pass
    return None


def save_pac_to_disk(pac_str):
    tmp_path = PAC_FILE + ".tmp"
    try:
        with open(tmp_path, "w", encoding="utf-8", newline="\n") as f:
            f.write(pac_str)
        os.replace(tmp_path, PAC_FILE)
        return True
    except Exception:
        try:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)
        except Exception:
            pass
        return False


def get_default_pac_script():
    global latest_pac_content
    if not latest_pac_content:
        load_pac_from_disk()
    if latest_pac_content:
        return latest_pac_content
    ru_list = [d.replace("domain:", "") for d in RU_BYPASS_DOMAINS]
    ru_json = json.dumps(ru_list)
    gem_json = json.dumps(GEMINI_SERVICE_DOMAINS)
    return f"""function FindProxyForURL(url, host) {{
  if (!host) return 'DIRECT';
  host = host.toLowerCase().replace(/\\.$/, '');
  if (host.charCodeAt(0) === 91 && host.charCodeAt(host.length - 1) === 93) host = host.slice(1, -1);
  if (host.indexOf('.') === -1 && host.indexOf(':') === -1) return 'DIRECT';
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '0.0.0.0' ||
      /^(127\\.|10\\.|192\\.168\\.|169\\.254\\.|172\\.(1[6-9]|2\\d|3[01])\\.)/.test(host) ||
      /\\.(local|lan|home|internal|localhost)$/.test(host)) return 'DIRECT';
  function m(h, p) {{ return h === p || (h.length > p.length && h.slice(-(p.length + 1)) === '.' + p); }}
  var yt = ['youtube.com','youtu.be','googlevideo.com','ytimg.com','ggpht.com','youtube-nocookie.com','youtubekids.com','yt.be','gvt1.com','gvt2.com','wide-youtube.l.google.com','youtube-ui.l.google.com','youtubei.googleapis.com','youtube.googleapis.com','jnn-pa.googleapis.com'];
  for (var i = 0; i < yt.length; i++) {{
    if (m(host, yt[i])) return 'SOCKS5 127.0.0.1:{SOCKS_PORT}; SOCKS 127.0.0.1:{SOCKS_PORT}; PROXY 127.0.0.1:{HTTP_PORT}';
  }}
  var gem = {gem_json};
  for (var g = 0; g < gem.length; g++) {{
    if (m(host, gem[g])) return 'SOCKS5 127.0.0.1:{US_SOCKS_PORT}; SOCKS 127.0.0.1:{US_SOCKS_PORT}; PROXY 127.0.0.1:{US_HTTP_PORT}; SOCKS5 127.0.0.1:{SOCKS_PORT}';
  }}
  var ru = {ru_json};
  for (var j = 0; j < ru.length; j++) {{
    if (m(host, ru[j])) return 'DIRECT';
  }}
  if (host !== 'syntaxclient.ru' && !m(host, 'syntaxclient.ru') && (/\\.(ru|su|xn--p1ai)$/.test(host))) return 'DIRECT';
  return 'SOCKS5 127.0.0.1:{SOCKS_PORT}; SOCKS 127.0.0.1:{SOCKS_PORT}; PROXY 127.0.0.1:{HTTP_PORT}';
}}"""


def _build_dns_config():
    return {
        "hosts": {
            "dns.google": "8.8.8.8",
            "cloudflare-dns.com": "1.1.1.1",
            "one.one.one.one": "1.1.1.1"
        },
        "servers": [
            {
                "address": "77.88.8.8",
                "port": 53,
                "domains": [
                    "domain:ru", "domain:rf", "domain:su", "domain:xn--p1ai",
                    "domain:yandex.net", "domain:vk.com", "domain:mail.ru",
                    "domain:gosuslugi.ru", "domain:ozon.ru", "domain:wildberries.ru"
                ],
                "skipFallback": True
            },
            "https://dns.google/dns-query",
            "https://cloudflare-dns.com/dns-query",
            "77.88.8.8",
            "localhost"
        ],
        "disableCache": False,
        "queryStrategy": "UseIPv4"
    }


def _decode_b64_text(text):
    s = re.sub(r"[\s\r\n]+", "", text or "").replace("-", "+").replace("_", "/")
    if not s:
        return ""
    s += "=" * (-len(s) % 4)
    try:
        return base64.b64decode(s).decode("utf-8", "ignore")
    except Exception:
        return ""


def _subscription_candidates(primary_url):
    u = (primary_url or "").strip()
    if not u:
        return []
    out = [u]
    try:
        host = (urllib.parse.urlparse(u).hostname or "").lower()
        if host in ("xpnet-reserve.space", "xpnetsub.space"):
            for m in XPNET_MIRROR_URLS:
                if m not in out:
                    out.append(m)
    except Exception:
        pass
    return out


def _format_sub_userinfo(headers_dict):
    parts = []
    title = ""
    for k, v in (headers_dict or {}).items():
        kl = k.lower()
        if kl == "profile-title" and v:
            val = v.strip()
            if val.lower().startswith("base64:"):
                dec = _decode_b64_text(val[7:].strip())
                if dec:
                    title = dec.strip()
            else:
                title = val
        elif kl == "subscription-userinfo" and v:
            kv = {}
            for seg in v.split(";"):
                if "=" in seg:
                    sk, sv = seg.strip().split("=", 1)
                    try:
                        kv[sk.strip().lower()] = int(float(sv.strip()))
                    except Exception:
                        pass
            total = kv.get("total", 0)
            used = kv.get("upload", 0) + kv.get("download", 0)
            exp = kv.get("expire", 0)
            if total > 0:
                rem_gb = max(0.0, (total - used) / (1024 ** 3))
                tot_gb = total / (1024 ** 3)
                parts.append(f"{rem_gb:.1f}/{tot_gb:.0f} GB")
            if exp > 0:
                days = max(0, int((exp - time.time()) / 86400))
                parts.append(f"{days}д.")
    if title:
        parts.insert(0, title)
    return " · ".join(parts)


def _parse_singbox_json_links(text):
    try:
        obj = json.loads(text.lstrip("\ufeff").strip())
        outbounds = obj.get("outbounds") or []
        servers = []
        for ob in outbounds:
            if not isinstance(ob, dict):
                continue
            ptype = (ob.get("type") or "").lower()
            if ptype not in ("vless", "vmess", "trojan", "shadowsocks", "hysteria2") or not ob.get("server"):
                continue
            host = ob["server"]
            port = int(ob.get("server_port") or (443 if ptype in ("vless", "trojan", "hysteria2") else 8388))
            name = ob.get("tag") or f"Node {len(servers) + 1}"
            tr = ob.get("transport") or {}
            net_type = tr.get("type") or ob.get("network") or "tcp"
            tls = ob.get("tls") or {}
            reality = tls.get("reality") or {}
            sec = "reality" if (reality.get("enabled") or reality.get("public_key")) else ("tls" if tls.get("enabled") else "none")
            sni = tls.get("server_name") or host
            path = tr.get("path") or ""
            raw = ""
            if ptype == "vless":
                q = f"encryption=none&type={urllib.parse.quote(str(net_type))}&security={urllib.parse.quote(sec)}&sni={urllib.parse.quote(sni)}"
                if ob.get("flow"):
                    q += f"&flow={urllib.parse.quote(str(ob['flow']))}"
                fp = (tls.get("utls") or {}).get("fingerprint") or "chrome"
                q += f"&fp={urllib.parse.quote(str(fp))}"
                if sec == "reality":
                    if reality.get("public_key"):
                        q += f"&pbk={urllib.parse.quote(str(reality['public_key']))}"
                    if reality.get("short_id"):
                        q += f"&sid={urllib.parse.quote(str(reality['short_id']))}"
                    if reality.get("spider_x"):
                        q += f"&spx={urllib.parse.quote(str(reality['spider_x']))}"
                if path:
                    q += f"&path={urllib.parse.quote(str(path))}"
                raw = f"vless://{urllib.parse.quote(str(ob.get('uuid') or ''))}@{host}:{port}?{q}#{urllib.parse.quote(name)}"
            elif ptype == "vmess":
                vm = {
                    "v": "2", "ps": name, "add": host, "port": port,
                    "id": ob.get("uuid") or "", "aid": ob.get("alter_id") or 0,
                    "scy": ob.get("security") or "auto", "net": net_type, "type": "none",
                    "host": (tr.get("headers") or {}).get("Host") or sni, "path": path,
                    "tls": "tls" if sec == "tls" else "none", "sni": sni
                }
                raw = "vmess://" + base64.b64encode(json.dumps(vm).encode("utf-8")).decode("ascii")
            elif ptype == "trojan":
                q = f"type={urllib.parse.quote(str(net_type))}&security={urllib.parse.quote(sec)}&sni={urllib.parse.quote(sni)}"
                if path:
                    q += f"&path={urllib.parse.quote(str(path))}"
                raw = f"trojan://{urllib.parse.quote(str(ob.get('password') or ''))}@{host}:{port}?{q}#{urllib.parse.quote(name)}"
            elif ptype == "shadowsocks":
                auth = base64.b64encode(f"{ob.get('method') or 'aes-128-gcm'}:{ob.get('password') or ''}".encode("utf-8")).decode("ascii")
                raw = f"ss://{auth}@{host}:{port}#{urllib.parse.quote(name)}"
            elif ptype == "hysteria2":
                raw = f"hy2://{urllib.parse.quote(str(ob.get('password') or ''))}@{host}:{port}?sni={urllib.parse.quote(sni)}#{urllib.parse.quote(name)}"
            if raw:
                iso, _ = country_of({"name": name, "host": host})
                flag = "".join(chr(0x1F1E6 + ord(c) - ord("A")) for c in iso) if iso and len(iso) == 2 else "🌐"
                servers.append({
                    "id": f"srv_{len(servers) + 1}",
                    "name": name,
                    "flag": flag,
                    "proto": "hy2" if ptype == "hysteria2" else ptype,
                    "host": host,
                    "port": port,
                    "type": net_type,
                    "security": sec,
                    "sni": sni,
                    "path": path,
                    "raw": raw
                })
        return servers
    except Exception:
        return []


def _parse_clash_flow_obj(line):
    inner = line.strip()
    if inner.startswith("-"):
        inner = inner[1:].strip()
    if inner.startswith("{") and inner.endswith("}"):
        inner = inner[1:-1]
    out = {}
    parts = re.split(r",(?![^\{\}\[\]]*[\}\]])", inner)
    for part in parts:
        if ":" not in part:
            continue
        k, v = part.split(":", 1)
        out[k.strip().lower()] = v.strip().strip("'\"")
    return out


def _parse_clash_yaml_links(text):
    if not text or ("proxies:" not in text and "Proxy:" not in text):
        return []
    in_proxies = False
    proxies = []
    cur = None
    sub_section = ""
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("proxies:") or line.startswith("Proxy:"):
            in_proxies = True
            continue
        if in_proxies and re.match(r"^[a-zA-Z0-9_-]+:", line) and not line.startswith("-") and not raw_line.startswith((" ", "\t")):
            break
        if not in_proxies:
            continue
        if line.startswith("- {"):
            if cur and cur.get("server"):
                proxies.append(cur)
            cur = _parse_clash_flow_obj(line)
            sub_section = ""
            continue
        if line.startswith("- name:") or line.startswith("- type:"):
            if cur and cur.get("server"):
                proxies.append(cur)
            cur = {}
            sub_section = ""
        if cur is None:
            continue
        clean = line.lstrip("- ").strip()
        if ":" not in clean:
            continue
        k, v = clean.split(":", 1)
        kl = k.strip().lower()
        val = v.strip().strip("'\"")
        if not val and kl in ("ws-opts", "grpc-opts", "reality-opts", "h2-opts", "headers"):
            sub_section = kl
            continue
        if raw_line.startswith(("      ", "\t\t")) and sub_section:
            if sub_section == "reality-opts":
                if kl == "public-key":
                    cur["pbk"] = val
                    cur["security"] = "reality"
                elif kl == "short-id":
                    cur["sid"] = val
            elif sub_section in ("ws-opts", "h2-opts"):
                if kl == "path":
                    cur["path"] = val
                elif kl == "host":
                    cur["ws_host"] = val
            elif sub_section == "grpc-opts":
                if kl == "grpc-service-name":
                    cur["serviceName"] = val
            elif sub_section == "headers" and kl == "host":
                cur["ws_host"] = val
            continue
        sub_section = ""
        if kl == "name":
            cur["name"] = val
        elif kl == "type":
            cur["proto"] = val.lower()
        elif kl == "server":
            cur["server"] = val
        elif kl == "port":
            try:
                cur["port"] = int(val)
            except Exception:
                pass
        elif kl in ("uuid", "password"):
            cur["uuid"] = val
        elif kl == "flow":
            cur["flow"] = val
        elif kl == "network":
            cur["type"] = val.lower()
        elif kl == "tls":
            cur["security"] = "tls" if val.lower() in ("true", "1", "yes") else "none"
        elif kl in ("servername", "sni"):
            cur["sni"] = val
        elif kl in ("client-fingerprint", "fingerprint"):
            cur["fp"] = val
        elif kl in ("public-key", "pbk"):
            cur["pbk"] = val
            cur["security"] = "reality"
        elif kl in ("short-id", "sid"):
            cur["sid"] = val
        elif kl in ("spider-x", "spx"):
            cur["spx"] = val
        elif kl == "path":
            cur["path"] = val
        elif kl == "cipher":
            cur["cipher"] = val
        elif kl == "skip-cert-verify":
            cur["insecure"] = val.lower() in ("true", "1", "yes")
        elif kl == "alpn":
            cur["alpn"] = val.strip("[] ")
        elif kl == "obfs":
            cur["obfs"] = val
        elif kl == "obfs-password":
            cur["obfs_pw"] = val
    if cur and cur.get("server"):
        proxies.append(cur)

    servers = []
    for idx, p in enumerate(proxies):
        proto = (p.get("proto") or "vless").lower()
        host = p.get("server") or ""
        if not host:
            continue
        port = int(p.get("port") or 443)
        name = p.get("name") or f"Clash Node {idx + 1}"
        sni = p.get("sni") or host
        sec = p.get("security") or ("reality" if p.get("pbk") else ("tls" if port == 443 else "none"))
        net_type = p.get("type") or "tcp"
        raw = ""
        if proto == "vless":
            q = f"encryption=none&type={urllib.parse.quote(net_type)}&security={urllib.parse.quote(sec)}&sni={urllib.parse.quote(sni)}"
            if p.get("flow"):
                q += f"&flow={urllib.parse.quote(p['flow'])}"
            if p.get("fp"):
                q += f"&fp={urllib.parse.quote(p['fp'])}"
            if sec == "reality" and p.get("pbk"):
                q += f"&pbk={urllib.parse.quote(p['pbk'])}"
                if p.get("sid"):
                    q += f"&sid={urllib.parse.quote(p['sid'])}"
                if p.get("spx"):
                    q += f"&spx={urllib.parse.quote(p['spx'])}"
            if p.get("path"):
                q += f"&path={urllib.parse.quote(p['path'])}"
            if p.get("ws_host"):
                q += f"&host={urllib.parse.quote(p['ws_host'])}"
            if p.get("serviceName"):
                q += f"&serviceName={urllib.parse.quote(p['serviceName'])}"
            if p.get("insecure"):
                q += "&allowInsecure=1"
            raw = f"vless://{urllib.parse.quote(str(p.get('uuid') or ''))}@{host}:{port}?{q}#{urllib.parse.quote(name)}"
        elif proto == "vmess":
            vm = {
                "v": "2", "ps": name, "add": host, "port": port,
                "id": p.get("uuid") or "", "aid": 0, "scy": p.get("cipher") or "auto",
                "net": net_type, "type": "none", "host": p.get("ws_host") or sni,
                "path": p.get("path") or "", "tls": "tls" if sec == "tls" else "none", "sni": sni
            }
            raw = "vmess://" + base64.b64encode(json.dumps(vm).encode("utf-8")).decode("ascii")
        elif proto == "trojan":
            q = f"type={urllib.parse.quote(net_type)}&security={urllib.parse.quote(sec)}&sni={urllib.parse.quote(sni)}"
            if p.get("fp"):
                q += f"&fp={urllib.parse.quote(p['fp'])}"
            if p.get("path"):
                q += f"&path={urllib.parse.quote(p['path'])}"
            if p.get("insecure"):
                q += "&allowInsecure=1"
            raw = f"trojan://{urllib.parse.quote(str(p.get('uuid') or ''))}@{host}:{port}?{q}#{urllib.parse.quote(name)}"
        elif proto in ("shadowsocks", "ss"):
            auth = base64.b64encode(f"{p.get('cipher') or 'aes-128-gcm'}:{p.get('uuid') or ''}".encode("utf-8")).decode("ascii")
            raw = f"ss://{auth}@{host}:{port}#{urllib.parse.quote(name)}"
        elif proto in ("hysteria2", "hy2"):
            q = f"sni={urllib.parse.quote(sni)}"
            if p.get("insecure"):
                q += "&insecure=1"
            if p.get("obfs") and p.get("obfs_pw"):
                q += f"&obfs={urllib.parse.quote(p['obfs'])}&obfs-password={urllib.parse.quote(p['obfs_pw'])}"
            raw = f"hy2://{urllib.parse.quote(str(p.get('uuid') or ''))}@{host}:{port}?{q}#{urllib.parse.quote(name)}"
        if raw:
            iso, _ = country_of({"name": name, "host": host})
            flag = "".join(chr(0x1F1E6 + ord(c) - ord("A")) for c in iso) if iso and len(iso) == 2 else "🌐"
            servers.append({
                "id": f"srv_{len(servers) + 1}",
                "name": name,
                "flag": flag,
                "proto": "hy2" if proto in ("hysteria2", "hy2") else ("shadowsocks" if proto == "ss" else proto),
                "host": host,
                "port": port,
                "type": net_type,
                "security": sec,
                "sni": sni,
                "path": p.get("path") or "",
                "raw": raw
            })
    return servers


def parse_subscription_links(raw_text):
    if not raw_text or not isinstance(raw_text, str):
        return [], ""
    decoded = raw_text.strip()
    if decoded.startswith("{") and '"outbounds"' in decoded:
        sb = _parse_singbox_json_links(decoded)
        if sb:
            return sb, f"Sing-Box ({len(sb)})"
    if "proxies:" in decoded or "Proxy:" in decoded:
        cl = _parse_clash_yaml_links(decoded)
        if cl:
            return cl, f"Clash ({len(cl)})"
    if "://" not in decoded or decoded.startswith("#profile-title") or decoded.startswith("#announce"):
        b64 = _decode_b64_text(decoded)
        if "://" in b64 or "proxies:" in b64:
            decoded = b64
            if "proxies:" in decoded or "Proxy:" in decoded:
                cl = _parse_clash_yaml_links(decoded)
                if cl:
                    return cl, f"Clash ({len(cl)})"
    servers = []
    sub_info = ""
    for line in decoded.splitlines():
        line = line.strip()
        if not line:
            continue
        if line.startswith("#profile-title: base64:"):
            val = _decode_b64_text(line.replace("#profile-title: base64:", "", 1).strip())
            if val:
                sub_info = val.strip()
            continue
        if line.startswith("#"):
            continue
        if "://" not in line:
            continue
        try:
            proto = line.split("://", 1)[0].lower().strip()
            if proto not in ("vless", "vmess", "trojan", "ss", "hysteria2", "hy2"):
                continue
            hash_idx = line.find("#")
            url_part = line[:hash_idx] if hash_idx != -1 else line
            raw_name = f"Server {len(servers) + 1}"
            if hash_idx != -1:
                raw_name = urllib.parse.unquote(line[hash_idx + 1:].strip()) or raw_name
            if proto == "vmess":
                obj = json.loads(_decode_b64_text(url_part[8:]) or "{}")
                host = obj.get("add", "")
                port = int(obj.get("port") or 443)
                v_name = obj.get("ps") or raw_name
                if not host:
                    continue
                tmp_srv = {"name": v_name, "host": host}
                iso, _ = country_of(tmp_srv)
                flag = "".join(chr(0x1F1E6 + ord(c) - ord("A")) for c in iso) if iso and len(iso) == 2 else "🌐"
                servers.append({
                    "id": f"srv_{len(servers) + 1}",
                    "name": v_name,
                    "flag": flag,
                    "proto": "vmess",
                    "host": host,
                    "port": port,
                    "type": obj.get("net") or "tcp",
                    "security": obj.get("tls") or "none",
                    "sni": obj.get("sni") or obj.get("host") or host,
                    "path": obj.get("path") or "",
                    "raw": line
                })
                continue
            u = urllib.parse.urlparse(url_part)
            host = u.hostname or ""
            if not host:
                continue
            port = int(u.port or (443 if proto in ("vless", "trojan", "hy2", "hysteria2") else 8388))
            qs = urllib.parse.parse_qs(u.query)
            tmp_srv = {"name": raw_name, "host": host}
            iso, _ = country_of(tmp_srv)
            flag = "".join(chr(0x1F1E6 + ord(c) - ord("A")) for c in iso) if iso and len(iso) == 2 else "🌐"
            norm_proto = "hy2" if proto in ("hy2", "hysteria2") else ("shadowsocks" if proto == "ss" else proto)
            servers.append({
                "id": f"srv_{len(servers) + 1}",
                "name": raw_name,
                "flag": flag,
                "proto": norm_proto,
                "host": host,
                "port": port,
                "type": qs.get("type", ["udp" if norm_proto == "hy2" else "tcp"])[0],
                "security": qs.get("security", ["tls" if norm_proto == "hy2" else "none"])[0],
                "sni": qs.get("sni", [host])[0],
                "path": urllib.parse.unquote(qs.get("path", [""])[0]),
                "raw": line
            })
        except Exception:
            continue
    return servers, sub_info


def fetch_subscription_text(url, timeout=10):
    req = urllib.request.Request(url, headers={"User-Agent": "v2rayNG/1.8.5", "Accept": "*/*"})
    ssl_ctx = None
    if ssl is not None:
        try:
            ssl_ctx = ssl.create_default_context()
            ssl_ctx.check_hostname = False
            ssl_ctx.verify_mode = ssl.CERT_NONE
        except Exception:
            ssl_ctx = None
    openers = [urllib.request.build_opener(urllib.request.ProxyHandler({}))]
    if is_port_listening(HTTP_PORT):
        openers.append(urllib.request.build_opener(urllib.request.ProxyHandler({"http": f"http://127.0.0.1:{HTTP_PORT}", "https": f"http://127.0.0.1:{HTTP_PORT}"})))
    if is_port_listening(10809):
        openers.append(urllib.request.build_opener(urllib.request.ProxyHandler({"http": "http://127.0.0.1:10809", "https": "http://127.0.0.1:10809"})))
    last_err = None
    for opener in openers:
        try:
            if ssl_ctx is not None:
                opener.add_handler(urllib.request.HTTPSHandler(context=ssl_ctx))
            with opener.open(req, timeout=timeout) as res:
                raw_text = res.read().decode("utf-8", "ignore")
                if raw_text and len(raw_text.strip()) > 16:
                    return raw_text, dict(res.headers.items()), None
        except Exception as e:
            last_err = e
    return None, {}, str(last_err or "Subscription fetch failed")


def save_subscription_meta(url, sub_info=""):
    global subscription_url
    if url is not None:
        subscription_url = url
    _atomic_write_json(SUB_META_FILE, {
        "url": subscription_url,
        "subInfo": sub_info,
        "updatedAt": int(time.time())
    })


def load_subscription_meta():
    global subscription_url, last_sub_refresh_at
    try:
        if os.path.exists(SUB_META_FILE):
            with open(SUB_META_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, dict):
                if data.get("url"):
                    subscription_url = data["url"]
                last_sub_refresh_at = int(data.get("updatedAt") or 0)
    except Exception:
        pass


def refresh_subscription_pool(url=None, force=False):
    global server_pool, last_sub_refresh_at, preferred_gemini_server
    now = time.time()
    if not force and last_sub_refresh_at and (now - last_sub_refresh_at < 1800) and server_pool:
        return True, len(server_pool)
    target = url if url is not None else subscription_url
    urls = _subscription_candidates(target)
    if not urls:
        return False, len(server_pool)
    for candidate_url in urls:
        raw_text, headers_dict, _ = fetch_subscription_text(candidate_url, timeout=8)
        if not raw_text:
            continue
        parsed, sub_info = parse_subscription_links(raw_text)
        hdr_info = _format_sub_userinfo(headers_dict)
        if hdr_info and not sub_info:
            sub_info = hdr_info
        valid = [s for s in parsed if s.get("raw") and s.get("host") and s.get("host") != "0.0.0.0"]
        if valid:
            valid_raws = {s["raw"] for s in valid}
            with server_pool_lock:
                old_raws = {s.get("raw") for s in server_pool if s.get("raw")}
                server_pool = valid
            with working_servers_lock:
                stale = [k for k in list(working_servers.keys()) if k not in valid_raws]
                for k in stale:
                    del working_servers[k]
                if preferred_gemini_server and preferred_gemini_server.get("raw") not in valid_raws:
                    preferred_gemini_server = None
                _atomic_write_json(WORKING_SERVERS_FILE, {"servers": working_servers, "gemini": preferred_gemini_server})
            _atomic_write_json(SERVERS_CACHE_FILE, valid)
            last_sub_refresh_at = now
            save_subscription_meta(candidate_url, sub_info)
            with log_lock:
                log_buffer.append(f"[Sub] Refreshed {len(valid)} nodes from {candidate_url.split('/')[2]}")
            if valid_raws != old_raws:
                with country_check_lock:
                    busy = country_check_state.get("state") == "running"
                if not busy:
                    threading.Thread(target=run_country_check, daemon=True).start()
            return True, len(valid)
    return False, len(server_pool)

def _repair_server_flags(srvs):
    for s in srvs:
        if isinstance(s, dict) and (not s.get("flag") or s.get("flag") == "🌐"):
            iso, _ = country_of(s)
            if iso and len(iso) == 2:
                s["flag"] = "".join(chr(0x1F1E6 + ord(c) - ord("A")) for c in iso)
    return srvs


def load_server_pool():
    global server_pool
    if os.path.exists(SERVERS_CACHE_FILE):
        try:
            with open(SERVERS_CACHE_FILE, "r", encoding="utf-8") as f:
                srvs = json.load(f)
                if isinstance(srvs, list) and srvs:
                    _repair_server_flags(srvs)
                    with server_pool_lock:
                        server_pool = srvs
                    return
        except Exception:
            pass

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
                            _repair_server_flags(srvs)
                            with server_pool_lock:
                                server_pool = srvs
                            with open(SERVERS_CACHE_FILE, "w", encoding="utf-8") as sf:
                                json.dump(srvs, sf, ensure_ascii=False, indent=2)
                            return
        except Exception:
            pass

def load_working_servers():
    global working_servers, preferred_gemini_server
    try:
        with open(WORKING_SERVERS_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, dict):
            working_servers = data.get("servers") if isinstance(data.get("servers"), dict) else {}
            preferred_gemini_server = data.get("gemini")
    except Exception:
        pass


def _atomic_write_json(path, payload):
    tmp_path = f"{path}.{os.getpid()}.{threading.get_ident()}.tmp"
    try:
        with open(tmp_path, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
        os.replace(tmp_path, path)
    except Exception:
        try:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)
        except Exception:
            pass


def remember_working_server(server, gemini=False, latency_ms=None, loc=None, speed_mbps=None, yt=None, x=None, gpt=None, claude=None, grok=None, pplx=None, deepseek=None):
    global preferred_gemini_server
    if not server or not server.get("raw"):
        return
    if gemini:
        preferred_gemini_server = server
    previous = working_servers.get(server["raw"], {})
    entry = {
        "server": server,
        "at": int(time.time()),
        "gemini": bool(gemini or previous.get("gemini")),
        "latencyMs": latency_ms if latency_ms is not None else previous.get("latencyMs"),
        "speedMbps": speed_mbps if speed_mbps is not None else previous.get("speedMbps"),
        "yt": yt if yt is not None else previous.get("yt"),
        "x": x if x is not None else previous.get("x"),
        "gpt": gpt if gpt is not None else previous.get("gpt"),
        "claude": claude if claude is not None else previous.get("claude"),
        "grok": grok if grok is not None else previous.get("grok"),
        "pplx": pplx if pplx is not None else previous.get("pplx"),
        "deepseek": deepseek if deepseek is not None else previous.get("deepseek"),
        "loc": (loc or previous.get("loc") or "").upper() or None
    }
    with working_servers_lock:
        working_servers[server["raw"]] = entry
        _atomic_write_json(WORKING_SERVERS_FILE, {"servers": working_servers, "gemini": preferred_gemini_server})


def _entry_quality_score(entry):
    spd = entry.get("speedMbps")
    lat = entry.get("latencyMs")
    srv = entry.get("server") or {}
    loc = (entry.get("loc") or "").upper()
    decl = (country_of(srv)[0] or "").upper()
    score = 0.0
    if isinstance(spd, (int, float)) and spd > 0:
        score += min(spd, 150.0) * 14.0
    if isinstance(lat, (int, float)):
        score -= min(lat, 5000.0) / 100.0
    else:
        score -= 25.0
    if entry.get("yt"):
        score += 40.0
    if entry.get("x"):
        score += 30.0
    if entry.get("gpt"):
        score += 40.0
    if entry.get("gemini"):
        score += 40.0
    if entry.get("claude"):
        score += 20.0
    if entry.get("grok"):
        score += 15.0
    if entry.get("pplx"):
        score += 15.0
    if entry.get("deepseek"):
        score += 10.0
    if loc == "RU" and decl != "RU":
        score -= 1000.0
    return score


def _working_candidates(pool, gemini=False):
    result = []
    seen = set()
    if gemini and preferred_gemini_server and preferred_gemini_server.get("raw"):
        result.append(preferred_gemini_server)
        seen.add(preferred_gemini_server.get("raw"))
    with working_servers_lock:
        saved = list(working_servers.values())
    saved.sort(key=_entry_quality_score, reverse=True)
    for entry in saved:
        server = entry.get("server")
        if not server or not server.get("raw") or server.get("raw") in seen:
            continue
        if gemini and not entry.get("gemini"):
            continue
        result.append(server)
        seen.add(server.get("raw"))
    for server in pool:
        if not server or not server.get("raw") or server.get("raw") in seen:
            continue
        if server.get("host") == "0.0.0.0" or int(server.get("port") or 0) <= 1:
            continue
        result.append(server)
        seen.add(server.get("raw"))
    return result


_alive_cache = {}
_alive_cache_lock = threading.Lock()
_ALIVE_TTL = 60

def _server_alive(server):
    if not server or not server.get("raw"):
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

def validate_connectivity_for(server, timeout=4.0, gemini=False):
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
        cfg_path = os.path.join(probe_dir, "probe_config.json")
        with open(cfg_path, "w", encoding="utf-8") as f:
            json.dump(cfg, f, ensure_ascii=False)
        proc = subprocess.Popen(
            [XRAY_EXE, "run", "--path", cfg_path, "--asset-dir", CORE_DIR],
            creationflags=CREATION_FLAGS,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL
        )
        deadline = time.time() + 2.5
        while time.time() < deadline:
            if proc.poll() is not None:
                break
            if is_port_listening(probe_ports[0]):
                break
            time.sleep(0.05)
        alive = False
        if is_port_listening(probe_ports[0]):
            r = probe_exit_country(probe_ports[0], timeout=timeout)
            alive = r["ok"]
            if alive and gemini:
                loc = (r.get("loc") or "").upper()
                if loc in GEMINI_BLOCKED_COUNTRIES:
                    alive = False
                else:
                    alive = probe_gemini(probe_ports[0], timeout=max(timeout, 7.0))["ok"]
        return alive
    except Exception:
        return False
    finally:
        if proc:
            try:
                proc.terminate()
                proc.wait(timeout=1.5)
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass
        shutil.rmtree(probe_dir, ignore_errors=True)
        _release_probe_port(probe_ports)

_probe_port_lock = threading.Lock()
_probe_port_next = PROBE_PORT_BASE + 250
_in_use_probe_ports = set()

def _acquire_probe_port(count=1):
    global _probe_port_next
    with _probe_port_lock:
        found = []
        for _ in range(120):
            p = _probe_port_next
            _probe_port_next = PROBE_PORT_BASE + 250 if _probe_port_next >= PROBE_PORT_BASE + 370 else _probe_port_next + 1
            if p in _in_use_probe_ports or p in found:
                continue
            if can_bind_port(p):
                found.append(p)
                if len(found) == count:
                    _in_use_probe_ports.update(found)
                    return tuple(found)
        return None

def _release_probe_port(ports):
    if not ports:
        return
    with _probe_port_lock:
        for p in ports:
            _in_use_probe_ports.discard(p)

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
    _apply_interface(ob)
    direct_ob = {"protocol": "freedom", "tag": "direct"}
    _apply_interface(direct_ob)
    return {
        "log": {"loglevel": "none"},
        "dns": _build_dns_config(),
        "inbounds": [{
            "tag": "probe_in",
            "protocol": "socks",
            "listen": "127.0.0.1",
            "port": ports[0],
            "sniffing": {"enabled": True, "destOverride": ["http", "tls"]},
            "settings": {"udp": False, "auth": "noauth", "userLevel": 0}
        }],
        "outbounds": [direct_ob, ob],
        "routing": {"domainStrategy": "AsIs", "rules": [
            {"type": "field", "inboundTag": ["probe_in"], "port": 53, "outboundTag": "direct"},
            {"type": "field", "inboundTag": ["probe_in"], "outboundTag": tag}
        ]}
    }

def probe_batch_candidates(candidates, timeout=5.0, gemini=False, measure_speed=True, check_services=True, allow_ru=False):
    valid_items = []
    for srv in candidates:
        if not srv or not srv.get("raw"):
            continue
        try:
            ob = parse_link_to_outbound(srv.get("raw"))
        except Exception:
            ob = None
        if not ob:
            continue
        valid_items.append((srv, ob))
    if not valid_items:
        return []

    ports = _acquire_probe_port(count=len(valid_items))
    if not ports:
        return []

    direct_ob = {"protocol": "freedom", "tag": "direct"}
    _apply_interface(direct_ob)
    inbounds, outbounds, rules = [], [direct_ob], []
    mapped = []
    for (srv, ob), port in zip(valid_items, ports):
        tag = f"pb_{port}"
        ob["tag"] = tag
        ob["mux"] = {"enabled": False, "concurrency": -1}
        _apply_interface(ob)
        outbounds.append(ob)
        inbounds.append({
            "tag": f"{tag}_in",
            "protocol": "socks",
            "listen": "127.0.0.1",
            "port": port,
            "sniffing": {"enabled": True, "destOverride": ["http", "tls"]},
            "settings": {"udp": False, "auth": "noauth", "userLevel": 0}
        })
        rules.append({"type": "field", "inboundTag": [f"{tag}_in"], "outboundTag": tag})
        mapped.append((srv, port))

    cfg = {
        "log": {"loglevel": "none"},
        "dns": _build_dns_config(),
        "policy": {"levels": {"0": {"handshake": 6, "connIdle": 20}, "8": {"handshake": 6, "connIdle": 20}}},
        "inbounds": inbounds,
        "outbounds": outbounds,
        "routing": {"domainStrategy": "AsIs", "rules": rules}
    }

    probe_dir = tempfile.mkdtemp(prefix="westbatch_")
    proc = None
    try:
        cfg_path = os.path.join(probe_dir, "batch_config.json")
        with open(cfg_path, "w", encoding="utf-8") as f:
            json.dump(cfg, f, ensure_ascii=False)
        proc = subprocess.Popen(
            [XRAY_EXE, "run", "--path", cfg_path, "--asset-dir", CORE_DIR],
            creationflags=CREATION_FLAGS,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL
        )
        first_port = mapped[0][1]
        deadline = time.time() + 3.5
        while time.time() < deadline:
            if proc.poll() is not None:
                return []
            if is_port_listening(first_port):
                break
            time.sleep(0.05)
        if not is_port_listening(first_port):
            return []

        def _test_one(item):
            srv, port = item
            info = probe_exit_country(port, timeout=timeout)
            if not info.get("ok"):
                return None
            loc = (info.get("loc") or "").upper() or None
            if not allow_ru and loc == "RU":
                return None
            lat = info.get("latencyMs") or 9999
            gem_ok = False
            if gemini:
                if loc in GEMINI_BLOCKED_COUNTRIES:
                    return None
                gem = probe_gemini(port, timeout=max(timeout, 6.5))
                if not gem.get("ok"):
                    return None
                gem_ok = True
                gem_lat = gem.get("latencyMs")
                if isinstance(gem_lat, (int, float)):
                    lat = round((lat + gem_lat) / 2)
            svc = {"yt": None, "x": None, "gpt": None, "claude": None, "grok": None, "pplx": None, "deepseek": None}
            if check_services:
                svc = probe_services(port, timeout=5.5)
                if not gemini:
                    gem_ok = probe_gemini(port, timeout=5.5).get("ok", False)
            spd = probe_speed(port, size_bytes=500000, timeout=8.0) if measure_speed else None
            remember_working_server(
                srv, gemini=gem_ok, latency_ms=lat, loc=loc, speed_mbps=spd,
                yt=svc.get("yt"), x=svc.get("x"), gpt=svc.get("gpt"),
                claude=svc.get("claude"), grok=svc.get("grok"), pplx=svc.get("pplx"), deepseek=svc.get("deepseek")
            )
            score = (spd or 0.0) * 14.0 - (lat / 120.0)
            if svc.get("yt"):
                score += 35.0
            if svc.get("x"):
                score += 25.0
            if svc.get("gpt"):
                score += 35.0
            if svc.get("claude"):
                score += 20.0
            if svc.get("grok"):
                score += 15.0
            if svc.get("pplx"):
                score += 15.0
            if svc.get("deepseek"):
                score += 10.0
            if gem_ok:
                score += 35.0
            if gemini and loc == "US":
                score += 20.0
            return {
                "server": srv, "loc": loc, "latencyMs": lat, "speedMbps": spd,
                "yt": svc.get("yt"), "x": svc.get("x"), "gpt": svc.get("gpt"),
                "claude": svc.get("claude"), "grok": svc.get("grok"), "pplx": svc.get("pplx"), "deepseek": svc.get("deepseek"),
                "gemini": gem_ok,
                "score": score
            }

        winners = []
        with ThreadPoolExecutor(max_workers=min(len(mapped), 5)) as ex:
            for res in ex.map(_test_one, mapped):
                if res:
                    winners.append(res)
        winners.sort(key=lambda r: r.get("score", 0.0), reverse=True)
        return winners
    except Exception:
        return []
    finally:
        if proc:
            try:
                proc.terminate()
                proc.wait(timeout=1.5)
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass
        shutil.rmtree(probe_dir, ignore_errors=True)
        _release_probe_port(ports)

YOUTUBE_ROUTE_FORBIDDEN_DIRECT = (
    "youtube.com", "youtu.be", "googlevideo.com", "ytimg.com", "ggpht.com",
    "youtube-nocookie.com", "yt.be", "gvt1.com", "youtubekids.com",
    "wide-youtube.l.google.com", "jnn-pa.googleapis.com",
)


def sanitize_domain_routes(routes):
    """YouTube must never be routed direct.

    Without a local DPI-bypass (zapret/winws) a DIRECT YouTube connection is
    killed by DPI and the site does not load at all. Any 'direct' value for a
    YouTube domain is rewritten to the main tunnel ("default").
    """
    clean = {}
    for dom, sid in routes.items():
        d = str(dom).strip().lower()
        if not d:
            continue
        if sid == "direct" and any(d == y or d.endswith("." + y) for y in YOUTUBE_ROUTE_FORBIDDEN_DIRECT):
            sid = "default"
        clean[d] = sid
    return clean


def load_state():
    global current_server, domain_routes, locked_country, last_domain_routes_sig
    if os.path.exists(STATE_FILE):
        try:
            with open(STATE_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                current_server = data.get("activeServer")
                if isinstance(current_server, dict):
                    _repair_server_flags([current_server])
                locked_country = data.get("lockedCountry")
        except Exception:
            pass
    if os.path.exists(DOMAIN_ROUTES_FILE):
        try:
            with open(DOMAIN_ROUTES_FILE, "r", encoding="utf-8") as f:
                routes = json.load(f)
                if isinstance(routes, dict):
                    domain_routes = sanitize_domain_routes(
                        {str(k): v for k, v in routes.items() if k and isinstance(v, str)})
        except Exception:
            pass
    if not domain_routes:
        domain_routes = {d: "auto-us" for d in GEMINI_SERVICE_DOMAINS}
    # The persisted routing table is the baseline: a matching payload from the
    # extension must NOT trigger a core restart on the first sync after boot.
    last_domain_routes_sig = json.dumps(domain_routes, sort_keys=True, ensure_ascii=False)

def save_state():
    _atomic_write_json(STATE_FILE, {
        "activeServer": current_server,
        "lockedCountry": locked_country,
        "pid": xray_process.pid if xray_process else None
    })
    _atomic_write_json(DOMAIN_ROUTES_FILE, domain_routes)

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

def _terminate_pid(pid):
    if psutil is not None:
        try:
            p = psutil.Process(pid)
            p.terminate()
            try:
                p.wait(timeout=1.0)
            except Exception:
                p.kill()
            return
        except Exception:
            pass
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


def release_service_port():
    my_pid = os.getpid()
    if psutil is not None:
        try:
            for conn in psutil.net_connections(kind='tcp'):
                if conn.laddr and conn.laddr.port == SERVICE_PORT and conn.status in (psutil.CONN_LISTEN, 'LISTEN'):
                    if conn.pid and conn.pid != my_pid:
                        try:
                            p = psutil.Process(conn.pid)
                            name = p.name().lower()
                            cmd = " ".join(p.cmdline() or []).lower()
                            if ("python" in name) and ("west_service" in cmd):
                                _terminate_pid(conn.pid)
                        except Exception:
                            pass
        except Exception:
            pass
        if not can_bind_port(SERVICE_PORT):
            try:
                for p in psutil.process_iter(['pid', 'name']):
                    try:
                        name = (p.info.get('name') or '').lower()
                        if name.startswith('python') and p.pid != my_pid:
                            cmd = " ".join(p.cmdline() or []).lower()
                            if "west_service" in cmd:
                                _terminate_pid(p.pid)
                    except Exception:
                        pass
            except Exception:
                pass
    elif os.name == "nt":
        try:
            ps_cmd = [
                "powershell", "-NoProfile", "-Command",
                f"Get-CimInstance Win32_Process | Where-Object {{ ($_.Name -like 'python*') -and ($_.CommandLine -like '*west_service*') -and ($_.ProcessId -ne {my_pid}) }} | Select-Object -ExpandProperty ProcessId"
            ]
            res = subprocess.run(ps_cmd, capture_output=True, text=True, timeout=5, creationflags=CREATION_FLAGS)
            for line in res.stdout.split():
                if line.strip().isdigit():
                    _terminate_pid(int(line.strip()))
        except Exception:
            pass
    else:
        try:
            if os.path.isdir("/proc"):
                for entry in os.listdir("/proc"):
                    if entry.isdigit() and int(entry) != my_pid:
                        try:
                            with open(f"/proc/{entry}/cmdline", "rb") as cf:
                                cmd = cf.read().decode("utf-8", "ignore").replace("\x00", " ").lower()
                            if "west_service" in cmd and "python" in cmd:
                                _terminate_pid(int(entry))
                        except Exception:
                            pass
        except Exception:
            pass

    deadline = time.time() + 2.5
    while time.time() < deadline:
        if can_bind_port(SERVICE_PORT):
            break
        time.sleep(0.05)


_TUN_KEYWORDS = ("v2raytun", "wintun", "sing-tun", "wireguard", "tun", "tap", "nekobox", "happ", "clash")
_VIRTUAL_SKIP_KEYWORDS = ("loopback", "bluetooth", "v2raytun", "wintun", "sing-tun", "wireguard", "tun", "tap", "vmware", "virtualbox", "vethernet", "wsl", "nekobox", "happ", "clash", "wan miniport", "qos packet", "filter driver")


def _win32_if_rows():
    if os.name != "nt" or ctypes is None or _wintypes is None:
        return {}
    try:
        iphlp = ctypes.windll.iphlpapi
        class MIB_IF_ROW2(ctypes.Structure):
            _fields_ = [
                ("InterfaceLuid", ctypes.c_uint64), ("InterfaceIndex", _wintypes.DWORD),
                ("InterfaceGuid", ctypes.c_byte * 16), ("Alias", _wintypes.WCHAR * 257),
                ("Description", _wintypes.WCHAR * 257), ("PhysicalAddressLength", _wintypes.ULONG),
                ("PhysicalAddress", ctypes.c_ubyte * 32), ("PermanentPhysicalAddress", ctypes.c_ubyte * 32),
                ("Mtu", _wintypes.ULONG), ("Type", _wintypes.ULONG), ("TunnelType", _wintypes.ULONG),
                ("MediaType", _wintypes.ULONG), ("PhysicalMediumType", _wintypes.ULONG),
                ("AccessType", _wintypes.ULONG), ("DirectionType", _wintypes.ULONG),
                ("InterfaceAndOperStatusFlags", ctypes.c_ubyte), ("OperStatus", _wintypes.ULONG),
                ("AdminStatus", _wintypes.ULONG), ("MediaConnectState", _wintypes.ULONG),
                ("NetworkGuid", ctypes.c_byte * 16), ("ConnectionType", _wintypes.ULONG),
                ("TransmitLinkSpeed", ctypes.c_uint64), ("ReceiveLinkSpeed", ctypes.c_uint64),
                ("InOctets", ctypes.c_uint64), ("InUcastPkts", ctypes.c_uint64),
                ("InNUcastPkts", ctypes.c_uint64), ("InDiscards", ctypes.c_uint64),
                ("InErrors", ctypes.c_uint64), ("InUnknownProtos", ctypes.c_uint64),
                ("InUcastOctets", ctypes.c_uint64), ("InMulticastOctets", ctypes.c_uint64),
                ("InBroadcastOctets", ctypes.c_uint64), ("OutOctets", ctypes.c_uint64),
                ("OutUcastPkts", ctypes.c_uint64), ("OutNUcastPkts", ctypes.c_uint64),
                ("OutDiscards", ctypes.c_uint64), ("OutErrors", ctypes.c_uint64),
                ("OutUcastOctets", ctypes.c_uint64), ("OutMulticastOctets", ctypes.c_uint64),
                ("OutBroadcastOctets", ctypes.c_uint64), ("OutQLen", ctypes.c_uint64)
            ]
        out = {}
        for idx in range(1, 128):
            row = MIB_IF_ROW2()
            row.InterfaceIndex = idx
            if iphlp.GetIfEntry2(ctypes.byref(row)) == 0 and row.OperStatus == 1:
                out[idx] = (row.Alias, row.Description, row.Type)
        return out
    except Exception:
        return {}


def _win32_best_physical_if(if_rows):
    if os.name != "nt" or ctypes is None or _wintypes is None:
        return None
    try:
        iphlp = ctypes.windll.iphlpapi
        class MIB_IPFORWARDROW(ctypes.Structure):
            _fields_ = [
                ("dwForwardDest", _wintypes.DWORD), ("dwForwardMask", _wintypes.DWORD),
                ("dwForwardPolicy", _wintypes.DWORD), ("dwForwardNextHop", _wintypes.DWORD),
                ("dwForwardIfIndex", _wintypes.DWORD), ("dwForwardType", _wintypes.DWORD),
                ("dwForwardProto", _wintypes.DWORD), ("dwForwardAge", _wintypes.DWORD),
                ("dwForwardNextHopAS", _wintypes.DWORD), ("dwForwardMetric1", _wintypes.DWORD),
                ("dwForwardMetric2", _wintypes.DWORD), ("dwForwardMetric3", _wintypes.DWORD),
                ("dwForwardMetric4", _wintypes.DWORD), ("dwForwardMetric5", _wintypes.DWORD)
            ]
        sz = _wintypes.ULONG(0)
        iphlp.GetIpForwardTable(None, ctypes.byref(sz), True)
        if not sz.value:
            return None
        buf = ctypes.create_string_buffer(sz.value)
        if iphlp.GetIpForwardTable(buf, ctypes.byref(sz), True) != 0:
            return None
        n = _wintypes.DWORD.from_buffer(buf, 0).value
        arr = (MIB_IPFORWARDROW * n).from_buffer(buf, 4)
        cands = []
        for r in arr:
            if r.dwForwardDest == 0 and r.dwForwardMask == 0:
                info = if_rows.get(r.dwForwardIfIndex)
                if not info:
                    continue
                alias, desc, if_type = info
                low = (alias + " " + desc).lower()
                if any(k in low for k in _VIRTUAL_SKIP_KEYWORDS) or if_type in (24, 53, 131):
                    continue
                cands.append((r.dwForwardMetric1, alias))
        if cands:
            cands.sort(key=lambda x: x[0])
            return cands[0][1]
    except Exception:
        pass
    return None


def _detect_tun_psutil():
    if os.name != "nt":
        return None
    if psutil is not None:
        try:
            stats = psutil.net_if_stats()
            addrs = psutil.net_if_addrs()
            for name, st in stats.items():
                if not st.isup:
                    continue
                low = name.lower()
                if any(k in low for k in _TUN_KEYWORDS):
                    if "loopback" not in low and "bluetooth" not in low:
                        return name
                for a in addrs.get(name, []):
                    if getattr(a, "family", None) == socket.AF_INET and a.address in ("172.16.0.1", "172.18.0.1", "172.19.0.1", "10.0.8.1"):
                        return name
        except Exception:
            pass
    for idx, (alias, desc, if_type) in _win32_if_rows().items():
        low = (alias + " " + desc).lower()
        if any(k in low for k in _TUN_KEYWORDS):
            if "loopback" not in low and "bluetooth" not in low:
                return alias
    return None


def _configure_physical_interface():
    global outbound_interface, tun_active
    if os.environ.get("WEST_INTERFACE") is not None:
        outbound_interface = os.environ.get("WEST_INTERFACE") or None
        tun_active = bool(_detect_tun_psutil())
        return outbound_interface
    if os.name != "nt":
        return None
    if_rows = _win32_if_rows()
    tun = _detect_tun_psutil()
    tun_active = bool(tun)
    if not tun:
        outbound_interface = None
        return None
    best = _win32_best_physical_if(if_rows)
    if best:
        outbound_interface = best
        return outbound_interface
    if psutil is not None:
        try:
            stats = psutil.net_if_stats()
            addrs = psutil.net_if_addrs()
            candidates = []
            for name, st in stats.items():
                if not st.isup:
                    continue
                low = name.lower()
                if any(k in low for k in _VIRTUAL_SKIP_KEYWORDS):
                    continue
                ipv4s = [a.address for a in addrs.get(name, []) if getattr(a, "family", None) == socket.AF_INET and a.address and not a.address.startswith("127.") and not a.address.startswith("169.254.")]
                if not ipv4s:
                    continue
                score = 0
                if any(k in low for k in ("ethernet", "lan", "realtek", "intel")):
                    score = 2
                elif any(k in low for k in ("wi-fi", "wifi", "wireless", "беспроводная", "wlan")):
                    score = 1
                candidates.append((score, name))
            if candidates:
                candidates.sort(key=lambda x: x[0], reverse=True)
                outbound_interface = candidates[0][1]
                return outbound_interface
        except Exception:
            pass
    try:
        cmd = (
            "$tun = Get-NetAdapter | Where-Object { $_.Status -eq 'Up' -and "
            "$_.InterfaceDescription -match 'TAP|TUN|Wintun|sing-tun|WireGuard' }; "
            "if (-not $tun) { exit 0 }; "
            "$r = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | "
            "Sort-Object { $_.RouteMetric + $_.InterfaceMetric } | "
            "Where-Object { $a = Get-NetAdapter -InterfaceIndex $_.ifIndex -ErrorAction SilentlyContinue; "
            "$a -and $a.Status -eq 'Up' -and $a.InterfaceDescription -notmatch 'TAP|TUN|Wintun|sing-tun|WireGuard|Bluetooth|Loopback|Virtual|Hyper-V' } | Select-Object -First 1; "
            "if ($r) { $a = Get-NetAdapter -InterfaceIndex $r.ifIndex; "
            "[Console]::OutputEncoding = [Text.UTF8Encoding]::new(); Write-Output $a.Name }"
        )
        res = subprocess.run(["powershell", "-NoProfile", "-Command", cmd],
                             capture_output=True, text=True, encoding="utf-8", errors="replace",
                             timeout=5, creationflags=CREATION_FLAGS)
        outbound_interface = (res.stdout or "").strip() or None
    except Exception:
        outbound_interface = None
    return outbound_interface


def _sync_network_interface():
    prev_tun = tun_active
    prev_if = outbound_interface
    _configure_physical_interface()
    return (prev_tun != tun_active) or (prev_if != outbound_interface)


def _apply_interface(outbound, enabled=True):
    so = outbound.setdefault("streamSettings", {}).setdefault("sockopt", {})
    so["tcpKeepAliveIdle"] = 30
    so["tcpKeepAliveInterval"] = 15
    so["tcpNoDelay"] = True
    so.pop("tcpFastOpen", None)
    so.pop("domainStrategy", None)
    if enabled and outbound_interface:
        so["interface"] = outbound_interface
    else:
        so.pop("interface", None)


def generate_xray_config(outbound_obj, custom_routes=None, pool=None):
    if custom_routes is None:
        with domain_routes_lock:
            custom_routes = dict(domain_routes)
    if pool is None:
        with server_pool_lock:
            pool = list(server_pool)

    outbound_obj["tag"] = "main"
    outbound_obj["mux"] = {"enabled": False, "concurrency": -1}
    _apply_interface(outbound_obj)

    direct_ob = {
        "protocol": "freedom",
        "tag": "direct",
        "streamSettings": {"sockopt": {"tcpKeepAliveIdle": 30, "tcpKeepAliveInterval": 15, "tcpNoDelay": True}}
    }
    if outbound_interface:
        direct_ob["streamSettings"]["sockopt"]["interface"] = outbound_interface

    server_map = {s.get("id"): s for s in pool if s.get("id")}
    outbounds = [direct_ob, outbound_obj]
    added_tags = {"main", "direct", "dns-out"}

    global us_declared_country
    us_server = None
    if "auto-us" in custom_routes.values():
        if preferred_gemini_server and not _server_cooldown(preferred_gemini_server):
            us_server = preferred_gemini_server
        if not us_server:
            with working_servers_lock:
                gem_entries = [e for e in working_servers.values() if isinstance(e, dict) and e.get("gemini") and e.get("server") and not _server_cooldown(e["server"])]
            gem_entries.sort(key=lambda e: _entry_quality_score(e) + (150.0 if (e.get("loc") or "").upper() == "US" else 0.0), reverse=True)
            if gem_entries:
                us_server = gem_entries[0]["server"]
        if not us_server:
            verified = _verified_exit_map()
            with country_check_lock:
                cc_ok = [r for r in (country_check_state.get("results") or []) if r.get("full") and r.get("geminiOk") and r.get("bestServerId")]
            cc_ok.sort(key=lambda r: (0 if r.get("code") == "US" else 1, r.get("latencyMs") if isinstance(r.get("latencyMs"), (int, float)) else 9999))
            for r in cc_ok:
                cand = server_map.get(r["bestServerId"])
                if cand and cand.get("raw") and not _server_cooldown(cand):
                    us_server = cand
                    break
            if not us_server:
                for s in pool:
                    if s.get("id") and s.get("raw") and country_of(s)[0] == "US" and verified.get(s.get("id")) == "US" and not _server_cooldown(s):
                        us_server = s
                        break
    else:
        for d in ("gemini.google.com", "geminiweb-pa.clients6.google.com"):
            v = custom_routes.get(d)
            if v and v not in ("direct", "default") and v in server_map:
                us_server = server_map[v]
                break
        if not us_server:
            for v in custom_routes.values():
                if isinstance(v, str) and v in server_map and v not in ("direct", "default"):
                    us_server = server_map[v]
                    break
    us_declared_country = country_of(us_server)[0] if us_server else None
    us_declared_ids = set(s.get("id") for s in pool if s.get("id") and country_of(s)[0] == "US")

    us_tag = None
    if us_server:
        us_tag = f"out_{us_server['id']}"
        if us_tag not in added_tags:
            us_out = parse_link_to_outbound(us_server.get("raw"))
            if us_out:
                us_out["tag"] = us_tag
                us_out["mux"] = {"enabled": False, "concurrency": -1}
                _apply_interface(us_out)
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
                _apply_interface(c_out)
                outbounds.append(c_out)
                added_tags.add(tag)

    outbounds.append({"protocol": "dns", "tag": "dns-out"})

    inbounds = [
        {
            "tag": "socks-in",
            "protocol": "socks",
            "listen": "127.0.0.1",
            "port": SOCKS_PORT,
            "sniffing": {
                "enabled": True,
                "destOverride": ["http", "tls", "quic"]
            },
            "settings": {"udp": True, "auth": "noauth", "userLevel": 0},
            "streamSettings": {
                "sockopt": {"tcpKeepAliveIdle": 30, "tcpKeepAliveInterval": 15, "tcpNoDelay": True}
            }
        },
        {
            "tag": "http-in",
            "protocol": "http",
            "listen": "127.0.0.1",
            "port": HTTP_PORT,
            "sniffing": {
                "enabled": True,
                "destOverride": ["http", "tls", "quic"]
            },
            "settings": {"userLevel": 0},
            "streamSettings": {
                "sockopt": {"tcpKeepAliveIdle": 30, "tcpKeepAliveInterval": 15, "tcpNoDelay": True}
            }
        }
    ]

    all_inbound_tags = ["socks-in", "http-in"]
    # The US inbound pair must always listen: the browser routes Gemini/Google
    # traffic to it unconditionally. If no genuine US node exists it falls back
    # to the main outbound (honest degradation) instead of a fake "US" label.
    us_outbound_tag = us_tag if (us_tag and us_tag in added_tags) else "main"
    if us_outbound_tag:
        inbounds.append({
            "tag": "us-socks-in",
            "protocol": "socks",
            "listen": "127.0.0.1",
            "port": US_SOCKS_PORT,
            "sniffing": {
                "enabled": True,
                "destOverride": ["http", "tls", "quic"]
            },
            "settings": {"udp": True, "auth": "noauth", "userLevel": 0},
            "streamSettings": {
                "sockopt": {"tcpKeepAliveIdle": 30, "tcpKeepAliveInterval": 15, "tcpNoDelay": True}
            }
        })
        inbounds.append({
            "tag": "us-http-in",
            "protocol": "http",
            "listen": "127.0.0.1",
            "port": US_HTTP_PORT,
            "sniffing": {
                "enabled": True,
                "destOverride": ["http", "tls", "quic"]
            },
            "settings": {"userLevel": 0},
            "streamSettings": {
                "sockopt": {"tcpKeepAliveIdle": 30, "tcpKeepAliveInterval": 15, "tcpNoDelay": True}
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

    if us_outbound_tag:
        routing_rules.append({
            "type": "field",
            "inboundTag": ["us-socks-in", "us-http-in"],
            "outboundTag": us_outbound_tag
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
        if sid == "direct":
            tag = "direct"
        elif sid == "auto-us":
            tag = us_outbound_tag
        elif f"out_{sid}" in added_tags:
            tag = f"out_{sid}"
        elif sid in us_declared_ids:
            tag = us_outbound_tag
        else:
            tag = "main"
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
        "dns": _build_dns_config(),
        "policy": {
            "levels": {
                "0": {
                    "handshake": 6,
                    "connIdle": 300,
                    "uplinkOnly": 1,
                    "downlinkOnly": 2,
                    "bufferSize": 512,
                    "statsUserUplink": False,
                    "statsUserDownlink": False
                },
                "8": {
                    "handshake": 6,
                    "connIdle": 300,
                    "uplinkOnly": 1,
                    "downlinkOnly": 2,
                    "bufferSize": 512,
                    "statsUserUplink": False,
                    "statsUserDownlink": False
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
    pids = set()

    if os.path.exists(STATE_FILE):
        try:
            with open(STATE_FILE, "r", encoding="utf-8") as f:
                st = json.load(f)
                saved_pid = st.get("pid")
                if saved_pid and isinstance(saved_pid, int):
                    pids.add(saved_pid)
        except Exception:
            pass

    if psutil is not None:
        try:
            for conn in psutil.net_connections(kind='tcp'):
                if conn.laddr and conn.laddr.port in (SOCKS_PORT, HTTP_PORT, US_SOCKS_PORT, US_HTTP_PORT):
                    if conn.pid:
                        pids.add(conn.pid)
        except Exception:
            pass

    psutil_ok = False
    if psutil is not None:
        try:
            for p in psutil.process_iter(['pid', 'name']):
                try:
                    name = (p.info.get('name') or '').lower()
                    if name in XRAY_PROC_NAMES or name.startswith('xray'):
                        pids.add(p.pid)
                except Exception:
                    pass
            psutil_ok = True
        except Exception:
            psutil_ok = False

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

    verified_pids = []
    for pid in list(pids):
        is_safe = False
        if psutil is not None:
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
            except Exception:
                pass
        if not is_safe:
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

    orphan_pids = get_west_xray_pids()
    for pid in orphan_pids:
        _terminate_pid(pid)

    deadline = time.time() + 2.5
    while time.time() < deadline:
        if can_bind_port(SOCKS_PORT) and can_bind_port(HTTP_PORT) and can_bind_port(US_SOCKS_PORT) and can_bind_port(US_HTTP_PORT):
            break
        time.sleep(0.05)

    save_state()

def start_xray(server_obj, retry_on_bind=True, validate_connectivity=True):
    with xray_lock:
        return _start_xray_locked(server_obj, retry_on_bind, validate_connectivity)


def _start_xray_locked(server_obj, retry_on_bind=True, validate_connectivity=True):
    global xray_process, current_server
    if not server_obj or not server_obj.get("raw"):
        return False, "Не указан raw-конфиг сервера"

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
            time.sleep(0.15)
            alive = test_socks_proxy_alive(SOCKS_PORT, timeout=5.0)
            if not alive:
                time.sleep(0.25)
                alive = test_socks_proxy_alive(SOCKS_PORT, timeout=5.0)

            if not alive:
                with log_lock:
                    log_buffer.append(f"[Switch] {server_obj.get('name')} rejected: no real traffic")
                stop_xray()
                return False, f"{server_obj.get('name')}: узел не пропускает трафик"

        current_server = server_obj
        save_state()
        remember_working_server(server_obj)
        return True, "OK"
    except Exception as e:
        xray_process = None
        save_state()
        return False, str(e)

def test_socks_proxy_alive(port=SOCKS_PORT, timeout=5.0):
    r = probe_via_socks(port, "www.google.com", "/generate_204", timeout=timeout, read_bytes=256)
    if r.get("ok"):
        return True
    r2 = probe_via_socks(port, "cloudflare.com", "/cdn-cgi/trace", timeout=timeout, read_bytes=256)
    return bool(r2.get("ok"))

def _server_cooldown(server):
    with server_failure_lock:
        until = server_failure_cache.get(server.get("raw"), 0)
    return until > time.time()


def _mark_server_failure(server):
    if server and server.get("raw"):
        with server_failure_lock:
            server_failure_cache[server["raw"]] = time.time() + 180


def recover_working_server(exclude_ids=None, preferred_iso=None, gemini=False, target_main=True, force_reselect=False):
    global locked_country, last_failover_event, consecutive_probe_failures
    exclude_ids = set(exclude_ids or [])
    with xray_lock:
        for attempt in range(2):
            with server_pool_lock:
                pool = list(server_pool)
            current = current_server or {}
            current_raw = current.get("raw")
            if target_main and not preferred_iso and not force_reselect and current_raw and current_raw not in exclude_ids and current.get("id") not in exclude_ids:
                with working_servers_lock:
                    cur_entry = working_servers.get(current_raw, {})
                    has_faster = any(
                        (e.get("speedMbps") or 0) >= 10.0 and e.get("server", {}).get("raw") != current_raw
                        for e in working_servers.values()
                    )
                cur_spd = cur_entry.get("speedMbps")
                if not (isinstance(cur_spd, (int, float)) and cur_spd < 5.0 and has_faster):
                    if probe_exit_country(SOCKS_PORT, timeout=4.0).get("ok"):
                        remember_working_server(current, gemini=gemini)
                        return current

            candidates = []
            seen = set()
            for server in _working_candidates(pool, gemini=gemini):
                raw = server.get("raw")
                if not raw or raw in seen or raw in exclude_ids or server.get("id") in exclude_ids:
                    continue
                if _server_cooldown(server):
                    continue
                if preferred_iso and not gemini and country_of(server)[0] != preferred_iso:
                    continue
                candidates.append(server)
                seen.add(raw)

            if not candidates and preferred_iso and not gemini:
                for server in pool:
                    raw = server.get("raw")
                    if not raw or raw in seen or raw in exclude_ids or server.get("id") in exclude_ids:
                        continue
                    if country_of(server)[0] == preferred_iso:
                        candidates.append(server)
                        seen.add(raw)

            if gemini:
                with country_check_lock:
                    cached = [r for r in (country_check_state.get("results") or []) if r.get("full") and r.get("geminiOk")]
                preferred = []
                for result in cached:
                    server = next((s for s in pool if s.get("id") == result.get("bestServerId")), None)
                    if server and server.get("raw") in seen:
                        preferred.append(server)
                saved_fast = []
                with working_servers_lock:
                    for raw_k, entry in sorted(working_servers.items(), key=lambda kv: _entry_quality_score(kv[1]), reverse=True):
                        srv = entry.get("server")
                        if srv and srv.get("raw") in seen and entry.get("gemini") and srv not in preferred:
                            saved_fast.append(srv)
                tcp_cands = [s for s in candidates if (s.get("proto") or "").lower() not in ("hy2", "hysteria2") and "обход" not in (s.get("name") or "").lower()]
                us_nodes = [s for s in tcp_cands if country_of(s)[0] == "US" and s not in preferred and s not in saved_fast][:4]
                ai_nodes = [s for s in tcp_cands if "(ai)" in (s.get("name") or "").lower() and s not in preferred and s not in saved_fast and s not in us_nodes]
                eu_nodes = [s for s in tcp_cands if country_of(s)[0] in ("EE", "SE", "DE", "NL", "FI", "PL", "GB", "CH", "LV", "LT", "FR", "BG") and s not in preferred and s not in saved_fast and s not in us_nodes and s not in ai_nodes]
                rest_nodes = [s for s in candidates if s not in preferred and s not in saved_fast and s not in us_nodes and s not in ai_nodes and s not in eu_nodes]
                candidates = preferred + saved_fast + us_nodes + ai_nodes + eu_nodes + rest_nodes
            elif preferred_iso:
                with working_servers_lock:
                    saved_map = dict(working_servers)
                def _country_sort_key(s):
                    ent = saved_map.get(s.get("raw"), {})
                    if ent:
                        return -_entry_quality_score(ent)
                    nm = (s.get("name") or "").lower()
                    pr = (s.get("proto") or "").lower()
                    pen = 100 if "обход" in nm else 0
                    if pr in ("hy2", "hysteria2"):
                        pen += 40
                    if "(ai)" in nm:
                        pen -= 20
                    return pen
                candidates.sort(key=_country_sort_key)
            else:
                with working_servers_lock:
                    saved_map = dict(working_servers)
                known = [s for s in candidates if s.get("raw") in saved_map]
                known.sort(key=lambda s: _entry_quality_score(saved_map.get(s.get("raw"), {})), reverse=True)
                unknown = [s for s in candidates if s.get("raw") not in saved_map]
                tcp_nodes = [s for s in unknown if (s.get("proto") or "").lower() not in ("hy2", "hysteria2")]
                hy_nodes = [s for s in unknown if (s.get("proto") or "").lower() in ("hy2", "hysteria2")]
                ai_nodes = [s for s in tcp_nodes if "(AI)" in (s.get("name") or "") and "обход" not in (s.get("name") or "").lower()]
                normal_nodes = [s for s in tcp_nodes if s not in ai_nodes and "обход" not in (s.get("name") or "").lower()]
                bypass_nodes = [s for s in tcp_nodes if s not in ai_nodes and s not in normal_nodes]
                candidates = known + ai_nodes + normal_nodes + bypass_nodes + hy_nodes

            batch_limit = 16 if preferred_iso else 14
            top_batch = candidates[:batch_limit]
            allow_ru = (preferred_iso == "RU")
            if top_batch:
                with log_lock:
                    log_buffer.append(f"[Recovery] Fast batch-probing {len(top_batch)} candidates (iso={preferred_iso or 'any'}, gemini={gemini})...")
                winners = probe_batch_candidates(top_batch, timeout=5.5, gemini=gemini, measure_speed=True, check_services=True, allow_ru=allow_ru)
                for w in winners:
                    candidate = w["server"]
                    lat = w.get("latencyMs")
                    spd = w.get("speedMbps")
                    loc = w.get("loc")
                    if not target_main:
                        remember_working_server(candidate, gemini=True, latency_ms=lat, loc=loc, speed_mbps=spd, yt=w.get("yt"), x=w.get("x"), gpt=w.get("gpt"))
                        return candidate
                    ok, msg = start_xray(candidate, validate_connectivity=False)
                    if not ok:
                        _mark_server_failure(candidate)
                        continue
                    locked_country = loc or country_of(candidate)[0]
                    update_exit_country(locked_country)
                    consecutive_probe_failures = 0
                    last_failover_event = {
                        "from": current.get("id"),
                        "fromName": current.get("name"),
                        "to": candidate.get("id"),
                        "toName": candidate.get("name"),
                        "reason": "country_select" if preferred_iso else ("dead_node" if exclude_ids else "manual_select"),
                        "countryChanged": current_raw != candidate.get("raw"),
                        "at": int(time.time())
                    }
                    save_state()
                    remember_working_server(
                        candidate, gemini=bool(gemini or w.get("gemini")), latency_ms=lat, loc=loc, speed_mbps=spd,
                        yt=w.get("yt"), x=w.get("x"), gpt=w.get("gpt"),
                        claude=w.get("claude"), grok=w.get("grok"), pplx=w.get("pplx"), deepseek=w.get("deepseek")
                    )
                    with log_lock:
                        log_buffer.append(f"[Recovery] Switched to {candidate.get('id')} ({candidate.get('name')}, {lat}ms, {spd or '?'} Mbps)")
                    return candidate

            if attempt == 0 and subscription_url:
                with log_lock:
                    log_buffer.append("[Recovery] Batch returned 0 winners — forcing subscription refresh...")
                ok_ref, _ = refresh_subscription_pool(force=True)
                if ok_ref:
                    exclude_ids = set()
                    continue
            break

        for candidate in candidates[14:26]:
            with log_lock:
                log_buffer.append(f"[Failover] Checking fallback {candidate.get('name')}")
            if not validate_connectivity_for(candidate, timeout=4.5, gemini=gemini):
                _mark_server_failure(candidate)
                continue
            if not target_main:
                remember_working_server(candidate, gemini=True)
                return candidate
            ok, msg = start_xray(candidate, validate_connectivity=False)
            if not ok:
                _mark_server_failure(candidate)
                continue
            info = probe_exit_country(SOCKS_PORT, timeout=5.0)
            if not info.get("ok"):
                _mark_server_failure(candidate)
                continue
            locked_country = (info.get("loc") or "").upper()
            update_exit_country(locked_country)
            consecutive_probe_failures = 0
            last_failover_event = {
                "from": current.get("id"),
                "fromName": current.get("name"),
                "to": candidate.get("id"),
                "toName": candidate.get("name"),
                "reason": "dead_node" if exclude_ids else "manual_select",
                "countryChanged": current_raw != candidate.get("raw"),
                "at": int(time.time())
            }
            save_state()
            remember_working_server(candidate, gemini=gemini, loc=locked_country, latency_ms=info.get("latencyMs"))
            return candidate
    return None


def watchdog_loop():
    global consecutive_probe_failures, watchdog_paused, consecutive_gemini_failures
    last_probe_time = 0
    last_us_verify = 0
    last_if_check = 0
    last_sub_check = time.time()
    while True:
        try:
            time.sleep(3.0)
            if watchdog_paused:
                continue
            now = time.time()
            if now - last_if_check >= 12:
                last_if_check = now
                if _sync_network_interface():
                    with log_lock:
                        log_buffer.append(f"[Net] Network interface changed: tun={tun_active}, iface={outbound_interface}")
                    if current_server:
                        start_xray(current_server, validate_connectivity=False)
                        continue
            if now - last_sub_check >= 1800:
                last_sub_check = now
                threading.Thread(target=refresh_subscription_pool, kwargs={"force": True}, daemon=True).start()
            if not current_server:
                continue

            is_dead = (xray_process is None) or (xray_process.poll() is not None) or not is_port_listening(SOCKS_PORT)
            if is_dead:
                with log_lock:
                    log_buffer.append(f"[Watchdog] Xraycore stopped or port {SOCKS_PORT} down. Restarting the same server...")
                start_xray(current_server, validate_connectivity=False)
                continue

            if now - last_probe_time >= 20:
                last_probe_time = now
                info = probe_exit_country(SOCKS_PORT, timeout=4.5)
                if not info["ok"]:
                    if test_socks_proxy_alive(SOCKS_PORT, timeout=5.0):
                        info = {"ok": True, "loc": last_exit_country, "latencyMs": None}
                    else:
                        time.sleep(1.0)
                        info = probe_exit_country(SOCKS_PORT, timeout=4.5)
                if info["ok"]:
                    consecutive_probe_failures = 0
                    loc = (info.get("loc") or "").upper()
                    update_exit_country(loc)
                    enforce_country_lock(loc)
                    remember_working_server(current_server, latency_ms=info.get("latencyMs"), loc=loc)
                else:
                    consecutive_probe_failures += 1
                    with log_lock:
                        log_buffer.append(f"[Watchdog] Connectivity probe failed ({consecutive_probe_failures})")
                    if consecutive_probe_failures >= 3:
                        watchdog_paused = True
                        try:
                            failed = current_server or {}
                            candidate = recover_working_server(exclude_ids={failed.get("id"), failed.get("raw")}, preferred_iso=locked_country)
                            if not candidate and locked_country:
                                candidate = recover_working_server(exclude_ids={failed.get("id"), failed.get("raw")}, preferred_iso=None)
                        finally:
                            watchdog_paused = False
                        if candidate:
                            last_probe_time = 0
                        else:
                            consecutive_probe_failures = 0
                            with log_lock:
                                log_buffer.append("[Watchdog] No live alternative found; keeping the selected node")
                if now - last_us_verify >= 90:
                    last_us_verify = now
                    verify_us_tunnel()
                    if "auto-us" in domain_routes.values() or any(k in domain_routes for k in ("gemini.google.com", "aistudio.google.com")):
                        gem_ok = probe_gemini(US_SOCKS_PORT, timeout=7.0).get("ok", False)
                        if gem_ok:
                            consecutive_gemini_failures = 0
                        else:
                            consecutive_gemini_failures += 1
                            if consecutive_gemini_failures >= 3:
                                with log_lock:
                                    log_buffer.append("[Watchdog] Gemini tunnel unhealthy (3 checks). Searching replacement...")
                                con_gem = recover_working_server(gemini=True, target_main=False)
                                if con_gem and (not preferred_gemini_server or con_gem.get("raw") != preferred_gemini_server.get("raw")):
                                    consecutive_gemini_failures = 0
                                    remember_working_server(con_gem, gemini=True)
                                    if current_server:
                                        start_xray(current_server, validate_connectivity=False)
        except Exception:
            time.sleep(2.0)

def background_auto_recovery():
    global watchdog_paused
    time.sleep(2)
    refresh_subscription_pool(force=False)
    if watchdog_paused:
        return
    watchdog_paused = True
    try:
        main_alive = bool(current_server and is_port_listening(SOCKS_PORT) and test_socks_proxy_alive(SOCKS_PORT, timeout=4.5))
        if not main_alive:
            recover_working_server()
        if "auto-us" in domain_routes.values() and not probe_gemini(US_SOCKS_PORT, timeout=8.0).get("ok"):
            candidate = recover_working_server(gemini=True, target_main=False)
            if candidate and (not preferred_gemini_server or candidate.get("raw") != preferred_gemini_server.get("raw")):
                remember_working_server(candidate, gemini=True)
                if current_server:
                    start_xray(current_server, validate_connectivity=False)
    finally:
        watchdog_paused = False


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
    "estonia": "EE", "tallinn": "EE", "lithuania": "LT", "vilnius": "LT",
    "bulgaria": "BG", "sofia": "BG", "france": "FR", "paris": "FR",
    "italy": "IT", "milan": "IT", "rome": "IT", "czech": "CZ", "praha": "CZ",
    "austria": "AT", "vienna": "AT", "spain": "ES", "madrid": "ES",
    "turkey": "TR", "istanbul": "TR", "japan": "JP", "tokyo": "JP",
    "singapore": "SG", "canada": "CA", "toronto": "CA", "russia": "RU",
    "moscow": "RU", "moldova": "MD", "romania": "RO", "bucharest": "RO",
    "kazakhstan": "KZ", "almaty": "KZ", "hong kong": "HK",
    "switzerland": "CH", "zurich": "CH", "belgium": "BE", "brussels": "BE",
    "denmark": "DK", "copenhagen": "DK", "norway": "NO", "oslo": "NO",
    "israel": "IL", "dubai": "AE", "ukraine": "UA", "budapest": "HU",
    "hungary": "HU", "india": "IN", "brazil": "BR", "australia": "AU",
    "micronesia": "FM", "peru": "PE", "thailand": "TH", "bangkok": "TH",
    "ireland": "IE", "dublin": "IE", "portugal": "PT", "lisbon": "PT",
    "greece": "GR", "athens": "GR", "serbia": "RS", "belgrade": "RS",
    "slovakia": "SK", "slovenia": "SI", "croatia": "HR", "cyprus": "CY",
    "luxembourg": "LU", "iceland": "IS", "korea": "KR", "seoul": "KR",
    "taiwan": "TW", "taipei": "TW", "vietnam": "VN", "indonesia": "ID",
    "malaysia": "MY", "mexico": "MX", "argentina": "AR", "chile": "CL",
    "south africa": "ZA"
}

COUNTRY_NAMES_PY = {
    "US": "United States", "GB": "United Kingdom", "SE": "Sweden", "DE": "Germany",
    "NL": "Netherlands", "FI": "Finland", "PL": "Poland", "LV": "Latvia", "FR": "France",
    "IT": "Italy", "CZ": "Czechia", "AT": "Austria", "ES": "Spain", "TR": "Turkey",
    "JP": "Japan", "SG": "Singapore", "CA": "Canada", "RU": "Russia", "MD": "Moldova",
    "RO": "Romania", "KZ": "Kazakhstan", "AU": "Australia", "HK": "Hong Kong",
    "CH": "Switzerland", "BE": "Belgium", "DK": "Denmark", "NO": "Norway", "IL": "Israel",
    "AE": "UAE", "UA": "Ukraine", "HU": "Hungary", "BG": "Bulgaria", "BR": "Brazil", "IN": "India",
    "EE": "Estonia", "LT": "Lithuania", "FM": "Micronesia", "PE": "Peru", "TH": "Thailand",
    "IE": "Ireland", "PT": "Portugal", "GR": "Greece", "RS": "Serbia", "SK": "Slovakia",
    "SI": "Slovenia", "HR": "Croatia", "CY": "Cyprus", "LU": "Luxembourg", "IS": "Iceland",
    "KR": "South Korea", "TW": "Taiwan", "VN": "Vietnam", "ID": "Indonesia", "MY": "Malaysia",
    "MX": "Mexico", "AR": "Argentina", "CL": "Chile", "ZA": "South Africa"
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
    return _detect_tun_psutil()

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


_speed_probe_sem = threading.Semaphore(1)


def probe_services(port, timeout=6.0):
    hdr = "User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:136.0) Gecko/20100101 Firefox/136.0\r\nAccept: */*\r\n"
    out = {"yt": False, "x": False, "gpt": False, "claude": False, "grok": False, "pplx": False, "deepseek": False}
    try:
        with ThreadPoolExecutor(max_workers=4) as ex:
            f_yt = ex.submit(probe_via_socks, port, "www.youtube.com", "/", timeout, 512, hdr)
            f_x = ex.submit(probe_via_socks, port, "x.com", "/", timeout, 512, hdr)
            f_gpt = ex.submit(probe_via_socks, port, "chatgpt.com", "/", timeout, 512, hdr)
            f_claude = ex.submit(probe_via_socks, port, "claude.ai", "/", timeout, 512, hdr)
            f_grok = ex.submit(probe_via_socks, port, "grok.com", "/", timeout, 512, hdr)
            f_pplx = ex.submit(probe_via_socks, port, "www.perplexity.ai", "/", timeout, 512, hdr)
            f_ds = ex.submit(probe_via_socks, port, "chat.deepseek.com", "/", timeout, 512, hdr)
            out["yt"] = bool(f_yt.result().get("ok"))
            out["x"] = bool(f_x.result().get("ok"))
            out["gpt"] = bool(f_gpt.result().get("ok"))
            out["claude"] = bool(f_claude.result().get("ok"))
            out["grok"] = bool(f_grok.result().get("ok"))
            out["pplx"] = bool(f_pplx.result().get("ok"))
            out["deepseek"] = bool(f_ds.result().get("ok"))
    except Exception:
        pass
    return out


def probe_speed(port, size_bytes=500000, timeout=8.0):
    sock = None
    with _speed_probe_sem:
        try:
            sock = socket.create_connection(("127.0.0.1", port), timeout=timeout)
            sock.sendall(b"\x05\x01\x00")
            if sock.recv(2) != b"\x05\x00":
                return None
            host = b"speed.cloudflare.com"
            sock.sendall(b"\x05\x01\x00\x03" + bytes([len(host)]) + host + (443).to_bytes(2, "big"))
            rh = b""
            while len(rh) < 4:
                chunk = sock.recv(4 - len(rh))
                if not chunk:
                    return None
                rh += chunk
            if rh[1] != 0:
                return None
            atyp = rh[3]
            if atyp == 1:
                rem = 6
            elif atyp == 3:
                lb = sock.recv(1)
                if not lb:
                    return None
                rem = lb[0] + 2
            elif atyp == 4:
                rem = 18
            else:
                return None
            while rem > 0:
                chunk = sock.recv(rem)
                if not chunk:
                    break
                rem -= len(chunk)
            if ssl is None:
                return None
            ctx = ssl.create_default_context()
            ctx.check_hostname = False
            ctx.verify_mode = ssl.CERT_NONE
            ss = ctx.wrap_socket(sock, server_hostname="speed.cloudflare.com")
            sock = None
            ss.settimeout(timeout)
            req = f"GET /__down?bytes={int(size_bytes)} HTTP/1.1\r\nHost: speed.cloudflare.com\r\nConnection: close\r\n\r\n".encode("ascii")
            ss.sendall(req)
            total = 0
            header_done = False
            buf = b""
            t_dl = None
            while True:
                chunk = ss.recv(32768)
                if not chunk:
                    break
                if not header_done:
                    buf += chunk
                    idx = buf.find(b"\r\n\r\n")
                    if idx != -1:
                        header_done = True
                        t_dl = time.time()
                        total += len(buf) - (idx + 4)
                        buf = b""
                else:
                    total += len(chunk)
            try:
                ss.close()
            except Exception:
                pass
            if not t_dl or total < 50000:
                return None
            dt = max(0.05, time.time() - t_dl)
            return round((total * 8 / dt) / 1e6, 1)
        except Exception:
            return None
        finally:
            if sock:
                try:
                    sock.close()
                except Exception:
                    pass

def verify_us_tunnel():
    """Probe the US inbound's real exit country. A node that is only *named*
    US must never be reported as a working US tunnel."""
    global us_exit_country
    if not is_port_listening(US_SOCKS_PORT):
        us_exit_country = None
        return None
    info = probe_exit_country(US_SOCKS_PORT, timeout=5.0)
    if not info.get("ok"):
        us_exit_country = None
        return None
    loc = (info.get("loc") or "").upper() or None
    us_exit_country = loc
    if loc and us_declared_country and us_declared_country == "US" and loc != "US":
        with log_lock:
            log_buffer.append(f"[US] Gemini US tunnel exits {loc}, not US — node metadata is wrong")
    return loc


def update_exit_country(loc):
    global last_exit_country, exit_mismatch
    loc = (loc or "").upper() or None
    prev = last_exit_country
    last_exit_country = loc
    exit_mismatch = bool(loc and locked_country and loc != locked_country)
    if exit_mismatch and prev != loc:
        with log_lock:
            log_buffer.append(f"[Watchdog] Exit country mismatch: locked {locked_country}, actual {loc}")


def _verified_exit_map():
    """Server id -> verified exit country, taken from the real country-check probe."""
    with country_check_lock:
        results = list(country_check_state.get("results") or [])
    out = {}
    for r in results:
        sid = r.get("bestServerId")
        ec = (r.get("exitCountry") or "").upper()
        if sid and ec:
            out[sid] = ec
    return out


def country_lock_candidate(iso, exclude_id=None):
    """Pick a node declared as `iso` whose verified exit country also matches."""
    if not iso:
        return None
    with server_pool_lock:
        pool = list(server_pool)
    verified = _verified_exit_map()
    fallback = None
    for s in pool:
        sid = s.get("id")
        if not sid or not s.get("raw") or sid == exclude_id:
            continue
        if country_of(s)[0] != iso:
            continue
        if verified.get(sid) == iso:
            return s
        if sid not in verified and fallback is None:
            fallback = s
    return fallback


def enforce_country_lock(actual_loc):
    """Guarantee: the exit country stays the one the user selected."""
    global country_lock_misses, watchdog_paused, last_failover_event, locked_country
    if not locked_country or not actual_loc:
        country_lock_misses = 0
        return
    if actual_loc == locked_country:
        country_lock_misses = 0
        return
    country_lock_misses += 1
    if country_lock_misses < 2:
        return
    country_lock_misses = 0
    prev_server = current_server or {}
    cand = country_lock_candidate(locked_country, exclude_id=prev_server.get("id"))
    if not cand:
        with log_lock:
            log_buffer.append(f"[Watchdog] Country lock {locked_country} violated by {actual_loc}: no verified {locked_country} node in pool")
        return
    with log_lock:
        log_buffer.append(f"[Watchdog] Country lock {locked_country} violated by {actual_loc} -> switching to {cand.get('name')}")
    watchdog_paused = True
    try:
        ok, msg = start_xray(cand, validate_connectivity=False)
    finally:
        watchdog_paused = False
    if ok:
        info = probe_exit_country(SOCKS_PORT, timeout=4.0)
        newloc = (info.get("loc") or "").upper() if info.get("ok") else None
        update_exit_country(newloc)
        last_failover_event = {
            "from": prev_server.get("id"),
            "fromName": prev_server.get("name"),
            "to": cand.get("id"),
            "toName": cand.get("name"),
            "reason": "country_lock",
            "countryChanged": bool(newloc and newloc != actual_loc),
            "at": int(time.time())
        }
        save_state()
    else:
        with log_lock:
            log_buffer.append(f"[Watchdog] Country lock switch failed: {msg}")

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
    results.sort(key=lambda e: (
        not e.get("full"),
        not e.get("working"),
        -(e.get("speedMbps") or 0.0),
        e["latencyMs"] if e["latencyMs"] is not None else 10 ** 9,
        e["name"]
    ))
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
            if name.startswith("westprobe_") or name.startswith("westbatch_"):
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
    pool = [s for s in pool if s.get("raw")]

    by_country = {}
    for s in pool:
        iso, cname = country_of(s)
        if not iso:
            continue
        by_country.setdefault(iso, {"name": cname, "items": []})["items"].append(s)

    results_map = {
        iso: {
            "code": iso, "name": grp["name"], "full": False, "working": False,
            "bestServerId": None, "bestServerName": None, "latencyMs": None,
            "speedMbps": None, "exitCountry": None, "geminiOk": False,
            "ytOk": False, "xOk": False, "gptOk": False,
            "claudeOk": False, "grokOk": False, "pplxOk": False, "deepseekOk": False,
            "nodesChecked": 0, "reason": None
        }
        for iso, grp in by_country.items()
    }

    if not by_country:
        _finish_country_check([])
        return

    with country_check_lock:
        country_check_state = {"state": "running", "progress": {"done": 0, "total": 0}, "results": [], "finishedAt": None}

    ping_res = {}
    with ThreadPoolExecutor(max_workers=32) as ex:
        futs = {ex.submit(tcp_ping, s.get("host"), s.get("port", 443), 1.8): s.get("id") for s in pool}
        for fut, sid in futs.items():
            try:
                ping_res[sid] = fut.result()
            except Exception:
                ping_res[sid] = None

    def node_score(s):
        lat = ping_res.get(s.get("id"))
        if lat is None:
            return 10 ** 9
        penalty = 0
        nm = (s.get("name") or "").lower()
        pr = (s.get("proto") or "").lower()
        if "обход" in nm:
            penalty += 150
        if pr in ("hy2", "hysteria2"):
            penalty += 50
        if "(ai)" in nm:
            penalty -= 80
        return lat + penalty

    probe_candidates = []
    for iso in sorted(by_country.keys()):
        items = sorted(by_country[iso]["items"], key=node_score)
        picked = [s for s in items if ping_res.get(s.get("id")) is not None][:4]
        if not picked:
            picked = items[:2]
        for s in picked:
            ob = parse_link_to_outbound(s.get("raw"))
            if ob:
                probe_candidates.append({"iso": iso, "countryName": by_country[iso]["name"], "server": s})

    if not probe_candidates:
        for entry in results_map.values():
            entry["reason"] = "Нет узлов с корректной конфигурацией"
        _finish_country_check(list(results_map.values()))
        return

    with country_check_lock:
        country_check_state["progress"] = {"done": 0, "total": len(probe_candidates)}

    node_results = []
    BATCH_SIZE = 10
    for b_start in range(0, len(probe_candidates), BATCH_SIZE):
        batch = probe_candidates[b_start:b_start + BATCH_SIZE]
        ports = _acquire_probe_port(count=len(batch))
        if not ports:
            continue
        direct_ob = {"protocol": "freedom", "tag": "direct"}
        _apply_interface(direct_ob)
        inbounds, outbounds, rules = [], [direct_ob], []
        mapped = []
        for item, port in zip(batch, ports):
            srv = item["server"]
            ob = parse_link_to_outbound(srv.get("raw"))
            if not ob:
                continue
            tag = f"probe_{port}"
            ob["tag"] = tag
            ob["mux"] = {"enabled": False, "concurrency": -1}
            _apply_interface(ob)
            outbounds.append(ob)
            inbounds.append({
                "tag": tag + "_in",
                "protocol": "socks",
                "listen": "127.0.0.1",
                "port": port,
                "sniffing": {"enabled": True, "destOverride": ["http", "tls"]},
                "settings": {"udp": False, "auth": "noauth", "userLevel": 0}
            })
            rules.append({"type": "field", "inboundTag": [tag + "_in"], "outboundTag": tag})
            mapped.append({**item, "port": port})

        if not mapped:
            _release_probe_port(ports)
            continue

        probe_cfg = {
            "log": {"loglevel": "none"},
            "dns": _build_dns_config(),
            "policy": {"levels": {"0": {"handshake": 6, "connIdle": 20}, "8": {"handshake": 6, "connIdle": 20}}},
            "inbounds": inbounds,
            "outbounds": outbounds,
            "routing": {"domainStrategy": "AsIs", "rules": rules}
        }
        probe_dir = tempfile.mkdtemp(prefix="westprobe_")
        proc = None
        try:
            cfg_path = os.path.join(probe_dir, "probe_config.json")
            with open(cfg_path, "w", encoding="utf-8") as f:
                json.dump(probe_cfg, f, ensure_ascii=False)
            proc = subprocess.Popen(
                [XRAY_EXE, "run", "--path", cfg_path, "--asset-dir", CORE_DIR],
                creationflags=CREATION_FLAGS,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL
            )
            first_port = mapped[0]["port"]
            booted = False
            deadline = time.time() + 5.0
            while time.time() < deadline:
                if proc.poll() is not None:
                    break
                if is_port_listening(first_port):
                    booted = True
                    break
                time.sleep(0.1)
            if booted:
                time.sleep(0.25)

                def probe_node(n):
                    srv = n["server"]
                    out = {
                        "iso": n["iso"], "server": srv, "id": srv.get("id"), "name": srv.get("name"),
                        "traffic": False, "gemini": False, "blocked": False,
                        "yt": False, "x": False, "gpt": False,
                        "claude": False, "grok": False, "pplx": False, "deepseek": False,
                        "loc": None, "latency": None, "speed": None
                    }
                    cf = probe_exit_country(n["port"], timeout=7.5)
                    out["traffic"] = cf["ok"]
                    out["loc"] = cf.get("loc")
                    out["latency"] = cf.get("latencyMs")
                    if cf["ok"]:
                        g = probe_gemini(n["port"], timeout=7.5)
                        out["gemini"] = g["ok"]
                        out["blocked"] = g.get("blocked", False)
                        svc = probe_services(n["port"], timeout=6.0)
                        out["yt"] = svc["yt"]
                        out["x"] = svc["x"]
                        out["gpt"] = svc["gpt"]
                        out["claude"] = svc["claude"]
                        out["grok"] = svc["grok"]
                        out["pplx"] = svc["pplx"]
                        out["deepseek"] = svc["deepseek"]
                        spd = probe_speed(n["port"], size_bytes=500000, timeout=8.0)
                        out["speed"] = spd
                        if not (out["loc"] == "RU" and n["iso"] != "RU"):
                            remember_working_server(
                                srv, gemini=out["gemini"], latency_ms=out["latency"], loc=out["loc"],
                                speed_mbps=spd, yt=out["yt"], x=out["x"], gpt=out["gpt"],
                                claude=out["claude"], grok=out["grok"], pplx=out["pplx"], deepseek=out["deepseek"]
                            )
                    with country_check_lock:
                        if country_check_state.get("state") == "running":
                            country_check_state["progress"]["done"] += 1
                    return out

                with ThreadPoolExecutor(max_workers=4) as ex:
                    futs = [ex.submit(probe_node, n) for n in mapped]
                    for fut in futs:
                        try:
                            node_results.append(fut.result())
                        except Exception:
                            pass
            else:
                with country_check_lock:
                    if country_check_state.get("state") == "running":
                        country_check_state["progress"]["done"] += len(mapped)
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
            _release_probe_port(ports)

    for r in node_results:
        entry = results_map.get(r["iso"])
        if not entry:
            continue
        entry["nodesChecked"] += 1
        if not r["traffic"]:
            continue
        if r["loc"] == "RU" and r["iso"] != "RU":
            continue
        loc_ok = (not r["loc"]) or (r["loc"] == r["iso"])
        is_full = bool(r["gemini"] and loc_ok and (r["yt"] or r["x"] or r["gpt"]))
        ai_cnt = sum(1 for k in ("gemini", "gpt", "claude", "grok", "pplx", "deepseek") if r.get(k))
        cand_score = (r.get("speed") or 0.0) * 14.0 - ((r.get("latency") or 9999) / 100.0) + (80.0 if is_full else 0.0) + (40.0 if loc_ok else 0.0) + ai_cnt * 10.0
        cur_score = (entry.get("speedMbps") or 0.0) * 14.0 - ((entry.get("latencyMs") or 9999) / 100.0) + (80.0 if entry.get("full") else 0.0)
        if (not entry["working"]) or (cand_score > cur_score):
            entry["working"] = True
            entry["full"] = is_full
            entry["bestServerId"] = r["id"]
            entry["bestServerName"] = r["name"]
            entry["latencyMs"] = r["latency"]
            entry["speedMbps"] = r.get("speed")
            entry["exitCountry"] = r["loc"] or r["iso"]
            entry["geminiOk"] = bool(r["gemini"])
            entry["ytOk"] = bool(r["yt"])
            entry["xOk"] = bool(r["x"])
            entry["gptOk"] = bool(r["gpt"])
            entry["claudeOk"] = bool(r.get("claude"))
            entry["grokOk"] = bool(r.get("grok"))
            entry["pplxOk"] = bool(r.get("pplx"))
            entry["deepseekOk"] = bool(r.get("deepseek"))
            entry["reason"] = None if is_full else (
                f"Выход через {r['loc']}" if not loc_ok else (
                    "Gemini недоступен, но остальные сервисы работают" if not r["gemini"] else None
                )
            )

    for iso, entry in results_map.items():
        if entry["full"] or entry["working"]:
            continue
        checked = [r for r in node_results if r["iso"] == iso]
        if not checked:
            entry["reason"] = "Нет узлов с доступом"
        elif any(r["traffic"] and r["loc"] == "RU" and iso != "RU" for r in checked):
            entry["reason"] = "Узел выходит через RU вместо выбранной страны"
        elif any(r["blocked"] for r in checked):
            entry["reason"] = "Gemini заблокирован в этом регионе"
        else:
            entry["reason"] = "Узлы не пропускают реальный трафик"

    _finish_country_check(list(results_map.values()))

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
                working_count = len([r for r in (country_check_state.get("results") or []) if r.get("working") or r.get("full")])
                check_state = country_check_state.get("state")
                check_finished = country_check_state.get("finishedAt")
            cur_meta = {}
            if current_server and current_server.get("raw"):
                with working_servers_lock:
                    cur_meta = working_servers.get(current_server["raw"], {})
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
                "tunBypassInterface": outbound_interface,
                "failoverActive": consecutive_probe_failures >= 3,
                "failoverEvent": last_failover_event,
                "lockedCountry": locked_country,
                "exitCountry": last_exit_country,
                "exitMismatch": exit_mismatch,
                "usExitCountry": us_exit_country,
                "usDeclaredCountry": us_declared_country,
                "speedMbps": cur_meta.get("speedMbps"),
                "countryCheck": {"state": check_state, "finishedAt": check_finished, "fullCount": full_count, "workingCount": working_count}
            }
            self.send_json(200, resp)

        elif path == "/servers":
            with server_pool_lock:
                pool_copy = list(server_pool)
            with working_servers_lock:
                ws_meta = {}
                for s in pool_copy:
                    ent = working_servers.get(s.get("raw"))
                    if ent:
                        ws_meta[s.get("id")] = {
                            "speedMbps": ent.get("speedMbps"),
                            "latencyMs": ent.get("latencyMs"),
                            "loc": ent.get("loc"),
                            "gemini": ent.get("gemini"),
                            "yt": ent.get("yt"),
                            "x": ent.get("x"),
                            "gpt": ent.get("gpt"),
                            "claude": ent.get("claude"),
                            "grok": ent.get("grok"),
                            "pplx": ent.get("pplx"),
                            "deepseek": ent.get("deepseek")
                        }
            sub_info = ""
            try:
                if os.path.exists(SUB_META_FILE):
                    with open(SUB_META_FILE, "r", encoding="utf-8") as f:
                        meta = json.load(f)
                        sub_info = meta.get("subInfo") or ""
            except Exception:
                pass
            self.send_json(200, {
                "success": True,
                "servers": pool_copy,
                "workingMeta": ws_meta,
                "subscriptionUrl": subscription_url,
                "subInfo": sub_info
            })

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
            info = probe_exit_country(SOCKS_PORT, timeout=4.5)
            svc = {"yt": False, "x": False, "gpt": False, "claude": False, "grok": False, "pplx": False, "deepseek": False}
            spd = None
            if info["ok"]:
                gem = probe_gemini(US_SOCKS_PORT, timeout=12.0) if is_port_listening(US_SOCKS_PORT) else probe_gemini(SOCKS_PORT, timeout=12.0)
                svc = probe_services(SOCKS_PORT, timeout=5.0)
                if current_server and current_server.get("raw"):
                    with working_servers_lock:
                        ent = working_servers.get(current_server["raw"], {})
                        spd = ent.get("speedMbps")
                        spd_age = time.time() - (ent.get("at") or 0)
                    if spd is None or spd_age > 300:
                        fresh_spd = probe_speed(SOCKS_PORT, size_bytes=600000, timeout=7.0)
                        if fresh_spd is not None:
                            spd = fresh_spd
                    remember_working_server(
                        current_server, gemini=gem.get("ok", False), latency_ms=info.get("latencyMs"),
                        loc=info.get("loc"), speed_mbps=spd, yt=svc["yt"], x=svc["x"], gpt=svc["gpt"],
                        claude=svc["claude"], grok=svc["grok"], pplx=svc["pplx"], deepseek=svc["deepseek"]
                    )
            else:
                gem = {"ok": False, "blocked": False, "latencyMs": None}
            self.send_json(200, {
                "success": True,
                "active": info["ok"],
                "exitCountry": info.get("loc"),
                "latencyMs": info.get("latencyMs"),
                "speedMbps": spd,
                "ytOk": svc["yt"],
                "xOk": svc["x"],
                "gptOk": svc["gpt"],
                "claudeOk": svc.get("claude", False),
                "grokOk": svc.get("grok", False),
                "pplxOk": svc.get("pplx", False),
                "deepseekOk": svc.get("deepseek", False),
                "geminiOk": gem.get("ok", False),
                "geminiBlocked": gem.get("blocked", False),
                "lockedCountry": locked_country,
                "usExitCountry": us_exit_country,
                "usDeclaredCountry": us_declared_country
            })

        elif path in ("/pac", "/pac.js", "/proxy.pac"):
            pac_str = get_default_pac_script()
            body = pac_str.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/x-ns-proxy-autoconfig; charset=utf-8")
            self.send_header("Access-Control-Allow-Origin", "*")
            # Firefox caches a PAC for minutes; a stale copy means stale routing.
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
            self.send_header("Pragma", "no-cache")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        elif path == "/logs":
            with log_lock:
                recent = list(log_buffer)[-100:]
            self.send_json(200, {"success": True, "logs": recent})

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
            tun_name = detect_foreign_tun()
            if not us_alive and is_port_listening(US_SOCKS_PORT):
                recs.append("US-туннель Gemini не проходит проверку. Выберите проверенный узел в разделе Gemini или обновите подписку.")
            if locked_country and last_exit_country and last_exit_country != locked_country:
                recs.append(f"Фактическая страна выхода — {last_exit_country}, хотя выбрана {locked_country}. Выберите узел нужной страны или дождитесь автоматического переключения.")
            if tun_name and not outbound_interface:
                recs.append(f"Обнаружен системный TUN-адаптер '{tun_name}'. West пока не может выделить физический сетевой адаптер для обхода; выберите рабочий сетевой адаптер в параметре WEST_INTERFACE.")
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
        global current_server, server_pool, locked_country, watchdog_paused, preferred_gemini_server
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
            global watchdog_paused, domain_routes, last_domain_routes_sig
            server = data.get("server")
            if (not isinstance(server, dict) or not server.get("raw")):
                sid = data.get("id") or data.get("serverId")
                server = None
                if sid:
                    with server_pool_lock:
                        pool_snapshot = list(server_pool)
                    for s in pool_snapshot:
                        if s.get("id") == sid:
                            server = s
                            break
            if not isinstance(server, dict) or not server.get("raw"):
                self.send_json(400, {"success": False, "error": "Unknown or incomplete server", "activeServer": current_server})
                return

            watchdog_paused = True
            try:
                declared = country_of(server)[0]
                prev_server = current_server
                prev_locked = locked_country
                success, msg = start_xray(server)
                dead_node = False
                if success:
                    locked_country = declared
                    info = probe_exit_country(SOCKS_PORT, timeout=4.0)
                    actual = (info.get("loc") or "").upper() if info.get("ok") else None
                    if not info.get("ok"):
                        dead_node = True
                        exclude = {server.get("id")}
                        if prev_server:
                            exclude.add(prev_server.get("id"))
                        candidate = recover_working_server(exclude_ids=exclude, preferred_iso=declared)
                        if candidate:
                            success = True
                            msg = f"{server.get('name')}: нет трафика — автоматически выбран {candidate.get('name')}"
                        elif prev_server and prev_server.get("id") != server.get("id"):
                            rb_ok, rb_msg = start_xray(prev_server, validate_connectivity=False)
                            if rb_ok:
                                locked_country = prev_locked
                                info_rb = probe_exit_country(SOCKS_PORT, timeout=4.0)
                                update_exit_country((info_rb.get("loc") or "").upper() if info_rb.get("ok") else None)
                                success = False
                                msg = f"{server.get('name')}: нет трафика — возврат на {prev_server.get('name')}"
                            else:
                                msg = f"{server.get('name')}: нет трафика; возврат не удался ({rb_msg})"
                        else:
                            success = False
                            msg = f"{server.get('name')}: нет трафика"
                    if success and not dead_node:
                        update_exit_country(actual)
                    if success and not dead_node and actual and declared != actual:
                        with log_lock:
                            log_buffer.append(f"[Select] {server.get('name')} exits {actual}, declared {declared} — keeping the verified connection")
                        locked_country = actual
                        update_exit_country(actual)
                    save_state()
                resp = {
                    "success": success,
                    "message": msg,
                    "activeServer": current_server,
                    "lockedCountry": locked_country,
                    "exitCountry": last_exit_country,
                    "countryMismatch": bool(locked_country and last_exit_country and locked_country != last_exit_country)
                }
                self.send_json(200 if success else 400, resp)
            finally:
                watchdog_paused = False

        elif path == "/select_country":
            iso = str(data.get("iso") or "").strip().upper()
            if not iso or len(iso) != 2:
                self.send_json(400, {"success": False, "error": "Invalid country code"})
                return
            watchdog_paused = True
            try:
                candidate = recover_working_server(exclude_ids=set(), preferred_iso=iso, gemini=False, target_main=True)
                if candidate:
                    with working_servers_lock:
                        meta = working_servers.get(candidate.get("raw"), {})
                    self.send_json(200, {
                        "success": True,
                        "server": candidate,
                        "activeServer": current_server,
                        "lockedCountry": locked_country,
                        "exitCountry": last_exit_country,
                        "speedMbps": meta.get("speedMbps"),
                        "latencyMs": meta.get("latencyMs"),
                        "ytOk": meta.get("yt"),
                        "xOk": meta.get("x"),
                        "gptOk": meta.get("gpt"),
                        "geminiOk": meta.get("gemini"),
                        "countryMismatch": bool(locked_country and last_exit_country and locked_country != last_exit_country)
                    })
                else:
                    self.send_json(200, {"success": False, "error": f"В стране {iso} нет рабочих узлов"})
            finally:
                watchdog_paused = False

        elif path == "/sync_servers":
            srvs = data.get("servers", [])
            replace_pool = bool(data.get("replace"))
            if isinstance(srvs, list):
                merged = []
                seen_raw = set()
                seen_ids = set()
                for s in srvs:
                    if not isinstance(s, dict) or not s.get("raw"):
                        continue
                    if s.get("host") == "0.0.0.0" or int(s.get("port") or 0) <= 1:
                        continue
                    raw = s.get("raw")
                    sid = s.get("id")
                    if raw in seen_raw or (sid and sid in seen_ids):
                        continue
                    merged.append(s)
                    seen_raw.add(raw)
                    if sid:
                        seen_ids.add(sid)
                _repair_server_flags(merged)
                if replace_pool:
                    with working_servers_lock:
                        stale = [k for k in list(working_servers.keys()) if k not in seen_raw]
                        for k in stale:
                            del working_servers[k]
                        global preferred_gemini_server
                        if preferred_gemini_server and preferred_gemini_server.get("raw") not in seen_raw:
                            preferred_gemini_server = None
                        _atomic_write_json(WORKING_SERVERS_FILE, {"servers": working_servers, "gemini": preferred_gemini_server})
                else:
                    with working_servers_lock:
                        saved_entries = list(working_servers.values())
                    for entry in saved_entries:
                        s = entry.get("server") if isinstance(entry, dict) else None
                        if not s or not s.get("raw"):
                            continue
                        raw = s.get("raw")
                        sid = s.get("id")
                        if raw in seen_raw or (sid and sid in seen_ids):
                            continue
                        merged.append(s)
                        seen_raw.add(raw)
                        if sid:
                            seen_ids.add(sid)
                with server_pool_lock:
                    old_raws = {s.get("raw") for s in server_pool if s.get("raw")}
                    server_pool = merged
                _atomic_write_json(SERVERS_CACHE_FILE, merged)
                if seen_raw != old_raws and merged:
                    with country_check_lock:
                        busy = country_check_state.get("state") == "running"
                    if not busy:
                        threading.Thread(target=run_country_check, daemon=True).start()
                self.send_json(200, {"success": True, "count": len(merged)})
            else:
                self.send_json(400, {"success": False, "error": "Invalid servers list"})

        elif path == "/set_pac":
            pac_str = data.get("pac") or data.get("pacScript") or ""
            if pac_str:
                global latest_pac_content
                latest_pac_content = str(pac_str)
                persisted = save_pac_to_disk(latest_pac_content)
                self.send_json(200, {"success": True, "persisted": persisted})
            else:
                self.send_json(400, {"success": False, "error": "Empty pac"})

        elif path == "/set_domain_routes":
            routes = data.get("domainRoutes", {})
            if isinstance(routes, dict):
                routes = sanitize_domain_routes(
                    {str(k): v for k, v in routes.items() if k and isinstance(v, str)})
                global domain_routes, last_domain_routes_sig
                sig = json.dumps(routes, sort_keys=True, ensure_ascii=False)
                with domain_routes_lock:
                    domain_routes = routes
                changed = (sig != last_domain_routes_sig)
                last_domain_routes_sig = sig
                try:
                    with open(DOMAIN_ROUTES_FILE, "w", encoding="utf-8") as f:
                        json.dump(routes, f, ensure_ascii=False, indent=2)
                except Exception:
                    pass
                # Never restart the core for an unchanged routing table: every
                # restart drops all live browser connections (that was a defect).
                if not changed or not current_server:
                    self.send_json(200, {"success": True, "count": len(routes), "restarted": False, "changed": changed})
                else:
                    ok, msg = start_xray(current_server)
                    self.send_json(200 if ok else 500, {"success": ok, "message": msg, "count": len(routes), "restarted": True, "changed": True})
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

        elif path == "/auto_main":
            watchdog_paused = True
            try:
                candidate = recover_working_server(force_reselect=True)
                if candidate:
                    with working_servers_lock:
                        meta = working_servers.get(candidate.get("raw"), {})
                    self.send_json(200, {
                        "success": True,
                        "server": candidate,
                        "activeServer": current_server,
                        "exitCountry": last_exit_country,
                        "speedMbps": meta.get("speedMbps"),
                        "latencyMs": meta.get("latencyMs")
                    })
                else:
                    self.send_json(200, {"success": False, "error": "Не найден узел с реальным трафиком"})
            finally:
                watchdog_paused = False

        elif path == "/auto_gemini":
            watchdog_paused = True
            try:
                candidate = recover_working_server(gemini=True, target_main=False)
                if candidate:
                    remember_working_server(candidate, gemini=True)
                    with domain_routes_lock:
                        for domain in GEMINI_SERVICE_DOMAINS:
                            if domain not in domain_routes or domain_routes[domain] != "direct":
                                domain_routes[domain] = "auto-us"
                    save_state()
                    ok, msg = start_xray(current_server, validate_connectivity=False) if current_server else (True, "OK")
                    verify_us_tunnel()
                    self.send_json(200 if ok else 500, {
                        "success": ok,
                        "server": candidate,
                        "serverId": "auto-us",
                        "resolvedServerId": candidate["id"],
                        "exitCountry": us_exit_country,
                        "domainRoutes": domain_routes,
                        "message": msg
                    })
                else:
                    self.send_json(200, {"success": False, "error": "Не найден узел, который открывает Gemini"})
            finally:
                watchdog_paused = False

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

            def score_node(item):
                sid, lat, s = item
                proto = (s.get("proto") or "").lower()
                name = (s.get("name") or "").lower()
                sni = (s.get("sni") or "").lower()
                penalty = 0
                if proto in ("hy2", "hysteria2"):
                    penalty += 80
                if "обход" in name:
                    penalty += 150
                if lat < 10 and not ("russia" in name or "🇷🇺" in name or ".ru" in sni):
                    penalty += 400
                if "(ai)" in name:
                    penalty -= 80
                return lat + penalty

            raw_results.sort(key=score_node)
            selectable = raw_results
            min_id = selectable[0][0] if selectable else None
            min_lat = results.get(min_id) if min_id else None

            with working_servers_lock:
                ws_meta = {}
                for s in servers:
                    ent = working_servers.get(s.get("raw"))
                    if ent:
                        ws_meta[s.get("id")] = {
                            "speedMbps": ent.get("speedMbps"),
                            "latencyMs": ent.get("latencyMs"),
                            "loc": ent.get("loc"),
                            "gemini": ent.get("gemini"),
                            "yt": ent.get("yt"),
                            "x": ent.get("x"),
                            "gpt": ent.get("gpt")
                        }

            self.send_json(200, {
                "success": True,
                "results": results,
                "workingMeta": ws_meta,
                "minPingId": min_id,
                "minLatency": min_lat
            })

        elif path == "/sync_subscription":
            url = (data.get("url") or "").strip()
            sub_info = (data.get("subInfo") or "").strip()
            if data.get("clear"):
                save_subscription_meta("", "")
                with server_pool_lock:
                    server_pool = []
                with working_servers_lock:
                    working_servers.clear()
                    preferred_gemini_server = None
                    _atomic_write_json(WORKING_SERVERS_FILE, {"servers": working_servers, "gemini": None})
                _atomic_write_json(SERVERS_CACHE_FILE, [])
                stop_xray()
                current_server = None
                locked_country = None
                save_state()
                self.send_json(200, {"success": True, "cleared": True})
                return
            save_subscription_meta(url, sub_info)
            if url and data.get("refresh"):
                ok, cnt = refresh_subscription_pool(url=url, force=True)
                self.send_json(200, {"success": ok, "count": cnt})
                return
            self.send_json(200, {"success": True, "url": url})

        elif path == "/fetch_sub":
            url = data.get("url", "").strip()
            if not url:
                self.send_json(400, {"success": False, "error": "URL не указан"})
                return

            raw_text, headers_dict, err = fetch_subscription_text(url, timeout=10)
            if raw_text:
                sub_info = _format_sub_userinfo(headers_dict)
                save_subscription_meta(url, sub_info)
                self.send_json(200, {
                    "success": True,
                    "data": raw_text,
                    "headers": headers_dict,
                    "subInfo": sub_info
                })
            else:
                self.send_json(200, {"success": False, "error": err})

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
        load_subscription_meta()
        load_server_pool()
        load_country_check_cache()
        load_working_servers()
        _configure_physical_interface()
        if not can_bind_port(SERVICE_PORT):
            release_service_port()
        stop_xray()

        server = ThreadedHTTPServer(("127.0.0.1", SERVICE_PORT), CoreHandler)
        api_thread = threading.Thread(target=server.serve_forever, daemon=True)
        api_thread.start()

        refresh_subscription_pool(force=False)

        if current_server:
            ok, _ = start_xray(current_server)
            if not ok:
                current_server = None
        if not current_server:
            global locked_country
            locked_country = None
            cand = recover_working_server()
            if not cand:
                with log_lock:
                    log_buffer.append("[Start] No working server found during startup")

        # Start automated background watchdog
        watchdog_t = threading.Thread(target=watchdog_loop, daemon=True)
        watchdog_t.start()

        threading.Thread(target=verify_us_tunnel, daemon=True).start()
        threading.Thread(target=background_auto_recovery, daemon=True).start()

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
