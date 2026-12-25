// Referenzrunden der GSRA (SQL 060, Wunsch 27./28.11.): schnelle Runden je Strecke und Auto, damit der Renningenieur
// gegen echte Bestwerte vergleicht – nicht nur eigene Runden gegeneinander.
//  * Eigene Runde: nur auf Klick („Als Referenz teilen“), mit Tempo, Gas und Bremse; angezeigt anonym.
//  * Schnellste Runde eines anderen Autos aus der Sitzung: automatisch und anonym (ohne Name, Startnummer, Kennung) –
//    abschaltbar. Von fremden Autos gibt es nur die Zeit über die Strecke, keine Pedale.
// Gespeichert werden je Runde 201 Stützstellen (alle 0,5 % der Strecke). Prüfen und begrenzen tut die Datenbank.
// Seit SQL 078 (Wunsch 24.12.): trocken, feucht und nass getrennt – und eigene Runden zusätzlich mit 1.001 Stützstellen (Tempo, Gas,
// Bremse, Gang). Erst damit stimmt ein Bremspunkt auf wenige Meter; ältere Runden bleiben beim Zeitvergleich.
import { probeFehlt } from "./abo.ts";
import { RASTER, type Spur } from "./analyse.ts";
import type { FeldRunde } from "./feldreferenz.ts";
import { sb, serverMeldung } from "./konto.ts";
import { fahrbahnVon, type Fahrbahn } from "./naesse.ts";
import type { Punkt } from "./runden.ts";

export const PUNKTE = 201;

/** RASTER+1 Werte → 201 Werte (lineare Zwischenwerte), mal Faktor, auf 3 Nachkommastellen */
export function verdichten(werte: ArrayLike<number>, faktor = 1): number[] {
  const n = werte.length - 1;
  return Array.from({ length: PUNKTE }, (_, i) => {
    const x = (i / (PUNKTE - 1)) * n;
    const a = Math.floor(x);
    const b = Math.min(n, a + 1);
    const f = x - a;
    const w = ((werte[a] ?? 0) * (1 - f) + (werte[b] ?? 0) * f) * faktor;
    return Math.round((Number.isFinite(w) ? w : 0) * 1000) / 1000;
  });
}

/** 201 Werte → RASTER+1 Werte (für den Vergleich mit eigenen Runden) */
export function aufRaster(werte: number[]): Float64Array {
  const t = new Float64Array(RASTER + 1);
  for (let i = 0; i <= RASTER; i++) {
    const x = (i / RASTER) * (werte.length - 1);
    const a = Math.floor(x);
    const b = Math.min(werte.length - 1, a + 1);
    t[i] = werte[a] * (1 - (x - a)) + werte[b] * (x - a);
  }
  return t;
}

/** Zeitverlauf für die Datenbank: beginnt bei 0, steigt nie (Messrauschen glätten) */
export function zeitverlauf(t: ArrayLike<number>): number[] {
  const v = verdichten(t);
  const start = v[0];
  let vorher = 0;
  return v.map((x) => (vorher = Math.max(vorher, Math.round((x - start) * 1000) / 1000)));
}

const begrenzt = (werte: number[], max: number) => werte.map((w) => Math.max(0, Math.min(max, w)));

/** Genaue Werte einer Runde für die Datenbank: Zeit je Tausendstel der Strecke (ms), dazu Tempo (Zehntel km/h), Gas, Bremse (%), Gang */
export type Genau = { ms: number[]; tempo: number[]; gas: number[]; bremse: number[]; gang: number[] };
export function genaueWerte(s: Spur): Genau {
  const reihe = (werte: Float64Array, faktor: number, min: number, max: number) => Array.from(werte, (w) => Math.max(min, Math.min(max, Math.round((Number.isFinite(w) ? w : 0) * faktor))));
  // auf ganze Millisekunden der Summe gerundet: So entsteht über die Runde kein Fehler
  const ms: number[] = [];
  let vorher = 0;
  for (let i = 1; i <= RASTER; i++) {
    const bis = Math.max(vorher, Math.round((s.t[i] - s.t[0]) * 1000));
    ms.push(Math.min(32_767, bis - vorher));
    vorher = bis;
  }
  return { ms, tempo: reihe(s.v, 36, 0, 5000), gas: reihe(s.g, 100, 0, 100), bremse: reihe(s.b, 100, 0, 100), gang: reihe(s.gang, 1, -1, 12) };
}
const zahlenreihe = (x: unknown, n: number, min: number, max: number): number[] | null =>
  Array.isArray(x) && x.length === n && x.every((w) => typeof w === "number" && Number.isFinite(w) && w >= min && w <= max) ? (x as number[]) : null;
/** Genaue Werte → Messpunkte für den Vergleich. Lenkung und Fahrtrichtung werden nicht geteilt: NaN heißt „unbekannt“, nie 0 */
export function punkteAusGenau(r: { schritt_ms?: unknown; tempo_fein?: unknown; gas_fein?: unknown; bremse_fein?: unknown; gang_fein?: unknown }, zeit: number | null = null): Punkt[] | null {
  const ms = zahlenreihe(r.schritt_ms, RASTER, 0, 32_767), v = zahlenreihe(r.tempo_fein, RASTER + 1, 0, 5000), g = zahlenreihe(r.gas_fein, RASTER + 1, 0, 100);
  const b = zahlenreihe(r.bremse_fein, RASTER + 1, 0, 100), gang = zahlenreihe(r.gang_fein, RASTER + 1, -1, 12);
  if (!ms || !v || !g || !b || !gang) return null;
  // auf die Rundenzeit gestreckt (die Datenbank lässt 2 % Abstand zu): Zeitverlauf und Rundenzeit nennen denselben Unterschied
  const summe = ms.reduce((a, b) => a + b, 0) / 1000, f = zeit == null ? 1 : zeit / summe;
  if (!(summe > 0) || !(Math.abs(f - 1) <= 0.03)) return null;
  let t = 0;
  return v.map((w, i) => ({ a: i / RASTER, t: ((t += i ? ms[i - 1] : 0) / 1000) * f, v: w / 36, g: g[i] / 100, b: b[i] / 100, gang: gang[i], l: Number.NaN, r: Number.NaN }));
}

export type Referenz = {
  id: string;
  zeit: number;
  quelle: "eigen" | "feld";
  eigene: boolean;
  /** Zeit ab Rundenbeginn an RASTER+1 Punkten */
  t: Float64Array;
  laengeM: number | null;
  /** Bremse 0–100 an 201 Stützstellen (nur bei geteilten eigenen Runden) – für den Piepton an den Bremspunkten */
  bremse: number[] | null;
  /** Nässe 1…7; null = unbekannt (gilt als trocken) */
  naesse: number | null;
};

export type SitzungsInfo = { strecke: string | null; fahrzeug: string | null; laengeM: number | null };

const nassZahl = (x: unknown) => (typeof x === "number" && x >= 1 && x <= 7 ? x : null);
/** Fehlt SQL 078 noch, geht bei trockener Strecke die ältere Fassung */
async function liste(strecke: string, fahrzeug: string, g: Fahrbahn, anzahl: number, nurZeiten = false): Promise<Array<Record<string, unknown>>> {
  let { data, error } = await sb().rpc("reference_laps_liste", { _strecke: strecke, _fahrzeug: fahrzeug, _gruppe: g, _anzahl: anzahl, _nur_zeiten: nurZeiten });
  if (error && g === "trocken" && probeFehlt(error.message)) ({ data, error } = await sb().rpc("reference_laps_get", { _strecke: strecke, _fahrzeug: fahrzeug, _anzahl: anzahl }));
  return error || !Array.isArray(data) ? [] : (data as Array<Record<string, unknown>>);
}
/** Die schnellsten Referenzrunden für Strecke, Auto und Nässe (angemeldet; sonst leer) */
export async function referenzenLaden(s: SitzungsInfo, anzahl = 5, g: Fahrbahn = "trocken"): Promise<Referenz[]> {
  if (!s.strecke || !s.fahrzeug) return [];
  return (await liste(s.strecke, s.fahrzeug, g, anzahl))
    .filter((r) => Array.isArray(r.zeitverlauf) && (r.zeitverlauf as unknown[]).length === PUNKTE)
    .map((r) => ({
      id: String(r.id),
      zeit: Number(r.zeit_s),
      quelle: r.quelle === "feld" ? "feld" : "eigen",
      eigene: r.eigene === true,
      t: aufRaster((r.zeitverlauf as unknown[]).map(Number)),
      laengeM: r.laenge_m == null ? null : Number(r.laenge_m),
      bremse: Array.isArray(r.bremse) && (r.bremse as unknown[]).length === PUNKTE ? (r.bremse as unknown[]).map(Number) : null,
      naesse: nassZahl(r.naesse),
    }));
}

async function anlegen(alt: Record<string, unknown>, naesse: number | null, dazu: Record<string, unknown> = {}): Promise<string | null> {
  let { data, error } = await sb().rpc("reference_lap_add", { ...alt, _naesse: naesse, ...dazu });
  if (error && (fahrbahnVon(naesse) ?? "trocken") === "trocken" && probeFehlt(error.message)) ({ data, error } = await sb().rpc("reference_lap_add", alt)); // SQL 078 fehlt noch
  if (error) throw new Error(await serverMeldung(error.message));
  return typeof data === "string" ? data : null;
}
/** Eigene Runde als Referenz teilen (nur auf Klick); Antwort: Kennung oder null (zu langsam für die besten 50) */
export async function eigeneRundeTeilen(s: SitzungsInfo, zeit: number, spur: Spur, naesse: number | null = null): Promise<string | null> {
  const f = genaueWerte(spur);
  return anlegen({
    _strecke: s.strecke, _fahrzeug: s.fahrzeug, _laenge_m: s.laengeM, _zeit_s: zeit, _quelle: "eigen",
    _zeitverlauf: zeitverlauf(spur.t),
    _tempo: begrenzt(verdichten(spur.v, 3.6), 500),
    _gas: begrenzt(verdichten(spur.g, 100), 100),
    _bremse: begrenzt(verdichten(spur.b, 100), 100),
  }, naesse, { _schritt_ms: f.ms, _tempo_fein: f.tempo, _gas_fein: f.gas, _bremse_fein: f.bremse, _gang_fein: f.gang });
}

/** Schnellste Runde eines anderen Autos anonym teilen (ohne Name, Nummer, Kennung) */
export async function feldRundeTeilen(s: SitzungsInfo, f: FeldRunde): Promise<string | null> {
  return anlegen({ _strecke: s.strecke, _fahrzeug: s.fahrzeug, _laenge_m: s.laengeM, _zeit_s: f.zeit, _quelle: "feld", _zeitverlauf: zeitverlauf(f.t) }, f.naesse);
}

/** Eine Referenzrunde ganz (Tempo, Gas, Bremse, Gang) – im Pole-Abo, die eigene immer; die Datenbank prüft das */
export async function referenzGanz(id: string): Promise<{ strecke: string; fahrzeug: string; laengeM: number | null; zeit: number; naesse: number | null; punkte: Punkt[] }> {
  const { data, error } = await sb().rpc("reference_lap_ganz", { _id: id });
  if (error) throw new Error(await serverMeldung(error.message));
  const r = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null | undefined, zeit = Number(r?.zeit_s), punkte = r ? punkteAusGenau(r, zeit) : null;
  if (!r) throw new Error("Diese Referenzrunde gibt es nicht mehr.");
  if (!punkte || !(zeit > 0)) throw new Error("Von dieser Runde gibt es nur die Zeiten, noch keine Pedalwerte.");
  return { strecke: String(r.strecke ?? ""), fahrzeug: String(r.fahrzeug ?? ""), laengeM: r.laenge_m == null ? null : Number(r.laenge_m), zeit, naesse: nassZahl(r.naesse), punkte };
}

/** Eigene geteilte Referenzrunde wieder löschen (nur die eigenen; die Datenbank prüft das) */
export async function referenzLoeschen(id: string): Promise<boolean> {
  const { data, error } = await sb().rpc("reference_lap_delete", { _id: id });
  if (error) throw new Error(await serverMeldung(error.message));
  return data === true;
}

// ---------------------------------------------------------------- Kärtchen (SQL 061)
export type RefKarte = { strecke: string; fahrzeug: string; gruppe: Fahrbahn; anzahl: number; offiziell: number; ausRennen: number; bestzeit: number; mitPedalen: boolean; zuletzt: string | null };
export type RefZeile = { id: string; zeit: number; quelle: "eigen" | "feld"; eigene: boolean; mitPedalen: boolean; /** genaue Werte da: voller Vergleich möglich */ genau: boolean; naesse: number | null; datum: string | null };

/** Je Strecke, Auto und Nässe ein Kärtchen (nur angemeldet; ohne Hochlader) */
export async function referenzKarten(strecke: string | null = null): Promise<RefKarte[]> {
  let { data, error } = await sb().rpc("reference_laps_karten", { _strecke: strecke });
  if (error && probeFehlt(error.message)) ({ data, error } = await sb().rpc("reference_laps_overview", {}));
  if (error || !Array.isArray(data)) return [];
  return (data as Array<Record<string, unknown>>).map((r) => ({
    strecke: String(r.strecke ?? ""), fahrzeug: String(r.fahrzeug ?? ""), gruppe: r.gruppe === "nass" || r.gruppe === "feucht" ? r.gruppe : "trocken", anzahl: Number(r.anzahl) || 0,
    offiziell: Number(r.offiziell) || 0, ausRennen: Number(r.aus_rennen) || 0, bestzeit: Number(r.bestzeit_s),
    mitPedalen: r.mit_pedalen === true, zuletzt: typeof r.zuletzt === "string" ? r.zuletzt : null,
  }));
}

/** Die schnellsten Runden eines Kärtchens (Kennung nur zum Löschen und Vergleichen; Hochlader wird nie geliefert) */
export async function referenzZeilen(strecke: string, fahrzeug: string, anzahl = 10, g: Fahrbahn = "trocken", nurZeiten = false): Promise<RefZeile[]> {
  return (await liste(strecke, fahrzeug, g, anzahl, nurZeiten)).map((r) => ({
    id: String(r.id), zeit: Number(r.zeit_s), quelle: r.quelle === "feld" ? "feld" : "eigen", eigene: r.eigene === true,
    mitPedalen: Array.isArray(r.bremse), genau: r.genau === true, naesse: nassZahl(r.naesse), datum: typeof r.created_at === "string" ? r.created_at : null,
  }));
}
/** Aus der Bestenliste zwei zum Vergleichen: die nächste vor dir (daran lernt man am meisten) und die schnellste */
export function referenzWahl(zeilen: readonly RefZeile[], meine: number | null): { naechste: RefZeile | null; schnellste: RefZeile | null } {
  const l = zeilen.filter((z) => z.genau && z.zeit > 0).sort((a, b) => a.zeit - b.zeit), schnellste = l[0] ?? null;
  const vor = meine == null ? [] : l.filter((z) => z.zeit < meine - 0.05 && !z.eigene), naechste = vor[vor.length - 1] ?? null;
  return { naechste: naechste === schnellste ? null : naechste, schnellste };
}

/** Darf diese Person fremde Referenzrunden löschen? (Admin mit Zwei-Faktor; die Datenbank prüft beim Löschen erneut) */
export async function referenzDarfLoeschen(): Promise<boolean> {
  const { data, error } = await sb().rpc("reference_laps_darf_loeschen");
  return !error && data === true;
}

/** Admin: Referenzrunde löschen (steht im Moderationsprotokoll) */
export async function referenzAdminLoeschen(id: string): Promise<boolean> {
  const { data, error } = await sb().rpc("reference_lap_admin_delete", { _id: id });
  if (error) throw new Error(await serverMeldung(error.message));
  return data === true;
}