// GSRA – Stint-Planer: kleine Bausteine für Anzeige und Dialoge. Texte kommen nur als textContent auf die Seite.
import type { Plan } from "./stint-rechnung";

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", inhalt?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (inhalt !== undefined) e.textContent = inhalt;
  return e;
};
export const icon = (name: string): HTMLElement => { const i = el("i", `fa-solid ${name}`); i.setAttribute("aria-hidden", "true"); return i; };
export const toast = (t: string, art: "success" | "error" | "info" = "info"): void =>
  (window as unknown as { showToast?: (t: string, a: string) => void }).showToast?.(t, art);
/** Knopf mit Symbol; ohne sichtbaren Text gilt der Hinweis als Beschriftung */
export function knopf(klasse: string, symbol: string, beschriftung: string, tun: () => void, nurSymbol = false): HTMLButtonElement {
  const b = el("button", klasse);
  b.type = "button";
  b.append(icon(symbol));
  if (nurSymbol) { b.title = beschriftung; b.setAttribute("aria-label", beschriftung); } else b.append(` ${beschriftung}`);
  b.addEventListener("click", tun);
  return b;
}
export function frage(o: Record<string, unknown>): Promise<unknown> {
  const zeige = (window as unknown as { showDialog?: (o: Record<string, unknown>) => Promise<unknown> }).showDialog;
  return zeige ? zeige(o) : Promise.resolve(window.confirm(String(o.message ?? o.title ?? "")));
}

// ---------- Zahlen und Zeiten ----------
export const komma = (n: number, stellen = 1): string => n.toFixed(stellen).replace(".", ",");
export const liter = (l: number): string => `${komma(l)} l`;
export const mehrzahl = (n: number, eins: string, viele: string): string => `${n} ${n === 1 ? eins : viele}`;
export const rundenzeitText = (s: number): string => { const z = Math.round(s * 10); return `${Math.floor(z / 600)}:${((z % 600) / 10).toFixed(1).padStart(4, "0")}`; };
export function dauerText(s: number): string {
  const sek = Math.round(s), h = Math.floor(sek / 3600), m = Math.floor((sek % 3600) / 60), r = sek % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")} h` : `${m}:${String(r).padStart(2, "0")} min`;
}
/** Kurz und ohne Sekunden: „1:25 h“, „48 min“ */
export function kurz(s: number): string {
  const min = Math.round(s / 60);
  return min >= 60 ? `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")} h` : `${min} min`;
}
/** Rennzeit wie auf der Uhr: „1:25“ */
export const rennzeit = (s: number): string => { const m = Math.round(s / 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`; };
/** „1:47.5“, „1:47,5“ oder „107.5“ → Sekunden */
export function zeitLesen(t0: string): number | null {
  const m = /^(?:(\d{1,2}):)?(\d{1,4}(?:\.\d{1,3})?)$/.exec(t0.trim().replace(",", "."));
  if (!m) return null;
  const s = (m[1] ? Number(m[1]) * 60 : 0) + Number(m[2]);
  return s >= 20 && s <= 1200 ? s : null;
}
/** „1:25“ → 85 Minuten, „90“ → 90 */
export function stundenMinuten(t0: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t0.trim());
  if (m) return Number(m[1]) * 60 + Math.min(59, Number(m[2]));
  const n = Number(t0.replace(",", "."));
  return t0.trim() && Number.isFinite(n) ? n : null;
}
export const startZeit = (p: Plan): number | null => { const d = p.startUtc ? Date.parse(p.startUtc) : p.start ? new Date(p.start).getTime() : NaN; return Number.isNaN(d) ? null : d; };
export const uhr = (ms: number, tag = false): string => new Date(ms).toLocaleString("de-DE", { hour: "2-digit", minute: "2-digit", ...(tag ? { weekday: "short" } : {}) }).replace(/\.?,\s*/, " ");
/** Uhrzeit, wenn der Start bekannt ist (über Mitternacht mit Wochentag), sonst die Rennzeit */
export function zeitpunkt(p: Plan, sek: number, ende: number): string {
  const s = startZeit(p);
  return s == null ? rennzeit(sek) : uhr(s + sek * 1000, new Date(s).toDateString() !== new Date(s + ende * 1000).toDateString());
}

// ---------- Dialog ----------
export type Fenster = { zu: () => void; inhalt: HTMLElement; fuss: HTMLElement; huelle: HTMLElement };
/** Dialog im GSRA-Design: Escape und Klick daneben schließen, der Fokus bleibt drin und kehrt danach zurück */
export function fenster(titel: string, klasse = ""): Fenster {
  const vorher = document.activeElement as HTMLElement | null, huelle = el("div", "gsra-dialog-overlay"), karte = el("div", `gsra-dialog sp-dialog ${klasse}`.trim());
  karte.setAttribute("role", "dialog");
  karte.setAttribute("aria-modal", "true");
  karte.setAttribute("aria-label", titel);
  const zu = () => { document.removeEventListener("keydown", taste, true); huelle.remove(); if (vorher?.isConnected) vorher.focus(); };
  const schliessen = el("button", "gsra-dialog-close"), inhalt = el("div", "sp-dialog-inhalt"), fuss = el("div", "gsra-dialog-actions");
  schliessen.type = "button"; schliessen.title = "Schließen"; schliessen.setAttribute("aria-label", "Schließen"); schliessen.append(icon("fa-xmark"));
  schliessen.addEventListener("click", zu);
  huelle.addEventListener("mousedown", (e) => { if (e.target === huelle) zu(); });
  const taste = (e: KeyboardEvent) => {
    if (huelle !== [...document.querySelectorAll(".gsra-dialog-overlay:not([hidden])")].pop()) return;
    if (e.key === "Escape") { e.stopPropagation(); zu(); return; }
    if (e.key !== "Tab") return;
    const alle = [...karte.querySelectorAll<HTMLElement>("button, input, select, textarea, a[href]")].filter((x) => !x.hasAttribute("disabled") && x.tabIndex >= 0 && x.offsetParent);
    const erst = alle[0], letzt = alle[alle.length - 1];
    if (e.shiftKey && document.activeElement === erst) { e.preventDefault(); letzt?.focus(); }
    else if (!e.shiftKey && document.activeElement === letzt) { e.preventDefault(); erst?.focus(); }
  };
  document.addEventListener("keydown", taste, true);
  karte.append(schliessen, el("h3", "gsra-dialog-title", titel), inhalt, fuss);
  huelle.append(karte);
  document.body.append(huelle);
  return { zu, inhalt, fuss, huelle };
}
/** Beschriftetes Feld */
export function beschriftet(name: string, feld: HTMLElement, klasse = "", hilfe = ""): HTMLLabelElement {
  const l = el("label", klasse);
  l.append(el("span", "", name), feld);
  if (hilfe) l.append(el("small", "", hilfe));
  return l;
}
export function eingabe(wert: string, platzhalter = "", o: { zahl?: boolean; max?: number } = {}): HTMLInputElement {
  const i = el("input");
  i.type = "text"; i.value = wert; i.placeholder = platzhalter; i.maxLength = o.max ?? 9; i.autocomplete = "off";
  if (o.zahl !== false) i.inputMode = "decimal";
  return i;
}
export function auswahl(werte: ReadonlyArray<readonly [string, string]>, wert: string): HTMLSelectElement {
  const s = el("select");
  for (const [w, t] of werte) { const o = el("option", "", t); o.value = w; s.append(o); }
  s.value = wert;
  return s;
}
