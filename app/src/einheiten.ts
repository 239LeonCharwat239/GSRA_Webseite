// Einheiten der Anzeige (Wunsch 07.12.: „später, auf welches Land du dich einstellst oder welche Einheiten du willst“).
// Gerechnet wird überall weiter in SI bzw. km/h, °C, Liter, Meter – umgerechnet wird nur beim Anzeigen und Sprechen.
// Die Wahl liegt nur im Gerätespeicher dieser App (kein Konto, nichts wird gesendet) und wird beim Lesen streng geprüft.

export type Einheiten = {
  tempo: "kmh" | "mph";
  temp: "c" | "f";
  menge: "l" | "gal";
  weg: "m" | "ft";
};
/** „auto“ = nach der Sprache des Systems (USA: mph, °F, Gallonen, Fuß; Großbritannien: mph, sonst metrisch) */
export type EinheitenWahl = "auto" | "metrisch" | "usa" | "uk" | "eigen";

export const VORGABEN: Record<Exclude<EinheitenWahl, "auto" | "eigen">, Einheiten> = {
  metrisch: { tempo: "kmh", temp: "c", menge: "l", weg: "m" },
  usa: { tempo: "mph", temp: "f", menge: "gal", weg: "ft" },
  uk: { tempo: "mph", temp: "c", menge: "l", weg: "m" },
};
export const WAHL_NAME: Record<EinheitenWahl, string> = {
  metrisch: "Metrisch – km/h, °C, Liter, Meter",
  uk: "Großbritannien – mph, °C, Liter, Meter",
  usa: "USA – mph, °F, Gallonen, Fuß",
  auto: "Nach der Sprache von Windows",
  eigen: "Eigene Auswahl",
};

const SCHLUESSEL = "gsra.einheiten";
const WAHLEN: readonly EinheitenWahl[] = ["metrisch", "uk", "usa", "auto", "eigen"];

/** Vorgabe nach Systemsprache (en-US → USA, en-GB → Großbritannien, sonst metrisch) */
export function nachSprache(sprachen: readonly string[]): Einheiten {
  const s = (sprachen[0] ?? "").toLowerCase();
  if (s === "en-us" || s === "en-lr" || s === "my-mm") return VORGABEN.usa;
  if (s === "en-gb") return VORGABEN.uk;
  return VORGABEN.metrisch;
}

/** Gespeicherten Wert streng prüfen: nur bekannte Wahl und bekannte Einheiten, sonst metrisch (Wunsch 01.01.: „als Grundwert immer die metrischen Einheiten“) */
export function einheitenPruefen(roh: unknown): { wahl: EinheitenWahl; eigen: Einheiten } {
  const standard = { wahl: "metrisch" as EinheitenWahl, eigen: { ...VORGABEN.metrisch } };
  if (!roh || typeof roh !== "object") return standard;
  const o = roh as Record<string, unknown>;
  const wahl = WAHLEN.includes(o.wahl as EinheitenWahl) ? (o.wahl as EinheitenWahl) : "metrisch";
  const e = (o.eigen && typeof o.eigen === "object" ? o.eigen : {}) as Record<string, unknown>;
  const eins = <T extends string>(w: unknown, erlaubt: readonly T[], sonst: T): T => (erlaubt.includes(w as T) ? (w as T) : sonst);
  return {
    wahl,
    eigen: {
      tempo: eins(e.tempo, ["kmh", "mph"] as const, "kmh"),
      temp: eins(e.temp, ["c", "f"] as const, "c"),
      menge: eins(e.menge, ["l", "gal"] as const, "l"),
      weg: eins(e.weg, ["m", "ft"] as const, "m"),
    },
  };
}

const speicher = (): Storage | null => {
  try { return typeof localStorage !== "undefined" ? localStorage : null; } catch { return null; }
};
const sprachen = (): readonly string[] => (typeof navigator !== "undefined" && navigator.languages?.length ? navigator.languages : ["de-DE"]);

let stand = (() => {
  try { return einheitenPruefen(JSON.parse(speicher()?.getItem(SCHLUESSEL) ?? "null")); } catch { return einheitenPruefen(null); }
})();
let aktiv: Einheiten = aufloesen();
const hoerer = new Set<() => void>();

function aufloesen(): Einheiten {
  if (stand.wahl === "auto") return nachSprache(sprachen());
  if (stand.wahl === "eigen") return stand.eigen;
  return VORGABEN[stand.wahl];
}

export const einheiten = (): Einheiten => aktiv;
export const einheitenWahl = (): EinheitenWahl => stand.wahl;
/** kurze Kennung für Zwischenspeicher (z. B. gezeichnete Skalen) */
export const einheitenKennung = () => `${aktiv.tempo}${aktiv.temp}${aktiv.menge}${aktiv.weg}`;
export function beiEinheiten(f: () => void): () => void {
  hoerer.add(f);
  return () => hoerer.delete(f);
}

/** Wahl setzen; bei „eigen“ die einzelnen Einheiten (fehlende bleiben, wie sie gerade angezeigt werden) */
export function einheitenSetzen(wahl: EinheitenWahl, eigen?: Partial<Einheiten>): void {
  // „eigen“ startet bei dem, was gerade gilt; sonst bleibt die letzte eigene Auswahl für später gemerkt
  stand = einheitenPruefen({ wahl, eigen: wahl === "eigen" ? { ...aktiv, ...eigen } : stand.eigen });
  try { speicher()?.setItem(SCHLUESSEL, JSON.stringify(stand)); } catch { /* Speicher voll oder gesperrt: gilt bis zum Neustart */ }
  const vorher = einheitenKennung();
  aktiv = aufloesen();
  if (einheitenKennung() !== vorher) for (const f of hoerer) f();
}

// ---------------------------------------------------------------- Umrechnen und Schreiben
const MPH_JE_KMH = 0.621371;
const GAL_JE_L = 0.264172; // US-Gallone
const FT_JE_M = 3.28084;

/** Zahl wie in der App: Komma, echtes Minus */
export const zahlE = (x: number, stellen = 0) => x.toFixed(stellen).replace(".", ",").replace("-", "−");

/** Faktor von m/s (Telemetrie) zur Anzeige */
export const tempoFaktor = () => (aktiv.tempo === "mph" ? 3.6 * MPH_JE_KMH : 3.6);
export const tempoName = () => (aktiv.tempo === "mph" ? "mph" : "km/h");
/** km/h → angezeigte Zahl (auch für Unterschiede, die Umrechnung ist linear) */
export const tempoWert = (kmh: number) => (aktiv.tempo === "mph" ? kmh * MPH_JE_KMH : kmh);
export const tempoText = (kmh: number, stellen = 0) => `${zahlE(tempoWert(kmh), stellen)} ${tempoName()}`;
/** Ansage (Sprache): ganze km/h bleiben wie bisher, mph ausgeschrieben (mindestens 1) */
export const tempoAnsage = (kmh: number): { de: string; en: string } => {
  if (aktiv.tempo !== "mph") return { de: `${kmh} km/h`, en: `${kmh} km/h` };
  const w = Math.max(1, Math.round(kmh * MPH_JE_KMH));
  return { de: `${w} Meilen pro Stunde`, en: `${w} mph` };
};

export const tempName = () => (aktiv.temp === "f" ? "°F" : "°C");
export const tempWert = (c: number) => (aktiv.temp === "f" ? c * 1.8 + 32 : c);
/** Temperaturunterschied (ohne Nullpunkt-Verschiebung) */
export const tempDiffWert = (dc: number) => (aktiv.temp === "f" ? dc * 1.8 : dc);
export const tempText = (c: number) => `${zahlE(tempWert(c), 0)} ${tempName()}`;
export const tempDiffText = (dc: number) => `${zahlE(tempDiffWert(dc), 0)} ${tempName()}`;

export const mengeName = () => (aktiv.menge === "gal" ? "gal" : "L");
export const mengeWert = (l: number) => (aktiv.menge === "gal" ? l * GAL_JE_L : l);
/** Liter → Text; Gallonen mit einer Nachkommastelle, wenn klein */
export const mengeText = (l: number, stellen?: number) => {
  const w = mengeWert(l);
  const s = stellen ?? (aktiv.menge === "gal" && Math.abs(w) < 20 ? 1 : 0);
  return `${zahlE(w, s)} ${mengeName()}`;
};
/** Grenzen der Mengen-Eingabe (eine Zahl in der gewählten Einheit → Liter) */
export const mengeInLiter = (w: number) => (aktiv.menge === "gal" ? w / GAL_JE_L : w);

export const wegName = () => (aktiv.weg === "ft" ? "ft" : "m");
export const wegWert = (m: number) => (aktiv.weg === "ft" ? m * FT_JE_M : m);
export const wegText = (m: number, stellen = 0) => `${zahlE(wegWert(m), stellen)} ${wegName()}`;
/** Streckenlänge: km mit zwei Stellen bzw. Meilen */
export const streckeText = (m: number) => (aktiv.weg === "ft" || aktiv.tempo === "mph" ? `${zahlE(m / 1609.344, 2)} mi` : `${zahlE(m / 1000, 2)} km`);

/** Gewicht: Pfund, wenn Gallonen gewählt sind (USA), sonst Kilogramm */
export const gewichtText = (kg: number) => (aktiv.menge === "gal" ? `${zahlE(kg * 2.20462, 0)} lb` : `${zahlE(kg, 0)} kg`);

/** Reifendruck, wie ihn die Simulation in der Garage zeigt: kPa, mit Meilen psi */
export const druckText = (kpa: number) => (aktiv.tempo === "mph" ? `${zahlE(kpa * 0.1450377, 1)} psi` : `${zahlE(kpa, 0)} kPa`);

/** Meter für Ansagen auf 5 runden (mindestens 5, ohne Vorzeichen) */
export const auf5 = (m: number): number => Math.max(5, Math.round(Math.abs(m) / 5) * 5);
/** Ansage (Sprache): Meter wie bisher, Fuß auf 5 gerundet (mindestens 5) */
export const wegAnsage = (m: number): { de: string; en: string } => {
  if (aktiv.weg !== "ft") return { de: `${m} Meter`, en: `${m} metres` };
  const ft = Math.max(5, Math.round((m * FT_JE_M) / 5) * 5);
  return { de: `${ft} Fuß`, en: `${ft} feet` };
};

/** nur für Tests: Wahl ohne Speicher setzen */
export function einheitenFuerTest(e: Einheiten | null): void {
  stand = e ? { wahl: "eigen", eigen: e } : einheitenPruefen(null);
  aktiv = e ?? VORGABEN.metrisch;
}
