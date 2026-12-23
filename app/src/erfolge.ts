// Erfolge (Wunsch 23.12.: „dass man vielleicht sogar schon gewisse Achievements bekommt … ein bisschen einen kleinen
// Dopaminschub“): nur aus echten Runden und Rennen im Fahrtenbuch gerechnet, für alle kostenlos. Jeder Erfolg hat Stufen;
// Name, Ziel und Fortschritt stehen immer dabei. Reine Rechnung – getestet in tests/app.test.ts.

import { wochenAbstand, wochenStart, type Buch, type BuchRunde } from "./fahrtenbuch.ts";

export type ErfolgId = "runden" | "kilometer" | "strecken" | "autos" | "bestzeit" | "sauber" | "uhrwerk" | "wochen" | "regen" | "rennen" | "podium" | "sieg" | "aufholer";
type Art = { name: string; stufen: readonly number[]; /** kleiner ist besser (Schwankung) */ kleiner?: true; ziel: (n: number) => string; einheit: (wert: number) => string };

const z = (n: number, stellen = 0) => n.toLocaleString("de-DE", { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
const mal = (n: number, eins: string, viele: string) => (n === 1 ? `${eins}` : `${z(n)} ${viele}`);
/** ab so vielen Autos im Feld zählen Podium und Sieg */
export const FELD_AB = 5;

export const ARTEN: Record<ErfolgId, Art> = {
  runden: { name: "Rundensammler", stufen: [1, 25, 100, 250, 500, 1000, 2500], ziel: (n) => mal(n, "Eine gültige Runde fahren", "gültige Runden fahren"), einheit: (w) => z(w) },
  kilometer: { name: "Kilometerfresser", stufen: [50, 250, 1000, 2500, 5000, 10000], ziel: (n) => `${z(n)} km in gültigen Runden`, einheit: (w) => `${z(w)} km` },
  bestzeit: { name: "Bestzeitjäger", stufen: [1, 10, 25, 50, 100], ziel: (n) => mal(n, "Eine eigene Bestzeit unterbieten", "Mal eine eigene Bestzeit unterbieten"), einheit: (w) => z(w) },
  sauber: { name: "Saubere Serie", stufen: [5, 10, 20, 40], ziel: (n) => `${z(n)} gültige Runden am Stück`, einheit: (w) => z(w) },
  uhrwerk: { name: "Uhrwerk", stufen: [1, 0.5, 0.3, 0.2], kleiner: true, ziel: (n) => `5 Runden am Stück innerhalb von ${z(n, 1)} s`, einheit: (w) => `${z(w, 2)} s` },
  wochen: { name: "Dranbleiber", stufen: [2, 4, 8, 12, 26, 52], ziel: (n) => `${z(n)} Wochen am Stück gefahren`, einheit: (w) => z(w) },
  strecken: { name: "Weltenbummler", stufen: [2, 5, 10, 20, 30], ziel: (n) => `Auf ${z(n)} Strecken gültige Runden fahren`, einheit: (w) => z(w) },
  autos: { name: "Umsteiger", stufen: [2, 5, 10, 20, 40], ziel: (n) => `Mit ${z(n)} Autos gültige Runden fahren`, einheit: (w) => z(w) },
  regen: { name: "Regenmeister", stufen: [1, 10, 50], ziel: (n) => mal(n, "Eine gültige Runde auf nasser Strecke", "gültige Runden auf nasser Strecke"), einheit: (w) => z(w) },
  rennen: { name: "Rennfahrer", stufen: [1, 10, 25, 50, 100], ziel: (n) => mal(n, "Ein Rennen beenden", "Rennen beenden"), einheit: (w) => z(w) },
  aufholer: { name: "Aufholjagd", stufen: [3, 6, 10], ziel: (n) => `In einem Rennen ${z(n)} Plätze gewinnen`, einheit: (w) => z(w) },
  podium: { name: "Podium", stufen: [1, 5, 10, 25], ziel: (n) => mal(n, `Unter die ersten drei (ab ${FELD_AB} Autos)`, "Mal unter die ersten drei"), einheit: (w) => z(w) },
  sieg: { name: "Sieger", stufen: [1, 5, 10], ziel: (n) => mal(n, `Ein Rennen gewinnen (ab ${FELD_AB} Autos)`, "Rennen gewinnen"), einheit: (w) => z(w) },
};
export const REIHE = Object.keys(ARTEN) as ErfolgId[];

export type ErfolgStand = {
  id: ErfolgId; name: string;
  /** erreichte Stufen und wie viele es gibt */
  stufe: number; stufen: number;
  /** bester Wert bisher; null = noch nie */
  wert: number | null; wertText: string;
  /** nächstes Ziel; null = alle Stufen geschafft */
  ziel: number | null; zielText: string; zielWert: string;
  /** Weg zur nächsten Stufe 0…1 */
  anteil: number;
  /** wann die letzte Stufe geschafft war */
  datum: number | null;
};

/** Alle Erfolge aus dem Buch: die Einträge werden der Reihe nach durchgegangen, daraus kommen Werte und Daten der Stufen */
export function erfolge(b: Buch): ErfolgStand[] {
  const wert = new Map<ErfolgId, number>(), datum = new Map<ErfolgId, number>(), stufe = new Map<ErfolgId, number>();
  const setzen = (id: ErfolgId, w: number, d: number) => {
    const a = ARTEN[id], alt = wert.get(id);
    if (alt != null && (a.kleiner ? w >= alt : w <= alt)) return;
    wert.set(id, w);
    const n = a.stufen.filter((s) => (a.kleiner ? w <= s + 1e-9 : w >= s - 1e-9)).length;
    if (n > (stufe.get(id) ?? 0)) { stufe.set(id, n); datum.set(id, d); }
  };
  let runden = b.alt.runden, km = b.alt.km, nass = 0, verbessert = 0, sauber = 0, wochen = 0, woche: number | null = null, davor: BuchRunde | null = null;
  const strecken = new Set<string>(), autos = new Set<string>(), beste = new Map<string, number>();
  let fenster: number[] = [];
  const erste = b.runden[0]?.d ?? 0;
  if (runden) { setzen("runden", runden, erste); setzen("kilometer", km, erste); }
  for (const r of b.runden) {
    // „Am Stück“ heißt: gleiche Fahrt (Strecke, Auto, nächste Rundennummer, höchstens eine Stunde dazwischen)
    if (!davor || davor.strecke !== r.strecke || davor.auto !== r.auto || r.nr !== davor.nr + 1 || r.d - davor.d > 3_600_000) { sauber = 0; fenster = []; }
    davor = r;
    if (!r.gueltig) {
      if (!r.box) sauber = 0; // Boxenrunden unterbrechen die Serie nicht, zählen aber auch nicht mit
      fenster = [];
      continue;
    }
    setzen("runden", ++runden, r.d);
    km += r.km;
    setzen("kilometer", km, r.d);
    setzen("strecken", strecken.add(r.strecke).size, r.d);
    setzen("autos", autos.add(r.auto).size, r.d);
    if (r.naesse === "nass") setzen("regen", ++nass, r.d);
    const k = `${r.strecke}\u0000${r.auto}\u0000${r.naesse}`, bisher = beste.get(k);
    if (bisher != null && r.zeit < bisher - 0.0005) setzen("bestzeit", ++verbessert, r.d);
    beste.set(k, Math.min(bisher ?? Infinity, r.zeit));
    setzen("sauber", ++sauber, r.d);
    fenster = [...fenster, r.zeit].slice(-5);
    if (fenster.length === 5) setzen("uhrwerk", Math.max(...fenster) - Math.min(...fenster), r.d);
    const w = wochenStart(r.d);
    if (w !== woche) { wochen = woche != null && wochenAbstand(woche, w) === 1 ? wochen + 1 : 1; woche = w; setzen("wochen", wochen, r.d); }
  }
  let podien = 0, siege = 0;
  b.rennen.forEach((r, i) => {
    setzen("rennen", i + 1, r.d);
    if (r.start != null && r.start > r.platz) setzen("aufholer", r.start - r.platz, r.d);
    if ((r.feld ?? 0) < FELD_AB) return;
    if (r.platz <= 3) setzen("podium", ++podien, r.d);
    if (r.platz === 1) setzen("sieg", ++siege, r.d);
  });
  return REIHE.map((id) => {
    const a = ARTEN[id], n = stufe.get(id) ?? 0, w = wert.get(id) ?? null, ziel = a.stufen[n] ?? null;
    const anteil = ziel == null ? 1 : w == null ? 0 : a.kleiner ? Math.min(1, ziel / w) : Math.min(1, w / ziel);
    return { id, name: a.name, stufe: n, stufen: a.stufen.length, wert: w, wertText: w == null ? "–" : a.einheit(w), ziel, zielText: ziel == null ? "Alle Stufen geschafft" : a.ziel(ziel),
      zielWert: ziel == null ? "" : a.einheit(ziel), anteil, datum: datum.get(id) ?? null };
  });
}
/** Was man für die schon erreichte Stufe geschafft hat (für die Meldung) */
export const geschafft = (e: Pick<ErfolgStand, "id" | "stufe">): string => { const s = ARTEN[e.id].stufen[e.stufe - 1]; return s == null ? "" : ARTEN[e.id].ziel(s); };
/** Welche Erfolge haben eine neue Stufe? (vorher → nachher) */
export function neueErfolge(vorher: ErfolgStand[], nachher: ErfolgStand[]): ErfolgStand[] {
  const alt = new Map(vorher.map((e) => [e.id, e.stufe]));
  return nachher.filter((e) => e.stufe > (alt.get(e.id) ?? 0));
}
/** Was als Nächstes erreichbar ist: angefangene Erfolge mit dem kürzesten Weg zuerst */
export const naechste = (liste: ErfolgStand[], n = 3): ErfolgStand[] => liste.filter((e) => e.ziel != null && e.anteil > 0).sort((a, b) => b.anteil - a.anteil).slice(0, n);
