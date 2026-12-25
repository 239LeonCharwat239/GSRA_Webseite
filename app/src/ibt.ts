// .ibt-Dateien von iRacing lesen (Wunsch 04.12.: „echte Höhenmeter und Randsteine“).
//
// Mit eingeschalteter Telemetrie-Aufzeichnung (im Auto standardmäßig Alt+L) schreibt iRacing je Sitzung eine .ibt-Datei
// (Dokumente\iRacing\telemetry). Aufbau wie der Live-Speicher (Kopf 112 Byte, Variablen je 144 Byte, Sitzungsinfo als
// YAML), dazu ein Unterkopf (Startdatum, Anzahl Zeilen) und ALLE Datenzeilen hintereinander. Anders als live stehen
// darin GPS-Breite/-Länge und Höhe (Lat, Lon, Alt) – daraus entstehen Höhenprofil und echte Fahrlinie.
//
// Die Datei kommt von außen: jede Position und Länge wird geprüft, nichts wird ausgeführt, Texte werden bereinigt.
import { RASTER } from "./analyse.ts";
import { AusflugErkennung, vorfallArt, type AusflugWertung, type VorfallStelle } from "./ausflug.ts";
import { bewegungEintragen, rohMischen, type RohBewegung } from "./bewegung.ts";
import { lackNormal, nummerLesen } from "./lackierung.ts";
import { querneigungRechnen } from "./querneigung.ts";
import { MAX_WERTE, setupPruefen, type Setup } from "./fahrzeug-setup.ts";
import { fahrwerkRechnen, rohFahrwerk, type Fahrwerk, type RohFahrwerk } from "./fahrwerk.ts";
import { istRegenreifen, wetterPunktDazu, type WetterPunkt } from "./naesse.ts";
import { ReifenSammler, ReifenWaechter, type ReifenMessung, type RundenReifen } from "./reifen-messung.ts";
import { bedingungenPruefen, belagUnter, flaecheAnhaengen, wertungsGrund, type Bedingungen, type Flaeche, type Punkt } from "./runden.ts";

/** Eine laufende Runde; der Ausflug gehört der Runde, in der er begann – auch wenn das X erst nach der Linie kommt */
type Lauf = { start: number; roh: Roh[]; kaputt: boolean; grund: string | null; vorfaelle: VorfallStelle[]; runde: IbtRunde | null; bedingungen?: Bedingungen; wetter: WetterPunkt[]; reifen: ReifenSammler };

const KOPF = 112;
const UNTERKOPF = 32;
const VAR = 144;
export const MAX_IBT_BYTES = 2 * 1024 * 1024 * 1024;
const MAX_RUNDEN = 300;
/** Messpunkte je Runde: alle 60 je Sekunde bis 200 s Rundenzeit (Wunsch 05.12.: Hundertstel) – ab der 61. Runde
 *  einer Datei (Langstrecke) wieder sparsam, damit der Speicher reicht */
const MAX_PUNKTE = 12_000;
const MAX_PUNKTE_VIELE = 2000;
const VIELE_RUNDEN = 60;

export type GeoLinie = { lat: Float64Array; lon: Float64Array; alt: Float32Array };
export type IbtRunde = {
  nr: number;
  zeit: number;
  gueltig: boolean;
  grund: string | null;
  /** jede gewertete Stelle: wo, wie viele X, was */
  vorfaelle: VorfallStelle[];
  /** Beginn der Runde (Uhrzeit, ISO) – aus dem Startdatum der Datei */
  datum: string | null;
  /** Messpunkte wie im Rundenarchiv (höchstens 2.000) */
  punkte: Punkt[];
  flaechen: Flaeche[];
  /** Fahrlinie auf dem Raster (RASTER+1 Punkte); null, wenn GPS fehlt */
  geo: GeoLinie | null;
  /** Sprit, Temperaturen, Runden seit der Box zu Rundenbeginn (Wunsch 07.12.: faire Vergleiche) */
  bedingungen?: Bedingungen;
  /** gemessene Querneigung der Fahrbahn (querneigung.ts) */
  quer?: Float32Array;
  /** Fahrhöhe und Dämpfer, soweit sie in der Datei stehen (fahrwerk.ts) */
  fahrwerk?: Fahrwerk;
  /** Reifen dieser Runde und Nummer des Reifensatzes (reifen-messung.ts) */
  reifen?: RundenReifen;
  satz: number | null;
};
export type IbtDatei = {
  strecke: string | null;
  fahrzeug: string | null;
  /** Länge der Streckenmitte in Metern (aus LapDist, sonst TrackLength) */
  laengeM: number | null;
  kurvenAnzahl: number | null;
  /** Lackierung (geprüft, „Muster,rrggbb,…“) und Startnummer des eigenen Autos – null = unbekannt */
  lack: string | null;
  nummer: string | null;
  datum: string | null;
  mitGps: boolean;
  proben: number;
  /** Setup zu Beginn der Aufzeichnung (iRacing beginnt beim Einsteigen eine neue Datei); null = steht nicht darin */
  setup: Setup | null;
  runden: IbtRunde[];
  /** Profil, Temperatur und Druck beim Halt in der Box, je Reifensatz */
  reifen: Array<[satz: number, messung: ReifenMessung]>;
};

type Var = { typ: number; offset: number };
const GROESSE = [1, 1, 4, 4, 4, 8];

/** Geschützter YAML-Text (iRacing seit Dezember 2026): "…" mit Rückstrich-Zeichen, '…' mit doppeltem Hochkomma */
function yamlText(roh: string): string {
  const s = roh.trim();
  if (s.length >= 2 && s.startsWith("'") && s.endsWith("'")) return s.slice(1, -1).replaceAll("''", "'");
  if (!(s.length >= 2 && s.startsWith('"') && s.endsWith('"'))) return s.replace(/^"+|"+$/g, "");
  return s.slice(1, -1).replace(/\\(?:x([0-9a-f]{2})|u([0-9a-f]{4})|U([0-9a-f]{8})|(.))/gi, (_, a?: string, b?: string, c?: string, d?: string) => {
    if (d != null) return /["\\/]/.test(d) ? d : " ";
    const n = parseInt((a ?? b ?? c)!, 16);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
  });
}
/** Text wie in der Sitzungsinfo: ohne Steuerzeichen, ohne Anführungszeichen außen, höchstens 80 Zeichen */
function sauber(s: string): string | null {
  // eslint-disable-next-line no-control-regex
  const t = yamlText(s).replace(/[\u0000-\u001f\u007f-\u009f]/g, "").slice(0, 80).trim();
  return t || null;
}
function yamlWert(zeilen: string[], schluessel: string): string | null {
  for (const z of zeilen) {
    const t = z.trimStart().replace(/^- /, "");
    if (t.startsWith(`${schluessel}:`)) return sauber(t.slice(schluessel.length + 1));
  }
  return null;
}
/** Sitzungsinfo: gültiges UTF-8 (iRacing seit Dezember 2026), sonst Latin-1 */
function infoText(b: Uint8Array): string {
  const ende = b.indexOf(0);
  const teil = ende >= 0 ? b.subarray(0, ende) : b;
  try { return new TextDecoder("utf-8", { fatal: true }).decode(teil); } catch { return latin1(teil); }
}
function latin1(b: Uint8Array): string {
  const ende = b.indexOf(0);
  const teil = ende >= 0 ? b.subarray(0, ende) : b;
  let s = "";
  for (let i = 0; i < teil.length; i += 8192) s += String.fromCharCode(...teil.subarray(i, i + 8192));
  return s;
}

/** Strecke, Auto, Länge und Kurvenzahl aus der Sitzungsinfo – wie der Live-Leser (sitzung_lesen in Rust) */
export function sitzungAusYaml(yaml: string): { strecke: string | null; fahrzeug: string | null; laengeM: number | null; kurvenAnzahl: number | null; lack: string | null; nummer: string | null } {
  const zeilen = yaml.split(/\r?\n/);
  const strecke = yamlWert(zeilen, "TrackDisplayName");
  let laengeM: number | null = null;
  const l = yamlWert(zeilen, "TrackLength");
  if (l) {
    const [zahl, einheit] = l.split(/\s+/);
    const faktor = einheit === "mi" ? 1609.344 : einheit === "m" ? 1 : !einheit || einheit === "km" ? 1000 : NaN;
    const m = Number(zahl) * faktor;
    if (Number.isFinite(m) && m > 100 && m < 100_000) laengeM = m;
  }
  let fahrzeug: string | null = null, lack: string | null = null, nummer: string | null = null;
  const idx = yamlWert(zeilen, "DriverCarIdx");
  if (idx != null) {
    // eigener Fahrerblock: Auto, Lackierung (CarDesignStr kommt nach CarScreenName) und Startnummer
    let drin = false;
    for (const z of zeilen) {
      const t = z.trimStart();
      if (t.startsWith("- CarIdx:")) {
        if (drin) break;
        drin = t.slice(9).trim() === idx;
        continue;
      }
      if (!drin) continue;
      if (t.startsWith("CarScreenName:")) fahrzeug = sauber(t.slice(14));
      else if (t.startsWith("CarDesignStr:")) lack = lackNormal(sauber(t.slice(13)));
      else if (t.startsWith("CarNumber:")) nummer = nummerLesen(sauber(t.slice(10)));
    }
  }
  const n = Number(yamlWert(zeilen, "TrackNumTurns"));
  return { strecke, fahrzeug, laengeM, kurvenAnzahl: Number.isInteger(n) && n >= 1 && n <= 60 ? n : null, lack, nummer };
}

/** Setup des eigenen Autos (Block „CarSetup“) – wie setup_lesen in Rust. Nie in Aufzeichnungen oder geteilten Vergleichen */
export function setupAusYaml(yaml: string): Setup | null {
  const zeilen = yaml.split(/\r?\n/), ab = zeilen.findIndex((z) => z.trimEnd() === "CarSetup:"), werte: Array<[string, string]> = [];
  if (ab < 0) return null;
  const offen: Array<[tiefe: number, schluessel: string]> = [];
  for (const z of zeilen.slice(ab + 1)) {
    const t = z.trimStart(), tiefe = z.length - t.length, i = t.indexOf(":");
    if (!t) continue;
    if (!tiefe || werte.length >= MAX_WERTE) break;
    while (offen.length && offen[offen.length - 1][0] >= tiefe) offen.pop();
    const schluessel = t.slice(0, i);
    if (i < 1 || !/^[A-Za-z0-9_]{1,40}$/.test(schluessel)) continue;
    const wert = sauber(t.slice(i + 1));
    if (wert == null) offen.push([tiefe, schluessel]);
    else if (offen.length && offen.length < 5) werte.push([[...offen.map((o) => o[1]), schluessel].join("."), wert]);
  }
  return setupPruefen({ name: yamlWert(zeilen, "DriverSetupName"), geaendert: yamlWert(zeilen, "DriverSetupIsModified") === "1", werte });
}

/** Reifenmischungen nach iRacing-Index (DriverInfo › DriverTires) – wie mischungen_lesen in Rust */
export function mischungenAusYaml(yaml: string): Map<number, string> {
  const m = new Map<number, string>();
  let drin = false, index = -1;
  for (const z of yaml.split(/\r?\n/)) {
    const t = z.trimStart();
    if (t.startsWith("DriverTires:")) { drin = true; continue; }
    if (!drin) continue;
    if (t.startsWith("- TireIndex:")) index = Number(t.slice(12));
    else if (t.startsWith("TireCompoundType:")) {
      const name = sauber(t.slice(17));
      if (name && Number.isInteger(index) && index >= 0 && index < 10) m.set(index, name.slice(0, 24));
    } else if (t && !t.startsWith("-")) break;
  }
  return m;
}

type Roh = {
  t: number; a: number; dist: number | null; v: number; g: number; b: number; gang: number; l: number; r: number;
  lat: number | null; lon: number | null; alt: number | null; mat: number | null; lage: number | null; box: boolean; x: number | null; lap: number | null;
  /** Räder auf dem Randstein (Bitfeld wie Probe.randsteinRaeder) */
  raeder: number;
  bew: RohBewegung;
  /** Fahrhöhe und Dämpfer; null, wenn die Datei nichts davon enthält */
  fw: RohFahrwerk | null;
};

/** Liest eine .ibt-Datei; wirft bei kaputten oder fremden Dateien einen verständlichen Fehler */
export function ibtLesen(daten: ArrayBuffer | Uint8Array): IbtDatei {
  const b = daten instanceof Uint8Array ? daten : new Uint8Array(daten);
  if (b.length < KOPF + UNTERKOPF) throw new Error("Die Datei ist zu kurz – keine iRacing-Telemetrie (.ibt).");
  if (b.length > MAX_IBT_BYTES) throw new Error("Die Datei ist zu groß.");
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const i32 = (p: number) => dv.getInt32(p, true);
  if (i32(0) !== 2) throw new Error("Unbekanntes Format – keine iRacing-Telemetrie (.ibt).");
  const infoLaenge = i32(16), infoPos = i32(20), anzahl = i32(24), varPos = i32(28), puffer = i32(32), zeile = i32(36), zeilenPos = i32(52);
  const passt = (pos: number, laenge: number) => Number.isInteger(pos) && Number.isInteger(laenge) && pos >= 0 && laenge >= 0 && pos + laenge <= b.length;
  if (anzahl < 1 || anzahl > 4096 || !passt(varPos, anzahl * VAR)) throw new Error("Ungültige Variablenliste.");
  if (puffer < 1 || puffer > 4 || zeile < 1 || zeile > 1 << 20 || !passt(zeilenPos, zeile)) throw new Error("Ungültige Datenzeilen.");
  if (infoLaenge < 0 || infoLaenge > 4 << 20 || (infoLaenge > 0 && !passt(infoPos, infoLaenge))) throw new Error("Ungültige Sitzungsinfo.");

  // Variablen: Name → Typ und Position in der Zeile (nur die, die ganz in die Zeile passen)
  const vars = new Map<string, Var>();
  for (let i = 0; i < anzahl; i++) {
    const p = varPos + i * VAR;
    const typ = i32(p), offset = i32(p + 4), n = i32(p + 8);
    if (typ < 0 || typ > 5 || offset < 0 || n < 1 || offset + GROESSE[typ] > zeile) continue;
    const name = latin1(b.subarray(p + 16, p + 48)).replace(/[^\x20-\x7e]/g, "");
    if (name && !vars.has(name)) vars.set(name, { typ, offset });
  }
  const pflicht = ["SessionTime", "LapDistPct", "Speed"];
  for (const n of pflicht) if (!vars.has(n)) throw new Error(`In der Datei fehlt „${n}“ – keine Fahrt-Telemetrie.`);

  const yaml = infoLaenge > 0 ? infoText(b.subarray(infoPos, infoPos + infoLaenge)) : "";
  const info = sitzungAusYaml(yaml), mischungen = mischungenAusYaml(yaml), setup = setupAusYaml(yaml);
  // Unterkopf: Startdatum (Sekunden seit 1970), Startzeit der Sitzung, Anzahl Zeilen
  const startSek = Number(dv.getBigInt64(KOPF, true));
  const startSitzung = dv.getFloat64(KOPF + 8, true);
  const gemeldet = i32(KOPF + 28);
  const moeglich = Math.floor((b.length - zeilenPos) / zeile);
  const zeilen = gemeldet > 0 && gemeldet <= moeglich ? gemeldet : moeglich;
  const datumOk = Number.isFinite(startSek) && startSek > 946_684_800 && startSek < Date.now() / 1000 + 366 * 86400;
  const datumBei = (t: number) => (datumOk ? new Date((startSek + Math.max(0, t - (Number.isFinite(startSitzung) ? startSitzung : 0))) * 1000).toISOString() : null);

  const lesen = (v: Var | undefined, basis: number): number | null => {
    if (!v) return null;
    const p = basis + v.offset;
    const x = v.typ <= 1 ? b[p] : v.typ <= 3 ? dv.getInt32(p, true) : v.typ === 4 ? dv.getFloat32(p, true) : dv.getFloat64(p, true);
    return Number.isFinite(x) ? x : null;
  };
  const V = (n: string) => vars.get(n), RAD = ["LF", "RF", "LR", "RR"];
  const vt = V("SessionTime"), va = V("LapDistPct"), vd = V("LapDist"), vv = V("Speed"), vg = V("Throttle"), vb = V("Brake"), vgang = V("Gear"),
    vl = V("SteeringWheelAngle"), vr = V("YawNorth"), vlat = V("Lat"), vlon = V("Lon"), valt = V("Alt"), vmat = V("PlayerTrackSurfaceMaterial"),
    vlage = V("PlayerTrackSurface"), vbox = V("OnPitRoad"), vx = V("PlayerCarMyIncidentCount"), vlog = V("PlayerIncidents"), vlap = V("Lap"),
    vsprit = V("FuelLevel"), vstrecke = V("TrackTempCrew") ?? V("TrackTemp"), vluft = V("AirTemp"),
    vbx = V("VelocityX"), vby = V("VelocityY"), vbz = V("VelocityZ"), vneig = V("Pitch"), vax = V("LongAccel"),
    // 22.12.: Querneigung der Fahrbahn, Randstein je Rad, Sonne
    vroll = V("Roll"), vay = V("LatAccel"), vgier = V("YawRate"), vhoehe = RAD.map((r) => V(`${r}rideHeight`)),
    vweg = RAD.map((r) => V(`${r}shockDefl`)), vdtempo = RAD.map((r) => V(`${r}shockVel`)),
    vrumpeln = RAD.map((r) => V(`Tire${r}_RumblePitch`)), vsonne = [V("SolarAltitude"), V("SolarAzimuth")], vhimmel = V("Skies"), vnass = V("TrackWetness"),
    vregen = V("Precipitation"), vmischung = V("PlayerTireCompound"),
    // 24.12.: Reifen – Profil, Lauffläche, Kern (je links/Mitte/rechts), Druck warm und kalt; dazu die Boxenstopps
    vreifen = [["wearL", "wearM", "wearR"], ["tempL", "tempM", "tempR"], ["tempCL", "tempCM", "tempCR"], ["pressure"], ["coldPressure"]].flatMap((g) => RAD.flatMap((r) => g.map((k) => V(`${r}${k}`)))),
    vkm = RAD.map((r) => V(`${r}odometer`)), vhaken = V("PitSvFlags"), varbeit = V("PitstopActive");
  const mitReifen = vreifen.some(Boolean), waechter = new ReifenWaechter(), saetze = new Set<number>();
  /** schlechteste Messstelle je Rad – wie die App im Rennen (irsdk.rs) */
  const schlechteste = (w: Array<number | null>) => RAD.map((_, i) => { const l = w.slice(i * 3, i * 3 + 3).filter((x): x is number => x != null && x > 0 && x <= 1); return l.length ? Math.min(...l) : null; });
  // Runden seit der Boxengasse (≈ Reifenalter), null = unbekannt
  let seitBox: number | null = null;

  const runden: IbtRunde[] = [];
  const mitten: number[] = []; // LapDist / LapDistPct → Länge der Streckenmitte
  let laufend: Lauf | null = null;
  let vorher: Roh | null = null;
  // Gültigkeit wie live (ausflug.ts, Fund 29.11.): nur was iRacing wertet – X, oder ohne X-Zählung ≥ 2 s neben der Strecke
  const ausflug = new AusflugErkennung<Lauf | null>();
  const werten = (w: AusflugWertung<Lauf | null> | null) => {
    const lauf = w?.marke;
    if (!lauf) return;
    const grund = wertungsGrund(w);
    if (w.neu) lauf.vorfaelle.push(w.stelle); // die fertige Runde hat dieselbe Liste
    lauf.grund ??= grund;
    if (lauf.runde) {
      lauf.runde.gueltig = false;
      lauf.runde.grund ??= grund;
    }
  };
  const mischen = (p: Roh, q: Roh, f: number, a: number): Roh => {
    const m = (x: number | null, y: number | null) => (x == null || y == null ? x ?? y : x + (y - x) * f);
    return { ...q, t: p.t + (q.t - p.t) * f, a, dist: null, v: m(p.v, q.v)!, g: m(p.g, q.g)!, b: m(p.b, q.b)!, lat: m(p.lat, q.lat), lon: m(p.lon, q.lon), alt: m(p.alt, q.alt), bew: rohMischen(p.bew, q.bew, f), fw: null };
  };

  for (let i = 0; i < zeilen && runden.length < MAX_RUNDEN; i++) {
    const basis = zeilenPos + i * zeile;
    const t = lesen(vt, basis), roh = lesen(va, basis), v = lesen(vv, basis);
    const lage = lesen(vlage, basis);
    // genau auf der Linie meldet iRacing auch mal −0,00001: gehört zur neuen Runde (vorher gingen dadurch zwei Runden verloren)
    const a = roh != null && roh < 0 && roh > -0.01 ? 0 : roh;
    if (mitReifen && t != null) {
      waechter.fahren({ runde: lesen(vlap, basis), lage, aufStrecke: true, inBox: (lesen(vbox, basis) ?? 0) !== 0, tempo: v, boxHaken: lesen(vhaken, basis) });
      if (i % 15 === 0) {
        const w = vreifen.map((q) => lesen(q, basis));
        waechter.werte({ reifenRest: schlechteste(w), reifenMeter: vkm.map((q) => lesen(q, basis)), reifenTempZonen: w.slice(24, 36), reifenDruck: w.slice(40, 44), boxArbeit: (lesen(varbeit, basis) ?? 0) !== 0 });
        saetze.add(waechter.satz);
        if (i % 60 === 0) laufend?.reifen.dazu(w);
      }
    }
    if (t == null || a == null || v == null || a < 0 || a > 1.0001 || lage === -1) {
      laufend = null; // nicht im Auto / ungültig: angefangene Runde verwerfen
      vorher = null;
      seitBox = null;
      ausflug.abbrechen();
      continue;
    }
    if (vorher && t === vorher.t) continue; // doppelte Zeile (gleiche Zeit) – kein Neubeginn
    const mat = lesen(vmat, basis), hoehe = vhoehe.map((q) => lesen(q, basis) ?? NaN);
    const raeder = vrumpeln.reduce((w, q, k) => w | ((lesen(q, basis) ?? 0) > 0 ? 1 << k : 0), 0);
    const gas = lesen(vg, basis) ?? 0, bremse = lesen(vb, basis) ?? 0, rand = !!raeder || (mat != null && mat >= 11);
    const s: Roh = {
      t, a: Math.min(1, a), dist: lesen(vd, basis), v, g: gas, b: bremse, gang: lesen(vgang, basis) ?? 0,
      l: lesen(vl, basis) ?? 0, r: lesen(vr, basis) ?? NaN, lat: lesen(vlat, basis), lon: lesen(vlon, basis), alt: lesen(valt, basis),
      mat, raeder, lage, box: (lesen(vbox, basis) ?? 0) !== 0, x: lesen(vx, basis), lap: lesen(vlap, basis),
      bew: [lesen(vbx, basis) ?? NaN, lesen(vby, basis) ?? NaN, lesen(vbz, basis) ?? NaN, lesen(vneig, basis) ?? NaN, lesen(vax, basis) ?? NaN,
        lesen(vroll, basis) ?? NaN, lesen(vay, basis) ?? NaN, lesen(vgier, basis) ?? NaN, (hoehe[0] - hoehe[1] + hoehe[2] - hoehe[3]) / 2, rand ? 1 : 0],
      fw: vhoehe[0] || vweg[0] ? rohFahrwerk(Math.min(1, a), t, v, gas, bremse, rand, hoehe, vweg.map((q) => lesen(q, basis)), vdtempo.map((q) => lesen(q, basis))) : null,
    };
    if (s.dist != null && s.a > 0.2 && s.a < 0.8) mitten.push(s.dist / s.a);
    if (s.box) seitBox = 0;
    if (vorher && t < vorher.t) {
      // Zeit springt zurück (Wiederholung / neue Sitzung in derselben Datei)
      laufend = null;
      seitBox = null;
      ausflug.zuruecksetzen();
    } else if (vorher && vorher.a > 0.9 && s.a < 0.1) {
      // Start/Ziel überquert: Zeitpunkt zwischen den beiden Messpunkten
      const f = (1 - vorher.a) / (1 - vorher.a + s.a);
      const ende = mischen(vorher, s, f, 1);
      if (laufend && !laufend.kaputt) {
        laufend.roh.push(ende);
        const r = rundeAbschliessen(laufend.roh, laufend.start, ende.t, datumBei(laufend.start), laufend, runden.length < VIELE_RUNDEN ? MAX_PUNKTE : MAX_PUNKTE_VIELE);
        if (r) {
          const bed = bedingungenPruefen({ ...laufend.bedingungen, verlauf: laufend.wetter });
          if (bed) r.bedingungen = bed;
          const reifen = laufend.reifen.fertig();
          if (reifen) r.reifen = reifen;
          if (mitReifen) r.satz = waechter.satz;
          runden.push(r);
        }
        laufend.runde = r;
      }
      if (seitBox != null && !s.box) seitBox++;
      const bedingungen = bedingungenPruefen({ sprit: lesen(vsprit, basis), streckeTemp: lesen(vstrecke, basis), luftTemp: lesen(vluft, basis), reifenRunden: seitBox,
        sonne: vsonne.map((q) => lesen(q, basis)), himmel: lesen(vhimmel, basis), naesse: lesen(vnass, basis), regenreifen: istRegenreifen(mischungen.get(lesen(vmischung, basis) ?? -1)) });
      laufend = { start: ende.t, roh: [{ ...ende, a: 0 }], kaputt: false, grund: null, vorfaelle: [], runde: null, bedingungen, wetter: [], reifen: new ReifenSammler() };
    } else if (vorher && laufend && (s.a - vorher.a < -0.02 || s.a - vorher.a > 0.05)) {
      laufend.kaputt = true; // Sprung (zurückgesetzt, abgeschleppt): keine vollständige Runde
    }
    if (laufend) {
      laufend.roh.push(s);
      if (vregen || vnass) wetterPunktDazu(laufend.wetter, s.a, lesen(vregen, basis), lesen(vnass, basis));
    }
    werten(ausflug.aufnehmen(t, lage, s.x, laufend, s.a, vorfallArt(lesen(vlog, basis))));
    vorher = s;
  }
  mitten.sort((p, q) => p - q);
  const mitte = mitten.length > 20 ? mitten[Math.floor(mitten.length / 2)] : null;
  return {
    ...info,
    laengeM: mitte && mitte > 100 && mitte < 100_000 ? mitte : info.laengeM,
    datum: datumBei(Number.isFinite(startSitzung) ? startSitzung : 0),
    mitGps: !!vlat && !!vlon,
    proben: zeilen,
    setup,
    runden,
    reifen: [...saetze].flatMap((s): Array<[number, ReifenMessung]> => { const m = waechter.messung(s); return m ? [[s, m]] : []; }),
  };
}

function rundeAbschliessen(roh: Roh[], start: number, ende: number, datum: string | null, lauf: Lauf, maxPunkte = MAX_PUNKTE): IbtRunde | null {
  const zeit = ende - start;
  if (roh.length < 50 || !(zeit > 15 && zeit < 3600)) return null;
  // Gültigkeit wie in der App: Boxengasse, sonst Ausflug/X (bis hierher bekannt; ein spätes X kommt über werten() dazu)
  const grund = roh.some((p) => p.box) ? "Boxengasse" : lauf.grund;
  // Rundennummer: häufigster Wert von „Lap“ in der Runde
  const zaehl = new Map<number, number>();
  for (const p of roh) if (p.lap != null) zaehl.set(p.lap, (zaehl.get(p.lap) ?? 0) + 1);
  const nr = [...zaehl.entries()].sort((p, q) => q[1] - p[1])[0]?.[0] ?? 0;

  const alle: Punkt[] = roh.map((p) => ({ a: p.a, t: p.t - start, v: p.v, g: p.g, b: p.b, gang: p.gang, l: p.l, r: p.r }));
  const bew = roh.map((p) => p.bew), quer = (bewegungEintragen(alle, bew), querneigungRechnen(alle, bew)), fahrwerk = fahrwerkRechnen(roh.map((p) => p.fw));
  const schritt = Math.max(1, Math.ceil(alle.length / maxPunkte));
  const punkte = alle.filter((_, i) => i % schritt === 0 || i === alle.length - 1);

  // Randsteine / neben der Strecke: zusammenhängende Abschnitte (Lücken unter 0,4 % der Runde werden überbrückt)
  const flaechen: Flaeche[] = [];
  for (const p of roh) {
    const belag = belagUnter(p.mat, p.raeder);
    if (belag) flaecheAnhaengen(flaechen, belag, p.a, p.a);
  }

  // Fahrlinie auf dem Raster (über den Streckenanteil), nur wenn fast überall GPS da ist
  let geo: GeoLinie | null = null;
  const mitGps = roh.filter((p) => p.lat != null && p.lon != null);
  if (mitGps.length >= roh.length * 0.9 && mitGps.length >= 50) {
    geo = { lat: new Float64Array(RASTER + 1), lon: new Float64Array(RASTER + 1), alt: new Float32Array(RASTER + 1) };
    let j = 0;
    for (let i = 0; i <= RASTER; i++) {
      const a = i / RASTER;
      while (j < mitGps.length - 2 && mitGps[j + 1].a < a) j++;
      const p = mitGps[j], q = mitGps[j + 1];
      const f = q.a > p.a ? Math.min(1, Math.max(0, (a - p.a) / (q.a - p.a))) : 0;
      geo.lat[i] = p.lat! + (q.lat! - p.lat!) * f;
      geo.lon[i] = p.lon! + (q.lon! - p.lon!) * f;
      geo.alt[i] = (p.alt ?? 0) + ((q.alt ?? 0) - (p.alt ?? 0)) * f;
    }
  }
  return { nr, zeit, gueltig: !grund, grund, vorfaelle: lauf.vorfaelle, datum, punkte, flaechen, geo, satz: null, ...(quer ? { quer } : {}), ...(fahrwerk ? { fahrwerk } : {}) };
}
