// Gelände um die Strecke (Wunsch 07.12.: „realistischer“): Statt einer flachen Platte tief unter der Strecke folgt der
// Boden den echten Höhen der Strecke (aus der Telemetrie-Datei) – zwischen den Streckenteilen weich gemittelt, weit
// draußen flach. Nichts Erfundenes: keine Berge, Bäume oder Mauern; nur der Boden, der zwischen den gemessenen Höhen liegt.
//
// Sicher unter der Fahrbahn: Jede Ecke des Gitters liegt mindestens UNTER_STRECKE Meter unter jedem Streckenpunkt in
// ihrer Nähe (bis über eine Zellbreite hinaus). Weil eine Gitterfläche zwischen ihren Ecken linear verläuft, liegt sie
// damit überall unter der Strecke – auch an Brücken, wo zwei Streckenteile übereinander liegen.

export type Gelaende = {
  /** Gitter: Ecke (i, j) bei x0 + i·schritt, y0 + j·schritt; z[j·(nx+1) + i] */
  x0: number; y0: number; schritt: number; nx: number; ny: number; z: Float32Array;
  /** Höhe an einer Stelle – genau wie gezeichnet (dieselben Dreiecke) */
  hoehe(x: number, y: number): number;
};

/** so tief liegt das Gelände mindestens unter der Strecke */
export const UNTER_STRECKE = 1.0;
/** Rand ums Gelände-Gitter (Meter) – dahinter flach bis zum Horizont */
export const GELAENDE_RAND = 1800;

/**
 * Gelände aus der Mittellinie der Strecke (x, y, z; n Punkte). zellen = Gitterzellen je Seite (≥ 8).
 * Höhe = weich gemittelte Streckenhöhe (näher = stärker), mit dem Abstand leicht abfallend, dann unter jeden nahen
 * Streckenpunkt gedrückt.
 */
export function gelaendeBauen(x: ArrayLike<number>, y: ArrayLike<number>, z: ArrayLike<number>, n: number, zellen = 96): Gelaende {
  // Stützpunkte: höchstens ~700 (gleichmäßig), sonst wird es teuer
  const schrittP = Math.max(1, Math.floor(n / 700));
  const px: number[] = [], py: number[] = [], pz: number[] = [];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, zMin = Infinity;
  for (let i = 0; i < n; i += schrittP) {
    if (!Number.isFinite(x[i]) || !Number.isFinite(y[i]) || !Number.isFinite(z[i])) continue;
    px.push(x[i]); py.push(y[i]); pz.push(z[i]);
    x0 = Math.min(x0, x[i]); x1 = Math.max(x1, x[i]); y0 = Math.min(y0, y[i]); y1 = Math.max(y1, y[i]); zMin = Math.min(zMin, z[i]);
  }
  const m = px.length;
  if (!m) {
    const flach = new Float32Array(4);
    return { x0: -1, y0: -1, schritt: 2, nx: 1, ny: 1, z: flach, hoehe: () => -UNTER_STRECKE };
  }
  const zellenN = Math.max(8, Math.min(200, Math.round(zellen)));
  const breite = Math.max(x1 - x0, y1 - y0) + 2 * GELAENDE_RAND;
  const schritt = breite / zellenN;
  const gx0 = (x0 + x1) / 2 - breite / 2, gy0 = (y0 + y1) / 2 - breite / 2;
  const nx = zellenN, ny = zellenN;
  const gz = new Float32Array((nx + 1) * (ny + 1));
  // nahe Streckenpunkte drücken das Gelände nach unten: Reichweite über eine Zellbreite hinaus
  const reich = schritt * 1.6 + 60, reich2 = reich * reich;
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const gx = gx0 + i * schritt, gy = gy0 + j * schritt;
      let sw = 0, sz = 0, dMin2 = Infinity, deckel = Infinity;
      for (let k = 0; k < m; k++) {
        const dx = px[k] - gx, dy = py[k] - gy, d2 = dx * dx + dy * dy;
        // weiche Mittelung: Gewicht fällt mit dem Abstand (400 m² = keine Spitze direkt an der Strecke)
        const w = 1 / Math.pow(d2 + 400, 1.25);
        sw += w;
        sz += w * pz[k];
        if (d2 < dMin2) dMin2 = d2;
        if (d2 < reich2) deckel = Math.min(deckel, pz[k] - UNTER_STRECKE - 0.012 * Math.sqrt(d2));
      }
      const d = Math.sqrt(dMin2);
      // leicht abfallend mit dem Abstand (bis 6 m), weit draußen flach
      let h = sz / sw - 1.2 - Math.min(6, 0.012 * d);
      if (h > deckel) h = deckel;
      gz[j * (nx + 1) + i] = h;
    }
  }
  const hoehe = (qx: number, qy: number) => {
    const fx = (qx - gx0) / schritt, fy = (qy - gy0) / schritt;
    const i = Math.max(0, Math.min(nx - 1, Math.floor(fx))), j = Math.max(0, Math.min(ny - 1, Math.floor(fy)));
    const u = Math.max(0, Math.min(1, fx - i)), v = Math.max(0, Math.min(1, fy - j));
    const a = gz[j * (nx + 1) + i], b = gz[j * (nx + 1) + i + 1], c = gz[(j + 1) * (nx + 1) + i + 1], e = gz[(j + 1) * (nx + 1) + i];
    // zwei Dreiecke je Zelle: (a, b, c) und (a, c, e) – wie gezeichnet
    return u >= v ? a + (b - a) * u + (c - b) * v : a + (c - e) * u + (e - a) * v;
  };
  return { x0: gx0, y0: gy0, schritt, nx, ny, z: gz, hoehe };
}
