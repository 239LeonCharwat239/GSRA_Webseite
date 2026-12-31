// GSRA – ehrliche Verkäufer-Bewertungen (SQL 075, Wunsch 24.12.): Bewerten kann nur, wer zu genau diesem Inserat Kontakt hatte –
// nach einem bestätigten Kauf die ganze Abwicklung, sonst nur, ob der Verkäufer zuverlässig antwortet. Welche Regel gilt, entscheidet
// allein die Datenbank; hier wird nur gezeigt, was geht und ab wann. marktplatz.js, messenger.js, profil-karte.js, dashboard.js und
// bewertungen.js benutzen window.gsraMarkt. Fehlt SQL 075 noch, bleibt alles beim Alten. Texte landen nur über textContent auf der Seite.

export interface Stand {
  stand: "kauf" | "kontakt" | "keine_antwort" | "warten" | "abgelaufen" | "kein_kontakt";
  grund?: "antwort" | "gespraech"; ab?: string; bis?: string; still?: boolean;
  gekauft?: boolean; bestaetigt?: boolean; abgelehnt?: boolean;
  bewertung?: { rating: number; tags: string[]; comment: string | null; art?: string } | null;
}
export interface Zuverlaessigkeit { anfragen: number; beantwortet: number; minuten: number | null; gut: number; schlecht: number }
interface ChatInserat extends Stand {
  listing_id: string; title: string | null; price: number | null; status: string; image: string | null;
  rolle: "verkaeufer" | "kaeufer"; person: string; bewertet: boolean;
}
interface Bewertung {
  id: string | null; art: string; rating: number; tags: string[] | null; comment: string | null; monat: string;
  reply: string | null; reply_offen: boolean; von: string | null; inserat: string | null;
}
interface Interessent { user_id: string; username: string; zuletzt: string; gekauft: boolean; bestaetigt: boolean }
type Stufe = "ideal" | "in_ordnung" | "mangelhaft" | "schlecht";

const GUT: Record<string, [icon: string, text: string]> = {
  freundlich: ["fa-face-smile", "Freundlich"], zuverlaessig: ["fa-handshake", "Zuverlässig"],
  schnelle_antwort: ["fa-bolt", "Antwortet schnell"], wie_beschrieben: ["fa-circle-check", "Wie beschrieben"],
};
const SCHLECHT: Record<string, [icon: string, text: string]> = {
  nicht_geliefert: ["fa-truck", "Nicht geliefert"], nicht_wie_beschrieben: ["fa-box-open", "Nicht wie beschrieben"],
  meldet_sich_nicht: ["fa-comment-slash", "Meldet sich nicht mehr"], absprache_gebrochen: ["fa-handshake-slash", "Absprache nicht eingehalten"],
  preis_geaendert: ["fa-tags", "Preis nachträglich geändert"], unfreundlich: ["fa-face-frown", "Unfreundlich"],
  keine_antwort: ["fa-comment-slash", "Antwortet nicht"],
};
const STUFEN: [rating: number, stufe: Stufe, icon: string, text: string, kauf: string, kontakt: string][] = [
  [1, "ideal", "fa-star", "Ideal", "Alles bestens", "Antwortet immer"], [0, "in_ordnung", "fa-thumbs-up", "In Ordnung", "Hat gepasst", "Meistens"],
  [-1, "mangelhaft", "fa-triangle-exclamation", "Mangelhaft", "Mit Problemen", "Selten"], [-2, "schlecht", "fa-thumbs-down", "Schlecht", "Lief nicht gut", "Gar nicht"],
];

// ---------------------------------------------------------------------------------------------------------------------
// Reine Texte (geprüft in app/tests/app.test.ts)
// ---------------------------------------------------------------------------------------------------------------------

/** Antwortzeit in Worten, passend nach „meist innerhalb von …“ */
export function dauerText(minuten: number): string {
  const m = Math.max(0, minuten), stunden = Math.round(m / 60), tage = Math.round(m / 1440);
  if (m <= 10) return "wenigen Minuten";
  if (m < 55) return `etwa ${Math.round(m / 5) * 5} Minuten`;
  if (stunden <= 1) return "einer Stunde";
  if (stunden < 22) return `etwa ${stunden} Stunden`;
  return tage <= 1 ? "einem Tag" : `etwa ${tage} Tagen`;
}

/** „heute, 18:30 Uhr“, „morgen, 09:00 Uhr“, „Mo., 28.12., 14:00 Uhr“ */
export function abText(iso: string, jetzt = new Date()): string {
  const d = new Date(iso), tag = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const tage = Math.round((tag(d) - tag(jetzt)) / 864e5), uhr = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  return `${tage === 0 ? "heute" : tage === 1 ? "morgen" : d.toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" })}, ${uhr} Uhr`;
}

/** Was darf der Käufer gerade? knopf = Beschriftung oder leer, hinweis = kurzer Satz oder leer */
export function standText(s: Stand | null, jetzt = new Date()): { knopf: string; hinweis: string } {
  const schon = Boolean(s?.bewertung);
  if (s?.stand === "kauf") return { knopf: schon ? "Bewertung ändern" : "Kauf bewerten", hinweis: "" };
  if (s?.stand === "kontakt") return { knopf: schon ? "Bewertung ändern" : "Zuverlässigkeit bewerten", hinweis: "" };
  if (s?.stand === "keine_antwort") return schon ? { knopf: "", hinweis: "Du hast gemeldet, dass der Verkäufer nicht antwortet." } : { knopf: "Antwortet nicht", hinweis: "" };
  if (s?.stand === "warten" && s.ab) {
    return { knopf: "", hinweis: s.grund === "antwort" ? `Der Verkäufer hat noch Zeit zu antworten – bis ${abText(s.ab, jetzt)}.` : `Bewerten kannst du ab ${abText(s.ab, jetzt)}.` };
  }
  return { knopf: "", hinweis: "" };
}

/** Zuverlässigkeit in einem Satz. Unter drei Anfragen keine Aussage – alles andere wäre Zufall */
export function zuverlaessigkeitVon(z?: Zuverlaessigkeit | null): { stufe: Stufe | ""; kurz: string; lang: string } {
  const n = Number(z?.anfragen) || 0;
  if (!z || n < 3) return { stufe: "", kurz: "", lang: "" };
  const anteil = z.beantwortet / n, stimmen = z.gut + z.schlecht, boese = stimmen >= 3 ? z.schlecht / stimmen : 0;
  const stufe: Stufe = anteil >= 0.85 && boese <= 0.2 ? "ideal" : anteil >= 0.6 && boese <= 0.5 ? "in_ordnung" : "mangelhaft";
  const kurz = stufe === "ideal" ? "Antwortet zuverlässig" : anteil < 0.6 ? "Antwortet selten" : stufe === "in_ordnung" ? "Antwortet meistens" : "Oft unzuverlässig";
  return { stufe, kurz, lang: `Beantwortet ${z.beantwortet} von ${n} Anfragen${z.beantwortet && z.minuten !== null ? `, meist innerhalb von ${dauerText(Number(z.minuten))}` : ""}` };
}

/** Welche Gründe stehen zur Wahl? Dieselben Regeln prüft die Datenbank (rate_seller) */
export function gruende(s: Stand, rating: number): string[] {
  const kauf = s.stand === "kauf";
  if (rating >= 0) return Object.keys(GUT).filter((k) => kauf || k !== "wie_beschrieben");
  return Object.keys(SCHLECHT).filter((k) => k !== "keine_antwort" && (kauf ? k !== "meldet_sich_nicht" : k === "meldet_sich_nicht" ? s.still === true : !/^nicht_/.test(k)));
}

// ---------------------------------------------------------------------------------------------------------------------
// Bausteine
// ---------------------------------------------------------------------------------------------------------------------
const w = (typeof window === "undefined" ? {} : window) as any;
const db = () => w.supabaseClient || w.supabase;
const toast = (t: string, art: "success" | "error" | "info" = "info") => { if (typeof w.showToast === "function") w.showToast(t, art); };
const fehlt = (e: any) => /could not find the function|schema cache/i.test(e?.message || "");
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text = ""): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text) e.textContent = text;
  return e;
};
const symbol = (name: string) => el("i", `fa-solid ${name}`);
const knopf = (klasse: string, icon: string, text: string, tun: () => void) => {
  const b = el("button", klasse);
  b.type = "button";
  b.append(symbol(icon), ` ${text}`);
  b.addEventListener("click", tun);
  return b;
};
const chip = (rating: number) => {
  const s = STUFEN.find((x) => x[0] === rating) ?? STUFEN[1], c = el("span", `rep-chip ${s[1]}`);
  c.append(symbol(s[2]), ` ${s[3]}`);
  return c;
};
/** kein Ergebnis = SQL 075 fehlt noch bzw. nicht erreichbar */
async function lesen<T>(name: string, werte: Record<string, unknown>): Promise<T | null> {
  const { data, error } = await db().rpc(name, werte).then((r: any) => r, (e: any) => ({ data: null, error: e }));
  return error ? null : (data as T);
}
async function rufen(name: string, werte: Record<string, unknown>, ok = ""): Promise<boolean> {
  const { error } = await db().rpc(name, werte).then((r: any) => r, (e: any) => ({ error: e }));
  if (error) { toast(fehlt(error) ? "Das ist gleich verfügbar (Datenbank wird aktualisiert)." : error.message, "error"); return false; }
  if (ok) toast(ok, "success");
  return true;
}

/** Dialog-Gerüst: Escape, Klick daneben und Kreuz schließen; „fertig“ läuft genau einmal */
function fenster(titel: string, icon: string, unter: string, zuEnde: () => void): { box: HTMLElement; zu: () => void } {
  const huelle = el("div", "gsra-dialog-overlay"), box = el("div", "gsra-dialog rate-dialog"), kreuz = el("button", "gsra-dialog-close"), bild = el("div", "gsra-dialog-icon");
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", titel);
  kreuz.type = "button";
  kreuz.title = "Schließen";
  kreuz.append(symbol("fa-xmark"));
  bild.append(symbol(icon));
  box.append(kreuz, bild, el("h3", "gsra-dialog-title", titel));
  if (unter) box.append(el("p", "rate-sub", unter));
  huelle.append(box);
  const taste = (e: KeyboardEvent) => { if (e.key === "Escape" && huelle === [...document.querySelectorAll(".gsra-dialog-overlay")].pop()) { e.preventDefault(); e.stopPropagation(); zu(); } };
  let offen = true;
  const zu = () => { if (!offen) return; offen = false; document.removeEventListener("keydown", taste, true); huelle.remove(); zuEnde(); };
  kreuz.addEventListener("click", zu);
  huelle.addEventListener("mousedown", (e) => { if (e.target === huelle) zu(); });
  document.addEventListener("keydown", taste, true);
  document.body.append(huelle);
  return { box, zu };
}

// ---------------------------------------------------------------------------------------------------------------------
// Bewerten
// ---------------------------------------------------------------------------------------------------------------------
type Eingabe = { rating: number; tags: string[]; comment: string } | { weg: true } | null;

function bewertungsDialog(s: Stand, verkaeufer: string, titel: string): Promise<Eingabe> {
  return new Promise((antwort) => {
    const kauf = s.stand === "kauf", alt = s.bewertung ?? null;
    let ergebnis: Eingabe = null, rating: number | null = alt ? Number(alt.rating) : null;
    const gewaehlt = new Set(alt?.tags ?? []);
    const { box, zu } = fenster(kauf ? "Kauf bewerten" : "Zuverlässigkeit bewerten", "fa-star", [verkaeufer, titel].filter(Boolean).join(" · "), () => antwort(ergebnis));
    if (!kauf) box.append(el("p", "mb-erklaerung", "Ohne Kauf zählt nur, wie zuverlässig der Verkäufer antwortet und Absprachen einhält."));

    const stufen = el("div", "rate-levels");
    stufen.setAttribute("role", "radiogroup");
    stufen.setAttribute("aria-label", kauf ? "Zufriedenheit" : "Zuverlässigkeit");
    const knoepfe = STUFEN.map(([wert, stufe, icon, text, beiKauf, beiKontakt]) => {
      const b = el("button", `rate-level ${stufe}`);
      b.type = "button";
      b.setAttribute("role", "radio");
      b.append(symbol(icon), el("strong", "", text), el("small", "", kauf ? beiKauf : beiKontakt));
      b.addEventListener("click", () => { rating = wert; zeigen(); });
      return [wert, b] as const;
    });
    stufen.append(...knoepfe.map((k) => k[1]));

    const frage = el("div", "rate-label"), wahl = el("div", "rate-tags");
    const kommentar = el("textarea", "gsra-dialog-input rate-comment");
    kommentar.rows = 3;
    kommentar.maxLength = 500;
    kommentar.placeholder = "z. B. Schnelle Übergabe, alles wie beschrieben.";
    kommentar.value = alt?.comment ?? "";
    kommentar.setAttribute("aria-label", "Kommentar");
    const kopf = el("div", "rate-label", "Kommentar ");
    kopf.append(el("small", "", "(freiwillig, öffentlich ohne deinen Namen)"));

    const senden = el("button", "gsra-dialog-btn primary", alt ? "Bewertung ändern" : "Bewertung abgeben"), abbrechen = el("button", "gsra-dialog-btn secondary", "Abbrechen"), reihe = el("div", "gsra-dialog-actions");
    senden.type = abbrechen.type = "button";
    abbrechen.addEventListener("click", zu);
    senden.addEventListener("click", () => {
      if (rating === null) return;
      const erlaubt = gruende(s, rating);
      ergebnis = { rating, tags: [...gewaehlt].filter((t) => erlaubt.includes(t)), comment: kauf ? kommentar.value.trim() : "" };
      zu();
    });
    reihe.append(abbrechen, senden);
    box.append(stufen, frage, wahl);
    if (kauf) box.append(kopf, kommentar);
    box.append(reihe);
    if (alt) box.append(knopf("rate-remove", "fa-trash", "Meine Bewertung löschen", () => { ergebnis = { weg: true }; zu(); }));

    const zeigen = () => {
      for (const [wert, b] of knoepfe) { b.classList.toggle("active", wert === rating); b.setAttribute("aria-checked", String(wert === rating)); }
      const schlecht = rating !== null && rating < 0, moeglich = rating === null ? [] : gruende(s, rating);
      frage.hidden = wahl.hidden = !moeglich.length;
      frage.textContent = schlecht ? "Was war das Problem? " : "Was trifft zu? ";
      frage.append(el("small", "", schlecht ? "(bitte mindestens einen Grund)" : "(freiwillig)"));
      wahl.replaceChildren(...moeglich.map((t) => {
        const [icon, text] = (schlecht ? SCHLECHT : GUT)[t], b = knopf(`rate-tag-btn${gewaehlt.has(t) ? " active" : ""}`, icon, text, () => {
          if (gewaehlt.has(t)) gewaehlt.delete(t); else gewaehlt.add(t);
          b.classList.toggle("active", gewaehlt.has(t));
          b.setAttribute("aria-pressed", String(gewaehlt.has(t)));
          pruefen();
        });
        b.setAttribute("aria-pressed", String(gewaehlt.has(t)));
        return b;
      }));
      pruefen();
    };
    // schlecht bewerten geht nur mit Grund – das schützt den Verkäufer vor grundlosen Bewertungen
    const pruefen = () => { senden.disabled = rating === null || (rating < 0 && !gruende(s, rating).some((t) => gewaehlt.has(t))); };
    zeigen();
    (knoepfe.find((k) => k[0] === rating) ?? knoepfe[0])[1].focus();
  });
}

/** Bewerten nach den Regeln der Datenbank. true = gespeichert, geändert oder gelöscht */
async function bewerten(listingId: string, titel: string, verkaeufer: string): Promise<boolean> {
  const s = await lesen<Stand>("markt_stand", { _listing_id: listingId });
  if (!s) { toast("Der Stand konnte nicht geladen werden. Bitte versuche es gleich noch einmal.", "error"); return false; }
  if (s.stand === "keine_antwort") {
    const ja = await w.showDialog({
      icon: "fa-comment-slash", title: "Antwortet nicht?", confirmText: "Eintragen", cancelText: "Abbrechen",
      message: "Das zählt in die Zuverlässigkeit dieses Verkäufers. Kommt doch noch eine Antwort, verschwindet der Eintrag von selbst.",
    });
    return Boolean(ja) && rufen("rate_seller", { _listing_id: listingId, _rating: -1, _tags: ["keine_antwort"], _comment: null }, "Danke, das ist eingetragen.");
  }
  if (s.stand !== "kauf" && s.stand !== "kontakt") { toast(standText(s).hinweis || "Bewerten kannst du, sobald ihr euch zu diesem Inserat geschrieben habt."); return false; }
  const e = await bewertungsDialog(s, verkaeufer, titel);
  if (!e) return false;
  if ("weg" in e) {
    const { data: { session } } = await db().auth.getSession();
    const { error } = await db().from("seller_ratings").delete().eq("listing_id", listingId).eq("rater_id", session?.user?.id);
    toast(error ? error.message : "Deine Bewertung wurde gelöscht.", error ? "error" : "success");
    return !error;
  }
  return rufen("rate_seller", { _listing_id: listingId, _rating: e.rating, _tags: e.tags, _comment: e.comment || null }, s.bewertung ? "Deine Bewertung wurde geändert." : "Danke für deine Bewertung!");
}

/** Detailansicht im Marktplatz: Knopf oder Hinweis für den Käufer. „alt“ = SQL 075 fehlt, die Seite benutzt den bisherigen Weg */
async function detail(ziel: HTMLElement, listingId: string, titel: string, name: () => string, danach: () => void): Promise<"alt" | "neu"> {
  ziel.replaceChildren();
  ziel.hidden = true;
  ziel.dataset.inserat = listingId;
  const s = await lesen<Stand>("markt_stand", { _listing_id: listingId });
  if (!s?.stand) return "alt";
  if (ziel.dataset.inserat !== listingId) return "neu"; // inzwischen ist ein anderes Inserat offen
  const neu = async () => { if (ziel.dataset.inserat !== listingId) return; danach(); await detail(ziel, listingId, titel, name, danach); };
  const { knopf: text, hinweis } = standText(s);
  if (text) ziel.append(knopf("mk-detail-link", s.stand === "keine_antwort" ? "fa-comment-slash" : "fa-star", text, async () => { if (await bewerten(listingId, titel, name())) await neu(); }));
  if (!s.gekauft && (s.stand === "kontakt" || (s.stand === "warten" && s.grund === "gespraech"))) {
    ziel.append(knopf("mk-detail-link", "fa-bag-shopping", "Ich habe es gekauft", async () => { if (await gekauft(listingId)) await neu(); }));
  }
  const mehr = kaufHinweis(s) || hinweis;
  if (mehr) ziel.append(el("small", "mb-hinweis", mehr));
  ziel.hidden = !ziel.childElementCount;
  return "neu";
}
const kaufHinweis = (s: Stand) => (s.bestaetigt || !s.gekauft ? "" : s.abgelehnt ? "Der Verkäufer hat den Kauf nicht bestätigt." : "Der Verkäufer muss den Kauf noch bestätigen.");
const gekauft = (listingId: string) => rufen("markt_gekauft", { _listing_id: listingId }, "Danke! Sobald der Verkäufer den Kauf bestätigt, kannst du ihn bewerten.");

// ---------------------------------------------------------------------------------------------------------------------
// Verkaufen: an wen? Nur so kann der Käufer den Kauf danach bewerten
// ---------------------------------------------------------------------------------------------------------------------
async function verkaufen(listingId: string): Promise<"ja" | "nein" | "alt"> {
  const leute = await lesen<Interessent[]>("markt_interessenten", { _listing_id: listingId });
  if (!Array.isArray(leute)) return "alt";
  const hinweis = "Das Angebot verschwindet sofort aus der Übersicht und der Suche. Du kannst es jederzeit wieder anbieten.";
  if (!leute.length) {
    const ja = await w.showDialog({ icon: "fa-circle-check", title: "Als verkauft markieren?", message: hinweis, confirmText: "Verkauft", cancelText: "Abbrechen" });
    return ja && await rufen("markt_verkauft", { _listing_id: listingId, _buyer: null }, "Glückwunsch zum Verkauf!") ? "ja" : "nein";
  }
  const wahl = await new Promise<Interessent | "andere" | null>((antwort) => {
    let ergebnis: Interessent | "andere" | null = null;
    const { box, zu } = fenster("An wen verkauft?", "fa-circle-check", "", () => antwort(ergebnis));
    box.append(el("p", "mb-erklaerung", "Diese Person kann den Kauf danach bewerten – das hilft dir bei den nächsten Verkäufen."));
    const liste = el("div", "mb-leute");
    for (const p of leute) {
      const b = el("button", "mb-person"), text = el("span", "mb-person-text");
      b.type = "button";
      text.append(el("strong", "", p.username), el("small", "", p.bestaetigt ? "Verkauf schon bestätigt" : p.gekauft ? "Sagt: gekauft" : `Zuletzt geschrieben am ${new Date(p.zuletzt).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })}`));
      b.append(symbol(p.gekauft ? "fa-bag-shopping" : "fa-user"), text, symbol("fa-chevron-right"));
      b.addEventListener("click", () => { ergebnis = p; zu(); });
      liste.append(b);
    }
    const andere = knopf("gsra-dialog-btn secondary", "fa-arrow-up-right-from-square", "An jemand anderen", () => { ergebnis = "andere"; zu(); }), reihe = el("div", "gsra-dialog-actions");
    reihe.append(andere);
    box.append(liste, reihe, el("p", "mb-fuss", hinweis));
    (liste.firstElementChild as HTMLElement | null)?.focus();
  });
  if (!wahl) return "nein";
  const an = wahl === "andere" ? null : wahl;
  return await rufen("markt_verkauft", { _listing_id: listingId, _buyer: an?.user_id ?? null }, an ? `Glückwunsch! ${an.username} kann den Kauf jetzt bewerten.` : "Glückwunsch zum Verkauf!") ? "ja" : "nein";
}

// ---------------------------------------------------------------------------------------------------------------------
// Leiste im Chat: um welches Inserat geht es, und was ist als Nächstes zu tun?
// ---------------------------------------------------------------------------------------------------------------------
let leisteChat = "", leisteName = "", leisteOffen = false, leisteUhr = 0;

const leisteLeeren = () => {
  leisteChat = "";
  window.clearTimeout(leisteUhr);
  const ziel = document.getElementById("marktLeiste");
  if (ziel) { ziel.hidden = true; ziel.replaceChildren(); }
};

async function leiste(chatId: string, name = leisteName): Promise<void> {
  const ziel = document.getElementById("marktLeiste");
  if (!ziel || !chatId) return;
  if (leisteChat !== chatId) { leisteLeeren(); leisteOffen = false; }
  leisteChat = chatId;
  leisteName = name;
  const liste = await lesen<ChatInserat[]>("markt_chat", { _chat_id: chatId });
  if (leisteChat !== chatId) return; // inzwischen ist ein anderer Chat offen
  if (!Array.isArray(liste) || !liste.length) { ziel.hidden = true; ziel.replaceChildren(); return; }
  // Offene Rückfrage an den Verkäufer („Stimmt das?“) steht immer oben, sonst das neueste Inserat
  const frage = (i: ChatInserat) => Number(i.rolle === "verkaeufer" && Boolean(i.gekauft) && !i.bestaetigt && !i.abgelehnt);
  const zeilen = liste.sort((a, b) => frage(b) - frage(a)).map((i) => leisteZeile(i, chatId));
  zeilen.slice(1).forEach((z) => { z.hidden = !leisteOffen; });
  if (zeilen.length > 1) {
    const mehr = el("button", "ml-mehr");
    mehr.type = "button";
    const zeigen = () => {
      mehr.replaceChildren(symbol(leisteOffen ? "fa-chevron-up" : "fa-chevron-down"));
      mehr.title = leisteOffen ? "Weitere Inserate einklappen" : `${zeilen.length - 1} ${zeilen.length === 2 ? "weiteres Inserat" : "weitere Inserate"} in diesem Chat`;
      mehr.setAttribute("aria-expanded", String(leisteOffen));
      zeilen.slice(1).forEach((z) => { z.hidden = !leisteOffen; });
    };
    mehr.addEventListener("click", () => { leisteOffen = !leisteOffen; zeigen(); });
    zeigen();
    zeilen[0].append(mehr);
  }
  ziel.replaceChildren(...zeilen);
  ziel.hidden = false;
}
/** Neue Nachricht im offenen Chat: Fristen und Knöpfe können sich geändert haben (gebündelt, höchstens einmal je Sekunde) */
const leisteAuffrischen = (chatId: string) => {
  if (chatId !== leisteChat) return;
  window.clearTimeout(leisteUhr);
  leisteUhr = window.setTimeout(() => { if (chatId === leisteChat) void leiste(chatId); }, 1000);
};

function leisteZeile(i: ChatInserat, chatId: string): HTMLElement {
  const zeile = el("div", "ml-zeile"), link = el("a", "ml-inserat"), bild = el("span", "ml-bild"), text = el("span", "ml-text"), rechts = el("div", "ml-knoepfe");
  const titel = i.title || "Inserat", neu = async (ok: boolean) => { if (ok && leisteChat === chatId) await leiste(chatId); }; // inzwischen ein anderer Chat: dessen Leiste stehen lassen
  if (/^(https:\/\/|\/)/i.test(i.image || "")) {
    const img = el("img");
    img.src = typeof w.gsraVorschau === "function" ? w.gsraVorschau(i.image) : i.image;
    img.alt = "";
    bild.append(img);
  } else bild.append(symbol("fa-tag"));
  const preis = i.price === null || i.price === undefined ? "" : `${Number(i.price).toLocaleString("de-DE", { minimumFractionDigits: Number(i.price) % 1 ? 2 : 0, maximumFractionDigits: 2 })} €`;
  const zustand = i.bestaetigt ? "Verkauft" : i.status === "verkauft" ? "Verkauft" : i.status === "reserviert" ? "Reserviert" : i.status === "weg" ? "Nicht mehr online" : "";
  text.append(el("strong", "", titel), el("small", "", [preis, zustand].filter(Boolean).join(" · ")));
  link.append(bild, text);
  if (i.status !== "weg") { link.href = `marktplatz.html?inserat=${encodeURIComponent(i.listing_id)}`; link.title = "Inserat ansehen"; }
  zeile.append(link, rechts);

  if (i.rolle === "verkaeufer") {
    if (i.bestaetigt) return zeile;
    if (i.gekauft && !i.abgelehnt) {
      zeile.classList.add("ml-frage");
      text.lastElementChild!.textContent = `${leisteName || "Die Person"} sagt: gekauft. Stimmt das?`;
      rechts.append(
        knopf("ml-knopf ml-wichtig", "fa-check", "Ja, verkauft", async () => neu(await rufen("markt_verkauft", { _listing_id: i.listing_id, _buyer: i.person }, "Glückwunsch zum Verkauf!"))),
        knopf("ml-knopf", "fa-xmark", "Nein", async () => {
          const ja = await w.showDialog({ icon: "fa-circle-question", title: "Kein Verkauf?", message: "Dann bleibt das Angebot online, und der Kauf wird nicht bewertet.", confirmText: "Nicht verkauft", cancelText: "Abbrechen" });
          if (ja) await neu(await rufen("markt_nicht_verkauft", { _listing_id: i.listing_id, _buyer: i.person }));
        }));
    } else if (i.status !== "weg") {
      rechts.append(knopf("ml-knopf", "fa-circle-check", "Verkauft", async () => {
        const ja = await w.showDialog({ icon: "fa-circle-check", title: "An diese Person verkauft?", message: `${leisteName || "Die Person"} kann den Kauf danach bewerten. Das Angebot verschwindet aus dem Marktplatz.`, confirmText: "Ja, verkauft", cancelText: "Abbrechen" });
        if (ja) await neu(await rufen("markt_verkauft", { _listing_id: i.listing_id, _buyer: i.person }, "Glückwunsch zum Verkauf!"));
      }));
    }
    return zeile;
  }

  const s: Stand = { ...i, bewertung: i.bewertet ? { rating: 0, tags: [], comment: null } : null }, { knopf: was, hinweis } = standText(s);
  if (was) {
    // nach dem Kauf ist die Bewertung der nächste Schritt; sonst bleibt sie im Hintergrund
    const b = knopf(`ml-knopf${i.stand === "kauf" && !i.bewertet ? " ml-wichtig" : ""}`, i.stand === "keine_antwort" ? "fa-comment-slash" : "fa-star", i.bewertet ? "Bewertet" : i.stand === "kauf" ? "Kauf bewerten" : i.stand === "kontakt" ? "Bewerten" : was,
      async () => neu(await bewerten(i.listing_id, titel, leisteName)));
    if (i.bewertet) b.title = "Bewertung ansehen oder ändern";
    rechts.append(b);
  }
  if (!i.gekauft && (i.stand === "kontakt" || (i.stand === "warten" && i.grund === "gespraech"))) rechts.prepend(knopf("ml-knopf", "fa-bag-shopping", "Gekauft", async () => neu(await gekauft(i.listing_id))));
  const mehr = kaufHinweis(s) || hinweis;
  if (mehr) text.lastElementChild!.textContent = mehr;
  return zeile;
}

// ---------------------------------------------------------------------------------------------------------------------
// Bewertungen lesen, darauf antworten, melden
// ---------------------------------------------------------------------------------------------------------------------
async function bewertungen(ziel: HTMLElement | null, userId: string, eigene = false): Promise<void> {
  if (!ziel || !userId) return;
  ziel.dataset.von = userId;
  const liste = await lesen<Bewertung[]>("seller_reviews", { _user: userId, _limit: eigene ? 20 : 5 });
  if (ziel.dataset.von !== userId) return; // inzwischen ein anderes Profil
  if (!Array.isArray(liste) || !liste.length) { ziel.replaceChildren(); return; }
  const box = el("div", "rep-box mb-liste"), titel = el("div", "rep-title");
  titel.append(symbol("fa-tags"), eigene ? " Bewertungen zu deinen Verkäufen" : " Aus bestätigten Käufen");
  box.append(titel);
  for (const b of liste) box.append(eintrag(b, eigene, () => bewertungen(ziel, userId, eigene)));
  ziel.replaceChildren(box);
}

function eintrag(b: Bewertung, eigene: boolean, neu: () => void): HTMLElement {
  const z = el("div", "mb-eintrag"), kopf = el("div", "mb-kopf"), wann = new Date(b.monat).toLocaleDateString("de-DE", { month: "long", year: "numeric" });
  kopf.append(chip(b.rating), el("small", "", [eigene ? b.von : "Käufer", eigene ? b.inserat : "", wann, eigene && b.art !== "kauf" ? "ohne Kauf, nur Zuverlässigkeit" : ""].filter(Boolean).join(" · ")));
  z.append(kopf);
  const tags = (b.tags ?? []).map((t) => (GUT[t] ?? SCHLECHT[t])?.[1]).filter(Boolean);
  if (tags.length) z.append(el("small", "mb-tags", tags.join(" · ")));
  if (b.comment) z.append(el("p", "", `„${b.comment}“`));
  if (b.reply) { const a = el("p", "mb-antwort"); a.append(el("b", "", "Antwort des Verkäufers: "), b.reply); z.append(a); }
  if (eigene && b.id) {
    const reihe = el("div", "mb-aktionen"), id = b.id;
    if (b.reply_offen) reihe.append(knopf("mb-aktion", "fa-reply", b.reply ? "Neu antworten" : "Antworten", async () => {
      const text = await w.showDialog({ icon: "fa-reply", title: "Öffentlich antworten", message: "Du kannst einmal antworten. Alle sehen deine Antwort unter der Bewertung.", input: { placeholder: "z. B. Danke für den netten Kontakt!", maxLength: 300, multiline: true }, confirmText: "Antworten", cancelText: "Abbrechen" });
      if (text && await rufen("markt_antwort", { _rating_id: id, _text: text }, "Deine Antwort ist jetzt sichtbar.")) neu();
    }));
    if (b.rating < 0 || b.comment) reihe.append(knopf("mb-aktion", "fa-flag", "Melden", () => melden(id)));
    if (reihe.childElementCount) z.append(reihe);
  }
  return z;
}

async function melden(id: string): Promise<void> {
  const gruende = ["Die Angaben stimmen nicht", "Beleidigend oder unangemessen", "Ich wurde damit unter Druck gesetzt", "Verwechslung", "Sonstiges"];
  const grund = await w.showDialog({ icon: "fa-flag", title: "Bewertung melden", message: "Was stimmt nicht? Das GSRA-Team liest den Fall und entfernt unfaire Bewertungen.", choices: gruende.map((g) => ({ value: g, text: g })), cancelText: "Abbrechen" });
  if (!grund) return;
  const mehr = await w.showDialog({ icon: "fa-flag", title: "Was ist passiert?", message: "Beschreib es kurz, dann kann das Team schneller entscheiden.", input: { placeholder: "z. B. Das Paket ist laut Sendungsnummer angekommen", maxLength: 500, multiline: true }, confirmText: "Melden", cancelText: "Abbrechen" });
  if (mehr) await rufen("markt_bewertung_melden", { _rating_id: id, _reason: grund, _details: mehr }, "Danke! Das GSRA-Team prüft die Bewertung.");
}

if (typeof document !== "undefined") {
  w.gsraMarkt = {
    detail, verkaufen, leiste, leisteAuffrischen, leisteLeeren, bewertungen, zuverlaessigkeitVon,
    grundText: (t: string) => (GUT[t] ?? SCHLECHT[t])?.[1] ?? "", stufenText: (rating: number) => STUFEN.find((s) => s[0] === Number(rating))?.[3] ?? "",
  };
  // Der Messenger kann den Chat schon geöffnet haben, bevor dieses Modul geladen war
  document.dispatchEvent(new CustomEvent("gsra-markt-bereit"));
}
