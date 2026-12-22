// Karosserien der eigenen Automodelle (Wunsch 22.12.: „die Grafik auf ein ganz neues Level“).
//
// Vorher war jedes Auto ein Schlauch aus Superellipsen: keine Radhäuser, die Haube so hoch wie die Kotflügel. Jetzt
// beschreibt eine Tabelle je Stelle der Länge den Querschnitt so, wie man ein Auto ansieht: Boden, Schweller, breiteste
// Stelle, Kotflügelkante, Mitte der Haube. Dazwischen verläuft alles weich (ohne Beulen). Dazu kommen echte Radhäuser mit
// Kante: Die Öffnung schneidet der Bildpunkt-Rechner aus (szene-shader.ts), dahinter sitzt eine dunkle Radschale.
// Eigene Formen, keine Nachbildung eines bestimmten Autos; Maße in Metern wie in automodelle.ts (x rechts, y vorn, z oben).
import type { Bauer, Farbe, Mat } from "./automodelle.ts";

/** Querschnitt an der Stelle y: Boden zb, halbe Breite am Schweller ws, an der breitesten Stelle wm (Höhe zm), an der
 *  Kante oben wo (Höhe zo), Höhe in der Mitte zt */
export type Schnitt = readonly [y: number, zb: number, ws: number, wm: number, zm: number, wo: number, zo: number, zt: number];

/** weicher Verlauf ohne Überschwingen (monotone kubische Kurve) durch die Tabelle, Spalte k */
function verlauf(t: readonly Schnitt[], k: number): (y: number) => number {
  const n = t.length, x = t.map((s) => s[0]), w = t.map((s) => s[k]);
  const d: number[] = [], m: number[] = [];
  for (let i = 0; i + 1 < n; i++) d.push((w[i + 1] - w[i]) / (x[i + 1] - x[i]));
  for (let i = 0; i < n; i++) {
    if (i === 0) m.push(d[0]);
    else if (i === n - 1) m.push(d[n - 2]);
    else m.push(d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  }
  return (y) => {
    let i = 0;
    while (i + 2 < n && y > x[i + 1]) i++;
    const h = x[i + 1] - x[i], u = Math.max(0, Math.min(1, (y - x[i]) / h)), a = u * u * (3 - 2 * u), b = h * u * (1 - u) * (1 - u), c = h * u * u * (u - 1);
    return w[i] * (1 - a) + w[i + 1] * a + m[i] * b + m[i + 1] * c;
  };
}

type P2 = [number, number];
/** rechte Hälfte des Querschnitts von unten Mitte bis oben Mitte, fein unterteilt */
function haelfte(zb: number, ws: number, wm: number, zm: number, wo: number, zo: number, zt: number, fein: number): P2[] {
  const p: P2[] = [
    [0, zb], [ws * 0.93, zb], [ws, zb + 0.05], [ws + (wm - ws) * 0.75, zb + (zm - zb) * 0.6], [wm, zm], [wm + (wo - wm) * 0.3, zm + (zo - zm) * 0.74],
    [wo, zo], [wo * 0.6, zo + (zt - zo) * 0.72], [0, zt],
  ];
  const q = (i: number): P2 => (i < 0 ? [-p[-i][0], p[-i][1]] : i >= p.length ? [-p[2 * p.length - 2 - i][0], p[2 * p.length - 2 - i][1]] : p[i]);
  const aus: P2[] = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const [a, b, c, d] = [q(i - 1), q(i), q(i + 1), q(i + 2)];
    for (let s = 0; s < fein; s++) {
      const u = s / fein, f = (j: 0 | 1) => 0.5 * (2 * b[j] + (-a[j] + c[j]) * u + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u + (-a[j] + 3 * b[j] - 3 * c[j] + d[j]) * u * u * u);
      aus.push([Math.max(0, f(0)), f(1)]);
    }
  }
  aus.push(p[p.length - 1]);
  return aus;
}

export class Form {
  private f: Array<(y: number) => number>;
  readonly y0: number;
  readonly y1: number;
  constructor(tabelle: readonly Schnitt[]) {
    const t = [...tabelle].sort((a, b) => a[0] - b[0]);
    this.y0 = t[0][0];
    this.y1 = t[t.length - 1][0];
    this.f = [1, 2, 3, 4, 5, 6, 7].map((k) => verlauf(t, k));
  }
  schnitt(y: number, fein: number): P2[] {
    const [zb, ws, wm, zm, wo, zo, zt] = this.f.map((g) => g(y));
    return haelfte(zb, ws, wm, zm, wo, zo, zt, fein);
  }
  boden(y: number): number {
    return this.f[0](y);
  }
  /** wie weit außen die Seite an der Stelle y in der Höhe z liegt */
  seite(y: number, z: number): number {
    const s = this.schnitt(y, 4);
    let best = 0;
    for (let i = 0; i + 1 < s.length; i++) {
      const [x0, z0] = s[i], [x1, z1] = s[i + 1];
      if ((z0 - z) * (z1 - z) > 0 || z0 === z1) continue;
      best = Math.max(best, x0 + ((x1 - x0) * (z - z0)) / (z1 - z0));
    }
    return best || Math.max(...s.map((p) => p[0]));
  }

  /** Hülle bauen: Reihen quer, weiche Normalen, Bug und Heck rund geschlossen; ab = nur der Teil davor (Haube im Cockpit) */
  bauen(b: Bauer, farbe: Farbe, mat: Mat, laengs = 60, fein = 4, ab = this.y0) {
    const y0 = Math.max(this.y0, ab), ringe: number[][][] = [], L = this.y1 - y0;
    const ring = (y: number, versatz: number, schrumpf: number) => {
      const h = this.schnitt(y, fein), zm = (h[0][1] + h[h.length - 1][1]) / 2;
      const r = h.map(([x, z]) => [x * schrumpf, y + versatz, zm + (z - zm) * schrumpf]);
      // linke Hälfte gespiegelt dazu (ohne die beiden Mittelpunkte doppelt)
      return [...r, ...r.slice(1, -1).reverse().map(([x, yy, z]) => [-x, yy, z])];
    };
    ringe.push(ring(y0, -0.03, 0.9), ring(y0, -0.012, 0.965));
    for (let i = 0; i <= laengs; i++) {
      // an den Enden dichter
      const u = i / laengs, v = u + 0.09 * Math.sin(2 * Math.PI * u) * -1;
      ringe.push(ring(y0 + L * v, 0, 1));
    }
    ringe.push(ring(this.y1, 0.012, 0.965), ring(this.y1, 0.03, 0.9));
    const um = ringe[0].length;
    const nor = ringe.map((r, k) => r.map((_, i) => {
      const a = r[(i + 1) % um], c = r[(i - 1 + um) % um], d = ringe[Math.min(ringe.length - 1, k + 1)][i], e = ringe[Math.max(0, k - 1)][i];
      const u = [a[0] - c[0], a[1] - c[1], a[2] - c[2]], v = [d[0] - e[0], d[1] - e[1], d[2] - e[2]];
      const n = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]], l = Math.hypot(n[0], n[1], n[2]) || 1;
      // nach außen: von der Mitte des Rings weg
      const mz = (r[0][2] + r[(um / 2) | 0][2]) / 2, aus = n[0] * r[i][0] + n[2] * (r[i][2] - mz) < 0 ? -1 : 1;
      return n.map((x) => (x * aus) / l);
    }));
    for (let k = 0; k + 1 < ringe.length; k++) {
      for (let i = 0; i < um; i++) {
        const j = (i + 1) % um;
        b.viereckN(ringe[k][i], nor[k][i], ringe[k][j], nor[k][j], ringe[k + 1][j], nor[k + 1][j], ringe[k + 1][i], nor[k + 1][i], farbe, mat);
      }
    }
    for (const [r, richtung] of [[ringe[0], -1], [ringe[ringe.length - 1], 1]] as const) {
      const n = [0, richtung, 0], h = um / 2;
      // Deckel als Streifen zwischen rechter und linker Hälfte (nicht als Fächer: der Querschnitt ist oben eingesenkt)
      for (let i = 0; i < h; i++) {
        const a = r[i], c = r[i + 1], d = r[(um - i - 1) % um], e = r[(um - i) % um];
        b.viereckN(a, n, c, n, d, n, e, n, farbe, mat);
      }
    }
  }

  /** Radhaus: dunkle Schale innen und Kante außen; y0/r = Radmitte und Halbmesser des Rads, R = Öffnung */
  radhaus(b: Bauer, y0: number, r: number, R: number, kante: { farbe: Farbe; mat: Mat; dick: number }, innen = 0.53) {
    const schwarz: Farbe = [0.025, 0.025, 0.028], n = 30;
    for (const s of [-1, 1]) {
      const pkt = (w: number, rr: number) => [y0 + Math.cos(w) * rr, r + Math.sin(w) * rr] as const;
      const unten = this.boden(y0) - 0.02;
      for (let i = 0; i < n; i++) {
        const w0 = -0.55 + (i / n) * (Math.PI + 1.1), w1 = -0.55 + ((i + 1) / n) * (Math.PI + 1.1), [ya, za] = pkt(w0, R), [yb, zb] = pkt(w1, R);
        if (za < unten && zb < unten) continue;
        const xa = this.seite(ya, Math.max(unten, za)) - 0.004, xb = this.seite(yb, Math.max(unten, zb)) - 0.004;
        const na = [0, -Math.cos(w0), -Math.sin(w0)], nb = [0, -Math.cos(w1), -Math.sin(w1)];
        b.viereckN([s * innen, ya, za], na, [s * xa, ya, za], na, [s * xb, yb, zb], nb, [s * innen, yb, zb], nb, schwarz, 0);
        // Rückwand
        b.dreieck([s * innen, y0, r], [s * innen, ya, za], [s * innen, yb, zb], schwarz, 0);
        // umgelegte Kante des Kotflügels
        const [yc, zc] = pkt(w0, R + kante.dick * 0.9), [yd, zd] = pkt(w1, R + kante.dick * 0.9);
        if (zc > unten && zd > unten) b.rohr([s * (xa + 0.002), yc, zc], [s * (xb + 0.002), yd, zd], kante.dick, kante.farbe, kante.mat, 6);
      }
    }
  }
}

// ---------------------------------------------------------------- Tabellen
/** GT-Wagen: breite Radhäuser, tiefe Haube zwischen hohen Kotflügeln, flaches Dach */
export const GT = new Form([
  [2.33, 0.17, 0.72, 0.8, 0.33, 0.64, 0.47, 0.44], [2.2, 0.11, 0.9, 0.95, 0.35, 0.79, 0.59, 0.515], [1.95, 0.1, 0.94, 0.985, 0.41, 0.82, 0.71, 0.6],
  [1.42, 0.1, 0.93, 1.003, 0.5, 0.81, 0.83, 0.695], [0.95, 0.1, 0.93, 0.985, 0.54, 0.81, 0.835, 0.78], [0.6, 0.1, 0.92, 0.952, 0.56, 0.82, 0.845, 0.84],
  [0, 0.1, 0.92, 0.94, 0.58, 0.84, 0.86, 0.87], [-0.6, 0.1, 0.925, 0.962, 0.6, 0.86, 0.885, 0.89], [-1.33, 0.1, 0.935, 1.008, 0.62, 0.865, 0.945, 0.925],
  [-1.8, 0.12, 0.92, 0.99, 0.64, 0.85, 0.945, 0.935], [-2.12, 0.17, 0.9, 0.965, 0.66, 0.83, 0.92, 0.925], [-2.32, 0.25, 0.86, 0.935, 0.66, 0.8, 0.86, 0.87],
]);
export const GT_KANZEL = new Form([
  [1.0, 0.74, 0.68, 0.68, 0.78, 0.58, 0.79, 0.8], [0.62, 0.74, 0.75, 0.75, 0.82, 0.585, 0.915, 0.945], [0.25, 0.74, 0.775, 0.775, 0.85, 0.57, 1.06, 1.105],
  [-0.05, 0.74, 0.78, 0.78, 0.86, 0.56, 1.145, 1.19], [-0.4, 0.74, 0.78, 0.78, 0.87, 0.56, 1.17, 1.215], [-0.8, 0.74, 0.77, 0.77, 0.88, 0.55, 1.145, 1.19],
  [-1.25, 0.74, 0.74, 0.74, 0.9, 0.53, 1.055, 1.09], [-1.65, 0.74, 0.69, 0.69, 0.91, 0.51, 0.965, 0.985], [-1.95, 0.74, 0.65, 0.65, 0.9, 0.49, 0.915, 0.92],
]);
/** Tourenwagen/Markenpokal (kompaktes Coupé): schmaler, höheres Dach, kleiner Bürzel statt Flügel */
export const CUP = new Form([
  [2.06, 0.24, 0.6, 0.66, 0.42, 0.52, 0.56, 0.55], [1.95, 0.17, 0.77, 0.82, 0.42, 0.67, 0.655, 0.625], [1.7, 0.15, 0.82, 0.872, 0.45, 0.72, 0.745, 0.695],
  [1.26, 0.15, 0.82, 0.888, 0.52, 0.725, 0.835, 0.765], [0.85, 0.15, 0.81, 0.872, 0.56, 0.73, 0.862, 0.825], [0.55, 0.15, 0.81, 0.86, 0.58, 0.74, 0.88, 0.87],
  [0, 0.15, 0.81, 0.857, 0.6, 0.76, 0.905, 0.91], [-0.6, 0.15, 0.815, 0.87, 0.62, 0.78, 0.93, 0.935], [-1.31, 0.16, 0.82, 0.893, 0.64, 0.78, 0.97, 0.98],
  [-1.75, 0.19, 0.8, 0.872, 0.66, 0.76, 0.985, 1.0], [-2.0, 0.25, 0.77, 0.845, 0.68, 0.74, 1.005, 1.02], [-2.13, 0.33, 0.71, 0.79, 0.68, 0.7, 0.965, 0.985],
]);
export const CUP_KANZEL = new Form([
  [0.98, 0.76, 0.6, 0.6, 0.83, 0.52, 0.845, 0.855], [0.6, 0.78, 0.69, 0.69, 0.88, 0.545, 0.975, 1.005], [0.2, 0.78, 0.722, 0.722, 0.9, 0.54, 1.125, 1.165],
  [-0.1, 0.78, 0.728, 0.728, 0.91, 0.535, 1.21, 1.252], [-0.45, 0.78, 0.728, 0.728, 0.92, 0.535, 1.238, 1.283], [-0.85, 0.78, 0.718, 0.718, 0.93, 0.525, 1.215, 1.257],
  [-1.3, 0.78, 0.69, 0.69, 0.95, 0.505, 1.12, 1.155], [-1.68, 0.78, 0.65, 0.65, 0.96, 0.485, 1.025, 1.045], [-1.95, 0.78, 0.61, 0.61, 0.96, 0.47, 0.98, 0.985],
]);
/** Prototyp: hohe Radkästen, dazwischen tief; schmale Glaskanzel mit Finne */
export const PROTO = new Form([
  [2.52, 0.12, 0.8, 0.88, 0.22, 0.74, 0.3, 0.22], [2.36, 0.08, 0.95, 0.985, 0.25, 0.8, 0.47, 0.275], [2.0, 0.07, 0.97, 0.998, 0.32, 0.77, 0.725, 0.36],
  [1.55, 0.07, 0.97, 1.0, 0.36, 0.765, 0.825, 0.42], [1.1, 0.07, 0.96, 0.995, 0.38, 0.77, 0.75, 0.46], [0.6, 0.07, 0.95, 0.985, 0.38, 0.8, 0.565, 0.5],
  [0, 0.07, 0.95, 0.98, 0.38, 0.84, 0.525, 0.52], [-0.6, 0.07, 0.95, 0.985, 0.4, 0.84, 0.57, 0.55], [-1.1, 0.07, 0.96, 0.995, 0.42, 0.8, 0.75, 0.58],
  [-1.6, 0.07, 0.97, 1.0, 0.44, 0.775, 0.85, 0.6], [-2.1, 0.1, 0.97, 0.995, 0.46, 0.79, 0.79, 0.58], [-2.4, 0.16, 0.95, 0.98, 0.46, 0.82, 0.685, 0.56], [-2.52, 0.24, 0.9, 0.94, 0.46, 0.8, 0.63, 0.54],
]);
export const PROTO_KANZEL = new Form([
  [1.25, 0.38, 0.28, 0.28, 0.45, 0.2, 0.465, 0.475], [0.8, 0.4, 0.43, 0.43, 0.55, 0.31, 0.65, 0.69], [0.35, 0.4, 0.5, 0.5, 0.6, 0.35, 0.89, 0.94],
  [0, 0.4, 0.52, 0.52, 0.63, 0.36, 0.985, 1.035], [-0.4, 0.4, 0.52, 0.52, 0.65, 0.35, 0.985, 1.04], [-0.9, 0.4, 0.47, 0.47, 0.65, 0.29, 0.9, 0.975],
  [-1.5, 0.4, 0.36, 0.36, 0.65, 0.19, 0.78, 0.865], [-2.1, 0.4, 0.21, 0.21, 0.6, 0.1, 0.65, 0.71],
]);
/** Öffnung der Radhäuser: Radhalbmesser + Luft */
export const RADHAUS_LUFT = { vorn: 0.052, hinten: 0.045 };
