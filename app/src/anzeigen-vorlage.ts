// Die beste Runde als graue Vorlage hinter deinen Pedalen (Wunsch 29.12.: „so leicht gräulich die beste Linie … so hat der Beste
// gebremst“). Rein rechnend: Für jede Stelle der Strecke weiß die Vorlage Zeit, Gas, Bremse, Tempo und – nur bei eigenen Runden,
// geteilte enthalten sie nicht – den Lenkwinkel. Dadurch passt die graue Kurve immer zur Stelle, an der du gerade bist, und kann
// auch zeigen, was gleich kommt.
import type { Punkt } from "./runden.ts";

/** Stützstellen über die Runde: bei 5 km alle 5 Meter */
export const VORLAGE_N = 1000;
export type PedalVorlage = {
  /** „Schnellste Runde“, „Deine Bestzeit“ */
  quelle: string;
  zeit: number;
  /** VORLAGE_N + 1 Werte: Millisekunden seit der Linie, Gas und Bremse in %, Tempo in 0,1 m/s, Lenkwinkel in Zehntelgrad (links positiv) */
  t: number[]; g: number[]; b: number[]; v: number[];
  l: number[] | null;
};

/** Aus den Messpunkten einer ganzen Runde; null, wenn sie zu lückenhaft ist (dann lieber keine Vorlage als eine falsche) */
export function vorlageBauen(punkte: readonly Punkt[], zeit: number, quelle: string): PedalVorlage | null {
  if (punkte.length < 100 || !(zeit > 5) || punkte[0].a > 0.02 || punkte[punkte.length - 1].a < 0.98) return null;
  const aus: PedalVorlage = { quelle, zeit, t: [], g: [], b: [], v: [], l: punkte.every((p) => Number.isFinite(p.l)) ? [] : null };
  let j = 0, groessteLuecke = 0;
  for (let i = 1; i < punkte.length; i++) groessteLuecke = Math.max(groessteLuecke, punkte[i].a - punkte[i - 1].a);
  if (groessteLuecke > 0.02) return null;
  for (let i = 0; i <= VORLAGE_N; i++) {
    const a = i / VORLAGE_N;
    while (j < punkte.length - 2 && punkte[j + 1].a < a) j++;
    const p = punkte[j], q = punkte[j + 1], f = q.a > p.a ? Math.min(1, Math.max(0, (a - p.a) / (q.a - p.a))) : 0, m = (x: number, y: number) => x + (y - x) * f;
    aus.t.push(Math.round(Math.max(i ? aus.t[i - 1] : 0, m(p.t, q.t) * 1000)));
    aus.g.push(Math.round(m(p.g, q.g) * 100));
    aus.b.push(Math.round(m(p.b, q.b) * 100));
    aus.v.push(Math.round(m(p.v, q.v) * 10));
    aus.l?.push(Math.round((m(p.l, q.l) * 1800) / Math.PI));
  }
  return aus;
}

/** Kommt aus einem anderen Fenster: nur vollständige Zahlenreihen durchlassen */
export function vorlagePruefen(roh: unknown): PedalVorlage | null {
  if (!roh || typeof roh !== "object") return null;
  const o = roh as Record<string, unknown>, reihe = (x: unknown): x is number[] => Array.isArray(x) && x.length === VORLAGE_N + 1 && x.every((w) => typeof w === "number" && Number.isFinite(w));
  if (!reihe(o.t) || !reihe(o.g) || !reihe(o.b) || !reihe(o.v) || typeof o.zeit !== "number") return null;
  return { quelle: String(o.quelle ?? "").slice(0, 60), zeit: o.zeit, t: o.t, g: o.g, b: o.b, v: o.v, l: reihe(o.l) ? o.l : null };
}

const rund = (a: number): number => ((a % 1) + 1) % 1;
/** Wert einer Reihe an einem Streckenanteil (gerade zwischen den Stützstellen) */
export function wertBei(reihe: readonly number[], a: number): number {
  const p = rund(a) * VORLAGE_N, i = Math.min(VORLAGE_N - 1, Math.floor(p)), f = p - i;
  return reihe[i] + (reihe[i + 1] - reihe[i]) * f;
}
/** Wo ist die Vorlage `s` Sekunden nach der Stelle `a`? Über die Ziellinie hinweg */
export function stelleNach(v: PedalVorlage, a: number, s: number): number {
  const ganz = v.t[VORLAGE_N];
  if (!(ganz > 0)) return rund(a);
  let ziel = wertBei(v.t, a) + s * 1000;
  ziel = ((ziel % ganz) + ganz) % ganz;
  let lo = 0, hi = VORLAGE_N;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (v.t[m] <= ziel) lo = m; else hi = m; }
  const d = v.t[hi] - v.t[lo];
  return (lo + (d > 0 ? (ziel - v.t[lo]) / d : 0)) / VORLAGE_N;
}
