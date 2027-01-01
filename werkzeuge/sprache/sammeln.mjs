// Sammelt alle sichtbaren deutschen Texte aus Webseite und App – Grundlage für die Übersetzungen in src/sprache/.
//   node werkzeuge/sprache/sammeln.mjs            Übersicht: wie viele Texte je Bereich, wie viele davon übersetzt
//   node werkzeuge/sprache/sammeln.mjs --offen x  noch nicht übersetzte Texte eines Bereichs, nummeriert
// Texte mit eingesetzten Werten (`${…}`) werden zu Mustern mit {0}, {1} …
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import ts from "typescript";

export const WURZEL = resolve(import.meta.dirname, "../..");
const DEUTSCH = /[äöüÄÖÜß]|\b(?:der|die|das|den|dem|des|ein|eine|einen|einem|einer|und|oder|nicht|kein|keine|mit|von|für|auf|aus|bei|ist|sind|wird|werden|hat|haben|du|dein|deine|dich|dir|ich|wir|sie|es|zu|zum|zur|im|in|am|an|als|wie|was|wer|wo|noch|nur|auch|schon|jetzt|hier|alle|mehr|neu|neue|neuer|neues|bitte|gerade|bis|nach|vor|über|unter|ohne|sehr|immer)\b/i;
/** Technisches, das nie jemand liest */
const TECHNIK = /^(?:[a-z0-9_.:/#-]+|[A-Z0-9_]+|#[0-9a-f]+|https?:.*|\.{0,2}\/.*|[\d\s.,%:+-]+|[a-z-]+(?: [a-z0-9-]+)*)$/;
const BUCHSTABE = /\p{L}{2,}/u;

export const glatt = (s) => s.replace(/\s+/g, " ").trim();
const klassenAttribut = /^(?:class|id|style|href|src|type|name|for|role|data-(?!titel|gsra-laden)|viewBox|d|fill)$/;

/** Sichtbare Stücke aus HTML (auch aus HTML-Bausteinen in Skripten); Platzhalter bleiben stehen */
export function ausHtml(html) {
  const raus = [];
  const ohne = html.replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ");
  for (const m of ohne.matchAll(/\s(title|placeholder|aria-label|alt|data-titel|data-gsra-laden|data-gsra-laden-klein|content|value)="([^"]*)"/g)) raus.push(m[2]);
  for (const t of ohne.replace(/<[^>]*>/g, "\u0001").split("\u0001")) raus.push(t);
  const entschluesseln = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&#039;|&#39;/g, "'").replace(/&shy;/g, "\u00ad");
  return raus.map((x) => glatt(entschluesseln(x)));
}
const nummern = (s) => { let n = 0; return s.replace(/\u0002/g, () => `{${n++}}`); };
const taugt = (s) => BUCHSTABE.test(s.replace(/\{\d+\}/g, "")) && !TECHNIK.test(s) && s.length < 2000;

/** Gesprochenes in der App gibt es schon in jeder Ansage-Sprache: `{ de: …, en: …, fr: … }` oder `en ? "…" : "…"` – gehört nicht zur Oberfläche */
const KUERZEL = /^(?:de|en|es|fr|pt|it|nl|pl|tr|ru|zh|ja|ko|uk|sv|da|no|nb|fi|cs|sk|sl|hr|hu|ro|bg|el|et|lv|lt|ar|hi)$/;
function gesprochen(k) {
  for (let p = k; p && !ts.isBlock(p); p = p.parent) {
    if (ts.isPropertyAssignment(p) && KUERZEL.test(p.name.getText().replace(/["']/g, "")) && ts.isObjectLiteralExpression(p.parent) && p.parent.properties.filter((x) => x.name && KUERZEL.test(x.name.getText().replace(/["']/g, ""))).length > 1) return true;
    if (ts.isConditionalExpression(p) && /\ben\b|englisch/i.test(p.condition.getText())) return true;
  }
  return false;
}
/** Nicht für Nutzer: Protokolle, Fehler in der Konsole, Vergleiche, Typen, Schlüssel, Klassen */
function uebergehen(k) {
  const p = k.parent;
  if (!p) return true;
  if (gesprochen(k)) return true;
  if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isLiteralTypeNode(p) || ts.isExternalModuleReference(p)) return true;
  if (ts.isPropertyAssignment(p) && p.name === k) return true;
  if (ts.isElementAccessExpression(p) || ts.isCaseClause(p)) return true;
  if (ts.isBinaryExpression(p) && /^(?:===|!==|==|!=)$/.test(p.operatorToken.getText())) return true;
  if (ts.isCallExpression(p) && p.arguments.includes(k)) {
    const f = p.expression.getText();
    if (/^console\.|(?:querySelector(?:All)?|getElementById|closest|matches|addEventListener|removeEventListener|getItem|setItem|removeItem|rpc|from|select|eq|createElement|classList\.\w+|toggleAttribute|getAttribute|hasAttribute|removeAttribute|includes|startsWith|endsWith|indexOf|split|test|dispatchEvent|getPropertyValue|setProperty|invoke|import|require|symbol)$/.test(f)) return true;
    if (/setAttribute$/.test(f) && p.arguments[0] === k) return true;
  }
  return false;
}
export function ausSkript(datei, quelle) {
  const baum = ts.createSourceFile(datei, quelle, ts.ScriptTarget.Latest, true), raus = [];
  const nehmen = (roh) => { for (const s of roh.includes("<") && /<\/?[a-z][^>]*>/i.test(roh) ? ausHtml(roh) : [glatt(roh)]) raus.push(s); };
  const gehen = (k) => {
    if (ts.isStringLiteral(k) || ts.isNoSubstitutionTemplateLiteral(k)) { if (!uebergehen(k)) nehmen(k.text); }
    else if (ts.isTemplateExpression(k)) { if (!uebergehen(k)) nehmen(k.head.text + k.templateSpans.map((s) => `\u0002${s.literal.text}`).join("")); k.templateSpans.forEach((s) => gehen(s.expression)); return; }
    ts.forEachChild(k, gehen);
  };
  gehen(baum);
  return raus;
}

const dateien = (ordner, muster, tief = false) => (existsSync(join(WURZEL, ordner)) ? readdirSync(join(WURZEL, ordner), { recursive: tief }).map(String).filter((f) => muster.test(f)).map((f) => join(ordner, f)) : []);
/** Bereich → Dateien. Reihenfolge = Wichtigkeit; ein Text zählt beim ersten Bereich, in dem er vorkommt */
export function bereiche() {
  const js = dateien(".", /\.js$/), html = dateien(".", /\.html$/), src = dateien("src", /\.ts$/).filter((f) => !/wissen-daten|sprache/.test(f)), nur = (r, liste) => liste.filter((f) => r.test(basename(f)));
  const teile = [
    ["rahmen", [...nur(/^(auth-nav|ui-dialogs|supabase-client|startseite|login|mfa|captcha|passwort|fehler|datum|bild-|datei-|profil-karte)/, js), ...nur(/^(index|login|passwort-neu|app-verbinden)/, html), ...nur(/^(suche|ordnung|start|hell|nav|such|kopf|sitzung|laden|offline|mitteil)/, src)]],
    ["messenger", [...nur(/^(messenger|chat-|emoji)/, js), ...nur(/^messenger/, html), ...nur(/^(anruf|chat-|gruppen|kanaele|klaenge|meldungen|sticker|messenger|medien)/, src)]],
    ["konto", [...nur(/^(dashboard|abo|kuendigen|bewertungen)/, js), ...nur(/^(dashboard|abo|kuendigen|unterstuetzen|datenschutz|impressum|nutzungs)/, html), ...nur(/^(dashboard|abo|konto|karriere|erfolg|sicher)/, src)]],
  ];
  const weg = new Set(teile.flatMap(([, d]) => d)), verwaltung = nur(/^(admin|kosten)/, [...js, ...html, ...src]);
  verwaltung.forEach((f) => weg.add(f));
  teile.push(["seiten", [...js, ...html, ...src].filter((f) => !weg.has(f))]);
  teile.push(["app", [...dateien("app/src", /\.ts$/, true).filter((f) => !/\.test\.ts$|sprachen|ansagen|stimmen|saetze|[\\/]autos[\\/]|[\\/]strecken[\\/]/.test(f)), ...dateien("app", /^index.*\.html$/)]]);
  teile.push(["verwaltung", verwaltung], ["wissen", [...dateien("src/wissen", /\.ts$/), "src/wissen-daten.ts"].filter((f) => existsSync(join(WURZEL, f)))]);
  return teile;
}
/** Meldungen, die der Server schickt: „raise exception“ in den Migrationen (% = eingesetzter Wert) und Antworten der Server-Funktionen */
function vomServer() {
  const raus = [];
  for (const f of dateien("supabase/migrations", /\.sql$/)) for (const m of readFileSync(join(WURZEL, f), "utf8").matchAll(/raise exception\s+'((?:[^']|'')+)'/gi)) raus.push([glatt(m[1].replace(/''/g, "'").replace(/%%/g, "\u0003").replace(/%/g, "\u0002").replace(/\u0003/g, "%")), f]);
  for (const f of dateien("supabase/functions", /index\.ts$/, true)) for (const s of ausSkript(f, readFileSync(join(WURZEL, f), "utf8"))) if (DEUTSCH.test(s) && /[.!?]$/.test(s) && !/renningenieur|hinweise|erinner/.test(f) && s.length < 220) raus.push([s, f]);
  return raus;
}
/** Meldungen aus dem Rust-Teil der App */
function ausRust() {
  return dateien("app/src-tauri/src", /\.rs$/).flatMap((f) => readFileSync(join(WURZEL, f), "utf8").split(/#\[cfg\(test\)\]/)[0].split("\n").filter((z) => !/^\s*\/\/|assert|println|expect\(/.test(z))
    .flatMap((z) => [...z.matchAll(/"([A-ZÄÖÜ][^"\\]{7,})"/g)].map((m) => [glatt(m[1].replace(/\{[^}]*\}/g, "\u0002")), f])).filter(([s]) => DEUTSCH.test(s) && !/^Okay\./.test(s)));
}
export function sammeln() {
  const gesehen = new Map();
  for (const [name, liste] of bereiche()) for (const f of liste) {
    const q = readFileSync(join(WURZEL, f), "utf8");
    for (const s of f.endsWith(".html") ? ausHtml(q) : ausSkript(f, q)) { const t = nummern(s); if (taugt(t) && !gesehen.has(t)) gesehen.set(t, { bereich: name, datei: f, sicher: DEUTSCH.test(t) }); }
  }
  for (const [s, f] of vomServer()) { const t = nummern(s); if (taugt(t) && !gesehen.has(t)) gesehen.set(t, { bereich: "server", datei: f, sicher: true }); }
  for (const [s, f] of ausRust()) { const t = nummern(s); if (taugt(t) && !gesehen.has(t)) gesehen.set(t, { bereich: "app", datei: f, sicher: true }); }
  return gesehen;
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const alle = sammeln(), fertig = new Set();
  const ablage = join(WURZEL, "src/sprache/en");
  if (existsSync(ablage)) for (const f of readdirSync(ablage)) if (f.endsWith(".json")) Object.keys(JSON.parse(readFileSync(join(ablage, f), "utf8"))).forEach((k) => fertig.add(k));
  // Einzelne kleine Wörter fallen oben als „technisch“ heraus („bearbeiten“): zum Durchsehen von Hand
  if (process.argv.includes("--klein")) {
    const bereich = process.argv[process.argv.indexOf("--klein") + 1], raus = new Set();
    for (const [n, l] of bereiche()) if (n === bereich) for (const f of l) { const q = readFileSync(join(WURZEL, f), "utf8"); for (const s of f.endsWith(".html") ? ausHtml(q) : ausSkript(f, q)) { const t = nummern(s); if (/^[a-zäöüß{][a-zäöüß {}0-9.,…–-]{3,60}$/.test(t) && /[a-zäöüß]{3}/.test(t) && !fertig.has(t) && !alle.get(t)?.sicher && !/(?:^|\s)(?:fa|gsra|wa|an|co|mk|sh|st|gr|ml|sp|kal|admin|btn|is)-|^[a-z]+-[a-z-]+$|\b(?:px|solid|div|span|select|function|return|flex|grid|auto|none)\b/.test(t)) raus.add(t); } }
    console.log([...raus].join(" | "));
    process.exit();
  }
  const i = process.argv.indexOf("--offen");
  if (i > 0) { let n = 0; for (const [t, d] of alle) if (d.bereich === process.argv[i + 1] && d.sicher && !fertig.has(t)) console.log(`${n++}|${t}`); }
  else {
    if (process.argv.includes("--dateien")) {
      const je = {}, b = process.argv[process.argv.indexOf("--dateien") + 1];
      for (const [t, d] of alle) if (d.bereich === b && !fertig.has(t)) { const z = (je[basename(d.datei)] ??= [0, 0]); z[d.sicher ? 0 : 1]++; }
      console.log(Object.entries(je).sort((a, c) => c[1][0] - a[1][0]).map(([n, z]) => `${n} ${z.join("/")}`).join(" | "));
      process.exit();
    }
    const je = {};
    for (const [t, d] of alle) { const z = (je[d.bereich] ??= { texte: 0, unsicher: 0, zeichen: 0, fertig: 0 }); if (d.sicher) { z.texte++; z.zeichen += t.length; } else z.unsicher++; if (fertig.has(t)) z.fertig++; }
    console.table(je);
  }
}
