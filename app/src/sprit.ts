// Sprit: Verbrauch pro Runde, wie lange er reicht, wie viel bis zum Ziel fehlt.
// Gezählt werden nur Runden ohne Boxengasse und ohne Nachtanken (sonst stimmt der Verbrauch nicht).

import type { Runde } from "./runden.ts";

/** keine ganze Runde: abgebrochen, zurückgesetzt, mit Lücke – Zeit und Verbrauch sagen nichts */
const KAPUTT = /Zurückgesetzt|Datenlücke|Rückwärts|Nicht auf der Strecke|Zu kurz/;

/** Durchschnittlicher Verbrauch der letzten `anzahl` ganzen Runden (Liter). Fund 31.12.: Eine abgebrochene Runde mit 0,02 Litern
 *  (Dreher über der Linie) zählte mit – der Schnitt fiel, und die Strategie sagte zu Unrecht „reicht“ */
export function verbrauchProRunde(runden: Runde[], anzahl = 5): number | null {
  const werte = runden.filter((r) => r.sprit != null && !r.inBox && r.sprit > 0 && !KAPUTT.test(r.grund ?? "")).slice(-anzahl).map((r) => r.sprit as number);
  if (!werte.length) return null;
  return werte.reduce((a, b) => a + b, 0) / werte.length;
}

/** Verbrauch für die Strategie (Fund 29.11. Oschersleben): der höhere Schnitt aus den letzten 3 und 5 Runden – steigt
 *  der Verbrauch (mehr Tempo), rechnet die Strategie nicht mit dem alten, niedrigeren Wert */
export function verbrauchStrategie(runden: Runde[]): number | null {
  const a = verbrauchProRunde(runden, 3), b = verbrauchProRunde(runden, 5);
  return a == null ? b : b == null ? a : Math.max(a, b);
}

/** Rundenzeit für die Strategie (Fund 29.11.): Im Rennen sind wegen X oft fast alle Runden „ungültig“, und die erste
 *  Runde (stehender Start) ist langsam. Darum der Median der letzten 5 ganzen Runden ohne Box – auch ungültige zählen,
 *  nur Zurücksetzen/Datenlücken nicht. */
export function rundenzeitRennen(runden: Runde[], anzahl = 5): number | null {
  const werte = runden.filter((r) => !r.inBox && r.zeit > 10 && !KAPUTT.test(r.grund ?? "")).slice(-anzahl).map((r) => r.zeit).sort((a, b) => a - b);
  if (!werte.length) return rundenzeitSchnitt(runden, anzahl);
  const m = Math.floor(werte.length / 2);
  return werte.length % 2 ? werte[m] : (werte[m - 1] + werte[m]) / 2;
}

/** Durchschnittliche Rundenzeit der letzten `anzahl` gültigen Runden (Sekunden) */
export function rundenzeitSchnitt(runden: Runde[], anzahl = 5): number | null {
  const werte = runden.filter((r) => r.gueltig).slice(-anzahl).map((r) => r.zeit);
  if (!werte.length) return null;
  return werte.reduce((a, b) => a + b, 0) / werte.length;
}

export type Bedarf = {
  rundenNoetig: number;
  spritNoetig: number;
  nachtanken: number;
  reicht: boolean;
  rundenMitTank: number;
};

/**
 * Bedarf bis zum Ziel.
 * @param rest  entweder Restzeit in Sekunden (Zeitrennen) oder Restrunden
 * @param reserveRunden  Sicherheitsreserve in Runden (Standard: eine halbe)
 */
export function bisZiel(o: { sprit: number; verbrauch: number; rundenzeit: number | null; rest: { sekunden: number } | { runden: number }; reserveRunden?: number }): Bedarf | null {
  if (!(o.verbrauch > 0) || !(o.sprit >= 0)) return null;
  let runden: number;
  if ("sekunden" in o.rest) {
    if (!o.rundenzeit || !(o.rundenzeit > 0) || !(o.rest.sekunden >= 0)) return null;
    // Bei Zeitrennen fährst du die angefangene Runde noch zu Ende
    runden = Math.ceil(o.rest.sekunden / o.rundenzeit);
  } else {
    if (!(o.rest.runden >= 0)) return null;
    runden = Math.ceil(o.rest.runden);
  }
  const reserve = (o.reserveRunden ?? 0.5) * o.verbrauch;
  const spritNoetig = runden * o.verbrauch + reserve;
  const nachtanken = Math.max(0, spritNoetig - o.sprit);
  return { rundenNoetig: runden, spritNoetig, nachtanken, reicht: nachtanken <= 0, rundenMitTank: o.sprit / o.verbrauch };
}
