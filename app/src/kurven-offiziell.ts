// Kurvennummern wie auf dem Streckenplan (Fund 29.11. Oschersleben: „in Kurve 5 war deine Runde ungültig – das ist in
// Wirklichkeit Kurve 8“). Die Analyse teilt die Runde nach Bremszonen ein (eine Schikane = eine „Kurve“); offiziell
// zählt aber jede Richtungsänderung als eigene Kurve, auch schnelle Bögen ohne Bremsen. Darum werden die Kurven hier
// aus der Fahrtrichtung bestimmt: Abschnitte, in denen sich die Richtung deutlich in eine Seite dreht.
// iRacing nennt die offizielle Zahl der Kurven (TrackNumTurns) – dann werden genau so viele genommen (die deutlichsten),
// sonst alle deutlichen. Nummeriert wird in Fahrtrichtung ab Start/Ziel.
// Seit 25.12. aus mehreren Runden zugleich und aus dem Weg des Autos statt der Richtung seiner Nase: Dieselbe Stelle hieß
// trocken „Kurve 10“ und im Regen „Kurve 11“ (Interlagos). Gemerkt wird das Ergebnis je Strecke: kurven-strecken.ts.
import type { Punkt } from "./runden.ts";
import { RASTER, type Kurve } from "./analyse.ts";
import { querVorzeichen } from "./fahrspur.ts";

/** Eine Kurve laut Fahrtrichtung; von/scheitel/bis als Streckenanteil 0…1 */
export type OffizielleKurve = { nr: number; von: number; scheitel: number; bis: number; grad: number; richtung: "links" | "rechts" };

const SCHRITT_M = 5;

type Abschnitt = { von: number; bis: number; spitze: number; grad: number; zeichen: number };
/** Richtungsänderung (Grad) von Punkt a bis b */
const drehung = (k: Float64Array, a: number, b: number) => { let s = 0; for (let i = a; i < b; i++) s += (k[i] + k[i + 1]) / 2; return s * SCHRITT_M; };

/** Abschnitte gleicher Drehrichtung mit Krümmung über der Schwelle (Grad pro Meter), Lücken bis `luecke` Punkte überbrückt */
function abschnitte(k: Float64Array, schwelle: number, luecke: number): Abschnitt[] {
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
  for (const a of liste) a.grad = drehung(k, a.von, a.bis);
  return liste;
}

const spitzeIn = (k: Float64Array, von: number, bis: number) => {
  let b = von;
  for (let i = von; i <= bis; i++) if (Math.abs(k[i]) > Math.abs(k[b])) b = i;
  return b;
};

/** Zwei Scheitelpunkte in einer langen Kurve (mind. 100°, 125 m)? Liefert die Stelle dazwischen (Krümmung dort höchstens 80 %
 *  der kleineren Spitze, Spitzen mind. 50 m auseinander) und wie deutlich die Teilung ist. Ab 230 m Länge auch ohne Tal, dann in
 *  der Mitte der Drehung: Solche Kurven fährt man in einem Zug, auf dem Streckenplan sind es zwei (Ferradura in Interlagos) */
function doppelScheitel(k: Float64Array, a: Abschnitt): { stelle: number; mass: number } | null {
  if (Math.abs(a.grad) < 100 || a.bis - a.von < 25) return null;
  let bestes: { stelle: number; mass: number } | null = null;
  if (a.bis - a.von >= 230 / SCHRITT_M) {
    let t = a.von;
    while (t < a.bis && Math.abs(drehung(k, a.von, t)) < Math.abs(a.grad) / 2) t++;
    bestes = { stelle: t, mass: 10 };
  }
  for (let t = a.von + 10; t <= a.bis - 10; t++) {
    const p1 = spitzeIn(k, a.von, t - 1), p2 = spitzeIn(k, t + 1, a.bis);
    const kleiner = Math.min(Math.abs(k[p1]), Math.abs(k[p2])), tal = Math.abs(k[t]);
    if (p2 - p1 < 10 || tal > 0.8 * kleiner) continue;
    const teil = Math.min(Math.abs(drehung(k, a.von, t)), Math.abs(drehung(k, t, a.bis)));
    if (teil < 20) continue; // ein Rest unter 20° ist keine eigene Kurve, nur eine unruhige Linie
    const mass = (1 - tal / kleiner) * teil;
    if (mass >= 6 && (!bestes || mass > bestes.mass)) bestes = { stelle: t, mass };
  }
  return bestes;
}

const winkel = (d: number) => Math.atan2(Math.sin(d), Math.cos(d));
/** Kurs einer Runde auf dem 5-m-Raster (Bogenmaß, abgewickelt – kein Sprung bei ±180°): wohin das Auto fährt, also Nase plus
 *  gemessener Schräglauf. Fehlt der, gilt die Nase allein */
function kursRaster(punkte: readonly Punkt[], laengeM: number): Float64Array | null {
  const p = punkte.filter((x) => Number.isFinite(x.r) && Number.isFinite(x.a)).sort((x, y) => x.a - y.a);
  if (p.length < 50 || !(laengeM > 200)) return null;
  const vz = querVorzeichen(p), kurs = (q: Punkt) => q.r + (vz && q.q != null ? Math.asin(Math.max(-0.95, Math.min(0.95, (vz * q.q) / Math.max(5, q.v)))) : 0);
  const n = Math.round(laengeM / SCHRITT_M), u = new Float64Array(n + 1);
  for (let i = 0, j = 0, vorher = 0; i <= n; i++) {
    const a = i / n;
    while (j < p.length - 2 && p[j + 1].a < a) j++;
    const q0 = p[j], q1 = p[j + 1], f = q1.a > q0.a ? Math.min(1, Math.max(0, (a - q0.a) / (q1.a - q0.a))) : 0;
    const r = kurs(q0) + winkel(kurs(q1) - kurs(q0)) * f;
    u[i] = i ? u[i - 1] + winkel(r - vorher) : r;
    vorher = r;
  }
  return u;
}
/** Krümmung (Grad je Meter) über ±fenster Punkte: je Stelle der mittlere Wert aller Runden – eine einzelne ungewöhnliche Linie zählt nicht */
function kruemmung(kurse: Float64Array[], fenster: number): Float64Array {
  const n = Math.min(...kurse.map((u) => u.length)) - 1, k = new Float64Array(n + 1), w = new Float64Array(kurse.length), m = kurse.length >> 1;
  for (let i = 0; i <= n; i++) {
    const lo = Math.max(0, i - fenster), hi = Math.min(n, i + fenster);
    for (let j = 0; j < kurse.length; j++) w[j] = ((kurse[j][hi] - kurse[j][lo]) / ((hi - lo) * SCHRITT_M) / Math.PI) * 180;
    w.sort();
    k[i] = kurse.length % 2 ? w[m] : (w[m - 1] + w[m]) / 2;
  }
  return k;
}

/**
 * Offizielle Kurven aus einer oder mehreren ganzen Runden (mehrere sind sicherer). anzahl = TrackNumTurns von iRacing (falls
 * bekannt). Zwei Durchgänge: enge Kurven (Radius unter ~230 m, mind. 12° Richtungsänderung) und lange, schnelle Bögen
 * (Radius unter ~800 m, mind. 30°), die nicht schon in einer engen Kurve liegen.
 */
export function offizielleKurvenFinden(punkte: readonly Punkt[] | readonly (readonly Punkt[])[], laengeM: number, anzahl?: number | null): OffizielleKurve[] {
  const kurse = (Array.isArray(punkte[0]) ? (punkte as readonly (readonly Punkt[])[]) : [punkte as readonly Punkt[]]).map((p) => kursRaster(p, laengeM)).filter((u): u is Float64Array => !!u);
  if (!kurse.length) return [];
  const eng = kruemmung(kurse, 3), weit = kruemmung(kurse, 10), n = eng.length - 1;
  const enge = abschnitte(eng, 0.25, 6);
  let kurven = enge.filter((a) => Math.abs(a.grad) >= 12);
  // Schnelle Bögen: was neben den engen Kurven gleicher Richtung übrig bleibt und einen eigenen Scheitel hat. Steckt darin nur eine
  // kurze engere Stelle, ist der ganze Bogen die Kurve
  const boegen: Abschnitt[] = [];
  for (const a of abschnitte(weit, 0.07, 10)) {
    const fest = kurven.filter((b) => b.zeichen === a.zeichen && Math.abs(b.grad) >= 30 && b.von <= a.bis && a.von <= b.bis).sort((x, y) => x.von - y.von);
    for (let i = 0, von = a.von; i <= fest.length; i++) {
      const bis = i < fest.length ? fest[i].von - 1 : a.bis;
      if (bis - von >= 8) {
        const spitze = spitzeIn(weit, von, bis), h = Math.abs(weit[spitze]);
        const tal = (s: number, e: number) => { let t = s; for (let j = s; j <= e; j++) if (Math.abs(weit[j]) < Math.abs(weit[t])) t = j; return t; };
        const links = i ? tal(von, spitze) : von, rechts = i < fest.length ? tal(spitze, bis) : bis;
        if ((!i || Math.abs(weit[links]) < 0.8 * h) && (i === fest.length || Math.abs(weit[rechts]) < 0.8 * h)) {
          const b: Abschnitt = { von: links, bis: rechts, spitze: spitzeIn(eng, links, rechts), grad: drehung(weit, links, rechts), zeichen: a.zeichen };
          const drin = kurven.filter((x) => x.zeichen === b.zeichen && x.von <= b.bis && b.von <= x.bis);
          if (!drin.length) boegen.push(b);
          else if (Math.abs(b.grad) >= 30 && Math.abs(b.grad) > 2 * Math.max(...drin.map((x) => Math.abs(x.grad)))) kurven = [...kurven.filter((x) => !drin.includes(x)), b];
        }
      }
      if (i < fest.length) von = fest[i].bis + 1;
    }
  }
  kurven.push(...boegen.filter((a) => Math.abs(a.grad) >= 30));
  if (anzahl && kurven.length > anzahl) kurven = kurven.sort((x, y) => Math.abs(y.grad) - Math.abs(x.grad)).slice(0, anzahl);
  // Meldet iRacing mehr Kurven, als gefunden wurden: lange Kurven mit zwei Scheitelpunkten (Double Apex) zählen offiziell oft
  // doppelt, und auch ein flacher Bogen hat seine Nummer – die deutlichsten davon dazu
  if (anzahl && kurven.length < anzahl) {
    const mehr = [
      ...kurven.flatMap((a) => { const t = doppelScheitel(eng, a); return t ? [{ mass: t.mass, teilen: a, stelle: t.stelle, bogen: a }] : []; }),
      ...boegen.filter((a) => Math.abs(a.grad) < 30 && Math.abs(a.grad) >= 12).map((a) => ({ mass: Math.abs(a.grad), teilen: null, stelle: 0, bogen: a })),
      // kurzes Umlegen zwischen zwei Kurven der anderen Richtung (Mitte einer Schikane)
      ...enge.filter((a) => Math.abs(a.grad) < 12 && Math.abs(a.grad) >= 6 && [-1, 1].every((s) => kurven.some((b) => b.zeichen !== a.zeichen && (s < 0 ? a.von - b.bis : b.von - a.bis) >= 0 && (s < 0 ? a.von - b.bis : b.von - a.bis) <= 12)))
        .map((a) => ({ mass: 2 * Math.abs(a.grad), teilen: null, stelle: 0, bogen: a })),
    ].sort((x, y) => y.mass - x.mass).slice(0, anzahl - kurven.length);
    for (const { teilen: a, stelle, bogen } of mehr) {
      if (!a) { kurven.push(bogen); continue; }
      kurven.splice(kurven.indexOf(a), 1, { ...a, bis: stelle, spitze: spitzeIn(eng, a.von, stelle), grad: drehung(eng, a.von, stelle) },
        { ...a, von: stelle + 1, spitze: spitzeIn(eng, stelle + 1, a.bis), grad: drehung(eng, stelle + 1, a.bis) });
    }
  }
  // ohne offizielle Zahl: Knicke unter 20° nicht mitzählen (Fund 29.11.: ein 15°-Knick wurde je nach Runde mal erkannt, mal
  // nicht – die Nummern dahinter verschoben sich)
  if (!anzahl) kurven = kurven.filter((a) => Math.abs(a.grad) >= 20);
  return kurven
    .sort((x, y) => x.von - y.von)
    .map((a, i) => ({ nr: i + 1, von: a.von / n, scheitel: a.spitze / n, bis: a.bis / n, grad: Math.round(Math.abs(a.grad)), richtung: a.zeichen > 0 ? "rechts" : "links" }));
}

/** Bezeichnung einer Analyse-Kurve (Bremszone) mit den offiziellen Nummern darin: „7“, „4 und 5“, „8 bis 10“. tempo = Tempo an
 *  einer Stelle (0…1): Damit zählen nur Kurven, in denen das Auto noch langsam ist – die Zone reicht bis zum schnellsten Punkt
 *  vor dem nächsten Bremsen, und ein Vollgas-Bogen auf dem Weg dorthin gehört nicht mehr dazu („Kurve 12“, nicht „12 bis 15“) */
export function kurvenBezeichnung(k: Kurve, offiziell: OffizielleKurve[], n = RASTER, tempo?: (anteil: number) => number): string | null {
  if (!offiziell.length) return null;
  const s = k.scheitel / n, abstand = (o: OffizielleKurve) => (s >= o.von && s <= o.bis ? 0 : Math.abs(o.scheitel - s));
  // die Kurve am langsamsten Punkt; liegt keine darin (z. B. Bremszone vor einem Knick), die nächstgelegene
  const haupt = offiziell.reduce((b, o) => (abstand(o) < abstand(b) ? o : b));
  let drin = offiziell.filter((o) => o.scheitel * n >= k.start && o.scheitel * n <= k.ende);
  if (!drin.length) return String(haupt.nr);
  if (tempo) {
    let hoechstes = 0;
    for (let i = 0; i <= 40; i++) hoechstes = Math.max(hoechstes, tempo((k.start + ((k.ende - k.start) * i) / 40) / n));
    const grenze = tempo(s) + 0.6 * (hoechstes - tempo(s));
    drin = drin.filter((o) => o === haupt || tempo(o.scheitel) <= grenze);
    if (!drin.length) return String(haupt.nr);
  }
  const von = drin[0].nr, bis = drin.at(-1)!.nr;
  return von === bis ? String(von) : bis === von + 1 ? `${von} und ${bis}` : `${von} bis ${bis}`;
}

/** Offizielle Kurven als Kurven-Objekte im Analyse-Raster (für „in Kurve 8“ beim Ort eines Ausflugs) */
export function alsKurven(offiziell: OffizielleKurve[], n = RASTER): Kurve[] {
  return offiziell.map((o) => ({ nr: o.nr, start: Math.round(o.von * n), scheitel: Math.round(o.scheitel * n), ende: Math.round(o.bis * n), name: String(o.nr) }));
}
