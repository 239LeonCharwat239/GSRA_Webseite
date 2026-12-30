// Cockpit der eigenen Automodelle (Wunsch 22.12.: „das Lenkrad mit der Gangzahl optimieren, besser integrieren“).
//
// Vorher: Lenkrad und Innenraum aus schwarzen Quadern, die Gangzahl als Schrift über das fertige Bild gelegt – sie stand
// neben dem gedrehten Bildschirm. Jetzt sitzt ein echter Bildschirm im Lenkrad (Tourenwagen: hinter dem Lenkrad im
// Armaturenbrett). Sein Bild malt lenkrad-anzeige.ts aus den Fahrdaten der Runde; es dreht, kippt und spiegelt mit.
// Eigene Formen, keine Nachbildung eines bestimmten Lenkrads. Maße in Metern: x rechts, y vorn, z oben; das Lenkrad in
// eigenen Maßen (Mitte im Ursprung, Fahrerseite nach −y).
import type { AutoTyp, Bauer, Farbe } from "./automodelle.ts";
import { emblemBauen } from "./emblem.ts";
import { ANZEIGE_BILD } from "./lenkrad-anzeige.ts";
import type { Form } from "./karosserie.ts";

type P2 = [number, number];
export const INNEN: Farbe = [0.2, 0.2, 0.215];
export const VERKLEIDUNG: Farbe = [0.3, 0.3, 0.32];
const HIMMEL: Farbe = [0.46, 0.46, 0.48];
const LACK: Farbe = [1, 1, 1];
const GRIFF: Farbe = [0.13, 0.13, 0.135];
const KARBON: Farbe = [0.17, 0.17, 0.19];
const SCHWARZ: Farbe = [0.03, 0.03, 0.035];
const ALU: Farbe = [0.62, 0.64, 0.68];
const KAEFIG: Farbe = [0.55, 0.57, 0.6];
const GELB: Farbe = [1, 0.8, 0];
const BLAU: Farbe = [0.05, 0.35, 1];
const ROT: Farbe = [0.9, 0.1, 0.07];
const GRUEN: Farbe = [0.1, 0.75, 0.25];
const WEISS: Farbe = [0.9, 0.9, 0.92];

/** Vieleck mit runden Ecken (r = Halbmesser der Ecken) */
export function abgerundet(ecken: readonly P2[], r: number, fein = 5): P2[] {
  const aus: P2[] = [], n = ecken.length;
  ecken.forEach((e, i) => {
    const a = ecken[(i - 1 + n) % n], c = ecken[(i + 1) % n];
    const la = Math.hypot(a[0] - e[0], a[1] - e[1]), lc = Math.hypot(c[0] - e[0], c[1] - e[1]), d = Math.min(r, la * 0.45, lc * 0.45);
    const p: P2 = [e[0] + ((a[0] - e[0]) * d) / la, e[1] + ((a[1] - e[1]) * d) / la], q: P2 = [e[0] + ((c[0] - e[0]) * d) / lc, e[1] + ((c[1] - e[1]) * d) / lc];
    for (let k = 0; k <= fein; k++) {
      const t = k / fein, u = 1 - t;
      aus.push([u * u * p[0] + 2 * u * t * e[0] + t * t * q[0], u * u * p[1] + 2 * u * t * e[1] + t * t * q[1]]);
    }
  });
  return aus;
}
const rechteck = (x: number, z: number, b: number, h: number, r: number) =>
  abgerundet([[x - b / 2, z - h / 2], [x + b / 2, z - h / 2], [x + b / 2, z + h / 2], [x - b / 2, z + h / 2]], r);

/** Bildschirm mit Rahmen, Mitte (x, z), vor der Ebene y (nach −y) */
function bildschirm(b: Bauer, x: number, z: number, y: number, breite: number) {
  const h = breite * ANZEIGE_BILD.verhaeltnis;
  b.platte(rechteck(x, z, breite + 0.014, h + 0.014, 0.008), y - 0.007, y, 0.003, SCHWARZ, 4);
  b.bild([x - breite / 2, y - 0.0075, z - h / 2], [x + breite / 2, y - 0.0075, z - h / 2], [x + breite / 2, y - 0.0075, z + h / 2], [x - breite / 2, y - 0.0075, z + h / 2], ANZEIGE_BILD.lage);
}
/** Taster: dunkler Ring, farbige Kappe */
function taster(b: Bauer, x: number, z: number, y: number, r: number, farbe: Farbe) {
  b.knopf([x, y, z], r * 1.35, 0.0025, SCHWARZ, 9);
  b.knopf([x, y - 0.002, z], r, 0.006, farbe, 0);
}
/** Drehregler: Sockel, griffiger Knopf mit Strich */
function drehregler(b: Bauer, x: number, z: number, y: number, r: number, farbe: Farbe, winkel: number) {
  b.knopf([x, y, z], r * 1.3, 0.003, farbe, 0, 20);
  b.knopf([x, y - 0.003, z], r, 0.012, KARBON, 9, 9);
  const c = Math.cos(winkel), s = Math.sin(winkel), q = 0.0011, yy = y - 0.0153;
  b.viereck([x + s * q, yy, z - c * q], [x + c * r * 0.8 + s * q, yy, z + s * r * 0.8 - c * q], [x + c * r * 0.8 - s * q, yy, z + s * r * 0.8 + c * q], [x - s * q, yy, z + c * q], WEISS, 5);
}

/** Lenkrad je Fahrzeugart; r = halbe Breite */
export function lenkradBauen(b: Bauer, typ: AutoTyp, r: number) {
  // Nabe und Lenksäule
  b.rohr([0, 0.01, 0], [0, 0.05, 0], 0.034, ALU, 9, 20);
  b.rohr([0, 0.05, 0], [0, 0.32, 0], 0.021, KARBON, 9, 14);
  if (typ === "cup") return rund(b, r);
  const q = r / 0.15, offen = typ !== "gt", P = (l: readonly P2[]): P2[] => l.map(([x, z]) => [x * q, z * q]);
  // Trägerplatte aus Karbon mit Fase
  b.platte(abgerundet(P(offen
    ? [[-0.112, 0.056], [-0.078, 0.08], [0.078, 0.08], [0.112, 0.056], [0.116, -0.03], [0.074, -0.084], [-0.074, -0.084], [-0.116, -0.03]]
    : [[-0.106, 0.054], [-0.074, 0.08], [0.074, 0.08], [0.106, 0.054], [0.116, -0.022], [0.08, -0.092], [-0.08, -0.092], [-0.116, -0.022]]), 0.016 * q), -0.02, 0.012, 0.004, KARBON, 11);
  for (const s of [-1, 1]) {
    // Arme zu den Griffen, Schaltwippen dahinter
    b.platte(abgerundet(P([[s * 0.09, 0.052], [s * 0.15, 0.036], [s * 0.15, -0.034], [s * 0.09, -0.062]]), 0.01), -0.009, 0.009, 0.003, KARBON, 11);
    b.platte(abgerundet(P([[s * 0.045, 0.062], [s * 0.128, 0.07], [s * 0.134, 0.02], [s * 0.05, 0.004]]), 0.012), 0.03, 0.034, 0.001, ALU, 9);
    b.rohr([s * 0.05 * q, 0.012, 0.035 * q], [s * 0.05 * q, 0.032, 0.035 * q], 0.006, ALU, 9, 8);
    // Daumenauflage und Farbstreifen am Griff
    b.koerper([{ y: -0.017, w: 0.012 * q, z0: 0.022 * q, z1: 0.044 * q, r: 0.6 }, { y: 0.004, w: 0.015 * q, z0: 0.016 * q, z1: 0.05 * q, r: 0.6 }], GRIFF, 0, s * 0.134 * q, 12, 2);
  }
  // Griffe: beim GT unten geschlossen und abgeflacht, bei Formel und Prototyp zwei einzelne Griffe
  const griff: P2[] = offen
    ? [[0.098, 0.079], [0.128, 0.071], [0.146, 0.042], [0.15, 0.002], [0.146, -0.04], [0.132, -0.075], [0.108, -0.094]]
    : [[0.096, 0.081], [0.128, 0.074], [0.148, 0.045], [0.153, 0], [0.149, -0.045], [0.132, -0.085], [0.098, -0.108], [0.05, -0.114], [0, -0.115]];
  const dick = offen ? [0.0125, 0.0155, 0.0185, 0.0195, 0.019, 0.0165, 0.013] : [0.0125, 0.0155, 0.0185, 0.0195, 0.0185, 0.0165, 0.0145, 0.0135, 0.0135];
  const V3 = (l: P2[], s: number) => P(l).map(([x, z]) => [s * x, 0, z]);
  if (offen) for (const s of [-1, 1]) b.schlauch(V3(griff, s), dick, GRIFF, 0, { flach: 1.2, bezug: [0, 1, 0] });
  else b.schlauch([...V3(griff, -1), ...V3(griff.slice(0, -1), 1).reverse()], [...dick, ...dick.slice(0, -1).reverse()], GRIFF, 0, { flach: 1.2, bezug: [0, 1, 0] });
  // schmale Bänder in Blau und Gelb am Griff: man sieht sofort, wie weit eingelenkt ist
  for (const s of [-1, 1]) {
    const band = (von: P2, bis: P2, rr: number, f: Farbe) => b.schlauch(V3([von, [(von[0] + bis[0]) / 2, (von[1] + bis[1]) / 2], bis], s), rr, f, 0, { flach: 1.2, bezug: [0, 1, 0], offen: true });
    band([0.1105, 0.0785], [0.1185, 0.0765], 0.0152, GELB);
    band([0.1205, 0.0755], [0.128, 0.0725], 0.0163, BLAU);
  }
  // Bildschirm groß in der Mitte, darunter Emblem, Taster und Regler
  bildschirm(b, 0, 0.024 * q, -0.02, 0.134 * q);
  emblemBauen(b, 0, -0.0445 * q, -0.0198, 0.058 * q);
  const y = -0.02;
  for (const s of [-1, 1]) {
    const farben: Farbe[] = s < 0 ? [ROT, BLAU, WEISS] : [GELB, GRUEN, BLAU];
    farben.forEach((f, k) => taster(b, s * (0.09 + k * 0.004) * q, (0.045 - k * 0.026) * q, y, 0.0072 * q, f));
    drehregler(b, s * 0.053 * q, -0.056 * q, y, 0.0125 * q, s < 0 ? ROT : BLAU, s < 0 ? 2.2 : 0.9);
    taster(b, s * 0.02 * q, -0.07 * q, y, 0.006 * q, s < 0 ? WEISS : GELB);
  }
}

/** Was auf dem Lenkrad aus Blender (werkzeuge/autos/lenkraeder.py) noch fehlt: Emblem, bei Formel und Prototyp der
 *  Bildschirm. GT und Tourenwagen haben ihn hinter dem Lenkrad im Armaturenbrett. */
export function lenkradZier(b: Bauer, typ: AutoTyp) {
  if (typ === "gt") emblemBauen(b, 0, -0.0045, -0.0173, 0.056);
  else if (typ === "cup") emblemBauen(b, 0, -0.002, -0.0163, 0.05);
  else {
    const f = typ === "formel";
    bildschirm(b, 0, f ? 0.0225 : 0.0315, -0.0165, f ? 0.1 : 0.112);
    emblemBauen(b, 0, f ? -0.0275 : -0.0265, -0.0163, f ? 0.044 : 0.046);
  }
}

/** Rundes Lenkrad (Tourenwagen): Kranz mit gelber Marke oben, drei Speichen, Nabe – die Anzeige sitzt dahinter */
function rund(b: Bauer, r: number) {
  const R = r - 0.017, n = 48, kreis = (von: number, bis: number, zahl: number) => Array.from({ length: zahl + 1 }, (_, i) => {
    const w = von + ((bis - von) * i) / zahl;
    return [Math.cos(w) * R, 0, Math.sin(w) * R];
  });
  b.schlauch(kreis(0, 2 * Math.PI, n), 0.0165, GRIFF, 0, { flach: 1.1, bezug: [0, 1, 0], unter: 1, zu: true });
  b.schlauch(kreis(Math.PI / 2 - 0.085, Math.PI / 2 + 0.085, 6), 0.0172, GELB, 0, { flach: 1.1, bezug: [0, 1, 0], unter: 1, offen: true });
  // Speichen links, rechts, unten: gefräste Arme mit Langloch
  for (const w of [0, Math.PI, -Math.PI / 2]) {
    const c = Math.cos(w), s = Math.sin(w), D = (l: P2[]): P2[] => l.map(([u, v]) => [u * c - v * s, u * s + v * c]);
    b.platte(abgerundet(D([[0.03, -0.026], [R * 0.98, -0.013], [R * 0.98, 0.013], [0.03, 0.026]]), 0.004), -0.012, -0.004, 0.002, KARBON, 9);
    b.platte(abgerundet(D([[0.072, -0.0065], [R * 0.82, -0.0045], [R * 0.82, 0.0045], [0.072, 0.0065]]), 0.004), -0.0125, -0.0115, 0.0003, SCHWARZ, 0);
  }
  b.knopf([0, -0.002, 0], 0.052, 0.02, KARBON, 9, 32);
  b.knopf([0, -0.021, 0], 0.036, 0.004, SCHWARZ, 0, 28);
  for (let k = 0; k < 6; k++) b.knopf([Math.cos(k * 1.0472 + 0.52) * 0.043, -0.02, Math.sin(k * 1.0472 + 0.52) * 0.043], 0.004, 0.003, ALU, 9, 8);
  emblemBauen(b, 0, 0, -0.0246, 0.064);
  for (const s of [-1, 1]) for (const [k, f] of [ROT, BLAU].entries()) taster(b, s * (0.066 + k * 0.022), 0.0, -0.012, 0.0062, s < 0 ? f : k ? GRUEN : GELB);
}

export type InnenMasse = {
  /** Karosserie vor der Scheibe; null = die Szene zeichnet die Haube des Modells aus Blender */
  form: Form | null; hb: number; armZ: number; armY0: number; armY1: number; dachZ: number; dachY: number;
  /** Fuß der A-Säule (halbe Breite) und wie weit sie oben nach innen kommt */
  saeuleX: number; saeuleEin: number; fahrerX: number;
  /** Anzeige hinter dem Lenkrad: Mitte Höhe und Breite; fehlt = im Lenkrad */
  tafel?: { y: number; z: number; breite: number };
  /** von außen durch die Scheiben gesehen: Dach und Säulen gehören dann zur Karosserie, der Käfig zum Modell */
  aussen?: boolean;
  /** Wagen ohne Dach (MX-5 Cup): über dem Fahrer nur Scheibenrahmen und Käfig */
  offen?: boolean;
  /** Dirt-Wagen fahren ohne Rückspiegel */
  ohneSpiegel?: boolean;
  /** Einsitzer im Rohrkäfig (Sprint Car): alles außer dem Armaturenbrett gehört zum Modell */
  kaefig?: boolean;
};

/** Geschlossenes Cockpit (GT, Tourenwagen, Prototyp): Armaturenbrett, Schalttafel, A-Säulen, Dach, Türen, Käfig; davor die
 *  echte Karosserie (karosserie.ts) – durch die Scheibe sieht man dieselben Kotflügel wie von außen */
export function innenraumBauen(b: Bauer, p: InnenMasse) {
  const { hb, armZ, armY0, armY1, dachZ, dachY, fahrerX } = p;
  p.form?.bauen(b, LACK, 1, 44, 4, armY1);
  // Scheibenfuß: matt schwarzer Streifen zwischen Armaturenbrett und Haube
  b.leiste(-hb, hb, [[armY1 - 0.12, armZ - 0.02], [armY1 - 0.02, armZ - 0.012], [armY1 + 0.03, armZ - 0.04], [armY1 + 0.03, armZ - 0.4]], [0.05, 0.05, 0.055], 0);
  // Armaturenbrett: weich gerundet, vorn eine abgesetzte Blende
  b.leiste(-hb, hb, [
    [armY0 + 0.1, armZ - 0.42], [armY0 + 0.05, armZ - 0.3], [armY0 + 0.025, armZ - 0.2], [armY0 + 0.012, armZ - 0.12], [armY0 + 0.012, armZ - 0.07], [armY0 + 0.022, armZ - 0.035],
    [armY0 + 0.045, armZ - 0.012], [armY0 + 0.08, armZ - 0.002], [armY0 + 0.16, armZ], [armY1 - 0.1, armZ - 0.012], [armY1, armZ - 0.045],
  ], INNEN, 0);
  b.leiste(-hb, hb, [[armY0 + 0.0125, armZ - 0.092], [armY0 + 0.004, armZ - 0.096], [armY0 + 0.004, armZ - 0.106], [armY0 + 0.0125, armZ - 0.11]], KARBON, 11);
  // Anzeige im Armaturenbrett (Tourenwagen): flache Hutze, darunter der Bildschirm, durch den Lenkradkranz zu sehen
  if (p.tafel) {
    const t = p.tafel, h = t.breite * ANZEIGE_BILD.verhaeltnis;
    b.koerper([{ y: t.y - 0.02, w: t.breite / 2 + 0.035, z0: t.z - h / 2 - 0.05, z1: t.z + h / 2 + 0.022, r: 0.3 }, { y: t.y + 0.1, w: t.breite / 2 + 0.03, z0: t.z - h / 2 - 0.05, z1: t.z + h / 2 + 0.016, r: 0.35 },
      { y: t.y + 0.26, w: t.breite / 2, z0: t.z - h / 2 - 0.05, z1: armZ - 0.004, r: 0.45 }], INNEN, 0, fahrerX, 24, 3);
    b.mit([fahrerX, t.y - 0.042, t.z], 0.14, 0, () => bildschirm(b, 0, 0, 0, t.breite));
  }
  if (p.kaefig) return;
  // Schalttafel rechts vom Lenkrad, zum Fahrer gedreht: zwei Reihen Taster, Regler, Kippschalter
  b.mit([fahrerX + 0.41, armY0 - 0.03, armZ - 0.175], 0.3, 0.3, () => {
    b.platte(rechteck(0, 0, 0.27, 0.15, 0.014), -0.008, 0.05, 0.003, KARBON, 11);
    const f: Farbe[] = [ROT, WEISS, BLAU, GELB, GRUEN, WEISS, BLAU, ROT, GELB, WEISS];
    for (let k = 0; k < 10; k++) {
      const x = -0.1 + (k % 5) * 0.05, z = 0.045 - Math.floor(k / 5) * 0.035;
      b.platte(rechteck(x, z, 0.036, 0.024, 0.004), -0.012, -0.008, 0.0015, SCHWARZ, 0);
      b.platte(rechteck(x, z + 0.006, 0.026, 0.004, 0.0015), -0.0125, -0.0118, 0.0002, f[k], 5);
    }
    for (const [k, x] of [-0.09, -0.03].entries()) drehregler(b, x, -0.042, -0.008, 0.015, k ? BLAU : GELB, 1.9 - k * 1.2);
    for (const x of [0.03, 0.062, 0.094]) {
      b.knopf([x, -0.008, -0.045], 0.009, 0.004, ALU, 9, 12);
      b.rohr([x, -0.01, -0.045], [x, -0.034, -0.033], 0.0035, ALU, 9, 8);
    }
  });
  // runde Lüftungsdüsen
  for (const x of [-hb + 0.17, fahrerX + 0.66, hb - 0.17]) {
    const m = [x, armY0 + 0.008, armZ - 0.06], ring = Array.from({ length: 21 }, (_, i) => [m[0] + Math.cos((i / 20) * 6.28318) * 0.034, m[1], m[2] + Math.sin((i / 20) * 6.28318) * 0.034]);
    b.schlauch(ring, 0.006, KARBON, 9, { unter: 1, zu: true, bezug: [0, 1, 0] });
    b.knopf([m[0], m[1] + 0.004, m[2]], 0.031, 0.002, SCHWARZ, 0, 20);
    for (const dz of [-0.012, 0, 0.012]) b.quader(m[0] - 0.027, m[0] + 0.027, m[1] - 0.003, m[1] + 0.004, m[2] + dz - 0.0015, m[2] + dz + 0.0015, INNEN, 0);
  }
  if (p.aussen) {
    // Boden, Rückwand und Türen genügen: dunkel, damit man nicht durch das Auto sieht
    b.viereck([-hb + 0.06, -1.35, 0.2], [hb - 0.06, -1.35, 0.2], [hb - 0.06, armY1, 0.2], [-hb + 0.06, armY1, 0.2], KARBON, 0);
    for (const s of [-1, 1]) b.viereck([s * (hb - 0.07), -1.2, armZ - 0.03], [s * (hb - 0.07), armY1, armZ - 0.06], [s * (hb - 0.12), armY1, 0.2], [s * (hb - 0.12), -1.2, 0.2], KARBON, 0);
    return;
  }
  // Dach: Himmel, gerundete Kante über der Scheibe
  const oben = p.saeuleX - p.saeuleEin;
  if (p.offen) {
    // Scheibenrahmen oben, dahinter das Querrohr des Käfigs
    b.schlauch([[-oben, dachY + 0.05, dachZ - 0.012], [0, dachY + 0.075, dachZ + 0.006], [oben, dachY + 0.05, dachZ - 0.012]], 0.024, VERKLEIDUNG, 0, { flach: 1.4, bezug: [0, 1, 0.2] });
    b.schlauch([[-oben + 0.062, dachY - 0.02, dachZ - 0.02], [oben - 0.062, dachY - 0.02, dachZ - 0.02]], 0.019, KAEFIG, 9, { bezug: [0, 1, 0.2] });
  } else b.leiste(-oben, oben, [[dachY + 0.075, dachZ + 0.02], [dachY + 0.07, dachZ - 0.012], [dachY + 0.04, dachZ - 0.03], [dachY - 0.02, dachZ - 0.032], [dachY - 0.12, dachZ - 0.012], [-1.3, dachZ - 0.01]], HIMMEL, 0);
  for (const s of [-1, 1]) {
    // A-Säule und Dachholm in einem Zug, innen daran entlang das Käfigrohr
    const zug = (ein: number, tief: number) => [
      [s * (p.saeuleX - ein), armY1 + 0.03, armZ - 0.06], [s * (p.saeuleX - p.saeuleEin * 0.38 - ein), armY1 + (dachY - armY1) * 0.42, armZ + (dachZ - armZ) * 0.5 - tief],
      [s * (oben - ein), dachY + 0.05, dachZ - 0.012 - tief], [s * (oben - 0.015 - ein), dachY - 0.35, dachZ + 0.005 - tief], [s * (oben - 0.03 - ein), -1.2, dachZ - 0.02 - tief],
    ];
    b.schlauch(zug(0, 0).slice(0, p.offen ? 3 : 5), p.offen ? [0.036, 0.032, 0.026] : [0.036, 0.032, 0.034, 0.036, 0.036], VERKLEIDUNG, 0, { flach: 1.35, bezug: [0, 1, 0.2] });
    b.schlauch(zug(0.062, 0.02), 0.019, KAEFIG, 9, { bezug: [0, 1, 0.2] });
    // Tür: Fensterkante, Verkleidung mit Griffmulde, Flankenschutz
    b.koerper([{ y: -1.2, w: 0.045, z0: armZ - 0.16, z1: armZ - 0.03, r: 0.45 }, { y: 0.1, w: 0.045, z0: armZ - 0.15, z1: armZ - 0.015, r: 0.45 }, { y: armY1, w: 0.05, z0: armZ - 0.14, z1: armZ - 0.01, r: 0.45 }], INNEN, 0, s * (hb - 0.03), 16, 4);
    b.viereck([s * (hb - 0.05), -1.2, armZ - 0.1], [s * (hb - 0.05), armY1, armZ - 0.1], [s * (hb - 0.1), armY1, 0.3], [s * (hb - 0.1), -1.2, 0.3], VERKLEIDUNG, 0);
    b.schlauch([[s * (hb - 0.13), -0.8, 0.36], [s * (hb - 0.14), -0.15, 0.53], [s * (hb - 0.14), 0.05, 0.55], [s * (hb - 0.13), armY1 - 0.2, armZ - 0.12]], 0.019, KAEFIG, 9, { bezug: [1, 0, 0] });
    b.schlauch([[s * (hb - 0.13), -0.8, armZ - 0.08], [s * (hb - 0.14), -0.15, 0.6], [s * (hb - 0.14), 0.05, 0.58], [s * (hb - 0.13), armY1 - 0.2, 0.36]], 0.019, KAEFIG, 9, { bezug: [1, 0, 0] });
  }
  if (p.ohneSpiegel) return;
  // Rückspiegel: gebogener Halter vom Dachrahmen bis hinter das Gehäuse (Meldung 23.12.: er schwebte)
  const sx = Math.min(0.06, fahrerX + 0.4);
  b.quader(sx - 0.03, sx + 0.03, dachY + 0.03, dachY + 0.078, dachZ - 0.038, dachZ - 0.02, KARBON, 11);
  b.schlauch([[sx, dachY + 0.055, dachZ - 0.03], [sx, dachY + 0.115, dachZ - 0.038], [sx, dachY + 0.17, dachZ - 0.062], [sx, dachY + 0.186, dachZ - 0.1]], [0.012, 0.0095, 0.0095, 0.012], VERKLEIDUNG, 0, { bezug: [1, 0, 0] });
  b.mit([sx, dachY + 0.17, dachZ - 0.105], -0.05, 0.35, () => {
    b.platte(rechteck(0, 0, 0.2, 0.052, 0.018), -0.004, 0.022, 0.004, KARBON, 0);
    b.platte(rechteck(0, 0, 0.186, 0.04, 0.014), -0.0055, -0.004, 0.0005, [0.42, 0.47, 0.55], 4);
  });
}

/** Fahrer im Schalensitz (durch die Scheiben zu sehen); a = Auge des Fahrers, l = Mitte des Lenkrads */
export function fahrerBauen(b: Bauer, a: { x: number; y: number; z: number }, l: { x: number; y: number; z: number }) {
  const { x, y, z } = a, ANZUG: Farbe = [0.075, 0.09, 0.14], HELM: Farbe = [0.88, 0.89, 0.92];
  // Sitz: Rückenschale, Kopfstützen-Ohren, Sitzfläche
  b.koerper([{ y: y - 0.46, w: 0.19, z0: 0.24, z1: z + 0.08, r: 0.35 }, { y: y - 0.4, w: 0.25, z0: 0.2, z1: z + 0.13, r: 0.3 }, { y: y - 0.3, w: 0.26, z0: 0.18, z1: z + 0.06, r: 0.3 }], INNEN, 0, x, 20, 2);
  b.koerper([{ y: y - 0.36, w: 0.27, z0: 0.16, z1: 0.42, r: 0.35 }, { y: y + 0.18, w: 0.25, z0: 0.16, z1: 0.36, r: 0.35 }], INNEN, 0, x, 16, 2);
  for (const s of [-1, 1]) {
    b.koerper([{ y: y - 0.38, w: 0.022, z0: z - 0.13, z1: z + 0.12, r: 0.4 }, { y: y - 0.05, w: 0.02, z0: z - 0.11, z1: z + 0.07, r: 0.5 }], INNEN, 0, x + s * 0.215, 12, 2);
    b.schlauch([[x + s * 0.17, y - 0.17, z - 0.25], [x + s * 0.27, y + 0.08, z - 0.42], [l.x + s * 0.17, l.y - 0.12, l.z - 0.07], [l.x + s * 0.135, l.y - 0.02, l.z + 0.01]], [0.062, 0.05, 0.04, 0.036], ANZUG, 0, { bezug: [0, 0, 1] });
    b.koerper([{ y: l.y - 0.07, w: 0.03, z0: l.z - 0.035, z1: l.z + 0.045, r: 0.55 }, { y: l.y + 0.02, w: 0.034, z0: l.z - 0.045, z1: l.z + 0.05, r: 0.55 }], [0.06, 0.06, 0.065], 0, l.x + s * 0.14, 12, 2);
    // Gurte
    b.schlauch([[x + s * 0.1, y - 0.3, z - 0.13], [x + s * 0.085, y - 0.02, z - 0.27], [x + s * 0.04, y + 0.03, z - 0.52]], 0.022, [0.05, 0.13, 0.42], 0, { flach: 0.35, bezug: [0, 1, 0.5], unter: 3 });
  }
  b.koerper([{ y: y - 0.3, w: 0.2, z0: 0.34, z1: z - 0.17, r: 0.4 }, { y: y - 0.12, w: 0.215, z0: 0.32, z1: z - 0.18, r: 0.45 }, { y: y + 0.02, w: 0.17, z0: 0.32, z1: z - 0.3, r: 0.55 }], ANZUG, 0, x, 18, 3);
  // Helm mit Visier
  b.koerper([{ y: y - 0.2, w: 0.08, z0: z - 0.1, z1: z + 0.08, r: 0.6 }, { y: y - 0.12, w: 0.125, z0: z - 0.15, z1: z + 0.12, r: 0.6 }, { y: y - 0.03, w: 0.13, z0: z - 0.15, z1: z + 0.125, r: 0.6 }, { y: y + 0.05, w: 0.105, z0: z - 0.13, z1: z + 0.08, r: 0.6 }], HELM, 9, x, 24, 4);
  b.koerper([{ y: y - 0.03, w: 0.133, z0: z - 0.045, z1: z + 0.055, r: 0.5 }, { y: y + 0.045, w: 0.115, z0: z - 0.045, z1: z + 0.05, r: 0.55 }, { y: y + 0.075, w: 0.085, z0: z - 0.035, z1: z + 0.035, r: 0.6 }], [0.04, 0.05, 0.07], 4, x, 24, 3);
}

/** Formelwagen: Cockpitöffnung mit umlaufendem Polster; boden = Höhe der dunklen Fläche darin */
export function formelCockpit(b: Bauer, boden = 0.668) {
  const n = 40, oval = (a: number, l: number, z: number) => Array.from({ length: n + 1 }, (_, i) => {
    const w = (i / n) * 2 * Math.PI, c = Math.cos(w), s = Math.sin(w);
    return [Math.sign(c) * Math.abs(c) ** 0.75 * a, 0.02 + Math.sign(s) * Math.abs(s) ** 0.75 * l, z];
  });
  const rand = oval(0.255, 0.54, 0.662), tief = oval(0.24, 0.525, boden);
  for (let i = 0; i < n; i++) b.dreieck([0, 0.02, boden], tief[i], tief[i + 1], [0.02, 0.02, 0.022], 0);
  b.schlauch(rand, 0.03, INNEN, 0, { unter: 1, zu: true, bezug: [0, 0, 1], flach: 0.85 });
}
