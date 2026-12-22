// Erfundene, aber physikalisch stimmige Runden mit BEKANNTER Wahrheit – für Tests der Fahrspur (fahrspur.ts) und des
// Fahrverhaltens (21.12.). Eine geschlossene Strecke aus Geraden und Kurven, darauf eine vorgegebene Fahrlinie; daraus
// entstehen genau die Werte, die iRacing live liefert: Streckenanteil (Meter der Zähllinie), Tempo (Weg des Autos),
// Kompassrichtung der Nase (Kurs minus Schräglauf), Lenkung, Querbewegung, Steigen – mit Messrauschen und auf Wunsch
// mit verlorenen Messschritten. So lässt sich der Fehler in Metern angeben, statt ihn zu schätzen.
import type { Punkt } from "../src/runden.ts";

/** Kurven: Länge (m), Drehung (Grad, + = rechts); Geraden: Drehung 0. Die Summe der Drehungen muss ±360 sein. */
export type Stueck = [laenge: number, grad: number];
export const TESTSTRECKE: Stueck[] = [
  [420, 0], [70, 85], [30, 0], [60, -60], [210, 0], [150, 75], [90, 0], [45, 95], [160, 0], [55, -80], [40, 0], [50, 70], [300, 0], [120, 100],
  [180, 0], [40, -45], [35, 45], [240, 0], [95, 75], [130, 0],
];

export type Wahrheit = {
  laengeM: number;
  /** Mitte je Meter (Ring): Osten, Norden, Richtung, Krümmung, Höhe */
  x: Float64Array; y: Float64Array; h: Float64Array; k: Float64Array; z: Float64Array;
};

/** Strecke bauen: Krümmung mit weichen Übergängen, dann die Lücke Start/Ziel über die Länge verteilt schließen */
export function streckeSimulieren(stuecke: Stueck[] = TESTSTRECKE, hoehe = 6): Wahrheit {
  const n = Math.round(stuecke.reduce((s, x) => s + x[0], 0));
  const roh = new Float64Array(n);
  let pos = 0;
  for (const [l, g] of stuecke) {
    for (let i = 0; i < l; i++) if (pos + i < n) roh[pos + i] = (g * Math.PI) / 180 / l;
    pos += l;
  }
  const w = 9; // Übergang ±9 m, zweimal gemittelt
  const glatt = (a: Float64Array) => a.map((_, i) => { let s = 0; for (let j = -w; j <= w; j++) s += a[(i + j + n) % n]; return s / (2 * w + 1); });
  const k = glatt(glatt(roh));
  const soll = Math.sign(k.reduce((s, v) => s + v, 0)) * 2 * Math.PI;
  const fehler = (soll - k.reduce((s, v) => s + v, 0)) / n;
  for (let i = 0; i < n; i++) k[i] += fehler;
  // Schließen: zwei Fourier-Anteile der Krümmung so wählen, dass Anfang und Ende zusammenfallen (Newton)
  const bahn = (a: number, b: number) => {
    const x = new Float64Array(n + 1), y = new Float64Array(n + 1), h = new Float64Array(n + 1), kk = new Float64Array(n);
    h[0] = 0.09;
    for (let i = 0; i < n; i++) {
      kk[i] = k[i] + a * Math.cos((2 * Math.PI * i) / n) + b * Math.sin((2 * Math.PI * i) / n);
      h[i + 1] = h[i] + kk[i];
      const m = (h[i] + h[i + 1]) / 2;
      x[i + 1] = x[i] + Math.sin(m);
      y[i + 1] = y[i] + Math.cos(m);
    }
    return { x, y, h, kk };
  };
  let a = 0, b = 0;
  for (let it = 0; it < 30; it++) {
    const e = 1e-7, p = bahn(a, b), pa = bahn(a + e, b), pb = bahn(a, b + e);
    const fx = p.x[n], fy = p.y[n], axx = (pa.x[n] - fx) / e, ayx = (pa.y[n] - fy) / e, axy = (pb.x[n] - fx) / e, ayy = (pb.y[n] - fy) / e;
    const det = axx * ayy - axy * ayx;
    if (!Number.isFinite(det) || Math.abs(det) < 1) break;
    const da = (fx * ayy - fy * axy) / det, db = (axx * fy - ayx * fx) / det;
    const f = Math.min(1, 0.0006 / Math.max(1e-12, Math.hypot(da, db)));
    a -= da * f;
    b -= db * f;
    if (Math.hypot(fx, fy) < 1e-6) break;
  }
  const { x, y, h, kk } = bahn(a, b);
  const z = Float64Array.from({ length: n + 1 }, (_, i) => hoehe * Math.sin((2 * Math.PI * i) / n) + (hoehe / 3) * Math.sin((6 * Math.PI * i) / n + 1));
  return { laengeM: n, x, y, h, k: kk, z };
}

/** Strecke, wie iRacing sie zählt (Fund 22.12.): Die Zähllinie läuft „lage“ Meter neben der wahren Mitte (+ = rechts). Das
 *  Ergebnis ist die Bezugslinie für rundeSimulieren; mitte = wahre Mitte, lage = ihre Lage an jeder Stelle (0 … 1) der
 *  Zähllinie */
export function zaehllinieSimulieren(w: Wahrheit, lage: (a: number) => number): Wahrheit & { mitteX: Float64Array; mitteY: Float64Array; lage: (a: number) => number } {
  const m = w.laengeM, px = new Float64Array(m + 1), py = new Float64Array(m + 1), weg = new Float64Array(m + 1);
  for (let i = 0; i <= m; i++) {
    const o = lage((i % m) / m), h = w.h[i];
    px[i] = w.x[i] + Math.cos(h) * o;
    py[i] = w.y[i] - Math.sin(h) * o;
    if (i) weg[i] = weg[i - 1] + Math.hypot(px[i] - px[i - 1], py[i] - py[i - 1]);
  }
  const n = Math.round(weg[m]), an = new Float64Array(n + 1);
  for (let i = 0, j = 0; i <= n; i++) {
    const s = (i / n) * weg[m];
    while (j < m - 1 && weg[j + 1] < s) j++;
    an[i] = j + Math.min(1, (s - weg[j]) / (weg[j + 1] - weg[j]));
  }
  const bei = (f: Float64Array, i: number) => { const j = Math.min(m - 1, Math.floor(an[i])), g = an[i] - j; return f[j] + (f[j + 1] - f[j]) * g; };
  const reihe = (f: Float64Array) => Float64Array.from({ length: n + 1 }, (_, i) => bei(f, i));
  const x = reihe(px), y = reihe(py), h = new Float64Array(n + 1), k = new Float64Array(n);
  const richtung = (i: number) => { const a = (i - 1 + n) % n, b = (i + 1) % n; return Math.atan2(x[b] - x[a], y[b] - y[a]); };
  h[0] = richtung(0);
  for (let i = 1; i <= n; i++) h[i] = h[i - 1] + Math.atan2(Math.sin(richtung(i) - h[i - 1]), Math.cos(richtung(i) - h[i - 1]));
  for (let i = 0; i < n; i++) k[i] = h[i + 1] - h[i];
  return { laengeM: n, x, y, h, k, z: reihe(w.z), mitteX: reihe(w.x), mitteY: reihe(w.y), lage: (a) => lage(an[Math.round((((a % 1) + 1) % 1) * n)] / m) };
}

export type RundenVorgabe = {
  /** Abstand zur Mitte (m, + = rechts) in Abhängigkeit vom Anteil 0…1 */
  linie: (a: number, w: Wahrheit) => number;
  /** höchste Querbeschleunigung (m/s²) */
  grip?: number;
  /** Steifigkeit: Schräglauf der Hinterachse je m/s² (rad) */
  hinten?: number;
  vorne?: number;
  /** zusätzlicher Heckwinkel (Übersteuern, rad, + = Heck außen) bzw. zusätzliches Schieben der Vorderräder je Anteil */
  rutschen?: (a: number) => number;
  schieben?: (a: number) => number;
  rauschen?: number;
  /** Messschritte, an denen die Sitzungszeit stehen bleibt, obwohl das Auto weiterfährt */
  verloren?: number[];
  /** ohne gemessene Querbewegung und Steigen (wie vor dem 21.12.) */
  ohneMessung?: boolean;
};

/** Zufall mit fester Folge – Tests bleiben wiederholbar */
function zufall(keim: number) {
  let s = keim >>> 0;
  return () => { s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return s / 4294967296 - 0.5; };
}

export function rundeSimulieren(w: Wahrheit, v: RundenVorgabe, keim = 1): { punkte: Punkt[]; zeit: number; abstand: (a: number) => number } {
  const n = w.laengeM, zuf = zufall(keim), rausch = v.rauschen ?? 1;
  const grip = v.grip ?? 15, LR = 1.3, L = 2.6;
  const auf = (f: Float64Array, s: number) => { const i = Math.floor(s) % n, g = s - Math.floor(s); return f[i] + (f[i + 1 < f.length ? i + 1 : 0] - f[i]) * g; };
  const abstand = (a: number) => v.linie(((a % 1) + 1) % 1, w);
  // Krümmung der Fahrlinie und Kurs gegen die Mitte
  const ab = (s: number) => abstand(s / n);
  const spur = (s: number) => {
    const o = ab(s), o1 = (ab(s + 0.5) - ab(s - 0.5)), k = auf(w.k, s);
    return { o, mal: Math.hypot(1 - k * o, o1), theta: Math.atan2(o1, 1 - k * o) };
  };
  const krL = Float64Array.from({ length: n + 1 }, (_, s) => {
    const a = spur((s - 1 + n) % n), b = spur((s + 1) % n);
    return (auf(w.k, s % n) + (b.theta - a.theta) / 2) / a.mal;
  });
  // Tempo: Kurvengrenze, dann vorwärts beschleunigen und rückwärts bremsen
  const tempo = Float64Array.from(krL, (k) => Math.min(72, Math.sqrt(grip / Math.max(1e-5, Math.abs(k)))));
  for (let r = 0; r < 2; r++) {
    for (let s = 1; s <= n; s++) tempo[s] = Math.min(tempo[s], Math.sqrt(tempo[s - 1] ** 2 + 2 * 5.5));
    tempo[0] = Math.min(tempo[0], tempo[n]);
    for (let s = n - 1; s >= 0; s--) tempo[s] = Math.min(tempo[s], Math.sqrt(tempo[s + 1] ** 2 + 2 * 13));
    tempo[n] = Math.min(tempo[n], tempo[0]);
  }
  const weich = tempo.map((_, i) => { let s = 0; for (let j = -4; j <= 4; j++) s += tempo[(i + j + n) % n]; return s / 9; });
  const punkte: Punkt[] = [];
  let s = 0, t = 0, tGemeldet = 0, schritt = 0;
  const messen = (a: number) => {
    const p = spur(s), vv = auf(weich, s % n), k = auf(krL, s % n), quer = k * vv * vv;
    const steigung = w.z[Math.min(n, Math.floor(s) + 1)] - w.z[Math.floor(s)]; // je Meter der Mitte (waagerecht)
    const waage = vv, dreiD = Math.hypot(waage, (steigung * waage) / p.mal);
    // Schräglauf: Nase zeigt am Limit in die Kurve; Querbewegung + = nach rechts gegenüber der Nase
    const heck = (v.hinten ?? 0.0025) * quer + Math.sign(k) * (v.rutschen?.(a) ?? 0);
    const beta = Math.atan2(LR * k, 1) - heck; // Kurs − Nase
    const vorn = (v.vorne ?? 0.0032) * quer + Math.sign(k) * (v.schieben?.(a) ?? 0);
    const radwinkel = L * k + vorn - heck;
    const kurs = auf(w.h, s % n) + p.theta;
    const brems = vv < auf(weich, (s + 3) % n) ? 0 : 1;
    punkte.push({
      a, t: tGemeldet, v: Math.fround(dreiD + zuf() * 0.004 * rausch), g: brems ? 0 : 1, b: brems ? 0.6 : 0, gang: 3,
      l: -radwinkel * 14 + zuf() * 0.01 * rausch, // iRacing: Lenkung + = links
      r: Math.fround(kurs - beta + zuf() * 0.0006 * rausch),
      ...(v.ohneMessung ? {} : { q: Math.fround(Math.sin(beta) * dreiD + zuf() * 0.02 * rausch), z: Math.fround((steigung * waage) / p.mal + zuf() * 0.04 * rausch) }),
    });
  };
  messen(0);
  while (schritt < 60 * 600) {
    const p = spur(s), ds = auf(weich, s % n) / 60 / p.mal;
    // zweite Stufe für einen genauen Schritt
    const p2 = spur(s + ds / 2), ds2 = auf(weich, (s + ds / 2) % n) / 60 / p2.mal;
    schritt++;
    if (s + ds2 >= n) {
      const f = (n - s) / ds2;
      s = n - 1e-6;
      t += f / 60;
      tGemeldet += f / 60;
      messen(1);
      break;
    }
    s += ds2;
    t += 1 / 60;
    if (!v.verloren?.includes(schritt)) tGemeldet += 1 / 60;
    messen(Math.fround(s / n));
  }
  return { punkte, zeit: t, abstand };
}

/** Eine glaubhafte Rennlinie: außen anbremsen, innen am Scheitel, außen hinaus – aus der geglätteten Krümmung */
export function rennlinie(w: Wahrheit, breit = 4, versatz = 0): (a: number) => number {
  const n = w.laengeM, roh = new Float64Array(n);
  const mittel = (f: ArrayLike<number>, r: number) => Float64Array.from({ length: n }, (_, i) => { let s = 0; for (let j = -r; j <= r; j++) s += f[(i + j + n) % n]; return s / (2 * r + 1); });
  const eng = mittel(w.k, 12), weit = mittel(w.k, 70);
  for (let i = 0; i < n; i++) roh[i] = Math.max(-breit, Math.min(breit, (eng[i] - weit[i] * 1.6) * 420));
  const o = mittel(mittel(roh, 12), 12);
  return (a) => { const s = (((a % 1) + 1) % 1) * n, i = Math.floor(s) % n, g = s - Math.floor(s); return o[i] + (o[(i + 1) % n] - o[i]) * g + versatz; };
}
