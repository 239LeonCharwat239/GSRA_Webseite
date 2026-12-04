// 3D-Ansicht mit WebGL (Wunsch 04.12., nach dem Vorbild großer Telemetrie-Programme):
//  * Kameras: Verfolger (hinter dem Auto), Cockpit (Innenraum mit Lenkrad, das sich mit dem echten Lenkwinkel dreht),
//    Von oben (dreht mit dem Auto); Minikarte oben rechts
//  * Bild: Einzeln (eigenes Auto kräftig, Referenz durchscheinend) oder Geteilt (zwei Bilder nebeneinander)
//  * Linien: jedes Auto seine eigene (Referenz blau, du gelb), auf Wunsch mit Gas (grün) und Bremse (rot) darin
//  * Himmel mit Sonne, Licht und Glanz auf Lack und Glas, Asphalt mit Körnung – aber nur, was die Daten hergeben:
//    keine erfundenen Bäume, Tribünen oder Mauern (Wunsch 04.12.: „realistisch, an die echte Strecke angeglichen“)
//  * Strecke mit echten Höhenmetern, Randsteinen (mit Seite) und Breite, wenn ein Streckenprofil aus einer
//    Telemetrie-Datei vorliegt – sonst flach aus der Streckenkarte (Randstein-Seite geschätzt)
//  * eigene Automodelle je Fahrzeugart (automodelle.ts)
// Reines WebGL2 ohne fremde Bibliothek. Die Szene zeichnet in eine eigene, unsichtbare Leinwand; das Bild wird in die
// sichtbare 2D-Leinwand kopiert und dort mit Schrift (Kurvennummern, Namen) ergänzt. Ohne WebGL2 bleibt die bisherige
// Canvas-Ansicht (ansicht3d.ts).
import { RASTER } from "./analyse.ts";
import { bandBauen, seiteFuer } from "./ansicht3d.ts";
import { COCKPIT, HALBE_LAENGE, LENKRAD, innenraumFuer, lenkradFuer, modellFuer, type AutoTyp } from "./automodelle.ts";
import type { Streckenprofil } from "./profil.ts";
import type { Flaeche } from "./runden.ts";
import type { Karte } from "./strecke.ts";

const FEIN = 4; // Zwischenpunkte je Rasterpunkt
const wrap = (i: number, n: number) => ((i % n) + n) % n;
const winkelDiff = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export type Abschnitt = { von: number; bis: number; seite: 1 | -1 };
export type Strecke3d = {
  /** Mitte fein (n+1 Punkte, letzter = erster), Richtung (0 = Norden, im Uhrzeigersinn), Krümmung 1/m (> 0 rechts) */
  x: Float64Array; y: Float64Array; z: Float64Array; h: Float64Array; kr: Float64Array; s: Float64Array;
  n: number; laenge: number; breite: number;
  randsteine: Abschnitt[]; neben: Abschnitt[];
  /** echte Höhen/Seiten aus einer Telemetrie-Datei */
  mitHoehe: boolean;
};
export type Pfad = { x: Float64Array; y: Float64Array };

/** Catmull-Rom durch eine geschlossene Folge (m Abschnitte, Punkt m = Punkt 0) → m·FEIN+1 Punkte */
function fein(w: ArrayLike<number>, m: number): Float64Array {
  const out = new Float64Array(m * FEIN + 1);
  const p = (i: number) => w[wrap(i, m)];
  for (let i = 0; i < m; i++) {
    for (let s = 0; s < FEIN; s++) {
      const t = s / FEIN, t2 = t * t, t3 = t2 * t;
      const a = p(i - 1), b = p(i), c = p(i + 1), d = p(i + 2);
      out[i * FEIN + s] = 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
    }
  }
  out[m * FEIN] = out[0];
  return out;
}

function fertigstellen(x: Float64Array, y: Float64Array, z: Float64Array, breite: number, mitHoehe: boolean): Omit<Strecke3d, "randsteine" | "neben"> {
  const n = x.length - 1;
  const h = new Float64Array(n + 1), s = new Float64Array(n + 1), kr = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) h[i] = Math.atan2(x[wrap(i + 1, n)] - x[wrap(i - 1, n)], y[wrap(i + 1, n)] - y[wrap(i - 1, n)]);
  for (let i = 1; i <= n; i++) s[i] = s[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]);
  const laenge = s[n] || 1, ds = laenge / n, w = Math.max(2, Math.round(6 / ds));
  for (let i = 0; i <= n; i++) kr[i] = winkelDiff(h[wrap(i - w, n)], h[wrap(i + w, n)]) / (2 * w * ds);
  return { x, y, z, h, kr, s, n, laenge, breite, mitHoehe };
}

/** Strecke aus dem Profil einer Telemetrie-Datei: echte Höhen, Breite und Randstein-Seiten */
export function streckeAusProfil(p: Streckenprofil): Strecke3d {
  const m = p.x.length - 1;
  const z = fein(p.z, m);
  const basis = fertigstellen(fein(p.x, m), fein(p.y, m), z, Math.max(7, Math.min(18, p.breite)), true);
  const ab = (f: { von: number; bis: number; seite: 1 | -1 }): Abschnitt => ({ von: Math.floor(f.von * basis.n), bis: Math.ceil(f.bis * basis.n), seite: f.seite });
  return {
    ...basis,
    randsteine: p.flaechen.filter((f) => f.art === "randstein" && f.bis >= f.von).map(ab),
    neben: p.flaechen.filter((f) => f.art === "neben" && f.bis >= f.von).map(ab),
  };
}

/** Strecke aus der Streckenkarte (ohne Höhen, Breite 12 m, Randstein-Seite aus der Kurve geschätzt) */
export function streckeAusKarte(k: Karte, flaechen: Flaeche[], spiegeln: boolean): Strecke3d {
  const m = k.x.length - 1;
  const sp = spiegeln ? -1 : 1;
  const x = fein(k.x, m).map((v) => v * sp);
  const basis = fertigstellen(x, fein(k.y, m), new Float64Array(m * FEIN + 1), 12, false);
  const band = bandBauen(k);
  const randsteine: Abschnitt[] = [], neben: Abschnitt[] = [];
  for (const f of flaechen) {
    if (!(f.bis >= f.von) || f.bis - f.von > 0.25) continue;
    const seite = (seiteFuer(band, Math.floor(f.von * band.n), Math.ceil(f.bis * band.n)) * sp) as 1 | -1;
    (f.art === "randstein" ? randsteine : neben).push({ von: Math.floor(f.von * basis.n), bis: Math.ceil(f.bis * basis.n), seite });
  }
  return { ...basis, randsteine, neben };
}

/** Echte Fahrlinie einer Runde (aus der Telemetrie-Datei, Raster x/y/z) fein auf die Strecke gelegt */
export function pfadAusLinie(linie: Float32Array, s: Strecke3d): Pfad | null {
  if (linie.length !== (RASTER + 1) * 3 || s.n !== RASTER * FEIN) return null;
  const x = new Float64Array(RASTER + 1), y = new Float64Array(RASTER + 1);
  for (let i = 0; i <= RASTER; i++) {
    x[i] = linie[i * 3];
    y[i] = linie[i * 3 + 1];
  }
  return { x: fein(x, RASTER), y: fein(y, RASTER) };
}

// ---------------------------------------------------------------- Fahrlinie ohne Telemetrie-Datei
/**
 * Geschätzte Ideallinie (für Runden ohne GPS-Linie): die Mitte wird wie ein Gummiband geglättet, das an den
 * Streckenrändern anschlägt – so entsteht „außen – innen – außen“ wie beim echten Fahren. Rückgabe: seitlicher Abstand
 * zur Mitte je feinem Punkt (+ = rechts).
 */
export function ideallinie(s: Strecke3d): Float64Array {
  const n = s.n, rand = Math.max(0.4, s.breite / 2 - 1.4), ds = s.laenge / n;
  const nx = new Float64Array(n), ny = new Float64Array(n);
  for (let i = 0; i < n; i++) { nx[i] = Math.cos(s.h[i]); ny[i] = -Math.sin(s.h[i]); }
  const o = new Float64Array(n + 1);
  for (const spanne of [45, 22, 11]) {
    const k = Math.max(1, Math.round(spanne / ds));
    for (let runde = 0; runde < 40; runde++) {
      for (let i = 0; i < n; i++) {
        const a = wrap(i - k, n), b = wrap(i + k, n);
        const mx = (s.x[a] + nx[a] * o[a] + s.x[b] + nx[b] * o[b]) / 2, my = (s.y[a] + ny[a] * o[a] + s.y[b] + ny[b] * o[b]) / 2;
        const d = (mx - s.x[i] - nx[i] * o[i]) * nx[i] + (my - s.y[i] - ny[i] * o[i]) * ny[i];
        o[i] = Math.max(-rand, Math.min(rand, o[i] + 0.6 * d));
      }
    }
  }
  o[n] = o[0];
  return o;
}

const ersatz = new WeakMap<Strecke3d, { o: Float64Array; pfade: Map<number, Pfad> }>();
/** Fahrlinie für eine Runde ohne GPS: Ideallinie, je Auto leicht versetzt (Referenz links, du rechts) – so fährt jedes
 *  Auto auf seiner eigenen Linie */
export function ersatzlinie(s: Strecke3d, versatz: number): Pfad {
  let e = ersatz.get(s);
  if (!e) ersatz.set(s, (e = { o: ideallinie(s), pfade: new Map() }));
  let p = e.pfade.get(versatz);
  if (!p) {
    const x = new Float64Array(s.n + 1), y = new Float64Array(s.n + 1);
    for (let i = 0; i <= s.n; i++) {
      const q = e.o[i] + versatz;
      x[i] = s.x[i] + Math.cos(s.h[i]) * q;
      y[i] = s.y[i] - Math.sin(s.h[i]) * q;
    }
    e.pfade.set(versatz, (p = { x, y }));
  }
  return p;
}

// ---------------------------------------------------------------- Geometrie
/** Material je Fläche (vierter Farbwert): 0 matt, 1 Lack, 2 Asphalt, 3 Gras, 4 Glas, 5 Leuchte, 6 Schatten, 7 Randstein, 8 Linie */
const M = { matt: 0, lack: 1, asphalt: 2, gras: 3, glas: 4, licht: 5, schatten: 6, randstein: 7, linie: 8 } as const;

class Gitter {
  w: number[] = [];
  dreieck(a: number[], b: number[], c: number[], f: number[], m = 0) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (const p of [a, b, c]) this.w.push(p[0], p[1], p[2], nx, ny, nz, f[0], f[1], f[2], m);
  }
  viereck(a: number[], b: number[], c: number[], d: number[], f: number[], m = 0) {
    this.dreieck(a, b, c, f, m);
    this.dreieck(a, c, d, f, m);
  }
  daten() {
    return new Float32Array(this.w);
  }
}

const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
const ASPHALT = [0.27, 0.28, 0.31], LINIE = [0.9, 0.9, 0.9];
const GRAS = [0.27, 0.44, 0.22], GRAS2 = [0.25, 0.41, 0.2], LAND = [0.22, 0.36, 0.18];
const ROT = [0.82, 0.1, 0.1], WEISS = [0.94, 0.94, 0.94], SAND = [0.72, 0.6, 0.42];
const BODEN = [0.24, 0.34, 0.2];
const RAND_GRAS = 7, RAND_LAND = 45;
/** Höhe neben der Strecke (relativ zur Mitte): Gras fällt leicht, das Land dahinter deutlicher ab */
const gelaende = (q: number, halb: number) => {
  const a = Math.abs(q) - halb;
  if (a <= 0) return 0;
  if (a <= RAND_GRAS) return (-0.25 * a) / RAND_GRAS;
  return -0.25 - (4.75 * Math.min(1, (a - RAND_GRAS) / (RAND_LAND - RAND_GRAS)));
};

/** Nur, was aus den Daten kommt (Wunsch 04.12.: „nichts, was falsch dort steht“): Asphalt in echter Breite und Höhe,
 *  Randsteine und Stellen neben der Strecke dort, wo Autos sie berührt haben, die Ziellinie bei 0 %. Drumherum neutrales
 *  Gelände – keine erfundenen Mauern, Bäume oder Tribünen. */
function streckenGeometrie(s: Strecke3d): { boden: Float32Array; auflage: Float32Array } {
  const boden = new Gitter(), auflage = new Gitter();
  const halb = s.breite / 2;
  const P = (i: number, q: number, dz: number) => [s.x[i] + Math.cos(s.h[i]) * q, s.y[i] - Math.sin(s.h[i]) * q, s.z[i] + dz];
  const streifen = (g: Gitter, i: number, q0: number, q1: number, dz0: number, dz1: number, f: number[], m = 0) =>
    g.viereck(P(i, q0, dz0), P(i, q1, dz1), P(i + 1, q1, dz1), P(i + 1, q0, dz0), f, m);
  let zMin = Infinity, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < s.n; i++) {
    zMin = Math.min(zMin, s.z[i]);
    x0 = Math.min(x0, s.x[i]); x1 = Math.max(x1, s.x[i]); y0 = Math.min(y0, s.y[i]); y1 = Math.max(y1, s.y[i]);
    const takt = Math.floor(s.s[i] / 12) % 2 === 0;
    // Asphalt; Körnung und Flecken macht der Shader
    streifen(boden, i, -halb, halb, 0, 0, ASPHALT, M.asphalt);
    for (const seite of [1, -1]) {
      streifen(boden, i, seite * halb, seite * (halb + RAND_GRAS), 0, gelaende(halb + RAND_GRAS, halb), takt ? GRAS : GRAS2, M.gras);
      streifen(boden, i, seite * (halb + RAND_GRAS), seite * (halb + RAND_LAND), gelaende(halb + RAND_GRAS, halb), gelaende(halb + RAND_LAND, halb), LAND, M.gras);
      streifen(auflage, i, seite * (halb - 0.36), seite * (halb - 0.2), 0.012, 0.012, LINIE);
    }
  }
  // Randsteine: rot-weiß im 2-m-Takt, leicht erhöht mit Kante, vom Asphalt bis etwas ins Gras
  for (const r of s.randsteine) {
    for (let i = r.von; i < r.bis; i++) {
      const j = wrap(i, s.n);
      const f = Math.floor(s.s[j] / 2) % 2 === 0 ? ROT : WEISS;
      streifen(auflage, j, r.seite * (halb - 1.0), r.seite * (halb - 0.85), 0.015, 0.06, mix(f, [0, 0, 0], 0.15), M.randstein);
      streifen(auflage, j, r.seite * (halb - 0.85), r.seite * (halb + 0.7), 0.06, gelaende(halb + 0.7, halb) + 0.05, f, M.randstein);
    }
  }
  // Stellen neben der Strecke (dort waren Autos neben dem Asphalt): Kies/Sand
  for (const r of s.neben) {
    for (let i = r.von; i < r.bis; i++) {
      const j = wrap(i, s.n);
      streifen(auflage, j, r.seite * (halb + 0.4), r.seite * (halb + 5), 0.015, gelaende(halb + 5, halb) + 0.015, SAND, M.gras);
    }
  }
  // Start/Ziel: Schachbrett quer über die Strecke (bei 0 % der Runde)
  const felder = Math.max(6, Math.round(s.breite / 1.2)), b = s.breite / felder;
  const vx = Math.sin(s.h[0]), vy = Math.cos(s.h[0]), rx = Math.cos(s.h[0]), ry = -Math.sin(s.h[0]);
  const Q = (a: number, q: number) => [s.x[0] + vx * a + rx * q, s.y[0] + vy * a + ry * q, s.z[0] + 0.045];
  for (let k = 0; k < felder; k++) {
    for (let r = 0; r < 2; r++) {
      const q0 = -halb + k * b, a0 = (r - 1) * b;
      auflage.viereck(Q(a0, q0), Q(a0, q0 + b), Q(a0 + b, q0 + b), Q(a0 + b, q0), (k + r) % 2 ? WEISS : [0.08, 0.08, 0.09]);
    }
  }
  // Boden bis zum Horizont
  const rand = 2500, zb = zMin - 5.5;
  boden.viereck([x0 - rand, y0 - rand, zb], [x1 + rand, y0 - rand, zb], [x1 + rand, y1 + rand, zb], [x0 - rand, y1 + rand, zb], BODEN, M.gras);
  return { boden: boden.daten(), auflage: auflage.daten() };
}

export type Pedale = { g: ArrayLike<number>; b: ArrayLike<number> };
/** Farbe für Gas & Bremse: rot = Bremse (je fester, desto kräftiger), grün = Gas, hellgrau = rollen */
export function pedalFarbe(g: number, b: number): number[] {
  if (b > 0.03) return mix([0.95, 0.75, 0.75], [0.95, 0.12, 0.1], Math.min(1, b * 1.4));
  if (g > 0.05) return mix([0.85, 0.85, 0.55], [0.15, 0.85, 0.3], Math.min(1, g));
  return [0.82, 0.82, 0.85];
}

/** Linie eines Autos auf der Strecke: in seiner Farbe; bei „Gas & Bremse“ innen die Pedalfarben, außen ein Rand in der
 *  Farbe des Autos (Wunsch 04.12.: „jeder seine eigene Linie, blau und gelb“) */
function linienGeometrie(s: Strecke3d, pfad: Pfad, breite: number, farbe: number[], pedale: Pedale | null, hoeher: number): Float32Array {
  const g = new Gitter();
  const px = pfad.x, py = pfad.y;
  const richtung = (i: number) => Math.atan2(px[wrap(i + 1, s.n)] - px[wrap(i - 1, s.n)], py[wrap(i + 1, s.n)] - py[wrap(i - 1, s.n)]);
  const P = (i: number, h: number, q: number, dz: number) => [px[i] + Math.cos(h) * q, py[i] - Math.sin(h) * q, s.z[i] + hoeher + dz];
  const pedal = (i: number) => {
    if (!pedale) return farbe;
    const r = i / FEIN, a = Math.floor(r), t = r - a, c = Math.min(RASTER, a + 1);
    return pedalFarbe(pedale.g[a] + (pedale.g[c] - pedale.g[a]) * t, pedale.b[a] + (pedale.b[c] - pedale.b[a]) * t);
  };
  let h0 = richtung(0);
  for (let i = 0; i < s.n; i++) {
    const h1 = richtung(i + 1);
    if (pedale) {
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

/** Weicher Schatten unter dem Auto: innen dunkel, zum Rand hin auslaufend (Stärke im Rot-Wert) */
function schattenGeometrie(): Float32Array {
  const g = new Gitter();
  const innen = (x: number, y: number) => [x, y, 0.03], ring: number[][] = [], kern: number[][] = [];
  const n = 20;
  for (let k = 0; k < n; k++) {
    const w = (k / n) * 2 * Math.PI, c = Math.cos(w), s = Math.sin(w);
    kern.push(innen(c * 0.85, s * 2.0));
    ring.push(innen(c * 1.45, s * 2.85));
  }
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n;
    g.dreieck(innen(0, 0), kern[k], kern[j], [1, 0, 0], M.schatten);
    // Rand: innen Stärke 1, außen 0
    g.w.push(...kern[k], 0, 0, 1, 1, 0, 0, M.schatten, ...ring[k], 0, 0, 1, 0, 0, 0, M.schatten, ...ring[j], 0, 0, 1, 0, 0, 0, M.schatten);
    g.w.push(...kern[k], 0, 0, 1, 1, 0, 0, M.schatten, ...ring[j], 0, 0, 1, 0, 0, 0, M.schatten, ...kern[j], 0, 0, 1, 1, 0, 0, M.schatten);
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
  /** Fahrlinie (echt aus der Telemetrie-Datei oder geschätzt, siehe ersatzlinie) */
  pfad: Pfad | null; pedale: Pedale | null;
  /** seitlich versetzen (nur ohne Pfad) */
  versatz?: number;
  /** im Cockpit: Lenkwinkel (Bogenmaß, + = links wie bei iRacing), Tempo km/h, Gang */
  lenkung?: number; tempo?: number; gang?: number;
};
export type Bild3d = {
  kamera: Kamera3d;
  /** Einzeln: Kamera am Auto „folgen“, die Referenz (Index 0) durchscheinend. Geteilt: je Auto ein Bild */
  geteilt: boolean;
  folgen: number;
  linie: "keine" | "renn" | "pedale";
  marken?: Array<{ i: number; text: string; wichtig?: boolean }>;
  text?: string;
  /** Minikarte oben rechts (Standard: an) */
  karte?: boolean;
};

const VS = `#version 300 es
in vec3 aPos; in vec3 aNor; in vec4 aCol;
uniform mat4 uVP; uniform mat4 uM; uniform vec3 uFarbe;
out vec3 vNor; out vec3 vCol; out vec3 vWelt; flat out float vMat;
void main() {
  vec4 w = uM * vec4(aPos, 1.0);
  vWelt = w.xyz;
  vNor = mat3(uM) * aNor;
  float lack = aCol.a > 0.5 && aCol.a < 1.5 ? 1.0 : 0.0;
  vCol = mix(aCol.rgb, aCol.rgb * uFarbe, lack);
  vMat = aCol.a;
  gl_Position = uVP * w;
}`;
const FS = `#version 300 es
precision highp float;
in vec3 vNor; in vec3 vCol; in vec3 vWelt; flat in float vMat;
uniform vec3 uLicht; uniform vec3 uAuge; uniform vec3 uNebel; uniform vec3 uOben; uniform float uDichte; uniform float uAlpha; uniform float uHell;
out vec4 farbe;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float rauschen(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  int m = int(vMat + 0.5);
  if (m == 6) { farbe = vec4(0.0, 0.0, 0.0, uAlpha * vCol.r); return; }
  vec3 n = normalize(vNor);
  vec3 v = normalize(uAuge - vWelt);
  if (dot(n, v) < 0.0) n = -n;
  vec3 c = vCol;
  float abstand = length(vWelt - uAuge);
  if (m == 2) {
    // Asphalt: feine Körnung (nah), Flecken und Ausbesserungen (weit)
    float fein = mix(rauschen(vWelt.xy * 9.0), 0.5, clamp(abstand / 60.0, 0.0, 1.0));
    float grob = rauschen(vWelt.xy * 0.35) * 0.6 + rauschen(vWelt.xy * 0.045) * 0.4;
    c *= 0.86 + 0.16 * fein + 0.16 * (grob - 0.5);
  } else if (m == 3) {
    float k = rauschen(vWelt.xy * 0.7) * 0.5 + rauschen(vWelt.xy * 0.08) * 0.5;
    c *= 0.84 + 0.3 * k;
  }
  float diff = max(dot(n, uLicht), 0.0);
  vec3 himmel = mix(uNebel * 0.85, uOben, 0.5 + 0.5 * n.z);
  vec3 col = c * (vec3(1.0, 0.96, 0.88) * diff * 0.82 + himmel * 0.5 + 0.05);
  if (m == 1 || m == 4 || m == 7) {
    // Lack, Glas, Randstein: Glanzpunkt und gespiegelter Himmel (am Rand stärker)
    vec3 h = normalize(uLicht + v);
    float glanz = pow(max(dot(n, h), 0.0), m == 4 ? 140.0 : m == 1 ? 70.0 : 24.0);
    float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
    vec3 r = reflect(-v, n);
    vec3 spiegel = mix(uNebel, uOben, clamp(r.z * 1.6, 0.0, 1.0));
    float s = m == 4 ? 0.75 : m == 1 ? 0.42 : 0.12;
    col += vec3(1.0, 0.97, 0.9) * glanz * (m == 7 ? 0.2 : 0.9) + spiegel * (fres * s + (m == 4 ? 0.12 : 0.0));
  }
  if (m == 5) col = c * 1.3;
  if (m == 8) col = c * (0.7 + 0.4 * diff);
  col *= uHell;
  float e = abstand * uDichte;
  col = mix(col, uNebel, 1.0 - exp(-e * e));
  col = col / (1.0 + col * 0.2) * 1.14;
  farbe = vec4(col, uAlpha);
}`;
// Himmel: ein Dreieck über das ganze Bild, Richtung je Bildpunkt aus der Kehrmatrix
const VS_HIMMEL = `#version 300 es
uniform mat4 uKehr;
out vec3 vRichtung;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vec4 a = uKehr * vec4(p, 1.0, 1.0), b = uKehr * vec4(p, -1.0, 1.0);
  vRichtung = a.xyz / a.w - b.xyz / b.w;
  gl_Position = vec4(p, 0.0, 1.0);
}`;
const FS_HIMMEL = `#version 300 es
precision highp float;
in vec3 vRichtung;
uniform vec3 uNebel; uniform vec3 uOben; uniform vec3 uSonne;
out vec4 farbe;
void main() {
  vec3 d = normalize(vRichtung);
  float h = d.z;
  vec3 c = mix(uNebel, uOben, pow(clamp(h, 0.0, 1.0), 0.5));
  c = mix(c, uNebel * 0.9, clamp(-h * 8.0, 0.0, 1.0));
  float s = max(dot(d, uSonne), 0.0);
  c += vec3(1.0, 0.92, 0.75) * (pow(s, 700.0) * 1.4 + pow(s, 10.0) * 0.14);
  c = c / (1.0 + c * 0.2) * 1.14;
  farbe = vec4(c, 1.0);
}`;
const HORIZONT: V3 = [0.7, 0.75, 0.81];
const ZENIT: V3 = [0.24, 0.43, 0.74];
const SONNE = norm([0.48, -0.55, 0.68]);

type Puffer = { vao: WebGLVertexArrayObject; buf: WebGLBuffer; ecken: number };

export class Szene3d {
  readonly leinwand: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private progHimmel: WebGLProgram;
  private leer: WebGLVertexArrayObject;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private uh: Record<string, WebGLUniformLocation | null> = {};
  private strecke: Strecke3d | null = null;
  private boden: Puffer | null = null;
  private auflage: Puffer | null = null;
  private linien = new Map<string, Puffer>();
  private modelle = new Map<string, Puffer>();
  private schatten: Puffer;
  private kartenPfad: { s: Strecke3d; groesse: number; pfad: Path2D; x: (x: number) => number; y: (y: number) => number } | null = null;
  verloren = false;

  static erstellen(): Szene3d | null {
    try {
      const c = document.createElement("canvas");
      const gl = c.getContext("webgl2", { antialias: true, preserveDrawingBuffer: true, alpha: false });
      return gl ? new Szene3d(c, gl) : null;
    } catch {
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
    const programm = (vs: string, fs: string, attribute: string[]) => {
      const p = gl.createProgram()!;
      gl.attachShader(p, shader(gl.VERTEX_SHADER, vs));
      gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs));
      attribute.forEach((a, i) => gl.bindAttribLocation(p, i, a));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "Programm");
      return p;
    };
    this.prog = programm(VS, FS, ["aPos", "aNor", "aCol"]);
    for (const n of ["uVP", "uM", "uFarbe", "uLicht", "uAuge", "uNebel", "uOben", "uDichte", "uAlpha", "uHell"]) this.u[n] = gl.getUniformLocation(this.prog, n);
    this.progHimmel = programm(VS_HIMMEL, FS_HIMMEL, []);
    for (const n of ["uKehr", "uNebel", "uOben", "uSonne"]) this.uh[n] = gl.getUniformLocation(this.progHimmel, n);
    this.leer = gl.createVertexArray()!;
    this.schatten = this.hochladen(schattenGeometrie());
  }

  private freigeben(p: Puffer | null) {
    if (!p) return;
    this.gl.deleteBuffer(p.buf);
    this.gl.deleteVertexArray(p.vao);
  }

  private hochladen(daten: Float32Array, alt?: Puffer | null): Puffer {
    const gl = this.gl;
    this.freigeben(alt ?? null);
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
    gl.bindVertexArray(null);
    return { vao, buf, ecken: daten.length / 10 };
  }

  /** neue Strecke (oder dieselbe: nichts zu tun) */
  streckeSetzen(s: Strecke3d) {
    if (this.strecke === s) return;
    this.strecke = s;
    const g = streckenGeometrie(s);
    this.boden = this.hochladen(g.boden, this.boden);
    this.auflage = this.hochladen(g.auflage, this.auflage);
    for (const p of this.linien.values()) this.freigeben(p);
    this.linien.clear();
    this.kartenPfad = null;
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

  private modell(schluessel: string, bauen: () => Float32Array): Puffer {
    let p = this.modelle.get(schluessel);
    if (!p) {
      p = this.hochladen(bauen());
      this.modelle.set(schluessel, p);
    }
    return p;
  }

  /** Lage eines Autos: Punkt auf seinem Pfad, Richtung, Steigung */
  lage(a: Auto3d): { x: number; y: number; z: number; h: number; steigung: number } {
    const s = this.strecke!;
    const f = ((a.stelle * FEIN) % s.n + s.n) % s.n, i = Math.floor(f), t = f - i, j = wrap(i + 1, s.n);
    const px = a.pfad?.x ?? s.x, py = a.pfad?.y ?? s.y;
    const ds = s.laenge / s.n, k = Math.max(1, Math.round(1.5 / ds));
    const h = Math.atan2(px[wrap(i + k, s.n)] - px[wrap(i - k, s.n)], py[wrap(i + k, s.n)] - py[wrap(i - k, s.n)]);
    const v = a.pfad ? 0 : a.versatz ?? 0;
    return {
      x: px[i] + (px[j] - px[i]) * t + Math.cos(h) * v,
      y: py[i] + (py[j] - py[i]) * t - Math.sin(h) * v,
      z: s.z[i] + (s.z[j] - s.z[i]) * t,
      h,
      steigung: Math.atan2(s.z[wrap(i + k, s.n)] - s.z[wrap(i - k, s.n)], 2 * k * ds),
    };
  }

  /** Kamera für ein Auto: geglättete Blickrichtung, je nach Art */
  private kamera(a: Auto3d, art: Kamera3d): { auge: V3; ziel: V3; oben: V3; fov: number; dichte: number } {
    const s = this.strecke!, l = this.lage(a), ds = s.laenge / s.n;
    if (art === "cockpit") {
      // fest im Auto (neigt sich mit), der Blick geht etwas in die Kurve hinein wie beim Fahrer
      const m = autoMatrix(l.x, l.y, l.z, l.h, l.steigung), c = COCKPIT[a.typ];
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
      return { auge: [l.x - vx * 9, l.y - vy * 9, l.z + 46], ziel: [l.x + vx * 12, l.y + vy * 12, l.z], oben: [vx, vy, 0], fov: (50 * Math.PI) / 180, dichte: 0.001 };
    }
    const hinten = 6.2 + HALBE_LAENGE[a.typ] * 1.25;
    return { auge: [l.x - vx * hinten, l.y - vy * hinten, l.z + 2.6], ziel: [l.x + vx * 9, l.y + vy * 9, l.z + 1.0], oben: [0, 0, 1], fov: (55 * Math.PI) / 180, dichte: 0.0019 };
  }

  /** Zeichnet in die sichtbare 2D-Leinwand (Größe = ihre Anzeige-Größe × Pixeldichte) */
  zeichnen(ziel: HTMLCanvasElement, autos: Auto3d[], o: Bild3d): boolean {
    const s = this.strecke;
    if (!s || this.verloren || !autos.length) return false;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const bw = Math.max(1, Math.round(ziel.clientWidth * dpr)), bh = Math.max(1, Math.round(ziel.clientHeight * dpr));
    if (ziel.width !== bw || ziel.height !== bh) { ziel.width = bw; ziel.height = bh; }
    if (this.leinwand.width !== bw || this.leinwand.height !== bh) { this.leinwand.width = bw; this.leinwand.height = bh; }
    const gl = this.gl;
    gl.enable(gl.SCISSOR_TEST);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(HORIZONT[0], HORIZONT[1], HORIZONT[2], 1);
    gl.viewport(0, 0, bw, bh);
    gl.scissor(0, 0, bw, bh);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Bildbereiche: einzeln eins, geteilt zwei (nebeneinander, bei schmalem Bild übereinander)
    const bereiche: Array<{ x: number; y: number; w: number; h: number; folgen: number }> = [];
    if (o.geteilt && autos.length >= 2) {
      if (bw >= bh * 1.15) {
        const w = Math.floor(bw / 2);
        bereiche.push({ x: 0, y: 0, w: w - 1, h: bh, folgen: 0 }, { x: w + 1, y: 0, w: bw - w - 1, h: bh, folgen: 1 });
      } else {
        const h = Math.floor(bh / 2);
        bereiche.push({ x: 0, y: 0, w: bw, h: h - 1, folgen: 0 }, { x: 0, y: h + 1, w: bw, h: bh - h - 1, folgen: 1 });
      }
    } else bereiche.push({ x: 0, y: 0, w: bw, h: bh, folgen: Math.min(autos.length - 1, Math.max(0, o.folgen)) });

    const lagen = autos.map((a) => this.lage(a));
    const matrizen = lagen.map((l) => autoMatrix(l.x, l.y, l.z, l.h, l.steigung));
    const projektionen: Array<{ vp: M4; b: (typeof bereiche)[number]; lenkrad: V3 | null }> = [];
    for (const b of bereiche) {
      const gy = bh - b.y - b.h; // WebGL zählt von unten
      gl.viewport(b.x, gy, b.w, b.h);
      gl.scissor(b.x, gy, b.w, b.h);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      const imAuto = o.kamera === "cockpit";
      const k = this.kamera(autos[b.folgen], o.kamera);
      // Hochformat (Handy, geteilt übereinander): Blickwinkel so weiten, dass seitlich so viel zu sehen ist wie bei 6:5
      const seiten = b.w / b.h;
      const fov = seiten < 1.2 ? Math.min((100 * Math.PI) / 180, 2 * Math.atan((Math.tan(k.fov / 2) * 1.2) / seiten)) : k.fov;
      const vp = mal(perspektive(fov, seiten, imAuto ? 0.08 : 0.5, 4000), blick(k.auge, k.ziel, k.oben));

      // Himmel
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.useProgram(this.progHimmel);
      gl.uniformMatrix4fv(this.uh.uKehr, false, invertieren(vp));
      gl.uniform3f(this.uh.uNebel, HORIZONT[0], HORIZONT[1], HORIZONT[2]);
      gl.uniform3f(this.uh.uOben, ZENIT[0], ZENIT[1], ZENIT[2]);
      gl.uniform3f(this.uh.uSonne, SONNE[0], SONNE[1], SONNE[2]);
      gl.bindVertexArray(this.leer);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);

      gl.useProgram(this.prog);
      gl.uniform3f(this.u.uLicht, SONNE[0], SONNE[1], SONNE[2]);
      gl.uniform3f(this.u.uNebel, HORIZONT[0], HORIZONT[1], HORIZONT[2]);
      gl.uniform3f(this.u.uOben, ZENIT[0], ZENIT[1], ZENIT[2]);
      gl.uniformMatrix4fv(this.u.uVP, false, vp);
      gl.uniform3f(this.u.uAuge, k.auge[0], k.auge[1], k.auge[2]);
      gl.uniform1f(this.u.uDichte, k.dichte);
      const eins = autoMatrix(0, 0, 0, 0, 0);
      const flaeche = (p: Puffer, m: M4, farbe: number[] = [1, 1, 1], alpha = 1, hell = 1) => {
        gl.uniformMatrix4fv(this.u.uM, false, m);
        gl.uniform3f(this.u.uFarbe, farbe[0], farbe[1], farbe[2]);
        gl.uniform1f(this.u.uAlpha, alpha);
        gl.uniform1f(this.u.uHell, hell);
        gl.bindVertexArray(p.vao);
        gl.drawArrays(gl.TRIANGLES, 0, p.ecken);
      };
      gl.disable(gl.BLEND);
      gl.depthFunc(gl.LESS);
      if (this.boden) flaeche(this.boden, eins);
      // Aufgemaltes (Randsteine, Linien) ohne Flimmern über dem Asphalt
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-1, -2);
      if (this.auflage) flaeche(this.auflage, eins);
      if (o.linie !== "keine") {
        gl.polygonOffset(-2, -4);
        // jedes Auto seine eigene Linie in seiner Farbe; das gezeigte etwas breiter
        autos.forEach((a, k2) => {
          if (!a.pfad) return;
          const eigen = k2 === b.folgen;
          const pedal = o.linie === "pedale" && !!a.pedale;
          const schl = `${this.id(a.pfad)}|${this.id(a.pedale)}|${a.farbe}|${pedal ? "p" : "r"}|${eigen ? 1 : 0}|${k2}`;
          const p = this.linie(schl, () => linienGeometrie(s, a.pfad!, eigen ? 0.62 : 0.44, farbeRgb(a.farbe), pedal ? a.pedale : null, 0.03 + k2 * 0.006));
          flaeche(p, eins);
        });
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);
      // feste Autos; im Cockpit statt des eigenen Autos der Innenraum mit Lenkrad; die Referenz einzeln durchscheinend.
      // Im Cockpit wird ein anderes Auto, das (fast) im eigenen steckt – gleichauf, z. B. am Start –, durchscheinend und
      // verschwindet unter 3 m ganz (sonst sähe man seine Lackflächen im eigenen Innenraum).
      const nah = (k2: number) => {
        if (!imAuto || k2 === b.folgen) return 1;
        const d = Math.hypot(lagen[k2].x - lagen[b.folgen].x, lagen[k2].y - lagen[b.folgen].y);
        return Math.max(0, Math.min(1, (d - 3) / 5));
      };
      const geist = (k2: number) => (o.geteilt ? k2 !== b.folgen : k2 === 0 && autos.length > 1) || nah(k2) < 1;
      let lenkradBild: V3 | null = null;
      autos.forEach((a, k2) => {
        if (imAuto && k2 === b.folgen) {
          const farbe = farbeRgb(a.farbe);
          flaeche(this.modell(`innen-${a.typ}`, () => innenraumFuer(a.typ).daten), matrizen[k2], farbe);
          const lr = LENKRAD[a.typ];
          const m = mal(mal(mal(matrizen[k2], verschieben(lr.x, lr.y, lr.z)), drehX(lr.neigung)), drehY(-(a.lenkung ?? 0)));
          flaeche(this.modell(`lenkrad-${a.typ}`, () => lenkradFuer(a.typ).daten), m, farbe);
          lenkradBild = punktIn(m, [0, -0.03, lr.eckig ? lr.r * 0.06 : 0.005]);
          return;
        }
        if (geist(k2)) return;
        flaeche(this.modell(a.typ, () => modellFuer(a.typ).daten), matrizen[k2], farbeRgb(a.farbe));
      });
      projektionen.push({ vp, b, lenkrad: lenkradBild });
      // Schatten und durchscheinende Autos: erst Tiefe, dann Farbe (sonst sieht man Innenflächen)
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      autos.forEach((_, k2) => {
        if ((imAuto && k2 === b.folgen) || nah(k2) <= 0) return;
        flaeche(this.schatten, matrizen[k2], [1, 1, 1], (geist(k2) ? 0.25 : 0.55) * nah(k2));
      });
      autos.forEach((a, k2) => {
        if (!geist(k2) || (imAuto && k2 === b.folgen) || nah(k2) <= 0) return;
        const m = matrizen[k2], p = this.modell(a.typ, () => modellFuer(a.typ).daten);
        gl.depthMask(true);
        gl.colorMask(false, false, false, false);
        flaeche(p, m);
        gl.colorMask(true, true, true, true);
        gl.depthMask(false);
        gl.depthFunc(gl.LEQUAL);
        flaeche(p, m, farbeRgb(a.farbe), 0.42 * nah(k2), 1.2);
        gl.depthFunc(gl.LESS);
      });
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);

    // ins sichtbare Bild kopieren und beschriften
    const c = ziel.getContext("2d");
    if (!c) return false;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.leinwand, 0, 0);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = bw / dpr, H = bh / dpr;
    // leichte Abdunklung zum Rand (wirkt wie ein Kameraobjektiv)
    const rand = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.78);
    rand.addColorStop(0, "rgba(0,0,0,0)");
    rand.addColorStop(1, "rgba(0,0,0,0.32)");
    c.fillStyle = rand;
    c.fillRect(0, 0, W, H);
    const schrift = (text: string, x: number, y: number, hinter: string, vorne = "#fff", gross = 12) => {
      c.font = `600 ${gross}px system-ui, sans-serif`;
      const w = c.measureText(text).width + 12;
      c.fillStyle = hinter;
      c.beginPath();
      c.roundRect(x - w / 2, y - gross - 6, w, gross + 8, 6);
      c.fill();
      c.fillStyle = vorne;
      c.textAlign = "center";
      c.textBaseline = "alphabetic";
      c.fillText(text, x, y - 3);
    };
    for (const { vp, b, lenkrad } of projektionen) {
      c.save();
      c.beginPath();
      c.rect(b.x / dpr, b.y / dpr, b.w / dpr, b.h / dpr);
      c.clip();
      const bild = (x: number, y: number, z: number) => {
        const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12], cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13], cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
        if (cw < 0.05) return null;
        return { x: (b.x + ((cx / cw + 1) / 2) * b.w) / dpr, y: (b.y + ((1 - cy / cw) / 2) * b.h) / dpr, tiefe: cw };
      };
      // Kurvennummern über der Strecke (nur nahe und vor der Kamera)
      for (const m of o.marken ?? []) {
        const i = wrap(Math.round(m.i * FEIN), s.n);
        const p = bild(s.x[i], s.y[i], s.z[i] + 5);
        if (!p || p.tiefe > 650) continue;
        schrift(m.text, p.x, p.y, m.wichtig ? "rgba(255,77,77,0.92)" : "rgba(10,14,20,0.78)", "#fff", p.tiefe < 120 ? 13 : 11);
      }
      // Namen über den anderen Autos (das gezeigte nur von oben)
      autos.forEach((a, k2) => {
        if (k2 === b.folgen && o.kamera !== "oben") return;
        const l = lagen[k2], p = bild(l.x, l.y, l.z + (o.kamera === "oben" ? 0 : 2.4));
        if (!p || p.tiefe > 900) return;
        // von oben neben das Auto (sonst verdeckt das Schild das Auto), sonst darüber
        if (o.kamera === "oben") schrift(a.name, p.x + (k2 === 0 ? -48 : 48), p.y + 8, a.farbe, "#0a0e14", 11);
        else schrift(a.name, p.x, p.y, a.farbe, "#0a0e14", 11);
      });
      // Cockpit: Gang und Tempo auf dem Bildschirm des Lenkrads
      const a = autos[b.folgen];
      if (lenkrad && a.tempo != null) {
        const p = bild(lenkrad[0], lenkrad[1], lenkrad[2]);
        if (p) {
          c.textAlign = "center";
          c.fillStyle = "#e8fbff";
          c.font = `700 ${Math.round(Math.max(12, Math.min(26, b.h / dpr / 22)))}px system-ui, sans-serif`;
          c.fillText(a.gang != null && a.gang > 0 ? String(Math.round(a.gang)) : a.gang === -1 ? "R" : "N", p.x, p.y - 2);
          c.font = `600 ${Math.round(Math.max(10, Math.min(15, b.h / dpr / 36)))}px system-ui, sans-serif`;
          c.fillText(`${Math.round(a.tempo)} km/h`, p.x, p.y + 14);
        }
      }
      if (o.geteilt) schrift(a.name, b.x / dpr + 50, b.y / dpr + 24, a.farbe, "#0a0e14", 12);
      c.restore();
    }
    if (o.geteilt && bereiche.length === 2) {
      c.fillStyle = "#0a0e14";
      const b2 = bereiche[1];
      if (b2.x > 0) c.fillRect(b2.x / dpr - 1, 0, 2, H);
      else c.fillRect(0, b2.y / dpr - 1, W, 2);
    }
    if (o.karte !== false) this.minikarte(c, W, lagen, autos, bereiche[0].folgen);
    if (o.text) schrift(o.text, W / 2, H - 12, "rgba(10,14,20,0.82)", "#fff", 13);
    return true;
  }

  /** Minikarte oben rechts (Wunsch 04.12.): die ganze Strecke von oben (Norden oben), beide Autos als Punkte */
  private minikarte(c: CanvasRenderingContext2D, W: number, lagen: Array<{ x: number; y: number }>, autos: Auto3d[], folgen: number) {
    const s = this.strecke!;
    const groesse = Math.round(Math.max(78, Math.min(180, W * 0.2)));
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
    c.strokeStyle = "#ffcc00";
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
