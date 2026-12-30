// Welche Simulation läuft, und was gibt sie heraus? (Wunsch 29.12.: „dass unsere Tools auf weitere Simulationen übertragen
// werden“.) Alle Simulationen liefern dieselben Messpunkte (Rust: gsra_telemetrie::andere). Nicht jede liefert alles: Was
// fehlt, steht hier an einer Stelle – für die Oberfläche, für die Antworten des Renningenieurs und für die KI. So behauptet
// die App nie etwas über eine Simulation, das nicht stimmt.

export type Kennung = "iracing" | "acc" | "ac" | "ams2" | "raceroom" | "lmu" | "rf2" | "f1-25";

/** Was eine Simulation außer Tempo, Pedalen, Runden und Fahrtrichtung noch liefert */
export type Teil = "feld" | "spotter" | "naesse" | "regen" | "vorhersage" | "reifen" | "box" | "setup" | "irating" | "lack" | "datei";

export type SimInfo = {
  name: string;
  /** so steht sie hinter dem Streckennamen („Monza · ACC“) */
  kurz: string;
  /** so heißt sie am Funk */
  funk: string;
  /** Schlüssel im Setup Hub */
  hub: string;
  teile: ReadonlySet<Teil>;
  /** Schritte im Spiel, damit es Werte herausgibt; leer = nichts zu tun */
  einschalten: readonly string[];
  /** ein Satz, der beim Einrichten hilft */
  tipp?: string;
};

const alle = (...t: Teil[]): ReadonlySet<Teil> => new Set(t);
export const SIMS: Readonly<Record<Kennung, SimInfo>> = {
  iracing: { name: "iRacing", kurz: "", funk: "iRacing", hub: "iRacing", teile: alle("feld", "spotter", "naesse", "regen", "reifen", "box", "setup", "irating", "lack", "datei"), einschalten: [] },
  acc: { name: "Assetto Corsa Competizione", kurz: "ACC", funk: "Assetto Corsa", hub: "ACC", teile: alle("spotter", "naesse", "regen", "vorhersage", "reifen"), einschalten: [] },
  ac: { name: "Assetto Corsa", kurz: "AC", funk: "Assetto Corsa", hub: "Assetto Corsa", teile: alle("reifen"), einschalten: [] },
  lmu: {
    name: "Le Mans Ultimate", kurz: "LMU", funk: "Le Mans Ultimate", hub: "Le Mans Ultimate", teile: alle("feld", "spotter", "naesse", "regen", "reifen"),
    einschalten: ["Im Spiel die Einstellungen öffnen, Bereich „Gameplay“", "„Enable Plugins“ einschalten", "Le Mans Ultimate neu starten"],
  },
  ams2: {
    name: "Automobilista 2", kurz: "AMS2", funk: "Automobilista", hub: "Automobilista 2", teile: alle("feld", "spotter", "regen", "reifen"),
    einschalten: ["Im Spiel die Optionen öffnen, Bereich „System“", "„Shared Memory“ auf „Project CARS 2“ stellen", "Automobilista 2 neu starten"],
  },
  raceroom: { name: "RaceRoom", kurz: "RaceRoom", funk: "RaceRoom", hub: "RaceRoom", teile: alle("feld", "spotter", "reifen"), einschalten: [] },
  rf2: {
    name: "rFactor 2", kurz: "rF2", funk: "rFactor", hub: "rFactor 2", teile: alle("feld", "spotter", "naesse", "regen", "reifen"),
    einschalten: ["Die kostenlose Zusatzdatei „rFactor2SharedMemoryMapPlugin64.dll“ in den Ordner „Bin64\\Plugins“ von rFactor 2 legen", "Im Spiel unter Einstellungen, „Plugins“ einschalten", "rFactor 2 neu starten"],
    tipp: "rFactor 2 gibt seine Werte nur mit dieser Zusatzdatei heraus. Viele Simracing-Programme brauchen sie auch, vielleicht liegt sie schon dort.",
  },
  "f1-25": {
    name: "F1 25", kurz: "F1 25", funk: "F1", hub: "F1 25", teile: alle("feld", "spotter", "regen", "vorhersage", "reifen"),
    einschalten: ["Im Spiel die Telemetrie-Einstellungen öffnen", "UDP-Telemetrie einschalten, UDP-Format „2025“, höchste Sendefrequenz", "IP-Adresse 127.0.0.1 und Port 20777 eintragen"],
    tipp: "Nur ein Programm kann auf diesem Weg zuhören. Bleibt es hier leer, beende andere Telemetrie-Programme.",
  },
};
export const KENNUNGEN = Object.keys(SIMS) as Kennung[];

/** Kennung aus der Sitzung; leer oder unbekannt = iRacing (so sind alle älteren Aufzeichnungen) */
export const kennungVon = (k: string | null | undefined): Kennung => (k && Object.hasOwn(SIMS, k) ? (k as Kennung) : "iracing");
/** Kennung zum Anzeigenamen des laufenden Programms („Automobilista 2“) */
export const kennungZuName = (name: string | null | undefined): Kennung | null => KENNUNGEN.find((k) => SIMS[k].name === name) ?? null;

const TRENNER = " · ";
/** Simulation, in der eine gespeicherte Strecke gefahren wurde – jede hängt ihr Kürzel an den Namen */
export function simDerStrecke(strecke: string | null | undefined): Kennung {
  const i = (strecke ?? "").lastIndexOf(TRENNER), kurz = i < 0 ? "" : strecke!.slice(i + TRENNER.length);
  return kurz ? KENNUNGEN.find((k) => SIMS[k].kurz === kurz) ?? "iracing" : "iracing";
}
/** Streckenname ohne Kürzel – für den Setup Hub und alles, was mehrere Simulationen kennt */
export const streckeOhneSim = (strecke: string): string => (simDerStrecke(strecke) === "iracing" ? strecke : strecke.slice(0, strecke.lastIndexOf(TRENNER)));

// ---------------------------------------------------------------- die laufende Simulation
let jetzt: Kennung = "iracing";
export const simSetzen = (k: string | null | undefined): void => { jetzt = kennungVon(k); };
export const simJetzt = (): Kennung => jetzt;
export const istIracing = (): boolean => jetzt === "iracing";
export const simName = (): string => SIMS[jetzt].name;
export const simFunk = (): string => SIMS[jetzt].funk;
export const simHat = (t: Teil, k: Kennung = jetzt): boolean => SIMS[k].teile.has(t);

// ---------------------------------------------------------------- in Worten
/** Was mit jeder Simulation geht – steht über der Liste */
export const IMMER_DABEI = "Tempo, Pedale und Delta, Rundenvergleich, Coaching je Kurve, 3D-Ansicht, Renningenieur, Anzeigen über dem Spiel, Sprit und Strategie";
const WORTE: ReadonlyArray<readonly [Teil, string, string]> = [
  ["spotter", "Spotter (Auto links, Auto rechts)", "Spotter"],
  ["feld", "Abstände, Platz und Rennbericht", "die anderen Autos: Platz, Abstände, Rennbericht"],
  ["regen", "Regen", "das Wetter"],
  ["naesse", "Nässe der Strecke", "wie nass die Strecke ist"],
  ["vorhersage", "Wettervorhersage", "eine Wettervorhersage"],
  ["reifen", "Reifentemperatur und Druck", "die Reifen"],
  ["box", "Boxenstopp per Stimme einstellen", "den Boxenstopp zum Einstellen"],
  ["setup", "Setup auslesen, Vorschläge und Tagebuch", "dein Setup"],
  ["irating", "iRating, Safety Rating und X", "ein iRating oder X"],
  ["lack", "Lackierung mit einem Klick ins Spiel", "einen Ordner für Lackierungen, den die App schon kennt"],
  ["datei", "Strecke vermessen (Höhen, Querneigung)", "Höhenmeter und Querneigung der Strecke"],
];
/** „geht“ und „geht nicht“ für die Übersicht. Manches sagt schon der Regen: Ohne Regen fehlt auch die Nässe nicht extra */
export function simUmfang(k: Kennung): { geht: string[]; fehlt: string[] } {
  const hat = SIMS[k].teile;
  return {
    geht: WORTE.filter(([t]) => hat.has(t)).map(([, w]) => w),
    fehlt: WORTE.filter(([t]) => !hat.has(t) && !(t === "naesse" && !hat.has("regen")) && !(t === "vorhersage" && !hat.has("regen"))).map(([, w]) => w),
  };
}
/** Zusatz für die KI (nur, wenn es nicht iRacing ist): Name und was diese Simulation nicht herausgibt */
export function simFuerKi(): Record<string, unknown> {
  if (istIracing()) return {};
  const hat = SIMS[jetzt].teile;
  return {
    simulation: simName(),
    simulation_gibt_nicht_heraus: WORTE.filter(([t]) => !hat.has(t)).map(([, , w]) => w),
    simulation_hinweis: `Gefahren wird ${simName()}, nicht iRacing. Sag „${simFunk()}“ statt „iRacing“. Was unter „simulation_gibt_nicht_heraus“ steht, kennst du nicht: Sag das ehrlich, wenn danach gefragt wird. Die Box und das Setup stellt der Fahrer selbst im Spiel ein.`,
  };
}