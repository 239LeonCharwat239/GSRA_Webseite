// Runden zusammen abspielen in 3D (Wunsch 02.12.: „nicht die Vogelperspektive, sondern als ob man 5 Meter über dem
// Fahrzeug schwebt und sieht, wie die Punkte gegeneinander fahren – und das dreht sich mit in die Kurve“).
//
// Verfolger-Kamera: 14 m hinter und 5 m über dem gewählten Auto, leicht nach unten geneigt, Blick in Fahrtrichtung
// (über ein paar Meter geglättet, damit sie ruhig in die Kurve schwenkt). Die Strecke ist ein Band aus der Streckenkarte
// (Asphalt, weiße Randlinien, Start/Ziel), darauf rot-weiße Randsteine und braune Stellen neben der Strecke; die Kurven-
// nummern stehen im Raum. Gezeichnet mit Canvas 2D und eigener Perspektive (keine fremde Bibliothek, läuft überall).
//
// Ehrlich: Im Live-Datenstrom gibt iRacing keine Höhenmeter (die Strecke ist hier flach) und nicht, auf welcher Seite
// ein Randstein liegt – die Seite folgt der Kurve: vor und am Scheitel innen, danach außen.
import type { Karte } from "./strecke.ts";

export const BREITE_M = 12; // angenommene Streckenbreite
const UNTERTEILUNG = 3; // Zwischenpunkte je Kartenpunkt (glattere Kurven)
export const KAMERA_HINTEN_M = 14;
export const KAMERA_HOEHE_M = 5;

/** Feines Streckenband: Mitte, Richtung (Bogenmaß, 0 = Norden/+y, im Uhrzeigersinn), Krümmung (>0 = Rechtskurve) */
export type Band = { x: Float64Array; y: Float64Array; h: Float64Array; kr: Float64Array; n: number; proStelle: number };

const wrap = (i: number, n: number) => ((i % n) + n) % n;
const winkelDiff = (a: number, b: number) => {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
};

/** Catmull-Rom zwischen den Kartenpunkten – geschlossene Runde (letzter Kartenpunkt = erster) */
export function bandBauen(k: Karte): Band {
  const m = k.x.length - 1;
  const n = m * UNTERTEILUNG;
  const x = new Float64Array(n + 1), y = new Float64Array(n + 1);
  const px = (i: number) => k.x[wrap(i, m)], py = (i: number) => k.y[wrap(i, m)];
  for (let i = 0; i < m; i++) {
    for (let s = 0; s < UNTERTEILUNG; s++) {
      const t = s / UNTERTEILUNG, t2 = t * t, t3 = t2 * t;
      const cr = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      x[i * UNTERTEILUNG + s] = cr(px(i - 1), px(i), px(i + 1), px(i + 2));
      y[i * UNTERTEILUNG + s] = cr(py(i - 1), py(i), py(i + 1), py(i + 2));
    }
  }
  x[n] = x[0];
  y[n] = y[0];
  const h = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const a = wrap(i - 1, n), b = wrap(i + 1, n);
    h[i] = Math.atan2(x[b] - x[a], y[b] - y[a]);
  }
  const kr = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) kr[i] = winkelDiff(h[wrap(i - 4, n)], h[wrap(i + 4, n)]);
  return { x, y, h, kr, n, proStelle: UNTERTEILUNG };
}

/** Lage auf dem Band an einer Raster-Stelle (mit Bruchteil): Mitte und Richtung */
export function lageBei(b: Band, stelle: number): { x: number; y: number; h: number } {
  const f = stelle * b.proStelle;
  const a = wrap(Math.floor(f), b.n), c = wrap(a + 1, b.n), t = f - Math.floor(f);
  return { x: b.x[a] + (b.x[c] - b.x[a]) * t, y: b.y[a] + (b.y[c] - b.y[a]) * t, h: b.h[a] + winkelDiff(b.h[a], b.h[c]) * t };
}

/** Länge des Bands in Metern */
export function laengeM(b: Band): number {
  let s = 0;
  for (let i = 1; i <= b.n; i++) s += Math.hypot(b.x[i] - b.x[i - 1], b.y[i] - b.y[i - 1]);
  return s;
}

export type Kamera = { x: number; y: number; z: number; h: number; neigung: number; brennweite: number; mx: number; my: number };

/** Weltpunkt (x Osten, y Norden, z oben) → Bildschirm; null = hinter oder zu dicht an der Kamera */
export function projizieren(k: Kamera, px: number, py: number, pz: number): { sx: number; sy: number; tiefe: number } | null {
  const dx = px - k.x, dy = py - k.y, dz = pz - k.z;
  const vor = dx * Math.sin(k.h) + dy * Math.cos(k.h);
  const rechts = dx * Math.cos(k.h) - dy * Math.sin(k.h);
  const c = Math.cos(k.neigung), s = Math.sin(k.neigung);
  const tiefe = vor * c - dz * s;
  if (tiefe < 0.6) return null;
  const hoch = dz * c + vor * s;
  return { sx: k.mx + (rechts / tiefe) * k.brennweite, sy: k.my - (hoch / tiefe) * k.brennweite, tiefe };
}

/** Kamera hinter dem Auto an der Stelle: Blickrichtung über rund ±10 m geglättet (ruhiges Einlenken) */
export function kameraBei(b: Band, stelle: number, breite: number, hoehe: number, spiegeln = false): Kamera {
  const sp = spiegeln ? -1 : 1;
  const ziel = lageBei(b, stelle);
  let sx = 0, sy = 0;
  for (const d of [-2, -1, 0, 1, 2, 3]) {
    const l = lageBei(b, stelle + d * 0.6);
    sx += Math.sin(l.h);
    sy += Math.cos(l.h);
  }
  const h = Math.atan2(sx, sy) * sp; // gespiegelt: Osten ↔ Westen, die Richtung dreht sich mit
  return {
    x: ziel.x * sp - Math.sin(h) * KAMERA_HINTEN_M, y: ziel.y - Math.cos(h) * KAMERA_HINTEN_M, z: KAMERA_HOEHE_M, h,
    neigung: 0.2, brennweite: Math.min(breite, hoehe * 1.6) * 0.85, mx: breite / 2, my: hoehe * 0.42,
  };
}

const laengen = new WeakMap<Band, number>();
const laengeVon = (b: Band) => {
  let l = laengen.get(b);
  if (l === undefined) {
    l = laengeM(b);
    laengen.set(b, l);
  }
  return l;
};

/** Seite eines Randsteins (bzw. einer Stelle neben der Strecke) für den Band-Abschnitt von–bis. 1 = rechts.
 *  Wie auf echten Strecken: im Bogen (Krümmung mindestens 60 % der stärksten in ±60 m) innen am Scheitel,
 *  beim Einlenken und am Ausgang außen. Einmal je Abschnitt bestimmt – sonst springt die Seite auf fast
 *  geraden Stücken mit dem Rauschen hin und her. */
export function seiteFuer(b: Band, von: number, bis: number): 1 | -1 {
  const fenster = Math.round((60 * b.n) / Math.max(1, laengeVon(b)));
  let eigen = 0, spitze = 0;
  for (let i = von; i <= bis; i++) {
    const k = b.kr[wrap(i, b.n)];
    if (Math.abs(k) > Math.abs(eigen)) eigen = k;
  }
  for (let i = von - fenster; i <= bis + fenster; i++) {
    const k = b.kr[wrap(i, b.n)];
    if (Math.abs(k) > Math.abs(spitze)) spitze = k;
  }
  if (Math.abs(spitze) < 0.01) return 1; // gerade: keine Aussage möglich
  if (Math.abs(eigen) >= Math.abs(spitze) * 0.6) return eigen > 0 ? 1 : -1; // am Scheitel: innen
  return spitze > 0 ? -1 : 1; // Einlenken/Ausgang: außen
}
/** Seite an einer einzelnen Band-Stelle */
export const randsteinSeite = (b: Band, i: number) => seiteFuer(b, i, i);

type Belag = { art: "randstein" | "neben"; seite: 1 | -1 };
const belagSpeicher = new WeakMap<object, { band: Band; belag: Map<number, Belag> }>();
/** Flächen je Band-Punkt mit Seite – je Band und Flächen-Liste nur einmal berechnet */
function belagFuer(b: Band, flaechen: NonNullable<Optionen3d["flaechen"]>): Map<number, Belag> {
  const alt = belagSpeicher.get(flaechen);
  if (alt && alt.band === b) return alt.belag;
  const belag = new Map<number, Belag>();
  for (const f of flaechen) {
    if (!(f.bis >= f.von)) continue;
    const von = Math.floor(f.von * b.n), bis = Math.ceil(f.bis * b.n);
    if (bis - von > b.n / 4) continue; // unplausibel lang
    const seite = seiteFuer(b, von, bis);
    for (let i = von; i <= bis; i++) {
      const j = wrap(i, b.n);
      if (f.art === "randstein" || !belag.has(j)) belag.set(j, { art: f.art, seite });
    }
  }
  belagSpeicher.set(flaechen, { band: b, belag });
  return belag;
}

export type Optionen3d = {
  /** welchem Auto die Kamera folgt: Raster-Stelle (mit Bruchteil) */
  folgen: number;
  autos: Array<{ i: number; farbe: string; name?: string }>;
  /** Abschnitte als Anteil der Runde (0…1) */
  flaechen?: Array<{ art: "randstein" | "neben"; von: number; bis: number }>;
  /** Kurvennummern: Raster-Stelle des Scheitels und Text */
  marken?: Array<{ i: number; text: string; wichtig?: boolean }>;
  spiegeln?: boolean;
  /** kurzer Text oben links (z. B. Abstand) */
  text?: string;
};

type Pkt = { x: number; y: number };

/** Zeichnet die Verfolger-Ansicht */
export function zeichnen3d(canvas: HTMLCanvasElement, b: Band, o: Optionen3d) {
  const dpr = window.devicePixelRatio || 1;
  const breite = canvas.clientWidth, hoehe = canvas.clientHeight;
  if (!breite || !hoehe) return;
  const w = Math.round(breite * dpr), hh = Math.round(hoehe * dpr);
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== hh) canvas.height = hh;
  const kontext = canvas.getContext("2d");
  if (!kontext) return;
  const c: CanvasRenderingContext2D = kontext;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const sp = o.spiegeln ? -1 : 1;
  const kam = kameraBei(b, o.folgen, breite, hoehe, o.spiegeln);
  const P = (x: number, y: number, z = 0) => projizieren(kam, x * sp, y, z);

  // Himmel und Boden (Gras)
  const horizont = Math.max(0, Math.min(hoehe, kam.my - kam.brennweite * Math.tan(kam.neigung)));
  const himmel = c.createLinearGradient(0, 0, 0, Math.max(1, horizont));
  himmel.addColorStop(0, "#0a0f1e");
  himmel.addColorStop(1, "#22304d");
  c.fillStyle = himmel;
  c.fillRect(0, 0, breite, horizont);
  const boden = c.createLinearGradient(0, horizont, 0, hoehe);
  boden.addColorStop(0, "#1c3024");
  boden.addColorStop(1, "#122018");
  c.fillStyle = boden;
  c.fillRect(0, horizont, breite, hoehe - horizont);

  const rand = (i: number, seite: number, abstand = BREITE_M / 2): Pkt => {
    const j = wrap(i, b.n);
    return { x: b.x[j] + Math.cos(b.h[j]) * abstand * seite, y: b.y[j] - Math.sin(b.h[j]) * abstand * seite };
  };
  const flaeche = (pkte: Pkt[], farbe: string, z = 0, kante = true) => {
    const q = pkte.map((p) => P(p.x, p.y, z));
    if (q.some((p) => !p)) return;
    c.fillStyle = farbe;
    c.beginPath();
    c.moveTo(q[0]!.sx, q[0]!.sy);
    for (let i = 1; i < q.length; i++) c.lineTo(q[i]!.sx, q[i]!.sy);
    c.closePath();
    c.fill();
    if (kante) {
      // gleiche Farbe als Kante: keine hellen Fugen zwischen den Stücken
      c.strokeStyle = farbe;
      c.lineWidth = 1;
      c.stroke();
    }
  };

  // Flächen je Band-Punkt (Randstein / neben der Strecke) mit Seite
  const belag = belagFuer(b, o.flaechen ?? []);

  // sichtbarer Teil: 30 m hinter bis 480 m vor dem Auto, von weit weg nach nah gezeichnet
  const proM = b.n / Math.max(1, laengeVon(b));
  const start = Math.floor(o.folgen * b.proStelle - 30 * proM);
  const ende = Math.ceil(o.folgen * b.proStelle + 480 * proM);
  const halb = BREITE_M / 2;
  for (let i = ende; i >= start; i--) {
    const j = wrap(i, b.n);
    const a = belag.get(j);
    if (a?.art === "neben") {
      const s = a.seite;
      flaeche([rand(i, s, halb), rand(i + 1, s, halb), rand(i + 1, s, halb + 7), rand(i, s, halb + 7)], "#b8661a");
    }
    flaeche([rand(i, -1), rand(i, 1), rand(i + 1, 1), rand(i + 1, -1)], j % 4 < 2 ? "#3a3f4a" : "#363a45");
    // weiße Randlinien
    flaeche([rand(i, -1), rand(i, -1, halb - 0.35), rand(i + 1, -1, halb - 0.35), rand(i + 1, -1)], "#d9dce3", 0.01);
    flaeche([rand(i, 1), rand(i, 1, halb - 0.35), rand(i + 1, 1, halb - 0.35), rand(i + 1, 1)], "#d9dce3", 0.01);
    // Randstein: rot-weiße Blöcke außen am Rand
    if (a?.art === "randstein") {
      const s = a.seite;
      const farbe = wrap(i, 2) ? "#e11d2e" : "#f4f4f5";
      flaeche([rand(i, s, halb - 0.2), rand(i + 1, s, halb - 0.2), rand(i + 1, s, halb + 1.6), rand(i, s, halb + 1.6)], farbe, 0.06);
    }
    // Start/Ziel: Schachbrett über die ganze Breite
    if (j === 0) {
      const vx = Math.sin(b.h[j]) * 1.5, vy = Math.cos(b.h[j]) * 1.5;
      for (let q = 0; q < 8; q++) {
        const a0 = -halb + (q * BREITE_M) / 8, a1 = a0 + BREITE_M / 8;
        const p0 = rand(i, 1, a0), p1 = rand(i, 1, a1);
        for (let r = 0; r < 2; r++) {
          const v0 = { x: p0.x + vx * r, y: p0.y + vy * r }, v1 = { x: p1.x + vx * r, y: p1.y + vy * r };
          flaeche([v0, v1, { x: v1.x + vx, y: v1.y + vy }, { x: v0.x + vx, y: v0.y + vy }], (q + r) % 2 ? "#111318" : "#f4f4f5", 0.02, false);
        }
      }
    }
  }

  // Kurvennummern im Raum (am Scheitel, außen neben der Strecke, auf einem Pfosten)
  c.textAlign = "center";
  c.textBaseline = "middle";
  for (const m of o.marken ?? []) {
    const i = Math.round(m.i * b.proStelle);
    const s = -(b.kr[wrap(i, b.n)] < 0 ? -1 : 1);
    const p = rand(i, s, halb + 6);
    const fuss = P(p.x, p.y, 0), kopf = P(p.x, p.y, 4);
    if (!fuss || !kopf || kopf.tiefe > 460) continue;
    c.strokeStyle = "rgba(255,255,255,0.5)";
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(fuss.sx, fuss.sy);
    c.lineTo(kopf.sx, kopf.sy);
    c.stroke();
    const r = Math.max(7, Math.min(22, 300 / kopf.tiefe));
    c.fillStyle = m.wichtig ? "#ef4444" : "rgba(13,20,36,0.92)";
    c.strokeStyle = "#ffffff";
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(kopf.sx, kopf.sy - r, r, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "#ffffff";
    c.font = `bold ${Math.round(r * (m.text.length > 2 ? 0.7 : 0.95))}px 'Segoe UI', system-ui, sans-serif`;
    c.fillText(m.text, kopf.sx, kopf.sy - r + 0.5);
  }

  // Autos: Klötze (4,6 × 2 m, 1,1 m hoch); dicht beieinander nebeneinander versetzt, damit man beide sieht
  const lagen = o.autos.map((a) => ({ ...lageBei(b, a.i), farbe: a.farbe, name: a.name }));
  const nah = lagen.length === 2 && Math.hypot(lagen[0].x - lagen[1].x, lagen[0].y - lagen[1].y) < 9;
  const autos = lagen
    .map((a, k) => {
      const versatz = nah ? (k === 0 ? -1.7 : 1.7) : 0;
      const x = a.x + Math.cos(a.h) * versatz, y = a.y - Math.sin(a.h) * versatz;
      return { ...a, x, y, tiefe: P(x, y, 0)?.tiefe ?? -1 };
    })
    .filter((a) => a.tiefe > 0)
    .sort((p, q) => q.tiefe - p.tiefe);
  for (const a of autos) auto(a.x, a.y, a.h, a.farbe, a.name);

  if (o.text) {
    c.textAlign = "left";
    c.textBaseline = "top";
    c.font = "600 13px 'Segoe UI', system-ui, sans-serif";
    const breiteText = c.measureText(o.text).width;
    c.fillStyle = "rgba(10,14,26,0.75)";
    c.fillRect(8, 8, breiteText + 16, 24);
    c.fillStyle = "#ffffff";
    c.fillText(o.text, 16, 13);
  }

  function auto(x: number, y: number, h: number, farbe: string, name?: string) {
    const vorn = { x: Math.sin(h), y: Math.cos(h) }, seite = { x: Math.cos(h), y: -Math.sin(h) };
    const ecke = (l: number, q: number): Pkt => ({ x: x + vorn.x * l + seite.x * q, y: y + vorn.y * l + seite.y * q });
    const unten = [ecke(2.3, -1), ecke(2.3, 1), ecke(-2.3, 1), ecke(-2.3, -1)];
    flaeche(unten.map((p) => ({ x: p.x + 0.35, y: p.y - 0.35 })), "rgba(0,0,0,0.45)", 0.02, false); // Schatten
    const z = 1.1;
    // Seitenwände von hinten nach vorn (die weiter entfernten zuerst), dann das Dach
    const waende = ([[0, 1], [1, 2], [2, 3], [3, 0]] as const)
      .map(([a, e]) => {
        const q = [P(unten[a].x, unten[a].y, 0.05), P(unten[e].x, unten[e].y, 0.05), P(unten[e].x, unten[e].y, z), P(unten[a].x, unten[a].y, z)];
        return { q, tiefe: q.every((p) => p) ? q.reduce((s, p) => s + p!.tiefe, 0) / 4 : -1 };
      })
      .filter((w) => w.tiefe > 0)
      .sort((p, q) => q.tiefe - p.tiefe);
    for (const w of waende) {
      c.fillStyle = farbe;
      c.globalAlpha = 0.7;
      c.beginPath();
      c.moveTo(w.q[0]!.sx, w.q[0]!.sy);
      for (let i = 1; i < 4; i++) c.lineTo(w.q[i]!.sx, w.q[i]!.sy);
      c.closePath();
      c.fill();
      c.globalAlpha = 1;
    }
    const dach = unten.map((p) => P(p.x, p.y, z));
    if (dach.some((p) => !p)) return;
    c.fillStyle = farbe;
    c.strokeStyle = "#0b0c10";
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(dach[0]!.sx, dach[0]!.sy);
    for (let i = 1; i < 4; i++) c.lineTo(dach[i]!.sx, dach[i]!.sy);
    c.closePath();
    c.fill();
    c.stroke();
    // Fahrtrichtung: Keil vorn auf dem Dach
    const sp0 = ecke(2.0, 0), sl = ecke(0.6, -0.6), sr = ecke(0.6, 0.6);
    const spitze = P(sp0.x, sp0.y, z + 0.01), l = P(sl.x, sl.y, z + 0.01), r = P(sr.x, sr.y, z + 0.01);
    if (spitze && l && r) {
      c.fillStyle = "rgba(0,0,0,0.35)";
      c.beginPath();
      c.moveTo(spitze.sx, spitze.sy);
      c.lineTo(l.sx, l.sy);
      c.lineTo(r.sx, r.sy);
      c.closePath();
      c.fill();
    }
    if (name) {
      const kopf = P(x, y, z + 1.6);
      if (kopf && kopf.tiefe < 300) {
        c.textAlign = "center";
        c.textBaseline = "bottom";
        c.font = "600 11px 'Segoe UI', system-ui, sans-serif";
        c.fillStyle = "rgba(10,14,26,0.7)";
        const tw = c.measureText(name).width;
        c.fillRect(kopf.sx - tw / 2 - 5, kopf.sy - 17, tw + 10, 16);
        c.fillStyle = farbe;
        c.fillText(name, kopf.sx, kopf.sy - 2);
      }
    }
  }
}
