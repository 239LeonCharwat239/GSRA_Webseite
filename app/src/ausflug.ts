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
//
// Jede Stelle bleibt einzeln (Fund 24.12.: „in Kurve 3 neben der Strecke, das macht 2x“ – das zweite X kam in Kurve 7).
// Zusammen gehört nur, was iRacing selbst zusammenfasst: X zum selben Ausflug oder innerhalb weniger Sekunden – erst 1x
// neben der Strecke, dann wird daraus 2x für den Dreher.

export const MIN_AUSFLUG_S = 2.0;
export const NACHLAUF_S = 1.0;
/** so lange nach dem letzten X gehört ein weiteres noch zum selben Vorfall */
export const GLEICHER_VORFALL_S = 3.0;

/** Was iRacing zum Vorfall meldet (PlayerIncidents) */
export type VorfallArt = "neben" | "kontrolle" | "wand" | "auto";
const ARTEN: Record<number, VorfallArt> = { 1: "kontrolle", 2: "neben", 4: "wand", 5: "wand", 7: "auto", 8: "auto" };
export const vorfallArt = (log: number | null | undefined): VorfallArt | null => (log == null || !Number.isFinite(log) ? null : ARTEN[log & 0xff] ?? null);

/** Eine gewertete Stelle: Streckenanteil, an dem es begann, alle X dafür und was iRacing dazu meldet (bei mehreren Meldungen
 *  die schwerste). Kommt noch etwas dazu, wächst derselbe Eintrag mit */
export type VorfallStelle = { a: number | null; x: number; art: VorfallArt | null;
  /** das Spiel selbst hat die Runde hier gestrichen (Simulationen ohne X) */
  spiel?: true };
const SCHWERE: Record<VorfallArt, number> = { neben: 0, kontrolle: 1, wand: 2, auto: 3 };
const schwerer = (neu: VorfallArt, alt: VorfallArt | null) => (!alt || SCHWERE[neu] > SCHWERE[alt] ? neu : alt);

export type AusflugWertung<T> = {
  art: "neben_strecke" | "vorfall";
  marke: T;
  /** erste Wertung dieses Ausflugs (false: X kam zu einem schon gewerteten Ausflug dazu) */
  erste: boolean;
  /** Ort (Beginn des Ausflugs bzw. wo das X kam) und X; X = 0: Wertung nach Dauer */
  stelle: VorfallStelle;
  /** neue Stelle (false: gehört noch zur vorigen, deren Eintrag schon gewachsen ist) */
  neu: boolean;
};

type Laufender<T> = { beginn: number; ende: number | null; marke: T; anteil: number | null; stelle: VorfallStelle | null };

export class AusflugErkennung<T> {
  private a: Laufender<T> | null = null;
  private xVorher: number | null = null;
  /** letzte gewertete Stelle und wann ihr letztes X kam */
  private letzte: { zeit: number; marke: T; stelle: VorfallStelle } | null = null;
  /** letzte Meldung aus dem Vorfall-Protokoll */
  private meldung: { zeit: number; art: VorfallArt } | null = null;
  /** iRacing hat in dieser Sitzung schon X vergeben → nur noch X entscheidet */
  xAktiv = false;

  zuruecksetzen() {
    this.abbrechen();
    this.xVorher = null;
    this.xAktiv = false;
  }

  /** laufenden Ausflug vergessen (Auto in die Garage/Box gesetzt) – X-Stand und X-Zählung bleiben */
  abbrechen() {
    this.a = null;
    this.letzte = null;
    this.meldung = null;
  }

  private werten(zeit: number, x: number, a: Laufender<T> | null, marke: T, anteil: number | null): AusflugWertung<T> {
    const l = this.letzte, erste = !a?.stelle;
    const gleich = l && l.marke === marke && (l.stelle === a?.stelle || zeit - l.zeit <= GLEICHER_VORFALL_S);
    const stelle: VorfallStelle = gleich ? l.stelle : { a: anteil, x: 0, art: a ? "neben" : null };
    stelle.x += x;
    if (this.meldung && zeit - this.meldung.zeit <= NACHLAUF_S) stelle.art = schwerer(this.meldung.art, stelle.art);
    if (a) a.stelle = stelle;
    this.letzte = { zeit, marke, stelle };
    return { art: a ? "neben_strecke" : "vorfall", marke, erste, stelle, neu: !gleich };
  }

  /** marke = wem ein neuer Ausflug gehört (z. B. die laufende Runde). Liefert die Wertung, sobald sie feststeht:
   *  „neben_strecke“ (gehört der Marke des Ausflugs) oder „vorfall“ (X ohne Ausflug, gehört der aktuellen Marke).
   *  Kommt zu einem schon gewerteten Ausflug noch ein X, gibt es eine zweite Wertung mit derselben Stelle.
   *  meldung = Eintrag aus dem Vorfall-Protokoll: Er steht nur einen Messpunkt lang da, kurz vor oder kurz nach dem X */
  aufnehmen(zeit: number, lage: number | null | undefined, vorfaelle: number | null | undefined, marke: T, anteil: number | null = null, meldung: VorfallArt | null = null): AusflugWertung<T> | null {
    let wertung: AusflugWertung<T> | null = null;
    if (meldung) {
      const m = this.meldung, l = this.letzte;
      this.meldung = { zeit, art: schwerer(meldung, m && zeit - m.zeit <= NACHLAUF_S ? m.art : null) };
      if (l && zeit - l.zeit <= NACHLAUF_S) l.stelle.art = schwerer(meldung, l.stelle.art);
    }
    if (lage === 0) {
      // kurze Unterbrechungen (unter 1 s wieder neben der Strecke) gehören zum selben Ausflug
      if (!this.a || (this.a.ende != null && zeit - this.a.ende > NACHLAUF_S)) this.a = { beginn: zeit, ende: null, marke, anteil, stelle: null };
      else this.a.ende = null;
      if (!this.a.stelle && !this.xAktiv && zeit - this.a.beginn >= MIN_AUSFLUG_S) wertung = this.werten(zeit, 0, this.a, this.a.marke, this.a.anteil);
    } else if (this.a && this.a.ende == null) this.a.ende = zeit;
    if (vorfaelle != null && Number.isFinite(vorfaelle)) {
      if (this.xVorher != null && vorfaelle > this.xVorher) {
        this.xAktiv = true;
        const x = vorfaelle - this.xVorher, a = this.a;
        wertung = a && (a.ende == null || zeit - a.ende <= NACHLAUF_S) ? this.werten(zeit, x, a, a.marke, a.anteil) : this.werten(zeit, x, null, marke, anteil);
      }
      this.xVorher = vorfaelle;
    }
    return wertung;
  }
}
