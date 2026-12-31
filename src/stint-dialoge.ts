// GSRA – Stint-Planer: Dialoge für einen Stint, die Zeiten der Fahrer und das Weitergeben des Plans.
import { auswahl, beschriftet, dauerText, eingabe, el, fenster, frage, icon, knopf, komma, kurz, liter, mehrzahl, rundenzeitText, startZeit, toast, uhr, zeitLesen, zeitpunkt } from "./stint-bausteine";
import { kalenderDatei, LEERER_STINT, MAX_EIGENE, teilen, zahl, type EigenerStint, type Ergebnis, type Plan, type Tempo } from "./stint-rechnung";

const TEMPO: ReadonlyArray<readonly [Tempo, string]> = [["normal", "Normal"], ["sparen", "Sprit sparen"], ["nass", "Nass"]];

/** Stint anlegen (i = null) oder ändern. setzen bekommt die neue Liste der eigenen Stints. */
export function stintDialog(p: Plan, e: Ergebnis, i: number | null, setzen: (eigene: EigenerStint[], was: string) => void): void {
  const alt = i == null ? LEERER_STINT : p.eigene[i] ?? LEERER_STINT, s = i == null ? null : e.stints[i] ?? null;
  const f = fenster(i == null ? "Stint anlegen" : `Stint ${i + 1}`, "sp-stint-dialog"), felder = el("div", "sp-felder");
  const fahrer = auswahl([["", "Automatisch wählen"], ...p.fahrer.map((x, k) => [String(k), x.name] as const)], alt.fahrer == null ? "" : String(alt.fahrer));
  const laenge = auswahl([["voll", "So lang der Tank reicht"], ["runden", "Runden"], ["minuten", "Minuten"]], alt.runden == null ? "voll" : "runden");
  const wert = eingabe(alt.runden == null ? "" : String(alt.runden), "z. B. 25", { max: 5 }), wertFeld = beschriftet("Anzahl", wert);
  const reifen = auswahl([["", "Automatisch"], ["ja", "Neue Reifen"], ["nein", "Reifen bleiben drauf"]], alt.reifen == null ? "" : alt.reifen ? "ja" : "nein");
  const sprit = eingabe(alt.sprit == null ? "" : komma(alt.sprit), s ? `automatisch (${komma(s.spritStart)})` : "automatisch", { max: 6 });
  const tempo = auswahl(TEMPO, alt.tempo), eigenZeit = eingabe(alt.rundenzeit == null ? "" : rundenzeitText(alt.rundenzeit), s ? `automatisch (${rundenzeitText(s.rundenzeit)})` : "automatisch");
  const spotter = auswahl([["", "Niemand eingetragen"], ...p.fahrer.map((x, k) => [String(k), x.name] as const)], alt.spotter == null ? "" : String(alt.spotter));
  const notiz = eingabe(alt.notiz, "z. B. Regen erwartet, Helm bereitlegen", { zahl: false, max: 120 });
  const platz = auswahl([...p.eigene.map((_, k) => [String(k), `Vor Stint ${k + 1}`] as const), [String(p.eigene.length), "Am Ende"] as const], String(e.offen || !p.eigene.length ? p.eigene.length : p.eigene.length - 1));
  const zeige = () => { wertFeld.hidden = laenge.value === "voll"; if (laenge.value !== "voll" && !wert.value && s) wert.value = laenge.value === "runden" ? String(s.runden) : String(Math.round((s.ende - s.start) / 60)); };
  laenge.addEventListener("change", () => { wert.value = ""; zeige(); wert.focus(); });
  zeige();
  felder.append(beschriftet("Fahrer", fahrer, "sp-breit"), beschriftet("Länge", laenge), wertFeld, beschriftet("Reifen beim Stopp davor", reifen), beschriftet("Sprit zu Beginn (l)", sprit));
  if (i == null && p.eigene.length) felder.append(beschriftet("Wo einfügen?", platz, "sp-breit"));
  const mehr = el("details", "sp-mehr"), innen = el("div", "sp-felder");
  mehr.append(el("summary", "", "Tempo, Spotter und Notiz"), innen);
  mehr.open = alt.tempo !== "normal" || alt.rundenzeit != null || alt.spotter != null || Boolean(alt.notiz);
  innen.append(beschriftet("Tempo", tempo), beschriftet("Rundenzeit", eigenZeit), beschriftet("Spotter", spotter, "sp-breit"), beschriftet("Notiz", notiz, "sp-breit"));
  f.inhalt.append(felder, mehr);

  const fertig = () => {
    const nr = (v: string) => (v === "" ? null : Number(v)), lt = p.fahrer[Number(fahrer.value)]?.rundenzeit ?? s?.rundenzeit ?? p.rundenzeit;
    let runden: number | null = null;
    if (laenge.value !== "voll") {
      const n = Number(wert.value.replace(",", "."));
      if (!(n > 0)) { toast(`Bitte trage ein, wie viele ${laenge.value === "runden" ? "Runden" : "Minuten"} der Stint dauert.`, "error"); wert.focus(); return; }
      runden = Math.max(1, Math.round(laenge.value === "runden" ? n : (n * 60) / lt));
    }
    const eigenText = eigenZeit.value.trim(), zeit = eigenText ? zeitLesen(eigenText) : null;
    if (eigenText && zeit == null) { toast("Bitte gib die Rundenzeit so ein: 1:45.3", "error"); mehr.open = true; eigenZeit.focus(); return; }
    const neu: EigenerStint = {
      fahrer: nr(fahrer.value), runden, reifen: reifen.value === "" ? null : reifen.value === "ja", sprit: sprit.value.trim() ? zahl(sprit.value, 0, p.tank, NaN) : null,
      tempo: tempo.value as Tempo, rundenzeit: zeit, spotter: nr(spotter.value), notiz: notiz.value.trim(), ist: alt.ist,
    };
    if (neu.sprit != null && Number.isNaN(neu.sprit)) { toast("Bitte gib den Sprit in Litern ein.", "error"); sprit.focus(); return; }
    const liste = [...p.eigene];
    if (i == null) liste.splice(Number(platz.value), 0, neu); else liste[i] = neu;
    f.zu();
    setzen(liste, i == null ? "Stint angelegt" : "Stint geändert");
  };
  const speichern = el("button", "gsra-dialog-btn primary", i == null ? "Anlegen" : "Fertig");
  speichern.type = "button";
  speichern.addEventListener("click", fertig);
  f.inhalt.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && (ev.target as HTMLElement).tagName === "INPUT") { ev.preventDefault(); fertig(); } });

  if (i != null) {
    const reihe = el("div", "sp-dialog-taten"), tun = (neu: EigenerStint[], was: string) => { f.zu(); setzen(neu, was); }, platzDa = p.eigene.length < MAX_EIGENE;
    if (platzDa) reihe.append(knopf("sp-link", "fa-plus", "Davor einfügen", () => tun([...p.eigene.slice(0, i), { ...LEERER_STINT }, ...p.eigene.slice(i)], "Stint eingefügt")),
      knopf("sp-link", "fa-copy", "Verdoppeln", () => tun([...p.eigene.slice(0, i + 1), { ...p.eigene[i], ist: null }, ...p.eigene.slice(i + 1)], "Stint verdoppelt")));
    if (platzDa && s && s.runden > 1 && !alt.ist) reihe.append(knopf("sp-link", "fa-scissors", "Teilen", () => tun(teilen(p.eigene, i, s.runden), "Stint geteilt")));
    if (alt.ist) reihe.append(knopf("sp-link", "fa-clock-rotate-left", "Echte Zeit entfernen", () => tun(p.eigene.map((x, k) => (k >= i ? { ...x, ist: null } : x)), "Echte Zeit entfernt")));
    reihe.append(knopf("sp-link gefahr", "fa-trash", "Löschen", () => tun(p.eigene.filter((_, k) => k !== i), "Stint gelöscht")));
    f.inhalt.append(reihe);
  }
  f.fuss.append(speichern);
  fahrer.focus();
}

/** Wann kann wer? Eine Spalte je Rennstunde in der eigenen Ortszeit; Klicken oder Ziehen ändert die Felder */
export function zeitenDialog(p: Plan, dauer: number, setzen: (kann: string[]) => void): void {
  const f = fenster("Wer kann wann fahren?", "sp-zeiten-dialog"), n = Math.min(48, Math.max(1, Math.ceil(dauer / 3600 - 0.17))), s0 = startZeit(p);
  const kann = p.fahrer.map((x) => x.kann.padEnd(n, "j").split("")), NAME = { j: "kann", v: "vielleicht", n: "kann nicht" } as const, ZEICHEN = { j: "", v: "?", n: "✕" } as const;
  f.inhalt.append(el("p", "sp-hilfe", `Klicke auf eine Stunde oder ziehe darüber: kann, kann nicht, vielleicht. Der Planer teilt danach ein.${s0 == null ? " Trägst du beim Rennen den Start ein, stehen hier echte Uhrzeiten." : " Alle Zeiten sind in deiner Ortszeit."}`));
  const rahmen = el("div", "sp-zeiten-rahmen"), tafel = el("table", "sp-zeiten"), kopf = el("tr");
  kopf.append(el("th", "", "Fahrer"));
  const stunde = (h: number) => (s0 == null ? `${h}–${h + 1} h` : uhr(s0 + h * 3600_000));
  for (let h = 0; h < n; h++) { const th = el("th", "", s0 == null ? String(h + 1) : stunde(h)); if (s0 == null) th.title = `Rennstunde ${h + 1}`; kopf.append(th); }
  tafel.append(el("thead")); tafel.tHead?.append(kopf);
  const leib = el("tbody");
  let malen: "j" | "v" | "n" | null = null;
  const zeigen = (b: HTMLButtonElement, i: number, h: number) => {
    const z = kann[i][h] as "j" | "v" | "n";
    b.dataset.kann = z; b.textContent = ZEICHEN[z];
    b.setAttribute("aria-label", `${p.fahrer[i].name}, ${s0 == null ? `Rennstunde ${h + 1}` : stunde(h)}: ${NAME[z]}`);
  };
  p.fahrer.forEach((x, i) => {
    const tr = el("tr"), th = el("th", "", x.name);
    th.scope = "row";
    tr.append(th);
    for (let h = 0; h < n; h++) {
      const td = el("td"), b = el("button");
      b.type = "button";
      zeigen(b, i, h);
      const setze = (z: "j" | "v" | "n") => { kann[i][h] = z; zeigen(b, i, h); };
      const weiter = () => ({ j: "n", n: "v", v: "j" }[kann[i][h]] as "j" | "v" | "n");
      b.addEventListener("pointerdown", (e) => { if (e.button) return; if (e.pointerType === "touch") return; malen = weiter(); setze(malen); if (b.hasPointerCapture(e.pointerId)) b.releasePointerCapture(e.pointerId); });
      b.addEventListener("pointerenter", () => { if (malen) setze(malen); });
      b.addEventListener("click", (e) => { if (e.detail === 0 || (e as PointerEvent).pointerType === "touch") setze(weiter()); }); // Tastatur und Finger
      td.append(b);
      tr.append(td);
    }
    leib.append(tr);
  });
  f.huelle.addEventListener("pointerup", () => { malen = null; });
  f.huelle.addEventListener("pointerleave", () => { malen = null; });
  tafel.append(leib);
  rahmen.append(tafel);
  const legende = el("p", "sp-legende");
  for (const z of ["j", "v", "n"] as const) { const q = el("span", "", ZEICHEN[z]); q.dataset.kann = z; legende.append(q, ` ${NAME[z]} `); }
  f.inhalt.append(rahmen, legende);
  const fertig = el("button", "gsra-dialog-btn primary", "Fertig");
  fertig.type = "button";
  fertig.addEventListener("click", () => { f.zu(); setzen(kann.map((k) => k.join("").replace(/j+$/, ""))); });
  f.fuss.append(fertig);
}

/** Der Plan als Text für den Team-Chat */
export function planText(p: Plan, e: Ergebnis, name: string): string {
  const kopf = [name, [p.rennen.strecke, p.rennen.fahrzeug].filter(Boolean).join(" · ")].filter(Boolean);
  const s0 = startZeit(p);
  if (s0 != null) kopf.push(`Start: ${new Date(s0).toLocaleString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} Uhr`);
  const zeilen = e.stints.map((s, i) => {
    const eigen = p.art === "eigen" ? p.eigene[i] : undefined, spotter = eigen?.spotter == null ? "" : ` · Spotter ${p.fahrer[eigen.spotter]?.name ?? ""}`;
    return `${s.nr}. ${s.fahrer} · ${zeitpunkt(p, s.start, e.rennzeit)}–${zeitpunkt(p, s.ende, e.rennzeit)} · ${mehrzahl(s.runden, "Runde", "Runden")} · ${liter(s.spritStart)}${i && s.reifenNeu ? " · neue Reifen" : ""}${spotter}${eigen?.notiz ? ` · ${eigen.notiz}` : ""}`;
  });
  return [...kopf, "", ...zeilen, "", `${mehrzahl(Math.max(0, e.stints.length - 1), "Boxenstopp", "Boxenstopps")} · ${mehrzahl(e.runden, "Runde", "Runden")} · ${dauerText(e.rennzeit)}`].join("\n");
}

async function kalender(p: Plan, e: Ergebnis, name: string, ich: string): Promise<void> {
  const s0 = startZeit(p);
  if (s0 == null) { toast("Trage zuerst beim Rennen den Start ein, dann stehen echte Uhrzeiten im Kalender.", "info"); return; }
  let wer = p.fahrer.findIndex((f) => ich && f.name.toLowerCase() === ich.toLowerCase());
  if (wer < 0) {
    const wahl = p.fahrer.length === 1 ? "0" : await frage({ icon: "fa-calendar-plus", title: "Wessen Stints?", message: "Für wen soll der Kalender sein?", choices: p.fahrer.map((f, i) => ({ value: String(i), text: f.name })), cancelText: "Abbrechen" });
    if (typeof wahl !== "string") return;
    wer = Number(wahl);
  }
  const termine = e.stints.filter((s) => s.fahrerIdx === wer && !s.gefahren).map((s) => ({
    titel: `Stint ${s.nr}: ${name}`, von: new Date(s0 + s.start * 1000), bis: new Date(s0 + s.ende * 1000),
    text: [`${mehrzahl(s.runden, "Runde", "Runden")}, ${liter(s.spritStart)} im Tank`, p.rennen.strecke, p.rennen.fahrzeug, p.eigene[s.nr - 1]?.notiz ?? ""].filter(Boolean).join("\n"),
  }));
  if (!termine.length) { toast(`${p.fahrer[wer].name} fährt in diesem Plan keinen Stint.`, "info"); return; }
  const adresse = URL.createObjectURL(new Blob([kalenderDatei(termine)], { type: "text/calendar;charset=utf-8" })), a = el("a");
  a.href = adresse;
  a.download = `Stints ${name.replace(/[^\p{L}\p{N} _-]/gu, "").trim().slice(0, 40) || "Rennen"}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(adresse), 10_000);
  toast(`${mehrzahl(termine.length, "Stint", "Stints")} von ${p.fahrer[wer].name} für deinen Kalender gespeichert, mit Erinnerung 15 Minuten vorher.`, "success");
}

/** „Weitergeben“: Link, Text für den Chat oder Kalender */
export function weitergebenDialog(p: Plan, e: Ergebnis, name: string, ich: string, link: () => void): void {
  const f = fenster("Plan weitergeben", "sp-weitergeben"), liste = el("div", "sp-wahl");
  const zeile = (symbol: string, titel: string, hilfe: string, tun: () => void) => {
    const b = el("button", "sp-wahl-knopf"), t = el("span");
    b.type = "button";
    t.append(el("strong", "", titel), el("small", "", hilfe));
    b.append(icon(symbol), t);
    b.addEventListener("click", () => { f.zu(); tun(); });
    liste.append(b);
  };
  zeile("fa-link", "Link kopieren", "Zum Öffnen im Stint-Planer", link);
  zeile("fa-align-left", "Als Text kopieren", "Für den Team-Chat: alle Stints mit Zeiten", () => void navigator.clipboard?.writeText(planText(p, e, name)).then(() => toast("Plan kopiert. Jetzt im Team-Chat einfügen.", "success"), () => toast("Kopieren ist hier nicht möglich.", "error")));
  zeile("fa-calendar-plus", "In den Kalender", "Stints eines Fahrers mit Erinnerung", () => void kalender(p, e, name, ich));
  f.inhalt.append(liste);
}

/** Im Rennen: „Das Auto ist in der Box“ – ab hier rechnet der Plan mit der echten Zeit weiter */
export async function stoppEintragen(p: Plan, e: Ergebnis, stelle: number, sek: number): Promise<EigenerStint[] | null> {
  const s = e.stints[stelle], geschaetzt = Math.max(s.startRunde + 1, Math.round(s.startRunde + (sek - s.start) / s.rundenzeit));
  const antwort = await frage({ icon: "fa-wrench", title: "Auto ist in der Box", message: `Stint ${s.nr} (${s.fahrer}) endet jetzt nach ${kurz(sek - s.start)}. Nach welcher Runde kam das Auto herein?`,
    input: { value: String(geschaetzt), maxLength: 4, inputMode: "numeric" }, confirmText: "Eintragen", cancelText: "Abbrechen" });
  if (typeof antwort !== "string") return null;
  const runde = Math.round(Number(antwort));
  if (!(runde > s.startRunde && runde <= 5000)) { toast(`Die Runde muss über ${s.startRunde} liegen.`, "error"); return null; }
  // Frühere Stints ohne echte Zeit behalten die geplante, damit alles zusammenpasst
  return p.eigene.map((x, i) => (i < stelle ? { ...x, ist: x.ist ?? { zeit: e.stints[i].ende, runde: e.stints[i].startRunde + e.stints[i].runden } } : i === stelle ? { ...x, ist: { zeit: sek, runde } } : x));
}
