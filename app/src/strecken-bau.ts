// Strecke als Dreiecke für die 3D-Ansicht (szene3d.ts). Nur, was aus den Daten kommt (Wunsch 04.12.: „nichts, was falsch
// dort steht“): Asphalt in echter Breite und Höhe, Randsteine und Stellen neben der Strecke dort, wo Autos sie berührt
// haben, die Ziellinie bei 0 %. Drumherum neutrale Wiese, die den Höhen der Strecke folgt (gelaende.ts) – keine erfundenen
// Mauern, Bäume oder Tribünen.
//
// Seit 22.12.: weich auslaufender Seitenstreifen ohne Kanten (auch innen in engen Kurven), Randsteine mit rundem Rücken
// und Rampen an den Enden, Randlinie weicht dem Randstein aus, einzelne Grashalme nah an der Strecke.
import { gelaendeBauen } from "./gelaende.ts";
import type { Strecke3d } from "./szene3d.ts";

const wrap = (i: number, n: number) => ((i % n) + n) % n;
/** Material je Fläche (vierter Farbwert), siehe szene-shader.ts: 0 matt, 1 Lack, 2 Asphalt, 3 Gras, 4 Glas, 5 Leuchte, 6 Schatten,
 *  7 Randstein, 8 Fahrlinie, 9 Metall, 13 Farbe auf der Straße, 16 Grashalm, 17 Rauch/Staub */
export const M = { matt: 0, lack: 1, asphalt: 2, gras: 3, glas: 4, licht: 5, schatten: 6, randstein: 7, linie: 8, metall: 9, farbe: 13, halm: 16, rauch: 17 } as const;

export class Gitter {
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
  /** Ecke mit eigener Normale und Farbe */
  ecke(p: readonly number[], n: readonly number[], f: readonly number[], m: number) {
    this.w.push(p[0], p[1], p[2], n[0], n[1], n[2], f[0], f[1], f[2], m);
  }
  /** Viereck, je Ecke eigene Normale und Farbe (weich) */
  viereckNF(a: readonly number[], na: readonly number[], fa: readonly number[], b: readonly number[], nb: readonly number[], fb: readonly number[],
    c: readonly number[], nc: readonly number[], fc: readonly number[], d: readonly number[], nd: readonly number[], fd: readonly number[], m: number) {
    this.ecke(a, na, fa, m); this.ecke(b, nb, fb, m); this.ecke(c, nc, fc, m);
    this.ecke(a, na, fa, m); this.ecke(c, nc, fc, m); this.ecke(d, nd, fd, m);
  }
  /** Dreieck mit Normale je Ecke (weich, z. B. Gelände) */
  dreieckN(a: number[], na: number[], b: number[], nb: number[], c: number[], nc: number[], f: number[], m = 0) {
    this.ecke(a, na, f, m); this.ecke(b, nb, f, m); this.ecke(c, nc, f, m);
  }
  daten() {
    return new Float32Array(this.w);
  }
}

// Farben als Albedo (Anteil des zurückgestrahlten Lichts, sRGB): echtes Gras ist dunkler, als es in der Sonne wirkt
const GRAS = [0.285, 0.325, 0.175], ERDE = [0.4, 0.37, 0.265], SAND = [0.62, 0.54, 0.41];
const WEISS = [0.86, 0.86, 0.84], LINIE = [0.84, 0.84, 0.82];
const RAND_LAND = 45;
/** Abstände der Längsreihen neben dem Asphalt (Meter) */
const REIHEN = [0, 0.45, 1.6, 5, 14, RAND_LAND];
const weich = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };

export type Bereich = { von: number; zahl: number };
export type Stueck = {
  x: number; y: number; z: number; r: number;
  /** Punkte der Streckenmitte (x, y, z hintereinander) für den Abstand zur Kamera */
  mitte: number[];
  /** je Feinheit (0 nah, 2 weit weg): Ecken der Fahrbahn samt Seitenstreifen und der Randlinien */
  weg: Bereich[]; linie: Bereich[];
};
export type StreckenTeile = {
  boden: Float32Array; auflage: Float32Array;
  /** Fahrbahn, Seitenstreifen (im Boden) und Randlinien (in der Auflage) liegen stückweise da, mit Mitte und Umkreis –
   *  gezeichnet wird nur, was im Bild sein kann. Jedes Stück gibt es in drei Feinheiten: Weit weg ist ein Meter Strecke
   *  flacher als ein Bildpunkt, dort genügen längere Dreiecke (Abweichung quer und in der Höhe unter 4 bzw. 12 cm).
   *  Ab „rest“ folgt das Gelände, ab „auflageRest“ Randsteine, Kies und Ziellinie */
  stuecke: Stueck[]; rest: number; auflageRest: number;
  /** Grashalme: je Büschel x, y, z, Zufallswert; je feinem Streckenpunkt genau `halmeJe` Stück (0 = keine) */
  halme: Float32Array; halmeJe: number;
};

/** Wie weit der Seitenstreifen je Punkt und Seite reichen darf: innen in engen Kurven weniger, sonst faltet er sich */
function reichweiten(s: Strecke3d, seite: 1 | -1): Float64Array {
  const n = s.n, ds = s.laenge / n, roh = new Float64Array(n), halb = seite > 0 ? s.halbR : s.halbL;
  for (let i = 0; i < n; i++) {
    const k = s.kr[i] * seite;
    roh[i] = k > 1e-4 ? Math.max(3, Math.min(RAND_LAND, 0.8 / k - halb[i])) : RAND_LAND;
  }
  const f = Math.max(1, Math.round(30 / ds)), min = new Float64Array(n), aus = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let m = RAND_LAND;
    for (let d = -f; d <= f; d += 2) m = Math.min(m, roh[wrap(i + d, n)]);
    min[i] = m;
  }
  for (let i = 0; i < n; i++) {
    let sum = 0, z = 0;
    for (let d = -f; d <= f; d += 2) { sum += min[wrap(i + d, n)]; z++; }
    aus[i] = Math.min(min[i], sum / z);
  }
  return aus;
}

/** zellen = Feinheit des Geländes, halmeJe = Grasbüschel je feinem Streckenpunkt (beide Seiten zusammen) */
export function streckenBauen(s: Strecke3d, zellen = 96, halmeJe = 0): StreckenTeile {
  const boden = new Gitter(), auflage = new Gitter(), n = s.n;
  const gel = gelaendeBauen(s.x, s.y, s.z, n, zellen);
  const P = (i: number, q: number, dz: number) => { const j = wrap(i, n); return [s.x[j] + Math.cos(s.h[j]) * q, s.y[j] - Math.sin(s.h[j]) * q, s.z[j] + dz]; };
  const meter = (i: number) => (i < n ? s.s[i] : s.s[n] + s.s[i - n]) / 1000;

  // Fahrbahn: weich über die Fahrtrichtung, die Farbe trägt Lage quer, Meter längs und Breite (siehe Bildpunkt-Rechner)
  const nAsphalt = (i: number) => {
    const j = wrap(i, n), a = P(i - 1, 0, 0), b = P(i + 1, 0, 0), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, g = (b[2] - a[2]) / l;
    const v = [-Math.sin(s.h[j]) * g, -Math.cos(s.h[j]) * g, 1], m = Math.hypot(v[0], v[1], 1);
    return [v[0] / m, v[1] / m, 1 / m];
  };
  const fahrbahn = (i: number, e: number) => {
    const n0 = nAsphalt(i), n1 = nAsphalt(e), j = wrap(e, n), sa = meter(i), sb = meter(e);
    const ba = (s.halbR[i] + s.halbL[i]) / 100, bb = (s.halbR[j] + s.halbL[j]) / 100;
    boden.viereckNF(P(i, -s.halbL[i], 0), n0, [0, sa, ba], P(i, s.halbR[i], 0), n0, [1, sa, ba], P(e, s.halbR[j], 0), n1, [1, sb, bb], P(e, -s.halbL[j], 0), n1, [0, sb, bb], M.asphalt);
  };

  // Seitenstreifen: von der Asphaltkante weich ins Gelände
  const streifen = new Map<1 | -1, { pkt: number[][][]; nor: number[][][]; reich: Float64Array }>();
  for (const seite of [1, -1] as const) {
    const halb = seite > 0 ? s.halbR : s.halbL, reich = reichweiten(s, seite);
    const pkt = Array.from({ length: n }, (_, i) => REIHEN.map((r) => {
      const a = (r * reich[i]) / RAND_LAND, p = P(i, seite * (halb[i] + a), -0.012 - 0.24 * weich(a / 7));
      if (a > 3) p[2] += (gel.hoehe(p[0], p[1]) - p[2]) * weich((a - 3) / Math.max(1, reich[i] - 3));
      return p;
    }));
    const nor = pkt.map((reihe, i) => reihe.map((_, k) => {
      const a = pkt[wrap(i - 1, n)][k], b = pkt[wrap(i + 1, n)][k], c = reihe[Math.max(0, k - 1)], d = reihe[Math.min(reihe.length - 1, k + 1)];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
      let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      if (z < 0) { x = -x; y = -y; z = -z; }
      const l = Math.hypot(x, y, z);
      return l > 1e-6 ? [x / l, y / l, z / l] : [0, 0, 1];
    }));
    streifen.set(seite, { pkt, nor, reich });
  }
  const farben = REIHEN.map((_, k) => (k === 0 ? ERDE : k === 1 ? ERDE.map((v, x) => v + (GRAS[x] - v) * 0.55) : GRAS));
  const stuecke: Stueck[] = [], STUECK = 40, TEILER = [1, 2, 4, 5, 8, 10, 20], FEIN: Array<[number, number]> = [[0, 0], [4.6, 0.04], [9.5, 0.12]];
  // größter Schritt, dessen Sehnen nirgends weiter als `ab` Meter von der echten Mitte und den Rändern abweichen
  const schrittFuer = (a: number, e: number, laenge: number, ab: number) => {
    let gut = 1;
    for (const t of TEILER) {
      if (t > 1 && (t * s.laenge) / n > laenge) break;
      let ok = true;
      for (let i = a; ok && t > 1 && i < e; i += t) {
        const z = Math.min(e, i + t), m = (i + z) >> 1, u = (m - i) / (z - i);
        for (const q of [(_: number) => 0, (j: number) => s.halbR[j], (j: number) => -s.halbL[j]]) {
          const A = P(i, q(wrap(i, n)), 0), B = P(z, q(wrap(z, n)), 0), M2 = P(m, q(wrap(m, n)), 0);
          if (Math.hypot(...M2.map((v, k) => v - A[k] - (B[k] - A[k]) * u)) > ab) { ok = false; break; }
        }
      }
      if (!ok) break;
      gut = t;
    }
    return gut;
  };
  for (let a = 0; a < n; a += STUECK) {
    const e = Math.min(n, a + STUECK), m = (a + e) >> 1, mitte: number[] = [];
    let r = 0;
    for (let i = a; i <= e; i += 8) {
      const j = wrap(i, n);
      r = Math.max(r, Math.hypot(s.x[j] - s.x[m], s.y[j] - s.y[m]));
      mitte.push(s.x[j], s.y[j], s.z[j]);
    }
    stuecke.push({ x: s.x[m], y: s.y[m], z: s.z[m], r: r + RAND_LAND + 22, mitte, weg: [], linie: [] });
  }
  const schritte = stuecke.map((_, k) => FEIN.map(([l, ab]) => schrittFuer(k * STUECK, Math.min(n, (k + 1) * STUECK), l, ab)));
  /** jedes Stück in jeder Feinheit ablegen (gleiche Feinheit: gleicher Bereich) */
  const stueckweise = (g: Gitter, art: "weg" | "linie", malen: (i: number, e: number) => void) => {
    FEIN.forEach((_, f) => stuecke.forEach((st, k) => {
      if (f && schritte[k][f] === schritte[k][f - 1]) { st[art].push(st[art][f - 1]); return; }
      const von = g.w.length / 10, ende = Math.min(n, (k + 1) * STUECK);
      for (let i = k * STUECK; i < ende; i += schritte[k][f]) malen(i, Math.min(ende, i + schritte[k][f]));
      st[art].push({ von, zahl: g.w.length / 10 - von });
    }));
  };
  stueckweise(boden, "weg", (i, e) => {
      fahrbahn(i, e);
      const j = wrap(e, n);
      for (const { pkt, nor } of streifen.values()) {
        for (let k = 0; k + 1 < REIHEN.length; k++) {
          boden.viereckNF(pkt[i][k], nor[i][k], farben[k], pkt[i][k + 1], nor[i][k + 1], farben[k + 1], pkt[j][k + 1], nor[j][k + 1], farben[k + 1], pkt[j][k], nor[j][k], farben[k], M.gras);
        }
      }
  });
  const rest = boden.w.length / 10;

  // Wo liegen Randsteine? (die Randlinie weicht ihnen aus)
  const mitStein = new Map<1 | -1, Uint8Array>([[1, new Uint8Array(n)], [-1, new Uint8Array(n)]]);
  for (const r of s.randsteine) for (let i = r.von; i < r.bis; i++) mitStein.get(r.seite)![wrap(i, n)] = 1;

  // Randlinien: 12 cm breit, neben einem Randstein rücken sie davor (weich verschoben)
  const linien = ([1, -1] as const).map((seite) => {
    const halb = seite > 0 ? s.halbR : s.halbL, merk = mitStein.get(seite)!, f = Math.max(1, Math.round(6 / (s.laenge / n)));
    const lage = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let d = -f; d <= f; d++) sum += merk[wrap(i + d, n)];
      lage[i] = 0.24 + 0.92 * weich((sum / (2 * f + 1)) * 1.6);
    }
    return { seite, halb, lage };
  });
  stueckweise(auflage, "linie", (i, e) => {
    const j = wrap(e, n);
    for (const { seite, halb, lage } of linien) {
      auflage.viereck(P(i, seite * (halb[i] - lage[i] - 0.12), 0.006), P(i, seite * (halb[i] - lage[i]), 0.006), P(e, seite * (halb[j] - lage[j]), 0.006), P(e, seite * (halb[j] - lage[j] - 0.12), 0.006), LINIE, M.farbe);
    }
  });
  const auflageRest = auflage.w.length / 10;

  // Randsteine: runder Rücken, an den Enden flach auslaufend; rot-weiß malt der Bildpunkt-Rechner (Meter längs in der Farbe)
  const PROFIL: Array<[number, number]> = [[-1.0, 0.004], [-0.88, 0.03], [-0.5, 0.056], [0.05, 0.062], [0.5, 0.045], [0.74, -0.03]];
  for (const r of s.randsteine) {
    const halb = r.seite > 0 ? s.halbR : s.halbL;
    const ring = (i: number) => {
      const rampe = weich((Math.min(i - r.von, r.bis - i) + 0.15) / 3);
      return PROFIL.map(([q, h]) => P(i, r.seite * (halb[wrap(i, n)] + q), 0.004 + h * rampe));
    };
    const nor = (g: number[][]) => g.map((_, k) => {
      const a = g[Math.max(0, k - 1)], b = g[Math.min(g.length - 1, k + 1)], qx = b[0] - a[0], qy = b[1] - a[1], q = Math.hypot(qx, qy) || 1, st = (b[2] - a[2]) / q, l = Math.hypot(st, 1);
      return [(-st * qx) / q / l, (-st * qy) / q / l, 1 / l];
    });
    let a = ring(r.von), na = nor(a);
    for (let i = r.von; i < r.bis; i++) {
      const b = ring(i + 1), nb = nor(b), sa = meter(wrap(i, n)), sb = meter(wrap(i, n) + 1);
      for (let k = 0; k + 1 < PROFIL.length; k++) {
        const q0 = k / (PROFIL.length - 1), q1 = (k + 1) / (PROFIL.length - 1);
        auflage.viereckNF(a[k], na[k], [q0, sa, 0], a[k + 1], na[k + 1], [q1, sa, 0], b[k + 1], nb[k + 1], [q1, sb, 0], b[k], nb[k], [q0, sb, 0], M.randstein);
      }
      a = b;
      na = nb;
    }
  }

  // Stellen neben der Strecke (dort waren Autos neben dem Asphalt): Kies/Sand
  for (const r of s.neben) {
    const st = streifen.get(r.seite)!, halb = r.seite > 0 ? s.halbR : s.halbL;
    const p = (i: number, k: number) => {
      const j = wrap(i, n), breit = weich((Math.min(i - r.von, r.bis - i) + 0.2) / 4), a = k ? 0.35 + 4.4 * breit : 0.35, q = P(i, r.seite * (halb[j] + a), 0), e = Math.min(1, (a * RAND_LAND) / st.reich[j] / 5);
      q[2] = st.pkt[j][0][2] + (st.pkt[j][3][2] - st.pkt[j][0][2]) * e + 0.02;
      return q;
    };
    for (let i = r.von; i < r.bis; i++) auflage.viereck(p(i, 0), p(i, 1), p(i + 1, 1), p(i + 1, 0), SAND, M.gras);
  }

  // Start/Ziel: Schachbrett quer über die Strecke (bei 0 % der Runde)
  const halbL0 = s.halbL[0], quer0 = s.halbR[0] + halbL0;
  const felder = Math.max(8, Math.round(quer0 / 0.9)), b = quer0 / felder;
  const vx = Math.sin(s.h[0]), vy = Math.cos(s.h[0]), rx = Math.cos(s.h[0]), ry = -Math.sin(s.h[0]);
  const Q = (a: number, q: number) => [s.x[0] + vx * a + rx * q, s.y[0] + vy * a + ry * q, s.z[0] + 0.014];
  for (let k = 0; k < felder; k++) {
    for (let r = 0; r < 2; r++) {
      const q0 = -halbL0 + k * b, a0 = (r - 1) * b;
      auflage.viereck(Q(a0, q0), Q(a0, q0 + b), Q(a0 + b, q0 + b), Q(a0 + b, q0), (k + r) % 2 ? WEISS : [0.1, 0.1, 0.11], M.farbe);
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
      const a = ecke(i, j), b1 = ecke(i + 1, j), c = ecke(i + 1, j + 1), e = ecke(i, j + 1);
      const na = normale(i, j), nb = normale(i + 1, j), nc = normale(i + 1, j + 1), ne = normale(i, j + 1);
      boden.dreieckN(a, na, b1, nb, c, nc, GRAS, M.gras);
      boden.dreieckN(a, na, c, nc, e, ne, GRAS, M.gras);
    }
  }
  let zFern = 0;
  for (let i = 0; i <= nx; i++) zFern += zAt(i, 0) + zAt(i, ny) + zAt(0, i) + zAt(nx, i);
  zFern /= 4 * (nx + 1);
  const weit = 9000, oben = [0, 0, 1];
  const ax = gel.x0, bx = gel.x0 + nx * schritt, ay = gel.y0, by = gel.y0 + ny * schritt;
  for (let i = 0; i < nx; i++) {
    const xa = ax + i * schritt, xb = xa + schritt;
    boden.dreieckN([xa, ay, zAt(i, 0)], oben, [xa, ay - weit, zFern], oben, [xb, ay, zAt(i + 1, 0)], oben, GRAS, M.gras);
    boden.dreieckN([xb, ay, zAt(i + 1, 0)], oben, [xa, ay - weit, zFern], oben, [xb, ay - weit, zFern], oben, GRAS, M.gras);
    boden.dreieckN([xa, by, zAt(i, ny)], oben, [xb, by, zAt(i + 1, ny)], oben, [xa, by + weit, zFern], oben, GRAS, M.gras);
    boden.dreieckN([xb, by, zAt(i + 1, ny)], oben, [xb, by + weit, zFern], oben, [xa, by + weit, zFern], oben, GRAS, M.gras);
  }
  for (let j = 0; j < ny; j++) {
    const ya = ay + j * schritt, yb = ya + schritt;
    boden.dreieckN([ax, ya, zAt(0, j)], oben, [ax - weit, ya, zFern], oben, [ax, yb, zAt(0, j + 1)], oben, GRAS, M.gras);
    boden.dreieckN([ax, yb, zAt(0, j + 1)], oben, [ax - weit, ya, zFern], oben, [ax - weit, yb, zFern], oben, GRAS, M.gras);
    boden.dreieckN([bx, ya, zAt(nx, j)], oben, [bx, yb, zAt(nx, j + 1)], oben, [bx + weit, ya, zFern], oben, GRAS, M.gras);
    boden.dreieckN([bx, yb, zAt(nx, j + 1)], oben, [bx + weit, yb, zFern], oben, [bx + weit, ya, zFern], oben, GRAS, M.gras);
  }
  // Ecken weit draußen
  for (const [cx, cy, sx, sy] of [[ax, ay, -1, -1], [bx, ay, 1, -1], [bx, by, 1, 1], [ax, by, -1, 1]] as const) {
    boden.viereck([cx, cy, zFern], [cx + sx * weit, cy, zFern], [cx + sx * weit, cy + sy * weit, zFern], [cx, cy + sy * weit, zFern], GRAS, M.gras);
  }

  // Grashalme: dicht an der Asphaltkante, nach außen lichter – sitzen genau auf dem Seitenstreifen
  const je = Math.max(0, Math.round(halmeJe / 2)) * 2, halme = new Float32Array(je * n * 4);
  if (je) {
    let z = 987654321;
    const zufall = () => { z = (Math.imul(z, 1664525) + 1013904223) >>> 0; return z / 4294967296; };
    let o = 0;
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < je; k++) {
        const seite = k % 2 ? 1 : -1, st = streifen.get(seite)!, j = wrap(i + 1, n), t = zufall();
        const stein = mitStein.get(seite)![i] ? 0.72 : 0.04, a = Math.min(st.reich[i], stein + Math.pow(zufall(), 1.9) * 11);
        const r = (a * RAND_LAND) / st.reich[i];
        let q = 0;
        while (q + 2 < REIHEN.length && REIHEN[q + 1] < r) q++;
        const u = Math.max(0, Math.min(1, (r - REIHEN[q]) / (REIHEN[q + 1] - REIHEN[q])));
        const A = st.pkt[i], B = st.pkt[j];
        for (let x = 0; x < 3; x++) {
          const p0 = A[q][x] + (A[q + 1][x] - A[q][x]) * u, p1 = B[q][x] + (B[q + 1][x] - B[q][x]) * u;
          halme[o + x] = p0 + (p1 - p0) * t;
        }
        halme[o + 3] = zufall();
        o += 4;
      }
    }
  }
  return { boden: boden.daten(), auflage: auflage.daten(), stuecke, rest, auflageRest, halme, halmeJe: je };
}

/** Ein Grasbüschel aus einzelnen Halmen: Ort = (quer −1…1, Höhe 0…1, Nummer 0…1); Lage und Größe rechnet die Grafikkarte */
export function halmBueschel(zahl: number): Float32Array {
  const w: number[] = [];
  for (let k = 0; k < zahl; k++) for (const [q, h] of [[-1, 0], [1, 0], [0, 1]]) w.push(q, h, (k + 0.5) / zahl, 0, 0, 1, 1, 1, 1, M.halm);
  return new Float32Array(w);
}
