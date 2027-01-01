// Rollen und Rechte in Gruppen und Foren (SQL 073, Wunsch 23.12.): eigene Rollen mit Farbe und einzelnen Rechten,
// stummschalten, sperren, Langsam-Modus und Regeln. Jedes Recht prüft die Datenbank; hier wird nur angezeigt, was geht.
// messenger.js benutzt window.gsraGruppen. Fehlt SQL 073 noch, bleibt alles beim Alten (Gruppenadmin / Mitglied).

import { el, fehlt, fenster, knopf, RECHTE, rufen, schalter, symbol, toast, db, w, zeit, type Recht } from "./gruppen-fenster";
import { einladenFenster, einladungenSeite, einladungZeigen, kanaeleSeite, protokollSeite, type SeitenZugang } from "./gruppen-seiten";
import { MITMACHEN, rollenSeite, rollenVergeben, schutzSeite, selbstWaehlen, spitznameFenster, type Rolle, type Zugang } from "./gruppen-rollen";
import type { Kanal } from "./kanaele";

interface MitgliedStand { rang: number; stumm_bis: string | null; rollen: string[]; /** Ende von Rollen auf Zeit */ bis?: Record<string, string> }
interface Stand {
  rang: number; rechte: Recht[]; stumm_bis: string | null; mitglied_rechte: Recht[]; langsam: number;
  regeln: string | null; regeln_offen: boolean; rollen: Rolle[]; mitglieder: Record<string, MitgliedStand>;
  gesperrt: { user_id: string; username: string | null; seit: string }[] | null;
  /** erst mit SQL 079 dabei; null = die Gruppe hat keine Kanäle */
  kanaele?: Kanal[] | null;
  /** erst mit SQL 091 dabei */
  links_warten?: number; wortfilter?: string[] | null; spitznamen?: Record<string, string>;
}
interface Chat { id: string; title: string; user1_id: string }
interface Mitglied { user_id: string; username: string; role: string }
interface Menuepunkt { icon: string; text: string; danger?: boolean; handler: () => void }

const STUMM: [number, string][] = [[5, "5 Minuten"], [60, "1 Stunde"], [1440, "1 Tag"], [10080, "7 Tage"], [40320, "28 Tage"]];
const ADMIN_RANG = 100000;

let stand: Stand | null = null;
let standChat = "", gefragt = "";

/** Kennt die Datenbank schon Kanäle, Einladungen und das Protokoll? */
const kann079 = () => Boolean(stand && "kanaele" in stand);
/** … und die Rollen mit 21 Rechten, Spitznamen und Schutz? */
const kann091 = () => Boolean(stand && "links_warten" in stand);

async function laden(chatId: string): Promise<Stand | null> {
  gefragt = chatId;
  const { data, error } = await db().rpc("group_state", { _chat: chatId });
  if (gefragt !== chatId) return null; // inzwischen ist eine andere Gruppe offen: Ihre Rechte nicht überschreiben
  if (error && standChat === chatId && !fehlt(error)) return stand; // kurz kein Netz: Die bekannten Rechte gelten weiter
  stand = error || !data || !Array.isArray(data.rechte) ? null : (data as Stand);
  standChat = stand ? chatId : "";
  return stand;
}
const leeren = () => { gefragt = ""; stand = null; standChat = ""; };

/** „sonst“ gilt, solange die Datenbank die neuen Rechte noch nicht kennt */
const darf = (recht: Recht, sonst: boolean) => (stand ? stand.rechte.includes(recht) : sonst);
const rangVon = (id: string) => stand?.mitglieder[id]?.rang ?? 0;
const ueber = (id: string) => Boolean(stand && stand.rang > rangVon(id));
/** Rollen einer Person, höchste zuerst */
const rollenVon = (id: string) => (stand?.rollen ?? []).filter((r) => stand?.mitglieder[id]?.rollen.includes(r.id));
/** Name nur in dieser Gruppe, "" = der echte Name gilt */
const spitzname = (id: string): string => stand?.spitznamen?.[id] ?? "";
/** Mitgliederliste in Abschnitte teilen: Rollen mit eigenem Abschnitt zuerst, dann alle übrigen */
function abschnitte<T extends { user_id: string }>(mitglieder: T[]): { titel: string; farbe: string; leute: T[] }[] {
  const rollen = (stand?.rollen ?? []).filter((r) => r.getrennt), rest: T[] = [], je = new Map<string, T[]>();
  for (const m of mitglieder) { const r = rollen.find((x) => stand?.mitglieder[m.user_id]?.rollen.includes(x.id)); if (r) je.set(r.id, [...(je.get(r.id) ?? []), m]); else rest.push(m); }
  const teile = rollen.filter((r) => je.has(r.id)).map((r) => ({ titel: r.name, farbe: r.color, leute: je.get(r.id)! }));
  return rest.length ? [...teile, { titel: teile.length ? "Mitglieder" : "", farbe: "", leute: rest }] : teile;
}
/** Zeilen in der Gruppeninfo für jedes Mitglied: eigener Name und Rollen zum Selbstwählen */
function fuerMich(chat: Chat, nachher: () => Promise<void>): { icon: string; text: string; handler: () => void }[] {
  const ich = String(w.gsraMessenger?.context?.().userId ?? ""), zeilen: { icon: string; text: string; handler: () => void }[] = [];
  if (!kann091() || !stand) return zeilen;
  if (stand.rollen.some((r) => r.selbst)) zeilen.push({ icon: "fa-tags", text: "Meine Rollen", handler: () => selbstWaehlen(chat, stand!.rollen, stand!.mitglieder[ich]?.rollen ?? [], nachher) });
  if (darf("spitzname", false)) zeilen.push({ icon: "fa-signature", text: spitzname(ich) ? `Mein Name hier: ${spitzname(ich)}` : "Mein Name in dieser Gruppe", handler: () => void spitznameFenster(chat, { user_id: ich, username: String(w.gsraMessenger?.name?.(ich) ?? "Fahrer") }, spitzname(ich), true, nachher) });
  return zeilen;
}
/** Rollen, die man mit @ erwähnen kann (wer „Alle erwähnen“ hat, jede) */
const erwaehnbare = () => (stand?.rollen ?? []).filter((r) => r.erwaehnbar || darf("alle", false));
const rolleName = (id: string) => stand?.rollen.find((r) => r.id === id);
const meineRollen = (): string[] => stand?.mitglieder[String(w.gsraMessenger?.context?.().userId ?? "")]?.rollen ?? [];
const farbeVon = (id: string) => rollenVon(id)[0]?.color ?? "";

/** Kleine farbige Schilder neben dem Namen in der Mitgliederliste */
function schilder(id: string): HTMLElement | null {
  const rollen = rollenVon(id), stumm = stand?.mitglieder[id]?.stumm_bis;
  if (!rollen.length && !stumm) return null;
  const box = el("div", "gr-schilder");
  for (const r of rollen.slice(0, 3)) {
    const s = el("span", "gr-schild", r.name);
    s.style.setProperty("--rolle", r.color);
    box.append(s);
  }
  if (rollen.length > 3) box.append(el("span", "gr-schild", `+${rollen.length - 3}`));
  if (stumm) {
    const s = el("span", "gr-schild gr-stumm", " stumm");
    s.prepend(symbol("fa-volume-xmark"));
    s.title = `Stummgeschaltet bis ${zeit(stumm)}`;
    box.append(s);
  }
  return box;
}

// ---------------------------------------------------------------------------------------------------------------------
// „Rollen und Einstellungen“
// ---------------------------------------------------------------------------------------------------------------------
type Seite = "allgemein" | "schutz" | "kanaele" | "rollen" | "einladungen" | "protokoll" | "gesperrt";
const seitenListe = (): [Seite, string, boolean][] => [
  ["allgemein", "Allgemein", darf("gruppe", false)],
  ["schutz", "Schutz", kann091() && darf("gruppe", false)],
  ["kanaele", "Kanäle", kann079() && darf("kanaele", false)],
  ["rollen", "Rollen", darf("rollen", false)],
  ["einladungen", "Einladungen", kann079() && darf("einladen", false)],
  ["protokoll", "Protokoll", kann079() && (kann091() ? darf("protokoll", false) : (["loeschen", "stumm", "entfernen", "gruppe", "rollen", "kanaele"] as Recht[]).some((r) => darf(r, false)))],
  ["gesperrt", "Gesperrt", darf("entfernen", false)],
];
/** Gibt es hier etwas zu verwalten? Einladen allein steht schon in der Mitgliederliste */
const verwaltet = () => Boolean(stand) && seitenListe().some(([k, , da]) => da && k !== "einladungen");

/** „nachher“ lädt den Stand der Gruppe neu (messenger.js) */
function einstellungenOeffnen(chat: Chat, mitglieder: () => Mitglied[], nachher: () => Promise<void>, start?: Seite | "neu"): void {
  if (!stand) return toast("Rollen und Rechte sind gleich verfügbar (Datenbank wird aktualisiert).", "info");
  const { box } = fenster("Rollen und Einstellungen", "fa-user-shield", "gr-breit");
  const reiter = el("div", "gr-reiter"), inhalt = el("div", "gr-inhalt");
  reiter.setAttribute("role", "tablist");
  box.append(reiter, inhalt);
  const seiten = seitenListe();
  const knoepfe = new Map<Seite, HTMLButtonElement>();
  const gewuenscht: Seite | undefined = start === "neu" ? "kanaele" : start;
  let offen: Seite = seiten.find((s) => s[2] && s[0] === gewuenscht)?.[0] ?? seiten.find((s) => s[2])?.[0] ?? "allgemein";
  const auffrischen = async () => { await nachher(); if (inhalt.isConnected) zeigen(offen); };

  const zeigen = (s: Seite, neu = false) => {
    offen = s;
    for (const [k, b] of knoepfe) { b.classList.toggle("aktiv", k === s); b.setAttribute("aria-selected", String(k === s)); }
    inhalt.replaceChildren();
    if (!stand) return inhalt.append(el("p", "gr-leer", "Du bist nicht mehr in dieser Gruppe."));
    if (s === "allgemein") return allgemein();
    if (s === "rollen") return rollenSeite(rollenZugang());
    if (s === "schutz") return schutzSeite(rollenZugang(), stand);
    if (s === "gesperrt") return gesperrt();
    if (s === "einladungen") return einladungenSeite(chat, inhalt);
    const zugang: SeitenZugang = {
      chat, inhalt, auffrischen, darf: (r) => darf(r as Recht, false), rang: stand.rang, rollen: stand.rollen, kanaele: stand.kanaele ?? [],
      rollenOeffnen: darf("rollen", false) ? () => zeigen("rollen") : null,
    };
    if (s === "kanaele") kanaeleSeite(zugang, neu); else protokollSeite(zugang, w.gsraMessenger?.context?.().userId ?? "");
  };
  for (const [k, text, da] of seiten) {
    if (!da) continue;
    const b = el("button", "", text);
    b.type = "button";
    b.setAttribute("role", "tab");
    b.addEventListener("click", () => zeigen(k));
    knoepfe.set(k, b);
    reiter.append(b);
  }
  reiter.hidden = knoepfe.size < 2;

  const rollenZugang = (): Zugang => ({
    chat, inhalt, rang: stand!.rang, rollen: stand!.rollen, darf: (r) => darf(r, false), auffrischen, zurueck: () => zeigen("rollen"),
    zahl: (id) => mitglieder().filter((m) => stand?.mitglieder[m.user_id]?.rollen.includes(id)).length,
  });

  function allgemein(): void {
    const s = stand!;
    inhalt.append(el("h4", "", "Das dürfen alle Mitglieder"));
    const felder = RECHTE.filter((r) => MITMACHEN.includes(r.id) && (!r.neu || kann091())).map((r) => {
      const id = r.id;
      const e = id === "schreiben" ? "Aus: Nur Gruppenadmins und passende Rollen schreiben" : r.erklaert;
      const f = schalter(r.text, e, s.mitglied_rechte.includes(id), s.mitglied_rechte.includes(id) || darf(id, true), id);
      inhalt.append(f.zeile);
      return { id, feld: f.feld };
    });
    const regeln = el("label", "gr-feld"), text = el("textarea");
    text.maxLength = 2000;
    text.rows = 5;
    text.value = s.regeln ?? "";
    text.placeholder = "Zum Beispiel: freundlich bleiben, keine Werbung, Setups nur mit Streckenangabe.";
    regeln.append(el("strong", "", "Regeln"), el("small", "", "Vor dem ersten Beitrag muss jedes Mitglied sie bestätigen – nach Änderungen erneut. Leer lassen: keine Regeln"), text);
    const sichern = knopf("Speichern", "primary", async () => {
      sichern.disabled = true;
      const ok = await rufen("group_einstellungen_speichern", { _chat: chat.id, _werte: { mitglied_rechte: felder.filter((f) => f.feld.checked).map((f) => f.id), regeln: text.value } }, "Einstellungen gespeichert.");
      sichern.disabled = false;
      if (ok) await auffrischen();
    });
    const unten = el("div", "gsra-dialog-actions");
    unten.append(sichern);
    inhalt.append(regeln, unten);
    const ich = w.gsraMessenger?.context?.().userId, andere = mitglieder().filter((m) => m.user_id !== ich);
    if (kann091() && chat.user1_id === ich && andere.length) {
      const weg = knopf("Gruppe übergeben", "secondary", async () => {
        const wer = await w.showDialog({ icon: "fa-crown", title: "Gruppe übergeben", message: "Diese Person wird Gründer und hat danach alle Rechte. Du bleibst Gruppenadmin. Zurückgeben kann dir die Gruppe dann nur sie.", choices: andere.slice(0, 50).map((m) => ({ value: m.user_id, text: m.username })), cancelText: "Abbrechen" });
        if (!wer) return;
        const name = andere.find((m) => m.user_id === wer)?.username ?? "diese Person";
        const ja = await w.showDialog({ icon: "fa-crown", title: `Wirklich an ${name} übergeben?`, message: `${name} leitet danach „${chat.title}“.`, confirmText: "Übergeben", cancelText: "Abbrechen", danger: true });
        if (ja && await rufen("group_uebergeben", { _chat: chat.id, _user: wer }, `${name} leitet jetzt die Gruppe.`)) { await w.loadUserChats?.(); await auffrischen(); }
      });
      inhalt.append(el("h4", "", "Leitung"), weg);
    }
  }

  function gesperrt(): void {
    const liste = stand!.gesperrt ?? [];
    if (!liste.length) return inhalt.append(el("p", "gr-leer", "Niemand ist gesperrt."));
    for (const g of liste) {
      const zeile = el("div", "gr-rolle"), name = el("div", "gr-rolle-name");
      name.append(el("strong", "", g.username || "Fahrer"), el("small", "", `gesperrt seit ${zeit(g.seit)}`));
      zeile.append(name, knopf("Aufheben", "secondary", async () => { if (await rufen("group_member_ban", { _chat: chat.id, _user: g.user_id, _an: false }, "Sperre aufgehoben.")) await auffrischen(); }));
      inhalt.append(zeile);
    }
  }
  zeigen(offen, start === "neu");
}

// ---------------------------------------------------------------------------------------------------------------------
// Menü an einem Mitglied: Rollen vergeben, stummschalten, sperren
// ---------------------------------------------------------------------------------------------------------------------
function menue(chat: Chat, m: Mitglied, nachher: () => Promise<void>): Menuepunkt[] {
  const s = stand;
  if (!s || m.user_id === chat.user1_id || !ueber(m.user_id)) return [];
  const punkte: Menuepunkt[] = [], stumm = s.mitglieder[m.user_id]?.stumm_bis;
  const neu = nachher; // lädt auch den Stand neu
  if (darf("rollen", false) && rangVon(m.user_id) < ADMIN_RANG && s.rollen.some((r) => r.rang < s.rang)) {
    punkte.push({ icon: "fa-tags", text: "Rollen vergeben", handler: () => rollenVergeben({ chat, rang: stand!.rang, rollen: stand!.rollen, darf: (r) => darf(r, false), auffrischen: neu }, m, stand!.mitglieder[m.user_id] ?? { rollen: [] }) });
  }
  if (kann091() && darf("spitznamen", false)) punkte.push({ icon: "fa-signature", text: "Spitzname", handler: () => void spitznameFenster(chat, m, spitzname(m.user_id), false, neu) });
  if (darf("stumm", false)) {
    if (stumm) punkte.push({ icon: "fa-volume-high", text: "Stummschaltung aufheben", handler: async () => { if (await rufen("group_member_mute", { _chat: chat.id, _user: m.user_id, _minuten: 0 }, `${m.username} kann wieder schreiben.`)) await neu(); } });
    else punkte.push({ icon: "fa-volume-xmark", text: "Stummschalten", handler: async () => {
      const wahl = await w.showDialog({ icon: "fa-volume-xmark", title: `${m.username} stummschalten`, message: "In dieser Zeit kann die Person hier lesen, aber nicht schreiben.", choices: STUMM.map(([value, text]) => ({ value, text })), cancelText: "Abbrechen" });
      if (wahl && await rufen("group_member_mute", { _chat: chat.id, _user: m.user_id, _minuten: Number(wahl) }, `${m.username} ist stummgeschaltet.`)) await neu();
    } });
  }
  if (darf("entfernen", false)) {
    punkte.push({ icon: "fa-ban", text: "Entfernen und sperren", danger: true, handler: async () => {
      const ja = await w.showDialog({ icon: "fa-ban", title: "Entfernen und sperren?", message: `${m.username} verlässt „${chat.title}“ und kann nicht wieder beitreten, bis die Sperre aufgehoben wird.`, confirmText: "Sperren", cancelText: "Abbrechen", danger: true });
      if (ja && await rufen("group_member_ban", { _chat: chat.id, _user: m.user_id, _an: true }, `${m.username} ist gesperrt.`)) await neu();
    } });
  }
  return punkte;
}

// ---------------------------------------------------------------------------------------------------------------------
// Eingabefeld: warum man gerade nicht schreiben kann, und die Regeln vor dem ersten Beitrag
// ---------------------------------------------------------------------------------------------------------------------
/** null = man darf schreiben. „kanal“: Entscheidung des offenen Kanals (undefined = es gelten die Regeln der Gruppe) */
function schreibSperre(kanal?: string | null): string | null {
  if (!stand) return null;
  if (stand.stumm_bis && new Date(stand.stumm_bis).getTime() > Date.now()) return `Du bist bis ${zeit(stand.stumm_bis)} stummgeschaltet.`;
  if (kanal !== undefined) return kanal;
  return stand.rechte.includes("schreiben") ? null : "Hier schreiben nur Gruppenadmins und bestimmte Rollen.";
}

function regelnZeigen(chat: Chat, nachher: () => void): void {
  if (!stand?.regeln) return;
  const s = stand, { box, zu } = fenster(`Regeln in „${chat.title}“`, "fa-scroll");
  box.append(el("p", "gr-regeln", stand.regeln));
  const unten = el("div", "gsra-dialog-actions");
  if (stand.regeln_offen) {
    unten.append(knopf("Einverstanden", "primary", async () => {
      if (!await rufen("group_rules_accept", { _chat: chat.id })) return;
      s.regeln_offen = false;
      zu();
      nachher();
    }));
  } else unten.append(knopf("Schließen", "secondary", zu));
  box.append(unten);
}

w.gsraGruppen = {
  laden, leeren, darf, ueber, farbeVon, spitzname, abschnitte, fuerMich, erwaehnbare, rolleName, meineRollen, schilder, menue, einstellungenOeffnen, schreibSperre, regelnZeigen, verwaltet, einladungZeigen,
  einladen: (chat: Chat) => { if (kann079()) einladenFenster(chat); },
  kannEinladen: () => kann079() && darf("einladen", false),
  gueltig: (chatId: string) => Boolean(stand && standChat === chatId),
  regelnOffen: () => Boolean(stand?.regeln_offen),
  hatRegeln: () => Boolean(stand?.regeln),
};
document.dispatchEvent(new CustomEvent("gsra-gruppen-bereit"));
