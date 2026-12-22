// Gelände um die Strecke (Wunsch 07.12.: „realistischer“): Statt einer flachen Platte tief unter der Strecke folgt der
// Boden den echten Höhen der Strecke (aus der Telemetrie-Datei) – zwischen den Streckenteilen weich gemittelt, weit
// draußen flach. Nichts Erfundenes: keine Berge, Bäume oder Mauern; nur der Boden, der zwischen den gemessenen Höhen liegt.
//
// Sicher unter der Fahrbahn: Jede Ecke des Gitters, deren Dreiecke die Straße berühren können, liegt mindestens
// UNTER_STRECKE Meter unter ihr. Weil eine Gitterfläche zwischen ihren Ecken linear verläuft, liegt sie damit überall
// unter der Strecke – auch an Brücken, wo zwei Streckenteile übereinander liegen.
//
// Seit 22.12. (Fund: „in irgendwelchen Schluchten, obwohl dort Straße war“): Nahe der Strecke ist das Gitter fein. Vorher
// waren die Zellen rund 55 m groß, und alles im Umkreis von 150 m wurde unter den tiefsten Streckenpunkt gedrückt – am
// Hang klaffte neben dem oberen Streckenteil ein Loch von bis zu 20 m. Jetzt senkt sich der Boden nur direkt unter der Straße.

export type Gelaende = {
  /** Gitter: Ecke (i, j) bei x0 + i·schritt, y0 + j·schritt; z[j·(nx+1) + i] */
  x0: number; y0: number; schritt: number; nx: number; ny: number; z: Float32Array;
  /** feine Zellen nahe der Strecke: Zelle j·nx + i → (fach+1)² Höhen */
  fach: number; fein: Map<number, Float32Array>;
  /** Höhe an einer Stelle – genau wie gezeichnet (dieselben Dreiecke) */
  hoehe(x: number, y: number): number;
  /** Höhe des Bodens, wie er ohne Absenkung unter der Straße läge (weich zwischen den Streckenteilen) */
  natur(x: number, y: number): number;
};

/** so tief liegt das Gelände mindestens unter der Strecke */
export const UNTER_STRECKE = 1.0;
/** Rand ums Gelände-Gitter (Meter) – dahinter flach bis zum Horizont */
export const GELAENDE_RAND = 1800;
/** bis hierher neben der Strecke ist das Gitter fein */
const FEIN_NEBEN = 62;
const FEIN_ECKEN_MAX = 45_000;

/** Streckenpunkte schnell nach Ort finden (Kacheln) */
export class Umkreis {
  private readonly kacheln = new Map<number, number[]>();
  private readonly x: ArrayLike<number>;
  private readonly y: ArrayLike<number>;
  private readonly kante: number;
  constructor(x: ArrayLike<number>, y: ArrayLike<number>, n: number, kante = 25) {
    this.x = x;
    this.y = y;
    this.kante = kante;
    for (let i = 0; i < n; i++) {
      if (!Number.isFinite(x[i]) || !Number.isFinite(y[i])) continue;
      const k = this.nr(Math.floor(x[i] / kante), Math.floor(y[i] / kante));
      const l = this.kacheln.get(k);
      if (l) l.push(i); else this.kacheln.set(k, [i]);
    }
  }
  private nr(a: number, b: number) { return (a + 50_000) * 100_003 + (b + 50_000); }
  /** alle Punkte höchstens r Meter entfernt: Nummer und Abstand zum Quadrat */
  nah(qx: number, qy: number, r: number, fund: (i: number, d2: number) => void) {
    const k = this.kante, a1 = Math.floor((qx + r) / k), b0 = Math.floor((qy - r) / k), b1 = Math.floor((qy + r) / k);
    for (let a = Math.floor((qx - r) / k); a <= a1; a++) for (let b = b0; b <= b1; b++) {
      const l = this.kacheln.get(this.nr(a, b));
      if (!l) continue;
      for (const i of l) {
        const dx = this.x[i] - qx, dy = this.y[i] - qy, d2 = dx * dx + dy * dy;
        if (d2 <= r * r) fund(i, d2);
      }
    }
  }
}

/**
 * Gelände aus der Mittellinie der Strecke (x, y, z; n Punkte). zellen = grobe Gitterzellen je Seite (≥ 8), halb = halbe
 * Breite der Straße an einer Stelle. Höhe = weich gemittelte Streckenhöhe (näher = stärker), mit dem Abstand leicht
 * abfallend; Ecken, deren Dreiecke die Straße berühren, liegen sicher darunter – bei schräger Fahrbahn unter der tieferen
 * Kante (tief = Höhe dieser Kante je Punkt).
 */
export function gelaendeBauen(x: ArrayLike<number>, y: ArrayLike<number>, z: ArrayLike<number>, n: number, zellen = 96, halb: (i: number) => number = () => 6, tief: ArrayLike<number> = z): Gelaende {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, laenge = 0, vorher = -1, halbMax = 3;
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(x[i]) || !Number.isFinite(y[i]) || !Number.isFinite(z[i])) continue;
    x0 = Math.min(x0, x[i]); x1 = Math.max(x1, x[i]); y0 = Math.min(y0, y[i]); y1 = Math.max(y1, y[i]);
    if (vorher >= 0) laenge += Math.hypot(x[i] - x[vorher], y[i] - y[vorher]);
    halbMax = Math.max(halbMax, halb(i));
    vorher = i;
  }
  if (vorher < 0) {
    const flach = new Float32Array(4);
    return { x0: -1, y0: -1, schritt: 2, nx: 1, ny: 1, z: flach, fach: 1, fein: new Map(), hoehe: () => -UNTER_STRECKE, natur: () => -UNTER_STRECKE };
  }
  // Stützpunkte für die weiche Mittelung: gleichmäßig etwa alle 10 m, höchstens 2.500
  const schrittP = Math.max(1, Math.round(n / Math.max(200, Math.min(2500, laenge / 10))));
  const px: number[] = [], py: number[] = [], pz: number[] = [];
  for (let i = 0; i < n; i += schrittP) if (Number.isFinite(x[i]) && Number.isFinite(y[i]) && Number.isFinite(z[i])) { px.push(x[i]); py.push(y[i]); pz.push(z[i]); }
  const m = px.length;
  /** weiche Mittelung: Gewicht fällt mit dem Abstand (144 m² = keine Spitze direkt an der Strecke), weit draußen flach */
  const natur = (qx: number, qy: number) => {
    let sw = 0, sz = 0, dMin2 = Infinity;
    for (let k = 0; k < m; k++) {
      const dx = px[k] - qx, dy = py[k] - qy, d2 = dx * dx + dy * dy, e = d2 + 144, w = 1 / (e * Math.sqrt(e));
      sw += w;
      sz += w * pz[k];
      if (d2 < dMin2) dMin2 = d2;
    }
    return sz / sw - 0.3 - Math.min(6.5, 0.012 * Math.sqrt(dMin2));
  };

  const zellenN = Math.max(8, Math.min(200, Math.round(zellen)));
  const breite = Math.max(x1 - x0, y1 - y0) + 2 * GELAENDE_RAND, schritt = breite / zellenN;
  const gx0 = (x0 + x1) / 2 - breite / 2, gy0 = (y0 + y1) / 2 - breite / 2, nx = zellenN, ny = zellenN;
  const nah = new Umkreis(x, y, n);

  // Welche groben Zellen liegen nahe der Strecke? (Abstand Punkt–Rechteck)
  const feinSatz = new Set<number>();
  for (let k = 0; k < n; k++) {
    if (!Number.isFinite(x[k]) || !Number.isFinite(y[k])) continue;
    const i0 = Math.floor((x[k] - FEIN_NEBEN - gx0) / schritt), i1 = Math.floor((x[k] + FEIN_NEBEN - gx0) / schritt);
    const j0 = Math.floor((y[k] - FEIN_NEBEN - gy0) / schritt), j1 = Math.floor((y[k] + FEIN_NEBEN - gy0) / schritt);
    for (let j = Math.max(0, j0); j <= Math.min(ny - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(nx - 1, i1); i++) feinSatz.add(j * nx + i);
  }
  // Feinheit: rund 11 m (kleine Grafikstufe 16 m); sehr lange Strecken etwas gröber, damit es nicht zu viele Ecken werden
  const ziel = zellenN >= 80 ? 11 : 16;
  const fach = Math.max(1, Math.min(Math.ceil(schritt / ziel), Math.floor(Math.sqrt(FEIN_ECKEN_MAX / Math.max(1, feinSatz.size)))));
  const c = schritt / fach, abstandPunkte = laenge / Math.max(1, n);

  const gz = new Float32Array((nx + 1) * (ny + 1));
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) gz[j * (nx + 1) + i] = natur(gx0 + i * schritt, gy0 + j * schritt);
  // Eine Ecke wirkt höchstens eine Zelldiagonale weit – liegt dort Straße, muss sie darunter
  const reich = c * Math.SQRT2 + halbMax + abstandPunkte + 0.5;
  const eckeFein = (qx: number, qy: number) => {
    let h = natur(qx, qy);
    nah.nah(qx, qy, reich, (k, d2) => {
      if (Math.sqrt(d2) <= c * Math.SQRT2 + halb(k) + abstandPunkte + 0.5) h = Math.min(h, tief[k] - UNTER_STRECKE);
    });
    return h;
  };
  const merk = new Map<number, number>(); // Ecken gehören zu bis zu vier Zellen
  const fein = new Map<number, Float32Array>();
  const grob = (i: number, j: number) => gz[j * (nx + 1) + i];
  const F = fach + 1, breit = nx * fach + 1;
  for (const nr of feinSatz) {
    const i = nr % nx, j = (nr - i) / nx, h = new Float32Array(F * F);
    // Rand zu einer groben Zelle: Höhen genau auf deren gerader Kante, sonst entstünde eine Lücke
    const randL = !feinSatz.has(nr - 1) || i === 0, randR = !feinSatz.has(nr + 1) || i === nx - 1, randU = !feinSatz.has(nr - nx), randO = !feinSatz.has(nr + nx);
    for (let b = 0; b < F; b++) for (let a = 0; a < F; a++) {
      const u = a / fach, v = b / fach;
      let w: number;
      if ((a === 0 && randL) || (a === fach && randR)) { const q = a ? i + 1 : i; w = grob(q, j) + (grob(q, j + 1) - grob(q, j)) * v; }
      else if ((b === 0 && randU) || (b === fach && randO)) { const q = b ? j + 1 : j; w = grob(i, q) + (grob(i + 1, q) - grob(i, q)) * u; }
      else {
        const e = (j * fach + b) * breit + i * fach + a, da = merk.get(e);
        // Ecke am Ende einer groben Kante (schräg gegenüber liegt eine grobe Zelle): deren Höhe gilt
        const ecke = (a === 0 || a === fach) && (b === 0 || b === fach);
        const grobDaneben = ecke && [[-1, -1], [0, -1], [-1, 0], [0, 0]].some(([p, q]) => {
          const ii = i + (a ? 1 : 0) + p, jj = j + (b ? 1 : 0) + q;
          return ii < 0 || jj < 0 || ii >= nx || jj >= ny || !feinSatz.has(jj * nx + ii);
        });
        w = grobDaneben ? grob(i + (a ? 1 : 0), j + (b ? 1 : 0)) : da ?? eckeFein(gx0 + (i + u) * schritt, gy0 + (j + v) * schritt);
        if (da === undefined && !grobDaneben) merk.set(e, w);
      }
      h[b * F + a] = w;
    }
    fein.set(nr, h);
  }

  // zwei Dreiecke je Zelle: (a, b, c) und (a, c, e) – wie gezeichnet
  const inZelle = (a: number, b: number, cc: number, e: number, u: number, v: number) => (u >= v ? a + (b - a) * u + (cc - b) * v : a + (cc - e) * u + (e - a) * v);
  const hoehe = (qx: number, qy: number) => {
    const fx = (qx - gx0) / schritt, fy = (qy - gy0) / schritt;
    const i = Math.max(0, Math.min(nx - 1, Math.floor(fx))), j = Math.max(0, Math.min(ny - 1, Math.floor(fy)));
    const u = Math.max(0, Math.min(1, fx - i)), v = Math.max(0, Math.min(1, fy - j)), h = fein.get(j * nx + i);
    if (!h) return inZelle(grob(i, j), grob(i + 1, j), grob(i + 1, j + 1), grob(i, j + 1), u, v);
    const a = Math.min(fach - 1, Math.floor(u * fach)), b = Math.min(fach - 1, Math.floor(v * fach));
    return inZelle(h[b * F + a], h[b * F + a + 1], h[(b + 1) * F + a + 1], h[(b + 1) * F + a], u * fach - a, v * fach - b);
  };
  return { x0: gx0, y0: gy0, schritt, nx, ny, z: gz, fach, fein, hoehe, natur };
}

/** Alle Dreiecke des Geländes ablegen: je Ecke Ort und weiche Normale */
export function gelaendeMalen(g: Gelaende, dreieck: (a: number[], na: number[], b: number[], nb: number[], c: number[], nc: number[]) => void) {
  const { nx, ny, schritt, fach, fein, z } = g, F = fach + 1, c = schritt / fach;
  const grob = (i: number, j: number) => z[Math.max(0, Math.min(ny, j)) * (nx + 1) + Math.max(0, Math.min(nx, i))];
  const eben = (dx: number, dy: number) => { const l = Math.hypot(dx, dy, 1); return [-dx / l, -dy / l, 1 / l]; };
  const normaleGrob = (i: number, j: number) => eben((grob(i + 1, j) - grob(i - 1, j)) / (2 * schritt), (grob(i, j + 1) - grob(i, j - 1)) / (2 * schritt));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const h = fein.get(j * nx + i), ox = g.x0 + i * schritt, oy = g.y0 + j * schritt;
    if (!h) {
      const p = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => ({ o: [ox + a * schritt, oy + b * schritt, grob(i + a, j + b)], n: normaleGrob(i + a, j + b) }));
      dreieck(p[0].o, p[0].n, p[1].o, p[1].n, p[2].o, p[2].n);
      dreieck(p[0].o, p[0].n, p[2].o, p[2].n, p[3].o, p[3].n);
      continue;
    }
    // Höhe über die Zellgrenze hinaus: weiche Normalen auch an den Kanten
    const bei = (a: number, b: number) => (a >= 0 && b >= 0 && a <= fach && b <= fach ? h[b * F + a] : g.hoehe(ox + a * c, oy + b * c));
    const o: number[][] = [], n: number[][] = [];
    for (let b = 0; b < F; b++) for (let a = 0; a < F; a++) {
      o.push([ox + a * c, oy + b * c, h[b * F + a]]);
      n.push(eben((bei(a + 1, b) - bei(a - 1, b)) / (2 * c), (bei(a, b + 1) - bei(a, b - 1)) / (2 * c)));
    }
    for (let b = 0; b < fach; b++) for (let a = 0; a < fach; a++) {
      const k = b * F + a;
      dreieck(o[k], n[k], o[k + 1], n[k + 1], o[k + F + 1], n[k + F + 1]);
      dreieck(o[k], n[k], o[k + F + 1], n[k + F + 1], o[k + F], n[k + F]);
    }
  }
}
