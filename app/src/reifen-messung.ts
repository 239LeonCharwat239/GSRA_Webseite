// Reifen messen (24.12.): Welche Reifen waren drauf, wie abgefahren waren sie, wann kamen neue?
//
// Nachgemessen an einer echten Fahrt (Interlagos, 24.12., mit Reifenwechsel): iRacing frischt das Profil genau in dem Moment auf,
// in dem das Auto in der Box steht. Die gefahrene Strecke eines Reifens springt beim Wechsel auf 0 – das Profil bleibt danach aber
// bis zum nächsten Halt auf dem Wert der ALTEN Reifen stehen. Ohne diese Klasse hätte der Renningenieur nach dem Stopp das Profil
// der abgenommenen Reifen genannt. Telemetrie-Dateien enthalten zusätzlich Temperatur und Druck während der Fahrt.
// Reine Rechnung ohne Oberfläche, damit auch der Datei-Leser im Hintergrund sie benutzen kann.
import type { Probe, Zustand } from "./typen.ts";

/** vier Räder: vorne links, vorne rechts, hinten links, hinten rechts; null = unbekannt */
export type Vier = Array<number | null>;
export const RAD_NAMEN = ["vorne links", "vorne rechts", "hinten links", "hinten rechts"] as const;
export const leer4 = (): Vier => [null, null, null, null];
export const da = (x: number | null | undefined): x is number => x != null && Number.isFinite(x);

/** Was iRacing über die vier Reifen meldet: Profil (1 = neu), gefahrene Meter, Temperatur je Rad links/Mitte/rechts (°C), Druck (kPa) */
export type Reifenstand = { rest: Vier; meter: Vier; zonen: Vier; druck: Vier };
/** Stand der gefahrenen Reifen beim Halt; start = Profil beim Losfahren, runden = so viele Runden lagen dazwischen */
export type ReifenMessung = { stand: Reifenstand; start: Vier; runden: number };
/** Reifen einer Runde aus einer Telemetrie-Datei: Profil am Ende, Temperatur und Druck im Mittel. live = der Wert hat sich
 *  während der Fahrt bewegt – sonst ist es der Stand vom letzten Halt */
export type RundenReifen = { rest: Vier; zonen: Vier; druck: Vier; live: { rest: boolean; temp: boolean; druck: boolean } };

/** Was der Wächter je Messpunkt und je Stand des Autos braucht */
export type WaechterProbe = Pick<Probe, "runde" | "lage" | "aufStrecke" | "inBox" | "tempo"> & { boxHaken?: number | null };
export type WaechterWerte = Pick<Zustand, "reifenRest" | "reifenMeter" | "reifenTempZonen" | "reifenDruck" | "boxArbeit" | "reifenLive">;

const standAus = (z: WaechterWerte): Reifenstand => ({
  rest: leer4().map((_, i) => z.reifenRest?.[i] ?? null), meter: leer4().map((_, i) => z.reifenMeter?.[i] ?? null),
  zonen: Array.from({ length: 12 }, (_, i) => z.reifenTempZonen?.[i] ?? null), druck: leer4().map((_, i) => z.reifenDruck?.[i] ?? null),
});
const kopie = (s: Reifenstand): Reifenstand => ({ rest: [...s.rest], meter: [...s.meter], zonen: [...s.zonen], druck: [...s.druck] });
/** volles Profil und (falls bekannt) noch keine Strecke */
const istNeu = (s: Reifenstand, i: number) => da(s.rest[i]) && s.rest[i]! >= 0.9995 && (!da(s.meter[i]) || s.meter[i]! < 300);
const keins = () => [false, false, false, false];

/** Sieht bei den Boxenstopps zu. Bekommt jeden Messpunkt (fahren) und viermal je Sekunde den Zustand des Autos (werte).
 *  Gemessen ist, was sich beim Halt ändert; gewechselt ist ein Rad, dessen gefahrene Strecke wieder bei null anfängt – ohne diese
 *  Angabe: was beim Anhalten bestellt war. Durchfahren ohne Halt ändert nichts. */
export class ReifenWaechter {
  /** laufende Nummer des Reifensatzes, steigt mit jedem Wechsel */
  satz = 0;
  /** je Rad: Das gemeldete Profil gehört noch zum abgenommenen Reifen */
  veraltet: boolean[] = keins();
  private messungen = new Map<number, ReifenMessung>();
  /** Werte kommen laufend (alle Simulationen außer iRacing): Dann ist nie etwas veraltet, gewechselt ist ein Rad mit mehr Profil */
  private live = false;
  private stand: Reifenstand | null = null;
  private alt: Reifenstand | null = null;
  private getauscht = keins();
  private start: Vier = leer4();
  private box = false;
  private steht = false;
  private garage = false;
  private haken: number | null = null;
  private bestellt: number | null = null;
  private runden = 0;
  private runde: number | null = null;

  zuruecksetzen() {
    this.satz++; // Runden von vorher gehören nie zu diesem Satz
    this.messungen.clear();
    this.stand = this.alt = null;
    this.veraltet = keins();
    this.getauscht = keins();
    this.start = leer4();
    this.box = this.steht = this.garage = this.live = false;
    this.haken = this.bestellt = this.runde = null;
    this.runden = 0;
  }

  /** Messung eines Satzes; für den laufenden Satz auch schon, während das Auto in der Box steht */
  messung(satz = this.satz): ReifenMessung | null {
    return this.messungen.get(satz) ?? null;
  }

  fahren(p: WaechterProbe): void {
    const garage = p.lage === -1 || p.aufStrecke === false, box = garage || !!p.inBox;
    if (p.runde != null) {
      if (this.runde != null && p.runde === this.runde + 1 && !garage) this.runden++;
      this.runde = p.runde;
    }
    if (box && !this.box) {
      this.box = true;
      this.steht = this.garage = false;
      this.bestellt = null;
      this.getauscht = keins();
      this.alt = null;
    }
    if (this.box) {
      if (garage) this.garage = true;
      if ((p.tempo ?? 99) < 0.5) {
        this.steht = true;
        if (this.bestellt == null && p.boxHaken != null) this.bestellt = p.boxHaken & 15; // Stand beim Anhalten: das wird gemacht
      }
      if (!box) this.ausfahrt();
    }
    this.haken = p.boxHaken ?? this.haken;
  }

  werte(z: WaechterWerte | null | undefined): void {
    if (!z || !z.reifenRest?.some(da)) return;
    const neu = standAus(z), v = this.stand;
    this.stand = neu;
    if (z.reifenLive) {
      this.live = true;
      if (v && this.box) for (let i = 0; i < 4; i++) if (da(neu.rest[i]) && da(v.rest[i]) && neu.rest[i]! > v.rest[i]! + 0.01) this.getauscht[i] = true;
      return;
    }
    if (z.boxArbeit && this.box) {
      this.steht = true;
      this.bestellt ??= this.haken != null ? this.haken & 15 : null;
    }
    if (!v) return;
    const alt = this.alt ?? { rest: leer4(), meter: leer4(), zonen: Array<number | null>(12).fill(null), druck: leer4() };
    for (let i = 0; i < 4; i++) if (this.box && da(neu.meter[i]) && da(v.meter[i]) && neu.meter[i]! < v.meter[i]! - 50) this.getauscht[i] = true;
    // iRacing misst alle vier auf einmal: Hat sich einer geändert, gelten alle – auch der, der zufällig so weit ist wie beim Halt davor
    if (!neu.rest.some((r, i) => da(r) && r > 0 && !(da(v.rest[i]) && Math.abs(r - v.rest[i]!) <= 1e-5))) return;
    let gemessen = false;
    for (let i = 0; i < 4; i++) {
      const r = neu.rest[i];
      if (!da(r) || r <= 0) continue;
      this.veraltet[i] = false;
      if (istNeu(neu, i) || this.getauscht[i]) continue; // nicht frisch: das sind die gefahrenen Reifen
      gemessen = true;
      alt.rest[i] = r;
      alt.meter[i] = neu.meter[i];
      alt.druck[i] = neu.druck[i];
      for (let k = 0; k < 3; k++) alt.zonen[i * 3 + k] = neu.zonen[i * 3 + k];
    }
    if (!gemessen) return;
    this.alt = alt;
    this.messungen.set(this.satz, { stand: kopie(alt), start: [...this.start], runden: this.runden });
  }

  /** Aus der Box auf die Strecke: neuer Satz, sobald ein Rad gewechselt wurde (oder es niemand sicher sagen kann) */
  private ausfahrt(): void {
    this.box = false;
    if (this.live) {
      if (this.getauscht.some(Boolean)) { this.satz++; this.runden = 0; }
      return;
    }
    const s = this.stand, halt = this.steht || this.garage;
    const neu = leer4().map((_, i) => {
      if (!halt) return false; // nur durchgefahren
      if (this.getauscht[i] || this.garage || (s && istNeu(s, i))) return true; // in der Garage kommen frische Reifen drauf
      if (s && da(s.meter[i])) return false; // Strecke bekannt und nicht zurückgesetzt: derselbe Reifen
      return this.bestellt != null ? (this.bestellt & (1 << i)) !== 0 : null;
    });
    if (neu.every((x) => x === false)) return;
    this.start = neu.map((x, i) => (x === false ? this.alt?.rest[i] ?? null : 1));
    this.veraltet = neu.map((x, i) => x !== false && s != null && da(s.rest[i]) && s.rest[i]! < 0.9995);
    this.satz++;
    this.runden = 0;
    this.alt = null;
  }
}

/** Zustand ohne die Werte abgenommener Reifen (iRacing zeigt sie bis zum nächsten Halt weiter) */
export function ohneAlteReifen(z: Zustand, veraltet: readonly boolean[]): Zustand {
  if (!veraltet.some(Boolean)) return z;
  const weg = (l: Array<number | null> | undefined, je: number) => (l ?? []).map((x, i) => (veraltet[Math.floor(i / je)] ? null : x));
  return { ...z, reifenRest: weg(z.reifenRest, 1), reifenTemp: weg(z.reifenTemp, 1), ...(z.reifenTempZonen ? { reifenTempZonen: weg(z.reifenTempZonen, 3) } : {}), reifenNeu: [...veraltet] };
}

/** Profil, das eine Runde kostet (Anteil, 0,016 = 1,6 %), je Rad: am sichersten aus Rest und gefahrener Strecke des Reifens */
export function profilJeRunde(m: ReifenMessung, laengeM: number | null): Vier {
  return m.stand.rest.map((r, i) => {
    if (!da(r) || r >= 1) return null;
    const meter = m.stand.meter[i], vorher = m.start[i];
    if (da(meter) && laengeM && laengeM > 200 && meter > laengeM * 1.5) return (1 - r) / (meter / laengeM);
    return da(vorher) && vorher > r && m.runden >= 2 ? (vorher - r) / m.runden : null;
  });
}

/** Laufend gemeldete Reifenwerte als Zeile für den ReifenSammler. Kennt die Simulation nur eine Temperatur je Reifen, steht sie an
 *  allen drei Stellen – die Anzeige macht daraus wieder eine. Der Druck steht an beiden Stellen (warm und kalt): Bewegt er sich in
 *  der Runde kaum, nähme der Sammler sonst den kalten, den es hier nicht gibt */
export function reifenZeile(z: Pick<Zustand, "reifenRest" | "reifenTemp" | "reifenTempZonen" | "reifenDruck">): Array<number | null> {
  const drei = (l: Array<number | null> | undefined) => Array.from({ length: 12 }, (_, i) => l?.[Math.floor(i / 3)] ?? null), leer = (n: number) => Array<number | null>(n).fill(null);
  const druck = leer4().map((_, i) => z.reifenDruck?.[i] ?? null);
  return [...drei(z.reifenRest), ...(z.reifenTempZonen?.length === 12 ? z.reifenTempZonen : drei(z.reifenTemp)), ...leer(12), ...druck, ...druck];
}
/** Runde aus laufenden Werten: Was da ist, ist während der Fahrt gemessen – auch wenn es sich kaum bewegt hat */
export function reifenLaufend(s: ReifenSammler): RundenReifen | undefined {
  const r = s.fertig();
  return r && { ...r, live: { rest: r.rest.some(da), temp: r.zonen.some(da), druck: r.druck.some(da) } };
}

/** Sammelt die Reifenwerte einer Runde aus einer Telemetrie-Datei: je Aufruf 12 × Profil, 12 × Temperatur (links/Mitte/rechts je
 *  Rad), 12 × Kerntemperatur, 4 × Druck, 4 × Kaltdruck; null = steht nicht in der Datei */
export class ReifenSammler {
  private n = 0;
  private summe = new Float64Array(44);
  private anzahl = new Uint32Array(44);
  private klein = new Float64Array(44).fill(Infinity);
  private gross = new Float64Array(44).fill(-Infinity);
  private zuletzt: Array<number | null> = [];

  dazu(w: Array<number | null>): void {
    this.n++;
    this.zuletzt = w;
    w.forEach((x, i) => {
      if (!da(x)) return;
      this.summe[i] += x;
      this.anzahl[i]++;
      this.klein[i] = Math.min(this.klein[i], x);
      this.gross[i] = Math.max(this.gross[i], x);
    });
  }

  fertig(): RundenReifen | undefined {
    if (this.n < 5) return undefined;
    const bewegt = (von: number, bis: number, ab: number) => { for (let i = von; i < bis; i++) if (this.gross[i] - this.klein[i] > ab) return true; return false; };
    const mittel = (i: number, von: number, bis: number): number | null => { const m = this.anzahl[i] ? this.summe[i] / this.anzahl[i] : NaN; return m >= von && m <= bis ? Math.round(m * 10) / 10 : null; };
    const rest = leer4().map((_, i) => { const l = [0, 1, 2].map((k) => this.zuletzt[i * 3 + k]).filter((x): x is number => da(x) && x > 0 && x <= 1); return l.length ? Math.round(Math.min(...l) * 1e5) / 1e5 : null; });
    // Lauffläche, wenn sie sich bewegt, sonst der Kern
    const flaeche = bewegt(12, 24, 1), kern = bewegt(24, 36, 0.5), ab = !flaeche && (kern || this.anzahl[24] > 0) ? 24 : 12;
    const warm = bewegt(36, 40, 0.5), d = warm ? 36 : 40;
    const aus: RundenReifen = {
      rest, zonen: Array.from({ length: 12 }, (_, i) => mittel(ab + i, 1, 300)), druck: leer4().map((_, i) => mittel(d + i, 20, 1000)),
      live: { rest: bewegt(0, 12, 1e-5), temp: flaeche || kern, druck: warm },
    };
    return [...aus.rest, ...aus.zonen, ...aus.druck].some(da) ? aus : undefined;
  }
}
