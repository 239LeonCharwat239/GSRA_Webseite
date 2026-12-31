// GSRA – Build der Webseite mit Vite (Entscheidung 22.11.2026, siehe CLAUDE.md)
//
// Vercel baut bei jedem Push mit „npm run build“ und veröffentlicht NUR den Ordner dist/ –
// Datenbank-Skripte, Tests, Server-Funktionen und Einstellungen sind damit nicht mehr öffentlich abrufbar.
//
// Übergang auf TypeScript, Seite für Seite:
//  * Neue Dateien sind TypeScript-Module (<script type="module" src="…ts">); Vite übersetzt, verkleinert und
//    versieht sie mit einem eindeutigen Namen (assets/name-HASH.js), Browser dürfen sie daher lange zwischenspeichern.
//  * Noch nicht umgestellte Skripte („klassische“ <script src="…js">) gehen unverändert mit – wie bisher.
import { createLogger, defineConfig, type Plugin } from "vite";
import { createHash } from "node:crypto";
import { cpSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = import.meta.dirname;
const dateien = readdirSync(ROOT);
const seiten = dateien.filter((f) => f.endsWith(".html"));
// Klassische Skripte und Dateien, die per Name im Code stehen (z. B. das Logo im Login-Fenster)
const unveraendert = [...dateien.filter((f) => f.endsWith(".js")), "GSRA_Logo_ohne Hintergrund.png", "manifest.webmanifest", ...readdirSync(resolve(ROOT, "app-symbole")).map((f) => `app-symbole/${f}`)];

function klassischeDateien(): Plugin {
  return {
    name: "gsra-klassische-dateien",
    apply: "build",
    generateBundle() {
      for (const datei of unveraendert) {
        this.emitFile({ type: "asset", fileName: datei, source: readFileSync(resolve(ROOT, datei)) });
      }
    },
  };
}

/** Die GSRA-Lackierungen (lack/, rund 75 MB): kopiert statt durch den Bau gereicht, das spart Arbeitsspeicher.
 *  Neue Bilder kommen in einen neuen Ordner (lack/2/), denn Browser behalten diese Dateien ein Jahr (vercel.json) */
function lackOrdner(): Plugin {
  return { name: "gsra-lack-ordner", apply: "build", closeBundle() { cpSync(resolve(ROOT, "lack"), resolve(ROOT, "dist/lack"), { recursive: true }); } };
}

/** offline.json für den Service Worker (src/sw.ts): alle Dateien der Webseite mit Prüfsumme und die Bausteine von außen.
 *  Nicht dabei: Verwaltung, große Bilder (über 400 KB) und die Lackierungen – die braucht ohne Internet niemand. */
const FREMD = ["solid-900", "brands-400", "regular-400"].map((s) => `https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/webfonts/fa-${s}.woff2`);
function offlineListe(): Plugin {
  return {
    name: "gsra-offline-liste",
    apply: "build",
    enforce: "post",
    generateBundle: {
      order: "post",
      handler(_, buendel) {
        const fremd = new Set(FREMD), dateien: [string, string][] = [];
        for (const [name, d] of Object.entries(buendel)) {
          const inhalt = d.type === "chunk" ? d.code : d.source;
          if (/^(sw\.js|admin|lack\/)|\.map$/.test(name) || (!/\.(html|js|css)$/.test(name) && inhalt.length > 400_000)) continue;
          dateien.push([name, createHash("sha256").update(inhalt).digest("hex").slice(0, 12)]);
          if (name.endsWith(".html")) for (const m of String(inhalt).matchAll(/(?:src|href)="(https:\/\/(?:cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com)\/[^"]+\.(?:js|css))"/g)) fremd.add(m[1]);
        }
        this.emitFile({ type: "asset", fileName: "offline.json", source: JSON.stringify({ dateien: dateien.sort((a, b) => a[0].localeCompare(b[0])), fremd: [...fremd] }) });
      },
    },
  };
}

/** „Als App aufs Handy“ (30.12.): Verweise auf Manifest und Symbole in jede Seite. Hier an einer Stelle statt in 40 Dateien */
function alsApp(): Plugin {
  return {
    name: "gsra-als-app",
    transformIndexHtml: {
      order: "post",
      handler: () => [
        { tag: "link", attrs: { rel: "manifest", href: "/manifest.webmanifest" }, injectTo: "head" },
        { tag: "link", attrs: { rel: "apple-touch-icon", href: "/app-symbole/gsra-180.png" }, injectTo: "head" },
        { tag: "meta", attrs: { name: "theme-color", content: "#0b0c10" }, injectTo: "head" },
        { tag: "meta", attrs: { name: "apple-mobile-web-app-title", content: "GSRA" }, injectTo: "head" },
      ],
    },
  };
}

// Klassische Skripte kann Vite nicht bündeln – das ist gewollt (siehe oben); nur dieser Hinweis wird ausgeblendet,
// alle anderen Warnungen bleiben sichtbar
const logger = createLogger();
const warn = logger.warn.bind(logger);
logger.warn = (msg, options) => {
  if (/can't be bundled without type="module"/.test(msg)) return;
  warn(msg, options);
};

export default defineConfig({
  root: ROOT,
  publicDir: false,
  customLogger: logger,
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
    assetsInlineLimit: 0, // keine eingebetteten data:-Dateien, alles als eigene Datei (passt zur CSP)
    rolldownOptions: {
      input: { ...Object.fromEntries(seiten.map((s) => [s.replace(/\.html$/, ""), resolve(ROOT, s)])), sw: resolve(ROOT, "src/sw.ts") },
      // Der Service Worker braucht einen festen Namen im Hauptordner, sonst gilt er nicht für alle Seiten
      output: { entryFileNames: (c) => (c.name === "sw" ? "sw.js" : "assets/[name]-[hash].js"),
        // 3D-Ansicht der Lackierungen (three.js) und die Werkstatt nach lack/: so lädt sie nur, wer sie öffnet, und nie der Vorrat für offline
        chunkFileNames: (c) => `${/^(lack-3d|werkstatt)/.test(c.name) ? "lack" : "assets"}/[name]-[hash].js` },
    },
  },
  plugins: [klassischeDateien(), lackOrdner(), alsApp(), offlineListe()],
});
