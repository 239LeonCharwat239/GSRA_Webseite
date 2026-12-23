// Runden wählen im Vergleich (Wunsch 04.12.: „ein Suchfeld für Strecken, darunter die zuletzt gefahrenen Strecken und
// Runden mit Datum, Strecke und Bestzeit – und ein ≡-Knopf, der alle Runden auflistet, zum Scrollen“).
// Hier nur die reine Logik (Suche, Einträge, Gruppen je Strecke) – die Anzeige baut main.ts, Texte immer als textContent.
import type { ArchivRunde } from "./rundenarchiv.ts";
import { fahrbahnDer, type Fahrbahn } from "./naesse.ts";

/** Leichter Eintrag je gespeicherter Runde (ohne Messdaten – die bleiben in der Datenbank) */
export type Eintrag = { id: number; strecke: string; fahrzeug: string | null; datum: string; zeit: number; gueltig: boolean; bestzeit: boolean; /** nur, wenn nicht trocken */ nass?: Exclude<Fahrbahn, "trocken"> };

const flach = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");

/** Passt der Suchtext zu Strecke oder Auto? Groß/klein und Akzente egal, mehrere Wörter in beliebiger Reihenfolge. */
export function passt(such: string, ...texte: Array<string | null | undefined>): boolean {
  const woerter = flach(such.slice(0, 60)).split(/\s+/).filter(Boolean);
  if (!woerter.length) return true;
  const heu = flach(texte.filter((t): t is string => !!t).join(" "));
  return woerter.every((w) => heu.includes(w));
}

/** Einträge aus dem Archiv, neueste zuerst; Bestzeit = schnellste gültige Runde ihrer Strecke */
export function eintraege(liste: ArchivRunde[]): Eintrag[] {
  // nur, was auch in der Liste steht (mit Kennung und Zeit) – sonst wäre „Bestzeit“ eine unsichtbare Runde
  const da = liste.filter((r): r is ArchivRunde & { id: number } => typeof r.id === "number" && r.zeit > 0);
  const beste = new Map<string, number>();
  for (const r of da) {
    if (!r.gueltig) continue;
    const b = beste.get(r.strecke);
    if (b == null || r.zeit < b) beste.set(r.strecke, r.zeit);
  }
  return da
    .map((r) => {
      const f = fahrbahnDer(r);
      return { id: r.id, strecke: r.strecke, fahrzeug: r.fahrzeug, datum: r.datum, zeit: r.zeit, gueltig: r.gueltig, bestzeit: r.gueltig && beste.get(r.strecke) === r.zeit, ...(f && f !== "trocken" ? { nass: f } : {}) };
    })
    .sort((a, b) => b.datum.localeCompare(a.datum) || a.zeit - b.zeit);
}

/** Nach Strecke gruppiert: die Strecke mit der neuesten Runde zuerst, darin die neueste Runde zuerst */
export function nachStrecke(liste: Eintrag[]): Array<{ strecke: string; runden: Eintrag[] }> {
  const m = new Map<string, Eintrag[]>();
  for (const e of liste) {
    const g = m.get(e.strecke);
    if (g) g.push(e);
    else m.set(e.strecke, [e]);
  }
  return [...m.entries()].map(([strecke, runden]) => ({ strecke, runden }));
}

export type Fahrt = { strecke: string; fahrzeug: string | null; datum: string; /** neueste zuerst */ runden: Eintrag[];
  /** schnellste gültige Runde der Fahrt */ beste: Eintrag | null; /** schnellste gespeicherte mit diesem Auto bei gleicher Nässe */ bestzeit: number | null };
const PAUSE_MS = 90 * 60_000;
/** Die letzte Fahrt (Wunsch 23.12.: ohne laufende Simulation nicht nur Striche zeigen): die neueste Runde und alle davor mit
 *  demselben Auto auf derselben Strecke, solange dazwischen höchstens 90 Minuten liegen. liste: neueste zuerst (eintraege()) */
export function letzteFahrt(liste: Eintrag[]): Fahrt | null {
  const e = liste[0];
  if (!e) return null;
  const runden: Eintrag[] = [];
  let zuletzt = Date.parse(e.datum);
  for (const x of liste) {
    if (x.strecke !== e.strecke || x.fahrzeug !== e.fahrzeug) continue;
    const t = Date.parse(x.datum);
    if (!(zuletzt - t <= PAUSE_MS)) break;
    runden.push(x);
    zuletzt = t;
  }
  const schnellste = (l: Eintrag[]) => l.reduce<Eintrag | null>((b, x) => (x.gueltig && (!b || x.zeit < b.zeit) ? x : b), null);
  const beste = schnellste(runden);
  const bestzeit = beste ? schnellste(liste.filter((x) => x.strecke === e.strecke && x.fahrzeug === e.fahrzeug && x.nass === beste.nass))?.zeit ?? null : null;
  return { strecke: e.strecke, fahrzeug: e.fahrzeug, datum: e.datum, runden, beste, bestzeit };
}
