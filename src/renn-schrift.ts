// Eigene Schrift im Rennlook für Sticker: Jeder Buchstabe ist eine Linie auf einem Raster (Höhe 0 bis 10), erst die
// Strichstärke macht daraus fette Buchstaben. Mehrere Striche übereinander ergeben Kontur und Schatten.
// Selbst gezeichnet, keine Schriftdatei nötig – dieselben Linien funktionieren in SVG und auf der Zeichenfläche.

const ZEICHEN: Record<string, [breite: number, linie: string]> = {
  A: [6, "M0 10 V3 L2.2 0 H3.8 L6 3 V10 M0 6.4 H6"],
  B: [6, "M0 0 H4.4 L6 1.5 V3.5 L4.6 5 H0 M4.6 5 L6 6.5 V8.5 L4.4 10 H0 V0"],
  C: [6, "M6 2.2 L4.2 0 H1.8 L0 2.2 V7.8 L1.8 10 H4.2 L6 7.8"],
  D: [6, "M0 0 H3.8 L6 2.2 V7.8 L3.8 10 H0 Z"],
  E: [5.4, "M5.4 0 H0 V10 H5.4 M0 5 H4.6"],
  F: [5.4, "M5.4 0 H0 V10 M0 5 H4.6"],
  G: [6, "M6 2.2 L4.2 0 H1.8 L0 2.2 V7.8 L1.8 10 H6 V5.4 H3.8"],
  H: [6, "M0 0 V10 M6 0 V10 M0 5 H6"],
  I: [0, "M0 0 V10"],
  J: [5, "M5 0 V7.8 L3.2 10 H1.8 L0 8"],
  K: [6, "M0 0 V10 M6 0 L0.6 5.4 M2.2 3.9 L6 10"],
  L: [5.2, "M0 0 V10 H5.2"],
  M: [8, "M0 10 V0 L4 5.6 L8 0 V10"],
  N: [6.2, "M0 10 V0 L6.2 10 V0"],
  O: [6, "M1.8 0 H4.2 L6 2.2 V7.8 L4.2 10 H1.8 L0 7.8 V2.2 Z"],
  P: [6, "M0 10 V0 H4.2 L6 1.8 V4.2 L4.2 6 H0"],
  Q: [6, "M1.8 0 H4.2 L6 2.2 V7.8 L4.2 10 H1.8 L0 7.8 V2.2 Z M3.6 7 L6.4 10.6"],
  R: [6, "M0 10 V0 H4.2 L6 1.8 V4.2 L4.2 6 H0 M2.9 6 L6 10"],
  S: [6, "M6 1.6 L4.4 0 H1.6 L0 1.6 V3.4 L1.6 5 H4.4 L6 6.6 V8.4 L4.4 10 H1.6 L0 8.4"],
  T: [6.4, "M0 0 H6.4 M3.2 0 V10"],
  U: [6, "M0 0 V7.8 L1.8 10 H4.2 L6 7.8 V0"],
  V: [6.6, "M0 0 L3.3 10 L6.6 0"],
  W: [9.4, "M0 0 L2.1 10 L4.7 3.2 L7.3 10 L9.4 0"],
  X: [6, "M0 0 L6 10 M6 0 L0 10"],
  Y: [6.4, "M0 0 L3.2 5 V10 M6.4 0 L3.2 5"],
  Z: [6, "M0 0 H6 L0 10 H6"],
  "0": [6, "M1.8 0 H4.2 L6 2.2 V7.8 L4.2 10 H1.8 L0 7.8 V2.2 Z"],
  "1": [2.4, "M0 2 L2.4 0 V10"],
  "2": [6, "M0 2 L1.8 0 H4.2 L6 1.8 V3.8 L0 10 H6"],
  "3": [6, "M0 0 H6 L3 4.2 H4.2 L6 6 V8 L4.2 10 H1.8 L0 8.2"],
  "4": [6.4, "M4.8 10 V0 L0 7 H6.4"],
  "5": [6, "M6 0 H0.4 V4.4 H4.2 L6 6.2 V8 L4.2 10 H0"],
  "6": [6, "M5.4 0 H2 L0 2.2 V7.8 L1.8 10 H4.2 L6 8.2 V6.2 L4.2 4.6 H0"],
  "7": [6, "M0 0 H6 L2.4 10"],
  "8": [6, "M1.6 0 H4.4 L6 1.5 V3.5 L4.4 5 H1.6 L0 3.5 V1.5 Z M1.6 5 L0 6.5 V8.5 L1.6 10 H4.4 L6 8.5 V6.5 L4.4 5"],
  "9": [6, "M0.6 10 H4 L6 7.8 V2.2 L4.2 0 H1.8 L0 1.8 V3.8 L1.8 5.4 H6"],
  "!": [0, "M0 0 V6.2 M0 9.9 V10"],
  "?": [6, "M0 2 L1.8 0 H4.2 L6 2 V3.4 L3 5.2 V6.4 M3 9.9 V10"],
  ".": [0, "M0 9.9 V10"],
  ",": [0.6, "M0.6 9.6 L0 11.6"],
  ":": [0, "M0 3.4 V3.5 M0 8.4 V8.5"],
  "-": [3.4, "M0 5.4 H3.4"],
  "+": [5, "M2.5 2.8 V7.8 M0 5.3 H5"],
  "'": [0, "M0 0 V2"],
  "/": [4, "M0 10 L4 0"],
  "#": [6.4, "M2 0 L1.2 10 M5.2 0 L4.4 10 M0 3.2 H6.4 M0 6.8 H6.4"],
  "&": [6.4, "M6.4 10 L1 3 V1.4 L2.2 0 H3.2 L4.4 1.4 V2.8 L0 6.6 V8.4 L1.6 10 H3.4 L6.2 6.6"],
  "%": [7, "M0.6 10 L6.4 0 M0 0.8 V2.2 M7 7.8 V9.2"],
};
const PUNKTE = (a: number, b: number) => ` M${a} -3.3 V-3.2 M${b} -3.3 V-3.2`;
for (const [neu, alt] of [["Ä", "A"], ["Ö", "O"], ["Ü", "U"]] as const) ZEICHEN[neu] = [6, ZEICHEN[alt][1] + PUNKTE(1.4, 4.6)];

const ABSTAND = 3.5, LEER = 3.6;

/** Alle Linien verschieben (nur M, L, H, V und Z kommen vor) */
const schieben = (d: string, dx: number, dy: number) =>
  d.replace(/([MLHVZ])\s*(-?[\d.]+)?\s*(-?[\d.]+)?/g, (_, art: string, a?: string, b?: string) => {
    if (art === "Z") return "Z ";
    if (art === "H") return `H${+(Number(a) + dx).toFixed(2)} `;
    if (art === "V") return `V${+(Number(a) + dy).toFixed(2)} `;
    return `${art}${+(Number(a) + dx).toFixed(2)} ${+(Number(b) + dy).toFixed(2)} `;
  });

/** Text ohne Zeichen, die die Schrift nicht kennt */
export const lesbar = (text: string): string =>
  text.toUpperCase().replace(/ẞ|ß/g, "SS").normalize("NFC").split("").map((z) => (z === " " || ZEICHEN[z] ? z : ZEICHEN[z.normalize("NFD")[0]] ? z.normalize("NFD")[0] : "")).join("").replace(/\s+/g, " ").trim();

export interface Schriftzug { d: string; breite: number; oben: number }

/** Eine Zeile als eine einzige Linie. Höhe der Buchstaben 10, Ä/Ö/Ü ragen nach oben hinaus („oben“) */
export function schriftzug(text: string): Schriftzug {
  let x = 0, d = "", umlaut = false;
  for (const z of lesbar(text)) {
    if (z === " ") { x += LEER; continue; }
    const [breite, linie] = ZEICHEN[z];
    if ("ÄÖÜ".includes(z)) umlaut = true;
    d += schieben(linie, x, 0);
    x += breite + ABSTAND;
  }
  return { d: d.trim(), breite: Math.max(0, x - ABSTAND), oben: umlaut ? 3.6 : 0 };
}
