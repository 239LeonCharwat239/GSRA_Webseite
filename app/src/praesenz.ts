// Online-Status und „spielt gerade …“ aus der App (Wunsch 02.12.):
//  * Online heißt: die App wird benutzt (Maus/Tastatur in den letzten 5 Minuten) ODER es läuft gerade eine Simulation.
//    Fund 02.12.: Wer die App bzw. einen GSRA-Tab offen ließ, stand rund um die Uhr auf „online“ – jetzt nicht mehr.
//  * Das Spiel muss man in der App nicht mehr auswählen: Läuft eine Simulation (iRacing verbunden oder am Programm
//    erkannt), meldet die App „spielt gerade …“; ist sie beendet, verschwindet der Status wieder.
// Gemeldet wird über dieselben geprüften Datenbank-Funktionen wie auf der Webseite: gsra_puls (SQL 076) als Lebenszeichen –
// eine Anfrage je Minute, die auch gleich sagt, ob es Neues im Messenger gibt (24.12., Kosten senken) – und
// touch_presence (SQL 049) für „spielt gerade …“. Fehlt SQL 076 noch, laufen die alten Einzelfragen.
// Datenbank erst beim Melden laden (die Regeln oben bleiben ohne Netz prüfbar)
const sb = async () => (await import("./konto.ts")).sb();

const AKTIV_MS = 5 * 60 * 1000;
const TAKT_MS = 60 * 1000;
const RUHIG_MS = 5 * 60 * 1000;

/** Soll gerade ein Lebenszeichen raus? (rein, ohne Netz – für Tests) */
export function lebenszeichenNoetig(jetzt: number, letzteBedienung: number, verborgen: boolean, spiel: string | null): boolean {
  return spiel != null || (!verborgen && jetzt - letzteBedienung < AKTIV_MS);
}

/** Was ist jetzt dran? "aktiv": Lebenszeichen; "ruhig": Fenster offen, aber lange nichts bedient – nur alle 5 Minuten nach
 *  Neuem sehen, ohne online zu wirken; null: nichts. „zuletzt“ = letzte Anfrage (rein, ohne Netz – für Tests) */
export function pulsArt(jetzt: number, letzteBedienung: number, verborgen: boolean, spiel: string | null, zuletzt: number): "aktiv" | "ruhig" | null {
  if (lebenszeichenNoetig(jetzt, letzteBedienung, verborgen, spiel)) return "aktiv";
  return !verborgen && jetzt - zuletzt >= RUHIG_MS ? "ruhig" : null;
}

/** Spielname für den Status: nur kurze, saubere Namen (max. 40 Zeichen wie in der Datenbank) */
export function spielName(name: string | null | undefined): string | null {
  const n = (name ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 40);
  return n || null;
}

export class Praesenz {
  private letzteBedienung = Date.now();
  private zuletzt = 0;
  private gemeldetesSpiel: string | null = null;
  private pulsNeu = true;
  private readonly angemeldet: () => boolean;
  private readonly spiel: () => string | null;
  private readonly neues: (da: boolean) => void;

  /** neues: gibt es ungelesene Nachrichten, Anfragen oder Hinweise? (roter Punkt am Messenger) */
  constructor(angemeldet: () => boolean, spiel: () => string | null, neues: (da: boolean) => void) {
    this.angemeldet = angemeldet;
    this.spiel = spiel;
    this.neues = neues;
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
    if (!this.angemeldet()) {
      this.neues(false);
      return;
    }
    const spiel = spielName(this.spiel()), jetzt = Date.now();
    try {
      const db = await sb();
      if (spiel !== this.gemeldetesSpiel) {
        await db.rpc("touch_presence", { _game: spiel, _set_game: true });
        this.gemeldetesSpiel = spiel;
      }
      const art = pulsArt(jetzt, this.letzteBedienung, document.hidden, spiel, this.zuletzt);
      if (!art) return;
      this.zuletzt = jetzt;
      if (this.pulsNeu) {
        const { data, error } = await db.rpc("gsra_puls", { _aktiv: art === "aktiv" });
        if (!error) this.neues((data as { ungelesen?: unknown } | null)?.ungelesen === true);
        if (!error || !/could not find the function|schema cache/i.test(error.message)) return;
        this.pulsNeu = false;
      }
      if (art === "aktiv") await db.rpc("presence_ping");
      const { data, error } = await db.rpc("messenger_hinweis");
      if (!error) this.neues(data === true);
    } catch {
      /* ohne Netz: beim nächsten Takt wieder */
    }
  }
}
