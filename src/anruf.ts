// Anrufe im Messenger: Einzelanruf, Gruppenanruf, Sprachräume, Kamera und Bildschirm teilen (SQL 081).
//  * Wer mit wem sprechen darf, entscheidet die Datenbank; sie überbringt auch das Klingeln und die Verbindungsdaten.
//  * Ton und Bild laufen direkt zwischen den Geräten (src/anruf-verbindung.ts), ebenso Reaktionen, Hand heben und der Chat im
//    Sprachraum (src/anruf-daten.ts). Der Chat in Einzel- und Gruppenanrufen ist der echte Messenger, daneben gestellt.
//  * Geräte und Sprachaktivierung: src/anruf-geraete.ts, Einstellungen: src/anruf-einstellungen.ts, Klänge: src/klaenge.ts,
//    Klappen und Raum-Chat: src/anruf-mehr.ts.
//  * Fehlt SQL 081 noch, erscheint nichts: keine Knöpfe, kein Klingeln.
// In der App bleibt der Messenger beim Fahren geöffnet; die App zeigt den Anruf dann über allen Reitern an.

import { db, einfuegen, el, fehlt, fenster, holen, kleinerKnopf, knopf, messenger, symbol, toast, w } from "./gruppen-fenster";
import { verbindungen, type Guete, type Leitung, type Signal, type Verbindungen } from "./anruf-verbindung";
import { bremse, gueteklasse, guetesatz, lesen, packen, REAKTION_NAMEN, sprecherWahl, textSauber, type Gueteklasse, type Nachricht } from "./anruf-daten";
import { raster, stufeFuer } from "./anruf-bild";
import { vorher, vorraum } from "./anruf-vorraum";
import { ausgabeSetzen, bildschirmOeffnen, geraeteLesen, kameraOeffnen, klangLaut, lautMerken, lautVon, merke, merken, mikrofonOeffnen, modus, pegelmesser, schwelle, sparen, sprachtor, TASTE, tastenName, verstaerker, werkAusgabe, type Fehlt, type Messer, type Tor, type Verstaerker } from "./anruf-geraete";
import { einstellungen, KAMERA_SATZ, MIKRO_SATZ, regler, type Reiter } from "./anruf-einstellungen";
import { klappe, KUERZEL, kuerzelFenster, raumchat, reaktionsKnoepfe, schweben, zeile, type Klappe, type Raumchat } from "./anruf-mehr";
import { freizeichenStarten, freizeichenStoppen, klaengeVorbereiten, klang, klingelnStarten, klingelnStoppen, KLINGELTOENE, type KlangName } from "./klaenge";

export interface Person { id: string; name: string; avatar: string | null; sitzung: string; seit: string; ton: boolean; bild: boolean; schirm: boolean; spricht: boolean; /** Von der Gruppenleitung stummgeschaltet */ zwang?: boolean; /** Darf Kamera und Bildschirm zeigen */ kamera?: boolean }
interface Chat { id: string; title: string | null; user1_id: string; user2_id: string; is_public?: boolean }
interface Ort { chat: string; kanal: string | null; titel: string; direkt: boolean }
/** Was wir von einer Person über den Datenkanal wissen */
interface Dort { kamera: boolean; mikro: boolean; /** Seit wann ist die Hand oben? 0 = unten */ hand: number; darf: () => boolean; darfText: () => boolean; unsinn: number; guete: Gueteklasse; schwach: number }
interface Laufend {
  id: string | null; ort: Ort; sitzung: string; seit: number; angenommen: boolean; spricht: boolean; liste: Person[]; netz: Verbindungen | null; video: boolean;
  strom: Partial<Record<"ton" | "kamera" | "schirm", MediaStream>>; stumm: boolean; allein: number; stand: number; stufe: string;
  umweg: { mb: number; bild: boolean; gesagt: boolean; bis: number; uhr: number }; // Vermittler: noch nicht gemeldet, Bild erlaubt?, gültig bis
  /** Einmal von selbst groß geworden, als das erste Bild kam */ gewachsen: boolean; /** Sprechrecht laut Gruppe, null = noch unbekannt */ recht: boolean | null;
  tor: Tor | null; gedrueckt: boolean; hand: number; dort: Map<string, Dort>;
  /** Warum gehen Mikrofon und Kamera nicht? Und wann sind sie abgezogen worden? */
  fehlt: { mikro: Fehlt; kamera: Fehlt }; weg: { mikro: number; mikroId: string; kamera: number };
}
interface Ruf { anruf: string; chat: string; kanal: string | null; video: boolean; von: string; name: string; avatar: string | null; gruppe: string | null; uhr: number; karte: HTMLElement }
export interface Raum { id: string; kanal: string | null; video: boolean; seit: string; liste: Person[] }

const STUN: RTCConfiguration = { iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }] };
const KLINGELN_MS = 45_000, PULS_MS = 30_000, ALLEIN_MS = 10 * 60_000, RAEUME_MS = 20_000, VIDEO_PERSONEN = 6, ANKLOPFEN_MS = 5_000, GUETE_MS = 5_000, WACKELT_MS = 15_000;
const GUETE: Record<"frei" | "abo", Guete & { kameraHoehe: number; schirmHoehe: number }> = {
  // Direkte Verbindungen kosten die GSRA nichts, darum gutes Bild für alle. Gespart wird nur beim Vermittler (umweg)
  frei: { ton: 40_000, kamera: 1_500_000, schirm: 2_800_000, bilderKamera: 24, bilderSchirm: 15, kameraHoehe: 720, schirmHoehe: 1080, umweg: { kamera: 300_000, schirm: 800_000 } },
  abo: { ton: 64_000, kamera: 3_000_000, schirm: 6_000_000, bilderKamera: 30, bilderSchirm: 60, kameraHoehe: 1080, schirmHoehe: 1080, umweg: { kamera: 900_000, schirm: 2_500_000 } },
};
const MELDEN_AB_MB = 5, ERNEUERN_VOR_MS = 30 * 60_000, ERNEUERN_NOCHMAL_MS = 5 * 60_000;
const KURZANTWORTEN = ["Bin gerade im Rennen, melde mich gleich.", "Kann gerade nicht sprechen. Schreib mir.", "Ich rufe dich in 10 Minuten zurück."];

let bereit = false, person: any = null, personId = "", offen: Chat | null = null, jetzt: Laufend | null = null, beginnt = false;
const rufe = new Map<string, Ruf>(), frueh: any[] = [], raeume = new Map<string, Raum[]>();
const inApp = () => Array.isArray(w.gsraAppKann) && w.gsraAppKann.includes("anruf");
const ich = (): string => w.gsraMessengerUserId?.() ?? "";
const istGruppe = (c: Chat) => c.title !== null && c.user1_id === c.user2_id;
const klangWahl = () => ({ laut: klangLaut(), ausgabe: merken().ausgabe });
const ton = (name: KlangName) => { if (!merken().ohneKlaenge) klang(name, klangWahl()); };

// ---------------------------------------------------------------------------------------------------------------------
// Eigener Echtzeit-Kanal: Klingeln, neue Teilnehmer, Verbindungsdaten
// ---------------------------------------------------------------------------------------------------------------------
async function hoeren(): Promise<void> {
  const id = ich();
  if (!id || person) return;
  personId = id;
  try { await db().realtime.setAuth(); } catch { /* der Client setzt die Anmeldung selbst */ }
  if (person || !db()) return;
  const kanal = db().channel(`person:${id}`, { config: { private: true } });
  person = kanal;
  kanal.on("broadcast", { event: "anruf" }, (m: any) => { if (person === kanal) void post(m?.payload); }).subscribe((status: string) => {
    if (person !== kanal) return;
    if (status === "SUBSCRIBED") {
      const war = bereit;
      bereit = true;
      if (!war) { kopfZeigen(); void raeumeLaden(); klingelnVorbereiten(); document.dispatchEvent(new CustomEvent("gsra-anruf-bereit")); }
      if (jetzt?.id) void puls(); // die Verbindung war kurz weg: Teilnehmer nachholen
    }
  });
}
function weghoeren(): void {
  if (jetzt || inApp() || !person) return; // im Anruf und in der App weiter erreichbar bleiben
  const alt = person;
  person = null;
  void db().removeChannel(alt);
}

async function post(p: any): Promise<void> {
  if (!p || typeof p.art !== "string" || typeof p.anruf !== "string") return;
  if (p.art === "klingelt") { klingeln(p); return; }
  if (p.art === "still" || p.art === "ende") rufWeg(p.anruf);
  const j = jetzt;
  if (!j) return;
  if (j.id === null) { frueh.push(p); return; } // Antwort auf „Beitreten“ ist noch unterwegs
  if (p.anruf !== j.id) return;
  if (p.art === "stand") { j.stand++; listeSetzen(p.liste); }
  else if (p.art === "signal") await j.netz?.signal({ id: p.von, sitzung: p.sitzung }, p.daten as Signal);
  else if (p.art === "ende") {
    const { ort, video } = j, grund = p.ende === "abgelehnt" || p.ende === "verpasst" ? p.ende : null;
    abbauen(grund === "abgelehnt" ? "abgelehnt" : grund ? "keine-antwort" : undefined);
    if (grund && ort.direkt) danachKarte(ort, video, grund); else toast(grund ? "Niemand ist rangegangen." : "Anruf beendet.", "info");
  }
  else if (p.art === "entfernt") { abbauen(); toast("Du wurdest aus dem Anruf entfernt.", "info"); }
  else if (p.art === "abgeloest" && p.sitzung !== j.sitzung) { abbauen(); toast("Du sprichst jetzt auf einem anderen Gerät weiter.", "info"); }
}

// ---------------------------------------------------------------------------------------------------------------------
// Klingeln
// ---------------------------------------------------------------------------------------------------------------------
let titelUhr = 0, titelVorher = "", klingeltFuer = "", klopfUhr = 0;
/** Den gewählten Klingelton in Ruhe rechnen, damit er beim ersten Anruf sofort da ist */
function klingelnVorbereiten(): void {
  window.setTimeout(() => { if (!inApp() && !merken().leise) klaengeVorbereiten({ kurze: false, melodie: merken().melodie ?? "" }); }, 6000);
}
/** Klingelt es, klopft es nur leise an (mitten im Anruf) oder ist es still? In der App klingelt die App selbst */
function klingelnPruefen(): void {
  const r = [...rufe.values()][0], still = !r || inApp() || merken().leise === true;
  if (!still && !jetzt) {
    if (klingeltFuer !== r.anruf) { klingeltFuer = r.anruf; klingelnStarten({ ...klangWahl(), gruppe: Boolean(r.gruppe), melodie: merken().melodie }); }
  } else if (klingeltFuer) { klingeltFuer = ""; klingelnStoppen(); }
  if (!still && jetzt) { if (!klopfUhr) { klang("anklopfen", klangWahl()); klopfUhr = window.setInterval(() => klang("anklopfen", klangWahl()), ANKLOPFEN_MS); } }
  else { clearInterval(klopfUhr); klopfUhr = 0; }
}

const kartenBox = (): HTMLElement => {
  let box = document.getElementById("anrufRufe");
  if (!box) { box = el("div"); box.id = "anrufRufe"; document.body.append(box); }
  return box;
};
const kartenTaste = (reihe: HTMLElement, klasse: string, icon: string, titel: string, tun: () => void) => {
  const b = el("button", `an-taste ${klasse}`);
  b.type = "button";
  b.append(symbol(icon), el("span", "", titel));
  b.addEventListener("click", tun);
  reihe.append(b);
  return b;
};
const nummer = (x: unknown): string | null => (typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x) ? x : null);
function klingeln(p: any): void {
  if (rufe.has(p.anruf) || jetzt?.id === p.anruf || p.von === ich()) return;
  document.querySelector(".an-danach")?.remove();
  const raum = nummer(p.kanal), r: Ruf = { anruf: p.anruf, chat: String(p.chat), kanal: raum, video: p.video === true, von: String(p.von), name: String(p.name ?? "Fahrer").slice(0, 60), avatar: typeof p.avatar === "string" ? p.avatar : null,
    gruppe: raum ? String(p.raum ?? "Sprachraum").slice(0, 80) : p.gruppe ? String(p.gruppe).slice(0, 80) : null, uhr: window.setTimeout(() => rufWeg(p.anruf), KLINGELN_MS + 5000), karte: el("div", "an-ruf") };
  const text = el("div", "an-ruf-text"), was = r.video ? "Videoanruf" : "Sprachanruf", imAnruf = Boolean(jetzt);
  text.append(el("strong", "", r.gruppe ?? r.name), el("small", "", raum ? `${r.name} holt dich in den Sprachraum` : r.gruppe ? `${r.name} startet einen ${was}` : was));
  if (imAnruf) text.append(el("small", "an-ruf-hinweis", "Nimmst du an, endet dein jetziger Anruf."));
  const knoepfe = el("div", "an-ruf-knoepfe");
  kartenTaste(knoepfe, "weg", "fa-phone-slash", "Ablehnen", () => ablehnen(r.anruf));
  if (r.video) kartenTaste(knoepfe, "ohne", "fa-microphone", "Nur Ton", () => void annehmen(r.anruf, false));
  kartenTaste(knoepfe, "an", r.video ? "fa-video" : "fa-phone", imAnruf ? "Wechseln" : "Annehmen", () => void annehmen(r.anruf, r.video));
  r.karte.setAttribute("role", "alertdialog");
  r.karte.setAttribute("aria-label", `${was} von ${r.name}`);
  r.karte.append(bild(r.name, r.avatar, raum ? "fa-volume-high" : r.gruppe ? "fa-users" : ""), text, knoepfe);
  if (!r.gruppe) r.karte.append(kurzantwort(r));
  // Kein Kamera am Gerät (PC am Fernseher): vorher sagen, dass Annehmen trotzdem geht
  if (r.video) void geraeteLesen().then((g) => { if (g.bekannt && !g.kameras.length && r.karte.isConnected) text.append(el("small", "an-ruf-hinweis", "Hier ist keine Kamera angeschlossen. Annehmen geht trotzdem, du siehst die anderen.")); });
  kartenBox().append(r.karte);
  rufe.set(r.anruf, r);
  klingelnPruefen();
  if (!inApp() && !titelUhr) {
    titelVorher = document.title;
    titelUhr = window.setInterval(() => { document.title = document.title === titelVorher ? `📞 ${r.name} ruft an` : titelVorher; }, 1000);
  }
  appMelden();
}
/** „Mit Nachricht ablehnen“: ein Klick schickt den Satz in den Chat und beendet das Klingeln */
function kurzantwort(r: Ruf): HTMLElement {
  const box = el("div", "an-kurz"), auf = el("button", "an-kurz-auf", "Mit Nachricht ablehnen"), liste = el("div", "an-kurz-liste");
  auf.type = "button";
  auf.setAttribute("aria-expanded", "false");
  auf.prepend(symbol("fa-message"));
  liste.hidden = true;
  auf.addEventListener("click", () => { liste.hidden = !liste.hidden; auf.setAttribute("aria-expanded", String(!liste.hidden)); if (!liste.hidden) liste.querySelector("button")?.focus(); });
  const satz = (text: string, tun: () => void) => { const b = el("button", "", text); b.type = "button"; b.addEventListener("click", tun); liste.append(b); };
  for (const s of KURZANTWORTEN) satz(s, () => { ablehnen(r.anruf); void einfuegen({ chat_id: r.chat, sender_id: ich(), text: s }, "Die Nachricht konnte nicht gesendet werden.").then((ok) => { if (ok) toast("Abgelehnt, deine Nachricht ist da.", "success"); }); });
  satz("Eigene Nachricht …", () => { ablehnen(r.anruf); chatZeigen(r.chat); });
  box.append(auf, liste);
  return box;
}
function chatZeigen(chat: string): void {
  if (offen?.id !== chat) messenger().chatOeffnen?.(chat);
  window.setTimeout(() => document.getElementById("messageInput")?.focus(), 150);
}
/** Niemand rangegangen oder abgelehnt: gleich noch einmal anrufen oder eine Sprachnachricht dalassen */
function danachKarte(ort: Ort, video: boolean, grund: "abgelehnt" | "verpasst"): void {
  document.querySelector(".an-danach")?.remove();
  const k = el("div", "an-ruf an-danach"), text = el("div", "an-ruf-text"), reihe = el("div", "an-ruf-knoepfe"), zu = () => { clearTimeout(uhr); k.remove(); }, uhr = window.setTimeout(() => zu(), 25_000);
  k.setAttribute("role", "status");
  text.append(el("strong", "", ort.titel), el("small", "", grund === "abgelehnt" ? "Der Anruf wurde abgelehnt." : "Niemand ist rangegangen."));
  const kreuz = kleinerKnopf("fa-xmark", "Schließen", "", true, zu);
  kartenTaste(reihe, "ohne", "fa-microphone-lines", "Sprachnachricht", () => { zu(); if (offen?.id !== ort.chat) messenger().chatOeffnen?.(ort.chat); window.setTimeout(() => document.getElementById("voiceRecordBtn")?.click(), 250); });
  kartenTaste(reihe, "an", video ? "fa-video" : "fa-phone", "Noch einmal", () => { zu(); void beitreten(ort, video); });
  k.append(bild(ort.titel, null), text, kreuz, reihe);
  kartenBox().append(k);
}
function rufWeg(id: string): void {
  const r = rufe.get(id);
  if (!r) return;
  clearTimeout(r.uhr);
  r.karte.remove();
  rufe.delete(id);
  if (!rufe.size) {
    clearInterval(titelUhr);
    if (titelUhr) document.title = titelVorher;
    titelUhr = 0;
  }
  klingelnPruefen();
  appMelden();
}
function ablehnen(id: string): void {
  rufWeg(id);
  void db().rpc("anruf_ablehnen", { _anruf: id }).then(() => {}, () => {});
}
async function annehmen(id: string, video: boolean): Promise<void> {
  const r = rufe.get(id);
  if (!r) return;
  rufWeg(id);
  w.gsraMessenger?.chatOeffnen?.(r.chat);
  await beitreten({ chat: r.chat, kanal: r.kanal, titel: r.gruppe ?? r.name, direkt: !r.gruppe }, video);
}

// ---------------------------------------------------------------------------------------------------------------------
// Mikrofon, Kamera, Bildschirm
// ---------------------------------------------------------------------------------------------------------------------
const gueteJetzt = () => {
  const g = GUETE[jetzt && jetzt.stufe !== "paddock" ? "abo" : "frei"];
  return sparen() === "sparen" ? { ...g, kamera: 420_000, schirm: 1_200_000, bilderKamera: 20, bilderSchirm: 15, kameraHoehe: 360, schirmHoehe: 720 } : g;
};
function stromWeg(j: Laufend, l: "ton" | "kamera" | "schirm"): void {
  j.strom[l]?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
  delete j.strom[l];
}

/** Das Mikrofon auf die Leitung legen: direkt, oder durch die Sprachaktivierung */
async function tonLegen(j: Laufend): Promise<void> {
  j.tor?.ende();
  j.tor = null;
  const strom = j.strom.ton, roh = strom?.getAudioTracks()[0] ?? null;
  if (strom && modus() === "stimme") j.tor = sprachtor(strom, schwelle());
  tonOffen(j);
  messer?.ende();
  messer = strom ? pegelmesser(strom) : null;
  await j.netz?.spur("ton", j.tor?.spur ?? roh);
}
/** Mit Sprechtaste ist das Mikrofon nur offen, solange sie gedrückt ist. Die anderen erfahren das nicht extra (spart Meldungen) */
const tonOffen = (j: Laufend) => { const an = !j.stumm && (modus() !== "taste" || j.gedrueckt); j.strom.ton?.getAudioTracks().forEach((t) => { t.enabled = an; }); };
function sprechtaste(an: boolean): void {
  const j = jetzt;
  if (!j || modus() !== "taste" || j.gedrueckt === an) return;
  j.gedrueckt = an;
  // Beim Loslassen einen Augenblick offen lassen, sonst fehlt das letzte Wort
  if (an) tonOffen(j); else window.setTimeout(() => { if (jetzt === j) tonOffen(j); }, 220);
  rahmen?.classList.toggle("spricht-taste", an);
}

async function mikrofonAnschliessen(j: Laufend): Promise<boolean> {
  const { strom, fehlt: grund } = await mikrofonOeffnen();
  if (jetzt !== j) { strom?.getTracks().forEach((t) => t.stop()); return false; }
  j.fehlt.mikro = grund;
  hinweis("mikro", grund ? MIKRO_SATZ[grund] : "");
  if (!strom) return false;
  stromWeg(j, "ton");
  j.strom.ton = strom;
  const t = strom.getAudioTracks()[0];
  t.onended = () => void mikrofonVerloren(j);
  await tonLegen(j);
  return true;
}
/** Mikrofon abgezogen: ein anderes nehmen, wenn eines da ist, sonst zuhören */
async function mikrofonVerloren(j: Laufend): Promise<void> {
  if (jetzt !== j) return;
  const id = j.strom.ton?.getAudioTracks()[0]?.getSettings?.().deviceId ?? "";
  j.weg.mikro = Date.now();
  if (id) j.weg.mikroId = id;
  stromWeg(j, "ton");
  await tonLegen(j);
  const { mikros, bekannt } = await geraeteLesen();
  if (jetzt !== j) return;
  if (bekannt && !mikros.length) { j.fehlt.mikro = "keins"; hinweis("mikro", "Dein Mikrofon wurde abgezogen. Steck es wieder an, dann geht es weiter."); zustandMelden(); return; }
  if (await mikrofonAnschliessen(j)) toast(`Mikrofon gewechselt${j.strom.ton?.getAudioTracks()[0].label ? `: ${j.strom.ton.getAudioTracks()[0].label}` : ""}.`, "info");
  zustandMelden();
}

async function stummSetzen(an: boolean): Promise<void> {
  const j = jetzt;
  if (!j?.spricht) return;
  if (!an && !j.strom.ton && !(await mikrofonAnschliessen(j))) { if (jetzt === j) { hinweisBlinken(); kachelnZeigen(); standSagen(); } return; }
  j.stumm = an;
  tonOffen(j);
  ton(an ? "stumm" : "laut");
  zustandMelden();
}

function darfBild(j: Laufend): boolean {
  const grund = !j.spricht ? "Du hörst hier nur zu." : j.liste.find((p) => p.id === ich())?.kamera === false ? "In dieser Gruppe darfst du Kamera und Bildschirm nicht zeigen." : j.liste.length > VIDEO_PERSONEN ? `Kamera und Bildschirm gehen mit bis zu ${VIDEO_PERSONEN} Personen.` : "";
  if (grund) toast(grund, "info");
  return !grund;
}
async function kameraSetzen(an: boolean): Promise<void> {
  const j = jetzt;
  if (!j) return;
  if (!an) { stromWeg(j, "kamera"); await j.netz?.spur("kamera", null); zustandMelden(); return; }
  if (!darfBild(j)) return;
  const war = Boolean(j.strom.kamera), { strom, fehlt: grund } = await kameraOeffnen(gueteJetzt());
  if (jetzt !== j) { strom?.getTracks().forEach((t) => t.stop()); return; }
  j.fehlt.kamera = grund;
  hinweis("kamera", grund ? KAMERA_SATZ[grund] : "");
  if (!strom) { hinweisBlinken(); kachelnZeigen(); standSagen(); return; }
  stromWeg(j, "kamera");
  j.strom.kamera = strom;
  j.weg.kamera = 0;
  const t = strom.getVideoTracks()[0];
  t.onended = () => void kameraVerloren(j);
  await j.netz?.spur("kamera", t);
  if (!war) ton("kamera");
  zustandMelden();
}
async function kameraVerloren(j: Laufend): Promise<void> {
  if (jetzt !== j) return;
  j.weg.kamera = Date.now();
  await kameraSetzen(false);
  const { kameras, bekannt } = await geraeteLesen();
  if (jetzt !== j) return;
  if (bekannt && !kameras.length) j.fehlt.kamera = "keins";
  hinweis("kamera", j.fehlt.kamera ? "Deine Kamera wurde abgezogen. Die anderen sehen jetzt dein Profilbild." : "Dein Kamerabild ist weg. Tippe auf die Kamera, um es wieder einzuschalten.");
  kachelnZeigen();
  standSagen();
}

const kannTeilen = () => typeof navigator.mediaDevices?.getDisplayMedia === "function";
async function schirmSetzen(an: boolean): Promise<void> {
  const j = jetzt;
  if (!j) return;
  if (!an) { stromWeg(j, "schirm"); await Promise.all([j.netz?.spur("schirm", null), j.netz?.spur("schirmton", null)]); zustandMelden(); return; }
  if (!darfBild(j)) return;
  const g = gueteJetzt(), { strom, fehlt: grund } = await bildschirmOeffnen(g);
  if (jetzt !== j) { strom?.getTracks().forEach((t) => t.stop()); return; }
  if (!strom) { if (grund !== "gesperrt") toast("Der Bildschirm lässt sich gerade nicht teilen.", "error"); return; } // Abbrechen in der Auswahl ist kein Fehler
  stromWeg(j, "schirm");
  j.strom.schirm = strom;
  const t = strom.getVideoTracks()[0];
  t.contentHint = g.bilderSchirm >= 30 ? "motion" : "detail";
  t.onended = () => void schirmSetzen(false); // „Freigabe beenden“ des Browsers
  await Promise.all([j.netz?.spur("schirm", t), j.netz?.spur("schirmton", strom.getAudioTracks()[0] ?? null)]);
  ton("schirm");
  zustandMelden();
}

// Eigener Pegel für den Ring um das eigene Bild
let messer: Messer | null = null;
const eigenSpricht = (): boolean => Boolean(messer && jetzt && !jetzt.stumm && messer.db() > (modus() === "stimme" ? schwelle() : -36));

/** Etwas angesteckt oder abgezogen. Von selbst geht nur weiter, was vorher schon an war; neu Angestecktes bietet sich an */
let geraeteUhr = 0;
navigator.mediaDevices?.addEventListener?.("devicechange", () => { clearTimeout(geraeteUhr); geraeteUhr = window.setTimeout(() => void geraeteGeaendert(), 400); });
async function geraeteGeaendert(): Promise<void> {
  const j = jetzt, g = await geraeteLesen();
  if (!j || jetzt !== j || !g.bekannt) return;
  toene_.forEach(ausgabeSetzen); // der gewählte Lautsprecher ist vielleicht wieder da
  werkAusgabe();
  if (!g.kameras.length) { if (!j.strom.kamera) j.fehlt.kamera = "keins"; }
  else if (j.fehlt.kamera === "keins") {
    j.fehlt.kamera = "";
    if (j.weg.kamera && Date.now() - j.weg.kamera < WACKELT_MS) { hinweis("kamera", ""); void kameraSetzen(true); } // nur kurz gewackelt
    else if (j.spricht) hinweis("kamera", "Kamera erkannt. Tippe auf die Kamera, wenn die anderen dich sehen sollen.");
  }
  if (!g.mikros.length) { if (!j.strom.ton) j.fehlt.mikro = "keins"; }
  else if (j.spricht && j.fehlt.mikro === "keins") {
    j.fehlt.mikro = "";
    if (j.weg.mikro) { if (await mikrofonAnschliessen(j)) toast("Mikrofon wieder da.", "success"); }
    else hinweis("mikro", "Mikrofon erkannt. Tippe auf das Mikrofon, um mitzureden.");
  } else if (j.strom.ton && j.weg.mikroId && g.mikros.some((m) => m.deviceId === j.weg.mikroId) && (merken().mikro ?? j.weg.mikroId) === j.weg.mikroId) {
    j.weg.mikroId = ""; // das eigentliche Mikrofon steckt wieder
    await mikrofonAnschliessen(j);
  }
  if (jetzt === j) zustandMelden();
}

// ---------------------------------------------------------------------------------------------------------------------
// Datenkanal: Reaktionen, Hand heben, „ohne Kamera“, Chat im Sprachraum
// ---------------------------------------------------------------------------------------------------------------------
const sagen = (n: Nachricht, an?: string): number => jetzt?.netz?.sagen(packen(n), an) ?? 0;
function dortVon(j: Laufend, id: string): Dort {
  let d = j.dort.get(id);
  if (!d) { d = { kamera: true, mikro: true, hand: 0, darf: bremse(20, 5), darfText: bremse(6, 0.7), unsinn: 0, guete: "gut", schwach: 0 }; j.dort.set(id, d); }
  return d;
}
const eigenerStand = (j: Laufend): Nachricht => ({ art: "stand", kamera: !j.fehlt.kamera, mikro: !j.fehlt.mikro, oben: j.hand > 0 });
function standSagen(): void { if (jetzt) sagen(eigenerStand(jetzt)); }

function datenVon(id: string, roh: unknown): void {
  const j = jetzt;
  if (!j) return;
  const d = dortVon(j, id), n = d.darf() ? lesen(roh) : null, name = j.liste.find((p) => p.id === id)?.name ?? "Fahrer";
  if (!n) { if (++d.unsinn > 300) j.netz?.kanalZu(id); return; }
  if (n.art === "will") { j.netz?.wunsch(id, { kamera: n.kamera, schirm: n.schirm }); return; }
  if (n.art === "reaktion") reagiert(id, n.nr);
  else if (n.art === "hand" || n.art === "stand") {
    const war = d.hand > 0;
    if (n.art === "stand") { d.kamera = n.kamera; d.mikro = n.mikro; }
    d.hand = n.oben ? d.hand || Date.now() : 0;
    if (n.oben && !war) { ton("hand"); ansagen(`${name} hebt die Hand`); }
    kachelnZeigen();
  } else if (n.art === "text" && j.ort.kanal && d.darfText()) {
    raum?.zeile(name, n.text, false);
    if (!raum || raum.el.hidden) { neueNachricht(true); ton("nachricht"); }
  }
}
// Den anderen sagen, wie groß ihr Bild hier gerade steht. Nur bei Änderungen, und nie öfter als alle 400 ms
let wunschUhr = 0;
const gewuenscht = new Map<string, string>();
function wunschPlanen(): void { if (!wunschUhr) wunschUhr = window.setTimeout(() => { wunschUhr = 0; wunschSagen(); }, 400); }
function zuSehen(schluessel: string): number {
  const k = kacheln.get(schluessel);
  if (!k || (document.hidden && !pip)) return 0;
  const r = k.el.getBoundingClientRect(), dpr = Math.min(2, (pip ?? window).devicePixelRatio || 1);
  if (r.width < 8 || r.height < 8) return 0;
  const bild = Math.max(r.height, (r.width * 9) / 16) * dpr, art = sparen();
  return stufeFuer(art === "sparen" ? Math.min(360, bild) : art === "beste" ? Math.max(1080, bild) : bild);
}
function wunschSagen(nur?: string): void {
  const j = jetzt;
  if (!j?.id) return;
  for (const p of j.liste) {
    if (p.id === ich() || (nur && nur !== p.id) || !j.netz?.kanalOffen(p.id)) continue;
    const n: Nachricht = { art: "will", kamera: zuSehen(p.id), schirm: p.schirm ? zuSehen(`${p.id}/schirm`) : 1080 }, text = packen(n);
    if (!nur && gewuenscht.get(p.id) === text) continue;
    if (sagen(n, p.id)) gewuenscht.set(p.id, text);
  }
}
document.addEventListener("visibilitychange", wunschPlanen);
let reaktionZuletzt = 0;
function reagiert(id: string, nr: number): void {
  const k = kacheln.get(id);
  if (k) schweben(k.el, nr);
  if (id !== ich()) ansagen(`${jetzt?.liste.find((p) => p.id === id)?.name ?? "Fahrer"}: ${REAKTION_NAMEN[nr]}`);
  if (performance.now() - reaktionZuletzt > 350) { reaktionZuletzt = performance.now(); ton("reaktion"); }
}
let darfReagieren = bremse(8, 3);
function reagieren(nr: number): void {
  if (!jetzt?.id || !darfReagieren()) return;
  sagen({ art: "reaktion", nr });
  reagiert(ich(), nr);
}
function handHeben(an = !jetzt?.hand): void {
  const j = jetzt;
  if (!j?.id) return;
  j.hand = an ? Date.now() : 0;
  sagen({ art: "hand", oben: an });
  if (an) ton("hand");
  ansagen(an ? "Deine Hand ist oben" : "Deine Hand ist unten");
  kachelnZeigen();
}
let darfSchreiben = bremse(6, 0.7);
function raumSchreiben(roh: string): boolean {
  const j = jetzt, text = textSauber(roh);
  if (!j?.id || !text) return false;
  if (!darfSchreiben()) { toast("Etwas langsamer – das waren viele Nachrichten auf einmal.", "info"); return false; }
  const n = sagen({ art: "text", text });
  raum?.zeile("Du", text, true);
  if (!n && j.liste.length > 1) toast("Deine Nachricht kam gerade bei niemandem an.", "info");
  return true;
}

// ---------------------------------------------------------------------------------------------------------------------
// Beitreten, Lebenszeichen, auflegen
// ---------------------------------------------------------------------------------------------------------------------
/** Einmal sagen, was bei einer direkten Verbindung anders ist */
async function hinweisZeigen(): Promise<boolean> {
  if (merken().gewusst || merken().vermittler) return true;
  const ja = await w.showDialog({ icon: "fa-phone", title: "Kurz vor deinem ersten Anruf", confirmText: "Verstanden, los", cancelText: "Abbrechen",
    message: "Anrufe laufen verschlüsselt direkt zwischen euren Geräten – nichts wird aufgenommen oder gespeichert. Dafür können die anderen im Anruf deine IP-Adresse sehen. Ruf also nur Leute an, denen du vertraust." });
  if (ja) merke({ gewusst: true });
  return Boolean(ja);
}

/** Einen Vermittlungs-Server gibt es nur, wenn er eingerichtet ist (gsra_werte „anruf_relay“) und der Rahmen der Stufe noch
 *  reicht (SQL 084). Direkte Verbindungen gehen immer. */
async function wege(j: Laufend, relay: boolean, verbergen: boolean): Promise<RTCConfiguration> {
  merke({ vermittler: relay && verbergen });
  if (!relay) return STUN;
  try {
    const { data, error } = await db().functions.invoke("anruf-verbindung", { body: {} });
    if (error || !Array.isArray(data?.iceServers)) throw error ?? new Error("leer");
    j.umweg.bild = data.bild !== false;
    const dauer = Number(data.gueltig) > 0 ? Number(data.gueltig) * 1000 : 3 * 3_600_000;
    j.umweg.bis = Date.now() + dauer;
    erneuernPlanen(j, verbergen, Math.max(dauer / 2, dauer - ERNEUERN_VOR_MS)); // nie öfter als nach der halben Zeit
    return { iceServers: data.iceServers, iceTransportPolicy: verbergen ? "relay" : "all" };
  } catch (e) {
    if (verbergen) throw e; // sonst würden die Adressen doch sichtbar
    if (!j.umweg.bis) j.umweg.bild = false; // läuft es über den Vermittler der anderen Person, dann von hier nur Ton
    return STUN;
  }
}
/** Die Zugangsdaten laufen nach einigen Stunden ab. Lange Anrufe (24-Stunden-Rennen) holen rechtzeitig neue */
function erneuernPlanen(j: Laufend, verbergen: boolean, inMs: number): void {
  clearTimeout(j.umweg.uhr);
  j.umweg.uhr = window.setTimeout(async () => {
    if (jetzt !== j) return;
    const bis = j.umweg.bis;
    const eis = await wege(j, true, verbergen).catch(() => STUN);
    if (jetzt !== j) return;
    if (eis !== STUN) { j.netz?.umwegBild(j.umweg.bild); j.netz?.eisNeu(eis); umwegSagen(); }
    else if (bis - Date.now() > ERNEUERN_NOCHMAL_MS) erneuernPlanen(j, verbergen, ERNEUERN_NOCHMAL_MS); // Netz kurz weg
  }, Math.max(1000, inMs));
}
/** Was dieses Gerät über den Vermittler gesendet hat, an die Datenbank melden; sie antwortet, was noch geht */
async function umwegMelden(j: Laufend, ende = false): Promise<void> {
  if (!j.id || !j.netz) return;
  if (!ende) j.umweg.mb += await j.netz.messen().catch(() => 0);
  if (j.umweg.mb < (ende ? 0.05 : MELDEN_AB_MB)) return;
  const mb = j.umweg.mb;
  j.umweg.mb = 0;
  const { data, error } = await db().rpc("anruf_vermittelt", { _anruf: j.id, _sitzung: j.sitzung, _mb: Math.round(mb * 100) / 100 });
  if (error) { if (!/could not find the function|schema cache/i.test(error.message ?? "")) j.umweg.mb += mb; return; }
  if (jetzt !== j || typeof data !== "number") return;
  j.umweg.bild = data >= 2;
  j.netz.umwegBild(j.umweg.bild);
  umwegSagen();
}
/** Kommt unser Bild irgendwo nicht an, einmal ehrlich sagen */
function umwegSagen(): void {
  const j = jetzt;
  if (!j || j.umweg.gesagt || !(j.strom.kamera || j.strom.schirm) || !j.liste.some((p) => j.netz?.ohneBild(p.id).hin)) return;
  j.umweg.gesagt = true;
  toast(j.liste.length > 2 ? "Nicht alle sehen gerade dein Bild. Der Ton läuft normal weiter." : "Dein Bild kommt gerade nicht an. Der Ton läuft normal weiter.", "info");
}

/** Anrufen: auf Wunsch vorher Bild, Mikrofon und Geräte zeigen */
async function starten(ort: Ort, video: boolean): Promise<void> {
  if (beginnt || (jetzt && jetzt.ort.chat === ort.chat && jetzt.ort.kanal === ort.kanal)) return beitreten(ort, video);
  const v = vorher();
  if (v === "nie" || (v === "video" && !video) || !navigator.mediaDevices || document.querySelector(".an-vorraum")) return beitreten(ort, video);
  if (!(await hinweisZeigen())) return;
  const wahl = await vorraum({ titel: `${ort.titel} anrufen`, video, guete: gueteJetzt(), gesicht: bild(messenger().name?.(ich()) ?? "Du", null), mehr: () => optionen(video ? "kamera" : "mikrofon") });
  if (wahl) await beitreten(ort, wahl.video, false, wahl.stumm);
}
async function beitreten(ort: Ort, video = false, nurHoeren = false, stummStarten = false): Promise<void> {
  if (beginnt) return;
  if (jetzt && jetzt.ort.chat === ort.chat && jetzt.ort.kanal === ort.kanal) { groesse("gross"); return; }
  document.querySelector(".an-danach")?.remove();
  if (!navigator.mediaDevices || typeof RTCPeerConnection !== "function") { toast("Dieser Browser kann keine Anrufe.", "error"); return; }
  beginnt = true;
  try {
    if (!(await hinweisZeigen())) return;
    if (jetzt) await auflegen();
    const j: Laufend = { id: null, ort, sitzung: crypto.randomUUID(), seit: Date.now(), angenommen: false, spricht: true, liste: [], netz: null, video, strom: {}, stumm: nurHoeren || stummStarten, gewachsen: video, recht: null, allein: Date.now(), stand: 0, stufe: "paddock", umweg: { mb: 0, bild: true, gesagt: false, bis: 0, uhr: 0 },
      tor: null, gedrueckt: false, hand: 0, dort: new Map(), fehlt: { mikro: "", kamera: "" }, weg: { mikro: 0, mikroId: "", kamera: 0 } };
    jetzt = j;
    frueh.length = 0;
    gewuenscht.clear();
    klingelnPruefen();
    darfReagieren = bremse(8, 3);
    darfSchreiben = bremse(6, 0.7);
    fensterZeigen(video ? "gross" : "klein");
    await hoeren();
    const da = await geraeteLesen();
    if (da.bekannt && !da.kameras.length) j.fehlt.kamera = "keins";
    if (da.bekannt && !da.mikros.length) j.fehlt.mikro = "keins";
    if (!nurHoeren) await mikrofonAnschliessen(j);
    if (jetzt !== j) return;
    if (!j.strom.ton) j.stumm = true;
    const antwort = await holen<any>("anruf_beitreten", { _chat: ort.chat, _channel: ort.kanal, _video: video, _sitzung: j.sitzung }, "Anrufe sind gleich verfügbar (Datenbank wird aktualisiert).");
    const a = antwort?.data;
    if (jetzt !== j) { if (a) void db().rpc("anruf_verlassen", { _anruf: a.id, _sitzung: j.sitzung }).then(() => {}, () => {}); return; }
    if (!a) { abbauen(); return; }
    j.spricht = a.spricht === true;
    j.stufe = String(a.stufe ?? "paddock");
    j.angenommen = a.neu !== true;
    j.seit = Date.parse(a.seit) || Date.now();
    if (!j.spricht) { stromWeg(j, "ton"); j.stumm = true; hinweis("mikro", ""); }
    let eis: RTCConfiguration;
    try { eis = await wege(j, a.relay === true, a.verbergen === true); } catch { j.id = a.id; await auflegen(); toast("Anrufe in öffentlichen Gruppen sind gerade nicht möglich. In privaten Gruppen und mit Freunden kannst du weiter telefonieren.", "error"); return; }
    if (jetzt !== j) return;
    j.netz = verbindungen({ ich: ich(), eis, senden: async (an, daten) => { const { error } = await db().rpc("anruf_signal", { _anruf: a.id, _an: an.id, _sitzung: j.sitzung, _daten: daten }); if (error) throw new Error(error.message); },
      aufStrom: stromAngekommen, aufLage: () => { kachelnZeigen(); umwegSagen(); }, aufKanal: (id) => { sagen(eigenerStand(j), id); wunschSagen(id); }, aufDaten: datenVon });
    j.netz.gueteSetzen(gueteJetzt());
    j.netz.umwegBild(j.umweg.bild);
    if (j.strom.ton) await tonLegen(j);
    j.id = a.id;
    listeSetzen(a.liste);
    for (const p of frueh.splice(0)) await post(p);
    if (jetzt !== j) return;
    pulsUhr = window.setInterval(() => void puls(), PULS_MS);
    pegelUhr = window.setInterval(pegelZeigen, 180);
    gueteUhr = window.setInterval(() => void gueteMessen(), GUETE_MS);
    if (ort.kanal) ton("raum-rein"); else if (j.liste.length > 1) ton("verbunden");
    medienTasten(true);
    if (j.stumm) zustandMelden();
    if (a.neu && !ort.kanal && ort.direkt) warteUhr = window.setTimeout(() => { if (jetzt === j && !j.angenommen) { void auflegen("keine-antwort"); danachKarte(ort, video, "verpasst"); } }, KLINGELN_MS);
    if (a.neu && !ort.kanal) freizeichen();
    if (video && j.spricht) await kameraSetzen(true);
    klaengeVorbereiten();
    void raeumeLaden();
  } finally { beginnt = false; }
}

let pulsUhr = 0, pegelUhr = 0, warteUhr = 0, gueteUhr = 0, meldeUhr = 0;
/** „Es klingelt“ für den, der anruft – bis jemand rangeht */
function freizeichen(): void { if (jetzt && !jetzt.angenommen && !merken().ohneKlaenge) freizeichenStarten(klangWahl()); }

async function puls(): Promise<void> {
  const j = jetzt;
  if (!j?.id) return;
  void umwegMelden(j);
  const stand = j.stand;
  const { data, error } = await db().rpc("anruf_puls", { _anruf: j.id, _sitzung: j.sitzung, _ton: Boolean(j.strom.ton) && !j.stumm, _bild: Boolean(j.strom.kamera), _schirm: Boolean(j.strom.schirm) });
  if (jetzt !== j || error) return; // Netz kurz weg: das nächste Lebenszeichen kommt in 30 Sekunden
  if (data === null) { abbauen(); toast("Der Anruf ist beendet.", "info"); return; }
  if (j.stand === stand) listeSetzen(data); // sonst ist die zugeschickte Liste neuer als diese Antwort
  if (j.liste.length > 1 || j.ort.kanal) j.allein = Date.now();
  else if (Date.now() - j.allein > ALLEIN_MS) { void auflegen(); toast("Du warst 10 Minuten allein im Anruf – aufgelegt.", "info"); }
}
function zustandMelden(): void {
  kachelnZeigen();
  standSagen();
  medienTasten(false);
  appMelden();
  clearTimeout(meldeUhr);
  meldeUhr = window.setTimeout(() => void puls(), 150);
}

function listeSetzen(roh: unknown): void {
  const j = jetzt;
  if (!j || !Array.isArray(roh)) return;
  const vorher = new Set(j.liste.map((p) => p.id)), warLeer = !j.liste.length;
  j.liste = roh.filter((p) => p && typeof p.id === "string").slice(0, 25);
  const neue = j.liste.filter((p) => !vorher.has(p.id) && p.id !== ich()), weg = [...vorher].some((id) => !j.liste.some((p) => p.id === id));
  const erste = !warLeer && j.liste.length > 1 && !j.angenommen && !j.ort.kanal;
  if (!warLeer && neue.length) ton(erste ? "verbunden" : "kommt");
  else if (!warLeer && weg) ton("geht");
  if (j.liste.length > 1) {
    freizeichenStoppen();
    if (!j.angenommen) { j.angenommen = true; j.seit = Date.now(); }
    clearTimeout(warteUhr);
  }
  j.netz?.abgleichen(j.liste);
  const selbst = j.liste.find((p) => p.id === ich());
  // Nur wenn die Gruppe das Recht ändert: Wer selbst nur zuhören wollte, hört weiter nur zu
  if (selbst && j.recht !== null && selbst.spricht !== j.recht) {
    j.spricht = selbst.spricht;
    if (!j.spricht) { j.stumm = true; stromWeg(j, "ton"); stromWeg(j, "kamera"); stromWeg(j, "schirm"); void tonLegen(j); for (const l of ["kamera", "schirm", "schirmton"] as const) void j.netz?.spur(l, null); }
    toast(j.spricht ? "Du kannst wieder mitreden. Tippe auf das Mikrofon." : selbst.zwang ? "Du wurdest in diesem Anruf stummgeschaltet und hörst jetzt zu." : "Du hörst jetzt nur noch zu.", "info");
  } else if (selbst?.kamera === false && (j.strom.kamera || j.strom.schirm)) { void kameraSetzen(false); void schirmSetzen(false); }
  for (const id of new Set([...toene_.keys(), ...j.dort.keys()].map((k) => k.split("/")[0]))) if (!j.liste.some((p) => p.id === id) && vorher.has(id)) { stromAufraeumen(id); j.dort.delete(id); }
  if (selbst) j.recht = selbst.spricht;
  kachelnZeigen();
  if (j.ort.kanal) w.gsraKanaele?.zeigen?.(); // Personenzahl am Sprachraum
  appMelden();
}

async function auflegen(klangDazu?: KlangName): Promise<void> {
  const j = jetzt;
  if (!j) return;
  abbauen(klangDazu);
  if (j.id) { void umwegMelden(j, true).catch(() => {}); try { await db().rpc("anruf_verlassen", { _anruf: j.id, _sitzung: j.sitzung }); } catch { /* das Lebenszeichen fehlt dann, der Anruf endet von selbst */ } }
  void raeumeLaden();
}
/** Alles Eigene beenden, ohne der Datenbank Bescheid zu geben */
function abbauen(klangDazu?: KlangName): void {
  const j = jetzt;
  if (!j) return;
  jetzt = null;
  for (const u of [pulsUhr, pegelUhr, gueteUhr]) clearInterval(u);
  clearTimeout(warteUhr);
  clearTimeout(meldeUhr);
  clearTimeout(j.umweg.uhr);
  freizeichenStoppen();
  j.netz?.ende();
  j.tor?.ende();
  (["ton", "kamera", "schirm"] as const).forEach((l) => stromWeg(j, l));
  messer?.ende();
  messer = null;
  for (const id of new Set([...toene_.keys()].map((k) => k.split("/")[0]))) stromAufraeumen(id);
  bilder.clear();
  fensterWeg();
  if (j.id) ton(klangDazu ?? (j.ort.kanal ? "raum-raus" : "aufgelegt"));
  if (j.ort.kanal) w.gsraKanaele?.zeigen?.();
  medienTasten(false);
  klingelnPruefen(); // klopft noch jemand an, klingelt es jetzt richtig
  appMelden();
  if (document.hidden && w.gsraPausiert?.()) weghoeren();
}

// ---------------------------------------------------------------------------------------------------------------------
// Ton und Bild der anderen
// ---------------------------------------------------------------------------------------------------------------------
const toene_ = new Map<string, HTMLAudioElement>(), bilder = new Map<string, MediaStream>(), verstaerkt = new Map<string, Verstaerker>();
function stromAngekommen(id: string, l: Leitung, strom: MediaStream): void {
  if (l !== "ton") { bilder.set(`${id}/${l}`, strom); kachelnZeigen(); return; }
  verstaerkt.get(id)?.ende();
  verstaerkt.delete(id);
  tonSpielen(id, strom);
  lautStellen(id);
}
/** Ton einer Person („id“) oder ihres geteilten Bildschirms („id/schirmton“) */
function tonSpielen(schluessel: string, strom: MediaStream): void {
  let a = toene_.get(schluessel);
  if (!a) { a = el("audio"); a.autoplay = true; toene_.set(schluessel, a); document.body.append(a); }
  if (a.srcObject === strom) return;
  a.srcObject = strom;
  ausgabeSetzen(a);
  void a.play().catch(() => { tonFehlt = true; kachelnZeigen(); });
}
let tonFehlt = false;
function lautStellen(id: string): void {
  const a = toene_.get(id), p = jetzt?.liste.find((x) => x.id === id), wert = lautVon(id), still = Boolean(p && !p.spricht); // wer nur zuhören darf, ist auch dann nicht zu hören, wenn sein Gerät etwas sendet
  if (!a) return;
  if (wert > 1 && !still) {
    // Mehr als 100 % kann der Browser nicht selbst: dann läuft der Ton durch einen Verstärker mit Begrenzer
    if (!verstaerkt.has(id) && a.srcObject) { const v = verstaerker(a.srcObject as MediaStream, wert); if (v) verstaerkt.set(id, v); }
    verstaerkt.get(id)?.laut(wert);
  } else { verstaerkt.get(id)?.ende(); verstaerkt.delete(id); }
  a.volume = Math.min(1, wert);
  a.muted = still || verstaerkt.has(id);
  const s = toene_.get(`${id}/schirmton`);
  if (s) { s.volume = Math.min(1, wert); s.muted = still; }
}
/** Den Ton eines geteilten Bildschirms nur spielen, solange geteilt wird */
function schirmtonZeigen(p: Person): void {
  const s = `${p.id}/schirmton`, strom = bilder.get(s);
  if (p.schirm && strom && p.id !== ich()) { if (!toene_.has(s)) tonSpielen(s, strom); }
  else tonWeg(s);
}
function tonWeg(schluessel: string): void { const a = toene_.get(schluessel); if (a) { a.srcObject = null; a.remove(); toene_.delete(schluessel); } }
function stromAufraeumen(id: string): void {
  verstaerkt.get(id)?.ende();
  verstaerkt.delete(id);
  tonWeg(id);
  tonWeg(`${id}/schirmton`);
  for (const k of [...bilder.keys()]) if (k.startsWith(`${id}/`)) bilder.delete(k);
}

// ---------------------------------------------------------------------------------------------------------------------
// Anruf-Fenster
// ---------------------------------------------------------------------------------------------------------------------
interface Kachel { el: HTMLElement; video: HTMLVideoElement; gesicht: HTMLElement; name: HTMLElement; zeichen: HTMLElement; lage: HTMLElement; mehr: HTMLButtonElement; hand: HTMLElement; ohne: HTMLElement; netz: HTMLElement }
const kacheln = new Map<string, Kachel>();
let gross: string | null = null; // diese Kachel ist hervorgehoben
let sprecher = sprecherWahl(), vornSprecher: string | null = null; // Sprecher-Ansicht

function bild(name: string, avatar: string | null, icon = ""): HTMLElement {
  const b = el("span", "an-bild");
  const buchstabe = () => (icon ? b.replaceChildren(symbol(icon)) : b.replaceChildren(name.trim().charAt(0).toUpperCase() || "?"));
  buchstabe();
  if (avatar && /^https:\/\//.test(avatar) && !icon) {
    const i = el("img");
    i.alt = "";
    i.addEventListener("error", buchstabe);
    i.src = w.gsraAvatarKlein?.(avatar) ?? avatar;
    b.replaceChildren(i);
  }
  return b;
}
const dauer = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), z = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${z(Math.floor(s / 60) % 60)}:${z(s % 60)}` : `${Math.floor(s / 60)}:${z(s % 60)}`;
};

let rahmen: HTMLElement | null = null, klappen: Klappe[] = [], raum: Raumchat | null = null, pip: Window | null = null, neben = false;
const hinweise = new Map<string, string>();
const knopfVon = (name: string) => rahmen?.querySelector<HTMLButtonElement>(`.an-${name}`) ?? null;

function groesse(neu?: "klein" | "gross"): void {
  const f = rahmen;
  if (!f || pip) return;
  f.dataset.groesse = neu ?? (f.dataset.groesse === "gross" ? "klein" : "gross");
  const b = f.querySelector<HTMLButtonElement>(".an-kopf .an-gross"), g = f.dataset.groesse === "gross";
  if (b) { b.title = g ? "Verkleinern – der Chat bleibt benutzbar" : "Vergrößern"; b.setAttribute("aria-label", b.title); b.replaceChildren(symbol(g ? "fa-compress" : "fa-expand")); }
  klappen.forEach((k) => k.zu());
  if (!g) { nebenSetzen(false); if (raum) raum.el.hidden = true; }
  chatKnopf();
}

/** Großes Fenster neben dem echten Chat statt darüber: Das Fenster legt sich über die Chatliste, rechts (auf dem Handy unten)
 *  bleibt der Messenger, wie er ist */
function nebenSetzen(an: boolean): void {
  neben = an && Boolean(rahmen) && rahmen!.dataset.groesse === "gross" && !jetzt?.ort.kanal;
  document.body.classList.toggle("an-neben", neben);
  rahmen?.classList.toggle("neben", neben);
  if (neben) { nebenMessen(); nebenWache ??= new ResizeObserver(nebenMessen); const c = document.querySelector(".wa-container"); if (c) nebenWache.observe(c); }
  else nebenWache?.disconnect();
  chatKnopf();
}
let nebenWache: ResizeObserver | null = null;
function nebenMessen(): void {
  const r = document.querySelector(".wa-container")?.getBoundingClientRect();
  if (!neben || !rahmen || !r) return;
  const schmal = innerWidth <= 850, chat = schmal ? 0 : Math.round(Math.min(430, Math.max(350, r.width * 0.34))), hoch = schmal ? Math.round(r.height * 0.46) : r.height;
  for (const [n, x] of [["l", r.left], ["t", r.top], ["w", r.width - chat], ["h", hoch]] as const) rahmen.style.setProperty(`--an-${n}`, `${Math.round(x)}px`);
  document.body.style.setProperty("--an-chat", `${chat}px`);
  document.body.style.setProperty("--an-teil", `${hoch}px`);
}
function chatSchalten(): void {
  const j = jetzt, f = rahmen;
  if (!j || !f) return;
  neueNachricht(false);
  if (j.ort.kanal && raum) {
    if (f.dataset.groesse === "klein") { groesse("gross"); raum.el.hidden = false; } else raum.el.hidden = !raum.el.hidden;
    if (!raum.el.hidden) raum.fokus();
    chatKnopf();
    return;
  }
  if (f.dataset.groesse === "klein") { chatZeigen(j.ort.chat); return; } // klein: Der Chat liegt schon daneben
  if (!neben && offen?.id !== j.ort.chat) messenger().chatOeffnen?.(j.ort.chat);
  nebenSetzen(!neben);
  if (neben && innerWidth > 850) window.setTimeout(() => document.getElementById("messageInput")?.focus({ preventScroll: true }), 200);
}
const chatAuf = () => Boolean(neben || (raum && !raum.el.hidden));
function chatKnopf(): void {
  const b = knopfVon("chat"), auf = chatAuf();
  if (!b) return;
  b.classList.toggle("an", auf);
  b.setAttribute("aria-pressed", String(auf));
  b.title = auf ? "Chat schließen" : jetzt?.ort.kanal ? "Chat im Raum öffnen" : "Chat öffnen";
  b.setAttribute("aria-label", b.classList.contains("neu") ? `${b.title} (neue Nachricht)` : b.title);
}
function neueNachricht(da: boolean): void { knopfVon("chat")?.classList.toggle("neu", da); chatKnopf(); }
/** Kommt im Chat dieses Anrufs etwas Neues, während das große Fenster ihn verdeckt, zeigt der Chat-Knopf einen Punkt */
let nachrichtenWache: MutationObserver | null = null;
function nachrichtenHoeren(): void {
  const box = document.getElementById("chatMessages");
  nachrichtenWache?.disconnect();
  if (!box) return;
  nachrichtenWache = new MutationObserver((liste) => {
    if (!jetzt || jetzt.ort.kanal || offen?.id !== jetzt.ort.chat || rahmen?.dataset.groesse !== "gross" || neben) return;
    const neue = liste.flatMap((m) => [...m.addedNodes]).filter((n): n is HTMLElement => n instanceof HTMLElement && n.matches(".message-other") && !n.querySelector(".an-karte"));
    if (neue.length && neue.length <= 3 && box.lastElementChild?.contains(neue[neue.length - 1])) { neueNachricht(true); ton("nachricht"); }
  });
  nachrichtenWache.observe(box, { childList: true, subtree: true });
}

/** Zeile unter dem Kopf: warum etwas nicht geht, in einem Satz. Wegklicken gilt, bis sich etwas ändert */
function hinweis(was: "mikro" | "kamera" | "netz", text: string): void {
  if (text) hinweise.set(was, text); else hinweise.delete(was);
  const z = rahmen?.querySelector<HTMLElement>(".an-hinweis"), erster = (["kamera", "mikro", "netz"] as const).find((k) => hinweise.has(k));
  if (!z) return;
  z.hidden = !erster;
  if (erster) { z.dataset.was = erster; const p = z.querySelector("p")!; if (p.textContent !== hinweise.get(erster)) p.textContent = hinweise.get(erster)!; z.querySelector("i")!.className = `fa-solid ${erster === "kamera" ? "fa-video-slash" : erster === "mikro" ? "fa-microphone-slash" : "fa-signal"}`; }
}
function hinweisBlinken(): void { const z = rahmen?.querySelector<HTMLElement>(".an-hinweis"); if (z) { z.classList.remove("blinkt"); void z.offsetWidth; z.classList.add("blinkt"); } }
/** Für Vorlesehilfen */
function ansagen(text: string): void { const a = rahmen?.querySelector(".an-ansage"); if (a) a.textContent = text; }

/** Klein steht das Fenster oben rechts im Chat (die neuesten Nachrichten und das Eingabefeld bleiben frei) und lässt sich verschieben */
function platz(f: HTMLElement, kopf: HTMLElement): void {
  const chat = document.getElementById("chatHeader")?.getBoundingClientRect();
  f.style.setProperty("--an-oben", `${Math.round(Math.max(12, chat && chat.height ? chat.bottom + 12 : 90))}px`);
  kopf.addEventListener("pointerdown", (e) => {
    if (f.dataset.groesse !== "klein" || (e.target as Element).closest("button") || e.button) return;
    const r = f.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    kopf.setPointerCapture(e.pointerId);
    const ziehen = (m: PointerEvent) => {
      f.style.setProperty("--an-x", `${Math.round(Math.min(Math.max(6, m.clientX - dx), innerWidth - r.width - 6))}px`);
      f.style.setProperty("--an-oben", `${Math.round(Math.min(Math.max(6, m.clientY - dy), innerHeight - 90))}px`);
      f.classList.add("frei");
    };
    const los = () => { kopf.removeEventListener("pointermove", ziehen); kopf.removeEventListener("pointerup", los); kopf.removeEventListener("pointercancel", los); };
    kopf.addEventListener("pointermove", ziehen);
    kopf.addEventListener("pointerup", los);
    kopf.addEventListener("pointercancel", los);
  });
}

function fensterWeg(): void {
  pip?.close();
  pip = null;
  nebenSetzen(false);
  nachrichtenWache?.disconnect();
  klappen.forEach((k) => k.zu());
  klappen = [];
  rasterWache?.disconnect();
  rasterWache = null;
  if (document.fullscreenElement === document.documentElement) void document.exitFullscreen().catch(() => {});
  hinweise.clear();
  kacheln.clear();
  rahmen?.remove();
  rahmen = raum = null;
}
function fensterZeigen(start: "klein" | "gross"): void {
  fensterWeg();
  gross = null;
  vornSprecher = null;
  sprecher = sprecherWahl();
  tonFehlt = false;
  const f = el("section", "an-fenster"), kopf = el("div", "an-kopf"), text = el("div", "an-titel"), j = jetzt!;
  rahmen = f;
  f.id = "anrufFenster";
  f.setAttribute("aria-label", `Anruf: ${j.ort.titel}`);
  text.append(el("strong", "", j.ort.titel), el("small", "an-lage", "Verbinde …"));
  const g = kleinerKnopf("fa-expand", "Vergrößern", "", true, () => groesse());
  g.classList.add("an-gross");
  const ansicht = kleinerKnopf("fa-table-cells-large", "Ansicht wechseln", "", true, ansichtWechseln);
  ansicht.classList.add("an-ansicht");
  const voll = kleinerKnopf("fa-maximize", "Ganzer Bildschirm", "", true, () => { if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); else void document.documentElement.requestFullscreen().then(() => groesse("gross")).catch(() => toast("Der ganze Bildschirm geht hier gerade nicht.", "info")); });
  voll.classList.add("an-voll");
  voll.hidden = !document.fullscreenEnabled;
  kopf.append(symbol(j.ort.kanal ? "fa-volume-high" : "fa-phone"), text, ansicht, voll, g);
  const hin = el("div", "an-hinweis"), kreuz = kleinerKnopf("fa-xmark", "Hinweis ausblenden", "", true, () => { const was = hin.dataset.was as "mikro" | "kamera" | "netz"; if (was === "netz") netzStill = true; hinweis(was, ""); });
  hin.setAttribute("role", "status");
  hin.hidden = true;
  hin.append(symbol("fa-video-slash"), el("p"), kreuz);

  const reihe = el("div", "an-knoepfe");
  const taste = (name: string, titel: string, tun: () => void) => {
    const b = el("button", `an-knopf an-${name}`);
    b.type = "button";
    b.dataset.titel = titel;
    b.addEventListener("click", tun);
    reihe.append(b);
    return b;
  };
  const mikro = taste("mikro", "Mikrofon", () => { if (modus() === "taste" && jetzt?.strom.ton && !jetzt.stumm) return; void stummSetzen(!(jetzt?.stumm ?? true)); });
  // Mit Sprechtaste gilt der Knopf auch als Taste: halten zum Sprechen (Handy)
  mikro.addEventListener("pointerdown", () => sprechtaste(true));
  for (const e of ["pointerup", "pointercancel", "pointerleave"] as const) mikro.addEventListener(e, () => sprechtaste(false));
  taste("kamera", "Kamera", () => void kameraSetzen(!jetzt?.strom.kamera));
  if (kannTeilen()) taste("schirm", "Bildschirm teilen", () => void schirmSetzen(!jetzt?.strom.schirm));
  const lachen = taste("reaktionen", "Reagieren", () => reaktionen.umschalten());
  taste("chat", "Chat", chatSchalten);
  const punkte = taste("menue", "Mehr", () => menue.umschalten());
  taste("weg", "Auflegen", () => void auflegen());
  f.append(kopf, hin);

  const reaktionen = klappe("reaktionen", "Reagieren", lachen, () => { menue.zu(); handZeile.text(jetzt?.hand ? "Hand senken" : "Hand heben"); });
  reaktionsKnoepfe(reaktionen, reagieren);
  const handZeile = zeile(reaktionen, "an-hand-zeile", "fa-hand", "Hand heben", "H", () => handHeben());
  const menue = klappe("mehr", "Mehr", punkte, () => { reaktionen.zu(); menueFuellen(); });
  const hand = zeile(menue, "an-hand-menue", "fa-hand", "Hand heben", "H", () => handHeben());
  const holenZeile = zeile(menue, "an-holen", "fa-user-plus", "Weitere anrufen", "", () => void personenRufen());
  const klein = zeile(menue, "an-pip", "fa-window-restore", "Kleines Fenster über allem", "", () => void pipStarten());
  zeile(menue, "an-optionen", "fa-sliders", "Ton, Bild und Klänge", "", () => optionen());
  zeile(menue, "an-tasten", "fa-keyboard", "Tastenkürzel", "", kuerzelFenster);
  const menueFuellen = () => {
    hand.text(jetzt?.hand ? "Hand senken" : "Hand heben");
    klein.knopf.hidden = !kannPip();
    holenZeile.knopf.hidden = true;
    void kannHolen().then((ja) => { holenZeile.knopf.hidden = !ja; });
  };
  klappen = [reaktionen, menue];

  const einschalten = knopf("Ton einschalten", "primary", () => { tonFehlt = false; toene_.forEach((a) => void a.play().catch(() => {})); kachelnZeigen(); });
  einschalten.classList.add("an-ton");
  const mitte = el("div", "an-mitte");
  const feld = el("div", "an-kacheln");
  mitte.append(feld);
  rasterWache?.disconnect();
  rasterWache = new ResizeObserver(() => rasterSetzen());
  rasterWache.observe(feld);
  if (j.ort.kanal) { raum = raumchat(raumSchreiben, () => { if (raum) raum.el.hidden = true; chatKnopf(); knopfVon("chat")?.focus(); }); raum.el.hidden = true; mitte.append(raum.el); }
  const ansage = el("span", "an-ansage");
  ansage.setAttribute("aria-live", "polite");
  f.append(mitte, einschalten, reaktionen.el, menue.el, reihe, ansage);
  document.body.append(f);
  platz(f, kopf);
  groesse(start);
  kachelnZeigen();
  nachrichtenHoeren();
}

/** Raster: alle gleich groß. Sprecher: Wer gerade spricht, steht groß vorn */
function ansichtWechseln(): void {
  merke({ ansicht: merken().ansicht === "sprecher" ? "raster" : "sprecher" });
  gross = null;
  kachelnZeigen();
}

// Kleines Fenster, das über allen anderen Programmen liegt. Kann der Browser nur Videos so zeigen, dann wenigstens das Bild
const pipFenster = (): { requestWindow: (o: { width: number; height: number }) => Promise<Window> } | null => (window as any).documentPictureInPicture ?? null;
const kannPip = (): boolean => !pip && Boolean(pipFenster() || (document.pictureInPictureEnabled && rahmen?.querySelector("video:not([hidden])")));
async function pipStarten(): Promise<void> {
  const f = rahmen, api = pipFenster();
  if (!f || !jetzt || pip) return;
  if (!api) {
    const v = f.querySelector<HTMLVideoElement>(".an-kachel.vorn video:not([hidden]), .an-kachel:not(.eigen) video:not([hidden]), video:not([hidden])");
    await v?.requestPictureInPicture?.().catch(() => toast("Das kleine Fenster geht hier gerade nicht.", "info"));
    return;
  }
  try {
    nebenSetzen(false);
    const p = await api.requestWindow({ width: 380, height: 320 }), vorher = f.dataset.groesse as "klein" | "gross";
    if (rahmen !== f) { p.close(); return; }
    for (const s of document.querySelectorAll('link[rel="stylesheet"], style')) p.document.head.append(s.cloneNode(true));
    for (const a of document.documentElement.attributes) p.document.documentElement.setAttribute(a.name, a.value);
    p.document.title = jetzt.ort.titel;
    p.document.body.className = "an-pip-seite";
    pip = p;
    f.dataset.groesse = "pip";
    p.document.body.append(f);
    tastenHoeren(p);
    videosWeiter();
    p.addEventListener("pagehide", () => {
      if (pip !== p) return;
      pip = null;
      if (rahmen !== f) return;
      document.body.append(f);
      groesse(vorher);
      videosWeiter();
      kachelnZeigen();
    });
    kachelnZeigen();
  } catch { toast("Das kleine Fenster geht hier gerade nicht.", "info"); }
}
/** Nach dem Umzug in ein anderes Fenster stehen Videos still */
const videosWeiter = () => rahmen?.querySelectorAll("video").forEach((v) => { if (v.srcObject) void v.play().catch(() => {}); });

/** Mikrofon- und Auflegen-Tasten von Headset, Tastatur und Betriebssystem */
let medienAn = false;
function medienTasten(neu: boolean): void {
  const m = navigator.mediaSession as any;
  if (!m?.setActionHandler) return;
  const j = jetzt, setzen = (was: string, tun: (() => void) | null) => { try { m.setActionHandler(was, tun); } catch { /* kennt dieser Browser nicht */ } };
  if (!j) { if (medienAn) { medienAn = false; for (const x of ["togglemicrophone", "togglecamera", "hangup"]) setzen(x, null); } return; }
  if (neu || !medienAn) { medienAn = true; setzen("togglemicrophone", () => void stummSetzen(!(jetzt?.stumm ?? true))); setzen("togglecamera", () => void kameraSetzen(!jetzt?.strom.kamera)); setzen("hangup", () => void auflegen()); }
  try { m.setMicrophoneActive?.(!j.stumm); m.setCameraActive?.(Boolean(j.strom.kamera)); } catch { /* ebenso */ }
}

/** Schreibt gerade jemand? Dann gehören die Tasten dem Text */
const tippt = (e: Event): boolean => Boolean((e.composedPath()[0] as Element | null)?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable='false'])"));
const textlos = (code: string): boolean => /^(Control|Alt|Shift|F\d|CapsLock|Pause|ScrollLock)/.test(code); // stört beim Tippen nicht
function tastenHoeren(f: Window): void {
  f.addEventListener("keydown", (e) => {
    const j = jetzt, sprech = merken().taste ?? TASTE;
    if (!j || (document.querySelector(".gsra-dialog-overlay:not([hidden])") && f === window)) return;
    if (modus() === "taste" && e.code === sprech && (!tippt(e) || textlos(sprech))) { if (!textlos(sprech)) e.preventDefault(); sprechtaste(true); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || tippt(e)) return;
    const ziffer = /^[1-8]$/.exec(e.key);
    if (ziffer) { reagieren(Number(ziffer[0]) - 1); return; }
    const tun = ({ KeyM: () => void stummSetzen(!j.stumm), KeyV: () => void kameraSetzen(!j.strom.kamera), KeyB: () => { if (kannTeilen()) void schirmSetzen(!j.strom.schirm); }, KeyH: () => handHeben(), KeyR: () => klappen[0]?.umschalten(), KeyC: chatSchalten, KeyG: () => groesse() } as Record<string, () => void>)[KUERZEL.find(([t]) => t === e.key.toUpperCase())?.[1] ?? ""];
    if (tun) { e.preventDefault(); tun(); }
  });
  f.addEventListener("keyup", (e) => { if (e.code === (merken().taste ?? TASTE)) { if (jetzt && modus() === "taste" && !tippt(e) && !textlos(e.code)) e.preventDefault(); sprechtaste(false); } });
  f.addEventListener("blur", () => sprechtaste(false));
}
tastenHoeren(window);

function kachelFuer(schluessel: string, p: Person, schirm: boolean): Kachel {
  const da = kacheln.get(schluessel);
  if (da) return da;
  const k: Kachel = { el: el("div", `an-kachel${schirm ? " schirm" : ""}`), video: el("video"), gesicht: bild(p.name, p.avatar), name: el("span", "an-name"), zeichen: el("span", "an-zeichen"), lage: el("div", "an-stoerung"), mehr: el("button", "an-mehr"), hand: el("span", "an-hand", "✋"), ohne: el("span", "an-ohne"), netz: el("span", "an-netz") };
  k.video.muted = true;
  k.video.autoplay = true;
  k.video.playsInline = true;
  // Hochkant gefilmt (Handy): ganz zeigen statt beschneiden
  k.video.addEventListener("resize", () => k.el.classList.toggle("hochkant", k.video.videoHeight > k.video.videoWidth * 1.1));
  k.mehr.type = "button";
  k.hand.hidden = k.ohne.hidden = k.netz.hidden = true;
  k.hand.setAttribute("role", "img");
  k.netz.append(symbol("fa-signal"));
  k.ohne.append(symbol("fa-video-slash"), el("span", "", "ohne Kamera"));
  k.ohne.title = "ohne Kamera";
  k.mehr.append(symbol(schirm ? "fa-up-right-and-down-left-from-center" : "fa-sliders"));
  k.mehr.title = schirm ? "Vollbild" : `Lautstärke von ${p.name}`;
  k.mehr.setAttribute("aria-label", k.mehr.title);
  k.mehr.addEventListener("click", (e) => { e.stopPropagation(); if (schirm) void k.video.requestFullscreen?.().catch(() => {}); else personFenster(p.id); });
  const fuss = el("div", "an-fuss");
  fuss.append(k.zeichen, k.name, k.netz);
  k.el.append(k.gesicht, k.video, k.ohne, k.lage, fuss, k.hand, k.mehr);
  k.el.addEventListener("click", () => { gross = gross === schluessel ? null : schluessel; if (rahmen?.dataset.groesse === "klein") groesse("gross"); kachelnZeigen(); });
  kacheln.set(schluessel, k);
  return k;
}
function videoSetzen(v: HTMLVideoElement, s: MediaStream | null): void {
  if (v.srcObject !== s) { v.srcObject = s; if (s) void v.play().catch(() => {}); }
  v.hidden = !s;
}

/** Im großen Fenster bekommt jedes Bild so viel Platz wie möglich */
let rasterWache: ResizeObserver | null = null;
function rasterSetzen(): void {
  const box = rahmen?.querySelector<HTMLElement>(".an-kacheln");
  if (!box) return;
  const n = box.children.length, an = rahmen!.dataset.groesse === "gross" && !box.classList.contains("mit-vorn") && n > 0;
  box.classList.toggle("raster", an);
  if (an) { const r = raster(box.clientWidth, box.clientHeight, n); box.style.setProperty("--an-kb", `${r.breite}px`); box.style.setProperty("--an-kh", `${r.hoehe}px`); }
  wunschPlanen();
}
function kachelnZeigen(): void {
  const f = rahmen, j = jetzt;
  if (!f || !j) return;
  const box = f.querySelector<HTMLElement>(".an-kacheln")!, soll: HTMLElement[] = [], gebraucht = new Set<string>();
  const liste: Person[] = j.liste.length ? j.liste : [{ id: ich(), name: messenger().name?.(ich()) ?? "Du", avatar: null, sitzung: j.sitzung, seit: "", ton: !j.stumm, bild: false, schirm: false, spricht: true }];
  const mitBild = j.video || liste.some((p) => p.bild) || Boolean(j.strom.kamera);
  for (const p of liste) {
    const eigen = p.id === ich(), da = !eigen && !j.netz?.ohneBild(p.id).her; // über den Vermittler kommt manchmal nur Ton
    const kamera = eigen ? j.strom.kamera ?? null : p.bild && da ? bilder.get(`${p.id}/kamera`) ?? null : null, schirm = eigen ? j.strom.schirm ?? null : p.schirm && da ? bilder.get(`${p.id}/schirm`) ?? null : null;
    const k = kachelFuer(p.id, p, false), lage = eigen ? "verbunden" : j.netz?.lage(p.id) ?? "verbindet", stumm = eigen ? j.stumm : !p.ton;
    gebraucht.add(p.id);
    if (!eigen) schirmtonZeigen(p);
    lautStellen(p.id);
    const d = eigen ? null : dortVon(j, p.id), keinMikro = eigen ? Boolean(j.fehlt.mikro) && !j.strom.ton : !d!.mikro && !p.ton, hand = eigen ? j.hand : d!.hand;
    k.hand.hidden = !hand;
    k.hand.setAttribute("aria-label", eigen ? "Deine Hand ist oben" : `${p.name} hebt die Hand`);
    k.ohne.hidden = !mitBild || Boolean(kamera) || (eigen ? j.fehlt.kamera !== "keins" : d!.kamera);
    k.netz.hidden = eigen || d!.guete === "gut" || lage !== "verbunden";
    k.netz.dataset.guete = d?.guete ?? "gut";
    k.netz.title = d?.guete === "schwach" ? "Verbindung schwach" : "Verbindung schwankt";
    k.el.classList.toggle("eigen", eigen);
    k.el.classList.toggle("gerade", eigen && merken().ungespiegelt === true);
    videoSetzen(k.video, kamera);
    k.name.textContent = eigen ? "Du" : p.name;
    k.zeichen.replaceChildren(...(!p.spricht || keinMikro ? [symbol("fa-headphones")] : stumm ? [symbol("fa-microphone-slash")] : []));
    k.zeichen.title = !p.spricht ? "Hört nur zu" : keinMikro ? "Ohne Mikrofon, hört zu" : stumm ? "Stumm" : "";
    k.mehr.hidden = eigen;
    k.lage.hidden = lage === "verbunden";
    if (!k.lage.hidden && k.lage.dataset.lage !== lage) {
      if (lage === "gestoert") {
        const b = el("button", "an-nochmal", "Noch einmal versuchen");
        b.type = "button";
        b.addEventListener("click", (e) => { e.stopPropagation(); jetzt?.netz?.nochmal(p.id); });
        k.lage.replaceChildren(el("span", "", "Keine direkte Verbindung möglich"), b);
      } else k.lage.replaceChildren(el("span", "", "Verbindet …"));
    }
    k.lage.dataset.lage = lage;
    soll.push(k.el);
    if (schirm) {
      const s = kachelFuer(`${p.id}/schirm`, p, true);
      gebraucht.add(`${p.id}/schirm`);
      videoSetzen(s.video, schirm);
      s.name.textContent = eigen ? "Dein Bildschirm" : `Bildschirm von ${p.name}`;
      s.lage.hidden = true;
      soll.unshift(s.el);
    }
  }
  for (const [s, k] of kacheln) if (!gebraucht.has(s)) { k.video.srcObject = null; k.el.remove(); kacheln.delete(s); if (gross === s) gross = null; }
  // Ein geteilter Bildschirm steht von selbst groß im Mittelpunkt
  const alsSprecher = merken().ansicht === "sprecher" && f.dataset.groesse === "gross" && liste.length > 1;
  const vorn = gross ?? [...gebraucht].find((s) => s.endsWith("/schirm")) ?? (alsSprecher ? (vornSprecher && gebraucht.has(vornSprecher) ? vornSprecher : liste.find((p) => p.id !== ich())?.id ?? null) : null);
  kacheln.forEach((k, s) => k.el.classList.toggle("vorn", s === vorn));
  // Kommt das erste Bild, wird das Fenster einmal von selbst groß – danach bestimmst du
  if (!j.gewachsen && !pip && liste.some((p) => p.id !== ich() && (p.bild || p.schirm))) { j.gewachsen = true; if (f.dataset.groesse === "klein") queueMicrotask(() => { if (jetzt === j) groesse("gross"); }); }
  box.dataset.zahl = String(soll.length);
  box.classList.toggle("mit-vorn", Boolean(vorn));
  soll.forEach((e, i) => { if (box.children[i] !== e) box.insertBefore(e, box.children[i] ?? null); });
  rasterSetzen();

  const taste = (name: string, icon: string, an: boolean, titel: string, gesperrt = false, warum = false) => {
    const b = f.querySelector<HTMLButtonElement>(`.an-knopf.an-${name}`);
    if (!b) return;
    if (b.dataset.icon !== icon) { b.dataset.icon = icon; b.replaceChildren(symbol(icon)); }
    b.classList.toggle("an", an);
    b.classList.toggle("fehlt", warum);
    b.disabled = gesperrt;
    b.title = titel;
    b.setAttribute("aria-label", titel);
  };
  const ohneMikro = j.spricht && Boolean(j.fehlt.mikro) && !j.strom.ton, ohneKamera = j.spricht && Boolean(j.fehlt.kamera) && !j.strom.kamera, mitTaste = modus() === "taste" && !j.stumm;
  taste("mikro", j.stumm || ohneMikro ? "fa-microphone-slash" : "fa-microphone", !j.stumm && !ohneMikro, !j.spricht ? "Du hörst hier nur zu" : ohneMikro ? MIKRO_SATZ[j.fehlt.mikro as Exclude<Fehlt, "">] : mitTaste ? `Halten zum Sprechen (${tastenName(merken().taste ?? TASTE)})` : j.stumm ? "Mikrofon einschalten" : "Stumm schalten", !j.spricht, ohneMikro);
  taste("kamera", j.strom.kamera ? "fa-video" : "fa-video-slash", Boolean(j.strom.kamera), !j.spricht ? "Du hörst hier nur zu" : ohneKamera ? KAMERA_SATZ[j.fehlt.kamera as Exclude<Fehlt, "">] : j.strom.kamera ? "Kamera ausschalten" : "Kamera einschalten", !j.spricht, ohneKamera);
  taste("schirm", "fa-display", Boolean(j.strom.schirm), j.strom.schirm ? "Bildschirm nicht mehr teilen" : "Bildschirm teilen", !j.spricht);
  taste("reaktionen", "fa-face-smile", j.hand > 0, "Reagieren und Hand heben");
  taste("chat", "fa-message", chatAuf(), "Chat");
  chatKnopf();
  taste("menue", "fa-ellipsis", false, "Mehr");
  taste("weg", "fa-phone-slash", false, j.ort.kanal ? "Raum verlassen" : "Auflegen");
  const ansicht = f.querySelector<HTMLButtonElement>(".an-ansicht");
  if (ansicht) { const s = merken().ansicht === "sprecher", titel = s ? "Alle gleich groß zeigen" : "Wer spricht, groß zeigen"; ansicht.hidden = liste.length < 2; if (ansicht.title !== titel) { ansicht.title = titel; ansicht.setAttribute("aria-label", titel); ansicht.replaceChildren(symbol(s ? "fa-table-cells-large" : "fa-user-large")); } }
  f.querySelector<HTMLElement>(".an-ton")!.hidden = !tonFehlt;
  f.classList.toggle("mit-bild", liste.some((p) => p.bild || p.schirm) || Boolean(j.strom.kamera || j.strom.schirm));
  lageZeigen();
}
function lageZeigen(): void {
  const t = rahmen?.querySelector(".an-lage"), j = jetzt;
  if (!t || !j) return;
  const n = j.liste.length;
  const text = !j.id ? "Verbinde …" : n > 1 ? `${j.ort.direkt ? "" : `${n} dabei · `}${dauer(Date.now() - j.seit)}` : j.ort.kanal ? "Du bist allein im Raum" : j.angenommen ? "Du bist gerade allein" : j.ort.direkt ? "Es klingelt …" : "Warte auf andere …";
  if (t.textContent !== text) t.textContent = text;
}
function pegelZeigen(): void {
  const j = jetzt;
  if (!j || (document.hidden && !pip)) return;
  const pegel = new Map<string, number>();
  for (const p of j.liste) {
    const eigen = p.id === ich(), k = kacheln.get(p.id), laut = !eigen && p.spricht && p.ton ? j.netz?.pegel(p.id) ?? 0 : 0;
    if (!eigen) pegel.set(p.id, laut);
    k?.el.classList.toggle("spricht", p.spricht && (eigen ? eigenSpricht() : laut > 0.02));
  }
  if (merken().ansicht === "sprecher") { const neu = sprecher(pegel, performance.now()); if (neu !== vornSprecher) { vornSprecher = neu; kachelnZeigen(); } }
  lageZeigen();
}
/** Alle paar Sekunden nachsehen, wie gut es ankommt (rechnet nur dieses Gerät, fragt niemanden) */
let netzStill = false;
async function gueteMessen(): Promise<void> {
  const j = jetzt;
  if (!j?.netz || (document.hidden && !pip)) return;
  let anders = false;
  const andere = j.liste.filter((p) => p.id !== ich());
  await Promise.all(andere.map(async (p) => {
    const m = await j.netz?.messwert(p.id).catch(() => null), d = dortVon(j, p.id);
    if (!m) return;
    const k = gueteklasse(m);
    d.schwach = k === "schwach" ? d.schwach + 1 : 0;
    const neu = k === "schwach" && d.schwach < 2 ? "mittel" : k; // ein einzelner Aussetzer ist noch keine schwache Verbindung
    if (neu !== d.guete) { d.guete = neu; anders = true; }
  }));
  if (jetzt !== j) return;
  if (anders) kachelnZeigen();
  const satz = guetesatz(andere.filter((p) => dortVon(j, p.id).guete === "schwach").map((p) => p.name), andere.length, Boolean(j.strom.kamera));
  if (!satz) netzStill = false;
  if (satz !== (hinweise.get("netz") ?? "") && !(satz && netzStill)) hinweis("netz", satz);
}

function personFenster(id: string): void {
  const p = jetzt?.liste.find((x) => x.id === id), j = jetzt;
  if (!p || !j) return;
  const { box, zu } = fenster(p.name, "fa-sliders"), d = dortVon(j, id);
  const { feld, ein } = regler("Lautstärke, nur für dich", 0, 200, lautVon(id) * 100, (n) => `${n} %`, (n) => { lautMerken(id, n / 100); lautStellen(id); });
  const mitte = knopf("Zurück auf 100 %", "secondary", () => { ein.value = "100"; ein.dispatchEvent(new Event("input")); });
  box.append(feld, mitte, el("p", "gr-hinweis", d.guete === "gut" ? "Verbindung: gut" : d.guete === "mittel" ? "Verbindung: schwankt gerade etwas" : "Verbindung: gerade schwach. Näher am WLAN oder mit Kabel wird es besser."));
  if (!j.ort.direkt && w.gsraGruppen?.gueltig(j.ort.chat) && (w.gsraGruppen.darf("sprachleitung", false) || w.gsraGruppen.darf("stumm", false)) && w.gsraGruppen.ueber?.(id) !== false) {
    const unten = el("div", "gsra-dialog-actions");
    if (w.gsraGruppen.darf("sprachleitung", false)) unten.append(knopf(p.zwang ? "Wieder sprechen lassen" : "Für alle stummschalten", "secondary", async () => {
      if (await holen("anruf_stumm", { _anruf: j.id, _user: id, _an: !p.zwang })) { zu(); toast(p.zwang ? `${p.name} kann wieder sprechen.` : `${p.name} ist für alle stumm.`, "success"); }
    }));
    unten.append(knopf("Aus dem Anruf entfernen", "secondary", async () => {
      if (await holen("anruf_entfernen", { _anruf: j.id, _user: id })) { zu(); toast(`${p.name} ist nicht mehr im Anruf und kann frühestens in 10 Minuten zurückkommen.`, "success"); }
    }));
    box.append(unten);
  }
}

function optionen(reiter: Reiter = "mikrofon"): void {
  void einstellungen({
    mikro: () => jetzt?.strom.ton ?? null, kamera: () => jetzt?.strom.kamera ?? null, guete: gueteJetzt, frei: () => !jetzt || jetzt.stufe === "paddock",
    mikroNeu: () => { const j = jetzt; if (j?.strom.ton) void mikrofonAnschliessen(j); },
    kameraNeu: () => { if (jetzt?.strom.kamera) void kameraSetzen(true); },
    bildNeu: () => { const j = jetzt; if (!j) return; j.netz?.gueteSetzen(gueteJetzt()); if (j.strom.kamera) void kameraSetzen(true); gewuenscht.clear(); kachelnZeigen(); },
    ausgabeNeu: () => { toene_.forEach(ausgabeSetzen); werkAusgabe(); },
    modusNeu: () => { const j = jetzt; if (j) { j.gedrueckt = false; void tonLegen(j); kachelnZeigen(); } },
    schwelleNeu: (db) => jetzt?.tor?.schwelle(db),
  }, reiter);
}

// Weitere Personen in den Gruppenanruf oder Raum holen (SQL 086). Gibt es die Funktion noch nicht, fehlt nur der Eintrag
let holenGeht: boolean | null = null;
async function kannHolen(): Promise<boolean> {
  const j = jetzt;
  if (!j?.id || j.ort.direkt || !j.spricht) return false;
  if (holenGeht === null) { const { error } = await db().rpc("anruf_holen", { _anruf: j.id, _user: null }); holenGeht = !(error && fehlt(error)); }
  return holenGeht;
}
async function personenRufen(): Promise<void> {
  const j = jetzt;
  if (!j) return;
  if (offen?.id !== j.ort.chat) messenger().chatOeffnen?.(j.ort.chat);
  const { box } = fenster("Weitere anrufen", "fa-user-plus"), liste = el("div", "an-raumliste");
  box.append(el("p", "gr-hinweis", j.ort.kanal ? `Es klingelt bei der Person. Nimmt sie an, ist sie gleich hier in „${j.ort.titel}“.` : "Es klingelt bei der Person. Nimmt sie an, ist sie gleich dabei."), liste);
  let leute: { user_id: string }[] = [];
  for (let i = 0; i < 20 && !leute.length; i++) { leute = offen?.id === j.ort.chat ? messenger().mitglieder?.() ?? [] : []; if (!leute.length) await new Promise((r) => setTimeout(r, 150)); }
  if (jetzt !== j) return;
  const andere = leute.filter((m) => m.user_id !== ich() && !j.liste.some((p) => p.id === m.user_id));
  if (!andere.length) { liste.append(el("p", "gr-leer", "Alle aus der Gruppe sind schon dabei.")); return; }
  for (const m of andere) {
    const name = String(messenger().name?.(m.user_id) ?? "Fahrer"), z = el("div", "an-raumperson"), b = knopf("Anrufen", "primary", async () => {
      b.disabled = true;
      const ok = jetzt === j && (await holen("anruf_holen", { _anruf: j.id, _user: m.user_id }));
      b.textContent = ok ? "Klingelt …" : "Anrufen";
      window.setTimeout(() => { b.disabled = false; b.textContent = "Anrufen"; }, ok ? 60_000 : 1500);
    });
    b.setAttribute("aria-label", `${name} anrufen`);
    z.append(bild(name, null), el("span", "", name), b);
    liste.append(z);
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Chatkopf, Anruf-Zeilen im Verlauf, Sprachräume
// ---------------------------------------------------------------------------------------------------------------------
function titelVon(c: Chat): string {
  if (istGruppe(c)) return c.title ?? "Gruppe";
  return messenger().name?.(c.user1_id === ich() ? c.user2_id : c.user1_id) ?? "Fahrer";
}
const istNotiz = (c: Chat) => c.title === null && c.user1_id === c.user2_id; // „Notizen an mich“: da ist niemand zum Anrufen
const darfAnrufen = (c: Chat | null): c is Chat => Boolean(bereit && c && !messenger().istForum?.(c.id) && !istNotiz(c) && !(istGruppe(c) && c.is_public));

function kopfZeigen(): void {
  const leiste = document.getElementById("chatActions"), menue = document.getElementById("sidebarMenu");
  if (menue && bereit && !menue.querySelector(".an-einstellen")) {
    const b = el("button", "an-einstellen"), vor = menue.querySelector('[data-action="logout"]');
    b.type = "button";
    b.append(symbol("fa-phone-volume"), " Anrufe: Klingelton und Geräte");
    b.addEventListener("click", () => optionen("klaenge"));
    menue.insertBefore(b, vor);
  }
  if (!leiste) return;
  if (!leiste.querySelector(".an-start")) {
    const neu = (icon: string, titel: string, video: boolean) => {
      const b = el("button", "chat-header-btn btn-blue an-start");
      b.type = "button";
      b.title = titel;
      b.setAttribute("aria-label", titel);
      b.append(symbol(icon));
      b.addEventListener("click", (e) => { e.stopPropagation(); if (offen) void starten({ chat: offen.id, kanal: null, titel: titelVon(offen), direkt: !istGruppe(offen) }, video); });
      return b;
    };
    leiste.prepend(neu("fa-phone", "Anrufen", false), neu("fa-video", "Videoanruf", true));
  }
  leiste.querySelectorAll<HTMLElement>(".an-start").forEach((b) => { b.style.display = darfAnrufen(offen) ? "" : "none"; });
}
document.addEventListener("gsra-chat-offen", (e) => { offen = (e as CustomEvent).detail ?? null; kopfZeigen(); });

/** Zeile im Verlauf: Dauer, verpasst oder „läuft gerade“ */
function karte(bubble: HTMLElement, msg: any): void {
  const a = msg.anruf ?? {}, eigen = msg.sender_id === ich(), box = el("div", "an-karte"), frisch = Date.now() - Date.parse(msg.created_at) < 12 * 3600_000;
  const laeuft = !a.ende && frisch, verpasst = a.ende === "verpasst" || a.ende === "abgelehnt", min = Math.floor((a.dauer ?? 0) / 60);
  box.classList.toggle("verpasst", verpasst && !eigen);
  box.classList.toggle("laeuft", laeuft);
  const text = el("div", "an-karte-text"), was = a.video ? "Videoanruf" : "Sprachanruf";
  const unten = laeuft ? "Läuft gerade" : a.ende === "abgelehnt" ? "Abgelehnt" : a.ende === "verpasst" ? (eigen ? "Keine Antwort" : "Verpasst") : a.ende ? `${min ? `${min} Min.` : `${a.dauer ?? 1} Sek.`}${a.personen > 2 ? ` · ${a.personen} Personen` : ""}` : "Beendet";
  text.append(el("strong", "", was), el("small", "", unten));
  box.append(symbol(a.video ? "fa-video" : verpasst ? "fa-phone-slash" : "fa-phone"), text);
  const c = offen;
  if (darfAnrufen(c) && c.id === msg.chat_id) {
    const b = el("button", "an-karte-knopf", laeuft ? "Beitreten" : istGruppe(c) || eigen ? "Anrufen" : "Zurückrufen");
    b.type = "button";
    b.addEventListener("click", (e) => { e.stopPropagation(); void (laeuft ? beitreten : starten)({ chat: c.id, kanal: null, titel: titelVon(c), direkt: !istGruppe(c) }, a.video === true); });
    box.append(b);
  }
  bubble.append(box);
}

const hatRaeume = () => Boolean(offen && w.gsraKanaele?.raeume?.(offen.id));
async function raeumeLaden(): Promise<void> {
  const c = offen;
  if (!bereit || !c || !hatRaeume() || document.hidden) return;
  const { data, error } = await db().rpc("anruf_raeume", { _chat: c.id });
  if (error) { if (fehlt(error)) bereit = false; return; }
  const neu: Raum[] = Array.isArray(data) ? data : [], alt = JSON.stringify(raeume.get(c.id) ?? []);
  raeume.set(c.id, neu);
  if (JSON.stringify(neu) !== alt) w.gsraKanaele?.zeigen?.();
}
window.setInterval(() => void raeumeLaden(), RAEUME_MS);
document.addEventListener("visibilitychange", () => { if (!document.hidden) void raeumeLaden(); });

const imRaum = (kanal: string): Person[] => (jetzt?.id && jetzt.ort.kanal === kanal ? jetzt.liste : [...raeume.values()].flat().find((r) => r.kanal === kanal)?.liste ?? []);

/** Sprachraum angeklickt: erst zeigen, wer da ist – das Mikrofon geht nie von selbst an */
function raumOeffnen(k: { id: string; name: string; thema: string | null; stufe: number }): void {
  if (!offen) return;
  if (!bereit) { toast("Sprachräume sind gleich verfügbar.", "info"); return; }
  if (jetzt?.ort.kanal === k.id) { groesse("gross"); return; }
  const chat = offen.id, { box, zu } = fenster(k.name, "fa-volume-high"), wer = imRaum(k.id), liste = el("div", "an-raumliste");
  if (k.thema) box.append(el("p", "gr-hinweis", k.thema));
  for (const p of wer) { const z = el("div", "an-raumperson"); z.append(bild(p.name, p.avatar), el("span", "", p.name)); if (!p.ton) z.append(symbol("fa-microphone-slash")); liste.append(z); }
  if (!wer.length) liste.append(el("p", "gr-leer", "Gerade ist niemand hier. Geh hinein – die anderen sehen, dass du da bist, und kommen dazu."));
  const rein = (hoeren: boolean) => { zu(); void beitreten({ chat, kanal: k.id, titel: k.name, direkt: false }, false, hoeren); };
  const unten = el("div", "gsra-dialog-actions"), testen = el("button", "an-testen", "Mikrofon und Klänge vorher testen");
  testen.type = "button";
  testen.addEventListener("click", () => optionen());
  if (k.stufe >= 2) unten.append(knopf("Nur zuhören", "secondary", () => rein(true)));
  unten.append(knopf(k.stufe >= 2 ? "Mitreden" : "Zuhören", "primary", () => rein(k.stufe < 2)));
  box.append(liste, unten, testen);
}

// ---------------------------------------------------------------------------------------------------------------------
// App: Der Seitentitel trägt den Stand hinüber, die App antwortet mit festen Wörtern
// ---------------------------------------------------------------------------------------------------------------------
let gemeldet = "";
function appMelden(): void {
  if (!inApp()) return;
  const r = [...rufe.values()][0], j = jetzt;
  const stand = r ? { art: "klingelt", name: r.gruppe ?? r.name, von: r.gruppe ? r.name : "", video: r.video, leise: merken().leise === true, erst: !merken().gewusst,
      // Damit die App denselben Klingelton spielt (nur eine bekannte id, nur eine Zahl von 0 bis 1)
      melodie: KLINGELTOENE.find((k) => k.id === merken().melodie)?.id ?? "", laut: typeof merken().klangLaut === "number" ? klangLaut() : null }
    : j ? { art: "laeuft", name: j.ort.titel, seit: j.angenommen ? j.seit : 0, zahl: j.liste.length, stumm: j.stumm, spricht: j.spricht } : { art: "aus" };
  const text = `gsra-anruf:${JSON.stringify(stand)}`;
  if (text === gemeldet) return;
  gemeldet = text;
  document.title = text;
}
function tat(was: string): void {
  if (was === "annehmen" || was === "annehmen-video" || was === "ablehnen") {
    const r = [...rufe.values()][0];
    if (r) { if (was === "ablehnen") ablehnen(r.anruf); else void annehmen(r.anruf, was === "annehmen-video" && r.video); }
  } else if (was === "stumm") void stummSetzen(!(jetzt?.stumm ?? true));
  else if (was === "auflegen") void auflegen();
}

// ---------------------------------------------------------------------------------------------------------------------
// Aus einer Mitteilung auf dem Gerät (SQL 089): /messenger.html?chat=…&anruf=1, bei „Annehmen“ zusätzlich &annehmen=1
// ---------------------------------------------------------------------------------------------------------------------
/** Läuft der Anruf noch, klingelt es hier ganz normal. Angenommen wird nie von selbst: Mikrofon und Ton brauchen einen Fingertipp */
async function ausMitteilung(ziel: string): Promise<void> {
  let u: URL;
  try { u = new URL(ziel, location.href); } catch { return; }
  const chat = nummer(u.searchParams.get("chat")), hervor = u.searchParams.get("annehmen") === "1";
  if (u.origin !== location.origin || !chat || u.searchParams.get("anruf") !== "1") return;
  const bis = async (f: () => boolean, ms: number) => { for (let t = 0; t < ms && !f(); t += 150) await new Promise((r) => setTimeout(r, 150)); return f(); };
  if (!(await bis(() => bereit, 12_000))) return; // nicht angemeldet oder SQL 081 fehlt
  if (jetzt?.ort.chat === chat && !jetzt.ort.kanal) { groesse("gross"); return; }
  if (!hervorheben(chat, hervor)) {
    const { data, error } = await db().rpc("anruf_raeume", { _chat: chat });
    if (error) { toast("Der Anruf lässt sich gerade nicht laden. Bitte versuche es noch einmal.", "error"); return; }
    const a = (Array.isArray(data) ? data as Raum[] : []).find((r) => r.kanal === null), wer = a?.liste[0];
    if (!a || !wer) { toast("Der Anruf ist schon vorbei.", "info"); return; }
    if (a.liste.some((p) => p.id === ich())) { toast("Du bist schon auf einem anderen Gerät in diesem Anruf.", "info"); return; }
    if (!(await bis(() => offen?.id === chat, 4000))) { messenger().chatOeffnen?.(chat); await bis(() => offen?.id === chat, 3000); }
    const gruppe = offen?.id === chat ? istGruppe(offen) : a.liste.length > 1;
    klingeln({ anruf: a.id, chat, video: a.video, von: wer.id, name: wer.name, avatar: wer.avatar, gruppe: gruppe ? (offen?.id === chat && offen.title) || "Gruppe" : null, kanal: null });
    hervorheben(chat, hervor);
  }
}
/** Klingelt es für diesen Chat schon? Dann den Dialog nach vorn holen */
function hervorheben(chat: string, an: boolean): boolean {
  const r = [...rufe.values()].find((x) => x.chat === chat && !x.kanal);
  if (!r) return false;
  if (an) { r.karte.classList.add("hervor"); r.karte.querySelector<HTMLElement>(".an-taste.an")?.focus(); }
  return true;
}
{
  // messenger.js räumt die Adresse beim Öffnen des Chats auf, vielleicht schon vorher: Der Browser weiß noch, womit die Seite kam
  const start = performance.getEntriesByType("navigation")[0]?.name || location.href;
  void ausMitteilung(start);
  const u = new URL(location.href);
  if (u.searchParams.has("anruf") || u.searchParams.has("annehmen")) { u.searchParams.delete("anruf"); u.searchParams.delete("annehmen"); history.replaceState(history.state, "", u); }
  navigator.serviceWorker?.addEventListener("message", (e) => { if (e.data?.gsra === "mitteilung" && typeof e.data.ziel === "string") void ausMitteilung(e.data.ziel); });
}

// Im Browser endet der Anruf mit der Seite: Links öffnen sich daneben, und vor dem Schließen kommt die Rückfrage
document.addEventListener("click", (e) => {
  const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!jetzt || inApp() || !a || a.target === "_blank" || e.defaultPrevented || e.button || a.origin !== location.origin || a.pathname === location.pathname) return;
  e.preventDefault();
  window.open(a.href, "_blank", "noopener");
  toast("In einem neuen Tab geöffnet – dein Anruf läuft hier weiter.", "info");
}, true);
window.addEventListener("beforeunload", (e) => { if (jetzt) e.preventDefault(); });
window.addEventListener("pagehide", () => { if (jetzt?.id) void db().rpc("anruf_verlassen", { _anruf: jetzt.id, _sitzung: jetzt.sitzung }).then(() => {}, () => {}); });
w.gsraHintergrund?.(weghoeren, () => void hoeren());

w.gsraAnruf = {
  beitreten, auflegen, karte, raumOeffnen, imRaum, raeumeLaden, tat, bereit: () => bereit, laeuft: () => (jetzt ? { id: jetzt.id, ...jetzt.ort, liste: jetzt.liste, stumm: jetzt.stumm } : null),
  einstellungen: optionen,
  /** Für Termine (chat-termine.ts): Anruf im offenen Chat, mit demselben Vorraum wie über die Knöpfe oben */
  erlaubt: () => darfAnrufen(offen),
  anrufen: (video: boolean) => { if (darfAnrufen(offen)) void starten({ chat: offen.id, kanal: null, titel: titelVon(offen), direkt: !istGruppe(offen) }, video); else toast("Anrufe sind in diesem Chat nicht möglich.", "info"); },
  _netz: () => jetzt?.netz ?? null, _dort: () => jetzt?.dort ?? null, _guete: gueteMessen, _daten: datenVon, _laufend: () => jetzt,
};
// Anmeldung abwarten; bei einem anderen Konto neu anfangen
const warten = window.setInterval(() => { if (ich()) { void hoeren(); clearInterval(warten); } }, 400);
document.addEventListener("gsra-chat-offen", () => { if (person && personId !== ich()) { void db().removeChannel(person); person = null; void hoeren(); } });
