// Warum liegt an einer Stelle Zeit? (Wunsch 24.12.: Der Renningenieur soll Haftung, Unter-/Übersteuern und Fahrwerk „auf jeden Fall
// erhalten“ und „direkt in seinen Plan mit integrieren … oder auch in seinen Ansagen“.) Jede Runde wird gegen die schnellste gehalten:
// rutscht das Auto dort, bleibt Haftung übrig, ist der Bogen enger? Aus mehreren Runden zählt nur, was in mindestens der Hälfte davon
// vorkommt. Zeigen die Messwerte nichts Klares, bleibt der Grund leer – geraten wird nie. Darauf bauen Funk (rundenfunk.ts),
// Live-Coaching, Übungsplan (training.ts) und der KI-Renningenieur auf.
import { kurveText, type Befund, type Kurve } from "./analyse.ts";
import type { Ursache } from "./ausflug-ursache.ts";
import { tempoText } from "./einheiten.ts";
import { kurzRat } from "./fahrverhalten-erklaert.ts";
import type { Verhalten } from "./fahrverhalten.ts";
import { haftungsBild, kurvenHaftung, PHASEN, phasenSatz, ratText, WANN, type Grenze, type Kraefte, type Phase, type RatArt } from "./haftung.ts";
import { ursacheKurz } from "./rundenansage.ts";

/** Eine Runde gegen die Referenz: Vergleich.alle, die Kräfte beider Runden und das Fahrverhalten (referenz = dieselbe Stelle in der Referenz) */
export type Paar = {
  alle: readonly Befund[];
  haftung: { ref: Kraefte; du: Kraefte; gRef: Grenze; gDu: Grenze } | null;
  verhalten: readonly Verhalten[];
};
type Reserve = { phase: Phase; rat: RatArt; /** Anteil der Haftung 0…1 */ du: number; ref: number };
type Eng = { phase: Phase; /** so viel langsamer */ kmh: number };
type Einzeln = { verlust: number | null; rutscht: Verhalten | null; reserve: Reserve | null; eng: Eng | null };

/** Eine Kurve in einer Runde */
function einzeln(k: Kurve, p: Paar): Einzeln {
  const aus: Einzeln = { verlust: p.alle.find((b) => b.kurve.nr === k.nr)?.verlust ?? null, rutscht: p.verhalten.find((v) => v.kurve.nr === k.nr) ?? null, reserve: null, eng: null };
  const h = p.haftung;
  for (const w of h ? kurvenHaftung(k, h.ref, h.du, h.gRef, h.gDu) : []) {
    const s = phasenSatz(w), kmh = w.ref.kmh - w.du.kmh;
    if (s?.rat && (!aus.reserve || w.ref.anteil - w.du.anteil > aus.reserve.ref - aus.reserve.du)) aus.reserve = { phase: w.phase, rat: s.rat, du: w.du.anteil, ref: w.ref.anteil };
    if (s?.art === "eng" && (!aus.eng || kmh > aus.eng.kmh)) aus.eng = { phase: w.phase, kmh };
  }
  return aus;
}

export type KurvenGrund = {
  kurve: Kurve;
  /** so viele Runden verglichen, im Schnitt so viele Sekunden verloren */
  runden: number;
  verlust: number;
  /** runden = in so vielen davon; auto = die schnellste Runde zeigt dasselbe (eher Auto/Setup als Fahrweise) */
  rutscht: { v: Verhalten; runden: number; auto: boolean; deutlich: boolean } | null;
  reserve: (Reserve & { runden: number }) | null;
  eng: (Eng & { runden: number }) | null;
};

const mittel = (l: readonly number[]) => l.reduce((a, b) => a + b, 0) / l.length;
/** Das Häufigste, wenn es oft genug vorkommt: in mindestens der Hälfte der Runden, ab drei Runden mindestens zweimal */
function haeufigstes<T>(liste: ReadonlyArray<T | null>, schluessel: (x: T) => string): T[] | null {
  const nach = new Map<string, T[]>();
  for (const x of liste) if (x) { const s = schluessel(x), l = nach.get(s); if (l) l.push(x); else nach.set(s, [x]); }
  const l = [...nach.values()].sort((a, b) => b.length - a.length)[0];
  return l && l.length >= Math.max(liste.length / 2, liste.length >= 3 ? 2 : 1) ? l : null;
}

/** Gründe je Kurve aus allen Runden gegen dieselbe Referenz, größter Verlust zuerst */
export function gruendeJeKurve(kurven: readonly Kurve[], paare: readonly Paar[]): KurvenGrund[] {
  return kurven.flatMap((kurve): KurvenGrund[] => {
    const l = paare.map((p) => einzeln(kurve, p)), verlust = l.flatMap((x) => (x.verlust == null ? [] : [x.verlust]));
    if (!verlust.length) return [];
    const r = haeufigstes(l.map((x) => x.rutscht), (x) => `${x.art}|${x.mit}`);
    const s = haeufigstes(l.map((x) => x.reserve), (x) => `${x.phase}|${x.rat}`);
    const e = haeufigstes(l.map((x) => x.eng), () => "eng");
    const oft = (f: (v: Verhalten) => boolean) => r!.filter(f).length * 2 >= r!.length;
    return [{
      kurve, runden: l.length, verlust: mittel(verlust),
      rutscht: r && { v: r.reduce((a, b) => (b.dauer > a.dauer ? b : a)), runden: r.length, auto: oft((v) => v.referenz === "auch"), deutlich: oft((v) => v.staerke === "deutlich") },
      reserve: s && { ...s[0], du: mittel(s.map((x) => x.du)), ref: mittel(s.map((x) => x.ref)), runden: s.length },
      eng: e && { phase: e[0].phase, kmh: mittel(e.map((x) => x.kmh)), runden: e.length },
    }];
  }).sort((a, b) => b.verlust - a.verlust);
}

// ---------------------------------------------------------------- Worte
const PEDAL: Record<Verhalten["mit"], string> = { bremse: "auf der Bremse ", gas: "am Gas ", rollen: "" };
const prozent = (x: number) => Math.round(x * 100);
const klein = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const BREITE = "Nutz die ganze Breite der Strecke.";

const rutschWort = (v: Verhalten, hier: string) => (v.art === "untersteuern" ? `schiebt das Auto ${hier}${PEDAL[v.mit]}über die Vorderräder` : `kommt ${hier}${PEDAL[v.mit]}das Heck`);
/** Der Grund mit Rat für Übungsplan und Bericht. Rutscht das Auto, geht das vor: Mehr Tempo würde es nur schlimmer machen.
 *  null = die Messwerte zeigen nichts Klares */
export function grundSatz(g: KurvenGrund): string | null {
  const vorn = (n: number) => (g.runden > 1 ? `In ${n} von ${g.runden} Runden` : "Hier"), hier = g.runden > 1 ? "hier " : "";
  const r = g.rutscht;
  if (r && !r.auto) return `${vorn(r.runden)} ${rutschWort(r.v, hier)}. ${kurzRat(r.v)}.`;
  if (g.eng) return `${vorn(g.eng.runden)} ist dein Bogen ${hier}enger als in deiner schnellsten, und du bist ${tempoText(g.eng.kmh)} langsamer. ${BREITE}`;
  if (g.reserve) return `${vorn(g.reserve.runden)} nutzt du ${hier}${klein(WANN[g.reserve.phase])} nur ${prozent(g.reserve.du)} statt ${prozent(g.reserve.ref)} % der Haftung. ${ratText(g.reserve.rat, g.reserve.phase)}`;
  return r ? `Auch in deiner schnellsten Runde ${rutschWort(r.v, "hier ")}. Das liegt eher am Setup als an dir.` : null;
}
/** nur der Rat, in derselben Rangfolge */
function ratAllein(g: KurvenGrund): string | null {
  if (g.rutscht && !g.rutscht.auto) return `${kurzRat(g.rutscht.v)}.`;
  return g.eng ? BREITE : g.reserve ? ratText(g.reserve.rat, g.reserve.phase) : g.rutscht ? "Eher am Setup als an der Fahrweise arbeiten." : null;
}

/** ab diesem mittleren Verlust (Sekunden) ist eine Kurve der Rede wert */
const LOHNT = 0.03;
/** für die KI: die Kurven mit dem größten Verlust in Fahrtrichtung; Leeres fällt später weg (ohneLeere) */
export function gruendeFuerKi(l: readonly KurvenGrund[], hoechstens = 4): Record<string, unknown>[] | null {
  const wahl = l.filter((g) => g.verlust >= LOHNT).slice(0, hoechstens).map((g, i) => ({ g, rang: i + 1 }));
  const oft = (n: number, g: KurvenGrund) => (g.runden > 1 ? ` (${n} von ${g.runden} Runden)` : "");
  return wahl.length ? wahl.sort((a, b) => a.g.kurve.scheitel - b.g.kurve.scheitel).map(({ g, rang }) => {
    const r = g.rutscht, s = r && !r.auto ? null : g.reserve; // rutscht es, sagt „weniger genutzt“ nichts über eine Reserve
    return {
      kurve: kurveText(g.kurve), rang_nach_verlust: rang, verlust_s: Math.round(g.verlust * 100) / 100,
      auto_rutscht: r ? `${r.v.art === "untersteuern" ? "Untersteuern" : "Übersteuern"} ${PEDAL[r.v.mit] || "ohne Pedal "}${r.deutlich ? "deutlich" : "leicht"}${oft(r.runden, g)}` : null,
      auch_in_schnellster_runde: r?.auto ? true : null,
      haftung: s ? `${PHASEN[s.phase]}: ${prozent(s.du)} statt ${prozent(s.ref)} %${oft(s.runden, g)}` : null,
      bogen: g.eng ? `enger, ${tempoText(g.eng.kmh)} langsamer${oft(g.eng.runden, g)}` : null,
      rat: ratAllein(g),
    };
  }) : null;
}

/** genutzte Haftung je Phase in Prozent, im Schnitt über alle Runden */
export function haftungsSchnitt(kurven: readonly Kurve[], paare: readonly Paar[]): Record<string, { du: number; schnellste: number }> | null {
  const summe = new Map<Phase, { du: number; ref: number; n: number }>();
  for (const { haftung: h } of paare) for (const x of h ? haftungsBild(kurven, h.ref, h.du, h.gRef, h.gDu)?.phasen ?? [] : []) {
    const s = summe.get(x.phase) ?? { du: 0, ref: 0, n: 0 };
    s.du += x.du; s.ref += x.ref; s.n++;
    summe.set(x.phase, s);
  }
  return summe.size ? Object.fromEntries((Object.keys(PHASEN) as Phase[]).flatMap((p) => { const s = summe.get(p); return s ? [[p === "mitte" ? "kurvenmitte" : p, { du: prozent(s.du / s.n), schnellste: prozent(s.ref / s.n) }]] : []; })) : null;
}

// ---------------------------------------------------------------- Funk nach der Runde
/** Grund an der einen Stelle, die der Funk nennt (rundenfunk.ts) */
export type FunkGrund = { rutscht: Pick<Verhalten, "art" | "mit" | "staerke"> | null; reserve: Pick<Reserve, "phase" | "rat"> | null; eng: boolean };
/** Rutschen nur, wenn die schnellste Runde an derselben Stelle ruhig war – sonst liegt es am Auto und hilft am Funk nicht */
export function funkGrund(k: Kurve, p: Paar): FunkGrund {
  const e = einzeln(k, p);
  return { rutscht: e.rutscht?.referenz === "nicht" ? e.rutscht : null, reserve: e.rutscht ? null : e.reserve, eng: Boolean(e.eng) };
}

// ---------------------------------------------------------------- Vorfälle
/** Gemessene Ursache eines Vorfalls mit Rat, für den Übungsplan: „zu schnell, untersteuert. Fahr die Kurve etwas langsamer an.“ */
export function vorfallGrund(u: Ursache | null): string | null {
  if (!u) return null;
  const rat = u.art === "spaet" || u.bremsM != null ? "Brems dort so früh wie in deiner besten Runde"
    : u.art === "schneller" || u.kmh != null ? "Fahr die Kurve etwas langsamer an"
      : u.art === "gas" ? "Geh dort etwas später voll aufs Gas" : kurzRat({ art: u.art, phase: "scheitel", mit: u.mit ?? "rollen" });
  return `${ursacheKurz(u)}. ${rat}.`;
}
