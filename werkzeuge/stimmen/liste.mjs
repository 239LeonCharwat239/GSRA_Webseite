// Schreibt die Liste aller Ansagen, die für die App aufgenommen werden (ansagen.json, liegt fest im Projekt):
// node werkzeuge/stimmen/liste.mjs – danach nimmt GitHub alles neu auf (mehrere Stunden), also nur bei Bedarf.
// Die Sätze kommen aus den Vorlagen der App selbst (app/src/aufnahme-liste.ts). „k“ ist der Schlüssel, unter dem die
// App die Aufnahme sucht, „t“ der Text zum Sprechen. Wichtiges zuerst: ganze Sätze, dann übliche Rundenzeiten – reicht
// die Zeit einer Aufnahme nicht, fehlen nur seltene Zeiten (dafür spricht in der App die bisherige Stimme).
import { writeFileSync } from "node:fs";
import { festeSaetze } from "../../app/src/aufnahme-liste.ts";
import { aufnahmeSchluessel } from "../../app/src/aufnahmen.ts";

const zeit = /^(eins |zwei )?\S+( \S+)? komma \S+$/;
const stufe = (k) => (!zeit.test(k) ? 0 : /^(eins (?!dreißig|vierzig|fünfzig|\S+und(dreißig|vierzig|fünfzig))|achtundfünfzig|neunundfünfzig)/.test(k) ? 1 : k.startsWith("eins ") ? 2 : 3);
const liste = festeSaetze().map((t) => ({ k: aufnahmeSchluessel(t), t: t.replace(/:\.$/, ":") }));
// ähnlich lange Sätze nebeneinander: Sie werden zu viert aufgenommen, der längste bestimmt die Rechenzeit
liste.sort((a, b) => stufe(a.k) - stufe(b.k) || (stufe(a.k) === 0 ? a.t.length - b.t.length : 0));
writeFileSync(new URL("ansagen.json", import.meta.url), `[\n${liste.map((e) => JSON.stringify(e)).join(",\n")}\n]\n`);
console.log(`${liste.length} Ansagen, davon ${liste.filter((e) => stufe(e.k) === 0).length} Sätze und Satzteile`);
