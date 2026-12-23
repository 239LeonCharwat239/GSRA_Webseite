// Prüfblatt beim Bauen eines Autos: dasselbe Auto groß von sechs Seiten, zum Vergleich mit Fotos (im Ordner app):
//   node werkzeuge/autoblatt.ts <Name> <Zieldatei.png> [Farbe rrggbb] [Ansichten "dreh,hoch,Punkte je Meter[,vor,auf];…"]
import { writeFileSync } from "node:fs";
import { FARBEN } from "./autofarben.ts";
import { laden, malen, png, typVon, type Bild } from "./autozeichner.ts";

const [name, ziel, hex = "c9ced6", wahl] = process.argv.slice(2), B = 760, H = 400;
const lack = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
const ansichten = wahl ? wahl.split(";").map((x) => x.split(",").map(Number)) : [[42, 8, 175], [90, 3, 146], [138, 10, 175], [0, 4, 250], [90, 89, 146], [180, 4, 250]];
const a = await laden(name), felge = await laden(a.masse?.felge ?? "felge-1"), spalten = Math.min(ansichten.length, wahl && ansichten.length < 3 ? 1 : 2 + Number(ansichten.length > 4)), zeilen = Math.ceil(ansichten.length / spalten);
const passend = wahl ? 1 : Math.min(1, 2.32 / (a.masse?.halb ?? (name === "prototyp" || name === "formel" ? 2.6 : 2.3)));
const blatt: Bild = { breit: B * spalten, hoch: H * zeilen, daten: new Uint8Array(B * spalten * H * zeilen * 4) };
ansichten.forEach(([dreh, hoch, massstab, vor = 0, auf = 0], n) => {
  const b = malen(a, felge, typVon(name, a), { dreh, hoch, weit: dreh % 90 ? 9 : 30, breite: B, hoehe: H, fein: process.env.FEIN ? 2 : 1, massstab: massstab * passend, lack, farben: hex === "renn" ? FARBEN[name] : undefined, boden: Boolean(process.env.FEIN) && hoch > 2, ziel: [0, vor, 0.62 + auf] });
  const ox = (n % spalten) * B, oy = Math.floor(n / spalten) * H;
  for (let y = 0; y < H; y++) for (let x = 0; x < B; x++) {
    const q = (y * B + x) * 4, o = ((oy + y) * blatt.breit + ox + x) * 4, t = b.daten[q + 3] / 255, grund = 150 + (y / H) * 40;
    for (let k = 0; k < 3; k++) blatt.daten[o + k] = Math.round(b.daten[q + k] * t + grund * (1 - t));
    blatt.daten[o + 3] = 255;
  }
});
writeFileSync(ziel, png(blatt));
console.log(`${ziel} ${blatt.breit}×${blatt.hoch}`);
