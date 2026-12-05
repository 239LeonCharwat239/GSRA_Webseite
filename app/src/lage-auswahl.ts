// Nur passende Daten je Frage (Wunsch 29.11.: Kosten senken, „wenn ich nur nach dem Sprit frage, möchte ich nicht noch
// eine ganze Geschichte“): Aus der Frage wird das Thema erkannt, und an die KI gehen nur die dazu passenden Messwerte
// plus ein paar Grundangaben. Weniger Daten = weniger Kosten, schneller und eine kürzere, passendere Antwort.
// Ist kein Thema erkennbar, geht wie bisher alles mit (lieber vollständig als falsch).

export type Thema = "sprit" | "strategie" | "schaden" | "gegner" | "zeit" | "wetter" | "fahrverhalten";

const THEMEN: Array<[Thema, RegExp]> = [
  ["sprit", /sprit|tank|benzin|verbrauch|liter|nachtank|fuel|petrol/i],
  ["strategie", /strategie|stopp|\bbox|boxen|reifen|fenster|\bpit|tyre|tire|stint/i],
  ["schaden", /schaden|kaputt|beschädigt|reparatur|fast\s*repair|crash|unfall|einschlag|abgerissen|gebrochen|damage|repair|\bzieht\b|lenkung/i],
  ["gegner", /vor\s+mir|hinter\s+mir|vordermann|hintermann|gegner|i-?\s?rating|lizenz|safety|abstand|überhol|zweikampf|\bplatz\b|position|\bx\b|vorfall|strafe|ahead|behind|\bgap\b|penalt/i],
  ["zeit", /runde|zeit|schneller|langsam|kurve|brems|verlier|bestzeit|delta|sektor|\blap\b|faster|slower|corner|brak|line|linie/i],
  ["wetter", /wetter|regen|regnet|nass|trocken|temperatur|wind(?!schatten)|wolken|sonne|weather|rain|wet\b|dry\b|temperature|cloud|slicks?|wets/i],
  // Unter-/Übersteuern (Wunsch 06.12.): „schiebt“, „Heck kommt“, Balance, Setup
  ["fahrverhalten", /untersteu|übersteu|uebersteu|understeer|oversteer|\bheck\b|schiebt|rutsch|balance|setup|grip|haftung|\brear\b|front/i],
];

const BASIS = ["anlass", "phase", "sitzung", "strecke", "fahrzeug", "aktuelle_runde", "gefahrene_runden", "platz"];
const JE_THEMA: Record<Thema, string[]> = {
  sprit: ["sprit_l", "verbrauch_pro_runde_l", "sprit_reicht_runden", "boxenstopp", "strategie", "sparen"],
  strategie: ["sprit_l", "verbrauch_pro_runde_l", "sprit_reicht_runden", "boxenstopp", "strategie", "schaden", "vor_mir", "hinter_mir"],
  schaden: ["schaden", "ich", "letzte_runde_text", "letzte_runde_s", "boxenstopp"],
  gegner: ["vor_mir", "hinter_mir", "ich", "zweikaempfe"],
  zeit: ["letzte_runde_s", "letzte_runde_text", "letzte_runde_gueltig", "bestzeit_s", "bestzeit_text", "schnitt_s",
    "letzte_runde_groesster_verlust", "im_schnitt_verlust", "gegen_schnellsten", "vergleich", "sparen", "fahrverhalten"],
  wetter: ["wetter", "boxenstopp", "strategie", "letzte_runde_text", "bestzeit_text"],
  fahrverhalten: ["fahrverhalten", "letzte_runde_text", "bestzeit_text", "letzte_runde_groesster_verlust", "vergleich", "schaden"],
};

export function themen(frage: string): Set<Thema> {
  return new Set(THEMEN.filter(([, r]) => r.test(frage)).map(([t]) => t));
}

/** Messwerte für diese Frage – nur das Passende; ohne erkennbares Thema alles */
export function lageFuer(frage: string, lage: Record<string, unknown>): Record<string, unknown> {
  const t = themen(frage);
  if (!t.size) return lage;
  const erlaubt = new Set([...BASIS, ...[...t].flatMap((x) => JE_THEMA[x])]);
  return Object.fromEntries(Object.entries(lage).filter(([k]) => erlaubt.has(k)));
}
