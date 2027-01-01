// Rollen einer Gruppe (SQL 091): anlegen mit Vorlagen, Rechte in vier Bereichen, Rollen zum Selbstwählen, auf Zeit und zum
// Erwähnen, dazu Spitznamen, der Schutz vor Werbung und eine fertige Struktur für Rennteams. Jede Änderung prüft die Datenbank.

import { auswahlFeld, el, fenster, holen, kleinerKnopf, knopf, RECHTE, RECHTE_BEREICHE, rechteText, rufen, schalter, symbol, textFeld, toast, w, zeit, type Recht } from "./gruppen-fenster";

export interface Rolle { id: string; name: string; color: string; rang: number; rechte: Recht[]; selbst?: boolean; erwaehnbar?: boolean; getrennt?: boolean }
export interface Zugang {
  chat: { id: string; title: string };
  inhalt: HTMLElement;
  rang: number;
  rollen: Rolle[];
  darf: (r: Recht) => boolean;
  /** Wie viele Mitglieder haben diese Rolle? */
  zahl: (rolle: string) => number;
  auffrischen: () => Promise<void>;
  /** Die Rollenliste wieder zeigen */
  zurueck: () => void;
}
const FARBEN = ["#ffcc00", "#ff8a3d", "#ff6b6b", "#ff7ac6", "#b794ff", "#6ea8ff", "#4dd0e1", "#5ddb8f", "#c6e05a", "#c9d3df"];
/** Nur diese Rechte darf eine Rolle haben, die sich jeder selbst geben kann */
export const MITMACHEN: Recht[] = ["schreiben", "dateien", "links", "reagieren", "umfragen", "sprechen", "video", "spitzname", "einladen"];

interface Vorlage { name: string; icon: string; erklaert: string; color: string; rechte: Recht[]; getrennt?: true; erwaehnbar?: true; selbst?: true }
const MIT: Recht[] = ["schreiben", "dateien", "links", "reagieren", "umfragen", "sprechen", "video", "spitzname"];
export const VORLAGEN: Vorlage[] = [
  { name: "Teamleitung", icon: "fa-crown", erklaert: "Verwaltet Gruppe, Kanäle und Rollen", color: "#ffcc00", rechte: [...MIT, "einladen", "anpinnen", "alle", "langsam_frei", "loeschen", "stumm", "entfernen", "sprachleitung", "spitznamen", "protokoll", "kanaele", "gruppe", "rollen"], getrennt: true, erwaehnbar: true },
  { name: "Moderator", icon: "fa-shield-halved", erklaert: "Hält Ordnung: löschen, stummschalten, sperren", color: "#6ea8ff", rechte: [...MIT, "anpinnen", "langsam_frei", "loeschen", "stumm", "entfernen", "sprachleitung", "protokoll"], getrennt: true, erwaehnbar: true },
  { name: "Rennleitung", icon: "fa-flag-checkered", erklaert: "Kündigt an, pinnt an und leitet den Funk", color: "#ff8a3d", rechte: [...MIT, "anpinnen", "alle", "langsam_frei", "sprachleitung"], getrennt: true, erwaehnbar: true },
  { name: "Ingenieur", icon: "fa-screwdriver-wrench", erklaert: "Setups und Strategie, pinnt Wichtiges an", color: "#4dd0e1", rechte: [...MIT, "anpinnen"], getrennt: true, erwaehnbar: true },
  { name: "Coach", icon: "fa-graduation-cap", erklaert: "Hilft den anderen, schneller zu werden", color: "#b794ff", rechte: [...MIT, "anpinnen"], getrennt: true, erwaehnbar: true },
  { name: "Fahrer", icon: "fa-helmet-safety", erklaert: "Gehört zum Team und macht überall mit", color: "#5ddb8f", rechte: MIT, getrennt: true, erwaehnbar: true },
  { name: "Gast", icon: "fa-user", erklaert: "Nur ein Schild, keine zusätzlichen Rechte", color: "#c9d3df", rechte: [] },
];

// ---------------------------------------------------------------------------------------------------------------------
// Liste der Rollen
// ---------------------------------------------------------------------------------------------------------------------
export function rollenSeite(z: Zugang): void {
  z.inhalt.append(el("p", "gr-hinweis", "Oben steht die höchste Rolle. Wer eine Rolle hat, kann nur gegenüber Personen und Rollen darunter handeln. Gründer und Gruppenadmins stehen immer darüber und haben alle Rechte."));
  const liste = el("div", "gr-rollen");
  z.rollen.forEach((r, i) => {
    const zeile = el("div", "gr-rolle"), punkt = el("span", "gr-punkt"), name = el("div", "gr-rolle-name"), unter = r.rang < z.rang, zahl = z.zahl(r.id), nachbar = z.rollen[i - 1];
    punkt.style.background = r.color;
    const besonders = r.rechte.filter((x) => !MITMACHEN.includes(x));
    name.append(el("strong", "", r.name), el("small", "", [`${zahl} ${zahl === 1 ? "Mitglied" : "Mitglieder"}`, r.selbst ? "zum Selbstwählen" : "", besonders.length > 4 ? `${rechteText(besonders.slice(0, 3))} und ${besonders.length - 3} weitere` : rechteText(besonders)].filter(Boolean).join(" · ")));
    const schieben = async (hoch: boolean) => { if (await rufen("group_role_move", { _chat: z.chat.id, _id: r.id, _hoch: hoch })) await z.auffrischen(); };
    zeile.append(punkt, name,
      kleinerKnopf("fa-arrow-up", "Nach oben", r.name, unter && Boolean(nachbar) && nachbar.rang < z.rang, () => void schieben(true)),
      kleinerKnopf("fa-arrow-down", "Nach unten", r.name, unter && i < z.rollen.length - 1, () => void schieben(false)),
      kleinerKnopf("fa-pen", "Bearbeiten", r.name, unter, () => rolleBearbeiten(z, r)));
    liste.append(zeile);
  });
  const unten = el("div", "gsra-dialog-actions");
  if (!z.rollen.length) {
    liste.append(el("p", "gr-leer", "Noch keine Rollen. Übernimm eine fertige Struktur für dein Team oder lege eine eigene Rolle an."));
    if (z.darf("kanaele") && z.darf("gruppe")) unten.append(knopf("Fertige Struktur", "secondary", () => strukturFenster(z)));
  }
  unten.append(knopf("Neue Rolle", "primary", () => rolleBearbeiten(z, null)));
  z.inhalt.append(liste, unten);
}

export function rolleBearbeiten(z: Zugang, r: Rolle | null): void {
  z.inhalt.replaceChildren(el("h4", "", r ? "Rolle bearbeiten" : "Neue Rolle"));
  const name = textFeld("Name der Rolle", 24, r?.name ?? "");
  let farbe = r?.color ?? FARBEN[z.rollen.length % FARBEN.length];
  const schild = el("span", "gr-schild gr-vorschau"), farben = el("div", "gr-farben");
  const zeigen = () => {
    schild.textContent = name.value.trim() || "Deine Rolle";
    schild.style.setProperty("--rolle", farbe);
    farben.querySelectorAll<HTMLElement>("button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.farbe === farbe)));
  };
  farben.setAttribute("role", "radiogroup");
  farben.setAttribute("aria-label", "Farbe");
  const farbeDazu = (f: string) => {
    if (farben.querySelector(`[data-farbe="${f}"]`)) return;
    const b = el("button");
    b.type = "button";
    b.dataset.farbe = f;
    b.style.background = f;
    b.setAttribute("role", "radio");
    b.setAttribute("aria-label", `Farbe ${f}`);
    b.addEventListener("click", () => { farbe = f; zeigen(); });
    farben.append(b);
  };
  for (const f of new Set([...FARBEN, farbe])) farbeDazu(f);
  const eigene = el("label", "gr-eigene"), waehler = el("input");
  waehler.type = "color";
  waehler.value = farbe;
  waehler.addEventListener("input", () => { farbe = waehler.value.toLowerCase(); zeigen(); });
  eigene.title = "Eigene Farbe";
  eigene.append(symbol("fa-palette"), waehler);
  name.addEventListener("input", zeigen);

  // Vorlagen füllen alles aus, was man selbst vergeben darf
  const felder = new Map<Recht, HTMLInputElement>();
  const vorlagen = el("div", "gr-vorlagen");
  for (const v of r ? [] : VORLAGEN) {
    const b = el("button", "", v.name);
    b.type = "button";
    b.title = v.erklaert;
    b.prepend(symbol(v.icon));
    b.addEventListener("click", () => {
      name.value = v.name;
      name.classList.remove("invalid");
      farbe = v.color;
      for (const [id, f] of felder) if (z.darf(id)) f.checked = v.rechte.includes(id);
      selbst.feld.checked = false;
      getrennt.feld.checked = Boolean(v.getrennt);
      erwaehnbar.feld.checked = Boolean(v.erwaehnbar);
      sperren();
      zeigen();
    });
    vorlagen.append(b);
  }
  const selbst = schalter("Zum Selbstwählen", "Jedes Mitglied kann sich diese Rolle selbst geben, zum Beispiel „GT3“ oder „Formel“. Nur mit Mitmach-Rechten", r?.selbst ?? false, true, "selbst");
  const erwaehnbar = schalter("Mit @ erwähnen", "Alle dürfen die ganze Rolle auf einmal benachrichtigen", r?.erwaehnbar ?? false, true, "erwaehnbar");
  const getrennt = schalter("In der Mitgliederliste eigener Abschnitt", "Diese Mitglieder stehen unter dem Namen der Rolle zusammen", r?.getrennt ?? false, true, "getrennt");
  const sperren = () => { for (const [id, f] of felder) { const zu = selbst.feld.checked && !MITMACHEN.includes(id); if (zu) f.checked = false; f.disabled = zu || !z.darf(id); } };
  selbst.feld.addEventListener("change", sperren);

  if (!r) z.inhalt.append(el("small", "gr-vorzeile", "Schnell anfangen mit einer Vorlage:"), vorlagen);
  const kopf = el("div", "gr-rollenkopf");
  kopf.append(name, schild);
  const farbzeile = el("div", "gr-farbzeile");
  farbzeile.append(farben, eigene);
  z.inhalt.append(kopf, farbzeile, selbst.zeile, erwaehnbar.zeile, getrennt.zeile);
  for (const [bereich, titel, icon] of RECHTE_BEREICHE) {
    const kasten = el("details", "gr-bereich"), auf = el("summary"), zahl = el("span", "gr-zahl"), rechte = RECHTE.filter((x) => x.bereich === bereich);
    auf.append(symbol(icon), el("strong", "", titel), zahl);
    kasten.append(auf);
    const zaehlen = () => { zahl.textContent = `${rechte.filter((x) => felder.get(x.id)?.checked).length} von ${rechte.length}`; };
    for (const x of rechte) {
      const f = schalter(x.text, x.erklaert, r?.rechte.includes(x.id) ?? MIT.includes(x.id), z.darf(x.id), x.id);
      felder.set(x.id, f.feld);
      kasten.append(f.zeile);
    }
    zaehlen();
    kasten.addEventListener("change", zaehlen);
    vorlagen.addEventListener("click", () => queueMicrotask(zaehlen));
    selbst.feld.addEventListener("change", () => queueMicrotask(zaehlen));
    z.inhalt.append(kasten);
  }
  sperren();
  zeigen();

  const unten = el("div", "gsra-dialog-actions");
  if (r) unten.append(knopf("Löschen", "secondary", async () => {
    const ja = await w.showDialog({ icon: "fa-trash", title: "Rolle löschen?", message: `„${r.name}“ wird allen Mitgliedern entzogen.`, confirmText: "Löschen", cancelText: "Abbrechen", danger: true });
    if (ja && await rufen("group_role_delete", { _chat: z.chat.id, _id: r.id }, "Rolle gelöscht.")) await z.auffrischen();
  }));
  const sichern = knopf("Speichern", "primary", async () => {
    if (!name.value.trim()) { name.classList.add("invalid"); name.focus(); return; }
    sichern.disabled = true;
    const werte = { name: name.value, color: farbe, rechte: [...felder].filter(([, f]) => f.checked).map(([id]) => id), selbst: selbst.feld.checked, erwaehnbar: erwaehnbar.feld.checked, getrennt: getrennt.feld.checked };
    const ok = await rufen("group_rolle_speichern", { _chat: z.chat.id, _id: r?.id ?? null, _werte: werte }, r ? "Rolle gespeichert." : "Rolle angelegt.");
    sichern.disabled = false;
    if (ok) await z.auffrischen();
  });
  unten.append(knopf("Zurück", "secondary", z.zurueck), sichern);
  z.inhalt.append(unten);
  name.focus();
}

// ---------------------------------------------------------------------------------------------------------------------
// Fertige Struktur für ein Rennteam: Rollen, Kanäle und Sprachräume auf einmal
// ---------------------------------------------------------------------------------------------------------------------
const STRUKTUR_ROLLEN = ["Teamleitung", "Rennleitung", "Ingenieur", "Fahrer"];
const STRUKTUR_KANAELE: { name: string; thema: string; alle: number; schreiben?: string[]; raum?: true }[] = [
  { name: "Ankündigungen", thema: "Termine und Neuigkeiten, nur die Leitung schreibt", alle: 1, schreiben: ["Teamleitung", "Rennleitung"] },
  { name: "Setups", thema: "Setups teilen und besprechen", alle: 2 },
  { name: "Rennen", thema: "Strategie, Stints und Einteilung", alle: 2 },
  { name: "Boxenfunk", thema: "Sprachraum für Training und Rennen", alle: 2, raum: true },
];
function strukturFenster(z: Zugang): void {
  const { box, zu } = fenster("Fertige Struktur für dein Team", "fa-sitemap"), liste = el("div", "gr-struktur");
  box.append(el("p", "gr-hinweis", "Das wird angelegt. Danach kannst du alles ändern oder löschen."));
  for (const n of STRUKTUR_ROLLEN) { const v = VORLAGEN.find((x) => x.name === n)!, p = el("div"); p.append(symbol(v.icon), el("strong", "", v.name), el("small", "", v.erklaert)); liste.append(p); }
  for (const k of STRUKTUR_KANAELE) { const p = el("div"); p.append(symbol(k.raum ? "fa-volume-high" : k.alle === 1 ? "fa-bullhorn" : "fa-hashtag"), el("strong", "", k.name), el("small", "", k.thema)); liste.append(p); }
  const unten = el("div", "gsra-dialog-actions"), los = knopf("Jetzt anlegen", "primary", async () => {
    los.disabled = true;
    los.textContent = "Wird angelegt …";
    const ids = new Map<string, string>();
    for (const n of STRUKTUR_ROLLEN) {
      const v = VORLAGEN.find((x) => x.name === n)!;
      const a = await holen<string>("group_rolle_speichern", { _chat: z.chat.id, _id: null, _werte: { name: v.name, color: v.color, rechte: v.rechte.filter(z.darf), selbst: false, erwaehnbar: Boolean(v.erwaehnbar), getrennt: Boolean(v.getrennt) } });
      if (!a) { zu(); await z.auffrischen(); return; }
      ids.set(n, String(a.data));
    }
    for (const k of STRUKTUR_KANAELE) {
      const rechte = [{ rolle: null as string | null, stufe: k.alle }, ...(k.schreiben ?? []).map((n) => ({ rolle: ids.get(n) ?? null, stufe: 2 })).filter((x) => x.rolle)];
      const ok = k.raum ? await rufen("group_raum_neu", { _chat: z.chat.id, _name: k.name, _thema: k.thema, _rechte: rechte }) : await rufen("group_channel_save", { _chat: z.chat.id, _id: null, _name: k.name, _thema: k.thema, _langsam: null, _rechte: rechte });
      if (!ok) { zu(); await z.auffrischen(); return; }
    }
    zu();
    toast("Fertig. Vergib die Rollen jetzt in der Mitgliederliste.", "success");
    await z.auffrischen();
  });
  unten.append(knopf("Abbrechen", "secondary", zu), los);
  box.append(liste, unten);
}

// ---------------------------------------------------------------------------------------------------------------------
// Schutz: Langsam-Modus, Links von Neuen, verbotene Wörter
// ---------------------------------------------------------------------------------------------------------------------
const LANGSAM: [number, string][] = [[0, "Aus"], [5, "5 Sekunden"], [10, "10 Sekunden"], [30, "30 Sekunden"], [60, "1 Minute"], [300, "5 Minuten"], [900, "15 Minuten"], [3600, "1 Stunde"]];
const LINKS: [number, string][] = [[0, "Sofort"], [1, "Nach 1 Stunde in der Gruppe"], [24, "Nach 1 Tag in der Gruppe"], [72, "Nach 3 Tagen in der Gruppe"], [168, "Nach 7 Tagen in der Gruppe"]];
export function schutzSeite(z: Zugang, s: { langsam: number; links_warten?: number; wortfilter?: string[] | null }): void {
  const langsam = auswahlFeld("Langsam-Modus", "So lange wartet jedes Mitglied zwischen zwei Nachrichten", LANGSAM, s.langsam), links = auswahlFeld("Neue Mitglieder dürfen Links senden", "Hält Werbe-Konten fern, die nur kurz beitreten", LINKS, s.links_warten ?? 0);
  const feld = el("label", "gr-feld"), text = el("textarea");
  text.rows = 4;
  text.maxLength = 3000;
  text.value = (s.wortfilter ?? []).join("\n");
  text.placeholder = "Ein Wort oder Ausdruck je Zeile";
  feld.append(el("strong", "", "Verbotene Wörter"), el("small", "", "Nachrichten mit diesen Wörtern werden nicht gesendet. Die Liste sehen nur, wer die Gruppe verwaltet"), text);
  const unten = el("div", "gsra-dialog-actions"), sichern = knopf("Speichern", "primary", async () => {
    sichern.disabled = true;
    const ok = await rufen("group_einstellungen_speichern", { _chat: z.chat.id, _werte: { langsam: Number(langsam.wahl.value), links_warten: Number(links.wahl.value), wortfilter: text.value.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean) } }, "Schutz gespeichert.");
    sichern.disabled = false;
    if (ok) await z.auffrischen();
  });
  unten.append(sichern);
  z.inhalt.append(langsam.feld, links.feld, feld, unten);
}

// ---------------------------------------------------------------------------------------------------------------------
// Rollen vergeben (auch auf Zeit), selbst wählen, Spitznamen
// ---------------------------------------------------------------------------------------------------------------------
const DAUER: [string, string][] = [["", "für immer"], ["1", "für 1 Stunde"], ["24", "für 1 Tag"], ["168", "für 7 Tage"], ["720", "für 30 Tage"]];
export function rollenVergeben(z: Omit<Zugang, "inhalt" | "zahl" | "zurueck">, m: { user_id: string; username: string }, hat: { rollen: string[]; bis?: Record<string, string> }): void {
  const { box } = fenster(`Rollen von ${m.username}`, "fa-tags");
  for (const r of z.rollen) {
    const an = hat.rollen.includes(r.id), moeglich = r.rang < z.rang && r.rechte.every(z.darf), bis = hat.bis?.[r.id];
    const f = schalter(r.name, [bis ? `noch bis ${zeit(bis)}` : "", rechteText(r.rechte.filter((x) => !MITMACHEN.includes(x))) || "keine besonderen Rechte"].filter(Boolean).join(" · "), an, moeglich, r.id);
    if (!moeglich) f.zeile.title = "Diese Rolle kannst du nicht vergeben.";
    f.zeile.style.setProperty("--rolle", r.color);
    f.zeile.classList.add("gr-mit-farbe");
    const dauer = el("select", "gr-dauer");
    dauer.setAttribute("aria-label", `Dauer für ${r.name}`);
    for (const [wert, text] of DAUER) dauer.append(new Option(text, wert));
    dauer.hidden = !moeglich;
    const setzen = async (ein: boolean) => {
      f.feld.disabled = dauer.disabled = true;
      const ok = await rufen("group_rolle_vergeben", { _chat: z.chat.id, _user: m.user_id, _role: r.id, _an: ein, _stunden: ein && dauer.value ? Number(dauer.value) : null });
      f.feld.disabled = dauer.disabled = false;
      if (ok) await z.auffrischen(); else f.feld.checked = !ein;
    };
    f.feld.addEventListener("change", () => void setzen(f.feld.checked));
    dauer.addEventListener("change", () => { if (f.feld.checked) void setzen(true); });
    dauer.addEventListener("click", (e) => e.preventDefault()); // der Klick gehört der Liste, nicht dem Schalter darum
    f.zeile.insertBefore(dauer, f.feld);
    box.append(f.zeile);
  }
}

export function selbstWaehlen(chat: { id: string; title: string }, rollen: Rolle[], meine: string[], nachher: () => Promise<void>): void {
  const { box } = fenster("Meine Rollen", "fa-tags");
  box.append(el("p", "gr-hinweis", `Zeig in „${chat.title}“, was zu dir passt. Das kannst du jederzeit ändern.`));
  for (const r of rollen.filter((x) => x.selbst)) {
    const f = schalter(r.name, "", meine.includes(r.id), true, r.id);
    f.zeile.style.setProperty("--rolle", r.color);
    f.zeile.classList.add("gr-mit-farbe");
    f.feld.addEventListener("change", async () => {
      f.feld.disabled = true;
      const ok = await rufen("group_rolle_selbst", { _chat: chat.id, _role: r.id, _an: f.feld.checked });
      f.feld.disabled = false;
      if (ok) await nachher(); else f.feld.checked = !f.feld.checked;
    });
    box.append(f.zeile);
  }
}

export async function spitznameFenster(chat: { id: string; title: string }, m: { user_id: string; username: string }, jetzt: string, ich: boolean, nachher: () => Promise<void>): Promise<void> {
  const { box, zu } = fenster(ich ? "Mein Name in dieser Gruppe" : `Spitzname für ${m.username}`, "fa-signature"), feld = textFeld(m.username, 32, jetzt);
  box.append(el("p", "gr-hinweis", "Gilt nur hier. Im Profil bleibt der echte Name sichtbar. Leer lassen: wieder der echte Name."), feld);
  const unten = el("div", "gsra-dialog-actions"), sichern = knopf("Speichern", "primary", async () => {
    sichern.disabled = true;
    const ok = await rufen("group_spitzname", { _chat: chat.id, _user: m.user_id, _name: feld.value.trim() }, feld.value.trim() ? "Name gespeichert." : "Es gilt wieder der echte Name.");
    sichern.disabled = false;
    if (ok) { zu(); await nachher(); }
  });
  feld.addEventListener("keydown", (e) => { if (e.key === "Enter") sichern.click(); });
  unten.append(knopf("Abbrechen", "secondary", zu), sichern);
  box.append(unten);
  feld.focus();
}
