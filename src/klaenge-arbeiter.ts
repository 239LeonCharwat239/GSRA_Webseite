// Rechnet die Klänge im Hintergrund, damit die Seite dabei nicht stockt (klaenge.ts schickt Aufträge, siehe dort)
import { fuerSchluessel } from "./klaenge-rechnen.ts";

addEventListener("message", (e: MessageEvent) => {
  const schluessel = String(e.data), p = fuerSchluessel(schluessel);
  postMessage({ schluessel, ...p }, { transfer: [p.links.buffer, p.rechts.buffer] });
});
