// Strecken von selbst vermessen (Wunsch 22.12.: „funktioniert das Auslesen nur, wenn Telemetrie an ist? … wenn man es
// anders auslesen kann, bau das bitte ein“).
//
// Höhen, genaue Lage und Kurvenform stehen nur in der Telemetrie-Datei von iRacing. Die muss man normalerweise mit Alt+L
// einschalten – daran denkt keiner. Die App schaltet sie darum selbst ein (offizielle Nachricht des iRacing-SDK), solange
// die Strecke noch nicht gut vermessen ist, und danach wieder aus.
//
// Regeln: nur während du im Auto sitzt; nur abschalten, was die App selbst eingeschaltet hat; schaltest du die Aufzeichnung
// in der Sitzung selbst wieder aus, bleibt sie aus; klappt das Einschalten nicht, kommt einmal ein Hinweis auf Alt+L.

/** so viele Runden, dann ist eine Strecke gut vermessen */
export const GENUG_RUNDEN = 12;
/** so lange nach dem Einschalten muss iRacing „eingeschaltet“ melden */
const ANTWORT_MS = 10_000;
/** so lange außerhalb des Autos, dann wieder aus (die Datei wird fertig geschrieben) */
const DRAUSSEN_MS = 20_000;
const SCHALTER = "gsra_vermessen";

export type VermessenLage = {
  /** Simulation verbunden, du sitzt im Auto auf der Strecke */
  verbunden: boolean; imAuto: boolean;
  /** iRacing meldet: Aufzeichnung eingeschaltet (null = meldet es nicht) */
  an: boolean | null;
  strecke: string | null;
  /** Runden, die im gespeicherten Streckenprofil stecken, und fertige Runden seit dem Einschalten */
  profilRunden: number; neueRunden: number;
};
export type VermessenTat = "ein" | "aus" | "hinweis" | null;

export class Vermesser {
  /** die App hat eingeschaltet */
  selbst = false;
  private seit = 0;
  private bestaetigt = false;
  private ruhe = false;
  private strecke: string | null = null;
  private draussenSeit = 0;

  /** etwa einmal je Sekunde aufrufen; die Antwort ist auszuführen (Einschalten, Ausschalten, Hinweis zeigen) */
  schritt(l: VermessenLage, erlaubt: boolean, jetzt: number): VermessenTat {
    if (!l.verbunden || l.strecke !== this.strecke) {
      const aus = this.selbst && l.verbunden && l.an === true;
      this.strecke = l.strecke;
      this.selbst = this.bestaetigt = this.ruhe = false;
      this.draussenSeit = 0;
      return aus ? "aus" : null;
    }
    if (l.an == null || !l.strecke) return null;
    const genug = l.profilRunden + l.neueRunden >= GENUG_RUNDEN;
    if (this.selbst) {
      if (l.an) {
        this.bestaetigt = true;
        this.draussenSeit = l.imAuto ? 0 : this.draussenSeit || jetzt;
        if (genug || !erlaubt || (this.draussenSeit && jetzt - this.draussenSeit > DRAUSSEN_MS)) {
          this.selbst = this.bestaetigt = false;
          this.draussenSeit = 0;
          return "aus";
        }
        return null;
      }
      if (this.bestaetigt) {
        // du hast sie selbst wieder ausgeschaltet
        this.selbst = this.bestaetigt = false;
        this.ruhe = true;
        return null;
      }
      if (jetzt - this.seit < ANTWORT_MS) return null;
      this.selbst = false;
      this.ruhe = true;
      return "hinweis";
    }
    if (!erlaubt || genug || this.ruhe || l.an || !l.imAuto) return null;
    this.selbst = true;
    this.seit = jetzt;
    return "ein";
  }
}

export function vermessenAn(): boolean {
  try {
    return localStorage.getItem(SCHALTER) !== "0";
  } catch {
    return true;
  }
}
export function vermessenSetzen(an: boolean): void {
  try {
    localStorage.setItem(SCHALTER, an ? "1" : "0");
  } catch {
    /* privater Modus */
  }
}

/** Ein Satz dazu, wie gut die gezeigte Strecke gemessen ist – ohne Schönreden */
export function messStand(p: { quer?: unknown; seiten?: { gemessen?: number }; ausRunden?: { mitHoehe: boolean } } | null | undefined): string {
  if (!p) return "";
  const rand = Math.round((p.seiten?.gemessen ?? 0) * 100), teile: string[] = [];
  teile.push(!p.ausRunden || p.ausRunden.mitHoehe ? "Höhen gemessen" : "Höhen fehlen noch");
  teile.push(p.quer ? "Querneigung gemessen" : "Querneigung fehlt noch (eben gezeigt)");
  teile.push(rand >= 1 ? `Fahrbahnrand an ${rand} % gemessen, sonst typische Breite` : "Fahrbahnrand noch nicht gemessen (typische Breite)");
  return `${teile.join(", ")}.`;
}
