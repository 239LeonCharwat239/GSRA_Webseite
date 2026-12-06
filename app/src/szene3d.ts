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
import { bandBauen, seiteFuer } from "./ansicht3d.ts";
import { blickAnwenden, blickVeraendert, massstabFuer, type Blick } from "./blick-steuerung.ts";
import { aufbau } from "./fahrzeug-bewegung.ts";
import { tempoText } from "./einheiten.ts";
import { COCKPIT, HALBE_LAENGE, HINTERRAD, LENK_UEBERSETZUNG, LENKRAD, RUECKLICHTER, VORDERRAD, innenraumFuer, koerperFuer, lenkradFuer, radFuer, type AutoTyp } from "./automodelle.ts";
import { gelaendeBauen } from "./gelaende.ts";
import { geraetLesen, PROFILE, type GeraetInfo, type GrafikProfil } from "./grafik.ts";
import type { Streckenprofil } from "./profil.ts";
import type { Flaeche } from "./runden.ts";
import type { Karte } from "./strecke.ts";
import type { AutoLack } from "./lackierung.ts";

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

/** Strecke aus dem Profil einer Telemetrie-Datei: echte Höhen, Breite je Stelle und Randstein-Seiten */
export function streckeAusProfil(p: Streckenprofil): Strecke3d {
  const m = p.x.length - 1;
  const z = fein(p.z, m);
  const halbRoh = p.halbe?.length === m + 1 ? p.halbe : new Float32Array(m + 1).fill(Math.max(7, Math.min(18, p.breite)) / 2);
  const grenzen = (w: ArrayLike<number>) => fein(w, m).map((v) => Math.max(3, Math.min(16, v)));
  const halb = grenzen(halbRoh);
  // je Seite, wenn aus eigenen Fahrlinien bekannt (profil.ts: seitenBreiten) – sonst beide Seiten gleich
  const seiten = p.seiten && p.seiten.r.length === m + 1 && p.seiten.l.length === m + 1 ? p.seiten : null;
  const basis = fertigstellen(fein(p.x, m), fein(p.y, m), z, seiten ? grenzen(seiten.r) : halb, seiten ? grenzen(seiten.l) : halb, true);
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
  const sechs = new Float64Array(m * FEIN + 1).fill(6);
  const basis = fertigstellen(x, fein(k.y, m), new Float64Array(m * FEIN + 1), sechs, sechs, false);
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
// Die gefahrene Linie wird aus der Runde nachgerechnet (gefahrene-linie.ts). Nur wenn das nicht geht (keine Richtung in
// den Daten), fährt das Auto auf der Mitte – Referenz leicht links, du leicht rechts, damit sie nicht ineinander stehen.
// Eine geschätzte Ideallinie gibt es bewusst nicht mehr (Fund 07.12.: „keine Pseudo-Ideallinie“).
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
// ---------------------------------------------------------------- Geometrie
/** Material je Fläche (vierter Farbwert): 0 matt, 1 Lack, 2 Asphalt, 3 Gras, 4 Glas, 5 Leuchte, 6 Schatten, 7 Randstein, 8 Linie */
const M = { matt: 0, lack: 1, asphalt: 2, gras: 3, glas: 4, licht: 5, schatten: 6, randstein: 7, linie: 8, metall: 9 } as const;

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
  /** Viereck mit eigenem Farbwert je Ecke (Asphalt: Lage auf der Fahrbahn statt Farbe) */
  viereckF(a: number[], fa: number[], b: number[], fb: number[], c: number[], fc: number[], d: number[], fd: number[], m = 0) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (const [p, f] of [[a, fa], [b, fb], [c, fc], [a, fa], [c, fc], [d, fd]] as const) this.w.push(p[0], p[1], p[2], nx, ny, nz, f[0], f[1], f[2], m);
  }
  /** Dreieck mit Normale je Ecke (weich, z. B. Gelände) */
  dreieckN(a: number[], na: number[], b: number[], nb: number[], c: number[], nc: number[], f: number[], m = 0) {
    for (const [p, q] of [[a, na], [b, nb], [c, nc]] as const) this.w.push(p[0], p[1], p[2], q[0], q[1], q[2], f[0], f[1], f[2], m);
  }
  daten() {
    return new Float32Array(this.w);
  }
}

const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
const LINIE = [0.9, 0.9, 0.9];
// Farben als Albedo (Anteil des zurückgestrahlten Lichts, sRGB): echtes Gras ist dunkler, als es in der Sonne wirkt
const GRAS = [0.25, 0.33, 0.15], GRAS2 = [0.235, 0.315, 0.14], LAND = [0.22, 0.3, 0.135];
const ROT = [0.82, 0.1, 0.1], WEISS = [0.94, 0.94, 0.94], SAND = [0.72, 0.6, 0.42];
/** Gelände weiter draußen: dieselbe Farbe wie das Land neben der Strecke (keine sichtbare Naht) */
const BODEN = LAND;
const RAND_GRAS = 7, RAND_LAND = 45;
/** Höhe neben der Strecke (relativ zur Mitte): Gras fällt leicht ab (das Land dahinter läuft aufs Gelände aus) */
const gelaende = (q: number, halb: number) => {
  const a = Math.abs(q) - halb;
  if (a <= 0) return 0;
  if (a <= RAND_GRAS) return (-0.25 * a) / RAND_GRAS;
  return -0.25 - (4.75 * Math.min(1, (a - RAND_GRAS) / (RAND_LAND - RAND_GRAS)));
};

/** Nur, was aus den Daten kommt (Wunsch 04.12.: „nichts, was falsch dort steht“): Asphalt in echter Breite und Höhe,
 *  Randsteine und Stellen neben der Strecke dort, wo Autos sie berührt haben, die Ziellinie bei 0 %. Drumherum neutrales
 *  Gelände – keine erfundenen Mauern, Bäume oder Tribünen. Das Gelände folgt den Höhen der Strecke (gelaende.ts, Wunsch
 *  07.12.) – der Grasstreifen läuft genau darauf aus, ohne Kante. zellen = Feinheit des Geländes. */
function streckenGeometrie(s: Strecke3d, zellen = 96): { boden: Float32Array; auflage: Float32Array } {
  const boden = new Gitter(), auflage = new Gitter();
  const gel = gelaendeBauen(s.x, s.y, s.z, s.n, zellen);
  const P = (i: number, q: number, dz: number) => [s.x[i] + Math.cos(s.h[i]) * q, s.y[i] - Math.sin(s.h[i]) * q, s.z[i] + dz];
  // Streifen längs der Strecke; Abstände zur Mitte je Punkt (die Breite ändert sich entlang der Strecke):
  // q(j, halb) = seitlicher Abstand am Punkt j, dz(j, halb) = Höhe darüber
  // seite: welche Hälfte (rechts +1, links −1) – die Breite kann je Seite anders sein
  const streifen = (g: Gitter, i: number, seite: number, q0: (h: number) => number, q1: (h: number) => number, dz0: (h: number) => number, dz1: (h: number) => number, f: number[], m = 0) => {
    const halb = seite > 0 ? s.halbR : s.halbL;
    const j = wrap(i + 1, s.n), ha = halb[i], hb = halb[j];
    g.viereck(P(i, q0(ha), dz0(ha)), P(i, q1(ha), dz1(ha)), P(i + 1, q1(hb), dz1(hb)), P(i + 1, q0(hb), dz0(hb)), f, m);
  };
  const k = (v: number) => () => v;
  for (let i = 0; i < s.n; i++) {
    const takt = Math.floor(s.s[i] / 12) % 2 === 0;
    // Asphalt; Körnung, Ränder und Flicken macht der Shader – die Farbe trägt dafür quer/längs (siehe FS)
    {
      const j = wrap(i + 1, s.n), ra = s.halbR[i], rb = s.halbR[j], la = s.halbL[i], lb = s.halbL[j];
      const sa = s.s[i] / 1000, sb = (i + 1 < s.n ? s.s[i + 1] : s.s[i] + s.laenge / s.n) / 1000;
      boden.viereckF(P(i, -la, 0), [0, sa, 0], P(i, ra, 0), [1, sa, 0], P(i + 1, rb, 0), [1, sb, 0], P(i + 1, -lb, 0), [0, sb, 0], M.asphalt);
    }
    for (const seite of [1, -1]) {
      streifen(boden, i, seite, (h) => seite * h, (h) => seite * (h + RAND_GRAS), k(0), (h) => gelaende(h + RAND_GRAS, h), takt ? GRAS : GRAS2, M.gras);
      // Land bis RAND_LAND: endet genau auf dem Gelände (gleiche Höhe wie dessen Dreiecke dort)
      {
        const halb = seite > 0 ? s.halbR : s.halbL, j = wrap(i + 1, s.n);
        const a0 = P(i, seite * (halb[i] + RAND_GRAS), gelaende(halb[i] + RAND_GRAS, halb[i])), b0 = P(i + 1, seite * (halb[j] + RAND_GRAS), gelaende(halb[j] + RAND_GRAS, halb[j]));
        const a1 = P(i, seite * (halb[i] + RAND_LAND), 0), b1 = P(i + 1, seite * (halb[j] + RAND_LAND), 0);
        a1[2] = gel.hoehe(a1[0], a1[1]);
        b1[2] = gel.hoehe(b1[0], b1[1]);
        boden.viereck(a0, a1, b1, b0, LAND, M.gras);
      }
      streifen(auflage, i, seite, (h) => seite * (h - 0.36), (h) => seite * (h - 0.2), k(0.012), k(0.012), LINIE);
    }
  }
  // Randsteine: rot-weiß im 2-m-Takt, leicht erhöht mit Kante, vom Asphalt bis etwas ins Gras
  for (const r of s.randsteine) {
    for (let i = r.von; i < r.bis; i++) {
      const j = wrap(i, s.n);
      const f = Math.floor(s.s[j] / 2) % 2 === 0 ? ROT : WEISS;
      streifen(auflage, j, r.seite, (h) => r.seite * (h - 1.0), (h) => r.seite * (h - 0.85), k(0.015), k(0.06), mix(f, [0, 0, 0], 0.15), M.randstein);
      streifen(auflage, j, r.seite, (h) => r.seite * (h - 0.85), (h) => r.seite * (h + 0.7), k(0.06), (h) => gelaende(h + 0.7, h) + 0.05, f, M.randstein);
    }
  }
  // Stellen neben der Strecke (dort waren Autos neben dem Asphalt): Kies/Sand
  for (const r of s.neben) {
    for (let i = r.von; i < r.bis; i++) {
      const j = wrap(i, s.n);
      streifen(auflage, j, r.seite, (h) => r.seite * (h + 0.4), (h) => r.seite * (h + 5), k(0.015), (h) => gelaende(h + 5, h) + 0.015, SAND, M.gras);
    }
  }
  // Start/Ziel: Schachbrett quer über die Strecke (bei 0 % der Runde)
  const halbL0 = s.halbL[0], quer0 = s.halbR[0] + halbL0;
  const felder = Math.max(6, Math.round(quer0 / 1.2)), b = quer0 / felder;
  const vx = Math.sin(s.h[0]), vy = Math.cos(s.h[0]), rx = Math.cos(s.h[0]), ry = -Math.sin(s.h[0]);
  const Q = (a: number, q: number) => [s.x[0] + vx * a + rx * q, s.y[0] + vy * a + ry * q, s.z[0] + 0.045];
  for (let k = 0; k < felder; k++) {
    for (let r = 0; r < 2; r++) {
      const q0 = -halbL0 + k * b, a0 = (r - 1) * b;
      auflage.viereck(Q(a0, q0), Q(a0, q0 + b), Q(a0 + b, q0 + b), Q(a0 + b, q0), (k + r) % 2 ? WEISS : [0.08, 0.08, 0.09]);
    }
  }
  // Gelände: Gitter mit weichen Normalen, dahinter flach bis zum Horizont
  const { nx, ny, z: gz, schritt } = gel, ecke = (i: number, j: number) => [gel.x0 + i * schritt, gel.y0 + j * schritt, gz[j * (nx + 1) + i]];
  const zAt = (i: number, j: number) => gz[Math.max(0, Math.min(ny, j)) * (nx + 1) + Math.max(0, Math.min(nx, i))];
  const normale = (i: number, j: number) => {
    const dx = (zAt(i + 1, j) - zAt(i - 1, j)) / (2 * schritt), dy = (zAt(i, j + 1) - zAt(i, j - 1)) / (2 * schritt), l = Math.hypot(dx, dy, 1);
    return [-dx / l, -dy / l, 1 / l];
  };
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = ecke(i, j), b = ecke(i + 1, j), c = ecke(i + 1, j + 1), e = ecke(i, j + 1);
      const na = normale(i, j), nb = normale(i + 1, j), nc = normale(i + 1, j + 1), ne = normale(i, j + 1);
      boden.dreieckN(a, na, b, nb, c, nc, BODEN, M.gras);
      boden.dreieckN(a, na, c, nc, e, ne, BODEN, M.gras);
    }
  }
  let zFern = 0;
  for (let i = 0; i <= nx; i++) zFern += zAt(i, 0) + zAt(i, ny) + zAt(0, i) + zAt(nx, i);
  zFern /= 4 * (nx + 1);
  const weit = 9000, oben = [0, 0, 1];
  const ax = gel.x0, bx = gel.x0 + nx * schritt, ay = gel.y0, by = gel.y0 + ny * schritt;
  for (let i = 0; i < nx; i++) {
    const xa = ax + i * schritt, xb = xa + schritt;
    boden.dreieckN([xa, ay, zAt(i, 0)], oben, [xa, ay - weit, zFern], oben, [xb, ay, zAt(i + 1, 0)], oben, BODEN, M.gras);
    boden.dreieckN([xb, ay, zAt(i + 1, 0)], oben, [xa, ay - weit, zFern], oben, [xb, ay - weit, zFern], oben, BODEN, M.gras);
    boden.dreieckN([xa, by, zAt(i, ny)], oben, [xb, by, zAt(i + 1, ny)], oben, [xa, by + weit, zFern], oben, BODEN, M.gras);
    boden.dreieckN([xb, by, zAt(i + 1, ny)], oben, [xb, by + weit, zFern], oben, [xa, by + weit, zFern], oben, BODEN, M.gras);
  }
  for (let j = 0; j < ny; j++) {
    const ya = ay + j * schritt, yb = ya + schritt;
    boden.dreieckN([ax, ya, zAt(0, j)], oben, [ax - weit, ya, zFern], oben, [ax, yb, zAt(0, j + 1)], oben, BODEN, M.gras);
    boden.dreieckN([ax, yb, zAt(0, j + 1)], oben, [ax - weit, ya, zFern], oben, [ax - weit, yb, zFern], oben, BODEN, M.gras);
    boden.dreieckN([bx, ya, zAt(nx, j)], oben, [bx, yb, zAt(nx, j + 1)], oben, [bx + weit, ya, zFern], oben, BODEN, M.gras);
    boden.dreieckN([bx, yb, zAt(nx, j + 1)], oben, [bx + weit, yb, zFern], oben, [bx + weit, ya, zFern], oben, BODEN, M.gras);
  }
  // Ecken weit draußen
  for (const [cx, cy, sx, sy] of [[ax, ay, -1, -1], [bx, ay, 1, -1], [bx, by, 1, 1], [ax, by, -1, 1]] as const) {
    boden.viereck([cx, cy, zFern], [cx + sx * weit, cy, zFern], [cx + sx * weit, cy + sy * weit, zFern], [cx, cy + sy * weit, zFern], BODEN, M.gras);
  }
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
/** Rad-Einschlag aus dem Lenkrad-Winkel (Bogenmaß, + = links) über die übliche Lenkübersetzung, höchstens ±0,55 */
const radEinschlag = (a: Auto3d) => Math.max(-0.55, Math.min(0.55, (Number.isFinite(a.lenkung) ? a.lenkung! : 0) / LENK_UEBERSETZUNG[a.typ]));
/** Bremslicht 0…1 aus dem Bremspedal an der Stelle des Autos (an ab ~3 %, voll ab ~15 % – wie ein echtes Bremslicht) */
function bremsLicht(a: Auto3d): number {
  const b = a.pedale?.b;
  if (!b || !b.length || !Number.isFinite(a.stelle)) return 0;
  const w = b[Math.max(0, Math.min(b.length - 1, Math.round(a.stelle)))];
  return Number.isFinite(w) ? Math.max(0, Math.min(1, (w - 0.03) / 0.12)) : 0;
}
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
  /** Fahrlinie (echt aus der Telemetrie-Datei oder aus der Runde nachgerechnet, siehe gefahrene-linie.ts) */
  pfad: Pfad | null; pedale: Pedale | null;
  /** seitlich versetzen (nur ohne Pfad) */
  versatz?: number;
  /** im Cockpit: Lenkwinkel (Bogenmaß, + = links wie bei iRacing), Tempo km/h, Gang */
  lenkung?: number; tempo?: number; gang?: number;
  /** Schwimmwinkel (Bogenmaß, + = Nase rechts der Fahrtrichtung) aus Gierwinkel und echter Linie – fahrzeug-bewegung.ts */
  schwimm?: number;
  /** Lackierung (Wunsch 07.12., lackierung.ts): Stil, drei Farben, Startnummer – fehlt = einfarbig in „farbe“ */
  lack?: AutoLack;
};
/** Wo die Startnummer sitzt (Meter am Auto): Seite [y0, y1, z0, z1] bei |x| von–bis, oben [halbe Breite, y0, y1, z ab] */
const NUMMER_FELD: Record<AutoTyp, { seite: [number, number, number, number]; seiteX: [number, number]; dach: [number, number, number, number] }> = {
  gt: { seite: [-0.45, 0.45, 0.3, 0.72], seiteX: [0.7, 1.2], dach: [0.3, -0.55, 0.0, 1.15] },
  formel: { seite: [-1.15, -0.45, 0.62, 0.95], seiteX: [0.06, 0.2], dach: [0.13, 1.5, 2.25, 0.33] },
  prototyp: { seite: [-2.35, -1.35, 0.76, 1.1], seiteX: [0.0, 0.1], dach: [0.32, 1.25, 1.95, 0.55] },
};
/** Bild der Startnummer (256×128): helles Feld mit dunkler Zahl – Schrift über die Leinwand, Text nie als HTML */
function nummerBildMalen(nummer: string): HTMLCanvasElement | null {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const g = c.getContext("2d");
  if (!g) return null;
  g.clearRect(0, 0, 256, 128);
  g.fillStyle = "rgba(246,246,242,1)";
  g.beginPath();
  g.roundRect(40, 6, 176, 116, 22);
  g.fill();
  g.fillStyle = "#111";
  g.textAlign = "center";
  g.textBaseline = "middle";
  const groesse = nummer.length >= 3 ? 78 : 98;
  g.font = `800 ${groesse}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`;
  g.fillText(nummer.slice(0, 3), 128, 70, 164);
  return c;
}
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
  /** Zoom (Wunsch 04.12., nicht im Cockpit): 1 = Standard, größer = näher dran */
  zoom?: number;
  /** frei gedreht/verschoben (Wunsch 06.12., nicht im Cockpit) */
  blick?: Blick;
};
/** Klickbare Stellen im letzten Bild (CSS-Pixel): Kurvennummern und die Minikarte */
type Treffer = { marken: Array<{ x: number; y: number; w: number; h: number; i: number }>; karte: { x: number; y: number; groesse: number } | null };

const VS = `#version 300 es
in vec3 aPos; in vec3 aNor; in vec4 aCol;
uniform mat4 uVP; uniform mat4 uM; uniform vec3 uFarbe;
out vec3 vNor; out vec3 vCol; out vec3 vWelt; out float vHoehe; flat out float vMat; out vec3 vObj; out vec3 vObjNor;
void main() {
  vec4 w = uM * vec4(aPos, 1.0);
  vWelt = w.xyz;
  vObj = aPos;
  vObjNor = aNor;
  vHoehe = aPos.z;
  vNor = mat3(uM) * aNor;
  float lack = aCol.a > 0.5 && aCol.a < 1.5 ? 1.0 : 0.0;
  vCol = mix(aCol.rgb, aCol.rgb * uFarbe, lack);
  vMat = aCol.a;
  gl_Position = uVP * w;
}`;
// Licht wie bei einer Kamera (Wunsch 07.12.: „viel realistischer“): gerechnet wird linear in physikalischen Helligkeiten
// (Sonne viel heller als der Himmel), am Ende filmisch abgebildet (ACES) – helle Glanzpunkte laufen weich aus statt
// abzuschneiden, Schatten bleiben satt. Himmel und Dunst nutzen dieselbe Farbe, so geht die Ferne nahtlos in den Himmel über.
const LICHT_GLSL = `
const float BELICHTUNG = 0.86;
vec3 linear(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
vec3 abbilden(vec3 x) { return pow(aces(x * BELICHTUNG), vec3(1.0 / 2.2)); }
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float rauschen(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// Himmel in Richtung d (linear): tiefes Blau oben, heller Dunst am Horizont, warmer Schein um die Sonne
vec3 himmelFarbe(vec3 d, vec3 sonne) {
  float h = clamp(d.z, 0.0, 1.0);
  vec3 c = mix(vec3(0.64, 0.72, 0.83), vec3(0.1, 0.25, 0.64), pow(h, 0.42));
  float s = max(dot(d, sonne), 0.0);
  c += vec3(1.0, 0.78, 0.5) * (pow(s, 5.0) * 0.26 + pow(s, 64.0) * 0.45) * (1.0 - 0.6 * h);
  return c;
}
// Dunst in Blickrichtung: die Farbe des Horizonts dort (zur Sonne hin wärmer)
vec3 dunstFarbe(vec3 d, vec3 sonne) { return himmelFarbe(normalize(vec3(d.xy, 0.03)), sonne) * 0.97; }
`;
// Bildpunkt-Rechner: Sonne mit echtem Schatten (Schattenkarte je Auto, weich gefiltert), Himmelslicht von oben,
// Rückstrahlung vom Boden; Lack mit Klarlack (Fresnel, gespiegelter Himmel, scharfer Sonnenglanz, feine Flocken),
// Karbon mit Gewebe, Reifen-Gummi, Metall, verwischte Felgen bei schneller Drehung; Asphalt mit Körnung und Flicken.
// Alles in einem Durchgang – keine Nachbearbeitung, damit es auch auf dem Handy flüssig bleibt.
const FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vNor; in vec3 vCol; in vec3 vWelt; in float vHoehe; flat in float vMat; in vec3 vObj; in vec3 vObjNor;
uniform vec3 uLicht; uniform vec3 uAuge; uniform float uDichte; uniform float uAlpha; uniform float uHell; uniform float uAo; uniform float uBremse;
// Lackierung (Wunsch 07.12.): Stil −1 = einfarbig, sonst eigener Stil je iRacing-Muster in deren Farben; Startnummer als
// Bild auf einer Seitenfläche (Türen bzw. Finne/Motorabdeckung: y0, y1, z0, z1 und |x| von–bis) und oben (halbe Breite, y0, y1, z ab)
uniform vec3 uFarbe2; uniform vec3 uFarbe3; uniform float uStil; uniform int uTyp;
uniform sampler2D uNummer; uniform float uMitNummer; uniform vec4 uSeite; uniform vec2 uSeiteX; uniform vec4 uDach;
// Sonnenschatten: bis zu vier Felder (je Auto eins) in einer Tiefenkarte
uniform sampler2DShadow uSchattenKarte; uniform mat4 uLichtVP[4]; uniform int uSchattenZahl; uniform float uSchattenTexel; uniform float uSchattenVersatz; uniform int uProben;
uniform float uDetail; uniform float uRadR;
out vec4 farbe;
${LICHT_GLSL}
const vec3 SONNE_LICHT = vec3(1.0, 0.93, 0.83) * 2.75;
// gespiegelte Umgebung: Himmel oben, dunkler Boden unten, weiche Horizontlinie – die typische Linie im Lack
vec3 umgebung(vec3 r) {
  vec3 oben = himmelFarbe(normalize(vec3(r.xy, max(r.z, 0.0) + 0.001)), uLicht);
  return mix(vec3(0.045, 0.06, 0.035), oben, smoothstep(-0.05, 0.04, r.z));
}
// weiche Kante (ohne Treppen, auch weit weg): 0 vor d = 0, 1 dahinter
float kante(float d) { float w = max(fwidth(d), 1e-4) * 0.8; return smoothstep(-w, w, d); }
float band(float d, float a, float b) { return kante(d - a) * (1.0 - kante(d - b)); }
// Lamellen (Kiemen) mit n je Meter; weit weg gemittelt statt flimmernd
float lamellen(float y, float n) {
  float f = fract(y * n), w = fwidth(y * n);
  float l = smoothstep(0.45 - w, 0.45 + w, f) * (1.0 - smoothstep(0.95 - w, 0.95 + w, f));
  return mix(l, 0.5, clamp(w * 2.0 - 0.5, 0.0, 1.0));
}
// eigener Stil je Musternummer (x rechts, y vorn, z oben – Meter am Auto)
vec3 muster(vec3 p, vec3 c1) {
  int s = int(uStil + 0.5);
  vec3 c2 = uFarbe2, c3 = uFarbe3, c = c1;
  float ax = abs(p.x);
  if (s == 0) {
    c = mix(c, c2, band(p.z, -1.0, 0.24));
    c = mix(c, c3, band(p.z, 0.24, 0.27));
  } else if (s == 1) {
    c = mix(c, c2, band(ax, 0.07, 0.21));
    c = mix(c, c3, band(ax, 0.21, 0.245));
  } else if (s == 2) {
    float d = p.y * 0.5 + p.z * 0.9 - 0.62;
    c = mix(c2, c1, kante(d));
    c = mix(c, c3, band(d, -0.04, 0.04));
  } else if (s == 3) {
    float d = p.z - 0.48 - 0.05 * sin(p.y * 1.3);
    c = mix(c2, c1, kante(d));
    c = mix(c, c3, band(d, 0.0, 0.035));
  } else if (s == 4) {
    float d = p.y - 0.25 + 0.9 * ax;
    c = mix(c, c2, band(d, 0.0, 0.45));
    c = mix(c, c3, band(d, -0.06, 0.0) + band(d, 0.45, 0.51));
  } else if (s == 5) {
    float seite = kante(ax - 0.35);
    c = mix(c, c2, band(p.z, 0.36, 0.56) * seite);
    c = mix(c, c3, (band(p.z, 0.56, 0.59) + band(p.z, 0.33, 0.36)) * seite);
  } else if (s == 6) {
    float d = abs(p.y) - 1.55;
    c = mix(c, c2, kante(d));
    c = mix(c, c3, band(d, -0.06, 0.0));
  } else {
    c = mix(c1, c2, smoothstep(-1.8, 1.2, -p.y));
    c = mix(c, c3, band(p.z, 0.66, 0.69) * kante(ax - 0.4));
  }
  return c;
}
// Startnummer: Bild (2:1) mittig im Feld, Seitenverhältnis bleibt; auf der linken Seite gespiegelt gelesen
vec4 nummerBild(vec2 q, vec2 mitte, vec2 groesse) {
  float s = min(groesse.x * 0.5, groesse.y);
  vec2 uv = (q - mitte) / vec2(2.0 * s, s) + 0.5;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec4(0.0);
  return texture(uNummer, vec2(uv.x, 1.0 - uv.y));
}
vec3 nummerAuf(vec3 p, vec3 nObj, vec3 c) {
  float ax = abs(p.x);
  vec4 t = vec4(0.0);
  if (abs(nObj.x) > 0.55 && ax >= uSeiteX.x && ax <= uSeiteX.y && p.z >= uSeite.z && p.z <= uSeite.w && p.y >= uSeite.x && p.y <= uSeite.y) {
    float y = p.x > 0.0 ? p.y : uSeite.x + uSeite.y - p.y;
    t = nummerBild(vec2(y, p.z), vec2((uSeite.x + uSeite.y) * 0.5, (uSeite.z + uSeite.w) * 0.5), vec2(uSeite.y - uSeite.x, uSeite.w - uSeite.z));
  } else if (nObj.z > 0.55 && p.z >= uDach.w && ax <= uDach.x && p.y >= uDach.y && p.y <= uDach.z) {
    t = nummerBild(vec2(p.x, p.y), vec2(0.0, (uDach.y + uDach.z) * 0.5), vec2(2.0 * uDach.x, uDach.z - uDach.y));
  }
  return mix(c, t.rgb, t.a);
}
// Einzelheiten der Karosserie (Wunsch 07.12.: „bessere Autos“): Lufteinlässe, Kühlergrill, Kiemen, Diffusor und Türfugen
// als dunkle, matte Flächen bzw. feine Linien – je Fahrzeugart an der Stelle, wo sie bei echten Wagen sitzen.
// Rückgabe: x = dunkle Öffnung (0…1), y = Fuge
vec2 einzelheiten(vec3 p, vec3 nn) {
  float ax = abs(p.x), d = 0.0, f = 0.0;
  if (uTyp == 0) {
    if (nn.y > 0.45) {
      d = max(d, band(ax, -1.0, 0.5) * band(p.z, 0.17, 0.36) * kante(p.y - 2.0));
      d = max(d, band(ax, 0.58, 0.84) * band(p.z, 0.15, 0.27) * kante(p.y - 1.9));
    }
    if (nn.z > 0.6) {
      d = max(d, band(ax, 0.5, 0.84) * band(p.y, 1.3, 1.85) * lamellen(p.y, 14.0));
      d = max(d, band(ax, -1.0, 0.33) * band(p.y, 1.78, 2.02) * 0.92);
    }
    if (abs(nn.x) > 0.6) {
      d = max(d, band(p.y, -1.3, -0.86) * band(p.z, 0.45, 0.7));
      f = max(f, (band(p.y, 0.93, 0.945) + band(p.y, -0.62, -0.605)) * band(p.z, 0.22, 0.92));
      f = max(f, band(p.z, 0.205, 0.22) * band(p.y, -0.62, 0.945));
    }
    if (nn.y < -0.45) {
      d = max(d, band(p.z, -1.0, 0.36));
      d = max(d, band(ax, -1.0, 0.42) * band(p.z, 0.47, 0.58) * (0.45 + 0.35 * lamellen(p.z, 40.0)));
    }
  } else if (uTyp == 1) {
    if (nn.y > 0.5) {
      d = max(d, kante(ax - 0.36) * band(p.z, 0.14, 0.47) * band(p.y, -0.5, 0.6));
      d = max(d, band(ax, -1.0, 0.12) * band(p.z, 0.8, 0.98) * band(p.y, -0.6, 0.0));
    }
  } else if (uTyp == 2) {
    if (nn.y > 0.45) d = max(d, band(ax, -1.0, 0.52) * band(p.z, 0.12, 0.3) * kante(p.y - 2.1));
    if (abs(nn.x) > 0.55) d = max(d, band(p.y, 0.2, 0.82) * band(p.z, 0.18, 0.5));
    if (nn.z > 0.6) d = max(d, band(ax, 0.6, 0.9) * (band(p.y, 1.4, 2.0) + band(p.y, -2.1, -1.25)) * lamellen(p.y, 12.0));
    if (nn.y < -0.45) d = max(d, band(p.z, -1.0, 0.38));
  }
  return vec2(clamp(d, 0.0, 1.0), clamp(f, 0.0, 1.0));
}
// Sonnenschatten: 1 = volle Sonne, 0 = im Schatten. Punkt leicht entlang der Normale versetzt (keine Streifen auf der
// eigenen Fläche), je Feld 1, 4 oder 9 gefilterte Proben (weicher Rand)
float sonnenSicht(vec3 w, vec3 n) {
  if (uSchattenZahl == 0) return 1.0;
  float sicht = 1.0;
  vec3 p = w + n * uSchattenVersatz;
  for (int k = 0; k < 4; k++) {
    if (k >= uSchattenZahl) break;
    vec3 d = (uLichtVP[k] * vec4(p, 1.0)).xyz * 0.5 + 0.5;
    if (d.x < 0.02 || d.x > 0.98 || d.y < 0.02 || d.y > 0.98) continue;
    vec2 uv = (d.xy + vec2(float(k % 2), float(k / 2))) * 0.5;
    float ref = min(d.z, 1.0) - 0.0008;
    float s;
    if (uProben >= 9) {
      s = 0.0;
      for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) s += texture(uSchattenKarte, vec3(uv + vec2(float(i), float(j)) * uSchattenTexel * 1.3, ref));
      s /= 9.0;
    } else if (uProben >= 4) {
      s = texture(uSchattenKarte, vec3(uv + vec2(-0.7, -0.7) * uSchattenTexel, ref)) + texture(uSchattenKarte, vec3(uv + vec2(0.7, -0.7) * uSchattenTexel, ref))
        + texture(uSchattenKarte, vec3(uv + vec2(-0.7, 0.7) * uSchattenTexel, ref)) + texture(uSchattenKarte, vec3(uv + vec2(0.7, 0.7) * uSchattenTexel, ref));
      s *= 0.25;
    } else s = texture(uSchattenKarte, vec3(uv, ref));
    sicht = min(sicht, s);
  }
  return sicht;
}
void main() {
  int m = int(vMat + 0.5);
  if (m == 6) { farbe = vec4(0.0, 0.0, 0.0, uAlpha * vCol.r); return; }
  vec3 n = normalize(vNor);
  vec3 v = normalize(uAuge - vWelt);
  // zur sichtbaren Seite drehen – nach der echten Fläche (aus den Bildschirm-Ableitungen), nicht nach der gemittelten
  // Normale: sonst flackert der Rand runder Flächen, wo die gemittelte Normale schon leicht vom Auge weg zeigt
  vec3 fl = cross(dFdx(vWelt), dFdy(vWelt));
  if (dot(fl, v) < 0.0) fl = -fl;
  if (dot(n, fl) < 0.0) n = -n;
  vec3 c = vCol;
  float glanz = 1.0;
  float abstand = length(vWelt - uAuge);
  if (m == 1) {
    if (uStil > -0.5) c = muster(vObj, vCol);
    if (uMitNummer > 0.5) c = nummerAuf(vObj, normalize(vObjNor), c);
    if (uTyp >= 0) {
      vec2 e = einzelheiten(vObj, normalize(vObjNor));
      c = mix(c, vec3(0.03, 0.03, 0.035), e.x);
      c *= 1.0 - 0.6 * e.y;
      glanz = 1.0 - 0.85 * e.x;
    }
  } else if (m == 2) {
    // Asphalt (Wunsch 06.12.: „aufs nächste Level“): die Farbe trägt hier die Lage auf der Fahrbahn – r = quer (0 links,
    // 1 rechts), g = Meter längs / 1000. Feine Körnung nah, längs gezogene Struktur (Walzrichtung), Flecken weit,
    // staubigere Ränder, wo kaum jemand fährt, und hier und da ein quer liegender Flicken im Belag.
    float q = clamp(vCol.r, 0.0, 1.0), sl = vCol.g * 1000.0;
    c = vec3(0.27, 0.28, 0.305);
    float nah = 1.0 - clamp(abstand / 90.0, 0.0, 1.0);
    float fein = mix(rauschen(vWelt.xy * 9.0), 0.5, clamp(abstand / 60.0, 0.0, 1.0));
    float grob = rauschen(vWelt.xy * 0.35) * 0.6 + rauschen(vWelt.xy * 0.045) * 0.4;
    float laengs = rauschen(vec2(sl * 0.6, q * 70.0)) * 0.6 + rauschen(vec2(sl * 0.12, q * 18.0)) * 0.4;
    // (die Farbe wird danach linear gerechnet – Schwankungen hier wirken etwa doppelt so stark, darum klein)
    c *= 0.93 + 0.08 * fein + 0.08 * (grob - 0.5) + 0.035 * (laengs - 0.5) * nah;
    if (uDetail > 0.5) c *= 1.0 + (rauschen(vWelt.xy * 38.0) - 0.5) * 0.07 * clamp(1.0 - abstand / 18.0, 0.0, 1.0);
    float rand = min(q, 1.0 - q);
    c = mix(c, c * 1.08 + vec3(0.012, 0.01, 0.003), smoothstep(0.1, 0.0, rand) * 0.85);
    float feld = floor(sl / 64.0);
    if (hash(vec2(feld, 7.0)) > 0.6) {
      float s0 = fract(sl / 64.0), breit = 0.18 + 0.3 * hash(vec2(feld, 3.0)), von = hash(vec2(feld, 11.0)) * (1.0 - breit);
      float lang = 0.06 + 0.16 * hash(vec2(feld, 5.0));
      float drin = smoothstep(von, von + 0.004, q) * (1.0 - smoothstep(von + breit, von + breit + 0.004, q))
        * smoothstep(0.3, 0.302, s0) * (1.0 - smoothstep(0.3 + lang, 0.302 + lang, s0));
      c *= 1.0 - (0.035 + 0.03 * hash(vec2(feld, 9.0))) * drin;
    }
  } else if (m == 3) {
    float k = rauschen(vWelt.xy * 0.7) * 0.5 + rauschen(vWelt.xy * 0.08) * 0.5;
    c *= 0.9 + 0.17 * k;
    if (uDetail > 0.5) {
      // trockenere, hellere Stellen und feine Halme in der Nähe
      float trocken = smoothstep(0.6, 0.85, rauschen(vWelt.xy * 0.021 + 3.1));
      c = mix(c, c * vec3(1.14, 1.07, 0.86), trocken * 0.55);
      c *= 1.0 + (rauschen(vWelt.xy * 13.0) - 0.5) * 0.14 * clamp(1.0 - abstand / 30.0, 0.0, 1.0);
    }
  } else if (m == 10) {
    // Felge in schneller Drehung: Speichen verwischt zu einem Schleier mit feinen Kreisspuren, Nabe und Horn hell
    float t = length(vObj.yz - vec2(0.0, uRadR)) / max(0.01, uRadR * 0.61);
    c = mix(vec3(0.07, 0.07, 0.08), vec3(0.6, 0.62, 0.66), 0.42) * (0.82 + 0.36 * rauschen(vec2(t * 38.0, 0.5)));
    c = mix(c, vec3(0.62, 0.64, 0.68), smoothstep(0.3, 0.22, t) + smoothstep(0.9, 0.98, t) * 0.6);
  } else if (m == 11 && uDetail > 0.5) {
    // Karbon: Köpergewebe aus feinen Feldern, nur nah sichtbar
    vec3 nn = abs(normalize(vObjNor));
    vec2 q = (nn.z > 0.6 ? vObj.xy : nn.x > 0.6 ? vObj.yz : vObj.xz) * 150.0;
    float a = mod(floor(q.x) + floor(q.y * 0.5 + floor(q.x) * 0.5), 2.0);
    c *= mix(1.0, 0.78 + 0.44 * a, clamp(1.0 - abstand / 7.0, 0.0, 1.0));
  }
  vec3 cs = c;
  c = linear(c);
  float sicht = m == 5 ? 1.0 : sonnenSicht(vWelt, n);
  float diff = max(dot(n, uLicht), 0.0) * sicht;
  vec3 himmelL = mix(vec3(0.08, 0.09, 0.06), vec3(0.43, 0.51, 0.66), smoothstep(-0.7, 0.6, n.z));
  float ao = mix(1.0, 0.45 + 0.55 * smoothstep(0.04, 0.55, vHoehe), uAo);
  vec3 col = c * (SONNE_LICHT * diff * mix(1.0, ao, 0.4) + himmelL * ao);
  vec3 h = normalize(uLicht + v);
  float nh = max(dot(n, h), 0.0), nv = max(dot(n, v), 0.0);
  float fres = pow(1.0 - nv, 5.0);
  if (m == 1 || m == 4 || m == 7 || m == 9 || m == 10 || m == 11 || m == 12) {
    vec3 spiegel = umgebung(reflect(-v, n));
    if (m == 1) {
      // Lack mit Klarlack: Fresnel-Spiegelung, breiter Schimmer, sehr scharfer Sonnenglanz, feine Flocken (nah)
      float F = (0.04 + 0.96 * fres) * glanz;
      col += SONNE_LICHT * sicht * (pow(nh, 28.0) * 0.06 * glanz + pow(nh, 900.0) * 26.0 * glanz) * ao + spiegel * F * ao;
      if (uDetail > 0.5) {
        float flocke = step(0.985, hash(floor(vObj.xy * 900.0) + floor(vObj.z * 900.0) * 0.37));
        col += SONNE_LICHT * sicht * flocke * pow(nh, 60.0) * 0.9 * glanz * clamp(1.0 - abstand / 12.0, 0.0, 1.0);
      }
    } else if (m == 4) {
      col += SONNE_LICHT * sicht * pow(nh, 400.0) * 22.0 + spiegel * (0.05 + 0.75 * fres);
    } else if (m == 9 || m == 10) {
      // Metall: die Spiegelung trägt die Farbe des Metalls
      col = c * (SONNE_LICHT * diff * 0.3 + himmelL * 0.25) * ao + c * spiegel * 0.75 * ao + c * SONNE_LICHT * sicht * pow(nh, m == 9 ? 90.0 : 30.0) * (m == 9 ? 2.2 : 0.8);
    } else if (m == 11) {
      col += SONNE_LICHT * sicht * pow(nh, 220.0) * 5.0 * (0.04 + 0.96 * fres) + spiegel * (0.03 + 0.45 * fres) * ao;
    } else if (m == 12) {
      col += SONNE_LICHT * sicht * pow(nh, 14.0) * 0.035 + spiegel * fres * 0.06;
    } else {
      col += SONNE_LICHT * sicht * pow(nh, 24.0) * 0.12 + spiegel * fres * 0.12;
    }
  } else if (m == 2) {
    // Asphalt: bei flachem Blick spiegelt er etwas Himmel, gegen die Sonne ein matter Schimmer
    col += umgebung(reflect(-v, n)) * fres * 0.14 + SONNE_LICHT * sicht * pow(nh, 12.0) * 0.02;
  }
  // Leuchten; rote Rücklichter leuchten beim Bremsen hell auf (Bremspedal der Runde, Wunsch 06.12.)
  if (m == 5) col = (cs.r > 0.6 && cs.g < 0.3) ? mix(c * 0.6, vec3(7.0, 0.35, 0.18), uBremse) : c * 2.4;
  // Fahrlinien: kräftig und gut lesbar, im Schatten etwas dunkler
  if (m == 8) col = c * (1.25 + 0.9 * diff);
  col *= uHell;
  float e = abstand * uDichte;
  col = mix(col, dunstFarbe(-v, uLicht), 1.0 - exp(-e * e));
  farbe = vec4(abbilden(col), uAlpha);
}`;
// Tiefe aus Sicht der Sonne (Schattenkarte): nur die Autos; Glas wirft keinen Schatten
const VS_TIEFE = `#version 300 es
in vec3 aPos; in vec3 aNor; in vec4 aCol;
uniform mat4 uVP; uniform mat4 uM;
flat out float vMat;
void main() { vMat = aCol.a; gl_Position = uVP * uM * vec4(aPos, 1.0); }`;
const FS_TIEFE = `#version 300 es
precision mediump float;
flat in float vMat;
out vec4 farbe;
void main() { int m = int(vMat + 0.5); if (m == 4 || m == 6) discard; farbe = vec4(1.0); }`;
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
// Himmel mit Schönwetterwolken (drei Lagen Rauschen, nur über dem Horizont): zur Sonne hin heller Rand, dichte Stellen
// mit etwas dunklerer Unterseite; die Sonne selbst gleißend hell (läuft im filmischen Abbilden weich aus)
const FS_HIMMEL = `#version 300 es
precision highp float;
in vec3 vRichtung;
uniform vec3 uSonne;
out vec4 farbe;
${LICHT_GLSL}
float wolken(vec2 p) { return rauschen(p) * 0.55 + rauschen(p * 2.3 + 7.1) * 0.3 + rauschen(p * 5.2 + 3.7) * 0.15; }
void main() {
  vec3 d = normalize(vRichtung);
  vec3 c = d.z >= 0.0 ? himmelFarbe(d, uSonne) : dunstFarbe(d, uSonne);
  float s = max(dot(d, uSonne), 0.0);
  if (d.z > 0.0) {
    vec2 p = d.xy / (d.z + 0.12) * 1.4;
    float w = wolken(p), w2 = wolken(p + uSonne.xy * 0.16);
    float wolke = smoothstep(0.55, 0.8, w) * smoothstep(0.0, 0.2, d.z);
    float licht = clamp(1.12 - (w2 - w) * 2.6 - smoothstep(0.72, 0.95, w) * 0.3, 0.6, 1.25);
    vec3 wf = vec3(1.0, 0.98, 0.95) * 1.02 * licht + vec3(1.0, 0.82, 0.58) * pow(s, 8.0) * 0.45;
    c = mix(c, wf, wolke * 0.85);
  }
  c += vec3(1.0, 0.93, 0.8) * (pow(s, 1400.0) * 40.0 + pow(s, 220.0) * 1.1);
  farbe = vec4(abbilden(c), 1.0);
}`;
const SONNE = norm([0.48, -0.55, 0.68]);
/** Farbe hinter allem (nur sichtbar, solange noch nichts gezeichnet ist) */
const GRUNDFARBE: V3 = [0.7, 0.75, 0.81];

type Puffer = { vao: WebGLVertexArrayObject; buf: WebGLBuffer; ecken: number };

export class Szene3d {
  readonly leinwand: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private progHimmel: WebGLProgram;
  private progTiefe: WebGLProgram;
  private ut: Record<string, WebGLUniformLocation | null> = {};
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
  /** Bilder der Startnummern (höchstens ein paar – meist nur deine) */
  private nummern = new Map<string, WebGLTexture>();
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
  /** ruckelt es trotz kleinster Schärfe dauerhaft (für „Automatisch“: eine Stufe herunter) */
  zuLangsam: (() => void) | null = null;
  private amBoden = 0;

  static erstellen(): Szene3d | null {
    try {
      const c = document.createElement("canvas");
      const gl = c.getContext("webgl2", { antialias: true, preserveDrawingBuffer: true, alpha: false, powerPreference: "high-performance" });
      return gl ? new Szene3d(c, gl) : null;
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
    for (const n of ["uVP", "uM", "uFarbe", "uLicht", "uAuge", "uDichte", "uAlpha", "uHell", "uAo", "uBremse", "uFarbe2", "uFarbe3", "uStil", "uTyp", "uNummer", "uMitNummer", "uSeite", "uSeiteX", "uDach",
      "uSchattenKarte", "uLichtVP", "uSchattenZahl", "uSchattenTexel", "uSchattenVersatz", "uProben", "uDetail", "uRadR"]) this.u[n] = gl.getUniformLocation(this.prog, n);
    this.progHimmel = programm(VS_HIMMEL, FS_HIMMEL, []);
    for (const n of ["uKehr", "uSonne"]) this.uh[n] = gl.getUniformLocation(this.progHimmel, n);
    this.progTiefe = programm(VS_TIEFE, FS_TIEFE, ["aPos", "aNor", "aCol"]);
    for (const n of ["uVP", "uM"]) this.ut[n] = gl.getUniformLocation(this.progTiefe, n);
    this.leer = gl.createVertexArray()!;
    this.schatten = this.hochladen(schattenGeometrie());
    this.schattenKarte(0);
  }

  /** Qualitätsstufe setzen (grafik.ts): Schattenkarte, Pixeldichte, Details. Gleiche Stufe: nichts zu tun. */
  grafikSetzen(p: GrafikProfil) {
    if (this.profil === p) return;
    const neuesGelaende = this.profil.details !== p.details;
    this.profil = p;
    this.schaerfe = 1;
    this.amBoden = 0;
    this.schattenKarte(p.schatten);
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
  private schattenRechnen(autos: Auto3d[], lagen: Array<{ x: number; y: number; z: number }>, werfer: (k: number) => Array<{ p: Puffer; m: M4 }> | null) {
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
      const l = lagen[i], halb = HALBE_LAENGE[a.typ] + 1.0;
      halbMax = Math.max(halbMax, halb);
      const mitte: V3 = [l.x, l.y, l.z + 0.6];
      const auge: V3 = [mitte[0] + SONNE[0] * 16, mitte[1] + SONNE[1] * 16, mitte[2] + SONNE[2] * 16];
      const vp = mal(parallel(halb, 6, 26), blick(auge, mitte, [0, 0, 1]));
      gl.viewport((k % 2) * F, Math.floor(k / 2) * F, F, F);
      gl.scissor((k % 2) * F, Math.floor(k / 2) * F, F, F);
      gl.uniformMatrix4fv(this.ut.uVP, false, vp);
      for (const t of teile) {
        gl.uniformMatrix4fv(this.ut.uM, false, t.m);
        gl.bindVertexArray(t.p.vao);
        gl.drawArrays(gl.TRIANGLES, 0, t.p.ecken);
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

  /** Weg der Räder fürs Drehen: einmal je Bild (nicht für die kleine Kurvenansicht im selben Bild) */
  private raederBewegen(autos: Auto3d[]) {
    const s = this.strecke!, jetzt = performance.now();
    if (jetzt - this.drehZeit < 6) return;
    this.drehZeit = jetzt;
    autos.forEach((a, k) => {
      const weg = (a.stelle / RASTER) * s.laenge;
      const z = this.dreh[k] ?? (this.dreh[k] = { weg, unscharf: false });
      // Drehung der Felge seit dem letzten Bild (Bogenmaß): ab ~0,3 sieht man im Video keine Speichen mehr
      const schritt = Math.abs(weg - z.weg) / HINTERRAD[a.typ].r;
      z.unscharf = z.unscharf ? schritt > 0.2 : schritt > 0.3;
      z.weg = weg;
    });
  }

  /**
   * Teile eines Autos: Körper (bzw. im Cockpit der Innenraum) und vier Räder – vorn mit dem Lenkwinkel der Runde
   * eingeschlagen (Wunsch 06.12.), alle um ihre Achse gedreht nach dem gefahrenen Weg (Wunsch 07.12.).
   * rad = Halbmesser (für die verwischte Felge), sonst 0.
   */
  private autoTeile(a: Auto3d, m: M4, k: number, innen: boolean): Array<{ p: Puffer; m: M4; rad: number }> {
    const liste = [innen
      ? { p: this.modell(`innen-${a.typ}`, () => innenraumFuer(a.typ).daten), m, rad: 0 }
      : { p: this.modell(`koerper-${a.typ}`, () => koerperFuer(a.typ).daten), m, rad: 0 }];
    // im geschlossenen Cockpit sieht man die Räder nicht
    if (innen && a.typ !== "formel") return liste;
    const s = this.strecke!, w = radEinschlag(a), unscharf = this.dreh[k]?.unscharf ?? false;
    const weg = (a.stelle / RASTER) * s.laenge;
    for (const achse of ["vorn", "hinten"] as const) {
      const r = (achse === "vorn" ? VORDERRAD : HINTERRAD)[a.typ];
      // vorwärts rollen: oben nach vorn (+y) = negative Drehung um x
      const drehen = mal(verschieben(0, 0, r.r), mal(drehX(-(weg / r.r) % (2 * Math.PI)), verschieben(0, 0, -r.r)));
      for (const seite of [-1, 1] as const) {
        const lage = achse === "vorn"
          ? mal(verschieben(seite * r.x, r.y, 0), mal(drehZ(w), verschieben(-seite * r.x, 0, 0)))
          : verschieben(0, r.y, 0);
        liste.push({ p: this.modell(`rad-${a.typ}-${achse}-${seite}-${unscharf ? "u" : "s"}`, () => radFuer(a.typ, achse, seite, unscharf).daten), m: mal(m, mal(lage, drehen)), rad: r.r });
      }
    }
    return liste;
  }

  /** Startnummer als Textur (gemerkt); null ohne Leinwand */
  private nummerTextur(nummer: string): WebGLTexture | null {
    let t = this.nummern.get(nummer);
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
    this.nummern.set(nummer, t);
    return t;
  }

  /** Lackierung eines Autos für die folgenden Flächen setzen (null = einfarbig, ohne Nummer, ohne Einzelheiten) */
  private lackSetzen(a: Auto3d | null) {
    const gl = this.gl, l = a?.lack;
    gl.uniform1i(this.u.uTyp, a ? (a.typ === "formel" ? 1 : a.typ === "prototyp" ? 2 : 0) : -1);
    gl.uniform1f(this.u.uStil, l && l.stil >= 0 ? l.stil : -1);
    if (l) {
      gl.uniform3f(this.u.uFarbe2, l.farben[1][0], l.farben[1][1], l.farben[1][2]);
      gl.uniform3f(this.u.uFarbe3, l.farben[2][0], l.farben[2][1], l.farben[2][2]);
    }
    const tex = a && l?.nummer ? this.nummerTextur(l.nummer) : null;
    gl.uniform1f(this.u.uMitNummer, tex ? 1 : 0);
    if (tex && a) {
      const f = NUMMER_FELD[a.typ];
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
    const g = streckenGeometrie(s, this.profil.details ? 96 : 56);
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

  /** Lage des Wagens als Matrix (Wunsch 07.12.: die echte Bewegung): Richtung der Linie plus Schwimmwinkel (Heck kommt),
   *  dazu Rollen in der Kurve (aus Krümmung der Linie und Tempo) und Nicken beim Bremsen/Gasgeben – nur fürs Auge */
  private autoLage(a: Auto3d, l: { x: number; y: number; z: number; h: number; steigung: number }): M4 {
    const s = this.strecke!, ds = s.laenge / s.n;
    const vor = this.lage({ ...a, stelle: a.stelle + (4 / ds) / FEIN }), zurueck = this.lage({ ...a, stelle: a.stelle - (4 / ds) / FEIN });
    const kruemmung = winkelDiff(zurueck.h, vor.h) / 8;
    const v = Number.isFinite(a.tempo) ? a.tempo! / 3.6 : 0;
    const i = Math.max(0, Math.round(a.stelle));
    const wert = (w: ArrayLike<number> | undefined) => (w && w.length ? w[Math.min(w.length - 1, i)] : 0);
    const { rollen, nicken } = aufbau((v * v * kruemmung) / 9.81, wert(a.pedale?.b), wert(a.pedale?.g));
    const schwimm = Number.isFinite(a.schwimm) ? a.schwimm! : 0;
    // drehZ: + = nach links; Schwimmwinkel + = Nase nach rechts (im Uhrzeigersinn) → negativ drehen
    return mal(autoMatrix(l.x, l.y, l.z, l.h, l.steigung), mal(drehZ(-schwimm), mal(drehY(rollen), drehX(nicken))));
  }

  /** Kamera für ein Auto: geglättete Blickrichtung, je nach Art */
  private kamera(a: Auto3d, art: Kamera3d, zoom = 1): { auge: V3; ziel: V3; oben: V3; fov: number; dichte: number } {
    const s = this.strecke!, l = this.lage(a), ds = s.laenge / s.n;
    // Abstand der Kamera: kleiner = näher (Zoom), weiter weg mit weniger Dunst
    const f = 1 / Math.max(0.2, Math.min(5, Number.isFinite(zoom) ? zoom : 1));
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
      return { auge: [l.x - vx * 9 * f, l.y - vy * 9 * f, l.z + 46 * f], ziel: [l.x + vx * 12 * f, l.y + vy * 12 * f, l.z], oben: [vx, vy, 0], fov: (50 * Math.PI) / 180,
        dichte: 0.001 / Math.max(1, f) };
    }
    const hinten = (6.2 + HALBE_LAENGE[a.typ] * 1.25) * f;
    return { auge: [l.x - vx * hinten, l.y - vy * hinten, l.z + 1.2 + 1.4 * f], ziel: [l.x + vx * 9, l.y + vy * 9, l.z + 1.0], oben: [0, 0, 1], fov: (55 * Math.PI) / 180,
      dichte: 0.0019 / Math.max(1, f) };
  }

  /** Ein Bild der Szene in den gesetzten Bildbereich: Himmel, Strecke, Linien, Autos (fest, durchscheinend, Schatten).
   *  Rückgabe: Stelle des Lenkrad-Bildschirms (nur im Cockpit) */
  private malen(vp: M4, auge: V3, dichte: number, autos: Auto3d[], lagen: Array<{ x: number; y: number }>, matrizen: M4[], folgen: number,
    o: { linie: Bild3d["linie"]; geteilt: boolean; imAuto: boolean; alleFest?: boolean }): V3 | null {
    const gl = this.gl, s = this.strecke!, imAuto = o.imAuto;
    // Himmel
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.useProgram(this.progHimmel);
    gl.uniformMatrix4fv(this.uh.uKehr, false, invertieren(vp));
    gl.uniform3f(this.uh.uSonne, SONNE[0], SONNE[1], SONNE[2]);
    gl.bindVertexArray(this.leer);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);

    gl.useProgram(this.prog);
    gl.uniform3f(this.u.uLicht, SONNE[0], SONNE[1], SONNE[2]);
    gl.uniformMatrix4fv(this.u.uVP, false, vp);
    gl.uniform3f(this.u.uAuge, auge[0], auge[1], auge[2]);
    gl.uniform1f(this.u.uDichte, dichte);
    gl.uniform1f(this.u.uBremse, 0);
    gl.uniform1f(this.u.uRadR, 0);
    // Sonnenschatten (Karte auf Einheit 1) und Qualität
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.schattenTex);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(this.u.uSchattenKarte, 1);
    gl.uniform1i(this.u.uSchattenZahl, this.schattenZahl);
    if (this.schattenZahl) gl.uniformMatrix4fv(this.u.uLichtVP, false, this.lichtVP);
    gl.uniform1f(this.u.uSchattenTexel, 1 / Math.max(1, this.schattenGroesse));
    gl.uniform1f(this.u.uSchattenVersatz, this.schattenVersatz);
    gl.uniform1i(this.u.uProben, this.profil.schattenProben);
    gl.uniform1f(this.u.uDetail, this.profil.details ? 1 : 0);
    this.lackSetzen(null);
    const eins = autoMatrix(0, 0, 0, 0, 0);
    // ao: 1 = Auto (unten dunkler, Höhe aus den Modellmaßen), 0 = Strecke, Linien, Lenkrad
    const flaeche = (p: Puffer, m: M4, farbe: number[] = [1, 1, 1], alpha = 1, hell = 1, ao = 0) => {
      gl.uniformMatrix4fv(this.u.uM, false, m);
      gl.uniform3f(this.u.uFarbe, farbe[0], farbe[1], farbe[2]);
      gl.uniform1f(this.u.uAlpha, alpha);
      gl.uniform1f(this.u.uHell, hell);
      gl.uniform1f(this.u.uAo, ao);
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
        const eigen = k2 === folgen;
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
    const nah = (k2: number) => this.naehe(k2, folgen, lagen, imAuto);
    const geist = (k2: number) => this.geist(k2, folgen, autos.length, lagen, o);
    // Räder: Halbmesser für die verwischte Felge
    const teilMalen = (t: { p: Puffer; m: M4; rad: number }, farbe: number[], alpha: number, hell: number) => {
      gl.uniform1f(this.u.uRadR, t.rad);
      flaeche(t.p, t.m, farbe, alpha, hell, 1);
    };
    let lenkradBild: V3 | null = null;
    autos.forEach((a, k2) => {
      if (imAuto && k2 === folgen) {
        // Innenraum: Haube und Spiegel in der Lackierung, Kiemen auf der Haube; beim Formelwagen die Räder (drehen mit)
        const farbe = lackFarbe(a);
        this.lackSetzen(a);
        for (const t of this.autoTeile(a, matrizen[k2], k2, true)) teilMalen(t, farbe, 1, 1);
        this.lackSetzen(null);
        gl.uniform1f(this.u.uRadR, 0);
        const lr = LENKRAD[a.typ];
        const m = mal(mal(mal(matrizen[k2], verschieben(lr.x, lr.y, lr.z)), drehX(lr.neigung)), drehY(-(a.lenkung ?? 0)));
        flaeche(this.modell(`lenkrad-${a.typ}`, () => lenkradFuer(a.typ).daten), m, farbe);
        lenkradBild = punktIn(m, [0, -0.03, lr.eckig ? lr.r * 0.06 : 0.005]);
        return;
      }
      if (geist(k2)) return;
      gl.uniform1f(this.u.uBremse, bremsLicht(a));
      this.lackSetzen(a);
      for (const t of this.autoTeile(a, matrizen[k2], k2, false)) teilMalen(t, lackFarbe(a), 1, 1);
      this.lackSetzen(null);
      gl.uniform1f(this.u.uBremse, 0);
    });
    // Schatten und durchscheinende Autos: erst Tiefe, dann Farbe (sonst sieht man Innenflächen)
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    // weicher Schatten unter dem Auto: mit Sonnenschatten nur noch als Abdunklung direkt darunter (dort kommt auch kaum
    // Himmelslicht hin), ohne Sonnenschatten kräftiger
    const unter = this.schattenZahl ? 0.4 : 0.55;
    autos.forEach((_, k2) => {
      if ((imAuto && k2 === folgen) || nah(k2) <= 0) return;
      flaeche(this.schatten, matrizen[k2], [1, 1, 1], (geist(k2) ? 0.25 : unter) * nah(k2));
    });
    autos.forEach((a, k2) => {
      if (!geist(k2) || (imAuto && k2 === folgen) || nah(k2) <= 0) return;
      const liste = this.autoTeile(a, matrizen[k2], k2, false);
      gl.depthMask(true);
      gl.colorMask(false, false, false, false);
      for (const t of liste) flaeche(t.p, t.m);
      gl.colorMask(true, true, true, true);
      gl.depthMask(false);
      gl.depthFunc(gl.LEQUAL);
      gl.uniform1f(this.u.uBremse, bremsLicht(a));
      this.lackSetzen(a);
      for (const t of liste) teilMalen(t, lackFarbe(a), 0.42 * nah(k2), 1.2);
      this.lackSetzen(null);
      gl.uniform1f(this.u.uBremse, 0);
      gl.uniform1f(this.u.uRadR, 0);
      gl.depthFunc(gl.LESS);
    });
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    return lenkradBild;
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

  /** Zeichenfläche mindestens so groß (wächst nur); Rückgabe: ihre Höhe */
  private flaecheMindestens(w: number, h: number): number {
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
  kurveZeichnen(ziel: HTMLCanvasElement, autos: Auto3d[], o: { von: number; scheitel: number; bis: number; folgen: number; linie: Bild3d["linie"]; zoom?: number; blick?: Blick }): boolean {
    const s = this.strecke;
    if (!s || this.verloren || !autos.length) return false;
    const dpr = Math.min(this.profil.pixel, window.devicePixelRatio || 1);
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
    this.malen(vp, auge, 0.0012, autos, lagen, matrizen, folgen, { linie: o.linie, geteilt: false, imAuto: false, alleFest: true });
    gl.bindVertexArray(null);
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

  /** Anteil der Bildpunkte, mit denen die Szene rechnet (1 = volle Schärfe, mindestens laut Qualitätsstufe); passt sich der Bildrate an */
  schaerfe = 1;
  private takt = 0;
  private letztesBild = 0;
  private ruhe = 0;
  private flott = 0;

  /** Bildrate beobachten (nur bei laufendem Bild, z. B. Abspielen): unter ~42 Bildern/s weniger Bildpunkte, bei
   *  dauerhaft flüssigen ~58 Bildern/s schrittweise wieder mehr. Ein Bild, das allein schon lange rechnet, zählt auch.
   *  Ruckelt es auch mit der kleinsten Schärfe noch lange (gut 3 s Abspielen), meldet die Szene das (zuLangsam) –
   *  „Automatisch“ schaltet dann eine Stufe herunter (grafik.ts). */
  private anpassen(start: number, rechnen: number) {
    const abstand = this.letztesBild ? start - this.letztesBild : Infinity;
    this.letztesBild = start;
    const wert = abstand < 120 ? Math.max(abstand, rechnen * 1.6) : rechnen * 1.6;
    this.takt = this.takt ? this.takt * 0.85 + wert * 0.15 : wert;
    const min = this.profil.minSchaerfe;
    if (abstand < 120 && this.schaerfe <= min + 0.001 && this.takt > 30) {
      if (++this.amBoden > 200 && this.zuLangsam) {
        this.amBoden = 0;
        this.zuLangsam();
      }
    } else if (this.takt < 24) this.amBoden = 0;
    if (this.ruhe > 0) { this.ruhe--; return; }
    if (this.takt > 24 && this.schaerfe > min) {
      this.schaerfe = Math.max(min, Math.round(this.schaerfe * 0.85 * 100) / 100);
      this.ruhe = 24;
      this.flott = 0;
    } else if (this.takt < 17.5 && this.schaerfe < 1) {
      if (++this.flott > 90) {
        this.schaerfe = Math.min(1, Math.round((this.schaerfe / 0.92) * 100) / 100);
        this.flott = 0;
        this.ruhe = 30;
      }
    } else this.flott = 0;
  }

  /** Weicher roter Schein um die Rücklichter bremsender Autos (nur von hinten sichtbar; nicht am eigenen Auto im Cockpit) */
  private bremsSchein(c: CanvasRenderingContext2D, autos: Auto3d[], matrizen: M4[],
    projektionen: Array<{ vp: M4; b: { x: number; y: number; w: number; h: number; folgen: number }; fov: number; auge: V3 }>, rp: number, imAuto: boolean) {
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
        const staerke = bremsLicht(a);
        if (staerke <= 0.02) return;
        const m = matrizen[k2];
        // Blick von vorn: die Lichter zeigen weg
        const mitte = punktIn(m, [0, 0, 0.6]);
        const zumAuge = [pr.auge[0] - mitte[0], pr.auge[1] - mitte[1], pr.auge[2] - mitte[2]];
        if (m[4] * zumAuge[0] + m[5] * zumAuge[1] + m[6] * zumAuge[2] > 0) return;
        for (const l of RUECKLICHTER[a.typ]) {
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
    // Pixeldichte je Qualitätsstufe (Handy mit 3× Pixeln rechnet sonst neunmal so viel wie nötig)
    const dpr = Math.min(this.profil.pixel, window.devicePixelRatio || 1);
    const bw = Math.max(1, Math.round(ziel.clientWidth * dpr)), bh = Math.max(1, Math.round(ziel.clientHeight * dpr));
    if (ziel.width !== bw || ziel.height !== bh) { ziel.width = bw; ziel.height = bh; }
    // gerechnet wird mit rw × rh Bildpunkten (Schärfe), ins sichtbare Bild hochskaliert; rp = Bildpunkte je CSS-Pixel
    const q = this.schaerfe, rw = Math.max(1, Math.round(bw * q)), rh = Math.max(1, Math.round(bh * q)), rp = dpr * (rw / bw);
    // die Zeichenfläche wächst nur (die kleine Kurvenansicht nutzt sie mit – kein Neuanlegen in jedem Bild)
    const LH = this.flaecheMindestens(rw, rh);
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
    // Sonnenschatten: wer fest zu sehen ist, wirft einen (die durchscheinende Referenz nicht); im Cockpit wirft das eigene
    // Auto mit seinem Innenraum (Dach und Säulen schatten das Armaturenbrett ab, durchs Glas kommt die Sonne)
    this.schattenRechnen(autos, lagen, (k) => {
      const innen = imAuto && bereiche.some((b) => b.folgen === k);
      if (!innen && this.naehe(k, bereiche[0].folgen, lagen, imAuto) < 1) return null;
      if (!innen && !o.geteilt && this.geist(k, bereiche[0].folgen, autos.length, lagen, { geteilt: false, imAuto })) return null;
      return this.autoTeile(autos[k], matrizen[k], k, innen);
    });
    gl.viewport(0, 0, rw, rh);
    gl.scissor(0, 0, rw, rh);
    gl.clearColor(GRUNDFARBE[0], GRUNDFARBE[1], GRUNDFARBE[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const projektionen: Array<{ vp: M4; b: (typeof bereiche)[number]; lenkrad: V3 | null; fov: number; auge: V3 }> = [];
    for (const b of bereiche) {
      const gy = rh - b.y - b.h; // WebGL zählt von unten
      gl.viewport(b.x, gy, b.w, b.h);
      gl.scissor(b.x, gy, b.w, b.h);
      gl.clear(gl.DEPTH_BUFFER_BIT);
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

      const lenkradBild = this.malen(vp, k.auge, k.dichte, autos, lagen, matrizen, b.folgen, { linie: o.linie, geteilt: o.geteilt, imAuto });
      projektionen.push({ vp, b, lenkrad: lenkradBild, fov, auge: k.auge });
    }
    gl.bindVertexArray(null);

    // ins sichtbare Bild kopieren (WebGL zeichnet unten links in die Fläche) und beschriften
    const c = ziel.getContext("2d");
    if (!c) return false;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = "high";
    c.drawImage(this.leinwand, 0, LH - rh, rw, rh, 0, 0, bw, bh);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = bw / dpr, H = bh / dpr;
    // Bremslichter mit Lichtschein (Wunsch 06.12.): man sieht beim Mitfahren, wann die Referenz bremst
    this.bremsSchein(c, autos, matrizen, projektionen, rp, o.kamera === "cockpit");
    // leichte Abdunklung zum Rand (wirkt wie ein Kameraobjektiv)
    const rand = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.78);
    rand.addColorStop(0, "rgba(0,0,0,0)");
    rand.addColorStop(1, "rgba(0,0,0,0.32)");
    c.fillStyle = rand;
    c.fillRect(0, 0, W, H);
    // Schilder dürfen sich nicht überdecken (Fund 04.12.: auf dem Handy kreuzten sich die Begriffe): belegte Flächen
    // merken – die Bedienung oben links, die Minikarte, der Text unten und jedes gezeichnete Schild. Was nicht mehr
    // frei passt, entfällt (Namen der Autos zuerst, dann die nächsten Kurven).
    const belegt: Array<{ x: number; y: number; w: number; h: number }> = [{ x: 0, y: 0, w: Math.min(W * 0.55, 200), h: 52 }];
    const kartenGroesse = o.karte !== false ? Math.round(Math.max(78, Math.min(180, W * 0.2))) : 0;
    if (kartenGroesse) belegt.push({ x: W - kartenGroesse - 14, y: 6, w: kartenGroesse + 14, h: kartenGroesse + 8 });
    if (o.text) belegt.push({ x: 0, y: H - 34, w: W, h: 34 });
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
    for (const { vp, b, lenkrad } of projektionen) {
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
        if (k2 === b.folgen && o.kamera !== "oben") return;
        const l = lagen[k2], p = bild(l.x, l.y, l.z + (o.kamera === "oben" ? 0 : 2.4));
        if (!p || p.tiefe > 900) return;
        // von oben neben das Auto (sonst verdeckt das Schild das Auto), sonst darüber; passt es dort nicht, auf die andere Seite
        if (o.kamera === "oben") {
          const seite = k2 === 0 ? -48 : 48;
          if (!schrift(a.name, p.x + seite, p.y + 8, a.farbe, "#0a0e14", 11)) schrift(a.name, p.x - seite, p.y + 8, a.farbe, "#0a0e14", 11);
        } else schrift(a.name, p.x, p.y, a.farbe, "#0a0e14", 11);
      });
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
      // Cockpit: Gang und Tempo auf dem Bildschirm des Lenkrads
      const a = autos[b.folgen];
      if (lenkrad && a.tempo != null) {
        const p = bild(lenkrad[0], lenkrad[1], lenkrad[2]);
        if (p) {
          c.textAlign = "center";
          c.fillStyle = "#e8fbff";
          c.font = `700 ${Math.round(Math.max(12, Math.min(26, b.h / rp / 22)))}px system-ui, sans-serif`;
          c.fillText(a.gang != null && a.gang > 0 ? String(Math.round(a.gang)) : a.gang === -1 ? "R" : "N", p.x, p.y - 2);
          c.font = `600 ${Math.round(Math.max(10, Math.min(15, b.h / rp / 36)))}px system-ui, sans-serif`;
          c.fillText(tempoText(a.tempo), p.x, p.y + 14);
        }
      }
      // geteilt: Name des Bildes oben links im Bild (das obere/linke Bild hat dort die Bedienung → darunter)
      if (o.geteilt) schrift(a.name, b.x / rp + 50, b.y / rp + (b.x === 0 && b.y === 0 ? 72 : 24), a.farbe, "#0a0e14", 12, true);
      c.restore();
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
    this.anpassen(start, performance.now() - start);
    return true;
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
