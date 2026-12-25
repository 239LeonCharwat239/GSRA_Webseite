// Himmel als Rundum-Bild (Wunsch 22.12.: „die Grafik auf ein ganz neues Level bringen“).
//
// Echte Haufenwolken mit Volumen (Strahl durch die Wolkenschicht, Licht der Sonne darin, dunklere Unterseiten) wären in
// jedem Bild viel zu teuer. Sonne und Wolken stehen hier aber still – darum rechnet die Szene den Himmel EINMAL in ein
// Rundum-Bild, stückweise nebenher (kein Ruckeln beim Öffnen), und liest danach nur noch daraus. Dasselbe Bild spiegelt
// sich im Lack und in den Scheiben (verkleinerte Stufen = weiche Spiegelung auf rauem Metall) und färbt den Dunst am
// Horizont. Bis es fertig ist, steht ein schlichter Himmel ohne Wolken darin.
//
// Lage im Bild: quer die Himmelsrichtung, hoch die Höhe über dem Horizont (gedehnt: unten feiner).

/** Richtung ↔ Lage im Rundum-Bild; wird auch vom Bildpunkt-Rechner der Szene benutzt */
export const PANO_GLSL = `
vec2 panoUv(vec3 d) {
  float hoch = asin(clamp(d.z, 0.0, 1.0)) / 1.5707963;
  return vec2(atan(d.x, d.y) / 6.2831853 + 0.5, sqrt(hoch));
}`;

const VS_VOLL = `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }`;

const FS_PANO = (licht: string) => `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uGroesse; uniform vec3 uSonne; uniform int uSchritte; uniform float uDecke; uniform vec3 uSonnenLicht;
out vec4 farbe;
${licht}
uint wuerfeln(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x;
  return v.x ^ v.y;
}
float z3(ivec3 p) { return float(wuerfeln(uvec3(p + 4096)) >> 8u) / 16777215.0; }
float r3(vec3 p) {
  ivec3 i = ivec3(floor(p));
  vec3 f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(
    mix(mix(z3(i), z3(i + ivec3(1, 0, 0)), f.x), mix(z3(i + ivec3(0, 1, 0)), z3(i + ivec3(1, 1, 0)), f.x), f.y),
    mix(mix(z3(i + ivec3(0, 0, 1)), z3(i + ivec3(1, 0, 1)), f.x), mix(z3(i + ivec3(0, 1, 1)), z3(i + ivec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p, int n) {
  float s = 0.0, a = 0.5, g = 0.0;
  for (int i = 0; i < n; i++) { s += a * r3(p); g += a; p = p * 2.03 + vec3(17.1, 9.2, 5.3); a *= 0.5; }
  return s / g;
}
// Wolkenschicht 1,1 bis 2,3 km hoch (Maße in km)
const float UNTEN = 1.1, OBEN = 2.3;
float dichte(vec3 p, bool grob) {
  float h = (p.z - UNTEN) / (OBEN - UNTEN);
  if (h <= 0.0 || h >= 1.0) return 0.0;
  // wo Wolken stehen: Gruppen mit viel blauem Himmel dazwischen
  float feld = fbm(vec3(p.xy * 0.2 + 3.7, 1.5), 3) * 0.6 + r3(vec3(p.xy * 0.62, 8.0)) * 0.4;
  // uDecke: 0 = Haufenwolken wie bisher, −1 fast wolkenlos, +1 geschlossen (Himmel der Simulation)
  float ab = 0.5 - (uDecke > 0.0 ? 0.5 : 0.14) * uDecke;
  float decke = smoothstep(ab, ab + 0.28, feld);
  if (decke <= 0.0) return 0.0;
  // unten flach, oben quellend – kräftige Wolken wachsen höher
  float form = smoothstep(0.0, 0.07, h) * (1.0 - smoothstep(0.25 + 0.6 * decke, 0.45 + 0.6 * decke, h));
  // Rauschen mit mehr Hub: quellende Ballen, an den Rändern ausgefranst
  float ball = clamp((fbm(p * vec3(1.7, 1.7, 2.1), grob ? 3 : 4) - 0.5) * 2.1 + 0.5, 0.0, 1.0);
  float d = decke * form * 1.15 - (1.0 - ball) * 0.62;
  if (d <= 0.0) return 0.0;
  if (!grob) d -= clamp((0.62 - fbm(p * 9.0 + ball, 4)) * 2.0, 0.0, 1.0) * 0.34 * (1.0 - smoothstep(0.0, 0.42, d) * 0.75);
  return max(d, 0.0) * 2.3;
}
float phase(float c, float g) { return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5) * 0.25; }
void main() {
  vec2 uv = gl_FragCoord.xy / uGroesse;
  float w = (uv.x - 0.5) * 6.2831853, hoch = uv.y * uv.y * 1.5707963;
  vec3 d = vec3(sin(w) * cos(hoch), cos(w) * cos(hoch), sin(hoch));
  vec3 c = himmelFarbe(d, uSonne);
  float cs = dot(d, uSonne);
  // Federwolken weit oben: dünne, gezogene Schleier
  {
    vec2 q = d.xy / (d.z + 0.16);
    float f = fbm(vec3(q.x * 0.9 + q.y * 0.35, q.y * 3.4 - q.x * 0.5, 4.0) + fbm(vec3(q * 1.3, 2.0), 3) * 1.6, 5);
    float schleier = smoothstep(0.5, 0.85, f) * smoothstep(0.03, 0.3, d.z) * 0.42;
    c = mix(c, vec3(0.93, 0.95, 1.0) * (0.92 + 0.5 * pow(max(cs, 0.0), 6.0)), schleier);
  }
  if (uSchritte > 0 && d.z > 0.012) {
    // Weg durch die Schicht; die Erdkrümmung lässt Wolken am Horizont nicht endlos dicht werden
    float zz = d.z + 0.018;
    float t0 = UNTEN / zz, t1 = OBEN / zz;
    float ds = min((t1 - t0), 9.0) / float(uSchritte);
    float t = t0 + ds * (float(wuerfeln(uvec3(uvec2(gl_FragCoord.xy), 7u)) >> 8u) / 16777215.0);
    float durch = 1.0;
    vec3 licht = vec3(0.0);
    float ph = mix(phase(cs, 0.72), phase(cs, -0.15), 0.45) * 1.9 + 0.55;
    vec3 sonne = uSonnenLicht * 0.7;
    float weite = 0.0, gew = 0.0;
    for (int i = 0; i < uSchritte; i++) {
      vec3 p = vec3(d.xy * t, zz * t);
      float r = dichte(p, false);
      if (r > 0.002) {
        float zurSonne = 0.0;
        for (int j = 1; j <= 5; j++) zurSonne += dichte(p + uSonne * (0.055 * float(j * j)), true) * (0.055 * float(2 * j - 1));
        float hell = exp(-zurSonne * 5.2) + 0.28 * exp(-zurSonne * 1.3);
        float hf = (p.z - UNTEN) / (OBEN - UNTEN);
        vec3 himmel = mix(vec3(0.33, 0.37, 0.44), vec3(0.62, 0.72, 0.9), hf);
        vec3 s = sonne * hell * ph * (1.0 - 0.55 * exp(-r * 6.0)) + himmel * 0.62;
        float dt = exp(-r * ds * 9.0);
        licht += durch * (1.0 - dt) * s;
        weite += durch * (1.0 - dt) * t; gew += durch * (1.0 - dt);
        durch *= dt;
        if (durch < 0.012) break;
      }
      t += ds;
    }
    float fern = gew > 0.0 ? weite / gew : 40.0;
    // weit weg verschwinden Wolken im Dunst
    float nah = exp(-fern * 0.034) * smoothstep(0.012, 0.075, d.z);
    c = mix(c, c * durch + licht, nah);
  }
  // Sonnenscheibe mit Lichthof
  float s = max(cs, 0.0);
  c += vec3(1.0, 0.93, 0.8) * (pow(s, 2600.0) * 30.0 + pow(s, 260.0) * 0.9) * (1.0 - clamp(uDecke * 1.25, 0.0, 1.0));
  farbe = vec4(min(c, vec3(30.0)), 1.0);
}`;

type Programm = (vs: string, fs: string, attribute: string[]) => WebGLProgram;

export class Himmel {
  /** fertiges Rundum-Bild (oder das schlichte ohne Wolken, solange gerechnet wird); null = Gerät kann es nicht */
  textur: WebGLTexture | null = null;
  /** ruft, sobald das volle Bild fertig ist (dann neu zeichnen) */
  bereit: (() => void) | null = null;
  /** steht das volle Bild? (Ein Video wartet darauf, sonst zögen die Wolken erst mitten im Film auf) */
  fertig = true;
  private breite = 0;
  private gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private u: Record<"uGroesse" | "uSonne" | "uSchritte" | "uDecke" | "uSonnenLicht", WebGLUniformLocation | null>;
  private leer: WebGLVertexArrayObject;
  private fb: WebGLFramebuffer | null;
  private lauf = 0;
  private sonne: readonly number[];
  private decke = 0;
  private licht: readonly number[] = [3, 2.7, 2.28];
  private schritte = 0;

  constructor(gl: WebGL2RenderingContext, programm: Programm, licht: string, sonne: readonly number[]) {
    this.gl = gl;
    this.sonne = sonne;
    this.prog = programm(VS_VOLL, FS_PANO(licht), []);
    this.u = { uGroesse: gl.getUniformLocation(this.prog, "uGroesse"), uSonne: gl.getUniformLocation(this.prog, "uSonne"), uSchritte: gl.getUniformLocation(this.prog, "uSchritte"),
      uDecke: gl.getUniformLocation(this.prog, "uDecke"), uSonnenLicht: gl.getUniformLocation(this.prog, "uSonnenLicht") };
    this.leer = gl.createVertexArray()!;
    this.fb = gl.createFramebuffer();
  }

  private neu(b: number, h: number): WebGLTexture {
    const gl = this.gl, t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(b)) + 1, gl.RGBA16F, b, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  /** ein Feld des Bildes rechnen; false = die Fläche lässt sich nicht beschreiben */
  private feld(t: WebGLTexture, b: number, h: number, x: number, y: number, w: number, hh: number, schritte: number): boolean {
    const gl = this.gl, tiefe = gl.isEnabled(gl.DEPTH_TEST), misch = gl.isEnabled(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    if (ok) {
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.enable(gl.SCISSOR_TEST);
      gl.viewport(0, 0, b, h);
      gl.scissor(x, y, w, hh);
      gl.useProgram(this.prog);
      gl.uniform2f(this.u.uGroesse, b, h);
      gl.uniform3f(this.u.uSonne, this.sonne[0], this.sonne[1], this.sonne[2]);
      gl.uniform1i(this.u.uSchritte, schritte);
      gl.uniform1f(this.u.uDecke, this.decke);
      gl.uniform3f(this.u.uSonnenLicht, this.licht[0], this.licht[1], this.licht[2]);
      gl.bindVertexArray(this.leer);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
      if (tiefe) gl.enable(gl.DEPTH_TEST);
      if (misch) gl.enable(gl.BLEND);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return ok;
  }

  /** Sonne, Bewölkung (−1 klar … +1 bedeckt) und Farbe des Sonnenlichts ändern: der Himmel wird nebenher neu gerechnet */
  wetter(sonne: readonly number[], decke: number, licht: readonly number[]) {
    this.sonne = sonne;
    this.decke = decke;
    this.licht = licht;
    const b = this.breite;
    this.breite = 0;
    if (b) this.rechnen(b, this.schritte);
  }

  /** Bild in dieser Breite anfordern (2:0,625 gedehnt); gleiche Breite: nichts zu tun. schritte = Feinheit der Wolken */
  rechnen(breite: number, schritte: number) {
    if (this.breite === breite) return;
    this.breite = breite;
    this.schritte = schritte;
    const gl = this.gl, h = Math.round(breite * 0.3125), lauf = ++this.lauf;
    if (!this.textur) {
      // sofort: schlichter Himmel ohne Wolken
      const t = this.neu(512, 160);
      if (!this.feld(t, 512, 160, 0, 0, 512, 160, 0)) { gl.deleteTexture(t); return; }
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.generateMipmap(gl.TEXTURE_2D);
      this.textur = t;
    }
    // stückweise nebenher; steht das Bild, wird getauscht
    this.fertig = false;
    const neu = this.neu(breite, h), F = 128, felder: Array<[number, number]> = [];
    for (let y = 0; y < h; y += F) for (let x = 0; x < breite; x += F) felder.push([x, y]);
    const weiter = () => {
      if (lauf !== this.lauf) { gl.deleteTexture(neu); return; }
      if (gl.isContextLost()) { this.fertig = true; return; }
      const f = felder.pop();
      if (f) {
        if (!this.feld(neu, breite, h, f[0], f[1], F, F, schritte)) { gl.deleteTexture(neu); this.fertig = true; return; }
        gl.flush();
        setTimeout(weiter, 14);
        return;
      }
      gl.bindTexture(gl.TEXTURE_2D, neu);
      gl.generateMipmap(gl.TEXTURE_2D);
      if (this.textur) gl.deleteTexture(this.textur);
      this.textur = neu;
      this.fertig = true;
      this.bereit?.();
    };
    setTimeout(weiter, 60);
  }
}
