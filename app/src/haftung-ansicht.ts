// Haftungsdiagramm zeigen (haftung.ts rechnet): Kreis = Grenze des Autos, Mitte = keine Kraft. Oben Gas, unten Bremse, links und
// rechts die Kurven. In einer Kurve zeigen zwei Linien den Weg durch die Phasen, bei der ganzen Runde alle Stellen als Punkte.
// Gezeichnet als SVG – so gelten Hell/Dunkel, Farbwelt und „Farben sehen“ von selbst. Alle Texte per textContent.
import { kurveText, zahl, type Kurve } from "./analyse.ts";
import { grenzeText, haftungsBild, HF, HN, imDiagramm, kurvenHaftung, nutzung, PHASEN, phasenSatz, type Grenze, type HaftungsBild, type Kraefte } from "./haftung.ts";
import { tempoText } from "./einheiten.ts";

const SVG = "http://www.w3.org/2000/svg";
const neu = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text?: string) => {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
};
const form = (tag: string, werte: Record<string, string | number>, text?: string) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, w] of Object.entries(werte)) e.setAttribute(k, String(w));
  if (text != null) e.textContent = text;
  return e;
};

/** Bildgröße, Halbmesser des Grenzkreises und Mitte */
const B = 308, H = 260, R = 100, X = B / 2, M = H / 2;
/** weiter außen als 118 % wird am Rand gezeichnet (kurze Spitzen, Randstein) */
const platz = ([x, y]: [number, number]): [number, number] | null => {
  if (!Number.isFinite(x + y)) return null;
  const f = Math.min(1, 1.18 / Math.max(1e-6, Math.hypot(x, y)));
  return [X + x * f * R, M - y * f * R];
};
const r1 = (x: number) => Math.round(x * 10) / 10;

export type HaftungsDaten = { ref: Kraefte; du: Kraefte; gRef: Grenze; gDu: Grenze };

/** Weg durch einen Abschnitt (Linie, Lücken bleiben Lücken) */
function weg(k: Kraefte, g: Grenze, von: number, bis: number): string {
  let d = "", auf = false;
  for (let i = von; i <= bis; i += 2) {
    const p = platz(imDiagramm(k, i, g));
    if (!p) { auf = false; continue; }
    d += `${auf ? "L" : "M"}${r1(p[0])} ${r1(p[1])}`;
    auf = true;
  }
  return d;
}
/** alle Stellen der Runde als Punkte (kurze Striche mit runden Enden – ein einziges Element statt Tausender) */
function wolke(k: Kraefte, g: Grenze): string {
  let d = "";
  for (let i = 0; i <= HN; i += 5) {
    const p = platz(imDiagramm(k, i, g));
    if (p) d += `M${r1(p[0])} ${r1(p[1])}h.01`;
  }
  return d;
}

/** Diagramm mit zwei Runden; kurve = nur dieser Abschnitt */
export function haftungsDiagramm(d: HaftungsDaten, kurve: Kurve | null): SVGSVGElement {
  const s = document.createElementNS(SVG, "svg");
  s.setAttribute("viewBox", `0 0 ${B} ${H}`);
  s.setAttribute("class", "haft-bild");
  s.setAttribute("role", "img");
  s.setAttribute("aria-label", "Haftungsdiagramm: oben Gas, unten Bremse, links und rechts Kurven. Der äußere Kreis ist die Grenze des Autos.");
  s.append(form("circle", { cx: X, cy: M, r: R, class: "haft-grenze" }));
  for (const a of [0.5, 0.75]) s.append(form("circle", { cx: X, cy: M, r: R * a, class: "haft-ring" }), form("text", { x: X + 3, y: M - R * a - 3, class: "haft-zahl" }, `${a * 100} %`));
  s.append(form("path", { d: `M${X - R} ${M}H${X + R}M${X} ${M - R}V${M + R}`, class: "haft-achse" }));
  for (const [x, y, t, anker] of [[X, 14, "Gas", "middle"], [X, 255, "Bremse", "middle"], [2, M + 4, "links", "start"], [B - 2, M + 4, "rechts", "end"]] as const) s.append(form("text", { x, y, class: "haft-name", "text-anchor": anker }, t));
  const zwei = [[d.ref, d.gRef, "ref"], [d.du, d.gDu, "du"]] as const;
  if (!kurve) {
    for (const [k, g, wer] of zwei) s.append(form("path", { d: wolke(k, g), class: `haft-wolke ${wer}` }));
    return s;
  }
  const von = Math.round(kurve.start * HF), bis = Math.min(HN, Math.round(kurve.ende * HF)), mitte = Math.round(kurve.scheitel * HF);
  for (const [k, g, wer] of zwei) {
    s.append(form("path", { d: weg(k, g, von, bis), class: `haft-weg ${wer}` }));
    const p = platz(imDiagramm(k, mitte, g));
    if (p) s.append(form("circle", { cx: r1(p[0]), cy: r1(p[1]), r: 4.5, class: `haft-mitte ${wer}` }));
  }
  return s;
}

/** Zeile „Einlenken  Referenz 88 % · Du 71 %“ mit zwei Balken */
function phasenZeile(name: string, ref: number, du: number, titel = ""): HTMLElement {
  const z = neu("div", "haft-zeile");
  if (titel) z.title = titel;
  const balken = neu("span", "haft-balken");
  for (const [w, wer] of [[ref, "ref"], [du, "du"]] as const) {
    const b = neu("span"), i = neu("i", wer);
    i.style.width = `${Math.round(w * 100)}%`;
    b.append(i);
    balken.append(b);
  }
  const werte = neu("span", "haft-werte");
  werte.append(neu("span", "ref", `${Math.round(ref * 100)} %`), neu("strong", "du", `${Math.round(du * 100)} %`));
  z.append(neu("span", "haft-phase", name), balken, werte);
  return z;
}

export type HaftungsKarte = {
  daten: HaftungsDaten | null;
  kurven: readonly Kurve[];
  /** gewählte Kurve; null = ganze Runde */
  kurve: Kurve | null;
  refName: string;
  /** selbes Auto bei gleicher Nässe? Sonst gilt für jede Runde ihre eigene Grenze */
  gleich: boolean;
  /** Pole-Abo? sonst steht hier der Kasten dazu */
  gesperrt: HTMLElement | null;
  /** Referenz ist eine GSRA-Referenz (ohne Fahrtrichtung) */
  anonym?: boolean;
  waehlen: (k: Kurve) => void;
  nachschlagen: HTMLElement;
};

/** Die ganze Karte „Haftung der Reifen“ für „Kurve für Kurve“ */
export function haftungKarte(o: HaftungsKarte): HTMLElement {
  const box = neu("section", "haft-karte"), kopf = neu("h3", "", "Haftung der Reifen");
  kopf.append(" ", neu("small", "", o.kurve ? kurveText(o.kurve) : "ganze Runde"));
  box.append(kopf);
  if (o.gesperrt) {
    box.append(o.gesperrt);
    return box;
  }
  const d = o.daten;
  if (!d) {
    box.append(neu("p", "t-text", o.anonym ? "GSRA-Referenzen enthalten keine Fahrtrichtung – das Haftungsdiagramm geht mit deinen eigenen Runden und mit denen deines Teams." : "Für das Haftungsdiagramm fehlt in einer der beiden Runden die Fahrtrichtung (ältere Runde). Bei neuen Runden ist sie immer dabei."));
    return box;
  }
  const innen = neu("div", "haft-innen"), rechts = neu("div", "haft-text");
  const bild = haftungsDiagramm(d, o.kurve), links = neu("figure", "haft-figur");
  const stelle = neu("figcaption", "haft-stelle", "Zeig auf das Bild: Kraft und Tempo an dieser Stelle");
  links.append(bild, stelle);
  stelleZeigen(bild, stelle, d, o.kurve, o.refName);
  innen.append(links, rechts);
  box.append(innen);

  const legende = neu("p", "haft-legende");
  legende.append(neu("span", "punkt blau"), `${o.refName} `, neu("span", "punkt gelb"), "Du");
  rechts.append(legende);
  const saetze: string[] = [];
  if (o.kurve) {
    const werte = kurvenHaftung(o.kurve, d.ref, d.du, d.gRef, d.gDu);
    if (!werte.length) saetze.push("In dieser Kurve wirken kaum Kräfte – sie geht fast geradeaus.");
    for (const w of werte) rechts.append(phasenZeile(PHASEN[w.phase], w.ref.anteil, w.du.anteil, `${o.refName} im Schnitt ${tempoText(w.ref.kmh)}, du ${tempoText(w.du.kmh)}`));
    for (const w of werte) { const s = phasenSatz(w, o.gleich); if (s) saetze.push(s.text); }
    if (werte.length && !saetze.length) saetze.push("Ihr fordert die Reifen hier fast gleich. Ein Zeitunterschied kommt dann eher vom Bremspunkt oder von der Linie.");
  } else {
    const b = haftungsBild(o.kurven, d.ref, d.du, d.gRef, d.gDu);
    if (!b) saetze.push("Auf dieser Runde sind keine Kurven erkannt.");
    else {
      for (const p of b.phasen) rechts.append(phasenZeile(PHASEN[p.phase], p.ref, p.du, `Mittel aus ${p.kurven} ${p.kurven === 1 ? "Kurve" : "Kurven"}`));
      rechts.append(...reserveListe(b, o.waehlen));
    }
  }
  if (saetze.length) {
    const ul = neu("ul", "haft-saetze");
    for (const s of saetze.slice(0, 3)) ul.append(neu("li", "", s));
    rechts.append(ul);
  }
  const fuss = neu("p", "t-begriff"), runden = d.gDu.runden, werte = grenzeText(d.gDu);
  fuss.append(`Der Kreis ist die Grenze: so viel hat ${o.gleich ? "dieses Auto" : "das jeweilige Auto bei seinen Bedingungen"} hier bei diesem Tempo schon gehalten${o.gleich && runden > 1 ? `, gemessen in ${runden} Runden` : ""}${werte ? ` (${o.gleich ? "" : "deins "}${werte})` : ""}. `, o.nachschlagen);
  box.append(fuss);
  return box;
}

function reserveListe(b: HaftungsBild, waehlen: (k: Kurve) => void): HTMLElement[] {
  if (!b.reserve.length) return [neu("p", "t-text", "In keiner Kurve bleibt bei dir deutlich mehr Haftung übrig als bei der Referenz.")];
  const reihe = neu("div", "staerken-reihe");
  for (const r of b.reserve.slice(0, 4)) {
    const k = neu("button", "staerke-chip reserve");
    k.type = "button";
    k.title = "Haftungsdiagramm dieser Kurve";
    k.append(neu("span", "", kurveText(r.kurve)), neu("small", "", PHASEN[r.phase]), neu("strong", "", `${Math.round(r.du * 100)} statt ${Math.round(r.ref * 100)} %`));
    k.addEventListener("click", () => waehlen(r.kurve));
    reihe.append(k);
  }
  return [neu("p", "haft-zwischen", "Hier lässt du am meisten Haftung liegen"), reihe];
}

/** Maus oder Finger auf dem Diagramm: die nächste Stelle der beiden Runden in Worten */
function stelleZeigen(bild: SVGSVGElement, text: HTMLElement, d: HaftungsDaten, kurve: Kurve | null, refName: string) {
  const von = kurve ? Math.round(kurve.start * HF) : 0, bis = kurve ? Math.min(HN, Math.round(kurve.ende * HF)) : HN;
  const ruhe = text.textContent, marke = form("circle", { r: 6, class: "haft-zeiger", visibility: "hidden" });
  bild.append(marke);
  bild.addEventListener("pointermove", (e) => {
    const r = bild.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * B, y = ((e.clientY - r.top) / r.height) * H;
    let beste: { i: number; du: boolean; p: [number, number] } | null = null, nah = 14 ** 2;
    for (const du of [true, false]) {
      const k = du ? d.du : d.ref, g = du ? d.gDu : d.gRef;
      for (let i = von; i <= bis; i += kurve ? 1 : 5) {
        const p = platz(imDiagramm(k, i, g));
        if (!p) continue;
        const a = (p[0] - x) ** 2 + (p[1] - y) ** 2;
        if (a < nah) { nah = a; beste = { i, du, p }; }
      }
    }
    marke.setAttribute("visibility", beste ? "visible" : "hidden");
    if (!beste) { text.textContent = ruhe; return; }
    marke.setAttribute("cx", String(beste.p[0]));
    marke.setAttribute("cy", String(beste.p[1]));
    const k = beste.du ? d.du : d.ref, g = beste.du ? d.gDu : d.gRef, i = beste.i, q = k.quer[i], l = k.laengs[i];
    const kraft = [Math.abs(q) >= 0.1 ? `${zahl(Math.abs(q), 1)} g ${q > 0 ? "rechts" : "links"}` : "", Math.abs(l) >= 0.1 ? `${zahl(Math.abs(l), 1)} g ${l > 0 ? "Gas" : "Bremse"}` : ""].filter(Boolean).join(" und ") || "kaum Kraft";
    text.textContent = `${beste.du ? "Du" : refName}: ${tempoText(k.v[i] * 3.6)}, ${kraft} – ${Math.round(Math.min(1, nutzung(k, i, g)) * 100)} % der Haftung`;
  });
  bild.addEventListener("pointerleave", () => {
    marke.setAttribute("visibility", "hidden");
    text.textContent = ruhe;
  });
}
