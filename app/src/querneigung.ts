// Echte Querneigung der Fahrbahn (Wunsch 22.12.: „die Strecke bestmöglich aufbauen … wie die echte aussieht, nichts Pseudo“).
//
// iRacing nennt die Neigung der Straße nicht direkt, aber alles, woraus sie folgt: wie schräg das Auto in der Welt steht
// (Roll) und wie hoch es links und rechts über der Straße liegt (Fahrhöhen). Zieht man das Wanken auf den Federn ab,
// bleibt die Straße übrig. Welche Richtung bei „Roll“ positiv ist, steht nicht dabei; das zeigen die Daten selbst: Auf
// geraden Stücken spürt der Quer-Beschleunigungsmesser nur die Schwerkraft, und die passt nur zu einem Vorzeichen.
//
// Passt es nicht zusammen oder fehlen die Werte, gibt es KEINE Querneigung (eben) – lieber keine als eine erfundene.
import { RASTER } from "./analyse.ts";
import type { RohBewegung } from "./bewegung.ts";
import type { Punkt } from "./runden.ts";

const G = 9.81;
/** Abstand der Messstellen für die Fahrhöhe links–rechts (m) – ein Fehler von 10 cm ändert die Neigung um unter 0,1 % */
const SPUR = 1.6;
/** steiler als das (Höhe je Meter quer) ist keine Rennstrecke */
export const QUER_MAX = 0.75;

/** Querneigung je Rasterpunkt: Höhengewinn je Meter nach rechts (in Fahrtrichtung). null = nicht bestimmbar */
export function querneigungRechnen(punkte: readonly Punkt[], roh: readonly RohBewegung[]): Float32Array | null {
  const n = punkte.length;
  if (n < 300 || roh.length !== n) return null;
  // Drehung aus der Fahrtrichtung (im Uhrzeigersinn) – ihre Bedeutung ist sicher, die von Quer-Beschleunigung und Roll nicht
  const dreh = new Float64Array(n).fill(NaN);
  for (let i = 3; i < n - 3; i++) {
    const a = punkte[i - 3], b = punkte[i + 3], dt = b.t - a.t;
    if (dt > 0.03 && dt < 0.8 && Number.isFinite(a.r + b.r)) dreh[i] = Math.atan2(Math.sin(b.r - a.r), Math.cos(b.r - a.r)) / dt;
  }
  // Zählt die Quer-Beschleunigung nach rechts oder nach links? Rechtskurve = Beschleunigung nach rechts
  let kurve = 0;
  for (let i = 0; i < n; i++) if (Number.isFinite(dreh[i] + roh[i][6])) kurve += roh[i][6] * punkte[i].v * dreh[i];
  if (!kurve) return null;
  const rechts = kurve > 0 ? 1 : -1;
  // Vorzeichen von Roll aus fast geraden Stücken: Anzeige nach rechts = −g · sin(rechte Seite tiefer)
  let m = 0, pp = 0, pe = 0;
  for (let i = 0; i < n; i++) {
    const q = punkte[i].v * dreh[i], w = roh[i][5], a = roh[i][6];
    if (!Number.isFinite(q + w + a) || punkte[i].v < 15 || Math.abs(q) > 2.5 || Math.abs(w) > 1.2) continue;
    const p = Math.sin(w);
    m++;
    pp += p * p;
    pe += p * (rechts * a - q);
  }
  if (m < 60 || Math.sqrt(pp / m) < 0.003) return null;
  const steigung = pe / pp;
  if (Math.abs(steigung) < 0.5 * G || Math.abs(steigung) > 1.5 * G) return null;
  const vorz = steigung < 0 ? 1 : -1; // +1: Roll positiv = rechte Seite tiefer

  const summe = new Float64Array(RASTER + 1), zahl = new Float64Array(RASTER + 1);
  for (let i = 0; i < n; i++) {
    const w = roh[i][5], h = roh[i][8];
    if (!Number.isFinite(w + h) || roh[i][9] > 0 || punkte[i].v < 8 || Math.abs(h) > 0.4) continue;
    const strasse = vorz * w - Math.atan(h / SPUR), t = -Math.tan(strasse);
    if (Math.abs(t) > QUER_MAX) continue;
    const k = Math.min(RASTER, Math.max(0, Math.round(punkte[i].a * RASTER)));
    summe[k] += t;
    zahl[k]++;
  }
  summe[0] += summe[RASTER];
  zahl[0] += zahl[RASTER];
  let voll = 0;
  for (let k = 0; k < RASTER; k++) if (zahl[k]) voll++;
  if (voll < RASTER * 0.7) return null;
  // Lücken (Randstein, Ausflug) gerade überbrücken, dann über rund ±2 Rasterschritte mitteln
  const w = new Float64Array(RASTER);
  let erste = 0;
  while (!zahl[erste]) erste++;
  for (let s = 0, k = erste; s < RASTER;) {
    let d = 1;
    while (!zahl[(k + d) % RASTER]) d++;
    const a = summe[k] / zahl[k], e = (k + d) % RASTER, b = summe[e] / zahl[e];
    for (let j = 0; j < d; j++) w[(k + j) % RASTER] = a + ((b - a) * j) / d;
    k = e;
    s += d;
  }
  const aus = new Float32Array(RASTER + 1);
  for (let k = 0; k < RASTER; k++) {
    let s = 0;
    for (let j = -2; j <= 2; j++) s += w[(k + j + RASTER) % RASTER] * (3 - Math.abs(j));
    aus[k] = s / 9;
  }
  aus[RASTER] = aus[0];
  return aus;
}

export const querOk = (q: unknown): q is Float32Array =>
  q instanceof Float32Array && q.length === RASTER + 1 && q.every((x) => Number.isFinite(x) && Math.abs(x) <= QUER_MAX + 0.05);

/** Mittel über mehrere Runden (je Stelle der mittlere Wert – ein Ausreißer zählt nicht); undefined ohne Messung */
export function querMitteln(liste: ReadonlyArray<Float32Array | null | undefined>): Float32Array | undefined {
  const l = liste.filter(querOk).slice(0, 40);
  if (!l.length) return undefined;
  if (l.length === 1) return l[0];
  const aus = new Float32Array(RASTER + 1), w: number[] = [];
  for (let k = 0; k <= RASTER; k++) {
    w.length = 0;
    for (const q of l) w.push(q[k]);
    w.sort((a, b) => a - b);
    const m = w.length >> 1;
    aus[k] = w.length % 2 ? w[m] : (w[m - 1] + w[m]) / 2;
  }
  return aus;
}

/** Als Text für die Rundendatei im Konto: Zehntausendstel in 16 Bit, base64 (ältere Apps überlesen ihn) */
export function querAlsText(q: Float32Array | null | undefined): string | undefined {
  if (!querOk(q)) return undefined;
  const b = new DataView(new ArrayBuffer(q.length * 2));
  q.forEach((x, i) => b.setInt16(i * 2, Math.round(x * 10_000), true));
  return btoa(String.fromCharCode(...new Uint8Array(b.buffer)));
}
export function querAusText(t: unknown): Float32Array | undefined {
  if (typeof t !== "string" || t.length > 4000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(t)) return undefined;
  let roh: string;
  try { roh = atob(t); } catch { return undefined; }
  if (roh.length !== (RASTER + 1) * 2) return undefined;
  const b = new DataView(new ArrayBuffer(roh.length));
  for (let i = 0; i < roh.length; i++) b.setUint8(i, roh.charCodeAt(i));
  const q = Float32Array.from({ length: RASTER + 1 }, (_, i) => b.getInt16(i * 2, true) / 10_000);
  return querOk(q) ? q : undefined;
}
