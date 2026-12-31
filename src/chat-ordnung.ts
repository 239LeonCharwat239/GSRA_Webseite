// Messenger: Ordnung in der Chatliste (angeheftet, archiviert, eigene Ordner), Notizen an mich, Darstellung je Gerät,
// Übersicht der Tastenkürzel und „Chat als Text sichern“. messenger.js fragt über window.gsraOrdnung nach.
// Angeheftet, Archiv und Ordner liegen auf dem Gerät und werden sparsam abgeglichen (src/chat-ablage.ts, SQL 085).

import { kann085, ordnen, ordnung, type Ordner } from "./chat-ablage";
import { auswahlFeld, db, el, fenster, holen, kleinerKnopf, knopf, lage, messenger, schalter, symbol, textFeld, toast, w } from "./gruppen-fenster";

export interface Chat { id: string; title: string | null; user1_id: string; user2_id: string; is_public?: boolean; unread?: boolean; fremdAm?: number; erwaehnt?: boolean; stumm_bis?: string | null }

export const istNotizen = (c: Chat | null | undefined): boolean => Boolean(c && c.title === null && c.user1_id === c.user2_id);
export const chatTitel = (id: string): string => messenger().chats?.().find((c: any) => c.id === id)?.titel ?? (messenger().istForum?.(id) ? "GSRA Community Forum" : "Chat");
const OBEN_HOECHSTENS = 5, ORDNER_HOECHSTENS = 8;

// ---------------------------------------------------------------------------------------------------------------------
// Notizen
// ---------------------------------------------------------------------------------------------------------------------
export const notizenChat = (): Chat | undefined => (messenger().alle?.() ?? []).find(istNotizen);
/** Nummer des Notizen-Chats; beim ersten Mal legt ihn die Datenbank an */
export async function notizenNummer(): Promise<string | null> {
  const da = notizenChat();
  if (da) return da.id;
  const neu = await holen<string>("notizen_chat", {});
  if (!neu?.data) return null;
  await w.loadUserChats?.();
  return neu.data;
}
async function notizenOeffnen(): Promise<void> {
  w.hideNewChatPanel?.();
  const id = await notizenNummer();
  if (id) messenger().chatOeffnen?.(id);
}

// ---------------------------------------------------------------------------------------------------------------------
// Anheften, Archiv, Ordner
// ---------------------------------------------------------------------------------------------------------------------
const istOben = (id: string) => ordnung.oben.includes(id);
/** Archiviert, bis etwas Neues kommt – stumme Chats bleiben auch dann im Archiv */
const istArchiviert = (c: Chat) => {
  const seit = ordnung.archiv[c.id];
  return seit !== undefined && ((c.fremdAm ?? 0) <= seit || (Boolean(w.gsraChatExtras?.istStumm(c)) && !c.erwaehnt));
};
function anheften(id: string): void {
  if (!istOben(id) && ordnung.oben.length >= OBEN_HOECHSTENS) return toast(`Du kannst höchstens ${OBEN_HOECHSTENS} Chats oben anheften.`, "info");
  ordnen((o) => { o.oben = istOben(id) ? o.oben.filter((x) => x !== id) : [id, ...o.oben]; delete o.archiv[id]; });
}
function archivieren(c: Chat): void {
  const weg = istArchiviert(c);
  ordnen((o) => { if (weg) delete o.archiv[c.id]; else { o.archiv[c.id] = Math.max(c.fremdAm ?? 0, Date.now()); o.oben = o.oben.filter((x) => x !== c.id); } });
  toast(weg ? "Der Chat ist wieder in der Liste." : "Archiviert. Bei einer neuen Nachricht kommt der Chat von selbst zurück.", "success");
}

/** Gehört der Chat in die gerade gewählte Ansicht? null = messenger.js entscheidet wie bisher */
function passt(c: Chat, filter: string, sucht: boolean): boolean | null {
  if (sucht) return true;
  if (filter === "archiv") return istArchiviert(c);
  if (istArchiviert(c)) return false;
  if (filter.startsWith("ordner:")) return Boolean(ordnung.ordner.find((o) => o.id === filter.slice(7))?.chats.includes(c.id));
  return null;
}
function sortiert(liste: Chat[]): Chat[] {
  const platz = (c: Chat) => { const i = ordnung.oben.indexOf(c.id); return i < 0 ? 99 : i; };
  return ordnung.oben.length ? [...liste].sort((a, b) => platz(a) - platz(b)) : liste; // sonst Reihenfolge wie gehabt
}
/** Zeilen über der Liste: „Archiviert“ bzw. im Archiv der Weg zurück */
function kopf(filter: string, sucht: boolean): HTMLElement[] {
  if (sucht) return [];
  const zeile = (icon: string, text: string, zahl: string, ziel: string) => {
    const b = el("button", "or-archiv");
    b.type = "button";
    b.append(symbol(icon), el("span", "", text));
    if (zahl) b.append(el("small", "", zahl));
    b.addEventListener("click", () => w.filterSetzen(ziel));
    return b;
  };
  if (filter === "archiv") return [zeile("fa-arrow-left", "Archivierte Chats", "", "all")];
  const n = filter === "all" ? (messenger().alle?.() ?? []).filter(istArchiviert).length : 0;
  return n ? [zeile("fa-box-archive", "Archiviert", String(n), "archiv")] : [];
}

/** Eigene Ordner als Zeile unter den Filtern; gibt es keine, ist auch die Zeile nicht da */
function ordnerZeile(): void {
  const pillen = document.querySelector(".wa-filter-pills");
  if (!pillen) return;
  let zeile = document.getElementById("ordnerZeile");
  if (!ordnung.ordner.length) { zeile?.remove(); if (String(messenger().filter?.()).startsWith("ordner:")) w.filterSetzen("all"); return; }
  if (!zeile) { zeile = el("div", "or-ordner"); zeile.id = "ordnerZeile"; zeile.setAttribute("role", "group"); zeile.setAttribute("aria-label", "Eigene Ordner"); pillen.after(zeile); }
  const filter = messenger().filter?.();
  zeile.replaceChildren(...ordnung.ordner.map((o) => {
    const an = filter === `ordner:${o.id}`, neu = (messenger().alle?.() ?? []).some((c: Chat) => c.unread && o.chats.includes(c.id)), b = el("button", an ? "aktiv" : "");
    b.type = "button";
    b.setAttribute("aria-pressed", String(an));
    b.append(symbol("fa-folder"), el("span", "", o.name));
    if (neu) { const p = el("i", "kn-punkt"); p.title = "Neue Nachrichten"; b.append(p); }
    b.addEventListener("click", () => w.filterSetzen(an ? "all" : `ordner:${o.id}`));
    b.addEventListener("contextmenu", (e) => { e.preventDefault(); ordnerBearbeiten(o); });
    return b;
  }));
}

function ordnerBearbeiten(vorhanden: Ordner | null, gleichMit?: string): void {
  const { box, zu } = fenster(vorhanden ? "Ordner bearbeiten" : "Neuer Ordner", "fa-folder"), name = textFeld("Name, z. B. Team", 24, vorhanden?.name ?? "");
  const liste = el("div", "gsra-people-list"), gewaehlt = new Set(vorhanden?.chats ?? (gleichMit ? [gleichMit] : []));
  for (const c of (messenger().chats?.() ?? []) as { id: string; titel: string; bild: string | null; icon: string }[]) {
    const zeile: HTMLElement = w.createPersonRow(c.titel, { icon: c.icon, avatarUrl: c.bild }), haken = el("span", "wl-haken");
    haken.append(symbol("fa-check"));
    zeile.append(haken);
    zeile.tabIndex = 0;
    zeile.setAttribute("role", "checkbox");
    const malen = () => { zeile.classList.toggle("wl-an", gewaehlt.has(c.id)); zeile.setAttribute("aria-checked", String(gewaehlt.has(c.id))); };
    const klick = () => { if (!gewaehlt.delete(c.id)) gewaehlt.add(c.id); malen(); };
    zeile.addEventListener("click", klick);
    zeile.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); klick(); } });
    malen();
    liste.append(zeile);
  }
  const unten = el("div", "gsra-dialog-actions");
  if (vorhanden) unten.append(knopf("Ordner löschen", "secondary", () => { ordnen((o) => { o.ordner = o.ordner.filter((x) => x.id !== vorhanden.id); }); zu(); toast("Ordner gelöscht. Die Chats bleiben.", "success"); }));
  unten.append(knopf("Speichern", "primary", () => {
    const n = name.value.trim();
    if (!n) { name.classList.add("invalid"); return name.focus(); }
    ordnen((o) => {
      const da = o.ordner.find((x) => x.id === vorhanden?.id);
      if (da) Object.assign(da, { name: n, chats: [...gewaehlt] }); else o.ordner.push({ id: crypto.randomUUID(), name: n, chats: [...gewaehlt] });
    });
    zu();
  }));
  box.append(name, el("p", "gr-hinweis", "Welche Chats sollen in den Ordner?"), liste, unten);
  name.focus();
}
function inOrdner(c: Chat): void {
  if (!ordnung.ordner.length) return ordnerBearbeiten(null, c.id);
  const { box, zu } = fenster("In einen Ordner legen", "fa-folder");
  for (const o of ordnung.ordner) {
    const s = schalter(o.name, "", o.chats.includes(c.id), true, `ordner-${o.id}`);
    s.feld.addEventListener("change", () => ordnen((x) => { const da = x.ordner.find((y) => y.id === o.id); if (da) da.chats = s.feld.checked ? [...da.chats, c.id] : da.chats.filter((y) => y !== c.id); }));
    box.append(s.zeile);
  }
  const unten = el("div", "gsra-dialog-actions");
  if (ordnung.ordner.length < ORDNER_HOECHSTENS) unten.append(knopf("Neuer Ordner", "secondary", () => { zu(); ordnerBearbeiten(null, c.id); }));
  unten.append(knopf("Fertig", "primary", zu));
  box.append(unten);
}

// ---------------------------------------------------------------------------------------------------------------------
// Kleines Menü (Rechtsklick oder langes Drücken) – sieht aus wie das an einer Nachricht
// ---------------------------------------------------------------------------------------------------------------------
export interface Eintrag { icon: string; text: string; tun: () => void; rot?: boolean }
export function kleinesMenue(x: number, y: number, eintraege: Eintrag[], name: string): void {
  document.querySelectorAll(".msg-context-menu").forEach((m) => m.remove());
  const menue = el("div", "msg-context-menu"), kasten = el("div", "msg-context-box"), liste = el("div", "msg-context-list");
  liste.setAttribute("role", "menu");
  liste.setAttribute("aria-label", name);
  for (const e of eintraege) {
    const b = el("button", e.rot ? "danger" : "");
    b.type = "button";
    b.setAttribute("role", "menuitem");
    b.append(symbol(e.icon), e.text);
    b.addEventListener("click", () => { zu(); e.tun(); });
    liste.append(b);
  }
  kasten.append(liste);
  menue.append(kasten);
  const davor = document.activeElement as HTMLElement | null;
  const zu = () => { menue.remove(); document.removeEventListener("pointerdown", daneben, true); document.removeEventListener("keydown", taste, true); };
  const daneben = (e: Event) => { if (!menue.contains(e.target as Node)) zu(); };
  const taste = (e: KeyboardEvent) => {
    const knoepfe = [...liste.querySelectorAll("button")], i = knoepfe.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "Escape") { zu(); davor?.focus(); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") knoepfe[(i + (e.key === "ArrowDown" ? 1 : knoepfe.length - 1)) % knoepfe.length].focus();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  document.body.append(menue);
  menue.style.left = `${Math.max(8, Math.min(x, document.documentElement.clientWidth - menue.offsetWidth - 8))}px`;
  menue.style.top = `${Math.max(8, Math.min(y, innerHeight - menue.offsetHeight - 8))}px`;
  document.addEventListener("pointerdown", daneben, true);
  document.addEventListener("keydown", taste, true);
  liste.querySelector("button")?.focus({ preventScroll: true });
}

/** Rechtsklick und langes Drücken. Nicht jedes Handy meldet das lange Drücken selbst als „contextmenu“, darum läuft eine Uhr mit */
export function langDruecken(ziel: HTMLElement, oeffnen: (x: number, y: number) => void): void {
  let uhr = 0, x = 0, y = 0, offen = false;
  const halt = () => { clearTimeout(uhr); uhr = 0; };
  ziel.addEventListener("touchstart", (e) => {
    halt();
    offen = false;
    x = e.touches[0].clientX;
    y = e.touches[0].clientY;
    if (e.touches.length === 1) uhr = window.setTimeout(() => { uhr = 0; offen = true; oeffnen(x, y); }, 480);
  }, { passive: true });
  ziel.addEventListener("touchmove", (e) => { if (Math.hypot(e.touches[0].clientX - x, e.touches[0].clientY - y) > 10) halt(); }, { passive: true });
  ziel.addEventListener("touchcancel", halt);
  ziel.addEventListener("touchend", (e) => { halt(); if (offen) e.preventDefault(); offen = false; }); // sonst folgt noch ein Klick
  ziel.addEventListener("contextmenu", (e) => { e.preventDefault(); if (offen) return; if (uhr) offen = true; halt(); oeffnen(e.clientX, e.clientY); });
}

function eintraege(c: Chat): Eintrag[] {
  const notizen = istNotizen(c), stumm = w.gsraChatExtras?.istStumm(c), neu = () => w.renderChatsList?.();
  return [
    { icon: "fa-thumbtack", text: istOben(c.id) ? "Nicht mehr oben anheften" : "Oben anheften", tun: () => anheften(c.id) },
    { icon: "fa-star", text: messenger().favorit?.(c.id) ? "Aus Favoriten entfernen" : "Zu Favoriten hinzufügen", tun: () => w.toggleFavorite?.(c.id) },
    ...(notizen || !("kanal_stand" in c) ? [] : [{ icon: stumm ? "fa-bell" : "fa-bell-slash", text: w.gsraChatExtras.stummText(c), tun: async () => { if (await w.gsraChatExtras.stummschalten(c)) { w.updateGlobalUnreadState?.(); neu(); } } }]),
    { icon: "fa-folder", text: "In einen Ordner legen", tun: () => inOrdner(c) },
    { icon: "fa-box-archive", text: istArchiviert(c) ? "Aus dem Archiv holen" : "Archivieren", tun: () => archivieren(c) },
  ];
}
/** Eintrag der Chatliste: Nadel und Menü */
function eintrag(item: HTMLElement, c: Chat): void {
  if (istOben(c.id)) { const n = symbol("fa-thumbtack"); n.classList.add("or-nadel"); n.title = "Oben angeheftet"; item.querySelector(".wa-chat-name")?.after(n); }
  langDruecken(item, (x, y) => kleinesMenue(x, y, eintraege(c), "Chat ordnen"));
}

// ---------------------------------------------------------------------------------------------------------------------
// Darstellung: gilt für dieses Gerät
// ---------------------------------------------------------------------------------------------------------------------
interface Aussehen { schrift: string; grund: string; enter: boolean; herz: string }
const FELD = "gsra_chat_aussehen", SCHRIFT: [string, string][] = [["13", "Klein"], ["14", "Normal"], ["16", "Groß"], ["18", "Sehr groß"]];
const GRUND: [string, string][] = [["", "Standard"], ["ruhig", "Einfarbig"], ["karo", "Zielflagge"], ["linien", "Fahrbahn"]];
const LIEBLING = ["👍", "❤️", "😂", "🏁", "🔥", "🙏"];
export function aussehen(): Aussehen {
  let x: any = null;
  try { x = JSON.parse(localStorage.getItem(FELD) ?? "null"); } catch { /* gesperrt: Standard */ }
  return { schrift: SCHRIFT.some(([s]) => s === x?.schrift) ? x.schrift : "14", grund: GRUND.some(([g]) => g === x?.grund) ? x.grund : "", enter: x?.enter !== false, herz: LIEBLING.includes(x?.herz) ? x.herz : "👍" };
}
function anwenden(): void {
  const a = aussehen(), verlauf = document.getElementById("chatMessages");
  verlauf?.style.setProperty("--chat-schrift", `${a.schrift}px`);
  if (verlauf) { if (a.grund) verlauf.dataset.grund = a.grund; else delete verlauf.dataset.grund; }
}
function aendern(teil: Partial<Aussehen>): void {
  try { localStorage.setItem(FELD, JSON.stringify({ ...aussehen(), ...teil })); } catch { toast("Dein Browser erlaubt das Speichern gerade nicht.", "error"); }
  anwenden();
}

const KUERZEL: [string, string][] = [
  ["Enter", "Senden"], ["Umschalt + Enter", "Neue Zeile, Listen gehen weiter"], ["Pfeil nach oben", "Letzte eigene Nachricht bearbeiten"], ["Esc", "Antwort oder Bearbeiten abbrechen"],
  ["Strg + B", "Fett"], ["Strg + I", "Kursiv"], ["Strg + Umschalt + X", "Durchgestrichen"], ["Strg + E", "Code"],
  [":wort", "Emoji vorschlagen, z. B. :daumen"], ["@Name", "Jemanden in der Gruppe erwähnen"], ["Strg + V", "Bild aus der Zwischenablage einfügen"], ["Strg + F", "Im offenen Chat suchen"],
];
function einstellungen(seite: "aussehen" | "ordner" | "kuerzel" = "aussehen"): void {
  const { box, zu } = fenster("Messenger einstellen", "fa-sliders"), reiter = el("div", "gr-reiter"), inhalt = el("div");
  const seiten = [["aussehen", "Darstellung"], ["ordner", "Ordner"], ["kuerzel", "Tasten"]] as const;
  const zeigen = (s: typeof seite) => {
    reiter.querySelectorAll("button").forEach((b, i) => { b.classList.toggle("aktiv", seiten[i][0] === s); b.setAttribute("aria-pressed", String(seiten[i][0] === s)); });
    inhalt.replaceChildren();
    if (s === "aussehen") {
      const a = aussehen(), schrift = auswahlFeld("Schriftgröße im Chat", "", SCHRIFT, a.schrift), grund = auswahlFeld("Hintergrund im Chat", "", GRUND, a.grund);
      const herz = auswahlFeld("Doppelklick auf eine Nachricht", "Reagiert sofort mit deinem Lieblings-Emoji.", LIEBLING.map((x) => [x, x]), a.herz), enter = schalter("Mit Enter senden", "Ausgeschaltet macht Enter eine neue Zeile, gesendet wird mit Strg + Enter.", a.enter, true, "enter");
      schrift.wahl.addEventListener("change", () => aendern({ schrift: schrift.wahl.value }));
      grund.wahl.addEventListener("change", () => aendern({ grund: grund.wahl.value }));
      herz.wahl.addEventListener("change", () => aendern({ herz: herz.wahl.value }));
      enter.feld.addEventListener("change", () => aendern({ enter: enter.feld.checked }));
      inhalt.append(schrift.feld, grund.feld, herz.feld, enter.zeile, el("p", "gr-hinweis", "Diese Einstellungen gelten nur für dieses Gerät."));
    } else if (s === "ordner") {
      for (const o of ordnung.ordner) {
        const zeile = el("div", "gr-rolle"), text = el("div", "gr-rolle-name");
        text.append(el("strong", "", o.name), el("small", "", o.chats.length === 1 ? "1 Chat" : `${o.chats.length} Chats`));
        zeile.append(symbol("fa-folder"), text, kleinerKnopf("fa-pen", "Bearbeiten", o.name, true, () => { zu(); ordnerBearbeiten(o); }));
        inhalt.append(zeile);
      }
      if (!ordnung.ordner.length) inhalt.append(el("p", "gr-hinweis", "Mit Ordnern sortierst du deine Chats, zum Beispiel nach Team, Liga oder Freunden. Sie stehen dann unter den Filtern."));
      if (ordnung.ordner.length < ORDNER_HOECHSTENS) { const u = el("div", "gsra-dialog-actions"); u.append(knopf("Neuer Ordner", "primary", () => { zu(); ordnerBearbeiten(null); })); inhalt.append(u); }
    } else {
      const liste = el("dl", "or-tasten");
      for (const [taste, was] of KUERZEL) liste.append(el("dt", "", taste), el("dd", "", was));
      inhalt.append(liste);
    }
  };
  for (const [id, text] of seiten) { const b = el("button", "", text); b.type = "button"; b.addEventListener("click", () => zeigen(id)); reiter.append(b); }
  box.append(reiter, inhalt);
  zeigen(seite);
}

// ---------------------------------------------------------------------------------------------------------------------
// Chat als Text sichern
// ---------------------------------------------------------------------------------------------------------------------
const SICHERN_HOECHSTENS = 5000, SEITE = 1000;
async function sichern(chat: Chat): Promise<void> {
  const name = istNotizen(chat) ? "Notizen" : chatTitel(chat.id), kanal = lage().kanal;
  toast("Der Chat wird zusammengestellt …", "info");
  const alle: any[] = [];
  for (let vor: string | null = null; alle.length < SICHERN_HOECHSTENS;) {
    let frage = db().from("messages").select("id, created_at, sender_id, text, image_url, audio_url, transcript, file_name").eq("chat_id", chat.id);
    if (w.gsraKanaele && lage().chatId === chat.id) frage = w.gsraKanaele.filter(frage, chat.id);
    if (vor) frage = frage.lt("created_at", vor);
    const { data, error } = await frage.order("created_at", { ascending: false }).limit(SEITE);
    if (error) return toast("Der Chat konnte nicht gesichert werden. Bitte versuche es später noch einmal.", "error");
    alle.push(...data);
    if (data.length < SEITE) break;
    vor = data[data.length - 1].created_at;
  }
  if (!alle.length) return toast("In diesem Chat steht noch nichts.", "info");
  await w.fetchProfiles?.([...new Set(alle.map((m) => m.sender_id).filter(Boolean))]);
  const zeilen = alle.reverse().map((m) => {
    const anhang = [m.image_url && "[Foto oder Video]", m.audio_url && "[Sprachnachricht]", m.file_name && `[Datei: ${m.file_name}]`].filter(Boolean).join(" "), text = m.audio_url ? m.transcript || "" : m.text === "[Medien]" ? "" : m.text || "";
    return `[${new Date(m.created_at).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })}] ${messenger().name?.(m.sender_id) ?? "Fahrer"}: ${[anhang, text].filter(Boolean).join(" ")}`;
  });
  const kopfzeile = `${name}${kanal ? ` – ${w.gsraKanaele?.name?.(kanal) ?? "Kanal"}` : ""}\nGesichert am ${new Date().toLocaleString("de-DE")}${alle.length >= SICHERN_HOECHSTENS ? ` – die letzten ${SICHERN_HOECHSTENS} Nachrichten` : ""}\n\n`;
  const a = el("a");
  a.href = URL.createObjectURL(new Blob(["\uFEFF", kopfzeile, zeilen.join("\r\n"), "\r\n"], { type: "text/plain;charset=utf-8" }));
  a.download = `${name.replace(/[^\p{L}\p{N} _-]/gu, "").trim().slice(0, 40) || "Chat"} ${new Date().toLocaleDateString("sv-SE")}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  toast(alle.length === 1 ? "1 Nachricht gesichert." : `${alle.length.toLocaleString("de-DE")} Nachrichten gesichert.`, "success");
}

/** Zeilen im Info-Fenster des Chats: [Symbol, Text, Funktion, hervorgehoben] */
function infoZeilen(c: Chat): [string, string, () => void, boolean][] {
  const neu = (f: () => void) => () => { f(); w.renderChatInfo?.(); };
  return [
    ["fa-thumbtack", istOben(c.id) ? "Nicht mehr oben anheften" : "Oben anheften", neu(() => anheften(c.id)), istOben(c.id)],
    ["fa-folder", "In einen Ordner legen", () => inOrdner(c), ordnung.ordner.some((o) => o.chats.includes(c.id))],
    ["fa-box-archive", istArchiviert(c) ? "Aus dem Archiv holen" : "Archivieren", neu(() => archivieren(c)), istArchiviert(c)],
    ["fa-file-lines", "Als Text sichern", () => void sichern(c), false],
  ];
}

w.gsraOrdnung = { passt, sortiert, kopf, eintrag, infoZeilen, ordnerZeile, einstellungen, notizenOeffnen, kannNotizen: () => kann085() || Boolean(notizenChat()), notizenNummer, aussehen };
document.addEventListener("gsra:ordnung", () => { ordnerZeile(); w.renderChatsList?.(); });
anwenden();
