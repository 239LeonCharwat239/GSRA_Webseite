// GSRA – Karosserie eines geschlossenen Autos für die Webseite packen (Gegenstück zu src/lack-karosserie.ts).
//   node werkzeuge/lack/packen.mjs <Ordner mit car/*.json> [Ziel, sonst lack/1/auto]
// Eingabe ist die Karosserie-Datei des Livery-Studios (JSON mit Base64-Feldern), Ausgabe <id>.bin (gzip).
// Es geht nichts verloren: Nach dem Packen wird jede Datei wieder gelesen und Dreieck für Dreieck mit dem Original verglichen.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { join, resolve } from "node:path";
import { KENNUNG, karosserieLesen } from "../../src/lack-karosserie.ts";

const [quelle, ziel = resolve(import.meta.dirname, "../../lack/1/auto")] = process.argv.slice(2);
if (!quelle) { console.error("Aufruf: node werkzeuge/lack/packen.mjs <Ordner mit car/*.json> [Ziel]"); process.exit(2); }
const feld = (s, T) => { const b = new Uint8Array(Buffer.from(s, "base64")); return new T(b.buffer); };
const M = 1 << 20;
/** Abweichung in b Bit, positiv und klein: 0, −1, 1, −2, 2 … */
const zickzack = (d, bit) => { const w = (d << (32 - bit)) >> (32 - bit); return ((w << 1) ^ (w >> 31)) >>> 0 & (2 ** bit - 1); };
const breit = (liste, bytes) => { const n = liste.length, o = new Uint8Array(n * bytes); liste.forEach((w, q) => { for (let k = 0; k < bytes; k++) o[k * n + q] = Math.floor(w / 256 ** k) & 255; }); return o; };

function netzPacken({ c, p, n, t, k, a, i }) {
  const dreiecke = i.length / 3, kante = new Map();
  for (let f = 0; f < i.length; f += 3) for (let e = 0; e < 3; e++) kante.set(i[f + e] * M + i[f + (e + 1) % 3], f + (e + 2) % 3);
  const nr = new Int32Array(c).fill(-1), alt = new Int32Array(c), da = new Uint8Array(dreiecke), offenVon = new Int32Array(c).fill(-1), offenZu = new Int32Array(c).fill(-1);
  const kanten = new Uint8Array(dreiecke), anfang = [], bekannt = [], ps = [[], [], []], ns = [[], [], []], ts = [[], []], ks = [], as = [], folge = [], stapel = [];
  let punkte = 0;
  const punkt = (V, x, y, o) => {
    nr[V] = punkte; alt[punkte++] = V;
    const X = x < 0 ? -1 : alt[x], Y = y < 0 ? -1 : alt[y], O = o < 0 ? -1 : alt[o];
    for (let q = 0; q < 3; q++) {
      ps[q].push(zickzack(p[V * 3 + q] - (O >= 0 ? p[X * 3 + q] + p[Y * 3 + q] - p[O * 3 + q] : X >= 0 ? p[X * 3 + q] : 0), 16));
      ns[q].push(zickzack(n[V * 3 + q] - (O >= 0 ? (n[X * 3 + q] + n[Y * 3 + q]) >> 1 : X >= 0 ? n[X * 3 + q] : 0), 8));
    }
    if (!t) return;
    for (let q = 0; q < 2; q++) ts[q].push(zickzack(t[V * 2 + q] - (O >= 0 ? t[X * 2 + q] + t[Y * 2 + q] - t[O * 2 + q] : X >= 0 ? t[X * 2 + q] : 0), 16));
    ks.push(k[V] ^ (X >= 0 ? k[X] : 0));
    as.push(zickzack(a[V] - (O >= 0 ? (a[X] + a[Y]) >> 1 : X >= 0 ? a[X] : 0), 8));
  };
  const dreieck = (f, x, y, z) => { da[f / 3] = 1; folge.push([x, y, z]); offenVon[y] = x; offenZu[x] = y; offenVon[z] = y; offenZu[y] = z; offenVon[x] = z; offenZu[z] = x; stapel.push(folge.length - 1); };
  for (let start = 0; start < i.length; start += 3) {
    if (da[start / 3]) continue;
    const e = [];
    for (let q = 0; q < 3; q++) { const V = i[start + q]; if (nr[V] < 0) { anfang.push(0); punkt(V, q ? e[q - 1] : punkte - 1, -1, -1); } else anfang.push(punkte - nr[V]); e.push(nr[V]); }
    dreieck(start, ...e);
    while (stapel.length) {
      const nummer = stapel.pop(), drei = folge[nummer];
      for (let q = 0, mal = 1; q < 3; q++, mal *= 5) {
        const x = drei[q], y = drei[(q + 1) % 3], o = drei[(q + 2) % 3], g = kante.get(alt[y] * M + alt[x]);
        if (g === undefined || da[Math.floor(g / 3)]) continue;
        const V = i[g];
        let art = 1;
        if (nr[V] < 0) punkt(V, x, y, o);
        else if (offenVon[x] === nr[V]) art = 2;
        else if (offenZu[y] === nr[V]) art = 3;
        else { art = 4; bekannt.push(punkte - nr[V]); }
        kanten[nummer] += art * mal;
        dreieck(g - g % 3, y, x, nr[V]);
      }
    }
  }
  if (punkte !== c) throw new Error(`${c - punkte} Punkte ohne Dreieck`);
  const kopf = Buffer.alloc(12); kopf.writeUInt32LE(c, 0); kopf.writeUInt32LE(dreiecke, 4); kopf.writeUInt32LE(t ? 1 : 0, 8);
  const stroeme = [kanten, breit(anfang, 4), breit(bekannt, 4), ...ps.map((s) => breit(s, 2)), ...ns.map((s) => breit(s, 1)), ...(t ? [...ts.map((s) => breit(s, 2)), breit(ks, 1), breit(as, 1)] : [])];
  return Buffer.concat([kopf, ...stroeme.flatMap((s) => { const l = Buffer.alloc(4); l.writeUInt32LE(s.length); return [l, Buffer.from(s)]; })]);
}

/** Dreiecke als sortierte Liste ihrer Eckwerte – unabhängig von Reihenfolge und Nummern */
const abdruck = ({ p, n, t, k, a, i }, mitBild) => {
  const ecke = (v) => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2], n[v * 3], n[v * 3 + 1], n[v * 3 + 2], ...(mitBild ? [t[v * 2], t[v * 2 + 1], k[v], a[v]] : [])].join();
  const aus = [];
  for (let f = 0; f < i.length; f += 3) { const [x, y, z] = [ecke(i[f]), ecke(i[f + 1]), ecke(i[f + 2])]; aus.push([`${x}|${y}|${z}`, `${y}|${z}|${x}`, `${z}|${x}|${y}`].sort()[0]); }
  return aus.sort();
};

for (const datei of readdirSync(quelle).filter((f) => f.endsWith(".json"))) {
  const roh = readFileSync(join(quelle, datei), "utf8"), j = JSON.parse(roh), id = datei.replace(/\.json$/, "");
  const haupt = { c: j.c, p: feld(j.p, Int16Array), n: feld(j.n, Int8Array), t: feld(j.t, Uint16Array), k: feld(j.k, Uint8Array), a: feld(j.a, Uint8Array), i: feld(j.i, Uint32Array) };
  const scheibe = { c: j.cover.c, p: feld(j.cover.p, Int16Array), n: feld(j.cover.n, Int8Array), i: feld(j.cover.i, Uint32Array) };
  const gt = Buffer.from(JSON.stringify(j.gt)), l = Buffer.alloc(4);
  l.writeUInt32LE(gt.length);
  const paket = gzipSync(Buffer.concat([Buffer.from(KENNUNG), l, gt, netzPacken(haupt), netzPacken(scheibe)]), { level: 9 });
  const zurueck = karosserieLesen(new Uint8Array(gunzipSync(paket)));
  const gleich = (x, y) => x.length === y.length && x.every((w, q) => w === y[q]);
  if (!gleich(abdruck(haupt, true), abdruck(zurueck.haupt, true)) || !gleich(abdruck(scheibe, false), abdruck(zurueck.scheibe, false)) || JSON.stringify(zurueck.gt) !== JSON.stringify(j.gt)) throw new Error(`${id}: beim Packen hat sich etwas geändert`);
  writeFileSync(join(ziel, `${id}.bin`), paket);
  console.log(`${id}: ${(roh.length / 1024).toFixed(0)} KB JSON (gzip ${(gzipSync(roh, { level: 9 }).length / 1024).toFixed(0)} KB) → ${(paket.length / 1024).toFixed(0)} KB, ${haupt.i.length / 3 + scheibe.i.length / 3} Dreiecke, unverändert`);
}
