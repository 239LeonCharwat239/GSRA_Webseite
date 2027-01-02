// @ts-check
// Downloads über die eigene Adresse: https://gsra-webseite.vercel.app/download/… (Wunsch 01.01.: Niemand soll beim
// Herunterladen, bei der Update-Suche oder beim Laden der Stimmen sehen, wo unsere Dateien liegen).
//
// Ablauf: Diese kleine Server-Funktion fragt den Ablageort selbst und leitet nur zur fertigen, zeitlich begrenzten
// Datei-Adresse weiter. Die enthält keinen Namen. Die Datei selbst läuft nicht über unseren Server (kostet also nichts).
// Ausnahme „latest.json“ (Update-Suche der App): Der Inhalt kommt von hier, mit unserer Adresse statt der Ablage.
//
// Sicherheit: nur die vier Muster unten, nie eine freie Adresse; weitergeleitet wird nur zu ZIEL_HOSTS. Ob ein Update
// echt ist, prüft die App weiterhin selbst (Signatur), bei Stimmen Größe und SHA-256.
// Ist die Ablage privat, steht in Vercel die Umgebungsvariable GSRA_ABLAGE_SCHLUESSEL (nur Lesen, nur dieses eine Archiv).
// JavaScript mit Typen im Kommentar statt .ts: Der Webserver übersetzt die Datei sonst mit unserer tsconfig.json, und die
// ist für Vite gedacht (nur prüfen, nicht übersetzen). Geprüft wird sie in tests/ui/download.test.mjs.

const ABLAGE = "https://github.com/239LeonCharwat239/GSRA_Webseite/releases";
const SCHNITTSTELLE = "https://api.github.com/repos/239LeonCharwat239/GSRA_Webseite/releases";
const EIGENE = "https://gsra-webseite.vercel.app/download";
const ZIEL_HOSTS = new Set(["release-assets.githubusercontent.com", "objects.githubusercontent.com"]);

/** Erlaubter Name → Pfad in der Ablage; alles andere gibt es nicht
 * @param {string} datei @returns {string | null} */
export function ablagePfad(datei) {
  if (/^(GSRA-Setup\.exe(\.sha256)?|latest\.json)$/.test(datei)) return `latest/download/${datei}`;
  if (/^app-v\d{1,3}\.\d{1,4}\.\d{1,6}\/GSRA-Setup\.exe$/.test(datei)) return `download/${datei}`;
  if (/^stimmen-paket-\d{1,4}\/[a-z0-9-]{1,40}\.stimme$/.test(datei)) return `download/${datei}`;
  return null;
}

/** In der Update-Auskunft unsere Adresse statt der Ablage nennen @param {string} text */
export const eigeneAdressen = (text) => text.replaceAll(`${ABLAGE}/download/`, `${EIGENE}/`);

/** @param {number} status @param {string} text */
const meldung = (status, text) =>
  new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

/** Nur eine fertige, verschlüsselte Datei-Adresse bei ZIEL_HOSTS gilt @param {string | null} adresse @returns {string | null} */
function gueltigesZiel(adresse) {
  try {
    const ziel = new URL(adresse ?? "");
    return ziel.protocol === "https:" && ZIEL_HOSTS.has(ziel.hostname) ? ziel.href : null;
  } catch { return null; }
}

/** Private Ablage: mit dem Lese-Schlüssel aus den Umgebungsvariablen nach der fertigen Adresse fragen. Der Schlüssel geht nur
 * an SCHNITTSTELLE, nie an das Ziel der Weiterleitung und nie in eine Antwort oder Meldung.
 * @param {string} pfad @param {string} schluessel @returns {Promise<string | null>} */
async function zielMitSchluessel(pfad, schluessel) {
  const teile = pfad.split("/"), name = teile[teile.length - 1];
  const fassung = teile[0] === "latest" ? "latest" : `tags/${teile[1]}`;
  /** @param {string} accept */
  const kopf = (accept) => ({ Accept: accept, Authorization: `Bearer ${schluessel}`, "User-Agent": "gsra-download", "X-GitHub-Api-Version": "2022-11-28" });
  const a = await fetch(`${SCHNITTSTELLE}/${fassung}`, { headers: kopf("application/vnd.github+json"), redirect: "error", signal: AbortSignal.timeout(8000) });
  if (!a.ok) return null;
  /** @type {{ assets?: { id: number, name: string }[] }} */
  const auskunft = await a.json();
  const nummer = auskunft.assets?.find((d) => d.name === name)?.id;
  if (!Number.isSafeInteger(nummer)) return null;
  const b = await fetch(`${SCHNITTSTELLE}/assets/${nummer}`, { headers: kopf("application/octet-stream"), redirect: "manual", signal: AbortSignal.timeout(8000) });
  return gueltigesZiel(b.headers.get("location"));
}

/** Öffentliche Ablage: den Weiterleitungen folgen, höchstens vier Schritte @param {string} pfad @returns {Promise<string | null>} */
async function zielOffen(pfad) {
  let adresse = `${ABLAGE}/${pfad}`;
  for (let schritt = 0; schritt < 4; schritt++) {
    const a = await fetch(adresse, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(8000) });
    const weiter = a.headers.get("location");
    if (a.status < 300 || a.status >= 400 || !weiter) return null;
    adresse = new URL(weiter, adresse).href;
    const ziel = gueltigesZiel(adresse);
    if (ziel) return ziel;
    if (!adresse.startsWith(`${ABLAGE}/`)) return null;
  }
  return null;
}

/** @param {Request} anfrage @returns {Promise<Response>} */
export async function GET(anfrage) {
  const u = new URL(anfrage.url, EIGENE);
  const datei = u.searchParams.get("datei") ?? u.pathname.replace(/^\/download\//, "");
  const pfad = ablagePfad(datei);
  if (!pfad) return meldung(404, "Diese Datei gibt es nicht. / File not found.");
  const schluessel = (process.env.GSRA_ABLAGE_SCHLUESSEL ?? "").trim();
  try {
    // Fällt der Schlüssel aus (abgelaufen, gesperrt), gilt der offene Weg; bei privater Ablage endet der in der Meldung unten.
    let ziel = schluessel ? await zielMitSchluessel(pfad, schluessel).catch(() => null) : null;
    const weg = ziel ? "schluessel" : "offen"; // verrät nichts, zeigt beim Prüfen aber, ob der Schlüssel wirkt
    ziel ??= await zielOffen(pfad);
    if (ziel && datei !== "latest.json") {
      return new Response(null, { status: 302, headers: { Location: ziel, "Cache-Control": "public, max-age=0, s-maxage=120", "Referrer-Policy": "no-referrer", "X-GSRA-Weg": weg } });
    }
    const inhalt = ziel ? await fetch(ziel, { redirect: "error", signal: AbortSignal.timeout(8000) }) : null;
    if (inhalt?.ok) {
      return new Response(eigeneAdressen(await inhalt.text()), {
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=0, s-maxage=120", "X-Content-Type-Options": "nosniff", "X-GSRA-Weg": weg },
      });
    }
  } catch { /* unten: gerade nicht erreichbar */ }
  return meldung(502, "Der Download ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal. / Download unavailable, please try again shortly.");
}
export const HEAD = GET;
