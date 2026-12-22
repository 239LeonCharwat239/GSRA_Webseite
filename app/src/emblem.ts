// GSRA-Emblem als Körper (Wunsch 22.12.: „das Weiß im Hintergrund entfernen … wie ein Ferrari- oder Porsche-Logo, ein Schild
// direkt auf unserem Lenkrad, das auch so dreidimensional ist“). Gebaut aus denselben Umrissen wie das Logo der
// Ladeanimation, kein Bild: gewölbter, dunkel emaillierter Globus mit Netz und Ring aus Metall, darüber die erhabenen
// Buchstaben mit blanker Kante. Maße in Bildpunkten des Logos (555 × 388), umgerechnet auf die gewünschte Breite.
import { LOGO_FORMEN } from "../../src/ladeanimation.ts";
import type { Bauer, Farbe } from "./automodelle.ts";

type P2 = [number, number];
const BREITE = 555, MITTE_X = 275.5, MITTE_Z = 190;
const CHROM: Farbe = [0.86, 0.88, 0.92];
const EMAILLE: Farbe = [0.018, 0.04, 0.13];
/** Höhen über der Grundfläche (Bildpunkte): Rand und Mitte des Globus, Oberkante der Buchstaben, Fase */
const RAND = 6, WOELBUNG = 17, SCHRIFT = 40, FASE = 4;

/** Umriss „M x yL x y …Z“ als Punkte (z nach oben), Umlauf gegen den Uhrzeigersinn, doppelte Punkte entfernt */
export function umriss(d: string): P2[] {
  const zahlen = (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number), p: P2[] = [];
  for (let i = 0; i + 1 < zahlen.length; i += 2) {
    const q: P2 = [zahlen[i] - MITTE_X, MITTE_Z - zahlen[i + 1]], v = p[p.length - 1];
    if (!v || Math.hypot(q[0] - v[0], q[1] - v[1]) > 0.8) p.push(q);
  }
  if (p.length > 2 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) <= 0.8) p.pop();
  return glaetten(flaeche(p) < 0 ? p.reverse() : p);
}
/** Kleine Zacken vom Nachzeichnen entfernen: Ecken, die weniger als 0,6 Punkte abweichen, und ganz kurze Kanten */
function glaetten(p: P2[]): P2[] {
  const l = p.slice();
  for (let weiter = true; weiter && l.length > 4;) {
    weiter = false;
    for (let i = 0; i < l.length && l.length > 4; i++) {
      const a = l[(i - 1 + l.length) % l.length], b = l[i], c = l[(i + 1) % l.length], ac = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      const ab = Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / ac, kurz = Math.hypot(c[0] - b[0], c[1] - b[1]);
      if (ab < 0.6) { l.splice(i, 1); weiter = true; break; }
      if (kurz < 3) { l[i] = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2]; l.splice((i + 1) % l.length, 1); weiter = true; break; }
    }
  }
  return l;
}
export const flaeche = (p: readonly P2[]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + (a[0] * b[1] - b[0] * a[1]) / 2; }, 0);

/** Vieleck in Dreiecke zerlegen (Ohren abschneiden) – auch mit einspringenden Ecken; Ergebnis: je drei Nummern */
export function dreieckeAus(p: readonly P2[]): number[] {
  const rest = p.map((_, i) => i), aus: number[] = [];
  const q = (a: P2, b: P2, c: P2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let geduld = rest.length * 2;
  while (rest.length > 3 && geduld-- > 0) {
    let gefunden = false;
    for (let i = 0; i < rest.length; i++) {
      const ia = rest[(i - 1 + rest.length) % rest.length], ib = rest[i], ic = rest[(i + 1) % rest.length], a = p[ia], b = p[ib], c = p[ic];
      if (q(a, b, c) <= 1e-9) continue;
      if (rest.some((k) => k !== ia && k !== ib && k !== ic && q(a, b, p[k]) >= 0 && q(b, c, p[k]) >= 0 && q(c, a, p[k]) >= 0)) continue;
      aus.push(ia, ib, ic);
      rest.splice(i, 1);
      gefunden = true;
      break;
    }
    // nur noch Ecken auf einer Geraden: die flachste weglassen
    if (!gefunden) {
      const flach = rest.map((k, i) => Math.abs(q(p[rest[(i - 1 + rest.length) % rest.length]], p[k], p[rest[(i + 1) % rest.length]])));
      rest.splice(flach.indexOf(Math.min(...flach)), 1);
    }
  }
  if (rest.length === 3) aus.push(rest[0], rest[1], rest[2]);
  return aus;
}

/** Umriss um d nach innen rücken (an spitzen Ecken begrenzt); Kanten, die dabei verschwinden, fallen auf einen Punkt */
export function eingerueckt(p: readonly P2[], d: number): P2[] {
  const n = p.length;
  const roh = p.map((b, i): P2 => {
    const a = p[(i - 1 + n) % n], c = p[(i + 1) % n];
    const la = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, lc = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
    const n1: P2 = [-(b[1] - a[1]) / la, (b[0] - a[0]) / la], n2: P2 = [-(c[1] - b[1]) / lc, (c[0] - b[0]) / lc];
    const sx = n1[0] + n2[0], sz = n1[1] + n2[1], l2 = sx * sx + sz * sz;
    const f = l2 > 0.35 ? (2 * d) / l2 : d * 1.6;
    return [b[0] + sx * f, b[1] + sz * f];
  });
  for (let runde = 0; runde < 4; runde++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if ((roh[j][0] - roh[i][0]) * (p[j][0] - p[i][0]) + (roh[j][1] - roh[i][1]) * (p[j][1] - p[i][1]) >= 0) continue;
    roh[i] = roh[j] = [(roh[i][0] + roh[j][0]) / 2, (roh[i][1] + roh[j][1]) / 2];
  }
  return roh;
}

/** Emblem auf der Ebene y, Mitte (x, z), Vorderseite nach −y; breite = Breite des ganzen Logos in Metern */
export function emblemBauen(b: Bauer, x: number, z: number, y: number, breite: number) {
  const m = breite / BREITE, { netz } = LOGO_FORMEN;
  const P = (p: P2, hoch: number) => [x + p[0] * m, y - hoch * m, z + p[1] * m];
  /** Höhe des Globus an einer Stelle: flache Kuppel */
  const kuppel = (p: P2) => RAND + WOELBUNG * Math.sqrt(Math.max(0, 1 - (p[0] / netz.rx) ** 2 - ((p[1] - (MITTE_Z - netz.mitteY)) / netz.ry) ** 2));
  const zM = MITTE_Z - netz.mitteY;

  // Globus: gewölbte Fläche mit weichen Normalen, außen eine schmale Kante
  const RUNDUM = 40, STUFEN = 5, auf = (r: number, k: number): P2 => { const w = (k / RUNDUM) * 2 * Math.PI; return [Math.cos(w) * netz.rx * r, zM + Math.sin(w) * netz.ry * r]; };
  const nor = (p: P2) => {
    const e = 2, dx = (kuppel([p[0] + e, p[1]]) - kuppel([p[0] - e, p[1]])) / (2 * e), dz = (kuppel([p[0], p[1] + e]) - kuppel([p[0], p[1] - e])) / (2 * e), k = Math.min(1, 1.4 / (Math.hypot(dx, dz) || 1)), l = Math.hypot(dx * k, 1, dz * k);
    return [(-dx * k) / l, -1 / l, (-dz * k) / l];
  };
  for (let k = 0; k < RUNDUM; k++) {
    for (let s = 0; s < STUFEN; s++) {
      const r0 = Math.sin((s / STUFEN) * Math.PI / 2), r1 = Math.sin(((s + 1) / STUFEN) * Math.PI / 2);
      const q = [auf(r0, k), auf(r1, k), auf(r1, k + 1), auf(r0, k + 1)];
      b.viereckN(P(q[0], kuppel(q[0])), nor(q[0]), P(q[1], kuppel(q[1])), nor(q[1]), P(q[2], kuppel(q[2])), nor(q[2]), P(q[3], kuppel(q[3])), nor(q[3]), EMAILLE, 4);
    }
  }

  // Netz und Ring aus Metall: liegt auf der Kuppel, hinter den Buchstaben ausgespart wie im Logo
  const band = [MITTE_Z - netz.bandOben - 3, MITTE_Z - netz.bandUnten + 3];
  const draht = (punkte: P2[], dick: number, hoch: number, zu = false) => {
    if (zu) { b.schlauch(punkte.map((p) => P(p, hoch)), dick * m, CHROM, 9, { bezug: [0, 1, 0], unter: 1, zu: true, seiten: 10, flach: 0.9 }); return; }
    let zug: P2[] = [];
    const legen = () => { if (zug.length > 2) b.schlauch(zug.map((p) => P(p, kuppel(p) + hoch)), dick * m, CHROM, 9, { bezug: [0, 1, 0], unter: 1, seiten: 8, flach: 0.75 }); zug = []; };
    for (const p of punkte) if (p[1] < band[0] && p[1] > band[1]) legen(); else zug.push(p);
    legen();
  };
  draht(Array.from({ length: 49 }, (_, i) => { const w = (i / 48) * 2 * Math.PI; return [Math.cos(w) * netz.rx, zM + Math.sin(w) * netz.ry] as P2; }), 8.5, RAND * 0.7, true);
  for (const rx of [-netz.rxInnen, 0, netz.rxInnen]) draht(Array.from({ length: 41 }, (_, i) => { const w = -Math.PI / 2 + (i / 40) * Math.PI; return [Math.cos(w) * rx, zM + Math.sin(w) * netz.ry * 0.985] as P2; }), 5, 0);
  for (const { von, ueber, bis } of netz.breiten) draht(Array.from({ length: 25 }, (_, i) => { const t = i / 24, u = 1 - t; return [u * u * von[0] + 2 * u * t * ueber[0] + t * t * bis[0] - MITTE_X, MITTE_Z - (u * u * von[1] + 2 * u * t * ueber[1] + t * t * bis[1])] as P2; }), 5, 0);

  // Buchstaben und Zielflagge: Seiten und Fase blank, Vorderseite farbig emailliert
  const koerper = (d: string, farbe: Farbe, oben: number, fase: number) => {
    const aussen = umriss(d), innen = fase ? eingerueckt(aussen, fase) : aussen, n = aussen.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      b.viereck(P(aussen[i], 0), P(aussen[j], 0), P(aussen[j], oben - fase), P(aussen[i], oben - fase), CHROM, 9);
      if (fase) b.viereck(P(aussen[i], oben - fase), P(aussen[j], oben - fase), P(innen[j], oben), P(innen[i], oben), CHROM, 9);
    }
    const t = dreieckeAus(innen);
    for (let i = 0; i + 2 < t.length; i += 3) b.dreieck(P(innen[t[i]], oben), P(innen[t[i + 1]], oben), P(innen[t[i + 2]], oben), farbe, 4);
  };
  const BLAU: Farbe = [0.01, 0.31, 0.96], FARBEN: Farbe[] = [BLAU, BLAU, BLAU, [1, 0.8, 0]];
  LOGO_FORMEN.buchstaben.forEach((d, i) => koerper(d, FARBEN[i], SCHRIFT, FASE));
  // ohne Fase: ihre Felder hängen nur an schmalen Stegen zusammen, die beim Einrücken verschwinden würden
  koerper(LOGO_FORMEN.flagge, CHROM, 16, 0);
}
