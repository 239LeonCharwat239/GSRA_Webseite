// Runden, die nicht dir gehören (SQL 078, Wunsch 24.12.): die deiner Teamkollegen (Alliance) und die GSRA-Referenzrunden (Pole).
//  * Sie liegen nur im Speicher und nur als Referenz im Vergleich – nie im Rundenarchiv, Fahrtenbuch, Training oder Konto, nie in
//    der optimalen Runde und nie in einem geteilten Link.
//  * Was fehlt, bleibt leer: Eine GSRA-Referenz enthält Tempo, Gas, Bremse und Gang, aber weder Lenkung noch Fahrlinie.
//  * Wer was sehen darf, prüft die Datenbank; hier wird jede Antwort noch einmal auf Form und Grenzen geprüft.
import { sb, serverMeldung } from "./konto.ts";
import { rundendateiHolen } from "./konto-runden.ts";
import { fahrbahnVon, type Fahrbahn } from "./naesse.ts";
import { referenzGanz } from "./referenz.ts";
import { alsRunde, type ArchivRunde } from "./rundenarchiv.ts";
import type { Runde } from "./runden.ts";

export type Herkunft = { art: "team" | "referenz"; /** eindeutig, damit dieselbe Runde nur einmal geladen wird */ schluessel: string; /** Name aus dem Team; bei Referenzen leer (anonym) */ wer: string };
const HERKUNFT = new WeakMap<Runde, Herkunft>();
/** Woher kommt diese Runde? null = deine eigene (oder ein geteilter Vergleich) */
export const herkunft = (r: Runde | null | undefined): Herkunft | null => (r ? HERKUNFT.get(r) ?? null : null);
/** GSRA-Referenz: ohne Lenkung und Fahrtrichtung */
export const ohneLenkung = (r: Runde | null | undefined): boolean => herkunft(r)?.art === "referenz";

export type TeamMitglied = { id: string; name: string; teilt: boolean };
export type TeamStand = { team: boolean; teile: boolean; mitglieder: TeamMitglied[] };
export type TeamRunde = { id: number; person: string; name: string; strecke: string; fahrzeug: string | null; laengeM: number | null; datum: string; nr: number; zeit: number; naesse: number | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const text = (x: unknown, max: number) => (typeof x === "string" ? x.replace(/\p{Cc}/gu, " ").trim().slice(0, max) : "");
const nameVon = (x: unknown) => text(x, 40) || "Ohne Namen";

export function standLesen(d: unknown): TeamStand {
  const o = (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
  const mitglieder = (Array.isArray(o.mitglieder) ? o.mitglieder : []).slice(0, 20).flatMap((m: Record<string, unknown> | null) =>
    m && typeof m.id === "string" && UUID.test(m.id) ? [{ id: m.id, name: nameVon(m.name), teilt: m.teilt === true }] : []);
  return { team: o.team === true, teile: o.teile === true, mitglieder };
}
export function teamRundenLesen(d: unknown): TeamRunde[] {
  return (Array.isArray(d) ? d : []).slice(0, 300).map((r: Record<string, unknown>) => ({
    id: Number(r?.runde_id), person: text(r?.person, 36), name: nameVon(r?.name), strecke: text(r?.strecke, 120), fahrzeug: text(r?.fahrzeug, 120) || null,
    laengeM: r?.laenge_m != null && Number(r.laenge_m) > 0 ? Number(r.laenge_m) : null, datum: text(r?.datum, 40), nr: Number(r?.nr) || 0, zeit: Number(r?.zeit),
    naesse: Number(r?.naesse) >= 1 && Number(r?.naesse) <= 7 ? Number(r?.naesse) : null,
  })).filter((r) => Number.isSafeInteger(r.id) && r.id > 0 && UUID.test(r.person) && r.strecke && r.zeit > 0 && r.zeit < 3601 && !Number.isNaN(Date.parse(r.datum)));
}

/** Bin ich in einem Alliance-Team, teile ich, wer teilt noch? null = nicht zu erreichen */
export async function teamStand(): Promise<TeamStand | null> {
  const { data, error } = await sb().rpc("team_runden_stand", {});
  return error ? null : standLesen(data);
}
export async function teamTeilen(an: boolean): Promise<boolean> {
  const { data, error } = await sb().rpc("team_runden_teilen", { _an: an });
  if (error) throw new Error(await serverMeldung(error.message));
  return data === true;
}
/** Gültige Runden des Teams auf einer Strecke: je Person, Auto und Nässe die fünf schnellsten */
export async function teamRunden(strecke: string): Promise<TeamRunde[]> {
  const { data, error } = await sb().rpc("team_runden", { _strecke: strecke });
  if (error) throw new Error(await serverMeldung(error.message));
  return teamRundenLesen(data);
}

/** Je Person eine Runde: dasselbe Auto wie deins zuerst, sonst ihre schnellste – schnellste Person vorn */
export function teamWahl(alle: readonly TeamRunde[], auto: string | null, g: Fahrbahn): TeamRunde[] {
  const je = new Map<string, TeamRunde>();
  for (const r of alle) {
    if ((fahrbahnVon(r.naesse) ?? "trocken") !== g) continue;
    const b = je.get(r.person), passt = (x: TeamRunde) => Number(x.fahrzeug === auto);
    if (!b || passt(r) > passt(b) || (passt(r) === passt(b) && r.zeit < b.zeit)) je.set(r.person, r);
  }
  return [...je.values()].sort((a, b) => Number(b.fahrzeug === auto) - Number(a.fahrzeug === auto) || a.zeit - b.zeit);
}

export type Geladen = { runde: Runde; info: ArchivRunde };
const merken = (runde: Runde, info: ArchivRunde, h: Herkunft): Geladen => {
  HERKUNFT.set(runde, h);
  return { runde, info };
};
export const teamSchluessel = (r: { id: number }) => `t${r.id}`;
/** Runde eines Teamkollegen laden. Die GPS-Linie liegt im Maß seines Streckenprofils und bleibt weg – die Linie wird wie bei
 *  geteilten Vergleichen aus Tempo und Fahrtrichtung bestimmt */
export async function teamRundeHolen(r: TeamRunde): Promise<Geladen> {
  const info = await rundendateiHolen(r.person, { ...r, gueltig: true }, "Team");
  return merken({ ...alsRunde(info), linie: undefined }, info, { art: "team", schluessel: teamSchluessel(r), wer: r.name });
}
export const refSchluessel = (id: string) => `r${id}`;
export async function referenzHolen(id: string): Promise<Geladen> {
  const d = await referenzGanz(id);
  const runde: Runde = {
    nr: 0, zeit: d.zeit, gueltig: true, grund: null, sprit: null, spritEnde: null, inBox: false, punkte: d.punkte, flaechen: [],
    ...(d.naesse ? { bedingungen: { sprit: null, streckeTemp: null, luftTemp: null, reifenRunden: null, naesse: d.naesse } } : {}),
  };
  const info: ArchivRunde = { strecke: d.strecke, fahrzeug: d.fahrzeug, laengeM: d.laengeM, sitzung: "Referenz", datum: new Date().toISOString(), nr: 0, zeit: d.zeit, gueltig: true, grund: null, daten: new Float32Array(0) };
  return merken(runde, info, { art: "referenz", schluessel: refSchluessel(id), wer: "" });
}
