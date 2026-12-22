// Aufzeichnungen im eigenen GSRA-Konto (SQL 063, Wunsch 29.11.): Gefahren wird auf dem einen Rechner, ausgewertet auf
// dem anderen – ohne gemeinsamen Ordner und ohne gemeinsames OneDrive. Die App lädt die Datei in einen privaten Speicher
// (nur der eigene Ordner, höchstens 20 Dateien à 50 MB); auf dem anderen Rechner holt die App sie mit derselben
// Anmeldung wieder ab. Die Datenbank prüft Ordner, Dateinamen, Anzahl und Zwei-Faktor.
import { sb, serverMeldung } from "./konto.ts";

const SPEICHER = "aufzeichnungen";
export const MAX_BYTES = 50 * 1024 * 1024;

export type KontoAufzeichnung = { name: string; pfad: string; groesse: number; datum: string | null };

async function ich(): Promise<string> {
  const { data } = await sb().auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error("Bitte melde dich in der App an.");
  return id;
}

/** Dateiname wie in der Datenbank verlangt: aufzeichnung-<Buchstaben/Ziffern/Bindestriche>.gsra */
export function kontoName(roh: string): string {
  const kern = roh.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/\.gsra$/i, "").replace(/^aufzeichnung-/i, "").replace(/[^A-Za-z0-9-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
  return `aufzeichnung-${kern || "sitzung"}.gsra`;
}

export async function hochladen(name: string, daten: Uint8Array): Promise<string> {
  if (daten.length > MAX_BYTES) throw new Error("Die Aufzeichnung ist größer als 50 MB.");
  const pfad = `${await ich()}/${kontoName(name)}`;
  const { error } = await sb().storage.from(SPEICHER).upload(pfad, new Blob([daten.slice()], { type: "application/octet-stream" }), { contentType: "application/octet-stream", upsert: false });
  if (error) throw new Error(await serverMeldung(/row-level|policy/i.test(error.message) ? "Hochladen nicht erlaubt – höchstens 20 Aufzeichnungen im Konto, bitte lösche alte." : error.message));
  return pfad;
}

export async function liste(): Promise<KontoAufzeichnung[]> {
  const id = await ich();
  const { data, error } = await sb().storage.from(SPEICHER).list(id, { limit: 50, sortBy: { column: "created_at", order: "desc" } });
  if (error) throw new Error(error.message);
  return (data ?? []).filter((d) => d.name.endsWith(".gsra")).map((d) => ({
    name: d.name, pfad: `${id}/${d.name}`,
    groesse: Number((d.metadata as { size?: unknown } | null)?.size ?? 0),
    datum: d.created_at ?? null,
  }));
}

export async function holen(pfad: string): Promise<Uint8Array> {
  const { data, error } = await sb().storage.from(SPEICHER).download(pfad);
  if (error || !data) throw new Error(error?.message ?? "Herunterladen hat nicht geklappt.");
  return new Uint8Array(await data.arrayBuffer());
}

export async function loeschen(pfad: string): Promise<void> {
  const { error } = await sb().storage.from(SPEICHER).remove([pfad]);
  if (error) throw new Error(error.message);
}
