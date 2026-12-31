// Runden erkennen und aufzeichnen.
//
// Eine Runde beginnt, wenn das Auto die Ziellinie überquert (Streckenanteil springt von fast 1 auf fast 0).
// Den genauen Zeitpunkt rechnen wir zwischen den beiden Messpunkten aus (lineare Interpolation) – so ist die
// Rundenzeit auf wenige Tausendstel genau, auch wenn nur 60 Messpunkte pro Sekunde ankommen.
//
// Ungültig (für Bestzeit und Vergleich) ist eine Runde mit Boxengasse, Zurücksetzen, Datenlücke oder ohne Auto
// auf der Strecke. Den Verbrauch rechnen wir nur, wenn nicht nachgetankt wurde.

import type { Probe } from "./typen.ts";
import { AusflugErkennung, vorfallArt, type AusflugWertung, type VorfallArt, type VorfallStelle } from "./ausflug.ts";
import { bewegungEintragen, rohBewegung, rohMischen, type RohBewegung } from "./bewegung.ts";
import { querneigungRechnen } from "./querneigung.ts";
import { verlaufPruefen, wetterPunktDazu, type WetterPunkt } from "./naesse.ts";
import { fahrwerkRechnen, rohAusProbe, type Fahrwerk, type RohFahrwerk } from "./fahrwerk.ts";

/** Ein Punkt der Runde: a = Anteil 0…1, t = Sekunden seit Rundenbeginn, r = Fahrtrichtung (Bogenmaß, NaN = unbekannt) */
export type Punkt = {
  a: number; t: number; v: number; g: number; b: number; gang: number; l: number; r: number;
  /** Querbewegung gegenüber der Nase in m/s (+ = nach rechts) und Steigen in m/s – gemessen seit 21.12., sonst fehlend */
  q?: number; z?: number;
};

export type Runde = {
  nr: number;
  zeit: number;
  gueltig: boolean;
  grund: string | null;
  /** verbrauchter Sprit in Litern (null: unbekannt oder nachgetankt) */
  sprit: number | null;
  spritEnde: number | null;
  inBox: boolean;
  punkte: Punkt[];
  /** Warum die Runde nicht als Referenz geteilt werden darf (neben der Strecke, Vorfallpunkte); null = sauber */
  sperre?: string | null;
  /** jede gewertete Stelle der Runde: wo, wie viele X, was (seit 25.12.; fehlt bei älteren Runden) */
  vorfaelle?: VorfallStelle[];
  /** Runde begann in der Boxengasse (Outlap) */
  ausBox?: boolean;
  /** Wo das Auto über Randsteine bzw. neben der Strecke fuhr (Untergrund unter dem Auto laut iRacing, Wunsch 02.12.) */
  flaechen?: Flaeche[];
  /** echte Fahrlinie aus einer .ibt-Datei: x, y, z abwechselnd auf dem Raster (Wunsch 04.12.) */
  linie?: Float32Array;
  /** Bedingungen zu Rundenbeginn (Wunsch 07.12.: faire Vergleiche); fehlt bei älteren Runden */
  bedingungen?: Bedingungen;
  /** gemessene Querneigung der Fahrbahn auf dem Raster (Höhengewinn je Meter nach rechts, querneigung.ts, seit 22.12.) */
  quer?: Float32Array;
  /** Fahrhöhe und Dämpfer der Runde, soweit das Auto sie liefert (fahrwerk.ts, seit 24.12.) */
  fahrwerk?: Fahrwerk;
};

/** Abschnitt einer Runde auf besonderem Untergrund: Streckenanteil von–bis. seite (seit 22.12.) = nur die Räder dieser
 *  Seite fuhren über den Randstein (1 rechts, −1 links), die Mitte des Autos war auf Asphalt – dort ist der Rand genau */
export type Flaeche = { art: "randstein" | "neben"; von: number; bis: number; seite?: 1 | -1 };

/** Bedingungen zu Rundenbeginn: Sprit an Bord (Liter), Strecken- und Lufttemperatur (°C), Runden seit der Boxengasse
 *  (≈ Reifenalter; 0 = die Runde aus der Box). null = unbekannt. */
export type Bedingungen = { sprit: number | null; streckeTemp: number | null; luftTemp: number | null; reifenRunden: number | null;
  /** seit 22.12.: Stand der Sonne (Höhe, Richtung ab Nord; Bogenmaß), Himmel 0 klar … 3 bedeckt, Nässe 1 trocken … 7 */
  sonne?: [hoehe: number, richtung: number]; himmel?: number; naesse?: number;
  /** Regen und Nässe im Lauf der Runde (naesse.ts, Frage 22.12.: „weiß er, wann es geregnet hat?“); fehlt, wenn alles trocken war */
  verlauf?: WetterPunkt[];
  /** gefahren auf Regenreifen */
  regenreifen?: true };

const wertIn = (x: unknown, min: number, max: number): number | null => (typeof x === "number" && Number.isFinite(x) && x >= min && x <= max ? x : null);
/** Bedingungen aus Speicher oder Datei: nur plausible Zahlen; ganz ohne Angaben → undefined */
export function bedingungenPruefen(b: unknown): Bedingungen | undefined {
  if (!b || typeof b !== "object") return undefined;
  const o = b as Record<string, unknown>;
  const reifen = wertIn(o.reifenRunden, 0, 1000);
  const e: Bedingungen = {
    sprit: wertIn(o.sprit, 0, 500), streckeTemp: wertIn(o.streckeTemp, -40, 90), luftTemp: wertIn(o.luftTemp, -50, 60),
    reifenRunden: reifen == null ? null : Math.round(reifen),
  };
  const s = Array.isArray(o.sonne) ? [wertIn(o.sonne[0], -1.6, 1.6), wertIn(o.sonne[1], -6.4, 6.4)] : [null, null];
  if (s[0] != null && s[1] != null) e.sonne = [s[0], s[1]];
  const himmel = wertIn(o.himmel, 0, 3), naesse = wertIn(o.naesse, 1, 7);
  if (himmel != null) e.himmel = Math.round(himmel);
  if (naesse != null) e.naesse = Math.round(naesse);
  const verlauf = verlaufPruefen(o.verlauf);
  if (verlauf) e.verlauf = verlauf;
  if (o.regenreifen === true) e.regenreifen = true;
  return Object.values(e).every((x) => x == null) ? undefined : e;
}

/** Untergrund laut iRacing (PlayerTrackSurfaceMaterial): 11–14 Randstein, 15–27 Gras, Erde, Sand, Kies, Kunstrasen */
export function flaechenArt(untergrund: number | null | undefined): Flaeche["art"] | null {
  if (untergrund == null) return null;
  if (untergrund >= 11 && untergrund <= 14) return "randstein";
  if (untergrund >= 15 && untergrund <= 27) return "neben";
  return null;
}

/** Worauf fährt das Auto? Erst der Untergrund unter der Mitte, sonst die Räder einer Seite auf dem Randstein */
export function belagUnter(untergrund: number | null | undefined, raeder: number | null | undefined): { art: Flaeche["art"]; seite?: 1 | -1 } | null {
  const art = flaechenArt(untergrund);
  if (art) return { art };
  const links = !!((raeder ?? 0) & 5), rechts = !!((raeder ?? 0) & 10);
  return links === rechts ? null : { art: "randstein", seite: rechts ? 1 : -1 };
}
/** Fläche an die Liste hängen; kurze Lücken (bis 0,4 % der Runde) derselben Art und Seite gehören dazu */
export function flaecheAnhaengen(liste: Flaeche[], b: { art: Flaeche["art"]; seite?: 1 | -1 }, von: number, bis: number): void {
  for (let i = liste.length - 1; i >= 0 && i >= liste.length - 3; i--) {
    const f = liste[i];
    if (f.art === b.art && f.seite === b.seite && bis - f.bis < 0.004 && bis >= f.von) { f.bis = Math.max(f.bis, bis); return; }
  }
  if (liste.length < 200) liste.push({ art: b.art, von, bis, ...(b.seite ? { seite: b.seite } : {}) });
}

type Laufend = {
  nr: number;
  start: number;
  punkte: Punkt[];
  /** Rohwerte der Bewegung zu jedem Punkt (bis zur Ziellinie) */
  roh: RohBewegung[];
  /** Rohwerte des Fahrwerks (leer, wenn das Auto keine liefert) */
  fahrwerk: RohFahrwerk[];
  grund: string | null;
  spritStart: number | null;
  nachgetankt: boolean;
  inBox: boolean;
  ausBox: boolean;
  abseits: string | null;
  vorfaelle: VorfallStelle[];
  flaechen: Flaeche[];
  bedingungen?: Bedingungen;
  wetter: WetterPunkt[];
  /** die fertige Runde (für Wertungen, die erst nach der Ziellinie ankommen) */
  fertig?: Runde;
  /** Seit wann und wo das Spiel sie für ungültig hält */
  strich?: { seit: number; a: number | null; neben: boolean; fest: boolean };
};

/** neue Vorfallpunkte (X) in dieser Runde laut iRacing */
export const xDerRunde = (r: { vorfaelle?: readonly VorfallStelle[] }): number => (r.vorfaelle ?? []).reduce((s, v) => s + v.x, 0);
/** Grund, warum eine Runde nach dieser Wertung nicht zählt */
export const wertungsGrund = (w: Pick<AusflugWertung<unknown>, "art">) => (w.art === "neben_strecke" ? "Neben der Strecke" : "Vorfallpunkte in der Runde");
const VORFALL_ARTEN: readonly VorfallArt[] = ["neben", "kontrolle", "wand", "auto"];
/** Stellen aus Archiv oder Konto: nur gültige Einträge, höchstens 30 */
export function vorfaellePruefen(x: unknown): VorfallStelle[] | undefined {
  if (!Array.isArray(x)) return undefined;
  const gut = x.slice(0, 30).flatMap((v): VorfallStelle[] => {
    const { a, x: punkte, art } = (v ?? {}) as Record<string, unknown>;
    if (typeof punkte !== "number" || !(punkte >= 0 && punkte <= 99)) return [];
    return [{ a: typeof a === "number" && a >= 0 && a <= 1 ? a : null, x: Math.round(punkte), art: VORFALL_ARTEN.find((k) => k === art) ?? null, ...((v as { spiel?: unknown }).spiel === true ? { spiel: true as const } : {}) }];
  });
  return gut.length ? gut : undefined;
}

/** Grund, wenn das Spiel selbst die Runde streicht (alle Simulationen außer iRacing) */
export const GESTRICHEN = "Vom Spiel gestrichen";
const GESTRICHEN_S = 0.3; // so lange muss „ungültig“ dastehen
const LINIE_S = 1; // direkt nach der Linie steht oft noch das Urteil über die vorige Runde
const MAX_LUECKE = 1.0; // Sekunden ohne Daten → Runde ungültig
const MIN_RUNDE = 10; // kürzere „Runden“ sind Messfehler

const mische = (x: number | null, y: number | null, f: number) => (x == null || y == null ? (y ?? x ?? 0) : x + (y - x) * f);

/** Winkel zwischen zwei Richtungen mischen (über den kürzeren Weg, z. B. 350° → 10°) */
export function winkelMischen(x: number | null, y: number | null, f: number): number {
  if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) return y ?? x ?? Number.NaN;
  let d = (y - x) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return x + d * f;
}

function punkt(p: Probe, a: number, t: number): Punkt {
  return { a, t, v: p.tempo ?? 0, g: p.gas ?? 0, b: p.bremse ?? 0, gang: p.gang ?? 0, l: p.lenkung ?? 0, r: p.richtung ?? Number.NaN };
}

function zwischen(p: Probe, q: Probe, f: number, a: number, t: number): Punkt {
  return { a, t, v: mische(p.tempo, q.tempo, f), g: mische(p.gas, q.gas, f), b: mische(p.bremse, q.bremse, f), gang: f < 0.5 ? (p.gang ?? 0) : (q.gang ?? 0), l: mische(p.lenkung, q.lenkung, f), r: winkelMischen(p.richtung, q.richtung, f) };
}

export class Rundenzaehler {
  readonly runden: Runde[] = [];
  private aktuell: Laufend | null = null;
  private vorher: Probe | null = null;
  private letzte: Probe | null = null;
  private readonly max: number;
  private readonly ausflug = new AusflugErkennung<Laufend | null>();
  /** seit dem letzten Rundenabbruch in der Box gewesen (Outlap: die erste Linie danach beginnt die erste Runde) */
  private boxOhneRunde = false;
  /** Runden seit der Boxengasse (≈ Reifenalter); null = unbekannt (App erst unterwegs gestartet) */
  private seitBox: number | null = null;
  /** Eine schon gemeldete Runde wurde nachträglich ungültig (X kam erst nach der Ziellinie) */
  nachtraeglich: ((r: Runde) => void) | null = null;
  /** Über die Linie, ohne dass eine Runde lief (Sitzungsbeginn, nach der Garage): ausBox = es war die Outlap */
  ersteLinie: ((ausBox: boolean) => void) | null = null;

  constructor(max = 300) {
    this.max = max;
  }

  zuruecksetzen() {
    this.runden.length = 0;
    this.aktuell = null;
    this.vorher = null;
    this.letzte = null;
    this.boxOhneRunde = false;
    this.seitBox = null;
    this.ausflug.zuruecksetzen();
  }

  /** Ausflug oder Vorfallpunkte der Runde zuordnen, in der sie passiert sind – auch nachträglich */
  private markieren(lauf: Laufend, w: AusflugWertung<Laufend | null>) {
    const r = lauf.fertig, grund = wertungsGrund(w);
    if (w.neu) lauf.vorfaelle.push(w.stelle); // die fertige Runde hat dieselbe Liste
    if (!r) {
      lauf.abseits ??= grund;
      return;
    }
    if (!r.gueltig) {
      r.sperre ??= grund;
      return;
    }
    r.gueltig = false;
    r.grund = grund;
    r.sperre = grund;
    this.nachtraeglich?.(r);
  }

  /** Das Spiel sagt selbst, ob die Runde zählt. Steht das Urteil schon kurz nach der Linie da, kam es aus der Runde davor
   *  (letzte Kurve abgekürzt) – dann ohne Ort. Boxenrunden haben ihren eigenen Grund */
  private urteil(l: Laufend, p: Probe, amEnde = false) {
    if (p.rundeGueltig !== false || l.inBox || l.ausBox) { if (!l.strich?.fest) l.strich = undefined; return; }
    const t = (p.zeit ?? l.start) - l.start;
    l.strich ??= { seit: t, a: t <= LINIE_S ? null : p.anteil, neben: p.lage === 0, fest: false };
    const s = l.strich;
    if (p.lage === 0) s.neben = true;
    if (s.fest || t < LINIE_S || (!amEnde && t - s.seit < GESTRICHEN_S)) return;
    s.fest = true;
    l.abseits ??= GESTRICHEN;
    l.vorfaelle.push({ a: s.a, x: 0, art: s.neben ? "neben" : null, spiel: true });
  }

  /** Letzter Messpunkt (für die Live-Ansicht) */
  get jetzt(): Probe | null {
    return this.letzte;
  }

  /** Laufende Runde: Nummer, Sekunden seit Rundenbeginn, Punkte */
  get laufend(): { nr: number; t: number; a: number; punkte: Punkt[]; grund: string | null; /** zählt nicht: neben der Strecke, X oder vom Spiel gestrichen */ abseits: string | null; vorfaelle: VorfallStelle[]; bedingungen?: Bedingungen } | null {
    const l = this.aktuell;
    const p = this.letzte;
    if (!l || !p || p.zeit == null || p.anteil == null) return null;
    return { nr: l.nr, t: p.zeit - l.start, a: p.anteil, punkte: l.punkte, grund: l.grund, abseits: l.abseits, vorfaelle: l.vorfaelle, ...(l.bedingungen ? { bedingungen: l.bedingungen } : {}) };
  }

  /** Beste gültige Runde */
  get beste(): Runde | null {
    let b: Runde | null = null;
    for (const r of this.runden) if (r.gueltig && (!b || r.zeit < b.zeit)) b = r;
    return b;
  }

  /** Nimmt einen Messpunkt auf; liefert die gerade beendete Runde oder null */
  aufnehmen(p: Probe): Runde | null {
    if (p.zeit == null || p.anteil == null || !Number.isFinite(p.zeit) || !Number.isFinite(p.anteil)) return null;
    if (p.anteil < 0 || p.anteil > 1.0001) return null;
    this.letzte = p;
    const q = this.vorher;
    this.vorher = p;
    if (!q || q.zeit == null || q.anteil == null) return null;

    const dt = p.zeit - q.zeit;
    if (dt < -0.001) {
      // Zeit läuft rückwärts (Wiederholung, neue Sitzung): laufende Runde verwerfen
      this.aktuell = null;
      this.seitBox = null;
      this.ausflug.zuruecksetzen();
      return null;
    }
    if (dt <= 0) return null;
    // Auto nicht mehr auf der Strecke (Garage, Zurücksetzen in die Box, Abschleppen): die laufende Runde ist vorbei,
    // ohne gemeldet zu werden – sonst wird die nächste Outlap als „Runde zählt nicht“ angesagt (Fund 29.11.)
    if (p.lage === -1) {
      this.aktuell = null;
      this.seitBox = null;
      this.ausflug.abbrechen();
      return null;
    }
    if (p.inBox) this.seitBox = 0;
    const l = this.aktuell;
    if (!l && p.inBox) this.boxOhneRunde = true;
    if (l && dt > MAX_LUECKE) l.grund ??= "Datenlücke";
    // Neben der Strecke / Vorfallpunkte – nur, was auch iRacing wertet (ausflug.ts, Fund 29.11. Monza)
    const w = this.ausflug.aufnehmen(p.zeit, p.lage, p.vorfaelle, l, p.anteil, vorfallArt(p.vorfallLog));
    if (w?.marke) {
      // Entscheidet das Spiel selbst, ob die Runde zählt, streicht die App sie nicht – die Stelle bleibt nur gemerkt
      if (p.rundeGueltig == null) this.markieren(w.marke, w);
      else if (w.neu && w.stelle.x > 0) w.marke.vorfaelle.push(w.stelle);
    }

    const ueberLinie = q.anteil > 0.9 && p.anteil < 0.1;
    if (!ueberLinie) {
      if (!l) return null;
      if (q.anteil < 0.1 && p.anteil > 0.9) l.grund ??= "Rückwärts über die Linie";
      else if (p.anteil < q.anteil - 0.02) l.grund ??= "Zurückgesetzt";
      if (p.inBox) {
        l.inBox = true;
        l.grund ??= "Boxengasse";
      }
      if (p.aufStrecke === false) l.grund ??= "Nicht auf der Strecke";
      this.urteil(l, p);
      // Randsteine / neben der Strecke: zusammenhängende Abschnitte merken (kurze Lücken bis 15 m gehören dazu)
      const belag = belagUnter(p.untergrund, p.randsteinRaeder);
      if (belag && p.anteil >= q.anteil) flaecheAnhaengen(l.flaechen, belag, q.anteil, p.anteil);
      if (p.sprit != null && q.sprit != null && p.sprit > q.sprit + 0.3) l.nachgetankt = true;
      wetterPunktDazu(l.wetter, p.anteil, p.regen, p.naesse);
      const letzter = l.punkte[l.punkte.length - 1];
      if (!letzter || p.anteil > letzter.a) {
        l.punkte.push(punkt(p, p.anteil, p.zeit - l.start));
        l.roh.push(rohBewegung(p));
        const fw = rohAusProbe(p, p.zeit - l.start);
        if (fw) l.fahrwerk.push(fw);
      }
      return null;
    }

    // Ziellinie: genauen Zeitpunkt zwischen q und p berechnen
    // (nie durch null: steht q genau auf 1 und p genau auf 0, war die Linie bei q – Fund 31.12., die Rundenzeit wurde „NaN“)
    const vorDerLinie = Math.max(0, 1 - q.anteil), strecke = vorDerLinie + p.anteil;
    const f = strecke > 0 ? vorDerLinie / strecke : 0;
    const tLinie = q.zeit + f * dt;
    const spritLinie = q.sprit != null && p.sprit != null ? mische(q.sprit, p.sprit, f) : (p.sprit ?? q.sprit);

    let fertig: Runde | null = null;
    if (l) {
      const zeit = tLinie - l.start;
      this.urteil(l, q, true); // auf den letzten Metern gestrichen
      l.punkte.push(zwischen(q, p, f, 1, zeit));
      l.roh.push(rohMischen(rohBewegung(q), rohBewegung(p), f));
      bewegungEintragen(l.punkte, l.roh);
      const quer = querneigungRechnen(l.punkte, l.roh), bedingungen = bedingungenPruefen({ ...l.bedingungen, verlauf: l.wetter }), fahrwerk = fahrwerkRechnen(l.fahrwerk);
      l.roh = [];
      l.fahrwerk = [];
      if (p.inBox || q.inBox) {
        l.inBox = true;
        l.grund ??= "Boxengasse";
      }
      // Fund 28.11.: Runden neben der Strecke oder mit neuen X zählen nicht (wie in iRacing) – und sind keine Referenz
      const sperrGrund = l.abseits;
      const gueltig = l.grund == null && zeit >= MIN_RUNDE && !sperrGrund;
      const sprit = !l.nachgetankt && l.spritStart != null && spritLinie != null && l.spritStart - spritLinie >= 0 ? l.spritStart - spritLinie : null;
      fertig = { nr: l.nr, zeit, gueltig, grund: l.grund ?? (zeit < MIN_RUNDE ? "Zu kurz" : sperrGrund), sprit, spritEnde: spritLinie, inBox: l.inBox, punkte: l.punkte,
        sperre: gueltig ? null : (l.grund ?? sperrGrund ?? "Ungültig"), vorfaelle: l.vorfaelle, ausBox: l.ausBox, flaechen: l.flaechen,
        ...(bedingungen ? { bedingungen } : {}), ...(quer ? { quer } : {}), ...(fahrwerk ? { fahrwerk } : {}) };
      l.fertig = fertig;
      this.runden.push(fertig);
      // Speicher begrenzen: alte Runden verlieren ihre Punkte (Zeit und Sprit bleiben), die beste behält sie
      if (this.runden.length > this.max) {
        const beste = this.beste;
        for (const r of this.runden.slice(0, this.runden.length - this.max)) if (r !== beste) r.punkte = [];
      }
    }
    // Rundennummer wie in iRacing; zählt iRacing einen Messpunkt später hoch, trotzdem fortlaufend
    const nr = p.runde != null && (!l || p.runde > l.nr) ? p.runde : l ? l.nr + 1 : (p.runde ?? 1);
    // Outlap: Linie in der Boxengasse, oder erste Linie, nachdem das Auto ohne laufende Runde in der Box stand
    const ausBox = !!p.inBox || (!l && this.boxOhneRunde);
    // Reifenalter: jede Linie außerhalb der Boxengasse ist eine Runde mehr auf diesen Reifen (Wunsch 07.12.: faire Vergleiche)
    if (this.seitBox != null && !p.inBox) this.seitBox++;
    const bedingungen = bedingungenPruefen({ sprit: spritLinie, streckeTemp: p.streckeTemp, luftTemp: p.luftTemp, reifenRunden: this.seitBox,
      sonne: [p.sonneHoehe, p.sonneRichtung], himmel: p.himmel, naesse: p.naesse });
    this.aktuell = {
      nr,
      start: tLinie,
      punkte: [zwischen(q, p, f, 0, 0), punkt(p, p.anteil, p.zeit - tLinie)],
      roh: [rohMischen(rohBewegung(q), rohBewegung(p), f), rohBewegung(p)],
      fahrwerk: [],
      grund: p.inBox ? "Boxengasse" : dt > MAX_LUECKE ? "Datenlücke" : null, // Lücke über der Linie: der Rundenbeginn ist nur geschätzt
      spritStart: spritLinie,
      nachgetankt: false,
      inBox: !!p.inBox,
      ausBox: !!p.inBox,
      abseits: null,
      vorfaelle: [],
      flaechen: [],
      bedingungen,
      wetter: [],
    };
    wetterPunktDazu(this.aktuell.wetter, 0, p.regen, p.naesse);
    if (!l) this.ersteLinie?.(ausBox);
    this.boxOhneRunde = false;
    return fertig;
  }
}
