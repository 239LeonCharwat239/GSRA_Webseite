// Kurvennummern je Strecke (Fund 25.12. an zwei Fahrten in Interlagos: Dieselbe Stelle hieß trocken „Kurve 10“ und im Regen
// „Kurve 11“; im Vergleich ohne laufende Fahrt zählten sogar nur die Bremszonen). Eine Strecke bekommt ihre Nummern einmal und
// behält sie – live, im Vergleich, in den Stints und beim Renningenieur:
//  1. geprüfte Strecken: Nummern wie auf dem Streckenplan, die Lage an echten Fahrten gemessen (GEPRUEFT);
//  2. sonst aus den ersten ganzen Runden (kurven-offiziell.ts), gemerkt auf diesem Gerät. Ersetzt wird das nur durch eine
//     sicherere Messung: trocken statt nass, mit der Kurvenzahl von iRacing statt ohne.
import { offizielleKurvenFinden, type OffizielleKurve } from "./kurven-offiziell.ts";
import { gruppe } from "./naesse.ts";
import type { Runde } from "./runden.ts";

/** Je Kurve: Beginn, Scheitel, Ende (Promille der Runde) und Richtungsänderung in Grad (+ rechts, − links) */
type Zeile = readonly [von: number, scheitel: number, bis: number, grad: number];
/** offiziell = Zählung mit dem Streckenplan verglichen */
const GEPRUEFT: { strecke: string; laengeM: number; offiziell?: true; kurven: readonly Zeile[] }[] = [
  // Gemessen an 16 gültigen Runden vom 24.12. (12 trocken, 4 nass). Zählung laut Streckenplan, 15 Kurven: 1–2 Senna-S, 3 Curva do
  // Sol, 4–5 Descida do Lago, 6–7 Ferradura, 8 Laranjinha, 9 Pinheirinho, 10 Bico de Pato, 11 Mergulho, 12 Junção, 13 Café,
  // 14 Subida dos Boxes, 15 Arquibancadas
  { strecke: "autodromo jose carlos pace", laengeM: 4222.6, offiziell: true, kurven: [[66, 82, 92, -106], [96, 104, 115, 58], [121, 130, 173, -84], [314, 327, 348, -88], [351, 361, 387, -57], [458, 478, 491, 70], [492, 505, 517, 55],
    [530, 542, 556, 125], [560, 574, 597, -158], [606, 637, 656, 185], [661, 685, 714, -102], [743, 755, 788, -120], [803, 843, 881, -62], [902, 930, 946, -18], [958, 966, 985, -5]] },
  // Gemessen am Rennen vom 29.11. (9 Runden). Zählung nach dem Hinweis des Fahrers: Das S vor den letzten beiden Kurven beginnt mit Kurve 8
  { strecke: "motorsport arena oschersleben", laengeM: 3610.4, kurven: [[106, 120, 131, -34], [138, 160, 201, 206], [261, 282, 308, -168], [378, 430, 455, -113], [461, 487, 517, 194], [539, 551, 555, 23], [573, 588, 610, 79],
    [744, 767, 771, 56], [775, 778, 801, -56], [840, 855, 874, 60], [900, 920, 937, 120]] },
];

type Eintrag = { strecke: string; laengeM: number; guete: number; kurven: OffizielleKurve[] };
const SPEICHER = "gsra_kurven", MAX = 200;
const ganz = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const ausZeilen = (z: readonly Zeile[]): OffizielleKurve[] =>
  z.map(([von, scheitel, bis, grad], i) => ({ nr: i + 1, von: von / 1000, scheitel: scheitel / 1000, bis: bis / 1000, grad: Math.abs(grad), richtung: grad > 0 ? "rechts" : "links" }));
/** Name ohne Akzente und Großbuchstaben, damit kleine Unterschiede in der Schreibweise nichts ausmachen */
const schlicht = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
/** gleiche Strecke und gleiche Variante: Die Länge unterscheidet Grand-Prix-Kurs und kurzen Kurs */
const passt = (e: { strecke: string; laengeM: number }, strecke: string, laengeM: number) => e.strecke === schlicht(strecke) && Math.abs(e.laengeM - laengeM) <= e.laengeM * 0.01;

/** Gemerktes aus dem Gerätespeicher, geprüft – Unsinn fällt weg */
export function kurvenLesen(roh: unknown): Eintrag[] {
  if (!Array.isArray(roh)) return [];
  return roh.slice(-MAX).flatMap((e): Eintrag[] => {
    if (!Array.isArray(e) || typeof e[0] !== "string" || !e[0] || e[0].length > 160 || !ganz(e[1]) || e[1] < 300 || e[1] > 40_000 || !ganz(e[2]) || !Array.isArray(e[3])) return [];
    const z = e[3] as unknown[];
    const gut = z.length > 0 && z.length <= 80 && z.every((k, i) => Array.isArray(k) && k.length === 4 && k.every(ganz) && k[0] >= 0 && k[0] <= k[1] && k[1] <= k[2] && k[2] <= 1000 && Math.abs(k[3]) <= 720 && (!i || k[0] >= (z[i - 1] as Zeile)[0]));
    return gut ? [{ strecke: e[0], laengeM: e[1], guete: Math.max(0, Math.min(3, Math.round(e[2]))), kurven: ausZeilen(z as Zeile[]) }] : [];
  });
}
let buch: Eintrag[] | null = null;
function gemerkt(): Eintrag[] {
  if (!buch) {
    try { buch = kurvenLesen(JSON.parse(localStorage.getItem(SPEICHER) ?? "[]")); } catch { buch = []; }
  }
  return buch;
}
function sichern() {
  const promille = (x: number) => Math.round(x * 10_000) / 10;
  try {
    localStorage.setItem(SPEICHER, JSON.stringify(gemerkt().map((e) => [e.strecke, Math.round(e.laengeM * 10) / 10, e.guete, e.kurven.map((k) => [promille(k.von), promille(k.scheitel), promille(k.bis), k.richtung === "rechts" ? k.grad : -k.grad])])));
  } catch { /* voll oder gesperrt: gilt bis zum Neustart */ }
}
/** Alles Gemerkte vergessen (für Tests) */
export const kurvenVergessen = () => { buch = []; };

const geprueft = (strecke: string, laengeM: number) => { const e = GEPRUEFT.find((x) => passt(x, strecke, laengeM)); return e ? ausZeilen(e.kurven) : null; };

/** Zählung an dieser Strecke mit dem offiziellen Plan verglichen? */
export const zaehlungGeprueft = (strecke: string | null | undefined, laengeM: number | null | undefined) => Boolean(strecke && laengeM && GEPRUEFT.some((e) => e.offiziell && passt(e, strecke, laengeM)));

/** Kurven dieser Strecke: geprüft oder gemerkt; null = noch unbekannt */
export function kurvenDerStrecke(strecke: string | null | undefined, laengeM: number | null | undefined): OffizielleKurve[] | null {
  if (!strecke || !laengeM) return null;
  return geprueft(strecke, laengeM) ?? gemerkt().find((e) => passt(e, strecke, laengeM))?.kurven ?? null;
}

/**
 * Kurven dieser Strecke aus ganzen Runden bestimmen und merken. anzahl = Kurvenzahl laut iRacing (falls bekannt).
 * fest = daran ändert sich in dieser Sitzung nichts mehr. Eine einzelne Runde gibt nur vorläufige Nummern: Mit ungewöhnlicher
 * Linie kann ein Knick mehr oder weniger herauskommen (Fund 29.11.).
 */
export function kurvenLernen(strecke: string | null | undefined, laengeM: number | null | undefined, anzahl: number | null | undefined, runden: readonly Runde[]): { kurven: OffizielleKurve[]; fest: boolean } | null {
  if (!laengeM) return null;
  const fertig = strecke ? geprueft(strecke, laengeM) : null;
  if (fertig) return { kurven: fertig, fest: true };
  const da = strecke ? gemerkt().find((e) => passt(e, strecke, laengeM)) : undefined;
  const ganze = runden.filter((r) => r.punkte.length > 500 && !r.inBox), trocken = ganze.filter((r) => gruppe(r) === "trocken");
  const wahl = trocken.length >= 2 || trocken.length === ganze.length ? trocken : ganze;
  const guete = (wahl === trocken ? 2 : 0) + (anzahl ? 1 : 0), bisher = da && { kurven: da.kurven, fest: da.guete >= (anzahl ? 3 : 2) };
  if (!wahl.length || (da && da.guete >= guete)) return bisher ?? null;
  // die schnellsten gültigen Runden; ohne zwei gültige zählen alle
  const gueltig = wahl.filter((r) => r.gueltig), beste = [...(gueltig.length >= 2 ? gueltig : wahl)].sort((a, b) => a.zeit - b.zeit).slice(0, 6);
  const kurven = offizielleKurvenFinden(beste.map((r) => r.punkte), laengeM, anzahl);
  if (!kurven.length) return bisher ?? null;
  const sicher = beste.length >= 3 || (beste.length === 2 && beste.every((r) => offizielleKurvenFinden(r.punkte, laengeM, anzahl).length === kurven.length));
  if (!sicher) return bisher ?? { kurven, fest: false };
  if (strecke) {
    buch = [...gemerkt().filter((e) => e !== da), { strecke: schlicht(strecke).slice(0, 160), laengeM, guete, kurven }].slice(-MAX);
    sichern();
  }
  return { kurven, fest: guete >= (anzahl ? 3 : 2) || wahl !== trocken };
}
