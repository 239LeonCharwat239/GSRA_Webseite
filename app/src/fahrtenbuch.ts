// Fahrtenbuch (Wunsch 23.12.: „Fortschritt über Wochen“ und Erfolge): je gefahrener Runde nur ein kleiner Eintrag – wann, wo,
// womit, wie schnell, gültig, Nässe, Länge. Das Rundenarchiv behält nur die besten und letzten Runden mit Messdaten; hier bleibt
// der Überblick über alle. Liegt nur auf diesem Gerät (localStorage), wird beim Lesen streng geprüft. Demo-Runden zählen nie.
// Alles reine Rechnung (ohne Oberfläche) – getestet in tests/app.test.ts.

import { gruppe, type Fahrbahn } from "./naesse.ts";
import type { ArchivRunde } from "./rundenarchiv.ts";

export type BuchRunde = { d: number; nr: number; strecke: string; auto: string; zeit: number; gueltig: boolean; naesse: Fahrbahn; km: number; /** mit Boxengasse (zählt nicht als Fehler) */ box: boolean;
  /** seit 24.12., fehlt = unbekannt: Höchsttempo (km/h), Streckentemperatur (°C), Alter der Reifen (Runden), Sonne unter dem Horizont */
  vmax?: number; temp?: number; reifen?: number; dunkel?: true };
export type BuchRennen = { d: number; strecke: string; auto: string; platz: number; start: number | null; feld: number | null;
  /** seit 24.12., fehlt = unbekannt: Vorfallpunkte (X), Stärke des Felds, eigenes iRating, Fahrzeit in Minuten, schnellste Runde der Klasse */
  x?: number; sof?: number; irating?: number; minuten?: number; schnellste?: true };
/** alt = Summen von Runden, die nicht mehr einzeln im Buch stehen (zu alt oder Strecke gelöscht);
 *  geschafft = bester Wert je Erfolg und wann die Stufe kam – einmal Geschafftes geht nie wieder verloren;
 *  anfang = Ausgangszeit je Strecke, Auto und Nässe für die Streckenziele, falls die ersten Runden schon weg sind */
export type Buch = { runden: BuchRunde[]; rennen: BuchRennen[]; alt: { runden: number; km: number }; geschafft: Record<string, [wert: number, d: number]>; anfang: Record<string, number> };

export const MAX_RUNDEN = 20_000;
const MAX_RENNEN = 2000;
const NAESSE: readonly Fahrbahn[] = ["trocken", "feucht", "nass"];
export const leeresBuch = (): Buch => ({ runden: [], rennen: [], alt: { runden: 0, km: 0 }, geschafft: {}, anfang: {} });
/** Strecke, Auto und Nässe als ein Schlüssel – jede Kombination hat eigene Bestzeiten und Ziele */
export const paarung = (r: { strecke: string; auto: string; naesse: Fahrbahn }) => `${r.strecke}\u0000${r.auto}\u0000${r.naesse}`;

const zahlOk = (x: unknown, von: number, bis: number): x is number => typeof x === "number" && Number.isFinite(x) && x >= von && x <= bis;
const text = (x: unknown): string | null => (typeof x === "string" && x.trim() ? x.trim().slice(0, 120) : null);
const ZEIT_VON = Date.UTC(2015, 0, 1), ZEIT_BIS = Date.UTC(2100, 0, 1);

/** hinten nichts Leeres speichern: [260, null, null] → [260] */
const kurz = (l: Array<number | null | undefined>): Array<number | null> => {
  const z = l.map((x) => (x == null ? null : Math.round(x * 10) / 10));
  while (z.length && z[z.length - 1] == null) z.pop();
  return z;
};
/** Platzsparend: Namen stehen einmal in Listen, die Runden verweisen darauf */
export function buchPacken(b: Buch): unknown {
  const s: string[] = [], a: string[] = [], merk = new Map<string, number>();
  const nr = (liste: string[], art: string, name: string) => {
    const k = art + name;
    let i = merk.get(k);
    if (i == null) { i = liste.push(name) - 1; merk.set(k, i); }
    return i;
  };
  return {
    v: 1,
    r: b.runden.map((r) => [r.d, r.nr, nr(s, "s", r.strecke), nr(a, "a", r.auto), Math.round(r.zeit * 1000) / 1000, (r.gueltig ? 1 : 0) | (r.box ? 2 : 0) | (NAESSE.indexOf(r.naesse) << 2), Math.round(r.km * 1000) / 1000,
      ...kurz([r.vmax, r.temp, r.reifen, r.dunkel ? 1 : null])]),
    e: b.rennen.map((r) => [r.d, nr(s, "s", r.strecke), nr(a, "a", r.auto), r.platz, r.start, r.feld, ...kurz([r.x, r.sof, r.irating, r.minuten, r.schnellste ? 1 : null])]),
    s, a, alt: [b.alt.runden, Math.round(b.alt.km * 10) / 10],
    g: Object.entries(b.geschafft).map(([id, [w, d]]) => [id, Math.round(w * 10_000) / 10_000, d]),
    z: Object.entries(b.anfang).map(([k, zeit]) => { const [strecke, auto, naesse] = k.split("\u0000"); return [nr(s, "s", strecke!), nr(a, "a", auto!), NAESSE.indexOf(naesse as Fahrbahn), zeit]; }),
  };
}
export function buchLesen(roh: unknown): Buch {
  const b = leeresBuch();
  if (!roh || typeof roh !== "object") return b;
  const o = roh as Record<string, unknown>;
  const liste = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
  const s = liste(o.s).map(text), a = liste(o.a).map(text);
  const name = (l: Array<string | null>, i: unknown) => (zahlOk(i, 0, 1e6) ? l[i] ?? null : null);
  for (const z of liste(o.r).slice(-MAX_RUNDEN)) {
    if (!Array.isArray(z)) continue;
    const [d, nr, si, ai, zeit, art, km, vmax, temp, reifen, dunkel] = z as unknown[];
    const strecke = name(s, si), auto = name(a, ai);
    if (!strecke || !auto || !zahlOk(d, ZEIT_VON, ZEIT_BIS) || !zahlOk(nr, 0, 1e6) || !zahlOk(zeit, 5, 7200) || !zahlOk(art, 0, 11) || !zahlOk(km, 0, 100)) continue;
    b.runden.push({ d, nr, strecke, auto, zeit, gueltig: (art & 1) === 1, box: (art & 2) === 2, naesse: NAESSE[art >> 2] ?? "trocken", km,
      ...(zahlOk(vmax, 10, 600) ? { vmax } : {}), ...(zahlOk(temp, -40, 90) ? { temp } : {}), ...(zahlOk(reifen, 0, 1000) ? { reifen } : {}), ...(dunkel === 1 ? { dunkel: true as const } : {}) });
  }
  for (const z of liste(o.e).slice(-MAX_RENNEN)) {
    if (!Array.isArray(z)) continue;
    const [d, si, ai, platz, start, feld, x, sof, irating, minuten, schnellste] = z as unknown[];
    const strecke = name(s, si), auto = name(a, ai);
    if (!strecke || !auto || !zahlOk(d, ZEIT_VON, ZEIT_BIS) || !zahlOk(platz, 1, 200)) continue;
    b.rennen.push({ d, strecke, auto, platz, start: zahlOk(start, 1, 200) ? start : null, feld: zahlOk(feld, 1, 200) ? feld : null,
      ...(zahlOk(x, 0, 1000) ? { x } : {}), ...(zahlOk(sof, 1, 20_000) ? { sof } : {}), ...(zahlOk(irating, 1, 20_000) ? { irating } : {}), ...(zahlOk(minuten, 1, 3000) ? { minuten } : {}), ...(schnellste === 1 ? { schnellste: true as const } : {}) });
  }
  for (const z of liste(o.g).slice(0, 300)) {
    if (!Array.isArray(z)) continue;
    const [id, w, d] = z as unknown[];
    if (typeof id === "string" && /^[a-z]{2,24}$/.test(id) && zahlOk(w, 0, 1e9) && zahlOk(d, ZEIT_VON, ZEIT_BIS)) b.geschafft[id] = [w, d];
  }
  for (const z of liste(o.z).slice(0, 5000)) {
    if (!Array.isArray(z)) continue;
    const [si, ai, ni, zeit] = z as unknown[], strecke = name(s, si), auto = name(a, ai), naesse = zahlOk(ni, 0, 2) ? NAESSE[ni] : undefined;
    if (strecke && auto && naesse && zahlOk(zeit, 5, 7200)) b.anfang[paarung({ strecke, auto, naesse })] = zeit;
  }
  const alt = liste(o.alt);
  if (zahlOk(alt[0], 0, 1e7) && zahlOk(alt[1], 0, 1e8)) b.alt = { runden: alt[0], km: alt[1] };
  b.runden.sort((x, y) => x.d - y.d || x.nr - y.nr);
  b.rennen.sort((x, y) => x.d - y.d);
  return b;
}

const kennung = (r: { d: number; nr: number; strecke: string }) => `${r.d}|${r.nr}|${r.strecke}`;
/** Runden aufnehmen (doppelte werden übergangen); Rückgabe: wie viele neu waren */
export function rundenEintragen(b: Buch, neue: BuchRunde[]): number {
  const da = new Set(b.runden.map(kennung));
  let n = 0;
  for (const r of neue) {
    if (da.has(kennung(r)) || !(r.zeit >= 5) || !(r.d >= ZEIT_VON)) continue;
    da.add(kennung(r));
    b.runden.push(r);
    n++;
  }
  if (!n) return 0;
  b.runden.sort((x, y) => x.d - y.d || x.nr - y.nr);
  if (b.runden.length > MAX_RUNDEN) {
    const vorher = ausgangszeiten(b);
    for (const r of b.runden.splice(0, b.runden.length - MAX_RUNDEN)) if (r.gueltig) {
      b.alt.runden++;
      b.alt.km += r.km;
      const k = paarung(r), z = vorher.get(k);
      if (z != null) b.anfang[k] = z; // die ersten Runden gehen, die Ausgangszeit der Streckenziele bleibt
    }
  }
  return n;
}
/** Aus so vielen ersten gültigen Runden entsteht die Ausgangszeit einer Strecke (die schnellste davon) */
export const ANFANG_RUNDEN = 5;
/** Ausgangszeit je Strecke, Auto und Nässe – sobald genug gültige Runden da sind */
export function ausgangszeiten(b: Buch): Map<string, number> {
  const n = new Map<string, number>(), z = new Map<string, number>(Object.entries(b.anfang)), fest = new Set(z.keys());
  for (const r of b.runden) {
    if (!r.gueltig) continue;
    const k = paarung(r), i = (n.get(k) ?? 0) + 1;
    n.set(k, i);
    if (i <= ANFANG_RUNDEN && !fest.has(k)) z.set(k, Math.min(z.get(k) ?? Infinity, r.zeit));
  }
  for (const [k, i] of n) if (i < ANFANG_RUNDEN && !fest.has(k)) z.delete(k);
  return z;
}
export function rennenEintragen(b: Buch, r: BuchRennen): void {
  if (!(r.platz >= 1)) return;
  b.rennen.push(r);
  if (b.rennen.length > MAX_RENNEN) b.rennen.splice(0, b.rennen.length - MAX_RENNEN);
}
/** Strecke löschen: ihre Einträge gehen, nur die Summe der Kilometer und Runden bleibt (ohne Strecke) */
export function streckeAusBuch(b: Buch, strecke: string): void {
  for (const r of b.runden) if (r.strecke === strecke && r.gueltig) { b.alt.runden++; b.alt.km += r.km; }
  b.runden = b.runden.filter((r) => r.strecke !== strecke);
  b.rennen = b.rennen.filter((r) => r.strecke !== strecke);
  for (const k of Object.keys(b.anfang)) if (k.startsWith(`${strecke}\u0000`)) delete b.anfang[k];
}
/** Höchsttempo in km/h aus den Messpunkten (je Punkt 8 Werte, Tempo in m/s an dritter Stelle) */
export function hoechstTempo(daten: Float32Array): number | undefined {
  let v = 0;
  for (let i = 2; i < daten.length; i += 8) if (daten[i]! > v) v = daten[i]!;
  return v > 3 && v < 160 ? Math.round(v * 3.6) : undefined;
}
/** Höchsttempo, Temperatur, Reifenalter und Dunkelheit – nur, was die Simulation wirklich gemeldet hat */
function angaben(r: ArchivRunde): Pick<BuchRunde, "vmax" | "temp" | "reifen" | "dunkel"> {
  const b = r.bedingungen, vmax = r.daten.length ? hoechstTempo(r.daten) : r.vmax;
  return {
    ...(vmax != null ? { vmax } : {}), ...(b?.streckeTemp != null ? { temp: Math.round(b.streckeTemp) } : {}), ...(b?.reifenRunden != null ? { reifen: b.reifenRunden } : {}),
    ...(b?.sonne && b.sonne[0] < -0.05 ? { dunkel: true as const } : {}), // Sonne mindestens 3° unter dem Horizont
  };
}
/** gespeicherte Runden (Archiv, Telemetrie-Dateien, Konto) als Einträge – ohne Demo */
export function ausArchiv(liste: ArchivRunde[], istDemo: (r: ArchivRunde) => boolean): BuchRunde[] {
  return liste.filter((r) => r.zeit > 0 && r.fahrzeug && r.sitzung !== "Demo" && !istDemo(r)).map((r) => ({
    d: Date.parse(r.datum), nr: r.nr, strecke: r.strecke, auto: r.fahrzeug!, zeit: r.zeit, gueltig: r.gueltig, naesse: gruppe(r),
    km: r.laengeM && r.laengeM > 0 ? r.laengeM / 1000 : 0, box: !r.gueltig && /box/i.test(r.grund ?? ""), ...angaben(r),
  })).filter((r) => Number.isFinite(r.d));
}

// ---------------------------------------------------------------- Wochen
/** Montag 0 Uhr (Ortszeit) der Woche */
export function wochenStart(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime();
}
/** so viele Wochen liegen zwischen zwei Montagen (Sommerzeit egal) */
export const wochenAbstand = (von: number, bis: number): number => Math.round((bis - von) / 604_800_000);
/** Wochen am Stück mit mindestens einer gültigen Runde: jetzt (bis diese oder letzte Woche) und die längste Reihe */
export function wochenSerie(b: Buch, jetzt: number): { jetzt: number; laengste: number } {
  const w = [...new Set(b.runden.filter((r) => r.gueltig).map((r) => wochenStart(r.d)))].sort((x, y) => x - y);
  let reihe = 0, laengste = 0, zuletzt: number | null = null;
  for (const x of w) {
    reihe = zuletzt != null && wochenAbstand(zuletzt, x) === 1 ? reihe + 1 : 1;
    laengste = Math.max(laengste, reihe);
    zuletzt = x;
  }
  return { jetzt: zuletzt != null && wochenAbstand(zuletzt, wochenStart(jetzt)) <= 1 ? reihe : 0, laengste };
}

export type Paar = { strecke: string; auto: string; runden: number; wochen: number; zuletzt: number };
/** Strecke und Auto mit gültigen trockenen Runden, zuletzt gefahrene zuerst */
export function paare(b: Buch): Paar[] {
  const m = new Map<string, Paar & { w: Set<number> }>();
  for (const r of b.runden) {
    if (!r.gueltig || r.naesse !== "trocken") continue;
    const k = `${r.strecke}\u0000${r.auto}`;
    const p = m.get(k) ?? { strecke: r.strecke, auto: r.auto, runden: 0, wochen: 0, zuletzt: 0, w: new Set<number>() };
    p.runden++;
    p.w.add(wochenStart(r.d));
    p.wochen = p.w.size;
    p.zuletzt = Math.max(p.zuletzt, r.d);
    m.set(k, p);
  }
  return [...m.values()].map(({ w: _w, ...p }) => p).sort((x, y) => y.zuletzt - x.zuletzt);
}

export type Woche = { start: number; runden: number; beste: number; /** mittlere Runde (Median) – zeigt, wie schnell du normal fährst */ typisch: number; /** halbe Spanne der mittleren Hälfte: ± Sekunden, ab 4 Runden */ schwankung: number | null };
const quantil = (z: number[], q: number) => { const i = (z.length - 1) * q, u = Math.floor(i); return z[u]! + ((z[Math.min(u + 1, z.length - 1)]! - z[u]!) * (i - u)); };
/** Fortschritt je Woche auf einer Strecke mit einem Auto (gültige, trockene Runden; Ausreißer über 110 % der Bestzeit fallen weg) */
export function wochenFortschritt(b: Buch, strecke: string, auto: string, naesse: Fahrbahn = "trocken"): Woche[] {
  const da = b.runden.filter((r) => r.gueltig && r.naesse === naesse && r.strecke === strecke && r.auto === auto);
  const beste = Math.min(...da.map((r) => r.zeit));
  const m = new Map<number, number[]>();
  for (const r of da) if (r.zeit <= beste * 1.1) { const w = wochenStart(r.d); m.set(w, [...(m.get(w) ?? []), r.zeit]); }
  return [...m].sort((x, y) => x[0] - y[0]).map(([start, zeiten]) => {
    const z = zeiten.sort((x, y) => x - y);
    return { start, runden: z.length, beste: z[0]!, typisch: quantil(z, 0.5), schwankung: z.length >= 4 ? (quantil(z, 0.75) - quantil(z, 0.25)) / 2 : null };
  });
}
