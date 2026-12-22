// Alles, was für den Renningenieur fertig aufgenommen wird (aufnahmen.ts): feste deutsche Sätze, Satzteile und
// Rundenzeiten. Die Liste kommt direkt aus den Vorlagen der App – ändert sich dort ein Satz, ändert sie sich mit.
// Aufgenommen wird in der Stimmen-Werkstatt nach der festen Liste werkzeuge/stimmen/ansagen.json (liste.mjs schreibt sie neu).
import { ansage, nichtVerstanden, nochDran, zahlenAusschreiben, zumSprechen } from "./ansagen.ts";
import type { Schluessel } from "./ansagen.ts";
import { CRASH_VARIANTEN, variieren } from "./abwechslung.ts";
import { aufnahmeSchluessel } from "./aufnahmen.ts";
import { pruefSaetze } from "./chat.ts";
import { funkCheckAntwort } from "./funkcheck.ts";
import { funksatz } from "./funksaetze.ts";
import { letzteRundeSatz, outlapSatz, startSatz } from "./rundenansage.ts";
/** Alle Fassungen eines abwechselnden Satzes (waehle() nimmt nie zweimal dieselbe) */
function fassungen(f: () => string | null): string[] {
  const alle = new Set<string>();
  for (let i = 0; i < 200; i++) alle.add(f() ?? "");
  return [...alle].filter(Boolean);
}
const reihe = (von: number, bis: number) => Array.from({ length: bis - von + 1 }, (_, i) => von + i);

/** Vorlage an den Werten teilen: „Neue Bestzeit: {zeit}. Stark!“ → „Neue Bestzeit:“, „Stark!“ */
const RAHMEN: Schluessel[] = ["neueBestzeit", "letzte"];
const OHNE_WERTE: Schluessel[] = ["niemand", "nochNichts", "anmelden", "keineKi", "stoerung", "einrichtung", "nachbesprechung"];
const RUNDEN = 100, PLAETZE = 60;
/** Rundenzeiten in Zehnteln: 40,0 s bis 2:30,9 – längere (Nordschleife) spricht die bisherige Stimme */
const ZEITEN = reihe(400, 1509);

/** Rundenzeit, wie die App sie anzeigt (Tausendstel spielen zum Vorlesen keine Rolle) */
const zeit = (zehntel: number) => `${Math.floor(zehntel / 600)}:${String(Math.floor(zehntel / 10) % 60).padStart(2, "0")},${zehntel % 10}00`;

/** Deutsche Sätze und Satzteile zum Aufnehmen, in Worten geschrieben (ohne doppelte) */
export function festeSaetze(): string[] {
  const liste = [
    ...OHNE_WERTE.map((k) => ansage("de", k)),
    ...RAHMEN.flatMap((k) => ansage("de", k, { zeit: "|" }).split("|")),
    ...reihe(1, PLAETZE).map((p) => ansage("de", "platz", { p })),
    ...reihe(1, RUNDEN).flatMap((nr) => [ansage("de", "rundeUngueltig", { nr }), ansage("de", "runde", { nr, zeit: "" })]),
    ...ZEITEN.map(zeit),
    nichtVerstanden("de"), nochDran("de"), funksatz("de", "gern"), funksatz("de", "schnellsteDu"),
    ...["kumpel", "motivator", "knapp", "locker"].flatMap(pruefSaetze),
    ...CRASH_VARIANTEN.de,
    ...["Diese Runde musst du rein, sonst reicht der Sprit nicht.", "Alles klar, kein Piepen mehr."].flatMap((s) => fassungen(() => variieren(s))),
    ...[startSatz, letzteRundeSatz, outlapSatz, funkCheckAntwort].flatMap((f) => fassungen(() => f("de"))),
  ];
  const nach = new Map<string, string>();
  for (const satz of liste) {
    const text = zahlenAusschreiben(zumSprechen(satz, "de")).replace(/\s+/g, " ").replace(/^[\s.,:–-]+/, "").replace(/\s*[:.]+$/, ".").trim();
    const k = aufnahmeSchluessel(text);
    if (k && !nach.has(k)) nach.set(k, text);
  }
  return [...nach.values()];
}
