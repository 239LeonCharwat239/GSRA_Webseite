// Echte Bewegung des Autos im 3D (Wunsch 07.12.: „Es wird immer nur ein Auto angezeigt, das richtig gerade fährt. Man
// muss diese Bewegung des Autos, wie es auf der Strecke hatte, auch hinbekommen … dass man das Heck verliert“).
//
// Schwimmwinkel = wohin die Nase zeigt (Gierwinkel „YawNorth“ aus der Telemetrie) minus wohin das Auto fährt (Richtung
// der echten Fahrlinie). Beim Übersteuern zeigt die Nase deutlich in die Kurve hinein, das Heck drängt nach außen.
// Weil Fahrlinie und Gierwinkel aus verschiedenen Quellen stammen (GPS-Linie, ggf. gespiegelt, vs. Kompass), wird
// Vorzeichen und Versatz auf den Geraden abgeglichen – passt das nicht sauber (z. B. nur geschätzte Linie), gibt es
// keinen Schwimmwinkel (null) statt eines erfundenen.
import type { Punkt } from "./runden.ts";

/** offen = Anfang und Ende der Runde liegen nicht an derselben Stelle (szene3d.ts: Pfad) */
export type Linie = { x: ArrayLike<number>; y: ArrayLike<number>; offen?: boolean };

const wrapWinkel = (w: number) => Math.atan2(Math.sin(w), Math.cos(w));
/** größter gezeigter Schwimmwinkel (≈ 34°) – darüber ist es ein Dreher, kein Fahren mehr */
export const SCHWIMM_MAX = 0.6;

/** Fahrtrichtung der Linie an einem Anteil 0…1 (Bogenmaß, im Uhrzeigersinn ab +y, wie die 3D-Szene) */
export function linienRichtung(l: Linie, anteil: number, fenster = 2): number {
  const n = l.x.length - 1;
  const w = (i: number) => (l.offen ? Math.max(0, Math.min(n, i)) : ((i % n) + n) % n);
  const i = Math.round(anteil * n);
  return Math.atan2(l.x[w(i + fenster)] - l.x[w(i - fenster)], l.y[w(i + fenster)] - l.y[w(i - fenster)]);
}

/**
 * Schwimmwinkel je Raster-Stelle 0…raster (Bogenmaß, + = Nase rechts von der Fahrtrichtung, im Uhrzeigersinn wie die
 * Richtung der Szene). null = nicht bestimmbar (keine Richtung in den Daten, Linie passt nicht zum Gierwinkel).
 */
export function schwimmwinkel(punkte: readonly Punkt[], linie: Linie, raster: number, fenster = 2): Float32Array | null {
  const p = punkte.filter((q) => Number.isFinite(q.r) && Number.isFinite(q.a) && q.a >= 0 && q.a <= 1);
  if (p.length < 50 || linie.x.length < 20) return null;
  const kurs = p.map((q) => linienRichtung(linie, q.a, fenster));
  // Geraden: wenig Lenkung, gutes Tempo – dort zeigt die Nase in Fahrtrichtung
  const gerade = p.map((q, i) => ({ q, i })).filter(({ q }) => Math.abs(q.l) < 0.06 && q.v > 15);
  if (gerade.length < 20) return null;
  let beste: { s: number; o: number; rest: number } | null = null;
  for (const s of [1, -1]) {
    let sx = 0, sy = 0;
    for (const { q, i } of gerade) { const d = kurs[i] - s * q.r; sx += Math.sin(d); sy += Math.cos(d); }
    const o = Math.atan2(sx, sy);
    const reste = gerade.map(({ q, i }) => Math.abs(wrapWinkel(kurs[i] - s * q.r - o))).sort((a, b) => a - b);
    const rest = reste[Math.floor(reste.length / 2)];
    if (!beste || rest < beste.rest) beste = { s, o, rest };
  }
  // Median-Abweichung auf den Geraden über ~3,5°: Linie und Gierwinkel gehören nicht zusammen
  if (!beste || beste.rest > 0.06) return null;
  const roh = p.map((q, i) => ({ a: q.a, b: Math.max(-SCHWIMM_MAX, Math.min(SCHWIMM_MAX, wrapWinkel(beste!.s * q.r + beste!.o - kurs[i]))) }));
  // auf das Raster legen (lineare Mischung), dann leicht glätten (±2 Stellen), damit nichts zittert
  const aus = new Float32Array(raster + 1);
  let j = 0;
  for (let i = 0; i <= raster; i++) {
    const a = i / raster;
    while (j < roh.length - 2 && roh[j + 1].a < a) j++;
    const x = roh[j], y = roh[Math.min(roh.length - 1, j + 1)];
    const f = y.a > x.a ? Math.max(0, Math.min(1, (a - x.a) / (y.a - x.a))) : 0;
    aus[i] = x.b + (y.b - x.b) * f;
  }
  const glatt = new Float32Array(raster + 1);
  for (let i = 0; i <= raster; i++) {
    let s = 0, n = 0;
    for (let k = -2; k <= 2; k++) { const m = i + k; if (m >= 0 && m <= raster) { s += aus[m]; n++; } }
    glatt[i] = s / n;
  }
  return glatt;
}

/** Aufbau-Bewegung (nur fürs Auge): Rollen aus der Kurvenkraft, Nicken aus Bremse und Gas. Bogenmaß.
 *  quer = Querbeschleunigung in g (+ = Rechtskurve), bremse/gas 0…1 */
export function aufbau(quer: number, bremse: number, gas: number): { rollen: number; nicken: number } {
  const q = Number.isFinite(quer) ? Math.max(-3, Math.min(3, quer)) : 0;
  const b = Number.isFinite(bremse) ? Math.max(0, Math.min(1, bremse)) : 0;
  const g = Number.isFinite(gas) ? Math.max(0, Math.min(1, gas)) : 0;
  // ~1,4° je g zur Kurvenaußenseite; Bremsen taucht die Nase ein (bis ~1,3°), Gas hebt sie leicht (~0,4°)
  return { rollen: -0.025 * q, nicken: -0.022 * b + 0.007 * g * (1 - b) };
}
