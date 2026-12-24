// Ansagen zu ungültigen Runden, Outlap und Inlap (Fund 29.11., Monza): „Runde 1 zählt nicht (Neben der Strecke)“
// klang, als ginge es um die Outlap – iRacing zählt die Outlap als Runde 0, der Fahrer als Runde 1. Deshalb:
//  * keine Rundennummer im Funk, sondern „die Runde eben“, und WO es passiert ist (Kurve aus der Bestzeit oder Meter),
//  * die Outlap wird als Outlap angesagt („ab jetzt zählt jede Runde“), die Boxenrunde als Boxenrunde,
//  * mit den X, die iRacing gegeben hat – damit klar ist, dass die App dieselbe Wertung hat wie iRacing.
// Feste Sätze in mehreren Fassungen (abwechslung.ts), Deutsch und Englisch; andere Sprachen: null (bisheriger Satz).
// Start und letzte Runde gibt es in allen 28 Sprachen (funksaetze.ts).
import type { Kurve } from "./analyse.ts";
import { RASTER } from "./analyse.ts";
import type { Runde } from "./runden.ts";
import { waehle } from "./abwechslung.ts";
import { FUNKSAETZE } from "./funksaetze.ts";

const meter = (m: number, en: boolean) => `${Math.round(m).toLocaleString(en ? "en-GB" : "de-DE")} m`;

/** „in Kurve 5“, „nach Kurve 3“, „vor Kurve 1“ oder „bei 2.620 m“ – Kurven aus der Bestzeit (Raster 0…1000) */
export function ortText(anteil: number | null | undefined, kurven: Kurve[], laengeM: number | null, en: boolean): string | null {
  if (anteil == null || !Number.isFinite(anteil)) return null;
  const i = anteil * RASTER;
  const m = laengeM ? anteil * laengeM : null;
  const proM = laengeM ? laengeM / RASTER : null;
  // Nummer wie auf dem Streckenplan (k.name, kurven-offiziell.ts), sonst die laufende Nummer
  const nr = (k: Kurve) => (k.name ?? String(k.nr)).replace(/ und /g, en ? " and " : " und ").replace(/ bis /g, en ? " to " : " bis ");
  const wort = (k: Kurve) => (en ? `turn${/ (and|to) /.test(nr(k)) ? "s" : ""} ${nr(k)}` : `Kurve ${nr(k)}`);
  const drin = kurven.find((k) => i >= k.start && i <= k.ende);
  if (drin) return `in ${wort(drin)}`;
  if (proM) {
    // bis 250 m nach dem Kurvenende: „nach Kurve N“ (Ausgang), bis 150 m davor: „vor Kurve N“ (Anbremsen)
    const nach = kurven.filter((k) => i > k.ende && (i - k.ende) * proM <= 250).at(-1);
    if (nach) return en ? `after ${wort(nach)}` : `nach ${wort(nach)}`;
    const vor = kurven.find((k) => i < k.start && (k.start - i) * proM <= 150);
    if (vor) return en ? `before ${wort(vor)}` : `vor ${wort(vor)}`;
  }
  return m != null ? (en ? `at ${meter(m, true)}` : `bei ${meter(m, false)}`) : null;
}

const xText = (x: number, en: boolean) => (en ? `${x}x` : `${x}x`);

/** Satz zur ungültigen Runde (null = andere Sprache oder kein Grund für eine eigene Ansage) */
export function ungueltigSatz(r: Runde, ort: string | null, sprache: string): string | null {
  if (r.gueltig || (sprache !== "de" && sprache !== "en")) return null;
  const en = sprache === "en";
  const x = r.xNeu ?? 0;
  const wo = ort ? ` ${ort}` : "";
  if (r.ausBox) return outlapSatz(sprache);
  if (r.inBox) {
    return en
      ? waehle("inlap-en", ["Pit lap – that one doesn't count for the timesheet.", "That was the pit lap, it won't count for your best time."])
      : waehle("inlap-de", ["Boxenrunde – die zählt nicht für die Bestzeit.", "Das war die Runde mit der Box, die kommt nicht in die Wertung."]);
  }
  if (r.grund === "Neben der Strecke") {
    if (x > 0 && !ort) return en ? `That lap doesn't count – you went off track, iRacing gave you ${x}x.` : `Die Runde zählt nicht, du warst neben der Strecke. Dafür gab's ${x}x.`;
    if (x > 0) {
      return en
        ? waehle("abseits-x-en", [
          `That lap doesn't count – you went off${wo}, iRacing gave you ${xText(x, en)}.`,
          `Lap invalid: four wheels off${wo}, ${xText(x, en)} from iRacing.`,
          `Lap's gone – off track${wo}, that's ${xText(x, en)}.`,
        ])
        : waehle("abseits-x-de", [
          `Die Runde zählt nicht, du warst neben der Strecke,${wo}. Dafür gab's ${xText(x, en)}.`,
          `Runde ungültig: alle vier Räder neben der Strecke,${wo}. Das macht ${xText(x, en)}.`,
          `Die geht nicht in die Wertung, du warst neben der Strecke,${wo}. Dafür gab's ${xText(x, en)}.`,
        ]);
    }
    return en
      ? `That lap doesn't count – you were off track${wo} for a couple of seconds.`
      : `Die Runde zählt nicht, du warst ein paar Sekunden neben der Strecke${wo ? `,${wo}` : ""}.`;
  }
  if (r.grund === "Vorfallpunkte in der Runde") {
    const wieviel = x > 0 ? `${xText(x, en)}` : en ? "incident points" : "Vorfallpunkte";
    return en
      ? waehle("vorfall-en", [`That lap doesn't count, ${wieviel}${wo}.`, `Lap invalid, iRacing gave you ${wieviel}${wo}.`])
      : waehle("vorfall-de", [`Die Runde zählt nicht, ${wieviel}${wo ? `,${wo}` : ""}.`, `Runde ungültig, du hast ${wieviel} bekommen${wo ? `,${wo}` : ""}.`]);
  }
  const grund: Record<string, [string, string]> = {
    "Zurückgesetzt": ["das Auto wurde zurückgesetzt", "the car was reset"],
    "Datenlücke": ["zwischendurch fehlten Daten aus dem Spiel", "iRacing stopped sending data for a moment"],
    "Rückwärts über die Linie": ["du bist rückwärts über die Linie gefahren", "you crossed the line backwards"],
    "Nicht auf der Strecke": ["das Auto war zwischendurch nicht auf der Strecke", "the car left the track session for a moment"],
  };
  const g = r.grund ? grund[r.grund] : undefined;
  if (!g) return null;
  return en ? `That lap doesn't count – ${g[1]}.` : `Die Runde zählt nicht – ${g[0]}.`;
}

/** Outlap vorbei: ab jetzt zählt jede Runde */
export function outlapSatz(sprache: string): string | null {
  if (sprache === "en") return waehle("outlap-en", ["Out lap done – every lap counts from here.", "That's the out lap. Your first timed lap starts now.", "Out lap complete. The clock is running now."]);
  if (sprache === "de") return waehle("outlap-de", ["Outlap geschafft – ab jetzt zählt jede Runde.", "Das war die Outlap. Jetzt läuft deine erste gezeitete Runde.", "Outlap vorbei. Ab jetzt läuft die Zeit."]);
  return null;
}

/** Grüne Flagge zum Start (Wunsch 29.11.) – sagt nur, was ist; ohne Anfeuern (Fund 21.12.: „Es ist grün, auf geht's“
 *  ergab am Funk keinen Sinn) */
export function startSatz(sprache: string): string | null {
  if (sprache === "de") return waehle("start-de", ["Grüne Flagge, das Rennen läuft.", "Das Rennen ist freigegeben."]);
  if (sprache === "en") return waehle("start-en", ["Green flag, the race is on.", "Green, green, green."]);
  return FUNKSAETZE[sprache]?.start ?? null;
}

/** Weiße Flagge = deine letzte Runde (Wunsch 02.12.) */
export function letzteRundeSatz(sprache: string): string | null {
  if (sprache === "de") return waehle("letzte-de", ["Letzte Runde.", "Weiße Flagge, letzte Runde.", "Das ist die letzte Runde. Bring das Auto sauber ins Ziel."]);
  if (sprache === "en") return waehle("letzte-en", ["White flag, last lap.", "This is the last lap.", "Last lap. Bring it home clean."]);
  return FUNKSAETZE[sprache]?.letzte ?? null;
}

/** Eine schon angesagte Runde wird nachträglich ungültig (iRacing gab das X erst nach der Ziellinie) */
export function korrekturSatz(r: Runde, ort: string | null, sprache: string): string | null {
  const x = r.xNeu ?? 0;
  const wo = ort ? ` ${ort}` : "";
  if (sprache === "en") return `Correction: the last lap doesn't count after all – iRacing flagged the off-track${wo}${x ? ` with ${x}x` : ""}.`;
  if (sprache === "de") return `Korrektur: Die Runde eben zählt doch nicht, der Ausflug wurde gewertet${x ? `, ${x}x` : ""}${wo ? `,${wo}` : ""}.`;
  return null;
}
