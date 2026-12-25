// Warum ging es schief? (Wunsch 24.12.: „dass er auch sieht, du hast dort untersteuert, übersteuert, deswegen kam das dort
// überhaupt zustande“) – aus den Messwerten der letzten Sekunden vor jeder gewerteten Stelle (ausflug.ts).
//
// Genannt wird nur, was gemessen ist:
//  * Das Heck kam weiter herum als bei diesem Auto am Limit üblich (übersteuert) oder die Vorderräder schoben (untersteuert) –
//    dieselbe Rechnung wie in 3D und Diagramm (fahrverhalten.ts). Es zählt Winkel mal Zeit: Ein kurzer Ruck am Lenkrad ist
//    keine Ursache, und was länger als zwei Sekunden her ist, war schon wieder eingefangen. Was das Auto an dieser Stelle auch
//    in der besten Runde macht, geht ab – im Regen rutscht das Heck fast überall ein wenig, ohne dass jemand abfliegt.
//  * Sonst der Unterschied zur besten eigenen Runde an genau dieser Stelle: später gebremst, schneller, früher voll am Gas.
//  * Passt nichts davon, bleibt es bei Ort und X – eine Ursache wird nie geraten.
// Nachgeprüft an echten Runden (25.12.): Interlagos trocken und im Regen, Monza, Oschersleben.
import type { VorfallStelle } from "./ausflug.ts";
import { balance, HECK_AB, VORN_AB, type Balance, type LenkModell } from "./fahrverhalten.ts";
import type { Flaeche, Punkt } from "./runden.ts";

export type Ursache = {
  art: "uebersteuern" | "untersteuern" | "spaet" | "schneller" | "gas";
  /** Pedal, als es losging (nur bei Unter- und Übersteuern) */
  mit: "gas" | "bremse" | "rollen" | null;
  /** gegen die beste eigene Runde: Meter später gebremst, km/h schneller kurz davor; null = kein deutlicher Unterschied */
  bremsM: number | null;
  kmh: number | null;
  /** so viel Grad rutschte die Achse höchstens mehr, als es dieses Auto am Limit sonst tut (nur Unter- und Übersteuern) */
  grad: number | null;
};

const N = 4000;
/** so viel Rutschen gilt als Ursache (Grad über der Schwelle × Sekunden, über das der besten Runde hinaus). Echte Stellen: 1,2 bis
 *  2,9; saubere Runden liegen an 97 von 100 Stellen darunter, trocken an 99. Ohne beste Runde zählt erst deutlich mehr */
const RUTSCHEN = 1, RUTSCHEN_ALLEIN = 1.5;
/** deutlich schneller als die beste Runde: mindestens so viele km/h und so viel Anteil */
const SCHNELLER_KMH = 4, SCHNELLER_ANTEIL = 0.04;
/** deutlich später gebremst bzw. früher voll am Gas (m) */
const BREMSE_M = 8, GAS_M = 15;

type Blick = { t: Float64Array; v: Float64Array; g: Float64Array; b: Float64Array; r: Float64Array };
/** Zeit, Tempo, Gas, Bremse und Fahrtrichtung an N+1 gleichmäßigen Stellen der Runde */
function blick(punkte: readonly Punkt[]): Blick | null {
  if (punkte.length < 200) return null;
  const leer = () => new Float64Array(N + 1), o: Blick = { t: leer(), v: leer(), g: leer(), b: leer(), r: leer() };
  for (let i = 0, j = 0; i <= N; i++) {
    const a = i / N;
    while (j < punkte.length - 2 && punkte[j + 1].a < a) j++;
    const p = punkte[j], q = punkte[j + 1], f = q.a > p.a ? Math.max(0, Math.min(1, (a - p.a) / (q.a - p.a))) : 0;
    const zwischen = (x: number, y: number) => x + (y - x) * f;
    o.t[i] = zwischen(p.t, q.t); o.v[i] = zwischen(p.v, q.v); o.g[i] = zwischen(p.g, q.g); o.b[i] = zwischen(p.b, q.b);
    o.r[i] = f < 0.5 ? p.r : q.r;
  }
  return o;
}

/** Bremspunkte: ab hier wird mindestens 0,3 s lang gebremst, in der Spitze richtig (kurzes Antippen zählt nicht) */
function bremsPunkte(o: Blick, von: number, bis: number): number[] {
  const aus: number[] = [];
  for (let i = Math.max(1, von); i <= bis; i++) {
    if (o.b[i] < 0.15 || o.b[i - 1] >= 0.15) continue;
    let j = i, spitze = 0;
    while (j < N && o.b[j] >= 0.1) spitze = Math.max(spitze, o.b[j++]);
    const vorher = aus.at(-1);
    if (o.t[j] - o.t[i] >= 0.3 && spitze >= 0.25 && !(vorher != null && o.t[i] - o.t[vorher] < 1)) aus.push(i);
  }
  return aus;
}

/** Rutschen von `von` bis `ende` (Grad über der Schwelle × Sekunden); gewicht = wie sehr jede Stelle zählt */
function rutschen(b: Balance, t: Float64Array, von: number, ende: number, gewicht: (i: number) => number): { heck: number; vorn: number } {
  let heck = 0, vorn = 0;
  for (let i = von; i <= ende; i++) {
    const dt = Math.max(0, t[i + 1] - t[i]) * gewicht(i);
    heck += Math.max(0, b.heck[i] - HECK_AB) * dt;
    vorn += Math.max(0, b.vorn[i] - VORN_AB) * dt;
  }
  return { heck, vorn };
}

const mittel = (w: Float64Array, von: number, bis: number) => {
  let s = 0, n = 0;
  for (let i = Math.max(0, von); i <= Math.min(N, bis); i++) { s += w[i]; n++; }
  return n ? s / n : 0;
};

/**
 * Ursache einer gewerteten Stelle; null = nichts Auffälliges gemessen.
 * beste = Messpunkte der besten eigenen Runde bei ähnlicher Nässe, modell = Lenkmodell des Autos (fahrverhalten.ts).
 */
export function ursacheFinden(runde: { punkte: Punkt[]; flaechen?: Flaeche[] }, stelle: VorfallStelle, o: { laengeM: number | null; beste?: Punkt[] | null; modell?: LenkModell | null }): Ursache | null {
  const du = stelle.a != null && Number.isFinite(stelle.a) ? blick(runde.punkte) : null;
  if (!du) return null;
  const ende = Math.max(1, Math.min(N - 1, Math.round(stelle.a! * N))), T = du.t[ende];
  // Ein Dreher wird erst gemeldet, wenn das Auto schon quer steht – dafür weiter zurückschauen
  const weit = stelle.art === "kontrolle" ? 4 : 2.5, voll = weit - 1;
  const ab = (s: number) => { let i = ende; while (i > 0 && T - du.t[i - 1] <= s) i--; return i; };
  let von = ab(weit);
  // gerade erst neben der Strecke gewesen: Es zählt nur die Fahrt danach
  for (const f of runde.flaechen ?? []) if (f.art === "neben" && f.bis < stelle.a! && T - du.t[Math.round(f.bis * N)] >= 0.7) von = Math.max(von, Math.ceil(f.bis * N));

  // 1. Rutscht eine Achse mehr als üblich – und mehr als in der besten Runde an derselben Stelle?
  const ref = o.beste && o.beste !== runde.punkte ? blick(o.beste) : null;
  const b = balance(runde.punkte, N, o.modell), bRef = ref && b ? balance(o.beste!, N, o.modell) : null;
  const gewicht = (i: number) => Math.max(0, Math.min(1, (weit - (T - du.t[i])) / (weit - voll)));
  const meins = b ? rutschen(b, du.t, von, ende, gewicht) : null, dort = bRef ? rutschen(bRef, ref!.t, von, ende, gewicht) : null;
  const heck = meins ? meins.heck - (dort?.heck ?? 0) : 0, vorn = meins ? meins.vorn - (dort?.vorn ?? 0) : 0, genug = dort ? RUTSCHEN : RUTSCHEN_ALLEIN;

  // 2. Was war anders als in der besten eigenen Runde?
  const L = o.laengeM && o.laengeM > 200 ? o.laengeM : null;
  let kmh: number | null = null, bremsM: number | null = null, gasFrueh = false;
  if (ref) {
    const s0 = Math.max(von, ab(1.5)), s1 = Math.max(s0, ab(0.1)), refTempo = mittel(ref.v, s0, s1) * 3.6, mehr = mittel(du.v, s0, s1) * 3.6 - refTempo;
    if (mehr >= SCHNELLER_KMH && mehr >= refTempo * SCHNELLER_ANTEIL) kmh = Math.round(mehr);
    const m = L ? L / N : 0;
    if (m) {
      // dieselbe Bremszone in beiden Runden – nur bei vergleichbarem Tempo davor, und nur, wenn danach wirklich mehr Tempo übrig war
      const meiner = bremsPunkte(du, ab(7), ende).at(-1);
      const seiner = meiner == null ? undefined : bremsPunkte(ref, meiner - Math.round(200 / m), Math.min(ende, meiner + Math.round(60 / m))).sort((x, y) => Math.abs(x - meiner) - Math.abs(y - meiner))[0];
      if (meiner != null && seiner != null && (meiner - seiner) * m >= BREMSE_M && du.v[seiner] >= ref.v[seiner] * 0.97 && mehr >= 3) bremsM = Math.round(((meiner - seiner) * m) / 5) * 5;
      // früher voll auf dem Gas, ohne noch einmal zu lupfen – nur in einer Kurve am Limit
      let g = ende;
      while (g > von && du.g[g - 1] >= 0.9) g--;
      if (du.g[ende] >= 0.9 && T - du.t[g] >= 0.3 && o.modell && mehr >= -1) {
        let spaeter = g;
        while (spaeter < Math.min(N, ende + Math.round(150 / m)) && ref.g[spaeter] < 0.9) spaeter++;
        const k0 = ab(1), d = du.r[ende] - du.r[k0], quer = (Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) / Math.max(0.1, T - du.t[k0])) * du.v[ende];
        gasFrueh = (spaeter - g) * m >= GAS_M && mittel(ref.g, g, spaeter - 1) <= 0.85 && quer >= o.modell.grenze * 0.45;
      }
    }
  }

  const rest = { bremsM, kmh };
  if (b && heck >= genug && heck >= vorn) {
    // womit es losging: Pedal kurz bevor das Heck kam
    let i = von;
    for (let x = von; x <= ende; x++) if (b.heck[x] > b.heck[i]) i = x;
    const grad = Math.round(b.heck[i] * 10) / 10;
    while (i > von && b.heck[i - 1] > HECK_AB * 0.5) i--;
    let k = i;
    while (k > 0 && du.t[i] - du.t[k - 1] <= 0.4) k--;
    return { art: "uebersteuern", mit: mittel(du.b, k, i) >= 0.1 ? "bremse" : mittel(du.g, k, i) >= 0.5 ? "gas" : "rollen", ...rest, grad };
  }
  if (b && vorn >= genug) {
    let schiebt = 0, bremst = 0, gibtGas = 0, grad = 0;
    for (let i = von; i <= ende; i++) {
      if (b.vorn[i] <= VORN_AB) continue;
      const dt = du.t[i + 1] - du.t[i];
      schiebt += dt;
      if (du.b[i] > 0.1) bremst += dt;
      else if (du.g[i] > 0.6) gibtGas += dt;
      grad = Math.max(grad, b.vorn[i]);
    }
    return { art: "untersteuern", mit: bremst >= schiebt * 0.4 ? "bremse" : gibtGas >= schiebt * 0.4 ? "gas" : "rollen", ...rest, grad: Math.round(grad * 10) / 10 };
  }
  const ohne = { mit: null, grad: null, ...rest };
  return bremsM != null ? { art: "spaet", ...ohne } : kmh != null ? { art: "schneller", ...ohne } : gasFrueh ? { art: "gas", ...ohne } : null;
}
