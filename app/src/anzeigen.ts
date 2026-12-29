// Anzeigen über dem Spiel (Wünsche 23./24.12.: „Anzeigen über dem Spiel können wir jetzt einbauen“): Rechnung und geprüfte
// Einstellungen – ohne DOM, damit beides getestet werden kann. Gezeichnet wird in anzeigen-bild.ts (dieselben Anzeigen in der
// Vorschau der App und im durchsichtigen Fenster über iRacing), das Fenster selbst gehört anzeigen.rs.
//
// Stufen: Paddock bekommt Abstände, Delta und Pedale an festen, geprüften Plätzen. Pole bekommt alle Anzeigen mit eigener Anordnung.
// Gezeigt wird nur, was iRacing wirklich liefert: Reifentemperatur und Profil misst iRacing erst beim Halt – deshalb gibt es dafür
// bewusst keine Live-Anzeige.
import type { FahrerInfo, Feld } from "./typen.ts";
import { liveReihenfolge } from "./feld-live.ts";
import { strafeAus } from "./fahrer-info.ts";
import { mengeText } from "./einheiten.ts";
import type { Plan } from "./strategie.ts";

export type AnzeigeArt = "abstand" | "delta" | "pedale" | "rennen" | "rangliste" | "sprit" | "karte" | "neben" | "bremse" | "wetter" | "funk";
export type AnzeigeInfo = {
  art: AnzeigeArt; name: string; text: string; pole: boolean;
  /** Größe bei 1080 Zeilen Bildhöhe */
  b: number; h: number;
  /** Mitte der Anzeige: x in halben Breiten des mittleren Bildschirms (−1 = linker Rand, +1 = rechter), y von oben 0…1 */
  x: number; y: number;
  /** ab Werk eingeschaltet */
  an: boolean;
};
export const ANZEIGEN: readonly AnzeigeInfo[] = [
  { art: "abstand", name: "Autos um dich herum", text: "Wer vor und hinter dir fährt, mit Sekunden, iRating und Runden Unterschied", pole: false, b: 400, h: 232, x: 0.776, y: 0.86, an: true },
  { art: "delta", name: "Delta und Rundenzeit", text: "Schneller oder langsamer als deine Bestzeit, live an jeder Stelle", pole: false, b: 300, h: 88, x: 0, y: 0.17, an: true },
  { art: "pedale", name: "Pedale", text: "Gas und Bremse der letzten Sekunden, dazu Gang und Tempo", pole: false, b: 340, h: 108, x: 0, y: 0.93, an: true },
  { art: "rennen", name: "Rennen", text: "Platz, Runde, Restzeit, deine X und die Flagge", pole: true, b: 400, h: 76, x: -0.776, y: 0.06, an: true },
  { art: "rangliste", name: "Rangliste", text: "Die Spitze und dein Umfeld in deiner Klasse, live gerechnet", pole: true, b: 400, h: 330, x: -0.776, y: 0.27, an: true },
  { art: "sprit", name: "Sprit und Box-Fenster", text: "Reicht es bis ins Ziel? Wenn nicht: wann du in die Box musst", pole: true, b: 340, h: 128, x: -0.805, y: 0.9, an: true },
  { art: "karte", name: "Streckenkarte", text: "Alle Autos auf der Strecke, du in Gelb", pole: true, b: 290, h: 290, x: 0.832, y: 0.16, an: true },
  { art: "neben", name: "Auto neben dir", text: "Leuchtet links oder rechts, solange dort ein Auto ist", pole: true, b: 760, h: 170, x: 0, y: 0.52, an: true },
  { art: "bremse", name: "Bremspunkt", text: "Zählt die Meter bis zum Bremspunkt deiner Referenz herunter", pole: true, b: 340, h: 56, x: 0, y: 0.26, an: true },
  { art: "wetter", name: "Wetter", text: "Strecke, Luft, Nässe und Regen", pole: true, b: 290, h: 76, x: 0.832, y: 0.35, an: false },
  { art: "funk", name: "Funk zum Mitlesen", text: "Was dein Renningenieur gerade sagt, als Text", pole: true, b: 560, h: 84, x: 0, y: 0.8, an: false },
];
export const anzeigeInfo = (art: AnzeigeArt): AnzeigeInfo => ANZEIGEN.find((a) => a.art === art)!;

// ---------------------------------------------------------------- Einstellungen (nur auf diesem PC, streng geprüft)
export type Teil = { an: boolean; x: number; y: number; g: number };
export type AnzeigenWahl = { an: boolean; deckkraft: number; teile: Record<AnzeigeArt, Teil> };
export const GROESSE = { min: 0.6, max: 1.8 } as const;
export const DECKKRAFT = { min: 0.2, max: 1 } as const;
/** x reicht bis zu den Seitenbildschirmen (drei Bildschirme) */
const X_MAX = 3.2;
const zwischen = (x: unknown, von: number, bis: number, sonst: number): number => (typeof x === "number" && Number.isFinite(x) ? Math.max(von, Math.min(bis, x)) : sonst);

export const teilStandard = (art: AnzeigeArt): Teil => { const a = anzeigeInfo(art); return { an: a.an, x: a.x, y: a.y, g: 1 }; };
export const wahlStandard = (): AnzeigenWahl => ({ an: false, deckkraft: 0.8, teile: Object.fromEntries(ANZEIGEN.map((a) => [a.art, teilStandard(a.art)])) as Record<AnzeigeArt, Teil> });
/** Gespeichertes prüfen: Unbekanntes fällt weg, jede Zahl bleibt in ihren Grenzen */
export function wahlPruefen(roh: unknown): AnzeigenWahl {
  const aus = wahlStandard();
  if (!roh || typeof roh !== "object") return aus;
  const o = roh as Record<string, unknown>, teile = (o.teile && typeof o.teile === "object" ? o.teile : {}) as Record<string, unknown>;
  aus.an = o.an === true;
  aus.deckkraft = zwischen(o.deckkraft, DECKKRAFT.min, DECKKRAFT.max, aus.deckkraft);
  for (const a of ANZEIGEN) {
    const t = Object.hasOwn(teile, a.art) ? teile[a.art] : null;
    if (!t || typeof t !== "object") continue;
    const q = t as Record<string, unknown>;
    aus.teile[a.art] = { an: typeof q.an === "boolean" ? q.an : a.an, x: zwischen(q.x, -X_MAX, X_MAX, a.x), y: zwischen(q.y, 0, 1, a.y), g: zwischen(q.g, GROESSE.min, GROESSE.max, 1) };
  }
  return aus;
}

export type Geltend = { art: AnzeigeArt; x: number; y: number; g: number };
/** Was wirklich gezeigt wird: ohne Pole nur die kostenlosen Anzeigen an ihren festen Plätzen (die eigene Anordnung bleibt gespeichert) */
export function geltende(w: AnzeigenWahl, pole: boolean): Geltend[] {
  return ANZEIGEN.filter((a) => w.teile[a.art].an && (pole || !a.pole)).map((a) => {
    const t = pole ? w.teile[a.art] : teilStandard(a.art);
    return { art: a.art, x: t.x, y: t.y, g: t.g };
  });
}

// ---------------------------------------------------------------- Plätze auf dem Bild
/** Breite des mittleren Bildschirms: drei Bildschirme nebeneinander → das mittlere Drittel, sehr breite Bildschirme → die 16:9-Mitte */
export function mitteBreite(breite: number, hoehe: number): number {
  const v = breite / Math.max(1, hoehe);
  return v > 4 ? breite / 3 : v > 2.9 ? (hoehe * 16) / 9 : breite;
}
export type Rechteck = { links: number; oben: number; b: number; h: number; /** Maßstab gegenüber 1080 Zeilen */ e: number };
/** Platz in Bildpunkten – immer ganz im Bild */
export function platzAuf(g: Geltend, breite: number, hoehe: number): Rechteck {
  const a = anzeigeInfo(g.art), mitte = mitteBreite(breite, hoehe);
  const e = (hoehe / 1080) * g.g * Math.min(1, mitte / (hoehe * 1.6)), b = a.b * e, h = a.h * e;
  const rein = (x: number, max: number) => Math.max(0, Math.min(Math.max(0, max), x));
  return { links: rein(breite / 2 + (g.x * mitte) / 2 - b / 2, breite - b), oben: rein(g.y * hoehe - h / 2, hoehe - h), b, h, e };
}
/** Beim Ziehen: Bildpunkte (Mitte der Anzeige) → gespeicherte Lage; nahe der Bildmitte rastet sie ein */
export function lageAus(art: AnzeigeArt, mitteX: number, mitteY: number, groesse: number, breite: number, hoehe: number): { x: number; y: number } {
  const mitte = mitteBreite(breite, hoehe), roh = ((mitteX - breite / 2) * 2) / mitte;
  const r = platzAuf({ art, g: groesse, x: Math.abs(roh) < 0.02 ? 0 : roh, y: mitteY / hoehe }, breite, hoehe); // schon ins Bild geschoben
  const x = ((r.links + r.b / 2 - breite / 2) * 2) / mitte;
  return { x: Math.max(-X_MAX, Math.min(X_MAX, Math.abs(x) < 1e-6 ? 0 : x)), y: Math.max(0, Math.min(1, (r.oben + r.h / 2) / hoehe)) };
}

// ---------------------------------------------------------------- Stand (was gerade gezeigt wird)
export type Ton = "gut" | "schlecht" | "warn" | "ruhig";
export type AutoZeile = {
  platz: number | null; nummer: string; name: string;
  /** „2,3k“ und „A 4,9“ – leer, wenn iRacing nichts liefert */
  rating: string; lizenz: string;
  /** kurze Klasse, nur bei mehreren Klassen */
  klasse: string;
  wert: string;
  /** Runden Unterschied im Rennen: +1 = überrundet dich gleich, −1 = du überrundest */
  runden: number;
  box: boolean; ich: boolean;
};
export type Flagge = { art: "ziel" | "weiss" | "gruen" | "gelb" | "rot" | "blau" | "schwarz" | "reparatur" | "verwarnung"; text: string };
export type AnzeigeStand = {
  /** Beispielwerte (Vorschau und Ausprobieren ohne iRacing) */
  beispiel: boolean;
  delta: { wert: number | null; gegen: string; laufend: string; ziel: string; hinweis: string };
  umfeld: AutoZeile[];
  rang: AutoZeile[];
  rennen: { platz: string; von: string; runde: string; rest: string; x: string; xTon: Ton; flagge: Flagge | null };
  sprit: { menge: string; runden: string; je: string; satz: string; ton: Ton };
  wetter: { strecke: string; luft: string; nass: string; regen: string };
  /** iRacing CarLeftRight: 2 links, 3 rechts, 4 beide, 5 zwei links, 6 zwei rechts */
  seite: number;
  autos: Array<{ a: number; ich: boolean; platz: number | null; box: boolean; runden: number }>;
};
export type BremsVorlage = { stellen: number[]; laengeM: number; quelle: string };
export type KartenBild = { x: number[]; y: number[] };

const LEER_WERT = "–";
/** 2.345 → „2,3k“ */
export const ratingKurz = (ir: number | null | undefined): string => (ir != null && ir > 0 ? `${(Math.floor(ir / 100) / 10).toFixed(1).replace(".", ",")}k` : "");
/** „A 4.99“ → „A 4,99“; ohne Lizenzdaten („R 0.00“ bei KI-Gegnern) leer */
export function lizenzKurz(l: string | null | undefined): string {
  const m = l?.trim().match(/^(Rookie|Pro|R|[A-D]|P|WC)\s*(\d)[.,](\d\d)$/i);
  return !m || (m[2] === "0" && m[3] === "00") ? "" : `${/^r/i.test(m[1]) ? "R" : /^(p|wc)/i.test(m[1]) ? "P" : m[1].toUpperCase()} ${m[2]},${m[3]}`;
}
const klasseKurz = (name: string | undefined): string => (name ?? "").replace(/\b(class|klasse)\b/gi, "").trim().slice(0, 8);
const sek = (s: number): string => `${s < 0 ? "−" : "+"}${Math.abs(s).toFixed(1).replace(".", ",")}`;
const fort = (f: Feld, i: number): number => (f.runde[i] ?? 0) + Math.max(0, f.anteil[i] ?? 0);

type Sekunden = (hinten: number, vorn: number) => number;
/** Mehrere Klassen im Feld? Dann gehört die Klasse an den Namen, und die Rangliste zählt in der eigenen Klasse */
export function mehrereKlassen(fahrer: readonly FahrerInfo[]): boolean {
  let erste: number | null = null;
  for (const x of fahrer) if (x.klasse != null) { if (erste == null) erste = x.klasse; else if (erste !== x.klasse) return true; }
  return false;
}
function zeile(f: Feld, i: number, info: FahrerInfo | undefined, platz: number | null, klassen: boolean): AutoZeile {
  return {
    platz, nummer: info?.nummer ?? "", name: info?.name || `Auto ${i}`, rating: ratingKurz(info?.irating), lizenz: lizenzKurz(info?.lizenz),
    klasse: klassen ? klasseKurz(info?.klasseName) : "", wert: LEER_WERT, runden: 0, box: (f.inBox[i] ?? 0) > 0, ich: i === f.ich,
  };
}
/** Wer ist auf der Strecke direkt vor und hinter dir (nicht nach Platz, sondern was du im Spiegel und durch die Scheibe siehst)?
 *  Von oben nach unten: am weitesten vorn zuerst. */
export function umfeldBauen(f: Feld | null, fahrer: readonly FahrerInfo[], sekunden: Sekunden, rennen: boolean, n = 3): AutoZeile[] {
  const ich = f?.ich, hier = ich != null ? f?.anteil[ich] : null;
  if (!f || ich == null || hier == null || hier < 0) return [];
  const klassen = mehrereKlassen(fahrer), reihe = rennen ? liveReihenfolge(f) : null, kennt = new Map(fahrer.map((x) => [x.idx, x]));
  const platzVon = (i: number): number | null => (reihe && !klassen ? (reihe.indexOf(i) + 1 || null) : (klassen ? f.klassenplatz?.[i] : f.platz[i]) || null);
  const autos: Array<{ i: number; d: number }> = [];
  for (let i = 0; i < f.anteil.length; i++) {
    const a = f.anteil[i];
    if (i === ich || a == null || a < 0 || (fahrer.length > 0 && !kennt.has(i))) continue; // Pace-Car und leere Plätze zählen nicht
    const d = a - hier;
    autos.push({ i, d: d - Math.round(d) });
  }
  const vor = autos.filter((x) => x.d >= 0).sort((a, b) => a.d - b.d).slice(0, n).reverse();
  const hinter = autos.filter((x) => x.d < 0).sort((a, b) => b.d - a.d).slice(0, n);
  const eine = ({ i, d }: { i: number; d: number }): AutoZeile => {
    const z = zeile(f, i, kennt.get(i), platzVon(i), klassen);
    // Sekunden auf der Strecke: eine Runde dazu, damit hinter der Linie nichts negativ wird
    const s = d >= 0 ? sekunden(1 + hier, 1 + hier + d) : -sekunden(1 + hier + d, 1 + hier);
    if (Number.isFinite(s)) z.wert = sek(s);
    if (rennen) z.runden = Math.round(fort(f, i) - fort(f, ich) - d);
    return z;
  };
  const selbst = zeile(f, ich, kennt.get(ich), platzVon(ich), klassen);
  selbst.wert = "du";
  return [...vor.map(eine), selbst, ...hinter.map(eine)];
}
/** Rangliste: die ersten drei und dein Umfeld, zusammen höchstens n Zeilen. Rennen: live nach gefahrener Strecke mit Rückstand auf die
 *  Spitze; Training und Qualifying: nach bester Runde. Bei mehreren Klassen nur deine Klasse. */
export function rangBauen(f: Feld | null, fahrer: readonly FahrerInfo[], sekunden: Sekunden, rennen: boolean, zeitText: (s: number) => string, n = 9): AutoZeile[] {
  if (!f) return [];
  const kennt = new Map(fahrer.map((x) => [x.idx, x])), klassen = mehrereKlassen(fahrer), meine = f.ich != null ? kennt.get(f.ich)?.klasse ?? null : null;
  const dabei = (i: number) => (fahrer.length === 0 || kennt.has(i)) && (!klassen || meine == null || kennt.get(i)?.klasse === meine);
  let reihe: number[];
  if (rennen) reihe = (liveReihenfolge(f) ?? f.platz.flatMap((p, i) => (p != null && p > 0 ? [i] : [])).sort((a, b) => f.platz[a]! - f.platz[b]!)).filter(dabei);
  else reihe = (f.beste ?? []).flatMap((b, i) => (b != null && b > 0 && dabei(i) ? [i] : [])).sort((a, b) => f.beste![a]! - f.beste![b]!);
  if (!reihe.length) return [];
  const k = f.ich != null ? reihe.indexOf(f.ich) : -1, spitze = Math.min(3, reihe.length);
  const nehmen = new Set(Array.from({ length: spitze }, (_, i) => i));
  // danach abwechselnd vor und hinter dir, bis die Tafel voll ist
  const mitte = k >= 0 ? k : spitze;
  for (let r = 0; nehmen.size < Math.min(n, reihe.length) && r <= reihe.length; r++) for (const j of [mitte - r, mitte + r]) if (j >= 0 && j < reihe.length && nehmen.size < n) nehmen.add(j);
  const erster = reihe[0];
  return [...nehmen].sort((a, b) => a - b).map((j) => {
    const i = reihe[j], z = zeile(f, i, kennt.get(i), j + 1, false);
    if (!rennen) z.wert = j === 0 ? zeitText(f.beste![i]!) : `+${(f.beste![i]! - f.beste![erster]!).toFixed(2).replace(".", ",")}`;
    else if (j === 0) z.wert = "Spitze";
    else {
      const d = fort(f, erster) - fort(f, i);
      if (d >= 1) z.wert = `+${Math.floor(d)} ${Math.floor(d) === 1 ? "Runde" : "Runden"}`;
      else { const s = sekunden(fort(f, i), fort(f, erster)); z.wert = Number.isFinite(s) ? sek(Math.max(0, s)) : LEER_WERT; }
    }
    return z;
  });
}

/** Dein Platz (bei mehreren Klassen in deiner Klasse) und wie viele mitfahren. Rennen live, sonst der offizielle Platz */
export function platzBauen(f: Feld | null, fahrer: readonly FahrerInfo[], rennen: boolean): { platz: string; von: string } {
  const ich = f?.ich, leer = { platz: "", von: "" };
  if (!f || ich == null) return leer;
  const klassen = mehrereKlassen(fahrer), meine = fahrer.find((x) => x.idx === ich)?.klasse ?? null, klasse = new Map(fahrer.map((x) => [x.idx, x.klasse ?? null]));
  const zaehlt = (i: number) => !klassen || meine == null || klasse.get(i) === meine;
  const live = rennen ? liveReihenfolge(f)?.filter(zaehlt) : null;
  const platz = live ? live.indexOf(ich) + 1 : (klassen ? f.klassenplatz?.[ich] : f.platz[ich]) ?? 0;
  if (!(platz > 0)) return leer;
  const alle = fahrer.filter((x) => zaehlt(x.idx)).length;
  return { platz: String(platz), von: alle > 1 ? `von ${alle}` : "Platz" };
}
/** Autos für die Streckenkarte: alle auf der Strecke oder in der Box */
export function autosBauen(f: Feld | null, fahrer: readonly FahrerInfo[], rennen: boolean): AnzeigeStand["autos"] {
  if (!f || f.ich == null) return [];
  const ich = f.ich, klassen = mehrereKlassen(fahrer), reihe = rennen && !klassen ? liveReihenfolge(f) : null, kennt = new Set(fahrer.map((x) => x.idx)), hier = f.anteil[ich];
  return f.anteil.flatMap((a, i) => {
    if (a == null || a < 0 || (fahrer.length > 0 && !kennt.has(i))) return [];
    let runden = 0;
    if (rennen && i !== ich && hier != null && hier >= 0) { const d = a - hier; runden = Math.round(fort(f, i) - fort(f, ich) - (d - Math.round(d))); }
    const platz = (reihe ? reihe.indexOf(i) + 1 : klassen ? f.klassenplatz?.[i] : f.platz[i]) || null;
    return [{ a, ich: i === ich, platz: platz != null && platz > 0 ? platz : null, box: (f.inBox[i] ?? 0) > 0, runden }];
  });
}

/** Die wichtigste Flagge (iRacing SessionFlags) – immer mit Wort, nie nur als Farbe */
export function flaggeAus(w: number | null | undefined): Flagge | null {
  const strafe = strafeAus(w);
  if (strafe === "strafe") return { art: "schwarz", text: "Strafe" };
  if (strafe === "reparatur") return { art: "reparatur", text: "Reparatur: Box" };
  if (w == null || !Number.isFinite(w) || w < 0) return null;
  if (w & 0x0010) return { art: "rot", text: "Rot" };
  if (w & 0x0001) return { art: "ziel", text: "Ziel" };
  if (w & (0x0008 | 0x0100 | 0x4000 | 0x8000)) return { art: "gelb", text: "Gelb: Gefahr" };
  if (w & 0x0020) return { art: "blau", text: "Blau: Platz machen" };
  if (strafe === "verwarnung") return { art: "verwarnung", text: "Verwarnung" };
  if (w & 0x0002) return { art: "weiss", text: "Letzte Runde" };
  if (w & 0x0004) return { art: "gruen", text: "Grün" };
  return null;
}

/** 5025 → „1:23:45“, 125 → „2:05“; unbekannt oder unbegrenzt → „“ */
export function restText(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s) || s < 0 || s > 172_800) return "";
  const g = Math.floor(s), h = Math.floor(g / 3600), m = Math.floor((g % 3600) / 60), r = String(g % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

/** Sprit in einem Satz: reicht es, oder wann musst du rein? Ohne Plan (Training, zu wenig Runden) nur Messwerte */
export function spritBauen(liter: number | null | undefined, verbrauch: number | null | undefined, plan: Plan | null): AnzeigeStand["sprit"] {
  const da = liter != null && Number.isFinite(liter) && liter >= 0, je = verbrauch != null && verbrauch > 0 ? verbrauch : null;
  const runden = da && je ? liter / je : null;
  const aus = { menge: da ? mengeText(liter, 1) : LEER_WERT, runden: runden != null ? `${runden.toFixed(1).replace(".", ",")} Runden` : "", je: je ? `${mengeText(je, 2)} je Runde` : "Verbrauch nach der ersten Runde" };
  if (!plan) return { ...aus, satz: runden != null && runden < 2 ? "Bald leer" : "", ton: runden != null && runden < 2 ? "warn" : "ruhig" };
  if (plan.zuSpaet) return (plan.fehltOhneReserve ?? 1) > 0 ? { ...aus, satz: "Letzte Runde: Sprit sparen", ton: "warn" } : { ...aus, satz: "Reicht knapp bis ins Ziel", ton: "warn" };
  if (plan.stopps === 0) return { ...aus, satz: "Reicht bis ins Ziel", ton: "gut" };
  const von = plan.fensterVon, bis = plan.fensterBis, fenster = von == null || bis == null ? "" : von >= bis ? `Box spätestens Runde ${bis}` : `Box Runde ${von} bis ${bis}`;
  return { ...aus, satz: [fenster, plan.liter != null && plan.liter > 0 ? `${mengeText(Math.ceil(plan.liter))} tanken` : ""].filter(Boolean).join(", ") || `Es fehlen ${mengeText(plan.fehlt)}`, ton: "warn" };
}

/** Messpunkte eines Stapels gleichmäßig auf die Zeit davor verteilen (60 je Sekunde), nie vor den letzten Punkt: so läuft die Spur ohne
 *  Stufen und nie rückwärts, auch wenn Stapel zu früh kommen oder die Demo im Zeitraffer läuft */
export function spurZeiten(n: number, letzte: number | null, jetzt: number): number[] {
  const von = Math.min(jetzt, Math.max(letzte ?? -Infinity, jetzt - (n * 1000) / 60));
  return Array.from({ length: n }, (_, i) => von + ((jetzt - von) * (i + 1)) / n);
}

/** Meter bis zum nächsten Bremspunkt (über die Ziellinie hinweg); null ohne Bremspunkte */
export function bremsWeg(v: BremsVorlage | null, anteil: number): number | null {
  if (!v?.stellen.length || !(v.laengeM > 0) || !Number.isFinite(anteil)) return null;
  let best = Infinity;
  for (const s of v.stellen) best = Math.min(best, (s - anteil + 1) % 1);
  return Number.isFinite(best) ? best * v.laengeM : null;
}

/** Karte für die Anzeige: höchstens 240 Punkte, auf 0…1 eingepasst, Seitenverhältnis bleibt */
export function kartenBild(x: ArrayLike<number>, y: ArrayLike<number>, n = 240): KartenBild | null {
  const l = Math.min(x.length, y.length);
  if (l < 20) return null;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < l; i++) {
    if (!Number.isFinite(x[i]) || !Number.isFinite(y[i])) return null;
    x0 = Math.min(x0, x[i]); x1 = Math.max(x1, x[i]); y0 = Math.min(y0, y[i]); y1 = Math.max(y1, y[i]);
  }
  const g = Math.max(x1 - x0, y1 - y0);
  if (!(g > 0)) return null;
  const rx = (1 - (x1 - x0) / g) / 2, ry = (1 - (y1 - y0) / g) / 2, aus: KartenBild = { x: [], y: [] };
  for (let k = 0; k < n; k++) {
    const i = Math.round((k / n) * (l - 1));
    aus.x.push(Math.round((rx + (x[i] - x0) / g) * 1e4) / 1e4);
    aus.y.push(Math.round((ry + (y1 - y[i]) / g) * 1e4) / 1e4); // Norden oben
  }
  return aus;
}
/** Punkt der Karte an einem Streckenanteil (zwischen den Stützstellen gerade) */
export function kartenPunkt(k: KartenBild, anteil: number): { x: number; y: number } {
  const n = k.x.length, p = (((anteil % 1) + 1) % 1) * n, i = Math.floor(p) % n, j = (i + 1) % n, f = p - Math.floor(p);
  return { x: k.x[i] + (k.x[j] - k.x[i]) * f, y: k.y[i] + (k.y[j] - k.y[i]) * f };
}

// ---------------------------------------------------------------- Aufbau, den das Fenster über dem Spiel bekommt
export type Aufbau = { teile: Geltend[]; deckkraft: number; bremse: BremsVorlage | null; karte: KartenBild | null };
