// Termine im Messenger (SQL 093): Karte mit Zu- und Absage, anlegen, ändern, absagen, in den eigenen Kalender übernehmen und
// „Was steht an?“ über alle Chats. messenger.js benutzt window.gsraTermine. Wer zusagt, wird 15 Minuten vorher erinnert – das
// macht die Datenbank mit den vorhandenen Erinnerungen. Ohne SQL 093 gibt es nichts davon.
//  * Ein Termin kann ein Sprachanruf, Videoanruf oder Sprachraum sein: Ab 15 Minuten vorher führt ein Knopf direkt hinein, und
//    zum Beginn meldet sich der Messenger. Mikrofon und Kamera gehen wie immer erst nach einem Klick an.
//  * „Samstag um 10:30 Uhr telefonieren?“ bekommt den Knopf „Termin erstellen“ (src/termin-erkennen.ts) – fertig ausgefüllt.

import { auswahlFeld, db, einfuegen, el, fenster, holen, knopf, lage, messenger, symbol, textFeld, toast, w } from "./gruppen-fenster";
import { wann, zeitWahl } from "./chat-schreiben";
import { alsKalender, endeVon, type Termin } from "./termin-rechnen";
import { t as inSprache } from "./sprache";
import { terminErkennen, type TerminArt } from "./termin-erkennen";

interface Nachricht { id: string; chat_id: string; channel_id?: string | null; thema?: string | null; sender_id: string; termin: Termin }
interface Stand { zahlen: number[]; meine: number | null; am: number }
export interface Kommend { id: string; chat: string; am: string; von: string | null; termin: Termin; meine: number | null }

const WAHL: [number, string, string][] = [[1, "Dabei", "fa-check"], [2, "Vielleicht", "fa-question"], [3, "Nicht dabei", "fa-xmark"]];
const FRISCH = 25_000;
const bereit = (): boolean => Boolean(w.gsraThemen?.bereit());
const vorbei = (t: Termin) => endeVon(t).getTime() < Date.now();
const ARTEN: [TerminArt, string, string, string][] = [ // Art, Name, Symbol, Knopf zur vereinbarten Zeit
  ["sprache", "Sprachanruf", "fa-phone", "Zum Sprachanruf"], ["video", "Videoanruf", "fa-video", "Zum Videoanruf"], ["raum", "Sprachraum", "fa-volume-high", "In den Sprachraum"],
  ["treffen", "Treffen", "fa-people-group", ""], ["strecke", "Fahren", "fa-flag-checkered", ""]];
const artVon = (t: Termin) => ARTEN.find(([a]) => a === t.art);
const VORHER_MS = 15 * 60_000;
/** Jetzt hineingehen? Ab 15 Minuten vorher bis zum Ende */
const offenJetzt = (t: Termin) => Boolean(artVon(t)?.[3]) && !t.abgesagt && !vorbei(t) && new Date(t.am).getTime() - VORHER_MS <= Date.now();

// ---------------------------------------------------------------------------------------------------------------------
// Stand der Zusagen: mehrere Karten mit einer Abfrage
// ---------------------------------------------------------------------------------------------------------------------
const staende = new Map<string, Stand>();
let warten = new Set<string>(), uhr = 0;
function nachfragen(id: string): void {
  warten.add(id);
  if (uhr) return;
  uhr = window.setTimeout(async () => {
    uhr = 0;
    const ids = [...warten].slice(0, 20);
    warten = new Set([...warten].slice(20));
    const { data } = await db().rpc("termin_stand", { _messages: ids });
    uebernehmen(data);
    if (warten.size) nachfragen([...warten][0]);
  }, 60);
}
function uebernehmen(data: Record<string, Omit<Stand, "am">> | null): void {
  for (const [id, s] of Object.entries(data ?? {})) staende.set(id, { ...s, am: Date.now() });
  document.querySelectorAll<HTMLElement & { malen?: () => void }>(".tm-karte").forEach((k) => { if (data && k.dataset.termin! in data) k.malen?.(); });
}

// ---------------------------------------------------------------------------------------------------------------------
// Karte
// ---------------------------------------------------------------------------------------------------------------------
const uhrzeit = (d: Date) => d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
function zeitText(t: Termin): string {
  const bis = t.dauer ? endeVon(t) : null, von = new Date(t.am);
  return !bis ? wann(t.am) : `${wann(t.am)} – ${bis.toDateString() === von.toDateString() ? uhrzeit(bis) : wann(bis)}`;
}
function kopf(t: Termin): HTMLElement {
  const k = el("div", "tm-kopf"), blatt = el("div", "tm-blatt"), d = new Date(t.am), text = el("div", "tm-text");
  blatt.setAttribute("aria-hidden", "true");
  blatt.append(el("small", "", d.toLocaleDateString("de-DE", { month: "short" }).replace(".", "")), el("b", "", String(d.getDate())));
  text.append(el("strong", "um-frage notranslate", t.titel), el("span", "", zeitText(t)));
  const art = artVon(t);
  if (art) { const a = el("span", "tm-was"); a.append(symbol(art[2]), el("span", "", art[1])); text.append(a); }
  if (t.ort) { const o = el("span", "tm-ort notranslate"); o.append(symbol("fa-location-dot")); const wo = el("span"); mitLinks(wo, t.ort); o.append(wo); text.append(o); }
  k.append(blatt, text);
  return k;
}
/** Fremder Text: Adressen werden anklickbar, mit demselben Warnhinweis wie in Nachrichten */
function mitLinks(ziel: HTMLElement, text: string): void { if (typeof w.gsraTextMitLinks === "function") w.gsraTextMitLinks(ziel, text); else ziel.textContent = text; }

function karte(blase: HTMLElement, m: Nachricht): void {
  const t = m.termin, id = String(m.id), k = el("div", "um-karte tm-karte") as HTMLElement & { malen?: () => void }, wahl = el("div", "tm-wahl"), fuss = el("div", "um-fuss"), rein = el("button", "tm-rein");
  if (!t?.am) return;
  k.dataset.termin = id;
  k.dataset.am = new Date(t.am).toISOString();
  document.querySelectorAll<HTMLElement>(`.tm-vorschlag[data-am="${k.dataset.am}"]`).forEach((b) => b.remove()); // dafür gibt es jetzt den Termin
  k.append(kopf(t));
  if (t.text) { const b = el("div", "tm-beschreibung notranslate"); mitLinks(b, t.text); k.append(b); }
  wahl.setAttribute("role", "radiogroup");
  wahl.setAttribute("aria-label", "Bist du dabei?");
  if (t.abgesagt) k.append(el("div", "tm-abgesagt", "Abgesagt")); else k.append(wahl);
  const art = artVon(t);
  rein.type = "button";
  rein.append(symbol(art?.[2] ?? "fa-phone"), el("span", "", art?.[3] ?? ""));
  rein.addEventListener("click", (e) => { if (document.body.classList.contains("multi-select-active")) return; e.stopPropagation(); void hinein({ chat: m.chat_id, termin: t }); });
  k.append(rein, fuss);

  const antworten = async (nr: number) => {
    const s = staende.get(id), alt = s?.meine ?? null, neu = alt === nr ? null : nr;
    if (s) { // sofort zeigen, die Datenbank bestätigt gleich
      staende.set(id, { ...s, meine: neu, zahlen: s.zahlen.map((z, i) => z + Number(neu === i + 1) - Number(alt === i + 1)) });
      k.malen?.();
    }
    const antwort = await holen<Record<string, Stand>>("termin_zusage", { _message: id, _wahl: neu });
    if (!antwort) { if (s) staende.set(id, s); nachfragen(id); k.malen?.(); return; }
    uebernehmen(antwort.data);
    void vormerken();
    if ((neu === 1 || neu === 2) && new Date(t.am).getTime() > Date.now() + 16 * 60_000) toast("Du wirst 15 Minuten vorher erinnert.", "success");
  };
  k.malen = () => {
    const verlauf = k.closest<HTMLElement>("#chatMessages"), unten = verlauf && verlauf.scrollHeight - verlauf.scrollTop - verlauf.clientHeight < 60;
    const s = staende.get(id), ende = vorbei(t), fokus = wahl.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.nr : null;
    wahl.replaceChildren(...WAHL.map(([nr, text, icon]) => {
      const an = s?.meine === nr, b = el("button", `tm-knopf${an ? " an" : ""}`);
      b.type = "button";
      b.dataset.nr = String(nr);
      b.disabled = ende;
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", String(an));
      b.append(symbol(icon), el("span", "", text), el("b", "", String(s?.zahlen[nr - 1] ?? 0)));
      b.addEventListener("click", (e) => { if (document.body.classList.contains("multi-select-active")) return; e.stopPropagation(); void antworten(nr); });
      return b;
    }));
    rein.hidden = !offenJetzt(t);
    rein.style.display = rein.hidden ? "none" : "";
    k.dataset.offen = String(!rein.hidden);
    k.dataset.ende = new Date(t.am).getTime() > Date.now() - 1 || !ende ? endeVon(t).toISOString() : "";
    if (fokus) wahl.querySelector<HTMLElement>(`[data-nr="${fokus}"]`)?.focus();
    const link = (text: string, tun: () => void) => { const b = el("button", "um-link", text); b.type = "button"; b.addEventListener("click", (e) => { e.stopPropagation(); tun(); }); return b; };
    fuss.replaceChildren();
    if (ende && !t.abgesagt) fuss.append(el("span", "", "Vorbei"));
    if (s?.zahlen.some(Boolean)) fuss.append(link("Wer kommt?", () => void wer(id, t)));
    if (!ende && !t.abgesagt) {
      fuss.append(link("In meinen Kalender", () => alsDatei(id, t)));
      if (m.sender_id === lage().userId) fuss.append(link("Ändern", () => erstellen(m)), link("Termin absagen", () => void absagen(m)));
    }
    if (unten) verlauf.scrollTop = verlauf.scrollHeight;
  };
  k.malen();
  const s = staende.get(id);
  if (!s || (!vorbei(t) && Date.now() - s.am > FRISCH)) nachfragen(id);
  blase.append(k);
}

async function wer(id: string, t: Termin): Promise<void> {
  const antwort = await holen<{ id: string; name: string | null; wahl: number }[] | null>("termin_wer", { _message: id });
  if (!antwort) return;
  const { box } = fenster(t.titel, "fa-calendar-check");
  box.querySelector(".gsra-dialog-title")?.classList.add("notranslate");
  for (const [nr, text] of WAHL) {
    const leute = (antwort.data ?? []).filter((x) => x.wahl === nr);
    box.append(el("h4", "", `${text} · ${leute.length}`), leute.length ? el("p", "um-namen notranslate", leute.map((x) => x.name || "Fahrer").join(", ")) : el("p", "gr-hinweis", "Niemand"));
  }
}

/** Kalenderdatei (.ics): öffnet sich im Kalender des Geräts */
function alsDatei(id: string, t: Termin): void {
  const a = el("a"), url = URL.createObjectURL(new Blob([alsKalender(id, t)], { type: "text/calendar;charset=utf-8" }));
  a.href = url;
  a.download = `${t.titel.replace(/[^\p{L}\p{N} _-]/gu, "").trim().slice(0, 60) || "Termin"}.ics`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// ---------------------------------------------------------------------------------------------------------------------
// Direkt hinein: Anruf oder Sprachraum zur vereinbarten Zeit
// ---------------------------------------------------------------------------------------------------------------------
async function hinein(x: { chat: string; termin: Termin }): Promise<void> {
  if (lage().chatId !== x.chat && !messenger().chatOeffnen?.(x.chat)) return toast("Dieser Chat ist für dich nicht mehr verfügbar.", "info");
  for (let i = 0; i < 50 && messenger().verlauf?.().chatId !== x.chat; i++) await new Promise((f) => setTimeout(f, 100));
  const anruf = w.gsraAnruf;
  if (!anruf?.bereit?.()) return toast("Anrufe sind gleich verfügbar.", "info");
  if (x.termin.art !== "raum") return void anruf.anrufen(x.termin.art === "video");
  let raum: any = null;
  for (let i = 0; i < 20 && !raum; i++) { raum = w.gsraKanaele?.raumListe?.().find((k: any) => k.id === x.termin.raum); if (!raum) await new Promise((f) => setTimeout(f, 100)); }
  if (raum) anruf.raumOeffnen(raum); else toast("Diesen Sprachraum gibt es nicht mehr.", "info");
}

/** Zum Beginn meldet sich der Messenger, wenn man zugesagt hat (auch mit „Vielleicht“) oder den Termin angelegt hat */
let naechste = 0, geholt = 0;
const gezeigt = new Set<string>();
async function vormerken(): Promise<void> {
  clearTimeout(naechste);
  geholt = Date.now();
  const ich = lage().userId, liste = ((await kommende()) ?? []).filter((x) => artVon(x.termin)?.[3] && (x.meine === 1 || x.meine === 2 || (x.von === ich && x.meine !== 3)) && !gezeigt.has(x.id + x.termin.am));
  const jetzt = Date.now(), dran = liste.find((x) => { const a = new Date(x.termin.am).getTime(); return a <= jetzt && jetzt - a < VORHER_MS; });
  if (dran) { gezeigt.add(dran.id + dran.termin.am); if (!w.gsraAnruf?.laeuft?.()) melden(dran); }
  const wann1 = liste.map((x) => new Date(x.termin.am).getTime()).filter((a) => a > jetzt).sort((a, b) => a - b)[0];
  if (wann1 && wann1 - jetzt < 3_600_000) naechste = window.setTimeout(() => void vormerken(), wann1 - jetzt + 500);
}
function melden(x: Kommend): void {
  document.querySelector(".tm-beginn")?.remove();
  const b = el("div", "ls-erinnerung tm-beginn"), text = el("div", "ls-erinnerung-text"), reihe = el("div", "ls-erinnerung-knoepfe"), art = artVon(x.termin)!;
  b.setAttribute("role", "alert");
  text.append(el("strong", "", "Es geht los"), el("span", "notranslate", x.termin.titel));
  reihe.append(knopf("Nicht jetzt", "secondary", () => b.remove()), knopf(art[3], "primary", () => { b.remove(); void hinein(x); }));
  b.append(symbol(art[2]), text, reihe);
  document.querySelector(".wa-container")?.append(b);
}
// Beim Öffnen und danach alle 30 Minuten eine kleine Abfrage; dazwischen weckt eine Uhr auf dem Gerät
setInterval(() => { if (bereit() && lage().userId && !document.hidden && Date.now() - geholt > 30 * 60_000) void vormerken(); }, 2000);

// Sichtbare, noch kommende Termine jede Minute auffrischen; der Knopf zum Hineingehen erscheint von selbst
setInterval(() => document.querySelectorAll<HTMLElement & { malen?: () => void }>(".tm-karte").forEach((k) => {
  const ab = Date.parse(k.dataset.am ?? "") - VORHER_MS, jetzt = Date.now();
  if (k.querySelector(".tm-rein span")?.textContent && !k.querySelector(".tm-abgesagt") && (jetzt >= ab && jetzt < Date.parse(k.dataset.ende ?? "")) !== (k.dataset.offen === "true")) k.malen?.();
}), 5000);
setInterval(() => {
  if (document.hidden) return;
  document.querySelectorAll<HTMLElement>(".tm-karte").forEach((k) => {
    const s = staende.get(k.dataset.termin!), r = k.getBoundingClientRect();
    if (k.querySelector(".tm-knopf:not(:disabled)") && r.height && r.bottom > 0 && r.top < innerHeight && (!s || Date.now() - s.am > FRISCH)) nachfragen(k.dataset.termin!);
  });
}, 60_000);

// ---------------------------------------------------------------------------------------------------------------------
// Anlegen, ändern, absagen
// ---------------------------------------------------------------------------------------------------------------------
/** Zugesagte erfahren von einer Änderung über eine Antwort, in der sie erwähnt werden */
async function bescheid(m: Nachricht, text: string): Promise<void> {
  const { data } = await db().rpc("termin_wer", { _message: m.id }), ich = lage().userId;
  const leute = ((data ?? []) as { id: string; wahl: number }[]).filter((x) => x.wahl !== 3 && x.id !== ich).map((x) => x.id).slice(0, 20);
  await einfuegen({ chat_id: m.chat_id, ...(m.channel_id ? { channel_id: m.channel_id } : {}), ...(m.thema ? { thema: m.thema } : {}), sender_id: ich, text, reply_to: m.id, ...(leute.length ? { erwaehnt: leute } : {}) }, "Die Nachricht konnte nicht gesendet werden.");
}
async function absagen(m: Nachricht): Promise<void> {
  const ja = await w.showDialog({ icon: "fa-calendar-xmark", title: "Termin absagen?", message: "Wer zugesagt hat, bekommt Bescheid. Das lässt sich nicht rückgängig machen.", confirmText: "Termin absagen", cancelText: "Abbrechen", danger: true });
  if (!ja) return;
  const neu = await holen<Termin>("termin_aendern", { _message: m.id, _termin: null });
  if (!neu) return;
  messenger().geaendert?.({ ...messenger().nachricht?.(m.id), termin: neu.data });
  await bescheid(m, `❌ Abgesagt: ${m.termin.titel}`);
}

const DAUER: [string, string][] = [["", "Ohne festes Ende"], ["30", "30 Minuten"], ["60", "1 Stunde"], ["90", "1,5 Stunden"], ["120", "2 Stunden"], ["180", "3 Stunden"], ["360", "6 Stunden"], ["720", "12 Stunden"], ["1440", "24 Stunden"]];
interface Vorgabe { am: string; art: TerminArt | null; antwort?: string }
function erstellen(vorhanden?: Nachricht | null, vorgabe?: Vorgabe): void {
  const ort = lage(), alt = vorhanden?.termin;
  if (!vorhanden && (!ort.chatId || !ort.canPost)) return toast("Öffne zuerst einen Chat, in dem du schreiben kannst.", "info");
  const { box, zu } = fenster(alt ? "Termin bearbeiten" : "Neuer Termin", "fa-calendar-plus"), titel = textFeld("Titel, z. B. Training in Spa", 100, alt?.titel), wo = textFeld("Wo? Server, Strecke, Sprachraum … (freiwillig)", 120, alt?.ort ?? "");
  const zeitpunkt = zeitWahl(5, alt?.am ?? vorgabe?.am, true), text = el("textarea", "gsra-dialog-input sz-text");
  const dauern = alt?.dauer && !DAUER.some(([x]) => x === String(alt.dauer)) ? [...DAUER, [String(alt.dauer), `${alt.dauer} Minuten`] as [string, string]] : DAUER;
  const dauer = auswahlFeld("Dauer", "", dauern, String(alt?.dauer ?? ""));
  // Was ist es? Anruf und Sprachraum nur, wo es sie gibt
  const raeume: { id: string; name: string }[] = w.gsraKanaele?.raumListe?.() ?? [], anruf = Boolean(w.gsraAnruf?.erlaubt?.());
  const moeglich = ARTEN.filter(([a]) => a === alt?.art || (a === "raum" ? raeume.length > 0 && w.gsraAnruf?.bereit?.() : a === "sprache" || a === "video" ? anruf : true));
  const arten = el("div", "tm-arten"), raumWahl = auswahlFeld("Sprachraum", "", raeume.length ? raeume.map((x): [string, string] => [x.id, x.name]) : [["", "Kein Sprachraum"]], alt?.raum ?? raeume[0]?.id ?? "");
  raumWahl.wahl.classList.add("notranslate");
  let art: TerminArt | null = alt?.art ?? (moeglich.some(([a]) => a === vorgabe?.art) ? vorgabe!.art : null);
  arten.setAttribute("role", "group");
  arten.setAttribute("aria-label", "Was habt ihr vor?");
  const artMalen = () => {
    arten.replaceChildren(...moeglich.map(([a, name, icon]) => {
      const b = el("button", `tm-art${a === art ? " an" : ""}`);
      b.type = "button";
      b.setAttribute("aria-pressed", String(a === art));
      b.append(symbol(icon), el("span", "", name));
      b.addEventListener("click", () => { art = art === a ? null : a; artMalen(); arten.querySelector<HTMLElement>(".an")?.focus(); });
      return b;
    }));
    raumWahl.feld.style.display = art === "raum" ? "" : "none";
    const digital = art === "sprache" || art === "video" || art === "raum";
    wo.style.display = digital ? "none" : "";
    wo.placeholder = art === "treffen" ? "Wo? Adresse oder Treffpunkt (freiwillig)" : art === "strecke" ? "Strecke oder Server (freiwillig)" : "Wo? Server, Strecke, Sprachraum … (freiwillig)";
    wo.setAttribute("aria-label", wo.placeholder);
    titel.placeholder = art ? "Titel (freiwillig)" : "Titel, z. B. Training in Spa";
    titel.setAttribute("aria-label", titel.placeholder);
    titel.classList.remove("invalid");
  };
  artMalen();
  text.maxLength = 500;
  text.rows = 2;
  text.placeholder = "Beschreibung (freiwillig)";
  text.setAttribute("aria-label", "Beschreibung");
  text.value = alt?.text ?? "";
  const ok = knopf(alt ? "Speichern" : "Senden", "primary", async () => {
    const am = zeitpunkt.wert();
    const name = titel.value.trim() || (art ? inSprache(ARTEN.find(([a]) => a === art)![1]) : "");
    if (!name) { titel.classList.add("invalid"); return titel.focus(); }
    if (!am) return toast("Bitte wähle einen Zeitpunkt, der noch kommt.", "info");
    const termin = { titel: name, am: am.toISOString(), dauer: dauer.wahl.value ? Number(dauer.wahl.value) : null, ort: wo.style.display === "none" ? null : wo.value.trim() || null, text: text.value.trim() || null, art, raum: art === "raum" ? raumWahl.wahl.value || null : null };
    ok.disabled = true;
    if (vorhanden) {
      const neu = await holen<Termin>("termin_aendern", { _message: vorhanden.id, _termin: termin });
      ok.disabled = false;
      if (!neu) return;
      zu();
      messenger().geaendert?.({ ...messenger().nachricht?.(vorhanden.id), termin: neu.data, text: `📅 ${neu.data.titel}` });
      if (new Date(alt!.am).getTime() !== am.getTime()) await bescheid(vorhanden, `📅 ${neu.data.titel} – neuer Termin: ${am.toLocaleString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`);
      return;
    }
    const antwort = messenger().antwortAuf?.() ?? vorgabe?.antwort ?? null;
    const gut = await einfuegen({ chat_id: ort.chatId, ...(ort.kanal ? { channel_id: ort.kanal } : {}), ...(ort.thema ? { thema: ort.thema } : {}), sender_id: ort.userId, ...(antwort ? { reply_to: antwort } : {}), text: `📅 ${termin.titel}`, termin }, "Der Termin konnte nicht gesendet werden.");
    ok.disabled = false;
    if (gut) { if (antwort) messenger().antwortErledigt?.(); zu(); void vormerken(); }
  });
  const unten = el("div", "gsra-dialog-actions");
  unten.append(knopf("Abbrechen", "secondary", zu), ok);
  dauer.feld.classList.add("tm-dauer");
  raumWahl.feld.classList.add("tm-dauer");
  box.append(arten, raumWahl.feld, titel, zeitpunkt.feld, dauer.feld, wo, text, unten);
  if (vorgabe) ok.focus(); else titel.focus();
}

/** Steht in einer Nachricht eine Verabredung, bietet sie den fertigen Termin an – angelegt wird er erst mit „Senden“ */
function vorschlag(blase: HTMLElement, m: { id: string; text?: string | null; created_at: string; sender_id?: string | null; weitergeleitet?: boolean }): void {
  if (!bereit() || !lage().canPost || !m.sender_id || m.weitergeleitet || !m.text || Date.now() - Date.parse(m.created_at) > 14 * 86_400_000) return;
  const treffer = terminErkennen(m.text, new Date(m.created_at));
  if (!treffer || treffer.am.getTime() < Date.now() + 60_000) return;
  const am = treffer.am.toISOString();
  if (document.querySelector(`.tm-karte[data-am="${am}"]`)) return;
  const b = el("button", "tm-vorschlag");
  b.type = "button";
  b.dataset.am = am;
  b.append(symbol(ARTEN.find(([a]) => a === treffer.art)?.[2] ?? "fa-calendar-plus"), el("span", "", `Termin erstellen: ${wann(am)}`));
  b.addEventListener("click", (e) => { if (document.body.classList.contains("multi-select-active")) return; e.stopPropagation(); erstellen(null, { am, art: treffer.art, antwort: String(m.id) }); });
  blase.append(b);
}

// ---------------------------------------------------------------------------------------------------------------------
/** „Was steht an?“ – alle kommenden Termine aus den eigenen Chats (Fenster „Gemerkt und geplant“, src/chat-lesen.ts) */
export const termineMoeglich = bereit;
export async function kommende(): Promise<Kommend[] | null> {
  const { data, error } = await db().rpc("termine_kommend");
  return error ? null : data ?? [];
}
export function terminZeile(x: Kommend, chat: string, tun: () => void): HTMLElement {
  const b = el("button", "ls-eintrag tm-zeile"), meine = WAHL.find(([nr]) => nr === x.meine);
  b.type = "button";
  const k = kopf(x.termin), text = k.querySelector(".tm-text")!;
  if (chat) text.append(el("small", "notranslate", chat));
  if (meine) { const m = el("span", `tm-meine w${meine[0]}`, meine[1]); m.prepend(symbol(meine[2])); k.append(m); }
  b.append(k);
  b.addEventListener("click", tun);
  return b;
}

/** Kalender: Monat mit markierten Tagen, darunter die Termine nach Tagen. Ein Tipp auf einen Tag zeigt nur ihn */
export function kalender(termine: Kommend[], wo: (chat: string) => string, geh: (x: Kommend) => void): HTMLElement {
  const k = el("div", "tm-kalender"), monat = el("div", "tm-monat"), liste = el("div", "tm-tage"), heute = new Date(), tagVon = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const jeTag = new Map<string, Kommend[]>();
  for (const x of termine) { const t = tagVon(new Date(x.termin.am)); jeTag.set(t, [...(jeTag.get(t) ?? []), x]); }
  let zeigt = new Date(heute.getFullYear(), heute.getMonth(), 1), nur: string | null = null;
  const letzter = termine.length ? new Date(termine[termine.length - 1].termin.am) : heute, ende = new Date(letzter.getFullYear(), letzter.getMonth(), 1);
  const titel = (d: Date) => { const t = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(heute.getFullYear(), heute.getMonth(), heute.getDate()).getTime()) / 86_400_000); return t === 0 ? "Heute" : t === 1 ? "Morgen" : d.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" }); };
  const listeMalen = () => {
    liste.replaceChildren(...[...jeTag].filter(([t]) => !nur || t === nur).flatMap(([, x]) => [el("h4", "tm-tagtitel", titel(new Date(x[0].termin.am))), ...x.map((y) => terminZeile(y, wo(y.chat), () => geh(y)))]));
  };
  const malen = () => {
    const kopfzeile = el("div", "tm-monat-kopf"), gitter = el("div", "tm-gitter"), blaettern = (icon: string, name: string, um: number, aus: boolean) => {
      const b = el("button"); b.type = "button"; b.title = name; b.setAttribute("aria-label", name); b.disabled = aus; b.append(symbol(icon));
      b.addEventListener("click", () => { zeigt = new Date(zeigt.getFullYear(), zeigt.getMonth() + um, 1); nur = null; malen(); listeMalen(); });
      return b;
    };
    kopfzeile.append(blaettern("fa-chevron-left", "Voriger Monat", -1, zeigt <= heute), el("strong", "", zeigt.toLocaleDateString("de-DE", { month: "long", year: "numeric" })), blaettern("fa-chevron-right", "Nächster Monat", 1, zeigt >= ende));
    for (let i = 0; i < 7; i++) gitter.append(el("small", "", new Date(2024, 0, 1 + i).toLocaleDateString("de-DE", { weekday: "short" }).replace(".", ""))); // der 1.1.2024 war ein Montag
    for (let i = 0; i < (zeigt.getDay() + 6) % 7; i++) gitter.append(el("span"));
    for (let n = 1; n <= new Date(zeigt.getFullYear(), zeigt.getMonth() + 1, 0).getDate(); n++) {
      const d = new Date(zeigt.getFullYear(), zeigt.getMonth(), n), t = tagVon(d), voll = jeTag.get(t), b = el(voll ? "button" : "span", `tm-tag${voll ? " voll" : ""}${t === tagVon(heute) ? " heute" : d < heute ? " frueher" : ""}${t === nur ? " an" : ""}`, String(n));
      if (voll) { (b as HTMLButtonElement).type = "button"; b.setAttribute("aria-pressed", String(t === nur)); b.setAttribute("aria-label", `${titel(d)}: ${voll.map((x) => x.termin.titel).join(", ")}`); b.addEventListener("click", () => { nur = nur === t ? null : t; malen(); listeMalen(); monat.querySelector<HTMLElement>(".an")?.focus(); }); }
      gitter.append(b);
    }
    monat.replaceChildren(kopfzeile, gitter);
  };
  malen();
  listeMalen();
  k.append(monat, liste);
  return k;
}

w.gsraTermine = { bereit, karte, erstellen, vorschlag, _vormerken: vormerken };
