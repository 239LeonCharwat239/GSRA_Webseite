// Klänge der GSRA: der Rechenteil. Liefert jeden Klang als zwei Listen von Zahlen, links und rechts, und kennt keinen Browser.
//  * Aufbau: wenige, tiefe Stimmen (Puls, Druck, Fläche, Luft, Rasten), dazu der Hall eines gerechneten Raums.
//  * tests/ui/klaenge.test.mjs misst Lautheit, Spitzen, Tonhöhen, Stereo und Klickfreiheit nach.
//  * Abgespielt wird in klaenge.ts, gerechnet im Hintergrund (klaenge-arbeiter.ts).

export type KlangName = "frei" | "verbunden" | "aufgelegt" | "abgelehnt" | "keine-antwort" | "kommt" | "geht" | "raum-rein" | "raum-raus" | "stumm" | "laut"
  | "kamera" | "schirm" | "hand" | "reaktion" | "nachricht" | "anklopfen" | "erfolg" | "funk-an" | "funk-aus" | "test";
export interface Klingelton { id: string; name: string; art: string }
export interface Puffer { links: Float32Array; rechts: Float32Array; rate: number; /** Nach so vielen Sekunden beginnt er von vorn (Klingeln, Freizeichen); 0 = einmalig */ takt: number }

/** Wählbare Klingeltöne; jeder hat eine eigene Fassung für Gruppenanrufe */
export const KLINGELTOENE: readonly Klingelton[] = [
  { id: "formation", name: "Formationsrunde", art: "ruhig und tief" },
  { id: "ampel", name: "Startampel", art: "fünf Lichter, dann geht es los" },
  { id: "boxenfunk", name: "Boxenfunk", art: "kurz und bestimmt" },
  { id: "ueberholspur", name: "Überholspur", art: "schnell und treibend" },
  { id: "nacht", name: "Nachtrennen", art: "dunkel, viel Raum" },
  { id: "ziel", name: "Zielflagge", art: "breit und kraftvoll" },
];
export const KLAENGE: readonly KlangName[] = ["frei", "verbunden", "aufgelegt", "abgelehnt", "keine-antwort", "kommt", "geht", "raum-rein", "raum-raus", "stumm", "laut", "kamera", "schirm", "hand", "reaktion", "nachricht", "anklopfen", "erfolg", "funk-an", "funk-aus", "test"];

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

interface Wie { laut?: number; pan?: number; hall?: number; kurz?: number; /** Wie weit das Filter öffnet, in Hertz */ hell?: number }
const weichAn = (v: Float64Array, proben: number) => { const n = Math.min(v.length, Math.ceil(proben)); for (let i = 0; i < n; i++) v[i] *= anfang(i, proben); };
/** Wie stark ein sanftes Tiefpassfilter bei der Frequenz f noch durchlässt */
const filter = (f: number, grenze: number) => 1 / (1 + (f / grenze) ** 3);

/** Puls, die Hauptstimme: zwei leicht verstimmte Sägezähne mit tiefem Fundament. Die hohen Anteile klingen zuerst aus,
 *  wie bei einem Filter, das sich schließt: fest im Anschlag, danach dunkel und ruhig */
function puls(p: Pult, start: number, note: number, o: Wie = {}): void {
  const { rate } = p, hz = hertz(note), tau = 0.26 * (o.kurz ?? 1) * Math.min(1.35, Math.sqrt(220 / hz)), hell = o.hell ?? 1700, laut = (o.laut ?? 1) * 0.42;
  const schicht = (f0: number, staerke: number, seite: number, hoechste: number, phase: number) => {
    const v = p.platz(start, tau * 7);
    for (let m = 1; m <= hoechste && f0 * m < 6800; m++) {
      const g = (staerke / m ** 1.05) * filter(f0 * m, hell), t = tau / (1 + (m - 1) * 0.42), n = Math.min(v.length, Math.ceil(t * 7 * rate));
      if (g < 2e-4) break;
      const w = (ZWEIPI * f0 * m) / rate, fall = Math.exp(-1 / (t * rate)), c = Math.cos(w) * fall, s = Math.sin(w) * fall;
      let x = Math.cos(phase * m) * g, y = Math.sin(phase * m) * g;
      for (let i = 0; i < n; i++) { v[i] += y; const nx = x * c - y * s; y = x * s + y * c; x = nx; }
    }
    weichAn(v, 0.005 * rate);
    p.lege(start, v, Math.max(-1, Math.min(1, (o.pan ?? 0) + seite)), o.hall ?? 0.26);
  };
  schicht(hz * 2 ** (-2.5 / 1200), laut * 1.15, -0.4, 24, 0.4); // ungleich stark: So löscht sich auf einem einzelnen Lautsprecher nichts aus
  schicht(hz * 2 ** (2.5 / 1200), laut * 0.85, 0.4, 24, 0.7);
  if (note >= 50) schicht(hz / 2, laut * 0.55, 0, 2, 0);
}
/** Derselbe Puls mit zwei leiser und dunkler werdenden Echos im Takt, abwechselnd links und rechts */
function pulsEcho(p: Pult, start: number, note: number, abstand: number, o: Wie = {}): void {
  puls(p, start, note, o);
  for (const [k, staerke] of [[1, 0.34], [2, 0.14]] as const) puls(p, start + abstand * k, note, { ...o, laut: (o.laut ?? 1) * staerke, hell: (o.hell ?? 1700) * 0.72 ** k, pan: k % 2 ? 0.5 : -0.5, hall: 0.5 });
}
/** Druck: ein tiefer Schlag, der in den Grundton fällt. Leicht gesättigt, damit ihn auch kleine Lautsprecher zeigen */
function druck(p: Pult, start: number, laut: number, note = 26, lang = 0.2): void {
  const { rate } = p, ziel = hertz(note), v = p.platz(start, lang * 6);
  let ph = 0;
  for (let i = 0; i < v.length; i++) { const t = i / rate; ph += (ziel * (1 + 1.9 * Math.exp(-t / 0.026))) / rate; v[i] = Math.tanh(1.7 * sinus(ph) * Math.exp(-t / lang)) * 0.62 * laut; }
  weichAn(v, 0.004 * rate);
  p.lege(start, v, 0, 0.06);
}
/** Rasten: das kurze, trockene Geräusch eines guten Schalters */
function rasten(p: Pult, start: number, laut: number, hz = 1500, pan = 0): void {
  const { rate } = p, z = p.neuerZufall(), v = p.platz(start, 0.05), f = 2 * Math.sin((Math.PI * hz) / rate);
  let tief = 0, band = 0, x = 0, y = 0;
  for (let i = 0; i < v.length; i++) { band += f * (z() - tief - 0.7 * band); tief += f * band; x += 0.35 * (band - x); y += 0.35 * (x - y); v[i] = y * laut * 1.5 * Math.exp(-i / rate / 0.007); }
  weichAn(v, 0.0025 * rate);
  p.lege(start, v, pan, 0.12);
}
/** Fläche: breiter, dunkler Klang unter allem. „hell“ sagt, wie weit er sich öffnet */
function flaeche(p: Pult, start: number, dauer: number, noten: readonly number[], laut: number, an = 0.35, ab = 0.8, hell = 900): void {
  const { rate } = p;
  for (const [k, cent] of [-9, 0, 9].entries()) {
    const v = p.platz(start, dauer + ab), n = v.length, langsam = (0.17 + 0.05 * k) / rate;
    for (const [j, note] of noten.entries()) {
      const hz = hertz(note) * 2 ** (cent / 1200), phase = j * 1.7 + k * 2.3;
      for (let m = 1; m <= 12 && hz * m < 5200; m++) {
        const g = ((laut * 0.3) / m ** 1.1 / Math.sqrt(noten.length)) * filter(hz * m, hell);
        if (g < 2e-4) break;
        const schritt = (ZWEIPI * hz * m) / rate, c = Math.cos(schritt), s = Math.sin(schritt);
        let x = Math.cos(phase * m) * g, y = Math.sin(phase * m) * g;
        for (let i = 0; i < n; i++) { v[i] += y; const nx = x * c - y * s; y = x * s + y * c; x = nx; }
      }
    }
    const leiser = dauer * rate;
    for (let i = 0; i < n; i++) v[i] *= (1 + 0.12 * sinus(langsam * i + k * 0.16)) * (i > leiser ? 0.5 + 0.5 * Math.cos((Math.PI * (i - leiser)) / (ab * rate)) : 1);
    weichAn(v, an * rate);
    p.lege(start, v, (k - 1) * 0.85, 0.35);
  }
}
/** Bass: gerade und fest, mit genug Oberton für Handy und Laptop */
const bass = (p: Pult, start: number, note: number, laut = 0.5, kurz = 1) => puls(p, start, note, { laut: laut * 1.5, kurz: kurz * 0.9, hell: 420, hall: 0.05 });
/** Luft: gefärbtes Rauschen, das nach oben oder unten zieht, wie ein Auto, das vorbeizieht */
function luft(p: Pult, start: number, dauer: number, von: number, bis: number, laut: number, hoehepunkt = 0.8): void {
  for (const seite of [-0.8, 0.8]) {
    const z = p.neuerZufall(), v = p.platz(start, dauer), n = v.length;
    let tief = 0, band = 0, x = 0, y = 0; // x und y nehmen das Zischen ganz oben heraus
    for (let i = 0; i < n; i++) {
      const t = i / n, f = 2 * Math.sin((Math.PI * von * (bis / von) ** t) / p.rate), hoch = z() - tief - 0.75 * band;
      band += f * hoch; tief += f * band;
      x += 0.3 * (band - x); y += 0.3 * (x - y);
      v[i] = y * laut * Math.sin(Math.PI * t ** hoehepunkt) ** 2;
    }
    p.lege(start, v, seite, 0.4);
  }
}
/** Zischeln: ganz leiser, dunkler Takt */
function takt(p: Pult, start: number, laut: number, pan: number): void { rasten(p, start, laut, 2600, pan); }

// Stimmen aus dem Rennsport (Wunsch 01.01.: Nachrichten, Reaktionen, Erfolge und Funk sollen herausstechen)
/** Schlagschrauber: das kurze, harte Rattern beim Radwechsel. Ein Motor, der hochdreht, zerhackt von schnellen Schlägen */
function schrauber(p: Pult, start: number, dauer: number, laut: number, pan = 0): void {
  const { rate } = p, z = p.neuerZufall(), v = p.platz(start, dauer + 0.05);
  let ph = 0, schlag = 0, tief = 0, band = 0, x = 0;
  for (let i = 0; i < v.length; i++) {
    const t = i / rate, auf = Math.min(1, t / dauer), hz = 150 + 190 * auf ** 0.7, aus = t > dauer ? Math.exp(-(t - dauer) / 0.012) : 1;
    ph += hz / rate; schlag += (34 + 22 * auf) / rate;
    const s = schlag - Math.floor(schlag), hieb = Math.exp(-s * 5.5) * anfang(s, 0.06);
    let motor = 0;
    for (let m = 1; m <= 9; m++) motor += (sinus(ph * m) / m) * filter(hz * m, 2100);
    const f = 2 * Math.sin((Math.PI * 1500) / rate);
    band += f * (z() - tief - 0.6 * band); tief += f * band; x += 0.45 * (band - x);
    v[i] = Math.tanh(1.6 * (motor * 0.75 + x * 0.55)) * (0.22 + 0.78 * hieb) * laut * 0.7 * aus;
  }
  weichAn(v, 0.004 * rate);
  p.lege(start, v, pan, 0.14);
}
/** Motor: dreht von „von“ bis „bis“ hoch (Noten) und öffnet sich dabei, wie ein Gang, der ausgedreht wird */
function motor(p: Pult, start: number, dauer: number, von: number, bis: number, laut: number, pan = 0, hell = 1500): void {
  const { rate } = p;
  for (const seite of [-1, 1]) {
    const v = p.platz(start, dauer), n = v.length;
    let ph = seite * 0.13;
    for (let i = 0; i < n; i++) {
      const t = i / n, hz = hertz(von + (bis - von) * t ** 0.85) * 2 ** ((seite * 5) / 1200), grenze = hell * (0.45 + 0.9 * t);
      ph += hz / rate;
      let y = 0.45 * sinus(ph / 2) + 0.2 * sinus(ph * 1.5);
      for (let m = 1; m <= 12; m++) y += (sinus(ph * m) / m ** 0.9) * filter(hz * m, grenze);
      v[i] = Math.tanh(1.3 * y) * laut * 0.5 * (0.55 + 0.45 * t) * (t > 0.93 ? (1 - t) / 0.07 : 1);
    }
    weichAn(v, 0.008 * rate);
    p.lege(start, v, Math.max(-1, Math.min(1, pan + seite * 0.45)), 0.2);
  }
}
/** Funkton: gerade, klar begrenzt, wie aus dem Helmfunk. Kein Nachklingen, dadurch auch neben dem Motor zu hören */
function funkton(p: Pult, start: number, dauer: number, note: number, laut: number, pan = 0): void {
  const { rate } = p, hz = hertz(note), v = p.platz(start, dauer), n = v.length, ab = 0.014 * rate;
  for (let i = 0; i < n; i++) {
    const ph = (hz * i) / rate;
    v[i] = Math.tanh(1.2 * (sinus(ph) + 0.28 * sinus(ph * 2) + 0.3 * sinus(ph * 3) * filter(hz * 3, 3000))) * laut * 0.5 * (i > n - ab ? 0.5 - 0.5 * Math.cos((Math.PI * (n - 1 - i)) / ab) : 1);
  }
  weichAn(v, 0.005 * rate);
  p.lege(start, v, pan, 0.16);
}
/** Rauschsperre: der kurze Atem, mit dem ein Funkkanal auf- oder zugeht */
function rauschsperre(p: Pult, start: number, dauer: number, laut: number): void {
  const { rate } = p;
  for (const seite of [-0.35, 0.35]) {
    const z = p.neuerZufall(), v = p.platz(start, dauer), n = v.length, f = 2 * Math.sin((Math.PI * 1250) / rate);
    let tief = 0, band = 0, x = 0, y = 0;
    for (let i = 0; i < n; i++) { band += f * (z() - tief - 0.9 * band); tief += f * band; x += 0.3 * (band - x); y += 0.3 * (x - y); v[i] = y * laut * (1 - i / n) ** 0.6; }
    weichAn(v, 0.004 * rate);
    p.lege(start, v, seite, 0.1);
  }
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
  // Ragt ein Anschlag weit heraus, wird nur seine Spitze weich gerundet; sonst müsste der ganze Klang leiser werden
  const grob = Math.max(1e-9, ...[links, rechts].map((d) => d.reduce((m, x) => Math.max(m, Math.abs(x)), 0))), soll = 10 ** ((lufs - lautheit([links, rechts], p.rate)) / 20) * grob;
  if (soll > SPITZE * 0.8) { const s = (SPITZE * 0.8 * grob) / soll, k = s * 0.5; for (const d of [links, rechts]) for (let i = 0; i < n; i++) { const x = Math.abs(d[i]); if (x > k) d[i] = Math.sign(d[i]) * (k + (s - k) * Math.tanh((x - k) / (s - k))); } }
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
// Klingeltöne. Zahlen sind Noten (69 = a, 440 Hz); Zeiten in Achteln. Alles liegt bewusst tief und offen (Quinten, Nonen,
// Moll): Das klingt nach Cockpit und Studio. Hohe Glöckchen und Dur-Dreiklänge klingen nach Spielzeug und bleiben draußen.
// ---------------------------------------------------------------------------------------------------------------------
type Akkord = { ab: number; lang: number; bass: number; noten: readonly number[] };
interface Stueck { bpm: number; achtel: number; akkorde: readonly Akkord[]; spielen: (p: Pult, z: (achtel: number) => number) => void }
const teppich = (p: Pult, z: (a: number) => number, s: Pick<Stueck, "akkorde">, laut: number, hell = 800) => { for (const a of s.akkorde) flaeche(p, z(a.ab), z(a.ab + a.lang) - z(a.ab) - 0.1, a.noten, laut, 0.25, 0.8, hell); };

const STUECKE: Record<string, Stueck> = {
  formation: { bpm: 92, achtel: 16, akkorde: [{ ab: 0, lang: 8, bass: 38, noten: [53, 57, 64] }, { ab: 8, lang: 8, bass: 34, noten: [53, 57, 62] }],
    spielen(p, z) {
      teppich(p, z, this, 0.34);
      for (const a of this.akkorde) { druck(p, z(a.ab), 0.7, a.bass - 12, 0.3); bass(p, z(a.ab), a.bass, 0.4, 2); bass(p, z(a.ab + 5), a.bass, 0.26, 1); }
      for (const [a, note, laut, pan] of [[0, 62, 1, -0.15], [1.5, 69, 0.85, 0.2], [3, 64, 0.8, -0.2], [5, 69, 0.6, 0.25], [8, 62, 1, -0.15], [9.5, 69, 0.85, 0.2], [11, 65, 0.8, -0.2], [13, 60, 0.6, 0.1]] as const) pulsEcho(p, z(a), note, z(1.5), { laut: laut * 0.8, pan, hell: 1500 });
    } },
  ampel: { bpm: 140, achtel: 21, akkorde: [{ ab: 0, lang: 10, bass: 38, noten: [50, 57] }, { ab: 12, lang: 7, bass: 38, noten: [50, 57, 62, 64] }],
    spielen(p, z) {
      for (let i = 0; i < 5; i++) { // fünf Lichter: derselbe Ton, jedes Mal offener und fester
        const pan = -0.4 + i * 0.2;
        puls(p, z(i * 2), 50, { laut: 0.62 + i * 0.05, pan, hell: 700 + i * 420, kurz: 0.8 });
        puls(p, z(i * 2), 57, { laut: 0.3 + i * 0.05, pan, hell: 700 + i * 420, kurz: 0.7 });
        rasten(p, z(i * 2), 0.3, 1300, pan);
        druck(p, z(i * 2), 0.34, 26, 0.12);
      }
      luft(p, z(9.4), z(2.6), 260, 1900, 0.34, 1.9);
      druck(p, z(12), 1, 26, 0.42); // Lichter aus
      flaeche(p, z(12), z(5), [50, 57, 62, 64], 0.5, 0.02, 1.1, 1500);
      for (const note of [50, 57, 62, 69]) puls(p, z(12), note, { laut: 0.5, hell: 2600, kurz: 1.9, pan: (note - 59) / 20 });
      for (const [a, note] of [[14, 62], [15, 69], [16.5, 64], [18, 69]] as const) pulsEcho(p, z(a), note, z(1.5), { laut: 0.42, hell: 1900, pan: (note - 65) / 12 });
    } },
  boxenfunk: { bpm: 104, achtel: 16, akkorde: [{ ab: 0, lang: 8, bass: 40, noten: [55, 59, 66] }, { ab: 8, lang: 8, bass: 36, noten: [55, 59, 64] }],
    spielen(p, z) {
      teppich(p, z, this, 0.2, 700);
      for (const ab of [0, 8]) {
        rasten(p, z(ab), 0.5, 1200, 0.1); // Sprechtaste
        for (const [a, note, laut, pan] of [[0, 64, 1, -0.3], [0.5, 64, 0.62, -0.3], [1.5, 71, 1, 0.3], [3, 66, 0.75, 0], [4, 64, 0.9, -0.3], [4.5, 64, 0.55, -0.3], [5.5, ab ? 67 : 71, 0.9, 0.3]] as const) puls(p, z(ab + a), note, { laut: laut * 0.72, pan, hell: 2100, kurz: 0.55 });
        for (const [a, laut] of [[0, 0.5], [3, 0.36], [5.5, 0.3]] as const) bass(p, z(ab + a), ab ? 36 : 40, laut, 0.7);
      }
      for (let a = 1; a < 16; a += 2) takt(p, z(a), 0.16, a % 4 === 1 ? 0.4 : -0.4);
    } },
  ueberholspur: { bpm: 122, achtel: 16, akkorde: [{ ab: 0, lang: 8, bass: 42, noten: [54, 57, 61] }, { ab: 8, lang: 8, bass: 38, noten: [54, 57, 62] }],
    spielen(p, z) {
      teppich(p, z, this, 0.26, 900);
      const lauf = [[54, 61, 66, 61, 69, 66, 61, 66], [50, 57, 66, 57, 69, 66, 62, 66]];
      for (let i = 0; i < 32; i++) { // läuft durch wie ein Motor, das Filter öffnet sich dabei
        const betont = [0, 3, 6, 11, 14].includes(i % 16);
        puls(p, z(i / 2), lauf[i < 16 ? 0 : 1][i % 8], { laut: betont ? 0.66 : 0.34, pan: Math.sin(i * 0.8) * 0.5, kurz: 0.42, hell: 800 + (i % 16) * 110, hall: 0.22 });
      }
      for (let a = 0; a < 16; a += 2) { druck(p, z(a), 0.62, a < 8 ? 30 : 26, 0.13); takt(p, z(a + 1), 0.22, a % 4 ? 0.35 : -0.35); bass(p, z(a + 1), a < 8 ? 42 : 38, 0.34, 0.4); }
    } },
  nacht: { bpm: 70, achtel: 16, akkorde: [{ ab: 0, lang: 8, bass: 35, noten: [54, 57, 61, 62] }, { ab: 8, lang: 8, bass: 31, noten: [54, 57, 59, 62] }],
    spielen(p, z) {
      teppich(p, z, this, 0.6, 620);
      for (const a of this.akkorde) bass(p, z(a.ab), a.bass, 0.42, 2.6);
      for (const [a, note, laut, pan] of [[0, 66, 0.9, -0.25], [3, 61, 0.7, 0.3], [5, 69, 0.55, 0], [8, 66, 0.9, 0.25], [11, 62, 0.7, -0.3], [13, 57, 0.55, 0]] as const) pulsEcho(p, z(a), note, z(1), { laut: laut * 0.72, pan, hell: 1000, kurz: 1.7, hall: 0.6 });
    } },
  ziel: { bpm: 100, achtel: 16, akkorde: [{ ab: 0, lang: 4, bass: 33, noten: [52, 57, 60, 64] }, { ab: 4, lang: 4, bass: 41, noten: [53, 57, 60, 64] }, { ab: 8, lang: 4, bass: 36, noten: [52, 55, 60, 64] }, { ab: 12, lang: 4, bass: 43, noten: [50, 55, 59, 62] }],
    spielen(p, z) {
      teppich(p, z, this, 0.44, 1300);
      for (const a of this.akkorde) {
        druck(p, z(a.ab), 0.8, a.bass < 36 ? a.bass : a.bass - 12, 0.24);
        for (const [n, laut] of [[0, 1], [1.5, 0.62], [3, 0.5]] as const) { a.noten.forEach((note, i) => puls(p, z(a.ab + n), note, { laut: laut * 0.42, pan: -0.5 + i * 0.33, hell: 1900, kurz: 1.1 })); bass(p, z(a.ab + n), a.bass, laut * 0.44, 0.9); }
      }
      for (const [a, note] of [[2, 69], [6, 72], [10, 71], [14, 67]] as const) pulsEcho(p, z(a), note, z(1), { laut: 0.5, hell: 1700 });
    } },
};

/** Gruppenanruf: dieselben Akkorde, aber mehrstimmig im Wechsel – links ruft der volle Akkord, rechts antwortet er eine Oktave
 *  höher, darunter schiebt der Bass. So hört man sofort: Hier ruft eine ganze Gruppe */
function gruppenSatz(p: Pult, s: Stueck, sechzehntel: number): void {
  s.akkorde.slice(0, 2).forEach((a, k) => {
    const z = (n: number) => (k * 16 + n) * sechzehntel, tief = a.noten.slice(-3).map((n) => (n < 53 ? n + 12 : n)), voll = tief.length < 3 ? [...tief, tief[0] + 12] : tief;
    flaeche(p, z(0), 14 * sechzehntel, a.noten, 0.26, 0.12, 0.8, 900);
    for (const [n, laut] of [[0, 1], [3, 0.72], [6, 0.86]] as const) voll.forEach((note, i) => puls(p, z(n), note, { laut: laut * 0.56, pan: -0.4 + i * 0.14, kurz: 0.62, hell: 1700 }));
    for (const [n, laut] of [[9, 0.8], [12, 0.62]] as const) voll.forEach((note, i) => puls(p, z(n), note + 12, { laut: laut * 0.46, pan: 0.55 - i * 0.14, kurz: 0.62, hell: 2100 }));
    for (const [n, laut] of [[0, 0.5], [6, 0.34], [9, 0.4], [14, 0.28]] as const) bass(p, z(n), a.bass, laut, 0.6);
    druck(p, z(0), 0.36, a.bass < 36 ? a.bass : a.bass - 12, 0.16); druck(p, z(8), 0.22, a.bass < 36 ? a.bass : a.bass - 12, 0.12);
    for (let n = 2; n < 16; n += 4) takt(p, z(n), 0.24, n % 8 === 2 ? -0.4 : 0.4);
  });
}
/** Einen Klingelton rechnen; „gruppe“ ist die Fassung für Gruppenanrufe */
export function klingeltonRechnen(melodie: string, gruppe: boolean, rate: number): Puffer {
  const s = STUECKE[melodie] ?? STUECKE.formation;
  if (gruppe) {
    const sechzehntel = 60 / Math.max(100, Math.min(122, s.bpm * 1.1)) / 4, lang = sechzehntel * 36, p = new Pult(lang + 1.6, rate);
    gruppenSatz(p, s, sechzehntel);
    verhallen(p, 0.9, 0.5);
    return fertig(p, -17, lang);
  }
  const achtel = 30 / s.bpm, lang = achtel * (s.achtel + (s.achtel === 16 ? 2 : 0)), p = new Pult(lang + 2.2, rate);
  s.spielen(p, (a) => a * achtel);
  verhallen(p, melodie === "nacht" ? 2.2 : 1.3, 0.6);
  return fertig(p, -17, lang);
}

/** Die kurzen Klänge: Länge in Sekunden, Lautheit, Hall und was gespielt wird. Gemeinsames Zeichen ist die Quinte d–a mit der
 *  offenen Sekunde e dazu: nach oben heißt „da“, nach unten heißt „weg“ */
const KURZ: Record<KlangName, { lang: number; lufs: number; raum: number; menge: number; takt?: number; spielen: (p: Pult) => void }> = {
  frei: { lang: 4.2, lufs: -27, raum: 1.2, menge: 0.6, takt: 4, spielen(p) { flaeche(p, 0, 0.9, [50, 57, 64], 0.26, 0.12, 0.8, 800); puls(p, 0, 57, { laut: 0.72, pan: -0.2, hell: 1100, kurz: 0.75 }); puls(p, 0.42, 62, { laut: 0.8, pan: 0.2, hell: 1100, kurz: 1.3 }); } },
  verbunden: { lang: 1.9, lufs: -22, raum: 0.9, menge: 0.55, spielen(p) { puls(p, 0, 57, { laut: 0.7, pan: -0.25, hell: 1500, kurz: 0.8 }); for (const n of [50, 57, 62, 69]) puls(p, 0.13, n, { laut: 0.5, pan: (n - 59) / 22, hell: 2100, kurz: 1.5 }); flaeche(p, 0.1, 0.35, [50, 57, 64], 0.45, 0.05, 0.75, 1100); druck(p, 0.13, 0.6, 26, 0.2); } },
  aufgelegt: { lang: 1.5, lufs: -23, raum: 0.7, menge: 0.45, spielen(p) { puls(p, 0, 62, { laut: 0.85, pan: 0.15, hell: 1400, kurz: 0.7 }); puls(p, 0.14, 50, { laut: 0.9, pan: -0.1, hell: 800, kurz: 1.2 }); druck(p, 0.14, 0.62, 26, 0.16); } },
  abgelehnt: { lang: 1.5, lufs: -23, raum: 0.7, menge: 0.45, spielen(p) { for (const [t, l] of [[0, 0.9], [0.15, 0.95]] as const) { puls(p, t, 50, { laut: l, hell: 900, kurz: 0.55, pan: t ? 0.1 : -0.1 }); puls(p, t, 53, { laut: l * 0.55, hell: 900, kurz: 0.55 }); } druck(p, 0.15, 0.5, 26, 0.14); } },
  "keine-antwort": { lang: 1.9, lufs: -23, raum: 1, menge: 0.55, spielen(p) { for (const [t, n, l] of [[0, 62, 0.8], [0.22, 62, 0.5], [0.5, 57, 0.8]] as const) puls(p, t, n, { laut: l, pan: t ? 0.12 : -0.12, hell: 1200, kurz: 1 }); flaeche(p, 0.45, 0.35, [45, 52, 57], 0.4, 0.1, 0.7, 700); } },
  kommt: { lang: 1.2, lufs: -24, raum: 0.6, menge: 0.42, spielen(p) { puls(p, 0, 62, { laut: 0.7, pan: -0.25, hell: 1500, kurz: 0.6 }); puls(p, 0.11, 69, { laut: 0.8, pan: 0.2, hell: 1900, kurz: 0.9 }); } },
  geht: { lang: 1.2, lufs: -25, raum: 0.6, menge: 0.42, spielen(p) { puls(p, 0, 69, { laut: 0.75, pan: 0.2, hell: 1500, kurz: 0.6 }); puls(p, 0.11, 62, { laut: 0.8, pan: -0.25, hell: 1000, kurz: 0.9 }); } },
  "raum-rein": { lang: 1.9, lufs: -22, raum: 1.1, menge: 0.6, spielen(p) { luft(p, 0, 0.42, 240, 1300, 0.36, 1.6); for (const n of [50, 57, 64]) puls(p, 0.26, n, { laut: 0.6, pan: (n - 57) / 14, hell: 1700, kurz: 1.5 }); druck(p, 0.26, 0.7, 26, 0.22); } },
  "raum-raus": { lang: 1.7, lufs: -23, raum: 0.9, menge: 0.5, spielen(p) { for (const n of [50, 57, 62]) puls(p, 0, n, { laut: 0.6, pan: (57 - n) / 14, hell: 1100, kurz: 0.9 }); luft(p, 0.02, 0.55, 1200, 220, 0.34, 0.6); } },
  stumm: { lang: 0.5, lufs: -28, raum: 0.3, menge: 0.2, spielen(p) { rasten(p, 0, 0.5, 1100, 0.1); puls(p, 0, 64, { laut: 0.6, kurz: 0.2, hell: 900, pan: 0.1 }); puls(p, 0.085, 57, { laut: 0.8, kurz: 0.3, hell: 700, pan: -0.1 }); } },
  laut: { lang: 0.55, lufs: -28, raum: 0.3, menge: 0.2, spielen(p) { rasten(p, 0, 0.5, 1500, -0.1); puls(p, 0, 57, { laut: 0.65, kurz: 0.22, hell: 900, pan: -0.1 }); puls(p, 0.085, 64, { laut: 0.8, kurz: 0.34, hell: 1400, pan: 0.1 }); } },
  kamera: { lang: 0.9, lufs: -25, raum: 0.5, menge: 0.35, spielen(p) { rasten(p, 0, 0.9, 1700, -0.15); rasten(p, 0.055, 0.7, 1200, 0.15); puls(p, 0.05, 62, { laut: 0.55, pan: -0.15, kurz: 0.55, hell: 1500 }); puls(p, 0.05, 69, { laut: 0.36, pan: 0.2, kurz: 0.55, hell: 1500 }); } },
  schirm: { lang: 1.5, lufs: -24, raum: 0.8, menge: 0.5, spielen(p) { luft(p, 0, 0.36, 260, 1500, 0.34, 1.5); for (const n of [57, 64, 69]) puls(p, 0.22, n, { laut: 0.52, pan: (n - 63) / 14, kurz: 1, hell: 1900 }); } },
  hand: { lang: 1.7, lufs: -24, raum: 0.9, menge: 0.5, spielen(p) { puls(p, 0, 64, { laut: 0.7, pan: -0.15, kurz: 0.8, hell: 1600 }); puls(p, 0.15, 71, { laut: 0.75, pan: 0.15, kurz: 1.5, hell: 1500 }); flaeche(p, 0.12, 0.25, [52, 59], 0.3, 0.05, 0.6, 800); } },
  // Ein Gang rastet ein: Klack der Schaltwippe, kurzer Druck, Ton mit Zug nach oben
  reaktion: { lang: 0.75, lufs: -23, raum: 0.45, menge: 0.34, spielen(p) { rasten(p, 0, 1, 1900, -0.25); rasten(p, 0.045, 0.8, 1300, 0.25); motor(p, 0, 0.07, 57, 69, 1.2, 0, 1800); druck(p, 0.05, 0.4, 33, 0.07); puls(p, 0.055, 69, { laut: 0.72, pan: -0.15, kurz: 0.45, hell: 2600 }); puls(p, 0.055, 76, { laut: 0.5, pan: 0.2, kurz: 0.5, hell: 2600 }); } },
  // Boxenstopp: Der Schlagschrauber rattert, das Rad sitzt, und die Quinte d–a der GSRA gibt frei
  nachricht: { lang: 1.35, lufs: -21.5, raum: 0.75, menge: 0.42, spielen(p) { schrauber(p, 0, 0.14, 2.1, -0.1); rasten(p, 0.15, 0.9, 1500, 0.2); druck(p, 0.15, 0.62, 33, 0.1); for (const [n, l, pan] of [[62, 0.72, -0.2], [69, 0.62, 0.15]] as const) puls(p, 0.15, n, { laut: l, pan, kurz: 0.5, hell: 2500 }); for (const [n, l, pan] of [[69, 0.55, -0.15], [74, 0.85, 0.2], [81, 0.26, 0]] as const) puls(p, 0.275, n, { laut: l, pan, kurz: 1, hell: 2800, hall: 0.4 }); } },
  anklopfen: { lang: 1.4, lufs: -28, raum: 0.5, menge: 0.32, spielen(p) { for (const [t, n] of [[0, 62], [0.14, 62], [0.55, 69], [0.69, 69]] as const) puls(p, t, n, { laut: 0.8, kurz: 0.4, hell: 1400, pan: t < 0.4 ? -0.15 : 0.15 }); } },
  // Zieldurchfahrt: drei Gänge ausgedreht, ein Auto zieht vorbei, dann die Ziellinie mit vollem Akkord und Antwort
  erfolg: { lang: 3.4, lufs: -19.5, raum: 1.5, menge: 0.6, spielen(p) {
    for (const [t, d, von, bis, l] of [[0, 0.21, 45, 57, 1.5], [0.22, 0.19, 50, 62, 1.75], [0.42, 0.2, 54, 69, 2]] as const) { motor(p, t, d, von, bis, l, -0.4 + t * 1.3, 1700 + t * 2200); rasten(p, t + d, 0.7, 1500, 0); }
    luft(p, 0.2, 0.8, 320, 2200, 1.1, 1.5);
    druck(p, 0.64, 1, 26, 0.34);
    for (const n of [50, 57, 62, 64, 69, 76]) puls(p, 0.64, n, { laut: 0.5, pan: (n - 62) / 22, hell: 3200, kurz: 2.1, hall: 0.4 });
    flaeche(p, 0.64, 1.1, [50, 57, 62, 64, 69], 0.55, 0.02, 1.2, 1900);
    for (const [t, n] of [[0.98, 69], [1.13, 74], [1.28, 76], [1.5, 81]] as const) pulsEcho(p, t, n, 0.19, { laut: n === 81 ? 0.5 : 0.42, hell: 2900, kurz: n === 81 ? 1.5 : 0.7, pan: (n - 75) / 12 });
    druck(p, 1.5, 0.5, 26, 0.24);
  } },
  // Funk: auf heißt zwei klare Töne nach oben, zu heißt ein Ton nach unten und das Zugehen des Kanals
  "funk-an": { lang: 0.42, lufs: -19, raum: 0.25, menge: 0.1, spielen(p) { rauschsperre(p, 0, 0.05, 0.5); rasten(p, 0, 0.7, 1500, 0.1); funkton(p, 0.012, 0.062, 74, 0.8, -0.3); funkton(p, 0.092, 0.095, 81, 0.9, 0.3); } },
  "funk-aus": { lang: 0.5, lufs: -20, raum: 0.25, menge: 0.1, spielen(p) { funkton(p, 0, 0.062, 81, 0.75, 0.3); funkton(p, 0.08, 0.1, 69, 0.95, -0.3); rauschsperre(p, 0.17, 0.13, 0.75); rasten(p, 0.3, 0.7, 1200, 0); } },
  test: { lang: 3, lufs: -20, raum: 0.9, menge: 0.5, spielen(p) { for (const [t, n, pan] of [[0, 57, -0.95], [0.45, 64, 0.95]] as const) { puls(p, t, n, { laut: 0.9, pan, hall: 0.12, hell: 1700 }); rasten(p, t, 0.4, 1400, pan); } for (const n of [50, 57, 62, 69]) puls(p, 0.95, n, { laut: 0.55, pan: (n - 59) / 20, hell: 2100, kurz: 1.8 }); druck(p, 0.95, 0.7, 26, 0.24); } },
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
