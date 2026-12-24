// GSRA – Was kostet ein Mitglied, und ab wie vielen Abos trägt sich die Seite? (Auftrag 24.12.2026: Kosten drastisch senken)
// Reine Rechnung ohne Netz: für den Reiter „Kosten“ der Moderation und den Fahrplan, getestet in tests/ui/kosten.test.mjs.
// Es ist eine Schätzung. Feste Annahmen stehen hier an einer Stelle; was die Dienste wirklich berechnen, steht in deren
// Rechnungen. Preise der Dienste in Dollar je Monat, gelesen am 24.12.2026 (Quellen im Fahrplan).

/** 1 Dollar in Euro (vorsichtig gerechnet) */
export const KURS = 0.9;

/** Typisches aktives, kostenloses Mitglied im Monat – eher zu hoch als zu niedrig angesetzt */
export const TYPISCH = {
  anfragen: 4000,        // Datenbank-Anfragen (Lebenszeichen, Seiten, Chat)
  rechenzeit: 0.005,     // Sekunden je Anfrage
  abrufGb: 0.08,         // geladene Bilder, Videos und Antworten
  dateienGb: 0.02,       // Chat-Dateien (höchstens 30 Tage), Runden im Konto, Bilder
  datenbankGb: 0.0015,   // Texte und Messwerte
  live: 500,             // empfangene Live-Meldungen
  gleichzeitig: 0.02,    // Anteil, der zur besten Zeit gleichzeitig verbunden ist
  seiten: 500,           // Aufrufe beim Webseiten-Dienst
  kiUsd: 0.004,          // Renningenieur zum Kennenlernen
};
/** Was ein kostenloses Mitglied im Monat höchstens an Dateien und KI auslösen kann (SQL 076) */
export const HOECHSTENS = { kiUsd: 0.03, dateienGb: 0.06 };

/** Probezeit (SQL 077): höchstens so viel Renningenieur je Person; dazu die Annahmen, wie viele Aktive im Monat eine beginnen
 *  und was sie im Schnitt davon nutzen */
export const PROBE = { hoechstensUsd: 0.15, anteil: 0.04, schnittUsd: 0.06 };

// Datenbank-Rechner: Preis und Kerne
const RECHNER: ReadonlyArray<readonly [number, number]> = [[15, 0.5], [60, 1], [110, 2], [210, 4], [410, 8], [960, 16], [1870, 32], [2800, 48], [3730, 64]];
const SPITZE = 5; // zur besten Zeit ist fünfmal so viel los wie im Schnitt

/** Rechner, der die Spitze schafft; reicht der größte nicht, mehrere davon (weitere lesen mit) */
export function rechnerUsd(aktive: number): number {
  const kerne = (aktive * TYPISCH.anfragen * TYPISCH.rechenzeit * SPITZE) / (30 * 86400);
  const passt = RECHNER.find(([, k]) => k >= kerne);
  const [preis, k] = RECHNER[RECHNER.length - 1];
  return passt ? passt[0] : Math.ceil(kerne / k) * preis;
}
const ueber = (menge: number, frei: number, preis: number): number => Math.max(0, menge - frei) * preis;

export type Kosten = { fest: number; rechner: number; nutzer: number; abruf: number; dateien: number; live: number; webseite: number; ki: number; probe: number; gesamt: number };
/** Monatskosten in Dollar für so viele aktive kostenlose Mitglieder; abos begrenzt die KI für kostenlose Konten und
 *  Probezeiten (je ein fester Tagesbetrag und ein kleiner Anteil je Abo) */
export function monatskosten(aktive: number, abos = 0): Kosten {
  const t = TYPISCH, k = {
    fest: 45,                                                           // Grundpreise von Datenbank und Webseite
    rechner: Math.max(0, rechnerUsd(aktive) - 10),                      // 10 Dollar sind im Grundpreis enthalten
    nutzer: ueber(aktive, 100_000, 0.00325),
    abruf: ueber(aktive * t.abrufGb, 500, 0.06),                        // halb frisch (0,09), halb zwischengespeichert (0,03)
    dateien: ueber(aktive * t.dateienGb, 100, 0.021) + ueber(aktive * t.datenbankGb, 8, 0.125),
    live: ueber((aktive * t.live) / 1e6, 5, 2.5) + ueber((aktive * t.gleichzeitig) / 1000, 0.5, 10),
    webseite: ueber((aktive * t.seiten) / 1e6, 10, 2),
    ki: Math.min(aktive * t.kiUsd, 60 + abos * 0.3),
    probe: Math.min(aktive * PROBE.anteil * PROBE.schnittUsd, 90 + abos * 0.6),
  };
  return { ...k, gesamt: Object.values(k).reduce((s, x) => s + x, 0) };
}

/** Was je Abo im Monat übrig bleibt, in Euro: nach Umsatzsteuer, Zahlungsgebühr, eigener KI-Nutzung und Dateien */
export const UEBRIG = { pole: 6.28, alliance: 27.87 };
/** Im Schnitt je zahlender Person (80 % Pole, 20 % in vollen Alliance-Teams) */
export const JE_PERSON = 0.8 * UEBRIG.pole + 0.2 * (UEBRIG.alliance / 7);

export type Zeile = { aktive: number; kosten: number; jeMitglied: number; abosNoetig: number; quoteNoetig: number; bei: (quote: number) => number };
/** Rechnung für eine Größe: Kosten in Euro, nötige Abos und was bei einer Quote übrig bleibt */
export function hochrechnung(aktive: number): Zeile {
  const kosten = (abos: number) => monatskosten(aktive, abos).gesamt * KURS;
  // Die kostenlose KI darf mit den Abos wachsen: die Zahl suchen, ab der es sich trägt
  let abosNoetig = 0;
  while (abosNoetig < aktive && abosNoetig * JE_PERSON < kosten(abosNoetig)) abosNoetig += Math.max(1, Math.floor(abosNoetig / 200));
  const k = kosten(abosNoetig);
  return { aktive, kosten: k, jeMitglied: k / aktive, abosNoetig, quoteNoetig: abosNoetig / aktive, bei: (quote) => aktive * quote * JE_PERSON - kosten(aktive * quote) };
}
