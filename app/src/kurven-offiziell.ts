// Kurvennummern wie auf dem Streckenplan (Fund 29.11. Oschersleben: „in Kurve 5 war deine Runde ungültig – das ist in
// Wirklichkeit Kurve 8“). Die Analyse teilt die Runde nach Bremszonen ein (eine Schikane = eine „Kurve“); offiziell
// zählt aber jede Richtungsänderung als eigene Kurve, auch schnelle Bögen ohne Bremsen. Darum werden die Kurven hier
// aus der Fahrtrichtung der Bestzeit bestimmt: Abschnitte, in denen sich die Richtung deutlich in eine Seite dreht.
// iRacing nennt die offizielle Zahl der Kurven (TrackNumTurns) – dann werden genau so viele genommen (die deutlichsten),
// sonst alle deutlichen. Nummeriert wird in Fahrtrichtung ab Start/Ziel.
import type { Punkt } from "./runden.ts";
import { RASTER, type Kurve } from "./analyse.ts";

/** Eine Kurve laut Fahrtrichtung; von/scheitel/bis als Streckenanteil 0…1 */
export type OffizielleKurve = { nr: number; von: number; scheitel: number; bis: number; grad: number; richtung: "links" | "rechts" };

const SCHRITT_M = 5;

type Abschnitt = { von: number; bis: number; spitze: number; grad: number; zeichen: number };

/** Abschnitte gleicher Drehrichtung mit Krümmung über der Schwelle (Grad pro Meter), Lücken bis `luecke` Punkte überbrückt */
function abschnitte(k: Float64Array, u: Float64Array, schwelle: number, luecke: number): Abschnitt[] {
  const liste: Abschnitt[] = [];
  for (let i = 0; i < k.length; i++) {
    const z = Math.abs(k[i]) > schwelle ? Math.sign(k[i]) : 0;
    if (!z) continue;
    const l = liste.at(-1);
    if (l && l.zeichen === z && i - l.bis <= luecke) {
      l.bis = i;
      if (Math.abs(k[i]) > Math.abs(k[l.spitze])) l.spitze = i;
    } else liste.push({ von: i, bis: i, spitze: i, grad: 0, zeichen: z });
  }
  for (const a of liste) a.grad = ((u[a.bis] - u[a.von]) * 180) / Math.PI;
  return liste;
}

const spitzeIn = (k: Float64Array, von: number, bis: number) => {
  let b = von;
  for (let i = von; i <= bis; i++) if (Math.abs(k[i]) > Math.abs(k[b])) b = i;
  return b;
};

/** Zwei Scheitelpunkte in einer langen Kurve (mind. 90°, 125 m)? Liefert die Stelle dazwischen (Krümmung dort höchstens
 *  60 % der kleineren Spitze, Spitzen mind. 50 m auseinander), sonst null */
function doppelScheitel(k: Float64Array, a: Abschnitt): number | null {
  if (Math.abs(a.grad) < 90 || a.bis - a.von < 25) return null;
  let bestes: { stelle: number; tiefe: number } | null = null;
  for (let t = a.von + 10; t <= a.bis - 10; t++) {
    const p1 = spitzeIn(k, a.von, t - 1), p2 = spitzeIn(k, t + 1, a.bis);
    const kleiner = Math.min(Math.abs(k[p1]), Math.abs(k[p2]));
    const tal = Math.abs(k[t]);
    if (p2 - p1 < 10 || tal > 0.6 * kleiner) continue;
    const tiefe = kleiner - tal;
    if (!bestes || tiefe > bestes.tiefe) bestes = { stelle: t, tiefe };
  }
  return bestes ? bestes.stelle : null;
}

/** Fahrtrichtung auf ein 5-m-Raster legen, abwickeln (kein Sprung bei ±180°) und die Krümmung über ±fenster Punkte */
function kruemmung(punkte: Punkt[], laengeM: number, fenster: number): { k: Float64Array; u: Float64Array } | null {
  const p = punkte.filter((x) => Number.isFinite(x.r) && Number.isFinite(x.a)).sort((x, y) => x.a - y.a);
  if (p.length < 50 || !(laengeM > 200)) return null;
  const n = Math.round(laengeM / SCHRITT_M);
  const r = new Float64Array(n + 1);
  let j = 0;
  const winkel = (d: number) => { let x = d; while (x > Math.PI) x -= 2 * Math.PI; while (x < -Math.PI) x += 2 * Math.PI; return x; };
  for (let i = 0; i <= n; i++) {
    const a = i / n;
    while (j < p.length - 2 && p[j + 1].a < a) j++;
    const q0 = p[j], q1 = p[j + 1];
    const f = q1.a > q0.a ? Math.min(1, Math.max(0, (a - q0.a) / (q1.a - q0.a))) : 0;
    r[i] = q0.r + winkel(q1.r - q0.r) * f;
  }
  const u = new Float64Array(n + 1);
  u[0] = r[0];
  for (let i = 1; i <= n; i++) u[i] = u[i - 1] + winkel(r[i] - r[i - 1]);
  const k = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const lo = Math.max(0, i - fenster), hi = Math.min(n, i + fenster);
    k[i] = hi > lo ? (((u[hi] - u[lo]) / ((hi - lo) * SCHRITT_M)) * 180) / Math.PI : 0;
  }
  return { k, u };
}

/**
 * Offizielle Kurven aus einer Runde (am besten der Bestzeit). anzahl = TrackNumTurns von iRacing (falls bekannt).
 * Zwei Durchgänge: enge Kurven (Radius unter ~230 m, mind. 15° Richtungsänderung) und lange, schnelle Bögen
 * (Radius unter ~800 m, mind. 30°), die nicht schon in einer engen Kurve liegen.
 */
export function offizielleKurvenFinden(punkte: Punkt[], laengeM: number, anzahl?: number | null): OffizielleKurve[] {
  const eng = kruemmung(punkte, laengeM, 3);
  const weit = kruemmung(punkte, laengeM, 10);
  if (!eng || !weit) return [];
  const n = eng.k.length - 1;
  const kandidaten: Abschnitt[] = abschnitte(eng.k, eng.u, 0.25, 6).filter((a) => Math.abs(a.grad) >= 12);
  const belegt = (a: Abschnitt) => kandidaten.some((b) => a.von <= b.bis + 4 && b.von <= a.bis + 4 && Math.sign(a.zeichen) === Math.sign(b.zeichen));
  for (const a of abschnitte(weit.k, weit.u, 0.07, 10)) if (Math.abs(a.grad) >= 30 && !belegt(a)) kandidaten.push(a);
  // Meldet iRacing mehr Kurven, als gefunden wurden: lange Kurven mit zwei Scheitelpunkten (Double Apex) zählen
  // offiziell oft doppelt – die deutlichsten davon teilen
  if (anzahl && kandidaten.length < anzahl) {
    const teilbar = kandidaten
      .map((a) => ({ a, tal: doppelScheitel(eng.k, a) }))
      .filter((x): x is { a: Abschnitt; tal: number } => x.tal != null)
      .sort((x, y) => Math.abs(y.a.grad) - Math.abs(x.a.grad));
    for (const { a, tal } of teilbar.slice(0, anzahl - kandidaten.length)) {
      const i = kandidaten.indexOf(a);
      const erst: Abschnitt = { ...a, bis: tal, spitze: spitzeIn(eng.k, a.von, tal) };
      const dann: Abschnitt = { ...a, von: tal + 1, spitze: spitzeIn(eng.k, tal + 1, a.bis) };
      erst.grad = ((eng.u[erst.bis] - eng.u[erst.von]) * 180) / Math.PI;
      dann.grad = ((eng.u[dann.bis] - eng.u[dann.von]) * 180) / Math.PI;
      kandidaten.splice(i, 1, erst, dann);
    }
  }
  let auswahl = kandidaten;
  if (anzahl && anzahl > 0 && kandidaten.length > anzahl) {
    auswahl = [...kandidaten].sort((x, y) => Math.abs(y.grad) - Math.abs(x.grad)).slice(0, anzahl);
  } else if (!anzahl) {
    // ohne offizielle Zahl: Knicke unter 20° nicht mitzählen (Fund 29.11.: ein 15°-Knick wurde je nach Runde mal
    // erkannt, mal nicht – die Nummern dahinter verschoben sich)
    auswahl = kandidaten.filter((a) => Math.abs(a.grad) >= 20);
  }
  return auswahl
    .sort((x, y) => x.von - y.von)
    .map((a, i) => ({ nr: i + 1, von: a.von / n, scheitel: a.spitze / n, bis: a.bis / n, grad: Math.round(Math.abs(a.grad)), richtung: a.zeichen > 0 ? "rechts" : "links" }));
}

/** Bezeichnung einer Analyse-Kurve (Bremszone) mit den offiziellen Nummern darin: „7“, „4 und 5“, „8 bis 10“ */
export function kurvenBezeichnung(k: Kurve, offiziell: OffizielleKurve[], n = RASTER): string | null {
  if (!offiziell.length) return null;
  const drin = offiziell.filter((o) => o.scheitel * n >= k.start && o.scheitel * n <= k.ende).map((o) => o.nr);
  if (!drin.length) {
    // keine eigene Kurve darin (z. B. Bremszone vor einem Knick): die nächstgelegene
    const s = k.scheitel / n;
    const naechste = offiziell.reduce((b, o) => (Math.abs(o.scheitel - s) < Math.abs(b.scheitel - s) ? o : b));
    return String(naechste.nr);
  }
  if (drin.length === 1) return String(drin[0]);
  if (drin.length === 2) return `${drin[0]} und ${drin[1]}`;
  return `${drin[0]} bis ${drin.at(-1)}`;
}

/** Offizielle Kurven als Kurven-Objekte im Analyse-Raster (für „in Kurve 8“ beim Ort eines Ausflugs) */
export function alsKurven(offiziell: OffizielleKurve[], n = RASTER): Kurve[] {
  return offiziell.map((o) => ({ nr: o.nr, start: Math.round(o.von * n), scheitel: Math.round(o.scheitel * n), ende: Math.round(o.bis * n), name: String(o.nr) }));
}
