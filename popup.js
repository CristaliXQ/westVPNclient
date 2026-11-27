let appConfig = null;
let currentTabDomain = "";
let currentDomainSubTab = "dedicated";
let serverPings = {};
let serverMetaMap = {};
let countryCheckMap = {};
let liveExitCountry = null;
let liveUsExitCountry = null;
let liveGeminiOk = null;
let liveSpeedMbps = null;

const UI_STATE_KEY = "uiState";
let uiState = { tab: "servers", subTab: "dedicated", scroll: {} };

if (typeof chrome === "undefined" && typeof browser !== "undefined") {
  window.chrome = browser;
}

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

function escHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function saveUiState() {
  try {
    uiState.scroll.servers = document.getElementById("serversListContainer")?.scrollTop || 0;
    uiState.scroll.dedicated = document.getElementById("dedicatedListContainer")?.scrollTop || 0;
    api.storageSet({ [UI_STATE_KEY]: uiState });
  } catch (e) {}
}

async function loadUiState() {
  try {
    const d = await api.storageGet(UI_STATE_KEY);
    if (d[UI_STATE_KEY]) uiState = Object.assign(uiState, d[UI_STATE_KEY]);
    if (!["servers", "routing", "settings"].includes(uiState.tab)) uiState.tab = "servers";
  } catch (e) {}
}

function activateTab(tabName, persist = true) {
  if (!["servers", "routing", "settings"].includes(tabName)) tabName = "servers";
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t.dataset.tab === tabName));
  document.querySelectorAll(".pane").forEach(p => p.classList.toggle("active", p.id === "tab-" + tabName));
  uiState.tab = tabName;
  if (persist) saveUiState();
  const sc = uiState.scroll[tabName];
  if (sc) {
    requestAnimationFrame(() => {
      const el = document.getElementById(tabName === "servers" ? "serversListContainer" :
        tabName === "routing" ? "dedicatedListContainer" : "");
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
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => {
    toast.classList.remove("show");
  }, 2500);
}

function updateCoreStatus(state, detail) {
  const dot = document.getElementById("coreStatusDot");
  const txt = document.getElementById("coreStatusText");
  if (dot) {
    dot.className = "core-dot" + (state === "ok" ? " ok" : state === "wait" ? " wait" : " off");
  }
  if (txt) {
    if (detail) {
      txt.textContent = detail;
    } else if (!appConfig?.enabled) {
      txt.textContent = "VPN выключен";
    } else if (state === "wait") {
      txt.textContent = "Подключение...";
    } else if (state === "off") {
      txt.textContent = "Служба не запущена";
    } else {
      txt.textContent = "Работает";
    }
  }
}

async function saveConfig() {
  await api.storageSet({ config: appConfig });
  chrome.runtime.sendMessage({ type: "APPLY_PROXY" }, () => {
    if (chrome.runtime.lastError) {}
  });
}

const ISO_BY_FLAG = {
  "🇺🇸": "US", "🇬🇧": "GB", "🇸🇪": "SE", "🇩🇪": "DE", "🇳🇱": "NL", "🇫🇮": "FI",
  "🇵🇱": "PL", "🇱🇻": "LV", "🇪🇪": "EE", "🇱🇹": "LT", "🇫🇷": "FR", "🇮🇹": "IT",
  "🇨🇿": "CZ", "🇦🇹": "AT", "🇪🇸": "ES", "🇹🇷": "TR", "🇯🇵": "JP", "🇸🇬": "SG",
  "🇨🇦": "CA", "🇷🇺": "RU", "🇲🇩": "MD", "🇷🇴": "RO", "🇰🇿": "KZ", "🇦🇺": "AU",
  "🇭🇰": "HK", "🇨🇭": "CH", "🇧🇪": "BE", "🇩🇰": "DK", "🇳🇴": "NO", "🇮🇱": "IL",
  "🇦🇪": "AE", "🇺🇦": "UA", "🇭🇺": "HU", "🇧🇬": "BG", "🇧🇷": "BR", "🇮🇳": "IN",
  "🇫🇲": "FM", "🇵🇪": "PE", "🇹🇭": "TH", "🇮🇪": "IE", "🇵🇹": "PT", "🇬🇷": "GR",
  "🇷🇸": "RS", "🇸🇰": "SK", "🇸🇮": "SI", "🇭🇷": "HR", "🇨🇾": "CY", "🇱🇺": "LU",
  "🇮🇸": "IS", "🇰🇷": "KR", "🇹🇼": "TW", "🇻🇳": "VN", "🇮🇩": "ID", "🇲🇾": "MY",
  "🇲🇽": "MX", "🇦🇷": "AR", "🇨🇱": "CL", "🇿🇦": "ZA"
};

const COUNTRY_NAMES = {
  US: "США", GB: "Великобритания", SE: "Швеция", DE: "Германия",
  NL: "Нидерланды", FI: "Финляндия", PL: "Польша", LV: "Латвия", EE: "Эстония",
  LT: "Литва", FR: "Франция", IT: "Италия", CZ: "Чехия", AT: "Австрия",
  ES: "Испания", TR: "Турция", JP: "Япония", SG: "Сингапур", CA: "Канада",
  RU: "Россия", MD: "Молдова", RO: "Румыния", KZ: "Казахстан", AU: "Австралия",
  HK: "Гонконг", CH: "Швейцария", BE: "Бельгия", DK: "Дания", NO: "Норвегия",
  IL: "Израиль", AE: "ОАЭ", UA: "Украина", HU: "Венгрия", BG: "Болгария",
  BR: "Бразилия", IN: "Индия", FM: "Микронезия", PE: "Перу", TH: "Таиланд",
  IE: "Ирландия", PT: "Португалия", GR: "Греция", RS: "Сербия", SK: "Словакия",
  SI: "Словения", HR: "Хорватия", CY: "Кипр", LU: "Люксембург", IS: "Исландия",
  KR: "Южная Корея", TW: "Тайвань", VN: "Вьетнам", ID: "Индонезия", MY: "Малайзия",
  MX: "Мексика", AR: "Аргентина", CL: "Чили", ZA: "ЮАР"
};

const COUNTRY_WORDS = {
  "united kingdom": "GB", "united states": "US", "usa": "US", "england": "GB",
  "london": "GB", "germany": "DE", "deutschland": "DE", "frankfurt": "DE",
  "berlin": "DE", "netherlands": "NL", "amsterdam": "NL", "holland": "NL",
  "finland": "FI", "helsinki": "FI", "sweden": "SE", "stockholm": "SE",
  "poland": "PL", "warsaw": "PL", "latvia": "LV", "riga": "LV",
  "estonia": "EE", "tallinn": "EE", "lithuania": "LT", "vilnius": "LT",
  "bulgaria": "BG", "sofia": "BG", "france": "FR", "paris": "FR",
  "italy": "IT", "milan": "IT", "rome": "IT", "czech": "CZ", "praha": "CZ",
  "prague": "CZ", "austria": "AT", "vienna": "AT", "spain": "ES", "madrid": "ES",
  "turkey": "TR", "istanbul": "TR", "japan": "JP", "tokyo": "JP",
  "singapore": "SG", "canada": "CA", "toronto": "CA", "russia": "RU",
  "moscow": "RU", "moldova": "MD", "romania": "RO", "bucharest": "RO",
  "kazakhstan": "KZ", "almaty": "KZ", "hong kong": "HK",
  "switzerland": "CH", "zurich": "CH", "belgium": "BE", "brussels": "BE",
  "denmark": "DK", "copenhagen": "DK", "norway": "NO", "oslo": "NO",
  "israel": "IL", "dubai": "AE", "uae": "AE", "ukraine": "UA",
  "budapest": "HU", "hungary": "HU", "australia": "AU", "brazil": "BR", "india": "IN",
  "micronesia": "FM", "peru": "PE", "thailand": "TH", "bangkok": "TH",
  "ireland": "IE", "portugal": "PT", "greece": "GR", "serbia": "RS",
  "slovakia": "SK", "slovenia": "SI", "croatia": "HR", "cyprus": "CY",
  "luxembourg": "LU", "iceland": "IS", "korea": "KR", "taiwan": "TW",
  "vietnam": "VN", "indonesia": "ID", "malaysia": "MY", "mexico": "MX",
  "argentina": "AR", "chile": "CL", "south africa": "ZA"
};

const PRIORITY_COUNTRIES = ["EE", "DE", "NL", "FI", "SE", "PL", "GB", "US", "BG", "CH", "FR", "TR", "LV", "LT", "ES", "AT", "CZ", "RO", "KZ", "AE"];

const FLAG_SVGS = {
  DE: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="5.4" fill="#18181b"/><rect y="5.3" width="24" height="5.4" fill="#dd2c2c"/><rect y="10.6" width="24" height="5.4" fill="#facc15"/></svg>',
  NL: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="5.4" fill="#ae1c28"/><rect y="5.3" width="24" height="5.4" fill="#f8fafc"/><rect y="10.6" width="24" height="5.4" fill="#21468b"/></svg>',
  FI: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#f8fafc"/><rect x="6" width="4" height="16" fill="#003580"/><rect y="6" width="24" height="4" fill="#003580"/></svg>',
  US: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#b22234"/><path d="M0 2.4h24M0 5.3h24M0 8.2h24M0 11.1h24M0 14h24" stroke="#f8fafc" stroke-width="1.3"/><rect width="11" height="8.6" fill="#3c3b6e"/><circle cx="3" cy="2.5" r=".7" fill="#fff"/><circle cx="6" cy="2.5" r=".7" fill="#fff"/><circle cx="9" cy="2.5" r=".7" fill="#fff"/><circle cx="4.5" cy="4.4" r=".7" fill="#fff"/><circle cx="7.5" cy="4.4" r=".7" fill="#fff"/><circle cx="3" cy="6.3" r=".7" fill="#fff"/><circle cx="6" cy="6.3" r=".7" fill="#fff"/><circle cx="9" cy="6.3" r=".7" fill="#fff"/></svg>',
  GB: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#012169"/><path d="M0 0L24 16M24 0L0 16" stroke="#fff" stroke-width="2.6"/><path d="M0 0L24 16M24 0L0 16" stroke="#c8102e" stroke-width="1.2"/><path d="M12 0v16M0 8h24" stroke="#fff" stroke-width="4.2"/><path d="M12 0v16M0 8h24" stroke="#c8102e" stroke-width="2.4"/></svg>',
  BG: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="5.4" fill="#f8fafc"/><rect y="5.3" width="24" height="5.4" fill="#00966e"/><rect y="10.6" width="24" height="5.4" fill="#d62612"/></svg>',
  SE: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#006aa7"/><rect x="6.5" width="3.2" height="16" fill="#fecc00"/><rect y="6.4" width="24" height="3.2" fill="#fecc00"/></svg>',
  PL: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="8" fill="#f8fafc"/><rect y="8" width="24" height="8" fill="#dc143c"/></svg>',
  FR: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="8" height="16" fill="#0055a4"/><rect x="8" width="8" height="16" fill="#f8fafc"/><rect x="16" width="8" height="16" fill="#ef4135"/></svg>',
  IT: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="8" height="16" fill="#009246"/><rect x="8" width="8" height="16" fill="#f8fafc"/><rect x="16" width="8" height="16" fill="#ce2b37"/></svg>',
  CH: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#d52b1e"/><rect x="10.2" y="3.2" width="3.6" height="9.6" fill="#fff"/><rect x="7.2" y="6.2" width="9.6" height="3.6" fill="#fff"/></svg>',
  AT: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="5.4" fill="#ed2939"/><rect y="5.3" width="24" height="5.4" fill="#f8fafc"/><rect y="10.6" width="24" height="5.4" fill="#ed2939"/></svg>',
  CZ: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="8" fill="#f8fafc"/><rect y="8" width="24" height="8" fill="#d7141a"/><polygon points="0,0 11.5,8 0,16" fill="#11457e"/></svg>',
  EE: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="5.4" fill="#0072ce"/><rect y="5.3" width="24" height="5.4" fill="#18181b"/><rect y="10.6" width="24" height="5.4" fill="#f8fafc"/></svg>',
  LV: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="6.2" fill="#9e3039"/><rect y="6.2" width="24" height="3.6" fill="#f8fafc"/><rect y="9.8" width="24" height="6.2" fill="#9e3039"/></svg>',
  LT: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="5.4" fill="#fdb913"/><rect y="5.3" width="24" height="5.4" fill="#006a44"/><rect y="10.6" width="24" height="5.4" fill="#c1272d"/></svg>',
  ES: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="4" fill="#aa151b"/><rect y="4" width="24" height="8" fill="#f1bf00"/><rect y="12" width="24" height="4" fill="#aa151b"/></svg>',
  TR: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#e30a17"/><circle cx="9.2" cy="8" r="3.6" fill="#fff"/><circle cx="10.4" cy="8" r="2.9" fill="#e30a17"/><polygon points="13.5,8 15.8,7.2 14.4,9.1 14.4,6.9 15.8,8.8" fill="#fff"/></svg>',
  CA: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="6" height="16" fill="#ff0000"/><rect x="6" width="12" height="16" fill="#fff"/><rect x="18" width="6" height="16" fill="#ff0000"/><polygon points="12,3.5 13.4,7 16,6.5 14.2,9 15.5,10.5 12.6,10.2 12.6,13 11.4,13 11.4,10.2 8.5,10.5 9.8,9 8,6.5 10.6,7" fill="#ff0000"/></svg>',
  JP: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#f8fafc"/><circle cx="12" cy="8" r="4.3" fill="#bc002d"/></svg>',
  SG: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="8" fill="#ef3340"/><rect y="8" width="24" height="8" fill="#f8fafc"/><circle cx="5.8" cy="4" r="2.2" fill="#fff"/><circle cx="6.7" cy="4" r="1.9" fill="#ef3340"/></svg>',
  HK: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#de2910"/><circle cx="12" cy="8" r="3.2" fill="none" stroke="#fff" stroke-width="1.3" stroke-dasharray="2.5 1.5"/></svg>',
  AE: '<svg class="flag-svg" viewBox="0 0 24 16"><rect x="6" width="18" height="5.4" fill="#00732f"/><rect x="6" y="5.3" width="18" height="5.4" fill="#f8fafc"/><rect x="6" y="10.6" width="18" height="5.4" fill="#18181b"/><rect width="6.5" height="16" fill="#ff0000"/></svg>',
  KZ: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#00afca"/><circle cx="12" cy="8" r="3" fill="#fec50c"/></svg>',
  MD: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="8" height="16" fill="#0046ae"/><rect x="8" width="8" height="16" fill="#ffd200"/><rect x="16" width="8" height="16" fill="#cc092f"/><rect x="10.5" y="6.2" width="3" height="3.6" fill="#7c4a18"/></svg>',
  RO: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="8" height="16" fill="#002b7f"/><rect x="8" width="8" height="16" fill="#fcd116"/><rect x="16" width="8" height="16" fill="#ce1126"/></svg>',
  UA: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="8" fill="#0057b7"/><rect y="8" width="24" height="8" fill="#ffd700"/></svg>',
  RU: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="5.4" fill="#f8fafc"/><rect y="5.3" width="24" height="5.4" fill="#0039a6"/><rect y="10.6" width="24" height="5.4" fill="#d52b1e"/></svg>',
  AU: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#00008b"/><rect width="10.5" height="7" fill="#012169"/><path d="M5.25 0v7M0 3.5h10.5" stroke="#fff" stroke-width="1.8"/><path d="M5.25 0v7M0 3.5h10.5" stroke="#c8102e" stroke-width="1"/><circle cx="18" cy="4.5" r=".9" fill="#fff"/><circle cx="15" cy="9" r=".9" fill="#fff"/><circle cx="20" cy="9" r=".9" fill="#fff"/><circle cx="17.5" cy="12.5" r=".9" fill="#fff"/></svg>',
  BR: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#009b3a"/><polygon points="12,2 21,8 12,14 3,8" fill="#fedf00"/><circle cx="12" cy="8" r="3" fill="#002776"/></svg>',
  IN: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="5.4" fill="#ff9933"/><rect y="5.3" width="24" height="5.4" fill="#f8fafc"/><rect y="10.6" width="24" height="5.4" fill="#138808"/><circle cx="12" cy="8" r="1.8" fill="none" stroke="#000080" stroke-width="1"/></svg>',
  IL: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#f8fafc"/><rect y="1.5" width="24" height="2" fill="#0038b8"/><rect y="12.5" width="24" height="2" fill="#0038b8"/><polygon points="12,5 14.8,9.8 9.2,9.8" fill="none" stroke="#0038b8" stroke-width="1"/><polygon points="12,11 14.8,6.2 9.2,6.2" fill="none" stroke="#0038b8" stroke-width="1"/></svg>',
  NO: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#ba0c2f"/><rect x="6" width="4" height="16" fill="#fff"/><rect y="6" width="24" height="4" fill="#fff"/><rect x="7" width="2" height="16" fill="#00205b"/><rect y="7" width="24" height="2" fill="#00205b"/></svg>',
  DK: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#c60c30"/><rect x="6.5" width="2.8" height="16" fill="#fff"/><rect y="6.6" width="24" height="2.8" fill="#fff"/></svg>',
  BE: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="8" height="16" fill="#18181b"/><rect x="8" width="8" height="16" fill="#fae042"/><rect x="16" width="8" height="16" fill="#ed2939"/></svg>',
  HU: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="5.4" fill="#cd2a3e"/><rect y="5.3" width="24" height="5.4" fill="#f8fafc"/><rect y="10.6" width="24" height="5.4" fill="#436f4d"/></svg>',
  TH: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#a51931"/><rect y="2.8" width="24" height="10.4" fill="#f8fafc"/><rect y="5.4" width="24" height="5.2" fill="#2d2a4a"/></svg>',
  PE: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="8" height="16" fill="#d91023"/><rect x="8" width="8" height="16" fill="#f8fafc"/><rect x="16" width="8" height="16" fill="#d91023"/></svg>',
  FM: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#75b2dd"/><circle cx="12" cy="4" r="1" fill="#fff"/><circle cx="12" cy="12" r="1" fill="#fff"/><circle cx="8" cy="8" r="1" fill="#fff"/><circle cx="16" cy="8" r="1" fill="#fff"/></svg>',
  IE: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="8" height="16" fill="#169b62"/><rect x="8" width="8" height="16" fill="#f8fafc"/><rect x="16" width="8" height="16" fill="#ff883e"/></svg>',
  PT: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="9.5" height="16" fill="#006600"/><rect x="9.5" width="14.5" height="16" fill="#ff0000"/><circle cx="9.5" cy="8" r="2.8" fill="#ffff00"/></svg>',
  GR: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#0d5eaf"/><path d="M0 3.2h24M0 7h24M0 10.8h24M0 14.5h24" stroke="#fff" stroke-width="1.6"/><rect width="10" height="8.5" fill="#0d5eaf"/><path d="M5 0v8.5M0 4.25h10" stroke="#fff" stroke-width="1.8"/></svg>',
  KR: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#f8fafc"/><circle cx="12" cy="8" r="3.6" fill="#cd2e3a"/><path d="M8.4 8a3.6 3.6 0 0 0 7.2 0z" fill="#0047a0"/></svg>',
  TW: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#fe0000"/><rect width="11" height="8.5" fill="#000095"/><circle cx="5.5" cy="4.25" r="2.2" fill="#fff"/></svg>',
  AL: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#e41e20"/><polygon points="12,3.5 14,6.5 16.5,5.5 14.5,8.5 16,12 12,10.2 8,12 9.5,8.5 7.5,5.5 10,6.5" fill="#18181b"/></svg>',
  CY: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#f8fafc"/><path d="M7.5 8.5c2.2-2.2 6.8-2.6 9-1.2-1.8 1.6-4.5 2.4-9 1.2z" fill="#d57800"/><path d="M9 12.2l3-1.2 3 1.2" stroke="#4e5b31" stroke-width="1.2" fill="none"/></svg>',
  RS: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="5.4" fill="#c6363c"/><rect y="5.3" width="24" height="5.4" fill="#0c4076"/><rect y="10.6" width="24" height="5.4" fill="#f8fafc"/></svg>',
  SK: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="5.4" fill="#f8fafc"/><rect y="5.3" width="24" height="5.4" fill="#0b4ea2"/><rect y="10.6" width="24" height="5.4" fill="#ee1c25"/><rect x="6" y="4.5" width="4" height="6" rx="1" fill="#ee1c25" stroke="#fff" stroke-width=".7"/></svg>',
  SI: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="5.4" fill="#f8fafc"/><rect y="5.3" width="24" height="5.4" fill="#005da4"/><rect y="10.6" width="24" height="5.4" fill="#ed1c24"/></svg>',
  HR: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="5.4" fill="#ff0000"/><rect y="5.3" width="24" height="5.4" fill="#f8fafc"/><rect y="10.6" width="24" height="5.4" fill="#171796"/></svg>',
  LU: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="5.4" fill="#ed2939"/><rect y="5.3" width="24" height="5.4" fill="#f8fafc"/><rect y="10.6" width="24" height="5.4" fill="#00a1de"/></svg>',
  IS: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#02529c"/><rect x="6" width="4" height="16" fill="#fff"/><rect y="6" width="24" height="4" fill="#fff"/><rect x="7" width="2" height="16" fill="#dc1e35"/><rect y="7" width="24" height="2" fill="#dc1e35"/></svg>',
  VN: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#da251d"/><polygon points="12,3.8 13.1,7.1 16.5,7.1 13.8,9.1 14.8,12.4 12,10.4 9.2,12.4 10.2,9.1 7.5,7.1 10.9,7.1" fill="#ffff00"/></svg>',
  ID: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="8" fill="#ce1126"/><rect y="8" width="24" height="8" fill="#f8fafc"/></svg>',
  MY: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#cc0001"/><path d="M0 2.6h24M0 6h24M0 9.4h24M0 12.8h24" stroke="#f8fafc" stroke-width="1.3"/><rect width="12" height="8.5" fill="#010066"/><circle cx="6" cy="4.25" r="2.2" fill="#ffcc00"/></svg>',
  MX: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="8" height="16" fill="#006847"/><rect x="8" width="8" height="16" fill="#f8fafc"/><rect x="16" width="8" height="16" fill="#ce1126"/></svg>',
  AR: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="5.4" fill="#74acdf"/><rect y="5.3" width="24" height="5.4" fill="#f8fafc"/><rect y="10.6" width="24" height="5.4" fill="#74acdf"/><circle cx="12" cy="8" r="1.5" fill="#f6b40e"/></svg>',
  CL: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="8" fill="#f8fafc"/><rect y="8" width="24" height="8" fill="#d52b1e"/><rect width="9" height="8" fill="#0039a6"/><circle cx="4.5" cy="4" r="1.4" fill="#fff"/></svg>',
  ZA: '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="8" fill="#de3831"/><rect y="8" width="24" height="8" fill="#002395"/><polygon points="0,0 11,8 0,16" fill="#007a4d"/></svg>'
};

const AUTO_FLAG_SVG = '<svg class="flag-svg" viewBox="0 0 24 16"><rect width="24" height="16" rx="2" fill="#1b1830"/><polygon points="13.5,2.5 8,9 11.8,9 10.5,13.5 16,7 12.2,7" fill="#a99df8"/></svg>';

function renderFlagHtml(code) {
  if (code === "AUTO") return AUTO_FLAG_SVG;
  if (code && FLAG_SVGS[code]) return FLAG_SVGS[code];
  const label = code && code !== "--" ? escHtml(code) : "??";
  return `<span class="flag-iso-fallback">${label}</span>`;
}

function countryOf(server) {
  if (!server) return { code: "--", name: "Неизвестно" };
  const flag = (server.flag && server.flag !== "🌐") ? server.flag : extractFlag(server.name, server.host);
  const code = ISO_BY_FLAG[flag];
  if (code) return { code, name: COUNTRY_NAMES[code] || code };
  const n = ((server.name || "") + " " + (server.host || "")).toLowerCase();
  for (const key in COUNTRY_WORDS) {
    if (n.includes(key)) {
      const c = COUNTRY_WORDS[key];
      return { code: c, name: COUNTRY_NAMES[c] || c };
    }
  }
  return { code: "--", name: "Другое" };
}

const ICONS = {
  target: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="22" x2="18" y1="12" y2="12"/><line x1="6" x2="2" y1="12" y2="12"/><line x1="12" x2="12" y1="6" y2="2"/><line x1="12" x2="12" y1="22" y2="18"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>'
};

function isGeminiSystemDomain(domain) {
  return typeof GEMINI_DOMAINS !== "undefined" && Array.isArray(GEMINI_DOMAINS) && GEMINI_DOMAINS.includes(domain);
}

function updateBadgeAndUI() {
  const masterToggle = document.getElementById("masterToggle");
  const activeHeader = document.getElementById("activeServerHeader");
  const activeFlag = document.getElementById("activeServerFlag");
  const activePing = document.getElementById("activeServerPing");
  const countryNameEl = document.getElementById("activeCountryName");

  if (masterToggle) masterToggle.checked = appConfig.enabled && appConfig.mode !== "direct";

  const activeMode = appConfig.mode === "smart" ? "smart" : "all";
  document.querySelectorAll(".mode-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.mode === activeMode);
  });

  const serversBadge = document.getElementById("serversCountBadge");
  if (serversBadge) serversBadge.textContent = (appConfig.servers || []).length;

  const activeSrv = (appConfig.servers || []).find(s => s.id === appConfig.activeServerId) || appConfig.activeServer || (appConfig.servers || [])[0];
  if (activeHeader && activeSrv) {
    const sName = cleanServerName(activeSrv.name);
    activeHeader.textContent = sName || "Подключён";
    const country = countryOf(activeSrv);
    const shownCode = liveExitCountry || country.code;
    const shownName = (liveExitCountry && COUNTRY_NAMES[liveExitCountry]) ? COUNTRY_NAMES[liveExitCountry] : country.name;
    if (activeFlag) activeFlag.innerHTML = renderFlagHtml(shownCode);
    if (countryNameEl) countryNameEl.textContent = shownName;
    const pingVal = serverPings[activeSrv.id];
    const meta = serverMetaMap[activeSrv.id] || {};
    const spdVal = liveSpeedMbps || meta.speedMbps;
    if (activePing) {
      if (spdVal) activePing.textContent = `${spdVal} Mbps`;
      else activePing.textContent = pingVal ? `${pingVal} ms` : "";
    }
  } else if (activeHeader) {
    activeHeader.textContent = "Нет подписки";
    if (activeFlag) activeFlag.innerHTML = renderFlagHtml("--");
    if (countryNameEl) countryNameEl.textContent = "Добавьте узлы";
    if (activePing) activePing.textContent = "";
  }
}

function updateCurrentSiteBar() {
  const domainEl = document.getElementById("currentDomain");
  const statusEl = document.getElementById("currentSiteStatus");
  const btnEl = document.getElementById("currentSiteBtn");
  if (!domainEl || !statusEl || !btnEl) return;

  if (!currentTabDomain) {
    domainEl.textContent = "Служебная вкладка";
    statusEl.textContent = "Напрямую";
    statusEl.className = "site-status direct";
    btnEl.style.display = "none";
    return;
  }

  domainEl.textContent = currentTabDomain;
  if (!appConfig.enabled || appConfig.mode === "direct") {
    statusEl.textContent = "VPN выключен";
    statusEl.className = "site-status direct";
    btnEl.style.display = "none";
    return;
  }

  btnEl.style.display = "inline-flex";

  if (isLanDomain(currentTabDomain)) {
    statusEl.textContent = "LAN · Напрямую";
    statusEl.className = "site-status direct";
    btnEl.style.display = "none";
    return;
  }

  const assignedServerId = (appConfig.domainRoutes || {})[currentTabDomain];
  if (assignedServerId) {
    if (assignedServerId === "direct") {
      statusEl.textContent = "Напрямую";
      statusEl.className = "site-status direct";
      btnEl.textContent = "В VPN";
    } else if (assignedServerId === "auto-us") {
      statusEl.textContent = liveUsExitCountry ? `AI · ${liveUsExitCountry}` : "AI · Авто";
      statusEl.className = "site-status gemini-us";
      btnEl.textContent = "В Direct";
    } else {
      const srvObj = (appConfig.servers || []).find(s => s.id === assignedServerId);
      statusEl.textContent = srvObj ? `VPN · ${countryOf(srvObj).code}` : "VPN · Свой";
      statusEl.className = "site-status proxy";
      btnEl.textContent = "В Direct";
    }
    return;
  }

  const isYt = ["youtube.com", "youtu.be", "googlevideo.com", "ytimg.com", "ggpht.com", "gvt1.com", "gvt2.com", "youtube-nocookie.com", "yt.be", "youtubekids.com", "wide-youtube.l.google.com", "youtube-ui.l.google.com", "youtubei.googleapis.com", "youtube.googleapis.com", "jnn-pa.googleapis.com"].some(
    d => currentTabDomain === d || currentTabDomain.endsWith("." + d)
  );
  if (isYt) {
    statusEl.textContent = "В VPN";
    statusEl.className = "site-status proxy";
    btnEl.style.display = "none";
    return;
  }

  const inProxy = (appConfig.proxyDomains || []).some(
    d => currentTabDomain === d || currentTabDomain.endsWith("." + d)
  );
  const inBypass = (appConfig.bypassDomains || []).some(
    d => currentTabDomain === d || currentTabDomain.endsWith("." + d)
  );
  const isRuZone = /\.(ru|su|xn--p1ai)$/.test(currentTabDomain);

  if (inBypass) {
    statusEl.textContent = "Напрямую";
    statusEl.className = "site-status direct";
    btnEl.textContent = "В VPN";
  } else if (inProxy) {
    statusEl.textContent = "В VPN";
    statusEl.className = "site-status proxy";
    btnEl.textContent = "В Direct";
  } else if (appConfig.mode === "all") {
    if (isRuZone) {
      statusEl.textContent = "РФ · Напрямую";
      statusEl.className = "site-status direct";
      btnEl.textContent = "В VPN";
    } else {
      statusEl.textContent = "В VPN";
      statusEl.className = "site-status proxy";
      btnEl.textContent = "В Direct";
    }
  } else {
    statusEl.textContent = "Напрямую";
    statusEl.className = "site-status direct";
    btnEl.textContent = "В VPN";
  }
}

function isLanDomain(d) {
  if (!d) return true;
  return d === "localhost" || d === "127.0.0.1" || d.endsWith(".local") || d.endsWith(".lan") || d.startsWith("192.168.") || d.startsWith("10.");
}

function buildServerOptionsHtml(selectedId, includeDefault = true, includeDirect = true) {
  const servers = appConfig.servers || [];
  let html = "";

  if (includeDefault) {
    html += `<option value="default" ${selectedId === "default" ? "selected" : ""}>Основной VPN</option>`;
  }
  if (includeDirect) {
    html += `<option value="direct" ${selectedId === "direct" ? "selected" : ""}>Напрямую (без VPN)</option>`;
  }
  html += `<option value="auto-us" ${selectedId === "auto-us" ? "selected" : ""}>Авто AI (Gemini)</option>`;

  const byCountry = new Map();
  servers.forEach(s => {
    const co = countryOf(s);
    if (!byCountry.has(co.code)) byCountry.set(co.code, { code: co.code, name: co.name, items: [] });
    byCountry.get(co.code).items.push(s);
  });
  const groups = Array.from(byCountry.values()).sort((a, b) => a.name.localeCompare(b.name, "ru"));
  groups.forEach(g => {
    g.items.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    html += `<optgroup label="${escHtml(g.name)} (${g.items.length})">`;
    g.items.forEach(s => {
      html += `<option value="${escHtml(s.id)}" ${selectedId === s.id ? "selected" : ""}>${escHtml(cleanServerName(s.name))}</option>`;
    });
    html += `</optgroup>`;
  });

  return html;
}

function updateGeminiCard() {
  const geminiToggle = document.getElementById("geminiToggle");
  const geminiSelect = document.getElementById("geminiServerSelect");
  const geminiDesc = document.getElementById("geminiTunnelDesc");

  if (geminiToggle) geminiToggle.checked = appConfig.geminiUsRouting !== false;

  if (geminiDesc) {
    if (appConfig.geminiUsRouting === false) {
      geminiDesc.textContent = "Выключен (используется основной сервер)";
    } else if (liveUsExitCountry) {
      const cName = COUNTRY_NAMES[liveUsExitCountry] || liveUsExitCountry;
      geminiDesc.textContent = liveGeminiOk === false
        ? `Туннель ${cName} (${liveUsExitCountry}) · поиск замены`
        : `Работает через ${cName} (${liveUsExitCountry})`;
    } else {
      geminiDesc.textContent = "Автоподбор рабочего узла для Gemini и Google AI";
    }
  }

  if (geminiSelect) {
    const servers = appConfig.servers || [];
    geminiSelect.innerHTML = "";
    const autoOpt = document.createElement("option");
    autoOpt.value = "auto-us";
    autoOpt.textContent = "Авто (лучший рабочий AI-узел)";
    geminiSelect.appendChild(autoOpt);

    const preferred = servers.filter(s => {
      const c = countryOf(s).code;
      const n = (s.name || "").toLowerCase();
      return c === "US" || n.includes("(ai)") || ["DE", "NL", "FI", "GB", "SE", "BG"].includes(c);
    });
    preferred.forEach(s => {
      const opt = document.createElement("option");
      opt.value = s.id;
      const co = countryOf(s);
      opt.textContent = `${co.name} · ${cleanServerName(s.name)}`;
      geminiSelect.appendChild(opt);
    });

    geminiSelect.value = appConfig.geminiServerId && Array.from(geminiSelect.options).some(o => o.value === appConfig.geminiServerId)
      ? appConfig.geminiServerId
      : "auto-us";
  }
}

async function selectServer(server) {
  if (!server) return;
  if (server.id === "auto") {
    showToast("Подбор быстрого узла...");
    chrome.runtime.sendMessage({ type: "AUTO_MAIN" }, async (res) => {
      const stored = await api.storageGet("config");
      if (stored && stored.config) appConfig = stored.config;
      liveExitCountry = res && res.exitCountry ? res.exitCountry : null;
      if (res && typeof res.speedMbps === "number") liveSpeedMbps = res.speedMbps;
      renderAll();
      if (res && res.success) {
        const spd = res.speedMbps ? ` · ${res.speedMbps} Mbps` : "";
        showToast("Подключено: " + cleanServerName(res.server.name) + spd);
        setTimeout(refreshActiveProbe, 1200);
      } else {
        showToast(res && res.error ? res.error : "Рабочий узел не найден");
      }
    });
    return;
  }
  const cleanName = cleanServerName(server.name);
  showToast(`Подключение: ${cleanName}...`);

  chrome.runtime.sendMessage({ type: "SELECT_SERVER", server: server }, async (res) => {
    const stored = await api.storageGet("config");
    if (stored && stored.config) appConfig = stored.config;
    if (res && res.exitCountry) liveExitCountry = res.exitCountry;
    renderAll();

    if (res && res.success) {
      if (res.countryMismatch) {
        showToast(`${cleanName}: выход ${res.exitCountry || "?"}, ожидался ${res.lockedCountry || "?"}`);
      } else if (res.coreUpdated) {
        const cLabel = (res.exitCountry && COUNTRY_NAMES[res.exitCountry]) ? COUNTRY_NAMES[res.exitCountry] : (res.exitCountry || "");
        showToast(`Активен: ${cleanName}${cLabel ? " · " + cLabel : ""}`);
      } else if (res.message && res.message !== "OK") {
        showToast(res.message);
      }
      setTimeout(refreshActiveProbe, 2000);
    } else {
      const msg = res ? (res.message || res.error) : "Таймаут";
      showToast(msg && msg.length > 60 ? msg.slice(0, 60) + "…" : (msg || "Не удалось переключить"));
      setTimeout(refreshActiveProbe, 1500);
    }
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

  if (!appConfig.enabled || appConfig.mode === "direct") {
    txt.textContent = "Прямое подключение (VPN выключен)";
    dot.className = "exit-dot";
    line.style.display = "flex";
    return;
  }

  if (!data || !data.success) {
    line.style.display = "none";
    return;
  }

  const loc = data.exitCountry;
  if (loc) liveExitCountry = loc;
  if (data.usExitCountry) liveUsExitCountry = data.usExitCountry;
  if (typeof data.speedMbps === "number") liveSpeedMbps = data.speedMbps;
  liveGeminiOk = !!data.geminiOk;
  updateBadgeAndUI();
  updateGeminiCard();
  updateCurrentSiteBar();

  const active = appConfig.activeServer || (appConfig.servers || []).find(s => s.id === appConfig.activeServerId);
  const expected = active ? countryOf(active).code : null;

  let cls = "ok";
  const parts = [];
  if (!data.active) {
    parts.push("Нет трафика через узел — нажмите молнию для автоподбора");
    cls = "err";
  } else if (loc) {
    const match = !expected || expected === "--" || loc === expected;
    parts.push(`Выход: ${COUNTRY_NAMES[loc] || loc}` + (expected && expected !== "--" && !match ? ` (выбран ${expected})` : ""));
    cls = match ? "ok" : "warn";
  } else {
    parts.push("Выход определяется...");
    cls = "warn";
  }

  if (data.active && typeof data.speedMbps === "number") {
    parts.push(`${data.speedMbps} Mbps`);
  }
  if (data.active) {
    const gemLoc = data.usExitCountry ? ` (${data.usExitCountry})` : "";
    parts.push(data.geminiOk ? `Gemini OK${gemLoc}` : "Gemini недоступен");
    if (data.ytOk && data.xOk && data.gptOk) {
      parts.push("YT/X/AI OK");
    }
    if (!data.geminiOk) cls = "warn";
  }

  txt.textContent = parts.join(" · ");
  dot.className = "exit-dot " + cls;
  line.style.display = "flex";
}

function renderCountryChips() {
  const box = document.getElementById("countryChips");
  if (!box) return;
  const servers = appConfig.servers || [];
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
    const ia = PRIORITY_COUNTRIES.indexOf(a.code);
    const ib = PRIORITY_COUNTRIES.indexOf(b.code);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.name.localeCompare(b.name, "ru");
  });

  box.innerHTML = "";
  arr.forEach(c => {
    const chip = document.createElement("button");
    chip.className = "country-chip" + (c.code === activeCo ? " active" : "");
    const cc = countryCheckMap[c.code];
    let dotHtml = "";
    let metricHtml = "";
    const tipParts = [`${c.name} (${c.items.length} узл.)`];
    if (cc) {
      if (cc.full) {
        dotHtml = '<span class="chip-dot ok"></span>';
        const svcList = [];
        if (cc.ytOk) svcList.push("YT");
        if (cc.xOk) svcList.push("X");
        if (cc.gptOk) svcList.push("GPT");
        if (cc.claudeOk) svcList.push("Claude");
        if (cc.grokOk) svcList.push("Grok");
        if (cc.pplxOk) svcList.push("Pplx");
        tipParts.push(svcList.length ? `OK: ${svcList.join(", ")}, Gemini` : "Все сервисы + Gemini OK");
      } else if (cc.working) {
        dotHtml = '<span class="chip-dot warn"></span>';
        tipParts.push(cc.reason || "Работает (кроме Gemini)");
      } else {
        dotHtml = '<span class="chip-dot err"></span>';
        tipParts.push(cc.reason || "Узлы не отвечают");
      }
      if (typeof cc.speedMbps === "number") {
        metricHtml = `<span class="chip-ping">${cc.speedMbps}M</span>`;
        tipParts.push(`${cc.speedMbps} Mbps`);
      } else if (typeof cc.latencyMs === "number") {
        metricHtml = `<span class="chip-ping">${cc.latencyMs}</span>`;
      }
    } else {
      const pings = c.items.map(s => serverPings[s.id]).filter(v => typeof v === "number" && v !== null);
      const best = pings.length ? Math.min(...pings) : null;
      if (best !== null) metricHtml = `<span class="chip-ping">${best}</span>`;
    }
    chip.title = tipParts.join(" · ");
    chip.innerHTML = `${dotHtml}${renderFlagHtml(c.code)}<span class="chip-iso">${escHtml(c.code)}</span>${metricHtml}`;
    chip.onclick = () => {
      showToast(`Подбор быстрого узла: ${c.name}...`);
      chrome.runtime.sendMessage({ type: "SELECT_COUNTRY", iso: c.code }, async (res) => {
        const stored = await api.storageGet("config");
        if (stored && stored.config) appConfig = stored.config;
        if (res && res.exitCountry) liveExitCountry = res.exitCountry;
        if (res && typeof res.speedMbps === "number") liveSpeedMbps = res.speedMbps;
        renderAll();
        if (res && res.success) {
          const spd = res.speedMbps ? ` · ${res.speedMbps} Mbps` : "";
          showToast(`Активен: ${c.name}${spd}`);
          setTimeout(refreshActiveProbe, 1200);
        } else {
          showToast((res && res.error) ? res.error : `В ${c.name} нет рабочих узлов`);
        }
      });
    };
    box.appendChild(chip);
  });
}

function pingPillClass(v) {
  if (v === null) return { cls: "slow", text: "off" };
  if (typeof v !== "number") return { cls: "none", text: "--" };
  if (v < 80) return { cls: "fast", text: v + " ms" };
  if (v < 220) return { cls: "medium", text: v + " ms" };
  return { cls: "slow", text: v + " ms" };
}

function pingPillHtml(id) {
  const v = serverPings[id];
  const p = (v === undefined) ? { cls: "none", text: "--" } : pingPillClass(v);
  return `<span class="ping-pill ${p.cls}" data-ping="${escHtml(id)}">${p.text}</span>`;
}

function updatePingPills() {
  const nodes = document.querySelectorAll("[data-ping]");
  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    const id = el.getAttribute("data-ping");
    const v = serverPings[id];
    const p = (v === undefined) ? { cls: "none", text: "--" } : pingPillClass(v);
    el.className = "ping-pill " + p.cls;
    el.textContent = p.text;
  }
}

function renderServersList() {
  const container = document.getElementById("serversListContainer");
  if (!container) return;
  const prevScroll = container.scrollTop;
  const search = (document.getElementById("serverSearchInput")?.value || "").trim().toLowerCase();
  const servers = appConfig.servers || [];
  const filtered = search
    ? servers.filter(s =>
        (s.name || "").toLowerCase().includes(search) ||
        (s.proto && s.proto.toLowerCase().includes(search)) ||
        (s.sni && s.sni.toLowerCase().includes(search)) ||
        (s.host && s.host.toLowerCase().includes(search)) ||
        countryOf(s).name.toLowerCase().includes(search) ||
        countryOf(s).code.toLowerCase() === search)
    : servers;

  container.innerHTML = "";

  if (filtered.length === 0) {
    if (!search && servers.length === 0) {
      container.innerHTML = `
        <div class="onboard-card">
          <div class="onboard-title">Подключите VPN-подписку</div>
          <div class="onboard-desc">Вставьте ссылку подписки (https://...) или ключи vless://, vmess://, trojan://, ss://, hy2://</div>
          <textarea id="onboardSubInput" rows="3" placeholder="https://... или vless://..."></textarea>
          <button class="btn btn-primary btn-sm" id="onboardApplyBtn">Подключить</button>
        </div>
      `;
      const obBtn = document.getElementById("onboardApplyBtn");
      const obInp = document.getElementById("onboardSubInput");
      if (obBtn && obInp) {
        obBtn.onclick = () => refreshSubscription(obInp.value);
      }
      return;
    }
    container.innerHTML = `<div class="empty-state">${search ? "Серверы не найдены" : "Список серверов пуст"}</div>`;
    return;
  }

  const sorted = [{ id: "auto", name: "Авто — лучший рабочий узел", host: "auto", port: 0, proto: "auto" }, ...[...filtered].sort((a, b) => {
    const ca = countryOf(a);
    const cb = countryOf(b);
    const ia = PRIORITY_COUNTRIES.indexOf(ca.code);
    const ib = PRIORITY_COUNTRIES.indexOf(cb.code);
    if (ia !== -1 && ib !== -1 && ia !== ib) return ia - ib;
    if (ia !== -1 && ib === -1) return -1;
    if (ib !== -1 && ia === -1) return 1;
    const cc = (ca.name || "").localeCompare(cb.name || "", "ru");
    if (cc !== 0) return cc;
    return (a.name || "").localeCompare(b.name || "");
  })];

  sorted.forEach(server => {
    const card = document.createElement("div");
    const isAuto = server.id === "auto";
    const isActive = !isAuto && (server.id === appConfig.activeServerId || (appConfig.activeServer && appConfig.activeServer.id === server.id));
    card.className = "server-card" + (isActive ? " active" : "");

    const proto = (server.proto || "vless").toLowerCase();
    const cleanName = cleanServerName(server.name);
    const co = isAuto ? { code: "AUTO", name: "Автоподбор" } : countryOf(server);
    const meta = !isAuto ? (serverMetaMap[server.id] || {}) : {};
    const spdHtml = (typeof meta.speedMbps === "number")
      ? `<span class="speed-pill${meta.speedMbps < 5 ? " slow" : ""}">${meta.speedMbps}M</span>`
      : "";
    const pingHtml = isAuto ? '<span class="ping-pill fast">auto</span>' : pingPillHtml(server.id);
    const isBoundToCurrentTab = !!currentTabDomain && ((appConfig.domainRoutes || {})[currentTabDomain] === server.id);
    const bindBtnHtml = currentTabDomain && !isLanDomain(currentTabDomain) && !isAuto
      ? `<button class="btn-icon btn-bind-site${isBoundToCurrentTab ? " bound" : ""}" title="${isBoundToCurrentTab ? "Назначен: " + escHtml(currentTabDomain) : "Привязать: " + escHtml(currentTabDomain)}">${ICONS.target}</button>`
      : "";

    const hostInfo = isAuto ? "Проверка и выбор быстрого рабочего узла" : `${server.host}:${server.port}${server.sni ? " · " + server.sni : ""}`;
    card.innerHTML = `
      <div class="server-row-main">
        <span title="${escHtml(co.name)}">${renderFlagHtml(co.code)}</span>
        <span class="server-title" title="${escHtml(cleanName)}">${escHtml(cleanName || "Server")}</span>
        ${proto === "hy2" ? '<span class="proto-badge">HY2</span>' : ""}
        ${spdHtml}
        ${pingHtml}
        <div class="server-actions">
          ${bindBtnHtml}
          ${isActive ? `<span class="active-chip">${ICONS.check}</span>` : ""}
          ${!isAuto ? `<button class="btn-icon btn-copy" title="Копировать ключ">${ICONS.copy}</button>` : ""}
        </div>
      </div>
    `;

    card.title = hostInfo;
    card.onclick = () => {
      if (!isActive || isAuto) selectServer(server);
    };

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

    const btnCopy = card.querySelector(".btn-copy");
    if (btnCopy) {
      btnCopy.onclick = async (e) => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(server.raw);
          showToast("Ключ скопирован");
        } catch (err) {
          showToast("Ошибка копирования");
        }
      };
    }

    container.appendChild(card);
  });

  container.scrollTop = prevScroll;
}

function renderDedicatedRoutesList() {
  const container = document.getElementById("dedicatedListContainer");
  if (!container) return;
  const routes = appConfig.domainRoutes || {};
  const userEntries = Object.entries(routes).filter(([d]) => !isGeminiSystemDomain(d));

  const customBadge = document.getElementById("customServerCount");
  if (customBadge) customBadge.textContent = userEntries.length;

  container.innerHTML = "";
  if (userEntries.length === 0) {
    container.innerHTML = `<div class="empty-state">Нет пользовательских привязок сайтов.<br>Системные домены Gemini уже настроены автоматически.</div>`;
  } else {
    const servers = appConfig.servers || [];
    userEntries.forEach(([domain, serverId]) => {
      const card = document.createElement("div");
      card.className = "domain-card";
      const optionsHtml = buildServerOptionsHtml(serverId, true, true);

      card.innerHTML = `
        <div class="domain-info">
          <span class="domain-name" title="${escHtml(domain)}">${escHtml(domain)}</span>
        </div>
        <div class="domain-actions">
          <select class="domain-server-inline-select" data-domain="${escHtml(domain)}">
            ${optionsHtml}
          </select>
          <button class="btn-del-domain" title="Удалить правило">${ICONS.x}</button>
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
          const sName = matched ? cleanServerName(matched.name) : (newSid === "direct" ? "Напрямую" : newSid);
          showToast(`${domain} -> ${sName}`);
          renderAll();
        };
      }

      card.querySelector(".btn-del-domain").onclick = () => {
        chrome.runtime.sendMessage({ type: "REMOVE_DOMAIN_ROUTE", domain: domain }, async () => {
          delete appConfig.domainRoutes[domain];
          await api.storageSet({ config: appConfig });
          renderAll();
          showToast(`Удалено: ${domain}`);
        });
      };

      container.appendChild(card);
    });
  }

  const select = document.getElementById("newDedicatedServerSelect");
  if (select) {
    const curVal = select.value || "default";
    select.innerHTML = buildServerOptionsHtml(curVal, true, true);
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
      proxyContainer.innerHTML = `<div class="empty-state">${search ? "Ничего не найдено" : "Список пуст"}</div>`;
    } else {
      filtered.forEach(domain => {
        const row = document.createElement("div");
        row.className = "domain-card";
        row.innerHTML = `
          <span class="domain-name">${escHtml(domain)}</span>
          <button class="btn-del-domain" title="Удалить">${ICONS.x}</button>
        `;
        row.querySelector(".btn-del-domain").onclick = async () => {
          appConfig.proxyDomains = appConfig.proxyDomains.filter(d => d !== domain);
          await saveConfig();
          renderAll();
          showToast(`Удалён: ${domain}`);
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
      bypassContainer.innerHTML = `<div class="empty-state">${search ? "Ничего не найдено" : "Список пуст"}</div>`;
    } else {
      filtered.forEach(domain => {
        const row = document.createElement("div");
        row.className = "domain-card";
        row.innerHTML = `
          <span class="domain-name">${escHtml(domain)}</span>
          <button class="btn-del-domain" title="Удалить">${ICONS.x}</button>
        `;
        row.querySelector(".btn-del-domain").onclick = async () => {
          appConfig.bypassDomains = appConfig.bypassDomains.filter(d => d !== domain);
          await saveConfig();
          renderAll();
          showToast(`Удалён: ${domain}`);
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
    if (srvCard) { srvCard.textContent = "Офлайн"; srvCard.className = "diag-card-status err"; }
    if (xrayCard) { xrayCard.textContent = "Остановлен"; xrayCard.className = "diag-card-status err"; }
    if (usTunnelCard) { usTunnelCard.textContent = "Остановлен"; usTunnelCard.className = "diag-card-status err"; }
    if (recsBox) {
      recsBox.innerHTML = `<div class="diag-err-title">Служба West Service не отвечает. Запустите start_service.vbs или setup.bat.</div>`;
    }
    return;
  }

  if (srvCard) {
    srvCard.textContent = "Работает";
    srvCard.className = "diag-card-status ok";
  }

  if (xrayCard) {
    if (data.xrayCore && data.xrayCore.running) {
      xrayCard.textContent = "Активен";
      xrayCard.className = "diag-card-status ok";
    } else {
      xrayCard.textContent = "Остановлен";
      xrayCard.className = "diag-card-status err";
    }
  }

  if (usTunnelCard) {
    const usAlive = !!data.usTunnelAlive;
    usTunnelCard.textContent = usAlive ? "Работает" : "Проверка";
    usTunnelCard.className = usAlive ? "diag-card-status ok" : "diag-card-status warn";
  }

  if (recsBox && data.recommendations) {
    recsBox.innerHTML = data.recommendations.map(r => `<div>${escHtml(r)}</div>`).join("");
  }

  if (logsBox && data.xrayCore && data.xrayCore.logs) {
    logsBox.textContent = data.xrayCore.logs.length > 0 ? data.xrayCore.logs.join("\n") : "Лог чист.";
  }
}

function renderSettings() {
  const lan = document.getElementById("lanShieldToggle");
  const hfb = document.getElementById("httpFallbackToggle");
  const sub = document.getElementById("subUrlInput");
  const meta = document.getElementById("subMetaInfo");

  if (lan) lan.checked = appConfig.localBypass !== false;
  if (hfb) hfb.checked = appConfig.httpFallback !== false;
  if (sub && document.activeElement !== sub) sub.value = appConfig.subscriptionUrl || "";
  if (meta) {
    const cnt = (appConfig.servers || []).length;
    const info = appConfig.subscriptionInfo || "";
    meta.textContent = cnt ? (info ? `${info} · ${cnt} узл.` : `${cnt} узл.`) : "Не задана";
    meta.title = meta.textContent;
  }
}

async function refreshSubscription(overrideVal) {
  const input = document.getElementById("subUrlInput");
  const rawInput = typeof overrideVal === "string" ? overrideVal.trim() : (input?.value.trim() || "");
  const subUrl = rawInput || appConfig.subscriptionUrl;
  if (!subUrl) {
    showToast("Вставьте ссылку на подписку или ключи");
    return;
  }
  const buttons = [
    document.getElementById("refreshSubBtn"),
    document.getElementById("quickRefreshSubBtn"),
    document.getElementById("onboardApplyBtn")
  ].filter(Boolean);
  buttons.forEach(btn => { btn.disabled = true; btn.classList.add("loading"); });
  chrome.runtime.sendMessage({ type: "FETCH_SUBSCRIPTION", url: subUrl }, async (res) => {
    buttons.forEach(btn => { btn.disabled = false; btn.classList.remove("loading"); });
    if (chrome.runtime.lastError) {
      showToast("Ошибка: " + chrome.runtime.lastError.message);
      return;
    }
    if (res && res.success) {
      liveExitCountry = null;
      const data = await api.storageGet("config");
      appConfig = data.config || appConfig;
      renderAll();
      showToast(`Подписка обновлена: ${res.count} узл.`);
      setTimeout(refreshActiveProbe, 1500);
    } else {
      showToast("Ошибка: " + (res ? res.error : "Таймаут"));
    }
  });
}

function renderAll() {
  updateBadgeAndUI();
  updateGeminiCard();
  updateCurrentSiteBar();
  renderCountryChips();
  renderDomainList();
  renderServersList();
  renderSettings();
}

function setupEventListeners() {
  document.getElementById("masterToggle")?.addEventListener("change", async (e) => {
    appConfig.enabled = e.target.checked;
    if (appConfig.enabled && appConfig.mode === "direct") {
      appConfig.mode = "all";
    }
    await saveConfig();
    renderAll();
    if (appConfig.enabled) setTimeout(refreshActiveProbe, 500);
    else renderExitLine(null);
  });

  document.querySelectorAll(".mode-btn").forEach(btn => {
    btn.onclick = async () => {
      appConfig.mode = btn.dataset.mode;
      appConfig.enabled = true;
      await saveConfig();
      renderAll();
    };
  });

  document.querySelectorAll(".tab").forEach(tab => {
    tab.onclick = () => {
      activateTab(tab.dataset.tab);
      if (tab.dataset.tab === "settings") {
        document.getElementById("runDiagBtn")?.click();
      }
    };
  });

  document.getElementById("currentSiteBtn")?.addEventListener("click", async () => {
    if (!currentTabDomain) return;
    if (!appConfig.domainRoutes) appConfig.domainRoutes = {};
    const cur = appConfig.domainRoutes[currentTabDomain];
    const inProxy = (appConfig.proxyDomains || []).some(d => currentTabDomain === d || currentTabDomain.endsWith("." + d));
    const inBypass = (appConfig.bypassDomains || []).some(d => currentTabDomain === d || currentTabDomain.endsWith("." + d));
    const isRuZone = /\.(ru|su|xn--p1ai)$/.test(currentTabDomain);
    const isCurrentlyVpn = cur === "direct" ? false : (cur ? true : (inBypass ? false : (inProxy ? true : (appConfig.mode === "all" && !isRuZone))));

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

  document.getElementById("geminiToggle")?.addEventListener("change", (e) => {
    const isEnabled = e.target.checked;
    chrome.runtime.sendMessage({
      type: "TOGGLE_GEMINI_US",
      enabled: isEnabled,
      serverId: appConfig.geminiServerId || "auto-us"
    }, async () => {
      appConfig.geminiUsRouting = isEnabled;
      const data = await api.storageGet("config");
      appConfig = data.config || appConfig;
      renderAll();
      showToast(isEnabled ? "Gemini-туннель включён" : "Gemini переведён на основной сервер");
    });
  });

  document.getElementById("geminiServerSelect")?.addEventListener("change", (e) => {
    const newUsId = e.target.value;
    appConfig.geminiServerId = newUsId;
    if (appConfig.geminiUsRouting !== false) {
      chrome.runtime.sendMessage({
        type: "TOGGLE_GEMINI_US",
        enabled: true,
        serverId: newUsId
      }, async () => {
        const data = await api.storageGet("config");
        appConfig = data.config || appConfig;
        renderAll();
        showToast("Узел для Gemini обновлён");
        setTimeout(refreshActiveProbe, 1800);
      });
    } else {
      saveConfig();
    }
  });

  document.getElementById("subTabDedicated")?.addEventListener("click", () => switchRoutingSubtab("dedicated"));
  document.getElementById("subTabProxy")?.addEventListener("click", () => switchRoutingSubtab("proxy"));
  document.getElementById("subTabBypass")?.addEventListener("click", () => switchRoutingSubtab("bypass"));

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
    const serverId = serverSelect?.value || "default";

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
      showToast(`Правило добавлено: ${domain}`);
    });
  });

  document.getElementById("addDomainBtn")?.addEventListener("click", async () => {
    const input = document.getElementById("newDomainInput");
    const rawVal = input?.value.trim();
    if (!rawVal) return;
    const domain = cleanDomain(rawVal);
    if (!domain) {
      showToast("Некорректный домен");
      return;
    }
    if (!(appConfig.proxyDomains || []).includes(domain)) appConfig.proxyDomains.unshift(domain);
    appConfig.bypassDomains = (appConfig.bypassDomains || []).filter(d => d !== domain);
    input.value = "";
    await saveConfig();
    renderAll();
    showToast(`В VPN: ${domain}`);
  });

  document.getElementById("addBypassDomainBtn")?.addEventListener("click", async () => {
    const input = document.getElementById("newBypassDomainInput");
    const rawVal = input?.value.trim();
    if (!rawVal) return;
    const domain = cleanDomain(rawVal);
    if (!domain) {
      showToast("Некорректный домен");
      return;
    }
    if (!(appConfig.bypassDomains || []).includes(domain)) appConfig.bypassDomains.unshift(domain);
    appConfig.proxyDomains = (appConfig.proxyDomains || []).filter(d => d !== domain);
    input.value = "";
    await saveConfig();
    renderAll();
    showToast(`Напрямую: ${domain}`);
  });

  document.getElementById("domainSearchInput")?.addEventListener("input", () => renderDomainList());
  document.getElementById("bypassSearchInput")?.addEventListener("input", () => renderDomainList());

  const subUrlInput = document.getElementById("subUrlInput");
  if (subUrlInput) {
    subUrlInput.onchange = async (e) => {
      appConfig.subscriptionUrl = e.target.value.trim();
      await saveConfig();
    };
  }

  document.getElementById("refreshSubBtn")?.addEventListener("click", () => refreshSubscription());
  document.getElementById("quickRefreshSubBtn")?.addEventListener("click", () => refreshSubscription());
  document.getElementById("clearSubBtn")?.addEventListener("click", () => {
    chrome.runtime.sendMessage({ type: "CLEAR_SUBSCRIPTION" }, async (res) => {
      if (res && res.success) {
        liveExitCountry = null;
        const data = await api.storageGet("config");
        appConfig = data.config || appConfig;
        renderAll();
        showToast("Подписка очищена");
      }
    });
  });

  document.getElementById("autoMainBtn")?.addEventListener("click", () => {
    selectServer({ id: "auto" });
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

  document.getElementById("autoGeminiBtn")?.addEventListener("click", () => {
    const btn = document.getElementById("autoGeminiBtn");
    if (btn) { btn.disabled = true; btn.textContent = "Поиск..."; }
    chrome.runtime.sendMessage({ type: "AUTO_GEMINI" }, async (res) => {
      if (btn) { btn.disabled = false; btn.textContent = "Авто"; }
      if (res && res.success) {
        const data = await api.storageGet("config");
        appConfig = data.config || appConfig;
        if (res.exitCountry) liveUsExitCountry = res.exitCountry;
        renderAll();
        showToast("Gemini готов: " + cleanServerName(res.server ? res.server.name : "OK"));
        setTimeout(refreshActiveProbe, 1200);
      } else {
        showToast(res && res.error ? res.error : "Рабочий узел Gemini не найден");
      }
    });
  });

  document.getElementById("checkCountriesBtn")?.addEventListener("click", async () => {
    const btn = document.getElementById("checkCountriesBtn");
    if (btn) { btn.disabled = true; btn.textContent = "0%"; }
    try {
      await fetch("http://127.0.0.1:10850/check_countries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ servers: appConfig.servers || [] })
      });
      showToast("Проверка всех стран запущена...");
      pollCountryCheck(true);
    } catch (e) {
      if (btn) { btn.disabled = false; btn.textContent = "Страны"; }
      showToast("Служба ядра не отвечает");
    }
  });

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
        if (res.workingMeta) Object.assign(serverMetaMap, res.workingMeta);
        updatePingPills();
        renderCountryChips();
        renderServersList();
        showToast("Пинг обновлён");
      } else {
        showToast("Служба ядра не ответила");
      }
    });
  });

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

  if (appConfig.mode === "direct") {
    appConfig.enabled = false;
    appConfig.mode = "all";
  }
  if (!appConfig.servers || appConfig.servers.length === 0) {
    appConfig.servers = DEFAULT_CONFIG.servers;
  }
  if (!appConfig.activeServer && appConfig.servers.length) {
    appConfig.activeServer = appConfig.servers[0];
    appConfig.activeServerId = appConfig.servers[0]?.id;
  }
  if (!appConfig.domainRoutes) {
    appConfig.domainRoutes = { ...(DEFAULT_CONFIG.domainRoutes || {}) };
  }

  try {
    const tabs = await api.tabsQuery({ active: true, currentWindow: true });
    if (tabs && tabs[0] && tabs[0].url) {
      const u = new URL(tabs[0].url);
      if (u.protocol === "http:" || u.protocol === "https:") {
        currentTabDomain = cleanDomain(u.hostname);
      }
    }
  } catch (e) {}

  setupEventListeners();
  await loadUiState();
  setupExpand();
  renderAll();
  if (uiState.tab && uiState.tab !== "servers") {
    activateTab(uiState.tab, false);
    if (uiState.tab === "settings") document.getElementById("runDiagBtn")?.click();
  }

  ["serversListContainer", "dedicatedListContainer"].forEach(id => {
    document.getElementById(id)?.addEventListener("scroll", () => {
      if (id === "serversListContainer") uiState.scroll.servers = document.getElementById(id).scrollTop;
      else uiState.scroll.dedicated = document.getElementById(id).scrollTop;
      clearTimeout(window.__scrollTimer);
      window.__scrollTimer = setTimeout(saveUiState, 300);
    });
  });

  const checkCore = () => {
    chrome.runtime.sendMessage({ type: "CHECK_CORE" }, async (res) => {
      if (chrome.runtime.lastError || !res) return;
      if (res.exitCountry && res.exitCountry !== liveExitCountry) {
        liveExitCountry = res.exitCountry;
      }
      if (!res.online) {
        updateCoreStatus("off");
      } else if (res.failoverActive) {
        updateCoreStatus("wait", "Поиск узла...");
      } else if (!res.xrayRunning) {
        updateCoreStatus("wait");
      } else if (res.activeServer && res.activeServer.id !== appConfig.activeServerId) {
        appConfig.activeServer = res.activeServer;
        appConfig.activeServerId = res.activeServer.id;
        updateCoreStatus("ok");
        updateBadgeAndUI();
        renderCountryChips();
        renderServersList();
      } else {
        updateCoreStatus("ok");
      }

      if ((appConfig.servers || []).length === 0 && res.online) {
        try {
          const sr = await fetch("http://127.0.0.1:10850/servers", { cache: "no-store" });
          if (sr.ok) {
            const sd = await sr.json();
            if (sd.success && Array.isArray(sd.servers) && sd.servers.length > 0) {
              appConfig.servers = sd.servers;
              if (sd.subscriptionUrl) appConfig.subscriptionUrl = sd.subscriptionUrl;
              if (sd.subInfo) appConfig.subscriptionInfo = sd.subInfo;
              if (res.activeServer) {
                appConfig.activeServer = res.activeServer;
                appConfig.activeServerId = res.activeServer.id;
              }
              await api.storageSet({ config: appConfig });
              renderAll();
            }
          }
        } catch (e) {}
      }
    });
  };
  checkCore();
  setInterval(checkCore, 25000);

  refreshActiveProbe();
  setInterval(refreshActiveProbe, 60000);

  loadServersMeta();
  pollCountryCheck(false);

  if (chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local" || !changes.config || !changes.config.newValue) return;
      appConfig = { ...DEFAULT_CONFIG, ...changes.config.newValue };
      updateBadgeAndUI();
      updateCurrentSiteBar();
      renderCountryChips();
      renderServersList();
      renderDomainList();
      updateGeminiCard();
    });
  }

  const visibleToPing = (appConfig.servers || []).slice(0, 35);
  if (visibleToPing.length > 0) {
    chrome.runtime.sendMessage({ type: "PING_SERVERS", servers: visibleToPing }, (res) => {
      if (res && res.success && res.results) {
        Object.assign(serverPings, res.results);
        if (res.workingMeta) Object.assign(serverMetaMap, res.workingMeta);
        updatePingPills();
        renderCountryChips();
        const pingEl = document.getElementById("activeServerPing");
        const activePing = serverPings[appConfig.activeServerId];
        if (pingEl && !liveSpeedMbps && typeof activePing === "number") pingEl.textContent = `${activePing} ms`;
      }
    });
  }
}

async function loadServersMeta() {
  try {
    const r = await fetch("http://127.0.0.1:10850/servers", { cache: "no-store" });
    if (!r.ok) return;
    const d = await r.json();
    if (d.workingMeta) {
      Object.assign(serverMetaMap, d.workingMeta);
      renderServersList();
      updateBadgeAndUI();
    }
  } catch (e) {}
}

function pollCountryCheck(notifyOnDone = false) {
  fetch("http://127.0.0.1:10850/check_countries", { cache: "no-store" })
    .then(r => r.json())
    .then(d => {
      if (!d || !d.success) return;
      if (Array.isArray(d.results)) {
        const nextMap = {};
        for (const item of d.results) {
          if (item && item.code) nextMap[item.code] = item;
        }
        countryCheckMap = nextMap;
        renderCountryChips();
      }
      const btn = document.getElementById("checkCountriesBtn");
      if (d.state === "running") {
        const tot = d.progress?.total || 1;
        const done = d.progress?.done || 0;
        const pct = Math.min(99, Math.round((done / tot) * 100));
        if (btn) { btn.disabled = true; btn.textContent = pct + "%"; }
        setTimeout(() => pollCountryCheck(true), 2000);
      } else {
        if (btn) { btn.disabled = false; btn.textContent = "Страны"; }
        if (notifyOnDone && d.state === "done") {
          const workingCnt = (d.results || []).filter(r => r.working || r.full).length;
          showToast(`Готово: работают ${workingCnt} из ${(d.results || []).length} стран`);
          loadServersMeta();
        }
      }
    })
    .catch(() => {});
}

document.addEventListener("DOMContentLoaded", init);
