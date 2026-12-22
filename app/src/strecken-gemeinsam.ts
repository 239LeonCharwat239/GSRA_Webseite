// Gemeinsame Streckenprofile (Wunsch 04.12.: „die ganzen Daten, die schon für eine Strecke entstanden sind … für jeden
// angezeigt, … genauso wie Referenzrunden“). Wer eine .ibt-Datei übernimmt, teilt das Profil der Strecke (Mitte mit
// Höhenmetern, Breite, Randsteine mit Seite – nie Fahrlinie, Zeiten oder Name). Der Server (065) bildet daraus je
// Rasterpunkt den Median aller Beiträge; alle Angemeldeten bekommen es für die 3D-Ansicht – auch ohne eigene Datei.
// Alles, was vom Server kommt, wird hier noch einmal geprüft (Längen, endliche Zahlen, bekannte Randstein-Felder).
import { RASTER } from "./analyse.ts";
import { sb, serverMeldung } from "./konto.ts";
import { zusammenfassen, type Randstein3d, type Streckenprofil, type Ursprung } from "./profil.ts";

export type GemeinsamesProfil = Streckenprofil & { beitraege: number; eigenerBeitrag: boolean; variante: string };

const N = RASTER + 1;
const ERDE_M = 6378137;
const TEILEN = "gsra_profil_teilen";

function reihe(w: unknown, min: number, max: number): Float32Array | null {
  if (!Array.isArray(w) || w.length !== N) return null;
  const out = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const v = Number(w[i]);
    if (!Number.isFinite(v) || v < min || v > max) return null;
    out[i] = v;
  }
  return out;
}

/** Randsteine vom Server: nur bekannte Arten, Seite ±1, Abschnitte innerhalb der Runde (höchstens 400) */
export function flaechenPruefen(f: unknown): Randstein3d[] {
  if (!Array.isArray(f)) return [];
  const out: Randstein3d[] = [];
  for (const e of f.slice(0, 400)) {
    if (!e || typeof e !== "object") continue;
    const r = e as Record<string, unknown>;
    const von = Number(r.von), bis = Number(r.bis), seite = Number(r.seite);
    if ((r.art !== "randstein" && r.art !== "neben") || (seite !== 1 && seite !== -1)) continue;
    if (!Number.isFinite(von) || !Number.isFinite(bis) || von < 0 || bis > 1 || bis < von) continue;
    out.push({ art: r.art, von, bis, seite });
  }
  return out;
}

/** Antwort von track_profile_get prüfen und in ein Streckenprofil verwandeln (null, wenn etwas nicht passt) */
export function profilAusAntwort(r: Record<string, unknown> | null | undefined): GemeinsamesProfil | null {
  if (!r) return null;
  const lat = Number(r.ursprung_lat), lon = Number(r.ursprung_lon), laenge = Number(r.laenge_m), breite = Number(r.breite);
  const x = reihe(r.x, -20000, 20000), y = reihe(r.y, -20000, 20000), z = reihe(r.z, -500, 9000);
  if (!x || !y || !z || !(Math.abs(lat) <= 85) || !(Math.abs(lon) <= 180) || !(laenge >= 300 && laenge <= 30000) || !(breite >= 6 && breite <= 20)) return null;
  if (typeof r.strecke !== "string" || !r.strecke) return null;
  return {
    strecke: r.strecke.slice(0, 120), variante: typeof r.variante === "string" ? r.variante.slice(0, 80) : "",
    datum: typeof r.stand === "string" ? r.stand : new Date().toISOString(),
    ursprung: { lat, lon }, x, y, z, breite, laengeM: laenge,
    flaechen: zusammenfassen(flaechenPruefen(r.flaechen)),
    runden: Math.max(0, Math.round(Number(r.runden) || 0)),
    beitraege: Math.max(0, Math.round(Number(r.beitraege) || 0)),
    eigenerBeitrag: r.eigener_beitrag === true,
  };
}

/** Gemeinsames Profil einer Strecke (die Variante mit passender Länge); null ohne Anmeldung, ohne Profil oder bei Fehler */
export async function gemeinsamLaden(strecke: string, laengeM: number | null): Promise<GemeinsamesProfil | null> {
  const { data, error } = await sb().rpc("track_profile_get", { _strecke: strecke, _laenge_m: laengeM && laengeM > 300 ? laengeM : null });
  if (error || !Array.isArray(data)) return null;
  const p = profilAusAntwort(data[0] as Record<string, unknown> | undefined);
  if (!p) return null;
  // Breite je Stelle (067, Fund 04.12.); fehlt sie (oder 067 noch nicht eingespielt), gilt die eine Breite
  const b = await sb().rpc("track_profile_breiten", { _strecke: p.strecke, _variante: p.variante });
  const halbe = b.error ? null : breitenPruefen(b.data);
  return halbe ? { ...p, halbe } : p;
}

/** Breiten je Stelle vom Server: genau RASTER+1 endliche Werte zwischen 2 und 25 m, sonst keine */
export function breitenPruefen(w: unknown): Float32Array | null {
  return reihe(w, 2, 25);
}

/** Eigenes Profil teilen (ersetzt den eigenen bisherigen Beitrag dieser Strecke); Antwort: Anzahl Beiträge */
export async function gemeinsamTeilen(p: Streckenprofil): Promise<number> {
  const { data, error } = await sb().rpc("track_profile_add", {
    _strecke: p.strecke, _ursprung_lat: p.ursprung.lat, _ursprung_lon: p.ursprung.lon, _laenge_m: p.laengeM, _breite: p.breite,
    _runden: Math.max(1, Math.min(100000, Math.round(p.runden))),
    _x: Array.from(p.x), _y: Array.from(p.y), _z: Array.from(p.z),
    _flaechen: p.flaechen.slice(0, 400).map(({ art, von, bis, seite }) => ({ art, von, bis, seite })),
  });
  if (error) throw new Error(await serverMeldung(error.message));
  // Breite je Stelle gleich dazu (067); ohne 067 oder ohne Breiten bleibt es beim Profil – kein Fehler für die Person
  const halbe = p.halbe && breitenPruefen(Array.from(p.halbe));
  if (halbe) await sb().rpc("track_profile_breiten_setzen", { _strecke: p.strecke, _laenge_m: p.laengeM, _halbe: Array.from(halbe) });
  return Number((data as { beitraege?: unknown } | null)?.beitraege) || 0;
}

/** Eigene Beiträge einer Strecke zurückziehen */
export async function gemeinsamZurueckziehen(strecke: string): Promise<boolean> {
  const { data, error } = await sb().rpc("track_profile_delete_mine", { _strecke: strecke });
  if (error) throw new Error(await serverMeldung(error.message));
  return data === true;
}

export function teilenAn(): boolean {
  try {
    return localStorage.getItem(TEILEN) !== "0";
  } catch {
    return true;
  }
}
export function teilenSetzen(an: boolean): void {
  try {
    localStorage.setItem(TEILEN, an ? "1" : "0");
  } catch {
    /* privater Modus */
  }
}

/** Meter um einen Ursprung → Meter um einen anderen (genau wie der Server: gleiche Projektion) */
export function umrechnerFuer(von: Ursprung, nach: Ursprung): (x: number, y: number) => [number, number] {
  const k = (Math.PI / 180) * ERDE_M;
  const c0 = Math.cos((nach.lat * Math.PI) / 180), c1 = Math.cos((von.lat * Math.PI) / 180);
  const f = c0 / c1, dx = (von.lon - nach.lon) * k * c0, dy = (von.lat - nach.lat) * k;
  return (x, y) => [x * f + dx, y + dy];
}

/** Fahrlinie (x, y, z abwechselnd) aus dem eigenen Profil-Maß ins Maß des gemeinsamen Profils */
export function linieUmrechnen(l: Float32Array, von: Ursprung, nach: Ursprung): Float32Array {
  if (von.lat === nach.lat && von.lon === nach.lon) return l;
  const u = umrechnerFuer(von, nach);
  const out = new Float32Array(l.length);
  for (let i = 0; i + 2 < l.length; i += 3) {
    const [x, y] = u(l[i], l[i + 1]);
    out[i] = x;
    out[i + 1] = y;
    out[i + 2] = l[i + 2];
  }
  return out;
}

/** Für die Anzeige: das gemeinsame Profil (Mitte, Höhen, Breite aus allen Beiträgen) plus die eigenen Randsteine */
export function zusammenfuehren(gemeinsam: GemeinsamesProfil, lokal: Streckenprofil | null): Streckenprofil {
  if (!lokal) return gemeinsam;
  // Querneigung: gemessen auf deinem PC (je Streckenanteil – passt auf jede Mitte)
  const quer = gemeinsam.quer ?? lokal.quer;
  return { ...gemeinsam, ...(quer ? { quer } : {}), flaechen: zusammenfassen([...gemeinsam.flaechen, ...lokal.flaechen]) };
}
