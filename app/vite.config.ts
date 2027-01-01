// GSRA-App: Oberfläche (Vite). Tauri lädt im fertigen Programm den Ordner dist/.
import { defineConfig } from "vite";
import { resolve } from "node:path";
import { existsSync, readFileSync } from "node:fs";

// Gemeinsame Bausteine mit der Webseite (z. B. die Ladeanimation) liegen in ../src – nur genau diese Dateien
// darf die Entwicklungs-Vorschau zusätzlich ausliefern, sonst nichts außerhalb des App-Ordners.
const GEMEINSAM = ["../src/ladeanimation.ts", "../src/stint-messwerte.ts", "../src/hinweise.ts", "../src/lichtpunkt.ts",
  "../src/klaenge.ts", "../src/klaenge-arbeiter.ts", "../src/klaenge-rechnen.ts",
  "../src/sprache.ts", "../sprache-start.js", "../src/sprache"].map((d) => resolve(import.meta.dirname, d));

// Nur Entwicklungs-Vorschau: Aufzeichnungen aus ../privat-testdaten (nie im Repository, nie im fertigen Programm)
// unter /__privat/<datei>.gsra ausliefern – damit lassen sich echte Rennen am Laptop abspielen (?wiedergabe=…);
// ebenso Telemetrie-Dateien <datei>.ibt für den Import (?ibt=…).
const PRIVAT = resolve(import.meta.dirname, "../privat-testdaten");
const privatAufzeichnungen = {
  name: "gsra-privat-aufzeichnungen",
  apply: "serve" as const,
  configureServer(server: { middlewares: { use: (pfad: string, f: (req: { url?: string }, res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (b?: Uint8Array | string) => void }) => void) => void } }) {
    server.middlewares.use("/__privat/", (req, res) => {
      const name = decodeURIComponent((req.url ?? "").replace(/^\//, "").split("?")[0]);
      const datei = resolve(PRIVAT, name);
      if (!/^[\w.-]+\.(gsra|ibt)$/.test(name) || !datei.startsWith(PRIVAT) || !existsSync(datei)) {
        res.statusCode = 404;
        return res.end("nicht gefunden");
      }
      res.setHeader("Content-Type", "application/octet-stream");
      res.end(readFileSync(datei));
    });
  },
};

// Nur Entwicklungs-Vorschau: die Hover-Prüfung der Webseite auch in der App laden (tests/web/hover-pruefung.js)
const hoverPruefung = {
  name: "gsra-hover-pruefung",
  apply: "serve" as const,
  configureServer(server: { middlewares: { use: (pfad: string, f: (req: unknown, res: { setHeader: (k: string, v: string) => void; end: (b?: Uint8Array | string) => void }) => void) => void } }) {
    server.middlewares.use("/__pruefung/hover-pruefung.js", (_req, res) => {
      res.setHeader("Content-Type", "text/javascript");
      res.end(readFileSync(resolve(import.meta.dirname, "../tests/web/hover-pruefung.js")));
    });
  },
};

export default defineConfig(({ mode }) => ({
  root: import.meta.dirname,
  plugins: [privatAufzeichnungen, hoverPruefung],
  clearScreen: false,
  server: { port: 1420, strictPort: true, fs: { allow: [import.meta.dirname, ...GEMEINSAM] } },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
    assetsInlineLimit: 0, // keine data:-Skripte, passt zur strengen CSP
    // anzeigen.html = das durchsichtige Fenster über iRacing (anzeigen.rs), anruf.html = das kleine Fenster bei einem Anruf
    // (anruffenster.rs) – nur in der App, nicht in der Web-Ansicht
    rollupOptions: { input: ["index.html", ...(mode === "web" ? [] : ["anzeigen.html", "anruf.html"])].map((d) => resolve(import.meta.dirname, d)) },
  },
}));
