// Telemetrie-Dateien automatisch übernehmen (Wunsch 04.12.: „nicht unnötig hochladen müssen“): Die App schaut regelmäßig
// in „Dokumente\iRacing\telemetry“ und übernimmt neue .ibt-Dateien von selbst – aber erst, wenn iRacing sie fertig
// geschrieben hat (eine Minute unverändert), nie während du fährst, und jede Datei nur einmal. Beim allerersten Mal nur
// die neuesten (höchstens 10 aus den letzten 30 Tagen), ältere bleiben in der Liste zum Selbst-Übernehmen.
// Gemerkt wird auf diesem PC (Name und Größe der Datei); abschaltbar im Dialog.

export type TelemetrieDatei = { name: string; groesse: number; geaendert: number };

export const RUHE_MS = 60_000;
export const ERSTER_ZEITRAUM_MS = 30 * 86_400_000;
export const ERSTE_MENGE = 10;
export const MAX_GEMERKT = 500;
const GESEHEN = "gsra_ibt_gesehen";
const AUTO = "gsra_ibt_auto";

export const dateiSchluessel = (d: Pick<TelemetrieDatei, "name" | "groesse">) => `${d.name}|${d.groesse}`;

/**
 * Was jetzt übernehmen? gesehen = null beim allerersten Mal. Rückgabe: neu (älteste zuerst – die neueste kommt zuletzt
 * und bleibt gezeigt) und merken (ohne Übernahme als erledigt merken: ältere Dateien beim ersten Mal).
 */
export function auswaehlen(liste: TelemetrieDatei[], gesehen: Set<string> | null, jetzt: number): { neu: TelemetrieDatei[]; merken: string[] } {
  const fertig = liste.filter((d) => d.groesse > 0 && Number.isFinite(d.geaendert) && d.geaendert <= jetzt - RUHE_MS);
  if (!gesehen) {
    const neueste = [...fertig].filter((d) => d.geaendert >= jetzt - ERSTER_ZEITRAUM_MS).sort((a, b) => b.geaendert - a.geaendert).slice(0, ERSTE_MENGE);
    const merken = fertig.filter((d) => !neueste.includes(d)).map(dateiSchluessel);
    return { neu: neueste.reverse(), merken };
  }
  return { neu: fertig.filter((d) => !gesehen.has(dateiSchluessel(d))).sort((a, b) => a.geaendert - b.geaendert), merken: [] };
}

/** Gemerkte Dateien (neueste zuletzt), höchstens MAX_GEMERKT – null, wenn noch nie gemerkt wurde */
export function gesehenLaden(): Set<string> | null {
  try {
    const roh = localStorage.getItem(GESEHEN);
    if (roh == null) return null;
    const liste = JSON.parse(roh) as unknown;
    return new Set(Array.isArray(liste) ? liste.filter((x): x is string => typeof x === "string" && x.length <= 260) : []);
  } catch {
    return null;
  }
}
export function gesehenMerken(schluessel: string[]): void {
  const alt = gesehenLaden() ?? new Set<string>();
  for (const s of schluessel) {
    alt.delete(s);
    alt.add(s);
  }
  try {
    localStorage.setItem(GESEHEN, JSON.stringify([...alt].slice(-MAX_GEMERKT)));
  } catch {
    /* privater Modus: dann eben nur für diese Sitzung */
  }
}
export function autoAn(): boolean {
  try {
    return localStorage.getItem(AUTO) !== "0";
  } catch {
    return true;
  }
}
export function autoSetzen(an: boolean): void {
  try {
    localStorage.setItem(AUTO, an ? "1" : "0");
  } catch {
    /* privater Modus */
  }
}

/** Regelmäßig nachsehen und neue Dateien nacheinander übernehmen */
export class IbtAuto {
  private laeuft = false;
  private uhr: number | null = null;
  private o: {
    liste: () => Promise<TelemetrieDatei[]>;
    /** übernimmt eine Datei; false = ging nicht (wird trotzdem gemerkt, damit es nicht immer wieder versucht wird) */
    uebernehmen: (d: TelemetrieDatei) => Promise<boolean>;
    /** darf jetzt gerechnet werden? (nicht während der Fahrt, nicht während einer anderen Übernahme) */
    darf: () => boolean;
  };
  constructor(o: IbtAuto["o"]) {
    this.o = o;
  }

  start(abstandMs = 45_000) {
    if (this.uhr != null) return;
    window.setTimeout(() => void this.pruefen(), 8_000);
    this.uhr = window.setInterval(() => void this.pruefen(), abstandMs);
  }

  async pruefen(): Promise<number> {
    if (this.laeuft || !autoAn() || !this.o.darf()) return 0;
    this.laeuft = true;
    let anzahl = 0;
    try {
      const { neu, merken } = auswaehlen(await this.o.liste(), gesehenLaden(), Date.now());
      gesehenMerken(merken);
      for (const d of neu) {
        if (!autoAn() || !this.o.darf()) break;
        const ok = await this.o.uebernehmen(d).catch(() => false);
        gesehenMerken([dateiSchluessel(d)]);
        if (ok) anzahl++;
      }
    } catch {
      /* Ordner nicht lesbar: beim nächsten Mal wieder */
    } finally {
      this.laeuft = false;
    }
    return anzahl;
  }
}
