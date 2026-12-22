// Oberflächen der 3D-Ansicht (Wunsch 22.12.: neues Grafik-Level): Asphalt mit einzelnen Steinchen und Rasen mit Halmen als
// kachelbare Bilder – beim ersten Öffnen selbst berechnet, keine Bilddateien, nichts von Fremden. Weit weg liest die
// Grafikkarte verkleinerte Stufen davon: Das flimmert nicht und ist billiger als das bisherige Rauschen je Bildpunkt.
//
// Dazu der Gummiabrieb: Wo in deinen Runden wirklich gefahren wurde, liegt eine dunkle Spur auf der Strecke (je Reifen),
// in Bremszonen und Kurven kräftiger. Nichts davon ist erfunden – ohne Fahrlinien bleibt der Asphalt sauber.

const VS = `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }`;

/** Asphalt 2 × 2 m, kachelbar: rot/grün = Neigung der Oberfläche, blau = Helligkeit, alpha = Höhe (tiefe Fugen dunkel) */
const FS_ASPHALT = `#version 300 es
precision highp float;
precision highp int;
uniform float uGroesse;
out vec4 farbe;
uint w2(uvec2 v) { v = v * 1664525u + 1013904223u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; return v.x ^ (v.y * 7u); }
float zufall(ivec2 p, int k) { return float(w2(uvec2(p.x + k * 733, p.y + k * 211)) >> 8u) / 16777215.0; }
// Steinchen: nächster Mittelpunkt im Gitter (n Zellen je Kachel, läuft über den Rand); x = Höhe, y = Helligkeit des Steins
vec2 steine(vec2 uv, int n, int k) {
  vec2 p = uv * float(n);
  ivec2 c = ivec2(floor(p));
  vec2 best = vec2(0.0, 0.5);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 q = c + ivec2(x, y), m = ivec2(((q.x % n) + n) % n, ((q.y % n) + n) % n);
    vec2 o = vec2(zufall(m, k), zufall(m, k + 1)) * 0.8 + 0.1;
    float r = 0.42 + 0.34 * zufall(m, k + 2);
    vec2 d = p - vec2(q) - o;
    float w = zufall(m, k + 3) * 3.14;
    d = vec2(d.x * cos(w) - d.y * sin(w), (d.x * sin(w) + d.y * cos(w)) * 1.35);
    float l = length(d) / r;
    float h = (1.0 - smoothstep(0.55, 1.0, l)) * (0.62 + 0.38 * zufall(m, k + 4));
    if (h > best.x) best = vec2(h, zufall(m, k + 5));
  }
  return best;
}
float glatt(vec2 uv, int n, int k) {
  vec2 p = uv * float(n), f = fract(p);
  ivec2 c = ivec2(floor(p));
  f = f * f * (3.0 - 2.0 * f);
  #define Z(a, b) zufall(ivec2((c.x + a) % n, (c.y + b) % n), k)
  return mix(mix(Z(0, 0), Z(1, 0), f.x), mix(Z(0, 1), Z(1, 1), f.x), f.y);
}
vec2 lage(vec2 uv) {
  uv = fract(uv);
  vec2 g = steine(uv, 110, 1), f = steine(uv, 230, 11);
  float h = max(g.x, f.x * 0.72);
  float hell = g.x > f.x * 0.72 ? g.y : f.y;
  return vec2(h, hell);
}
void main() {
  vec2 uv = gl_FragCoord.xy / uGroesse;
  float t = 1.0 / uGroesse;
  vec2 a = lage(uv), b = lage(uv + vec2(t, 0.0)), c = lage(uv + vec2(0.0, t));
  vec2 n = (vec2(a.x) - vec2(b.x, c.x)) * 0.9;
  float fleck = glatt(uv, 9, 31) * 0.5 + glatt(uv, 23, 37) * 0.3 + glatt(uv, 61, 41) * 0.2;
  float hell = 0.5 + (a.y - 0.5) * 0.34 * a.x + (fleck - 0.5) * 0.3 - 0.2 * (1.0 - a.x);
  farbe = vec4(clamp(n * 0.5 + 0.5, 0.0, 1.0), clamp(hell, 0.0, 1.0), a.x);
}`;

function textur(gl: WebGL2RenderingContext, einheitWiederholt: boolean, aniso: number): WebGLTexture {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, einheitWiederholt ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  const e = gl.getExtension("EXT_texture_filter_anisotropic");
  if (e && aniso > 1) gl.texParameteri(gl.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(aniso, gl.getParameter(e.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number));
  return t;
}

export function asphaltTextur(gl: WebGL2RenderingContext, programm: (vs: string, fs: string, attribute: string[]) => WebGLProgram, groesse: number, aniso: number): WebGLTexture {
  const p = programm(VS, FS_ASPHALT, []), t = textur(gl, true, aniso), fb = gl.createFramebuffer(), leer = gl.createVertexArray();
  gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(groesse)) + 1, gl.RGBA8, groesse, groesse);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  gl.disable(gl.SCISSOR_TEST);
  gl.viewport(0, 0, groesse, groesse);
  gl.useProgram(p);
  gl.uniform1f(gl.getUniformLocation(p, "uGroesse"), groesse);
  gl.bindVertexArray(leer);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindVertexArray(null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fb);
  gl.deleteVertexArray(leer);
  gl.deleteProgram(p);
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.generateMipmap(gl.TEXTURE_2D);
  return t;
}

/** Flecken 256 × 256, kachelbar: weiches Rauschen in vier Größen (rot 32, grün 16 mit Feinheiten, blau 8, alpha 64 Felder) */
export function fleckenTextur(gl: WebGL2RenderingContext, aniso: number): WebGLTexture {
  const G = 256, z = wuerfel(4711), aus = new Uint8Array(G * G * 4);
  const lage = (n: number) => {
    const w = Float32Array.from({ length: n * n }, () => z());
    return (x: number, y: number) => {
      const fx = (x / G) * n, fy = (y / G) * n, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v);
      const a = w[(j % n) * n + (i % n)], b = w[(j % n) * n + ((i + 1) % n)], c = w[((j + 1) % n) * n + (i % n)], d = w[((j + 1) % n) * n + ((i + 1) % n)];
      return a + (b - a) * s + (c + (d - c) * s - a - (b - a) * s) * t;
    };
  };
  const [a, b, c, d, e] = [lage(32), lage(16), lage(8), lage(64), lage(128)];
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    const o = (y * G + x) * 4;
    aus[o] = 255 * (a(x, y) * 0.7 + d(x, y) * 0.3);
    aus[o + 1] = 255 * (b(x, y) * 0.62 + a(y, x) * 0.24 + d(y, x) * 0.14);
    aus[o + 2] = 255 * c(x, y);
    aus[o + 3] = 255 * (d(x, y) * 0.55 + e(x, y) * 0.45);
  }
  const t = textur(gl, true, aniso);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, G, G, 0, gl.RGBA, gl.UNSIGNED_BYTE, aus);
  gl.generateMipmap(gl.TEXTURE_2D);
  return t;
}

/** kleiner Zufallsgenerator mit festem Start: jedes Mal derselbe Rasen */
function wuerfel(start: number): () => number {
  let s = start >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Rasen 3 × 3 m, kachelbar: tausende einzelne Halme, unten dunkel, oben hell, ein paar trockene. Farbwerte um 0,5 (= Faktor 1) */
export function rasenTextur(gl: WebGL2RenderingContext, groesse: number, aniso: number): WebGLTexture | null {
  const c = document.createElement("canvas");
  c.width = c.height = groesse;
  const g = c.getContext("2d");
  if (!g) return null;
  const z = wuerfel(20261222);
  g.fillStyle = "rgb(58,62,48)";
  g.fillRect(0, 0, groesse, groesse);
  g.lineCap = "round";
  const zahl = Math.round(groesse * groesse * 0.05), k = groesse / 1024;
  for (let i = 0; i < zahl; i++) {
    const hoch = i / zahl; // später gemalt = weiter oben = heller
    const x = z() * groesse, y = z() * groesse, w = z() * Math.PI * 2, l = (7 + z() * 15) * k;
    const hell = 62 + hoch * 74 + (z() - 0.5) * 38, trocken = z() < 0.055 ? 1 : 0, gelb = z() * 0.25;
    const r = hell * (0.94 + gelb * 0.5 + trocken * 0.5), gr = hell * (1.02 + trocken * 0.12), b = hell * (0.8 - gelb * 0.5 + trocken * 0.05);
    g.strokeStyle = `rgb(${r | 0},${gr | 0},${b | 0})`;
    g.lineWidth = (0.7 + z() * 1.1) * k + 0.25;
    const dx = Math.cos(w) * l, dy = Math.sin(w) * l, bx = (z() - 0.5) * l * 0.5, by = (z() - 0.5) * l * 0.5;
    // über den Rand laufende Halme auf der anderen Seite noch einmal
    for (const ox of x + dx > groesse || x + dx < 0 ? [0, dx > 0 ? -groesse : groesse] : [0]) {
      for (const oy of y + dy > groesse || y + dy < 0 ? [0, dy > 0 ? -groesse : groesse] : [0]) {
        g.beginPath();
        g.moveTo(x + ox, y + oy);
        g.quadraticCurveTo(x + ox + dx * 0.5 + bx, y + oy + dy * 0.5 + by, x + ox + dx, y + oy + dy);
        g.stroke();
      }
    }
  }
  const t = textur(gl, true, aniso);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
  gl.generateMipmap(gl.TEXTURE_2D);
  return t;
}

export type GummiSpur = {
  /** Abstand zur Streckenmitte je feinem Punkt (Meter, + = rechts) */
  quer: ArrayLike<number>;
  /** wie viel Gummi dort bleibt (1 = normal rollend, mehr beim Bremsen und in Kurven), ohne Angabe überall 1 */
  kraft?: ArrayLike<number>;
  /** Rutschen dort (0…1): schwarze Striche statt weicher Spur */
  strich?: ArrayLike<number>;
};

/** Halbe Spurbreite der Räder und Breite der Reifen (Meter) */
const SPUR = 0.8, REIFEN = 0.3;

/**
 * Gummi auf der Strecke als Bild: quer die Lage auf der Fahrbahn (0 = linker, 1 = rechter Rand), längs die Runde.
 * rot = weicher Abrieb, grün = Striche vom Rutschen. halbL/halbR = halbe Breite je Punkt.
 */
export function gummiBild(spuren: readonly GummiSpur[], halbL: ArrayLike<number>, halbR: ArrayLike<number>, n: number, breite: number): Uint8Array {
  const weich = new Float32Array(breite * n), hart = new Float32Array(breite * n);
  for (const s of spuren) {
    if (s.quer.length < n) continue;
    for (let i = 0; i < n; i++) {
      const q = s.quer[i];
      if (!Number.isFinite(q)) continue;
      const ganz = halbL[i] + halbR[i], proM = breite / ganz, kraft = s.kraft?.[i] ?? 1, strich = s.strich?.[i] ?? 0;
      for (const rad of [-SPUR, SPUR]) {
        const mitte = (q + rad + halbL[i]) * proM, sig = REIFEN * 0.75 * proM, von = Math.max(0, Math.floor(mitte - 3 * sig)), bis = Math.min(breite - 1, Math.ceil(mitte + 3 * sig));
        for (let x = von; x <= bis; x++) {
          const d = (x + 0.5 - mitte) / sig;
          weich[i * breite + x] += kraft * Math.exp(-0.5 * d * d);
          if (strich > 0.01) hart[i * breite + x] = Math.max(hart[i * breite + x], strich * Math.max(0, Math.min(1, (REIFEN * 0.5 * proM - Math.abs(x + 0.5 - mitte)) * 0.8 + 0.5)));
        }
      }
    }
  }
  const aus = new Uint8Array(breite * n * 2), je = Math.max(1, spuren.length);
  for (let i = 0; i < breite * n; i++) {
    // viele Runden übereinander: sättigt weich, eine einzelne bleibt zart
    aus[i * 2] = Math.round(255 * (1 - Math.exp((-weich[i] / Math.sqrt(je)) * 0.55)));
    aus[i * 2 + 1] = Math.round(255 * Math.min(1, hart[i]));
  }
  return aus;
}

export function gummiHochladen(gl: WebGL2RenderingContext, alt: WebGLTexture | null, bild: Uint8Array, breite: number, n: number, aniso: number): WebGLTexture {
  if (alt) gl.deleteTexture(alt);
  const t = textur(gl, false, aniso);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, breite, n, 0, gl.RG, gl.UNSIGNED_BYTE, bild);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.generateMipmap(gl.TEXTURE_2D);
  return t;
}
