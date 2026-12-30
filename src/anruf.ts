// Anrufe im Messenger: Einzelanruf, Gruppenanruf, Sprachräume, Kamera und Bildschirm teilen (SQL 081).
//  * Wer mit wem sprechen darf, entscheidet die Datenbank; sie überbringt auch das Klingeln und die Verbindungsdaten.
//  * Ton und Bild laufen direkt zwischen den Geräten (src/anruf-verbindung.ts).
//  * Fehlt SQL 081 noch, erscheint nichts: keine Knöpfe, kein Klingeln.
// In der App bleibt der Messenger beim Fahren geöffnet; die App zeigt den Anruf dann über allen Reitern an.

import { auswahlFeld, db, el, fehlt, fenster, holen, kleinerKnopf, knopf, messenger, schalter, symbol, toast, w } from "./gruppen-fenster";
import { verbindungen, type Guete, type Leitung, type Signal, type Verbindungen } from "./anruf-verbindung";

export interface Person { id: string; name: string; avatar: string | null; sitzung: string; seit: string; ton: boolean; bild: boolean; schirm: boolean; spricht: boolean }
interface Chat { id: string; title: string | null; user1_id: string; user2_id: string; is_public?: boolean }
interface Ort { chat: string; kanal: string | null; titel: string; direkt: boolean }
interface Laufend {
  id: string | null; ort: Ort; sitzung: string; seit: number; angenommen: boolean; spricht: boolean; liste: Person[]; netz: Verbindungen | null;
  strom: Partial<Record<Leitung, MediaStream>>; stumm: boolean; allein: number; stand: number; stufe: string;
  umweg: { mb: number; bild: boolean; gesagt: boolean; bis: number; uhr: number }; // Vermittler: noch nicht gemeldet, Bild erlaubt?, gültig bis
}
interface Ruf { anruf: string; chat: string; video: boolean; von: string; name: string; avatar: string | null; gruppe: string | null; uhr: number; karte: HTMLElement }
export interface Raum { id: string; kanal: string | null; video: boolean; seit: string; liste: Person[] }
interface Merken { mikro?: string; kamera?: string; ausgabe?: string; leise?: boolean; gewusst?: boolean; vermittler?: boolean }

const STUN: RTCConfiguration = { iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }] };
const KLINGELN_MS = 45_000, PULS_MS = 30_000, ALLEIN_MS = 10 * 60_000, RAEUME_MS = 20_000, VIDEO_PERSONEN = 4;
const GUETE: Record<"frei" | "abo", Guete & { kameraHoehe: number; schirmHoehe: number }> = {
  frei: { ton: 40_000, kamera: 600_000, schirm: 1_500_000, bilderKamera: 24, bilderSchirm: 15, kameraHoehe: 360, schirmHoehe: 720, umweg: { kamera: 300_000, schirm: 800_000 } },
  abo: { ton: 64_000, kamera: 1_800_000, schirm: 4_000_000, bilderKamera: 30, bilderSchirm: 30, kameraHoehe: 720, schirmHoehe: 1080, umweg: { kamera: 900_000, schirm: 2_500_000 } },
};
const MELDEN_AB_MB = 5, ERNEUERN_VOR_MS = 30 * 60_000, ERNEUERN_NOCHMAL_MS = 5 * 60_000;

let bereit = false, person: any = null, personId = "", offen: Chat | null = null, jetzt: Laufend | null = null, beginnt = false;
const rufe = new Map<string, Ruf>(), frueh: any[] = [], raeume = new Map<string, Raum[]>(), laut = new Map<string, number>();
const inApp = () => Array.isArray(w.gsraAppKann) && w.gsraAppKann.includes("anruf");
const ich = (): string => w.gsraMessengerUserId?.() ?? "";
const istGruppe = (c: Chat) => c.title !== null && c.user1_id === c.user2_id;

const merken = (): Merken => { try { return JSON.parse(localStorage.getItem("gsra_anruf") || "{}") ?? {}; } catch { return {}; } };
const merke = (neu: Merken) => { try { localStorage.setItem("gsra_anruf", JSON.stringify({ ...merken(), ...neu })); } catch { /* Speicher gesperrt */ } };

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
      if (!war) { kopfZeigen(); void raeumeLaden(); document.dispatchEvent(new CustomEvent("gsra-anruf-bereit")); }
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
  else if (p.art === "ende") { abbauen(); toast(p.ende === "abgelehnt" ? "Der Anruf wurde abgelehnt." : p.ende === "verpasst" ? "Niemand ist rangegangen." : "Anruf beendet.", "info"); }
  else if (p.art === "entfernt") { abbauen(); toast("Du wurdest aus dem Anruf entfernt.", "info"); }
  else if (p.art === "abgeloest" && p.sitzung !== j.sitzung) { abbauen(); toast("Du sprichst jetzt auf einem anderen Gerät weiter.", "info"); }
}

// ---------------------------------------------------------------------------------------------------------------------
// Klingeln
// ---------------------------------------------------------------------------------------------------------------------
let tonwerk: AudioContext | null = null, klingelUhr = 0, titelUhr = 0, titelVorher = "";
/** Kurze Töne aus dem Baukasten des Browsers – keine Datei, nichts zu laden */
function toene(folge: [hertz: number, start: number, dauer: number][], staerke = 0.12): void {
  try {
    tonwerk ??= new AudioContext();
    if (tonwerk.state === "suspended") void tonwerk.resume();
    for (const [hertz, start, dauer] of folge) {
      const o = tonwerk.createOscillator(), g = tonwerk.createGain(), t = tonwerk.currentTime + start;
      o.frequency.value = hertz;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(staerke, t + 0.02);
      g.gain.setTargetAtTime(0, t + dauer * 0.6, dauer * 0.18);
      o.connect(g).connect(tonwerk.destination);
      o.start(t);
      o.stop(t + dauer + 0.2);
    }
  } catch { /* ohne Ton geht es auch */ }
}
const klingelton = () => { if (!merken().leise) toene([[659, 0, 0.22], [784, 0.2, 0.22], [988, 0.4, 0.4], [659, 0.95, 0.22], [784, 1.15, 0.22], [988, 1.35, 0.4]]); };

function klingeln(p: any): void {
  if (rufe.has(p.anruf) || jetzt?.id === p.anruf || p.von === ich()) return;
  const r: Ruf = { anruf: p.anruf, chat: String(p.chat), video: p.video === true, von: String(p.von), name: String(p.name ?? "Fahrer").slice(0, 60), avatar: typeof p.avatar === "string" ? p.avatar : null,
    gruppe: p.gruppe ? String(p.gruppe).slice(0, 80) : null, uhr: window.setTimeout(() => rufWeg(p.anruf), KLINGELN_MS + 5000), karte: el("div", "an-ruf") };
  const text = el("div", "an-ruf-text"), was = r.video ? "Videoanruf" : "Sprachanruf";
  text.append(el("strong", "", r.gruppe ?? r.name), el("small", "", r.gruppe ? `${r.name} startet einen ${was}` : was));
  const knoepfe = el("div", "an-ruf-knoepfe");
  const taste = (klasse: string, icon: string, titel: string, tun: () => void) => {
    const b = el("button", `an-taste ${klasse}`);
    b.type = "button";
    b.append(symbol(icon), el("span", "", titel));
    b.addEventListener("click", tun);
    knoepfe.append(b);
  };
  taste("weg", "fa-phone-slash", "Ablehnen", () => ablehnen(r.anruf));
  if (r.video) taste("ohne", "fa-microphone", "Nur Ton", () => void annehmen(r.anruf, false));
  taste("an", r.video ? "fa-video" : "fa-phone", "Annehmen", () => void annehmen(r.anruf, r.video));
  r.karte.setAttribute("role", "alertdialog");
  r.karte.setAttribute("aria-label", `${was} von ${r.name}`);
  r.karte.append(bild(r.name, r.avatar, r.gruppe ? "fa-users" : ""), text, knoepfe);
  let box = document.getElementById("anrufRufe");
  if (!box) { box = el("div"); box.id = "anrufRufe"; document.body.append(box); }
  box.append(r.karte);
  rufe.set(r.anruf, r);
  if (!klingelUhr && !jetzt && !inApp()) { klingelton(); klingelUhr = window.setInterval(klingelton, 3200); }
  if (!inApp() && !titelUhr) {
    titelVorher = document.title;
    titelUhr = window.setInterval(() => { document.title = document.title === titelVorher ? `📞 ${r.name} ruft an` : titelVorher; }, 1000);
  }
  appMelden();
}
function rufWeg(id: string): void {
  const r = rufe.get(id);
  if (!r) return;
  clearTimeout(r.uhr);
  r.karte.remove();
  rufe.delete(id);
  if (!rufe.size) {
    clearInterval(klingelUhr);
    clearInterval(titelUhr);
    if (titelUhr) document.title = titelVorher;
    klingelUhr = titelUhr = 0;
  }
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
  await beitreten({ chat: r.chat, kanal: null, titel: r.gruppe ?? r.name, direkt: !r.gruppe }, video);
}

// ---------------------------------------------------------------------------------------------------------------------
// Mikrofon, Kamera, Bildschirm
// ---------------------------------------------------------------------------------------------------------------------
const gueteJetzt = () => GUETE[jetzt && jetzt.stufe !== "paddock" ? "abo" : "frei"];
const nichtErlaubt = (e: any) => e?.name === "NotAllowedError" || e?.name === "SecurityError";

async function mikrofonHolen(): Promise<MediaStream | null> {
  const wahl = merken().mikro, ton: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: { ...ton, ...(wahl ? { deviceId: { ideal: wahl } } : {}) } });
  } catch (e) {
    toast(nichtErlaubt(e) ? "Das Mikrofon ist gesperrt. Erlaube es im Browser – bis dahin hörst du nur zu." : "Kein Mikrofon gefunden. Du hörst die anderen, aber sie hören dich nicht.", "error");
    return null;
  }
}
function stromWeg(j: Laufend, l: Leitung): void {
  j.strom[l]?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
  delete j.strom[l];
}

async function stummSetzen(an: boolean): Promise<void> {
  const j = jetzt;
  if (!j?.spricht) return;
  if (!an && !j.strom.ton) {
    const s = await mikrofonHolen();
    if (jetzt !== j) { s?.getTracks().forEach((t) => t.stop()); return; }
    if (!s) return;
    j.strom.ton = s;
    await j.netz?.spur("ton", s.getAudioTracks()[0]);
    lautstaerkeMessen();
  }
  j.stumm = an;
  j.strom.ton?.getAudioTracks().forEach((t) => { t.enabled = !an; });
  toene([[an ? 392 : 587, 0, 0.12]], 0.05);
  zustandMelden();
}

async function kameraSetzen(an: boolean): Promise<void> {
  const j = jetzt;
  if (!j) return;
  if (!an) { stromWeg(j, "kamera"); await j.netz?.spur("kamera", null); zustandMelden(); return; }
  if (!j.spricht) { toast("Du hörst hier nur zu.", "info"); return; }
  if (j.liste.length > VIDEO_PERSONEN) { toast(`Kamera und Bildschirm gehen mit bis zu ${VIDEO_PERSONEN} Personen.`, "info"); return; }
  const g = gueteJetzt(), wahl = merken().kamera;
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { height: { ideal: g.kameraHoehe }, width: { ideal: Math.round((g.kameraHoehe * 16) / 9) }, frameRate: { max: g.bilderKamera }, ...(wahl ? { deviceId: { ideal: wahl } } : {}) } });
    if (jetzt !== j) { s.getTracks().forEach((t) => t.stop()); return; }
    stromWeg(j, "kamera");
    j.strom.kamera = s;
    const t = s.getVideoTracks()[0];
    t.onended = () => void kameraSetzen(false);
    await j.netz?.spur("kamera", t);
    zustandMelden();
  } catch (e) {
    toast(nichtErlaubt(e) ? "Die Kamera ist gesperrt. Erlaube sie im Browser und versuche es noch einmal." : "Keine Kamera gefunden – oder ein anderes Programm benutzt sie gerade.", "error");
  }
}

const kannTeilen = () => typeof navigator.mediaDevices?.getDisplayMedia === "function";
async function schirmSetzen(an: boolean): Promise<void> {
  const j = jetzt;
  if (!j) return;
  if (!an) { stromWeg(j, "schirm"); await j.netz?.spur("schirm", null); zustandMelden(); return; }
  if (!j.spricht) { toast("Du hörst hier nur zu.", "info"); return; }
  if (j.liste.length > VIDEO_PERSONEN) { toast(`Kamera und Bildschirm gehen mit bis zu ${VIDEO_PERSONEN} Personen.`, "info"); return; }
  const g = gueteJetzt();
  try {
    const s = await navigator.mediaDevices.getDisplayMedia({ video: { height: { max: g.schirmHoehe }, frameRate: { max: g.bilderSchirm } }, audio: false });
    if (jetzt !== j) { s.getTracks().forEach((t) => t.stop()); return; }
    stromWeg(j, "schirm");
    j.strom.schirm = s;
    const t = s.getVideoTracks()[0];
    t.contentHint = g.bilderSchirm >= 30 ? "motion" : "detail";
    t.onended = () => void schirmSetzen(false); // „Freigabe beenden“ des Browsers
    await j.netz?.spur("schirm", t);
    zustandMelden();
  } catch (e) {
    if (!nichtErlaubt(e)) toast("Der Bildschirm lässt sich gerade nicht teilen.", "error"); // Abbrechen in der Auswahl ist kein Fehler
  }
}

// Eigener Pegel für den Ring um das eigene Bild
let messer: { knoten: AnalyserNode; daten: Uint8Array<ArrayBuffer>; quelle: MediaStreamAudioSourceNode } | null = null;
function lautstaerkeMessen(): void {
  messer?.quelle.disconnect();
  messer = null;
  const s = jetzt?.strom.ton;
  if (!s) return;
  try {
    tonwerk ??= new AudioContext();
    const quelle = tonwerk.createMediaStreamSource(s), knoten = tonwerk.createAnalyser();
    knoten.fftSize = 512;
    quelle.connect(knoten);
    messer = { knoten, quelle, daten: new Uint8Array(knoten.fftSize) };
  } catch { /* ohne Anzeige */ }
}
function eigenerPegel(): number {
  if (!messer || !jetzt || jetzt.stumm) return 0;
  messer.knoten.getByteTimeDomainData(messer.daten);
  let spitze = 0;
  for (const x of messer.daten) spitze = Math.max(spitze, Math.abs(x - 128));
  return spitze / 128;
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

async function beitreten(ort: Ort, video = false, nurHoeren = false): Promise<void> {
  if (beginnt) return;
  if (jetzt && jetzt.ort.chat === ort.chat && jetzt.ort.kanal === ort.kanal) { groesse("gross"); return; }
  if (!navigator.mediaDevices || typeof RTCPeerConnection !== "function") { toast("Dieser Browser kann keine Anrufe.", "error"); return; }
  beginnt = true;
  try {
    if (!(await hinweisZeigen())) return;
    if (jetzt) await auflegen();
    const j: Laufend = { id: null, ort, sitzung: crypto.randomUUID(), seit: Date.now(), angenommen: false, spricht: true, liste: [], netz: null, strom: {}, stumm: nurHoeren, allein: Date.now(), stand: 0, stufe: "paddock", umweg: { mb: 0, bild: true, gesagt: false, bis: 0, uhr: 0 } };
    jetzt = j;
    frueh.length = 0;
    fensterZeigen(video ? "gross" : "klein");
    await hoeren();
    const mikro = nurHoeren ? null : await mikrofonHolen();
    if (jetzt !== j) { mikro?.getTracks().forEach((t) => t.stop()); return; }
    if (mikro) j.strom.ton = mikro; else j.stumm = true;
    const antwort = await holen<any>("anruf_beitreten", { _chat: ort.chat, _channel: ort.kanal, _video: video, _sitzung: j.sitzung }, "Anrufe sind gleich verfügbar (Datenbank wird aktualisiert).");
    const a = antwort?.data;
    if (jetzt !== j) { if (a) void db().rpc("anruf_verlassen", { _anruf: a.id, _sitzung: j.sitzung }).then(() => {}, () => {}); return; }
    if (!a) { abbauen(); return; }
    j.spricht = a.spricht === true;
    j.stufe = String(a.stufe ?? "paddock");
    j.angenommen = a.neu !== true;
    j.seit = Date.parse(a.seit) || Date.now();
    if (!j.spricht) { stromWeg(j, "ton"); j.stumm = true; }
    let eis: RTCConfiguration;
    try { eis = await wege(j, a.relay === true, a.verbergen === true); } catch { j.id = a.id; await auflegen(); toast("Anrufe in öffentlichen Gruppen sind gerade nicht möglich. In privaten Gruppen und mit Freunden kannst du weiter telefonieren.", "error"); return; }
    if (jetzt !== j) return;
    j.netz = verbindungen({ ich: ich(), eis, senden: async (an, daten) => { const { error } = await db().rpc("anruf_signal", { _anruf: a.id, _an: an.id, _sitzung: j.sitzung, _daten: daten }); if (error) throw new Error(error.message); },
      aufStrom: stromAngekommen, aufLage: () => { kachelnZeigen(); umwegSagen(); } });
    j.netz.gueteSetzen(gueteJetzt());
    j.netz.umwegBild(j.umweg.bild);
    if (j.strom.ton) { await j.netz.spur("ton", j.strom.ton.getAudioTracks()[0]); lautstaerkeMessen(); }
    j.id = a.id;
    listeSetzen(a.liste);
    for (const p of frueh.splice(0)) await post(p);
    if (jetzt !== j) return;
    pulsUhr = window.setInterval(() => void puls(), PULS_MS);
    pegelUhr = window.setInterval(pegelZeigen, 180);
    if (j.stumm) zustandMelden();
    if (a.neu && !ort.kanal && ort.direkt) warteUhr = window.setTimeout(() => { if (jetzt === j && !j.angenommen) { void auflegen(); toast("Niemand ist rangegangen.", "info"); } }, KLINGELN_MS);
    if (a.neu && !ort.kanal) freizeichen();
    if (video && j.spricht) await kameraSetzen(true);
    void raeumeLaden();
  } finally { beginnt = false; }
}

let pulsUhr = 0, pegelUhr = 0, warteUhr = 0, freiUhr = 0, meldeUhr = 0;
/** „Es klingelt“ für den, der anruft – bis jemand rangeht */
function freizeichen(): void {
  const ton = () => { if (jetzt && !jetzt.angenommen) toene([[425, 0, 0.9]], 0.04); else clearInterval(freiUhr); };
  clearInterval(freiUhr);
  ton();
  freiUhr = window.setInterval(ton, 4000);
}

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
  if (!warLeer && neue.length) toene([[523, 0, 0.12], [698, 0.1, 0.16]], 0.06);
  else if (!warLeer && weg) toene([[698, 0, 0.12], [523, 0.1, 0.16]], 0.05);
  if (j.liste.length > 1) {
    if (!j.angenommen) { j.angenommen = true; j.seit = Date.now(); }
    clearTimeout(warteUhr);
  }
  j.netz?.abgleichen(j.liste);
  for (const id of toene_.keys()) if (!j.liste.some((p) => p.id === id)) stromAufraeumen(id);
  kachelnZeigen();
  if (j.ort.kanal) w.gsraKanaele?.zeigen?.(); // Personenzahl am Sprachraum
  appMelden();
}

async function auflegen(): Promise<void> {
  const j = jetzt;
  if (!j) return;
  abbauen();
  if (j.id) { void umwegMelden(j, true).catch(() => {}); try { await db().rpc("anruf_verlassen", { _anruf: j.id, _sitzung: j.sitzung }); } catch { /* das Lebenszeichen fehlt dann, der Anruf endet von selbst */ } }
  void raeumeLaden();
}
/** Alles Eigene beenden, ohne der Datenbank Bescheid zu geben */
function abbauen(): void {
  const j = jetzt;
  if (!j) return;
  jetzt = null;
  for (const u of [pulsUhr, pegelUhr, freiUhr]) clearInterval(u);
  clearTimeout(warteUhr);
  clearTimeout(meldeUhr);
  clearTimeout(j.umweg.uhr);
  j.netz?.ende();
  (["ton", "kamera", "schirm"] as Leitung[]).forEach((l) => stromWeg(j, l));
  messer?.quelle.disconnect();
  messer = null;
  for (const id of [...toene_.keys()]) stromAufraeumen(id);
  bilder.clear();
  kacheln.clear();
  document.getElementById("anrufFenster")?.remove();
  if (j.id) toene([[494, 0, 0.14], [370, 0.12, 0.22]], 0.05);
  if (j.ort.kanal) w.gsraKanaele?.zeigen?.();
  appMelden();
  if (document.hidden && w.gsraPausiert?.()) weghoeren();
}

// ---------------------------------------------------------------------------------------------------------------------
// Ton und Bild der anderen
// ---------------------------------------------------------------------------------------------------------------------
const toene_ = new Map<string, HTMLAudioElement>(), bilder = new Map<string, MediaStream>();
function stromAngekommen(id: string, l: Leitung, strom: MediaStream): void {
  if (l !== "ton") { bilder.set(`${id}/${l}`, strom); kachelnZeigen(); return; }
  let a = toene_.get(id);
  if (!a) { a = el("audio"); a.autoplay = true; toene_.set(id, a); document.body.append(a); }
  a.srcObject = strom;
  lautStellen(id);
  ausgabeSetzen(a);
  void a.play().catch(() => { tonFehlt = true; kachelnZeigen(); });
}
let tonFehlt = false;
function lautStellen(id: string): void {
  const a = toene_.get(id), p = jetzt?.liste.find((x) => x.id === id);
  if (!a) return;
  a.volume = laut.get(id) ?? 1;
  a.muted = Boolean(p && !p.spricht); // wer nur zuhören darf, ist auch dann nicht zu hören, wenn sein Gerät etwas sendet
}
function ausgabeSetzen(a: HTMLAudioElement): void {
  const wahl = merken().ausgabe;
  if (typeof (a as any).setSinkId === "function") void (a as any).setSinkId(wahl ?? "").catch(() => {});
}
function stromAufraeumen(id: string): void {
  const a = toene_.get(id);
  if (a) { a.srcObject = null; a.remove(); toene_.delete(id); }
  for (const k of [...bilder.keys()]) if (k.startsWith(`${id}/`)) bilder.delete(k);
}

// ---------------------------------------------------------------------------------------------------------------------
// Anruf-Fenster
// ---------------------------------------------------------------------------------------------------------------------
interface Kachel { el: HTMLElement; video: HTMLVideoElement; gesicht: HTMLElement; name: HTMLElement; zeichen: HTMLElement; lage: HTMLElement; mehr: HTMLButtonElement }
const kacheln = new Map<string, Kachel>();
let gross: string | null = null; // diese Kachel ist hervorgehoben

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

function groesse(neu?: "klein" | "gross"): void {
  const f = document.getElementById("anrufFenster");
  if (!f) return;
  f.dataset.groesse = neu ?? (f.dataset.groesse === "gross" ? "klein" : "gross");
  const b = f.querySelector<HTMLButtonElement>(".an-kopf .an-gross"), g = f.dataset.groesse === "gross";
  if (b) { b.title = g ? "Verkleinern – der Chat bleibt benutzbar" : "Vergrößern"; b.setAttribute("aria-label", b.title); b.replaceChildren(symbol(g ? "fa-compress" : "fa-expand")); }
}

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

function fensterZeigen(start: "klein" | "gross"): void {
  document.getElementById("anrufFenster")?.remove();
  kacheln.clear();
  gross = null;
  tonFehlt = false;
  const f = el("section", "an-fenster"), kopf = el("div", "an-kopf"), text = el("div", "an-titel"), j = jetzt!;
  f.id = "anrufFenster";
  f.setAttribute("aria-label", `Anruf: ${j.ort.titel}`);
  text.append(el("strong", "", j.ort.titel), el("small", "an-lage", "Verbinde …"));
  const g = kleinerKnopf("fa-expand", "Vergrößern", "", true, () => groesse());
  g.classList.add("an-gross");
  kopf.append(symbol(j.ort.kanal ? "fa-volume-high" : "fa-phone"), text, g);
  const reihe = el("div", "an-knoepfe");
  const taste = (name: string, titel: string, tun: () => void) => {
    const b = el("button", `an-knopf an-${name}`);
    b.type = "button";
    b.dataset.titel = titel;
    b.addEventListener("click", tun);
    reihe.append(b);
  };
  taste("mikro", "Mikrofon", () => void stummSetzen(!(jetzt?.stumm ?? true)));
  taste("kamera", "Kamera", () => void kameraSetzen(!jetzt?.strom.kamera));
  if (kannTeilen()) taste("schirm", "Bildschirm teilen", () => void schirmSetzen(!jetzt?.strom.schirm));
  taste("optionen", "Mikrofon, Kamera und Lautsprecher wählen", () => void optionen());
  taste("weg", "Auflegen", () => void auflegen());
  const ton = knopf("Ton einschalten", "primary", () => { tonFehlt = false; toene_.forEach((a) => void a.play().catch(() => {})); kachelnZeigen(); });
  ton.classList.add("an-ton");
  f.append(kopf, el("div", "an-kacheln"), ton, reihe);
  document.body.append(f);
  platz(f, kopf);
  groesse(start);
  kachelnZeigen();
}

function kachelFuer(schluessel: string, p: Person, schirm: boolean): Kachel {
  const da = kacheln.get(schluessel);
  if (da) return da;
  const k: Kachel = { el: el("div", `an-kachel${schirm ? " schirm" : ""}`), video: el("video"), gesicht: bild(p.name, p.avatar), name: el("span", "an-name"), zeichen: el("span", "an-zeichen"), lage: el("div", "an-stoerung"), mehr: el("button", "an-mehr") };
  k.video.muted = true;
  k.video.autoplay = true;
  k.video.playsInline = true;
  k.mehr.type = "button";
  k.mehr.append(symbol(schirm ? "fa-up-right-and-down-left-from-center" : "fa-sliders"));
  k.mehr.title = schirm ? "Vollbild" : `Lautstärke von ${p.name}`;
  k.mehr.setAttribute("aria-label", k.mehr.title);
  k.mehr.addEventListener("click", (e) => { e.stopPropagation(); if (schirm) void k.video.requestFullscreen?.().catch(() => {}); else personFenster(p.id); });
  const fuss = el("div", "an-fuss");
  fuss.append(k.zeichen, k.name);
  k.el.append(k.gesicht, k.video, k.lage, fuss, k.mehr);
  k.el.addEventListener("click", () => { gross = gross === schluessel ? null : schluessel; if (document.getElementById("anrufFenster")?.dataset.groesse === "klein") groesse("gross"); kachelnZeigen(); });
  kacheln.set(schluessel, k);
  return k;
}
function videoSetzen(v: HTMLVideoElement, s: MediaStream | null): void {
  if (v.srcObject !== s) { v.srcObject = s; if (s) void v.play().catch(() => {}); }
  v.hidden = !s;
}

function kachelnZeigen(): void {
  const f = document.getElementById("anrufFenster"), j = jetzt;
  if (!f || !j) return;
  const box = f.querySelector<HTMLElement>(".an-kacheln")!, soll: HTMLElement[] = [], gebraucht = new Set<string>();
  const liste: Person[] = j.liste.length ? j.liste : [{ id: ich(), name: messenger().name?.(ich()) ?? "Du", avatar: null, sitzung: j.sitzung, seit: "", ton: !j.stumm, bild: false, schirm: false, spricht: true }];
  for (const p of liste) {
    const eigen = p.id === ich(), da = !eigen && !j.netz?.ohneBild(p.id).her; // über den Vermittler kommt manchmal nur Ton
    const kamera = eigen ? j.strom.kamera ?? null : p.bild && da ? bilder.get(`${p.id}/kamera`) ?? null : null, schirm = eigen ? j.strom.schirm ?? null : p.schirm && da ? bilder.get(`${p.id}/schirm`) ?? null : null;
    const k = kachelFuer(p.id, p, false), lage = eigen ? "verbunden" : j.netz?.lage(p.id) ?? "verbindet", stumm = eigen ? j.stumm : !p.ton;
    gebraucht.add(p.id);
    lautStellen(p.id);
    k.el.classList.toggle("eigen", eigen);
    videoSetzen(k.video, kamera);
    k.name.textContent = eigen ? "Du" : p.name;
    k.zeichen.replaceChildren(...(!p.spricht ? [symbol("fa-headphones")] : stumm ? [symbol("fa-microphone-slash")] : []));
    k.zeichen.title = !p.spricht ? "Hört nur zu" : stumm ? "Stumm" : "";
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
  const vorn = gross ?? [...gebraucht].find((s) => s.endsWith("/schirm")) ?? null;
  kacheln.forEach((k, s) => k.el.classList.toggle("vorn", s === vorn));
  box.dataset.zahl = String(soll.length);
  box.classList.toggle("mit-vorn", Boolean(vorn));
  soll.forEach((e, i) => { if (box.children[i] !== e) box.insertBefore(e, box.children[i] ?? null); });

  const taste = (name: string, icon: string, an: boolean, titel: string, gesperrt = false) => {
    const b = f.querySelector<HTMLButtonElement>(`.an-${name}`);
    if (!b) return;
    if (b.dataset.icon !== icon) { b.dataset.icon = icon; b.replaceChildren(symbol(icon)); }
    b.classList.toggle("an", an);
    b.disabled = gesperrt;
    b.title = titel;
    b.setAttribute("aria-label", titel);
  };
  taste("mikro", j.stumm ? "fa-microphone-slash" : "fa-microphone", !j.stumm, !j.spricht ? "Du hörst hier nur zu" : j.stumm ? "Mikrofon einschalten" : "Stumm schalten", !j.spricht);
  taste("kamera", j.strom.kamera ? "fa-video" : "fa-video-slash", Boolean(j.strom.kamera), j.strom.kamera ? "Kamera ausschalten" : "Kamera einschalten", !j.spricht);
  taste("schirm", "fa-display", Boolean(j.strom.schirm), j.strom.schirm ? "Bildschirm nicht mehr teilen" : "Bildschirm teilen", !j.spricht);
  taste("optionen", "fa-gear", false, "Mikrofon, Kamera und Lautsprecher wählen");
  taste("weg", "fa-phone-slash", false, j.ort.kanal ? "Raum verlassen" : "Auflegen");
  f.querySelector<HTMLElement>(".an-ton")!.hidden = !tonFehlt;
  f.classList.toggle("mit-bild", liste.some((p) => p.bild || p.schirm) || Boolean(j.strom.kamera || j.strom.schirm));
  lageZeigen();
}
function lageZeigen(): void {
  const t = document.querySelector("#anrufFenster .an-lage"), j = jetzt;
  if (!t || !j) return;
  const n = j.liste.length;
  const text = !j.id ? "Verbinde …" : n > 1 ? `${j.ort.direkt ? "" : `${n} dabei · `}${dauer(Date.now() - j.seit)}` : j.ort.kanal ? "Du bist allein im Raum" : j.angenommen ? "Du bist gerade allein" : j.ort.direkt ? "Es klingelt …" : "Warte auf andere …";
  if (t.textContent !== text) t.textContent = text;
}
function pegelZeigen(): void {
  const j = jetzt;
  if (!j || document.hidden) return;
  for (const p of j.liste) {
    const eigen = p.id === ich(), k = kacheln.get(p.id);
    k?.el.classList.toggle("spricht", p.spricht && (eigen ? eigenerPegel() > 0.06 : p.ton && (j.netz?.pegel(p.id) ?? 0) > 0.02));
  }
  lageZeigen();
}

function personFenster(id: string): void {
  const p = jetzt?.liste.find((x) => x.id === id), j = jetzt;
  if (!p || !j) return;
  const { box, zu } = fenster(p.name, "fa-sliders"), feld = el("label", "an-regler"), regler = el("input"), wert = el("output");
  regler.type = "range";
  regler.min = "0";
  regler.max = "100";
  regler.value = String(Math.round((laut.get(id) ?? 1) * 100));
  const zeigen = () => { wert.textContent = `${regler.value} %`; };
  regler.addEventListener("input", () => { laut.set(id, Number(regler.value) / 100); lautStellen(id); zeigen(); });
  zeigen();
  feld.append(el("strong", "", "Lautstärke – nur für dich"), regler, wert);
  box.append(feld);
  if (!j.ort.direkt && w.gsraGruppen?.gueltig(j.ort.chat) && w.gsraGruppen.darf("stumm", false)) {
    const unten = el("div", "gsra-dialog-actions");
    unten.append(knopf("Aus dem Anruf entfernen", "secondary", async () => {
      if (await holen("anruf_entfernen", { _anruf: j.id, _user: id })) { zu(); toast(`${p.name} ist nicht mehr im Anruf und kann frühestens in 10 Minuten zurückkommen.`, "success"); }
    }));
    box.append(unten);
  }
}

async function optionen(): Promise<void> {
  const { box } = fenster("Ton und Bild", "fa-gear");
  const geraete = await navigator.mediaDevices.enumerateDevices().catch(() => [] as MediaDeviceInfo[]), m = merken();
  const wahl = (titel: string, art: MediaDeviceKind, jetztGewaehlt: string | undefined, dann: (id: string) => void) => {
    const liste = geraete.filter((g) => g.kind === art && g.deviceId && g.deviceId !== "default");
    if (!liste.length) return;
    const f = auswahlFeld(titel, "", [["", "Standard des Geräts"], ...liste.map((g, i): [string, string] => [g.deviceId, g.label || `${titel} ${i + 1}`])], jetztGewaehlt ?? "");
    f.wahl.addEventListener("change", () => dann(f.wahl.value));
    box.append(f.feld);
  };
  wahl("Mikrofon", "audioinput", m.mikro, (id) => {
    merke({ mikro: id });
    const j = jetzt;
    if (!j?.strom.ton) return;
    void mikrofonHolen().then(async (s) => {
      if (!s || jetzt !== j) { s?.getTracks().forEach((t) => t.stop()); return; }
      stromWeg(j, "ton");
      j.strom.ton = s;
      s.getAudioTracks()[0].enabled = !j.stumm;
      await j.netz?.spur("ton", s.getAudioTracks()[0]);
      lautstaerkeMessen();
    });
  });
  wahl("Kamera", "videoinput", m.kamera, (id) => { merke({ kamera: id }); if (jetzt?.strom.kamera) void kameraSetzen(true); });
  if ("setSinkId" in HTMLMediaElement.prototype) wahl("Lautsprecher", "audiooutput", m.ausgabe, (id) => { merke({ ausgabe: id }); toene_.forEach(ausgabeSetzen); });
  const klingel = schalter("Klingelton", "Bei eingehenden Anrufen klingelt es", !m.leise, true, "klingelton");
  klingel.feld.addEventListener("change", () => { merke({ leise: !klingel.feld.checked }); if (klingel.feld.checked) klingelton(); });
  box.append(klingel.zeile);
  const g = gueteJetzt();
  box.append(el("p", "gr-hinweis", `Dein Bild: Kamera bis ${g.kameraHoehe}p, Bildschirm bis ${g.schirmHoehe}p mit ${g.bilderSchirm} Bildern je Sekunde.${g === GUETE.frei ? " Mit Pole: 720p und 1080p mit 30 Bildern." : ""}`),
    el("p", "gr-hinweis", merken().vermittler ? "Dieser Anruf läuft verschlüsselt über einen Vermittler. Deine IP-Adresse bleibt verborgen." : "Der Anruf läuft verschlüsselt direkt zwischen euren Geräten. Die anderen im Anruf können deine IP-Adresse sehen."));
}

// ---------------------------------------------------------------------------------------------------------------------
// Chatkopf, Anruf-Zeilen im Verlauf, Sprachräume
// ---------------------------------------------------------------------------------------------------------------------
function titelVon(c: Chat): string {
  if (istGruppe(c)) return c.title ?? "Gruppe";
  return messenger().name?.(c.user1_id === ich() ? c.user2_id : c.user1_id) ?? "Fahrer";
}
const darfAnrufen = (c: Chat | null): c is Chat => Boolean(bereit && c && !messenger().istForum?.(c.id) && !(istGruppe(c) && c.is_public));

function kopfZeigen(): void {
  const leiste = document.getElementById("chatActions");
  if (!leiste) return;
  if (!leiste.querySelector(".an-start")) {
    const neu = (icon: string, titel: string, video: boolean) => {
      const b = el("button", "chat-header-btn btn-blue an-start");
      b.type = "button";
      b.title = titel;
      b.setAttribute("aria-label", titel);
      b.append(symbol(icon));
      b.addEventListener("click", (e) => { e.stopPropagation(); if (offen) void beitreten({ chat: offen.id, kanal: null, titel: titelVon(offen), direkt: !istGruppe(offen) }, video); });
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
    b.addEventListener("click", (e) => { e.stopPropagation(); void beitreten({ chat: c.id, kanal: null, titel: titelVon(c), direkt: !istGruppe(c) }, a.video === true && laeuft); });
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
  const unten = el("div", "gsra-dialog-actions");
  if (k.stufe >= 2) unten.append(knopf("Nur zuhören", "secondary", () => rein(true)));
  unten.append(knopf(k.stufe >= 2 ? "Mitreden" : "Zuhören", "primary", () => rein(k.stufe < 2)));
  box.append(liste, unten);
}

// ---------------------------------------------------------------------------------------------------------------------
// App: Der Seitentitel trägt den Stand hinüber, die App antwortet mit festen Wörtern
// ---------------------------------------------------------------------------------------------------------------------
let gemeldet = "";
function appMelden(): void {
  if (!inApp()) return;
  const r = [...rufe.values()][0], j = jetzt;
  const stand = r ? { art: "klingelt", name: r.gruppe ?? r.name, von: r.gruppe ? r.name : "", video: r.video, leise: merken().leise === true, erst: !merken().gewusst }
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
  _netz: () => jetzt?.netz ?? null,
};
// Anmeldung abwarten; bei einem anderen Konto neu anfangen
const warten = window.setInterval(() => { if (ich()) { void hoeren(); clearInterval(warten); } }, 400);
document.addEventListener("gsra-chat-offen", () => { if (person && personId !== ich()) { void db().removeChannel(person); person = null; void hoeren(); } });
