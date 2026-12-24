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

const TASTE = /\s*\((?:Taste\s+)?((?:Strg|Umschalt|Shift|Alt) ?\+ ?[^()\s]{1,8}|F\d{1,2}|Esc|Enter|[A-Z]|[←→↑↓])\)\s*$/;

/** Text in kräftige Zeile, ruhige Zeile und Taste zerlegen */
export function hinweisTeile(text: string): HinweisTeile {
  let t = text.trim().replace(/[ \t]+/g, " "), taste = "";
  const k = TASTE.exec(t);
  if (k && k.index > 0) { taste = k[1].replace(/\s/g, ""); t = t.slice(0, k.index); }
  const strich = t.indexOf(" – ");
  if (strich > 1 && strich <= 48) {
    const mehr = t.slice(strich + 3).trim();
    return { kopf: t.slice(0, strich), mehr: mehr.charAt(0).toUpperCase() + mehr.slice(1), taste };
  }
  return { kopf: t, mehr: "", taste };
}

export interface Kasten { left: number; top: number; right: number; bottom: number }

export type Lage = "oben" | "unten" | "rechts" | "links";

/** Platz des Kärtchens: mittig über dem Element, sonst darunter; bei großen Flächen an der Maus; in senkrechten Leisten
 *  (data-hinweis-neben) mittig daneben. Immer ganz im Fenster. „spitze“ = Abstand der Spitze von links (daneben: von oben) */
export function hinweisPlatz(ziel: Kasten, breite: number, hoehe: number, fensterB: number, fensterH: number, maus?: { x: number; y: number }, neben = false): { x: number; y: number; lage: Lage; spitze: number } {
  const rand = 8, luft = 10, gross = ziel.right - ziel.left > 340 || ziel.bottom - ziel.top > 110;
  const z = gross && maus ? { left: maus.x, right: maus.x, top: maus.y - 6, bottom: maus.y + 16 } : ziel;
  const mitte = (z.left + z.right) / 2, hoch = (z.top + z.bottom) / 2;
  if (neben) {
    const rechts = z.right + luft + breite <= fensterB - rand;
    if (rechts || z.left - luft - breite >= rand) {
      const y = Math.max(rand, Math.min(fensterH - hoehe - rand, hoch - hoehe / 2));
      return { x: rechts ? z.right + luft : z.left - luft - breite, y, lage: rechts ? "rechts" : "links", spitze: Math.max(10, Math.min(hoehe - 10, hoch - y)) };
    }
  }
  const x = Math.max(rand, Math.min(fensterB - breite - rand, mitte - breite / 2));
  const oben = z.top - luft - hoehe;
  const unten = oben < rand;
  const y = unten ? Math.max(rand, Math.min(fensterH - hoehe - rand, z.bottom + luft)) : oben;
  return { x, y, lage: unten ? "unten" : "oben", spitze: Math.max(14, Math.min(breite - 14, mitte - x)) };
}

/** Was man vom Element wirklich sieht: Knöpfe mit Fläche oder Rand ganz, sonst nur ihr Inhalt. Sonst säße der Hinweis bei breiten,
 *  leeren Kästen irgendwo neben dem Wort (Fund 24.12.: „der Text ist nicht ganz zentriert“). Umbrochene Links: die Zeile unter der Maus. */
function sichtKasten(e: Element, maus?: { x: number; y: number }): Kasten {
  const ganz = e.getBoundingClientRect(), zeilen = [...e.getClientRects()];
  if (zeilen.length > 1 && maus) {
    const z = zeilen.find((k) => maus.x >= k.left - 2 && maus.x <= k.right + 2 && maus.y >= k.top - 2 && maus.y <= k.bottom + 2);
    if (z) return z;
  }
  const s = getComputedStyle(e), farbig = (f: string) => !/^transparent$|, 0\)$|\/ 0\)$/.test(f);
  if (farbig(s.backgroundColor) || s.backgroundImage !== "none" || (parseFloat(s.borderBottomWidth) > 0 && farbig(s.borderBottomColor)) || e.matches("canvas, img, svg, video, input, select, textarea")) return ganz;
  const inhalt = document.createRange();
  inhalt.selectNodeContents(e);
  const c = inhalt.getBoundingClientRect();
  return !c.width || !c.height || c.width >= ganz.width - 8 ? ganz : { left: c.left, right: c.right, top: ganz.top, bottom: ganz.bottom };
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
    const t = hinweisTeile(text), kopf = document.createElement("span"), frisch = kiste.hidden && performance.now() - zuletzt > NACHLAUF;
    kopf.className = "gsra-hinweis-kopf";
    kopf.textContent = t.kopf;
    kiste.replaceChildren(kopf);
    // „Strg+K“ als zwei Tasten
    for (const [i, k] of (t.taste ? t.taste.split(/\+(?=.)/) : []).entries()) {
      const taste = document.createElement("kbd");
      taste.textContent = k;
      kopf.append(i ? "" : " ", taste);
    }
    if (t.mehr) {
      const mehr = document.createElement("span");
      mehr.className = "gsra-hinweis-mehr";
      mehr.textContent = t.mehr;
      kiste.append(mehr);
    }
    kiste.hidden = false;
    try { if (!kiste.matches(":popover-open")) kiste.showPopover(); } catch { /* ältere Browser: fester Platz mit z-index */ }
    kiste.classList.remove("auf");
    kiste.style.left = kiste.style.top = "0px";
    kiste.style.width = "";
    // Umbrochener Text ließe rechts Luft und stünde dadurch schief: das Kärtchen wird genau so breit wie seine längste Zeile
    const zeile = document.createRange();
    let breit = 0;
    for (const teil of kiste.children) { zeile.selectNodeContents(teil); breit = Math.max(breit, zeile.getBoundingClientRect().width); }
    const s = getComputedStyle(kiste), innen = parseFloat(s.paddingLeft) + parseFloat(s.paddingRight);
    if (breit > 0) kiste.style.width = `${Math.ceil(breit + innen) + 1}px`;
    const p = hinweisPlatz(sichtKasten(e, maus), kiste.offsetWidth, kiste.offsetHeight, document.documentElement.clientWidth, window.innerHeight, maus, Boolean(e.closest("[data-hinweis-neben]")));
    const punkt = window.devicePixelRatio || 1, genau = (n: number) => Math.round(n * punkt) / punkt;
    kiste.style.left = `${genau(p.x)}px`;
    kiste.style.top = `${genau(p.y)}px`;
    kiste.style.setProperty("--spitze", `${genau(p.spitze)}px`);
    kiste.dataset.lage = p.lage;
    // von Knopf zu Knopf gewandert: ohne neuen Auftritt, das wirkt ruhiger
    if (frisch) { void kiste.offsetWidth; kiste.classList.add("auf"); }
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
