// Unter- und Übersteuern erkennen (Wunsch 05.12.) – aus Lenkradwinkel, Fahrtrichtung und Tempo, ohne Fahrzeugdaten.
//
// Idee: Wie stark ein Auto bei einer Lenkung einlenkt, lernt die App aus den Runden selbst – aus den Stellen, an denen
// das Auto noch weit weg vom Grenzbereich ist (mäßige Querbeschleunigung, ruhiges Lenkrad). Dort gilt:
// Lenkung = Krümmung × (A + B·v²) (A: Lenkübersetzung und Radstand, B: das gewöhnliche Untersteuern bei mehr Tempo).
// Fund 21.12.: aus EINER Runde schwankte die Übersetzung desselben Autos zwischen 6 und 14 – aus 3° Untersteuern wurden
// 9°. Darum zählen alle Runden des Autos (LenkModell), und je dünner die Daten, desto mehr das übliche Maß von Rennautos.
// Im Grenzbereich vergleichen wir dann die echte Lenkung mit der, die für die gefahrene Krümmung nötig wäre:
//  * deutlich MEHR Lenkung als nötig → die Vorderräder schieben: Untersteuern
//  * deutlich WENIGER oder sogar Gegenlenken → das Heck dreht mehr, als gelenkt wird: Übersteuern
// Zusätzlich: in welcher Phase (Einlenken, Scheitel, Ausgang) und ob dabei gebremst oder Gas gegeben wurde.
// Ohne Fahrtrichtung (ältere Runden) oder bei zu wenig ruhigen Stellen sagt die Funktion lieber nichts.

import { kurveText, RASTER, type Kurve } from "./analyse.ts";
import { querVorzeichen } from "./fahrspur.ts";
import type { Punkt } from "./runden.ts";

export type Verhalten = {
  kurve: Kurve;
  art: "untersteuern" | "uebersteuern";
  phase: "einlenken" | "scheitel" | "ausgang";
  mit: "bremse" | "gas" | "rollen";
  staerke: "leicht" | "deutlich";
  /** Untersteuern: so viel Prozent mehr Lenkung als nötig (gerundet) */
  mehrLenkung: number | null;
  gegenlenken: boolean;
  /** wie lange (Sekunden) es auffällig war */
  dauer: number;
  /** dieselbe Stelle in der Referenzrunde: „auch“ (eher Auto/Setup), „nicht“ (Fahrweise), null (keine Referenz) */
  referenz: "auch" | "nicht" | null;
  text: string;
  tipp: string;
};

export type Fahrverhalten = { kalibriert: boolean; kurven: Verhalten[] };

const wickeln = (d: number) => {
  let x = d % (2 * Math.PI);
  if (x > Math.PI) x -= 2 * Math.PI;
  if (x < -Math.PI) x += 2 * Math.PI;
  return x;
};

type Probe = { a: number; t: number; v: number; l: number; g: number; b: number; k: number; quer: number; /** Querbewegung (m/s, + = rechts), NaN = nicht gemessen */ q: number;
  /** Lenkrad in Ruhe und Drehung gleichmäßig: nur solche Stellen taugen zum Lernen des Lenkmodells */ ruhig: boolean };

/** Krümmung (1/m) und Querbeschleunigung (m/s²) je Messpunkt aus der Änderung der Fahrtrichtung */
function proben(punkte: Punkt[]): Probe[] {
  const aus: Probe[] = [];
  const vz = querVorzeichen(punkte);
  const w = 4; // ±4 Punkte (bei 60 je Sekunde ±0,07 s): glättet das Messrauschen, ohne Kurven zu verwischen
  for (let i = w; i < punkte.length - w; i++) {
    const p = punkte[i - w], q = punkte[i + w], m = punkte[i];
    if (!Number.isFinite(p.r) || !Number.isFinite(q.r) || !Number.isFinite(m.r)) continue;
    const dt = q.t - p.t;
    if (!(dt > 0.02 && dt < 1)) continue;
    const gier = wickeln(q.r - p.r) / dt;
    const v = Math.max(m.v, 1);
    aus.push({ a: m.a, t: m.t, v: m.v, l: m.l, g: m.g, b: m.b, k: gier / v, quer: Math.abs(gier * v), q: vz && m.q != null ? vz * m.q : NaN, ruhig: Math.abs(q.l - p.l) < 0.5 * dt });
  }
  for (let i = 0; i < aus.length; i++) {
    const p = aus[Math.max(0, i - w)], q = aus[Math.min(aus.length - 1, i + w)];
    if (q.t > p.t && Math.abs(q.k * q.v - p.k * p.v) > 0.35 * (q.t - p.t)) aus[i].ruhig = false;
  }
  return aus;
}

const quantil = (w: number[], q: number) => {
  if (!w.length) return NaN;
  const s = [...w].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))];
};

/** Radstand (m) – nur, um aus der Lenkung die Übersetzung des Lenkrads zu schätzen */
const RADSTAND = 2.7;
/** übliche Lenkübersetzung von Renn- und Sportwagen und ihre Streuung – zählt, solange die Runden wenig verraten */
const UEBLICH = 13.5, STREUUNG = 2.5;

/** Lenkung ≈ A · Krümmung + B · Querbeschleunigung; grenze = Querbeschleunigung am Limit (m/s²) */
export type LenkModell = { A: number; B: number; grenze: number };

/** Lenkmodell aus den ruhigen Stellen einer oder mehrerer Runden desselben Autos; null, wenn es zu wenige gibt */
function modellAus(runden: Probe[][], fuerGrenze = runden): LenkModell | null {
  const alle = runden.length === 1 ? runden[0] : runden.flat();
  const grenze = quantil(fuerGrenze.flat().filter((p) => p.v > 10).map((p) => p.quer), 0.95);
  if (!Number.isFinite(grenze) || grenze < 6) return null; // keine richtigen Kurven in der Runde
  const ruhig = alle.filter((p) => p.ruhig && p.v > 10 && Math.abs(p.k) > 0.0008 && p.quer > 1 && p.quer < grenze * 0.5 && p.b < 0.05);
  const mitLenkung = ruhig.filter((p) => Math.abs(p.k) > 0.002 && Math.abs(p.l) > 0.03);
  if (mitLenkung.length < 40) return null;
  // Vorzeichen (je nach Simulation zeigt die Lenkung anders herum als die Fahrtrichtung) aus der Mehrheit
  const vz = Math.sign(quantil(mitLenkung.map((p) => p.l / p.k), 0.5)) || 1;
  // Ausgleich mit kleinsten Beträgen (Ausreißer wie kleine Rutscher zählen kaum)
  let A = 0, B = 0, streuA = Infinity;
  for (let runde = 0; runde < 6; runde++) {
    let kk = 0, kq = 0, qq = 0, yk = 0, yq = 0;
    for (const p of ruhig) {
      const y = vz * p.l, a = p.k * p.v * p.v, g = runde ? 1 / Math.max(0.01, Math.abs(y - A * p.k - B * a)) : 1;
      kk += g * p.k * p.k; kq += g * p.k * a; qq += g * a * a; yk += g * p.k * y; yq += g * a * y;
    }
    const det = kk * qq - kq * kq;
    if (!(det > 0)) { A = kk > 0 ? yk / kk : 0; B = 0; break; }
    A = (yk * qq - yq * kq) / det;
    B = (yq * kk - yk * kq) / det;
  }
  {
    // wie sicher ist A? Messpunkte hängen etwa eine Sekunde lang zusammen, darum zählt je Sekunde nur einer
    let kk = 0, kq = 0, qq = 0;
    for (const p of ruhig) { const a = p.k * p.v * p.v; kk += p.k * p.k; kq += p.k * a; qq += a * a; }
    const rest = 1.48 * quantil(ruhig.map((p) => Math.abs(vz * p.l - A * p.k - B * p.k * p.v * p.v)), 0.5), det = kk * qq - kq * kq;
    if (det > 0) streuA = Math.sqrt(((rest * rest * qq) / det) * 60) + 1e-6;
  }
  const sd = STREUUNG * RADSTAND, gw = Number.isFinite(streuA) ? 1 / (streuA * streuA) : 0, g0 = 1 / (sd * sd);
  A = Math.max(6 * RADSTAND, Math.min(30 * RADSTAND, (A * gw + UEBLICH * RADSTAND * g0) / (gw + g0)));
  // mit dieser Übersetzung: gewöhnliches Untersteuern – kein Auto lenkt bei mehr Tempo „von selbst“ stärker ein
  B = Math.max(0, quantil(ruhig.map((p) => (vz * p.l - A * p.k) / (p.k * p.v * p.v)), 0.5));
  return { A: A * vz, B: B * vz, grenze };
}
/** Lenkmodell eines Autos aus mehreren Runden (dasselbe Auto, dieselbe Strecke) – für balance() und fahrverhalten().
 *  fuerGrenze: Runden, aus denen die Grenze der Haftung kommt (nur die bei gleicher Nässe) – die Lenkung selbst ist im Regen
 *  dieselbe. Fund 25.12.: mit der trockenen Grenze (19,7 statt 15,5 m/s²) fiel Untersteuern im Regen nicht auf. */
export function lenkModell(runden: Punkt[][], fuerGrenze?: Punkt[][]): LenkModell | null {
  const rechnen = (liste: Punkt[][]) => liste.map((r) => proben(r)).filter((p, i) => p.length >= liste[i].length * 0.5 && p.length > 0);
  const pr = rechnen(runden), g = fuerGrenze ? rechnen(fuerGrenze) : [];
  return pr.length ? modellAus(pr, g.length ? g : pr) : null;
}
/** Welche Runden taugen für das Lenkmodell? Ab drei Runden bei gleicher Nässe nur diese, sonst die letzten zehn überhaupt –
 *  die Grenze kommt immer aus Runden bei gleicher Nässe, wenn es welche gibt */
export function modellRunden<T>(alle: readonly T[], gleich: (r: T) => boolean): { runden: T[]; grenze?: T[] } {
  const nass = alle.filter(gleich).slice(-10);
  return nass.length >= 3 ? { runden: nass } : { runden: alle.slice(-10), ...(nass.length ? { grenze: nass } : {}) };
}

const PHASEN_TEXT = { einlenken: "beim Einlenken", scheitel: "im Scheitel", ausgang: "am Ausgang" } as const;

function beschreiben(art: Verhalten["art"], phase: Verhalten["phase"], mit: Verhalten["mit"], mehr: number | null, gegen: boolean, referenz: Verhalten["referenz"]): { text: string; tipp: string } {
  const r = beschreibenOhneReferenz(art, phase, mit, mehr, gegen);
  if (referenz === "nicht") return { text: `${r.text} In der Referenz nicht – das liegt an der Fahrweise.`, tipp: r.tipp };
  if (referenz === "auch") {
    return { text: `${r.text} In der Referenz auch – dann liegt es eher am Auto oder Setup.`,
      tipp: `${r.tipp} ${art === "untersteuern" ? "Im Setup hilft mehr Haftung vorn (z. B. weicher vorn, mehr Flügel vorn)." : "Im Setup hilft mehr Stabilität hinten (z. B. weicher hinten, mehr Flügel hinten)."}` };
  }
  return r;
}

function beschreibenOhneReferenz(art: Verhalten["art"], phase: Verhalten["phase"], mit: Verhalten["mit"], mehr: number | null, gegen: boolean): { text: string; tipp: string } {
  if (art === "untersteuern") {
    const wie = mehr != null ? ` – du lenkst hier etwa ${mehr} % mehr als in deinen anderen Kurven am Limit` : "";
    const text = `Das Auto schiebt ${PHASEN_TEXT[phase]} über die Vorderräder (Untersteuern)${wie}.`;
    const tipp = phase === "ausgang" || mit === "gas"
      ? "Erst die Lenkung öffnen, dann voll aufs Gas – mit eingeschlagenem Lenkrad schiebt das Auto nach außen."
      : mit === "bremse"
        ? "Etwas früher und sanfter bremsen, damit die Vorderräder beim Einlenken noch Haftung zum Lenken haben."
        : "Etwas langsamer hinein und die Bremse bis ins Einlenken mitnehmen (Trail-Braking) – das gibt den Vorderrädern Last.";
    return { text, tipp };
  }
  const text = `Das Heck kommt ${PHASEN_TEXT[phase]}${gegen ? " – du musst gegenlenken" : ""} (Übersteuern).`;
  const tipp = mit === "gas"
    ? "Gas gefühlvoller aufbauen und erst voll drauf, wenn das Lenkrad aufgeht."
    : mit === "bremse"
      ? "Die Bremse beim Einlenken sanfter lösen – abruptes Loslassen nimmt dem Heck die Last."
      : "Nicht abrupt vom Gas gehen: Lastwechsel mitten in der Kurve macht das Heck leicht.";
  return { text, tipp };
}

type Modell = LenkModell;
type KurvenBild = { amLimit: Probe[]; inKurve: Probe[]; unter: Probe[]; ueber: Probe[]; gegen: Probe[]; mehr: number[]; dtJe: number };

/** Eine Kurve einer Runde vermessen – was auffällt, entscheidet dieselbe Rechnung wie in 3D und Diagramm (rutschenJe) */
function kurveVermessen(pr: Probe[], je: Rutschen[], k: Kurve, m: Modell, n: number): KurvenBild | null {
  const a0 = k.start / n, a1 = k.ende / n;
  const inKurve: Probe[] = [], amLimit: Probe[] = [], unter: Probe[] = [], ueber: Probe[] = [], gegen: Probe[] = [], mehr: number[] = [];
  pr.forEach((p, i) => {
    if (p.a < a0 || p.a > a1 || p.v <= 8) return;
    inKurve.push(p);
    // Grenzbereich: hohe Querbeschleunigung (bezogen auf die Runde) – nur dort sagt die Lenkung etwas über die Haftung
    if (p.quer <= m.grenze * 0.55 || Math.abs(p.k) <= 0.002) return;
    amLimit.push(p);
    const r = je[i];
    if (r.gegen && r.heck > HECK_AB) { gegen.push(p); ueber.push(p); }
    else if (r.heck > HECK_AB + 0.3 && r.heck >= r.vorn) ueber.push(p);
    else if (r.vorn > VORN_AB + 0.3) {
      unter.push(p);
      const noetig = Math.abs(p.k) * (Math.abs(m.A) + Math.abs(m.B) * p.v * p.v);
      if (noetig > 0.01) mehr.push(Math.max(0, Math.abs(p.l) / (noetig + r.normal) - 1));
    }
  });
  if (inKurve.length < 10 || amLimit.length < 6) return null;
  const dtJe = (inKurve[inKurve.length - 1].t - inKurve[0].t) / Math.max(1, inKurve.length - 1);
  return { amLimit, inKurve, unter, ueber, gegen, mehr, dtJe };
}

/** Was in der Kurve auffällt (oder null): Übersteuern zuerst (Gegenlenken ist eindeutig), dann Untersteuern */
function auffaelligIn(b: KurvenBild): { art: Verhalten["art"]; proben: Probe[] } | null {
  const dauer = (w: Probe[]) => w.length * b.dtJe;
  if (dauer(b.gegen) >= 0.1 || (b.ueber.length >= b.amLimit.length * 0.25 && dauer(b.ueber) >= 0.15)) return { art: "uebersteuern", proben: b.ueber };
  if (b.unter.length >= b.amLimit.length * 0.25 && dauer(b.unter) >= 0.15) return { art: "untersteuern", proben: b.unter };
  return null;
}

/**
 * Unter- und Übersteuern je Kurve einer Runde. kurven = Raster-Kurven (wie im Vergleich), n = Raster-Größe.
 * Auffällig heißt: deutlich anders als dieses Auto in den übrigen Kurven am Limit (ein GT3 braucht am Limit überall
 * etwas mehr Lenkung – das ist normal und wird nicht gemeldet), mindestens 0,15 s bzw. ein Viertel der Zeit am Limit.
 * referenz (optional): dieselben Kurven einer anderen Runde – zeigt sie dasselbe, liegt es eher am Auto oder Setup.
 * modell/modellRef (optional): Lenkmodell des Autos aus mehreren Runden – sonst aus der Runde selbst.
 */
export function fahrverhalten(punkte: Punkt[], kurven: Kurve[], n = RASTER, referenz?: Punkt[], modell?: LenkModell | null, modellRef?: LenkModell | null): Fahrverhalten {
  const pr = proben(punkte);
  if (pr.length < punkte.length * 0.5) return { kalibriert: false, kurven: [] };
  const m = modell ?? modellAus([pr]);
  if (!m) return { kalibriert: false, kurven: [] };
  const { je } = rutschenJe(pr, m);
  // Referenz mit ihrem eigenen Lenkmodell (anderes Auto oder Lenkrad möglich); ohne Fahrtrichtung: kein Urteil
  const prRef = referenz && referenz !== punkte ? proben(referenz) : null;
  const mRef = prRef && prRef.length >= referenz!.length * 0.5 ? modellRef ?? modellAus([prRef]) : null;
  const jeRef = prRef && mRef ? rutschenJe(prRef, mRef).je : null;
  const aus: Verhalten[] = [];
  for (const k of kurven) {
    const aS = k.scheitel / n;
    const bild = kurveVermessen(pr, je, k, m, n);
    if (!bild) continue;
    const fund = auffaelligIn(bild);
    if (!fund) continue;
    const { art, proben: auffaellig } = fund;
    const { inKurve, amLimit, unter, gegen } = bild;
    const dauer = (w: Probe[]) => w.length * bild.dtJe;
    let vergleich: Verhalten["referenz"] = null;
    if (prRef && mRef && jeRef) {
      const r = kurveVermessen(prRef, jeRef, k, mRef, n);
      if (r) vergleich = auffaelligIn(r)?.art === art ? "auch" : "nicht";
    }
    // Phase: wo die meisten auffälligen Punkte liegen. Vor dem Scheitel und noch schneller als dort (oder auf der Bremse) =
    // Einlenken, danach und schon wieder schneller (oder auf dem Gas) = Ausgang, dazwischen = Scheitel
    const vMin = Math.min(...inKurve.map((p) => p.v));
    const zone = (p: Probe): Verhalten["phase"] => {
      const schneller = p.v > vMin * 1.02;
      if (p.a < aS && (schneller || p.b > 0.1)) return "einlenken";
      if (p.a > aS && (schneller || p.g > 0.5)) return "ausgang";
      return "scheitel";
    };
    const zaehl = { einlenken: 0, scheitel: 0, ausgang: 0 };
    let gas = 0, bremse = 0;
    for (const p of auffaellig) {
      zaehl[zone(p)]++;
      if (p.b > 0.1) bremse++;
      else if (p.g > 0.6) gas++; // Teilgas zum Halten des Tempos (GT3: oft 30–50 %) zählt als Rollen
    }
    const phase = (Object.entries(zaehl).sort((a, b) => b[1] - a[1])[0][0]) as Verhalten["phase"];
    const mit: Verhalten["mit"] = bremse >= auffaellig.length * 0.4 ? "bremse" : gas >= auffaellig.length * 0.4 ? "gas" : "rollen";
    const mehr = art === "untersteuern" && unter.length ? Math.round((quantil(bild.mehr, 0.5) || 0) * 20) * 5 : null;
    const istGegen = gegen.length > 0 && dauer(gegen) >= 0.1;
    const staerke: Verhalten["staerke"] = istGegen || (mehr != null && mehr >= 50) || auffaellig.length >= amLimit.length * 0.5 ? "deutlich" : "leicht";
    const { text, tipp } = beschreiben(art, phase, mit, mehr, istGegen, vergleich);
    aus.push({ kurve: k, art, phase, mit, staerke, mehrLenkung: mehr, gegenlenken: istGegen, dauer: Math.round(dauer(auffaellig) * 100) / 100, referenz: vergleich, text, tipp });
  }
  return { kalibriert: true, kurven: aus };
}

// ---------------------------------------------------------------- Balance an jeder Stelle (21.12.)
// Fund: „Ich erkenne nicht, wann ein Auto unter- oder übersteuert.“ Je Stelle der Runde in Grad, wie stark eine Achse mehr
// rutscht, als es dieses Auto am Limit sonst tut:
//  * Vorn: so viel Grad mehr stehen die Vorderräder eingeschlagen, als die gefahrene Kurve braucht (Lenkung gegen Drehung).
//  * Hinten: gemessen aus der Querbewegung (App ab 21.12.) – so viel Grad mehr läuft die Hinterachse nach außen. Ohne
//    Messung aus der Lenkung: dreht das Auto mehr, als gelenkt wird (bis zum Gegenlenken), kommt das Heck.

const GRAD = 180 / Math.PI;
/** ab so viel Grad über dem Üblichen beginnt die Anzeige, bei +SPANNE ist sie voll */
export const VORN_AB = 1.2, HECK_AB = 1.5, SPANNE = 3.5;

export type Balance = {
  /** Vorderräder schieben / Heck rutscht: Grad über dem üblichen Maß dieses Autos am Limit, 0 = unauffällig */
  vorn: Float32Array; heck: Float32Array;
  /** beides in einer Zahl: + = Übersteuern, − = Untersteuern (Grad; das Stärkere zählt) */
  grad: Float32Array;
  /** Winkel der Nase zur Fahrtrichtung (Bogenmaß, + = Nase rechts, im Uhrzeigersinn) */
  schwimm: Float32Array;
  /** Gegenlenken an dieser Stelle */
  gegen: Uint8Array;
  /** Querbewegung gemessen (sonst aus der Lenkung gerechnet) */
  gemessen: boolean;
};

type Rutschen = { vorn: number; heck: number; gegen: boolean; beta: number; /** übliches Mehr am Limit (Bogenmaß am Lenkrad) */ normal: number };
/** Je Probe: wie weit die Achsen über das Übliche hinaus rutschen (Grad, vor der Schwelle) */
function rutschenJe(pr: Probe[], m: Modell): { je: Rutschen[]; gemessen: boolean } {
  const limit = (p: Probe) => p.v > 8 && p.quer > m.grenze * 0.55 && Math.abs(p.k) > 0.002;
  const uebersetzung = Math.max(6, Math.min(30, Math.abs(m.A) / RADSTAND)), vz = Math.sign(m.A) || 1;
  // vorn: Lenkung über dem Bedarf der Kurve, am Rad gemessen, in Kurvenrichtung positiv
  const mehr = pr.map((p) => ((vz * p.l - p.k * Math.abs(m.A) - p.k * Math.abs(m.B) * p.v * p.v) * Math.sign(p.k)) / uebersetzung);
  const normal = (w: number[]) => {
    const l = w.filter((x, i) => Number.isFinite(x) && limit(pr[i]));
    return l.length >= 20 ? quantil(l, 0.5) : 0;
  };
  // rutscht das Heck fast immer mit (Median unter null), ist das kein „üblich“ – sonst sähe jede saubere Kurve nach Schieben aus
  const vornNormal = Math.max(0, normal(mehr));
  // hinten, gemessen: Schräglauf = A·Krümmung + B·Querbeschleunigung im ruhigen Bereich; was am Limit darüber hinausgeht
  let gemessen = pr.filter((p) => Number.isFinite(p.q)).length > pr.length * 0.8;
  let heckMehr: number[] = [];
  let ka = 1.3, kb = -0.0015;
  if (gemessen) {
    let kk = 0, kq = 0, qq = 0, yk = 0, yq = 0;
    for (const p of pr) {
      const a = p.k * p.v * p.v, y = p.q / p.v;
      if (!Number.isFinite(p.q) || p.v < 8 || Math.abs(a) < 1 || Math.abs(a) > m.grenze * 0.6 || Math.abs(p.k) < 0.0008 || Math.abs(y) > 0.15) continue;
      kk += p.k * p.k; kq += p.k * a; qq += a * a; yk += p.k * y; yq += a * y;
    }
    const det = kk * qq - kq * kq, a = (yk * qq - yq * kq) / det, b = (yq * kk - yk * kq) / det;
    if (det > 1e-12 && a > 0.2 && a < 2.6 && b < 0.001 && b > -0.02) { ka = a; kb = b; }
    else gemessen = false; // passt zu keinem Auto: lieber nur die Lenkung nehmen
    heckMehr = pr.map((p) => -Math.sign(p.k) * (p.q / Math.max(5, p.v) - ka * p.k - kb * p.k * p.v * p.v));
  }
  const heckNormal = gemessen ? Math.max(0, normal(heckMehr)) : 0;
  return {
    gemessen,
    je: pr.map((p, i) => {
      const am = limit(p), v = am ? (mehr[i] - vornNormal) * GRAD : 0;
      const gegen = am && vz * p.l * Math.sign(p.k) < -0.03;
      let h = am ? (gemessen ? (heckMehr[i] - heckNormal) * GRAD : gegen ? Math.max(HECK_AB + 1, -v) : -v) : 0;
      if (!Number.isFinite(h)) h = 0;
      const beta = gemessen && Number.isFinite(p.q)
        ? Math.asin(Math.max(-0.95, Math.min(0.95, p.q / Math.max(3, p.v))))
        : ka * p.k + kb * p.k * p.v * p.v - (Math.sign(p.k) * Math.max(0, h)) / GRAD;
      return { vorn: v, heck: h, gegen, beta, normal: vornNormal * uebersetzung };
    }),
  };
}

/** Balance je Rasterstelle einer Runde; null ohne Lenk- oder Richtungsdaten */
export function balance(punkte: Punkt[], n = RASTER, modell?: LenkModell | null): Balance | null {
  const pr = proben(punkte);
  if (pr.length < punkte.length * 0.5) return null;
  const m = modell ?? modellAus([pr]);
  if (!m) return null;
  const { je, gemessen } = rutschenJe(pr, m);
  // glätten über ±0,1 s: ein einzelner Ruck am Lenkrad ist noch kein Rutschen
  const w = 6;
  const mittel = (f: (r: Rutschen) => number) => {
    const s = new Float64Array(je.length + 1);
    je.forEach((r, i) => { s[i + 1] = s[i] + f(r); });
    return (i: number) => { const a = Math.max(0, i - w), b = Math.min(je.length, i + w + 1); return (s[b] - s[a]) / (b - a); };
  };
  const gv = mittel((r) => r.vorn), gh = mittel((r) => r.heck), gb = mittel((r) => r.beta);
  const neu = () => new Float32Array(n + 1);
  const vorn = neu(), heck = neu(), schwimm = neu(), grad = neu(), gegen = new Uint8Array(n + 1);
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const a = i / n;
    while (j < pr.length - 1 && Math.abs(pr[j + 1].a - a) <= Math.abs(pr[j].a - a)) j++;
    if (Math.abs(pr[j].a - a) > 0.02) continue;
    vorn[i] = Math.max(0, Math.min(25, gv(j)));
    heck[i] = Math.max(0, Math.min(40, gh(j)));
    schwimm[i] = -Math.max(-0.7, Math.min(0.7, gb(j)));
    if (je[j].gegen) gegen[i] = 1;
    const v = Math.max(0, vorn[i] - VORN_AB), h = Math.max(0, heck[i] - HECK_AB);
    grad[i] = h >= v ? (h > 0 ? heck[i] : 0) : -vorn[i];
  }
  return { vorn, heck, grad, schwimm, gegen, gemessen };
}
/** Stärke 0…1 für Farbe und Anzeige aus Balance.grad */
export const balanceStaerke = (grad: number) => Math.max(0, Math.min(1, (Math.abs(grad) - (grad > 0 ? HECK_AB : VORN_AB)) / SPANNE));

/** kurze Form für den Renningenieur: „Kurve 3: Untersteuern beim Einlenken (Bremse, deutlich)“ */
export function verhaltenKurz(v: Verhalten): string {
  const art = v.art === "untersteuern" ? "Untersteuern" : v.gegenlenken ? "Übersteuern mit Gegenlenken" : "Übersteuern";
  const mit = v.mit === "bremse" ? "beim Bremsen" : v.mit === "gas" ? "mit Gas" : "rollend";
  const ref = v.referenz === "auch" ? ", Referenz auch: eher Auto/Setup" : v.referenz === "nicht" ? ", Referenz nicht: Fahrweise" : "";
  return `${kurveText(v.kurve)}: ${art} ${PHASEN_TEXT[v.phase]} (${mit}, ${v.staerke}${ref})`;
}
