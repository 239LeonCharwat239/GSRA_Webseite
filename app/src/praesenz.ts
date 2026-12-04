// Online-Status und „spielt gerade …“ aus der App (Wunsch 02.12.):
//  * Online heißt: die App wird benutzt (Maus/Tastatur in den letzten 5 Minuten) ODER es läuft gerade eine Simulation.
//    Fund 02.12.: Wer die App bzw. einen GSRA-Tab offen ließ, stand rund um die Uhr auf „online“ – jetzt nicht mehr.
//  * Das Spiel muss man in der App nicht mehr auswählen: Läuft eine Simulation (iRacing verbunden oder am Programm
//    erkannt), meldet die App „spielt gerade …“; ist sie beendet, verschwindet der Status wieder.
// Gemeldet wird über dieselben geprüften Datenbank-Funktionen wie auf der Webseite: presence_ping (SQL 066) als
// Lebenszeichen, touch_presence (SQL 049) für „spielt gerade …“.
// Datenbank erst beim Melden laden (die Regeln oben bleiben ohne Netz prüfbar)
const sb = async () => (await import("./konto.ts")).sb();

const AKTIV_MS = 5 * 60 * 1000;
const TAKT_MS = 60 * 1000;

/** Soll gerade ein Lebenszeichen raus? (rein, ohne Netz – für Tests) */
export function lebenszeichenNoetig(jetzt: number, letzteBedienung: number, verborgen: boolean, spiel: string | null): boolean {
  return spiel != null || (!verborgen && jetzt - letzteBedienung < AKTIV_MS);
}

/** Spielname für den Status: nur kurze, saubere Namen (max. 40 Zeichen wie in der Datenbank) */
export function spielName(name: string | null | undefined): string | null {
  const n = (name ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 40);
  return n || null;
}

export class Praesenz {
  private letzteBedienung = Date.now();
  private gemeldetesSpiel: string | null = null;
  private lebenszeichen: "presence_ping" | "touch_presence" = "presence_ping";
  private readonly angemeldet: () => boolean;
  private readonly spiel: () => string | null;

  constructor(angemeldet: () => boolean, spiel: () => string | null) {
    this.angemeldet = angemeldet;
    this.spiel = spiel;
  }

  start() {
    const merken = () => { this.letzteBedienung = Date.now(); };
    for (const art of ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"]) window.addEventListener(art, merken, { passive: true, capture: true });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) return;
      merken();
      void this.takt();
    });
    window.setInterval(() => void this.takt(), TAKT_MS);
    void this.takt();
  }

  /** Läuft eine Simulation an oder ist sie beendet: sofort melden (nicht erst beim nächsten Takt) */
  spielGeaendert() {
    void this.takt();
  }

  private async takt() {
    if (!this.angemeldet()) return;
    const spiel = spielName(this.spiel());
    try {
      if (spiel !== this.gemeldetesSpiel) {
        // Spiel setzen bzw. entfernen – zählt auch als Lebenszeichen
        await (await sb()).rpc("touch_presence", { _game: spiel, _set_game: true });
        this.gemeldetesSpiel = spiel;
        return;
      }
      if (lebenszeichenNoetig(Date.now(), this.letzteBedienung, document.hidden, spiel)) {
        // presence_ping (SQL 066): nur wer wirklich da ist, zählt; ohne 066 wie bisher über touch_presence
        const db = await sb();
        const { error } = await db.rpc(this.lebenszeichen);
        if (error && this.lebenszeichen === "presence_ping" && /could not find the function|schema cache/i.test(error.message)) {
          this.lebenszeichen = "touch_presence";
          await db.rpc("touch_presence");
        }
      }
    } catch {
      /* ohne Netz: beim nächsten Takt wieder */
    }
  }
}
