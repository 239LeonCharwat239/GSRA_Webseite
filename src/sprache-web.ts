// Sprachwahl auf der Webseite: Knopf oben, Dialog „Sprache und Einheiten“, Übersetzung laden (src/sprache.ts).
import { offen, sprache, spracheMerken, SPRACHEN, uebersetzen, woerterDazu, type Sprache, type Woerter } from "./sprache";

const w = window as unknown as { gsraAppKann?: readonly string[]; gsraSpracheWaehlen?: () => void; gsraSprache?: unknown; gsraAnruf?: unknown; showToast?: (t: string, art?: string, ms?: number) => void };
const jetzt = sprache(), EINHEITEN = "gsra.einheiten";

// ---------------------------------------------------------------- Wörter
const dateien: Record<string, () => URL> = {
  rahmen: () => new URL("./sprache/en/rahmen.json", import.meta.url), messenger: () => new URL("./sprache/en/messenger.json", import.meta.url),
  konto: () => new URL("./sprache/en/konto.json", import.meta.url), seiten: () => new URL("./sprache/en/seiten.json", import.meta.url),
  server: () => new URL("./sprache/en/server.json", import.meta.url), verwaltung: () => new URL("./sprache/en/verwaltung.json", import.meta.url),
  zusatz: () => new URL("./sprache/en/zusatz.json", import.meta.url), wissen: () => new URL("./sprache/en/wissen.json", import.meta.url),
};
const holen = async (name: string): Promise<Woerter> => { const a = await fetch(dateien[name]()); if (!a.ok) throw new Error(`${name}: ${a.status}`); return a.json() as Promise<Woerter>; };
const seite = location.pathname.replace(/^.*\/|\.html$/g, "");
if (jetzt !== "de") {
  const noetig = ["rahmen", "konto", "seiten", "server", "messenger", "zusatz", ...(seite === "admin" ? ["verwaltung"] : [])];
  void uebersetzen(async () => Promise.all([...noetig, ...(/^(?:nachschlagewerk|hilfe)$/.test(seite) ? ["wissen"] : [])].map(holen)));
  // Die Suche oben findet auch das Wissen: dessen Wörter erst holen, wenn jemand sucht
  let da = /^(?:nachschlagewerk|hilfe)$/.test(seite);
  document.addEventListener("focusin", (e) => { if (!da && (e.target as Element).closest?.(".gsra-search, .gsra-search-dialog, [role='search']")) { da = true; void holen("wissen").then(woerterDazu, () => { da = false; }); } });
}

// ---------------------------------------------------------------- Auswählen
type Wahl = "metrisch" | "uk" | "usa";
const WAHLEN: Array<[Wahl, string, string]> = [["metrisch", "Metrisch", "km/h, °C, Liter, Meter"], ["uk", "Großbritannien", "mph, °C, Liter, Meter"], ["usa", "USA", "mph, °F, Gallonen, Fuß"]];
function einheitenJetzt(): string {
  try { return (JSON.parse(localStorage.getItem(EINHEITEN) ?? "null") as { wahl?: string } | null)?.wahl ?? "metrisch"; } catch { return "metrisch"; }
}
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text = ""): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); if (klasse) e.className = klasse; if (text) e.textContent = text; return e; };

export function spracheWaehlen(): void {
  document.querySelector(".sp-hintergrund")?.remove();
  const vorher = document.activeElement as HTMLElement | null, grund = el("div", "gsra-dialog-overlay open sp-hintergrund"), box = el("div", "gsra-dialog sp-dialog");
  let neu: Sprache = jetzt, einheit = einheitenJetzt();
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-labelledby", "spTitel");
  const zu = () => { grund.remove(); document.removeEventListener("keydown", taste, true); vorher?.focus(); };
  const taste = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); zu(); } };
  const schliessen = el("button", "gsra-dialog-close", "×"), titel = el("h3", "gsra-dialog-title", "Sprache und Einheiten");
  schliessen.type = "button";
  schliessen.setAttribute("aria-label", "Schließen");
  schliessen.addEventListener("click", zu);
  titel.id = "spTitel";

  const gruppe = (name: string, hinweis: string) => { const g = el("fieldset", "sp-gruppe"), l = el("legend", "", name); g.append(l); if (hinweis) g.append(el("p", "sp-hinweis", hinweis)); return g; };
  const punkt = (g: HTMLElement, feld: string, wert: string, oben: string, unten: string, an: boolean, nimm: () => void) => {
    const l = el("label", "sp-punkt"), i = el("input"), worte = el("span", "sp-worte");
    i.type = "radio"; i.name = feld; i.value = wert; i.checked = an;
    i.addEventListener("change", nimm);
    worte.append(el("strong", "", oben));
    if (unten) worte.append(el("small", "", unten));
    l.append(i, worte);
    g.append(l);
    return l;
  };
  const eins = gruppe("Sprache", ""), zwei = gruppe("Einheiten", "Welche Einheiten möchtest du sehen? Das kannst du jederzeit ändern.");
  for (const s of Object.keys(SPRACHEN) as Sprache[]) punkt(eins, "spSprache", s, SPRACHEN[s], "", s === jetzt, () => { neu = s; }).querySelector("strong")!.setAttribute("translate", "no");
  const bekannt = WAHLEN.some(([k]) => k === einheit);
  for (const [k, oben, unten] of WAHLEN) punkt(zwei, "spEinheit", k, oben, unten, bekannt ? einheit === k : false, () => { einheit = k; });
  if (!bekannt && einheit !== "auto") punkt(zwei, "spEinheit", einheit, "Eigene Auswahl", "wie in deinen Runden eingestellt", true, () => { einheit = "eigen"; });

  const unten = el("div", "gsra-dialog-actions"), ab = el("button", "gsra-dialog-btn secondary", "Abbrechen"), los = el("button", "gsra-dialog-btn primary", "Übernehmen");
  ab.type = los.type = "button";
  ab.addEventListener("click", zu);
  los.addEventListener("click", () => {
    spracheMerken(neu);
    try { if (einheit !== einheitenJetzt()) { const alt = JSON.parse(localStorage.getItem(EINHEITEN) ?? "{}") as object; localStorage.setItem(EINHEITEN, JSON.stringify({ ...alt, wahl: einheit })); } } catch { /* Einheiten bleiben, wie sie sind */ }
    zu();
    if (neu === jetzt) return;
    // Im Anruf nicht neu laden, sonst reißt er ab
    if (document.querySelector(".an-fenster, .an-leiste-klein")) w.showToast?.("Die Sprache wechselt, sobald dein Anruf zu Ende ist und du die Seite neu lädst.", "info", 8000);
    else location.reload();
  });
  unten.append(ab, los);
  box.append(schliessen, titel, eins, zwei, unten);
  grund.append(box);
  grund.addEventListener("pointerdown", (e) => { if (e.target === grund) zu(); });
  document.addEventListener("keydown", taste, true);
  document.body.append(grund);
  box.querySelector<HTMLInputElement>("input:checked")?.focus();
}

// In der App stellt die App die Sprache um (Einstellungen) – dort kein zweiter Knopf
if (!w.gsraAppKann) {
  w.gsraSpracheWaehlen = spracheWaehlen;
  const knopfSetzen = (): boolean => {
    const leiste = document.querySelector(".gsra-nav-tools");
    if (!leiste || leiste.querySelector(".sp-knopf")) return Boolean(leiste);
    const b = el("button", "gsra-nav-icon sp-knopf", jetzt.toUpperCase());
    b.type = "button";
    b.title = "Sprache und Einheiten";
    b.setAttribute("aria-label", "Sprache und Einheiten");
    b.setAttribute("translate", "no");
    b.addEventListener("click", spracheWaehlen);
    leiste.querySelector(".gsra-help-btn")?.before(b);
    return true;
  };
  const fussSetzen = () => {
    const links = document.querySelector(".gsra-site-footer-links");
    if (!links || links.querySelector(".sp-fuss")) return;
    const b = el("button", "sp-fuss", jetzt === "de" ? "Language: Deutsch" : "Sprache: English");
    b.type = "button";
    b.setAttribute("translate", "no");
    b.addEventListener("click", spracheWaehlen);
    links.append(b);
  };
  const setzen = () => { knopfSetzen(); fussSetzen(); };
  setzen();
  if (document.readyState !== "complete") window.addEventListener("load", setzen, { once: true });
  // Wer seinen Browser nicht auf Deutsch hat, wird einmal gefragt
  try {
    if (!localStorage.getItem("gsra.sprache") && !/^de\b/i.test(navigator.language) && !navigator.webdriver && !localStorage.getItem("gsra.sprache.gefragt")) {
      localStorage.setItem("gsra.sprache.gefragt", "1");
      const leiste = el("div", "sp-frage"), ja = el("button", "sp-ja", "Switch to English"), nein = el("button", "sp-nein", "×");
      leiste.setAttribute("translate", "no");
      leiste.setAttribute("role", "status");
      ja.type = nein.type = "button";
      nein.setAttribute("aria-label", "Close");
      nein.addEventListener("click", () => leiste.remove());
      ja.addEventListener("click", () => { leiste.remove(); spracheWaehlen(); document.querySelector<HTMLInputElement>('.sp-dialog input[value="en"]')?.click(); });
      leiste.append(el("span", "", "GSRA is also available in English."), ja, nein);
      document.body.append(leiste);
    }
  } catch { /* ohne Speicher keine Frage */ }
}
w.gsraSprache = { jetzt, offen: () => [...offen] };
