// Bewegung des Autos aus den Live-Werten (21.12.): Querbewegung gegenüber der Nase (echter Schräglauf, Grundlage für
// die Fahrlinie 1:1 und für Über-/Untersteuern) und Steigen (Höhe der Strecke).
//
// iRacing liefert das Tempo in den Achsen des Autos (längs, links, hoch) und die Neigung längs, sagt aber nicht dazu,
// welche Richtung bei der Neigung positiv ist. Beides wird darum je Runde an den Daten geprüft:
//  * Neigung: Der Längs-Beschleunigungsmesser spürt an einer Steigung die Schwerkraft mit. Was er mehr anzeigt, als das
//    Tempo zunimmt, muss also zur Neigung passen – daraus folgt das Vorzeichen.
//  * Achsen: Beim Bremsen taucht die Nase ab. Steht „hoch“ in den Achsen des Autos, läuft es dabei der Neigung genau
//    entgegen; steht es fest in der Welt, nicht.
// Geht die Höhe nach einer Runde nicht auf, bleibt sie weg – lieber keine Höhe als eine falsche.
import type { Probe } from "./typen.ts";
import type { Punkt } from "./runden.ts";

/** Rohwerte je Messpunkt: Tempo längs, links, hoch (m/s), Neigung (rad), Längsbeschleunigung (m/s²); dazu für die
 *  Querneigung (querneigung.ts): Neigung quer (rad), Querbeschleunigung (m/s²), Drehrate, Fahrhöhe links minus rechts (m)
 *  und ob ein Rad auf dem Randstein oder neben der Strecke ist (1/0). NaN = fehlt */
export type RohBewegung = [laengs: number, links: number, hoch: number, neigung: number, beschl: number,
  wanken: number, querBeschl: number, drehrate: number, hoeheLR: number, rand: number];

const z = (x: number | null | undefined) => (x == null || !Number.isFinite(x) ? NaN : x);
/** Fahrhöhe links minus rechts aus vier Ecken (VL, VR, HL, HR) */
export const hoeheLinksRechts = (h: ReadonlyArray<number | null | undefined> | null | undefined) => (z(h?.[0]) - z(h?.[1]) + z(h?.[2]) - z(h?.[3])) / 2;
export const rohBewegung = (p: Pick<Probe, "tempoLaengs" | "tempoLinks" | "tempoHoch" | "neigung" | "laengsBeschl" | "wanken" | "querBeschl" | "drehrate" | "fahrhoehe" | "untergrund" | "randsteinRaeder">): RohBewegung =>
  [z(p.tempoLaengs), z(p.tempoLinks), z(p.tempoHoch), z(p.neigung), z(p.laengsBeschl), z(p.wanken), z(p.querBeschl), z(p.drehrate), hoeheLinksRechts(p.fahrhoehe),
    p.randsteinRaeder || (p.untergrund != null && p.untergrund >= 11) ? 1 : 0];
export const rohMischen = (a: RohBewegung, b: RohBewegung, f: number): RohBewegung => a.map((x, i) => x + (b[i] - x) * f) as RohBewegung;

/** Trägt q (Querbewegung, + = rechts) und z (Steigen) in die Punkte einer fertigen Runde ein, soweit sie stimmen */
export function bewegungEintragen(punkte: Punkt[], roh: readonly RohBewegung[]): void {
  const n = punkte.length;
  if (n < 100 || roh.length !== n) return;
  // Achsen des Autos? Dann ist „längs“ fast das ganze Tempo
  let da = 0, passt = 0;
  for (let i = 0; i < n; i++) {
    const [x, y] = roh[i];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    da++;
    if (punkte[i].v < 8 || (x > 0.5 * punkte[i].v && Math.abs(Math.hypot(x, y) - punkte[i].v) < 2)) passt++;
  }
  if (da < n * 0.9 || passt < da * 0.97) return;
  for (let i = 0; i < n; i++) if (Number.isFinite(roh[i][1])) punkte[i].q = -roh[i][1];

  // Steigen: Vorzeichen der Neigung und Bedeutung von „hoch“ aus den Daten
  let m = 0, sn = 0, se = 0, sne = 0, sh = 0, snh = 0;
  for (let i = 3; i < n - 3; i++) {
    const [, , hoch, neigung, ax] = roh[i], v = punkte[i].v, dt = punkte[i + 3].t - punkte[i - 3].t;
    if (!Number.isFinite(hoch + neigung + ax) || v < 10 || !(dt > 0.05 && dt < 0.5) || Math.abs(ax) > 40) continue;
    const e = ax - (punkte[i + 3].v - punkte[i - 3].v) / dt, p = Math.sin(neigung), h = hoch / v;
    m++; sn += p; se += e; sne += p * e; sh += h; snh += p * h;
  }
  if (m < n * 0.5) return;
  const vorz = sne / m - (sn / m) * (se / m) >= 0 ? 1 : -1;
  const welt = vorz * (snh / m - (sn / m) * (sh / m)) > 0;
  const steig = new Float64Array(n);
  let hoehe = 0, weg = 0;
  for (let i = 0; i < n; i++) {
    const [x, , hoch, neigung] = roh[i];
    steig[i] = !Number.isFinite(hoch + neigung) ? (i ? steig[i - 1] : 0) : welt ? hoch : hoch * Math.cos(neigung) + vorz * x * Math.sin(neigung);
    if (i) {
      const dt = Math.min(1, punkte[i].t - punkte[i - 1].t);
      hoehe += ((steig[i] + steig[i - 1]) / 2) * dt;
      weg += ((punkte[i].v + punkte[i - 1].v) / 2) * dt;
    }
  }
  const dauer = punkte[n - 1].t - punkte[0].t;
  if (!(dauer > 0) || Math.abs(hoehe) > Math.max(8, weg * 0.004) || steig.some((s, i) => Math.abs(s) > 0.35 * Math.max(10, punkte[i].v))) return;
  for (let i = 0; i < n; i++) punkte[i].z = steig[i] - hoehe / dauer;
}

// ---------------------------------------------------------------- Speichern
/** q und z je Punkt hintereinander (NaN = fehlt); undefined, wenn die Runde keine Messung hat */
export function bewegungPacken(punkte: readonly Punkt[]): Float32Array | undefined {
  if (!punkte.some((p) => p.q != null)) return undefined;
  const d = new Float32Array(punkte.length * 2);
  punkte.forEach((p, i) => { d[i * 2] = p.q ?? NaN; d[i * 2 + 1] = p.z ?? NaN; });
  return d;
}
export function bewegungEntpacken(punkte: Punkt[], d: unknown): void {
  if (!(d instanceof Float32Array) || d.length !== punkte.length * 2) return;
  punkte.forEach((p, i) => {
    if (Math.abs(d[i * 2]) < 200) p.q = d[i * 2];
    if (Math.abs(d[i * 2 + 1]) < 200) p.z = d[i * 2 + 1];
  });
}

const MAX_PROBEN = 6000; // je Runde in Dateien (30 Messungen je Sekunde genügen)
const FEHLT = -32768;
/** Als Text für die Zusatzangaben der Rundendatei (ältere Apps überlesen ihn): Hundertstel m/s in 16 Bit, base64 */
export function bewegungAlsText(d: Float32Array | undefined): string | undefined {
  if (!d || d.length < 4) return undefined;
  const n = d.length / 2, k = Math.max(1, Math.ceil(n / MAX_PROBEN)), m = Math.ceil((n - 1) / k) + 1;
  const b = new DataView(new ArrayBuffer(m * 4));
  for (let j = 0; j < m; j++) {
    const i = Math.min(n - 1, j * k);
    for (let s = 0; s < 2; s++) {
      const x = d[i * 2 + s];
      b.setInt16(j * 4 + s * 2, Number.isFinite(x) ? Math.max(-32000, Math.min(32000, Math.round(x * 100))) : FEHLT, true);
    }
  }
  let t = "";
  const u = new Uint8Array(b.buffer);
  for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode(...u.subarray(i, i + 8192));
  return btoa(t);
}
/** Zurück auf n Messpunkte (dazwischen gemischt); alles, was nicht genau passt, ergibt undefined */
export function bewegungAusText(t: unknown, n: number): Float32Array | undefined {
  if (typeof t !== "string" || n < 2 || t.length > MAX_PROBEN * 6 || !/^[A-Za-z0-9+/]+={0,2}$/.test(t)) return undefined;
  const k = Math.max(1, Math.ceil(n / MAX_PROBEN)), m = Math.ceil((n - 1) / k) + 1;
  let roh: string;
  try { roh = atob(t); } catch { return undefined; }
  if (roh.length !== m * 4) return undefined;
  const b = new DataView(new ArrayBuffer(roh.length));
  for (let i = 0; i < roh.length; i++) b.setUint8(i, roh.charCodeAt(i));
  const lies = (j: number, s: number) => { const x = b.getInt16(j * 4 + s * 2, true); return x === FEHLT ? NaN : x / 100; };
  const d = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const j = Math.min(m - 2, Math.floor(i / k)), a = j * k, e = Math.min(n - 1, a + k), f = m < 2 || e === a ? 0 : (i - a) / (e - a);
    for (let s = 0; s < 2; s++) { const x = lies(j, s); d[i * 2 + s] = f ? x + (lies(j + 1, s) - x) * f : x; }
  }
  return d;
}
