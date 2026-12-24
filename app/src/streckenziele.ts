// Streckenziele (Wunsch 24.12.: „ich fahre auf einer Strecke und er sagt: deine Runde ist die und die – wenn du dich um
// 2 Zehntel verbesserst, gibt es dort etwas dafür“; Pole-Abo): je Strecke, Auto und Nässe vier Ziele, die zu DIR passen, weil
// sie von deinen eigenen ersten Runden ausgehen – nicht von einer fremden Traumzeit:
//   • Zeit:        jede Stufe 0,2 % schneller als deine Ausgangszeit (rund 2 Zehntel auf 100 Sekunden), ab Stufe 7 je 0,1 %
//   • Konstanz:    5 Runden am Stück in einem immer engeren Fenster (auf sehr langen Strecken 3 Runden)
//   • Sauberkeit:  immer mehr gültige Runden am Stück
//   • Erfahrung:   gültige Runden insgesamt
// Medaille der Strecke = die Stufe, die ALLE vier Ziele erreicht haben. So ist immer klar, was für Silber oder Gold noch fehlt.
// Alles folgt nur aus dem Fahrtenbuch, nichts wird zusätzlich gespeichert. Reine Rechnung – getestet in tests/app.test.ts.

import { ANFANG_RUNDEN, ausgangszeiten, paarung, type Buch } from "./fahrtenbuch.ts";
import type { Fahrbahn } from "./naesse.ts";

export const MEDAILLEN = ["Noch keine", "Bronze", "Silber", "Gold", "Platin", "Diamant", "Meister"] as const;
export const GOLD = 3;
export type ZielArt = "zeit" | "konstanz" | "sauber" | "erfahrung";
export const ZIEL_NAME: Record<ZielArt, string> = { zeit: "Zeit", konstanz: "Konstanz", sauber: "Sauberkeit", erfahrung: "Erfahrung" };
const STUFEN = 6;

const aufHundertstel = (s: number) => Math.floor(s * 100 + 1e-6) / 100;
/** Zeitziel der Stufe n (ab 1) aus der Ausgangszeit */
export const zeitZiel = (anfang: number, n: number): number => aufHundertstel(anfang * (1 - 0.002 * Math.min(n, STUFEN) - 0.001 * Math.max(0, n - STUFEN)));
/** Fenster in Sekunden für Konstanz: Anteile der Rundenzeit, auf 0,05 s gerundet */
export const konstanzZiel = (anfang: number, n: number): number => Math.max(0.1, Math.round(anfang * [1.2, 0.8, 0.55, 0.4, 0.28, 0.2][n - 1]! / 100 * 20) / 20);
/** so viele Runden am Stück zählen für die Konstanz */
export const konstanzRunden = (anfang: number) => (anfang > 240 ? 3 : 5);
// kurze Runden (unter 75 s), normale, sehr lange (über 4 Minuten)
const laenge = (anfang: number): 0 | 1 | 2 => (anfang < 75 ? 0 : anfang > 240 ? 2 : 1);
const SAUBER = [[5, 10, 20, 35, 50, 75], [3, 6, 10, 15, 25, 35], [2, 3, 4, 6, 8, 12]] as const;
const ERFAHRUNG = [[20, 50, 100, 200, 400, 800], [10, 25, 60, 125, 250, 500], [5, 10, 20, 40, 80, 150]] as const;

export type Ziel = {
  art: ZielArt;
  /** erreichte Stufen */
  stufe: number;
  /** Zielwert der nächsten Stufe (Sekunden oder Runden); null = alles geschafft */
  ziel: number | null;
  /** dein bester Wert bisher; null = noch keiner */
  wert: number | null;
  /** Weg zur nächsten Stufe 0…1 */
  anteil: number;
};
export type StreckenStand = {
  schluessel: string; strecke: string; auto: string; naesse: Fahrbahn;
  runden: number; zuletzt: number;
  /** Ausgangszeit (beste der ersten fünf gültigen Runden); null = noch nicht genug Runden */
  anfang: number | null;
  beste: number;
  medaille: number;
  ziele: Record<ZielArt, Ziel>;
};
export type Erreicht = { schluessel: string; art: ZielArt | "medaille"; stufe: number; d: number };

type Lauf = { strecke: string; auto: string; naesse: Fahrbahn; anfang: number | null; runden: number; zuletzt: number; beste: number; fenster: number[]; enge: number | null; reihe: number; laengste: number; stufen: Record<ZielArt, number>; medaille: number };

/** Alle Strecken mit ihren Zielen (zuletzt gefahrene zuerst) und wann welche Stufe geschafft wurde */
export function streckenziele(b: Buch): { staende: StreckenStand[]; erreicht: Erreicht[] } {
  const anfaenge = ausgangszeiten(b), alle = new Map<string, Lauf>(), erreicht: Erreicht[] = [];
  let davor: Buch["runden"][number] | null = null;
  for (const r of b.runden) {
    const fort = davor && davor.strecke === r.strecke && davor.auto === r.auto && r.nr === davor.nr + 1 && r.d - davor.d <= 3_600_000;
    const wechsel = davor?.naesse !== r.naesse;
    davor = r;
    const k = paarung(r);
    let l = alle.get(k);
    if (!l) {
      if (!r.gueltig) continue;
      alle.set(k, (l = { strecke: r.strecke, auto: r.auto, naesse: r.naesse, anfang: anfaenge.get(k) ?? null, runden: 0, zuletzt: 0, beste: Infinity, fenster: [], enge: null, reihe: 0, laengste: 0, stufen: { zeit: 0, konstanz: 0, sauber: 0, erfahrung: 0 }, medaille: 0 }));
    }
    if (!fort || wechsel) { l.fenster = []; l.reihe = 0; }
    if (!r.gueltig) {
      l.fenster = [];
      if (!r.box) l.reihe = 0;
      continue;
    }
    l.runden++;
    l.zuletzt = r.d;
    l.beste = Math.min(l.beste, r.zeit);
    l.laengste = Math.max(l.laengste, ++l.reihe);
    const a = l.anfang;
    if (a == null) continue;
    const n = konstanzRunden(a);
    l.fenster = [...l.fenster, r.zeit].slice(-n);
    if (l.fenster.length === n) l.enge = Math.min(l.enge ?? Infinity, Math.max(...l.fenster) - Math.min(...l.fenster));
    // Zeitziele zählen erst, wenn die Ausgangszeit feststeht
    const schon = l.runden >= ANFANG_RUNDEN || b.anfang[k] != null;
    const dazu = (art: ZielArt, geschafft: (stufe: number) => boolean, hoechstens = STUFEN) => {
      while (l!.stufen[art] < hoechstens && geschafft(l!.stufen[art] + 1)) erreicht.push({ schluessel: k, art, stufe: ++l!.stufen[art], d: r.d });
    };
    if (!schon) continue;
    dazu("zeit", (s) => l!.beste <= zeitZiel(a, s) + 1e-9, 60);
    dazu("konstanz", (s) => l!.enge != null && l!.enge <= konstanzZiel(a, s) + 1e-9);
    dazu("sauber", (s) => l!.laengste >= SAUBER[laenge(a)][s - 1]!);
    dazu("erfahrung", (s) => l!.runden >= ERFAHRUNG[laenge(a)][s - 1]!);
    const m = Math.min(STUFEN, ...Object.values(l.stufen));
    while (l.medaille < m) erreicht.push({ schluessel: k, art: "medaille", stufe: ++l.medaille, d: r.d });
  }
  const staende = [...alle].map(([schluessel, l]): StreckenStand => {
    const a = l.anfang, s = l.stufen, zeit = a == null ? null : zeitZiel(a, s.zeit + 1), i = a == null ? 1 : laenge(a);
    const eng = a == null || s.konstanz >= STUFEN ? null : konstanzZiel(a, s.konstanz + 1);
    const reihe = SAUBER[i][s.sauber] ?? null, menge = a == null ? ANFANG_RUNDEN : ERFAHRUNG[i][s.erfahrung] ?? null;
    // Weg zum Zeitziel: vom letzten Ziel (oder der Ausgangszeit) aus gerechnet
    const von = a == null ? 0 : s.zeit ? zeitZiel(a, s.zeit) : a;
    return {
      schluessel, strecke: l.strecke, auto: l.auto, naesse: l.naesse, runden: l.runden, zuletzt: l.zuletzt, anfang: a, beste: l.beste, medaille: l.medaille,
      ziele: {
        zeit: { art: "zeit", stufe: s.zeit, ziel: zeit, wert: l.beste, anteil: zeit == null ? Math.min(1, l.runden / ANFANG_RUNDEN) : Math.max(0, Math.min(1, (von - l.beste) / Math.max(0.01, von - zeit))) },
        konstanz: { art: "konstanz", stufe: s.konstanz, ziel: eng, wert: l.enge, anteil: s.konstanz >= STUFEN ? 1 : l.enge == null || eng == null ? 0 : Math.min(1, eng / Math.max(0.001, l.enge)) },
        sauber: { art: "sauber", stufe: s.sauber, ziel: reihe, wert: l.laengste, anteil: reihe == null ? 1 : Math.min(1, l.laengste / reihe) },
        erfahrung: { art: "erfahrung", stufe: s.erfahrung, ziel: menge, wert: l.runden, anteil: menge == null ? 1 : Math.min(1, l.runden / menge) },
      },
    };
  }).sort((x, y) => y.zuletzt - x.zuletzt);
  return { staende, erreicht };
}

const zahl = (n: number, stellen = 2) => n.toLocaleString("de-DE", { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
/** Was ist für die nächste Stufe zu tun, und was fehlt noch? */
export function zielSatz(s: StreckenStand, art: ZielArt, zeitText: (s: number) => string): { was: string; stand: string } {
  const z = s.ziele[art];
  if (s.anfang == null) {
    const fehlen = ANFANG_RUNDEN - s.runden;
    if (art === "zeit") return { was: "Dein erstes Zeitziel entsteht nach fünf gültigen Runden", stand: fehlen === 1 ? "noch eine Runde" : `noch ${fehlen} Runden` };
    if (art === "erfahrung") return { was: `${ANFANG_RUNDEN} gültige Runden fahren`, stand: `${s.runden} von ${ANFANG_RUNDEN}` };
    return { was: art === "konstanz" ? "Gleichmäßige Runden am Stück" : "Gültige Runden am Stück", stand: "beginnt nach fünf gültigen Runden" };
  }
  if (z.ziel == null) return { was: "Alle Stufen geschafft", stand: art === "konstanz" ? `bisher ${zahl(z.wert ?? 0)} s` : `${zahl(z.wert ?? 0, 0)} Runden` };
  switch (art) {
    case "zeit": return { was: `Eine Runde in ${kurzeZeit(z.ziel, zeitText)}`, stand: `noch ${zahl(Math.max(0, s.beste - z.ziel))} s` };
    case "konstanz": return { was: `${konstanzRunden(s.anfang)} Runden am Stück innerhalb von ${zahl(z.ziel)} s`, stand: z.wert == null ? "noch keine Serie" : `bisher ${zahl(z.wert)} s` };
    case "sauber": return { was: `${z.ziel} gültige Runden am Stück`, stand: `bisher ${z.wert}` };
    case "erfahrung": return { was: `${zahl(z.ziel, 0)} gültige Runden hier`, stand: `${zahl(z.wert ?? 0, 0)} von ${zahl(z.ziel, 0)}` };
  }
}
/** Zielzeit ohne Tausendstel: „1:48,45“ */
export const kurzeZeit = (s: number, zeitText: (s: number) => string): string => zeitText(s + 1e-6).replace(/(,\d\d)\d$/, "$1");
/** Was für die nächste Medaille noch fehlt: die Ziele, die ihre Stufe noch nicht haben */
export function bisMedaille(s: StreckenStand): { name: string; fehlt: ZielArt[] } | null {
  const n = s.medaille + 1;
  if (n > STUFEN) return null;
  return { name: MEDAILLEN[n]!, fehlt: (Object.keys(s.ziele) as ZielArt[]).filter((a) => s.ziele[a].stufe < n) };
}
