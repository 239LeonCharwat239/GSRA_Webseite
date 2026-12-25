// KI-Renningenieur in der App: schickt die gemessenen Fakten an die Server-Funktion „renningenieur“ (SQL 052/053)
// und bekommt Funkspruch, Antwort auf eine Rückfrage oder die Nachbesprechung im eingestellten Stil zurück.
//  * Nur angemeldet (die Anmeldung der App, Zwei-Faktor bestätigt). Sonst bleibt es bei den Ansagen aus Vorlagen.
//  * Klappt etwas nicht (offline, Grenze, noch nicht eingerichtet), bleibt die Vorlage stehen – ohne Fehlermeldung
//    mitten im Rennen. Nach „noch nicht eingerichtet“ fragt die App in dieser Sitzung nicht weiter nach.
//  * Grenzen sind unsichtbar (Entscheidung 24.11.): Die App zeigt keine Kontingente an.
import { SUPABASE_ANON_KEY, SUPABASE_URL, sb } from "./konto.ts";
import { amSatzende } from "./kuerzen.ts";

export type KiArt = "funk" | "nachbesprechung" | "frage" | "analyse";
export type Merken = { art: "staerke" | "schwaeche" | "ziel"; text: string };
export type KiErgebnis = { text: string; merken?: Merken[] } | { fehler: string; grund: string };
export type KiChat = { frage: string; verlauf: Array<{ wer: "fahrer" | "ingenieur"; text: string }> };

let eingerichtet = true;
let pauseAlle = 0;
const pauseArt = new Map<KiArt, number>();

export function kiVerfuegbar(art: KiArt = "funk"): boolean {
  const jetzt = Date.now();
  return eingerichtet && jetzt >= pauseAlle && jetzt >= (pauseArt.get(art) ?? 0);
}

export type Persoenlichkeit = { name: string; art: string; stimme: "ruhig" | "energisch" | "tief" | "hell"; sprache: string };
const STIMMEN = ["ruhig", "energisch", "tief", "hell"] as const;
const ARTEN = ["kumpel", "profi", "motivator", "knapp", "locker"] as const;

/** Name, Art, Stimmlage und Sprache des eigenen Renningenieurs (eingestellt auf der Webseite); null = nicht angemeldet */
export async function persoenlichkeitLaden(): Promise<Persoenlichkeit | null> {
  const { data } = await sb().auth.getSession();
  const ich = data.session?.user.id;
  if (!ich) return null;
  const { data: e } = await sb().from("race_engineer_settings").select("name, art, stimme, sprache").eq("user_id", ich).maybeSingle();
  const roh = (e ?? {}) as { name?: unknown; art?: unknown; stimme?: unknown; sprache?: unknown };
  return {
    name: typeof roh.name === "string" && roh.name.trim() ? roh.name.trim().slice(0, 24) : "Kim",
    art: ARTEN.find((a) => a === roh.art) ?? "kumpel",
    stimme: STIMMEN.find((s) => s === roh.stimme) ?? "ruhig",
    sprache: typeof roh.sprache === "string" && /^([a-z]{2}|auto)$/.test(roh.sprache) ? roh.sprache : "de",
  };
}

/** Erkenntnisse aus der Nachbesprechung ins eigene Gedächtnis des Renningenieurs (SQL 054); Fehler sind egal */
export async function merkenSpeichern(liste: Merken[]): Promise<number> {
  let gespeichert = 0;
  for (const m of liste.slice(0, 2)) {
    const { error } = await sb().rpc("race_engineer_learn", { _art: m.art, _text: m.text });
    if (!error) gespeichert++;
  }
  return gespeichert;
}

/** Der Server nimmt höchstens 12.000 Zeichen Lage (seit 22.12., vorher 8.000): wird es knapp, fällt zuerst die Liste
 *  aller Kurven des Vergleichs weg (die größten Verluste bleiben) – lieber etwas weniger Detail als gar keine Antwort */
export function lageBegrenzen(lage: Record<string, unknown>, max = 11_500): Record<string, unknown> {
  if (JSON.stringify(lage).length <= max) return lage;
  const v = lage.vergleich;
  if (v && typeof v === "object" && "alle_kurven" in v) {
    const { alle_kurven: _weg, ...rest } = v as Record<string, unknown>;
    lage = { ...lage, vergleich: rest };
    if (JSON.stringify(lage).length <= max) return lage;
  }
  // dann der Platzverlauf der Rennanalyse (die Zahlen zum Verkehr bleiben)
  const vk = lage.verkehr;
  if (vk && typeof vk === "object" && "platz_nach_runde" in vk) {
    const { platz_nach_runde: _p, ...rest } = vk as Record<string, unknown>;
    lage = { ...lage, verkehr: rest };
  }
  // zuletzt ganze Blöcke, das Entbehrlichste zuerst
  for (const k of ["veranstaltung", "letzte_runden", "im_schnitt_verlust", "fahrwerk", "vergleich", "zweikaempfe", "feld", "uebungsplan"]) {
    if (JSON.stringify(lage).length <= max) break;
    if (k in lage) { const { [k]: _w, ...rest } = lage; lage = rest; }
  }
  return lage;
}

export async function kiFragen(art: KiArt, lageRoh: Record<string, unknown>, chat?: KiChat, max?: number): Promise<KiErgebnis> {
  const lage = lageBegrenzen(lageRoh, max);
  if (!eingerichtet) return { fehler: "Der KI-Renningenieur ist noch nicht eingerichtet.", grund: "einrichtung" };
  if (!kiVerfuegbar(art)) return { fehler: "Kurze Pause.", grund: "grenze" };
  const { data } = await sb().auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { fehler: "Bitte melde dich in der App an.", grund: "anmeldung" };
  const body = chat
    ? { art, lage, frage: chat.frage.slice(0, 7000), verlauf: chat.verlauf.slice(-8).map((b) => ({ wer: b.wer, text: b.text.slice(0, 2000) })) }
    : { art, lage };
  let antwort: Response;
  try {
    antwort = await fetch(`${SUPABASE_URL}/functions/v1/renningenieur`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(art === "funk" ? 15_000 : art === "frage" ? 30_000 : 80_000),
    });
  } catch {
    return { fehler: "Keine Verbindung zum Renningenieur.", grund: "netz" };
  }
  // Ist die Server-Funktion noch auf dem alten Stand (8.000 Zeichen), einmal mit weniger Daten versuchen
  if (antwort.status === 413 && max == null) return kiFragen(art, lageRoh, chat, 7600);
  const daten = (await antwort.json().catch(() => ({}))) as { text?: unknown; fehler?: unknown; grund?: unknown; merken?: unknown };
  if (antwort.ok && typeof daten.text === "string" && daten.text.trim()) {
    const merken = Array.isArray(daten.merken)
      ? daten.merken.slice(0, 10).flatMap((m): Merken[] => {
          const e = m as { art?: unknown; text?: unknown };
          const art = (["staerke", "schwaeche", "ziel"] as const).find((a) => a === e?.art);
          return art && typeof e.text === "string" && e.text.trim().length >= 2 ? [{ art, text: e.text.trim().slice(0, 200) }] : [];
        }).slice(0, 2)
      : [];
    return { text: amSatzende(daten.text, 2400), merken };
  }
  const grund = typeof daten.grund === "string" ? daten.grund : String(antwort.status);
  if (antwort.status === 503 && grund === "einrichtung") eingerichtet = false;
  if (antwort.status === 429) {
    // Minute: kurz alle warten; Tagesgrenze: nur diese Art; Monat/Deckel: alle eine Weile
    if (grund === "minute") pauseAlle = Date.now() + 60_000;
    else if (grund === "tag") pauseArt.set(art, Date.now() + 60 * 60_000);
    else pauseAlle = Date.now() + 30 * 60_000;
  }
  return { fehler: typeof daten.fehler === "string" ? daten.fehler.slice(0, 200) : "Der Renningenieur ist gerade nicht erreichbar.", grund };
}

/** Gedächtnis verdichten (SQL 062, Wunsch 28.11.): ab 10 eigenen Einträgen fasst der Renningenieur sie zusammen –
 *  Wichtiges bleibt, Doppeltes und Überholtes fällt weg; was die Person selbst eingetragen hat, bleibt immer.
 *  Läuft still nach der Nachbesprechung; Antwort: Anzahl der verdichteten Einträge oder null (nicht nötig/Fehler). */
export async function gedaechtnisVerdichten(): Promise<number | null> {
  const { data } = await sb().auth.getSession();
  const token = data.session?.access_token;
  if (!token || !eingerichtet) return null;
  try {
    const antwort = await fetch(`${SUPABASE_URL}/functions/v1/renningenieur`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
      body: JSON.stringify({ art: "gedaechtnis", lage: {} }),
      signal: AbortSignal.timeout(70_000),
    });
    const d = (await antwort.json().catch(() => ({}))) as { anzahl?: unknown };
    return antwort.ok && typeof d.anzahl === "number" ? d.anzahl : null;
  } catch {
    return null;
  }
}