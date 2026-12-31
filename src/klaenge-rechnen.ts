// Klänge der GSRA: der Rechenteil. Liefert jeden Klang als zwei Listen von Zahlen, links und rechts, und kennt keinen Browser.
//  * Aufbau: mehrere Stimmen (Holz, Glas, Glocke, Saite, warme Fläche, Bass), dazu der Hall eines gerechneten Raums.
//  * tests/ui/klaenge.test.mjs misst Lautheit, Spitzen, Tonhöhen, Stereo und Klickfreiheit nach.
//  * Abgespielt wird in klaenge.ts, gerechnet im Hintergrund (klaenge-arbeiter.ts).

export type KlangName = "frei" | "verbunden" | "aufgelegt" | "abgelehnt" | "keine-antwort" | "kommt" | "geht" | "raum-rein" | "raum-raus" | "stumm" | "laut"
  | "kamera" | "schirm" | "hand" | "reaktion" | "nachricht" | "anklopfen" | "test";
export interface Klingelton { id: string; name: string; art: string }
export interface Puffer { links: Float32Array; rechts: Float32Array; rate: number; /** Nach so vielen Sekunden beginnt er von vorn (Klingeln, Freizeichen); 0 = einmalig */ takt: number }

/** Wählbare Klingeltöne; jeder hat eine eigene Fassung für Gruppenanrufe */
export const KLINGELTOENE: readonly Klingelton[] = [
  { id: "formation", name: "Formationsrunde", art: "warm und ruhig" },
  { id: "ampel", name: "Startampel", art: "fünf Lichter, dann geht es los" },
  { id: "boxenfunk", name: "Boxenfunk", art: "kurz und gezupft" },
  { id: "ueberholspur", name: "Überholspur", art: "schnell und treibend" },
  { id: "nacht", name: "Nachtrennen", art: "leise Glocken, viel Raum" },
  { id: "ziel", name: "Zielflagge", art: "hell und feierlich" },
];
export const KLAENGE: readonly KlangName[] = ["frei", "verbunden", "aufgelegt", "abgelehnt", "keine-antwort", "kommt", "geht", "raum-rein", "raum-raus", "stumm", "laut", "kamera", "schirm", "hand", "reaktion", "nachricht", "anklopfen", "test"];

// ---------------------------------------------------------------------------------------------------------------------
// Stimmen
// ---------------------------------------------------------------------------------------------------------------------
const ZWEIPI = Math.PI * 2;
const hertz = (note: number) => 440 * 2 ** ((note - 69) / 12);

/** Zufall mit festem Anfang: Derselbe Klang ist überall und immer gleich */
function zufall(start: number): () => number {
  let a = start >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1; };
}

/** Sinus aus einer Tabelle; x zählt in ganzen Schwingungen */
const TAFEL = 8192, sinustafel = Float64Array.from({ length: TAFEL + 1 }, (_, i) => Math.sin((ZWEIPI * i) / TAFEL));
function sinus(x: number): number { const y = (x - Math.floor(x)) * TAFEL, i = y | 0, a = sinustafel[i]; return a + (sinustafel[i + 1] - a) * (y - i); }

/** Zwei Spuren trocken, zwei gehen in den Hall */
class Pult {
  readonly rate: number; readonly l: Float64Array; readonly r: Float64Array; readonly hl: Float64Array; readonly hr: Float64Array;
  private saat = 7;
  constructor(sekunden: number, rate: number) {
    const n = Math.ceil(sekunden * rate);
    this.rate = rate;
    this.l = new Float64Array(n); this.r = new Float64Array(n); this.hl = new Float64Array(n); this.hr = new Float64Array(n);
  }
  neuerZufall(): () => number { this.saat = (this.saat * 1103515245 + 12345) >>> 0; return zufall(this.saat); }
  /** Länge für eine Stimme ab „start“: höchstens „sekunden“, nie über das Ende hinaus */
  platz(start: number, sekunden: number): Float64Array { return new Float64Array(Math.max(0, Math.min(this.l.length - Math.round(start * this.rate), Math.ceil(sekunden * this.rate)))); }
  /** Eine fertige Stimme hineinmischen: pan −1 (links) bis 1 (rechts), hall 0 bis 1. Die letzten 20 ms blenden aus */
  lege(start: number, v: Float64Array, pan: number, hall: number): void {
    const ab = Math.round(start * this.rate), n = v.length, [gl, gr] = seiten(pan), aus = Math.min(n, Math.round(0.02 * this.rate)), { l, r, hl, hr } = this;
    for (let i = n - aus; i < n; i++) v[i] *= (n - 1 - i) / aus;
    for (let i = 0, j = ab; i < n; i++, j++) { const a = v[i] * gl, b = v[i] * gr; l[j] += a; r[j] += b; hl[j] += a * hall; hr[j] += b * hall; }
  }
}
const seiten = (pan: number): [number, number] => { const w = (Math.max(-1, Math.min(1, pan)) + 1) * Math.PI / 4; return [Math.cos(w) * Math.SQRT2 * 0.7071, Math.sin(w) * Math.SQRT2 * 0.7071]; };
/** Weicher Anfang ohne Knacken */
const anfang = (t: number, dauer: number) => (t >= dauer ? 1 : 0.5 - 0.5 * Math.cos((Math.PI * t) / dauer));

interface Wie { laut?: number; pan?: number; hall?: number; kurz?: number }

/** Obertöne, die jeder für sich ausklingen – der Grundbaustein für Marimba und Glocke */
function obertoene(p: Pult, start: number, hz: number, teile: readonly (readonly [mal: number, staerke: number, ausklang: number])[], an: number, o: Wie): void {
  const { rate } = p, kurz = (o.kurz ?? 1) * Math.min(1.5, Math.sqrt(440 / hz)), v = p.platz(start, Math.max(...teile.map((t) => t[2])) * kurz * 7);
  for (const [mal, staerke, ausklang] of teile) {
    const f = hz * mal;
    if (f > rate * 0.42) continue;
    const tau = ausklang * kurz, n = Math.min(v.length, Math.ceil(tau * 7 * rate)), schritt = (ZWEIPI * f) / rate, fall = Math.exp(-1 / (tau * rate)), c = Math.cos(schritt) * fall, s = Math.sin(schritt) * fall;
    let x = staerke * (o.laut ?? 1) * Math.min(1, (6500 / f) ** 2), y = 0; // ganz oben sanfter: klingt nach Holz statt nach Klick
    for (let i = 0; i < n; i++) { v[i] += y; const nx = x * c - y * s; y = x * s + y * c; x = nx; }
  }
  weichAn(v, an * rate);
  p.lege(start, v, o.pan ?? 0, o.hall ?? 0.3);
}
const weichAn = (v: Float64Array, proben: number) => { const n = Math.min(v.length, Math.ceil(proben)); for (let i = 0; i < n; i++) v[i] *= anfang(i, proben); };
/** Holz mit weichem Schlägel: runder Grundton, kurzer zweiter Ton zwei Oktaven höher */
function marimba(p: Pult, start: number, note: number, o: Wie = {}): void {
  obertoene(p, start, hertz(note), [[1, 1, 0.34], [2, 0.07, 0.2], [3.98, 0.24, 0.085], [9.6, 0.05, 0.028]], 0.0035, o);
  anschlag(p, start, 1500, 0.05 * (o.laut ?? 1), o.pan ?? 0);
}
/** Das ganz kurze „Tock“ des Schlägels, stark geglättet */
function anschlag(p: Pult, start: number, hz: number, laut: number, pan: number): void {
  const { rate } = p, z = p.neuerZufall(), v = p.platz(start, 0.03), a = 1 - Math.exp((-ZWEIPI * hz) / rate);
  let x = 0, y = 0;
  for (let i = 0; i < v.length; i++) { x += a * (z() - x); y += a * (x - y); v[i] = y * laut * 5 * Math.exp(-i / rate / 0.006); }
  weichAn(v, 0.003 * rate);
  p.lege(start, v, pan, 0.2);
}
/** Glas: weiche elektrische Glocke (Frequenzmodulation), zwei leicht verstimmte Hälften links und rechts */
function glas(p: Pult, start: number, note: number, o: Wie = {}): void {
  const { rate } = p, hz = hertz(note), laut = (o.laut ?? 1) * 0.62 * 0.72, tau = 0.62 * (o.kurz ?? 1) * Math.min(1.5, Math.sqrt(440 / hz)), biegung = (0.95 * Math.min(1, (680 / hz) ** 0.95)) / ZWEIPI;
  const f0 = Math.exp(-1 / (tau * rate)), f1 = Math.exp(-1 / (0.11 * rate)), f2 = Math.exp(-1 / (0.5 * rate)), f3 = Math.exp(-1 / (0.3 * rate));
  for (const [cent, seite] of [[-2.6, -0.42], [2.6, 0.42]] as const) {
    const w = (hz * 2 ** (cent / 1200)) / rate, v = p.platz(start, tau * 6.5);
    let ph = 0, h = laut, b1 = biegung, b2 = 0.22 / ZWEIPI, b3 = 0.12;
    for (let i = 0; i < v.length; i++) {
      v[i] = h * (sinus(ph + b1 * sinus(ph * 4) + b2 * sinus(ph)) + b3 * sinus(ph * 2));
      ph += w; h *= f0; b1 *= f1; b2 *= f2; b3 *= f3;
    }
    weichAn(v, 0.005 * rate);
    p.lege(start, v, (o.pan ?? 0) + seite, o.hall ?? 0.42);
  }
}
/** Glocke: lange, leicht schwebende Obertöne */
function glocke(p: Pult, start: number, note: number, o: Wie = {}): void {
  const hz = hertz(note), l = (o.laut ?? 1) * 0.5, pan = o.pan ?? 0;
  for (const [cent, seite] of [[-1.8, -0.5], [1.8, 0.5]] as const) obertoene(p, start, hz * 2 ** (cent / 1200), [[0.5, 0.1, 0.9], [1, 0.8, 1.05], [2, 0.3, 0.62], [3, 0.12, 0.34], [4.21, 0.07, 0.2], [5.43, 0.035, 0.12]], 0.006, { ...o, laut: l, pan: pan + seite, hall: o.hall ?? 0.5 });
}
/** Fläche: warmer, breiter Klangteppich unter der Melodie */
function flaeche(p: Pult, start: number, dauer: number, noten: readonly number[], laut: number, an = 0.35, ab = 0.8): void {
  const { rate } = p;
  for (const [k, cent] of [-7, 0, 7].entries()) {
    const v = p.platz(start, dauer + ab), n = v.length, langsam = (0.17 + 0.05 * k) / rate;
    for (const [j, note] of noten.entries()) {
      const hz = hertz(note) * 2 ** (cent / 1200), phase = j * 1.7 + k * 2.3;
      for (let m = 1; m <= 4 && hz * m < 3400; m++) {
        const schritt = (ZWEIPI * hz * m) / rate, c = Math.cos(schritt), s = Math.sin(schritt), g = (laut * 0.3) / m ** 1.9 / Math.sqrt(noten.length);
        let x = Math.cos(phase * m) * g, y = Math.sin(phase * m) * g;
        for (let i = 0; i < n; i++) { v[i] += y; const nx = x * c - y * s; y = x * s + y * c; x = nx; }
      }
    }
    const leiser = dauer * rate;
    for (let i = 0; i < n; i++) v[i] *= (1 + 0.18 * sinus(langsam * i + k * 0.16)) * (i > leiser ? 0.5 + 0.5 * Math.cos((Math.PI * (i - leiser)) / (ab * rate)) : 1);
    weichAn(v, an * rate);
    p.lege(start, v, (k - 1) * 0.85, 0.35);
  }
}
/** Bass: rund, mit etwas Oberton, damit ihn auch kleine Lautsprecher zeigen */
const bass = (p: Pult, start: number, note: number, laut = 0.5, kurz = 1) => obertoene(p, start, hertz(note), [[1, 0.8, 0.5], [2, 0.3, 0.32], [3, 0.1, 0.16]], 0.012, { laut, hall: 0.06, kurz: kurz * 0.7 });
/** Gezupfte Saite: Ihre Schwingung läuft im Kreis und wird dabei weicher */
function zupf(p: Pult, start: number, note: number, o: Wie = {}): void {
  const { rate } = p, hz = hertz(note), z = p.neuerZufall();
  const tau = 0.42 * (o.kurz ?? 1) * Math.min(1.6, Math.sqrt(520 / hz)), v = p.platz(start, tau * 7);
  // Die Glättung im Kreis (halb/halb mit dem Nachbarn) dauert selbst eine halbe Probe, der Rest macht die Tonhöhe genau
  const lang = rate / hz - 0.5, ganz = Math.floor(lang - 0.2), bruch = lang - ganz, all = (1 - bruch) / (1 + bruch), ring = new Float64Array(ganz), zurueck = Math.exp(-1 / (tau * hz));
  // Anfang: die Form einer Saite, die auf gut einem Viertel gezupft wird, und eine Spur Rauschen vom Finger
  for (let m = 1; m <= 14 && hz * m < 6500; m++) for (let i = 0; i < ganz; i++) ring[i] += (Math.sin(m * Math.PI * 0.27) / m ** 1.3) * Math.sin((ZWEIPI * m * i) / ganz);
  let glatt = 0, mittel = 0;
  for (let i = 0; i < ganz; i++) { glatt += 0.25 * (z() - glatt); ring[i] += glatt * 0.16 * Math.sin((Math.PI * i) / ganz); mittel += ring[i] / ganz; }
  let kraft = 1e-12;
  for (let i = 0; i < ganz; i++) { ring[i] -= mittel; kraft += ring[i] ** 2 / ganz; }
  const g = ((o.laut ?? 1) * 0.5) / Math.sqrt(kraft);
  let platz = 0, letzter = ring[ganz - 1], ax = 0, ay = 0;
  for (let i = 0; i < v.length; i++) {
    const wert = ring[platz], m = 0.5 * (wert + letzter) * zurueck;
    letzter = wert;
    ay = all * (m - ay) + ax; ax = m; // Allpass: Bruchteile einer Probe
    ring[platz] = ay;
    if (++platz === ganz) platz = 0;
    v[i] = wert * g;
  }
  weichAn(v, 0.006 * rate);
  p.lege(start, v, o.pan ?? 0, o.hall ?? 0.32);
}
/** Hauch: gefärbtes Rauschen, das nach oben oder unten zieht */
function hauch(p: Pult, start: number, dauer: number, von: number, bis: number, laut: number): void {
  for (const seite of [-0.8, 0.8]) {
    const z = p.neuerZufall(), v = p.platz(start, dauer), n = v.length;
    let tief = 0, band = 0, x = 0, y = 0; // x und y nehmen das Zischen ganz oben heraus
    for (let i = 0; i < n; i++) {
      const t = i / n, f = 2 * Math.sin((Math.PI * von * (bis / von) ** t) / p.rate), hoch = z() - tief - 0.55 * band;
      band += f * hoch; tief += f * band;
      x += 0.36 * (band - x); y += 0.36 * (x - y);
      v[i] = y * laut * 1.15 * Math.sin(Math.PI * t ** 0.8) ** 2;
    }
    p.lege(start, v, seite, 0.4);
  }
}
/** Tupfer: kurzer Ton, der nach oben oder unten gleitet (Seifenblase, weicher Druck) */
function tupfer(p: Pult, start: number, von: number, bis: number, dauer: number, laut: number, pan = 0): void {
  const { rate } = p, v = p.platz(start, dauer * 4);
  let ph = 0;
  for (let i = 0; i < v.length; i++) { const t = i / rate; ph += (bis + (von - bis) * Math.exp(-t / (dauer * 0.45))) / rate; v[i] = sinus(ph) * laut * Math.exp(-t / (dauer * 0.55)); }
  weichAn(v, 0.004 * rate);
  p.lege(start, v, pan, 0.22);
}
/** Besen: ganz leiser Takt für die Gruppe */
function besen(p: Pult, start: number, laut: number, pan: number): void {
  const z = p.neuerZufall(), v = p.platz(start, 0.1), f = 2 * Math.sin((Math.PI * 3600) / p.rate);
  let tief = 0, band = 0, x = 0;
  for (let i = 0; i < v.length; i++) { band += f * (z() - tief - 0.8 * band); tief += f * band; x += 0.4 * (band - x); v[i] = x * laut * 1.2 * Math.exp(-i / p.rate / 0.022); }
  weichAn(v, 0.012 * p.rate);
  p.lege(start, v, pan, 0.15);
}

// ---------------------------------------------------------------------------------------------------------------------
// Hall, Lautheit
// ---------------------------------------------------------------------------------------------------------------------
/** Schnelle Fourier-Transformation an Ort und Stelle (Länge: Zweierpotenz) */
let drehung: { n: number; cos: Float64Array; sin: Float64Array } | null = null;
function fourier(re: Float64Array, im: Float64Array, zurueck = false): void {
  const n = re.length;
  // Drehfaktoren je Stufe hintereinander (Stufe mit halber Länge h liegt ab h): so liest der Rechner sie der Reihe nach
  if (drehung?.n !== n) {
    const cos = new Float64Array(n), sin = new Float64Array(n);
    for (let h = 1; h < n; h <<= 1) for (let k = 0; k < h; k++) { cos[h + k] = Math.cos((Math.PI * k) / h); sin[h + k] = Math.sin((Math.PI * k) / h); }
    drehung = { n, cos, sin };
  }
  const { cos, sin } = drehung, richtung = zurueck ? 1 : -1;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) { const a = re[i]; re[i] = re[j]; re[j] = a; const c = im[i]; im[i] = im[j]; im[j] = c; }
  }
  for (let h = 1; h < n; h <<= 1) for (let i = 0; i < n; i += h << 1) for (let k = 0; k < h; k++) {
    const a = i + k, b = a + h, c = cos[h + k], s = richtung * sin[h + k], x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
    re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
  }
  if (zurueck) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
/** Antwort eines gerechneten Raums: frühe Echos, dann dichtes Rauschen, das ausklingt und dabei dunkler wird */
function raum(sekunden: number, rate: number): [Float64Array, Float64Array] {
  const n = Math.ceil(sekunden * 1.15 * rate), aus: Float64Array[] = [];
  for (const [seite, saat] of [[0, 911], [1, 2411]] as const) {
    const z = zufall(saat), d = new Float64Array(n), vor = Math.round((0.011 + seite * 0.002) * rate);
    let u = 0, v = 0, tiefe = 0;
    for (let i = vor; i < n; i++) {
      const t = (i - vor) / rate, a = 1 - Math.exp((-ZWEIPI * (1100 + 6200 * Math.exp((-3.2 * t) / sekunden))) / rate);
      u += a * (z() - u); v += a * (u - v);
      tiefe += 0.02 * (v - tiefe); // Mulm heraus
      d[i] = (v - tiefe) * Math.exp((-6.9 * t) / sekunden) * anfang(t, 0.012);
    }
    let kraft = 0;
    for (const x of d) kraft += x * x;
    const g = 1 / Math.sqrt(kraft);
    for (let i = 0; i < n; i++) d[i] *= g;
    for (const [ms, staerke] of [[13, 0.2], [21, -0.15], [29, 0.12], [41, 0.09]]) { const i = Math.round(((ms + seite * 3.7) / 1000) * rate); if (i < n) d[i] += staerke; }
    const ende = Math.round(0.05 * rate);
    for (let i = 0; i < ende; i++) d[n - 1 - i] *= i / ende;
    aus.push(d);
  }
  return [aus[0], aus[1]];
}
const raeume = new Map<string, { n: number; re: Float64Array; im: Float64Array }>();
/** Hall dazu: Faltung mit der Raumantwort, in Stücken (kleine Stücke bleiben im schnellen Speicher des Rechners).
 *  Links und rechts reisen als eine Zahl durch die Transformation: halbe Arbeit */
function verhallen(p: Pult, sekunden: number, menge: number): void {
  const name = `${sekunden}/${p.rate}`;
  if (!raeume.has(name)) {
    const [al, ar] = raum(sekunden, p.rate);
    let g = 1;
    while (g < al.length * 1.7) g <<= 1;
    const re = new Float64Array(g), im = new Float64Array(g);
    re.set(al); im.set(ar);
    fourier(re, im);
    raeume.set(name, { n: al.length, re, im });
  }
  const { n: lang, re: hre, im: him } = raeume.get(name)!, g = hre.length, n = p.l.length, stueck = g - lang;
  for (let ab = 0; ab < n; ab += stueck) {
    const re = new Float64Array(g), im = new Float64Array(g), xre = new Float64Array(g), xim = new Float64Array(g);
    re.set(p.hl.subarray(ab, ab + stueck)); im.set(p.hr.subarray(ab, ab + stueck));
    fourier(re, im);
    for (let i = 0; i < g; i++) {
      const j = (g - i) & (g - 1);
      // Aus der gemeinsamen Transformierten wieder links und rechts machen, einzeln falten, wieder zusammenlegen
      const lr = 0.5 * (re[i] + re[j]), li = 0.5 * (im[i] - im[j]), rr = 0.5 * (im[i] + im[j]), ri = 0.5 * (re[j] - re[i]);
      const alr = 0.5 * (hre[i] + hre[j]), ali = 0.5 * (him[i] - him[j]), arr = 0.5 * (him[i] + him[j]), ari = 0.5 * (hre[j] - hre[i]);
      xre[i] = lr * alr - li * ali - (rr * ari + ri * arr); xim[i] = lr * ali + li * alr + (rr * arr - ri * ari);
    }
    fourier(xre, xim, true);
    for (let i = 0; i < g && ab + i < n; i++) { p.l[ab + i] += xre[i] * menge; p.r[ab + i] += xim[i] * menge; }
  }
}

/** Empfundene Lautstärke nach ITU-R BS.1770: der lauteste Moment von 0,4 Sekunden, in LUFS */
export function lautheit(kanaele: readonly ArrayLike<number>[], rate: number): number {
  const filter = (b: readonly number[], a: readonly number[]) => { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; return (x: number) => { const y = b[0] * x + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; }; };
  const hoehen = () => { const K = Math.tan((Math.PI * 1681.974450955533) / rate), Q = 0.7071752369554196, V = 10 ** (3.999843853973347 / 20), Vb = V ** 0.4996667741545416, n = 1 + K / Q + K * K; return filter([(V + (Vb * K) / Q + K * K) / n, (2 * (K * K - V)) / n, (V - (Vb * K) / Q + K * K) / n], [(2 * (K * K - 1)) / n, (1 - K / Q + K * K) / n]); };
  const tiefen = () => { const K = Math.tan((Math.PI * 38.13547087602444) / rate), Q = 0.5003270373238773, n = 1 + K / Q + K * K; return filter([1, -2, 1], [(2 * (K * K - 1)) / n, (1 - K / Q + K * K) / n]); };
  const block = Math.round(0.05 * rate), summen: number[] = [];
  for (const d of kanaele) {
    const h = hoehen(), t = tiefen();
    for (let i = 0; i < d.length; i++) { const y = t(h(d[i])), b = Math.floor(i / block); summen[b] = (summen[b] ?? 0) + y * y; }
  }
  let groesste = 1e-12;
  for (let i = 0; i < Math.max(1, summen.length - 7); i++) { let s = 0; for (let k = i; k < Math.min(summen.length, i + 8); k++) s += summen[k]; groesste = Math.max(groesste, s / (8 * block)); }
  return -0.691 + 10 * Math.log10(groesste);
}

const SPITZE = 10 ** (-2 / 20); // höchstens −2 dBFS, damit auch zwischen den Proben nichts übersteuert
/** Fertig machen: Gleichanteil weg, weiches Ende, gewünschte Lautheit, Spitze gedeckelt */
function fertig(p: Pult, lufs: number, takt = 0): Puffer {
  const n = p.l.length, links = new Float32Array(n), rechts = new Float32Array(n), a = Math.exp((-ZWEIPI * 32) / p.rate), aus = Math.round(Math.min(0.4, (0.25 * n) / p.rate) * p.rate);
  for (const [von, nach] of [[p.l, links], [p.r, rechts]] as const) {
    let x1 = 0, y1 = 0;
    for (let i = 0; i < n; i++) { y1 = a * (y1 + von[i] - x1); x1 = von[i]; nach[i] = y1 * (i > n - aus ? 0.5 + 0.5 * Math.cos((Math.PI * (i - n + aus)) / (aus - 1)) : 1); }
  }
  // Beim Klingeln überlappt das Ausklingen den nächsten Durchgang: Gemessen wird, was wirklich zu hören ist
  const hoerbar = takt ? schleife({ links, rechts, rate: p.rate, takt }) : { links, rechts };
  let spitze = 1e-9;
  for (const d of [hoerbar.links, hoerbar.rechts]) for (const x of d) spitze = Math.max(spitze, Math.abs(x));
  const g = Math.min(10 ** ((lufs - lautheit([hoerbar.links, hoerbar.rechts], p.rate)) / 20), SPITZE / spitze);
  for (let i = 0; i < n; i++) { links[i] *= g; rechts[i] *= g; }
  return { links, rechts, rate: p.rate, takt };
}
/** Für endloses Klingeln: erst ein Durchgang, danach einer, in den das Ausklingen des vorigen schon hineinreicht.
 *  Wiederholt wird der zweite Teil (ab „takt“), auf die Probe genau und ohne Zeitgeber */
export function schleife(p: Puffer): Puffer {
  const t = Math.round(p.takt * p.rate), links = new Float32Array(t * 2), rechts = new Float32Array(t * 2);
  for (const [von, nach] of [[p.links, links], [p.rechts, rechts]] as const) for (let i = 0; i < von.length; i++) {
    if (i < t) nach[i] += von[i];
    nach[t + (i % t)] += von[i];
  }
  return { links, rechts, rate: p.rate, takt: t / p.rate };
}

// ---------------------------------------------------------------------------------------------------------------------
// Melodien. Zahlen sind Noten (69 = a, 440 Hz); Zeiten in Achteln
// ---------------------------------------------------------------------------------------------------------------------
type Akkord = { ab: number; lang: number; bass: number; noten: readonly number[] };
interface Stueck { bpm: number; achtel: number; akkorde: readonly Akkord[]; spielen: (p: Pult, z: (achtel: number) => number) => void }
const teppich = (p: Pult, z: (a: number) => number, s: Pick<Stueck, "akkorde">, laut: number, tief = 0.42) => { for (const a of s.akkorde) { flaeche(p, z(a.ab), z(a.ab + a.lang) - z(a.ab) - 0.1, a.noten, laut); bass(p, z(a.ab), a.bass, tief); } };

const STUECKE: Record<string, Stueck> = {
  formation: { bpm: 96, achtel: 16, akkorde: [{ ab: 0, lang: 8, bass: 38, noten: [57, 61, 66] }, { ab: 8, lang: 8, bass: 43, noten: [59, 62, 66] }],
    spielen(p, z) {
      teppich(p, z, this, 0.3);
      for (const [a, note, laut, pan] of [[0, 74, 0.9, -0.2], [1, 81, 0.8, 0.15], [2, 88, 0.62, 0.35], [3, 85, 0.85, 0.1], [5, 81, 0.7, -0.15], [6, 78, 0.75, -0.3], [8, 74, 0.85, -0.2], [9, 83, 0.8, 0.15], [10, 90, 0.58, 0.35], [11, 86, 0.85, 0.1], [13, 81, 0.7, -0.15], [14, 76, 0.7, -0.3]] as const) {
        glas(p, z(a), note, { laut: laut * 0.6, pan });
        marimba(p, z(a), note, { laut: laut * 0.55, pan });
      }
      for (const [a, note] of [[4, 69], [7, 69], [12, 71], [15, 69]] as const) marimba(p, z(a), note, { laut: 0.24, pan: 0.45 });
    } },
  ampel: { bpm: 140, achtel: 21, akkorde: [{ ab: 0, lang: 10, bass: 38, noten: [57, 62] }, { ab: 12, lang: 8, bass: 38, noten: [57, 61, 64, 66] }],
    spielen(p, z) {
      [62, 69, 76, 83, 90].forEach((note, i) => { glas(p, z(i * 2), note, { laut: 0.72 - i * 0.05, pan: -0.5 + i * 0.25, kurz: 1.1 }); marimba(p, z(i * 2), note, { laut: 0.5, pan: -0.5 + i * 0.25 }); bass(p, z(i * 2), 38, 0.24, 0.5); });
      hauch(p, z(10), z(2.2), 420, 2600, 0.2);
      flaeche(p, z(12), z(5), [57, 61, 64, 66], 0.42, 0.06, 1);
      bass(p, z(12), 38, 0.62);
      [74, 78, 81, 85, 88, 93].forEach((note, i) => { glas(p, z(12) + i * 0.052, note, { laut: 0.52, pan: -0.5 + i * 0.2, kurz: 1.3 }); glocke(p, z(12) + i * 0.052, note, { laut: 0.24, pan: 0.5 - i * 0.2 }); });
      for (const [a, note] of [[15, 81], [16, 85], [17.5, 88]] as const) marimba(p, z(a), note, { laut: 0.4, pan: 0.2 });
    } },
  boxenfunk: { bpm: 112, achtel: 16, akkorde: [{ ab: 0, lang: 8, bass: 40, noten: [59, 63, 68] }, { ab: 8, lang: 8, bass: 37, noten: [59, 64, 68] }],
    spielen(p, z) {
      teppich(p, z, this, 0.2, 0.4);
      for (const [a, note, laut, pan] of [[0, 76, 1, -0.35], [1, 83, 0.95, 0.35], [2, 80, 0.5, 0], [4, 76, 0.95, -0.35], [5, 83, 0.9, 0.35], [6, 90, 0.7, 0.1], [8, 76, 1, -0.35], [9, 85, 0.95, 0.35], [10, 80, 0.5, 0], [12, 87, 0.8, 0.3], [13, 83, 0.8, -0.1]] as const) {
        zupf(p, z(a), note, { laut: laut * 0.62, pan });
        marimba(p, z(a), note, { laut: laut * 0.32, pan: -pan });
      }
      for (const a of [3, 7, 11, 15]) zupf(p, z(a), a < 8 ? 64 : 61, { laut: 0.3, pan: 0.2, kurz: 0.6 });
    } },
  ueberholspur: { bpm: 124, achtel: 16, akkorde: [{ ab: 0, lang: 8, bass: 42, noten: [57, 61, 64] }, { ab: 8, lang: 8, bass: 38, noten: [57, 61, 66] }],
    spielen(p, z) {
      for (const a of this.akkorde) flaeche(p, z(a.ab), z(7), a.noten, 0.26, 0.1);
      const lauf = [[73, 76, 80, 85, 81, 80, 76, 80], [73, 78, 81, 85, 88, 85, 81, 78]];
      for (let i = 0; i < 32; i++) {
        const betont = i % 16 === 0 || i % 16 === 6 || i % 16 === 12 || i % 16 === 3, note = lauf[i < 16 ? 0 : 1][i % 8];
        glas(p, z(i / 2), note, { laut: betont ? 0.6 : 0.32, pan: Math.sin(i * 0.8) * 0.6, kurz: 0.42, hall: 0.36 });
        if (betont) marimba(p, z(i / 2), note, { laut: 0.55, pan: 0 });
      }
      for (let a = 0; a < 16; a++) { bass(p, z(a), a < 8 ? 42 : 38, a % 2 ? 0.26 : 0.46, 0.34); besen(p, z(a + 0.5), 0.09, a % 2 ? 0.5 : -0.5); }
      for (const [a, note] of [[0, 85], [3, 88], [6, 92], [8, 90], [11, 88], [14, 85]] as const) glocke(p, z(a), note, { laut: 0.26, kurz: 0.6 });
    } },
  nacht: { bpm: 74, achtel: 16, akkorde: [{ ab: 0, lang: 8, bass: 35, noten: [54, 59, 62, 69] }, { ab: 8, lang: 8, bass: 43, noten: [55, 59, 62, 66] }],
    spielen(p, z) {
      teppich(p, z, this, 0.44, 0.36);
      for (const [a, note, laut, pan] of [[0, 78, 0.9, -0.3], [1.5, 85, 0.75, 0.3], [3, 83, 0.85, 0], [5, 88, 0.5, 0.45], [8, 78, 0.85, 0.3], [9.5, 86, 0.75, -0.3], [11, 85, 0.85, 0], [13, 81, 0.6, -0.45]] as const) glocke(p, z(a), note, { laut: laut * 0.95, pan });
      for (const [a, note] of [[4, 90], [7, 93], [12, 90], [15, 88]] as const) glas(p, z(a), note, { laut: 0.14, pan: a % 8 > 5 ? 0.6 : -0.6, hall: 0.7 });
    } },
  ziel: { bpm: 108, achtel: 16, akkorde: [{ ab: 0, lang: 4, bass: 43, noten: [59, 62, 67] }, { ab: 4, lang: 4, bass: 48, noten: [60, 62, 67] }, { ab: 8, lang: 4, bass: 40, noten: [59, 62, 67] }, { ab: 12, lang: 4, bass: 38, noten: [57, 62, 67] }],
    spielen(p, z) {
      teppich(p, z, this, 0.36, 0.5);
      for (const [a, note, laut] of [[0, 74, 0.8], [1, 79, 0.85], [2, 83, 0.9], [3, 86, 0.95], [4, 88, 1], [6, 86, 0.75], [8, 83, 0.85], [9, 86, 0.85], [10, 91, 1], [12, 88, 0.8], [13, 86, 0.85], [14, 81, 0.7]] as const) {
        marimba(p, z(a), note, { laut: laut * 0.6, pan: (note - 82) / 22 });
        glocke(p, z(a), note, { laut: laut * 0.5, pan: (82 - note) / 22, kurz: 0.7 });
        glas(p, z(a), note - 12, { laut: laut * 0.22, kurz: 0.6 });
      }
      for (const a of [0, 4, 8, 12]) besen(p, z(a), 0.1, 0);
    } },
};

/** Gruppenanruf: dieselben Akkorde, aber mehrere Stimmen gleichzeitig – links ruft das Holz im Dreiklang, rechts antwortet Glas eine
 *  Oktave höher, darunter laufen Bass und Besen. So hört man sofort: Hier ruft eine ganze Gruppe */
function gruppenSatz(p: Pult, s: Stueck, sechzehntel: number): void {
  s.akkorde.slice(0, 2).forEach((a, k) => {
    const z = (n: number) => (k * 16 + n) * sechzehntel, hoch = a.noten.slice(-3).map((n) => n + 12), oben = hoch.length < 3 ? [...hoch, hoch[0] + 12] : hoch;
    flaeche(p, z(0), 14 * sechzehntel, a.noten, 0.24, 0.12);
    for (const [n, laut] of [[0, 0.62], [3, 0.5], [6, 0.58]] as const) oben.forEach((note, i) => marimba(p, z(n) + i * 0.006, note, { laut: laut * 0.72, pan: -0.42 + i * 0.12, kurz: 0.75 }));
    for (const [n, laut] of [[8, 0.6], [11, 0.5]] as const) oben.forEach((note, i) => glas(p, z(n) + i * 0.006, note + 12, { laut: laut * 0.95, pan: 0.62 - i * 0.12, kurz: 0.75 }));
    zupf(p, z(14), oben[1] + 12, { laut: 0.5, pan: 0.45 });
    for (const [n, laut] of [[0, 0.6], [6, 0.42], [8, 0.5], [14, 0.34]] as const) bass(p, z(n), a.bass, laut, 0.45);
    for (let n = 2; n < 16; n += 4) besen(p, z(n), 0.16, n % 8 === 2 ? -0.4 : 0.4);
  });
}
/** Einen Klingelton rechnen; „gruppe“ ist die Fassung für Gruppenanrufe */
export function klingeltonRechnen(melodie: string, gruppe: boolean, rate: number): Puffer {
  const s = STUECKE[melodie] ?? STUECKE.formation;
  if (gruppe) {
    const sechzehntel = 60 / Math.max(104, Math.min(126, s.bpm * 1.12)) / 4, takt = sechzehntel * 36, p = new Pult(takt + 1.6, rate);
    gruppenSatz(p, s, sechzehntel);
    verhallen(p, 1.1, 0.75);
    return fertig(p, -17, takt);
  }
  const achtel = 30 / s.bpm, takt = achtel * (s.achtel + (s.achtel === 16 ? 2 : 0)), p = new Pult(takt + 2.2, rate);
  s.spielen(p, (a) => a * achtel);
  verhallen(p, melodie === "nacht" ? 2.4 : 1.6, 0.85);
  return fertig(p, -17, takt);
}

/** Die kurzen Klänge: Länge in Sekunden, Lautheit, Hall und was gespielt wird */
const KURZ: Record<KlangName, { lang: number; lufs: number; raum: number; menge: number; takt?: number; spielen: (p: Pult) => void }> = {
  frei: { lang: 4.2, lufs: -27, raum: 1.6, menge: 0.9, takt: 4, spielen(p) { flaeche(p, 0, 0.9, [57, 62, 66], 0.17, 0.25, 0.9); glas(p, 0, 69, { laut: 0.7, pan: -0.25 }); glas(p, 0.32, 76, { laut: 0.62, pan: 0.25 }); glas(p, 0.8, 74, { laut: 0.45 }); } },
  verbunden: { lang: 1.9, lufs: -22, raum: 1.1, menge: 0.8, spielen(p) { [69, 74, 78, 81].forEach((n, i) => { glas(p, i * 0.075, n, { laut: 0.55 + i * 0.08, pan: -0.45 + i * 0.3 }); marimba(p, i * 0.075, n, { laut: 0.4, pan: -0.45 + i * 0.3 }); }); flaeche(p, 0.05, 0.45, [57, 62, 66], 0.35, 0.12, 0.6); bass(p, 0.22, 50, 0.4); } },
  aufgelegt: { lang: 1.5, lufs: -23, raum: 0.9, menge: 0.7, spielen(p) { [[78, 0.7], [74, 0.62], [69, 0.6]].forEach(([n, l], i) => { glas(p, i * 0.11, n, { laut: l * 0.8, pan: 0.35 - i * 0.35, kurz: 0.7 }); marimba(p, i * 0.11, n - 12, { laut: l * 0.5 }); }); tupfer(p, 0.22, 190, 88, 0.12, 0.5); } },
  abgelehnt: { lang: 1.6, lufs: -23, raum: 0.9, menge: 0.65, spielen(p) { marimba(p, 0, 74, { laut: 0.8, pan: -0.2 }); marimba(p, 0.17, 71, { laut: 0.8, pan: 0.1 }); marimba(p, 0.36, 66, { laut: 0.8, pan: 0 }); flaeche(p, 0, 0.5, [54, 59, 62], 0.3, 0.1, 0.6); } },
  "keine-antwort": { lang: 1.9, lufs: -23, raum: 1.2, menge: 0.75, spielen(p) { for (const [t, n, l] of [[0, 76, 0.8], [0.2, 76, 0.55], [0.46, 69, 0.75]] as const) glas(p, t, n, { laut: l, pan: t ? 0.15 : -0.15 }); flaeche(p, 0.4, 0.4, [57, 62, 64], 0.3, 0.15, 0.7); } },
  kommt: { lang: 1.3, lufs: -24, raum: 0.8, menge: 0.65, spielen(p) { zupf(p, 0, 76, { laut: 0.7, pan: -0.3 }); zupf(p, 0.1, 81, { laut: 0.8, pan: 0.3 }); glas(p, 0.1, 88, { laut: 0.16, hall: 0.6 }); } },
  geht: { lang: 1.3, lufs: -25, raum: 0.8, menge: 0.65, spielen(p) { zupf(p, 0, 81, { laut: 0.75, pan: 0.3 }); zupf(p, 0.1, 74, { laut: 0.7, pan: -0.3 }); } },
  "raum-rein": { lang: 1.9, lufs: -22, raum: 1.3, menge: 0.8, spielen(p) { hauch(p, 0, 0.5, 380, 1900, 0.32); [62, 69, 76, 81].forEach((n, i) => glas(p, 0.1 + i * 0.07, n, { laut: 0.6, pan: -0.6 + i * 0.4 })); bass(p, 0.1, 50, 0.42); } },
  "raum-raus": { lang: 1.7, lufs: -23, raum: 1.1, menge: 0.75, spielen(p) { hauch(p, 0, 0.5, 1700, 340, 0.3); [81, 76, 69, 62].forEach((n, i) => glas(p, i * 0.07, n, { laut: 0.55 - i * 0.03, pan: 0.6 - i * 0.4, kurz: 0.75 })); } },
  stumm: { lang: 0.5, lufs: -28, raum: 0.4, menge: 0.35, spielen(p) { marimba(p, 0, 69, { laut: 0.8, kurz: 0.28, pan: 0.1 }); marimba(p, 0.075, 62, { laut: 0.85, kurz: 0.34, pan: -0.1 }); } },
  laut: { lang: 0.6, lufs: -28, raum: 0.4, menge: 0.35, spielen(p) { marimba(p, 0, 62, { laut: 0.75, kurz: 0.3, pan: -0.1 }); marimba(p, 0.075, 74, { laut: 0.8, kurz: 0.4, pan: 0.1 }); } },
  kamera: { lang: 1, lufs: -25, raum: 0.6, menge: 0.55, spielen(p) { tupfer(p, 0, 1500, 900, 0.022, 0.3, -0.2); tupfer(p, 0.06, 1900, 1100, 0.022, 0.3, 0.2); glas(p, 0.075, 78, { laut: 0.55, pan: -0.3, kurz: 0.55 }); glas(p, 0.09, 85, { laut: 0.5, pan: 0.3, kurz: 0.55 }); } },
  schirm: { lang: 1.6, lufs: -24, raum: 1, menge: 0.7, spielen(p) { hauch(p, 0, 0.42, 300, 2300, 0.34); [69, 74, 81].forEach((n, i) => glas(p, 0.2 + i * 0.045, n, { laut: 0.6, pan: -0.5 + i * 0.5, kurz: 0.8 })); } },
  hand: { lang: 1.8, lufs: -24, raum: 1.2, menge: 0.7, spielen(p) { glocke(p, 0, 78, { laut: 0.8, pan: -0.2, kurz: 0.6 }); glocke(p, 0.14, 83, { laut: 0.85, pan: 0.2, kurz: 0.7 }); } },
  reaktion: { lang: 0.7, lufs: -26, raum: 0.5, menge: 0.45, spielen(p) { tupfer(p, 0, 380, 880, 0.055, 0.8); zupf(p, 0.07, 93, { laut: 0.24, pan: 0.3, kurz: 0.5 }); } },
  nachricht: { lang: 0.9, lufs: -25, raum: 0.6, menge: 0.5, spielen(p) { marimba(p, 0, 81, { laut: 0.75, pan: -0.15, kurz: 0.7 }); marimba(p, 0.085, 86, { laut: 0.85, pan: 0.15, kurz: 0.8 }); glas(p, 0.085, 86, { laut: 0.2, kurz: 0.5 }); } },
  anklopfen: { lang: 1.5, lufs: -28, raum: 0.7, menge: 0.5, spielen(p) { for (const [t, n] of [[0, 76], [0.13, 76], [0.5, 81], [0.63, 81]] as const) marimba(p, t, n, { laut: 0.8, kurz: 0.5, pan: t < 0.4 ? -0.2 : 0.2 }); } },
  test: { lang: 3, lufs: -20, raum: 1.2, menge: 0.7, spielen(p) { for (const [t, n, pan] of [[0, 69, -0.95], [0.45, 76, 0.95]] as const) { glas(p, t, n, { laut: 0.7, pan, hall: 0.2 }); marimba(p, t, n, { laut: 0.6, pan }); } [74, 78, 81, 88].forEach((n, i) => glas(p, 0.95 + i * 0.06, n, { laut: 0.6, pan: -0.4 + i * 0.27 })); bass(p, 0.95, 50, 0.45); } },
};
/** Einen kurzen Klang rechnen */
export function rechnen(name: KlangName, rate: number): Puffer {
  const k = KURZ[name], p = new Pult(k.lang, rate);
  k.spielen(p);
  verhallen(p, k.raum, k.menge);
  return fertig(p, k.lufs, k.takt ?? 0);
}

/** Gerechnet wird immer mit 48.000 Proben je Sekunde, damit jedes Gerät genau dieselben Klänge bekommt */
export const RATE = 48_000;
/** Auftrag als Text, zum Beispiel „ruf/ampel/1“ (Klingeln für Gruppen, endlos), „probe/nacht/0“ (einmal), „endlos/frei“ oder „hand“ */
export function fuerSchluessel(schluessel: string, rate = RATE): Puffer {
  const [art, name, gruppe] = schluessel.split("/");
  if (art === "ruf") return schleife(klingeltonRechnen(name, gruppe === "1", rate));
  if (art === "probe") return klingeltonRechnen(name, gruppe === "1", rate);
  if (art === "endlos") return schleife(rechnen(name as KlangName, rate));
  return rechnen(art as KlangName, rate);
}
