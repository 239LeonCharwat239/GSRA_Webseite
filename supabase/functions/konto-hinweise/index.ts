// GSRA – Supabase Edge Function „konto-hinweise“ (SQL 092)
// Schickt eine E-Mail mit Begründung und Einspruchs-Link, wenn ein Konto verwarnt oder gesperrt wurde, und die Antwort auf
// einen Einspruch. Gesperrte Konten können sich nicht anmelden – ohne diese E-Mail erführen sie den Grund nie.
// Was zu verschicken ist, entscheidet die Datenbank (konto_hinweise_lauf); jeder Hinweis geht genau einmal hinaus.
// Aufruf durch den Zeitplan in der Datenbank, nur wenn etwas wartet, mit dem öffentlichen Schlüssel der Webseite.
// „Verify JWT“ bleibt an. Die Funktion gibt keine Daten zurück – egal, wer sie wie oft aufruft.
// Benötigte Secrets (wie bei geraete-hinweise): SMTP_USER und SMTP_PASS, optional SMTP_HOST, SMTP_PORT, SITE_URL.
import { createClient } from "jsr:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

type Hinweis = { id: number; user_id: string; name: string; art: "verwarnung" | "sperre" | "stattgegeben" | "abgelehnt"; bis: string | null; grund: string | null; text: string | null; code: string };

const tag = (iso: string) => new Date(iso).toLocaleDateString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric" });

function mail(h: Hinweis, site: string) {
  const entscheidung = h.art === "verwarnung" ? "du hast vom GSRA-Team eine Verwarnung bekommen."
    : h.art === "sperre" ? (h.bis ? `dein GSRA-Konto ist bis zum ${tag(h.bis)} gesperrt.` : "dein GSRA-Konto ist dauerhaft gesperrt.")
    : h.art === "stattgegeben" ? "wir haben deinem Einspruch stattgegeben." : "wir haben deinen Einspruch geprüft und bleiben bei der Entscheidung.";
  const neu = h.art === "verwarnung" || h.art === "sperre";
  const zeilen = [
    `Hallo ${h.name},`, "", entscheidung, "",
    h.grund && neu ? `Grund: ${h.grund}` : "",
    h.text ? (neu ? `Begründung: ${h.text}` : `Antwort des Teams: ${h.text}`) : "",
    "",
    neu ? "Du siehst das anders? Dann kannst du innerhalb von 6 Monaten Einspruch einlegen. Ein Mensch aus dem Team prüft ihn:" : "",
    neu ? `${site}/login.html#einspruch=${h.code}` : "",
    neu ? "Gib diesen Link nicht weiter, er gehört nur zu deinem Konto." : "",
    "", "Dein GSRA-Team", "Global Simracing Alliance",
  ].filter((zeile, i, alle) => zeile !== "" || alle[i - 1] !== "");
  const betreff = { verwarnung: "Verwarnung zu deinem GSRA-Konto", sperre: "Dein GSRA-Konto ist gesperrt", stattgegeben: "Dein Einspruch wurde angenommen", abgelehnt: "Antwort auf deinen Einspruch" }[h.art];
  return { subject: betreff, text: zeilen.join("\n").replace(/\n{3,}/g, "\n\n") };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Nur POST erlaubt." }, 405);
  try {
    const user = Deno.env.get("SMTP_USER"), pass = Deno.env.get("SMTP_PASS");
    // Erst prüfen, dann abholen: Ohne Zugang zum Postfach bleiben die Hinweise in der Warteschlange
    if (!user || !pass) {
      console.error("Konto-Hinweise: SMTP_USER/SMTP_PASS fehlen – nichts verschickt.");
      return json({ ok: false }, 500);
    }
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data, error } = await admin.rpc("konto_hinweise_lauf");
    if (error) {
      console.error("Konto-Hinweise:", error.message);
      return json({ ok: false }, 500);
    }
    const hinweise: Hinweis[] = Array.isArray(data) ? data : [];
    if (!hinweise.length) return json({ ok: true });
    const port = Number(Deno.env.get("SMTP_PORT") || 465);
    const transporter = nodemailer.createTransport({ host: Deno.env.get("SMTP_HOST") || "smtp.gmail.com", port, secure: port === 465, auth: { user, pass } });
    const site = (Deno.env.get("SITE_URL") || "https://gsra-webseite.vercel.app").replace(/\/+$/, "");
    for (const h of hinweise) {
      try {
        const to = (await admin.auth.admin.getUserById(h.user_id)).data?.user?.email;
        if (!to) continue;
        await transporter.sendMail({ from: `"GSRA" <${user}>`, to, ...mail(h, site) });
      } catch (err) {
        console.error(`Konto-Hinweis ${h.id} nicht verschickt:`, err);
      }
    }
    return json({ ok: true });
  } catch (err) {
    console.error(err);
    return json({ ok: false }, 500);
  }
});
