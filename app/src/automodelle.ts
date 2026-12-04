// Eigene, vereinfachte Automodelle für die 3D-Ansicht (Wunsch 04.12.: „schicker als die Kästen“).
//
// Die Modelle aus iRacing sind verschlüsselt und geschützt – auslesen geht nicht und ist nicht erlaubt. Darum baut die App
// je Fahrzeugart ein eigenes Modell aus Querschnitten (wie Spanten im Bootsbau): GT-Wagen, Formelwagen, Prototyp.
// Maße in Metern, Ursprung Mitte Auto auf dem Boden; x rechts, y vorn, z oben. Ausgabe: Dreiecke mit Flächennormalen und
// Farbe; der vierte Wert ist das Material (szene3d.ts): 0 matt, 1 Lack (die Szene färbt ihn in der Farbe des Autos und
// lässt ihn glänzen), 4 Glas (spiegelt), 5 Leuchte.
// Für die Cockpit-Kamera (Wunsch 04.12.: „ins Cockpit reinsetzen“) gibt es je Art einen Innenraum mit Armaturenbrett,
// Säulen bzw. Halo und ein eigenes Lenkrad, das sich mit dem Lenkwinkel der Runde dreht.

export type AutoTyp = "gt" | "formel" | "prototyp";
export type Modell = { daten: Float32Array; ecken: number };
/** Material (siehe szene3d.ts): 0 matt, 1 Lack, 4 Glas, 5 Leuchte */
type Mat = 0 | 1 | 4 | 5;
const mat = (m: boolean | Mat): Mat => (m === true ? 1 : m === false ? 0 : m);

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
  dreieck(a: number[], b: number[], c: number[], f: Farbe, lack: boolean | Mat) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const m = mat(lack);
    for (const p of [a, b, c]) this.w.push(p[0], p[1], p[2], nx, ny, nz, f[0], f[1], f[2], m);
  }
  viereck(a: number[], b: number[], c: number[], d: number[], f: Farbe, lack: boolean | Mat) {
    this.dreieck(a, b, c, f, lack);
    this.dreieck(a, c, d, f, lack);
  }
  /** Quader von–bis */
  quader(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, f: Farbe, lack: boolean | Mat = false) {
    const p = (x: number, y: number, z: number) => [x, y, z];
    this.viereck(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), f, lack); // oben
    this.viereck(p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), p(x1, y0, z0), f, lack); // unten
    this.viereck(p(x0, y1, z0), p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), f, lack); // vorn
    this.viereck(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1), f, lack); // hinten
    this.viereck(p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), p(x1, y0, z1), f, lack); // rechts
    this.viereck(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), f, lack); // links
  }
  /** Körper aus Querschnitten (Spanten) von hinten nach vorn; cx = seitlicher Versatz (Seitenkasten) */
  spanten(s: Array<{ y: number; w: number; z0: number; z1: number; r: number }>, f: Farbe, lack: boolean | Mat, cx = 0) {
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
  // Karosserie: eingezogene Taille zwischen den Radhäusern („Coke bottle“), breite Radhäuser
  b.spanten([
    { y: -2.34, w: 0.84, z0: 0.16, z1: 0.78, r: 0.32 }, { y: -2.16, w: 0.97, z0: 0.12, z1: 0.94, r: 0.22 },
    { y: -1.62, w: 1.02, z0: 0.1, z1: 0.98, r: 0.26 }, { y: -1.1, w: 1.0, z0: 0.1, z1: 0.97, r: 0.28 },
    { y: -0.3, w: 0.93, z0: 0.1, z1: 0.9, r: 0.3 }, { y: 0.55, w: 0.95, z0: 0.1, z1: 0.84, r: 0.32 },
    { y: 1.2, w: 1.01, z0: 0.1, z1: 0.79, r: 0.34 }, { y: 1.72, w: 1.0, z0: 0.11, z1: 0.7, r: 0.36 },
    { y: 2.12, w: 0.94, z0: 0.12, z1: 0.56, r: 0.42 }, { y: 2.36, w: 0.82, z0: 0.14, z1: 0.42, r: 0.48 },
  ], LACK, true);
  // Kanzel (Glas) und Dach (Lack)
  b.spanten([
    { y: -1.2, w: 0.58, z0: 0.92, z1: 0.97, r: 0.5 }, { y: -0.75, w: 0.66, z0: 0.86, z1: 1.2, r: 0.45 },
    { y: 0.05, w: 0.69, z0: 0.84, z1: 1.24, r: 0.45 }, { y: 0.9, w: 0.74, z0: 0.8, z1: 0.9, r: 0.5 },
  ], GLAS, 4);
  b.spanten([{ y: -0.6, w: 0.5, z0: 1.18, z1: 1.255, r: 0.5 }, { y: 0.0, w: 0.53, z0: 1.2, z1: 1.272, r: 0.5 }], LACK, true);
  // Splitter, Schweller, Diffusor, Heckflügel mit Stützen, Spiegel, Lichter
  b.quader(-1.0, 1.0, 2.12, 2.48, 0.06, 0.11, KOHLE);
  b.quader(-0.9, 0.9, -2.44, -2.2, 0.06, 0.2, KOHLE);
  b.quader(-0.94, 0.94, -2.46, -2.1, 1.13, 1.18, KOHLE);
  for (const s of [-1, 1]) {
    b.quader(s * 1.0 - 0.03, s * 1.0 + 0.03, -0.95, 0.95, 0.07, 0.17, KOHLE);
    b.quader(s * 0.94 - 0.015, s * 0.94 + 0.015, -2.48, -2.06, 1.0, 1.27, KOHLE);
    b.quader(s * 0.38 - 0.03, s * 0.38 + 0.03, -2.32, -2.22, 0.9, 1.13, KOHLE);
    b.quader(s * 1.0 - 0.07, s * 1.0 + 0.07, 0.62, 0.78, 0.94, 1.03, LACK, true);
    b.quader(s * 0.62 - 0.18, s * 0.62 + 0.18, 2.2, 2.3, 0.42, 0.5, SCHEINWERFER, 5);
    b.quader(s * 0.68 - 0.19, s * 0.68 + 0.19, -2.37, -2.3, 0.66, 0.73, RUECKLICHT, 5);
    b.rad(s * 0.87, 1.45, 0.34, 0.31);
    b.rad(s * 0.87, -1.35, 0.355, 0.33);
  }
  return b.fertig();
}

/** Halo: zwei Bügel, Bogen vorn, Mittelstrebe – offen in der Mitte (vom Cockpit aus sieht man durch) */
function halo(b: Bauer) {
  for (const s of [-1, 1]) b.quader(s * 0.29 - 0.025, s * 0.29 + 0.025, -0.18, 0.46, 0.9, 0.96, KOHLE);
  b.quader(-0.29, 0.29, 0.44, 0.52, 0.9, 0.96, KOHLE);
  b.quader(-0.025, 0.025, 0.5, 0.58, 0.64, 0.94, KOHLE);
}

function formel(cockpit = false): Modell {
  const b = new Bauer();
  b.spanten([
    { y: -2.3, w: 0.14, z0: 0.14, z1: 0.4, r: 0.5 }, { y: -1.4, w: 0.3, z0: 0.08, z1: 0.58, r: 0.45 },
    { y: -0.4, w: 0.42, z0: 0.06, z1: 0.66, r: 0.4 }, { y: 0.4, w: 0.38, z0: 0.08, z1: 0.66, r: 0.4 },
    { y: 1.2, w: 0.3, z0: 0.12, z1: 0.56, r: 0.45 }, { y: 2.2, w: 0.16, z0: 0.18, z1: 0.42, r: 0.5 },
    { y: 2.82, w: 0.09, z0: 0.2, z1: 0.3, r: 0.5 },
  ], LACK, true);
  // Motorabdeckung mit Lufteinlass
  b.spanten([
    { y: -1.7, w: 0.08, z0: 0.45, z1: 0.6, r: 0.5 }, { y: -0.6, w: 0.18, z0: 0.55, z1: 0.95, r: 0.5 }, { y: -0.12, w: 0.15, z0: 0.6, z1: 1.0, r: 0.5 },
  ], LACK, true);
  for (const s of [-1, 1]) {
    // Seitenkästen mit Spiegeln
    b.spanten([
      { y: -1.6, w: 0.08, z0: 0.12, z1: 0.3, r: 0.5 }, { y: -1.2, w: 0.14, z0: 0.1, z1: 0.4, r: 0.45 },
      { y: -0.3, w: 0.22, z0: 0.08, z1: 0.52, r: 0.4 }, { y: 0.3, w: 0.18, z0: 0.1, z1: 0.45, r: 0.45 },
    ], LACK, true, s * 0.58);
    b.quader(s * 0.52 - 0.01, s * 0.52 + 0.01, 0.2, 0.26, 0.5, 0.66, KOHLE);
    b.quader(s * 0.52 - 0.09, s * 0.52 + 0.09, 0.2, 0.26, 0.66, 0.72, KOHLE);
    // Flügel-Endplatten
    b.quader(s * 1.0 - 0.012, s * 1.0 + 0.012, 2.4, 2.9, 0.08, 0.32, LACK, true);
    b.quader(s * 0.56 - 0.012, s * 0.56 + 0.012, -2.68, -2.25, 0.45, 1.0, LACK, true);
    b.rad(s * 0.8, 1.75, 0.34, 0.36);
    b.rad(s * 0.78, -1.85, 0.36, 0.42);
    // Querlenker vorn
    b.quader(Math.min(s * 0.22, s * 0.66), Math.max(s * 0.22, s * 0.66), 1.7, 1.78, 0.3, 0.33, KOHLE);
  }
  b.quader(-1.0, 1.0, 2.45, 2.85, 0.1, 0.15, KOHLE); // Frontflügel
  b.quader(-0.98, 0.98, 2.5, 2.72, 0.17, 0.2, LACK, true); // zweites Flügelblatt
  b.quader(-0.56, 0.56, -2.66, -2.3, 0.92, 0.98, KOHLE); // Heckflügel oben
  b.quader(-0.56, 0.56, -2.6, -2.36, 0.8, 0.84, KOHLE);
  halo(b);
  // Helm nur von außen (im Cockpit sitzt dort die Kamera)
  if (!cockpit) b.spanten([{ y: -0.12, w: 0.12, z0: 0.68, z1: 0.9, r: 0.6 }, { y: 0.15, w: 0.12, z0: 0.68, z1: 0.9, r: 0.6 }], [0.92, 0.92, 0.95], 1);
  else {
    // Cockpitrand innen und kleines Armaturenbrett
    for (const s of [-1, 1]) b.quader(s * 0.36 - 0.03, s * 0.36 + 0.03, -0.35, 0.6, 0.56, 0.68, KOHLE);
    b.quader(-0.3, 0.3, 0.52, 0.66, 0.5, 0.64, KOHLE);
  }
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
  ], GLAS, 4);
  // Kotflügel vorn (beim Prototyp deutlich über der Haube)
  for (const s of [-1, 1]) {
    b.spanten([{ y: 0.9, w: 0.2, z0: 0.4, z1: 0.62, r: 0.5 }, { y: 1.5, w: 0.24, z0: 0.4, z1: 0.8, r: 0.5 }, { y: 2.2, w: 0.2, z0: 0.35, z1: 0.66, r: 0.5 }], LACK, true, s * 0.74);
  }
  // Finne, Heckflügel, Lichter
  b.spanten([{ y: -2.45, w: 0.025, z0: 0.72, z1: 1.12, r: 0.2 }, { y: -0.8, w: 0.025, z0: 0.95, z1: 1.04, r: 0.2 }], LACK, true);
  b.quader(-0.96, 0.96, -2.62, -2.3, 0.98, 1.03, KOHLE);
  b.quader(-0.95, 0.95, -2.53, -2.5, 0.6, 0.64, RUECKLICHT, 5); // Leuchtband hinten
  b.quader(-0.98, 0.98, 2.3, 2.6, 0.06, 0.1, KOHLE);
  for (const s of [-1, 1]) {
    b.quader(s * 0.96 - 0.012, s * 0.96 + 0.012, -2.65, -2.25, 0.7, 1.08, LACK, true);
    b.quader(s * 0.72 - 0.16, s * 0.72 + 0.16, 2.22, 2.32, 0.5, 0.56, SCHEINWERFER, 5);
    b.quader(s * 0.95 - 0.06, s * 0.95 + 0.06, 0.5, 0.64, 0.74, 0.82, LACK, true);
    b.rad(s * 0.84, 1.55, 0.35, 0.32);
    b.rad(s * 0.84, -1.6, 0.36, 0.34);
  }
  return b.fertig();
}

// ---------------------------------------------------------------- Cockpit
// Innenraum: Karbon-Grau statt Schwarz – sonst wirken Armaturenbrett und Säulen im Bild wie schwarze Flächen
const INNEN: Farbe = [0.12, 0.122, 0.135];
const VERKLEIDUNG: Farbe = [0.22, 0.22, 0.24];
const BILDSCHIRM: Farbe = [0.08, 0.3, 0.4];

/** Geschlossenes Cockpit (GT, Prototyp): Armaturenbrett, Haube, A-Säulen, Dachrahmen, Türen, Spiegel */
function geschlossen(p: { hb: number; armZ: number; armY0: number; armY1: number; haubeY1: number; haubeZ: number; dachZ: number; dachY: number;
  saeuleX: number; fahrerX: number; kotfluegel: boolean }): Modell {
  const b = new Bauer();
  const { hb, armZ, armY0, armY1, dachZ, dachY, saeuleX, fahrerX } = p;
  // Armaturenbrett, Hutze vor dem Fahrer mit Anzeige, Mittelkonsole
  b.quader(-hb, hb, armY0, armY1, armZ - 0.34, armZ, INNEN);
  b.quader(fahrerX - 0.22, fahrerX + 0.22, armY0 - 0.04, armY0 + 0.16, armZ, armZ + 0.07, INNEN);
  b.viereck([fahrerX - 0.15, armY0 - 0.041, armZ + 0.008], [fahrerX + 0.15, armY0 - 0.041, armZ + 0.008],
    [fahrerX + 0.15, armY0 - 0.041, armZ + 0.06], [fahrerX - 0.15, armY0 - 0.041, armZ + 0.06], BILDSCHIRM, 5);
  b.quader(-0.13, 0.13, armY0 - 0.45, armY0, 0.3, armZ - 0.06, VERKLEIDUNG);
  // Haube in Lackfarbe (sichtbar über dem Armaturenbrett), Seiten hinunter
  b.viereck([-hb, armY1, armZ - 0.02], [hb, armY1, armZ - 0.02], [hb * 0.9, p.haubeY1, p.haubeZ], [-hb * 0.9, p.haubeY1, p.haubeZ], LACK, true);
  for (const s of [-1, 1]) b.viereck([s * hb, armY1, armZ - 0.02], [s * hb * 0.9, p.haubeY1, p.haubeZ], [s * hb * 0.9, p.haubeY1, 0.3], [s * hb, armY1, 0.3], LACK, true);
  if (p.kotfluegel) {
    for (const s of [-1, 1]) b.spanten([{ y: armY1 + 0.1, w: 0.2, z0: armZ - 0.2, z1: armZ - 0.02, r: 0.5 }, { y: armY1 + 0.75, w: 0.25, z0: armZ - 0.2, z1: armZ + 0.1, r: 0.5 },
      { y: p.haubeY1 - 0.1, w: 0.2, z0: p.haubeZ - 0.1, z1: p.haubeZ + 0.12, r: 0.5 }], LACK, true, s * (hb - 0.2));
  }
  // A-Säulen (innen dunkel), Dachrahmen und Himmel, B-Säulen, Türverkleidung
  for (const s of [-1, 1]) {
    const unten = (dx: number, dy: number) => [s * (saeuleX - dx), armY1 - 0.06 + dy, armZ];
    const oben = (dx: number, dy: number) => [s * (saeuleX - 0.15 - dx), dachY + dy, dachZ];
    b.viereck(unten(0, 0), unten(0.09, 0), oben(0.09, 0), oben(0, 0), INNEN, 0);
    b.viereck(unten(0, -0.05), unten(0.09, -0.05), oben(0.09, -0.05), oben(0, -0.05), INNEN, 0);
    b.viereck(unten(0.09, 0), unten(0.09, -0.05), oben(0.09, -0.05), oben(0.09, 0), VERKLEIDUNG, 0);
    b.quader(s * (hb - 0.06), s * hb, -0.95, armY1, 0.32, armZ - 0.02, VERKLEIDUNG);
    b.quader(s * (saeuleX - 0.2) - 0.04, s * (saeuleX - 0.2) + 0.04, -0.85, -0.75, armZ - 0.05, dachZ, INNEN);
    // Außenspiegel mit Spiegelglas zum Fahrer
    b.quader(s * (hb + 0.05), s * (hb + 0.2), armY1 - 0.12, armY1 + 0.04, armZ + 0.04, armZ + 0.15, LACK, true);
    b.viereck([s * (hb + 0.06), armY1 - 0.121, armZ + 0.05], [s * (hb + 0.19), armY1 - 0.121, armZ + 0.05],
      [s * (hb + 0.19), armY1 - 0.121, armZ + 0.14], [s * (hb + 0.06), armY1 - 0.121, armZ + 0.14], [0.35, 0.4, 0.48], 4);
  }
  const dh = saeuleX - 0.15;
  b.quader(-dh, dh, dachY - 0.09, dachY + 0.03, dachZ - 0.07, dachZ, INNEN);
  b.viereck([-dh, dachY - 0.09, dachZ], [dh, dachY - 0.09, dachZ], [dh, -1.3, dachZ], [-dh, -1.3, dachZ], VERKLEIDUNG, 0);
  // Innenspiegel
  b.quader(-0.13, 0.13, dachY - 0.02, dachY + 0.02, dachZ - 0.14, dachZ - 0.08, INNEN);
  b.viereck([-0.12, dachY - 0.021, dachZ - 0.135], [0.12, dachY - 0.021, dachZ - 0.135], [0.12, dachY - 0.021, dachZ - 0.085], [-0.12, dachY - 0.021, dachZ - 0.085], [0.35, 0.4, 0.48], 4);
  // Überrollkäfig: Strebe entlang der A-Säule und quer über dem Armaturenbrett
  b.quader(-hb + 0.1, hb - 0.1, armY0 + 0.1, armY0 + 0.15, armZ + 0.005, armZ + 0.04, VERKLEIDUNG);
  return b.fertig();
}

/** Lenkrad in eigenen Maßen: Ebene x–z, Mitte im Ursprung, die Fahrerseite zeigt nach −y. Oben eine gelbe Marke bzw. die
 *  Schaltlichter – daran sieht man, wie weit eingelenkt ist. */
function lenkrad(eckig: boolean, r: number): Modell {
  const b = new Bauer();
  const GRIFF: Farbe = [0.06, 0.06, 0.065];
  if (!eckig) {
    const n = 28, innen = r - 0.03, d = 0.016;
    const P = (k: number, rr: number, y: number) => [Math.cos((k / n) * 2 * Math.PI) * rr, y, Math.sin((k / n) * 2 * Math.PI) * rr];
    for (let k = 0; k < n; k++) {
      const winkel = ((k + 0.5) / n) * 360;
      const f = Math.abs(winkel - 90) < 8 ? ([0.95, 0.78, 0.1] as Farbe) : GRIFF;
      b.viereck(P(k, innen, -d), P(k, r, -d), P(k + 1, r, -d), P(k + 1, innen, -d), f, 0);
      b.viereck(P(k, innen, d), P(k + 1, innen, d), P(k + 1, r, d), P(k, r, d), f, 0);
      b.viereck(P(k, r, -d), P(k, r, d), P(k + 1, r, d), P(k + 1, r, -d), f, 0);
      b.viereck(P(k, innen, -d), P(k + 1, innen, -d), P(k + 1, innen, d), P(k, innen, d), f, 0);
    }
    // Speichen links, rechts, unten und Nabe mit Anzeige
    b.quader(-innen, -0.05, -0.012, 0.012, -0.018, 0.018, VERKLEIDUNG);
    b.quader(0.05, innen, -0.012, 0.012, -0.018, 0.018, VERKLEIDUNG);
    b.quader(-0.02, 0.02, -0.012, 0.012, -innen, -0.05, VERKLEIDUNG);
    b.quader(-0.065, 0.065, -0.02, 0.02, -0.055, 0.045, INNEN);
    b.viereck([-0.045, -0.021, -0.02], [0.045, -0.021, -0.02], [0.045, -0.021, 0.03], [-0.045, -0.021, 0.03], BILDSCHIRM, 5);
  } else {
    // Rennlenkrad: Platte mit Bildschirm, Griffe links und rechts, Schaltlichter oben, bunte Knöpfe
    const w = r * 0.78;
    b.quader(-w, w, -0.018, 0.018, -r * 0.5, r * 0.42, INNEN);
    for (const s of [-1, 1]) b.quader(Math.min(s * w, s * r * 1.08), Math.max(s * w, s * r * 1.08), -0.03, 0.03, -r * 0.62, r * 0.48, GRIFF);
    b.viereck([-r * 0.42, -0.019, -r * 0.12], [r * 0.42, -0.019, -r * 0.12], [r * 0.42, -0.019, r * 0.24], [-r * 0.42, -0.019, r * 0.24], BILDSCHIRM, 5);
    const lichter: Farbe[] = [[0.1, 0.9, 0.2], [0.1, 0.9, 0.2], [0.1, 0.9, 0.2], [1, 0.8, 0.1], [1, 0.8, 0.1], [1, 0.15, 0.1], [1, 0.15, 0.1], [0.2, 0.4, 1]];
    const breite = (r * 0.84) / lichter.length;
    lichter.forEach((f, k) => {
      const x0 = -r * 0.42 + k * breite;
      b.viereck([x0 + 0.002, -0.019, r * 0.29], [x0 + breite - 0.002, -0.019, r * 0.29], [x0 + breite - 0.002, -0.019, r * 0.36], [x0 + 0.002, -0.019, r * 0.36], f, 5);
    });
    const knoepfe: Farbe[] = [[0.9, 0.15, 0.1], [0.1, 0.5, 1], [1, 0.8, 0.1], [0.95, 0.95, 0.95]];
    knoepfe.forEach((f, k) => {
      const s = k % 2 ? 1 : -1, z = -r * 0.25 - Math.floor(k / 2) * r * 0.16;
      b.viereck([s * r * 0.5 - 0.012, -0.019, z], [s * r * 0.5 + 0.012, -0.019, z], [s * r * 0.5 + 0.012, -0.019, z + 0.024], [s * r * 0.5 - 0.012, -0.019, z + 0.024], f, 5);
    });
  }
  return b.fertig();
}

const speicher = new Map<string, Modell>();
const gemerkt = (schluessel: string, bauen: () => Modell) => {
  let m = speicher.get(schluessel);
  if (!m) speicher.set(schluessel, (m = bauen()));
  return m;
};
export function modellFuer(typ: AutoTyp): Modell {
  return gemerkt(typ, () => (typ === "formel" ? formel() : typ === "prototyp" ? prototyp() : gt()));
}

/** Innenraum für die Cockpit-Kamera (Formel: das offene Auto ohne Helm, sonst ein eigener Innenraum) */
export function innenraumFuer(typ: AutoTyp): Modell {
  return gemerkt(`innen-${typ}`, () => {
    if (typ === "formel") return formel(true);
    if (typ === "prototyp") {
      return geschlossen({ hb: 0.9, armZ: 0.74, armY0: 0.3, armY1: 0.78, haubeY1: 2.4, haubeZ: 0.4, dachZ: 1.07, dachY: 0.12, saeuleX: 0.6, fahrerX: COCKPIT.prototyp.x, kotfluegel: true });
    }
    return geschlossen({ hb: 0.93, armZ: 0.8, armY0: 0.32, armY1: 0.84, haubeY1: 2.25, haubeZ: 0.62, dachZ: 1.27, dachY: 0.1, saeuleX: 0.8, fahrerX: COCKPIT.gt.x, kotfluegel: false });
  });
}

/** Lenkrad je Art (gedreht wird es in der Szene um seine Achse) */
export function lenkradFuer(typ: AutoTyp): Modell {
  const l = LENKRAD[typ];
  return gemerkt(`lenkrad-${typ}`, () => lenkrad(l.eckig, l.r));
}

/** Halbe Länge (für Abstand der Kamera und Schatten) */
export const HALBE_LAENGE: Record<AutoTyp, number> = { gt: 2.35, formel: 2.85, prototyp: 2.55 };
/** Augenhöhe im Cockpit und Sitz seitlich (Linkslenker-Sitz bei GT) */
export const COCKPIT: Record<AutoTyp, { z: number; x: number; y: number }> = {
  gt: { z: 1.08, x: -0.34, y: -0.25 }, formel: { z: 0.88, x: 0, y: 0.05 }, prototyp: { z: 0.98, x: -0.2, y: -0.15 },
};
/** Lenkrad: Mitte (Auto-Maße), Halbmesser, Neigung zum Fahrer (Bogenmaß), Form */
export const LENKRAD: Record<AutoTyp, { x: number; y: number; z: number; r: number; neigung: number; eckig: boolean }> = {
  gt: { x: -0.34, y: 0.2, z: 0.82, r: 0.18, neigung: 0.38, eckig: false },
  formel: { x: 0, y: 0.42, z: 0.7, r: 0.135, neigung: 0.3, eckig: true },
  prototyp: { x: -0.2, y: 0.22, z: 0.76, r: 0.15, neigung: 0.32, eckig: true },
};
