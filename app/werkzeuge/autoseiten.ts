// Seitenbilder aller Automodelle für die Kachel „Fahrwerk“ (29.12.: „alles im GSRA-Look“). Gerechnet aus denselben Dateien wie
// die 3D-Ansicht, in GSRA-Farben. Je Auto zwei Bilder übereinander: oben die Karosserie, darunter die Räder – so kann sich die
// Karosserie in der App heben und senken, während die Räder auf der Strecke stehen bleiben. Bei jedem Auto liegen die Achsen an
// derselben Stelle (SEITE in fahrwerk-ansicht.ts), und der Unterboden der Karosserie liegt genau auf der Fahrbahn: 0 mm.
// Dazu das Auto von oben (vorn ist oben) für die Dämpfer.
//   node werkzeuge/autoseiten.ts <Zielordner> [--oben] [Name …]     schreibt seite-/oben-<Name>.png; danach mit werkzeuge/webp.py verkleinern
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { farbeAusHex, type Farbgebung } from "./autofarben.ts";
import { laden, malen, ORT, png, typVon, type Bild } from "./autozeichner.ts";
import { HINTERRAD, VORDERRAD, type AutoTyp } from "../src/automodelle.ts";
import type { AutoDatei } from "../src/auto-datei.ts";

/** Maße in der App: 640 × 200, Achsen bei 160 (hinten) und 484 (vorn), Fahrbahn bei 190; hier 1,25-fach fein */
const FEIN = 1.25, B = 640, H = 200, HINTEN = 160, VORN = 484, BODEN = 190;
const GSRA: Farbgebung = { haupt: farbeAusHex("1257ff"), zweit: farbeAusHex("f2f5fa"), linie: farbeAusHex("ffcc00"), muster: "flanke" };

function vonDerSeite(a: AutoDatei, felge: AutoDatei, typ: AutoTyp): Bild {
  const v = a.masse?.vorn ?? VORDERRAD[typ], h = a.masse?.hinten ?? HINTERRAD[typ];
  const m = ((VORN - HINTEN) * FEIN) / (v.y - h.y), mitteY = (v.y + h.y) / 2 + ((B / 2 - (VORN + HINTEN) / 2) * FEIN) / m, ueber = ((BODEN - H / 2) * FEIN) / m;
  // Unterboden: tiefster Punkt zwischen den Achsen
  let unten = 9;
  for (let i = 0; i < a.ecken.length; i += 10) if (a.ecken[i + 1] > h.y + 0.5 && a.ecken[i + 1] < v.y - 0.5) unten = Math.min(unten, a.ecken[i + 2]);
  const wie = { dreh: 90, hoch: 0, weit: 400, breite: B * FEIN, hoehe: H * FEIN, fein: 3, massstab: m, farben: GSRA };
  // Radkasten und Aufhängung hinter dem Rad weglassen, sonst verdeckten sie das Rad: Die App malt dort eine dunkle Fläche
  const imRadkasten = ([x, y, z]: [number, number, number]) => [v, h].some((r) => x < r.x + r.breite / 2 - 0.05 && Math.hypot(y - r.y, z - r.r) < r.r * 1.24);
  const oben = malen(a, felge, typ, { ...wie, nur: "koerper", weg: imRadkasten, ziel: [0, mitteY, unten + ueber] }), raeder = malen(a, felge, typ, { ...wie, nur: "raeder", ziel: [0, mitteY, ueber] });
  const daten = new Uint8Array(oben.daten.length * 2);
  daten.set(oben.daten);
  daten.set(raeder.daten, oben.daten.length);
  return { breit: oben.breit, hoch: oben.hoch * 2, daten };
}
function vonOben(a: AutoDatei, felge: AutoDatei, typ: AutoTyp): Bild {
  let y0 = 9, y1 = -9;
  for (let i = 1; i < a.ecken.length; i += 10) { y0 = Math.min(y0, a.ecken[i]); y1 = Math.max(y1, a.ecken[i]); }
  return malen(a, felge, typ, { dreh: 180, hoch: 89.9, weit: 400, breite: 168, hoehe: 400, fein: 3, massstab: 72, decke: 0.9, farben: GSRA, ziel: [0, (y0 + y1) / 2, 0.5] });
}

const nurOben = process.argv.includes("--oben"), [ziel, ...wahl] = process.argv.slice(2).filter((x) => x !== "--oben"), ordner = pathToFileURL(resolve(ziel) + "/");
mkdirSync(ordner, { recursive: true });
for (const name of readdirSync(ORT).filter((n) => n.endsWith(".auto") && !/^(felge|lenkrad)-/.test(n)).map((n) => n.slice(0, -5)).filter((n) => !wahl.length || wahl.includes(n))) {
  const a = await laden(name), typ = typVon(name, a), felge = await laden(a.masse?.felge ?? "felge-1");
  if (!nurOben) writeFileSync(new URL(`seite-${name}.png`, ordner), png(vonDerSeite(a, felge, typ)));
  writeFileSync(new URL(`oben-${name}.png`, ordner), png(vonOben(a, felge, typ)));
  console.log(name);
}
