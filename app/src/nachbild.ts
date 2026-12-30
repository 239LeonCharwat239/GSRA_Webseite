// Nachbearbeitung wie bei einer Kamera (Wunsch 22.12.: „die Grafik auf ein ganz neues Level bringen“).
//
// Die Szene zeichnet nicht mehr direkt ins Bild, sondern erst in ein Zwischenbild mit echten Helligkeiten (die Sonne ist
// dort wirklich viel heller als der Asphalt), mit Kantenglättung. Daraus entsteht das fertige Bild:
//  * Lichtschein: Bremslichter, Sonnenglanz auf dem Lack und die Sonne selbst strahlen über ihre Ränder
//  * Umgebungsschatten: Ecken, Radhäuser und die Fuge zwischen Reifen und Straße werden dunkler
//  * Bewegungsunschärfe: beim Abspielen verwischt die vorbeifliegende Strecke wie im Film – die Autos bleiben scharf,
//    ein Standbild bleibt ganz scharf
//  * filmische Farben, leichte Schärfung, Abdunklung zum Rand, feines Korn gegen Farbstufen im Himmel
// Welche Teile laufen, sagt die Qualitätsstufe (grafik.ts). Kann das Gerät solche Zwischenbilder nicht, zeichnet die Szene
// wie bisher direkt.
//
// Die Flächen wachsen nur: Großes Bild und kleine Kurvenansicht teilen sie sich, benutzt wird die Ecke unten links.

export type NachOptionen = {
  /** Lichtschein (Stufen der Verkleinerung, 0 = aus) */
  schein: number;
  /** Umgebungsschatten (Proben, 0 = aus) */
  umgebung: number;
  /** Bewegungsunschärfe */
  bewegung: boolean;
};
/** ein Bildbereich (geteilte Ansicht: zwei) in Bildpunkten, von unten gezählt */
export type NachBereich = {
  x: number; y: number; w: number; h: number;
  /** Projektion · Blick, deren Kehrmatrix und die des letzten Bildes (null = Sprung oder Standbild) */
  kehr: Float32Array; vpAlt: Float32Array | null;
  nah: number; fern: number; fov: number;
};

const VS = `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }`;

const KOPF = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uBild; uniform vec2 uTexel; uniform vec2 uGrenze;
out vec4 farbe;
vec3 lies(vec2 uv) { return texture(uBild, min(uv, uGrenze)).rgb; }
`;
// Verkleinern: 13 Proben, in der ersten Stufe helle Einzelpunkte gedämpft (kein Flimmern)
const FS_AB = `${KOPF}
uniform float uErste;
float gew(vec3 c) { return 1.0 / (1.0 + max(c.r, max(c.g, c.b)) * uErste); }
void main() {
  vec2 uv = gl_FragCoord.xy * 2.0 * uTexel, t = uTexel;
  vec3 a = lies(uv + vec2(-2.0, 2.0) * t), b = lies(uv + vec2(0.0, 2.0) * t), c = lies(uv + vec2(2.0, 2.0) * t);
  vec3 d = lies(uv + vec2(-2.0, 0.0) * t), e = lies(uv), f = lies(uv + vec2(2.0, 0.0) * t);
  vec3 g = lies(uv + vec2(-2.0, -2.0) * t), h = lies(uv + vec2(0.0, -2.0) * t), i = lies(uv + vec2(2.0, -2.0) * t);
  vec3 j = lies(uv + vec2(-1.0, 1.0) * t), k = lies(uv + vec2(1.0, 1.0) * t), l = lies(uv + vec2(-1.0, -1.0) * t), m = lies(uv + vec2(1.0, -1.0) * t);
  vec3 q0 = (j + k + l + m) * 0.25, q1 = (a + b + d + e) * 0.25, q2 = (b + c + e + f) * 0.25, q3 = (d + e + g + h) * 0.25, q4 = (e + f + h + i) * 0.25;
  float w0 = gew(q0) * 0.5, w1 = gew(q1) * 0.125, w2 = gew(q2) * 0.125, w3 = gew(q3) * 0.125, w4 = gew(q4) * 0.125;
  farbe = vec4((q0 * w0 + q1 * w1 + q2 * w2 + q3 * w3 + q4 * w4) / (w0 + w1 + w2 + w3 + w4), 1.0);
}`;
// Vergrößern: weicher 3 × 3-Filter, wird auf die nächstgrößere Stufe addiert
const FS_AUF = `${KOPF}
void main() {
  vec2 uv = gl_FragCoord.xy * 0.5 * uTexel, t = uTexel;
  vec3 s = lies(uv) * 4.0;
  s += (lies(uv + vec2(t.x, 0.0)) + lies(uv - vec2(t.x, 0.0)) + lies(uv + vec2(0.0, t.y)) + lies(uv - vec2(0.0, t.y))) * 2.0;
  s += lies(uv + t) + lies(uv - t) + lies(uv + vec2(t.x, -t.y)) + lies(uv + vec2(-t.x, t.y));
  farbe = vec4(s / 16.0, 1.0);
}`;
// Umgebungsschatten in halber Auflösung: aus der Tiefe Ort und Fläche rekonstruieren, ringsum nach Verdeckung suchen
const FS_AO = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uTiefe; uniform vec2 uTexel; uniform vec4 uBereich; uniform vec4 uProj; uniform int uProben;
out vec4 farbe;
float weite(vec2 px) {
  float d = texelFetch(uTiefe, ivec2(clamp(px, uBereich.xy, uBereich.xy + uBereich.zw - 1.0)), 0).r * 2.0 - 1.0;
  return 2.0 * uProj.z * uProj.w / (uProj.w + uProj.z - d * (uProj.w - uProj.z));
}
vec3 ort(vec2 px) {
  float z = weite(px);
  vec2 n = (px - uBereich.xy) / uBereich.zw * 2.0 - 1.0;
  return vec3(n * uProj.xy * z, z);
}
void main() {
  vec2 px = floor(gl_FragCoord.xy) * 2.0 + 1.0;
  if (px.x < uBereich.x || px.x > uBereich.x + uBereich.z || px.y < uBereich.y || px.y > uBereich.y + uBereich.w) discard;
  vec3 p = ort(px);
  if (p.z > 70.0) { farbe = vec4(1.0, p.z, 0.0, 1.0); return; }
  vec3 r = ort(px + vec2(1.0, 0.0)) - p, l = p - ort(px - vec2(1.0, 0.0)), o = ort(px + vec2(0.0, 1.0)) - p, u = p - ort(px - vec2(0.0, 1.0));
  vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(o.z) < abs(u.z) ? o : u));
  if (dot(n, p) > 0.0) n = -n;
  float R = 0.55, rp = min(R / (uProj.y * p.z) * uBereich.w * 0.5, 110.0);
  if (rp < 2.0) { farbe = vec4(1.0, p.z, 0.0, 1.0); return; }
  // sechzehn Drehungen im Feld von 4 × 4 Punkten: genau über dieses Feld mittelt das fertige Bild, so bleibt kein Punktmuster
  ivec2 feld = ivec2(gl_FragCoord.xy) & 3;
  float dreh = float(((feld.x * 4 + feld.y) * 7) & 15) / 16.0 * 6.2831853;
  float s = 0.0;
  for (int i = 0; i < 16; i++) {
    if (i >= uProben) break;
    float a = (float(i) + 0.5) / float(uProben), w = dreh + a * 6.2831853 * 3.0;
    vec3 v = ort(px + vec2(cos(w), sin(w)) * rp * a) - p;
    float vv = dot(v, v), vn = dot(v, n) - 0.012 - p.z * 0.0012;
    float f = max(R * R - vv, 0.0);
    s += f * f * f * max(vn / (vv + 0.004), 0.0);
  }
  float ao = max(0.0, 1.0 - s * 5.0 / (pow(R, 6.0) * float(uProben)) * 0.42);
  farbe = vec4(mix(ao, 1.0, smoothstep(40.0, 70.0, p.z)), p.z, 0.0, 1.0);
}`;
const FS_FERTIG = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uBild; uniform sampler2D uSchein; uniform sampler2D uAo; uniform sampler2D uTiefe;
uniform vec2 uTexel; uniform vec2 uScheinTexel; uniform vec2 uScheinGrenze; uniform vec2 uAoTexel; uniform vec4 uBereich; uniform vec4 uProj;
uniform float uMitSchein; uniform float uMitAo; uniform float uWischen; uniform mat4 uKehr; uniform mat4 uVPAlt; uniform vec2 uMass;
out vec4 farbe;
vec2 klemmen(vec2 px) { return clamp(px, uBereich.xy + 0.5, uBereich.xy + uBereich.zw - 0.5); }
vec4 lies(vec2 px) { return texture(uBild, klemmen(px) * uTexel); }
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
// Hochrechnen mit scharfem Filter (Catmull-Rom, Überschwinger an den Nachbarn begrenzt) statt weichem Verwischen
vec3 vergroessert(vec2 p) {
  vec2 m = floor(p - 0.5) + 0.5, f = p - m;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2, t = m + w2 / w12;
  float a = w12.x * w0.y, b = w0.x * w12.y, c = w12.x * w12.y, d = w3.x * w12.y, e = w12.x * w3.y;
  vec3 s = (lies(vec2(t.x, m.y - 1.0)).rgb * a + lies(vec2(m.x - 1.0, t.y)).rgb * b + lies(t).rgb * c + lies(vec2(m.x + 2.0, t.y)).rgb * d + lies(vec2(t.x, m.y + 2.0)).rgb * e) / (a + b + c + d + e);
  vec3 p1 = lies(m).rgb, p2 = lies(m + vec2(1.0, 0.0)).rgb, p3 = lies(m + vec2(0.0, 1.0)).rgb, p4 = lies(m + 1.0).rgb;
  return clamp(s, min(min(p1, p2), min(p3, p4)), max(max(p1, p2), max(p3, p4)));
}
void main() {
  // uMass: Bildpunkte des Zwischenbilds je Bildpunkt des fertigen Bildes (unter 1 = hochgerechnet)
  vec2 px = gl_FragCoord.xy * uMass;
  vec4 mitte = lies(px);
  if (uMass.x < 0.995) mitte.rgb = vergroessert(px);
  vec3 c = mitte.rgb;
  float tiefe = uWischen > 0.0 || uMitAo > 0.0 ? texelFetch(uTiefe, ivec2(px), 0).r : 1.0;
  bool verwischt = false;
  if (uWischen > 0.0 && mitte.a > 0.5) {
    // wo war dieser Punkt der Strecke im letzten Bild?
    vec2 n = (px - uBereich.xy) / uBereich.zw * 2.0 - 1.0;
    vec4 w = uKehr * vec4(n, tiefe * 2.0 - 1.0, 1.0);
    vec4 alt = uVPAlt * vec4(w.xyz / w.w, 1.0);
    if (alt.w > 0.0) {
      vec2 weg = (n - alt.xy / alt.w) * 0.5 * uBereich.zw * uWischen;
      float l = length(weg), voll = uBereich.w * 0.045;
      if (l > voll) weg *= voll / l;
      if (l > 1.2) {
        verwischt = true;
        float korn = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) - 0.5, summe = 1.0;
        for (int i = 0; i < 9; i++) {
          vec4 q = lies(px + weg * ((float(i) + korn) / 8.0 - 0.5));
          float g = smoothstep(0.4, 0.9, q.a);
          c += q.rgb * g; summe += g;
        }
        c /= summe;
      }
    }
  }
  if (!verwischt) {
    // leichte Schärfung (nur dort, wo es kein Rauschen verstärkt)
    vec3 a = lies(px + vec2(1.0, 0.0)).rgb, b = lies(px - vec2(1.0, 0.0)).rgb, d = lies(px + vec2(0.0, 1.0)).rgb, e = lies(px - vec2(0.0, 1.0)).rgb;
    vec3 kl = min(c, min(min(a, b), min(d, e))), gr = max(c, max(max(a, b), max(d, e)));
    c = clamp(c + (c * 4.0 - a - b - d - e) * 0.13, kl, gr);
  }
  if (uMitAo > 0.0) {
    float z = 2.0 * uProj.z * uProj.w / (uProj.w + uProj.z - (tiefe * 2.0 - 1.0) * (uProj.w - uProj.z));
    float s = 0.0, g = 0.0001;
    for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) {
      ivec2 q = ivec2(floor((px - 1.0) * 0.5)) + ivec2(x, y);
      vec2 t = texelFetch(uAo, q, 0).rg;
      float w = max(0.0, 1.0 - abs(t.g - z) / (0.06 + 0.02 * z));
      s += t.r * w; g += w;
    }
    c *= mix(1.0, clamp((s + 0.0001) / g, 0.0, 1.0), uMitAo);
  }
  if (uMitSchein > 0.0) c = mix(c, texture(uSchein, min(px * 0.5 * uScheinTexel, uScheinGrenze)).rgb, uMitSchein);
  // Objektiv: zum Rand etwas dunkler
  vec2 r = (px - uBereich.xy) / uBereich.zw - 0.5;
  c *= 1.0 - 0.75 * smoothstep(0.16, 0.95, dot(r, r) * 1.9);
  c = aces(c * 0.86);
  // Farben: Schatten eine Spur kühler, Lichter wärmer, etwas mehr Kontrast
  float h = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(h), c, 1.06);
  c *= mix(vec3(0.975, 0.995, 1.035), vec3(1.02, 1.0, 0.972), smoothstep(0.02, 0.7, h));
  c = pow(max(c, 0.0), vec3(1.0 / 2.2));
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.16);
  // feines Korn gegen sichtbare Farbstufen
  float k = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
  farbe = vec4(c + (k - 0.5) / 255.0, 1.0);
}`;

type Prog = { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> };
type Flaeche = { t: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number };

export class Nachbild {
  private gl: WebGL2RenderingContext;
  private ab: Prog;
  private auf: Prog;
  private ao: Prog;
  private fertigProg: Prog;
  private leer: WebGLVertexArrayObject;
  private w = 0;
  private h = 0;
  private proben = 0;
  private schlank = false;
  private maxProben: number;
  /** kann 32-Bit-Farben mit echten Helligkeiten (halb so viel Speicherverkehr wie RGBA16F – auf Grafik im Prozessor zählt das) */
  private kannSchlank: boolean;
  private ms: { fb: WebGLFramebuffer; farbe: WebGLRenderbuffer; tiefe: WebGLRenderbuffer } | null = null;
  private bild: (Flaeche & { tiefe: WebGLTexture }) | null = null;
  private stufen: Flaeche[] = [];
  private aoFl: Flaeche | null = null;

  /** null = das Gerät kann keine Zwischenbilder mit echten Helligkeiten */
  static erstellen(gl: WebGL2RenderingContext, programm: (vs: string, fs: string, attribute: string[]) => WebGLProgram): Nachbild | null {
    if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) return null;
    try {
      const n = new Nachbild(gl, programm);
      n.anlegen(64, 64, 2, true);
      return n.ganz() ? n : null;
    } catch (e) {
      console.warn("Nachbearbeitung nicht möglich:", e);
      return null;
    }
  }

  private constructor(gl: WebGL2RenderingContext, programm: (vs: string, fs: string, attribute: string[]) => WebGLProgram) {
    this.gl = gl;
    const bauen = (fs: string, namen: string[]): Prog => {
      const p = programm(VS, fs, []);
      return { p, u: Object.fromEntries(namen.map((n) => [n, gl.getUniformLocation(p, n)])) };
    };
    this.ab = bauen(FS_AB, ["uBild", "uTexel", "uGrenze", "uErste"]);
    this.auf = bauen(FS_AUF, ["uBild", "uTexel", "uGrenze"]);
    this.ao = bauen(FS_AO, ["uTiefe", "uTexel", "uBereich", "uProj", "uProben"]);
    this.fertigProg = bauen(FS_FERTIG, ["uBild", "uSchein", "uAo", "uTiefe", "uTexel", "uScheinTexel", "uScheinGrenze", "uAoTexel", "uBereich", "uProj", "uMitSchein", "uMitAo", "uWischen", "uKehr", "uVPAlt", "uMass"]);
    this.leer = gl.createVertexArray()!;
    const s = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) as Int32Array | null;
    this.maxProben = s?.length ? s[0] : 0;
    this.kannSchlank = !!gl.getExtension("EXT_color_buffer_float");
  }

  private ganz(): boolean {
    const gl = this.gl;
    let ok = !!this.bild;
    for (const fb of [this.ms?.fb, this.bild?.fb]) {
      if (!fb) continue;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      ok &&= gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return ok;
  }

  private flaeche(w: number, h: number, format: number, filter: number): Flaeche {
    const gl = this.gl, t = gl.createTexture()!, fb = gl.createFramebuffer()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, fb, w, h };
  }
  private weg(f: Flaeche | null) {
    if (!f) return;
    this.gl.deleteTexture(f.t);
    this.gl.deleteFramebuffer(f.fb);
  }

  /** Flächen mindestens so groß anlegen (wachsen in Schritten, damit die Schärfe-Regelung nicht jedes Mal neu anlegt) */
  private anlegen(w: number, h: number, proben: number, schlankGewuenscht: boolean) {
    const gl = this.gl, pr = Math.min(proben, this.maxProben), schlank = schlankGewuenscht && this.kannSchlank;
    if (this.bild && w <= this.w && h <= this.h && pr === this.proben && schlank === this.schlank) return;
    const W = Math.max(this.w, Math.ceil(w / 64) * 64), H = Math.max(this.h, Math.ceil(h / 64) * 64);
    const format = schlank ? gl.R11F_G11F_B10F : gl.RGBA16F;
    this.freigeben();
    this.schlank = schlank;
    this.w = W;
    this.h = H;
    this.proben = pr;
    const f = this.flaeche(W, H, format, gl.LINEAR), tiefe = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tiefe);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, W, H);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tiefe, 0);
    this.bild = { ...f, tiefe };
    if (pr > 1) {
      const fb = gl.createFramebuffer()!, farbe = gl.createRenderbuffer()!, t = gl.createRenderbuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.bindRenderbuffer(gl.RENDERBUFFER, farbe);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, pr, format, W, H);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, farbe);
      gl.bindRenderbuffer(gl.RENDERBUFFER, t);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, pr, gl.DEPTH_COMPONENT24, W, H);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, t);
      this.ms = { fb, farbe, tiefe: t };
    }
    let sw = W, sh = H;
    for (let i = 0; i < 6; i++) {
      sw = Math.max(1, Math.ceil(sw / 2));
      sh = Math.max(1, Math.ceil(sh / 2));
      this.stufen.push(this.flaeche(sw, sh, this.kannSchlank ? gl.R11F_G11F_B10F : gl.RGBA16F, gl.LINEAR));
    }
    this.aoFl = this.flaeche(Math.ceil(W / 2), Math.ceil(H / 2), gl.RGBA16F, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  freigeben() {
    const gl = this.gl;
    if (this.ms) {
      gl.deleteFramebuffer(this.ms.fb);
      gl.deleteRenderbuffer(this.ms.farbe);
      gl.deleteRenderbuffer(this.ms.tiefe);
      this.ms = null;
    }
    if (this.bild) gl.deleteTexture(this.bild.tiefe);
    this.weg(this.bild);
    this.weg(this.aoFl);
    for (const s of this.stufen) this.weg(s);
    this.bild = null;
    this.aoFl = null;
    this.stufen = [];
  }

  /** Zwischenbild zum Zeichnen einrichten (danach zeichnet die Szene wie gewohnt in w × h) */
  beginnen(w: number, h: number, proben: number, bewegung: boolean) {
    // Der Alphawert (Maske: Auto oder Strecke) wird nur für die Bewegungsunschärfe gebraucht
    this.anlegen(w, h, proben, !bewegung);
    this.binden();
  }
  binden() {
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, this.ms?.fb ?? this.bild!.fb);
  }

  private dreieck() {
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }
  private textur(einheit: number, t: WebGLTexture, u: WebGLUniformLocation | null) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + einheit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.uniform1i(u, einheit);
  }

  /** Zwischenbild (w × h) auflösen und das fertige Bild (aw × ah, unten links) in die Zeichenfläche schreiben */
  abschliessen(w: number, h: number, bereiche: NachBereich[], o: NachOptionen, aw = w, ah = h) {
    const gl = this.gl, b = this.bild!;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(false);
    gl.enable(gl.SCISSOR_TEST);
    if (this.ms) {
      gl.scissor(0, 0, w, h);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.ms.fb);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, b.fb);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      // die Tiefe brauchen nur Umgebungsschatten und Bewegungsunschärfe
      if (o.umgebung > 0 || (o.bewegung && bereiche.some((r) => r.vpAlt))) {
        gl.depthMask(true);
        gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
        gl.depthMask(false);
      }
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    }
    gl.bindVertexArray(this.leer);
    // Lichtschein: Stufe für Stufe verkleinern, dann wieder vergrößern und dabei aufaddieren
    const n = Math.min(o.schein, this.stufen.length);
    if (n > 0) {
      let quelle: Flaeche = b, qw = w, qh = h;
      const mass: Array<[number, number]> = [];
      gl.useProgram(this.ab.p);
      for (let i = 0; i < n; i++) {
        const s = this.stufen[i], zw = Math.max(1, Math.ceil(qw / 2)), zh = Math.max(1, Math.ceil(qh / 2));
        gl.bindFramebuffer(gl.FRAMEBUFFER, s.fb);
        gl.viewport(0, 0, zw, zh);
        gl.scissor(0, 0, zw, zh);
        this.textur(0, quelle.t, this.ab.u.uBild);
        gl.uniform2f(this.ab.u.uTexel, 1 / quelle.w, 1 / quelle.h);
        gl.uniform2f(this.ab.u.uGrenze, (qw - 0.5) / quelle.w, (qh - 0.5) / quelle.h);
        gl.uniform1f(this.ab.u.uErste, i === 0 ? 1 : 0);
        this.dreieck();
        mass.push([zw, zh]);
        quelle = s;
        qw = zw;
        qh = zh;
      }
      gl.useProgram(this.auf.p);
      gl.enable(gl.BLEND);
      // jede Stufe zu gleichen Teilen: enger Kern und weiter Schein
      gl.blendColor(0, 0, 0, 0.58);
      gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
      for (let i = n - 2; i >= 0; i--) {
        const von = this.stufen[i + 1], nach = this.stufen[i], [vw, vh] = mass[i + 1], [zw, zh] = mass[i];
        gl.bindFramebuffer(gl.FRAMEBUFFER, nach.fb);
        gl.viewport(0, 0, zw, zh);
        gl.scissor(0, 0, zw, zh);
        this.textur(0, von.t, this.auf.u.uBild);
        gl.uniform2f(this.auf.u.uTexel, 1 / von.w, 1 / von.h);
        gl.uniform2f(this.auf.u.uGrenze, (vw - 0.5) / von.w, (vh - 0.5) / von.h);
        this.dreieck();
      }
      gl.disable(gl.BLEND);
    }
    const proj = (r: NachBereich) => { const t = Math.tan(r.fov / 2); return [(t * r.w) / r.h, t, r.nah, r.fern] as const; };
    if (o.umgebung > 0) {
      const a = this.aoFl!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, a.fb);
      gl.viewport(0, 0, a.w, a.h);
      gl.useProgram(this.ao.p);
      this.textur(0, b.tiefe, this.ao.u.uTiefe);
      gl.uniform2f(this.ao.u.uTexel, 1 / b.w, 1 / b.h);
      gl.uniform1i(this.ao.u.uProben, o.umgebung);
      for (const r of bereiche) {
        gl.scissor(Math.floor(r.x / 2), Math.floor(r.y / 2), Math.ceil(r.w / 2) + 1, Math.ceil(r.h / 2) + 1);
        gl.uniform4f(this.ao.u.uBereich, r.x, r.y, r.w, r.h);
        gl.uniform4f(this.ao.u.uProj, ...proj(r));
        this.dreieck();
      }
    }
    // fertiges Bild
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const f = this.fertigProg, s0 = this.stufen[0];
    gl.useProgram(f.p);
    this.textur(0, b.t, f.u.uBild);
    this.textur(1, s0.t, f.u.uSchein);
    this.textur(2, this.aoFl!.t, f.u.uAo);
    this.textur(3, b.tiefe, f.u.uTiefe);
    gl.uniform2f(f.u.uTexel, 1 / b.w, 1 / b.h);
    gl.uniform2f(f.u.uScheinTexel, 1 / s0.w, 1 / s0.h);
    gl.uniform2f(f.u.uScheinGrenze, (Math.ceil(w / 2) - 0.5) / s0.w, (Math.ceil(h / 2) - 0.5) / s0.h);
    gl.uniform1f(f.u.uMitSchein, n > 0 ? 0.075 : 0);
    gl.uniform1f(f.u.uMitAo, o.umgebung > 0 ? 0.85 : 0);
    gl.uniform2f(f.u.uMass, w / aw, h / ah);
    for (const r of bereiche) {
      const x = Math.round((r.x * aw) / w), y = Math.round((r.y * ah) / h), b2 = Math.round(((r.x + r.w) * aw) / w) - x, h2 = Math.round(((r.y + r.h) * ah) / h) - y;
      gl.viewport(x, y, b2, h2);
      gl.scissor(x, y, b2, h2);
      gl.uniform4f(f.u.uBereich, r.x, r.y, r.w, r.h);
      gl.uniform4f(f.u.uProj, ...proj(r));
      const wischen = o.bewegung && !!r.vpAlt;
      gl.uniform1f(f.u.uWischen, wischen ? 0.5 : 0);
      if (wischen) {
        gl.uniformMatrix4fv(f.u.uKehr, false, r.kehr);
        gl.uniformMatrix4fv(f.u.uVPAlt, false, r.vpAlt!);
      }
      this.dreieck();
    }
    gl.bindVertexArray(null);
    // Texturen lösen: sonst wäre das Zwischenbild beim nächsten Zeichnen Quelle und Ziel zugleich
    for (let i = 3; i >= 0; i--) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    gl.depthMask(true);
  }
}
