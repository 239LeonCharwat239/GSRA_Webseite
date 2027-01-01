// Funktöne: einer, sobald das Mikrofon zuhört, einer, sobald es nicht mehr zuhört – egal, wie die Frage endet
import test from "node:test";
import assert from "node:assert/strict";
import { ABSTAND_MS, mikroToene } from "../src/mikroton.ts";

/** Meldungen mit Zeitpunkt (ms) abspielen; zurück kommt, was wann zu hören war */
function ablauf(meldungen: Array<[number, string]>): string[] {
  let jetzt = 0;
  const gespielt: string[] = [], spaeter: Array<[number, () => void]> = [];
  const melden = mikroToene((a) => gespielt.push(`${a}@${jetzt}`), () => jetzt, (f, ms) => spaeter.push([jetzt + ms, f]));
  const bis = (t: number) => { for (const s of spaeter.splice(0).sort((a, b) => a[0] - b[0])) if (s[0] <= t) { jetzt = s[0]; s[1](); } else spaeter.push(s); jetzt = t; };
  for (const [t, m] of meldungen) { bis(t); melden(m); }
  bis(1e9);
  return gespielt;
}

test("Taste halten: Ton beim Zuhören, Ton genau beim Loslassen", () => {
  assert.deepEqual(ablauf([[0, "hoert"], [2000, "zu"], [2050, "erkennt"], [2600, "text"]]), ["an@0", "aus@2000"]);
});
test("auch ohne erkannte Frage kommt der zweite Ton", () => {
  for (const ende of ["leer", "fehler", "erkennt", "text", "zu"]) assert.deepEqual(ablauf([[0, "hoert"], [900, ende]]), ["an@0", "aus@900"], ende);
});
test("„Hey Kim“: einmal an, nach der Frage aus", () => {
  assert.deepEqual(ablauf([[0, "signal"], [1, "hoert"], [3000, "zu"], [3001, "text"]]), ["an@0", "aus@3000"]);
  assert.deepEqual(ablauf([[0, "signal"], [1, "hoert"], [8000, "zu"], [8001, "leer"]]), ["an@0", "aus@8000"]);
  assert.deepEqual(ablauf([[0, "signal"], [1, "zu"], [2, "text"]]), ["an@0", `aus@${ABSTAND_MS}`]);
});
test("kurz getippt: beide Töne bleiben getrennt; gleich noch einmal gedrückt gewinnt der neue", () => {
  assert.deepEqual(ablauf([[0, "hoert"], [80, "zu"]]), ["an@0", `aus@${ABSTAND_MS}`]);
  assert.deepEqual(ablauf([[0, "hoert"], [80, "zu"], [200, "hoert"], [1500, "zu"]]), ["an@0", "an@200", "aus@1500"]);
});
test("nichts ohne Grund: Meldungen ohne offenes Mikrofon bleiben still", () => {
  assert.deepEqual(ablauf([[0, "dauerhaft"], [10, "gehoert"], [20, "fehler"], [30, "leer"], [40, "text"]]), []);
});
