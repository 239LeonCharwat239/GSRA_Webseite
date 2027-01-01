// Anzeigen über dem Spiel (Wünsche 23./24.12.: „Anzeigen über dem Spiel können wir jetzt einbauen“): was gerade gezeigt wird –
// ohne DOM, damit es getestet werden kann. Welche es gibt, ihre Einstellungen und Plätze stehen in anzeigen-wahl.ts, die graue
// Vorlage in anzeigen-vorlage.ts. Gezeichnet wird in anzeigen-bild.ts (dieselben Anzeigen in der Vorschau der App und im
// durchsichtigen Fenster über iRacing), das Fenster selbst gehört anzeigen.rs.
//
// Stufen: Paddock bekommt Abstände, Delta und Pedale an festen, geprüften Plätzen. Pole bekommt alle Anzeigen mit eigener Anordnung.
// Gezeigt wird nur, was iRacing wirklich liefert: Reifentemperatur und Profil misst iRacing erst beim Halt – deshalb gibt es dafür
// bewusst keine Live-Anzeige.
import type { FahrerInfo, Feld } from "./typen.ts";
import { liveReihenfolge } from "./feld-live.ts";
import { strafeAus } from "./fahrer-info.ts";
import { mengeText } from "./einheiten.ts";
import type { Plan } from "./strategie.ts";
import type { Geltend, Stil } from "./anzeigen-wahl.ts";
export * from "./anzeigen-wahl.ts";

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
  /** letzte Rundenzeit („1:37,4“), leer wenn unbekannt */
  letzte?: string;
  /** 1 = der Abstand wird kleiner, −1 = er wird größer, 0 = gleich oder unbekannt */
  trend?: number;
  /** Nummer der Klasse (0 = schnellste) für den farbigen Rand; fehlt bei nur einer Klasse */
  klasseNr?: number;
};
export type Flagge = { art: "ziel" | "weiss" | "gruen" | "gelb" | "rot" | "blau" | "schwarz" | "reparatur" | "verwarnung"; text: string };
export type AnzeigeStand = {
  /** Beispielwerte (Vorschau und Ausprobieren ohne iRacing) */
  beispiel: boolean;
  delta: { wert: number | null; gegen: string; laufend: string; ziel: string; hinweis: string };
  umfeld: AutoZeile[];
  rang: AutoZeile[];
  rennen: {
    platz: string; von: string; runde: string; rest: string; x: string; xTon: Ton; flagge: Flagge | null;
    /** Stärke des Felds („2,4k“), geschätzte iRating-Änderung („+34“), gefahrener Anteil des Rennens 0…1 */
    staerke?: string; prognose?: string; anteil?: number | null;
  };
  sprit: {
    menge: string; runden: string; je: string; satz: string; ton: Ton;
    /** Box-Fenster in Runden; null, wenn es keinen Stopp braucht oder noch nichts feststeht */
    fenster?: { jetzt: number; von: number; bis: number; ende: number } | null;
  };
  wetter: { strecke: string; luft: string; nass: string; regen: string; wind?: string; /** woher der Wind kommt, gemessen an deiner Fahrtrichtung (Bogenmaß, 0 = von vorn, im Uhrzeigersinn) */ windWinkel?: number | null };
  /** iRacing CarLeftRight: 2 links, 3 rechts, 4 beide, 5 zwei links, 6 zwei rechts */
  seite: number;
  /** Wie viele Meter liegt das nächste Auto vor (+) oder hinter (−) dir? null, wenn niemand neben dir ist */
  seiteM?: number | null;
  autos: Array<{ a: number; ich: boolean; platz: number | null; box: boolean; runden: number; nummer?: string; klasseNr?: number }>;
  /** Titelzeilen: Art der Sitzung, Stärke des Felds */
  kopf?: { sitzung: string; staerke: string };
  /** Letzte Runden, neueste zuerst */
  zeiten?: RundenZeile[];
  /** Drehzahl zum Hochschalten und ab wann es blinkt (vom Auto); null, wenn iRacing sie nicht nennt */
  schalt?: { bei: number; blitz: number } | null;
  /** Lenkrad deines Autos */
  form?: LenkradForm;
};
export type RundenZeile = { nr: number; zeit: string; diff: string; art: "beste" | "gut" | "langsam" | "ungueltig" };
export type LenkradForm = "gt" | "formel" | "rund";
export type BremsVorlage = { stellen: number[]; laengeM: number; quelle: string };
/** Kurvennummern als [Streckenanteil, „4“] */
export type KartenBild = { x: number[]; y: number[]; kurven?: Array<[number, string]> };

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
/** Klassen nach Tempo: die schnellste bekommt 0 – bei nur einer Klasse leer */
export function klassenNummern(fahrer: readonly FahrerInfo[]): Map<number, number> {
  const zeit = new Map<number, number>();
  for (const x of fahrer) if (x.klasse != null) zeit.set(x.klasse, Math.min(zeit.get(x.klasse) ?? Infinity, x.klasseZeit ?? Infinity));
  return zeit.size < 2 ? new Map() : new Map([...zeit].sort((a, b) => a[1] - b[1] || a[0] - b[0]).map(([k], i) => [k, i]));
}
/** Kurze Rundenzeit für die Tafel: „1:37,4“ */
const zeitKurz = (s: number | null | undefined): string => {
  if (s == null || !(s > 5) || s > 3600) return "";
  const z = Math.round(s * 10), m = Math.floor(z / 600);
  return `${m ? `${m}:` : ""}${String(Math.floor((z % 600) / 10)).padStart(m ? 2 : 1, "0")},${z % 10}`;
};
/** Wird der Abstand kleiner? Vergleicht mit dem Stand vor rund vier Sekunden; erst ab zwei Zehnteln, sonst flackert der Pfeil */
export class AbstandTrend {
  private readonly alt = new Map<number, Array<{ t: number; d: number }>>();
  merken(i: number, t: number, d: number): void {
    const l = this.alt.get(i) ?? [], letzter = l.at(-1);
    if (letzter && (t < letzter.t || t - letzter.t > 5 || Math.abs(d - letzter.d) > 5)) l.length = 0; // Rücksprung, Lücke oder anderes Auto auf dem Platz
    if (!l.length || t - l[l.length - 1].t >= 0.45) l.push({ t, d });
    while (l.length > 1 && t - l[1].t >= 4) l.shift();
    this.alt.set(i, l);
  }
  von(i: number): number {
    const l = this.alt.get(i);
    if (!l || l.length < 2 || l[l.length - 1].t - l[0].t < 2) return 0;
    const d = Math.abs(l[l.length - 1].d) - Math.abs(l[0].d);
    return d < -0.2 ? 1 : d > 0.2 ? -1 : 0;
  }
  leeren(): void { this.alt.clear(); }
}
function zeile(f: Feld, i: number, info: FahrerInfo | undefined, platz: number | null, klassen: boolean, nummern?: Map<number, number>): AutoZeile {
  const kn = info?.klasse != null ? nummern?.get(info.klasse) : undefined;
  return {
    ...(kn != null ? { klasseNr: kn } : {}), letzte: zeitKurz(f.letzte?.[i]),
    platz, nummer: info?.nummer ?? "", name: info?.name || `Auto ${i}`, rating: ratingKurz(info?.irating), lizenz: lizenzKurz(info?.lizenz),
    klasse: klassen ? klasseKurz(info?.klasseName) : "", wert: LEER_WERT, runden: 0, box: (f.inBox[i] ?? 0) > 0, ich: i === f.ich,
  };
}
/** Wer ist auf der Strecke direkt vor und hinter dir (nicht nach Platz, sondern was du im Spiegel und durch die Scheibe siehst)?
 *  Von oben nach unten: am weitesten vorn zuerst. */
export function umfeldBauen(f: Feld | null, fahrer: readonly FahrerInfo[], sekunden: Sekunden, rennen: boolean, n = 3, trend: AbstandTrend | null = null): AutoZeile[] {
  const ich = f?.ich, hier = ich != null ? f?.anteil[ich] : null;
  if (!f || ich == null || hier == null || hier < 0) return [];
  const klassen = mehrereKlassen(fahrer), nummern = klassenNummern(fahrer), reihe = rennen ? liveReihenfolge(f) : null, kennt = new Map(fahrer.map((x) => [x.idx, x]));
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
    const z = zeile(f, i, kennt.get(i), platzVon(i), klassen, nummern);
    // Sekunden auf der Strecke: eine Runde dazu, damit hinter der Linie nichts negativ wird
    const s = d >= 0 ? sekunden(1 + hier, 1 + hier + d) : -sekunden(1 + hier + d, 1 + hier);
    if (Number.isFinite(s)) {
      z.wert = sek(s);
      if (trend && f.zeit != null) { trend.merken(i, f.zeit, s); z.trend = trend.von(i); }
    }
    if (rennen) z.runden = Math.round(fort(f, i) - fort(f, ich) - d);
    return z;
  };
  const selbst = zeile(f, ich, kennt.get(ich), platzVon(ich), klassen, nummern);
  selbst.wert = "du";
  return [...vor.map(eine), selbst, ...hinter.map(eine)];
}
/** Rangliste: die ersten drei und dein Umfeld, zusammen höchstens n Zeilen. Rennen: live nach gefahrener Strecke mit Rückstand auf die
 *  Spitze; Training und Qualifying: nach bester Runde. Bei mehreren Klassen nur deine Klasse. */
export function rangBauen(f: Feld | null, fahrer: readonly FahrerInfo[], sekunden: Sekunden, rennen: boolean, zeitText: (s: number) => string, n = 9, davonSpitze = 3, zumVordermann = false): AutoZeile[] {
  if (!f) return [];
  const kennt = new Map(fahrer.map((x) => [x.idx, x])), klassen = mehrereKlassen(fahrer), meine = f.ich != null ? kennt.get(f.ich)?.klasse ?? null : null;
  const dabei = (i: number) => (fahrer.length === 0 || kennt.has(i)) && (!klassen || meine == null || kennt.get(i)?.klasse === meine);
  let reihe: number[];
  if (rennen) reihe = (liveReihenfolge(f) ?? f.platz.flatMap((p, i) => (p != null && p > 0 ? [i] : [])).sort((a, b) => f.platz[a]! - f.platz[b]!)).filter(dabei);
  else reihe = (f.beste ?? []).flatMap((b, i) => (b != null && b > 0 && dabei(i) ? [i] : [])).sort((a, b) => f.beste![a]! - f.beste![b]!);
  if (!reihe.length) return [];
  const k = f.ich != null ? reihe.indexOf(f.ich) : -1, spitze = Math.min(davonSpitze, n, reihe.length);
  const nehmen = new Set(Array.from({ length: spitze }, (_, i) => i));
  // danach abwechselnd vor und hinter dir, bis die Tafel voll ist
  const mitte = k >= 0 ? k : spitze;
  for (let r = 0; nehmen.size < Math.min(n, reihe.length) && r <= reihe.length; r++) for (const j of [mitte - r, mitte + r]) if (j >= 0 && j < reihe.length && nehmen.size < n) nehmen.add(j);
  const erster = reihe[0];
  return [...nehmen].sort((a, b) => a - b).map((j) => {
    const i = reihe[j], z = zeile(f, i, kennt.get(i), j + 1, false), gegen = zumVordermann && j > 0 ? reihe[j - 1] : erster;
    if (!rennen) z.wert = j === 0 ? zeitText(f.beste![i]!) : `+${(f.beste![i]! - f.beste![gegen]!).toFixed(2).replace(".", ",")}`;
    else if (j === 0) z.wert = "Spitze";
    else {
      const d = fort(f, gegen) - fort(f, i);
      if (d >= 1) z.wert = `+${Math.floor(d)} ${Math.floor(d) === 1 ? "Runde" : "Runden"}`;
      else { const s = sekunden(fort(f, i), fort(f, gegen)); z.wert = Number.isFinite(s) ? sek(Math.max(0, s)) : LEER_WERT; }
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
/** Dein Platz als Zahl, bei mehreren Klassen der in deiner Klasse – iRating und Fortschritt zählen je Klasse (Fund 31.12.: dort
 *  stand der Gesamtplatz neben der Größe der Klasse, „P18 von 12“) */
export const klassenPlatz = (f: Feld | null, fahrer: readonly FahrerInfo[], rennen: boolean): number | null => Number(platzBauen(f, fahrer, rennen).platz) || null;
/** Autos für die Streckenkarte: alle auf der Strecke oder in der Box */
export function autosBauen(f: Feld | null, fahrer: readonly FahrerInfo[], rennen: boolean): AnzeigeStand["autos"] {
  if (!f || f.ich == null) return [];
  const ich = f.ich, klassen = mehrereKlassen(fahrer), nummern = klassenNummern(fahrer), reihe = rennen && !klassen ? liveReihenfolge(f) : null, kennt = new Map(fahrer.map((x) => [x.idx, x])), hier = f.anteil[ich];
  return f.anteil.flatMap((a, i) => {
    if (a == null || a < 0 || (fahrer.length > 0 && !kennt.has(i))) return [];
    let runden = 0;
    if (rennen && i !== ich && hier != null && hier >= 0) { const d = a - hier; runden = Math.round(fort(f, i) - fort(f, ich) - (d - Math.round(d))); }
    const platz = (reihe ? reihe.indexOf(i) + 1 : klassen ? f.klassenplatz?.[i] : f.platz[i]) || null;
    const info = kennt.get(i), kn = info?.klasse != null ? nummern.get(info.klasse) : undefined;
    return [{ a, ich: i === ich, platz: platz != null && platz > 0 ? platz : null, box: (f.inBox[i] ?? 0) > 0, runden, nummer: info?.nummer ?? "", ...(kn != null ? { klasseNr: kn } : {}) }];
  });
}
/** Das Auto neben dir: Wie viele Meter liegt es vor (+) oder hinter (−) dir? iRacing meldet nur links oder rechts; die Meter kommen aus
 *  der Lage auf der Strecke. Nur Autos bis 12 Meter, nur solange iRacing eines neben dir meldet */
export function nebenMeter(f: Feld | null, seite: number, laengeM: number | null): number | null {
  if (!f || f.ich == null || !(seite >= 2 && seite <= 6) || !laengeM) return null;
  const hier = f.anteil[f.ich];
  if (hier == null || hier < 0) return null;
  let best: number | null = null;
  f.anteil.forEach((a, i) => {
    if (i === f.ich || a == null || a < 0 || (f.inBox[i] ?? 0) > 0) return;
    const d = a - hier, m = (d - Math.round(d)) * laengeM;
    if (Math.abs(m) <= 12 && (best == null || Math.abs(m) < Math.abs(best))) best = m;
  });
  return best;
}
/** Letzte Runden, neueste zuerst; Vergleich mit der Bestzeit bei ähnlicher Nässe */
export function zeitenBauen(runden: ReadonlyArray<{ nr: number; zeit: number; gueltig: boolean }>, beste: { nr: number; zeit: number } | null, zeitText: (s: number) => string, n = 10): RundenZeile[] {
  return runden.slice(-n).reverse().map((r) => {
    const d = beste ? r.zeit - beste.zeit : null, ist = beste != null && r.nr === beste.nr && r.zeit === beste.zeit; // die Nummern beginnen je Sitzung neu
    return { nr: r.nr, zeit: zeitText(r.zeit), diff: ist ? "Bestzeit" : !r.gueltig ? "zählt nicht" : d == null ? "" : `${d <= -0.005 ? "−" : "+"}${Math.abs(d).toFixed(2).replace(".", ",")}`, art: ist ? "beste" : !r.gueltig ? "ungueltig" : d != null && d < 0.5 ? "gut" : "langsam" };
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
export function spritBauen(liter: number | null | undefined, verbrauch: number | null | undefined, plan: Plan | null, runde: number | null = null): AnzeigeStand["sprit"] {
  const da = liter != null && Number.isFinite(liter) && liter >= 0, je = verbrauch != null && verbrauch > 0 ? verbrauch : null;
  const runden = da && je ? liter / je : null;
  const aus = { menge: da ? mengeText(liter, 1) : LEER_WERT, runden: runden != null ? `${runden.toFixed(1).replace(".", ",")} Runden` : "", je: je ? `${mengeText(je, 2)} je Runde` : "Verbrauch nach der ersten Runde" };
  if (!plan) return { ...aus, satz: runden != null && runden < 2 ? "Bald leer" : "", ton: runden != null && runden < 2 ? "warn" : "ruhig" };
  if (plan.zuSpaet) return (plan.fehltOhneReserve ?? 1) > 0 ? { ...aus, satz: "Letzte Runde: Sprit sparen", ton: "warn" } : { ...aus, satz: "Reicht knapp bis ins Ziel", ton: "warn" };
  if (plan.stopps === 0) return { ...aus, satz: "Reicht bis ins Ziel", ton: "gut" };
  const von = plan.fensterVon, bis = plan.fensterBis, bild = von != null && bis != null && runde != null && bis >= von && bis >= runde ? { jetzt: runde, von, bis, ende: Math.max(bis, plan.zielRunde ?? runde + Math.max(1, Math.round(plan.runden))) } : null, fenster = von == null || bis == null ? "" : von >= bis ? `Box spätestens Runde ${bis}` : `Box Runde ${von} bis ${bis}`;
  return { ...aus, fenster: bild, satz: [fenster, plan.liter != null && plan.liter > 0 ? `${mengeText(Math.ceil(plan.liter))} tanken` : ""].filter(Boolean).join(", ") || `Es fehlen ${mengeText(plan.fehlt)}`, ton: "warn" };
}

/** Schaltlichter: Anteil 0…1 (ab 86 % der Schaltdrehzahl geht das erste an), blinkt ab der Blinkdrehzahl des Autos */
export function lichterStand(rpm: number | null | undefined, s: AnzeigeStand["schalt"]): { anteil: number; blinkt: boolean } | null {
  if (!s || rpm == null || !(s.bei > 0)) return null;
  const ab = s.bei * 0.86;
  return { anteil: Math.max(0, Math.min(1, (rpm - ab) / (s.bei - ab))), blinkt: rpm >= Math.max(s.blitz, s.bei) };
}
/** Form des Lenkrads nach dem Namen des Autos: Formel und Prototypen haben Griffe, Stock Cars und Oldtimer einen runden Kranz */
export function lenkradForm(auto: string | null | undefined): LenkradForm {
  const n = auto ?? "";
  if (/nascar|stock car|late model|street stock|legends|modified|silver crown|sprint car|midget|dirt|lotus (49|79)|skip barber|vee\b|miata|mx-5|solstice|jetta|clio|gr86|spec racer|srx|gen ?4|supercar/i.test(n)) return "rund";
  return /formula|formel|\bfia f4|\bf[1-4]\b|\bfr ?[23]|indy|dallara (ir|dw|f3|il)|\bir-?0[0-9]|\bw1[0-9]\b|mp4|fw31|usf|super ?formula|\bsf(23|l)|gtp|lmdh|499p|963|arx|m hybrid|v-series\.r|lmp|919|r18|radical/i.test(n) ? "formel" : "gt";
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

/** Was die Anzeigen an Zeilen brauchen – nur das wird gerechnet */
export type StandWunsch = { zeilen: number; spitze: number; zumVordermann: boolean };

// ---------------------------------------------------------------- Aufbau, den das Fenster über dem Spiel bekommt
export type Aufbau = { teile: Geltend[]; deckkraft: number; stil: Stil; logo: boolean; bremse: BremsVorlage | null; karte: KartenBild | null; /** seltener zeichnen, das Spiel braucht die Grafikkarte */ sparsam?: boolean };
