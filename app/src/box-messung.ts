// Boxenstopp messen (Wunsch 22.12.: alle Daten aus iRacing, auch für den Stint-Planer): Wie viel Zeit kostet die Fahrt
// durch die Boxengasse, und wie schnell wird getankt? Beides stand im Stint-Planer bisher als geschätzter Vorgabewert.
// Gemessen wird nur ein ganzer Stopp: von der Strecke hinein, stehen, wieder hinaus. Aus der Garage gestartet, abgebrochen
// oder zurückgesetzt zählt nicht.
import type { Probe } from "./typen.ts";

export type BoxMessung = {
  /** Zeitverlust der Fahrt durch die Gasse gegenüber der Strecke, ohne Standzeit (s) */
  gasse: number | null;
  /** so lange stand das Auto (s) */
  stand: number;
  /** getankte Liter und Liter je Sekunde (nur bei genug Sprit gemessen) */
  liter: number;
  tankrate: number | null;
};

const STEHT = 0.5; // m/s
const mitte = (l: number[]) => {
  const s = [...l].sort((a, b) => a - b), m = s.length >> 1;
  return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null;
};

export class BoxMesser {
  readonly messungen: BoxMessung[] = [];
  private vorher: Probe | null = null;
  private lauf: { t: number; a: number; stand: number; sprit: number | null; tankVon: { t: number; l: number } | null; tankBis: { t: number; l: number } | null } | null = null;

  zuruecksetzen() {
    this.messungen.length = 0;
    this.lauf = this.vorher = null;
  }

  /** zwischen(a, b) = Fahrzeit auf der Strecke von Anteil a bis b (b kann über 1 liegen); null = noch unbekannt */
  aufnehmen(p: Probe, zwischen: (a: number, b: number) => number | null): BoxMessung | null {
    const v = this.vorher;
    this.vorher = p;
    if (!v || p.zeit == null || v.zeit == null || p.inBox == null) return null;
    const dt = p.zeit - v.zeit;
    // Pause, Sprung in die Garage, neue Sitzung: dieser Stopp zählt nicht
    if (dt < 0 || dt > 1 || p.aufStrecke === false) {
      this.lauf = null;
      return null;
    }
    if (p.inBox && !v.inBox) {
      this.lauf = p.anteil != null && (p.tempo ?? 0) > 3 ? { t: p.zeit, a: p.anteil, stand: 0, sprit: null, tankVon: null, tankBis: null } : null;
      return null;
    }
    const l = this.lauf;
    if (!l) return null;
    if (p.inBox) {
      if ((p.tempo ?? 99) < STEHT) {
        l.stand += dt;
        if (p.sprit != null) {
          if (l.sprit != null && p.sprit > l.sprit + 1e-4) {
            l.tankVon ??= { t: v.zeit, l: l.sprit };
            l.tankBis = { t: p.zeit, l: p.sprit };
          }
          l.sprit = p.sprit;
        }
      }
      return null;
    }
    this.lauf = null;
    if (p.anteil == null) return null;
    const strecke = zwischen(l.a, p.anteil < l.a ? p.anteil + 1 : p.anteil);
    const verlust = strecke != null ? p.zeit - l.t - l.stand - strecke : null;
    const liter = l.tankVon && l.tankBis ? l.tankBis.l - l.tankVon.l : 0, dauer = l.tankVon && l.tankBis ? l.tankBis.t - l.tankVon.t : 0;
    const m: BoxMessung = {
      gasse: verlust != null && verlust > 2 && verlust < 200 ? verlust : null,
      stand: l.stand, liter, tankrate: liter >= 3 && dauer >= 1 && liter / dauer < 20 ? liter / dauer : null,
    };
    if (m.gasse == null && m.tankrate == null) return null;
    this.messungen.push(m);
    return m;
  }

  /** mittlere Werte aller Stopps dieser Sitzung */
  werte(): { gasse: number | null; tankrate: number | null; stopps: number } {
    const l = this.messungen;
    return { gasse: mitte(l.flatMap((m) => (m.gasse != null ? [m.gasse] : []))), tankrate: mitte(l.flatMap((m) => (m.tankrate != null ? [m.tankrate] : []))), stopps: l.length };
  }
}
