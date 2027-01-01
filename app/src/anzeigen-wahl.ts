// Welche Anzeigen es gibt, was man an ihnen einstellen kann und wo sie liegen (Wunsch 29.12.: „noch mehr unterschiedliche
// Möglichkeiten zur Anpassung“). Rein rechnend, ohne DOM. Jede Einstellung steht als Zeile in OPTIONEN: daraus entstehen die
// Regler der Einstellseite und die strenge Prüfung des Gespeicherten – eine neue Einstellung braucht nur eine neue Zeile.

export type AnzeigeArt =
  | "abstand" | "delta" | "pedale" | "rennen" | "rangliste" | "sprit" | "karte" | "neben" | "bremse" | "wetter" | "funk"
  | "lenkrad" | "schalten" | "zeiten" | "kraefte";
export type AnzeigeInfo = {
  art: AnzeigeArt; name: string; text: string; pole: boolean;
  /** Größe bei 1080 Zeilen Bildhöhe mit den Einstellungen ab Werk (masseVon rechnet sie für andere um) */
  b: number; h: number;
  /** Mitte der Anzeige: x in halben Breiten des mittleren Bildschirms (−1 = linker Rand, +1 = rechter), y von oben 0…1 */
  x: number; y: number;
  /** ab Werk eingeschaltet */
  an: boolean;
  /** Überschrift in der Auswahl */
  gruppe: "Rennen" | "Fahren" | "Drumherum";
};
export const ANZEIGEN: readonly AnzeigeInfo[] = [
  { art: "abstand", gruppe: "Rennen", name: "Autos um dich herum", text: "Wer vor und hinter dir fährt, mit Sekunden, iRating, Lizenz und wer näher kommt", pole: false, b: 430, h: 256, x: 0.76, y: 0.86, an: true },
  { art: "delta", gruppe: "Fahren", name: "Delta und Rundenzeit", text: "Schneller oder langsamer als deine Bestzeit, live an jeder Stelle", pole: false, b: 330, h: 104, x: 0, y: 0.165, an: true },
  { art: "pedale", gruppe: "Fahren", name: "Pedale und Lenkrad", text: "Drehzahl, Gang, Gas, Bremse und Lenkrad, dahinter in Grau: so fährt die beste Runde", pole: false, b: 604, h: 150, x: 0, y: 0.92, an: true },
  { art: "rennen", gruppe: "Rennen", name: "Rennen", text: "Platz, Runde, Restzeit, deine X und die Flagge", pole: true, b: 400, h: 82, x: -0.776, y: 0.06, an: true },
  { art: "rangliste", gruppe: "Rennen", name: "Rangliste", text: "Die Spitze und dein Umfeld in deiner Klasse, live gerechnet", pole: true, b: 482, h: 316, x: -0.735, y: 0.268, an: true },
  { art: "sprit", gruppe: "Rennen", name: "Sprit und Box-Fenster", text: "Reicht es bis ins Ziel? Wenn nicht: wann du in die Box musst", pole: true, b: 350, h: 150, x: -0.8, y: 0.9, an: true },
  { art: "karte", gruppe: "Drumherum", name: "Streckenkarte", text: "Alle Autos auf der Strecke, du in Gelb", pole: true, b: 290, h: 290, x: 0.832, y: 0.16, an: true },
  { art: "neben", gruppe: "Rennen", name: "Auto neben dir", text: "Leuchtet links oder rechts und zeigt, wie weit das Auto neben dir ist", pole: true, b: 760, h: 190, x: 0, y: 0.52, an: true },
  { art: "bremse", gruppe: "Fahren", name: "Bremspunkt", text: "Zählt bis zum Bremspunkt der besten Runde herunter, wie eine Startampel", pole: true, b: 330, h: 60, x: 0, y: 0.27, an: true },
  { art: "lenkrad", gruppe: "Fahren", name: "Lenkrad", text: "Dein Lenkrad groß, mit Winkel und dem Einschlag der besten Runde", pole: true, b: 196, h: 212, x: -0.45, y: 0.885, an: false },
  { art: "schalten", gruppe: "Fahren", name: "Schaltlichter", text: "Leuchten, wenn du hochschalten sollst, mit Gang und Drehzahl", pole: true, b: 440, h: 54, x: 0, y: 0.055, an: false },
  { art: "zeiten", gruppe: "Fahren", name: "Letzte Runden", text: "Deine letzten Rundenzeiten mit Abstand zur Bestzeit", pole: true, b: 300, h: 200, x: -0.828, y: 0.565, an: false },
  { art: "kraefte", gruppe: "Fahren", name: "Kräfte", text: "Wie stark du bremst, lenkst und beschleunigst, als Punkt im Kreis", pole: true, b: 176, h: 196, x: 0.4265, y: 0.885, an: false },
  { art: "wetter", gruppe: "Drumherum", name: "Wetter", text: "Strecke, Luft, Nässe, Regen und woher der Wind kommt", pole: true, b: 395, h: 76, x: 0.785, y: 0.35, an: false },
  { art: "funk", gruppe: "Drumherum", name: "Funk zum Mitlesen", text: "Was dein Renningenieur gerade sagt, als Text", pole: true, b: 560, h: 84, x: 0, y: 0.79, an: false },
];
export const anzeigeInfo = (art: AnzeigeArt): AnzeigeInfo => ANZEIGEN.find((a) => a.art === art)!;
export const istAnzeige = (x: unknown): x is AnzeigeArt => typeof x === "string" && ANZEIGEN.some((a) => a.art === x);

// ---------------------------------------------------------------- Einstellungen je Anzeige
export type Option =
  | { id: string; art: "ja"; name: string; wert: boolean }
  | { id: string; art: "zahl"; name: string; min: number; max: number; schritt: number; wert: number; einheit: string }
  | { id: string; art: "wahl"; name: string; wahl: ReadonlyArray<readonly [string, string]>; wert: string };
export type OptionWert = boolean | number | string;
export type OptionWerte = Record<string, OptionWert>;

const ja = (id: string, name: string, wert = true): Option => ({ id, art: "ja", name, wert });
const zahl = (id: string, name: string, min: number, max: number, wert: number, einheit = "", schritt = 1): Option => ({ id, art: "zahl", name, min, max, schritt, wert, einheit });
const wahl = (id: string, name: string, wert: string, ...w: Array<readonly [string, string]>): Option => ({ id, art: "wahl", name, wahl: w, wert });
const KOPF = ja("kopf", "Titelzeile");
/** gilt für jede Anzeige: Hintergrund und eigene Deckkraft (−1 = wie alle) */
export const GEMEINSAM: readonly Option[] = [
  wahl("flaeche", "Hintergrund", "wie", ["wie", "Wie alle"], ["renn", "GSRA"], ["glas", "Glas"], ["voll", "Dunkel"], ["ohne", "Keiner"]),
  zahl("deck", "Deckkraft", -1, 100, -1, "%"),
];
export const OPTIONEN: Record<AnzeigeArt, readonly Option[]> = {
  abstand: [
    zahl("vorn", "Autos vor dir", 1, 6, 3), zahl("hinten", "Autos hinter dir", 1, 6, 3), wahl("zeile", "Zeilen", "normal", ["eng", "Eng"], ["normal", "Normal"], ["weit", "Groß"]),
    KOPF, ja("trend", "Wer näher kommt"), ja("nummer", "Startnummer"), ja("lizenz", "Lizenz"), ja("irating", "iRating"), ja("letzte", "Letzte Runde", false),
  ],
  rangliste: [
    zahl("zeilen", "Zeilen", 5, 20, 9), zahl("spitze", "Davon die Spitze", 1, 5, 3), wahl("zu", "Abstand", "spitze", ["spitze", "Zur Spitze"], ["vor", "Zum Vordermann"]), wahl("zeile", "Zeilen", "normal", ["eng", "Eng"], ["normal", "Normal"], ["weit", "Groß"]),
    KOPF, ja("nummer", "Startnummer"), ja("lizenz", "Lizenz", false), ja("irating", "iRating"), ja("letzte", "Letzte Runde", false),
  ],
  delta: [
    wahl("stellen", "Genauigkeit", "2", ["1", "Zehntel"], ["2", "Hundertstel"], ["3", "Tausendstel"]), wahl("weite", "Balken voll bei", "1", ["0.5", "0,5 s"], ["1", "1 s"], ["2", "2 s"]),
    ja("balken", "Balken"), ja("verlauf", "Verlauf dahinter"), ja("zeiten", "Rundenzeiten"),
  ],
  pedale: [
    wahl("gegen", "Graue Vorlage", "beste", ["beste", "Schnellste Runde"], ["naechste", "Nächster Schritt"], ["eigen", "Deine Bestzeit"]), ja("vorlage", "Vorlage zeigen"), ja("vorlageGas", "Gas der Vorlage"), zahl("voraus", "Vorausschau", 0, 3, 1.5, "s", 0.5), zahl("zurueck", "Rückblick", 2, 10, 4, "s"),
    ja("lenkrad", "Lenkrad"), ja("gang", "Drehzahl, Gang, Tempo"), ja("balken", "Pedal-Balken"), ja("lichter", "Schaltlichter"), ja("lenkspur", "Lenkung als Linie", false), ja("kupplung", "Kupplung", false),
    wahl("dicke", "Linien", "normal", ["fein", "Fein"], ["normal", "Normal"], ["dick", "Dick"]),
  ],
  lenkrad: [wahl("form", "Form", "auto", ["auto", "Wie dein Auto"], ["gt", "GT"], ["formel", "Formel"], ["rund", "Rund"]), ja("winkel", "Winkel in Grad"), ja("vorlage", "Einschlag der besten Runde")],
  schalten: [wahl("form", "Form", "punkte", ["punkte", "Punkte"], ["balken", "Balken"]), ja("gang", "Gang"), ja("drehzahl", "Drehzahl")],
  rennen: [ja("platz", "Platz"), ja("runde", "Runde"), ja("rest", "Restzeit"), ja("x", "Deine X"), ja("staerke", "Stärke des Felds", false), ja("prognose", "iRating-Prognose", false), ja("fortschritt", "Fortschritt des Rennens")],
  sprit: [KOPF, ja("fenster", "Box-Fenster als Balken"), ja("je", "Verbrauch je Runde"), ja("satz", "Was zu tun ist")],
  karte: [
    wahl("zeigt", "Autos zeigen", "platz", ["platz", "Platz"], ["nummer", "Startnummer"], ["punkte", "Nur Punkte"]), wahl("dicke", "Strecke", "normal", ["fein", "Fein"], ["normal", "Normal"], ["dick", "Dick"]),
    wahl("drehen", "Drehen", "0", ["0", "Norden oben"], ["90", "90 Grad"], ["180", "180 Grad"], ["270", "270 Grad"]), ja("kurven", "Kurvennummern", false),
  ],
  neben: [wahl("form", "Form", "balken", ["balken", "Leuchtbalken"], ["pfeile", "Pfeile"]), ja("meter", "Wie weit daneben")],
  bremse: [wahl("form", "Form", "ampel", ["ampel", "Startampel"], ["balken", "Balken"]), wahl("ab", "Zeigen ab", "200", ["100", "100 m"], ["150", "150 m"], ["200", "200 m"], ["300", "300 m"])],
  wetter: [ja("strecke", "Strecke"), ja("luft", "Luft"), ja("nass", "Fahrbahn"), ja("regen", "Regen"), ja("wind", "Wind")],
  funk: [zahl("dauer", "Bleibt stehen", 4, 20, 9, "s"), zahl("zeilen", "Zeilen", 1, 4, 2)],
  zeiten: [zahl("zeilen", "Runden", 3, 10, 5), KOPF, ja("abstand", "Abstand zur Bestzeit")],
  kraefte: [wahl("skala", "Kreis bis", "3", ["2", "2 g"], ["3", "3 g"], ["4", "4 g"], ["6", "6 g"]), ja("spur", "Spur der letzten Sekunden"), ja("werte", "Werte")],
};
export const alleOptionen = (art: AnzeigeArt): readonly Option[] => [...OPTIONEN[art], ...GEMEINSAM];
/** Die Karte steht ab Werk frei im Bild, ohne Kasten */
const EIGEN: Partial<Record<AnzeigeArt, OptionWerte>> = { karte: { flaeche: "ohne" } };
const standardWerte = new Map<AnzeigeArt, OptionWerte>();
export function optionenStandard(art: AnzeigeArt): OptionWerte {
  let s = standardWerte.get(art);
  if (!s) standardWerte.set(art, (s = { ...Object.fromEntries(alleOptionen(art).map((o) => [o.id, o.wert])), ...EIGEN[art] }));
  return { ...s };
}
/** Gilt der Wert für diese Einstellung? Unbekanntes und Unmögliches wird null */
export function optionPruefen(o: Option, roh: unknown): OptionWert | null {
  if (o.art === "ja") return typeof roh === "boolean" ? roh : null;
  if (o.art === "wahl") return typeof roh === "string" && o.wahl.some(([w]) => w === roh) ? roh : null;
  return typeof roh === "number" && Number.isFinite(roh) ? Math.max(o.min, Math.min(o.max, Math.round(roh / o.schritt) * o.schritt)) : null;
}
export function optionenPruefen(art: AnzeigeArt, roh: unknown): OptionWerte {
  const aus = optionenStandard(art);
  if (!roh || typeof roh !== "object") return aus;
  const r = roh as Record<string, unknown>;
  for (const o of alleOptionen(art)) {
    const w = Object.hasOwn(r, o.id) ? optionPruefen(o, r[o.id]) : null;
    if (w != null) aus[o.id] = w;
  }
  return aus;
}

// ---------------------------------------------------------------- Was gespeichert wird (nur auf diesem PC, streng geprüft)
export type Teil = { an: boolean; x: number; y: number; g: number; o: OptionWerte };
export type Teile = Record<AnzeigeArt, Teil>;
/** Aussehen aller Anzeigen: GSRA (dunkles Blau mit Lichtkante), Glas, Dunkel, ohne Fläche */
export type Stil = "renn" | "glas" | "voll" | "ohne";
export const STILE: ReadonlyArray<readonly [Stil, string]> = [["renn", "GSRA"], ["glas", "Glas"], ["voll", "Dunkel"], ["ohne", "Ohne Fläche"]];
/** Eigene Anordnung je Sitzung: „immer“ gilt, solange `je` aus ist */
export type Satz = "immer" | "training" | "quali" | "rennen";
export const SAETZE: ReadonlyArray<readonly [Satz, string]> = [["training", "Training"], ["quali", "Qualifying"], ["rennen", "Rennen"]];
/** Fläche in der VR-Brille, Längen in Metern (vr.rs prüft dieselben Grenzen noch einmal) */
export type VrLage = { breite: number; abstand: number; hoehe: number; woelbung: number };
export const VR_GRENZEN: Readonly<Record<keyof VrLage, readonly [number, number]>> = { breite: [0.6, 5], abstand: [0.5, 4], hoehe: [-1, 1], woelbung: [0, 1] };
export const VR_STANDARD: Readonly<VrLage> = { breite: 2.2, abstand: 1.4, hoehe: -0.05, woelbung: 0.6 };
export type AnzeigenWahl = { an: boolean; deckkraft: number; stil: Stil; /** GSRA-Logo in den Anzeigen (Wunsch 29.12.: im kostenlosen Konto immer) */ logo: boolean; je: boolean; saetze: Record<Satz, Teile>; vr: { an: boolean } & VrLage };
export const GROESSE = { min: 0.5, max: 2 } as const;
export const DECKKRAFT = { min: 0.1, max: 1 } as const;
/** x reicht bis zu den Seitenbildschirmen (drei Bildschirme) */
const X_MAX = 3.2;
const zwischen = (x: unknown, von: number, bis: number, sonst: number): number => (typeof x === "number" && Number.isFinite(x) ? Math.max(von, Math.min(bis, x)) : sonst);

export const teilStandard = (art: AnzeigeArt): Teil => { const a = anzeigeInfo(art); return { an: a.an, x: a.x, y: a.y, g: 1, o: optionenStandard(art) }; };
export const teileStandard = (): Teile => Object.fromEntries(ANZEIGEN.map((a) => [a.art, teilStandard(a.art)])) as Teile;
export const wahlStandard = (): AnzeigenWahl => ({ an: false, deckkraft: 0.82, stil: "renn", logo: true, je: false, saetze: { immer: teileStandard(), training: teileStandard(), quali: teileStandard(), rennen: teileStandard() }, vr: { an: true, ...VR_STANDARD } });
export function teilPruefen(art: AnzeigeArt, roh: unknown): Teil {
  const s = teilStandard(art);
  if (!roh || typeof roh !== "object") return s;
  const q = roh as Record<string, unknown>;
  return { an: typeof q.an === "boolean" ? q.an : s.an, x: zwischen(q.x, -X_MAX, X_MAX, s.x), y: zwischen(q.y, 0, 1, s.y), g: zwischen(q.g, GROESSE.min, GROESSE.max, 1), o: optionenPruefen(art, q.o) };
}
function teilePruefen(roh: unknown): Teile {
  const r = (roh && typeof roh === "object" ? roh : {}) as Record<string, unknown>;
  return Object.fromEntries(ANZEIGEN.map((a) => [a.art, teilPruefen(a.art, Object.hasOwn(r, a.art) ? r[a.art] : null)])) as Teile;
}
/** Gespeichertes prüfen: Unbekanntes fällt weg, jede Zahl bleibt in ihren Grenzen. Die Fassung bis 0.2.36 (nur `teile`) gilt weiter */
export function wahlPruefen(roh: unknown): AnzeigenWahl {
  const aus = wahlStandard();
  if (!roh || typeof roh !== "object") return aus;
  const o = roh as Record<string, unknown>, s = (o.saetze && typeof o.saetze === "object" ? o.saetze : { immer: o.teile }) as Record<string, unknown>;
  aus.an = o.an === true;
  aus.deckkraft = zwischen(o.deckkraft, DECKKRAFT.min, DECKKRAFT.max, aus.deckkraft);
  aus.stil = STILE.some(([x]) => x === o.stil) ? (o.stil as Stil) : aus.stil;
  aus.logo = o.logo !== false;
  aus.je = o.je === true;
  aus.saetze.immer = teilePruefen(s.immer);
  for (const [name] of SAETZE) aus.saetze[name] = teilePruefen(Object.hasOwn(s, name) ? s[name] : s.immer);
  const vr = (o.vr && typeof o.vr === "object" ? o.vr : {}) as Record<string, unknown>;
  aus.vr.an = vr.an !== false;
  for (const k of Object.keys(VR_GRENZEN) as Array<keyof VrLage>) aus.vr[k] = zwischen(vr[k], ...VR_GRENZEN[k], VR_STANDARD[k]);
  return aus;
}
/** Welche Anordnung gilt in dieser Sitzung? Ohne Pole oder ohne „je Sitzung“ immer dieselbe */
export const satzFuer = (w: AnzeigenWahl, pole: boolean, sitzung: Exclude<Satz, "immer">): Satz => (pole && w.je ? sitzung : "immer");

export type Geltend = { art: AnzeigeArt; x: number; y: number; g: number; o: OptionWerte };
/** Ohne Abo ist das Logo immer dabei, mit Abo entscheidet der Schalter */
export const logoAn = (w: AnzeigenWahl, pole: boolean): boolean => w.logo || !pole;
/** Was wirklich gezeigt wird: ohne Pole nur die kostenlosen Anzeigen an ihren festen Plätzen (die eigene Anordnung bleibt gespeichert) */
export function geltende(teile: Teile, pole: boolean): Geltend[] {
  return ANZEIGEN.filter((a) => teile[a.art].an && (pole || !a.pole)).map((a) => {
    const t = pole ? teile[a.art] : teilStandard(a.art);
    return { art: a.art, x: t.x, y: t.y, g: t.g, o: t.o };
  });
}

// ---------------------------------------------------------------- Fertige Anordnungen: ein Klick, sofort gut
export type Fertig = { id: string; name: string; text: string; an: readonly AnzeigeArt[]; lage?: Partial<Record<AnzeigeArt, { x?: number; y?: number; g?: number; o?: OptionWerte }>> };
export const FERTIGE: readonly Fertig[] = [
  { id: "werk", name: "Rundum", text: "Das Wichtigste von allem", an: ["abstand", "delta", "pedale", "rennen", "rangliste", "sprit", "karte", "neben", "bremse"] },
  { id: "rennen", name: "Rennen", text: "Gegner, Sprit und Platz", an: ["abstand", "delta", "pedale", "rennen", "rangliste", "sprit", "karte", "neben", "funk"], lage: { pedale: { o: { vorlage: false, vorlageGas: false, voraus: 0 } }, abstand: { o: { vorn: 4, hinten: 4 }, y: 0.835 } } },
  {
    id: "zeit", name: "Schnelle Runde", text: "Alles, um Zeit zu finden", an: ["delta", "pedale", "bremse", "schalten", "lenkrad", "kraefte", "zeiten"],
    lage: { delta: { g: 1.15 }, pedale: { g: 1.1, o: { voraus: 2, lenkrad: false } }, zeiten: { x: -0.828, y: 0.12 } },
  },
  { id: "wenig", name: "Nur das Nötigste", text: "Freier Blick, zwei Anzeigen", an: ["abstand", "delta"], lage: { abstand: { o: { vorn: 1, hinten: 1, kopf: false }, y: 0.94 }, delta: { g: 0.85, y: 0.07, o: { zeiten: false } } } },
  { id: "lernen", name: "Lernen", text: "So fährt die beste Runde", an: ["delta", "pedale", "bremse", "karte", "funk"], lage: { pedale: { g: 1.35, y: 0.91, o: { voraus: 2.5, zurueck: 3 } }, funk: { y: 0.75 } } },
];
/** Fertige Anordnung anwenden: Alles andere geht aus, Werkseinstellungen für den Rest */
export function fertigAnwenden(f: Fertig): Teile {
  const t = teileStandard();
  for (const a of ANZEIGEN) {
    const l = f.lage?.[a.art];
    t[a.art] = teilPruefen(a.art, { ...t[a.art], ...l, an: f.an.includes(a.art), o: { ...t[a.art].o, ...l?.o } });
  }
  return t;
}

// ---------------------------------------------------------------- Größe und Platz auf dem Bild
const ZEILE: Record<string, number> = { eng: 25, normal: 30, weit: 37 };
const KOPF_H = 32, RAND_H = 14;
/** Größe bei 1080 Zeilen mit diesen Einstellungen: Was man ausblendet, braucht auch keinen Platz */
export function masseVon(art: AnzeigeArt, o: OptionWerte): { b: number; h: number } {
  const a = anzeigeInfo(art), kopf = o.kopf === true ? KOPF_H : 0, z = ZEILE[String(o.zeile)] ?? ZEILE.normal, spalten = (o.letzte ? 78 : 0) - (o.lizenz ? 0 : 52) - (o.irating ? 0 : 46) - (o.nummer ? 0 : 38);
  switch (art) {
    case "abstand": return { b: 430 + spalten, h: kopf + RAND_H + (Number(o.vorn) + Number(o.hinten) + 1) * z };
    case "rangliste": return { b: 482 + spalten, h: kopf + RAND_H + Number(o.zeilen) * z };
    case "zeiten": return { b: o.abstand ? 300 : 210, h: kopf + 13 + Number(o.zeilen) * 31 };
    // links der Drehzahlring, rechts das Lenkrad; beide ragen über die Fläche dazwischen hinaus
    case "pedale": return { b: 264 + (o.gang ? 144 : 0) + (o.lenkrad ? 144 : 0) + (o.balken ? 52 : 0), h: o.gang || o.lenkrad ? a.h : 118 };
    case "delta": return { b: a.b, h: 44 + (o.balken ? 24 : 0) + (o.zeiten ? 36 : 0) };
    case "sprit": return { b: a.b, h: kopf + 48 + (o.fenster ? 28 : 0) + (o.satz ? 42 : 0) };
    case "lenkrad": return { b: a.b, h: o.winkel ? a.h : a.b };
    case "kraefte": return { b: a.b, h: o.werte ? a.h : a.b };
    case "wetter": case "rennen": {
      const felder = OPTIONEN[art].filter((x) => x.art === "ja" && x.id !== "fortschritt" && o[x.id] === true).length;
      return { b: art === "rennen" ? Math.max(190, 80 + felder * 80) : Math.max(110, 30 + felder * 73), h: a.h };
    }
    case "funk": return { b: a.b, h: 36 + Number(o.zeilen) * 24 };
    default: return { b: a.b, h: a.h };
  }
}
/** Breite des mittleren Bildschirms: drei Bildschirme nebeneinander → das mittlere Drittel, sehr breite Bildschirme → die 16:9-Mitte */
export function mitteBreite(breite: number, hoehe: number): number {
  const v = breite / Math.max(1, hoehe);
  return v > 4 ? breite / 3 : v > 2.9 ? (hoehe * 16) / 9 : breite;
}
export type Rechteck = { links: number; oben: number; b: number; h: number; /** Maßstab gegenüber 1080 Zeilen */ e: number };
/** Platz in Bildpunkten – immer ganz im Bild */
export function platzAuf(g: Geltend, breite: number, hoehe: number): Rechteck {
  const a = masseVon(g.art, g.o), mitte = mitteBreite(breite, hoehe);
  const e = (hoehe / 1080) * g.g * Math.min(1, mitte / (hoehe * 1.7)), b = a.b * e, h = a.h * e;
  const rein = (x: number, max: number) => Math.max(0, Math.min(Math.max(0, max), x));
  return { links: rein(breite / 2 + (g.x * mitte) / 2 - b / 2, breite - b), oben: rein(g.y * hoehe - h / 2, hoehe - h), b, h, e };
}
/** Ecke, an der gezogen wird: links/rechts und oben/unten */
export type Ecke = "lo" | "ro" | "lu" | "ru";
export const ECKEN: readonly Ecke[] = ["lo", "ro", "lu", "ru"];
/** An einer Ecke ziehen (Wunsch 01.01.): Die gegenüberliegende Ecke bleibt stehen, die gezogene folgt der Maus. Was genau in der
 *  Bildmitte liegt, wächst nach beiden Seiten und bleibt mittig. Größer als das Bild wird nichts. */
export function groesseAus(t: Geltend, ecke: Ecke, x: number, y: number, breite: number, hoehe: number): { x: number; y: number; g: number } {
  const r = platzAuf(t, breite, hoehe), sx = ecke[0] === "r" ? 1 : -1, sy = ecke[1] === "u" ? 1 : -1, mittig = t.x === 0;
  const ax = mittig ? breite / 2 : sx > 0 ? r.links : r.links + r.b, ay = sy > 0 ? r.oben : r.oben + r.h, weite = mittig ? r.b / 2 : r.b;
  // Maus auf die Diagonale gelegt: Breite und Höhe wachsen gemeinsam
  const dx = sx * weite, dy = sy * r.h, mal = ((x - ax) * dx + (y - ay) * dy) / Math.max(1, dx * dx + dy * dy);
  const platzX = mittig || sx > 0 ? breite - ax : ax, platzY = sy > 0 ? hoehe - ay : ay;
  const hoechst = Math.min(GROESSE.max, Math.max(GROESSE.min, t.g * Math.min(platzX / Math.max(1, weite), platzY / Math.max(1, r.h))));
  const g = Math.max(GROESSE.min, Math.floor(Math.min(hoechst, t.g * mal) * 100 + 1e-6) / 100), f = g / t.g; // abgerundet, sonst ragt es hinaus
  const mx = mittig ? 0 : ((ax + (dx * f) / 2 - breite / 2) * 2) / mitteBreite(breite, hoehe);
  return { g, x: Math.max(-X_MAX, Math.min(X_MAX, mx)), y: Math.max(0, Math.min(1, (ay + (dy * f) / 2) / hoehe)) };
}
/** Beim Ziehen: Bildpunkte (Mitte der Anzeige) → gespeicherte Lage; nahe der Bildmitte rastet sie ein */
export function lageAus(t: Geltend, mitteX: number, mitteY: number, breite: number, hoehe: number): { x: number; y: number } {
  const mitte = mitteBreite(breite, hoehe), roh = ((mitteX - breite / 2) * 2) / mitte;
  const r = platzAuf({ ...t, x: Math.abs(roh) < 0.02 ? 0 : roh, y: mitteY / hoehe }, breite, hoehe); // schon ins Bild geschoben
  const x = ((r.links + r.b / 2 - breite / 2) * 2) / mitte;
  return { x: Math.max(-X_MAX, Math.min(X_MAX, Math.abs(x) < 1e-6 ? 0 : x)), y: Math.max(0, Math.min(1, (r.oben + r.h / 2) / hoehe)) };
}
