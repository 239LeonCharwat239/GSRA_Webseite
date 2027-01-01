// Funktöne des Renningenieurs (Wunsch 01.01.): Sobald das Mikrofon zuhört, kommt ein Ton, und sobald es nicht mehr zuhört,
// kommt einer – jedes Mal, egal wie die Frage endet (losgelassen, Sprechpause, zu kurz, nichts gehört, Fehler, „Hey Kim“).
// Fund 01.01.: Vorher kam der zweite Ton nur, wenn eine Frage erkannt wurde, und nach dem Signalwort nie.

/** So lange nach dem ersten Ton darf der zweite frühestens kommen, sonst verschwimmen beide */
export const ABSTAND_MS = 320;
const OFFEN = new Set(["signal", "hoert"]), ZU = new Set(["zu", "erkennt", "text", "leer", "fehler"]);

/** Bekommt jede Meldung der Spracherkennung und spielt „an“ und „aus“ genau im Wechsel */
export function mikroToene(spielen: (art: "an" | "aus") => void, uhr: () => number = () => Date.now(),
  spaeter: (f: () => void, ms: number) => void = (f, ms) => void setTimeout(f, ms)): (zustand: string) => void {
  let offen = false, seit = 0;
  return (zustand) => {
    if (OFFEN.has(zustand) && !offen) { offen = true; seit = uhr(); spielen("an"); }
    else if (ZU.has(zustand) && offen) {
      offen = false;
      const warten = ABSTAND_MS - (uhr() - seit);
      if (warten > 0) spaeter(() => { if (!offen) spielen("aus"); }, warten); else spielen("aus");
    }
  };
}
