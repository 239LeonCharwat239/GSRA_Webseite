// Neue schnellste Runde im Feld (Wunsch 22.12.: „falls jemand eine neue, schnelle Runde fährt, dann sagt er ihm das
// automatisch an“). Quelle: iRacings eigene Bestzeiten je Auto (CarIdxBestLapTime) – ungültige Runden zählt iRacing dort
// nicht mit, geschätzt wird nichts. Damit es am Funk nicht nervt:
//  * verglichen wird nur mit deiner Fahrzeugklasse,
//  * am Anfang (jeder fährt laufend neue Bestzeiten) bleibt er still,
//  * erst wenn die Zeit drei Sekunden steht, höchstens eine Ansage alle 40 Sekunden – dann die aktuelle,
//  * fährst du sie selbst, sagt er das direkt bei deiner Rundenzeit.
import type { FahrerInfo, Feld } from "./typen.ts";

export type Schnellste = { idx: number; zeit: number };

const RUHE_S = 3;
const PAUSE_S = 40;
const GLEICH = 0.0005;

/** Schnellste gewertete Runde in deiner Klasse; ohneMich = nur die anderen */
export function schnellsteImFeld(f: Feld | null, fahrer: FahrerInfo[], ohneMich = false): Schnellste | null {
  if (!f?.beste) return null;
  const klasse = new Map(fahrer.map((x) => [x.idx, x.klasse ?? null]));
  const meine = f.ich != null ? klasse.get(f.ich) ?? null : null;
  let s: Schnellste | null = null;
  f.beste.forEach((zeit, idx) => {
    if (zeit == null || !(zeit > 5) || (ohneMich && idx === f.ich)) return;
    if (fahrer.length && !klasse.has(idx)) return; // Pace-Car, Zuschauer
    const k = klasse.get(idx) ?? null;
    if (meine != null && k != null && k !== meine) return;
    if (!s || zeit < s.zeit) s = { idx, zeit };
  });
  return s;
}

/** Ist die Anfangsphase vorbei? Rennen: der Führende hat zwei Runden hinter sich; sonst: zwei Autos haben eine Zeit */
export function feldEingefahren(f: Feld, rennen: boolean): boolean {
  if (rennen) return f.runde.reduce<number>((m, r) => Math.max(m, r ?? 0), 0) >= 3;
  return (f.beste ?? []).filter((x) => x != null && x > 5).length >= 2;
}

/** Fährst du mit dieser Runde die schnellste im Feld? (andere müssen schon eine Zeit haben) */
export function ichBinSchnellster(zeit: number, f: Feld | null, fahrer: FahrerInfo[], rennen: boolean): boolean {
  if (!f || !feldEingefahren(f, rennen)) return false;
  const andere = schnellsteImFeld(f, fahrer, true);
  return andere != null && zeit < andere.zeit - GLEICH;
}

export class SchnellsteWaechter {
  private bekannt: number | null = null;
  private kandidat: (Schnellste & { seit: number }) | null = null;
  private zuletzt = -Infinity;
  private uhr = -Infinity;

  zuruecksetzen() {
    this.bekannt = null;
    this.kandidat = null;
    this.zuletzt = -Infinity;
    this.uhr = -Infinity;
  }

  /** Gibt die neue schnellste Runde eines anderen zurück, sobald sie angesagt werden soll – sonst null */
  pruefen(zeit: number, s: Schnellste | null, ich: number | null, eingefahren: boolean): Schnellste | null {
    if (zeit < this.uhr - 1) this.zuruecksetzen(); // neue Sitzung
    this.uhr = zeit;
    if (!s) return null;
    // beim Einstieg, in der Anfangsphase und bei deiner eigenen Runde: still übernehmen
    if (this.bekannt == null || !eingefahren || s.idx === ich) {
      this.bekannt = s.zeit;
      this.kandidat = null;
      return null;
    }
    if (s.zeit >= this.bekannt - GLEICH) {
      this.bekannt = s.zeit; // auch größer: iRacing hat eine Runde nachträglich gestrichen
      this.kandidat = null;
      return null;
    }
    const k = this.kandidat;
    if (!k || k.idx !== s.idx || Math.abs(k.zeit - s.zeit) > GLEICH) this.kandidat = { ...s, seit: zeit };
    if (zeit - this.kandidat!.seit < RUHE_S || zeit - this.zuletzt < PAUSE_S) return null;
    this.bekannt = s.zeit;
    this.zuletzt = zeit;
    this.kandidat = null;
    return s;
  }
}

/** „Wer hat die schnellste Runde?“ – nicht: „Was ist meine schnellste Runde?“ */
const FRAGE = /(wer\s+(hat|fährt|ist)\s+(denn\s+)?(gerade\s+|bisher\s+)?(die\s+|am\s+)?schnellste[nr]?\b(?!\s+(auto|pilot))|schnellste\s+runde\s+(im|in\s+dem|vom|des)\s+(feld|rennen)|who\s+(has|is|set)\s+(the\s+)?(fastest|quickest)|fastest\s+lap\s+(of|in|so)\b)/i;
export const schnellsteFrage = (t: string) => FRAGE.test(t) && !/\b(mein\w*|my|sektor|kurve|corner|sector)\b/i.test(t);
