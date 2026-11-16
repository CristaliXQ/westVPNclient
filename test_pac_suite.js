const fs = require('fs');
const assert = require('assert');

// Load default config
const { DEFAULT_CONFIG } = require('./default_data.js');

// Extract generatePacScript from background.js
const bgCode = fs.readFileSync('./background.js', 'utf8');

// Isolate functions needed for PAC generation
const extractCode = `
${bgCode.slice(0, bgCode.indexOf('chrome.runtime.onInstalled'))}
global.generatePacScript = generatePacScript;
`;
eval(extractCode);

function createPacEnvironment(pacCode) {
  const sandbox = {
    isPlainHostName: function(host) {
      return host.indexOf('.') === -1 && host.indexOf(':') === -1;
    },
    shExpMatch: function(str, pattern) {
      const p = pattern.replace(/[-[\]{}()+?.,\\^$|#\s]/g, '\\$&').replace(/\*/g, '.*');
      return new RegExp('^' + p + '$', 'i').test(str);
    }
  };
  const scriptFunc = new Function('url', 'host', 'isPlainHostName', 'shExpMatch', `
    ${pacCode}
    return FindProxyForURL(url, host);
  `);
  return function(url, host) {
    return scriptFunc(url, host, sandbox.isPlainHostName, sandbox.shExpMatch);
  };
}

console.log("=== RUNNING PAC SUITE TESTS ===");
let passed = 0;
let total = 0;

function check(testName, actual, expectedSnippet) {
  total++;
  const ok = actual.includes(expectedSnippet);
  if (ok) {
    passed++;
    console.log(`  ✔ [PASS] ${testName}`);
  } else {
    console.error(`  ✖ [FAIL] ${testName}: expected snippet "${expectedSnippet}", got "${actual}"`);
  }
}

// 1. SMART MODE with YouTube Direct (default)
const pacSmart = generatePacScript({ ...DEFAULT_CONFIG, mode: 'smart', youtubeDirect: true });
const evalSmart = createPacEnvironment(pacSmart);

console.log("\n1. Testing Smart Mode (youtubeDirect = true):");
check("Discord main", evalSmart("https://discord.com", "discord.com"), "SOCKS5 127.0.0.1:55551");
check("Discord subdomain", evalSmart("https://gateway.discord.gg", "gateway.discord.gg"), "SOCKS5 127.0.0.1:55551");
check("ChatGPT", evalSmart("https://chatgpt.com", "chatgpt.com"), "SOCKS5 127.0.0.1:55551");
check("Claude AI", evalSmart("https://claude.ai", "claude.ai"), "SOCKS5 127.0.0.1:55551");
check("Gemini Google", evalSmart("https://gemini.google.com", "gemini.google.com"), "SOCKS5 127.0.0.1:55551");
check("Google main", evalSmart("https://google.com", "google.com"), "SOCKS5 127.0.0.1:55551");
check("Gstatic assets", evalSmart("https://www.gstatic.com", "www.gstatic.com"), "SOCKS5 127.0.0.1:55551");
check("Instagram", evalSmart("https://instagram.com", "instagram.com"), "SOCKS5 127.0.0.1:55551");
check("Twitter / X", evalSmart("https://x.com", "x.com"), "SOCKS5 127.0.0.1:55551");
check("Notion", evalSmart("https://notion.so", "notion.so"), "SOCKS5 127.0.0.1:55551");
check("Spotify", evalSmart("https://open.spotify.com", "open.spotify.com"), "SOCKS5 127.0.0.1:55551");
check("RuTracker", evalSmart("https://rutracker.org", "rutracker.org"), "SOCKS5 127.0.0.1:55551");
check("Syntax Client", evalSmart("https://syntaxclient.ru", "syntaxclient.ru"), "SOCKS5 127.0.0.1:55551");

// YouTube Zapret Direct
check("YouTube main -> DIRECT", evalSmart("https://youtube.com", "youtube.com"), "DIRECT");
check("Googlevideo CDN -> DIRECT", evalSmart("https://rr1---sn-xxx.googlevideo.com", "rr1---sn-xxx.googlevideo.com"), "DIRECT");
check("Ytimg -> DIRECT", evalSmart("https://i.ytimg.com", "i.ytimg.com"), "DIRECT");

// Russian services -> DIRECT
check("Gosuslugi -> DIRECT", evalSmart("https://gosuslugi.ru", "gosuslugi.ru"), "DIRECT");
check("Sberbank -> DIRECT", evalSmart("https://www.sberbank.ru", "www.sberbank.ru"), "DIRECT");
check("Yandex -> DIRECT", evalSmart("https://yandex.ru", "yandex.ru"), "DIRECT");

// Unlisted -> DIRECT
check("Wikipedia -> DIRECT", evalSmart("https://wikipedia.org", "wikipedia.org"), "DIRECT");
check("Habr -> DIRECT", evalSmart("https://habr.com", "habr.com"), "DIRECT");

// Anti-spoofing checks
check("Fake discord (nodiscord.com) -> DIRECT", evalSmart("https://nodiscord.com", "nodiscord.com"), "DIRECT");
check("Fake X (fakex.com) -> DIRECT", evalSmart("https://fakex.com", "fakex.com"), "DIRECT");
check("Attacker subdomain of notion -> DIRECT", evalSmart("https://notion.so.evil.com", "notion.so.evil.com"), "DIRECT");

// Localhost and LAN
check("localhost -> DIRECT", evalSmart("http://localhost:3000", "localhost"), "DIRECT");
check("127.0.0.1 -> DIRECT", evalSmart("http://127.0.0.1:8080", "127.0.0.1"), "DIRECT");
check("192.168.1.1 -> DIRECT", evalSmart("http://192.168.1.1", "192.168.1.1"), "DIRECT");
check("IPv6 loopback [::1] -> DIRECT", evalSmart("http://[::1]:8080", "[::1]"), "DIRECT");
check("Plain intranet -> DIRECT", evalSmart("http://intranet/page", "intranet"), "DIRECT");

// 2. SMART MODE with YouTube in VPN (youtubeDirect = false)
console.log("\n2. Testing Smart Mode (youtubeDirect = false):");
const pacYtVpn = generatePacScript({ ...DEFAULT_CONFIG, mode: 'smart', youtubeDirect: false });
const evalYtVpn = createPacEnvironment(pacYtVpn);
check("YouTube main -> PROXY", evalYtVpn("https://youtube.com", "youtube.com"), "SOCKS5 127.0.0.1:55551");
check("Googlevideo CDN -> PROXY", evalYtVpn("https://rr1---sn-xxx.googlevideo.com", "rr1---sn-xxx.googlevideo.com"), "SOCKS5 127.0.0.1:55551");
check("Discord -> PROXY", evalYtVpn("https://discord.com", "discord.com"), "SOCKS5 127.0.0.1:55551");
check("Gosuslugi -> DIRECT", evalYtVpn("https://gosuslugi.ru", "gosuslugi.ru"), "DIRECT");

// 3. ALL TRAFFIC MODE
console.log("\n3. Testing All Traffic Mode:");
const pacAll = generatePacScript({ ...DEFAULT_CONFIG, mode: 'all', youtubeDirect: true });
const evalAll = createPacEnvironment(pacAll);
check("Wikipedia in ALL -> PROXY", evalAll("https://wikipedia.org", "wikipedia.org"), "SOCKS5 127.0.0.1:55551");
check("Discord in ALL -> PROXY", evalAll("https://discord.com", "discord.com"), "SOCKS5 127.0.0.1:55551");
check("YouTube in ALL with zapret -> DIRECT", evalAll("https://youtube.com", "youtube.com"), "DIRECT");
check("Gosuslugi in ALL -> DIRECT", evalAll("https://gosuslugi.ru", "gosuslugi.ru"), "DIRECT");
check("LAN in ALL -> DIRECT", evalAll("http://192.168.0.1", "192.168.0.1"), "DIRECT");

// 4. WEST-ONLY CORE (autonomous, no v2rayN fallback)
console.log("\n4. Testing West Core Autonomy (no v2rayN ports):");
const pacWest = generatePacScript({ ...DEFAULT_CONFIG });
const evalWest = createPacEnvironment(pacWest);
check("West core only", evalWest("https://discord.com", "discord.com"), "SOCKS5 127.0.0.1:55551; SOCKS 127.0.0.1:55551; PROXY 127.0.0.1:55552; DIRECT");

total++;
if (!pacWest.includes("10808") && !pacWest.includes("10809") && !pacWest.includes("2080") && !pacWest.includes("7890")) {
  passed++;
  console.log("  ✔ [PASS] PAC contains no external fallback ports (10808/10809/2080/7890)");
} else {
  console.error("  ✖ [FAIL] PAC leaked external fallback ports (10808/10809/2080/7890)");
}

// 5. PER-DOMAIN SERVER ROUTING & GEMINI US MODE
console.log("\n5. Testing Per-Domain Server Routing & Gemini US Mode:");
const pacGemini = generatePacScript({
  ...DEFAULT_CONFIG,
  mode: 'smart',
  usProxyPort: 55553,
  domainRoutes: {
    "gemini.google.com": "srv_27",
    "aistudio.google.com": "srv_27",
    "geminiweb-pa.clients6.google.com": "srv_27",
    "waa-pa.clients6.google.com": "srv_27",
    "push.clients6.google.com": "srv_27",
    "content-push.googleapis.com": "srv_27",
    "accounts.google.com": "srv_27",
    "gemini.gstatic.com": "srv_27",
    "custom-uk.com": "srv_7"
  }
});
const evalGemini = createPacEnvironment(pacGemini);
check("Gemini Google routes to US port 55553", evalGemini("https://gemini.google.com", "gemini.google.com"), "SOCKS5 127.0.0.1:55553");
check("AI Studio routes to US port 55553", evalGemini("https://aistudio.google.com", "aistudio.google.com"), "SOCKS5 127.0.0.1:55553");
check("Gemini web backend (geminiweb-pa) routes to US port 55553", evalGemini("https://geminiweb-pa.clients6.google.com", "geminiweb-pa.clients6.google.com"), "SOCKS5 127.0.0.1:55553");
check("WAA integrity endpoint routes to US port 55553", evalGemini("https://waa-pa.clients6.google.com", "waa-pa.clients6.google.com"), "SOCKS5 127.0.0.1:55553");
check("Push channel routes to US port 55553", evalGemini("https://push.clients6.google.com", "push.clients6.google.com"), "SOCKS5 127.0.0.1:55553");
check("Content upload endpoint routes to US port 55553", evalGemini("https://content-push.googleapis.com", "content-push.googleapis.com"), "SOCKS5 127.0.0.1:55553");
check("Accounts routes to US port 55553", evalGemini("https://accounts.google.com", "accounts.google.com"), "SOCKS5 127.0.0.1:55553");
check("Gemini static assets route to US port 55553", evalGemini("https://gemini.gstatic.com", "gemini.gstatic.com"), "SOCKS5 127.0.0.1:55553");
check("Custom UK site routes to general proxy", evalGemini("https://custom-uk.com", "custom-uk.com"), "SOCKS5 127.0.0.1:55551");
check("General proxy site remains on 55551", evalGemini("https://chatgpt.com", "chatgpt.com"), "SOCKS5 127.0.0.1:55551");
check("LAN remains DIRECT during domain routing", evalGemini("http://127.0.0.1:3000", "127.0.0.1"), "DIRECT");
check("YouTube Zapret remains DIRECT during domain routing", evalGemini("https://youtube.com", "youtube.com"), "DIRECT");

// 6. SUBDOMAIN SPECIFICITY & BYPASS PRECEDENCE
console.log("\n6. Testing Subdomain Specificity & Precedence:");
const pacPrecedence = generatePacScript({
  ...DEFAULT_CONFIG,
  mode: 'all',
  bypassDomains: ["google.com", "example.com"],
  domainRoutes: {
    "gemini.google.com": "srv_27",
    "tasks.google.com": "srv_27",
    "geminiweb-pa.clients6.google.com": "srv_27",
    "sub.example.com": "srv_7",
    "direct-in-all.org": "direct"
  }
});
const evalPrecedence = createPacEnvironment(pacPrecedence);
check("Gemini US overrides parent google.com in bypass", evalPrecedence("https://gemini.google.com", "gemini.google.com"), "SOCKS5 127.0.0.1:55553");
check("Tasks US overrides parent google.com in bypass", evalPrecedence("https://tasks.google.com", "tasks.google.com"), "SOCKS5 127.0.0.1:55553");
check("Gemini tasks backend overrides parent google.com in bypass", evalPrecedence("https://geminiweb-pa.clients6.google.com", "geminiweb-pa.clients6.google.com"), "SOCKS5 127.0.0.1:55553");
check("Parent google.com goes DIRECT via bypass in ALL mode", evalPrecedence("https://google.com", "google.com"), "DIRECT");
check("Other google subdomain (mail.google.com) goes DIRECT via bypass", evalPrecedence("https://mail.google.com", "mail.google.com"), "DIRECT");
check("Specific sub.example.com routes to VPN despite example.com in bypass", evalPrecedence("https://sub.example.com", "sub.example.com"), "SOCKS5 127.0.0.1:55551");
check("Parent example.com goes DIRECT via bypass", evalPrecedence("https://example.com", "example.com"), "DIRECT");
check("Explicit direct domain route in ALL mode returns DIRECT", evalPrecedence("https://direct-in-all.org", "direct-in-all.org"), "DIRECT");
check("Unrouted domain in ALL mode returns PROXY", evalPrecedence("https://wikipedia.org", "wikipedia.org"), "SOCKS5 127.0.0.1:55551");

console.log(`\n========================================`);
console.log(`TOTAL TESTS: ${total} | PASSED: ${passed} | FAILED: ${total - passed}`);
if (passed === total) {
  console.log("ALL PAC TESTS PASSED SUCCESSFULLY!");
  process.exit(0);
} else {
  console.error("SOME PAC TESTS FAILED!");
  process.exit(1);
}
