// Eigene, vereinfachte Automodelle für die 3D-Ansicht (Wunsch 04.12.: „schicker als die Kästen“).
//
// Die Modelle aus iRacing sind verschlüsselt und geschützt – auslesen geht nicht und ist nicht erlaubt. Darum baut die App
// je Fahrzeugart ein eigenes Modell aus Querschnitten (wie Spanten im Bootsbau): GT-Wagen, Formelwagen, Prototyp.
// Maße in Metern, Ursprung Mitte Auto auf dem Boden; x rechts, y vorn, z oben. Ausgabe: Dreiecke mit Flächennormalen und
// Farbe (rgba: a = 1 heißt „Lackfarbe“, die Szene färbt diese Teile in der Farbe des Autos).

export type AutoTyp = "gt" | "formel" | "prototyp";
export type Modell = { daten: Float32Array; ecken: number };

/** Fahrzeugart aus dem Namen (iRacing CarScreenName); unbekannt = GT */
export function autoTyp(name: string | null | undefined): AutoTyp {
  const n = (name ?? "").toLowerCase();
  if (/(formula|formel|\bf[1-4]\b|fr2\.0|fr3\.5|super formula|sf2[0-9]|dallara (f3|ir|dw)|\bir-?(18|01|05)\b|indy|skip barber|pro mazda|usf ?2000|star mazda|lotus (49|79)|williams fw|mclaren mp4|mercedes-amg w1[0-9]|\bvee\b)/.test(n)) return "formel";
  if (/(lmp|lmdh|\bgtp\b|hypercar|\bdpi\b|ligier js|radical|v-series\.r|arx-0|m hybrid|\b963\b|\b499p\b|p217|p320|riley|r18|\b919\b|ts0[0-9]0)/.test(n)) return "prototyp";
  return "gt";
}

type Farbe = [number, number, number];
const LACK: Farbe = [1, 1, 1];
const KOHLE: Farbe = [0.13, 0.13, 0.15];
const GLAS: Farbe = [0.07, 0.09, 0.12];
const REIFEN: Farbe = [0.06, 0.06, 0.07];
const FELGE: Farbe = [0.55, 0.57, 0.62];
const SCHEINWERFER: Farbe = [1, 0.96, 0.82];
const RUECKLICHT: Farbe = [0.95, 0.12, 0.1];

class Bauer {
  private w: number[] = [];
  dreieck(a: number[], b: number[], c: number[], f: Farbe, lack: boolean) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (const p of [a, b, c]) this.w.push(p[0], p[1], p[2], nx, ny, nz, f[0], f[1], f[2], lack ? 1 : 0);
  }
  viereck(a: number[], b: number[], c: number[], d: number[], f: Farbe, lack: boolean) {
    this.dreieck(a, b, c, f, lack);
    this.dreieck(a, c, d, f, lack);
  }
  /** Quader von–bis */
  quader(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, f: Farbe, lack = false) {
    const p = (x: number, y: number, z: number) => [x, y, z];
    this.viereck(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), f, lack); // oben
    this.viereck(p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), p(x1, y0, z0), f, lack); // unten
    this.viereck(p(x0, y1, z0), p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), f, lack); // vorn
    this.viereck(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1), f, lack); // hinten
    this.viereck(p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), p(x1, y0, z1), f, lack); // rechts
    this.viereck(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), f, lack); // links
  }
  /** Körper aus Querschnitten (Spanten) von hinten nach vorn; cx = seitlicher Versatz (Seitenkasten) */
  spanten(s: Array<{ y: number; w: number; z0: number; z1: number; r: number }>, f: Farbe, lack: boolean, cx = 0) {
    const ring = (q: (typeof s)[number]) => {
      const h = q.z1 - q.z0, c = Math.min(0.9, q.r);
      return [
        [-q.w * (1 - c * 0.5), q.y, q.z0], [-q.w, q.y, q.z0 + h * 0.3], [-q.w, q.y, q.z1 - h * c * 0.6], [-q.w * (1 - c), q.y, q.z1],
        [q.w * (1 - c), q.y, q.z1], [q.w, q.y, q.z1 - h * c * 0.6], [q.w, q.y, q.z0 + h * 0.3], [q.w * (1 - c * 0.5), q.y, q.z0],
      ].map((p) => [p[0] + cx, p[1], p[2]]);
    };
    const ringe = s.map(ring);
    for (let k = 0; k + 1 < ringe.length; k++) {
      const a = ringe[k], b = ringe[k + 1];
      for (let i = 0; i < 8; i++) {
        const j = (i + 1) % 8;
        this.viereck(a[i], a[j], b[j], b[i], f, lack);
      }
    }
    // Deckel hinten und vorn
    const deckel = (r: number[][], umdrehen: boolean) => {
      for (let i = 1; i + 1 < 8; i++) (umdrehen ? this.dreieck(r[0], r[i + 1], r[i], f, lack) : this.dreieck(r[0], r[i], r[i + 1], f, lack));
    };
    deckel(ringe[0], false);
    deckel(ringe[ringe.length - 1], true);
  }
  /** Rad: Zylinder um die x-Achse, außen eine helle Felge */
  rad(x: number, y: number, r: number, breite: number) {
    const n = 14, innen = x - (Math.sign(x) * breite) / 2, aussen = x + (Math.sign(x) * breite) / 2;
    const p = (xx: number, k: number, rr = r) => [xx, y + Math.cos((k / n) * 2 * Math.PI) * rr, r + Math.sin((k / n) * 2 * Math.PI) * rr];
    for (let k = 0; k < n; k++) {
      this.viereck(p(innen, k), p(innen, k + 1), p(aussen, k + 1), p(aussen, k), REIFEN, false);
      const m = [aussen + Math.sign(x) * 0.005, y, r];
      this.dreieck(m, p(aussen + Math.sign(x) * 0.005, k, r * 0.62), p(aussen + Math.sign(x) * 0.005, k + 1, r * 0.62), FELGE, false);
      this.viereck(p(aussen, k, r * 0.62), p(aussen, k + 1, r * 0.62), p(aussen, k + 1), p(aussen, k), REIFEN, false);
    }
  }
  fertig(): Modell {
    return { daten: new Float32Array(this.w), ecken: this.w.length / 10 };
  }
}

function gt(): Modell {
  const b = new Bauer();
  b.spanten([
    { y: -2.3, w: 0.86, z0: 0.14, z1: 0.8, r: 0.3 }, { y: -2.1, w: 0.98, z0: 0.11, z1: 0.94, r: 0.22 },
    { y: -1.25, w: 1.0, z0: 0.1, z1: 0.98, r: 0.28 }, { y: -0.2, w: 0.96, z0: 0.1, z1: 0.9, r: 0.3 },
    { y: 1.1, w: 1.0, z0: 0.1, z1: 0.8, r: 0.32 }, { y: 1.9, w: 0.97, z0: 0.11, z1: 0.66, r: 0.36 },
    { y: 2.32, w: 0.86, z0: 0.13, z1: 0.46, r: 0.45 },
  ], LACK, true);
  // Kanzel (Glas) und Dach (Lack)
  b.spanten([
    { y: -1.15, w: 0.6, z0: 0.9, z1: 0.96, r: 0.5 }, { y: -0.7, w: 0.66, z0: 0.86, z1: 1.2, r: 0.45 },
    { y: 0.1, w: 0.68, z0: 0.86, z1: 1.24, r: 0.45 }, { y: 0.85, w: 0.72, z0: 0.8, z1: 0.92, r: 0.5 },
  ], GLAS, false);
  b.spanten([{ y: -0.55, w: 0.5, z0: 1.18, z1: 1.255, r: 0.5 }, { y: 0.02, w: 0.52, z0: 1.2, z1: 1.27, r: 0.5 }], LACK, true);
  // Splitter, Heckflügel mit Stützen, Lichter
  b.quader(-0.98, 0.98, 2.15, 2.45, 0.07, 0.12, KOHLE);
  b.quader(-0.92, 0.92, -2.42, -2.08, 1.13, 1.18, KOHLE);
  for (const s of [-1, 1]) {
    b.quader(s * 0.92 - 0.015, s * 0.92 + 0.015, -2.45, -2.05, 1.0, 1.26, KOHLE);
    b.quader(s * 0.38 - 0.03, s * 0.38 + 0.03, -2.3, -2.2, 0.9, 1.13, KOHLE);
    b.quader(s * 0.62 - 0.17, s * 0.62 + 0.17, 2.22, 2.3, 0.4, 0.5, SCHEINWERFER);
    b.quader(s * 0.68 - 0.18, s * 0.68 + 0.18, -2.33, -2.28, 0.66, 0.74, RUECKLICHT);
    b.rad(s * 0.86, 1.45, 0.34, 0.3);
    b.rad(s * 0.86, -1.35, 0.35, 0.32);
  }
  return b.fertig();
}

function formel(): Modell {
  const b = new Bauer();
  b.spanten([
    { y: -2.3, w: 0.14, z0: 0.14, z1: 0.4, r: 0.5 }, { y: -1.4, w: 0.3, z0: 0.08, z1: 0.58, r: 0.45 },
    { y: -0.4, w: 0.42, z0: 0.06, z1: 0.66, r: 0.4 }, { y: 0.4, w: 0.38, z0: 0.08, z1: 0.66, r: 0.4 },
    { y: 1.2, w: 0.3, z0: 0.12, z1: 0.56, r: 0.45 }, { y: 2.2, w: 0.16, z0: 0.18, z1: 0.42, r: 0.5 },
    { y: 2.82, w: 0.09, z0: 0.2, z1: 0.3, r: 0.5 },
  ], LACK, true);
  // Motorabdeckung mit Lufteinlass
  b.spanten([
    { y: -1.7, w: 0.08, z0: 0.45, z1: 0.6, r: 0.5 }, { y: -0.6, w: 0.18, z0: 0.55, z1: 0.95, r: 0.5 }, { y: -0.05, w: 0.15, z0: 0.6, z1: 1.0, r: 0.5 },
  ], LACK, true);
  for (const s of [-1, 1]) {
    // Seitenkästen
    b.spanten([
      { y: -1.6, w: 0.08, z0: 0.12, z1: 0.3, r: 0.5 }, { y: -1.2, w: 0.14, z0: 0.1, z1: 0.4, r: 0.45 },
      { y: -0.3, w: 0.22, z0: 0.08, z1: 0.52, r: 0.4 }, { y: 0.3, w: 0.18, z0: 0.1, z1: 0.45, r: 0.45 },
    ], LACK, true, s * 0.58);
    // Flügel-Endplatten
    b.quader(s * 1.0 - 0.012, s * 1.0 + 0.012, 2.4, 2.9, 0.08, 0.32, LACK, true);
    b.quader(s * 0.56 - 0.012, s * 0.56 + 0.012, -2.68, -2.25, 0.45, 1.0, LACK, true);
    b.rad(s * 0.8, 1.75, 0.34, 0.36);
    b.rad(s * 0.78, -1.85, 0.36, 0.42);
  }
  b.quader(-1.0, 1.0, 2.45, 2.85, 0.1, 0.15, KOHLE); // Frontflügel
  b.quader(-0.56, 0.56, -2.66, -2.3, 0.92, 0.98, KOHLE); // Heckflügel oben
  b.quader(-0.56, 0.56, -2.6, -2.36, 0.8, 0.84, KOHLE);
  // Halo und Helm
  b.quader(-0.3, 0.3, -0.15, 0.55, 0.92, 0.97, KOHLE);
  b.quader(-0.03, 0.03, 0.5, 0.58, 0.66, 0.95, KOHLE);
  b.spanten([{ y: -0.12, w: 0.12, z0: 0.68, z1: 0.9, r: 0.6 }, { y: 0.15, w: 0.12, z0: 0.68, z1: 0.9, r: 0.6 }], [0.92, 0.92, 0.95], false);
  return b.fertig();
}

function prototyp(): Modell {
  const b = new Bauer();
  b.spanten([
    { y: -2.5, w: 0.95, z0: 0.12, z1: 0.72, r: 0.3 }, { y: -1.5, w: 1.0, z0: 0.08, z1: 0.82, r: 0.3 },
    { y: -0.6, w: 0.95, z0: 0.08, z1: 0.66, r: 0.35 }, { y: 0.4, w: 0.92, z0: 0.08, z1: 0.62, r: 0.35 },
    { y: 1.2, w: 1.0, z0: 0.08, z1: 0.72, r: 0.3 }, { y: 2.0, w: 1.0, z0: 0.08, z1: 0.62, r: 0.35 },
    { y: 2.5, w: 0.9, z0: 0.1, z1: 0.3, r: 0.5 },
  ], LACK, true);
  b.spanten([
    { y: -1.8, w: 0.2, z0: 0.7, z1: 0.8, r: 0.5 }, { y: -1.2, w: 0.36, z0: 0.64, z1: 0.96, r: 0.5 },
    { y: -0.4, w: 0.5, z0: 0.6, z1: 1.08, r: 0.5 }, { y: 0.4, w: 0.48, z0: 0.6, z1: 1.0, r: 0.5 }, { y: 1.0, w: 0.3, z0: 0.6, z1: 0.68, r: 0.5 },
  ], GLAS, false);
  // Finne, Heckflügel, Lichter
  b.spanten([{ y: -2.45, w: 0.025, z0: 0.72, z1: 1.12, r: 0.2 }, { y: -0.8, w: 0.025, z0: 0.95, z1: 1.04, r: 0.2 }], LACK, true);
  b.quader(-0.96, 0.96, -2.62, -2.3, 0.98, 1.03, KOHLE);
  b.quader(-0.95, 0.95, -2.53, -2.5, 0.6, 0.64, RUECKLICHT); // Leuchtband hinten
  for (const s of [-1, 1]) {
    b.quader(s * 0.96 - 0.012, s * 0.96 + 0.012, -2.65, -2.25, 0.7, 1.08, LACK, true);
    b.quader(s * 0.7 - 0.2, s * 0.7 + 0.2, 2.2, 2.32, 0.42, 0.5, SCHEINWERFER);
    b.rad(s * 0.84, 1.55, 0.35, 0.32);
    b.rad(s * 0.84, -1.6, 0.36, 0.34);
  }
  return b.fertig();
}

const speicher = new Map<AutoTyp, Modell>();
export function modellFuer(typ: AutoTyp): Modell {
  let m = speicher.get(typ);
  if (!m) {
    m = typ === "formel" ? formel() : typ === "prototyp" ? prototyp() : gt();
    speicher.set(typ, m);
  }
  return m;
}

/** Halbe Länge (für Abstand der Kamera und Schatten) */
export const HALBE_LAENGE: Record<AutoTyp, number> = { gt: 2.35, formel: 2.85, prototyp: 2.55 };
/** Augenhöhe im Cockpit und Sitz seitlich (Linkslenker-Sitz bei GT) */
export const COCKPIT: Record<AutoTyp, { z: number; x: number; y: number }> = {
  gt: { z: 1.08, x: -0.34, y: -0.25 }, formel: { z: 0.88, x: 0, y: 0.05 }, prototyp: { z: 0.98, x: -0.2, y: -0.15 },
};
