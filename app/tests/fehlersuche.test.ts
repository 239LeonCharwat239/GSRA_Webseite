// Funde der Fehlersuche vom 31.12. – jeder Test war vor der Reparatur rot. Eigene Datei, weil hier Fenster, Sprachausgabe und Ton
// nachgebaut werden (Node startet jede Testdatei in einem eigenen Prozess).
import { test } from "node:test";
import assert from "node:assert/strict";
import { Rundenzaehler, type Runde } from "../src/runden.ts";
import type { Feld, FahrerInfo, Probe } from "../src/typen.ts";
import { verbrauchProRunde } from "../src/sprit.ts";
import { spritBisZiel, type BoxLage } from "../src/boxenfunk.ts";
import { Spotter } from "../src/spotter.ts";
import { rundenzeitText } from "../src/rennbericht.ts";
import { sb } from "../src/konto.ts";

sb(); // anlegen, bevor unten ein Fenster nachgebaut wird – sonst hält sich die Anmeldung für einen Browser und Node endet nicht

const probe = (zeit: number, anteil: number, mehr: Partial<Probe> = {}): Probe => ({
  tick: Math.round(zeit * 60), zeit, runde: null, anteil, meter: null, tempo: 50, drehzahl: 6000, gang: 4, gas: 1, bremse: 0, lenkung: 0, sprit: null,
  rundenzeit: null, letzteRunde: null, besteRunde: null, aufStrecke: true, inBox: false, richtung: null, ...mehr,
});
/** eine Runde in 40 Schritten von 2,5 s bis kurz vor die Linie */
function runde(z: Rundenzaehler, start: number, mehr: Partial<Probe> = {}): void {
  for (let i = 1; i < 40; i++) z.aufnehmen(probe(start + i * 0.9, i / 40, mehr));
}

test("Runden: genau auf der Linie gibt es keine „NaN“-Zeit", () => {
  for (const [davor, danach] of [[1, 0], [1.0001, 0.0001]] as const) {
    const z = new Rundenzaehler();
    z.aufnehmen(probe(0, 0.99));
    z.aufnehmen(probe(0.5, 0.001));
    runde(z, 0.5);
    z.aufnehmen(probe(36.5, davor));
    const r = z.aufnehmen(probe(36.6, danach));
    assert.ok(r && Number.isFinite(r.zeit) && r.zeit > 35 && r.zeit < 37, `${davor} → ${danach}: ${r?.zeit}`);
    assert.ok(Number.isFinite(z.laufend?.t ?? NaN), "auch die nächste Runde zählt richtig");
  }
});

test("Runden: eine Datenlücke über der Ziellinie macht beide Runden ungültig", () => {
  const z = new Rundenzaehler();
  z.aufnehmen(probe(0, 0.99));
  z.aufnehmen(probe(0.5, 0.001));
  runde(z, 0.5);
  const erste = z.aufnehmen(probe(39.6, 0.05)); // 4 s ohne Werte, die Linie lag irgendwo dazwischen
  assert.equal(erste?.gueltig, false);
  runde(z, 39.6);
  z.aufnehmen(probe(75.6, 0.995));
  const zweite = z.aufnehmen(probe(75.7, 0.002));
  assert.equal(zweite?.gueltig, false, "der Start dieser Runde ist nur geschätzt");
  assert.equal(zweite?.grund, "Datenlücke");
});

test("Sprit: abgebrochene Runden drücken den Verbrauch nicht", () => {
  const r = (sprit: number, grund: string | null, zeit = 100): Runde => ({ nr: 1, zeit, gueltig: !grund, grund, sprit, spritEnde: null, inBox: false, punkte: [] });
  const sauber = [r(3, null), r(3.1, "Vorfallpunkte in der Runde"), r(2.9, null)];
  assert.equal(Math.round(verbrauchProRunde(sauber)! * 100) / 100, 3, "ungültig wegen X zählt weiter mit");
  for (const grund of ["Zu kurz", "Zurückgesetzt", "Datenlücke", "Rückwärts über die Linie", "Nicht auf der Strecke"]) {
    assert.equal(Math.round(verbrauchProRunde([...sauber, r(0.02, grund, 2)])! * 100) / 100, 3, grund);
  }
});

test("Strategie: Endet das Rennen nach Runden oder Zeit, zählt, was zuerst kommt", () => {
  const lage: BoxLage = { sprit: 30, verbrauch: 2.5, rundenzeit: 100, anteil: 0, restZeit: 1000, restRunden: 60, tank: 100, boxVerlust: null };
  const b = spritBisZiel(lage)!;
  assert.ok(b.runden >= 10 && b.runden <= 12, `Restzeit für etwa 10 Runden, gerechnet: ${b.runden}`);
  assert.equal(spritBisZiel({ ...lage, restRunden: 4 })?.runden, 5, "Runden zuerst");
  assert.equal(spritBisZiel({ ...lage, restRunden: 0, anteil: 0.5 })?.runden, 0.5, "nach der Zielflagge");
  assert.equal(spritBisZiel({ ...lage, restZeit: 0 })?.runden, 61, "ohne brauchbare Restzeit gelten die Runden");
});

test("Spotter: nach einem Neustart der Sitzung (Zeit springt zurück) meldet er sofort wieder", () => {
  const gesagt: string[] = [], s = new Spotter((x) => gesagt.push(x));
  for (let t = 1000; t < 1001; t += 0.1) s.aufnehmen(2, t);
  assert.deepEqual(gesagt, ["links"]);
  for (let t = 5; t < 8; t += 0.1) s.aufnehmen(2, t);
  assert.deepEqual(gesagt, ["links", "links", "noch"]);
});

test("Rundenzeit: kein „1:60,000“", () => {
  assert.equal(rundenzeitText(119.9996), "2:00,000");
  assert.equal(rundenzeitText(59.9999), "1:00,000");
  assert.equal(rundenzeitText(83.4564), "1:23,456");
});

test("Letzte Runden: „Bestzeit“ steht nur an der Bestzeit, auch wenn die Rundennummern neu beginnen", async () => {
  const { zeitenBauen } = await import("../src/anzeigen.ts");
  const beste = { nr: 2, zeit: 97 }, liste = [{ nr: 1, zeit: 99, gueltig: true }, { ...beste, gueltig: true }, { nr: 1, zeit: 101, gueltig: true }, { nr: 2, zeit: 98, gueltig: true }];
  assert.deepEqual(zeitenBauen(liste, beste, String).map((x) => x.art), ["langsam", "langsam", "beste", "langsam"]);
});

test("Platz in der Klasse: iRating und Fortschritt rechnen nicht mit dem Gesamtplatz", async () => {
  const { klassenPlatz } = await import("../src/anzeigen.ts");
  const fahrer: FahrerInfo[] = Array.from({ length: 6 }, (_, idx) => ({ idx, name: `F${idx}`, nummer: String(idx), klasse: idx < 3 ? 1 : 2 }));
  const f: Feld = { zeit: 100, ich: 4, anteil: [0.9, 0.8, 0.7, 0.6, 0.5, 0.4], runde: [5, 5, 5, 5, 5, 5], platz: [1, 2, 3, 4, 5, 6], inBox: [0, 0, 0, 0, 0, 0], klassenplatz: [1, 2, 3, 1, 2, 3] };
  assert.equal(klassenPlatz(f, fahrer, true), 2);
  assert.equal(klassenPlatz(f, fahrer, false), 2);
  assert.equal(klassenPlatz(f, fahrer.map((x) => ({ ...x, klasse: 1 })), false), 5, "nur eine Klasse: der Platz im Feld");
  assert.equal(klassenPlatz(null, fahrer, true), null);
});

// ---------------------------------------------------------------- Aussagen des Renningenieurs
test("Rennen nach Runden: Außer in iRacing zählt die laufende Runde schon mit – keine Runde Sprit zu viel", async () => {
  const { restBisZiel } = await import("../src/boxenfunk.ts"), { simSetzen } = await import("../src/simulationen.ts");
  const o = { rennen: true, zielflagge: false, rundeLaeuft: true, restzeitZuletzt: null };
  const rechnung = (p: Probe, mehr = {}) => spritBisZiel({ sprit: 30, verbrauch: 2, rundenzeit: 100, anteil: p.anteil, tank: 100, boxVerlust: null, ...restBisZiel(p, { ...o, ...mehr }) })?.runden;
  const mitten = probe(500, 0.5, { restRunden: 6, sitzungStatus: 4 }); // 10 Runden, 4 fertig, in der 5. halb durch: noch 5,5
  try {
    for (const k of ["ams2", "raceroom", "ac", "rf2", "lmu", "f1-25"]) {
      simSetzen(k);
      assert.equal(rechnung(mitten), 5.5, k);
      assert.equal(rechnung({ ...mitten, restRunden: 1 }), 0.5, `${k}: letzte Runde`);
      assert.equal(rechnung({ ...mitten, anteil: 0.98, restRunden: 10 }, { rundeLaeuft: false }), 10, `${k}: in der Startaufstellung vor der Linie fehlen noch alle zehn`);
      assert.equal(rechnung({ ...mitten, anteil: 0.3, restRunden: 10, sitzungStatus: 3 }), 10.7, `${k}: Einführungsrunde zählt nicht`);
      assert.equal(rechnung(mitten, { zielflagge: true }), 0.5, `${k}: karierte Flagge`);
    }
    simSetzen("iracing");
    assert.equal(rechnung(mitten), 6.5, "iRacing: unverändert vorsichtig");
  } finally { simSetzen("iracing"); }
});

test("Restzeit: „unbegrenzt“ ist keine Renndauer, und eine abgelaufene Zeit beendet das Rennen vor den Runden", async () => {
  const { restBisZiel } = await import("../src/boxenfunk.ts"), { simSetzen } = await import("../src/simulationen.ts");
  const o = { rennen: true, zielflagge: false, rundeLaeuft: true, restzeitZuletzt: null as number | null };
  const p = (mehr: Partial<Probe>) => probe(500, 0.5, { sitzungStatus: 4, ...mehr });
  assert.equal(restBisZiel(p({ restZeit: 600_000 }), o).restZeit, null);
  assert.equal(restBisZiel(p({ restZeit: 86_000 }), o).restZeit, 86_000, "24 Stunden sind echt");
  assert.equal(restBisZiel(p({ restZeit: 900, restRunden: 20, sitzungStatus: 3 }), o).restZeit, null, "vor dem Start zählt die Uhr zum Start");
  const lage: BoxLage = { sprit: 30, verbrauch: 2, rundenzeit: 100, anteil: 0.5, restZeit: null, restRunden: null, tank: 100, boxVerlust: null };
  for (const restZeit of [0, null]) {
    const r = spritBisZiel({ ...lage, ...restBisZiel(p({ restZeit, restRunden: 30 }), { ...o, restzeitZuletzt: 0.4 }) })!.runden;
    assert.ok(r <= 1.5, `Zeit abgelaufen (${restZeit}), nicht noch 30 Runden: ${r}`);
    assert.ok(spritBisZiel({ ...lage, ...restBisZiel(p({ restZeit, restRunden: 30 }), { ...o, restzeitZuletzt: 800 }) })!.runden > 29, "nur eine Lücke in den Daten");
  }
  try {
    simSetzen("ac");
    assert.equal(restBisZiel(p({ restZeit: 60, restRunden: 20 }), o).restZeit, null, "Assetto Corsa: im Rundenrennen ist die Uhr nicht das Ende");
  } finally { simSetzen("iracing"); }
});

test("Weiße Flagge: Wer vor dem Führenden über die Linie fuhr, hat noch zwei Runden – kein „letzte Runde“", async () => {
  const { letzteRundeSofort } = await import("../src/feld-live.ts");
  assert.equal(letzteRundeSofort(0.05, 0), true, "du führst");
  assert.equal(letzteRundeSofort(0.05, 1.95), false, "überrundet und knapp vor dem Führenden auf der Strecke");
  assert.equal(letzteRundeSofort(0.05, 0.03), true, "kurz hinter ihm über die Linie");
  assert.equal(letzteRundeSofort(0.05, 2.03), true, "überrundet, aber hinter ihm");
  assert.equal(letzteRundeSofort(0.6, 0.4), false, "die Linie kommt erst noch");
  assert.equal(letzteRundeSofort(0.01, null), true, "ohne Feld: gerade eben über die Linie");
  assert.equal(letzteRundeSofort(0.1, null), false, "ohne Feld lieber an der nächsten Linie");
});

test("Regenreifen: nur sagen, was die Simulation wirklich meldet", async () => {
  const { reifenRat, wetterBericht, vorhersageSatz } = await import("../src/wetter.ts"), { simSetzen } = await import("../src/simulationen.ts");
  try {
    simSetzen("raceroom"); // meldet gar keinen Regen, die Nässe kommt nur von den Reifen auf dem Auto
    for (const naesse of [3, 5]) for (const en of [false, true]) assert.doesNotMatch(reifenRat(probe(1, 0.5, { naesse, naesseGeschaetzt: true, regen: null }), null, en), /nur den Regen|only tells me about the rain/);
    assert.match(reifenRat(probe(1, 0.5, { naesse: 5, naesseGeschaetzt: true, regen: null }), null, false), /^Wie nass die Strecke ist, meldet RaceRoom gerade nicht/);
    simSetzen("ams2");
    const eben = probe(1, 0.5, { naesse: 1, naesseGeschaetzt: true, regen: 0.4 });
    assert.doesNotMatch(reifenRat(eben, null, false), /regnet nicht/);
    assert.doesNotMatch(reifenRat(eben, null, true), /isn't raining/);
    assert.match(reifenRat({ ...eben, regen: 0 }, null, false), /es regnet nicht/);
    // ab 2 Prozent sagt er „Es fängt an zu regnen“ – dann darf der Bericht nicht „kein Regen“ sagen
    const niesel = probe(1, 0.5, { luftTemp: 18, regen: 0.03 });
    assert.match(wetterBericht(niesel, false)!, /leichter Regen/);
    assert.match(vorhersageSatz([[10, 0.03]], 0, false), /in 10 Minuten leichter Regen/);
  } finally { simSetzen("iracing"); }
});

test("Wetter: Regnet es schon, wenn die Sitzung beginnt, heißt es nicht „Es fängt an zu regnen“", async () => {
  const { SitzungsWetter } = await import("../src/naesse.ts");
  const w = new SitzungsWetter(), e: (string | undefined)[] = [];
  for (let t = 0; t < 60; t++) e.push(w.aufnehmen({ zeit: t, runde: 1, regen: 0.4, naesse: 5 })?.art);
  assert.deepEqual(e.filter(Boolean), []);
  assert.equal("es_regnet_seit_min" in w.lage(), false, "seit wann, weiß niemand");
  assert.match(JSON.stringify(w.lage()), /es_regnet/);
  for (let t = 60; t < 120; t++) e.push(w.aufnehmen({ zeit: t, runde: 2, regen: 0, naesse: 5 })?.art);
  for (let t = 120; t < 180; t++) e.push(w.aufnehmen({ zeit: t, runde: 3, regen: 0.4, naesse: 5 })?.art);
  assert.deepEqual(e.filter(Boolean), ["regen_endet", "regen_beginnt"], "danach meldet er jeden Wechsel");
});

test("Box: „So viel wie nötig“ tankt nichts, wenn nichts fehlt (0 heißt in iRacing „bisherige Menge“)", async () => {
  const { boxBefehle, boxWunschLesen } = await import("../src/boxenfunk.ts");
  const lage: BoxLage = { sprit: 60, verbrauch: 2, rundenzeit: 100, anteil: 0, restZeit: null, restRunden: 5, tank: 100, boxVerlust: null };
  assert.deepEqual(boxBefehle(boxWunschLesen("Box, Sprit so viel wie nötig")!, lage), { befehle: [{ art: "nicht_tanken" }], liter: 0 });
  assert.deepEqual(boxBefehle(boxWunschLesen("Box, volltanken")!, { ...lage, sprit: 99.8 }).befehle, [{ art: "nicht_tanken" }]);
  assert.deepEqual(boxBefehle(boxWunschLesen("Box, 20 Liter")!, lage).befehle, [{ art: "tanken", wert: 20 }]);
});

test("Box: Was ein Stopp kostet, steht erst nach der Ausfahrtsrunde fest", async () => {
  const { boxVerlustMessen } = await import("../src/boxenfunk.ts");
  const r = (zeit: number, inBox = false) => ({ zeit, inBox, gueltig: !inBox }), normal = [r(100), r(100), r(100)];
  assert.equal(boxVerlustMessen([...normal, r(110, true)]), null, "die Ausfahrtsrunde läuft noch – „10 Sekunden“ wäre falsch");
  assert.equal(boxVerlustMessen([...normal, r(110, true), r(130, true), r(100)]), 40);
});

test("Stint-Vergleich: Verliert der eine Stint Tempo und der andere gewinnt, steht das auch da", async () => {
  const { stintVergleich } = await import("../src/reifen-stint.ts");
  const bild = (jeRunde: number) => ({ tempo: { jeRunde }, naesse: null }) as unknown as Parameters<typeof stintVergleich>[0];
  assert.equal(stintVergleich(bild(0.05), bild(-0.1)), "Auf 10 Runden gewinnst du hier 0,5 % Kurventempo, im anderen Stint verlierst du 1,0 %. Dieser Stint schont die Reifen besser.");
  assert.equal(stintVergleich(bild(-0.1), bild(0.05)), "Auf 10 Runden verlierst du hier 1,0 % Kurventempo, im anderen Stint gewinnst du 0,5 %. Der andere Stint schont die Reifen besser.");
  assert.equal(stintVergleich(bild(-0.1), bild(-0.2)), "Auf 10 Runden verlierst du hier 1,0 % Kurventempo, im anderen Stint 2,0 %. Dieser Stint schont die Reifen besser.");
});

test("Briefing: Ist das Rennen auch nach Zeit begrenzt, zählt, was zuerst kommt", async () => {
  const { rennRunden } = await import("../src/briefing.ts");
  const a = { runden: 60, sekunden: 1200 } as NonNullable<Parameters<typeof rennRunden>[0]>;
  assert.equal(rennRunden(a, 100), 13);
  assert.equal(rennRunden({ ...a, sekunden: 36_000 }, 100), 60);
  assert.equal(rennRunden(a, null), 60, "ohne Rundenzeit bleiben die Runden");
});

// ---------------------------------------------------------------- Funk
/** Nachgebautes Fenster: Die Sprachausgabe nimmt Sätze an, meldet aber nie „fertig“ (so blieb der Funk stumm) */
function stummesFenster() {
  const g = globalThis as Record<string, unknown>;
  g.window = { setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout, speechSynthesis: { getVoices: () => [], speak() {}, cancel() {}, speaking: false, pending: false } };
  g.SpeechSynthesisUtterance = class { text: string; constructor(t: string) { this.text = t; } };
}

test("Funk: Meldet die Sprachausgabe nie „fertig“, bleibt der Renningenieur trotzdem nicht stumm", async (t) => {
  stummesFenster();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const F = await import("../src/funk.ts");
  const e = { vorlesen: true, klang: "natuerlich" as const, lautstaerke: 1, stimme: "", spotter: true, namenAnKi: true };
  let fertig = 0;
  void F.sprechen("Auto hinter dir.", e).then(() => fertig++);
  void F.sprechen("Noch zwei Runden.", e).then(() => fertig++);
  const ablauf = async (s: number) => { for (let i = 0; i < s; i++) { t.mock.timers.tick(1000); for (let k = 0; k < 8; k++) await Promise.resolve(); } };
  await ablauf(40);
  assert.equal(fertig, 2);
  assert.equal(F.funkBeschaeftigt(), false);
  // Spotter ohne „fertig“: Der Renningenieur kommt danach wieder dran
  F.spotterSprechen("Auto links", e, "de");
  void F.sprechen("Alles gut.", e).then(() => fertig++);
  await ablauf(40);
  assert.equal(fertig, 3);
});

// ---------------------------------------------------------------- Chat
test("Chat: Ein Zuruf verwirft nicht die Antwort, auf die du noch wartest", async () => {
  const el = () => {
    const k: Record<string, unknown>[] = [];
    return { className: "", textContent: "", scrollTop: 0, scrollHeight: 0, append: (...x: Record<string, unknown>[]) => k.push(...x), replaceChildren() {}, remove() {}, querySelector: () => ({ textContent: "" }) };
  };
  const g = globalThis as Record<string, unknown>;
  g.document = { createElement: el };
  g.window = { setTimeout: () => 0, clearTimeout() {} };
  const { Chat } = await import("../src/chat.ts");
  // erfundene Anmeldung und eine Antwort, die erst später kommt – kein Netz
  await (sb().auth as unknown as { storage: { setItem: (k: string, v: string) => unknown } }).storage.setItem("gsra-app-auth", JSON.stringify({
    access_token: "kein.echter.zugang", refresh_token: "x", token_type: "bearer", expires_in: 86_400, expires_at: Math.floor(Date.now() / 1000) + 86_400,
    user: { id: "00000000-0000-4000-8000-000000000001", aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" } }));
  const echtesFetch = globalThis.fetch;
  let antworten: (r: Response) => void = () => undefined, gefragt: () => void = () => undefined;
  const unterwegs = new Promise<void>((ok) => { gefragt = ok; });
  globalThis.fetch = (() => new Promise<Response>((ok) => { antworten = ok; gefragt(); })) as typeof fetch;
  const gesagt: string[] = [];
  const c = new Chat(el() as unknown as HTMLElement, {
    lage: () => ({}), angemeldet: () => true, art: () => "kumpel", name: () => "Kim", lokal: () => null, sprache: () => "de", sparenStarten: () => null,
    vorlesen: (t) => gesagt.push(t), befehl: (f) => (f === "Okay" ? "" : null),
  });
  const frage = c.senden("Wer fährt vor mir?");
  await unterwegs;
  await c.senden("Okay");
  antworten(new Response(JSON.stringify({ text: "Vor dir fährt Lena." }), { status: 200, headers: { "Content-Type": "application/json" } }));
  await frage;
  globalThis.fetch = echtesFetch;
  await sb().auth.stopAutoRefresh();
  assert.deepEqual(gesagt, ["Vor dir fährt Lena."]);
});

test("Anzeige „Letzte Runden“: eine schnellere Runde bei trockener Strecke steht nicht als „+0,00“ da", async () => {
  const { zeitenBauen } = await import("../src/anzeigen.ts");
  // verglichen wird mit der Bestzeit bei der jetzigen Nässe – trockene Runden davor waren schneller
  const z = zeitenBauen([{ nr: 1, zeit: 97, gueltig: true }, { nr: 2, zeit: 109.5, gueltig: true }, { nr: 3, zeit: 110.25, gueltig: true }], { nr: 2, zeit: 109.5 }, String);
  assert.deepEqual(z.map((x) => x.diff), ["+0,75", "Bestzeit", "−12,50"]);
});
