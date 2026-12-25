// Prüfwerkzeug für Aufzeichnungen (Wunsch 29.11.): spielt eine .gsra-Datei durch dieselben Bausteine wie die App
// (Runden, Vorfälle, Einschläge, Schaden, Strafen, Zielflagge, Strategie, iRating) und schreibt einen Bericht – damit
// lassen sich echte Rennen am Laptop prüfen, ohne iRacing.
//
//   npm run aufzeichnung                       → neueste Datei aus ../privat-testdaten bzw. OneDrive\GSRA\Aufzeichnungen
//   npm run aufzeichnung -- pfad\zur\datei.gsra
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { lesen } from "../src/aufzeichnung.ts";
import { Rundenzaehler } from "../src/runden.ts";
import { CrashWaechter, Fahrverhalten, VorfallZaehler, schadenBild } from "../src/crash.ts";
import { StrafenWaechter } from "../src/fahrer-info.ts";
import { verbrauchProRunde, rundenzeitRennen, rundenzeitSchnitt, verbrauchStrategie } from "../src/sprit.ts";
import { planen, planSatz } from "../src/strategie.ts";
import { iratingLage, aenderung } from "../src/irating.ts";
import type { Probe, Sitzung } from "../src/typen.ts";

function dateiFinden(): string {
  const arg = process.argv.slice(2).find((a) => !a.startsWith("--"));
  if (arg) return resolve(arg);
  const orte = [resolve(import.meta.dirname, "../../privat-testdaten"), ...["OneDrive", "OneDriveConsumer"].map((k) => process.env[k]).filter(Boolean).map((p) => join(p as string, "GSRA", "Aufzeichnungen"))];
  const dateien = orte.filter(existsSync).flatMap((o) => readdirSync(o).filter((n) => n.endsWith(".gsra")).map((n) => join(o, n)));
  if (!dateien.length) throw new Error(`Keine Aufzeichnung gefunden. Gesucht in: ${orte.join(", ")}`);
  return dateien.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
}

const zeit = (s: number | null | undefined) => (s == null ? "–" : `${Math.floor(s / 60)}:${(s % 60).toFixed(3).padStart(6, "0")}`);
const uhr = (s: number | null | undefined) => (s == null ? "–" : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`);

const pfad = dateiFinden();
const a = await lesen(readFileSync(pfad));
const zeilen: string[] = [];
const sag = (t = "") => zeilen.push(t);

sag(`# Aufzeichnung ${pfad}`);
sag(`erstellt ${a.erstellt} · ${a.proben.length} Messpunkte (${uhr(a.proben.length / 60)} min bei 60 Hz) · ${a.felder.length} Feld-Stände · ${a.sitzungen.length} Sitzungsinfos`);
const s0: Sitzung | undefined = a.sitzungen.at(-1)?.sitzung;
if (s0) sag(`Strecke: ${s0.strecke} (${s0.streckenlaengeM ?? "?"} m) · Auto: ${s0.fahrzeug} · Sitzung: ${s0.sitzungsart} · Tank: ${s0.tankL ?? "?"} l · Fahrer: ${s0.fahrer?.length ?? 0}`);

// Welche Werte liefert iRacing überhaupt?
sag("\n## Welche Werte kamen an (Anteil der Messpunkte mit Wert)");
const felder = Object.keys(a.proben.find((p) => p.zeit != null) ?? {}) as Array<keyof Probe>;
const da = felder.map((k) => {
  const n = a.proben.filter((p) => {
    const v = p[k] as unknown;
    return Array.isArray(v) ? v.some((x) => x != null) : v != null;
  }).length;
  return `${String(k)} ${Math.round((n / Math.max(1, a.proben.length)) * 100)} %`;
});
sag(da.join(" · "));

// Durchlauf
const zaehler = new Rundenzaehler(10_000);
const crash = new CrashWaechter();
const fahr = new Fahrverhalten();
const vorfaelle = new VorfallZaehler();
const strafen = new StrafenWaechter();
const ereignisse: string[] = [];
let ziel: number | null = null;
let letzteSitzung = a.sitzungen[0]?.sitzung ?? null;
let si = 0;
let fi = 0;
const plaene: string[] = [];
for (const p of a.proben) {
  while (si < a.sitzungen.length && (a.sitzungen[si].zeit ?? -Infinity) <= (p.zeit ?? -Infinity)) letzteSitzung = a.sitzungen[si++].sitzung;
  const e = crash.aufnehmen(p);
  if (e) { fahr.einschlag(); ereignisse.push(`${uhr(p.zeit)} Einschlag gemessen: ${e.g} g, vorher ${e.tempoVorherKmh} km/h`); }
  fahr.aufnehmen(p);
  const v = vorfaelle.aufnehmen(p.vorfallLog);
  if (v) {
    ereignisse.push(`${uhr(p.zeit)} Vorfall laut iRacing: ${v.x ? `${v.x} X – ` : ""}${v.text}`);
    if ((v.art === 5 || v.art === 8 || v.x >= 4) && p.zeit != null && crash.melden(p.zeit, v.x)) { fahr.einschlag(); ereignisse.push(`${uhr(p.zeit)}   → als Einschlag gewertet`); }
  }
  const st = strafen.pruefen(p.flaggen);
  if (st) ereignisse.push(`${uhr(p.zeit)} Eigene Flagge: ${st}`);
  if (ziel == null && ((((p.flaggen ?? 0) & 1) !== 0) || (p.sitzungStatus ?? 0) >= 5)) { ziel = p.zeit ?? 0; ereignisse.push(`${uhr(p.zeit)} Karierte Flagge gesehen (SessionFlags/SessionState)`); }
  while (fi < a.felder.length - 1 && (a.felder[fi + 1].zeit ?? 0) <= (p.zeit ?? 0)) fi++;
  const r = zaehler.aufnehmen(p);
  if (r) {
    if (ziel != null && !ereignisse.some((x) => x.includes("Zielflagge"))) ereignisse.push(`${uhr(p.zeit)} Zielflagge – hier sagt der Renningenieur das Ergebnis an`);
    // wie die App (main.ts boxLage): höherer Verbrauch, Median-Rundenzeit, Führender vor dir, nach der Zielflagge Schluss
    const f = a.felder[fi];
    const fuehrender = f ? f.platz.findIndex((x) => x === 1) : -1;
    const pos = (k: number) => (f.runde[k] ?? 0) + Math.max(0, f.anteil[k] ?? 0);
    const vorne = f && f.ich != null && fuehrender >= 0 ? (fuehrender === f.ich ? 0 : pos(fuehrender) - pos(f.ich)) : null;
    const lf = f && fuehrender >= 0 ? f.letzte?.[fuehrender] ?? null : null;
    const plan = planen({
      sprit: p.sprit ?? null, verbrauch: verbrauchStrategie(zaehler.runden), rundenzeit: rundenzeitRennen(zaehler.runden),
      anteil: p.anteil ?? null, restZeit: p.restZeit ?? null, restRunden: ziel != null ? 0 : p.restRunden ?? null, tank: letzteSitzung?.tankL ?? null, boxVerlust: null,
      fuehrungVorRunden: vorne != null && vorne >= 0 ? vorne : null, fuehrungRundenzeit: lf != null && lf > 10 ? lf : null,
      runde: (r.nr ?? 0) + 1,
    });
    if (plan && zaehler.runden.filter((x) => x.sprit != null).length >= 2) plaene.push(`nach Runde ${r.nr}: ${planSatz(plan, false)}`);
  }
}

sag("\n## Runden");
for (const r of zaehler.runden) sag(`Runde ${String(r.nr).padStart(2)}: ${zeit(r.zeit)} ${r.gueltig ? "gültig " : `UNGÜLTIG (${r.grund})`}${r.sprit != null ? ` · ${r.sprit.toFixed(2)} l` : ""}${r.inBox ? " · Box" : ""}`);
const beste = zaehler.beste;
sag(`Bestzeit: ${beste ? `${zeit(beste.zeit)} (Runde ${beste.nr})` : "keine gültige Runde"} · Schnitt ${zeit(rundenzeitSchnitt(zaehler.runden))} · Verbrauch ${verbrauchProRunde(zaehler.runden)?.toFixed(2) ?? "?"} l/Runde`);

sag("\n## Ereignisse");
for (const e of ereignisse) sag(e);
if (!ereignisse.length) sag("keine");

sag("\n## X aus allen Quellen (am Ende)");
const letzte = a.proben.at(-1);
const ichIdx = a.felder.at(-1)?.ich ?? null;
const ich = letzteSitzung?.fahrer?.find((f) => f.idx === ichIdx);
sag(`Telemetrie-Zähler: ${letzte?.vorfaelle ?? "–"} · Fahrerliste: ${ich?.vorfaelle ?? "–"} · Ergebnisliste: ${ich?.vorfaelleErgebnis ?? "–"} · je Vorfall gezählt: ${vorfaelle.summe} · Ausflüge gezählt: ${fahr.ausfluege}`);

sag("\n## Schaden (am Ende)");
sag(JSON.stringify(schadenBild(letzte ?? null, crash.letzter, letzte?.zeit ?? null, fahr.auswirkung()), null, 1));

sag("\n## Strategie im Verlauf");
for (const p of plaene.slice(-12)) sag(p);
if (!plaene.length) sag("keine (fehlende Restzeit/Restrunden oder Verbrauch)");

sag("\n## iRating");
const l = iratingLage(letzteSitzung?.fahrer ?? [], ichIdx);
const platz = ichIdx != null ? a.felder.at(-1)?.platz[ichIdx] ?? null : null;
sag(l.klasse.length ? `Feld ${l.klasse.length} · SOF ${l.sof} · dein Rang nach iRating ${l.rang} · Stärkster ${l.staerkster?.name} (${l.staerkster?.irating}) · Platz am Ende ${platz} · Schätzung ${l.ich?.irating && platz ? aenderung(l.ich.irating, l.klasse.map((x) => x.irating as number), Math.min(platz, l.klasse.length)) : "–"}` : "keine iRatings in der Sitzungsinfo");

console.log(zeilen.join("\n"));
