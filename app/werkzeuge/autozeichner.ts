// Zeichnet ein Automodell (app/src/autos/*.auto) ohne Browser in ein Bild – für die kleinen Bilder der App (autobilder.ts)
// und die Prüfblätter beim Bauen (autoblatt.ts). Dieselben Dateien wie in der 3D-Ansicht.
import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { auspacken, autoLesen, type AutoDatei } from "../src/auto-datei.ts";
import { farbgebung, type Farbgebung } from "./autofarben.ts";
import { FELGE_MASS, HINTERRAD, VORDERRAD, autoTyp, bremssattel, mitSattel, type AutoTyp, type RadMass } from "../src/automodelle.ts";

export const ORT = new URL("../src/autos/", import.meta.url);
type V3 = [number, number, number];
export const laden = async (name: string): Promise<AutoDatei> => {
  const b = readFileSync(new URL(`${name}.auto`, ORT)), roh = await auspacken(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer), a = roh && autoLesen(roh);
  if (!a) throw new Error(`${name}.auto ist unbrauchbar`);
  return a;
};
const punkt = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const lang1 = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** dreh: 0 = von vorn, 90 = rechte Seite, 180 = von hinten (Grad); hoch: Blick von oben (Grad); weit: Abstand in Metern;
 *  massstab: Punkte je Meter in der Wagenmitte (sonst füllt das Auto die Breite), hoehe: feste Bildhöhe;
 *  decke: Helligkeit der Lichtdecke (von genau oben gesehen spiegelt sie sich in jeder Fläche);
 *  nur: Karosserie oder Räder allein; weg: diese Stellen der Karosserie bleiben frei (autoseiten.ts) */
export type Blick = { dreh: number; hoch: number; weit: number; breite: number; fein: number; lack?: V3; farben?: Farbgebung; boden?: boolean; massstab?: number; hoehe?: number; ziel?: V3; decke?: number; nur?: "koerper" | "raeder"; weg?: (p: V3) => boolean };
/** Bild für Listen: von schräg vorn rechts, leicht von oben */
export const LISTE: Blick = { dreh: 50, hoch: 8, weit: 8.5, breite: 420, fein: 3, boden: true };
export type Bild = { breit: number; hoch: number; daten: Uint8Array };
const SONNE = lang1([0.35, 0.42, 0.84]), KANTE = lang1([-0.6, 0.55, 0.5]);
const weich = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Fotostudio, das sich im Klarlack spiegelt: heller Boden, dunkler Streifen am Horizont, große weiche Lichtdecke über dem Auto
 *  und schwächere Lichtwände an den Seiten – weiche Verläufe wie in einem echten Studio; harte Lichtbalken sahen nach Knete aus */
function studio(d: V3, decke = 3.4): number {
  const nah = weich(0, 0.14, Math.abs(d[2]));
  let l = d[2] < 0 ? 0.05 + (0.13 + 0.42 * weich(0.05, 0.85, -d[2])) * nah : 0.05 + (0.1 + 0.26 * weich(0, 0.7, d[2])) * nah;
  if (d[2] > 0.05) {
    const x = (d[0] / d[2]) * 3.6, y = (d[1] / d[2]) * 3.6;
    l += decke * weich(1.9, 0.75, Math.abs(x)) * weich(6.6, 4.2, Math.abs(y));
  }
  if (Math.abs(d[0]) > 0.1) {
    const h = (d[2] / Math.abs(d[0])) * 5, y = (d[1] / Math.abs(d[0])) * 5;
    l += 1.7 * weich(0.9, 1.7, h) * weich(3.4, 2.4, h) * weich(8, 5, Math.abs(y));
  }
  if (d[1] > 0.1) l += 1.1 * weich(0.45, 0.8, d[2] / d[1]) * weich(1.3, 0.95, d[2] / d[1]) * weich(1.0, 0.6, Math.abs(d[0] / d[1]));
  return l;
}
const LACK: V3 = [0.66, 0.69, 0.75];

/** ein Auto mit Rädern als Liste von Dreiecken in Auto-Maßen */
function* dreiecke(a: AutoDatei, felge: AutoDatei, typ: AutoTyp, nur?: Blick["nur"]): Generator<{ p: V3[]; n: V3[]; farbe: V3; stoff: number; licht: number[] }> {
  const teil = function* (d: AutoDatei, lage: (p: V3) => V3, dreh: (n: V3) => V3) {
    for (let i = 0; i < d.folge.length; i += 3) {
      const p: V3[] = [], n: V3[] = [], licht: number[] = [], e = d.ecken;
      for (let k = 0; k < 3; k++) {
        const o = d.folge[i + k] * 10, m = Math.floor(e[o + 9] + 0.002);
        p.push(lage([e[o], e[o + 1], e[o + 2]]));
        n.push(dreh([e[o + 3], e[o + 4], e[o + 5]]));
        licht.push(1 - Math.max(0, e[o + 9] - m) / 0.9);
      }
      const o = d.folge[i + 2] * 10; // Werkstoff der letzten Ecke gilt fürs Dreieck, wie in WebGL
      yield { p, n, licht, farbe: [e[o + 6], e[o + 7], e[o + 8]] as V3, stoff: Math.floor(e[o + 9] + 0.002) };
    }
  };
  if (nur !== "raeder") yield* teil(a, (p) => p, (n) => n);
  if (nur === "koerper") return;
  const raeder: RadMass[] = [a.masse?.vorn ?? VORDERRAD[typ], a.masse?.hinten ?? HINTERRAD[typ]];
  for (const r of raeder) for (const s of [1, -1]) {
    const q = r.breite / FELGE_MASS.breite, h = r.r / FELGE_MASS.r;
    yield* teil(felge, ([x, y, z]) => [s * (r.x + x * q), r.y + s * y * h, r.r + z * h], ([x, y, z]) => [s * x, s * y, z]);
    if (a.masse && mitSattel(typ, a.masse.felge)) {
      const v = r === raeder[0] ? 1 : -1, d = bremssattel().daten, ecken = Float32Array.from(d), folge = Uint32Array.from({ length: d.length / 10 }, (_, i) => i);
      yield* teil({ ecken, folge, haube: 0, glas: folge.length }, ([x, y, z]) => [s * (r.x + x * q), r.y + v * y * h, r.r + z * h], ([x, y, z]) => [s * x, v * y, z]);
    }
  }
}

export function malen(a: AutoDatei, felge: AutoDatei, typ: AutoTyp, wie: Blick = LISTE): Bild {
  const BREIT = wie.breite, FEIN = wie.fein, WEIT = wie.weit, WINKEL = (wie.dreh * Math.PI) / 180, HOCH = (wie.hoch * Math.PI) / 180, farbe = wie.lack ?? LACK;
  const zumAuge: V3 = [Math.sin(WINKEL) * Math.cos(HOCH), Math.cos(WINKEL) * Math.cos(HOCH), Math.sin(HOCH)];
  const rechts: V3 = lang1([-zumAuge[1], zumAuge[0], 0]), oben: V3 = [-zumAuge[2] * zumAuge[0] / Math.cos(HOCH), -zumAuge[2] * zumAuge[1] / Math.cos(HOCH), Math.cos(HOCH)];
  const mitte: V3 = wie.ziel ?? [0, 0, 0.55], W = BREIT * FEIN;
  const blick = (p: V3): V3 => { const d: V3 = [p[0] - mitte[0], p[1] - mitte[1], p[2] - mitte[2]], t = WEIT - punkt(d, zumAuge); return [punkt(d, rechts) / t, punkt(d, oben) / t, t]; };
  const liste = [...dreiecke(a, felge, typ, wie.nur)].map((d) => ({ ...d, b: d.p.map(blick) }));
  let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
  for (const d of liste) for (const [x, y] of d.b) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (wie.boden) { const q = (x1 - x0) * 0.018; x0 -= q; x1 += q; y0 -= q * 1.2; }
  if (wie.massstab) {
    const b = BREIT / wie.massstab / WEIT, h = (wie.hoehe ?? BREIT * 0.56) / wie.massstab / WEIT;
    [x0, x1, y0, y1] = [-b / 2, b / 2, -h / 2, h / 2];
  }
  const s = (W - 2 * FEIN) / (x1 - x0), H = wie.massstab ? Math.round(wie.hoehe ?? BREIT * 0.56) * FEIN : Math.ceil(((y1 - y0) * s + 2 * FEIN) / FEIN) * FEIN;
  const tiefe = new Float32Array(W * H).fill(1e9), bild = new Float32Array(W * H * 4);
  // Scheiben zuletzt: sie liegen durchsichtig über Innenraum und Lampen
  liste.sort((p, q) => Number(p.stoff === 4 && p.farbe[0] < 0.3) - Number(q.stoff === 4 && q.farbe[0] < 0.3));
  for (const d of liste) {
    const [A, B, C] = d.b.map(([x, y]) => [(x - x0) * s + FEIN, (y1 - y) * s + FEIN]), f = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
    if (Math.abs(f) < 1e-9) continue;
    const vonY = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))), bisY = Math.min(H - 1, Math.ceil(Math.max(A[1], B[1], C[1]))), vonX = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))), bisX = Math.min(W - 1, Math.ceil(Math.max(A[0], B[0], C[0])));
    for (let y = vonY; y <= bisY; y++) for (let x = vonX; x <= bisX; x++) {
      const v = ((x + 0.5 - A[0]) * (C[1] - A[1]) - (y + 0.5 - A[1]) * (C[0] - A[0])) / f, w = ((B[0] - A[0]) * (y + 0.5 - A[1]) - (B[1] - A[1]) * (x + 0.5 - A[0])) / f, u = 1 - v - w;
      if (u < 0 || v < 0 || w < 0) continue;
      const t = u * d.b[0][2] + v * d.b[1][2] + w * d.b[2][2], i = y * W + x;
      if (t >= tiefe[i]) continue;
      if (wie.weg?.([0, 1, 2].map((k) => u * d.p[0][k] + v * d.p[1][k] + w * d.p[2][k]) as V3)) continue;
      const klar = d.stoff === 4 && d.farbe[0] < 0.3 && bild[i * 4 + 3] > 0;
      tiefe[i] = t;
      let n = lang1([0, 1, 2].map((k) => u * d.n[0][k] + v * d.n[1][k] + w * d.n[2][k]) as V3);
      const hinten = punkt(n, zumAuge) < 0;
      if (hinten) n = [-n[0], -n[1], -n[2]];
      const licht = u * d.licht[0] + v * d.licht[1] + w * d.licht[2], nv = Math.max(0, punkt(n, zumAuge)), spiegel: V3 = [0, 1, 2].map((k) => 2 * nv * n[k] - zumAuge[k]) as V3;
      const p = [0, 1, 2].map((k) => u * d.p[0][k] + v * d.p[1][k] + w * d.p[2][k]) as V3;
      const c: V3 = d.stoff !== 1 ? d.farbe : hinten ? [0.1, 0.1, 0.12] : wie.farben ? farbgebung(wie.farben, p, n) : farbe;
      // Klarlack und Glas spiegeln von vorn wenig, flach fast alles; Metall in seiner Farbe; alles andere kaum
      const flach = Math.pow(1 - nv, 5), lackiert = d.stoff === 1 || d.stoff === 4, frei = lackiert ? 0.047 + 0.75 * flach : d.stoff === 9 ? 0.75 : d.stoff === 11 ? 0.04 + 0.22 * flach : d.stoff === 12 ? 0.03 + 0.1 * flach : 0.012 + 0.06 * flach;
      const diff = Math.max(0, punkt(n, SONNE)) * 0.56 + Math.max(0, punkt(n, KANTE)) * 0.1 + (0.05 + 0.17 * (n[2] + 1) / 2 + 0.07 * Math.max(0, n[0])) * licht, glanz = (d.stoff === 9 ? Math.min(2.2, studio(spiegel, wie.decke)) : d.stoff === 4 ? Math.min(3.2, studio(spiegel, wie.decke)) : studio(spiegel, wie.decke)) * frei * (0.15 + 0.85 * licht) * (d.stoff === 12 ? 0.3 : 1);
      const hell = d.stoff === 5 ? 1.7 : d.stoff === 9 ? diff * 0.35 : diff * (0.35 + 0.65 * licht);
      for (let k = 0; k < 3; k++) bild[i * 4 + k] = (klar ? bild[i * 4 + k] * 0.34 : Math.pow(c[k], 2.2) * hell) + glanz * (d.stoff === 9 ? Math.pow(c[k], 1.6) : 1);
      bild[i * 4 + 3] = 1;
    }
  }
  // Bodenschatten: je Stelle, wie dicht und wie tief darüber etwas steht
  if (wie.boden) {
    const Z = 0.05, NX = 72, NY = 140, dicht = new Float32Array(NX * NY), ort = (x: number, y: number) => [Math.round(x / Z) + NX / 2, Math.round(y / Z) + NY / 2];
    for (const d of liste) for (const [x, y, z] of d.p) { const [i, j] = ort(x, y); if (i >= 0 && j >= 0 && i < NX && j < NY) dicht[j * NX + i] = Math.max(dicht[j * NX + i], 1 / (1 + 2.6 * Math.max(0, z))); }
    for (let runde = 0; runde < 5; runde++) { const alt = dicht.slice(); for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) { let q = 0; for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) q += alt[(j + b) * NX + i + c]; dicht[j * NX + i] = q / 9; } }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (bild[i + 3]) continue;
      const bx = (x - FEIN) / s + x0, by = y1 - (y - FEIN) / s, r = lang1([0, 1, 2].map((k) => -zumAuge[k] + bx * rechts[k] + by * oben[k]) as V3);
      if (r[2] > -0.01) continue;
      const auge = [0, 1, 2].map((k) => mitte[k] + zumAuge[k] * WEIT), t = -auge[2] / r[2], gx = (auge[0] + r[0] * t) / Z + NX / 2, gy = (auge[1] + r[1] * t) / Z + NY / 2, i0 = Math.floor(gx), j0 = Math.floor(gy);
      if (i0 < 0 || j0 < 0 || i0 >= NX - 1 || j0 >= NY - 1) continue;
      const a = gx - i0, b = gy - j0, q = (dicht[j0 * NX + i0] * (1 - a) + dicht[j0 * NX + i0 + 1] * a) * (1 - b) + (dicht[(j0 + 1) * NX + i0] * (1 - a) + dicht[(j0 + 1) * NX + i0 + 1] * a) * b;
      bild[i + 3] = Math.min(0.8, q * 1.15);
    }
  }
  const hoch = H / FEIN, daten = new Uint8Array(BREIT * hoch * 4);
  for (let y = 0; y < hoch; y++) for (let x = 0; x < BREIT; x++) {
    const m = [0, 0, 0, 0];
    for (let j = 0; j < FEIN; j++) for (let k = 0; k < FEIN; k++) for (let q = 0; q < 4; q++) m[q] += Math.min(q < 3 ? 1.8 : 1, bild[((y * FEIN + j) * W + x * FEIN + k) * 4 + q]);
    const o = (y * BREIT + x) * 4;
    // Filmkurve (tiefe Schatten, weiche Lichter); auf 6 Bit je Farbe gerundet: deutlich kleinere Datei, nicht zu sehen
    if (m[3]) for (let q = 0; q < 3; q++) { const l = (m[q] / m[3]) * 0.86, f = (l * (2.51 * l + 0.03)) / (l * (2.43 * l + 0.59) + 0.14); daten[o + q] = Math.min(255, Math.round((Math.pow(Math.min(1, f), 1 / 2.2) * 255) / 4) * 4); }
    daten[o + 3] = Math.round((m[3] / (FEIN * FEIN)) * 255);
  }
  return { breit: BREIT, hoch, daten };
}

export function png({ breit, hoch, daten }: Bild): Buffer {
  const crc = (b: Buffer) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
  const block = (art: string, inhalt: Buffer) => { const k = Buffer.concat([Buffer.from(art, "latin1"), inhalt]), l = Buffer.alloc(4), p = Buffer.alloc(4); l.writeUInt32BE(inhalt.length); p.writeUInt32BE(crc(k)); return Buffer.concat([l, k, p]); };
  const kopf = Buffer.alloc(13);
  kopf.writeUInt32BE(breit, 0);
  kopf.writeUInt32BE(hoch, 4);
  kopf.set([8, 6, 0, 0, 0], 8);
  // Filter „Unterschied zur Zeile darüber“ packt hier am besten
  const zeilen = Buffer.alloc(hoch * (breit * 4 + 1));
  for (let y = 0; y < hoch; y++) {
    const o = y * (breit * 4 + 1);
    zeilen[o] = 2;
    for (let x = 0; x < breit * 4; x++) zeilen[o + 1 + x] = daten[y * breit * 4 + x] - (y ? daten[(y - 1) * breit * 4 + x] : 0);
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), block("IHDR", kopf), block("IDAT", deflateSync(zeilen, { level: 9 })), block("IEND", Buffer.alloc(0))]);
}

export const typVon = (name: string, a: AutoDatei): AutoTyp => (["cup", "prototyp", "formel"] as AutoTyp[]).find((t) => name === t) ?? (autoTyp(name) === "formel" ? "formel" : a.masse ? "gt" : autoTyp(name.replace("gt-", "gt3 ")));
