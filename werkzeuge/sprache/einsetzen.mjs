// Übersetzungen einsetzen. Erst die offenen Texte als Liste festhalten, dann zu jeder Nummer die Übersetzung schreiben:
//   node werkzeuge/sprache/einsetzen.mjs liste <bereich> <liste.json> [--rest]     offene Texte merken und zeigen
//   node werkzeuge/sprache/einsetzen.mjs setzen <bereich> <liste.json> <uebersetzt.txt>   „12|Text“ je Zeile → src/sprache/en/<bereich>.json
// „12|=“ heißt: bleibt absichtlich wie im Deutschen (mit --rest-gleich gilt das für alle ohne Zeile). Geprüft wird, dass kein Platzhalter {0} verloren geht.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sammeln, WURZEL } from "./sammeln.mjs";

const ABLAGE = join(WURZEL, "src/sprache/en"), [tun, bereich, listeDatei, quelle] = process.argv.slice(2), REST = process.argv.includes("--rest");
mkdirSync(ABLAGE, { recursive: true });
const lesen = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {});
const fertig = new Set(readdirSync(ABLAGE).filter((f) => f.endsWith(".json")).flatMap((f) => Object.keys(lesen(join(ABLAGE, f)))));

if (tun === "liste") {
  const offen = [...sammeln()].filter(([t, d]) => d.bereich === bereich && !fertig.has(t) && (REST ? !d.sicher : d.sicher)).map(([t]) => t)
    // Übrige ohne deutsches Merkmal: nur, was nach Oberfläche aussieht (Großbuchstabe am Anfang oder ein Satz)
    .filter((t) => !REST || (/^[^a-z]*[A-ZÄÖÜ]/.test(t) && !/[{}][^0-9{}]|=>|;$|^\w+\(|^[A-Z][a-z]+[A-Z]|\b(?:px|rgba|var\()/.test(t.replace(/\{\d+\}/g, ""))));
  writeFileSync(listeDatei, JSON.stringify(offen));
  offen.forEach((t, i) => console.log(`${i}|${t}`));
} else {
  const liste = lesen(listeDatei), ziel = join(ABLAGE, `${bereich}.json`), da = lesen(ziel), fehler = [], platz = (s) => (s.match(/\{\d+\}/g) ?? []).sort().join();
  let n = 0;
  for (const z of readFileSync(quelle, "utf8").split(/\r?\n/)) {
    const m = /^(\d+)\|(.*)$/.exec(z);
    if (!m) { if (z.trim()) fehler.push(`Zeile ohne Nummer: ${z.slice(0, 80)}`); continue; }
    const de = liste[Number(m[1])], en = m[2].trim();
    if (!de) { fehler.push(`Nummer ${m[1]} gibt es nicht`); continue; }
    if (en !== "=" && platz(de) !== platz(en)) { fehler.push(`${m[1]}: Platzhalter stimmen nicht: ${de}  →  ${en}`); continue; }
    da[de] = en === "=" ? de : en;
    n++;
  }
  if (process.argv.includes("--rest-gleich")) for (const de of liste) da[de] ??= de;
  writeFileSync(ziel, `${JSON.stringify(da, null, 0).replace(/","/g, '",\n"')}\n`);
  const offen = liste.map((t, i) => [t, i]).filter(([t]) => !(t in da));
  console.log(`${n} eingesetzt, ${offen.length} offen${offen.length ? `: ${offen.slice(0, 20).map(([, i]) => i).join(", ")}` : ""}`);
  fehler.forEach((f) => console.log("FEHLER", f));
}
