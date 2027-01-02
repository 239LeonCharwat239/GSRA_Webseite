// Gemeinsame Bausteine der Gruppen-Fenster im Messenger (Rollen, Kanäle, Einladungen, Umfragen …).
// Alles entsteht aus Elementen und Textknoten – fremde Namen und Texte werden nie als HTML gelesen.

export const w = window as any;
export const db = () => w.supabaseClient || w.supabase;
export const toast = (t: string, art: "success" | "error" | "info" = "info") => { if (typeof w.showToast === "function") w.showToast(t, art); };
/** Die Datenbank kennt eine neue Funktion noch nicht (SQL noch nicht ausgeführt) */
export const fehlt = (e: any) => /could not find the function|schema cache/i.test(e?.message || "");

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text = ""): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text) e.textContent = text;
  return e;
};
export const symbol = (name: string) => el("i", `fa-solid ${name}`);
export const zeit = (iso: string) => new Date(iso).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
export const anzahl = (n: number, einzahl: string, mehrzahl: string) => `${n.toLocaleString("de-DE")} ${n === 1 ? einzahl : mehrzahl}`;

export type Recht = "schreiben" | "dateien" | "links" | "reagieren" | "umfragen" | "sprechen" | "video" | "spitzname" | "einladen"
  | "anpinnen" | "alle" | "langsam_frei" | "loeschen" | "stumm" | "entfernen" | "sprachleitung" | "spitznamen" | "protokoll" | "kanaele" | "gruppe" | "rollen";
export type Bereich = "mitmachen" | "anruf" | "ordnung" | "leitung";
export const RECHTE_BEREICHE: [Bereich, string, string][] = [["mitmachen", "Mitmachen", "fa-comments"], ["anruf", "Anrufe und Sprachräume", "fa-headset"], ["ordnung", "Ordnung halten", "fa-shield-halved"], ["leitung", "Gruppe leiten", "fa-sliders"]];
/** Rechte in Gruppen, so wie sie überall heißen. „neu“: erst mit SQL 091 */
export const RECHTE: { id: Recht; text: string; erklaert: string; bereich: Bereich; neu?: true }[] = [
  { id: "schreiben", text: "Nachrichten schreiben", erklaert: "Auch dann, wenn die übrigen Mitglieder nur lesen dürfen", bereich: "mitmachen" },
  { id: "dateien", text: "Dateien senden", erklaert: "Fotos, Videos, Sprachnachrichten und Setups", bereich: "mitmachen" },
  { id: "links", text: "Links senden", erklaert: "Internetadressen in Nachrichten", bereich: "mitmachen", neu: true },
  { id: "reagieren", text: "Reagieren", erklaert: "Mit Emojis auf Nachrichten antworten", bereich: "mitmachen", neu: true },
  { id: "umfragen", text: "Umfragen und Termine", erklaert: "Die Gruppe abstimmen lassen und Termine anlegen", bereich: "mitmachen", neu: true },
  { id: "spitzname", text: "Eigenen Namen ändern", erklaert: "Sich in dieser Gruppe anders nennen", bereich: "mitmachen", neu: true },
  { id: "einladen", text: "Mitglieder einladen", erklaert: "Eigene Freunde hinzufügen und Einladungslinks erstellen", bereich: "mitmachen" },
  { id: "sprechen", text: "Sprechen", erklaert: "In Gruppenanrufen und Sprachräumen mitreden. Aus: nur zuhören", bereich: "anruf", neu: true },
  { id: "video", text: "Kamera und Bildschirm zeigen", erklaert: "In Gruppenanrufen und Sprachräumen", bereich: "anruf", neu: true },
  { id: "sprachleitung", text: "Anrufe leiten", erklaert: "Andere im Anruf für alle stummschalten und entfernen", bereich: "anruf", neu: true },
  { id: "anpinnen", text: "Nachrichten anpinnen", erklaert: "Wichtiges oben im Chat festhalten", bereich: "ordnung" },
  { id: "alle", text: "Alle erwähnen", erklaert: "Mit @alle jedes Mitglied benachrichtigen", bereich: "ordnung" },
  { id: "langsam_frei", text: "Ohne Wartezeit schreiben", erklaert: "Der Langsam-Modus gilt nicht", bereich: "ordnung", neu: true },
  { id: "loeschen", text: "Nachrichten löschen", erklaert: "Beiträge anderer für alle entfernen", bereich: "ordnung" },
  { id: "stumm", text: "Stummschalten", erklaert: "Mitglieder auf Zeit am Schreiben hindern", bereich: "ordnung" },
  { id: "entfernen", text: "Entfernen und sperren", erklaert: "Gesperrte können nicht wieder beitreten", bereich: "ordnung" },
  { id: "spitznamen", text: "Namen anderer ändern", erklaert: "Spitznamen vergeben oder zurücksetzen", bereich: "ordnung", neu: true },
  { id: "protokoll", text: "Protokoll ansehen", erklaert: "Nachlesen, wer wann was geändert hat", bereich: "leitung", neu: true },
  { id: "kanaele", text: "Kanäle verwalten", erklaert: "Kanäle anlegen und festlegen, wer darin lesen und schreiben darf", bereich: "leitung" },
  { id: "gruppe", text: "Gruppe verwalten", erklaert: "Name, Bild, Beschreibung, Regeln und Einstellungen", bereich: "leitung" },
  { id: "rollen", text: "Rollen verwalten", erklaert: "Rollen unter der eigenen anlegen und vergeben", bereich: "leitung" },
];
export const rechteText = (liste: unknown) => (Array.isArray(liste) ? liste : []).map((r) => RECHTE.find((x) => x.id === r)?.text ?? String(r)).join(", ");

/** Eine Funktion aufrufen; Meldungen der Datenbank sind schon auf Deutsch und für Menschen geschrieben. null = abgelehnt */
export async function holen<T>(name: string, werte: Record<string, unknown>, nochNicht = "Diese Funktion ist gleich verfügbar (Datenbank wird aktualisiert)."): Promise<{ data: T } | null> {
  const { data, error } = await db().rpc(name, werte);
  if (!error) return { data: data as T };
  toast(fehlt(error) ? nochNicht : w.gsraFriendlyError?.(error.message) || error.message, "error");
  return null;
}
export async function rufen(name: string, werte: Record<string, unknown>, ok = "", nochNicht?: string): Promise<boolean> {
  const antwort = await holen(name, werte, nochNicht);
  if (antwort && ok) toast(ok, "success");
  return Boolean(antwort);
}

/** Was messenger.js bereitstellt, und der gerade geöffnete Chat */
export const messenger = () => w.gsraMessenger ?? {};
export const lage = (): { chatId: string | null; userId: string | null; canPost: boolean; kanal: string | null; thema: string | null } => messenger().context?.() ?? { chatId: null, userId: null, canPost: false, kanal: null, thema: null };

/** Eine Nachricht einfügen; Ablehnungen der Datenbank verständlich zeigen. Antwort: ihre Nummer oder false */
export async function einfuegen(zeile: Record<string, unknown>, sonst: string): Promise<string | false> {
  const { data, error } = await db().from("messages").insert([zeile]).select("*");
  if (error) {
    toast((await w.gsraSendeGrund?.(error)) || sonst, "error");
    return false;
  }
  if (zeile.chat_id === lage().chatId) messenger().afterSend?.(data?.[0]);
  else messenger().eigeneNachricht?.(data?.[0]);
  return String(data?.[0]?.id ?? "gesendet");
}

/** Fenster mit Symbol, Überschrift und Kreuz; Esc und Klick daneben schließen nur das oberste */
export function fenster(titel: string, icon: string, klasse = "", beimSchliessen?: () => void): { box: HTMLElement; zu: () => void } {
  const overlay = el("div", "gsra-dialog-overlay"), box = el("div", `gsra-dialog gr-dialog ${klasse}`.trim());
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", titel);
  const kreuz = el("button", "gsra-dialog-close");
  kreuz.type = "button";
  kreuz.title = "Schließen";
  kreuz.append(symbol("fa-xmark"));
  const bild = el("div", "gsra-dialog-icon");
  bild.append(symbol(icon));
  box.append(kreuz, bild, el("h3", "gsra-dialog-title", titel));
  overlay.append(box);
  const taste = (e: KeyboardEvent) => { if (e.key === "Escape" && overlay === [...document.querySelectorAll(".gsra-dialog-overlay")].pop()) { e.stopPropagation(); zu(); } };
  const zu = () => {
    if (!overlay.isConnected) return;
    document.removeEventListener("keydown", taste, true);
    overlay.remove();
    beimSchliessen?.();
  };
  kreuz.addEventListener("click", zu);
  overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) zu(); });
  document.addEventListener("keydown", taste, true);
  document.body.append(overlay);
  return { box, zu };
}

export const knopf = (text: string, art: "primary" | "secondary", tun: () => void) => {
  const b = el("button", `gsra-dialog-btn ${art}`, text);
  b.type = "button";
  b.addEventListener("click", tun);
  return b;
};

/** Kleiner runder Knopf nur mit Symbol (Pfeile, Stift, Kreuz) */
export function kleinerKnopf(icon: string, titel: string, wovon: string, an: boolean, tun: () => void): HTMLButtonElement {
  const b = el("button", "wa-icon-btn");
  b.type = "button";
  b.title = titel;
  b.setAttribute("aria-label", wovon ? `${titel}: ${wovon}` : titel);
  b.disabled = !an;
  b.append(symbol(icon));
  b.addEventListener("click", tun);
  return b;
}

/** Schalter mit Erklärung; gesperrt, wenn man das Recht selbst nicht hat */
export function schalter(text: string, erklaert: string, an: boolean, moeglich: boolean, name: string): { zeile: HTMLElement; feld: HTMLInputElement } {
  const zeile = el("label", "gr-schalter"), feld = el("input"), t = el("span", "gr-schalter-text");
  feld.type = "checkbox";
  feld.name = name;
  feld.checked = an;
  feld.disabled = !moeglich;
  if (!moeglich) zeile.title = "Dieses Recht hast du selbst nicht.";
  t.append(el("strong", "", text));
  if (erklaert) t.append(el("small", "", erklaert));
  zeile.append(t, feld, el("span", "gr-regler"));
  return { zeile, feld };
}

/** Auswahlliste mit Überschrift und Erklärung */
export function auswahlFeld(titel: string, erklaert: string, werte: [string | number, string][], gewaehlt: string | number): { feld: HTMLElement; wahl: HTMLSelectElement } {
  const feld = el("label", "gr-feld"), wahl = el("select");
  for (const [wert, text] of werte) wahl.append(new Option(text, String(wert), false, String(wert) === String(gewaehlt)));
  feld.append(el("strong", "", titel));
  if (erklaert) feld.append(el("small", "", erklaert));
  feld.append(wahl);
  return { feld, wahl };
}

export function textFeld(platzhalter: string, hoechstens: number, wert = ""): HTMLInputElement {
  const f = el("input", "gsra-dialog-input");
  f.type = "text";
  f.maxLength = hoechstens;
  f.placeholder = platzhalter;
  f.setAttribute("aria-label", platzhalter);
  f.autocomplete = "off";
  f.value = wert;
  f.addEventListener("input", () => f.classList.remove("invalid"));
  return f;
}

/** „sonst“: Meldung, wenn der Browser das Kopieren nicht erlaubt, der eigentliche Schritt aber geklappt hat */
export async function kopieren(text: string, ok = "Link kopiert.", sonst = ""): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast(ok, "success");
  } catch {
    if (sonst) toast(sonst, "success");
    else toast("Kopieren nicht möglich – bitte den Link markieren und kopieren.", "error");
  }
}
