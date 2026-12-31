// Nachrichtentext im Messenger anzeigen (SQL 079): Links, *fett*, _kursiv_, ~durchgestrichen~, `Code`, ||Spoiler||,
// Zitate („> …“), Listen („- …“, „1. …“) und Erwähnungen (@Name). Es entstehen nur Elemente und Textknoten – was jemand tippt, wird nie als HTML gelesen.
// Zeichen mitten im Wort bleiben, wie sie sind (setup_datei_v2, 3*4*5).

import { textMitLinks } from "./links";

export interface Erwaehnt { name: string; id: string | null; ich: boolean }

const ADRESSE = /(?:https?:\/\/|www\.)[^\s<>"'`]+/iy;
const WORT = /[\p{L}\p{N}]/u;
const ARTEN: Record<string, "strong" | "em" | "s"> = { "*": "strong", _: "em", "~": "s" };

function klartext(el: HTMLElement, text: string): void {
  text.split("\n").forEach((teil, i) => {
    if (i > 0) el.append(document.createElement("br"));
    if (teil) el.append(document.createTextNode(teil));
  });
}

/** Stelle des schließenden Zeichens in derselben Zeile – davor kein Leerzeichen, danach kein Buchstabe */
function ende(text: string, von: number, zeichen: string): number {
  const zeile = text.indexOf("\n", von), bis = zeile < 0 ? text.length : zeile;
  for (let i = text.indexOf(zeichen, von); i >= 0 && i < bis; i = text.indexOf(zeichen, i + 1)) {
    if (i > von && !/\s/.test(text[i - 1]) && !WORT.test(text[i + zeichen.length] ?? "")) return i;
  }
  return -1;
}

function spoiler(inhalt: string, namen: Erwaehnt[], tiefe: number): HTMLElement {
  const s = document.createElement("span");
  s.className = "chat-spoiler";
  s.tabIndex = 0;
  s.setAttribute("role", "button");
  s.setAttribute("aria-label", "Verdeckter Text – antippen zum Anzeigen");
  s.title = "Verdeckt – antippen zum Anzeigen";
  const innen = document.createElement("span");
  innen.setAttribute("aria-hidden", "true");
  schreiben(innen, inhalt, namen, tiefe);
  s.append(innen);
  const zeigen = (e: Event) => {
    if (s.classList.contains("offen")) return;
    e.preventDefault();
    e.stopPropagation();
    s.classList.add("offen");
    s.removeAttribute("role");
    s.removeAttribute("aria-label");
    s.removeAttribute("title");
    s.tabIndex = -1;
    innen.removeAttribute("aria-hidden");
  };
  s.addEventListener("click", zeigen, true); // vor einem Link darin
  s.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") zeigen(e); });
  return s;
}

function schreiben(el: HTMLElement, text: string, namen: Erwaehnt[], tiefe: number): void {
  let offen = 0, i = 0;
  const raus = (bis: number) => { if (bis > offen) klartext(el, text.slice(offen, bis)); };
  while (i < text.length) {
    const z = text[i], davor = text[i - 1] ?? "";
    const wortgrenze = !WORT.test(davor);
    if (wortgrenze && (z === "h" || z === "H" || z === "w" || z === "W")) {
      ADRESSE.lastIndex = i;
      const treffer = ADRESSE.exec(text);
      if (treffer) {
        raus(i);
        const link = document.createElement("span");
        textMitLinks(link, treffer[0]);
        el.append(...link.childNodes);
        i = offen = i + treffer[0].length;
        continue;
      }
    }
    if (z === "`") {
      const drei = text.startsWith("```", i), zeichen = drei ? "```" : "`", von = i + zeichen.length;
      const zu = text.indexOf(zeichen, von), inhalt = zu < 0 ? "" : text.slice(von, zu);
      if (inhalt.trim() && (drei || !inhalt.includes("\n"))) {
        raus(i);
        const code = document.createElement("code");
        code.className = drei ? "chat-code chat-code-block" : "chat-code";
        code.textContent = drei ? inhalt.replace(/^\n|\n$/g, "") : inhalt;
        el.append(code);
        i = offen = zu + zeichen.length;
        continue;
      }
    }
    if (z === "@" && wortgrenze && namen.length) {
      const rest = text.slice(i + 1).toLowerCase();
      const wer = namen.find((n) => rest.startsWith(n.name.toLowerCase()) && !WORT.test(text[i + 1 + n.name.length] ?? ""));
      if (wer) {
        raus(i);
        const s = document.createElement("span");
        s.className = `chat-erwaehnung${wer.ich ? " ich" : ""}`;
        s.textContent = `@${wer.name}`;
        if (wer.id) s.dataset.person = wer.id;
        el.append(s);
        i = offen = i + 1 + wer.name.length;
        continue;
      }
    }
    const paar = text.startsWith("||", i) ? "||" : z in ARTEN ? (text[i + 1] === z ? z + z : z) : ""; // auch **fett** und ~~weg~~
    if (paar && tiefe < 4 && wortgrenze && /\S/.test(text[i + paar.length] ?? "") && text[i + paar.length] !== z) {
      const zu = ende(text, i + paar.length, paar);
      if (zu > 0) {
        raus(i);
        const inhalt = text.slice(i + paar.length, zu);
        if (paar === "||") el.append(spoiler(inhalt, namen, tiefe + 1));
        else {
          const teil = document.createElement(ARTEN[z]);
          schreiben(teil, inhalt, namen, tiefe + 1);
          el.append(teil);
        }
        i = offen = zu + paar.length;
        continue;
      }
    }
    i++;
  }
  raus(text.length);
}

/** Zeilen, die zusammen ein Zitat oder eine Liste sind; alles andere bleibt laufender Text (auch in Codeblöcken) */
const BLOCK = /^(?:(> ?)|([-•] )|(\d{1,3})[.)] )(?=\S)/;
function bloecke(el: HTMLElement, text: string, namen: Erwaehnt[]): void {
  const zeilen = text.split("\n");
  let offen: string[] = [], imCode = false;
  const raus = () => { if (offen.some((z) => z) || (offen.length && !el.childNodes.length)) schreiben(el, offen.join("\n"), namen, 0); offen = []; };
  for (let i = 0; i < zeilen.length; i++) {
    const t = imCode ? null : BLOCK.exec(zeilen[i]);
    if (!t) {
      if ((zeilen[i].split("```").length - 1) % 2) imCode = !imCode;
      offen.push(zeilen[i]);
      continue;
    }
    raus();
    const art = t[1] ? 1 : t[2] ? 2 : 3, kasten = document.createElement(art === 1 ? "blockquote" : art === 2 ? "ul" : "ol");
    kasten.className = art === 1 ? "chat-zitat" : "chat-liste";
    if (art === 3) (kasten as HTMLOListElement).start = Number(t[3]);
    const teile: string[] = [];
    for (let x: RegExpExecArray | null = t; x && x[art]; x = BLOCK.exec(zeilen[++i] ?? "")) teile.push(zeilen[i].slice(x[0].length));
    i--;
    if (art === 1) schreiben(kasten, teile.join("\n"), namen, 0);
    else for (const teil of teile) { const li = document.createElement("li"); schreiben(li, teil, namen, 0); kasten.append(li); }
    el.append(kasten);
  }
  raus();
}

/** Text anzeigen; „namen“: wer in dieser Nachricht wirklich erwähnt ist */
export function chatText(el: HTMLElement, text: string, namen: Erwaehnt[] = []): void {
  el.replaceChildren();
  bloecke(el, text, [...namen].filter((n) => n.name).sort((a, b) => b.name.length - a.name.length));
}

/** Ohne Formatzeichen, für einzeilige Vorschauen (Angepinntes, Chatliste) */
export function ohneFormat(text: string): string {
  text = text.replace(/^(?:> ?|[-•] )(?=\S)/gm, "");
  if (!/[*_~|`]/.test(text)) return text.replace(/\s+/g, " ").trim();
  const kasten = document.createElement("div");
  const t = text.replace(/\|\|[^\n]+?\|\|/g, "▒▒▒").replace(/\n/g, " ");
  chatText(kasten, t);
  return (kasten.textContent || "").replace(/\s+/g, " ").trim();
}

(window as any).gsraChatText = chatText;
(window as any).gsraOhneFormat = ohneFormat;
