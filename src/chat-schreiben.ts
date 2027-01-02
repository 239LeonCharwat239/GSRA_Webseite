// Messenger: alles rund ums Schreiben (SQL 085) – Knopfleiste und Tastenkürzel für die Formatierung, Bilder einfügen, letzte
// Nachricht mit Pfeil nach oben ändern, leise senden, später senden und Checklisten. messenger.js benutzt window.gsraSchreiben.
// Es kommen keine regelmäßigen Abfragen dazu: Geplantes liefert der Start (src/chat-ablage.ts), gesendet wird vom Zeitplaner.

import { beiStart, kann085, type Geplant } from "./chat-ablage";
import { istNotizen, kleinesMenue, langDruecken } from "./chat-ordnung";
import { einfuegen, el, fenster, holen, knopf, lage, messenger, schalter, symbol, textFeld, toast, w } from "./gruppen-fenster";

const feld = document.getElementById("messageInput") as HTMLTextAreaElement | null;
const form = document.getElementById("chatForm") as HTMLFormElement | null;
const geaendert = () => feld?.dispatchEvent(new Event("input", { bubbles: true }));

// ---------------------------------------------------------------------------------------------------------------------
// Formatierung: Zeichen um die Auswahl setzen oder wieder wegnehmen
// ---------------------------------------------------------------------------------------------------------------------
type Format = { id: string; icon: string; titel: string; zeichen?: string; zeile?: string };
const FORMATE: Format[] = [
  { id: "fett", icon: "fa-bold", titel: "Fett (Strg+B)", zeichen: "*" }, { id: "kursiv", icon: "fa-italic", titel: "Kursiv (Strg+I)", zeichen: "_" },
  { id: "durch", icon: "fa-strikethrough", titel: "Durchgestrichen (Strg+Umschalt+X)", zeichen: "~" }, { id: "code", icon: "fa-code", titel: "Code (Strg+E)", zeichen: "`" },
  { id: "verdeckt", icon: "fa-eye-slash", titel: "Verdeckt – erst nach Antippen lesbar", zeichen: "||" },
  { id: "zitat", icon: "fa-quote-right", titel: "Zitat", zeile: "> " }, { id: "liste", icon: "fa-list-ul", titel: "Liste", zeile: "- " },
];
/** Text ersetzen, ohne „Rückgängig“ (Strg+Z) des Browsers zu verlieren */
function ersetzen(von: number, bis: number, text: string): void {
  feld!.focus();
  feld!.setSelectionRange(von, bis);
  if (!document.execCommand?.("insertText", false, text)) feld!.setRangeText(text, von, bis, "end");
}
function formatieren(f: Format): void {
  if (!feld || feld.disabled) return;
  let a = feld.selectionStart, b = feld.selectionEnd;
  const alles = feld.value;
  if (f.zeile) {
    a = alles.lastIndexOf("\n", a - 1) + 1;
    if (b > a && alles[b - 1] === "\n") b--;
    const ende = alles.indexOf("\n", b), bis = ende < 0 ? alles.length : ende, zeilen = alles.slice(a, bis).split("\n"), weg = zeilen.every((z) => z.startsWith(f.zeile!)), neu = zeilen.map((z) => (weg ? z.slice(f.zeile!.length) : f.zeile + z)).join("\n");
    ersetzen(a, bis, neu);
    feld.setSelectionRange(a, a + neu.length);
  } else {
    while (a < b && /\s/.test(alles[a])) a++;
    while (b > a && /\s/.test(alles[b - 1])) b--;
    if (a === b) return;
    let z = f.zeichen!;
    const n = z.length, wahl = alles.slice(a, b);
    if (wahl.length > 2 * n && wahl.startsWith(z) && wahl.endsWith(z)) { ersetzen(a, b, wahl.slice(n, -n)); feld.setSelectionRange(a, b - 2 * n); }
    else if (alles.slice(a - n, a) === z && alles.slice(b, b + n) === z) { ersetzen(a - n, b + n, wahl); feld.setSelectionRange(a - n, b - n); }
    else if (f.id === "code" && wahl.includes("\n")) { ersetzen(a, b, `\`\`\`\n${wahl}\n\`\`\``); feld.setSelectionRange(a + 4, a + 4 + wahl.length); }
    else {
      // Die Zeichen wirken nur innerhalb einer Zeile – bei mehreren Zeilen bekommt jede ihre eigenen
      const neu = wahl.split("\n").map((t) => (t.trim() ? t.replace(/^(\s*)(.*?)(\s*)$/, `$1${z.replace("$", "$$$$")}$2${z}$3`) : t)).join("\n");
      ersetzen(a, b, neu);
      if (wahl.includes("\n")) feld.setSelectionRange(a, a + neu.length); else feld.setSelectionRange(a + n, a + n + wahl.length);
    }
  }
  geaendert();
  leisteZeigen();
}

let leiste: HTMLElement | null = null;
function leisteBauen(): void {
  if (!form || !feld) return;
  leiste = el("div", "sf-leiste");
  leiste.hidden = true;
  leiste.setAttribute("role", "toolbar");
  leiste.setAttribute("aria-label", "Text formatieren");
  for (const f of FORMATE) {
    const b = el("button");
    b.type = "button";
    b.title = f.titel;
    b.setAttribute("aria-label", f.titel);
    b.append(symbol(f.icon));
    b.addEventListener("mousedown", (e) => e.preventDefault()); // die Auswahl im Feld bleibt
    b.addEventListener("click", () => formatieren(f));
    leiste.append(b);
  }
  form.append(leiste);
}
function leisteZeigen(): void {
  if (leiste && feld) leiste.hidden = !(document.activeElement === feld && feld.selectionStart !== feld.selectionEnd && feld.value.slice(feld.selectionStart, feld.selectionEnd).trim());
}

/** Neue Zeile in einer Liste oder einem Zitat: geht gleich weiter; eine leere Zeile beendet sie */
function listeWeiter(): boolean {
  if (!feld || feld.selectionStart !== feld.selectionEnd) return false;
  const bis = feld.selectionStart, von = feld.value.lastIndexOf("\n", bis - 1) + 1, treffer = /^(- |• |> |(\d{1,3})([.)]) )(.*)$/.exec(feld.value.slice(von, bis));
  if (!treffer) return false;
  if (!treffer[4].trim()) ersetzen(von, bis, "");
  else ersetzen(bis, bis, `\n${treffer[2] ? `${Number(treffer[2]) + 1}${treffer[3]} ` : treffer[1]}`);
  geaendert();
  return true;
}

function tasten(e: KeyboardEvent): void {
  if (!feld || e.isComposing) return;
  const strg = (e.ctrlKey || e.metaKey) && !e.altKey, taste = e.key.toLowerCase();
  const f = strg && FORMATE.find((x) => (e.shiftKey ? { durch: "x" } : { fett: "b", kursiv: "i", code: "e" } as Record<string, string>)[x.id as "durch"] === taste);
  if (f) { e.preventDefault(); if (feld.selectionStart !== feld.selectionEnd) formatieren(f); return; }
  if (e.key === "Enter" && e.shiftKey && !strg && listeWeiter()) { e.preventDefault(); return; }
  if (e.key === "ArrowUp" && !feld.value && !strg && !e.shiftKey && !messenger().eingabe?.()) {
    const ich = lage().userId, letzte = [...(messenger().verlauf?.().messages ?? [])].reverse().find((m: any) => m.sender_id === ich && bearbeitbar(m));
    if (letzte) { e.preventDefault(); messenger().bearbeiten?.(letzte); }
  } else if (e.key === "Escape") {
    for (const id of ["cancelEditBtn", "cancelReplyBtn"]) {
      const b = document.getElementById(id);
      if (b?.offsetParent) { e.preventDefault(); b.click(); return; }
    }
  }
}
const GELOESCHT = /^(Du hast diese Nachricht gelöscht|Diese Nachricht wurde )/;
export const bearbeitbar = (m: any) => Boolean(m.text && m.text !== "[Medien]" && !m.audio_url && !m.umfrage && !m.sticker && !m.anruf && !m.liste && !m.termin && !m.standort && !m.system_art && !m.file_path && !GELOESCHT.test(m.text) && !w.istSystemNachricht?.(m));

/** Bild aus der Zwischenablage: kommt in dieselbe Vorschau wie ein ausgewähltes Foto */
function einfuegenAusAblage(e: ClipboardEvent): void {
  const dateien = [...(e.clipboardData?.files ?? [])].filter((f) => /^(image|video)\//.test(f.type));
  if (!dateien.length || !lage().canPost || e.clipboardData?.getData("text/plain")) return; // Text aus Tabellen bringt oft ein Bild mit: der Text zählt
  e.preventDefault();
  const jetzt = Date.now();
  w.addMediaFiles?.(dateien.map((f, i) => new File([f], f.name && f.name !== "image.png" ? f.name : `Bild ${jetzt}${i || ""}.${f.type.split("/")[1].replace("jpeg", "jpg").slice(0, 4)}`, { type: f.type, lastModified: jetzt })));
}

/** Vorschaubild als Knopf: öffnet die Bearbeitung (wird erst dann geladen). null = lässt sich nicht bearbeiten */
function bildKnopf(bild: HTMLElement, datei: File, tauschen: (alt: File, neu: File | null) => void): HTMLElement | null {
  if (!/^image\/(jpeg|png|webp|bmp|avif)$/.test(datei.type)) return null; // wie bearbeitbaresBild() in chat-bild.ts
  const b = el("button", "sb-vorschau");
  b.type = "button";
  b.title = "Bild bearbeiten";
  b.setAttribute("aria-label", `Bild bearbeiten: ${datei.name}`);
  b.append(bild, symbol("fa-pen"));
  b.addEventListener("click", async () => {
    b.disabled = true;
    const neu = await import("./chat-bild").then((m) => m.bildBearbeiten(datei)).catch(() => null);
    b.disabled = false;
    if (neu) tauschen(datei, neu === "weg" ? null : neu);
  });
  return b;
}

// ---------------------------------------------------------------------------------------------------------------------
// Leise und später senden
// ---------------------------------------------------------------------------------------------------------------------
let leise = false, planer = false, geplant: Geplant[] = [];
/** Zusätzliche Felder der nächsten Nachricht (messenger.js) – gelten genau einmal */
function zusatz(): Record<string, unknown> { const z = leise ? { leise: true } : {}; leise = false; return z; }

const inNotizen = () => istNotizen(messenger().chat?.());
function sendeMenue(x: number, y: number): void {
  const text = feld?.value.trim(), dateien = messenger().eingabe?.()?.dateien?.length;
  if (!kann085() || !lage().canPost || (!text && !dateien) || messenger().eingabe?.()?.bearbeitet || inNotizen()) return;
  kleinesMenue(x, y, [
    { icon: "fa-bell-slash", text: "Leise senden", tun: () => { leise = true; form?.requestSubmit(); leise = false; } }, // gilt nur für diese, auch wenn sie nicht abging
    ...(planer && text && !dateien && !lage().thema ? [{ icon: "fa-clock", text: "Später senden …", tun: () => planen() }] : []),
  ], "Senden");
}

const zwei = (n: number) => String(n).padStart(2, "0");
const fuerFeld = (d: Date) => `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}T${zwei(d.getHours())}:${zwei(d.getMinutes())}`;
/** „heute, 20:00“, „morgen, 9:00“, „Mo., 5. Jan., 9:00“ */
export function wann(iso: string | Date): string {
  const d = new Date(iso), tag = (n: number) => { const t = new Date(); t.setDate(t.getDate() + n); return t.toDateString() === d.toDateString(); };
  const uhr = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  return `${tag(0) ? "heute" : tag(1) ? "morgen" : tag(-1) ? "gestern" : d.toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "short", ...(Math.abs(d.getTime() - Date.now()) > 180 * 86_400_000 ? { year: "numeric" } : {}) })}, ${uhr}`;
}
/** Vorschläge und eigener Zeitpunkt; schritt in Minuten. abends: Vorschläge für Termine statt für Erinnerungen */
export function zeitWahl(schritt: number, start?: string, abends = false): { feld: HTMLElement; wert: () => Date | null } {
  const kasten = el("div", "sz-wahl"), eigen = el("input", "gsra-dialog-input"), um = (tage: number, stunde: number) => { const d = new Date(); d.setDate(d.getDate() + tage); d.setHours(stunde, 0, 0, 0); return d; };
  const in1 = new Date(Math.ceil((Date.now() + 3_600_000) / (schritt * 60_000)) * schritt * 60_000), montag = um((8 - new Date().getDay()) % 7 || 7, 9);
  const samstag = um((6 - new Date().getDay() + 7) % 7 || 7, 20);
  const vorschlaege: [string, Date][] = abends ? [...(new Date().getHours() < 19 ? [["Heute Abend", um(0, 20)] as [string, Date]] : [["In 1 Stunde", in1] as [string, Date]]), ["Morgen Abend", um(1, 20)], ["Samstag Abend", samstag]] : [["In 1 Stunde", in1], ...(new Date().getHours() < 19 ? [["Heute Abend", um(0, 20)] as [string, Date]] : []), ["Morgen früh", um(1, 9)], ["Montag früh", montag]];
  eigen.type = "datetime-local";
  eigen.step = String(schritt * 60);
  eigen.min = fuerFeld(new Date());
  eigen.max = fuerFeld(new Date(Date.now() + 364 * 86_400_000));
  eigen.value = fuerFeld(start ? new Date(start) : in1);
  eigen.setAttribute("aria-label", "Eigener Zeitpunkt");
  const knoepfe = vorschlaege.map(([text, d]) => {
    const b = el("button", "sz-knopf");
    b.type = "button";
    b.append(el("strong", "", text), el("small", "", wann(d).replace(/^(heute|morgen), /, "")));
    b.addEventListener("click", () => { eigen.value = fuerFeld(d); malen(); });
    return { b, d };
  });
  const malen = () => knoepfe.forEach(({ b, d }) => b.setAttribute("aria-pressed", String(eigen.value === fuerFeld(d))));
  eigen.addEventListener("input", malen);
  const reihe = el("div", "sz-reihe");
  reihe.append(...knoepfe.map((k) => k.b));
  kasten.append(reihe, eigen);
  malen();
  return { feld: kasten, wert: () => { const d = new Date(eigen.value); return isNaN(d.getTime()) || d.getTime() < Date.now() ? null : d; } };
}

function planen(vorhanden?: Geplant): void {
  const ort = lage(), chatOrt: string | null = messenger().ort?.() ?? null;
  const { box, zu } = fenster(vorhanden ? "Geplante Nachricht ändern" : "Später senden", "fa-clock"), text = el("textarea", "gsra-dialog-input sz-text");
  text.maxLength = 4000;
  text.rows = 3;
  text.placeholder = "Nachricht";
  text.setAttribute("aria-label", "Nachricht");
  text.value = vorhanden?.text ?? feld?.value.trim() ?? "";
  const zeitpunkt = zeitWahl(5, vorhanden?.senden_am), still = schalter("Leise senden", "Kommt an, ohne sich zu melden.", vorhanden?.leise ?? false, true, "leise");
  const ok = knopf(vorhanden ? "Speichern" : "Planen", "primary", async () => {
    const am = zeitpunkt.wert(), inhalt = text.value.trim();
    if (!inhalt) { text.classList.add("invalid"); return text.focus(); }
    if (!am) return toast("Bitte wähle einen Zeitpunkt, der noch kommt.", "info");
    ok.disabled = true;
    const wer = w.gsraChatExtras?.erwaehnungen(inhalt) ?? {}, antwort = vorhanden ? vorhanden.antwort : messenger().antwortAuf?.() ?? null;
    const neu = await holen<Geplant>("nachricht_planen", { _chat: vorhanden?.chat_id ?? ort.chatId, _channel: vorhanden ? vorhanden.channel_id : ort.kanal, _text: inhalt, _am: am.toISOString(), _antwort: antwort, _leise: still.feld.checked, _erwaehnt: wer.erwaehnt ?? null, _alle: Boolean(wer.alle_erwaehnt), _id: vorhanden?.id ?? null });
    ok.disabled = false;
    if (!neu) return;
    geplant = [...geplant.filter((g) => g.id !== neu.data.id), neu.data].sort((a, b) => a.senden_am.localeCompare(b.senden_am));
    if (!vorhanden && chatOrt) messenger().eingabeErledigt?.(chatOrt);
    zu();
    geplantZeigen();
    toast(`Wird ${wann(neu.data.senden_am)} gesendet.`, "success");
  });
  const unten = el("div", "gsra-dialog-actions");
  unten.append(knopf("Abbrechen", "secondary", zu), ok);
  box.append(text, zeitpunkt.feld, still.zeile, el("p", "gr-hinweis", "Gesendet wird auch, wenn du dann nicht hier bist. Auf 5 Minuten genau."), unten);
  if (!text.value) text.focus();
}
/** Alles, was noch aussteht oder nicht geklappt hat; Gesendetes verschwindet mit der Zeit von selbst */
export const geplante = (): Geplant[] => geplant.filter((g) => g.fehler || new Date(g.senden_am).getTime() > Date.now() - 30_000);
export async function geplantWeg(g: Geplant): Promise<boolean> {
  const antwort = await holen<boolean>("geplant_loeschen", { _id: g.id });
  if (!antwort) return false;
  geplant = geplant.filter((x) => x.id !== g.id);
  geplantZeigen();
  if (antwort.data === false) toast("Diese Nachricht wurde schon gesendet.", "info");
  return antwort.data !== false;
}
export async function geplantJetzt(g: Geplant): Promise<void> {
  if (!(await geplantWeg(g))) return;
  const wer = w.gsraChatExtras?.erwaehnungen(g.text) ?? {};
  if (await einfuegen({ chat_id: g.chat_id, ...(g.channel_id ? { channel_id: g.channel_id } : {}), sender_id: lage().userId, text: g.text, ...(g.antwort ? { reply_to: g.antwort } : {}), ...(g.leise ? { leise: true } : {}), ...(g.chat_id === lage().chatId ? wer : {}) }, "Die Nachricht konnte nicht gesendet werden.")) toast("Gesendet.", "success");
}
export const geplantAendern = (g: Geplant) => planen(g);

/** Schmale Zeile über dem Eingabefeld: Für diesen Chat ist etwas geplant */
let zeile: HTMLElement | null = null;
function geplantZeigen(): void {
  const { chatId, kanal } = lage(), hier = geplante().filter((g) => g.chat_id === chatId && (g.channel_id ?? null) === (kanal ?? null));
  if (!hier.length) { zeile?.remove(); zeile = null; return; }
  if (!zeile && form) { zeile = el("button", "sz-zeile"); (zeile as HTMLButtonElement).type = "button"; zeile.addEventListener("click", () => w.gsraLesen?.sammlung("geplant")); form.before(zeile); }
  const schlecht = hier.find((g) => g.fehler);
  zeile?.replaceChildren(symbol(schlecht ? "fa-triangle-exclamation" : "fa-clock"), el("span", "", schlecht ? "Eine geplante Nachricht konnte nicht gesendet werden" : hier.length === 1 ? `Geplant: ${wann(hier[0].senden_am)}` : `${hier.length} Nachrichten geplant, die nächste ${wann(hier[0].senden_am)}`), symbol("fa-chevron-right"));
  zeile?.classList.toggle("schlecht", Boolean(schlecht));
}

// ---------------------------------------------------------------------------------------------------------------------
// Checklisten
// ---------------------------------------------------------------------------------------------------------------------
interface Liste { titel: string; punkte: { t: string; ok: boolean; von?: string }[]; alle: boolean }
function listeErstellen(): void {
  const ort = lage();
  if (!ort.chatId || !ort.canPost) return toast("Öffne zuerst einen Chat, in dem du schreiben kannst.", "info");
  const { box, zu } = fenster("Checkliste", "fa-list-check"), titel = textFeld("Titel, z. B. Vor dem Rennen", 120), punkte = el("div", "um-felder"), notizen = inNotizen();
  const neuerPunkt = (wert = "") => {
    const f = textFeld(`Punkt ${punkte.childElementCount + 1}`, 150, wert), z = el("div", "um-feld");
    f.addEventListener("input", () => { if (f.value && z === punkte.lastElementChild && punkte.childElementCount < 30) neuerPunkt(); });
    f.addEventListener("keydown", (e) => { if (e.key !== "Enter") return; e.preventDefault(); (z.nextElementSibling?.querySelector("input") as HTMLInputElement | null)?.focus(); });
    // Mehrere Zeilen einfügen: je Zeile ein Punkt
    f.addEventListener("paste", (e) => {
      const zeilen = (e.clipboardData?.getData("text/plain") ?? "").split(/\r?\n/).map((t) => t.replace(/^\s*(?:[-•*☐☑✓]|\d+[.)])\s*/, "").trim()).filter(Boolean);
      if (zeilen.length < 2) return;
      e.preventDefault();
      const alt = [...punkte.querySelectorAll("input")].map((x) => x.value.trim()).filter(Boolean);
      punkte.replaceChildren();
      [...alt, ...zeilen].slice(0, 30).forEach((t) => neuerPunkt(t.slice(0, 150)));
      if (punkte.childElementCount < 30) neuerPunkt();
    });
    z.append(f);
    punkte.append(z);
  };
  neuerPunkt();
  neuerPunkt();
  const alle = schalter("Alle dürfen abhaken", "Sonst nur du.", true, true, "alle");
  const ok = knopf("Senden", "primary", async () => {
    const liste = [...punkte.querySelectorAll("input")].map((x) => x.value.trim()).filter(Boolean);
    if (!titel.value.trim()) { titel.classList.add("invalid"); return titel.focus(); }
    if (!liste.length) { const f = punkte.querySelector("input")!; f.classList.add("invalid"); return f.focus(); }
    ok.disabled = true;
    const antwort = messenger().antwortAuf?.() ?? null;
    const gut = await einfuegen({ chat_id: ort.chatId, ...(ort.kanal ? { channel_id: ort.kanal } : {}), ...(ort.thema ? { thema: ort.thema } : {}), sender_id: ort.userId, ...(antwort ? { reply_to: antwort } : {}), text: `☑️ ${titel.value.trim()}`, liste: { titel: titel.value.trim(), punkte: liste.map((t) => ({ t })), alle: !notizen && alle.feld.checked } }, "Die Checkliste konnte nicht gesendet werden.");
    ok.disabled = false;
    if (gut) { if (antwort) messenger().antwortErledigt?.(); zu(); }
  });
  const unten = el("div", "gsra-dialog-actions");
  unten.append(knopf("Abbrechen", "secondary", zu), ok);
  box.append(titel, punkte, ...(notizen ? [] : [alle.zeile]), unten);
  titel.focus();
}

/** Karte in der Nachricht (messenger.js) */
function karte(blase: HTMLElement, msg: { id: string; sender_id: string; liste: Liste }): void {
  const l = msg.liste, ich = lage().userId, darf = msg.sender_id === ich || l.alle, k = el("div", "um-karte li-karte"), liste = el("div", "um-antworten");
  const punkte = Array.isArray(l.punkte) ? l.punkte : [], fertig = punkte.filter((p) => p.ok).length;
  k.append(el("div", "um-frage", String(l.titel ?? "")), el("div", "um-art", fertig === punkte.length ? "Alles erledigt" : `${fertig} von ${punkte.length} erledigt`), liste);
  liste.setAttribute("role", "group");
  liste.setAttribute("aria-label", String(l.titel ?? "Checkliste"));
  punkte.forEach((p, nr) => {
    const b = el("button", `um-antwort${p.ok ? " an" : ""}`), haken = el("span", "um-haken"), text = el("span", "um-text", String(p.t ?? ""));
    b.type = "button";
    b.disabled = !darf || !kann085();
    b.setAttribute("role", "checkbox");
    b.setAttribute("aria-checked", String(p.ok));
    if (p.ok) haken.append(symbol("fa-check"));
    if (p.ok && p.von && l.alle) b.title = `Erledigt von ${p.von === ich ? "dir" : messenger().name?.(p.von) ?? "jemandem"}`;
    b.append(haken, text);
    b.addEventListener("click", async (e) => {
      if (document.body.classList.contains("multi-select-active")) return;
      e.stopPropagation();
      b.disabled = true;
      const neu = await holen<Liste>("liste_haken", { _message: msg.id, _nr: nr, _an: !p.ok });
      if (neu?.data) messenger().geaendert?.({ ...messenger().nachricht?.(msg.id), liste: neu.data }); else b.disabled = false;
    });
    liste.append(b);
  });
  if (msg.sender_id === ich && kann085() && punkte.length < 30) {
    const b = el("button", "um-link", "Punkt ergänzen");
    b.type = "button";
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const f = textFeld("Neuer Punkt", 150);
      b.replaceWith(f);
      f.focus();
      let laeuft = false;
      const speichern = async () => {
        const t = f.value.trim();
        if (laeuft) return;
        if (!t) return f.replaceWith(b);
        laeuft = true;
        const neu = await holen<Liste>("liste_punkt", { _message: msg.id, _text: t });
        if (neu?.data) messenger().geaendert?.({ ...messenger().nachricht?.(msg.id), liste: neu.data }); else { laeuft = false; f.replaceWith(b); }
      };
      f.addEventListener("keydown", (x) => { if (x.key === "Enter") { x.preventDefault(); void speichern(); } else if (x.key === "Escape") { x.stopPropagation(); f.value = ""; f.replaceWith(b); } });
      f.addEventListener("blur", () => void speichern());
    });
    k.append(b);
  }
  blase.append(k);
}

// ---------------------------------------------------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------------------------------------------------
if (feld && form) {
  leisteBauen();
  document.addEventListener("selectionchange", leisteZeigen);
  feld.addEventListener("select", leisteZeigen);
  feld.addEventListener("blur", () => { if (leiste) leiste.hidden = true; });
  feld.addEventListener("keydown", tasten, true);
  feld.addEventListener("paste", einfuegenAusAblage);
  const senden = document.getElementById("sendBtn");
  if (senden) langDruecken(senden, (x, y) => sendeMenue(x, y - 60));
}
beiStart((d) => { planer = d.planer; geplant = d.geplant; geplantZeigen(); });
document.addEventListener("gsra-chat-offen", () => setTimeout(geplantZeigen));

w.gsraSchreiben = { bildKnopf, zusatz, stand: () => { leisteZeigen(); geplantZeigen(); }, karte, listeErstellen, planen: () => planen(), kannListe: () => kann085(), kannPlanen: () => planer && !inNotizen() && !lage().thema };
