// Ausflüge neben die Strecke erkennen (Fund 29.11., Monza im GT3): iRacings Lage-Meldung „neben der Strecke“
// (PlayerTrackSurface) springt beim Überfahren breiter Randsteine oft für Bruchteile einer Sekunde an, ohne dass iRacing
// einen Ausflug wertet – in Lesmo 1 dreimal (0,17 s, 0,55 s, 0,87 s), jedes Mal ohne X. Die App erklärte diese Runden
// für ungültig, obwohl der Fahrer sauber war (und es wirkte wie „die Runde davor“).
//
// Gewertet wird deshalb nur noch, was auch iRacing wertet:
//  * iRacing vergibt Vorfallpunkte während des Ausflugs oder bis 1 s danach (X kommt oft 0,2–0,4 s später), oder
//  * das Auto ist mindestens 1,5 s am Stück neben der Strecke (für Sitzungen, in denen iRacing keine X zählt).
// Der Ausflug gehört der Runde, in der er BEGANN – auch wenn das X erst nach der Ziellinie ankommt.

export const MIN_AUSFLUG_S = 1.5;
export const NACHLAUF_S = 1.0;

export type AusflugWertung<T> = { art: "neben_strecke" | "vorfall"; marke: T };

type Laufender<T> = { beginn: number; ende: number | null; marke: T; gewertet: boolean };

export class AusflugErkennung<T> {
  private a: Laufender<T> | null = null;
  private xVorher: number | null = null;

  zuruecksetzen() {
    this.a = null;
    this.xVorher = null;
  }

  /** marke = wem ein neuer Ausflug gehört (z. B. die laufende Runde). Liefert die Wertung, sobald sie feststeht:
   *  „neben_strecke“ (gehört der Marke des Ausflugs) oder „vorfall“ (X ohne Ausflug, gehört der aktuellen Marke). */
  aufnehmen(zeit: number, lage: number | null | undefined, vorfaelle: number | null | undefined, marke: T): AusflugWertung<T> | null {
    let wertung: AusflugWertung<T> | null = null;
    if (lage === 0) {
      // kurze Unterbrechungen (unter 1 s wieder neben der Strecke) gehören zum selben Ausflug
      if (!this.a || (this.a.ende != null && zeit - this.a.ende > NACHLAUF_S)) this.a = { beginn: zeit, ende: null, marke, gewertet: false };
      else this.a.ende = null;
      if (!this.a.gewertet && zeit - this.a.beginn >= MIN_AUSFLUG_S) {
        this.a.gewertet = true;
        wertung = { art: "neben_strecke", marke: this.a.marke };
      }
    } else if (this.a && this.a.ende == null) this.a.ende = zeit;
    if (vorfaelle != null && Number.isFinite(vorfaelle)) {
      if (this.xVorher != null && vorfaelle > this.xVorher) {
        const a = this.a;
        if (a && (a.ende == null || zeit - a.ende <= NACHLAUF_S)) {
          if (!a.gewertet) {
            a.gewertet = true;
            wertung = { art: "neben_strecke", marke: a.marke };
          }
        } else wertung = { art: "vorfall", marke };
      }
      this.xVorher = vorfaelle;
    }
    return wertung;
  }
}
