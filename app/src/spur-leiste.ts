// Diagramme in der großen Ansicht (Wunsch 04.12.: „Gas und Bremse und Lenkung … dort langschieben, und das Auto bewegt
// sich mit“): Tempo, Gas, Bremse und Lenkung beider Runden übereinander, ein Strich zeigt die Stelle. Ziehen mit Maus
// oder Finger (oder Pfeiltasten) wählt die Stelle – die 3D-Ansicht fährt mit. Die Kurven werden einmal je Größe,
// Ausschnitt und Rundenpaar gezeichnet; beim Abspielen kommt nur der Strich dazu.
// Genauer hinschauen (Wunsch 04.12., „sehr wichtig“): Mausrad, Touchpad oder zwei Finger zoomen in die Zeitachse,
// Doppelklick zeigt wieder die ganze Runde; mit „Diagramme groß“ kommt die Zeile „Abstand“ dazu (Zeit hinter/vor der
// Referenz an jeder Stelle).
// Hundertstel (Wunsch 05.12.): Gezeichnet wird aus der feinen Fassung der Runden (alle Messwerte, 10× so dicht wie das
// Raster), man kann bis auf wenige Zehntelsekunden der Runde hineinzoomen, unten läuft eine Zeitachse bis 0,01 s mit.
// Mehr Messwerte (Wunsch 06.12.): Gang (als Stufen), Längs-G, Quer-G und Abstand – Auswahl über „Werte“.
// Übersichtlichkeit (Wunsch 07.12.: „so viele Kurven … kann eine Person extrem überfordern … deutlich besser geordnet,
// dass man weiß, was Tempo ist, was Gas/Bremse ist“): Jede Zeile hat eine Mindesthöhe (die Leiste wächst mit, statt
// alles zu quetschen), eine eigene Farbe und ihren Namen im Diagramm. Zeilen stehen in Gruppen (Abstand · Tempo ·
// Pedale · Auto) mit Abstand dazwischen; Gas und Bremse sind gefüllte Flächen, der Abstand rot (verloren) und grün
// (gewonnen); Kurvenbereiche sind hinterlegt. Mit der Maus zeigt ein Fadenkreuz die Werte unter dem Zeiger.
// Nie gequetscht (Fund 22.12.: „so sehr verzogen, dass ich da nichts mehr erkennen kann“): Reicht die Höhe nicht für alle
// Werte, zeigt die Leiste so viele, wie lesbar hineinpassen – die wichtigsten zuerst –, der Rest steht als Knopf
// „+ Lenkung“ darüber und kommt mit einem Klick herein.
import { t as inSprache } from "../../src/sprache.ts";
import { feinVon, kurveKurz, type Kurve, type Spur } from "./analyse.ts";
import { stelleBeiZeit } from "./abspielen.ts";
import { einheitenKennung, tempoFaktor, tempoName } from "./einheiten.ts";
import { farbwort, messfarbe, messfarben, mitDeckkraft, sehen } from "./farbsehen.ts";
import { bildFarben, hexMitAlpha } from "./farbwelt.ts";
import { balance, type LenkModell } from "./fahrverhalten.ts";
import type { Punkt } from "./runden.ts";

export type ZeilenId = "tempo" | "gas" | "bremse" | "gang" | "lenkung" | "laengs" | "quer" | "abstand" | "balance";
export type ZeilenGruppe = "vergleich" | "tempo" | "pedale" | "auto";
type Zeile = { id: ZeilenId; titel: string; einheit: string; werte: (s: Spur) => ArrayLike<number>; faktor: number; min?: number; max?: number; nulllinie?: boolean; gewicht: number; kurz?: string;
  /** Erkennungsfarbe der Zeile (Strich links, Name im Diagramm) – die Linien bleiben blau (Referenz) und gelb (du) */
  farbe: string; gruppe: ZeilenGruppe;
  /** Fläche unter der Linie (Pedale) */
  flaeche?: boolean;
  /** aus beiden Runden zusammen (Abstand): ersetzt werte für die Vergleichsrunde, die Referenz ist dann die Nulllinie */
  paar?: boolean; stellen?: number; vorzeichen?: boolean;
  /** Gang: als Stufen zeichnen und nicht mitteln */
  stufen?: boolean;
  /** abgeleitete Werte (Längs-/Quer-G): beim Setzen einmal gerechnet */
  abgeleitet?: "laengs" | "quer" | "balance";
  /** ausführliche Erklärung (Menü „Werte“, Tooltip) */
  hilfe: string;
  /** kurze Erklärung im Diagramm, wenn man auf den Namen zeigt oder tippt (Wunsch 07.12.: „man weiß gar nicht, was mit
   *  quer, längs gemeint ist“) – passt in eine Zeile */
  kurzHilfe: string };
// Namen ausgeschrieben (Wunsch 07.12.), keine Abkürzungen wie „Längs“ oder „Quer“; „kurz“ = Name auf dem Handy (ganze Wörter)
const ZEILEN: Zeile[] = [
  { id: "abstand", titel: "Abstand zur Referenz", kurz: "Abstand", einheit: "s", werte: (s) => s.t, faktor: 1, nulllinie: true, gewicht: 1.2, stellen: 2, vorzeichen: true, paar: true,
    farbe: "#ffd84d", gruppe: "vergleich", get hilfe() { return `Wie viele Sekunden du an jeder Stelle hinter (+, ${farbwort("verlust")}) oder vor (−, ${farbwort("gewinn")}) der Referenz liegst`; },
    get kurzHilfe() { return `über der Linie ${farbwort("verlust")} = du liegst hinten, darunter ${farbwort("gewinn")} = vorn`; } },
  // Einheit und Faktor nach Einstellung (km/h oder mph) – darum als Getter
  { id: "tempo", titel: "Tempo", get einheit() { return tempoName(); }, werte: (s) => s.v, get faktor() { return tempoFaktor(); }, gewicht: 1.4, farbe: "#e9eef6", gruppe: "tempo",
    hilfe: "Geschwindigkeit des Autos (km/h oder mph, wie unter „Anzeige“ eingestellt)",
    kurzHilfe: "Geschwindigkeit – Täler sind die Kurven" },
  { id: "gas", titel: "Gaspedal", kurz: "Gas", einheit: "%", werte: (s) => s.g, faktor: 100, min: 0, max: 100, gewicht: 1, flaeche: true, get farbe() { return messfarbe("gas", "#38d27c"); }, gruppe: "pedale",
    hilfe: "Wie weit das Gaspedal gedrückt ist, 0 bis 100 %", kurzHilfe: "wie weit du Gas gibst, 0 bis 100 %" },
  { id: "bremse", titel: "Bremspedal", kurz: "Bremse", einheit: "%", werte: (s) => s.b, faktor: 100, min: 0, max: 100, gewicht: 1, flaeche: true, get farbe() { return messfarbe("bremse", "#ff5c5c"); }, gruppe: "pedale",
    hilfe: "Wie fest das Bremspedal gedrückt ist, 0 bis 100 %", kurzHilfe: "wie fest du bremst, 0 bis 100 %" },
  { id: "gang", titel: "Gang", einheit: "", werte: (s) => s.gang, faktor: 1, gewicht: 0.8, stufen: true, farbe: "#b9a3ff", gruppe: "auto",
    hilfe: "Eingelegter Gang – wo du früher oder später schaltest", kurzHilfe: "eingelegter Gang – jede Stufe ist ein Schaltvorgang" },
  { id: "lenkung", titel: "Lenkradwinkel", kurz: "Lenkung", einheit: "°", werte: (s) => s.l, faktor: 57.2958, nulllinie: true, gewicht: 1, farbe: "#4fd3e8", gruppe: "auto",
    hilfe: "Wie weit das Lenkrad eingeschlagen ist, in Grad – über der Mittellinie nach links, darunter nach rechts",
    kurzHilfe: "Lenkeinschlag – über der Linie links, darunter rechts" },
  { id: "balance", titel: "Unter- und Übersteuern", kurz: "Balance", einheit: "°", werte: (s) => s.v, faktor: 1, nulllinie: true, gewicht: 1.1, vorzeichen: true, abgeleitet: "balance",
    get farbe() { return messfarbe("ueber", "#ff3da8"); }, gruppe: "auto",
    hilfe: "So viel Grad rutscht eine Achse mehr, als es dieses Auto am Limit sonst tut: über der Linie das Heck (Übersteuern), darunter die Vorderräder (Untersteuern). Auf der Linie = ausgewogen",
    kurzHilfe: "oben: Heck rutscht (Über-), unten: Front schiebt (Untersteuern)" },
  { id: "laengs", titel: "Bremsen & Beschleunigen", kurz: "Längskraft", einheit: "g", werte: (s) => s.v, faktor: 1, nulllinie: true, gewicht: 1, stellen: 1, vorzeichen: true, abgeleitet: "laengs",
    farbe: "#ffa24c", gruppe: "auto",
    hilfe: "Längskraft in g (1 g = Erdanziehung): unter null bremst das Auto, über null beschleunigt es – zeigt, wie hart du bremst und wie gut du herausbeschleunigst",
    kurzHilfe: "Kraft nach vorn/hinten: unter 0 bremsen, über 0 beschleunigen" },
  { id: "quer", titel: "Kurvenkraft", einheit: "g", werte: (s) => s.v, faktor: 1, min: 0, gewicht: 1, stellen: 1, abgeleitet: "quer",
    farbe: "#ff7fa6", gruppe: "auto",
    hilfe: "Seitliche Kraft in der Kurve in g – je höher, desto mehr Haftung der Reifen nutzt du (ältere Runden ohne Fahrtrichtung: leer)",
    kurzHilfe: "seitliche Kraft – je höher, desto mehr Haftung genutzt" },
];
export const GRUPPEN_NAME: Record<ZeilenGruppe, string> = { vergleich: "Vergleich", tempo: "Tempo", pedale: "Pedale", auto: "Auto" };
/** Für die Auswahl „Werte“: Kennung, Name, Gruppe, Farbe und Erklärung (Reihenfolge = Reihenfolge im Diagramm) */
export const ZEILEN_WAHL: readonly { readonly id: ZeilenId; readonly titel: string; readonly hilfe: string; readonly gruppe: ZeilenGruppe; readonly farbe: string }[] = ZEILEN; // nicht kopieren: Farben und Texte folgen „Farben sehen“
export const ZEILEN_STANDARD: readonly ZeilenId[] = ["tempo", "gas", "bremse", "gang", "lenkung", "balance"];
/** Schnellwahl im Menü „Werte“ (Wunsch 07.12.: weniger auf einmal, wenn man nur das Wichtigste sehen will) */
export const ZEILEN_VORLAGEN: readonly { name: string; hilfe: string; ids: readonly ZeilenId[] }[] = [
  { name: "Einfach", hilfe: "Tempo, Gas und Bremse", ids: ["tempo", "gas", "bremse"] },
  { name: "Standard", hilfe: "Dazu Gang, Lenkung und Unter-/Übersteuern", ids: ZEILEN_STANDARD },
  { name: "Alles", hilfe: "Alle Messwerte", ids: ZEILEN.map((z) => z.id) },
];
/** gespeicherte Auswahl lesen – Unbekanntes fällt weg, leer = Standard; Reihenfolge wie im Diagramm */
export function zeilenLesen(roh: unknown): ZeilenId[] {
  const ids = new Set(ZEILEN.map((z) => z.id));
  const liste = Array.isArray(roh) ? roh.filter((x): x is ZeilenId => typeof x === "string" && ids.has(x as ZeilenId)) : [];
  return liste.length ? [...new Set(liste)] : [...ZEILEN_STANDARD];
}

/** Auswahl, die vor dem 21.12. gespeichert wurde: die neue Zeile „Unter- und Übersteuern“ einmal dazunehmen */
export function zeilenErgaenzen(roh: unknown, schonErgaenzt: boolean): unknown {
  return Array.isArray(roh) && !schonErgaenzt && !roh.includes("balance") ? [...roh, "balance"] : roh;
}

const G = 9.81;
/** Längsbeschleunigung in g je Stelle aus Tempo und Zeit (über mindestens 0,2 s gemittelt, sonst rauscht es) */
export function laengsG(s: Spur): Float64Array {
  const n = s.t.length - 1;
  const aus = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) {
    let a = i, b = i;
    while ((s.t[b] - s.t[a] < 0.2) && (a > 0 || b < n) && b - a < 400) { if (a > 0) a--; if (b < n) b++; }
    const dt = s.t[b] - s.t[a];
    aus[i] = dt > 0.02 ? (s.v[b] - s.v[a]) / dt / G : 0;
  }
  return aus;
}

/** Querbeschleunigung (Betrag) in g auf n+1 Stellen aus Fahrtrichtung und Tempo der Messpunkte; ohne Richtung NaN */
export function querG(punkte: readonly Punkt[], n: number): Float64Array {
  const aus = new Float64Array(n + 1).fill(Number.NaN);
  if (punkte.length < 12) return aus;
  const w = 4;
  const q: { a: number; g: number }[] = [];
  for (let i = w; i < punkte.length - w; i++) {
    const p = punkte[i - w], r = punkte[i + w], m = punkte[i];
    const dt = r.t - p.t;
    if (!Number.isFinite(p.r) || !Number.isFinite(r.r) || !(dt > 0.02 && dt < 1)) continue;
    let d = (r.r - p.r) % (2 * Math.PI);
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    q.push({ a: m.a, g: Math.min(6, Math.abs((d / dt) * m.v) / G) });
  }
  if (q.length < 2) return aus;
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const a = i / n;
    if (a < q[0].a || a > q[q.length - 1].a) continue;
    while (j < q.length - 2 && q[j + 1].a < a) j++;
    const x = q[j], y = q[j + 1];
    // Lücke (fehlende Richtung über mehr als 2 % der Runde): leer lassen statt quer durchzuziehen
    if (y.a - x.a > 0.02) continue;
    const f = y.a > x.a ? Math.min(1, Math.max(0, (a - x.a) / (y.a - x.a))) : 0;
    aus[i] = x.g + (y.g - x.g) * f;
  }
  return aus;
}

/** kleinster Ausschnitt: 0,3 % der Runde (≈ 15 m bei 5 km, eine gute Zehntelsekunde bei Tempo) */
export const MIN_AUSSCHNITT = 0.003;
/** oben: Kurvennummern; unten: Zeitachse (CSS-Pixel) */
const OBEN = 17, ACHSE = 14;
/** Abstand zwischen zwei Zeilen und – größer – zwischen zwei Gruppen (Wunsch 07.12.: Abgrenzung deutlich erkennen) */
const ZWISCHEN = 3, LUECKE = 8;
/** Wunschhöhe je Gewicht 1 (Laptop / Handy); wird es enger, rutschen Name und Werte in eine Zeile */
const ZEILE_HOCH = 30, ZEILE_SCHMAL = 26;
/** niedriger wird keine Zeile (Laptop / Handy) – darunter wären Kurve und Werte nicht mehr zu lesen */
const ZEILE_MIN = 24, ZEILE_MIN_SCHMAL = 22;
/** Reihenfolge, in der Zeilen bei wenig Höhe bleiben dürfen */
const VORRANG: readonly ZeilenId[] = ["tempo", "bremse", "gas", "lenkung", "balance", "abstand", "gang", "laengs", "quer"];
/** ab dieser Höhe etwas größere Schrift und die Einheit neben dem Namen (alles bleibt in einer Zeile) */
const ZWEIZEILIG = 34;
/** höchstens so viele Diagramme in der Großansicht (sonst ist es keine) */
export const GROSS_MAX = 3;
/** schmal = Handy (andere Beschriftung) */
export const istSchmal = (breite: number) => breite < 520;
/** Breite der Namensspalte links (Name, Einheit, Werte – echte Schrift, siehe .spur-name) */
const linksFuer = (breite: number) => (istSchmal(breite) ? 118 : 156);
/** Diagrammfläche: nach der Namensspalte, rechts etwas Rand */
const plotLinks = (breite: number) => linksFuer(breite) + 4;
const plotBreite = (breite: number) => Math.max(20, breite - plotLinks(breite) - 8);
const ZEIT_SCHRITTE = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 30, 60];

export type ZeilenPlatz = { id: ZeilenId; y: number; h: number };
/** Platz für Lücken: zwischen Zeilen „zwischen“, beim Wechsel der Gruppe „luecke“ */
const lueckenSumme = (zeilen: readonly Pick<Zeile, "gruppe">[], luecke: number, zwischen: number) =>
  zeilen.reduce((s, z, i) => s + (i === 0 ? 0 : z.gruppe !== zeilen[i - 1].gruppe ? luecke : zwischen), 0);
/** Zeilen auf die Höhe verteilen: nach Gewicht, zwischen den Zeilen ein kleiner, zwischen Gruppen ein größerer Abstand */
export function zeilenAufteilen(zeilen: readonly Pick<Zeile, "id" | "gewicht" | "gruppe">[], oben: number, hoehe: number, luecke = LUECKE, zwischen = ZWISCHEN, mindest = 0): ZeilenPlatz[] {
  const frei = Math.max(0, hoehe - lueckenSumme(zeilen, luecke, zwischen));
  // Zeilen mit wenig Gewicht bekommen die Mindesthöhe, der Rest teilt sich nach Gewicht auf
  const fest = new Set<ZeilenId>(), min = Math.min(mindest, frei / Math.max(1, zeilen.length));
  let summe = 1, rest = frei;
  for (let weiter = true; weiter;) {
    weiter = false;
    rest = frei - fest.size * min;
    summe = zeilen.reduce((s, z) => s + (fest.has(z.id) ? 0 : z.gewicht), 0) || 1;
    for (const z of zeilen) if (!fest.has(z.id) && (rest * z.gewicht) / summe < min - 1e-6) { fest.add(z.id); weiter = true; }
  }
  let y = oben;
  return zeilen.map((z, i) => {
    if (i > 0) y += z.gruppe !== zeilen[i - 1].gruppe ? luecke : zwischen;
    const h = fest.has(z.id) ? min : (rest * z.gewicht) / summe;
    const platz = { id: z.id, y, h };
    y += h;
    return platz;
  });
}

/** Welche Zeilen passen lesbar in diese Höhe? `zuerst` = vom Nutzer hereingeholt; mindestens eine Zeile bleibt */
export function passendeZeilen(ids: readonly ZeilenId[], hoehe: number, schmal: boolean, zuerst: readonly ZeilenId[] = []): ZeilenId[] {
  const frei = hoehe - OBEN - ACHSE - 4, min = schmal ? ZEILE_MIN_SCHMAL : ZEILE_MIN;
  let gut: ZeilenId[] = [];
  for (const id of new Set([...zuerst, ...VORRANG])) {
    if (!ids.includes(id)) continue;
    const versuch = ZEILEN.filter((z) => z.id === id || gut.includes(z.id));
    if (gut.length && versuch.length * min + lueckenSumme(versuch, LUECKE, ZWISCHEN) > frei) break;
    gut = versuch.map((z) => z.id);
  }
  return gut;
}

/** Höhe, bei der jede Zeile gut lesbar ist (die Leiste wächst mit der Zahl der Werte; CSS deckelt sie) */
export function wunschHoehe(ids: readonly ZeilenId[], schmal: boolean): number {
  const zeilen = ZEILEN.filter((z) => ids.includes(z.id));
  const je = schmal ? ZEILE_SCHMAL : ZEILE_HOCH;
  return Math.round(OBEN + ACHSE + 4 + lueckenSumme(zeilen, LUECKE, ZWISCHEN) + zeilen.reduce((s, z) => s + z.gewicht * je, 0));
}

/** Größe der Zeichenfläche in Bildschirmpunkten: genau so viele, wie das Bild auf dem Schirm hat – sonst skaliert der
 *  Browser nach und alles wird unscharf (Fehler 07.12.: Windows-Skalierung 125 %/150 %). gemessen = Angabe des
 *  ResizeObserver (device-pixel-content-box), falls sie zur Größe passt. */
export function bildpunkte(breiteCss: number, hoeheCss: number, dpr: number, gemessen?: { w: number; h: number } | null): { w: number; h: number } {
  const w = Math.max(1, Math.round(breiteCss * dpr)), h = Math.max(1, Math.round(hoeheCss * dpr));
  if (gemessen && Math.abs(gemessen.w - breiteCss * dpr) < 2 && Math.abs(gemessen.h - hoeheCss * dpr) < 2) return { w: gemessen.w, h: gemessen.h };
  return { w, h };
}

/** Werte-Skala für hohe Zeilen (Einzelansicht): runde Schritte (1, 2, 2,5, 5 × 10^k), etwa alle „abstandPx“ Pixel */
export function skalaMarken(min: number, max: number, hoehePx: number, abstandPx = 42): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || !(max > min) || !(hoehePx > 0)) return [];
  const roh = (max - min) / Math.max(1, Math.floor(hoehePx / abstandPx));
  const zehner = 10 ** Math.floor(Math.log10(roh));
  const schritt = [1, 2, 2.5, 5, 10].map((f) => f * zehner).find((s) => s >= roh * 0.999) ?? 10 * zehner;
  const marken: number[] = [];
  for (let k = Math.ceil(min / schritt - 1e-9); k * schritt <= max + 1e-9 && marken.length < 40; k++) marken.push(Math.round(k * schritt * 1e6) / 1e6 || 0); // || 0: nie „−0“
  return marken;
}

/** Abstand der Zeitmarken: so fein wie möglich, aber mindestens „abstandPx“ Pixel auseinander */
export function zeitSchritt(spanneS: number, breitePx: number, abstandPx = 64): number {
  if (!(spanneS > 0) || !(breitePx > 0)) return 60;
  return ZEIT_SCHRITTE.find((s) => (s / spanneS) * breitePx >= abstandPx) ?? 60;
}

/** Zeitmarke „1:23,45“ – Nachkommastellen passend zum Abstand der Marken (0,01 s → zwei Stellen) */
export function zeitMarke(t: number, schritt: number): string {
  const stellen = schritt < 0.1 ? 2 : schritt < 1 ? 1 : 0;
  const r = Math.round(Math.max(0, t) * 10 ** stellen) / 10 ** stellen; // 59,999 → 1:00,00 statt 0:60,00
  const m = Math.floor(r / 60);
  const s = (r - m * 60).toFixed(stellen).padStart(stellen ? 3 + stellen : 2, "0").replace(".", ",");
  return `${m}:${s}`;
}

/** Wert an einer Raster-Stelle mit Bruchteil */
export function wertBei(w: ArrayLike<number>, i: number): number {
  const n = w.length - 1;
  const g = Math.max(0, Math.min(n, i)), a = Math.floor(g), b = Math.min(n, a + 1);
  return w[a] + (w[b] - w[a]) * (g - a);
}

/** Gang an einer Raster-Stelle: nicht mitteln (zwischen 0 und 3 käme sonst „1“ heraus) – während des Schaltens meldet
 *  iRacing kurz 0 (Leerlauf), dann gilt der Gang davor */
export function gangBei(w: ArrayLike<number>, i: number): number {
  const n = w.length - 1;
  let k = Math.max(0, Math.min(n, Math.round(i)));
  for (let schritt = 0; schritt < 8 && w[k] === 0 && k > 0; schritt++) k--;
  return Math.round(w[k]);
}

/** Bereich einer Zeile über beide Runden (feste Grenzen bei Gas/Bremse, sonst mit etwas Luft) – nur im Ausschnitt */
export function bereichFuer(z: Pick<Zeile, "min" | "max" | "faktor" | "nulllinie" | "stellen"> & { id?: ZeilenId }, a: ArrayLike<number>, b: ArrayLike<number>, von = 0, bis = Infinity): { min: number; max: number } {
  if (z.min != null && z.max != null) return { min: z.min, max: z.max };
  let lo = Infinity, hi = -Infinity;
  for (const w of [a, b]) {
    const ende = Math.min(w.length - 1, Math.ceil(bis));
    for (let i = Math.max(0, Math.floor(von)); i <= ende; i++) { const v = w[i] * z.faktor; if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
  }
  if (!Number.isFinite(lo)) return { min: z.min ?? 0, max: z.max ?? 1 };
  if (z.nulllinie) { const m = Math.max(Math.abs(lo), Math.abs(hi), z.id === "balance" ? 5 : z.faktor === 1 ? 0.05 : 1); return { min: -m * 1.05, max: m * 1.05 }; }
  // g-Werte (eine Nachkommastelle) brauchen feine Luft, km/h und Gänge eine ganze Einheit
  const luft = Math.max(z.stellen ? 0.05 : 1, (hi - lo) * 0.08);
  return { min: z.min ?? lo - luft, max: z.max ?? hi + luft };
}

/** Ausschnitt der Zeitachse zoomen: um die Stelle „mitte“ (Raster) mit dem Faktor (> 1 = näher), innerhalb 0…n */
export function ausschnittZoomen(a: { von: number; bis: number }, n: number, mitte: number, faktor: number): { von: number; bis: number } {
  const breite = Math.max(n * MIN_AUSSCHNITT, Math.min(n, (a.bis - a.von) / Math.max(0.05, faktor)));
  const anteil = a.bis > a.von ? (mitte - a.von) / (a.bis - a.von) : 0.5;
  let von = mitte - anteil * breite;
  von = Math.max(0, Math.min(n - breite, von));
  return { von, bis: von + breite };
}

/** Ausschnitt so verschieben, dass die Stelle sichtbar bleibt (beim Abspielen) */
export function ausschnittFolgen(a: { von: number; bis: number }, n: number, stelle: number): { von: number; bis: number } {
  const b = a.bis - a.von;
  if (stelle >= a.von + b * 0.04 && stelle <= a.bis - b * 0.04) return a;
  const von = Math.max(0, Math.min(n - b, stelle - b * 0.25));
  return { von, bis: von + b };
}

/** Farbe mit Deckkraft („#rrggbb“ → rgba) */
const mitAlpha = (hex: string, a: number) => {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
const SCHRIFT = `"Segoe UI", system-ui, sans-serif`;

type Platz = { z: Zeile; y: number; h: number };
type NamenFeld = { el: HTMLDivElement; name: HTMLElement; ref: HTMLSpanElement; du: HTMLSpanElement };

/** Wert einer Zeile als Text (Gang: N/R, Kräfte mit Vorzeichen und Komma) */
function wertText(z: Zeile, w: ArrayLike<number>, i: number): string {
  if (z.stufen) {
    const g = gangBei(w, i);
    return g === 0 ? "N" : g < 0 ? "R" : String(g);
  }
  const wert = wertBei(w, i) * z.faktor;
  if (!Number.isFinite(wert)) return "–";
  return z.stellen ? `${z.vorzeichen && wert > 0 ? "+" : ""}${wert.toFixed(z.stellen).replace(".", ",")}` : `${Math.round(wert)}`;
}
const textSetzen = (el: HTMLElement, roh: string) => { const text = inSprache(roh); if (el.textContent !== text) el.textContent = text; };

// Wunsch 07.12. (zweite Runde): „extrem unscharf … verwischt … noch nicht modern … 3D deutlich zu klein“. Darum:
// – Namen und Werte links sind echte Schrift (scharf auf jedem Bildschirm, mit Hover), nicht ins Bild gemalt;
// – das Bild hat genau so viele Punkte wie der Bildschirm (bildpunkte), Linien ohne Leuchten, klare Flächen;
// – kompakter (die 3D-Ansicht bekommt den Platz zurück), die Höhe lässt sich am Griff über den Diagrammen ziehen.
export class SpurLeiste {
  private c: HTMLCanvasElement;
  /** sr/sx auf dem Raster (Stellen, Ausschnitt), fr/fx fein (f Punkte je Raster-Punkt) zum Zeichnen und Ablesen */
  private daten: { sr: Spur; sx: Spur; fr: Spur; fx: Spur; f: number; kurven: Kurve[]; farben: [string, string]; abstand: ArrayLike<number>;
    laengs: [Float64Array, Float64Array]; quer: [Float64Array, Float64Array]; balance: [ArrayLike<number>, ArrayLike<number>] } | null = null;
  /** gewählte Zeilen („Werte“); Abstand kommt bei „Diagramme größer“ immer dazu */
  sichtbar: ZeilenId[] = [...ZEILEN_STANDARD];
  private vorlage: HTMLCanvasElement | null = null;
  private vorlageFuer = "";
  private stelle = 0;
  private ziehen = false;
  private finger = new Map<number, number>();
  private pinch = 0;
  /** Maus über dem Diagramm (ohne Taste): Stelle und Höhe für Fadenkreuz und Werte */
  private zeiger: { i: number; x: number; y: number } | null = null;
  private hoeheGesetzt = "";
  /** Größe in Bildschirmpunkten laut ResizeObserver (scharf bei 125 %/150 %) */
  private pixel: { w: number; h: number } | null = null;
  /** Namensspalte als echte Elemente über dem Bild */
  private namen: HTMLDivElement | null = null;
  private namenFuer = "";
  private namenEl = new Map<ZeilenId, NamenFeld>();
  private erklaerung: HTMLDivElement | null = null;
  /** Zeile, auf deren Namen die Maus zeigt oder die per Tippen erklärt wird */
  private hervor: ZeilenId | null = null;
  private erklaerUhr = 0;
  private letzte: { plaetze: Platz[]; W: number; H: number } = { plaetze: [], W: 0, H: 0 };
  /** sichtbarer Ausschnitt (Raster); null = ganze Runde */
  ausschnitt: { von: number; bis: number } | null = null;
  /** mit Zeile „Abstand“ (Diagramme groß) */
  mitAbstand = false;
  /** Großansicht einzelner Diagramme (Wunsch 07.12.: „die Diagramme anklicken – dann sieht man nur noch dieses, deutlich
   *  größer, und kann ranzoomen; beim Ziehen fahren die Autos mit … 3D soll oben drin bleiben … vielleicht mehrere“):
   *  nur diese Zeilen (höchstens GROSS_MAX), mit Werte-Skala – in derselben Höhe, 3D und Tipps bleiben. Leer = alle. */
  einzeln: ZeilenId[] = [];
  /** gewählte Zeilen, für die gerade kein Platz ist (stehen als „+ …“ in der Kopfzeile), und die zuletzt hereingeholten */
  private verborgen: Zeile[] = [];
  private zuerst: ZeilenId[] = [];
  /** Knöpfe der Großansicht (Dazunehmen, Herausnehmen, Alle) – in der Kopfzeile über den Diagrammen */
  private wahl: HTMLElement | null = null;
  /** die Erklärung wurde per Finger geöffnet (dann: „nochmal tippen“ statt „klicken“) */
  private erklaerFinger = false;
  /** Stelle gewählt (Raster mit Bruchteil) */
  onStelle: ((i: number) => void) | null = null;
  /** Ausschnitt geändert (z. B. neu zeichnen) */
  onAusschnitt: (() => void) | null = null;

  constructor(c: HTMLCanvasElement) {
    this.c = c;
    const box = c.parentElement;
    if (box) {
      this.namen = document.createElement("div");
      this.namen.className = "spur-namen";
      this.namen.setAttribute("aria-hidden", "true");
      this.erklaerung = document.createElement("div");
      this.erklaerung.className = "spur-erklaerung";
      this.erklaerung.setAttribute("role", "tooltip");
      this.erklaerung.hidden = true;
      box.append(this.namen, this.erklaerung);
    }
    // Größe ändert sich (Werte, Fenster, Drehen, Griff): neu zeichnen statt zu strecken – mit der genauen Punktzahl
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver((eintraege) => {
        const g = eintraege[0]?.devicePixelContentBoxSize?.[0];
        this.pixel = g ? { w: g.inlineSize, h: g.blockSize } : null;
        if (this.daten) this.zeichnen(this.stelle);
      });
      try {
        ro.observe(c, { box: "device-pixel-content-box" });
      } catch {
        ro.observe(c);
      }
    }
    const stelleBei = (clientX: number) => {
      const d = this.daten;
      if (!d) return null;
      const r = c.getBoundingClientRect();
      const t = Math.max(0, Math.min(1, (clientX - r.left - plotLinks(r.width)) / Math.max(1, plotBreite(r.width))));
      const { von, bis } = this.bereich();
      return von + t * (bis - von);
    };
    const melden = (e: PointerEvent) => {
      const i = stelleBei(e.clientX);
      // Werte folgen beim Ziehen mit (Fund 07.12.: „per Anklick sollen sich auch die Werte verändern“) – vorher blieben
      // sie an der Stelle des Klicks stehen, weil das Fadenkreuz nur ohne gedrückte Taste mitlief
      const r = c.getBoundingClientRect();
      this.zeiger = i == null || e.pointerType !== "mouse" ? null : { i, x: e.clientX - r.left, y: e.clientY - r.top };
      if (i != null) this.onStelle?.(i);
    };
    const ende = (e: PointerEvent) => {
      if (!this.finger.has(e.pointerId)) return;
      this.finger.delete(e.pointerId);
      try { if (c.hasPointerCapture(e.pointerId)) c.releasePointerCapture(e.pointerId); } catch { /* schon frei */ }
      if (this.finger.size < 2) this.pinch = 0;
      if (!this.finger.size) this.ziehen = false;
    };
    let letzterTipp = { zeit: 0, x: 0 };
    c.addEventListener("pointerdown", (e) => {
      // nur die linke Maustaste wählt die Stelle (rechts öffnete sonst ein Menü und das Loslassen ging verloren)
      if (e.pointerType === "mouse" && e.button !== 0) return;
      // zweimal schnell tippen (Finger) = ganze Runde – nicht jedes Handy meldet dafür einen Doppelklick
      if (e.pointerType === "touch" && this.finger.size === 0) {
        if (e.timeStamp - letzterTipp.zeit < 320 && Math.abs(e.clientX - letzterTipp.x) < 30 && this.ausschnitt) {
          letzterTipp = { zeit: 0, x: 0 };
          this.ausschnittSetzen(null);
          return;
        }
        letzterTipp = { zeit: e.timeStamp, x: e.clientX };
      }
      this.finger.set(e.pointerId, e.clientX);
      try { c.setPointerCapture(e.pointerId); } catch { /* schon losgelassen */ }
      if (this.finger.size === 2) {
        // zwei Finger: zoomen statt ziehen
        this.ziehen = false;
        const [a, b] = [...this.finger.values()];
        this.pinch = Math.abs(a - b);
        return;
      }
      this.ziehen = true;
      melden(e);
    });
    c.addEventListener("pointermove", (e) => {
      // Maus ohne Taste, obwohl wir noch „ziehen“: das Loslassen ging verloren (Fehler 07.12. am PC) – beenden
      if (e.pointerType === "mouse" && e.buttons === 0 && this.finger.has(e.pointerId)) ende(e);
      // Maus ohne Taste: Fadenkreuz mit den Werten unter dem Zeiger (Wunsch 07.12.: bessere Hover-Effekte)
      if (e.pointerType === "mouse" && !this.finger.has(e.pointerId)) {
        const i = stelleBei(e.clientX);
        const r = c.getBoundingClientRect();
        this.zeiger = i == null ? null : { i, x: e.clientX - r.left, y: e.clientY - r.top };
        this.zeichnen(this.stelle);
        return;
      }
      if (!this.finger.has(e.pointerId)) return;
      this.finger.set(e.pointerId, e.clientX);
      if (this.finger.size === 2 && this.pinch > 0) {
        const [a, b] = [...this.finger.values()];
        const d = Math.abs(a - b);
        const mitte = stelleBei((a + b) / 2);
        if (d > 10 && mitte != null) this.zoomen(mitte, d / this.pinch);
        this.pinch = d;
        return;
      }
      if (this.ziehen) melden(e);
    });
    c.addEventListener("pointerleave", () => {
      if (!this.zeiger) return;
      this.zeiger = null;
      this.zeichnen(this.stelle);
    });
    c.addEventListener("pointerup", ende);
    c.addEventListener("pointercancel", ende);
    c.addEventListener("lostpointercapture", ende);
    c.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("blur", () => {
      this.finger.clear();
      this.ziehen = false;
      this.pinch = 0;
    });
    // Mausrad, Touchpad (zwei Finger schieben = Strg + Rad): in die Zeitachse zoomen; waagerecht schieben = verschieben
    c.addEventListener("wheel", (e) => {
      if (!this.daten) return;
      e.preventDefault();
      const zeile = e.deltaMode === 1 ? 16 : 1;
      const mitte = stelleBei(e.clientX) ?? this.stelle;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.ctrlKey) {
        const { von, bis } = this.bereich(), n = this.daten.sr.t.length - 1;
        const r = c.getBoundingClientRect();
        const dx = (e.deltaX * zeile * (bis - von)) / Math.max(50, r.width);
        const neuVon = Math.max(0, Math.min(n - (bis - von), von + dx));
        this.ausschnittSetzen({ von: neuVon, bis: neuVon + (bis - von) });
        return;
      }
      this.zoomen(mitte, Math.exp(-e.deltaY * zeile * (e.ctrlKey ? 0.01 : 0.0018)));
    }, { passive: false });
    c.addEventListener("dblclick", () => this.ausschnittSetzen(null));
    c.addEventListener("keydown", (e) => {
      const n = this.daten ? this.daten.sr.t.length - 1 : 0;
      if (!n) return;
      if (e.key === "Escape" && this.einzeln.length) {
        e.preventDefault();
        e.stopPropagation();
        this.einzelnSetzen([]);
        return;
      }
      if (e.key === "+" || e.key === "-") {
        e.preventDefault();
        this.zoomen(this.stelle, e.key === "+" ? 1.5 : 1 / 1.5);
        return;
      }
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      const { von, bis } = this.bereich();
      const schritt = (e.shiftKey ? 0.02 : 0.005) * (bis - von) * (e.key === "ArrowLeft" ? -1 : 1);
      this.onStelle?.(Math.max(0, Math.min(n, this.stelle + schritt)));
    });
  }

  private bereich(): { von: number; bis: number } {
    const n = this.daten ? this.daten.sr.t.length - 1 : 1;
    return this.ausschnitt ?? { von: 0, bis: n };
  }

  private zoomen(mitte: number, faktor: number) {
    const d = this.daten;
    if (!d) return;
    const n = d.sr.t.length - 1;
    const neu = ausschnittZoomen(this.bereich(), n, mitte, faktor);
    this.ausschnittSetzen(neu.bis - neu.von >= n * 0.999 ? null : neu);
  }

  /** Großansicht: diese Zeilen groß (in der Reihenfolge des Diagramms), leer = alle */
  einzelnSetzen(ids: readonly ZeilenId[]) {
    const neu = ZEILEN.map((z) => z.id).filter((id) => ids.includes(id)).slice(0, GROSS_MAX);
    if (neu.length === this.einzeln.length && neu.every((id, i) => id === this.einzeln[i])) return;
    this.einzeln = neu;
    this.c.parentElement?.classList.toggle("einzeln", neu.length > 0);
    this.namenFuer = "";
    this.vorlageFuer = "";
    this.hervor = null;
    clearTimeout(this.erklaerUhr);
    this.erklaerungZeigen();
    this.wahlFuellen();
    if (this.daten) this.zeichnen(this.stelle);
  }
  /** Name angeklickt: ohne Großansicht → nur diese Zeile; in der Großansicht → diese herausnehmen (die letzte → alle) */
  private nameGeklickt(id: ZeilenId) {
    this.einzelnSetzen(this.einzeln.length ? this.einzeln.filter((x) => x !== id) : [id]);
  }
  /** Wo die Knöpfe der Großansicht stehen (Kopfzeile über den Diagrammen) */
  wahlIn(el: HTMLElement) {
    this.wahl = el;
    // viele Werte: Mausrad schiebt die Knopfreihe seitlich
    el.addEventListener("wheel", (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || el.scrollWidth <= el.clientWidth) return;
      el.scrollLeft += e.deltaY;
      e.preventDefault();
    }, { passive: false });
    this.wahlFuellen();
  }
  private wahlFuellen() {
    const box = this.wahl;
    if (!box) return;
    const an = this.einzeln.length > 0, dazu = !an && this.verborgen.length > 0;
    box.hidden = !an && !dazu;
    box.parentElement?.classList.toggle("einzeln", an);
    box.parentElement?.classList.toggle("dazu", dazu);
    if (!an && !dazu) {
      box.replaceChildren();
      return;
    }
    const knopf = (text: string, klasse: string, titel: string, tun: () => void, farbe?: string) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = klasse;
      b.textContent = text;
      b.title = titel;
      if (farbe) b.style.setProperty("--farbe", farbe);
      b.addEventListener("click", tun);
      return b;
    };
    if (dazu) {
      box.replaceChildren(...this.verborgen.map((z) => knopf(`+ ${z.kurz ?? z.titel}`, "gross-dazu", `${z.titel} anzeigen – alle Werte passen, wenn du die Diagramme höher ziehst`, () => {
        this.zuerst = [z.id, ...this.zuerst.filter((x) => x !== z.id)].slice(0, GROSS_MAX);
        this.zeichnen(this.stelle);
      }, z.farbe)));
      return;
    }
    // vorn „Alle“ (immer sichtbar), dann die großen Diagramme (✕ = herausnehmen), dann „+“ zum Dazunehmen
    const teile: HTMLElement[] = [knopf("← Alle", "gross-alle", "Alle Werte zeigen (Esc)", () => this.einzelnSetzen([]))];
    const alle = this.alleZeilen();
    for (const z of alle.filter((x) => this.einzeln.includes(x.id))) {
      teile.push(knopf(`${z.kurz ?? z.titel} ✕`, "gross-an", `${z.titel} herausnehmen`, () => this.einzelnSetzen(this.einzeln.filter((x) => x !== z.id)), z.farbe));
    }
    if (this.einzeln.length < GROSS_MAX) {
      for (const z of alle.filter((x) => !this.einzeln.includes(x.id))) {
        teile.push(knopf(`+ ${z.kurz ?? z.titel}`, "gross-dazu", `${z.titel} dazunehmen (höchstens ${GROSS_MAX})`, () => this.einzelnSetzen([...this.einzeln, z.id]), z.farbe));
      }
    }
    box.replaceChildren(...teile);
  }

  ausschnittSetzen(a: { von: number; bis: number } | null) {
    this.ausschnitt = a;
    this.onAusschnitt?.();
  }

  /** punkte = Messpunkte beider Runden (für Quer-G aus der Fahrtrichtung) */
  setzen(sr: Spur, sx: Spur, kurven: Kurve[], farben: [string, string], punkte?: [readonly Punkt[], readonly Punkt[]], modelle?: [LenkModell | null, LenkModell | null]) {
    const a = feinVon(sr), b = feinVon(sx);
    const f = a.f === b.f ? a.f : 1;
    const fr = f > 1 ? a.s : sr, fx = f > 1 ? b.s : sx;
    const n = fr.t.length - 1;
    const leer = () => new Float64Array(n + 1).fill(Number.NaN);
    this.daten = {
      sr, sx, fr, fx, f, kurven, farben,
      abstand: Float64Array.from(fx.t, (t, i) => t - fr.t[Math.min(i, fr.t.length - 1)]),
      laengs: [laengsG(fr), laengsG(fx)],
      quer: punkte ? [querG(punkte[0], n), querG(punkte[1], n)] : [leer(), leer()],
      balance: punkte ? [balance([...punkte[0]], n, modelle?.[0])?.grad ?? leer(), balance([...punkte[1]], n, modelle?.[1])?.grad ?? leer()] : [leer(), leer()],
    };
    this.nullen = new Float64Array(fr.t.length);
    this.ausschnitt = null;
    this.vorlageFuer = "";
    if (this.sehenBei !== sehen()) { // andere Farben gewählt: Namen links neu bauen
      this.sehenBei = sehen();
      for (const f of this.namenEl.values()) f.el.remove();
      this.namenEl.clear();
    }
    this.namen?.style.setProperty("--ref", farben[0]);
    this.namen?.style.setProperty("--du", farben[1]);
  }
  private nullen = new Float64Array(0);
  private sehenBei = sehen();

  /** alle gewählten Zeilen („Werte“, bei „Größer“ mit Abstand) – ohne Großansicht */
  private alleZeilen(): Zeile[] {
    const an = new Set<ZeilenId>(this.sichtbar);
    if (this.mitAbstand) an.add("abstand");
    const liste = ZEILEN.filter((z) => an.has(z.id));
    return liste.length ? liste : ZEILEN.filter((z) => ZEILEN_STANDARD.includes(z.id));
  }
  /** gezeigte Zeilen: in der Großansicht nur diese (solange sie gewählt sind), sonst alle */
  private zeilen(): Zeile[] {
    const alle = this.alleZeilen();
    const gross = this.einzeln.length ? alle.filter((z) => this.einzeln.includes(z.id)) : [];
    return gross.length ? gross : alle;
  }
  /** Werte einer Zeile in der feinen Fassung (Index = Raster-Stelle × f) */
  private reihen(z: Zeile): [ArrayLike<number>, ArrayLike<number>] {
    const d = this.daten!;
    // Abstand: Referenz = Nulllinie, du = Abstand
    if (z.paar) return [this.nullen, d.abstand];
    if (z.abgeleitet) return d[z.abgeleitet];
    return [z.werte(d.fr), z.werte(d.fx)];
  }
  private plaetze(H: number, W: number): Platz[] {
    const alle = this.zeilen(), schmal = istSchmal(W);
    const passt = this.einzeln.length ? null : passendeZeilen(alle.map((z) => z.id), H, schmal, this.zuerst);
    const zeilen = passt ? alle.filter((z) => passt.includes(z.id)) : alle;
    return zeilenAufteilen(zeilen, OBEN, H - OBEN - ACHSE - 4, LUECKE, ZWISCHEN, schmal ? ZEILE_MIN_SCHMAL : ZEILE_MIN).map((p, i) => ({ z: zeilen[i], y: p.y, h: p.h }));
  }

  // ------------------------------------------------------------ Namensspalte (echte Schrift, Hover, Erklärung)
  private namenBauen(z: Zeile): NamenFeld {
    const el = document.createElement("div");
    el.className = "spur-name";
    el.style.setProperty("--farbe", z.farbe);
    const kopf = document.createElement("span");
    kopf.className = "sn-kopf";
    const name = document.createElement("b");
    // Einheit nicht neben dem Namen (Wunsch 07.12.: wie bei Gas/Bremse) – sie steht in der Erklärung beim Zeigen;
    // später wählbar (km/h oder mph je nach Land), deshalb nur an einer Stelle
    kopf.append(document.createElement("i"), name);
    const werte = document.createElement("span");
    werte.className = "sn-werte";
    const ref = document.createElement("span");
    ref.className = "ref";
    ref.hidden = !!z.paar;
    const du = document.createElement("span");
    du.className = "du";
    werte.append(ref, du);
    el.append(kopf, werte);
    // Maus: zeigen = erklären, klicken = nur diese Zeile groß (nochmal = alle). Finger: tippen = erklären (5 s),
    // nochmal tippen = nur diese Zeile groß bzw. wieder alle
    let art = "mouse";
    el.addEventListener("pointerenter", (e) => {
      if (e.pointerType !== "mouse") return;
      this.erklaerFinger = false;
      this.erklaeren(z.id, 0);
    });
    el.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse" && this.hervor === z.id) this.erklaeren(null, 0); });
    el.addEventListener("pointerdown", (e) => {
      art = e.pointerType;
      if (e.pointerType === "mouse") return;
      e.preventDefault();
      if (this.hervor === z.id) {
        this.erklaeren(null, 0);
        this.nameGeklickt(z.id);
        return;
      }
      this.erklaerFinger = true;
      this.erklaeren(z.id, 5000);
    });
    el.addEventListener("click", (e) => {
      if (art !== "mouse" || e.button !== 0) return;
      this.nameGeklickt(z.id);
      // nach dem Umschalten gleich wieder erklären (die Maus steht ja noch auf dem Namen)
      this.erklaeren(z.id, 0);
    });
    return { el, name, ref, du };
  }

  private namenSetzen(plaetze: Platz[], W: number) {
    const box = this.namen;
    if (!box) return;
    const schmal = istSchmal(W);
    const schluessel = `${schmal}|${Math.round(W)}|${plaetze.map((p) => `${p.z.id}:${p.y.toFixed(1)}:${p.h.toFixed(1)}`).join(",")}`;
    if (schluessel === this.namenFuer) return;
    this.namenFuer = schluessel;
    const behalten = new Set(plaetze.map((p) => p.z.id));
    for (const [id, f] of this.namenEl) {
      if (behalten.has(id)) continue;
      f.el.remove();
      this.namenEl.delete(id);
    }
    const breite = linksFuer(W);
    for (const { z, y, h } of plaetze) {
      let f = this.namenEl.get(z.id);
      if (!f) {
        f = this.namenBauen(z);
        this.namenEl.set(z.id, f);
      }
      box.append(f.el); // Reihenfolge wie im Diagramm
      // Wunsch 07.12.: überall gleich – Name links, Werte daneben (auch bei Tempo); hohe Zeilen etwas größer
      f.el.classList.add("flach");
      f.el.classList.toggle("hoch", h >= ZWEIZEILIG);
      f.el.classList.toggle("eng", h < 19);
      f.el.classList.toggle("einzeln", this.einzeln.includes(z.id));
      f.el.style.top = `${y}px`;
      f.el.style.height = `${h}px`;
      f.el.style.width = `${breite}px`;
      textSetzen(f.name, z.kurz ?? z.titel);
    }
    if (this.hervor) this.erklaerungZeigen();
  }

  private erklaeren(id: ZeilenId | null, dauer: number) {
    this.hervor = id;
    clearTimeout(this.erklaerUhr);
    if (id && dauer) this.erklaerUhr = window.setTimeout(() => this.erklaeren(null, 0), dauer);
    this.erklaerungZeigen();
    if (this.daten) this.zeichnen(this.stelle);
  }

  /** Erklärung als kleine Karte rechts neben dem Namen, über dem Diagramm (nichts verschiebt sich) */
  private erklaerungZeigen() {
    const box = this.erklaerung;
    if (!box) return;
    const id = this.hervor;
    const p = id ? this.letzte.plaetze.find((q) => q.z.id === id) : undefined;
    for (const [k, f] of this.namenEl) f.el.classList.toggle("an", k === id && !!p);
    if (!p) {
      box.hidden = true;
      return;
    }
    const z = p.z;
    const kopf = document.createElement("b");
    kopf.textContent = z.titel;
    if (z.einheit) {
      // Einheit in normaler Schreibweise (km/h, nicht KM/H) – die einzige Stelle, an der sie steht
      const e = document.createElement("em");
      e.textContent = `· in ${z.einheit === "°" ? "Grad" : z.einheit === "s" ? "Sekunden" : z.einheit}`;
      kopf.append(" ", e);
    }
    const kurz = document.createElement("span");
    kurz.textContent = z.kurzHilfe;
    box.replaceChildren(kopf, kurz);
    if (z.hilfe.length > z.kurzHilfe.length + 15) {
      const mehr = document.createElement("small");
      mehr.textContent = z.hilfe;
      box.append(mehr);
    }
    const tun = document.createElement("i");
    tun.className = "aktion";
    const was = !this.einzeln.length ? "nur diese Zeile, groß" : this.einzeln.length === 1 ? "wieder alle Werte" : "aus der Großansicht nehmen";
    tun.textContent = `${this.erklaerFinger ? "Nochmal tippen" : "Klicken"}: ${was}`;
    box.append(tun);
    box.style.setProperty("--farbe", z.farbe);
    box.style.left = `${plotLinks(this.letzte.W) + 8}px`;
    const H = this.letzte.H;
    // untere Hälfte: nach oben aufklappen (sonst ragt die Karte aus dem Bild)
    if (p.y + p.h / 2 > H / 2) {
      box.style.top = "";
      box.style.bottom = `${Math.max(0, H - p.y - p.h)}px`;
    } else {
      box.style.bottom = "";
      box.style.top = `${p.y}px`;
    }
    box.hidden = false;
  }

  // ------------------------------------------------------------ Bild
  /** Kurven einmal je Größe, Ausschnitt und Rundenpaar vorzeichnen (W/H in CSS-Pixeln, pw/ph in Bildschirmpunkten) */
  private vorzeichnen(W: number, H: number, pw: number, ph: number): HTMLCanvasElement | null {
    const d = this.daten;
    if (!d) return null;
    const { von, bis } = this.bereich();
    const plaetze = this.plaetze(H, W);
    const schluessel = `${pw}x${ph}|${W.toFixed(2)}x${H.toFixed(2)}|${von.toFixed(2)}-${bis.toFixed(2)}|${plaetze.map((p) => p.z.id).join(",")}|${einheitenKennung()}`;
    if (this.vorlage && this.vorlageFuer === schluessel) return this.vorlage;
    const v = this.vorlage ?? document.createElement("canvas");
    v.width = pw;
    v.height = ph;
    const c = v.getContext("2d");
    if (!c) return null;
    const sx = pw / W, sy = ph / H;
    c.setTransform(sx, 0, 0, sy, 0, 0);
    c.clearRect(0, 0, W, H);
    c.lineJoin = "round";
    c.lineCap = "round";
    // auf ganze Bildschirmpunkte setzen: 1-Punkt-Linien bleiben scharf
    const snapX = (x: number) => (Math.floor(x * sx) + 0.5) / sx;
    const snapY = (y: number) => (Math.floor(y * sy) + 0.5) / sy;
    const links = plotLinks(W), breite = plotBreite(W), rechts = links + breite;
    const X = (i: number) => links + ((i - von) / (bis - von)) * breite;
    const f = d.f;
    const XF = (j: number) => X(j / f);
    // Zeitmarken (für die Achse unten und feine senkrechte Linien in allen Zeilen)
    const t0 = wertBei(d.fx.t, von * f), t1 = wertBei(d.fx.t, bis * f);
    const schrittS = zeitSchritt(t1 - t0, breite);
    const marken: { x: number; text: string }[] = [];
    for (let k = Math.ceil(t0 / schrittS - 1e-9); k * schrittS <= t1 + 1e-9 && marken.length < 400; k++) {
      marken.push({ x: XF(stelleBeiZeit(d.fx, k * schrittS)), text: zeitMarke(k * schrittS, schrittS) });
    }
    // Kurvennummern oben als kleine Schilder
    c.font = `700 9.5px ${SCHRIFT}`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    let letzteRechts = -Infinity;
    for (const k of d.kurven) {
      if (k.scheitel < von || k.scheitel > bis) continue;
      const x = X(k.scheitel);
      const text = kurveKurz(k), w = c.measureText(text).width + 10;
      if (x - w / 2 < letzteRechts + 3) continue;
      c.fillStyle = "rgba(255,255,255,0.08)";
      c.beginPath();
      c.roundRect(x - w / 2, 2, w, 13, 6.5);
      c.fill();
      c.fillStyle = "rgba(232,237,245,0.9)";
      c.fillText(text, x, 8.7);
      letzteRechts = x + w / 2;
    }
    c.textBaseline = "alphabetic";
    const a0 = Math.max(0, Math.floor(von * f)), a1 = Math.min(d.fr.t.length - 1, Math.ceil(bis * f));
    // so viele Messpunkte, wie Bildschirmpunkte da sind (mehr sieht man nicht)
    const schritt = Math.max(1, Math.floor((a1 - a0) / (breite * sx)));
    for (const { z, y, h } of plaetze) {
      // Karte der Zeile: ruhige Fläche mit runden Ecken – zwischen den Karten scheint der Grund durch (Abgrenzung)
      c.fillStyle = "rgba(255,255,255,0.038)";
      c.beginPath();
      c.roundRect(0, y, W, h, 8);
      c.fill();
      c.save();
      c.beginPath();
      c.rect(links, y, breite, h);
      c.clip();
      // Kurvenbereiche (Bremsbeginn bis Ausgang) leicht hinterlegt – zeigt die Struktur der Runde
      c.fillStyle = "rgba(255,255,255,0.03)";
      for (const k of d.kurven) {
        if (k.ende < von || k.start > bis) continue;
        const x0 = Math.max(links, X(k.start)), x1 = Math.min(rechts, X(k.ende));
        c.fillRect(x0, y, Math.max(1, x1 - x0), h);
      }
      // feine senkrechte Zeitlinien: man liest über alle Zeilen hinweg dieselbe Stelle
      c.fillStyle = "rgba(255,255,255,0.045)";
      for (const m of marken) c.fillRect(snapX(m.x) - 0.5 / sx, y, 1 / sx, h);
      const [a, b] = this.reihen(z);
      const { min, max } = bereichFuer(z, a, b, von * f, bis * f);
      const innen = Math.max(4, h - 8);
      const Y = (w: number) => y + 4 + innen - ((w * z.faktor - min) / (max - min || 1)) * innen;
      // hohe Zeile (Einzelansicht, „Größer“): Werte-Skala mit feinen Linien, Zahlen links im Diagramm
      if (h >= 70) {
        const Ywert = (wert: number) => y + 4 + innen - ((wert - min) / (max - min || 1)) * innen;
        const marken = z.stufen ? skalaMarken(min, max, h, 22).filter((m) => Number.isInteger(m)) : skalaMarken(min, max, h);
        c.font = `600 9.5px ${SCHRIFT}`;
        c.textAlign = "left";
        c.textBaseline = "bottom";
        for (const m of marken) {
          const yy = snapY(Ywert(m));
          if (yy < y + 3 || yy > y + h - 1) continue;
          c.fillStyle = "rgba(255,255,255,0.06)";
          c.fillRect(links, yy - 0.5 / sy, breite, 1 / sy);
          // ganz oben: Zahl unter die Linie statt darüber (sonst ragt sie aus der Zeile)
          const oben = yy - 11 < y;
          c.textBaseline = oben ? "top" : "bottom";
          c.fillStyle = "rgba(200,208,220,0.62)";
          c.fillText(z.stufen ? String(m) : m.toLocaleString("de-DE", { maximumFractionDigits: 2 }), links + 5, oben ? yy + 2 : yy - 2);
        }
        c.textBaseline = "alphabetic";
      }
      // Hilfslinie: Nulllinie (Lenkung, Kräfte, Abstand) – sonst keine
      if (z.nulllinie) {
        c.fillStyle = "rgba(255,255,255,0.16)";
        c.fillRect(links, snapY(Y(0)) - 0.5 / sy, breite, 1 / sy);
      }
      // Linie und – mit basisY – die Fläche zwischen Linie und basisY. Die Fläche läuft über dieselben Punkte (Fund 07.12.:
      // vorher wurde die Linie als eigener Teilpfad angehängt und schräg geschlossen – in der Einzelansicht eine Diagonale)
      const pfad = (w: ArrayLike<number>, basisY?: number) => {
        const p = new Path2D();
        const fl = basisY != null ? new Path2D() : null;
        let offen = false, flOffen = false, erstes = NaN, letztes = NaN;
        if (z.stufen) {
          let vorY = 0;
          for (let j = a0; j <= a1; j += schritt) {
            const yy = Y(gangBei(w, j));
            if (j === a0) p.moveTo(XF(j), yy);
            else { p.lineTo(XF(j), vorY); p.lineTo(XF(j), yy); }
            vorY = yy;
          }
          return { p, fl: null, erstes: XF(a0), letztes: XF(a1) };
        }
        // Lücken (z. B. Kurvenkraft ohne Fahrtrichtung) unterbrechen Linie und Fläche
        for (let j = a0; j <= a1; j += schritt) {
          const yy = Y(w[j]);
          if (!Number.isFinite(yy)) {
            if (fl && flOffen) { fl.lineTo(letztes, basisY!); fl.closePath(); flOffen = false; }
            offen = false;
            continue;
          }
          const xx = XF(j);
          if (offen) p.lineTo(xx, yy);
          else { p.moveTo(xx, yy); offen = true; }
          if (fl) {
            if (!flOffen) { fl.moveTo(xx, basisY!); flOffen = true; }
            fl.lineTo(xx, yy);
          }
          if (Number.isNaN(erstes)) erstes = xx;
          letztes = xx;
        }
        if (fl && flOffen) { fl.lineTo(letztes, basisY!); fl.closePath(); }
        return { p, fl, erstes, letztes };
      };
      if (z.paar || z.id === "balance") {
        // Abstand: Fläche zur Nulllinie – rot, wo du hinten liegst, grün, wo du vorn bist; Balance: oben Übersteuern
        // (pink), unten Untersteuern (türkis), wie in der 3D-Ansicht
        const y0 = Y(0), [obenF, untenF] = z.paar ? [mitDeckkraft(messfarbe("verlust", "#ff5c5c"), 0.26), mitDeckkraft(messfarbe("gewinn", "#38d27c"), 0.26)] : [mitDeckkraft(messfarben().ueber, 0.5), mitDeckkraft(messfarben().unter, 0.45)];
        const { p, fl, erstes } = pfad(b, y0);
        if (fl && Number.isFinite(erstes)) {
          c.save();
          c.beginPath();
          c.rect(links, y, breite, Math.max(0, y0 - y));
          c.clip();
          c.fillStyle = obenF;
          c.fill(fl);
          c.restore();
          c.save();
          c.beginPath();
          c.rect(links, y0, breite, Math.max(0, y + h - y0));
          c.clip();
          c.fillStyle = untenF;
          c.fill(fl);
          c.restore();
        }
        if (!z.paar) {
          c.strokeStyle = d.farben[0];
          c.lineWidth = 1.3;
          c.stroke(pfad(a).p);
        }
        c.strokeStyle = d.farben[1];
        c.lineWidth = 1.6;
        c.stroke(p);
      } else {
        [a, b].forEach((w, k) => {
          // Fläche unter deiner Linie (Pedale, Tempo): klar, ohne Verlauf – man sieht sofort Form und Unterschied
          const mitFlaeche = k === 1 && (z.flaeche || z.id === "tempo");
          const { p, fl } = pfad(w, mitFlaeche ? y + h : undefined);
          if (fl) {
            c.fillStyle = mitAlpha(d.farben[1], 0.12);
            c.fill(fl);
          }
          c.strokeStyle = d.farben[k];
          c.lineWidth = k === 0 ? 1.5 : 1.9;
          c.stroke(p);
        });
      }
      c.restore();
    }
    // Zeitachse unten (Zeit deiner Runde): Marken so fein, wie der Ausschnitt es zulässt – bis auf 0,01 s
    const yAchse = H - 3;
    c.font = `600 9.5px ${SCHRIFT}`;
    c.textAlign = "center";
    let letzteMarke = -Infinity;
    for (const m of marken) {
      const w = c.measureText(m.text).width;
      if (m.x - w / 2 < letzteMarke + 8 || m.x - w / 2 < links || m.x + w / 2 > W - 2) continue;
      c.fillStyle = "rgba(200,208,220,0.72)";
      c.fillText(m.text, m.x, yAchse);
      letzteMarke = m.x + w / 2;
    }
    // links neben der Achse: Zoom-Stufe (gelb) bzw. was die Achse zeigt
    c.textAlign = "left";
    c.font = `700 9px ${SCHRIFT}`;
    if (this.ausschnitt) {
      c.fillStyle = hexMitAlpha(bildFarben().aktion, 0.95);
      c.fillText(`ZOOM ${Math.round(((d.sr.t.length - 1) / (bis - von)) * 10) / 10}×`.replace(".", ","), 10, yAchse);
    } else {
      c.fillStyle = "rgba(200,208,220,0.6)";
      c.fillText(W < 520 ? "ZEIT" : "ZEIT (DU)", 10, yAchse);
    }
    this.vorlage = v;
    this.vorlageFuer = schluessel;
    return v;
  }

  /** gewünschte Höhe an den Kasten geben (CSS-Variable --spur-h): so viele Werte, so hoch – CSS deckelt sie */
  private hoeheMelden(W: number) {
    const box = this.c.parentElement;
    if (!box) return;
    // immer die Höhe aller gewählten Zeilen: die Großansicht nimmt 3D und Tipps keinen Platz weg (Wunsch 07.12.)
    const ids = this.alleZeilen().map((z) => z.id);
    const wert = `${wunschHoehe(ids, istSchmal(W))}px`;
    if (wert === this.hoeheGesetzt) return;
    this.hoeheGesetzt = wert;
    box.style.setProperty("--spur-h", wert);
  }

  /** Neu zeichnen mit dem Strich an der Stelle (Raster mit Bruchteil) */
  zeichnen(stelle: number) {
    const d = this.daten;
    const rahmen = this.c.getBoundingClientRect();
    const W = rahmen.width, H = rahmen.height;
    if (W >= 50) this.hoeheMelden(W);
    if (!d || W < 50 || H < 40) return;
    this.stelle = stelle;
    const { w: pw, h: ph } = bildpunkte(W, H, window.devicePixelRatio || 1, this.pixel);
    if (this.c.width !== pw || this.c.height !== ph) {
      this.c.width = pw;
      this.c.height = ph;
    }
    const c = this.c.getContext("2d");
    const v = this.vorzeichnen(W, H, pw, ph);
    if (!c || !v) return;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, pw, ph);
    c.drawImage(v, 0, 0);
    const sx = pw / W, sy = ph / H;
    c.setTransform(sx, 0, 0, sy, 0, 0);
    const snapX = (x: number) => (Math.floor(x * sx) + 0.5) / sx;
    const n = d.sr.t.length - 1, links = plotLinks(W), breite = plotBreite(W);
    const { von, bis } = this.bereich();
    const xVon = (i: number) => links + ((i - von) / (bis - von)) * breite;
    const unten = H - ACHSE - 2;
    const plaetze = this.plaetze(H, W);
    const fehlt = this.einzeln.length ? [] : this.zeilen().filter((z) => !plaetze.some((q) => q.z.id === z.id));
    if (fehlt.length !== this.verborgen.length || fehlt.some((z, i) => z !== this.verborgen[i])) {
      this.verborgen = fehlt;
      this.wahlFuellen();
    }
    // Zeilen der Großansicht abgewählt („Werte“): nur die übrigen behalten, sonst wieder alle
    if (this.einzeln.length && this.einzeln.some((id) => !plaetze.some((q) => q.z.id === id))) {
      this.einzelnSetzen(this.einzeln.filter((id) => plaetze.some((q) => q.z.id === id)));
      return;
    }
    this.letzte = { plaetze, W, H };
    this.namenSetzen(plaetze, W);
    const zeiger = this.zeiger && this.zeiger.i >= von && this.zeiger.i <= bis ? this.zeiger : null;
    // Zeile unter der Maus (im Diagramm oder auf dem Namen): Rand in der Aktionsfarbe
    const unterMaus = this.hervor ? plaetze.find((q) => q.z.id === this.hervor)
      : this.zeiger ? plaetze.find((q) => this.zeiger!.y >= q.y && this.zeiger!.y < q.y + q.h) : undefined;
    if (unterMaus) {
      c.strokeStyle = hexMitAlpha(bildFarben().aktion, 0.55);
      c.lineWidth = 1;
      c.beginPath();
      c.roundRect(0.5, unterMaus.y + 0.5, W - 1, unterMaus.h - 1, 8);
      c.stroke();
    }
    if (stelle >= von && stelle <= bis) {
      // Stelle der Autos: weißer Strich, oben eine gelbe Marke
      const x = snapX(xVon(stelle));
      c.fillStyle = "rgba(255,255,255,0.92)";
      c.fillRect(x - 0.75, OBEN, 1.5, unten - OBEN);
      c.fillStyle = bildFarben().aktion;
      c.beginPath();
      c.moveTo(x - 5, OBEN - 4);
      c.lineTo(x + 5, OBEN - 4);
      c.lineTo(x, OBEN + 2);
      c.closePath();
      c.fill();
    }
    if (zeiger) {
      // Fadenkreuz: gestrichelt, mit der Zeit an dieser Stelle unten an der Achse
      const x = snapX(xVon(zeiger.i));
      c.save();
      c.setLineDash([3, 3]);
      c.strokeStyle = "rgba(255,255,255,0.5)";
      c.lineWidth = 1 / sx;
      c.beginPath();
      c.moveTo(x, OBEN);
      c.lineTo(x, unten);
      c.stroke();
      c.restore();
      const t = wertBei(d.fx.t, zeiger.i * d.f);
      const text = zeitMarke(t, 0.01);
      c.font = `700 10px ${SCHRIFT}`;
      const w = c.measureText(text).width + 12;
      const bx = Math.max(links, Math.min(W - 4 - w, x - w / 2));
      c.fillStyle = bildFarben().aktion;
      c.beginPath();
      c.roundRect(bx, H - ACHSE, w, ACHSE - 1, 6.5);
      c.fill();
      c.fillStyle = bildFarben().aufAktion;
      c.textAlign = "center";
      c.fillText(text, bx + w / 2, H - 3.5);
    }
    // Werte in der Namensspalte (Referenz blau, du gelb) – an der Maus, sonst an der Stelle der Autos
    const ort = (zeiger ? zeiger.i : stelle) * d.f;
    for (const { z } of plaetze) {
      const feld = this.namenEl.get(z.id);
      if (!feld) continue;
      const [a, b] = this.reihen(z);
      if (z.paar) {
        const wert = wertBei(b, ort);
        textSetzen(feld.du, wertText(z, b, ort)); // Einheit (s) nur in der Erklärung, wie bei allen Zeilen
        const art = !Number.isFinite(wert) || Math.abs(wert) < 0.005 ? "du" : wert > 0 ? "du hinten" : "du vorn";
        if (feld.du.className !== art) feld.du.className = art;
      } else {
        textSetzen(feld.ref, wertText(z, a, ort));
        textSetzen(feld.du, wertText(z, b, ort));
      }
    }
    this.c.setAttribute("aria-valuenow", String(Math.round((stelle / n) * 100)));
    this.c.setAttribute("aria-valuetext", `${Math.round((stelle / n) * 100)} % der Runde`);
  }
}
