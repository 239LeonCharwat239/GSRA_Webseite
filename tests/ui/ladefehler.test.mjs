// Wie es ohne Internet in der App weitergeht, prüft tests/web/offline-pruefung.js. Hier gilt: normaler Browser.
// Prüft die Ladewacht aus supabase-client.js ohne Browser: Lesen wird bei Ausfall einmal wiederholt, danach erscheint genau
// ein Hinweis; Schreiben wird nie wiederholt. Start im Hauptordner: node tests/ui/ladefehler.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const quelle = readFileSync(new URL("../../supabase-client.js", import.meta.url), "utf8");
const von = quelle.indexOf("const gsraLadeWacht"), bis = quelle.indexOf("if (window.supabase && typeof");
assert.ok(von > 0 && bis > von, "Ladewacht in supabase-client.js nicht gefunden");

/** Seite aufbauen; antworten = Status je Aufruf oder ein Fehler */
function seite(antworten, { spaeter = 0 } = {}) {
  const aufrufe = [], boxen = [], hoerer = {};
  const element = () => ({ append(...k) { this.kinder = k; }, setAttribute() {}, addEventListener() {}, remove() {} });
  const window = { addEventListener: (n, f) => { hoerer[n] = f; } };
  const document = { body: { append: (b) => boxen.push(b) }, createElement: element };
  let jetzt = 1000;
  const fetch = async (ziel, o) => {
    aufrufe.push([o?.method ?? "GET", String(ziel)]);
    const a = antworten[Math.min(aufrufe.length, antworten.length) - 1];
    if (a instanceof Error) throw a;
    return new Response(a === 204 ? null : "[]", { status: a });
  };
  const gsraOffline = { an: false, lesend: () => false, ohneNetz: () => false };
  const wacht = new Function("window", "document", "location", "fetch", "setTimeout", "Date", "gsraOffline", quelle.slice(von, bis) + "; return gsraLadeWacht;")(
    window, document, { reload() {} }, fetch, (f) => f(), { now: () => jetzt }, gsraOffline);
  jetzt += spaeter;
  return { wacht, aufrufe, boxen, hoerer };
}
const LESEN = "https://x.supabase.co/rest/v1/setups?select=*", RPC = "https://x.supabase.co/rest/v1/rpc/my_setups", netz = new TypeError("Failed to fetch");
const post = { method: "POST", body: "{}" };
const faelle = [
  ["alles gut: ein Aufruf, kein Hinweis", [200], LESEN, {}, 1, 0],
  ["leere Liste ist kein Fehler", [200], LESEN, { method: "GET" }, 1, 0],
  ["kurzer Ausfall: zweiter Versuch klappt", [503, 200], LESEN, {}, 2, 0],
  ["Verbindung kurz weg: zweiter Versuch klappt", [netz, 200], LESEN, {}, 2, 0],
  ["Zählen (HEAD) ebenso", [netz, 200], LESEN, { method: "HEAD" }, 2, 0],
  ["Ausfall bleibt: Hinweis", [503, 503], LESEN, {}, 2, 1],
  ["Verbindung bleibt weg: Hinweis und Fehler", [netz, netz], LESEN, {}, 2, 1, true],
  ["Serverfehler 500: Hinweis ohne Wiederholung", [500], LESEN, {}, 1, 1],
  ["nicht erlaubt oder fehlende Tabelle: kein Hinweis", [404], LESEN, {}, 1, 0],
  ["Schreiben wird nie wiederholt", [503], LESEN, post, 1, 0],
  ["Löschen wird nie wiederholt", [netz], LESEN, { method: "DELETE" }, 1, 0, true],
  ["Funktion beim Aufbau: Hinweis, keine Wiederholung", [netz], RPC, post, 1, 1, true],
  ["Fehlerprotokoll meldet sich nicht selbst", [netz], RPC.replace("my_setups", "log_client_error"), post, 1, 0, true],
  ["Anmeldung und Dateien bleiben unberührt", [503], "https://x.supabase.co/auth/v1/user", {}, 1, 0],
  ["abgebrochen ist kein Fehler", [Object.assign(new Error("aborted"), { name: "AbortError" })], LESEN, {}, 1, 0, true],
];
for (const [name, antworten, ziel, o, aufrufe, hinweise, wirft] of faelle) {
  const s = seite(antworten);
  const p = s.wacht(ziel, o);
  if (wirft) await assert.rejects(p, undefined, name); else await p;
  assert.equal(s.aufrufe.length, aufrufe, name);
  assert.equal(s.boxen.length, hinweise, name);
}
// höchstens ein Hinweis je Seite, keiner beim Verlassen, Funktionen später nicht mehr
const viele = seite([500]);
await Promise.all([viele.wacht(LESEN), viele.wacht(LESEN), viele.wacht(LESEN)]);
assert.equal(viele.boxen.length, 1);
const weg = seite([netz]);
weg.hoerer.pagehide();
await assert.rejects(weg.wacht(LESEN));
assert.deepEqual([weg.boxen.length, weg.aufrufe.length], [0, 1]);
const spaet = seite([500], { spaeter: 60_000 });
await spaet.wacht(RPC, post);
assert.equal(spaet.boxen.length, 0);
console.log(`Ladefehler: ${faelle.length + 3} Fälle bestanden`);
