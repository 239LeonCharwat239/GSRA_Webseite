// iRating am Funk (Wunsch 29.11.): „Wie viel iRating kann ich gewinnen?“, „Wer hat das meiste iRating?“, „Auf welchem
// Rang bin ich vom iRating her?“ und bei der Zielflagge eine Schätzung. Gerechnet mit der Formel, die die Simracing-
// Gemeinschaft aus iRacing nachgebaut hat (Elo-ähnlich, br1 = 1600 / ln 2) – iRacing selbst veröffentlicht sie nicht,
// deshalb immer als SCHÄTZUNG ansagen. Gewertet wird je Fahrzeugklasse.

import { simFunk, simHat } from "./simulationen.ts";

const BR1 = 1600 / Math.LN2;

/** Wahrscheinlichkeit, dass Fahrer mit iRating a vor Fahrer mit iRating b landet */
export function chance(a: number, b: number): number {
  const ea = Math.exp(-a / BR1), eb = Math.exp(-b / BR1);
  return ((1 - ea) * eb) / ((1 - eb) * ea + (1 - ea) * eb);
}

/** Geschätzte iRating-Änderung für einen Fahrer auf Platz `platz` (1 = Sieg) in einem Feld mit diesen iRatings */
export function aenderung(ich: number, feld: number[], platz: number): number | null {
  const n = feld.length;
  if (n < 2 || platz < 1 || platz > n || !Number.isFinite(ich)) return null;
  // erwartete Siege: Summe der Chancen, vor jedem anderen zu landen (sich selbst eingeschlossen = 0,5, wird abgezogen)
  const erwartet = feld.reduce((s, r) => s + chance(ich, r), 0) - 0.5;
  const fudge = (n / 2 - platz) / 100;
  return Math.round(((n - platz - erwartet - fudge) * 200) / n);
}

/** Stärke des Felds (SOF) wie bei iRacing */
export function staerke(feld: number[]): number | null {
  const gut = feld.filter((r) => Number.isFinite(r) && r > 0);
  if (!gut.length) return null;
  return Math.round(BR1 * Math.log(gut.length / gut.reduce((s, r) => s + Math.exp(-r / BR1), 0)));
}

export type Fahrer = { idx: number; name: string; nummer: string; irating?: number | null; klasse?: number | null };

export type IratingLage = {
  ich: Fahrer | null;
  /** Fahrer der eigenen Klasse mit iRating */
  klasse: Fahrer[];
  sof: number | null;
  rang: number | null;
  staerkster: Fahrer | null;
};

/** Feld der eigenen Klasse, SOF, eigener Rang nach iRating, stärkster Fahrer */
export function iratingLage(fahrer: Fahrer[], ichIdx: number | null): IratingLage {
  const ich = fahrer.find((f) => f.idx === ichIdx) ?? null;
  const klasse = fahrer.filter((f) => f.irating != null && f.irating > 0 && (ich?.klasse == null || f.klasse == null || f.klasse === ich.klasse));
  const sortiert = [...klasse].sort((a, b) => (b.irating ?? 0) - (a.irating ?? 0));
  const rang = ich?.irating ? sortiert.findIndex((f) => f.idx === ich.idx) + 1 || null : null;
  return { ich, klasse, sof: staerke(klasse.map((f) => f.irating as number)), rang, staerkster: sortiert[0] ?? null };
}

const tausend = (x: number, en: boolean) => x.toLocaleString(en ? "en-US" : "de-DE");
const wer = (f: Fahrer) => `${f.nummer ? `#${f.nummer} ` : ""}${f.name}`;
/** „Auf Platz 2 gewinnst du geschätzt 12 iRating.“ – auch für die Zielflagge (ohne Platz) */
export function aenderungSatz(x: number, en: boolean, platz: number | null = null): string {
  const wo = platz == null ? "" : en ? `On P${platz} ` : `Auf Platz ${platz} `;
  const s = x === 0 ? (en ? "your iRating stays about the same." : `${wo ? "bleibt" : "Dein iRating bleibt"} ${wo ? "dein iRating " : ""}etwa gleich.`)
    : en ? `you ${x > 0 ? "gain" : "lose"} an estimated ${Math.abs(x)} iRating.`
      : wo ? `${x > 0 ? "gewinnst" : "verlierst"} du geschätzt ${Math.abs(x)} iRating.` : `Du ${x > 0 ? "gewinnst" : "verlierst"} geschätzt ${Math.abs(x)} iRating.`;
  return wo ? wo + s : s.charAt(0).toUpperCase() + s.slice(1);
}

export type IratingFrage = "gewinn" | "staerkster" | "rang" | "sof";
const FRAGEN: Array<[IratingFrage, RegExp]> = [
  ["gewinn", /(wie\s*viel|wieviel)\s+(i-?\s?rating|ei-?\s?rating)\s+(kann|würde|werde|gewinn|bekomm|krieg)|(i-?\s?rating|ei-?\s?rating)\s*-?\s*(gewinn|plus|änderung|verlust)|how\s+much\s+i-?rating\s+(can|will|would)|i-?rating\s+(gain|change)/i],
  ["staerkster", /wer\s+hat\s+(das\s+)?(meiste|höchste|größte|beste)\s+(i-?\s?rating|ei-?\s?rating)|(höchste|stärkste)\w*\s+(i-?\s?rating|fahrer)|who\s+has\s+the\s+(highest|most)\s+i-?rating/i],
  ["rang", /(welche[mnr]?|was\s+für\s+(einen|eine))\s+(rang|platz|position)\s+.*(i-?\s?rating|ei-?\s?rating)|(i-?\s?rating|ei-?\s?rating).*\b(rang|einordnen|stehe\s+ich)|where\s+do\s+i\s+rank|my\s+i-?rating\s+rank/i],
  ["sof", /\bsof\b|stärke\s+des\s+feld|feldstärke|strength\s+of\s+field/i],
];
export function iratingFrage(text: string): IratingFrage | null {
  return FRAGEN.find(([, r]) => r.test(text))?.[0] ?? null;
}

/** Antwort auf eine iRating-Frage (nur das Gefragte); platz = aktueller Platz in der Klasse (für die Schätzung) */
export function iratingAntwort(f: IratingFrage, l: IratingLage, platz: number | null, en: boolean): string {
  if (!simHat("irating")) return en ? `There's no iRating in ${simFunk()}.` : `Ein iRating gibt es in ${simFunk()} nicht.`;
  if (!l.klasse.length) return en ? "iRacing isn't giving me iRatings in this session." : "iRacing liefert mir in dieser Sitzung keine iRatings.";
  if (f === "staerkster" && l.staerkster) return en ? `${wer(l.staerkster)}, with ${tausend(l.staerkster.irating ?? 0, en)} iRating.` : `${wer(l.staerkster)} mit ${tausend(l.staerkster.irating ?? 0, en)} iRating.`;
  if (f === "sof") return en ? `Strength of field: ${tausend(l.sof ?? 0, en)}.` : `Die Stärke des Felds liegt bei ${tausend(l.sof ?? 0, en)}.`;
  if (f === "rang") {
    if (!l.ich?.irating || !l.rang) return en ? "I can't see your own iRating." : "Dein eigenes iRating sehe ich gerade nicht.";
    return en ? `With ${tausend(l.ich.irating, en)} iRating you're ranked ${l.rang} of ${l.klasse.length}.` : `Mit ${tausend(l.ich.irating, en)} iRating bist du auf Rang ${l.rang} von ${l.klasse.length}.`;
  }
  // Gewinn
  if (!l.ich?.irating || platz == null) return en ? "I need your position and iRating for that." : "Dafür brauche ich deinen Platz und dein iRating.";
  const feld = l.klasse.map((x) => x.irating as number);
  const jetzt = aenderung(l.ich.irating, feld, Math.min(platz, feld.length));
  const besser = platz > 1 ? aenderung(l.ich.irating, feld, platz - 1) : null;
  if (jetzt == null) return en ? "I can't estimate that right now." : "Das kann ich gerade nicht schätzen.";
  // „plus/minus“ statt Vorzeichen – am Funk hört man ein „+12“ nicht
  const weiter = besser == null ? "" : en ? ` One place higher: ${besser >= 0 ? "plus" : "minus"} ${Math.abs(besser)}.` : ` Einen Platz weiter vorn: ${besser >= 0 ? "plus" : "minus"} ${Math.abs(besser)}.`;
  return `${aenderungSatz(jetzt, en, platz)}${weiter}`;
}
