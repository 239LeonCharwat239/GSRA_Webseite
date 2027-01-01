// Das kleine Fenster unten rechts, wenn jemand anruft oder schreibt (anruffenster.rs öffnet es, anruf.html lädt diese Datei). Es zeigt nur, was
// webbereich.rs geprüft hat, und schickt feste Wörter zurück: kein Netz, kein Konto. Farben und Modus wie in der App.
import "./sprache-app.ts"; // zuerst: Sprache der App
import { BILD, leistenText, type AnrufStand, type Nachricht } from "./anrufleiste.ts";
import "./farbwelt.ts"; // setzt die gewählten Farben beim Laden

const SVG = "http://www.w3.org/2000/svg";
const karte = document.getElementById("karte")!;
const neu = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text = "") => Object.assign(document.createElement(tag), { className: klasse, textContent: text });

/** Anfangsbuchstaben statt Bild: Das Fenster lädt nichts aus dem Netz */
const kuerzel = (name: string) => (name.match(/\p{L}|\p{N}/gu) ?? ["?"]).slice(0, 1).join("").toUpperCase();

export function karteBauen(platz: HTMLElement, a: AnrufStand, wahl: (tat: string) => void): void {
  const t = leistenText(a, Date.now()), bild = neu("div", "af-bild"), text = neu("button", "af-text"), knoepfe = neu("div", "af-knoepfe");
  const knopf = (klasse: string, zeichen: keyof typeof BILD, titel: string, tat: string) => {
    const b = neu("button", `af-knopf ${klasse}`), svg = document.createElementNS(SVG, "svg"), p = document.createElementNS(SVG, "path");
    b.type = "button";
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    p.setAttribute("d", BILD[zeichen]);
    svg.append(p);
    b.append(svg, neu("span", "", titel));
    b.addEventListener("click", () => { for (const x of platz.querySelectorAll("button")) x.disabled = true; wahl(tat); });
    knoepfe.append(b);
  };
  bild.append(neu("span", "", kuerzel(a.von || a.name)));
  text.type = "button";
  text.title = "Im Messenger zeigen";
  text.append(neu("strong", "", t.titel), neu("small", "", `${t.lage} …`));
  text.addEventListener("click", () => wahl("zeigen"));
  knopf("weg", "weg", "Ablehnen", "ablehnen");
  if (a.video) knopf("", "mikro", "Nur Ton", "annehmen");
  knopf("an", a.video ? "video" : "hoerer", "Annehmen", a.video ? "annehmen-video" : "annehmen");
  platz.className = "";
  platz.replaceChildren(bild, text, knoepfe);
}

/** Neue Nachricht: ein Klick öffnet den Chat, das Kreuz blendet sie aus. Nach ein paar Sekunden geht sie von selbst */
export function nachrichtBauen(platz: HTMLElement, n: Nachricht, wahl: (tat: string) => void): void {
  const bild = neu("div", "af-bild"), text = neu("button", "af-text"), zu = neu("button", "af-zu", "×");
  bild.append(neu("span", "", kuerzel(n.von || n.name)));
  text.type = zu.type = "button";
  text.title = "Chat öffnen";
  text.append(neu("strong", "", n.name), neu("small", "", `${n.von ? `${n.von}: ` : ""}${n.text || "Neue Nachricht"}`));
  text.addEventListener("click", () => wahl("nachricht"));
  zu.title = "Ausblenden";
  zu.setAttribute("aria-label", "Ausblenden");
  zu.addEventListener("click", () => wahl("schliessen"));
  platz.className = "nachricht";
  platz.replaceChildren(bild, text, zu);
}

if ("__TAURI_INTERNALS__" in window) {
  const [{ invoke }, { listen }] = await Promise.all([import("@tauri-apps/api/core"), import("@tauri-apps/api/event")]);
  type Stand = AnrufStand | (Nachricht & { art: "nachricht" });
  const wahl = (tat: string) => void invoke("anruf_fenster_wahl", { tat }).catch(() => undefined);
  const zeigen = (s: Stand) => (s.art === "nachricht" ? nachrichtBauen(karte, s, wahl) : karteBauen(karte, s, wahl));
  await listen<Stand>("gsra://anruf", (e) => zeigen(e.payload));
  const stand = await invoke<Stand | null>("anruf_fenster_bereit").catch(() => null);
  if (stand) zeigen(stand);
}
