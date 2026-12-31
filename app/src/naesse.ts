// Trocken, feucht, nass (Frage 22.12.: „man kann doch eine Trockenrunde nicht mit einer Nassrunde vergleichen, oder? Und weiß
// er, wann es geregnet hat?“).
//
// iRacing meldet laufend zwei Werte: wie stark es regnet (in Prozent, gemessen an Start/Ziel) und wie nass die Strecke im
// Schnitt ist (Stufe 1 trocken … 7 extrem nass). Beides schreibt die App je Runde mit – mit der Stelle, an der es sich
// geändert hat. Was iRacing NICHT herausgibt: wo Pfützen stehen, wo die Linie abtrocknet und wann der nächste Regen kommt.
//
// Regel: Von selbst vergleicht die App nur Runden aus derselben Gruppe (Bestzeit, Geist, Coaching, Piepton, Training). Von
// Hand darf man mischen – dann steht groß dabei, dass der Zeitunterschied vom Wetter kommt.
import type { Befund, Vergleich } from "./analyse.ts";
import type { Bedingungen } from "./runden.ts";
import type { Probe } from "./typen.ts";

export type Fahrbahn = "trocken" | "feucht" | "nass";
/** [Streckenanteil, Regen in Prozent, Nässe 1…7 (0 = unbekannt)] – neuer Eintrag nur, wenn sich etwas ändert */
export type WetterPunkt = [anteil: number, regen: number, naesse: number];

const MAX_PUNKTE = 60;
const STUFE = ["", "trocken", "fast trocken", "ganz leicht feucht", "leicht nass", "mäßig nass", "sehr nass", "extrem nass"];
export const FAHRBAHN_NAME: Record<Fahrbahn, string> = { trocken: "Trocken", feucht: "Feucht", nass: "Nass" };

/** Regen in Prozent (iRacing: Anteil 0…1, manche Versionen Prozent) */
export const regenProzent = (x: number | null | undefined): number | null => (x == null || !Number.isFinite(x) || x < 0 ? null : Math.min(100, x <= 1 ? x * 100 : x));
export const regenWort = (p: number): string => (p < 2 ? "kein Regen" : p < 30 ? "leichter Regen" : p < 60 ? "mäßiger Regen" : "starker Regen");

export function fahrbahnVon(naesse: number | null | undefined): Fahrbahn | null {
  return naesse == null || !(naesse >= 1) ? null : naesse <= 2 ? "trocken" : naesse <= 4 ? "feucht" : "nass";
}
type MitWetter = { bedingungen?: Bedingungen };
const gemerkt = new WeakMap<Bedingungen, number>();
/** nasseste Stufe der Runde – die zählt; null = keine Angabe */
export function nassStufe(b: Bedingungen | null | undefined): number | null {
  if (!b) return null;
  let m = gemerkt.get(b);
  if (m == null) {
    m = b.naesse ?? 0;
    for (const v of b.verlauf ?? []) m = Math.max(m, v[2]);
    gemerkt.set(b, m);
  }
  return m >= 1 ? m : null;
}
/** „mäßig nass“ – die nasseste Stufe in Worten */
export const nassWort = (b: Bedingungen | null | undefined): string | null => { const s = nassStufe(b); return s ? STUFE[s] : null; };
export const staerksterRegen = (b: Bedingungen | null | undefined): number => (b?.verlauf ?? []).reduce((m, v) => Math.max(m, v[1]), 0);
/** Mischungsname aus der Sitzungsinfo: Regenreifen? */
export const istRegenreifen = (name: string | null | undefined): boolean => /\b(wet|rain|regen|nass)/i.test(name ?? "");
/** Gruppe der Runde; null = ältere Runde ohne Angabe */
export const fahrbahnDer = (r: MitWetter | null | undefined): Fahrbahn | null => fahrbahnVon(nassStufe(r?.bedingungen));
/** kurzer Zusatz hinter einer Runde: „nasse Strecke“ – leer, wenn trocken oder unbekannt */
export function nassZusatz(r: MitWetter | null | undefined): string {
  const f = fahrbahnDer(r);
  return f === "nass" ? "nasse Strecke" : f === "feucht" ? "feuchte Strecke" : "";
}
/** schnellste gültige Runde einer Gruppe */
export function schnellsteBei<R extends MitWetter & { gueltig: boolean; zeit: number }>(liste: readonly R[], g: Fahrbahn): R | null {
  let b: R | null = null;
  for (const r of liste) if (r.gueltig && (!b || r.zeit < b.zeit) && gruppe(r) === g) b = r;
  return b;
}
/** für die Auswahl von selbst: ohne Angabe gilt eine Runde als trocken (so sind fast alle älteren) */
export const gruppe = (r: MitWetter | null | undefined): Fahrbahn => fahrbahnDer(r) ?? "trocken";

/** Messpunkt an den Verlauf hängen: nur bei neuer Nässe-Stufe oder spürbar anderem Regen (Beginn und Ende immer) */
export function wetterPunktDazu(liste: WetterPunkt[], anteil: number, regen: number | null | undefined, naesse: number | null | undefined): void {
  const p = Math.round(regenProzent(regen) ?? 0), n = naesse != null && naesse >= 1 && naesse <= 7 ? Math.round(naesse) : 0;
  const l = liste[liste.length - 1];
  if (l && l[2] === n && Math.abs(l[1] - p) < 5 && (l[1] >= 2) === (p >= 2)) return;
  if (liste.length < MAX_PUNKTE) liste.push([Math.max(l?.[0] ?? 0, Math.min(1, Math.round(anteil * 10_000) / 10_000)), p, n]);
}
/** Verlauf aus Speicher, Datei oder Konto; ganz trocken ohne Regen → undefined (spart Platz) */
export function verlaufPruefen(x: unknown): WetterPunkt[] | undefined {
  if (!Array.isArray(x)) return undefined;
  const l: WetterPunkt[] = [];
  for (const e of x.slice(0, MAX_PUNKTE)) {
    if (!Array.isArray(e) || e.length !== 3 || !e.every((z) => typeof z === "number" && Number.isFinite(z))) return undefined;
    const [a, r, n] = e as WetterPunkt;
    if (a < 0 || a > 1 || r < 0 || r > 100 || n < 0 || n > 7 || (l.length && a < l[l.length - 1][0])) return undefined;
    l.push([a, r, Math.round(n)]);
  }
  return l.some((e) => e[1] >= 2 || e[2] >= 2) ? l : undefined;
}
/** Wetter an einer Stelle der Runde (0…1) */
export function wetterBei(b: Bedingungen | null | undefined, anteil: number): { naesse?: number; regen: number } {
  const l = b?.verlauf;
  if (!l?.length) return { ...(b?.naesse != null ? { naesse: b.naesse } : {}), regen: 0 };
  let i = 0;
  while (i + 1 < l.length && l[i + 1][0] <= anteil) i++;
  const p = l[i], n = l[i + 1];
  // gilt bis zur nächsten Änderung; nur auf dem letzten Hundertstel der Runde davor weich, damit das Bild nicht springt
  const f = n ? Math.max(0, Math.min(1, 1 - (n[0] - anteil) / Math.max(1e-6, Math.min(0.01, n[0] - p[0])))) : 0;
  return { ...(p[2] || b?.naesse ? { naesse: p[2] || b!.naesse } : {}), regen: n ? p[1] + (n[1] - p[1]) * f : p[1] };
}

/** Ist das Wetter der Runde aufgezeichnet? GSRA-Referenzen und die optimale Runde kennen nur die Nässe */
export const wetterBekannt = (b: Bedingungen | null | undefined): boolean => !!b && (!!b.verlauf?.length || b.luftTemp != null || b.streckeTemp != null);
/** Wetter einer Runde in Worten: „Regen ab Kurve 7 (bis 40 %), Strecke am Ende leicht nass“; null = keine Angabe */
export function rundenWetter(b: Bedingungen | null | undefined, stelle: (anteil: number) => string | null = () => null): string | null {
  const l = b?.verlauf;
  if (!l?.length) return b?.naesse != null ? `${wetterBekannt(b) ? "kein Regen, " : ""}Strecke ${STUFE[b.naesse]}` : null;
  const teile: string[] = [], max = Math.max(...l.map((e) => e[1])), ab = l.findIndex((e) => e[1] >= 2);
  if (ab < 0) teile.push("kein Regen");
  else {
    const spaet = ab > 0 && l[ab][0] > 0.02 ? stelle(l[ab][0]) : null, ende = l.findIndex((e, i) => i > ab && e[1] < 2), bis = ende > 0 ? stelle(l[ende][0]) : null;
    teile.push(`${regenWort(max)}${spaet ? ` ab ${spaet}` : ""}${bis ? ` bis ${bis}` : ""} (bis ${Math.round(max)} %)`);
  }
  const erste = l.find((e) => e[2])?.[2] ?? b?.naesse, letzte = l[l.length - 1][2] || erste;
  if (erste) teile.push(letzte && letzte !== erste ? `Strecke erst ${STUFE[erste]}, am Ende ${STUFE[letzte]}` : `Strecke ${STUFE[erste]}`);
  return teile.join(", ");
}

/** Zwei Runden aus verschiedenen Gruppen: Was sagt der Vergleich noch, was nicht? null = passt zusammen */
export type Gemischt = { ref: Fahrbahn; du: Fahrbahn; sicher: boolean; titel: string; text: string };
export function gemischt(ref: MitWetter, du: MitWetter): Gemischt | null {
  const r = gruppe(ref), d = gruppe(du);
  if (r === d) return null;
  const klein = (f: Fahrbahn, x: MitWetter) => (fahrbahnDer(x) ? FAHRBAHN_NAME[f].toLowerCase() : "ohne Angabe zur Nässe");
  const nasser = REIHE.indexOf(d) > REIHE.indexOf(r);
  return {
    ref: r, du: d, sicher: fahrbahnDer(ref) != null && fahrbahnDer(du) != null,
    titel: `Referenz ${klein(r, ref)}, deine Runde ${klein(d, du)}`,
    text: `Der Zeitunterschied kommt vor allem vom Wetter. ${nasser ? "Auf nasserer Strecke bremst man früher, fährt andere Linien und geht später aufs Gas – das ist kein Fahrfehler." : "Auf trockenerer Strecke geht alles schneller – das ist noch kein Fortschritt."} Linie und Lenkung kannst du trotzdem vergleichen.`,
  };
}

/** Bei verschiedener Nässe (oder verschiedenen Fahrzeugklassen) bleiben Zeiten und Kurven stehen, Ursachen und Ratschläge
 *  fallen weg – sie wären falsch */
export function ohneRat(v: Vergleich, m: { titel: string; text: string }, was = "Andere Nässe"): Vergleich {
  const neutral = (b: Befund): Befund => ({ ...b, ursachen: [], tipp: `${was}: Der Unterschied hier sagt nichts über deine Fahrweise.` });
  return { ...v, befunde: v.befunde.map(neutral), staerken: v.staerken.map(neutral), alle: v.alle.map(neutral), zusammenfassung: `${m.titel}. ${m.text}` };
}

export type WetterEreignis = { art: "regen_beginnt" } | { art: "regen_endet" } | { art: "fahrbahn"; von: Fahrbahn; nach: Fahrbahn };
const RUHE = 10, RUHE_ZURUECK = 30; // so viele Sekunden muss es halten – beim Abtrocknen länger, damit es nicht hin- und herspringt
const REIHE: Fahrbahn[] = ["trocken", "feucht", "nass"];

/** Wetter der laufenden Sitzung: Wann hat es geregnet, wird die Strecke nasser oder trockener? */
export class SitzungsWetter {
  /** jetzige Gruppe; null = iRacing meldet (noch) nichts */
  fahrbahn: Fahrbahn | null = null;
  private zeit: number | null = null;
  private neu: { f: Fahrbahn; seit: number } | null = null;
  private regnet = false;
  private regenNeu: number | null = null;
  private regen: { von: number; runde: number | null; bis: number | null; bisRunde: number | null; max: number; /** es regnete schon beim ersten Messwert – seit wann, ist unbekannt */ schon?: true }[] = [];
  private stufen: { t: number; n: number }[] = [];
  /** meldet die Simulation überhaupt Regen? Sonst nie „bisher keiner“ behaupten */
  private regenBekannt = false;

  zuruecksetzen() {
    this.fahrbahn = this.zeit = this.neu = this.regenNeu = null;
    this.regnet = this.regenBekannt = false;
    this.regen = [];
    this.stufen = [];
  }

  aufnehmen(p: Pick<Probe, "zeit" | "runde" | "regen" | "naesse">): WetterEreignis | null {
    if (p.zeit == null) return null;
    if (this.zeit != null && p.zeit < this.zeit - 1) this.zuruecksetzen(); // neue Sitzung
    this.zeit = p.zeit;
    if (p.naesse && this.stufen[this.stufen.length - 1]?.n !== p.naesse) {
      this.stufen.push({ t: p.zeit, n: p.naesse });
      if (this.stufen.length > 40) this.stufen.shift();
    }
    const r = regenProzent(p.regen);
    if (r != null) {
      if (!this.regenBekannt && r >= 2) {
        // regnet es beim ersten Messwert schon, „fängt“ es nicht an (Fund 31.12.: so gemeldet bei jeder neuen Sitzung im Regen)
        this.regnet = true;
        this.regen.push({ von: p.zeit, runde: null, bis: null, bisRunde: null, max: r, schon: true });
      }
      this.regenBekannt = true;
      const jetzt = r >= 2, lauf = this.regen[this.regen.length - 1];
      if (this.regnet && lauf) lauf.max = Math.max(lauf.max, r);
      if (jetzt === this.regnet) this.regenNeu = null;
      else if (this.regenNeu == null) this.regenNeu = p.zeit;
      else if (p.zeit - this.regenNeu >= (jetzt ? RUHE : RUHE_ZURUECK)) {
        const von = this.regenNeu;
        this.regnet = jetzt;
        this.regenNeu = null;
        if (jetzt) this.regen.push({ von, runde: p.runde, bis: null, bisRunde: null, max: r });
        else if (lauf) Object.assign(lauf, { bis: von, bisRunde: p.runde });
        if (this.regen.length > 20) this.regen.shift();
        return { art: jetzt ? "regen_beginnt" : "regen_endet" };
      }
    }
    const f = fahrbahnVon(p.naesse);
    if (!f) return null;
    if (this.fahrbahn == null) this.fahrbahn = f;
    if (f === this.fahrbahn) this.neu = null;
    else if (this.neu?.f !== f) this.neu = { f, seit: p.zeit };
    else if (p.zeit - this.neu.seit >= (REIHE.indexOf(f) > REIHE.indexOf(this.fahrbahn) ? RUHE : RUHE_ZURUECK)) {
      const von = this.fahrbahn;
      this.fahrbahn = f;
      this.neu = null;
      return { art: "fahrbahn", von, nach: f };
    }
    return null;
  }

  /** für den Renningenieur: nur Gemessenes, keine Vorhersage */
  lage(): Record<string, unknown> {
    const t = this.zeit;
    if (t == null) return {};
    const min = (von: number) => Math.max(0, Math.round((t - von) / 60)), l = this.regen[this.regen.length - 1];
    const s = this.stufen, letzte = s[s.length - 1], vor = s[s.length - 2];
    return {
      ...(this.regnet && l ? { ...(l.schon ? { es_regnet: "schon, seit die App mitliest" } : { es_regnet_seit_min: min(l.von), regen_begann_in_runde: l.runde }), staerkster_regen_prozent: Math.round(l.max) } : {}),
      ...(!this.regnet && l?.bis != null ? { letzter_regen_endete_vor_min: min(l.bis), letzter_regen_von_runde: l.runde, letzter_regen_bis_runde: l.bisRunde } : {}),
      ...(!l && this.regenBekannt && this.stufen.length ? { regen_in_dieser_sitzung: "bisher keiner" } : {}),
      ...(letzte && vor ? { strecke_wird: letzte.n > vor.n ? "nasser" : "trockener", letzte_aenderung_vor_min: min(letzte.t), vorher: STUFE[vor.n] } : {}),
    };
  }
}

/** Funkspruch zu einem Wetterwechsel (null = nicht der Rede wert). geschaetzt = die Nässe ist nur aus dem Regen abgeleitet
 *  (naesse-schaetzung.ts): dann auch so sagen */
export function wetterMeldung(e: WetterEreignis, en: boolean, geschaetzt = false): string | null {
  if (e.art === "regen_beginnt") return en ? "It's starting to rain." : "Es fängt an zu regnen.";
  if (e.art === "regen_endet") return en ? "The rain has stopped." : "Der Regen hat aufgehört.";
  if (geschaetzt) {
    if (e.nach === "trocken") return en ? "The track should be dry again. I'm comparing you with your dry laps from now on." : "Die Strecke dürfte wieder trocken sein. Ab jetzt vergleiche ich dich wieder mit deinen trockenen Runden.";
    if (e.von === "trocken") return en ? "After this much rain the track should be wet. From now on I only compare you with laps in similar conditions." : "Nach so viel Regen dürfte die Strecke nass sein. Ab jetzt vergleiche ich dich nur noch mit Runden bei ähnlicher Nässe.";
    return e.nach === "nass" ? (en ? "The rain keeps going, the track should be properly wet now." : "Es regnet weiter, die Strecke dürfte jetzt richtig nass sein.") : en ? "The track should be drying a little." : "Die Strecke dürfte langsam abtrocknen.";
  }
  if (e.nach === "trocken") return en ? "The track is dry again. I'm comparing you with your dry laps from now on." : "Die Strecke ist wieder trocken. Ab jetzt vergleiche ich dich wieder mit deinen trockenen Runden.";
  if (e.von === "trocken") return en ? "The track is getting wet. From now on I only compare you with laps in similar conditions." : "Die Strecke wird nass. Ab jetzt vergleiche ich dich nur noch mit Runden bei ähnlicher Nässe.";
  return e.nach === "nass" ? (en ? "The track is properly wet now." : "Die Strecke ist jetzt richtig nass.") : en ? "The track is drying a little." : "Die Strecke trocknet langsam ab.";
}
