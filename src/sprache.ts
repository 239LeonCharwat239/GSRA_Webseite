// Sprache von Webseite und App (Wunsch 01.01.: „jederzeit umstellen, alles extrem gut übersetzt“).
//  * Geschrieben wird weiter auf Deutsch. Die Übersetzungen stehen von Hand geschrieben in src/sprache/<sprache>/*.json
//    (gesammelt und geprüft mit werkzeuge/sprache/). Texte mit eingesetzten Werten sind Muster: „Noch {0} Plätze“.
//  * Hier werden sie angewendet: auf alles, was dasteht, und auf alles, was später dazukommt. Was Nutzer selbst schreiben
//    (Nachrichten, Namen, Beschreibungen …), bleibt unberührt.
//  * Die Wahl liegt im Gerätespeicher. In der App gibt die App sie vor (gsraAppSprache).
// Datum und Zahlen stellt sprache-start.js um, noch bevor irgendein anderes Skript läuft.

export type Sprache = "de" | "en";
export type Woerter = Record<string, string>;
export const SPRACHEN: Record<Sprache, string> = { de: "Deutsch", en: "English" };
export const SPRACHE_SCHLUESSEL = "gsra.sprache";

/** Was Nutzer geschrieben haben: nie übersetzen */
const NUTZERTEXT = [
  "[translate='no']", ".notranslate", "[contenteditable='true']", "textarea", "script", "style", "code",
  ".msg-text", ".wa-chat-name", ".mk-card-title", ".sh-desc", ".kal-title", ".kal-next-title", ".home-event-title", ".admin-msg-text", ".admin-msg-author", ".admin-person-name",
  ".profil-bio", ".lv-text", ".vd-text", ".chat-verlauf .text", ".af-text strong", ".az-name",
].join(",");
const MERKMALE = ["title", "placeholder", "aria-label", "alt", "data-titel", "data-gsra-laden", "data-gsra-laden-klein"] as const;

const glatt = (s: string) => s.replace(/\s+/g, " ").trim();
const maskiert = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** 12,5 → 12.5 (Listen wie „1,2,3“ bleiben) */
export const zahlenUmstellen = (s: string): string => s.replace(/(?<![\d,])(\d+),(\d+)(?![\d]*,\d)/g, "$1.$2");

/** schwach = fast nur Platzhalter („{0} und {1}“): passt auch auf Worte von Nutzern */
interface Muster { probe: RegExp; ziel: string; nummern: number[]; gewicht: number; schwach: boolean }
export class Uebersetzer {
  private genau = new Map<string, string>();
  private nachWort = new Map<string, Muster[]>();
  private ohneWort: Muster[] = [];
  private gemerkt = new Map<string, string | null>();

  dazu(woerter: Woerter): void {
    for (const [de, ziel] of Object.entries(woerter)) {
      if (!/\{\d+\}/.test(de)) { this.genau.set(de, ziel); continue; }
      // „{0} {1}“ oder „{0} · {1}“ passt auf alles, auch auf Worte von Nutzern: nur mit eigenem Wort, Klammer oder Währung
      if (!/\p{L}/u.test(de.replace(/\{\d+\}/g, "")) && !/^[(„]|€$/.test(de)) continue;
      const teile = de.split(/\{(\d+)\}/), nummern: number[] = [];
      let quelle = "^";
      teile.forEach((t, i) => { if (i % 2) { nummern.push(Number(t)); quelle += "([\\s\\S]*?)"; } else quelle += maskiert(t); });
      const fest = teile.filter((_, i) => i % 2 === 0).join(" "), m: Muster = { probe: new RegExp(`${quelle}$`), ziel, nummern, gewicht: fest.replace(/\s/g, "").length, schwach: de.startsWith("{") && (fest.match(/\p{L}/gu) ?? []).length <= 5 };
      // Unter dem längsten festen Wort ablegen: So werden je Text nur wenige Muster geprüft. Ein Wort direkt neben einem
      // Platzhalter kann mit ihm verwachsen („{0}-Ordner“) und taugt nicht zum Nachschlagen
      const wort = teile.flatMap((t, i) => (i % 2 ? [] : [...(` ${t} `.replace(/^ /, i ? "\u0001" : " ").replace(/ $/, i < teile.length - 1 ? "\u0001" : " ")).matchAll(/(?<![\p{L}\d\u0001])\p{L}{2,}(?![\p{L}\d\u0001])/gu)].map((x) => x[0])))
        .sort((a, b) => b.length - a.length)[0];
      if (wort) { const l = this.nachWort.get(wort); if (l) l.push(m); else this.nachWort.set(wort, [m]); } else this.ohneWort.push(m);
    }
    const ordnen = (l: Muster[]) => l.sort((a, b) => b.gewicht - a.gewicht);
    this.nachWort.forEach(ordnen);
    ordnen(this.ohneWort);
    this.gemerkt.clear();
  }

  /** Eintrag mit fester Kennung (Namen im Nachschlagewerk: „§sturz“) */
  eintrag(kennung: string): string | null { return this.genau.get(`§${kennung}`) ?? null; }

  /** Übersetzung oder null, wenn es keine gibt. Leerraum am Rand bleibt erhalten */
  text(roh: string, tiefe = 0): string | null {
    if (!/\p{L}/u.test(roh)) { const z = zahlenUmstellen(roh); return z === roh ? null : z; }
    const schon = this.gemerkt.get(roh);
    if (schon !== undefined) return schon;
    const innen = glatt(roh);
    let neu = this.genau.get(innen) ?? null;
    // Zusammengesetztes („Heiß: Strecke über …“, „(ohne Limit)“, „12 Runden · Reserviert“): Kennen wir jeden Teil, geht es ohne Muster
    if (neu === null && tiefe < 3) {
      const klammer = /^([(„“"[]+)([^()]+?)([)“”"\].]+)$/.exec(innen), kern = klammer && this.genau.get(klammer[2]);
      if (kern) neu = klammer[1].replace(/„/g, "“") + kern + klammer[3].replace(/“/g, "”");
      for (const trenner of [" · ", ": "]) {
        if (neu !== null || !innen.includes(trenner)) continue;
        const teile = innen.split(trenner), uebersetzt = teile.map((x) => (/\p{L}{2}/u.test(x) ? this.genau.get(x) ?? (trenner === " · " ? this.text(x, tiefe + 1) : null) : zahlenUmstellen(x)));
        if (trenner === " · " ? uebersetzt.some((x) => x !== null) : uebersetzt.every((x) => x !== null)) neu = teile.map((x, i) => uebersetzt[i] ?? x).join(trenner);
      }
    }
    if (neu === null && innen.length < 1500) {
      const worte = new Set(innen.match(/\p{L}{2,}/gu) ?? []), auswahl: Muster[] = [];
      for (const w of worte) { const l = this.nachWort.get(w); if (l) auswahl.push(...l); }
      auswahl.push(...this.ohneWort);
      auswahl.sort((a, b) => b.gewicht - a.gewicht);
      for (const m of auswahl) {
        const t = m.probe.exec(innen);
        if (!t) continue;
        const werte = new Map<number, string>();
        let fremd = false;
        // Auch Eingesetztes kann Text von uns sein („vor {0}“ mit „3 Tagen“)
        m.nummern.forEach((n, i) => { const w = t[i + 1], neuW = tiefe < 3 && w ? this.text(w, tiefe + 1) : null; if (neuW === null && /\p{L}{4}/u.test(w)) fremd = true; werte.set(n, neuW ?? zahlenUmstellen(w)); });
        // „Rig mit Sitz und Halter“ hat jemand geschrieben: Schwache Muster gelten nur, wenn wir auch den Rest kennen
        if (m.schwach && fremd && tiefe === 0) continue;
        neu = m.ziel.replace(/\{(\d+)\}/g, (_, n: string) => werte.get(Number(n)) ?? "");
        break;
      }
    }
    if (neu === null) { const z = zahlenUmstellen(innen); if (z !== innen) neu = z; }
    if (neu !== null) neu = `${/^\s*/.exec(roh)![0]}${neu}${/\s*$/.exec(roh)![0]}`;
    if (neu === roh) neu = null;
    if (this.gemerkt.size > 6000) this.gemerkt.clear();
    this.gemerkt.set(roh, neu);
    return neu;
  }
}

// ---------------------------------------------------------------- Anwenden auf die Seite
const uebersetzer = new Uebersetzer();
let laeuft = false;
/** zuletzt von uns geschriebene Texte: daran erkennen wir eigene Änderungen */
const unsere = new WeakMap<Node, string>();
const DEUTSCH = /[äöüÄÖÜß]|\b(?:der|die|das|und|oder|nicht|kein|keine|mit|von|für|auf|ist|sind|wird|werden|hat|haben|du|dein|deine|noch|nur|auch|alle|bitte|gerade|nach|ohne)\b/;
/** nur zum Prüfen (tests/web/sprache-pruefung.js): Texte, die deutsch geblieben sind */
export const offen = new Set<string>();

function knoten(n: Text): void {
  const roh = n.data;
  if (!roh.trim() || unsere.get(n) === roh) return;
  const eltern = n.parentElement;
  if (!eltern || eltern.closest(NUTZERTEXT)) return;
  const neu = uebersetzer.text(roh);
  if (neu === null) { if (DEUTSCH.test(roh) && offen.size < 3000) offen.add(glatt(roh)); return; }
  // Eine Auswahl ohne eigenen Wert meldet ihren Text: den deutschen festhalten, sonst käme Englisch in die Datenbank
  if (eltern instanceof HTMLOptionElement && !eltern.hasAttribute("value")) eltern.setAttribute("value", glatt(roh));
  unsere.set(n, neu);
  n.data = neu;
}
function merkmale(e: Element): void {
  for (const m of MERKMALE) {
    const roh = e.getAttribute(m);
    if (!roh) continue;
    const neu = uebersetzer.text(roh);
    if (neu !== null) e.setAttribute(m, neu);
    else if (DEUTSCH.test(roh) && offen.size < 3000 && !e.closest("[translate='no']")) offen.add(glatt(roh));
  }
  if (e instanceof HTMLInputElement && /^(?:button|submit|reset)$/.test(e.type)) { const neu = uebersetzer.text(e.value); if (neu !== null) e.value = neu; }
}
function baum(wurzel: Node): void {
  if (wurzel.nodeType === Node.TEXT_NODE) { knoten(wurzel as Text); return; }
  if (wurzel.nodeType !== Node.ELEMENT_NODE) return;
  const e = wurzel as Element;
  merkmale(e);
  const gang = document.createTreeWalker(e, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = gang.nextNode(); n; n = gang.nextNode()) n.nodeType === Node.TEXT_NODE ? knoten(n as Text) : merkmale(n as Element);
}

/** Ein einzelner Text, z. B. für gezeichnete Schrift. Deutsch: unverändert */
export const t = (s: string): string => (laeuft ? uebersetzer.text(s) ?? s : s);

/** Name eines Begriffs im Nachschlagewerk: eigene Ablage, weil dasselbe Wort anderswo ein Knopf sein kann („Blockieren“) */
export const begriffsName = (b: { id: string; begriff: string }): string => (laeuft ? uebersetzer.eintrag(b.id) ?? b.begriff : b.begriff);
let melden = () => {};
/** Erfüllt, sobald die Übersetzung steht (oder nicht geladen werden konnte). Auf Deutsch nie */
export const uebersetzungDa = new Promise<void>((ja) => { melden = ja; });

/** Gewählte Sprache; die App gibt sie ihren eingebetteten Seiten vor */
export function sprache(): Sprache {
  const w = globalThis as unknown as { gsraAppSprache?: string };
  let s: string | null = typeof w.gsraAppSprache === "string" ? w.gsraAppSprache : null;
  if (!s) try { s = localStorage.getItem(SPRACHE_SCHLUESSEL); } catch { /* gesperrt: Deutsch */ }
  return s === "en" ? "en" : "de";
}
export function spracheMerken(s: Sprache): void {
  try { localStorage.setItem(SPRACHE_SCHLUESSEL, s); } catch { /* gilt dann nur bis zum Neuladen */ }
}

/** Wörter holen und die Seite übersetzen. Scheitert das Laden, bleibt alles deutsch und bedienbar */
export async function uebersetzen(laden: () => Promise<Woerter[]>): Promise<void> {
  const ende = () => { document.documentElement.classList.remove("sprache-laedt"); melden(); };
  try {
    for (const w of await laden()) uebersetzer.dazu(w);
    laeuft = true;
    baum(document.documentElement);
    new MutationObserver((liste) => {
      for (const m of liste) {
        if (m.type === "childList") m.addedNodes.forEach(baum);
        else if (m.type === "characterData") knoten(m.target as Text);
        else merkmale(m.target as Element);
      }
    }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: [...MERKMALE] });
  } catch (f) { console.warn("Übersetzung nicht geladen:", f); }
  ende();
}
/** Weitere Wörter nachladen (z. B. das Nachschlagewerk) */
export function woerterDazu(w: Woerter): void { uebersetzer.dazu(w); if (laeuft) baum(document.body); }
