// Rennanalyse: Zeitverlust im Verkehr gegenüber freier Fahrt (Wunsch 07.12.: „Rennanalyse, Zeitverlust im Verkehr
// gegenüber freier Fahrt muss auch rein“ – „im Verkehr verlierst du 0,8 s je Runde“).
//
// Während der Sitzung schaut der Verkehrsbeobachter mit auf das Feld (Streckenanteil aller Autos) und merkt sich je
// Runde, wie lange ein anderes Auto dicht vor dir (≤ 1 s: aufgehalten, schmutzige Luft, Überrunden) oder dicht hinter dir
// war (≤ 0,5 s: unter Druck, verteidigen, blaue Flagge). Gezählt wird der Abstand auf der Strecke – auch zu Autos mit
// einer anderen Rundenzahl (Überrundete und Überrundende sind genau der Verkehr, um den es geht).
//
// Danach teilt die Auswertung die Runden ein:
//   frei     – höchstens 5 % der Runde ein Auto im Umkreis (2 s vor oder 1 s hinter dir)
//   Verkehr  – mindestens 25 % der Runde ein Auto dicht vor oder hinter dir
//   gemischt – dazwischen (zählt für keine Seite)
// und vergleicht jede Verkehrsrunde mit dem freien Tempo aus den Runden in ihrer Nähe (Median, ±6 Runden) – so
// verfälschen leerer werdender Tank und älter werdende Reifen den Vergleich kaum. Nicht mitgezählt: Startrunde,
// Box-Runden, Runden mit Datenlücke oder neben der Strecke und grobe Ausreißer (Dreher). Zusätzlich: in welchen Kurven
// der Verkehr am meisten kostet (gegen die schnellste freie Runde, abzüglich der üblichen Streuung freier Runden).
// Alles nur aus Messwerten, nichts geschätzt oder erfunden.

import type { Feld } from "./typen.ts";
import type { Runde } from "./runden.ts";
import { abtasten, kurveText, vergleichen, zahl, type Kurve, type Spur } from "./analyse.ts";

/** Sekunden: so dicht vor dir gilt ein Auto als Verkehr */
export const VORNE_NAH = 1.0;
/** Sekunden: so dicht hinter dir gilt ein Auto als Verkehr (Druck, Verteidigen, Vorbeilassen) */
export const HINTEN_NAH = 0.5;
/** Umkreis, in dem eine Runde nicht mehr „frei“ ist */
export const VORNE_FREI = 2.0;
export const HINTEN_FREI = 1.0;
/** Anteil der Runde mit Auto dicht dran, ab dem sie eine Verkehrsrunde ist */
export const VERKEHR_AB = 0.25;
/** höchstens so viel der Runde darf ein Auto im Umkreis sein, damit sie frei ist */
export const FREI_BIS = 0.05;
/** so viel der Runde müssen Feld-Daten haben, sonst bleibt sie unbewertet */
const ABDECKUNG = 0.6;
/** freie Runden höchstens so viele Runden entfernt bestimmen das Vergleichstempo */
const NAEHE = 6;
/** langsamer als freies Tempo × AUSREISSER: Fehler oder Zwischenfall, nicht Verkehr */
const AUSREISSER = 1.08;
const MAX_RUNDEN = 500;

/** Was der Beobachter je Runde gesehen hat (Sekunden) */
export type VerkehrRunde = {
  nr: number;
  /** Sekunden mit Daten vom Feld */
  gesehen: number;
  /** Sekunden mit einem Auto dicht vor oder dicht hinter dir */
  nah: number;
  /** davon mit einem Auto dicht vor dir */
  vorne: number;
  /** Sekunden mit irgendeinem Auto im Umkreis */
  umkreis: number;
  /** offizieller Platz beim ersten und letzten Blick in dieser Runde */
  platzErster: number | null;
  platzLetzter: number | null;
};

export class Verkehrsbeobachter {
  private liste = new Map<number, VerkehrRunde>();
  private letzteZeit: number | null = null;

  zuruecksetzen() {
    this.liste.clear();
    this.letzteZeit = null;
  }

  /** ein Stand des Feldes; rundenzeit = typische Rundenzeit (Sekunden) */
  aufnehmen(f: Feld, rundenzeit: number) {
    const zeit = f?.zeit;
    if (zeit == null || !Number.isFinite(zeit) || !Array.isArray(f.anteil)) return;
    if (this.letzteZeit != null && zeit < this.letzteZeit - 1) this.zuruecksetzen(); // neue Sitzung
    const dt = this.letzteZeit == null ? 0 : zeit - this.letzteZeit;
    this.letzteZeit = zeit;
    if (!(dt > 0) || dt > 1) return; // erster Stand oder Lücke: nur merken
    if (!(rundenzeit > 10 && rundenzeit < 3600)) return;
    const ich = f.ich;
    if (ich == null || !Number.isInteger(ich) || ich < 0 || ich >= f.anteil.length) return;
    const a = f.anteil[ich];
    const r = f.runde?.[ich];
    // dicht an der Linie ist die Rundennummer unsicher (springt nicht genau mit dem Streckenanteil)
    if (a == null || !Number.isFinite(a) || a < 0.02 || a > 0.98 || r == null || !Number.isInteger(r) || r < 0 || r > 100000) return;
    if ((f.inBox?.[ich] ?? 0) !== 0) return;
    let vorne = Infinity, hinten = Infinity;
    const n = Math.min(f.anteil.length, 256);
    for (let i = 0; i < n; i++) {
      if (i === ich) continue;
      const b = f.anteil[i];
      if (b == null || !Number.isFinite(b) || b < 0 || b > 1.0001 || (f.inBox?.[i] ?? 0) !== 0) continue;
      let d = b - a;
      d -= Math.floor(d); // 0 … 1: wie weit das Auto auf der Strecke vor mir liegt
      if (d < 0.5) vorne = Math.min(vorne, d * rundenzeit);
      else hinten = Math.min(hinten, (1 - d) * rundenzeit);
    }
    let e = this.liste.get(r);
    if (!e) {
      e = { nr: r, gesehen: 0, nah: 0, vorne: 0, umkreis: 0, platzErster: null, platzLetzter: null };
      this.liste.set(r, e);
      if (this.liste.size > MAX_RUNDEN) this.liste.delete(Math.min(...this.liste.keys()));
    }
    e.gesehen += dt;
    if (vorne <= VORNE_NAH || hinten <= HINTEN_NAH) e.nah += dt;
    if (vorne <= VORNE_NAH) e.vorne += dt;
    if (vorne <= VORNE_FREI || hinten <= HINTEN_FREI) e.umkreis += dt;
    const p = f.platz?.[ich];
    if (p != null && Number.isInteger(p) && p > 0 && p < 1000) {
      e.platzErster ??= p;
      e.platzLetzter = p;
    }
  }

  runden(): VerkehrRunde[] {
    return [...this.liste.values()].sort((x, y) => x.nr - y.nr);
  }
}

export type RundenArt = "frei" | "verkehr" | "gemischt" | "ohne";
export type VerkehrZeile = {
  nr: number;
  zeit: number;
  art: RundenArt;
  /** warum nicht bewertet (nur bei „ohne“) */
  grund: string | null;
  /** Anteil der Runde mit Auto dicht dran (0 … 1) */
  nahAnteil: number | null;
  /** gegen das freie Tempo in der Nähe (Sekunden, + = langsamer) */
  gegenFrei: number | null;
  /** Platz nach dieser Runde */
  platz: number | null;
};
export type Verkehrsanalyse = {
  zeilen: VerkehrZeile[];
  frei: number;
  verkehr: number;
  /** Median der freien Runden */
  freiTempo: number | null;
  /** Mittel der Verkehrsrunden */
  verkehrTempo: number | null;
  /** Ø Verlust je Verkehrsrunde gegen das freie Tempo in der Nähe; null = zu wenig Runden */
  verlustJeRunde: number | null;
  verlustGesamt: number | null;
  /** wo der Verkehr am meisten kostet (zusätzlich zur üblichen Streuung) */
  kurven: { kurve: Kurve; extra: number }[];
  /** Platz nach jeder Runde */
  positionen: { nr: number; platz: number }[];
  saetze: string[];
};

const median = (w: number[]) => {
  if (!w.length) return null;
  const s = [...w].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mittel = (w: number[]) => (w.length ? w.reduce((a, b) => a + b, 0) / w.length : null);

/** Verkehr gegen freie Fahrt aus den Runden der Sitzung und dem, was der Beobachter gesehen hat */
export function verkehrAuswerten(alleRunden: Runde[], gesehen: VerkehrRunde[], laengeM: number): Verkehrsanalyse {
  const je = new Map(gesehen.map((v) => [v.nr, v]));
  const zeilen: VerkehrZeile[] = [];
  for (const r of alleRunden) {
    if (!r || !Number.isFinite(r.zeit) || !Number.isFinite(r.nr)) continue;
    const v = je.get(r.nr);
    // Platz nach der Runde: iRacing zählt den Platz an der Linie – also der erste Blick in der nächsten Runde
    const platz = je.get(r.nr + 1)?.platzErster ?? v?.platzLetzter ?? null;
    const z: VerkehrZeile = { nr: r.nr, zeit: r.zeit, art: "ohne", grund: null, nahAnteil: null, gegenFrei: null, platz };
    zeilen.push(z);
    if (r.inBox || r.ausBox) z.grund = "Boxengasse";
    else if (r.zeit < 10) z.grund = "zu kurz";
    else if (!r.gueltig && r.grund !== "Vorfallpunkte in der Runde") z.grund = r.grund ?? "ungültig";
    else if (r.nr <= 1) z.grund = "Startrunde";
    else if (!v || v.gesehen < ABDECKUNG * r.zeit) z.grund = "keine Daten zu den anderen Autos";
    if (z.grund || !v) continue;
    z.nahAnteil = Math.min(1, v.nah / v.gesehen);
    z.art = z.nahAnteil >= VERKEHR_AB ? "verkehr" : v.umkreis / v.gesehen <= FREI_BIS ? "frei" : "gemischt";
  }

  // grobe Ausreißer (Dreher, Zwischenfall) zählen für keine Seite – sonst „kostet der Verkehr“ einen Fehler
  const freiAlle = zeilen.filter((z) => z.art === "frei");
  const grob = median(freiAlle.map((z) => z.zeit));
  if (grob != null) {
    for (const z of zeilen) {
      if (z.art !== "ohne" && z.zeit > grob * AUSREISSER) {
        z.art = "ohne";
        z.grund = "Ausreißer (Fehler oder Zwischenfall)";
      }
    }
  }
  const frei = zeilen.filter((z) => z.art === "frei");
  const tempoBei = (z: VerkehrZeile) => {
    const nah = frei.filter((x) => x !== z && Math.abs(x.nr - z.nr) <= NAEHE);
    return median((nah.length >= 2 ? nah : frei.filter((x) => x !== z)).map((x) => x.zeit));
  };
  if (frei.length >= 2) for (const z of zeilen) if (z.art !== "ohne") { const t = tempoBei(z); z.gegenFrei = t != null ? z.zeit - t : null; }
  const verkehr = zeilen.filter((z) => z.art === "verkehr");
  const verluste = verkehr.map((z) => z.gegenFrei).filter((x): x is number => x != null);
  const verlustJeRunde = frei.length >= 2 && verluste.length ? mittel(verluste) : null;

  // Kurven: jede Runde gegen die schnellste freie Runde; Verkehr minus übliche Streuung freier Runden
  const kurven: Verkehrsanalyse["kurven"] = [];
  const mitPunkten = (z: VerkehrZeile) => alleRunden.find((r) => r.nr === z.nr && r.punkte.length > 10) ?? null;
  const refZeile = [...frei].sort((x, y) => x.zeit - y.zeit).find((z) => mitPunkten(z));
  if (refZeile && verlustJeRunde != null && laengeM > 100) {
    const ref = abtasten(mitPunkten(refZeile)!.punkte);
    const summen = (liste: VerkehrZeile[]) => {
      const s = new Map<number, { kurve: Kurve; summe: number; n: number }>();
      for (const z of liste) {
        const r = z === refZeile ? null : mitPunkten(z);
        if (!r) continue;
        const spur: Spur = abtasten(r.punkte);
        for (const b of vergleichen(ref, spur, laengeM).alle) {
          const e = s.get(b.kurve.nr) ?? { kurve: b.kurve, summe: 0, n: 0 };
          e.summe += b.verlust;
          e.n++;
          s.set(b.kurve.nr, e);
        }
      }
      return s;
    };
    const sv = summen(verkehr), sf = summen(frei);
    for (const [nr, e] of sv) {
      const f = sf.get(nr);
      const extra = e.summe / e.n - (f && f.n ? f.summe / f.n : 0);
      if (extra >= 0.05) kurven.push({ kurve: e.kurve, extra });
    }
    kurven.sort((x, y) => y.extra - x.extra);
  }

  const positionen = zeilen.filter((z) => z.platz != null).map((z) => ({ nr: z.nr, platz: z.platz as number }));
  const freiTempo = median(frei.map((z) => z.zeit));
  const verkehrTempo = mittel(verkehr.map((z) => z.zeit));
  const verlustGesamt = verlustJeRunde != null ? verluste.reduce((a, b) => a + b, 0) : null;

  const saetze: string[] = [];
  if (verlustJeRunde != null && verlustGesamt != null) {
    const anz = `${verkehr.length} ${verkehr.length === 1 ? "Runde" : "Runden"} im Verkehr, ${frei.length} frei`;
    if (verlustJeRunde >= 0.1) {
      saetze.push(`Im Verkehr verlierst du im Schnitt ${zahl(verlustJeRunde, 1)} s je Runde gegenüber freier Fahrt (${anz}) – zusammen etwa ${zahl(verlustGesamt, 1)} s.`);
    } else if (verlustJeRunde > -0.1) {
      saetze.push(`Im Verkehr hältst du dein Tempo: kaum Unterschied zur freien Fahrt (${anz}).`);
    } else {
      saetze.push(`Im Verkehr warst du sogar ${zahl(-verlustJeRunde, 1)} s je Runde schneller als allein (${anz}) – der Windschatten hilft dir.`);
    }
    const k = kurven[0];
    if (k && verlustJeRunde >= 0.1) {
      saetze.push(`Am meisten kostet dich der Verkehr in ${kurveText(k.kurve)} (Ø ${zahl(k.extra, 2)} s): dort mit etwas Abstand die eigene Linie fahren und den Schwung auf die Gerade mitnehmen – im Windschatten holst du ihn wieder ein.`);
    }
  } else if (frei.length + verkehr.length >= 3 && !verkehr.length) {
    saetze.push(`Freie Fahrt: In keiner Runde hat dich ein anderes Auto länger aufgehalten.`);
  }
  return { zeilen, frei: frei.length, verkehr: verkehr.length, freiTempo, verkehrTempo, verlustJeRunde, verlustGesamt, kurven, positionen, saetze };
}
