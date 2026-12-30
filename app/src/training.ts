// Training aus den eigenen Runden (Wunsch 05.12.: „können wir gerne alle einbauen“):
//  * Optimale Runde: die besten Abschnitte aller gültigen Runden zu EINER Runde zusammengesetzt – im Vergleich als
//    Referenz wählbar und in 3D als Geist (das Referenz-Auto fährt die optimale Runde)
//  * Konstanz je Kurve: wie stark Kurvenzeit und Bremspunkt von Runde zu Runde schwanken
//  * Übungsplan mit Abzeichen: drei Aufgaben aus deinen Runden, Fortschritt aus den neuen Runden, Abzeichen fürs Schaffen. Seit
//    25.12. mit dem gemessenen Grund (ursachen.ts) und „Kurve sauber“, wenn es an einer Stelle wiederholt Vorfallpunkte gibt
//
// Alles reine Rechnung (ohne Oberfläche) – getestet in tests/app.test.ts. Abschnitte sind die Kurven (Bremsbeginn bis
// Ausgang) und die Geraden dazwischen; die Grenzen liegen an den schnellsten Stellen, dort passen Runden gut aneinander.

import { abtasten, kurveText, zahl, RASTER, type Kurve, type Spur } from "./analyse.ts";
import type { VorfallStelle } from "./ausflug.ts";
import type { Punkt } from "./runden.ts";
import { grundSatz, type KurvenGrund } from "./ursachen.ts";

/** Was das Training von einer Runde braucht */
export type TrainingsRunde = { punkte: Punkt[]; zeit: number; gueltig: boolean; linie?: Float32Array; datum?: string; vorfaelle?: VorfallStelle[] };

const SCHWELLE_BREMSE = 0.15;

/** Grenzen der Abschnitte (Raster-Indizes, aufsteigend, lückenlos von 0 bis n): Start, jeder Kurvenanfang und -ausgang, Ziel */
export function abschnittGrenzen(kurven: Kurve[], n = RASTER): number[] {
  const g = new Set<number>([0, n]);
  for (const k of kurven) {
    for (const i of [k.start, k.ende]) if (Number.isFinite(i)) g.add(Math.max(0, Math.min(n, Math.round(i))));
  }
  const sortiert = [...g].sort((a, b) => a - b);
  // keine Mini-Abschnitte (unter 0,3 % der Runde): die passen nicht sauber aneinander
  const aus: number[] = [0];
  for (const x of sortiert.slice(1)) if (x - aus[aus.length - 1] >= Math.max(2, n * 0.003)) aus.push(x);
  aus[aus.length - 1] = n;
  return aus;
}

/** Punkt der Runde beim Anteil a (lineare Mischung), mit neuer Zeit */
function punktBei(punkte: Punkt[], a: number, t: number): Punkt {
  let j = 0;
  while (j < punkte.length - 2 && punkte[j + 1].a < a) j++;
  const p = punkte[j], q = punkte[Math.min(j + 1, punkte.length - 1)];
  const f = q.a > p.a ? Math.min(1, Math.max(0, (a - p.a) / (q.a - p.a))) : 0;
  const m = (x: number, y: number) => x + (y - x) * f;
  return { a, t, v: m(p.v, q.v), g: m(p.g, q.g), b: m(p.b, q.b), gang: f < 0.5 ? p.gang : q.gang, l: m(p.l, q.l), r: f < 0.5 ? p.r : q.r };
}

export type OptimaleRunde = {
  /** Summe der besten Abschnitte (Sekunden) */
  zeit: number;
  /** schnellste echte Runde und wie viel die optimale schneller ist */
  bestzeit: number;
  gewinn: number;
  /** aus wie vielen gültigen Runden */
  aus: number;
  /** je Abschnitt: Grenzen, Quelle (Index in den gültigen Runden) und Zeit */
  abschnitte: { von: number; bis: number; quelle: number; zeit: number }[];
  /** die zusammengesetzte Runde: läuft im Vergleich, in den Diagrammen und in 3D wie jede andere */
  punkte: Punkt[];
  linie?: Float32Array;
};

/**
 * Optimale Runde aus mindestens zwei gültigen Runden derselben Strecke und desselben Autos. Je Abschnitt zählt die
 * schnellste Runde; deren Messpunkte werden zeitlich aneinandergesetzt. null, wenn es dafür zu wenig gibt.
 */
export function optimaleRunde(runden: TrainingsRunde[], kurven: Kurve[], n = RASTER): OptimaleRunde | null {
  const gueltig = runden.filter((r) => r.gueltig && r.zeit > 0 && r.punkte.length > 50);
  if (gueltig.length < 2) return null;
  const spuren: Spur[] = gueltig.map((r) => abtasten(r.punkte, n));
  const grenzen = abschnittGrenzen(kurven, n);
  const abschnitte: OptimaleRunde["abschnitte"] = [];
  for (let s = 0; s < grenzen.length - 1; s++) {
    const von = grenzen[s], bis = grenzen[s + 1];
    let quelle = -1, beste = Infinity;
    spuren.forEach((sp, j) => {
      const d = sp.t[bis] - sp.t[von];
      if (Number.isFinite(d) && d > 0 && d < beste) { beste = d; quelle = j; }
    });
    if (quelle < 0) return null;
    abschnitte.push({ von, bis, quelle, zeit: beste });
  }
  const zeit = abschnitte.reduce((s, a) => s + a.zeit, 0);
  const bestzeit = Math.min(...gueltig.map((r) => r.zeit));
  // Messpunkte zusammensetzen: je Abschnitt die Punkte der schnellsten Runde, Zeit fortlaufend
  const punkte: Punkt[] = [];
  let basis = 0;
  for (const ab of abschnitte) {
    const r = gueltig[ab.quelle], sp = spuren[ab.quelle];
    const a0 = ab.von / n, a1 = ab.bis / n, t0 = sp.t[ab.von];
    punkte.push(punktBei(r.punkte, a0, basis));
    for (const p of r.punkte) if (p.a > a0 && p.a < a1) punkte.push({ ...p, t: p.t - t0 + basis });
    basis += ab.zeit;
  }
  const letzte = gueltig[abschnitte[abschnitte.length - 1].quelle];
  punkte.push(punktBei(letzte.punkte, 1, basis));
  // echte Fahrlinie (aus Telemetrie-Dateien) ebenso zusammensetzen – nur wenn alle beteiligten Runden eine haben
  let linie: Float32Array | undefined;
  const laenge = (n + 1) * 3;
  if (abschnitte.every((ab) => gueltig[ab.quelle].linie?.length === laenge)) {
    linie = new Float32Array(laenge);
    for (const ab of abschnitte) {
      const quelle = gueltig[ab.quelle].linie as Float32Array;
      linie.set(quelle.subarray(ab.von * 3, (ab.bis + 1) * 3), ab.von * 3);
    }
  }
  return { zeit, bestzeit, gewinn: Math.max(0, bestzeit - zeit), aus: gueltig.length, abschnitte, punkte, linie };
}

// ---------------------------------------------------------------- Konstanz je Kurve

export type KurvenKonstanz = {
  kurve: Kurve;
  /** Runden, die gezählt haben */
  runden: number;
  /** Kurvenzeit (Bremsbeginn bis Ausgang): Mittel, Standardabweichung, Spanne, beste – Sekunden */
  mittel: number;
  streuung: number;
  spanne: number;
  beste: number;
  /** Standardabweichung des Bremspunkts in Metern (null: hier wird nicht gebremst) */
  bremsStreuungM: number | null;
};

const mittelwert = (w: number[]) => w.reduce((s, x) => s + x, 0) / w.length;
const stdAbw = (w: number[]) => {
  if (w.length < 2) return 0;
  const m = mittelwert(w);
  return Math.sqrt(w.reduce((s, x) => s + (x - m) ** 2, 0) / (w.length - 1));
};

/** Bremsbeginn (Anteil 0…1) vor dem Scheitel: erster Punkt über der Schwelle, zwischen zwei Punkten gemischt */
export function bremsBeginn(punkte: Punkt[], von: number, bis: number): number | null {
  for (let i = 1; i < punkte.length; i++) {
    const p = punkte[i - 1], q = punkte[i];
    if (q.a < von || p.a > bis) continue;
    if (p.b < SCHWELLE_BREMSE && q.b >= SCHWELLE_BREMSE) {
      const f = (SCHWELLE_BREMSE - p.b) / (q.b - p.b);
      return p.a + (q.a - p.a) * f;
    }
  }
  return null;
}

/** Runden, die ernsthaft gefahren sind: höchstens 7 % langsamer als die schnellste (wie die 107-Prozent-Regel). Auslaufrunden und
 *  langsames Ausprobieren sind gültig, sagen aber nichts über Tempo und Konstanz (Fund 25.12.) */
export function ernsthaft<R extends { zeit: number }>(runden: readonly R[]): R[] {
  const beste = Math.min(...runden.map((r) => r.zeit));
  return runden.filter((r) => r.zeit <= beste * 1.07);
}

/** Konstanz je Kurve aus mindestens drei gültigen Runden – sortiert: was am meisten schwankt, zuerst */
export function konstanzJeKurve(runden: TrainingsRunde[], kurven: Kurve[], laengeM: number, n = RASTER): KurvenKonstanz[] {
  const gueltig = ernsthaft(runden.filter((r) => r.gueltig && r.zeit > 0 && r.punkte.length > 50));
  if (gueltig.length < 3 || !kurven.length) return [];
  const spuren = gueltig.map((r) => abtasten(r.punkte, n));
  const aus: KurvenKonstanz[] = [];
  for (const k of kurven) {
    const s = Math.max(0, Math.min(n, Math.round(k.start))), e = Math.max(0, Math.min(n, Math.round(k.ende)));
    if (e <= s) continue;
    const zeiten = spuren.map((sp) => sp.t[e] - sp.t[s]).filter((d) => Number.isFinite(d) && d > 0);
    if (zeiten.length < 3) continue;
    // Bremspunkt: vom Kurvenanfang (etwas davor) bis zum Scheitel
    const von = Math.max(0, k.start / n - 0.02), bis = k.scheitel / n;
    const bremsen = gueltig.map((r) => bremsBeginn(r.punkte, von, bis)).filter((a): a is number => a != null).map((a) => a * laengeM);
    aus.push({
      kurve: k, runden: zeiten.length, mittel: mittelwert(zeiten), streuung: stdAbw(zeiten),
      spanne: Math.max(...zeiten) - Math.min(...zeiten), beste: Math.min(...zeiten),
      bremsStreuungM: bremsen.length >= 3 ? stdAbw(bremsen) : null,
    });
  }
  return aus.sort((a, b) => b.streuung - a.streuung);
}

/** Ein Satz zur Konstanz einer Kurve – für Liste, Plan und Renningenieur */
export function konstanzSatz(k: KurvenKonstanz): string {
  const brems = k.bremsStreuungM != null && k.bremsStreuungM >= 3 ? ` – dein Bremspunkt streut um ±${Math.round(k.bremsStreuungM)} m` : "";
  return `${kurveText(k.kurve)}: ±${zahl(k.streuung, 2)} s von Runde zu Runde${brems}.`;
}

// ---------------------------------------------------------------- Übungsplan und Abzeichen

export type Aufgabe = {
  id: string;
  art: "kurve" | "konstanz" | "runde" | "sauber";
  /** Raster-Anfang und -Ende der Kurve (für die Prüfung), Name für den Text */
  kurve?: { start: number; ende: number; name: string };
  titel: string;
  text: string;
  /** Sekunden: Kurvenzeit höchstens (kurve), Schwankung höchstens ± (konstanz), Rundenzeit höchstens (runde); sauber: 0 Vorfälle */
  ziel: number;
  /** so viele Runden (kurve, runde) bzw. so viele Runden in Folge (konstanz, sauber) */
  noetig: number;
};

export type Plan = { schluessel: string; erstellt: string; aufgaben: Aufgabe[] };
export type Fortschritt = { aufgabe: Aufgabe; geschafft: number; erledigt: boolean };

const zeitKurz = (s: number) => {
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(2).padStart(5, "0").replace(".", ",")}`;
};

/** Kurve, in der es in den letzten Runden immer wieder Vorfallpunkte gab; bis = Ende samt Auslauf (Raster), warum = Ursache mit Rat */
export type Unsauber = { kurve: Kurve; bis: number; runden: number; von: number; warum: string | null };
/** Auslauf nach der Kurve, der noch zu ihr zählt: Wer am Ausgang hinausgetragen wird, hat den Fehler in der Kurve gemacht */
const AUSLAUF_M = 100;
const gewertet = (r: TrainingsRunde) => (r.vorfaelle ?? []).filter((v) => v.x > 0 || v.spiel);

/**
 * Die Kurve mit den meisten Runden mit Vorfallpunkten unter den letzten 20 (ab zwei Runden und jeder fünften); null = keine auffällig.
 * warum(Runde, Stelle) liefert die gemessene Ursache samt Rat (ursachen.ts, vorfallGrund) – genommen wird die jüngste.
 */
export function unsaubereKurve(runden: readonly TrainingsRunde[], kurven: readonly Kurve[], laengeM: number, warum: (r: TrainingsRunde, v: VorfallStelle) => string | null): Unsauber | null {
  const letzte = runden.filter((r) => r.zeit > 0 && r.datum && (r.gueltig || r.vorfaelle)).sort((a, b) => Date.parse(b.datum!) - Date.parse(a.datum!)).slice(0, 20);
  const rand = (AUSLAUF_M / Math.max(500, laengeM)) * RASTER;
  let beste: Unsauber | null = null;
  for (const [i, k] of kurven.entries()) {
    const bis = Math.min(RASTER, k.ende + rand, (kurven[i + 1]?.start ?? Infinity) - 1);
    const hier = letzte.map((r) => ({ r, v: gewertet(r).find((v) => v.a != null && v.a * RASTER >= k.start && v.a * RASTER <= bis) ?? null })).filter((x) => x.v);
    if (hier.length < Math.max(2, letzte.length / 5) || hier.length <= (beste?.runden ?? 0)) continue;
    let grund: string | null = null;
    for (const x of hier) { grund = warum(x.r, x.v!); if (grund) break; }
    beste = { kurve: k, bis, runden: hier.length, von: letzte.length, warum: grund };
  }
  return beste;
}

/** gemessener Grund an dieser Kurve: über die Lage zugeordnet, weil die Kurven aus einer anderen Runde stammen können */
const grundBei = (k: Kurve, gruende: readonly KurvenGrund[]): string => {
  const g = gruende.find((x) => k.scheitel >= x.kurve.start && k.scheitel <= x.kurve.ende), s = g && grundSatz(g);
  return s ? `${s} ` : "";
};

/**
 * Drei Aufgaben aus deinen Runden: die Kurve mit dem meisten Potenzial (Mittel gegen beste) samt gemessenem Grund, die Kurve mit
 * wiederholten Vorfallpunkten – sonst die, die am meisten schwankt – und eine Rundenzeit nah an deiner optimalen Runde. Ohne genug
 * Runden: null.
 */
export function planErstellen(schluessel: string, konstanz: KurvenKonstanz[], optimal: OptimaleRunde | null, jetzt: Date, dazu: { gruende?: readonly KurvenGrund[]; unsauber?: Unsauber | null } = {}): Plan | null {
  if (konstanz.length < 2 || !optimal) return null;
  const { gruende = [], unsauber = null } = dazu;
  const aufgaben: Aufgabe[] = [];
  const potenzial = [...konstanz].sort((a, b) => (b.mittel - b.beste) - (a.mittel - a.beste))[0];
  const zielKurve = potenzial.beste + Math.max(0.02, (potenzial.mittel - potenzial.beste) * 0.35);
  aufgaben.push({
    id: `kurve-${Math.round(potenzial.kurve.start)}`, art: "kurve",
    kurve: { start: potenzial.kurve.start, ende: potenzial.kurve.ende, name: kurveText(potenzial.kurve) },
    titel: `${kurveText(potenzial.kurve)} schneller`,
    text: `Im Schnitt ${zahl(potenzial.mittel, 2)} s, deine beste ${zahl(potenzial.beste, 2)} s – hier liegt am meisten. ${grundBei(potenzial.kurve, gruende)}Ziel: dreimal höchstens ${zahl(zielKurve, 2)} s.`,
    ziel: zielKurve, noetig: 3,
  });
  if (unsauber) {
    const k = unsauber.kurve;
    aufgaben.push({
      id: `sauber-${Math.round(k.start)}`, art: "sauber",
      kurve: { start: k.start, ende: unsauber.bis, name: kurveText(k) },
      titel: `${kurveText(k)} sauber`,
      text: `In ${unsauber.runden} der letzten ${unsauber.von} Runden gab es hier Vorfallpunkte.${unsauber.warum ? ` Zuletzt gemessen: ${unsauber.warum}` : ""} Ziel: fünf Runden in Folge ohne Vorfall in dieser Kurve.`,
      ziel: 0, noetig: 5,
    });
  } else {
    const wackelig = konstanz.find((k) => k !== potenzial) ?? konstanz[0];
    const zielStreu = Math.max(0.03, wackelig.streuung * 0.5);
    aufgaben.push({
      id: `konstanz-${Math.round(wackelig.kurve.start)}`, art: "konstanz",
      kurve: { start: wackelig.kurve.start, ende: wackelig.kurve.ende, name: kurveText(wackelig.kurve) },
      titel: `${kurveText(wackelig.kurve)} konstant`,
      text: `Schwankt um ±${zahl(wackelig.streuung, 2)} s${wackelig.bremsStreuungM != null && wackelig.bremsStreuungM >= 3 ? `, Bremspunkt ±${Math.round(wackelig.bremsStreuungM)} m – nimm dir einen festen Bremspunkt (Schild, Randstein)` : ""}. ${grundBei(wackelig.kurve, gruende)}Ziel: drei Runden in Folge innerhalb ±${zahl(zielStreu, 2)} s.`,
      ziel: zielStreu, noetig: 3,
    });
  }
  const zielRunde = optimal.zeit + Math.max(0.1, optimal.gewinn * 0.5);
  aufgaben.push({
    id: "runde", art: "runde",
    titel: "Nah an die optimale Runde",
    text: `Deine optimale Runde: ${zeitKurz(optimal.zeit)}. Ziel: eine gültige Runde in höchstens ${zeitKurz(zielRunde)}.`,
    ziel: zielRunde, noetig: 1,
  });
  return { schluessel, erstellt: jetzt.toISOString(), aufgaben };
}

/** Kurvenzeit einer Runde (Raster-Grenzen der Kurve) */
function kurvenZeit(r: TrainingsRunde, start: number, ende: number, n = RASTER): number | null {
  const sp = abtasten(r.punkte, n);
  const s = Math.max(0, Math.min(n, Math.round(start))), e = Math.max(0, Math.min(n, Math.round(ende)));
  const d = sp.t[e] - sp.t[s];
  return e > s && Number.isFinite(d) && d > 0 ? d : null;
}

/** Runden in Folge ohne Vorfall in dieser Kurve. Ungültige Runden zählen mit, wenn bekannt ist, wo es Punkte gab: Ein Fehler an
 *  anderer Stelle bricht die Folge nicht. Fehlt die Angabe, wird die Runde übersprungen */
function sauberInFolge(runden: readonly TrainingsRunde[], seit: number, k: { start: number; ende: number }): number {
  let folge = 0, beste = 0;
  const nach = runden.filter((r) => r.zeit > 0 && r.datum && Date.parse(r.datum) > seit && (r.gueltig || r.vorfaelle)).sort((a, b) => Date.parse(a.datum!) - Date.parse(b.datum!));
  for (const r of nach) {
    const v = gewertet(r);
    if (v.some((x) => x.a != null && x.a * RASTER >= k.start && x.a * RASTER <= k.ende)) folge = 0;
    else if (!v.some((x) => x.a == null)) beste = Math.max(beste, ++folge);
  }
  return beste;
}

/** Fortschritt: zählt nur gültige Runden, die NACH dem Erstellen des Plans gefahren wurden (in zeitlicher Folge) */
export function planPruefen(plan: Plan, runden: TrainingsRunde[]): Fortschritt[] {
  const seit = Date.parse(plan.erstellt);
  const neu = runden
    .filter((r) => r.gueltig && r.zeit > 0 && r.punkte.length > 50 && r.datum && Date.parse(r.datum) > seit)
    .sort((a, b) => Date.parse(a.datum ?? "") - Date.parse(b.datum ?? ""));
  return plan.aufgaben.map((a) => {
    let geschafft = 0;
    if (a.art === "runde") {
      geschafft = neu.filter((r) => r.zeit <= a.ziel).length;
    } else if (a.art === "sauber" && a.kurve) {
      geschafft = sauberInFolge(runden, seit, a.kurve);
    } else if (a.kurve) {
      const zeiten = neu.map((r) => kurvenZeit(r, a.kurve!.start, a.kurve!.ende));
      if (a.art === "kurve") geschafft = zeiten.filter((z) => z != null && z <= a.ziel).length;
      else {
        // längste Folge, in der alle Kurvenzeiten innerhalb ±ziel um ihre Mitte liegen
        for (let i = 0; i < zeiten.length; i++) {
          let lo = Infinity, hi = -Infinity, folge = 0;
          for (let j = i; j < zeiten.length; j++) {
            const z = zeiten[j];
            if (z == null) break;
            lo = Math.min(lo, z);
            hi = Math.max(hi, z);
            if ((hi - lo) / 2 > a.ziel) break;
            folge++;
          }
          geschafft = Math.max(geschafft, folge);
        }
      }
    }
    return { aufgabe: a, geschafft: Math.min(geschafft, a.noetig), erledigt: geschafft >= a.noetig };
  });
}

export type Abzeichen = { id: string; titel: string; text: string; datum: string };

const ABZEICHEN_TITEL: Record<Aufgabe["art"], string> = { kurve: "Kurvenjäger", konstanz: "Uhrwerk", runde: "Optimal", sauber: "Blitzsauber" };

/**
 * Neue Abzeichen aus dem Fortschritt (jedes nur einmal – „vorhanden“ sind die schon verdienten ids):
 * je geschaffte Aufgabe eins, „Plan erfüllt“ für alle drei, „Neue Bestzeit“ einmal je Plan.
 */
export function neueAbzeichen(plan: Plan, fortschritt: Fortschritt[], runden: TrainingsRunde[], vorhanden: Set<string>, ort: string, jetzt: Date): Abzeichen[] {
  const aus: Abzeichen[] = [];
  const datum = jetzt.toISOString();
  const neu = (id: string, titel: string, text: string) => {
    if (!vorhanden.has(id)) aus.push({ id, titel, text: text.slice(0, 200), datum });
  };
  for (const f of fortschritt) {
    if (f.erledigt) neu(`${plan.schluessel}|${plan.erstellt}|${f.aufgabe.id}`, ABZEICHEN_TITEL[f.aufgabe.art], `${f.aufgabe.titel} – ${ort}`);
  }
  if (fortschritt.length && fortschritt.every((f) => f.erledigt)) neu(`${plan.schluessel}|${plan.erstellt}|plan`, "Plan erfüllt", `Alle drei Aufgaben – ${ort}`);
  const seit = Date.parse(plan.erstellt);
  const vorher = runden.filter((r) => r.gueltig && r.zeit > 0 && (!r.datum || Date.parse(r.datum) <= seit)).map((r) => r.zeit);
  const nachher = runden.filter((r) => r.gueltig && r.zeit > 0 && r.datum && Date.parse(r.datum) > seit).map((r) => r.zeit);
  if (vorher.length && nachher.length && Math.min(...nachher) < Math.min(...vorher)) {
    neu(`${plan.schluessel}|${plan.erstellt}|bestzeit`, "Neue Bestzeit", `${zeitKurz(Math.min(...nachher))} – ${ort}`);
  }
  return aus;
}

/** Gespeicherte Abzeichen prüfen (localStorage kann alles enthalten): nur gültige Einträge, Texte gekürzt */
export function abzeichenLesen(roh: unknown): Abzeichen[] {
  if (!Array.isArray(roh)) return [];
  return roh
    .filter((x): x is Abzeichen => !!x && typeof x === "object" && typeof (x as Abzeichen).id === "string" && typeof (x as Abzeichen).titel === "string"
      && typeof (x as Abzeichen).text === "string" && typeof (x as Abzeichen).datum === "string")
    .map((x) => ({ id: x.id.slice(0, 300), titel: x.titel.slice(0, 40), text: x.text.slice(0, 200), datum: x.datum.slice(0, 40) }))
    .slice(-200);
}

/** Gespeicherten Plan prüfen: passt der Aufbau nicht, gilt er als nicht vorhanden */
export function planLesen(roh: unknown): Plan | null {
  if (!roh || typeof roh !== "object") return null;
  const p = roh as Plan;
  if (typeof p.schluessel !== "string" || typeof p.erstellt !== "string" || Number.isNaN(Date.parse(p.erstellt)) || !Array.isArray(p.aufgaben)) return null;
  const aufgaben = p.aufgaben.filter((a) => a && typeof a === "object" && typeof a.id === "string" && ["kurve", "konstanz", "runde", "sauber"].includes(a.art)
    && typeof a.titel === "string" && typeof a.text === "string" && Number.isFinite(a.ziel) && Number.isInteger(a.noetig) && a.noetig > 0 && a.noetig <= 10
    && (a.art === "runde" || (a.kurve && Number.isFinite(a.kurve.start) && Number.isFinite(a.kurve.ende) && typeof a.kurve.name === "string")));
  if (aufgaben.length !== p.aufgaben.length || !aufgaben.length) return null;
  // nur die bekannten Felder übernehmen (nichts Fremdes aus dem Speicher mitschleppen)
  return {
    schluessel: p.schluessel.slice(0, 300), erstellt: p.erstellt,
    aufgaben: aufgaben.slice(0, 3).map((a): Aufgabe => ({
      id: a.id.slice(0, 60), art: a.art,
      ...(a.kurve ? { kurve: { start: a.kurve.start, ende: a.kurve.ende, name: a.kurve.name.slice(0, 40) } } : {}),
      titel: a.titel.slice(0, 80), text: a.text.slice(0, 420), ziel: a.ziel, noetig: a.noetig,
    })),
  };
}
