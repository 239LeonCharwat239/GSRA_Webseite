// Prüft gsraBezahlseite aus supabase-client.js: im Browser und in der neuen App hier öffnen, in älteren App-Fassungen (sie
// können die Bezahlseite nicht anzeigen) im normalen Browser. Start im Hauptordner: node tests/ui/bezahlseite.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const quelle = readFileSync(new URL("../../supabase-client.js", import.meta.url), "utf8");
const von = quelle.indexOf("window.gsraBezahlseite = "), bis = quelle.indexOf("\n};", von) + 3;
assert.ok(von > 0 && bis > von, "gsraBezahlseite in supabase-client.js nicht gefunden");

const ZIEL = "https://checkout.stripe.com/c/pay/cs_test_1#fidkdWxOYHwn%2Fabc";
function oeffnen(url, { webview, kann, rahmen } = {}) {
  const gemeldet = [];
  const window = { location: { href: "" }, showToast: (t) => gemeldet.push(t), setTimeout() {}, addEventListener() {}, chrome: webview ? { webview: {} } : {}, ...(kann ? { gsraAppKann: kann } : {}) };
  window.self = window;
  window.top = rahmen ? {} : window;
  new Function("window", quelle.slice(von, bis))(window);
  const imBrowser = window.gsraBezahlseite(url);
  return [imBrowser, window.location.href, gemeldet.length];
}
const http = ZIEL.replace("https:", "http:");
assert.deepEqual(oeffnen(ZIEL), [false, ZIEL, 0], "normaler Browser: hier");
assert.deepEqual(oeffnen(ZIEL, { webview: true, kann: ["setups", "zahlung"] }), [false, ZIEL, 0], "neue App: hier, Link unverändert");
assert.deepEqual(oeffnen(ZIEL, { webview: true, kann: ["setups", "probe", "anruf", "lack"] }), [true, http, 1], "App bis 30.12.: im Browser, Link vollständig");
assert.deepEqual(oeffnen(ZIEL, { webview: true }), [true, http, 1], "ganz alte App");
assert.deepEqual(oeffnen(ZIEL, { webview: true, rahmen: true }), [false, ZIEL, 0], "eingebettet in eine andere Seite: wie im Browser");
for (const u of ["javascript:alert(1)", "http://boese.example/", "", undefined]) assert.throws(() => oeffnen(u), /Bezahlseite/, String(u));

// Keine Seite öffnet eine Bezahlseite an der gemeinsamen Stelle vorbei
for (const d of ["abo.js", "coaching.js", "marktplatz.js", "src/unterstuetzen.ts"]) {
  const t = readFileSync(new URL(`../../${d}`, import.meta.url), "utf8");
  assert.ok(/\bgsraBezahlseite\b/.test(t), `${d}: Bezahlseite fehlt`);
  assert.ok(!/location\.href = (data|res)\.url|location\.href = await callFunction/.test(t), `${d}: öffnet die Bezahlseite direkt`);
}
console.log("Bezahlseite: 13 Fälle bestanden");
