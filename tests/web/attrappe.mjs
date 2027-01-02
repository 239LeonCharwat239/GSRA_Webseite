// Mock-Server für Browser-Tests der Webseite („gsra-mock-test“ in .claude/launch.json):  node tests/web/attrappe.mjs [Port]
//
// Liefert die Seiten aus dem Hauptordner (TypeScript-Module werden beim Ausliefern übersetzt) und tauscht das
// Supabase-Skript gegen eine Attrappe aus (attrappe-supabase.js): Alles läuft im Speicher des Browsers, die echte
// Datenbank wird nie berührt. Nur auf diesem Rechner erreichbar.
//   ?als=gast | mitglied | admin   (merkt sich der Browser-Tab; Standard: mitglied)
//   /farbwelten.js                 (Farbwelten der App für tests/web/hover-pruefung.js)
//   /vermittler.json?gueltig=60    (Zugangsdaten für den Test-Vermittler der Anrufe, vermittler.ts; /vermittler-stand.json: was lief darüber)
import http from "node:http";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { extname, join, normalize, resolve, sep } from "node:path";
import { seitenVariablen, WELTEN } from "../../app/src/farbwelt.ts";
import { vermittlerStand, zugangAusstellen } from "./vermittler.ts";
import { ablagePfad } from "../../api/download.js";

const HIER = import.meta.dirname, WURZEL = resolve(HIER, "../.."), PORT = Number(process.argv[2] ?? process.env.PORT ?? 8765);
const ART = { ".html": "text/html", ".js": "text/javascript", ".ts": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".webp": "image/webp", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
// nichts ausliefern, was nicht zur Webseite gehört (auch nicht auf dem eigenen Rechner)
const GESPERRT = /(^|[\\/])(\.|(node_modules|supabase|tests|app|dist)[\\/]|privat)/;

/** Farbwelten der App für hover-pruefung.js: window.FARBWELTEN["rennrot-hell"] = { modus, werte } */
const farbwelten = () => Object.fromEntries(Object.entries(WELTEN).flatMap(([n, w]) => ["dunkel", "hell", "schwarz"].map((modus) => [`${n}-${modus}`, { modus, werte: seitenVariablen(w.beruehrt, w.aktion, modus === "hell") }])));

const server = http.createServer(async (anfrage, antwort) => {
  const pfad = decodeURIComponent(new URL(anfrage.url ?? "/", "http://x").pathname);
  const senden = (status, art, inhalt) => {
    antwort.writeHead(status, { "Content-Type": /^(text|application)/.test(art) ? `${art}; charset=utf-8` : art, "Cache-Control": "no-store" });
    antwort.end(inhalt);
  };
  try {
    if (pfad === "/vermittler.json") return senden(200, "application/json", JSON.stringify(await zugangAusstellen(Number(new URL(anfrage.url ?? "/", "http://x").searchParams.get("gueltig")) || 600)));
    if (pfad === "/vermittler-stand.json") return senden(200, "application/json", JSON.stringify(vermittlerStand()));
    if (pfad.startsWith("/download/")) return ablagePfad(pfad.slice(10)) ? senden(200, "text/plain", "Attrappe: Hier lädt auf der echten Seite die Datei") : senden(404, "text/plain", "nicht gefunden"); // dieselben Namen wie api/download.js, ohne Zugriff ins Netz
    if (pfad === "/farbwelten.js") return senden(200, "text/javascript", `window.FARBWELTEN = ${JSON.stringify(farbwelten())};`);
    if (pfad === "/attrappe-supabase.js" || /^\/[a-z]+-pruefung\.js$/.test(pfad)) return senden(200, "text/javascript", await readFile(join(HIER, pfad.slice(1))));
    if (pfad === "/mediabunny.mjs") return senden(200, "text/javascript", await readFile(join(WURZEL, "node_modules/mediabunny/dist/bundles/mediabunny.min.mjs")));
    if (/^\/three\.(module|core)\.js$/.test(pfad)) return senden(200, "text/javascript", await readFile(join(WURZEL, "node_modules/three/build", pfad.slice(1)))); // 3D-Ansicht der Lackierungen
    let name = normalize(pfad === "/" ? "index.html" : /^\/sw(\.js|-mitteilung)$/.test(pfad) ? `src${pfad.replace(/\.js$/, "")}.ts` : pfad.slice(1)); // Der Service Worker gilt nur vom Hauptordner aus für alle Seiten
    if (!extname(name)) name += /^src[\\/]/.test(name) ? ".ts" : ".html"; // Module ohne Endung (macht sonst Vite)
    const datei = resolve(WURZEL, name);
    if (!datei.startsWith(WURZEL + sep) || GESPERRT.test(name)) return senden(404, "text/plain", "nicht gefunden");
    const art = ART[extname(name)] ?? "application/octet-stream";
    let inhalt = await readFile(datei);
    if (extname(name) === ".ts") inhalt = stripTypeScriptTypes(inhalt.toString("utf8"), { mode: "transform" }).replace(/from "mediabunny"/g, 'from "/mediabunny.mjs"').replace(/from "three"/g, 'from "/three.module.js"');
    if (extname(name) === ".html") {
      inhalt = inhalt.toString("utf8").replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase[^>]*><\/script>/g, '<script src="/attrappe-supabase.js"></script>');
    }
    senden(200, art, inhalt);
  } catch (e) {
    senden(e?.code === "ENOENT" ? 404 : 500, "text/plain", e?.code === "ENOENT" ? "nicht gefunden" : String(e?.message ?? e));
  }
});
server.listen(PORT, "127.0.0.1", () => console.log(`Mock-Server: http://localhost:${PORT}/ (echte Datenbank wird nicht berührt)`));
