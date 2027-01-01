// Sprache der App (Wunsch 01.01.: „jederzeit umstellen, alles extrem gut übersetzt, Grundwert der Einheiten metrisch“).
// Die Übersetzungen und der Übersetzer gehören der Webseite (../../src/sprache.ts); die App bringt sie im Paket mit, es geht also
// auch offline. Muss als Erstes geladen werden: Datum und Zahlen stellen sich um, bevor irgendetwas geschrieben wird.
import "../../sprache-start.js";
import { sprache, spracheMerken, SPRACHEN, t, uebersetzen, type Sprache, type Woerter } from "../../src/sprache.ts";
import { einheitenSetzen, einheitenWahl, WAHL_NAME, type EinheitenWahl } from "./einheiten.ts";

export { sprache };
/** Sprache der festen Ansagen, solange nichts anderes gewählt oder gefragt wurde */
export const grundSprache = (): string => sprache();

const WOERTER = [
  new URL("../../src/sprache/en/rahmen.json", import.meta.url), new URL("../../src/sprache/en/messenger.json", import.meta.url),
  new URL("../../src/sprache/en/konto.json", import.meta.url), new URL("../../src/sprache/en/seiten.json", import.meta.url),
  new URL("../../src/sprache/en/server.json", import.meta.url), new URL("../../src/sprache/en/zusatz.json", import.meta.url),
  new URL("../../src/sprache/en/app.json", import.meta.url), // zuletzt: Worte der App gehen vor („Box“, „Platz“)
];

/** Gezeichnete Schrift (Diagramme, Karte, Bilder zum Teilen, Video): an einer Stelle übersetzen statt an achtzig */
function zeichnenUebersetzen(): void {
  for (const P of [CanvasRenderingContext2D, typeof OffscreenCanvasRenderingContext2D === "undefined" ? null : OffscreenCanvasRenderingContext2D]) {
    if (!P) continue;
    const p = P.prototype as CanvasRenderingContext2D, fuellen = p.fillText, rand = p.strokeText, messen = p.measureText;
    p.fillText = function (s, x, y, b) { return b === undefined ? fuellen.call(this, t(String(s)), x, y) : fuellen.call(this, t(String(s)), x, y, b); };
    p.strokeText = function (s, x, y, b) { return b === undefined ? rand.call(this, t(String(s)), x, y) : rand.call(this, t(String(s)), x, y, b); };
    p.measureText = function (s) { return messen.call(this, t(String(s))); };
  }
}

/** Die Seite ist übersetzt (auf Deutsch sofort) */
export const spracheBereit: Promise<void> = (() => {
  if (sprache() === "de" || typeof document === "undefined") return Promise.resolve();
  zeichnenUebersetzen();
  return uebersetzen(() => Promise.all(WOERTER.map(async (u) => { const a = await fetch(u); if (!a.ok) throw new Error(String(a.status)); return a.json() as Promise<Woerter>; })));
})();

// ---------------------------------------------------------------- Auswählen
const neu = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text = "") => Object.assign(document.createElement(tag), { className: klasse, textContent: text });
const EINHEITEN: EinheitenWahl[] = ["metrisch", "uk", "usa"];

export function spracheEinrichten(o: { faehrt: () => boolean; melden: (text: string) => void; weitergeben: (s: Sprache) => Promise<unknown> }): void {
  void o.weitergeben(sprache());
  const waehlen = () => {
    let wahl: Sprache = sprache(), einheit = einheitenWahl();
    const dlg = neu("dialog", "dialog sp-wahl"), form = neu("form"), titel = neu("h2", "", "Sprache und Einheiten");
    form.method = "dialog";
    titel.id = "spTitel";
    dlg.setAttribute("aria-labelledby", titel.id);
    const gruppe = (name: string, hinweis: string) => { const g = neu("fieldset", "anz-gruppe"); g.append(neu("legend", "", name)); if (hinweis) g.append(neu("p", "hinweis", hinweis)); return g; };
    const punkt = (g: HTMLElement, feld: string, wert: string, text: string, an: boolean, nimm: () => void) => {
      const l = neu("label", "sp-punkt"), i = neu("input");
      i.type = "radio"; i.name = feld; i.value = wert; i.checked = an; i.autofocus = an && feld === "spSprache";
      i.addEventListener("change", nimm);
      l.append(i, neu("span", "", text));
      g.append(l);
      return l;
    };
    const eins = gruppe("Sprache", ""), zwei = gruppe("Einheiten", "Welche Einheiten möchtest du sehen? Das kannst du jederzeit ändern.");
    for (const s of Object.keys(SPRACHEN) as Sprache[]) punkt(eins, "spSprache", s, SPRACHEN[s], s === wahl, () => { wahl = s; }).setAttribute("translate", "no");
    for (const e of EINHEITEN.includes(einheit) ? EINHEITEN : [...EINHEITEN, einheit]) punkt(zwei, "spEinheit", e, WAHL_NAME[e], e === einheit, () => { einheit = e; });
    const unten = neu("div", "dialog-knoepfe"), ab = neu("button", "knopf leise", "Abbrechen"), los = neu("button", "knopf", "Übernehmen");
    ab.type = "button";
    ab.addEventListener("click", () => dlg.close());
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      dlg.close();
      if (einheit !== einheitenWahl()) einheitenSetzen(einheit);
      if (wahl === sprache()) return;
      spracheMerken(wahl);
      // Neu laden würde die laufende Fahrt unterbrechen: dann wechselt die Sprache beim nächsten Start
      if (o.faehrt()) { o.melden("Die Sprache wechselt beim nächsten Start der App – so wird deine Fahrt nicht unterbrochen."); return; }
      void o.weitergeben(wahl).finally(() => location.reload());
    });
    unten.append(ab, los);
    form.append(titel, eins, zwei, unten);
    dlg.append(form);
    dlg.addEventListener("close", () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  };
  for (const id of ["kopfSprache", "anzSprache"]) document.getElementById(id)?.addEventListener("click", waehlen);
  const k = document.getElementById("kopfSprache");
  if (k) k.textContent = sprache().toUpperCase();
}
