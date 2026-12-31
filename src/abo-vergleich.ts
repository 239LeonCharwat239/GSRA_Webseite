// „Alles im Vergleich“ auf der Abo-Seite: jede Funktion mit dem, was Paddock, Pole und Alliance bieten, nach Themen geordnet.
// Hier steht nur, was es wirklich gibt. Die drei Karten darüber (abo.js, PLAN_CARDS) nennen nur das Wichtigste.
import { el, symbol } from "./gruppen-fenster";

/** true = enthalten, false = nicht enthalten, Text = so viel davon */
type Wert = boolean | string;
type Zeile = readonly [name: string, paddock: Wert, pole: Wert, alliance: Wert];
type Thema = { titel: string; icon: string; zeilen: readonly Zeile[] };

export const STUFEN = ["Paddock", "Pole", "Alliance"] as const;
export const VERGLEICH: readonly Thema[] = [
  { titel: "Fahren", icon: "fa-gauge-high", zeilen: [
    ["Live-Telemetrie, Spotter und Ansagen in acht Simulationen", true, true, true],
    ["Runden aufzeichnen und auf der 3D-Strecke vergleichen", true, true, true],
    ["Der Renningenieur sagt Anrufe an", true, true, true],
    ["Anzeigen über dem Spiel und in der VR-Brille", "drei, mit GSRA-Logo", "alle 15, frei anzuordnen", "alle 15, frei anzuordnen"],
    ["Runden als Video", "eine Kurve", "ganze Runde in Full HD", "ganze Runde in Full HD"],
  ] },
  { titel: "Schneller werden", icon: "fa-stopwatch", zeilen: [
    ["Fortschritt und Erfolge", true, true, true],
    ["KI-Renningenieur", "zum Kennenlernen", "ohne Abstriche", "ohne Abstriche"],
    ["Tipps je Kurve und Live-Coaching beim Fahren", false, true, true],
    ["Unter- und Übersteuern, Haftung, Fahrwerk und Reifen", false, true, true],
    ["Übungsplan und Streckenziele", false, true, true],
    ["GSRA-Referenzrunden", "Zeitvergleich", "voller Vergleich", "voller Vergleich"],
  ] },
  { titel: "Setup und Rennen", icon: "fa-sliders", zeilen: [
    ["Setups herunterladen und teilen", true, true, true],
    ["Pro Setups", false, true, true],
    ["Setup-Vorschläge und Setup-Tagebuch", false, true, true],
    ["Stint-Planer", false, true, "gemeinsam im Team"],
    ["Coachings buchen", "10 % Servicegebühr", "ohne Gebühr", "ohne Gebühr"],
  ] },
  { titel: "Community", icon: "fa-comments", zeilen: [
    ["Messenger mit Gruppen, Kanälen und Foren", true, true, true],
    ["Anrufe und Sprachräume", true, "in höherer Bildqualität", "in höherer Bildqualität"],
    ["Dateien im Messenger", "bis 10 MB, 30 Tage", "bis 50 MB, 1 Jahr", "bis 50 MB, 1 Jahr"],
    ["Lackierungen mit einem Klick ins Spiel legen", true, true, true],
    ["Marktplatz, Rennkalender, Videos und Nachschlagewerk", true, true, true],
    ["Dein Name im Visibility-Header", false, true, "alle im Team"],
  ] },
  { titel: "Team", icon: "fa-people-group", zeilen: [
    ["Personen", "eine", "eine", "bis zu 7"],
    ["Runden der Teamkollegen vergleichen", false, false, true],
    ["Gemeinsame Stintpläne", false, false, true],
  ] },
];

function zelle(wert: Wert, stufe: string): HTMLTableCellElement {
  const td = el("td", typeof wert === "string" ? "text" : wert ? "ja" : "nein");
  td.dataset.stufe = stufe;
  if (typeof wert === "string") td.textContent = wert;
  else {
    const i = symbol(wert ? "fa-check" : "fa-minus");
    i.setAttribute("aria-hidden", "true");
    td.append(i, el("span", "sr-only", wert ? "enthalten" : "nicht enthalten"));
  }
  return td;
}

export function vergleichZeichnen(ziel: HTMLElement): void {
  const kopf = el("h2", "abo-vergleich-titel", "Alles im Vergleich"), themen = VERGLEICH.map((t, nr) => {
    const d = el("details", "abo-thema"), s = el("summary"), tabelle = el("table"), oben = tabelle.createTHead().insertRow(), rumpf = tabelle.createTBody();
    d.open = nr === 0;
    s.append(symbol(t.icon), el("span", "", t.titel), symbol("fa-chevron-down"));
    oben.append(Object.assign(el("th", "", "Funktion"), { scope: "col" }), ...STUFEN.map((n) => Object.assign(el("th", n.toLowerCase(), n), { scope: "col" })));
    for (const [name, ...werte] of t.zeilen) {
      const z = rumpf.insertRow(), th = el("th", "", name);
      th.scope = "row";
      z.append(th, ...werte.map((w, i) => zelle(w, STUFEN[i])));
    }
    d.append(s, tabelle);
    return d;
  });
  ziel.replaceChildren(kopf, ...themen);
}

const ziel = typeof document === "undefined" ? null : document.querySelector<HTMLElement>("[data-plan-vergleich]");
if (ziel) vergleichZeichnen(ziel);
