// Fahrspur aus Fahrdaten (Fund 21.12., Lédenon: „ich bin ganz rechts am Rand gefahren, angezeigt wird ganz links … man
// möchte sehen, wo man wirklich 1:1 gefahren ist“). iRacing gibt live keine Position heraus. Aber zwei Werte zusammen
// verraten sie: das Tempo (misst den Weg, den das AUTO zurücklegt) und LapDist (zählt die Meter einer festen
// Linie). Diese Zähllinie ist nicht die Mitte des Asphalts, sondern läuft wie eine Rennlinie (Fund 22.12., ideallinie.ts);
// „Mitte“ meint in dieser Datei immer die Zähllinie.
//  * In einer Kurve ist der Weg innen kürzer und außen länger als die Mitte:  Weg = Mitte × (1 − Krümmung × Abstand).
//    Der Vergleich sagt in jeder Kurve, wie viele Meter das Auto neben der Mitte fuhr.
//  * Dazwischen zeigt die Fahrtrichtung (Kompass, ab 21.12. mit gemessenem Schräglauf), wie es zur Seite wanderte.
// Beides zusammen, über alle Runden einer Strecke gemeinsam ausgeglichen, ergibt die Streckenmitte UND die Linie jeder
// Runde – ohne GPS und ohne Telemetrie-Datei. An echten Aufzeichnungen (Monza, Oschersleben, Lime Rock) stimmen Tempo
// und LapDist auf Geraden auf 0,1 ‰ überein.
//
// Koordinaten: x Osten, y Norden (YawNorth ist ein echter Kompass im Uhrzeigersinn – die Karte ist nie gespiegelt).
// Richtungen im Uhrzeigersinn ab Norden, Krümmung > 0 = Rechtskurve, Abstand > 0 = rechts der Mitte.
import { RASTER } from "./analyse.ts";
import type { Punkt } from "./runden.ts";

/** Stützstellen der Rechnung je Runde (doppelt so fein wie das Raster der App) */
const M = RASTER * 2;
/** so weit rechnet die Kette über Start/Ziel hinaus (Anteil einer Runde) */
const UEBER = 0.12;
const RATE = 60; // Messungen je Sekunde
/** Schwerpunkt vor der Hinterachse (m) – nur für Runden ohne gemessenen Schräglauf */
const HINTEN_M = 1.3;

const winkelDiff = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const klemm = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const wrap = (i: number, n: number) => ((i % n) + n) % n;
const median = (w: number[]) => (w.length ? [...w].sort((a, b) => a - b)[Math.floor(w.length / 2)] : NaN);

// ---------------------------------------------------------------- 1. Weg einer Runde aus Tempo und Richtung
type Weg = {
  /** Position je Stützstelle (0 … M), Start = 0/0, nicht geschlossen */
  x: Float64Array; y: Float64Array;
  /** Anteil des Schräglaufs, der sich mit dem Beiwert der Hinterachse ändert (nur ohne Messung) */
  dx: Float64Array; dy: Float64Array;
  z: Float64Array | null;
  /** Querbeschleunigung (m/s², + = Rechtskurve) */
  quer: Float64Array;
  gemessen: boolean;
};

/** Ist die Runde brauchbar? Durchgehend gefahren, mit Fahrtrichtung, von Linie zu Linie */
export function brauchbar(p: readonly Punkt[]): boolean {
  if (p.length < 400 || p[0].a > 0.01 || p[p.length - 1].a < 0.99) return false;
  for (let i = 0; i < p.length; i++) {
    const q = p[i];
    if (!Number.isFinite(q.r) || !Number.isFinite(q.v) || !Number.isFinite(q.t) || q.v < 3) return false;
    if (i && (q.a <= p[i - 1].a || q.a - p[i - 1].a > 0.02 || q.t < p[i - 1].t)) return false;
  }
  return true;
}

/**
 * Gemessener Schräglauf vorhanden (Querbewegung q, + = nach rechts)? 0 = nein, sonst das Vorzeichen. Geprüft am
 * Verhalten: Schräglauf = A · Krümmung + B · Querbeschleunigung. A ist der Abstand zur Hinterachse (rund +1,3 m,
 * überwiegt in langsamen Kurven), B das Nachgeben der Hinterreifen (leicht negativ, überwiegt in schnellen).
 */
export function querVorzeichen(p: readonly Punkt[]): 1 | -1 | 0 {
  let da = 0, kk = 0, ka = 0, aa = 0, ky = 0, ay = 0;
  for (let i = 3; i < p.length - 3; i++) {
    const q = p[i].q;
    if (q == null || !Number.isFinite(q)) continue;
    da++;
    const dt = p[i + 3].t - p[i - 3].t, v = p[i].v;
    if (!(dt > 0.02) || v < 8) continue;
    const gier = winkelDiff(p[i - 3].r, p[i + 3].r) / dt, k = gier / v, a = gier * v, y = q / v;
    if (Math.abs(a) < 3 || Math.abs(a) > 45 || Math.abs(y) > 0.12) continue; // nur saubere Kurvenfahrt
    kk += k * k; ka += k * a; aa += a * a; ky += k * y; ay += a * y;
  }
  if (da < p.length * 0.8) return 0;
  const det = kk * aa - ka * ka;
  if (!(det > 1e-9)) return 1;
  const A = (ky * aa - ay * ka) / det, B = (ay * kk - ky * ka) / det;
  const passt = (s: number) => ((s * A - 1.3) / 0.6) ** 2 + ((s * B + 0.002) / 0.0015) ** 2;
  return passt(-1) < passt(1) ? -1 : 1;
}
function wegBauen(p: readonly Punkt[], laengeM: number): Weg {
  const n = p.length;
  const x = new Float64Array(n), y = new Float64Array(n), dx = new Float64Array(n), dy = new Float64Array(n), z = new Float64Array(n), quer = new Float64Array(n);
  const vz = querVorzeichen(p);
  const mitHoehe = p.every((q) => q.z != null && Number.isFinite(q.z));
  // Kurs = Nase + Schräglauf; ohne Messung: Hinterachse läuft in Fahrtrichtung, plus Beiwert × Querbeschleunigung
  const kurs = new Float64Array(n), beiwert = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = p[Math.max(0, i - 3)], b = p[Math.min(n - 1, i + 3)], v = Math.max(5, p[i].v);
    const gier = b.t > a.t ? winkelDiff(a.r, b.r) / (b.t - a.t) : 0;
    quer[i] = klemm(gier * v, -60, 60);
    if (vz) kurs[i] = p[i].r + Math.asin(klemm((vz * (p[i].q as number)) / v, -0.95, 0.95));
    else {
      kurs[i] = p[i].r + (HINTEN_M * gier) / v;
      beiwert[i] = -quer[i];
    }
  }
  for (let i = 1; i < n; i++) {
    const v = (p[i].v + p[i - 1].v) / 2;
    let dt = p[i].t - p[i - 1].t;
    // Verlorener Messschritt: die Zeit der Sitzung bleibt stehen, das Auto fährt aber weiter (oder umgekehrt) – an den
    // Metern der Strecke zu sehen. Sonst fehlt dort gut ein Meter Weg.
    const soll = ((p[i].a - p[i - 1].a) * laengeM) / v;
    const schritte = Math.round((soll - dt) * RATE);
    if (schritte && Math.abs(soll - dt) * RATE > Math.max(0.5, 0.2 * dt * RATE)) dt = Math.max(0, dt + schritte / RATE);
    const steig = mitHoehe ? ((p[i].z as number) + (p[i - 1].z as number)) / 2 : 0;
    const w = Math.sqrt(Math.max(0, v * v - steig * steig)) * dt;
    const h = kurs[i - 1] + winkelDiff(kurs[i - 1], kurs[i]) / 2, sn = Math.sin(h), cs = Math.cos(h), k = (beiwert[i] + beiwert[i - 1]) / 2;
    x[i] = x[i - 1] + w * sn;
    y[i] = y[i - 1] + w * cs;
    dx[i] = dx[i - 1] + w * cs * k; // Ableitung nach dem Beiwert
    dy[i] = dy[i - 1] - w * sn * k;
    z[i] = z[i - 1] + steig * dt;
  }
  const auf = (w: ArrayLike<number>) => {
    const o = new Float64Array(M + 1);
    let j = 0;
    for (let i = 0; i <= M; i++) {
      const a = i / M;
      while (j < n - 2 && p[j + 1].a < a) j++;
      const f = klemm((a - p[j].a) / (p[j + 1].a - p[j].a), -1, 2);
      o[i] = w[j] + (w[j + 1] - w[j]) * f;
    }
    return o;
  };
  return { x: auf(x), y: auf(y), dx: auf(dx), dy: auf(dy), z: mitHoehe ? auf(z) : null, quer: auf(quer), gemessen: vz !== 0 };
}

// ---------------------------------------------------------------- 2. Bandmatrix (Cholesky)
/** Löst A·x = b für eine symmetrische Bandmatrix (untere Hälfte, je Zeile b+1 Werte: Diagonale, 1. Nebenlinie …) */
function bandLoesen(A: Float64Array, b: Float64Array, breite: number): Float64Array {
  const n = b.length, W = breite + 1, x = Float64Array.from(b);
  for (let i = 0; i < n; i++) {
    for (let j = Math.max(0, i - breite); j <= i; j++) {
      let s = A[i * W + (i - j)];
      for (let k = Math.max(0, i - breite); k < j; k++) s -= A[i * W + (i - k)] * A[j * W + (j - k)];
      A[i * W + (i - j)] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / A[j * W];
    }
  }
  for (let i = 0; i < n; i++) {
    let s = x[i];
    for (let k = Math.max(0, i - breite); k < i; k++) s -= A[i * W + (i - k)] * x[k];
    x[i] = s / A[i * W];
  }
  for (let i = n - 1; i >= 0; i--) {
    let s = x[i];
    for (let k = i + 1; k <= Math.min(n - 1, i + breite); k++) s -= A[k * W + (k - i)] * x[k];
    x[i] = s / A[i * W];
  }
  return x;
}

// ---------------------------------------------------------------- 3. Streckenmitte aus dem Mittel aller Runden
type Streuung = { t: number; r: Float64Array; h: number };

/**
 * Mitte (Richtung h je Knoten) und Abstand n der mittleren Runde. Je Stück der Länge ds gilt:
 *   Weg des Autos = ds · T + n₂ · R₂ − n₁ · R₁     (T Richtung der Mitte, R nach rechts)
 * In Richtung T steckt der Kurven-Effekt (kürzer/länger), in Richtung R das Wandern zur Seite. Dazu: die Mitte ändert
 * ihre Krümmung ruhig. Gelöst mit Gauß-Newton; die Mitteilung aller Runden ist erlaubt, weil die Gleichung in Weg und
 * Abstand linear ist.
 */
function mitteLoesen(DX: Float64Array, DY: Float64Array, ds: number, st: Streuung): { h: Float64Array; n: Float64Array } {
  const u = Math.round(M * UEBER), K = M + 2 * u; // Stücke der Kette
  const naht = new Set([u - 1, u + M - 1]); // Start/Ziel: dort darf der Abstand springen (Runde beginnt anders, als sie endet)
  const h = new Float64Array(K + 1), n = new Float64Array(K + 1);
  const dX = new Float64Array(K), dY = new Float64Array(K), sr = new Float64Array(K);
  for (let i = 0; i < K; i++) { const k = wrap(i - u, M); dX[i] = DX[k]; dY[i] = DY[k]; sr[i] = naht.has(i) ? 100 : st.r[k]; }
  // Startwert: Richtung der mittleren Runde, geglättet
  const roh = new Float64Array(K);
  roh[0] = Math.atan2(dX[0], dY[0]);
  for (let i = 1; i < K; i++) roh[i] = roh[i - 1] + winkelDiff(roh[i - 1], Math.atan2(dX[i], dY[i]));
  const g = Math.max(1, Math.round(6 / ds));
  for (let i = 0; i <= K; i++) {
    let s = 0, z = 0;
    for (let k = -g; k < g; k++) { const j = i + k; if (j >= 0 && j < K) { s += roh[j]; z++; } }
    h[i] = s / z;
  }
  const B = 4, W = B + 1, N = 2 * (K + 1);
  const aufstellen = (st_t: number, mitte: number, A: Float64Array | null, b: Float64Array | null): number => {
    let kosten = 0;
    const zeile = (idx: number[], wert: number[], rest: number) => {
      kosten += rest * rest;
      if (!A || !b) return;
      for (let p = 0; p < idx.length; p++) {
        b[idx[p]] -= wert[p] * rest;
        for (let q = 0; q < idx.length; q++) if (idx[q] <= idx[p]) A[idx[p] * W + (idx[p] - idx[q])] += wert[p] * wert[q];
      }
    };
    const wt = 1 / st_t, wh = 1 / st.h;
    for (let i = 0; i < K; i++) {
      const m = (h[i] + h[i + 1]) / 2, f = (h[i + 1] - h[i]) / 2, sm = Math.sin(m), cm = Math.cos(m);
      const dt = dX[i] * sm + dY[i] * cm, dr = dX[i] * cm - dY[i] * sm, sf = Math.sin(f), cf = Math.cos(f);
      const sum = n[i] + n[i + 1], diff = n[i + 1] - n[i], idx = [2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 3], wr = 1 / sr[i];
      zeile(idx, [(dr / 2 - (sum * cf) / 2 - (ds * f) / 6) * wt, sf * wt, (dr / 2 + (sum * cf) / 2 + (ds * f) / 6) * wt, sf * wt], (dt - ds * (1 - (f * f) / 6) + sum * sf) * wt);
      zeile(idx, [(-dt / 2 - (diff * sf) / 2) * wr, cf * wr, (-dt / 2 + (diff * sf) / 2) * wr, -cf * wr], (dr - diff * cf) * wr);
      if (i) zeile([2 * i - 2, 2 * i, 2 * i + 2], [wh, -2 * wh, wh], (h[i - 1] - 2 * h[i] + h[i + 1]) * wh);
    }
    for (let i = 0; i <= K; i++) zeile([2 * i + 1], [1 / mitte], n[i] / mitte); // schwach zur Mitte (nur gegen Weglaufen)
    return kosten;
  };
  // Erst nahe der Mitte und mit schwach gewichtetem Kurven-Effekt, dann scharf – sonst bleibt die Rechnung an
  // Kurveneingängen hängen (an simulierten Runden mit bekannter Linie abgestimmt)
  for (const [mal, laeufe, mitte] of [[8, 8, 4.5], [2, 8, 12], [1, 40, 30]] as const) {
    let kosten = aufstellen(st.t * mal, mitte, null, null);
    for (let lauf = 0; lauf < laeufe; lauf++) {
      const A = new Float64Array(N * W), b = new Float64Array(N);
      aufstellen(st.t * mal, mitte, A, b);
      for (let i = 0; i < N; i++) A[i * W] += 1e-9;
      const d = bandLoesen(A, b, B), h0 = h.slice(), n0 = n.slice();
      let weite = 1, neu = Infinity;
      for (; weite > 0.02; weite /= 2) {
        for (let i = 0; i <= K; i++) { h[i] = h0[i] + weite * klemm(d[2 * i], -0.3, 0.3); n[i] = n0[i] + weite * klemm(d[2 * i + 1], -8, 8); }
        neu = aufstellen(st.t * mal, mitte, null, null);
        if (neu < kosten) break;
      }
      if (!(neu < kosten)) { h.set(h0); n.set(n0); break; }
      const fertig = neu > kosten * (1 - 1e-5);
      kosten = neu;
      if (fertig) break;
    }
  }
  // Mitte der Kette = eine Runde; an Start/Ziel beide Enden mitteln
  const hh = new Float64Array(M + 1), nn = new Float64Array(M + 1);
  for (let i = 0; i <= M; i++) { hh[i] = h[i + u]; nn[i] = n[i + u]; }
  const rund = Math.round((hh[M] - hh[0]) / (2 * Math.PI)) * 2 * Math.PI;
  const versatz = (hh[M] - hh[0] - rund) / 2;
  hh[0] += versatz;
  hh[M] -= versatz;
  return { h: hh, n: nn };
}

// ---------------------------------------------------------------- 4. Linie einer Runde neben einer bekannten Mitte
/** Abstand zur Mitte (+ = rechts) je Knoten. Ausreißer (Messlücke) verlieren in zwei Nachläufen ihr Gewicht. */
function abstandLoesen(X: Float64Array, Y: Float64Array, h: Float64Array, s: Float64Array, st: Streuung): { n: Float64Array; rest: number } {
  const K = h.length - 1;
  let n: Float64Array = new Float64Array(K + 1);
  const gt = new Float64Array(K).fill(1);
  let rest = 0;
  for (let lauf = 0; lauf < 3; lauf++) {
    const A = new Float64Array((K + 1) * 2), b = new Float64Array(K + 1);
    const restT = new Float64Array(K);
    for (let i = 0; i < K; i++) {
      const m = (h[i] + h[i + 1]) / 2, f = (h[i + 1] - h[i]) / 2, sn = Math.sin(m), cs = Math.cos(m), dX = X[i + 1] - X[i], dY = Y[i + 1] - Y[i], ds = s[i + 1] - s[i];
      const zt = ds - (dX * sn + dY * cs), zr = dX * cs - dY * sn, sf = Math.sin(f), cf = Math.cos(f); // ds = Sehne der Mitte
      const wt = gt[i] / (st.t * st.t), wr = 1 / (st.r[i % st.r.length] ** 2);
      // (n1 + n2)·sin f = zt   und   (n2 − n1)·cos f = zr
      A[i * 2] += wt * sf * sf + wr * cf * cf;
      A[(i + 1) * 2] += wt * sf * sf + wr * cf * cf;
      A[(i + 1) * 2 + 1] += wt * sf * sf - wr * cf * cf;
      b[i] += wt * sf * zt - wr * cf * zr;
      b[i + 1] += wt * sf * zt + wr * cf * zr;
      restT[i] = zt - (n[i] + n[i + 1]) * sf;
    }
    for (let i = 0; i <= K; i++) A[i * 2] += 1 / 900;
    n = bandLoesen(A, b, 1);
    rest = 0;
    for (let i = 0; i < K; i++) {
      const f = (h[i + 1] - h[i]) / 2, m = (h[i] + h[i + 1]) / 2;
      const zt = s[i + 1] - s[i] - ((X[i + 1] - X[i]) * Math.sin(m) + (Y[i + 1] - Y[i]) * Math.cos(m));
      const e = Math.abs(zt - (n[i] + n[i + 1]) * Math.sin(f)) / st.t;
      rest += Math.min(25, e * e);
      gt[i] = 1 / (1 + (e / 4) ** 2);
    }
  }
  return { n, rest: Math.sqrt(rest / K) };
}

// ---------------------------------------------------------------- 5. Alles zusammen
export type Fahrspur = {
  /** Streckenmitte auf dem Raster (RASTER+1 Punkte): Osten, Norden, Höhe (nur Unterschiede; 0, wenn nicht gemessen) */
  x: Float64Array; y: Float64Array; z: Float64Array;
  mitHoehe: boolean;
  /** je Runde (Reihenfolge der Eingabe): Abstand zur Mitte auf dem Raster; null = Runde nicht brauchbar */
  abstaende: Array<Float64Array | null>;
  /** wie viele Runden in die Mitte eingeflossen sind und wie viele davon mit gemessenem Schräglauf */
  runden: number; gemessen: number;
  /** Schlussfehler der Mitte in Metern (Maß für die Güte) */
  schluss: number;
};

/** Streuung je Stück: mit gemessenem Schräglauf ist die Richtung viel genauer als mit dem Modell */
function streuung(ds: number, quer: Float64Array, gemessen: boolean, hoehe: boolean): Streuung {
  const w = Math.sqrt(ds * 50); // Fehler hängen über etwa 50 m zusammen
  return {
    t: Math.hypot(0.002, w * (hoehe ? 1.5e-4 : 8e-4)),
    r: Float64Array.from({ length: M }, (_, i) => w * (gemessen ? 0.002 : 0.003 + 0.006 * Math.min(1.5, Math.abs(quer[i]) / 15))),
    h: 5e-4 * ds * ds,
  };
}

/** Schräglauf-Beiwert, der die Runden am besten schließt (nur ohne Messung): die Runde muss in Längsrichtung aufgehen,
 *  quer darf sie anders enden, als sie begann. Mittlerer Wert der Runden – ein Dreher verfälscht ihn nicht. */
function beiwertFinden(wege: Weg[]): number {
  const je = wege.filter((w) => !w.gemessen).map((w) => {
    let zz = 1 / 0.0015 ** 2, zn = 0.0015 / 0.0015 ** 2; // Vorwissen: 0,0015 ± 0,0015 rad je m/s²
    const h = Math.atan2(w.x[20] + (w.x[M] - w.x[M - 20]), w.y[20] + (w.y[M] - w.y[M - 20]));
    for (const [ax, ay, g] of [[Math.sin(h), Math.cos(h), 1 / 0.8 ** 2], [Math.cos(h), -Math.sin(h), 1 / 5 ** 2]] as const) {
      const e0 = w.x[M] * ax + w.y[M] * ay, e1 = w.dx[M] * ax + w.dy[M] * ay;
      zz += g * e1 * e1;
      zn -= g * e1 * e0;
    }
    return klemm(zn / zz, 0, 0.005);
  });
  return je.length ? median(je) : 0;
}

/** Steigung auf Geraden aus dem Überschuss des Wegs gegenüber der Mitte (LapDist zählt waagerecht) – nur ohne Höhe */
function steigungsFaktor(DX: Float64Array, DY: Float64Array, ds: number): Float64Array {
  const g = Math.max(2, Math.round(30 / ds)), f = new Float64Array(M).fill(NaN);
  const h = new Float64Array(M + 1), w = new Float64Array(M + 1);
  for (let i = 0; i < M; i++) {
    h[i + 1] = h[i] + winkelDiff(Math.atan2(DX[wrap(i - 1, M)], DY[wrap(i - 1, M)]), Math.atan2(DX[i], DY[i]));
    w[i + 1] = w[i] + Math.hypot(DX[i], DY[i]);
  }
  for (let i = g; i < M - g; i++) {
    const dreh = Math.abs(h[i + g] - h[i - g]);
    if (dreh * 4 < 2 * g * ds * 6e-4) f[i] = klemm((w[i + g] - w[i - g]) / (2 * g * ds) - 1, 0, 0.01); // 4 m daneben < 0,6 ‰
  }
  const bekannt = [...f.keys()].filter((i) => Number.isFinite(f[i]));
  if (!bekannt.length) return f.fill(0);
  for (let k = 0; k < bekannt.length; k++) {
    const a = bekannt[k], b = bekannt[(k + 1) % bekannt.length], l = wrap(b - a, M) || M;
    for (let d = 1; d < l; d++) f[wrap(a + d, M)] = f[a] + ((f[b] - f[a]) * d) / l;
  }
  return f;
}

const aufRaster = (w: ArrayLike<number>) => Float64Array.from({ length: RASTER + 1 }, (_, i) => w[i * 2]);

/**
 * Streckenmitte und Fahrlinien aus den Messpunkten der Runden (eine Strecke, beliebige Autos). laengeM = Länge der
 * Streckenmitte. null, wenn keine Runde brauchbar ist oder die Rechnung nicht aufgeht.
 */
export function fahrspurBerechnen(runden: ReadonlyArray<readonly Punkt[]>, laengeM: number): Fahrspur | null {
  if (!(laengeM > 300 && laengeM < 40_000)) return null;
  const wege = runden.map((p) => (brauchbar(p) ? wegBauen(p, laengeM) : null));
  let auswahl = wege.flatMap((w, i) => (w ? [i] : []));
  // Sobald genug Runden mit gemessenem Schräglauf da sind, bestimmen nur sie die Mitte
  const mitMessung = auswahl.filter((i) => wege[i]!.gemessen);
  if (mitMessung.length >= 2) auswahl = mitMessung;
  if (!auswahl.length) return null;
  const ds = laengeM / M;

  const rechnen = (liste: number[]) => {
    const DX = new Float64Array(M), DY = new Float64Array(M), quer = new Float64Array(M);
    for (const i of liste) {
      const w = wege[i]!;
      for (let j = 0; j < M; j++) {
        DX[j] += (w.x[j + 1] - w.x[j]) / liste.length;
        DY[j] += (w.y[j + 1] - w.y[j]) / liste.length;
        quer[j] += Math.abs(w.quer[j]) / liste.length;
      }
    }
    const hoehe = liste.every((i) => wege[i]!.z);
    const steig = hoehe ? new Float64Array(M) : steigungsFaktor(DX, DY, ds);
    for (let j = 0; j < M; j++) { DX[j] /= 1 + steig[j]; DY[j] /= 1 + steig[j]; }
    const gemessen = liste.every((i) => wege[i]!.gemessen);
    const { h } = mitteLoesen(DX, DY, ds, streuung(ds, quer, gemessen, hoehe));
    return { h, steig, hoehe };
  };
  const sehnen = (h: Float64Array) => {
    const s = new Float64Array(M + 1);
    for (let i = 0; i < M; i++) s[i + 1] = s[i] + ds * (1 - ((h[i + 1] - h[i]) / 2) ** 2 / 6);
    return s;
  };
  // Schräglauf ohne Messung: Beiwert aus den Runden der Mitte, immer vom Weg ohne Schräglauf aus (auch nach dem Aussortieren)
  const roh = wege.map((w) => (w && !w.gemessen ? { x: w.x.slice(), y: w.y.slice() } : null));
  const neuRechnen = (liste: number[]) => {
    wege.forEach((w, i) => { const r = roh[i]; if (w && r) { w.x.set(r.x); w.y.set(r.y); } });
    const k = beiwertFinden(liste.map((i) => wege[i]!));
    for (const w of wege) if (w && !w.gemessen) for (let i = 0; i <= M; i++) { w.x[i] += k * w.dx[i]; w.y[i] += k * w.dy[i]; }
    return rechnen(liste);
  };
  let e = neuRechnen(auswahl);
  const alleLinien = (e2: typeof e) => {
    const s = sehnen(e2.h);
    return wege.map((w) => {
      if (!w) return null;
      const X = new Float64Array(M + 1), Y = new Float64Array(M + 1);
      for (let i = 0; i < M; i++) {
        const f = 1 + (w.z ? 0 : e2.steig[i]);
        X[i + 1] = X[i] + (w.x[i + 1] - w.x[i]) / f;
        Y[i + 1] = Y[i] + (w.y[i + 1] - w.y[i]) / f;
      }
      return abstandLoesen(X, Y, e2.h, s, streuung(ds, w.quer, w.gemessen, !!w.z));
    });
  };
  let linien = alleLinien(e);
  // Runden, die nicht zu den anderen passen (Dreher, Messfehler), fliegen aus der Mitte – einmal neu rechnen
  if (auswahl.length >= 3) {
    const mitte = median(auswahl.map((i) => linien[i]!.rest));
    const gut = auswahl.filter((i) => linien[i]!.rest <= mitte * 1.6 + 0.2 && linien[i]!.n.every((v) => Math.abs(v) < 20));
    if (gut.length >= 2 && gut.length < auswahl.length) {
      auswahl = gut;
      e = neuRechnen(gut);
      linien = alleLinien(e);
    }
  }
  // Mitte aufsummieren und schließen
  const x = new Float64Array(M + 1), y = new Float64Array(M + 1), s = sehnen(e.h);
  for (let i = 0; i < M; i++) {
    const m = (e.h[i] + e.h[i + 1]) / 2, w = s[i + 1] - s[i];
    x[i + 1] = x[i] + w * Math.sin(m);
    y[i + 1] = y[i] + w * Math.cos(m);
  }
  const schluss = Math.hypot(x[M], y[M]);
  if (!Number.isFinite(schluss) || schluss > Math.max(25, laengeM * 0.01)) return null;
  const ex = x[M], ey = y[M];
  for (let i = 0; i <= M; i++) { x[i] -= (ex * i) / M; y[i] -= (ey * i) / M; }
  // Höhe: Mittel der Runden, geschlossen
  const z = new Float64Array(M + 1);
  if (e.hoehe) {
    for (const i of auswahl) { const w = wege[i]!.z!; for (let j = 0; j <= M; j++) z[j] += (w[j] - (w[M] * j) / M) / auswahl.length; }
  }
  return {
    x: aufRaster(x), y: aufRaster(y), z: aufRaster(z), mitHoehe: e.hoehe,
    abstaende: linien.map((l) => (l && l.n.every((v) => Number.isFinite(v) && Math.abs(v) < 60) ? aufRaster(l.n) : null)),
    runden: auswahl.length, gemessen: auswahl.filter((i) => wege[i]!.gemessen).length, schluss,
  };
}
