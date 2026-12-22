// Streckenprofil aus .ibt-Runden (Wunsch 04.12.): Strecke mit Höhenmetern, Breite und Randsteine mit Seite.
//
// iRacing zählt die Meter einer Runde (LapDist) entlang einer festen Linie, der ZÄHLLINIE. In einer Kurve ist der Weg
// innen kürzer als sie, außen länger: gefahrener Weg ≈ Weg der Zähllinie × (1 − Krümmung × Abstand nach innen). Daraus
// folgt, wie weit das Auto in jeder Kurve links oder rechts von ihr fuhr; auf Geraden wird dazwischen verbunden.
// Gespeichert und geteilt wird die Zähllinie (x, y, z). Sie ist NICHT die Mitte des Asphalts, sondern läuft wie eine
// Rennlinie (Fund 22.12.) – wo der Asphalt liegt, rechnet ideallinie.ts daraus aus.
import { RASTER } from "./analyse.ts";
import { mitteAusZaehllinie } from "./ideallinie.ts";
import type { GeoLinie } from "./ibt.ts";
import type { Flaeche } from "./runden.ts";
import { querMitteln } from "./querneigung.ts";

const ERDE_M = 6378137;
export type Ursprung = { lat: number; lon: number };
export type Randstein3d = { art: "randstein" | "neben"; von: number; bis: number; seite: 1 | -1 };
export type Streckenprofil = {
  strecke: string;
  datum: string;
  ursprung: Ursprung;
  /** gespeichert: Zähllinie von iRacing; für die Anzeige (zaehllinie gesetzt): echte Mitte des Asphalts – auf dem Raster
   *  (RASTER+1 Punkte): Osten, Norden, Höhe über dem Meer – Meter */
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  breite: number;
  /** halbe Streckenbreite je Rasterpunkt (RASTER+1, Meter) – aus echten Fahrlinien und dem Belag darunter; fehlt bei
   *  älteren Profilen (dann gilt überall breite/2) */
  halbe?: Float32Array;
  /** nur für die Anzeige (nicht gespeichert, nicht geteilt): halbe Breite je Seite aus den eigenen Fahrlinien –
   *  r = rechts (+), l = links (−); siehe seitenBreiten */
  seiten?: Seitenbreiten;
  /** gemessene Querneigung (Höhengewinn je Meter nach rechts, querneigung.ts); fehlt = nicht gemessen, dann eben */
  quer?: Float32Array;
  flaechen: Randstein3d[];
  /** wie viele Runden eingeflossen sind */
  runden: number;
  laengeM: number;
  /** nur für die Anzeige (ideallinie.ts): die Zähllinie = Ideallinie, und ihre Lage neben der Mitte (m, + = rechts) */
  zaehllinie?: { x: Float32Array; y: Float32Array };
  versatz?: Float32Array;
  /** nur für die Anzeige: Strecke aus den Fahrdaten der Runden gerechnet (strecke-aus-runden.ts), nicht aus GPS */
  ausRunden?: { gemessen: number; mitHoehe: boolean };
};

const wrap = (i: number, n: number) => ((i % n) + n) % n;
const winkelDiff = (a: number, b: number) => {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
};

/** GPS → Meter um den Ursprung (für eine Strecke von ein paar Kilometern genau genug) */
export function projizieren(g: GeoLinie, u: Ursprung): { x: Float64Array; y: Float64Array; z: Float64Array } {
  const n = g.lat.length;
  const x = new Float64Array(n), y = new Float64Array(n), z = new Float64Array(n);
  const k = (Math.PI / 180) * ERDE_M;
  const c = Math.cos((u.lat * Math.PI) / 180);
  for (let i = 0; i < n; i++) {
    x[i] = (g.lon[i] - u.lon) * k * c;
    y[i] = (g.lat[i] - u.lat) * k;
    z[i] = g.alt[i];
  }
  return { x, y, z };
}

/** Linie für das Rundenarchiv: x, y, z abwechselnd (RASTER+1 Punkte) im Maß des Streckenprofils */
export function linieFuer(g: GeoLinie, u: Ursprung): Float32Array {
  const p = projizieren(g, u);
  const out = new Float32Array(p.x.length * 3);
  for (let i = 0; i < p.x.length; i++) out.set([p.x[i], p.y[i], p.z[i]], i * 3);
  return out;
}

/** Richtung je Rasterpunkt (0 = Norden, im Uhrzeigersinn) einer geschlossenen Linie */
export function richtungen(x: ArrayLike<number>, y: ArrayLike<number>, n: number): Float64Array {
  const h = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const a = wrap(i - 1, n), b = wrap(i + 1, n);
    h[i] = Math.atan2(x[b] - x[a], y[b] - y[a]);
  }
  return h;
}

/**
 * Seitlicher Abstand der Fahrlinie zur Streckenmitte je Rasterpunkt (Meter, + = rechts in Fahrtrichtung).
 * laengeM = Länge der Streckenmitte. null, wenn zu wenige Kurven auswertbar sind.
 */
export function abstandZurMitte(x: ArrayLike<number>, y: ArrayLike<number>, laengeM: number): Float64Array | null {
  const n = x.length - 1;
  if (n < 50 || !(laengeM > 100)) return null;
  const schritt = laengeM / n;
  const w = Math.max(2, Math.round(15 / schritt));
  const s = new Float64Array(n + 1); // gefahrener Weg
  for (let i = 1; i <= n; i++) s[i] = s[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]);
  const gesamt = s[n];
  const weg = (i: number) => s[wrap(i, n)] + Math.floor(i / n) * gesamt; // über Start/Ziel hinweg
  const h = richtungen(x, y, n);
  // Startwert: in Kurven aus dem kürzeren/längeren Weg (Krümmung der gefahrenen Linie), Geraden verbunden
  const roh = new Float64Array(n).fill(NaN);
  let bekannt = 0;
  for (let i = 0; i < n; i++) {
    const ds = weg(i + w) - weg(i - w);
    if (!(ds > 0)) continue;
    const k = winkelDiff(h[wrap(i - w, n)], h[wrap(i + w, n)]) / ds; // > 0 = Rechtskurve
    if (Math.abs(k) < 1 / 400 || Math.abs(k) > 1 / 8) continue;
    const rechts = (1 - ds / (2 * w * schritt)) / k; // Weg = Mitte × (1 − Krümmung × Abstand rechts)
    if (Math.abs(rechts) > 15) continue;
    roh[i] = rechts;
    bekannt++;
  }
  if (bekannt < n * 0.03) return null;
  return ausgleichen(x, y, h, verbinden(roh, n, w), schritt);
}

/**
 * Ausgleichsrechnung (Gauß-Newton, Gleichungen mit konjugierten Gradienten gelöst): gesucht sind Richtung θ und
 * Abstand o der Mitte an jedem Rasterpunkt, so dass (1) die Mitte c = Linie − o·rechts(θ) zwischen zwei Rasterpunkten
 * genau „schritt“ Meter in Richtung θ vorankommt (iRacing zählt die Meter entlang der Mitte) und (2) sich die Richtung
 * der Mitte ruhig ändert. Am Kurveneingang, wo das Auto quer zieht, ist das genauer als die Schätzung allein.
 */
function ausgleichen(x: ArrayLike<number>, y: ArrayLike<number>, h: Float64Array, start: Float64Array, schritt: number): Float64Array {
  const n = x.length - 1;
  // Richtung ohne Sprünge; über die ganze Runde dreht sie sich um ±360°
  const th0 = new Float64Array(n);
  th0[0] = h[0];
  for (let i = 1; i < n; i++) th0[i] = th0[i - 1] + winkelDiff(h[i - 1], h[i]);
  const T = Math.round((th0[n - 1] + winkelDiff(h[n - 1], h[0]) - th0[0]) / (2 * Math.PI)) * 2 * Math.PI;
  const z = new Float64Array(2 * n);
  z.set(th0, 0);
  z.set(start.subarray(0, n), n);
  const LAMBDA = 3, MU = 0.02, EPS = 1e-6;
  const nr = 4 * n; // 2 Gleichungen je Abschnitt, Ruhe der Richtung, Ruhe des Abstands
  const thJ = (zz: Float64Array, i: number) => zz[i % n] + (i >= n ? T : 0);
  const residuen = (zz: Float64Array, r: Float64Array) => {
    for (let i = 0; i < n; i++) {
      const ti = zz[i], tj = thJ(zz, i + 1), oi = zz[n + i], oj = zz[n + ((i + 1) % n)], m = (ti + tj) / 2;
      r[2 * i] = x[i + 1] - x[i] - oj * Math.cos(tj) + oi * Math.cos(ti) - schritt * Math.sin(m);
      r[2 * i + 1] = y[i + 1] - y[i] + oj * Math.sin(tj) - oi * Math.sin(ti) - schritt * Math.cos(m);
      const tv = i === 0 ? zz[n - 1] - T : zz[i - 1];
      r[2 * n + i] = LAMBDA * (tv - 2 * ti + thJ(zz, i + 1));
      r[3 * n + i] = MU * (oj - oi);
    }
  };
  // J·v und Jᵀ·w ohne die Matrix aufzustellen
  const jv = (zz: Float64Array, v: Float64Array, out: Float64Array) => {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ti = zz[i], tj = thJ(zz, i + 1), oi = zz[n + i], oj = zz[n + j], m = (ti + tj) / 2;
      const cm = Math.cos(m), sm = Math.sin(m);
      out[2 * i] = (-oi * Math.sin(ti) - (schritt / 2) * cm) * v[i] + (oj * Math.sin(tj) - (schritt / 2) * cm) * v[j] + Math.cos(ti) * v[n + i] - Math.cos(tj) * v[n + j];
      out[2 * i + 1] = (-oi * Math.cos(ti) + (schritt / 2) * sm) * v[i] + (oj * Math.cos(tj) + (schritt / 2) * sm) * v[j] - Math.sin(ti) * v[n + i] + Math.sin(tj) * v[n + j];
      out[2 * n + i] = LAMBDA * (v[(i - 1 + n) % n] - 2 * v[i] + v[j]);
      out[3 * n + i] = MU * (v[n + j] - v[n + i]);
    }
  };
  const jtw = (zz: Float64Array, w: Float64Array, out: Float64Array) => {
    out.fill(0);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ti = zz[i], tj = thJ(zz, i + 1), oi = zz[n + i], oj = zz[n + j], m = (ti + tj) / 2;
      const cm = Math.cos(m), sm = Math.sin(m), a = w[2 * i], b = w[2 * i + 1];
      out[i] += (-oi * Math.sin(ti) - (schritt / 2) * cm) * a + (-oi * Math.cos(ti) + (schritt / 2) * sm) * b;
      out[j] += (oj * Math.sin(tj) - (schritt / 2) * cm) * a + (oj * Math.cos(tj) + (schritt / 2) * sm) * b;
      out[n + i] += Math.cos(ti) * a - Math.sin(ti) * b;
      out[n + j] += -Math.cos(tj) * a + Math.sin(tj) * b;
      const c = w[2 * n + i] * LAMBDA;
      out[(i - 1 + n) % n] += c;
      out[i] -= 2 * c;
      out[j] += c;
      const d = w[3 * n + i] * MU;
      out[n + j] += d;
      out[n + i] -= d;
    }
  };
  const r = new Float64Array(nr), g = new Float64Array(2 * n), tmp = new Float64Array(nr), tmp2 = new Float64Array(2 * n);
  const kosten = (zz: Float64Array) => {
    residuen(zz, tmp);
    let s = 0;
    for (let i = 0; i < 2 * n; i++) s += tmp[i] * tmp[i];
    for (let i = 2 * n; i < nr; i++) s += tmp[i] * tmp[i];
    return s;
  };
  let jetzt = kosten(z);
  // Vorkonditionierer: dieselben Gleichungen ohne die paar, die über Start/Ziel greifen – das ist eine Kette (Bandmatrix,
  // Reihenfolge θ0 o0 θ1 o1 …) und lässt sich exakt zerlegen. Die fehlenden Gleichungen holt CG in wenigen Schritten nach.
  const N = 2 * n, B = 4, W = B + 1;
  const band = new Float64Array(N * W);
  const zeile = (idx: number[], wert: number[]) => {
    for (let a = 0; a < idx.length; a++) {
      for (let b = 0; b < idx.length; b++) if (idx[b] <= idx[a]) band[idx[a] * W + (idx[a] - idx[b])] += wert[a] * wert[b];
    }
  };
  const vorbereiten = (zz: Float64Array) => {
    band.fill(0);
    for (let i = 0; i < N; i++) band[i * W] = EPS;
    for (let i = 0; i < n - 1; i++) {
      const ti = zz[i], tj = zz[i + 1], oi = zz[n + i], oj = zz[n + i + 1], m = (ti + tj) / 2, cm = Math.cos(m), sm = Math.sin(m);
      const idx = [2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 3];
      zeile(idx, [-oi * Math.sin(ti) - (schritt / 2) * cm, oj * Math.sin(tj) - (schritt / 2) * cm, Math.cos(ti), -Math.cos(tj)]);
      zeile(idx, [-oi * Math.cos(ti) + (schritt / 2) * sm, oj * Math.cos(tj) + (schritt / 2) * sm, -Math.sin(ti), Math.sin(tj)]);
      zeile([2 * i + 1, 2 * i + 3], [-MU, MU]);
      if (i > 0) zeile([2 * i - 2, 2 * i, 2 * i + 2], [LAMBDA, -2 * LAMBDA, LAMBDA]);
    }
    for (let i = 0; i < N; i++) {
      for (let j = Math.max(0, i - B); j <= i; j++) {
        let s = band[i * W + (i - j)];
        for (let k = Math.max(0, i - B); k < j; k++) s -= band[i * W + (i - k)] * band[j * W + (j - k)];
        band[i * W + (i - j)] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / band[j * W];
      }
    }
  };
  const kette = new Float64Array(N);
  const vorkond = (r: Float64Array, out: Float64Array) => {
    for (let i = 0; i < n; i++) { kette[2 * i] = r[i]; kette[2 * i + 1] = r[n + i]; }
    for (let i = 0; i < N; i++) {
      let s = kette[i];
      for (let k = Math.max(0, i - B); k < i; k++) s -= band[i * W + (i - k)] * kette[k];
      kette[i] = s / band[i * W];
    }
    for (let i = N - 1; i >= 0; i--) {
      let s = kette[i];
      for (let k = i + 1; k <= Math.min(N - 1, i + B); k++) s -= band[k * W + (k - i)] * kette[k];
      kette[i] = s / band[i * W];
    }
    for (let i = 0; i < n; i++) { out[i] = kette[2 * i]; out[n + i] = kette[2 * i + 1]; }
  };
  for (let schrittNr = 0; schrittNr < 12; schrittNr++) {
    residuen(z, r);
    jtw(z, r, g); // Gradient
    vorbereiten(z);
    // (JᵀJ + ε) δ = −Jᵀr mit vorkonditionierten konjugierten Gradienten
    const delta = new Float64Array(2 * n), res = new Float64Array(2 * n), p = new Float64Array(2 * n), ap = new Float64Array(2 * n), q = new Float64Array(2 * n);
    for (let i = 0; i < 2 * n; i++) res[i] = -g[i];
    vorkond(res, q);
    p.set(q);
    let rq = 0;
    for (let i = 0; i < 2 * n; i++) rq += res[i] * q[i];
    const rq0 = rq;
    for (let it = 0; it < 60 && rq > rq0 * 1e-20; it++) {
      jv(z, p, tmp);
      jtw(z, tmp, ap);
      let pap = 0;
      for (let i = 0; i < 2 * n; i++) { ap[i] += EPS * p[i]; pap += p[i] * ap[i]; }
      if (!(pap > 0)) break;
      const alpha = rq / pap;
      let rqNeu = 0;
      for (let i = 0; i < 2 * n; i++) {
        delta[i] += alpha * p[i];
        res[i] -= alpha * ap[i];
      }
      vorkond(res, q);
      for (let i = 0; i < 2 * n; i++) rqNeu += res[i] * q[i];
      const beta = rqNeu / rq;
      rq = rqNeu;
      for (let i = 0; i < 2 * n; i++) p[i] = q[i] + beta * p[i];
    }
    // Schritt annehmen, wenn er die Abweichung verkleinert (sonst halbieren)
    let f = 1, besser = false;
    for (let versuch = 0; versuch < 6; versuch++, f /= 2) {
      for (let i = 0; i < 2 * n; i++) tmp2[i] = z[i] + f * delta[i];
      const k = kosten(tmp2);
      if (k < jetzt) {
        z.set(tmp2);
        besser = jetzt - k > jetzt * 1e-6;
        jetzt = k;
        break;
      }
    }
    if (!besser) break;
  }
  const o = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) o[i] = Math.max(-15, Math.min(15, z[n + i]));
  o[n] = o[0];
  return o;
}

/** glätten (nur über bekannte Punkte) und Lücken auf Geraden linear verbinden – ringsum */
function verbinden(roh: Float64Array, n: number, w: number): Float64Array {
  const glatt = new Float64Array(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    if (Number.isNaN(roh[i])) continue;
    let summe = 0, z = 0;
    for (let k = -w; k <= w; k++) {
      const v = roh[wrap(i + k, n)];
      if (!Number.isNaN(v)) { summe += v; z++; }
    }
    glatt[i] = summe / z;
  }
  const out = new Float64Array(n + 1);
  const stellen: number[] = [];
  for (let i = 0; i < n; i++) if (!Number.isNaN(glatt[i])) stellen.push(i);
  for (let k = 0; k < stellen.length; k++) {
    const a = stellen[k], b = stellen[(k + 1) % stellen.length];
    const laenge = wrap(b - a, n) || n;
    for (let d = 0; d < laenge; d++) out[wrap(a + d, n)] = glatt[a] + ((glatt[b] - glatt[a]) * d) / laenge;
  }
  out[n] = out[0];
  return out;
}

// ---------------------------------------------------------------- Breite je Stelle (Fund 04.12.: „ich war auf Asphalt,
// im 3D fahre ich auf der Wiese“ – die Breite war eine feste Zahl je Strecke; Monza ist eng, Baku auf der Geraden breit)
export const HALB_MIN = 3.5, HALB_MAX = 15;
/** Räder einer Seite auf dem Randstein, die Mitte des Autos auf Asphalt: Der Rand liegt zwischen diesen Abständen neben
 *  der Automitte (das äußere Rad steht rund 0,85 m daneben und ist 0,3 m breit) */
const RAD_AB = 0.6, RAD_BIS = 1.1;
/** Seite, deren Räder auf dem Randstein waren, je Rasterpunkt (1 rechts, −1 links, 0 keine) */
function raederAmRand(flaechen: readonly Flaeche[], n: number): Int8Array {
  const r = new Int8Array(n + 1);
  for (const f of flaechen) {
    if (!f.seite || !(f.bis >= f.von) || f.bis - f.von > 0.25) continue;
    for (let i = Math.max(0, Math.floor(f.von * n)); i <= Math.min(n, Math.ceil(f.bis * n)); i++) r[i] = f.seite;
  }
  return r;
}
/** Belag unter der Mitte des Autos je Rasterpunkt aus den Flächen einer Runde: 0 Asphalt, 1 Randstein, 2 neben der Strecke */
function belagJePunkt(alle: readonly Flaeche[], n: number): Uint8Array {
  const b = new Uint8Array(n + 1), flaechen = alle.filter((f) => !f.seite);
  for (const f of flaechen) {
    if (!(f.bis >= f.von) || f.bis - f.von > 0.25) continue;
    const art = f.art === "neben" ? 2 : 1;
    for (let i = Math.max(0, Math.floor(f.von * n)); i <= Math.min(n, Math.ceil(f.bis * n)); i++) b[i] = Math.max(b[i], art);
  }
  return b;
}

/**
 * Halbe Streckenbreite je Rasterpunkt aus echten Fahrlinien und dem Belag, den iRacing unter dem Auto meldet:
 *  * auf Asphalt → dort ist sicher Strecke: Rand mindestens 1 m (halbe Autobreite) weiter außen
 *  * auf dem Randstein → dort ist der Rand
 *  * neben der Strecke → der Asphalt endet davor (nur, wo keine Fahrt auf Asphalt dagegen spricht)
 * Ohne Fahrt in der Nähe gilt die geschätzte Breite der Strecke. Wo ein Auto breit fuhr, wird die Strecke breiter –
 * geglättet über rund 30 m, damit der Rand ruhig verläuft. Beide Seiten gleich (die Mitte ist die Mitte von iRacing).
 */
export function halbeBreiten(mitte: { x: ArrayLike<number>; y: ArrayLike<number>; breite: number },
  laeufe: ReadonlyArray<{ x: ArrayLike<number>; y: ArrayLike<number>; flaechen: readonly Flaeche[] }>, alt?: ArrayLike<number> | null): Float32Array {
  const n = mitte.x.length - 1;
  const h = richtungen(mitte.x, mitte.y, n);
  const basis = Math.min(9, Math.max(4, mitte.breite / 2));
  const unten = new Float64Array(n + 1), oben = new Float64Array(n + 1).fill(Infinity);
  for (const l of laeufe) {
    if (l.x.length !== n + 1 || l.y.length !== n + 1) continue;
    const belag = belagJePunkt(l.flaechen, n), rad = raederAmRand(l.flaechen, n);
    let vorher = NaN;
    for (let i = 0; i <= n; i++) {
      const lage = (l.x[i] - mitte.x[i]) * Math.cos(h[i]) - (l.y[i] - mitte.y[i]) * Math.sin(h[i]), o = Math.abs(lage);
      const sprung = Number.isFinite(vorher) && Math.abs(o - vorher) > 4; // GPS-Ausreißer: nicht verwenden
      vorher = o;
      if (!Number.isFinite(o) || o > 25 || sprung) continue;
      if (belag[i] === 0 && rad[i] && rad[i] * lage > 0) {
        unten[i] = Math.max(unten[i], o + RAD_AB);
        oben[i] = Math.min(oben[i], o + RAD_BIS);
      } else if (belag[i] === 0) unten[i] = Math.max(unten[i], o + 1);
      else if (belag[i] === 1) unten[i] = Math.max(unten[i], o - 0.3);
      else oben[i] = Math.min(oben[i], o - 0.8);
    }
  }
  const roh = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    roh[i] = Math.max(unten[i], Math.min(basis, oben[i]), alt && Number.isFinite(alt[i]) ? alt[i] : 0);
  }
  // glätten: erst das Breiteste in der Nähe (±12 m), dann mitteln (±16 m) – ringsum
  const schritt = Math.max(0.5, laengeVon(mitte.x, mitte.y) / n);
  const w1 = Math.max(1, Math.round(12 / schritt)), w2 = Math.max(1, Math.round(16 / schritt));
  const maxi = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let k = -w1; k <= w1; k++) m = Math.max(m, roh[wrap(i + k, n)]);
    maxi[i] = m;
  }
  const out = new Float32Array(n + 1);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = -w2; k <= w2; k++) s += maxi[wrap(i + k, n)];
    // nie schmaler als das, wo wirklich Asphalt war
    out[i] = Math.min(HALB_MAX, Math.max(HALB_MIN, s / (2 * w2 + 1), Math.min(HALB_MAX, unten[i])));
  }
  out[n] = out[0];
  return out;
}

// ---------------------------------------------------------------- Breite je Seite (Fund 07.12., Lime Rock: „über die
// Curbs gefahren, aber die Straßen sind extrem breit – als hätte ich die Strecke nicht ausgenutzt“). Bisher galt die
// Breite auf beiden Seiten gleich und wuchs nur: Wer am Ausgang außen breit fuhr, machte die Strecke auch innen am
// Scheitel breiter. Jetzt je Seite: Asphalt unter dem Auto schiebt den Rand nach außen (das Auto ist gut 2 m breit),
// ein Randstein oder „neben der Strecke“ begrenzt ihn auf seiner Seite – auch gegen ältere, zu breite Werte.
export type Seitenbreiten = { r: Float32Array; l: Float32Array; /** Anteil der Ränder, die ein Randstein oder die Wiese festlegt (0…1) – der Rest ist nur „mindestens so breit“ */ gemessen?: number };

export function seitenBreiten(mitte: { x: ArrayLike<number>; y: ArrayLike<number>; breite: number },
  laeufe: ReadonlyArray<{ x: ArrayLike<number>; y: ArrayLike<number>; flaechen: readonly Flaeche[]; /** Abstand Automitte → Rand (m); weniger bei ungenauer Linie */ luft?: number }>, alt?: ArrayLike<number> | { r: ArrayLike<number>; l: ArrayLike<number> } | null): Seitenbreiten | null {
  const n = mitte.x.length - 1;
  const h = richtungen(mitte.x, mitte.y, n);
  const basis = Math.min(9, Math.max(4, mitte.breite / 2));
  // [0] = rechts (+), [1] = links (−)
  const unten = [new Float64Array(n + 1), new Float64Array(n + 1)];
  const oben = [new Float64Array(n + 1).fill(Infinity), new Float64Array(n + 1).fill(Infinity)];
  let daten = false;
  for (const l of laeufe) {
    if (l.x.length !== n + 1 || l.y.length !== n + 1) continue;
    const belag = belagJePunkt(l.flaechen, n), rad = raederAmRand(l.flaechen, n);
    let vorher = NaN;
    for (let i = 0; i <= n; i++) {
      const o = (l.x[i] - mitte.x[i]) * Math.cos(h[i]) - (l.y[i] - mitte.y[i]) * Math.sin(h[i]);
      const sprung = Number.isFinite(vorher) && Math.abs(o - vorher) > 4; // GPS-Ausreißer: nicht verwenden
      vorher = o;
      if (!Number.isFinite(o) || Math.abs(o) > 25 || sprung) continue;
      daten = true;
      const s = o >= 0 ? 0 : 1, a = Math.abs(o);
      if (belag[i] === 0 && rad[i]) {
        // Räder einer Seite auf dem Randstein: dort ist der Rand auf wenige Dezimeter genau, die andere Seite ist Asphalt
        const k = rad[i] > 0 ? 0 : 1, zu = rad[i] * o;
        unten[k][i] = Math.max(unten[k][i], zu + RAD_AB);
        oben[k][i] = Math.min(oben[k][i], Math.max(0, zu + RAD_BIS));
        unten[1 - k][i] = Math.max(unten[1 - k][i], (l.luft ?? 1) - zu);
      } else if (belag[i] === 0) {
        // Auto ganz auf Asphalt: beide Ränder liegen mindestens eine halbe Autobreite neben der Mitte des Autos
        unten[0][i] = Math.max(unten[0][i], o + (l.luft ?? 1));
        unten[1][i] = Math.max(unten[1][i], (l.luft ?? 1) - o);
      } else if (belag[i] === 1) {
        // auf dem Randstein: hier ist der Rand – nicht weit drinnen, nicht weit draußen
        unten[s][i] = Math.max(unten[s][i], a - 0.3);
        oben[s][i] = Math.min(oben[s][i], a + 1.2);
      } else oben[s][i] = Math.min(oben[s][i], Math.max(0, a - 0.8));
    }
  }
  if (!daten) return null;
  const schritt = Math.max(0.5, laengeVon(mitte.x, mitte.y) / n);
  const w1 = Math.max(1, Math.round(12 / schritt)), w2 = Math.max(1, Math.round(16 / schritt));
  const wk = Math.max(1, Math.round(8 / schritt)), w3 = Math.max(1, Math.round(5 / schritt));
  let fest = 0;
  const seite = (k: 0 | 1): Float32Array => {
    const lo = unten[k], hi = oben[k], alte = alt && "r" in alt ? (k ? alt.l : alt.r) : alt;
    // untere Grenze: das Breiteste in der Nähe (±12 m), gemittelt (±16 m)
    const maxi = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let m = 0;
      for (let j = -w1; j <= w1; j++) m = Math.max(m, lo[wrap(i + j, n)]);
      maxi[i] = m;
    }
    // obere Grenze aus Randsteinen und „neben der Strecke“: das Engste in der Nähe (±8 m)
    const roh = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = -w2; j <= w2; j++) s += maxi[wrap(i + j, n)];
      let deckel = Infinity;
      for (let j = -wk; j <= wk; j++) deckel = Math.min(deckel, hi[wrap(i + j, n)]);
      if (Number.isFinite(deckel)) fest++;
      const sonst = alte && Number.isFinite(alte[i]) ? Math.max(alte[i], basis * 0.8) : basis;
      // wo wirklich Asphalt war, gewinnt das immer; sonst die bekannte Breite, begrenzt durch Randstein/Wiese
      roh[i] = Math.max(s / (2 * w2 + 1), Math.min(sonst, deckel), lo[i]);
    }
    // leicht glätten (±5 m), damit der Rand an Randsteinen nicht springt
    const out = new Float32Array(n + 1);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = -w3; j <= w3; j++) s += roh[wrap(i + j, n)];
      out[i] = Math.min(HALB_MAX, Math.max(HALB_MIN, s / (2 * w3 + 1)));
    }
    out[n] = out[0];
    return out;
  };
  const r = seite(0), l = seite(1);
  return { r, l, gemessen: fest / (2 * n) };
}

function laengeVon(x: ArrayLike<number>, y: ArrayLike<number>): number {
  let s = 0;
  for (let i = 1; i < x.length; i++) s += Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]);
  return s;
}

/** Fahrlinie aus dem Archiv (x, y, z abwechselnd) als getrennte Reihen */
export function linieAlsReihen(l: Float32Array): { x: Float64Array; y: Float64Array } | null {
  const n = l.length / 3;
  if (!Number.isInteger(n) || n !== RASTER + 1) return null;
  const x = new Float64Array(n), y = new Float64Array(n);
  for (let i = 0; i < n; i++) { x[i] = l[i * 3]; y[i] = l[i * 3 + 1]; }
  return { x, y };
}

/** Profil mit Breiten je Stelle aus Runden mit echter Fahrlinie (im Maß des Profils) – die alten Breiten bleiben Untergrenze */
export function mitBreiten(p: Streckenprofil, runden: ReadonlyArray<{ linie?: Float32Array; flaechen?: readonly Flaeche[] }>): Streckenprofil {
  const laeufe = runden.flatMap((r) => {
    const l = r.linie ? linieAlsReihen(r.linie) : null;
    return l ? [{ ...l, flaechen: r.flaechen ?? [] }] : [];
  });
  if (!laeufe.length && p.halbe) return p;
  const seiten = seitenBreiten(p, laeufe, p.halbe) ?? undefined;
  return { ...p, halbe: halbeBreiten(p, laeufe, p.halbe), ...(seiten ? { seiten } : {}) };
}

/**
 * Fahrlinie mit dem abgleichen, was iRacing unter dem Auto gemeldet hat (Fund 22.12.: „auf der Wiese, obwohl dort Straße
 * war“). Ohne GPS ist die Linie gerechnet und kann um ein paar Dezimeter, selten Meter danebenliegen. Meldet iRacing dort
 * Asphalt, steht das ganze Auto auf Asphalt; auf dem Randstein darf es überstehen; „neben der Strecke“ bleibt, wie gerechnet.
 * Die Verschiebung wächst und vergeht über rund 25 m, damit die Linie keinen Knick bekommt.
 */
export function anUntergrundAnpassen(l: Float32Array, p: Pick<Streckenprofil, "x" | "y" | "breite" | "halbe" | "seiten">, flaechen: readonly Flaeche[] | undefined): Float32Array {
  const n = p.x.length - 1;
  if (l.length !== (n + 1) * 3) return l;
  const h = richtungen(p.x, p.y, n), belag = flaechen ? belagJePunkt(flaechen, n) : new Uint8Array(n + 1).fill(1), rad = raederAmRand(flaechen ?? [], n);
  const nachRechts = new Float64Array(n), nachLinks = new Float64Array(n);
  let noetig = false;
  for (let i = 0; i < n; i++) {
    if (belag[i] === 2) continue;
    const o = (l[i * 3] - p.x[i]) * Math.cos(h[i]) - (l[i * 3 + 1] - p.y[i]) * Math.sin(h[i]), luft = belag[i] ? -0.7 : 1;
    // Räder am Randstein: auf dieser Seite darf das Auto näher an den Rand
    const r = Math.max(0, (p.seiten?.r[i] ?? p.halbe?.[i] ?? p.breite / 2) - (rad[i] > 0 && luft > 0 ? RAD_AB : luft));
    const li = Math.max(0, (p.seiten?.l[i] ?? p.halbe?.[i] ?? p.breite / 2) - (rad[i] < 0 && luft > 0 ? RAD_AB : luft));
    if (o > r) nachLinks[i] = o - r; else if (o < -li) nachRechts[i] = -li - o;
    if (nachLinks[i] > 0.02 || nachRechts[i] > 0.02) noetig = true;
  }
  if (!noetig) return l;
  const w = Math.max(1, Math.round(12 / Math.max(0.5, laengeVon(p.x, p.y) / n)));
  const weichMax = (roh: Float64Array) => {
    const max = new Float64Array(n), aus = new Float64Array(n);
    for (let i = 0; i < n; i++) for (let k = -w; k <= w; k++) max[i] = Math.max(max[i], roh[wrap(i + k, n)]);
    for (let i = 0; i < n; i++) { for (let k = -w; k <= w; k++) aus[i] += max[wrap(i + k, n)]; aus[i] /= 2 * w + 1; }
    return aus;
  };
  const re = weichMax(nachRechts), li = weichMax(nachLinks), out = Float32Array.from(l);
  for (let i = 0; i <= n; i++) {
    const c = re[i % n] - li[i % n];
    out[i * 3] += Math.cos(h[i]) * c;
    out[i * 3 + 1] -= Math.sin(h[i]) * c;
  }
  return out;
}

/** Halbe Breite an einer Rasterstelle (älteres Profil ohne Breiten: überall gleich) */
export function halbBei(p: Pick<Streckenprofil, "breite" | "halbe">, i: number): number {
  return p.halbe ? p.halbe[Math.max(0, Math.min(p.halbe.length - 1, Math.round(i)))] : p.breite / 2;
}

type Lauf = { geo: GeoLinie; flaechen: Flaeche[]; gueltig: boolean; quer?: Float32Array };

/** Baut (oder ergänzt) das Profil einer Strecke aus den Runden einer .ibt-Datei */
export function profilBauen(strecke: string, laeufe: Lauf[], laengeM: number | null, alt?: Streckenprofil | null): Streckenprofil | null {
  const mitGeo = laeufe.filter((l) => l.geo.lat.length === RASTER + 1);
  const auswahl = mitGeo.some((l) => l.gueltig) ? mitGeo.filter((l) => l.gueltig) : mitGeo;
  if (!auswahl.length) return alt ?? null;
  const n = RASTER;
  const ursprung = alt?.ursprung ?? { lat: auswahl[0].geo.lat[0], lon: auswahl[0].geo.lon[0] };
  const linien = auswahl.map((l) => projizieren(l.geo, ursprung));
  // Länge der Mitte: aus der Datei, sonst die mittlere gefahrene Länge
  const gefahren = linien.map((p) => {
    let s = 0;
    for (let i = 1; i <= n; i++) s += Math.hypot(p.x[i] - p.x[i - 1], p.y[i] - p.y[i - 1]);
    return s;
  });
  const lMitte = laengeM ?? gefahren.reduce((s, x) => s + x, 0) / gefahren.length;

  // je Runde: Mitte = Linie − Abstand × rechts
  const mitten = linien.map((p) => {
    const o = abstandZurMitte(p.x, p.y, lMitte);
    const h = richtungen(p.x, p.y, n);
    const cx = new Float64Array(n + 1), cy = new Float64Array(n + 1);
    for (let i = 0; i <= n; i++) {
      const d = o ? o[i] : 0;
      cx[i] = p.x[i] - Math.cos(h[i]) * d;
      cy[i] = p.y[i] + Math.sin(h[i]) * d;
    }
    return { cx, cy, mitAbstand: !!o };
  });
  const genutzt = mitten.some((m) => m.mitAbstand) ? mitten.filter((m) => m.mitAbstand) : mitten;
  const x = new Float64Array(n + 1), y = new Float64Array(n + 1), zRoh = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) {
    for (const m of genutzt) { x[i] += m.cx[i] / genutzt.length; y[i] += m.cy[i] / genutzt.length; }
    for (const p of linien) zRoh[i] += p.z[i] / linien.length;
  }
  // Höhe etwas glätten (GPS-Höhe zittert), Runde schließen
  const z = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = -4; k <= 4; k++) s += zRoh[wrap(i + k, n)];
    z[i] = s / 9;
  }
  x[n] = x[0]; y[n] = y[0]; z[n] = z[0];
  // mit dem alten Profil mitteln (gleicher Ursprung), höchstens 20 Runden Gewicht für das alte
  const neu = auswahl.length;
  if (alt && alt.x.length === n + 1) {
    const wa = Math.min(20, alt.runden), wn = neu;
    for (let i = 0; i <= n; i++) {
      x[i] = (alt.x[i] * wa + x[i] * wn) / (wa + wn);
      y[i] = (alt.y[i] * wa + y[i] * wn) / (wa + wn);
      z[i] = (alt.z[i] * wa + z[i] * wn) / (wa + wn);
    }
  }

  // Randsteine: Seite und Abstand gegenüber der echten Mitte des Asphalts an den Stellen, an denen das Auto darauf war
  // (22.12.: gegenüber der Zähllinie wäre das Auto am inneren Randstein fast immer „in der Mitte“)
  const hm = richtungen(x, y, n), versatz = mitteAusZaehllinie(x, y)?.versatz;
  const abstandBei = (p: { x: Float64Array; y: Float64Array }, i: number) => (p.x[i] - x[i]) * Math.cos(hm[i]) - (p.y[i] - y[i]) * Math.sin(hm[i]) + (versatz?.[i] ?? 0);
  const funde = auswahl.flatMap((l, k) => randsteineFinden(l.flaechen, (i) => abstandBei(linien[k], i), n));
  // Breite: Abstand der Linie zur Mitte, wo das Auto auf dem Randstein war (= am Rand), sonst weit außen gefahren
  const median = (w: number[]) => (w.length ? [...w].sort((p, q) => p - q)[Math.floor(w.length / 2)] : NaN);
  let halb = median(funde.filter((f) => f.art === "randstein").map((f) => f.abstand)) + 0.6;
  if (!Number.isFinite(halb)) {
    const alle: number[] = [];
    linien.forEach((p) => { for (let i = 0; i < n; i += 5) alle.push(Math.abs(abstandBei(p, i))); });
    alle.sort((p, q) => p - q);
    halb = (alle[Math.floor(alle.length * 0.98)] ?? 5) + 1;
  }
  halb = Math.min(8, Math.max(4.5, halb));
  const breite = alt ? (alt.breite + halb * 2) / 2 : halb * 2;

  // Querneigung: mittlerer Wert der neuen Runden und des bisherigen Profils
  const quer = querMitteln([alt?.quer, ...auswahl.map((l) => l.quer)]);
  const flaechen = zusammenfassen([...(alt?.flaechen ?? []), ...funde.map(({ art, von, bis, seite }) => ({ art, von, bis, seite }))]);
  let laenge = 0;
  for (let i = 1; i <= n; i++) laenge += Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]);
  // Breite je Stelle aus den gefahrenen Linien und dem Belag darunter (alte Breiten bleiben Untergrenze)
  const halbe = halbeBreiten({ x, y, breite }, linien.map((p, k) => ({ x: p.x, y: p.y, flaechen: auswahl[k].flaechen })),
    alt?.halbe?.length === n + 1 ? alt.halbe : null);
  return {
    strecke, datum: new Date().toISOString(), ursprung, breite, halbe, flaechen, runden: (alt?.runden ?? 0) + neu, laengeM: laenge,
    ...(quer ? { quer } : {}),
    x: Float32Array.from(x), y: Float32Array.from(y), z: Float32Array.from(z),
  };
}

/** Randsteine und Stellen neben der Strecke einer Runde mit Seite und Abstand – aus der Lage des Autos (+ = rechts) dort */
export function randsteineFinden(flaechen: readonly Flaeche[], abstand: (i: number) => number, n = RASTER): Array<Randstein3d & { abstand: number }> {
  const funde: Array<Randstein3d & { abstand: number }> = [];
  for (const f of flaechen) {
    const von = Math.max(0, Math.floor(f.von * n)), bis = Math.min(n, Math.ceil(f.bis * n));
    if (!(bis >= von) || bis - von > n / 4) continue;
    let s = 0;
    for (let i = von; i <= bis; i++) s += abstand(i);
    const mittel = s / (bis - von + 1);
    if (f.seite) {
      // Seite steht fest (Räder); abstand wie unten so, dass abstand + 0,6 m der Rand ist
      const a = f.seite * mittel + (RAD_AB + RAD_BIS) / 2 - 0.6;
      if (a >= 1.5) funde.push({ art: f.art, von: f.von, bis: f.bis, seite: f.seite, abstand: a });
      continue;
    }
    if (!(Math.abs(mittel) >= 1.5)) continue; // zu dicht an der Mitte: Seite nicht sicher
    funde.push({ art: f.art, von: f.von, bis: f.bis, seite: mittel > 0 ? 1 : -1, abstand: Math.abs(mittel) });
  }
  return funde;
}

/** überlappende Abschnitte gleicher Art und Seite zusammenlegen (höchstens 400) */
export function zusammenfassen(liste: Randstein3d[]): Randstein3d[] {
  const sortiert = liste.filter((f) => f.bis >= f.von && f.von >= 0 && f.bis <= 1).sort((p, q) => p.von - q.von);
  const out: Randstein3d[] = [];
  for (const f of sortiert) {
    const passend = out.find((o) => o.art === f.art && o.seite === f.seite && f.von <= o.bis + 0.002 && f.bis >= o.von - 0.002);
    if (passend) {
      passend.von = Math.min(passend.von, f.von);
      passend.bis = Math.max(passend.bis, f.bis);
    } else if (out.length < 400) out.push({ ...f });
  }
  return out;
}
