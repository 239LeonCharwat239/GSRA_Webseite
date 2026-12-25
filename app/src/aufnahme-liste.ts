// Alles, was für den Renningenieur fertig aufgenommen wird (aufnahmen.ts): feste deutsche Sätze, Satzteile und
// Rundenzeiten. Die Liste kommt direkt aus den Vorlagen der App – ändert sich dort ein Satz, ändert sie sich mit.
// Aufgenommen wird in der Stimmen-Werkstatt nach der festen Liste werkzeuge/stimmen/ansagen.json (liste.mjs ergänzt sie).
// Nur für Werkzeuge und Tests, die App selbst lädt diese Datei nicht.
import { kurveText, type Befund, type Kurve } from "./analyse.ts";
import { ansage, nichtVerstanden, nochDran, zahlenAusschreiben, zumSprechen } from "./ansagen.ts";
import type { Schluessel } from "./ansagen.ts";
import { CRASH_VARIANTEN, variieren } from "./abwechslung.ts";
import { aufnahmeSchluessel } from "./aufnahmen.ts";
import { pruefSaetze } from "./chat.ts";
import { schadenMeldung } from "./crash.ts";
import { fahrerSatz } from "./fahrer-info.ts";
import type { Verhalten } from "./fahrverhalten.ts";
import { funkCheckAntwort } from "./funkcheck.ts";
import * as F from "./funk-texte.ts";
import { saetze } from "./funk.ts";
import { funksatz } from "./funksaetze.ts";
import { coachBilanzSatz, coachSatz } from "./live-coaching.ts";
import { ANSAGE_MODI, bilanzSatz, bremsAnsage } from "./mitfahren.ts";
import { wetterMeldung } from "./naesse.ts";
import { reifenAnsage } from "./reifen-stint.ts";
import { korrekturSatz, letzteRundeSatz, nichtsWarSatz, outlapSatz, SCHNELLER_BIS_KMH, SPAET_BIS_M, startSatz, ungueltigSatz, type StelleAnsage } from "./rundenansage.ts";
import type { VorfallArt } from "./ausflug.ts";
import type { Ursache } from "./ausflug-ursache.ts";
import type { Runde } from "./runden.ts";
import { rundenFunk, stellenRat, type RundenFakten } from "./rundenfunk.ts";
import { fensterOffen, pflichtSatz, planSatz, type Plan } from "./strategie.ts";
import type { FunkGrund } from "./ursachen.ts";
import { abstandSatz, type Gegner } from "./vorlagen.ts";

/** Alle Fassungen eines abwechselnden Satzes (waehle() nimmt nie zweimal dieselbe) */
function fassungen(f: () => string | null): string[] {
  const alle = new Set<string>();
  for (let i = 0; i < 200; i++) alle.add(f() ?? "");
  return [...alle].filter(Boolean);
}
const reihe = (von: number, bis: number) => Array.from({ length: bis - von + 1 }, (_, i) => von + i);

/** Vorlage an den Werten teilen: „Neue Bestzeit: {zeit}. Stark!“ → „Neue Bestzeit:“, „Stark!“ */
const RAHMEN: Schluessel[] = ["neueBestzeit", "letzte"];
const OHNE_WERTE: Schluessel[] = ["niemand", "nochNichts", "anmelden", "keineKi", "stoerung", "einrichtung", "nachbesprechung"];
const RUNDEN = 100, PLAETZE = 60;
/** Rundenzeiten in Zehnteln: 40,0 s bis 2:30,9 – längere (Nordschleife) spricht die bisherige Stimme */
const ZEITEN = reihe(400, 1509);

/** Rundenzeit, wie die App sie anzeigt (Tausendstel spielen zum Vorlesen keine Rolle) */
const zeit = (zehntel: number) => `${Math.floor(zehntel / 600)}:${String(Math.floor(zehntel / 10) % 60).padStart(2, "0")},${zehntel % 10}00`;

// ---------------------------------------------------------------- Sprüche während der Fahrt (Fund 24.12.)
// Runde, Abstände, Coaching und Mitfahren gab es nicht als Aufnahme – beim Fahren sprach deshalb fast nur das kleine Modell,
// und die Stimme klang anders als in der Werkstatt. Die Satzteile entstehen aus denselben Vorlagen, die auch sprechen: „|“
// steht für einen Wert, den es schon einzeln gibt (Rundenzeit, Kurve).
/** Vorlage an den Lücken teilen, danach Satz für Satz. Folgt noch ein Wert, endet der Teil mit „:“ – die Stimme bleibt dann oben,
 *  statt den Satz zu beenden */
const teile = (...texte: Array<string | null>): string[] => texte.flatMap((text) => (text ?? "").replace(/((in|nach|vor) )?Kurve \|/g, "|").split("|")
  .flatMap((x, i, alle) => {
    const t = x.replace(/^[^\p{L}\p{N}„]+/u, "").trimEnd();
    return saetze(!t || i === alle.length - 1 || /[.!?]$/.test(t) ? t : `${t.replace(/[\s,:;(–-]+$/, "")}:`);
  }));
/** dasselbe, dazu an Komma und Doppelpunkt: für Aufzählungen aus Werten („5 passen, 2 zu früh, einer zu spät“) */
const anPausen = (...texte: Array<string | null>) => teile(...texte.map((t) => (t ?? "").replace(/[,:] (?=\S)/g, "|")));

/** Kurven wie auf dem Streckenplan: „4“, „4 und 5“, „4 bis 6“ (kurven-offiziell.ts fasst eine Bremszone zusammen) */
const KURVEN = [...reihe(1, 40).map(String), ...reihe(1, 24).map((n) => `${n} und ${n + 1}`), ...reihe(1, 20).map((n) => `${n} bis ${n + 2}`), ...reihe(1, 12).map((n) => `${n} bis ${n + 3}`)];
/** So heißt der Renningenieur oft – andere Namen spricht das kleine Modell mit derselben Stimme */
const NAMEN = ("Kim Lars Max Tom Tim Jan Ben Leon Paul Lukas Finn Jonas Felix Nico Marco Stefan Michael Thomas Andreas Peter Markus Daniel Alex Chris Sven Kai "
  + "Mia Anna Lena Lisa Laura Julia Sarah Emma Sophie Marie Nina Jana Hannah Lea").split(" ");
/** Zeitunterschiede in Sekunden: Hundertstel bis 0,09, danach Zehntel */
const unterschiede = (bis: number) => [...reihe(1, 9).map((x) => x / 100), ...reihe(1, bis * 10).map((x) => x / 10)];

const K: Kurve = { nr: 0, name: "|", start: 0, scheitel: 0, ende: 0 };
const befund = (b: Partial<Befund>): Befund => ({ kurve: K, verlust: 0, einfahrt: 0, ausfahrt: 0, bremsDiffM: null, scheitelDiffKmh: 0, gasDiffM: null, ursachen: [], tipp: "", ...b });
const runde = (f: Partial<RundenFakten>, art = "kumpel") => fassungen(() => rundenFunk({ zeit: "|", art: "erste", unterschied: null, stelle: null, rennen: false, vor: null, hinter: null, schnellster: null, ...f }, art));
const gegner = (abstand: number, trend: number | null): Gegner => ({ name: "", nummer: "", abstand, trend, bekannt: true });
const ungueltig = (grund: string, mehr: Partial<Runde> = {}): Runde => ({ nr: 1, zeit: 100, gueltig: false, grund, sprit: null, spritEnde: null, inBox: false, punkte: [], ...mehr });
/** alle Fassungen einer ungültigen Runde mit diesen Stellen; der Ort ist eine Lücke („||“: ein anderer Ort als „|“) */
const mitStellen = (...s: Array<Partial<StelleAnsage>>) => fassungen(() => ungueltigSatz(ungueltig("Neben der Strecke"), s.map((x) => ({ ort: "|", x: 1, art: "neben", ...x })), "de"));
const ursache = (u: Partial<Ursache>): Ursache => ({ art: "untersteuern", mit: null, bremsM: null, kmh: null, grad: null, ...u });
/** alles, woran es liegen kann (ausflug-ursache.ts) */
const URSACHEN: Ursache[] = [
  ...[{}, { bremsM: 10 }, { kmh: 5 }].flatMap((mehr) => [ursache(mehr), ...(["gas", "bremse", "rollen"] as const).map((mit) => ursache({ art: "uebersteuern", mit, ...mehr }))]),
  ...reihe(2, SPAET_BIS_M / 5 + 1).map((x) => ursache({ art: "spaet", bremsM: 5 * x })), ...reihe(4, SCHNELLER_BIS_KMH + 1).map((kmh) => ursache({ art: "schneller", kmh })), ursache({ art: "gas" }),
];
const coach = (b: Partial<Befund>, vh?: Pick<Verhalten, "art" | "mit" | "referenz">, eng = false) => coachSatz(befund(b), vh as Verhalten | undefined, eng)?.de ?? null;
/** Funkspruch zur Stelle mit gemessenem Grund (ursachen.ts) */
const mitGrund = (b: Partial<Befund>, g: Partial<FunkGrund>) => stellenRat(befund(b), false, { rutscht: null, reserve: null, eng: false, ...g });
const RUTSCHEN = (["untersteuern", "uebersteuern"] as const).flatMap((art) => (["bremse", "gas", "rollen"] as const).map((mit) => ({ art, mit })));
/** Phase und Rat, die zusammen vorkommen (haftung.ts, ratArt) */
const RESERVEN: Array<NonNullable<FunkGrund["reserve"]>> = [
  { phase: "bremsen", rat: "fester" }, { phase: "einlenken", rat: "mitnehmen" }, { phase: "einlenken", rat: "tempo" }, { phase: "mitte", rat: "tempo" }, { phase: "ausgang", rat: "gas" }, { phase: "ausgang", rat: "tempo" },
];
const bremsen = (abweichung: number | null, vorKurveM: number | null = null) => bremsAnsage(0, abweichung, { de: "Kurve |", en: "", vorKurveM }, "alle", new Set())?.de ?? null;
const bilanz = (passend: number, frueh: number, spaet: number, meter = 0) =>
  bilanzSatz({ gemessen: passend + frueh + spaet, von: 40, passend, frueh, spaet, groesste: meter ? { nr: 1, meter } : null }, false, () => ({ de: "Kurve |", en: "", vorKurveM: null }));
const ziel = (z: Partial<F.Ziel>) => fassungen(() => F.zielText({ start: 5, ende: 5, ...z }, false)).map((t) => t.replace(/(?:, | )(Platz \d+)[,.](?: |$)/, "|$1|"));

function fahrSaetze(): string[] {
  const PLAN: Plan = { runden: 5, fehlt: 0, stopps: 0, fensterVon: null, fensterBis: null, liter: null, sparenL: null, sparenProzent: null, sparenGrenzeS: null };
  const quellen = (["referenz", "trocken", "feucht", "nass"] as const).map((art) => `${F.mitfahrQuellen(art, false)} (|)`);
  const staende = ["deine Bestzeit (|)", "deine Geist-Runde (|)", "deine Bestzeit (|, nass)", "deine Bestzeit (|, feucht)"];
  return [
    // Kurven und Orte
    ...KURVEN.map((name) => `${kurveText({ ...K, name })}:`),
    ...reihe(1, 30).flatMap((n) => [`in Kurve ${n}.`, `nach Kurve ${n}.`, `vor Kurve ${n}:`]),
    // nach der Runde (rundenfunk.ts)
    ...teile(
      ...(["trocken", "feucht", "nass"] as const).flatMap((fahrbahn) => [...runde({ art: "best", fahrbahn }), ...runde({ art: "langsamer", unterschied: 0, fahrbahn })]),
      ...unterschiede(20).flatMap((u) => runde({ art: "langsamer", unterschied: u })),
      ...unterschiede(10).flatMap((u) => runde({ art: "best", unterschied: u })),
      ...unterschiede(2.9).flatMap((u) => [...runde({ art: "langsamer", unterschied: u }, "knapp"), ...runde({ stelle: befund({ verlust: u }) }, "knapp")]),
      ...runde({ stelle: befund({ verlust: 0.3 }) }), ...runde({ art: "best" }, "motivator"),
      ...reihe(1, 16).map((x) => stellenRat(befund({ bremsDiffM: 5 * x }))),
      ...reihe(3, 30).map((x) => stellenRat(befund({ scheitelDiffKmh: -x }))),
      ...reihe(2, 20).map((x) => stellenRat(befund({ gasDiffM: 5 * x }))),
      stellenRat(befund({ bremsDiffM: -9, scheitelDiffKmh: -5 })),
      // warum dort Zeit liegt: das Auto rutscht, der Bogen ist enger, es bleibt Haftung übrig
      ...RUTSCHEN.map((r) => mitGrund({}, { rutscht: { ...r, staerke: "deutlich" } })), mitGrund({}, { eng: true }), ...RESERVEN.map((reserve) => mitGrund({}, { reserve })),
    ),
    // derselbe Grund als Zusatz hinter dem Messwert: jeder Messwert einmal als erster Satzteil, jeder Zusatz einmal
    ...anPausen(...reihe(3, 40).map((x) => mitGrund({ scheitelDiffKmh: -x }, { reserve: { phase: "mitte", rat: "tempo" } })), ...reihe(2, 24).map((x) => mitGrund({ gasDiffM: 5 * x }, { reserve: { phase: "ausgang", rat: "gas" } }))),
    ...anPausen(...RESERVEN.flatMap((reserve) => [mitGrund({ bremsDiffM: 10 }, { reserve }), mitGrund({ scheitelDiffKmh: -5 }, { reserve }), mitGrund({ gasDiffM: 10 }, { reserve })])),
    // Reifen lassen nach
    ...teile(...(["vorn", "hinten", "alle"] as const).flatMap((achse) => [...reihe(1, 9), 12, 16].map((x) => reifenAnsage({ achse, kostet: x / 10 }, null)))),
    ...anPausen(...reihe(1, 12).map((x) => reifenAnsage({ achse: "alle", kostet: 0.3 }, 5 * x))),
    // Zweikampf (vorlagen.ts): erst die Fassungen, in denen der Teil am Satzende steht
    ...anPausen(
      ...reihe(1, 15).flatMap((x) => [abstandSatz("kumpel", gegner(0.5, -x / 10), null), abstandSatz("kumpel", gegner(0.5, x / 10), null)]),
      ...reihe(1, 12).map((x) => abstandSatz("kumpel", null, gegner(0.5, -x / 10))),
      ...reihe(1, 30).map((x) => abstandSatz("kumpel", gegner(x / 10, 0), null)),
      ...reihe(1, 15).map((x) => abstandSatz("kumpel", null, gegner(x / 10, -0.2))),
      ...reihe(2, 8).map((r) => abstandSatz("kumpel", gegner(0.45 + r / 10, -0.1), null)),
      abstandSatz("motivator", gegner(0.5, 0), null), abstandSatz("motivator", gegner(0.5, -0.2), null),
    ),
    // ungültige Runden (rundenansage.ts)
    ...teile(
      ...reihe(1, 8).flatMap((x) => [...mitStellen({ x }), ...mitStellen({ x, art: null }), korrekturSatz({ ort: "|", x, art: "neben" }, "de")]),
      ...(["kontrolle", "wand", "auto"] as const).flatMap((art) => [...mitStellen({ art }), korrekturSatz({ ort: null, x: 0, art }, "de")]),
      ...mitStellen({ x: 0 }), korrekturSatz({ ort: "|", x: 0, art: "neben" }, "de"), ...[3, 5, 7].flatMap((male) => mitStellen({ male })),
      // mehrere Stellen: wie oft, wo, zusammen – und X je Stelle, wenn sie verschieden sind
      ...([["neben", 8], ["kontrolle", 4], ["wand", 4], ["auto", 4], [null, 6]] as Array<[VorfallArt | null, number]>).flatMap(([art, bis]) => reihe(2, bis).flatMap((n) => mitStellen(...reihe(1, n).map(() => ({ art }))))),
      ...(["neben", "kontrolle", "wand", "auto"] as const).flatMap((art) => [...mitStellen({ art }, { art: null, ort: "||" }), ...mitStellen({ art }, { art, ort: "||" })]),
      ...reihe(1, 15).flatMap((x) => mitStellen({}, { x, ort: "||" })), ...reihe(1, 8).map((x) => `${x}x.`),
      // woran es lag: einzeln und als häufigster Grund
      ...URSACHEN.flatMap((u) => mitStellen({ ursache: u })), ...URSACHEN.flatMap((u) => mitStellen({ ursache: u }, { ursache: u }, { ursache: u })),
      ...["Zurückgesetzt", "Datenlücke", "Rückwärts über die Linie", "Nicht auf der Strecke"].map((g) => ungueltigSatz(ungueltig(g), [], "de")),
      ...fassungen(() => ungueltigSatz(ungueltig("", { inBox: true }), [], "de")), nichtsWarSatz(true, false), nichtsWarSatz(false, false),
    ),
    // Live-Coaching
    ...teile(
      ...[10, 20, 30].map((m) => coach({ bremsDiffM: m })), ...reihe(3, 25).map((v) => coach({ scheitelDiffKmh: -v })),
      coach({ bremsDiffM: -9, scheitelDiffKmh: -5 }), coach({ gasDiffM: 20 }),
      ...(["untersteuern", "uebersteuern"] as const).flatMap((art) => (["bremse", "gas", "rollen"] as const).map((mit) => coach({}, { art, mit, referenz: "nicht" }))), coach({}, undefined, true),
      ...unterschiede(2.9).flatMap((u) => [coachBilanzSatz([{ kurve: K, vorher: u, jetzt: 0 }], false), coachBilanzSatz([{ kurve: K, vorher: 0, jetzt: u }], false)]),
      ...staende.flatMap((s) => [F.coachStart(s, 3, false), F.coachArchivDa(s, false)]),
      F.coachWartet(1, false), F.coachWartet(2, false), F.coachNahDran("", false), F.COACH_AUS.de, F.COACH_ABO.de,
    ),
    // „Fahr eine Runde mit mir“
    ...teile(
      ...reihe(1, 6).flatMap((x) => [bremsen(-5 * x), bremsen(5 * x)]), bremsen(0), bremsen(null), ...reihe(2, 25).map((n) => bilanz(n, 0, 0)),
      ...quellen.flatMap((q) => [...ANSAGE_MODI.map((modus) => F.mitfahrStart({ quelle: q, anzahl: 0, mitten: true, modus }, false)), F.mitfahrNaechste(q, 0, false), F.mitfahrJetzt(q, 0, false), F.mitfahrWechsel(q, false)]),
      ...ANSAGE_MODI.map((modus) => F.modusGewechselt(modus, false)), F.mitfahrNeueVorlage(false, false), F.mitfahrNeueVorlage(true, false), F.mitfahrWartet(false), F.mitfahrPause(false),
    ),
    ...anPausen(
      ...reihe(3, 40).map((x) => bremsen(null, 10 * x)),
      ...reihe(1, 25).map((n) => bilanz(n, 1, 0)), ...reihe(1, 15).flatMap((n) => [bilanz(1, n, 0), bilanz(1, 0, n)]),
      ...reihe(2, 16).flatMap((x) => [bilanz(1, 1, 0, -5 * x), bilanz(1, 0, 1, 5 * x)]),
    ),
    // Zielflagge, Funkstille, Strategie, Strafen, Wetter, Schaden
    ...teile(
      ...reihe(1, PLAETZE).flatMap((ende) => ziel({ ende })), ...reihe(1, 30).flatMap((n) => ziel({ start: 5 + n })), ...ziel({ start: 1 }),
      ...ziel({ liegengeblieben: "ohne Sprit" }), ...ziel({ liegengeblieben: "ja" }),
      ...fassungen(() => F.funkStille(false)), ...fassungen(() => F.funkWiederAn(false)),
      ...fassungen(() => variieren(planSatz(PLAN, false))).map((t) => t.replace(": ", "|")), planSatz({ ...PLAN, zuSpaet: true, fehltOhneReserve: 0 }, false),
      fensterOffen(1, false).replace(": ", "|"), pflichtSatz({ grund: "strafe" }, null, false), pflichtSatz({ grund: "reparatur" }, PLAN, false),
      ...(["duStrafe", "duVerwarnung", "duReparatur"] as const).map((k) => fahrerSatz("de", k)),
      ...([{ art: "regen_beginnt" }, { art: "regen_endet" }, ...[["nass", "trocken"], ["trocken", "nass"], ["feucht", "nass"], ["nass", "feucht"]].map(([von, nach]) => ({ art: "strecke", von, nach }))] as Parameters<typeof wetterMeldung>[0][]).map((e) => wetterMeldung(e, false)),
      schadenMeldung({ fahrhoeheMm: null, lenkungSchiefGrad: null, topspeedJetztKmh: null, topspeedVorherKmh: null, ausfluege: 0, messung: { lenkung: true, topspeed: true } } as Parameters<typeof schadenMeldung>[0], new Set(), false),
    ),
    // Antworten ohne KI: Bestzeit, Sprit, Name, Probe
    ...teile(ansage("de", "beste", { zeit: "|", nr: 1 }), ...NAMEN.map((name) => ansage("de", "probe", { name })), funksatz("de", "name", "Kim").replace(", ", "|")),
    ...reihe(3, 60).map((r) => saetze(ansage("de", "sprit", { r, l: "", v: "" }))[0]!),
  ];
}

/** Deutsche Sätze und Satzteile zum Aufnehmen, in Worten geschrieben (ohne doppelte) */
export function festeSaetze(): string[] {
  const liste = [
    ...OHNE_WERTE.map((k) => ansage("de", k)),
    ...RAHMEN.flatMap((k) => ansage("de", k, { zeit: "|" }).split("|")),
    ...reihe(1, PLAETZE).map((p) => ansage("de", "platz", { p })),
    ...reihe(1, RUNDEN).flatMap((nr) => [ansage("de", "rundeUngueltig", { nr }), ansage("de", "runde", { nr, zeit: "" })]),
    ...ZEITEN.map(zeit),
    nichtVerstanden("de"), nochDran("de"), funksatz("de", "gern"), funksatz("de", "schnellsteDu"),
    ...["kumpel", "motivator", "knapp", "locker"].flatMap(pruefSaetze),
    ...CRASH_VARIANTEN.de,
    ...["Diese Runde musst du rein, sonst reicht der Sprit nicht.", "Alles klar, kein Piepen mehr."].flatMap((s) => fassungen(() => variieren(s))),
    ...[startSatz, letzteRundeSatz, outlapSatz, funkCheckAntwort].flatMap((f) => fassungen(() => f("de"))),
  ].map((s) => s.replace(/\s*[:.]+\s*$/, (e) => (e.includes(":") ? ":" : ".")));
  const nach = new Map<string, string>();
  for (const satz of [...liste, ...fahrSaetze()]) {
    const text = zahlenAusschreiben(zumSprechen(satz, "de")).replace(/[„“”"()]/g, "").replace(/\s+/g, " ").replace(/^[\s.,:–-]+/, "").replace(/\s*:[\s.]*$/, ":").trim();
    const k = aufnahmeSchluessel(text);
    if (k && !nach.has(k)) nach.set(k, text);
  }
  return [...nach.values()];
}
