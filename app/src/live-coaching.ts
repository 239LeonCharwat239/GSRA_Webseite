// Live-Coaching per Sprache (Wunsch 05.12.): Vor den Kurven, in denen du gegenüber deiner eigenen Referenz (Geist-Runde
// aus deinen besten Abschnitten, sonst deine Bestzeit) am meisten liegen lässt, sagt der Renningenieur einen kurzen Satz –
// rechtzeitig vor dem Bremspunkt, nie mitten in der Kurve davor. Nach der Runde: Hat es geholfen? Nur eigene Daten,
// ohne KI (sofort, keine Kosten). Deutsch und Englisch (wie „Fahr eine Runde mit mir“).
import { zahl, type Befund, type Kurve, type Spur } from "./analyse.ts";
import type { Verhalten } from "./fahrverhalten.ts";
import { AUS_WORT } from "./mitfahren.ts";
import { auf5, tempoAnsage, wegAnsage } from "./einheiten.ts";

export type CoachArt = "spaeter-bremsen" | "sauber-bremsen" | "tempo" | "gas" | "linie" | "untersteuern" | "uebersteuern";
export type CoachHinweis = {
  kurve: Kurve;
  art: CoachArt;
  /** Streckenanteil 0…1: ab hier ansagen (kann vor der Ziellinie liegen, wenn die Kurve direkt danach kommt) */
  ansageBei: number;
  /** Streckenanteil: danach ist es zu spät (der Satz wäre erst nach dem Bremspunkt fertig) */
  spaetestens: number;
  /** Sekunden, die du hier gegenüber der Referenz verloren hast */
  verlust: number;
  de: string;
  en: string;
};
export type CoachOptionen = {
  /** höchstens so viele Kurven je Runde (mehr wird zu viel Gerede) */
  max?: number;
  /** ab diesem Verlust (Sekunden) lohnt ein Hinweis */
  abVerlust?: number;
  /** so viele Sekunden vor dem Bremspunkt ansagen */
  vorlaufS?: number;
  /** spätestens so viele Sekunden vor dem Bremspunkt (Zeit zum Sprechen und Umsetzen) */
  mindestS?: number;
  /** Kurven (nr), in denen dein Bogen enger ist als in deiner schnellsten Runde und du deshalb langsamer bist (haftung.ts) */
  eng?: ReadonlySet<number>;
};

const name = (k: Kurve) => k.name ?? String(k.nr);
const kurveDe = (k: Kurve) => `Kurve ${name(k)}`;
const kurveEn = (k: Kurve) => `Turn ${name(k).replace(/ und /g, " and ").replace(/ bis /g, " to ")}`;

/** Das Auto rutscht: was dagegen hilft */
function rutschSatz(vh: Verhalten, K: string, T: string): { art: CoachArt; de: string; en: string } {
  if (vh.art === "untersteuern") {
    const de = vh.mit === "bremse" ? "Front schiebt, Bremse früher lösen." : vh.mit === "gas" ? "Front schiebt, erst Lenkung öffnen, dann Gas." : "Front schiebt, etwas weniger Tempo rein, weniger Lenkung.";
    const en = vh.mit === "bremse" ? "front washing out, release the brake earlier." : vh.mit === "gas" ? "front washing out, open the wheel before the throttle." : "front washing out, a bit less entry speed, less steering.";
    return { art: "untersteuern", de: `${K}: ${de}`, en: `${T}: ${en}` };
  }
  const de = vh.mit === "bremse" ? "Heck kommt, Bremse sanfter lösen beim Einlenken." : vh.mit === "gas" ? "Heck kommt, Gas gefühlvoller." : "Heck kommt, ruhiger einlenken.";
  const en = vh.mit === "bremse" ? "rear stepping out, release the brake more gently on turn-in." : vh.mit === "gas" ? "rear stepping out, smoother on the throttle." : "rear stepping out, turn in more calmly.";
  return { art: "uebersteuern", de: `${K}: ${de}`, en: `${T}: ${en}` };
}

/** Ein Satz je Kurve: das Wichtigste zuerst (dieselben Schwellen wie im Vergleich, analyse.ts). eng = dein Bogen ist dort enger */
export function coachSatz(b: Befund, vh: Verhalten | undefined, eng = false): { art: CoachArt; de: string; en: string } | null {
  const K = kurveDe(b.kurve), T = kurveEn(b.kurve);
  const bd = b.bremsDiffM, sd = b.scheitelDiffKmh, gd = b.gasDiffM;
  if (bd != null && bd <= -4.5 && sd <= -2.5) {
    return { art: "sauber-bremsen", de: `${K}: etwas früher und sauber bremsen, mehr Tempo durch die Mitte.`, en: `${T}: brake a touch earlier and clean, carry more speed through the middle.` };
  }
  // Rutscht das Auto dort deutlich, in der Referenz aber nicht, wäre „mehr Tempo“ oder „früher aufs Gas“ genau das Falsche
  if (vh?.staerke === "deutlich" && vh.referenz === "nicht") return rutschSatz(vh, K, T);
  if (bd != null && bd >= 4.5) {
    // in kleinen Schritten: die Hälfte des Unterschieds, auf 5 m gerundet, 5 bis 15 m
    const m = Math.min(15, auf5(bd / 2));
    const w = wegAnsage(m);
    return { art: "spaeter-bremsen", de: `${K}: ${w.de} später bremsen.`, en: `${T}: brake ${w.en} later.` };
  }
  if (eng) return { art: "linie", de: `${K}: weiter ausholen, die ganze Breite nutzen.`, en: `${T}: open up the line, use the full width.` };
  if (sd <= -2.5) {
    const kmh = Math.max(2, Math.round(-sd));
    const t = tempoAnsage(kmh);
    return { art: "tempo", de: `${K}: Bremse weich lösen, ${t.de} mehr mitnehmen.`, en: `${T}: ease off the brake, carry ${t.en} more.` };
  }
  if (gd != null && gd >= 8.5) {
    return { art: "gas", de: `${K}: Lenkung öffnen, früher aufs Gas.`, en: `${T}: open the wheel, get on the throttle earlier.` };
  }
  // Fahrverhalten nur, wenn es an der Fahrweise liegt (Referenz an derselben Stelle ruhig) – sonst ist es Auto/Setup
  return vh && vh.referenz !== "auch" ? rutschSatz(vh, K, T) : null;
}

/** Streckenanteil zur Zeit ziel (Sekunden ab Rundenbeginn; negativ = Ende der Runde davor) – zwischen Stützstellen genau */
function anteilBeiZeit(t: Float64Array, ziel: number): number {
  const n = t.length - 1, T = t[n];
  let z = ziel;
  while (z < 0) z += T;
  while (z >= T) z -= T;
  let lo = 0, hi = n;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (t[m] <= z) lo = m; else hi = m;
  }
  const f = t[hi] === t[lo] ? 0 : (z - t[lo]) / (t[hi] - t[lo]);
  return Math.min(1, Math.max(0, (lo + f) / n));
}

/**
 * Coaching-Plan aus dem Vergleich deiner letzten Runde (x) mit der Referenz: die Kurven mit dem größten Verlust, für die es
 * einen klaren Satz gibt, je mit Ansage-Fenster vor DEINEM Bremspunkt. alle = Vergleich.alle (alle Kurven),
 * verhalten = erkanntes Unter-/Übersteuern dieser Runde.
 */
export function coachingPlan(alle: Befund[], verhalten: Verhalten[], x: Spur, opt: CoachOptionen = {}): CoachHinweis[] {
  const { max = 3, abVerlust = 0.05, vorlaufS = 5, mindestS = 3, eng } = opt;
  const n = x.t.length - 1;
  const T = x.t[n];
  if (n < 10 || !(T > 0) || !alle.length) return [];
  // Kurven-Indizes und x liegen auf demselben Raster (vergleichen() mit spur(), analyse.ts)
  const kurven = alle.map((b) => b.kurve);
  const kandidaten = alle
    .filter((b) => b.verlust >= abVerlust && b.kurve.scheitel <= n)
    .sort((a, b) => b.verlust - a.verlust);
  const plan: CoachHinweis[] = [];
  for (const b of kandidaten) {
    if (plan.length >= max) break;
    const satz = coachSatz(b, verhalten.find((v) => v.kurve.nr === b.kurve.nr), eng?.has(b.kurve.nr));
    if (!satz) continue;
    const k = b.kurve;
    // dein Bremspunkt: erste Bremse über 15 % zwischen Kurvenbeginn und Scheitel, sonst der Kurvenbeginn (schnellster Punkt)
    let brems = k.start;
    for (let i = k.start; i <= k.scheitel; i++) if (x.b[i] > 0.15) { brems = i; break; }
    const tBrems = x.t[brems];
    // nie in die Kurve davor hinein reden: frühestens eine halbe Sekunde nach deren Scheitel (Kurve 1: Ende der Runde davor)
    const i = kurven.indexOf(k);
    const davor = kurven[(i - 1 + kurven.length) % kurven.length];
    const tDavor = i === 0 ? x.t[davor.scheitel] - T : x.t[davor.scheitel];
    const tAnsage = Math.max(tDavor + 0.5, tBrems - vorlaufS);
    const tSpaet = tBrems - mindestS;
    if (tAnsage > tSpaet) continue; // zu kurz hintereinander – lieber nichts als zu spät
    plan.push({ kurve: k, art: satz.art, ansageBei: anteilBeiZeit(x.t, tAnsage), spaetestens: anteilBeiZeit(x.t, tSpaet), verlust: b.verlust, de: satz.de, en: satz.en });
  }
  return plan;
}

const imFenster = (a: number, h: CoachHinweis) => (h.ansageBei <= h.spaetestens ? a >= h.ansageBei && a < h.spaetestens : a >= h.ansageBei || a < h.spaetestens);

/**
 * Läuft mit jeder Messung: sagt, wann ein Hinweis dran ist. Jeder Hinweis einmal je Durchfahrt (erst wieder, wenn das
 * Auto sein Fenster verlassen hat). Ist der Funk gerade belegt, wartet der Hinweis bis zum Ende seines Fensters.
 */
export class LiveCoach {
  private hinweise: CoachHinweis[] = [];
  private vorher: number | null = null;
  /** Kurven (nr), deren Hinweis in dieser Durchfahrt schon kam – bleibt beim neuen Plan an der Ziellinie erhalten */
  private gesagt = new Set<number>();
  private diese: CoachHinweis[] = [];
  private naechste: CoachHinweis[] = [];

  get plan(): readonly CoachHinweis[] { return this.hinweise; }

  /** Neuer Plan (nach jeder Runde): schon gesagte Kurven im aktuellen Fenster werden nicht wiederholt */
  planSetzen(hinweise: CoachHinweis[]) {
    this.hinweise = [...hinweise].sort((a, b) => a.ansageBei - b.ansageBei);
  }

  /** anteil 0…1; frei = der Funk ist still und es darf gesprochen werden. Rückgabe: jetzt ansagen */
  tick(anteil: number, frei: boolean): CoachHinweis | null {
    if (!Number.isFinite(anteil) || anteil < 0 || anteil > 1.0001) return null;
    const vorher = this.vorher;
    this.vorher = anteil;
    // aus dem Fenster heraus → beim nächsten Mal wieder ansagen
    for (const h of this.hinweise) if (!imFenster(anteil, h)) this.gesagt.delete(h.kurve.nr);
    if (vorher == null || (anteil < vorher && anteil > vorher - 0.5)) return null; // rückwärts / zurückgesetzt
    if (!frei) return null;
    const h = this.hinweise.find((x) => imFenster(anteil, x) && !this.gesagt.has(x.kurve.nr));
    if (!h) return null;
    this.gesagt.add(h.kurve.nr);
    // Fenster über die Ziellinie und noch davor: gilt für die nächste Runde
    (h.ansageBei > h.spaetestens && anteil >= h.ansageBei ? this.naechste : this.diese).push(h);
    return h;
  }

  /** An der Ziellinie: die in der beendeten Runde angesagten Hinweise (für die Bilanz) */
  rundeAbschliessen(): CoachHinweis[] {
    const r = this.diese;
    this.diese = this.naechste;
    this.naechste = [];
    return r;
  }
}

export type CoachErgebnis = { kurve: Kurve; vorher: number; jetzt: number };

/** Hat es geholfen? Verlust je angesagter Kurve vorher (Plan) und jetzt (jetzt(h) = Verlust in der neuen Runde) */
export function coachBilanz(gesagt: CoachHinweis[], jetzt: (h: CoachHinweis) => number | null): CoachErgebnis[] {
  const e: CoachErgebnis[] = [];
  for (const h of gesagt) {
    const j = jetzt(h);
    if (j != null && Number.isFinite(j) && !e.some((x) => x.kurve.nr === h.kurve.nr)) e.push({ kurve: h.kurve, vorher: h.verlust, jetzt: j });
  }
  return e;
}

/** Kurzer Satz nach der Runde, z. B. „Coaching – Kurve 1: 0,08 s besser, Kurve 4: gleich.“ – null, wenn nichts zu sagen
 *  ist. Doppelpunkt nach der Kurve (Fund 05.12. in der Demo): „Kurve 1 0,13 Sekunden“ klang wie eine Zahl. */
export function coachBilanzSatz(e: CoachErgebnis[], en: boolean): string | null {
  if (!e.length) return null;
  const s = (x: number) => (en ? x.toFixed(2) : zahl(x, 2));
  const teile = e.map((x) => {
    const besser = x.vorher - x.jetzt;
    const k = en ? kurveEn(x.kurve) : kurveDe(x.kurve);
    if (besser >= 0.02) return en ? `${k}: ${s(besser)} s better` : `${k}: ${s(besser)} s besser`;
    if (besser <= -0.02) return en ? `${k}: ${s(-besser)} s slower` : `${k}: ${s(-besser)} s langsamer`;
    return en ? `${k}: the same` : `${k}: gleich`;
  });
  const alleBesser = e.every((x) => x.vorher - x.jetzt >= 0.02);
  const liste = teile.join(", ");
  return en ? `Coaching – ${liste}.${alleBesser ? " Exactly like that!" : ""}` : `Coaching – ${liste}.${alleBesser ? " Genau so!" : ""}`;
}

// Funk-Befehl (vor der KI): „Coach mich“, „Live-Coaching an“, „Tipps beim Fahren aus“, „coaching off“.
// Nur mit klarem An- oder Aus-Wort – „Wie funktioniert das Coaching?“ geht an die KI.
const COACH_THEMA = /\bcoach\w*|live\s*-?\s*tipps?|live\s+tips?|tipps?\s+(w(ä|ae)hrend\s+(der\s+)?fahrt|w(ä|ae)hrend\s+des\s+fahrens|beim\s+fahren)|tips?\s+while\s+(i'?m\s+|i\s+am\s+)?driving/i;
const AN_WORT = /\b(an|ein|einschalten|anmachen|anschalten|starte?n?|aktivier\w*|leg\s+los|kannst\s+du|gib\s+mir|bitte|will|möchte|moechte|on|enable|start|begin|turn\s+on|can\s+you|please|want)\b|\bcoache?\s+(mich|me)\b/i;

/** "an" | "aus" | null */
export function coachBefehl(frage: string): "an" | "aus" | null {
  if (!COACH_THEMA.test(frage)) return null;
  if (AUS_WORT.test(frage)) return "aus";
  return AN_WORT.test(frage) ? "an" : null;
}
