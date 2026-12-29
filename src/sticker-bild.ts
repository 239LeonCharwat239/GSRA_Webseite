// Bildwerkzeuge der Sticker-Werkstatt: Hintergrund entfernen, Umriss, Schrift im Rennlook. Alles rechnet auf dem Gerät.

import { lesbar, schriftzug } from "./renn-schrift";

export type Flaeche = HTMLCanvasElement;
export const flaeche = (b: number, h: number): Flaeche => Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(b)), height: Math.max(1, Math.round(h)) });
export const stift = (f: Flaeche, lesen = false): CanvasRenderingContext2D => f.getContext("2d", { willReadFrequently: lesen })!;

/**
 * Einfarbigen Hintergrund durchsichtig machen: Vom Rand aus breitet sich die Löschung aus, solange die Farbe der Randstelle
 * ähnelt, an der sie begonnen hat. Flächen in der Mitte bleiben deshalb stehen, auch wenn sie dieselbe Farbe haben.
 * „staerke“ 0–100. Ergebnis: Deckkraft je Bildpunkt (0 = weg, 255 = bleibt), Kante um einen Punkt geglättet.
 */
export function hintergrundMaske(punkte: Uint8ClampedArray, b: number, h: number, staerke: number): Uint8ClampedArray {
  const grenze = (12 + staerke * 1.5) ** 2 * 3, deckung = new Uint8ClampedArray(b * h).fill(255), quelle = new Int32Array(b * h).fill(-1), reihe = new Int32Array(b * h);
  let ende = 0;
  const abstand = (i: number, k: number) => {
    const p = i * 4, q = k * 4, r = punkte[p] - punkte[q], g = punkte[p + 1] - punkte[q + 1], bl = punkte[p + 2] - punkte[q + 2];
    return punkte[p + 3] < 24 ? 0 : 2 * r * r + 4 * g * g + 3 * bl * bl; // Grün sieht das Auge am genauesten
  };
  const weg = (i: number, von: number) => { quelle[i] = von; deckung[i] = 0; reihe[ende++] = i; };
  for (let x = 0; x < b; x++) for (const i of [x, (h - 1) * b + x]) if (quelle[i] < 0) weg(i, i);
  for (let y = 0; y < h; y++) for (const i of [y * b, y * b + b - 1]) if (quelle[i] < 0) weg(i, i);
  for (let n = 0; n < ende; n++) {
    const i = reihe[n], x = i % b, von = quelle[i];
    for (const [k, da] of [[i - 1, x > 0], [i + 1, x < b - 1], [i - b, i >= b], [i + b, i < b * (h - 1)]] as const) if (da && quelle[k] < 0 && abstand(k, von) <= grenze) weg(k, von);
  }
  const weich = new Uint8ClampedArray(deckung);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < b - 1; x++) {
    const i = y * b + x;
    if (deckung[i]) weich[i] = (deckung[i] * 4 + deckung[i - 1] + deckung[i + 1] + deckung[i - b] + deckung[i + b]) / 8;
  }
  return weich;
}

/** Gleiches Bild ohne Hintergrund */
export function freigestellt(bild: Flaeche, staerke: number): Flaeche {
  const neu = flaeche(bild.width, bild.height), daten = stift(bild, true).getImageData(0, 0, bild.width, bild.height);
  const maske = hintergrundMaske(daten.data, bild.width, bild.height, staerke);
  for (let i = 0; i < maske.length; i++) daten.data[i * 4 + 3] = Math.min(daten.data[i * 4 + 3], maske[i]);
  stift(neu).putImageData(daten, 0, 0);
  return neu;
}

export interface Bereich { x: number; y: number; b: number; h: number }
/** Kleinster Bereich, in dem noch etwas zu sehen ist (null: alles durchsichtig) */
export function sichtbar(bild: Flaeche): Bereich | null {
  const { width: b, height: h } = bild, d = stift(bild, true).getImageData(0, 0, b, h).data;
  let x0 = b, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < b; x++) if (d[(y * b + x) * 4 + 3] > 90) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : { x: x0, y: y0, b: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Ausgeschnittener Look: die Form rundherum in einer Farbe, darauf das Bild */
export function mitUmriss(bild: Flaeche, farbe: string | null, breite: number): Flaeche {
  const neu = flaeche(bild.width, bild.height), c = stift(neu);
  if (farbe) {
    const form = flaeche(bild.width, bild.height), f = stift(form);
    f.drawImage(bild, 0, 0);
    f.globalCompositeOperation = "source-in";
    f.fillStyle = farbe;
    f.fillRect(0, 0, form.width, form.height);
    for (let i = 0; i < 28; i++) c.drawImage(form, Math.cos((i / 28) * Math.PI * 2) * breite, Math.sin((i / 28) * Math.PI * 2) * breite);
    c.drawImage(form, 0, 0);
  }
  c.drawImage(bild, 0, 0);
  return neu;
}

/** Schriftfarben: Verlauf von hell nach kräftig */
export const TEXTFARBEN: { id: string; name: string; hell: string; tief: string }[] = [
  { id: "gelb", name: "Gelb", hell: "#ffcc00", tief: "#ff9d00" },
  { id: "weiss", name: "Weiß", hell: "#ffffff", tief: "#cfdcf5" },
  { id: "blau", name: "Blau", hell: "#4d8bff", tief: "#0055ff" },
  { id: "rot", name: "Rot", hell: "#ff5a66", tief: "#e01728" },
  { id: "gruen", name: "Grün", hell: "#3fe58b", tief: "#0aa94f" },
  { id: "lila", name: "Lila", hell: "#c479ff", tief: "#8a1fdd" },
];
const DUNKEL = "#0a0e1a";

/** Schreibt eine Zeile im Rennlook, mittig um (x, y). Zeichen, die unsere Rennschrift nicht kennt, kommen in der Schrift des Geräts */
export function schreiben(c: CanvasRenderingContext2D, text: string, x: number, y: number, hoehe: number, breit: number, farbe: string): { b: number; h: number } {
  const { hell, tief } = TEXTFARBEN.find((f) => f.id === farbe) ?? TEXTFARBEN[0], zeile = text.trim().replace(/\s+/g, " ");
  if (!zeile) return { b: 0, h: 0 };
  c.save();
  c.lineJoin = c.lineCap = "round";
  const verlauf = (oben: number, unten: number) => {
    const v = c.createLinearGradient(0, oben, 0, unten);
    v.addColorStop(0, "#fff");
    v.addColorStop(0.34, hell);
    v.addColorStop(1, tief);
    return v;
  };
  const kennt = lesbar(zeile).replace(/ /g, "").length >= [...zeile.toUpperCase().replace(/ß/gi, "SS").replace(/ /g, "")].length;
  let mass: { b: number; h: number };
  if (kennt) {
    const s = schriftzug(zeile), f = Math.min(hoehe / 10, breit / (s.breite + 7)), linie = new Path2D(s.d);
    mass = { b: (s.breite + 7) * f, h: (12.6 + s.oben) * f };
    c.translate(x, y + (s.oben * f) / 2);
    c.transform(f, 0, -0.194 * f, f, 0, 0);
    c.translate(-s.breite / 2, -5);
    const strich = (breite: number, art: string | CanvasGradient, dx = 0, dy = 0) => { c.save(); c.translate(dx, dy); c.lineWidth = breite; c.strokeStyle = art; c.stroke(linie); c.restore(); };
    strich(5.2, DUNKEL, 0.5, 0.9);
    strich(5, DUNKEL);
    strich(2.7, verlauf(-1 - s.oben, 11));
  } else {
    const schrift = (px: number) => `italic 900 ${px}px "Segoe UI", Roboto, "Helvetica Neue", Arial, "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
    c.font = schrift(hoehe * 1.2);
    const px = hoehe * 1.2 * Math.min(1, (breit * 0.94) / Math.max(1, c.measureText(zeile).width));
    c.font = schrift(px);
    c.textAlign = "center";
    c.textBaseline = "middle";
    mass = { b: c.measureText(zeile).width * 1.06, h: px * 1.25 };
    c.lineWidth = px * 0.24;
    c.strokeStyle = DUNKEL;
    c.strokeText(zeile, x, y);
    c.fillStyle = verlauf(y - px * 0.45, y + px * 0.45);
    c.fillText(zeile, x, y);
  }
  c.restore();
  return mass;
}

/** Als WebP speichern, höchstens „grenze“ Bytes. Browser ohne WebP liefern PNG, das bei Bedarf kleiner gerechnet wird */
export async function alsBild(bild: Flaeche, grenze: number): Promise<{ datei: Blob; seite: number } | null> {
  for (const seite of [bild.width, 400, 320, 256, 192]) {
    const f = seite === bild.width ? bild : flaeche(seite, (seite * bild.height) / bild.width);
    if (f !== bild) { const c = stift(f); c.imageSmoothingQuality = "high"; c.drawImage(bild, 0, 0, f.width, f.height); }
    for (const guete of [0.92, 0.82, 0.68]) {
      const datei = await new Promise<Blob | null>((ok) => f.toBlob(ok, "image/webp", guete));
      if (!datei) return null;
      if (datei.size <= grenze) return { datei, seite };
      if (datei.type !== "image/webp") break; // PNG kennt keine Güte
    }
  }
  return null;
}
