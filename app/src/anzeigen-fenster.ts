// Das durchsichtige Fenster über iRacing (anzeigen.rs öffnet es, anzeigen.html lädt diese Datei). Es zeichnet nur, was das
// Hauptfenster schickt: kein Netz, kein Konto, keine Dateien – seine Berechtigung (capabilities/anzeigen.json) reicht nur für Ereignisse.
// Beim Verschieben (Wunsch 29.12.) nimmt es kurz Klicks an und meldet jede Bewegung ans Hauptfenster, das prüft und speichert.
import "./sprache-app.ts"; // zuerst: Sprache der App
import type { Probe } from "./typen.ts";
import type { AnzeigeStand, Aufbau } from "./anzeigen.ts";
import { vorlagePruefen } from "./anzeigen-vorlage.ts";
import { AnzeigenBild, anzeigenFarben } from "./anzeigen-bild.ts";
import { ziehenEinrichten, ZiehLeiste, type Aenderung } from "./anzeigen-ziehen.ts";
import { farbenPruefen, farbenSetzen } from "./farbwelt.ts";
import { sehenPruefen, sehenSetzen } from "./farbsehen.ts";

/** Kommt so lange nichts mehr an (Sitzung verlassen, App hängt), verschwinden die Anzeigen: alte Werte wären falsche Werte */
const ALT_MS = 3000;

const schirm = document.getElementById("schirm")!;
const bild = new AnzeigenBild(schirm);
let zuletzt = -Infinity, bereit = false, bearbeiten = false, sparsam = false;
const masse = () => { const m = { b: window.innerWidth, h: window.innerHeight }; bild.groesse(m.b, m.h); return m; };
window.addEventListener("resize", masse);
masse();
anzeigenFarben(schirm);

const { listen, emitTo } = await import("@tauri-apps/api/event");
const melden = (a: Aenderung | { fertig: true }) => void emitTo("main", "gsra://anzeigen-aendern", a).catch(() => undefined);
const leiste = new ZiehLeiste(schirm, bild, melden, () => melden({ fertig: true }));
ziehenEinrichten(schirm, bild, {
  darf: () => bearbeiten, masse, aendern: melden,
  waehlen: (art) => { for (const e of schirm.querySelectorAll<HTMLElement>("[data-anzeige]")) e.classList.toggle("gewaehlt", e.dataset.anzeige === art); leiste.waehlen(art); },
});
await listen<Aufbau & { farben?: unknown; sehen?: unknown; bearbeiten?: unknown; vr?: unknown }>("gsra://anzeigen-aufbau", ({ payload: a }) => {
  if (!a || !Array.isArray(a.teile)) return;
  farbenSetzen(farbenPruefen(a.farben));
  sehenSetzen(sehenPruefen(a.sehen));
  anzeigenFarben(schirm);
  masse();
  bild.anordnen(a.teile, a.deckkraft, a.stil, a.logo !== false);
  bild.bremseSetzen(a.bremse);
  bild.karteSetzen(a.karte);
  bearbeiten = a.bearbeiten === true;
  sparsam = a.sparsam === true;
  document.documentElement.classList.toggle("bearbeiten", bearbeiten);
  schirm.classList.toggle("az-bearbeiten", bearbeiten);
  leiste.zeigen(bearbeiten, a.vr === true);
  bereit = true;
});
await listen("gsra://anzeigen-vorlage", (e) => bild.vorlageSetzen(vorlagePruefen(e.payload)));
await listen<AnzeigeStand>("gsra://anzeigen-werte", (e) => { zuletzt = performance.now(); bild.standSetzen(e.payload); });
await listen<Probe[]>("gsra://proben", (e) => { if (Array.isArray(e.payload)) bild.probenDa(e.payload, performance.now()); });
await listen<{ name: string; text: string }>("gsra://anzeigen-funk", (e) => bild.funkSetzen(String(e.payload?.name ?? ""), String(e.payload?.text ?? ""), performance.now()));
// Anruf (30.12.): Karte oben in der Mitte, auch in der Brille – geantwortet wird per Zuruf, das Fenster nimmt keine Klicks an
await listen<{ titel: string; lage: string; hilfe: string } | null>("gsra://anzeigen-anruf", ({ payload: a }) => {
  schirm.querySelector(".az-anruf")?.remove();
  if (!a) return;
  const karte = Object.assign(document.createElement("div"), { className: "az-anruf" });
  for (const [art, text] of [["strong", a.titel], ["span", a.lage], ["small", a.hilfe]] as const) if (text) karte.append(Object.assign(document.createElement(art), { textContent: String(text).slice(0, 90) }));
  schirm.append(karte);
});
await emitTo("main", "gsra://anzeigen-bereit", null);

/** Lebenszeichen: Bleibt es aus (Grafiktreiber neu gestartet, Fenster abgestürzt), öffnet die App ein frisches Fenster */
window.setInterval(() => void emitTo("main", "gsra://anzeigen-lebt", null).catch(() => undefined), 2000);

/** 30 Bilder je Sekunde genügen für die Pedalkurve, mit wenig Luft im Spiel 12 – die Grafikkarte gehört dem Spiel. Gewartet wird mit
 *  einem Zeitgeber: Ein mitlaufender Bildtakt weckte die Grafik bei 240 Hz sonst 240-mal je Sekunde. */
const TAKT_MS = 33, SPAR_MS = 83, RUHE_MS = 250;
const lauf = (jetzt: number) => {
  const frisch = bereit && (bearbeiten || jetzt - zuletzt < ALT_MS);
  if (schirm.hidden === frisch) schirm.hidden = !frisch;
  if (frisch) bild.zeichnen(jetzt);
  const takt = !frisch ? RUHE_MS : sparsam && !bearbeiten ? SPAR_MS : TAKT_MS;
  window.setTimeout(() => requestAnimationFrame(lauf), takt - 12);
};
requestAnimationFrame(lauf);
