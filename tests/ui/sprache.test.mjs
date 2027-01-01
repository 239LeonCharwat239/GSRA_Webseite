// Übersetzer und Wortlisten (src/sprache.ts, src/sprache/en/*.json). Aufruf: node --test tests/ui/sprache.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { Uebersetzer, zahlenUmstellen } from "../../src/sprache.ts";

const ORDNER = new URL("../../src/sprache/en/", import.meta.url);
const listen = readdirSync(ORDNER).filter((n) => n.endsWith(".json")).map((n) => [n, JSON.parse(readFileSync(new URL(n, ORDNER), "utf8"))]);

test("Zahlen: Komma wird Punkt, Aufzählungen bleiben", () => {
  assert.equal(zahlenUmstellen("12,5 l in 1:23,456"), "12.5 l in 1:23.456");
  assert.equal(zahlenUmstellen("Runden 1,2,3"), "Runden 1,2,3");
});

test("Übersetzer: genaue Texte, Muster, Zusammengesetztes, Unbekanntes", () => {
  const u = new Uebersetzer();
  u.dazu({ Runde: "Lap", "Noch {0} Plätze": "{0} spots left", "Frist endet in {0}": "Deadline in {0}", "{0} Tagen": "{0} days", Reserviert: "Reserved", "{0} von {1} geschafft": "{1} in total, {0} done", "{0} {1}": "FALSCH" });
  assert.equal(u.text("Runde"), "Lap");
  assert.equal(u.text("  Runde\n"), "  Lap\n", "Leerraum am Rand bleibt");
  assert.equal(u.text("Noch 3 Plätze"), "3 spots left");
  assert.equal(u.text("Frist endet in 3 Tagen"), "Deadline in 3 days", "auch Eingesetztes wird übersetzt");
  assert.equal(u.text("Reserviert · Noch 2 Plätze"), "Reserved · 2 spots left");
  assert.equal(u.text("2 von 5 geschafft"), "5 in total, 2 done", "Reihenfolge darf wechseln");
  assert.equal(u.text("Max Muster"), null, "Namen bleiben: reine Platzhalter-Muster zählen nicht");
  u.dazu({ "{0} und {1}": "{0} and {1}", Gas: "Throttle", Bremse: "Brake" });
  assert.equal(u.text("Gas und Bremse"), "Throttle and Brake");
  assert.equal(u.text("3 und 4"), "3 and 4");
  assert.equal(u.text("Aluprofil-Rig mit Sitz und Monitorhalter"), null, "Was Nutzer schreiben, wird nicht halb übersetzt");
  assert.equal(u.text("<img src=x onerror=alert(1)>"), null);
});

test("Wortlisten: gleiche Platzhalter, kein HTML, nichts Leeres", () => {
  const zahlen = (s) => [...new Set(s.match(/\{\d+\}/g) ?? [])].sort().join();
  const fehler = [];
  for (const [n, woerter] of listen) for (const [de, en] of Object.entries(woerter)) {
    if (typeof en !== "string" || (!en.trim() && de.trim())) fehler.push(`${n} leer: ${de}`);
    else if (zahlen(de) !== zahlen(en)) fehler.push(`${n} Platzhalter: ${de} → ${en}`);
    else if (/<\/?[a-z][^>]*>/i.test(en) && !/<\/?[a-z][^>]*>/i.test(de)) fehler.push(`${n} HTML: ${en}`);
  }
  assert.deepEqual(fehler.slice(0, 20), []);
});

test("Wortlisten: keine deutschen Reste in den Übersetzungen", () => {
  const rest = [];
  for (const [n, woerter] of listen) for (const [de, en] of Object.entries(woerter)) {
    if (de !== en && /\b(?:und|oder|nicht|wird|werden|für|deine?|eine[rnms]?)\b/.test(en)) rest.push(`${n}: ${en.slice(0, 100)}`);
  }
  assert.deepEqual(rest.slice(0, 20), []);
});
