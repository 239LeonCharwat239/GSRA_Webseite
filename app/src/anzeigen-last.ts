// Bremsen die Anzeigen das Spiel? (Fund 01.01.: „noch 30 oder 20 FPS … ich bin mir nicht ganz sicher“) iRacing nennt seine Bilder je
// Sekunde selbst. Daraus entsteht zweierlei, beides ohne DOM und damit testbar:
//  * Schafft das Spiel nur wenige Bilder, zeichnen die Anzeigen von allein seltener.
//  * „Leistung prüfen“ misst einmal ohne und einmal mit Anzeigen und sagt ehrlich, was sie kosten.

/** Darunter wird gespart, darüber wieder normal gezeichnet (Abstand dazwischen, damit es nicht hin- und herspringt) */
const KNAPP = 50, GUT = 65, KNAPP_MS = 8000, GUT_MS = 30_000;

export const mitte = (l: readonly number[]): number | null => {
  if (!l.length) return null;
  const s = [...l].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Entscheidet, ob sparsam gezeichnet wird. Ein kurzer Ruckler zählt nicht, nur ein anhaltend niedriger Wert */
export class SparWaechter {
  sparsam = false;
  private seit: number | null = null;
  /** Antwort: hat sich etwas geändert? */
  messen(jetzt: number, bilder: number | null): boolean {
    const kippt = bilder != null && (this.sparsam ? bilder > GUT : bilder < KNAPP);
    if (!kippt) { this.seit = null; return false; }
    this.seit ??= jetzt;
    if (jetzt - this.seit < (this.sparsam ? GUT_MS : KNAPP_MS)) return false;
    this.sparsam = !this.sparsam;
    this.seit = null;
    return true;
  }
}

/** Was „Leistung prüfen“ gerade tut. Nach jedem Umschalten zählt die erste Zeit nicht mit, bis sich das Spiel gefangen hat */
export const MESSUNG = { warten: 3000, messen: 7000 } as const;
export class LeistungsMessung {
  private readonly werte: { ohne: number[]; mit: number[] } = { ohne: [], mit: [] };
  private readonly start: number;
  constructor(start: number) { this.start = start; }
  phase(jetzt: number): "ohne" | "mit" | "fertig" {
    const t = jetzt - this.start, je = MESSUNG.warten + MESSUNG.messen;
    return t < je ? "ohne" : t < 2 * je ? "mit" : "fertig";
  }
  messen(jetzt: number, bilder: number | null): void {
    const p = this.phase(jetzt), t = (jetzt - this.start) % (MESSUNG.warten + MESSUNG.messen);
    if (p !== "fertig" && bilder != null && t >= MESSUNG.warten) this.werte[p].push(bilder);
  }
  ergebnis(): { ohne: number; mit: number } | null {
    const o = mitte(this.werte.ohne), m = mitte(this.werte.mit);
    return o == null || m == null || this.werte.ohne.length < 10 || this.werte.mit.length < 10 ? null : { ohne: Math.round(o), mit: Math.round(m) };
  }
}
/** Ergebnis in Worten: was gemessen ist, und was man tun kann */
export function leistungText(e: { ohne: number; mit: number } | null): string {
  if (!e) return "Das Spiel hat zu wenige Werte geschickt. Setz dich ins Auto und prüf es noch einmal.";
  const zahl = `Ohne Anzeigen ${e.ohne}, mit Anzeigen ${e.mit} Bilder pro Sekunde.`, weg = (e.ohne - e.mit) / Math.max(1, e.ohne);
  if (weg < 0.04) return `${zahl} ${e.mit < KNAPP ? "An den Anzeigen liegt es also nicht, dass dein Spiel langsam läuft." : "Die Anzeigen bremsen dein Spiel nicht."}`;
  if (weg < 0.12) return `${zahl} Das kosten sie, im Fahren merkst du davon kaum etwas.`;
  return `${zahl} Das ist spürbar. Nimm die Anordnung „Nur das Nötigste“ oder stell im Spiel die Grafik eine Stufe niedriger.`;
}
