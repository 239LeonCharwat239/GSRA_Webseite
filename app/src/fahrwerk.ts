// Fahrwerk auswerten (Wunsch 24.12.: Fahrhöhen, Dämpfer und Aufsetzen als Hilfe fürs Setup). Reine Rechnung, die Ansicht
// steht in fahrwerk-ansicht.ts.
//
// Quellen – iRacing liefert je nach Auto nicht alles, Fehlendes bleibt einfach weg:
//  * Telemetrie-Datei (.ibt): Fahrhöhe je Ecke, Weg und Geschwindigkeit der Dämpfer
//  * live: Weg und Geschwindigkeit der Dämpfer, bei manchen Autos auch die Fahrhöhe
// Zu jeder Runde wird nur das Ergebnis gespeichert (rund 9 KB): die Lage an 501 Stellen, die tiefsten Punkte und wie lange
// jeder Dämpfer mit welcher Geschwindigkeit unterwegs war. Was „einfedern“ heißt, prüfen wir an den Daten (beim Bremsen geht
// die Front runter und das Heck hoch) – so stimmt es auch, falls ein Auto andersherum zählt.
import type { Spur } from "./analyse.ts";
import type { Probe } from "./typen.ts";

/** Stellen je Runde (dazu die Ziellinie) */
export const FN = 500;
const STELLEN = FN + 1;
/** Klassen der Dämpfergeschwindigkeit: −200 … +200 mm/s in Schritten von 5 (+ = einfedern) */
export const KLASSE_MM = 5, KLASSEN = 80;
/** bis hier gilt ein Dämpfer als „langsam“ (Bremsen, Einlenken, Gasgeben), darüber kommen Bodenwellen und Randsteine */
export const LANGSAM_MM = 25;
export const RAEDER = ["vorn links", "vorn rechts", "hinten links", "hinten rechts"] as const;

export type Fahrwerk = {
  /** gemessene Fahrhöhe über der Fahrbahn – oder, wo das Auto keine nennt, der Weg der Dämpfer (+ = eingefedert) */
  art: "hoehe" | "weg";
  /** Lage in mm: je Stelle vier Werte (VL, VR, HL, HR) */
  lage: Float32Array;
  /** nur bei Fahrhöhe: tiefste Punkte als Streckenanteil und mm – vorn, hinten (auf Asphalt), vorn, hinten (mit Randsteinen) */
  tief?: Float32Array;
  /** Anteil der Fahrzeit je Klasse der Dämpfergeschwindigkeit, je Rad KLASSEN Werte (Summe je Rad = 1) */
  tempo?: Float32Array;
};

/** Ein Messpunkt: Streckenanteil, Zeit (s), Tempo (m/s), Gas, Bremse, Rad neben dem Asphalt (0/1), dann je Rad Fahrhöhe (m),
 *  Dämpferweg (m) und Dämpfergeschwindigkeit (m/s); NaN = nicht geliefert */
export type RohFahrwerk = number[];
const HOEHE = 6, WEG = 10, TEMPO = 14;
const VIER = [0, 1, 2, 3] as const;
type Vier = ReadonlyArray<number | null | undefined> | undefined;

/** Messpunkt zusammenstellen; null, wenn das Auto gar nichts davon liefert (dann kostet es auch keinen Speicher) */
export function rohFahrwerk(a: number, t: number, v: number, g: number, b: number, rand: boolean, hoehe: Vier, weg: Vier, tempo: Vier): RohFahrwerk | null {
  const q = [a, t, v, g, b, rand ? 1 : 0];
  let da = false;
  for (const vier of [hoehe, weg, tempo]) for (const k of VIER) {
    const x = vier?.[k], ok = typeof x === "number" && Number.isFinite(x);
    if (ok && x !== 0) da = true;
    q.push(ok ? x : Number.NaN);
  }
  return da ? q : null;
}
export const rohAusProbe = (p: Probe, t: number): RohFahrwerk | null =>
  !p.fahrhoehe && !p.daempferWeg ? null
    : rohFahrwerk(p.anteil ?? 0, t, p.tempo ?? 0, p.gas ?? 0, p.bremse ?? 0, (p.randsteinRaeder ?? 0) > 0 || (p.untergrund ?? 0) >= 11, p.fahrhoehe, p.daempferWeg, p.daempferTempo);

/** Liefern alle vier Räder fast durchgehend Werte, die sich auch bewegen? (Eingefrorene Nullen sind keine Messung.) */
function gemessen(p: readonly RohFahrwerk[], ab: number): boolean {
  let da = 0;
  const min = [Infinity, Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity, -Infinity];
  for (const q of p) {
    if (!VIER.every((k) => Math.abs(q[ab + k]) < 1)) continue; // NaN und Unsinn über 1 m fallen hier heraus
    da++;
    for (const k of VIER) { min[k] = Math.min(min[k], q[ab + k]); max[k] = Math.max(max[k], q[ab + k]); }
  }
  return da >= p.length * 0.95 && VIER.every((k) => max[k] - min[k] > 0.0005);
}

/** Mittel je Stelle der Runde (mm); null bei einer Lücke über 3 % der Runde */
function aufStellen(p: readonly RohFahrwerk[], ab: number, faktor: number): Float32Array | null {
  const summe = new Float64Array(STELLEN * 4), n = new Uint16Array(STELLEN), aus = new Float32Array(STELLEN * 4), luecke = 15;
  for (const q of p) {
    const i = Math.round(q[0] * FN);
    if (!(i >= 0 && i <= FN) || !VIER.every((k) => Math.abs(q[ab + k]) < 1)) continue;
    n[i]++;
    for (const k of VIER) summe[i * 4 + k] += q[ab + k];
  }
  let vor = -1;
  const setzen = (i: number, f: (k: number) => number) => { for (const k of VIER) aus[i * 4 + k] = f(k); };
  for (let i = 0; i <= FN; i++) {
    if (!n[i]) continue;
    setzen(i, (k) => (summe[i * 4 + k] / n[i]) * faktor);
    if (i - vor > (vor < 0 ? luecke + 1 : luecke)) return null;
    for (let j = vor + 1; j < i; j++) setzen(j, (k) => (vor < 0 ? aus[i * 4 + k] : aus[vor * 4 + k] + ((aus[i * 4 + k] - aus[vor * 4 + k]) * (j - vor)) / (i - vor)));
    vor = i;
  }
  if (vor < 0 || FN - vor > luecke) return null;
  for (let j = vor + 1; j <= FN; j++) setzen(j, (k) => aus[vor * 4 + k]);
  return aus;
}

const mittlerer = (a: number, b: number, c: number) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
/** Tiefste Punkte je Achse aus allen Messungen; eine einzelne Fehlmessung zählt nicht (mittlerer von drei Werten) */
function tiefste(p: readonly RohFahrwerk[]): Float32Array | undefined {
  const aus = new Float32Array(8);
  for (const achse of [0, 1]) {
    const h = p.map((q) => Math.min(q[HOEHE + achse * 2], q[HOEHE + achse * 2 + 1]));
    let asphalt = -1, alle = -1, wA = Infinity, wB = Infinity;
    for (let i = 1; i < h.length - 1; i++) {
      if (!(p[i][2] > 8)) continue; // im Stand und in der Box zählt es nicht
      const m = mittlerer(h[i - 1], h[i], h[i + 1]);
      if (m < wB) { wB = m; alle = i; }
      if (m < wA && !p[i - 1][5] && !p[i][5] && !p[i + 1][5]) { wA = m; asphalt = i; }
    }
    if (alle < 0) return undefined;
    if (asphalt < 0) { asphalt = alle; wA = wB; }
    aus.set([p[asphalt][0], wA * 1000], achse * 2);
    aus.set([p[alle][0], wB * 1000], 4 + achse * 2);
  }
  return aus.every(Number.isFinite) ? aus : undefined;
}

/** +1, wenn ein größerer Dämpferweg „eingefedert“ heißt, −1 umgekehrt, 0 = nicht zu erkennen. Mit Fahrhöhe: wird das Auto
 *  tiefer, federt es ein. Ohne: beim Bremsen federt die Front ein und das Heck aus */
function wegRichtung(p: readonly RohFahrwerk[], mitHoehe: boolean): number {
  if (mitHoehe) {
    let c = 0;
    for (let i = 1; i < p.length; i++) for (const k of VIER) {
      const x = (p[i][WEG + k] - p[i - 1][WEG + k]) * (p[i][HOEHE + k] - p[i - 1][HOEHE + k]);
      if (Number.isFinite(x)) c -= x;
    }
    return Math.sign(c);
  }
  let bs = 0, bn = 0, gs = 0, gn = 0;
  for (const q of p) {
    const d = (q[WEG] + q[WEG + 1] - q[WEG + 2] - q[WEG + 3]) / 2;
    if (!Number.isFinite(d) || q[2] < 15) continue;
    if (q[4] > 0.4) { bs += d; bn++; } else if (q[3] > 0.9 && q[4] < 0.02) { gs += d; gn++; }
  }
  if (bn < 20 || gn < 20) return 0;
  const u = bs / bn - gs / gn;
  return Math.abs(u) < 0.0003 ? 0 : Math.sign(u);
}

/** Wie lange war jeder Dämpfer mit welcher Geschwindigkeit unterwegs? undefined, wenn die Richtung nicht zu erkennen ist */
function verteilung(p: readonly RohFahrwerk[], ab: number, richtung: number): Float32Array | undefined {
  // gehört die Geschwindigkeit mit gleichem Vorzeichen zum Weg (bzw. zur Höhe)?
  let c = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const dt = p[i + 1][1] - p[i - 1][1];
    if (!(dt > 0 && dt < 0.1)) continue;
    for (const k of VIER) {
      const x = p[i][TEMPO + k] * (p[i + 1][ab + k] - p[i - 1][ab + k]);
      if (Number.isFinite(x)) c += x;
    }
  }
  const r = Math.sign(c) * richtung;
  if (!r) return undefined;
  const summe = [0, 0, 0, 0], roh = new Float64Array(4 * KLASSEN);
  for (let i = 0; i < p.length - 1; i++) {
    const dt = Math.min(0.05, p[i + 1][1] - p[i][1]);
    if (!(dt > 0) || !(p[i][2] > 8)) continue;
    for (const k of VIER) {
      const s = p[i][TEMPO + k] * r * 1000;
      if (!Number.isFinite(s)) continue;
      roh[k * KLASSEN + Math.min(KLASSEN - 1, Math.max(0, Math.floor(s / KLASSE_MM) + KLASSEN / 2))] += dt;
      summe[k] += dt;
    }
  }
  if (summe.some((x) => x < 10)) return undefined;
  return Float32Array.from(roh, (x, i) => x / summe[Math.floor(i / KLASSEN)]);
}

/** Aus allen Messpunkten einer Runde die Auswertung; undefined, wenn das Auto keine brauchbaren Werte liefert */
export function fahrwerkRechnen(roh: ReadonlyArray<RohFahrwerk | null>): Fahrwerk | undefined {
  const p = roh.filter((q): q is RohFahrwerk => !!q);
  if (p.length < 300) return undefined;
  const mitHoehe = gemessen(p, HOEHE), mitWeg = gemessen(p, WEG);
  if (!mitHoehe && !mitWeg) return undefined;
  const r = mitWeg ? wegRichtung(p, mitHoehe) : 0;
  const lage = mitHoehe ? aufStellen(p, HOEHE, 1000) : r ? aufStellen(p, WEG, 1000 * r) : null;
  if (!lage) return undefined;
  const tief = mitHoehe ? tiefste(p) : undefined;
  const tempo = mitWeg && r ? verteilung(p, WEG, r) : mitHoehe ? verteilung(p, HOEHE, -1) : undefined;
  const f: Fahrwerk = { art: mitHoehe ? "hoehe" : "weg", lage, ...(tief ? { tief } : {}), ...(tempo ? { tempo } : {}) };
  return fahrwerkOk(f) ? f : undefined;
}

// ---------------------------------------------------------------- Prüfen, speichern
const reihe = (x: unknown, laenge: number, min: number, max: number): x is Float32Array =>
  x instanceof Float32Array && x.length === laenge && x.every((w) => Number.isFinite(w) && w >= min && w <= max);
/** Aus Speicher oder Datei: nur vollständig und plausibel */
export function fahrwerkOk(x: unknown): x is Fahrwerk {
  const f = x as Fahrwerk | null | undefined;
  return !!f && typeof f === "object" && (f.art === "hoehe" || f.art === "weg") && reihe(f.lage, STELLEN * 4, -1000, 1000)
    && (f.tief === undefined || reihe(f.tief, 8, -1000, 1000)) && (f.tempo === undefined || reihe(f.tempo, 4 * KLASSEN, 0, 1.001));
}
export const fahrwerkFeld = (x: unknown): { fahrwerk?: Fahrwerk } => (fahrwerkOk(x) ? { fahrwerk: x } : {});

const zuText = (w: Float32Array, faktor: number) => {
  const b = new DataView(new ArrayBuffer(w.length * 2));
  w.forEach((x, i) => b.setInt16(i * 2, Math.max(-32768, Math.min(32767, Math.round(x * faktor))), true));
  let s = "";
  for (let i = 0; i < b.byteLength; i++) s += String.fromCharCode(b.getUint8(i));
  return btoa(s);
};
const ausText = (t: unknown, laenge: number, faktor: number): Float32Array | undefined => {
  if (typeof t !== "string" || t.length > laenge * 3 || !/^[A-Za-z0-9+/]+={0,2}$/.test(t)) return undefined;
  let roh: string;
  try { roh = atob(t); } catch { return undefined; }
  if (roh.length !== laenge * 2) return undefined;
  const b = new DataView(new ArrayBuffer(roh.length));
  for (let i = 0; i < roh.length; i++) b.setUint8(i, roh.charCodeAt(i));
  return Float32Array.from({ length: laenge }, (_, i) => b.getInt16(i * 2, true) / faktor);
};
/** Tiefste Punkte: Streckenanteil in Zehntausendsteln, Höhe in Zehntel-Millimetern */
const TIEF = [10_000, 10, 10_000, 10, 10_000, 10, 10_000, 10] as const;
/** Für die Rundendatei im Konto (etwa 6 KB; ältere Apps überlesen es) */
export function fahrwerkAlsText(f: Fahrwerk | null | undefined): Record<string, string> | undefined {
  if (!fahrwerkOk(f)) return undefined;
  return { art: f.art, lage: zuText(f.lage, 10), ...(f.tief ? { tief: zuText(f.tief.map((x, i) => x * TIEF[i]), 1) } : {}), ...(f.tempo ? { tempo: zuText(f.tempo, 30_000) } : {}) };
}
export function fahrwerkAusText(x: unknown): Fahrwerk | undefined {
  if (!x || typeof x !== "object") return undefined;
  const o = x as Record<string, unknown>, lage = ausText(o.lage, STELLEN * 4, 10), tief = ausText(o.tief, 8, 1)?.map((w, i) => w / TIEF[i]), tempo = ausText(o.tempo, 4 * KLASSEN, 30_000);
  const f = { art: o.art, lage, ...(tief ? { tief } : {}), ...(tempo ? { tempo } : {}) };
  return fahrwerkOk(f) ? f : undefined;
}

// ---------------------------------------------------------------- Auswerten
/** Lage der Achsen in mm bei einem Tempo */
export type Stand = { kmh: number; vorn: number; hinten: number };
export type Tiefpunkt = { mm: number; bei: number; kmh: number };
/** Anteile der Fahrzeit eines Dämpfers */
export type Daempfer = { langsam: number; ein: number; aus: number };
export type FahrwerkWerte = {
  art: Fahrwerk["art"];
  /** Mittel über das langsamste und das schnellste Fünftel der Strecke */
  langsam: Stand; schnell: Stand;
  /** wie weit das Auto zwischen Bremsen und Gasgeben kippt (Unterschied hinten zu vorn, mm) */
  nicken: number;
  /** wie weit es sich in Kurven zur Seite legt (Unterschied links zu rechts, mm) */
  neigung: number;
  /** tiefste Punkte vorn und hinten auf Asphalt; rand = noch deutlich tiefer auf Randsteinen (sonst null) */
  tief: [vorn: Tiefpunkt, hinten: Tiefpunkt] | null;
  rand: [vorn: Tiefpunkt | null, hinten: Tiefpunkt | null];
  daempfer: Daempfer[] | null;
};

/** Quantil einer Liste (0…1) */
const quantil = (w: number[], q: number) => {
  const s = [...w].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * q)))];
};
/** Anstellung in mm: Heck höher als die Front = positiv (beim Dämpferweg: Front weiter eingefedert) */
export const anstellung = (art: Fahrwerk["art"], s: { vorn: number; hinten: number }) => (art === "hoehe" ? s.hinten - s.vorn : s.vorn - s.hinten);

export function fahrwerkWerte(f: Fahrwerk, s: Spur): FahrwerkWerte {
  const L = f.lage, schritt = (s.v.length - 1) / FN;
  const tempo = Float64Array.from({ length: STELLEN }, (_, i) => s.v[Math.round(i * schritt)] * 3.6);
  const vorn = (i: number) => (L[i * 4] + L[i * 4 + 1]) / 2, hinten = (i: number) => (L[i * 4 + 2] + L[i * 4 + 3]) / 2;
  const nach = Array.from({ length: STELLEN }, (_, i) => i).sort((a, b) => tempo[a] - tempo[b]), fuenftel = Math.floor(STELLEN / 5);
  const stand = (liste: number[]): Stand => {
    const m = (g: (i: number) => number) => liste.reduce((x, i) => x + g(i), 0) / liste.length;
    return { kmh: m((i) => tempo[i]), vorn: m(vorn), hinten: m(hinten) };
  };
  const kippen = nach.map((i) => anstellung(f.art, { vorn: vorn(i), hinten: hinten(i) }));
  const seite = nach.map((i) => Math.abs(L[i * 4] - L[i * 4 + 1] + L[i * 4 + 2] - L[i * 4 + 3]) / 2);
  const punkt = (ab: number): Tiefpunkt => ({ mm: f.tief![ab + 1], bei: f.tief![ab], kmh: tempo[Math.min(FN, Math.max(0, Math.round(f.tief![ab] * FN)))] });
  const tief: FahrwerkWerte["tief"] = f.tief ? [punkt(0), punkt(2)] : null;
  const rand = (achse: 0 | 1) => { const r = tief ? punkt(4 + achse * 2) : null; return r && r.mm < tief![achse].mm - 3 ? r : null; };
  return {
    art: f.art, langsam: stand(nach.slice(0, fuenftel)), schnell: stand(nach.slice(-fuenftel)),
    nicken: quantil(kippen, 0.95) - quantil(kippen, 0.05), neigung: quantil(seite, 0.95), tief, rand: [rand(0), rand(1)],
    daempfer: f.tempo ? VIER.map((k) => daempfer(f.tempo!, k)) : null,
  };
}
function daempfer(tempo: Float32Array, rad: number): Daempfer {
  const mitte = KLASSEN / 2, grenze = LANGSAM_MM / KLASSE_MM, d = { langsam: 0, ein: 0, aus: 0 };
  for (let c = 0; c < KLASSEN; c++) {
    const w = tempo[rad * KLASSEN + c];
    if (c >= mitte - grenze && c < mitte + grenze) d.langsam += w;
    if (c >= mitte) d.ein += w; else d.aus += w;
  }
  return d;
}

/** Linien fürs Diagramm: Lage vorn und hinten auf n + 1 Stellen */
export function achsLinien(f: Fahrwerk, n: number): { vorn: Float32Array; hinten: Float32Array } {
  const aus = { vorn: new Float32Array(n + 1), hinten: new Float32Array(n + 1) };
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * FN, j = Math.min(FN - 1, Math.floor(x)), t = x - j;
    const w = (k: number) => f.lage[j * 4 + k] + (f.lage[j * 4 + 4 + k] - f.lage[j * 4 + k]) * t;
    aus.vorn[i] = (w(0) + w(1)) / 2;
    aus.hinten[i] = (w(2) + w(3)) / 2;
  }
  return aus;
}

// ---------------------------------------------------------------- In Worten
export type Worte = { /** „Kurve 4“ zum Streckenanteil */ ort: (a: number) => string; /** „214 km/h“ */ tempo: (kmh: number) => string };
const mm = (x: number) => `${Math.round(Math.abs(x))} mm`;
/** Unterschied der ganzen Millimeter – dieselbe Zahl wie in der Tabelle */
const unterschied = (x: number, y: number) => Math.round(x) - Math.round(y);
export const tiefText = (t: Tiefpunkt, w: Worte) => `${w.ort(t.bei)}, ${w.tempo(t.kmh)}`;

/** Was das Auto in den schnellen Kurven vor allem tut (fahrverhalten.ts): schieben, Heck kommt – oder nichts Eindeutiges */
export function schnelleKurven(w: FahrwerkWerte, kurven: ReadonlyArray<{ kmh: number; art: "untersteuern" | "uebersteuern" }>): "schiebt" | "heck" | null {
  const ab = w.langsam.kmh + 0.4 * (w.schnell.kmh - w.langsam.kmh), schnell = kurven.filter((k) => k.kmh >= ab);
  const unter = schnell.filter((k) => k.art === "untersteuern").length;
  return unter * 2 === schnell.length ? null : unter * 2 > schnell.length ? "schiebt" : "heck";
}

/** So nah an der Strecke wird es eng (mm) */
export const ENG = 5;
/** ab diesem Unterschied zwischen Aus- und Einfedern (Anteil der Zeit) arbeitet ein Dämpfer ungleich */
export const SCHIEF = 0.12;
export type FahrwerkHinweis = { titel: string; text: string };
export const fahrwerkSaetze = (du: FahrwerkWerte, ref: FahrwerkWerte | null, gleich: boolean, schnell: "schiebt" | "heck" | null, w: Worte): string[] => fahrwerkHinweise(du, ref, gleich, schnell, w).map((h) => h.text);
/** Höchstens drei Hinweise, das Wichtigste zuerst – nur, was die Messwerte hergeben. gleich = selbes Auto, gleiche Nässe;
 *  schnell = was das Auto in schnellen Kurven tut (nur zusammen mit der Fahrhöhe ist es ein Hinweis auf die Federn) */
export function fahrwerkHinweise(du: FahrwerkWerte, ref: FahrwerkWerte | null, gleich: boolean, schnell: "schiebt" | "heck" | null, w: Worte): FahrwerkHinweis[] {
  const hinweise: FahrwerkHinweis[] = [], s = { push: (titel: string, text: string) => { hinweise.push({ titel, text }); } };
  if (du.tief) {
    const nah = du.tief.map((t, i) => ({ t, wo: i ? "Hinten" : "Vorn" })).filter((x) => x.t.mm <= ENG).sort((a, b) => a.t.mm - b.t.mm);
    if (nah.length) {
      const { t, wo } = nah[0], h = Math.max(0, Math.round(t.mm));
      s.push(wo === "Vorn" ? "Vorn mehr Luft geben" : "Hinten mehr Luft geben", `${wo} kommt dein Auto bis auf ${h} mm an die Strecke (${tiefText(t, w)}). Setzt es auf, fehlt dort plötzlich Haftung – ${wo === "Vorn" ? "vorn" : "hinten"} etwas höher oder härtere Federn schaffen Luft.`);
    }
  }
  if (du.art === "hoehe" && schnell) {
    const l = anstellung("hoehe", du.langsam) - anstellung("hoehe", du.schnell);
    if (schnell === "schiebt" && l >= 5) s.push("Hinten härtere Federn probieren", `In schnellen Kurven schiebt dein Auto – und mit dem Tempo drückt es das Heck ${mm(l)} weiter herunter als die Front. Härtere Federn hinten halten die Anstellung und geben der Front Halt.`);
    else if (schnell === "heck" && l <= -5) s.push("Vorn härtere Federn probieren", `In schnellen Kurven kommt dein Heck – und mit dem Tempo drückt es die Front ${mm(l)} weiter herunter als das Heck. Härtere Federn vorn halten das Auto ruhiger.`);
  }
  const beide = gleich && ref && ref.art === du.art && Math.abs(ref.schnell.kmh - du.schnell.kmh) < 0.1 * ref.schnell.kmh ? ref : null;
  if (beide && du.art === "hoehe") {
    const v = unterschied(du.schnell.vorn, beide.schnell.vorn), a = unterschied(anstellung("hoehe", du.schnell), anstellung("hoehe", beide.schnell));
    if (Math.abs(a) >= 3) {
      s.push(a < 0 ? "Dein Heck liegt tiefer als in der Referenz" : "Dein Heck liegt höher als in der Referenz", a < 0 ? `Bei Tempo ist deine Anstellung ${mm(a)} kleiner als in der Referenz. Das beruhigt das Heck, nimmt der Front in schnellen Kurven aber Halt.`
        : `Bei Tempo ist deine Anstellung ${mm(a)} größer als in der Referenz. Das gibt der Front in schnellen Kurven Halt, macht das Heck aber nervöser.`);
    } else if (Math.abs(v) >= 3) {
      s.push(v > 0 ? "Vorn tiefer probieren" : "Vorn liegst du tiefer als die Referenz", v > 0 ? `Bei Tempo liegt dein Auto vorn ${mm(v)} höher als in der Referenz. Tiefer bringt meist mehr Abtrieb, solange es nicht aufsetzt.`
        : `Bei Tempo liegt dein Auto vorn ${mm(v)} tiefer als in der Referenz – meist mehr Abtrieb, aber weniger Luft bis zum Aufsetzen.`);
    }
    const n = du.nicken - beide.nicken;
    if (Math.abs(n) >= 4 && Math.abs(n) >= 0.2 * beide.nicken) {
      s.push(n > 0 ? "Dein Auto kippt mehr als die Referenz" : "Dein Auto liegt ruhiger als die Referenz", n > 0 ? `Dein Auto kippt zwischen Bremsen und Gasgeben stärker (${mm(du.nicken)} statt ${mm(beide.nicken)}). Das kommt von härterem Bremsen – oder von weicheren Federn und Dämpfern.`
        : `Dein Auto kippt zwischen Bremsen und Gasgeben weniger als in der Referenz (${mm(du.nicken)} statt ${mm(beide.nicken)}) – es liegt ruhiger.`);
    }
  }
  if (du.daempfer) {
    // Auf einer ganzen Runde federt ein Rad genauso weit ein wie aus. Braucht eine Richtung mehr Zeit, bremst der Dämpfer dort stärker
    const schief = du.daempfer.map((d, i) => ({ i, d, u: d.aus - d.ein })).sort((a, b) => Math.abs(b.u) - Math.abs(a.u))[0];
    if (Math.abs(schief.u) >= SCHIEF) {
      const ebenso = du.daempfer.map((d) => Math.sign(d.aus - d.ein) === Math.sign(schief.u) && Math.abs(d.aus - d.ein) >= 0.08);
      const wo = ebenso.every(Boolean) ? "An allen vier Rädern" : ebenso[schief.i ^ 1] ? (schief.i < 2 ? "Vorn" : "Hinten") : RAEDER[schief.i].replace(/^./, (c) => c.toUpperCase());
      const aus = Math.round(schief.d.aus * 100), ein = 100 - aus;
      s.push(schief.u > 0 ? "Zugstufe weicher probieren" : "Druckstufe weicher probieren", schief.u > 0 ? `${wo} braucht das Ausfedern mehr Zeit als das Einfedern (${aus} zu ${ein} %). Die Zugstufe ist dort im Verhältnis straff – Faustregel: beides etwa gleich.`
        : `${wo} braucht das Einfedern mehr Zeit als das Ausfedern (${ein} zu ${aus} %). Die Druckstufe ist dort im Verhältnis straff – Faustregel: beides etwa gleich.`);
    }
  }
  return hinweise.slice(0, 3);
}

/** Was herauskommt, in einem Satz – die Überschrift der Kachel */
export function fahrwerkTitel(du: FahrwerkWerte, hinweise: readonly FahrwerkHinweis[], w: Worte): { art: "gut" | "etwas" | "mehr"; titel: string; text: string } {
  const nah = du.tief?.map((t, i) => ({ t, wo: i ? "Hinten" : "Vorn" })).sort((a, b) => a.t.mm - b.t.mm)[0];
  if (nah && nah.t.mm <= ENG) {
    const h = Math.max(0, Math.round(nah.t.mm));
    return { art: "mehr", titel: h === 0 ? `${nah.wo} setzt dein Auto auf.` : `${nah.wo} kommt dein Auto der Strecke sehr nah.`, text: `${h === 0 ? "Keine Luft mehr" : `Nur noch ${h} mm Luft`}: ${tiefText(nah.t, w)}. Setzt es auf, fehlt dort plötzlich Haftung.` };
  }
  const luft = nah ? "Genug Luft bis zur Strecke. " : "";
  if (du.daempfer?.some((d) => Math.abs(d.aus - d.ein) >= SCHIEF)) return { art: "etwas", titel: "Deine Dämpfer arbeiten ungleich.", text: `${luft}Mindestens ein Rad braucht in eine Richtung deutlich länger als in die andere.` };
  if (hinweise.length) return { art: "etwas", titel: "Dein Fahrwerk passt, eine Sache fällt auf.", text: `${luft}${hinweise[0].titel}.` };
  return { art: "gut", titel: "Dein Fahrwerk arbeitet unauffällig.", text: `${luft}${du.daempfer ? "Die Räder federn in beide Richtungen etwa gleich." : "An den Messwerten fällt nichts auf."}` };
}

const r0 = (x: number) => Math.round(x);
/** Kurz und in festen Feldern für den Renningenieur */
export function fahrwerkFuerKi(du: FahrwerkWerte, ref: FahrwerkWerte | null, saetze: string[], w: Worte): Record<string, unknown> {
  const eine = (x: FahrwerkWerte) => ({
    messgroesse: x.art === "hoehe" ? "Fahrhöhe in mm" : "Dämpferweg in mm (mehr = weiter eingefedert)",
    langsam: `${r0(x.langsam.kmh)} km/h: vorn ${r0(x.langsam.vorn)}, hinten ${r0(x.langsam.hinten)}`, schnell: `${r0(x.schnell.kmh)} km/h: vorn ${r0(x.schnell.vorn)}, hinten ${r0(x.schnell.hinten)}`,
    kippt_bremsen_gas_mm: r0(x.nicken), neigung_kurve_mm: r0(x.neigung),
    ...(x.tief ? { tiefster_punkt: `vorn ${r0(x.tief[0].mm)} mm (${tiefText(x.tief[0], w)}), hinten ${r0(x.tief[1].mm)} mm (${tiefText(x.tief[1], w)})` } : {}),
    ...(x.daempfer ? { daempfer_zeit_ein_aus_prozent: x.daempfer.map((d, i) => `${RAEDER[i]} ${r0(d.ein * 100)}/${r0(d.aus * 100)}`).join(", ") } : {}),
  });
  return { deine_runde: eine(du), ...(ref ? { referenz: eine(ref) } : {}), ...(saetze.length ? { auffaellig: saetze } : {}) };
}
