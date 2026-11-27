const DEFAULT_CONFIG = {
  enabled: true,
  mode: "all",
  coreMode: "west",
  proxyHost: "127.0.0.1",
  proxyPort: 55551,
  proxyType: "SOCKS5",
  httpFallback: true,
  httpPort: 55552,
  youtubeDirect: false,
  localBypass: true,
  usProxyPort: 55553,
  usHttpPort: 55554,
  geminiUsRouting: true,
  geminiServerId: "auto-us",
  domainRoutes: {
    "gemini.google.com": "auto-us",
    "aistudio.google.com": "auto-us",
    "alkalimakersuite-pa.clients6.google.com": "auto-us",
    "generativelanguage.googleapis.com": "auto-us",
    "makersuite.google.com": "auto-us",
    "bard.google.com": "auto-us",
    "deepmind.google": "auto-us",
    "notebooklm.google.com": "auto-us",
    "aisandbox-pa.googleapis.com": "auto-us",
    "proactivebackend-pa.googleapis.com": "auto-us",
    "cloudaicompanion.googleapis.com": "auto-us",
    "tasks.google.com": "auto-us",
    "tasks.sandbox.google.com": "auto-us",
    "tasks-pa.clients6.google.com": "auto-us",
    "geminiweb-pa.clients6.google.com": "auto-us",
    "geminiweb-pa.clients.google.com": "auto-us",
    "waa-pa.clients6.google.com": "auto-us",
    "push.clients6.google.com": "auto-us",
    "content-push.googleapis.com": "auto-us",
    "accounts.google.com": "auto-us",
    "gemini.gstatic.com": "auto-us",
    "people-pa.clients6.google.com": "auto-us",
    "signaler-pa.clients6.google.com": "auto-us",
    "appsgenaiserver-pa.clients6.google.com": "auto-us",
    "ai.google.dev": "auto-us",
    "generativeai.google": "auto-us",
    "geller-pa.googleapis.com": "auto-us",
    "jules.google.com": "auto-us",
    "labs.google": "auto-us",
    "opal.withgoogle.com": "auto-us",
    "oauthaccountmanager.googleapis.com": "auto-us",
    "robinfrontend-pa.clients6.google.com": "auto-us"
  },
  subscriptionUrl: "",
  subscriptionFallbacks: [],
  subscriptionInfo: "",
  lastUpdated: 0,
  activeServerId: "",
  activeServer: null,
  servers: [],
  proxyDomains: [
    "xpnet-reserve.space",
    "xpnetsub.space",
    "discord.com",
    "discordapp.com",
    "discord.gg",
    "discordapp.net",
    "discordcdn.com",
    "discord.media",
    "discord.gift",
    "discord.gifts",
    "discord.new",
    "discord.dev",
    "discordstatus.com",
    "dis.gd",
    "discord-activities.com",
    "discordactivities.com",
    "youtube.com",
    "youtu.be",
    "googlevideo.com",
    "ytimg.com",
    "ggpht.com",
    "youtube-nocookie.com",
    "wide-youtube.l.google.com",
    "yt.be",
    "gvt1.com",
    "youtubekids.com",
    "jnn-pa.googleapis.com",
    "gemini.google.com",
    "gemini.google",
    "aistudio.google.com",
    "generativelanguage.googleapis.com",
    "alkalimakersuite-pa.clients6.google.com",
    "proactivebackend-pa.googleapis.com",
    "assistant-s3-pa.googleapis.com",
    "aisandbox-pa.googleapis.com",
    "bard.google.com",
    "deepmind.google",
    "google.dev",
    "google.ai",
    "accounts.google.com",
    "clients6.google.com",
    "play.google.com",
    "google.com",
    "googleapis.com",
    "gstatic.com",
    "googleusercontent.com",
    "copilot.microsoft.com",
    "copilot.cloud.microsoft",
    "grok.com",
    "grok.x.ai",
    "x.ai",
    "api.x.ai",
    "accounts.x.ai",
    "chatgpt.com",
    "openai.com",
    "oaistatic.com",
    "oaiusercontent.com",
    "sora.com",
    "claude.ai",
    "anthropic.com",
    "api.anthropic.com",
    "deepseek.com",
    "chat.deepseek.com",
    "api.deepseek.com",
    "perplexity.ai",
    "api.perplexity.ai",
    "pplx.ai",
    "pplx-res.cloudinary.com",
    "lmarena.ai",
    "poe.com",
    "phind.com",
    "you.com",
    "together.ai",
    "groq.com",
    "v0.dev",
    "v0.app",
    "huggingface.co",
    "hf.co",
    "cursor.com",
    "cursor.sh",
    "api2.cursor.sh",
    "midjourney.com",
    "openrouter.ai",
    "api.openai.com",
    "auth.openai.com",
    "auth0.openai.com",
    "character.ai",
    "suno.com",
    "elevenlabs.io",
    "replicate.com",
    "civitai.com",
    "runwayml.com",
    "qwen.ai",
    "chat.qwen.ai",
    "mistral.ai",
    "chat.mistral.ai",
    "klingai.com",
    "manus.im",
    "lovable.dev",
    "bolt.new",
    "windsurf.com",
    "codeium.com",
    "krea.ai",
    "leonardo.ai",
    "ideogram.ai",
    "pika.art",
    "luma.ai",
    "lumalabs.ai",
    "gamma.app",
    "twitch.tv",
    "ttvnw.net",
    "jtvnw.net",
    "cloudflare.com",
    "notebooklm.google.com",
    "notebooklm.google",
    "ai.google.dev",
    "x.com",
    "api.x.com",
    "twitter.com",
    "api.twitter.com",
    "twimg.com",
    "pbs.twimg.com",
    "abs.twimg.com",
    "video.twimg.com",
    "ton.twitter.com",
    "t.co",
    "tweetdeck.com",
    "pscp.tv",
    "periscope.tv",
    "twitpic.com",
    "instagram.com",
    "cdninstagram.com",
    "ig.me",
    "facebook.com",
    "fbcdn.net",
    "fbsbx.com",
    "fb.com",
    "fb.me",
    "threads.net",
    "meta.com",
    "notion.so",
    "notion.site",
    "notion.new",
    "canva.com",
    "spotify.com",
    "spotifycdn.com",
    "scdn.co",
    "spoti.fi",
    "spotify.link",
    "soundcloud.com",
    "sndcdn.com",
    "medium.com",
    "kick.com",
    "patreon.com",
    "archive.org",
    "syntaxclient.ru",
    "proton.me",
    "protonmail.com",
    "signal.org",
    "rutracker.org",
    "rutracker.net",
    "rutracker.cc",
    "nnmclub.to",
    "nnm-club.me",
    "flibusta.is",
    "flibusta.site",
    "rutor.info",
    "rutor.is",
    "lostfilm.tv",
    "lostfilm.today",
    "lostfilm.run",
    "kinozal.tv",
    "kinozal.guru",
    "pornolab.net",
    "rezka.ag",
    "hdrezka.ag",
    "hdrezka.cm",
    "hdrezka.me",
    "filmix.biz",
    "filmix.ac",
    "seasonvar.ru",
    "telegram.org",
    "web.telegram.org",
    "t.me",
    "telegram.me",
    "telesco.pe",
    "tdesktop.com",
    "challenges.cloudflare.com",
    "hcaptcha.com",
    "recaptcha.net",
    "github.com",
    "githubusercontent.com"
  ],
  bypassDomains: [
    "gosuslugi.ru",
    "mos.ru",
    "nalog.gov.ru",
    "rzd.ru",
    "tutu.ru",
    "avito.ru",
    "avito.st",
    "auto.ru",
    "drom.ru",
    "ozon.ru",
    "ozone.ru",
    "ozonusercontent.com",
    "wildberries.ru",
    "wb.ru",
    "wbbasket.ru",
    "wb-basket.ru",
    "wbstatic.net",
    "yandex.ru",
    "yandex.net",
    "yastatic.net",
    "ya.ru",
    "kinopoisk.ru",
    "dzen.ru",
    "mail.ru",
    "mailcdn.ru",
    "imgsmail.ru",
    "vk.com",
    "vk.ru",
    "vk-portal.net",
    "userapi.com",
    "vkuseraudio.net",
    "vkuserlive.net",
    "vkuservideo.net",
    "vkvideo.ru",
    "ok.ru",
    "okcdn.ru",
    "mycdn.me",
    "max.ru",
    "oneme.ru",
    "rutube.ru",
    "okko.tv",
    "premier.one",
    "smotrim.ru",
    "rustore.ru",
    "2gis.ru",
    "2gis.com",
    "mts.ru",
    "t2.ru",
    "tele2.ru",
    "beeline.ru",
    "megafon.ru",
    "funpay.com",
    "yougame.biz",
    "sberbank.ru",
    "sber.ru",
    "sberbank.com",
    "sbrf.ru",
    "tbank.ru",
    "tinkoff.ru",
    "t-bank-app.ru",
    "tbank-online.com",
    "tinkoffcdn.ru",
    "cdn-tinkoff.ru",
    "sovcombank.ru",
    "sovcombank.com",
    "sovcombank.business",
    "halvacard.ru",
    "gethalva.ru",
    "alfabank.ru",
    "alfabank.com",
    "alfa-bank.ru",
    "alfa-bank.com",
    "aclub.ru",
    "vtb.ru",
    "vtb.com",
    "vtb24.ru",
    "cbr.ru",
    "nspk.ru",
    "qr.nspk.ru",
    "pochta.ru",
    "hh.ru",
    "gazprombank.ru",
    "raiffeisen.ru",
    "psbank.ru",
    "rosbank.ru",
    "mkb.ru",
    "uralsib.ru",
    "domclick.ru",
    "cian.ru",
    "ivi.ru",
    "wink.ru",
    "kion.ru",
    "megamarket.ru",
    "magnit.ru",
    "x5.ru",
    "lamoda.ru",
    "dns-shop.ru",
    "citilink.ru",
    "mvideo.ru",
    "eldorado.ru",
    "reg.ru",
    "selectel.ru",
    "timeweb.ru"
  ],
  presets: [
    {
      id: "discord",
      name: "Discord",
      domains: [
        "discord.com",
        "discordapp.com",
        "discord.gg",
        "discordapp.net",
        "discordcdn.com",
        "discord.media",
        "discord.gift",
        "discord.gifts",
        "discord.new",
        "discord.dev",
        "discordstatus.com",
        "dis.gd",
        "discord-activities.com",
        "discordactivities.com"
      ]
    },
    {
      id: "youtube",
      name: "YouTube & Видео",
      domains: [
        "youtube.com",
        "youtu.be",
        "googlevideo.com",
        "ytimg.com",
        "ggpht.com",
        "youtube-nocookie.com",
        "wide-youtube.l.google.com",
        "yt.be",
        "gvt1.com",
        "youtubekids.com",
        "jnn-pa.googleapis.com"
      ]
    },
    {
      id: "gemini",
      name: "Google Gemini & AI Studio",
      domains: [
        "gemini.google.com",
        "aistudio.google.com",
        "generativelanguage.googleapis.com",
        "alkalimakersuite-pa.googleapis.com",
        "proactivebackend-pa.googleapis.com",
        "bard.google.com",
        "deepmind.google",
        "google.dev",
        "google.ai",
        "accounts.google.com",
        "clients6.google.com",
        "play.google.com",
        "google.com",
        "googleapis.com",
        "gstatic.com",
        "googleusercontent.com"
      ]
    },
    {
      id: "chatgpt",
      name: "ChatGPT / OpenAI",
      domains: [
        "chatgpt.com",
        "openai.com",
        "oaistatic.com",
        "oaiusercontent.com",
        "sora.com"
      ]
    },
    {
      id: "claude",
      name: "Claude AI",
      domains: [
        "claude.ai",
        "anthropic.com"
      ]
    },
    {
      id: "twitter",
      name: "Twitter / X",
      domains: [
        "x.com",
        "twitter.com",
        "twimg.com",
        "t.co",
        "x.ai",
        "tweetdeck.com",
        "pscp.tv",
        "periscope.tv",
        "twitpic.com"
      ]
    },
    {
      id: "meta",
      name: "Instagram / Threads",
      domains: [
        "instagram.com",
        "cdninstagram.com",
        "ig.me",
        "threads.net",
        "facebook.com",
        "fbcdn.net",
        "fbsbx.com",
        "fb.com",
        "fb.me",
        "meta.com"
      ]
    },
    {
      id: "spotify",
      name: "Spotify",
      domains: [
        "spotify.com",
        "spotifycdn.com",
        "scdn.co",
        "spoti.fi",
        "spotify.link"
      ]
    },
    {
      id: "notion",
      name: "Notion",
      domains: [
        "notion.so",
        "notion.site",
        "notion.new"
      ]
    },
    {
      id: "ai_tools",
      name: "DeepSeek / AI Hub",
      domains: [
        "deepseek.com",
        "chat.deepseek.com",
        "perplexity.ai",
        "lmarena.ai",
        "poe.com",
        "v0.dev",
        "huggingface.co",
        "cursor.com",
        "cursor.sh",
        "midjourney.com"
      ]
    },
    {
      id: "torrents",
      name: "RuTracker & Трекеры",
      domains: [
        "rutracker.org",
        "rutracker.net",
        "rutracker.cc",
        "nnmclub.to",
        "nnm-club.me",
        "flibusta.is",
        "flibusta.site",
        "rutor.info",
        "rutor.is",
        "lostfilm.tv",
        "lostfilm.today",
        "lostfilm.run",
        "kinozal.tv",
        "kinozal.guru",
        "pornolab.net",
        "rezka.ag",
        "hdrezka.ag",
        "hdrezka.cm",
        "hdrezka.me"
      ]
    },
    {
      id: "telegram",
      name: "Telegram Web & App",
      domains: [
        "telegram.org",
        "web.telegram.org",
        "t.me",
        "telegram.me",
        "telesco.pe",
        "tdesktop.com"
      ]
    }
  ]
};

function cleanDomain(d) {
  if (!d) return "";
  let clean = d.trim().toLowerCase();
  clean = clean.replace(/^[a-z]+:\/\//i, "");
  clean = clean.split("/")[0].split("?")[0].split("#")[0];

  if (clean.startsWith("[")) {
    const bracketEnd = clean.indexOf("]");
    if (bracketEnd !== -1) return clean.substring(1, bracketEnd);
  }

  if (clean.indexOf(":") !== clean.lastIndexOf(":")) return clean;

  clean = clean.split(":")[0];
  clean = clean.replace(/^\*\./, "").replace(/^\./, "").replace(/\.$/, "");
  return clean;
}

function safeDecodeB64Utf8(str) {
  if (!str || typeof str !== "string") return "";
  try {
    let s = str.replace(/[\s\r\n]+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4 !== 0) s += "=";
    const binary = atob(s);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder("utf-8").decode(bytes);
  } catch(e) {
    try { return atob(str); } catch(err) { return str; }
  }
}

function safeEncodeB64Utf8(str) {
  if (!str) return "";
  try {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin);
  } catch(e) {
    try {
      return btoa(unescape(encodeURIComponent(str)));
    } catch(err) {
      return "";
    }
  }
}

function extractFlag(name, host) {
  if (!name) name = "";
  const match = name.match(/\uD83C[\uDDE6-\uDDFF]\uD83C[\uDDE6-\uDDFF]/);
  if (match) return match[0];
  const lower = (name + " " + (host || "")).toLowerCase();
  const map = [
    [["united kingdom", "england", "london", "uk ", " uk"], "🇬🇧"],
    [["united states", "usa", "america", "new york", "los angeles", "dallas", "ashburn", "us "], "🇺🇸"],
    [["finland", "helsinki"], "🇫🇮"],
    [["estonia", "tallinn"], "🇪🇪"],
    [["latvia", "riga"], "🇱🇻"],
    [["lithuania", "vilnius"], "🇱🇹"],
    [["poland", "warsaw"], "🇵🇱"],
    [["france", "paris"], "🇫🇷"],
    [["netherlands", "amsterdam", "holland"], "🇳🇱"],
    [["germany", "deutschland", "frankfurt", "berlin"], "🇩🇪"],
    [["sweden", "stockholm"], "🇸🇪"],
    [["bulgaria", "sofia"], "🇧🇬"],
    [["romania", "bucharest"], "🇷🇴"],
    [["czech", "praha", "prague"], "🇨🇿"],
    [["austria", "vienna"], "🇦🇹"],
    [["spain", "madrid"], "🇪🇸"],
    [["italy", "milan", "rome"], "🇮🇹"],
    [["switzerland", "zurich"], "🇨🇭"],
    [["moldova", "chisinau"], "🇲🇩"],
    [["kazakhstan", "almaty"], "🇰🇿"],
    [["russia", "moscow", "spb"], "🇷🇺"],
    [["turkey", "istanbul"], "🇹🇷"],
    [["japan", "tokyo"], "🇯🇵"],
    [["singapore"], "🇸🇬"],
    [["hong kong"], "🇭🇰"],
    [["canada", "toronto"], "🇨🇦"],
    [["dubai", "uae", "emirates"], "🇦🇪"],
    [["ukraine", "kyiv", "kiev"], "🇺🇦"],
    [["hungary", "budapest"], "🇭🇺"],
    [["belgium", "brussels"], "🇧🇪"],
    [["denmark", "copenhagen"], "🇩🇰"],
    [["norway", "oslo"], "🇳🇴"],
    [["israel", "tel aviv"], "🇮🇱"],
    [["australia", "sydney"], "🇦🇺"],
    [["brazil", "sao paulo"], "🇧🇷"],
    [["india", "mumbai"], "🇮🇳"],
    [["micronesia"], "🇫🇲"],
    [["peru"], "🇵🇪"],
    [["thailand", "bangkok"], "🇹🇭"],
    [["ireland", "dublin"], "🇮🇪"],
    [["portugal", "lisbon"], "🇵🇹"],
    [["greece", "athens"], "🇬🇷"],
    [["serbia", "belgrade"], "🇷🇸"],
    [["slovakia"], "🇸🇰"],
    [["slovenia"], "🇸🇮"],
    [["croatia"], "🇭🇷"],
    [["cyprus"], "🇨🇾"],
    [["luxembourg"], "🇱🇺"],
    [["iceland"], "🇮🇸"],
    [["korea", "seoul"], "🇰🇷"],
    [["taiwan", "taipei"], "🇹🇼"],
    [["vietnam"], "🇻🇳"],
    [["indonesia"], "🇮🇩"],
    [["malaysia"], "🇲🇾"],
    [["mexico"], "🇲🇽"],
    [["argentina"], "🇦🇷"],
    [["chile"], "🇨🇱"],
    [["south africa"], "🇿🇦"]
  ];
  for (const [words, fl] of map) {
    if (words.some(w => lower.includes(w))) return fl;
  }
  return "🌐";
}

function cleanServerName(name) {
  if (!name) return "Server";
  return name.replace(/\uD83C[\uDDE6-\uDDFF]\uD83C[\uDDE6-\uDDFF]/g, '').replace(/[🎮♾️🤖⚡🚀🛰️]/g, '').trim().replace(/\s+/g, ' ');
}

function parseClashFlowLine(line) {
  let inner = line.trim().replace(/^-+\s*/, "");
  if (inner.startsWith("{") && inner.endsWith("}")) inner = inner.slice(1, -1);
  const out = {};
  const parts = inner.split(/,(?![^\{\}\[\]]*[\}\]])/);
  for (const part of parts) {
    const idx = part.indexOf(":");
    if (idx === -1) continue;
    const k = part.substring(0, idx).trim().toLowerCase();
    const v = part.substring(idx + 1).trim().replace(/^['"]|['"]$/g, "");
    out[k] = v;
  }
  return out;
}

function parseClashYaml(text) {
  if (!text || (!text.includes("proxies:") && !text.includes("Proxy:"))) return [];
  const rawLines = text.split(/\r?\n/);
  let inProxies = false;
  const proxies = [];
  let cur = null;
  let subSection = "";

  const applyKv = (target, k, v) => {
    if (k === "name") target.name = v;
    else if (k === "type") target.proto = v.toLowerCase();
    else if (k === "server") { target.server = v; target.host = v; }
    else if (k === "port") target.port = parseInt(v, 10);
    else if (k === "uuid" || k === "password") target.uuid = v;
    else if (k === "flow") target.flow = v;
    else if (k === "network") target.type = v.toLowerCase();
    else if (k === "tls") target.security = (v === "true" || v === "1") ? "tls" : "none";
    else if (k === "servername" || k === "sni") target.sni = v;
    else if (k === "client-fingerprint" || k === "fingerprint") target.fp = v;
    else if (k === "public-key" || k === "pbk") { target.pbk = v; target.security = "reality"; }
    else if (k === "short-id" || k === "sid") target.sid = v;
    else if (k === "spider-x" || k === "spx") target.spx = v;
    else if (k === "path") target.path = v;
    else if (k === "cipher") target.cipher = v;
    else if (k === "skip-cert-verify") target.insecure = (v === "true" || v === "1");
    else if (k === "alpn") target.alpn = v.replace(/[\[\]\s]/g, "");
    else if (k === "obfs") target.obfs = v;
    else if (k === "obfs-password") target.obfsPassword = v;
  };

  for (let rawLine of rawLines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("proxies:") || line === "proxies:" || line.startsWith("Proxy:")) {
      inProxies = true;
      continue;
    }
    if (inProxies && /^[a-zA-Z0-9_-]+:/.test(line) && !line.startsWith("-") && !rawLine.startsWith(" ") && !rawLine.startsWith("\t")) {
      break;
    }
    if (!inProxies) continue;

    if (line.startsWith("- {")) {
      if (cur && (cur.server || cur.host)) proxies.push(cur);
      const obj = parseClashFlowLine(line);
      cur = {};
      for (const k of Object.keys(obj)) applyKv(cur, k, obj[k]);
      subSection = "";
      continue;
    }

    if (line.startsWith("- name:") || line.startsWith("- type:")) {
      if (cur && (cur.server || cur.host)) proxies.push(cur);
      cur = {};
      subSection = "";
    }

    if (!cur) continue;

    const clean = line.replace(/^-+\s*/, "");
    const cIdx = clean.indexOf(":");
    if (cIdx !== -1) {
      const k = clean.substring(0, cIdx).trim().toLowerCase();
      let v = clean.substring(cIdx + 1).trim().replace(/^['"]|['"]$/g, "");
      if (!v && (k === "ws-opts" || k === "grpc-opts" || k === "reality-opts" || k === "h2-opts" || k === "headers")) {
        subSection = k;
        continue;
      }
      if ((rawLine.startsWith("      ") || rawLine.startsWith("\t\t")) && subSection) {
        if (subSection === "reality-opts") {
          if (k === "public-key") { cur.pbk = v; cur.security = "reality"; }
          else if (k === "short-id") cur.sid = v;
        } else if (subSection === "ws-opts" || subSection === "h2-opts") {
          if (k === "path") cur.path = v;
          else if (k === "host") cur.wsHost = v;
        } else if (subSection === "grpc-opts" && k === "grpc-service-name") {
          cur.serviceName = v;
        } else if (subSection === "headers" && k === "host") {
          cur.wsHost = v;
        }
        continue;
      }
      subSection = "";
      applyKv(cur, k, v);
    }
  }
  if (cur && (cur.server || cur.host)) proxies.push(cur);

  return proxies.map((p, idx) => {
    const proto = p.proto || "vless";
    const name = p.name || `Clash Node ${idx + 1}`;
    const host = p.host;
    const port = p.port || 443;
    const sni = p.sni || host;
    const sec = p.security || (p.pbk ? "reality" : (port === 443 ? "tls" : "none"));
    const netType = p.type || "tcp";
    const flag = extractFlag(name, host);

    let raw = "";
    if (proto === "vless") {
      let q = `encryption=none&type=${encodeURIComponent(netType)}&security=${encodeURIComponent(sec)}&sni=${encodeURIComponent(sni)}`;
      if (p.flow) q += `&flow=${encodeURIComponent(p.flow)}`;
      if (p.fp) q += `&fp=${encodeURIComponent(p.fp)}`;
      if (sec === "reality" && p.pbk) {
        q += `&pbk=${encodeURIComponent(p.pbk)}`;
        if (p.sid) q += `&sid=${encodeURIComponent(p.sid)}`;
        if (p.spx) q += `&spx=${encodeURIComponent(p.spx)}`;
      }
      if (p.path) q += `&path=${encodeURIComponent(p.path)}`;
      if (p.wsHost) q += `&host=${encodeURIComponent(p.wsHost)}`;
      if (p.serviceName) q += `&serviceName=${encodeURIComponent(p.serviceName)}`;
      if (p.insecure) q += `&allowInsecure=1`;
      raw = `vless://${encodeURIComponent(p.uuid || "")}@${host}:${port}?${q}#${encodeURIComponent(name)}`;
    } else if (proto === "vmess") {
      const vmessObj = {
        v: "2",
        ps: name,
        add: host,
        port: port,
        id: p.uuid,
        aid: p.alterId || 0,
        scy: p.cipher || "auto",
        net: netType,
        type: "none",
        host: p.wsHost || p.host || sni,
        path: p.path || "",
        tls: sec === "tls" ? "tls" : "none",
        sni: sni
      };
      raw = `vmess://${safeEncodeB64Utf8(JSON.stringify(vmessObj))}`;
    } else if (proto === "trojan") {
      let q = `type=${encodeURIComponent(netType)}&security=${encodeURIComponent(sec)}&sni=${encodeURIComponent(sni)}`;
      if (p.fp) q += `&fp=${encodeURIComponent(p.fp)}`;
      if (p.path) q += `&path=${encodeURIComponent(p.path)}`;
      if (p.insecure) q += `&allowInsecure=1`;
      raw = `trojan://${encodeURIComponent(p.uuid || "")}@${host}:${port}?${q}#${encodeURIComponent(name)}`;
    } else if (proto === "shadowsocks" || proto === "ss") {
      const auth = safeEncodeB64Utf8(`${p.cipher || "aes-128-gcm"}:${p.uuid || p.password || ""}`);
      raw = `ss://${auth}@${host}:${port}#${encodeURIComponent(name)}`;
    } else if (proto === "hysteria2" || proto === "hy2") {
      let q = `sni=${encodeURIComponent(sni)}`;
      if (p.insecure) q += `&insecure=1`;
      if (p.obfs && p.obfsPassword) q += `&obfs=${encodeURIComponent(p.obfs)}&obfs-password=${encodeURIComponent(p.obfsPassword)}`;
      raw = `hy2://${encodeURIComponent(p.uuid || p.password || "")}@${host}:${port}?${q}#${encodeURIComponent(name)}`;
    }

    return {
      id: "srv_" + (idx + 1),
      name: name,
      flag: flag,
      proto: (proto === "hysteria2" || proto === "hy2") ? "hy2" : (proto === "ss" ? "shadowsocks" : proto),
      host: host,
      port: port,
      type: netType,
      security: sec,
      sni: sni,
      path: p.path || "",
      raw: raw
    };
  }).filter(s => s.host && s.raw);
}

function parseSingboxJson(text) {
  try {
    const cleanText = text.replace(/^\uFEFF/, "").trim();
    const obj = JSON.parse(cleanText);
    const outbounds = obj.outbounds || [];
    const servers = [];
    outbounds.forEach((ob) => {
      const type = (ob.type || "").toLowerCase();
      if (!["vless", "vmess", "trojan", "shadowsocks", "hysteria2"].includes(type) || !ob.server) {
        return;
      }
      const host = ob.server;
      const port = ob.server_port || (["hysteria2", "vless", "trojan"].includes(type) ? 443 : 8388);
      const name = ob.tag || `Node ${servers.length + 1}`;
      const flag = extractFlag(name, host);
      const netType = ob.transport?.type || ob.network || "tcp";
      const tls = ob.tls || {};
      const reality = tls.reality || {};
      const sec = (reality.enabled || reality.public_key) ? "reality" : (tls.enabled ? "tls" : "none");
      const sni = tls.server_name || host;
      const path = ob.transport?.path || "";

      let raw = "";
      if (type === "vless") {
        let q = `encryption=none&type=${encodeURIComponent(netType)}&security=${encodeURIComponent(sec)}&sni=${encodeURIComponent(sni)}`;
        if (ob.flow) q += `&flow=${encodeURIComponent(ob.flow)}`;
        const fp = tls.utls?.fingerprint || "chrome";
        if (fp) q += `&fp=${encodeURIComponent(fp)}`;
        if (sec === "reality") {
          if (reality.public_key) q += `&pbk=${encodeURIComponent(reality.public_key)}`;
          if (reality.short_id) q += `&sid=${encodeURIComponent(reality.short_id)}`;
          if (reality.spider_x) q += `&spx=${encodeURIComponent(reality.spider_x)}`;
        }
        if (path) q += `&path=${encodeURIComponent(path)}`;
        if (ob.transport?.headers?.Host) q += `&host=${encodeURIComponent(ob.transport.headers.Host)}`;
        raw = `vless://${encodeURIComponent(ob.uuid || "")}@${host}:${port}?${q}#${encodeURIComponent(name)}`;
      } else if (type === "vmess") {
        const vmessObj = {
          v: "2",
          ps: name,
          add: host,
          port: port,
          id: ob.uuid || "",
          aid: ob.alter_id || 0,
          scy: ob.security || "auto",
          net: netType,
          type: "none",
          host: ob.transport?.headers?.Host || sni,
          path: path,
          tls: sec === "tls" ? "tls" : "none",
          sni: sni
        };
        raw = `vmess://${safeEncodeB64Utf8(JSON.stringify(vmessObj))}`;
      } else if (type === "trojan") {
        let q = `type=${encodeURIComponent(netType)}&security=${encodeURIComponent(sec)}&sni=${encodeURIComponent(sni)}`;
        if (tls.utls?.fingerprint) q += `&fp=${encodeURIComponent(tls.utls.fingerprint)}`;
        if (path) q += `&path=${encodeURIComponent(path)}`;
        raw = `trojan://${encodeURIComponent(ob.password || "")}@${host}:${port}?${q}#${encodeURIComponent(name)}`;
      } else if (type === "shadowsocks") {
        const method = ob.method || "aes-128-gcm";
        const auth = safeEncodeB64Utf8(`${method}:${ob.password || ""}`);
        raw = `ss://${auth}@${host}:${port}#${encodeURIComponent(name)}`;
      } else if (type === "hysteria2") {
        raw = `hy2://${encodeURIComponent(ob.password || "")}@${host}:${port}?sni=${encodeURIComponent(sni)}#${encodeURIComponent(name)}`;
      }

      servers.push({
        id: "srv_" + (servers.length + 1),
        name: name,
        flag: flag,
        proto: type === "hysteria2" ? "hy2" : type,
        host: host,
        port: port,
        type: netType,
        security: sec,
        sni: sni,
        path: path,
        raw: raw
      });
    });
    return servers.filter(s => s.host && s.raw);
  } catch(e) {
    return [];
  }
}

function parseSubscriptionText(raw) {
  if (!raw || typeof raw !== "string") return { subInfo: "Нет данных", servers: [] };
  let decoded = raw.trim();

  if (decoded.includes("proxies:") || decoded.includes("Proxy:")) {
    const clashNodes = parseClashYaml(decoded);
    if (clashNodes.length > 0) {
      return { subInfo: `Clash Подписка (${clashNodes.length} нод)`, servers: clashNodes };
    }
  }

  if (decoded.startsWith("{") && decoded.includes("\"outbounds\"")) {
    const sbNodes = parseSingboxJson(decoded);
    if (sbNodes.length > 0) {
      return { subInfo: `Sing-Box Подписка (${sbNodes.length} нод)`, servers: sbNodes };
    }
  }

  if (!decoded.includes("://") || decoded.startsWith("#profile-title") || decoded.startsWith("#announce")) {
    try {
      const b64 = safeDecodeB64Utf8(decoded);
      if (b64.includes("://") || b64.includes("#profile-title") || b64.includes("#announce") || b64.includes("proxies:")) {
        decoded = b64;
      }
    } catch(e) {}
  }

  if (decoded.includes("proxies:") || decoded.includes("Proxy:")) {
    const clashNodes = parseClashYaml(decoded);
    if (clashNodes.length > 0) {
      return { subInfo: `Clash Подписка (${clashNodes.length} нод)`, servers: clashNodes };
    }
  }

  const rawLines = decoded.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const servers = [];
  let subInfo = "";

  const lines = [];
  for (const rl of rawLines) {
    if (rl.includes("://")) {
      const parts = rl.match(/[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^\s,;]+/g);
      if (parts && parts.length > 0) {
        lines.push(...parts);
      } else {
        lines.push(rl);
      }
    } else {
      lines.push(rl);
    }
  }

  for (const line of lines) {
    if (line.startsWith("#profile-title: base64:")) {
      const val = safeDecodeB64Utf8(line.replace("#profile-title: base64:", "").trim());
      if (val) subInfo = val;
      continue;
    }
    if (line.startsWith("#announce: base64:") && !subInfo) {
      const val = safeDecodeB64Utf8(line.replace("#announce: base64:", "").trim());
      if (val) subInfo = val.split("\n")[0].trim();
      continue;
    }
    if (line.startsWith("#")) {
      const hashContent = line.replace(/^#+/, "").trim();
      if ((hashContent.includes("Осталось") || hashContent.includes("дней") || hashContent.includes("д.") || hashContent.includes("Traffic")) && !subInfo) {
        subInfo = hashContent;
      }
      continue;
    }

    if (!line.includes("://")) continue;

    try {
      const hashIdx = line.indexOf("#");
      const urlPart = hashIdx !== -1 ? line.substring(0, hashIdx) : line;
      let rawName = "Server " + (servers.length + 1);
      if (hashIdx !== -1) {
        const hashSegment = line.substring(hashIdx + 1).trim();
        try {
          rawName = decodeURIComponent(hashSegment);
        } catch(e) {
          rawName = hashSegment;
        }
      }

      if (line.startsWith("vmess://")) {
        const b64Json = line.slice(8);
        const jsonStr = safeDecodeB64Utf8(b64Json);
        const obj = JSON.parse(jsonStr);
        let vName = obj.ps || rawName;
        const flag = extractFlag(vName, obj.add);
        servers.push({
          id: "srv_" + (servers.length + 1),
          name: vName,
          flag: flag,
          proto: "vmess",
          host: obj.add || "",
          port: parseInt(obj.port || "443", 10),
          type: obj.net || "tcp",
          security: obj.tls || "none",
          sni: obj.sni || obj.host || obj.add || "",
          path: obj.path || "",
          raw: line
        });
        continue;
      }

      if (line.startsWith("ss://")) {
        let host = "";
        let port = 8388;
        const afterProto = urlPart.slice(5);
        if (afterProto.includes("@")) {
          const parts = afterProto.split("@");
          const hp = parts[1].split(":");
          host = hp[0];
          port = parseInt(hp[1] || "8388", 10);
        } else {
          const dec = safeDecodeB64Utf8(afterProto);
          if (dec.includes("@")) {
            const parts = dec.split("@");
            const hp = parts[1].split(":");
            host = hp[0];
            port = parseInt(hp[1] || "8388", 10);
          }
        }
        if (host) {
          const flag = extractFlag(rawName, host);
          servers.push({
            id: "srv_" + (servers.length + 1),
            name: rawName,
            flag: flag,
            proto: "shadowsocks",
            host: host,
            port: port,
            type: "tcp",
            security: "none",
            sni: host,
            path: "",
            raw: line
          });
          continue;
        }
      }

      const u = new URL(urlPart);
      const proto = u.protocol.replace(":", "").toLowerCase();
      const flag = extractFlag(rawName, u.hostname);

      servers.push({
        id: "srv_" + (servers.length + 1),
        name: rawName,
        flag: flag,
        proto: proto,
        host: u.hostname,
        port: parseInt(u.port || (proto === "hysteria2" || proto === "hy2" || proto === "vless" || proto === "trojan" ? "443" : "80"), 10),
        type: u.searchParams.get("type") || (proto === "hysteria2" || proto === "hy2" ? "udp" : "tcp"),
        security: u.searchParams.get("security") || (proto === "hysteria2" || proto === "hy2" ? "tls" : "none"),
        sni: u.searchParams.get("sni") || u.hostname,
        path: u.searchParams.get("path") || "",
        raw: line
      });
    } catch(err) {
      console.warn("Failed to parse node:", line, err);
    }
  }

  return { subInfo: subInfo || "Подписка активна", servers };
}

const GEMINI_DOMAINS = [
  "gemini.google.com",
  "aistudio.google.com",
  "alkalimakersuite-pa.clients6.google.com",
  "generativelanguage.googleapis.com",
  "makersuite.google.com",
  "bard.google.com",
  "deepmind.google",
  "notebooklm.google.com",
  "aisandbox-pa.googleapis.com",
  "proactivebackend-pa.googleapis.com",
  "cloudaicompanion.googleapis.com",
  "tasks.google.com",
  "tasks.sandbox.google.com",
  "tasks-pa.clients6.google.com",
  "geminiweb-pa.clients6.google.com",
  "geminiweb-pa.clients.google.com",
  "waa-pa.clients6.google.com",
  "push.clients6.google.com",
  "content-push.googleapis.com",
  "accounts.google.com",
  "gemini.gstatic.com",
  "people-pa.clients6.google.com",
  "signaler-pa.clients6.google.com",
  "appsgenaiserver-pa.clients6.google.com",
  "ai.google.dev",
  "generativeai.google",
  "geller-pa.googleapis.com",
  "jules.google.com",
  "labs.google",
  "opal.withgoogle.com",
  "oauthaccountmanager.googleapis.com",
  "robinfrontend-pa.clients6.google.com"
];

function findUsServer(servers) {
  if (!servers || !servers.length) return null;
  const usAi = servers.find(s => {
    const n = (s.name || "").toLowerCase();
    return (s.flag === "🇺🇸" || n.includes("usa") || n.includes("us ") || n.includes("united states")) &&
           n.includes("ai") && !n.includes("обход") && (s.proto || "").toLowerCase() === "vless";
  });
  if (usAi) return usAi;
  const usVless = servers.find(s => {
    const n = (s.name || "").toLowerCase();
    return (s.flag === "🇺🇸" || n.includes("usa") || n.includes("us ") || n.includes("united states")) &&
           !n.includes("обход") && (s.proto || "").toLowerCase() === "vless";
  });
  if (usVless) return usVless;
  const usAny = servers.find(s => {
    const n = (s.name || "").toLowerCase();
    return s.flag === "🇺🇸" || n.includes("usa") || n.includes("us ") || n.includes("united states") || (s.host && s.host.toLowerCase().includes("-us-"));
  });
  return usAny || null;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { DEFAULT_CONFIG, GEMINI_DOMAINS, findUsServer, cleanDomain, safeDecodeB64Utf8, safeEncodeB64Utf8, extractFlag, cleanServerName, parseSubscriptionText, parseClashYaml, parseSingboxJson };
}
