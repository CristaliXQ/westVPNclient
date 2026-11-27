const fs = require('fs');

const { DEFAULT_CONFIG, extractFlag, cleanServerName, parseSubscriptionText, parseClashYaml } = require('./default_data.js');

const bgCode = fs.readFileSync('./background.js', 'utf8');
const stopIdx = bgCode.indexOf('setInterval(checkServiceHealthAndSync');
const extractCode = `
${bgCode.slice(0, stopIdx)}
global.generatePacScript = generatePacScript;
global.sanitizeDomainRoutes = sanitizeDomainRoutes;
global.ffMainChain = ffMainChain;
global.ffUsChain = ffUsChain;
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
  const ok = String(actual).includes(expectedSnippet);
  if (ok) {
    passed++;
    console.log(`  [PASS] ${testName}`);
  } else {
    console.error(`  [FAIL] ${testName}: expected "${expectedSnippet}", got "${actual}"`);
  }
}

const pacDefault = generatePacScript({ ...DEFAULT_CONFIG });
const evalDefault = createPacEnvironment(pacDefault);

console.log("\n1. Testing Default Mode (v2RayTun model: all except RU & LAN):");
check("Discord main -> PROXY", evalDefault("https://discord.com", "discord.com"), "SOCKS5 127.0.0.1:55551");
check("ChatGPT -> PROXY", evalDefault("https://chatgpt.com", "chatgpt.com"), "SOCKS5 127.0.0.1:55551");
check("Claude AI -> PROXY", evalDefault("https://claude.ai", "claude.ai"), "SOCKS5 127.0.0.1:55551");
check("YouTube main -> PROXY", evalDefault("https://youtube.com", "youtube.com"), "SOCKS5 127.0.0.1:55551");
check("Googlevideo -> PROXY", evalDefault("https://rr1---sn-xxx.googlevideo.com", "rr1---sn-xxx.googlevideo.com"), "SOCKS5 127.0.0.1:55551");
check("Wikipedia -> PROXY", evalDefault("https://wikipedia.org", "wikipedia.org"), "SOCKS5 127.0.0.1:55551");
check("Cloudflare challenges -> PROXY", evalDefault("https://challenges.cloudflare.com", "challenges.cloudflare.com"), "SOCKS5 127.0.0.1:55551");
check("Gemini Google -> US 55553", evalDefault("https://gemini.google.com", "gemini.google.com"), "SOCKS5 127.0.0.1:55553");
check("AI Studio -> US 55553", evalDefault("https://aistudio.google.com", "aistudio.google.com"), "SOCKS5 127.0.0.1:55553");
check("Gosuslugi -> DIRECT", evalDefault("https://gosuslugi.ru", "gosuslugi.ru"), "DIRECT");
check("Sberbank -> DIRECT", evalDefault("https://www.sberbank.ru", "www.sberbank.ru"), "DIRECT");
check("T-Bank -> DIRECT", evalDefault("https://tbank.ru", "tbank.ru"), "DIRECT");
check("Alfa-Bank -> DIRECT", evalDefault("https://alfabank.ru", "alfabank.ru"), "DIRECT");
check("VTB -> DIRECT", evalDefault("https://online.vtb.ru", "online.vtb.ru"), "DIRECT");
check("Yandex -> DIRECT", evalDefault("https://yandex.ru", "yandex.ru"), "DIRECT");
check("VK -> DIRECT", evalDefault("https://vk.com", "vk.com"), "DIRECT");
check("Ozon -> DIRECT", evalDefault("https://www.ozon.ru", "www.ozon.ru"), "DIRECT");
check("Wildberries -> DIRECT", evalDefault("https://www.wildberries.ru", "www.wildberries.ru"), "DIRECT");
check("Random .ru gov/edu -> DIRECT", evalDefault("https://custom-site.ru", "custom-site.ru"), "DIRECT");
check("Explicit syntaxclient.ru -> PROXY", evalDefault("https://syntaxclient.ru", "syntaxclient.ru"), "SOCKS5 127.0.0.1:55551");
check("FunPay -> DIRECT", evalDefault("https://funpay.com", "funpay.com"), "DIRECT");
check("localhost -> DIRECT", evalDefault("http://localhost:3000", "localhost"), "DIRECT");
check("127.0.0.1 -> DIRECT", evalDefault("http://127.0.0.1:8080", "127.0.0.1"), "DIRECT");
check("192.168.1.1 -> DIRECT", evalDefault("http://192.168.1.1", "192.168.1.1"), "DIRECT");
check("IPv6 loopback [::1] -> DIRECT", evalDefault("http://[::1]:8080", "[::1]"), "DIRECT");
check("Plain intranet -> DIRECT", evalDefault("http://intranet/page", "intranet"), "DIRECT");

console.log("\n2. Testing Smart List Mode (whitelist only):");
const pacSmart = generatePacScript({ ...DEFAULT_CONFIG, mode: 'smart' });
const evalSmart = createPacEnvironment(pacSmart);
check("Discord in smart -> PROXY", evalSmart("https://discord.com", "discord.com"), "SOCKS5 127.0.0.1:55551");
check("YouTube in smart -> PROXY", evalSmart("https://youtube.com", "youtube.com"), "SOCKS5 127.0.0.1:55551");
check("Unknown site in smart -> DIRECT", evalSmart("https://example.org", "example.org"), "DIRECT");
check("Spoof nodiscord.com in smart -> DIRECT", evalSmart("https://nodiscord.com", "nodiscord.com"), "DIRECT");

console.log("\n3. Testing sanitizeDomainRoutes & isolation:");
const sane = sanitizeDomainRoutes({ "about": "direct", "youtube.com": "direct", "example.com": "srv_1" });
check("Junk key dropped", String(sane.routes.about === undefined), "true");
check("YouTube direct lock dropped", String(sane.routes["youtube.com"] === undefined), "true");
check("Valid custom route kept", sane.routes["example.com"], "srv_1");
check("Clean PC DEFAULT_CONFIG has empty subscriptionUrl", String(DEFAULT_CONFIG.subscriptionUrl === ""), "true");
check("ffMainChain ends with null (blocks system proxy failover)", String(ffMainChain({ proxyPort: 55551, httpPort: 55552, httpFallback: true }).slice(-1)[0] === null), "true");
check("ffUsChain ends with null (blocks system proxy failover)", String(ffUsChain({ proxyPort: 55551, httpPort: 55552, usPort: 55553, httpFallback: true }).slice(-1)[0] === null), "true");

console.log("\n4. Testing Flag & Subscription Parsers:");
check("extractFlag BG", extractFlag("🇧🇬 Bulgaria | TCP", "1.2.3.4"), "🇧🇬");
check("extractFlag EE by word", extractFlag("Estonia Node", "1.2.3.4"), "🇪🇪");
check("cleanServerName strips flag cleanly", cleanServerName("🇧🇬 🤖 Bulgaria | TCP"), "Bulgaria | TCP");
const clashFlow = parseClashYaml("proxies:\n  - {name: 🇩🇪 DE Flow, type: vless, server: 1.2.3.4, port: 443, uuid: abc, tls: true, network: ws}\n");
check("Clash flow-style YAML parsed", String(clashFlow.length), "1");
const rawParsed = parseSubscriptionText("vless://uuid@5.6.7.8:443?security=reality&sni=example.com#🇫🇮%20FI%20Node\nhy2://pass@9.9.9.9:443?sni=hy.com#🇩🇪%20DE%20Hy2");
check("Multi-line raw subscription parsed (2 nodes)", String(rawParsed.servers.length), "2");

total++;
if (!pacDefault.includes("10808") && !pacDefault.includes("10809") && !pacDefault.includes("2080") && !pacDefault.includes("7890")) {
  passed++;
  console.log("  [PASS] PAC contains no external fallback ports");
} else {
  console.error("  [FAIL] PAC leaked external fallback ports");
}

console.log(`\nTOTAL TESTS: ${total} | PASSED: ${passed} | FAILED: ${total - passed}`);
process.exit(passed === total ? 0 : 1);
