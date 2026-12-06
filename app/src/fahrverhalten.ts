// Unter- und Übersteuern erkennen (Wunsch 05.12.) – aus Lenkradwinkel, Fahrtrichtung und Tempo, ohne Fahrzeugdaten.
//
// Idee: Wie stark ein Auto bei einer Lenkung einlenkt, lernt die App aus der Runde selbst – aus den Stellen, an denen
// das Auto noch weit weg vom Grenzbereich ist (mäßige Querbeschleunigung). Dort gilt: Lenkung = Krümmung × (A + B·v²)
// (A: Lenkübersetzung und Radstand, B: das gewöhnliche, gutmütige Untersteuern des Autos bei mehr Tempo).
// Im Grenzbereich vergleichen wir dann die echte Lenkung mit der, die für die gefahrene Krümmung nötig wäre:
//  * deutlich MEHR Lenkung als nötig → die Vorderräder schieben: Untersteuern
//  * deutlich WENIGER oder sogar Gegenlenken → das Heck dreht mehr, als gelenkt wird: Übersteuern
// Zusätzlich: in welcher Phase (Einlenken, Scheitel, Ausgang) und ob dabei gebremst oder Gas gegeben wurde.
// Ohne Fahrtrichtung (ältere Runden) oder bei zu wenig ruhigen Stellen sagt die Funktion lieber nichts.

import { kurveText, RASTER, type Kurve } from "./analyse.ts";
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

type Probe = { a: number; t: number; v: number; l: number; g: number; b: number; k: number; quer: number };

/** Krümmung (1/m) und Querbeschleunigung (m/s²) je Messpunkt aus der Änderung der Fahrtrichtung */
function proben(punkte: Punkt[]): Probe[] {
  const aus: Probe[] = [];
  const w = 4; // ±4 Punkte (bei 60 je Sekunde ±0,07 s): glättet das Messrauschen, ohne Kurven zu verwischen
  for (let i = w; i < punkte.length - w; i++) {
    const p = punkte[i - w], q = punkte[i + w], m = punkte[i];
    if (!Number.isFinite(p.r) || !Number.isFinite(q.r) || !Number.isFinite(m.r)) continue;
    const dt = q.t - p.t;
    if (!(dt > 0.02 && dt < 1)) continue;
    const gier = wickeln(q.r - p.r) / dt;
    const v = Math.max(m.v, 1);
    aus.push({ a: m.a, t: m.t, v: m.v, l: m.l, g: m.g, b: m.b, k: gier / v, quer: Math.abs(gier * v) });
  }
  return aus;
}

const quantil = (w: number[], q: number) => {
  if (!w.length) return NaN;
  const s = [...w].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))];
};

/** Lenkmodell aus den ruhigen Stellen: Lenkung ≈ k · (A + B·v²); null, wenn es zu wenige gibt */
function lenkModell(pr: Probe[]): { A: number; B: number; grenze: number } | null {
  const grenze = quantil(pr.filter((p) => p.v > 10).map((p) => p.quer), 0.95);
  if (!Number.isFinite(grenze) || grenze < 6) return null; // keine richtigen Kurven in der Runde
  const ruhig = pr.filter((p) => p.v > 12 && Math.abs(p.k) > 0.002 && Math.abs(p.l) > 0.03 && p.quer > 2 && p.quer < grenze * 0.5 && p.b < 0.05);
  if (ruhig.length < 40) return null;
  // Vorzeichen (je nach Simulation zeigt die Lenkung anders herum als die Fahrtrichtung) aus der Mehrheit
  const vz = Math.sign(quantil(ruhig.map((p) => p.l / p.k), 0.5)) || 1;
  // y = Lenkung/Krümmung (positiv gemacht), x = v²: kleinste Quadrate, robust über die mittleren 80 %
  const werte = ruhig.map((p) => ({ x: p.v * p.v, y: (p.l / p.k) * vz })).filter((p) => p.y > 0);
  const lo = quantil(werte.map((p) => p.y), 0.1), hi = quantil(werte.map((p) => p.y), 0.9);
  const mitte = werte.filter((p) => p.y >= lo && p.y <= hi);
  if (mitte.length < 30) return null;
  const mx = mitte.reduce((s, p) => s + p.x, 0) / mitte.length, my = mitte.reduce((s, p) => s + p.y, 0) / mitte.length;
  let sxy = 0, sxx = 0;
  for (const p of mitte) { sxy += (p.x - mx) * (p.y - my); sxx += (p.x - mx) ** 2; }
  let B = sxx > 0 ? sxy / sxx : 0;
  if (B < 0) B = 0; // kein Auto lenkt bei mehr Tempo „von selbst“ stärker ein – dann lieber konstant
  let A = my - B * mx;
  if (A <= 0) { A = my; B = 0; }
  return { A: A * vz, B: B * vz, grenze };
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

type Modell = { A: number; B: number; grenze: number };
type KurvenBild = { amLimit: Probe[]; inKurve: Probe[]; unter: Probe[]; ueber: Probe[]; gegen: Probe[]; summeMehr: number; dtJe: number };

/** Lenkverhältnis q = echte Lenkung / nötige Lenkung (1 = wie im ruhigen Bereich, mehr = schiebt, weniger/negativ = Heck) */
const verhaeltnis = (p: Probe, m: Modell) => {
  const noetig = p.k * (m.A + m.B * p.v * p.v);
  return Math.abs(noetig) < 0.01 ? null : p.l / noetig;
};

/** Alle Kurven-Proben im Grenzbereich: daraus das „Normal“ dieses Autos am Limit (Median von q) */
function grundwert(pr: Probe[], kurven: Kurve[], m: Modell, n: number): number {
  const q: number[] = [];
  for (const k of kurven) {
    for (const p of pr) {
      if (p.a < k.start / n || p.a > k.ende / n || p.v <= 8 || p.quer <= m.grenze * 0.55 || Math.abs(p.k) <= 0.002) continue;
      const x = verhaeltnis(p, m);
      if (x != null && x > 0) q.push(x);
    }
  }
  return q.length >= 20 ? Math.max(0.8, Math.min(2, quantil(q, 0.5))) : 1;
}

/** Eine Kurve einer Runde vermessen – Schwellen relativ zum Normal dieses Autos am Limit */
function kurveVermessen(pr: Probe[], k: Kurve, m: Modell, n: number, basis: number): KurvenBild | null {
  const a0 = k.start / n, a1 = k.ende / n;
  const inKurve = pr.filter((p) => p.a >= a0 && p.a <= a1 && p.v > 8);
  if (inKurve.length < 10) return null;
  // Grenzbereich: hohe Querbeschleunigung (bezogen auf die Runde) – nur dort sagt das Verhältnis etwas über die Haftung
  const amLimit = inKurve.filter((p) => p.quer > m.grenze * 0.55 && Math.abs(p.k) > 0.002);
  if (amLimit.length < 6) return null;
  const dtJe = (inKurve[inKurve.length - 1].t - inKurve[0].t) / Math.max(1, inKurve.length - 1);
  const unter: Probe[] = [], ueber: Probe[] = [], gegen: Probe[] = [];
  let summeMehr = 0;
  const obenGrenze = Math.max(1.25, basis * 1.25), untenGrenze = Math.min(0.65, basis * 0.6);
  for (const p of amLimit) {
    const q = verhaeltnis(p, m);
    if (q == null) continue;
    if (q < -0.05 && Math.abs(p.l) > 0.03) { gegen.push(p); ueber.push(p); }
    else if (q < untenGrenze) ueber.push(p);
    else if (q > obenGrenze) { unter.push(p); summeMehr += q / basis - 1; }
  }
  return { amLimit, inKurve, unter, ueber, gegen, summeMehr, dtJe };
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
 */
export function fahrverhalten(punkte: Punkt[], kurven: Kurve[], n = RASTER, referenz?: Punkt[]): Fahrverhalten {
  const pr = proben(punkte);
  if (pr.length < punkte.length * 0.5) return { kalibriert: false, kurven: [] };
  const m = lenkModell(pr);
  if (!m) return { kalibriert: false, kurven: [] };
  const basis = grundwert(pr, kurven, m, n);
  // Referenz mit ihrem eigenen Lenkmodell (anderes Auto oder Lenkrad möglich); ohne Fahrtrichtung: kein Urteil
  const prRef = referenz && referenz !== punkte ? proben(referenz) : null;
  const mRef = prRef && prRef.length >= referenz!.length * 0.5 ? lenkModell(prRef) : null;
  const basisRef = prRef && mRef ? grundwert(prRef, kurven, mRef, n) : 1;
  const aus: Verhalten[] = [];
  for (const k of kurven) {
    const aS = k.scheitel / n;
    const bild = kurveVermessen(pr, k, m, n, basis);
    if (!bild) continue;
    const fund = auffaelligIn(bild);
    if (!fund) continue;
    const { art, proben: auffaellig } = fund;
    const { inKurve, amLimit, unter, gegen, summeMehr } = bild;
    const dauer = (w: Probe[]) => w.length * bild.dtJe;
    let vergleich: Verhalten["referenz"] = null;
    if (prRef && mRef) {
      const r = kurveVermessen(prRef, k, mRef, n, basisRef);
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
    const mehr = art === "untersteuern" && unter.length ? Math.round((summeMehr / unter.length) * 100 / 5) * 5 : null;
    const istGegen = gegen.length > 0 && dauer(gegen) >= 0.1;
    const staerke: Verhalten["staerke"] = istGegen || (mehr != null && mehr >= 60) || auffaellig.length >= amLimit.length * 0.5 ? "deutlich" : "leicht";
    const { text, tipp } = beschreiben(art, phase, mit, mehr, istGegen, vergleich);
    aus.push({ kurve: k, art, phase, mit, staerke, mehrLenkung: mehr, gegenlenken: istGegen, dauer: Math.round(dauer(auffaellig) * 100) / 100, referenz: vergleich, text, tipp });
  }
  return { kalibriert: true, kurven: aus };
}

/**
 * Für die 3D-Ansicht ohne GPS-Linie (Fund 07.12.: „man erkennt nicht, ob ich gerutscht bin“): je Rasterpunkt, wie weit
 * das Heck herauskommt (Bogenmaß, + = Nase dreht weiter in Richtung wachsender Gierwinkel – das Vorzeichen zur Strecke
 * kennt gefahreneLinie) und wie stark die Vorderräder schieben (0…1). Dieselbe Rechnung
 * wie bei der Erkennung oben: dreht das Auto mehr, als gelenkt wird (bis zum Gegenlenken), kommt das Heck; braucht es
 * deutlich mehr Lenkung als sonst am Limit, schiebt es. Nur fürs Auge – null ohne Lenk- oder Richtungsdaten.
 */
export function rutschen(punkte: Punkt[], n = RASTER): { heck: Float32Array; schieben: Float32Array } | null {
  const pr = proben(punkte);
  if (pr.length < punkte.length * 0.5) return null;
  const m = lenkModell(pr);
  if (!m) return null;
  const amLimit = pr.filter((p) => p.v > 8 && p.quer > m.grenze * 0.55 && Math.abs(p.k) > 0.002);
  const qs = amLimit.map((p) => verhaeltnis(p, m)).filter((x): x is number => x != null && x > 0);
  const basis = qs.length >= 20 ? Math.max(0.8, Math.min(2, quantil(qs, 0.5))) : 1;
  const heck = new Float32Array(n + 1), schieben = new Float32Array(n + 1), anz = new Uint16Array(n + 1);
  for (const p of pr) {
    if (!(p.a >= 0 && p.a <= 1) || p.v <= 8 || Math.abs(p.k) <= 0.002 || p.quer <= m.grenze * 0.45) continue;
    const q = verhaeltnis(p, m);
    if (q == null) continue;
    const i = Math.round(p.a * n);
    // Heck: Lenkung unter 85 % des Normalen (Gegenlenken = mehr als 100 % Mangel) → bis ~10° in die Kurve
    const mangel = Math.max(0, Math.min(1.5, (basis * 0.85 - q) / basis));
    heck[i] += mangel * 0.12 * Math.sign(p.k);
    // Schieben: ab 25 % mehr Lenkung als normal, voll bei doppelt so viel
    schieben[i] += Math.max(0, Math.min(1, (q / basis - 1.25) / 0.75));
    anz[i]++;
  }
  for (let i = 0; i <= n; i++) if (anz[i]) { heck[i] /= anz[i]; schieben[i] /= anz[i]; }
  // glätten (±3 Stellen): kein Zappeln von Punkt zu Punkt
  const glatt = (w: Float32Array) => {
    const aus = new Float32Array(n + 1);
    for (let i = 0; i <= n; i++) {
      let s = 0, k = 0;
      for (let j = -3; j <= 3; j++) { const m2 = i + j; if (m2 >= 0 && m2 <= n) { s += w[m2]; k++; } }
      aus[i] = s / k;
    }
    return aus;
  };
  return { heck: glatt(heck), schieben: glatt(schieben) };
}

/** kurze Form für den Renningenieur: „Kurve 3: Untersteuern beim Einlenken (Bremse, deutlich)“ */
export function verhaltenKurz(v: Verhalten): string {
  const art = v.art === "untersteuern" ? "Untersteuern" : v.gegenlenken ? "Übersteuern mit Gegenlenken" : "Übersteuern";
  const mit = v.mit === "bremse" ? "beim Bremsen" : v.mit === "gas" ? "mit Gas" : "rollend";
  const ref = v.referenz === "auch" ? ", Referenz auch: eher Auto/Setup" : v.referenz === "nicht" ? ", Referenz nicht: Fahrweise" : "";
  return `${kurveText(v.kurve)}: ${art} ${PHASEN_TEXT[v.phase]} (${mit}, ${v.staerke}${ref})`;
}
