// Das durchsichtige Fenster über iRacing (anzeigen.rs öffnet es, anzeigen.html lädt diese Datei). Es zeichnet nur, was das
// Hauptfenster schickt: kein Netz, kein Konto, keine Dateien – seine Berechtigung (capabilities/anzeigen.json) reicht nur für Ereignisse.
import type { Probe } from "./typen.ts";
import type { AnzeigeStand, Aufbau } from "./anzeigen.ts";
import { AnzeigenBild, anzeigenFarben } from "./anzeigen-bild.ts";
import { farbenPruefen, farbenSetzen } from "./farbwelt.ts";
import { sehenPruefen, sehenSetzen } from "./farbsehen.ts";

/** Kommt so lange nichts mehr an (Sitzung verlassen, App hängt), verschwinden die Anzeigen: alte Werte wären falsche Werte */
const ALT_MS = 3000;

const schirm = document.getElementById("schirm")!;
const bild = new AnzeigenBild(schirm);
let zuletzt = -Infinity, bereit = false;
const masse = () => bild.groesse(window.innerWidth, window.innerHeight);
window.addEventListener("resize", masse);
masse();
anzeigenFarben(schirm);

const { listen, emitTo } = await import("@tauri-apps/api/event");
await listen<Aufbau & { farben?: unknown; sehen?: unknown }>("gsra://anzeigen-aufbau", ({ payload: a }) => {
  if (!a || !Array.isArray(a.teile)) return;
  farbenSetzen(farbenPruefen(a.farben));
  sehenSetzen(sehenPruefen(a.sehen));
  anzeigenFarben(schirm);
  masse();
  bild.anordnen(a.teile, a.deckkraft);
  bild.bremseSetzen(a.bremse);
  bild.karteSetzen(a.karte);
  bereit = true;
});
await listen<AnzeigeStand>("gsra://anzeigen-werte", (e) => { zuletzt = performance.now(); bild.standSetzen(e.payload); });
await listen<Probe[]>("gsra://proben", (e) => { if (Array.isArray(e.payload)) bild.probenDa(e.payload, performance.now()); });
await listen<{ name: string; text: string }>("gsra://anzeigen-funk", (e) => bild.funkSetzen(String(e.payload?.name ?? ""), String(e.payload?.text ?? ""), performance.now()));
await emitTo("main", "gsra://anzeigen-bereit", null);

/** 30 Bilder je Sekunde genügen für die Pedalkurve – die Grafikkarte gehört iRacing */
const TAKT_MS = 30;
let gezeichnet = -Infinity;
const lauf = (jetzt: number) => {
  requestAnimationFrame(lauf);
  if (jetzt - gezeichnet < TAKT_MS) return;
  gezeichnet = jetzt;
  const frisch = bereit && jetzt - zuletzt < ALT_MS;
  if (schirm.hidden === frisch) schirm.hidden = !frisch;
  if (frisch) bild.zeichnen(jetzt);
};
requestAnimationFrame(lauf);
