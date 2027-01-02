// Sticker und GIFs im Messenger (SQL 080): Auswahl neben den Emojis, Darstellung im Chat, Sammlung. messenger.js benutzt
// window.gsraSticker. Zeichnungen, Werkstatt und Videoteil laden erst, wenn sie gebraucht werden. Ohne SQL 080 gibt es nur Emojis.
//
// In der Nachricht steht nie eine fremde Adresse: Die Datenbank trägt Name, Datei und Größe selbst ein (sticker_pruefen).

import { db, einfuegen, el, fehlt, fenster, holen, knopf, lage, messenger, rufen, symbol, toast, w } from "./gruppen-fenster";

export interface Sticker { gsra?: string; id?: string; pfad?: string; art: "sticker" | "gif"; b?: number; h?: number; eigen?: boolean; weg?: boolean }
interface Nachricht { id: string; created_at: string; sticker?: Sticker | null }

const PFAD = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:webp|png|mp4)$/;
const adresse = (s: Sticker): string => (PFAD.test(s.pfad ?? "") ? db().storage.from("sticker").getPublicUrl(s.pfad).data.publicUrl : "");
const ruhig = () => document.documentElement.hasAttribute("data-ruhig") || matchMedia("(prefers-reduced-motion: reduce)").matches;
const zeichnungen = () => import("./sticker-gsra");
const merken = (feld: string, wert: unknown) => { try { localStorage.setItem(feld, JSON.stringify(wert)); } catch { /* Speicher voll oder gesperrt: dann eben ohne */ } };
const gemerkt = <T>(feld: string, sonst: T): T => { try { return (JSON.parse(localStorage.getItem(feld) ?? "null") as T) ?? sonst; } catch { return sonst; } };

// ---------------------------------------------------------------------------------------------------------------------
// Sammlung: eine Abfrage beim ersten Öffnen, danach aus dem Speicher
// ---------------------------------------------------------------------------------------------------------------------
let meine: Sticker[] = [], kann: boolean | null = null, geholt: Promise<void> | null = null;
function laden(neu = false): Promise<void> {
  if (!geholt || neu) geholt = (async () => {
    const { data, error } = await db().rpc("sticker_liste");
    if (error) { if (fehlt(error)) kann = false; else geholt = null; return; }
    kann = true;
    meine = Array.isArray(data) ? data : [];
  })();
  return geholt;
}

/** Zuletzt gesendet: „g:box-box“ oder „i:<Nummer>“, nur auf diesem Gerät */
const ZULETZT = "gsra_sticker_zuletzt", marke = (s: Sticker) => (s.gsra ? `g:${s.gsra}` : `i:${s.id}`);
const zuletzt = () => gemerkt<string[]>(ZULETZT, []).filter((x) => typeof x === "string");

// ---------------------------------------------------------------------------------------------------------------------
// Bilder und kurze Videos anzeigen
// ---------------------------------------------------------------------------------------------------------------------
/** Kurze Videos laden und laufen erst, wenn sie zu sehen sind – das spart Datenmenge und Akku */
const waechter = new IntersectionObserver((liste) => {
  for (const { target, isIntersecting } of liste) {
    const v = target as HTMLVideoElement;
    if (!v.isConnected) waechter.unobserve(v);
    else if (!isIntersecting) v.pause();
    else {
      if (!v.src) v.src = v.dataset.quelle + (ruhig() ? "#t=0.01" : "");
      if (!ruhig()) v.play().catch(() => {});
    }
  }
}, { rootMargin: "60px" });
function gifVideo(s: Sticker, beiFehler: () => void): HTMLVideoElement {
  const v = el("video");
  v.muted = v.loop = v.playsInline = true;
  v.preload = "metadata";
  v.disablePictureInPicture = true;
  v.dataset.quelle = adresse(s);
  v.setAttribute("aria-label", "GIF");
  v.addEventListener("error", beiFehler);
  waechter.observe(v);
  return v;
}
function bildVon(quelle: string, name: string, beiFehler: () => void): HTMLImageElement {
  const i = el("img");
  i.alt = name;
  i.loading = "lazy";
  i.decoding = "async";
  i.draggable = false;
  i.addEventListener("error", beiFehler);
  i.src = quelle;
  return i;
}
/** GSRA-Sticker: steht still und bewegt sich, wenn die Maus darüber ist (oder einmal beim Ankommen) */
async function gsraBild(id: string, leben: HTMLElement, sofort: boolean): Promise<HTMLImageElement | null> {
  const { GSRA_STICKER, gsraStickerBild, bewegtesBild } = await zeichnungen(), s = GSRA_STICKER.find((x) => x.id === id);
  if (!s) return null;
  const bild = bildVon(gsraStickerBild(id)!, s.titel, () => {});
  let uhr = 0;
  const los = () => {
    if (uhr || ruhig()) return;
    bewegtesBild(id, bild);
    uhr = window.setTimeout(() => { uhr = 0; bild.src = gsraStickerBild(id)!; }, 9_500);
  };
  leben.addEventListener("pointerenter", los);
  leben.addEventListener("click", los);
  if (sofort) los();
  return bild;
}

const istMehrfachauswahl = () => document.body.classList.contains("multi-select-active");
const FRISCH = 20_000;

/** Sticker oder GIF in einer Nachricht */
function karte(blase: HTMLElement, msg: Nachricht): void {
  const s = msg.sticker!, name = s.art === "gif" ? "GIF" : "Sticker", k = el("button", `st-karte ${s.art === "gif" ? "st-gif" : ""}`.trim());
  k.type = "button";
  k.setAttribute("aria-label", `${name} ansehen`);
  blase.classList.add("st-blase");
  blase.append(k);
  const fort = () => { k.replaceChildren(symbol("fa-image"), el("span", "", s.weg ? `Dieser ${name === "GIF" ? "Clip" : "Sticker"} wurde gelöscht.` : `${name} nicht verfügbar`)); k.classList.add("st-fort"); k.disabled = true; };
  if (s.weg || (!s.gsra && !adresse(s))) return fort();
  if (s.gsra) {
    k.setAttribute("aria-label", "Sticker noch einmal abspielen");
    void gsraBild(s.gsra, k, Date.now() - new Date(msg.created_at).getTime() < FRISCH).then((b) => (b ? k.append(b) : fort()));
  } else {
    k.style.aspectRatio = `${s.b ?? 1} / ${s.h ?? 1}`; // Platz steht fest, bevor die Datei da ist – der Verlauf springt nicht
    if (s.art === "gif") {
      k.append(gifVideo(s, fort), el("span", "st-marke", "GIF"));
    } else k.append(bildVon(adresse(s), "Sticker", fort));
  }
  k.addEventListener("click", (e) => {
    if (istMehrfachauswahl()) return;
    e.stopPropagation();
    if (!s.gsra) void ansehen(msg);
  });
}

/** Groß ansehen, in die Sammlung übernehmen, eigene überall löschen */
async function ansehen(msg: Nachricht): Promise<void> {
  const s = msg.sticker!, gif = s.art === "gif", { box, zu } = fenster(gif ? "GIF" : "Sticker", gif ? "fa-film" : "fa-note-sticky"), buehne = el("div", "st-buehne"), unten = el("div", "gsra-dialog-actions");
  if (gif) {
    const v = gifVideo(s, zu);
    v.controls = ruhig();
    buehne.append(v);
  } else buehne.append(bildVon(adresse(s), "Sticker", zu));
  box.append(buehne, unten);
  await laden();
  const da = meine.find((x) => x.id === s.id);
  if (da?.eigen) unten.append(knopf("Überall löschen", "secondary", () => { zu(); void entfernen(da); }));
  if (da) unten.append(knopf("Senden", "primary", () => { zu(); void senden(da); }));
  else if (kann) unten.append(knopf(gif ? "Zu meinen GIFs" : "Zu meinen Stickern", "primary", () => { zu(); void behalten(msg); }));
}
async function behalten(msg: Nachricht): Promise<void> {
  if (await rufen("sticker_merken", { _message: msg.id }, msg.sticker?.art === "gif" ? "GIF liegt jetzt bei deinen GIFs." : "Sticker liegt jetzt bei deinen Stickern.")) { await laden(true); malen(); }
}

/** Aus der Sammlung nehmen; eigene auf Wunsch überall löschen */
async function entfernen(s: Sticker): Promise<void> {
  const was = s.art === "gif" ? "GIF" : "Sticker";
  const wahl = await w.showDialog({
    icon: "fa-trash", title: `${was} entfernen?`,
    message: s.eigen ? `„Überall löschen“ blendet ${s.art === "gif" ? "das GIF" : "den Sticker"} in allen Chats aus, auch in schon gesendeten Nachrichten.` : "In schon gesendeten Nachrichten bleibt alles, wie es ist.",
    choices: [{ value: "hier", text: "Nur aus meiner Sammlung entfernen" }, ...(s.eigen ? [{ value: "ueberall", text: "Überall löschen", danger: true }] : [])], cancelText: "Abbrechen",
  });
  if (!wahl || !(await rufen("sticker_loeschen", { _id: s.id, _ueberall: wahl === "ueberall" }, `${was} entfernt.`))) return;
  meine = meine.filter((x) => x.id !== s.id);
  malen();
}

// ---------------------------------------------------------------------------------------------------------------------
// Senden
// ---------------------------------------------------------------------------------------------------------------------
let sendet = false;
async function senden(s: Sticker): Promise<void> {
  const k = lage();
  if (!k.chatId || !k.userId || !k.canPost) return toast("Öffne zuerst einen Chat, in dem du schreiben kannst.", "info");
  if (sendet) return;
  sendet = true;
  const antwort = messenger().antwortAuf?.() ?? null;
  schliessen();
  const ok = await einfuegen({
    chat_id: k.chatId, ...(k.kanal ? { channel_id: k.kanal } : {}), ...(k.thema ? { thema: k.thema } : {}), sender_id: k.userId, ...(antwort ? { reply_to: antwort } : {}),
    text: s.art === "gif" ? "🎞️ GIF" : "🏁 Sticker", sticker: s.gsra ? { gsra: s.gsra } : { id: s.id },
  }, s.art === "gif" ? "Das GIF konnte nicht gesendet werden." : "Der Sticker konnte nicht gesendet werden.");
  sendet = false;
  if (!ok) return;
  if (antwort) messenger().antwortErledigt?.();
  merken(ZULETZT, [marke(s), ...zuletzt().filter((x) => x !== marke(s))].slice(0, 10));
  const i = meine.findIndex((x) => x.id && x.id === s.id);
  if (i > 0) meine.unshift(...meine.splice(i, 1));
}

/** Verweis zum Weiterleiten (src/chat-extras.ts): Die Datenbank prüft, ob man die Nachricht sehen darf */
const verweis = (msg: Nachricht) => (msg.sticker?.gsra ? { gsra: msg.sticker.gsra } : { aus: msg.id });

// ---------------------------------------------------------------------------------------------------------------------
// Hochladen (Werkstatt und GIF-Macher)
// ---------------------------------------------------------------------------------------------------------------------
export async function hochladen(art: "sticker" | "gif", datei: Blob, breite: number, hoehe: number): Promise<Sticker | null> {
  const endung = ({ "image/webp": "webp", "image/png": "png", "video/mp4": "mp4" } as Record<string, string>)[datei.type];
  const platz = await holen<{ id: string; pfad: string }>("sticker_neu", { _art: art, _endung: endung ?? null, _breite: Math.round(breite), _hoehe: Math.round(hoehe) });
  if (!platz) return null;
  const { error } = await db().storage.from("sticker").upload(platz.data.pfad, datei, { contentType: datei.type, cacheControl: "31536000", upsert: false });
  if (error) { toast("Das Hochladen hat nicht geklappt. Bitte prüfe deine Verbindung und versuche es noch einmal.", "error"); return null; }
  const fertig = await holen<Sticker>("sticker_fertig", { _id: platz.data.id });
  if (!fertig) return null;
  await laden();
  meine = [fertig.data, ...meine.filter((x) => x.id !== fertig.data.id)];
  malen();
  return fertig.data;
}
async function werkstatt(art: "sticker" | "gif"): Promise<void> {
  const ort = lage();
  schliessen();
  try {
    const teil = await (art === "gif" ? import("./gif-werkstatt").then((m) => m.gifErstellen) : import("./sticker-werkstatt").then((m) => m.stickerErstellen));
    teil(async (datei, b, h, gleichSenden) => {
      const neu = await hochladen(art, datei, b, h);
      if (!neu) return false;
      // Nur senden, wenn noch derselbe Chat offen ist – sonst landet er im falschen
      if (gleichSenden && lage().chatId === ort.chatId && lage().kanal === ort.kanal) await senden(neu);
      else toast(art === "gif" ? "GIF gespeichert – du findest es neben den Emojis." : "Sticker gespeichert – du findest ihn neben den Emojis.", "success");
      return true;
    }, Boolean(ort.chatId && ort.canPost));
  } catch { toast("Die Werkstatt konnte nicht geladen werden. Bitte lade die Seite neu.", "error"); }
}

// ---------------------------------------------------------------------------------------------------------------------
// Auswahl neben den Emojis
// ---------------------------------------------------------------------------------------------------------------------
type Reiter = "emoji" | "sticker" | "gif";
const REITER: [Reiter, string, string][] = [["emoji", "Emojis", "fa-face-grin"], ["sticker", "Sticker", "fa-note-sticky"], ["gif", "GIFs", "fa-film"]];
let huelle: HTMLElement | null = null, leiste: HTMLElement | null = null, feld: HTMLElement | null = null, reiter: Reiter = "emoji", ordnen = false, suchwort = "";
const offen = () => huelle?.style.display === "block";
const schliessen = () => { if (huelle) huelle.style.display = "none"; };

function kachel(s: Sticker, titel: string): HTMLElement {
  const k = el("button", `st-kachel ${s.art === "gif" ? "st-breit" : ""}`.trim());
  k.type = "button";
  k.title = titel;
  k.setAttribute("aria-label", ordnen && s.id ? `${titel} entfernen` : `${titel} senden`);
  if (s.gsra) void gsraBild(s.gsra, k, false).then((b) => b && k.append(b));
  else k.append(s.art === "gif" ? gifVideo(s, () => k.remove()) : bildVon(adresse(s), titel, () => k.remove()));
  if (ordnen && s.id) { const x = el("span", "st-weg"); x.append(symbol("fa-xmark")); k.append(x); }
  k.addEventListener("click", () => void (ordnen && s.id ? entfernen(s) : senden(s)));
  return k;
}
function neuKachel(art: "sticker" | "gif"): HTMLElement {
  const k = el("button", `st-kachel st-neu ${art === "gif" ? "st-breit" : ""}`.trim());
  k.type = "button";
  k.append(symbol("fa-plus"), el("span", "", art === "gif" ? "GIF erstellen" : "Erstellen"));
  k.addEventListener("click", () => void werkstatt(art));
  return k;
}
function abschnitt(titel: string, kacheln: HTMLElement[], ordenbar = false): void {
  if (!feld || !kacheln.length) return;
  const kopf = el("div", "st-kopf"), raster = el("div", "st-raster");
  kopf.append(el("strong", "", titel));
  if (ordenbar) {
    const b = el("button", "um-link", ordnen ? "Fertig" : "Ordnen");
    b.type = "button";
    b.addEventListener("click", () => { ordnen = !ordnen; malen(); });
    kopf.append(b);
  }
  raster.append(...kacheln);
  feld.append(kopf, raster);
}

async function malen(): Promise<void> {
  if (!huelle || !leiste || !feld) return;
  leiste.querySelectorAll("button").forEach((b) => { const an = b.dataset.reiter === reiter; b.setAttribute("aria-selected", String(an)); b.tabIndex = an ? 0 : -1; });
  huelle.dataset.reiter = reiter;
  feld.setAttribute("aria-label", REITER.find((r) => r[0] === reiter)![1]);
  if (reiter === "emoji") return;
  const { GSRA_STICKER } = await zeichnungen(), hoch = feld.scrollTop, wort = suchwort.trim().toLowerCase();
  const eigene = meine.filter((s) => s.art === reiter);
  if (ordnen && !eigene.length) ordnen = false;
  const suche = feld.querySelector<HTMLInputElement>(".st-suche");
  // Das Suchfeld bleibt, wo es ist: Umgehängt verlöre es nach jedem Buchstaben den Fokus
  for (const c of [...feld.children]) if (c !== suche || reiter !== "sticker") c.remove();
  if (reiter === "gif") {
    abschnitt("Meine GIFs", [neuKachel("gif"), ...eigene.map((s) => kachel(s, "GIF"))], eigene.length > 0);
    if (!eigene.length) feld.append(el("p", "st-hinweis", "Mach aus einem kurzen Video ein GIF – mit Schrift, Zeitlupe oder hin und zurück. Oder öffne ein GIF im Chat und behalte es."));
  } else {
    if (!suche?.isConnected) {
      const s = el("input", "gsra-dialog-input st-suche");
      s.type = "search";
      s.placeholder = "Sticker suchen, z. B. Regen";
      s.setAttribute("aria-label", "Sticker suchen");
      s.addEventListener("input", () => { suchwort = s.value; void malen(); });
      feld.append(s);
    }
    const alle: Map<string, [Sticker, string]> = new Map();
    for (const g of GSRA_STICKER) alle.set(`g:${g.id}`, [{ gsra: g.id, art: "sticker" }, g.titel]);
    for (const s of eigene) alle.set(marke(s), [s, "Eigener Sticker"]);
    if (wort) {
      const treffer = GSRA_STICKER.filter((g) => `${g.titel} ${g.worte}`.toLowerCase().includes(wort));
      abschnitt("Gefunden", treffer.map((g) => kachel({ gsra: g.id, art: "sticker" }, g.titel)));
      if (!treffer.length) feld.append(el("p", "st-hinweis", "Nichts gefunden. Versuch es mit „Box“, „Regen“ oder „Danke“."));
    } else {
      if (!ordnen) abschnitt("Zuletzt benutzt", zuletzt().map((x) => alle.get(x)).filter((x) => x !== undefined).slice(0, 5).map(([s, t]) => kachel(s, t)));
      abschnitt("Meine Sticker", [neuKachel("sticker"), ...eigene.map((s) => kachel(s, "Eigener Sticker"))], eigene.length > 0);
      abschnitt("GSRA", GSRA_STICKER.map((g) => kachel({ gsra: g.id, art: "sticker" }, g.titel)));
    }
  }
  feld.scrollTop = hoch;
}

const REITER_MERKEN = "gsra_sticker_reiter", DA = "gsra_sticker_da";
function bauen(): void {
  const emojis = huelle?.querySelector("emoji-picker");
  if (!huelle || !emojis || leiste) return;
  leiste = el("div", "st-reiter");
  leiste.setAttribute("role", "tablist");
  leiste.setAttribute("aria-label", "Emojis, Sticker und GIFs");
  feld = el("div", "st-feld");
  feld.setAttribute("role", "tabpanel");
  for (const [id, text, icon] of REITER) {
    const b = el("button");
    b.type = "button";
    b.dataset.reiter = id;
    b.setAttribute("role", "tab");
    b.append(symbol(icon), el("span", "", text));
    b.addEventListener("click", () => { reiter = id; ordnen = false; merken(REITER_MERKEN, id); void malen(); });
    leiste.append(b);
  }
  leiste.addEventListener("keydown", (e) => {
    const schritt = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!schritt) return;
    const i = REITER.findIndex((r) => r[0] === reiter);
    const ziel = leiste!.querySelectorAll("button")[(i + schritt + REITER.length) % REITER.length];
    ziel.click();
    ziel.focus();
  });
  huelle.classList.add("st-an");
  huelle.prepend(leiste);
  huelle.append(feld);
  // Klicks im Feld gelten nicht als „daneben“, auch wenn die Kachel dabei verschwindet
  for (const t of [leiste, feld]) t.addEventListener("click", (e) => e.stopPropagation());
  const alt = gemerkt<string>(REITER_MERKEN, "emoji");
  reiter = REITER.find((r) => r[0] === alt)?.[0] ?? "emoji";
  void malen();
}
function abbauen(): void {
  leiste?.remove();
  feld?.remove();
  leiste = feld = null;
  huelle?.classList.remove("st-an");
  if (huelle) delete huelle.dataset.reiter;
}
function start(): void {
  huelle = document.getElementById("emojiPickerWrapper");
  if (gemerkt(DA, false)) bauen(); // schon einmal gesehen: gleich mit Reitern öffnen
  document.getElementById("emojiToggleBtn")?.addEventListener("click", async () => {
    await new Promise((f) => setTimeout(f)); // messenger.js öffnet das Feld im selben Klick
    if (!offen()) return;
    await laden();
    if (kann === false) { merken(DA, false); return abbauen(); }
    if (!kann) return;
    merken(DA, true);
    if (leiste) void malen(); else bauen();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && offen()) schliessen(); });
}

w.gsraSticker = { karte, verweis, behalten, werkstatt, kannBehalten: (msg: Nachricht) => Boolean(msg.sticker?.id && !msg.sticker.weg && !meine.some((s) => s.id === msg.sticker!.id)) };
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
