// Web-Ansicht (Wunsch 05.12.: Runden aus dem Konto auf Handy und Laptop ansehen – mit Vergleich, Diagrammen und 3D).
//
// Dieselbe Oberfläche wie die App, als Teil der Webseite unter /telemetrie/ gebaut (npm run build:web im App-Ordner,
// Vercel baut sie mit). Kein zweiter Nachbau: Neue Vergleichs-Funktionen der App sind damit automatisch auch dort.
// Unterschiede zur App:
//  * Anmeldung = die der Webseite (gleiche Adresse, gleicher Speicher – kein eigener App-Schlüssel)
//  * nur der Vergleich; alles, was iRacing am PC braucht (Live, Sprit, Funk, Spotter), bleibt in der App
//  * GSRA-Seiten in der Leiste sind normale Links auf die Webseite
//  * die Runden kommen aus dem Konto (SQL 068) und liegen danach im Browser-Speicher dieses Geräts

/** true nur im Web-Build (vite build --mode web); in Tests und in der App false */
export const webAnsicht: boolean = (import.meta as ImportMeta & { env?: { MODE?: string } }).env?.MODE === "web";

/** Erlaubte Ziele auf der Webseite: nur eigene Seiten „name.html“ (mit optionalen Parametern), nichts Fremdes */
export function webseitenZiel(seite: string): string | null {
  return /^[\w-]+\.html(\?[\w=&%.-]*)?$/.test(seite) ? `/${seite}` : null;
}

/** Anmeldung auf der Webseite, danach zurück zur Web-Ansicht */
export const anmeldeZiel = () => "/login.html?weiter=telemetrie%2F";
