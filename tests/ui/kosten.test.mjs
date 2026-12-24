// Prüft das Kostenmodell (src/kosten-modell.ts):  node tests/ui/kosten.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HOECHSTENS, hochrechnung, JE_PERSON, KURS, monatskosten, PROBE, rechnerUsd, UEBRIG } from "../../src/kosten-modell.ts";

let n = 0;
const pruefe = (was, f) => { f(); n++; void was; };
const groessen = [100, 1_000, 10_000, 100_000, 1_000_000, 5_000_000];
pruefe("Höchstens 3 Cent KI und 60 MB Dateien je kostenlosem Konto – ein Bruchteil der früheren 90 Cent", () => assert.ok((HOECHSTENS.kiUsd + HOECHSTENS.dateienGb * (0.021 + 0.09)) * KURS < 0.05));
pruefe("Ab 10.000 Aktiven kostet ein Mitglied weniger als 3 Cent", () => { for (const a of groessen.slice(2)) assert.ok(hochrechnung(a).jeMitglied < 0.03, `${a}: ${hochrechnung(a).jeMitglied}`); });
pruefe("Am Anfang reichen wenige Abos, bei vielen Mitgliedern unter 1 %", () => { assert.ok(hochrechnung(1_000).abosNoetig <= 20); for (const a of groessen.slice(2)) assert.ok(hochrechnung(a).quoteNoetig < 0.01, String(a)); });
pruefe("Die berechnete Zahl der Abos trägt sich wirklich – eine deutlich kleinere nicht", () => {
  for (const a of groessen) {
    const z = hochrechnung(a), rest = (abos) => abos * JE_PERSON - monatskosten(a, abos).gesamt * KURS;
    assert.ok(rest(z.abosNoetig) >= 0, `${a}`);
    assert.ok(rest(Math.floor(z.abosNoetig * 0.98) - 1) < 0, `${a}: weniger würde auch reichen`);
  }
});
pruefe("Mehr Mitglieder kosten nie weniger, die Summe stimmt, und ohne Mitglieder bleibt nur das Feste", () => {
  let vorher = 0;
  for (const a of groessen) { const k = monatskosten(a, 50), { gesamt, ...teile } = k; assert.ok(gesamt >= vorher); assert.ok(Math.abs(Object.values(teile).reduce((s, x) => s + x, 0) - gesamt) < 1e-6); vorher = gesamt; }
  assert.equal(monatskosten(0).gesamt, 45 + rechnerUsd(0) - 10);
});
pruefe("Die kostenlose KI wächst nie über den Topf hinaus", () => assert.equal(monatskosten(5_000_000, 0).ki, 60));
pruefe("Probezeiten: höchstens 13,5 Cent je Person, gedeckelt, und sie tragen sich ab etwa jeder 46.", () => {
  assert.ok(PROBE.hoechstensUsd * KURS <= 0.135 + 1e-9 && PROBE.schnittUsd < PROBE.hoechstensUsd);
  assert.equal(monatskosten(5_000_000, 0).probe, 90);
  assert.ok(monatskosten(10_000, 0).probe < 90);
  assert.equal(Math.floor(UEBRIG.pole / (PROBE.hoechstensUsd * KURS)), 46);
});
pruefe("Das Modell rechnet mit denselben Beträgen wie die Datenbank", () => {
  const sql = readFileSync(new URL("../../supabase/migrations/077_probezeit_einmal_je_person.sql", import.meta.url), "utf8"), wert = (n) => Number(new RegExp(`'${n}',\\s*([\\d.]+)`).exec(sql)?.[1]);
  assert.equal(wert("ki_probe"), PROBE.hoechstensUsd);
  assert.equal(monatskosten(1e9, 0).probe, wert("ki_probe_tag") * 30);
  assert.ok(Math.abs(monatskosten(1e9, 1000).probe - (wert("ki_probe_tag") + 1000 * wert("ki_probe_je_abo")) * 30) < 1e-6);
});
console.log(`Kosten: ${n} Prüfungen bestanden`);
