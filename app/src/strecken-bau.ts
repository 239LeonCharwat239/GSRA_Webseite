// Strecke als Dreiecke für die 3D-Ansicht (szene3d.ts). Nur, was aus den Daten kommt (Wunsch 04.12.: „nichts, was falsch
// dort steht“): Asphalt in echter Breite und Höhe, Randsteine und Stellen neben der Strecke dort, wo Autos sie berührt
// haben, die Ziellinie bei 0 %. Drumherum neutrale Wiese, die den Höhen der Strecke folgt (gelaende.ts) – keine erfundenen
// Mauern, Bäume oder Tribünen.
//
// Seit 22.12.: weich auslaufender Seitenstreifen ohne Kanten (auch innen in engen Kurven), Randsteine mit rundem Rücken
// und Rampen an den Enden, Randlinie weicht dem Randstein aus, einzelne Grashalme nah an der Strecke. Der Seitenstreifen
// endet auf halbem Weg zum nächsten Streckenteil (Fund 22.12.: am Hang deckte die Wiese des oberen Teils die Straße
// darunter zu, „auf der Wiese, obwohl dort Straße war“). Wo eine Straße über die andere führt, steigt der Boden mit normaler
// Böschung bis unter die obere Fahrbahn an; über der unteren Straße liegt eine schlichte Brückenplatte (mehr ist aus den
// Daten nicht bekannt – kein Geländer, keine Pfeiler).
import { gelaendeBauen, gelaendeMalen, Umkreis } from "./gelaende.ts";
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

/** Wert je Punkt: das Kleinste in der Nähe (±meter), danach weich – nie mehr als der eigene Wert */
function engsteWeich(roh: Float64Array, n: number, f: number): Float64Array {
  const min = new Float64Array(n), aus = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let m = Infinity;
    for (let d = -f; d <= f; d += 2) m = Math.min(m, roh[wrap(i + d, n)]);
    min[i] = Math.min(m, roh[i]);
  }
  for (let i = 0; i < n; i++) {
    let sum = 0, z = 0;
    for (let d = -f; d <= f; d += 2) { sum += min[wrap(i + d, n)]; z++; }
    aus[i] = Math.min(min[i], sum / z);
  }
  return aus;
}

/** ab diesem Höhenunterschied führt eine Straße über die andere hinweg */
const BRUECKE_M = 2.5;
/** Steigung einer Böschung neben der unteren Straße (nach anderthalb Metern flachem Rand) und Dicke der Brückenplatte */
const BOESCHUNG = 0.66, SCHULTER = 1.5, PLATTE = 0.9;
const BETON = [0.5, 0.49, 0.46];
/** Bogenlänge zwischen zwei Punkten der Runde (kürzerer Weg) */
const bogen = (s: Strecke3d, i: number, k: number) => { const b = Math.abs(s.s[k] - s.s[i]); return Math.min(b, s.laenge - b); };
/** Höhe der Fahrbahn q Meter neben der Mitte (gemessene Querneigung; neben dem Randstein geht sie nicht weiter) */
export const QUER_REST = 1.2;
export const hoeheQuer = (s: Pick<Strecke3d, "z" | "quer" | "halbR" | "halbL">, j: number, q: number) =>
  s.quer ? s.z[j] + s.quer[j] * Math.max(-s.halbL[j] - QUER_REST, Math.min(s.halbR[j] + QUER_REST, q)) : s.z[j];
/** tiefste Stelle der Fahrbahn quer */
const tiefste = (s: Strecke3d, j: number) => Math.min(hoeheQuer(s, j, -s.halbL[j] - QUER_REST), hoeheQuer(s, j, s.halbR[j] + QUER_REST));
/** Lage eines Ortes quer zur Strecke am Punkt k (+ = rechts) */
const querLage = (s: Strecke3d, k: number, x: number, y: number) => (x - s.x[k]) * Math.cos(s.h[k]) - (y - s.y[k]) * Math.sin(s.h[k]);
/** freier Abstand eines Ortes zur Asphaltkante am Streckenpunkt k (d2 = Abstand zur Mitte zum Quadrat) */
const freiBis = (s: Strecke3d, k: number, x: number, y: number, d2: number) =>
  Math.sqrt(d2) - ((x - s.x[k]) * Math.cos(s.h[k]) - (y - s.y[k]) * Math.sin(s.h[k]) > 0 ? s.halbR[k] : s.halbL[k]);

/** Streckenpunkte auf einer Brücke: Die Fahrbahn liegt über einer anderen, und die Böschung von unten reicht nicht bis an
 *  sie heran. Zwei Straßen, die am Hang nur nebeneinander liegen, sind keine Brücke. */
export function brueckenFinden(s: Strecke3d, nah: Umkreis): Uint8Array {
  const n = s.n, aus = new Uint8Array(n), hohl = new Uint8Array(n), kreuz: number[] = [];
  let halbMax = 0, zMin = Infinity, zMax = -Infinity;
  for (let i = 0; i < n; i++) { halbMax = Math.max(halbMax, s.halbR[i], s.halbL[i]); zMin = Math.min(zMin, s.z[i]); zMax = Math.max(zMax, s.z[i]); }
  if (!(zMax - zMin > BRUECKE_M)) return aus;
  const weit = halbMax + SCHULTER + Math.min(20, (zMax - zMin) / BOESCHUNG);
  for (let i = 0; i < n; i++) {
    let darueber = false;
    for (const q of [-s.halbL[i], 0, s.halbR[i]]) {
      const x = s.x[i] + Math.cos(s.h[i]) * q, y = s.y[i] - Math.sin(s.h[i]) * q;
      nah.nah(x, y, weit, (k, d2) => {
        if (s.z[i] - s.z[k] <= BRUECKE_M || bogen(s, i, k) <= 60) return;
        const frei = freiBis(s, k, x, y, d2);
        if (frei <= 0) darueber = true;
        if (s.z[k] + BOESCHUNG * Math.max(0, frei - SCHULTER) < s.z[i] - PLATTE) hohl[i] = 1;
      });
    }
    if (darueber) kreuz.push(i);
  }
  for (const i of kreuz) for (const r of [1, -1]) for (let d = 0; d < n; d++) { const j = wrap(i + r * d, n); if (d && aus[j] && aus[wrap(j + r, n)]) break; aus[j] = 1; if (!hohl[j]) break; }
  return aus;
}

/** Wie weit der Seitenstreifen je Punkt und Seite reichen darf: innen in engen Kurven weniger (sonst faltet er sich), und
 *  höchstens bis zur Mitte zwischen zwei Streckenteilen – näher am anderen Teil gehört der Boden dem anderen */
function reichweiten(s: Strecke3d, seite: 1 | -1, nah: Umkreis, bruecke: Uint8Array): Float64Array {
  const n = s.n, ds = s.laenge / n, roh = new Float64Array(n), halb = seite > 0 ? s.halbR : s.halbL;
  for (let i = 0; i < n; i++) {
    const k = s.kr[i] * seite;
    roh[i] = k > 1e-4 ? Math.max(3, Math.min(RAND_LAND, 0.8 / k - halb[i])) : RAND_LAND;
  }
  const kurve = engsteWeich(roh, n, Math.max(1, Math.round(30 / ds)));
  let halbMax = 0;
  for (let i = 0; i < n; i++) halbMax = Math.max(halbMax, s.halbR[i], s.halbL[i]);
  for (let i = 0; i < n; i++) {
    const cx = Math.cos(s.h[i]) * seite, cy = -Math.sin(s.h[i]) * seite;
    let a = kurve[i];
    if (bruecke[i]) { roh[i] = a; continue; }
    for (let runde = 0; runde < 12; runde++) {
      const px = s.x[i] + cx * (halb[i] + a), py = s.y[i] + cy * (halb[i] + a), eigen = 1.2 * (a + halb[i]) + 15;
      let e = Infinity;
      nah.nah(px, py, a + halbMax, (k, d2) => {
        if (bogen(s, i, k) <= eigen) return; // dieselbe Stelle der Strecke
        if (bruecke[k] && s.z[k] - s.z[i] > BRUECKE_M) return; // unter der Brücke geht der Boden weiter
        e = Math.min(e, freiBis(s, k, px, py, d2));
      });
      if (e >= a - 0.1) break;
      a = (a + Math.max(e, -a)) / 2;
      if (a < 0.3) { a = 0.3; break; }
    }
    roh[i] = Math.min(kurve[i], Math.max(0.3, a));
  }
  const reich = engsteWeich(roh, n, Math.max(1, Math.round(6 / ds)));
  for (let i = 0; i < n; i++) if (bruecke[i]) reich[i] = 0.3;
  return reich;
}

/** zellen = Feinheit des Geländes, halmeJe = Grasbüschel je feinem Streckenpunkt (beide Seiten zusammen) */
export function streckenBauen(s: Strecke3d, zellen = 96, halmeJe = 0): StreckenTeile {
  const boden = new Gitter(), auflage = new Gitter(), n = s.n;
  const tief = s.quer ? Float64Array.from({ length: n + 1 }, (_, i) => tiefste(s, i)) : s.z;
  const gel = gelaendeBauen(s.x, s.y, s.z, n, zellen, (i) => Math.max(s.halbR[i], s.halbL[i]), tief);
  const nah = new Umkreis(s.x, s.y, n), bruecke = brueckenFinden(s, nah);
  let halbMax = 0;
  for (let i = 0; i < n; i++) halbMax = Math.max(halbMax, s.halbR[i], s.halbL[i]);
  // Meter bis zur nächsten Brücke: davor läuft der Damm weich in die Böschung aus
  const DAMM = 14, bisBruecke = new Float64Array(n).fill(DAMM), ds = s.laenge / n;
  for (let i = 0; i < n; i++) if (bruecke[i]) for (let d = -Math.ceil(DAMM / ds); d <= DAMM / ds; d++) { const j = wrap(i + d, n); bisBruecke[j] = Math.min(bisBruecke[j], Math.abs(d) * ds); }
  /** So hoch darf der Boden an einer Stelle neben anderen Streckenteilen höchstens liegen (Böschung ab deren Rand) */
  const deckel = (x: number, y: number, i: number) => {
    let h = Infinity;
    nah.nah(x, y, halbMax + SCHULTER + 14, (k, d2) => {
      const hoch = tief[k] + BOESCHUNG * Math.max(0, Math.sqrt(d2) - halbMax - SCHULTER);
      if (hoch < h && bogen(s, i, k) > 60) h = Math.min(h, hoeheQuer(s, k, querLage(s, k, x, y)) + BOESCHUNG * Math.max(0, freiBis(s, k, x, y, d2) - SCHULTER));
    });
    return h;
  };
  const P = (i: number, q: number, dz: number) => { const j = wrap(i, n); return [s.x[j] + Math.cos(s.h[j]) * q, s.y[j] - Math.sin(s.h[j]) * q, hoeheQuer(s, j, q) + dz]; };
  const meter = (i: number) => (i < n ? s.s[i] : s.s[n] + s.s[i - n]) / 1000;

  // Fahrbahn: weich über die Fahrtrichtung, die Farbe trägt Lage quer, Meter längs und Breite (siehe Bildpunkt-Rechner)
  const nAsphalt = (i: number) => {
    const j = wrap(i, n), a = P(i - 1, 0, 0), b = P(i + 1, 0, 0), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, g = (b[2] - a[2]) / l;
    const w = s.quer?.[j] ?? 0, v = [-Math.sin(s.h[j]) * g - Math.cos(s.h[j]) * w, -Math.cos(s.h[j]) * g + Math.sin(s.h[j]) * w, 1], m = Math.hypot(v[0], v[1], 1);
    return [v[0] / m, v[1] / m, 1 / m];
  };
  const fahrbahn = (i: number, e: number) => {
    const n0 = nAsphalt(i), n1 = nAsphalt(e), j = wrap(e, n), sa = meter(i), sb = meter(e);
    const ba = (s.halbR[i] + s.halbL[i]) / 100, bb = (s.halbR[j] + s.halbL[j]) / 100;
    boden.viereckNF(P(i, -s.halbL[i], 0), n0, [0, sa, ba], P(i, s.halbR[i], 0), n0, [1, sa, ba], P(e, s.halbR[j], 0), n1, [1, sb, bb], P(e, -s.halbL[j], 0), n1, [0, sb, bb], M.asphalt);
  };

  // Seitenstreifen: von der Asphaltkante weich ins Gelände
  type Streifen = { pkt: number[][][]; nor: number[][][]; schuerze: number[][]; reich: Float64Array };
  const streifen = new Map<1 | -1, Streifen>();
  for (const seite of [1, -1] as const) {
    const halb = seite > 0 ? s.halbR : s.halbL, reich = reichweiten(s, seite, nah, bruecke);
    /** Höhe der Asphaltkante dieser Seite */
    const rand = (i: number) => hoeheQuer(s, i, seite * halb[i]);
    // Höhe außen: voll ausgedehnt genau auf dem Gelände, sonst der Boden zwischen beiden Streckenteilen
    const voll = (i: number) => reich[i] > RAND_LAND - 0.5;
    const hoechstens = (p: number[], i: number, a: number) => Math.min(rand(i) + BOESCHUNG * Math.max(0, a - SCHULTER), deckel(p[0], p[1], i) - 0.08);
    const pkt = Array.from({ length: n }, (_, i) => {
      if (bruecke[i]) return REIHEN.map((r) => P(i, seite * (halb[i] + (r * reich[i]) / RAND_LAND), -0.012));
      const aussen = P(i, seite * (halb[i] + reich[i]), 0), ganz = voll(i), ab = Math.min(3, reich[i] * 0.35);
      const zAussen = ganz ? gel.hoehe(aussen[0], aussen[1]) : gel.natur(aussen[0], aussen[1]);
      return REIHEN.map((r) => {
        const a = (r * reich[i]) / RAND_LAND, p = P(i, seite * (halb[i] + a), -0.012 - 0.24 * weich(a / 7));
        if (a > ab) {
          const t = weich((a - ab) / Math.max(0.1, reich[i] - ab)), g = r === RAND_LAND || !ganz ? zAussen : gel.hoehe(p[0], p[1]);
          p[2] += (g - p[2]) * t;
        }
        if (!ganz && r) p[2] = Math.min(p[2], hoechstens(p, i, a));
        if (r && bisBruecke[i] < DAMM) {
          const boeschung = Math.max(rand(i) - 0.012 - BOESCHUNG * a, Math.min(p[2], gel.natur(p[0], p[1])));
          p[2] = Math.min(p[2], boeschung + (p[2] - boeschung) * weich(bisBruecke[i] / DAMM));
        }
        return p;
      });
    });
    // Schürze: führt den Boden über einen kurzen Seitenstreifen hinaus unter den des anderen Streckenteils weiter
    const schuerze = pkt.map((reihe, i) => {
      const innen = reihe[reihe.length - 1];
      if (bruecke[i]) return innen;
      const a = reich[i] + 5, p = P(i, seite * (halb[i] + a), 0);
      p[2] = Math.min(innen[2] + BOESCHUNG * 5, gel.natur(p[0], p[1]), hoechstens(p, i, a)) - 0.25;
      return p;
    });
    const nor = pkt.map((reihe, i) => reihe.map((_, k) => {
      const nb = (j: number) => pkt[bruecke[j] === bruecke[i] ? j : i][k]; // Brücke und Böschung getrennt
      const a = nb(wrap(i - 1, n)), b = nb(wrap(i + 1, n)), c = reihe[Math.max(0, k - 1)], d = reihe[Math.min(reihe.length - 1, k + 1)];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
      let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      if (z < 0) { x = -x; y = -y; z = -z; }
      const l = Math.hypot(x, y, z);
      return l > 1e-6 ? [x / l, y / l, z / l] : [0, 0, 1];
    }));
    streifen.set(seite, { pkt, nor, schuerze, reich });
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
      const j = wrap(e, n), platte = bruecke[i] || bruecke[j];
      for (const { pkt, nor, schuerze, reich } of streifen.values()) {
        for (let k = 0; k + 1 < REIHEN.length; k++) {
          if (platte) break;
          boden.viereckNF(pkt[i][k], nor[i][k], farben[k], pkt[i][k + 1], nor[i][k + 1], farben[k + 1], pkt[j][k + 1], nor[j][k + 1], farben[k + 1], pkt[j][k], nor[j][k], farben[k], M.gras);
        }
        const l = REIHEN.length - 1;
        if (!platte && Math.min(reich[i], reich[j]) < RAND_LAND - 0.5) boden.viereckNF(pkt[i][l], nor[i][l], GRAS, schuerze[i], nor[i][l], GRAS, schuerze[j], nor[j][l], GRAS, pkt[j][l], nor[j][l], GRAS, M.gras);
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

  /** Punkt auf dem Seitenstreifen, a Meter neben dem Asphalt */
  const auf = (st: Streifen, i: number, a: number) => {
    const r = (Math.min(a, st.reich[i]) * RAND_LAND) / st.reich[i], A = st.pkt[i];
    let q = 0;
    while (q + 2 < REIHEN.length && REIHEN[q + 1] < r) q++;
    const u = Math.max(0, Math.min(1, (r - REIHEN[q]) / (REIHEN[q + 1] - REIHEN[q])));
    return [0, 1, 2].map((x) => A[q][x] + (A[q + 1][x] - A[q][x]) * u);
  };

  // Stellen neben der Strecke (dort waren Autos neben dem Asphalt): Kies/Sand
  for (const r of s.neben) {
    const st = streifen.get(r.seite)!;
    const p = (i: number, k: number) => {
      const q = auf(st, wrap(i, n), k * weich((Math.min(i - r.von, r.bis - i) + 0.2) / 4) + 0.35);
      q[2] += 0.02;
      return q;
    };
    // drei Bahnen, damit der Kies der Form des Seitenstreifens folgt
    for (let i = r.von; i < r.bis; i++) for (const [a, b] of [[0, 1.25], [1.25, 2.8], [2.8, 4.4]]) auflage.viereck(p(i, a), p(i, b), p(i + 1, b), p(i + 1, a), SAND, M.gras);
  }

  // Start/Ziel: Schachbrett quer über die Strecke (bei 0 % der Runde)
  const halbL0 = s.halbL[0], quer0 = s.halbR[0] + halbL0;
  const felder = Math.max(8, Math.round(quer0 / 0.9)), b = quer0 / felder;
  const vx = Math.sin(s.h[0]), vy = Math.cos(s.h[0]), rx = Math.cos(s.h[0]), ry = -Math.sin(s.h[0]);
  const Q = (a: number, q: number) => [s.x[0] + vx * a + rx * q, s.y[0] + vy * a + ry * q, hoeheQuer(s, 0, q) + 0.014];
  for (let k = 0; k < felder; k++) {
    for (let r = 0; r < 2; r++) {
      const q0 = -halbL0 + k * b, a0 = (r - 1) * b;
      auflage.viereck(Q(a0, q0), Q(a0, q0 + b), Q(a0 + b, q0 + b), Q(a0 + b, q0), (k + r) % 2 ? WEISS : [0.1, 0.1, 0.11], M.farbe);
    }
  }

  // Gelände: Gitter mit weichen Normalen (nahe der Strecke fein), dahinter flach bis zum Horizont
  // Brückenplatte: Seitenflächen und Unterseite
  for (let i = 0; i < n; i++) {
    const j = wrap(i + 1, n);
    if (!bruecke[i] && !bruecke[j]) continue;
    const L = (k: number, dz: number) => P(k, -(s.halbL[k] + 0.3), dz), R = (k: number, dz: number) => P(k, s.halbR[k] + 0.3, dz), unten = -0.012 - PLATTE;
    const nr = [Math.cos(s.h[i]), -Math.sin(s.h[i]), 0], nl = nr.map((v) => -v), nu = [0, 0, -1];
    boden.viereckNF(R(i, -0.012), nr, BETON, R(j, -0.012), nr, BETON, R(j, unten), nr, BETON, R(i, unten), nr, BETON, M.matt);
    boden.viereckNF(L(i, -0.012), nl, BETON, L(j, -0.012), nl, BETON, L(j, unten), nl, BETON, L(i, unten), nl, BETON, M.matt);
    const kante = (seite: 1 | -1) => { const h = seite > 0 ? s.halbR : s.halbL, K = (k: number, a: number) => P(k, seite * (h[k] + a), -0.012); return [K(i, 0), K(i, 0.3), K(j, 0.3), K(j, 0)]; };
    for (const [a, b1, c, d] of [kante(1), kante(-1)]) boden.viereckNF(a, [0, 0, 1], BETON, b1, [0, 0, 1], BETON, c, [0, 0, 1], BETON, d, [0, 0, 1], BETON, M.matt);
    boden.viereckNF(L(i, unten), nu, BETON, R(i, unten), nu, BETON, R(j, unten), nu, BETON, L(j, unten), nu, BETON, M.matt);
  }
  const { nx, ny, z: gz, schritt } = gel;
  const zAt = (i: number, j: number) => gz[Math.max(0, Math.min(ny, j)) * (nx + 1) + Math.max(0, Math.min(nx, i))];
  gelaendeMalen(gel, (a, na, b1, nb, c, nc) => boden.dreieckN(a, na, b1, nb, c, nc, GRAS, M.gras));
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
        const stein = mitStein.get(seite)![i] ? 0.72 : 0.04, a = stein + Math.pow(zufall(), 1.9) * 11, p0 = auf(st, i, a), p1 = auf(st, j, a);
        for (let x = 0; x < 3; x++) halme[o + x] = p0[x] + (p1[x] - p0[x]) * t;
        if (bruecke[i] || bruecke[j]) halme[o + 2] -= 1000; // auf der Brücke wächst nichts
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
