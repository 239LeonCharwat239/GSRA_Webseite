// Fahrwerk zeigen (fahrwerk.ts rechnet): So steht das Auto langsam und schnell, so nah kommt es der Strecke, so arbeiten die
// Dämpfer. Bilder als SVG – damit gelten Hell/Dunkel, Farbwelt und „Farben sehen“ von selbst. Alle Texte per textContent.
import { zahl } from "./analyse.ts";
import { anstellung, KLASSEN, LANGSAM_MM, RAEDER, tiefText, type Fahrwerk, type FahrwerkWerte, type Stand, type Worte } from "./fahrwerk.ts";

const SVG = "http://www.w3.org/2000/svg";
const neu = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text?: string) => {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
};
const form = (tag: string, werte: Record<string, string | number>) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, w] of Object.entries(werte)) e.setAttribute(k, String(w));
  return e;
};
const bild = (b: number, h: number, klasse: string, text: string) => {
  const s = document.createElementNS(SVG, "svg");
  for (const [k, w] of Object.entries({ viewBox: `0 0 ${b} ${h}`, class: klasse, role: "img", "aria-label": text })) s.setAttribute(k, w);
  return s;
};
const r1 = (x: number) => Math.round(x * 10) / 10;
type Seite = "ref" | "du";

/** Auto von der Seite, vorn ist rechts: Umriss, Straße und der Unterboden beider Runden – die Höhe ist stark vergrößert */
const HOCH = 46;
function standBild(name: string, ref: Stand | null, du: Stand | null, px: number, w: Worte): HTMLElement {
  const f = neu("figure", "fw-stand"), kopf = neu("figcaption", "", name), boden = 104;
  kopf.append(" ", neu("small", "", `um ${w.tempo((du ?? ref)!.kmh)}`));
  const s = bild(300, 110, "fw-seite", `${name}: Höhe des Unterbodens vorn und hinten`);
  s.append(form("path", { d: "M14 60V24H34V34L88 28Q112 8 142 7H160Q186 9 208 30L262 40Q284 46 288 62", class: "fw-umriss" }));
  for (const x of [70, 232]) s.append(form("circle", { cx: x, cy: boden - 30, r: 29, class: "fw-rad" }), form("circle", { cx: x, cy: boden - 30, r: 17, class: "fw-rad" }));
  s.append(form("path", { d: `M4 ${boden}H296`, class: "fw-strasse" }));
  const zeilen = [["ref", ref], ["du", du]] as const;
  for (const [wer, st] of zeilen) if (st) s.append(form("path", { d: `M16 ${r1(boden - st.hinten * px)}L286 ${r1(boden - st.vorn * px)}`, class: `fw-boden ${wer}` }));
  const werte = neu("div", "fw-werte");
  for (const [achse, wo] of [["hinten", "Hinten"], ["vorn", "Vorn"]] as const) {
    const z = neu("span", "", `${wo} `);
    for (const [wer, st] of zeilen) if (st) z.append(neu(wer === "du" ? "strong" : "span", wer, String(Math.round(st[achse]))), " ");
    z.append(neu("small", "", "mm"));
    werte.append(z);
  }
  f.append(kopf, s, werte);
  return f;
}

/** Balken je 10 mm/s (zwei Klassen zusammen) */
const BALKEN = KLASSEN / 2;
const balken = (tempo: Float32Array, rad: number) => Array.from({ length: BALKEN }, (_, i) => tempo[rad * KLASSEN + i * 2] + tempo[rad * KLASSEN + i * 2 + 1]);
/** Ein Rad: gelbe Balken = du, blaue Linie = Referenz; links der Mitte federt es aus, rechts ein */
function daempferBild(rad: number, ref: Float32Array | null, du: Float32Array | null, max: number, werte: FahrwerkWerte | null): HTMLElement {
  const f = neu("figure", "fw-rad-bild"), B = 160, H = 50, b = B / BALKEN, y = (x: number) => r1(H - (x / max) * (H - 4));
  const s = bild(B, H, "fw-kurve", `Dämpfer ${RAEDER[rad]}: wie lange mit welcher Geschwindigkeit`), langsam = (LANGSAM_MM / 200) * (B / 2);
  s.append(form("rect", { x: B / 2 - langsam, y: 0, width: langsam * 2, height: H, class: "fw-langsam" }));
  if (du) {
    let d = "";
    balken(du, rad).forEach((x, i) => { if (x > 0) d += `M${r1(i * b + 0.4)} ${H}V${y(x)}h${r1(b - 0.8)}V${H}z`; });
    s.append(form("path", { d, class: "fw-balken" }));
  }
  if (ref) s.append(form("path", { d: balken(ref, rad).map((x, i) => `${i ? "L" : "M"}${r1(i * b)} ${y(x)}H${r1((i + 1) * b)}`).join(""), class: "fw-linie" }));
  s.append(form("path", { d: `M${B / 2} 0V${H}M0 ${H}H${B}`, class: "fw-achse" }));
  const kopf = neu("figcaption", "", RAEDER[rad]), d = werte?.daempfer?.[rad];
  if (d) {
    const aus = Math.round(d.aus * 100);
    kopf.append(" ", neu("small", "", `aus ${aus} · ein ${100 - aus} %`));
    f.title = `Du, ${RAEDER[rad]}: ${aus} % der Zeit federt das Rad aus, ${100 - aus} % ein – ${Math.round(d.langsam * 100)} % davon langsam`;
  }
  f.append(kopf, s);
  return f;
}

type Zeile = (titel: string, einheit: string, hilfe: string, ref: string, du: string, diff: string, art: string) => HTMLElement;
export type FahrwerkKachel = {
  ref: Fahrwerk | null; du: Fahrwerk | null; refWerte: FahrwerkWerte | null; duWerte: FahrwerkWerte | null;
  /** selbes Auto bei gleicher Nässe? */
  gleich: boolean;
  saetze: string[]; worte: Worte;
  /** Kopf und Zeile der Tabelle – dieselben wie bei „Auto-Verhalten“ */
  kopf: () => HTMLElement; zeile: Zeile;
  verweise: HTMLElement[];
};

/** Inhalt der Kachel „Fahrwerk“ */
export function fahrwerkFuellen(k: HTMLElement, o: FahrwerkKachel): void {
  const { refWerte: r, duWerte: d, worte: w } = o, hoehe = (x: FahrwerkWerte | null) => (x?.art === "hoehe" ? x : null), hr = hoehe(r), hd = hoehe(d);
  const innen = neu("div", "fw-innen"), links = neu("div", "fw-spalte"), rechts = neu("div", "fw-spalte"), tabelle = neu("div", "s-tabelle");
  tabelle.append(o.kopf());
  const zeile = (titel: string, hilfe: string, a: number | null | undefined, b: number | null | undefined, eng = false) => {
    const diff = a != null && b != null ? Math.round(b) - Math.round(a) : null;
    tabelle.append(o.zeile(titel, "mm", hilfe, a == null ? "–" : zahl(a, 0), b == null ? "–" : zahl(b, 0), diff == null ? "–" : diff === 0 ? "±0" : `${diff > 0 ? "+" : "−"}${Math.abs(diff)}`,
      eng ? "achtung" : diff != null && Math.abs(diff) >= 3 ? "anders" : ""));
  };
  if (hr || hd) {
    const alle = [hr?.langsam, hr?.schnell, hd?.langsam, hd?.schnell].flatMap((s) => (s ? [s.vorn, s.hinten] : [])), px = HOCH / Math.max(40, ...alle);
    const staende = neu("div", "fw-staende");
    staende.append(standBild("Langsam", hr?.langsam ?? null, hd?.langsam ?? null, px, w), standBild("Schnell", hr?.schnell ?? null, hd?.schnell ?? null, px, w));
    links.append(neu("h4", "s-unter", "So hoch liegt das Auto"), staende);
    zeile("Anstellung bei Tempo", "Heck höher als die Front", hr && anstellung("hoehe", hr.schnell), hd && anstellung("hoehe", hd.schnell));
    if (hr?.tief || hd?.tief) for (const i of [0, 1] as const) {
      const t = (hd?.tief ?? hr!.tief!)[i], rand = hd?.rand[i];
      zeile(`Tiefster Punkt ${i ? "hinten" : "vorn"}`, `${tiefText(t, w)}${rand ? ` · auf dem Randstein ${Math.round(rand.mm)} mm (${w.ort(rand.bei)})` : ""}`, hr?.tief?.[i].mm, hd?.tief?.[i].mm, (hd?.tief?.[i].mm ?? 99) <= 5);
    }
    zeile("Kippen", "zwischen Bremsen und Gasgeben, hinten zu vorn", hr?.nicken, hd?.nicken);
    zeile("Neigung", "in Kurven, links zu rechts", hr?.neigung, hd?.neigung);
  } else {
    links.append(neu("p", "t-text", "Dieses Auto nennt während der Fahrt keine Fahrhöhe. Gemessen ist, wie weit die Dämpfer eingefedert sind – die Höhe steht oft in der Telemetrie-Datei von iRacing (im Auto Alt + L)."));
    for (const [achse, wo] of [["vorn", "Front"], ["hinten", "Heck"]] as const) for (const [st, name] of [["langsam", "langsam"], ["schnell", "schnell"]] as const) {
      const s = (d ?? r)![st];
      zeile(`${wo} eingefedert, ${name}`, `um ${w.tempo(s.kmh)}`, r?.[st][achse], d?.[st][achse]);
    }
  }
  links.append(tabelle);
  const tr = o.ref?.tempo ?? null, td = o.du?.tempo ?? null;
  if (tr || td) {
    const max = Math.max(0.01, ...[tr, td].flatMap((t) => (t ? RAEDER.flatMap((_, i) => balken(t, i)) : [])));
    const vier = neu("div", "fw-raeder");
    RAEDER.forEach((_, i) => vier.append(daempferBild(i, tr, td, max, d)));
    rechts.append(neu("h4", "s-unter", "So arbeiten die Dämpfer"), vier,
      neu("p", "t-begriff", `Links der Mitte federt das Rad aus, rechts ein. Heller Streifen: langsam (bis ${LANGSAM_MM} mm/s) – das kommt vom Bremsen, Lenken und Gasgeben, weiter außen von Bodenwellen und Randsteinen. Faustregel: Beide Seiten sehen etwa gleich aus.`));
  }
  innen.append(links, ...(rechts.childElementCount ? [rechts] : []));
  k.append(innen);
  if (o.saetze.length) {
    const liste = neu("ul", "s-deutung");
    for (const s of o.saetze) liste.append(neu("li", "", s));
    k.append(neu("h4", "s-unter", "Was das fürs Setup heißen kann"), liste);
  }
  const fuss = neu("p", "t-begriff"), hinweise: string[] = [];
  const eine = (x: FahrwerkWerte | null, wer: Seite) => (!x ? `${wer === "ref" ? "Zur Referenz" : "Zu deiner Runde"} fehlen die Fahrwerksdaten.` : (hr || hd) && x.art === "weg" ? `${wer === "ref" ? "Zur Referenz" : "Zu deiner Runde"} fehlt die Fahrhöhe.` : "");
  hinweise.push(eine(r, "ref"), eine(d, "du"));
  if (r && d && !o.gleich) hinweise.push("Anderes Auto oder andere Nässe – die Werte lassen sich nur grob vergleichen.");
  if (hr || hd) hinweise.push("Gemessen wird an festen Punkten des Autos – der Splitter kann noch tiefer liegen.");
  hinweise.push("Auch ein voller Tank drückt das Auto herunter.");
  fuss.append(`${hinweise.filter(Boolean).join(" ")} `);
  o.verweise.forEach((v, i) => fuss.append(...(i ? [" · "] : []), v));
  k.append(fuss);
}
