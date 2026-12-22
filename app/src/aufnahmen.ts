// Fertig aufgenommene Ansagen (Wunsch 22.12.: menschliche Stimme, die je Satz nichts kostet): Feste Funksprüche liegen
// als Aufnahme einer erfundenen Stimme bereit und kommen sofort. Ein Satz mit Werten wird aus wenigen Aufnahmen
// zusammengesetzt („Neue Bestzeit“ + „eins siebenundzwanzig Komma eins“ + „Stark“) – nur an Stellen, an denen auch ein
// Mensch kurz absetzt. Fehlt ein Teil (Fahrername, freie Antwort der KI), spricht den ganzen Funkspruch die bisherige
// Stimme: Mitten im Satz die Stimme zu wechseln klingt schlechter als gar keine Aufnahme.
// Was aufgenommen wird, steht in aufnahme-liste.ts.
import { zahlenAusschreiben, zumSprechen } from "./ansagen.ts";

export type Aufnahmen<Ton> = {
  sprache: string;
  hat: (schluessel: string) => boolean;
  laden: (schluessel: string) => Promise<Ton>;
};

/** So steht ein Satz im Verzeichnis der Aufnahmen: gesprochene Wörter, klein, ohne Satzzeichen */
export const aufnahmeSchluessel = (gesprochen: string): string =>
  gesprochen.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Satz aus möglichst wenigen Aufnahmen zusammensetzen; null, wenn ein Teil fehlt */
export function zerlegen(satz: string, hat: (schluessel: string) => boolean): string[] | null {
  const woerter = aufnahmeSchluessel(zahlenAusschreiben(zumSprechen(satz, "de"))).split(" ").filter(Boolean);
  // von hinten: beste[i] = kürzeste Zerlegung ab Wort i
  const beste: Array<string[] | null> = Array(woerter.length + 1).fill(null);
  beste[woerter.length] = [];
  for (let i = woerter.length - 1; i >= 0; i--) {
    for (let j = woerter.length; j > i; j--) {
      const rest = beste[j], teil = woerter.slice(i, j).join(" ");
      if (rest && (!beste[i] || rest.length + 1 < beste[i]!.length) && hat(teil)) beste[i] = [teil, ...rest];
    }
  }
  return woerter.length ? beste[0] : null;
}

/** Alle Teile eines Funkspruchs; null, sobald auch nur ein Satz nicht ganz aus Aufnahmen besteht */
export function spruchZerlegen(saetze: string[], hat: (schluessel: string) => boolean): string[][] | null {
  const teile = saetze.map((s) => zerlegen(s, hat));
  return teile.length && teile.every((t) => t !== null) ? teile : null;
}
