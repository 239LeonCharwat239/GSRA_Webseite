// Zähllinie, Asphalt und Ideallinie (Fund 22.12.).
//
// iRacing zählt die Meter einer Runde (LapDist) NICHT entlang der Streckenmitte, sondern entlang einer Rennlinie: vor der
// Kurve außen, am Scheitel innen, am Ausgang wieder außen. Nachgeprüft an vier echten Aufzeichnungen gegen öffentlich
// vermessene Strecken: In Monza liegt die Zähllinie am Scheitel im Schnitt 3,3 m neben der Mitte – immer auf der Innenseite.
// Bis dahin galt sie in der App als Mitte. Darum war der Asphalt verschoben und ein Auto am Rand stand mitten auf der Strecke
// oder auf der falschen Seite („ganz rechts gefahren, angezeigt wird ganz links“).
//
// Daraus folgen zwei Dinge:
//  1. Die echte Mitte lässt sich zurückrechnen: Sie liegt so, dass die rundeste Linie, die zwischen die Ränder passt, die
//     Zähllinie ist. Danach stimmt die Mitte auf gut 1 m (vorher 2,2 m) und die Länge genau: Monza 5799 m (amtlich 5793 m),
//     Oschersleben 3674 m (3667 m) – die Zähllinie ist 5751 und 3610 m lang.
//  2. Die Ideallinie muss niemand erfinden: Es ist die Zähllinie selbst. Verglichen mit der rundesten Linie im vermessenen
//     Asphalt liegt sie in Kurven 1,2 m daneben (die Streckenmitte 2,4 m). Und wie weit ein Auto neben ihr fährt, ist genau
//     das, was fahrspur.ts misst – unabhängig davon, wie breit die Strecke ist.
// Sie kennt weder Reifen noch Setup noch Regen – eine schnelle Runde darf etwas anders aussehen.
import type { Kurve } from "./analyse.ts";
import type { Randstein3d, Streckenprofil } from "./profil.ts";

/** typische halbe Breite einer Rennstrecke (m) – gilt, bis Randsteine oder Fahrten etwas anderes zeigen */
export const HALB_TYPISCH = 5;
/** so weit liegt die Zähllinie höchstens neben der Mitte (m): Rand minus halbes Auto minus ein wenig Luft */
const LAGE_MAX = 3.75;
/** „auf der Ideallinie“: Mitte des Autos höchstens so weit daneben (m) – eine halbe Autobreite */
export const TREFFER_M = 1;

const wrap = (i: number, n: number) => ((i % n) + n) % n;

/** Löst (H + diag) d = r für eine ringförmige Matrix mit je zwei Nachbarn. Die Reihenfolge 0, n−1, 1, n−2, … macht aus
 *  dem Ring ein Band der Breite 4 – danach genügt eine gewöhnliche Cholesky-Zerlegung */
function ringLoeser(n: number) {
  const B = 5, platz = new Int32Array(n), wer = new Int32Array(n);
  for (let i = 0, a = 0, b = n - 1; i < n; i++) wer[i] = i % 2 ? b-- : a++;
  for (let k = 0; k < n; k++) platz[wer[k]] = k;
  const band = new Float64Array(n * B), y = new Float64Array(n);
  return (h0: Float64Array, h1: Float64Array, h2: Float64Array, diag: Float64Array, r: Float64Array, d: Float64Array): boolean => {
    band.fill(0);
    const setze = (i: number, j: number, w: number) => {
      const a = platz[i], b = platz[j], z = Math.max(a, b);
      band[z * B + Math.abs(a - b)] += w;
    };
    for (let i = 0; i < n; i++) {
      band[platz[i] * B] += h0[i] + diag[i];
      setze(i, wrap(i + 1, n), h1[i]);
      setze(i, wrap(i + 2, n), h2[i]);
    }
    for (let k = 0; k < n; k++) {
      for (let j = Math.min(B - 1, k); j >= 0; j--) {
        let s = band[k * B + j];
        for (let m = 1; j + m < B && k - j - m >= 0; m++) s -= band[k * B + j + m] * band[(k - j) * B + m];
        if (j) band[k * B + j] = s / band[(k - j) * B];
        else {
          if (!(s > 0)) return false;
          band[k * B] = Math.sqrt(s);
        }
      }
    }
    for (let k = 0; k < n; k++) {
      let s = r[wer[k]];
      for (let j = 1; j < B && k - j >= 0; j++) s -= band[k * B + j] * y[k - j];
      y[k] = s / band[k * B];
    }
    for (let k = n - 1; k >= 0; k--) {
      let s = y[k];
      for (let j = 1; j < B && k + j < n; j++) s -= band[(k + j) * B + j] * y[k + j];
      y[k] = s / band[k * B];
    }
    for (let k = 0; k < n; k++) d[wer[k]] = y[k];
    return true;
  };
}

/** Richtung „rechts“ je Punkt einer geschlossenen Linie (n Punkte) */
function quer(x: ArrayLike<number>, y: ArrayLike<number>, n: number): { qx: Float64Array; qy: Float64Array } {
  const qx = new Float64Array(n), qy = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = wrap(i - 1, n), b = wrap(i + 1, n), dx = x[b] - x[a], dy = y[b] - y[a], l = Math.hypot(dx, dy) || 1;
    qx[i] = dy / l;
    qy[i] = -dx / l;
  }
  return { qx, qy };
}

/** Die rundeste Linie zwischen zwei Rändern: Abstand zur Mitte je Punkt (m, + = rechts), höchstens „grenze“ nach beiden
 *  Seiten. Minimiert wird Σ Krümmung² × Weg – wo die Kurve am rundesten ist, geht bei gleichem Grip das meiste Tempo.
 *  Krümmung und Weg hängen selbst von der Linie ab, darum viermal neu angesetzt. null bei unbrauchbarer Form. */
export function rundesteLinie(px: ArrayLike<number>, py: ArrayLike<number>, grenze: number | { r: ArrayLike<number>; l: ArrayLike<number> }): Float64Array | null {
  const n = px.length - 1;
  if (n < 50 || py.length !== n + 1) return null;
  const { qx: nx, qy: ny } = quer(px, py, n), lo = new Float64Array(n), hi = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(px[i]) || !Number.isFinite(py[i])) return null;
    hi[i] = Math.max(0.3, typeof grenze === "number" ? grenze : grenze.r[i]);
    lo[i] = -Math.max(0.3, typeof grenze === "number" ? grenze : grenze.l[i]);
  }
  const o = new Float64Array(n), h0 = new Float64Array(n), h1 = new Float64Array(n), h2 = new Float64Array(n), f = new Float64Array(n);
  const loese = ringLoeser(n);
  for (let ansatz = 0; ansatz < 4; ansatz++) {
    // Krümmung linear in o: κ ≈ N·(P₋ − 2P + P₊) / s²  mit N = quer zur bisherigen Linie, s = Weg je Stück dort
    const X = (i: number) => px[i] + nx[i] * o[i], Y = (i: number) => py[i] + ny[i] * o[i];
    h0.fill(0); h1.fill(0); h2.fill(0); f.fill(0);
    let groesste = 0;
    for (let i = 0; i < n; i++) {
      const a = wrap(i - 1, n), b = wrap(i + 1, n);
      const tx = X(b) - X(a), ty = Y(b) - Y(a), t = Math.hypot(tx, ty) || 1, s = Math.max(0.2, t / 2);
      const qx = ty / t, qy = -tx / t, g = 1 / s ** 1.5; // Gewicht: κ² × s = (Zähler / s^1,5)²
      const ka = g * (qx * nx[a] + qy * ny[a]), km = -2 * g * (qx * nx[i] + qy * ny[i]), kb = g * (qx * nx[b] + qy * ny[b]);
      const c = g * (qx * (px[a] - 2 * px[i] + px[b]) + qy * (py[a] - 2 * py[i] + py[b]));
      h0[a] += ka * ka; h0[i] += km * km; h0[b] += kb * kb;
      h1[a] += ka * km; h1[i] += km * kb; h2[a] += ka * kb;
      f[a] += ka * c; f[i] += km * c; f[b] += kb * c;
      groesste = Math.max(groesste, h0[a], h0[i], h0[b]);
    }
    if (!(groesste > 0) || !Number.isFinite(groesste)) return null;
    for (let i = 0; i < n; i++) { h0[i] = h0[i] / groesste + 1e-9; h1[i] /= groesste; h2[i] /= groesste; f[i] /= groesste; }
    if (!mitGrenzen(n, h0, h1, h2, f, lo, hi, o, loese)) return null;
  }
  const aus = new Float64Array(n + 1);
  aus.set(o);
  aus[n] = o[0];
  return aus;
}

/** ½ oᵀHo + fᵀo → klein, lo ≤ o ≤ hi (primal-duales Innere-Punkte-Verfahren) */
function mitGrenzen(n: number, h0: Float64Array, h1: Float64Array, h2: Float64Array, f: Float64Array, lo: Float64Array, hi: Float64Array, o: Float64Array, loese: ReturnType<typeof ringLoeser>): boolean {
  const zl = new Float64Array(n), zu = new Float64Array(n), d = new Float64Array(n), diag = new Float64Array(n), rechts = new Float64Array(n), grad = new Float64Array(n);
  let start = 0;
  for (let i = 0; i < n; i++) {
    o[i] = Math.max(lo[i] + (hi[i] - lo[i]) * 0.02, Math.min(hi[i] - (hi[i] - lo[i]) * 0.02, o[i])); // echt innen beginnen
    start = Math.max(start, Math.abs(f[i]));
  }
  zl.fill(start || 1e-6);
  zu.fill(start || 1e-6);
  for (let schritt = 0; schritt < 60; schritt++) {
    let luecke = 0, rest = 0;
    for (let i = 0; i < n; i++) {
      grad[i] = f[i] + h0[i] * o[i] + h1[i] * o[wrap(i + 1, n)] + h1[wrap(i - 1, n)] * o[wrap(i - 1, n)] + h2[i] * o[wrap(i + 2, n)] + h2[wrap(i - 2, n)] * o[wrap(i - 2, n)];
      luecke += zl[i] * (o[i] - lo[i]) + zu[i] * (hi[i] - o[i]);
      rest = Math.max(rest, Math.abs(grad[i] - zl[i] + zu[i]));
    }
    luecke /= 2 * n;
    if (!Number.isFinite(luecke)) return false;
    if (luecke < 1e-9 * (start || 1) && rest < 1e-6 * (start || 1)) break;
    const mu = luecke * 0.15;
    for (let i = 0; i < n; i++) {
      const sl = o[i] - lo[i], su = hi[i] - o[i];
      diag[i] = zl[i] / sl + zu[i] / su;
      rechts[i] = -grad[i] + mu / sl - mu / su;
    }
    if (!loese(h0, h1, h2, diag, rechts, d)) return false;
    let weite = 1, weiteZ = 1;
    for (let i = 0; i < n; i++) {
      const sl = o[i] - lo[i], su = hi[i] - o[i];
      if (d[i] < 0) weite = Math.min(weite, (-0.995 * sl) / d[i]);
      else if (d[i] > 0) weite = Math.min(weite, (0.995 * su) / d[i]);
      const dl = mu / sl - zl[i] - (zl[i] / sl) * d[i], du = mu / su - zu[i] + (zu[i] / su) * d[i];
      if (dl < 0) weiteZ = Math.min(weiteZ, (-0.995 * zl[i]) / dl);
      if (du < 0) weiteZ = Math.min(weiteZ, (-0.995 * zu[i]) / du);
    }
    for (let i = 0; i < n; i++) {
      const sl = o[i] - lo[i], su = hi[i] - o[i];
      const dl = mu / sl - zl[i] - (zl[i] / sl) * d[i], du = mu / su - zu[i] + (zu[i] / su) * d[i];
      o[i] += weite * d[i];
      zl[i] += weiteZ * dl;
      zu[i] += weiteZ * du;
    }
  }
  return true;
}

/** Echte Mitte des Asphalts aus der Zähllinie. versatz = Lage der Zähllinie neben der Mitte (m, + = rechts) */
export function mitteAusZaehllinie(x: ArrayLike<number>, y: ArrayLike<number>): { x: Float32Array; y: Float32Array; versatz: Float32Array } | null {
  const o = rundesteLinie(x, y, LAGE_MAX);
  if (!o) return null;
  const n = x.length - 1, { qx, qy } = quer(x, y, n), mx = new Float32Array(n + 1), my = new Float32Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const k = i % n;
    mx[i] = x[k] - qx[k] * o[k];
    my[i] = y[k] - qy[k] * o[k];
  }
  return { x: mx, y: my, versatz: Float32Array.from(o) };
}

const fertig = new WeakMap<Streckenprofil, Streckenprofil>();
/** Profil aus Speicher oder gemeinsamen Daten (x/y = Zähllinie) für die Anzeige: Asphalt um die echte Mitte, Zähllinie
 *  daneben gemerkt. Die gespeicherten Breiten galten um die falsche Mitte und zählen nicht mehr; berührte Randsteine liegen
 *  auf der Seite, auf der die Zähllinie dort läuft (ihre alte Seite war nur geraten, wenn das Auto nah an ihr fuhr). */
export function asphaltProfil(p: Streckenprofil): Streckenprofil {
  if (p.zaehllinie) return p;
  let e = fertig.get(p);
  if (!e) {
    const m = mitteAusZaehllinie(p.x, p.y);
    if (!m) return p;
    const n = p.x.length - 1;
    const flaechen = p.flaechen.map((f): Randstein3d => {
      const v = m.versatz[Math.round(((f.von + f.bis) / 2) * n)] ?? 0;
      return f.art === "randstein" && Math.abs(v) > 1 ? { ...f, seite: v > 0 ? 1 : -1 } : f;
    });
    const { halbe: _halbe, seiten: _seiten, ...ohne } = p;
    fertig.set(p, (e = { ...ohne, x: m.x, y: m.y, breite: 2 * HALB_TYPISCH, flaechen, zaehllinie: { x: p.x, y: p.y }, versatz: m.versatz }));
  }
  return e;
}

/** Die Ideallinie als Linie (x, y, z abwechselnd auf dem Raster) – wie die gefahrenen Linien; null ohne Zähllinie */
const linien = new WeakMap<Streckenprofil, Float32Array>();
export function ideallinie(p: Streckenprofil | null | undefined): Float32Array | null {
  if (!p?.zaehllinie) return null;
  let l = linien.get(p);
  if (!l) {
    const { x, y } = p.zaehllinie;
    l = new Float32Array(x.length * 3);
    for (let i = 0; i < x.length; i++) { l[i * 3] = x[i]; l[i * 3 + 1] = y[i]; l[i * 3 + 2] = p.z[i] ?? 0; }
    linien.set(p, l);
  }
  return l;
}

/** Abstand einer gefahrenen Linie (x, y, z auf dem Raster) zur Ideallinie (m, + = rechts) */
export function abstandZurIdeallinie(p: Streckenprofil, linie: ArrayLike<number>): Float64Array | null {
  const z = p.zaehllinie;
  if (!z || linie.length !== z.x.length * 3) return null;
  const n = z.x.length - 1, { qx, qy } = quer(z.x, z.y, n), a = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) a[i] = (linie[i * 3] - z.x[i]) * qx[i % n] + (linie[i * 3 + 1] - z.y[i]) * qy[i % n];
  return a;
}

export type KurvenTreue = {
  kurve: Kurve;
  /** Anteil der Kurve (0 … 1), in dem das Auto auf der Ideallinie war */
  anteil: number;
  /** größter Abstand (m) und wo */
  groessterM: number;
  wo: "einlenken" | "scheitel" | "ausgang";
  /** das Auto war dort weiter innen oder weiter außen als die Ideallinie */
  seite: "innen" | "außen";
};
export type Linientreue = {
  /** Anteil aller Kurven zusammen (0 … 1) – Geraden zählen nicht, dort ist die Linie frei */
  anteil: number;
  /** mittlerer Abstand in den Kurven (m) */
  mittelM: number;
  kurven: KurvenTreue[];
};

/** Wie oft war eine Runde in den Kurven auf der Ideallinie? abstand = Abstand der Runde zu ihr je Rasterpunkt (+ = rechts) */
export function linientreue(abstand: ArrayLike<number>, p: Pick<Streckenprofil, "zaehllinie">, kurven: readonly Kurve[], toleranzM = TREFFER_M): Linientreue | null {
  const z = p.zaehllinie, n = abstand.length - 1;
  if (!z || z.x.length !== n + 1 || !kurven.length) return null;
  const richtung = (i: number) => Math.atan2(z.x[wrap(i + 1, n)] - z.x[wrap(i - 1, n)], z.y[wrap(i + 1, n)] - z.y[wrap(i - 1, n)]);
  const drehung = (i: number) => { const h = richtung(i + 4) - richtung(i - 4); return Math.atan2(Math.sin(h), Math.cos(h)); };
  const aus: KurvenTreue[] = [], gezaehlt = new Uint8Array(n);
  let treffer = 0, alle = 0, summe = 0;
  for (const k of kurven) {
    const lang = k.ende >= k.start ? k.ende - k.start : k.ende + n - k.start;
    if (lang < 2) continue;
    const bisScheitel = k.scheitel >= k.start ? k.scheitel - k.start : k.scheitel + n - k.start;
    let t = 0, m = 0, groesst = 0, wo = 0;
    for (let j = 0; j <= lang; j++) {
      const i = wrap(k.start + j, n), d = abstand[i];
      if (!Number.isFinite(d)) continue;
      const auf = Math.abs(d) <= toleranzM;
      m++;
      if (auf) t++;
      if (Math.abs(d) > Math.abs(groesst)) { groesst = d; wo = j; }
      if (gezaehlt[i]) continue; // zwei Kurven teilen sich eine Stelle: für die ganze Runde nur einmal zählen
      gezaehlt[i] = 1;
      alle++;
      summe += Math.abs(d);
      if (auf) treffer++;
    }
    if (!m) continue;
    // Innenseite: rechts, wo die Linie nach rechts dreht – an der Stelle selbst (Kurvengruppen wechseln die Richtung), auf
    // geraden Stücken nach dem Scheitel der Kurve
    const dort = drehung(k.start + wo), innen = (Math.abs(dort) > 0.03 ? dort : drehung(k.scheitel)) >= 0 ? 1 : -1;
    aus.push({
      kurve: k, anteil: t / m, groessterM: Math.abs(groesst),
      wo: wo < bisScheitel - lang * 0.15 ? "einlenken" : wo > bisScheitel + lang * 0.15 ? "ausgang" : "scheitel",
      seite: Math.sign(groesst) === innen ? "innen" : "außen",
    });
  }
  return alle ? { anteil: treffer / alle, mittelM: summe / alle, kurven: aus } : null;
}

const WO = { einlenken: "beim Einlenken", scheitel: "am Scheitel", ausgang: "am Ausgang" } as const;
/** „am Scheitel 1,8 m zu weit außen“ – meter = fertiger Text in der gewählten Einheit */
export const treueSatz = (k: KurvenTreue, meter: string) => `${WO[k.wo]} ${meter} weiter ${k.seite}`;
