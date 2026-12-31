// Rollen und Rechte in Gruppen und Foren (SQL 073, Wunsch 23.12.): eigene Rollen mit Farbe und einzelnen Rechten,
// stummschalten, sperren, Langsam-Modus und Regeln. Jedes Recht prüft die Datenbank; hier wird nur angezeigt, was geht.
// messenger.js benutzt window.gsraGruppen. Fehlt SQL 073 noch, bleibt alles beim Alten (Gruppenadmin / Mitglied).

import { el, fehlt, fenster, knopf, kleinerKnopf, RECHTE, rechteText, rufen, schalter, symbol, toast, db, w, zeit, type Recht } from "./gruppen-fenster";
import { einladenFenster, einladungenSeite, einladungZeigen, kanaeleSeite, protokollSeite, type SeitenZugang } from "./gruppen-seiten";
import type { Kanal } from "./kanaele";

interface Rolle { id: string; name: string; color: string; rang: number; rechte: Recht[] }
interface MitgliedStand { rang: number; stumm_bis: string | null; rollen: string[] }
interface Stand {
  rang: number; rechte: Recht[]; stumm_bis: string | null; mitglied_rechte: Recht[]; langsam: number;
  regeln: string | null; regeln_offen: boolean; rollen: Rolle[]; mitglieder: Record<string, MitgliedStand>;
  gesperrt: { user_id: string; username: string | null; seit: string }[] | null;
  /** erst mit SQL 079 dabei; null = die Gruppe hat keine Kanäle */
  kanaele?: Kanal[] | null;
}
interface Chat { id: string; title: string; user1_id: string }
interface Mitglied { user_id: string; username: string; role: string }
interface Menuepunkt { icon: string; text: string; danger?: boolean; handler: () => void }

const FUER_ALLE: Recht[] = ["schreiben", "dateien", "einladen"];
const FARBEN = ["#ffcc00", "#ff8a3d", "#ff6b6b", "#ff7ac6", "#b794ff", "#6ea8ff", "#4dd0e1", "#5ddb8f", "#c6e05a", "#c9d3df"];
const LANGSAM: [number, string][] = [[0, "Aus"], [5, "5 Sekunden"], [10, "10 Sekunden"], [30, "30 Sekunden"], [60, "1 Minute"], [300, "5 Minuten"], [900, "15 Minuten"], [3600, "1 Stunde"]];
const STUMM: [number, string][] = [[5, "5 Minuten"], [60, "1 Stunde"], [1440, "1 Tag"], [10080, "7 Tage"], [40320, "28 Tage"]];
const ADMIN_RANG = 100000;

let stand: Stand | null = null;
let standChat = "", gefragt = "";

/** Kennt die Datenbank schon Kanäle, Einladungen und das Protokoll? */
const kann079 = () => Boolean(stand && "kanaele" in stand);
const rechteListe = () => RECHTE.filter((r) => !r.neu || kann079());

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
type Seite = "allgemein" | "kanaele" | "rollen" | "einladungen" | "protokoll" | "gesperrt";
const seitenListe = (): [Seite, string, boolean][] => [
  ["allgemein", "Allgemein", darf("gruppe", false)],
  ["kanaele", "Kanäle", kann079() && darf("kanaele", false)],
  ["rollen", "Rollen", darf("rollen", false)],
  ["einladungen", "Einladungen", kann079() && darf("einladen", false)],
  ["protokoll", "Protokoll", kann079() && (["loeschen", "stumm", "entfernen", "gruppe", "rollen", "kanaele"] as Recht[]).some((r) => darf(r, false))],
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
    if (s === "rollen") return rollen();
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

  function allgemein(): void {
    const s = stand!;
    inhalt.append(el("h4", "", "Das dürfen alle Mitglieder"));
    const felder = FUER_ALLE.map((id) => {
      const r = RECHTE.find((x) => x.id === id)!;
      const e = id === "schreiben" ? "Aus: Nur Gruppenadmins und passende Rollen schreiben" : r.erklaert;
      const f = schalter(r.text, e, s.mitglied_rechte.includes(id), s.mitglied_rechte.includes(id) || darf(id, true), id);
      inhalt.append(f.zeile);
      return { id, feld: f.feld };
    });
    const langsam = el("label", "gr-feld"), wahl = el("select");
    for (const [n, t] of LANGSAM) wahl.append(new Option(t, String(n), false, n === s.langsam));
    langsam.append(el("strong", "", "Langsam-Modus"), el("small", "", "So lange wartet jedes Mitglied zwischen zwei Nachrichten"), wahl);
    const regeln = el("label", "gr-feld"), text = el("textarea");
    text.maxLength = 2000;
    text.rows = 5;
    text.value = s.regeln ?? "";
    text.placeholder = "Zum Beispiel: freundlich bleiben, keine Werbung, Setups nur mit Streckenangabe.";
    regeln.append(el("strong", "", "Regeln"), el("small", "", "Vor dem ersten Beitrag muss jedes Mitglied sie bestätigen – nach Änderungen erneut. Leer lassen: keine Regeln"), text);
    const sichern = knopf("Speichern", "primary", async () => {
      sichern.disabled = true;
      const ok = await rufen("group_settings_save", { _chat: chat.id, _mitglied_rechte: felder.filter((f) => f.feld.checked).map((f) => f.id), _langsam: Number(wahl.value), _regeln: text.value }, "Einstellungen gespeichert.");
      sichern.disabled = false;
      if (ok) await auffrischen();
    });
    const unten = el("div", "gsra-dialog-actions");
    unten.append(sichern);
    inhalt.append(langsam, regeln, unten);
  }

  function rollen(): void {
    const s = stand!;
    inhalt.append(el("p", "gr-hinweis", "Oben steht die höchste Rolle. Wer eine Rolle hat, kann nur gegenüber Personen und Rollen darunter handeln. Gründer und Gruppenadmins stehen immer darüber und haben alle Rechte."));
    const liste = el("div", "gr-rollen");
    s.rollen.forEach((r, i) => {
      const zeile = el("div", "gr-rolle"), punkt = el("span", "gr-punkt"), name = el("div", "gr-rolle-name"), unter = r.rang < s.rang;
      punkt.style.background = r.color;
      const zahl = mitglieder().filter((m) => s.mitglieder[m.user_id]?.rollen.includes(r.id)).length;
      name.append(el("strong", "", r.name), el("small", "", `${zahl} ${zahl === 1 ? "Mitglied" : "Mitglieder"} · ${rechteText(r.rechte) || "keine besonderen Rechte"}`));
      zeile.append(punkt, name);
      const nachbar = s.rollen[i - 1], schieben = async (hoch: boolean) => { if (await rufen("group_role_move", { _chat: chat.id, _id: r.id, _hoch: hoch })) await auffrischen(); };
      zeile.append(
        kleinerKnopf("fa-arrow-up", "Nach oben", r.name, unter && Boolean(nachbar) && nachbar.rang < s.rang, () => void schieben(true)),
        kleinerKnopf("fa-arrow-down", "Nach unten", r.name, unter && i < s.rollen.length - 1, () => void schieben(false)),
        kleinerKnopf("fa-pen", "Bearbeiten", r.name, unter, () => bearbeiten(r)),
      );
      liste.append(zeile);
    });
    if (!s.rollen.length) liste.append(el("p", "gr-leer", "Noch keine Rollen. Lege zum Beispiel „Moderator“ oder „Rennleitung“ an."));
    const unten = el("div", "gsra-dialog-actions");
    unten.append(knopf("Neue Rolle", "primary", () => bearbeiten(null)));
    inhalt.append(liste, unten);
  }

  function bearbeiten(r: Rolle | null): void {
    inhalt.replaceChildren(el("h4", "", r ? "Rolle bearbeiten" : "Neue Rolle"));
    const name = el("input", "gsra-dialog-input");
    name.type = "text";
    name.maxLength = 24;
    name.placeholder = "Name der Rolle";
    name.setAttribute("aria-label", "Name der Rolle");
    name.value = r?.name ?? "";
    let farbe = r?.color ?? FARBEN[(stand?.rollen.length ?? 0) % FARBEN.length];
    const farben = el("div", "gr-farben");
    farben.setAttribute("role", "radiogroup");
    farben.setAttribute("aria-label", "Farbe");
    for (const f of new Set([...FARBEN, farbe])) {
      const b = el("button");
      b.type = "button";
      b.style.background = f;
      b.setAttribute("role", "radio");
      b.setAttribute("aria-label", `Farbe ${f}`);
      const malen = () => b.setAttribute("aria-checked", String(f === farbe));
      malen();
      b.addEventListener("click", () => { farbe = f; farben.querySelectorAll("button").forEach((x) => x.setAttribute("aria-checked", String(x === b))); });
      farben.append(b);
    }
    inhalt.append(name, farben, el("h4", "", "Rechte"));
    const felder = rechteListe().map((x) => {
      const f = schalter(x.text, x.erklaert, r?.rechte.includes(x.id) ?? false, darf(x.id, false), x.id);
      inhalt.append(f.zeile);
      return { id: x.id, feld: f.feld };
    });
    const unten = el("div", "gsra-dialog-actions");
    if (r) {
      unten.append(knopf("Löschen", "secondary", async () => {
        const ja = await w.showDialog({ icon: "fa-trash", title: "Rolle löschen?", message: `„${r.name}“ wird allen Mitgliedern entzogen.`, confirmText: "Löschen", cancelText: "Abbrechen", danger: true });
        if (ja && await rufen("group_role_delete", { _chat: chat.id, _id: r.id }, "Rolle gelöscht.")) await auffrischen();
      }));
    }
    unten.append(knopf("Zurück", "secondary", () => zeigen("rollen")));
    const sichern = knopf("Speichern", "primary", async () => {
      if (!name.value.trim()) { name.classList.add("invalid"); name.focus(); return; }
      sichern.disabled = true;
      const ok = await rufen("group_role_save", { _chat: chat.id, _id: r?.id ?? null, _name: name.value, _color: farbe, _rechte: felder.filter((f) => f.feld.checked).map((f) => f.id) }, r ? "Rolle gespeichert." : "Rolle angelegt.");
      sichern.disabled = false;
      if (ok) await auffrischen();
    });
    unten.append(sichern);
    inhalt.append(unten);
    name.addEventListener("input", () => name.classList.remove("invalid"));
    name.focus();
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
    punkte.push({ icon: "fa-tags", text: "Rollen vergeben", handler: () => rollenVergeben(chat, m, neu) });
  }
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

function rollenVergeben(chat: Chat, m: Mitglied, neu: () => Promise<void>): void {
  const { box } = fenster(`Rollen von ${m.username}`, "fa-tags");
  for (const r of stand!.rollen) {
    const an = Boolean(stand!.mitglieder[m.user_id]?.rollen.includes(r.id));
    const moeglich = r.rang < stand!.rang && r.rechte.every((x) => darf(x, false));
    const f = schalter(r.name, rechteText(r.rechte) || "keine besonderen Rechte", an, moeglich, r.id);
    if (!moeglich) f.zeile.title = "Diese Rolle kannst du nicht vergeben.";
    f.zeile.style.setProperty("--rolle", r.color);
    f.zeile.classList.add("gr-mit-farbe");
    f.feld.addEventListener("change", async () => {
      f.feld.disabled = true;
      const ok = await rufen("group_member_role_set", { _chat: chat.id, _user: m.user_id, _role: r.id, _an: f.feld.checked });
      f.feld.disabled = false;
      if (ok) await neu(); else f.feld.checked = !f.feld.checked;
    });
    box.append(f.zeile);
  }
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
  laden, leeren, darf, ueber, farbeVon, schilder, menue, einstellungenOeffnen, schreibSperre, regelnZeigen, verwaltet, einladungZeigen,
  einladen: (chat: Chat) => { if (kann079()) einladenFenster(chat); },
  kannEinladen: () => kann079() && darf("einladen", false),
  gueltig: (chatId: string) => Boolean(stand && standChat === chatId),
  regelnOffen: () => Boolean(stand?.regeln_offen),
  hatRegeln: () => Boolean(stand?.regeln),
};
document.dispatchEvent(new CustomEvent("gsra-gruppen-bereit"));
