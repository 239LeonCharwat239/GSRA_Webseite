// Rundenarchiv (Wunsch 26.11.: „Kärtchen für Strecken – schnellste und letzte Runden, über Sitzungen hinweg
// vergleichen“). Jede Runde aus einer echten Sitzung wird auf diesem PC gespeichert (IndexedDB, nichts geht ins Netz):
//  * je Strecke und Auto die 5 schnellsten gültigen Runden (trocken, feucht und nass getrennt, 22.12.) und die 20 letzten
//    Runden – ältere werden gelöscht;
//  * gespeichert werden die Messpunkte als 32-Bit-Zahlen, daraus entstehen Vergleich, Diagramme und Streckenkarte genau
//    wie bei Runden der laufenden Sitzung. Seit 05.12. (Wunsch: Hundertstel) alle 60 Messungen je Sekunde bis 200 s
//    Rundenzeit (höchstens 12.000 Punkte, etwa 380 KB je Runde) – vorher nur 2.000 Punkte, also etwa 15 je Sekunde.
import { hoechstTempo } from "./fahrtenbuch.ts";
import type { VorfallStelle } from "./ausflug.ts";
import { bedingungenPruefen, vorfaellePruefen, type Bedingungen, type Flaeche, type Punkt, type Runde } from "./runden.ts";
import type { Streckenprofil } from "./profil.ts";
import { RASTER } from "./analyse.ts";
import { lackNormal, nummerLesen } from "./lackierung.ts";
import { bewegungEntpacken, bewegungPacken } from "./bewegung.ts";
import { querOk } from "./querneigung.ts";
import { fahrwerkFeld, type Fahrwerk } from "./fahrwerk.ts";
import { gruppe } from "./naesse.ts";

export type ArchivRunde = {
  id?: number;
  strecke: string;
  fahrzeug: string | null;
  laengeM: number | null;
  sitzung: string | null;
  datum: string;
  nr: number;
  zeit: number;
  gueltig: boolean;
  grund: string | null;
  /** je Punkt 8 Werte: a, t, v, g, b, gang, l, r */
  daten: Float32Array;
  /** je Punkt 2 Werte: Querbewegung, Steigen (m/s, seit 21.12.) – fehlt bei älteren Runden */
  bewegung?: Float32Array;
  /** Stellen über Randsteinen bzw. neben der Strecke (Streckenanteil von–bis, Wunsch 02.12.); fehlt bei älteren Runden */
  flaechen?: Flaeche[];
  /** echte Fahrlinie aus einer .ibt-Datei (Wunsch 04.12.): x, y, z abwechselnd auf dem Raster, im Maß des Streckenprofils */
  linie?: Float32Array;
  /** Sprit, Temperaturen, Reifenalter zu Rundenbeginn (seit 07.12.); fehlt bei älteren Runden */
  bedingungen?: Bedingungen;
  /** gemessene Querneigung der Fahrbahn auf dem Raster (seit 22.12.); fehlt bei älteren Runden */
  quer?: Float32Array;
  /** Fahrhöhe und Dämpfer, soweit das Auto sie liefert (seit 24.12.) */
  fahrwerk?: Fahrwerk;
  /** jede gewertete Stelle: wo, wie viele X, was (seit 25.12.); fehlt bei älteren und bei sauberen Runden */
  vorfaelle?: VorfallStelle[];
  /** Lackierung und Startnummer des eigenen Autos in dieser Runde (seit 07.12., geprüft) – fehlt = unbekannt */
  lack?: string;
  nummer?: string;
  /** Höchsttempo (km/h) – nur in der leichten Fassung ohne Messdaten, sonst steht es in den Daten */
  vmax?: number;
};
export type StreckenKarte = { strecke: string; runden: number; beste: number | null; besteAuto: string | null; zuletzt: string; autos: string[] };

export const MAX_PUNKTE = 12_000;
export const BESTE_JE_AUTO = 5;
export const LETZTE_JE_AUTO = 20;
const DB = "gsra-rundenarchiv";
const SPEICHER = "runden";

/** Messpunkte verdichten: höchstens max Punkte (jeder k-te, der letzte bleibt immer) */
function verdichten(punkte: Punkt[], max: number): Punkt[] {
  const schritt = Math.max(1, Math.ceil(punkte.length / max));
  return punkte.filter((_, i) => i % schritt === 0 || i === punkte.length - 1);
}
/** Bewegung zu denselben Punkten wie packen() */
export const bewegungDazu = (punkte: Punkt[], max = MAX_PUNKTE): { bewegung?: Float32Array } => {
  const b = bewegungPacken(verdichten(punkte, max));
  return b ? { bewegung: b } : {};
};
export function packen(punkte: Punkt[], max = MAX_PUNKTE): Float32Array {
  const auswahl = verdichten(punkte, max);
  const d = new Float32Array(auswahl.length * 8);
  auswahl.forEach((p, i) => d.set([p.a, p.t, p.v, p.g, p.b, p.gang, p.l, p.r], i * 8));
  return d;
}
export function entpacken(d: Float32Array, bewegung?: Float32Array): Punkt[] {
  const p: Punkt[] = [];
  for (let i = 0; i + 7 < d.length; i += 8) p.push({ a: d[i], t: d[i + 1], v: d[i + 2], g: d[i + 3], b: d[i + 4], gang: d[i + 5], l: d[i + 6], r: d[i + 7] });
  bewegungEntpacken(p, bewegung);
  return p;
}
export function alsRunde(a: ArchivRunde): Runde {
  return { nr: a.nr, zeit: a.zeit, gueltig: a.gueltig, grund: a.grund, sprit: null, spritEnde: null, inBox: false, punkte: entpacken(a.daten, a.bewegung),
    flaechen: Array.isArray(a.flaechen) ? a.flaechen.slice(0, 200) : [], linie: linieOk(a.linie) ? a.linie : undefined, bedingungen: bedingungenPruefen(a.bedingungen), ...(querOk(a.quer) ? { quer: a.quer } : {}), ...fahrwerkFeld(a.fahrwerk), ...vorfallFeld(a.vorfaelle) };
}
/** gewertete Stellen nur geprüft übernehmen (aus Runde, Datei oder Konto) */
export function vorfallFeld(x: unknown): { vorfaelle?: VorfallStelle[] } {
  const v = vorfaellePruefen(x);
  return v ? { vorfaelle: v } : {};
}
/** Lackierung und Nummer nur geprüft übernehmen (aus Sitzung, Datei oder Konto) */
export function lackFelder(o: { lack?: unknown; nummer?: unknown } | null | undefined): { lack?: string; nummer?: string } {
  const lack = lackNormal(o?.lack), nummer = nummerLesen(o?.nummer);
  return { ...(lack ? { lack } : {}), ...(nummer ? { nummer } : {}) };
}
/** Linie nur, wenn sie genau auf das Raster passt und nur endliche Zahlen enthält */
export function linieOk(l: unknown): l is Float32Array {
  return l instanceof Float32Array && l.length === (RASTER + 1) * 3 && l.every(Number.isFinite);
}

/** Welche Runden einer Strecke bleiben? Je Auto die schnellsten gültigen und die letzten – Rückgabe: zu löschende ids */
export function aufraeumen(liste: ArchivRunde[]): number[] {
  const bleibt = new Set<number>();
  const autos = new Map<string, ArchivRunde[]>();
  for (const r of liste) autos.set(r.fahrzeug ?? "", [...(autos.get(r.fahrzeug ?? "") ?? []), r]);
  for (const runden of autos.values()) {
    const gueltig = runden.filter((r) => r.gueltig).sort((a, b) => a.zeit - b.zeit);
    for (const g of ["trocken", "feucht", "nass"] as const) gueltig.filter((r) => gruppe(r) === g).slice(0, BESTE_JE_AUTO).forEach((r) => bleibt.add(r.id!));
    [...runden].sort((a, b) => b.datum.localeCompare(a.datum)).slice(0, LETZTE_JE_AUTO).forEach((r) => bleibt.add(r.id!));
  }
  return liste.filter((r) => r.id != null && !bleibt.has(r.id)).map((r) => r.id!);
}

/** Kärtchen je Strecke: Anzahl, Bestzeit (mit Auto), zuletzt gefahren */
export function streckenKarten(liste: ArchivRunde[]): StreckenKarte[] {
  const m = new Map<string, StreckenKarte>();
  for (const r of liste) {
    const k = m.get(r.strecke) ?? { strecke: r.strecke, runden: 0, beste: null, besteAuto: null, zuletzt: r.datum, autos: [] };
    k.runden++;
    if (r.gueltig && (k.beste == null || r.zeit < k.beste)) { k.beste = r.zeit; k.besteAuto = r.fahrzeug; }
    if (r.datum > k.zuletzt) k.zuletzt = r.datum;
    if (r.fahrzeug && !k.autos.includes(r.fahrzeug)) k.autos.push(r.fahrzeug);
    m.set(r.strecke, k);
  }
  return [...m.values()].sort((a, b) => b.zuletzt.localeCompare(a.zuletzt));
}

// ---------------------------------------------------------------- IndexedDB
const PROFILE = "profile"; // Streckenprofile aus .ibt-Dateien (Wunsch 04.12.), Schlüssel = Strecke
function oeffnen(): Promise<IDBDatabase> {
  return new Promise((ok, fehler) => {
    const r = indexedDB.open(DB, 2);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(SPEICHER)) {
        const s = db.createObjectStore(SPEICHER, { keyPath: "id", autoIncrement: true });
        s.createIndex("strecke", "strecke");
      }
      if (!db.objectStoreNames.contains(PROFILE)) db.createObjectStore(PROFILE, { keyPath: "strecke" });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fehler(r.error);
  });
}
const anfrage = <T>(r: IDBRequest<T>) => new Promise<T>((ok, fehler) => { r.onsuccess = () => ok(r.result); r.onerror = () => fehler(r.error); });

/** Alle Runden ohne ihre Messdaten – für Listen und Kärtchen (23.12.: beim Start der App geladen). In Päckchen gelesen, damit
 *  bei einem großen Archiv (je Runde etwa 380 KB) nie alle Messdaten gleichzeitig im Speicher liegen */
export async function alleRundenLeicht(): Promise<ArchivRunde[]> {
  const db = await oeffnen(), s = db.transaction(SPEICHER).objectStore(SPEICHER), alle: ArchivRunde[] = [];
  for (let ab: IDBKeyRange | undefined; ;) {
    const teil = await anfrage(s.getAll(ab, 20) as IDBRequest<ArchivRunde[]>);
    for (const { bewegung: _b, linie: _l, quer: _q, flaechen: _f, fahrwerk: _w, ...r } of teil) alle.push({ ...r, vmax: hoechstTempo(r.daten), daten: new Float32Array(0) });
    if (teil.length < 20) return alle;
    ab = IDBKeyRange.lowerBound(teil[teil.length - 1].id, true);
  }
}
/** Alle Runden mit Messdaten (Abgleich mit dem Konto) */
export async function alleRunden(): Promise<ArchivRunde[]> {
  const db = await oeffnen();
  return anfrage(db.transaction(SPEICHER).objectStore(SPEICHER).getAll() as IDBRequest<ArchivRunde[]>);
}
export async function rundenDerStrecke(strecke: string): Promise<ArchivRunde[]> {
  const db = await oeffnen();
  const liste = await anfrage(db.transaction(SPEICHER).objectStore(SPEICHER).index("strecke").getAll(strecke) as IDBRequest<ArchivRunde[]>);
  return liste.sort((a, b) => b.datum.localeCompare(a.datum));
}

/** Runde ablegen und die Strecke aufräumen. Nur echte Runden mit genug Messpunkten. Rückgabe: der gespeicherte Eintrag
 *  (z. B. fürs Hochladen ins Konto) oder null */
export async function ablegen(r: Runde, info: { strecke: string | null; fahrzeug: string | null; laengeM: number | null; sitzung: string | null; datum?: string | null; lack?: string | null; nummer?: string | null }): Promise<ArchivRunde | null> {
  const strecke = info.strecke?.trim().slice(0, 120);
  if (!strecke || r.punkte.length < 50 || !(r.zeit > 0)) return null;
  const eintrag: ArchivRunde = {
    strecke, fahrzeug: info.fahrzeug?.trim().slice(0, 120) || null, laengeM: info.laengeM, sitzung: info.sitzung?.slice(0, 40) ?? null,
    datum: info.datum && !Number.isNaN(Date.parse(info.datum)) ? new Date(info.datum).toISOString() : new Date().toISOString(),
    nr: r.nr, zeit: r.zeit, gueltig: r.gueltig, grund: r.grund?.slice(0, 80) ?? null, daten: packen(r.punkte), ...bewegungDazu(r.punkte),
    flaechen: (r.flaechen ?? []).slice(0, 200), ...(linieOk(r.linie) ? { linie: r.linie } : {}),
    ...(bedingungenPruefen(r.bedingungen) ? { bedingungen: bedingungenPruefen(r.bedingungen) } : {}),
    ...(querOk(r.quer) ? { quer: r.quer } : {}), ...fahrwerkFeld(r.fahrwerk), ...vorfallFeld(r.vorfaelle),
    ...lackFelder(info),
  };
  const db = await oeffnen();
  await anfrage(db.transaction(SPEICHER, "readwrite").objectStore(SPEICHER).add(eintrag));
  const weg = aufraeumen(await rundenDerStrecke(strecke));
  if (weg.length) {
    const t = db.transaction(SPEICHER, "readwrite");
    for (const id of weg) t.objectStore(SPEICHER).delete(id);
    await new Promise<void>((ok) => { t.oncomplete = () => ok(); t.onerror = () => ok(); });
  }
  return eintrag;
}

/** Runde aus dem Konto ins Archiv (Wunsch 05.12.: Runden auf Laptop/Handy). Schon vorhanden (gleiche Strecke, gleiches
 *  Datum, gleiche Rundennummer) → nichts tun. Danach wie immer aufräumen (je Auto die schnellsten und die letzten). */
export async function einfuegen(a: ArchivRunde): Promise<boolean> {
  const strecke = a.strecke.trim().slice(0, 120);
  if (!strecke || a.daten.length < 50 * 8 || !(a.zeit > 0)) return false;
  const vorhanden = await rundenDerStrecke(strecke);
  const zeit = Date.parse(a.datum);
  if (vorhanden.some((r) => Date.parse(r.datum) === zeit && r.nr === a.nr)) return false;
  const { id: _weg, ...ohneId } = a;
  void _weg;
  const db = await oeffnen();
  await anfrage(db.transaction(SPEICHER, "readwrite").objectStore(SPEICHER).add({ ...ohneId, strecke }));
  const weg = aufraeumen(await rundenDerStrecke(strecke));
  if (weg.length) {
    const t = db.transaction(SPEICHER, "readwrite");
    for (const id of weg) t.objectStore(SPEICHER).delete(id);
    await new Promise<void>((ok) => { t.oncomplete = () => ok(); t.onerror = () => ok(); });
  }
  return true;
}

/** Gespeicherte Runde um das ergänzen, was erst die .ibt-Datei weiß (dieselbe Runde kam schon live): Fahrlinie, Fahrwerk,
 *  gewertete Stellen */
export async function rundeErgaenzen(id: number, dazu: { linie?: Float32Array; fahrwerk?: Fahrwerk; vorfaelle?: VorfallStelle[] }): Promise<void> {
  const neu = { ...(linieOk(dazu.linie) ? { linie: dazu.linie } : {}), ...fahrwerkFeld(dazu.fahrwerk), ...vorfallFeld(dazu.vorfaelle) };
  if (!Object.keys(neu).length) return;
  const db = await oeffnen();
  const s = db.transaction(SPEICHER, "readwrite").objectStore(SPEICHER);
  const r = await anfrage(s.get(id) as IDBRequest<ArchivRunde | undefined>);
  if (r) await anfrage(s.put({ ...r, ...neu }));
}

/** Streckenprofil (Höhen, Mitte, Breite, Randsteine) einer Strecke; null, wenn noch keine .ibt-Datei eingelesen wurde */
export async function profilLaden(strecke: string): Promise<Streckenprofil | null> {
  const db = await oeffnen();
  const p = await anfrage(db.transaction(PROFILE).objectStore(PROFILE).get(strecke) as IDBRequest<Streckenprofil | undefined>);
  const n = RASTER + 1;
  const ok = !!p && p.x instanceof Float32Array && p.x.length === n && p.y instanceof Float32Array && p.y.length === n && p.z instanceof Float32Array && p.z.length === n
    && Number.isFinite(p.breite) && Array.isArray(p.flaechen);
  if (!ok) return null;
  // Breiten je Stelle (seit 04.12.): nur übernehmen, wenn vollständig und plausibel
  const halbeOk = p.halbe instanceof Float32Array && p.halbe.length === n && p.halbe.every((v) => Number.isFinite(v) && v >= 2 && v <= 25);
  const { quer, ...ohne } = p;
  return { ...ohne, halbe: halbeOk ? p.halbe : undefined, ...(querOk(quer) ? { quer } : {}) };
}
export async function profilSpeichern(p: Streckenprofil): Promise<void> {
  const db = await oeffnen();
  await anfrage(db.transaction(PROFILE, "readwrite").objectStore(PROFILE).put({ ...p, strecke: p.strecke.trim().slice(0, 120), flaechen: p.flaechen.slice(0, 400) }));
}

export async function streckeLoeschen(strecke: string): Promise<void> {
  const db = await oeffnen();
  const ids = (await rundenDerStrecke(strecke)).map((r) => r.id!).filter((id) => id != null);
  // mit den Runden auch das Streckenprofil (Höhen, Randsteine, Fahrlinie) – „löschen“ heißt alles zu dieser Strecke
  const t = db.transaction([SPEICHER, PROFILE], "readwrite");
  for (const id of ids) t.objectStore(SPEICHER).delete(id);
  t.objectStore(PROFILE).delete(strecke);
  await new Promise<void>((ok) => { t.oncomplete = () => ok(); t.onerror = () => ok(); });
}
