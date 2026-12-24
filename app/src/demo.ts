// Demo-Quelle: ein ausgedachter Rundkurs („GSRA-Testring“, 4,2 km, 8 Kurven) mit einem Fahrer, der jede Runde
// etwas anders fährt – manchmal bremst er zu früh, ist im Scheitelpunkt zu langsam oder kommt spät aufs Gas.
// Damit lässt sich die ganze App ohne Simulation ausprobieren und testen (auch im Browser).
//
// Physik bewusst einfach: Höchsttempo je Kurve, Beschleunigung nimmt mit dem Tempo ab, Bremsen mit fester
// Verzögerung. Daraus entsteht ein Tempoverlauf über die Strecke (1 Punkt pro Meter) und die Zeit dazu.

import type { Feld, Probe, Sitzung } from "./typen.ts";

/** richtung: +1 = Rechtskurve, -1 = Linkskurve; winkel: wie weit die Kurve dreht (Grad, Summe der Runde = 360; so
 *  gewählt, dass die Runde auf wenige Zentimeter genau dort endet, wo sie beginnt) */
type KurveDef = { bei: number; v: number; laenge: number; richtung: 1 | -1; winkel: number };

export const DEMO_LAENGE = 4200;
export const DEMO_KURVEN: KurveDef[] = [
  { bei: 420, v: 24, laenge: 60, richtung: 1, winkel: 169.43 },
  { bei: 900, v: 38, laenge: 90, richtung: -1, winkel: -133.5 },
  { bei: 1350, v: 52, laenge: 120, richtung: 1, winkel: 147.5 },
  { bei: 1700, v: 30, laenge: 70, richtung: -1, winkel: -79.36 },
  { bei: 2300, v: 60, laenge: 150, richtung: 1, winkel: 138.79 },
  { bei: 2900, v: 27, laenge: 60, richtung: 1, winkel: 99.07 },
  { bei: 3300, v: 44, laenge: 100, richtung: -1, winkel: -109.46 },
  { bei: 3750, v: 35, laenge: 80, richtung: 1, winkel: 127.53 },
];
const V_MAX = 78; // m/s ≈ 280 km/h
const VERZOEGERUNG = 14; // m/s² bei voller Bremse
const BOXEN_TEMPO = 22; // m/s ≈ 80 km/h
const GANG_AB = [0, 20, 32, 44, 56, 67];
const VERBRAUCH_PRO_M = 0.0008; // Liter pro Meter bei Vollgas (Teil davon auch ohne Gas)

/** Wie der Fahrer eine Runde fährt: je Kurve Faktor für Kurventempo, Bremskraft, Beschleunigung am Ausgang */
/** rollen: Meter Lift & Coast vor der Bremszone je Kurve (Sprit sparen); fehlt = 0 */
/** lenkt: so viel mehr muss gelenkt werden, weil die Vorderreifen nachgeben; fehlt = 1 */
export type Fahrweise = { tempo: number[]; bremse: number[]; ausgang: number[]; rollen?: number[]; lenkt?: number };
const ROLL_VERZOEGERUNG = 1.1; // m/s² – Luftwiderstand und Motorbremse ohne Gas
export type Profil = { v: Float64Array; g: Float64Array; b: Float64Array; l: Float64Array; t: Float64Array; sprit: Float64Array; boxe: Uint8Array; h: Float64Array };

export const idealeFahrweise = (): Fahrweise => ({ tempo: DEMO_KURVEN.map(() => 1), bremse: DEMO_KURVEN.map(() => 1), ausgang: DEMO_KURVEN.map(() => 1) });

const beschleunigung = (v: number) => 8.5 * (1 - v / (V_MAX + 4)) + 0.6;

/** Krümmung in einer Kurve (22.12.): Einlenken, gleichmäßiger Bogen, Aufmachen – über die doppelte Länge der langsamen
 *  Stelle, wie auf einer echten Strecke (vorher knickte die Straße an ihr ab) */
function kruemmung(m: number): number {
  let k = 0;
  for (const kd of DEMO_KURVEN) {
    const p = (m - (kd.bei - kd.laenge)) / (2 * kd.laenge);
    if (p > 0 && p < 1) k += ((kd.winkel * Math.PI) / 180 / (2 * kd.laenge) / 0.65) * Math.min(1, p / 0.35, (1 - p) / 0.35);
  }
  return k;
}
/** Lenkrad dazu: Radstand 2,7 m, Übersetzung 13,5, bei mehr Tempo etwas mehr Lenkung (links = positiv). Zum Zeigen schiebt
 *  das Auto in Kurve 3 über die Vorderräder und in Kurve 5 kommt am Ausgang das Heck (Gegenlenken) – sonst liegt es ruhig */
function lenkung(m: number, v: number): number {
  const k = kruemmung(m), l = k * (36.5 + 0.004 * v * v), in3 = (m - 1350) / 50, in5 = (m - 2338) / 24;
  if (Math.abs(in3) < 1) return -(l + Math.sign(k) * 0.75 * Math.cos((in3 * Math.PI) / 2) ** 2);
  if (Math.abs(in5) < 1) return -(l - Math.sign(k) * (Math.abs(l) + 0.35) * Math.cos((in5 * Math.PI) / 2) ** 2);
  return -l;
}

/** Fahrwerk der Demo (24.12.): So hoch läge das Auto an dieser Stelle in Ruhe (m; VL, VR, HL, HR) – Abtrieb drückt es mit dem
 *  Tempo herunter, beim Bremsen taucht die Front ein, in Kurven neigt es sich nach außen, dazu kleine Bodenwellen */
function ruhelage(m: number, v: number, g: number, b: number): number[] {
  const q = (v / V_MAX) ** 2, neigung = 0.0045 * Math.max(-1, Math.min(1, (v * v * kruemmung(m)) / 18));
  const welle = (x: number) => 0.0011 * Math.sin(x / 1.7) + 0.0009 * Math.sin(x / 0.61 + 2) + 0.0014 * Math.sin(x / 6.3 + 1);
  const vorn = 0.058 - 0.014 * q - 0.011 * b + 0.003 * g, hinten = 0.079 - 0.021 * q + 0.01 * b - 0.004 * g;
  return [vorn - neigung + welle(m), vorn + neigung + welle(m + 40), hinten - neigung + welle(m - 2.7), hinten + neigung + welle(m + 37.3)];
}

/** Fahrtrichtung je Meter (Bogenmaß zur Nordrichtung, im Uhrzeigersinn) */
let richtungenSpeicher: Float64Array | null = null;
function richtungen(): Float64Array {
  if (richtungenSpeicher) return richtungenSpeicher;
  const h = new Float64Array(DEMO_LAENGE + 1);
  for (let m = 1; m <= DEMO_LAENGE; m++) h[m] = h[m - 1] + kruemmung(m - 0.5);
  richtungenSpeicher = h;
  return h;
}

/** Tempo, Pedale, Lenkung, Zeit und Verbrauch über die Strecke (Index = Meter) */
export function profil(f: Fahrweise, boxe: { rein?: boolean; raus?: boolean } = {}, startTempo?: number): Profil {
  const L = DEMO_LAENGE;
  const vlim = new Float64Array(L + 1).fill(V_MAX);
  const kurveAn = new Int16Array(L + 1).fill(-1);
  const ausgangAn = new Float64Array(L + 1).fill(1);
  const naechste = new Int16Array(L + 1).fill(-1);
  const inBox = new Uint8Array(L + 1);
  DEMO_KURVEN.forEach((k, i) => {
    const von = Math.round(k.bei - k.laenge / 2);
    const bis = Math.round(k.bei + k.laenge / 2);
    for (let m = von; m <= bis; m++) {
      vlim[m] = Math.min(vlim[m], k.v * f.tempo[i]);
      kurveAn[m] = i;
    }
    for (let m = bis; m <= Math.min(L, bis + 80); m++) ausgangAn[m] = f.ausgang[i];
  });
  if (boxe.raus) for (let m = 0; m <= 250; m++) { vlim[m] = Math.min(vlim[m], BOXEN_TEMPO); inBox[m] = 1; }
  if (boxe.rein) for (let m = L - 300; m <= L; m++) { vlim[m] = Math.min(vlim[m], BOXEN_TEMPO); inBox[m] = 1; }
  // Kurve, auf die man gerade zufährt (für die Bremskraft)
  let k = 0;
  for (let m = L; m >= 0; m--) {
    if (kurveAn[m] >= 0) k = kurveAn[m];
    naechste[m] = k;
  }

  const v = new Float64Array(L + 1);
  v[0] = Math.min(vlim[0], startTempo ?? vlim[0]);
  for (let durchgang = 0; durchgang < 2; durchgang++) {
    for (let m = 0; m < L; m++) v[m + 1] = Math.min(vlim[m + 1], Math.sqrt(v[m] * v[m] + 2 * beschleunigung(v[m]) * ausgangAn[m]));
    if (startTempo == null) v[0] = Math.min(vlim[0], v[L]);
  }
  for (let m = L - 1; m >= 0; m--) {
    const dez = VERZOEGERUNG * f.bremse[naechste[m]];
    v[m] = Math.min(v[m], Math.sqrt(v[m + 1] * v[m + 1] + 2 * dez));
  }

  // Lift & Coast: vor der Bremszone früher vom Gas und ausrollen, bis die Bremskurve erreicht ist
  const rollt = new Uint8Array(L + 1);
  DEMO_KURVEN.forEach((kd, i) => {
    const r = Math.round(f.rollen?.[i] ?? 0);
    if (r <= 0) return;
    const kurvenStart = Math.round(kd.bei - kd.laenge / 2);
    let bs = kurvenStart;
    while (bs > 1 && v[bs - 1] > v[bs] + 1e-6) bs--; // Beginn der Bremszone (letzter Hochpunkt davor)
    if (kurvenStart - bs < 10) return; // keine echte Bremszone (z. B. Kurve aus dem Beschleunigen heraus) – nichts zu sparen
    let m = Math.max(1, bs - r);
    let vr = v[m];
    for (; m < kurvenStart; m++) {
      const naechstesV = Math.sqrt(Math.max(1, vr * vr - 2 * ROLL_VERZOEGERUNG));
      if (naechstesV >= v[m + 1]) break; // Bremskurve erreicht – ab hier wird gebremst
      rollt[m] = 1;
      v[m + 1] = naechstesV;
      vr = naechstesV;
    }
  });

  const g = new Float64Array(L + 1);
  const b = new Float64Array(L + 1);
  const l = new Float64Array(L + 1);
  const t = new Float64Array(L + 1);
  const sprit = new Float64Array(L + 1);
  for (let m = 0; m <= L; m++) {
    const n = Math.min(L, m + 1);
    const dv2 = v[n] * v[n] - v[m] * v[m];
    if (rollt[m]) {
      g[m] = 0;
      b[m] = 0;
    } else if (dv2 < -0.5) {
      b[m] = Math.min(1, -dv2 / 2 / VERZOEGERUNG);
      g[m] = 0;
    } else if (dv2 > 0.05) {
      g[m] = Math.min(1, Math.max(0.3, dv2 / 2 / beschleunigung(v[m])));
    } else {
      g[m] = v[m] >= V_MAX - 0.5 ? 1 : 0.45;
    }
    l[m] = lenkung(m, v[m]) * (f.lenkt ?? 1);
    if (m > 0) {
      t[m] = t[m - 1] + 2 / (v[m - 1] + v[m]);
      sprit[m] = sprit[m - 1] + VERBRAUCH_PRO_M * (0.25 + 0.75 * g[m - 1]);
    }
  }
  return { v, g, b, l, t, sprit, boxe: inBox, h: richtungen() };
}

const gangVon = (v: number) => {
  let gang = 1;
  for (let i = 1; i < GANG_AB.length; i++) if (v >= GANG_AB[i]) gang = i + 1;
  return gang;
};
const drehzahlVon = (v: number, gang: number) => {
  const lo = GANG_AB[gang - 1];
  const hi = gang < GANG_AB.length ? GANG_AB[gang] : V_MAX;
  return 4000 + Math.min(1, Math.max(0, (v - lo) / (hi - lo))) * 4200;
};

/** Reproduzierbarer Zufall (gleiche Demo bei gleichem Startwert) */
export function zufall(start: number) {
  let s = start >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export const DEMO_BOXENSTOPP_ALLE = 12;
/** Reifen der Demo (24.12.): So viel Profil kostet eine Runde (VL, VR, HL, HR), so warm sind sie beim Halt (links/Mitte/rechts) */
const REIFEN_VERSCHLEISS = [0.014, 0.01, 0.011, 0.008];
const REIFEN_WARM = [91, 86, 82, 80, 84, 88, 88, 84, 81, 79, 82, 85], REIFEN_KALT = REIFEN_WARM.map(() => 45);

/** Gegner der Demo: fahren die Ideallinie, aber mit eigenem Tempo (faktor > 1 = langsamer) und Vorsprung in Sekunden.
 *  Lena ist etwa gleich schnell (langer Zweikampf), Tom langsamer (wird eingeholt), Mia führt. Namen ausgedacht. */
export const DEMO_GEGNER = [
  { idx: 1, name: "Lena Weber", nummer: "27", faktor: 1.014, vorsprung: 1.5 },
  { idx: 2, name: "Tom Becker", nummer: "7", faktor: 1.026, vorsprung: 6 },
  { idx: 3, name: "Mia Schulz", nummer: "11", faktor: 0.99, vorsprung: 12 },
];

export class DemoFahrt {
  /** Spar-Modus der Demo: ab der nächsten Runde Lift & Coast vor den Bremszonen */
  sparen = false;
  zeit = 0;
  runde = 1;
  sprit = 40;
  letzteRunde: number | null = null;
  besteRunde: number | null = null;
  private start = 0;
  private spritStart = 40;
  private p: Profil;
  private tick = 0;
  private nachgetankt = false;
  private meter = 0;
  private ideal: Profil | null = null;
  /** Fahrhöhe je Ecke beim letzten Messpunkt */
  private federn: number[] | null = null;
  /** Meter auf diesen Reifen am Rundenanfang, und was iRacing über sie meldet: Profil und Temperatur vom letzten Halt */
  private reifenMeter = 0;
  private reifen = { rest: [1, 1, 1, 1], zonen: REIFEN_KALT };
  private readonly rnd: () => number;

  constructor(startwert = 7) {
    this.rnd = zufall(startwert);
    this.p = profil(this.fahrweise());
  }

  sitzung(): Sitzung {
    return {
      strecke: "GSRA-Testring (Demo)", streckenlaengeM: DEMO_LAENGE, fahrzeug: "Demo-GT3", sitzungsart: "Rennen",
      fahrer: [{ idx: 0, name: "Du", nummer: "1" }, ...DEMO_GEGNER.map((g) => ({ idx: g.idx, name: g.name, nummer: g.nummer }))],
      tankL: 100,
      briefing: { ort: null, land: null, boxTempoKmh: Math.round(BOXEN_TEMPO * 3.6), stehend: false, vorfallGrenze: 17, fastRepairs: 1, klassen: 1, aktuell: 0, sitzungen: [{ nr: 0, art: "Race", runden: 30, sekunden: null }] },
    };
  }

  private gauss() {
    return Math.sqrt(-2 * Math.log(1 - this.rnd())) * Math.cos(2 * Math.PI * this.rnd());
  }

  /** alter: Runden auf diesen Reifen – jede kostet etwas Kurventempo, und die Vorderreifen brauchen mehr Lenkung */
  private fahrweise(alter = 0): Fahrweise {
    const f: Fahrweise = {
      lenkt: 1 + 0.005 * alter,
      tempo: DEMO_KURVEN.map(() => 1 - Math.abs(this.gauss() * 0.012)),
      bremse: DEMO_KURVEN.map(() => 1 - Math.abs(this.gauss() * 0.04)),
      ausgang: DEMO_KURVEN.map(() => 1 - Math.abs(this.gauss() * 0.08)),
    };
    // jede 4. Runde ein deutlicher Fehler in einer Kurve
    if (this.runde % 4 === 0) {
      const k = Math.floor(this.rnd() * DEMO_KURVEN.length);
      f.tempo[k] -= 0.05;
      f.bremse[k] -= 0.18;
      f.ausgang[k] -= 0.2;
    }
    f.tempo = f.tempo.map((t) => t - 0.002 * alter);
    for (const liste of [f.tempo, f.bremse, f.ausgang]) for (let i = 0; i < liste.length; i++) liste[i] = Math.max(0.5, liste[i]);
    // Spar-Modus: die Demo-Fahrerin rollt vor den Bremszonen aus (unterschiedlich gut – wie ein Mensch)
    if (this.sparen) f.rollen = DEMO_KURVEN.map(() => Math.max(0, 70 + this.gauss() * 25));
    return f;
  }

  private neueRunde() {
    const dauer = this.p.t[DEMO_LAENGE];
    const warRein = this.p.boxe[DEMO_LAENGE] === 1;
    this.start += dauer;
    if (!warRein) {
      this.letzteRunde = dauer;
      if (this.p.boxe[0] === 0 && (this.besteRunde == null || dauer < this.besteRunde)) this.besteRunde = dauer;
    }
    this.runde++;
    const rein = this.runde % DEMO_BOXENSTOPP_ALLE === 0;
    const endTempo = this.p.v[DEMO_LAENGE];
    this.reifenMeter += DEMO_LAENGE;
    this.p = profil(this.fahrweise(warRein ? 0 : this.reifenMeter / DEMO_LAENGE), { rein, raus: warRein }, endTempo);
    this.spritStart = this.sprit;
    this.nachgetankt = false;
  }

  /** Stand aller Autos (Index 0 = du, 1–3 = Gegner) mit Plätzen nach dem Fortschritt im Rennen */
  /** Position der Gegner: Runde und Meter auf der Runde */
  private gegner(): Array<{ runde: number; meter: number }> {
    const ideal = (this.ideal ??= profil(idealeFahrweise()));
    const T = ideal.t[DEMO_LAENGE];
    return DEMO_GEGNER.map((g) => {
      const e = Math.max(0, (this.zeit + g.vorsprung) / g.faktor);
      const runden = Math.floor(e / T);
      const rest = e - runden * T;
      let lo = 0;
      let hi = DEMO_LAENGE;
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (ideal.t[m] <= rest) lo = m;
        else hi = m;
      }
      return { runde: runden + 1, meter: lo };
    });
  }

  feld(): Feld {
    const T = (this.ideal ??= profil(idealeFahrweise())).t[DEMO_LAENGE];
    const g = this.gegner();
    const anteil: number[] = [this.meter / DEMO_LAENGE, ...g.map((x) => x.meter / DEMO_LAENGE)];
    const runde: number[] = [this.runde, ...g.map((x) => x.runde)];
    const fortschritt = anteil.map((a, i) => runde[i] + a);
    const platz = fortschritt.map((f) => 1 + fortschritt.filter((x) => x > f).length);
    const zeiten = [this.letzteRunde ?? -1, ...DEMO_GEGNER.map((x) => T * x.faktor)];
    return { zeit: this.zeit, ich: 0, anteil, runde, platz, inBox: anteil.map(() => 0), letzte: zeiten, beste: zeiten,
      zustand: { bremsbalance: 54.5, tc: 4, abs: 3, oelTemp: 98, wasserTemp: 88, spritKgH: null, reifensaetze: null, abschleppen: null, reifenRest: [...this.reifen.rest], reifenTemp: [1, 4, 7, 10].map((i) => this.reifen.zonen[i]),
        reifenTempZonen: [...this.reifen.zonen], reifenDruck: [165, 165, 160, 160], reifenMeter: [0, 0, 0, 0].map(() => Math.floor(Math.max(0, this.reifenMeter + this.meter) / 100) * 100),
        boxArbeit: this.p.boxe[0] === 1 && this.meter > 80 && this.meter < 160 } };
  }

  /** Spotter wie in iRacing (CarLeftRight): Gegner mit ungerader Nummer kommen links, die anderen rechts vorbei */
  private seite(): number {
    let links = 0, rechts = 0;
    this.gegner().forEach((x, i) => {
      let d = x.meter - this.meter;
      if (d > DEMO_LAENGE / 2) d -= DEMO_LAENGE;
      if (d < -DEMO_LAENGE / 2) d += DEMO_LAENGE;
      if (Math.abs(d) < 5) { if (DEMO_GEGNER[i].idx % 2 === 1) links++; else rechts++; }
    });
    if (links && rechts) return 4;
    if (links >= 2) return 5;
    if (rechts >= 2) return 6;
    return links ? 2 : rechts ? 3 : 1;
  }

  /** Nächster Messpunkt nach `dt` Sekunden */
  weiter(dt: number): Probe {
    this.zeit += dt;
    this.tick++;
    while (this.zeit - this.start >= this.p.t[DEMO_LAENGE]) this.neueRunde();
    const tRunde = this.zeit - this.start;
    const t = this.p.t;
    let lo = 0;
    let hi = DEMO_LAENGE;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (t[m] <= tRunde) lo = m;
      else hi = m;
    }
    const f = t[hi] > t[lo] ? (tRunde - t[lo]) / (t[hi] - t[lo]) : 0;
    const meter = lo + f;
    this.meter = meter;
    const w = (a: Float64Array) => a[lo] + (a[hi] - a[lo]) * f;
    const tempo = w(this.p.v);
    const gang = gangVon(tempo);
    // Nachtanken an der Box (80 m nach der Linie in der Ausfahrtsrunde)
    if (this.p.boxe[0] === 1 && !this.nachgetankt && meter > 80) {
      this.nachgetankt = true;
      this.spritStart = 60 + w(this.p.sprit);
      const auf = (this.reifenMeter + meter) / DEMO_LAENGE;
      this.reifen = { rest: REIFEN_VERSCHLEISS.map((x) => Math.max(0, 1 - x * auf)), zonen: REIFEN_WARM };
    }
    // neue Reifen: Ihre Strecke beginnt bei null, das Profil bleibt wie bei iRacing bis zum nächsten Halt auf dem alten Wert
    if (this.p.boxe[0] === 1 && meter > 120 && this.reifenMeter > 0) this.reifenMeter = -meter;
    this.sprit = Math.max(0, this.spritStart - w(this.p.sprit));
    // Federn folgen der Straße, die Dämpfer bremsen sie – beim Ausfedern etwas stärker als beim Einfedern
    const ziel = ruhelage(meter, tempo, w(this.p.g), w(this.p.b)), alt = this.federn ?? ziel;
    const hoehe = ziel.map((z, i) => alt[i] + (z - alt[i]) * (1 - Math.exp(-dt / (z < alt[i] ? 0.022 : 0.03))));
    this.federn = hoehe;
    return {
      tick: this.tick,
      zeit: this.zeit,
      runde: this.runde,
      anteil: meter / DEMO_LAENGE,
      meter,
      tempo,
      drehzahl: drehzahlVon(tempo, gang),
      gang,
      gas: w(this.p.g),
      bremse: w(this.p.b),
      lenkung: w(this.p.l),
      sprit: this.sprit,
      rundenzeit: tRunde,
      letzteRunde: this.letzteRunde,
      besteRunde: this.besteRunde,
      aufStrecke: true,
      inBox: this.p.boxe[Math.round(meter)] === 1,
      // Wetter wie an einem Sommertag: die Strecke heizt sich langsam auf (1 °C je 4 Minuten, höchstens +8 °C) –
      // so zeigt auch die Demo die Bedingungen im Setup-Vergleich (Wunsch 07.12.: faire Vergleiche)
      luftTemp: 21,
      streckeTemp: 30 + Math.min(8, this.zeit / 240),
      richtung: w(this.p.h),
      seite: this.seite(),
      fahrhoehe: hoehe,
      daempferWeg: hoehe.map((h) => 0.1 - h),
      daempferTempo: hoehe.map((h, i) => (alt[i] - h) / dt),
    };
  }
}

/** Spielt die Demo in Echtzeit (oder im Zeitraffer) ab und liefert alle 50 ms ein Bündel Messpunkte */
export class DemoQuelle {
  faktor = 1;
  private timer: ReturnType<typeof setInterval> | null = null;
  private rest = 0;
  readonly fahrt: DemoFahrt;
  private readonly senden: (p: Probe[]) => void;
  private readonly feldSenden: ((f: Feld) => void) | null;
  private naechstesFeld = 0;

  constructor(senden: (p: Probe[]) => void, feldSenden: ((f: Feld) => void) | null = null, startwert = Date.now() % 100000) {
    this.senden = senden;
    this.feldSenden = feldSenden;
    this.fahrt = new DemoFahrt(startwert);
  }

  get laeuft() {
    return this.timer != null;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.rest += 0.05 * this.faktor * 60;
      const n = Math.floor(this.rest);
      this.rest -= n;
      const liste: Probe[] = [];
      for (let i = 0; i < n; i++) {
        liste.push(this.fahrt.weiter(1 / 60));
        // Stand aller Autos viermal pro Sekunde (Simulationszeit), wie bei der echten Simulation
        if (this.feldSenden && this.fahrt.zeit >= this.naechstesFeld) {
          this.naechstesFeld = this.fahrt.zeit + 0.1; // wie die App: zehnmal pro Sekunde
          this.feldSenden(this.fahrt.feld());
        }
      }
      if (liste.length) this.senden(liste);
    }, 50);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
