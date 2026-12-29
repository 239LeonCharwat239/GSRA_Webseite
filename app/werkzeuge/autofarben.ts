// Renn-Farbgebung der Automodelle für die kleinen Bilder (autobilder.ts): Farben, wie man das Auto kennt, in eigener Aufteilung –
// ohne Schriftzüge und Markenzeichen. In der 3D-Ansicht gelten weiter die Farben der Runden oder die eigene Lackierung.
type V3 = [number, number, number];
/** haupt = Grundfarbe, zweit = große Fläche, linie = schmaler Streifen dazwischen; muster siehe farbgebung() */
export type Farbgebung = { haupt: V3; zweit: V3; linie: V3; muster: "flanke" | "keil" | "streifen" | "bug" };
export const farbeAusHex = (h: string) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as V3;
const f = (haupt: string, zweit: string, linie: string, muster: Farbgebung["muster"]): Farbgebung => ({ haupt: farbeAusHex(haupt), zweit: farbeAusHex(zweit), linie: farbeAusHex(linie), muster });
const SCHWARZ = "15161a", WEISS = "eef0f2";
/** Farbe an einer Stelle der Karosserie (Meter: x quer, y nach vorn, z hoch; n = Richtung der Fläche) */
export function farbgebung(g: Farbgebung, [x, y, z]: V3, n: V3): V3 {
  const q = Math.abs(x);
  let m: number; // unter 0 = Grundfarbe, um 0 = Linie, darüber = zweite Farbe
  if (g.muster === "flanke") m = 0.36 + 0.05 * y + 0.05 * Math.sin(y * 1.3) - z; // dunkler Fuß, nach vorn ansteigend
  else if (g.muster === "keil") m = Math.max(-0.75 - y + (z - 0.5) * 1.15, 0.3 + 0.03 * y - z); // Heck in der zweiten Farbe, schräg geschnitten
  else if (g.muster === "streifen") m = n[2] > 0.25 || Math.abs(n[1]) > 0.75 ? Math.min(0.2 - q, q - 0.035) : -1; // zwei Rennstreifen über das Auto
  else m = Math.max(y - 1.02 - (0.75 - z) * 0.9 - (q < 0.42 ? (0.42 - q) * 1.6 : 0), 0.27 - z, y - 1.72); // Bug in der zweiten Farbe, Haube bleibt hell
  return m > 0.028 ? g.zweit : m > -0.012 && g.muster !== "streifen" ? g.linie : m > 0 ? g.zweit : g.haupt;
}
export const FARBEN: Record<string, Farbgebung> = {
  "acura-nsx-gt3-evo": f(WEISS, "d8451a", SCHWARZ, "keil"), "aston-martin-vantage-gt3-evo": f("0d4a3a", "b9d530", "b9d530", "flanke"), "aston-martin-vantage-gt4": f("0f5c4a", SCHWARZ, "b9d530", "keil"),
  "audi-r8-gt3-evo2": f("b9bdc4", SCHWARZ, "d01f26", "keil"), "audi-rs3-lms-tcr": f("aeb4bd", "1e6fb8", SCHWARZ, "keil"), "bmw-m4-gt3": f(WEISS, "1f4fa8", "5fb2e6", "keil"), "bmw-m4-gt4": f(WEISS, SCHWARZ, "1f6fc0", "flanke"),
  "bmw-m4-gt4-f82": f("2a6cc4", WEISS, SCHWARZ, "flanke"), "corvette-z06-gt3r": f("f2c811", SCHWARZ, WEISS, "keil"), "ferrari-296-gt3": f("c8101c", WEISS, "f2c811", "flanke"), "ferrari-296-challenge": f("c8101c", SCHWARZ, WEISS, "flanke"),
  "ford-mustang-gt3": f("12408f", WEISS, "d01f26", "streifen"), "ford-mustang-gt4": f(WEISS, "12408f", "12408f", "streifen"), "lamborghini-huracan-gt3-evo": f("6fbf1f", SCHWARZ, WEISS, "flanke"), "lamborghini-temerario-gt3": f("e2611a", SCHWARZ, WEISS, "flanke"),
  "mazda-mx5-cup": f(WEISS, SCHWARZ, "d3202a", "bug"), "mazda-mx5-cup-2010": f("c41e26", WEISS, SCHWARZ, "flanke"), "mclaren-570s-gt4": f("ff7a00", SCHWARZ, "2f8fd8", "flanke"), "mclaren-720s-gt3-evo": f("ff7a00", "1c2a3a", "2f8fd8", "keil"),
  "mercedes-amg-gt3": f("9aa0a8", SCHWARZ, "d6e020", "keil"), "mercedes-amg-gt4": f("d6e020", SCHWARZ, SCHWARZ, "flanke"), "porsche-718-cayman-gt4": f("2f8fd8", WEISS, SCHWARZ, "flanke"), "porsche-992-gt3r": f(WEISS, "c4161f", SCHWARZ, "keil"),
  "porsche-992-cup": f("1b8f4a", WEISS, SCHWARZ, "flanke"), "porsche-992-2-cup": f("e3b012", SCHWARZ, WEISS, "flanke"), "honda-civic-tcr": f(WEISS, "1f63b5", SCHWARZ, "keil"), "toyota-gr86": f(WEISS, "c4161f", SCHWARZ, "keil"), "bmw-m2-cs-racing": f(WEISS, "1f4fa8", SCHWARZ, "flanke"), "renault-clio-cup": f("f2d311", SCHWARZ, SCHWARZ, "flanke"),
  "nascar-camaro-zl1": f("23262d", "c9ccd2", "e2a51a", "flanke"), "nascar-mustang-dark-horse": f("1b58c4", WEISS, SCHWARZ, "keil"), "nascar-camry-xse": f(WEISS, "c4161f", SCHWARZ, "flanke"), "hyundai-elantra-n-tcr": f("7fa6de", "d2301f", WEISS, "flanke"),
  "porsche-963": f(WEISS, "c4161f", SCHWARZ, "keil"), "bmw-m-hybrid-v8": f(WEISS, "24306e", "4aa3df", "keil"), "cadillac-v-series-r": f("13439a", SCHWARZ, "f2c811", "flanke"), "acura-arx-06": f("1a1c22", "1f6fd0", WEISS, "keil"),
  "ferrari-499p": f("c8101c", "f2c811", SCHWARZ, "flanke"), "dallara-p217": f("16356f", WEISS, "4aa3df", "flanke"), "ligier-js-p320": f(WEISS, "1f7fd0", SCHWARZ, "keil"),
  "nascar-truck-silverado": f("c8101c", "23262d", WEISS, "keil"), "nascar-truck-f150": f(WEISS, "1b58c4", "d01f26", "flanke"), "nascar-truck-tundra": f("23262d", "c4161f", WEISS, "keil"), "nascar-truck-ram": f("aeb4bd", "c4161f", SCHWARZ, "flanke"),
  "nascar-oreilly-camaro": f("f2c811", "1b3f8f", WEISS, "keil"), "nascar-oreilly-mustang": f("12408f", WEISS, "d01f26", "flanke"), "nascar-oreilly-supra": f("e9ebee", "c4161f", SCHWARZ, "keil"),
  "fia-f4": f("1f7fd0", WEISS, SCHWARZ, "keil"), "super-formula-sf23": f("c8101c", "23262d", WEISS, "keil"), "dallara-ir18": f("ff7a00", "1b3f8f", WEISS, "keil"),
};
