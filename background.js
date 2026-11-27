if (typeof importScripts === "function") {
  try { importScripts('default_data.js'); } catch(e) {}
}

const IS_FF = typeof browser !== "undefined" && browser.runtime &&
  String(browser.runtime.getURL("")).indexOf("moz-extension://") === 0;
const HAS_EXT = typeof chrome !== "undefined" || typeof browser !== "undefined";
const extApi = IS_FF ? browser : (typeof chrome !== "undefined" ? chrome : (typeof browser !== "undefined" ? browser : null));
const storageGet = (k) => IS_FF ? browser.storage.local.get(k) : chrome.storage.local.get(k);
const storageSet = (o) => IS_FF ? browser.storage.local.set(o) : chrome.storage.local.set(o);
const sendRuntimeMessage = (m, cb) => {
  try {
    if (IS_FF) {
      browser.runtime.sendMessage(m).then((r) => { if (cb) cb(r); }).catch(() => { if (cb) cb(null); });
    } else {
      chrome.runtime.sendMessage(m, cb);
    }
  } catch(e) { if (cb) cb(null); }
};

function safeEncodeB64Utf8(str) {
  if (!str || typeof str !== "string") return "";
  try {
    const bytes = new TextEncoder().encode(str);
    let binary = "";
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  } catch(e) {
    try {
      return btoa(unescape(encodeURIComponent(str)));
    } catch(err) {
      return "";
    }
  }
}

function cleanDomainForPac(d) {
  if (!d) return "";
  let clean = String(d).trim().toLowerCase();
  clean = clean.replace(/^[a-z]+:\/\//i, "");
  clean = clean.split("/")[0].split("?")[0].split("#")[0];
  clean = clean.split(":")[0];
  if (clean.indexOf("*") === -1 && clean.indexOf("?") === -1) {
    clean = clean.replace(/^\*\./, "").replace(/^\./, "").replace(/\.$/, "");
  }
  return clean;
}

function isValidRouteDomain(d) {
  const c = cleanDomainForPac(d);
  if (!c) return false;
  if (c === "localhost" || c === "broadcasthost") return false;
  if (c.indexOf("*") !== -1 || c.indexOf("?") !== -1) return c.length > 1;
  if (c.indexOf(".") === -1) return false;
  if (!/^[a-z0-9._-]+$/.test(c)) return false;
  return /\.[a-z0-9-]{2,}$/.test(c);
}

const YT_DOMAINS = [
  "youtube.com",
  "youtu.be",
  "googlevideo.com",
  "ytimg.com",
  "ggpht.com",
  "youtube-nocookie.com",
  "youtubekids.com",
  "yt.be",
  "gvt1.com",
  "gvt2.com",
  "wide-youtube.l.google.com",
  "youtube-ui.l.google.com",
  "youtubei.googleapis.com",
  "youtube.googleapis.com",
  "jnn-pa.googleapis.com",
  "googleusercontent.com"
];

const YT_LOCK_DOMAINS = YT_DOMAINS.filter(function (d) { return d !== "googleusercontent.com"; });

function hostMatchesDomain(h, p) {
  if (!h || !p) return false;
  if (h === p) return true;
  return h.length > p.length && h.slice(-(p.length + 1)) === "." + p;
}

function isYtHost(host) {
  const h = cleanDomainForPac(host);
  if (!h) return false;
  for (let i = 0; i < YT_DOMAINS.length; i++) {
    if (hostMatchesDomain(h, YT_DOMAINS[i])) return true;
  }
  return false;
}

function isYtLockedDomain(host) {
  const h = cleanDomainForPac(host);
  if (!h) return false;
  for (let i = 0; i < YT_LOCK_DOMAINS.length; i++) {
    if (hostMatchesDomain(h, YT_LOCK_DOMAINS[i])) return true;
  }
  return false;
}

function sanitizeDomainRoutes(routes) {
  const out = {};
  let dropped = 0;
  if (routes && typeof routes === "object") {
    for (const key of Object.keys(routes)) {
      const val = routes[key];
      if (!isValidRouteDomain(key) || typeof val !== "string" || !val) {
        dropped++;
        continue;
      }
      const clean = cleanDomainForPac(key);
      if (isYtLockedDomain(clean)) {
        dropped++;
        continue;
      }
      out[clean] = val;
    }
  }
  return { routes: out, dropped: dropped };
}

function isValidSubscriptionServers(servers) {
  return Array.isArray(servers) && servers.length > 0 && servers.some(s => {
    if (!s || !s.raw || !s.host || s.host === "0.0.0.0" || Number(s.port) <= 1) return false;
    return /^(vless|vmess|trojan|ss|hysteria2|hy2):\/\//i.test(s.raw);
  });
}

function restoreSavedServerState(cfg, preferNewPool = false) {
  const pool = cfg.servers || [];
  const byId = new Map(pool.map(s => [s.id, s]));
  const byRaw = new Map(pool.map(s => [s.raw, s]));
  const resolve = (id, raw) => {
    if (raw && byRaw.has(raw)) return byRaw.get(raw);
    if (!preferNewPool && id && byId.has(id)) {
      const cand = byId.get(id);
      if (!raw || (cand.host && raw.includes(cand.host))) return cand;
    }
    return null;
  };
  let changed = false;
  let gemini = resolve(cfg.geminiServerId, cfg.geminiServerRaw);
  if (!gemini && cfg.geminiUsRouting !== false && typeof findUsServer === "function") gemini = findUsServer(pool);
  if (gemini) {
    if (cfg.geminiServerId !== gemini.id || cfg.geminiServerRaw !== gemini.raw) changed = true;
    cfg.geminiServerId = gemini.id;
    cfg.geminiServerRaw = gemini.raw;
  } else if (preferNewPool && cfg.geminiServerId && cfg.geminiServerId !== "auto-us") {
    cfg.geminiServerId = "auto-us";
    delete cfg.geminiServerRaw;
    changed = true;
  }
  const routes = cfg.domainRoutes || {};
  if (gemini && cfg.geminiUsRouting !== false && typeof GEMINI_DOMAINS !== "undefined") {
    for (const domain of GEMINI_DOMAINS) {
      if (routes[domain] !== "auto-us" && routes[domain] !== gemini.id) {
        routes[domain] = "auto-us";
        changed = true;
      }
    }
  }
  for (const domain of Object.keys(routes)) {
    const saved = routes[domain];
    if (saved === "direct" || saved === "default" || saved === "auto-us") continue;
    if (!preferNewPool && byId.has(saved)) continue;
    if (preferNewPool) {
      if (typeof GEMINI_DOMAINS !== "undefined" && GEMINI_DOMAINS.includes(domain)) routes[domain] = "auto-us";
      else delete routes[domain];
      changed = true;
      continue;
    }
    const replacement = gemini && typeof GEMINI_DOMAINS !== "undefined" && GEMINI_DOMAINS.includes(domain) ? gemini : resolve(null, saved);
    if (replacement) routes[domain] = replacement.id;
    else if (gemini) routes[domain] = gemini.id;
    else { delete routes[domain]; changed = true; continue; }
    changed = true;
  }
  const active = resolve(cfg.activeServerId, cfg.activeServer && cfg.activeServer.raw);
  if (active) {
    if (cfg.activeServerId !== active.id || !cfg.activeServer || cfg.activeServer.raw !== active.raw) changed = true;
    cfg.activeServerId = active.id;
    cfg.activeServer = active;
  } else if (preferNewPool) {
    if (cfg.activeServerId || cfg.activeServer) changed = true;
    cfg.activeServerId = "";
    cfg.activeServer = null;
  }
  return changed;
}

function migrateUserConfig(cfg) {
  let modified = false;
  if (!cfg.domainRoutes) {
    cfg.domainRoutes = { ...(DEFAULT_CONFIG.domainRoutes || {}) };
    modified = true;
  }
  if (cfg.geminiUsRouting === undefined) {
    cfg.geminiUsRouting = true;
    modified = true;
  }
  if (cfg.coreMode !== "west") {
    cfg.coreMode = "west";
    modified = true;
  }
  const portMigration = {
    proxyPort: [[10818, 10822], 55551],
    httpPort: [[10819, 10823], 55552],
    usProxyPort: [[10820, 10824], 55553],
    usHttpPort: [[10821, 10825], 55554]
  };
  for (const key in portMigration) {
    const [olds, fresh] = portMigration[key];
    if (olds.includes(cfg[key])) {
      cfg[key] = fresh;
      modified = true;
    }
  }
  if (!cfg.migratedV2RayTunMode) {
    if (!cfg.mode || cfg.mode === "smart" || cfg.mode === "direct") {
      cfg.mode = "all";
    }
    cfg.enabled = true;
    cfg.migratedV2RayTunMode = true;
    modified = true;
  }
  if (!cfg.migratedGeminiRoutesV19) {
    cfg.geminiServerId = "auto-us";
    delete cfg.geminiServerRaw;
    if (typeof GEMINI_DOMAINS !== "undefined" && cfg.geminiUsRouting !== false) {
      for (const dom of GEMINI_DOMAINS) {
        if (cfg.domainRoutes[dom] !== "direct") {
          cfg.domainRoutes[dom] = "auto-us";
        }
      }
    }
    cfg.migratedGeminiRoutesV19 = true;
    modified = true;
  }
  if (cfg.subscriptionUrl === "https://xpnetsub.space/sub/FDffPVcmqpN42V4-") {
    cfg.subscriptionUrl = "https://xpnet-reserve.space/sub/FDffPVcmqpN42V4-";
    modified = true;
  }
  if (typeof DEFAULT_CONFIG !== "undefined" && Array.isArray(DEFAULT_CONFIG.bypassDomains)) {
    const curBypass = new Set(cfg.bypassDomains || []);
    const curProxy = new Set(cfg.proxyDomains || []);
    for (const d of DEFAULT_CONFIG.bypassDomains) {
      if (!curBypass.has(d) && !curProxy.has(d)) {
        curBypass.add(d);
        modified = true;
      }
    }
    cfg.bypassDomains = Array.from(curBypass);
  }
  if (typeof DEFAULT_CONFIG !== "undefined" && Array.isArray(DEFAULT_CONFIG.proxyDomains)) {
    const curBypass = new Set(cfg.bypassDomains || []);
    const curProxy = new Set(cfg.proxyDomains || []);
    for (const d of DEFAULT_CONFIG.proxyDomains) {
      if (!curProxy.has(d) && !curBypass.has(d)) {
        curProxy.add(d);
        modified = true;
      }
    }
    cfg.proxyDomains = Array.from(curProxy);
  }
  if (cfg.geminiServerId === "srv_46" || cfg.geminiServerId === "srv_27") {
    cfg.geminiServerId = "auto-us";
    modified = true;
  }
  if (cfg.geminiUsRouting !== false) {
    const gemTarget = cfg.geminiServerId || "auto-us";
    for (const dom of Object.keys(DEFAULT_CONFIG.domainRoutes || {})) {
      if (!cfg.domainRoutes[dom] || cfg.domainRoutes[dom] === "srv_46" || cfg.domainRoutes[dom] === "srv_89") {
        cfg.domainRoutes[dom] = gemTarget;
        modified = true;
      }
    }
  }
  const sane = sanitizeDomainRoutes(cfg.domainRoutes);
  if (sane.dropped > 0) {
    cfg.domainRoutes = sane.routes;
    modified = true;
  }
  if (restoreSavedServerState(cfg)) {
    modified = true;
  }
  return modified;
}

function generatePacScript(cfg) {
  const proxyHost = cfg.proxyHost || "127.0.0.1";
  const proxyPort = cfg.proxyPort || 55551;
  const httpPort = cfg.httpPort || 55552;
  const mode = cfg.mode || "all";
  const localBypass = cfg.localBypass !== false;
  const proxyDomains = cfg.proxyDomains || [];
  const bypassDomains = cfg.bypassDomains || [];

  const proxyDirective = cfg.httpFallback !== false
    ? `SOCKS5 ${proxyHost}:${proxyPort}; SOCKS ${proxyHost}:${proxyPort}; PROXY ${proxyHost}:${httpPort}`
    : `SOCKS5 ${proxyHost}:${proxyPort}; SOCKS ${proxyHost}:${proxyPort}`;

  const ytDomains = YT_DOMAINS;
  const cleanBp = Array.from(new Set(bypassDomains.map(cleanDomainForPac).filter(Boolean)))
    .filter(function (d) {
      return !ytDomains.some(function (y) { return d === y || d.slice(-(y.length + 1)) === "." + y; });
    });
  const cleanPx = Array.from(new Set(proxyDomains.map(cleanDomainForPac).filter(Boolean)));

  const lines = [];
  lines.push("function FindProxyForURL(url, host) {");
  lines.push("  if (!host) return 'DIRECT';");
  lines.push("  host = host.toLowerCase().replace(/\\.$/, '');");
  lines.push("  if (host.charCodeAt(0) === 91 && host.charCodeAt(host.length - 1) === 93) host = host.slice(1, -1);");
  lines.push("");
  lines.push("  function isPlain(h) {");
  lines.push("    if (typeof isPlainHostName === 'function') return isPlainHostName(h);");
  lines.push("    return h.indexOf('.') === -1 && h.indexOf(':') === -1;");
  lines.push("  }");
  lines.push("");
  lines.push("  function matchHost(h, p) {");
  lines.push("    if (!p || !h) return false;");
  lines.push("    if (p === h) return true;");
  lines.push("    if (p.indexOf('*') !== -1 || p.indexOf('?') !== -1) {");
  lines.push("      if (typeof shExpMatch === 'function') return shExpMatch(h, p);");
  lines.push("    }");
  lines.push("    return (h.length > p.length && h.charCodeAt(h.length - p.length - 1) === 46 && h.slice(h.length - p.length) === p);");
  lines.push("  }");
  lines.push("");

  if (localBypass) {
    lines.push("  if (isPlain(host) || host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '0.0.0.0' ||");
    lines.push("      /^(127\\.|10\\.|192\\.168\\.|169\\.254\\.|172\\.(1[6-9]|2\\d|3[01])\\.)/.test(host) ||");
    lines.push("      /^(::1|fe80:|fc|fd)/i.test(host) ||");
    lines.push("      /\\.(local|lan|home|internal|localhost)$/.test(host)) {");
    lines.push("    return 'DIRECT';");
    lines.push("  }");
  }

  lines.push("  var yt = " + JSON.stringify(ytDomains) + ";");
  lines.push("  for (var i = 0; i < yt.length; i++) {");
  lines.push("    if (matchHost(host, yt[i])) return '" + proxyDirective + "';");
  lines.push("  }");

  var dRoutes = cfg.domainRoutes || {};
  var usPort = cfg.usProxyPort || 55553;
  var usHttpPort = cfg.usHttpPort || 55554;
  var usDirective = "SOCKS5 127.0.0.1:" + usPort + "; SOCKS 127.0.0.1:" + usPort + "; PROXY 127.0.0.1:" + usHttpPort + "; " + proxyDirective;
  var routeEntries = [];
  var seenDoms = new Set();

  for (var domKey in dRoutes) {
    if (!Object.prototype.hasOwnProperty.call(dRoutes, domKey)) continue;
    var sid = dRoutes[domKey];
    var cDom = cleanDomainForPac(domKey);
    if (!cDom || seenDoms.has(cDom)) continue;
    if (isYtLockedDomain(cDom)) continue;
    seenDoms.add(cDom);

    var targetDirective;
    if (sid === "direct") {
      targetDirective = "DIRECT";
    } else {
      var isUs = sid === "auto-us" || (sid === cfg.geminiServerId) ||
        (cfg.servers || []).some(function(s) {
          return s.id === sid && (s.flag === "🇺🇸" || (s.name && (s.name.indexOf("USA") !== -1 || s.name.indexOf("US ") !== -1)));
        });
      targetDirective = isUs ? usDirective : proxyDirective;
    }
    routeEntries.push([cDom, targetDirective]);
  }

  routeEntries.sort(function(a, b) {
    return b[0].length - a[0].length;
  });

  if (routeEntries.length > 0) {
    lines.push("  var dRoutes = " + JSON.stringify(routeEntries) + ";");
    lines.push("  for (var d = 0; d < dRoutes.length; d++) {");
    lines.push("    if (matchHost(host, dRoutes[d][0])) return dRoutes[d][1];");
    lines.push("  }");
  }

  if (cleanBp.length > 0) {
    lines.push("  var bp = " + JSON.stringify(cleanBp) + ";");
    lines.push("  for (var j = 0; j < bp.length; j++) {");
    lines.push("    if (matchHost(host, bp[j])) return 'DIRECT';");
    lines.push("  }");
  }

  if (mode === "all") {
    var ruPx = cleanPx.filter(function (d) { return /\.(ru|su|xn--p1ai)$/.test(d); });
    if (ruPx.length > 0) {
      lines.push("  var ruPx = " + JSON.stringify(ruPx) + ";");
      lines.push("  for (var r = 0; r < ruPx.length; r++) {");
      lines.push("    if (matchHost(host, ruPx[r])) return '" + proxyDirective + "';");
      lines.push("  }");
    }
    lines.push("  if (/\\.(ru|su|xn--p1ai)$/.test(host)) return 'DIRECT';");
    lines.push("  return '" + proxyDirective + "';");
  } else {
    lines.push("  var px = " + JSON.stringify(cleanPx) + ";");
    lines.push("  for (var k = 0; k < px.length; k++) {");
    lines.push("    if (matchHost(host, px[k])) return '" + proxyDirective + "';");
    lines.push("  }");
    lines.push("  return 'DIRECT';");
  }

  lines.push("}");
  return lines.join("\n");
}

const FF_PROXY_HOST = "127.0.0.1";
const FF_YT_DOMAINS = YT_DOMAINS;

const ffRoutes = {
  ready: false,
  enabled: false,
  mode: "all",
  localBypass: true,
  httpFallback: true,
  proxyPort: 55551,
  httpPort: 55552,
  usPort: 55553,
  usHttpPort: 55554,
  domainRoutes: [],
  bypass: [],
  proxyOnly: [],
  ruProxyOnly: []
};

function ffHostMatch(h, p) {
  if (!p || !h) return false;
  if (p === h) return true;
  if (p.indexOf("*") !== -1 || p.indexOf("?") !== -1) {
    const rx = new RegExp("^" + p.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$");
    if (rx.test(h)) return true;
  }
  return h.length > p.length && h.charAt(h.length - p.length - 1) === "." && h.slice(h.length - p.length) === p;
}

function ffIsLocalHost(host) {
  if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "0.0.0.0") return true;
  if (host.indexOf(".") === -1 && host.indexOf(":") === -1) return true;
  if (/^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return true;
  if (/^(::1|fe80:|fc|fd)/i.test(host)) return true;
  if (/\.(local|lan|home|internal|localhost)$/.test(host)) return true;
  return false;
}

function ffSocks(port, timeoutSec) {
  const obj = { type: "socks", host: FF_PROXY_HOST, port: port, proxyDNS: true };
  if (timeoutSec) obj.failoverTimeout = timeoutSec;
  return obj;
}

function ffHttp(port, timeoutSec) {
  const obj = { type: "http", host: FF_PROXY_HOST, port: port };
  if (timeoutSec) obj.failoverTimeout = timeoutSec;
  return obj;
}

function ffMainChain(st) {
  if (st.httpFallback !== false && st.httpPort) {
    return [ffSocks(st.proxyPort, 6), ffHttp(st.httpPort, 5), null];
  }
  return [ffSocks(st.proxyPort, 6), null];
}

function ffUsChain(st) {
  if (!st.usPort || st.usPort === st.proxyPort) return ffMainChain(st);
  const chain = [ffSocks(st.usPort, 4), ffSocks(st.proxyPort, 6)];
  if (st.httpFallback !== false && st.httpPort) chain.push(ffHttp(st.httpPort, 5));
  chain.push(null);
  return chain;
}

const FF_DIRECT = { type: "direct" };
const ffDecisionCache = new Map();
const FF_CACHE_MAX = 2048;

function ffSetCache(host, val) {
  if (ffDecisionCache.size >= FF_CACHE_MAX) {
    ffDecisionCache.clear();
  }
  ffDecisionCache.set(host, val);
  return val;
}

function ffDecide(host) {
  const st = ffRoutes;
  if (!st.ready || !st.enabled || st.mode === "direct") return FF_DIRECT;
  if (!host) return FF_DIRECT;
  host = String(host).toLowerCase().replace(/\.$/, "");
  if (host.charAt(0) === "[" && host.charAt(host.length - 1) === "]") host = host.slice(1, -1);

  const cached = ffDecisionCache.get(host);
  if (cached !== undefined) return cached;

  if (st.localBypass && ffIsLocalHost(host)) return ffSetCache(host, FF_DIRECT);

  for (let i = 0; i < FF_YT_DOMAINS.length; i++) {
    if (ffHostMatch(host, FF_YT_DOMAINS[i])) {
      return ffSetCache(host, ffMainChain(st));
    }
  }

  for (let i = 0; i < st.domainRoutes.length; i++) {
    const row = st.domainRoutes[i];
    if (ffHostMatch(host, row[0])) {
      if (row[1] === "direct") return ffSetCache(host, FF_DIRECT);
      if (row[1] === "us") return ffSetCache(host, ffUsChain(st));
      return ffSetCache(host, ffMainChain(st));
    }
  }

  for (let i = 0; i < st.bypass.length; i++) {
    if (ffHostMatch(host, st.bypass[i])) return ffSetCache(host, FF_DIRECT);
  }

  if (st.mode === "all") {
    for (let i = 0; i < st.ruProxyOnly.length; i++) {
      if (ffHostMatch(host, st.ruProxyOnly[i])) return ffSetCache(host, ffMainChain(st));
    }
    if (/\.(ru|su|xn--p1ai)$/.test(host)) return ffSetCache(host, FF_DIRECT);
    return ffSetCache(host, ffMainChain(st));
  }

  for (let i = 0; i < st.proxyOnly.length; i++) {
    if (ffHostMatch(host, st.proxyOnly[i])) return ffSetCache(host, ffMainChain(st));
  }
  return ffSetCache(host, FF_DIRECT);
}

function ffBuildRoutes(cfg) {
  if (!cfg) return;
  ffDecisionCache.clear();
  const usServerIds = new Set();
  if (cfg.geminiServerId) usServerIds.add(cfg.geminiServerId);
  (cfg.servers || []).forEach(function (s) {
    if (!s || !s.id) return;
    const nm = String(s.name || "");
    if (s.flag === "\u{1F1FA}\u{1F1F8}" || /(^|[^a-z])(usa|united states|us)([^a-z]|$)/i.test(nm)) usServerIds.add(s.id);
  });

  const dRoutes = cfg.domainRoutes || {};
  const rows = [];
  const seen = new Set();
  for (const dom of Object.keys(dRoutes)) {
    const clean = cleanDomainForPac(dom);
    if (!clean || seen.has(clean)) continue;
    if (isYtLockedDomain(clean)) continue;
    seen.add(clean);
    const sid = dRoutes[dom];
    const target = sid === "direct" ? "direct" : ((sid === "auto-us" || usServerIds.has(sid)) ? "us" : "main");
    rows.push([clean, target]);
  }
  rows.sort(function (a, b) { return b[0].length - a[0].length; });

  ffRoutes.ready = true;
  ffRoutes.enabled = !!cfg.enabled;
  ffRoutes.mode = cfg.mode || "all";
  ffRoutes.localBypass = cfg.localBypass !== false;
  ffRoutes.httpFallback = cfg.httpFallback !== false;
  ffRoutes.proxyPort = cfg.proxyPort || 55551;
  ffRoutes.httpPort = cfg.httpPort || 55552;
  ffRoutes.usPort = cfg.usProxyPort || 55553;
  ffRoutes.usHttpPort = cfg.usHttpPort || 55554;
  ffRoutes.domainRoutes = rows;
  ffRoutes.bypass = Array.from(new Set((cfg.bypassDomains || []).map(cleanDomainForPac).filter(Boolean)))
    .filter(function (d) {
      return !FF_YT_DOMAINS.some(function (y) { return d === y || d.slice(-(y.length + 1)) === "." + y; });
    });
  ffRoutes.proxyOnly = Array.from(new Set((cfg.proxyDomains || []).map(cleanDomainForPac).filter(Boolean)));
  ffRoutes.ruProxyOnly = ffRoutes.proxyOnly.filter(function (d) { return /\.(ru|su|xn--p1ai)$/.test(d); });
}

let ffHydratedFromStorage = false;
let ffHydratePromise = null;
function ffEnsureHydrated() {
  if (ffHydratedFromStorage) return Promise.resolve();
  if (!ffHydratePromise) {
    ffHydratePromise = storageGet("config").then(async (data) => {
      const cfg = data && data.config ? { ...DEFAULT_CONFIG, ...data.config } : { ...DEFAULT_CONFIG };
      if (migrateUserConfig(cfg)) {
        selfWriteGuard = true;
        try { await storageSet({ config: cfg }); } catch(e) {} finally { selfWriteGuard = false; }
      }
      ffBuildRoutes(cfg);
      ffHydratedFromStorage = true;
    }).catch(() => {
      ffHydratedFromStorage = true;
    }).finally(() => {
      ffHydratePromise = null;
    });
  }
  return ffHydratePromise;
}

function ffHandleRequest(details) {
  try {
    let u;
    try { u = new URL(details.url); } catch (e) { return FF_DIRECT; }
    const scheme = u.protocol;
    if (scheme !== "http:" && scheme !== "https:" && scheme !== "ws:" && scheme !== "wss:") return FF_DIRECT;
    const host = u.hostname || "";
    if (!ffHydratedFromStorage && IS_FF) {
      return ffEnsureHydrated().then(() => ffDecide(host)).catch(() => ffDecide(host));
    }
    return ffDecide(host);
  } catch (e) {
    return FF_DIRECT;
  }
}

let ffListenerInstalled = false;
function ffInstallProxyListener() {
  if (ffListenerInstalled || !IS_FF || !browser.proxy || !browser.proxy.onRequest) return;
  try {
    browser.proxy.onRequest.addListener(ffHandleRequest, { urls: ["<all_urls>"] });
    ffListenerInstalled = true;
  } catch (e) {
    console.warn("West VPN: proxy.onRequest unavailable", e);
  }
}

if (typeof DEFAULT_CONFIG !== "undefined" && DEFAULT_CONFIG) {
  try { ffBuildRoutes(DEFAULT_CONFIG); } catch (e) {}
}
ffInstallProxyListener();
if (IS_FF) ffEnsureHydrated();

function updateBadge(cfg) {
  const badgeApi = extApi.action; if (!badgeApi) return;
  if (!cfg.enabled || cfg.mode === "direct") {
    badgeApi.setBadgeText({ text: "OFF" });
    badgeApi.setBadgeBackgroundColor({ color: "#64748b" });
  } else if (serviceOnline === false && serviceReconnecting) {
    badgeApi.setBadgeText({ text: "!" });
    badgeApi.setBadgeBackgroundColor({ color: "#e57d85" });
  } else if (cfg.mode === "all") {
    badgeApi.setBadgeText({ text: "VPN" });
    badgeApi.setBadgeBackgroundColor({ color: "#7c3aed" });
  } else {
    badgeApi.setBadgeText({ text: "LIST" });
    badgeApi.setBadgeBackgroundColor({ color: "#10b981" });
  }
}

let isApplyingProxy = false;
let selfWriteGuard = false;
const BROWSER_ONLY_SCOPE = "regular";
async function applyProxySettings() {
  if (isApplyingProxy) return;
  isApplyingProxy = true;
  try {
    const data = await storageGet("config");
    let cfg = data.config ? { ...DEFAULT_CONFIG, ...data.config } : { ...DEFAULT_CONFIG };
    if (migrateUserConfig(cfg)) {
      selfWriteGuard = true;
      try { await storageSet({ config: cfg }); } finally { selfWriteGuard = false; }
    }

    try { ffBuildRoutes(cfg); ffHydratedFromStorage = true; } catch (e) {}
    ffInstallProxyListener();

    const isFirefox = typeof browser !== "undefined" && browser.runtime && browser.runtime.getURL("").startsWith("moz-extension://");
    const pacCode = generatePacScript(cfg);

    if (isFirefox) {
      try {
        await browser.proxy.settings.set({
          value: { proxyType: "none" }
        });
      } catch(e) {}
      syncPacToBackend(pacCode);
      if (cfg.domainRoutes) {
        syncDomainRoutesToBackend(cfg.domainRoutes);
      }
      updateBadge(cfg);
    } else {
      if (!extApi.proxy || !extApi.proxy.settings) {
        updateBadge(cfg);
        return;
      }
      if (!cfg.enabled) {
        extApi.proxy.settings.clear({ scope: BROWSER_ONLY_SCOPE }, () => {
          updateBadge(cfg);
        });
        return;
      }
      if (cfg.mode === "direct") {
        extApi.proxy.settings.set({ value: { mode: "direct" }, scope: BROWSER_ONLY_SCOPE }, () => {
          updateBadge(cfg);
        });
        return;
      }
      extApi.proxy.settings.set({
        value: {
          mode: "pac_script",
          pacScript: { data: pacCode }
        },
        scope: BROWSER_ONLY_SCOPE
      }, () => {
        updateBadge(cfg);
      });
      syncPacToBackend(pacCode);
      if (cfg.domainRoutes) {
        syncDomainRoutesToBackend(cfg.domainRoutes);
      }
    }
  } catch (err) {
    console.error("Failed to apply proxy settings:", err);
  } finally {
    isApplyingProxy = false;
  }
}

async function setupSubscriptionRule(urlStr) {
  if (!extApi.declarativeNetRequest || !urlStr || !urlStr.startsWith("http")) return;
  try {
    const urls = [urlStr];
    if (typeof DEFAULT_CONFIG !== "undefined" && Array.isArray(DEFAULT_CONFIG.subscriptionFallbacks)) {
      for (const u of DEFAULT_CONFIG.subscriptionFallbacks) {
        if (!urls.includes(u)) urls.push(u);
      }
    }
    const rules = [];
    const removeIds = [];
    let rid = 1001;
    for (const u of urls) {
      try {
        const domain = new URL(u).hostname;
        removeIds.push(rid);
        rules.push({
          id: rid,
          priority: 1,
          action: {
            type: "modifyHeaders",
            requestHeaders: [{ header: "user-agent", operation: "set", value: "v2rayNG/1.8.5" }]
          },
          condition: { urlFilter: `*://${domain}*` }
        });
        rid++;
      } catch(e) {}
    }
    await extApi.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: removeIds,
      addRules: rules
    });
  } catch(e) {}
}

async function syncServersToBackend(servers, replace = false) {
  if (!Array.isArray(servers)) return;
  if (!replace && !servers.length) return;
  try {
    await fetch("http://127.0.0.1:10850/sync_servers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ servers, replace })
    });
  } catch(e) {}
}

async function syncDomainRoutesToBackend(domainRoutes) {
  const payload = JSON.stringify(domainRoutes || {});
  if (payload === lastDomainRoutesPayload) return;
  lastDomainRoutesPayload = payload;
  try {
    const res = await fetch("http://127.0.0.1:10850/set_domain_routes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ domainRoutes: domainRoutes || {} })
    });
    if (!res.ok) lastDomainRoutesPayload = null;
  } catch(e) {
    lastDomainRoutesPayload = null;
  }
}

async function syncPacToBackend(pacScript) {
  if (!pacScript) return;
  try {
    await fetch("http://127.0.0.1:10850/set_pac", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pac: pacScript })
    });
  } catch(e) {}
}

async function syncSubscriptionUrlToBackend(url, subInfo = "", clear = false) {
  try {
    await fetch("http://127.0.0.1:10850/sync_subscription", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: url || "", subInfo: subInfo || "", clear: !!clear })
    });
  } catch(e) {}
}

let serviceOnline = false;
let serviceReconnecting = false;
let lastDomainRoutesPayload = null;
let lastManualSelectAt = 0;

async function repushRoutingToBackend() {
  try {
    const data = await storageGet("config");
    const cfg = data.config ? { ...DEFAULT_CONFIG, ...data.config } : { ...DEFAULT_CONFIG };
    ffBuildRoutes(cfg);
    await syncPacToBackend(generatePacScript(cfg));
    lastDomainRoutesPayload = null;
    await syncDomainRoutesToBackend(cfg.domainRoutes || {});
    if (cfg.subscriptionUrl) await syncSubscriptionUrlToBackend(cfg.subscriptionUrl);
  } catch (e) {}
}

async function reconcileActiveServer(status) {
  try {
    const core = status && status.activeServer;
    if (!core || !core.id) return;
    if (Date.now() - lastManualSelectAt < 45000) return;
    const data = await storageGet("config");
    const cfg = data.config;
    if (!cfg || (cfg.activeServerId === core.id && cfg.activeServer && cfg.activeServer.raw === core.raw)) return;
    cfg.activeServerId = core.id;
    cfg.activeServer = core;
    selfWriteGuard = true;
    try { await storageSet({ config: cfg }); } finally { selfWriteGuard = false; }
  } catch (e) {}
}

async function fetchSubscriptionWithFallback(primaryUrl) {
  const candidates = [];
  if (primaryUrl) candidates.push(primaryUrl);
  try {
    const host = new URL(primaryUrl).hostname.toLowerCase();
    if (host === "xpnet-reserve.space" || host === "xpnetsub.space") {
      const mirrors = [
        "https://xpnet-reserve.space/sub/FDffPVcmqpN42V4-",
        "https://xpnetsub.space/sub/FDffPVcmqpN42V4-"
      ];
      for (const m of mirrors) {
        if (!candidates.includes(m)) candidates.push(m);
      }
    }
  } catch(e) {}
  for (const url of candidates) {
    let rawText = "";
    let hdrInfo = "";
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (res.ok) {
        rawText = await res.text();
        const pt = res.headers.get("profile-title") || "";
        const ui = res.headers.get("subscription-userinfo") || "";
        const parts = [];
        if (pt) {
          parts.push(pt.toLowerCase().startsWith("base64:") ? safeDecodeB64Utf8(pt.slice(7).trim()) : pt.trim());
        }
        if (ui) {
          const kv = {};
          for (const seg of ui.split(";")) {
            const eq = seg.indexOf("=");
            if (eq !== -1) kv[seg.slice(0, eq).trim().toLowerCase()] = Number(seg.slice(eq + 1).trim());
          }
          if (kv.total > 0) {
            const rem = Math.max(0, (kv.total - ((kv.upload || 0) + (kv.download || 0))) / (1024 ** 3));
            const tot = kv.total / (1024 ** 3);
            parts.push(`${rem.toFixed(1)}/${tot.toFixed(0)} GB`);
          }
          if (kv.expire > 0) {
            const days = Math.max(0, Math.floor((kv.expire - Date.now() / 1000) / 86400));
            parts.push(`${days}д.`);
          }
        }
        hdrInfo = parts.filter(Boolean).join(" · ");
      }
    } catch(e) {}
    if (!rawText) {
      try {
        const fallbackRes = await fetch("http://127.0.0.1:10850/fetch_sub", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url })
        });
        const fallbackData = await fallbackRes.json();
        if (fallbackData.success && fallbackData.data) {
          rawText = fallbackData.data;
          if (fallbackData.subInfo) hdrInfo = fallbackData.subInfo;
        }
      } catch(e) {}
    }
    if (rawText) {
      const parsed = parseSubscriptionText(rawText);
      if (isValidSubscriptionServers(parsed.servers)) {
        if (hdrInfo && (!parsed.subInfo || parsed.subInfo === "Подписка активна")) {
          parsed.subInfo = hdrInfo;
        }
        return { url, parsed };
      }
    }
  }
  return null;
}

async function autoRefreshSubscriptionIfNeeded(force = false) {
  try {
    const data = await storageGet("config");
    const cfg = data.config ? { ...DEFAULT_CONFIG, ...data.config } : { ...DEFAULT_CONFIG };
    if ((!cfg.servers || cfg.servers.length === 0) && !cfg.subscriptionUrl) {
      try {
        const sr = await fetch("http://127.0.0.1:10850/servers", { cache: "no-store" });
        if (sr.ok) {
          const sd = await sr.json();
          if (sd.success && Array.isArray(sd.servers) && sd.servers.length > 0) {
            cfg.servers = sd.servers;
            if (sd.subscriptionUrl) cfg.subscriptionUrl = sd.subscriptionUrl;
            if (sd.subInfo) cfg.subscriptionInfo = sd.subInfo;
            cfg.lastUpdated = Date.now();
            restoreSavedServerState(cfg);
            selfWriteGuard = true;
            try { await storageSet({ config: cfg }); } finally { selfWriteGuard = false; }
            await applyProxySettings();
            return;
          }
        }
      } catch(e) {}
      return;
    }
    if (!cfg.subscriptionUrl) return;
    const ageMs = Date.now() - (cfg.lastUpdated || 0);
    const hasMany = Array.isArray(cfg.servers) && cfg.servers.length >= 30;
    if (!force && hasMany && ageMs < 45 * 60 * 1000) return;
    const res = await fetchSubscriptionWithFallback(cfg.subscriptionUrl);
    if (!res) return;
    cfg.subscriptionUrl = res.url;
    cfg.servers = res.parsed.servers;
    cfg.subscriptionInfo = res.parsed.subInfo || cfg.subscriptionInfo;
    cfg.lastUpdated = Date.now();
    restoreSavedServerState(cfg);
    selfWriteGuard = true;
    try { await storageSet({ config: cfg }); } finally { selfWriteGuard = false; }
    await applyProxySettings();
    syncServersToBackend(cfg.servers, true);
    syncSubscriptionUrlToBackend(cfg.subscriptionUrl, cfg.subscriptionInfo);
  } catch(e) {}
}

async function checkServiceHealthAndSync() {
  const wasOnline = serviceOnline;
  const wasReconnecting = serviceReconnecting;
  try {
    const res = await fetch("http://127.0.0.1:10850/status", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      serviceOnline = !!data.online;
      serviceReconnecting = false;
      if (serviceOnline) {
        await reconcileActiveServer(data);
        if (!wasOnline) await repushRoutingToBackend();
      }
    } else {
      serviceOnline = false;
      serviceReconnecting = true;
    }
  } catch(err) {
    serviceOnline = false;
    serviceReconnecting = true;
  }
  if (wasOnline !== serviceOnline || wasReconnecting !== serviceReconnecting) {
    try {
      const data = await storageGet("config");
      updateBadge(data && data.config ? { ...DEFAULT_CONFIG, ...data.config } : DEFAULT_CONFIG);
    } catch(e) {}
  }
}

setInterval(checkServiceHealthAndSync, 10000);

if (extApi && extApi.alarms) {
  try {
    extApi.alarms.create("west_service_sync", { periodInMinutes: 0.25 });
    extApi.alarms.create("west_sub_refresh", { periodInMinutes: 45 });
    extApi.alarms.onAlarm.addListener((alarm) => {
      if (alarm.name === "west_service_sync") {
        checkServiceHealthAndSync();
      } else if (alarm.name === "west_sub_refresh") {
        autoRefreshSubscriptionIfNeeded(true);
      }
    });
  } catch(e) {}
}

if (typeof chrome !== "undefined" && chrome.runtime) chrome.runtime.onInstalled.addListener(async () => {
  const existing = await storageGet("config");
  let cfg = existing && existing.config ? { ...DEFAULT_CONFIG, ...existing.config } : { ...DEFAULT_CONFIG };
  migrateUserConfig(cfg);
  await storageSet({ config: cfg });
  await setupSubscriptionRule(cfg.subscriptionUrl || DEFAULT_CONFIG.subscriptionUrl);
  await applyProxySettings();
  checkServiceHealthAndSync();
  syncDomainRoutesToBackend(cfg.domainRoutes || DEFAULT_CONFIG.domainRoutes);
  autoRefreshSubscriptionIfNeeded(false);
});

if (typeof chrome !== "undefined" && chrome.runtime) chrome.runtime.onStartup.addListener(async () => {
  await applyProxySettings();
  const existing = await storageGet("config");
  const cfg = existing?.config || DEFAULT_CONFIG;
  checkServiceHealthAndSync();
  syncDomainRoutesToBackend(cfg.domainRoutes || DEFAULT_CONFIG.domainRoutes);
  autoRefreshSubscriptionIfNeeded(false);
});

if (extApi && extApi.storage) extApi.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.config) {
    if (selfWriteGuard) return;
    applyProxySettings();
  }
});

try {
  if (extApi && extApi.proxy && extApi.proxy.onProxyError) {
    extApi.proxy.onProxyError.addListener((details) => {
      console.warn("West Proxy Error:", details.error);
    });
  }
} catch(e) {}

if (extApi && extApi.runtime) extApi.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "APPLY_PROXY") {
    applyProxySettings().then(() => sendResponse({ success: true }));
    return true;
  }

  if (message.type === "UPDATE_SUB_RULE") {
    setupSubscriptionRule(message.url).then(() => sendResponse({ success: true }));
    return true;
  }

  if (message.type === "SELECT_SERVER") {
    (async () => {
      lastManualSelectAt = Date.now();
      const server = message.server;
      if (!server) {
        sendResponse({ success: false, error: "Сервер не передан" });
        return;
      }
      try {
        const data = await storageGet("config");
        const cfg = data.config || DEFAULT_CONFIG;
        cfg.activeServerId = server.id;
        cfg.activeServer = server;
        await storageSet({ config: cfg });
        await applyProxySettings();

        try {
          const res = await fetch("http://127.0.0.1:10850/select_server", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ server: server })
          });
          const resData = await res.json();
          sendResponse({
            success: true,
            coreUpdated: resData.success,
            message: resData.message,
            exitCountry: resData.exitCountry,
            lockedCountry: resData.lockedCountry,
            countryMismatch: !!(resData.success && resData.lockedCountry && resData.exitCountry && resData.lockedCountry !== resData.exitCountry)
          });
        } catch(coreErr) {
          sendResponse({ success: true, coreUpdated: false, message: "Сервер выбран (служба оффлайн)" });
        }
      } catch (err) {
        sendResponse({ success: false, error: err.message });
      }
    })();
    return true;
  }

  if (message.type === "FETCH_SUBSCRIPTION") {
    (async () => {
      const inputStr = (message.url || "").trim();
      if (!inputStr) {
        sendResponse({ success: false, error: "Пустая ссылка или данные" });
        return;
      }

      const activateNewPool = async (cfg) => {
        await syncServersToBackend(cfg.servers, true);
        await syncSubscriptionUrlToBackend(cfg.subscriptionUrl, cfg.subscriptionInfo);
        if (!cfg.activeServer || !cfg.activeServer.raw) {
          try {
            const autoRes = await fetch("http://127.0.0.1:10850/auto_main", {
              method: "POST", headers: { "Content-Type": "application/json" }, body: "{}"
            });
            const autoData = await autoRes.json();
            if (autoData && autoData.success && autoData.server) {
              cfg.activeServer = autoData.server;
              cfg.activeServerId = autoData.server.id;
              selfWriteGuard = true;
              try { await storageSet({ config: cfg }); } finally { selfWriteGuard = false; }
              await applyProxySettings();
              return autoData.server;
            }
          } catch(e) {}
          const first = (cfg.servers || [])[0];
          if (first) {
            cfg.activeServer = first;
            cfg.activeServerId = first.id;
            selfWriteGuard = true;
            try { await storageSet({ config: cfg }); } finally { selfWriteGuard = false; }
            try {
              await fetch("http://127.0.0.1:10850/select_server", {
                method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ server: first })
              });
            } catch(e) {}
          }
        }
        return cfg.activeServer;
      };

      if (!inputStr.startsWith("http://") && !inputStr.startsWith("https://")) {
        const parsed = parseSubscriptionText(inputStr);
        if (!isValidSubscriptionServers(parsed.servers)) {
          sendResponse({ success: false, error: "Подписка не отдала рабочие серверы. Текущие узлы и настройки сохранены." });
          return;
        }
        const data = await storageGet("config");
        const cfg = data.config ? { ...DEFAULT_CONFIG, ...data.config } : { ...DEFAULT_CONFIG };
        cfg.subscriptionUrl = "";
        cfg.servers = parsed.servers;
        cfg.subscriptionInfo = parsed.subInfo || `Импорт (${parsed.servers.length})`;
        cfg.lastUpdated = Date.now();
        restoreSavedServerState(cfg, true);
        await storageSet({ config: cfg });
        await applyProxySettings();
        await activateNewPool(cfg);
        sendResponse({ success: true, count: parsed.servers.length, subInfo: cfg.subscriptionInfo });
        return;
      }

      try {
        await setupSubscriptionRule(inputStr);
        const fetched = await fetchSubscriptionWithFallback(inputStr);
        if (!fetched) {
          sendResponse({ success: false, error: "Не удалось загрузить подписку. Проверьте интернет или доступность ссылки." });
          return;
        }

        const data = await storageGet("config");
        const cfg = data.config ? { ...DEFAULT_CONFIG, ...data.config } : { ...DEFAULT_CONFIG };
        cfg.subscriptionUrl = fetched.url;
        cfg.servers = fetched.parsed.servers;
        cfg.subscriptionInfo = fetched.parsed.subInfo || "Подписка активна";
        cfg.lastUpdated = Date.now();
        restoreSavedServerState(cfg, true);

        try {
          const subDomain = new URL(fetched.url).hostname;
          if (subDomain && !(cfg.proxyDomains || []).includes(subDomain)) {
            cfg.proxyDomains = [...(cfg.proxyDomains || []), subDomain];
          }
        } catch(e) {}

        await storageSet({ config: cfg });
        await applyProxySettings();
        await activateNewPool(cfg);

        sendResponse({
          success: true,
          count: fetched.parsed.servers.length,
          subInfo: cfg.subscriptionInfo
        });
      } catch (err) {
        sendResponse({ success: false, error: err.message });
      }
    })();
    return true;
  }

  if (message.type === "CLEAR_SUBSCRIPTION") {
    (async () => {
      try {
        const data = await storageGet("config");
        const cfg = data.config ? { ...DEFAULT_CONFIG, ...data.config } : { ...DEFAULT_CONFIG };
        cfg.subscriptionUrl = "";
        cfg.subscriptionInfo = "";
        cfg.servers = [];
        cfg.activeServerId = "";
        cfg.activeServer = null;
        cfg.lastUpdated = 0;
        await storageSet({ config: cfg });
        await applyProxySettings();
        await syncSubscriptionUrlToBackend("", "", true);
        sendResponse({ success: true });
      } catch (err) {
        sendResponse({ success: false, error: err.message });
      }
    })();
    return true;
  }

  if (message.type === "CHECK_CORE") {
    (async () => {
      const startTime = Date.now();
      let statusData = null;
      try {
        const res = await fetch("http://127.0.0.1:10850/status", { cache: "no-store" });
        if (res.ok) {
          statusData = await res.json();
        }
      } catch(e) {}

      const latency = Date.now() - startTime;
      if (statusData && statusData.online) {
        serviceOnline = true;
        serviceReconnecting = false;
        sendResponse({
          online: true,
          reconnecting: false,
          latency: latency,
          xrayRunning: statusData.xrayRunning,
          activeServer: statusData.activeServer,
          socksPort: statusData.socksPort,
          watchdogActive: statusData.watchdogActive,
          tunBypassInterface: statusData.tunBypassInterface,
          failoverActive: statusData.failoverActive,
          failoverEvent: statusData.failoverEvent,
          exitCountry: statusData.exitCountry,
          lockedCountry: statusData.lockedCountry,
          exitMismatch: statusData.exitMismatch
        });
      } else {
        serviceOnline = false;
        serviceReconnecting = true;
        sendResponse({
          online: false,
          reconnecting: true,
          latency: null,
          error: "Служба West Service переподключается..."
        });
      }
    })();
    return true;
  }

  if (message.type === "PING_SERVERS") {
    (async () => {
      try {
        const res = await fetch("http://127.0.0.1:10850/ping_servers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ servers: message.servers || [] })
        });
        const data = await res.json();
        sendResponse(data);
      } catch(e) {
        sendResponse({ success: false, error: e.message });
      }
    })();
    return true;
  }

  if (message.type === "SET_DOMAIN_ROUTE") {
    (async () => {
      try {
        const data = await storageGet("config");
        const cfg = data.config || DEFAULT_CONFIG;
        if (!cfg.domainRoutes) cfg.domainRoutes = {};
        const domain = cleanDomainForPac(message.domain);
        if (domain) {
          cfg.domainRoutes[domain] = message.serverId;
          if (message.serverId === "direct") {
            if (!cfg.bypassDomains.includes(domain)) cfg.bypassDomains.push(domain);
            cfg.proxyDomains = (cfg.proxyDomains || []).filter(d => d !== domain);
          } else {
            if (!cfg.proxyDomains.includes(domain)) cfg.proxyDomains.push(domain);
            cfg.bypassDomains = (cfg.bypassDomains || []).filter(d => d !== domain);
          }
          await storageSet({ config: cfg });
          await applyProxySettings();
          syncDomainRoutesToBackend(cfg.domainRoutes);
          sendResponse({ success: true });
        } else {
          sendResponse({ success: false, error: "Некорректный домен" });
        }
      } catch(err) {
        sendResponse({ success: false, error: err.message });
      }
    })();
    return true;
  }

  if (message.type === "REMOVE_DOMAIN_ROUTE") {
    (async () => {
      try {
        const data = await storageGet("config");
        const cfg = data.config || DEFAULT_CONFIG;
        if (cfg.domainRoutes && message.domain) {
          const domain = cleanDomainForPac(message.domain);
          delete cfg.domainRoutes[domain];
          await storageSet({ config: cfg });
          await applyProxySettings();
          syncDomainRoutesToBackend(cfg.domainRoutes);
        }
        sendResponse({ success: true });
      } catch(err) {
        sendResponse({ success: false, error: err.message });
      }
    })();
    return true;
  }

  if (message.type === "TOGGLE_GEMINI_US") {
    (async () => {
      try {
        const data = await storageGet("config");
        const cfg = data.config || DEFAULT_CONFIG;
        cfg.geminiUsRouting = !!message.enabled;
        const pool = cfg.servers || DEFAULT_CONFIG.servers || [];
        const usVless = pool.find(s => (s.flag === "🇺🇸" || /usa|united states/i.test(s.name || "")) && (s.proto || "").toLowerCase() === "vless");
        const usSrv = message.serverId || cfg.geminiServerId || usVless?.id || null;
        cfg.geminiServerId = usSrv;
        const chosen = pool.find(s => s.id === usSrv);
        if (chosen) cfg.geminiServerRaw = chosen.raw;
        if (!cfg.domainRoutes) cfg.domainRoutes = {};

        const geminiList = (typeof GEMINI_DOMAINS !== "undefined" && GEMINI_DOMAINS) || [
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
          "oauthaccountmanager.googleapis.com"
        ];

        const routeTarget = (message.serverId && message.serverId !== "auto-us") ? message.serverId : "auto-us";
        for (const gd of geminiList) {
          if (cfg.geminiUsRouting) {
            cfg.domainRoutes[gd] = routeTarget;
            if (!cfg.proxyDomains.includes(gd)) cfg.proxyDomains.push(gd);
            cfg.bypassDomains = (cfg.bypassDomains || []).filter(d => d !== gd);
          } else {
            delete cfg.domainRoutes[gd];
          }
        }
        await storageSet({ config: cfg });
        await applyProxySettings();
        syncDomainRoutesToBackend(cfg.domainRoutes);
        sendResponse({ success: true, enabled: cfg.geminiUsRouting, serverId: usSrv });
      } catch(err) {
        sendResponse({ success: false, error: err.message });
      }
    })();
    return true;
  }

  if (message.type === "SELECT_COUNTRY") {
    (async () => {
      lastManualSelectAt = Date.now();
      const iso = String(message.iso || "").trim().toUpperCase();
      if (!iso) {
        sendResponse({ success: false, error: "Страна не указана" });
        return;
      }
      try {
        const res = await fetch("http://127.0.0.1:10850/select_country", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ iso })
        });
        const result = await res.json();
        if (result.success && result.server) {
          const data = await storageGet("config");
          const cfg = data.config || DEFAULT_CONFIG;
          cfg.activeServerId = result.server.id;
          cfg.activeServer = result.server;
          await storageSet({ config: cfg });
          await applyProxySettings();
        }
        sendResponse(result);
      } catch (e) {
        sendResponse({ success: false, error: e.message });
      }
    })();
    return true;
  }

  if (message.type === "AUTO_MAIN") {
    (async () => {
      try {
        const res = await fetch("http://127.0.0.1:10850/auto_main", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: "{}"
        });
        const result = await res.json();
        if (result.success && result.server) {
          const data = await storageGet("config");
          const cfg = data.config || DEFAULT_CONFIG;
          cfg.activeServerId = result.server.id;
          cfg.activeServer = result.server;
          await storageSet({ config: cfg });
          await applyProxySettings();
        }
        sendResponse(result);
      } catch (e) {
        sendResponse({ success: false, error: e.message });
      }
    })();
    return true;
  }

  if (message.type === "AUTO_GEMINI") {
    (async () => {
      try {
        const res = await fetch("http://127.0.0.1:10850/auto_gemini", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: "{}"
        });
        const result = await res.json();
        if (result.success && result.server) {
          const data = await storageGet("config");
          const cfg = data.config || DEFAULT_CONFIG;
          cfg.geminiUsRouting = true;
          cfg.geminiServerId = "auto-us";
          cfg.geminiServerRaw = result.server.raw;
          if (!cfg.domainRoutes) cfg.domainRoutes = {};
          const gemList = (typeof GEMINI_DOMAINS !== "undefined" && GEMINI_DOMAINS) || [];
          for (const gd of gemList) {
            if (cfg.domainRoutes[gd] !== "direct") cfg.domainRoutes[gd] = "auto-us";
          }
          await storageSet({ config: cfg });
          await applyProxySettings();
        }
        sendResponse(result);
      } catch (e) {
        sendResponse({ success: false, error: e.message });
      }
    })();
    return true;
  }

  if (message.type === "DIAGNOSE") {
    (async () => {
      try {
        const res = await fetch("http://127.0.0.1:10850/diagnose");
        const data = await res.json();
        sendResponse({ success: true, data: data });
      } catch(e) {
        sendResponse({ success: false, error: "Служба West Service не запущена" });
      }
    })();
    return true;
  }
});
