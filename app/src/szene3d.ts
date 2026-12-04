// 3D-Ansicht mit WebGL (Wunsch 04.12., nach dem Vorbild großer Telemetrie-Programme):
//  * Kameras: Verfolger (hinter dem Auto), Cockpit (Fahrersicht), Von oben (dreht mit dem Auto)
//  * Bild: Einzeln (eigenes Auto kräftig, Referenz durchscheinend) oder Geteilt (zwei Bilder nebeneinander)
//  * Linien auf der Strecke: Rennlinie (je Auto) oder Gas & Bremse (grün = Gas, rot = Bremse, weiß = rollen)
//  * Strecke mit echten Höhenmetern, Randsteinen (mit Seite) und Breite, wenn ein Streckenprofil aus einer
//    Telemetrie-Datei vorliegt – sonst flach aus der Streckenkarte (Randstein-Seite geschätzt)
//  * eigene Automodelle je Fahrzeugart (automodelle.ts)
// Reines WebGL2 ohne fremde Bibliothek. Die Szene zeichnet in eine eigene, unsichtbare Leinwand; das Bild wird in die
// sichtbare 2D-Leinwand kopiert und dort mit Schrift (Kurvennummern, Namen) ergänzt. Ohne WebGL2 bleibt die bisherige
// Canvas-Ansicht (ansicht3d.ts).
import { RASTER } from "./analyse.ts";
import { bandBauen, seiteFuer } from "./ansicht3d.ts";
import { COCKPIT, HALBE_LAENGE, modellFuer, type AutoTyp } from "./automodelle.ts";
import type { Streckenprofil } from "./profil.ts";
import type { Flaeche } from "./runden.ts";
import type { Karte } from "./strecke.ts";

const FEIN = 4; // Zwischenpunkte je Rasterpunkt
const wrap = (i: number, n: number) => ((i % n) + n) % n;
const winkelDiff = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export type Abschnitt = { von: number; bis: number; seite: 1 | -1 };
export type Strecke3d = {
  /** Mitte fein (n+1 Punkte, letzter = erster), Richtung (0 = Norden, im Uhrzeigersinn), Krümmung 1/m (> 0 rechts) */
  x: Float64Array; y: Float64Array; z: Float64Array; h: Float64Array; kr: Float64Array; s: Float64Array;
  n: number; laenge: number; breite: number;
  randsteine: Abschnitt[]; neben: Abschnitt[];
  /** echte Höhen/Seiten aus einer Telemetrie-Datei */
  mitHoehe: boolean;
};
export type Pfad = { x: Float64Array; y: Float64Array };

/** Catmull-Rom durch eine geschlossene Folge (m Abschnitte, Punkt m = Punkt 0) → m·FEIN+1 Punkte */
function fein(w: ArrayLike<number>, m: number): Float64Array {
  const out = new Float64Array(m * FEIN + 1);
  const p = (i: number) => w[wrap(i, m)];
  for (let i = 0; i < m; i++) {
    for (let s = 0; s < FEIN; s++) {
      const t = s / FEIN, t2 = t * t, t3 = t2 * t;
      const a = p(i - 1), b = p(i), c = p(i + 1), d = p(i + 2);
      out[i * FEIN + s] = 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
    }
  }
  out[m * FEIN] = out[0];
  return out;
}

function fertigstellen(x: Float64Array, y: Float64Array, z: Float64Array, breite: number, mitHoehe: boolean): Omit<Strecke3d, "randsteine" | "neben"> {
  const n = x.length - 1;
  const h = new Float64Array(n + 1), s = new Float64Array(n + 1), kr = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) h[i] = Math.atan2(x[wrap(i + 1, n)] - x[wrap(i - 1, n)], y[wrap(i + 1, n)] - y[wrap(i - 1, n)]);
  for (let i = 1; i <= n; i++) s[i] = s[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]);
  const laenge = s[n] || 1, ds = laenge / n, w = Math.max(2, Math.round(6 / ds));
  for (let i = 0; i <= n; i++) kr[i] = winkelDiff(h[wrap(i - w, n)], h[wrap(i + w, n)]) / (2 * w * ds);
  return { x, y, z, h, kr, s, n, laenge, breite, mitHoehe };
}

/** Strecke aus dem Profil einer Telemetrie-Datei: echte Höhen, Breite und Randstein-Seiten */
export function streckeAusProfil(p: Streckenprofil): Strecke3d {
  const m = p.x.length - 1;
  const z = fein(p.z, m);
  const basis = fertigstellen(fein(p.x, m), fein(p.y, m), z, Math.max(7, Math.min(18, p.breite)), true);
  const ab = (f: { von: number; bis: number; seite: 1 | -1 }): Abschnitt => ({ von: Math.floor(f.von * basis.n), bis: Math.ceil(f.bis * basis.n), seite: f.seite });
  return {
    ...basis,
    randsteine: p.flaechen.filter((f) => f.art === "randstein" && f.bis >= f.von).map(ab),
    neben: p.flaechen.filter((f) => f.art === "neben" && f.bis >= f.von).map(ab),
  };
}

/** Strecke aus der Streckenkarte (ohne Höhen, Breite 12 m, Randstein-Seite aus der Kurve geschätzt) */
export function streckeAusKarte(k: Karte, flaechen: Flaeche[], spiegeln: boolean): Strecke3d {
  const m = k.x.length - 1;
  const sp = spiegeln ? -1 : 1;
  const x = fein(k.x, m).map((v) => v * sp);
  const basis = fertigstellen(x, fein(k.y, m), new Float64Array(m * FEIN + 1), 12, false);
  const band = bandBauen(k);
  const randsteine: Abschnitt[] = [], neben: Abschnitt[] = [];
  for (const f of flaechen) {
    if (!(f.bis >= f.von) || f.bis - f.von > 0.25) continue;
    const seite = (seiteFuer(band, Math.floor(f.von * band.n), Math.ceil(f.bis * band.n)) * sp) as 1 | -1;
    (f.art === "randstein" ? randsteine : neben).push({ von: Math.floor(f.von * basis.n), bis: Math.ceil(f.bis * basis.n), seite });
  }
  return { ...basis, randsteine, neben };
}

/** Echte Fahrlinie einer Runde (aus der Telemetrie-Datei, Raster x/y/z) fein auf die Strecke gelegt */
export function pfadAusLinie(linie: Float32Array, s: Strecke3d): Pfad | null {
  if (linie.length !== (RASTER + 1) * 3 || s.n !== RASTER * FEIN) return null;
  const x = new Float64Array(RASTER + 1), y = new Float64Array(RASTER + 1);
  for (let i = 0; i <= RASTER; i++) {
    x[i] = linie[i * 3];
    y[i] = linie[i * 3 + 1];
  }
  return { x: fein(x, RASTER), y: fein(y, RASTER) };
}

// ---------------------------------------------------------------- Geometrie
class Gitter {
  w: number[] = [];
  dreieck(a: number[], b: number[], c: number[], f: number[]) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (const p of [a, b, c]) this.w.push(p[0], p[1], p[2], nx, ny, nz, f[0], f[1], f[2], 0);
  }
  viereck(a: number[], b: number[], c: number[], d: number[], f: number[]) {
    this.dreieck(a, b, c, f);
    this.dreieck(a, c, d, f);
  }
  daten() {
    return new Float32Array(this.w);
  }
}

const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
const ASPHALT = [0.24, 0.25, 0.28], ASPHALT2 = [0.26, 0.27, 0.3], LINIE = [0.86, 0.86, 0.86];
const GRAS = [0.2, 0.36, 0.2], GRAS2 = [0.22, 0.4, 0.22], LAND = [0.14, 0.26, 0.15], LAND2 = [0.15, 0.28, 0.16];
const ROT = [0.86, 0.12, 0.12], WEISS = [0.93, 0.93, 0.93], SAND = [0.56, 0.43, 0.26], MAUER = [0.44, 0.47, 0.54];
const BODEN = [0.11, 0.19, 0.12];
const RAND_GRAS = 7, RAND_LAND = 45, MAUER_ABSTAND = 13;
/** Höhe neben der Strecke (relativ zur Mitte): Gras fällt leicht, das Land dahinter deutlicher ab */
const gelaende = (q: number, halb: number) => {
  const a = Math.abs(q) - halb;
  if (a <= 0) return 0;
  if (a <= RAND_GRAS) return (-0.25 * a) / RAND_GRAS;
  return -0.25 - (4.75 * Math.min(1, (a - RAND_GRAS) / (RAND_LAND - RAND_GRAS)));
};

function streckenGeometrie(s: Strecke3d): { boden: Float32Array; auflage: Float32Array } {
  const boden = new Gitter(), auflage = new Gitter();
  const halb = s.breite / 2;
  const P = (i: number, q: number, dz: number) => [s.x[i] + Math.cos(s.h[i]) * q, s.y[i] - Math.sin(s.h[i]) * q, s.z[i] + dz];
  const streifen = (g: Gitter, i: number, q0: number, q1: number, dz0: number, dz1: number, f: number[]) =>
    g.viereck(P(i, q0, dz0), P(i, q1, dz1), P(i + 1, q1, dz1), P(i + 1, q0, dz0), f);
  let zMin = Infinity, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < s.n; i++) {
    zMin = Math.min(zMin, s.z[i]);
    x0 = Math.min(x0, s.x[i]); x1 = Math.max(x1, s.x[i]); y0 = Math.min(y0, s.y[i]); y1 = Math.max(y1, s.y[i]);
    const takt10 = Math.floor(s.s[i] / 10) % 2 === 0, takt25 = Math.floor(s.s[i] / 25) % 2 === 0;
    streifen(boden, i, -halb, halb, 0, 0, takt10 ? ASPHALT : ASPHALT2);
    for (const seite of [1, -1]) {
      streifen(boden, i, seite * halb, seite * (halb + RAND_GRAS), 0, gelaende(halb + RAND_GRAS, halb), takt10 ? GRAS : GRAS2);
      streifen(boden, i, seite * (halb + RAND_GRAS), seite * (halb + RAND_LAND), gelaende(halb + RAND_GRAS, halb), gelaende(halb + RAND_LAND, halb), takt25 ? LAND : LAND2);
      streifen(auflage, i, seite * (halb - 0.38), seite * (halb - 0.22), 0.01, 0.01, LINIE);
      // Mauer, nur wo sie nicht in die Kurve hineinragt (innen bei engen Kurven weglassen)
      const innen = Math.sign(s.kr[i]) === seite, radius = 1 / Math.max(1e-6, Math.abs(s.kr[i]));
      if (!innen || radius > halb + MAUER_ABSTAND + 8) {
        const q = seite * (halb + MAUER_ABSTAND), dz = gelaende(halb + MAUER_ABSTAND, halb);
        boden.viereck(P(i, q, dz), P(i + 1, q, dz), P(i + 1, q, dz + 1.0), P(i, q, dz + 1.0), MAUER);
      }
    }
  }
  // Randsteine: rot-weiß im 2-m-Takt, vom Asphalt bis etwas ins Gras
  for (const r of s.randsteine) {
    for (let i = r.von; i < r.bis; i++) {
      const j = wrap(i, s.n);
      const f = Math.floor(s.s[j] / 2) % 2 === 0 ? ROT : WEISS;
      streifen(auflage, j, r.seite * (halb - 1.0), r.seite * (halb + 0.7), 0.03, gelaende(halb + 0.7, halb) + 0.03, f);
    }
  }
  // Stellen neben der Strecke: Sand im Gras
  for (const r of s.neben) {
    for (let i = r.von; i < r.bis; i++) {
      const j = wrap(i, s.n);
      streifen(auflage, j, r.seite * (halb + 0.4), r.seite * (halb + 5), 0.015, gelaende(halb + 5, halb) + 0.015, SAND);
    }
  }
  // Start/Ziel: Schachbrett quer über die Strecke
  const felder = Math.max(6, Math.round(s.breite / 1.2)), b = s.breite / felder;
  const vx = Math.sin(s.h[0]), vy = Math.cos(s.h[0]), rx = Math.cos(s.h[0]), ry = -Math.sin(s.h[0]);
  const Q = (a: number, q: number) => [s.x[0] + vx * a + rx * q, s.y[0] + vy * a + ry * q, s.z[0] + 0.012];
  for (let k = 0; k < felder; k++) {
    for (let r = 0; r < 2; r++) {
      const q0 = -halb + k * b, a0 = (r - 1) * b;
      auflage.viereck(Q(a0, q0), Q(a0, q0 + b), Q(a0 + b, q0 + b), Q(a0 + b, q0), (k + r) % 2 ? WEISS : [0.08, 0.08, 0.09]);
    }
  }
  // Boden bis zum Horizont
  const rand = 1500, zb = zMin - 5.5;
  boden.viereck([x0 - rand, y0 - rand, zb], [x1 + rand, y0 - rand, zb], [x1 + rand, y1 + rand, zb], [x0 - rand, y1 + rand, zb], BODEN);
  return { boden: boden.daten(), auflage: auflage.daten() };
}

export type Pedale = { g: ArrayLike<number>; b: ArrayLike<number> };
/** Farbe für Gas & Bremse: rot = Bremse (je fester, desto kräftiger), grün = Gas, hellgrau = rollen */
export function pedalFarbe(g: number, b: number): number[] {
  if (b > 0.03) return mix([0.95, 0.75, 0.75], [0.95, 0.12, 0.1], Math.min(1, b * 1.4));
  if (g > 0.05) return mix([0.85, 0.85, 0.55], [0.15, 0.85, 0.3], Math.min(1, g));
  return [0.82, 0.82, 0.85];
}

function linienGeometrie(s: Strecke3d, pfad: Pfad | null, breite: number, farbe: number[] | null, pedale: Pedale | null, hoeher: number): Float32Array {
  const g = new Gitter();
  const px = pfad?.x ?? s.x, py = pfad?.y ?? s.y;
  const richtung = (i: number) => Math.atan2(px[wrap(i + 1, s.n)] - px[wrap(i - 1, s.n)], py[wrap(i + 1, s.n)] - py[wrap(i - 1, s.n)]);
  const P = (i: number, h: number, q: number) => [px[i] + Math.cos(h) * q, py[i] - Math.sin(h) * q, s.z[i] + hoeher];
  const pedal = (i: number) => {
    if (!pedale) return farbe ?? WEISS;
    const r = i / FEIN, a = Math.floor(r), t = r - a, c = Math.min(RASTER, a + 1);
    return pedalFarbe(pedale.g[a] + (pedale.g[c] - pedale.g[a]) * t, pedale.b[a] + (pedale.b[c] - pedale.b[a]) * t);
  };
  let h0 = richtung(0);
  for (let i = 0; i < s.n; i++) {
    const h1 = richtung(i + 1);
    g.viereck(P(i, h0, -breite / 2), P(i, h0, breite / 2), P(i + 1, h1, breite / 2), P(i + 1, h1, -breite / 2), pedal(i));
    h0 = h1;
  }
  return g.daten();
}

// ---------------------------------------------------------------- Mathe (Spalten-Matrizen wie in WebGL)
type M4 = Float32Array;
function mal(a: M4, b: M4): M4 {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}
function perspektive(fov: number, seiten: number, nah: number, fern: number): M4 {
  const f = 1 / Math.tan(fov / 2), o = new Float32Array(16);
  o[0] = f / seiten; o[5] = f; o[10] = (fern + nah) / (nah - fern); o[11] = -1; o[14] = (2 * fern * nah) / (nah - fern);
  return o;
}
type V3 = [number, number, number];
const norm = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const kreuz = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function blick(auge: V3, ziel: V3, oben: V3): M4 {
  const z = norm([auge[0] - ziel[0], auge[1] - ziel[1], auge[2] - ziel[2]]);
  const x = norm(kreuz(oben, z)), y = kreuz(z, x);
  const o = new Float32Array(16);
  o[0] = x[0]; o[4] = x[1]; o[8] = x[2];
  o[1] = y[0]; o[5] = y[1]; o[9] = y[2];
  o[2] = z[0]; o[6] = z[1]; o[10] = z[2];
  o[12] = -(x[0] * auge[0] + x[1] * auge[1] + x[2] * auge[2]);
  o[13] = -(y[0] * auge[0] + y[1] * auge[1] + y[2] * auge[2]);
  o[14] = -(z[0] * auge[0] + z[1] * auge[1] + z[2] * auge[2]);
  o[15] = 1;
  return o;
}
/** Auto: verschieben, um die Hochachse drehen (Richtung), um die Querachse neigen (Steigung) */
function autoMatrix(x: number, y: number, z: number, h: number, steigung: number): M4 {
  const ch = Math.cos(h), sh = Math.sin(h), cp = Math.cos(steigung), sp = Math.sin(steigung);
  // Spalten: lokale x-, y-, z-Achse in der Welt
  return new Float32Array([ch, -sh, 0, 0, sh * cp, ch * cp, sp, 0, -sh * sp, -ch * sp, cp, 0, x, y, z, 1]);
}

// ---------------------------------------------------------------- Szene
export type Kamera3d = "verfolger" | "cockpit" | "oben";
export type Auto3d = {
  /** Raster-Stelle mit Bruchteil */
  stelle: number; farbe: string; name: string; typ: AutoTyp;
  pfad: Pfad | null; pedale: Pedale | null;
  /** seitlich versetzen (wenn ohne echte Linie zwei Autos an derselben Stelle stünden) */
  versatz?: number;
};
export type Bild3d = {
  kamera: Kamera3d;
  /** Einzeln: Kamera am Auto „folgen“, die Referenz (Index 0) durchscheinend. Geteilt: je Auto ein Bild */
  geteilt: boolean;
  folgen: number;
  linie: "keine" | "renn" | "pedale";
  marken?: Array<{ i: number; text: string; wichtig?: boolean }>;
  text?: string;
};

const VS = `#version 300 es
in vec3 aPos; in vec3 aNor; in vec4 aCol;
uniform mat4 uVP; uniform mat4 uM; uniform vec3 uFarbe;
out vec3 vNor; out vec3 vCol; out vec3 vWelt;
void main() {
  vec4 w = uM * vec4(aPos, 1.0);
  vWelt = w.xyz;
  vNor = mat3(uM) * aNor;
  vCol = mix(aCol.rgb, aCol.rgb * uFarbe, aCol.a);
  gl_Position = uVP * w;
}`;
const FS = `#version 300 es
precision highp float;
in vec3 vNor; in vec3 vCol; in vec3 vWelt;
uniform vec3 uLicht; uniform vec3 uAuge; uniform vec3 uNebel; uniform float uDichte; uniform float uAlpha; uniform float uHell;
out vec4 farbe;
void main() {
  float d = abs(dot(normalize(vNor), uLicht));
  vec3 c = vCol * (0.48 + 0.6 * d) * uHell;
  float e = length(vWelt - uAuge) * uDichte;
  farbe = vec4(mix(c, uNebel, 1.0 - exp(-e * e)), uAlpha);
}`;
const HIMMEL: V3 = [0.075, 0.1, 0.14];

type Puffer = { vao: WebGLVertexArrayObject; buf: WebGLBuffer; ecken: number };

export class Szene3d {
  readonly leinwand: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private strecke: Strecke3d | null = null;
  private boden: Puffer | null = null;
  private auflage: Puffer | null = null;
  private linien = new Map<string, Puffer>();
  private modelle = new Map<AutoTyp, Puffer>();
  private schatten: Puffer;
  verloren = false;

  static erstellen(): Szene3d | null {
    try {
      const c = document.createElement("canvas");
      const gl = c.getContext("webgl2", { antialias: true, preserveDrawingBuffer: true, alpha: false });
      return gl ? new Szene3d(c, gl) : null;
    } catch {
      return null;
    }
  }

  private constructor(c: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.leinwand = c;
    this.gl = gl;
    c.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.verloren = true; });
    const shader = (art: number, text: string) => {
      const s = gl.createShader(art)!;
      gl.shaderSource(s, text);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "Shader");
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, shader(gl.VERTEX_SHADER, VS));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, FS));
    gl.bindAttribLocation(p, 0, "aPos");
    gl.bindAttribLocation(p, 1, "aNor");
    gl.bindAttribLocation(p, 2, "aCol");
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "Programm");
    this.prog = p;
    for (const n of ["uVP", "uM", "uFarbe", "uLicht", "uAuge", "uNebel", "uDichte", "uAlpha", "uHell"]) this.u[n] = gl.getUniformLocation(p, n);
    // Schatten unter dem Auto: dunkles Rechteck
    const g = new Gitter();
    g.viereck([-1.05, -2.5, 0.03], [1.05, -2.5, 0.03], [1.05, 2.5, 0.03], [-1.05, 2.5, 0.03], [0, 0, 0]);
    this.schatten = this.hochladen(g.daten());
  }

  private freigeben(p: Puffer | null) {
    if (!p) return;
    this.gl.deleteBuffer(p.buf);
    this.gl.deleteVertexArray(p.vao);
  }

  private hochladen(daten: Float32Array, alt?: Puffer | null): Puffer {
    const gl = this.gl;
    this.freigeben(alt ?? null);
    const vao = gl.createVertexArray()!, buf = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, daten, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 40, 24);
    gl.bindVertexArray(null);
    return { vao, buf, ecken: daten.length / 10 };
  }

  /** neue Strecke (oder dieselbe: nichts zu tun) */
  streckeSetzen(s: Strecke3d) {
    if (this.strecke === s) return;
    this.strecke = s;
    const g = streckenGeometrie(s);
    this.boden = this.hochladen(g.boden, this.boden);
    this.auflage = this.hochladen(g.auflage, this.auflage);
    for (const p of this.linien.values()) this.freigeben(p);
    this.linien.clear();
  }

  /** Kennung je Objekt (Runde/Pfad) – damit gecachte Linien nur zur selben Runde passen */
  private ids = new WeakMap<object, number>();
  private naechsteId = 1;
  private id(o: object | null): number {
    if (!o) return 0;
    let i = this.ids.get(o);
    if (!i) {
      i = this.naechsteId++;
      this.ids.set(o, i);
    }
    return i;
  }

  private linie(schluessel: string, bauen: () => Float32Array): Puffer {
    let p = this.linien.get(schluessel);
    if (!p) {
      if (this.linien.size > 12) {
        for (const alt of this.linien.values()) this.freigeben(alt);
        this.linien.clear();
      }
      p = this.hochladen(bauen());
      this.linien.set(schluessel, p);
    }
    return p;
  }

  private modell(typ: AutoTyp): Puffer {
    let p = this.modelle.get(typ);
    if (!p) {
      p = this.hochladen(modellFuer(typ).daten);
      this.modelle.set(typ, p);
    }
    return p;
  }

  /** Lage eines Autos: Punkt auf seinem Pfad, Richtung, Steigung */
  lage(a: Auto3d): { x: number; y: number; z: number; h: number; steigung: number } {
    const s = this.strecke!;
    const f = ((a.stelle * FEIN) % s.n + s.n) % s.n, i = Math.floor(f), t = f - i, j = wrap(i + 1, s.n);
    const px = a.pfad?.x ?? s.x, py = a.pfad?.y ?? s.y;
    const ds = s.laenge / s.n, k = Math.max(1, Math.round(1.5 / ds));
    const h = Math.atan2(px[wrap(i + k, s.n)] - px[wrap(i - k, s.n)], py[wrap(i + k, s.n)] - py[wrap(i - k, s.n)]);
    const v = a.versatz ?? 0;
    return {
      x: px[i] + (px[j] - px[i]) * t + Math.cos(h) * v,
      y: py[i] + (py[j] - py[i]) * t - Math.sin(h) * v,
      z: s.z[i] + (s.z[j] - s.z[i]) * t,
      h,
      steigung: Math.atan2(s.z[wrap(i + k, s.n)] - s.z[wrap(i - k, s.n)], 2 * k * ds),
    };
  }

  /** Kamera für ein Auto: geglättete Blickrichtung, je nach Art */
  private kamera(a: Auto3d, art: Kamera3d): { auge: V3; ziel: V3; oben: V3; fov: number; dichte: number } {
    const s = this.strecke!, l = this.lage(a), ds = s.laenge / s.n;
    let sx = 0, sy = 0;
    for (let d = -6; d <= 12; d += 3) {
      const q = this.lage({ ...a, stelle: a.stelle + (d / ds) / FEIN });
      sx += Math.sin(q.h);
      sy += Math.cos(q.h);
    }
    const h = Math.atan2(sx, sy), vx = Math.sin(h), vy = Math.cos(h);
    if (art === "cockpit") {
      const c = COCKPIT[a.typ], rx = Math.cos(l.h), ry = -Math.sin(l.h);
      const vor = this.lage({ ...a, stelle: a.stelle + (35 / ds) / FEIN });
      return {
        auge: [l.x + Math.sin(l.h) * c.y + rx * c.x, l.y + Math.cos(l.h) * c.y + ry * c.x, l.z + c.z],
        ziel: [vor.x + rx * c.x, vor.y + ry * c.x, vor.z + c.z * 0.6], oben: [0, 0, 1], fov: (72 * Math.PI) / 180, dichte: 0.0028,
      };
    }
    if (art === "oben") {
      return { auge: [l.x - vx * 9, l.y - vy * 9, l.z + 46], ziel: [l.x + vx * 12, l.y + vy * 12, l.z], oben: [vx, vy, 0], fov: (50 * Math.PI) / 180, dichte: 0.0018 };
    }
    const hinten = 6.5 + HALBE_LAENGE[a.typ] * 1.3;
    return { auge: [l.x - vx * hinten, l.y - vy * hinten, l.z + 3.1], ziel: [l.x + vx * 8, l.y + vy * 8, l.z + 0.9], oben: [0, 0, 1], fov: (55 * Math.PI) / 180, dichte: 0.0034 };
  }

  /** Zeichnet in die sichtbare 2D-Leinwand (Größe = ihre Anzeige-Größe × Pixeldichte) */
  zeichnen(ziel: HTMLCanvasElement, autos: Auto3d[], o: Bild3d): boolean {
    const s = this.strecke;
    if (!s || this.verloren || !autos.length) return false;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const bw = Math.max(1, Math.round(ziel.clientWidth * dpr)), bh = Math.max(1, Math.round(ziel.clientHeight * dpr));
    if (ziel.width !== bw || ziel.height !== bh) { ziel.width = bw; ziel.height = bh; }
    if (this.leinwand.width !== bw || this.leinwand.height !== bh) { this.leinwand.width = bw; this.leinwand.height = bh; }
    const gl = this.gl;
    gl.useProgram(this.prog);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.SCISSOR_TEST);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(HIMMEL[0], HIMMEL[1], HIMMEL[2], 1);
    gl.viewport(0, 0, bw, bh);
    gl.scissor(0, 0, bw, bh);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const licht = norm([0.35, -0.3, 0.88]);
    gl.uniform3f(this.u.uLicht, licht[0], licht[1], licht[2]);
    gl.uniform3f(this.u.uNebel, HIMMEL[0], HIMMEL[1], HIMMEL[2]);

    // Bildbereiche: einzeln eins, geteilt zwei (nebeneinander, bei schmalem Bild übereinander)
    const bereiche: Array<{ x: number; y: number; w: number; h: number; folgen: number }> = [];
    if (o.geteilt && autos.length >= 2) {
      if (bw >= bh * 1.15) {
        const w = Math.floor(bw / 2);
        bereiche.push({ x: 0, y: 0, w: w - 1, h: bh, folgen: 0 }, { x: w + 1, y: 0, w: bw - w - 1, h: bh, folgen: 1 });
      } else {
        const h = Math.floor(bh / 2);
        bereiche.push({ x: 0, y: 0, w: bw, h: h - 1, folgen: 0 }, { x: 0, y: h + 1, w: bw, h: bh - h - 1, folgen: 1 });
      }
    } else bereiche.push({ x: 0, y: 0, w: bw, h: bh, folgen: Math.min(autos.length - 1, Math.max(0, o.folgen)) });

    const lagen = autos.map((a) => this.lage(a));
    const projektionen: Array<{ vp: M4; b: (typeof bereiche)[number] }> = [];
    for (const b of bereiche) {
      const gy = bh - b.y - b.h; // WebGL zählt von unten
      gl.viewport(b.x, gy, b.w, b.h);
      gl.scissor(b.x, gy, b.w, b.h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const k = this.kamera(autos[b.folgen], o.kamera);
      // Hochformat (Handy, geteilt übereinander): Blickwinkel so weiten, dass seitlich so viel zu sehen ist wie bei 6:5
      const seiten = b.w / b.h;
      const fov = seiten < 1.2 ? Math.min((100 * Math.PI) / 180, 2 * Math.atan((Math.tan(k.fov / 2) * 1.2) / seiten)) : k.fov;
      const vp = mal(perspektive(fov, seiten, o.kamera === "cockpit" ? 0.15 : 0.5, 3000), blick(k.auge, k.ziel, k.oben));
      projektionen.push({ vp, b });
      gl.uniformMatrix4fv(this.u.uVP, false, vp);
      gl.uniform3f(this.u.uAuge, k.auge[0], k.auge[1], k.auge[2]);
      gl.uniform1f(this.u.uDichte, k.dichte);
      const eins = autoMatrix(0, 0, 0, 0, 0);
      const flaeche = (p: Puffer, m: M4, farbe: number[] = [1, 1, 1], alpha = 1, hell = 1) => {
        gl.uniformMatrix4fv(this.u.uM, false, m);
        gl.uniform3f(this.u.uFarbe, farbe[0], farbe[1], farbe[2]);
        gl.uniform1f(this.u.uAlpha, alpha);
        gl.uniform1f(this.u.uHell, hell);
        gl.bindVertexArray(p.vao);
        gl.drawArrays(gl.TRIANGLES, 0, p.ecken);
      };
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.depthFunc(gl.LESS);
      if (this.boden) flaeche(this.boden, eins);
      // Aufgemaltes (Randsteine, Linien) ohne Flimmern über dem Asphalt
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-1, -2);
      if (this.auflage) flaeche(this.auflage, eins);
      if (o.linie !== "keine") {
        gl.polygonOffset(-2, -4);
        autos.forEach((a, k2) => {
          const eigen = k2 === b.folgen;
          // ohne echte Linie fahren beide auf der Mitte: dann nur die Linie des gezeigten Autos
          if (!eigen && !a.pfad && !autos[b.folgen].pfad) return;
          const pedal = o.linie === "pedale" && eigen && !!a.pedale;
          const farbe = farbeRgb(a.farbe);
          const schl = `${this.id(a.pfad)}|${this.id(a.pedale)}|${a.farbe}|${pedal ? "p" : "r"}|${eigen ? 1 : 0}|${k2}`;
          const p = this.linie(schl, () => linienGeometrie(s, a.pfad, eigen ? 0.55 : 0.32, farbe, pedal ? a.pedale : null, 0.04 + k2 * 0.004));
          flaeche(p, eins);
        });
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);
      // feste Autos: das gezeigte (im Cockpit nicht – da sitzt man drin); die Referenz einzeln durchscheinend
      const geist = (k2: number) => (o.geteilt ? k2 !== b.folgen : k2 === 0 && autos.length > 1);
      autos.forEach((a, k2) => {
        if (geist(k2) || (o.kamera === "cockpit" && k2 === b.folgen)) return;
        const l = lagen[k2];
        flaeche(this.modell(a.typ), autoMatrix(l.x, l.y, l.z, l.h, l.steigung), farbeRgb(a.farbe));
      });
      // Schatten und durchscheinende Autos: erst Tiefe, dann Farbe (sonst sieht man Innenflächen)
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      autos.forEach((a, k2) => {
        if (o.kamera === "cockpit" && k2 === b.folgen) return;
        const l = lagen[k2];
        flaeche(this.schatten, autoMatrix(l.x, l.y, l.z, l.h, l.steigung), [1, 1, 1], geist(k2) ? 0.18 : 0.38);
      });
      autos.forEach((a, k2) => {
        if (!geist(k2) || (o.kamera === "cockpit" && k2 === b.folgen)) return;
        const l = lagen[k2], m = autoMatrix(l.x, l.y, l.z, l.h, l.steigung), p = this.modell(a.typ);
        gl.depthMask(true);
        gl.colorMask(false, false, false, false);
        flaeche(p, m);
        gl.colorMask(true, true, true, true);
        gl.depthMask(false);
        gl.depthFunc(gl.LEQUAL);
        flaeche(p, m, farbeRgb(a.farbe), 0.4, 1.25);
        gl.depthFunc(gl.LESS);
      });
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);

    // ins sichtbare Bild kopieren und beschriften
    const c = ziel.getContext("2d");
    if (!c) return false;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.leinwand, 0, 0);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const schrift = (text: string, x: number, y: number, hinter: string, vorne = "#fff", gross = 12) => {
      c.font = `600 ${gross}px system-ui, sans-serif`;
      const w = c.measureText(text).width + 12;
      c.fillStyle = hinter;
      c.beginPath();
      c.roundRect(x - w / 2, y - gross - 6, w, gross + 8, 6);
      c.fill();
      c.fillStyle = vorne;
      c.textAlign = "center";
      c.textBaseline = "alphabetic";
      c.fillText(text, x, y - 3);
    };
    for (const { vp, b } of projektionen) {
      c.save();
      c.beginPath();
      c.rect(b.x / dpr, b.y / dpr, b.w / dpr, b.h / dpr);
      c.clip();
      const bild = (x: number, y: number, z: number) => {
        const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12], cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13], cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
        if (cw < 0.5) return null;
        return { x: (b.x + ((cx / cw + 1) / 2) * b.w) / dpr, y: (b.y + ((1 - cy / cw) / 2) * b.h) / dpr, tiefe: cw };
      };
      // Kurvennummern über der Strecke (nur nahe und vor der Kamera)
      for (const m of o.marken ?? []) {
        const i = wrap(Math.round(m.i * FEIN), s.n);
        const p = bild(s.x[i], s.y[i], s.z[i] + 5);
        if (!p || p.tiefe > 650) continue;
        schrift(m.text, p.x, p.y, m.wichtig ? "rgba(255,77,77,0.92)" : "rgba(10,14,20,0.78)", "#fff", p.tiefe < 120 ? 13 : 11);
      }
      // Namen über den Autos (das gezeigte nur von oben)
      autos.forEach((a, k2) => {
        if (k2 === b.folgen && o.kamera !== "oben") return;
        const l = lagen[k2], p = bild(l.x, l.y, l.z + (o.kamera === "oben" ? 0 : 2.4));
        if (!p || p.tiefe > 900) return;
        // von oben neben das Auto (sonst verdeckt das Schild das Auto), sonst darüber
        if (o.kamera === "oben") schrift(a.name, p.x + (k2 === 0 ? -48 : 48), p.y + 8, a.farbe, "#0a0e14", 11);
        else schrift(a.name, p.x, p.y, a.farbe, "#0a0e14", 11);
      });
      if (o.geteilt) schrift(autos[b.folgen].name, b.x / dpr + 50, b.y / dpr + 24, autos[b.folgen].farbe, "#0a0e14", 12);
      c.restore();
    }
    if (o.geteilt && bereiche.length === 2) {
      c.fillStyle = "#0a0e14";
      const b2 = bereiche[1];
      if (b2.x > 0) c.fillRect(b2.x / dpr - 1, 0, 2, bh / dpr);
      else c.fillRect(0, b2.y / dpr - 1, bw / dpr, 2);
    }
    if (o.text) schrift(o.text, bw / dpr / 2, o.geteilt ? bh / dpr - 10 : 30, "rgba(10,14,20,0.82)", "#fff", 13);
    return true;
  }
}

const farben = new Map<string, number[]>();
function farbeRgb(hex: string): number[] {
  let f = farben.get(hex);
  if (!f) {
    const m = /^#([0-9a-f]{6})$/i.exec(hex);
    const v = m ? parseInt(m[1], 16) : 0xffffff;
    f = [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
    farben.set(hex, f);
  }
  return f;
}
