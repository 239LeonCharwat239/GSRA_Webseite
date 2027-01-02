// Kanäle in Gruppen und angepinnte Nachrichten (SQL 079). messenger.js benutzt window.gsraKanaele.
//  * „Allgemein“ ist der Hauptkanal (channel_id leer) – ihn hat jede Gruppe. Weitere Kanäle legt an, wer das Recht dazu hat.
//  * Wer welchen Kanal sehen, lesen oder beschreiben darf, entscheidet die Datenbank. Verborgene Kanäle kommen gar nicht erst an.
//  * Fehlt SQL 079 noch, bleibt alles wie vorher: keine Leiste, keine Filter, keine neuen Menüpunkte.

import { db, el, fehlt, fenster, kleinerKnopf, rufen, symbol, toast, w, zeit } from "./gruppen-fenster";
import { ohneFormat } from "./chat-text";

export interface Kanal {
  id: string; name: string; thema: string | null; art: string; langsam: number | null; stufe: number; alle: number | null; pins: number;
  neu_am: string | null; gelesen_am: string | null; erwaehnt: boolean; rechte: { rolle: string | null; stufe: number }[] | null;
}
interface Haupt { pins: number; neu_am: string | null; gelesen_am: string | null; erwaehnt: boolean }
interface KanalStand { kanaele: Kanal[] | null; haupt: Haupt | null }
interface Chat { id: string; title: string | null; user1_id: string; user2_id: string; kanal_stand?: string | null; pins?: number; erwaehnt?: boolean }
interface Nachricht { id: string; chat_id: string; channel_id?: string | null; sender_id: string | null; created_at: string; text: string | null; erwaehnt?: string[] | null; rollen_erwaehnt?: string[] | null; alle_erwaehnt?: boolean; system_art?: string | null; thema?: string | null }
interface Pin { id: string; sender_id: string | null; text: string | null; created_at: string; bild: boolean; ton: boolean; pinned_by: string | null; pinned_at: string }

/** Zuletzt bekannter Stand je Gruppe – damit die Leiste beim nächsten Öffnen sofort da ist */
const bekannt = new Map<string, KanalStand>();
let chat: Chat | null = null;
let kanalId: string | null = null;
let pins: { ort: string; darf: boolean; liste: Pin[] } | null = null;
let pinStelle = 0;

const zeitpunkt = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() || 0 : 0);
const messenger = () => w.gsraMessenger ?? {};
const ich = (): string => messenger().context?.().userId ?? "";
const istGruppe = (c: Chat | null) => Boolean(c && c.title !== null && c.user1_id === c.user2_id);
const standJetzt = () => (chat ? bekannt.get(chat.id) ?? null : null);
const kanaele = () => standJetzt()?.kanaele ?? [];
const istRaum = (k: Pick<Kanal, "art"> | null | undefined) => k?.art === "sprache";
const hatRaeume = (chatId: string) => Boolean(bekannt.get(chatId)?.kanaele?.some(istRaum));
const kanalVon = (id: string | null) => kanaele().find((k) => k.id === id) ?? null;
const ort = () => `${chat?.id ?? ""}/${kanalId ?? ""}`;

const aktiv = (chatId: string | null) => (chat && chat.id === chatId ? kanalId : null);
/** Die Chatliste weiß es schon vor dem ersten Laden der Gruppe (kanal_stand) */
const hatKanaele = (chatId: string | null) => Boolean(chat && chat.id === chatId && (kanaele().length || kanalId || (!bekannt.has(chat.id) && chat.kanal_stand)));
/** Nur die Nachrichten des offenen Kanals; Chats ohne Kanäle bleiben ungefiltert */
const nurKanal = (abfrage: any, chatId: string) => (!hatKanaele(chatId) ? abfrage : kanalId ? abfrage.eq("channel_id", kanalId) : abfrage.is("channel_id", null));
/** Dazu: im Thema nur dessen Nachrichten, sonst nur, was in keinem steht (src/chat-themen.ts) */
const filter = (abfrage: any, chatId: string) => { const f = nurKanal(abfrage, chatId); return w.gsraThemen ? w.gsraThemen.filter(f, chatId) : f; };
const passt = (msg: Nachricht) => (msg.channel_id ?? null) === kanalId && (w.gsraThemen?.passt(msg) ?? true);

// ---------------------------------------------------------------------------------------------------------------------
// Öffnen, Stand übernehmen, wechseln
// ---------------------------------------------------------------------------------------------------------------------
/** Ein Chat wurde geöffnet: immer beim Hauptkanal beginnen */
function oeffnen(neu: Chat | null): void {
  chat = neu;
  document.dispatchEvent(new CustomEvent("gsra-chat-offen", { detail: neu }));
  kanalId = null;
  pins = null;
  leisteZeigen();
  void pinsLaden();
}

/** Der Stand der Gruppe ist da. true = der Verlauf muss neu geladen werden (die Gruppe hat jetzt erst Kanäle – oder keine mehr) */
function uebernehmen(chatId: string, stand: any): boolean {
  if (!stand || !("kanaele" in stand)) return false;
  const vorher = hatKanaele(chatId), neu: KanalStand = { kanaele: stand.kanaele, haupt: stand.haupt };
  bekannt.set(chatId, neu);
  if (!chat || chat.id !== chatId) return false;
  // Was gerade offen ist, gilt als gelesen – der Stand aus der Datenbank kann ein paar Sekunden älter sein
  gelesenMerken();
  let weg = false;
  if (kanalId && !kanalVon(kanalId)) {
    kanalId = null;
    weg = true;
    toast("Dieser Kanal ist nicht mehr verfügbar.", "info");
  }
  leisteZeigen();
  void pinsLaden();
  if (hatRaeume(chatId)) void w.gsraAnruf?.raeumeLaden?.();
  return weg || vorher !== hatKanaele(chatId);
}

async function wechseln(id: string | null): Promise<void> {
  if (!chat) return;
  if (kanalId === id) return w.gsraThemen?.schliessen(); // der offene Kanal: aus einem Thema zurück in den Verlauf
  messenger().kanalVerlassen?.();
  w.gsraThemen?.vergessen();
  kanalId = id;
  pins = null;
  gelesenMerken();
  leisteZeigen();
  void pinsLaden();
  await messenger().kanalGezeigt?.();
}

function gelesenMerken(): void {
  const s = standJetzt(), ziel = kanalId ? kanalVon(kanalId) : s?.haupt;
  if (!ziel || document.hidden) return;
  ziel.gelesen_am = new Date(Math.max(zeitpunkt(ziel.neu_am), zeitpunkt(ziel.gelesen_am), 1)).toISOString();
  ziel.erwaehnt = false;
}

const meintMich = (msg: Nachricht) => msg.sender_id !== ich() && (msg.alle_erwaehnt === true || (msg.erwaehnt ?? []).includes(ich()) || (msg.rollen_erwaehnt ?? []).some((r) => (w.gsraGruppen?.meineRollen?.() ?? []).includes(r)));

/** Live-Meldung zum offenen Chat, aber aus einem anderen Kanal: nur den Punkt setzen */
function anderswo(meldung: { eventType: string; new: Nachricht }): void {
  const msg = meldung.new;
  if (!chat) return;
  w.gsraThemen?.stand(msg); // neue Antwort: Die Ausgangsnachricht meldet ihren Stand
  if (meldung.eventType !== "INSERT" || (msg.thema && (msg.channel_id ?? null) === kanalId)) return;
  const s = standJetzt(), ziel = msg.channel_id ? kanalVon(msg.channel_id) : s?.haupt;
  if (!ziel) { messenger().gruppeAuffrischen?.(); return; } // ein Kanal, den die Leiste noch nicht kennt
  if (msg.sender_id === ich()) return;
  if (zeitpunkt(msg.created_at) > zeitpunkt(ziel.neu_am)) ziel.neu_am = msg.created_at;
  if (meintMich(msg)) ziel.erwaehnt = true;
  leisteZeigen();
}

/** Neue Nachricht im offenen Kanal (für Angepinntes und den Lesestand) */
function hier(msg: Nachricht): void {
  const s = standJetzt(), ziel = kanalId ? kanalVon(kanalId) : s?.haupt;
  if (ziel && msg.sender_id !== ich()) { ziel.neu_am = msg.created_at; gelesenMerken(); }
  if (msg.system_art === "pin") void pinsLaden(true);
}

const neues = (z: { neu_am: string | null; gelesen_am: string | null }) => zeitpunkt(z.neu_am) > zeitpunkt(z.gelesen_am);
/** Wartet in einem anderen Kanal noch eine Erwähnung? (für das „@“ in der Chatliste) */
const erwaehnungOffen = (chatId: string) => {
  const s = bekannt.get(chatId);
  return Boolean(s && (s.haupt?.erwaehnt || s.kanaele?.some((k) => k.erwaehnt)));
};

// ---------------------------------------------------------------------------------------------------------------------
// Schreiben im Kanal
// ---------------------------------------------------------------------------------------------------------------------
/** undefined = es gelten die Regeln der Gruppe, null = schreiben erlaubt, Text = gesperrt mit Grund */
function schreibSperre(): string | null | undefined {
  const k = kanalVon(kanalId);
  if (!kanalId || !k) return undefined;
  return k.stufe >= 2 ? null : "In diesem Kanal kannst du nur lesen.";
}
const moderiert = () => Boolean(kanalId && (kanalVon(kanalId)?.stufe ?? 0) >= 3);
const platzhalter = () => { if (w.gsraThemen?.aktiv(chat?.id ?? null)) return "Im Thema antworten …"; const k = kanalVon(kanalId); return k ? `Nachricht in # ${k.name}` : ""; };

// ---------------------------------------------------------------------------------------------------------------------
// Kanalleiste unter der Kopfzeile
// ---------------------------------------------------------------------------------------------------------------------
/** Zeichen vor dem Namen: Sprachraum, privat, Ankündigungen (nur wenige schreiben), sonst die Raute */
export const kanalZeichen = (k: Pick<Kanal, "alle" | "art">) => (istRaum(k) ? (k.alle === 0 ? "fa-lock" : "fa-volume-high") : k.alle === 0 ? "fa-lock" : k.alle === 1 ? "fa-bullhorn" : "fa-hashtag");
const artText = (k: Kanal) => (istRaum(k) ? (k.alle === 0 ? "Privater Sprachraum – nur bestimmte Rollen" : "Sprachraum – hineingehen und miteinander reden") : k.alle === 0 ? "Privat – nur bestimmte Rollen" : k.alle === 1 ? "Ankündigungen – hier schreiben nur bestimmte Rollen" : "");
const darfVerwalten = () => Boolean(chat && w.gsraGruppen?.gueltig(chat.id) && w.gsraGruppen.darf("kanaele", false));

function leiste(id: string, vor: string): HTMLElement | null {
  const da = document.getElementById(id);
  if (da) return da;
  const anker = document.getElementById(vor);
  if (!anker) return null;
  const neu = el("div");
  neu.id = id;
  neu.hidden = true;
  anker.before(neu);
  return neu;
}

function kanalKnopf(k: Kanal | null, haupt: Haupt | null, tun: () => void): HTMLButtonElement {
  const offen = (k?.id ?? null) === kanalId, stand = k ?? haupt, b = el("button", `kn-kanal${offen ? " aktiv" : ""}`);
  b.type = "button";
  b.setAttribute("role", "tab");
  b.setAttribute("aria-selected", String(offen));
  b.append(symbol(k ? kanalZeichen(k) : "fa-hashtag"), el("span", "", k?.name ?? "Allgemein"));
  if (k && artText(k)) b.title = artText(k);
  if (!offen && stand && neues(stand)) {
    b.classList.add("neu");
    const punkt = el("span", stand.erwaehnt ? "kn-at" : "kn-punkt", stand.erwaehnt ? "@" : "");
    punkt.setAttribute("aria-label", stand.erwaehnt ? "Du wurdest erwähnt" : "Neue Nachrichten");
    b.append(punkt);
  }
  b.addEventListener("click", tun);
  return b;
}

/** Sprachraum: ein Klick zeigt, wer da ist, und bietet das Mitreden an (src/anruf.ts) */
function raumKnopf(k: Kanal): HTMLButtonElement {
  const b = el("button", "kn-kanal raum"), wer: { name: string }[] = w.gsraAnruf?.imRaum?.(k.id) ?? [], drin = w.gsraAnruf?.laeuft?.()?.kanal === k.id;
  b.type = "button";
  b.classList.toggle("belegt", wer.length > 0);
  b.classList.toggle("drin", drin);
  b.append(symbol(kanalZeichen(k)), el("span", "", k.name));
  if (wer.length) { const z = el("span", "kn-zahl", String(wer.length)); z.setAttribute("aria-label", wer.length === 1 ? "1 Person ist hier" : `${wer.length} Personen sind hier`); b.append(z); }
  b.title = wer.length ? `${artText(k)}\nGerade hier: ${wer.map((p) => p.name).join(", ")}` : artText(k);
  b.addEventListener("click", () => w.gsraAnruf?.raumOeffnen?.(k));
  return b;
}

function leisteZeigen(): void {
  const box = leiste("kanalLeiste", "marktLeiste");
  if (!box) return;
  const s = standJetzt(), liste = kanaele();
  box.className = "kn-leiste";
  box.hidden = !istGruppe(chat) || !liste.length;
  if (box.hidden) { box.replaceChildren(); return; }
  const rolle = box.querySelector(".kn-reihe")?.scrollLeft ?? 0;
  const reihe = el("div", "kn-reihe");
  reihe.setAttribute("role", "tablist");
  reihe.setAttribute("aria-label", "Kanäle");
  reihe.append(kanalKnopf(null, s?.haupt ?? null, () => void wechseln(null)), ...liste.filter((k) => !istRaum(k)).map((k) => kanalKnopf(k, null, () => void wechseln(k.id))), ...liste.filter(istRaum).map(raumKnopf));
  const alle = kleinerKnopf("fa-list-ul", "Alle Kanäle", "", true, uebersicht);
  alle.classList.add("kn-alle");
  const zeile = el("div", "kn-zeile");
  zeile.append(alle, reihe);
  if (darfVerwalten()) zeile.append(kleinerKnopf("fa-plus", "Kanal anlegen", "", true, () => messenger().kanaeleVerwalten?.("neu")));
  box.replaceChildren(zeile);
  const thema = kanalVon(kanalId)?.thema;
  if (thema) {
    const t = el("div", "kn-thema", thema);
    t.title = thema;
    box.append(t);
  }
  reihe.scrollLeft = rolle;
  // Mausrad rollt die Leiste seitwärts; der offene Kanal bleibt sichtbar
  reihe.addEventListener("wheel", (e) => { if (reihe.scrollWidth > reihe.clientWidth && !e.deltaX) { reihe.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
  const offen = reihe.querySelector<HTMLElement>(".aktiv");
  if (offen && (offen.offsetLeft < reihe.scrollLeft || offen.offsetLeft + offen.offsetWidth > reihe.scrollLeft + reihe.clientWidth)) reihe.scrollLeft = offen.offsetLeft - 40;
}

/** Alle Kanäle mit Thema untereinander – übersichtlicher als die Leiste, wenn es viele sind */
function uebersicht(): void {
  const { box, zu } = fenster("Kanäle", "fa-hashtag");
  const liste = el("div", "kn-liste"), s = standJetzt();
  const zeile = (k: Kanal | null) => {
    if (k && istRaum(k)) { const r = raumKnopf(k); r.addEventListener("click", zu, true); r.append(el("small", "", k.thema || artText(k))); return r; }
    const b = kanalKnopf(k, s?.haupt ?? null, () => { zu(); void wechseln(k?.id ?? null); });
    b.removeAttribute("role");
    const text = k ? k.thema || artText(k) : "Für alles, was keinen eigenen Kanal hat";
    if (text) b.append(el("small", "", text));
    return b;
  };
  liste.append(zeile(null), ...kanaele().map(zeile));
  box.append(liste);
  if (darfVerwalten()) {
    const unten = el("div", "gsra-dialog-actions"), b = el("button", "gsra-dialog-btn secondary", "Kanäle verwalten");
    b.type = "button";
    b.addEventListener("click", () => { zu(); messenger().kanaeleVerwalten?.("kanaele"); });
    unten.append(b);
    box.append(unten);
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Angepinnte Nachrichten
// ---------------------------------------------------------------------------------------------------------------------
const kann079 = () => Boolean(chat && ("kanal_stand" in chat || bekannt.has(chat.id)));
const pinZahl = () => (kanalId ? kanalVon(kanalId)?.pins : standJetzt()?.haupt?.pins ?? chat?.pins) ?? 0;

/** Nur nachfragen, wenn es hier überhaupt etwas Angepinntes gibt (spart die Abfrage bei den meisten Chats) */
async function pinsLaden(sicher = false): Promise<void> {
  if (!chat || !kann079() || (!sicher && !pinZahl())) { pinsZeigen(); return; }
  if (!sicher && pins?.ort === ort()) return;
  const wo = ort();
  const { data, error } = await db().rpc("message_pins_list", { _chat: chat.id, _channel: kanalId });
  if (wo !== ort()) return;
  if (error && !fehlt(error)) { pinsZeigen(); return; } // kein Netz heißt nicht „nichts angepinnt“
  pins = error || !data ? null : { ort: wo, darf: Boolean(data.darf), liste: Array.isArray(data.liste) ? data.liste : [] };
  const zahl = pins?.liste.length ?? 0, k = kanalVon(kanalId), haupt = standJetzt()?.haupt;
  if (k) k.pins = zahl;
  else if (haupt) haupt.pins = zahl;
  if (!kanalId && chat) chat.pins = zahl;
  pinStelle = 0;
  pinsZeigen();
}

const pinText = (p: Pin) => {
  const text = p.text && p.text !== "[Medien]" ? ohneFormat(p.text.replace(/^\[Setup\] /, "")) : "";
  return text || (p.bild ? "Foto oder Video" : p.ton ? "Sprachnachricht" : "Nachricht");
};

function pinsZeigen(): void {
  const box = leiste("pinLeiste", "marktLeiste");
  if (!box) return;
  const liste = pins?.ort === ort() ? pins.liste : [];
  box.className = "kn-pins";
  box.hidden = !liste.length;
  if (box.hidden) { box.replaceChildren(); return; }
  const p = liste[pinStelle % liste.length], b = el("button", "kn-pin");
  b.type = "button";
  b.title = "Zur angepinnten Nachricht springen";
  const text = el("span", "kn-pin-text");
  text.append(el("strong", "", liste.length > 1 ? `Angepinnt ${(pinStelle % liste.length) + 1} von ${liste.length}` : "Angepinnt"), el("span", "", pinText(p)));
  b.append(symbol(p.bild ? "fa-image" : p.ton ? "fa-microphone" : "fa-thumbtack"), text);
  b.addEventListener("click", () => {
    void w.jumpToMessage?.(p.id);
    if (liste.length > 1) { pinStelle = (pinStelle + 1) % liste.length; pinsZeigen(); } // nächster Klick: die nächste
  });
  box.replaceChildren(b);
  if (liste.length > 1) box.append(kleinerKnopf("fa-list-ul", "Alle angepinnten Nachrichten", "", true, pinFenster));
  else if (pins?.darf) box.append(kleinerKnopf("fa-xmark", "Nicht mehr anpinnen", "", true, () => void anpinnen(p.id, false)));
}

function pinFenster(): void {
  const { box, zu } = fenster("Angepinnte Nachrichten", "fa-thumbtack", "gr-breit");
  const liste = el("div", "kn-pinliste");
  for (const p of pins?.liste ?? []) {
    const zeile = el("div", "gr-rolle"), b = el("button", "kn-pinzeile");
    b.type = "button";
    b.append(el("strong", "", messenger().name?.(p.sender_id) ?? "Fahrer"), el("span", "", pinText(p)), el("small", "", zeit(p.created_at)));
    b.addEventListener("click", () => { zu(); void w.jumpToMessage?.(p.id); });
    zeile.append(b);
    if (pins?.darf) zeile.append(kleinerKnopf("fa-xmark", "Nicht mehr anpinnen", "", true, async () => { if (await anpinnen(p.id, false)) zeile.remove(); }));
    liste.append(zeile);
  }
  box.append(liste);
}

function darfAnpinnen(): boolean {
  if (!chat || !kann079()) return false;
  if (!istGruppe(chat)) return true;
  if (messenger().istForum?.(chat.id)) return Boolean(messenger().context?.().istAdmin);
  return Boolean(w.gsraGruppen?.gueltig(chat.id) && w.gsraGruppen.darf("anpinnen", false)) || moderiert();
}
const istAngepinnt = (id: string) => Boolean(pins?.ort === ort() && pins.liste.some((p) => p.id === id));

async function anpinnen(id: string, an: boolean): Promise<boolean> {
  const ok = await rufen("message_pin", { _message: id, _an: an }, an ? "Nachricht angepinnt." : "Nachricht ist nicht mehr angepinnt.");
  if (ok) await pinsLaden(true);
  return ok;
}

// ---------------------------------------------------------------------------------------------------------------------
/** Zum Kanal und Thema einer Nachricht wechseln, wenn sie nicht in der offenen Ansicht liegt (Zitat, Suche, Erinnerung) */
async function dorthin(id: string): Promise<void> {
  const wo = chat?.id, themen = Boolean(w.gsraThemen?.bereit());
  if (!wo || (!themen && !hatKanaele(wo))) return;
  const { data } = await db().from("messages").select(`id, chat_id, channel_id${themen ? ", thema" : ""}`).eq("id", id).maybeSingle();
  if (data?.chat_id !== wo || chat?.id !== wo) return;
  if ((data.channel_id ?? null) !== kanalId) await wechseln(data.channel_id ?? null);
  if (data.thema) await w.gsraThemen.oeffnen(data.thema);
  else if (w.gsraThemen?.aktiv(wo) && w.gsraThemen.aktiv(wo) !== id) await w.gsraThemen.schliessen();
}

/** „Alle als gelesen markieren“: auch die Kanäle */
function alleGelesen(): void {
  void db().rpc("mark_channels_read").then(() => {}, () => {});
  for (const s of bekannt.values()) for (const z of [s.haupt, ...(s.kanaele ?? [])]) if (z) { z.gelesen_am = z.neu_am ?? z.gelesen_am; z.erwaehnt = false; }
  leisteZeigen();
}

w.gsraKanaele = {
  oeffnen, uebernehmen, wechseln, aktiv, hatKanaele, filter, passt, anderswo, hier, meintMich, erwaehnungOffen, schreibSperre, moderiert, platzhalter,
  darfAnpinnen, istAngepinnt, anpinnen, dorthin, alleGelesen, gelesen: gelesenMerken, raeume: hatRaeume, raumListe: () => kanaele().filter(istRaum), zeigen: leisteZeigen,
  name: (id: string | null) => kanalVon(id)?.name ?? "Allgemein",
};
document.addEventListener("visibilitychange", () => { if (!document.hidden && chat) { gelesenMerken(); leisteZeigen(); } });
