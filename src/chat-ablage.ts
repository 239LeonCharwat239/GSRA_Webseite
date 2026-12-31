// Messenger: Entwürfe und Ordnung (SQL 085). Alles liegt auf dem Gerät und verschwindet beim Abmelden (gsraMerker).
// Für die anderen eigenen Geräte geht eine Kopie an die Datenbank – höchstens ein Schreibvorgang beim Verlassen eines Chats
// oder der Seite und nur, wenn sich etwas geändert hat. Beim Öffnen kommt alles in einer einzigen Antwort (messenger_start).
// Ohne SQL 085 bleibt es beim Gerät, alles andere läuft gleich.

import { db, messenger, w } from "./gruppen-fenster";

/** Was gerade angefangen ist. „bearbeitet“: Nummer der eigenen Nachricht, die geändert wird, „vorher“: Text davor */
export interface Entwurf { text: string; antwort: string | null; autor: string; zitat: string; bearbeitet?: string | null; vorher?: string; dateien?: File[] }
/** Kurzform für Gerät und Datenbank; z = zuletzt geändert (Uhr des Geräts), s = Stand, den die Datenbank schon hat, d = Zahl der Dateien */
interface Gespeichert { t: string; a?: string | null; au?: string; zi?: string; b?: string | null; v?: string; z: number; s?: string; d?: number }
export interface Kurz { id: string; chat: string; kanal: string | null; text: string; am: string; von: string | null; name: string | null; datei: boolean; sprache: boolean; faellig?: string; gemerkt?: string }
export interface Geplant { id: string; chat_id: string; channel_id: string | null; text: string; antwort: string | null; leise: boolean; senden_am: string; fehler: string | null }
export interface Start { planer: boolean; ablage: { k: string; w: any; s: string }[]; gemerkt: string[]; erinnern: Kurz[]; geplant: Geplant[] }
export interface Ordner { id: string; name: string; chats: string[] }
/** oben: angeheftete Chats, archiv: Chat → seit wann, ordner: eigene Ordner */
export interface Ordnung { oben: string[]; archiv: Record<string, number>; ordner: Ordner[]; z: number }

const TAGE = 90, MINUTEN = TAGE * 24 * 60, VOR = "entwurf:", HOECHSTENS_ABGLEICH = 8000;
let ich = "", bereit085 = false;
const karte = (): Map<string, Entwurf> => messenger().entwuerfe ?? new Map();
const lokal = new Map<string, Gespeichert>();

/** Kennt die Datenbank SQL 085? Erst nach dem Start bekannt */
export const kann085 = () => bereit085;
const wartend: ((d: Start) => void)[] = [];
let startdaten: Start | null = null;
/** Läuft, sobald die Antwort der Datenbank da ist (oder sofort, wenn sie schon da ist) */
export function beiStart(f: (d: Start) => void): void { if (startdaten) f(startdaten); else wartend.push(f); }

// ---------------------------------------------------------------------------------------------------------------------
// Entwürfe
// ---------------------------------------------------------------------------------------------------------------------
const kurz = (e: Entwurf): Gespeichert => ({ t: e.text, ...(e.antwort ? { a: e.antwort, au: e.autor, zi: e.zitat.slice(0, 200) } : {}), ...(e.bearbeitet ? { b: e.bearbeitet, v: e.vorher ?? "" } : {}), z: Date.now(), ...(e.dateien?.length ? { d: e.dateien.length } : {}) });
const lang = (g: Gespeichert): Entwurf => ({ text: g.t ?? "", antwort: g.a ?? null, autor: g.au ?? "", zitat: g.zi ?? "", bearbeitet: g.b ?? null, vorher: g.v ?? "" });
/** Woran sich erkennen lässt, ob die Datenbank denselben Stand hat */
const marke = (g: Gespeichert) => JSON.stringify([g.t, g.a ?? null, g.b ?? null]);
const leer = (g: Gespeichert) => !g.t.trim() && !g.a;

function merken(ort: string, g: Gespeichert | null): void {
  if (g) { lokal.set(ort, g); w.gsraMerker?.setzen(VOR + ort, ich, g, true); } else { lokal.delete(ort); w.gsraMerker?.weg(VOR + ort); }
}
function vomGeraet(): void {
  const anfang = `gsra_merker_${VOR}`;
  let schluessel: string[] = [];
  try { schluessel = Object.keys(localStorage).filter((k) => k.startsWith(anfang)); } catch { return; }
  for (const k of schluessel) {
    const ort = k.slice(anfang.length), g = w.gsraMerker?.lesen(VOR + ort, ich, MINUTEN, true) as Gespeichert | undefined;
    if (!g || typeof g.t !== "string") { w.gsraMerker?.weg(VOR + ort); continue; }
    lokal.set(ort, g);
    if (!leer(g) || g.d) karte().set(ort, lang(g)); // leer = muss nur noch in der Datenbank weg
  }
}

/** Entwurf dieses Orts auf dem Gerät ablegen; gleich wie vorher: nichts tun */
function sichern(ort: string, e: Entwurf | null): void {
  if (!ich || !ort) return;
  const alt = lokal.get(ort), neu = e && !(leer(kurz(e)) && !e.dateien?.length) ? kurz(e) : null;
  if (!neu) {
    if (!alt) return;
    // Was die Datenbank noch hat, muss dort auch weg – deshalb bleibt ein leerer Eintrag, bis das geschehen ist
    if (alt.s) lokal.set(ort, { t: "", z: Date.now(), s: alt.s }); else lokal.delete(ort);
    w.gsraMerker?.weg(VOR + ort);
    if (alt.s) w.gsraMerker?.setzen(VOR + ort, ich, lokal.get(ort), true);
    return;
  }
  if (alt && marke(alt) === marke(neu) && (alt.d ?? 0) === (neu.d ?? 0)) return;
  merken(ort, { ...neu, ...(alt?.s ? { s: alt.s } : {}) });
}
/** Mit der Datenbank abgleichen, wenn sie einen anderen Stand hat. Vermerkt wird das erst nach ihrer Antwort: Bricht ein
 *  Neuladen den Aufruf ab, bleibt der Entwurf auf dem Gerät und geht beim nächsten Mal mit. */
const unterwegs = new Map<string, string>();
async function abgleichen(ort: string): Promise<void> {
  const g = lokal.get(ort);
  if (!bereit085 || !g) return;
  const weg = leer(g) && !g.d, stand = marke(g);
  if (unterwegs.get(ort) === stand || (weg ? !g.s : g.s === stand || leer(g) || g.t.length > HOECHSTENS_ABGLEICH)) return;
  unterwegs.set(ort, stand);
  const { s: _s, d: _d, ...wert } = g;
  const { error } = await db().rpc("messenger_ablegen", { _schluessel: `e:${ort}`, _wert: weg ? null : wert }).then((r: any) => r, (e: any) => ({ error: e }));
  if (unterwegs.get(ort) === stand) unterwegs.delete(ort);
  if (error) return;
  const jetzt = lokal.get(ort);
  if (weg) { if (jetzt === g) merken(ort, null); else if (jetzt) { const { s: _alt, ...ohne } = jetzt; merken(ort, ohne); } return; }
  if (jetzt) return merken(ort, { ...jetzt, s: stand });
  // Inzwischen gesendet oder verworfen: Dann muss die Kopie gleich wieder weg
  merken(ort, { t: "", z: Date.now(), s: stand });
  void abgleichen(ort);
}

/** messenger.js verlässt einen Ort: Der Stand steht schon in „entwuerfe“ */
function verlassen(ort: string): void {
  clearTimeout(tippUhr);
  const e = karte().get(ort) ?? null;
  sichern(ort, e);
  void dateienSichern(ort, e?.dateien ?? []);
  void abgleichen(ort);
}
/** Gesendet oder Chat gelöscht: überall weg */
function erledigt(ort: string): void {
  clearTimeout(tippUhr);
  const e = karte().get(ort) ?? null;
  sichern(ort, e);
  void dateienSichern(ort, e?.dateien ?? []);
  if (!e || !e.text) void abgleichen(ort);
}
let tippUhr = 0;
function jetztSichern(): string | null {
  const ort: string | null = messenger().ort?.() ?? null;
  if (ort) sichern(ort, messenger().eingabe?.() ?? null);
  return ort;
}

// Ausgewählte Dateien: im Gerätespeicher der Anhänge (chat-medien.js), den das Abmelden leert
const mitDateien = new Set<string>();
async function dateienSichern(ort: string, dateien: File[]): Promise<void> {
  if (!dateien.length && !mitDateien.has(ort) && !lokal.get(ort)?.d) return;
  if (dateien.length) mitDateien.add(ort); else mitDateien.delete(ort);
  await w.gsraChatMedia?.entwurfAblegen?.(ort, dateien);
}
async function dateienHolen(): Promise<void> {
  for (const [ort, g] of lokal) {
    if (!g.d) continue;
    const dateien: File[] = (await w.gsraChatMedia?.entwurfHolen?.(ort)) ?? [], e = karte().get(ort);
    mitDateien.add(ort);
    if (dateien.length && e && !e.dateien?.length) e.dateien = dateien;
    else if (!dateien.length && leer(g)) { karte().delete(ort); merken(ort, null); }
  }
}

/** Zeile für die Chatliste: jüngster Entwurf dieses Chats (auch in einem Kanal), nicht der gerade offene */
function zeile(chatId: string): { text: string; bearbeiten: boolean } | null {
  let bester: Gespeichert | null = null;
  const offen = messenger().context?.().chatId === chatId ? messenger().ort?.() : null;
  for (const [ort, g] of lokal) if (ort.split("/")[0] === chatId && ort !== offen && !(leer(g) && !g.d) && (!bester || g.z > bester.z)) bester = g;
  if (!bester) return null;
  const text = bester.t.trim() || (bester.d ? (bester.d === 1 ? "1 Datei" : `${bester.d} Dateien`) : "Antwort begonnen");
  return { text: w.gsraOhneFormat?.(text) ?? text, bearbeiten: Boolean(bester.b) };
}

// ---------------------------------------------------------------------------------------------------------------------
// Ordnung: angeheftet, archiviert, Ordner
// ---------------------------------------------------------------------------------------------------------------------
const NUMMER = /^[0-9a-f-]{36}$/;
const nummern = (x: unknown): string[] => (Array.isArray(x) ? x.filter((n) => typeof n === "string" && NUMMER.test(n)) : []);
/** Was vom Gerät oder aus der Datenbank kommt, auf die erwartete Form bringen */
function sauber(x: any): Ordnung {
  return {
    oben: nummern(x?.oben).slice(0, 5),
    archiv: Object.fromEntries(Object.entries(x?.archiv ?? {}).filter(([k, v]) => NUMMER.test(k) && typeof v === "number").slice(0, 200)) as Record<string, number>,
    ordner: (Array.isArray(x?.ordner) ? x.ordner : []).filter((o: any) => typeof o?.name === "string" && typeof o?.id === "string").slice(0, 8).map((o: any) => ({ id: o.id.slice(0, 40), name: o.name.slice(0, 24), chats: nummern(o.chats).slice(0, 200) })),
    z: Number(x?.z) || 0,
  };
}
export let ordnung: Ordnung = sauber(null);
let ordnungUhr = 0, ordnungOffen = false;
/** Ändern, sofort zeigen und ein paar Sekunden später einmal ablegen (mehrere Handgriffe = ein Schreibvorgang) */
export function ordnen(f: (o: Ordnung) => void): void {
  const neu = structuredClone(ordnung);
  f(neu);
  ordnung = sauber({ ...neu, z: Date.now() });
  w.gsraMerker?.setzen("ordnung", ich, ordnung, true);
  ordnungOffen = true;
  clearTimeout(ordnungUhr);
  ordnungUhr = window.setTimeout(ordnungAblegen, 4000);
  document.dispatchEvent(new CustomEvent("gsra:ordnung"));
}
function ordnungAblegen(): void {
  clearTimeout(ordnungUhr);
  if (!ordnungOffen || !bereit085) return;
  ordnungOffen = false;
  void db().rpc("messenger_ablegen", { _schluessel: "ordnung", _wert: ordnung }).then(({ error }: any) => { if (error) ordnungOffen = true; });
}

// ---------------------------------------------------------------------------------------------------------------------
// Start und Ende
// ---------------------------------------------------------------------------------------------------------------------
/** „frisch“ = gerade aus der Datenbank. Eine alte Antwort (Offline-Speicher) sagt nichts darüber, was inzwischen gesendet wurde. */
function uebernehmen(d: Start, frisch: boolean): void {
  const da = new Map(d.ablage.filter((x) => x.k.startsWith("e:")).map((x) => [x.k.slice(2), x.w as Gespeichert]));
  const offen: string | null = messenger().ort?.() ?? null;
  let anders = false;
  for (const [ort, g] of da) {
    if (typeof g?.t !== "string") continue;
    const hier = lokal.get(ort);
    if (hier && hier.z >= g.z) { if (marke(hier) === marke(g) && !hier.s) merken(ort, { ...hier, s: marke(g) }); continue; } // hier zuletzt geschrieben
    if (ort === offen && (messenger().eingabe?.()?.text || "") !== (hier?.t ?? "")) continue; // gerade in Arbeit
    merken(ort, { ...g, s: marke(g) });
    karte().set(ort, lang(g));
    if (ort === offen) messenger().eingabeSetzen?.(karte().get(ort));
    anders = true;
  }
  if (frisch) for (const [ort, g] of [...lokal]) {
    if (da.has(ort)) { if (hatNeueres(g)) void abgleichen(ort); continue; }
    if (g.s && g.s === marke(g) && ort !== offen) { merken(ort, null); karte().delete(ort); anders = true; } // auf einem anderen Gerät gesendet oder verworfen
    else if (g.s && leer(g)) merken(ort, null);
  }
  const o = d.ablage.find((x) => x.k === "ordnung");
  if (o && (Number(o.w?.z) || 0) > ordnung.z) {
    ordnung = sauber(o.w);
    w.gsraMerker?.setzen("ordnung", ich, ordnung, true);
    document.dispatchEvent(new CustomEvent("gsra:ordnung"));
  } else if (ordnung.z > (Number(o?.w?.z) || 0)) { ordnungOffen = true; ordnungAblegen(); }
  if (anders) w.renderChatsList?.();
}
const hatNeueres = (g: Gespeichert) => g.s !== marke(g);

/** messenger.js, sobald feststeht, wer angemeldet ist – noch bevor der erste Chat aufgeht */
async function start(nutzer: string): Promise<void> {
  ich = nutzer;
  vomGeraet();
  ordnung = sauber(w.gsraMerker?.lesen("ordnung", ich, 366 * 24 * 60, true));
  void dateienHolen();
  const { data, error } = await db().rpc("messenger_start").then((r: any) => r, (e: any) => ({ data: null, error: e }));
  const gut = !error && data && Array.isArray(data.ablage);
  bereit085 = Boolean(gut);
  startdaten = gut ? { planer: Boolean(data.planer), ablage: data.ablage, gemerkt: data.gemerkt ?? [], erinnern: data.erinnern ?? [], geplant: data.geplant ?? [] } : { planer: false, ablage: [], gemerkt: [], erinnern: [], geplant: [] };
  if (gut) {
    const jetzt = Number(data.jetzt) || 0;
    uebernehmen(startdaten, jetzt !== w.gsraMerker?.lesen("ablage-stand", ich, 400 * 24 * 60, true));
    w.gsraMerker?.setzen("ablage-stand", ich, jetzt, true);
  }
  wartend.splice(0).forEach((f) => f(startdaten!));
}

document.getElementById("messageInput")?.addEventListener("input", () => { clearTimeout(tippUhr); tippUhr = window.setTimeout(jetztSichern, 400); });
document.addEventListener("visibilitychange", () => {
  if (!document.hidden || !ich) return;
  const ort = jetztSichern();
  if (ort) { void dateienSichern(ort, messenger().eingabe?.()?.dateien ?? []); void abgleichen(ort); }
  ordnungAblegen();
});
window.addEventListener("pagehide", () => { if (ich) jetztSichern(); });

w.gsraAblage = { start, verlassen, erledigt, zeile };
