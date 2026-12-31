// GSRA – Reiter „Kosten“ in der Moderation (nur Admins mit Zwei-Faktor, SQL 076/077/084 kosten_uebersicht): Was kostet die Seite
// gerade, was kommt herein, und ab wie vielen Abos trägt sie sich? Rechnung in kosten-modell.ts.
import { einnahmen, FAELLE, HOECHSTENS, hochrechnung, KURS, monatskosten, PROBE, UEBRIG, type Fall } from "./kosten-modell.ts";

type Stand = {
  konten: number; aktiv: number; pole: number; alliance: number; personen: number; proben: number; proben_ende: number;
  ki_frei_usd: number; ki_usd: number; ki_heute: number; topf_heute: number; dateien: Record<string, number>; datenbank_gb: number;
  // ab SQL 077
  proben_neu?: number; proben_abo?: number; ki_probe_usd?: number; probe_heute?: number; probe_topf_heute?: number;
  // ab SQL 084
  anruf_an?: boolean; anruf_frei_gb?: number; anruf_abo_gb?: number; anruf_topf_gb?: number; anruf_personen?: number;
};
/** Vermittler für Anrufe: so viel ist im Monat frei, danach kostet jedes Gigabyte (gelesen am 30.12.2026) */
const ANRUF_FREI_GB = 1000, ANRUF_USD_GB = 0.05;
const NAMEN: Record<string, string> = { chat_attachments: "Chat", avatars: "Profilbilder", liveries: "Painter-Bilder", lackierungen: "Lackierungen", sticker: "Sticker und GIFs", aufzeichnungen: "Aufzeichnungen", konto_runden: "Runden im Konto", setups: "Setups" };

const zahl = (n: number, stellen = 0) => n.toLocaleString("de-DE", { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
const euro = (n: number) => `${zahl(n, Math.abs(n) < 100 ? 2 : 0)} €`;
const gb = (n: number) => (n < 1 ? `${zahl(n * 1024)} MB` : `${zahl(n, 1)} GB`);
const neu = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text = ""): HTMLElementTagNameMap[K] => Object.assign(document.createElement(tag), { className: klasse, textContent: text });

function kachel(titel: string, wert: string, text: string): HTMLElement {
  const k = neu("article", "kosten-kachel");
  k.append(neu("small", "", titel), neu("strong", "", wert), neu("p", "", text));
  return k;
}

export async function kostenZeigen(ziel: HTMLElement, client: any): Promise<void> {
  const { data, error } = await client.rpc("kosten_uebersicht");
  if (error || !data) {
    ziel.replaceChildren(neu("div", "admin-empty", /could not find the function|schema cache/i.test(error?.message || "")
      ? "Die Kostenübersicht fehlt noch – bitte 076_kosten_und_stufen.sql in Supabase ausführen." : error?.message || "Die Kostenübersicht ist gerade nicht erreichbar."));
    return;
  }
  const s = data as Stand, abos = s.pole + s.personen, dateien = Object.entries(s.dateien ?? {}).sort((a, b) => b[1] - a[1]), dateienGb = dateien.reduce((x, [, g]) => x + Number(g), 0);
  const frei = Math.max(0, s.aktiv - abos), k = monatskosten(frei, abos);
  const probeUsd = Number(s.ki_probe_usd ?? 0), beendet = s.proben_ende, geblieben = s.proben_abo ?? 0;
  const anrufGb = Number(s.anruf_frei_gb ?? 0) + Number(s.anruf_abo_gb ?? 0), anrufEuro = Math.max(0, anrufGb - ANRUF_FREI_GB) * ANRUF_USD_GB * KURS;
  const kosten = (k.gesamt - k.ki - k.probe + Number(s.ki_frei_usd) + probeUsd) * KURS + anrufEuro, herein = s.pole * UEBRIG.pole + s.alliance * UEBRIG.alliance;

  const kacheln = neu("div", "kosten-kacheln");
  kacheln.append(
    kachel("Mitglieder", zahl(s.konten), `${zahl(s.aktiv)} waren in den letzten 30 Tagen da`),
    kachel("Abos", zahl(s.pole + s.alliance), `${zahl(s.pole)} × Pole, ${zahl(s.alliance)} × Alliance (${zahl(s.personen)} Personen)`),
    kachel("Kosten im Monat", `ca. ${euro(kosten)}`, frei ? `${zahl((kosten / frei) * 100, 1)} Cent je kostenlosem aktivem Mitglied` : "noch keine aktiven Mitglieder"),
    kachel("Übrig aus Abos", euro(herein), herein >= kosten ? `trägt sich – ${euro(herein - kosten)} mehr als die Kosten` : `noch ${euro(kosten - herein)} bis zur Deckung`),
    kachel("KI in 30 Tagen", euro(Number(s.ki_usd) * KURS), `davon ${euro(Number(s.ki_frei_usd) * KURS)} für kostenlose Konten · heute ${euro(Number(s.ki_heute) * KURS)} von höchstens ${euro(Number(s.topf_heute) * KURS)}`),
    kachel("Pole testen gerade", zahl(s.proben), s.ki_probe_usd == null ? "Kosten und Erfolg der Probezeit: bitte 077_probezeit_einmal_je_person.sql ausführen."
      : `${zahl(s.proben_neu ?? 0)} neu in 30 Tagen · KI dafür ${euro(probeUsd * KURS)} (heute ${euro(Number(s.probe_heute ?? 0) * KURS)} von höchstens ${euro(Number(s.probe_topf_heute ?? 0) * KURS)}) · ${beendet ? `${zahl(geblieben)} von ${zahl(beendet)} beendeten haben jetzt ein Abo (${zahl((geblieben / beendet) * 100, 1)} %)` : "noch keine beendet"}`),
    kachel("Anrufe über den Vermittler", s.anruf_an == null ? "–" : gb(anrufGb), s.anruf_an == null ? "Bitte 084_anrufe_vermittlung_je_stufe.sql ausführen." : !s.anruf_an ? "Noch aus. Anrufe laufen direkt zwischen den Geräten und kosten nichts."
      : `in diesem Monat, ${anrufEuro > 0 ? `kostet ${euro(anrufEuro)}` : `kostenlos bis ${zahl(ANRUF_FREI_GB)} GB`} · ${zahl(s.anruf_personen ?? 0)} Personen · kostenlose Konten ${gb(Number(s.anruf_frei_gb))} von höchstens ${zahl(Number(s.anruf_topf_gb))} GB`),
    kachel("Speicher", gb(dateienGb), `${dateien.slice(0, 4).map(([n, g]) => `${NAMEN[n] ?? n} ${gb(Number(g))}`).join(" · ") || "noch leer"} · Datenbank ${gb(Number(s.datenbank_gb))}`),
  );

  const tabelle = neu("table", "kosten-tabelle"), kopf = tabelle.createTHead().insertRow(), rumpf = tabelle.createTBody();
  for (const t of ["Aktive im Monat", "Kosten", "je Mitglied", "nötige Abos", "bei 2 % Abos übrig"]) kopf.append(neu("th", "", t));
  for (const n of [1_000, 10_000, 100_000, 1_000_000, 5_000_000]) {
    const z = hochrechnung(n), zeile = rumpf.insertRow(), rest = z.bei(0.02);
    for (const t of [zahl(n), euro(z.kosten), `${zahl(z.jeMitglied * 100, 1)} Cent`, `${zahl(z.abosNoetig)} (${zahl(z.quoteNoetig * 100, 2)} %)`]) zeile.insertCell().textContent = t;
    zeile.append(neu("td", rest >= 0 ? "gut" : "schlecht", euro(rest)));
  }
  const rahmen = neu("div", "kosten-rahmen");
  rahmen.append(tabelle);
  // Einnahmen in drei Fällen: übrig im Monat, darunter der Umsatz
  const faelle = Object.keys(FAELLE) as Fall[], geld = neu("table", "kosten-tabelle"), geldKopf = geld.createTHead().insertRow(), geldRumpf = geld.createTBody(), geldRahmen = neu("div", "kosten-rahmen");
  for (const t of ["Aktive im Monat", ...faelle.map((f) => FAELLE[f].name)]) geldKopf.append(neu("th", "", t));
  for (const n of [1_000, 10_000, 100_000, 1_000_000, 5_000_000]) {
    const zeile = geldRumpf.insertRow();
    zeile.insertCell().textContent = zahl(n);
    for (const f of faelle) { const e = einnahmen(n, f, false), z = neu("td", e.uebrig >= 0 ? "gut" : "schlecht", euro(e.uebrig)); z.title = `${euro(e.umsatz)} Umsatz aus ${zahl(e.abos)} Abos, ${euro(e.kosten)} Kosten der Seite`; zeile.append(z); }
  }
  geldRahmen.append(geld);
  ziel.replaceChildren(
    kacheln,
    neu("h3", "kosten-titel", "Und wenn es mehr werden?"),
    rahmen,
    neu("h3", "kosten-titel", "Was bleibt im Monat übrig?"),
    geldRahmen,
    neu("p", "kosten-hinweis", `Nur mit Pole und Alliance gerechnet, nach Umsatzsteuer und allen Diensten, vor Gewinnsteuern, Werbung und Gehältern. ${faelle.map((f) => `${FAELLE[f].name}: ${FAELLE[f].text}.`).join(" ")}`),
    neu("p", "kosten-hinweis", `Schätzung mit vorsichtigen Annahmen, Stand der Preise 24.12.2026. Genau steht es in den Rechnungen der Dienste. Ein kostenloses Mitglied löst höchstens ${zahl(HOECHSTENS.kiUsd * KURS * 100, 1)} Cent KI im Monat aus; große Chat-Dateien verschwinden nach 30 Tagen vom Server. Eine Probezeit kostet höchstens ${zahl(PROBE.hoechstensUsd * KURS * 100, 1)} Cent KI und trägt sich, wenn etwa jede ${zahl(Math.floor(UEBRIG.pole / (PROBE.hoechstensUsd * KURS)))}. danach einen Monat Pole nimmt.`),
  );
}
(window as any).gsraKosten = kostenZeigen;
