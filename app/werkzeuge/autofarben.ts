// Renn-Farbgebung der Automodelle für die kleinen Bilder (autobilder.ts): Farben, wie man das Auto kennt, in eigener Aufteilung –
// ohne Schriftzüge und Markenzeichen. In der 3D-Ansicht gelten weiter die Farben der Runden oder die eigene Lackierung.
type V3 = [number, number, number];
/** haupt = Grundfarbe, zweit = große Fläche, linie = schmaler Streifen dazwischen; muster siehe farbgebung() */
export type Farbgebung = { haupt: V3; zweit: V3; linie: V3; muster: "flanke" | "keil" | "streifen" | "bug" | "kanzel" };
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
  else if (g.muster === "kanzel") m = Math.max(Math.min(z - 0.67, y + 0.62 + (z - 0.9) * 0.9, 0.53 - q), Math.min(-0.72 - y - (z - 0.3) * 0.7, 0.7 - z + (y + 1.6) * 0.25, q - 0.8)); // Kanzel und Flanke am Hinterrad
  else m = Math.max(y - 1.02 - (0.75 - z) * 0.9 - (q < 0.42 ? (0.42 - q) * 1.6 : 0), 0.27 - z, y - 1.72); // Bug in der zweiten Farbe, Haube bleibt hell
  return m > 0.028 ? g.zweit : m > -0.012 && g.muster !== "streifen" ? g.linie : m > 0 ? g.zweit : g.haupt;
}
export const FARBEN: Record<string, Farbgebung> = {
  "vw-jetta-tdi": f("1b2a5c", "e9c21a", "d01f26", "flanke"), "kia-optima": f("17181c", "d3201f", WEISS, "flanke"), "cadillac-cts-v": f(WEISS, "26282e", "e5531a", "flanke"), "ford-mustang-fr500s": f("d8401f", "1d3f9a", WEISS, "flanke"),
  "hyundai-veloster-n-tcr": f("6fa8e0", WEISS, "d2301f", "keil"), "stock-car-brasil-cruze": f("1f58b8", WEISS, "c79a4a", "keil"), "stock-car-brasil-corolla": f(WEISS, "d01f26", SCHWARZ, "keil"), "pontiac-solstice": f("17181c", "2a62c8", "2a62c8", "flanke"),
  "audi-90-gto": f(WEISS, "c8321f", "6b5a48", "flanke"), "nissan-gtp-zx-t": f("1f46b4", WEISS, "d01f26", "flanke"), "corvette-c7-dp": f("c81f27", WEISS, SCHWARZ, "flanke"), "riley-mk-xx": f("c81f27", SCHWARZ, WEISS, "keil"), "nascar-euro": f("20242e", "d8452a", "3c8fd0", "flanke"),  "acura-nsx-gt3-evo": f(WEISS, "d8451a", SCHWARZ, "keil"), "aston-martin-vantage-gt3-evo": f("0d4a3a", "b9d530", "b9d530", "flanke"), "aston-martin-vantage-gt4": f("0f5c4a", SCHWARZ, "b9d530", "keil"),
  "audi-r8-gt3-evo2": f("b9bdc4", SCHWARZ, "d01f26", "keil"), "audi-rs3-lms-tcr": f("aeb4bd", "1e6fb8", SCHWARZ, "keil"), "bmw-m4-gt3": f(WEISS, "1f4fa8", "5fb2e6", "keil"), "bmw-m4-gt4": f(WEISS, SCHWARZ, "1f6fc0", "flanke"),
  "bmw-m4-gt4-f82": f("2a6cc4", WEISS, SCHWARZ, "flanke"), "corvette-z06-gt3r": f("f2c811", SCHWARZ, WEISS, "keil"), "ferrari-296-gt3": f("c8101c", WEISS, "f2c811", "flanke"), "ferrari-296-challenge": f("c8101c", SCHWARZ, WEISS, "flanke"),
  "ford-mustang-gt3": f("12408f", WEISS, "d01f26", "streifen"), "ford-mustang-gt4": f(WEISS, "12408f", "12408f", "streifen"), "lamborghini-huracan-gt3-evo": f("6fbf1f", SCHWARZ, WEISS, "flanke"), "lamborghini-temerario-gt3": f("e2611a", SCHWARZ, WEISS, "flanke"),
  "mazda-mx5-cup": f(WEISS, SCHWARZ, "d3202a", "bug"), "mazda-mx5-cup-2010": f("c41e26", WEISS, SCHWARZ, "flanke"), "mclaren-570s-gt4": f("ff7a00", SCHWARZ, "2f8fd8", "flanke"), "mclaren-720s-gt3-evo": f("ff7a00", "1c2a3a", "2f8fd8", "keil"),
  "mercedes-amg-gt3": f("9aa0a8", SCHWARZ, "d6e020", "keil"), "mercedes-amg-gt4": f("d6e020", SCHWARZ, SCHWARZ, "flanke"), "porsche-718-cayman-gt4": f("2f8fd8", WEISS, SCHWARZ, "flanke"), "porsche-992-gt3r": f(WEISS, "c4161f", SCHWARZ, "keil"),
  "porsche-992-cup": f("1b8f4a", WEISS, SCHWARZ, "flanke"), "porsche-992-2-cup": f("e3b012", SCHWARZ, WEISS, "flanke"), "honda-civic-tcr": f(WEISS, "1f63b5", SCHWARZ, "keil"), "toyota-gr86": f(WEISS, "c4161f", SCHWARZ, "keil"), "bmw-m2-cs-racing": f(WEISS, "1f4fa8", SCHWARZ, "flanke"), "renault-clio-cup": f("f2d311", SCHWARZ, SCHWARZ, "flanke"),
  "nascar-camaro-zl1": f("23262d", "c9ccd2", "e2a51a", "flanke"), "nascar-mustang-dark-horse": f("1b58c4", WEISS, SCHWARZ, "keil"), "nascar-camry-xse": f(WEISS, "c4161f", SCHWARZ, "flanke"), "hyundai-elantra-n-tcr": f("7fa6de", "d2301f", WEISS, "flanke"),
  "porsche-963": f(WEISS, "c4161f", SCHWARZ, "keil"), "bmw-m-hybrid-v8": f(WEISS, "24306e", "4aa3df", "keil"), "cadillac-v-series-r": f("13439a", SCHWARZ, "f2c811", "flanke"), "acura-arx-06": f("1a1c22", "1f6fd0", WEISS, "keil"),
  "ferrari-499p": f("c8101c", "f2c811", SCHWARZ, "kanzel"), "dallara-p217": f("16356f", WEISS, "4aa3df", "flanke"), "ligier-js-p320": f(WEISS, "1f7fd0", SCHWARZ, "keil"),
  "nascar-truck-silverado": f("c8101c", "23262d", WEISS, "keil"), "nascar-truck-f150": f(WEISS, "1b58c4", "d01f26", "flanke"), "nascar-truck-tundra": f("23262d", "c4161f", WEISS, "keil"), "nascar-truck-ram": f("aeb4bd", "c4161f", SCHWARZ, "flanke"),
  "nascar-oreilly-camaro": f("f2c811", "1b3f8f", WEISS, "keil"), "nascar-oreilly-mustang": f("12408f", WEISS, "d01f26", "flanke"), "nascar-oreilly-supra": f("e9ebee", "c4161f", SCHWARZ, "keil"),
  "dallara-f3": f("c4161f", SCHWARZ, WEISS, "bug"), "super-formula-lights": f("c4161f", SCHWARZ, WEISS, "bug"), "formula-renault-2-0": f("23418f", "f2d311", WEISS, "flanke"), "formula-renault-3-5": f("4b2a8c", "b9e01f", "b9e01f", "bug"),
  "dallara-il-15": f("d9dce1", "c4161f", SCHWARZ, "flanke"), "indy-pro-2000": f("f39a1e", "1f63d0", WEISS, "keil"), "usf-2000": f("1f3f9f", SCHWARZ, "e0357a", "bug"), "dallara-ir-01": f("23262d", "f2b90f", "f2b90f", "flanke"), "dallara-ir-05": f(WEISS, "c4161f", "24306e", "keil"),
  "dallara-dw12": f(WEISS, "c4161f", "24489f", "keil"), "pro-mazda": f("c4161f", WEISS, "24489f", "keil"), "mercedes-amg-w12": f("191b20", "00a19b", "00a19b", "flanke"), "mercedes-amg-w13": f("c3c8cf", "00a19b", SCHWARZ, "keil"), "mclaren-mp4-30": f("2a2c31", "d3202a", "d3202a", "bug"),
  "williams-fw31": f("24306e", WEISS, WEISS, "keil"), "lotus-49": f("0f4a2c", "d9b45a", "d9b45a", "bug"), "lotus-79": f("d3202a", "2b3f8f", WEISS, "keil"), "skip-barber-f2000": f("c4161f", "3b2a8c", WEISS, "flanke"), "ray-ff1600": f("c4161f", WEISS, "1f63b5", "keil"),
  "formula-vee": f("7a2348", "23262d", WEISS, "bug"),
  "porsche-911-gt3-r": f(WEISS, "1b9a4a", SCHWARZ, "keil"), "porsche-911-rsr": f(WEISS, "c4161f", SCHWARZ, "flanke"), "porsche-991-cup": f("e9ebee", "2f8fd8", SCHWARZ, "flanke"),
  "ferrari-488-gt3": f("c8101c", SCHWARZ, WEISS, "flanke"), "ferrari-488-gte": f("c8101c", "f2c811", WEISS, "keil"), "corvette-c8r": f("f2c811", "9aa0a8", SCHWARZ, "flanke"),
  "bmw-m8-gte": f(WEISS, "24489f", "d01f26", "keil"), "ford-gt-gte": f(WEISS, "c4161f", "24489f", "keil"), "mercedes-amg-gt3-2016": f("8b9098", "d6e020", SCHWARZ, "flanke"),
  "audi-r8-lms-gt3": f(WEISS, "c4161f", SCHWARZ, "keil"), "mclaren-mp4-12c-gt3": f("ff7a00", SCHWARZ, WEISS, "keil"), "bmw-z4-gt3": f("23262d", "6ec1ea", WEISS, "keil"),
  "ford-gt-gt3": f("c4161f", WEISS, "24489f", "streifen"), "corvette-c6r": f("f2c811", SCHWARZ, WEISS, "flanke"), "aston-martin-dbr9": f("16294f", "c4161f", WEISS, "keil"),
  "usac-sprint-410": f("a51c22", "c9ccd1", SCHWARZ, "keil"), "dirt-sprint-410": f("f2d40f", SCHWARZ, "d02a1e", "keil"), "dirt-midget": f("3f86c9", SCHWARZ, "f08a24", "keil"),
  "dirt-micro-sprint": f("d8291f", WEISS, "2450a8", "keil"), "dirt-micro-sprint-non-winged": f(WEISS, "d8291f", "2450a8", "keil"),
  "dirt-late-model": f("1f5fc4", WEISS, SCHWARZ, "flanke"), "dirt-ump-modified": f("c9222a", "d9dade", SCHWARZ, "keil"), "dirt-big-block-modified": f("cf1f28", SCHWARZ, WEISS, "flanke"),
  "dirt-street-stock": f("ee7a2b", "3aa9d8", SCHWARZ, "flanke"), "dirt-mini-stock": f("e2b437", "d8543e", SCHWARZ, "flanke"), "dirt-legends": f("d62f2a", "2f5fae", SCHWARZ, "bug"),
  "fia-cross-car": f("2458b8", "d62a30", WEISS, "keil"), "subaru-wrx-sti": f("4b4e54", WEISS, "d9e021", "keil"), "ford-fiesta-rs-wrc": f(WEISS, "1d3f8f", SCHWARZ, "keil"),
  "vw-beetle": f("dc3324", WEISS, "4c9a3c", "flanke"), "off-road-pro-2": f(SCHWARZ, "c8242b", "c9ccd1", "keil"), "off-road-pro-4": f("e9e11c", "cf2a1f", SCHWARZ, "flanke"),
  "fia-f4": f("1f7fd0", WEISS, SCHWARZ, "keil"), "super-formula-sf23": f("c8101c", "23262d", WEISS, "keil"), "dallara-ir18": f("ff7a00", "1b3f8f", WEISS, "keil"),
  "supercars-camaro": f("e3b91c", "3a3d44", "aeb4bd", "keil"),
  "supercars-mustang": f("131f45", "2a6cf0", WEISS, "keil"),
  "aston-martin-valkyrie": f("1f56c4", "14234f", "d8e021", "keil"),
  "bmw-m2-racing": f(WEISS, "1f6fc0", "d3202a", "keil"),
  "porsche-919": f(WEISS, "16181c", "c8102e", "keil"),
  "audi-r18": f("8d9299", "24262b", "d3121f", "keil"),
  "hpd-arx-01c": f("c4161c", "1d2a7a", WEISS, "keil"),
  "radical-sr10": f("4b4c55", "15161a", "25d43c", "keil"),
  "radical-sr8": f("1b2fb0", WEISS, "f2c81c", "keil"),
  "caterham-academy": f("1c7a34", "f2cf1c", WEISS, "keil"),
  "caterham-420r": f("1f74d6", "e8741a", "14161a", "keil"),
  "spec-racer-ford": f("3b2a8c", "17122e", "c5e21f", "keil"),
  "nascar-gen4-monte-carlo": f("e0a812", "16171b", WEISS, "keil"),
  "nascar-gen4-taurus": f("1b2a66", "2a63e0", "c9ced6", "flanke"),
  "arca-chevrolet-ss": f("c9ced6", "22242a", "d9a520", "keil"),
  "arca-ford-mustang": f("1f7ae0", "1b2140", WEISS, "keil"),
  "arca-toyota-camry": f("d3161f", "22242a", WEISS, "keil"),
  "super-late-model": f(WEISS, "1d3f9c", "d3161f", "flanke"),
  "late-model-stock": f("1f9a3c", WEISS, "f2d21c", "flanke"),
  "tour-modified": f(WEISS, "24408f", "d01f26", "keil"),
  "silver-crown": f("1a35d0", "d8262c", "f2c21c", "flanke"),
  "street-stock-eagle": f("1f55c8", WEISS, "9aa3b0", "flanke"),
  "street-stock-casino": f("c4161f", "1c1d21", WEISS, "bug"),
  "street-stock-panther": f("e06a1c", "e8e8ea", "16171b", "keil"),
};
