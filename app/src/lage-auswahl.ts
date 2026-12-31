// Welche Messwerte gehen mit einer Frage an die KI? Bis 21.12. gingen bei erkanntem Thema NUR die Felder dieses Themas
// mit – „Soll ich angreifen oder Sprit sparen?“ bekam den Sprit, aber nicht den Vordermann, und die KI musste raten.
// Jetzt: Der Kern (Runde, Zeiten, Sprit, Nachbarn, Schaden, Box, Strategie) geht immer mit. Nur die großen Listen bleiben
// weg, wenn die Frage erkennbar von etwas anderem handelt (weniger Kosten, schneller). Ohne erkennbares Thema geht alles
// mit. Dass die Antwort trotzdem nur das Gefragte nennt, regeln die Anweisungen der Server-Funktion.
// Leere Angaben fallen ganz weg: Was nicht da ist, kann die KI nicht falsch deuten.

export type Thema = "sprit" | "strategie" | "schaden" | "gegner" | "zeit" | "wetter" | "fahrverhalten" | "auto" | "ablauf";

const THEMEN: Array<[Thema, RegExp]> = [
  ["sprit", /sprit|tank|benzin|verbrauch|liter|nachtank|fuel|petrol/i],
  ["strategie", /strategie|stopp|\bbox|boxen|reifen|fenster|\bpit|tyre|tire|stint/i],
  ["schaden", /schaden|kaputt|beschädigt|reparatur|fast\s*repair|crash|unfall|einschlag|abgerissen|gebrochen|damage|repair|\bzieht\b|lenkung/i],
  ["gegner", /vor\s+mir|hinter\s+mir|vordermann|hintermann|gegner|i-?\s?rating|lizenz|safety|abstand|überhol|zweikampf|angreif|attack|einhol|verteidig|\bplatz\b|position|führ|spitze|leader|\bx\b|vorfall|strafe|ahead|behind|\bgap\b|penalt/i],
  ["zeit", /rundenzeit|runde|zeit|schneller|langsam|kurve|brems|verlier|bestzeit|delta|sektor|\blap\b|faster|slower|corner|brak|line|linie|konstan|übung|üben|trainier|practi[cs]|exercise/i],
  ["wetter", /wetter|regen|regnet|nass|trocken|temperatur|wind(?!schatten)|wolken|sonne|weather|rain|wet\b|dry\b|temperature|cloud|slicks?|wets/i],
  // Unter-/Übersteuern (Wunsch 06.12.): „schiebt“, „Heck kommt“, Balance, Setup
  ["fahrverhalten", /untersteu|übersteu|uebersteu|understeer|oversteer|\bheck\b|schiebt|rutsch|balance|setup|grip|haftung|\brear\b|front|fahrwerk|dämpfer|fahrhöhe|bodenfreiheit|aufsetz|feder|stabi|suspension|damper|ride\s*height/i],
  ["auto", /motor|\böl|wasser|temperatur|bremsbalance|bias|\babs\b|traktion|\btc\b|reifen|profil|verschlei|abschlepp|engine|\boil\b|water|tyre|tire/i],
  ["ablauf", /wie\s+lange|wie\s+viele\s+runden|noch\s+(zu\s+)?fahren|ende|dauert|quali|ablauf|ablös|\bdran\b|fahrerwechsel|(?:nächste[rn]?|welcher|letzte[rn]?)\s+fahrer|wer\s+(?:fährt|übernimmt|kommt)|driver\s+(?:change|swap)|who(?:'s|\s+is)?\s+(?:next|driving)|my\s+(?:next\s+)?stint|grenze|boxentempo|start|how\s+(long|many\s+laps)|limit|schedule/i],
];

/** große Listen: nur bei passendem Thema (oder wenn keines erkennbar ist) */
const GROSS: Record<string, Thema[]> = {
  feld: ["gegner", "strategie"],
  gegen_schnellsten: ["zeit", "gegner", "fahrverhalten"],
  im_schnitt_verlust: ["zeit", "fahrverhalten"],
  letzte_runde_groesster_verlust: ["zeit", "fahrverhalten"],
  vergleich: ["zeit", "fahrverhalten"],
  fahrverhalten: ["zeit", "fahrverhalten", "auto"],
  // aus den eigenen Fahrdaten (Wunsch 24.12.): warum Zeit liegt, Fahrwerk, Reifen über den Stint, Übungsplan
  ursachen: ["zeit", "fahrverhalten", "auto"],
  fahrwerk: ["fahrverhalten", "auto"],
  stintplan: ["strategie", "ablauf", "sprit"],
  reifen_stint: ["auto", "strategie", "fahrverhalten", "zeit"],
  uebungsplan: ["zeit", "fahrverhalten"],
  // Setup-Vorschläge aus den eigenen Messwerten (Wunsch 24.12.); die Werte selbst nur, wenn es ums Auto geht
  setup: ["fahrverhalten", "auto"],
  setup_vorschlaege: ["fahrverhalten", "auto"],
  setup_tagebuch: ["fahrverhalten", "auto"],
  zweikaempfe: ["gegner"],
  letzte_runden: ["zeit", "sprit", "strategie", "gegner"],
  auto_zustand: ["auto", "fahrverhalten", "strategie", "schaden", "wetter"],
  veranstaltung: ["ablauf", "strategie", "gegner"],
  wetter: ["wetter", "strategie", "auto", "ablauf"],
  sparen: ["sprit", "strategie", "zeit"],
};

/** vertraulich: nie „zur Sicherheit mit“, nur wenn die Frage erkennbar vom Auto handelt */
const NUR_GEFRAGT = ["setup", "setup_vorschlaege", "setup_tagebuch"];

export function themen(frage: string): Set<Thema> {
  return new Set(THEMEN.filter(([, r]) => r.test(frage)).map(([t]) => t));
}

/** Nach einem bestimmten Fahrer gefragt? Dann gehört das Feld auf jeden Fall dazu */
const gefragtesAuto = (feld: unknown) => Array.isArray((feld as { auszug?: unknown } | null)?.auszug)
  && ((feld as { auszug: Array<{ danach_gefragt?: boolean }> }).auszug).some((x) => x.danach_gefragt);

/** Messwerte für diese Frage: der Kern immer, große Listen nur passend; ohne erkennbares Thema alles außer dem Setup */
export function lageFuer(frage: string, lage: Record<string, unknown>): Record<string, unknown> {
  const t = themen(frage);
  if (!t.size) return Object.fromEntries(Object.entries(lage).filter(([k]) => !NUR_GEFRAGT.includes(k)));
  return Object.fromEntries(Object.entries(lage).filter(([k, v]) => !GROSS[k] || GROSS[k].some((x) => t.has(x)) || (k === "feld" && gefragtesAuto(v))));
}

/** Leere Angaben (null, "", [], {}) entfernen – auch in der Tiefe */
export function ohneLeere(wert: Record<string, unknown>): Record<string, unknown> {
  const geh = (w: unknown): unknown => {
    if (w == null || w === "" || (typeof w === "number" && !Number.isFinite(w))) return undefined;
    if (Array.isArray(w)) { const l = w.map(geh).filter((x) => x !== undefined); return l.length ? l : undefined; }
    if (typeof w === "object") {
      const e = Object.entries(w as Record<string, unknown>).map(([k, v]) => [k, geh(v)] as const).filter(([, v]) => v !== undefined);
      return e.length ? Object.fromEntries(e) : undefined;
    }
    return w;
  };
  return (geh(wert) as Record<string, unknown> | undefined) ?? {};
}
