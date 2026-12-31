// 3D-Ansicht mit WebGL (Wunsch 04.12., nach dem Vorbild großer Telemetrie-Programme):
//  * Kameras: Verfolger (hinter dem Auto), Cockpit (Innenraum mit Lenkrad, das sich mit dem echten Lenkwinkel dreht),
//    Von oben (dreht mit dem Auto); Minikarte oben rechts
//  * Bild: Einzeln (eigenes Auto kräftig, Referenz durchscheinend) oder Geteilt (zwei Bilder nebeneinander)
//  * Linien: jedes Auto seine eigene (Referenz blau, du gelb), auf Wunsch mit Gas (grün) und Bremse (rot) darin
//  * Himmel mit Sonne, Licht und Glanz auf Lack und Glas, Asphalt mit Körnung – aber nur, was die Daten hergeben:
//    keine erfundenen Bäume, Tribünen oder Mauern (Wunsch 04.12.: „realistisch, an die echte Strecke angeglichen“)
//  * Strecke mit echten Höhenmetern, Randsteinen (mit Seite) und Breite, wenn ein Streckenprofil aus einer
//    Telemetrie-Datei vorliegt – sonst flach aus der Streckenkarte (Randstein-Seite geschätzt)
//  * eigene Automodelle je Fahrzeugart (automodelle.ts), rund und weich schattiert; Lack mit Klarlack-Spiegelung,
//    Metall, leichte Wolken (Wunsch 04.12.: „fast wie ein Spiel“)
//  * Auflösung passt sich an (Wunsch 04.12.: „nicht ruckeln auf Handy oder schwachem Laptop“): dauert ein Bild zu lange,
//    rechnet die Szene mit weniger Bildpunkten und skaliert hoch; ist wieder Luft, wird es schrittweise schärfer
//  * Wunsch 07.12. („next level, viel realistischer – und passend zum Gerät“): echte Sonnenschatten (Schattenkarte je
//    Auto), filmische Lichtberechnung, Gelände nach den Höhen der Strecke, drehende Räder (schnell: verwischt), Karbon,
//    Lufteinlässe und Fugen; drei Qualitätsstufen (grafik.ts) – das Handy rechnet weniger, der PC zeigt alles
// Reines WebGL2 ohne fremde Bibliothek. Die Szene zeichnet in eine eigene, unsichtbare Leinwand; das Bild wird in die
// sichtbare 2D-Leinwand kopiert und dort mit Schrift (Kurvennummern, Namen) ergänzt. Ohne WebGL2 bleibt die bisherige
// Canvas-Ansicht (ansicht3d.ts).
import { RASTER } from "./analyse.ts";
import { blickAnwenden, blickVeraendert, freieSicht, massstabFuer, type Blick } from "./blick-steuerung.ts";
import { aufbau } from "./fahrzeug-bewegung.ts";
import { tempoName, tempoWert } from "./einheiten.ts";
import { eckenTeilen } from "./ecken-teilen.ts";
import { gangText, LenkradAnzeige } from "./lenkrad-anzeige.ts";
import { COCKPIT, FELGE_MASS, HALBE_LAENGE, HINTERRAD, LENK_UEBERSETZUNG, LENKRAD, RUECKLICHTER, SCHLEIER_HOCH, VORDERRAD, innenraumFuer, fahrerNach, innenraumNach, koerperFuer, lenkradFuer, lenkradZierFuer, bremssattel, mitSattel, radFuer, radSchleier, type AutoTyp } from "./automodelle.ts";
import { autoBereit, autoFuer, imKaefig, ohneDach, ohneScheiben, raederFrei, type AutoDatei, type AutoForm } from "./auto-datei.ts";
import { einpassen } from "./einpassen.ts";
import { RADHAUS_LUFT } from "./karosserie.ts";
import { Gitter, halmBueschel, hoeheQuer, M, streckenBauen, type Stueck } from "./strecken-bau.ts";
import { bildmasse, Bildregler, geraetLesen, PROFILE, type GeraetInfo, type GrafikProfil } from "./grafik.ts";
import { balanceStaerke } from "./fahrverhalten.ts";
import type { Streckenprofil } from "./profil.ts";
import type { Karte } from "./strecke.ts";
import type { AutoLack } from "./lackierung.ts";
import { FS_AUTO, FS_BODEN, FS_HIMMEL, FS_REGEN, FS_TIEFE, LICHT_GLSL, VS, VS_HIMMEL, VS_REGEN, VS_TIEFE } from "./szene-shader.ts";
import { messfarben, sehen } from "./farbsehen.ts";
import { bildFarben, type BildFarben } from "./farbwelt.ts";
import { schriftzug } from "../../src/renn-schrift.ts";
import { Himmel } from "./himmel.ts";
import { Nachbild, type NachBereich } from "./nachbild.ts";
import { asphaltTextur, fleckenTextur, gummiBild, gummiHochladen, rasenTextur, type GummiSpur } from "./oberflaechen.ts";

const FEIN = 4; // Zwischenpunkte je Rasterpunkt
const wrap = (i: number, n: number) => ((i % n) + n) % n;
const winkelDiff = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export type Abschnitt = { von: number; bis: number; seite: 1 | -1 };
export type Strecke3d = {
  /** Mitte fein (n+1 Punkte, letzter = erster), Richtung (0 = Norden, im Uhrzeigersinn), Krümmung 1/m (> 0 rechts) */
  x: Float64Array; y: Float64Array; z: Float64Array; h: Float64Array; kr: Float64Array; s: Float64Array;
  n: number; laenge: number;
  /** typische Breite (Meter) und halbe Breite je feinem Punkt – aus echten Fahrlinien, wo vorhanden (Fund 04.12.);
   *  je Seite (Fund 07.12.): halbR rechts (+), halbL links (−) */
  breite: number; halbR: Float64Array; halbL: Float64Array;
  /** gemessene Querneigung (Höhengewinn je Meter nach rechts); fehlt = eben */
  quer?: Float64Array;
  randsteine: Abschnitt[]; neben: Abschnitt[];
  /** echte Höhen (aus einer Telemetrie-Datei oder gemessen) */
  mitHoehe: boolean;
};
/** offen = Anfang und Ende liegen nicht an derselben Stelle: so ist es bei jeder echten Runde, man überfährt die Linie
 *  selten zweimal gleich. Fund 25.12.: Vorher wurde sie zum Kreis geschlossen, das Auto stand auf der Ziellinie quer */
export type Pfad = { x: Float64Array; y: Float64Array; offen?: boolean };
/** Nachbarpunkt auf einer Linie: im Kreis weiter, bei einer offenen Linie am Ende stehen bleiben */
const nachbar = (p: { offen?: boolean } | null | undefined, i: number, n: number) => (p?.offen ? Math.max(0, Math.min(n, i)) : wrap(i, n));

/** Catmull-Rom durch eine geschlossene Folge (m Abschnitte, Punkt m = Punkt 0) → m·FEIN+1 Punkte; offen = Punkt m ist ein
 *  eigener Punkt, an den Enden geht es geradeaus weiter */
function fein(w: ArrayLike<number>, m: number, offen = false): Float64Array {
  const out = new Float64Array(m * FEIN + 1);
  const p = offen ? (i: number) => (i < 0 ? 2 * w[0] - w[1] : i > m ? 2 * w[m] - w[m - 1] : w[i]) : (i: number) => w[wrap(i, m)];
  for (let i = 0; i < m; i++) {
    for (let s = 0; s < FEIN; s++) {
      const t = s / FEIN, t2 = t * t, t3 = t2 * t;
      const a = p(i - 1), b = p(i), c = p(i + 1), d = p(i + 2);
      out[i * FEIN + s] = 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
    }
  }
  out[m * FEIN] = offen ? w[m] : out[0];
  return out;
}

function fertigstellen(x: Float64Array, y: Float64Array, z: Float64Array, halbR: Float64Array, halbL: Float64Array, mitHoehe: boolean): Omit<Strecke3d, "randsteine" | "neben"> {
  const n = x.length - 1;
  const sortiert = Array.from(halbR.subarray(0, n), (v, i) => v + halbL[i]).sort((a, b) => a - b);
  const breite = sortiert[Math.floor(n / 2)] ?? 12;
  const h = new Float64Array(n + 1), s = new Float64Array(n + 1), kr = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) h[i] = Math.atan2(x[wrap(i + 1, n)] - x[wrap(i - 1, n)], y[wrap(i + 1, n)] - y[wrap(i - 1, n)]);
  for (let i = 1; i <= n; i++) s[i] = s[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]);
  const laenge = s[n] || 1, ds = laenge / n, w = Math.max(2, Math.round(6 / ds));
  for (let i = 0; i <= n; i++) kr[i] = winkelDiff(h[wrap(i - w, n)], h[wrap(i + w, n)]) / (2 * w * ds);
  return { x, y, z, h, kr, s, n, laenge, breite, halbR, halbL, mitHoehe };
}

/** Strecke aus einem Profil (Telemetrie-Datei oder aus den Fahrdaten, strecke-aus-runden.ts): Höhen, Breite je Stelle, Randstein-Seiten */
export function streckeAusProfil(p: Streckenprofil): Strecke3d {
  const m = p.x.length - 1;
  // Die Höhen gelten auf der gefahrenen Linie; mit Querneigung liegt die Mitte daneben höher oder tiefer
  const quer = p.quer?.length === m + 1 ? p.quer : null;
  const z = fein(quer && p.versatz ? Float64Array.from(p.z, (h, i) => h - quer[i] * p.versatz![i]) : p.z, m);
  const halbRoh = p.halbe?.length === m + 1 ? p.halbe : new Float32Array(m + 1).fill(Math.max(7, Math.min(18, p.breite)) / 2);
  const grenzen = (w: ArrayLike<number>) => fein(w, m).map((v) => Math.max(3, Math.min(16, v)));
  const halb = grenzen(halbRoh);
  // je Seite, wenn aus eigenen Fahrlinien bekannt (profil.ts: seitenBreiten) – sonst beide Seiten gleich
  const seiten = p.seiten && p.seiten.r.length === m + 1 && p.seiten.l.length === m + 1 ? p.seiten : null;
  const basis = fertigstellen(fein(p.x, m), fein(p.y, m), z, seiten ? grenzen(seiten.r) : halb, seiten ? grenzen(seiten.l) : halb, !p.ausRunden || p.ausRunden.mitHoehe);
  const ab = (f: { von: number; bis: number; seite: 1 | -1 }): Abschnitt => ({ von: Math.floor(f.von * basis.n), bis: Math.ceil(f.bis * basis.n), seite: f.seite });
  return {
    ...basis, ...(quer ? { quer: fein(quer, m) } : {}),
    randsteine: p.flaechen.filter((f) => f.art === "randstein" && f.bis >= f.von).map(ab),
    neben: p.flaechen.filter((f) => f.art === "neben" && f.bis >= f.von).map(ab),
  };
}

/** Notbehelf ohne auswertbare Runde: nur die Form aus der Streckenkarte (flach, 10 m breit). Keine Randsteine – ihre
 *  Seite wäre geraten (Fund 21.12.: „ganz rechts gefahren, links angezeigt“) */
export function streckeAusKarte(k: Karte): Strecke3d {
  const m = k.x.length - 1, halb = new Float64Array(m * FEIN + 1).fill(5);
  return { ...fertigstellen(fein(k.x, m), fein(k.y, m), new Float64Array(m * FEIN + 1), halb, halb, false), randsteine: [], neben: [] };
}

/** Echte Fahrlinie einer Runde (aus der Telemetrie-Datei, Raster x/y/z) fein auf die Strecke gelegt */
export function pfadAusLinie(linie: Float32Array, s: Strecke3d): Pfad | null {
  if (linie.length !== (RASTER + 1) * 3 || s.n !== RASTER * FEIN) return null;
  const x = new Float64Array(RASTER + 1), y = new Float64Array(RASTER + 1);
  for (let i = 0; i <= RASTER; i++) {
    x[i] = linie[i * 3];
    y[i] = linie[i * 3 + 1];
  }
  const offen = Math.hypot(x[RASTER] - x[0], y[RASTER] - y[0]) > 0.02;
  return { x: fein(x, RASTER, offen), y: fein(y, RASTER, offen), offen };
}

// ---------------------------------------------------------------- Runde ohne Fahrlinie
// Ohne Telemetrie-Datei kommt die Fahrlinie aus den Fahrdaten (fahrspur.ts). Nur wenn das nicht geht (Lücke in der Runde,
// keine Richtung), fährt das Auto auf der Mitte – Referenz leicht links, du leicht rechts, damit sie nicht ineinander
// stehen; unter dem Bild steht dann, dass es keine echte Linie ist.
const ersatz = new WeakMap<Strecke3d, Map<number, Pfad>>();
/** Mitte der Strecke, seitlich versetzt (Meter, + = rechts) – gemerkt je Strecke */
export function ersatzlinie(s: Strecke3d, versatz: number): Pfad {
  let e = ersatz.get(s);
  if (!e) ersatz.set(s, (e = new Map()));
  let p = e.get(versatz);
  if (!p) {
    const x = new Float64Array(s.n + 1), y = new Float64Array(s.n + 1);
    for (let i = 0; i <= s.n; i++) {
      x[i] = s.x[i] + Math.cos(s.h[i]) * versatz;
      y[i] = s.y[i] - Math.sin(s.h[i]) * versatz;
    }
    e.set(versatz, (p = { x, y }));
  }
  return p;
}
/** Höhe der Fahrbahn an einem Ort neben dem Streckenpunkt i */
const hoeheBei = (s: Strecke3d, i: number, x: number, y: number) =>
  s.quer ? hoeheQuer(s, i, (x - s.x[i]) * Math.cos(s.h[i]) - (y - s.y[i]) * Math.sin(s.h[i])) : s.z[i];
// ---------------------------------------------------------------- Geometrie
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);

export type Pedale = { g: ArrayLike<number>; b: ArrayLike<number> };
/** Farbe für Gas & Bremse: rot = Bremse (je fester, desto kräftiger), grün = Gas, hellgrau = rollen (andere Farben: farbsehen.ts) */
export function pedalFarbe(g: number, b: number): number[] {
  if (sehen() !== "normal") {
    const f = messfarben(), grau = [0.45, 0.45, 0.48];
    return b > 0.03 ? mix(grau, farbeRgb(f.bremse), Math.min(1, 0.4 + b)) : g > 0.05 ? mix(grau, farbeRgb(f.gas), Math.min(1, 0.25 + g)) : grau;
  }
  if (b > 0.03) return mix([0.95, 0.75, 0.75], [0.95, 0.12, 0.1], Math.min(1, b * 1.4));
  if (g > 0.05) return mix([0.85, 0.85, 0.55], [0.15, 0.85, 0.3], Math.min(1, g));
  return [0.82, 0.82, 0.85];
}

/** Farben für Unter- und Übersteuern – anders als Gelb/Blau (Autos) und Grün/Rot (Pedale) */
export const ueberFarbe = () => messfarben().ueber, unterFarbe = () => messfarben().unter;

/** Linie eines Autos auf der Strecke: in seiner Farbe; bei „Gas & Bremse“ innen die Pedalfarben, außen ein Rand in der
 *  Farbe des Autos (Wunsch 04.12.: „jeder seine eigene Linie, blau und gelb“) */
function linienGeometrie(s: Strecke3d, pfad: Pfad, breite: number, farbe: number[], pedale: Pedale | null, hoeher: number, balance: ArrayLike<number> | null = null): Float32Array {
  const g = new Gitter();
  const px = pfad.x, py = pfad.y;
  const richtung = (i: number) => { const a = nachbar(pfad, i - 1, s.n), b = nachbar(pfad, i + 1, s.n); return Math.atan2(px[b] - px[a], py[b] - py[a]); };
  const P = (i: number, h: number, q: number, dz: number) => { const x = px[i] + Math.cos(h) * q, y = py[i] - Math.sin(h) * q; return [x, y, hoeheBei(s, i, x, y) + hoeher + dz]; };
  const pedal = (i: number) => {
    if (!pedale) return farbe;
    const r = i / FEIN, a = Math.floor(r), t = r - a, c = Math.min(RASTER, a + 1);
    return pedalFarbe(pedale.g[a] + (pedale.g[c] - pedale.g[a]) * t, pedale.b[a] + (pedale.b[c] - pedale.b[a]) * t);
  };
  // Unter-/Übersteuern: Linie wird breiter und wechselt die Farbe, je stärker, desto kräftiger
  const rutschen = (i: number) => {
    const r = i / FEIN, a = Math.min(RASTER, Math.floor(r)), g = balance![a] + ((balance![Math.min(RASTER, a + 1)] ?? 0) - balance![a]) * (r - a);
    const st = balanceStaerke(g);
    return { b: (breite / 2) * (1 + 0.9 * Math.min(1, st * 3)), f: st > 0 ? mix(farbe, farbeRgb(g > 0 ? ueberFarbe() : unterFarbe()), Math.min(1, 0.45 + st)) : farbe };
  };
  let h0 = richtung(0);
  for (let i = 0; i < s.n; i++) {
    const h1 = richtung(i + 1);
    if (balance) {
      const u = rutschen(i), v = rutschen(i + 1);
      g.viereck(P(i, h0, -u.b, 0), P(i, h0, u.b, 0), P(i + 1, h1, v.b, 0), P(i + 1, h1, -v.b, 0), u.f, M.linie);
    } else if (pedale) {
      g.viereck(P(i, h0, -breite / 2, 0), P(i, h0, breite / 2, 0), P(i + 1, h1, breite / 2, 0), P(i + 1, h1, -breite / 2, 0), farbe, M.linie);
      const w = breite * 0.3;
      g.viereck(P(i, h0, -w, 0.004), P(i, h0, w, 0.004), P(i + 1, h1, w, 0.004), P(i + 1, h1, -w, 0.004), pedal(i), M.linie);
    } else {
      g.viereck(P(i, h0, -breite / 2, 0), P(i, h0, breite / 2, 0), P(i + 1, h1, breite / 2, 0), P(i + 1, h1, -breite / 2, 0), farbe, M.linie);
    }
    h0 = h1;
  }
  return g.daten();
}

/** Ideallinie: weiß gestrichelt (22.12.) – so verwechselt man sie nicht mit den gefahrenen Linien */
function strichGeometrie(s: Strecke3d, pfad: Pfad, breite: number, farbe: number[], hoeher: number): Float32Array {
  const g = new Gitter(), px = pfad.x, py = pfad.y, takt = Math.max(3, (2 * s.laenge) / s.n);
  const P = (i: number, q: number) => {
    const a = nachbar(pfad, i - 1, s.n), b = nachbar(pfad, i + 1, s.n), h = Math.atan2(px[b] - px[a], py[b] - py[a]);
    const x = px[i] + Math.cos(h) * q, y = py[i] - Math.sin(h) * q;
    return [x, y, hoeheBei(s, i, x, y) + hoeher];
  };
  let weg = 0;
  for (let i = 0; i < s.n; i++) {
    if (Math.floor(weg / takt) % 2 === 0) g.viereck(P(i, -breite / 2), P(i, breite / 2), P(i + 1, breite / 2), P(i + 1, -breite / 2), farbe, M.linie);
    weg += Math.hypot(px[i + 1] - px[i], py[i + 1] - py[i]);
  }
  return g.daten();
}

/** Weicher Schatten unter dem Auto: innen dunkel, zum Rand hin auslaufend (Stärke im Rot-Wert) */
function schattenGeometrie(): Float32Array {
  const g = new Gitter();
  const innen = (x: number, y: number) => [x, y, 0.03], ring: number[][] = [], kern: number[][] = [];
  const n = 20;
  for (let k = 0; k < n; k++) {
    const w = (k / n) * 2 * Math.PI, c = Math.cos(w), s = Math.sin(w);
    kern.push(innen(Math.sign(c) * Math.abs(c) ** 0.6 * 0.86, Math.sign(s) * Math.abs(s) ** 0.6 * 2.05));
    ring.push(innen(Math.sign(c) * Math.abs(c) ** 0.7 * 1.22, Math.sign(s) * Math.abs(s) ** 0.7 * 2.55));
  }
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n;
    g.dreieck(innen(0, 0), kern[k], kern[j], [1, 0, 0], M.schatten);
    // Rand: innen Stärke 1, außen 0
    g.w.push(...kern[k], 0, 0, 1, 1, 0, 0, M.schatten, ...ring[k], 0, 0, 1, 0, 0, 0, M.schatten, ...ring[j], 0, 0, 1, 0, 0, 0, M.schatten);
    g.w.push(...kern[k], 0, 0, 1, 1, 0, 0, M.schatten, ...ring[j], 0, 0, 1, 0, 0, 0, M.schatten, ...kern[j], 0, 0, 1, 1, 0, 0, M.schatten);
    // dunkle Aufstandsflächen der Räder (sonst scheint das Auto zu schweben)
    for (const [mx, my] of [[-0.83, 1.42], [0.83, 1.42], [-0.83, -1.35], [0.83, -1.35]]) {
      const w0 = (k / n) * 2 * Math.PI, w1 = (j / n) * 2 * Math.PI, P = (w: number, f: number) => [mx + Math.cos(w) * 0.27 * f, my + Math.sin(w) * 0.36 * f, 0.032];
      g.w.push(mx, my, 0.032, 0, 0, 1, 0.9, 0, 0, M.schatten, ...P(w0, 1), 0, 0, 1, 0, 0, 0, M.schatten, ...P(w1, 1), 0, 0, 1, 0, 0, 0, M.schatten);
    }
  }
  return g.daten();
}

// ---------------------------------------------------------------- Mathe (Spalten-Matrizen wie in WebGL)
type M4 = Float32Array;
function mal(a: M4, b: M4): M4 {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}
function perspektive(fov: number, seiten: number, nah: number, fern: number): M4 {
  const f = 1 / Math.tan(fov / 2), o = new Float32Array(16);
  o[0] = f / seiten; o[5] = f; o[10] = (fern + nah) / (nah - fern); o[11] = -1; o[14] = (2 * fern * nah) / (nah - fern);
  return o;
}
/** Parallelprojektion (Blick der Sonne für die Schattenkarte): Würfel halb × halb, Tiefe nah…fern */
function parallel(halb: number, nah: number, fern: number): M4 {
  const o = new Float32Array(16);
  o[0] = 1 / halb; o[5] = 1 / halb; o[10] = -2 / (fern - nah); o[14] = -(fern + nah) / (fern - nah); o[15] = 1;
  return o;
}
type V3 = [number, number, number];
const norm = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const kreuz = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function blick(auge: V3, ziel: V3, oben: V3): M4 {
  const z = norm([auge[0] - ziel[0], auge[1] - ziel[1], auge[2] - ziel[2]]);
  const x = norm(kreuz(oben, z)), y = kreuz(z, x);
  const o = new Float32Array(16);
  o[0] = x[0]; o[4] = x[1]; o[8] = x[2];
  o[1] = y[0]; o[5] = y[1]; o[9] = y[2];
  o[2] = z[0]; o[6] = z[1]; o[10] = z[2];
  o[12] = -(x[0] * auge[0] + x[1] * auge[1] + x[2] * auge[2]);
  o[13] = -(y[0] * auge[0] + y[1] * auge[1] + y[2] * auge[2]);
  o[14] = -(z[0] * auge[0] + z[1] * auge[1] + z[2] * auge[2]);
  o[15] = 1;
  return o;
}
/** Auto: verschieben, um die Hochachse drehen (Richtung), um die Querachse neigen (Steigung) */
function autoMatrix(x: number, y: number, z: number, h: number, steigung: number): M4 {
  const ch = Math.cos(h), sh = Math.sin(h), cp = Math.cos(steigung), sp = Math.sin(steigung);
  // Spalten: lokale x-, y-, z-Achse in der Welt
  return new Float32Array([ch, -sh, 0, 0, sh * cp, ch * cp, sp, 0, -sh * sp, -ch * sp, cp, 0, x, y, z, 1]);
}
const verschieben = (x: number, y: number, z: number): M4 => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
/** um die x-Achse (oben kippt zum Fahrer, d. h. nach −y) */
const drehX = (t: number): M4 => new Float32Array([1, 0, 0, 0, 0, Math.cos(t), Math.sin(t), 0, 0, -Math.sin(t), Math.cos(t), 0, 0, 0, 0, 1]);
/** um die y-Achse (Lenksäule): positiv = im Uhrzeigersinn aus Fahrersicht */
const drehY = (t: number): M4 => new Float32Array([Math.cos(t), 0, -Math.sin(t), 0, 0, 1, 0, 0, Math.sin(t), 0, Math.cos(t), 0, 0, 0, 0, 1]);
/** um die z-Achse (hoch): positiv = nach links (gegen den Uhrzeigersinn von oben) */
const drehZ = (t: number): M4 => new Float32Array([Math.cos(t), Math.sin(t), 0, 0, -Math.sin(t), Math.cos(t), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const strecken = (x: number, y: number, z: number): M4 => new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);
type Lage = { x: number; y: number; z: number; h: number; steigung: number; quer: number };
/** Lage eines Autos: Punkt auf seinem Pfad, Richtung, Steigung, Querneigung der Fahrbahn (stelle in Rasterpunkten) */
export function lageAuf(s: Strecke3d, a: { stelle: number; pfad: Pfad | null; versatz?: number }): Lage {
  const p = a.pfad;
  if (p?.offen && (a.stelle < 0 || a.stelle > RASTER)) {
    // hinter dem Ziel und vor dem Start gibt es von dieser Runde keine Linie: gleicher Abstand zur Mitte, entlang der Strecke
    const e = a.stelle < 0 ? 0 : s.n;
    return lageAuf(s, { stelle: a.stelle, pfad: null, versatz: (p.x[e] - s.x[e]) * Math.cos(s.h[e]) - (p.y[e] - s.y[e]) * Math.sin(s.h[e]) });
  }
  const f = p?.offen ? a.stelle * FEIN : ((a.stelle * FEIN) % s.n + s.n) % s.n, i = Math.min(s.n - 1, Math.floor(f)), t = f - i, j = i + 1;
  const px = p?.x ?? s.x, py = p?.y ?? s.y;
  const ds = s.laenge / s.n, k = Math.max(1, Math.round(1.5 / ds)), va = nachbar(p, i - k, s.n), vb = nachbar(p, i + k, s.n);
  const h = Math.atan2(px[vb] - px[va], py[vb] - py[va]);
  const v = p ? 0 : a.versatz ?? 0;
  const x = px[i] + (px[j] - px[i]) * t + Math.cos(h) * v, y = py[i] + (py[j] - py[i]) * t - Math.sin(h) * v;
  const z0 = hoeheBei(s, i, x, y), z1 = hoeheBei(s, j, x, y);
  return {
    x, y,
    z: z0 + (z1 - z0) * t,
    h,
    steigung: Math.atan2(hoeheBei(s, vb, px[vb], py[vb]) - hoeheBei(s, va, px[va], py[va]), (p?.offen ? vb - va : 2 * k) * ds),
    quer: s.quer ? s.quer[i] + (s.quer[j] - s.quer[i]) * t : 0,
  };
}
const ort = (l: { x: number; y: number; z: number }): V3 => [l.x, l.y, l.z + 0.6];
/** Auto auf der Fahrbahn: Richtung, Steigung und Querneigung (rechte Seite höher = gegen den Uhrzeigersinn gekippt) */
const aufStrasse = (l: Lage): M4 => { const m = autoMatrix(l.x, l.y, l.z, l.h, l.steigung); return l.quer ? mal(m, drehY(-Math.atan(l.quer))) : m; };
/** Rad-Einschlag aus dem Lenkrad-Winkel (Bogenmaß, + = links) über die übliche Lenkübersetzung, höchstens ±0,55 */
const radEinschlag = (a: Auto3d) => Math.max(-0.55, Math.min(0.55, (Number.isFinite(a.lenkung) ? a.lenkung! : 0) / LENK_UEBERSETZUNG[a.typ]));
/** Maße des Autos: die eigenen (einzelne Autos bringen sie mit), sonst die der Fahrzeugart */
const eigene = (a: Auto3d) => autoFuer(a.bau)?.masse;
const radMass = (a: Auto3d, achse: "vorn" | "hinten") => eigene(a)?.[achse] ?? (achse === "vorn" ? VORDERRAD : HINTERRAD)[a.typ];
const halbeLaenge = (a: Auto3d) => eigene(a)?.halb ?? HALBE_LAENGE[a.typ];
/** Bremslicht 0…1 aus dem Bremspedal an der Stelle des Autos (an ab ~3 %, voll ab ~15 % – wie ein echtes Bremslicht) */
function bremsLicht(a: Auto3d): number {
  const b = a.pedale?.b;
  if (!b || !b.length || !Number.isFinite(a.stelle)) return 0;
  const w = b[Math.max(0, Math.min(b.length - 1, Math.round(a.stelle)))];
  return Number.isFinite(w) ? Math.max(0, Math.min(1, (w - 0.03) / 0.12)) : 0;
}
/** Glut der Bremsscheiben 0…1: Bremspedal über die letzten rund 150 m (nur fürs Auge, keine gemessene Temperatur) */
function bremsGlut(a: Auto3d, laenge: number): number {
  const b = a.pedale?.b;
  if (!b || !b.length || !Number.isFinite(a.stelle)) return 0;
  const ds = laenge / RASTER, n = Math.min(b.length, Math.ceil(150 / ds)), i0 = Math.round(a.stelle);
  let w = 0;
  for (let k = 0; k < n; k++) w += (b[(((i0 - k) % b.length) + b.length) % b.length] || 0) * Math.exp((-k * ds) / 45) * (ds / 45);
  return Math.max(0, Math.min(1, (w - 0.35) / 0.5));
}
/** echt = Modell aus Blender (auto-datei.ts); bis = nur die ersten Ecken zeichnen (Haube im Cockpit); hell = Licht darin */
type Teil = { p: Puffer; m: M4; rad: number; koerper?: boolean; echt?: boolean; bis?: number; hell?: number; /** Rad aus Blender */ felge?: boolean };
const KEIN_RADHAUS = [0, 0, 0, 0] as const;
/** Öffnungen der Radhäuser: [y vorn, y hinten, Halbmesser vorn, hinten]; Formelwagen haben keine */
const radhausMasse = (t: AutoTyp) => (t === "formel" ? KEIN_RADHAUS
  : [VORDERRAD[t].y, HINTERRAD[t].y, VORDERRAD[t].r + RADHAUS_LUFT.vorn, HINTERRAD[t].r + RADHAUS_LUFT.hinten] as const);
const punktIn = (m: M4, p: V3): V3 => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
];
/** Kehrmatrix (für die Blickrichtung je Bildpunkt am Himmel) */
function invertieren(m: M4): M4 {
  const i = new Float32Array(16);
  i[0] = m[5] * m[10] * m[15] - m[5] * m[11] * m[14] - m[9] * m[6] * m[15] + m[9] * m[7] * m[14] + m[13] * m[6] * m[11] - m[13] * m[7] * m[10];
  i[4] = -m[4] * m[10] * m[15] + m[4] * m[11] * m[14] + m[8] * m[6] * m[15] - m[8] * m[7] * m[14] - m[12] * m[6] * m[11] + m[12] * m[7] * m[10];
  i[8] = m[4] * m[9] * m[15] - m[4] * m[11] * m[13] - m[8] * m[5] * m[15] + m[8] * m[7] * m[13] + m[12] * m[5] * m[11] - m[12] * m[7] * m[9];
  i[12] = -m[4] * m[9] * m[14] + m[4] * m[10] * m[13] + m[8] * m[5] * m[14] - m[8] * m[6] * m[13] - m[12] * m[5] * m[10] + m[12] * m[6] * m[9];
  i[1] = -m[1] * m[10] * m[15] + m[1] * m[11] * m[14] + m[9] * m[2] * m[15] - m[9] * m[3] * m[14] - m[13] * m[2] * m[11] + m[13] * m[3] * m[10];
  i[5] = m[0] * m[10] * m[15] - m[0] * m[11] * m[14] - m[8] * m[2] * m[15] + m[8] * m[3] * m[14] + m[12] * m[2] * m[11] - m[12] * m[3] * m[10];
  i[9] = -m[0] * m[9] * m[15] + m[0] * m[11] * m[13] + m[8] * m[1] * m[15] - m[8] * m[3] * m[13] - m[12] * m[1] * m[11] + m[12] * m[3] * m[9];
  i[13] = m[0] * m[9] * m[14] - m[0] * m[10] * m[13] - m[8] * m[1] * m[14] + m[8] * m[2] * m[13] + m[12] * m[1] * m[10] - m[12] * m[2] * m[9];
  i[2] = m[1] * m[6] * m[15] - m[1] * m[7] * m[14] - m[5] * m[2] * m[15] + m[5] * m[3] * m[14] + m[13] * m[2] * m[7] - m[13] * m[3] * m[6];
  i[6] = -m[0] * m[6] * m[15] + m[0] * m[7] * m[14] + m[4] * m[2] * m[15] - m[4] * m[3] * m[14] - m[12] * m[2] * m[7] + m[12] * m[3] * m[6];
  i[10] = m[0] * m[5] * m[15] - m[0] * m[7] * m[13] - m[4] * m[1] * m[15] + m[4] * m[3] * m[13] + m[12] * m[1] * m[7] - m[12] * m[3] * m[5];
  i[14] = -m[0] * m[5] * m[14] + m[0] * m[6] * m[13] + m[4] * m[1] * m[14] - m[4] * m[2] * m[13] - m[12] * m[1] * m[6] + m[12] * m[2] * m[5];
  i[3] = -m[1] * m[6] * m[11] + m[1] * m[7] * m[10] + m[5] * m[2] * m[11] - m[5] * m[3] * m[10] - m[9] * m[2] * m[7] + m[9] * m[3] * m[6];
  i[7] = m[0] * m[6] * m[11] - m[0] * m[7] * m[10] - m[4] * m[2] * m[11] + m[4] * m[3] * m[10] + m[8] * m[2] * m[7] - m[8] * m[3] * m[6];
  i[11] = -m[0] * m[5] * m[11] + m[0] * m[7] * m[9] + m[4] * m[1] * m[11] - m[4] * m[3] * m[9] - m[8] * m[1] * m[7] + m[8] * m[3] * m[5];
  i[15] = m[0] * m[5] * m[10] - m[0] * m[6] * m[9] - m[4] * m[1] * m[10] + m[4] * m[2] * m[9] + m[8] * m[1] * m[6] - m[8] * m[2] * m[5];
  const det = m[0] * i[0] + m[1] * i[4] + m[2] * i[8] + m[3] * i[12];
  if (!det) return i;
  for (let k = 0; k < 16; k++) i[k] /= det;
  return i;
}

// ---------------------------------------------------------------- Szene
export type Kamera3d = "verfolger" | "cockpit" | "oben";
export type Auto3d = {
  /** Raster-Stelle mit Bruchteil */
  stelle: number; farbe: string; name: string; typ: AutoTyp;
  /** eigenes Modell oder Bauform (auto-datei.ts); fehlt = einfacheres Modell der Fahrzeugart */
  bau?: AutoForm;
  /** Fahrlinie (GPS aus der Telemetrie-Datei oder aus den Fahrdaten, siehe fahrspur.ts) */
  pfad: Pfad | null; pedale: Pedale | null;
  /** seitlich versetzen (nur ohne Pfad) */
  versatz?: number;
  /** im Cockpit: Lenkwinkel (Bogenmaß, + = links wie bei iRacing), Tempo km/h, Gang */
  lenkung?: number; tempo?: number; gang?: number;
  /** für den Bildschirm im Lenkrad: Zeit seit der Ziellinie (s) und Abstand zur anderen Runde (s, + = hinten) */
  zeit?: number; abstand?: number | null;
  /** Schwimmwinkel (Bogenmaß, + = Nase rechts der Fahrtrichtung) – gemessen (fahrverhalten.ts: balance) */
  schwimm?: number;
  /** Unter-/Übersteuern je Raster-Stelle in Grad (+ = Übersteuern, − = Untersteuern) und Gegenlenken – fahrverhalten.ts */
  balance?: { grad: ArrayLike<number>; gegen: ArrayLike<number> } | null;
  /** Lackierung (Wunsch 07.12., lackierung.ts): Stil, drei Farben, Startnummer – fehlt = einfarbig in „farbe“ */
  lack?: AutoLack;
};
/** Wo die Startnummer sitzt (Meter am Auto): Seite [y0, y1, z0, z1] bei |x| von–bis, oben [halbe Breite, y0, y1, z ab] */
const NUMMER_FELD: Record<AutoTyp, { seite: [number, number, number, number]; seiteX: [number, number]; dach: [number, number, number, number] }> = {
  gt: { seite: [-0.5, 0.42, 0.28, 0.76], seiteX: [0.7, 1.2], dach: [0.3, -0.62, -0.02, 1.1] },
  cup: { seite: [-0.42, 0.44, 0.34, 0.8], seiteX: [0.6, 1.1], dach: [0.3, -0.72, -0.1, 1.15] },
  formel: { seite: [-1.15, -0.45, 0.62, 0.95], seiteX: [0.05, 0.3], dach: [0.13, 1.5, 2.25, 0.33] },
  prototyp: { seite: [-2.45, -1.85, 0.77, 1.0], seiteX: [0.0, 0.1], dach: [0.3, 1.3, 1.95, 0.38] },
};
/** Blendstreifen oben in der Frontscheibe (1024×96) */
function blendstreifenMalen(f: BildFarben): HTMLCanvasElement | null {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 96;
  const g = c.getContext("2d");
  if (!g) return null;
  g.fillStyle = "#0b0c10";
  g.fillRect(0, 0, 1024, 96);
  // schräge Balken in den Farben der Welt, in der Mitte der Schriftzug
  const balken = (x: number, breit: number, farbe: string) => {
    g.fillStyle = farbe;
    g.beginPath();
    g.moveTo(x + 26, 0);
    g.lineTo(x + 26 + breit, 0);
    g.lineTo(x + breit, 96);
    g.lineTo(x, 96);
    g.fill();
  };
  balken(-60, 330, f.beruehrt);
  balken(284, 16, f.aktion);
  balken(728, 330, f.beruehrt);
  balken(698, 16, f.aktion);
  schriftzugMalen(g, "GSRA", 512, 50, 52, "#ffffff", 11);
  return c;
}
/** gerade Schrift im Rennlook (renn-schrift.ts), Mitte bei x, y; hoch = Höhe der Buchstaben */
function schriftzugMalen(g: CanvasRenderingContext2D, text: string, x: number, y: number, hoch: number, farbe: string, dick: number) {
  const z = schriftzug(text), k = hoch / 10;
  g.save();
  g.translate(x - (z.breite * k) / 2, y - hoch / 2);
  g.scale(k, k);
  g.strokeStyle = farbe;
  g.lineWidth = dick / k;
  g.lineJoin = "miter";
  g.lineCap = "butt";
  g.stroke(new Path2D(z.d));
  g.restore();
}
const blenden = new WeakMap<AutoDatei, [number, number, number, number] | null>();
/** Blendstreifen aus der Frontscheibe des Modells: Oberkante in der Mitte, Abfall nach außen, Höhe, halbe Breite */
export function blendeFuer(a: AutoDatei): [number, number, number, number] | null {
  let b = blenden.get(a);
  if (b !== undefined) return b;
  const e = a.ecken, mitte: number[] = [], aussen: Array<[number, number]> = [];
  let neig = 0, zahl = 0, breit = 0;
  for (let i = a.glas; i < a.folge.length; i++) {
    const o = a.folge[i] * 10, x = Math.abs(e[o]), y = e[o + 1], z = e[o + 2];
    if (y < 0 || y > 1.35 || z < 0.8 || e[o + 4] < 0.2 || Math.abs(e[o + 3]) > 0.75) continue;
    if (x < 0.12) mitte.push(z);
    else aussen.push([x, z]);
    breit = Math.max(breit, x);
    neig += e[o + 4];
    zahl++;
  }
  const oben = Math.max(...mitte, 0), rand = Math.max(...aussen.filter(([x]) => x > breit * 0.55 && x < breit * 0.7).map(([, z]) => z), 0);
  b = zahl > 30 && oben > 0.9 && rand > 0.8 && breit > 0.4 ? [oben, Math.max(0, (oben - rand) / (breit * 0.625) ** 2), 0.115 * Math.max(0.3, neig / zahl), breit] : null;
  blenden.set(a, b);
  return b;
}
/** Bild der Startnummer (256×128): helles Feld mit dunkler Zahl, unten ein Band mit GSRA */
function nummerBildMalen(nummer: string): HTMLCanvasElement | null {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const g = c.getContext("2d");
  if (!g) return null;
  g.clearRect(0, 0, 256, 128);
  g.fillStyle = "rgba(246,246,242,1)";
  g.beginPath();
  g.roundRect(40, 6, 176, 116, 18);
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = bildFarben().beruehrt;
  g.fillRect(40, 96, 176, 26);
  g.fillStyle = bildFarben().aktion;
  g.fillRect(40, 93, 176, 3);
  g.restore();
  schriftzugMalen(g, "GSRA", 128, 109.5, 12.5, "#ffffff", 3);
  g.fillStyle = "#111";
  g.textAlign = "center";
  g.textBaseline = "middle";
  const groesse = nummer.length >= 3 ? 74 : 88;
  g.font = `800 ${groesse}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`;
  g.fillText(nummer.slice(0, 3), 128, 54, 160);
  return c;
}
export type Bild3d = {
  kamera: Kamera3d;
  /** Einzeln: Kamera am Auto „folgen“, die Referenz (Index 0) durchscheinend. Geteilt: je Auto ein Bild */
  geteilt: boolean;
  folgen: number;
  linie: "keine" | "renn" | "pedale" | "balance";
  /** Ideallinie als weiße Strichlinie (22.12.) */
  ideal?: Pfad | null;
  marken?: Array<{ i: number; text: string; wichtig?: boolean }>;
  text?: string;
  /** Minikarte oben rechts (Standard: an) */
  karte?: boolean;
  /** Zoom (Wunsch 04.12., nicht im Cockpit): 1 = Standard, größer = näher dran */
  zoom?: number;
  /** frei gedreht/verschoben (Wunsch 06.12., nicht im Cockpit) */
  blick?: Blick;
  /** Gang, Tempo und Balance unten im Bild (Standard: an) */
  anzeigen?: boolean;
  /** Flächen, die für eigene Einblendungen frei bleiben (Video) */
  frei?: ReadonlyArray<{ x: number; y: number; w: number; h: number }>;
};
/** Klickbare Stellen im letzten Bild (CSS-Pixel): Kurvennummern und die Minikarte */
type Treffer = { marken: Array<{ x: number; y: number; w: number; h: number; i: number }>; karte: { x: number; y: number; groesse: number } | null };

/** Richtung zur Sonne, wenn die Runde keinen Sonnenstand kennt: rund 31° hoch – lange, warme Schatten (vorher 43°) */
const SONNE = norm([0.5, -0.64, 0.49]);
/** Wetter der gezeigten Runde (runden.ts: Bedingungen): Sonne [Höhe, Richtung ab Nord] im Bogenmaß, Himmel 0 klar … 3 bedeckt,
 *  Nässe 1 trocken … 7, Regen in Prozent */
export type Wetter3d = { sonne?: [number, number]; himmel?: number; naesse?: number; regen?: number };
/** Sonne, Licht, Bewölkung und Nässe fürs Bild. Nachts (Sonne unter 4°) bleibt das Tageslicht, sonst sähe man nichts */
export function wetterFuerBild(w: Wetter3d | null | undefined): { sonne: V3; licht: V3; decke: number; nass: number; regen: number } {
  let sonne = SONNE;
  if (w?.sonne && w.sonne[0] > 0.07) {
    const [hoch, r] = w.sonne;
    sonne = [Math.sin(r) * Math.cos(hoch), Math.cos(r) * Math.cos(hoch), Math.sin(hoch)];
  }
  // tief stehende Sonne: schwächer und wärmer; hoch stehende: weißer
  const t = Math.max(0, Math.min(1, (Math.asin(sonne[2]) - 0.07) / 0.47)), u = Math.max(0, Math.min(1, (Math.asin(sonne[2]) - 0.54) / 0.5));
  const decke = w?.himmel == null ? 0 : [-1, 0, 0.55, 1][Math.max(0, Math.min(3, Math.round(w.himmel)))];
  const kraft = (1.9 + 1.1 * t + 0.25 * u) * (decke > 0 ? 1 - 0.86 * decke : 1);
  return { sonne, decke, regen: Math.max(0, Math.min(1, (w?.regen ?? 0) / 100)), nass: Math.max(0, Math.min(1, ((w?.naesse ?? 1) - 2) / 4)), licht: [kraft, kraft * (0.68 + 0.22 * t + 0.05 * u), kraft * (0.4 + 0.36 * t + 0.12 * u)] };
}
/** Farbe hinter allem (nur sichtbar, solange noch nichts gezeichnet ist) */
const GRUNDFARBE: V3 = [0.7, 0.75, 0.81];

/** ecken = Ecken zum Zeichnen (drei je Dreieck); idx = Nummern gemeinsamer Ecken (ecken-teilen.ts) */
type Puffer = { vao: WebGLVertexArrayObject; buf: WebGLBuffer; ecken: number; idx?: WebGLBuffer };

export class Szene3d {
  readonly leinwand: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  /** Fassungen des Bildpunkt-Rechners: Boden (Strecke, Wiese, Linien) und je Fahrzeugart eine fürs Auto. u = null: läuft
   *  noch im Hintergrund durch den Übersetzer des Grafiktreibers (nur beim allerersten Mal, danach liegt es im Speicher) */
  private fassungen: Partial<Record<"boden" | AutoTyp, { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> | null }>> = {};
  private parallel: { readonly COMPLETION_STATUS_KHR: number } | null = null;
  private progHimmel: WebGLProgram;
  private progTiefe: WebGLProgram;
  private ut: Record<string, WebGLUniformLocation | null> = {};
  private leer: WebGLVertexArrayObject;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private uh: Record<string, WebGLUniformLocation | null> = {};
  /** erst beim ersten Regen übersetzt */
  private regen: { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> } | null = null;
  private strecke: Strecke3d | null = null;
  private boden: Puffer | null = null;
  private auflage: Puffer | null = null;
  private stuecke: { liste: Stueck[]; rest: number; auflageRest: number } = { liste: [], rest: 0, auflageRest: 0 };
  private linien = new Map<string, Puffer>();
  private modelle = new Map<string, Puffer>();
  private schatten: Puffer;
  private kartenPfad: { s: Strecke3d; groesse: number; pfad: Path2D; x: (x: number) => number; y: (y: number) => number } | null = null;
  /** Oberflächen und Nachbearbeitung (22.12.); null, solange nicht angelegt bzw. nicht möglich */
  private flecken: WebGLTexture | null = null;
  private asphalt: WebGLTexture | null = null;
  private rasen: WebGLTexture | null = null;
  private texturGroesse = 0;
  private himmel: Himmel | null = null;
  private wetter = wetterFuerBild(null);
  private wetterSchluessel = "";
  private nach: Nachbild | null = null;
  private gummi: WebGLTexture | null = null;
  private gummiSchluessel = "";
  private leerBild: WebGLTexture;
  private halme: { vao: WebGLVertexArrayObject; buf: WebGLBuffer; je: number; ecken: number } | null = null;
  private halmForm: Puffer | null = null;
  private programm: (vs: string, fs: string, attribute: string[]) => WebGLProgram;
  /** Blick des letzten Bildes je Bildbereich (Bewegungsunschärfe) */
  private altBlick: Array<{ vp: M4; auge: V3; zeit: number } | null> = [];
  /** gerade gezeichnet: echte Helligkeiten ins Zwischenbild? */
  private hdr = false;
  /** ruft, wenn sich das Bild ohne neue Daten ändert (Himmel fertig gerechnet) */
  neuZeichnen: (() => void) | null = null;
  /** Bilder der Startnummern (höchstens ein paar – meist nur deine) */
  private nummern = new Map<string, WebGLTexture>();
  private zier: { schl: string; t: WebGLTexture } | null = null;
  verloren = false;
  /** Qualitätsstufe (grafik.ts); setzen mit grafikSetzen */
  private profil: GrafikProfil = PROFILE.niedrig;
  /** Schattenkarte (Tiefe aus Sicht der Sonne, 2 × 2 Felder – je Auto eins) */
  private schattenTex: WebGLTexture | null = null;
  private schattenFb: WebGLFramebuffer | null = null;
  private schattenGroesse = 0;
  private schattenZahl = 0;
  private schattenVersatz = 0.03;
  private lichtVP = new Float32Array(64);
  /** Drehen der Räder je Auto: zurückgelegter Weg im letzten Bild und ob die Felge verwischt gezeigt wird */
  private dreh: Array<{ weg: number; unscharf: boolean }> = [];
  private drehZeit = 0;
  /** Video (video-export.ts): feste Größe (b × h Zeichenpunkte, mass Bildpunkte je Zeichenpunkt) und eigene Uhr in ms statt
   *  Bildschirm und Rechneruhr – so sind Räder und Bewegungsunschärfe richtig, egal wie lange ein Bild rechnet */
  private film: { b: number; h: number; mass: number; zeit: number } | null = null;
  /** ruckelt es trotz kleinster Schärfe dauerhaft (für „Automatisch“: eine Stufe herunter) */
  zuLangsam: (() => void) | null = null;

  static erstellen(): Szene3d | null {
    try {
      // Kantenglättung macht das Zwischenbild (nachbild.ts); in der Zeichenfläche selbst kostete sie nur doppelt. Ältere
      // Geräte ohne solche Zwischenbilder bekommen sie wie bisher direkt
      const holen = (antialias: boolean) => {
        const c = document.createElement("canvas"), gl = c.getContext("webgl2", { antialias, alpha: false, powerPreference: "high-performance" });
        return gl ? { c, gl } : null;
      };
      let a = holen(false);
      if (a && !a.gl.getExtension("EXT_color_buffer_float") && !a.gl.getExtension("EXT_color_buffer_half_float")) a = holen(true) ?? a;
      return a ? new Szene3d(a.c, a.gl) : null;
    } catch (e) {
      console.warn("3D-Ansicht nicht verfügbar:", e);
      return null;
    }
  }

  private constructor(c: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.leinwand = c;
    this.gl = gl;
    c.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.verloren = true; });
    const shader = (art: number, text: string) => {
      const s = gl.createShader(art)!;
      gl.shaderSource(s, text);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "Shader");
      return s;
    };
    this.parallel = gl.getExtension("KHR_parallel_shader_compile") as { COMPLETION_STATUS_KHR: number } | null;
    const programm = (vs: string, fs: string, attribute: string[]) => {
      const p = gl.createProgram()!;
      gl.attachShader(p, shader(gl.VERTEX_SHADER, vs));
      gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs));
      attribute.forEach((a, i) => gl.bindAttribLocation(p, i, a));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "Programm");
      return p;
    };
    this.programm = programm;
    this.fassungStarten("boden");
    this.progHimmel = programm(VS_HIMMEL, FS_HIMMEL, []);
    for (const n of ["uKehr", "uSonne", "uPano", "uMitPano", "uHdr"]) this.uh[n] = gl.getUniformLocation(this.progHimmel, n);
    this.progTiefe = programm(VS_TIEFE, FS_TIEFE, ["aPos", "aNor", "aCol"]);
    for (const n of ["uVP", "uM", "uRadhaus", "uGlas"]) this.ut[n] = gl.getUniformLocation(this.progTiefe, n);
    this.leer = gl.createVertexArray()!;
    this.schatten = this.hochladen(schattenGeometrie());
    this.schattenKarte(0);
    this.leerBild = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.leerBild);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    this.nach = Nachbild.erstellen(gl, programm);
    // Himmel als Rundum-Bild: braucht dieselben Zwischenbilder wie die Nachbearbeitung; sonst bleibt der einfache Himmel
    if (this.nach) {
      try {
        this.himmel = new Himmel(gl, programm, LICHT_GLSL, SONNE);
        this.himmel.bereit = () => this.neuZeichnen?.();
      } catch (e) {
        console.warn("Himmel-Rundumbild nicht möglich:", e);
      }
    }
    this.oberflaechenSetzen();
  }

  /** Übersetzen anstoßen, ohne darauf zu warten */
  private fassungStarten(f: "boden" | AutoTyp) {
    if (this.fassungen[f]) return;
    const gl = this.gl, p = gl.createProgram()!;
    const text = f === "boden" ? FS_BODEN : FS_AUTO(f === "formel" ? 1 : f === "prototyp" ? 2 : f === "cup" ? 3 : 0);
    for (const [art, t] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, text]] as const) {
      const s = gl.createShader(art)!;
      gl.shaderSource(s, t);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    ["aPos", "aNor", "aCol", "aInst"].forEach((a, i) => gl.bindAttribLocation(p, i, a));
    gl.linkProgram(p);
    this.fassungen[f] = { p, u: null };
  }
  /** fertiges Programm (wartet notfalls, bis der Treiber so weit ist) */
  private fassung(f: "boden" | AutoTyp): { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> } {
    this.fassungStarten(f);
    const e = this.fassungen[f]!, gl = this.gl;
    if (!e.u) {
      if (!gl.getProgramParameter(e.p, gl.LINK_STATUS) && !gl.isContextLost()) {
        const s = gl.getAttachedShaders(e.p)?.map((x) => gl.getShaderInfoLog(x)).filter(Boolean).join("; ");
        throw new Error(gl.getProgramInfoLog(e.p) || s || "Programm");
      }
      e.u = {};
      for (const n of ["uVP", "uM", "uFarbe", "uLicht", "uAuge", "uDichte", "uAlpha", "uHell", "uAo", "uBremse", "uFarbe2", "uFarbe3", "uStil", "uNummer", "uMitNummer", "uSeite", "uSeiteX", "uDach",
        "uSonnenLicht", "uNass", "uSchattenKarte", "uLichtVP", "uSchattenZahl", "uSchattenTexel", "uSchattenVersatz", "uProben", "uDetail", "uRadR",
        "uPano", "uMitPano", "uAsphalt", "uRasen", "uGummi", "uMitGummi", "uLaenge", "uAnzeige", "uRadhaus", "uGlut", "uHdr", "uHalmWeit", "uFlecken", "uEcht", "uKlar", "uRad", "uBlende", "uZier"]) e.u[n] = gl.getUniformLocation(e.p, n);
    }
    return e as { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> };
  }
  /** Kann mit diesen Fahrzeugarten sofort gezeichnet werden? Fehlende Programme werden im Hintergrund übersetzt (beim
   *  allerersten Öffnen einige Sekunden) – so bleibt die App dabei bedienbar statt zu stehen */
  bereitFuer(typen: readonly AutoTyp[], bau: readonly (AutoForm | undefined)[] = []): boolean {
    if (this.verloren) return true;
    for (const t of typen) this.fassungStarten(t);
    if ([...bau, ...typen.map((t) => `lenkrad-${t}` as const)].map((b) => !b || autoBereit(b)).includes(false)) return false;
    if (!this.parallel) return true;
    const gl = this.gl, status = this.parallel.COMPLETION_STATUS_KHR;
    return (["boden", ...typen] as const).every((f) => this.fassungen[f]!.u || gl.getProgramParameter(this.fassungen[f]!.p, status) === true);
  }

  /** Oberflächen und Himmel in der Feinheit der Qualitätsstufe (nur, wenn sie sich ändert) */
  private oberflaechenSetzen() {
    const p = this.profil, gl = this.gl;
    if (this.texturGroesse !== p.textur) {
      this.texturGroesse = p.textur;
      for (const t of [this.asphalt, this.rasen]) if (t) gl.deleteTexture(t);
      if (!this.flecken) this.flecken = fleckenTextur(gl, p.aniso >= 8 ? 2 : 1);
      this.asphalt = asphaltTextur(gl, this.programm, p.textur, p.aniso);
      this.rasen = rasenTextur(gl, p.textur, p.aniso);
    }
    this.himmel?.rechnen(p.himmel[0], p.himmel[1]);
  }

  /** Gummiabrieb aus den gezeigten Fahrlinien (je Reifen), in Bremszonen und Kurven kräftiger, Striche beim Rutschen */
  private gummiSetzen(autos: Auto3d[]) {
    const s = this.strecke!, mit = autos.filter((a) => a.pfad), schl = mit.map((a) => `${this.id(a.pfad)}|${this.id((a.pedale?.b as object) ?? null)}|${this.id((a.balance?.grad as object) ?? null)}`).join(";");
    const extra = this.spuren.map((p) => this.id(p)).join(",");
    if (this.gummiSchluessel === `${schl}#${extra}`) return;
    this.gummiSchluessel = `${schl}#${extra}`;
    if (!mit.length && !this.spuren.length) {
      if (this.gummi) this.gl.deleteTexture(this.gummi);
      this.gummi = null;
      return;
    }
    const quer = (p: Pfad) => {
      const q = new Float32Array(s.n);
      for (let i = 0; i < s.n; i++) q[i] = (p.x[i] - s.x[i]) * Math.cos(s.h[i]) - (p.y[i] - s.y[i]) * Math.sin(s.h[i]);
      return q;
    };
    const gezeigt = new Set(mit.map((a) => a.pfad));
    const spuren: GummiSpur[] = this.spuren.filter((p) => !gezeigt.has(p)).map((p) => ({ quer: quer(p), kraft: this.kurvenKraft() }));
    for (const a of mit) {
      const kraft = new Float32Array(s.n), strich = new Float32Array(s.n), kk = this.kurvenKraft();
      for (let i = 0; i < s.n; i++) {
        const j = Math.min(RASTER, Math.round(i / FEIN)), g = a.balance?.grad[j] ?? 0, br = a.pedale?.b[j] ?? 0;
        kraft[i] = kk[i] + Math.max(0, br - 0.25) * 1.3;
        strich[i] = Math.max(0, balanceStaerke(g) - 0.25) * 1.1;
      }
      spuren.push({ quer: quer(a.pfad!), kraft, strich });
    }
    const breite = this.profil.details ? 256 : 128;
    this.gummi = gummiHochladen(this.gl, this.gummi, gummiBild(spuren, s.halbL, s.halbR, s.n, breite), breite, s.n, this.profil.aniso);
  }
  /** weitere gefahrene Linien dieser Strecke (nur für die Gummispur) */
  private spuren: Pfad[] = [];
  spurenSetzen(p: Pfad[]) {
    this.spuren = p;
  }
  private kraftMerken: { s: Strecke3d; w: Float32Array } | null = null;
  /** in Kurven bleibt mehr Gummi liegen als auf der Geraden */
  private kurvenKraft(): Float32Array {
    const s = this.strecke!;
    if (this.kraftMerken?.s !== s) this.kraftMerken = { s, w: Float32Array.from(s.kr.subarray(0, s.n), (k) => 0.7 + 0.9 * Math.min(1, Math.abs(k) * 60)) };
    return this.kraftMerken.w;
  }

  /** Qualitätsstufe setzen (grafik.ts): Schattenkarte, Pixeldichte, Details. Gleiche Stufe: nichts zu tun. */
  grafikSetzen(p: GrafikProfil) {
    if (this.profil === p) return;
    const neuesGelaende = this.profil.details !== p.details || this.profil.halme !== p.halme;
    this.profil = p;
    this.regler.neu(p.minSchaerfe);
    this.schattenKarte(p.schatten);
    this.oberflaechenSetzen();
    this.gummiSchluessel = "";
    // Gelände in anderer Feinheit
    if (neuesGelaende && this.strecke) {
      const s = this.strecke;
      this.strecke = null;
      this.streckeSetzen(s);
    }
  }
  get stufe(): GrafikProfil["stufe"] {
    return this.profil.stufe;
  }
  /** was das Gerät kann (für „Automatisch“) */
  geraet(): GeraetInfo {
    return geraetLesen(this.gl);
  }

  /** Schattenkarte anlegen (Kantenlänge; 0 = nur ein Platzhalter, damit der Bildpunkt-Rechner immer eine Karte hat) */
  private schattenKarte(groesse: number) {
    const gl = this.gl, g = Math.max(1, Math.min(groesse, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number));
    if (this.schattenTex && this.schattenGroesse === g) return;
    if (this.schattenTex) gl.deleteTexture(this.schattenTex);
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, g, g);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.activeTexture(gl.TEXTURE0);
    this.schattenTex = t;
    this.schattenGroesse = g;
    if (!this.schattenFb) this.schattenFb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.schattenFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    const fertig = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    // ohne vollständige Karte: kein Sonnenschatten (der weiche Schatten unter dem Auto bleibt)
    if (!fertig) this.schattenGroesse = 1;
  }

  /**
   * Schattenkarte zeichnen: je Auto ein Feld, Blick der Sonne als Parallelprojektion auf einen Würfel um das Auto (so
   * bleibt der Schatten auch bei weit auseinander fahrenden Autos scharf). werfer(k) = Teile des Autos k, die Schatten
   * werfen (null = keins, z. B. die durchscheinende Referenz).
   */
  private schattenRechnen(autos: Auto3d[], lagen: Array<{ x: number; y: number; z: number }>, werfer: (k: number) => Teil[] | null) {
    this.schattenZahl = 0;
    const G = this.schattenGroesse;
    if (this.profil.schatten <= 0 || G < 256 || !this.schattenFb) return;
    const gl = this.gl, F = G / 2;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.schattenFb);
    gl.viewport(0, 0, G, G);
    gl.scissor(0, 0, G, G);
    gl.depthMask(true);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.progTiefe);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.disable(gl.BLEND);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.6, 3);
    let k = 0, halbMax = 0;
    autos.forEach((a, i) => {
      if (k >= 4) return;
      const teile = werfer(i);
      if (!teile) return;
      const l = lagen[i], halb = halbeLaenge(a) + 1.0;
      halbMax = Math.max(halbMax, halb);
      const mitte: V3 = [l.x, l.y, l.z + 0.6];
      const S = this.wetter.sonne, auge: V3 = [mitte[0] + S[0] * 16, mitte[1] + S[1] * 16, mitte[2] + S[2] * 16];
      const vp = mal(parallel(halb, 6, 26), blick(auge, mitte, S[2] > 0.98 ? [0, 1, 0] : [0, 0, 1]));
      gl.viewport((k % 2) * F, Math.floor(k / 2) * F, F, F);
      gl.scissor((k % 2) * F, Math.floor(k / 2) * F, F, F);
      gl.uniformMatrix4fv(this.ut.uVP, false, vp);
      const rh = radhausMasse(a.typ);
      for (const t of teile) {
        const o = t.koerper && !t.echt ? rh : KEIN_RADHAUS;
        gl.uniform4f(this.ut.uRadhaus, o[0], o[1], o[2], o[3]);
        gl.uniformMatrix4fv(this.ut.uM, false, t.m);
        gl.bindVertexArray(t.p.vao);
        this.dreiecke(t.p, 0, t.bis);
      }
      this.lichtVP.set(vp, k * 16);
      k++;
    });
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.schattenZahl = k;
    // Versatz entlang der Normale: gut drei Bildpunkte der Karte
    this.schattenVersatz = (3.2 * 2 * halbMax) / F;
  }

  private uhr(): number {
    return this.film ? this.film.zeit : performance.now();
  }
  /** Video beginnen bzw. das nächste Bild stellen; null = zurück zur normalen Ansicht */
  filmSetzen(f: { b: number; h: number; mass: number; zeit: number } | null) {
    if (!f !== !this.film) {
      this.altBlick = [];
      this.dreh = [];
      this.drehZeit = -1e6;
      this.letztesZiel = null;
    }
    this.film = f;
  }
  /** Ist der Himmel fertig gerechnet? */
  get himmelFertig(): boolean {
    return !this.himmel || this.himmel.fertig;
  }

  /** Weg der Räder fürs Drehen: einmal je Bild (nicht für die kleine Kurvenansicht im selben Bild) */
  private raederBewegen(autos: Auto3d[]) {
    const s = this.strecke!, jetzt = this.uhr();
    if (jetzt - this.drehZeit < 6) return;
    this.drehZeit = jetzt;
    autos.forEach((a, k) => {
      const weg = (a.stelle / RASTER) * s.laenge;
      const z = this.dreh[k] ?? (this.dreh[k] = { weg, unscharf: false });
      // Drehung der Felge seit dem letzten Bild (Bogenmaß): ab ~0,3 sieht man im Video keine Speichen mehr
      const schritt = Math.abs(weg - z.weg) / radMass(a, "hinten").r;
      z.unscharf = z.unscharf ? schritt > 0.2 : schritt > 0.3;
      z.weg = weg;
    });
  }

  /**
   * Teile eines Autos: Körper (bzw. im Cockpit der Innenraum) und vier Räder – vorn mit dem Lenkwinkel der Runde
   * eingeschlagen (Wunsch 06.12.), alle um ihre Achse gedreht nach dem gefahrenen Weg (Wunsch 07.12.).
   * rad = Halbmesser (für die verwischte Felge), sonst 0. offen = ohne Scheiben, dafür mit Innenraum und Fahrer (die
   * Scheiben kommen danach durchsichtig darüber: scheibenMalen).
   */
  private autoTeile(a: Auto3d, m: M4, k: number, innen: boolean, offen = false): Teil[] {
    const neu = autoFuer(a.bau), echt = neu && { p: this.modell(`auto-${a.bau}`, () => neu), m, rad: 0, koerper: true, echt: true };
    const masse = neu?.masse, felge = masse && autoFuer(masse.felge);
    const liste: Teil[] = innen && echt
      ? [{ p: masse && a.typ !== "formel" ? this.modell(`innen-${a.bau}`, () => innenraumNach(masse, false, ohneDach(a.bau), imKaefig(a.bau), /^dirt-/.test(a.bau ?? "")).daten) : this.modell(`innen-${a.typ}-ohne-haube`, () => innenraumFuer(a.typ, false).daten), m, rad: 0 }, { ...echt, bis: neu.haube }]
      : [innen
      ? { p: this.modell(`innen-${a.typ}`, () => innenraumFuer(a.typ).daten), m, rad: 0 }
      : echt ? echt
      : { p: this.modell(`koerper-${a.typ}`, () => koerperFuer(a.typ).daten), m, rad: 0, koerper: true }];
    if (offen && masse && echt) {
      liste[0] = { ...echt, bis: neu.glas };
      liste.push({ p: this.modell(`innen-${a.bau}-aussen`, () => einpassen(innenraumNach(masse, true), neu).daten), m, rad: 0, hell: 0.5 }, { p: this.modell(`fahrer-${a.bau}`, () => fahrerNach(masse).daten), m, rad: 0, hell: 0.6 });
      const rad = autoFuer(`lenkrad-${a.typ}`);
      if (rad) liste.push({ p: this.modell(`lenkrad-neu-${a.typ}`, () => rad), m: this.lenkradLage(a, m), rad: 0, echt: true, hell: 0.6 });
    }
    // im geschlossenen Cockpit sieht man die Räder nicht
    if (innen && a.typ !== "formel" && !raederFrei(a.bau)) return liste;
    const s = this.strecke!, w = radEinschlag(a), unscharf = this.dreh[k]?.unscharf ?? false;
    const weg = (a.stelle / RASTER) * s.laenge;
    for (const achse of ["vorn", "hinten"] as const) {
      const r = radMass(a, achse);
      // vorwärts rollen: oben nach vorn (+y) = negative Drehung um x
      const drehen = mal(verschieben(0, 0, r.r), mal(drehX(-(weg / r.r) % (2 * Math.PI)), verschieben(0, 0, -r.r)));
      for (const seite of [-1, 1] as const) {
        const lage = achse === "vorn"
          ? mal(verschieben(seite * r.x, r.y, 0), mal(drehZ(w), verschieben(-seite * r.x, 0, 0)))
          : verschieben(0, r.y, 0);
        if (felge) {
          // Rad aus Blender: auf die Maße des Autos gestreckt, Außenseite nach außen; schnell = ohne Speichen, davor der Schleier
          const mass = [r.breite / FELGE_MASS.breite, r.r / FELGE_MASS.r, r.r / FELGE_MASS.r] as const;
          const an = mal(mal(m, mal(lage, drehen)), mal(verschieben(seite * r.x, 0, r.r), mal(drehZ(seite > 0 ? 0 : Math.PI), strecken(...mass))));
          liste.push({ p: this.modell(masse!.felge, () => felge), m: an, rad: 0, echt: true, felge: true, ...(unscharf ? { bis: felge.haube } : {}) });
          // Bremssattel: vorn hinter der Achse, hinten davor; lenkt mit, dreht sich aber nicht (Räder mit Bremse innen haben keinen)
          if (mitSattel(a.typ, masse!.felge)) liste.push({ p: this.modell("sattel", () => bremssattel().daten), m: mal(mal(m, lage), mal(verschieben(seite * r.x, 0, r.r), strecken(seite * mass[0], (achse === "vorn" ? 1 : -1) * mass[1], mass[2]))), rad: 0, echt: true });
          if (unscharf) liste.push({ p: this.modell("schleier", () => radSchleier().daten), m: mal(an, verschieben(0, 0, -SCHLEIER_HOCH)), rad: SCHLEIER_HOCH });
          continue;
        }
        liste.push({ p: this.modell(`rad-${a.typ}-${achse}-${seite}-${unscharf ? "u" : "s"}`, () => radFuer(a.typ, achse, seite, unscharf).daten), m: mal(m, mal(lage, drehen)), rad: r.r });
      }
    }
    return liste;
  }

  /** Lenkrad im Auto: Mitte, Neigung, Drehung mit dem Lenkwinkel der Runde */
  private lenkradLage(a: Auto3d, m: M4): M4 {
    const l = eigene(a)?.lenkrad ?? LENKRAD[a.typ];
    return mal(mal(mal(m, verschieben(l.x, l.y, l.z)), drehX(-l.neigung)), drehY(-(a.lenkung ?? 0)));
  }

  /** Blendstreifen mit GSRA in der gewählten Farbwelt */
  private zierTextur(): WebGLTexture | null {
    const f = bildFarben(), schl = `${f.beruehrt}|${f.aktion}`;
    if (this.zier?.schl === schl) return this.zier.t;
    const bild = blendstreifenMalen(f);
    if (!bild) return null;
    const gl = this.gl, t = gl.createTexture()!;
    if (this.zier) gl.deleteTexture(this.zier.t);
    gl.activeTexture(gl.TEXTURE8);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bild);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.zier = { schl, t };
    return t;
  }

  /** Startnummer als Textur (gemerkt); null ohne Leinwand */
  private nummerTextur(nummer: string): WebGLTexture | null {
    const f = bildFarben(), schl = `${nummer}|${f.beruehrt}|${f.aktion}`;
    let t = this.nummern.get(schl);
    if (t) return t;
    const bild = nummerBildMalen(nummer);
    if (!bild) return null;
    const gl = this.gl;
    if (this.nummern.size >= 6) {
      for (const alt of this.nummern.values()) gl.deleteTexture(alt);
      this.nummern.clear();
    }
    t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bild);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.nummern.set(schl, t);
    return t;
  }

  /** Lackierung eines Autos für die folgenden Flächen setzen (null = einfarbig, ohne Nummer, ohne Einzelheiten) */
  private lackSetzen(a: Auto3d | null) {
    const gl = this.gl, l = a?.lack;
    gl.uniform1f(this.u.uStil, l && l.stil >= 0 ? l.stil : -1);
    const neu = a && autoFuer(a.bau), b = neu ? blendeFuer(neu) : null;
    gl.uniform4f(this.u.uBlende, b?.[0] ?? 0, b?.[1] ?? 0, b?.[2] ?? 1, b?.[3] ?? 0);
    if (l) {
      gl.uniform3f(this.u.uFarbe2, l.farben[1][0], l.farben[1][1], l.farben[1][2]);
      gl.uniform3f(this.u.uFarbe3, l.farben[2][0], l.farben[2][1], l.farben[2][2]);
    }
    const tex = a && l?.nummer ? this.nummerTextur(l.nummer) : null;
    gl.uniform1f(this.u.uMitNummer, tex ? 1 : 0);
    if (tex && a) {
      const f = eigene(a) ?? NUMMER_FELD[a.typ];
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(this.u.uNummer, 0);
      gl.uniform4f(this.u.uSeite, f.seite[0], f.seite[1], f.seite[2], f.seite[3]);
      gl.uniform2f(this.u.uSeiteX, f.seiteX[0], f.seiteX[1]);
      gl.uniform4f(this.u.uDach, f.dach[0], f.dach[1], f.dach[2], f.dach[3]);
    }
  }

  private freigeben(p: Puffer | null) {
    if (!p) return;
    this.gl.deleteBuffer(p.buf);
    if (p.idx) this.gl.deleteBuffer(p.idx);
    this.gl.deleteVertexArray(p.vao);
  }

  /** Dreiecke eines gebundenen Puffers zeichnen: ab Ecke `von`, `zahl` Ecken */
  private dreiecke(p: Puffer, von = 0, zahl = p.ecken) {
    if (p.idx) this.gl.drawElements(this.gl.TRIANGLES, zahl, this.gl.UNSIGNED_INT, von * 4);
    else this.gl.drawArrays(this.gl.TRIANGLES, von, zahl);
  }

  private hochladen(roh: Float32Array | AutoDatei, alt?: Puffer | null, teilen = true): Puffer {
    const gl = this.gl, zahl = "folge" in roh ? roh.folge.length : roh.length / 10;
    this.freigeben(alt ?? null);
    const geteilt = "folge" in roh ? roh : teilen ? eckenTeilen(roh) : null, daten = geteilt?.ecken ?? (roh as Float32Array);
    const vao = gl.createVertexArray()!, buf = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, daten, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 40, 24);
    let idx: WebGLBuffer | undefined;
    if (geteilt) {
      idx = gl.createBuffer()!;
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geteilt.folge, gl.STATIC_DRAW);
    }
    gl.bindVertexArray(null);
    return { vao, buf, ecken: zahl, idx };
  }

  /** Wetter der gezeigten Runde: Sonnenstand (auf 2° genau), Bewölkung, Nässe */
  wetterSetzen(w: Wetter3d | null | undefined) {
    const g = (x: number) => Math.round((x * 180) / Math.PI / 2), k = w ? `${w.sonne ? `${g(w.sonne[0])},${g(w.sonne[1])}` : ""}|${w.himmel ?? ""}|${w.naesse ?? ""}|${Math.round(w.regen ?? 0) || ""}` : "";
    if (k === this.wetterSchluessel || (k === "|||" && !this.wetterSchluessel)) return;
    this.wetterSchluessel = k;
    const alt = this.wetter;
    this.wetter = wetterFuerBild(w);
    if (alt.decke !== this.wetter.decke || alt.sonne.some((x, i) => x !== this.wetter.sonne[i])) this.himmel?.wetter(this.wetter.sonne, this.wetter.decke, this.wetter.licht);
  }

  /** neue Strecke (oder dieselbe: nichts zu tun) */
  streckeSetzen(s: Strecke3d) {
    if (this.strecke === s) return;
    this.strecke = s;
    const g = streckenBauen(s, this.profil.details ? 96 : 56, this.profil.halme);
    this.boden = this.hochladen(g.boden, this.boden);
    this.stuecke = { liste: g.stuecke, rest: g.rest, auflageRest: g.auflageRest };
    this.auflage = this.hochladen(g.auflage, this.auflage);
    this.halmeHochladen(g.halme, g.halmeJe);
    this.gummiSchluessel = "";
    this.altBlick = [];
    for (const p of this.linien.values()) this.freigeben(p);
    this.linien.clear();
    this.kartenPfad = null;
  }

  /** Grasbüschel: eine Form, tausendfach an verschiedenen Stellen gezeichnet (Instanzen) */
  private halmeHochladen(daten: Float32Array, je: number) {
    const gl = this.gl;
    if (this.halme) {
      gl.deleteBuffer(this.halme.buf);
      gl.deleteVertexArray(this.halme.vao);
      this.halme = null;
    }
    if (!je) return;
    if (!this.halmForm) this.halmForm = this.hochladen(halmBueschel(7), null, false);
    const vao = gl.createVertexArray()!, buf = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.halmForm.buf);
    for (const [i, n, von] of [[0, 3, 0], [1, 3, 12], [2, 4, 24]] as const) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, 40, von);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, daten, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 16, 0);
    gl.vertexAttribDivisor(3, 1);
    gl.bindVertexArray(null);
    this.halme = { vao, buf, je, ecken: this.halmForm.ecken };
  }

  /** Halme rund um die Kamera zeichnen: nur die Streckenstücke in der Nähe */
  private halmeMalen(auge: V3) {
    const h = this.halme, s = this.strecke, weit = this.profil.halmWeite;
    if (!h || !s || weit <= 0) return;
    const gl = this.gl, abschnitte: Array<[number, number]> = [], F = 16;
    for (let i = 0; i < s.n; i += F) {
      const j = Math.min(s.n - 1, i + F / 2);
      if (Math.hypot(s.x[j] - auge[0], s.y[j] - auge[1], s.z[j] - auge[2]) > weit + 22) continue;
      const l = abschnitte.at(-1);
      if (l && l[1] === i) l[1] = Math.min(s.n, i + F);
      else abschnitte.push([i, Math.min(s.n, i + F)]);
    }
    if (!abschnitte.length) return;
    gl.uniform1f(this.u.uHalmWeit, weit);
    gl.bindVertexArray(h.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, h.buf);
    for (const [von, bis] of abschnitte) {
      gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 16, von * h.je * 16);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, h.ecken, (bis - von) * h.je);
    }
    gl.bindVertexArray(null);
    gl.vertexAttrib4f(3, 0, 0, 0, 0);
  }

  /** Kennung je Objekt (Runde/Pfad) – damit gecachte Linien nur zur selben Runde passen */
  private ids = new WeakMap<object, number>();
  private naechsteId = 1;
  private id(o: object | null): number {
    if (!o) return 0;
    let i = this.ids.get(o);
    if (!i) {
      i = this.naechsteId++;
      this.ids.set(o, i);
    }
    return i;
  }

  private linie(schluessel: string, bauen: () => Float32Array): Puffer {
    let p = this.linien.get(schluessel);
    if (!p) {
      if (this.linien.size > 12) {
        for (const alt of this.linien.values()) this.freigeben(alt);
        this.linien.clear();
      }
      p = this.hochladen(bauen());
      this.linien.set(schluessel, p);
    }
    return p;
  }

  private modell(schluessel: string, bauen: () => Float32Array | AutoDatei): Puffer {
    let p = this.modelle.get(schluessel);
    if (!p) {
      p = this.hochladen(bauen());
      this.modelle.set(schluessel, p);
    }
    return p;
  }

  /** Lage eines Autos auf der gezeigten Strecke */
  lage(a: Auto3d): Lage {
    return lageAuf(this.strecke!, a);
  }

  /** Lage des Wagens als Matrix (Wunsch 07.12.: die echte Bewegung): Richtung der Linie plus Schwimmwinkel (Heck kommt),
   *  dazu Rollen in der Kurve (aus Krümmung der Linie und Tempo) und Nicken beim Bremsen/Gasgeben – nur fürs Auge */
  private autoLage(a: Auto3d, l: Lage): M4 {
    const s = this.strecke!, ds = s.laenge / s.n;
    const vor = this.lage({ ...a, stelle: a.stelle + (4 / ds) / FEIN }), zurueck = this.lage({ ...a, stelle: a.stelle - (4 / ds) / FEIN });
    const kruemmung = winkelDiff(zurueck.h, vor.h) / 8;
    const v = Number.isFinite(a.tempo) ? a.tempo! / 3.6 : 0;
    const i = Math.max(0, Math.round(a.stelle));
    const wert = (w: ArrayLike<number> | undefined) => (w && w.length ? w[Math.min(w.length - 1, i)] : 0);
    const { rollen, nicken } = aufbau((v * v * kruemmung) / 9.81, wert(a.pedale?.b), wert(a.pedale?.g));
    const schwimm = Number.isFinite(a.schwimm) ? a.schwimm! : 0;
    // drehZ: + = nach links; Schwimmwinkel + = Nase nach rechts (im Uhrzeigersinn) → negativ drehen
    return mal(aufStrasse(l), mal(drehZ(-schwimm), mal(drehY(rollen), drehX(nicken))));
  }

  /** Kamera für ein Auto: geglättete Blickrichtung, je nach Art */
  private kamera(a: Auto3d, art: Kamera3d, zoom = 1): { auge: V3; ziel: V3; oben: V3; fov: number; dichte: number } {
    const s = this.strecke!, l = this.lage(a), ds = s.laenge / s.n;
    // Abstand der Kamera: kleiner = näher (Zoom), weiter weg mit weniger Dunst
    const f = 1 / Math.max(0.2, Math.min(5, Number.isFinite(zoom) ? zoom : 1));
    if (art === "cockpit") {
      // fest im Auto (neigt sich mit), der Blick geht etwas in die Kurve hinein wie beim Fahrer
      const m = aufStrasse(l), c = eigene(a)?.auge ?? COCKPIT[a.typ];
      const auge = punktIn(m, [c.x, c.y, c.z]);
      const vorn = punktIn(m, [c.x, c.y + 10, c.z - 0.55]);
      const kurve = this.lage({ ...a, stelle: a.stelle + (22 / ds) / FEIN });
      const ziel: V3 = [vorn[0] * 0.65 + (kurve.x + (auge[0] - l.x)) * 0.35, vorn[1] * 0.65 + (kurve.y + (auge[1] - l.y)) * 0.35, vorn[2] * 0.65 + (kurve.z + c.z * 0.5) * 0.35];
      return { auge, ziel, oben: [m[8], m[9], m[10]], fov: (70 * Math.PI) / 180, dichte: 0.0016 };
    }
    let sx = 0, sy = 0;
    for (let d = -6; d <= 12; d += 3) {
      const q = this.lage({ ...a, stelle: a.stelle + (d / ds) / FEIN });
      sx += Math.sin(q.h);
      sy += Math.cos(q.h);
    }
    const h = Math.atan2(sx, sy), vx = Math.sin(h), vy = Math.cos(h);
    if (art === "oben") {
      return { auge: [l.x - vx * 9 * f, l.y - vy * 9 * f, l.z + 46 * f], ziel: [l.x + vx * 12 * f, l.y + vy * 12 * f, l.z], oben: [vx, vy, 0], fov: (50 * Math.PI) / 180,
        dichte: 0.001 / Math.max(1, f) };
    }
    const hinten = (6.2 + halbeLaenge(a) * 1.25) * f;
    return { auge: [l.x - vx * hinten, l.y - vy * hinten, l.z + 1.2 + 1.4 * f], ziel: [l.x + vx * 9, l.y + vy * 9, l.z + 1.0], oben: [0, 0, 1],
      // schneller = etwas weiterer Blick (wie im Film): man spürt das Tempo
      fov: ((54 + 9 * Math.max(0, Math.min(1, ((Number.isFinite(a.tempo) ? a.tempo! : 0) - 80) / 200))) * Math.PI) / 180,
      dichte: 0.0019 / Math.max(1, f) };
  }

  /** Ein Bild der Szene in den gesetzten Bildbereich: Himmel, Strecke, Linien, Autos (fest, durchscheinend, Schatten).
   */
  private malen(vp: M4, auge: V3, dichte: number, autos: Auto3d[], lagen: Lage[], matrizen: M4[], folgen: number,
    o: { linie: Bild3d["linie"]; ideal?: Pfad | null; geteilt: boolean; imAuto: boolean; alleFest?: boolean }): void {
    const gl = this.gl, s = this.strecke!, imAuto = o.imAuto;
    const pano = this.himmel?.textur ?? null;
    const binden = (einheit: number, t: WebGLTexture | null, ort: WebGLUniformLocation | null) => {
      gl.activeTexture(gl.TEXTURE0 + einheit);
      gl.bindTexture(gl.TEXTURE_2D, t ?? this.leerBild);
      gl.uniform1i(ort, einheit);
    };
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    // gemeinsame Werte einer Fassung setzen (erst Boden, dann Autos)
    const einrichten = (f: "boden" | AutoTyp) => {
    const fertig = this.fassung(f);
    this.u = fertig.u;
    gl.useProgram(fertig.p);
    const W3 = this.wetter;
    gl.uniform3f(this.u.uLicht, W3.sonne[0], W3.sonne[1], W3.sonne[2]);
    gl.uniform3f(this.u.uSonnenLicht, W3.licht[0], W3.licht[1], W3.licht[2]);
    gl.uniform1f(this.u.uNass, W3.nass);
    gl.uniformMatrix4fv(this.u.uVP, false, vp);
    gl.uniform3f(this.u.uAuge, auge[0], auge[1], auge[2]);
    gl.uniform1f(this.u.uDichte, dichte);
    gl.uniform1f(this.u.uBremse, 0);
    gl.uniform1f(this.u.uRadR, 0);
    // Sonnenschatten (Karte auf Einheit 1) und Qualität
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.schattenTex);
    gl.uniform1i(this.u.uSchattenKarte, 1);
    binden(2, pano, this.u.uPano);
    gl.uniform1f(this.u.uMitPano, pano ? 1 : 0);
    gl.uniform1f(this.u.uHdr, this.hdr ? 1 : 0);
    binden(3, this.asphalt, this.u.uAsphalt);
    binden(4, this.rasen, this.u.uRasen);
    binden(5, this.gummi, this.u.uGummi);
    binden(7, this.flecken, this.u.uFlecken);
    gl.uniform1f(this.u.uMitGummi, this.gummi ? 1 : 0);
    gl.uniform1f(this.u.uLaenge, s.laenge);
    binden(6, null, this.u.uAnzeige);
    gl.uniform4f(this.u.uRadhaus, 0, 0, 0, 0);
    gl.uniform1f(this.u.uGlut, 0);
    gl.uniform1f(this.u.uEcht, 0);
    gl.uniform1f(this.u.uRad, 0);
    gl.uniform1f(this.u.uKlar, 0);
    binden(8, f === "boden" ? null : this.zierTextur(), this.u.uZier);
    gl.uniform4f(this.u.uBlende, 0, 0, 1, 0);
    binden(0, null, this.u.uNummer);
    gl.uniform1i(this.u.uSchattenZahl, this.schattenZahl);
    if (this.schattenZahl) gl.uniformMatrix4fv(this.u.uLichtVP, false, this.lichtVP);
    gl.uniform1f(this.u.uSchattenTexel, 1 / Math.max(1, this.schattenGroesse));
    gl.uniform1f(this.u.uSchattenVersatz, this.schattenVersatz);
    gl.uniform1i(this.u.uProben, this.profil.schattenProben);
    gl.uniform1f(this.u.uDetail, this.profil.details ? 1 : 0);
    this.lackSetzen(null);
    };
    const eins = autoMatrix(0, 0, 0, 0, 0);
    // ao: 1 = Auto (unten dunkler, Höhe aus den Modellmaßen), 0 = Strecke, Linien, Lenkrad
    const flaeche = (p: Puffer, m: M4, farbe: number[] = [1, 1, 1], alpha = 1, hell = 1, ao = 0, bis?: number, von = 0) => {
      gl.uniformMatrix4fv(this.u.uM, false, m);
      gl.uniform3f(this.u.uFarbe, farbe[0], farbe[1], farbe[2]);
      gl.uniform1f(this.u.uAlpha, alpha);
      gl.uniform1f(this.u.uHell, hell);
      gl.uniform1f(this.u.uAo, ao);
      gl.bindVertexArray(p.vao);
      this.dreiecke(p, von, bis);
    };
    gl.disable(gl.BLEND);
    gl.depthFunc(gl.LESS);
    // je Fahrzeugart ein eigenes Programm; gewechselt wird nur, wenn zwei verschiedene Autos im Bild sind
    let artJetzt: "boden" | AutoTyp | null = null;
    const autoArt = (t: "boden" | AutoTyp) => { if (artJetzt !== t) { einrichten(t); artJetzt = t; } };
    // nur die Tiefe zeichnen: verdeckte Flächen (Sitze hinter dem Lenkrad, Innenseiten der Referenz) kosten danach nichts mehr
    const nurTiefe = (liste: Teil[], typ: AutoTyp, glas: boolean, dazu?: { p: Puffer; m: M4 }) => {
      gl.useProgram(this.progTiefe);
      artJetzt = null;
      gl.colorMask(false, false, false, false);
      gl.uniformMatrix4fv(this.ut.uVP, false, vp);
      gl.uniform1f(this.ut.uGlas, glas ? 1 : 0);
      for (const t of (dazu ? [...liste, { ...dazu, rad: 0 }] : liste) as Teil[]) {
        const o2 = t.koerper && !t.echt ? radhausMasse(typ) : KEIN_RADHAUS;
        gl.uniform4f(this.ut.uRadhaus, o2[0], o2[1], o2[2], o2[3]);
        gl.uniformMatrix4fv(this.ut.uM, false, t.m);
        gl.bindVertexArray(t.p.vao);
        this.dreiecke(t.p, 0, t.bis);
      }
      gl.colorMask(true, true, true, true);
    };
    // feste Autos; im Cockpit statt des eigenen Autos der Innenraum mit Lenkrad; die Referenz einzeln durchscheinend.
    // Im Cockpit wird ein anderes Auto, das (fast) im eigenen steckt – gleichauf, z. B. am Start –, durchscheinend und
    // verschwindet unter 3 m ganz (sonst sähe man seine Lackflächen im eigenen Innenraum).
    // In der Verfolgeransicht verschwindet ein Auto, das zwischen Kamera und gezeigtem Auto fährt.
    const sicht = lagen.map((l, k2) => (imAuto || o.alleFest || k2 === folgen ? 1 : freieSicht(auge, ort(lagen[folgen]), ort(l))));
    const nah = (k2: number) => this.naehe(k2, folgen, lagen, imAuto) * sicht[k2];
    const geist = (k2: number) => sicht[k2] < 1 || this.geist(k2, folgen, autos.length, lagen, o);
    // Räder: Halbmesser für die verwischte Felge
    // (Alpha 0 bei festen Autos: Maske für die Bewegungsunschärfe – ohne Mischen hat Alpha sonst keine Wirkung)
    const teilMalen = (t: Teil, farbe: number[], alpha: number, hell: number, typ?: AutoTyp) => {
      const o2 = t.koerper && !t.echt && typ ? radhausMasse(typ) : KEIN_RADHAUS;
      gl.uniform4f(this.u.uRadhaus, o2[0], o2[1], o2[2], o2[3]);
      gl.uniform1f(this.u.uRadR, t.rad);
      gl.uniform1f(this.u.uEcht, t.echt ? 1 : 0);
      gl.uniform1f(this.u.uRad, t.felge ? 1 : 0);
      flaeche(t.p, t.m, farbe, alpha, hell * (t.hell ?? 1), 1, t.bis);
      gl.uniform1f(this.u.uEcht, 0);
      gl.uniform1f(this.u.uRad, 0);
    };
    // nahe Autos mit eigenem Modell: durch die Scheiben sieht man Innenraum und Fahrer
    const weit = (k2: number) => Math.hypot(lagen[k2].x - auge[0], lagen[k2].y - auge[1]);
    const offen = (a: Auto3d, k2: number) => this.profil.details && a.typ !== "formel" && !imKaefig(a.bau) && !!eigene(a) && !(imAuto && k2 === folgen) && !geist(k2) && weit(k2) < 32;
    autos.forEach((a, k2) => {
      if (imAuto && k2 === folgen) {
        const gebaut = autoFuer(`lenkrad-${a.typ}`);
        const rad = gebaut ? this.modell(`lenkrad-neu-${a.typ}`, () => gebaut) : this.modell(`lenkrad-${a.typ}`, () => lenkradFuer(a.typ).daten), zier = gebaut && this.modell(`lenkrad-zier-${a.typ}`, () => lenkradZierFuer(a.typ).daten);
        const radLage = this.lenkradLage(a, matrizen[k2]);
        const innen = this.autoTeile(a, matrizen[k2], k2, true);
        nurTiefe(innen, a.typ, false, { p: rad, m: radLage });
        gl.depthFunc(gl.LEQUAL);
        autoArt(a.typ);
        // Innenraum: Haube und Spiegel in der Lackierung, Kiemen auf der Haube; beim Formelwagen die Räder (drehen mit)
        const farbe = lackFarbe(a), p = (w?: ArrayLike<number>) => (w?.length && Number.isFinite(a.stelle) ? w[Math.max(0, Math.min(w.length - 1, Math.round(a.stelle)))] : null);
        // Bildschirm im Lenkrad (bzw. im Armaturenbrett) mit Gang, Tempo, Abstand und Pedalen dieser Stelle
        const tafel = (this.tafeln[k2] ??= new LenkradAnzeige()).holen(gl, { gang: a.gang, tempo: a.tempo, bremse: p(a.pedale?.b), gas: p(a.pedale?.g), zeit: a.zeit, abstand: a.abstand });
        binden(6, tafel, this.u.uAnzeige);
        this.lackSetzen(a);
        for (const t of innen) teilMalen(t, farbe, 0, 1);
        this.lackSetzen(null);
        gl.uniform1f(this.u.uRadR, 0);
        gl.uniform1f(this.u.uEcht, gebaut ? 1 : 0);
        flaeche(rad, radLage, farbe, 0);
        gl.uniform1f(this.u.uEcht, 0);
        gl.depthFunc(gl.LESS);
        if (zier) flaeche(zier, radLage, farbe, 0);
        return;
      }
      if (geist(k2)) return;
      autoArt(a.typ);
      gl.uniform1f(this.u.uBremse, bremsLicht(a));
      gl.uniform1f(this.u.uGlut, bremsGlut(a, s.laenge));
      this.lackSetzen(a);
      for (const t of this.autoTeile(a, matrizen[k2], k2, false, offen(a, k2))) teilMalen(t, lackFarbe(a), 0, 1, a.typ);
      this.lackSetzen(null);
      gl.uniform1f(this.u.uBremse, 0);
    });
    autoArt("boden");
    // Fahrbahn, Seitenstreifen und Randlinien nur dort, wo die Kamera hinsieht (Umkreis gegen die vier Bildränder), weiter
    // weg in gröberen Stücken
    let sichtbar: Array<{ st: Stueck; fein: number }> = [];
    const stueckeMalen = (p: Puffer, art: "weg" | "linie", rest: number) => {
      let von = -1, bis = -1;
      for (const { st, fein } of sichtbar) {
        const b = st[art][fein];
        if (b.von === bis) { bis += b.zahl; continue; }
        if (bis > von) this.dreiecke(p, von, bis - von);
        von = b.von;
        bis = b.von + b.zahl;
      }
      if (bis > von) this.dreiecke(p, von, bis - von);
      if (p.ecken > rest) this.dreiecke(p, rest, p.ecken - rest);
    };
    if (this.boden) {
      const raender = [0, 1, 2, 3].map((k) => {
        const z = k >> 1, v = k & 1 ? -1 : 1, e = [vp[3] + v * vp[z], vp[7] + v * vp[4 + z], vp[11] + v * vp[8 + z], vp[15] + v * vp[12 + z]], l = Math.hypot(e[0], e[1], e[2]) || 1;
        return e.map((x) => x / l);
      });
      gl.uniformMatrix4fv(this.u.uM, false, eins);
      gl.uniform3f(this.u.uFarbe, 1, 1, 1);
      gl.uniform1f(this.u.uAlpha, 1);
      gl.uniform1f(this.u.uHell, 1);
      gl.uniform1f(this.u.uAo, 0);
      gl.bindVertexArray(this.boden.vao);
      sichtbar = this.stuecke.liste.filter((st) => raender.every((e) => e[0] * st.x + e[1] * st.y + e[2] * st.z + e[3] > -st.r)).map((st) => {
        let d = Infinity;
        for (let i = 0; i < st.mitte.length; i += 3) d = Math.min(d, Math.hypot(st.mitte[i] - auge[0], st.mitte[i + 1] - auge[1], st.mitte[i + 2] - auge[2]));
        return { st, fein: d < 45 ? 0 : d < 130 ? 1 : 2 };
      });
      stueckeMalen(this.boden, "weg", this.stuecke.rest);
    }
    // Aufgemaltes (Randsteine, Linien) ohne Flimmern über dem Asphalt
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-1, -2);
    if (this.auflage) {
      gl.bindVertexArray(this.auflage.vao);
      stueckeMalen(this.auflage, "linie", this.stuecke.auflageRest);
    }
    const ideal = o.ideal;
    if (ideal) {
      gl.polygonOffset(-2, -4);
      flaeche(this.linie(`${this.id(ideal)}|ideal`, () => strichGeometrie(s, ideal, 0.22, [0.96, 0.97, 1], 0.024)), eins);
    }
    if (o.linie !== "keine") {
      gl.polygonOffset(-2, -4);
      // jedes Auto seine eigene Linie in seiner Farbe; das gezeigte etwas breiter
      autos.forEach((a, k2) => {
        if (!a.pfad) return;
        const eigen = k2 === folgen;
        const pedal = o.linie === "pedale" && !!a.pedale;
        const bal = o.linie === "balance" ? a.balance?.grad ?? null : null;
        const schl = `${this.id(a.pfad)}|${this.id((bal as object) ?? (a.pedale?.b as object) ?? null)}|${a.farbe}|${bal ? "b" : pedal ? "p" : "r"}|${eigen ? 1 : 0}|${k2}|${sehen()}`;
        const p = this.linie(schl, () => linienGeometrie(s, a.pfad!, eigen ? 0.36 : 0.28, farbeRgb(a.farbe), pedal ? a.pedale : null, 0.03 + k2 * 0.006, bal));
        flaeche(p, eins);
      });
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    this.halmeMalen(auge);
    // Himmel: nur dort, wo noch nichts steht
    gl.useProgram(this.progHimmel);
    artJetzt = null;
    gl.uniformMatrix4fv(this.uh.uKehr, false, invertieren(vp));
    gl.uniform3f(this.uh.uSonne, this.wetter.sonne[0], this.wetter.sonne[1], this.wetter.sonne[2]);
    binden(2, pano, this.uh.uPano);
    gl.uniform1f(this.uh.uMitPano, pano ? 1 : 0);
    gl.uniform1f(this.uh.uHdr, this.hdr ? 1 : 0);
    gl.depthMask(false);
    gl.depthFunc(gl.LEQUAL);
    gl.bindVertexArray(this.leer);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthFunc(gl.LESS);
    autoArt(autos[folgen].typ);
    // Schatten und durchscheinende Autos: erst Tiefe, dann Farbe (sonst sieht man Innenflächen)
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    gl.depthMask(false);
    // weicher Schatten unter dem Auto: mit Sonnenschatten nur noch als Abdunklung direkt darunter (dort kommt auch kaum
    // Himmelslicht hin), ohne Sonnenschatten kräftiger
    const unter = this.schattenZahl ? 0.6 : 0.62;
    autos.forEach((_, k2) => {
      if ((imAuto && k2 === folgen) || nah(k2) <= 0) return;
      flaeche(this.schatten, matrizen[k2], [1, 1, 1], (geist(k2) ? 0.25 : unter) * nah(k2));
    });
    // Scheiben: durchsichtig, darum erst jetzt (hinter ihnen steht schon alles), die fernen zuerst
    autos.map((a, k2) => ({ a, k2, w: weit(k2) })).filter((x) => offen(x.a, x.k2) && !ohneScheiben(x.a.bau)).sort((x, y) => y.w - x.w).forEach(({ a, k2 }) => {
      const neu = autoFuer(a.bau);
      if (!neu) return;
      autoArt(a.typ);
      this.lackSetzen(a);
      gl.uniform1f(this.u.uKlar, 1);
      gl.uniform1f(this.u.uEcht, 1);
      flaeche(this.modell(`auto-${a.bau}`, () => neu), matrizen[k2], [1, 1, 1], 1, 1, 1, neu.folge.length - neu.glas, neu.glas);
      gl.uniform1f(this.u.uKlar, 0);
      gl.uniform1f(this.u.uEcht, 0);
      this.lackSetzen(null);
    });
    autos.forEach((a, k2) => {
      if (!geist(k2) || (imAuto && k2 === folgen) || nah(k2) <= 0) return;
      const liste = this.autoTeile(a, matrizen[k2], k2, false);
      gl.depthMask(true);
      nurTiefe(liste, a.typ, true);
      gl.depthMask(false);
      autoArt(a.typ);
      gl.depthFunc(gl.LEQUAL);
      gl.uniform1f(this.u.uBremse, bremsLicht(a));
      this.lackSetzen(a);
      for (const t of liste) teilMalen(t, lackFarbe(a), 0.42 * nah(k2), 1.2, a.typ);
      this.lackSetzen(null);
      gl.uniform1f(this.u.uBremse, 0);
      gl.uniform1f(this.u.uRadR, 0);
      gl.depthFunc(gl.LESS);
    });
    gl.depthMask(false);
    autoArt(autos[folgen].typ);
    this.rauchMalen(autos, auge, flaeche, (k2) => (imAuto && k2 === folgen ? 0 : (geist(k2) ? 0.4 : 1) * nah(k2)));
    if (this.wetter.regen >= 0.02) this.regenMalen(vp, auge, autos[folgen], imAuto);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
  private tafeln: LenkradAnzeige[] = [];

  /** fallender Regen: Anzahl der Tropfen nach der gemessenen Stärke, Stand nach der Zeit der Runde (Pause = Standbild) */
  private regenMalen(vp: M4, auge: V3, a: Auto3d, imAuto: boolean) {
    const gl = this.gl, W3 = this.wetter;
    if (!this.regen) {
      const p = this.programm(VS_REGEN, FS_REGEN, []);
      this.regen = { p, u: Object.fromEntries(["uVP", "uAuge", "uFahrt", "uZeit", "uNah", "uPixel", "uFarbe"].map((n) => [n, gl.getUniformLocation(p, n)])) };
    }
    const u = this.regen.u, l = this.lage(a), v = Math.max(0, Number.isFinite(a.tempo) ? a.tempo! : 0) / 3.6, f = gl.getParameter(gl.VIEWPORT) as Int32Array;
    gl.useProgram(this.regen.p);
    gl.uniformMatrix4fv(u.uVP, false, vp);
    gl.uniform3f(u.uAuge, auge[0], auge[1], auge[2]);
    gl.uniform3f(u.uFahrt, Math.sin(l.h) * v, Math.cos(l.h) * v, 0);
    gl.uniform1f(u.uZeit, Number.isFinite(a.zeit) ? a.zeit! : 0);
    // im Auto erst vor der Scheibe
    gl.uniform1f(u.uNah, imAuto ? 2.4 : 0.6);
    gl.uniform2f(u.uPixel, 2 / Math.max(1, f[2]), 2 / Math.max(1, f[3]));
    const hell = this.hdr ? 0.55 + 0.25 * W3.licht[1] : 0.82;
    gl.uniform3f(u.uFarbe, hell * 0.93, hell * 0.98, hell * 1.04);
    gl.bindVertexArray(this.leer);
    gl.drawArrays(gl.TRIANGLES, 0, 6 * Math.round(300 + 5200 * W3.regen));
  }

  private rauch: { vao: WebGLVertexArrayObject; buf: WebGLBuffer } | null = null;
  /** Reifenrauch bei kräftigem Rutschen (aus Unter-/Übersteuern der Runde) und Staub neben der Strecke: weiche Wolken, die an
   *  der Stelle stehen bleiben, wo sie entstanden sind, größer werden und verwehen. Nur aus Fahrdaten, nichts Zufälliges. */
  private rauchMalen(autos: Auto3d[], auge: V3, flaeche: (p: Puffer, m: M4) => void, staerke: (k: number) => number) {
    const s = this.strecke!, gl = this.gl;
    if (!this.profil.details) return;
    const w: number[] = [], DAUER = 1.7;
    autos.forEach((a, k2) => {
      const kraft = staerke(k2), v = (Number.isFinite(a.tempo) ? a.tempo! : 0) / 3.6;
      if (kraft <= 0 || v < 4 || !a.pfad) return;
      const weg = (a.stelle / RASTER) * s.laenge, schritt = Math.max(1.1, (v * DAUER) / 36), halb = halbeLaenge(a);
      for (let j = Math.floor(weg / schritt); j * schritt > weg - v * DAUER; j--) {
        if (j < 0 && a.pfad.offen) break;
        const alter = (weg - j * schritt) / v, st = ((((j * schritt) / s.laenge) * RASTER) % RASTER + RASTER) % RASTER, i = Math.round(st);
        const g = a.balance?.grad[i] ?? 0, rutsch = Math.max(0, (balanceStaerke(g) - 0.5) / 0.5);
        const f = Math.min(s.n - 1, Math.round(st * FEIN)), q = (a.pfad.x[f] - s.x[f]) * Math.cos(s.h[f]) - (a.pfad.y[f] - s.y[f]) * Math.sin(s.h[f]);
        const neben = Math.max(0, Math.min(1, (q > 0 ? q - s.halbR[f] : -q - s.halbL[f]) - 0.3));
        const menge = Math.max(rutsch, neben);
        if (menge <= 0) continue;
        const l = this.lage({ ...a, stelle: st }), laengs = (g < 0 && rutsch >= neben ? 0.6 : -0.6) * halb, farbe = neben > rutsch ? [0.6, 0.53, 0.4] : [0.86, 0.87, 0.9];
        const r = 0.3 + alter * 1.45, alpha = menge * 0.4 * kraft * Math.exp(-alter * 1.5) * Math.min(1, alter * 12) * (1 - alter / DAUER);
        for (const seite of [-0.8, 0.8]) {
          const streu = Math.sin(j * 12.9898 + seite * 78.2) * 0.5, x = l.x + Math.cos(l.h) * (seite + streu * r * 0.4) + Math.sin(l.h) * laengs, y = l.y - Math.sin(l.h) * (seite + streu * r * 0.4) + Math.cos(l.h) * laengs;
          const z = l.z + r * 0.5 + alter * 0.35, dx = x - auge[0], dy = y - auge[1], dz = z - auge[2], lh = Math.hypot(dx, dy) || 1, ll = Math.hypot(lh, dz);
          // rechts und oben aus Sicht der Kamera
          const R = [dy / lh, -dx / lh, 0], U = [(-dz * dx) / (lh * ll), (-dz * dy) / (lh * ll), lh / ll];
          // steckt die Kamera fast darin, blendet die Wolke aus
          const al = alpha * Math.min(1, Math.max(0, (ll - r) / 2.5));
          if (al < 0.004) continue;
          const P = (u: number, o: number) => w.push(x + (R[0] * u + U[0] * o) * r, y + (R[1] * u + U[1] * o) * r, z + (R[2] * u + U[2] * o) * r, u, o, al, farbe[0], farbe[1], farbe[2], M.rauch);
          P(-1, -1); P(1, -1); P(1, 1); P(-1, -1); P(1, 1); P(-1, 1);
        }
      }
    });
    if (!w.length) return;
    const daten = new Float32Array(w);
    if (!this.rauch) {
      const p = this.hochladen(daten, null, false);
      this.rauch = { vao: p.vao, buf: p.buf };
    } else {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.rauch.buf);
      gl.bufferData(gl.ARRAY_BUFFER, daten, gl.DYNAMIC_DRAW);
    }
    flaeche({ ...this.rauch, ecken: daten.length / 10 }, autoMatrix(0, 0, 0, 0, 0));
  }

  /** Im Cockpit: ein anderes Auto, das (fast) im eigenen steckt, wird durchscheinend und verschwindet unter 3 m (1 = normal) */
  private naehe(k2: number, folgen: number, lagen: Array<{ x: number; y: number }>, imAuto: boolean): number {
    if (!imAuto || k2 === folgen) return 1;
    const d = Math.hypot(lagen[k2].x - lagen[folgen].x, lagen[k2].y - lagen[folgen].y);
    return Math.max(0, Math.min(1, (d - 3) / 5));
  }
  /** durchscheinend gezeigt? Einzeln die Referenz, geteilt das jeweils andere Auto, im Cockpit ein Auto im eigenen */
  private geist(k2: number, folgen: number, anzahl: number, lagen: Array<{ x: number; y: number }>, o: { geteilt: boolean; imAuto: boolean; alleFest?: boolean }): boolean {
    return !o.alleFest && ((o.geteilt ? k2 !== folgen : k2 === 0 && anzahl > 1) || this.naehe(k2, folgen, lagen, o.imAuto) < 1);
  }

  /** Zwischenbild mit echten Helligkeiten einrichten, wenn die Stufe es vorsieht und das Gerät es kann */
  private hdrBeginnen(w: number, h: number): boolean {
    if (!this.nach || !this.profil.nach.proben) return false;
    this.nach.beginnen(w, h, this.profil.nach.proben, this.profil.nach.bewegung);
    return true;
  }

  private bedarf = { w: 0, h: 0, bis: 0 };
  /** Zeichenfläche mindestens so groß; Rückgabe: ihre Höhe. Wurde sie zwei Sekunden lang nur zum Teil gebraucht (Bild wieder
   *  klein), schrumpft sie – das Kopieren ins sichtbare Bild kostet sonst für die ganze Fläche */
  private flaecheMindestens(w: number, h: number): number {
    const b = this.bedarf, jetzt = performance.now();
    if (jetzt > b.bis) {
      const nw = Math.max(b.w, w), nh = Math.max(b.h, h);
      if (b.w && this.leinwand.width * this.leinwand.height > nw * nh * 1.4) { this.leinwand.width = nw; this.leinwand.height = nh; }
      b.w = b.h = 0;
      b.bis = jetzt + 2000;
    }
    b.w = Math.max(b.w, w);
    b.h = Math.max(b.h, h);
    if (this.leinwand.width < w || this.leinwand.height < h) {
      this.leinwand.width = Math.max(this.leinwand.width, w);
      this.leinwand.height = Math.max(this.leinwand.height, h);
    }
    return this.leinwand.height;
  }

  /**
   * Kleine Kurvenansicht für die Tipps (Wunsch 04.12.: „Referenz und Du in der aktuellen Kurve, 3D, die Kamera dreht sich
   * in die Kurve hinein“): schräg von oben auf die Kurve; die Blickrichtung folgt der Fahrtrichtung des gezeigten Autos,
   * solange es in der Kurve ist – so dreht sich das Bild mit hinein. Beide Autos fest (nicht durchscheinend).
   * Nach zeichnen() aufrufen (gleiche Strecke). von/scheitel/bis: Raster-Stellen der Kurve.
   */
  kurveZeichnen(ziel: HTMLCanvasElement, autos: Auto3d[], o: { von: number; scheitel: number; bis: number; folgen: number; linie: Bild3d["linie"]; ideal?: Pfad | null; zoom?: number; blick?: Blick }): boolean {
    const s = this.strecke;
    if (!s || this.verloren || !autos.length) return false;
    const dpr = bildmasse(this.profil, ziel.clientWidth, ziel.clientHeight, window.devicePixelRatio || 1, 0.25).rechnen;
    const bw = Math.round(ziel.clientWidth * dpr), bh = Math.round(ziel.clientHeight * dpr);
    if (bw < 40 || bh < 30) return false;
    if (ziel.width !== bw || ziel.height !== bh) { ziel.width = bw; ziel.height = bh; }
    const LH = this.flaecheMindestens(bw, bh);
    const gl = this.gl;
    gl.enable(gl.SCISSOR_TEST);
    gl.disable(gl.CULL_FACE);
    const folgen = Math.min(autos.length - 1, Math.max(0, o.folgen));
    const lagen = autos.map((a) => this.lage(a));
    const matrizen = lagen.map((l, i) => this.autoLage(autos[i], l));
    // hier sind beide Autos fest: beide werfen Schatten
    this.schattenRechnen(autos, lagen, (k) => this.autoTeile(autos[k], matrizen[k], k, false));
    this.gummiSetzen(autos);
    this.hdr = this.hdrBeginnen(bw, bh);
    gl.viewport(0, 0, bw, bh);
    gl.scissor(0, 0, bw, bh);
    gl.clearColor(GRUNDFARBE[0], GRUNDFARBE[1], GRUNDFARBE[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const proM = RASTER / s.laenge;
    const mitte = (st: number) => this.lage({ ...autos[folgen], pfad: null, versatz: 0, stelle: st });
    const scheitel = mitte(o.scheitel);
    const st = autos[folgen].stelle;
    const drin = st >= o.von - 40 * proM && st <= o.bis + 30 * proM;
    // Richtung: im Bereich der Kurve die des Autos (dreht mit), sonst die am Kurveneingang
    const h = drin ? lagen[folgen].h : mitte(o.von).h;
    const laengeM = Math.max(40, (o.bis - o.von) / proM);
    // Wunsch 05.12.: näher dran (vorher 38–110 m) – und mit Mausrad, Touchpad oder zwei Fingern weiter zoombar
    const zoom = Math.max(0.4, Math.min(5, o.zoom ?? 1));
    const abstand = Math.max(9, Math.min(150, Math.max(24, Math.min(70, laengeM * 0.3)) / zoom));
    // Blickziel: in der Kurve näher am Auto (man sieht, was es tut), sonst der Scheitel
    const zx = drin ? scheitel.x * 0.4 + lagen[folgen].x * 0.6 : scheitel.x, zy = drin ? scheitel.y * 0.4 + lagen[folgen].y * 0.6 : scheitel.y;
    const zz = drin ? scheitel.z * 0.4 + lagen[folgen].z * 0.6 : scheitel.z;
    let auge: V3 = [zx - Math.sin(h) * abstand, zy - Math.cos(h) * abstand, zz + abstand * 0.62];
    let blickZiel: V3 = [zx, zy, zz];
    // frei gedreht/verschoben (Wunsch 06.12.); bei der nächsten Kurve steht der Blick wieder gerade (tipps-spalte.ts)
    if (o.blick && blickVeraendert(o.blick)) ({ auge, ziel: blickZiel } = blickAnwenden(auge, blickZiel, o.blick));
    const fovK = (48 * Math.PI) / 180;
    const vp = mal(perspektive(fovK, bw / bh, 0.5, 3000), blick(auge, blickZiel, [0, 0, 1]));
    this.kurveMassstab = massstabFuer(auge, blickZiel, fovK, bh / dpr);
    this.malen(vp, auge, 0.0012, autos, lagen, matrizen, folgen, { linie: o.linie, ideal: o.ideal, geteilt: false, imAuto: false, alleFest: true });
    gl.bindVertexArray(null);
    if (this.hdr) {
      this.nach!.abschliessen(bw, bh, [{ x: 0, y: 0, w: bw, h: bh, kehr: invertieren(vp), vpAlt: null, nah: 0.5, fern: 3000, fov: fovK }], this.profil.nach);
      this.hdr = false;
    }
    const c = ziel.getContext("2d");
    if (!c) return false;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.leinwand, 0, LH - bh, bw, bh, 0, 0, bw, bh);
    // kleine Punkte mit Namen über den Autos
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = bw / dpr, H = bh / dpr;
    const belegt: Array<{ x: number; y: number; w: number }> = [];
    autos.forEach((a, k2) => {
      const l = lagen[k2];
      const cx = vp[0] * l.x + vp[4] * l.y + vp[8] * (l.z + 2) + vp[12], cy = vp[1] * l.x + vp[5] * l.y + vp[9] * (l.z + 2) + vp[13];
      const cw = vp[3] * l.x + vp[7] * l.y + vp[11] * (l.z + 2) + vp[15];
      if (cw < 0.05) return;
      const x = ((cx / cw + 1) / 2) * W, y = ((1 - cy / cw) / 2) * H;
      if (x < -20 || x > W + 20 || y < -20 || y > H + 20) return;
      const text = k2 === folgen ? a.name : a.name === "Referenz" ? "Ref." : a.name;
      c.font = "700 10px system-ui, sans-serif";
      const w = c.measureText(text).width + 10;
      // nicht übereinander: zweites Schild etwas höher
      const hoch = belegt.some((b) => Math.abs(b.x - x) < (b.w + w) / 2 && Math.abs(b.y - y) < 16) ? 16 : 0;
      belegt.push({ x, y: y - hoch, w });
      c.fillStyle = a.farbe;
      c.beginPath();
      c.roundRect(x - w / 2, y - 18 - hoch, w, 14, 5);
      c.fill();
      c.fillStyle = "#0a0e14";
      c.textAlign = "center";
      c.fillText(text, x, y - 7 - hoch);
    });
    return true;
  }

  /** Klickbare Stellen im letzten Bild (für Klick auf Kurvennummer bzw. Minikarte) */
  treffer: Treffer = { marken: [], karte: null };
  /** Meter je CSS-Pixel am Blickziel im letzten Bild (großes Bild / kleine Kurvenansicht) – fürs Verschieben mit der Maus */
  massstab = 0.1;
  kurveMassstab = 0.1;

  /** Kurvennummer an der Stelle (CSS-Pixel im Bild)? Rückgabe: ihre Raster-Stelle */
  markeBei(x: number, y: number): number | null {
    const m = this.treffer.marken.find((r) => x >= r.x - 4 && x <= r.x + r.w + 4 && y >= r.y - 4 && y <= r.y + r.h + 4);
    return m ? m.i : null;
  }

  /** Auf die Minikarte getippt? Rückgabe: nächste Stelle der Strecke (Raster mit Bruchteil), sonst null */
  stelleAufKarte(x: number, y: number): number | null {
    const k = this.treffer.karte, s = this.strecke, p = this.kartenPfad;
    if (!k || !s || !p || x < k.x || y < k.y || x > k.x + k.groesse || y > k.y + k.groesse) return null;
    let best = -1, bestD = Infinity;
    for (let i = 0; i < s.n; i += 2) {
      const d = (p.x(s.x[i]) + k.x - x) ** 2 + (p.y(s.y[i]) + k.y - y) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    }
    // nur, wenn wirklich nahe an der Strecke getippt (sonst war es ein Tipp auf den Rand der Karte)
    return best >= 0 && bestD <= 18 * 18 ? best / FEIN : null;
  }

  /** Bildrate und Schärfe (grafik.ts): scharf geht vor schnell */
  private regler = new Bildregler(0.8);
  private nachholen = 0;
  /** hat zeichnen() dieses Bild wegen der halben Bildrate ausgelassen? */
  ausgelassen = false;
  private letztesZiel: HTMLCanvasElement | null = null;
  /** Anteil der Bildpunkte je Richtung, mit denen die Szene rechnet (1 = volle Schärfe) */
  get schaerfe(): number { return this.regler.schaerfe; }
  set schaerfe(q: number) { this.regler.schaerfe = q; }
  /** halbe Bildrate, weil das Gerät nicht jedes Bild schafft: dann darf auch der Rest der Ansicht seltener zeichnen */
  get halbeRate(): boolean { return this.regler.halb; }

  /** Weicher roter Schein um die Rücklichter bremsender Autos (nur von hinten sichtbar; nicht am eigenen Auto im Cockpit) */
  private bremsSchein(c: CanvasRenderingContext2D, autos: Auto3d[], matrizen: M4[],
    projektionen: Array<{ vp: M4; b: { x: number; y: number; w: number; h: number; folgen: number }; fov: number; auge: V3 }>, rp: number, imAuto: boolean, kraft = 1) {
    c.save();
    c.globalCompositeOperation = "lighter";
    for (const pr of projektionen) {
      const { vp, b } = pr;
      c.save();
      c.beginPath();
      c.rect(b.x / rp, b.y / rp, b.w / rp, b.h / rp);
      c.clip();
      autos.forEach((a, k2) => {
        if (imAuto && k2 === b.folgen) return;
        const m = matrizen[k2], g = matrizen[b.folgen];
        const frei = imAuto || k2 === b.folgen ? 1 : freieSicht(pr.auge, [g[12], g[13], g[14] + 0.6], [m[12], m[13], m[14] + 0.6]);
        const staerke = bremsLicht(a) * kraft * frei;
        if (staerke <= 0.02) return;
        // Blick von vorn: die Lichter zeigen weg
        const mitte = punktIn(m, [0, 0, 0.6]);
        const zumAuge = [pr.auge[0] - mitte[0], pr.auge[1] - mitte[1], pr.auge[2] - mitte[2]];
        if (m[4] * zumAuge[0] + m[5] * zumAuge[1] + m[6] * zumAuge[2] > 0) return;
        for (const l of eigene(a)?.lichter ?? RUECKLICHTER[a.typ]) {
          const w = punktIn(m, l);
          const cx = vp[0] * w[0] + vp[4] * w[1] + vp[8] * w[2] + vp[12], cy = vp[1] * w[0] + vp[5] * w[1] + vp[9] * w[2] + vp[13];
          const cw = vp[3] * w[0] + vp[7] * w[1] + vp[11] * w[2] + vp[15];
          if (cw < 0.3) continue;
          const x = (b.x + ((cx / cw + 1) / 2) * b.w) / rp, y = (b.y + ((1 - cy / cw) / 2) * b.h) / rp;
          // Größe: etwa 0,5 m in der Tiefe des Lichts, mindestens 3, höchstens 46 Pixel
          const r = Math.max(3, Math.min(46, (0.5 * (b.h / rp)) / (2 * Math.tan(pr.fov / 2) * cw)));
          const g = c.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, `rgba(255, 70, 50, ${0.75 * staerke})`);
          g.addColorStop(0.35, `rgba(255, 30, 20, ${0.32 * staerke})`);
          g.addColorStop(1, "rgba(255, 0, 0, 0)");
          c.fillStyle = g;
          c.fillRect(x - r, y - r, 2 * r, 2 * r);
        }
      });
      c.restore();
    }
    c.restore();
  }

  /** Zeichnet in die sichtbare 2D-Leinwand (Größe = ihre Anzeige-Größe × Pixeldichte) */  zeichnen(ziel: HTMLCanvasElement, autos: Auto3d[], o: Bild3d): boolean {
    const s = this.strecke;
    if (!s || this.verloren || !autos.length) return false;
    const start = performance.now();
    window.clearTimeout(this.nachholen);
    // halbe Bildrate (Bildregler): dieses Bild auslassen; bleibt es das letzte, wird es gleich nachgeholt
    const film = this.film;
    if (!film && !this.regler.faellig(start) && this.letztesZiel === ziel) {
      this.nachholen = window.setTimeout(() => this.neuZeichnen?.(), 45);
      this.ausgelassen = true;
      return true;
    }
    this.ausgelassen = false;
    this.letztesZiel = ziel;
    // fertiges Bild (bw × bh) in der Auflösung des Bildschirms, gerechnet wird je Qualitätsstufe
    const zb = film ? film.b : ziel.clientWidth, zh = film ? film.h : ziel.clientHeight;
    const mass = film ? { aus: film.mass, rechnen: film.mass } : bildmasse(this.profil, zb, zh, window.devicePixelRatio || 1), dpr = mass.aus;
    const bw = Math.max(1, Math.round(zb * dpr)), bh = Math.max(1, Math.round(zh * dpr));
    if (ziel.width !== bw || ziel.height !== bh) { ziel.width = bw; ziel.height = bh; }
    // gerechnet wird mit rw × rh Bildpunkten (Schärfe), ins sichtbare Bild hochskaliert; rp = Bildpunkte je CSS-Pixel
    const q = (film ? 1 : this.schaerfe) * (mass.rechnen / mass.aus), rw = Math.max(1, Math.round(bw * q)), rh = Math.max(1, Math.round(bh * q)), rp = dpr * (rw / bw);
    // die Zeichenfläche wächst nur (die kleine Kurvenansicht nutzt sie mit – kein Neuanlegen in jedem Bild)
    const LH = this.flaecheMindestens(bw, bh);
    const gl = this.gl;
    gl.enable(gl.SCISSOR_TEST);
    gl.disable(gl.CULL_FACE);

    // Bildbereiche: einzeln eins, geteilt zwei (nebeneinander, bei schmalem Bild übereinander)
    const bereiche: Array<{ x: number; y: number; w: number; h: number; folgen: number }> = [];
    if (o.geteilt && autos.length >= 2) {
      if (rw >= rh * 1.15) {
        const w = Math.floor(rw / 2);
        bereiche.push({ x: 0, y: 0, w: w - 1, h: rh, folgen: 0 }, { x: w + 1, y: 0, w: rw - w - 1, h: rh, folgen: 1 });
      } else {
        const h = Math.floor(rh / 2);
        bereiche.push({ x: 0, y: 0, w: rw, h: h - 1, folgen: 0 }, { x: 0, y: h + 1, w: rw, h: rh - h - 1, folgen: 1 });
      }
    } else bereiche.push({ x: 0, y: 0, w: rw, h: rh, folgen: Math.min(autos.length - 1, Math.max(0, o.folgen)) });

    const lagen = autos.map((a) => this.lage(a));
    const matrizen = lagen.map((l, i) => this.autoLage(autos[i], l));
    const imAuto = o.kamera === "cockpit";
    this.raederBewegen(autos);
    this.gummiSetzen(autos);
    // Sonnenschatten: wer fest zu sehen ist, wirft einen (die durchscheinende Referenz nicht); im Cockpit wirft das eigene
    // Auto mit seinem Innenraum (Dach und Säulen schatten das Armaturenbrett ab, durchs Glas kommt die Sonne)
    this.schattenRechnen(autos, lagen, (k) => {
      const innen = imAuto && bereiche.some((b) => b.folgen === k);
      if (!innen && this.naehe(k, bereiche[0].folgen, lagen, imAuto) < 1) return null;
      if (!innen && !o.geteilt && this.geist(k, bereiche[0].folgen, autos.length, lagen, { geteilt: false, imAuto })) return null;
      return this.autoTeile(autos[k], matrizen[k], k, innen);
    });
    this.hdr = this.hdrBeginnen(rw, rh);
    let direkt = true; // ohne Nachbearbeitung liegt das Bild noch in gerechneter Größe in der Zeichenfläche
    gl.viewport(0, 0, rw, rh);
    gl.scissor(0, 0, rw, rh);
    gl.clearColor(GRUNDFARBE[0], GRUNDFARBE[1], GRUNDFARBE[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const projektionen: Array<{ vp: M4; b: (typeof bereiche)[number]; fov: number; auge: V3 }> = [];
    for (const b of bereiche) {
      const gy = rh - b.y - b.h; // WebGL zählt von unten
      gl.viewport(b.x, gy, b.w, b.h);
      gl.scissor(b.x, gy, b.w, b.h);
      const k = this.kamera(autos[b.folgen], o.kamera, imAuto ? 1 : o.zoom ?? 1);
      // frei gedreht/verschoben (Wunsch 06.12.): um das Blickziel, das weiter mit dem Auto mitfährt
      if (!imAuto && o.blick && blickVeraendert(o.blick)) {
        const n = blickAnwenden(k.auge, k.ziel, o.blick);
        k.auge = n.auge;
        k.ziel = n.ziel;
        k.oben = [0, 0, 1];
      }
      // Hochformat (Handy, geteilt übereinander): Blickwinkel so weiten, dass seitlich so viel zu sehen ist wie bei 6:5
      const seiten = b.w / b.h;
      const fov = seiten < 1.2 ? Math.min((100 * Math.PI) / 180, 2 * Math.atan((Math.tan(k.fov / 2) * 1.2) / seiten)) : k.fov;
      const vp = mal(perspektive(fov, seiten, imAuto ? 0.08 : 0.5, 4000), blick(k.auge, k.ziel, k.oben));
      this.massstab = massstabFuer(k.auge, k.ziel, fov, b.h / rp);

      this.malen(vp, k.auge, k.dichte, autos, lagen, matrizen, b.folgen, { linie: o.linie, ideal: o.ideal, geteilt: o.geteilt, imAuto });
      projektionen.push({ vp, b, fov, auge: k.auge });
    }
    gl.bindVertexArray(null);

    if (this.hdr) {
      const jetzt = this.uhr();
      const nachBereiche: NachBereich[] = projektionen.map((p, i) => {
        // Bewegungsunschärfe nur bei weich laufendem Bild: kein Sprung (Klick in die Zeitleiste) und kein Standbild
        const alt = this.altBlick[i], d = alt ? Math.hypot(alt.auge[0] - p.auge[0], alt.auge[1] - p.auge[1], alt.auge[2] - p.auge[2]) : 0;
        const gueltig = !!alt && jetzt - alt.zeit < 120 && d > 0.02 && d < 7;
        return { x: p.b.x, y: rh - p.b.y - p.b.h, w: p.b.w, h: p.b.h, kehr: invertieren(p.vp), vpAlt: gueltig ? alt!.vp : null, nah: imAuto ? 0.08 : 0.5, fern: 4000, fov: p.fov };
      });
      this.altBlick = projektionen.map((p) => ({ vp: p.vp, auge: p.auge, zeit: jetzt }));
      this.nach!.abschliessen(rw, rh, nachBereiche, this.profil.nach, bw, bh);
      this.hdr = false;
      direkt = false;
    }

    // ins sichtbare Bild kopieren (WebGL zeichnet unten links in die Fläche) und beschriften
    const c = ziel.getContext("2d");
    if (!c) return false;
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (direkt) c.drawImage(this.leinwand, 0, LH - rh, rw, rh, 0, 0, bw, bh);
    else c.drawImage(this.leinwand, 0, LH - bh, bw, bh, 0, 0, bw, bh);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = bw / dpr, H = bh / dpr;
    // Bremslichter mit Lichtschein (Wunsch 06.12.): man sieht beim Mitfahren, wann die Referenz bremst; mit
    // Nachbearbeitung strahlen sie von selbst, der gemalte Schein bleibt dann nur zart (weit weg gut zu sehen)
    const nachBearbeitet = !!this.nach && !!this.profil.nach.proben;
    this.bremsSchein(c, autos, matrizen, projektionen, rp, o.kamera === "cockpit", nachBearbeitet && this.profil.nach.schein ? 0.45 : 1);
    // leichte Abdunklung zum Rand (wirkt wie ein Kameraobjektiv; macht sonst die Nachbearbeitung)
    if (!nachBearbeitet) {
    const rand = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.78);
    rand.addColorStop(0, "rgba(0,0,0,0)");
    rand.addColorStop(1, "rgba(0,0,0,0.32)");
    c.fillStyle = rand;
    c.fillRect(0, 0, W, H);
    }
    // Schilder dürfen sich nicht überdecken (Fund 04.12.: auf dem Handy kreuzten sich die Begriffe): belegte Flächen
    // merken – die Bedienung oben links, die Minikarte, der Text unten und jedes gezeichnete Schild. Was nicht mehr
    // frei passt, entfällt (Namen der Autos zuerst, dann die nächsten Kurven).
    const belegt: Array<{ x: number; y: number; w: number; h: number }> = [{ x: 0, y: 0, w: Math.min(W * 0.55, 200), h: 52 }];
    const kartenGroesse = o.karte !== false ? Math.round(Math.max(78, Math.min(180, W * 0.2))) : 0;
    if (kartenGroesse) belegt.push({ x: W - kartenGroesse - 14, y: 6, w: kartenGroesse + 14, h: kartenGroesse + 8 });
    if (o.text) belegt.push({ x: 0, y: H - 34, w: W, h: 34 });
    if (o.frei) belegt.push(...o.frei);
    // unten in jedem Bild: Gang mit Tempo und „Untersteuern – neutral – Übersteuern“ – Platz freihalten. Im Cockpit links
    // unten, dort steht beides schon groß im Lenkrad (das man nicht verdecken will)
    const anzeigen = o.anzeigen === false ? [] : projektionen.flatMap(({ b }) => {
      const a = autos[b.folgen], bx = b.x / rp, bw2 = b.w / rp, gangB = a.gang == null ? 0 : a.tempo != null && bw2 >= 320 ? 118 : 30, luecke = gangB ? 6 : 0;
      const breite = a.balance ? Math.min(250, bw2 - 28 - gangB - luecke) : 0;
      if (!gangB && !breite) return [];
      const ganz = gangB + (breite ? luecke + breite : 0), unten = (b.y + b.h) / rp - (o.text && b.y + b.h >= rh - 2 ? 42 : 12);
      const x0 = imAuto && bw2 > 700 ? bx + 14 : bx + (bw2 - ganz) / 2, y0 = unten - 24;
      belegt.push({ x: x0 - 6, y: y0 - 24, w: ganz + 12, h: 50 });
      return [{ gang: { x: x0, y: y0, w: gangB, h: 24 }, balance: { x: x0 + gangB + luecke, y: y0 + 2, w: breite, h: 20 }, folgen: b.folgen }];
    });
    const frei = (r: { x: number; y: number; w: number; h: number }) =>
      !belegt.some((q) => r.x < q.x + q.w && r.x + r.w > q.x && r.y < q.y + q.h && r.y + r.h > q.y);
    const schrift = (text: string, x: number, y: number, hinter: string, vorne = "#fff", gross = 12, immer = false) => {
      c.font = `600 ${gross}px system-ui, sans-serif`;
      const w = c.measureText(text).width + 12;
      const r = { x: x - w / 2, y: y - gross - 6, w, h: gross + 8 };
      if (!immer && !frei(r)) return null;
      belegt.push(r);
      c.fillStyle = hinter;
      c.beginPath();
      c.roundRect(r.x, r.y, r.w, r.h, 6);
      c.fill();
      c.fillStyle = vorne;
      c.textAlign = "center";
      c.textBaseline = "alphabetic";
      c.fillText(text, x, y - 3);
      return r;
    };
    const marken: Treffer["marken"] = [];
    for (const { vp, b, auge } of projektionen) {
      // ausgeblendet, weil es dem gezeigten Auto im Weg steht: dann auch kein Name und kein Keil
      const frei = (k2: number) => (imAuto || k2 === b.folgen ? 1 : freieSicht(auge, ort(lagen[b.folgen]), ort(lagen[k2])));
      c.save();
      c.beginPath();
      c.rect(b.x / rp, b.y / rp, b.w / rp, b.h / rp);
      c.clip();
      const bild = (x: number, y: number, z: number) => {
        const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12], cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13], cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
        if (cw < 0.05) return null;
        return { x: (b.x + ((cx / cw + 1) / 2) * b.w) / rp, y: (b.y + ((1 - cy / cw) / 2) * b.h) / rp, tiefe: cw };
      };
      // Namen über den anderen Autos (das gezeigte nur von oben) – zuerst, sie sind am wichtigsten
      autos.forEach((a, k2) => {
        if ((k2 === b.folgen && o.kamera !== "oben") || frei(k2) < 0.35) return;
        const l = lagen[k2], p = bild(l.x, l.y, l.z + (o.kamera === "oben" ? 0 : 2.4));
        if (!p || p.tiefe > 900) return;
        // von oben neben das Auto (sonst verdeckt das Schild das Auto), sonst darüber; passt es dort nicht, auf die andere Seite
        if (o.kamera === "oben") {
          const seite = k2 === 0 ? -48 : 48;
          if (!schrift(a.name, p.x + seite, p.y + 8, a.farbe, "#0a0e14", 11)) schrift(a.name, p.x - seite, p.y + 8, a.farbe, "#0a0e14", 11);
        } else schrift(a.name, p.x, p.y, a.farbe, "#0a0e14", 11);
      });
      // Rutscht eine Achse, zeigt ein Keil am Boden, wohin das Auto wirklich fährt und wohin es zeigen will:
      // hinten (Übersteuern) zwischen Fahrzeug und Fahrspur, vorn (Untersteuern) zwischen Rädern und Fahrspur
      if (!(imAuto)) autos.forEach((a, k2) => this.keilMalen(c, a, lagen[k2], bild, (k2 === b.folgen || o.geteilt ? 1 : 0.6) * frei(k2)));
      // Kurvennummern über der Strecke (nur nahe und vor der Kamera; die nächsten zuerst) – anklickbar
      const kandidaten = (o.marken ?? []).flatMap((m) => {
        const i = wrap(Math.round(m.i * FEIN), s.n);
        const p = bild(s.x[i], s.y[i], s.z[i] + 5);
        return p && p.tiefe <= 650 ? [{ m, p }] : [];
      }).sort((p, q) => p.p.tiefe - q.p.tiefe);
      for (const { m, p } of kandidaten) {
        const r = schrift(m.text, p.x, p.y, m.wichtig ? "rgba(255,77,77,0.92)" : "rgba(10,14,20,0.78)", "#fff", p.tiefe < 120 ? 13 : 11);
        if (r) marken.push({ ...r, i: m.i });
      }
      const a = autos[b.folgen];
      // geteilt: Name des Bildes oben links im Bild (das obere/linke Bild hat dort die Bedienung → darunter)
      if (o.geteilt) schrift(a.name, b.x / rp + 50, b.y / rp + (b.x === 0 && b.y === 0 ? 72 : 24), a.farbe, "#0a0e14", 12, true);
      c.restore();
    }
    for (const r of anzeigen) {
      if (r.gang.w) this.gangAnzeige(c, r.gang, autos[r.folgen]);
      if (r.balance.w) this.balanceAnzeige(c, r.balance, autos, r.folgen, o.geteilt);
    }
    if (o.geteilt && bereiche.length === 2) {
      c.fillStyle = "#0a0e14";
      const b2 = bereiche[1];
      if (b2.x > 0) c.fillRect(b2.x / rp - 1, 0, 2, H);
      else c.fillRect(0, b2.y / rp - 1, W, 2);
    }
    if (kartenGroesse) this.minikarte(c, W, lagen, autos, bereiche[0].folgen, kartenGroesse);
    if (o.text) schrift(o.text, W / 2, H - 12, "rgba(10,14,20,0.82)", "#fff", W < 420 ? 11.5 : 13, true);
    this.treffer = { marken, karte: kartenGroesse ? { x: W - kartenGroesse - 10, y: 10, groesse: kartenGroesse } : null };
    if (!film && this.regler.bild(start)) this.zuLangsam?.();
    return true;
  }

  /** Balance eines Autos an seiner Stelle (zwischen den Raster-Stellen gemischt) */
  private balanceBei(a: Auto3d): { grad: number; staerke: number; gegen: boolean } {
    const g = a.balance?.grad;
    if (!g || !g.length || !Number.isFinite(a.stelle)) return { grad: 0, staerke: 0, gegen: false };
    const f = Math.max(0, Math.min(g.length - 1, a.stelle)), i = Math.floor(f), j = Math.min(g.length - 1, i + 1), grad = g[i] + (g[j] - g[i]) * (f - i);
    return { grad, staerke: balanceStaerke(grad), gegen: !!(a.balance!.gegen[i] || a.balance!.gegen[j]) };
  }

  /** Keil am Boden, wenn eine Achse rutscht (Fund 21.12.: „ich erkenne nicht, wann ein Auto unter- oder übersteuert“).
   *  Der Winkel ist der echte, nicht übertrieben. */
  private keilMalen(c: CanvasRenderingContext2D, a: Auto3d, l: { x: number; y: number; z: number; h: number }, bild: (x: number, y: number, z: number) => { x: number; y: number; tiefe: number } | null, kraft: number) {
    const { grad, staerke } = this.balanceBei(a);
    if (staerke <= 0.02) return;
    const ueber = grad > 0, nase = l.h + (Number.isFinite(a.schwimm) ? a.schwimm! : 0);
    // Übersteuern: ab der Fahrzeugmitte nach hinten (Fahrzeugachse gegen Fahrspur). Untersteuern: ab der Vorderachse nach
    // vorn – wohin die Räder zeigen gegen wohin es geht; Seite aus dem Radeinschlag
    const halb = halbeLaenge(a), sx = ueber ? l.x : l.x + Math.sin(nase) * halb * 0.6, sy = ueber ? l.y : l.y + Math.cos(nase) * halb * 0.6;
    const dreh = ueber ? Math.PI : 0, w0 = l.h + dreh;
    const w1 = ueber ? nase + Math.PI : l.h + (-Math.sign(a.lenkung ?? 0) || 1) * ((Math.abs(grad) * Math.PI) / 180);
    const von = ueber ? halb * 1.02 : halb * 0.6, bis = von + 7, z = l.z + 0.08;
    const pkt = (w: number, r: number) => bild(sx + Math.sin(w) * r, sy + Math.cos(w) * r, z);
    const ecken = [pkt(w0, von), pkt(w0, bis), pkt(w1, bis), pkt(w1, von)];
    if (ecken.some((p) => !p)) return;
    const farbe = ueber ? ueberFarbe() : unterFarbe();
    c.save();
    c.globalAlpha = kraft * (0.35 + 0.4 * staerke);
    c.fillStyle = farbe;
    c.beginPath();
    ecken.forEach((p) => c.lineTo(p!.x, p!.y));
    c.closePath();
    c.fill();
    c.globalAlpha = kraft;
    c.lineWidth = 2;
    c.strokeStyle = "rgba(255,255,255,0.9)";
    c.setLineDash([5, 4]);
    c.beginPath();
    c.moveTo(ecken[0]!.x, ecken[0]!.y);
    c.lineTo(ecken[1]!.x, ecken[1]!.y);
    c.stroke();
    c.setLineDash([]);
    c.strokeStyle = farbe;
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(ecken[3]!.x, ecken[3]!.y);
    c.lineTo(ecken[2]!.x, ecken[2]!.y);
    c.stroke();
    c.restore();
  }

  /** Gang (gelbes Feld) und Tempo unten im Bild – in jeder Kamera, auch wenn das Lenkrad gerade verdreht ist */
  private gangAnzeige(c: CanvasRenderingContext2D, r: { x: number; y: number; w: number; h: number }, a: Auto3d) {
    c.save();
    c.fillStyle = "rgba(10,14,20,0.82)";
    c.beginPath();
    c.roundRect(r.x, r.y, r.w, r.h, 7);
    c.fill();
    c.fillStyle = bildFarben().aktion;
    c.beginPath();
    c.roundRect(r.x, r.y, 30, r.h, 7);
    c.fill();
    c.fillStyle = bildFarben().aufAktion;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "800 18px system-ui, sans-serif";
    c.fillText(gangText(a.gang), r.x + 15, r.y + r.h / 2 + 1);
    if (r.w > 60 && a.tempo != null) {
      c.fillStyle = "#fff";
      c.textAlign = "right";
      c.font = "700 14px system-ui, sans-serif";
      c.fillText(String(Math.round(tempoWert(a.tempo))), r.x + r.w - 42, r.y + r.h / 2 + 1);
      c.fillStyle = "rgba(220,226,236,0.75)";
      c.textAlign = "left";
      c.font = "600 11px system-ui, sans-serif";
      c.fillText(tempoName(), r.x + r.w - 37, r.y + r.h / 2 + 1);
    }
    c.restore();
  }

  /** Balken unten: links Untersteuern, Mitte neutral, rechts Übersteuern – mit Klartext, sobald eine Achse rutscht */
  private balanceAnzeige(c: CanvasRenderingContext2D, r: { x: number; y: number; w: number; h: number }, autos: Auto3d[], folgen: number, geteilt: boolean) {
    const mitte = r.x + r.w / 2, y = r.y + r.h / 2, schmal = r.w < 200, weg = schmal ? 34 : 82, halb = r.w / 2 - weg;
    const e = this.balanceBei(autos[folgen]);
    c.save();
    c.fillStyle = "rgba(10,14,20,0.78)";
    c.beginPath();
    c.roundRect(r.x, r.y, r.w, r.h, 10);
    c.fill();
    c.font = "600 10.5px system-ui, sans-serif";
    c.textBaseline = "middle";
    c.textAlign = "left";
    c.fillStyle = e.grad < 0 && e.staerke > 0 ? unterFarbe() : "rgba(220,226,236,0.7)";
    c.fillText(schmal ? "Unter" : "Untersteuern", r.x + 8, y + 0.5);
    c.textAlign = "right";
    c.fillStyle = e.grad > 0 && e.staerke > 0 ? ueberFarbe() : "rgba(220,226,236,0.7)";
    c.fillText(schmal ? "Über" : "Übersteuern", r.x + r.w - 8, y + 0.5);
    c.fillStyle = "rgba(255,255,255,0.14)";
    c.beginPath();
    c.roundRect(mitte - halb, y - 3, halb * 2, 6, 3);
    c.fill();
    if (e.staerke > 0) {
      const l = Math.max(4, halb * Math.min(1, 0.15 + e.staerke * 0.85));
      c.fillStyle = e.grad > 0 ? ueberFarbe() : unterFarbe();
      c.beginPath();
      c.roundRect(e.grad > 0 ? mitte : mitte - l, y - 4, l, 8, 4);
      c.fill();
    }
    c.fillStyle = "#fff";
    c.fillRect(mitte - 1, y - 6, 2, 12);
    // das andere Auto als kleiner Strich in seiner Farbe
    if (!geteilt) autos.forEach((a, k) => {
      if (k === folgen || !a.balance) return;
      const f = this.balanceBei(a), x = mitte + Math.sign(f.grad) * halb * f.staerke;
      c.fillStyle = a.farbe;
      c.fillRect(x - 1.5, y - 7, 3, 14);
    });
    if (e.staerke > 0.05) {
      const grad = `${Math.round(Math.abs(e.grad))}°`;
      const text = e.grad > 0 ? `${autos[folgen].name}: Heck rutscht ${grad}${e.gegen ? " – Gegenlenken" : ""}` : `${autos[folgen].name}: schiebt über die Vorderräder ${grad}`;
      c.font = "700 12px system-ui, sans-serif";
      c.textAlign = "center";
      const b = c.measureText(text).width + 16;
      c.fillStyle = e.grad > 0 ? ueberFarbe() : unterFarbe();
      c.beginPath();
      c.roundRect(mitte - b / 2, r.y - 22, b, 18, 9);
      c.fill();
      c.fillStyle = "#0a0e14";
      c.fillText(text, mitte, r.y - 12.5);
    }
    c.restore();
  }

  /** Minikarte oben rechts (Wunsch 04.12.): die ganze Strecke von oben (Norden oben), beide Autos als Punkte */
  private minikarte(c: CanvasRenderingContext2D, W: number, lagen: Array<{ x: number; y: number }>, autos: Auto3d[], folgen: number, groesse: number) {
    const s = this.strecke!;
    if (!this.kartenPfad || this.kartenPfad.s !== s || this.kartenPfad.groesse !== groesse) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (let i = 0; i < s.n; i++) { x0 = Math.min(x0, s.x[i]); x1 = Math.max(x1, s.x[i]); y0 = Math.min(y0, s.y[i]); y1 = Math.max(y1, s.y[i]); }
      const rand = 12, f = (groesse - 2 * rand) / Math.max(1, x1 - x0, y1 - y0);
      const ox = rand + (groesse - 2 * rand - (x1 - x0) * f) / 2, oy = rand + (groesse - 2 * rand - (y1 - y0) * f) / 2;
      const fx = (x: number) => ox + (x - x0) * f, fy = (y: number) => groesse - oy - (y - y0) * f;
      const pfad = new Path2D();
      for (let i = 0; i <= s.n; i += 4) (i ? pfad.lineTo(fx(s.x[i]), fy(s.y[i])) : pfad.moveTo(fx(s.x[i]), fy(s.y[i])));
      pfad.closePath();
      this.kartenPfad = { s, groesse, pfad, x: fx, y: fy };
    }
    const k = this.kartenPfad, x = W - groesse - 10, y = 10;
    c.save();
    c.translate(x, y);
    c.fillStyle = "rgba(10,14,20,0.66)";
    c.strokeStyle = "rgba(255,255,255,0.14)";
    c.lineWidth = 1;
    c.beginPath();
    c.roundRect(0, 0, groesse, groesse, 12);
    c.fill();
    c.stroke();
    c.lineJoin = "round";
    c.strokeStyle = "rgba(0,0,0,0.55)";
    c.lineWidth = 5;
    c.stroke(k.pfad);
    c.strokeStyle = "rgba(235,240,248,0.9)";
    c.lineWidth = 2.5;
    c.stroke(k.pfad);
    // Start/Ziel
    const sx = k.x(s.x[0]), sy = k.y(s.y[0]), rx = Math.cos(s.h[0]) * 6, ry = Math.sin(s.h[0]) * 6;
    c.strokeStyle = bildFarben().aktion;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(sx - rx, sy - ry);
    c.lineTo(sx + rx, sy + ry);
    c.stroke();
    // Autos: das gezeigte zuletzt (oben) und mit hellem Rand
    const reihe = autos.map((_, i) => i).sort((p, q) => (p === folgen ? 1 : q === folgen ? -1 : 0));
    for (const i of reihe) {
      c.fillStyle = autos[i].farbe;
      c.strokeStyle = i === folgen ? "#fff" : "rgba(0,0,0,0.7)";
      c.lineWidth = i === folgen ? 2 : 1.5;
      c.beginPath();
      c.arc(k.x(lagen[i].x), k.y(lagen[i].y), i === folgen ? 5.5 : 4.5, 0, 2 * Math.PI);
      c.fill();
      c.stroke();
    }
    c.restore();
  }
}

const farben = new Map<string, number[]>();
/** Grundfarbe eines Autos: erste Farbe der Lackierung, sonst seine Kennfarbe */
function lackFarbe(a: Auto3d): number[] {
  return a.lack ? a.lack.farben[0] : farbeRgb(a.farbe);
}
function farbeRgb(hex: string): number[] {
  let f = farben.get(hex);
  if (!f) {
    const m = /^#([0-9a-f]{6})$/i.exec(hex);
    const v = m ? parseInt(m[1], 16) : 0xffffff;
    f = [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
    farben.set(hex, f);
  }
  return f;
}
