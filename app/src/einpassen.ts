// Innenraum in die Karosserie einpassen (Fund 23.12.): Armaturenbrett, Boden und Türverkleidung haben je Auto feste Breiten, die
// Karosserie wird nach vorn schmaler – bei 34 von 40 Autos stachen dunkle Ecken durch Tür oder Radkasten. Hier wird jede Ecke des
// Innenraums so weit nach innen gerückt, dass sie überall unter der Haut bleibt. Gilt für den Blick von außen durch die Scheiben.

import type { Modell } from "./automodelle.ts";

const WERTE = 10;
/** Raster auf der Fahrzeugseite (y nach vorn, z nach oben) und größte Kante eines Dreiecks nach dem Teilen, in Metern */
const FEIN = 0.015, KANTE = 0.045, AB_Y = -1.5, AB_Z = 0.15, NY = 190, NZ = 80;
/** so weit bleibt der Innenraum unter der Haut; weiter innen als MITTE wird nichts verschoben */
const LUFT = 0.012, MITTE = 0.35;

/** äußerste Haut je Rasterpunkt (0 = dort ist keine), danach das kleinste Maß im Umkreis einer Dreieckskante */
export function hautRaster(ecken: Float32Array, folge: Uint32Array, seite: 1 | -1, umkreis = Math.ceil(KANTE / FEIN)): Float32Array {
  const g = new Float32Array(NY * NZ);
  for (let k = 0; k < folge.length; k += 3) {
    const a = folge[k] * WERTE, b = folge[k + 1] * WERTE, c = folge[k + 2] * WERTE;
    const ax = ecken[a] * seite, bx = ecken[b] * seite, cx = ecken[c] * seite;
    if (ax < 0.3 && bx < 0.3 && cx < 0.3) continue;
    const ay = (ecken[a + 1] - AB_Y) / FEIN, by = (ecken[b + 1] - AB_Y) / FEIN, cy = (ecken[c + 1] - AB_Y) / FEIN;
    const az = (ecken[a + 2] - AB_Z) / FEIN, bz = (ecken[b + 2] - AB_Z) / FEIN, cz = (ecken[c + 2] - AB_Z) / FEIN;
    const d = (by - ay) * (cz - az) - (cy - ay) * (bz - az);
    if (Math.abs(d) < 1e-7) continue;
    const y1 = Math.min(NY - 1, Math.max(ay, by, cy)), z1 = Math.min(NZ - 1, Math.max(az, bz, cz)), z0 = Math.max(0, Math.ceil(Math.min(az, bz, cz)));
    for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy))); y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const u = ((y - ay) * (cz - az) - (cy - ay) * (z - az)) / d, v = ((by - ay) * (z - az) - (y - ay) * (bz - az)) / d;
      if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
      const x = ax + u * (bx - ax) + v * (cx - ax), i = y * NZ + z;
      if (x > g[i]) g[i] = x;
    }
  }
  return umkreis ? kleinstes(kleinstes(g, 1, umkreis), NZ, umkreis) : g;
}

/** kleinster Wert im Umkreis entlang einer Richtung (schritt 1 = Höhe, NZ = Länge); leere Punkte zählen nicht */
function kleinstes(g: Float32Array, schritt: number, umkreis: number): Float32Array {
  const z = new Float32Array(g.length), n = schritt === 1 ? NZ : NY, stelle = (i: number) => (schritt === 1 ? i % NZ : Math.floor(i / NZ));
  for (let i = 0; i < g.length; i++) {
    const s = stelle(i);
    let m = 0;
    for (let d = Math.max(-umkreis, -s); d <= Math.min(umkreis, n - 1 - s); d++) {
      const v = g[i + d * schritt];
      if (v && (!m || v < m)) m = v;
    }
    z[i] = m;
  }
  return z;
}

/** neuer Innenraum, der überall unter der Haut des Autos bleibt */
export function einpassen(innen: Modell, auto: { ecken: Float32Array; folge: Uint32Array }): Modell {
  // engste Stelle beider Seiten: der Innenraum bleibt spiegelgleich
  const haut2 = hautRaster(auto.ecken, auto.folge, 1), links = hautRaster(auto.ecken, auto.folge, -1), aus: number[] = [];
  for (let i = 0; i < links.length; i++) if (links[i] && (!haut2[i] || links[i] < haut2[i])) haut2[i] = links[i];
  const setzen = (p: number[]) => {
    const y = Math.round((p[1] - AB_Y) / FEIN), z = Math.round((p[2] - AB_Z) / FEIN);
    const haut = y < 0 || z < 0 || y >= NY || z >= NZ ? 0 : haut2[y * NZ + z];
    const x = haut ? Math.min(Math.abs(p[0]), Math.max(MITTE, haut - LUFT)) : Math.abs(p[0]);
    aus.push(p[0] < 0 ? -x : x);
    for (let k = 1; k < WERTE; k++) aus.push(p[k]);
  };
  const halb = (a: number[], b: number[]) => a.map((v, k) => (k === WERTE - 1 ? v : (v + b[k]) / 2));
  const lang = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  /** liegt irgendwo im Bereich des Dreiecks die Haut weiter innen als seine äußerste Ecke? Sonst bleibt es, wie es ist */
  const imWeg = (a: number[], b: number[], c: number[]) => {
    const x = Math.max(Math.abs(a[0]), Math.abs(b[0]), Math.abs(c[0]));
    if (x <= MITTE) return false;
    const von = (k: number, ab: number) => Math.max(0, Math.floor((Math.min(a[k], b[k], c[k]) - ab) / FEIN)), bis = (k: number, ab: number, n: number) => Math.min(n - 1, Math.ceil((Math.max(a[k], b[k], c[k]) - ab) / FEIN));
    const y1 = bis(1, AB_Y, NY), z0 = von(2, AB_Z), z1 = bis(2, AB_Z, NZ);
    for (let y = von(1, AB_Y); y <= y1; y++) for (let z = z0; z <= z1; z++) { const h = haut2[y * NZ + z]; if (h && h - LUFT < x) return true; }
    return false;
  };
  // immer an der längsten Kante teilen: Nachbardreiecke teilen sie an derselben Stelle, es entstehen keine Lücken
  const teilen = (a: number[], b: number[], c: number[]) => {
    const ab = lang(a, b), bc = lang(b, c), ca = lang(c, a), m = Math.max(ab, bc, ca);
    if (m <= KANTE * KANTE || !imWeg(a, b, c)) { setzen(a); setzen(b); setzen(c); }
    else if (m === ab) { const h = halb(a, b); teilen(a, h, c); teilen(h, b, c); }
    else if (m === bc) { const h = halb(b, c); teilen(b, h, a); teilen(h, c, a); }
    else { const h = halb(c, a); teilen(c, h, b); teilen(h, a, b); }
  };
  const d = innen.daten, ecke = (i: number) => Array.from(d.subarray(i * WERTE, i * WERTE + WERTE));
  for (let i = 0; i + 2 < d.length / WERTE; i += 3) teilen(ecke(i), ecke(i + 1), ecke(i + 2));
  return { daten: new Float32Array(aus), ecken: aus.length / WERTE };
}
