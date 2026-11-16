let appConfig = null;
let currentTabDomain = "";
let currentDomainSubTab = "dedicated";
let serverPings = {};

const UI_STATE_KEY = "uiState";
let uiState = { tab: "servers", subTab: "dedicated", scroll: {} };

// Firefox/LibreWolf exposes both `browser` (promises) and `chrome` (callbacks).
// Guarantee `chrome` exists so callback-style runtime.sendMessage keeps working.
if (typeof chrome === "undefined" && typeof browser !== "undefined") {
  window.chrome = browser;
}

// Firefox/LibreWolf: chrome.* callbacks return no promise. Normalize once.
const api = (() => {
  const isFF = typeof browser !== "undefined" && browser.runtime &&
    String(browser.runtime.getURL("")).indexOf("moz-extension://") === 0;
  if (isFF) {
    return {
      storageGet: (k) => browser.storage.local.get(k),
      storageSet: (o) => browser.storage.local.set(o),
      tabsQuery: (q) => browser.tabs.query(q),
      tabsCreate: (o) => browser.tabs.create(o)
    };
  }
  return {
    storageGet: (k) => chrome.storage.local.get(k),
    storageSet: (o) => chrome.storage.local.set(o),
    tabsQuery: (q) => chrome.tabs.query(q),
    tabsCreate: (o) => chrome.tabs.create(o)
  };
})();

function saveUiState() {
  try {
    uiState.scroll.servers = document.getElementById("serversListContainer")?.scrollTop || 0;
    uiState.scroll.recommended = document.getElementById("recListContainer")?.scrollTop || 0;
    uiState.scroll.dedicated = document.getElementById("dedicatedListContainer")?.scrollTop || 0;
    api.storageSet({ [UI_STATE_KEY]: uiState });
  } catch(e) {}
}

async function loadUiState() {
  try {
    const d = await api.storageGet(UI_STATE_KEY);
    if (d[UI_STATE_KEY]) uiState = Object.assign(uiState, d[UI_STATE_KEY]);
  } catch(e) {}
}

function activateTab(tabName, persist = true) {
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t.dataset.tab === tabName));
  document.querySelectorAll(".pane").forEach(p => p.classList.toggle("active", p.id === "tab-" + tabName));
  uiState.tab = tabName;
  if (persist) saveUiState();
  const sc = uiState.scroll[tabName];
  if (sc) {
    requestAnimationFrame(() => {
      const el = document.getElementById(tabName === "servers" ? "serversListContainer" :
        tabName === "recommended" ? "recListContainer" : tabName === "routing" ? "dedicatedListContainer" : "");
      if (el) el.scrollTop = sc;
    });
  }
}

function isExpandedView() {
  return new URLSearchParams(location.search).has("full");
}

function setupExpand() {
  const btn = document.getElementById("expandBtn");
  if (!btn) return;
  if (isExpandedView()) {
    document.body.classList.add("expanded");
    btn.title = "Свернуть";
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14h6v6"/><path d="M20 10h-6V4"/><path d="M14 10l7-7"/><path d="M10 14l-7 7"/></svg>';
    btn.onclick = () => window.close();
  } else {
    btn.onclick = () => api.tabsCreate({ url: chrome.runtime.getURL("popup.html?full=1") });
  }
}

function showToast(message) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("show");
  setTimeout(() => {
    toast.classList.remove("show");
  }, 2500);
}

function updateCoreStatus(state) {
  const dot = document.getElementById("coreStatusDot");
  const txt = document.getElementById("coreStatusText");
  if (dot) {
    dot.className = "core-dot" + (state === "ok" ? " ok" : state === "wait" ? " wait" : " off");
  }
  if (txt) {
    if (state === "wait") {
      txt.textContent = "West Core · подключение";
    } else if (state === "off") {
      txt.textContent = "West Core · офлайн";
    } else {
      txt.textContent = `West Core · ${appConfig?.proxyPort || 55551} · ${appConfig?.usProxyPort || 55553} US`;
    }
  }
}

async function saveConfig() {
  await api.storageSet({ config: appConfig });
  chrome.runtime.sendMessage({ type: "APPLY_PROXY" }, () => {
    if (chrome.runtime.lastError) {}
  });
}

function getUsServers(servers) {
  const list = servers || [];
  return list.filter(s => {
    const n = (s.name || "").toLowerCase();
    return s.flag === "🇺🇸" || n.includes("usa") || n.includes("us ") || n.includes("united states");
  });
}

const ISO_BY_FLAG = {
  "🇺🇸": "US", "🇬🇧": "GB", "🇸🇪": "SE", "🇩🇪": "DE", "🇳🇱": "NL", "🇫🇮": "FI",
  "🇵🇱": "PL", "🇱🇻": "LV", "🇫🇷": "FR", "🇮🇹": "IT", "🇨🇿": "CZ", "🇦🇹": "AT",
  "🇪🇸": "ES", "🇹🇷": "TR", "🇯🇵": "JP", "🇸🇬": "SG", "🇨🇦": "CA", "🇷🇺": "RU",
  "🇲🇩": "MD", "🇷🇴": "RO", "🇰🇿": "KZ", "🇦🇺": "AU", "🇭🇰": "HK", "🇨🇭": "CH",
  "🇧🇪": "BE", "🇩🇰": "DK", "🇳🇴": "NO", "🇮🇱": "IL", "🇦🇪": "AE", "🇺🇦": "UA",
  "🇭🇺": "HU", "🇧🇬": "BG", "🇧🇷": "BR", "🇮🇳": "IN"
};

const COUNTRY_NAMES = {
  US: "United States", GB: "United Kingdom", SE: "Sweden", DE: "Germany",
  NL: "Netherlands", FI: "Finland", PL: "Poland", LV: "Latvia", FR: "France",
  IT: "Italy", CZ: "Czechia", AT: "Austria", ES: "Spain", TR: "Turkey",
  JP: "Japan", SG: "Singapore", CA: "Canada", RU: "Russia", MD: "Moldova",
  RO: "Romania", KZ: "Kazakhstan", AU: "Australia", HK: "Hong Kong",
  CH: "Switzerland", BE: "Belgium", DK: "Denmark", NO: "Norway", IL: "Israel",
  AE: "UAE", UA: "Ukraine", HU: "Hungary", BG: "Bulgaria", BR: "Brazil", IN: "India"
};

const COUNTRY_WORDS = {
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
};

function countryOf(server) {
  if (!server) return { code: "--", name: "Неизвестно" };
  const flag = server.flag || extractFlag(server.name, server.host);
  const code = ISO_BY_FLAG[flag];
  if (code) return { code, name: COUNTRY_NAMES[code] || code };
  const n = (server.name || " " + (server.host || "")).toLowerCase();
  for (const key in COUNTRY_WORDS) {
    if (n.includes(key)) {
      const c = COUNTRY_WORDS[key];
      return { code: c, name: COUNTRY_NAMES[c] || c };
    }
  }
  return { code: "--", name: "Другое" };
}

function pluralRu(n, forms) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return forms[1];
  return forms[2];
}

const ICONS = {
  target: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="22" x2="18" y1="12" y2="12"/><line x1="6" x2="2" y1="12" y2="12"/><line x1="12" x2="12" y1="6" y2="2"/><line x1="12" x2="12" y1="22" y2="18"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
};

function isUnsupportedProto(server) {
  const p = (server.proto || "").toLowerCase();
  return p === "hy2" || p === "hysteria2";
}

function updateBadgeAndUI() {
  const masterToggle = document.getElementById("masterToggle");
  const activeHeader = document.getElementById("activeServerHeader");
  const activeFlag = document.getElementById("activeServerFlag");
  const activePing = document.getElementById("activeServerPing");

  if (masterToggle) masterToggle.checked = appConfig.enabled;

  document.querySelectorAll(".mode-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.mode === appConfig.mode);
  });

  updateCoreStatus("ok");

  const serversBadge = document.getElementById("serversCountBadge");
  if (serversBadge) serversBadge.textContent = (appConfig.servers || []).length;

  const customCount = Object.keys(appConfig.domainRoutes || {}).length;
  const customCountBadge = document.getElementById("domainRulesCountBadge");
  if (customCountBadge) customCountBadge.textContent = customCount;

  const activeSrv = (appConfig.servers || []).find(s => s.id === appConfig.activeServerId) || appConfig.activeServer || (appConfig.servers || [])[0];
  if (activeHeader && activeSrv) {
    const sName = cleanServerName(activeSrv.name);
    activeHeader.textContent = sName || "Подключен";
    const country = countryOf(activeSrv);
    if (activeFlag) activeFlag.textContent = country.code;
    const countryNameEl = document.getElementById("activeCountryName");
    if (countryNameEl) countryNameEl.textContent = country.name;
    const pingVal = serverPings[activeSrv.id];
    if (activePing) {
      activePing.textContent = pingVal ? `${pingVal} ms` : "";
    }
  }
}

function updateCurrentSiteBar() {
  const domainEl = document.getElementById("currentDomain");
  const statusEl = document.getElementById("currentSiteStatus");
  const btnEl = document.getElementById("currentSiteBtn");
  const geminiBtn = document.getElementById("geminiSiteQuickBtn");
  if (!domainEl || !statusEl || !btnEl) return;

  if (!currentTabDomain) {
    domainEl.textContent = "Служебная вкладка";
    statusEl.textContent = "Direct";
    statusEl.className = "site-status direct";
    btnEl.style.display = "none";
    if (geminiBtn) geminiBtn.style.display = "none";
    return;
  }

  domainEl.textContent = currentTabDomain;
  btnEl.style.display = "inline-flex";

  const isLan = currentTabDomain === "localhost" ||
    currentTabDomain === "127.0.0.1" ||
    currentTabDomain.endsWith(".local") ||
    currentTabDomain.endsWith(".lan") ||
    currentTabDomain.startsWith("192.168.") ||
    currentTabDomain.startsWith("10.");
  if (isLan) {
    statusEl.textContent = "LAN (Direct)";
    statusEl.className = "site-status direct";
    btnEl.style.display = "none";
    if (geminiBtn) geminiBtn.style.display = "none";
    return;
  }

  // Populate site dropdown if needed

  const isGeminiSite = currentTabDomain.includes("gemini") || currentTabDomain.includes("aistudio") || currentTabDomain.includes("makersuite") || currentTabDomain.includes("bard.google");
  const assignedServerId = (appConfig.domainRoutes || {})[currentTabDomain];

  if (assignedServerId) {
    if (assignedServerId === "direct") {
      statusEl.textContent = "Direct";
      statusEl.className = "site-status direct";
      btnEl.textContent = "В VPN";
    } else {
      const srvObj = (appConfig.servers || []).find(s => s.id === assignedServerId);
      const isUs = srvObj && (srvObj.flag === "🇺🇸" || (srvObj.name && srvObj.name.includes("USA")));
      if (isUs) {
        statusEl.textContent = "US · Gemini";
        statusEl.className = "site-status gemini-us";
      } else {
        statusEl.textContent = `VPN: ${srvObj ? cleanServerName(srvObj.name).slice(0, 16) : 'Выделенный'}`;
        statusEl.className = "site-status proxy";
      }
      btnEl.textContent = "В Direct";
    }
    if (geminiBtn) geminiBtn.style.display = "none";
    return;
  }

  const isYt = ["youtube.com", "youtu.be", "googlevideo.com", "ytimg.com", "ggpht.com", "gvt1.com", "youtube-nocookie.com", "yt.be", "youtubekids.com", "wide-youtube.l.google.com", "jnn-pa.googleapis.com"].some(
    d => currentTabDomain === d || currentTabDomain.endsWith("." + d)
  );

  if (isYt) {
    if (appConfig.youtubeDirect !== false) {
      statusEl.textContent = "Zapret (Direct)";
      statusEl.className = "site-status direct";
      btnEl.textContent = "В VPN";
    } else {
      statusEl.textContent = "В VPN";
      statusEl.className = "site-status proxy";
      btnEl.textContent = "В Direct";
    }
    if (geminiBtn) geminiBtn.style.display = "none";
    return;
  }

  const inProxy = (appConfig.proxyDomains || []).some(
    d => currentTabDomain === d || currentTabDomain.endsWith("." + d)
  );
  const inBypass = (appConfig.bypassDomains || []).some(
    d => currentTabDomain === d || currentTabDomain.endsWith("." + d)
  );

  if (inProxy) {
    statusEl.textContent = "В VPN";
    statusEl.className = "site-status proxy";
    btnEl.textContent = "В Direct";
  } else if (inBypass) {
    statusEl.textContent = "В Direct";
    statusEl.className = "site-status direct";
    btnEl.textContent = "В VPN";
  } else {
    if (appConfig.mode === "all") {
      statusEl.textContent = "В VPN (Все)";
      statusEl.className = "site-status proxy";
      btnEl.textContent = "В Direct";
    } else {
      statusEl.textContent = "Direct (По умолч.)";
      statusEl.className = "site-status direct";
      btnEl.textContent = "В VPN";
    }
  }

  if (geminiBtn) {
    geminiBtn.style.display = isGeminiSite ? "inline-flex" : "none";
  }
}

function isLanDomain(d) {
  if (!d) return true;
  return d === "localhost" || d === "127.0.0.1" || d.endsWith(".local") || d.endsWith(".lan") || d.startsWith("192.168.") || d.startsWith("10.");
}

function buildServerOptionsHtml(selectedId, includeDefault = true, includeDirect = true) {
  const servers = appConfig.servers || [];
  const usServers = getUsServers(servers);
  const otherServers = servers.filter(s => !usServers.includes(s));
  let html = "";

  if (includeDefault) {
    html += `<option value="default" ${selectedId === 'default' ? 'selected' : ''}>Основной VPN (по умолч.)</option>`;
  }
  if (includeDirect) {
    html += `<option value="direct" ${selectedId === 'direct' ? 'selected' : ''}>Direct (без VPN)</option>`;
  }

  if (usServers.length > 0) {
    html += `<optgroup label="US — для Gemini / AI">`;
    usServers.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    usServers.forEach(s => {
      html += `<option value="${s.id}" ${selectedId === s.id ? 'selected' : ''}>${cleanServerName(s.name)}</option>`;
    });
    html += `</optgroup>`;
  }

  const byCountry = new Map();
  otherServers.forEach(s => {
    const co = countryOf(s);
    if (!byCountry.has(co.code)) byCountry.set(co.code, { code: co.code, name: co.name, items: [] });
    byCountry.get(co.code).items.push(s);
  });
  const groups = Array.from(byCountry.values()).sort((a, b) => a.name.localeCompare(b.name));
  groups.forEach(g => {
    g.items.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    html += `<optgroup label="${g.name} · ${pluralRu(g.items.length, ["узел", "узла", "узлов"])}">`;
    g.items.forEach(s => {
      html += `<option value="${s.id}" ${selectedId === s.id ? 'selected' : ''}>${cleanServerName(s.name)}</option>`;
    });
    html += `</optgroup>`;
  });

  return html;
}


function updateGeminiCard() {
  const geminiToggle = document.getElementById("geminiToggle");
  const geminiSelect = document.getElementById("geminiServerSelect");

  if (geminiToggle) geminiToggle.checked = !!appConfig.geminiUsRouting;

  if (geminiSelect) {
    const servers = appConfig.servers || [];
    const usServers = getUsServers(servers);
    geminiSelect.innerHTML = "";

    if (usServers.length === 0) {
      const opt = document.createElement("option");
      opt.value = appConfig.activeServerId || "srv_27";
      opt.textContent = "Авто-поиск US (srv_27)";
      geminiSelect.appendChild(opt);
    } else {
      usServers.forEach(s => {
        const opt = document.createElement("option");
        opt.value = s.id;
        opt.textContent = `[${countryOf(s).code}] ${cleanServerName(s.name)}`;
        if (s.id === appConfig.geminiServerId) opt.selected = true;
        geminiSelect.appendChild(opt);
      });
    }

    if (appConfig.geminiServerId) {
      geminiSelect.value = appConfig.geminiServerId;
    }
  }
}

async function selectServer(server) {
  if (!server) return;
  const cleanName = cleanServerName(server.name);
  showToast(`Подключение: ${cleanName}...`);

  chrome.runtime.sendMessage({ type: "SELECT_SERVER", server: server }, async (res) => {
    // Refresh from storage: background is the source of truth (it may have rolled back)
    const stored = await api.storageGet("config");
    if (stored && stored.config) appConfig = stored.config;
    renderAll();

    if (res && res.success) {
      if (res.coreUpdated) {
        showToast(`Активен: ${cleanName}`);
      } else if (res.message && res.message !== "OK") {
        showToast(`Ядро: ${res.message}`);
      } else {
        showToast(`Выбран в PAC: ${cleanName}`);
      }
      setTimeout(refreshActiveProbe, 2500);
    } else {
      const msg = res ? (res.message || res.error) : "Таймаут";
      showToast(msg && msg.length > 60 ? msg.slice(0, 60) + "…" : (msg || "Не удалось переключить"));
      setTimeout(refreshActiveProbe, 1500);
    }
  });
}

let countryCheckCache = null;
let countryPollTimer = null;
let countryPollActive = false;

async function loadCountryCheckCache() {
  try {
    const data = await api.storageGet("countryCheck");
    countryCheckCache = data.countryCheck || null;
  } catch(e) {}
}

function startCountryCheck() {
  fetch("http://127.0.0.1:10850/check_countries", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ servers: appConfig.servers || [] })
  }).then(() => pollCountryCheck()).catch(() => {
    showToast("Служба West Service не запущена");
  });
}

function pollCountryCheck() {
  if (countryPollActive) return;
  countryPollActive = true;
  if (countryPollTimer) clearTimeout(countryPollTimer);
  const tick = () => {
    fetch("http://127.0.0.1:10850/check_countries", { cache: "no-store" })
      .then(r => r.json())
      .then(data => {
        if (!data || !data.success) return;
        const prevState = countryCheckCache ? countryCheckCache.state : null;
        countryCheckCache = data;
        renderRecommendedTab();
        if (data.state === "running") {
          countryPollTimer = setTimeout(tick, 1200);
        } else {
          if (data.state === "done") {
            api.storageSet({ countryCheck: data });
          }
          countryPollTimer = null;
          countryPollActive = false;
        }
      })
      .catch(() => { countryPollTimer = setTimeout(tick, 2000); });
  };
  tick();
}

function renderRecommendedTab() {
  const list = document.getElementById("recListContainer");
  const sub = document.getElementById("recSubText");
  const badge = document.getElementById("recommendedCountBadge");
  if (!list) return;
  const data = countryCheckCache;

  if (data && data.state === "running") {
    const p = data.progress || { done: 0, total: 0 };
    if (sub) sub.textContent = p.total ? `Честная проверка: ${p.done}/${p.total} узлов...` : "Честная проверка регионов...";
    if (!(data.results || []).length) {
      list.innerHTML = `<div class="empty-state">Проверяем реальный трафик и Gemini по каждой стране...</div>`;
    } else {
      renderRecList(list, data.results.filter(r => r.full && r.geminiOk), []);
    }
    if (badge) badge.textContent = "";
    return;
  }

  if (!data || !data.results || !data.results.length) {
    if (sub) sub.textContent = "Реальный трафик + Gemini + страна выхода — только проверенные регионы";
    list.innerHTML = `<div class="empty-state">Нажмите «Проверить все» — здесь появятся серверы, где Gemini работает 100%</div>`;
    if (badge) badge.textContent = "0";
    return;
  }

  const full = data.results.filter(r => r.full && r.geminiOk);
  if (badge) badge.textContent = full.length;
  const ago = data.finishedAt ? Math.max(0, Math.round((Date.now() / 1000 - data.finishedAt) / 60)) : null;
  if (sub) sub.textContent = (ago !== null ? `Проверено ${ago} мин назад · ` : "") +
    `Gemini гарантирован в ${full.length} ${pluralRu(full.length, ["регионе", "регионах", "регионах"])}`;
  renderRecList(list, full, data.results.filter(r => !r.full));
}

function renderRecList(list, rows, deadRows) {
  list.innerHTML = "";
  if (!rows.length) {
    list.innerHTML = `<div class="empty-state">Полностью доступных регионов нет — запустите проверку заново</div>`;
  } else {
    rows.forEach(r => {
      const row = document.createElement("div");
      row.className = "list-row";
      row.title = "Клик — подключиться к лучшему узлу региона";
      row.innerHTML = `
        <span class="iso-badge">${r.code}</span>
        <span class="list-name">${r.name}</span>
        ${r.latencyMs !== null && r.latencyMs !== undefined ? `<span class="cr-lat">${r.latencyMs} ms</span>` : ""}
        <button class="btn btn-ghost btn-xs rec-task-btn" title="Включить режим задач Gemini через этот регион">Задача</button>
        <span class="cr-gemini ok" title="Gemini открывается через этот регион">${ICONS.check}</span>
      `;
      row.onclick = async () => {
        const srv = (appConfig.servers || []).find(s => s.id === r.bestServerId);
        if (!srv) {
          showToast("Узел не найден в подписке — обновите подписку");
          return;
        }
        await selectServer(srv);
      };
      const btn = row.querySelector(".rec-task-btn");
      if (btn) {
        btn.onclick = (e) => {
          e.stopPropagation();
          applyTaskToServer(r);
        };
      }
      list.appendChild(row);
    });
  }

  if (deadRows && deadRows.length) {
    const divider = document.createElement("div");
    divider.className = "country-divider";
    divider.textContent = `Недоступные регионы (${deadRows.length})`;
    list.appendChild(divider);
    deadRows.forEach(r => {
      const row = document.createElement("div");
      row.className = "list-row dead";
      row.title = r.reason || "Регион недоступен";
      row.innerHTML = `
        <span class="iso-badge">${r.code}</span>
        <span class="list-name">${r.name}</span>
        <span class="cr-gemini err">${ICONS.x}</span>
      `;
      list.appendChild(row);
    });
  }
}

function applyTaskToServer(region) {
  const srvId = region.bestServerId;
  chrome.runtime.sendMessage({
    type: "TOGGLE_GEMINI_US",
    enabled: true,
    serverId: srvId
  }, async (res) => {
    if (!res || !res.success) {
      showToast("Не удалось применить режим задач");
      return;
    }
    const stored = await api.storageGet("config");
    appConfig = stored.config || appConfig;
    renderAll();
    showToast(`Задача: Gemini через ${region.name} (проверено)`);
  });
}

function refreshActiveProbe() {
  fetch("http://127.0.0.1:10850/probe_active", { cache: "no-store" })
    .then(r => r.json())
    .then(data => renderExitLine(data))
    .catch(() => {});
}

function renderExitLine(data) {
  const line = document.getElementById("exitLine");
  const dot = document.getElementById("exitDot");
  const txt = document.getElementById("exitText");
  if (!line || !dot || !txt) return;
  if (!data || !data.success) {
    line.style.display = "none";
    return;
  }
  const active = appConfig.activeServer || (appConfig.servers || []).find(s => s.id === appConfig.activeServerId);
  const expected = active ? countryOf(active).code : null;
  const loc = data.exitCountry;
  const gem = data.geminiOk;
  let cls = "ok";
  const parts = [];
  if (!data.active) {
    parts.push("Трафик не идёт — узел заблокирован");
    cls = "err";
  } else if (loc) {
    const match = !expected || expected === "--" || loc === expected;
    parts.push(`Выход: ${loc}` + (expected && expected !== "--" ? (match ? " · совпадает" : ` · ожидалось ${expected}`) : ""));
    cls = match ? "ok" : "warn";
  } else {
    parts.push("Выход: не определен");
    cls = "warn";
  }
  if (data.active) {
    parts.push(gem ? "Gemini ok" : (data.geminiBlocked ? "Gemini заблокирован" : "Gemini не открылся"));
    if (!gem) cls = "warn";
  }
  txt.textContent = parts.join(" · ");
  dot.className = "exit-dot " + cls;
  line.style.display = "flex";
}

function renderCountryChips() {
  const box = document.getElementById("countryChips");
  if (!box) return;
  const servers = (appConfig.servers || []).filter(s => !isUnsupportedProto(s));
  const map = new Map();
  servers.forEach(s => {
    const co = countryOf(s);
    if (!co.code || co.code === "--") return;
    if (!map.has(co.code)) map.set(co.code, { code: co.code, name: co.name, items: [] });
    map.get(co.code).items.push(s);
  });
  const activeCo = (() => {
    const act = servers.find(s => s.id === appConfig.activeServerId) || appConfig.activeServer;
    return act ? countryOf(act).code : null;
  })();

  const arr = Array.from(map.values()).sort((a, b) => {
    const pa = a.items.map(s => serverPings[s.id]).filter(v => typeof v === "number" && v !== null);
    const pb = b.items.map(s => serverPings[s.id]).filter(v => typeof v === "number" && v !== null);
    const ma = pa.length ? Math.min(...pa) : 1e9;
    const mb = pb.length ? Math.min(...pb) : 1e9;
    if (ma !== mb) return ma - mb;
    return a.name.localeCompare(b.name);
  });

  box.innerHTML = "";
  arr.forEach(c => {
    const chip = document.createElement("button");
    chip.className = "country-chip" + (c.code === activeCo ? " active" : "");
    chip.title = `${c.name} — ${c.items.length} узл. Нажмите, чтобы выбрать лучший`;
    const pings = c.items.map(s => serverPings[s.id]).filter(v => typeof v === "number" && v !== null);
    const best = pings.length ? Math.min(...pings) : null;
    chip.innerHTML = `<span class="chip-iso">${c.code}</span>${best !== null ? `<span class="chip-ping">${best}</span>` : ""}`;
    chip.onclick = () => {
      const alive = c.items.filter(s => serverPings[s.id] !== null);
      const pool = alive.length ? alive : c.items;
      const bestSrv = pool.reduce((a, b) => {
        const pa = serverPings[a.id], pb = serverPings[b.id];
        if (typeof pa !== "number") return b;
        if (typeof pb !== "number") return a;
        return pa <= pb ? a : b;
      });
      selectServer(bestSrv);
    };
    box.appendChild(chip);
  });
}

function renderServersList() {
  const container = document.getElementById("serversListContainer");
  if (!container) return;
  const prevScroll = container.scrollTop;
  const search = (document.getElementById("serverSearchInput")?.value || "").trim().toLowerCase();
  const servers = appConfig.servers || [];
  const filtered = search
    ? servers.filter(s =>
        s.name.toLowerCase().includes(search) ||
        (s.proto && s.proto.toLowerCase().includes(search)) ||
        (s.sni && s.sni.toLowerCase().includes(search)) ||
        (s.host && s.host.toLowerCase().includes(search)) ||
        countryOf(s).name.toLowerCase().includes(search) ||
        countryOf(s).code.toLowerCase() === search)
    : servers;

  container.innerHTML = "";

  if (filtered.length === 0) {
    container.innerHTML = `<div class="empty-state">${search ? "Серверов не найдено" : "Нет серверов"}</div>`;
    return;
  }

  const pingOf = (s) => {
    const v = serverPings[s.id];
    return typeof v === "number" && v !== null ? v : null;
  };
  const isActiveSrv = (s) => s.id === appConfig.activeServerId || (appConfig.activeServer && appConfig.activeServer.id === s.id);

  const sorted = [...filtered].sort((a, b) => {
    // STABLE order: grouping by country name, then ping. Selecting a server
    // never reorders the list, so the row stays exactly where it was.
    const ca = countryOf(a);
    const cb = countryOf(b);
    const cc = (ca.name || "").localeCompare(cb.name || "");
    if (cc !== 0) return cc;
    const aUnsup = isUnsupportedProto(a);
    const bUnsup = isUnsupportedProto(b);
    if (aUnsup !== bUnsup) return aUnsup ? 1 : -1;
    const aOff = serverPings[a.id] === null;
    const bOff = serverPings[b.id] === null;
    if (aOff !== bOff) return aOff ? 1 : -1;
    const pa = pingOf(a);
    const pb = pingOf(b);
    if (pa !== null && pb !== null) return pa - pb;
    if (pa !== null) return -1;
    if (pb !== null) return 1;
    return (a.name || "").localeCompare(b.name || "");
  });

  sorted.forEach(server => {
      const card = document.createElement("div");
      const isActive = server.id === appConfig.activeServerId || (appConfig.activeServer && appConfig.activeServer.id === server.id);
      const isGeminiUs = server.id === appConfig.geminiServerId;
      const unsupported = isUnsupportedProto(server);
      card.className = "server-card" + (isActive ? " active" : "") + (isGeminiUs ? " gemini-active" : "") + (unsupported ? " disabled" : "");

      const proto = (server.proto || "vless").toLowerCase();
      const cleanName = cleanServerName(server.name);

      const pingVal = serverPings[server.id];
      let pingHtml = `<span class="ping-pill none">--</span>`;
      if (pingVal !== undefined) {
        if (pingVal === null) {
          pingHtml = `<span class="ping-pill slow">offline</span>`;
        } else if (pingVal < 60) {
          pingHtml = `<span class="ping-pill fast">${pingVal} ms</span>`;
        } else if (pingVal < 150) {
          pingHtml = `<span class="ping-pill medium">${pingVal} ms</span>`;
        } else {
          pingHtml = `<span class="ping-pill slow">${pingVal} ms</span>`;
        }
      }

      const isUs = server.flag === "🇺🇸" || (server.name && (server.name.includes("USA") || server.name.includes("US ")));
      const isBoundToCurrentTab = !!currentTabDomain && ((appConfig.domainRoutes || {})[currentTabDomain] === server.id);
      const bindBtnHtml = currentTabDomain && !isLanDomain(currentTabDomain) && !unsupported
        ? `<button class="btn-icon btn-bind-site${isBoundToCurrentTab ? " bound" : ""}" title="${isBoundToCurrentTab ? "Назначен: " + currentTabDomain : "Привязать: " + currentTabDomain}">${ICONS.target}</button>`
        : "";

      const hostInfo = `${server.host}:${server.port}${server.sni ? " · " + server.sni : ""}`;
      card.innerHTML = `
        <div class="server-row-main">
          <span class="iso-badge" title="${countryOf(server).name}">${countryOf(server).code}</span>
          <span class="server-title" title="${server.name} — ${hostInfo}">${cleanName || "Server"}</span>
          ${isGeminiUs ? '<span class="proto-badge us">US</span>' : ""}
          ${pingHtml}
          <div class="server-actions">
            ${bindBtnHtml}
            ${!unsupported && isUs ? `<button class="btn-icon btn-set-gemini" title="Сделать сервером Gemini US">${ICONS.star}</button>` : ""}
            ${unsupported ? '<span class="proto-badge no-core">нет</span>' : (isActive ? `<span class="active-chip">${ICONS.check}</span>` : "")}
            <button class="btn-icon btn-copy" title="Копировать конфиг">${ICONS.copy}</button>
          </div>
        </div>
      `;

      if (unsupported) {
        card.title = "Ядро Xray не поддерживает Hysteria2 — выберите VLESS / VMess / Trojan / SS узел";
      } else {
        card.title = `${hostInfo} · клик — подключиться`;
        card.onclick = () => {
          if (!isActive) selectServer(server);
        };
      }

      const btnBind = card.querySelector(".btn-bind-site");
      if (btnBind) {
        btnBind.onclick = async (e) => {
          e.stopPropagation();
          if (!currentTabDomain) return;
          if (!appConfig.domainRoutes) appConfig.domainRoutes = {};
          appConfig.domainRoutes[currentTabDomain] = server.id;
          if (!(appConfig.proxyDomains || []).includes(currentTabDomain)) appConfig.proxyDomains.push(currentTabDomain);
          appConfig.bypassDomains = (appConfig.bypassDomains || []).filter(d => d !== currentTabDomain);
          await saveConfig();
          chrome.runtime.sendMessage({
            type: "SET_DOMAIN_ROUTE",
            domain: currentTabDomain,
            serverId: server.id
          });
          showToast(`${currentTabDomain} -> ${cleanName}`);
          renderAll();
        };
      }

      const btnGemini = card.querySelector(".btn-set-gemini");
      if (btnGemini) {
        btnGemini.onclick = async (e) => {
          e.stopPropagation();
          appConfig.geminiServerId = server.id;
          appConfig.geminiUsRouting = true;
          chrome.runtime.sendMessage({
            type: "TOGGLE_GEMINI_US",
            enabled: true,
            serverId: server.id
          }, async () => {
            const data = await api.storageGet("config");
            appConfig = data.config || appConfig;
            renderAll();
            showToast(`Сервер Gemini US: ${cleanName}`);
          });
        };
      }

      card.querySelector(".btn-copy").onclick = async (e) => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(server.raw);
          showToast("Конфигурация скопирована");
        } catch (err) {
          showToast("Ошибка копирования");
        }
      };

      container.appendChild(card);
    });

  // Restore scroll position so selecting a server never jumps the list
  container.scrollTop = prevScroll;
}

function renderDedicatedRoutesList() {
  const container = document.getElementById("dedicatedListContainer");
  if (!container) return;
  const search = (document.getElementById("dedicatedSearchInput")?.value || "").trim().toLowerCase();
  const routes = appConfig.domainRoutes || {};
  const entries = Object.entries(routes);

  const customBadge = document.getElementById("customServerCount");
  if (customBadge) customBadge.textContent = entries.length;

  const filtered = search ? entries.filter(([d]) => d.toLowerCase().includes(search)) : entries;

  container.innerHTML = "";
  if (filtered.length === 0) {
    container.innerHTML = `<div style="text-align:center; padding:18px; color:#64748b;">${search ? "Привязок не найдено" : "Нет выделенных привязок сайтов"}</div>`;
    return;
  }

  const servers = appConfig.servers || [];

  filtered.forEach(([domain, serverId]) => {
    const card = document.createElement("div");
    card.className = "domain-card";

    const optionsHtml = buildServerOptionsHtml(serverId, false, true);

    card.innerHTML = `
      <div class="domain-info">
        <span class="domain-name" title="${domain}">${domain}</span>
      </div>
      <div class="domain-actions">
        <select class="domain-server-inline-select" data-domain="${domain}" title="Сменить сервер для ${domain}">
          ${optionsHtml}
        </select>
        <button class="btn-del-domain" data-domain="${domain}" title="Удалить привязку">${ICONS.x}</button>
      </div>
    `;

    const inlineSelect = card.querySelector(".domain-server-inline-select");
    if (inlineSelect) {
      inlineSelect.onchange = async (e) => {
        const newSid = e.target.value;
        if (!appConfig.domainRoutes) appConfig.domainRoutes = {};
        appConfig.domainRoutes[domain] = newSid;
        if (newSid === "direct") {
          if (!(appConfig.bypassDomains || []).includes(domain)) appConfig.bypassDomains.push(domain);
          appConfig.proxyDomains = (appConfig.proxyDomains || []).filter(d => d !== domain);
        } else {
          if (!(appConfig.proxyDomains || []).includes(domain)) appConfig.proxyDomains.push(domain);
          appConfig.bypassDomains = (appConfig.bypassDomains || []).filter(d => d !== domain);
        }
        await saveConfig();
        chrome.runtime.sendMessage({
          type: "SET_DOMAIN_ROUTE",
          domain: domain,
          serverId: newSid
        });
        const matched = servers.find(s => s.id === newSid);
        const sName = matched ? cleanServerName(matched.name) : (newSid === 'direct' ? 'Direct' : newSid);
        showToast(`${domain} -> ${sName}`);
        renderAll();
      };
    }

    card.querySelector(".btn-del-domain").onclick = () => {
      chrome.runtime.sendMessage({ type: "REMOVE_DOMAIN_ROUTE", domain: domain }, async () => {
        delete appConfig.domainRoutes[domain];
        await api.storageSet({ config: appConfig });
        renderAll();
        showToast(`Привязка для ${domain} удалена`);
      });
    };

    container.appendChild(card);
  });

  // Populate new dedicated server select
  const select = document.getElementById("newDedicatedServerSelect");
  if (select) {
    const curVal = select.value || (appConfig.geminiServerId || "srv_27");
    select.innerHTML = buildServerOptionsHtml(curVal, false, true);
    select.value = curVal;
  }
}

function renderDomainList() {
  renderDedicatedRoutesList();

  const proxyContainer = document.getElementById("domainListContainer");
  const bypassContainer = document.getElementById("bypassListContainer");

  const pCount = document.getElementById("proxyCount");
  const bCount = document.getElementById("bypassCount");
  if (pCount) pCount.textContent = (appConfig.proxyDomains || []).length;
  if (bCount) bCount.textContent = (appConfig.bypassDomains || []).length;

  if (proxyContainer) {
    const search = (document.getElementById("domainSearchInput")?.value || "").trim().toLowerCase();
    const list = appConfig.proxyDomains || [];
    const filtered = search ? list.filter(d => d.includes(search)) : list;
    proxyContainer.innerHTML = "";
    if (filtered.length === 0) {
      proxyContainer.innerHTML = `<div style="text-align:center; padding:15px; color:#64748b;">${search ? "Ничего не найдено" : "Список пуст"}</div>`;
    } else {
      filtered.forEach(domain => {
        const row = document.createElement("div");
        row.className = "domain-card";
        row.innerHTML = `
          <span class="domain-name">${domain}</span>
          <button class="btn-del-domain" title="Удалить">${ICONS.x}</button>
        `;
        row.querySelector(".btn-del-domain").onclick = async () => {
          appConfig.proxyDomains = appConfig.proxyDomains.filter(d => d !== domain);
          await saveConfig();
          renderAll();
          showToast(`Удален: ${domain}`);
        };
        proxyContainer.appendChild(row);
      });
    }
  }

  if (bypassContainer) {
    const search = (document.getElementById("bypassSearchInput")?.value || "").trim().toLowerCase();
    const list = appConfig.bypassDomains || [];
    const filtered = search ? list.filter(d => d.includes(search)) : list;
    bypassContainer.innerHTML = "";
    if (filtered.length === 0) {
      bypassContainer.innerHTML = `<div style="text-align:center; padding:15px; color:#64748b;">${search ? "Ничего не найдено" : "Список пуст"}</div>`;
    } else {
      filtered.forEach(domain => {
        const row = document.createElement("div");
        row.className = "domain-card";
        row.innerHTML = `
          <span class="domain-name">${domain}</span>
          <button class="btn-del-domain" title="Удалить">${ICONS.x}</button>
        `;
        row.querySelector(".btn-del-domain").onclick = async () => {
          appConfig.bypassDomains = appConfig.bypassDomains.filter(d => d !== domain);
          await saveConfig();
          renderAll();
          showToast(`Удален: ${domain}`);
        };
        bypassContainer.appendChild(row);
      });
    }
  }
}

function renderDiagnostics(data) {
  const srvCard = document.getElementById("diagServiceStatus");
  const xrayCard = document.getElementById("diagXrayStatus");
  const usTunnelCard = document.getElementById("diagUsTunnelStatus");
  const recsBox = document.getElementById("diagRecsBox");
  const logsBox = document.getElementById("diagLogsBox");

  if (!data) {
    if (srvCard) { srvCard.textContent = "Не отвечает"; srvCard.className = "diag-card-status err"; }
    if (xrayCard) { xrayCard.textContent = "Остановлен"; xrayCard.className = "diag-card-status err"; }
    if (usTunnelCard) { usTunnelCard.textContent = "Остановлен"; usTunnelCard.className = "diag-card-status err"; }
    if (recsBox) {
      recsBox.innerHTML = `
        <div class="diag-err-title">Служба ядра West Service не запущена</div>
        <div>1. Ядро стартует автоматически при входе в Windows. Если не стартовало — запустите <code>start_service.vbs</code> в папке расширения.</div>
        <div>2. Сторонние VPN-клиенты (v2rayN и др.) для работы расширения не нужны.</div>
      `;
    }
    return;
  }

  if (srvCard) {
    srvCard.textContent = "Работает · 10850";
    srvCard.className = "diag-card-status ok";
  }

  if (xrayCard) {
    if (data.xrayCore && data.xrayCore.running) {
      xrayCard.textContent = `Активен · PID ${data.xrayCore.pid || "-"}`;
      xrayCard.className = "diag-card-status ok";
    } else {
      xrayCard.textContent = "Остановлен";
      xrayCard.className = "diag-card-status err";
    }
  }

  if (usTunnelCard) {
    const usActive = data.xrayCore && data.xrayCore.running;
    usTunnelCard.textContent = usActive ? `Активен · ${appConfig.usProxyPort || 55553}` : "Ожидает";
    usTunnelCard.className = usActive ? "diag-card-status ok" : "diag-card-status warn";
  }

  if (recsBox && data.recommendations) {
    recsBox.innerHTML = data.recommendations.map((r, i) => `<div>${i + 1}. ${r}</div>`).join("");
  }

  if (logsBox && data.xrayCore && data.xrayCore.logs) {
    logsBox.textContent = data.xrayCore.logs.length > 0 ? data.xrayCore.logs.join("\n") : "Лог пуст (ошибок нет)";
  }
}

function renderSettings() {
  const yt = document.getElementById("ytShieldToggle");
  const lan = document.getElementById("lanShieldToggle");
  const hfb = document.getElementById("httpFallbackToggle");
  const sub = document.getElementById("subUrlInput");

  if (yt) yt.checked = appConfig.youtubeDirect !== false;
  if (lan) lan.checked = appConfig.localBypass !== false;
  if (hfb) hfb.checked = appConfig.httpFallback !== false;
  if (sub) sub.value = appConfig.subscriptionUrl || "";
}

function renderAll() {
  updateBadgeAndUI();
  updateGeminiCard();
  updateCurrentSiteBar();
  renderCountryChips();
  renderDomainList();
  renderServersList();
  renderRecommendedTab();
  renderSettings();
}

function setupEventListeners() {
  document.getElementById("masterToggle")?.addEventListener("change", async (e) => {
    appConfig.enabled = e.target.checked;
    await saveConfig();
    updateBadgeAndUI();
  });

  document.querySelectorAll(".mode-btn").forEach(btn => {
    btn.onclick = async () => {
      appConfig.mode = btn.dataset.mode;
      await saveConfig();
      renderAll();
    };
  });

  document.querySelectorAll(".tab").forEach(tab => {
    tab.onclick = () => {
      activateTab(tab.dataset.tab);
      if (tab.dataset.tab === "diagnostics") {
        document.getElementById("runDiagBtn")?.click();
      }
    };
  });

  // Current Site Server Dropdown
  // Current Site Quick Toggle Button (В VPN / В Direct)
  document.getElementById("currentSiteBtn")?.addEventListener("click", async () => {
    if (!currentTabDomain) return;
    if (!appConfig.domainRoutes) appConfig.domainRoutes = {};
    const cur = appConfig.domainRoutes[currentTabDomain];
    const isCurrentlyVpn = cur !== "direct";
    if (isCurrentlyVpn) {
      appConfig.domainRoutes[currentTabDomain] = "direct";
      if (!(appConfig.bypassDomains || []).includes(currentTabDomain)) appConfig.bypassDomains.push(currentTabDomain);
      appConfig.proxyDomains = (appConfig.proxyDomains || []).filter(d => d !== currentTabDomain);
    } else {
      delete appConfig.domainRoutes[currentTabDomain];
      if (!(appConfig.proxyDomains || []).includes(currentTabDomain)) appConfig.proxyDomains.push(currentTabDomain);
      appConfig.bypassDomains = (appConfig.bypassDomains || []).filter(d => d !== currentTabDomain);
    }
    await saveConfig();
    chrome.runtime.sendMessage({
      type: "SET_DOMAIN_ROUTE",
      domain: currentTabDomain,
      serverId: isCurrentlyVpn ? "direct" : "default"
    });
    renderAll();
  });

  // Quick Gemini button on current site
  document.getElementById("geminiSiteQuickBtn")?.addEventListener("click", () => {
    if (!currentTabDomain) return;
    const usSrv = appConfig.geminiServerId || "srv_27";
    chrome.runtime.sendMessage({
      type: "SET_DOMAIN_ROUTE",
      domain: currentTabDomain,
      serverId: usSrv
    }, async () => {
      appConfig.domainRoutes[currentTabDomain] = usSrv;
      await api.storageSet({ config: appConfig });
      renderAll();
      showToast(`${currentTabDomain} привязан к серверу США!`);
    });
  });

  // Gemini Card Toggle
  document.getElementById("geminiToggle")?.addEventListener("change", (e) => {
    const isEnabled = e.target.checked;
    chrome.runtime.sendMessage({
      type: "TOGGLE_GEMINI_US",
      enabled: isEnabled,
      serverId: appConfig.geminiServerId
    }, async (res) => {
      appConfig.geminiUsRouting = isEnabled;
      const data = await api.storageGet("config");
      appConfig = data.config || appConfig;
      renderAll();
      showToast(isEnabled ? "Режим задач Gemini (США) включен" : "Режим Gemini отключен");
    });
  });

  // Gemini Server Select
  document.getElementById("geminiServerSelect")?.addEventListener("change", (e) => {
    const newUsId = e.target.value;
    appConfig.geminiServerId = newUsId;
    if (appConfig.geminiUsRouting) {
      chrome.runtime.sendMessage({
        type: "TOGGLE_GEMINI_US",
        enabled: true,
        serverId: newUsId
      }, async () => {
        const data = await api.storageGet("config");
        appConfig = data.config || appConfig;
        renderAll();
        showToast("Сервер США для Gemini обновлен");
      });
    } else {
      saveConfig();
    }
  });

  // Routing Subtabs
  document.getElementById("subTabDedicated")?.addEventListener("click", () => {
    switchRoutingSubtab("dedicated");
  });
  document.getElementById("subTabProxy")?.addEventListener("click", () => {
    switchRoutingSubtab("proxy");
  });
  document.getElementById("subTabBypass")?.addEventListener("click", () => {
    switchRoutingSubtab("bypass");
  });

  function switchRoutingSubtab(sub) {
    currentDomainSubTab = sub;
    document.querySelectorAll(".route-subtab").forEach(t => t.classList.remove("active"));
    document.querySelectorAll(".routing-subpane").forEach(p => p.classList.remove("active"));
    if (sub === "dedicated") {
      document.getElementById("subTabDedicated")?.classList.add("active");
      document.getElementById("subpaneDedicated")?.classList.add("active");
    } else if (sub === "proxy") {
      document.getElementById("subTabProxy")?.classList.add("active");
      document.getElementById("subpaneProxy")?.classList.add("active");
    } else {
      document.getElementById("subTabBypass")?.classList.add("active");
      document.getElementById("subpaneBypass")?.classList.add("active");
    }
  }

  // Add Dedicated Domain Route
  document.getElementById("addDedicatedRouteBtn")?.addEventListener("click", () => {
    const input = document.getElementById("newDedicatedDomainInput");
    const serverSelect = document.getElementById("newDedicatedServerSelect");
    const rawVal = input?.value.trim();
    if (!rawVal) return;
    const domain = cleanDomain(rawVal);
    if (!domain) {
      showToast("Некорректный домен");
      return;
    }
    const serverId = serverSelect?.value;
    if (!serverId) {
      showToast("Выберите сервер");
      return;
    }

    chrome.runtime.sendMessage({
      type: "SET_DOMAIN_ROUTE",
      domain: domain,
      serverId: serverId
    }, async () => {
      if (!appConfig.domainRoutes) appConfig.domainRoutes = {};
      appConfig.domainRoutes[domain] = serverId;
      if (serverId === "direct") {
        if (!(appConfig.bypassDomains || []).includes(domain)) appConfig.bypassDomains.push(domain);
        appConfig.proxyDomains = (appConfig.proxyDomains || []).filter(d => d !== domain);
      } else {
        if (!(appConfig.proxyDomains || []).includes(domain)) appConfig.proxyDomains.push(domain);
        appConfig.bypassDomains = (appConfig.bypassDomains || []).filter(d => d !== domain);
      }
      input.value = "";
      await api.storageSet({ config: appConfig });
      renderAll();
      showToast(`Сайт ${domain} привязан`);
    });
  });

  document.getElementById("clearCustomRoutesBtn")?.addEventListener("click", async () => {
    appConfig.domainRoutes = {};
    await saveConfig();
    chrome.runtime.sendMessage({ type: "APPLY_PROXY" });
    try {
      await fetch("http://127.0.0.1:10850/set_domain_routes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domainRoutes: {} })
      });
    } catch(e) {}
    renderAll();
    showToast("Пользовательские привязки сброшены");
  });

  // Add General Proxy Domain
  document.getElementById("addDomainBtn")?.addEventListener("click", async () => {
    const input = document.getElementById("newDomainInput");
    const rawVal = input?.value.trim();
    if (!rawVal) return;
    const domain = cleanDomain(rawVal);
    if (!domain) {
      showToast("Некорректный домен");
      return;
    }
    if (!(appConfig.proxyDomains || []).includes(domain)) {
      appConfig.proxyDomains.unshift(domain);
    }
    appConfig.bypassDomains = (appConfig.bypassDomains || []).filter(d => d !== domain);
    input.value = "";
    await saveConfig();
    renderAll();
    showToast(`В VPN: ${domain}`);
  });

  // Add Bypass Domain
  document.getElementById("addBypassDomainBtn")?.addEventListener("click", async () => {
    const input = document.getElementById("newBypassDomainInput");
    const rawVal = input?.value.trim();
    if (!rawVal) return;
    const domain = cleanDomain(rawVal);
    if (!domain) {
      showToast("Некорректный домен");
      return;
    }
    if (!(appConfig.bypassDomains || []).includes(domain)) {
      appConfig.bypassDomains.unshift(domain);
    }
    appConfig.proxyDomains = (appConfig.proxyDomains || []).filter(d => d !== domain);
    input.value = "";
    await saveConfig();
    renderAll();
    showToast(`В Direct: ${domain}`);
  });

  // Search Inputs
  document.getElementById("dedicatedSearchInput")?.addEventListener("input", () => renderDedicatedRoutesList());
  document.getElementById("domainSearchInput")?.addEventListener("input", () => renderDomainList());
  document.getElementById("bypassSearchInput")?.addEventListener("input", () => renderDomainList());

  // Subscription Refresh
  const subUrlInput = document.getElementById("subUrlInput");
  if (subUrlInput) {
    subUrlInput.onchange = async (e) => {
      appConfig.subscriptionUrl = e.target.value.trim();
      await saveConfig();
    };
  }

  document.getElementById("refreshSubBtn")?.addEventListener("click", () => {
    const subUrl = (subUrlInput?.value.trim()) || appConfig.subscriptionUrl;
    if (!subUrl) {
      showToast("Введите ссылку на подписку");
      return;
    }
    const btn = document.getElementById("refreshSubBtn");
    if (btn) {
      btn.disabled = true;
      btn.classList.add("loading");
    }
    chrome.runtime.sendMessage({ type: "FETCH_SUBSCRIPTION", url: subUrl }, async (res) => {
      if (btn) {
        btn.disabled = false;
        btn.classList.remove("loading");
      }
      if (res && res.success) {
        const data = await api.storageGet("config");
        appConfig = data.config || appConfig;
        renderAll();
        showToast(`Успешно! Серверов: ${res.count}`);
      } else {
        showToast("Ошибка: " + (res ? res.error : "Таймаут"));
      }
    });
  });

  document.getElementById("reconnectBtn")?.addEventListener("click", () => {
    const act = appConfig.activeServer || (appConfig.servers || []).find(s => s.id === appConfig.activeServerId);
    if (!act) {
      showToast("Нет активного сервера");
      return;
    }
    selectServer(act);
  });

  document.getElementById("serverSearchInput")?.addEventListener("input", () => renderServersList());

  document.getElementById("recCheckBtn")?.addEventListener("click", () => startCountryCheck());

  // PING ALL ACTION (diagnostics only — never switches server)
  document.getElementById("pingAllBtn")?.addEventListener("click", () => {
    const btn = document.getElementById("pingAllBtn");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "...";
    }
    chrome.runtime.sendMessage({
      type: "PING_SERVERS",
      servers: appConfig.servers || []
    }, (res) => {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Пинг";
      }
      if (res && res.success && res.results) {
        serverPings = res.results;
        renderServersList();
        showToast("Пинг обновлен");
      } else {
        showToast("Служба ядра не ответила");
      }
    });
  });

  // DIAGNOSTICS ACTION
  document.getElementById("runDiagBtn")?.addEventListener("click", () => {
    const btn = document.getElementById("runDiagBtn");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "...";
    }
    chrome.runtime.sendMessage({ type: "DIAGNOSE" }, (res) => {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Проверить";
      }
      renderDiagnostics(res && res.success ? res.data : null);
    });
  });

  document.getElementById("ytShieldToggle")?.addEventListener("change", async (e) => {
    appConfig.youtubeDirect = e.target.checked;
    await saveConfig();
  });
  document.getElementById("lanShieldToggle")?.addEventListener("change", async (e) => {
    appConfig.localBypass = e.target.checked;
    await saveConfig();
  });
  document.getElementById("httpFallbackToggle")?.addEventListener("change", async (e) => {
    appConfig.httpFallback = e.target.checked;
    await saveConfig();
  });
}

async function init() {
  const data = await api.storageGet("config");
  appConfig = data.config ? { ...DEFAULT_CONFIG, ...data.config } : JSON.parse(JSON.stringify(DEFAULT_CONFIG));

  if (!appConfig.servers || appConfig.servers.length === 0) {
    appConfig.servers = DEFAULT_CONFIG.servers;
  }
  if (!appConfig.activeServer) {
    appConfig.activeServer = appConfig.servers[0];
    appConfig.activeServerId = appConfig.servers[0]?.id;
  }
  if (!appConfig.domainRoutes) {
    appConfig.domainRoutes = { ...(DEFAULT_CONFIG.domainRoutes || {}) };
  }

  try {
    const tabs = await api.tabsQuery({ active: true, currentWindow: true });
    if (tabs && tabs[0] && tabs[0].url) {
      currentTabDomain = cleanDomain(tabs[0].url);
    }
  } catch(e) {}

  setupEventListeners();
  await loadUiState();
  setupExpand();
  renderAll();
  if (uiState.tab && uiState.tab !== "servers") activateTab(uiState.tab, false);
  ["serversListContainer", "recListContainer", "dedicatedListContainer"].forEach(id => {
    document.getElementById(id)?.addEventListener("scroll", () => {
      if (id === "serversListContainer") uiState.scroll.servers = document.getElementById(id).scrollTop;
      else if (id === "recListContainer") uiState.scroll.recommended = document.getElementById(id).scrollTop;
      else uiState.scroll.dedicated = document.getElementById(id).scrollTop;
      clearTimeout(window.__scrollTimer);
      window.__scrollTimer = setTimeout(saveUiState, 300);
    });
  });

  const checkCore = () => {
    chrome.runtime.sendMessage({ type: "CHECK_CORE" }, (res) => {
      if (chrome.runtime.lastError || !res) return;
      if (res.reconnecting) {
        updateCoreStatus("off");
      } else if (!res.xrayRunning) {
        updateCoreStatus("wait");
      } else {
        updateCoreStatus("ok");
      }
      // No auto-sync: the user's chosen server is authoritative and never overwritten.
    });
  };
  checkCore();
  setInterval(checkCore, 30000);

  await loadCountryCheckCache();
  renderRecommendedTab();
  refreshActiveProbe();
  setInterval(refreshActiveProbe, 60000);

  const visibleToPing = (appConfig.servers || []).filter(s => !isUnsupportedProto(s)).slice(0, 30);
  chrome.runtime.sendMessage({ type: "PING_SERVERS", servers: visibleToPing }, (res) => {
    if (res && res.success && res.results) {
      Object.assign(serverPings, res.results);
      renderServersList();
      const pingEl = document.getElementById("activeServerPing");
      const activePing = serverPings[appConfig.activeServerId];
      if (pingEl && activePing) pingEl.textContent = `${activePing} ms`;
    }
  });
}

document.addEventListener("DOMContentLoaded", init);
