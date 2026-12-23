// Kleine Bilder aller Automodelle für Vergleich, Rundenauswahl und Listen (Wunsch 22.12.: „… auch ein Porsche gegen einen
// Ferrari sozusagen gezeigt“). Gerechnet aus denselben Dateien wie die 3D-Ansicht (app/src/autos/*.auto) – so zeigt das Bild
// immer genau das Auto, das auch in 3D fährt. Nach jedem neuen Modell einmal laufen lassen (im Ordner app):
//   node werkzeuge/autobilder.ts [Name …]
// Ergebnis: app/src/autos/<Name>.png, 420 Punkte breit, durchsichtiger Hintergrund mit Bodenschatten, Farbgebung aus autofarben.ts.
import { readdirSync, writeFileSync } from "node:fs";
import { FARBEN } from "./autofarben.ts";
import { laden, LISTE, malen, ORT, png, typVon } from "./autozeichner.ts";

const wahl = process.argv.slice(2), namen = readdirSync(ORT).filter((n) => n.endsWith(".auto") && !/^(felge|lenkrad)-/.test(n)).map((n) => n.slice(0, -5)).filter((n) => !wahl.length || wahl.includes(n));
for (const name of namen) {
  const a = await laden(name), b = malen(a, await laden(a.masse?.felge ?? "felge-1"), typVon(name, a), { ...LISTE, farben: FARBEN[name] }), datei = png(b);
  writeFileSync(new URL(`${name}.png`, ORT), datei);
  console.log(`${name}.png ${b.breit}×${b.hoch}, ${Math.round(datei.length / 1024)} KB`);
}
