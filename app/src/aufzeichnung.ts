// Sitzung aufzeichnen und abspielen (Wunsch 29.11.): Die App zeichnet jede echte Sitzung kompakt auf – alle Messpunkte
// (60 pro Sekunde), den Stand des Feldes (zweimal pro Sekunde) und die Sitzungsinfo. Die Datei („.gsra“) lässt sich
// auf jedem Rechner wieder abspielen: in der App wie eine echte Sitzung (Renningenieur, Spotter, Strategie …) und am
// Laptop mit dem Prüfwerkzeug (werkzeuge/aufzeichnung-pruefen.ts). So lassen sich Fehler aus echten Rennen nachstellen,
// ohne erneut zu fahren.
//
// Format: gzip( "GSRA" | Länge des Kopfes (4 Byte) | Kopf als JSON | Spalten als Float32/Float64 hintereinander )
// Seit Fassung 2 (24.12.) liegt jede Spalte geordnet (ordnen.ts) – die Datei ist dadurch etwa halb so groß.
// Nur auf dem PC; die Datei enthält die Namen der Fahrer der Sitzung (Sitzungsinfo) – nicht öffentlich teilen.
import { ordnen, zurueckordnen } from "./ordnen.ts";
import type { Feld, Probe, Sitzung } from "./typen.ts";

export const FORMAT = "gsra-aufzeichnung";
export const VERSION = 2;
/** höchstens so viele Messpunkte (60 Hz × 2,5 h) – danach endet die Aufzeichnung (Speicher schonen) */
export const MAX_PROBEN = 60 * 60 * 150;
const FELD_ABSTAND = 0.5; // s zwischen zwei gespeicherten Feld-Ständen
const AUTOS = 64; // mindestens so viele Plätze; seit Dezember 2026 liefert iRacing auch mehr
const MAX_AUTOS = 256;

type Spalte = { name: string; typ: "f32" | "f64"; lesen: (p: Probe) => number | null | undefined; schreiben: (p: Probe, x: number | null) => void };
const bool = (x: boolean | null | undefined) => (x == null ? null : x ? 1 : 0);
const ganz = (x: number | null) => (x == null ? null : Math.round(x));
/** Fahrwerk: feiner als 0,03 mm bzw. 0,12 mm/s ist nur Rauschen, würde die Datei aber fast verdoppeln */
const stufen = (x: number | null | undefined, jeEins: number) => (x == null ? null : Math.round(x * jeEins) / jeEins);
const FEIN_WEG = 2 ** 15, FEIN_TEMPO = 2 ** 13;
/** Alle Werte eines Messpunkts als Spalten (neue Werte hinten anfügen – ältere Dateien bleiben lesbar) */
const SPALTEN: Spalte[] = [
  { name: "tick", typ: "f64", lesen: (p) => p.tick, schreiben: (p, x) => { p.tick = x ?? 0; } },
  { name: "zeit", typ: "f64", lesen: (p) => p.zeit, schreiben: (p, x) => { p.zeit = x; } },
  { name: "runde", typ: "f32", lesen: (p) => p.runde, schreiben: (p, x) => { p.runde = ganz(x); } },
  { name: "anteil", typ: "f64", lesen: (p) => p.anteil, schreiben: (p, x) => { p.anteil = x; } },
  { name: "meter", typ: "f32", lesen: (p) => p.meter, schreiben: (p, x) => { p.meter = x; } },
  { name: "tempo", typ: "f32", lesen: (p) => p.tempo, schreiben: (p, x) => { p.tempo = x; } },
  { name: "drehzahl", typ: "f32", lesen: (p) => p.drehzahl, schreiben: (p, x) => { p.drehzahl = x; } },
  { name: "gang", typ: "f32", lesen: (p) => p.gang, schreiben: (p, x) => { p.gang = ganz(x); } },
  { name: "gas", typ: "f32", lesen: (p) => p.gas, schreiben: (p, x) => { p.gas = x; } },
  { name: "bremse", typ: "f32", lesen: (p) => p.bremse, schreiben: (p, x) => { p.bremse = x; } },
  { name: "lenkung", typ: "f32", lesen: (p) => p.lenkung, schreiben: (p, x) => { p.lenkung = x; } },
  { name: "sprit", typ: "f32", lesen: (p) => p.sprit, schreiben: (p, x) => { p.sprit = x; } },
  { name: "rundenzeit", typ: "f32", lesen: (p) => p.rundenzeit, schreiben: (p, x) => { p.rundenzeit = x; } },
  { name: "letzteRunde", typ: "f32", lesen: (p) => p.letzteRunde, schreiben: (p, x) => { p.letzteRunde = x; } },
  { name: "besteRunde", typ: "f32", lesen: (p) => p.besteRunde, schreiben: (p, x) => { p.besteRunde = x; } },
  { name: "aufStrecke", typ: "f32", lesen: (p) => bool(p.aufStrecke), schreiben: (p, x) => { p.aufStrecke = x == null ? null : x !== 0; } },
  { name: "inBox", typ: "f32", lesen: (p) => bool(p.inBox), schreiben: (p, x) => { p.inBox = x == null ? null : x !== 0; } },
  { name: "richtung", typ: "f32", lesen: (p) => p.richtung, schreiben: (p, x) => { p.richtung = x; } },
  { name: "seite", typ: "f32", lesen: (p) => p.seite, schreiben: (p, x) => { p.seite = ganz(x); } },
  { name: "reparatur", typ: "f32", lesen: (p) => p.reparatur, schreiben: (p, x) => { p.reparatur = x; } },
  { name: "reparaturOptional", typ: "f32", lesen: (p) => p.reparaturOptional, schreiben: (p, x) => { p.reparaturOptional = x; } },
  { name: "querBeschl", typ: "f32", lesen: (p) => p.querBeschl, schreiben: (p, x) => { p.querBeschl = x; } },
  { name: "laengsBeschl", typ: "f32", lesen: (p) => p.laengsBeschl, schreiben: (p, x) => { p.laengsBeschl = x; } },
  { name: "vorfaelle", typ: "f32", lesen: (p) => p.vorfaelle, schreiben: (p, x) => { p.vorfaelle = ganz(x); } },
  { name: "lage", typ: "f32", lesen: (p) => p.lage, schreiben: (p, x) => { p.lage = ganz(x); } },
  { name: "flaggen", typ: "f64", lesen: (p) => p.flaggen, schreiben: (p, x) => { p.flaggen = ganz(x); } },
  { name: "motorWarnung", typ: "f32", lesen: (p) => p.motorWarnung, schreiben: (p, x) => { p.motorWarnung = ganz(x); } },
  { name: "boxHaken", typ: "f32", lesen: (p) => p.boxHaken, schreiben: (p, x) => { p.boxHaken = ganz(x); } },
  { name: "boxSprit", typ: "f32", lesen: (p) => p.boxSprit, schreiben: (p, x) => { p.boxSprit = x; } },
  { name: "fastRepairFrei", typ: "f32", lesen: (p) => p.fastRepairFrei, schreiben: (p, x) => { p.fastRepairFrei = ganz(x); } },
  { name: "restZeit", typ: "f64", lesen: (p) => p.restZeit, schreiben: (p, x) => { p.restZeit = x; } },
  { name: "restRunden", typ: "f32", lesen: (p) => p.restRunden, schreiben: (p, x) => { p.restRunden = ganz(x); } },
  { name: "vorfallLog", typ: "f32", lesen: (p) => p.vorfallLog, schreiben: (p, x) => { p.vorfallLog = ganz(x); } },
  { name: "sitzungStatus", typ: "f32", lesen: (p) => p.sitzungStatus, schreiben: (p, x) => { p.sitzungStatus = ganz(x); } },
  ...[0, 1, 2, 3].map((i): Spalte => ({
    name: `fahrhoehe${i}`, typ: "f32",
    lesen: (p) => stufen(p.fahrhoehe?.[i], FEIN_WEG),
    schreiben: (p, x) => { (p.fahrhoehe ??= [null, null, null, null])[i] = x; },
  })),
  // Wunsch 29.11.: Wetter, Reifenmischung, Kennung der Sitzung (ältere Dateien haben diese Spalten nicht – dann leer)
  { name: "luftTemp", typ: "f32", lesen: (p) => p.luftTemp, schreiben: (p, x) => { p.luftTemp = x; } },
  { name: "streckeTemp", typ: "f32", lesen: (p) => p.streckeTemp, schreiben: (p, x) => { p.streckeTemp = x; } },
  { name: "wind", typ: "f32", lesen: (p) => p.wind, schreiben: (p, x) => { p.wind = x; } },
  { name: "windRichtung", typ: "f32", lesen: (p) => p.windRichtung, schreiben: (p, x) => { p.windRichtung = x; } },
  { name: "feuchte", typ: "f32", lesen: (p) => p.feuchte, schreiben: (p, x) => { p.feuchte = x; } },
  { name: "regen", typ: "f32", lesen: (p) => p.regen, schreiben: (p, x) => { p.regen = x; } },
  { name: "himmel", typ: "f32", lesen: (p) => p.himmel, schreiben: (p, x) => { p.himmel = ganz(x); } },
  { name: "naesse", typ: "f32", lesen: (p) => p.naesse, schreiben: (p, x) => { p.naesse = ganz(x); } },
  { name: "nassErklaert", typ: "f32", lesen: (p) => bool(p.nassErklaert), schreiben: (p, x) => { p.nassErklaert = x == null ? null : x !== 0; } },
  { name: "reifenMischung", typ: "f32", lesen: (p) => p.reifenMischung, schreiben: (p, x) => { p.reifenMischung = ganz(x); } },
  { name: "boxMischung", typ: "f32", lesen: (p) => p.boxMischung, schreiben: (p, x) => { p.boxMischung = ganz(x); } },
  { name: "sitzungId", typ: "f64", lesen: (p) => p.sitzungId, schreiben: (p, x) => { p.sitzungId = ganz(x); } },
  { name: "untergrund", typ: "f32", lesen: (p) => p.untergrund, schreiben: (p, x) => { p.untergrund = ganz(x); } },
  // 21.12.: Bewegung in den Achsen des Autos (Fahrlinie 1:1, Über-/Untersteuern)
  { name: "tempoLaengs", typ: "f32", lesen: (p) => p.tempoLaengs, schreiben: (p, x) => { p.tempoLaengs = x; } },
  { name: "tempoLinks", typ: "f32", lesen: (p) => p.tempoLinks, schreiben: (p, x) => { p.tempoLinks = x; } },
  { name: "tempoHoch", typ: "f32", lesen: (p) => p.tempoHoch, schreiben: (p, x) => { p.tempoHoch = x; } },
  { name: "neigung", typ: "f32", lesen: (p) => p.neigung, schreiben: (p, x) => { p.neigung = x; } },
  // 22.12.: Querneigung der Fahrbahn, Randstein je Rad, Kupplung, ABS, Lenkkraft, Sonne
  { name: "wanken", typ: "f32", lesen: (p) => p.wanken, schreiben: (p, x) => { p.wanken = x; } },
  { name: "drehrate", typ: "f32", lesen: (p) => p.drehrate, schreiben: (p, x) => { p.drehrate = x; } },
  { name: "randsteinRaeder", typ: "f32", lesen: (p) => p.randsteinRaeder, schreiben: (p, x) => { p.randsteinRaeder = ganz(x); } },
  { name: "kupplung", typ: "f32", lesen: (p) => p.kupplung, schreiben: (p, x) => { p.kupplung = x; } },
  { name: "handbremse", typ: "f32", lesen: (p) => p.handbremse, schreiben: (p, x) => { p.handbremse = x; } },
  { name: "absGreift", typ: "f32", lesen: (p) => bool(p.absGreift), schreiben: (p, x) => { p.absGreift = x == null ? null : x !== 0; } },
  { name: "lenkMoment", typ: "f32", lesen: (p) => p.lenkMoment, schreiben: (p, x) => { p.lenkMoment = x; } },
  { name: "hochBeschl", typ: "f32", lesen: (p) => p.hochBeschl, schreiben: (p, x) => { p.hochBeschl = x; } },
  { name: "sonneHoehe", typ: "f32", lesen: (p) => p.sonneHoehe, schreiben: (p, x) => { p.sonneHoehe = x; } },
  { name: "sonneRichtung", typ: "f32", lesen: (p) => p.sonneRichtung, schreiben: (p, x) => { p.sonneRichtung = x; } },
  // Fahrwerk (24.12.); lieferte das Auto nichts, entsteht beim Lesen auch keine leere Liste
  ...(["daempferWeg", "daempferTempo"] as const).flatMap((feld) => [0, 1, 2, 3].map((i): Spalte => ({
    name: `${feld}${i}`, typ: "f32",
    lesen: (p) => stufen(p[feld]?.[i], feld === "daempferWeg" ? FEIN_WEG : FEIN_TEMPO),
    schreiben: (p, x) => { if (x != null || p[feld]) (p[feld] ??= [null, null, null, null])[i] = x; },
  }))),
  // 30.12.: andere Simulationen melden selbst, ob die Runde zählt
  { name: "rundeGueltig", typ: "f32", lesen: (p) => bool(p.rundeGueltig), schreiben: (p, x) => { if (x != null) p.rundeGueltig = x !== 0; } },
];
const FELD_WERTE = ["anteil", "runde", "platz", "inBox", "letzte", "beste", "flaggen", "klassenplatz", "mischung",
  "schaetzZeit", "rueckstand", "gang", "drehzahl", "lenkung", "lage", "belag", "klasse", "besteNr", "fastRepairs", "p2pAn", "p2p", "qualiMischung"] as const;

type Kopf = {
  format: string; version: number; erstellt: string; app: string;
  proben: number; spalten: Array<{ name: string; typ: "f32" | "f64" }>;
  felder: number; feldWerte: string[]; autos: number;
  sitzungen: Array<{ zeit: number | null; sitzung: Sitzung }>;
};

export type Aufnahme = {
  erstellt: string;
  proben: Probe[];
  felder: Feld[];
  sitzungen: Array<{ zeit: number | null; sitzung: Sitzung }>;
};

/** Sammelt Messpunkte in Blöcken (spart Speicher gegenüber einzelnen Objekten) */
class Block {
  private teile: Array<Float32Array | Float64Array> = [];
  private n = 0;
  private readonly typ: "f32" | "f64";
  private readonly groesse: number;
  constructor(typ: "f32" | "f64", groesse = 8192) {
    this.typ = typ;
    this.groesse = groesse;
  }
  push(x: number | null | undefined) {
    const i = this.n % this.groesse;
    if (i === 0) this.teile.push(this.typ === "f64" ? new Float64Array(this.groesse) : new Float32Array(this.groesse));
    this.teile[this.teile.length - 1][i] = x == null || !Number.isFinite(x) ? Number.NaN : x;
    this.n++;
  }
  /** Werte hintereinander, geordnet für kleine Dateien; jeZeile = Werte, die zu einem Zeitpunkt gehören */
  bytes(jeZeile = 1): Uint8Array {
    const breite = this.typ === "f64" ? 8 : 4;
    const aus = new Uint8Array(this.n * breite);
    let pos = 0;
    for (const t of this.teile) {
      const anzahl = Math.min(this.groesse, this.n - pos / breite);
      aus.set(new Uint8Array(t.buffer, 0, anzahl * breite), pos);
      pos += anzahl * breite;
    }
    return ordnen(aus, (jeZeile * breite) / 4);
  }
}

export class Aufzeichner {
  private spalten = SPALTEN.map((s) => new Block(s.typ));
  private feldBloecke = FELD_WERTE.map(() => new Block("f32"));
  private feldKopf = { zeit: new Block("f64"), ich: new Block("f32") };
  private probenAnzahl = 0;
  private feldAnzahl = 0;
  /** Plätze je Feld-Stand – mit dem ersten Stand festgelegt (ein Wechsel mitten in der Sitzung kommt nicht vor) */
  private autos = AUTOS;
  private naechstesFeld = -Infinity;
  private sitzungen: Array<{ zeit: number | null; sitzung: Sitzung }> = [];
  private letzteZeit: number | null = null;
  readonly erstellt = new Date().toISOString();

  get anzahl() { return this.probenAnzahl; }
  get voll() { return this.probenAnzahl >= MAX_PROBEN; }
  /** Dauer in Sekunden (Sitzungszeit) */
  get dauer() { return this.letzteZeit ?? 0; }

  probe(p: Probe) {
    if (this.voll) return;
    SPALTEN.forEach((s, i) => this.spalten[i].push(s.lesen(p)));
    this.probenAnzahl++;
    if (p.zeit != null) this.letzteZeit = p.zeit;
  }

  feld(f: Feld) {
    if (this.voll || f.zeit == null || f.zeit < this.naechstesFeld) return;
    if (!this.feldAnzahl) this.autos = Math.min(MAX_AUTOS, Math.max(AUTOS, f.anteil.length));
    this.naechstesFeld = f.zeit + FELD_ABSTAND;
    this.feldKopf.zeit.push(f.zeit);
    this.feldKopf.ich.push(f.ich);
    FELD_WERTE.forEach((k, i) => {
      const werte = (f as unknown as Record<string, Array<number | null> | undefined>)[k] ?? [];
      for (let a = 0; a < this.autos; a++) this.feldBloecke[i].push(werte[a] ?? null);
    });
    this.feldAnzahl++;
  }

  sitzung(s: Sitzung) {
    const letzte = this.sitzungen.at(-1)?.sitzung;
    if (letzte && JSON.stringify(letzte) === JSON.stringify(s)) return;
    this.sitzungen.push({ zeit: this.letzteZeit, sitzung: s });
    if (this.sitzungen.length > 500) this.sitzungen.splice(1, 1); // Fahrerliste ändert sich oft (X) – Anfang behalten
  }

  /** Fertige Datei (gzip) */
  async datei(app = "GSRA-App"): Promise<Uint8Array> {
    const kopf: Kopf = {
      format: FORMAT, version: VERSION, erstellt: this.erstellt, app,
      proben: this.probenAnzahl, spalten: SPALTEN.map((s) => ({ name: s.name, typ: s.typ })),
      felder: this.feldAnzahl, feldWerte: ["zeit", "ich", ...FELD_WERTE], autos: this.autos,
      sitzungen: this.sitzungen,
    };
    const teile = [
      ...this.spalten.map((b) => b.bytes()),
      this.feldKopf.zeit.bytes(), this.feldKopf.ich.bytes(),
      ...this.feldBloecke.map((b) => b.bytes(this.autos)),
    ];
    return packen(kopf, teile);
  }
}

async function packen(kopf: Kopf, teile: Uint8Array[]): Promise<Uint8Array> {
  const kopfBytes = new TextEncoder().encode(JSON.stringify(kopf));
  const laenge = new Uint8Array(4);
  new DataView(laenge.buffer).setUint32(0, kopfBytes.length, true);
  const roh = new Blob([new TextEncoder().encode("GSRA"), laenge, kopfBytes, ...teile.map((t) => t.slice())]);
  const gz = roh.stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(gz).arrayBuffer());
}

/** Datei lesen (gzip oder ungepackt) und in Messpunkte, Feld-Stände und Sitzungsinfos zurückverwandeln */
export async function lesen(daten: ArrayBuffer | Uint8Array): Promise<Aufnahme> {
  let b = daten instanceof Uint8Array ? daten : new Uint8Array(daten);
  if (b[0] === 0x1f && b[1] === 0x8b) {
    const s = new Blob([b.slice()]).stream().pipeThrough(new DecompressionStream("gzip"));
    b = new Uint8Array(await new Response(s).arrayBuffer());
  }
  if (b.length < 8 || new TextDecoder().decode(b.subarray(0, 4)) !== "GSRA") throw new Error("Keine GSRA-Aufzeichnung.");
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const kopfLaenge = dv.getUint32(4, true);
  if (kopfLaenge > b.length - 8 || kopfLaenge > 50_000_000) throw new Error("Aufzeichnung beschädigt.");
  const kopf = JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + kopfLaenge))) as Kopf;
  if (kopf.format !== FORMAT || kopf.version > VERSION) throw new Error("Diese Aufzeichnung ist von einer neueren App – bitte App aktualisieren.");
  if (![kopf.proben, kopf.felder, kopf.autos].every((x) => Number.isInteger(x) && x >= 0) || kopf.autos > MAX_AUTOS) throw new Error("Aufzeichnung beschädigt.");
  let pos = 8 + kopfLaenge;
  const lies = (typ: "f32" | "f64", n: number, jeZeile = 1) => {
    const breite = typ === "f64" ? 8 : 4;
    if (pos + n * breite > b.length) throw new Error("Aufzeichnung unvollständig.");
    const teil = b.slice(pos, pos + n * breite), kopie = kopf.version >= 2 && n ? zurueckordnen(teil, (jeZeile * breite) / 4) : teil;
    pos += n * breite;
    return typ === "f64" ? new Float64Array(kopie.buffer) : new Float32Array(kopie.buffer);
  };
  const zahl = (x: number) => (Number.isNaN(x) ? null : x);
  // Spalten der Datei den bekannten Werten zuordnen (unbekannte überspringen, fehlende bleiben leer)
  const spalten = kopf.spalten.map((s) => ({ s, werte: lies(s.typ, kopf.proben) }));
  const proben: Probe[] = Array.from({ length: kopf.proben }, () => ({}) as Probe);
  for (const { s, werte } of spalten) {
    const bekannt = SPALTEN.find((x) => x.name === s.name);
    if (!bekannt) continue;
    for (let i = 0; i < kopf.proben; i++) bekannt.schreiben(proben[i], zahl(werte[i]));
  }
  const feldZeit = lies("f64", kopf.felder);
  const feldIch = lies("f32", kopf.felder);
  const feldWerte = kopf.feldWerte.slice(2).map(() => lies("f32", kopf.felder * kopf.autos, kopf.autos));
  const felder: Feld[] = Array.from({ length: kopf.felder }, (_, i) => {
    const f: Record<string, unknown> = { zeit: zahl(feldZeit[i]), ich: zahl(feldIch[i]) };
    kopf.feldWerte.slice(2).forEach((k, j) => {
      f[k] = Array.from(feldWerte[j].subarray(i * kopf.autos, (i + 1) * kopf.autos), zahl);
    });
    return f as unknown as Feld;
  });
  return { erstellt: kopf.erstellt, proben, felder, sitzungen: kopf.sitzungen };
}

/** Spielt eine Aufnahme ab wie eine echte Sitzung (Zeitraffer möglich); ruft am Ende `fertig` */
export class Wiedergabe {
  faktor = 1;
  private timer: ReturnType<typeof setInterval> | null = null;
  private i = 0;
  private f = 0;
  private s = 0;
  private uhr = 0; // Sitzungszeit der Wiedergabe
  aufnahme: Aufnahme | null = null;

  private readonly proben: (liste: Probe[]) => void;
  private readonly feld: (f: Feld) => void;
  private readonly sitzung: (s: Sitzung) => void;
  private readonly fertig: () => void;
  constructor(proben: (liste: Probe[]) => void, feld: (f: Feld) => void, sitzung: (s: Sitzung) => void, fertig: () => void) {
    this.proben = proben;
    this.feld = feld;
    this.sitzung = sitzung;
    this.fertig = fertig;
  }

  get laeuft() { return this.timer != null; }
  /** Fortschritt 0…1 */
  get stand() { return this.aufnahme?.proben.length ? this.i / this.aufnahme.proben.length : 0; }

  start(a: Aufnahme) {
    this.stop(false);
    this.aufnahme = a;
    this.i = this.f = this.s = 0;
    this.uhr = a.proben.find((p) => p.zeit != null)?.zeit ?? 0;
    this.timer = setInterval(() => this.schritt(0.05 * this.faktor), 50);
  }

  /** bis zu dieser Sitzungszeit weiter (für Tests ohne Uhr) */
  schritt(sekunden: number) {
    const a = this.aufnahme;
    if (!a) return;
    this.uhr += sekunden;
    while (this.s < a.sitzungen.length && (a.sitzungen[this.s].zeit ?? -Infinity) <= this.uhr) this.sitzung(a.sitzungen[this.s++].sitzung);
    const liste: Probe[] = [];
    while (this.i < a.proben.length && (a.proben[this.i].zeit ?? -Infinity) <= this.uhr) {
      const p = a.proben[this.i++];
      while (this.f < a.felder.length && (a.felder[this.f].zeit ?? -Infinity) <= (p.zeit ?? -Infinity)) this.feld(a.felder[this.f++]);
      liste.push(p);
      if (liste.length >= 600) { this.proben(liste.splice(0)); }
    }
    if (liste.length) this.proben(liste);
    if (this.i >= a.proben.length) this.stop(true);
  }

  stop(amEnde = false) {
    if (this.timer) clearInterval(this.timer);
    const lief = this.timer != null || amEnde;
    this.timer = null;
    if (lief && amEnde) this.fertig();
  }
}
