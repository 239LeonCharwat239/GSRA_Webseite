// GSRA – Supabase Edge Function „mitteilungen“ (SQL 089)
// Bringt Nachrichten, Anrufe und Erinnerungen auf die Geräte der Mitglieder, auch wenn die Webseite zu ist (Web-Push).
// Wer was bekommt, entscheidet allein die Datenbank (push_holen). Hier wird nur verschlüsselt und verschickt.
//
//  * Aufruf durch die Datenbank (pg_net), höchstens alle 3 Sekunden für die ganze Plattform. Ein Lauf bleibt ein paar
//    Sekunden wach und nimmt mit, was inzwischen dazukommt – so kostet es bei 100 und bei 5 Millionen Mitgliedern gleich viel.
//  * „Verify JWT“ bleibt an. Die Funktion gibt keine Daten zurück – egal, wer sie wie oft aufruft.
//  * Jede Mitteilung ist Ende-zu-Ende verschlüsselt (RFC 8291): Der Mitteilungs-Dienst des Browsers sieht weder Text noch Namen.
//  * Das Schlüsselpaar für den Absender (VAPID, RFC 8292) erzeugt der erste Lauf selbst; der geheime Teil liegt in der
//    Datenbank, nur für den Server lesbar. Es ist nichts einzutragen. Optionales Secret: SITE_URL.
import { createClient } from "jsr:@supabase/supabase-js@2";

// ==== Web-Push: Anfang (tests/ui/mitteilungen.test.mjs prüft diesen Teil mit den Beispielwerten aus RFC 8291) ====
type Bytes = Uint8Array<ArrayBuffer>;
const text = (s: string): Bytes => new TextEncoder().encode(s) as Bytes;
const b64 = (b: ArrayBuffer | Uint8Array): string => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const roh = (s: string): Bytes => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const zusammen = (...teile: Uint8Array[]): Bytes => { const aus = new Uint8Array(teile.reduce((n, t) => n + t.length, 0)); let i = 0; for (const t of teile) { aus.set(t, i); i += t.length; } return aus; };
async function hmac(schluessel: Bytes, daten: Bytes): Promise<Bytes> {
  const k = await crypto.subtle.importKey("raw", schluessel, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, daten));
}

/** Inhalt für genau ein Gerät verschlüsseln (aes128gcm). „fest“ nur für die Prüfung mit den Beispielwerten */
async function verschluesseln(klar: Bytes, geraet: string, geheim: string, fest?: { paar: CryptoKeyPair; salz: Bytes }): Promise<Bytes> {
  const paar = fest?.paar ?? (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const salz = fest?.salz ?? crypto.getRandomValues(new Uint8Array(16));
  const ua = roh(geraet), as = new Uint8Array(await crypto.subtle.exportKey("raw", paar.publicKey)), eins = Uint8Array.of(1);
  const uaKey = await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const gemeinsam = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, paar.privateKey, 256));
  const ikm = await hmac(await hmac(roh(geheim), gemeinsam), zusammen(text("WebPush: info\0"), ua, as, eins));
  const prk = await hmac(salz, ikm);
  const cek = (await hmac(prk, zusammen(text("Content-Encoding: aes128gcm\0"), eins))).slice(0, 16);
  const nonce = (await hmac(prk, zusammen(text("Content-Encoding: nonce\0"), eins))).slice(0, 12);
  const k = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const chiffre = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, k, zusammen(klar, Uint8Array.of(2))));
  return zusammen(salz, Uint8Array.of(0, 0, 16, 0), Uint8Array.of(as.length), as, chiffre);
}

/** Ausweis des Absenders für einen Mitteilungs-Dienst, 12 Stunden gültig (VAPID) */
async function ausweis(dienst: string, oeffentlich: string, geheim: JsonWebKey, seite: string, jetzt = Date.now()): Promise<string> {
  const kopf = b64(text(JSON.stringify({ typ: "JWT", alg: "ES256" }))), inhalt = b64(text(JSON.stringify({ aud: dienst, exp: Math.floor(jetzt / 1000) + 12 * 3600, sub: seite })));
  const k = await crypto.subtle.importKey("jwk", geheim, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const u = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, text(`${kopf}.${inhalt}`));
  return `vapid t=${kopf}.${inhalt}.${b64(u)}, k=${oeffentlich}`;
}
/** Nur die Dienste der Browser aufrufen (dieselbe Regel steht in der Datenbank) */
const ERLAUBT = /^https:\/\/(fcm\.googleapis\.com|[a-z0-9]+\.google\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com|[a-z0-9-]+\.push\.apple\.com)\/[!-~]+$/;

interface Was { art: string; titel: string; text: string; marke: string; ziel: string; kennwort?: string; verpasst?: boolean }
/** Wie lange und wie dringend: Ein Anruf nützt nach 30 Sekunden nichts mehr, eine Nachricht darf einen Tag warten */
function versandArt(was: Was): Record<string, string> {
  const anruf = was.art === "anruf";
  return { TTL: anruf ? "30" : "86400", Urgency: anruf || was.art === "anruf-ende" ? "high" : "normal", Topic: b64(text(was.marke)).slice(-32) };
}
// ==== Web-Push: Ende ====

interface Geraet { id: string; art: string; adresse: string; schluessel: string; geheim: string }
interface Auftrag { was: Was; geraete: Geraet[] }

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const warten = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const LAUF_MS = 24_000, RUHIG_MS = 5_000, GLEICHZEITIG = 40;

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Nur POST erlaubt." }, 405);
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
    const seite = (Deno.env.get("SITE_URL") || "https://gsra-webseite.vercel.app").replace(/\/+$/, "");

    let { data: s } = await admin.rpc("push_schluessel_lesen");
    if (!s?.oeffentlich) {
      const paar = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
      const neu = await admin.rpc("push_schluessel_legen", { _oeffentlich: b64(await crypto.subtle.exportKey("raw", paar.publicKey)), _geheim: await crypto.subtle.exportKey("jwk", paar.privateKey) });
      if (neu.error || !neu.data?.oeffentlich) { console.error("Mitteilungen: Schlüssel lässt sich nicht ablegen", neu.error?.message ?? ""); return json({ ok: false }, 500); }
      s = neu.data;
    }

    const ausweise = new Map<string, Promise<string>>(), start = Date.now();
    let gesendet = 0, zuletzt = Date.now();
    while (Date.now() - start < LAUF_MS) {
      const { data, error } = await admin.rpc("push_holen", { _max: 200 });
      if (error) { console.error("Mitteilungen:", error.message); return json({ ok: false }, 500); }
      const liste = (data?.liste ?? []) as Auftrag[], weg: string[] = [], gut: string[] = [], schlecht: string[] = [];
      const alle = liste.flatMap((a) => a.geraete.filter((g) => g.art === "web" && ERLAUBT.test(g.adresse)).map((g) => ({ was: a.was, g }))); // android/ios: folgt mit der Handy-App
      for (let i = 0; i < alle.length; i += GLEICHZEITIG) {
        await Promise.all(alle.slice(i, i + GLEICHZEITIG).map(async ({ was, g }) => {
          try {
            const dienst = new URL(g.adresse).origin;
            if (!ausweise.has(dienst)) ausweise.set(dienst, ausweis(dienst, s.oeffentlich, s.geheim, seite));
            const r = await fetch(g.adresse, {
              method: "POST", redirect: "error", signal: AbortSignal.timeout(8000), body: await verschluesseln(text(JSON.stringify(was)), g.schluessel, g.geheim),
              headers: { ...versandArt(was), Authorization: await ausweise.get(dienst)!, "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream" },
            });
            await r.body?.cancel();
            if (r.ok) gut.push(g.id);
            else if (r.status === 404 || r.status === 410) weg.push(g.id); // Gerät hat die Mitteilungen abgeschaltet
            else schlecht.push(g.id);
          } catch { schlecht.push(g.id); }
        }));
      }
      if (alle.length) await admin.rpc("push_ergebnis", { _weg: weg, _ok: gut, _fehler: schlecht });
      gesendet += gut.length;
      if (liste.length) { zuletzt = Date.now(); if (liste.length >= 200) continue; }
      // Kommt gleich noch etwas (Anruf klingelt nach, jemand war gerade noch am PC)? Dann darauf warten, sonst Schluss
      const naechste = typeof data?.naechste === "number" ? data.naechste * 1000 : Infinity;
      if (Date.now() - zuletzt > RUHIG_MS && naechste > LAUF_MS - (Date.now() - start)) break;
      await warten(Math.max(300, Math.min(1500, naechste)));
    }
    return json({ ok: true, gesendet });
  } catch (e) {
    console.error("mitteilungen:", e instanceof Error ? e.message : "unbekannter Fehler");
    return json({ ok: false }, 500);
  }
});
