// Ergänzt die Liste aller Ansagen, die für die App aufgenommen werden (ansagen.json, liegt fest im Projekt):
// node werkzeuge/stimmen/liste.mjs – danach nimmt GitHub auf, was neu ist (mehrere Stunden), also nur bei Bedarf.
// Die Sätze kommen aus den Vorlagen der App selbst (app/src/aufnahme-liste.ts). „k“ ist der Schlüssel, unter dem die
// App die Aufnahme sucht, „t“ der Text zum Sprechen.
// Was schon in der Liste steht, bleibt an seinem Platz: Die Nummer ist der Name der Aufnahme, und fertige Aufnahmen werden
// wiederverwendet (aufnehmen.py). Neues kommt hinten an, Wichtiges zuerst – reicht die Zeit nicht, fehlt nur Seltenes
// (das spricht in der App das kleine Modell mit derselben Stimme).
import { readFileSync, writeFileSync } from "node:fs";
import { festeSaetze } from "../../app/src/aufnahme-liste.ts";
import { aufnahmeSchluessel } from "../../app/src/aufnahmen.ts";

const datei = new URL("ansagen.json", import.meta.url);
const neu = new Map(festeSaetze().map((t) => [aufnahmeSchluessel(t), t]));
const alt = JSON.parse(readFileSync(datei, "utf8"));
const weg = alt.filter((e) => !neu.has(e.k));
for (const e of alt) neu.delete(e.k);
/** selten: hohe Nummern, zusammengefasste Kurven weit hinten auf der Strecke, Namen */
const selten = (t) => /(und(zwanzig|dreißig|vierzig|fünfzig|sechzig|siebzig|achtzig|neunzig)|vierzig|sechzig|siebzig|hundert\p{L}+)(?!\p{L})/u.test(t) || /^Hier ist |^Kurve \S+ bis /.test(t);
const dazu = [...neu].map(([k, t]) => ({ k, t }));
// ähnlich lange Sätze nebeneinander: Sie werden zu viert aufgenommen, der längste bestimmt die Rechenzeit
dazu.sort((a, b) => Number(selten(a.t)) - Number(selten(b.t)) || a.t.length - b.t.length);
writeFileSync(datei, `[\n${[...alt, ...dazu].map((e) => JSON.stringify(e)).join(",\n")}\n]\n`);
console.log(`${alt.length + dazu.length} Ansagen, davon neu ${dazu.length}${weg.length ? `; nicht mehr gebraucht: ${weg.map((e) => e.t).join(" | ")}` : ""}`);
