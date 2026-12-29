// Gemeinsame Bausteine der Auswertungen Haftung und Fahrwerk (29.12.): Überschrift in Klartext, Wertung mit Zeichen und Wort,
// Tipp-Karten, runde Anzeige. Texte immer per textContent, Farben nur über Variablen – so passen Hell/Dunkel, Farbwelt und
// „Farben sehen“ von selbst. Eine Farbe steht nie allein: Zeichen und Wort sagen dasselbe.
import type { Wertung } from "./haftung-lesen.ts";

const SVG = "http://www.w3.org/2000/svg";
export const neu = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text?: string) => {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
};
export const form = (tag: string, werte: Record<string, string | number>, text?: string) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, w] of Object.entries(werte)) e.setAttribute(k, String(w));
  if (text != null) e.textContent = text;
  return e;
};
export const bild = (b: number, h: number, klasse: string, beschreibung: string): SVGSVGElement => {
  const s = document.createElementNS(SVG, "svg");
  for (const [k, w] of Object.entries({ viewBox: `0 0 ${b} ${h}`, class: klasse, role: "img", "aria-label": beschreibung })) s.setAttribute(k, w);
  return s;
};
export const r1 = (x: number) => Math.round(x * 10) / 10;

/** Zeichen der Wertung: Haken, Welle, Pfeil nach oben */
const ZEICHEN: Record<Wertung, string> = { gut: "M4 8.5l2.8 2.8L12.2 5", etwas: "M3.5 9c1.5-2.6 3-2.6 4.5-1s3 1.6 4.5-1", mehr: "M8 12.5V4M4.5 7.5L8 4l3.5 3.5" };
export function zeichen(art: Wertung): SVGSVGElement {
  const s = bild(16, 16, "aw-zeichen", "");
  s.setAttribute("aria-hidden", "true");
  s.append(form("path", { d: ZEICHEN[art] }));
  return s;
}
/** kleine Marke „✓ passt“ */
export function marke(art: Wertung, text: string): HTMLElement {
  const e = neu("span", `aw-marke ${art}`);
  e.append(zeichen(art), neu("span", "", text));
  return e;
}
/** Was herauskommt, groß und in einem Satz */
export function aussage(art: Wertung, titel: string, text: string): HTMLElement {
  const e = neu("div", `aw-aussage ${art}`), z = neu("span", "aw-kreis"), t = neu("div");
  z.append(zeichen(art));
  t.append(neu("strong", "", titel), neu("p", "", text));
  e.append(z, t);
  return e;
}
/** „● Referenz  ● Du“ */
export function legende(refName: string): HTMLElement {
  const e = neu("p", "aw-legende"), r = neu("span"), d = neu("span");
  r.append(neu("i", "ref"), refName);
  d.append(neu("i", "du"), "Du");
  e.append(r, d);
  return e;
}
export type TippInhalt = { titel: string; text: string; klein?: string; klick?: () => void; hinweis?: string; zusatz?: HTMLElement };
/** Tipp-Karte mit Nummer; mit klick ein Knopf */
export function tippKarte(nr: number, t: TippInhalt): HTMLElement {
  const e = t.klick ? neu("button", "aw-tipp") : neu("div", "aw-tipp"), k = neu("div", "aw-tipp-text");
  if (e instanceof HTMLButtonElement) { e.type = "button"; e.addEventListener("click", t.klick!); }
  if (t.hinweis) e.title = t.hinweis;
  if (t.klein) k.append(neu("small", "", t.klein));
  k.append(neu("strong", "", t.titel), neu("span", "aw-tipp-satz", t.text));
  if (t.zusatz) k.append(t.zusatz);
  e.append(neu("span", "aw-nr", String(nr)), k);
  return e;
}
export function tippReihe(titel: string, karten: HTMLElement[]): HTMLElement {
  const e = neu("section", "aw-tipps"), r = neu("div", "aw-tipp-reihe");
  r.append(...karten);
  e.append(neu("h4", "aw-titel", titel), r);
  return e;
}
/** Aufklapper für alles, was man erst beim zweiten Blick braucht */
export function aufklapper(titel: string, ...inhalt: Array<Node | string>): HTMLDetailsElement {
  const e = neu("details", "aw-mehr"), i = neu("div", "aw-mehr-innen");
  i.append(...inhalt);
  e.append(neu("summary", "", titel), i);
  return e;
}

/** Runde Anzeige über 270°: gelber Bogen = du, blauer Strich = Referenz, in der Mitte die Zahl */
export function rundAnzeige(ref: number, du: number): HTMLElement {
  const e = neu("span", "aw-rund"), s = bild(64, 64, "", `Du ${Math.round(du * 100)} %, Referenz ${Math.round(ref * 100)} %`), r = 27, zahl = neu("strong", "", String(Math.round(du * 100)));
  const kreis = (klasse: string, anteil: number) => form("circle", { cx: 32, cy: 32, r, class: klasse, pathLength: 360, "stroke-dasharray": `${r1(Math.max(0.01, 270 * Math.min(1, anteil)))} 360`, transform: "rotate(135 32 32)" });
  const w = ((135 + 270 * Math.min(1, ref)) * Math.PI) / 180, an = (h: number) => `${r1(32 + Math.cos(w) * h)} ${r1(32 + Math.sin(w) * h)}`;
  s.append(kreis("grund", 1), kreis("du", du), form("path", { d: `M${an(r - 5)}L${an(r + 5)}`, class: "ref" }));
  zahl.append(neu("small", "", "%"));
  e.append(s, zahl);
  return e;
}
