// GSRA – Supabase Edge Function „anruf-verbindung“ (SQL 081)
// Manche Netze lassen keine direkte Verbindung zwischen zwei Geräten zu (z. B. Mobilfunk auf beiden Seiten). Dann läuft
// ein Anruf über einen Vermittlungs-Server. Diese Funktion holt dafür kurzlebige Zugangsdaten – nur für Leute, die in
// genau diesem Moment in einem Anruf sind.
//
// Einrichten (macht ihr selbst, erst dann wird die Funktion benutzt):
//  1. Beim Anbieter einen TURN-Schlüssel anlegen. Kennung und Token in Supabase unter Edge Functions → Secrets eintragen:
//     CLOUDFLARE_TURN_KEY_ID und CLOUDFLARE_TURN_TOKEN
//  2. In der Datenbank einschalten:  update public.gsra_werte set zahl = 1 where name = 'anruf_relay';
//  Wieder aus: denselben Wert auf 0 setzen.
//
// Sicherheit:
//  * Wer fragt, entscheidet allein die Anmeldung (geprüft von Supabase). Ohne laufenden Anruf gibt es nichts.
//  * Der dauerhafte Schlüssel bleibt hier; das Gerät bekommt nur Zugangsdaten, die nach 12 Stunden ablaufen.
//  * Höchstens 12 Abfragen in 10 Minuten je Konto. Es wird nichts über Personen an den Anbieter geschickt oder protokolliert.
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });

const GUELTIG_S = 12 * 3600; // auch ein Langstreckenrennen soll nicht abreißen
const FENSTER_MS = 10 * 60 * 1000;
const HOECHSTENS = 12;
const abfragen = new Map<string, number[]>();

/** Nur Adressen und Zugangsdaten weitergeben, die wie erwartet aussehen. Port 53 sperren Browser, das kostet nur Wartezeit */
function saeubern(roh: unknown): { urls: string[]; username?: string; credential?: string }[] {
  const liste = (Array.isArray(roh) ? roh : [roh]).filter((e) => e && typeof e === "object") as Record<string, unknown>[];
  return liste.map((e) => {
    const urls = (Array.isArray(e.urls) ? e.urls : [e.urls]).filter((u): u is string => typeof u === "string" && /^(stun|turns?):[\w.-]+(:\d{1,5})?(\?transport=(udp|tcp))?$/.test(u) && !/:53(\?|$)/.test(u));
    return { urls, ...(typeof e.username === "string" && typeof e.credential === "string" ? { username: e.username, credential: e.credential } : {}) };
  }).filter((e) => e.urls.length);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Nur POST erlaubt." }, 405);
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: { user } } = await admin.auth.getUser(token);
    if (!user) return json({ error: "Bitte melde dich an." }, 401);

    const jetzt = Date.now(), bisher = (abfragen.get(user.id) ?? []).filter((t) => jetzt - t < FENSTER_MS);
    if (bisher.length >= HOECHSTENS) return json({ error: "Zu viele Verbindungsversuche. Bitte warte ein paar Minuten." }, 429);
    abfragen.set(user.id, [...bisher, jetzt]);
    if (abfragen.size > 5000) for (const [id, zeiten] of abfragen) if (jetzt - zeiten[zeiten.length - 1] > FENSTER_MS) abfragen.delete(id);

    const [{ data: wert }, { data: dabei, error }] = await Promise.all([
      admin.from("gsra_werte").select("zahl").eq("name", "anruf_relay").maybeSingle(),
      admin.from("anruf_teilnehmer").select("anruf_id").eq("user_id", user.id).eq("dabei", true).gt("zuletzt", new Date(jetzt - 90_000).toISOString()).limit(1),
    ]);
    if (error) throw new Error(error.message);
    const schluessel = Deno.env.get("CLOUDFLARE_TURN_KEY_ID") ?? "", geheim = Deno.env.get("CLOUDFLARE_TURN_TOKEN") ?? "";
    if (!(Number(wert?.zahl) >= 1) || !/^[\w-]{8,80}$/.test(schluessel) || !geheim) return json({ error: "Der Vermittler ist noch nicht eingerichtet." }, 503);
    if (!dabei?.length) return json({ error: "Du bist gerade in keinem Anruf." }, 403);

    const res = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${schluessel}/credentials/generate-ice-servers`, {
      method: "POST",
      headers: { Authorization: `Bearer ${geheim}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ttl: GUELTIG_S }),
      signal: AbortSignal.timeout(8000),
    });
    const iceServers = res.ok ? saeubern((await res.json())?.iceServers) : [];
    if (!iceServers.some((e) => e.credential)) {
      console.error("Vermittler antwortet nicht wie erwartet:", res.status);
      return json({ error: "Der Vermittler ist gerade nicht erreichbar." }, 502);
    }
    return json({ iceServers });
  } catch (e) {
    console.error("anruf-verbindung:", e instanceof Error ? e.message : "unbekannter Fehler");
    return json({ error: "Die Verbindung konnte nicht vorbereitet werden." }, 500);
  }
});
