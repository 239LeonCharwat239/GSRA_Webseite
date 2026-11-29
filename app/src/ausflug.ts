// Ausflüge neben die Strecke erkennen (Fund 29.11., Monza im GT3): iRacings Lage-Meldung „neben der Strecke“
// (PlayerTrackSurface) springt beim Überfahren breiter Randsteine oft für Bruchteile einer Sekunde an, ohne dass iRacing
// einen Ausflug wertet – in Lesmo 1 dreimal (0,17 s, 0,55 s, 0,87 s), jedes Mal ohne X. Die App erklärte diese Runden
// für ungültig, obwohl der Fahrer sauber war (und weil der echte Ausflug jeweils eine Runde vorher lag, wirkte es wie
// „die Runde davor“).
//
// Gewertet wird deshalb nur, was auch iRacing wertet:
//  * iRacing vergibt Vorfallpunkte während des Ausflugs oder bis 1 s danach (X kommt oft 0,2–0,4 s später), oder
//  * solange iRacing in dieser Sitzung noch kein X vergeben hat (manche Sitzungsarten zählen keine X): das Auto ist
//    mindestens 2 s am Stück neben der Strecke. Sobald iRacing X zählt, entscheidet nur noch das X.
// Der Ausflug gehört der Runde, in der er BEGANN – auch wenn das X erst nach der Ziellinie ankommt.

export const MIN_AUSFLUG_S = 2.0;
export const NACHLAUF_S = 1.0;

export type AusflugWertung<T> = {
  art: "neben_strecke" | "vorfall";
  marke: T;
  /** Streckenanteil, an dem der Ausflug begann (bei „vorfall“: wo das X kam) */
  anteil: number | null;
  /** neue Vorfallpunkte (0 = Wertung nach Dauer, ohne X) */
  x: number;
  /** erste Wertung dieses Ausflugs (false: X kam zu einem schon gewerteten Ausflug dazu) */
  erste: boolean;
};

type Laufender<T> = { beginn: number; ende: number | null; marke: T; anteil: number | null; gewertet: boolean };

export class AusflugErkennung<T> {
  private a: Laufender<T> | null = null;
  private xVorher: number | null = null;
  /** iRacing hat in dieser Sitzung schon X vergeben → nur noch X entscheidet */
  xAktiv = false;

  zuruecksetzen() {
    this.a = null;
    this.xVorher = null;
    this.xAktiv = false;
  }

  /** laufenden Ausflug vergessen (Auto in die Garage/Box gesetzt) – X-Stand und X-Zählung bleiben */
  abbrechen() {
    this.a = null;
  }

  /** marke = wem ein neuer Ausflug gehört (z. B. die laufende Runde). Liefert die Wertung, sobald sie feststeht:
   *  „neben_strecke“ (gehört der Marke des Ausflugs) oder „vorfall“ (X ohne Ausflug, gehört der aktuellen Marke).
   *  Kommt zu einem schon gewerteten Ausflug noch ein X, gibt es eine zweite Wertung mit diesem X. */
  aufnehmen(zeit: number, lage: number | null | undefined, vorfaelle: number | null | undefined, marke: T, anteil: number | null = null): AusflugWertung<T> | null {
    let wertung: AusflugWertung<T> | null = null;
    if (lage === 0) {
      // kurze Unterbrechungen (unter 1 s wieder neben der Strecke) gehören zum selben Ausflug
      if (!this.a || (this.a.ende != null && zeit - this.a.ende > NACHLAUF_S)) this.a = { beginn: zeit, ende: null, marke, anteil, gewertet: false };
      else this.a.ende = null;
      if (!this.a.gewertet && !this.xAktiv && zeit - this.a.beginn >= MIN_AUSFLUG_S) {
        this.a.gewertet = true;
        wertung = { art: "neben_strecke", marke: this.a.marke, anteil: this.a.anteil, x: 0, erste: true };
      }
    } else if (this.a && this.a.ende == null) this.a.ende = zeit;
    if (vorfaelle != null && Number.isFinite(vorfaelle)) {
      if (this.xVorher != null && vorfaelle > this.xVorher) {
        const x = vorfaelle - this.xVorher;
        this.xAktiv = true;
        const a = this.a;
        if (a && (a.ende == null || zeit - a.ende <= NACHLAUF_S)) {
          wertung = { art: "neben_strecke", marke: a.marke, anteil: a.anteil, x, erste: !a.gewertet };
          a.gewertet = true;
        } else wertung = { art: "vorfall", marke, anteil, x, erste: true };
      }
      this.xVorher = vorfaelle;
    }
    return wertung;
  }
}
