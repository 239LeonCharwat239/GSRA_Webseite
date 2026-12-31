// GSRA-Seiten ohne Internet (Wunsch 30.12.: „dass man die App vielleicht sogar auch offline nutzen kann“).
// Ein Service Worker legt die Seiten, Skripte und Bilder der Webseite auf dem PC ab. Das tut er nur in der GSRA-App
// (supabase-client.js meldet ihn mit „?offline“ an). Im Browser zeigt er nur Mitteilungen (sw-mitteilung.ts), sonst nichts.
//  * Mit Internet gilt immer das Neueste aus dem Netz. Nur was einen eindeutigen Namen trägt (/assets/…), kommt gleich vom PC.
//  * Ohne Internet, oder wenn das Netz 8 Sekunden schweigt, kommt die abgelegte Fassung.
//  * Persönliche Daten liegen hier nie, nur die öffentlichen Dateien der Webseite.
// Welche Dateien es gibt, sagt offline.json (schreibt der Build, vite.config.ts). Geladen wird nur, was sich geändert hat.
import "./sw-mitteilung";

interface Ereignis extends Event { waitUntil(f: Promise<unknown>): void }
interface Anfrage extends Ereignis { request: Request; respondWith(r: Promise<Response>): void }
interface Post extends Ereignis { data: unknown }
interface Arbeiter {
  location: Location; navigator: { onLine: boolean };
  skipWaiting(): Promise<void>; clients: { claim(): Promise<void> };
  addEventListener(art: "install" | "activate", f: (e: Ereignis) => void): void;
  addEventListener(art: "fetch", f: (e: Anfrage) => void): void;
  addEventListener(art: "message", f: (e: Post) => void): void;
}
interface Liste { dateien: [name: string, summe: string][]; fremd: string[] }

const ich = self as unknown as Arbeiter, OFFLINE = new URL(ich.location.href).searchParams.has("offline");
const LAGER = "gsra-seiten-1", STAND = "/offline-stand", GEDULD_MS = 8000, NACHSEHEN_MS = 6 * 3_600_000;
/** Nicht über den Service Worker: Web-Ansicht der App, große Lackierungen, er selbst und seine Liste */
const AUSSEN_VOR = /^\/(telemetrie(\/|$)|lack\/|sw\.js|offline\.json|admin)/;
/** Bausteine von außen (Schrift-Symbole, Datenbank-Zugang), die sicher abgelegt sind. Alles andere holt der Browser selbst:
 *  Dürfte der Service Worker sie einmal nicht laden, stünde die Seite sonst ohne sie da */
const abgelegt = new Set<string>();

const lager = () => caches.open(LAGER);
const fremdMerken = lager().then(async (l) => { for (const r of await l.keys()) if (!r.url.startsWith(ich.location.origin)) abgelegt.add(r.url); }).catch(() => {});

/** Seiten liegen ohne „?…“ und mit „.html“ im Lager: Alle Fassungen einer Seite sind dieselbe Datei */
function schluessel(url: URL, seite: boolean): string {
  if (!seite) return url.pathname;
  const p = url.pathname === "/" ? "/index.html" : url.pathname;
  return /\.\w+$/.test(p) ? p : `${p}.html`;
}
const aus = async (name: string) => (await lager()).match(name, { ignoreVary: true });

async function netzZuerst(r: Request, name: string): Promise<Response> {
  if (!ich.navigator.onLine) { const da = await aus(name); if (da) return da; }
  let uhr = 0;
  const netz = fetch(r).then(async (a) => {
    if (a.ok && a.type === "basic" && !a.redirected) await (await lager()).put(name, a.clone()).catch(() => {}); // Speicher voll: dann eben ohne
    return a;
  });
  const geduld = new Promise<null>((ok) => { uhr = setTimeout(() => ok(null), GEDULD_MS) as unknown as number; });
  try {
    const a = await Promise.race([netz, geduld]);
    if (a) return a;
    return (await aus(name)) ?? (await netz);
  } catch (e) {
    const da = await aus(name);
    if (da) return da;
    throw e; // nichts abgelegt: Die App zeigt ihre eigene Offline-Ansicht
  } finally { clearTimeout(uhr); }
}
async function lagerZuerst(r: Request, name: string): Promise<Response> {
  return (await aus(name)) ?? netzZuerst(r, name);
}

ich.addEventListener("install", (e) => e.waitUntil(ich.skipWaiting()));
ich.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const n of await caches.keys()) if (n.startsWith("gsra-seiten-") && n !== LAGER) await caches.delete(n);
  await ich.clients.claim();
})()));

ich.addEventListener("fetch", (e) => {
  const r = e.request;
  if (!OFFLINE || r.method !== "GET" || r.headers.has("range")) return;
  const url = new URL(r.url);
  if (url.origin !== ich.location.origin) {
    if (abgelegt.has(r.url)) e.respondWith(aus(r.url).then((da) => da ?? fetch(r)));
    return;
  }
  if (AUSSEN_VOR.test(url.pathname)) return;
  const seite = r.mode === "navigate";
  if (!seite && !/\.(js|css|png|jpe?g|webp|svg|woff2?|json|ico)$/i.test(url.pathname)) return;
  const name = schluessel(url, seite);
  e.respondWith(url.pathname.startsWith("/assets/") ? lagerZuerst(r, name) : netzZuerst(r, name));
});

/** Alles ablegen, was seit dem letzten Mal neu ist – höchstens alle sechs Stunden und nacheinander, das stört beim Fahren nicht */
let laeuft: Promise<void> | null = null;
async function bereithalten(): Promise<void> {
  await fremdMerken;
  const l = await lager(), alt = (await (await l.match(STAND))?.json().catch(() => null)) as { am: number; summen: Record<string, string> } | null;
  if (alt && Date.now() - alt.am < NACHSEHEN_MS) return;
  const a = await fetch("/offline.json", { cache: "no-store" });
  if (!a.ok) return;
  const liste = (await a.json()) as Liste, summen: Record<string, string> = {};
  let alles = true;
  for (const [name, summe] of liste.dateien) {
    const pfad = `/${name.split("/").map(encodeURIComponent).join("/")}`;
    if (alt?.summen[name] === summe && (await l.match(pfad))) { summen[name] = summe; continue; }
    try {
      const d = await fetch(pfad, { cache: "no-cache" });
      if (!d.ok || d.redirected) throw new Error(String(d.status));
      await l.put(pfad, d);
      summen[name] = summe;
    } catch { alles = false; }
  }
  for (const url of liste.fremd) {
    if (abgelegt.has(url)) continue;
    try { const d = await fetch(url, { mode: "cors", credentials: "omit" }); if (d.ok) { await l.put(url, d); abgelegt.add(url); } } catch { /* dann aus dem gewöhnlichen Zwischenspeicher */ }
  }
  // Alte Fassungen weg, aber erst, wenn die neuen vollständig da sind
  if (alles) {
    const gibt = new Set(liste.dateien.map(([n]) => `/${n}`));
    for (const r of await l.keys()) { const u = new URL(r.url); if (u.origin === ich.location.origin && u.pathname.startsWith("/assets/") && !gibt.has(decodeURIComponent(u.pathname))) await l.delete(r); }
  }
  await l.put(STAND, new Response(JSON.stringify({ am: alles ? Date.now() : 0, summen })));
}
ich.addEventListener("message", (e) => {
  if (!OFFLINE || e.data !== "bereithalten") return;
  e.waitUntil((laeuft ??= bereithalten().catch(() => {}).finally(() => { laeuft = null; })));
});
export {};
