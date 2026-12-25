// Runden im eigenen GSRA-Konto (SQL 068, Wunsch 05.12.: „Runden im Konto – auf dem Handy und dem Laptop anschauen,
// mit 3D und Analyse, nicht nur am Renn-PC“). Die Eckdaten stehen in der Tabelle konto_runden (nur die eigenen sind
// lesbar), die Messpunkte als gepackte Datei <Nutzer-ID>/runde-<id>.bin im privaten Speicher „runden“.
// Auf einem anderen Gerät holt die App die Runden in ihr Rundenarchiv – Vergleich, Diagramme und 3D laufen dann genau
// wie mit Runden vom eigenen PC. Die Datenbank prüft Person, Zwei-Faktor, Grenzen und Dateinamen; hier wird zusätzlich
// jede geholte Datei streng geprüft (Größe, Aufbau, nur endliche Zahlen), bevor sie ins Archiv kommt.
import { probeFehlt } from "./abo.ts";
import { sb, serverMeldung } from "./konto.ts";
import { nassStufe } from "./naesse.ts";
import { lackFelder, linieOk, vorfallFeld, type ArchivRunde } from "./rundenarchiv.ts";
import type { VorfallStelle } from "./ausflug.ts";
import { bewegungAlsText, bewegungAusText } from "./bewegung.ts";
import { querAlsText, querAusText } from "./querneigung.ts";
import { fahrwerkAlsText, fahrwerkAusText, type Fahrwerk } from "./fahrwerk.ts";
import { ordnen, zurueckordnen } from "./ordnen.ts";
import { bedingungenPruefen, type Bedingungen, type Flaeche } from "./runden.ts";

const SPEICHER = "runden";
const MAGIC_ALT = 0x31525347; // „GSR1“ (little endian): Messpunkte unverändert hintereinander, bis 24.12.2026 – bleibt lesbar
const MAGIC = 0x32525347; // „GSR2“: Messpunkte und Linie geordnet (ordnen.ts), gepackt nur noch halb so groß
const KOPF = 16;
export const MAX_KONTO_PUNKTE = 12_000;
/** höchstens so groß ist der Zusatz (Randsteine, Bedingungen, Bewegung, Querneigung, Fahrwerk) */
const MAX_ZUSATZ = 64 * 1024;
/** entpackt höchstens so viel (schützt vor „Zip-Bomben“): Kopf + 12.000 Punkte × 8 Werte + Linie + Zusatz */
export const MAX_ENTPACKT = KOPF + MAX_KONTO_PUNKTE * 8 * 4 + 3003 * 4 + MAX_ZUSATZ;
export const MAX_DATEI = 1_572_864;

export type KontoRunde = {
  id: number; strecke: string; fahrzeug: string | null; laengeM: number | null; datum: string; nr: number; zeit: number; gueltig: boolean; punkte: number;
};

/** Schlüssel einer Runde über Geräte hinweg (Strecke, Datum, Rundennummer) */
export const rundenSchluessel = (r: { strecke: string; datum: string; nr: number }) => `${r.strecke}|${new Date(r.datum).toISOString()}|${r.nr}`;

/** Demo-Runden (ausgedachte Strecke „GSRA-Testring (Demo)“) gehören nie ins Konto (Fund 06.12.: sie kamen mit hoch) */
export const istDemoRunde = (r: { strecke: string; fahrzeug?: string | null; sitzung?: string | null }) =>
  r.sitzung === "Demo" || /\(Demo\)\s*$/.test(r.strecke) || r.strecke === "Demo-Strecke" || r.fahrzeug === "Demo-GT3";

/** Fehler, bei denen weitere Versuche jetzt nichts bringen (Limit, Anmeldung, Sperre) – dann später weiter */
export const sperrFehler = (meldung: string) => /zu viele|höchstens 300|anmelden|gesperrt|zwei-faktor|nicht erlaubt/i.test(meldung);

/**
 * Reihenfolge fürs Hochladen (Wunsch 06.12.: alle Strecken müssen ins Konto): je Strecke und Auto zuerst die schnellste
 * gültige Runde, dann abwechselnd zwischen den Strecken – so kommt jede Strecke früh dran, auch wenn ein Limit greift.
 * Innerhalb einer Strecke: die 5 schnellsten gültigen, dann die neuesten.
 */
export function hochladeReihenfolge<T extends { strecke: string; fahrzeug: string | null; datum: string; zeit: number; gueltig: boolean }>(runden: T[]): T[] {
  const gruppen = new Map<string, T[]>();
  for (const r of runden) {
    const k = `${r.strecke}|${r.fahrzeug ?? ""}`;
    gruppen.set(k, [...(gruppen.get(k) ?? []), r]);
  }
  const reihen = [...gruppen.values()].map((g) => {
    const beste = g.filter((r) => r.gueltig).sort((a, b) => a.zeit - b.zeit).slice(0, 5);
    const rest = g.filter((r) => !beste.includes(r)).sort((a, b) => b.datum.localeCompare(a.datum));
    return [...beste, ...rest];
  }).sort((a, b) => Math.max(...b.map((r) => Date.parse(r.datum) || 0)) - Math.max(...a.map((r) => Date.parse(r.datum) || 0)));
  const aus: T[] = [];
  for (let i = 0; reihen.some((r) => i < r.length); i++) for (const r of reihen) if (i < r.length) aus.push(r[i]);
  return aus;
}

// ---------------------------------------------------------------- Datei (gepackt)
async function strom(daten: Uint8Array, art: CompressionStream | DecompressionStream, max: number): Promise<Uint8Array> {
  const leser = new Blob([daten.slice()]).stream().pipeThrough(art).getReader();
  const teile: Uint8Array[] = [];
  let laenge = 0;
  for (;;) {
    const { done, value } = await leser.read();
    if (done) break;
    laenge += value.length;
    if (laenge > max) {
      await leser.cancel().catch(() => undefined);
      throw new Error("Die Rundendatei ist zu groß.");
    }
    teile.push(value);
  }
  const out = new Uint8Array(laenge);
  let pos = 0;
  for (const t of teile) {
    out.set(t, pos);
    pos += t.length;
  }
  return out;
}

const flaechenPruefen = (f: unknown): Flaeche[] =>
  Array.isArray(f)
    ? f.slice(0, 200).filter((x): x is Flaeche => !!x && typeof x === "object" && ((x as Flaeche).art === "randstein" || (x as Flaeche).art === "neben")
        && Number.isFinite((x as Flaeche).von) && Number.isFinite((x as Flaeche).bis) && (x as Flaeche).von >= 0 && (x as Flaeche).bis <= 1.0001 && (x as Flaeche).von <= (x as Flaeche).bis)
      .map((x) => ({ art: x.art, von: x.von, bis: x.bis, ...(x.seite === 1 || x.seite === -1 ? { seite: x.seite } : {}) }))
    : [];

/** Runde → gepackte Datei: Kopf (Kennung, Anzahl Werte, Linie, Zusatz), Messpunkte, Linie, Zusatz (JSON) */
export async function rundeKodieren(a: Pick<ArchivRunde, "daten" | "bewegung" | "linie" | "flaechen" | "grund" | "bedingungen" | "quer" | "fahrwerk" | "vorfaelle" | "lack" | "nummer">): Promise<Uint8Array> {
  const n = Math.floor(a.daten.length / 8) * 8;
  if (n / 8 < 50 || n / 8 > MAX_KONTO_PUNKTE) throw new Error("Die Runde hat zu wenige oder zu viele Messpunkte.");
  const linie = linieOk(a.linie) ? a.linie : null;
  const bewegung = a.bewegung?.length === n / 4 ? bewegungAlsText(a.bewegung) : undefined;
  const alsJson = (x: object) => new TextEncoder().encode(JSON.stringify(x)), fahrwerk = fahrwerkAlsText(a.fahrwerk);
  const inhalt = { flaechen: flaechenPruefen(a.flaechen ?? []), grund: (a.grund ?? "").slice(0, 80) || null, bedingungen: bedingungenPruefen(a.bedingungen) ?? null, ...lackFelder(a), ...vorfallFeld(a.vorfaelle), ...(bewegung ? { bewegung } : {}), ...(a.quer ? { quer: querAlsText(a.quer) } : {}) };
  let zusatz = alsJson({ ...inhalt, ...(fahrwerk ? { fahrwerk } : {}) });
  if (zusatz.length > MAX_ZUSATZ) zusatz = alsJson(inhalt); // sehr lange Runde: lieber ohne Fahrwerk als eine Datei, die sich nicht mehr lesen lässt
  const roh = new Uint8Array(KOPF + n * 4 + (linie?.length ?? 0) * 4 + zusatz.length);
  const kopf = new DataView(roh.buffer);
  kopf.setUint32(0, MAGIC, true);
  kopf.setUint32(4, n, true);
  kopf.setUint32(8, linie?.length ?? 0, true);
  kopf.setUint32(12, zusatz.length, true);
  roh.set(ordnen(new Uint8Array(a.daten.buffer, a.daten.byteOffset, n * 4), 8), KOPF);
  if (linie) roh.set(ordnen(new Uint8Array(linie.buffer, linie.byteOffset, linie.length * 4), 3), KOPF + n * 4);
  roh.set(zusatz, KOPF + n * 4 + (linie?.length ?? 0) * 4);
  const gepackt = await strom(roh, new CompressionStream("gzip"), MAX_DATEI);
  return gepackt;
}

const bewegungFeld = (b: Float32Array | undefined): { bewegung?: Float32Array } => (b ? { bewegung: b } : {});

/** Gepackte Datei → Messpunkte, Linie, Randsteine. Wirft bei allem, was nicht genau passt. */
export async function rundeDekodieren(datei: Uint8Array): Promise<{ daten: Float32Array; bewegung?: Float32Array; linie?: Float32Array; flaechen: Flaeche[]; grund: string | null; bedingungen?: Bedingungen; quer?: Float32Array; fahrwerk?: Fahrwerk; vorfaelle?: VorfallStelle[]; lack?: string; nummer?: string }> {
  if (datei.length > MAX_DATEI) throw new Error("Die Rundendatei ist zu groß.");
  const roh = await strom(datei, new DecompressionStream("gzip"), MAX_ENTPACKT);
  if (roh.length < KOPF) throw new Error("Die Rundendatei ist beschädigt.");
  const kopf = new DataView(roh.buffer, roh.byteOffset, roh.length);
  const art = kopf.getUint32(0, true), n = kopf.getUint32(4, true), nl = kopf.getUint32(8, true), nz = kopf.getUint32(12, true);
  if ((art !== MAGIC && art !== MAGIC_ALT) || n % 8 !== 0 || n / 8 < 50 || n / 8 > MAX_KONTO_PUNKTE || (nl !== 0 && nl !== 3003) || nz > MAX_ZUSATZ
    || roh.length !== KOPF + n * 4 + nl * 4 + nz) {
    throw new Error("Die Rundendatei ist beschädigt.");
  }
  const teil = (von: number, werte: number, zeile: number) => {
    const b = roh.slice(von, von + werte * 4); // eigener, ausgerichteter Speicher
    return new Float32Array((art === MAGIC ? zurueckordnen(b, zeile) : b).buffer);
  };
  const daten = teil(KOPF, n, 8);
  // Fund 06.12.: Echte Runden kennen nicht überall die Fahrtrichtung (r = NaN) – das ist erlaubt. Ort, Zeit und Tempo
  // müssen stimmen; bei Pedalen, Gang und Lenkung wird Unsinn zu 0 (vorher fiel die ganze Runde still weg).
  for (let i = 0; i < n; i++) {
    if (Number.isFinite(daten[i])) continue;
    const spalte = i % 8;
    if (spalte === 7) daten[i] = NaN;
    else if (spalte >= 3) daten[i] = 0;
    else throw new Error("Die Rundendatei enthält ungültige Werte.");
  }
  const linie = nl ? teil(KOPF + n * 4, nl, 3) : undefined;
  let zusatz: { flaechen?: unknown; grund?: unknown; bedingungen?: unknown; lack?: unknown; nummer?: unknown; bewegung?: unknown; quer?: unknown; fahrwerk?: unknown; vorfaelle?: unknown } = {};
  try {
    zusatz = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(roh.subarray(KOPF + n * 4 + nl * 4))) as typeof zusatz;
  } catch {
    throw new Error("Die Rundendatei ist beschädigt.");
  }
  const quer = querAusText(zusatz?.quer), fahrwerk = fahrwerkAusText(zusatz?.fahrwerk);
  return {
    daten, ...(quer ? { quer } : {}), ...(fahrwerk ? { fahrwerk } : {}),
    ...(linie && linieOk(linie) ? { linie } : {}),
    flaechen: flaechenPruefen(zusatz?.flaechen),
    grund: typeof zusatz?.grund === "string" ? zusatz.grund.slice(0, 80) : null,
    ...(bedingungenPruefen(zusatz?.bedingungen) ? { bedingungen: bedingungenPruefen(zusatz?.bedingungen) } : {}),
    ...lackFelder(zusatz), ...vorfallFeld(zusatz?.vorfaelle),
    ...bewegungFeld(bewegungAusText(zusatz?.bewegung, n / 8)),
  };
}

// ---------------------------------------------------------------- Konto
async function ich(): Promise<string> {
  const { data } = await sb().auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error("Bitte melde dich an.");
  return id;
}

const text = (s: unknown, max: number) => (typeof s === "string" ? s.slice(0, max) : "");

/** Eigene Runden im Konto (nur Eckdaten), neueste zuerst */
export async function kontoRunden(): Promise<KontoRunde[]> {
  await ich();
  const { data, error } = await sb().from("konto_runden").select("id, strecke, fahrzeug, laenge_m, datum, nr, zeit, gueltig, punkte")
    .order("datum", { ascending: false }).limit(300);
  if (error) throw new Error("Die Runden im Konto ließen sich nicht laden.");
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: Number(r.id), strecke: text(r.strecke, 120), fahrzeug: r.fahrzeug ? text(r.fahrzeug, 120) : null,
    laengeM: Number.isFinite(Number(r.laenge_m)) && r.laenge_m != null ? Number(r.laenge_m) : null,
    datum: text(r.datum, 40), nr: Number(r.nr) || 0, zeit: Number(r.zeit), gueltig: r.gueltig === true, punkte: Number(r.punkte) || 0,
  })).filter((r) => Number.isSafeInteger(r.id) && r.strecke && Number.isFinite(r.zeit) && !Number.isNaN(Date.parse(r.datum)));
}

/** Runde ins Konto: erst die Eckdaten (liefert die Nummer), dann die Datei. „schon-da“ = lag schon im Konto */
export async function kontoRundeHochladen(a: ArchivRunde): Promise<"neu" | "schon-da"> {
  if (istDemoRunde(a)) throw new Error("Demo-Runden kommen nicht ins Konto.");
  const uid = await ich();
  const punkte = Math.floor(a.daten.length / 8);
  // erst packen (kann scheitern), dann die Zeile anlegen – sonst bliebe eine Zeile ohne Datei zurück
  const datei = await rundeKodieren(a);
  const laenge = a.laengeM != null && a.laengeM >= 200 && a.laengeM <= 40000 ? a.laengeM : null;
  const eck = {
    _strecke: a.strecke.slice(0, 120), _fahrzeug: a.fahrzeug?.slice(0, 120) ?? null, _laenge_m: laenge, _datum: new Date(a.datum).toISOString(),
    _nr: Math.max(0, Math.min(100000, Math.round(a.nr) || 0)), _zeit: a.zeit, _gueltig: a.gueltig, _punkte: punkte,
  };
  let { data, error } = await sb().rpc("konto_runde_anlegen", { ...eck, _naesse: nassStufe(a.bedingungen) });
  if (error && probeFehlt(error.message)) ({ data, error } = await sb().rpc("konto_runde_anlegen", eck)); // SQL 078 fehlt noch
  if (error) throw new Error(await serverMeldung(error.message));
  const zeile = (Array.isArray(data) ? data[0] : data) as { runde_id?: unknown; neu?: unknown } | null;
  const id = Number(zeile?.runde_id);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Die Runde ließ sich nicht anlegen.");
  const { error: fehler } = await sb().storage.from(SPEICHER).upload(`${uid}/runde-${id}.bin`, new Blob([datei.slice()], { type: "application/octet-stream" }),
    { contentType: "application/octet-stream", upsert: false });
  if (fehler) {
    // lag schon im Konto (Datei vorhanden) – oder Fehler: neue Eckdaten ohne Datei wieder entfernen
    if (zeile?.neu !== true) return "schon-da";
    await sb().from("konto_runden").delete().eq("id", id);
    throw new Error(await serverMeldung(/row-level|policy/i.test(fehler.message) ? "Hochladen nicht erlaubt – bitte lösche ältere Runden." : fehler.message));
  }
  return zeile?.neu === true ? "neu" : "schon-da";
}

/** Runde aus dem Konto holen – als Eintrag fürs Rundenarchiv */
export const kontoRundeHolen = async (r: KontoRunde): Promise<ArchivRunde> => rundendateiHolen(await ich(), r, "Konto");
/** Messpunkte einer Runde laden und streng prüfen; besitzer = Ordner im Speicher (fremde gibt die Datenbank nur im eigenen Team frei) */
export async function rundendateiHolen(besitzer: string, r: Omit<KontoRunde, "punkte">, sitzung: string): Promise<ArchivRunde> {
  const { data, error } = await sb().storage.from(SPEICHER).download(`${besitzer}/runde-${r.id}.bin`);
  if (error || !data) throw new Error(sitzung === "Konto" ? "Die Messpunkte dieser Runde fehlen im Konto." : "Diese Runde ist nicht mehr freigegeben.");
  if (data.size > MAX_DATEI) throw new Error("Die Rundendatei ist zu groß.");
  const d = await rundeDekodieren(new Uint8Array(await data.arrayBuffer()));
  return {
    strecke: r.strecke, fahrzeug: r.fahrzeug, laengeM: r.laengeM, sitzung, datum: new Date(r.datum).toISOString(), nr: r.nr, zeit: r.zeit,
    gueltig: r.gueltig, grund: d.grund, daten: d.daten, ...bewegungFeld(d.bewegung), flaechen: d.flaechen, ...(d.linie ? { linie: d.linie } : {}), ...(d.bedingungen ? { bedingungen: d.bedingungen } : {}),
    ...(d.quer ? { quer: d.quer } : {}), ...(d.fahrwerk ? { fahrwerk: d.fahrwerk } : {}), ...vorfallFeld(d.vorfaelle), ...lackFelder(d),
  };
}

/** Runde aus dem Konto löschen (Datei und Eckdaten) */
export async function kontoRundeLoeschen(r: KontoRunde): Promise<void> {
  const uid = await ich();
  await sb().storage.from(SPEICHER).remove([`${uid}/runde-${r.id}.bin`]);
  const { error } = await sb().from("konto_runden").delete().eq("id", r.id);
  if (error) throw new Error("Die Runde ließ sich nicht löschen.");
}
