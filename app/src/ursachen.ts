// Warum liegt an einer Stelle Zeit? (Wunsch 24.12.: Der Renningenieur soll Haftung, Unter-/Übersteuern und Fahrwerk „auf jeden Fall
// erhalten“ und „direkt in seinen Plan mit integrieren … oder auch in seinen Ansagen“.) Jede Runde wird gegen die schnellste gehalten:
// rutscht das Auto dort, bleibt Haftung übrig, ist der Bogen enger, bremst du früher? Aus mehreren Runden zählt nur, was in mindestens der Hälfte davon
// vorkommt. Zeigen die Messwerte nichts Klares, bleibt der Grund leer – geraten wird nie. Darauf bauen Funk (rundenfunk.ts),
// Live-Coaching, Übungsplan (training.ts) und der KI-Renningenieur auf.
import { kurveText, type Befund, type Kurve } from "./analyse.ts";
import type { Ursache } from "./ausflug-ursache.ts";
import { tempoText, wegText } from "./einheiten.ts";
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
/** wie du dort anders fährst: früher gebremst (m), zu spät gebremst, langsamer in der Kurvenmitte (km/h), später am Gas (m) */
type Weise = { art: "frueh" | "spaet" | "langsam" | "gas"; wert: number };
type Einzeln = { verlust: number | null; rutscht: Verhalten | null; reserve: Reserve | null; eng: Eng | null; weise: Weise | null };
/** dieselben Schwellen wie am Funk (rundenfunk.ts, stellenRat) – das Wichtigste zuerst */
function weiseVon(b: Befund | undefined): Weise | null {
  if (!b || b.verlust <= 0) return null;
  const brems = b.bremsDiffM, mitte = b.scheitelDiffKmh, gas = b.gasDiffM;
  if (brems != null && brems >= 4.5) return { art: "frueh", wert: brems };
  if (brems != null && brems <= -4.5 && mitte <= -2.5) return { art: "spaet", wert: -brems };
  return mitte <= -2.5 ? { art: "langsam", wert: -mitte } : gas != null && gas >= 8.5 ? { art: "gas", wert: gas } : null;
}

/** Eine Kurve in einer Runde */
function einzeln(k: Kurve, p: Paar): Einzeln {
  const befund = p.alle.find((b) => b.kurve.nr === k.nr);
  const aus: Einzeln = { verlust: befund?.verlust ?? null, rutscht: p.verhalten.find((v) => v.kurve.nr === k.nr) ?? null, reserve: null, eng: null, weise: weiseVon(befund) };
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
  weise: (Weise & { runden: number }) | null;
};

const mittel = (l: readonly number[]) => l.reduce((a, b) => a + b, 0) / l.length;
/** Das Häufigste, wenn es oft genug vorkommt: in mindestens der Hälfte der Runden, ab zwei Runden mindestens zweimal */
function haeufigstes<T>(liste: ReadonlyArray<T | null>, schluessel: (x: T) => string): T[] | null {
  const nach = new Map<string, T[]>();
  for (const x of liste) if (x) { const s = schluessel(x), l = nach.get(s); if (l) l.push(x); else nach.set(s, [x]); }
  const l = [...nach.values()].sort((a, b) => b.length - a.length)[0];
  return l && l.length >= Math.max(liste.length / 2, Math.min(2, liste.length)) ? l : null;
}

/** Gründe je Kurve aus allen Runden gegen dieselbe Referenz, größter Verlust zuerst */
export function gruendeJeKurve(kurven: readonly Kurve[], paare: readonly Paar[]): KurvenGrund[] {
  return kurven.flatMap((kurve): KurvenGrund[] => {
    const l = paare.map((p) => einzeln(kurve, p)), verlust = l.flatMap((x) => (x.verlust == null ? [] : [x.verlust]));
    if (!verlust.length) return [];
    const r = haeufigstes(l.map((x) => x.rutscht), (x) => `${x.art}|${x.mit}`);
    const s = haeufigstes(l.map((x) => x.reserve), (x) => `${x.phase}|${x.rat}`);
    const e = haeufigstes(l.map((x) => x.eng), () => "eng"), w = haeufigstes(l.map((x) => x.weise), (x) => x.art);
    const oft = (f: (v: Verhalten) => boolean) => r!.filter(f).length * 2 >= r!.length;
    return [{
      kurve, runden: l.length, verlust: mittel(verlust),
      rutscht: r && { v: r.reduce((a, b) => (b.dauer > a.dauer ? b : a)), runden: r.length, auto: oft((v) => v.referenz === "auch"), deutlich: oft((v) => v.staerke === "deutlich") },
      reserve: s && { ...s[0], du: mittel(s.map((x) => x.du)), ref: mittel(s.map((x) => x.ref)), runden: s.length },
      eng: e && { phase: e[0].phase, kmh: mittel(e.map((x) => x.kmh)), runden: e.length },
      weise: w && !(w[0].art === "gas" && r?.[0].mit === "gas") ? { art: w[0].art, wert: mittel(w.map((x) => x.wert)), runden: w.length } : null, // rutscht es am Gas, wäre „früher aufs Gas“ der falsche Rat
    }];
  }).sort((a, b) => b.verlust - a.verlust);
}

// ---------------------------------------------------------------- Worte
const PEDAL: Record<Verhalten["mit"], string> = { bremse: "auf der Bremse ", gas: "am Gas ", rollen: "" };
const prozent = (x: number) => Math.round(x * 100);
const klein = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const BREITE = "Nutz die ganze Breite der Strecke.";

const rutschWort = (r: NonNullable<KurvenGrund["rutscht"]>, hier: string) => {
  const wie = r.deutlich ? "" : "leicht ";
  return r.v.art === "untersteuern" ? `schiebt das Auto ${hier}${PEDAL[r.v.mit]}${wie}über die Vorderräder` : `kommt ${hier}${PEDAL[r.v.mit]}${wie}das Heck`;
};
/** Deutliches Rutschen geht immer vor. Leichtes ist oft ein Grenzfall der Messung (Fund 25.12.: in Monza kippte es mit einer Runde mehr im
 *  Lenkmodell) – dann zählt zuerst, was in Metern klar gemessen ist, solange der Rat nicht „mehr Tempo“ heißt */
const rutschtZuerst = (g: KurvenGrund) => g.rutscht != null && !g.rutscht.auto && (g.rutscht.deutlich || !(g.eng || g.weise?.art === "frueh" || g.weise?.art === "spaet"));
const WEISE_RAT: Record<Weise["art"], string> = {
  frueh: "Brems in kleinen Schritten später.", spaet: "Brems eine Spur früher, dafür sauber.", langsam: "Lös die Bremse weicher und nimm mehr Tempo mit.", gas: "Mach die Lenkung früher auf, dann geht auch das Gas früher.",
};
const weiseWort = (w: Weise, hier: string, mehrere: boolean): string => {
  const schnitt = mehrere ? "im Schnitt " : "";
  return w.art === "frueh" ? `bremst du ${hier}${schnitt}${wegText(w.wert)} früher als in deiner schnellsten`
    : w.art === "spaet" ? `bremst du ${hier}${schnitt}${wegText(w.wert)} später als in deiner schnellsten und verlierst dafür die Kurvenmitte`
      : w.art === "langsam" ? `fehlen dir ${hier}in der Kurvenmitte ${schnitt}${tempoText(w.wert)}` : `gehst du ${hier}${schnitt}${wegText(w.wert)} später aufs Gas als in deiner schnellsten`;
};
/** Der Grund mit Rat für Übungsplan und Bericht. Rutscht das Auto, geht das vor: Mehr Tempo würde es nur schlimmer machen.
 *  null = die Messwerte zeigen nichts Klares */
export function grundSatz(g: KurvenGrund): string | null {
  const vorn = (n: number) => (g.runden > 1 ? `In ${n} von ${g.runden} Runden` : "Hier"), hier = g.runden > 1 ? "hier " : "";
  const r = g.rutscht;
  if (r && rutschtZuerst(g)) return `${vorn(r.runden)} ${rutschWort(r, hier)}. ${kurzRat(r.v)}.`;
  if (g.eng) return `${vorn(g.eng.runden)} ist dein Bogen ${hier}enger als in deiner schnellsten, und du bist ${tempoText(g.eng.kmh)} langsamer. ${BREITE}`;
  if (g.reserve && (!r || r.auto)) return `${vorn(g.reserve.runden)} nutzt du ${hier}${klein(WANN[g.reserve.phase])} nur ${prozent(g.reserve.du)} statt ${prozent(g.reserve.ref)} % der Haftung. ${ratText(g.reserve.rat, g.reserve.phase)}`;
  if (g.weise) return `${vorn(g.weise.runden)} ${weiseWort(g.weise, hier, g.weise.runden > 1)}. ${WEISE_RAT[g.weise.art]}`;
  return r ? `Auch in deiner schnellsten Runde ${rutschWort(r, "hier ")}. Das liegt eher am Setup als an dir.` : null;
}
/** nur der Rat, in derselben Rangfolge */
function ratAllein(g: KurvenGrund): string | null {
  if (g.rutscht && rutschtZuerst(g)) return `${kurzRat(g.rutscht.v)}.`;
  return g.eng ? BREITE : g.reserve && (!g.rutscht || g.rutscht.auto) ? ratText(g.reserve.rat, g.reserve.phase) : g.weise ? WEISE_RAT[g.weise.art] : g.rutscht ? "Eher am Setup als an der Fahrweise arbeiten." : null;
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
      fahrweise: g.weise ? `${{ frueh: `bremst ${wegText(g.weise.wert)} früher`, spaet: `bremst ${wegText(g.weise.wert)} später und verliert die Kurvenmitte`, langsam: `${tempoText(g.weise.wert)} langsamer in der Kurvenmitte`, gas: `${wegText(g.weise.wert)} später am Gas` }[g.weise.art]}${oft(g.weise.runden, g)}` : null,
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
