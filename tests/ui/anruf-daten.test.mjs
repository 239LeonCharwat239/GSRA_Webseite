// Prüft die Regeln für den Datenkanal der Anrufe (src/anruf-daten.ts):  node --no-warnings tests/ui/anruf-daten.test.mjs
import assert from "node:assert/strict";
import { bremse, gueteklasse, guetesatz, lesen, packen, REAKTION_NAMEN, REAKTIONEN, sprecherWahl, TEXT_HOECHSTENS } from "../../src/anruf-daten.ts";

let n = 0;
const pruefe = (was, f) => { try { f(); n++; } catch (e) { e.message = `${was}: ${e.message}`; throw e; } };

pruefe("Hin und zurück bleibt alles gleich", () => {
  for (const x of [{ art: "reaktion", nr: 0 }, { art: "reaktion", nr: 7 }, { art: "hand", oben: true }, { art: "stand", kamera: false, mikro: true, oben: false }, { art: "text", text: "Box, Box!\nIn zwei Runden." }]) assert.deepEqual(lesen(packen(x)), x);
  assert.equal(REAKTIONEN.length, REAKTION_NAMEN.length);
});
pruefe("Fremdes und Kaputtes zählt nicht", () => {
  for (const x of [null, undefined, 7, {}, new ArrayBuffer(8), "", "x", "null", "[]", "7", '{"a":"r"}', '{"a":"r","n":8}', '{"a":"r","n":-1}', '{"a":"r","n":1.5}', '{"a":"r","n":"<img src=x>"}', '{"a":"r","n":[0]}', '{"a":"h","o":1}', '{"a":"s","k":true,"m":true}', '{"a":"t","t":""}', '{"a":"t","t":"   "}', '{"a":"t","t":{"x":1}}', '{"a":"boese","t":"x"}', '{"__proto__":{"a":"r"},"n":1}', JSON.stringify({ a: "t", t: "x".repeat(3000) })]) assert.equal(lesen(x), null, String(x).slice(0, 40));
});
pruefe("Texte: gekürzt, ohne Steuerzeichen, Schadcode bleibt schlichter Text", () => {
  assert.equal(lesen(packen({ art: "text", text: "a".repeat(2000) })).text.length, TEXT_HOECHSTENS);
  assert.equal(lesen(JSON.stringify({ a: "t", t: "a\u0000b\u202Ec\u2066d\u0007" })).text, "abcd");
  assert.equal(lesen(JSON.stringify({ a: "t", t: "oben\n\n\n\n\nunten" })).text, "oben\n\nunten");
  assert.equal(lesen(JSON.stringify({ a: "t", t: "<img src=x onerror=alert(1)>" })).text, "<img src=x onerror=alert(1)>");
});
pruefe("Bremse: erst der Vorrat, dann nur noch das erlaubte Tempo", () => {
  let t = 0;
  const darf = bremse(5, 2, () => t);
  assert.equal(Array.from({ length: 100 }, darf).filter(Boolean).length, 5);
  t += 1000;
  assert.equal(Array.from({ length: 100 }, darf).filter(Boolean).length, 2);
  t += 3_600_000;
  assert.equal(Array.from({ length: 100 }, darf).filter(Boolean).length, 5, "der Vorrat wächst nicht über die Grenze");
});
pruefe("Verbindung: gut, mittel, schwach – und Sätze ohne Zahlen", () => {
  const gut = { weg: 30, schwanken: 5, verlustHer: 0, verlustHin: 0 };
  assert.equal(gueteklasse(gut), "gut");
  assert.equal(gueteklasse({ ...gut, verlustHin: 0.05 }), "mittel");
  assert.equal(gueteklasse({ ...gut, weg: 320 }), "mittel");
  for (const x of [{ verlustHer: 0.12 }, { verlustHin: 0.12 }, { weg: 700 }, { schwanken: 90 }]) assert.equal(gueteklasse({ ...gut, ...x }), "schwach");
  assert.equal(guetesatz([], 3, true), "");
  assert.match(guetesatz(["Lena"], 1, true), /zu Lena .*Ohne Kamera/);
  assert.match(guetesatz(["Lena", "Tom"], 2, false), /^Deine Verbindung/);
  assert.match(guetesatz(["Lena"], 3, false), /zu Lena/);
  assert.match(guetesatz(["Lena", "Tom"], 3, false), /2 Personen/);
});
pruefe("Sprecher-Ansicht: wechselt erst nach einer Weile, springt nicht hin und her", () => {
  const wahl = sprecherWahl(1000), p = (a, b) => new Map([["a", a], ["b", b]]);
  assert.equal(wahl(p(0, 0), 0), "a");
  assert.equal(wahl(p(0, 0.3), 100), "a");
  assert.equal(wahl(p(0.4, 0), 500), "a", "nur kurz dazwischengerufen");
  assert.equal(wahl(p(0, 0.3), 1200), "a");
  assert.equal(wahl(p(0, 0.3), 2300), "b");
  assert.equal(wahl(p(0, 0), 9000), "b", "in der Stille bleibt, wer zuletzt sprach");
  assert.equal(wahl(new Map([["a", 0]]), 9100), "a", "wer geht, steht nicht mehr vorn");
  assert.equal(wahl(new Map(), 9200), null);
});
console.log(`Anruf-Daten: ${n} Prüfungen bestanden`);
