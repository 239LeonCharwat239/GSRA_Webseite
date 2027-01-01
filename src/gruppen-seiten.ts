// Drei Seiten im Fenster „Rollen und Einstellungen“ einer Gruppe (SQL 079): Kanäle mit Rechten je Rolle, Einladungslinks
// mit Ablauf und das Protokoll. Jede Änderung prüft die Datenbank; hier wird nur angeboten, was geht.

import { anzahl, auswahlFeld, el, fenster, holen, kleinerKnopf, knopf, kopieren, rechteText, rufen, symbol, textFeld, toast, w, zeit } from "./gruppen-fenster";
import { kanalZeichen, type Kanal } from "./kanaele";

export interface SeitenRolle { id: string; name: string; color: string; rang: number }
export interface SeitenZugang {
  chat: { id: string; title: string; is_public?: boolean };
  inhalt: HTMLElement;
  /** Stand neu laden und dieselbe Seite wieder zeigen */
  auffrischen: () => Promise<void>;
  darf: (recht: string) => boolean;
  rang: number;
  rollen: SeitenRolle[];
  kanaele: Kanal[];
  rollenOeffnen: (() => void) | null;
}
const ADMIN_RANG = 100000;
const LANGSAM: [string | number, string][] = [["", "Wie in der ganzen Gruppe"], [0, "Aus"], [5, "5 Sekunden"], [10, "10 Sekunden"], [30, "30 Sekunden"], [60, "1 Minute"], [300, "5 Minuten"], [900, "15 Minuten"], [3600, "1 Stunde"]];

// ---------------------------------------------------------------------------------------------------------------------
// Kanäle
// ---------------------------------------------------------------------------------------------------------------------
const VORLAGEN: { stufe: number; icon: string; text: string; erklaert: string }[] = [
  { stufe: 2, icon: "fa-hashtag", text: "Alle schreiben mit", erklaert: "Ein ganz normaler Kanal für alle Mitglieder" },
  { stufe: 1, icon: "fa-bullhorn", text: "Nur lesen", erklaert: "Für Ankündigungen: alle lesen, schreiben dürfen nur bestimmte Rollen" },
  { stufe: 0, icon: "fa-lock", text: "Privat", erklaert: "Nur bestimmte Rollen sehen diesen Kanal" },
];
const RAUM_VORLAGEN: typeof VORLAGEN = [
  { stufe: 2, icon: "fa-volume-high", text: "Alle reden mit", erklaert: "Jedes Mitglied kann hineingehen und sprechen" },
  { stufe: 1, icon: "fa-bullhorn", text: "Nur zuhören", erklaert: "Für Durchsagen: sprechen dürfen nur bestimmte Rollen" },
  { stufe: 0, icon: "fa-lock", text: "Privat", erklaert: "Nur bestimmte Rollen sehen diesen Raum" },
];
const RAUM_STUFEN: [string | number, string][] = [["", "Wie alle anderen"], [0, "Kein Zugang"], [1, "Nur zuhören"], [2, "Zuhören und sprechen"], [3, "Sprechen und moderieren"]];
const STUFEN: [string | number, string][] = [["", "Wie alle anderen"], [0, "Kein Zugang"], [1, "Nur lesen"], [2, "Lesen und schreiben"], [3, "Schreiben und moderieren"]];

const aufzaehlen = (namen: string[]) => (namen.length < 2 ? namen.join("") : `${namen.slice(0, -1).join(", ")} und ${namen[namen.length - 1]}`);

/** In einem Satz: wer sieht den Kanal, wer schreibt darin? */
export function werDarf(alle: number, rollen: { name: string; stufe: number | null }[]): { sehen: string; schreiben: string } {
  const satz = (ab: number) => {
    if (alle >= ab) {
      const ohne = rollen.filter((r) => r.stufe !== null && r.stufe < ab).map((r) => `„${r.name}“`);
      return ohne.length ? `alle außer ${aufzaehlen(ohne)}` : "alle Mitglieder";
    }
    return aufzaehlen([...rollen.filter((r) => r.stufe !== null && r.stufe >= ab).map((r) => `„${r.name}“`), "Gruppenadmins"]);
  };
  return { sehen: satz(1), schreiben: satz(2) };
}

export function kanaeleSeite(z: SeitenZugang, neu = false): void {
  if (neu) return kanalBearbeiten(z, null);
  const liste = el("div", "gr-rollen");
  const zeile = (icon: string, name: string, text: string) => {
    const r = el("div", "gr-rolle"), t = el("div", "gr-rolle-name"), s = symbol(icon);
    s.classList.add("kn-zeichen");
    t.append(el("strong", "", name), el("small", "", text));
    r.append(s, t);
    liste.append(r);
    return r;
  };
  zeile("fa-hashtag", "Allgemein", "Der Hauptkanal – es gelten die Einstellungen der ganzen Gruppe");
  z.kanaele.forEach((k, i) => {
    const wer = werDarf(k.alle ?? 2, z.rollen.map((r) => ({ name: r.name, stufe: k.rechte?.find((x) => x.rolle === r.id)?.stufe ?? null })));
    const r = zeile(kanalZeichen(k), k.name, k.thema || (wer.sehen === wer.schreiben ? `Sehen und schreiben: ${wer.sehen}` : `Sehen: ${wer.sehen} · Schreiben: ${wer.schreiben}`));
    const schieben = async (hoch: boolean) => { if (await rufen("group_channel_move", { _chat: z.chat.id, _id: k.id, _hoch: hoch })) await z.auffrischen(); };
    r.append(
      kleinerKnopf("fa-arrow-up", "Nach oben", k.name, i > 0, () => void schieben(true)),
      kleinerKnopf("fa-arrow-down", "Nach unten", k.name, i < z.kanaele.length - 1, () => void schieben(false)),
      kleinerKnopf("fa-pen", "Bearbeiten", k.name, true, () => kanalBearbeiten(z, k)),
    );
  });
  if (!z.kanaele.length) liste.append(el("p", "gr-leer", "Mit Kanälen bekommt jedes Thema seinen Platz – zum Beispiel „Ankündigungen“, „Setups“ oder „Rennleitung“."));
  const unten = el("div", "gsra-dialog-actions");
  if (w.gsraAnruf?.bereit?.() && !z.chat.is_public) unten.append(knopf("Neuer Sprachraum", "secondary", () => kanalBearbeiten(z, null, true)));
  unten.append(knopf("Neuer Kanal", "primary", () => kanalBearbeiten(z, null)));
  z.inhalt.append(liste, unten);
}

function kanalBearbeiten(z: SeitenZugang, k: Kanal | null, neuerRaum = false): void {
  const raum = k ? k.art === "sprache" : neuerRaum, was = raum ? "Sprachraum" : "Kanal", handeln = raum ? "Sprechen: " : "Schreiben: ";
  z.inhalt.replaceChildren(el("h4", "", k ? `${was} bearbeiten` : `Neuer ${was}`));
  if (neuerRaum) z.inhalt.append(el("p", "gr-hinweis", "Ein Sprachraum ist wie ein Funkkanal, der immer offen ist: Wer hineingeht, hört die anderen und kann mitreden. Niemand wird angerufen, nichts klingelt. Bis zu 8 Personen gleichzeitig."));
  const name = textFeld(raum ? "Name, z. B. Boxenfunk" : "Name, z. B. Ankündigungen", 32, k?.name ?? ""), thema = textFeld("Worum geht es hier? (freiwillig)", 200, k?.thema ?? "");
  let alle = Math.min(2, k?.rechte?.find((r) => r.rolle === null)?.stufe ?? k?.alle ?? 2);
  const wahl = new Map<string, HTMLSelectElement>(), satz = el("p", "kn-satz");

  const karten = el("div", "kn-vorlagen");
  karten.setAttribute("role", "radiogroup");
  karten.setAttribute("aria-label", "Wer darf hier was?");
  const malen = () => {
    karten.querySelectorAll<HTMLElement>("button").forEach((b) => b.setAttribute("aria-checked", String(Number(b.dataset.stufe) === alle)));
    const wer = werDarf(alle, z.rollen.map((r) => ({ name: r.name, stufe: wahl.get(r.id)?.value ? Number(wahl.get(r.id)!.value) : null })));
    satz.replaceChildren(el("strong", "", raum ? "Zuhören: " : "Sehen: "), wer.sehen, el("br"), el("strong", "", handeln), wer.schreiben);
  };
  for (const v of raum ? RAUM_VORLAGEN : VORLAGEN) {
    const b = el("button");
    b.type = "button";
    b.dataset.stufe = String(v.stufe);
    b.setAttribute("role", "radio");
    b.append(symbol(v.icon), el("strong", "", v.text), el("small", "", v.erklaert));
    b.addEventListener("click", () => { alle = v.stufe; malen(); });
    karten.append(b);
  }
  z.inhalt.append(name, thema, el("h4", "", "Wer darf hier was?"), karten);

  // Ausnahmen je Rolle – wie bei den großen Chat-Diensten direkt am Kanal
  z.inhalt.append(el("h4", "", "Ausnahmen für Rollen"));
  if (!z.rollen.length) {
    const p = el("p", "gr-hinweis", "Es gibt noch keine Rollen. Gruppenadmins dürfen in jedem Kanal alles. ");
    if (z.rollenOeffnen) {
      const b = el("button", "kn-verweis", "Rollen anlegen");
      b.type = "button";
      b.addEventListener("click", z.rollenOeffnen);
      p.append(b);
    }
    z.inhalt.append(p);
  }
  for (const r of z.rollen) {
    const zeile = el("label", "kn-ausnahme"), punkt = el("span", "gr-punkt"), stufe = k?.rechte?.find((x) => x.rolle === r.id)?.stufe;
    punkt.style.background = r.color;
    const feld = el("select");
    feld.setAttribute("aria-label", `Zugang für ${r.name}`);
    for (const [wert, text] of raum ? RAUM_STUFEN : STUFEN) {
      const o = new Option(text, String(wert), false, String(wert) === String(stufe ?? ""));
      if (wert === 3 && stufe !== 3 && z.rang < ADMIN_RANG && !z.darf("loeschen")) o.disabled = true;
      feld.append(o);
    }
    if (r.rang >= z.rang) { feld.disabled = true; zeile.title = "Diese Rolle steht nicht unter deiner."; }
    feld.addEventListener("change", malen);
    wahl.set(r.id, feld);
    zeile.append(punkt, el("strong", "", r.name), feld);
    z.inhalt.append(zeile);
  }
  const langsam = auswahlFeld("Langsam-Modus", "So lange wartet jedes Mitglied zwischen zwei Nachrichten in diesem Kanal", LANGSAM, k?.langsam ?? "");
  z.inhalt.append(satz);
  if (!raum) z.inhalt.append(langsam.feld);
  malen();

  const unten = el("div", "gsra-dialog-actions");
  if (k) {
    unten.append(knopf("Löschen", "secondary", async () => {
      const ja = await w.showDialog({ icon: "fa-trash", title: `${was} löschen?`, message: raum ? `„${k.name}“ verschwindet für alle. Wer gerade darin spricht, wird getrennt.` : `Alle Nachrichten in „${k.name}“ gehen für alle verloren. Das lässt sich nicht rückgängig machen.`, confirmText: "Löschen", cancelText: "Abbrechen", danger: true });
      if (ja && await rufen("group_channel_delete", { _chat: z.chat.id, _id: k.id }, `${was} gelöscht.`)) await z.auffrischen();
    }));
  }
  const sichern = knopf(k ? "Speichern" : `${was} anlegen`, "primary", async () => {
    if (!name.value.trim()) { name.classList.add("invalid"); name.focus(); return; }
    sichern.disabled = true;
    const rechte = [{ rolle: null as string | null, stufe: alle }, ...[...wahl].filter(([, f]) => f.value !== "").map(([rolle, f]) => ({ rolle, stufe: Number(f.value) }))];
    const ok = neuerRaum ? await rufen("group_raum_neu", { _chat: z.chat.id, _name: name.value, _thema: thema.value, _rechte: rechte }, "Sprachraum angelegt.") : await rufen("group_channel_save", { _chat: z.chat.id, _id: k?.id ?? null, _name: name.value, _thema: thema.value, _langsam: langsam.wahl.value === "" ? null : Number(langsam.wahl.value), _rechte: rechte }, k ? "Kanal gespeichert." : "Kanal angelegt.");
    sichern.disabled = false;
    if (ok) await z.auffrischen();
  });
  unten.append(knopf("Zurück", "secondary", () => { z.inhalt.replaceChildren(); kanaeleSeite(z); }), sichern);
  z.inhalt.append(unten);
  name.focus();
}

// ---------------------------------------------------------------------------------------------------------------------
// Einladungslinks
// ---------------------------------------------------------------------------------------------------------------------
interface Einladung { code: string; bis: string; max: number; genutzt: number; von?: string; von_name?: string | null }
const DAUER: [number, string][] = [[1, "1 Stunde"], [24, "1 Tag"], [168, "7 Tage"], [720, "30 Tage"]];
const PLAETZE: [number, string][] = [[0, "Beliebig viele"], [1, "1 Person"], [5, "5 Personen"], [10, "10 Personen"], [25, "25 Personen"], [50, "50 Personen"], [100, "100 Personen"]];
export const einladungsLink = (code: string) => `${window.location.origin}/messenger.html?einladung=${encodeURIComponent(code)}`;

export function einladungenSeite(chat: { id: string }, inhalt: HTMLElement): void {
  inhalt.append(el("p", "gr-hinweis", "Wer den Link öffnet, sieht Name und Bild der Gruppe und kann mit einem Klick beitreten. Der Link endet von selbst."));
  const dauer = auswahlFeld("Gültig für", "", DAUER, 168), max = auswahlFeld("So viele können beitreten", "", PLAETZE, 0), reihe = el("div", "kn-zwei");
  reihe.append(dauer.feld, max.feld);
  const fertig = el("div", "kn-link"), liste = el("div", "gr-rollen"), unten = el("div", "gsra-dialog-actions");
  fertig.hidden = true;
  const anlegen = knopf("Link erstellen", "primary", async () => {
    anlegen.disabled = true;
    const neu = await holen<Einladung>("group_invite_create", { _chat: chat.id, _stunden: Number(dauer.wahl.value), _max: Number(max.wahl.value) });
    anlegen.disabled = false;
    if (!neu?.data?.code) return;
    const feld = textFeld("Einladungslink", 300, einladungsLink(neu.data.code));
    feld.readOnly = true;
    feld.addEventListener("focus", () => feld.select());
    fertig.replaceChildren(feld, knopf("Kopieren", "primary", () => void kopieren(feld.value)));
    fertig.hidden = false;
    void kopieren(feld.value, "Link erstellt und kopiert.", "Link erstellt.");
    await zeigen();
  });
  unten.append(anlegen);
  inhalt.append(reihe, unten, fertig, el("h4", "", "Aktive Links"), liste);

  const zeigen = async () => {
    const antwort = await holen<Einladung[]>("group_invite_list", { _chat: chat.id });
    if (!antwort) return;
    liste.replaceChildren();
    for (const e of antwort.data ?? []) {
      const zeile = el("div", "gr-rolle"), t = el("div", "gr-rolle-name");
      t.append(el("strong", "", `Gültig bis ${zeit(e.bis)}`), el("small", "", `${e.max ? `${e.genutzt} von ${e.max} beigetreten` : `${e.genutzt} beigetreten`} · von ${e.von_name || "Fahrer"}`));
      zeile.append(t, kleinerKnopf("fa-copy", "Link kopieren", "", true, () => void kopieren(einladungsLink(e.code))),
        kleinerKnopf("fa-xmark", "Link beenden", "", true, async () => { if (await rufen("group_invite_revoke", { _code: e.code }, "Der Link gilt nicht mehr.")) await zeigen(); }));
      liste.append(zeile);
    }
    if (!liste.childElementCount) liste.append(el("p", "gr-leer", "Gerade ist kein Link aktiv."));
  };
  void zeigen();
}

export function einladenFenster(chat: { id: string; title: string }): void {
  const { box } = fenster(`In „${chat.title}“ einladen`, "fa-link"), inhalt = el("div", "gr-inhalt");
  box.append(inhalt);
  einladungenSeite(chat, inhalt);
}

/** Jemand hat einen Einladungslink geöffnet */
export async function einladungZeigen(code: string): Promise<void> {
  if (!/^[A-Za-z0-9]{6,40}$/.test(code)) return toast("Diese Einladung ist abgelaufen oder ungültig. Bitte lass dir einen neuen Link schicken.", "error");
  type Info = { chat: string; titel: string; bild: string | null; beschreibung: string | null; oeffentlich: boolean; mitglieder: number; von: string | null; bis: string; dabei: boolean };
  const antwort = await holen<Info>("group_invite_info", { _code: code });
  const info = antwort?.data;
  if (!info) return;
  if (info.dabei) {
    if (!w.openChatById?.(info.chat)) toast("Du bist schon in dieser Gruppe.", "info");
    return;
  }
  const { box, zu } = fenster(info.titel, "fa-user-group", "kn-einladung");
  const bild = box.querySelector(".gsra-dialog-icon")!;
  if (info.bild && /^https:\/\//.test(info.bild)) {
    const img = el("img");
    img.src = w.gsraAvatarKlein?.(info.bild) ?? info.bild;
    img.alt = "";
    bild.classList.add("mit-bild");
    bild.replaceChildren(img);
  }
  box.append(el("p", "gsra-dialog-message", `${info.von || "Jemand"} lädt dich ${info.oeffentlich ? "in dieses Forum" : "in diese Gruppe"} ein.`));
  if (info.beschreibung) box.append(el("p", "gr-regeln", info.beschreibung));
  box.append(el("p", "gr-hinweis", `${anzahl(info.mitglieder, "Mitglied", "Mitglieder")} · Einladung gültig bis ${zeit(info.bis)}`));
  const unten = el("div", "gsra-dialog-actions"), bei = knopf("Beitreten", "primary", async () => {
    bei.disabled = true;
    const ok = await holen<string>("group_invite_join", { _code: code });
    bei.disabled = false;
    if (!ok) return;
    zu();
    toast(`Willkommen in „${info.titel}“!`, "success");
    await w.loadUserChats?.();
    w.openChatById?.(ok.data);
  });
  unten.append(knopf("Nicht jetzt", "secondary", zu), bei);
  box.append(unten);
}

// ---------------------------------------------------------------------------------------------------------------------
// Protokoll
// ---------------------------------------------------------------------------------------------------------------------
interface Eintrag { id: number; art: string; am: string; wer: string | null; wer_name: string | null; ziel: string | null; ziel_name: string | null; details: Record<string, any> | null }
/** Ein Eintrag als Satz: „Lena hat Max für 1 Stunde stummgeschaltet.“ */
export function protokollSatz(e: Eintrag, ich: string): { icon: string; satz: string; mehr: string } {
  const d = e.details ?? {}, selbst = Boolean(e.wer) && e.wer === ich, wer = selbst ? "Du" : e.wer_name || (e.wer ? "Fahrer" : "Die GSRA");
  const hat = `${wer} ${selbst ? "hast" : "hat"}`, ziel = e.ziel && e.ziel === ich ? "dich" : e.ziel_name || "ein Mitglied", dem = e.ziel && e.ziel === ich ? "dir" : e.ziel_name || "einem Mitglied";
  const name = d.name ? `„${d.name}“` : "", kanal = d.kanal ?? d.name, im = kanal ? ` im Kanal „${kanal}“` : "";
  const dazu = rechteText(d.dazu), weg = rechteText(d.weg), rechte = [dazu && `dazu: ${dazu}`, weg && `weg: ${weg}`].filter(Boolean).join(" · ");
  switch (e.art) {
    case "beigetreten": return { icon: "fa-right-to-bracket", satz: `${e.ziel === ich ? "Du bist" : `${e.ziel_name || wer} ist`} beigetreten.`, mehr: d.einladung_von ? `über den Link von ${d.einladung_von}` : "" };
    case "hinzugefuegt": return { icon: "fa-user-plus", satz: `${hat} ${ziel} hinzugefügt.`, mehr: "" };
    case "verlassen": return { icon: "fa-right-from-bracket", satz: `${e.ziel === ich ? "Du hast" : `${e.ziel_name || wer} hat`} die Gruppe verlassen.`, mehr: "" };
    case "entfernt": return { icon: "fa-user-minus", satz: `${hat} ${ziel} entfernt.`, mehr: "" };
    case "admin_ja": return { icon: "fa-user-shield", satz: `${hat} ${ziel} zum Gruppenadmin gemacht.`, mehr: "" };
    case "admin_nein": return { icon: "fa-user-shield", satz: `${hat} ${dem} die Rechte als Gruppenadmin entzogen.`, mehr: "" };
    case "stumm": return { icon: "fa-volume-xmark", satz: `${hat} ${ziel} stummgeschaltet.`, mehr: d.bis ? `bis ${zeit(d.bis)}` : "" };
    case "stumm_weg": return { icon: "fa-volume-high", satz: `${hat} die Stummschaltung von ${ziel === "dich" ? "dir" : ziel} aufgehoben.`, mehr: "" };
    case "rolle_neu": return { icon: "fa-tag", satz: `${hat} die Rolle ${name} angelegt.`, mehr: "" };
    case "rolle_weg": return { icon: "fa-tag", satz: `${hat} die Rolle ${name} gelöscht.`, mehr: "" };
    case "rolle_geaendert": return { icon: "fa-tag", satz: d.alt && d.alt !== d.name ? `${hat} die Rolle „${d.alt}“ in ${name} umbenannt.` : `${hat} die Rolle ${name} geändert.`, mehr: rechte };
    case "rolle_vergeben": return { icon: "fa-tags", satz: `${hat} ${dem} die Rolle ${name} gegeben.`, mehr: "" };
    case "rolle_entzogen": return { icon: "fa-tags", satz: `${hat} ${dem} die Rolle ${name} entzogen.`, mehr: "" };
    case "spitzname": return { icon: "fa-signature", satz: d.name ? `${hat} ${dem} den Namen ${name} gegeben.` : `${hat} den Namen von ${ziel === "dich" ? "dir" : ziel} zurückgesetzt.`, mehr: "" };
    case "uebergeben": return { icon: "fa-crown", satz: `${hat} die Gruppe an ${ziel} übergeben.`, mehr: "" };
    case "anruf_stumm": return { icon: "fa-microphone-slash", satz: `${hat} ${ziel} in einem Anruf stummgeschaltet.`, mehr: "" };
    case "anruf_stumm_weg": return { icon: "fa-microphone", satz: `${hat} ${ziel} im Anruf wieder sprechen lassen.`, mehr: "" };
    case "gesperrt": return { icon: "fa-ban", satz: `${hat} ${ziel} gesperrt.`, mehr: "" };
    case "entsperrt": return { icon: "fa-unlock", satz: `${hat} die Sperre von ${ziel === "dich" ? "dir" : ziel} aufgehoben.`, mehr: "" };
    case "einstellungen": return {
      icon: "fa-sliders", satz: `${hat} die Einstellungen der Gruppe geändert.`,
      mehr: [rechte && `Rechte für alle – ${rechte}`, d.langsam !== undefined && d.langsam !== null ? `Langsam-Modus: ${LANGSAM.find((l) => String(l[0]) === String(d.langsam))?.[1] ?? `${d.langsam} Sekunden`}` : "",
        d.schutz ? "Schutz vor Werbung und verbotenen Wörtern geändert" : "", d.regeln === "neu" ? "Regeln angelegt" : d.regeln === "weg" ? "Regeln entfernt" : d.regeln ? "Regeln geändert" : ""].filter(Boolean).join(" · "),
    };
    case "name": return { icon: "fa-pen", satz: `${hat} die Gruppe umbenannt.`, mehr: d.alt && d.neu ? `von „${d.alt}“ in „${d.neu}“` : "" };
    case "bild": return { icon: "fa-image", satz: `${hat} das Gruppenbild ${d.weg === true ? "entfernt" : "geändert"}.`, mehr: "" };
    case "beschreibung": return { icon: "fa-align-left", satz: `${hat} die Beschreibung geändert.`, mehr: "" };
    case "oeffentlich": return { icon: "fa-globe", satz: `${hat} die Gruppe öffentlich gemacht.`, mehr: "" };
    case "privat": return { icon: "fa-lock", satz: `${hat} die Gruppe wieder privat gemacht.`, mehr: "" };
    case "nachricht_geloescht": return { icon: "fa-trash", satz: `${hat} eine Nachricht von ${ziel === "dich" ? "dir" : ziel}${d.kanal ? im : ""} gelöscht.`, mehr: "" };
    case "kanal_neu": return { icon: "fa-hashtag", satz: `${hat} den Kanal ${name} angelegt.`, mehr: "" };
    case "kanal_weg": return { icon: "fa-hashtag", satz: `${hat} den Kanal ${name} gelöscht.`, mehr: "" };
    case "kanal_geaendert": return { icon: "fa-hashtag", satz: d.alt && d.alt !== d.name ? `${hat} den Kanal „${d.alt}“ in ${name} umbenannt.` : `${hat} den Kanal ${name} geändert.`, mehr: "" };
    case "kanal_rechte": return { icon: "fa-key", satz: `${hat} die Rechte${im} geändert.`, mehr: "" };
    case "anruf_entfernt": return { icon: "fa-phone-slash", satz: `${hat} ${ziel} aus einem Anruf entfernt.`, mehr: "" };
    case "angepinnt": return { icon: "fa-thumbtack", satz: `${hat} eine Nachricht${d.kanal ? im : ""} angepinnt.`, mehr: "" };
    case "geloest": return { icon: "fa-thumbtack", satz: `${hat} eine angepinnte Nachricht${d.kanal ? im : ""} gelöst.`, mehr: "" };
    case "einladung_neu": return { icon: "fa-link", satz: `${hat} einen Einladungslink erstellt.`, mehr: [d.bis ? `gültig bis ${zeit(d.bis)}` : "", d.max ? `für ${anzahl(Number(d.max), "Person", "Personen")}` : ""].filter(Boolean).join(" · ") };
    case "einladung_weg": return { icon: "fa-link-slash", satz: `${hat} einen Einladungslink beendet.`, mehr: "" };
    default: return { icon: "fa-circle-info", satz: `${hat} etwas geändert.`, mehr: "" };
  }
}

export function protokollSeite(z: SeitenZugang, ich: string): void {
  z.inhalt.append(el("p", "gr-hinweis", "Wer hat wann was getan? Das Protokoll sehen nur Mitglieder, die diese Gruppe mitverwalten. Einträge bleiben 90 Tage."));
  const liste = el("div", "kn-protokoll"), unten = el("div", "gsra-dialog-actions");
  let vor: number | null = null, tag = "";
  const mehr = knopf("Weitere laden", "secondary", () => void laden());
  unten.append(mehr);
  unten.hidden = true;
  z.inhalt.append(liste, unten);
  const laden = async () => {
    mehr.disabled = true;
    const antwort = await holen<Eintrag[]>("group_log_list", { _chat: z.chat.id, _vor: vor });
    mehr.disabled = false;
    if (!antwort) return;
    const neu = antwort.data ?? [];
    for (const e of neu) {
      const d = new Date(e.am), heute = d.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
      if (heute !== tag) liste.append(el("h4", "", (tag = heute)));
      const { icon, satz, mehr: dazu } = protokollSatz(e, ich), zeile = el("div", "kn-eintrag"), t = el("div", "gr-rolle-name");
      t.append(el("span", "", satz));
      if (dazu) t.append(el("small", "", dazu));
      zeile.append(symbol(icon), t, el("time", "", d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })));
      liste.append(zeile);
      vor = e.id;
    }
    unten.hidden = neu.length < 50;
    if (!liste.childElementCount) liste.append(el("p", "gr-leer", "Noch keine Einträge."));
  };
  void laden();
}
