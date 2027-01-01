// Dialog „Farben sehen“ (Wunsch 23.12.): führt Schritt für Schritt zur passenden Einstellung – entweder man weiß, was zutrifft,
// oder man macht den kurzen Test mit vier Bildern. Jede Wahl gilt sofort und ist in der Vorschau zu sehen. Erreichbar über das
// Auge oben rechts, unter „Anzeige“ und beim ersten Start über eine kleine Karte auf der Live-Seite.
import { t as inSprache } from "../../src/sprache.ts";
import { AUSWAHL, auswerten, messfarben, sehen, sehenGewaehlt, sehenSetzen, TAFELN, type Sehen, type Tafel } from "./farbsehen.ts";

const REIHE: readonly Sehen[] = ["normal", "deutan", "protan", "tritan", "mono"];
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T | null;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text?: string) => {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
};

/** 5 × 7 Punkte je Ziffer: eine 1 = Teil der Zahl */
const ZIFFERN: Record<string, readonly string[]> = {
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
};
/** Testbild aus Punkten: gleiche Verteilung für Zahl und Grund, nur die Farbe verrät die Zahl */
function tafelMalen(c: CanvasRenderingContext2D, t: Tafel, groesse: number): void {
  const text = String(t.zahl), breit = text.length * 5 + (text.length - 1), zelle = (groesse * 0.68) / Math.max(7, breit);
  const x0 = (groesse - breit * zelle) / 2, y0 = (groesse - 7 * zelle) / 2, radius = groesse / 2 - 2;
  // fester Zufall je Bild, damit es immer gleich aussieht
  let z = [...t.id].reduce((s, b) => (s * 31 + b.charCodeAt(0)) >>> 0, 7);
  const zufall = () => { z = (Math.imul(z, 1664525) + 1013904223) >>> 0; return z / 4294967296; };
  const feld = (x: number, y: number) => {
    const sp = Math.floor((x - x0) / zelle), ze = Math.floor((y - y0) / zelle);
    if (sp < 0 || ze < 0 || ze > 6 || sp >= breit || sp % 6 === 5) return false;
    return ZIFFERN[text[Math.floor(sp / 6)]!]?.[ze]?.[sp % 6] === "1";
  };
  const rand = zelle * 0.2; // Striche etwas kräftiger als eine Zelle, damit die Zahl auf den ersten Blick steht
  const inZahl = (x: number, y: number) => [[0, 0], [rand, 0], [-rand, 0], [0, rand], [0, -rand]].some(([a, b]) => feld(x + a!, y + b!));
  c.clearRect(0, 0, groesse, groesse);
  c.fillStyle = "#f3f0e8";
  c.beginPath();
  c.arc(groesse / 2, groesse / 2, radius, 0, Math.PI * 2);
  c.fill();
  const punkte: Array<[number, number, number]> = [];
  for (let k = 0; k < 16000 && punkte.length < 1700; k++) {
    // erst größere, dann immer kleinere Punkte in die Lücken
    const r = groesse * (k < 1500 ? 0.013 + zufall() * 0.008 : 0.007 + zufall() * 0.007), x = zufall() * groesse, y = zufall() * groesse;
    if (Math.hypot(x - groesse / 2, y - groesse / 2) > radius - r - 2) continue;
    if (punkte.some((p) => Math.hypot(p[0] - x, p[1] - y) < p[2] + r + 0.8)) continue;
    punkte.push([x, y, r]);
    const farben = inZahl(x, y) ? t.figur : t.grund;
    c.fillStyle = farben[Math.floor(zufall() * farben.length)]!;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
}

/** Kleine Vorschau: genau die Dinge, die sich ändern */
function vorschau(): HTMLElement {
  const f = messfarben(), box = el("div", "se-vorschau");
  const zahl = (text: string, unter: string, farbe: string) => { const s = el("span", "se-zahl"), b = el("strong", "", text); b.style.color = farbe; s.append(b, el("small", "", unter)); return s; };
  const balken = (name: string, farbe: string, anteil: number) => { const s = el("span", "se-balken"), i = el("i"); i.style.background = farbe; i.style.width = `${anteil}%`; const g = el("span"); g.append(i); s.append(el("small", "", name), g); return s; };
  const paare = el("span", "se-linien");
  paare.innerHTML = '<svg viewBox="0 0 120 40" aria-hidden="true"><path d="M2 30C20 30 24 8 42 8s22 24 40 24 20-18 36-18"/><path d="M2 34C24 34 28 14 46 14s20 22 38 22 18-16 34-16"/></svg>';
  paare.querySelectorAll("path").forEach((p, i) => { p.style.stroke = i ? f.ref : f.du; });
  paare.append(el("small", "", "Du und die Referenz"));
  box.append(zahl("−0,214 s", "schneller", f.gewinn), zahl("+0,275 s", "langsamer", f.verlust), balken("Gas", f.gas, 80), balken("Bremse", f.bremse, 55), paare);
  return box;
}

/** @returns öffnet den Dialog */
export function farbsehenEinrichten(o: { hinweis: (text: string, art?: "ok" | "fehler") => void }): () => void {
  const dlg = $<HTMLDialogElement>("sehenDialog"), inhalt = $("sehenInhalt"), karte = $("sehenKarte");
  if (!dlg || !inhalt) return () => undefined;
  const karteZeigen = () => { if (karte) karte.hidden = sehenGewaehlt(); };

  const fertigKnopf = $("sehenFertig");
  const auswahl = (ergebnis?: string) => {
    if (fertigKnopf) fertigKnopf.textContent = "Fertig";
    const liste = el("div", "se-liste");
    liste.setAttribute("role", "radiogroup");
    liste.setAttribute("aria-label", "Wie siehst du Farben?");
    const vor = el("div");
    vor.append(vorschau());
    const zeigen = () => {
      for (const b of liste.querySelectorAll<HTMLButtonElement>("[data-art]")) b.setAttribute("aria-checked", String(b.dataset.art === sehen()));
      vor.replaceChildren(vorschau());
    };
    for (const art of REIHE) {
      const a = AUSWAHL[art], b = el("button", "se-wahl"), t = el("span");
      b.type = "button";
      b.dataset.art = art;
      b.setAttribute("role", "radio");
      t.append(el("strong", "", a.titel), el("span", "", a.text));
      if (a.fach) t.append(el("small", "", a.fach));
      b.append(el("i", "se-punkt"), t);
      b.addEventListener("click", () => { sehenSetzen(art); zeigen(); karteZeigen(); });
      liste.append(b);
    }
    const test = el("button", "se-wahl se-test"), t = el("span");
    test.type = "button";
    t.append(el("strong", "", ergebnis ? "Test noch einmal machen" : "Ich bin mir nicht sicher"), el("span", "", "Kurzer Test mit vier Bildern, dauert eine halbe Minute."));
    test.append(el("i", "se-frage", "?"), t);
    test.addEventListener("click", () => testen());
    const kopf = el("p", ergebnis ? "se-ergebnis" : "", ergebnis ?? "Wähle, was auf dich zutrifft. Die App stellt Zahlen, Diagramme, Karten und 3D sofort passend um – mehr musst du nicht einstellen.");
    inhalt.replaceChildren(kopf, liste, test, el("h3", "", "So sieht es jetzt in der App aus"), vor);
    zeigen();
    (liste.querySelector<HTMLButtonElement>('[aria-checked="true"]'))?.focus();
  };

  const testen = () => {
    const antworten: Record<string, number | null> = {};
    if (fertigKnopf) fertigKnopf.textContent = "Abbrechen";
    const schritt = (i: number) => {
      const tafel = TAFELN[i];
      if (!tafel) {
        const e = auswerten(antworten);
        if (e.sehen) sehenSetzen(e.sehen);
        karteZeigen();
        auswahl(e.text);
        return;
      }
      const c = el("canvas", "se-tafel"), groesse = 280, dpr = Math.min(2, window.devicePixelRatio || 1);
      c.width = c.height = groesse * dpr;
      c.setAttribute("role", "img");
      c.setAttribute("aria-label", "Testbild aus farbigen Punkten");
      const g = c.getContext("2d");
      if (g) { g.scale(dpr, dpr); tafelMalen(g, tafel, groesse); }
      const knoepfe = el("div", "se-antworten");
      // die richtige Zahl und drei andere, immer aufsteigend – verrät nichts
      const zahlen = [...new Set([tafel.zahl, ...[12, 6, 9, 5, 2, 15].filter((n) => n !== tafel.zahl)])].slice(0, 4).sort((a, b) => a - b);
      const antwort = (wert: number | null) => { antworten[tafel.id] = wert; schritt(i + 1); };
      for (const n of zahlen) { const b = el("button", "knopf leise", String(n)); b.type = "button"; b.addEventListener("click", () => antwort(n)); knoepfe.append(b); }
      const keine = el("button", "knopf leise", "Keine Zahl");
      keine.type = "button";
      keine.addEventListener("click", () => antwort(null));
      knoepfe.append(keine);
      inhalt.replaceChildren(el("p", "", `Bild ${i + 1} von ${TAFELN.length}: Welche Zahl siehst du? Nicht lange suchen – der erste Eindruck zählt.`), c, knoepfe,
        el("p", "hinweis", "Der Test hilft nur beim Einstellen der App. Er ersetzt keine Untersuchung und hängt auch vom Bildschirm ab."));
      knoepfe.querySelector("button")?.focus();
    };
    schritt(0);
  };

  // „Fertig“ ohne eigene Wahl = die gezeigte Einstellung passt, die Karte auf der Live-Seite kommt nicht wieder
  fertigKnopf?.addEventListener("click", () => { if (fertigKnopf.textContent === inSprache("Fertig") && !sehenGewaehlt()) { sehenSetzen(sehen()); karteZeigen(); } });
  const oeffnen = () => { auswahl(); if (!dlg.open) dlg.showModal(); };
  for (const id of ["sehenKnopf", "anzSehen", "sehenKarteAuswahl"]) $(id)?.addEventListener("click", () => { $<HTMLDialogElement>("anzeigeDialog")?.close(); oeffnen(); });
  $("sehenKarteNein")?.addEventListener("click", () => { sehenSetzen("normal"); karteZeigen(); o.hinweis("Alles klar. Ändern kannst du das jederzeit über das Auge oben rechts."); });
  karteZeigen();
  return oeffnen;
}
