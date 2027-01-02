// Standort im Messenger (SQL 093): einmal senden, live teilen oder einen gesuchten Ort schicken. messenger.js benutzt
// window.gsraStandort.
//  * Der Standort wird erst abgefragt, wenn man darauf tippt (oder den Zugriff früher schon erlaubt hat), und erst gesendet,
//    wenn man „Senden“ wählt. „Nur ungefähr“ rundet schon auf dem Gerät auf etwa einen Kilometer.
//  * Live: für 15 Minuten, 1 Stunde oder 8 Stunden. Solange es läuft, steht das deutlich unten im Messenger, mit „Beenden“.
//    Gespeichert ist immer nur der letzte Punkt; am Ende ist auch der weg. Läuft nur, solange der Messenger offen ist.
//  * Die Karte in der Nachricht kommt ohne fremden Kartendienst aus; „In Karten öffnen“ gibt den Punkt an die Karten-App weiter.

import { db, einfuegen, el, fenster, holen, knopf, lage, messenger, schalter, symbol, textFeld, toast, w } from "./gruppen-fenster";
import { kartenLink, meter, punktText, runden, type Standort } from "./standort-rechnen";

const bereit = (): boolean => Boolean(w.gsraThemen?.bereit());
type Punkt = { breite: number; laenge: number };

interface Treffer extends Punkt { name: string; zusatz: string }
/** Dieselbe freie Ortssuche wie im Marktplatz; dorthin geht nur, was im Suchfeld steht */
async function suchen(text: string, abbruch: AbortSignal): Promise<Treffer[]> {
  const r = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(text)}&lang=de&limit=6`, { signal: abbruch });
  if (!r.ok) throw new Error(String(r.status));
  const d = await r.json();
  return (Array.isArray(d?.features) ? d.features : []).flatMap((f: any) => {
    const [laenge, breite] = f?.geometry?.coordinates ?? [], p = f?.properties ?? {}, strasse = [p.street, p.housenumber].filter(Boolean).join(" "), name = String(p.name || strasse || p.city || "").slice(0, 120);
    if (!name || !Number.isFinite(breite) || !Number.isFinite(laenge)) return [];
    return [{ name, zusatz: [...new Set([p.name ? strasse : "", p.city, p.state, p.country])].filter((x) => x && x !== name).slice(0, 3).join(", "), breite, laenge }];
  });
}

const GRUENDE: Record<number, string> = {
  1: "Der Zugriff auf deinen Standort ist gesperrt. Erlaube ihn in den Einstellungen deines Browsers oder suche den Ort.",
  2: "Dein Gerät kann deinen Standort gerade nicht bestimmen. Du kannst den Ort stattdessen suchen.",
  3: "Das hat zu lange gedauert. Versuche es noch einmal oder suche den Ort.",
};
const bestimmen = () => new Promise<GeolocationPosition>((ja, nein) => (navigator.geolocation ? navigator.geolocation.getCurrentPosition(ja, nein, { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 }) : nein({ code: 2 })));
const erlaubt = async () => { try { return (await navigator.permissions.query({ name: "geolocation" })).state === "granted"; } catch { return false; } };

// ---------------------------------------------------------------------------------------------------------------------
// Live teilen
// ---------------------------------------------------------------------------------------------------------------------
const DAUER: [number, string][] = [[0, "Einmal senden"], [15, "15 Minuten"], [60, "1 Stunde"], [480, "8 Stunden"]];
const SPEICHER = "gsra.standortLive", ALLE_MS = 10_000, LEBENSZEICHEN_MS = 45_000;
interface Laeuft { id: string; bis: number; ungefaehr: boolean; wer: string }
let laeuft: Laeuft[] = [], beobachter: number | null = null, zuletzt: { am: number; punkt: Punkt } | null = null, neuester: GeolocationPosition | null = null, sendet = false;

const merken = () => { try { if (laeuft.length) localStorage.setItem(SPEICHER, JSON.stringify(laeuft)); else localStorage.removeItem(SPEICHER); } catch { /* ohne Speicher endet es mit dem Tab */ } };
/** Steht fest über dem Eingabefeld und über der Chatliste – auf dem Handy ist immer eins von beiden zu sehen */
function leiste(): void {
  if (!laeuft.length) { document.querySelectorAll(".so-leiste").forEach((b) => b.remove()); return; }
  if (!document.querySelector(".so-leiste")) {
    for (const [ziel, wo] of [["#newChatList", "beforebegin"], ["#chatMessages", "afterend"]] as const) {
      const b = el("div", "so-leiste");
      b.append(symbol("fa-location-crosshairs"), el("span"), knopf("Beenden", "secondary", () => { for (const x of [...laeuft]) void beenden(x.id); }));
      document.querySelector(ziel)?.insertAdjacentElement(wo, b);
    }
  }
  const min = Math.max(1, Math.ceil((Math.max(...laeuft.map((x) => x.bis)) - Date.now()) / 60_000)), text = min > 90 ? `Dein Live-Standort läuft noch ${Math.round(min / 60)} Stunden` : `Dein Live-Standort läuft noch ${min} Min.`;
  document.querySelectorAll(".so-leiste > span").forEach((x) => { if (x.textContent !== text) x.textContent = text; });
}
async function schicken(): Promise<void> {
  laeuft = laeuft.filter((x) => x.bis > Date.now());
  if (!laeuft.length) return anhalten();
  leiste();
  if (!neuester || sendet) return;
  const jetzt = { breite: neuester.coords.latitude, laenge: neuester.coords.longitude }, seit = Date.now() - (zuletzt?.am ?? 0);
  if (zuletzt && (seit < ALLE_MS || (seit < LEBENSZEICHEN_MS && meter(zuletzt.punkt, jetzt) < 8))) return;
  sendet = true;
  zuletzt = { am: Date.now(), punkt: jetzt };
  for (const x of [...laeuft]) {
    const p = runden(jetzt, x.ungefaehr), { data, error } = await db().rpc("standort_live_setzen", { _message: x.id, _breite: p.breite, _laenge: p.laenge, _genau: Math.min(99_999, Math.round(neuester.coords.accuracy) || 0) });
    if (!error && data === false) laeuft = laeuft.filter((y) => y.id !== x.id); // auf einem anderen Gerät beendet oder gelöscht
  }
  sendet = false;
  merken();
  if (!laeuft.length) anhalten(); else abfragen();
}
function anhalten(): void {
  if (beobachter !== null) navigator.geolocation.clearWatch(beobachter);
  beobachter = null; zuletzt = null; neuester = null;
  merken();
  leiste();
}
function mitlaufen(): void {
  leiste();
  merken();
  if (beobachter !== null || !navigator.geolocation) return;
  beobachter = navigator.geolocation.watchPosition((p) => { neuester = p; void schicken(); }, (e) => {
    if (e.code !== 1) return;
    toast("Der Zugriff auf deinen Standort wurde gesperrt. Dein Live-Standort wurde beendet.", "info");
    for (const x of [...laeuft]) void beenden(x.id);
  }, { enableHighAccuracy: true, maximumAge: 5000 });
}
async function beenden(id: string): Promise<void> {
  const antwort = await holen<Standort>("standort_live_beenden", { _message: id });
  if (!antwort) return;
  laeuft = laeuft.filter((x) => x.id !== id);
  if (laeuft.length) { merken(); leiste(); } else anhalten();
  const m = messenger().nachricht?.(id);
  if (m && antwort.data) messenger().geaendert?.({ ...m, standort: antwort.data });
}
setInterval(() => { if (laeuft.length) void schicken(); }, 5000);
/** Seite neu geladen: weiter teilen, was noch läuft – nur, wenn der Zugriff schon erlaubt ist */
const fortsetzen = window.setInterval(async () => {
  const ich = lage().userId;
  if (!ich || !bereit()) return;
  clearInterval(fortsetzen);
  try { laeuft = (JSON.parse(localStorage.getItem(SPEICHER) ?? "[]") as Laeuft[]).filter((x) => typeof x?.id === "string" && x.bis > Date.now() && x.wer === ich); } catch { laeuft = []; }
  if (laeuft.length && (await erlaubt())) mitlaufen(); else { laeuft = []; merken(); }
}, 1000);

// ---------------------------------------------------------------------------------------------------------------------
// Senden
// ---------------------------------------------------------------------------------------------------------------------
function senden(): void {
  const ort = lage();
  if (!ort.chatId || !ort.canPost) return toast("Öffne zuerst einen Chat, in dem du schreiben kannst.", "info");
  let punkt: Punkt | null = null, eigener = false, minuten = 0, lauf = new AbortController(), uhr = 0;
  const { box, zu } = fenster("Standort senden", "fa-location-dot", "", () => { lauf.abort(); clearTimeout(uhr); });
  const hier = el("button", "so-hier"), stand = el("span"), suche = textFeld("Oder Ort suchen, z. B. Nürburgring", 80), liste = el("div", "so-liste"), name = textFeld("Name, z. B. Treffpunkt am Fahrerlager (freiwillig)", 120);
  hier.type = "button";
  hier.append(symbol("fa-location-crosshairs"), stand);
  stand.textContent = "Mein aktueller Standort";
  suche.type = "search";
  liste.hidden = true;
  liste.setAttribute("aria-live", "polite");
  const grob = schalter("Nur ungefähr", "Auf etwa einen Kilometer gerundet.", false, true, "grob");
  const wahl = el("p", "so-wahl"), dauer = el("div", "so-dauer"), hinweis = el("p", "gr-hinweis");
  wahl.hidden = true;
  dauer.hidden = true;
  dauer.setAttribute("role", "radiogroup");
  dauer.setAttribute("aria-label", "Wie lange teilen?");
  const malen = () => {
    dauer.hidden = !eigener;
    dauer.replaceChildren(...DAUER.map(([m, text]) => {
      const b = el("button", m === minuten ? "an" : "", text);
      b.type = "button";
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", String(m === minuten));
      b.addEventListener("click", () => { minuten = m; malen(); dauer.querySelector<HTMLElement>(".an")?.focus(); });
      return b;
    }));
    name.hidden = eigener && minuten > 0;
    ok.textContent = eigener && minuten ? "Live teilen" : "Senden";
    hinweis.textContent = eigener && minuten ? "Alle in diesem Chat sehen, wo du gerade bist. Du kannst es jederzeit beenden. Lass den Messenger dafür geöffnet." : "Ihn sehen alle in diesem Chat.";
  };
  const ok = knopf("Senden", "primary", async () => {
    if (!punkt) return toast("Wähle zuerst deinen Standort oder einen Ort.", "info");
    const live = eigener ? minuten : 0, ungefaehr = grob.feld.checked;
    const standort: Standort = live ? { live, ungefaehr } : { ...runden(punkt, ungefaehr), ungefaehr, name: name.value.trim() || null }, antwort = messenger().antwortAuf?.() ?? null;
    ok.disabled = true;
    const id = await einfuegen({ chat_id: ort.chatId, ...(ort.kanal ? { channel_id: ort.kanal } : {}), ...(ort.thema ? { thema: ort.thema } : {}), sender_id: ort.userId, ...(antwort ? { reply_to: antwort } : {}), text: live ? "📍 Live-Standort" : `📍 ${standort.name ?? "Standort"}`, standort }, "Der Standort konnte nicht gesendet werden.");
    ok.disabled = false;
    if (!id) return;
    if (live) {
      laeuft = [...laeuft, { id, bis: Date.now() + live * 60_000, ungefaehr, wer: ort.userId! }];
      zuletzt = null;
      mitlaufen();
      void schicken();
    }
    if (antwort) messenger().antwortErledigt?.();
    zu();
  });
  ok.disabled = true;
  malen();
  const gewaehlt = (p: Punkt, text: string, meiner: boolean) => {
    punkt = p;
    eigener = meiner;
    hier.classList.toggle("an", meiner);
    wahl.replaceChildren(symbol("fa-check"), el("span", "", text));
    wahl.hidden = false;
    ok.disabled = false;
    malen();
  };
  const holeMich = async () => {
    hier.disabled = true;
    stand.textContent = "Standort wird bestimmt …";
    try {
      const p = await bestimmen();
      if (!box.isConnected) return;
      neuester = p;
      const m = Math.round(p.coords.accuracy);
      gewaehlt({ breite: p.coords.latitude, laenge: p.coords.longitude }, m >= 1000 ? `Gefunden, auf etwa ${(m / 1000).toLocaleString("de-DE", { maximumFractionDigits: 1 })} km genau` : `Gefunden, auf etwa ${m} m genau`, true);
    } catch (e) {
      if (box.isConnected) toast(GRUENDE[(e as GeolocationPositionError)?.code] ?? GRUENDE[2], "error");
    }
    stand.textContent = "Mein aktueller Standort";
    hier.disabled = false;
  };
  hier.addEventListener("click", () => void holeMich());
  suche.addEventListener("input", () => {
    clearTimeout(uhr);
    lauf.abort();
    const text = suche.value.trim();
    if (text.length < 3) { liste.hidden = true; return; }
    uhr = window.setTimeout(async () => {
      lauf = new AbortController();
      const meiner = lauf;
      try {
        const treffer = await suchen(text, meiner.signal);
        if (meiner.signal.aborted) return;
        liste.replaceChildren(...treffer.map((t) => {
          const b = el("button", "so-treffer");
          b.type = "button";
          b.append(el("strong", "notranslate", t.name), el("small", "notranslate", t.zusatz));
          b.addEventListener("click", () => {
            gewaehlt(t, [t.name, t.zusatz].filter(Boolean).join(", "), false);
            wahl.lastElementChild?.classList.add("notranslate");
            name.value = t.name;
            suche.value = "";
            liste.hidden = true;
            grob.feld.checked = false;
            ok.focus();
          });
          return b;
        }));
        if (!treffer.length) liste.append(el("p", "gr-hinweis", "Kein Ort gefunden."));
      } catch {
        if (meiner.signal.aborted) return;
        liste.replaceChildren(el("p", "gr-hinweis", "Die Suche ist gerade nicht erreichbar."));
      }
      liste.hidden = false;
    }, 350);
  });
  const unten = el("div", "gsra-dialog-actions");
  unten.append(knopf("Abbrechen", "secondary", zu), ok);
  box.append(hier, dauer, suche, liste, wahl, name, grob.zeile, hinweis, unten);
  hier.focus();
  void erlaubt().then((ja) => { if (ja && box.isConnected && !punkt) void holeMich(); });
}

// ---------------------------------------------------------------------------------------------------------------------
// Karte in der Nachricht
// ---------------------------------------------------------------------------------------------------------------------
type LivePunkt = Punkt & { genau: number; am: string };
const punkte = new Map<string, LivePunkt | null>();
const apfel = () => /iPhone|iPad|Macintosh/.test(navigator.userAgent);
const seitText = (iso: string) => { const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000)); return s < 20 ? "gerade eben" : s < 90 ? "vor 1 Minute" : `vor ${Math.round(s / 60)} Minuten`; };

function karte(blase: HTMLElement, m: { id: string; sender_id: string; standort: Standort }): void {
  const s = m.standort, id = String(m.id), a = el("a", "so-karte") as HTMLAnchorElement & { malen?: () => void }, bild = el("span", `so-bild${s.ungefaehr ? " grob" : ""}`), text = el("span", "so-text");
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  bild.setAttribute("aria-hidden", "true");
  bild.append(symbol("fa-location-dot"));
  a.append(bild, text);
  a.addEventListener("click", (e) => { if (document.body.classList.contains("multi-select-active") || !a.href) e.preventDefault(); });
  const fuellen = (titel: HTMLElement, p: Standort | null, zusatz: string) => {
    const ziel = p && kartenLink(p, apfel());
    if (ziel) a.href = ziel; else a.removeAttribute("href");
    text.replaceChildren(titel, ...(ziel ? [el("small", "notranslate", punktText({ ...p!, ungefaehr: s.ungefaehr }))] : []), ...(zusatz ? [el("small", "", zusatz)] : []), ...(ziel ? [el("span", "so-auf", "In Karten öffnen")] : []));
  };
  blase.append(a);
  if (!s.live) return fuellen(s.name ? el("strong", "notranslate", s.name) : el("strong", "", s.ungefaehr ? "Ungefährer Standort" : "Standort"), s, "");
  const aus = el("button", "um-link", "Beenden");
  aus.type = "button";
  aus.addEventListener("click", (e) => { e.stopPropagation(); void beenden(id); });
  a.dataset.live = id;
  a.dataset.bis = s.bis ?? "";
  a.malen = () => {
    const an = Date.parse(s.bis ?? "") > Date.now(), p = punkte.get(id);
    bild.classList.toggle("live", an);
    a.classList.toggle("vorbei", !an);
    if (!an) { aus.remove(); delete a.dataset.live; return fuellen(el("strong", "", "Live-Standort beendet"), null, ""); }
    fuellen(el("strong", "", "Live-Standort"), p ?? null, p ? `Stand: ${seitText(p.am)}` : "Wird bestimmt …");
  };
  if (m.sender_id === lage().userId && Date.parse(s.bis ?? "") > Date.now()) { const fuss = el("div", "um-fuss"); fuss.append(aus); blase.append(fuss); }
  a.malen();
  if (a.dataset.live) setTimeout(abfragen, 80);
}
let fragt = false;
/** Nur sichtbare, noch laufende Karten fragen nach dem neuesten Punkt */
async function abfragen(): Promise<void> {
  const karten = [...document.querySelectorAll<HTMLElement & { malen?: () => void }>(".so-karte[data-live]")];
  for (const k of karten) k.malen?.();
  const ids = [...new Set(karten.filter((k) => { const r = k.getBoundingClientRect(); return k.dataset.live && r.height && r.bottom > 0 && r.top < innerHeight; }).map((k) => k.dataset.live!))].slice(0, 20);
  if (fragt || document.hidden || !ids.length) return;
  fragt = true;
  const { data } = await db().rpc("standort_live_stand", { _messages: ids });
  fragt = false;
  if (!data) return;
  for (const id of ids) punkte.set(id, data[id] ?? null);
  for (const k of karten) k.malen?.();
}
setInterval(() => void abfragen(), 12_000);

w.gsraStandort = { bereit, senden, karte, laeuft: () => laeuft.length };
