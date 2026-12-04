// Telemetrie-Datei im Hintergrund lesen (Wunsch 04.12.: automatisch übernehmen, ohne dass die App hakt): große .ibt-Dateien
// (Hunderte MB) werden hier zerlegt, die Oberfläche bleibt flüssig. Ergebnis bzw. Fehlertext gehen zurück an ibt-import.ts.
import { ibtLesen } from "./ibt.ts";

type Auftrag = { daten: ArrayBuffer };

self.addEventListener("message", (e: MessageEvent<Auftrag>) => {
  try {
    if (!(e.data?.daten instanceof ArrayBuffer)) throw new Error("Keine Datei übergeben.");
    self.postMessage({ ok: true, datei: ibtLesen(e.data.daten) });
  } catch (err) {
    self.postMessage({ ok: false, fehler: err instanceof Error ? err.message : String(err) });
  }
});
