// Fahrlinie, Strecke und Unter-/Übersteuern aus den Fahrdaten – geprüft gegen eine simulierte Runde, deren wahre Linie
// bekannt ist (Fund 21.12., Lédenon: „ganz rechts gefahren, angezeigt wird ganz links“).
import { test } from "node:test";
import assert from "node:assert/strict";
import { abtasten, kurvenFinden, RASTER } from "../src/analyse.ts";
import { fahrspurBerechnen } from "../src/fahrspur.ts";
import { balance, balanceStaerke, fahrverhalten } from "../src/fahrverhalten.ts";
import { abstandZusammensetzen, linieNeben, mitMessung, streckeAusRunden } from "../src/strecke-aus-runden.ts";
import { abstandZurIdeallinie, asphaltProfil, ideallinie, linientreue, rundesteLinie, treueSatz } from "../src/ideallinie.ts";
import { rennlinie, rundeSimulieren, streckeSimulieren, zaehllinieSimulieren } from "../werkzeuge/runde-simulieren.ts";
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

// Wie in Wirklichkeit (Fund 22.12.): iRacing zählt entlang einer Rennlinie, nicht entlang der Mitte. Wahre Mitte, 10 m
// Asphalt und die Lage des Autos sind bekannt. Die Zähllinie ist wie in Monza und Oschersleben gemessen: außen, innen,
// außen – hier absichtlich mit anderer Ausnutzung (3,3 m) und welliger, als die Rechnung annimmt.
const lageRoh = rundesteLinie(Float64Array.from({ length: 1001 }, (_, i) => w.x[Math.round((i / 1000) * L)]), Float64Array.from({ length: 1001 }, (_, i) => w.y[Math.round((i / 1000) * L)]), 3.3)!;
const lageBei = (a: number) => { const s = (((a % 1) + 1) % 1) * 1000, i = Math.floor(s); return lageRoh[i] + (lageRoh[Math.min(1000, i + 1)] - lageRoh[i]) * (s - i) + 0.4 * Math.sin(2 * Math.PI * 5 * a); };
const wahr = zaehllinieSimulieren(w, lageBei), LZ = wahr.laengeM;
function echteRunden(anzahl: number) {
  return Array.from({ length: anzahl }, (_, i) => {
    const neben = (a: number) => 0.55 * Math.sin(2 * Math.PI * (a * 3 + i * 0.37)) + ((i % 3) - 1) * 0.25;
    const punkte = rundeSimulieren(wahr, { linie: neben }, i + 1).punkte, lage = (a: number) => wahr.lage(a) + neben(a), flaechen: Flaeche[] = [];
    let an: Flaeche | null = null;
    for (let j = 0; j <= 2000; j++) {
      const a = j / 2000;
      if (Math.abs(lage(a)) > 4) {
        an ??= { art: "randstein", von: a, bis: a };
        an.bis = a;
      } else if (an) {
        flaechen.push(an);
        an = null;
      }
    }
    return { punkte, gueltig: true, flaechen, neben, lage };
  });
}

test("Asphalt um die echte Mitte: Zähllinie ist eine Rennlinie, Auto am Rand steht auch am Rand, Randsteine richtig herum", () => {
  const rs = echteRunden(8), e = streckeAusRunden("x", rs, LZ)!, p = e.profil;
  assert.ok(p.zaehllinie && p.versatz, "Zähllinie gemerkt");
  // Verschiebung der Rechnung gegenüber der Wahrheit herausnehmen (Anfang liegt beliebig)
  const fehler = (x: ArrayLike<number>, y: ArrayLike<number>) => {
    let dx = 0, dy = 0;
    for (let i = 0; i < RASTER; i++) { const j = Math.round((i / RASTER) * LZ); dx += (wahr.x[j] - p.zaehllinie!.x[i]) / RASTER; dy += (wahr.y[j] - p.zaehllinie!.y[i]) / RASTER; }
    const d: number[] = [];
    for (let i = 0; i < RASTER; i++) {
      const j = Math.round((i / RASTER) * LZ), h = wahr.h[j];
      d.push(Math.abs((x[i] + dx - wahr.mitteX[j]) * Math.cos(h) - (y[i] + dy - wahr.mitteY[j]) * Math.sin(h)));
    }
    return d.reduce((s, v) => s + v, 0) / d.length;
  };
  const vorher = fehler(p.zaehllinie!.x, p.zaehllinie!.y), nachher = fehler(p.x, p.y);
  assert.ok(nachher < 1.6 && nachher < vorher * 0.65, `Mitte im Schnitt ${nachher.toFixed(2)} m daneben, mit der Zähllinie als Mitte ${vorher.toFixed(2)} m`);
  // ganz am Rand gefahren → in der Anzeige auf derselben Seite, nah am Rand (das war der Fehler)
  let amRand = 0, richtig = 0, seite = 0, frueher = 0;
  for (const r of rs) {
    const a = e.abstand.get(r)!;
    for (let i = 0; i <= RASTER; i++) {
      const echt = r.lage(i / RASTER);
      if (Math.abs(echt) < 3) continue;
      const jetzt = (a[i] + p.versatz![i]) * Math.sign(echt);
      amRand++;
      if (jetzt > 0) seite++;
      if (jetzt > 1.5) richtig++;
      if (a[i] * Math.sign(echt) > 1.5) frueher++;
    }
  }
  const proz = (x: number) => Math.round((x / amRand) * 100);
  assert.ok(amRand > 400 && proz(seite) >= 90 && proz(richtig) >= 85 && proz(frueher) < 20, `am Rand (${amRand} Stellen): richtige Seite ${proz(seite)} %, deutlich außen ${proz(richtig)} %, früher ${proz(frueher)} %`);
  assert.ok(p.flaechen.length >= 4, `${p.flaechen.length} Randsteine`);
  const falsch = p.flaechen.filter((f) => f.seite !== Math.sign(wahr.lage((f.von + f.bis) / 2)));
  assert.equal(falsch.length, 0, `Randsteine auf der falschen Seite: ${JSON.stringify(falsch)}`);
  assert.ok(p.breite > 8 && p.breite < 12, `Breite ${p.breite.toFixed(1)} m statt 10 m`);
  assert.ok(p.seiten!.r.every((v) => v > 3 && v < 8) && p.seiten!.l.every((v) => v > 3 && v < 8));
  // die Linie einer Runde liegt überall auf dem gezeigten Asphalt
  const l = abstandZurIdeallinie(p, linieNeben(p, e.abstand.get(rs[0])!))!;
  for (let i = 0; i <= RASTER; i++) assert.ok(l[i] + p.versatz![i] < p.seiten!.r[i] && -l[i] - p.versatz![i] < p.seiten!.l[i], `Stelle ${i} neben dem Asphalt`);
});

test("Gespeichertes und geteiltes Profil: für die Anzeige um die echte Mitte gelegt, gespeichert bleibt die Zähllinie", () => {
  const e = streckeAusRunden("x", echteRunden(4), LZ)!, z = e.profil.zaehllinie!;
  const alt = {
    strecke: "x", datum: "2026-12-10T10:00:00Z", ursprung: { lat: 50, lon: 6 }, x: z.x, y: z.y, z: e.profil.z, breite: 15, halbe: new Float32Array(RASTER + 1).fill(7.5), runden: 4, laengeM: LZ,
    flaechen: e.profil.flaechen.map((f) => ({ ...f, seite: -f.seite as 1 | -1 })), // Seite war geraten
  };
  const a = asphaltProfil(alt);
  assert.equal(asphaltProfil(alt), a, "gemerkt");
  assert.equal(asphaltProfil(a), a, "nicht zweimal verschieben");
  assert.equal(a.zaehllinie!.x, alt.x);
  assert.equal(alt.breite, 15, "Original unverändert");
  assert.equal(a.halbe, undefined, "alte Breiten galten um die falsche Mitte");
  assert.deepEqual(a.flaechen, e.profil.flaechen, "Randsteine auf der richtigen Seite");
  assert.ok(Array.from(a.x).every((x, i) => Math.abs(x - e.profil.x[i]) < 0.01));
  const kaputt = { ...alt, x: new Float32Array(RASTER + 1).fill(NaN) };
  assert.equal(asphaltProfil(kaputt), kaputt, "unbrauchbar: unverändert statt Absturz");
});

test("Rundeste Linie: bleibt zwischen den Rändern, schneidet Kurven innen an und ist runder als die Mitte", () => {
  const n = 1000, x = Float64Array.from({ length: n + 1 }, (_, i) => w.x[Math.round((i / n) * L) % L]), y = Float64Array.from({ length: n + 1 }, (_, i) => w.y[Math.round((i / n) * L) % L]);
  const o = rundesteLinie(x, y, 4)!;
  assert.ok(o.every((v) => Number.isFinite(v) && Math.abs(v) <= 4 + 1e-6));
  const innen = kurven.filter((a) => o[Math.round(a * n)] * Math.sign(w.k[Math.round(a * L)]) > 2);
  assert.ok(innen.length >= kurven.length * 0.7, `${innen.length} von ${kurven.length} Scheiteln innen`);
  assert.ok(Math.max(...o) > 3.8 && Math.min(...o) < -3.8, "nutzt die ganze Breite");
  assert.equal(rundesteLinie(x.slice(0, 20), y.slice(0, 20), 4), null);
  assert.equal(rundesteLinie(new Float64Array(n + 1), new Float64Array(n + 1), 4), null, "alles auf einem Punkt");
});

test("Ideallinie: Anteil in den Kurven, größte Abweichung mit Ort und Seite; Geraden zählen nicht", () => {
  const p = streckeAusRunden("x", echteRunden(4), LZ)!.profil;
  const linie = ideallinie(p)!;
  assert.equal(linie.length, (RASTER + 1) * 3);
  assert.equal(ideallinie(p), linie, "gemerkt");
  assert.equal(ideallinie({ ...p, zaehllinie: undefined }), null);
  assert.equal(ideallinie(null), null);
  const auf = abstandZurIdeallinie(p, linie)!;
  assert.ok(auf.every((v) => Math.abs(v) < 1e-3), "sie selbst: überall 0");
  const scheitel = kurven.slice(0, 3).map((a) => Math.round(a * RASTER)), ks = scheitel.map((s, i) => ({ nr: i + 1, start: s - 20, scheitel: s, ende: s + 20 }));
  assert.equal(linientreue(auf, p, ks)!.anteil, 1);
  const rechts = Math.sign(w.k[Math.round(kurven[0] * L)]); // + = Rechtskurve
  const daneben = Float64Array.from({ length: RASTER + 1 }, (_, i) => (Math.abs(i - ks[0].scheitel) <= 5 ? -2 * rechts : i > ks[2].ende ? 9 : 0));
  const t = linientreue(daneben, p, ks)!;
  assert.deepEqual([t.kurven[0].wo, t.kurven[0].seite, t.kurven[0].groessterM], ["scheitel", "außen", 2]);
  assert.ok(Math.abs(t.kurven[0].anteil - 30 / 41) < 1e-9 && t.kurven[1].anteil === 1);
  assert.ok(Math.abs(t.anteil - (123 - 11) / 123) < 1e-9, "nur Kurven zählen");
  assert.equal(treueSatz(t.kurven[0], "2,0 m"), "am Scheitel 2,0 m weiter außen");
  // Kurvengruppe mit Richtungswechsel: innen/außen gilt dort, wo das Auto daneben war – nicht am Hauptscheitel
  const j = kurven.findIndex((a, i) => i + 1 < kurven.length && Math.sign(w.k[Math.round(a * L)]) !== Math.sign(w.k[Math.round(kurven[i + 1] * L)]));
  const g1 = Math.round(kurven[j] * RASTER), g2 = Math.round(kurven[j + 1] * RASTER), zweite = Math.sign(w.k[Math.round(kurven[j + 1] * L)]);
  const gruppe = linientreue(Float64Array.from({ length: RASTER + 1 }, (_, i) => (Math.abs(i - g2) <= 1 ? 2 * zweite : 0)), p, [{ nr: 1, start: g1 - 5, scheitel: g1, ende: g2 + 5 }])!;
  assert.deepEqual([j >= 0, gruppe.kurven[0].wo, gruppe.kurven[0].seite], [true, "ausgang", "innen"]);
  assert.equal(linientreue(daneben, p, []), null);
  assert.equal(linientreue(new Float64Array(5), p, ks), null);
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

test("Demo: Strecke schließt sich, Linie bestimmbar, Unter- und Übersteuern nur in den zwei gebauten Kurven", async () => {
  const { DEMO_KURVEN, DEMO_LAENGE, idealeFahrweise, profil } = await import("../src/demo.ts");
  const p = profil(idealeFahrweise());
  let x = 0, y = 0;
  for (let m = 0; m < DEMO_LAENGE; m++) { const h = (p.h[m] + p.h[m + 1]) / 2; x += Math.sin(h); y += Math.cos(h); }
  assert.ok(Math.hypot(x, y) < 2 && Math.abs(p.h[DEMO_LAENGE] - 2 * Math.PI) < 1e-3, `Lücke ${Math.hypot(x, y).toFixed(2)} m`);
  const dauer = p.t[DEMO_LAENGE], punkte: Punkt[] = [];
  for (let t = 0, m = 0; t < dauer; t += 1 / 60) {
    while (m < DEMO_LAENGE && p.t[m + 1] <= t) m++;
    const f = (t - p.t[m]) / (p.t[m + 1] - p.t[m]), w1 = (a: Float64Array) => a[m] + (a[m + 1] - a[m]) * f;
    punkte.push({ a: (m + f) / DEMO_LAENGE, t, v: w1(p.v), g: w1(p.g), b: w1(p.b), l: w1(p.l), r: w1(p.h) } as Punkt);
  }
  const e = streckeAusRunden("Demo", [{ punkte, gueltig: true, flaechen: [] }], DEMO_LAENGE)!;
  assert.ok(e && e.abstand.size === 1, "Linie der Demo-Runde bestimmbar");
  const ks = kurvenFinden(abtasten(punkte), DEMO_LAENGE), f = fahrverhalten(punkte, ks);
  assert.equal(ks.length, DEMO_KURVEN.length);
  assert.deepEqual(f.kurven.map((k) => `${k.kurve.nr} ${k.art}`).sort(), ["3 untersteuern", "5 uebersteuern"]);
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
