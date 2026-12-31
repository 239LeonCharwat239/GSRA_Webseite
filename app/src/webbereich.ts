// GSRA-Seiten DIREKT in der App (Wunsch 26.11.: „nicht weiterleiten – alle Funktionen in der App“).
// Die Seitenleiste wählt einen Bereich (Messenger, Kalender, Setups …); in der App legt sich die Seite passgenau über
// die Inhaltsfläche (#webFlaeche) – die Prüfung, was geladen werden darf, macht src-tauri/src/webbereich.rs.
// In der Browser-Vorschau erscheint an dieser Stelle nur ein Hinweis mit Link.

import { ladeLogo } from "../../src/ladeanimation.ts";
import { beiSeitenFarben } from "./farbwelt.ts";
import { offlineAnsicht, type OfflineAnsicht } from "./offline-ansicht.ts";

const WEBSEITE = "https://gsra-webseite.vercel.app";

type Aufruf = <T>(befehl: string, daten?: Record<string, unknown>) => Promise<T>;
interface Ort {
  seite: string;
  host: string;
  gsra: boolean;
  laedt: boolean;
  fehler?: boolean;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Element #${id} fehlt`);
  return e as T;
};

let istApp = false;
let aktiv: string | null = null;
let aufrufenFn: Aufruf | null = null;
let titelAktiv = "";
/** Bereiche, die mangels Verbindung nicht laden konnten – auch der unsichtbar bereitgehaltene Messenger */
const gescheitert = new Set<string>();
let offline: OfflineAnsicht | null = null;
let ladeUhr = 0;
/** Seite, die fertig wurde, während der Aufruf noch lief */
let fertigGeladen: string | null = null;
const LANGE_MS = 25_000;
const neuLaden = (seite: string) => aufrufen("bereich_aktion", { seite, aktion: "neu" }).catch(() => {});
function offlineZeigen(): void {
  window.clearTimeout(ladeUhr);
  $("webVorschau").hidden = true;
  ortZeigen("Offline", "fehler");
  offline?.zeigen(titelAktiv);
}

async function aufrufen<T>(befehl: string, daten?: Record<string, unknown>): Promise<T> {
  if (!aufrufenFn) aufrufenFn = (await import("@tauri-apps/api/core")).invoke as Aufruf;
  return aufrufenFn<T>(befehl, daten);
}

// Menüs der App, die in die Seite ragen (Konto oben rechts, Wunsch 04.12.: „immer die vorderste Schicht“). Eine
// GSRA-Seite ist ein eigenes Fenster IN der App und liegt technisch immer über allem, was die App selbst zeichnet.
// Wunsch 05.12.: „Die Karte soll einfach im Vordergrund sein, die Seite bleibt genauso“ – darum bekommt die Seite
// genau dort ein Loch in Form der Karte (bereich_loch in webbereich.rs), durch das die App ihr Menü zeigt. Lage, Größe
// und Inhalt der Seite bleiben. Nur wo das System das nicht kann, rückt die Seite ersatzweise nach unten (freieFlaeche).
const menues = new Set<HTMLElement>();
let lochGeht = true; // bis das System „geht nicht“ meldet
let lochOffen = false;

type Kasten = { left: number; top: number; right: number; bottom: number };
export type Loch = { x: number; y: number; breite: number; hoehe: number; radius: number };

/** Loch für ein offenes Menü, relativ zur Inhaltsfläche (null = das Menü ragt nicht in die Seite) */
export function lochFuer(flaecheR: Kasten, menueR: Kasten, radius: number): Loch | null {
  if (menueR.bottom <= flaecheR.top || menueR.top >= flaecheR.bottom || menueR.right <= flaecheR.left || menueR.left >= flaecheR.right) return null;
  const breite = menueR.right - menueR.left;
  const hoehe = menueR.bottom - menueR.top;
  if (!(breite >= 1 && hoehe >= 1)) return null;
  const r = Number.isFinite(radius) ? Math.min(64, Math.max(0, radius)) : 0;
  return { x: menueR.left - flaecheR.left, y: menueR.top - flaecheR.top, breite, hoehe, radius: r };
}

/** Freie Fläche für die Seite: die Inhaltsfläche ohne offene Menüs, die oben hineinragen (nur Ersatzweg) */
export function freieFlaeche(flaecheR: { left: number; top: number; right: number; bottom: number },
  offen: Array<{ left: number; right: number; bottom: number }>): { x: number; y: number; breite: number; hoehe: number } {
  let oben = flaecheR.top;
  for (const m of offen) if (m.bottom > oben && m.left < flaecheR.right && m.right > flaecheR.left) oben = m.bottom + 10;
  oben = Math.min(oben, flaecheR.bottom - 120); // ein Rest der Seite bleibt immer sichtbar
  return { x: Math.round(flaecheR.left), y: Math.round(oben), breite: Math.round(flaecheR.right - flaecheR.left), hoehe: Math.round(flaecheR.bottom - oben) };
}

const offeneMenues = () => [...menues].filter((m) => !m.hidden);

function flaeche() {
  const r = $("webFlaeche").getBoundingClientRect();
  return freieFlaeche(r, lochGeht ? [] : offeneMenues().map((m) => m.getBoundingClientRect()));
}

/** Menü auf oder zu: Loch in die Seite schneiden bzw. wieder schließen (auch, wenn die Seite gerade versteckt ist) */
async function menueAnpassen(): Promise<void> {
  if (!istApp) return;
  if (lochGeht) {
    const m = offeneMenues()[0];
    const loch = m && aktiv && !dialogOffen()
      ? lochFuer($("webFlaeche").getBoundingClientRect(), m.getBoundingClientRect(), parseFloat(getComputedStyle(m).borderTopLeftRadius))
      : null;
    if (!loch && !lochOffen) return;
    if (await aufrufen<boolean>("bereich_loch", { loch }).catch(() => false)) {
      lochOffen = !!loch;
      return;
    }
    lochGeht = false;
  }
  if (aktiv && !dialogOffen()) await aufrufen("bereich_flaeche", flaeche()).catch(() => {});
}

/** Ein App-Menü anmelden: öffnet oder schließt es sich, liegt es vor der Seite */
export function webMenueAnmelden(menue: HTMLElement): void {
  menues.add(menue);
  new MutationObserver(() => requestAnimationFrame(() => void menueAnpassen())).observe(menue, { attributes: true, attributeFilter: ["hidden"] });
}

function ortZeigen(text: string, art: "laedt" | "gsra" | "zahlung" | "fremd" | "fehler") {
  const ort = $("webOrt");
  ort.textContent = text;
  ort.dataset.art = art;
}

const dialogOffen = () => [...document.querySelectorAll("dialog")].some((d) => d.open);

/** Zeigt eine GSRA-Seite in der Inhaltsfläche (anker nur für den Stint-Planer: „messwerte=…“) */
export async function webZeigen(seite: string, titel: string, anker?: string): Promise<void> {
  aktiv = seite;
  titelAktiv = titel;
  document.body.classList.add("web-aktiv");
  $("webLeiste").hidden = !istApp;
  const vorschau = $("webVorschau");
  window.clearTimeout(ladeUhr);
  offline?.weg();
  if (!istApp) {
    vorschau.hidden = false;
    $("webVorschauText").textContent = `In der App erscheint hier „${titel}“ direkt – ohne Browser und ohne Weiterleitung.`;
    $("webVorschauKnopf").hidden = false;
    return;
  }
  vorschau.hidden = false;
  $("webVorschauText").textContent = `${titel} wird geladen …`;
  $("webVorschauKnopf").hidden = true;
  ortZeigen("Lädt …", "laedt");
  if (dialogOffen()) return; // erscheint, sobald der Dialog zu ist
  await new Promise((r) => requestAnimationFrame(() => r(null))); // Fläche ist sichtbar und vermessen
  if (aktiv !== seite) return;
  try {
    fertigGeladen = null;
    const schonDa = await aufrufen<Ort | null>("bereich_zeigen", { seite, anker: anker ?? null, ...flaeche() });
    if (aktiv !== seite) return;
    if (gescheitert.has(seite)) {
      offlineZeigen();
      if (!anker) void neuLaden(seite); // vielleicht ist die Verbindung inzwischen da
    } else if (schonDa) ortMelden(schonDa);
    else if (fertigGeladen !== seite) ladeUhr = window.setTimeout(() => { if (aktiv === seite && !dialogOffen()) offlineZeigen(); }, LANGE_MS); // das Netz schweigt
  } catch (e) {
    ortZeigen("Fehler", "fehler");
    $("webVorschauText").textContent = typeof e === "string" ? e : "Die Seite konnte nicht geöffnet werden.";
  }
}

/** Blendet die GSRA-Seiten aus (z. B. beim Wechsel zur Telemetrie) */
export function webVerbergen(): void {
  if (!aktiv) return;
  aktiv = null;
  window.clearTimeout(ladeUhr);
  offline?.weg();
  document.body.classList.remove("web-aktiv");
  $("webLeiste").hidden = true;
  if (istApp) void aufrufen("bereich_verbergen").catch(() => {});
}

export const webAktiv = () => aktiv;
/** Knopf der Anrufleiste an den Messenger geben (feste Wörter, geprüft in webbereich.rs) */
export const anrufTat = (tat: string): Promise<void> => aufrufen("anruf_tat", { tat });
/** Messenger unsichtbar laden, damit Anrufe ankommen. Ist gerade keine GSRA-Seite offen, hat ihre Fläche noch kein Maß –
 *  die richtige Größe bekommt er beim ersten Öffnen */
export async function messengerBereithalten(): Promise<void> {
  if (!istApp) return;
  const r = document.querySelector("main")?.getBoundingClientRect();
  if (!r || r.width < 50 || r.height < 50) throw new Error("Fenster zu klein");
  await aufrufen("messenger_bereithalten", { x: Math.max(0, Math.round(r.left)), y: Math.max(0, Math.round(r.top)), breite: Math.round(r.width), hoehe: Math.round(r.height) });
}
/** Die gerade gezeigte Seite neu laden */
export function webNeuLaden(): void {
  if (aktiv && istApp) void aufrufen("bereich_aktion", { seite: aktiv, aktion: "neu" }).catch(() => {});
}

/** Ein Bereich hat eine GSRA-Seite fertig geladen (für die gemeinsame Anmeldung, main.ts) */
const gsraGeladen = new Set<() => void>();
export const beiGsraSeite = (f: () => void) => { gsraGeladen.add(f); };

/** Eine Anmeldung für alles: Schlüssel an die Bereiche geben bzw. sie abmelden (webbereich.rs) */
export async function bereicheAnmelden(schluessel: string): Promise<void> {
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("bereiche_anmelden", { schluessel });
}
export async function bereicheAbmelden(): Promise<void> {
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("bereiche_abmelden");
}

/** Suche der Webseite öffnen (Lupe in der Kopfzeile der App, Strg+K). Ist keine GSRA-Seite offen, öffnet sie die
 *  Neuigkeiten und darin die Suche – die Treffer führen auf die Seiten in der App. */
export async function webSuche(oeffneStartseite: () => void): Promise<void> {
  if (!istApp) return;
  if (!aktiv) {
    oeffneStartseite();
    for (const ms of [900, 1800, 3500]) {
      await new Promise((ok) => window.setTimeout(ok, ms));
      if (aktiv && (await aufrufen("bereich_aktion", { seite: aktiv, aktion: "suche" }).then(() => true, () => false))) return;
    }
    return;
  }
  await aufrufen("bereich_aktion", { seite: aktiv, aktion: "suche" }).catch(() => {});
}

export async function webEinrichten(app: boolean): Promise<void> {
  istApp = app;
  // Ladeanimation der GSRA statt weißem Bildschirm: Die Seite bleibt versteckt, bis sie fertig ist (webbereich.rs),
  // darunter läuft das animierte Logo
  $("webVorschauLogo").replaceChildren(ladeLogo().element);
  $("webVorschauKnopf").addEventListener("click", () => {
    if (aktiv) window.open(`${WEBSEITE}/${aktiv}`, "_blank", "noopener");
  });
  for (const [id, aktion] of [["webZurueck", "zurueck"], ["webVor", "vor"], ["webNeu", "neu"]] as const) {
    $(id).addEventListener("click", () => {
      if (aktiv) void aufrufen("bereich_aktion", { seite: aktiv, aktion }).catch(() => {});
    });
  }
  // Klick auf den Seitentitel = zurück zur Startseite des Bereichs
  $("seitenTitel").addEventListener("click", () => {
    if (aktiv && istApp) void aufrufen("bereich_aktion", { seite: aktiv, aktion: "anfang" }).catch(() => {});
  });
  if (!istApp) return;
  offline = offlineAnsicht($("webOffline"), {
    erneut: () => { if (aktiv) void neuLaden(aktiv); },
    gehe: (reiter) => document.querySelector<HTMLElement>(`[data-reiter="${reiter}"]`)?.click(),
  });
  // Wieder Netz: auch den bereitgehaltenen Messenger nachholen, sonst kämen keine Anrufe an
  window.addEventListener("online", () => { for (const s of gescheitert) if (s !== aktiv) void neuLaden(s); });

  // Farbwelt und Hell/Dunkel gelten auch in den Seiten (geprüft in webbereich.rs)
  beiSeitenFarben((farben) => void aufrufen("bereiche_farben", { farben }).catch(() => {}));

  // Fenstergröße geändert → Seite wandert mit
  let geplant = false;
  new ResizeObserver(() => {
    if (!aktiv || geplant || dialogOffen()) return;
    geplant = true;
    requestAnimationFrame(() => {
      geplant = false;
      if (aktiv) void aufrufen("bereich_flaeche", flaeche()).catch(() => {});
    });
  }).observe($("webFlaeche"));

  // Dialoge der App (Anmeldung, Datenschutz) liegen über allem: Seite solange ausblenden
  const beobachter = new MutationObserver(() => {
    if (!aktiv) return;
    if (dialogOffen()) void aufrufen("bereich_verbergen").catch(() => {});
    else void webZeigen(aktiv, titelAktiv);
  });
  for (const d of document.querySelectorAll("dialog")) beobachter.observe(d, { attributes: true, attributeFilter: ["open"] });

  // Wo bin ich gerade? (kommt nur von der App selbst, nie von der Webseite)
  const { listen } = await import("@tauri-apps/api/event");
  await listen<Ort>("gsra://web", (e) => {
    const o = e.payload;
    if (!o) return;
    if (o.fehler) {
      gescheitert.add(o.seite);
      if (o.seite === aktiv && !dialogOffen()) offlineZeigen();
      return;
    }
    if (!o.laedt) gescheitert.delete(o.seite);
    if (o.gsra && !o.laedt) for (const f of gsraGeladen) f();
    if (o.seite === aktiv) ortMelden(o);
  });
}

function ortMelden(o: Ort): void {
  if (!o.laedt) { fertigGeladen = o.seite; window.clearTimeout(ladeUhr); offline?.weg(); $("webVorschau").hidden = false; }
  if (o.laedt) ortZeigen("Lädt …", "laedt");
  else if (o.gsra) ortZeigen("GSRA · sicher verbunden", "gsra");
  else if (o.host === "stripe.com" || o.host.endsWith(".stripe.com")) ortZeigen(`Sichere Zahlung · ${o.host}`, "zahlung");
  else ortZeigen(o.host || "Seite", "fremd");
}
