// Hauptsuche: Seiten, Einstellungen und Hilfe finden. Aufruf: node --test tests/ui/suche.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fastGleich, passung, ZIELE } from "../../src/suche-ziele.ts";
import { HILFE, HILFE_THEMEN } from "../../src/wissen-daten.ts";

const erstes = (frage) => ZIELE.map((z) => [passung(frage, [z.titel, z.worte, z.unter]), z.titel]).sort((a, b) => b[0] - a[0])[0];
const hilfe = (frage) => HILFE.map((a) => [passung(frage, [a.frage, a.antwort[0], a.antwort.slice(1).join(" ")]), a.id]).filter((x) => x[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, 5).map((x) => x[1]);

test("Seiten und Einstellungen: so, wie Leute suchen", () => {
  for (const [frage, titel] of [["klingelton ändern", "Klingelton, Mikrofon und Kamera"], ["englisch", "Sprache und Einheiten"], ["mph", "Sprache und Einheiten"], ["passwort", "Sicherheit"],
    ["konto löschen", "Konto löschen"], ["einspruch", "Meldungen und Entscheidungen"], ["stintplaner", "Stint-Planer"], ["stint planer", "Stint-Planer"], ["marktplaz", "Marktplatz"], ["livery editor", "Lackierung selbst gestalten"],
    ["download", "GSRA-App"], ["cancel subscription", "Verträge kündigen"], ["push", "Mitteilungen"], ["race calendar", "Rennkalender"]]) assert.equal(erstes(frage)[1], titel, frage);
  assert.equal(erstes("xyzqwert")[0], 0);
});

test("Hilfe: neue Funktionen sind auffindbar", () => {
  for (const [frage, id] of [["rollen vergeben", "rollen"], ["rolle selbst", "rollen-selbst"], ["spitzname startnummer", "gruppen-name"], ["spam", "gruppen-schutz"], ["einspruch", "einspruch"], ["kamera vor dem anruf", "anruf-vorher"],
    ["datenvolumen", "anruf-qualitaet"], ["sprache englisch", "sprache"], ["hey kim", "renningenieur-sprechen"], ["rot grün", "farben-sehen"], ["telemetrie datei", "telemetrie-dateien"], ["lackierung gestalten", "lackierung-gestalten"], ["sprit sparen", "sprit-sparen"]])
    assert.ok(hilfe(frage).includes(id), `${frage} → ${hilfe(frage).join(", ")}`);
});

test("Tippfehler: genau einer ist erlaubt", () => {
  assert.ok(fastGleich("marktplaz", "marktplatz") && fastGleich("klingetlon", "klingelton") && fastGleich("setip", "setup"));
  assert.ok(!fastGleich("setup", "stint") && !fastGleich("gas", "gasse"));
});

test("Ziele und Links gibt es wirklich, Kennungen sind einmalig", () => {
  const wurzel = new URL("../../", import.meta.url), da = (h) => h === "telemetrie/" || existsSync(new URL(h.replace(/[?#].*$/, ""), wurzel));
  for (const z of ZIELE) assert.ok(z.tat || (z.href && da(z.href)), z.titel);
  for (const a of HILFE) for (const l of a.links ?? []) assert.ok(da(l.href), `${a.id}: ${l.href}`);
  assert.equal(new Set(HILFE.map((a) => a.id)).size, HILFE.length);
  const themen = new Set(HILFE_THEMEN.map((t) => t.key));
  for (const a of HILFE) assert.ok(themen.has(a.thema), a.id);
  for (const t of themen) assert.ok(HILFE.some((a) => a.thema === t), `Thema ohne Artikel: ${t}`);
});
