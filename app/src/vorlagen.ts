// Vorlagen-Funk (Wunsch 25.11.): Häufige Ansagen wie „Wer ist vor mir, wie weit, holt er auf?“ kommen ohne KI –
// sofort und kostenlos. Seit 22.12. so, wie man es am Funk wirklich sagt: ein ganzer, klarer Satz je Auto, der Stil des
// Renningenieurs nur in der Wortwahl – kein „Yo“, kein „Tendenz minus“. Kommt der Vordermann in Reichweite, sagt er,
// in wie vielen Runden (gerechnet aus der gemessenen Annäherung). Alle Werte stammen aus der Simulation.

export type Gegner = {
  name: string;
  nummer: string;
  /** Abstand in Sekunden (immer positiv) */
  abstand: number;
  /** Veränderung des Abstands seit der letzten Runde in Sekunden (+ = Abstand wächst, − = schrumpft) */
  trend: number | null;
  /** in den letzten Runden schon mit Namen genannt: Dann reicht der Abstand – so funkt auch ein echter Renningenieur, und
   *  ohne Namen besteht der Satz ganz aus Aufnahmen der gewählten Stimme */
  bekannt?: boolean;
};

const zahl = (x: number, stellen = 1) => x.toFixed(stellen).replace(".", ",");
/** Nachname reicht am Funk („Becker“); bei Startnummer ohne Namen „die 7“ */
export function rufname(g: Gegner): string {
  const teile = g.name.trim().split(/\s+/);
  const nach = teile.length > 1 ? teile[teile.length - 1] : teile[0];
  return nach && !/^Auto \d+$/.test(g.name) ? nach : g.nummer ? `die ${g.nummer}` : "der Wagen";
}
const gross = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

type Art = "kumpel" | "profi" | "motivator" | "knapp" | "locker";
const waehle = <T>(liste: T[], z: number) => liste[Math.min(liste.length - 1, Math.floor(z * liste.length))];

/** In wie vielen Runden bist du bei der jetzigen Annäherung dran (Abstand unter einer halben Sekunde)? null = nicht bald */
export function rundenBisDran(g: Gegner): number | null {
  if (g.trend == null || g.trend > -0.1 || g.abstand <= 0.6) return null;
  const r = Math.ceil((g.abstand - 0.5) / -g.trend);
  return r >= 2 && r <= 8 ? r : null;
}

/** Bis zu diesen Abständen (Sekunden) sagt der Renningenieur etwas zum Vorder- und Hintermann */
export const NAH_VOR = 3, NAH_HINTER = 1.5;
/** Satz zum Vordermann (bis 3 s) und – wenn er drückt – zum Hintermann (bis 1,5 s); null = nichts Wichtiges */
export function abstandSatz(artRoh: string, vor: Gegner | null, hinter: Gegner | null, zufall: () => number = Math.random): string | null {
  const art: Art = (["kumpel", "profi", "motivator", "knapp", "locker"] as const).find((a) => a === artRoh) ?? "kumpel";
  const teile: string[] = [];
  if (vor && vor.abstand <= NAH_VOR) {
    const n = rufname(vor), a = `${zahl(Math.max(0.1, vor.abstand))} s`;
    const t = vor.trend;
    const holt = t != null && t < -0.05 ? `${zahl(-t)} s` : null;
    const weg = t != null && t > 0.05 ? `${zahl(t)} s` : null;
    const gleich = t != null && !holt && !weg; // Tendenz erst ab der zweiten Runde bekannt
    const dran = rundenBisDran(vor);
    const bald = dran ? `, in etwa ${dran} Runden bist du dran` : "";
    const vorlagen: Record<Art, string[]> = {
      kumpel: [
        `${gross(n)} ist ${a} vor dir${holt ? `, du holst ${holt} pro Runde${bald}` : weg ? `, der Abstand wächst um ${weg} pro Runde` : gleich ? ", der Abstand bleibt gleich" : ""}.`,
        `Vor dir ${n} mit ${a}${holt ? `, du bist ${holt} pro Runde schneller` : weg ? `, du verlierst ${weg} pro Runde` : gleich ? ", unverändert" : ""}.`,
      ],
      profi: [
        `Abstand nach vorn ${a}, ${n}.${holt ? ` Du holst ${holt} pro Runde${bald}.` : weg ? ` Du verlierst ${weg} pro Runde.` : gleich ? " Abstand stabil." : ""}`,
      ],
      motivator: [
        `${gross(n)} ist ${holt ? "nur noch " : ""}${a} vor dir${holt ? `, und du holst ${holt} pro Runde${bald}` : weg ? ` und gerade ${weg} pro Runde schneller, bleib dran` : ", bleib dran"}.`,
      ],
      knapp: [`Vorne ${n}, ${a}${holt ? `, du holst ${holt}` : weg ? `, wächst ${weg}` : ""}.`],
      locker: [
        `${gross(n)} ist ${a} vor dir${holt ? ` und du holst ${holt} pro Runde, da geht was` : weg ? ` und zieht gerade ${weg} pro Runde weg` : gleich ? ", tut sich nichts" : ""}.`,
      ],
    };
    if (vor.bekannt) {
      teile.push(`Nach vorn ${a}${holt ? `, du holst ${holt} pro Runde${art === "knapp" ? "" : bald}` : weg ? `, du verlierst ${weg} pro Runde` : gleich && art !== "knapp" ? ", der Abstand bleibt gleich" : ""}.`);
      if (art === "motivator") teile.push(holt ? "Da geht was." : "Bleib dran.");
    } else teile.push(waehle(vorlagen[art], zufall()));
  }
  if (hinter && hinter.abstand <= NAH_HINTER && (hinter.trend == null || hinter.trend <= 0.05)) {
    const n = rufname(hinter), a = `${zahl(Math.max(0.1, hinter.abstand))} s`;
    const naeher = hinter.trend != null && hinter.trend < -0.05 ? `${zahl(-hinter.trend)} s` : null;
    const vorlagen: Record<Art, string[]> = {
      kumpel: [`Hinter dir ${n}, ${a}${naeher ? `, kommt ${naeher} pro Runde näher` : ""}.`],
      profi: [`Nach hinten ${a}, ${n}${naeher ? `, kommt ${naeher} pro Runde näher` : ""}.`],
      motivator: [`Hinter dir ${n}, ${a}${naeher ? `, kommt ${naeher} pro Runde näher` : ""}, fahr deine Linie.`],
      knapp: [`Hinten ${n}, ${a}.`],
      locker: [`${gross(n)} ist ${a} hinter dir${naeher ? ` und kommt ${naeher} pro Runde näher` : ""}.`],
    };
    if (hinter.bekannt) teile.push(`Nach hinten ${a}${naeher && art !== "knapp" ? `, kommt ${naeher} pro Runde näher` : ""}.`);
    else teile.push(waehle(vorlagen[art], zufall()));
  }
  return teile.length ? teile.join(" ") : null;
}
