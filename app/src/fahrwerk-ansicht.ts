// Fahrwerk zeigen (fahrwerk.ts rechnet). Neu am 29.12. („sehr modern, für Anfänger direkt klar“): Oben steht in einem Satz, was
// herauskommt. Darunter das Auto von der Seite, langsam und schnell zum Umschalten, vier Kennwerte mit kleinem Bild und die vier
// Räder von oben mit ihren Dämpfern. Alle Zahlen gibt es im Aufklapper. Bilder als SVG, Texte per textContent.
import { zahl } from "./analyse.ts";
import { aufklapper, aussage, bild, form, legende, marke, neu, r1, tippKarte, tippReihe } from "./auswertung-bausteine.ts";
import { anstellung, ENG, fahrwerkTitel, KLASSEN, LANGSAM_MM, RAEDER, SCHIEF, tiefText, type Fahrwerk, type FahrwerkHinweis, type FahrwerkWerte, type Stand, type Worte } from "./fahrwerk.ts";
import type { Urteil } from "./haftung-lesen.ts";

type Seite = "ref" | "du";
/** Bauform für das Bild von der Seite */
export type FahrwerkForm = "formel" | "gt";

// ---------------------------------------------------------------- Auto von der Seite
/** Maße der Seitenbilder (werkzeuge/autoseiten.ts): Achsen bei jedem Auto an derselben Stelle, der Unterboden liegt auf boden */
const SEITE = { breite: 640, hoehe: 200, boden: 190 } as const, HINTEN = 160, VORN = 484, BODEN = 224;
/** So viele Bildpunkte ist der höchste Wert hoch: Die Fahrhöhe ist stark vergrößert, sonst sähe man keinen Unterschied */
const HOCH = 36;
type Staende = { langsam: Stand; schnell: Stand };
/** „Mit dem Tempo sinkt dein Auto vorn 6 mm und hinten 14 mm.“ */
function sinkText(s: Staende, hoehe: boolean): string {
  const t = hoehe ? 1 : -1, v = Math.round((s.langsam.vorn - s.schnell.vorn) * t), h = Math.round((s.langsam.hinten - s.schnell.hinten) * t);
  if (Math.abs(v) < 1 && Math.abs(h) < 1) return "Langsam und schnell liegt dein Auto gleich hoch.";
  if (v >= 0 && h >= 0) return `Mit dem Tempo wird dein Auto vorn ${v} mm und hinten ${h} mm nach unten gedrückt.`;
  const teil = (x: number, wo: string) => `${wo} ${Math.abs(x)} mm ${x >= 0 ? "tiefer" : "höher"}`;
  return `Schnell liegt dein Auto ${teil(v, "vorn")} und ${teil(h, "hinten")} als langsam.`;
}
function seitenBild(ref: Staende | null, du: Staende | null, bauform: FahrwerkForm, foto: string, w: Worte): HTMLElement {
  const e = neu("section", "fw-buehne"), kopf = neu("div", "fw-buehne-kopf"), wahl = neu("div", "segment klein fw-tempo"), beide = (du ?? ref)!;
  const alle = [ref, du].flatMap((x) => (x ? [x.langsam, x.schnell] : [])).flatMap((s) => [s.vorn, s.hinten]), px = HOCH / Math.max(40, ...alle);
  const s = bild(640, 250, "fw-seite", "Dein Auto von der Seite: So hoch liegt der Unterboden über der Strecke");
  if (bauform === "formel") s.setAttribute("viewBox", "0 48 640 202"); // flacher, braucht oben keinen Platz
  s.append(form("ellipse", { cx: 322, cy: BODEN + 3, rx: 296, ry: 9, class: "fw-schatten" }), form("path", { d: `M0 ${BODEN}H640`, class: "fw-strasse" }));
  /** eine Ebene des Seitenbilds: 0 = Karosserie, 1 = Räder */
  const ebene = (nr: 0 | 1, y: number) => {
    const e = form("svg", { x: 0, y, width: SEITE.breite, height: SEITE.hoehe, viewBox: `0 ${nr * SEITE.hoehe} ${SEITE.breite} ${SEITE.hoehe}` });
    e.append(form("image", { href: foto, width: SEITE.breite, height: SEITE.hoehe * 2 }));
    return e;
  };
  // Karosserie in eigenen Maßen: y = 0 ist der Unterboden. Die Radkästen liegen dunkel hinter den Rädern
  const kaesten = form("g", { class: "fw-wagen" }) as SVGGElement, wagen = form("g", { class: "fw-wagen" }) as SVGGElement;
  if (bauform === "gt") for (const x of [HINTEN, VORN]) kaesten.append(form("path", { d: `M${x - 50} 0V-38A50 50 0 0 1 ${x + 50} -38V0Z`, class: "fw-kasten" }));
  wagen.append(ebene(0, -SEITE.boden));
  s.append(kaesten, ebene(1, BODEN - SEITE.boden), wagen);
  const boeden = ([["ref", ref], ["du", du]] as const).flatMap(([wer, x]) => { if (!x) return []; const l = form("path", { d: `M40 0H604`, class: `fw-boden ${wer}` }) as SVGPathElement; s.append(l); return [{ x, l }]; });
  const werte = neu("div", "fw-hoehen"), felder = (["hinten", "vorn"] as const).map((achse) => {
    const f = neu("div"), z = neu("strong"), r = neu("small");
    f.append(neu("span", "", achse === "hinten" ? "Heck" : "Front"), z, r);
    werte.append(f);
    return { achse, z, r };
  });
  /** Unterboden durch die beiden Achshöhen: verschieben und ein wenig drehen */
  const lage = (st: Stand) => { const hv = BODEN - st.vorn * px, hh = BODEN - st.hinten * px, grad = (Math.atan2(hv - hh, VORN - HINTEN) * 180) / Math.PI; return `translate(${HINTEN}px, ${r1(hh)}px) rotate(${grad.toFixed(3)}deg) translate(${-HINTEN}px, 0px)`; };
  const setzen = (welcher: "langsam" | "schnell") => {
    kaesten.style.transform = wagen.style.transform = lage(beide[welcher]);
    for (const { x, l } of boeden) l.style.transform = lage(x[welcher]);
    for (const { achse, z, r } of felder) {
      z.replaceChildren(du ? String(Math.round(du[welcher][achse])) : "–", neu("em", "", " mm"));
      r.textContent = ref ? `Referenz ${Math.round(ref[welcher][achse])} mm` : "";
    }
    for (const k of wahl.children) k.setAttribute("aria-pressed", String((k as HTMLElement).dataset.stand === welcher));
  };
  for (const [stand, name] of [["langsam", "Langsam"], ["schnell", "Schnell"]] as const) {
    const k = neu("button", "", `${name} · ${w.tempo(beide[stand].kmh)}`);
    k.type = "button";
    k.dataset.stand = stand;
    k.addEventListener("click", () => setzen(stand));
    wahl.append(k);
  }
  kopf.append(neu("h4", "aw-titel", "So hoch liegt dein Auto"), wahl);
  const flaeche = neu("div", "fw-flaeche");
  flaeche.append(s, werte);
  e.append(kopf, flaeche, neu("p", "fw-satz", `${sinkText(beide, true)} Die Höhe ist im Bild stark vergrößert.`));
  setzen("schnell");
  return e;
}

// ---------------------------------------------------------------- vier Kennwerte
const ZEICHNUNG = {
  luft: "M4 32H52M12 20H44M28 23V29M25 26L28 29L31 26M12 20V12Q12 8 17 8H36Q41 8 44 13V20",
  anstellung: "M4 32H52M10 12L46 24M10 12V29M46 24V29M7 29H13M43 29H49",
  kippen: "M4 32H52M12 14L44 21L42 11L30 6L16 6ZM48 8Q53 13 50 20M50 20L46 17M50 20L54 16",
  neigung: "M4 32H52M14 22L42 15L40 5L18 10ZM16 31V23M41 31V17M12 31H20M37 31H45",
} as const;
type Kennwert = { zeichnung: keyof typeof ZEICHNUNG; name: string; wert: number | null; ref: number | null; text: string; urteil?: Urteil; vorzeichen?: boolean };
function kennwert(k: Kennwert): HTMLElement {
  const e = neu("div", "fw-kennwert"), z = bild(56, 36, "fw-zeichnung", ""), wert = neu("strong"), t = neu("div"), unten = neu("div", "fw-kennwert-fuss");
  z.setAttribute("aria-hidden", "true");
  z.append(form("path", { d: ZEICHNUNG[k.zeichnung] }));
  wert.append(k.wert == null ? "–" : `${k.vorzeichen && Math.round(k.wert) > 0 ? "+" : ""}${zahl(k.wert, 0).replace("-", "−")}`, neu("em", "", " mm"));
  t.append(neu("span", "fw-kennwert-name", k.name), wert);
  if (k.urteil) unten.append(marke(k.urteil.art, k.urteil.text));
  if (k.ref != null) unten.append(neu("small", "", `Referenz ${k.vorzeichen && Math.round(k.ref) > 0 ? "+" : ""}${zahl(k.ref, 0).replace("-", "−")} mm`));
  e.append(z, t, neu("p", "", k.text), unten);
  return e;
}
function kennwerte(r: FahrwerkWerte | null, d: FahrwerkWerte | null, w: Worte): HTMLElement {
  const e = neu("div", "fw-kennwerte"), hoehe = (x: FahrwerkWerte | null) => (x?.art === "hoehe" ? x : null), hr = hoehe(r), hd = hoehe(d);
  if (hd?.tief || hr?.tief) {
    const i = hd?.tief ? (hd.tief[0].mm <= hd.tief[1].mm ? 0 : 1) : 0, t = hd?.tief?.[i] ?? null;
    e.append(kennwert({ zeichnung: "luft", name: "Luft bis zur Strecke", wert: t ? Math.max(0, t.mm) : null, ref: hr?.tief ? Math.max(0, Math.min(hr.tief[0].mm, hr.tief[1].mm)) : null,
      text: t ? `Tiefster Punkt ${i ? "hinten" : "vorn"}: ${tiefText(t, w)}.` : "Zu deiner Runde fehlt die Fahrhöhe.",
      ...(t ? { urteil: t.mm < 0.5 ? { art: "mehr", text: "setzt auf" } : t.mm <= ENG ? { art: "mehr", text: "sehr knapp" } : { art: "gut", text: "setzt nicht auf" } } : {}) }));
  }
  if (hd || hr) e.append(kennwert({ zeichnung: "anstellung", name: "Anstellung bei Tempo", wert: hd && anstellung("hoehe", hd.schnell), ref: hr && anstellung("hoehe", hr.schnell), vorzeichen: true, text: "So viel höher liegt das Heck als die Front. Mehr davon gibt der Front Halt, weniger beruhigt das Heck." }));
  e.append(kennwert({ zeichnung: "kippen", name: "Kippen", wert: d?.nicken ?? null, ref: r?.nicken ?? null, text: "So weit taucht das Auto beim Bremsen vorn ein und beim Gasgeben hinten." }),
    kennwert({ zeichnung: "neigung", name: "Neigung in Kurven", wert: d?.neigung ?? null, ref: r?.neigung ?? null, text: "So weit legt es sich in der Kurve auf die äußeren Räder." }));
  return e;
}

// ---------------------------------------------------------------- Dämpfer
/** Balken je 10 mm/s (zwei Klassen zusammen) */
const BALKEN = KLASSEN / 2;
const balken = (tempo: Float32Array, rad: number) => Array.from({ length: BALKEN }, (_, i) => tempo[rad * KLASSEN + i * 2] + tempo[rad * KLASSEN + i * 2 + 1]);
/** weiche Kurve durch die Balkenspitzen */
function kurve(w: readonly number[], b: number, y: (x: number) => number): string {
  const p = w.map((x, i) => [(i + 0.5) * b, y(x)] as const);
  let d = `M${r1(p[0][0])} ${r1(p[0][1])}`;
  for (let i = 1; i < p.length; i++) { const [x0, y0] = p[i - 1], [x1, y1] = p[i], m = r1((x0 + x1) / 2); d += `C${m} ${r1(y0)} ${m} ${r1(y1)} ${r1(x1)} ${r1(y1)}`; }
  return d;
}
function daempferUrteil(aus: number): Urteil {
  const u = aus * 2 - 1;
  return Math.abs(u) < SCHIEF ? { art: "gut", text: "ausgewogen" } : { art: "mehr", text: u > 0 ? "Zugstufe straff" : "Druckstufe straff" };
}
/** Ein Rad: gelbe Fläche = du, blaue Linie = Referenz; links der Mitte federt es aus, rechts ein */
function radKarte(rad: number, ref: Float32Array | null, du: Float32Array | null, max: number, werte: FahrwerkWerte | null): HTMLElement {
  const e = neu("div", "fw-radkarte"), B = 240, H = 74, b = B / BALKEN, y = (x: number) => H - (x / max) * (H - 6), langsam = (LANGSAM_MM / 200) * (B / 2), d = werte?.daempfer?.[rad], kopf = neu("div", "fw-radkarte-kopf");
  const s = bild(B, H, "fw-verlauf", `Dämpfer ${RAEDER[rad]}: links Ausfedern, rechts Einfedern`);
  s.append(form("rect", { x: B / 2 - langsam, y: 0, width: langsam * 2, height: H, class: "fw-langsam" }));
  if (du) { const k = kurve(balken(du, rad), b, y); s.append(form("path", { d: `${k}V${H}H${r1(b / 2)}Z`, class: "fw-berg" }), form("path", { d: k, class: "fw-kontur du" })); }
  if (ref) s.append(form("path", { d: kurve(balken(ref, rad), b, y), class: "fw-kontur ref" }));
  s.append(form("path", { d: `M${B / 2} 0V${H}M0 ${H - 0.5}H${B}`, class: "fw-achse" }));
  kopf.append(neu("b", "", RAEDER[rad].replace(/^./, (c) => c.toUpperCase())));
  e.append(kopf, s);
  if (d) {
    const aus = Math.round(d.aus * 100), waage = neu("div", "fw-waage"), links = neu("i"), zeile = neu("div", "fw-waage-zahlen");
    kopf.append(marke(daempferUrteil(d.aus).art, daempferUrteil(d.aus).text));
    links.style.width = `${aus}%`;
    waage.append(links);
    zeile.append(neu("span", "", `aus ${aus} %`), neu("span", "", `ein ${100 - aus} %`));
    e.append(waage, zeile);
    e.title = `Deine Runde: ${aus} % der Zeit federt das Rad aus, ${100 - aus} % federt es ein. ${Math.round(d.langsam * 100)} % der Zeit bewegt es sich langsam.`;
  }
  return e;
}
/** das Auto von oben in der Mitte der vier Räder */
function vonOben(quelle: string): HTMLImageElement {
  const e = neu("img", "fw-oben");
  e.src = quelle;
  e.alt = "";
  e.width = 168;
  e.height = 400;
  e.decoding = "async";
  return e;
}

type Zeile = (titel: string, einheit: string, hilfe: string, ref: string, du: string, diff: string, art: string) => HTMLElement;
export type FahrwerkKachel = {
  ref: Fahrwerk | null; du: Fahrwerk | null; refWerte: FahrwerkWerte | null; duWerte: FahrwerkWerte | null;
  /** in iRacing gefahren – dort gibt es Telemetrie-Dateien mit mehr Werten */
  datei: boolean;
  /** selbes Auto bei gleicher Nässe? */
  gleich: boolean;
  hinweise: FahrwerkHinweis[]; worte: Worte; bauform: FahrwerkForm;
  /** Seitenbild des Autos (autoSeite in auto-datei.ts) */
  foto: string;
  /** dasselbe Auto von oben */
  oben: string; refName: string;
  /** Kopf und Zeile der Tabelle – dieselben wie bei „Auto-Verhalten“ */
  kopf: () => HTMLElement; zeile: Zeile;
  verweise: HTMLElement[];
};

/** Alle Zahlen als Tabelle */
function tabelleBauen(o: FahrwerkKachel): HTMLElement {
  const { refWerte: r, duWerte: d, worte: w } = o, hr = r?.art === "hoehe" ? r : null, hd = d?.art === "hoehe" ? d : null, tabelle = neu("div", "s-tabelle");
  tabelle.append(o.kopf());
  const zeile = (titel: string, hilfe: string, a: number | null | undefined, b: number | null | undefined, eng = false) => {
    const diff = a != null && b != null ? Math.round(b) - Math.round(a) : null;
    tabelle.append(o.zeile(titel, "mm", hilfe, a == null ? "–" : zahl(a, 0), b == null ? "–" : zahl(b, 0), diff == null ? "–" : diff === 0 ? "±0" : `${diff > 0 ? "+" : "−"}${Math.abs(diff)}`,
      eng ? "achtung" : diff != null && Math.abs(diff) >= 3 ? "anders" : ""));
  };
  for (const [achse, wo] of [["vorn", "Front"], ["hinten", "Heck"]] as const) for (const st of ["langsam", "schnell"] as const) {
    const a = hr || hd ? hr?.[st] : r?.[st], b = hr || hd ? hd?.[st] : d?.[st];
    zeile(hr || hd ? `${wo} ${st}` : `${wo} eingefedert, ${st}`, `um ${w.tempo((b ?? a)!.kmh)}`, a?.[achse], b?.[achse]);
  }
  if (hr || hd) zeile("Anstellung bei Tempo", "Heck höher als die Front", hr && anstellung("hoehe", hr.schnell), hd && anstellung("hoehe", hd.schnell));
  if (hr?.tief || hd?.tief) for (const i of [0, 1] as const) {
    const t = (hd?.tief ?? hr!.tief!)[i], rand = hd?.rand[i];
    zeile(`Tiefster Punkt ${i ? "hinten" : "vorn"}`, `${tiefText(t, w)}${rand ? ` · auf dem Randstein ${Math.round(rand.mm)} mm (${w.ort(rand.bei)})` : ""}`, hr?.tief?.[i].mm, hd?.tief?.[i].mm, (hd?.tief?.[i].mm ?? 99) <= ENG);
  }
  zeile("Kippen", "zwischen Bremsen und Gasgeben, hinten zu vorn", r?.nicken, d?.nicken);
  zeile("Neigung", "in Kurven, links zu rechts", r?.neigung, d?.neigung);
  return tabelle;
}

/** Inhalt der Kachel „Fahrwerk“ */
export function fahrwerkFuellen(k: HTMLElement, o: FahrwerkKachel): void {
  const { refWerte: r, duWerte: d, worte: w } = o, hoehe = (x: FahrwerkWerte | null) => (x?.art === "hoehe" ? x : null), hr = hoehe(r), hd = hoehe(d), t = d && fahrwerkTitel(d, o.hinweise, w);
  const oben = neu("div", "fw-kopf");
  if (t) oben.append(aussage(t.art, t.titel, t.text));
  oben.append(legende(o.refName));
  k.append(oben);
  const mitte = neu("div", "fw-mitte");
  if (hr || hd) mitte.append(seitenBild(hr, hd, o.bauform, o.foto, w));
  mitte.append(kennwerte(r, d, w));
  if (!hr && !hd) mitte.classList.add("ohne-bild");
  k.append(mitte);
  if (!hr && !hd) k.append(neu("p", "t-text", `${d ? `${sinkText(d, false)} ` : ""}Wie hoch es über der Strecke liegt, nennt dieses Auto während der Fahrt nicht.${o.datei ? " Oft steht es in der Telemetrie-Datei von iRacing (im Auto Alt + L)." : ""}`));
  const tr = o.ref?.tempo ?? null, td = o.du?.tempo ?? null;
  if (tr || td) {
    const max = Math.max(0.01, ...[tr, td].flatMap((x) => (x ? RAEDER.flatMap((_, i) => balken(x, i)) : []))), teil = neu("section", "fw-daempfer"), vier = neu("div", "fw-raeder"), mittig = neu("div", "fw-oben-feld");
    mittig.append(neu("small", "", "vorn"), vonOben(o.oben), neu("small", "", "hinten"));
    vier.append(radKarte(0, tr, td, max, d), mittig, ...[1, 2, 3].map((i) => radKarte(i, tr, td, max, d)));
    teil.append(neu("h4", "aw-titel", "So arbeiten die Dämpfer"), neu("p", "fw-satz", "Jedes Rad federt ein und wieder aus. Links der Mitte federt es aus, rechts ein. Beide Seiten sollten etwa gleich groß sein. Braucht eine Richtung viel länger, ist der Dämpfer dort zu straff."), vier);
    k.append(teil);
  }
  if (o.hinweise.length) k.append(tippReihe("Das kannst du am Setup probieren", o.hinweise.map((h, i) => tippKarte(i + 1, h))));
  const hinweise: string[] = [];
  const eine = (x: FahrwerkWerte | null, wer: Seite) => (!x ? `${wer === "ref" ? "Zur Referenz" : "Zu deiner Runde"} fehlen die Fahrwerksdaten.` : (hr || hd) && x.art === "weg" ? `${wer === "ref" ? "Zur Referenz" : "Zu deiner Runde"} fehlt die Fahrhöhe.` : "");
  hinweise.push(eine(r, "ref"), eine(d, "du"));
  if (r && d && !o.gleich) hinweise.push("Anderes Auto oder andere Nässe: Die Werte lassen sich nur grob vergleichen.");
  if (hr || hd) hinweise.push("Gemessen wird an festen Punkten des Autos, der Splitter kann noch tiefer liegen.");
  hinweise.push("Auch ein voller Tank drückt das Auto herunter. Ändere immer nur eine Sache und fahr dann wieder.");
  const fuss = neu("p", "t-begriff");
  fuss.append(`${hinweise.filter(Boolean).join(" ")} `);
  o.verweise.forEach((v, i) => fuss.append(...(i ? [" · "] : []), v));
  k.append(aufklapper("Alle Zahlen", tabelleBauen(o), ...(tr || td ? [neu("p", "t-begriff", `Heller Streifen bei den Dämpfern: langsame Bewegung bis ${LANGSAM_MM} mm/s. Sie kommt vom Bremsen, Lenken und Gasgeben, weiter außen sind es Bodenwellen und Randsteine.`)] : [])), fuss);
}
