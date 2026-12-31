// GSRA-Werkstatt – Grundmuster für Lackierungen.
//
// Ein Muster wird nicht flach auf die Vorlage gemalt, sondern am Auto gedacht: Für jeden Bildpunkt der Vorlage ist bekannt, wo er
// am Auto sitzt (längs, hoch, quer). Das Muster fragt nur diesen Ort ab. So laufen Streifen und Wellen ohne Bruch über Haube,
// Tür, Heck und Flügel – bei jedem Auto, egal wie seine Vorlage zerschnitten ist – und beide Seiten sind immer gleich.
// Reine Rechnung ohne Browser (Test: tests/ui/werkstatt.test.mjs).

export type MusterArt = "streifen" | "keil" | "verlauf" | "zweifarbig" | "splitter" | "punkte" | "karo" | "welle";
/** groesse 0,4–2,5 · neigung und lage −1 bis 1 · wurf: Zufallszahl für „Neu würfeln“ */
export type MusterWerte = { groesse: number; neigung: number; lage: number; wurf: number };
export const MUSTER: { id: MusterArt; name: string; wuerfeln?: true }[] = [
  { id: "keil", name: "Keil" }, { id: "zweifarbig", name: "Zweifarbig" }, { id: "welle", name: "Welle" }, { id: "streifen", name: "Streifen" },
  { id: "splitter", name: "Splitter", wuerfeln: true }, { id: "punkte", name: "Punkte", wuerfeln: true }, { id: "verlauf", name: "Verlauf" }, { id: "karo", name: "Karo" },
];
export const WERTE: MusterWerte = { groesse: 1, neigung: 0, lage: 0, wurf: 1 };

/** Dreiecke des Autos: je Ecke Stelle in der Vorlage (X, Y in Pixeln von 2048) und Ort (x längs ab Nase, y hoch, z quer), Länge auf 9 gebracht */
export type Karte = { d: Float32Array; zahl: number };
export function karteBauen(ecken: Float32Array): Karte {
  let x0 = Infinity, x1 = -Infinity;
  for (let i = 2; i < ecken.length; i += 5) { x0 = Math.min(x0, ecken[i]); x1 = Math.max(x1, ecken[i]); }
  const m = 9 / Math.max(1e-6, x1 - x0), d = ecken.slice();
  for (let i = 0; i < d.length; i += 5) { d[i + 2] = (d[i + 2] - x0) * m; d[i + 3] *= m; d[i + 4] *= m; }
  return { d, zahl: d.length / 15 };
}

/** Ergebnis je Ort: Anteil der Zweitfarbe und der Akzentfarbe (0 bis 1); der Rest ist Hauptfarbe */
const aus = { zweit: 0, akzent: 0 };
/** seitlich: 0 = Blech zeigt nach oben, vorn oder hinten, 1 = genau zur Seite */
type Regel = (x: number, y: number, z: number, seitlich: number) => void;

const klemm = (w: number) => (w < 0 ? 0 : w > 1 ? 1 : w);
/** Abstand zu einer Kante (innen negativ) → weiche Deckung über einen Bildpunkt */
const PUNKT = 215;
const innen = (d: number) => klemm(0.5 - d * PUNKT);
const stufe = (t: number) => { const k = klemm(t); return k * k * (3 - 2 * k); };
/** Zufall aus ganzen Zahlen, immer gleich für dieselbe Stelle */
export function zufall(a: number, b: number, c: number): number {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2147483647 ^ 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 1597334677);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
/** Abwicklung: vom Dach (klein) über die Schulter bis zum Schweller (groß), ohne Sprung */
const breit = (y: number, z: number) => Math.abs(z) - y;

export function musterRegel(art: MusterArt, w: MusterWerte): Regel {
  const g = w.groesse, n = w.neigung, l = w.lage, wurf = Math.round(w.wurf);
  if (art === "streifen") {
    const spalt = 0.12 * g, dick = 0.46 * g, linie = 0.05 * g, versatz = l * 0.7;
    return (x, y, z, seitlich) => {
      // Längsstreifen gehören auf Haube, Dach und Heck; auf senkrechtem Blech würden sie zu Flecken
      const q = Math.abs(z) / (1 + n * (x - 4.5) * 0.13) - Math.max(-spalt, versatz), unten = y - 0.46, da = seitlich < 0.8 ? 1 : 0;
      aus.zweit = Math.max(da * innen(Math.abs(q - spalt - dick / 2) - dick / 2), innen(unten));
      aus.akzent = Math.max(da * innen(Math.abs(q - spalt - dick - linie * 2.4) - linie), innen(Math.abs(unten - 0.07) - 0.028));
    };
  }
  if (art === "keil") {
    const steil = 0.27 + n * 0.3, hoch = 0.98 - l * 0.9, band = 0.11 * g, spalt = 0.05 * g;
    const teiler = Math.hypot(1, steil);
    return (x, y, z) => {
      const d = (y + Math.abs(z) * 0.12 - hoch - (x - 4.8) * steil) / teiler;
      aus.zweit = Math.max(innen(d), innen(Math.abs(d - spalt * 2 - band * 1.5) - band * 0.22));
      aus.akzent = innen(Math.abs(d - spalt - band / 2) - band / 2);
    };
  }
  if (art === "verlauf") {
    const lang = 5.5 / g, mitte = 4.6 + l * 3.5;
    return (x, y, z) => {
      const schief = x + n * 2 * (1.2 - y - Math.abs(z) * 0.2);
      aus.zweit = stufe((schief - mitte) / lang + 0.5);
      aus.akzent = innen(Math.abs(y - 0.5) - 0.035);
    };
  }
  if (art === "zweifarbig") {
    const hoch = 1.18 - l * 0.8, band = 0.07 * g;
    return (x, y, z) => {
      const d = y + Math.abs(z) * 0.1 - hoch - 0.36 * Math.tanh((x - 4.4) * 0.85) - n * (x - 4.5) * 0.16;
      aus.zweit = innen(d);
      aus.akzent = innen(Math.abs(d - band * 0.5) - band);
    };
  }
  if (art === "splitter") {
    // Drei Scharen gerader Schnitte: Jede Scherbe hat eine eigene Nummer und damit eine eigene Farbe
    const weite = [0.62, 0.5, 0.74].map((v) => v * g), winkel = [0.42 + n * 0.5, 1.35 + n * 0.5, 2.5 + n * 0.5], c = winkel.map(Math.cos), s = winkel.map(Math.sin), nr = [0, 0, 0];
    const farbe = (x: number): number => {
      const dicht = klemm((x - 2.4 + l * 3) / 5.2), r = zufall(nr[0] * 31 + nr[2], nr[1], wurf);
      return r < dicht * 0.68 ? 1 : r < dicht * 0.68 + 0.05 + dicht * 0.13 ? 2 : 0;
    };
    return (x, y, z) => {
      const v = breit(y, z);
      aus.zweit = aus.akzent = 0;
      let nah = 1, wo = -1, dahin = 0;
      for (let k = 0; k < 3; k++) {
        const p = (x * c[k] + v * s[k]) / weite[k] + 100, i = Math.floor(p), rand = zufall(i, k, wurf + 7) * 0.5 - 0.25, f = p - i;
        // Schnitt k sitzt je Reihe leicht versetzt
        const seite = f < 0.5 + rand ? -1 : 1, d = Math.abs(f - 0.5 - rand) * weite[k];
        nr[k] = i * 2 + (seite > 0 ? 1 : 0);
        if (d < nah) { nah = d; wo = k; dahin = nr[k] - seite; }
      }
      const eins = farbe(x), teil = klemm(0.5 + nah * PUNKT);
      if (eins === 1) aus.zweit = teil; else if (eins === 2) aus.akzent = teil;
      if (teil < 1 && wo >= 0) { nr[wo] = dahin; const zwei = farbe(x); if (zwei === 1) aus.zweit += 1 - teil; else if (zwei === 2) aus.akzent += 1 - teil; }
    };
  }
  if (art === "punkte") {
    const zelle = 0.2 * g, c = Math.SQRT1_2 / zelle, ab = 2.9 + l * 3;
    return (x, y, z) => {
      const v = breit(y, z), p = (x + v) * c, q = (x - v) * c, i = Math.floor(p), j = Math.floor(q), mitte = (i + j + 1) / 2 / c;
      const t = klemm((mitte + n * 1.6 * (v + 0.6) - ab) / 4.6), r = zelle * 0.86 * Math.sqrt(t), d = Math.hypot(p - i - 0.5, q - j - 0.5) * zelle - r, a = t > 0.005 ? innen(d) : 0;
      if (t < 0.55 && zufall(i, j, wurf) < 0.16) { aus.zweit = 0; aus.akzent = a; } else { aus.zweit = a; aus.akzent = 0; }
    };
  }
  if (art === "karo") {
    const zelle = 0.36 * g, ab = 5.9 + l * 3, band = 0.09 * g;
    return (x, y, z) => {
      const v = breit(y, z), d = ab + (v + 0.4) * (0.55 + n) - x, u = x / zelle, w2 = v / zelle, fu = Math.abs(u - Math.round(u)) * zelle, fw = Math.abs(w2 - Math.round(w2)) * zelle;
      const an = (Math.floor(u) + Math.floor(w2)) & 1 ? 1 : -1, kante = klemm(0.5 + an * Math.min(fu, fw) * PUNKT);
      aus.zweit = innen(d) * kante;
      aus.akzent = innen(Math.abs(d - band * 1.3) - band / 2);
      if (aus.akzent > 0) aus.zweit *= 1 - aus.akzent;
    };
  }
  // Welle
  const lang = 1.25 / g, hub = 0.26 * g;
  return (x, y, z) => {
    const v = breit(y, z) + n * (x - 4.5) * 0.18 + l * 0.8, a = Math.sin(x * lang + 0.6 + wurf), b = Math.sin(x * lang * 2.1 + 2 + wurf * 1.7);
    const eins = -0.42 + hub * a + hub * 0.4 * b - v, zwei = -0.66 + hub * Math.sin(x * lang * 1.15 + 1.5 + wurf) + hub * 0.35 * b - v, drei = zwei + 0.1 + 0.05 * a;
    aus.zweit = Math.max(innen(eins), innen(Math.max(-drei - 0.0, drei - 0.05)));
    aus.akzent = innen(Math.max(zwei, -eins)) * (1 - innen(eins));
  };
}

/** Muster auf die Vorlage rechnen: zwei Deckungsbilder (Zweit- und Akzentfarbe) mit kante × kante Punkten */
export type Deckung = { kante: number; zweit: Uint8Array; akzent: Uint8Array; belegt: Uint8Array };
export const deckungNeu = (kante: number): Deckung => ({ kante, zweit: new Uint8Array(kante * kante), akzent: new Uint8Array(kante * kante), belegt: new Uint8Array(kante * kante) });

/** Folie für die Vorlage: Was am Auto nicht vorkommt, wird abgedunkelt – so sieht man die Teile des Autos (Deckkraft je Punkt) */
export function umrisse(karte: Karte, kante: number): Uint8ClampedArray<ArrayBuffer> {
  const d = deckungNeu(kante), aus = new Uint8ClampedArray(kante * kante * 4);
  musterRechnen(karte, "verlauf", WERTE, d, true);
  for (let i = 0, o = 0; i < d.belegt.length; i++, o += 4) { aus[o] = 10; aus[o + 1] = 12; aus[o + 2] = 18; aus[o + 3] = d.belegt[i] ? 0 : 200; }
  return aus;
}

export function musterRechnen(karte: Karte, art: MusterArt, werte: MusterWerte, ziel: Deckung, nurUmriss = false): void {
  const { kante, zweit, akzent, belegt } = ziel, f = kante / 2048, d = karte.d, regel = musterRegel(art, werte);
  belegt.fill(0);
  for (let t = 0; t < d.length; t += 15) {
    const ax = d[t] * f, ay = d[t + 1] * f, bx = d[t + 5] * f, by = d[t + 6] * f, cx = d[t + 10] * f, cy = d[t + 11] * f, flaeche = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(flaeche) < 1e-4) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) - 1)), x1 = Math.min(kante - 1, Math.ceil(Math.max(ax, bx, cx) + 1)), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy) - 1)), y1 = Math.min(kante - 1, Math.ceil(Math.max(ay, by, cy) + 1));
    if ((x1 - x0) * (y1 - y0) > 0.2 * kante * kante) continue; // Naht quer über die Vorlage
    // Anteile der Ecken B und C steigen gleichmäßig über das Dreieck; ein guter halber Punkt Überstand schließt die Ränder
    const ux = (cy - ay) / flaeche, uy = -(cx - ax) / flaeche, vx = -(by - ay) / flaeche, vy = (bx - ax) / flaeche;
    const ru = -0.75 * Math.hypot(ux, uy), rv = -0.75 * Math.hypot(vx, vy), rw = -0.75 * Math.hypot(ux + vx, uy + vy);
    const px = d[t + 2], py = d[t + 3], pz = d[t + 4], dx1 = d[t + 7] - px, dy1 = d[t + 8] - py, dz1 = d[t + 9] - pz, dx2 = d[t + 12] - px, dy2 = d[t + 13] - py, dz2 = d[t + 14] - pz;
    const nx = dy1 * dz2 - dz1 * dy2, ny = dz1 * dx2 - dx1 * dz2, nz = dx1 * dy2 - dy1 * dx2, seitlich = Math.abs(nz) / (Math.hypot(nx, ny, nz) || 1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const qx = x + 0.5 - ax, qy = y + 0.5 - ay, u = qx * ux + qy * uy, v = qx * vx + qy * vy, w = 1 - u - v;
      if (u < ru || v < rv || w < rw) continue;
      const i = y * kante + x, ganz = u >= 0 && v >= 0 && w >= 0;
      if (nurUmriss) { belegt[i] = 1; continue; }
      if (belegt[i] === 2 || (belegt[i] === 1 && !ganz)) continue; // wer den Punkt wirklich bedeckt, gewinnt gegen den Überstand
      regel(px + dx1 * u + dx2 * v, py + dy1 * u + dy2 * v, pz + dz1 * u + dz2 * v, seitlich);
      const a = klemm(aus.akzent);
      akzent[i] = a * 255 + 0.5;
      zweit[i] = Math.min(klemm(aus.zweit), 1 - a) * 255 + 0.5;
      belegt[i] = ganz ? 2 : 1;
    }
  }
  if (!nurUmriss) luecken(ziel);
}

/** Punkte neben den Teilen bekommen die Farbe der Nachbarschaft (rund 60 Punkte weit): So blitzt an Kanten nichts Fremdes auf. Weiter weg bleibt die Hauptfarbe */
function luecken({ kante, zweit, akzent, belegt }: Deckung): void {
  type Stufe = { k: number; z: Uint8Array; a: Uint8Array; b: Uint8Array };
  const stufen: Stufe[] = [{ k: kante, z: zweit, a: akzent, b: belegt }];
  while (stufen[stufen.length - 1].k > kante / 64) {
    const o = stufen[stufen.length - 1], k = o.k >> 1, n: Stufe = { k, z: new Uint8Array(k * k), a: new Uint8Array(k * k), b: new Uint8Array(k * k) };
    for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) {
      const i = y * 2 * o.k + x * 2;
      let z = 0, a = 0, zahl = 0;
      for (const j of [i, i + 1, i + o.k, i + o.k + 1]) if (o.b[j]) { z += o.z[j]; a += o.a[j]; zahl++; }
      if (zahl) { const j = y * k + x; n.z[j] = z / zahl; n.a[j] = a / zahl; n.b[j] = 1; }
    }
    stufen.push(n);
  }
  for (let s = stufen.length - 2; s >= 0; s--) {
    const o = stufen[s], g = stufen[s + 1];
    for (let y = 0; y < o.k; y++) for (let x = 0; x < o.k; x++) { const i = y * o.k + x; if (!o.b[i]) { const j = (y >> 1) * g.k + (x >> 1); o.z[i] = g.z[j]; o.a[i] = g.a[j]; if (s) o.b[i] = 1; } }
  }
}

/** Deckungen als zwei Schablonen (weiß, Deckkraft im Alphawert): erst die Zweitfarbe malen, dann die Akzentfarbe darüber.
 *  Die erste ist so gerechnet, dass an gemeinsamen Kanten nichts von der Farbe darunter durchscheint */
export function schablonen({ kante, zweit, akzent }: Deckung): [zweit: Uint8ClampedArray<ArrayBuffer>, akzent: Uint8ClampedArray<ArrayBuffer>] {
  const eins = new Uint8ClampedArray(kante * kante * 4).fill(255), zwei = new Uint8ClampedArray(kante * kante * 4).fill(255);
  for (let i = 0, o = 3; i < zweit.length; i++, o += 4) { const a = akzent[i]; zwei[o] = a; eins[o] = a === 255 ? 0 : (zweit[i] * 255) / (255 - a); }
  return [eins, zwei];
}

/** Teile des Autos in der Vorlage: Je Name das Dreieck, das dem gesuchten Ort am nächsten kommt. dreh: So steht ein Element dort
 *  aufrecht, wenn man das Auto von dieser Seite ansieht (Haube und Dach von vorn, Flügel von hinten) */
export type Teil = { text: string; x: number; y: number; dreh: number };
export function teileFinden({ d }: Karte, formel: boolean): Teil[] {
  const weit = (x: number, y: number, z: number) => Math.hypot(x, y, z), tuer = formel ? 5.6 : 4.4;
  /** Name · Abstand zum gesuchten Ort · wohin am Auto die Leserichtung zeigt (längs, quer) */
  type Ort = [name: string, wert: (x: number, y: number, z: number) => number, laengs: number, quer: number];
  const orte: Ort[] = [
    ["Linke Seite", (x, y, z) => weit(x - tuer, y - 0.75, 0) - z * 0.6, 1, 0], ["Rechte Seite", (x, y, z) => weit(x - tuer, y - 0.75, 0) + z * 0.6, -1, 0],
    [formel ? "Nase" : "Haube", (x, y, z) => weit(x - 2.1, 0, z) - y * 0.3, 0, 1], ["Heckflügel", (x, y, z) => weit(x - 8.7, 0, z * 0.5) - y * 1.5, 0, -1],
  ];
  if (!formel) orte.push(["Dach", (x, y, z) => weit(x - 4.9, y - 1.95, z), 0, 1], ["Front", (x, y, z) => weit(x, y - 0.75, z * 0.5), 0, 1], ["Heck", (x, y, z) => weit(x - 8.8, y - 0.85, z * 0.5), 0, -1]);
  return orte.map(([text, wert, laengs, quer]) => {
    let best = Infinity, x = 0, y = 0, dreh = 0;
    for (let i = 0; i < d.length; i += 15) {
      const w = wert((d[i + 2] + d[i + 7] + d[i + 12]) / 3, (d[i + 3] + d[i + 8] + d[i + 13]) / 3, (d[i + 4] + d[i + 9] + d[i + 14]) / 3);
      if (w >= best) continue;
      const r = richtung(d, i, laengs, quer);
      if (r === null) continue;
      best = w;
      dreh = r;
      x = (d[i] + d[i + 5] + d[i + 10]) / 3;
      y = (d[i + 1] + d[i + 6] + d[i + 11]) / 3;
    }
    return { text, x, y, dreh };
  });
}
/** In welche Richtung der Vorlage (Grad, auf 90 gerundet) zeigt diese Richtung am Auto? null = das Dreieck gibt es nicht her */
function richtung(d: Float32Array, i: number, laengs: number, quer: number): number | null {
  const lauf = (k: number) => (d[i + k + 2] - d[i + 2]) * laengs + (d[i + k + 4] - d[i + 4]) * quer; // Weg entlang der Richtung von Ecke 1 zu Ecke k
  const u1 = d[i + 5] - d[i], v1 = d[i + 6] - d[i + 1], u2 = d[i + 10] - d[i], v2 = d[i + 11] - d[i + 1], t = u1 * v2 - u2 * v1, p = lauf(5), q = lauf(10);
  if (Math.abs(t) < 1e-3) return null;
  const gx = (p * v2 - q * v1) / t, gy = (q * u1 - p * u2) / t; // steilster Anstieg in der Vorlage
  return Math.hypot(gx, gy) < 1e-4 ? null : Math.round((Math.atan2(gy, gx) * 2) / Math.PI) * 90;
}
