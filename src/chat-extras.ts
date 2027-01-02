// Weitere Funktionen im Messenger (SQL 079): Umfragen, Weiterleiten, Erwähnungen mit Vorschlägen, Chats stummschalten und
// die Übersicht „Medien, Links und Setups“. messenger.js benutzt window.gsraChatExtras. Ohne SQL 079 erscheint nichts davon.

import { anzahl, auswahlFeld, db, einfuegen, el, fenster, holen, kleinerKnopf, knopf, lage, messenger, rufen, schalter, symbol, textFeld, toast, w, zeit } from "./gruppen-fenster";
import { chatText, ohneFormat, type Erwaehnt } from "./chat-text";

/** Nur ein bis drei Emojis: groß zeigen */
const NUR_EMOJI = /^(?:(?:\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\uFE0F|[\u{1F3FB}-\u{1F3FF}])?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|[\u{1F3FB}-\u{1F3FF}])?)*)\s?){1,3}$/u;

interface Umfrage { frage: string; optionen: string[]; mehrfach: boolean; bis: string | null }
interface Nachricht {
  id: string; chat_id: string; channel_id?: string | null; sender_id: string; text: string | null; created_at: string; umfrage?: Umfrage | null; erwaehnt?: string[] | null; rollen_erwaehnt?: string[] | null; alle_erwaehnt?: boolean;
  image_url?: string | null; audio_url?: string | null; voice_duration?: number | null; voice_waveform?: unknown; transcript?: string | null;
  file_path?: string | null; file_name?: string | null; file_meta?: any; sticker?: { gsra?: string } | null;
}
interface Mitglied { user_id: string; username: string }
interface Stand { zahlen: number[]; personen: number; meine: number[]; bis: string | null; am: number }

const bereit = (): boolean => Boolean(messenger().kann079?.());
const istGruppe = () => Boolean(messenger().istGruppe?.(lage().chatId));

// ---------------------------------------------------------------------------------------------------------------------
// Umfragen
// ---------------------------------------------------------------------------------------------------------------------
const staende = new Map<string, Stand>();
let warten = new Set<string>(), uhr = 0;
const FRISCH = 25_000;

/** Mehrere Karten auf einmal nachfragen – eine Abfrage statt einer je Umfrage */
function nachfragen(id: string): void {
  warten.add(id);
  if (uhr) return;
  uhr = window.setTimeout(async () => {
    uhr = 0;
    const ids = [...warten].slice(0, 20);
    warten = new Set([...warten].slice(20));
    const { data } = await db().rpc("poll_state", { _messages: ids });
    uebernehmen(data);
    if (warten.size) nachfragen([...warten][0]);
  }, 60);
}
function uebernehmen(data: Record<string, Omit<Stand, "am">> | null): void {
  for (const [id, s] of Object.entries(data ?? {})) staende.set(id, { ...s, am: Date.now() });
  document.querySelectorAll<HTMLElement & { malen?: () => void }>(".um-karte").forEach((k) => { if (data && k.dataset.umfrage! in data) k.malen?.(); });
}
const vorbei = (u: Umfrage, s?: Stand) => { const bis = s?.bis ?? u.bis; return Boolean(bis && new Date(bis).getTime() <= Date.now()); };

function umfrageKarte(blase: HTMLElement, msg: Nachricht): void {
  const u = msg.umfrage;
  if (!u || !Array.isArray(u.optionen)) return;
  const karte = el("div", "um-karte") as HTMLElement & { malen?: () => void }, id = String(msg.id);
  karte.dataset.umfrage = id;
  const antworten = el("div", "um-antworten"), fuss = el("div", "um-fuss");
  antworten.setAttribute("role", u.mehrfach ? "group" : "radiogroup");
  antworten.setAttribute("aria-label", u.frage);
  karte.append(el("strong", "um-frage", u.frage), el("small", "um-art", u.mehrfach ? "Mehrere Antworten möglich" : "Eine Antwort möglich"), antworten, fuss);

  const stimmen = async (nr: number) => {
    const s = staende.get(id), alt = s?.meine ?? [];
    const neu = alt.includes(nr) ? alt.filter((x) => x !== nr) : u.mehrfach ? [...alt, nr] : [nr];
    if (s) { // sofort zeigen, die Datenbank bestätigt gleich
      const zahlen = s.zahlen.map((z, i) => z + Number(neu.includes(i)) - Number(alt.includes(i)));
      staende.set(id, { ...s, zahlen, meine: neu, personen: s.personen + Number(neu.length > 0) - Number(alt.length > 0) });
      karte.malen?.();
    }
    const antwort = await holen<Record<string, Stand>>("poll_vote", { _message: id, _wahl: neu });
    if (antwort) uebernehmen(antwort.data);
    else { if (s) staende.set(id, s); nachfragen(id); karte.malen?.(); }
  };

  karte.malen = () => {
    const verlauf = karte.closest<HTMLElement>("#chatMessages"), unten = verlauf && verlauf.scrollHeight - verlauf.scrollTop - verlauf.clientHeight < 60; // Karte wächst: am Ende bleiben
    const s = staende.get(id), ende = vorbei(u, s), meist = Math.max(0, ...(s?.zahlen ?? [])), fokus = (document.activeElement as HTMLElement | null)?.dataset?.nr;
    const hatteFokus = antworten.contains(document.activeElement);
    antworten.replaceChildren(...u.optionen.map((text, i) => {
      const zahl = s?.zahlen[i] ?? 0, an = s?.meine.includes(i) ?? false, b = el("button", `um-antwort${an ? " an" : ""}${ende && zahl === meist && meist > 0 ? " vorn" : ""}`);
      b.type = "button";
      b.dataset.nr = String(i);
      b.setAttribute("role", u.mehrfach ? "checkbox" : "radio");
      b.setAttribute("aria-checked", String(an));
      b.disabled = ende;
      const haken = el("span", "um-haken"), zeile = el("span", "um-text"), balken = el("span", "um-balken"), voll = el("span");
      if (an) haken.append(symbol("fa-check"));
      zeile.append(el("span", "", text), el("b", "", String(zahl)));
      voll.style.width = `${s?.personen ? Math.round((zahl / s.personen) * 100) : 0}%`;
      balken.append(voll);
      b.append(haken, zeile, balken);
      b.addEventListener("click", (e) => {
        if (document.body.classList.contains("multi-select-active")) return;
        e.stopPropagation();
        void stimmen(i);
      });
      return b;
    }));
    if (hatteFokus && fokus) antworten.querySelector<HTMLElement>(`[data-nr="${fokus}"]`)?.focus();
    const bis = s?.bis ?? u.bis;
    fuss.replaceChildren(el("span", "", [s ? (s.personen ? anzahl(s.personen, "Stimme", "Stimmen") : "Noch keine Stimme") : "", ende ? "beendet" : bis ? `bis ${zeit(bis)}` : ""].filter(Boolean).join(" · ")));
    if (s?.personen) {
      const wer = el("button", "um-link", "Wer hat gewählt?");
      wer.type = "button";
      wer.addEventListener("click", () => void werGewaehlt(id, u));
      fuss.append(wer);
    }
    if (!ende && (msg.sender_id === lage().userId || messenger().darfLoeschen?.())) {
      const zu = el("button", "um-link", "Beenden");
      zu.type = "button";
      zu.addEventListener("click", async () => {
        const ja = await w.showDialog({ icon: "fa-square-poll-vertical", title: "Umfrage beenden?", message: "Danach kann niemand mehr abstimmen. Das Ergebnis bleibt sichtbar.", confirmText: "Beenden", cancelText: "Abbrechen" });
        if (ja && await rufen("poll_end", { _message: id }, "Umfrage beendet.")) nachfragen(id);
      });
      fuss.append(zu);
    }
    if (unten) verlauf.scrollTop = verlauf.scrollHeight;
  };
  karte.malen();
  const s = staende.get(id);
  if (!s || (!vorbei(u, s) && Date.now() - s.am > FRISCH)) nachfragen(id);
  blase.append(karte);
}

async function werGewaehlt(id: string, u: Umfrage): Promise<void> {
  const antwort = await holen<{ user_id: string; username: string | null; wahl: number[] }[] | null>("poll_who", { _message: id });
  if (!antwort) return;
  const { box } = fenster(u.frage, "fa-square-poll-vertical");
  u.optionen.forEach((text, i) => {
    const wer = (antwort.data ?? []).filter((x) => x.wahl.includes(i));
    box.append(el("h4", "", `${text} · ${wer.length}`));
    box.append(wer.length ? el("p", "um-namen", wer.map((x) => (x.user_id === lage().userId ? "Du" : x.username || "Fahrer")).join(", ")) : el("p", "gr-hinweis", "Niemand"));
  });
}

// Sichtbare, noch laufende Umfragen alle halbe Minute auffrischen
setInterval(() => {
  if (document.hidden) return;
  document.querySelectorAll<HTMLElement>(".um-karte").forEach((k) => {
    const s = staende.get(k.dataset.umfrage!), r = k.getBoundingClientRect();
    if (s && s.bis && new Date(s.bis).getTime() <= Date.now() && s.am > new Date(s.bis).getTime()) return;
    if (r.height && r.bottom > 0 && r.top < innerHeight && (!s || Date.now() - s.am > FRISCH)) nachfragen(k.dataset.umfrage!);
  });
}, 30_000);

function umfrageErstellen(): void {
  const k = lage();
  if (!k.chatId || !k.userId || !k.canPost) return toast("Öffne zuerst einen Chat, in dem du schreiben kannst.", "info");
  const { box, zu } = fenster("Neue Umfrage", "fa-square-poll-vertical");
  const frage = textFeld("Deine Frage", 200), felder = el("div", "um-felder");
  const feldNeu = (fokus = false) => {
    if (felder.childElementCount >= 10) return;
    const zeile = el("div", "um-feld"), f = textFeld(`Antwort ${felder.childElementCount + 1}`, 80);
    f.addEventListener("input", () => { if (f.value && zeile === felder.lastElementChild) feldNeu(); }); // immer ein freies Feld am Ende
    f.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); (zeile.nextElementSibling?.querySelector("input") ?? null)?.focus(); } });
    zeile.append(f, kleinerKnopf("fa-xmark", "Antwort entfernen", "", true, () => {
      if (felder.childElementCount <= 2) { f.value = ""; f.focus(); return; }
      zeile.remove();
      felder.querySelectorAll("input").forEach((x, i) => { x.placeholder = `Antwort ${i + 1}`; x.setAttribute("aria-label", x.placeholder); });
    }));
    felder.append(zeile);
    if (fokus) f.focus();
  };
  feldNeu();
  feldNeu();
  const mehrfach = schalter("Mehrere Antworten erlauben", "", false, true, "mehrfach");
  const dauer = auswahlFeld("Läuft", "", [["", "Bis ich sie beende"], [1, "1 Stunde"], [24, "1 Tag"], [72, "3 Tage"], [168, "7 Tage"]], "");
  const senden = knopf("Umfrage senden", "primary", async () => {
    const texte = [...felder.querySelectorAll("input")].map((x) => x.value.trim()).filter(Boolean);
    if (!frage.value.trim()) { frage.classList.add("invalid"); frage.focus(); return; }
    if (texte.length < 2) return toast("Eine Umfrage braucht mindestens zwei Antworten.", "info");
    if (new Set(texte.map((t) => t.toLowerCase())).size < texte.length) return toast("Jede Antwort darf nur einmal vorkommen.", "info");
    senden.disabled = true;
    const bis = dauer.wahl.value ? new Date(Date.now() + Number(dauer.wahl.value) * 3_600_000).toISOString() : null;
    const ok = await einfuegen({ chat_id: k.chatId, ...(k.kanal ? { channel_id: k.kanal } : {}), ...(k.thema ? { thema: k.thema } : {}), sender_id: k.userId, text: `📊 ${frage.value.trim()}`, umfrage: { frage: frage.value.trim(), optionen: texte, mehrfach: mehrfach.feld.checked, bis } }, "Die Umfrage konnte nicht gesendet werden.");
    senden.disabled = false;
    if (ok) zu();
  });
  const unten = el("div", "gsra-dialog-actions");
  unten.append(knopf("Abbrechen", "secondary", zu), senden);
  box.append(frage, el("h4", "", "Antworten"), felder, mehrfach.zeile, dauer.feld, el("p", "gr-hinweis", "Alle im Chat sehen, wer wie abgestimmt hat."), unten);
  frage.focus();
}

// ---------------------------------------------------------------------------------------------------------------------
// Weiterleiten
// ---------------------------------------------------------------------------------------------------------------------
const neuerName = (pfad: string) => {
  const name = pfad.slice(pfad.lastIndexOf("/") + 1).replace(/^k_[0-9a-f-]{36}_/, ""), kennung = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  return /^(chatv?|voice|setup)_\d+_[a-z0-9]+/.test(name) ? name.replace(/^(chatv?|voice|setup)_\d+_[a-z0-9]+/, `$1_${kennung}`) : `chat_${kennung}.${(name.split(".").pop() || "bin").slice(0, 5)}`;
};

/** Anhang in den Ordner des Zielchats kopieren – dort dürfen ihn genau die Leute dieses Chats öffnen */
async function kopie(pfad: string, chatId: string, vorschau: string | null): Promise<string> {
  const speicher = db().storage.from("chat_attachments"), name = neuerName(pfad);
  let ziel = w.gsraChatMedia.uploadPath(chatId, lage().userId, name);
  const klein = vorschau && w.gsraChatMedia.vorschauPfad(ziel);
  if (klein && (await speicher.copy(vorschau, klein)).error) ziel = w.gsraChatMedia.uploadPath(chatId, lage().userId, name.replace(/^chatv_/, "chat_"));
  const { error } = await speicher.copy(pfad, ziel);
  if (error) throw error;
  return ziel;
}

async function weiterleitenAn(msg: Nachricht, chatId: string): Promise<boolean> {
  const medien = w.gsraChatMedia, speicher = db().storage.from("chat_attachments");
  const zeile: Record<string, unknown> = { chat_id: chatId, sender_id: lage().userId, text: msg.text || "[Medien]", weitergeleitet: true };
  if (msg.sticker) return Boolean(await einfuegen({ ...zeile, sticker: w.gsraSticker.verweis(msg) }, "Der Sticker konnte nicht weitergeleitet werden."));
  try {
    const adresse = async (url: string) => {
      const pfad = medien.pathOf(url);
      if (!pfad) throw new Error("Anhang nicht gefunden");
      return speicher.getPublicUrl(await kopie(pfad, chatId, medien.vorschauPfad(pfad))).data.publicUrl as string;
    };
    if (msg.image_url) zeile.image_url = (await Promise.all(msg.image_url.split(",").map((u) => u.trim()).filter(Boolean).map(adresse))).join(",");
    if (msg.audio_url) Object.assign(zeile, { audio_url: await adresse(msg.audio_url), voice_duration: msg.voice_duration, voice_waveform: msg.voice_waveform, transcript: msg.transcript });
    if (msg.file_path) Object.assign(zeile, { file_path: await kopie(msg.file_path, chatId, null), file_name: msg.file_name, file_meta: msg.file_meta });
  } catch (e) {
    toast((await w.gsraSendeGrund?.(e)) || "Dieser Anhang lässt sich nicht weiterleiten – vielleicht ist er schon abgelaufen.", "error");
    return false;
  }
  return Boolean(await einfuegen(zeile, "Die Nachricht konnte nicht weitergeleitet werden."));
}

const WEITER_HOECHSTENS = 5;
function weiterleiten(msg: Nachricht): void {
  const { box, zu } = fenster("Weiterleiten an …", "fa-share");
  const suche = textFeld("Chat suchen", 60), liste = el("div", "gsra-people-list"), gewaehlt = new Set<string>();
  const vorschau = el("p", "wl-vorschau", msg.audio_url ? "🎤 Sprachnachricht" : ohneFormat(msg.text && msg.text !== "[Medien]" ? msg.text : "Foto oder Video"));
  let unterwegs = false;
  const beschriften = () => { senden.disabled = !gewaehlt.size; senden.textContent = gewaehlt.size > 1 ? `An ${gewaehlt.size} Chats senden` : "Senden"; };
  const senden = knopf("Senden", "primary", async () => {
    senden.disabled = unterwegs = true;
    const ziele = [...gewaehlt];
    let gut = 0;
    for (const id of ziele) {
      const ziel = id === "notizen" ? await w.gsraOrdnung.notizenNummer() : id;
      if (ziel && await weiterleitenAn(msg, ziel)) { gut++; gewaehlt.delete(id); } else break;
    }
    unterwegs = false;
    beschriften();
    if (!gut) return;
    // Nur ein Teil kam an: Der Rest bleibt gewählt, ein zweiter Versuch schickt niemandem etwas doppelt
    if (gewaehlt.size) { zeigen(); toast(`An ${gut} von ${ziele.length} Chats weitergeleitet. Die übrigen sind noch gewählt.`, "info"); return; }
    zu();
    toast(gut === 1 ? (ziele[0] === "notizen" ? "In deinen Notizen gespeichert." : `Weitergeleitet an „${messenger().chats?.().find((c: any) => c.id === ziele[0])?.titel ?? "Chat"}“.`) : `An ${gut} Chats weitergeleitet.`, "success");
  });
  senden.disabled = true;
  const zeigen = () => {
    const wort = suche.value.trim().toLowerCase();
    liste.replaceChildren();
    const ziele = (messenger().chats?.() ?? []) as { id: string; titel: string; bild: string | null; icon: string }[], notizen = ziele.find((c) => c.icon.includes("icon-notizen"));
    // Notizen immer zuerst; gibt es sie noch nicht, legt sie das erste Weiterleiten an
    for (const c of [...(notizen ? [notizen] : w.gsraOrdnung?.kannNotizen() ? [{ id: "notizen", titel: "Notizen", bild: null, icon: "fa-note-sticky icon-notizen" }] : []), ...ziele.filter((c) => c !== notizen)]) {
      if (wort && !c.titel.toLowerCase().includes(wort)) continue;
      const zeile: HTMLElement = w.createPersonRow(c.titel, { icon: c.icon, avatarUrl: c.bild });
      zeile.tabIndex = 0;
      zeile.setAttribute("role", "checkbox");
      const malen = () => { zeile.classList.toggle("wl-an", gewaehlt.has(c.id)); zeile.setAttribute("aria-checked", String(gewaehlt.has(c.id))); };
      const haken = el("span", "wl-haken");
      haken.append(symbol("fa-check"));
      zeile.append(haken);
      malen();
      const klick = () => {
        if (unterwegs) return; // sonst ließe sich noch einmal auf „Senden“ tippen
        if (gewaehlt.has(c.id)) gewaehlt.delete(c.id);
        else if (gewaehlt.size >= WEITER_HOECHSTENS) return toast(`Höchstens ${WEITER_HOECHSTENS} Chats auf einmal.`, "info");
        else gewaehlt.add(c.id);
        malen();
        beschriften();
      };
      zeile.addEventListener("click", klick);
      zeile.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); klick(); } });
      liste.append(zeile);
    }
    if (!liste.childElementCount) liste.append(el("p", "wa-empty-note", "Kein Chat gefunden."));
  };
  suche.addEventListener("input", zeigen);
  const unten = el("div", "gsra-dialog-actions");
  unten.append(knopf("Abbrechen", "secondary", zu), senden);
  box.append(vorschau, suche, liste, unten);
  zeigen();
  suche.focus();
}

// ---------------------------------------------------------------------------------------------------------------------
// Erwähnungen: Vorschläge nach „@“, beim Senden die Nummern der Personen
// ---------------------------------------------------------------------------------------------------------------------
const mitglieder = (): Mitglied[] => (messenger().mitglieder?.() ?? []).filter((m: Mitglied) => m.user_id !== lage().userId);
const darfAlle = () => Boolean(w.gsraGruppen?.gueltig(lage().chatId) && w.gsraGruppen.darf("alle", false));
const WORT = /[\p{L}\p{N}]/u;

/** Wer steht mit @Name im Text? Längere Namen zuerst, damit „Max“ nicht „Max Bremser“ trifft */
/** Rollen, die man hier erwähnen darf (SQL 091), längere Namen zuerst */
const rollen = (): { id: string; name: string; color: string }[] => (w.gsraGruppen?.gueltig(lage().chatId) ? w.gsraGruppen.erwaehnbare?.() ?? [] : []);
function erwaehnungen(text: string): { erwaehnt?: string[]; rollen_erwaehnt?: string[]; alle_erwaehnt?: true } {
  if (!text.includes("@") || !bereit() || !istGruppe()) return {};
  const namen = mitglieder().sort((a, b) => b.username.length - a.username.length), ids = new Set<string>(), gruppen = [...rollen()].sort((a, b) => b.name.length - a.name.length), rids = new Set<string>();
  let alle = false;
  for (let i = text.indexOf("@"); i >= 0; i = text.indexOf("@", i + 1)) {
    if (WORT.test(text[i - 1] ?? "")) continue; // E-Mail-Adresse
    const rest = text.slice(i + 1).toLowerCase(), endet = (n: number) => !WORT.test(text[i + 1 + n] ?? "");
    const wer = namen.find((m) => rest.startsWith(m.username.toLowerCase()) && endet(m.username.length));
    const rolle = gruppen.find((r) => rest.startsWith(r.name.toLowerCase()) && endet(r.name.length));
    if (rolle && (!wer || rolle.name.length > wer.username.length)) rids.add(rolle.id);
    else if (wer) ids.add(wer.user_id);
    else if (rest.startsWith("alle") && endet(4) && darfAlle()) alle = true;
  }
  return { ...(ids.size ? { erwaehnt: [...ids].slice(0, 20) } : {}), ...(rids.size ? { rollen_erwaehnt: [...rids].slice(0, 5) } : {}), ...(alle ? { alle_erwaehnt: true as const } : {}) };
}

/** Text einer Nachricht zeigen, erwähnte Namen hervorgehoben */
function text(ziel: HTMLElement, inhalt: string, msg: Nachricht): void {
  const ich = lage().userId, namen: Erwaehnt[] = (msg.erwaehnt ?? []).map((id) => ({ id, name: String(messenger().name?.(id) ?? ""), ich: id === ich }));
  if (msg.alle_erwaehnt) namen.push({ id: null, name: "alle", ich: true });
  for (const id of msg.rollen_erwaehnt ?? []) { const r = w.gsraGruppen?.rolleName?.(id); if (r) namen.push({ id: null, name: String(r.name), ich: (w.gsraGruppen.meineRollen?.() ?? []).includes(id) }); }
  chatText(ziel, inhalt, namen);
  ziel.classList.toggle("nur-emoji", NUR_EMOJI.test(inhalt));
  ziel.querySelectorAll<HTMLElement>(".chat-erwaehnung[data-person]").forEach((s) => s.addEventListener("click", (e) => {
    if (document.body.classList.contains("multi-select-active") || s.dataset.person === ich) return;
    e.stopPropagation();
    w.openUserProfile?.(s.dataset.person, { chatId: msg.chat_id, messageId: msg.id });
  }));
}

function vorschlaege(): void {
  const feld = document.getElementById("messageInput") as HTMLTextAreaElement | null, form = document.getElementById("chatForm");
  if (!feld || !form) return;
  const liste = el("div", "erw-liste");
  liste.hidden = true;
  liste.setAttribute("role", "listbox");
  liste.setAttribute("aria-label", "Vorschläge");
  form.append(liste);
  let stelle = 0, von = -1, lauf = 0, treffer: { name: string; erklaert: string; ein: string }[] = []; // ein = was im Text landet
  const zu = () => { liste.hidden = true; von = -1; };
  const einsetzen = (ein: string) => {
    if (von < 0) return;
    const bis = feld.selectionStart, danach = feld.value.slice(bis);
    feld.value = `${feld.value.slice(0, von)}${ein} ${danach.replace(/^ /, "")}`;
    feld.selectionStart = feld.selectionEnd = von + ein.length + 1;
    zu();
    feld.focus();
  };
  const malen = () => {
    liste.replaceChildren(...treffer.map((t, i) => {
      const b = el("button", i === stelle ? "aktiv" : "");
      b.type = "button";
      b.setAttribute("role", "option");
      b.setAttribute("aria-selected", String(i === stelle));
      b.append(el("strong", "", t.name));
      if (t.erklaert) b.append(el("small", "", t.erklaert));
      b.addEventListener("mousedown", (e) => { e.preventDefault(); einsetzen(t.ein); });
      return b;
    }));
    liste.hidden = !treffer.length;
  };
  const suchen = () => {
    const vor = feld.value.slice(0, feld.selectionStart), at = vor.lastIndexOf("@"), nr = ++lauf;
    // „:daumen“: Emojis nach ihrem deutschen Namen (src/chat-emoji.ts)
    const emoji = /(?:^|[\s(]):([\p{L}\d_]{2,20})$/u.exec(vor);
    if (emoji) {
      von = vor.length - emoji[1].length - 1;
      void import("./chat-emoji").then((m) => m.emojiSuchen(emoji[1])).then((gefunden) => {
        if (nr !== lauf) return; // inzwischen wurde weitergetippt
        treffer = gefunden.map(([zeichen, name]) => ({ name: `${zeichen}  ${name}`, erklaert: "", ein: zeichen }));
        stelle = 0;
        malen();
      });
      return;
    }
    const wort = at < 0 ? "" : vor.slice(at + 1);
    if (at < 0 || !bereit() || !istGruppe() || WORT.test(vor[at - 1] ?? "") || wort.length > 24 || /\n/.test(wort)) return zu();
    const klein = wort.toLowerCase();
    treffer = mitglieder().filter((m) => m.username.toLowerCase().startsWith(klein) || (klein.length > 1 && m.username.toLowerCase().includes(klein))).slice(0, 6).map((m) => ({ name: `@${m.username}`, erklaert: "", ein: `@${m.username}` }));
    const spitz = (m: Mitglied): string => w.gsraGruppen?.spitzname?.(m.user_id) ?? "";
    for (const m of klein ? mitglieder().filter((x) => spitz(x).toLowerCase().startsWith(klein) && !treffer.some((y) => y.ein === `@${x.username}`)).slice(0, 3) : []) treffer.push({ name: `@${m.username}`, erklaert: `hier: ${spitz(m)}`, ein: `@${m.username}` });
    for (const r of rollen().filter((x) => x.name.toLowerCase().startsWith(klein)).slice(0, 5)) treffer.push({ name: `@${r.name}`, erklaert: "benachrichtigt alle mit dieser Rolle", ein: `@${r.name}` });
    if (darfAlle() && "alle".startsWith(klein)) treffer.push({ name: "@alle", erklaert: "benachrichtigt jedes Mitglied", ein: "@alle" });
    if (!treffer.length || (treffer.length === 1 && treffer[0].ein.toLowerCase() === `@${klein}`)) return zu();
    von = at;
    stelle = 0;
    malen();
  };
  feld.addEventListener("input", suchen);
  feld.addEventListener("click", suchen);
  feld.addEventListener("blur", () => setTimeout(zu, 150));
  // Vor dem Senden mit der Eingabetaste (messenger.js): Solange die Liste offen ist, wählt die Taste einen Namen
  feld.addEventListener("keydown", (e) => {
    if (liste.hidden) return; // Formatierung und andere Tasten: src/chat-schreiben.ts
    if (e.key === "ArrowDown" || e.key === "ArrowUp") stelle = (stelle + (e.key === "ArrowDown" ? 1 : treffer.length - 1)) % treffer.length;
    else if (e.key === "Enter" || e.key === "Tab") einsetzen(treffer[stelle].ein);
    else if (e.key === "Escape") zu();
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!liste.hidden) malen();
  }, true);
}

// ---------------------------------------------------------------------------------------------------------------------
// Chat stummschalten
// ---------------------------------------------------------------------------------------------------------------------
const istStumm = (chat: { stumm_bis?: string | null }) => Boolean(chat.stumm_bis && new Date(chat.stumm_bis).getTime() > Date.now());
const stummText = (chat: { stumm_bis?: string | null }) => (!istStumm(chat) ? "Stummschalten" : new Date(chat.stumm_bis!).getTime() - Date.now() > 366 * 86_400_000 ? "Stummgeschaltet" : `Stumm bis ${zeit(chat.stumm_bis!)}`);

async function stummschalten(chat: { id: string; stumm_bis?: string | null }): Promise<boolean> {
  const an = istStumm(chat);
  const wahl = await w.showDialog({
    icon: "fa-bell-slash", title: "Chat stummschalten", message: "Neue Nachrichten kommen weiter an, melden sich aber nicht mehr. Wirst du mit @ erwähnt, erfährst du es trotzdem.",
    choices: [...(an ? [{ value: 0, text: "Stummschaltung aufheben" }] : []), { value: 1, text: "1 Stunde" }, { value: 8, text: "8 Stunden" }, { value: 168, text: "7 Tage" }, { value: 87600, text: "Immer" }], cancelText: "Abbrechen",
  });
  if (wahl === null || wahl === undefined || wahl === false) return false;
  const antwort = await holen<string | null>("chat_mute", { _chat: chat.id, _stunden: Number(wahl) });
  if (!antwort) return false;
  chat.stumm_bis = antwort.data;
  toast(Number(wahl) ? "Dieser Chat ist jetzt stumm." : "Dieser Chat meldet sich wieder.", "success");
  return true;
}

// ---------------------------------------------------------------------------------------------------------------------
// Medien, Links und Setups eines Chats
// ---------------------------------------------------------------------------------------------------------------------
function medienUebersicht(chat: { id: string }): void {
  const { box, zu } = fenster("Medien, Links und Setups", "fa-photo-film", "gr-breit"), reiter = el("div", "gr-reiter"), inhalt = el("div", "mu-inhalt");
  reiter.setAttribute("role", "tablist");
  box.append(reiter, inhalt);
  const basis = (felder: string) => db().from("messages").select(felder).eq("chat_id", chat.id);
  const wann = (iso: string) => new Date(iso).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
  const springen = (id: string) => { zu(); w.closeChatInfo?.(); void w.jumpToMessage?.(id); };
  let runde = 0;

  const medien = async (n: number) => {
    const { data, error } = await basis("id, sender_id, image_url, created_at").not("image_url", "is", null).order("created_at", { ascending: false }).limit(60);
    if (error) throw error; // sonst hieße es „noch keine geteilt“
    const m = w.gsraChatMedia, alle = ((data ?? []) as Nachricht[]).flatMap((z) => String(z.image_url).split(",").map((u) => u.trim()).filter(Boolean).map((adresse) => ({ adresse, z })));
    await m?.sign?.(alle.map((x) => x.adresse));
    if (n !== runde) return;
    if (!alle.length) return leer("Hier wurden noch keine Fotos oder Videos geteilt.");
    const gitter = el("div", "mu-gitter");
    const stuecke = alle.map(({ adresse, z }) => {
      const klein = m?.thumbOf?.(adresse), url = m?.url?.(adresse) ?? adresse, video = Boolean(w.isVideoUrl?.(adresse) || w.isVideoUrl?.(url));
      return { url, adresse, thumb: klein ? m.url(klein) : null, video, msgId: z.id, sender: z.sender_id === lage().userId ? "Du" : messenger().name?.(z.sender_id) ?? "Fahrer", date: new Date(z.created_at), albumIndex: 0, albumSize: 1 };
    });
    stuecke.forEach((s, i) => {
      const b = el("button", s.video ? "mu-video" : "");
      b.type = "button";
      b.title = `${s.sender}, ${wann(s.date.toISOString())}`;
      if (s.thumb || !s.video) {
        const bild = el("img");
        bild.loading = "lazy";
        bild.alt = s.video ? "Video" : "Foto";
        bild.src = s.thumb ?? s.url;
        b.append(bild);
      }
      if (s.video) b.append(symbol("fa-play"));
      b.addEventListener("click", () => w.openMediaViewer?.(stuecke, i));
      gitter.append(b);
    });
    inhalt.replaceChildren(gitter);
  };
  const links = async (n: number) => {
    const { data, error } = await basis("id, sender_id, text, created_at").ilike("text", "%http%").order("created_at", { ascending: false }).limit(60);
    if (error) throw error;
    if (n !== runde) return;
    const zeilen: HTMLElement[] = [];
    for (const z of (data ?? []) as Nachricht[]) for (const treffer of String(z.text).match(/https?:\/\/[^\s<>"'`]+/gi) ?? []) {
      const zeile = el("div", "gr-rolle"), t = el("div", "gr-rolle-name"), a = el("span", "mu-link");
      w.gsraTextMitLinks?.(a, treffer);
      t.append(a, el("small", "", `${z.sender_id === lage().userId ? "Du" : messenger().name?.(z.sender_id) ?? "Fahrer"} · ${wann(z.created_at)}`));
      zeile.append(symbol("fa-link"), t, kleinerKnopf("fa-arrow-right", "Zur Nachricht", "", true, () => springen(z.id)));
      zeilen.push(zeile);
    }
    if (!zeilen.length) return leer("Hier wurden noch keine Links geteilt.");
    inhalt.replaceChildren(...zeilen);
  };
  const dateien = async (n: number) => {
    const { data, error } = await basis("id, sender_id, file_name, created_at").not("file_path", "is", null).order("created_at", { ascending: false }).limit(60);
    if (error) throw error;
    if (n !== runde) return;
    const zeilen = ((data ?? []) as Nachricht[]).map((z) => {
      const zeile = el("div", "gr-rolle"), t = el("div", "gr-rolle-name");
      t.append(el("strong", "", z.file_name || "Setup"), el("small", "", `${z.sender_id === lage().userId ? "Du" : messenger().name?.(z.sender_id) ?? "Fahrer"} · ${wann(z.created_at)}`));
      zeile.append(symbol("fa-sliders"), t, kleinerKnopf("fa-arrow-right", "Zur Nachricht", "", true, () => springen(z.id)));
      return zeile;
    });
    if (!zeilen.length) return leer("Hier wurden noch keine Setups geteilt.");
    inhalt.replaceChildren(...zeilen);
  };
  const leer = (satz: string) => inhalt.replaceChildren(el("p", "gr-leer", satz));
  const seiten: [string, (n: number) => Promise<void>][] = [["Medien", medien], ["Links", links], ["Setups", dateien]];
  const knoepfe = seiten.map(([name, laden]) => {
    const b = el("button", "", name);
    b.type = "button";
    b.setAttribute("role", "tab");
    b.addEventListener("click", () => {
      knoepfe.forEach((x) => { x.classList.toggle("aktiv", x === b); x.setAttribute("aria-selected", String(x === b)); });
      leer("Wird geladen …");
      const n = ++runde;
      laden(n).catch(() => { if (n === runde) leer("Das hat gerade nicht geklappt. Bitte versuche es noch einmal."); });
    });
    reiter.append(b);
    return b;
  });
  knoepfe[0].click();
}

w.gsraChatExtras = { bereit, umfrageKarte, umfrageErstellen, weiterleiten, erwaehnungen, text, istStumm, stummText, stummschalten, medienUebersicht };
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", vorschlaege); else vorschlaege();
