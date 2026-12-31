// Prüft das Kostenmodell (src/kosten-modell.ts):  node tests/ui/kosten.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ABOS, einnahmen, FAELLE, HOECHSTENS, hochrechnung, JE_PERSON, KURS, monatskosten, PROBE, rechnerUsd, UEBRIG } from "../../src/kosten-modell.ts";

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
pruefe("Einnahmen: Anteile ergeben zusammen 100 %, schlecht < realistisch < gut, Umsatz größer als das, was bleibt", () => {
  for (const f of Object.values(FAELLE)) assert.ok(Math.abs(Object.values(f.teile).reduce((s, x) => s + x, 0) - 1) < 1e-9, f.name);
  for (const a of groessen.slice(1)) for (const plus of [false, true]) {
    const [s, r, g] = ["schlecht", "realistisch", "gut"].map((f) => einnahmen(a, f, plus));
    assert.ok(s.uebrig < r.uebrig && r.uebrig < g.uebrig, String(a));
    for (const e of [s, r, g]) assert.ok(e.umsatz > e.ausAbos && e.ausAbos > 0 && e.abos <= e.zahlende);
  }
});
pruefe("Ab 10.000 Aktiven trägt sich die Seite auch im schlechten Fall; Plus bringt nie weniger", () => {
  for (const a of groessen.slice(2)) { assert.ok(einnahmen(a, "schlecht").uebrig > 0, String(a)); for (const f of Object.keys(FAELLE)) assert.ok(einnahmen(a, f, true).uebrig >= einnahmen(a, f, false).uebrig, f); }
});
pruefe("Ein Monat von Hand nachgerechnet: 1.000 Aktive, realistisch, mit Plus", () => {
  const e = einnahmen(1000, "realistisch"), von = 21 * 6.27 + 0.9 * 27.78 + 3 * 8.97 + 0.3 * 39.85;
  assert.ok(Math.abs(e.ausAbos - von) < 1e-6 && Math.abs(e.umsatz - (21 * 8.99 + 0.9 * 39.99 + 3 * 12.99 + 0.3 * 59.99)) < 1e-6 && Math.abs(e.abos - 25.2) < 1e-9);
});
pruefe("Kein Abo macht Verlust, auch wenn jemand alles ausreizt", () => { for (const a of Object.values(ABOS)) assert.ok(a.teuerster > 0.35 * a.preis && a.teuerster < a.typisch, a.name); });
console.log(`Kosten: ${n} Prüfungen bestanden`);
