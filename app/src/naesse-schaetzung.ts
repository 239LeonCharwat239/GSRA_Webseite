// Nässe ohne Messwert: Manche Simulationen melden nur, wie stark es regnet (Automobilista 2, F1 25), oder nur, welche Reifen
// drauf sind (RaceRoom). Ohne Angabe gälte jede Runde als trocken – die App würde eine Regenrunde mit der trockenen Bestzeit
// vergleichen und falsche Ratschläge geben. Deshalb leitet sie die Nässe vorsichtig ab: aus Dauer und Stärke des Regens und
// aus Regenreifen. Überall, wo der Wert zu lesen oder zu hören ist, steht „geschätzt“ dabei (Probe.naesseGeschaetzt).
//
// Stufen wie bei iRacing (1 trocken … 7 extrem nass), benutzt werden nur drei: 1 trocken, 3 feucht, 5 nass.
import { istRegenreifen, regenProzent } from "./naesse.ts";
import type { Probe } from "./typen.ts";

/** Regen muss so lange fallen, bis die Strecke als feucht bzw. nass gilt (Sekunden) */
export const FEUCHT_S = 60;
/** so lange nach dem letzten Regen gilt sie höchstens noch als feucht, danach als trocken (Sekunden) */
export const NASS_BIS_S = 300, FEUCHT_BIS_S = 900;
const STARK = 30; // Prozent

export class NaesseSchaetzer {
  private zeit: number | null = null;
  private regenSeit: number | null = null;
  private starkSeit: number | null = null;
  private endeRegen: number | null = null;
  private endeStark: number | null = null;

  zuruecksetzen(): void {
    this.zeit = this.regenSeit = this.starkSeit = this.endeRegen = this.endeStark = null;
  }

  /** reifen = Name der Mischung auf dem Auto; null = keine Aussage möglich */
  aufnehmen(p: Pick<Probe, "zeit" | "regen">, reifen: string | null | undefined): number | null {
    const vonReifen = /\binter/i.test(reifen ?? "") ? 3 : istRegenreifen(reifen) ? 5 : 0, r = regenProzent(p.regen), t = p.zeit;
    if (r == null || t == null) return vonReifen || null;
    if (this.zeit != null && t < this.zeit - 1) this.zuruecksetzen(); // neue Sitzung
    // regnet es schon beim ersten Messpunkt, dann nicht erst seit eben
    const seit = this.zeit == null ? t - FEUCHT_S : t;
    this.zeit = t;
    if (r >= 2) this.regenSeit ??= seit;
    else if (this.regenSeit != null) { if (t - this.regenSeit >= FEUCHT_S) this.endeRegen = t; this.regenSeit = null; }
    if (r >= STARK) this.starkSeit ??= seit;
    else if (this.starkSeit != null) { if (t - this.starkSeit >= FEUCHT_S) this.endeStark = t; this.starkSeit = null; }
    const nass = (this.starkSeit != null && t - this.starkSeit >= FEUCHT_S) || (this.endeStark != null && t - this.endeStark < NASS_BIS_S);
    const feucht = (this.regenSeit != null && t - this.regenSeit >= FEUCHT_S) || [this.endeRegen, this.endeStark].some((e) => e != null && t - e < FEUCHT_BIS_S);
    return Math.max(vonReifen, nass ? 5 : feucht ? 3 : 1);
  }
}