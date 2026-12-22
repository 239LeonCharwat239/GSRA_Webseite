// Fahrlinie, Strecke und Unter-/Übersteuern aus den Fahrdaten – geprüft gegen eine simulierte Runde, deren wahre Linie
// bekannt ist (Fund 21.12., Lédenon: „ganz rechts gefahren, angezeigt wird ganz links“).
import { test } from "node:test";
import assert from "node:assert/strict";
import { RASTER } from "../src/analyse.ts";
import { fahrspurBerechnen } from "../src/fahrspur.ts";
import { balance, balanceStaerke } from "../src/fahrverhalten.ts";
import { abstandZusammensetzen, linieNeben, mitMessung, streckeAusRunden } from "../src/strecke-aus-runden.ts";
import { rennlinie, rundeSimulieren, streckeSimulieren } from "../werkzeuge/runde-simulieren.ts";
import type { Flaeche, Punkt } from "../src/runden.ts";

const w = streckeSimulieren();
const L = w.laengeM;
const buckel = (mitte: number, breitM: number, hoehe: number) => (a: number) => hoehe * Math.exp(-((((a - mitte) * L) / breitM) ** 2));
const kurven: number[] = [];
for (let i = 5; i < L - 5; i++) {
  if (Math.abs(w.k[i]) > 0.008 && Math.abs(w.k[i]) >= Math.abs(w.k[i - 1]) && Math.abs(w.k[i]) > Math.abs(w.k[i + 1])) kurven.push(i / L);
}
const quantil = (x: number[], q: number) => [...x].sort((a, b) => a - b)[Math.min(x.length - 1, Math.floor(x.length * q))];

function runden(anzahl: number, ohneMessung: boolean) {
  return Array.from({ length: anzahl }, (_, i) => {
    const wahr = rennlinie(w, 3.6 + (i % 3) * 0.3);
    const r = rundeSimulieren(w, { linie: wahr, ohneMessung }, i + 1);
    const flaechen: Flaeche[] = [];
    let an: Flaeche | null = null;
    for (let j = 0; j <= 2000; j++) {
      const a = j / 2000, drauf = Math.abs(wahr(a)) > 3.4;
      if (drauf && !an) an = { art: "randstein", von: a, bis: a };
      if (an) {
        if (drauf) an.bis = a;
        else {
          flaechen.push(an);
          an = null;
        }
      }
    }
    return { punkte: r.punkte, gueltig: true, flaechen, wahr };
  });
}

test("Fahrlinie gemessen: auf Dezimeter genau, richtige Seite, keine Schlangenlinie", () => {
  const rs = runden(4, false);
  assert.ok(rs.every((r) => mitMessung(r.punkte)));
  const e = streckeAusRunden("x", rs, L)!;
  assert.ok(e, "Strecke gerechnet");
  assert.deepEqual(e.profil.ausRunden, { gemessen: 4, mitHoehe: true });
  for (const r of rs) {
    const a = e.abstand.get(r)!;
    assert.equal(a.length, RASTER + 1);
    // die Mitte der Strecke ist frei wählbar: verglichen wird zwischen den Runden und gegen die Randsteine
    const fehler: number[] = [];
    for (let i = 0; i <= RASTER; i++) fehler.push(Math.abs(a[i] - e.abstand.get(rs[0])![i] - (r.wahr(i / RASTER) - rs[0].wahr(i / RASTER))));
    assert.ok(quantil(fehler, 0.5) < 0.15 && quantil(fehler, 0.95) < 0.5, `Abstand der Runden: Median ${quantil(fehler, 0.5).toFixed(2)} m, 95 % ${quantil(fehler, 0.95).toFixed(2)} m`);
    // Schlangenlinie: von Stelle zu Stelle springt der Abstand nie
    let sprung = 0;
    for (let i = 1; i <= RASTER; i++) sprung = Math.max(sprung, Math.abs(a[i] - a[i - 1]));
    assert.ok(sprung < 0.8, `größter Sprung ${sprung.toFixed(2)} m je Stelle`);
  }
});

test("Fahrlinie: Seite stimmt am Rundenanfang wie in den Kurven – auch bei älteren Runden ohne Messung", () => {
  for (const ohne of [false, true]) {
    const rs = runden(6, ohne);
    const s = fahrspurBerechnen(rs.map((r) => r.punkte), L)!;
    assert.ok(s, "gerechnet");
    const e = streckeAusRunden("x", rs, L)!;
    let richtig = 0, alle = 0;
    for (const r of rs) {
      const a = e.abstand.get(r)!;
      for (let i = 0; i <= RASTER; i++) {
        const wahr = r.wahr(i / RASTER);
        if (Math.abs(wahr) < 2.5) continue;
        alle++;
        if (Math.sign(a[i]) === Math.sign(wahr)) richtig++;
      }
    }
    assert.ok(alle > 500 && richtig / alle > 0.97, `${ohne ? "ohne" : "mit"} Messung: Seite in ${((richtig / alle) * 100).toFixed(1)} % richtig`);
    // „neben der Mitte“ in der Karte: + = rechts der Fahrtrichtung
    const l = linieNeben(e.profil, e.abstand.get(rs[0])!);
    assert.equal(l.length, (RASTER + 1) * 3);
    assert.ok(l.every(Number.isFinite));
  }
});

test("Strecke aus Runden: echte Breite statt 12 m, Randsteine auf der richtigen Seite", () => {
  const rs = runden(8, false);
  const p = streckeAusRunden("x", rs, L)!.profil;
  assert.ok(p.breite > 7 && p.breite < 10.5, `Breite ${p.breite.toFixed(1)} m`);
  assert.ok(p.flaechen.length >= 6);
  for (const f of p.flaechen) assert.equal(f.seite, Math.sign(rs[2].wahr((f.von + f.bis) / 2)), `Randstein bei ${(f.von * 100).toFixed(1)} %`);
  assert.ok(p.seiten!.r.every((v) => v > 2 && v < 12) && p.seiten!.l.every((v) => v > 2 && v < 12));
});

test("Unter- und Übersteuern: genau in den Kurven gefunden, in denen es eingebaut ist – sonst nirgends", () => {
  for (const ohneMessung of [false, true]) {
    const r = rundeSimulieren(w, { linie: rennlinie(w), ohneMessung, rutschen: buckel(kurven[2], 15, 0.09), schieben: buckel(kurven[5], 18, 0.08) }, 3);
    const b = balance(r.punkte)!;
    assert.ok(b);
    assert.equal(b.gemessen, !ohneMessung);
    let heck = 0, front = 0, falsch = 0;
    for (let i = 0; i <= RASTER; i++) {
      const s = balanceStaerke(b.grad[i]), a = i / RASTER;
      if (s <= 0.15) continue;
      if (Math.abs(a - kurven[2]) * L < 40 && b.grad[i] > 0) heck++;
      else if (Math.abs(a - kurven[5]) * L < 45 && b.grad[i] < 0) front++;
      else falsch++;
    }
    assert.ok(heck >= 3, `Übersteuern gefunden (${heck})`);
    assert.ok(front >= 3, `Untersteuern gefunden (${front})`);
    assert.equal(falsch, 0, "keine Falschmeldung");
    assert.ok(b.grad.every(Number.isFinite) && b.schwimm.every(Number.isFinite));
  }
});

test("Unter-/Übersteuern: Schwelle, Vorzeichen und saubere Runde", () => {
  assert.equal(balanceStaerke(0), 0);
  assert.equal(balanceStaerke(1), 0);
  assert.equal(balanceStaerke(-1), 0);
  assert.ok(balanceStaerke(3) > 0.2 && balanceStaerke(-3) > 0.2);
  assert.equal(balanceStaerke(30), 1);
  assert.equal(balanceStaerke(-30), 1);
  const sauber = balance(rundeSimulieren(w, { linie: rennlinie(w) }, 5).punkte)!;
  assert.ok(sauber.grad.every((g) => balanceStaerke(g) < 0.15), "saubere Runde: nichts gemeldet");
});

test("Kaputte Runden: lieber keine Linie als eine falsche", () => {
  const gut = runden(1, false)[0];
  assert.equal(streckeAusRunden("x", [], L), null);
  assert.equal(streckeAusRunden("x", [{ punkte: [], gueltig: true }], L), null);
  assert.equal(balance([]), null);
  assert.equal(balance(gut.punkte.map((p) => ({ ...p, l: 0 }))), null, "ohne Lenkung");
  assert.equal(balance(gut.punkte.map((p) => ({ ...p, r: Number.NaN }))), null, "ohne Richtung");
  const ohneRichtung = { punkte: gut.punkte.map((p) => ({ ...p, r: Number.NaN })), gueltig: true };
  assert.equal(streckeAusRunden("x", [ohneRichtung], L), null);
  // eine kaputte Runde zwischen guten: die guten bleiben, die kaputte bekommt keine Linie
  const mitLuecke: { punkte: Punkt[]; gueltig: boolean } = { punkte: gut.punkte.filter((p) => p.a < 0.3 || p.a > 0.55), gueltig: true };
  const e = streckeAusRunden<{ punkte: Punkt[]; gueltig: boolean }>("x", [gut, mitLuecke], L)!;
  assert.ok(e.abstand.has(gut));
  assert.ok(!e.abstand.has(mitLuecke), "Runde mit Lücke: keine erfundene Linie");
  // unsinnige Flächen (auch aus fremden, geteilten Runden) stören nicht
  const schad = { ...gut, flaechen: [{ art: "randstein" as const, von: Number.NaN, bis: 0.2 }, { art: "neben" as const, von: -5, bis: 1e9 }, { art: "randstein" as const, von: 0.3, bis: 0.1 }] };
  const f = streckeAusRunden("x", [schad], L)!;
  assert.ok(f.profil.x.every(Number.isFinite) && f.profil.seiten!.r.every(Number.isFinite));
});

test("Zusammengesetzte Bestrunde: Linie aus den Quellrunden, an den Nahtstellen ohne Sprung", () => {
  const a = new Float64Array(RASTER + 1).fill(-3), b = new Float64Array(RASTER + 1).fill(3);
  const z = abstandZusammensetzen([{ von: 0, bis: 500, quelle: 0 }, { von: 500, bis: RASTER, quelle: 1 }], [a, b])!;
  assert.ok(z);
  assert.ok(Math.abs(z[200] + 3) < 1e-9 && Math.abs(z[800] - 3) < 1e-9);
  for (let i = 1; i <= RASTER; i++) assert.ok(Math.abs(z[i] - z[i - 1]) < 0.8, `Naht bei ${i}`);
  assert.equal(abstandZusammensetzen([{ von: 0, bis: RASTER, quelle: 0 }], [undefined]), null, "Quelle ohne Linie");
});
