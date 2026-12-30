// Weitere Simulationen (30.12.): was jede herausgibt, Rundengültigkeit laut Spiel, geschätzte Nässe, Vorhersage, laufende
// Reifenwerte – und dass über iRacing nichts anders klingt als vorher
import assert from "node:assert/strict";
import { test } from "node:test";
import { Aufzeichner, lesen } from "../src/aufzeichnung.ts";
import { setupAntwort } from "../src/boxenfunk.ts";
import { einheitenFuerTest, VORGABEN } from "../src/einheiten.ts";
import { NaesseSchaetzer } from "../src/naesse-schaetzung.ts";
import { wetterMeldung } from "../src/naesse.ts";
import { reifenLaufend, ReifenSammler, ReifenWaechter, reifenZeile } from "../src/reifen-messung.ts";
import { ungueltigSatz } from "../src/rundenansage.ts";
import { GESTRICHEN, Rundenzaehler, type Runde } from "../src/runden.ts";
import { startText } from "../src/sim-ansicht.ts";
import { istIracing, KENNUNGEN, kennungVon, kennungZuName, simDerStrecke, simFuerKi, simFunk, simHat, SIMS, simSetzen, simUmfang, streckeOhneSim } from "../src/simulationen.ts";
import type { Probe, Zustand } from "../src/typen.ts";
import { vorhersageSatz } from "../src/wetter.ts";
import { SIMS_MIT_STRECKEN } from "../../src/strecken-daten.ts";
import { setupAnker, setupAnkerLesen } from "../../src/setup-passend.ts";

einheitenFuerTest(VORGABEN.metrisch);
/** eine Simulation einstellen, danach wieder iRacing – sonst hängt der nächste Test davon ab */
const mit = <T>(k: string, f: () => T): T => { simSetzen(k); try { return f(); } finally { simSetzen(null); } };

test("Simulationen: Kennung, Name und Kürzel gehen auf, Unbekanntes bleibt iRacing", () => {
  assert.equal(new Set(KENNUNGEN.map((k) => SIMS[k].name)).size, 8);
  assert.equal(new Set(KENNUNGEN.map((k) => SIMS[k].kurz)).size, 8);
  for (const k of KENNUNGEN) {
    assert.equal(kennungVon(k), k);
    assert.equal(kennungZuName(SIMS[k].name), k);
    assert.ok((SIMS_MIT_STRECKEN as readonly string[]).includes(SIMS[k].hub), `${SIMS[k].hub} gibt es im Setup Hub`);
    if (k === "iracing") continue;
    assert.equal(simDerStrecke(`Monza · ${SIMS[k].kurz}`), k);
    assert.equal(streckeOhneSim(`Monza · Junior · ${SIMS[k].kurz}`), "Monza · Junior");
  }
  for (const k of [null, undefined, "", "constructor", "__proto__", "toString", "<b>"]) assert.equal(kennungVon(k), "iracing");
  for (const s of ["Autodromo Nazionale Monza", "Monza · Full Course", "Monza · ", "", null]) assert.equal(simDerStrecke(s), "iracing");
  assert.equal(streckeOhneSim("Monza · Full Course"), "Monza · Full Course");
  assert.equal(kennungZuName("BeamNG.drive"), null);
});

test("Was geht, was fehlt: iRacing kann alles bis auf die Vorhersage; jede Simulation nennt ehrlich ihre Lücken", () => {
  assert.deepEqual(simUmfang("iracing").fehlt, ["Wettervorhersage"]);
  assert.deepEqual(simFuerKi(), {}, "bei iRacing kommt nichts dazu");
  for (const k of KENNUNGEN.filter((x) => x !== "iracing")) {
    const u = simUmfang(k);
    assert.ok(u.fehlt.some((x) => /^Setup auslesen/.test(x)) && u.fehlt.some((x) => /^Boxenstopp/.test(x)), k);
    const ki = mit(k, simFuerKi);
    assert.equal(ki.simulation, SIMS[k].name);
    // Grenzen der Server-Funktion
    const fehlt = ki.simulation_gibt_nicht_heraus as string[];
    assert.ok(fehlt.length <= 32 && fehlt.every((w) => w.length <= 240) && String(ki.simulation_hinweis).length <= 400);
  }
  assert.ok(simUmfang("acc").fehlt.some((x) => /Abstände/.test(x)));
  assert.ok(!simUmfang("raceroom").fehlt.some((x) => /nass|vorhersage/i.test(x)), "ohne Wetter keine drei Zeilen dazu");
  assert.equal(istIracing(), true);
});

test("Startkarte: allgemein, erkannt, einschalten, noch nicht lesbar", () => {
  assert.match(startText({ kennung: null, fremd: null, einschalten: false }).text, /^Starte deine Simulation/);
  assert.equal(startText({ kennung: "acc", fremd: null, einschalten: false }).titel, "Assetto Corsa Competizione läuft");
  const f1 = startText({ kennung: "f1-25", fremd: null, einschalten: true });
  assert.equal(f1.titel, "Noch ein Schritt in F1 25");
  assert.ok(f1.schritte.some((x) => x.includes("20777")) && f1.tipp);
  // nichts einzuschalten: keine leere Anleitung
  assert.ok(startText({ kennung: "raceroom", fremd: null, einschalten: true }).schritte.length >= 2);
  assert.match(startText({ kennung: null, fremd: "BeamNG.drive", einschalten: false }).text, /noch nicht lesen/);
});

/** Runden zu 100 s, 60 Punkte je Sekunde; f(Sekunde in der Runde) liefert Abweichungen */
function fahrt(runden: Array<(s: number) => Partial<Probe>>, z = new Rundenzaehler()): Runde[] {
  const fertig: Runde[] = [];
  let t = 0;
  for (const f of runden) {
    for (let i = 0; i < 6000; i++) {
      const r = z.aufnehmen({ zeit: (t += 1 / 60), anteil: (i / 6000 + 0.00005) % 1, tempo: 50, gas: 1, bremse: 0, sprit: 50, aufStrecke: true, inBox: false, lage: 3, rundeGueltig: true, ...f(i / 60) } as Probe);
      if (r) fertig.push(r);
    }
  }
  return fertig;
}
const ganz = () => ({});

test("Rundengültigkeit: Es zählt das Urteil des Spiels, nicht jeder Meter neben der Strecke", () => {
  // Die erste Fahrt beginnt mitten auf der Strecke und wird nicht gemeldet, die letzte wird nicht mehr fertig
  const r = fahrt([
    ganz,
    (s) => (s > 40 && s < 43 ? { lage: 0 } : {}), // neben der Strecke, das Spiel lässt die Runde gelten
    (s) => (s > 60 ? { rundeGueltig: false, ...(s < 61 ? { lage: 0 } : {}) } : {}), // gestrichen bei 0,6
    (s) => (s > 20 && s < 20.1 ? { rundeGueltig: false } : {}), // kurzes Flackern
    (s) => (s > 80 && s < 90 ? { inBox: true, lage: 1, rundeGueltig: false } : {}), // Box: eigener Grund
    ganz,
  ]);
  assert.deepEqual(r.map((x) => x.gueltig), [true, false, true, false]);
  const weg = r[1], stelle = weg.vorfaelle![0];
  assert.equal(weg.vorfaelle!.length, 1);
  assert.equal(stelle.spiel, true);
  assert.ok(Math.abs(stelle.a! - 0.6) < 0.02);
  assert.notEqual(r[3].grund, GESTRICHEN, "in der Box gilt der Box-Grund");
  assert.match(ungueltigSatz(weg, [{ ort: "in Kurve 5", x: 0, art: "neben", spiel: true }], "de")!, /(zählt nicht|ungültig).*Kurve 5/);
  assert.match(ungueltigSatz(weg, [{ ort: "in turn 5", x: 0, art: "neben", spiel: true }], "en")!, /count|invalid/i);
  const satz = ungueltigSatz({ ...weg, grund: GESTRICHEN, vorfaelle: [] }, [], "de")!;
  assert.match(satz, /zählt nicht|ungültig/);
  assert.doesNotMatch(satz, /null|undefined|0x/);
});

test("Rundengültigkeit: steht das Urteil schon an der Linie, steht kein Ort dabei", () => {
  const r = fahrt([ganz, ganz, () => ({ rundeGueltig: false }), ganz, ganz]);
  assert.deepEqual(r.map((x) => x.gueltig), [true, false, true]);
  assert.equal(r[1].vorfaelle?.[0]?.a ?? null, null);
});

test("Nässe geschätzt: erst nach einer Minute Regen feucht, bei starkem Regen nass, danach trocknet es ab", () => {
  const n = new NaesseSchaetzer();
  const bei = (zeit: number, regen: number) => n.aufnehmen({ zeit, regen: regen / 100 }, "Slick");
  assert.deepEqual([[0, 0], [10, 10], [60, 10], [75, 10], [80, 60], [145, 60], [150, 0], [550, 0], [1150, 0]].map(([t, r]) => bei(t, r)), [1, 1, 1, 3, 3, 5, 5, 3, 1]);
  // Reifen allein (RaceRoom): Regenreifen = nass, Intermediates = feucht, Slicks sagen nichts
  const r = new NaesseSchaetzer();
  assert.deepEqual(["Wet", "Intermediate", "Soft", null].map((x) => r.aufnehmen({ zeit: 1, regen: null }, x)), [5, 3, null, null]);
  // regnet es schon beim Einsteigen, dann nicht erst seit eben; neue Sitzung = alles von vorn
  const s = new NaesseSchaetzer();
  assert.equal(s.aufnehmen({ zeit: 500, regen: 0.6 }, null), 5);
  assert.equal(s.aufnehmen({ zeit: 3, regen: 0 }, null), 1);
});

test("Wetter-Worte: geschätzt wird auch so gesagt, die Vorhersage nur, wo es eine gibt", () => {
  const wechsel: Parameters<typeof wetterMeldung>[0] = { art: "fahrbahn", von: "trocken", nach: "nass" };
  assert.match(wetterMeldung(wechsel, false)!, /^Die Strecke wird nass\./);
  assert.match(wetterMeldung(wechsel, false, true)!, /dürfte/);
  assert.match(wetterMeldung(wechsel, true, true)!, /should be wet/);
  assert.equal(vorhersageSatz(null, 0, false), "Eine Vorhersage gibt iRacing nicht heraus – das ist der Stand jetzt.");
  mit("acc", () => {
    assert.equal(vorhersageSatz([[10, 0.4], [30, 0]], 0, false), "Vorhersage: in 10 Minuten mäßiger Regen, in 30 Minuten kein Regen.");
    assert.equal(vorhersageSatz([[10, 0], [30, 0]], 0, false), "Laut Vorhersage bleibt es die nächsten 30 Minuten so: kein Regen.");
    assert.equal(vorhersageSatz([[10, 0.8]], 0, true), "Forecast: in 10 minutes heavy rain.");
  });
});

test("Reifen laufend: Rundenwerte, Kerntemperatur nur einmal, Wechsel am Profil erkannt", () => {
  const z = (rest: number, temp = 80) => ({ reifenLive: true, reifenRest: [rest, rest, rest, rest], reifenTemp: [temp, temp, temp, temp], reifenDruck: [180, 180, 180, 180] }) as unknown as Zustand;
  const s = new ReifenSammler();
  for (let i = 0; i < 40; i++) s.dazu(reifenZeile(z(0.9 - i * 0.0001)));
  const r = reifenLaufend(s)!;
  assert.deepEqual(r.live, { rest: true, temp: true, druck: true });
  assert.ok(Math.abs(r.zonen[0]! - 80) < 0.01 && r.zonen[0] === r.zonen[2]);
  assert.ok(Math.abs(r.rest[0]! - 0.9) < 0.01);
  // ohne Profil (Assetto Corsa Competizione) gibt es trotzdem Temperatur und Druck
  const ohne = new ReifenSammler();
  for (let i = 0; i < 40; i++) ohne.dazu(reifenZeile({ reifenTemp: [70, 71, 72, 73], reifenDruck: [180, 181, 182, 183] } as unknown as Zustand));
  const o = reifenLaufend(ohne)!;
  assert.equal(o.live.rest, false);
  assert.equal(Math.round(o.zonen[3]!), 71);
  assert.equal(Math.round(o.druck[3]!), 183);

  const w = new ReifenWaechter(), p = (inBox: boolean, tempo: number) => w.fahren({ runde: 3, lage: inBox ? 1 : 3, aufStrecke: true, inBox, tempo });
  p(false, 50);
  w.werte(z(0.7));
  const satz = w.satz;
  p(true, 0);
  w.werte(z(0.7));
  p(false, 50);
  assert.equal(w.satz, satz, "nur getankt");
  p(true, 0);
  w.werte(z(1));
  p(false, 50);
  w.werte(z(1));
  assert.equal(w.satz, satz + 1, "frische Reifen");
  assert.deepEqual(w.veraltet, [false, false, false, false]);
});

test("Aufzeichnung merkt sich, ob die Runde zählt, und in welcher Simulation gefahren wurde", async () => {
  const rec = new Aufzeichner();
  rec.sitzung({ strecke: "Monza · ACC", fahrzeug: "Ferrari 296 GT3", simulation: "acc" } as never);
  for (let i = 0; i < 200; i++) rec.probe({ zeit: i / 60, anteil: i / 1000, ...(i < 50 ? {} : { rundeGueltig: i < 100 }) } as Probe);
  const a = await lesen(await rec.datei("Test"));
  assert.deepEqual([10, 60, 150].map((i) => a.proben[i].rundeGueltig ?? null), [null, true, false]);
  assert.equal(kennungVon(a.sitzungen[0].sitzung.simulation), "acc");
});

test("Setup Hub: Verweis nennt die Simulation, iRacing-Verweise bleiben wie bisher", () => {
  const alt = setupAnker("Ferrari 296 GT3", "Monza")!;
  assert.equal(alt, setupAnker("Ferrari 296 GT3", "Monza", null, null, "iRacing"));
  assert.equal("simulation" in setupAnkerLesen(`#${alt}`)!, false);
  assert.equal(setupAnkerLesen(`#${setupAnker("Ferrari 296 GT3", "Monza", null, null, "ACC")}`)?.simulation, "ACC");
  assert.equal(setupAnkerLesen(`#${setupAnker("Ferrari 296 GT3", "Monza", null, null, "<img src=x>")}`)?.simulation, undefined);
});

test("Antworten des Renningenieurs nennen die richtige Simulation", () => {
  const eigen = mit("lmu", () => ({ de: setupAntwort("Stell den Heckflügel höher", false) ?? "", en: setupAntwort("Raise the rear wing", true) ?? "", funk: simFunk() }));
  assert.match(eigen.de, /Le Mans Ultimate/);
  assert.match(eigen.en, /Le Mans Ultimate/);
  assert.doesNotMatch(eigen.de + eigen.en, /iRacing/);
  assert.equal(eigen.funk, "Le Mans Ultimate");
  assert.equal(mit("acc", () => simHat("feld")), false);
  assert.equal(simHat("box"), true, "danach gilt wieder iRacing");
});
