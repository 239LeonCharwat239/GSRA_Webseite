// Messenger: alles rund ums Lesen (SQL 085) – Trennlinie „Neue Nachrichten“, Knopf nach unten, Suche im Chat mit Filtern und
// Sprung zu einem Datum, Sternchen und Erinnerungen, „Gelesen von“, Doppelklick, Wischen zum Antworten und „Löschen rückgängig“.
// Einstieg für messenger.html: lädt Entwürfe (chat-ablage), Ordnung (chat-ordnung) und Schreiben (chat-schreiben) mit.
// messenger.js benutzt window.gsraLesen. Gesucht wird nur auf Wunsch; sonst kommt keine Abfrage dazu.

import { beiStart, kann085, type Geplant, type Kurz } from "./chat-ablage";
import { aussehen, chatTitel, istNotizen } from "./chat-ordnung";
import { geplantAendern, geplante, geplantJetzt, geplantWeg, wann, zeitWahl } from "./chat-schreiben";
import { kommende, termineMoeglich, kalender } from "./chat-termine";
import { ohneFormat } from "./chat-text";
import { db, el, fenster, kleinerKnopf, knopf, lage, messenger, rufen, symbol, toast, w } from "./gruppen-fenster";

interface Nachricht { id: string; chat_id: string; channel_id?: string | null; sender_id: string | null; text: string | null; created_at: string; image_url?: string | null; audio_url?: string | null; file_name?: string | null; transcript?: string | null; system_art?: string | null }
const verlauf = document.getElementById("chatMessages");
const ms = (t: string) => new Date(t).getTime();
const blase = (id: string) => document.getElementById(`msg-${id}`);
const huelle = (id: string) => blase(id)?.parentElement ?? null;
const ruhig = () => document.documentElement.hasAttribute("data-ruhig") || matchMedia("(prefers-reduced-motion: reduce)").matches;
const vorschau = (m: { text: string | null; datei?: boolean; sprache?: boolean }) => (m.sprache ? "🎤 Sprachnachricht" : m.text && m.text !== "[Medien]" ? ohneFormat(m.text) : m.datei ? "📷 Foto oder Video" : "Nachricht");

// ---------------------------------------------------------------------------------------------------------------------
// Trennlinie „Neue Nachrichten“ und Knopf nach unten
// ---------------------------------------------------------------------------------------------------------------------
let ort = "", neuAb: number | null = null, gesehen = 0, ziel = false;
const fremde = (ab: number): Nachricht[] => (messenger().verlauf?.().messages ?? []).filter((m: Nachricht) => m.sender_id !== lage().userId && !m.system_art && ms(m.created_at) > ab && huelle(m.id));
const unten = () => !verlauf || verlauf.scrollHeight - verlauf.scrollTop - verlauf.clientHeight < 120;

const nachUnten = el("button", "ls-unten");
nachUnten.type = "button";
nachUnten.hidden = true;
nachUnten.append(symbol("fa-chevron-down"));
const zahl = el("span", "ls-zahl");
nachUnten.append(zahl);
nachUnten.addEventListener("click", () => { verlauf!.scrollTo({ top: verlauf!.scrollHeight, behavior: ruhig() ? "auto" : "smooth" }); });
function knopfZeigen(): void {
  if (!verlauf) return;
  const da = unten();
  if (da) { const l = messenger().verlauf?.().messages as Nachricht[] | undefined; if (l?.length) gesehen = Math.max(gesehen, ms(l[l.length - 1].created_at)); }
  const n = da ? 0 : fremde(gesehen).length;
  nachUnten.hidden = da;
  zahl.hidden = !n;
  zahl.textContent = n > 99 ? "99+" : String(n);
  const text = n ? `Nach unten, ${n === 1 ? "1 neue Nachricht" : `${n} neue Nachrichten`}` : "Nach unten";
  nachUnten.title = "Nach unten";
  nachUnten.setAttribute("aria-label", text);
}

/** messenger.js: Der Verlauf wurde neu gezeichnet */
function gezeichnet(): void {
  if (!verlauf) return;
  const hier = messenger().ort?.() ?? "", chat = messenger().chat?.();
  if (hier !== ort) {
    ort = hier;
    neuAb = typeof chat?.neuAb === "number" ? chat.neuAb : null;
    gesehen = 0;
    ziel = neuAb !== null;
  }
  if (chat) delete chat.neuAb;
  verlauf.querySelector(".ls-neu")?.remove();
  const neue = neuAb === null ? [] : fremde(neuAb), erste = neue[0] && huelle(neue[0].id);
  if (erste) {
    const strich = el("div", "ls-neu");
    strich.setAttribute("role", "separator");
    strich.append(el("span", "", neue.length === 1 ? "1 neue Nachricht" : `${neue.length} neue Nachrichten`));
    erste.before(strich);
    // Beim Öffnen: Passt das Neue nicht auf den Schirm, dort anfangen zu lesen, wo man aufgehört hat
    const oben = () => { verlauf.scrollTop += strich.getBoundingClientRect().top - verlauf.getBoundingClientRect().top - 60; knopfZeigen(); };
    if (ziel && verlauf.scrollHeight - strich.offsetTop > verlauf.clientHeight) { oben(); setTimeout(() => { if (strich.isConnected) oben(); }, 60); }
  }
  if (messenger().verlauf?.().messages.length) ziel = false;
  knopfZeigen();
  for (const id of wegWartend.keys()) wegZeigen(id);
}
/** Selbst geschrieben: Das Neue ist gelesen */
function geantwortet(): void { neuAb = null; }

// ---------------------------------------------------------------------------------------------------------------------
// Suche im Chat
// ---------------------------------------------------------------------------------------------------------------------
type Art = "" | "bilder" | "sprache" | "dateien" | "links";
const ARTEN: [Art, string, string][] = [["", "Alles", "fa-align-left"], ["bilder", "Fotos und Videos", "fa-image"], ["sprache", "Sprache", "fa-microphone"], ["dateien", "Setups", "fa-sliders"], ["links", "Links", "fa-link"]];
let suchfeld: HTMLElement | null = null;
const schuetzen = (t: string) => t.replace(/[\\%_]/g, "\\$&");
function sucheZu(): void { suchfeld?.remove(); suchfeld = null; }
function suche(): void {
  const chat = messenger().chat?.(), kopf = document.getElementById("chatHeader");
  if (!chat || !kopf) return;
  if (suchfeld) { suchfeld.querySelector("input")?.focus(); return; }
  const kasten = el("div", "ls-suche"), oben = el("div", "ls-suche-oben"), eingabe = el("input", "gsra-dialog-input"), reihe = el("div", "ls-arten"), treffer = el("div", "ls-treffer");
  let art: Art = "", person = "", lauf = 0, uhr = 0;
  eingabe.type = "search";
  eingabe.placeholder = istNotizen(chat) ? "In den Notizen suchen" : "Im Chat suchen";
  eingabe.setAttribute("aria-label", eingabe.placeholder);
  const datum = el("input");
  datum.type = "date";
  datum.title = "Zu einem Tag springen";
  datum.setAttribute("aria-label", "Zu einem Tag springen");
  datum.max = new Date().toLocaleDateString("sv-SE");
  datum.addEventListener("change", () => { const tag = datum.value; if (tag) { datum.value = ""; void zumTag(tag); } });
  oben.append(symbol("fa-magnifying-glass"), eingabe, datum, kleinerKnopf("fa-xmark", "Suche schließen", "", true, sucheZu));
  const leute: { user_id: string; username: string }[] = messenger().mitglieder?.() ?? [];
  for (const [id, text, icon] of ARTEN) {
    const b = el("button");
    b.type = "button";
    b.append(symbol(icon), el("span", "", text));
    b.addEventListener("click", () => { art = id; malen(); void suchen(); });
    b.dataset.art = id;
    reihe.append(b);
  }
  if (leute.length > 1) {
    const wahl = el("select");
    wahl.setAttribute("aria-label", "Von wem");
    wahl.append(new Option("Von allen", ""), ...leute.slice(0, 200).map((m) => new Option(m.user_id === lage().userId ? "Von mir" : `Von ${m.username}`, m.user_id)));
    wahl.addEventListener("change", () => { person = wahl.value; void suchen(); });
    reihe.append(wahl);
  }
  const malen = () => reihe.querySelectorAll<HTMLElement>("button").forEach((b) => { b.classList.toggle("aktiv", b.dataset.art === art); b.setAttribute("aria-pressed", String(b.dataset.art === art)); });
  const suchen = async () => {
    const wort = eingabe.value.trim(), nr = ++lauf;
    if (wort.length < 2 && !art && !person) { treffer.replaceChildren(); treffer.hidden = true; return; }
    let f = db().from("messages").select("id, chat_id, channel_id, sender_id, text, created_at, image_url, audio_url, transcript, file_name").eq("chat_id", chat.id).is("system_art", null);
    if (w.gsraKanaele) f = w.gsraKanaele.filter(f, chat.id);
    if (wort.length >= 2) f = f.ilike("text", `%${schuetzen(wort)}%`);
    if (person) f = f.eq("sender_id", person);
    if (art === "bilder") f = f.not("image_url", "is", null);
    else if (art === "sprache") f = f.not("audio_url", "is", null);
    else if (art === "dateien") f = f.not("file_name", "is", null);
    else if (art === "links") f = f.ilike("text", "%http%");
    const { data, error } = await f.order("created_at", { ascending: false }).limit(40);
    if (nr !== lauf || !kasten.isConnected) return;
    treffer.hidden = false;
    if (error) return treffer.replaceChildren(el("p", "gr-leer", "Die Suche hat gerade nicht geklappt."));
    const gut = (data as Nachricht[]).filter((m) => !/^(Du hast diese Nachricht gelöscht|Diese Nachricht wurde )/.test(m.text ?? ""));
    treffer.replaceChildren(...(gut.length ? gut.map((m) => eintrag({ id: m.id, name: name(m.sender_id), am: m.created_at, text: vorschau({ text: m.text, datei: !!m.image_url, sprache: !!m.audio_url }), wort }, () => { void w.jumpToMessage(m.id); if (innerWidth < 900) sucheZu(); })) : [el("p", "gr-leer", "Nichts gefunden.")]));
  };
  eingabe.addEventListener("input", () => { clearTimeout(uhr); uhr = window.setTimeout(suchen, 350); });
  kasten.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); sucheZu(); } });
  treffer.hidden = true;
  kasten.append(oben, reihe, treffer);
  kopf.after(kasten);
  suchfeld = kasten;
  malen();
  eingabe.focus();
}
const name = (id: string | null) => (id === lage().userId ? "Du" : id ? messenger().name?.(id) ?? "Fahrer" : "GSRA");

/** Zeile in einer Liste von Nachrichten; das gesuchte Wort ist hervorgehoben */
function eintrag(m: { id: string; name: string; am: string; text: string; wort?: string; ort?: string }, tun: () => void, dazu: HTMLElement[] = []): HTMLElement {
  const z = el("div", "ls-eintrag"), b = el("button", "kn-pinzeile"), oben = el("strong", "", m.name), text = el("span"), kurz = m.text.slice(0, 400), i = m.wort ? kurz.toLowerCase().indexOf(m.wort.toLowerCase()) : -1;
  b.type = "button";
  oben.append(el("small", "", `${m.ort ? ` · ${m.ort}` : ""} · ${wann(m.am)}`));
  if (i >= 0) { const von = Math.max(0, i - 40); text.append(von ? "…" : "", kurz.slice(von, i), el("mark", "", kurz.slice(i, i + m.wort!.length)), kurz.slice(i + m.wort!.length)); } else text.textContent = kurz;
  b.append(oben, text);
  b.addEventListener("click", tun);
  z.append(b, ...dazu);
  return z;
}

/** Zum ersten Eintrag eines Tages (oder des nächsten danach). Liegt er sehr weit zurück, zeigt ein Fenster die Nachrichten dieses Tages. */
async function zumTag(tag: string): Promise<void> {
  const chat = messenger().chat?.(), ab = new Date(`${tag}T00:00:00`);
  if (!chat || isNaN(ab.getTime())) return;
  const frage = (spalten: string, opt?: object) => { const f = db().from("messages").select(spalten, opt).eq("chat_id", chat.id); return (w.gsraKanaele ? w.gsraKanaele.filter(f, chat.id) : f).gte("created_at", ab.toISOString()); };
  const { data, error } = await frage("id, sender_id, text, created_at, image_url, audio_url").order("created_at", { ascending: true }).limit(100);
  if (error) return toast("Das hat gerade nicht geklappt. Bitte versuche es noch einmal.", "error");
  if (!data?.length) return toast("Ab diesem Tag gibt es keine Nachrichten.", "info");
  const { count } = data.length < 100 ? { count: data.length } : await frage("id", { count: "exact", head: true });
  if ((count ?? 0) <= 900) return w.jumpToMessage(data[0].id);
  const erster = new Date(data[0].created_at), { box } = fenster(erster.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" }), "fa-calendar-day", "gr-breit"), liste = el("div", "kn-pinliste");
  for (const m of data as Nachricht[]) {
    if (new Date(m.created_at).toDateString() !== erster.toDateString()) break;
    const z = el("div", "ls-tag");
    z.append(el("strong", "", `${name(m.sender_id)} · ${new Date(m.created_at).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}`), el("span", "", vorschau({ text: m.text, datei: !!m.image_url, sprache: !!m.audio_url })));
    liste.append(z);
  }
  box.append(liste);
}

// ---------------------------------------------------------------------------------------------------------------------
// Sternchen und Erinnerungen
// ---------------------------------------------------------------------------------------------------------------------
const gemerkt = new Set<string>();
let erinnern: Kurz[] = [];
function sternZeigen(id: string): void {
  const fuss = blase(id)?.querySelector(".message-footer"), da = fuss?.querySelector(".ls-stern"), wecker = fuss?.querySelector(".ls-wecker"), uhr = erinnern.find((k) => String(k.id) === String(id));
  if (!fuss) return;
  if (gemerkt.has(String(id)) && !da) { const s = symbol("fa-star"); s.classList.add("ls-stern"); s.title = "Gemerkt"; fuss.prepend(s); } else if (!gemerkt.has(String(id))) da?.remove();
  wecker?.remove();
  if (uhr) { const s = symbol("fa-bell"); s.classList.add("ls-wecker"); s.title = `Erinnerung ${wann(uhr.faellig!)}`; fuss.prepend(s); }
}
async function merken(id: string, an: boolean): Promise<void> {
  if (an) gemerkt.add(String(id)); else gemerkt.delete(String(id));
  sternZeigen(id);
  if (await rufen("nachricht_merken", { _message: id, _an: an })) { if (an) toast("Gemerkt. Du findest es im Menü unter „Gemerkt und geplant“.", "success"); return; }
  if (an) gemerkt.delete(String(id)); else gemerkt.add(String(id));
  sternZeigen(id);
}

function erinnernFragen(m: Kurz): void {
  const da = erinnern.find((k) => k.id === m.id), { box, zu } = fenster("Woran soll ich dich erinnern?", "fa-bell"), wahl = zeitWahl(5, da && ms(da.faellig!) > Date.now() ? da.faellig : undefined), u = el("div", "gsra-dialog-actions");
  box.querySelector(".gsra-dialog-title")!.textContent = "Erinnere mich";
  if (da) u.append(knopf("Nicht erinnern", "secondary", async () => { zu(); await erinnerungSetzen(m, null); }));
  u.append(knopf("Erinnern", "primary", async () => {
    const am = wahl.wert();
    if (!am) return toast("Bitte wähle einen Zeitpunkt, der noch kommt.", "info");
    zu();
    if (await erinnerungSetzen(m, am.toISOString())) toast(`Du wirst ${wann(am)} erinnert. Der Menüpunkt „Messenger“ leuchtet dann.`, "success");
  }));
  box.append(el("p", "wl-vorschau", vorschau(m)), wahl.feld, u);
}
async function erinnerungSetzen(m: Kurz, am: string | null): Promise<boolean> {
  if (!(await rufen("nachricht_erinnern", { _message: m.id, _am: am }))) return false;
  erinnern = [...erinnern.filter((k) => k.id !== m.id), ...(am ? [{ ...m, faellig: am }] : [])].sort((a, b) => a.faellig!.localeCompare(b.faellig!));
  sternZeigen(m.id);
  wecken();
  return true;
}
let wecker = 0, gezeigt: HTMLElement | null = null;
/** Fällige Erinnerung zeigen; die nächste weckt eine Uhr auf dem Gerät – ohne Abfrage */
function wecken(): void {
  clearTimeout(wecker);
  const faellig = erinnern.filter((k) => ms(k.faellig!) <= Date.now()), naechste = erinnern.find((k) => ms(k.faellig!) > Date.now());
  if (naechste) wecker = window.setTimeout(wecken, Math.min(ms(naechste.faellig!) - Date.now() + 200, 6 * 3_600_000));
  gezeigt?.remove();
  gezeigt = null;
  const m = faellig[0];
  if (!m) return;
  const karte = el("div", "ls-erinnerung"), text = el("button", "ls-erinnerung-text"), reihe = el("div", "ls-erinnerung-knoepfe");
  karte.setAttribute("role", "alert");
  text.type = "button";
  text.append(el("strong", "", faellig.length > 1 ? `Erinnerung (1 von ${faellig.length})` : "Erinnerung"), el("span", "", `${m.name ? `${m.von === lage().userId ? "Du" : m.name}: ` : ""}${vorschau(m)}`));
  const oeffnen = () => { void erinnerungSetzen(m, null); void zurNachricht(m); };
  text.addEventListener("click", oeffnen);
  reihe.append(knopf("Später", "secondary", () => erinnernFragen(m)), knopf("Erledigt", "secondary", () => void erinnerungSetzen(m, null)), knopf("Ansehen", "primary", oeffnen));
  karte.append(symbol("fa-bell"), text, reihe);
  document.querySelector(".wa-container")?.append(karte);
  gezeigt = karte;
}
/** Chat öffnen (falls nötig) und zur Nachricht springen */
async function zurNachricht(m: { id: string; chat: string }): Promise<void> {
  if (lage().chatId !== m.chat && !messenger().chatOeffnen?.(m.chat)) return toast("Dieser Chat ist für dich nicht mehr verfügbar.", "info");
  for (let i = 0; i < 50 && messenger().verlauf?.().chatId !== m.chat; i++) await new Promise((r) => setTimeout(r, 100));
  await w.jumpToMessage(m.id);
}

/** Ein Fenster für alles, was man sich aufgehoben hat */
type Seite = "gemerkt" | "erinnern" | "geplant" | "termine";
function sammlung(start: Seite = "gemerkt"): void {
  const { box, zu } = fenster("Gemerkt und geplant", "fa-bookmark", "gr-breit"), reiter = el("div", "gr-reiter"), liste = el("div", "kn-pinliste");
  const seiten: [Seite, string][] = [["gemerkt", "Gemerkt"], ["erinnern", "Erinnerungen"], ["geplant", "Geplant"], ...(termineMoeglich() ? [["termine", "Termine"] as [Seite, string]] : [])];
  let seite: Seite = start;
  const wo = (chat: string) => (messenger().alle?.().some((c: any) => c.id === chat) ? chatTitel(chat) : "");
  const leer = (text: string) => liste.replaceChildren(el("p", "gr-leer", text));
  const geh = (m: Kurz) => { zu(); void zurNachricht(m); };
  const laden = async (vor: string | null) => {
    const { data, error } = await db().rpc("gemerkte_liste", { _vor: vor });
    if (seite !== "gemerkt" || !box.isConnected) return;
    if (error) return leer("Das hat gerade nicht geklappt. Bitte versuche es noch einmal.");
    const alle = data as Kurz[];
    if (!vor && !alle.length) return leer("Noch nichts gemerkt. Im Menü einer Nachricht findest du „Merken“.");
    if (!vor) liste.replaceChildren();
    for (const m of alle) { const z = eintrag({ id: m.id, name: name(m.von), am: m.am, text: vorschau(m), ort: wo(m.chat) }, () => geh(m), [kleinerKnopf("fa-star", "Nicht mehr merken", "", true, () => { void merken(m.id, false); z.remove(); })]); z.querySelector(".wa-icon-btn")?.classList.add("ls-an"); liste.append(z); }
    if (alle.length === 50) { const mehr = knopf("Weitere laden", "secondary", () => { mehr.remove(); void laden(alle[49].gemerkt!); }); liste.append(mehr); }
  };
  const malen = () => {
    reiter.querySelectorAll("button").forEach((b, i) => { b.classList.toggle("aktiv", seiten[i][0] === seite); b.setAttribute("aria-pressed", String(seiten[i][0] === seite)); });
    if (seite === "gemerkt") { leer("Wird geladen …"); return void laden(null); }
    if (seite === "erinnern") {
      if (!erinnern.length) return leer("Keine Erinnerungen. Im Menü einer Nachricht findest du „Erinnern“.");
      return liste.replaceChildren(...erinnern.map((m) => eintrag({ id: m.id, name: `Erinnerung ${wann(m.faellig!)}`, am: m.am, text: vorschau(m), ort: wo(m.chat) }, () => geh(m), [kleinerKnopf("fa-pen", "Zeit ändern", "", true, () => { zu(); erinnernFragen(m); }), kleinerKnopf("fa-trash", "Löschen", "", true, async () => { if (await erinnerungSetzen(m, null)) malen(); })])));
    }
    if (seite === "termine") {
      leer("Wird geladen …");
      return void kommende().then((t) => {
        if (seite !== "termine" || !box.isConnected) return;
        if (!t) return leer("Das hat gerade nicht geklappt. Bitte versuche es noch einmal.");
        if (!t.length) return leer("Keine Termine. Über die Büroklammer im Chat legst du einen an.");
        liste.replaceChildren(kalender(t, wo, (x) => { zu(); void zurNachricht(x); }));
      });
    }
    const g = geplante();
    if (!g.length) return leer("Nichts geplant. Nachricht schreiben, dann den Senden-Knopf gedrückt halten oder mit rechts anklicken.");
    liste.replaceChildren(...g.map((x: Geplant) => {
      const z = el("div", "ls-eintrag ls-geplant"), t = el("div", "kn-pinzeile"), oben = el("strong", "", wo(x.chat_id) || "Chat"), reihe = el("div", "ls-geplant-knoepfe");
      oben.append(el("small", "", ` · ${wann(x.senden_am)}${x.leise ? " · leise" : ""}`));
      t.append(oben, el("span", "", ohneFormat(x.text)));
      if (x.fehler) t.append(el("small", "ls-fehler", `Nicht gesendet: ${x.fehler}`));
      reihe.append(kleinerKnopf("fa-paper-plane", "Jetzt senden", "", true, async () => { await geplantJetzt(x); malen(); }), kleinerKnopf("fa-pen", "Ändern", "", true, () => { zu(); geplantAendern(x); }), kleinerKnopf("fa-trash", "Löschen", "", true, async () => { await geplantWeg(x); malen(); }));
      z.append(t, reihe);
      return z;
    }));
  };
  for (const [id, text] of seiten) { const b = el("button", "", text); b.type = "button"; b.addEventListener("click", () => { seite = id; malen(); }); reiter.append(b); }
  box.append(reiter, liste);
  malen();
}

// ---------------------------------------------------------------------------------------------------------------------
// Menü, Doppelklick und Wischen an der einzelnen Nachricht
// ---------------------------------------------------------------------------------------------------------------------
const alsKurz = (m: Nachricht): Kurz => ({ id: m.id, chat: m.chat_id, kanal: m.channel_id ?? null, text: m.text ?? "", am: m.created_at, von: m.sender_id, name: m.sender_id ? messenger().name?.(m.sender_id) ?? null : null, datei: !!m.image_url, sprache: !!m.audio_url });
/** Weitere Einträge für das Nachrichtenmenü: [Symbol, Text, Funktion, gleich sichtbar] */
function menue(m: Nachricht, eigene: boolean): [string, string, () => void, boolean][] {
  const liste: [string, string, () => void, boolean][] = [], chat = messenger().chat?.();
  if (kann085()) {
    const an = gemerkt.has(String(m.id));
    liste.push(["fa-star", an ? "Nicht mehr merken" : "Merken", () => void merken(m.id, !an), true]);
    liste.push(["fa-bell", erinnern.some((k) => k.id === m.id) ? "Erinnerung ändern" : "Erinnern", () => erinnernFragen(alsKurz(m)), false]);
  }
  if (eigene && chat && messenger().istGruppe?.(chat.id) && !m.channel_id) liste.push(["fa-check-double", "Gelesen von …", () => gelesenVon(m), false]);
  return liste;
}
function gelesenVon(m: Nachricht): void {
  const { box } = fenster("Gelesen von", "fa-check-double"), leute: { user_id: string; username: string }[] = (messenger().mitglieder?.() ?? []).filter((x: any) => x.user_id !== lage().userId), staende = new Map<string, string>((messenger().lesestaende?.() ?? []).map((r: any) => [r.user_id, r.last_read_at]));
  const hat = leute.filter((x) => staende.get(x.user_id) && ms(staende.get(x.user_id)!) >= ms(m.created_at)), nicht = leute.filter((x) => !hat.includes(x)), liste = el("div", "kn-pinliste");
  for (const x of hat) { const z = el("div", "gr-rolle"), t = el("div", "gr-rolle-name"); t.append(el("strong", "", x.username), el("small", "", `zuletzt im Chat: ${wann(staende.get(x.user_id)!)}`)); z.append(symbol("fa-check-double"), t); z.firstElementChild!.classList.add("ls-gelesen"); liste.append(z); }
  if (!hat.length) liste.append(el("p", "gr-leer", "Noch hat niemand diese Nachricht gelesen."));
  box.append(liste);
  if (nicht.length) box.append(el("p", "gr-hinweis", `Noch nicht gelesen: ${nicht.slice(0, 30).map((x) => x.username).join(", ")}${nicht.length > 30 ? ` und ${nicht.length - 30} weitere` : ""}.`));
}

const WISCHEN = 64;
/** messenger.js, für jede gezeichnete Nachricht */
function nachricht(b: HTMLElement, m: Nachricht, antworten: () => void): void {
  // Die Blase hängt gleich erst im Verlauf
  if (gemerkt.has(String(m.id)) || erinnern.some((k) => String(k.id) === String(m.id))) queueMicrotask(() => sternZeigen(m.id));
  b.addEventListener("dblclick", (e) => {
    if (document.body.classList.contains("multi-select-active") || (e.target as HTMLElement).closest("a, button, input, select, video, .wa-media-item, .voice-msg, .message-actions, .message-quoted, .chat-code")) return;
    getSelection()?.removeAllRanges();
    void w.toggleReaction(m, aussehen().herz);
  });
  let x = 0, y = 0, weit = 0, art: "" | "wischen" | "rollen" = "";
  b.addEventListener("touchstart", (e) => { x = e.touches[0].clientX; y = e.touches[0].clientY; weit = 0; art = e.touches.length > 1 || (e.target as HTMLElement).closest(".voice-wave, input, .chat-code-block") ? "rollen" : ""; }, { passive: true });
  b.addEventListener("touchmove", (e) => {
    const dx = e.touches[0].clientX - x, dy = Math.abs(e.touches[0].clientY - y);
    if (!art && (Math.abs(dx) > 12 || dy > 12)) art = dx > 12 && dx > dy * 1.5 && !document.body.classList.contains("multi-select-active") ? "wischen" : "rollen";
    if (art !== "wischen") return;
    weit = Math.max(0, Math.min(dx, WISCHEN + 24));
    b.style.transform = `translateX(${weit}px)`;
    b.classList.toggle("ls-gewischt", weit >= WISCHEN);
  }, { passive: true });
  const los = () => { if (art === "wischen") { b.style.transition = ruhig() ? "" : "transform 0.18s ease"; b.style.transform = ""; b.classList.remove("ls-gewischt"); setTimeout(() => { b.style.transition = ""; }, 200); if (weit >= WISCHEN) antworten(); } art = ""; };
  b.addEventListener("touchend", los);
  b.addEventListener("touchcancel", () => { weit = 0; los(); });
}

// ---------------------------------------------------------------------------------------------------------------------
// Löschen rückgängig: Die Nachricht ist sofort ausgeblendet, endgültig wird es nach sechs Sekunden
// ---------------------------------------------------------------------------------------------------------------------
const FRIST = 6000, wegWartend = new Map<string, () => void>();
let wegUhr = 0, wegLeiste: HTMLElement | null = null;
const wegZeigen = (id: string) => huelle(id)?.classList.toggle("ls-weg", wegWartend.has(id));
/** Wirklich gelöscht wird in messenger.js. Wechsel des Chats, Verlassen der Seite und das nächste Löschen warten nicht länger;
 *  schafft es die Seite nicht mehr, holt der nächste Start es nach. „fuer“: für alle oder nur für mich */
const OFFEN = "loeschen";
function loeschen(ids: string[], fuer: "all" | "me"): void {
  sofortLoeschen();
  ids.forEach((id) => { wegWartend.set(id, () => {}); wegZeigen(id); });
  const alle = [...ids];
  let fertig = false;
  w.gsraMerker?.setzen(OFFEN, lage().userId, { ids: alle, fuer }, true);
  const vorbei = () => { w.gsraMerker?.weg(OFFEN); alle.forEach((id) => { wegWartend.delete(id); wegZeigen(id); }); };
  const los = () => { if (fertig) return; fertig = true; void Promise.resolve(w.nachrichtenLoeschen(alle, fuer)).finally(vorbei); };
  jetztLos = los;
  wegLeiste = el("div", "ls-rueckgaengig");
  wegLeiste.setAttribute("role", "status");
  const b = el("button", "um-link", "Rückgängig");
  b.type = "button";
  b.addEventListener("click", () => { fertig = true; aufraeumen(); vorbei(); });
  wegLeiste.append(el("span", "", alle.length === 1 ? "Nachricht gelöscht" : `${alle.length} Nachrichten gelöscht`), b);
  document.querySelector(".wa-main-pane")?.append(wegLeiste);
  wegUhr = window.setTimeout(sofortLoeschen, FRIST);
}
let jetztLos: (() => void) | null = null;
function aufraeumen(): void { clearTimeout(wegUhr); wegLeiste?.remove(); wegLeiste = null; jetztLos = null; }
function sofortLoeschen(): void { const f = jetztLos; aufraeumen(); f?.(); }

// ---------------------------------------------------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------------------------------------------------
if (verlauf) {
  verlauf.after(nachUnten);
  let bild = 0;
  verlauf.addEventListener("scroll", () => { bild ||= window.setTimeout(() => { bild = 0; knopfZeigen(); }, 60); }, { passive: true });
  const info = document.getElementById("chatActions");
  if (info) { const b = kleinerKnopf("fa-magnifying-glass", "Im Chat suchen", "", true, () => (suchfeld ? sucheZu() : suche())); b.id = "chatSucheBtn"; b.classList.add("ls-suchknopf"); info.before(b); }
}
document.addEventListener("gsra-chat-offen", () => { sucheZu(); sofortLoeschen(); });
document.addEventListener("visibilitychange", () => { if (document.hidden) sofortLoeschen(); else if (erinnern.length) wecken(); });
window.addEventListener("pagehide", sofortLoeschen);
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "f" && lage().chatId && !document.querySelector(".gsra-dialog-overlay:not([hidden])") && !suchfeld) { e.preventDefault(); suche(); }
});
beiStart((d) => {
  d.gemerkt.forEach((id) => gemerkt.add(String(id)));
  erinnern = d.erinnern;
  [...gemerkt, ...erinnern.map((k) => k.id)].forEach(sternZeigen);
  wecken();
  const rest = w.gsraMerker?.lesen(OFFEN, lage().userId, 24 * 60, true);
  if (rest?.ids?.length) { w.gsraMerker.weg(OFFEN); void w.nachrichtenLoeschen(rest.ids, rest.fuer === "me" ? "me" : "all"); }
});

w.gsraLesen = { gezeichnet, geantwortet, suche, sammlung, menue, nachricht, loeschen };
