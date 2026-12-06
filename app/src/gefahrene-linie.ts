// Gefahrene Linie ohne GPS (Fund 07.12.: „die Autos fahren Schlangenlinien, die ich nie gefahren bin … ich war deutlich
// weiter außen und fahre jetzt in der Mitte“ – und: „keine Pseudo-Ideallinie, nur die Linien, die wirklich gefahren
// wurden“). Live liefert iRacing keine Position. Bisher fuhr deshalb jede Runde ohne Telemetrie-Datei dieselbe geschätzte
// Ideallinie. Jetzt wird die Linie jeder Runde aus ihren eigenen Daten nachgerechnet:
//  * Richtung der Nase gegen die Streckenmitte: zeigt sie schräg, wandert das Auto zur Seite (aufsummiert über die Runde),
//  * Randsteine, die das Auto in dieser Runde berührt hat (Seite aus dem Streckenprofil), und Stellen neben der Strecke,
//  * die Streckenränder (ein Auto ist gut 2 m breit – seine Mitte bleibt ~0,9 m vom Rand weg).
// Gelöst als Ausgleichsrechnung über die ganze (geschlossene) Runde, danach leicht geglättet.
// Gemessen an echten GPS-Runden (Monza, 6 Runden): im Mittel ~1,9 m neben der echten Linie – die Streckenmitte lag 2,8 m
// daneben. Langsames Driften auf langen Geraden ist aus der Richtung allein nicht zu sehen (dafür reicht kein Kompass);
// Tempo × Zeit hilft nicht: iRacing misst das Tempo so, dass es entlang der Mitte aufgeht.
import type { Flaeche, Punkt } from "./runden.ts";
import type { Pfad, Strecke3d } from "./szene3d.ts";

const wrap = (i: number, n: number) => ((i % n) + n) % n;
const wWinkel = (w: number) => Math.atan2(Math.sin(w), Math.cos(w));
/** halbe Autobreite plus etwas Luft: so weit bleibt die Mitte des Autos vom Rand */
const AUTO_HALB = 0.9;
/** ohne echte Mitte (Strecke aus der Karte = selbst eine gefahrene Linie): so weit darf eine andere Runde daneben liegen */
const KARTE_SPIEL = 8;

/** Gewichte der Ausgleichsrechnung, bezogen auf die Richtung je Stelle (Kehrwert der erwarteten Streuung²) */
export type SchaetzGewichte = { anker: number; mitte: number; glaettenM: number };
const STANDARD: SchaetzGewichte = { anker: 0.005, mitte: 1e-5, glaettenM: 6 };

/** Löst das zyklische Tridiagonalsystem  b_i·x_i − x_{i−1} − x_{i+1} = d_i  (Sherman-Morrison) */
export function zyklischLoesen(b: Float64Array, d: Float64Array): Float64Array {
  const n = b.length;
  const gamma = -b[0];
  const bb = Float64Array.from(b);
  bb[0] -= gamma;
  bb[n - 1] -= 1 / gamma;
  const thomas = (rhs: Float64Array): Float64Array => {
    const c = new Float64Array(n), x = new Float64Array(n), r = new Float64Array(n);
    c[0] = -1 / bb[0];
    r[0] = rhs[0] / bb[0];
    for (let i = 1; i < n; i++) {
      const m = bb[i] + c[i - 1];
      c[i] = -1 / m;
      r[i] = (rhs[i] + r[i - 1]) / m;
    }
    x[n - 1] = r[n - 1];
    for (let i = n - 2; i >= 0; i--) x[i] = r[i] - c[i] * x[i + 1];
    return x;
  };
  const y = thomas(d);
  const u = new Float64Array(n);
  u[0] = gamma;
  u[n - 1] = -1;
  const q = thomas(u);
  const vy = y[0] - y[n - 1] / gamma, vq = q[0] - q[n - 1] / gamma;
  const f = vy / (1 + vq);
  for (let i = 0; i < n; i++) y[i] -= f * q[i];
  return y;
}

/** gleitender Mittelwert (zyklisch), zweimal = weiche Glocke */
function glaetten(o: Float64Array, k: number): Float64Array {
  const n = o.length;
  let a = o;
  for (let pass = 0; pass < 2; pass++) {
    const b = new Float64Array(n);
    let s = 0;
    for (let j = -k; j <= k; j++) s += a[wrap(j, n)];
    for (let i = 0; i < n; i++) {
      b[i] = s / (2 * k + 1);
      s += a[wrap(i + k + 1, n)] - a[wrap(i - k, n)];
    }
    a = b;
  }
  return a;
}

export type GefahreneLinie = {
  /** Fahrlinie fein auf der Strecke (wie aus einer Telemetrie-Datei) */
  pfad: Pfad;
  /** seitlicher Abstand zur Mitte je feinem Punkt (+ = rechts) */
  abstand: Float64Array;
  /** wie viele Stellen von Randsteinen/neben der Strecke festgehalten wurden */
  anker: number;
  /** Gierwinkel der Runde zur Strecke: +1 gleiche Drehrichtung, −1 gespiegelt (für den Heck-Winkel aus fahrverhalten) */
  vorzeichen: 1 | -1;
};

/**
 * Gefahrene Linie einer Runde ohne GPS. Auf einer Strecke aus einer Telemetrie-Datei (echte Mitte, Breite, Randstein-
 * Seiten) mit Randsteinen und Rändern; auf einer Strecke aus der Karte (die Mitte IST dort eine gefahrene Runde) nur aus
 * der Richtung, relativ dazu. null, wenn die Runde keine brauchbare Richtung hat oder nicht zur Strecke passt.
 */
export function gefahreneLinie(punkte: readonly Punkt[], flaechen: readonly Flaeche[] | undefined, s: Strecke3d, gewichte: Partial<SchaetzGewichte> = {}): GefahreneLinie | null {
  const G = { ...STANDARD, ...gewichte };
  const n = s.n;
  if (!(n >= 200) || s.x.length !== n + 1 || s.h.length !== n + 1 || !(s.laenge > 100)) return null;
  const pt = punkte.filter((q) => Number.isFinite(q.r) && Number.isFinite(q.a) && Number.isFinite(q.v) && Number.isFinite(q.l) && q.a >= 0 && q.a < 1);
  if (pt.length < 200 || pt.length < punkte.length * 0.8) return null;
  const zelle = (a: number) => Math.min(n - 1, Math.floor(a * n));
  // Kompass und Strecke abgleichen (Vorzeichen und Versatz) auf den Geraden – wie beim Schwimmwinkel
  const gerade = pt.filter((q) => Math.abs(q.l) < 0.06 && q.v > 15);
  if (gerade.length < 50) return null;
  // Drehrichtung über die ganze Runde entscheiden (auf einem Oval zeigen beide Geraden genau Nord/Süd – dort passen
  // beide Vorzeichen; erst die Kurven zeigen, welches stimmt), den Versatz auf den Geraden
  const median = (w: number[]) => w.sort((a, b) => a - b)[Math.floor(w.length / 2)];
  let beste: { s: number; o: number; rest: number; alle: number } | null = null;
  for (const sg of [1, -1]) {
    let sx = 0, sy = 0;
    for (const q of gerade) { const d = s.h[zelle(q.a)] - sg * q.r; sx += Math.sin(d); sy += Math.cos(d); }
    const o = Math.atan2(sx, sy);
    const rest = median(gerade.map((q) => Math.abs(wWinkel(s.h[zelle(q.a)] - sg * q.r - o))));
    // mittlere Abweichung über alle Punkte: ein falsches Vorzeichen fällt in jeder Kurve auf
    const alle = pt.reduce((m, q) => m + Math.abs(wWinkel(s.h[zelle(q.a)] - sg * q.r - o)), 0) / pt.length;
    if (!beste || alle < beste.alle) beste = { s: sg, o, rest, alle };
  }
  // Median-Abweichung auf den Geraden über ~4,6°: Richtung und Strecke gehören nicht zusammen
  if (!beste || beste.rest > 0.08) return null;
  // Winkel zur Mitte je Zelle (gemittelt); Lücken linear füllen
  const sx = new Float64Array(n), sy = new Float64Array(n), anz = new Uint16Array(n);
  for (const q of pt) {
    const i = zelle(q.a);
    const th = wWinkel(beste.s * q.r + beste.o - s.h[i]);
    sx[i] += Math.sin(th); sy[i] += Math.cos(th); anz[i] = Math.min(65535, anz[i] + 1);
  }
  const th = new Float64Array(n).fill(NaN);
  let bekannt = 0;
  for (let i = 0; i < n; i++) if (anz[i]) { th[i] = Math.max(-0.5, Math.min(0.5, Math.atan2(sx[i], sy[i]))); bekannt++; }
  if (bekannt < n * 0.5) return null;
  for (let i = 0; i < n; i++) {
    if (Number.isFinite(th[i])) continue;
    let a = i, b = i;
    while (!Number.isFinite(th[wrap(a, n)]) && i - a < n) a--;
    while (!Number.isFinite(th[wrap(b, n)]) && b - i < n) b++;
    const ta = th[wrap(a, n)], tb = th[wrap(b, n)];
    th[i] = ta + ((tb - ta) * (i - a)) / Math.max(1, b - a);
  }
  const echteMitte = s.mitHoehe;
  // Anker: Randsteine und „neben der Strecke“ dieser Runde, Seite aus der Strecke (nur bei echter Mitte)
  const w = new Float64Array(n).fill(G.mitte), t = new Float64Array(n), neben = new Uint8Array(n);
  let anker = 0;
  if (echteMitte && G.anker > 0) {
    for (const f of flaechen ?? []) {
      if (!(f.bis >= f.von) || f.bis - f.von > 0.05 || !(f.von >= 0) || !(f.bis <= 1)) continue;
      const von = Math.floor(f.von * n), bis = Math.ceil(f.bis * n);
      const liste = f.art === "randstein" ? s.randsteine : s.neben;
      const passend = liste.find((r) => r.von <= bis + 8 && r.bis >= von - 8);
      if (!passend) continue;
      for (let i = von; i <= bis; i++) {
        const k = wrap(i, n);
        const rand = passend.seite > 0 ? s.halbR[k] : s.halbL[k];
        // auf dem Randstein: Mitte des Autos knapp innerhalb des Randes (ein Rad drauf); neben der Strecke: dahinter
        t[k] = passend.seite * (f.art === "randstein" ? rand - 0.4 : rand + 1.2);
        w[k] = G.anker;
        if (f.art === "neben") neben[k] = 1;
        anker++;
      }
    }
  }
  const hiBei = (i: number) => (echteMitte ? s.halbR[i] - AUTO_HALB + (neben[i] ? 6 : 0) : KARTE_SPIEL);
  const loBei = (i: number) => -(echteMitte ? s.halbL[i] - AUTO_HALB + (neben[i] ? 6 : 0) : KARTE_SPIEL);
  // Ausgleich: Σ (o_{i+1} − o_i − g_i)² + Σ w_i·(o_i − t_i)² + Ränder (aktiv, wenn überschritten)
  let o: Float64Array = new Float64Array(n);
  const randZiel = new Float64Array(n), randAktiv = new Uint8Array(n);
  for (let schritt = 0; schritt < 10; schritt++) {
    const g = new Float64Array(n);
    for (let i = 0; i < n; i++) g[i] = (s.s[i + 1] - s.s[i]) * Math.tan(th[i]) * Math.max(0.6, Math.min(1.4, 1 - s.kr[i] * o[i]));
    const b = new Float64Array(n), d = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      b[i] = 2 + w[i] + (randAktiv[i] ? 1 : 0);
      d[i] = g[wrap(i - 1, n)] - g[i] + w[i] * t[i] + (randAktiv[i] ? randZiel[i] : 0);
    }
    o = zyklischLoesen(b, d);
    let neu = 0;
    for (let i = 0; i < n; i++) {
      if (randAktiv[i]) continue;
      const hi = hiBei(i), lo = loBei(i);
      if (o[i] > hi + 0.05) { randZiel[i] = hi; randAktiv[i] = 1; neu++; }
      else if (o[i] < lo - 0.05) { randZiel[i] = lo; randAktiv[i] = 1; neu++; }
    }
    if (!neu) break;
  }
  if (!o.every(Number.isFinite)) return null;
  // leicht glätten (keine Knicke an Randstein-Enden), dann in die Ränder
  const gl = G.glaettenM > 0 ? glaetten(o, Math.max(1, Math.round(G.glaettenM / (s.laenge / n)))) : o;
  const abstand = new Float64Array(n + 1);
  const x = new Float64Array(n + 1), y = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const k = wrap(i, n);
    const q = Math.max(loBei(k) - 1.2, Math.min(hiBei(k) + 1.2, gl[k]));
    abstand[i] = q;
    x[i] = s.x[i] + Math.cos(s.h[i]) * q;
    y[i] = s.y[i] - Math.sin(s.h[i]) * q;
  }
  return { pfad: { x, y }, abstand, anker, vorzeichen: beste.s > 0 ? 1 : -1 };
}
