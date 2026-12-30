// GSRA – Supabase Edge Function „anruf-verbindung“ (SQL 081 und 084)
// Manche Netze lassen keine direkte Verbindung zwischen zwei Geräten zu (z. B. Mobilfunk auf beiden Seiten). Dann läuft
// ein Anruf über einen Vermittlungs-Server. Diese Funktion holt dafür kurzlebige Zugangsdaten – nur für Leute, die in
// genau diesem Moment in einem Anruf sind und deren Rahmen (je Abo-Stufe, SQL 084) noch reicht.
//
// Einrichten (macht ihr selbst, erst dann wird die Funktion benutzt):
//  1. Bei Cloudflare unter Realtime → TURN Server einen Schlüssel anlegen. Kennung und Token in Supabase unter
//     Edge Functions → Secrets eintragen: CLOUDFLARE_TURN_KEY_ID und CLOUDFLARE_TURN_TOKEN
//  2. In der Datenbank einschalten:  update public.gsra_werte set zahl = 1 where name = 'anruf_relay';
//  Wieder aus: denselben Wert auf 0 setzen.
//
// Sicherheit:
//  * Die Funktion fragt die Datenbank im Namen der angemeldeten Person (anruf_weg_holen) und hat selbst keine Sonderrechte.
//    Dort stehen alle Regeln: Anmeldung, Sperre, laufender Anruf, Grenzen je 10 Minuten und Tag, Rahmen je Stufe.
//  * Der dauerhafte Schlüssel bleibt hier; das Gerät bekommt nur Zugangsdaten, die nach 3 Stunden ablaufen. Lange Anrufe
//    holen sich rechtzeitig neue.
//  * Der Anbieter bekommt eine zufällige Kennung, die jeden Monat wechselt – keine Namen, keine Kontonummern.
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });

const GUELTIG_S = 3 * 3600;
const GRUENDE: Record<string, [string, number]> = {
  aus: ["Der Vermittler ist noch nicht eingerichtet.", 503],
  kein_anruf: ["Du bist gerade in keinem Anruf.", 403],
  zu_oft: ["Zu viele Verbindungsversuche. Bitte warte ein paar Minuten.", 429],
  spaeter: ["Die geschützte Verbindung ist gerade nicht möglich.", 429],
};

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
    const anmeldung = req.headers.get("Authorization") || "";
    if (!/^Bearer\s+\S+/i.test(anmeldung)) return json({ error: "Bitte melde dich an." }, 401);
    const schluessel = Deno.env.get("CLOUDFLARE_TURN_KEY_ID")?.trim() ?? "", geheim = Deno.env.get("CLOUDFLARE_TURN_TOKEN")?.trim() ?? "";
    if (!/^[\w-]{8,80}$/.test(schluessel) || !geheim) return json({ error: GRUENDE.aus[0] }, GRUENDE.aus[1]);

    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: anmeldung } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.rpc("anruf_weg_holen");
    if (error) {
      // Abgelaufene Anmeldung, Gast oder gesperrtes Konto
      if (/PGRST30|28000|42501|P0001/.test(error.code ?? "")) return json({ error: "Bitte melde dich an." }, 401);
      throw new Error(`Datenbank ${error.code ?? ""}`);
    }
    if (data?.ok !== true) { const [text, status] = GRUENDE[data?.grund] ?? GRUENDE.spaeter; return json({ error: text }, status); }

    const res = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${schluessel}/credentials/generate-ice-servers`, {
      method: "POST",
      headers: { Authorization: `Bearer ${geheim}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ttl: GUELTIG_S, customIdentifier: String(data.kennung) }),
      signal: AbortSignal.timeout(8000),
    });
    const iceServers = res.ok ? saeubern((await res.json())?.iceServers) : [];
    if (!iceServers.some((e) => e.credential)) {
      console.error("Vermittler antwortet nicht wie erwartet:", res.status);
      return json({ error: "Der Vermittler ist gerade nicht erreichbar." }, 502);
    }
    return json({ iceServers, bild: data.bild === true, gueltig: GUELTIG_S });
  } catch (e) {
    console.error("anruf-verbindung:", e instanceof Error ? e.message : "unbekannter Fehler");
    return json({ error: "Die Verbindung konnte nicht vorbereitet werden." }, 500);
  }
});
