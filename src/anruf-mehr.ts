// Bausteine des Anruf-Fensters: Klappen über der Leiste (Reaktionen, Mehr), schwebende Emojis, Chat im Sprachraum, Tastenkürzel.
// Von anderen kommt hier nur geprüfter Text an (src/anruf-daten.ts), und er landet immer als Text auf der Seite.

import { el, fenster, symbol } from "./gruppen-fenster";
import { REAKTION_NAMEN, REAKTIONEN, TEXT_HOECHSTENS } from "./anruf-daten";

export const ruhig = (): boolean => document.documentElement.hasAttribute("data-ruhig") || matchMedia("(prefers-reduced-motion: reduce)").matches;

export interface Klappe { el: HTMLElement; auf: () => boolean; zu: () => void; umschalten: () => void }
/** Klappe über der Leiste: schließt bei Esc, beim Klick daneben und nach der Wahl; Pfeiltasten wandern durch die Knöpfe */
export function klappe(name: string, titel: string, anker: HTMLElement, vorher?: () => void): Klappe {
  const k = el("div", `an-klappe an-klappe-${name}`);
  k.hidden = true;
  k.setAttribute("role", "menu");
  k.setAttribute("aria-label", titel);
  anker.setAttribute("aria-haspopup", "menu");
  anker.setAttribute("aria-expanded", "false");
  const daneben = (e: Event) => { const z = e.composedPath()[0] as Node; if (!k.contains(z) && !anker.contains(z)) zu(); };
  const zu = () => { if (k.hidden) return; const drin = k.contains(k.ownerDocument.activeElement); k.hidden = true; anker.setAttribute("aria-expanded", "false"); k.ownerDocument.removeEventListener("pointerdown", daneben, true); if (drin) anker.focus(); };
  k.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); zu(); return; }
    const alle = [...k.querySelectorAll<HTMLButtonElement>("button:not([hidden]):not(:disabled)")], i = alle.indexOf(k.ownerDocument.activeElement as HTMLButtonElement), weiter = ["ArrowDown", "ArrowRight"].includes(e.key) ? 1 : ["ArrowUp", "ArrowLeft"].includes(e.key) ? -1 : 0;
    if (!weiter || !alle.length) return;
    e.preventDefault();
    alle[(i + weiter + alle.length) % alle.length].focus();
  });
  return {
    el: k, auf: () => !k.hidden, zu,
    umschalten() {
      if (!k.hidden) { zu(); return; }
      vorher?.();
      k.hidden = false;
      anker.setAttribute("aria-expanded", "true");
      k.ownerDocument.addEventListener("pointerdown", daneben, true);
      k.querySelector<HTMLButtonElement>("button:not([hidden]):not(:disabled)")?.focus({ preventScroll: true });
    },
  };
}
/** Zeile in „Mehr“ */
export function zeile(k: Klappe, klasse: string, icon: string, text: string, taste: string, tun: () => void): { knopf: HTMLButtonElement; text: (t: string) => void } {
  const b = el("button", `an-zeile ${klasse}`), t = el("span", "", text);
  b.type = "button";
  b.setAttribute("role", "menuitem");
  b.append(symbol(icon), t);
  if (taste) b.append(el("kbd", "", taste));
  b.addEventListener("click", () => { k.zu(); tun(); });
  k.el.append(b);
  return { knopf: b, text: (neu) => { if (t.textContent !== neu) t.textContent = neu; } };
}
/** Reaktionen: ein Klick schickt eine, die Klappe bleibt für die nächste offen */
export function reaktionsKnoepfe(k: Klappe, tun: (nr: number) => void): void {
  const reihe = el("div", "an-emojis");
  REAKTIONEN.forEach((e, nr) => {
    const b = el("button", "", e);
    b.type = "button";
    b.title = REAKTION_NAMEN[nr];
    b.setAttribute("role", "menuitem");
    b.setAttribute("aria-label", `Reagieren: ${REAKTION_NAMEN[nr]}`);
    b.addEventListener("click", () => tun(nr));
    reihe.append(b);
  });
  k.el.append(reihe);
}
/** Ein Emoji steigt über der Kachel auf; bei „weniger Bewegung“ steht es kurz still da. Höchstens 12 gleichzeitig je Kachel */
export function schweben(kachel: HTMLElement, nr: number): void {
  if (kachel.querySelectorAll(".an-schwebt").length >= 12) return;
  const s = el("span", `an-schwebt${ruhig() ? " still" : ""}`, REAKTIONEN[nr]);
  s.setAttribute("aria-hidden", "true");
  s.style.setProperty("--an-seite", `${Math.round(15 + Math.random() * 60)}%`);
  s.style.setProperty("--an-drift", `${Math.round(Math.random() * 40 - 20)}px`);
  kachel.append(s);
  window.setTimeout(() => s.remove(), 2600);
}

export interface Raumchat { el: HTMLElement; zeile: (name: string, text: string, eigen: boolean) => void; fokus: () => void }
/** Chat im Sprachraum: geht direkt an alle, die gerade drin sind, und wird nirgends gespeichert */
export function raumchat(senden: (text: string) => boolean, zu: () => void): Raumchat {
  const box = el("aside", "an-raumchat"), kopf = el("div", "an-raumchat-kopf"), liste = el("div", "an-raumchat-liste"), form = el("form", "an-raumchat-form"), feld = el("textarea"), los = el("button", "an-raumchat-los"), kreuz = el("button", "wa-icon-btn"), t = el("div");
  box.setAttribute("aria-label", "Chat im Raum");
  t.append(el("strong", "", "Chat im Raum"), el("small", "", "Nur für alle, die gerade hier sind. Nichts wird gespeichert."));
  kreuz.type = "button";
  kreuz.title = "Chat schließen";
  kreuz.setAttribute("aria-label", kreuz.title);
  kreuz.append(symbol("fa-xmark"));
  kreuz.addEventListener("click", zu);
  kopf.append(t, kreuz);
  liste.setAttribute("role", "log");
  liste.setAttribute("aria-live", "polite");
  liste.append(el("p", "an-leer", "Noch keine Nachricht."));
  feld.rows = 1;
  feld.maxLength = TEXT_HOECHSTENS;
  feld.placeholder = "Nachricht an alle im Raum …";
  feld.setAttribute("aria-label", feld.placeholder);
  los.type = "submit";
  los.title = "Senden";
  los.setAttribute("aria-label", "Senden");
  los.append(symbol("fa-paper-plane"));
  const ab = () => { if (feld.value.trim() && senden(feld.value)) { feld.value = ""; } feld.focus(); };
  form.addEventListener("submit", (e) => { e.preventDefault(); ab(); });
  feld.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); ab(); } });
  form.append(feld, los);
  box.append(kopf, liste, form);
  let letzter = "";
  return {
    el: box, fokus: () => feld.focus({ preventScroll: true }),
    zeile(name, text, eigen) {
      liste.querySelector(".an-leer")?.remove();
      const unten = liste.scrollHeight - liste.scrollTop - liste.clientHeight < 60, z = el("div", `an-raumtext${eigen ? " eigen" : ""}`);
      if (letzter !== name || !liste.childElementCount) z.append(el("strong", "", eigen ? "Du" : name));
      z.append(el("span", "", text), el("time", "", new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })));
      letzter = name;
      liste.append(z);
      while (liste.childElementCount > 200) liste.firstElementChild?.remove();
      if (unten || eigen) liste.scrollTop = liste.scrollHeight;
    },
  };
}

export const KUERZEL: readonly [taste: string, code: string, was: string][] = [
  ["M", "KeyM", "Mikrofon an oder aus"], ["V", "KeyV", "Kamera an oder aus"], ["B", "KeyB", "Bildschirm teilen"], ["H", "KeyH", "Hand heben oder senken"],
  ["R", "KeyR", "Reaktionen öffnen"], ["C", "KeyC", "Chat öffnen oder schließen"], ["G", "KeyG", "Fenster groß oder klein"], ["1 bis 8", "", "Direkt reagieren"],
];
export function kuerzelFenster(): void {
  const { box } = fenster("Tastenkürzel im Anruf", "fa-keyboard"), liste = el("dl", "an-kuerzel");
  for (const [taste, , was] of KUERZEL) { const dt = el("dt"); dt.append(el("kbd", "", taste)); liste.append(dt, el("dd", "", was)); }
  box.append(liste, el("p", "gr-hinweis", "Die Kürzel gelten, solange du nicht gerade in ein Textfeld schreibst."));
}
