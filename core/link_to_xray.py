import json
import base64
import urllib.parse


def clean_unquote(s):
    if not s:
        return ""
    try:
        return urllib.parse.unquote(s)
    except Exception:
        return s


def safe_int_port(port_val, default=443):
    try:
        p = int(port_val)
        if 1 <= p <= 65535:
            return p
    except Exception:
        pass
    return default


def _is_truthy(val):
    return str(val or "").strip().lower() in ("1", "true", "yes", "on")


def _inject_sockopt(outbound):
    if outbound and isinstance(outbound, dict):
        stream = outbound.setdefault("streamSettings", {})
        so = stream.setdefault("sockopt", {})
        so.setdefault("tcpKeepAliveIdle", 30)
        so.setdefault("tcpKeepAliveInterval", 15)
        so.setdefault("tcpNoDelay", True)
    return outbound


def _apply_tls_extensions(tls_set, qs):
    alpn_raw = qs.get("alpn", [""])[0]
    if alpn_raw:
        alpn_list = [x.strip() for x in clean_unquote(alpn_raw).split(",") if x.strip()]
        if alpn_list:
            tls_set["alpn"] = alpn_list
    pcs = qs.get("pcs", [""])[0]
    if pcs:
        tls_set["pinnedPeerCertSha256"] = clean_unquote(pcs).strip()
    vcn = qs.get("vcn", [""])[0]
    if vcn:
        tls_set["verifyPeerCertByName"] = clean_unquote(vcn).strip()
    insec = qs.get("allowInsecure", [""])[0] or qs.get("insecure", [""])[0]
    if _is_truthy(insec):
        tls_set["allowInsecure"] = True


def _apply_finalmask(stream, qs):
    fm_raw = qs.get("fm", [""])[0]
    if fm_raw:
        try:
            fm_obj = json.loads(clean_unquote(fm_raw))
            if isinstance(fm_obj, dict):
                stream["finalmask"] = fm_obj
        except Exception:
            pass


def _apply_transport(stream, net_type, qs, default_host):
    net_type = (net_type or "tcp").lower()
    path = clean_unquote(qs.get("path", [""])[0])
    ws_host = clean_unquote(qs.get("host", [""])[0]) or default_host
    service_name = clean_unquote(qs.get("serviceName", [""])[0] or qs.get("service_name", [""])[0])
    authority = clean_unquote(qs.get("authority", [""])[0])
    mode = clean_unquote(qs.get("mode", [""])[0])
    extra_raw = qs.get("extra", [""])[0]
    header_type = clean_unquote(qs.get("headerType", [""])[0])

    if net_type == "raw":
        stream["network"] = "tcp"
    elif net_type == "tcp":
        if header_type == "http":
            tcp_set = {"header": {"type": "http"}}
            if ws_host or path:
                tcp_set["header"]["request"] = {
                    "path": [path or "/"],
                    "headers": {"Host": [ws_host]} if ws_host else {}
                }
            stream["tcpSettings"] = tcp_set
    elif net_type == "ws":
        ws_set = {"path": path or "/"}
        if ws_host:
            ws_set["headers"] = {"Host": ws_host}
        stream["wsSettings"] = ws_set
    elif net_type == "httpupgrade":
        hu_set = {"path": path or "/"}
        if ws_host:
            hu_set["host"] = ws_host
        stream["httpupgradeSettings"] = hu_set
    elif net_type in ("h2", "http"):
        stream["network"] = "h2"
        h2_set = {"path": path or "/"}
        if ws_host:
            h2_set["host"] = [h.strip() for h in ws_host.split(",") if h.strip()]
        stream["httpSettings"] = h2_set
    elif net_type == "grpc":
        grpc_set = {
            "serviceName": service_name,
            "multiMode": mode.lower() == "multi"
        }
        if authority:
            grpc_set["authority"] = authority
        stream["grpcSettings"] = grpc_set
    elif net_type in ("xhttp", "splithttp"):
        stream["network"] = "xhttp"
        xhttp_set = {
            "path": path or "/",
            "mode": mode or "auto"
        }
        if ws_host:
            xhttp_set["host"] = ws_host
        if extra_raw:
            try:
                xhttp_set["extra"] = json.loads(clean_unquote(extra_raw))
            except Exception:
                pass
        stream["xhttpSettings"] = xhttp_set
    elif net_type == "kcp":
        kcp_set = {}
        if header_type:
            kcp_set["header"] = {"type": header_type}
        seed = clean_unquote(qs.get("seed", [""])[0])
        if seed:
            kcp_set["seed"] = seed
        if kcp_set:
            stream["kcpSettings"] = kcp_set
    elif net_type == "quic":
        quic_set = {}
        quic_sec = clean_unquote(qs.get("quicSecurity", [""])[0])
        quic_key = clean_unquote(qs.get("key", [""])[0])
        if quic_sec:
            quic_set["security"] = quic_sec
        if quic_key:
            quic_set["key"] = quic_key
        if header_type:
            quic_set["header"] = {"type": header_type}
        if quic_set:
            stream["quicSettings"] = quic_set


def _split_host_port(hp_str, default_port=8388):
    hp_str = hp_str.split("/")[0].split("?")[0].strip()
    if hp_str.startswith("["):
        end_br = hp_str.find("]")
        if end_br != -1:
            host = hp_str[1:end_br]
            rest = hp_str[end_br + 1:]
            if rest.startswith(":"):
                return host, safe_int_port(rest[1:], default_port)
            return host, default_port
    if ":" in hp_str:
        host, port_s = hp_str.rsplit(":", 1)
        return host, safe_int_port(port_s, default_port)
    return hp_str, default_port


def parse_link_to_outbound(raw_link):
    if not raw_link or "://" not in raw_link:
        return None
    raw_link = raw_link.strip()
    proto = raw_link.split("://")[0].lower().strip()

    if proto == "vless":
        try:
            u = urllib.parse.urlparse(raw_link)
            uuid = clean_unquote(u.username or "")
            host = u.hostname or ""
            port = safe_int_port(u.port, 443)
            qs = urllib.parse.parse_qs(u.query)

            if not host or not uuid:
                return None

            security = (qs.get("security", ["none"])[0] or "none").lower()
            net_type = (qs.get("type", ["tcp"])[0] or "tcp").lower()
            flow = clean_unquote(qs.get("flow", [""])[0])
            encryption = clean_unquote(qs.get("encryption", ["none"])[0]) or "none"
            sni = clean_unquote(qs.get("sni", [host])[0]) or host
            fp = clean_unquote(qs.get("fp", ["chrome"])[0]) or "chrome"
            pbk = clean_unquote(qs.get("pbk", [""])[0] or qs.get("publicKey", [""])[0])
            sid = clean_unquote(qs.get("sid", [""])[0] or qs.get("shortId", [""])[0])
            spx = clean_unquote(qs.get("spx", [""])[0] or qs.get("spiderX", [""])[0])

            user_obj = {
                "id": uuid,
                "level": 8,
                "encryption": encryption
            }
            if flow:
                user_obj["flow"] = flow

            stream = {
                "network": "tcp" if net_type == "raw" else net_type,
                "security": security
            }

            if security == "reality":
                stream["realitySettings"] = {
                    "serverName": sni,
                    "publicKey": pbk,
                    "shortId": sid,
                    "spiderX": spx or "/",
                    "fingerprint": fp
                }
            elif security == "tls":
                tls_set = {
                    "serverName": sni,
                    "fingerprint": fp
                }
                _apply_tls_extensions(tls_set, qs)
                stream["tlsSettings"] = tls_set

            _apply_transport(stream, net_type, qs, sni or host)
            _apply_finalmask(stream, qs)

            return _inject_sockopt({
                "tag": "proxy",
                "protocol": "vless",
                "settings": {
                    "vnext": [{
                        "address": host,
                        "port": port,
                        "users": [user_obj]
                    }]
                },
                "streamSettings": stream
            })
        except Exception:
            return None

    elif proto == "trojan":
        try:
            u = urllib.parse.urlparse(raw_link)
            password = clean_unquote(u.username or u.password or "")
            host = u.hostname or ""
            port = safe_int_port(u.port, 443)
            qs = urllib.parse.parse_qs(u.query)

            if not host or not password:
                return None

            security = (qs.get("security", ["tls"])[0] or "tls").lower()
            net_type = (qs.get("type", ["tcp"])[0] or "tcp").lower()
            sni = clean_unquote(qs.get("sni", [host])[0]) or host
            fp = clean_unquote(qs.get("fp", ["chrome"])[0]) or "chrome"

            stream = {
                "network": "tcp" if net_type == "raw" else net_type,
                "security": security
            }

            if security == "tls":
                tls_set = {
                    "serverName": sni,
                    "fingerprint": fp
                }
                _apply_tls_extensions(tls_set, qs)
                stream["tlsSettings"] = tls_set
            elif security == "reality":
                pbk = clean_unquote(qs.get("pbk", [""])[0] or qs.get("publicKey", [""])[0])
                sid = clean_unquote(qs.get("sid", [""])[0] or qs.get("shortId", [""])[0])
                spx = clean_unquote(qs.get("spx", [""])[0] or qs.get("spiderX", [""])[0])
                stream["realitySettings"] = {
                    "serverName": sni,
                    "publicKey": pbk,
                    "shortId": sid,
                    "spiderX": spx or "/",
                    "fingerprint": fp
                }

            _apply_transport(stream, net_type, qs, sni or host)
            _apply_finalmask(stream, qs)

            return _inject_sockopt({
                "tag": "proxy",
                "protocol": "trojan",
                "settings": {
                    "servers": [{
                        "address": host,
                        "port": port,
                        "password": password
                    }]
                },
                "streamSettings": stream
            })
        except Exception:
            return None

    elif proto == "vmess":
        try:
            after = raw_link[8:].split("#")[0].strip().replace("-", "+").replace("_", "/")
            pad = len(after) % 4
            if pad:
                after += "=" * (4 - pad)
            json_str = base64.b64decode(after).decode("utf-8", "ignore")
            obj = json.loads(json_str)

            host = obj.get("add", "")
            port = safe_int_port(obj.get("port"), 443)
            uuid = obj.get("id", "")
            aid = int(obj.get("aid", 0) or 0)
            scy = obj.get("scy", "auto") or "auto"
            net_type = (obj.get("net", "tcp") or "tcp").lower()
            tls = (obj.get("tls", "none") or "none").lower()
            sni = obj.get("sni") or obj.get("host") or host
            path = obj.get("path", "")
            fp = obj.get("fp", "chrome") or "chrome"
            alpn_raw = obj.get("alpn", "")

            if not host or not uuid:
                return None

            stream = {
                "network": "tcp" if net_type == "raw" else ("h2" if net_type == "h2" else net_type),
                "security": "tls" if tls == "tls" else "none"
            }

            if tls == "tls":
                tls_set = {
                    "serverName": sni,
                    "fingerprint": fp
                }
                if alpn_raw:
                    tls_set["alpn"] = [x.strip() for x in str(alpn_raw).split(",") if x.strip()]
                if _is_truthy(obj.get("allowInsecure")) or _is_truthy(obj.get("skip-cert-verify")):
                    tls_set["allowInsecure"] = True
                stream["tlsSettings"] = tls_set

            ws_host = obj.get("host") or sni or host
            if net_type == "ws":
                ws_set = {"path": path or "/"}
                if ws_host:
                    ws_set["headers"] = {"Host": ws_host}
                stream["wsSettings"] = ws_set
            elif net_type == "httpupgrade":
                hu_set = {"path": path or "/"}
                if ws_host:
                    hu_set["host"] = ws_host
                stream["httpupgradeSettings"] = hu_set
            elif net_type in ("h2", "http"):
                h2_set = {"path": path or "/"}
                if ws_host:
                    h2_set["host"] = [h.strip() for h in str(ws_host).split(",") if h.strip()]
                stream["httpSettings"] = h2_set
            elif net_type == "grpc":
                stream["grpcSettings"] = {
                    "serviceName": path or "",
                    "multiMode": str(obj.get("type", "")).lower() == "multi"
                }

            return _inject_sockopt({
                "tag": "proxy",
                "protocol": "vmess",
                "settings": {
                    "vnext": [{
                        "address": host,
                        "port": port,
                        "users": [{
                            "id": uuid,
                            "alterId": aid,
                            "security": scy,
                            "level": 8
                        }]
                    }]
                },
                "streamSettings": stream
            })
        except Exception:
            return None

    elif proto in ("hysteria2", "hy2"):
        try:
            u = urllib.parse.urlparse(raw_link)
            auth = clean_unquote(u.username or "")
            if u.password:
                auth = clean_unquote(f"{u.username}:{u.password}")
            host = u.hostname or ""
            port = safe_int_port(u.port, 443)
            qs = urllib.parse.parse_qs(u.query)
            sni = clean_unquote(qs.get("sni", [host])[0]) or host

            if not host or not auth:
                return None

            tls_set = {"serverName": sni}
            if not qs.get("alpn"):
                tls_set["alpn"] = ["h3"]
            fp = clean_unquote(qs.get("fp", [""])[0])
            if fp:
                tls_set["fingerprint"] = fp
            _apply_tls_extensions(tls_set, qs)

            stream = {
                "network": "hysteria",
                "security": "tls",
                "tlsSettings": tls_set,
                "hysteriaSettings": {
                    "version": 2,
                    "auth": auth
                }
            }

            finalmask = {}
            obfs = clean_unquote(qs.get("obfs", [""])[0]).lower()
            obfs_pw = clean_unquote(qs.get("obfs-password", [""])[0])
            if obfs == "salamander" and obfs_pw:
                finalmask["udp"] = [{
                    "type": "salamander",
                    "settings": {"password": obfs_pw}
                }]

            mport = clean_unquote(qs.get("mport", [""])[0])
            if mport:
                finalmask["quicParams"] = {
                    "udpHop": {
                        "ports": mport,
                        "interval": 30
                    }
                }

            if finalmask:
                stream["finalmask"] = finalmask

            _apply_finalmask(stream, qs)

            return _inject_sockopt({
                "tag": "proxy",
                "protocol": "hysteria",
                "settings": {
                    "version": 2,
                    "address": host,
                    "port": port
                },
                "streamSettings": stream
            })
        except Exception:
            return None

    elif proto == "ss":
        try:
            clean_link = raw_link.split("#")[0]
            after_proto = clean_link[5:]
            host = ""
            port = 8388
            method = "aes-128-gcm"
            password = ""

            if "@" in after_proto:
                auth_part, hp = after_proto.split("@", 1)
                auth_decoded = ""
                try:
                    b64_cand = auth_part.replace("-", "+").replace("_", "/")
                    pad = len(b64_cand) % 4
                    if pad:
                        b64_cand += "=" * (4 - pad)
                    auth_decoded = base64.b64decode(b64_cand).decode("utf-8", "ignore")
                except Exception:
                    auth_decoded = ""
                if ":" in auth_decoded and all(ord(c) >= 32 for c in auth_decoded):
                    method, password = auth_decoded.split(":", 1)
                elif ":" in clean_unquote(auth_part):
                    method, password = clean_unquote(auth_part).split(":", 1)

                host, port = _split_host_port(hp, 8388)
            else:
                try:
                    b64_part = after_proto.split("?")[0].replace("-", "+").replace("_", "/")
                    pad = len(b64_part) % 4
                    if pad:
                        b64_part += "=" * (4 - pad)
                    decoded = base64.b64decode(b64_part).decode("utf-8", "ignore")
                    if "@" in decoded:
                        auth_part, hp = decoded.split("@", 1)
                        if ":" in auth_part:
                            method, password = auth_part.split(":", 1)
                        host, port = _split_host_port(hp, 8388)
                except Exception:
                    pass

            if host and password:
                return _inject_sockopt({
                    "tag": "proxy",
                    "protocol": "shadowsocks",
                    "settings": {
                        "servers": [{
                            "address": host,
                            "port": port,
                            "method": method,
                            "password": password
                        }]
                    }
                })
        except Exception:
            return None

    return None
