// GSRA – Hover-Hinweise im GSRA-Design (Wunsch 21.12.2026), gemeinsam für Webseite und App.
//
// Im Code bleibt alles beim gewohnten title="…". Dieser Baustein leiht sich den Text aus, solange die Maus auf dem
// Element steht (dann zeigt der Browser sein eigenes graues Kästchen nicht), und zeigt ihn als GSRA-Kärtchen. Danach
// steht der title wieder da – so bleiben Vorlesehilfen und Code, der title setzt, unberührt.
//
// Aufbau des Textes: „Cockpit – mit Lenkrad“ → erste Zeile kräftig, zweite Zeile ruhig; eine Taste in Klammern
// („Suchen (Strg+K)“) wird als Taste gezeigt. Texte landen nur über textContent auf der Seite (nie als HTML).

import { ladeAnzeigenBeobachten } from "./ladeanimation.ts";
import { lichtpunktStarten } from "./lichtpunkt.ts";

export interface HinweisTeile { kopf: string; mehr: string; taste: string }

const TASTE = /\s*\((?:Taste\s+)?((?:Strg|Umschalt|Shift|Alt)\+[^()\s]{1,8}|F\d{1,2}|Esc|Enter|[A-Z]|[←→↑↓])\)\s*$/;

/** Text in kräftige Zeile, ruhige Zeile und Taste zerlegen */
export function hinweisTeile(text: string): HinweisTeile {
  let t = text.trim().replace(/[ \t]+/g, " "), taste = "";
  const k = TASTE.exec(t);
  if (k && k.index > 0) { taste = k[1]; t = t.slice(0, k.index); }
  const strich = t.indexOf(" – ");
  if (strich > 1 && strich <= 48) {
    const mehr = t.slice(strich + 3).trim();
    return { kopf: t.slice(0, strich), mehr: mehr.charAt(0).toUpperCase() + mehr.slice(1), taste };
  }
  return { kopf: t, mehr: "", taste };
}

export interface Kasten { left: number; top: number; right: number; bottom: number }

/** Platz des Kärtchens: über dem Element, sonst darunter; bei großen Flächen an der Maus. Immer ganz im Fenster */
export function hinweisPlatz(ziel: Kasten, breite: number, hoehe: number, fensterB: number, fensterH: number, maus?: { x: number; y: number }): { x: number; y: number; unten: boolean; spitze: number } {
  const rand = 8, luft = 9, gross = ziel.right - ziel.left > 340 || ziel.bottom - ziel.top > 110;
  const z = gross && maus ? { left: maus.x, right: maus.x, top: maus.y - 6, bottom: maus.y + 16 } : ziel;
  const mitte = (z.left + z.right) / 2;
  const x = Math.max(rand, Math.min(fensterB - breite - rand, mitte - breite / 2));
  const oben = z.top - luft - hoehe;
  const unten = oben < rand;
  const y = unten ? Math.max(rand, Math.min(fensterH - hoehe - rand, z.bottom + luft)) : oben;
  return { x, y, unten, spitze: Math.max(12, Math.min(breite - 12, mitte - x)) };
}

const WARTEN = 420, WARTEN_WEITER = 90, NACHLAUF = 450;

function starten() {
  /** ausgeliehene Texte: das Element und alle darüber (sonst zeigte der Browser den Hinweis des Elternteils) */
  const geliehen = new Map<Element, { text: string; aria: "aria-label" | "aria-description" | "" }>();
  let ziel: Element | null = null, kiste: HTMLElement | null = null, uhr = 0, wache = 0, zuletzt = 0, gesperrt: Element | null = null;
  let maus: { x: number; y: number } | undefined;

  const leihen = (e: Element) => {
    const text = e.getAttribute("title");
    if (text === null || text === "") return;
    const alt = geliehen.get(e);
    if (alt?.aria) e.removeAttribute(alt.aria);
    // Vorlesehilfen: Symbol-Knöpfe hießen sonst für die Dauer des Zeigens „Knopf“ ohne Namen
    let aria: "aria-label" | "aria-description" | "" = "";
    if (!e.hasAttribute("aria-label") && !e.hasAttribute("aria-labelledby") && !e.textContent?.trim()) aria = "aria-label";
    else if (!e.hasAttribute("aria-description") && e.getAttribute("aria-label") !== text) aria = "aria-description";
    if (aria) e.setAttribute(aria, text);
    geliehen.set(e, { text, aria });
    e.removeAttribute("title");
  };
  const zurueckgeben = (ausser?: Set<Element>) => {
    for (const [e, g] of geliehen) {
      if (ausser?.has(e)) continue;
      if (g.aria) e.removeAttribute(g.aria);
      if (!e.hasAttribute("title")) e.setAttribute("title", g.text);
      geliehen.delete(e);
    }
  };
  // Ändert sich der title, während die Maus darauf steht (Abspielen → Pause), gilt der neue Text
  const beobachter = new MutationObserver(() => {
    if (!ziel?.getAttribute("title")) return;
    leihen(ziel);
    if (kiste && !kiste.hidden) zeigen();
  });

  const bauen = () => {
    const k = document.createElement("div");
    k.className = "gsra-hinweis";
    k.setAttribute("aria-hidden", "true"); // der Text steht schon am Element selbst
    k.hidden = true;
    // oberste Ebene: auch über Dialogen und im Vollbild sichtbar
    if ("popover" in k) k.popover = "manual";
    return k;
  };
  const verstecken = () => {
    window.clearTimeout(uhr);
    window.clearInterval(wache);
    if (!kiste || kiste.hidden) return;
    zuletzt = performance.now();
    try { if (kiste.matches(":popover-open")) kiste.hidePopover(); } catch { /* ältere Browser: nur hidden */ }
    kiste.hidden = true;
  };
  const zeigen = () => {
    const e = ziel, text = e ? geliehen.get(e)?.text.trim() : "";
    if (!e || !text || !e.isConnected) return verstecken();
    // Nur wiederholt, was ohnehin (ganz) dasteht: kein Hinweis
    if (e.textContent?.trim() === text && e.scrollWidth <= e.clientWidth + 1) return;
    kiste ??= bauen();
    if (!kiste.isConnected) document.body.append(kiste);
    const t = hinweisTeile(text), kopf = document.createElement("span");
    kopf.className = "gsra-hinweis-kopf";
    kopf.textContent = t.kopf;
    kiste.replaceChildren(kopf);
    if (t.taste) {
      const taste = document.createElement("kbd");
      taste.textContent = t.taste;
      kopf.append(" ", taste);
    }
    if (t.mehr) {
      const mehr = document.createElement("span");
      mehr.className = "gsra-hinweis-mehr";
      mehr.textContent = t.mehr;
      kiste.append(mehr);
    }
    kiste.hidden = false;
    try { if (!kiste.matches(":popover-open")) kiste.showPopover(); } catch { /* ältere Browser: fester Platz mit z-index */ }
    kiste.style.left = "0px";
    kiste.style.top = "0px";
    const r = e.getBoundingClientRect(), p = hinweisPlatz(r, kiste.offsetWidth, kiste.offsetHeight, document.documentElement.clientWidth, window.innerHeight, maus);
    kiste.style.left = `${Math.round(p.x)}px`;
    kiste.style.top = `${Math.round(p.y)}px`;
    kiste.style.setProperty("--spitze", `${Math.round(p.spitze)}px`);
    kiste.classList.toggle("unten", p.unten);
    window.clearInterval(wache);
    // Element weg oder verdeckt (Ansicht gewechselt, Dialog zu): Hinweis nicht stehen lassen
    wache = window.setInterval(() => { if (!e.isConnected || !e.getClientRects().length) verlassen(); }, 300);
  };
  const verlassen = () => {
    verstecken();
    beobachter.disconnect();
    ziel = null;
    zurueckgeben();
  };
  const betreten = (start: Element | null, warten: number) => {
    const kette = new Set<Element>();
    let neu: Element | null = null;
    for (let e = start; e && e !== document.documentElement; e = e.parentElement) {
      // Pflichtfelder und Dateifelder: der Browser zeigt sonst eigene Hinweise („Fülle dieses Feld aus“, „Keine Datei …“)
      if (e === start && (e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement || e instanceof HTMLSelectElement) && !e.hasAttribute("title") && !geliehen.has(e)) e.title = "";
      leihen(e);
      if (geliehen.has(e)) { kette.add(e); neu ??= e; }
    }
    zurueckgeben(kette);
    if (neu === ziel) return;
    verstecken();
    beobachter.disconnect();
    ziel = neu;
    if (gesperrt && gesperrt !== neu) gesperrt = null;
    if (!neu || gesperrt) return;
    beobachter.observe(neu, { attributes: true, attributeFilter: ["title"] });
    uhr = window.setTimeout(zeigen, performance.now() - zuletzt < NACHLAUF ? Math.min(warten, WARTEN_WEITER) : warten);
  };

  const unter = (e: PointerEvent) => (e.target instanceof Element ? e.target : null);
  document.addEventListener("pointerover", (e) => {
    if (e.pointerType === "touch") return;
    maus = { x: e.clientX, y: e.clientY };
    betreten(unter(e), WARTEN);
  }, { capture: true, passive: true });
  document.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    maus = { x: e.clientX, y: e.clientY };
  }, { capture: true, passive: true });
  document.documentElement.addEventListener("pointerleave", verlassen);
  // Klick: Hinweis weg, bis die Maus das Element verlassen hat
  document.addEventListener("pointerdown", () => { gesperrt = ziel; verstecken(); }, { capture: true, passive: true });
  for (const art of ["scroll", "wheel"]) window.addEventListener(art, verstecken, { capture: true, passive: true });
  window.addEventListener("blur", verlassen);
  document.addEventListener("keydown", (e) => { if (e.key !== "Tab" && e.key !== "Shift") verstecken(); }, true);
  // Tastatur: beim Durchgehen mit Tab erscheint derselbe Hinweis
  document.addEventListener("focusin", (e) => {
    const el = e.target;
    if (!(el instanceof Element) || !el.matches(":focus-visible") || el.matches("input:not([type=checkbox], [type=radio], [type=range]), textarea, select")) return;
    maus = undefined;
    betreten(el, WARTEN);
  });
  document.addEventListener("focusout", () => { if (!maus) verlassen(); });
}

if (typeof document !== "undefined") { starten(); lichtpunktStarten(); ladeAnzeigenBeobachten(); }
