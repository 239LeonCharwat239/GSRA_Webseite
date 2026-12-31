// Prüft die festen Dateien der GSRA-Lackierungen (lack/1/) und die Zuordnung Vorlage ↔ 3D-Auto, ohne Browser:
//   node --no-warnings tests/ui/lack.test.mjs
// Fehlt ein Bild, ist eins zu groß oder passt ein Ordner nicht mehr zu iRacing, fällt es hier auf und nicht erst auf der Seite.
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import { LACK_AUTOS } from "../../src/lack-autos.ts";
import { karosserieLesen } from "../../src/lack-karosserie.ts";
import { KANTE, PLAENE, zumAutobild, zurVorlage } from "../../src/lack-vorlage.ts";

const WURZEL = resolve(import.meta.dirname, "../.."), LACK = join(WURZEL, "lack/1"), quelle = readFileSync(join(WURZEL, "src/lack-gsra.ts"), "utf8");
const designs = [...quelle.matchAll(/\{ id: "([a-z]+)", name: "[^"]+", text: "/g)].map((m) => m[1]), autos = Object.keys(PLAENE);
let punkte = 0;
const pruefe = (name, tun) => { tun(); punkte++; console.log(`ok  ${name}`); };

/** Breite und Höhe aus dem Kopf einer WebP-Datei (verlustfrei, einfach, erweitert) */
function webpMasse(b) {
  assert.equal(b.toString("latin1", 0, 4) + b.toString("latin1", 8, 12), "RIFFWEBP");
  const art = b.toString("latin1", 12, 16);
  if (art === "VP8L") { const v = b.readUInt32LE(21); return [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1, art]; }
  if (art === "VP8X") { // erweiterter Kopf: der eigentliche Bildteil steht dahinter
    let i = 12; while (i < b.length && !/^VP8[ L]$/.test(b.toString("latin1", i, i + 4))) i += 8 + b.readUInt32LE(i + 4) + (b.readUInt32LE(i + 4) & 1);
    return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1, b.toString("latin1", i, i + 4)];
  }
  return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff, art];
}

pruefe("fünf Autos, neun Designs", () => { assert.equal(autos.length, 5); assert.equal(designs.length, 9); assert.equal(new Set(designs).size, 9); });
const GRENZEN = { kachel: [320, 160, 25_000], bild: [1440, 720, 150_000], schau: [KANTE, KANTE, 1_000_000], spiel: [KANTE, KANTE, 4_200_000] }, summe = {};
for (const [ordner, [b, h, hoechstens]] of Object.entries(GRENZEN)) pruefe(`${ordner}: alle 45 Bilder da, richtig groß, klein genug`, () => {
  for (const a of autos) for (const d of designs) {
    const datei = join(LACK, ordner, `${a}-${d}.webp`), groesse = statSync(datei).size, [x, y, art] = webpMasse(readFileSync(datei));
    assert.deepEqual([x, y], [b, h], datei);
    assert.ok(groesse > 1000 && groesse <= hoechstens, `${datei}: ${groesse} Byte`);
    if (ordner === "spiel") assert.equal(art, "VP8L", `${datei} muss verlustfrei gespeichert sein`);
    summe[ordner] = (summe[ordner] ?? 0) + groesse;
  }
});
pruefe("Dateien fürs Spiel zusammen unter 60 MB", () => assert.ok(summe.spiel < 60e6, String(summe.spiel)));
pruefe("Ordner und Namen passen zu den Autos der Seite", () => {
  const ordner = JSON.parse(readFileSync(join(WURZEL, "app/src-tauri/src/iracing-ordner.json"), "utf8")), alle = JSON.stringify(ordner);
  for (const p of Object.values(PLAENE)) { assert.equal(LACK_AUTOS.find((x) => x.ordner === p.ordner)?.name, p.name); assert.ok(alle.includes(`"${p.ordner}"`), p.ordner); }
});
for (const a of autos) {
  const plan = PLAENE[a];
  pruefe(`${plan.name}: feste Teile da`, () => { for (const n of plan.eigenesBild ? ["maske", "fest", "loch", "feld"] : ["maske"]) assert.ok(statSync(join(LACK, "auto", `${a}-${n}.webp`)).size < 220_000, n); });
  pruefe(`${plan.name}: Vorlage → Auto → Vorlage trifft dieselbe Stelle`, () => {
    let n = 0;
    for (let y = 4; y < KANTE; y += 37) for (let x = 4; x < KANTE; x += 41) for (const [u, v] of zumAutobild(a, x, y)) {
      const z = zurVorlage(a, u, v);
      if (!z) continue;
      // Liegen zwei Stücke übereinander, gewinnt das obere – sonst muss es genau passen
      if (Math.abs(z[0] - x) < 1e-6 && Math.abs(z[1] - y) < 1e-6) n++;
    }
    assert.ok(n > 1500, `${n} Treffer`);
  });
  pruefe(`${plan.name}: Startnummern liegen im Bild`, () => { for (const [x, y] of plan.nummern) assert.ok(zurVorlage(a, x, y)?.every((w) => w > 30 && w < KANTE - 30)); });
}
for (const a of autos.filter((x) => PLAENE[x].eigenesBild)) {
  const k = karosserieLesen(new Uint8Array(gunzipSync(readFileSync(join(LACK, "auto", `${a}.bin`)))));
  pruefe(`${PLAENE[a].name}: Karosserie lässt sich lesen`, () => { assert.ok(k.haupt.i.length > 30_000 && k.haupt.i.length % 3 === 0); assert.ok(k.haupt.i.every((i) => i < k.haupt.p.length / 3)); });
}
console.log(`${punkte} Punkte bestanden. Ladegröße: ${Object.entries(summe).map(([o, s]) => `${o} ${(s / 1e6).toFixed(1)} MB`).join(", ")}`);
