// Rechenvorschriften für die Grafikkarte (GLSL) zur 3D-Ansicht (szene3d.ts): Autos, Strecke, Schattenkarte, Himmel.
import { PANO_GLSL } from "./himmel.ts";

export const VS = `#version 300 es
in vec3 aPos; in vec3 aNor; in vec4 aCol; in vec4 aInst;
uniform mat4 uVP; uniform mat4 uM; uniform vec3 uFarbe; uniform highp vec3 uAuge; uniform float uHalmWeit;
out vec3 vNor; out vec3 vCol; out vec3 vWelt; out float vHoehe; flat out float vMat; out vec3 vObj; out vec3 vObjNor; out float vAo; out vec3 vBlick;
invariant gl_Position;
void main() {
  if (aCol.a > 15.5 && aCol.a < 16.5) {
    // Grashalm: aPos = (quer, Höhe 0…1, Nummer), aInst = Ort des Büschels und Zufallswert. Weit weg werden die Halme
    // breiter (mindestens etwa ein Bildpunkt) und kürzer, bis sie in der Wiese aufgehen
    float s = aInst.w, a = fract(aPos.z * 7.31 + s * 13.7), b = fract(a * 61.7 + s * 5.3), d = distance(aInst.xyz, uAuge);
    float w1 = (a + s) * 18.85, w2 = b * 6.2832, h = (0.045 + 0.075 * b * b + 0.03 * s) * (1.0 - smoothstep(uHalmWeit * 0.5, uHalmWeit, d));
    vec2 fuss = aInst.xy + vec2(cos(w1), sin(w1)) * 0.17 * sqrt(fract(a * 17.3)), neig = vec2(cos(w2), sin(w2));
    float breit = max(0.0035, d * 0.00075) * (1.0 - aPos.y);
    vec3 o = vec3(fuss + vec2(-neig.y, neig.x) * aPos.x * breit + neig * aPos.y * aPos.y * h * (0.35 + 0.8 * a), aInst.z - 0.008 + aPos.y * h);
    vWelt = o; vObj = o; vObjNor = vec3(0.0, 0.0, 1.0); vHoehe = aPos.y; vAo = 1.0; vBlick = vec3(0.0, 0.0, 1.0);
    vNor = normalize(vec3(neig * 0.45, 1.0));
    float trocken = step(0.9, fract(s * 37.0 + aPos.z * 5.0));
    vCol = mix(mix(vec3(0.225, 0.265, 0.14), vec3(0.385, 0.43, 0.22), aPos.y), vec3(0.55, 0.5, 0.31), trocken * 0.7) * (0.88 + 0.24 * a);
    vMat = 16.0;
    gl_Position = uVP * vec4(o, 1.0);
    return;
  }
  vec4 w = uM * vec4(aPos, 1.0);
  vWelt = w.xyz;
  vObj = aPos;
  vObjNor = aNor;
  vHoehe = aPos.z;
  vNor = mat3(uM) * aNor;
  vBlick = transpose(mat3(uM)) * (uAuge - w.xyz);
  // Nachkommateil des Materials: fehlendes Himmelslicht (auto-datei.ts, LICHT_ANTEIL)
  float stoff = floor(aCol.a + 0.002);
  vAo = clamp(1.0 - (aCol.a - stoff) / 0.9, 0.0, 1.0);
  float lack = (stoff > 0.5 && stoff < 1.5) || stoff > 17.5 ? 1.0 : 0.0;
  vCol = mix(aCol.rgb, aCol.rgb * uFarbe, lack);
  vMat = stoff;
  gl_Position = uVP * w;
}`;
// Licht wie bei einer Kamera (Wunsch 07.12.: „viel realistischer“): gerechnet wird linear in physikalischen Helligkeiten
// (Sonne viel heller als der Himmel), am Ende filmisch abgebildet (ACES) – helle Glanzpunkte laufen weich aus statt
// abzuschneiden, Schatten bleiben satt. Himmel und Dunst nutzen dieselbe Farbe, so geht die Ferne nahtlos in den Himmel über.
export const LICHT_GLSL = `
const float BELICHTUNG = 0.86;
vec3 linear(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
vec3 abbilden(vec3 x) { return pow(aces(x * BELICHTUNG), vec3(1.0 / 2.2)); }
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float rauschen(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// Himmel in Richtung d (linear): tiefes Blau oben, heller Dunst am Horizont, warmer Schein um die Sonne
vec3 himmelFarbe(vec3 d, vec3 sonne) {
  float h = clamp(d.z, 0.0, 1.0);
  vec3 c = mix(vec3(0.33, 0.5, 0.8), vec3(0.07, 0.185, 0.52), pow(h, 0.6));
  c = mix(c, vec3(0.74, 0.8, 0.87), exp(-h * 7.5));
  float s = max(dot(d, sonne), 0.0), r = max(dot(normalize(vec3(d.xy, 0.0001)), normalize(vec3(sonne.xy, 0.0))), 0.0);
  // zur Sonne hin wärmer: am Horizont breit, um die Scheibe eng
  c += vec3(1.0, 0.72, 0.42) * pow(r, 4.0) * exp(-h * 5.0) * 0.24;
  c += vec3(1.0, 0.82, 0.58) * (pow(s, 6.0) * 0.2 + pow(s, 48.0) * 0.4);
  return c;
}
// Dunst in Blickrichtung: die Farbe des Horizonts dort (zur Sonne hin wärmer)
vec3 dunstFarbe(vec3 d, vec3 sonne) { return himmelFarbe(normalize(vec3(d.xy, 0.03)), sonne) * 0.97; }
`;
// Bildpunkt-Rechner: Sonne mit echtem Schatten (Schattenkarte je Auto, weich gefiltert), Himmelslicht von oben,
// Rückstrahlung vom Boden; Lack mit Klarlack (Fresnel, gespiegelter Himmel, scharfer Sonnenglanz, feine Flocken),
// Karbon mit Gewebe, Reifen-Gummi, Metall, verwischte Felgen bei schneller Drehung; Asphalt mit Körnung und Flicken.
// Seit 22.12.: Himmel-Rundumbild als Umgebung (himmel.ts), Asphalt und Rasen als Oberflächen mit Gummispur
// (oberflaechen.ts), Glanz nach Rauheit; mit Nachbearbeitung (nachbild.ts) gibt der Rechner echte Helligkeiten aus.
const FS_TEXT = (fassung: "BODEN" | "AUTO", typ = -1) => `#version 300 es
#define ${fassung}
precision highp float;
precision highp sampler2DShadow;
in vec3 vNor; in vec3 vCol; in vec3 vWelt; in float vHoehe; flat in float vMat; in vec3 vObj; in vec3 vObjNor; in float vAo; in vec3 vBlick;
uniform float uEcht; // 1 = Modell aus Blender: Einlässe, Scheiben und Leuchten sind Geometrie, Himmelslicht steht je Ecke
uniform float uKlar; // 1 = Scheiben durchsichtig über dem schon gezeichneten Innenraum
uniform float uRad; // 1 = Rad aus Blender: Felge mit Klarlack, Felgenhorn in der Farbe des Autos
// Blendstreifen oben in der Frontscheibe: Oberkante in der Mitte, Abfall nach außen (je m²), Höhe, halbe Breite (0 = keiner)
uniform vec4 uBlende; uniform sampler2D uZier; uniform vec3 uFarbe;
uniform vec3 uLicht; uniform vec3 uAuge; uniform float uDichte; uniform float uAlpha; uniform float uHell; uniform float uAo; uniform float uBremse;
// Lackierung (Wunsch 07.12.): Stil −1 = einfarbig, sonst eigener Stil je iRacing-Muster in deren Farben; Startnummer als
// Bild auf einer Seitenfläche (Türen bzw. Finne/Motorabdeckung: y0, y1, z0, z1 und |x| von–bis) und oben (halbe Breite, y0, y1, z ab)
uniform vec3 uFarbe2; uniform vec3 uFarbe3; uniform float uStil;
// Fahrzeugart fest eingesetzt (0 GT, 1 Formel, 2 Prototyp, 3 Tourenwagen): je Art ein eigenes, viel kleineres Programm
const int uTyp = ${typ};
uniform sampler2D uNummer; uniform float uMitNummer; uniform vec4 uSeite; uniform vec2 uSeiteX; uniform vec4 uDach;
// Sonnenschatten: bis zu vier Felder (je Auto eins) in einer Tiefenkarte
uniform sampler2DShadow uSchattenKarte; uniform mat4 uLichtVP[4]; uniform int uSchattenZahl; uniform float uSchattenTexel; uniform float uSchattenVersatz; uniform int uProben;
uniform float uDetail; uniform float uRadR;
// Oberflächen (22.12.): Himmel-Rundumbild, Asphalt, Rasen, Gummiabrieb, Anzeige im Lenkrad; Radhäuser [y vorn, y hinten, r vorn, r hinten]
uniform sampler2D uPano; uniform float uMitPano; uniform sampler2D uAsphalt; uniform sampler2D uRasen; uniform sampler2D uGummi; uniform float uMitGummi; uniform sampler2D uFlecken; uniform float uLaenge;
uniform sampler2D uAnzeige; uniform vec4 uRadhaus; uniform float uGlut; uniform float uHdr;
out vec4 farbe;
${LICHT_GLSL}
${PANO_GLSL}
// Farbe und Kraft der Sonne nach ihrem Stand und der Bewölkung; Nässe der Strecke 0…1 (beides aus der Runde)
uniform vec3 uSonnenLicht; uniform float uNass;
#define SONNE_LICHT uSonnenLicht
vec3 himmelBild(vec3 d, float stufe) {
  return uMitPano > 0.5 ? min(textureLod(uPano, panoUv(d), stufe).rgb, vec3(6.0)) : himmelFarbe(d, uLicht);
}
vec3 dunst(vec3 d) { return uMitPano > 0.5 ? textureLod(uPano, panoUv(normalize(vec3(d.xy, 0.025))), 4.0).rgb : dunstFarbe(d, uLicht); }
// gespiegelte Umgebung: Himmel mit Wolken oben, sonniger Boden unten (steil: Asphalt, flach: Wiese), weiche Horizontlinie.
// rau 0 = Spiegel, 1 = matt
vec3 umgebung(vec3 r, float rau) {
  vec3 oben = himmelBild(normalize(vec3(r.xy, max(r.z, 0.0) + 0.004)), rau * 6.5);
  vec3 unten = mix(vec3(0.1, 0.135, 0.05), vec3(0.115, 0.115, 0.12), smoothstep(0.06, 0.4, -r.z));
  float w = 0.015 + rau * 0.35;
#ifdef AUTO
  float a = atan(r.x, r.y) * 9.0, rand = 0.05 + 0.028 * rauschen(vec2(a, 0.5)) + 0.014 * rauschen(vec2(a * 4.3, 7.5));
  oben = mix(mix(vec3(0.028, 0.042, 0.03), oben, 0.16), oben, smoothstep(rand - w, rand + w * 1.3, r.z));
#endif
  return mix(unten, oben, smoothstep(-w, w, r.z));
}
// Glanz der Sonne auf einer Fläche mit Rauheit a (GGX, vereinfachte Abschattung)
float glanzGgx(float nh, float lh, float a) {
  float a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0;
  return a2 / (d * d) / (max(lh * lh, 0.08) * (4.0 * a + 2.0));
}
#ifdef AUTO
// Breite eines Bildpunkts am Auto (Meter) je Achse, w = allgemein – einmal in main() gerechnet. Ableitungen in den vielen
// Verzweigungen unten hätten den Grafiktreiber beim ersten Start über zehn Sekunden übersetzen lassen (Fund 22.12.)
vec4 pw;
// weiche Kante (ohne Treppen, auch weit weg): 0 vor d = 0, 1 dahinter
float kanteW(float d, float w) { return clamp(d / w * 0.6 + 0.5, 0.0, 1.0); }
float bandW(float d, float a, float b, float w) { return clamp(min(d - a, b - d) / w * 0.6 + 0.5, 0.0, 1.0); }
float kante(float d) { return kanteW(d, pw.w); }
float band(float d, float a, float b) { return bandW(d, a, b, pw.w); }
// Lamellen (Kiemen) mit n je Meter; weit weg gemittelt statt flimmernd
float lamellen(float y, float n, float breite) {
  float f = fract(y * n), w = breite * n * 1.25;
  float l = smoothstep(0.45 - w, 0.45 + w, f) * (1.0 - smoothstep(0.95 - w, 0.95 + w, f));
  return mix(l, 0.5, clamp(w * 2.0 - 0.5, 0.0, 1.0));
}
// eigener Stil je Musternummer (x rechts, y vorn, z oben – Meter am Auto)
vec3 muster(vec3 p, vec3 c1) {
  int s = int(uStil + 0.5);
  vec3 c2 = uFarbe2, c3 = uFarbe3, c = c1;
  float ax = abs(p.x);
  if (s == 0) {
    c = mix(c, c2, bandW(p.z, -1.0, 0.24, pw.z));
    c = mix(c, c3, bandW(p.z, 0.24, 0.27, pw.z));
  } else if (s == 1) {
    c = mix(c, c2, bandW(ax, 0.07, 0.21, pw.x));
    c = mix(c, c3, bandW(ax, 0.21, 0.245, pw.x));
  } else if (s == 2) {
    float d = p.y * 0.5 + p.z * 0.9 - 0.62;
    c = mix(c2, c1, kante(d));
    c = mix(c, c3, band(d, -0.04, 0.04));
  } else if (s == 3) {
    float d = p.z - 0.48 - 0.05 * sin(p.y * 1.3);
    c = mix(c2, c1, kante(d));
    c = mix(c, c3, band(d, 0.0, 0.035));
  } else if (s == 4) {
    float d = p.y - 0.25 + 0.9 * ax;
    c = mix(c, c2, band(d, 0.0, 0.45));
    c = mix(c, c3, band(d, -0.06, 0.0) + band(d, 0.45, 0.51));
  } else if (s == 5) {
    float seite = kanteW(ax - 0.35, pw.x);
    c = mix(c, c2, bandW(p.z, 0.36, 0.56, pw.z) * seite);
    c = mix(c, c3, (bandW(p.z, 0.56, 0.59, pw.z) + bandW(p.z, 0.33, 0.36, pw.z)) * seite);
  } else if (s == 6) {
    float d = abs(p.y) - 1.55;
    c = mix(c, c2, kante(d));
    c = mix(c, c3, band(d, -0.06, 0.0));
  } else if (s == 8) {
    // Standard-Renndesign: dunkler Fuß, der zum Bug hin leicht ansteigt, darüber eine feine helle Linie
    float d = p.z - 0.35 - 0.05 * p.y - 0.05 * sin(p.y * 1.3);
    c = mix(c2, c1, kante(d));
    c = mix(c, c3, band(d, 0.0, 0.022));
  } else {
    c = mix(c1, c2, smoothstep(-1.8, 1.2, -p.y));
    c = mix(c, c3, bandW(p.z, 0.66, 0.69, pw.z) * kanteW(ax - 0.4, pw.x));
  }
  return c;
}
// Startnummer: Bild (2:1) mittig im Feld, Seitenverhältnis bleibt; auf der linken Seite gespiegelt gelesen
vec4 nummerBild(vec2 q, vec2 mitte, vec2 groesse) {
  float s = min(groesse.x * 0.5, groesse.y);
  vec2 uv = (q - mitte) / vec2(2.0 * s, s) + 0.5;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec4(0.0);
  return textureLod(uNummer, vec2(uv.x, 1.0 - uv.y), log2(max(1.0, 128.0 / s * pw.w)));
}
vec3 nummerAuf(vec3 p, vec3 nObj, vec3 c) {
  float ax = abs(p.x);
  vec4 t = vec4(0.0);
  if (abs(nObj.x) > 0.55 && ax >= uSeiteX.x && ax <= uSeiteX.y && p.z >= uSeite.z && p.z <= uSeite.w && p.y >= uSeite.x && p.y <= uSeite.y) {
    float y = p.x > 0.0 ? p.y : uSeite.x + uSeite.y - p.y;
    t = nummerBild(vec2(y, p.z), vec2((uSeite.x + uSeite.y) * 0.5, (uSeite.z + uSeite.w) * 0.5), vec2(uSeite.y - uSeite.x, uSeite.w - uSeite.z));
  } else if (nObj.z > 0.55 && p.z >= uDach.w && ax <= uDach.x && p.y >= uDach.y && p.y <= uDach.z) {
    t = nummerBild(vec2(p.x, p.y), vec2(0.0, (uDach.y + uDach.z) * 0.5), vec2(2.0 * uDach.x, uDach.z - uDach.y));
  }
  return mix(c, t.rgb, t.a);
}
// Einzelheiten der Karosserie (Wunsch 07.12.: „bessere Autos“): Lufteinlässe, Kühlergrill, Kiemen, Diffusor und Türfugen
// als dunkle, matte Flächen bzw. feine Linien – je Fahrzeugart an der Stelle, wo sie bei echten Wagen sitzen.
// Rückgabe: x = dunkle Öffnung (0…1), y = Fuge
vec2 einzelheiten(vec3 p, vec3 nn) {
  float ax = abs(p.x), d = 0.0, f = 0.0;
  if (uTyp == 0) {
    if (nn.y > 0.45) {
      d = max(d, bandW(ax, -1.0, 0.5, pw.x) * bandW(p.z, 0.17, 0.36, pw.z) * kanteW(p.y - 2.0, pw.y));
      d = max(d, bandW(ax, 0.58, 0.84, pw.x) * bandW(p.z, 0.15, 0.27, pw.z) * kanteW(p.y - 1.9, pw.y));
    }
    if (nn.z > 0.6) {
      d = max(d, bandW(ax, 0.6, 0.86, pw.x) * bandW(p.y, 1.24, 1.66, pw.y) * lamellen(p.y, 16.0, pw.y));
      d = max(d, bandW(ax, 0.1, 0.42, pw.x) * band(p.y + ax * 0.35, 1.62, 1.84) * 0.95);
      f = max(f, band(abs(p.y - 1.0 + ax * ax * 0.1), 0.0, 0.004));
    }
    if (abs(nn.x) > 0.5) {
      // Luftauslass hinter dem Vorderrad, Einlass vor dem Hinterrad, Tür
      d = max(d, band(p.y + (p.z - 0.45) * 0.25, 0.82, 0.97) * bandW(p.z, 0.24, 0.66, pw.z) * (0.55 + 0.45 * lamellen(p.z, 13.0, pw.z)));
      d = max(d, band(p.y + (p.z - 0.6) * 0.5, -0.86, -0.7) * bandW(p.z, 0.52, 0.78, pw.z));
      f = max(f, (band(p.y + (p.z - 0.5) * 0.1, 0.72, 0.728) + band(p.y - (p.z - 0.5) * 0.2, -0.61, -0.602)) * bandW(p.z, 0.21, 0.9, pw.z));
      f = max(f, bandW(p.z, 0.205, 0.213, pw.z) * bandW(p.y, -0.66, 0.75, pw.y));
    }
    if (nn.y < -0.45) {
      d = max(d, bandW(p.z, -1.0, 0.4, pw.z));
      d = max(d, bandW(ax, -1.0, 0.8, pw.x) * bandW(p.z, 0.5, 0.66, pw.z) * (0.75 + 0.25 * lamellen(p.z, 34.0, pw.z)));
    }
  } else if (uTyp == 1) {
    if (nn.y > 0.5) {
      d = max(d, kanteW(ax - 0.36, pw.x) * bandW(p.z, 0.14, 0.47, pw.z) * bandW(p.y, -0.5, 0.6, pw.y));
      d = max(d, bandW(ax, -1.0, 0.12, pw.x) * bandW(p.z, 0.8, 0.98, pw.z) * bandW(p.y, -0.6, 0.0, pw.y));
    }
  } else if (uTyp == 2) {
    if (nn.y > 0.45) d = max(d, bandW(ax, -1.0, 0.52, pw.x) * bandW(p.z, 0.12, 0.3, pw.z) * kanteW(p.y - 2.1, pw.y));
    if (abs(nn.x) > 0.55) d = max(d, band(p.y + (p.z - 0.3) * 0.4, 0.3, 0.86) * bandW(p.z, 0.16, 0.42, pw.z));
    if (nn.z > 0.6) d = max(d, bandW(ax, 0.62, 0.86, pw.x) * (bandW(p.y, 1.42, 1.8, pw.y) + bandW(p.y, -1.86, -1.42, pw.y)) * lamellen(p.y, 15.0, pw.y));
    if (nn.y < -0.45) d = max(d, bandW(p.z, -1.0, 0.44, pw.z));
  } else if (uTyp == 3) {
    if (nn.y > 0.35) {
      // Kühleröffnung als Trapez mit Gitter, darüber ein schmaler Schlitz, außen Bremsluft
      d = max(d, band(ax + (0.4 - p.z) * 0.35, -1.0, 0.47) * bandW(p.z, 0.22, 0.4, pw.z) * (0.82 + 0.18 * lamellen(p.z, 38.0, pw.z)) * kanteW(p.y - 1.8, pw.y));
      d = max(d, bandW(ax, -1.0, 0.4, pw.x) * bandW(p.z, 0.46, 0.49, pw.z) * kanteW(p.y - 1.85, pw.y));
      d = max(d, bandW(ax, 0.58, 0.72, pw.x) * bandW(p.z, 0.25, 0.38, pw.z) * kanteW(p.y - 1.75, pw.y));
    }
    if (nn.z > 0.6) f = max(f, band(abs(p.y - 0.98 + ax * ax * 0.12), 0.0, 0.004) + band(abs(ax - 0.68), 0.0, 0.003) * bandW(p.y, 0.98, 1.75, pw.y) + band(abs(p.y + 1.72), 0.0, 0.004));
    if (abs(nn.x) > 0.5) {
      f = max(f, (band(p.y + (p.z - 0.5) * 0.1, 0.74, 0.748) + band(p.y - (p.z - 0.5) * 0.2, -0.57, -0.562)) * bandW(p.z, 0.25, 0.94, pw.z));
      f = max(f, bandW(p.z, 0.245, 0.252, pw.z) * bandW(p.y, -0.62, 0.77, pw.y));
      d = max(d, bandW(p.y, -0.46, -0.34, pw.y) * bandW(p.z, 0.79, 0.808, pw.z) * 0.8);
    }
    if (nn.y < -0.4) {
      d = max(d, bandW(p.z, -1.0, 0.42, pw.z));
      f = max(f, band(abs(p.z - 0.69), 0.0, 0.004));
      d = max(d, bandW(ax, -1.0, 0.2, pw.x) * bandW(p.z, 0.53, 0.62, pw.z) * 0.35);
    }
  }
  return vec2(clamp(d, 0.0, 1.0), clamp(f, 0.0, 1.0));
}
// Scheiben der Kanzel (Material 18): Front, Heck und Seiten mit Säulen dazwischen; e = Rand (schwarzer Rahmen)
float scheibe(vec3 p, float e) {
  float ax = abs(p.x);
  if (uTyp == 2) {
    float w = bandW(p.y, 0.02 - e, 1.12 + e, pw.y) * kante(p.z - (0.66 - 0.14 * smoothstep(0.2, 1.1, p.y) - e));
    return clamp(w + bandW(p.y, -0.62 - e, -0.08 + e, pw.y) * kante(p.z - (0.68 - e)) * kante(ax - (0.375 - e)), 0.0, 1.0);
  }
  vec4 v = uTyp == 3 ? vec4(-0.06, 0.92, -1.76, -0.92) : vec4(0.02, 0.945, -1.76, -0.84);
  vec4 q = uTyp == 3 ? vec4(0.49, 0.45, 0.555, 0.955) : vec4(0.535, 0.47, 0.6, 0.9);
  float w = bandW(p.y, v.x - e, v.y + e, pw.y) * (1.0 - kante(ax - (q.x + e)));
  w += bandW(p.y, v.z - e, v.w + e, pw.y) * (1.0 - kante(ax - (q.y + 0.06 * (p.y - v.z) + e)));
  float hoch = kante(ax - (q.z - e)) * kante(p.z - (q.w - e));
  w += hoch * (bandW(p.y, -0.37 - e, 0.9 + e, pw.y) + band(p.y - (p.z - 1.0) * 0.6, -1.26 - e, -0.47 + e));
  return clamp(w, 0.0, 1.0);
}
// Leuchten in der Karosserie: x = dunkles Glas des Scheinwerfers, y = Lichtstreifen darin, z = Rückleuchte, w = ihr Dauerlicht
vec4 leuchten(vec3 p, vec3 nn) {
  float ax = abs(p.x);
  vec4 l = vec4(0.0);
  if (uTyp == 0 || uTyp == 3) {
    vec4 s = uTyp == 0 ? vec4(0.71, 2.05, 0.16, 0.17) : vec4(0.645, 1.83, 0.14, 0.15);
    vec2 q = vec2((ax - s.x) / s.z, (p.y - s.y + (ax - s.x) * 0.75) / s.w);
    float form = kante((1.0 - length(q * vec2(0.92, 1.0))) * s.z) * step(uTyp == 0 ? 0.42 : 0.5, p.z);
    l.x = form;
    l.y = form * (bandW(q.y + q.x * q.x * 0.35, 0.44, 0.54, pw.w / s.w) + bandW(q.y + q.x * 0.5, -0.5, 0.12, pw.w / s.w) * bandW(abs(q.x + 0.1), -1.0, 0.5, pw.w / s.z) * bandW(abs(fract(q.x * 2.6 + q.y * 0.6) - 0.5), -1.0, 0.13, 2.6 * pw.w / s.z) * 0.45);
    if (p.y < (uTyp == 0 ? -2.2 : -1.98)) {
      vec4 r = uTyp == 0 ? vec4(0.4, 0.88, 0.7, 0.8) : vec4(0.46, 0.8, 0.745, 0.885);
      float t = bandW(ax, r.x, r.y, pw.x) * band(p.z + (ax - r.x) * (uTyp == 0 ? 0.0 : -0.06), r.z, r.w);
      l.z = t;
      l.w = t * (band(p.z + (ax - r.x) * (uTyp == 0 ? 0.0 : -0.06), r.z + 0.018, r.z + 0.034) + band(p.z + (ax - r.x) * (uTyp == 0 ? 0.0 : -0.06), r.w - 0.034, r.w - 0.018));
      if (uTyp == 0) { float st = bandW(ax, -1.0, 0.4, pw.x) * bandW(p.z, 0.742, 0.758, pw.z); l.z = max(l.z, st); l.w = max(l.w, st); }
    }
  } else if (uTyp == 2) {
    if (p.y > 1.9) {
      float form = bandW(ax, 0.75, 0.93, pw.x) * band(p.z - (2.36 - p.y) * 0.45, 0.31, 0.45);
      l.x = form;
      l.y = form * lamellen(p.z - (2.36 - p.y) * 0.45, 24.0, pw.z);
    } else if (p.y < -2.3) {
      float t = bandW(ax, 0.7, 0.93, pw.x) * bandW(p.z, 0.5, 0.61, pw.z);
      l.z = t;
      l.w = t * bandW(p.z, 0.545, 0.565, pw.z);
    }
  }
  return l;
}
#endif
#ifdef AUTO
// Blendstreifen mit GSRA oben in der Frontscheibe: rgb und Deckkraft
vec4 blendstreifen(vec3 p, vec3 nObj) {
  if (uBlende.w <= 0.0 || nObj.y < 0.12 || p.y < 0.0 || abs(p.x) > uBlende.w) return vec4(0.0);
  float hoch = (uBlende.x - uBlende.y * p.x * p.x - p.z) / uBlende.z;
  if (hoch < -0.6 || hoch > 1.0) return vec4(0.0);
  vec2 uv = vec2(0.5 - p.x / (2.0 * 0.62), clamp(hoch, 0.0, 1.0));
  vec3 c = textureLod(uZier, vec2(clamp(uv.x, 0.0, 1.0), uv.y), log2(max(1.0, 1024.0 / 1.24 * pw.w))).rgb;
  return vec4(c, clamp((1.0 - hoch) * uBlende.z / pw.z * 0.6, 0.0, 1.0));
}
// Tiefe im dunklen Glas der Scheinwerfer: feine Rippen und Reflektorfelder liegen fünf Zentimeter hinter dem Glas und
// wandern mit dem Blick mit
float reflektor(vec3 p, vec3 nObj, vec3 blick) {
  vec3 t = refract(-normalize(blick), nObj, 0.66);
  vec3 q = p + t * (0.05 / max(0.3, abs(dot(t, nObj))));
  float w = pw.w * 34.0, rippe = smoothstep(0.32 - w, 0.42 + w, abs(fract(q.z * 34.0 + q.y * 9.0) - 0.5));
  vec2 f = fract(vec2(abs(q.x) * 13.0, q.z * 13.0)) - 0.5;
  return clamp(1.0 - w * 1.6, 0.0, 1.0) * (rippe * 0.55 + 0.45 * smoothstep(0.5, 0.1, length(f)));
}
#endif
// Sonnenschatten: 1 = volle Sonne, 0 = im Schatten. Punkt leicht entlang der Normale versetzt (keine Streifen auf der
// eigenen Fläche), je Feld 1, 4 oder 9 gefilterte Proben (weicher Rand)
float sonnenSicht(vec3 w, vec3 n) {
  if (uSchattenZahl == 0) return 1.0;
  float sicht = 1.0;
  float flach = 1.0 - clamp(dot(n, uLicht), 0.0, 1.0);
  vec3 p = w + n * uSchattenVersatz * (1.0 + 3.0 * flach * flach);
  for (int k = 0; k < 4; k++) {
    if (k >= uSchattenZahl) break;
    vec3 d = (uLichtVP[k] * vec4(p, 1.0)).xyz * 0.5 + 0.5;
    if (d.x < 0.02 || d.x > 0.98 || d.y < 0.02 || d.y > 0.98) continue;
    vec2 uv = (d.xy + vec2(float(k % 2), float(k / 2))) * 0.5;
    float ref = min(d.z, 1.0) - 0.0008;
    float s;
    if (uProben >= 9) {
      s = 0.0;
      for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) s += textureLod(uSchattenKarte, vec3(uv + vec2(float(i), float(j)) * uSchattenTexel * 1.3, ref), 0.0);
      s /= 9.0;
    } else if (uProben >= 4) {
      s = textureLod(uSchattenKarte, vec3(uv + vec2(-0.7, -0.7) * uSchattenTexel, ref), 0.0) + textureLod(uSchattenKarte, vec3(uv + vec2(0.7, -0.7) * uSchattenTexel, ref), 0.0)
        + textureLod(uSchattenKarte, vec3(uv + vec2(-0.7, 0.7) * uSchattenTexel, ref), 0.0) + textureLod(uSchattenKarte, vec3(uv + vec2(0.7, 0.7) * uSchattenTexel, ref), 0.0);
      s *= 0.25;
    } else s = textureLod(uSchattenKarte, vec3(uv, ref), 0.0);
    sicht = min(sicht, s);
  }
  return sicht;
}
void main() {
  int m = int(vMat + 0.5);
#ifdef AUTO
  // alle Ableitungen vor der ersten Verzweigung
  vec3 bx = dFdx(vObj), by = dFdy(vObj);
  vec2 ux = dFdx(vCol.rg), uy = dFdy(vCol.rg);
  pw.xyz = max(abs(bx) + abs(by), vec3(1e-4)) * 0.8;
  pw.w = max(pw.x, max(pw.y, pw.z)) * 0.75;
  if (m == 6) { farbe = vec4(0.0, 0.0, 0.0, uAlpha * vCol.r); return; }
  // Radhäuser: runde Öffnungen in der Karosserie (die Räder stehen sichtbar darin). Mitte in Höhe der Radmitte
  // (Öffnung minus Luft, siehe RADHAUS_LUFT in karosserie.ts)
  if (uRadhaus.z > 0.0 && (m == 1 || m == 11) && abs(vObj.x) > (vObj.z < 0.3 ? 0.52 : 0.76)) {
    vec2 a = vObj.yz - vec2(uRadhaus.x, uRadhaus.z - 0.052), b = vObj.yz - vec2(uRadhaus.y, uRadhaus.w - 0.045);
    if (length(a) < uRadhaus.z || length(b) < uRadhaus.w) discard;
  }
  if (m == 17) {
    // Reifenrauch und Staub (nur, wo die Fahrdaten kräftiges Rutschen zeigen bzw. das Auto neben der Strecke war):
    // weiche, zum Auge gedrehte Wolken; die Normale trägt Lage im Viereck und Deckkraft
    vec2 q = vObjNor.xy;
    float r = length(q), fl = textureLod(uFlecken, q * 0.13 + vObj.xy * 0.02, 0.0).g * 0.6 + textureLod(uFlecken, q * 0.31 - vObj.yx * 0.03, 0.0).r * 0.4;
    float dichte = smoothstep(1.0, 0.0, r + (fl - 0.5) * 0.9) * smoothstep(1.0, 0.75, r);
    vec3 cr = linear(vCol) * (SONNE_LICHT * 0.42 + vec3(0.36, 0.45, 0.64) * 0.6);
    farbe = vec4(uHdr > 0.5 ? cr : abbilden(cr), vObjNor.z * dichte);
    return;
  }
#endif
  vec3 n = normalize(vNor);
  vec3 v = normalize(uAuge - vWelt);
  // zur sichtbaren Seite drehen – nach der echten Fläche (aus den Bildschirm-Ableitungen), nicht nach der gemittelten
  // Normale: sonst flackert der Rand runder Flächen, wo die gemittelte Normale schon leicht vom Auge weg zeigt
  vec3 fl = cross(dFdx(vWelt), dFdy(vWelt));
  if (dot(fl, v) < 0.0) fl = -fl;
  if (dot(n, fl) < 0.0 && m != 16) n = -n;
  vec3 c = vCol;
  float glanz = 1.0, rauheit = 0.8, gummi = 0.0;
  vec3 faktor = vec3(1.0);
  float abstand = length(vWelt - uAuge);
#ifdef AUTO
  float glas = 0.0;
  vec4 leuchte = vec4(0.0);
  if (m == 18) {
    // Kanzel: Lack mit Scheiben, schwarzem Rahmen und dunklem Sonnenstreifen oben in der Frontscheibe
    m = 1;
    glas = scheibe(vObj, 0.0);
    if (uStil > -0.5) c = muster(vObj, vCol);
    if (uMitNummer > 0.5) c = nummerAuf(vObj, normalize(vObjNor), c);
    c = mix(c, vec3(0.03), max(scheibe(vObj, 0.02), glas));
  } else if (m == 1) {
    if (uStil > -0.5) c = muster(vObj, vCol);
    if (uMitNummer > 0.5) c = nummerAuf(vObj, normalize(vObjNor), c);
    if (uTyp >= 0 && uEcht < 0.5) {
      vec2 e = einzelheiten(vObj, normalize(vObjNor));
      c = mix(c, vec3(0.03, 0.03, 0.035), e.x);
      c *= 1.0 - 0.6 * e.y;
      glanz = 1.0 - 0.85 * e.x;
      leuchte = leuchten(vObj, normalize(vObjNor));
      c = mix(c, vec3(0.05, 0.052, 0.06), leuchte.x);
      c = mix(c, vec3(0.5, 0.03, 0.025), leuchte.z);
      glas = max(leuchte.x, leuchte.z * 0.6);
    }
  }
#endif
#ifdef BODEN
  if (m == 2) {
    // Asphalt: die Farbe trägt hier die Lage auf der Fahrbahn – r = quer (0 links, 1 rechts), g = Meter längs / 1000,
    // b = Breite in Metern / 100. Steinchen aus der Oberfläche (nah mit echter Neigung), große Flecken, Fahrbahn-Bahnen vom
    // Einbau, Gummiabrieb dort, wo in deinen Runden gefahren wurde, staubige und bewachsene Ränder.
    float q = clamp(vCol.r, 0.0, 1.0), sl = vCol.g * 1000.0, breit = max(vCol.b * 100.0, 4.0);
    vec2 p = vWelt.xy;
    c = vec3(0.335, 0.335, 0.345);
    vec4 a1 = texture(uAsphalt, p * 0.5), a2 = texture(uAsphalt, vec2(p.x * 0.093 - p.y * 0.047, p.x * 0.047 + p.y * 0.093));
    vec4 fl = texture(uFlecken, p * 0.02), f2 = texture(uFlecken, p * 0.0032);
    float grob = fl.g * 0.45 + f2.g * 0.55;
    float korn = 0.5 + a1.b, weit = 0.62 + 0.76 * a2.b;
    faktor *= mix(1.0, korn * korn, 0.85) * weit * (0.86 + 0.28 * grob);
    float nah = clamp(1.0 - abstand / 40.0, 0.0, 1.0);
    if (uDetail > 0.5) n = normalize(n + vec3((a1.rg * 2.0 - 1.0) * 0.85 * nah, 0.0));
    // Einbau-Bahnen (etwa 4 m breit) mit feiner Naht, dazu längs gezogene Schlieren
    float bahn = q * breit / 4.0, naht = abs(fract(bahn) - 0.5) * 4.0;
    faktor *= 1.0 + (hash(vec2(floor(bahn), 3.0)) - 0.5) * 0.07;
    faktor *= 1.0 - 0.22 * smoothstep(1.965, 1.99, naht) * (0.4 + 0.6 * fl.r);
    faktor *= 0.94 + 0.12 * texture(uFlecken, vec2(sl * 0.0025, q * breit * 0.16)).g;
    // Gummi
    vec2 gu = texture(uGummi, vec2(q, sl / max(uLaenge, 1.0))).rg * uMitGummi;
    gummi = gu.r * (0.82 + 0.36 * a2.b);
    faktor *= mix(1.0, 0.5, clamp(gummi, 0.0, 1.0));
    faktor *= mix(1.0, 0.24, clamp(gu.g * (0.55 + 0.6 * a1.a), 0.0, 1.0));
    gummi = clamp(gummi + gu.g, 0.0, 1.0);
    rauheit = mix(0.78, 0.5, gummi);
    // Rand: hierhin trägt niemand Gummi – heller Staub, ganz außen Erde und erste Halme
    float rm = min(q, 1.0 - q) * breit;
    faktor *= mix(vec3(1.0), vec3(1.2, 1.16, 1.08), smoothstep(1.6, 0.1, rm) * (0.5 + 0.7 * grob));
    vec4 f3 = texture(uFlecken, p * 0.17);
    float zacke = 0.04 + 0.26 * f3.g * fl.r + 0.08 * f3.a;
    float bewuchs = smoothstep(zacke, zacke - 0.045, rm);
    c = mix(c, vec3(0.34, 0.345, 0.2), bewuchs);
  } else if (m == 3) {
    // Wiese: Halme aus der Oberfläche in zwei Größen, sattere und trockenere Stellen
    vec2 p = vWelt.xy;
    vec3 mitte = textureLod(uRasen, vec2(0.5), 12.0).rgb;
    vec3 g1 = texture(uRasen, p / 3.0).rgb / mitte;
    vec3 g2 = texture(uRasen, vec2(p.y * 0.083 + p.x * 0.031, p.y * 0.031 - p.x * 0.083)).rgb / mitte;
    vec4 f1 = texture(uFlecken, p * 0.0046), f2 = texture(uFlecken, p * 0.041);
    float gross = f1.g * 0.5 + f1.r * 0.5, klein = f2.g;
    float nah = clamp(1.0 - abstand / 120.0, 0.0, 1.0);
    faktor *= mix(vec3(1.0), g1 * g1, 0.25 + 0.75 * nah) * mix(vec3(1.0), g2, 0.7) * (0.84 + 0.32 * gross) * (0.93 + 0.14 * klein);
    faktor *= mix(vec3(0.9, 0.97, 0.95), vec3(1.28, 1.07, 1.02), smoothstep(0.42, 0.78, texture(uFlecken, p * 0.00071 + 0.3).g * 0.6 + klein * 0.15 + gross * 0.25));
    if (uDetail > 0.5) n = normalize(n + vec3((g1.gr - vec2(1.0)) * 0.3 * nah, 0.0));
  } else if (m == 16) {
    vec4 f1 = texture(uFlecken, vWelt.xy * 0.0046);
    faktor *= 0.84 + 0.32 * (f1.g * 0.5 + f1.r * 0.5);
  } else if (m == 13 || m == 7) {
    // Farbe auf dem Boden (Linien, Randsteine): abgefahren, mit durchscheinendem Asphalt und Gummi-Schlieren
    vec4 a1 = texture(uAsphalt, vWelt.xy * 0.5), a2 = texture(uAsphalt, vWelt.yx * 0.11);
    if (m == 7) {
      // Randstein: rot-weiß im 1,2-m-Takt mit schmalen Fugen; weit weg verschwimmt der Takt statt zu flimmern
      float t = vCol.g * 1000.0 / 2.4, w = max(fwidth(t), 1e-4), f = fract(t);
      float rot = smoothstep(0.0, w, f) * (1.0 - smoothstep(0.5, 0.5 + w, f));
      rot = mix(rot, 0.5, clamp(w * 1.6 - 0.35, 0.0, 1.0));
      c = mix(vec3(0.87, 0.87, 0.85), vec3(0.72, 0.075, 0.06), rot);
      float fuge = abs(fract(t * 2.0 + 0.5) - 0.5) * 1.2;
      faktor *= 1.0 - 0.4 * (1.0 - smoothstep(0.006, 0.02 + w, fuge)) * clamp(1.0 - w * 8.0, 0.0, 1.0);
    }
    float ab = smoothstep(0.38, 0.74, a2.b * 0.75 + (1.0 - a1.a) * 0.22 + texture(uFlecken, vWelt.xy * 0.11).g * 0.16);
    c = mix(c, vec3(0.36, 0.355, 0.35), ab * (m == 13 ? 0.62 : 0.4));
    faktor *= 0.72 + 0.5 * a1.b;
    if (m == 7) faktor *= 1.0 - 0.42 * smoothstep(0.5, 0.85, texture(uFlecken, vWelt.xy * 0.057).g * 0.55 + a2.b * 0.5);
    if (uDetail > 0.5) n = normalize(n + vec3((a1.rg * 2.0 - 1.0) * 0.35, 0.0));
  }
#endif
#ifdef AUTO
  if (m == 14) {
    // Bildschirm im Lenkrad: Farbe trägt die Lage im Bild
    farbe = vec4(pow(textureGrad(uAnzeige, vCol.rg, ux, uy).rgb, vec3(2.2)) * 2.2, uAlpha);
    if (uHdr < 0.5) farbe.rgb = abbilden(farbe.rgb);
    return;
  } else if (m == 10) {
    // Felge in schneller Drehung: Speichen verwischt zu einem Schleier mit feinen Kreisspuren, Nabe und Horn hell
    float t = length(vObj.yz - vec2(0.0, uRadR)) / max(0.01, uRadR * 0.61);
    vec3 fe = c;
    c = mix(vec3(0.07, 0.07, 0.08), fe, 0.42) * (0.82 + 0.36 * rauschen(vec2(t * 38.0, 0.5)));
    c = mix(c, fe * 1.03, smoothstep(0.3, 0.22, t) + smoothstep(0.9, 0.98, t) * 0.6);
  } else if (m == 11 && uDetail > 0.5) {
    // Karbon: Köpergewebe aus feinen Feldern, nur nah sichtbar
    vec3 nn = abs(normalize(vObjNor));
    vec2 q = (nn.z > 0.6 ? vObj.xy : nn.x > 0.6 ? vObj.yz : vObj.xz) * 150.0;
    float a = mod(floor(q.x) + floor(q.y * 0.5 + floor(q.x) * 0.5), 2.0);
    c *= mix(1.0, 0.78 + 0.44 * a, clamp(1.0 - abstand / 7.0, 0.0, 1.0));
  } else if (m == 0 && uDetail > 0.5 && abstand < 2.5) {
    // Bezüge im Innenraum: feine Körnung statt glatter Fläche
    vec3 nn = abs(normalize(vObjNor));
    vec2 q = nn.z > 0.6 ? vObj.xy : nn.x > 0.6 ? vObj.yz : vObj.xz;
    float st = log2(max(1.0, pw.w * 14.0 * float(textureSize(uFlecken, 0).x)));
    c *= 0.8 + 0.4 * (textureLod(uFlecken, q * 14.0, st).g * 0.6 + textureLod(uFlecken, q * 3.1, max(0.0, st - 2.2)).b * 0.4);
  }
#endif
  vec3 cs = c;
  c = linear(c) * faktor;
#ifdef BODEN
  // nasser Asphalt ist dunkler
  if (m == 2 || m == 7 || m == 13) c *= 1.0 - 0.5 * uNass;
#endif
  float sicht = m == 5 ? 1.0 : sonnenSicht(vWelt, n);
  // Schatten ziehender Wolken: große, weiche Flecken über dem Land (nur leicht)
#ifdef BODEN
  if (uDetail > 0.5) sicht *= 1.0 - 0.42 * smoothstep(0.52, 0.7, texture(uFlecken, vWelt.xy * 0.00027 + 0.7).g * 0.8 + texture(uFlecken, vWelt.xy * 0.0009).g * 0.2);
#endif
  float nl = max(dot(n, uLicht), 0.0), diff = nl * mix(1.0, sicht, smoothstep(0.0, 0.05, nl));
  vec3 himmelL = mix(vec3(0.085, 0.092, 0.065), vec3(0.36, 0.45, 0.64), smoothstep(-0.8, 0.7, n.z));
#ifdef AUTO
  // Innenseite der Karosserie, durch die Scheiben gesehen: roher, dunkler Karbon
  if (uEcht > 0.5 && m == 1 && !gl_FrontFacing) { c = vec3(0.012); m = 0; }
#endif
  float ao = uEcht > 0.5 ? vAo : mix(1.0, 0.4 + 0.6 * smoothstep(0.04, 0.55, vHoehe), uAo);
  vec3 col = c * (SONNE_LICHT * diff * mix(1.0, ao, 0.4) + himmelL * ao);
  vec3 h = normalize(uLicht + v);
  float nh = max(dot(n, h), 0.0), nv = max(dot(n, v), 0.0), lh = max(dot(uLicht, h), 0.0);
  float fres = pow(1.0 - nv, 5.0);
  vec3 r = reflect(-v, n), sonneG = SONNE_LICHT * 3.1416 * diff;
#ifdef AUTO
  if (m == 1) {
    // Lack: farbige Grundschicht mit Metallic-Schimmer, darüber Klarlack (spiegelt Himmel und Wolken, scharfer Sonnenglanz)
    float F = (0.06 + 0.94 * fres) * glanz;
    vec3 grund = c * (SONNE_LICHT * diff * mix(1.0, ao, 0.4) * 0.8 + himmelL * ao * 0.85)
      + (c * 0.75 + 0.012) * (sonneG * glanzGgx(nh, lh, 0.3) * 0.1 + umgebung(r, 0.62) * 0.42 * ao) * glanz;
    if (uDetail > 0.5) {
      float flocke = step(0.97, hash(floor(vObj.xy * 700.0) + floor(vObj.z * 700.0) * 0.37));
      grund += (c + 0.03) * SONNE_LICHT * sicht * flocke * pow(nh, 24.0) * 1.6 * glanz * clamp(1.0 - abstand / 14.0, 0.0, 1.0);
    }
    col = grund * (1.0 - F) + umgebung(r, 0.02) * F * mix(1.0, ao, 0.8) + sonneG * glanzGgx(nh, lh, 0.045) * F * 0.45;
    if (glas > 0.0) {
      // Glas über dunklem Innenraum bzw. über der Leuchte
      float Fg = 0.055 + 0.945 * fres;
      vec3 g = c * (SONNE_LICHT * diff * 0.35 + himmelL * 0.4) + umgebung(r, 0.0) * Fg * 1.15 + sonneG * glanzGgx(nh, lh, 0.03) * Fg * 0.5;
      col = mix(col, g, glas);
    }
    // Tagfahrlicht und Rückleuchten: Dauerlicht schwach, beim Bremsen die ganze Fläche hell
    col += vec3(3.4, 3.7, 4.2) * leuchte.y + vec3(1.5, 0.05, 0.03) * leuchte.w + vec3(9.0, 0.42, 0.2) * leuchte.z * uBremse * (0.45 + 0.55 * leuchte.w);
  } else if (m == 4) {
    // Scheiben: getönt, spiegeln Himmel und Wolken
    float F = (uEcht > 0.5 ? 0.11 : 0.05) + 0.88 * fres;
    if (uEcht > 0.5 && uKlar < 0.5) {
      vec3 no = normalize(vObjNor);
      vec4 bs = blendstreifen(vObj, no);
      if (bs.a > 0.0) col = mix(col, linear(bs.rgb) * (SONNE_LICHT * diff + himmelL * ao) * 2.0, bs.a);
      else if (uDetail > 0.5 && abstand < 16.0 && vObj.y > 1.3 && cs.r < 0.1) {
        float t = reflektor(vObj, no, vBlick);
        col += vec3(0.5, 0.52, 0.56) * t * (SONNE_LICHT * 0.05 + himmelL * 0.42) * ao;
      }
    }
    col = col * 0.5 + min(umgebung(r, 0.0), vec3(3.0)) * F * (uEcht > 0.5 ? 1.25 * (0.3 + 0.7 * vAo) : 1.0) + sonneG * glanzGgx(nh, lh, 0.03) * F * 0.5;
  } else if (m == 9 || m == 10) {
    // Metall: die Spiegelung trägt die Farbe des Metalls
    float rau = m == 9 ? 0.28 : 0.45;
    if (uRad > 0.5) {
      float rr = length(vObj.yz);
      ao = mix(ao, 1.0, 0.4);
      if (vObj.x > 0.1165 && rr > 0.185 && c.r > 0.2) c = linear(uFarbe) * 0.9 + 0.02;
      else c = max(c * 1.25, vec3(0.03, 0.031, 0.034));
      col = c * (SONNE_LICHT * diff * 0.55 + himmelL * 0.7) * ao + c * umgebung(r, 0.4) * 0.9 * ao + c * sonneG * glanzGgx(nh, lh, 0.16)
        + umgebung(r, 0.1) * (0.045 + 0.8 * fres) * ao + sonneG * glanzGgx(nh, lh, 0.05) * 0.03;
    } else
    col = c * (SONNE_LICHT * diff * 0.2 + himmelL * 0.18) * ao + c * umgebung(r, rau) * 1.1 * ao + c * sonneG * glanzGgx(nh, lh, rau * rau * 1.6);
  } else if (m == 11) {
    float F = 0.04 + 0.6 * fres;
    col += umgebung(r, uEcht > 0.5 ? 0.3 : 0.12) * F * ao + sonneG * min(glanzGgx(nh, lh, 0.11), 2.2) * F * 0.5;
  } else if (m == 12) {
    col += sonneG * glanzGgx(nh, lh, 0.42) * 0.028 + umgebung(r, 0.7) * (0.02 + fres * 0.12) * ao;
  }
#endif
#ifdef BODEN
  if (m == 2 || m == 7 || m == 13) {
    // Straße: flach gesehen spiegelt sie den Himmel, gegen die Sonne ein matter Glanz – auf der Gummispur stärker
    float F = 0.04 + 0.3 * fres;
    // Wasserfilm: der Himmel spiegelt sich, je nasser, desto klarer
    if (uNass > 0.0) col += umgebung(normalize(r + vec3(0.0, 0.0, 0.03)), mix(0.6, 0.16, uNass)) * (0.03 + 0.72 * fres) * uNass;
    col += umgebung(normalize(r + vec3(0.0, 0.0, 0.05)), 0.75) * F * (0.3 + 0.45 * gummi) + sonneG * min(glanzGgx(nh, lh, rauheit * rauheit), 1.6) * F * (0.1 + 0.22 * gummi);
  } else if (m == 3 || m == 16) {
    // Halme lassen Licht durch: gegen die Sonne leuchtet die Wiese
    float gegen = pow(max(dot(-v, uLicht), 0.0), 3.0);
    col += c * vec3(1.05, 1.15, 0.5) * SONNE_LICHT * sicht * gegen * 0.34;
  }
#endif
#ifdef AUTO
  // Leuchten; rote Rücklichter leuchten beim Bremsen hell auf (Bremspedal der Runde, Wunsch 06.12.)
  if (m == 5) col = (cs.r > 0.6 && cs.g < 0.3) ? mix(c * 0.6 + umgebung(r, 0.1) * 0.06, vec3(9.0, 0.42, 0.2), uBremse) : c * (1.5 + 2.6 * nv * nv);
  // Bremsscheiben: glühen nach hartem Bremsen (aus Bremspedal und Tempo der letzten Sekunden)
  if (m == 15) col = c * umgebung(r, 0.4) * 1.25 * (0.88 + 0.24 * rauschen(vec2(length(vObj.yz) * 260.0, 3.5))) + c * himmelL * 0.35 + c * sonneG * 0.2 + vec3(2.6, 0.5, 0.06) * uGlut * uGlut;
#endif
  // Fahrlinien: kräftig und gut lesbar, im Schatten etwas dunkler
  if (m == 8) col = c * (1.2 + 0.85 * diff);
  col *= uHell;
#ifdef AUTO
  if (uKlar > 0.5) {
    // getönte Scheibe: dahinter bleibt gut die Hälfte des Lichts, davor spiegeln sich Himmel und Sonne
    float F = 0.06 + 0.94 * fres, a = 1.0 - 0.6 * (1.0 - F);
    vec3 s = min(umgebung(r, 0.0), vec3(3.0)) * F * (0.35 + 0.65 * vAo) + sonneG * glanzGgx(nh, lh, 0.03) * F * 0.5;
    vec4 bs = blendstreifen(vObj, normalize(vObjNor));
    if (bs.a > 0.0) {
      s = mix(s, linear(bs.rgb) * (SONNE_LICHT * diff + himmelL * ao) + umgebung(r, 0.02) * F * 0.6, bs.a);
      a = mix(a, 1.0, bs.a);
    }
    farbe = vec4(uHdr > 0.5 ? min(s / a, vec3(16.0)) : abbilden(s / a), a);
    return;
  }
#endif
  float e = abstand * uDichte;
  col = mix(col, dunst(-v), 1.0 - exp(-e * e - e * 0.12));
  farbe = vec4(uHdr > 0.5 ? min(col, vec3(16.0)) : abbilden(col), uAlpha);
}`;
export const FS_BODEN = FS_TEXT("BODEN");
export const FS_AUTO = (typ: 0 | 1 | 2 | 3) => FS_TEXT("AUTO", typ);
// Nur Tiefe: Autos aus Sicht der Sonne (Schattenkarte; Glas wirft keinen Schatten) und vorab aus Sicht der Kamera
// (Innenraum, durchscheinende Autos) – verdeckte Flächen kosten danach keine Rechenzeit mehr
export const VS_TIEFE = `#version 300 es
in vec3 aPos; in vec3 aNor; in vec4 aCol;
uniform mat4 uVP; uniform mat4 uM;
flat out float vMat; out vec3 vObj;
invariant gl_Position;
void main() { vMat = floor(aCol.a + 0.002); vObj = aPos; vec4 w = uM * vec4(aPos, 1.0); gl_Position = uVP * w; }`;
export const FS_TIEFE = `#version 300 es
precision highp float;
flat in float vMat; in vec3 vObj;
uniform vec4 uRadhaus; uniform float uGlas;
out vec4 farbe;
void main() {
  int m = int(vMat + 0.5);
  if (m == 6 || (m == 4 && uGlas < 0.5)) discard;
  if (uRadhaus.z > 0.0 && (m == 1 || m == 11) && abs(vObj.x) > (vObj.z < 0.3 ? 0.52 : 0.76)
    && (length(vObj.yz - vec2(uRadhaus.x, uRadhaus.z - 0.052)) < uRadhaus.z || length(vObj.yz - vec2(uRadhaus.y, uRadhaus.w - 0.045)) < uRadhaus.w)) discard;
  farbe = vec4(1.0);
}`;
// Himmel: ein Dreieck über das ganze Bild, Richtung je Bildpunkt aus der Kehrmatrix
export const VS_HIMMEL = `#version 300 es
uniform mat4 uKehr;
out vec3 vRichtung;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vec4 a = uKehr * vec4(p, 1.0, 1.0), b = uKehr * vec4(p, -1.0, 1.0);
  vRichtung = a.xyz / a.w - b.xyz / b.w;
  gl_Position = vec4(p, 1.0, 1.0); // ganz hinten: gerechnet wird nur, wo nichts davor steht
}`;
// Himmel: aus dem Rundum-Bild (himmel.ts); ohne das Bild nur der Farbverlauf mit Sonne
export const FS_HIMMEL = `#version 300 es
precision highp float;
in vec3 vRichtung;
uniform vec3 uSonne; uniform sampler2D uPano; uniform float uMitPano; uniform float uHdr;
out vec4 farbe;
${LICHT_GLSL}
${PANO_GLSL}
void main() {
  vec3 d = normalize(vRichtung), c;
  if (uMitPano > 0.5) {
    c = d.z >= 0.0 ? textureLod(uPano, panoUv(d), 0.0).rgb : textureLod(uPano, panoUv(normalize(vec3(d.xy, 0.025))), 4.0).rgb;
    // direkt über dem Horizont in den Dunst übergehen (gleiche Farbe wie die Ferne am Boden)
    if (d.z >= 0.0) c = mix(textureLod(uPano, panoUv(normalize(vec3(d.xy, 0.025))), 4.0).rgb, c, smoothstep(0.0, 0.045, d.z));
  } else {
    c = d.z >= 0.0 ? himmelFarbe(d, uSonne) : dunstFarbe(d, uSonne);
    float s = max(dot(d, uSonne), 0.0);
    c += vec3(1.0, 0.93, 0.8) * (pow(s, 1400.0) * 20.0 + pow(s, 220.0) * 0.9);
  }
  farbe = vec4(uHdr > 0.5 ? c : abbilden(c), 1.0);
}`;

/**
 * Regen (Wunsch 22.12.: „er zeigt den Regen an, wie er gefallen ist“). Tropfen in einem Kasten um die Kamera, die an ihrem
 * Platz in der Welt fallen (7,5 m/s, wie mittelgroße Tropfen) – weil die Kamera mitfährt, kommen sie bei Tempo schräg von
 * vorn. Jeder Strich ist so lang wie der Weg in einer Fünfzigstelsekunde. Die Anzahl kommt aus iRacings Regenstärke.
 */
export const VS_REGEN = `#version 300 es
precision highp float;
precision highp int;
uniform mat4 uVP; uniform vec3 uAuge; uniform vec3 uFahrt; uniform float uZeit; uniform float uNah; uniform vec2 uPixel;
out float vQuer; out float vStark;
uint misch(uint x) { x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u; return x; }
float zufall(uint n) { return float(misch(n) >> 8u) / 16777215.0; }
const vec3 KASTEN = vec3(28.0, 28.0, 16.0);
const float FALL = 7.5;
void main() {
  uint n = uint(gl_VertexID / 6);
  int e = gl_VertexID % 6;
  vec3 h = vec3(zufall(n * 3u + 1u), zufall(n * 3u + 2u), zufall(n * 3u + 3u));
  vec3 p = uAuge + mod(h * KASTEN - vec3(0.0, 0.0, FALL * uZeit) - uAuge, KASTEN) - KASTEN * 0.5;
  vec3 weg = (vec3(0.0, 0.0, -FALL) - uFahrt) * 0.01;
  vec4 a = uVP * vec4(p - weg, 1.0), b = uVP * vec4(p + weg, 1.0);
  float d = length(p - uAuge);
  vStark = smoothstep(uNah, uNah + 1.2, d) * (1.0 - smoothstep(8.0, 13.5, d)) * (0.55 + 0.45 * h.x);
  vQuer = (e == 0 || e == 2 || e == 3) ? -1.0 : 1.0;
  if (a.w < 0.2 || b.w < 0.2 || vStark <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 r = (b.xy / b.w - a.xy / a.w) / uPixel;
  r = r / max(length(r), 0.001);
  vec4 q = (e == 0 || e == 1 || e == 4) ? a : b;
  float breit = clamp(5.0 / d, 0.7, 1.9);
  gl_Position = q + vec4(vec2(-r.y, r.x) * vQuer * breit * uPixel * q.w, 0.0, 0.0);
}`;
export const FS_REGEN = `#version 300 es
precision highp float;
in float vQuer; in float vStark;
uniform vec3 uFarbe;
out vec4 farbe;
void main() { farbe = vec4(uFarbe, vStark * (1.0 - vQuer * vQuer) * 0.42); }`;
