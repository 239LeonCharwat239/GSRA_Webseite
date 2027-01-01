// GSRA-App – Oberfläche: Live, Runden, Vergleich, Sprit & Stint.
// Daten kommen aus der Simulation (Rust, Ereignisse „gsra://…“) oder aus der Demo. Alle Texte per textContent.

import { t as inSprache } from "../../src/sprache.ts";
import { grundSprache, spracheEinrichten } from "./sprache-app.ts"; // muss zuerst kommen: stellt Datum, Zahlen und Texte um
import { Rundenzaehler, xDerRunde, type Flaeche, type Runde } from "./runden.ts";
import type { VorfallStelle } from "./ausflug.ts";
import { ursacheFinden, type Ursache } from "./ausflug-ursache.ts";
import { abtasten, delta, feinVon, kurveKurz, kurvenBenennen, kurvenFinden, kurvenName, kurveText, meterText, sekunden, vergleichen, zahl, zeitBei, FEIN, RASTER, type Befund, type Kurve, type Spur, type Vergleich } from "./analyse.ts";
import { abzeichenLesen, konstanzJeKurve, konstanzSatz, neueAbzeichen, optimaleRunde, ernsthaft, planErstellen, planLesen, planPruefen, unsaubereKurve, type Fortschritt, type KurvenKonstanz, type OptimaleRunde, type Plan as UebungsPlan, type TrainingsRunde, type Unsauber } from "./training.ts";
import { balance, balanceStaerke, fahrverhalten as lenkverhaltenErkennen, lenkModell, modellRunden, type Balance, type LenkModell, type Fahrverhalten as Lenkverhalten, type Verhalten } from "./fahrverhalten.ts";
import { abstandZusammensetzen, linieNeben, mitMessung, streckeAusRunden, type StreckeAusRunden } from "./strecke-aus-runden.ts";
import { autoLack, beiLack, type AutoLack } from "./lackierung.ts";
import { beiGrafik, erkannteStufe, geraetMerken, grafikDrosseln, grafikProfil } from "./grafik.ts";
import { BEGRIFFE, begriffFuer, VERHALTEN_FRAGE, verhaltenAntwort, verhaltenFuerKi, verhaltenMerkmale, verhaltenTitel, verhaltenWas, verhindern } from "./fahrverhalten-erklaert.ts";
import { alsKurven, kurvenBezeichnung, type OffizielleKurve } from "./kurven-offiziell.ts";
import { kurvenDerStrecke, kurvenLernen, zaehlungGeprueft } from "./kurven-strecken.ts";
import { Abspieler, abstandBei, stelleBeiZeit, zeitBeiStelle } from "./abspielen.ts";
import { bandBauen, zeichnen3d, type Band } from "./ansicht3d.ts";
import { reifenRat, VORHERSAGE, vorhersageSatz, wetterBericht, wetterFrage, wetterLage } from "./wetter.ts";
import { bisZiel, rundenzeitRennen, rundenzeitSchnitt, verbrauchProRunde, verbrauchStrategie } from "./sprit.ts";
import { DemoQuelle } from "./demo.ts";
import { Diagramme, verlaufZeichnen, type Plot } from "./diagramm.ts";
import type { Feld, Probe, Sitzung, Status } from "./typen.ts";
import { angemeldet, anmeldeText, beiKontoWechsel, hinweis, kontoOffline, kontoStarten } from "./konto-ansicht.ts";
import { istDemoRunde } from "./konto-runden.ts";
import { aboLaden, aboStufe, beiAboAenderung, hatAlliance, hatPole, poleKasten, probe, probeAbgleichen, probeAnbieten, probeEinrichten, tagText } from "./abo.ts";
import { fairness, inAnzeige, setupVergleich, type Merkmal } from "./setup-vergleich.ts";
import { autoBild, autoPaar, autoSaetze, autosHier, klasseVon, kurzNamen } from "./autoklasse.ts";
import { beiEinheiten, mengeName, mengeWert, streckeText, tempoFaktor, tempoName, tempoText, tempText, wegText } from "./einheiten.ts";
import { FAHRBAHN_NAME, fahrbahnVon, gemischt, gruppe, istRegenreifen, nassStufe, nassZusatz, ohneRat, regenProzent, regenWort, rundenWetter, schnellsteBei, SitzungsWetter, wetterBei, wetterMeldung, type Fahrbahn } from "./naesse.ts";
import "./farbwelt.ts"; // Hell/Dunkel und Farbwelt sofort anwenden
import { anzeigeEinrichten } from "./anzeige-einstellungen.ts";
import { fortschrittEinrichten } from "./fortschritt-ansicht.ts";
import { kurzeZeit } from "./streckenziele.ts";
import { leisteEinrichten } from "./leiste.ts";
import { beiFarbsehen, messfarben, sehen } from "./farbsehen.ts";
import { farbsehenEinrichten } from "./farbsehen-dialog.ts";
import { extras, extrasEinrichten } from "./extras.ts";
import { BLICK_NULL, blickVeraendert, gestenEinrichten, type Blick } from "./blick-steuerung.ts";
import { checkZeilen, kurveImBereich, kurvenWerte } from "./kurven-check.ts";
import { grenze, haftungFuerKi, haftungsBild, kraefte, type Grenze, type Kraefte } from "./haftung.ts";
import { haftungKarte, type HaftungsDaten } from "./haftung-ansicht.ts";
import { funkGrund, gruendeFuerKi, gruendeJeKurve, grundSatz, haftungsSchnitt, vorfallGrund, type FunkGrund, type KurvenGrund, type Paar } from "./ursachen.ts";
import { achsLinien, fahrwerkFuerKi, fahrwerkHinweise, fahrwerkWerte, schnelleKurven, type Worte } from "./fahrwerk.ts";
import { fahrwerkFuellen } from "./fahrwerk-ansicht.ts";
import { stintEinrichten } from "./reifen-stint-ansicht.ts";
import { setupKennung, type Setup } from "./fahrzeug-setup.ts";
import { belege, MIN_RUNDEN, ratFuerKi, ratGesprochen, setupRat, type SetupRat } from "./setup-rat.ts";
import { SetupBuch, setupFuerKi, setupKachelnFuellen, setupSatz, tagebuchFuerKi, wirkungAntwort } from "./setup-ansicht.ts";
import type { SetupRunde } from "./setup-tagebuch.ts";
import { reifenAnsage, reifenMeldung, reifenWechsel, stintAuswerten, stintFuerKi, stintKopf } from "./reifen-stint.ts";
import { schwimmwinkel } from "./fahrzeug-bewegung.ts";
import { aufnahmeAbspielen, beiFehlenderStimme, beiSpruch, funkBeschaeftigt, funkLaden, funkSpeichern, funkStoppen, gespraechSetzen, erfolgston, ganzAufgenommen, KLAENGE, piepen, signalton, signaleVorbereiten, sprechen, spotterSprechen, stimmenFuer, systemTonSetzen } from "./funk.ts";
import { absicht, ansage, mitPunkt, nichtVerstanden, nochDran, zahlIn } from "./ansagen.ts";
import { spracheName, spracheVonText } from "./sprachen.ts";
import { gedaechtnisVerdichten, kiFragen, kiVerfuegbar, merkenSpeichern, persoenlichkeitLaden, type Persoenlichkeit } from "./ki.ts";
import { messwerteKodieren } from "../../src/stint-messwerte.ts";
import { setupAnker } from "../../src/setup-passend.ts";
import { NaesseSchaetzer } from "./naesse-schaetzung.ts";
import { startKarteEinrichten } from "./sim-ansicht.ts";
import { istIracing, kennungVon, kennungZuName, simDerStrecke, simFuerKi, simFunk, simHat, simName, SIMS, simSetzen, streckeOhneSim } from "./simulationen.ts";
import "../../src/hinweise.ts";
import { bremspunkte, sparAuswerten, sparBasis, sparText, sparTipp, type Bremspunkt, type SparAuswertung, type SparBasis } from "./sparen.ts";
import { Chat, pruefSatz, pruefSaetze } from "./chat.ts";
import { Spotter, spotterSatz } from "./spotter.ts";
import { abstandSatz, NAH_HINTER, NAH_VOR, rufname, type Gegner } from "./vorlagen.ts";
import { COACH_ABO, COACH_AUS, coachArchivDa, coachNahDran, coachStart, coachWartet, funkStille, funkWiederAn, mitfahrJetzt, mitfahrNaechste, mitfahrNeueVorlage, mitfahrPause, mitfahrQuellen, mitfahrStart, mitfahrWartet, mitfahrWechsel, modusGewechselt, zielText } from "./funk-texte.ts";
import { istErklaerfrage, istMehrteilig, ruheBefehl, teilfragen, zuordnen, type Zuordnung } from "./verstehen.ts";
import { funksatz, schnellsteSatz } from "./funksaetze.ts";
import { feldEingefahren, ichBinSchnellster, SchnellsteWaechter, schnellsteImFeld } from "./schnellste-runde.ts";
import { imZweikampf, rundenFunk } from "./rundenfunk.ts";
import { unbelegteZahlen } from "./faktencheck.ts";
import { feldAuszug, feldZeit, zeitAbstand } from "./feld-lage.ts";
import { BoxMesser } from "./box-messung.ts";
import { GENUG_RUNDEN, messStand, Vermesser, vermessenAn, vermessenSetzen } from "./vermessen.ts";
import { briefingSatz, sitzungsArt, veranstaltungLage } from "./briefing.ts";
import { autoAntwort, autoFrage, simUhr, zustandKacheln, zustandLage } from "./zustand.ts";
import { Feldrunden, deltaZu, verlustIn, type FeldRunde } from "./feldreferenz.ts";
import { CrashWaechter, crashSatz, Fahrverhalten, schadenBild, schadenMeldung, schwererSchaden, VorfallZaehler, type Einschlag } from "./crash.ts";
import { aenderung, aenderungSatz, iratingAntwort, iratingFrage, iratingLage } from "./irating.ts";
import { Aufzeichner, lesen, Wiedergabe, type Aufnahme } from "./aufzeichnung.ts";
import { lageFuer, ohneLeere } from "./lage-auswahl.ts";
import { Stintplaene } from "./stintplan.ts";
import { hochladen as kontoHochladen, holen as kontoHolen, liste as kontoListe, loeschen as kontoLoeschen } from "./aufzeichnung-konto.ts";
import { ANSAGE_MODI, ansageModusBefehl, bilanzSatz, bremsAnsage, bremsStellen, bremsStellenAusReferenz, kurveNachBremspunkt, Mitfahrer, mitfahrBefehl, wichtigeBremspunkte, type AnsageModus } from "./mitfahren.ts";
import { coachBefehl, coachBilanz, coachBilanzSatz, coachingPlan, LiveCoach, type CoachHinweis } from "./live-coaching.ts";
import { korrekturSatz, letzteRundeSatz, ortText, nichtsWarSatz, outlapSatz, startSatz, stelleFuerKi, stellenKurz, ungueltigSatz, type StelleAnsage } from "./rundenansage.ts";
import { funkCheckAntwort } from "./funkcheck.ts";
import { boxPflicht, istStrategieFrage, pflichtSatz, planen, planSatz, StrategieWaechter, wiedereinstieg, wiedereinstiegSatz, type BoxPflicht, type Hintermann, type Plan, type StrategieLage } from "./strategie.ts";
import { restBisZiel, boxAntwort, boxBefehle, boxEnglisch, boxFrage, boxStand, boxVerlustMessen, boxWunschLesen, empfehlung, setupAntwort, setupFrage, spritBisZiel, type BoxLage } from "./boxenfunk.ts";
import { referenzAnsicht } from "./referenz-ansicht.ts";
import { detailAntwort, detailFrage, fahrerSatz, fahrerZusatz, lizenzText, NachbarWaechter, StrafenWaechter, strafeAus, strafeSatz, werMitInfo, type Strafe } from "./fahrer-info.ts";
import { eigeneRundeTeilen, feldRundeTeilen, referenzenLaden, referenzGanz, referenzKarten, referenzLoeschen, referenzWahl, referenzZeilen, type Referenz, type RefKarte, type RefZeile, type SitzungsInfo } from "./referenz.ts";
import { namenErsetzen } from "./datenschutz.ts";
import { karteBauen, karteZeichnen, verlustJeAbschnitt, type Karte, type KartenProjektion } from "./strecke.ts";
import { Rennbeobachter, berichtErstellen, rundenzeitText, stelleText } from "./rennbericht.ts";
import { verkehrZeigen } from "./verkehr-ansicht.ts";
import { teilenEinrichten } from "./teilen-dialog.ts";
import { geteiltEinrichten } from "./geteilt-ansicht.ts";
import type { GeteilterVergleich } from "./vergleich-teilen.ts";
import { startbildZeigen } from "./startbild.ts";
import { ladeAnzeige } from "../../src/ladeanimation.ts";
import { istRennen, letzteRundeSofort, liveNachbarn, livePlatz } from "./feld-live.ts";
import { anrufleisteEinrichten, anrufWahl, leistenText, type Nachricht } from "./anrufleiste.ts";
import { anrufAnsageEinrichten } from "./anruf-ansage.ts";
import { anrufTat, beiGsraSeite, bereicheAbmelden, bereicheAnmelden, messengerBereithalten, webAktiv, webEinrichten, webMenueAnmelden, webNeuLaden, webSuche, webVerbergen, webZeigen } from "./webbereich.ts";
import { sprechtasteEinrichten, type SprechtasteSteuerung } from "./sprechtaste.ts";
import { angemeldeteId, webseitenSchluessel } from "./konto.ts";
import { Praesenz } from "./praesenz.ts";
import { reEinstellungenEinrichten } from "./re-einstellungen.ts";
import { fensterEinrichten, profilbildZeigen, sichtbarkeitStarten, sichtbarkeitStoppen } from "./kopf.ts";
import { aktualisierungEinrichten } from "./aktualisierung.ts";
import { eigeneStimmeEinrichten } from "./eigene-stimme.ts";
import { kiStimmenEinrichten } from "./ki-stimmen.ts";
import { ablegen, alleRundenLeicht, alsRunde, lackFelder, profilLaden, rundenDerStrecke, streckeLoeschen, streckenKarten, type ArchivRunde, type StreckenKarte } from "./rundenarchiv.ts";
import { querMitteln } from "./querneigung.ts";
import { abstandZurIdeallinie, asphaltProfil, ideallinie, linientreue, TREFFER_M, treueSatz, type Linientreue } from "./ideallinie.ts";
import { anUntergrundAnpassen, mitBreiten, randsteineFinden, zusammenfassen, type Streckenprofil, type Ursprung } from "./profil.ts";
import { eintraege, letzteFahrt, nachStrecke, passt, type Eintrag, type Fahrt } from "./rundenwahl.ts";
import { gemeinsamLaden, gemeinsamTeilen, gemeinsamZurueckziehen, linieUmrechnen, teilenAn, teilenSetzen, zusammenfuehren, type GemeinsamesProfil } from "./strecken-gemeinsam.ts";
import { ibtDialogEinrichten, ergebnisText } from "./ibt-ansicht.ts";
import { IbtAuto, type TelemetrieDatei } from "./ibt-auto.ts";
import { ersatzlinie, pfadAusLinie, streckeAusKarte, streckeAusProfil, Szene3d, ueberFarbe, unterFarbe, type Auto3d, type Kamera3d, type Pfad, type Strecke3d } from "./szene3d.ts";
import { ausschnittFolgen, gangBei, GRUPPEN_NAME, SpurLeiste, wertBei, ZEILEN_VORLAGEN, ZEILEN_WAHL, zeilenErgaenzen, zeilenLesen, type ZeilenId } from "./spur-leiste.ts";
import { autoFoto, autoOben, autoSeite, autoForm, type AutoForm } from "./auto-datei.ts";
import { autoTyp, type AutoTyp } from "./automodelle.ts";
import { kurveBei, TippSpalte } from "./tipps-spalte.ts";
import { kontoAutoAn, kontoRundenEinrichten } from "./konto-runden-ansicht.ts";
import { fremdeEinrichten } from "./fremde-ansicht.ts";
import { herkunft, ohneLenkung, referenzHolen, refSchluessel, type Geladen } from "./fremde-runden.ts";
import { webAnsicht, webseitenZiel } from "./web-ansicht.ts";
import { gangText } from "./lenkrad-anzeige.ts";
import { videoEinrichten, type VideoQuelle } from "./video-dialog.ts";
import { kurveAnfang, kurveRaus, pedalVerlauf, videoMasse } from "./video-plan.ts";
import { AbstandTrend, autosBauen, flaggeAus, kartenBild, lenkradForm, nebenMeter, platzBauen, rangBauen, ratingKurz, restText, spritBauen, umfeldBauen, zeitenBauen, klassenPlatz, mehrereKlassen, type AnzeigeStand, type KartenBild, type StandWunsch } from "./anzeigen.ts";
import { vorlageBauen, type PedalVorlage } from "./anzeigen-vorlage.ts";
import { anzeigenBefehl } from "./anzeigen-befehl.ts";
import { anzeigenEinrichten, type Anzeigen } from "./anzeigen-seite.ts";

startbildZeigen();

const $ = <T extends HTMLElement = HTMLElement>(id: string) => {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Element #${id} fehlt`);
  return e as T;
};
const neu = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text?: string) => {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
};

// ---------------------------------------------------------------- Abo-Stufen (Wunsch 07.12., abo.ts)
/** Tipps, Fahrverhalten, Coaching, Ansagen, Übungsplan: im Pole-Abo – und immer bei Demo-Runden (zum Ausprobieren) */
function pole(): boolean {
  if (hatPole() || demo.laeuft) return true;
  const x = auswahl.x ? archiv.info.get(auswahl.x) : undefined;
  return !!x && istDemoRunde({ strecke: x.strecke, fahrzeug: x.fahrzeug });
}
function aboOeffnen() {
  webBereichZeigen("abo.html");
}
/** „0,31 s“ – ohne Vorzeichen, für Sätze */
const sek = (s: number) => `${Math.abs(s).toFixed(2).replace(".", ",")} s`;

export const zeitText = (s: number | null | undefined) => rundenzeitText(s ?? null);
/** Sprit in der gewählten Einheit (Liter oder Gallonen) */
const liter = (l: number | null | undefined, stellen = 1) => (l == null || !Number.isFinite(l) ? "–" : `${zahl(mengeWert(l), stellen)} ${mengeName()}`);

// ---------------------------------------------------------------- Zustand
const zaehler = new Rundenzaehler();
// Trocken, feucht, nass (Frage 22.12.): Verglichen wird von selbst nur mit Runden bei ähnlicher Nässe (naesse.ts)
const sitzungsWetter = new SitzungsWetter();
const jetztGruppe = (): Fahrbahn => sitzungsWetter.fahrbahn ?? "trocken";
const besteFuer = (g: Fahrbahn = jetztGruppe()): Runde | null => schnellsteBei(zaehler.runden, g);
/** „ (nass)“ hinter Zeiten und Quellen – leer, wenn trocken */
const nassKlammer = (g: Fahrbahn) => (g === "trocken" ? "" : ` (${g})`);
let sitzung: Sitzung | null = null;
let status: Status | null = null;
/** meldet der Sprechtaste, ob iRacing läuft (Signalwort hört nur dann mit – Fund 05.12., Musik am Laptop) */
let sprachSim: ((an: boolean) => void) | null = null;
const istApp = "__TAURI_INTERNALS__" in window;
/** Farbsehen, mit dem die mitlaufenden Diagramme zuletzt gezeichnet wurden (Wechsel → neu färben, ohne das Abspielen zurückzusetzen) */
let spurSehen: string | null = null;
const verlauf = { tempo: [] as number[], gas: [] as number[], bremse: [] as number[] };
let groessterMeter = 0;
// Streckenkarte (entsteht aus der ersten gültigen Runde) und Farben der letzten Runde gegen die Bestzeit
let karte: Karte | null = null;
let letzterVerlust: Float64Array | null = null;
let kurvenMarken: { i: number; text: string }[] = [];

// Rennbericht: Plätze und Zweikämpfe aus dem Stand aller Autos
const beobachter = new Rennbeobachter();
/** Aktueller Platz: im Rennen live aus der gefahrenen Strecke, sonst der offizielle */
function platzJetzt(): number | null {
  if (istRennen(sitzung?.sitzungsart ?? (demo.laeuft ? "Rennen" : null))) {
    const p = livePlatz(letztesFeld);
    if (p != null) return p;
  }
  return beobachter.platz;
}
/** Platz in der eigenen Klasse – danach rechnen iRating und Fortschritt; bei nur einer Klasse dasselbe wie platzJetzt() */
const klassenPlatzJetzt = (): number | null => klassenPlatz(letztesFeld, sitzung?.fahrer ?? [], imRennen()) ?? platzJetzt();
/** So viele Runden standen schon da, als diese Sitzung begann. Training, Qualifying und Rennen laufen in iRacing in einem Stück weiter –
 *  die Runden bleiben für Bestzeit und Coaching, im Bericht zum Rennen zählen nur seine eigenen (Fund 31.12.) */
let sitzungAb = 0;
const sitzungsRunden = (): Runde[] => (sitzungAb > 0 && imRennen() ? zaehler.runden.slice(sitzungAb) : zaehler.runden);
const eigeneRundenzeit = () => rundenzeitSchnitt(zaehler.runden.filter((r) => gruppe(r) === jetztGruppe())) ?? rundenzeitSchnitt(zaehler.runden) ?? zaehler.beste?.zeit ?? null;
/** Fund 25.12.: Vor der ersten eigenen Runde galten überall 90 Sekunden – auf der Nordschleife kamen die Abstände damit um ein
 *  Vielfaches zu klein heraus. iRacing nennt für jedes Auto eine typische Rundenzeit dieser Strecke. */
const typischeRundenzeit = () => eigeneRundenzeit() ?? sitzung?.rundenzeitTypisch ?? 90;
/** Sekunden zwischen zwei Autos (Runde + Streckenanteil). Fund 22.12.: „Anteil mal Rundenzeit“ tut so, als wäre man
 *  überall gleich schnell – auf der Geraden kamen zu große, in Kurven zu kleine Abstände heraus. Mit Bestzeit zählt die
 *  Zeit, die du für genau dieses Stück brauchst. */
const kurvenRunde = (): Runde | null => [besteFuer(), zaehler.beste].find((r) => (r?.punkte.length ?? 0) > 50) ?? null;
const mitZeitkurve = () => kurvenRunde() != null;
function sekundenZwischen(hinten: number, vorn: number): number {
  const b = kurvenRunde();
  return b ? zeitAbstand(hinten, vorn, b.zeit, (a) => zeitBei(b.punkte, a)) : zeitAbstand(hinten, vorn, typischeRundenzeit());
}
// Spotter: „Auto links/rechts“ sofort und ohne KI (Wunsch 25.11.)
let letzteSeite: number | null = null;
const spotter = new Spotter((s) => {
  const sprache = ansageSprache();
  spotterSprechen(spotterSatz(s, sprache), funkE, sprache);
});

// Sprache der festen Ansagen (Wunsch 26.11.: alle Sprachen, nicht nur Deutsch): die eingestellte Sprache, bei
// „Automatisch“ die Sprache der letzten Frage (sonst die der App)
let frageSprache: string | null = null;
function ansageSprache(frage?: string): string {
  const s = persoenlichkeit?.sprache ?? "auto"; // ohne Anmeldung: Sprache der Frage
  if (s !== "auto") return s;
  const erkannt = frage ? spracheVonText(frage) : null;
  if (erkannt) frageSprache = erkannt;
  return frageSprache ?? grundSprache();
}
/** Rundenzeit in der Schreibweise der Sprache (1:27,120 bzw. 1:27.120) */
const zeitIn = (code: string, s: number | null | undefined) => (mitPunkt(code) ? zeitText(s).replace(",", ".") : zeitText(s));

let letztesFeld: Feld | null = null;
// Referenz aus der Lobby: schnellste geprüfte Runde eines anderen Fahrers; die schnellste mit demselben Auto wird
// anonym als GSRA-Referenzrunde geteilt (SQL 060; abschaltbar unter Renningenieur › Funk & Stimme)
const feldRef = new Feldrunden();
let referenzen: Referenz[] = [];
let klassenReferenz: (Referenz & { auto: string }) | null = null;
let referenzFuer = "";
const geteilt = new Set<string>();
const geteilteRunden = new WeakMap<object, string>(); // eigene Runden, die geteilt wurden (Knopf zeigt „zurücknehmen“)
/** Von selbst erst ab so vielen ganzen Runden (Wunsch 29.11.: bei 3 Runden streuen die Werte noch zu stark) */
const NACHBESPRECHUNG_AB_RUNDEN = 5;
const nachbesprechungModus = (): "rennen" | "immer" | "nie" => {
  try { const w = localStorage.getItem("gsra-nachbesprechung"); return w === "immer" || w === "nie" ? w : "rennen"; } catch { return "rennen"; }
};
const signaltoeneAn = () => { try { return localStorage.getItem("gsra-signaltoene") !== "0"; } catch { return true; } };
const feldTeilenAn = () => { try { return localStorage.getItem("gsra-feld-teilen") !== "0"; } catch { return true; } };
const sitzungsInfo = (): SitzungsInfo => ({ strecke: sitzung?.strecke ?? null, fahrzeug: sitzung?.fahrzeug ?? null, laengeM: laenge() });
/** Referenzrunden passend zur jetzigen Nässe – trockene Bremspunkte wären im Regen gefährlich spät */
const referenzenJetzt = () => referenzen.filter((r) => (fahrbahnVon(r.naesse) ?? "trocken") === jetztGruppe());
/** GSRA-Referenzrunden für Strecke, Auto und Nässe laden (angemeldet, echte Sitzung) */
async function referenzenAktualisieren(erzwingen = false) {
  const g = jetztGruppe(), schluessel = `${sitzung?.strecke ?? ""}|${sitzung?.fahrzeug ?? ""}|${angemeldet()}|${g}`;
  if (!erzwingen && schluessel === referenzFuer) return;
  referenzFuer = schluessel;
  const an = angemeldet() && !demo.laeuft, info = sitzungsInfo();
  const neu = an ? await referenzenLaden(info, 5, g).catch(() => []) : [];
  if (schluessel !== referenzFuer) return; // inzwischen andere Strecke oder Nässe
  referenzen = neu;
  // Klassen-Vergleich (22.12.): dazu die schnellste Referenz eines anderen Autos derselben Klasse
  const k = klasseVon(info.fahrzeug);
  const andere = an && k ? (await referenzKarten(info.strecke).catch(() => [])).filter((x) => x.strecke === info.strecke && x.gruppe === g && x.fahrzeug !== info.fahrzeug && klasseVon(x.fahrzeug) === k).sort((a, b) => a.bestzeit - b.bestzeit)[0] : undefined;
  const r = andere ? (await referenzenLaden({ ...info, fahrzeug: andere.fahrzeug }, 1, g).catch(() => []))[0] : undefined;
  if (schluessel === referenzFuer) klassenReferenz = r && andere ? { ...r, auto: andere.fahrzeug } : null;
}
function feldRundeMelden(f: Feld) {
  const s = schnellsteGleichesAuto();
  const auto = s ? (sitzung?.fahrer ?? []).find((x) => x.idx === s.idx)?.fahrzeug : null;
  if (!s || !istApp || demo.laeuft || ausWiedergabe || !angemeldet() || !feldTeilenAn() || s.idx === f.ich) return;
  if (!sitzung?.strecke || !sitzung.fahrzeug || !auto || auto !== sitzung.fahrzeug) return; // nur sicher gleiches Auto
  const kennung = `${sitzung.strecke}|${auto}|${s.zeit.toFixed(3)}`;
  if (geteilt.has(kennung)) return;
  geteilt.add(kennung);
  void feldRundeTeilen(sitzungsInfo(), s).then(() => referenzenAktualisieren(true), () => { /* später erneut */ geteilt.delete(kennung); });
}
let feldRefBekannt = 0;
function feldAufnehmen(f: Feld) {
  if (!f || !Array.isArray(f.anteil)) return;
  if (f.zustand) f = { ...f, zustand: reifenStint.werte(f.zustand) }; // nach einem Reifenwechsel ohne die Werte der alten Reifen
  letztesFeld = f;
  beobachter.aufnehmen(f, typischeRundenzeit());
  feldRef.laengeSetzen(laenge());
  feldRef.jetzt = jetztGruppe();
  feldRef.aufnehmen(f, zaehler.jetzt?.naesse || null);
  feldRundeMelden(f);
  neueNachbarnMelden(f);
  schnellsteRundeMelden(f);
  // neue Referenzrunde? Dann den Vergleich auffrischen
  const s = feldRef.schnellste();
  const kennung = s ? s.idx * 1e6 + Math.round(s.zeit * 1000) : 0;
  if (kennung !== feldRefBekannt) {
    feldRefBekannt = kennung;
    if (aktiverReiter === "vergleich") feldRefZeigen();
  }
}

/** Neuer Vorder- oder Hintermann im Rennen: Name mit iRating, Lizenz und X ansagen (Wunsch 28.11.) */
const nachbarWaechter = new NachbarWaechter();
function neueNachbarnMelden(f: Feld) {
  if (f.zeit == null || !istRennen(sitzung?.sitzungsart ?? (demo.laeuft ? "Rennen" : null))) return;
  const n = nachbarn();
  const kurz = (x: Nachbar) => (x ? { idx: x.idx, abstand: x.abstand_s } : null);
  for (const seite of nachbarWaechter.pruefen(f.zeit, { vor: kurz(n.vor), hinter: kurz(n.hinter) })) {
    const x = n[seite];
    if (!x) continue;
    const code = ansageSprache();
    const wer = werMitInfo(x.name, x.nummer, x, code);
    chat?.melden([fahrerSatz(code, seite === "vor" ? "neuVor" : "neuHinter", wer), strafeSatz(code, x.strafe, `#${x.nummer || x.idx}`)].filter(Boolean).join(" "));
  }
}
/** Neue schnellste Runde eines anderen (Wunsch 22.12.): Name, Zeit und wie viel schneller als deine Bestzeit */
const schnellsteWaechter = new SchnellsteWaechter();
const schnellsteAn = () => { try { return localStorage.getItem("gsra-schnellste") !== "0"; } catch { return true; } };
const imRennen = () => istRennen(sitzung?.sitzungsart ?? (demo.laeuft ? "Rennen" : null));
function fahrerKurz(idx: number): string {
  const x = (sitzung?.fahrer ?? []).find((f) => f.idx === idx);
  return x ? rufname({ name: x.name, nummer: x.nummer, abstand: 0, trend: null }) : `Auto ${idx}`;
}
/** Deine Bestzeit laut iRacing, sonst die der App (iRacing löscht sie, wenn du die Strecke verlässt) */
function meineBesteZeit(): number | null {
  const x = letztesFeld?.ich != null ? letztesFeld.beste?.[letztesFeld.ich] : null;
  return x != null && x > 5 ? x : zaehler.beste?.zeit ?? null;
}
function schnellsteRundeMelden(f: Feld) {
  if (f.zeit == null) return;
  const s = schnellsteWaechter.pruefen(f.zeit, schnellsteImFeld(f, sitzung?.fahrer ?? []), f.ich, feldEingefahren(f, imRennen()));
  if (!s || !schnellsteAn() || zielGesagt || phase === "nachbesprechung") return;
  const meine = meineBesteZeit();
  const code = ansageSprache();
  chat?.melden(schnellsteSatz(code, fahrerKurz(s.idx), zeitIn(code, s.zeit), meine != null ? meine - s.zeit : null));
}
/** „Wer hat die schnellste Runde?“ */
function schnellsteAntwort(code: string): string | null {
  const f = letztesFeld, s = schnellsteImFeld(f, sitzung?.fahrer ?? []);
  if (!f || !s) return null;
  if (s.idx === f.ich) return code === "de" ? `Du selbst, mit ${zeitIn(code, s.zeit)}.` : code === "en" ? `You do, with a ${zeitIn(code, s.zeit)}.` : null;
  const meine = meineBesteZeit(), d = meine != null && meine > s.zeit ? meine - s.zeit : null;
  const wer = fahrerKurz(s.idx), name = wer.charAt(0).toUpperCase() + wer.slice(1);
  if (code === "de") return `${name} mit ${zeitIn(code, s.zeit)}${d != null ? `, das ist ${zahlIn(code, d, 2)} schneller als deine Bestzeit` : ""}.`;
  return code === "en" ? `${name}, with a ${zeitIn(code, s.zeit)}${d != null ? `, ${zahlIn(code, d, 2)} quicker than your best` : ""}.` : null;
}
/** „Fahr eine Runde mit mir“: Piepton an den Bremspunkten (mitfahren.ts). Referenz: schnellste GSRA-Referenzrunde mit
 *  Pedalen, wenn sie schneller ist als deine Bestzeit – sonst deine Bestzeit */
let mitfahrer: Mitfahrer | null = null;
let mitfahrQuelle: "referenz" | "eigene" | null = null;
let mitfahrenGeplant = false; // „die nächste Runde auf Piepton“: startet an der Ziellinie
let mitfahrenWartet = false; // gefragt, bevor es eine saubere Runde gab: startet von selbst nach der ersten
/** Bremspunkte aus der besten Vorlage: GSRA-Referenz mit Pedalen (wenn schneller) oder deine Bestzeit */
function mitfahrVorlage(en: boolean): { stellen: number[]; quelle: string; art: "referenz" | "eigene" } | null {
  const L = laenge();
  if (!L) return null;
  // deine Bestzeit – oder (Fund 29.11.: im Rennen ist wegen X oft keine Runde „gültig“) die schnellste ganze Runde
  // – immer bei ähnlicher Nässe: trockene Bremspunkte wären im Regen gefährlich spät (22.12.)
  const g = jetztGruppe(), beste = besteFuer(g);
  const ganz = zaehler.runden.filter((r) => r.punkte.length > 10 && !r.inBox && gruppe(r) === g && (r.gueltig || /Strecke|Vorfall/.test(r.grund ?? "")));
  const eigene = beste && beste.punkte.length > 10 ? beste : ganz.reduce<Runde | null>((b, r) => (!b || r.zeit < b.zeit ? r : b), null);
  const ref = referenzenJetzt().find((r) => r.bremse);
  if (ref?.bremse && (!eigene || ref.zeit < eigene.zeit)) {
    return { stellen: bremsStellenAusReferenz(ref.bremse, L), quelle: `${mitfahrQuellen("referenz", en)} (${zeitIn(en ? "en" : "de", ref.zeit)})`, art: "referenz" };
  }
  if (eigene) return { stellen: bremsStellen(eigene.punkte.map((x) => x.a), eigene.punkte.map((x) => x.b), L), quelle: `${mitfahrQuellen(g, en)} (${zeitIn(en ? "en" : "de", eigene.zeit)})`, art: "eigene" };
  return null;
}
// Ansagen beim Mitfahren (Wunsch 06.12.): vor den Bremspunkten „Kurve 4: 10 Meter später bremsen – etwa beim
// 100er-Schild“ – nur wo du in der letzten Runde daneben lagst („wichtig“), vor jeder Kurve („alle“) oder nur Piepton
const MITFAHR_MODUS = "gsra_mitfahr_ansagen";
let mitfahrModus: AnsageModus = (() => {
  try {
    const m = localStorage.getItem(MITFAHR_MODUS);
    return (ANSAGE_MODI as readonly string[]).includes(m ?? "") ? (m as AnsageModus) : "wichtig";
  } catch {
    return "wichtig";
  }
})();
/** gesprochene Hinweise („5 Meter später bremsen“) gibt es im Pole-Abo, der Piepton an den Bremspunkten für alle */
const mitfahrModusJetzt = (): AnsageModus => (pole() ? mitfahrModus : "aus");
const MODUS_TEXT: Record<AnsageModus, string> = { wichtig: "Ansagen: wo du daneben lagst", alle: "Ansagen: jede Kurve", aus: "nur Piepton" };
let mitfahrSaetze: { fuer: Mitfahrer; runde: number; modus: AnsageModus; saetze: Map<number, { de: string; en: string }> } | null = null;
/** Kurven für die Ansagen: offizielle Kurvennummern, sonst aus deiner Bestzeit */
function mitfahrKurven(): Kurve[] {
  offizielleKurvenAktualisieren();
  const beste = zaehler.beste;
  return offizielleKurven.length ? alsKurven(offizielleKurven) : beste && beste.punkte.length > 10 ? kurvenFinden(spur(beste), laenge() ?? 4000) : [];
}
/** Sätze je Bremspunkt für diese Runde (aus der Abweichung der letzten) – einmal je Runde und Modus */
function mitfahrSaetzeHolen(m: Mitfahrer): Map<number, { de: string; en: string }> {
  const modus = mitfahrModusJetzt();
  if (mitfahrSaetze?.fuer === m && mitfahrSaetze.runde === m.runde && mitfahrSaetze.modus === modus) return mitfahrSaetze.saetze;
  const L = laenge() ?? 4000;
  const kurven = mitfahrKurven();
  const wichtig = wichtigeBremspunkte(m.letzteAbweichung);
  const saetze = new Map<number, { de: string; en: string }>();
  m.stellen.forEach((s, i) => {
    const satz = bremsAnsage(i, m.letzteAbweichung.get(i) ?? null, kurveNachBremspunkt(s, kurven, RASTER, L), modus, wichtig);
    if (satz) saetze.set(i, satz);
  });
  mitfahrSaetze = { fuer: m, runde: m.runde, modus, saetze };
  return saetze;
}
/** Live: vor dem Bremspunkt sprechen, wenn der Funk frei ist (gepiept wird trotzdem am Bremspunkt) */
function mitfahrAnsage(p: Probe) {
  const m = mitfahrer;
  if (!m || mitfahrModusJetzt() === "aus" || p.anteil == null || p.inBox || stillModus || funkBeschaeftigt()) return;
  const saetze = mitfahrSaetzeHolen(m);
  if (!saetze.size) return;
  const i = m.ansageFaellig(p.anteil, p.tempo ?? 0, (k) => saetze.has(k));
  if (i == null) return;
  const en = ansageSprache() !== "de";
  const satz = saetze.get(i)!;
  void sprechen(en ? satz.en : satz.de, { ...funkE, vorlesen: true }, { sprache: en ? "en" : "de", stimmlage: persoenlichkeit?.stimme ?? "ruhig" });
}
function mitfahrModusSetzen(modus: AnsageModus, frage?: string): string {
  mitfahrModus = modus;
  try { localStorage.setItem(MITFAHR_MODUS, modus); } catch { /* ohne Speicher: nur für jetzt */ }
  const en = ansageSprache(frage) !== "de";
  const warAn = Boolean(mitfahrer) || mitfahrenGeplant;
  // nicht an: einschalten – dessen Antwort sagt schon, was in welchem Modus kommt
  if (!warAn) return mitfahrenUmschalten(true);
  mitfahrenAnzeigen();
  return modusGewechselt(modus, en);
}
function mitfahrenAnzeigen() {
  const knopf = $("lMitfahren");
  const an = Boolean(mitfahrer) || mitfahrenGeplant;
  knopf.setAttribute("aria-pressed", String(an));
  knopf.textContent = an ? "Piepton aus" : "Fahr eine Runde mit mir";
  const stand = mitfahrer ? `${mitfahrer.stellen.length} Bremspunkte` : mitfahrenWartet ? "nach der ersten sauberen Runde" : mitfahrenGeplant ? "ab der nächsten Runde" : "";
  $("lMitfahrenText").textContent = an ? `${stand} · ${MODUS_TEXT[mitfahrModus]}` : "";
  for (const b of document.querySelectorAll<HTMLButtonElement>("#lMitfahrModus [data-modus]")) b.setAttribute("aria-pressed", String(b.dataset.modus === mitfahrModus));
}
function mitfahrenStarten(v: { stellen: number[]; art: "referenz" | "eigene" }) {
  const L = laenge();
  if (!L) return;
  // bei neuer Vorlage mit denselben Bremspunkten die Abweichung der letzten Runde mitnehmen (sonst schweigen die Ansagen)
  const alt = mitfahrer;
  mitfahrer = new Mitfahrer(v.stellen, L);
  if (alt && alt.stellen.length === v.stellen.length && alt.stellen.every((s, i) => Math.abs(s - v.stellen[i]) * L < 40)) mitfahrer.letzteAbweichung = alt.letzteAbweichung;
  mitfahrQuelle = v.art;
  mitfahrenGeplant = false;
  mitfahrenAnzeigen();
}
/** an/aus; naechsteRunde = erst an der Ziellinie beginnen (Wunsch 29.11.: „die nächste Runde auf Piepton“) */
function mitfahrenUmschalten(an = !(mitfahrer || mitfahrenGeplant), naechsteRunde = false): string {
  const en = ansageSprache() !== "de";
  if (!an) {
    mitfahrer = null;
    mitfahrQuelle = null;
    mitfahrenGeplant = false;
    mitfahrenWartet = false;
    mitfahrenAnzeigen();
    return en ? "Okay, no more beeps." : "Alles klar, kein Piepen mehr.";
  }
  const v = mitfahrVorlage(en);
  if (!v || !v.stellen.length) {
    // Fund 29.11.: Wunsch merken und nach der ersten sauberen Runde von selbst starten (vorher musste man neu fragen)
    mitfahrer = null;
    mitfahrenGeplant = true;
    mitfahrenWartet = true;
    mitfahrenAnzeigen();
    return mitfahrWartet(en);
  }
  const mitten = (zaehler.jetzt?.anteil ?? 0) > 0.05;
  if (naechsteRunde && mitten) {
    mitfahrer = null;
    mitfahrenGeplant = true;
    mitfahrenAnzeigen();
    return mitfahrNaechste(v.quelle, v.stellen.length, en);
  }
  mitfahrenStarten(v);
  return mitfahrStart({ quelle: v.quelle, anzahl: v.stellen.length, mitten, modus: mitfahrModusJetzt() }, en);
}
/** An der Ziellinie: geplanten Piepton starten, bei neuer eigener Bestzeit nachlernen, Bremspunkt-Bilanz ansagen */
function mitfahrenRunde(r: Runde, beste: Runde | null) {
  const en = ansageSprache() !== "de";
  if (mitfahrenGeplant) {
    const v = mitfahrVorlage(en);
    if (v?.stellen.length) {
      mitfahrenStarten(v);
      if (mitfahrenWartet) chat?.melden(mitfahrJetzt(v.quelle, v.stellen.length, en));
      mitfahrenWartet = false;
    }
    return;
  }
  if (!mitfahrer) return;
  const satz: string[] = [];
  const b = mitfahrer.letzteBilanz;
  const punkte = mitfahrer.stellen;
  if (b && b.gemessen >= 2) satz.push(bilanzSatz(b, en, (nr) => (punkte[nr - 1] == null ? null : kurveNachBremspunkt(punkte[nr - 1]!, mitfahrKurven(), RASTER, laenge() ?? 4000))));
  if (mitfahrQuelle === "eigene" && beste === r) {
    const v = mitfahrVorlage(en);
    if (v?.art === "eigene" && v.stellen.length) {
      mitfahrenStarten(v);
      satz.push(mitfahrNeueVorlage(gruppe(r) !== "trocken", en));
    }
  }
  if (satz.length) chat?.melden(satz.join(" "));
}

/** Die Strecke ist nasser oder trockener geworden: Referenzen neu wählen – sonst käme der Piepton aus der falschen Runde */
let letzteGruppe: Fahrbahn = "trocken";
function gruppeGewechselt(): string {
  // Bestzeiten im Feld führt feldreferenz.ts je Nässe getrennt; GSRA-Referenzen für die neue Nässe holen
  feldRef.jetzt = jetztGruppe();
  feldRefBekannt = 0;
  void referenzenAktualisieren().then(() => { if (aktiverReiter === "vergleich") feldRefZeigen(); });
  letzterBefund = null;
  letzterVerlust = null;
  coachPlanen();
  if (!mitfahrer) return "";
  const en = ansageSprache() !== "de", v = mitfahrVorlage(en);
  if (v?.stellen.length) {
    mitfahrenStarten(v);
    return mitfahrWechsel(v.quelle, en);
  }
  mitfahrer = null;
  mitfahrQuelle = null;
  mitfahrenGeplant = true;
  mitfahrenWartet = true;
  mitfahrenAnzeigen();
  return mitfahrPause(en);
}
function wetterPruefen(p: Probe) {
  const e = sitzungsWetter.aufnehmen(p);
  const g = jetztGruppe(), neu = sitzungsWetter.fahrbahn != null && g !== letzteGruppe;
  const dazu = neu ? gruppeGewechselt() : "";
  if (neu) letzteGruppe = g;
  const satz = [e ? wetterMeldung(e, ansageSprache() !== "de", p.naesseGeschaetzt) : "", dazu].filter(Boolean).join(" ");
  if (satz) chat?.melden(satz, "", true);
}

// ---------------------------------------------------------------- Live-Coaching per Sprache (Wunsch 05.12.)
// Vor den Kurven mit dem größten Verlust gegenüber deiner eigenen Referenz (Geist-Runde aus deinen besten Abschnitten
// dieser Sitzung und gespeicherter Runden mit demselben Auto, sonst deine Bestzeit) ein kurzer Satz – nach der Runde, ob
// es geholfen hat. Ohne KI, sofort. Plan neu nach jeder sauberen Runde (live-coaching.ts).
const COACH_SPEICHER = "gsra_live_coaching";
let coachAn = (() => { try { return localStorage.getItem(COACH_SPEICHER) === "an"; } catch { return false; } })();
const liveCoach = new LiveCoach();
let coachStand: { ref: Runde; de: string; en: string } | null = null;
/** Referenz je Hinweis – die Bilanz vergleicht gegen genau die Runde, aus der der Hinweis entstand */
const coachRefVon = new WeakMap<CoachHinweis, Runde>();
let coachArchiv: { schluessel: string; fahrzeug: string | null; runden: Runde[]; /** ungültige mit bekannten Stellen, für den Übungsplan */ ungueltig: Runde[] } | null = null;
/** wann diese Runde gefahren wurde (ISO) – der Übungsplan zählt nur Runden nach seinem Beginn */
const rundenDatum = new WeakMap<Runde, string>();
let coachLetzter = "";
/** so viele saubere Runden fehlen noch für einen Vergleich (Referenz und deine Runde) */
let coachFehlen = 2;
const coachOrt = () => ({ strecke: sitzung?.strecke ?? (demo.laeuft ? "Demo-Strecke" : null), fahrzeug: sitzung?.fahrzeug ?? (demo.laeuft ? "Demo-Auto" : null) });
const coachSchluessel = () => { const { strecke, fahrzeug } = coachOrt(); return `${strecke}|${fahrzeug ?? ""}`; };
/** gespeicherte Runden von hier mit diesem Auto, soweit schon geladen (neueste zuerst) */
const gespeicherteHier = (): Runde[] => (coachArchiv?.schluessel === coachSchluessel() ? coachArchiv.runden : []);

function coachAnzeigen() {
  const knopf = $("lCoach");
  knopf.setAttribute("aria-pressed", String(coachAn));
  knopf.textContent = coachAn ? "Coaching aus" : "Live-Coaching";
  const plan = liveCoach.plan;
  const was = !coachAn ? "" : !coachStand ? (coachFehlen === 1 ? "ab der nächsten sauberen Runde" : "sobald du zwei saubere Runden hast")
    : plan.length ? `${plan.length === 1 ? "Kurve" : "Kurven"} ${plan.map((h) => kurveKurz(h.kurve)).join(", ")} · gegen ${coachStand.de}`
    : `überall nah dran · gegen ${coachStand.de}`;
  $("lCoachText").textContent = coachAn && coachLetzter ? `${was} · zuletzt: ${coachLetzter}` : was;
}

/** Gespeicherte Runden dieser Strecke mit diesem Auto (Rundenarchiv auf diesem PC) – einmal je Strecke und Auto */
async function coachArchivLaden(strecke: string, fahrzeug: string | null, schluessel: string) {
  coachArchiv = { schluessel, fahrzeug, runden: [], ungueltig: [] };
  const liste = await rundenDerStrecke(strecke).catch(() => [] as ArchivRunde[]);
  if (coachArchiv?.schluessel !== schluessel) return; // inzwischen andere Strecke
  const hier = liste.filter((a) => (a.fahrzeug ?? null) === fahrzeug && a.daten.length >= 400), mitDatum = (a: ArchivRunde) => { const r = alsRunde(a); rundenDatum.set(r, a.datum); return r; };
  coachArchiv.runden = hier.filter((a) => a.gueltig).slice(0, 40).map(mitDatum);
  coachArchiv.ungueltig = hier.filter((a) => !a.gueltig && a.vorfaelle?.length).slice(0, 20).map(mitDatum);
  const vorher = coachStand;
  coachPlanen();
  if (coachAn && !vorher && coachStand && liveCoach.plan.length) {
    const en = ansageSprache() !== "de";
    chat?.melden(coachArchivDa(en ? coachStand.en : coachStand.de, en));
  }
}

/** Plan aus dem eigenen Vergleich: letzte saubere Runde gegen die Referenz */
function coachPlanen() {
  const leer = () => {
    liveCoach.planSetzen([]);
    coachStand = null;
    coachAnzeigen();
  };
  const L = laenge();
  const { strecke, fahrzeug } = coachOrt(), schluessel = coachSchluessel();
  if (strecke && !demo.laeuft && (coachAn || hatPole()) && coachArchiv?.schluessel !== schluessel) void coachArchivLaden(strecke, fahrzeug, schluessel);
  if (!coachAn || !strecke) return leer();
  const g = jetztGruppe(); // nur Runden bei ähnlicher Nässe
  const sitzungsRunden = zaehler.runden.filter((r) => r.gueltig && !r.inBox && r.punkte.length > 50 && gruppe(r) === g);
  const gespeichert = gespeicherteHier().filter((r) => gruppe(r) === g);
  const du = sitzungsRunden.at(-1) ?? gespeichert[0] ?? null; // gespeichert: neueste zuerst
  const alle = [...sitzungsRunden, ...gespeichert];
  coachFehlen = Math.max(0, 2 - alle.length);
  if (!L || !du || coachFehlen > 0) return leer();
  const beste = alle.reduce((b, r) => (r.zeit < b.zeit ? r : b));
  const o = alle.length >= 2 ? optimaleRunde(alle, kurvenFinden(spur(beste), L)) : null;
  let ref: Runde = beste;
  const klammer = (zeit: number, en = false) => `(${zeitIn(en ? "en" : "de", zeit)}${g === "trocken" ? "" : `, ${en ? (g === "nass" ? "wet" : "damp") : g}`})`;
  let stand = { de: `deine Bestzeit ${klammer(beste.zeit)}`, en: `your best lap ${klammer(beste.zeit, true)}` };
  if (o && o.gewinn > 0.0005) {
    ref = { nr: 0, zeit: o.zeit, gueltig: true, grund: null, sprit: null, spritEnde: null, inBox: false, punkte: o.punkte, flaechen: [] };
    stand = { de: `deine Geist-Runde ${klammer(o.zeit)}`, en: `your ghost lap ${klammer(o.zeit, true)}` };
  }
  if (ref === du) {
    liveCoach.planSetzen([]);
    coachStand = { ref, ...stand };
    coachAnzeigen();
    return;
  }
  const v = vergleichen(spur(ref), spur(du), L);
  const vh = lenkverhaltenErkennen(du.punkte, v.kurven, RASTER, ref.punkte, lenkModellFuer(du), lenkModellFuer(ref)).kurven;
  const h = beste !== du ? haftungFuer(beste, du) : null, enger = h && haftungsBild(v.kurven, h.ref, h.du, h.gRef, h.gDu)?.eng; // gegen die schnellste echte Runde, nicht den Geist
  const plan = coachingPlan(v.alle, vh, spur(du), enger?.length ? { eng: new Set(enger.map((e) => e.kurve.nr)) } : {});
  for (const h of plan) coachRefVon.set(h, ref);
  liveCoach.planSetzen(plan);
  coachStand = { ref, ...stand };
  coachAnzeigen();
}

function coachUmschalten(an = !coachAn, frage?: string): string {
  const en = ansageSprache(frage) !== "de";
  // Live-Coaching = der Algorithmus, wo du Zeit holst – im Pole-Abo (Wunsch 07.12.)
  if (an && !pole()) {
    return en ? COACH_ABO.en : COACH_ABO.de;
  }
  coachAn = an;
  try { localStorage.setItem(COACH_SPEICHER, an ? "an" : "aus"); } catch { /* ohne Speicher: nur für diese Sitzung */ }
  coachLetzter = "";
  coachPlanen();
  if (!an) return en ? COACH_AUS.en : COACH_AUS.de;
  const n = liveCoach.plan.length;
  if (!coachStand) return coachWartet(coachFehlen, en);
  if (!n) return coachNahDran(coachStand.en, en);
  return coachStart(en ? coachStand.en : coachStand.de, n, en);
}

/** Bei jeder Messung: Hinweis ansagen, wenn das Auto in sein Fenster kommt und der Funk frei ist */
function coachMessung(p: Probe) {
  if (!coachAn || p.anteil == null || !liveCoach.plan.length) return;
  const frei = !p.inBox && !stillModus && !funkBeschaeftigt() && (p.tempo ?? 0) > 8;
  const h = liveCoach.tick(p.anteil, frei);
  if (!h) return;
  const en = ansageSprache() !== "de";
  coachLetzter = en ? h.en : h.de;
  coachAnzeigen();
  // Coaching heißt sprechen: auch wenn „Vorlesen“ für die Rundenmeldungen aus ist
  void sprechen(coachLetzter, { ...funkE, vorlesen: true }, { sprache: en ? "en" : "de", stimmlage: persoenlichkeit?.stimme ?? "ruhig" });
}

/** An der Ziellinie: Bilanz der angesagten Kurven, dann neuer Plan aus dieser Runde */
function coachRunde(r: Runde) {
  const gesagt = liveCoach.rundeAbschliessen();
  if (!coachAn) return coachPlanen(); // lädt nur noch nicht geladene Runden (Pole)
  const L = laenge();
  if (gesagt.length && r.gueltig && !r.inBox && L && r.punkte.length > 50) {
    const vergleiche = new Map<Runde, Vergleich>();
    const ergebnis = coachBilanz(gesagt, (h) => {
      const ref = coachRefVon.get(h);
      if (!ref) return null;
      let v = vergleiche.get(ref);
      if (!v) {
        v = vergleichen(spur(ref), spur(r), L);
        vergleiche.set(ref, v);
      }
      return v.alle.find((b) => b.kurve.nr === h.kurve.nr)?.verlust ?? null;
    });
    const en = ansageSprache() !== "de";
    const satz = coachBilanzSatz(ergebnis, en);
    if (satz) {
      coachLetzter = satz;
      chat?.melden(satz);
      // wird die Rundenmeldung nicht vorgelesen, kommt die Bilanz trotzdem über Funk (Coaching heißt sprechen)
      const wirdGesprochen = funkE.vorlesen || Date.now() - sprachfrageZeit < 120_000;
      if (!stillModus && !wirdGesprochen) void sprechen(satz, { ...funkE, vorlesen: true }, { sprache: en ? "en" : "de", stimmlage: persoenlichkeit?.stimme ?? "ruhig" });
    }
  }
  coachPlanen();
}
/** Boxenstopp per Zuruf (boxenfunk.ts / boxenfunk.rs): Lage für die Sprit-Empfehlung */
function boxLage(): BoxLage {
  const p = zaehler.jetzt;
  const rennen = istRennen(sitzung?.sitzungsart ?? null);
  const f = rennen ? fuehrung() : null;
  return {
    // Fund 29.11. (Oschersleben): steigender Verbrauch, langsame Startrunde und der Führende vor dir – alles einrechnen
    sprit: p?.sprit ?? null, verbrauch: verbrauchStrategie(zaehler.runden), rundenzeit: rundenzeitRennen(zaehler.runden),
    anteil: p?.anteil ?? null, ...restBisZiel(p, { rennen, zielflagge: zielFlaggeGesehen, rundeLaeuft: zaehler.laufend != null, restzeitZuletzt }),
    tank: sitzung?.tankL ?? null, boxVerlust: boxVerlustMessen(zaehler.runden),
    fuehrungVorRunden: f?.vorne ?? null, fuehrungRundenzeit: f?.rundenzeit ?? null,
    haken: p?.boxHaken ?? null, mischungen: sitzung?.reifenMischungen ?? null,
  };
}
/** Zeitrennen: Wie weit liegt der Führende auf der Strecke vor dir (in Runden) und wie schnell ist er? */
function fuehrung(): { vorne: number | null; rundenzeit: number | null } | null {
  const f = letztesFeld;
  if (!f || f.ich == null) return null;
  const i = f.platz.findIndex((x) => x === 1);
  if (i < 0) return null;
  if (i === f.ich) return { vorne: 0, rundenzeit: null };
  const pos = (k: number) => (f.runde[k] ?? 0) + Math.max(0, f.anteil[k] ?? 0);
  const vorne = pos(i) - pos(f.ich);
  const rz = f.letzte?.[i];
  return { vorne: vorne >= 0 ? vorne : null, rundenzeit: rz != null && rz > 10 ? rz : null };
}
/** Strategie (strategie.ts): Plan aus Verbrauch, Restzeit/-runden, Tank und gemessenem Stopp-Verlust */
const strategieWaechter = new StrategieWaechter();
function strategieLage(): StrategieLage {
  return { ...boxLage(), runde: zaehler.laufend?.nr ?? zaehler.jetzt?.runde ?? null };
}
/** erst mit ein paar Runden Verbrauch – sonst wird nichts behauptet */
function strategiePlan(): Plan | null {
  if (zaehler.runden.filter((r) => r.sprit != null && !r.inBox).length < 2) return null;
  return planen(strategieLage());
}
/** Autos hinter dir (gleiche oder Vorrunde) mit Abstand in Sekunden – für „wo komme ich nach dem Stopp raus?“ */
function hinterMir(): Hintermann[] {
  const f = letztesFeld;
  if (!f || f.ich == null) return [];
  const fahrer = sitzung?.fahrer ?? [];
  const fortschritt = (i: number) => (f.runde[i] ?? 0) + Math.max(0, f.anteil[i] ?? 0);
  const ich = fortschritt(f.ich);
  return f.anteil.flatMap((a, i) => {
    if (i === f.ich || a == null || a < 0 || (f.platz[i] ?? 0) <= 0) return [];
    const d = ich - fortschritt(i);
    if (d <= 0 || d >= 1) return [];
    const info = fahrer.find((x) => x.idx === i);
    return [{ name: info ? `${info.nummer ? `#${info.nummer} ` : ""}${info.name}` : `Auto ${i}`, abstand: Math.max(0, sekundenZwischen(fortschritt(i), ich)) }];
  });
}
/** Box-Pflicht jetzt (Fund 07.12.): offene Strafe, Fleischball oder schwerer Schaden – geht jeder Sprit-Rechnung vor.
 *  Nicht in der Demo/Wiedergabe-Demo und nicht, wenn das Auto schon in der Box steht. */
function boxPflichtJetzt(): BoxPflicht | null {
  const p = zaehler.jetzt;
  if (demo.laeuft || !p || p.inBox) return null;
  return boxPflicht({ flaggen: p.flaggen, schaden: schwererSchaden(fahrverhalten.nachEinschlag ? fahrverhalten.auswirkung() : null, p.reparatur) });
}
function strategieAntwort(en: boolean): string {
  const p = strategiePlan();
  const pflicht = boxPflichtJetzt();
  if (pflicht) return pflichtSatz(pflicht, p, en);
  if (!p) return en ? "I need a couple of laps of fuel data and the remaining time or laps of the race." : "Dafür brauche ich ein paar Runden Verbrauch und die Restzeit oder Restrunden des Rennens.";
  const w = istRennen(sitzung?.sitzungsart ?? null) ? wiedereinstieg(platzJetzt(), hinterMir(), boxLage().boxVerlust) : null;
  return [planSatz(p, en), p.stopps > 0 && w ? wiedereinstiegSatz(w, en) : null].filter(Boolean).join(" ");
}

/** Box-Zuruf oder Frage zur Box: stellt die Box in iRacing ein bzw. antwortet; null = kein Box-Thema */
function boxFunk(frage: string): string | null {
  // eingestellte Sprache des Renningenieurs; bei „Automatisch“ aus den Wörtern des Zurufs („Box“ sagen alle)
  const eingestellt = persoenlichkeit?.sprache;
  const en = eingestellt && eingestellt !== "auto" ? eingestellt !== "de" : boxEnglisch(frage);
  if (istStrategieFrage(frage)) return strategieAntwort(en);
  // Fahrzeughöhe, Flügel, Setup: kann iRacing über die Schnittstelle nicht – ehrlich sagen (Wunsch 29.11.)
  const setup = setupAntwort(frage, en);
  if (setup) return setup;
  const art = boxFrage(frage);
  if (art === "stand") {
    const stand = boxStand(zaehler.jetzt?.boxHaken, zaehler.jetzt?.boxSprit, en);
    const m = zaehler.jetzt?.boxMischung, namen = sitzung?.reifenMischungen ?? [];
    const mischung = stand && m != null && namen[m] ? (en ? ` Tyre compound: ${namen[m]}.` : ` Reifenmischung: ${/wet|rain/i.test(namen[m]) ? "Regenreifen" : namen[m]}.`) : "";
    return stand ? `${stand}${mischung}` : (en ? (simHat("box") ? "I can't see the pit settings right now." : `${simFunk()} doesn't show me the pit settings.`) : simHat("box") ? "Die Box-Einstellung sehe ich gerade nicht." : `Die Box-Einstellung zeigt mir ${simFunk()} nicht.`);
  }
  if (art === "sprit") {
    const pflicht = boxPflichtJetzt();
    if (pflicht) return pflichtSatz(pflicht, strategiePlan(), en);
  }
  if (art === "sprit") return empfehlung(boxLage(), en) ?? (en ? "I need a few clean laps to know your fuel use and the laps left." : "Dafür brauche ich ein paar Runden Verbrauch und die Restzeit oder Restrunden des Rennens.");
  const wunsch = boxWunschLesen(frage);
  if (!wunsch) return null;
  if (!simHat("box")) {
    // andere Simulationen lassen Apps nicht an die Box – die Empfehlung hilft trotzdem
    const rat = empfehlung(boxLage(), en), s = simFunk();
    return (en ? `I can't set the pit stop in ${s}, you do that in the game.` : `In ${s} kann ich die Box nicht einstellen, das machst du im Spiel selbst.`) + (rat ? ` ${rat}` : "");
  }
  if (!istApp || demo.laeuft || ausWiedergabe || !status?.verbunden) return en ? "I can only set the box while iRacing is running." : "Die Box kann ich nur einstellen, wenn iRacing läuft.";
  const lage = boxLage();
  const { befehle, liter } = boxBefehle(wunsch, lage);
  if (!befehle.length) return boxAntwort(wunsch, lage, liter, en);
  void import("@tauri-apps/api/core")
    .then(({ invoke }) => invoke<number>("box_befehle", { befehle }))
    .catch((e) => hinweis(`Box nicht eingestellt: ${e instanceof Error ? e.message : String(e)}`, "fehler"));
  return boxAntwort(wunsch, lage, liter, en);
}

/** „Wie ist das Wetter?“, „Soll ich auf Regenreifen?“ – sofort und ohne KI (wetter.ts, Wunsch 29.11.); andere Sprachen
 *  als Deutsch/Englisch beantwortet die KI mit denselben Werten */
function wetterAntwort(frage: string): string | null {
  const art = wetterFrage(frage);
  if (!art) return null;
  const code = ansageSprache(frage);
  if (code !== "de" && code !== "en") return null;
  const en = code === "en";
  const p = zaehler.jetzt;
  if (art === "reifen") return reifenRat(p, sitzung?.reifenMischungen, en);
  const bericht = wetterBericht(p, en);
  if (!bericht) return en ? `${simFunk()} isn't sending weather data right now.` : `Wetterdaten liefert ${simFunk()} gerade nicht.`;
  return VORHERSAGE.test(frage) ? `${bericht} ${vorhersageSatz(letztesFeld?.zustand?.vorhersage, p?.regen, en)}` : bericht;
}

/** Eigene Strafe, Verwarnung oder Fleischball sofort ansagen */
const strafenWaechter = new StrafenWaechter();

const demo = new DemoQuelle((liste) => proben(liste), (f) => feldAufnehmen(f));

// ---------------------------------------------------------------- Aufzeichnen und Abspielen (aufzeichnung.ts)
// Jede echte Sitzung wird kompakt aufgezeichnet und beim Ende (oder Wechsel Training → Rennen) gespeichert –
// OneDrive\GSRA\Aufzeichnungen bzw. Dokumente\GSRA\Aufzeichnungen. Abspielen läuft wie eine echte Sitzung, aber ohne
// Wirkung nach außen: keine KI von selbst (nur auf eigene Fragen im Chat, Fund 06.12.), keine Uploads, keine Box-Befehle
// an iRacing, nichts ins Rundenarchiv.
let aufzeichner: Aufzeichner | null = null;
/** Letzter echter Stand der Simulation – läuft auch während Demo und Wiedergabe weiter mit */
let echterStatus: Status | null = null;
let ausWiedergabe = false; // Daten stammen aus einer Wiedergabe (bleibt bis zur nächsten echten Sitzung)
const aufzeichnungAn = () => {
  if (!istApp || ausWiedergabe) return false;
  try { return localStorage.getItem("gsra-aufzeichnen") !== "0"; } catch { return true; }
};
function aufzeichnerHolen(): Aufzeichner {
  if (aufzeichner?.voll) void aufzeichnungSichern();
  if (!aufzeichner) {
    aufzeichner = new Aufzeichner();
    if (sitzung) aufzeichner.sitzung(sitzung);
  }
  return aufzeichner;
}
/** Aufzeichnung speichern (ab einer Minute Daten); Antwort: Pfad oder null */
async function aufzeichnungSichern(): Promise<string | null> {
  const a = aufzeichner;
  aufzeichner = null;
  if (!a || !istApp || a.anzahl < 60 * 60) return null;
  const s = sitzung;
  const name = [new Date(a.erstellt).toLocaleString("sv-SE").slice(0, 16).replace(/[ :]/g, "-"), s?.strecke, s?.sitzungsart].filter(Boolean).join("-")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9-]+/g, "-").slice(0, 80);
  try {
    const bytes = await a.datei();
    const { invoke } = await import("@tauri-apps/api/core");
    const pfad = await invoke<string>("aufzeichnung_speichern", bytes, { headers: { "x-name": name } });
    hinweis(`Sitzung aufgezeichnet (${Math.round(bytes.length / 1024 / 1024 * 10) / 10} MB): ${pfad}`, "ok");
    // auf Wunsch zusätzlich ins eigene GSRA-Konto (privat) – zum Abholen auf einem anderen Rechner
    if (kontoUploadAn() && angemeldet()) {
      void kontoHochladen(name, bytes).then(
        () => hinweis("Aufzeichnung liegt jetzt auch in deinem GSRA-Konto – auf dem anderen Rechner unter „Meine Aufzeichnungen“.", "ok"),
        (e) => hinweis(`Nicht ins Konto geladen: ${e instanceof Error ? e.message : e}`, "fehler"),
      );
    }
    return pfad;
  } catch (e) {
    hinweis(`Aufzeichnung nicht gespeichert: ${typeof e === "string" ? e : e instanceof Error ? e.message : "Fehler"}`, "fehler");
    return null;
  }
}

const kontoUploadAn = () => { try { return localStorage.getItem("gsra-aufz-konto") === "1"; } catch { return false; } };
/** Meine Aufzeichnungen im GSRA-Konto: abspielen, auf diesen PC speichern, löschen (nur textContent) */
async function kontoAufzeichnungenZeigen() {
  const text = $("lKontoAufzText");
  const ul = $("lKontoAufzListe");
  if (!angemeldet()) {
    text.textContent = anmeldeText("Melde dich in der App an, um deine Aufzeichnungen zu sehen.");
    ul.replaceChildren();
    return;
  }
  text.textContent = "Lade …";
  try {
    const eintraege = await kontoListe();
    text.textContent = eintraege.length ? `${eintraege.length} von höchstens 20 Aufzeichnungen – nur du siehst sie.` : "Noch keine Aufzeichnungen im Konto. Schalte auf dem Renn-PC „Auch in mein GSRA-Konto laden“ ein.";
    ul.replaceChildren(...eintraege.map((e) => {
      // Name und Größe links, Knöpfe rechts in einer Reihe (Fund 29.11.: Knöpfe standen verschoben)
      const li = neu("li");
      const name = neu("div", "aufz-name");
      name.append(neu("strong", "", e.name.replace(/^aufzeichnung-|\.gsra$/g, "")), neu("small", "", `${Math.round(e.groesse / 1024 / 102.4) / 10} MB${e.datum ? ` · ${new Date(e.datum).toLocaleString("de-DE")}` : ""}`));
      li.append(name);
      const knopf = (t: string, f: () => Promise<void>) => {
        const b = neu("button", "knopf leise", t);
        b.type = "button";
        b.addEventListener("click", async () => {
          b.disabled = true;
          try { await f(); } catch (err) { hinweis(err instanceof Error ? err.message : String(err), "fehler"); } finally { b.disabled = false; }
        });
        return b;
      };
      const knoepfe = neu("div", "aufz-knoepfe");
      li.append(knoepfe);
      knoepfe.append(
        knopf("Abspielen", async () => {
          const a = await lesen(await kontoHolen(e.pfad));
          wiedergabe.faktor = Number($<HTMLSelectElement>("zeitraffer").value) || 1;
          wiedergabeStarten(a, e.name);
        }),
        knopf("Auf diesen PC", async () => {
          if (!istApp) throw new Error("Speichern geht in der App.");
          const { invoke } = await import("@tauri-apps/api/core");
          const pfad = await invoke<string>("aufzeichnung_speichern", await kontoHolen(e.pfad), { headers: { "x-name": e.name.replace(/\.gsra$/, "") } });
          hinweis(`Gespeichert: ${pfad}`, "ok");
        }),
        knopf("Löschen", async () => {
          if (!window.confirm(`Aufzeichnung „${e.name}“ aus deinem Konto löschen?`)) return;
          await kontoLoeschen(e.pfad);
          await kontoAufzeichnungenZeigen();
        }),
      );
      return li;
    }));
  } catch (err) {
    text.textContent = err instanceof Error ? err.message : "Laden hat nicht geklappt.";
  }
}

const wiedergabe = new Wiedergabe(
  (liste) => proben(liste),
  (f) => feldAufnehmen(f),
  (s) => statusSetzen({ simulation: kennungVon(s.simulation), verbunden: true, meldung: "Wiedergabe einer Aufzeichnung", sitzung: s }),
  () => wiedergabeBeenden(true),
);
let wiedergabeName = "";
function wiedergabeStarten(a: Aufnahme, name: string) {
  if (demo.laeuft) demo.stop();
  if (wiedergabe.laeuft) wiedergabe.stop();
  void aufzeichnungSichern(); // eine laufende echte Aufzeichnung nicht verlieren
  ausWiedergabe = true;
  wiedergabeName = name;
  statusSetzen({ simulation: "iracing", verbunden: false, meldung: null, sitzung: null });
  statusSetzen({ simulation: kennungVon(a.sitzungen[0]?.sitzung.simulation), verbunden: true, meldung: "Wiedergabe einer Aufzeichnung", sitzung: a.sitzungen[0]?.sitzung ?? null });
  wiedergabe.start(a);
  hinweis(`Wiedergabe: ${name} – ${Math.round((a.proben.length / 60 / 60) * 10) / 10} min. Ohne KI-Kosten, ohne Uploads.`, "ok");
  reiterZeigen("live");
}
function wiedergabeBeenden(amEnde = false) {
  if (wiedergabe.laeuft) wiedergabe.stop();
  if (echteSitzungWeiter()) {
    if (amEnde) hinweis(`Wiedergabe von ${wiedergabeName} fertig – weiter geht es mit deiner laufenden Sitzung.`, "ok");
    return;
  }
  if (status?.verbunden && ausWiedergabe) statusSetzen({ simulation: status.simulation, verbunden: false, meldung: null, sitzung: null });
  if (amEnde) hinweis(`Wiedergabe von ${wiedergabeName} fertig – die Nachbesprechung folgt wie nach einem echten Rennen.`, "ok");
}
/** Nach Demo oder Wiedergabe: Läuft die Simulation schon, geht es mit der echten Sitzung weiter. Fund 31.12.: Die App blieb sonst bei der
 *  Demo-Strecke bzw. hielt alles Weitere für eine Wiedergabe – ohne Aufzeichnung, Rundenarchiv, Box-Zurufe und Signalwort */
function echteSitzungWeiter(): boolean {
  if (!echterStatus?.verbunden) return false;
  ausWiedergabe = false;
  status = null; // damit sie als neue Sitzung beginnt
  if (!echterStatus.sitzung) sitzung = null; // noch keine Angaben: nicht Strecke und Auto der Demo stehen lassen
  statusSetzen(echterStatus);
  return true;
}
async function wiedergabeAusDatei(datei: File) {
  if (datei.size > 300 * 1024 * 1024) return hinweis("Die Aufzeichnung ist zu groß.", "fehler");
  try {
    const a = await lesen(await datei.arrayBuffer());
    wiedergabe.faktor = Number($<HTMLSelectElement>("zeitraffer").value) || 1;
    wiedergabeStarten(a, datei.name);
  } catch (e) {
    hinweis(e instanceof Error ? e.message : "Die Datei ist keine GSRA-Aufzeichnung.", "fehler");
  }
}
// Messenger: der Messenger der Webseite (1:1, Wunsch 27.11.) – in der App nur der rote Punkt für neue Nachrichten

const laenge = () => sitzung?.streckenlaengeM ?? (groessterMeter > 500 ? groessterMeter : null);

// ---------------------------------------------------------------- Reiter
let aktiverReiter = "live";
/** Anrufe aus dem Messenger, während ein anderer Bereich offen ist (nur in der App) */
let anrufleiste: ReturnType<typeof anrufleisteEinrichten> | null = null;
/** Seitenleiste: markiert den gewählten Bereich und blendet die passende Seite ein */
function navMarkieren(knopf: HTMLElement | null, seite: string) {
  for (const b of document.querySelectorAll<HTMLButtonElement>(".navi button")) {
    if (b === knopf) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
  for (const s of document.querySelectorAll<HTMLElement>("[data-seite]")) s.classList.toggle("aktiv", s.dataset.seite === seite);
  $("seitenTitel").textContent = knopf?.querySelector("span")?.textContent ?? "";
  $("sitzungText").hidden = seite === "web";
}
function reiterZeigen(name: string) {
  if (aktiverReiter === "web" && webSeite === "abo.html") void aboLaden().catch(() => undefined);
  aktiverReiter = name;
  webVerbergen();
  anrufleiste?.neuZeichnen();
  navMarkieren(document.querySelector<HTMLElement>(`[data-reiter="${name}"]`), name);
  if (name === "vergleich") {
    void streckenZeigen();
    vergleichZeigen();
  }
  if (name === "sprit") spritZeigen();
  if (name === "runden") rundenZeigen();
  if (name === "bericht") berichtZeigen();
  if (name === "fortschritt") {
    fortschritt.zeigen();
    void streckenZeigen(); // neue Runden aus Dateien oder dem Konto nachtragen
  }
  if (name === "live") live();
  if (name === "anzeigen") anzeigen?.zeigen();
  // Spracherkennung schon laden, wenn der Renningenieur geöffnet wird – dann geht die erste Frage ohne Ladezeit
  if (name === "chat") void sprechtaste.then((s) => s?.vorbereiten());
}
let webSeite = "";
/** Eine GSRA-Seite (Messenger, Setups …) direkt in der App */
function webBereichZeigen(seite: string, anker?: string) {
  // Web-Ansicht (/telemetrie/): GSRA-Seiten sind hier normale Seiten der Webseite – einfach hingehen
  if (webAnsicht) {
    const ziel = webseitenZiel(seite);
    if (ziel) location.assign(ziel);
    return;
  }
  const knopf = document.querySelector<HTMLElement>(`[data-web="${CSS.escape(seite)}"], [data-webseite="${CSS.escape(seite)}"]`);
  if (!knopf) return;
  aktiverReiter = "web";
  webSeite = seite;
  navMarkieren(knopf, "web");
  void webZeigen(seite, knopf.querySelector("span")?.textContent ?? "GSRA", anker);
  if (seite === "messenger.html") anrufleiste?.messengerBenutzt();
  anrufleiste?.neuZeichnen();
}
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-reiter]")) b.addEventListener("click", () => {
  reiterZeigen(b.dataset.reiter ?? "live");
  // Unterpunkt (z. B. „Renningenieur einstellen“): markieren und hinscrollen
  if (b.dataset.anker) {
    navMarkieren(b, b.dataset.reiter ?? "live");
    document.getElementById(b.dataset.anker)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
});
$("lDemo").addEventListener("click", () => $("demoKnopf").click());
// Verweise wie „im Renningenieur einstellen“: Bereich öffnen und zur Karte scrollen
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-gehe]")) b.addEventListener("click", () => {
  reiterZeigen("chat");
  document.getElementById(b.dataset.gehe ?? "")?.scrollIntoView({ behavior: "smooth", block: "start" });
});
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-web]")) b.addEventListener("click", () => webBereichZeigen(b.dataset.web ?? "index.html"));

// ---------------------------------------------------------------- Verbindung / Status
/** Welche Simulation läuft (nur Programmname, simulation.rs) – alle 5 s, solange keine Verbindung besteht */
let simulation: { name: string; live: boolean } | null = null;
/** „spielt gerade …“ (praesenz.ts, Wunsch 02.12.): iRacing verbunden oder eine Simulation am Programm erkannt –
 *  nicht das iRacing-Startprogramm, nicht Demo oder Wiedergabe */
function aktuellesSpiel(): string | null {
  if (demo.laeuft || ausWiedergabe) return null;
  if (status?.verbunden) return SIMS[kennungVon(status.simulation)].name;
  return simulation && !/Startprogramm/.test(simulation.name) ? simulation.name : null;
}
const praesenz = new Praesenz(angemeldet, aktuellesSpiel, punktSetzen);
async function simulationPruefen() {
  if (!istApp || status?.verbunden || demo.laeuft) return;
  const { invoke } = await import("@tauri-apps/api/core");
  const neu = await invoke<{ name: string; live: boolean } | null>("simulation_erkennen").catch(() => null);
  if (neu?.name !== simulation?.name) {
    simulation = neu;
    praesenz.spielGeaendert();
    statusZeigen();
  }
}
setInterval(() => void simulationPruefen(), 5_000);
void simulationPruefen();

/** Welche Simulation gilt gerade? Demo und alles ohne Angabe = iRacing; nach der Fahrt die der letzten Sitzung */
const simBestimmen = () => simSetzen(demo.laeuft ? "iracing" : status?.verbunden ? status.simulation : sitzung?.simulation);
const startKarte = startKarteEinrichten();
function statusZeigen() {
  simBestimmen();
  const led = $("led");
  const text = $("statusText");
  const knopf = $<HTMLButtonElement>("demoKnopf");
  const raffer = $<HTMLSelectElement>("zeitraffer");
  knopf.textContent = demo.laeuft ? "Demo beenden" : "Demo starten";
  raffer.hidden = !demo.laeuft;
  if (demo.laeuft) {
    led.className = "led demo";
    text.textContent = "Demo läuft";
  } else if (status?.verbunden) {
    led.className = "led an";
    text.textContent = `Verbunden mit ${simName()}`;
  } else if (istApp) {
    led.className = "led warten";
    // Läuft ein Spiel, das die App nicht lesen kann, sagen wir das ehrlich
    text.textContent = simulation && !simulation.live
      ? `${simulation.name} läuft – kann die App noch nicht lesen`
      : status?.einschalten ? `${SIMS[kennungVon(status.simulation)].name} gibt noch keine Werte heraus`
      : simulation?.live ? `${simulation.name} erkannt – verbinde …` : status?.meldung ?? "Warte auf eine Simulation …";
  } else {
    led.className = "led aus";
    text.textContent = "Browser-Vorschau";
  }
  // Ohne Simulation und ohne Demo: Startkarte statt lauter Striche
  const leer = !demo.laeuft && !status?.verbunden && !zaehler.runden.length;
  $("lWarten").hidden = !leer;
  if (leer) {
    startKarte({
      kennung: status?.einschalten ? kennungVon(status.simulation) : kennungZuName(simulation?.name),
      fremd: simulation && !simulation.live ? simulation.name : null, einschalten: status?.einschalten === true,
    });
  }
  document.querySelector<HTMLElement>('[data-seite="live"]')?.classList.toggle("wartet", leer);
  letzteFahrtZeigen();
  const s = sitzung;
  $("sitzungText").textContent = s ? [s.strecke, s.streckenlaengeM ? streckeText(s.streckenlaengeM) : null, s.fahrzeug, s.sitzungsart].filter(Boolean).join(" · ") : "";
}

function allesZuruecksetzen() {
  zaehler.zuruecksetzen();
  sitzungAb = 0;
  reifenStint.zuruecksetzen();
  reifenGesagt.clear();
  verlauf.tempo.length = verlauf.gas.length = verlauf.bremse.length = 0;
  groessterMeter = 0;
  karte = null;
  letzterVerlust = null;
  kurvenMarken = [];
  beobachter.zuruecksetzen();
  spurCache = new WeakMap();
  $("lFunkText").textContent = "Fahr eine Runde – danach sage ich dir, wo du Zeit liegen lässt.";
  funkNr++; // eine noch laufende KI-Antwort gehört zur alten Sitzung
  $("lFunkQuelle").textContent = "Kurz gesagt";
  $("lFunkQuelle").className = "";
  $("bKiText").hidden = true;
  $("bKiStatus").textContent = "";
  if (!webAnsicht) void streckenZeigen(); // die eben gefahrenen Runden sind jetzt die letzte Fahrt
  letztesFeld = null;
  letzterBefund = null;
  letzteAbstaende = new Map();
  letzteSeite = null;
  spotter.zuruecksetzen();
  feldRef.zuruecksetzen();
  feldRefBekannt = 0;
  sitzungsWetter.zuruecksetzen();
  letzteGruppe = "trocken";
  if (spar.aktiv) sparBeenden();
  spar.runden = [];
  sparZeigen();
  phaseSetzen("rennen");
  chat?.leeren();
  rundenZeigen();
  live();
}

$("demoKnopf").addEventListener("click", () => {
  if (wiedergabe.laeuft) {
    wiedergabeBeenden();
    statusZeigen();
    return;
  }
  ausWiedergabe = false;
  if (demo.laeuft) {
    demo.stop();
    if (!echteSitzungWeiter()) void nachbesprechung(true); // Sitzung vorbei → Nachbesprechung kommt von selbst
  } else {
    void aufzeichnungSichern(); // eine laufende echte Aufzeichnung gehört nicht zur Demo
    allesZuruecksetzen();
    sitzung = demo.fahrt.sitzung();
    demo.start();
  }
  statusZeigen();
});
$<HTMLSelectElement>("zeitraffer").addEventListener("change", (e) => {
  const v = Number((e.target as HTMLSelectElement).value);
  demo.faktor = [1, 4, 12].includes(v) ? v : 1;
  wiedergabe.faktor = [1, 4, 12, 60].includes(v) ? v : 1;
});
$<HTMLInputElement>("wDatei").addEventListener("change", (e) => {
  const datei = (e.target as HTMLInputElement).files?.[0];
  if (datei) void wiedergabeAusDatei(datei);
  (e.target as HTMLInputElement).value = "";
});
$("lAufzSpeichern").addEventListener("click", async () => {
  if (!aufzeichner || aufzeichner.anzahl < 60 * 60) return hinweis("Noch nicht genug aufgezeichnet (mindestens eine Minute im Auto).", "fehler");
  await aufzeichnungSichern();
});
$("lAufzOrdner").addEventListener("click", async () => {
  if (!istApp) return hinweis("Den Ordner öffnet die App.", "fehler");
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke<string>("aufzeichnungen_ordner").then((p) => hinweis(`Aufzeichnungen: ${p}`, "ok"), (e) => hinweis(String(e), "fehler"));
});
{
  const konto = $<HTMLInputElement>("lAufzKonto");
  konto.checked = kontoUploadAn();
  konto.addEventListener("change", () => { try { localStorage.setItem("gsra-aufz-konto", konto.checked ? "1" : "0"); } catch { /* egal */ } });
  $<HTMLDetailsElement>("lKontoAufz").addEventListener("toggle", (e) => { if ((e.target as HTMLDetailsElement).open) void kontoAufzeichnungenZeigen(); });
}
{
  const an = $<HTMLInputElement>("lAufzAn");
  try { an.checked = localStorage.getItem("gsra-aufzeichnen") !== "0"; } catch { an.checked = true; }
  an.addEventListener("change", () => {
    try { localStorage.setItem("gsra-aufzeichnen", an.checked ? "1" : "0"); } catch { /* egal */ }
    if (!an.checked) aufzeichner = null;
  });
}
// Entwicklung: ?wiedergabe=datei.gsra spielt eine Aufzeichnung aus privat-testdaten/ im Schnelldurchlauf ab
if ((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV) {
  const name = new URLSearchParams(location.search).get("wiedergabe");
  if (name && /^[\w.-]+\.gsra$/.test(name)) {
    void fetch(`/__privat/${encodeURIComponent(name)}`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((b) => lesen(b)).then((a) => {
        wiedergabe.faktor = Number(new URLSearchParams(location.search).get("faktor")) || 60;
        wiedergabeStarten(a, name);
      }, (e) => hinweis(`Aufzeichnung ${name}: ${e instanceof Error ? e.message : e}`, "fehler"));
  }
}

async function appVerbinden() {
  const { listen } = await import("@tauri-apps/api/event");
  const { invoke } = await import("@tauri-apps/api/core");
  await listen<Probe[]>("gsra://proben", (e) => {
    if (demo.laeuft || wiedergabe.laeuft || !Array.isArray(e.payload) || !e.payload.length) return;
    if (sitzungWechselt(e.payload.at(-1)!)) void aufzeichnungSichern(); // bevor der erste Punkt der neuen Sitzung in der alten Datei landet
    if (aufzeichnungAn()) for (const p of e.payload) aufzeichnerHolen().probe(p);
    proben(e.payload);
  });
  await listen<Sitzung>("gsra://sitzung", (e) => {
    if (!demo.laeuft && !wiedergabe.laeuft) {
      // erst auf Wechsel prüfen (Fund 29.11.: hier wurde die neue Sitzung direkt übernommen – der Wechsel Ferrari →
      // GR86 fiel nie auf, und der Renningenieur meldete 97 km/h Topspeed-Verlust aus dem alten Auto)
      sitzungUebernehmen(e.payload);
      if (aufzeichnungAn()) aufzeichnerHolen().sitzung(e.payload);
      statusZeigen();
    }
    if (!e.payload.simulation) void probeAbgleichen().catch(() => undefined); // jetzt kennt die App das iRacing-Konto (nur in der Probezeit gefragt)
  });
  await listen<Status>("gsra://status", (e) => {
    echterStatus = e.payload;
    // die echte Simulation hat immer Vorrang vor einer Wiedergabe
    if (e.payload.verbunden && wiedergabe.laeuft) wiedergabeBeenden();
    if (e.payload.verbunden) ausWiedergabe = false; // ab hier echte Daten: aufzeichnen, speichern, Box-Zurufe
    statusSetzen(e.payload);
  });
  await listen<Feld>("gsra://feld", (e) => {
    if (demo.laeuft || wiedergabe.laeuft) return;
    if (aufzeichnungAn()) aufzeichnerHolen().feld(e.payload);
    feldAufnehmen(e.payload);
  });
  // Setup des eigenen Autos: bleibt hier, geht nie in Aufzeichnungen
  await listen<unknown>("gsra://setup", (e) => setups.melden(e.payload));
  setups.melden(await invoke<unknown>("setup_stand").catch(() => null));
  echterStatus = await invoke<Status>("status");
  statusSetzen(echterStatus);
}

/** Neue Sitzungsinfo übernehmen – bei anderem Auto, anderer Strecke oder anderer Sitzungsart ist es eine neue Sitzung */
function sitzungUebernehmen(neu: Sitzung) {
  const alt = sitzung;
  if (alt && (alt.strecke !== neu.strecke || alt.fahrzeug !== neu.fahrzeug || alt.sitzungsart !== neu.sitzungsart)) {
    neueSitzung(alt.strecke !== neu.strecke || alt.fahrzeug !== neu.fahrzeug);
  }
  sitzung = neu;
  offizielleKurvenAktualisieren(); // bekannte Strecke: Kurvennummern ab der ersten Runde
  // Live-Coaching: andere Strecke oder anderes Auto (oder App-Start) → Plan aus den gespeicherten Runden von hier
  if (!alt || alt.strecke !== neu.strecke || alt.fahrzeug !== neu.fahrzeug) coachPlanen();
  if (alt && (alt.strecke !== neu.strecke || alt.fahrzeug !== neu.fahrzeug)) boxMesser.zuruecksetzen();
}

/** Neue Sitzung (Fund 29.11.: Schaden und Topspeed aus der alten Sitzung bzw. dem alten Auto wurden Runde für Runde
 *  weiter gemeldet). In iRacing ist das Auto in jeder neuen Sitzung heil – Einschlag, Schaden-Messung, Topspeed-
 *  Vergleich, X-Zählung, Strafen, Strategie und Zielflagge gehören zur alten Sitzung. Anderes Auto oder andere Strecke:
 *  zusätzlich Runden, Piepton und Kurven neu. */
function neueSitzung(autoOderStrecke: boolean) {
  naesseSchaetzer.zuruecksetzen();
  void aufzeichnungSichern(); // eigene Datei je Sitzung
  sitzungAb = zaehler.runden.length;
  phaseSetzen("rennen"); // sonst käme nach dem nächsten Rennen keine Nachbesprechung mehr (Fund 31.12.)
  spar.startNr = -1; // die Rundennummern beginnen neu
  reifenStint.zuruecksetzen(); // jede Sitzung beginnt auf frischen Reifen
  void stintplaene.auffrischen(); // damit der Plan schon bei der ersten Frage da ist
  fahrverhalten.zuruecksetzen();
  crashWaechter.zuruecksetzen();
  schadenGesagt.clear();
  crashGefragt = -Infinity;
  strategieWaechter.zuruecksetzen();
  vorfallZaehler.zuruecksetzen();
  strafenWaechter.zuruecksetzen();
  nachbarWaechter.zuruecksetzen();
  schnellsteWaechter.zuruecksetzen();
  zielGesagt = false;
  zielFlaggeGesehen = false;
  restzeitZuletzt = null;
  // Startplatz, Zweikämpfe, Abstände und Regen gehören zur alten Sitzung. Die meisten Simulationen zählen ihre Uhr weiter, dort
  // merkte das niemand: „Von Platz 12 auf 3“ mit dem Platz aus dem Training (Fund 31.12.)
  beobachter.zuruecksetzen();
  sitzungsWetter.zuruecksetzen();
  letzteAbstaende = new Map();
  genannt.vor = genannt.hinter = null;
  window.setTimeout(() => fortschritt.frei(), 5000); // Erfolge aus der alten Sitzung, falls noch welche warten (ihre letzte Runde wird erst 3 s nach der Linie gespeichert)
  startGesagt = false;
  briefingGesagt = false;
  vorDemStart = false;
  weisseFlagge = false;
  reparaturVorher = null;
  fastRepairVorher = null;
  if (autoOderStrecke) {
    mitfahrer = null;
    mitfahrQuelle = null;
    mitfahrenGeplant = false;
    mitfahrenWartet = false;
    mitfahrenAnzeigen();
    liveCoach.planSetzen([]); // Hinweise der alten Strecke nie auf der neuen
    coachStand = null;
    coachArchiv = null;
    coachLetzter = "";
    coachAnzeigen();
    offizielleKurven = [];
    offizielleKurvenFest = false;
    allesZuruecksetzen();
  }
}

/** Auto ist wieder heil (Garage, Zurücksetzen, Abschleppen, Reparatur in der Box, Fast Repair): Schaden-Messung von vorn */
function autoRepariert() {
  if (!crashWaechter.letzter && !fahrverhalten.nachEinschlag) return;
  fahrverhalten.repariert();
  crashWaechter.zuruecksetzen();
  schadenGesagt.clear();
}
// Start (Wunsch 29.11.): „Los geht's!“, sobald im Rennen die grüne Flagge kommt – nur, wenn wir die Aufstellung bzw.
// Einführungsrunde gesehen haben (nicht beim Einstieg mitten ins Rennen), einmal je Sitzung (Neustart = neue Sitzung)
let startGesagt = false;
// Briefing (briefing.ts, Wunsch 21.12.): einmal vor dem Rennen von selbst, sonst auf Zuruf „Briefing“
let briefingGesagt = false;
const briefingAn = () => { try { return localStorage.getItem("gsra-briefing") !== "0"; } catch { return true; } };
function briefingText(code: string): string | null {
  const en = code !== "de";
  const { vor, hinter } = nachbarn();
  const hier = coachArchiv?.runden ?? [];
  const beste = [...hier, ...(zaehler.beste ? [zaehler.beste] : [])].filter((r) => gruppe(r) === jetztGruppe()).reduce<number | null>((b, r) => (b == null || r.zeit < b ? r.zeit : b), null);
  const w = wetterBericht(zaehler.jetzt, en);
  return briefingSatz({
    sitzung, platz: platzJetzt(), autos: sitzung?.fahrer?.length || null, vor: vor?.name ?? null, hinter: hinter?.name ?? null,
    laeuft: (zaehler.jetzt?.sitzungStatus ?? 0) >= 4 || startGesagt || zielGesagt || (demo.laeuft && zaehler.runden.length > 0) || (ausWiedergabe && zaehler.runden.length > 0),
    wetter: w ? w.replace(/^((?:[^.]|\.\d)*\.).*$/s, "$1") : null,
    verbrauch: verbrauchProRunde(zaehler.runden), rundenzeit: rundenzeitSchnitt(zaehler.runden) ?? beste, bestzeit: beste ? zeitIn(code, beste) : null,
  }, en);
}
function briefingVorDemRennen(p: Probe) {
  if (briefingGesagt || !briefingAn() || p.zeit == null) return;
  briefingGesagt = true;
  // kurz warten: Startplätze und Wetter kommen einen Moment nach der Sitzung an
  window.setTimeout(() => {
    if (startGesagt || demo.laeuft || stillModus) return;
    const s = briefingText(ansageSprache());
    if (s) chat?.melden(s);
  }, 6000);
}
let vorDemStart = false;
/** Weiße Flagge: noch nicht gesehen, wartet auf deine Linie, schon gesagt */
let weisseFlagge: false | "wartet" | "gesagt" = false;
function letzteRundeAnsagen() {
  const s = letzteRundeSatz(ansageSprache());
  if (s) chat?.melden(s, "", true);
}
function startPruefen(p: Probe) {
  if (startGesagt || !istRennen(sitzung?.sitzungsart ?? null)) return;
  const st = p.sitzungStatus ?? null;
  if (st != null && st >= 1 && st <= 3) {
    vorDemStart = true;
    briefingVorDemRennen(p);
  }
  const gruen = ((p.flaggen ?? 0) & (0x0004 | 0x8000_0000)) !== 0; // grüne Flagge bzw. Startampel „los“
  if (!vorDemStart || st !== 4 || !gruen) return;
  startGesagt = true;
  const s = startSatz(ansageSprache());
  if (s) chat?.melden(s, "", true);
}
let sitzungKennung: number | null = null;
let letzteProbenZeit: number | null = null;
let lageVorher: number | null = null;
let reparaturVorher: number | null = null;
let fastRepairVorher: number | null = null;
/** Sitzungswechsel und Reparatur an den Messpunkten erkennen (neue Kennung, Zeit springt zurück, Garage, Box) */
const sitzungWechselt = (p: Probe): boolean => (p.sitzungId != null && sitzungKennung != null && p.sitzungId !== sitzungKennung)
  || (p.zeit != null && letzteProbenZeit != null && p.zeit < letzteProbenZeit - 5); // Neustart
function sitzungPruefen(p: Probe) {
  if (sitzungWechselt(p)) neueSitzung(false);
  if (p.sitzungId != null) sitzungKennung = p.sitzungId;
  if (p.zeit != null) letzteProbenZeit = p.zeit;
  if (p.lage === -1 && lageVorher !== -1 && lageVorher != null) autoRepariert();
  if (p.lage != null) lageVorher = p.lage;
  // Reparatur in der Box erledigt (Pflicht-Reparaturzeit fällt auf 0) oder Fast Repair verbraucht
  if (p.inBox && reparaturVorher != null && reparaturVorher > 0 && (p.reparatur ?? 0) <= 0) autoRepariert();
  if (p.fastRepairFrei != null && fastRepairVorher != null && p.fastRepairFrei < fastRepairVorher) autoRepariert();
  if (p.reparatur != null) reparaturVorher = p.reparatur;
  if (p.fastRepairFrei != null) fastRepairVorher = p.fastRepairFrei;
}

function statusSetzen(s: Status) {
  const vorher = status?.verbunden;
  status = s;
  simBestimmen();
  if (Boolean(vorher) !== Boolean(s.verbunden)) {
    // vorher erkanntes Programm vergessen, sonst steht nach der Fahrt noch das Spiel von davor da (Fund 30.12.)
    if (s.verbunden) simulation = null;
    else void simulationPruefen();
    praesenz.spielGeaendert();
  }
  sprachSim?.(Boolean(s.verbunden) && !ausWiedergabe);
  if (s.verbunden && !vorher) {
    // Simulation erkannt (oder Wiedergabe gestartet): Demo beenden, alles neu – auch Schaden, X, Strafen, Piepton
    // (Wunsch 29.11.: „sobald man aus einer Sitzung rausgeht, alles neu starten“)
    if (demo.laeuft) demo.stop();
    neueSitzung(true);
  } else if (vorher && !s.verbunden && !demo.laeuft) {
    window.setTimeout(() => fortschritt.frei(), 1500);
    // Simulation beendet (Sitzung verlassen) → Aufzeichnung sichern, Nachbesprechung kommt von selbst
    void aufzeichnungSichern();
    void nachbesprechung(true);
  }
  if (!demo.laeuft && s.sitzung) {
    sitzungUebernehmen(s.sitzung);
    void referenzenAktualisieren();
  }
  statusZeigen();
  zielLeisteZeigen();
}

// ---------------------------------------------------------------- Messpunkte
let geplant = false;
/** für Simulationen, die nur den Regen oder nur die Reifen melden (naesse-schaetzung.ts) */
const naesseSchaetzer = new NaesseSchaetzer();
function proben(liste: Probe[]) {
  for (const p of liste) {
    if (!demo.laeuft && p.naesse == null && !simHat("naesse")) {
      const n = naesseSchaetzer.aufnehmen(p, sitzung?.reifenMischungen?.[p.reifenMischung ?? -1]);
      if (n != null) { p.naesse = n; p.naesseGeschaetzt = true; }
    }
    if (!demo.laeuft) {
      sitzungPruefen(p);
      startPruefen(p);
    }
    if (p.seite != null) {
      letzteSeite = p.seite;
      spotter.aufnehmen(p.seite, p.zeit);
    }
    const einschlag = demo.laeuft ? null : crashWaechter.aufnehmen(p);
    if (einschlag) {
      fahrverhalten.einschlag();
      schadenGesagt.clear();
      nachEinschlag(einschlag);
    }
    if (!demo.laeuft) fahrverhalten.aufnehmen(p);
    if (mitfahrer && p.anteil != null && mitfahrer.aufnehmen(p.anteil, p.tempo ?? 0, p.bremse ?? 0)) piepen(funkE);
    // X je Vorfall aus iRacings Vorfall-Protokoll; Kollision mit Wand/Auto zählt als Einschlag (Schaden-Check startet)
    const vorfall = demo.laeuft ? null : vorfallZaehler.aufnehmen(p.vorfallLog);
    if (vorfall && p.zeit != null && (vorfall.art === 5 || vorfall.art === 8 || vorfall.x >= 4)) {
      const e = crashWaechter.melden(p.zeit, vorfall.x);
      if (e) {
        fahrverhalten.einschlag();
        schadenGesagt.clear();
        nachEinschlag(e);
      }
    }
    // Zielflagge: karierte Flagge (SessionFlags) oder Sitzung „checkered“ – angesagt wird beim Überfahren der Linie
    if (!demo.laeuft && (((p.flaggen ?? 0) & 0x0001) !== 0 || (p.sitzungStatus ?? 0) >= 5)) zielFlaggeGesehen = true;
    if (!demo.laeuft && (p.sitzungStatus ?? 0) === 6 && istRennen(sitzung?.sitzungsart ?? null)) zielflagge(); // Auslaufrunde
    // Weiße Flagge (Wunsch 02.12.): Der Führende beginnt seine letzte Runde. Deine letzte Runde beginnt an deiner
    // nächsten Linie – gerade erst darüber gefahren (oder du führst): sofort ansagen, sonst an der Linie (rundeFertig)
    if (!demo.laeuft && !weisseFlagge && !zielFlaggeGesehen && ((p.flaggen ?? 0) & 0x0002) !== 0 && istRennen(sitzung?.sitzungsart ?? null)) {
      weisseFlagge = letzteRundeSofort(p.anteil, fuehrung()?.vorne) ? "gesagt" : "wartet";
      if (weisseFlagge === "gesagt") letzteRundeAnsagen();
    }
    if ((p.sitzungStatus ?? 0) === 4 && p.restZeit != null && p.restZeit > 0) restzeitZuletzt = p.restZeit;
    if (!demo.laeuft) boxMesser.aufnehmen(p, (a, b) => (mitZeitkurve() ? sekundenZwischen(a, b) : null));
    const strafe = demo.laeuft ? null : strafenWaechter.pruefen(p.flaggen);
    if (strafe) chat?.melden(fahrerSatz(ansageSprache(), strafe === "strafe" ? "duStrafe" : strafe === "verwarnung" ? "duVerwarnung" : "duReparatur"), "", true);
    wetterPruefen(p);
    reifenStint.fahren(p);
    const r = zaehler.aufnehmen(p);
    if (p.meter != null && p.meter > groessterMeter && p.meter < 100_000) groessterMeter = p.meter;
    verlauf.tempo.push(p.tempo ?? 0);
    verlauf.gas.push(p.gas ?? 0);
    verlauf.bremse.push(p.bremse ?? 0);
    if (r) rundeFertig(r);
    coachMessung(p); // nach der Ziellinie: schon mit dem neuen Plan
    mitfahrAnsage(p); // Bremspunkt-Ansagen beim Mitfahren (spricht nur, wenn der Funk frei ist)
  }
  for (const w of [verlauf.tempo, verlauf.gas, verlauf.bremse]) if (w.length > 600) w.splice(0, w.length - 600);
  anzeigen?.proben(liste); // nicht im Bildtakt: der ruht, sobald iRacing das App-Fenster verdeckt
  if (!geplant) {
    geplant = true;
    requestAnimationFrame(() => {
      geplant = false;
      live();
    });
  }
}

/** Nach einem Einschlag fragt der Renningenieur nach (fertiger Satz, keine KI-Kosten) – kurz warten, bis das Auto steht
 *  oder weiterfährt; höchstens einmal pro Minute */
const crashWaechter = new CrashWaechter();
const fahrverhalten = new Fahrverhalten(); // Schaden aus dem Fahrverhalten (schiefe Lenkung, Topspeed) und eigene Ausflug-Zählung
const boxMesser = new BoxMesser(); // Verlust durch die Boxengasse und Tankgeschwindigkeit, an den eigenen Stopps gemessen
/** Reifen über den Stint (Wunsch 24.12.): sieht bei den Stopps zu, sammelt die Runden je Reifensatz, zeichnet die Karte unter „Sprit & Stint“ */
const reifenStint = stintEinrichten({
  runden: () => zaehler.runden, kurven: () => mitfahrKurven(), modell: (r) => lenkModellFuer(r),
  angaben: () => ({ strecke: sitzung?.strecke ?? null, auto: sitzung?.fahrzeug ?? null, sitzung: sitzung?.sitzungsart ?? null, laengeM: laenge() }),
  echt: () => istApp && !demo.laeuft && !ausWiedergabe, pole, poleKasten: (text) => poleKasten(text, aboOeffnen, true), zeitText, nachschlagen: (id, text) => begriffVerweis(id, text),
});
/** Stint-Plan des Teams (Wunsch 31.12.): „Wann bin ich dran?“, „Wer fährt nach mir?“ */
const stintplaene = new Stintplaene(() => istApp && hatPole());
function stintplanLageJetzt(): Record<string, unknown> | null {
  if (demo.laeuft || ausWiedergabe) return null; // Demo und Wiedergabe haben mit dem Rennen von heute nichts zu tun
  void stintplaene.auffrischen();
  const ich = letztesFeld?.ich, info = ich != null ? (sitzung?.fahrer ?? []).find((x) => x.idx === ich) : undefined;
  return stintplaene.lage({ strecke: sitzung?.strecke ?? null, ich: [info?.name], namen: funkE.namenAnKi });
}
/** Setup im Auto und Setup-Tagebuch (Wunsch 24.12.) */
const setups = new SetupBuch();
const alsSetupRunde = (r: Runde): SetupRunde => ({ d: Date.parse(rundenDatum.get(r) ?? "") || Date.now(), zeit: r.zeit, gueltig: r.gueltig && !r.inBox && !r.ausBox, fahrbahn: gruppe(r), temp: r.bedingungen?.streckeTemp ?? null, sprit: r.bedingungen?.sprit ?? null });
/** Stints, zu denen die Reifen schon angesagt sind */
const reifenGesagt = new Set<number>();
/** Lohnen sich im Rennen neue Reifen? Gemessener Abbau × Restrunden gegen das, was ein Stopp hier gemessen kostet; null = nicht zu sagen */
function reifenWechselJetzt(): ReturnType<typeof reifenWechsel> {
  const s = pole() && istRennen(sitzung?.sitzungsart ?? null) ? reifenStint.jetzt() : null, l = s && boxLage();
  return s && l ? reifenWechsel(stintAuswerten(s), spritBisZiel(l)?.runden ?? null, l.boxVerlust) : null;
}
/** Lassen die Reifen klar messbar nach, sagt er es einmal je Reifensatz – im Rennen dazu, ob sich neue lohnen (Pole-Abo) */
function reifenAnsagen() {
  const s = pole() && !demo.laeuft ? reifenStint.jetzt() : null, m = s && !reifenGesagt.has(s.d) ? reifenMeldung(stintAuswerten(s)) : null;
  if (!s || !m) return;
  reifenGesagt.add(s.d);
  const w = reifenWechselJetzt();
  chat?.melden(reifenAnsage(m, w?.lohnt ? w.gewinn : null, ansageSprache()));
}
const vorfallZaehler = new VorfallZaehler(); // X je Vorfall aus iRacings Vorfall-Protokoll (PlayerIncidents)
// Ergebnis der Schadensmessung nach einem Einschlag von selbst ansagen (einmal je Ergebnis, alle 2 s geprüft)
const schadenGesagt = new Set<string>();
window.setInterval(() => {
  if (demo.laeuft || !crashWaechter.letzter) return;
  const satz = schadenMeldung(fahrverhalten.auswirkung(), schadenGesagt, ansageSprache() !== "de");
  if (satz) chat?.melden(satz, "", true);
}, 2000);
let crashGefragt = -Infinity;
function nachEinschlag(e: Einschlag) {
  if (e.zeit - crashGefragt < 60 && e.zeit >= crashGefragt) return;
  crashGefragt = e.zeit;
  window.setTimeout(() => chat?.melden(crashSatz(ansageSprache()), "", true), 2200);
}

/** Rundenmeldung in anderen Sprachen als Deutsch: kurz, ohne die (deutsche) Kurvenanalyse – die formuliert
 *  angemeldet die KI in der richtigen Sprache */
function rundenSatz(code: string, r: Runde, beste: Runde | null, gegner: { vor: Gegner | null; hinter: Gegner | null }): string {
  const teile = [
    !r.gueltig ? ansage(code, "rundeUngueltig", { nr: r.nr })
      : zaehler.beste === r ? ansage(code, "neueBestzeit", { zeit: zeitIn(code, r.zeit) })
      : beste && beste !== r && gruppe(r) === "trocken" ? ansage(code, "hinterBest", { zeit: zeitIn(code, r.zeit), d: zahlIn(code, r.zeit - beste.zeit, 3) })
      : ansage(code, "runde", { nr: r.nr, zeit: zeitIn(code, r.zeit) }),
  ];
  if (r.gueltig && beste === r && ichBinSchnellster(r.zeit, letztesFeld, sitzung?.fahrer ?? [], imRennen())) teile.push(funksatz(code, "schnellsteDu"));
  const wer = (g: Gegner) => `${g.nummer ? `#${g.nummer} ` : ""}${g.name}`;
  if (gegner.vor && gegner.vor.abstand <= 3) teile.push(ansage(code, "vor", { wer: wer(gegner.vor), s: zahlIn(code, gegner.vor.abstand) }));
  if (gegner.hinter && gegner.hinter.abstand <= 1.5 && (gegner.hinter.trend == null || gegner.hinter.trend <= 0.05)) {
    teile.push(ansage(code, "hinter", { wer: wer(gegner.hinter), s: zahlIn(code, gegner.hinter.abstand) }));
  }
  return teile.join(" ");
}

// Kurvennummern wie auf dem Streckenplan (Fund 29.11. Oschersleben), je Strecke einmal festgelegt und gemerkt (kurven-strecken.ts):
// Dieselbe Stelle heißt in jeder Sitzung gleich, trocken wie im Regen. Neue Strecke: vorläufig aus der ersten ganzen Runde, fest
// ab zwei bis drei – die Startrunde eines Rennens zählt nur, solange es keine andere gibt.
let offizielleKurven: OffizielleKurve[] = [];
let offizielleKurvenFest = false;
function offizielleKurvenAktualisieren() {
  if (offizielleKurvenFest) return;
  const rennen = istRennen(sitzung?.sitzungsart ?? null), ganze = zaehler.runden.filter((r) => r.punkte.length > 500 && !r.inBox).slice(-12), ohneStart = ganze.filter((r) => !(rennen && r.nr <= 1));
  const e = kurvenLernen(sitzung?.strecke, laenge(), sitzung?.kurvenAnzahl, ohneStart.length ? ohneStart : ganze);
  if (!e) return;
  offizielleKurven = e.kurven;
  offizielleKurvenFest = e.fest;
}
/** Kurven der Strecke, auf der diese Runde gefahren wurde (im Vergleich oft eine andere als die der laufenden Sitzung) */
const rundeZurSpur = new WeakMap<Spur, Runde>();
function kurvenVon(ref: Spur): OffizielleKurve[] {
  const r = rundeZurSpur.get(ref), a = r && archiv.info.get(r);
  if (!a || (a.strecke === sitzung?.strecke && offizielleKurven.length)) return offizielleKurven;
  return kurvenDerStrecke(a.strecke, a.laengeM) ?? [];
}
kurvenBenennen((k, ref) => kurvenBezeichnung(k, kurvenVon(ref), RASTER, (a) => ref.v[Math.round(a * (ref.v.length - 1))]));
/** Wo auf der Strecke etwas war: „in Kurve 8“, „nach Kurve 3“ oder „bei 2.620 m“ (rundenansage.ts) */
function ortFuer(anteil: number | null | undefined, code: string): string | null {
  offizielleKurvenAktualisieren();
  const beste = zaehler.beste;
  const kurven = offizielleKurven.length ? alsKurven(offizielleKurven) : beste && beste.punkte.length > 10 ? kurvenFinden(spur(beste), laenge() ?? 4000) : [];
  return ortText(anteil, kurven, laenge(), code !== "de");
}

// Jede gewertete Stelle einzeln und woran es lag (Fund und Wunsch 24.12.: „du hast dort untersteuert, deswegen kam das zustande“).
// Ort und X sagt die App allen, die Ursache rechnet sie im Pole-Abo (ausflug-ursache.ts). Einmal gerechnet bleibt es dabei –
// Ansage, Rundentabelle und Renningenieur sagen dasselbe. Neu nur, wenn iRacing zur selben Stelle noch etwas meldet.
const ursachen = new WeakMap<VorfallStelle, { stand: string; u: Ursache | null }>();
function ursacheVon(r: Runde, v: VorfallStelle): Ursache | null {
  if (!pole()) return null;
  const stand = `${v.x}|${v.art}`, da = ursachen.get(v);
  if (da?.stand === stand || r.punkte.length < 200) return da?.u ?? null;
  // Vergleich: deine beste andere Runde bei ähnlicher Nässe, aus dieser Sitzung oder gespeichert
  const beste = schnellsteBei([...zaehler.runden, ...gespeicherteHier()].filter((x) => x !== r && x.punkte.length > 200), gruppe(r));
  const u = ursacheFinden(r, v, { laengeM: laenge(), beste: beste?.punkte ?? null, modell: lenkModellFuer(r, coachOrt().fahrzeug) });
  ursachen.set(v, { stand, u });
  return u;
}
/** Stellen einer Runde dieser Sitzung zum Ansagen; knapp = im engen Zweikampf: nur Ort und X */
function stellenFuer(r: Runde, code = "de", knapp = false): StelleAnsage[] {
  const nah = 80 / (laenge() ?? 4000), i = zaehler.runden.indexOf(r), bisher = i < 0 ? [...zaehler.runden, r] : zaehler.runden.slice(0, i + 1);
  return (r.vorfaelle ?? []).map((v) => ({
    ort: ortFuer(v.a, code), x: v.x, art: v.art, ...(v.spiel ? { spiel: true as const } : {}), ursache: knapp ? null : ursacheVon(r, v),
    male: knapp || v.a == null ? 0 : bisher.filter((x) => x.vorfaelle?.some((w) => w.a != null && Math.abs(w.a - v.a!) <= nah)).length,
  }));
}
/** die laufende Runde, soweit gefahren – für ihre Vorfälle */
function laufendeRunde(): Runde | null {
  const l = zaehler.laufend;
  return l && { nr: l.nr, zeit: l.t, gueltig: !l.grund && !l.abseits, grund: l.abseits && l.vorfaelle.length ? "Vorfallpunkte in der Runde" : l.grund ?? l.abseits, sprit: null, spritEnde: null, inBox: false,
    punkte: l.punkte, vorfaelle: l.vorfaelle, ...(l.bedingungen ? { bedingungen: l.bedingungen } : {}) };
}
/** „Warum ist die Runde ungültig?“, „Wofür habe ich das X?“ – die laufende Runde, sonst die letzte, in der etwas war; null = Sache der KI */
function vorfallAntwort(code: string): string | null {
  if (code !== "de" && code !== "en") return null;
  const l = laufendeRunde(), en = code === "en";
  if (l?.vorfaelle?.length && !l.gueltig) return ungueltigSatz(l, stellenFuer(l, code), code);
  const r = [...zaehler.runden].reverse().find((x) => !x.gueltig && (x.vorfaelle?.length || (!x.ausBox && !x.inBox)));
  if (!r) return zaehler.runden.length && !meineX() && !vorfallZaehler.liste.length ? nichtsWarSatz(meineX() === 0, en) : null;
  // Outlap und Boxenrunde zählen sowieso nicht – gefragt ist nach dem Vorfall
  const satz = ungueltigSatz(r.vorfaelle?.length ? { ...r, gueltig: false, ausBox: false, inBox: false, grund: "Vorfallpunkte in der Runde" } : r, stellenFuer(r, code), code);
  return !satz || r === zaehler.runden.at(-1) ? satz : `${en ? "Lap" : "Runde"} ${r.nr}: ${satz}`;
}
/** Die letzten Vorfälle dieser Sitzung für den Renningenieur, jeder mit Runde, Ort und Ursache */
function letzteVorfaelle(anzahl = 6): Record<string, unknown>[] {
  const l = laufendeRunde(), warum = pole();
  const aus = [...zaehler.runden.filter((r) => r.vorfaelle?.length).slice(-anzahl), ...(l?.vorfaelle?.length ? [l] : [])]
    .flatMap((r) => stellenFuer(r).map((s) => ({ runde: r.nr, ...stelleFuerKi(s, warum) }))).slice(-anzahl);
  return aus.length ? aus : vorfallZaehler.liste.slice(-anzahl).map((v) => ({ x: v.x || null, was: v.text }));
}

// Outlap (Fund 29.11.): Die erste Linie nach der Box beginnt die erste gezeitete Runde – das sagt der Renningenieur
// so, damit die Rundenzählung für den Fahrer klar ist. Nachträglich ungültig (X kam erst nach der Linie): Korrektur.
zaehler.ersteLinie = (ausBox) => {
  if (!ausBox) return;
  const s = outlapSatz(ansageSprache());
  if (s) funkMelden(s, { anlass: "outlap" }, false);
};
zaehler.nachtraeglich = (r) => {
  const code = ansageSprache(), s = korrekturSatz(stellenFuer(r, code).at(-1) ?? { ort: null, x: 0, art: null }, code);
  if (s) funkMelden(s, { anlass: "korrektur", runde: r.nr }, false);
  if (aktiverReiter === "runden") rundenZeigen();
};

/** Funkspruch nach der Runde auf Deutsch oder Englisch (rundenfunk.ts): das Wichtigste in höchstens drei kurzen Sätzen */
function rundenText(r: Runde, beste: Runde | null, zweite: Runde | null, befund: Befund | undefined, gegner: { vor: Gegner | null; hinter: Gegner | null }, rennen: boolean, en: boolean, sparSatz: string | null, grund: FunkGrund | null = null): string {
  const code = en ? "en" : "de", art = persoenlichkeit?.art ?? "kumpel";
  if (sparSatz && !en) return [sparSatz, rennen ? abstandSatz(art, gegner.vor, gegner.hinter) : null].filter(Boolean).join(" ");
  // ungültig, Outlap, Boxenrunde: ohne Rundennummer, jede Stelle mit Ort und X, im Pole-Abo mit Ursache (rundenansage.ts)
  if (!r.gueltig) {
    const warum = ungueltigSatz(r, stellenFuer(r, code, rennen && imZweikampf(gegner)), code) ?? (en ? "That lap doesn't count." : `Die Runde zählt nicht (${r.grund ?? "ungültig"}).`);
    return [warum, rennen && !en ? abstandSatz(art, gegner.vor, gegner.hinter) : null].filter(Boolean).join(" ");
  }
  // Der Schnellste im Feld (Wunsch 27.11.) – im Training jede dritte Runde, sonst wird es ein Vortrag
  const g = !rennen && r.nr % 3 === 0 ? gegenSchnellsten() : null;
  const top = g?.verluste[0];
  return rundenFunk({
    zeit: zeitIn(code, r.zeit), art: beste === r ? (zweite ? "best" : "erste") : beste ? "langsamer" : "erste",
    unterschied: beste === r ? (zweite ? zweite.zeit - r.zeit : null) : beste ? r.zeit - beste.zeit : null,
    fahrbahn: gruppe(r), stelle: befund ?? null, grund, rennen, vor: gegner.vor, hinter: gegner.hinter, schnellsteImFeld: beste === r && ichBinSchnellster(r.zeit, letztesFeld, sitzung?.fahrer ?? [], rennen),
    schnellster: g ? { name: g.name.split(/\s+/).at(-1) ?? g.name, rueckstand: g.rueckstand, kurve: top ? top.kurve : null, verlust: top ? top.verlust : null } : null,
  }, art, en);
}
/** Abstand mit Tendenz in Worten – „trend: -0,3“ hat die KI auch mal andersherum gedeutet (Fund 22.12.) */
function gegnerLage(g: Gegner | null, vor: boolean): Record<string, unknown> | null {
  if (!g) return null;
  const t = g.trend;
  return {
    name: g.name, nummer: g.nummer || null, abstand_s: runden3(g.abstand),
    tendenz: t == null ? null : Math.abs(t) <= 0.05 ? "Abstand bleibt gleich"
      : `${vor ? (t < 0 ? "du holst auf" : "du verlierst") : t < 0 ? "kommt näher" : "du fährst weg"}: ${zahl(Math.abs(t), 2)} s pro Runde`,
  };
}

function rundeFertig(r: Runde) {
  rundenDatum.set(r, new Date().toISOString());
  $("rundenAnzahl").textContent = String(zaehler.runden.length || "");
  offizielleKurvenAktualisieren(); // Kurvennummern wie auf dem Streckenplan, bevor der Funkspruch entsteht
  // Regenreifen: iRacing nennt die Mischung mit Namen (Sitzungsinfo)
  const mischung = zaehler.jetzt?.reifenMischung;
  if (r.bedingungen && mischung != null && istRegenreifen(sitzung?.reifenMischungen?.[mischung])) r.bedingungen.regenreifen = true;
  reifenStint.runde(r);
  // verglichen wird mit der schnellsten Runde bei ähnlicher Nässe
  const g = gruppe(r), beste = besteFuer(g);
  let befund: Befund | undefined;
  let grund: FunkGrund | null = null;
  let zweite: Runde | null = null;
  if (r.gueltig && beste === r) zweite = zaehler.runden.filter((x) => x.gueltig && x !== r && gruppe(x) === g).reduce<Runde | null>((b, x) => (!b || x.zeit < b.zeit ? x : b), null);
  else if (r.gueltig && beste) {
    const v = vergleichen(spur(beste), spur(r), laenge() ?? 4000);
    letzterVerlust = verlustJeAbschnitt(v.delta);
    befund = v.befunde[0];
    if (befund && pole() && ernsthaft([beste, r]).length > 1) grund = funkGrund(befund.kurve, paarFuer(beste, r, v));
  }
  if (befund) letzterBefund = befund;
  else if (beste === r) letzterBefund = null;
  const sparSatz = sparRunde(r);
  // Abstände nach vorn/hinten mit Tendenz – als Vorlage, ohne KI (Thema „Abstände“)
  const gegner = gegnerMitTrend();
  const code = ansageSprache();
  const rennen = istRennen(sitzung?.sitzungsart ?? (demo.laeuft ? "Rennen" : null));
  const vorlage = code === "de" || code === "en" ? rundenText(r, beste, zweite, befund, gegner, rennen, code === "en", sparSatz, grund) : rundenSatz(code, r, beste, gegner);
  // KI nur, wenn die Runde etwas Besonderes hat (Kosten, Wunsch 29.11.) – sonst sofort der fertige Satz
  const besonders = beste === r || (befund != null && befund.verlust > 0.4)
    || (gegner.vor != null && gegner.vor.abstand <= 1) || (gegner.hinter != null && gegner.hinter.abstand <= 0.8) || r.nr % 5 === 0;
  funkMelden(vorlage, { ...rundenLage(r, befund), vor_mir: gegnerLage(gegner.vor, true), hinter_mir: gegnerLage(gegner.hinter, false) }, besonders);
  mitfahrenRunde(r, beste);
  coachRunde(r);
  if (zielFlaggeGesehen && istRennen(sitzung?.sitzungsart ?? null)) zielflagge(); // über die Linie unter Karierter
  else if (weisseFlagge === "wartet") {
    weisseFlagge = "gesagt";
    letzteRundeAnsagen();
  }
  // Strategie meldet sich von selbst: Plan, Box-Fenster offen, „diese Runde rein“ (nur im Rennen – nach dem Ziel nicht mehr,
  // Fund 31.12.: „Für einen Stopp ist es zu spät“ auf der Auslaufrunde)
  if (!demo.laeuft && !zielGesagt && istRennen(sitzung?.sitzungsart ?? null)) {
    const en = ansageSprache() !== "de";
    for (const a of strategieWaechter.pruefen(strategiePlan(), zaehler.laufend?.nr ?? r.nr + 1, en, boxPflichtJetzt())) chat?.melden(a.text, "", a.wichtig);
  }
  if (!zielGesagt) reifenAnsagen();
  // Karte aus der ersten gültigen Runde mit Fahrtrichtung; Kurvennummern aus der Bestzeit
  if (!karte && r.gueltig) karte = karteBauen(r.punkte);
  if (beste && beste.punkte.length > 10) kurvenMarken = kurvenFinden(spur(beste), laenge() ?? 4000).map((k) => ({ i: k.scheitel, text: kurveKurz(k) }));
  if (beste === r) letzterVerlust = null;
  // Rundenarchiv: jede Runde mit Messpunkten auf diesem PC ablegen (Strecken-Kärtchen im Vergleich). Fund 25.12.: Manche X kommen erst
  // nach der Ziellinie – die Runde lag dann als gültig im Archiv, im Konto und im Fortschritt. Deshalb drei Sekunden warten.
  if (!ausWiedergabe) {
    const echt = !demo.laeuft, setup = echt && istApp ? setups.jetzt() : null;
    const info = {
      strecke: sitzung?.strecke ?? (demo.laeuft ? "Demo-Strecke" : null), fahrzeug: sitzung?.fahrzeug ?? (demo.laeuft ? "Demo-Auto" : null),
      laengeM: laenge(), sitzung: demo.laeuft ? "Demo" : sitzung?.sitzungsart ?? null, // Demo erkennbar (nie ins Konto)
      lack: sitzung?.lack ?? null, nummer: sitzung?.nummer ?? null,
    };
    void new Promise((ok) => window.setTimeout(ok, echt ? 3000 : 0)).then(() => {
      setups.schreiben({ strecke: info.strecke, auto: info.fahrzeug }, setup, [alsSetupRunde(r)]);
      return ablegen(r, info);
    }).then((a) => {
      if (a && echt) fortschritt.runde(a);
      if (a && aktiverReiter === "vergleich") void streckenZeigen();
      // Runden im Konto (SQL 068, Wunsch 05.12.): echte Runden von selbst hochladen (Schalter im Dialog „Runden im Konto“)
      if (a && echt) kontoRundenSteuerung.nachAblegen(a);
    }, () => { /* ohne Archiv weiter */ });
  }
  if (aktiverReiter === "runden") rundenZeigen();
  if (aktiverReiter === "vergleich") vergleichZeigen();
  if (aktiverReiter === "sprit") spritZeigen();
  if (aktiverReiter === "bericht") berichtZeigen();
}

// ---------------------------------------------------------------- Funk und KI-Renningenieur
let funkE = funkLaden();
let persoenlichkeit: Persoenlichkeit | null = null;
let funkNr = 0;

const runden3 = (x: number | null | undefined) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 1000) / 1000);

/** Datenschutz-Schalter „Fahrernamen an die KI“: aus = Namen anderer Fahrer werden vor dem Senden durch die
 *  Startnummer ersetzt (Spotter, Vorlagen-Funk und Anzeigen bleiben auf dem PC und behalten die Namen) */
function kiLage(roh: Record<string, unknown>): Record<string, unknown> {
  // Bei „Automatisch“: Funk ohne Frage in der Sprache, in der zuletzt gefragt wurde (Regel 7 der Edge Function)
  const lage = { ...roh, ...(persoenlichkeit?.sprache === "auto" && frageSprache ? { sprache_letzte_frage: frageSprache } : {}), ...simFuerKi() };
  if (funkE.namenAnKi) return lage;
  return namenErsetzen(lage, sitzung?.fahrer ?? []) as Record<string, unknown>;
}

/** Schaden am Auto (Wunsch 27.11., Fund 28.11.): Reparaturzeit, Fleischball, Motor-Warnungen und der zuletzt gemessene
 *  Einschlag (crash.ts); null = Simulation liefert nichts */
function schadenLage(): Record<string, unknown> | string | null {
  const p = zaehler.jetzt;
  return schadenBild(p ?? null, crashWaechter.letzter, p?.zeit ?? null, fahrverhalten.auswirkung());
}

/** Nur gemessene Fakten nach einer Runde – daraus formuliert die KI den Funkspruch */
function rundenLage(r: Runde, b: Befund | undefined): Record<string, unknown> {
  const beste = besteFuer(gruppe(r)); // bei ähnlicher Nässe
  const v = verbrauchProRunde(zaehler.runden);
  const sprit = zaehler.jetzt?.sprit ?? null;
  return {
    anlass: "runde",
    sitzung: sitzung?.sitzungsart ?? (demo.laeuft ? "Demo" : null),
    strecke: sitzung?.strecke ?? null,
    fahrzeug: sitzung?.fahrzeug ?? null,
    runde: r.nr,
    gueltig: r.gueltig,
    ungueltig_weil: r.gueltig ? null : r.ausBox ? "Outlap (aus der Box)" : r.inBox ? "Boxenrunde" : r.grund ?? "ungültig",
    vorfaelle_in_dieser_runde: stellenFuer(r).map((s) => stelleFuerKi(s, pole())),
    x_in_dieser_runde: xDerRunde(r),
    zeit_s: runden3(r.zeit),
    // fertig geschriebene Zeiten (Fund 27.11.: aus 103,4 s machte die KI „1,3“ statt „1:43,4“)
    zeit_text: zeitText(r.zeit),
    fahrbahn_in_dieser_runde: gruppe(r),
    wetter_in_dieser_runde: rundenWetter(r.bedingungen, (a) => ortFuer(a, "de")),
    bestzeit_gilt_fuer: gruppe(r) === "trocken" ? null : `nur Runden bei ${gruppe(r) === "nass" ? "nasser" : "feuchter"} Strecke`,
    bestzeit_s: runden3(beste?.zeit),
    bestzeit_text: beste ? zeitText(beste.zeit) : null,
    neue_bestzeit: beste === r,
    schnellste_runde_im_feld: beste === r && r.gueltig && ichBinSchnellster(r.zeit, letztesFeld, sitzung?.fahrer ?? [], imRennen()) ? true : null,
    hinter_bestzeit_s: beste && beste !== r && r.gueltig ? runden3(r.zeit - beste.zeit) : null,
    groesster_verlust: b ? { stelle: kurvenName(b.kurve, laenge() ?? 4000), verlust_s: runden3(b.verlust), ursache: b.ursachen[0] ?? null, tipp: b.tipp } : null,
    sprit_l: runden3(sprit),
    sprit_reicht_runden: v && sprit != null ? Math.floor((sprit / v) * 10) / 10 : null,
    platz: platzJetzt(),
    sparen: sparLage(),
    gegen_schnellsten: gegenSchnellstenLage(),
    schaden: schadenLage(),
  };
}

/** Ansage nach der Runde: Vorlage sofort, angemeldet danach die Formulierung des KI-Renningenieurs */
/** Funkspruch nach der Runde: fertiger Satz sofort; die KI formuliert nur, wenn die Runde etwas Besonderes hat und
 *  vorgelesen wird (Kosten senken, Wunsch 29.11.) */
function funkMelden(vorlage: string, lage: Record<string, unknown>, besonders = true) {
  const nr = ++funkNr;
  const quelle = $("lFunkQuelle");
  $("lFunkText").textContent = vorlage;
  quelle.textContent = "Kurz gesagt";
  quelle.className = "";
  // Steht der ganze Spruch als Aufnahme bereit, bleibt es dabei: Er kommt sofort statt nach Sekunden, in der gewählten Stimme statt
  // im kleinen Modell, und kostet nichts (Wünsche 24.12.: Klang wie in der Werkstatt, Kosten senken). Fragen beantwortet weiter die KI.
  if (!angemeldet() || ausWiedergabe || !besonders || !funkE.vorlesen || !kiVerfuegbar() || ganzAufgenommen(vorlage, ansageSprache())) {
    if (funkE.vorlesen) void vorlesen(vorlage);
    else anzeigen?.funk(persoenlichkeit?.name ?? "Renningenieur", vorlage);
    return;
  }
  quelle.textContent = "Renningenieur formuliert …";
  // Faktencheck (Fund 21.12.: „Hirngespinst“): jede Zahl muss aus den Messwerten oder der Vorlage stammen, sonst bleibt es
  // beim Satz der App. Und wer eine halbe Runde braucht, redet von gestern: nach 7 s spricht die Vorlage.
  const spaet = new Promise<{ fehler: string }>((ok) => window.setTimeout(() => ok({ fehler: "zu spät" }), 7000));
  const mitVorlage = ohneLeere({ ...lage, funkspruch_der_app: vorlage });
  void Promise.race([kiFragen("funk", kiLage(mitVorlage)), spaet]).then((e) => {
    if (nr !== funkNr) return; // inzwischen neue Runde
    if ("text" in e && !unbelegteZahlen(e.text, mitVorlage).length) {
      $("lFunkText").textContent = e.text;
      quelle.textContent = `KI-Renningenieur ${persoenlichkeit?.name ?? ""}`.trim();
      quelle.className = "quelle-ki";
      if (funkE.vorlesen) void vorlesen(e.text);
    } else {
      quelle.textContent = "Kurz gesagt";
      if (funkE.vorlesen) void vorlesen(vorlage);
    }
  });
}

function vorlesen(text: string) {
  // Beim Telefonieren schweigt er – außer, er wurde gerade selbst gefragt
  return sprechen(text, funkE, { sprache: persoenlichkeit?.sprache ?? "de", stimmlage: persoenlichkeit?.stimme ?? "ruhig", imGespraech: Date.now() - sprachfrageZeit < 30_000 });
}

function stimmenFuellen() {
  const auswahl = $<HTMLSelectElement>("fStimme");
  const stimmen = stimmenFuer(persoenlichkeit?.sprache ?? "de");
  auswahl.replaceChildren(neu("option", "", "Automatisch (natürlichste)"));
  (auswahl.firstElementChild as HTMLOptionElement).value = "";
  for (const v of stimmen) {
    const o = neu("option", "", `${v.name.slice(0, 60)}${v.localService ? "" : " (online)"}`);
    o.value = v.voiceURI;
    auswahl.append(o);
  }
  auswahl.value = stimmen.some((v) => v.voiceURI === funkE.stimme) ? funkE.stimme : "";
}

function funkEinrichten() {
  const vorlesenFeld = $<HTMLInputElement>("fVorlesen");
  const klangFeld = $<HTMLSelectElement>("fKlang");
  const laut = $<HTMLInputElement>("fLaut");
  const spotterFeld = $<HTMLInputElement>("fSpotter");
  const namenFeld = $<HTMLInputElement>("fNamen");
  vorlesenFeld.checked = funkE.vorlesen;
  klangFeld.value = funkE.klang;
  spotterFeld.checked = funkE.spotter;
  namenFeld.checked = funkE.namenAnKi;
  laut.value = String(funkE.lautstaerke);
  const merken = () => {
    funkE = { vorlesen: vorlesenFeld.checked, klang: KLAENGE.find((k) => k === klangFeld.value) ?? "natuerlich", lautstaerke: Number(laut.value), stimme: $<HTMLSelectElement>("fStimme").value, spotter: spotterFeld.checked, namenAnKi: namenFeld.checked };
    if (funkE.vorlesen) stillModus = false; // „Sei leise“ gilt nicht weiter, wenn du „Vorlesen“ selbst wieder einschaltest
    funkSpeichern(funkE);
  };
  for (const f of [vorlesenFeld, klangFeld, spotterFeld, namenFeld, laut, $("fStimme")]) f.addEventListener("change", merken);
  // Nachbesprechung von selbst: nur nach Rennen (Standard), nach jeder Sitzung oder nie
  const nbFeld = $<HTMLSelectElement>("fNachbesprechung");
  nbFeld.value = nachbesprechungModus();
  nbFeld.addEventListener("change", () => { try { localStorage.setItem("gsra-nachbesprechung", nbFeld.value); } catch { /* egal */ } });
  // Signaltöne der Sprechtaste (Wunsch 29.11.) – eigener Schalter, nur auf diesem PC gemerkt
  const toeneFeld = $<HTMLInputElement>("fSignaltoene");
  toeneFeld.checked = signaltoeneAn();
  toeneFeld.addEventListener("change", () => {
    try { localStorage.setItem("gsra-signaltoene", toeneFeld.checked ? "1" : "0"); } catch { /* egal */ }
    if (toeneFeld.checked) signalton("an", funkE);
  });
  // Briefing vor dem Rennen (Wunsch 21.12.) – eigener Schalter, nur auf diesem PC gemerkt
  const briefingFeld = $<HTMLInputElement>("fBriefing");
  briefingFeld.checked = briefingAn();
  briefingFeld.addEventListener("change", () => { try { localStorage.setItem("gsra-briefing", briefingFeld.checked ? "1" : "0"); } catch { /* egal */ } });
  // Neue schnellste Runde im Feld ansagen (Wunsch 22.12.) – eigener Schalter, nur auf diesem PC gemerkt
  const schnellsteFeld = $<HTMLInputElement>("fSchnellste");
  schnellsteFeld.checked = schnellsteAn();
  schnellsteFeld.addEventListener("change", () => { try { localStorage.setItem("gsra-schnellste", schnellsteFeld.checked ? "1" : "0"); } catch { /* egal */ } });
  // Referenzrunden aus dem Feld anonym teilen (SQL 060) – eigener Schalter, nur auf diesem PC gemerkt
  const teilenFeld = $<HTMLInputElement>("fFeldTeilen");
  teilenFeld.checked = feldTeilenAn();
  teilenFeld.addEventListener("change", () => { try { localStorage.setItem("gsra-feld-teilen", teilenFeld.checked ? "1" : "0"); } catch { /* egal */ } });
  stimmenFuellen();
  if ("speechSynthesis" in window) window.speechSynthesis.addEventListener("voiceschanged", stimmenFuellen);
  $("fProbe").addEventListener("click", () => {
    const code = ansageSprache();
    void sprechen(ansage(code, "probe", { name: persoenlichkeit?.name ?? "Kim" }), { ...funkE, vorlesen: true }, { sprache: code, stimmlage: persoenlichkeit?.stimme ?? "ruhig", sofort: true });
  });
  $<HTMLInputElement>("fAufnahme").addEventListener("change", async (e) => {
    const feld = e.target as HTMLInputElement;
    const datei = feld.files?.[0];
    feld.value = "";
    if (!datei) return;
    try {
      const sek = await aufnahmeAbspielen(datei, funkE);
      hinweis(`Spiele „${datei.name.slice(0, 60)}“ (${Math.round(sek)} s) durch den Funk – die Datei bleibt auf deinem PC.`, "ok");
    } catch (err) {
      hinweis(err instanceof Error ? err.message : "Die Aufnahme lässt sich nicht abspielen.", "fehler");
    }
  });
  beiKontoWechsel(async () => {
    persoenlichkeit = angemeldet() ? await persoenlichkeitLaden().catch(() => null) : null;
    stimmenFuellen();
    $("fHinweis").textContent = angemeldet()
      ? `Dein KI-Renningenieur ${persoenlichkeit?.name ?? ""} formuliert die Ansagen in seinem Stil.`.replace("  ", " ")
      : "Angemeldet formuliert dein KI-Renningenieur die Ansagen in seinem Stil (einstellbar unter Renningenieur, ganz unten).";
  });
}

// KI-Nachbesprechung (Bericht): nur Fakten aus dem Bericht, Namen der Gegner aus der Startliste
function berichtLage(): Record<string, unknown> {
  const b = berichtErstellen(sitzungsRunden(), beobachter, laenge() ?? 4000, sitzung?.fahrer ?? []);
  const alleKurven = b.kurven.map((k) => k.kurve);
  return {
    sitzung: sitzung?.sitzungsart ?? (demo.laeuft ? "Demo" : null),
    strecke: sitzung?.strecke ?? null,
    fahrzeug: sitzung?.fahrzeug ?? null,
    runden: b.runden,
    gueltige_runden: b.gueltig,
    bestzeit_s: runden3(b.beste),
    ideal_s: runden3(b.ideal),
    schnitt_s: runden3(b.schnitt),
    streuung_s: runden3(b.konstanz),
    start_platz: b.startPlatz,
    end_platz: b.endPlatz,
    sprit_pro_runde_l: runden3(b.sprit),
    boxenstopps: b.stopps,
    // Kurven in Fahrtrichtung (Kurve 1 zuerst); „rang“ = wo am meisten Zeit liegt (Fund 28.11.: KI las die nach Verlust
    // sortierte Liste als Reihenfolge – „nach Kurve 6 folgt Kurve 5“)
    // Nummern wie überall in der App; vorher zählte die KI hier nur die Bremszonen (Fund 25.12.: „Kurve 12“ bei „8 Kurven“)
    kurven_anzahl: offizielleKurven.length || alleKurven.length,
    kurven_zaehlung: zaehlungGeprueft(sitzung?.strecke, laenge()) ? "wie auf dem offiziellen Streckenplan" : "Kurve 1 ist die erste Kurve nach Start/Ziel, dann in Fahrtrichtung weiter; kann von der offiziellen Nummerierung abweichen",
    zeitverlust_kurven: b.kurven.filter((k) => k.runden > 0 && k.schnitt > 0.005).slice(0, 6)
      .map((k, i) => ({ kurve: kurveText(k.kurve), rang: i + 1, bei_m: Math.round((k.kurve.scheitel / RASTER) * (laenge() ?? 4000)), schnitt_verlust_s: runden3(k.schnitt), tipp: k.tipp || null }))
      .sort((x, y) => x.bei_m - y.bei_m),
    zweikaempfe: b.kaempfe.slice(0, 8).map((k) => ({
      gegner: k.name, runden: k.dauerRunden, knappster_abstand_s: runden3(k.minAbstand),
      ueberholungen: k.ueberholungen.slice(0, 4).map((u) => ({ ich_vorbei: u.ichVorbei, wo: stelleText(Math.round(u.anteil * RASTER), alleKurven) })),
    })),
    // Rennanalyse: Verkehr gegenüber freier Fahrt (verkehr.ts) – Platz nur, wo er sich geändert hat
    verkehr: b.verkehr.frei + b.verkehr.verkehr > 0 || b.verkehr.positionen.length > 1 ? {
      freie_runden: b.verkehr.frei, verkehr_runden: b.verkehr.verkehr,
      frei_tempo_s: runden3(b.verkehr.freiTempo), verkehr_tempo_s: runden3(b.verkehr.verkehrTempo),
      verlust_je_runde_s: runden3(b.verkehr.verlustJeRunde), verlust_gesamt_s: runden3(b.verkehr.verlustGesamt),
      teuerste_kurven: b.verkehr.kurven.slice(0, 3).map((k) => ({ kurve: kurveText(k.kurve), mehr_im_verkehr_s: runden3(k.extra) })),
      platz_nach_runde: b.verkehr.positionen.filter((p, i, a) => i === 0 || i === a.length - 1 || p.platz !== a[i - 1].platz).slice(-30).map((p) => ({ runde: p.nr, platz: p.platz })),
    } : null,
    gegen_schnellsten: gegenSchnellstenLage(),
    vorfaelle: letzteVorfaelle(10),
    ...fahrdatenLage(10, false),
  };
}

function kiTextZeigen(text: string) {
  const ziel = $("bKiText");
  ziel.replaceChildren(...text.split(/\n{2,}/).map((a) => neu("p", "", a.trim())).filter((p) => p.textContent));
  ziel.hidden = false;
}

// Nachbesprechung (Wunsch 25.11.): kommt nach der Sitzung VON SELBST – im Chat und im Bericht. Danach kann man
// Rückfragen zum Rennen stellen; das Wichtigste merkt sich der Renningenieur fürs nächste Mal (SQL 054).
let phase: "rennen" | "nachbesprechung" = "rennen";
let nachbesprechungLaeuft = false;

function phaseSetzen(p: typeof phase) {
  phase = p;
  $("cSchnellRennen").hidden = p !== "rennen";
  $("cSchnellDanach").hidden = p !== "nachbesprechung";
}

/** Zielflagge (Fund 29.11.: bei der karierten Flagge kam nichts): sofort ein Satz am Funk mit Plätzen und
 *  iRating-Schätzung, die Nachbesprechung folgt nach der Auslaufrunde */
let zielGesagt = false;
let zielFlaggeGesehen = false;
/** letzte Restzeit über null in diesem Rennen – so ist zu erkennen, dass die Zeit wirklich abgelaufen ist (boxenfunk.ts: restBisZiel) */
let restzeitZuletzt: number | null = null;
function zielSatz(en: boolean): string | null {
  const start = beobachter.startPlatz;
  const ende = platzJetzt() ?? beobachter.platz;
  if (ende == null) return null;
  const l = iratingLage(sitzung?.fahrer ?? [], letztesFeld?.ich ?? null);
  const inKlasse = klassenPlatzJetzt() ?? ende;
  const plus = l.ich?.irating ? aenderung(l.ich.irating, l.klasse.map((x) => x.irating as number), Math.min(inKlasse, l.klasse.length || inKlasse)) : null;
  // Fund 29.11. (Oschersleben): Ohne Sprit vor dem Ziel stehen geblieben – dann nicht „sauber nach Hause gefahren“
  const p = zaehler.jetzt, leer = p?.sprit != null && p.sprit < 0.1;
  return zielText({
    start, ende, irating: plus != null ? aenderungSatz(plus, en) : "",
    liegengeblieben: p != null && !p.inBox && (leer || (p.tempo ?? 0) < 1) ? (leer ? "ohne Sprit" : "ja") : null,
  }, en);
}
function zielflagge() {
  if (zielGesagt) return;
  zielGesagt = true;
  const satz = zielSatz(ansageSprache() !== "de");
  if (satz) chat?.melden(satz, "nachbesprechung", true);
  const platz = platzJetzt();
  if (!demo.laeuft && !ausWiedergabe && platz && sitzung?.strecke && sitzung.fahrzeug) {
    const lage = iratingLage(sitzung.fahrer ?? [], letztesFeld?.ich ?? null), x = meineX(), minuten = sitzungsRunden().reduce((s, r) => s + r.zeit, 0) / 60;
    const besteRennrunde = sitzungsRunden().filter((r) => r.gueltig).reduce((s, r) => Math.min(s, r.zeit), Infinity);
    fortschritt.rennen({ d: Date.now(), strecke: sitzung.strecke, auto: sitzung.fahrzeug, platz: klassenPlatzJetzt() ?? platz, start: (mehrereKlassen(sitzung.fahrer ?? []) ? beobachter.startKlasse : beobachter.startPlatz) ?? null, feld: lage.klasse.length || null,
      ...(x != null ? { x } : {}), ...(lage.sof ? { sof: lage.sof } : {}), ...(lage.ich?.irating ? { irating: lage.ich.irating } : {}), ...(minuten >= 1 ? { minuten: Math.round(minuten) } : {}),
      ...(Number.isFinite(besteRennrunde) && ichBinSchnellster(besteRennrunde, letztesFeld, sitzung.fahrer ?? [], true) ? { schnellste: true as const } : {}) });
  }
  // Nachbesprechung nach der Auslaufrunde (oder spätestens, wenn du die Sitzung verlässt)
  window.setTimeout(() => void nachbesprechung(true), 25_000);
}

async function nachbesprechung(automatisch: boolean) {
  const status = $("bKiStatus"), runden = sitzungsRunden();
  // mindestens eine vollständige Runde (auch ungültige zählen – im Rennen sind wegen X oft viele ungültig)
  if (!runden.some((r) => r.gueltig || (r.punkte.length > 10 && !r.inBox))) {
    if (!automatisch) status.textContent = "Für eine Nachbesprechung brauche ich mindestens eine ganze Runde.";
    return;
  }
  if (nachbesprechungLaeuft || (automatisch && phase === "nachbesprechung")) return;
  // Von selbst nur, wenn gewünscht (Wunsch 29.11.: im Training nicht nach jeder kurzen Sitzung – kostet KI) und ab 5 ganzen Runden
  if (automatisch) {
    const modus = nachbesprechungModus();
    const rennen = istRennen(sitzung?.sitzungsart ?? (demo.laeuft ? "Rennen" : null));
    const ganze = runden.filter((r) => r.punkte.length > 10 && !r.inBox).length;
    if (modus === "nie" || (modus === "rennen" && !rennen) || ganze < NACHBESPRECHUNG_AB_RUNDEN) return;
  }
  nachbesprechungLaeuft = true;
  phaseSetzen("nachbesprechung");
  if (automatisch) {
    reiterZeigen("chat");
    hinweis("Sitzung vorbei – dein Renningenieur bespricht sie jetzt mit dir.", "ok");
    // Abschluss am Funk, falls die Zielflagge nicht schon angesagt wurde (z. B. Training verlassen)
    if (!zielGesagt && istRennen(sitzung?.sitzungsart ?? (demo.laeuft ? "Rennen" : null))) {
      zielGesagt = true;
      const satz = zielSatz(ansageSprache() !== "de");
      if (satz) chat?.melden(satz, "nachbesprechung", true);
    }
  }
  const b = berichtErstellen(runden, beobachter, laenge() ?? 4000, sitzung?.fahrer ?? []);
  // am Funk das Wichtigste, der ganze Bericht steht im Reiter „Bericht“ (Fund 22.12.: zwölf Sätze am Stück)
  // im Pole-Abo mit dem gemessenen Grund statt des allgemeinen Tipps
  const top = b.kurven.find((k) => k.schnitt > 0.03), stelle = top?.kurve.scheitel ?? -1, tipp = top?.tipp ?? "";
  const g = top && pole() ? gruendeHier(10)?.gruende.find((x) => stelle >= x.kurve.start && stelle <= x.kurve.ende) : null, grund = g ? grundSatz(g) : null;
  const vorlage = b.kurz.map((s) => (grund && s.startsWith("Im Schnitt lässt du") ? `${tipp ? s.replace(tipp, "").trim() : s} ${grund}` : s)).join(" ");
  try {
    if (angemeldet() && !ausWiedergabe && kiVerfuegbar("nachbesprechung")) {
      status.textContent = "Dein Renningenieur schaut sich die Sitzung an …";
      chat?.melden(pruefSatz(persoenlichkeit?.art ?? "kumpel"), "pruefen");
      const e = await kiFragen("nachbesprechung", kiLage({ ...berichtLage(), phase: "nachbesprechung" }));
      if ("text" in e) {
        status.textContent = "";
        kiTextZeigen(e.text);
        chat?.melden(e.text, "nachbesprechung");
        if (e.merken?.length) {
          const n = await merkenSpeichern(e.merken);
          if (n) hinweis(`Dein Renningenieur hat sich ${n === 1 ? "einen Punkt" : `${n} Punkte`} für das nächste Mal gemerkt.`, "ok");
          // ab 10 eigenen Einträgen verdichtet er sein Gedächtnis (still; die Datenbank entscheidet, ob es nötig ist)
          void gedaechtnisVerdichten().then((v) => { if (v) hinweis(`Dein Renningenieur hat sein Gedächtnis aufgeräumt: ${v} Punkte zusammengefasst.`, "ok"); });
        }
        return;
      }
      status.textContent = e.grund === "einrichtung" ? "Der KI-Renningenieur wird gerade eingerichtet – bis dahin die Kurzfassung." : e.fehler;
    } else if (kontoOffline()) {
      status.textContent = "Gerade keine Verbindung zur GSRA – hier die Kurzfassung. Über „Mit KI besprechen“ geht es ausführlich, sobald sie wieder steht.";
    } else if (!angemeldet()) {
      status.textContent = "Angemeldet bespricht dein KI-Renningenieur die Sitzung ausführlich mit dir.";
    }
    chat?.melden(vorlage, "nachbesprechung");
  } finally {
    nachbesprechungLaeuft = false;
  }
}

function berichtKiEinrichten() {
  $("bKiKnopf").addEventListener("click", () => void nachbesprechung(false));
  $("cNachbesprechung").addEventListener("click", () => void nachbesprechung(false));
  $("bVorlesen").addEventListener("click", () => {
    const ki = $("bKiText");
    const text = !ki.hidden && ki.textContent ? Array.from(ki.children, (p) => p.textContent).join(" ") : Array.from($("bSaetze").children, (li) => li.textContent).join(" ");
    void vorlesen(text);
  });
}

// ---------------------------------------------------------------- Sprit sparen (Lift & Coast)
let letzterBefund: Befund | null = null;
const spar = {
  aktiv: false,
  ziel: 0.05,
  startNr: 0,
  basis: null as SparBasis | null,
  punkte: [] as Bremspunkt[],
  runden: [] as SparAuswertung[],
};

/** „vor Kurve 3“ – Kurve nach dem Bremspunkt (Nummern wie in der App) */
function sparStelle(b: Bremspunkt): string {
  const beste = zaehler.beste;
  const L = laenge() ?? 4000;
  if (beste && beste.punkte.length > 10) {
    const i = b.a * RASTER;
    const k = kurvenFinden(spur(beste), L).find((x) => x.ende >= i);
    if (k) return `vor ${kurveText(k)}`;
  }
  return `bei ${meterText(b.meter)}`;
}

function sparStarten(): string | null {
  const L = laenge() ?? 4000;
  const basis = sparBasis(zaehler.runden, L);
  const beste = zaehler.beste;
  spar.ziel = Number($<HTMLSelectElement>("spZiel").value) || 0.05;
  if (!basis || !beste) {
    $("spStatus").textContent = "Fahr zuerst eine normale, saubere Runde – dann kenne ich deinen Verbrauch und sage dir, wo du sparen kannst.";
    return "Fahr erst eine normale, saubere Runde – dann kenne ich deinen Verbrauch und zeige dir, wo du früher vom Gas gehst.";
  }
  // Bewertet wird erst die nächste volle Runde (die laufende hat ohne Sparen begonnen)
  const startNr = zaehler.laufend?.nr ?? zaehler.runden.at(-1)?.nr ?? 0;
  Object.assign(spar, { aktiv: true, basis, startNr, punkte: bremspunkte(beste, L, 3), runden: [] });
  if (demo.laeuft) demo.fahrt.sparen = true;
  sparZeigen();
  const ziel = `${Math.round(spar.ziel * 100)} %`;
  const erste = spar.punkte.length ? spar.punkte.reduce((m, x) => (x.tempoKmh > m.tempoKmh ? x : m)) : null;
  return `Spar-Modus an: Ziel ${ziel} weniger als deine ${zahl(basis.verbrauch, 2)} l pro Runde.` +
    (erste ? ` Fang ${sparStelle(erste)} an – etwa ${wegText(erste.liftM)} vor dem Bremspunkt vom Gas und rollen lassen.` : "");
}

function sparBeenden() {
  spar.aktiv = false;
  demo.fahrt.sparen = false;
  sparZeigen();
}

/** Nach einer Runde im Spar-Modus: Bewertung als Funkspruch (null = Spar-Modus aus) */
function sparRunde(r: Runde): string | null {
  if (!spar.aktiv || !spar.basis || r.nr <= spar.startNr) return null;
  const L = laenge() ?? 4000;
  const a = sparAuswerten(r, spar.basis, spar.ziel, L);
  if (!a) return null;
  spar.runden.push(a);
  if (aktiverReiter === "sprit") sparZeigen();
  return sparText(a, sparTipp(r, spar.punkte, L), sparStelle);
}

function sparLage(): Record<string, unknown> | null {
  if (!spar.aktiv || !spar.basis) return null;
  const a = spar.runden.at(-1);
  return {
    ziel_prozent: Math.round(spar.ziel * 100),
    basis_verbrauch_l: runden3(spar.basis.verbrauch),
    letzte_ersparnis_prozent: a ? Math.round(a.ersparnis * 1000) / 10 : null,
    letzter_zeitverlust_s: a?.zeitVerlust != null ? runden3(a.zeitVerlust) : null,
    ausrollen_m: a ? Math.round(a.rollM) : null,
    ziel_erreicht: a?.erreicht ?? null,
    frueher_vom_gas: spar.punkte.map((b) => ({ wo: sparStelle(b), tempo_kmh: b.tempoKmh, meter_vor_bremspunkt: b.liftM })),
  };
}

function sparZeigen() {
  const knopf = $<HTMLButtonElement>("spKnopf");
  knopf.textContent = spar.aktiv ? "Spar-Modus beenden" : "Spar-Modus starten";
  const tipps = $("spTipps");
  tipps.hidden = !spar.aktiv || !spar.punkte.length;
  if (spar.aktiv && spar.basis) {
    $("spStatus").textContent = `Ziel: ${Math.round(spar.ziel * 100)} % weniger als ${zahl(spar.basis.verbrauch, 2)} l pro Runde (Basis aus ${spar.basis.runden} ${spar.basis.runden === 1 ? "Runde" : "Runden"}).`;
    const ul = neu("ul");
    for (const b of spar.punkte) ul.append(neu("li", "", `${sparStelle(b)} (${tempoText(b.tempoKmh)}): etwa ${wegText(b.liftM)} vor dem Bremspunkt vom Gas, rollen lassen`));
    tipps.replaceChildren(neu("strong", "", "Hier lohnt sich Lift & Coast am meisten:"), ul);
  }
  const tabelle = $("spTabelle");
  tabelle.hidden = !spar.runden.length;
  $("spZeilen").replaceChildren(...spar.runden.slice(-8).reverse().map((a) => {
    const tr = neu("tr");
    tr.append(
      neu("td", "", String(a.runde)),
      neu("td", "", liter(a.verbrauch, 2)),
      neu("td", a.erreicht ? "gut" : "warn", `${a.ersparnis >= 0 ? "−" : "+"}${zahl(Math.abs(a.ersparnis) * 100, 1)} %`),
      neu("td", "", a.zeitVerlust == null ? "–" : `${a.zeitVerlust >= 0 ? "+" : "−"}${zahl(Math.abs(a.zeitVerlust), 2)} s`),
      neu("td", "", wegText(a.rollM)),
    );
    return tr;
  }));
}

$("spKnopf").addEventListener("click", () => {
  if (spar.aktiv) sparBeenden();
  else {
    const satz = sparStarten();
    if (satz && spar.aktiv && funkE.vorlesen) void vorlesen(satz);
  }
});

// ---------------------------------------------------------------- Chat mit dem Renningenieur
type Nachbar = {
  idx: number; name: string; nummer: string; abstand_s: number | null;
  irating: number | null; lizenz: string | null; vorfaelle: number | null; strafe: Strafe;
} | null;

// Abstände der letzten Runde je Auto – daraus die Tendenz („holt 0,3 pro Runde“)
let letzteAbstaende = new Map<number, number>();
/** Wer zuletzt mit Namen genannt wurde und vor wie vielen Runden – nach fünf Runden kommt der Name wieder */
const genannt: Record<"vor" | "hinter", { idx: number; runden: number } | null> = { vor: null, hinter: null };
const NAME_ALLE = 5;
let abstandMitKurve = false; // wechselt die Rechenart, ist der Unterschied zur Vorrunde keine echte Tendenz
function gegnerMitTrend(): { vor: Gegner | null; hinter: Gegner | null } {
  const { vor, hinter } = nachbarn();
  if (mitZeitkurve() !== abstandMitKurve) {
    abstandMitKurve = mitZeitkurve();
    letzteAbstaende.clear();
  }
  const neu = new Map<number, number>();
  const mach = (n: Nachbar, seite: "vor" | "hinter"): Gegner | null => {
    if (!n || n.abstand_s == null) return null;
    const vorher = letzteAbstaende.get(n.idx);
    neu.set(n.idx, n.abstand_s);
    const trend = vorher != null ? Math.round((n.abstand_s - vorher) * 100) / 100 : null;
    // angesagt wird nur, wer nah genug ist (vorlagen.ts) – erst dann gilt der Name als genannt
    const g = genannt[seite], bekannt = g?.idx === n.idx && g.runden < NAME_ALLE;
    const wirdGesagt = seite === "vor" ? n.abstand_s <= NAH_VOR : n.abstand_s <= NAH_HINTER && (trend == null || trend <= 0.05);
    if (bekannt) g!.runden++;
    else genannt[seite] = wirdGesagt ? { idx: n.idx, runden: 1 } : null;
    return { name: n.name, nummer: n.nummer, abstand: n.abstand_s, trend, bekannt };
  };
  const ergebnis = { vor: mach(vor, "vor"), hinter: mach(hinter, "hinter") };
  letzteAbstaende = neu;
  return ergebnis;
}
function nachbarn(): { vor: Nachbar; hinter: Nachbar } {
  const f = letztesFeld;
  const fahrer = sitzung?.fahrer ?? [];
  if (!f || f.ich == null) return { vor: null, hinter: null };
  const meinPlatz = f.platz[f.ich];
  if (meinPlatz == null || meinPlatz <= 0) return { vor: null, hinter: null };
  const fortschritt = (i: number) => (f.runde[i] ?? 0) + Math.max(0, f.anteil[i] ?? 0);
  const auto = (i: number | null): Nachbar => {
    if (i == null || i < 0) return null;
    const info = fahrer.find((x) => x.idx === i);
    const pi = fortschritt(i), pm = fortschritt(f.ich!);
    const abstand = Math.max(0, mitZeitkurve() ? sekundenZwischen(Math.min(pi, pm), Math.max(pi, pm)) : feldZeit(f, pi < pm ? i : f.ich!, pi < pm ? f.ich! : i, typischeRundenzeit()));
    return {
      idx: i, name: info?.name ?? `Auto ${i}`, nummer: info?.nummer ?? "", abstand_s: Number.isFinite(abstand) ? Math.round(abstand * 10) / 10 : null,
      irating: info?.irating ?? null, lizenz: info?.lizenz || null, vorfaelle: info?.vorfaelle ?? null, strafe: strafeAus(f.flaggen?.[i]),
    };
  };
  // Im Rennen live (Fund 27.11.: der offizielle Platz von iRacing gilt erst ab der Ziellinie), sonst offiziell
  if (istRennen(sitzung?.sitzungsart ?? (demo.laeuft ? "Rennen" : null))) {
    const live = liveNachbarn(f);
    if (live.vor != null || live.hinter != null) return { vor: auto(live.vor), hinter: auto(live.hinter) };
  }
  const finden = (platz: number) => auto(f.platz.findIndex((p) => p === platz));
  return { vor: meinPlatz > 1 ? finden(meinPlatz - 1) : null, hinter: finden(meinPlatz + 1) };
}

/** Unter-/Übersteuern für den Renningenieur (Wunsch 06.12.: „dass das vom Renningenieur auch genutzt wird“): die letzte
 *  saubere Runde dieser Sitzung gegen die Coaching-Referenz bzw. die Bestzeit; ohne Runden hier der gewählte Vergleich.
 *  Einmal je Rundenpaar gerechnet. */
let verhaltenLetzte: { du: Runde; ref: Runde; f: Lenkverhalten } | null = null;
function fahrverhaltenLetzte(): Lenkverhalten | null {
  const L = laenge();
  const g = zaehler.runden.filter((r) => r.gueltig && !r.inBox && r.punkte.length > 50);
  const du = g.at(-1);
  if (!L || !du) {
    const { ref, x } = auswahl;
    if (!ref || !x || ref === x) return null;
    return verhaltenFuer(x, vergleichen(spurFein(ref), spurFein(x), vLaenge()).kurven, ref);
  }
  const ref = coachStand?.ref && coachStand.ref !== du && gruppe(du) === jetztGruppe() ? coachStand.ref : schnellsteBei(g, gruppe(du)) ?? du;
  if (verhaltenLetzte?.du === du && verhaltenLetzte.ref === ref) return verhaltenLetzte.f;
  const f = lenkverhaltenErkennen(du.punkte, kurvenFinden(spur(ref), L), RASTER, ref !== du ? ref.punkte : undefined, lenkModellFuer(du), lenkModellFuer(ref));
  verhaltenLetzte = { du, ref, f };
  return f;
}
const fahrverhaltenFuerKi = () => {
  const f = fahrverhaltenLetzte();
  return f?.kalibriert ? f.kurven.slice(0, 4).map(verhaltenFuerKi) : null;
};

// Was die eigenen Runden über Haftung, Fahrwerk und Reifen verraten (Wunsch 24.12.: „dass er die auf jeden Fall erhält und … direkt
// in seinen Plan mit integrieren kann. Oder auch in seinen Ansagen“). Gerechnet in ursachen.ts, haftung.ts, fahrwerk.ts, reifen-stint.ts.
/** Eine Runde gegen die Referenz, fertig verglichen: Kräfte und Fahrverhalten dazu */
const paarFuer = (ref: Runde, r: Runde, v: Vergleich): Paar => ({ alle: v.alle, haftung: haftungFuer(ref, r), verhalten: verhaltenFuer(r, v.kurven, ref).kurven });
type Gruende = { ref: Runde; runden: Runde[]; gespeichert: boolean; L: number; kurven: Kurve[]; paare: Paar[]; gruende: KurvenGrund[] };
let gruendeStand: { letzte: Runde; anzahl: number; n: number; g: Gruende | null } | null = null;
/** Die letzten gültigen Runden dieser Sitzung gegen die schnellste davon, alle bei der Nässe der letzten Runde. Gibt es nur eine, gegen die
 *  schnellste gespeicherte, falls die schneller ist. null = nichts zu vergleichen. Je Runde einmal gerechnet */
function gruendeHier(anzahl: number): Gruende | null {
  const L = laenge(), gut = zaehler.runden.filter((r) => r.gueltig && !r.inBox && r.punkte.length > 200), letzte = gut.at(-1), alt = gespeicherteHier();
  if (!L || !letzte) return null;
  if (gruendeStand?.letzte === letzte && gruendeStand.anzahl === anzahl && gruendeStand.n === alt.length) return gruendeStand.g;
  const g = gruppe(letzte), hier = gut.filter((r) => gruppe(r) === g), eigene = schnellsteBei(hier, g) ?? letzte;
  const vorher = hier.length < 2 ? schnellsteBei(alt.filter((r) => r.punkte.length > 200), g) : null, gespeichert = vorher != null && vorher.zeit < eigene.zeit;
  const ref = gespeichert ? vorher : eigene, runden = ernsthaft([ref, ...hier]).filter((r) => r !== ref).slice(-anzahl);
  const v = runden.map((r) => vergleichen(spur(ref), spur(r), L)), paare = runden.map((r, i) => paarFuer(ref, r, v[i]));
  const aus = runden.length ? { ref, runden, gespeichert, L, kurven: v[0].kurven, paare, gruende: gruendeJeKurve(v[0].kurven, paare) } : null;
  gruendeStand = { letzte, anzahl, n: alt.length, g: aus };
  return aus;
}

// Setup-Vorschläge (Wunsch 24.12.): Regeln in setup-rat.ts, hier kommen die Messwerte dazu
/** Setup, mit dem eine eigene Runde gefahren wurde; null = unbekannt oder nicht von dir */
function setupVon(r: Runde): Setup | null {
  if (herkunft(r) || r === optimal?.runde) return null;
  const a = archiv.info.get(r), d = Date.parse(a?.datum ?? rundenDatum.get(r) ?? "");
  const e = Number.isFinite(d) ? setups.derRunde({ strecke: a?.strecke ?? sitzung?.strecke ?? null, auto: autoDerRunde(r) }, { d, zeit: r.zeit }) : null;
  return e ?? (zaehler.runden.includes(r) && istApp && !demo.laeuft && !ausWiedergabe ? setups.jetzt() : null);
}
type SetupVorschlag = { raete: SetupRat[]; runden: number };
let setupRatStand: { schluessel: string; v: SetupVorschlag } | null = null;
/** Vorschläge zu einem Setup aus den Runden, die damit bei dieser Fahrbahn gefahren wurden. Gezählt wird nur, was auch die schnellste davon zeigt */
function setupVorschlaege(setup: Setup, alle: readonly Runde[], g: Fahrbahn, L: number): SetupVorschlag {
  const id = setupKennung(setup), gleich = new Set<string>(), wann = (r: Runde) => Date.parse(archiv.info.get(r)?.datum ?? rundenDatum.get(r) ?? "") || 0;
  const runden = ernsthaft(alle.filter((r) => {
    const k = `${r.zeit}:${r.punkte.length}`, s = r.gueltig && !r.inBox && !r.ausBox && r.punkte.length > 200 && gruppe(r) === g && !gleich.has(k) ? setupVon(r) : null;
    if (!s || setupKennung(s) !== id) return false;
    gleich.add(k);
    return true;
  }));
  if (runden.length < MIN_RUNDEN) return { raete: [], runden: runden.length };
  const ref = runden.reduce((b, r) => (r.zeit < b.zeit ? r : b)), auto = autoDerRunde(ref), strecke = archiv.info.get(ref)?.strecke ?? sitzung?.strecke ?? null;
  const jetzt = setups.jetzt(), balance = jetzt && setupKennung(jetzt) === id ? letztesFeld?.zustand?.bremsbalance ?? null : null;
  const reifen = strecke && auto ? reifenStint.reifenZu(strecke, auto, runden.map(wann).filter((d) => d > 0)) : null;
  const schluessel = [id, g, balance, reifen?.raeder.map((r) => r.zonen?.map(Math.round)).join(), ...runden.map((r) => `${r.zeit}:${r.fahrwerk ? 1 : 0}`)].join("|");
  if (setupRatStand?.schluessel === schluessel) return setupRatStand.v;
  const sref = spur(ref), neueste = runden.filter((r) => r !== ref).sort((a, b) => wann(b) - wann(a)).slice(0, 10), v = neueste.map((r) => vergleichen(sref, spur(r), L));
  const gruende = gruendeJeKurve(v[0].kurven, neueste.map((r, i) => paarFuer(ref, r, v[i])));
  const raete = setupRat({
    werte: setup.werte, belege: belege(gruende, (x) => kurveText(x.kurve), (x) => sref.v[x.kurve.scheitel] * 3.6), nass: g !== "trocken", reifen, bremsbalance: balance,
    fahrwerk: [ref, ...neueste].flatMap((r) => (r.fahrwerk ? [fahrwerkWerte(r.fahrwerk, spur(r))] : [])),
    ort: (a) => ortText(a, v[0].kurven, L, false) ?? `bei ${meterText(a * L)}`,
  });
  setupRatStand = { schluessel, v: { raete, runden: runden.length } };
  return setupRatStand.v;
}
/** Setup und Vorschläge für die Strecke, auf der du gerade fährst (auch kurz danach, wenn iRacing schon zu ist) */
function setupHier(): { setup: Setup; v: SetupVorschlag; wo: { strecke: string | null; auto: string | null } } | null {
  const letzte = zaehler.runden.at(-1), setup = demo.laeuft || ausWiedergabe || !simHat("setup") ? null : setups.jetzt() ?? (letzte ? setupVon(letzte) : null), L = laenge();
  if (!setup) return null;
  return { setup, v: L ? setupVorschlaege(setup, [...gespeicherteHier(), ...zaehler.runden], jetztGruppe(), L) : { raete: [], runden: 0 }, wo: { strecke: sitzung?.strecke ?? null, auto: sitzung?.fahrzeug ?? null } };
}
/** Felder „setup“, „setup_vorschlaege“ und „setup_tagebuch“ (Pole-Abo) */
function setupLage(mitWerten: boolean): Record<string, unknown> {
  const s = setupHier();
  if (!s) return {};
  return {
    setup: mitWerten ? setupFuerKi(s.setup) : null,
    setup_vorschlaege: s.v.raete.length ? ratFuerKi(s.v.raete) : s.v.runden < MIN_RUNDEN ? `Mit diesem Setup gibt es erst ${s.v.runden} von ${MIN_RUNDEN} nötigen gültigen Runden, vorher rät die App nichts.` : "Kein Messwert zeigt klar aufs Auto: Setup so lassen, die Zeit liegt eher am Fahren.",
    setup_tagebuch: tagebuchFuerKi(setups.kapitel(s.wo, jetztGruppe())),
  };
}
/** „Was soll ich am Setup ändern?“, „Welches Setup fahre ich?“, „Hat die Änderung geholfen?“ – ohne KI */
function setupFragenAntwort(frage: string, code: string): string | null {
  const f = setupFrage(frage), s = setupHier();
  if (!f || code !== "de") return null;
  if (f === "welches") return setupSatz(s?.setup ?? null);
  // ohne Setup-Werte rät der Renningenieur aus dem Fahrverhalten (KI), statt nur abzulehnen
  if (!s && !simHat("setup")) return f === "rat" && pole() ? null : setupSatz(null);
  if (!s) return "Dein Setup sehe ich gerade nicht. Steig in iRacing ins Auto, oder öffne im Vergleich den Reiter Setup: Dort steht, was ich zu deinen gespeicherten Runden herausgefunden habe.";
  if (!pole()) return "Setup-Vorschläge aus deinen Messwerten und das Setup-Tagebuch gehören zum Pole-Abo.";
  return f === "wirkung" ? wirkungAntwort(setups.kapitel(s.wo, jetztGruppe())) : ratGesprochen(s.v.raete, s.v.runden);
}

/** Felder „ursachen“, „fahrwerk“, „reifen_stint“, „uebungsplan“ und die zum Setup (Pole-Abo) */
function fahrdatenLage(anzahl: number, setupWerte = true): Record<string, unknown> {
  if (!pole()) return { nur_mit_pole_abo: "gemessene Ursachen je Kurve, genutzte Haftung, Fahrwerk, Reifen über den Stint, Setup-Vorschläge, Übungsplan" };
  const g = gruendeHier(anzahl), letzte = g?.runden.at(-1), fw = g && letzte ? fahrwerkFuer(g.ref, letzte, g.kurven, g.L) : null, stint = reifenStint.jetzt();
  return {
    ursachen: g ? {
      verglichen: `${g.runden.length === 1 ? "eine gültige Runde" : `die ${g.runden.length} neuesten gültigen Runden`} gegen die schnellste ${g.gespeichert ? "gespeicherte" : "dieser Sitzung"} (${zeitText(g.ref.zeit)}${gruppe(g.ref) === "trocken" ? "" : `, ${gruppe(g.ref)}`})`,
      genutzte_haftung_prozent: haftungsSchnitt(g.kurven, g.paare), kurven: gruendeFuerKi(g.gruende),
    } : null,
    fahrwerk: fw?.duWerte ? fahrwerkFuerKi(fw.duWerte, fw.refWerte, fw.saetze, fw.worte) : null,
    reifen_stint: stint ? stintFuerKi(stint) : null,
    uebungsplan: uebungsplanFuerKi(),
    ...setupLage(setupWerte),
  };
}

// Übungsplan für die Strecke, auf der du gerade fährst: derselbe wie im Reiter „Vergleich“. Fehlt er noch, entsteht er hier – der
// Renningenieur hat dann ab drei gültigen Runden einen Plan für dich, auch wenn du den Vergleich nie öffnest.
const planSchluessel = (strecke: string, fahrzeug: string | null, g: Fahrbahn) => `${strecke}|${fahrzeug ?? ""}${g === "trocken" ? "" : `|${g}`}`;
const alsTraining = (r: Runde, datum: string | undefined): TrainingsRunde => ({ punkte: r.punkte, zeit: r.zeit, gueltig: r.gueltig, linie: r.linie, datum, vorfaelle: r.vorfaelle });
/** Gemessene Gründe je Kurve und die Kurve, in der es immer wieder Vorfallpunkte gibt. tr = dieselben Runden in derselben Reihenfolge */
function planDazu(runden: Runde[], tr: TrainingsRunde[], kurven: Kurve[], L: number): { gruende?: KurvenGrund[]; unsauber?: Unsauber | null } {
  if (!pole() || !kurven.length) return {};
  const wann = (r: Runde) => Date.parse(tr[runden.indexOf(r)]?.datum ?? "") || 0, gut = runden.filter((r) => r.gueltig && r.punkte.length > 200);
  if (!gut.length) return {};
  const ref = gut.reduce((b, r) => (r.zeit < b.zeit ? r : b)), neueste = ernsthaft(gut).filter((r) => r !== ref).sort((a, b) => wann(b) - wann(a)).slice(0, 10);
  const v = neueste.map((r) => vergleichen(spur(ref), spur(r), L));
  return {
    gruende: v.length ? gruendeJeKurve(v[0].kurven, neueste.map((r, i) => paarFuer(ref, r, v[i]))) : [],
    unsauber: unsaubereKurve(tr, kurven, L, (t, w) => {
      const r = runden[tr.indexOf(t)];
      return r && r.punkte.length >= 200 ? vorfallGrund(ursacheFinden(r, w, { laengeM: L, beste: ref === r ? null : ref.punkte, modell: lenkModellFuer(r) })) : null;
    }),
  };
}
let planGerechnet: { zeichen: string; stand: Fortschritt[] } | null = null;
function planHier(): Fortschritt[] | null {
  const { strecke, fahrzeug } = coachOrt(), L = laenge();
  if (!strecke || !L || !pole()) return null;
  const g = jetztGruppe(), gleich = new Set<string>();
  const runden = [...(coachArchiv?.schluessel === coachSchluessel() ? [...coachArchiv.runden, ...coachArchiv.ungueltig] : []), ...zaehler.runden].filter((r) => {
    const k = `${r.zeit}:${r.punkte.length}`;
    if (r.punkte.length < 200 || r.inBox || gruppe(r) !== g || gleich.has(k)) return false;
    gleich.add(k);
    return true;
  });
  const schluessel = planSchluessel(strecke, fahrzeug, g);
  let plan = plaeneLesen().get(schluessel) ?? null;
  const inhalt = runden.map((r) => `${r.zeit}${r.gueltig ? "" : "x"}`).join(","), zeichen = () => `${schluessel}|${plan?.erstellt ?? ""}|${inhalt}`;
  if (planGerechnet?.zeichen === zeichen()) return planGerechnet.stand;
  const tr = runden.map((r) => alsTraining(r, rundenDatum.get(r))), echt = !demo.laeuft && !ausWiedergabe, vorher = zeichen();
  if (!plan) {
    const gut = tr.filter((r) => r.gueltig);
    if (gut.length < 3) return null;
    const kurven = kurvenFinden(spur(runden.filter((r) => r.gueltig).reduce((b, r) => (r.zeit < b.zeit ? r : b))), L);
    plan = planErstellen(schluessel, konstanzJeKurve(tr, kurven, L), optimaleRunde(gut, kurven), new Date(), planDazu(runden, tr, kurven, L));
    if (!plan) return null;
    if (echt) planSpeichern(plan);
  }
  const stand = planPruefen(plan, tr);
  planGerechnet = { zeichen: echt ? zeichen() : vorher, stand }; // Demo und Wiedergabe: nichts gespeichert, gilt bis zur nächsten Runde
  return stand;
}
const planTeile = (text: string) => { const [warum, ziel = ""] = text.split(/\s*Ziel: /), kurz = (t: string) => (t.length > 235 ? `${t.slice(0, 230).replace(/\s+\S*$/, "")} …` : t); return { warum: kurz(warum), ziel: kurz(ziel) }; };
const uebungsplanFuerKi = () => planHier()?.map((f) => ({ aufgabe: f.aufgabe.titel, ...planTeile(f.aufgabe.text), stand: f.erledigt ? "geschafft" : `${f.geschafft} von ${f.aufgabe.noetig}` })) ?? null;
/** „Was soll ich üben?“ ohne KI: die offenen Aufgaben, die erste mit Grund und Ziel */
function uebenAntwort(): string | null {
  const plan = planHier(), offen = plan?.filter((f) => !f.erledigt);
  if (!plan || !offen) return pole() ? "Ab drei gültigen Runden mit diesem Auto stelle ich dir drei Aufgaben zusammen." : null;
  if (!offen.length) return "Deine drei Aufgaben hast du alle geschafft. Einen neuen Plan bekommst du im Reiter „Vergleich“.";
  const t = planTeile(offen[0].aufgabe.text);
  return [`Nimm dir zuerst das vor: ${offen[0].aufgabe.titel}. ${t.warum}`, t.ziel ? `Ziel: ${t.ziel}` : null, offen[1] ? `Danach: ${offen[1].aufgabe.titel}.` : null].filter(Boolean).join(" ");
}

/** Vorder- oder Hintermann für die KI: Abstand, Tendenz in Worten, Zeiten und Fahrerdaten */
function nachbarLage(n: Nachbar, vor: boolean): Record<string, unknown> | null {
  if (!n) return null;
  const vorher = mitZeitkurve() === abstandMitKurve ? letzteAbstaende.get(n.idx) : undefined;
  const letzte = letztesFeld?.letzte?.[n.idx], beste = letztesFeld?.beste?.[n.idx];
  return {
    ...gegnerLage({ name: n.name, nummer: n.nummer, abstand: n.abstand_s ?? NaN, trend: null }, vor),
    // seit deiner letzten Zieldurchfahrt
    seit_letzter_linie: vorher != null && n.abstand_s != null && Math.abs(n.abstand_s - vorher) >= 0.1
      ? `Abstand ${n.abstand_s < vorher ? "kleiner" : "größer"} geworden um ${zahl(Math.abs(n.abstand_s - vorher), 1)} s` : null,
    letzte_runde: letzte != null && letzte > 0 ? zeitText(letzte) : null, beste_runde: beste != null && beste > 0 ? zeitText(beste) : null,
    irating: n.irating, lizenz: lizenzText(n.lizenz), vorfallpunkte_x: n.vorfaelle, strafe: n.strafe,
  };
}

/** Alle Fakten für eine Rückfrage – nur Messwerte, keine Vermutungen */
function chatLage(frage = ""): Record<string, unknown> {
  const g = zaehler.runden.filter((r) => r.gueltig);
  const letzte = zaehler.runden.at(-1);
  const v = verbrauchProRunde(zaehler.runden);
  const sprit = zaehler.jetzt?.sprit ?? null;
  const { vor, hinter } = nachbarn();
  const b = g.length >= 2 ? berichtErstellen(zaehler.runden, beobachter, laenge() ?? 4000, sitzung?.fahrer ?? []) : null;
  if (phase === "nachbesprechung") return { anlass: "frage", phase, ...berichtLage(), vergleich: vergleichFuerKi, fahrverhalten: fahrverhaltenFuerKi() };
  return {
    anlass: "frage",
    phase,
    sitzung: sitzung?.sitzungsart ?? (demo.laeuft ? "Demo" : null),
    strecke: sitzung?.strecke ?? null,
    fahrzeug: sitzung?.fahrzeug ?? null,
    aktuelle_runde: zaehler.laufend?.nr ?? null,
    gefahrene_runden: zaehler.runden.length,
    letzte_runde_s: letzte ? runden3(letzte.zeit) : null,
    letzte_runde_text: letzte ? zeitText(letzte.zeit) : null,
    bestzeit_text: zaehler.beste ? zeitText(zaehler.beste.zeit) : null,
    letzte_runde_gueltig: letzte?.gueltig ?? null,
    bestzeit_s: runden3(zaehler.beste?.zeit),
    bestzeit_bei_jetziger_naesse_text: jetztGruppe() === "trocken" ? null : besteFuer() ? zeitText(besteFuer()!.zeit) : "noch keine",
    schnitt_s: runden3(rundenzeitSchnitt(zaehler.runden)),
    sprit_l: runden3(sprit),
    verbrauch_pro_runde_l: runden3(v),
    sprit_reicht_runden: v && sprit != null ? Math.floor((sprit / v) * 10) / 10 : null,
    platz: platzJetzt(),
    klassenplatz: (sitzung?.briefing?.klassen ?? 1) > 1 && letztesFeld?.ich != null ? letztesFeld.klassenplatz?.[letztesFeld.ich] ?? null : null,
    vor_mir: nachbarLage(vor, true),
    hinter_mir: nachbarLage(hinter, false),
    // das ganze Feld: Spitze, die Autos um dich herum und jeder, nach dem gefragt wird
    feld: !simHat("feld") ? null : feldAuszug(letztesFeld, sitzung?.fahrer ?? [], {
      rennen: istRennen(sitzung?.sitzungsart ?? (demo.laeuft ? "Rennen" : null)), rundenzeit: kurvenRunde()?.zeit ?? typischeRundenzeit(),
      zeitBei: ((k) => (k ? (a: number) => zeitBei(k.punkte, a) : null))(kurvenRunde()), frage, zeitText, mischungen: sitzung?.reifenMischungen, strafe: strafeAus,
    }),
    schnellste_runde_im_feld: (() => {
      const s = schnellsteImFeld(letztesFeld, sitzung?.fahrer ?? []), ich = letztesFeld?.ich, meine = meineBesteZeit();
      if (!s || !simHat("feld")) return null;
      const x = (sitzung?.fahrer ?? []).find((y) => y.idx === s.idx);
      return { wer: s.idx === ich ? "du" : x ? `${x.nummer ? `#${x.nummer} ` : ""}${x.name}` : `Auto ${s.idx}`, zeit_text: zeitText(s.zeit), schneller_als_deine_bestzeit_s: s.idx !== ich && meine != null ? runden3(meine - s.zeit) : null };
    })(),
    letzte_runden: zaehler.runden.slice(-6).map((r) => `Runde ${r.nr}: ${zeitText(r.zeit)}${r.gueltig ? "" : ` (zählt nicht: ${[r.grund ?? "ungültig", stellenKurz(stellenFuer(r))].filter(Boolean).join(", ")})`}${nassKlammer(gruppe(r))}`),
    auto_zustand: zustandLage(letztesFeld?.zustand),
    veranstaltung: veranstaltungLage(sitzung),
    letzte_runde_groesster_verlust: letzterBefund ? { stelle: kurvenName(letzterBefund.kurve, laenge() ?? 4000), verlust_s: runden3(letzterBefund.verlust), ursachen: letzterBefund.ursachen.slice(0, 3), tipp: letzterBefund.tipp } : null,
    im_schnitt_verlust: b ? b.kurven.filter((k) => k.runden > 0 && k.schnitt > 0.005).slice(0, 3).map((k, i) => ({ kurve: kurveText(k.kurve), rang: i + 1, bei_m: Math.round((k.kurve.scheitel / RASTER) * (laenge() ?? 4000)), schnitt_verlust_s: runden3(k.schnitt), tipp: k.tipp || null })).sort((x, y) => x.bei_m - y.bei_m) : [],
    zweikaempfe: b ? b.kaempfe.slice(-3).map((k) => ({ gegner: k.name, runden: k.dauerRunden, knappster_abstand_s: runden3(k.minAbstand) })) : [],
    sparen: sparLage(),
    gegen_schnellsten: gegenSchnellstenLage(),
    schaden: schadenLage(),
    ich: meineFahrerLage(),
    boxenstopp: boxenstoppLage(),
    strategie: strategieLageKi(),
    stintplan: stintplanLageJetzt(),
    wetter: ((w) => (w ? { ...w, ...sitzungsWetter.lage() } : null))(wetterLage(zaehler.jetzt, { uhr: simUhr(letztesFeld?.zustand?.uhrzeit), gummi: sitzung?.gummi, vorhersage: letztesFeld?.zustand?.vorhersage, nebel: letztesFeld?.zustand?.nebel, dichte: letztesFeld?.zustand?.luftDichte })),
    vergleich: vergleichFuerKi,
    // Unter-/Übersteuern der letzten Runde je Kurve (Art, Phase, Pedal, Fahrweise oder Setup, kurzer Rat)
    fahrverhalten: fahrverhaltenFuerKi(),
    // warum Zeit liegt, Fahrwerk, Reifen über den Stint, Übungsplan
    ...fahrdatenLage(6),
  };
}

/** Eigene X aus allen Quellen: Telemetrie-Zähler, Fahrerliste, Ergebnisliste, eigene Zählung je Vorfall – der höchste */
function meineX(): number | null {
  const p = zaehler.jetzt;
  const ich = letztesFeld?.ich;
  const info = ich != null ? (sitzung?.fahrer ?? []).find((x) => x.idx === ich) : undefined;
  // iRacings eigene Zähler (live und Sitzungsinfo) gelten. Fund 29.11.: „7x statt 1x“ – die eigene Zählung je Vorfall
  // lief über den Sitzungswechsel weiter und zählt doppelt, wenn iRacing mehrere Vorfälle kurz hintereinander zu einem
  // zusammenfasst. Sie springt nur noch ein, wenn iRacing in dieser Sitzung gar keine X liefert.
  const offiziell = [p?.vorfaelle, info?.vorfaelle, info?.vorfaelleErgebnis].filter((x): x is number => x != null && x >= 0);
  const hoechster = offiziell.length ? Math.max(...offiziell) : null;
  if (hoechster != null && hoechster > 0) return hoechster;
  if (vorfallZaehler.summe > 0) return vorfallZaehler.summe;
  return hoechster;
}
/** Kurzinfo für Detailfragen („Wie viel iRating hat der vor mir?“, „Wie viele X habe ich?“) */
function detailInfo(wer: "vor" | "hinter" | "ich") {
  if (wer === "ich") {
    const ich = letztesFeld?.ich;
    const info = ich != null ? (sitzung?.fahrer ?? []).find((x) => x.idx === ich) : undefined;
    return { name: info?.name ?? "", nummer: info?.nummer ?? "", irating: info?.irating ?? null, lizenz: info?.lizenz || null, vorfaelle: meineX() };
  }
  const n = nachbarn()[wer];
  if (!n) return null;
  const info = (sitzung?.fahrer ?? []).find((x) => x.idx === n.idx);
  return { name: n.name, nummer: n.nummer, irating: n.irating, lizenz: n.lizenz, vorfaelle: n.vorfaelle ?? info?.vorfaelleErgebnis ?? null };
}
/** „Sei leise“ (Wunsch 02.12.): ganz still – kein Rundenfunk, keine Bestzeit, keine Strategie, keine Ansagen; nur
 *  Antworten auf deine eigenen Fragen. Bisher kam „Wichtiges“ weiter, und weil „Sei leise“ selbst gesprochen war, wurde
 *  2 Minuten lang alles vorgelesen. Der Spotter hat seinen eigenen Schalter. */
let stillModus = false;
function ruheUmschalten(still: boolean): string {
  const en = ansageSprache() !== "de";
  if (still) funkStoppen();
  stillModus = still;
  funkE = { ...funkE, vorlesen: !still };
  funkSpeichern(funkE);
  const feld = document.getElementById("fVorlesen") as HTMLInputElement | null;
  if (feld) feld.checked = !still;
  return still ? funkStille(en) : funkWiederAn(en);
}

/** Strategie für die KI (feste Rechnung der App – die KI erklärt sie nur) */
function strategieLageKi(): Record<string, unknown> | null {
  const p = strategiePlan();
  // Box-Pflicht (Strafe, Fleischball, schwerer Schaden) geht vor – die KI darf dann nie „kein Stopp nötig“ sagen
  const pflicht = boxPflichtJetzt();
  const pflichtTeil = pflicht ? { box_pflicht: pflichtSatz(pflicht, p, false), box_pflicht_grund: pflicht.grund } : {};
  if (!p) return pflicht ? pflichtTeil : null;
  const w = istRennen(sitzung?.sitzungsart ?? null) ? wiedereinstieg(platzJetzt(), hinterMir(), boxLage().boxVerlust) : null, reifen = reifenWechselJetzt();
  return {
    stopps: p.stopps, box_fenster_von_runde: p.fensterVon, box_fenster_bis_runde: p.fensterBis, liter_beim_stopp: p.liter,
    ohne_stopp_sparen_l_pro_runde: p.sparenL, sparen_prozent: p.sparenProzent, sparen_lohnt_unter_s_pro_runde: p.sparenGrenzeS,
    nach_stopp_platz: w?.platz ?? null, nach_stopp_vor: w?.hinter?.name ?? null, nach_stopp_hinter: w?.vor?.name ?? null,
    zusammenfassung: pflicht ? pflichtSatz(pflicht, p, false) : planSatz(p, false),
    ...(reifen ? { neue_reifen: { bringen_bis_ziel_s: Math.round(reifen.bringt), stopp_kostet_s: Math.round(reifen.stopp), lohnt_sich: reifen.lohnt } } : {}),
    ...pflichtTeil,
  };
}

/** Box und Sprit-Strategie für die KI (die App stellt die Box per Zuruf selbst ein) */
function boxenstoppLage(): Record<string, unknown> | null {
  const l = boxLage();
  const b = spritBisZiel(l);
  const p = zaehler.jetzt;
  if (!b && p?.boxHaken == null) return null;
  return {
    eingestellt: boxStand(p?.boxHaken, p?.boxSprit, false),
    runden_bis_ziel: b?.runden ?? null,
    sprit_bis_ziel_noch_l: b?.fehlt ?? null,
    tank_l: l.tank, rest_zeit_s: l.restZeit != null ? Math.round(l.restZeit) : null,
    fast_repair_frei: p?.fastRepairFrei ?? null,
    stopp_kostet_s: l.boxVerlust,
    // an deinen eigenen Stopps gemessen (box-messung.ts)
    boxengasse_kostet_s: runden3(boxMesser.werte().gasse), tanken_l_pro_s: runden3(boxMesser.werte().tankrate),
  };
}

/** Eigene iRating, Lizenz, Vorfallpunkte und offene Strafe (für „Wie viele X habe ich?“, „Habe ich eine Strafe?“) */
function meineFahrerLage(): Record<string, unknown> {
  const p = zaehler.jetzt;
  const ich = letztesFeld?.ich;
  const info = ich != null ? (sitzung?.fahrer ?? []).find((x) => x.idx === ich) : undefined;
  const strafe = strafeAus(p?.flaggen);
  return {
    irating: info?.irating ?? null,
    lizenz: lizenzText(info?.lizenz),
    // höchster Wert aus Telemetrie (eigener/Fahrer/Team-Zähler) und Fahrerliste der Sitzung
    vorfallpunkte_x: meineX(),
    letzte_vorfaelle: letzteVorfaelle(),
    irating_lage: (() => {
      const l = iratingLage(sitzung?.fahrer ?? [], letztesFeld?.ich ?? null);
      const pl = klassenPlatzJetzt();
      const sch = l.ich?.irating && pl ? aenderung(l.ich.irating, l.klasse.map((x) => x.irating as number), Math.min(pl, l.klasse.length)) : null;
      return l.klasse.length ? { staerke_des_felds: l.sof, mein_rang_nach_irating: l.rang, von: l.klasse.length, staerkster: l.staerkster ? `${l.staerkster.name} mit ${l.staerkster.irating} iRating` : null, schaetzung_aenderung_auf_aktuellem_platz: sch } : null;
    })(),
    // eigene Zählung der App (iRacing zählt X nicht in jeder Sitzungsart, z. B. nicht im Test Drive)
    ausfluege_neben_strecke_gezaehlt: fahrverhalten.ausfluege,
    einschlaege_gemessen: crashWaechter.letzter ? 1 : 0,
    ungueltige_runden: zaehler.runden.filter((r) => !r.gueltig && r.grund && /Strecke|Vorfall|gestrichen/.test(r.grund)).length,
    strafe: strafe === "strafe" ? "Strafe offen (schwarze Flagge) – Details in der Black Box" : strafe === "verwarnung" ? "Verwarnung (schwarz-weiße Flagge)" : strafe === "reparatur" ? "Fleischball: Pflicht-Reparatur" : p?.flaggen != null ? "keine" : null,
  };
}

/** Einfache Fakten ohne KI (sofort, auch offline) */
function lokaleAntwort(frage: string): string | null {
  // In der Sprache der Antwort; erkannt wird die Frage in jeder Sprache (Stichwörter aus ansagen.ts)
  const code = ansageSprache(frage);
  const z0 = zuordnen(frage, persoenlichkeit?.name ?? "");
  // Mehrere Fragen auf einmal („Wie ist das Wetter und wie viel Sprit habe ich noch?“): jede einzeln beantworten
  const teile = istMehrteilig(z0.text) ? teilfragen(z0.text) : [];
  if (teile.length > 1) {
    const antworten = teile.map((t) => { const z = zuordnen(t); return (z.weg === "ki" ? null : wegAntwort(z, t)) || lokaleAntwort(t); });
    const gut = [...new Set(antworten.filter((x): x is string => Boolean(x)))];
    if (gut.length) return gut.join(" ");
  }
  // Die KI wäre besser gewesen, ist aber nicht da: Dann hilft die Antwort der App zum erkannten Thema
  if (z0.weg !== "ki" && z0.besserKi) {
    const a = wegAntwort(z0, frage);
    if (a) return a;
  }
  // „Was soll ich üben?“ – ohne KI aus dem Übungsplan
  if (code === "de" && /(was|woran|worauf).{0,40}(üben|trainieren|arbeiten|arbeite ich)|übungsplan|meine\s+aufgaben/i.test(frage)) { const a = uebenAntwort(); if (a) return a; }
  // „Wo untersteuere ich?“ – auch ohne KI aus der letzten Runde
  if (VERHALTEN_FRAGE.test(frage)) return verhaltenAntwort(fahrverhaltenLetzte(), frage, code !== "de");
  // Erklärungen nie mit einer Zahl abspeisen („Warum verliere ich Zeit auf den vor mir?“ ist nicht „Vor dir Becker“)
  const a = istErklaerfrage(z0.text) ? null : absicht(z0.text, code);
  if (!a) return null;
  const z = (x: number, stellen = 1) => zahlIn(code, x, stellen);
  if ((a === "vor" || a === "hinter") && phase === "nachbesprechung") return ansage(code, "nachbesprechung");
  if (a === "vor" || a === "hinter") {
    const n = nachbarn()[a];
    // Manche Simulationen verraten nichts über die anderen Autos: dann nicht behaupten, da wäre niemand
    if (!n && !simHat("feld")) return code === "de" ? `Wer vor oder hinter dir fährt, verrät mir ${simFunk()} nicht.` : code === "en" ? `${simFunk()} doesn't tell me who's ahead or behind.` : null;
    if (!n) return ansage(code, "niemand");
    if (n.abstand_s == null) return ansage(code, "nochNichts");
    // mit iRating, Lizenz/SR und X (Wunsch 28.11.) und – falls offen – Strafe oder Verwarnung
    // erst wer und wie weit, dann die Angaben zum Fahrer – in einem Satz verschluckte es den Abstand
    const satz = ansage(code, a, { wer: werMitInfo(n.name, n.nummer, null), s: z(n.abstand_s) }), mehr = fahrerZusatz(n, code);
    return [satz, mehr ? `${mehr.charAt(0) === "i" ? mehr : mehr.charAt(0).toUpperCase() + mehr.slice(1)}.` : null, strafeSatz(code, n.strafe, n.nummer ? `#${n.nummer}` : n.name)].filter(Boolean).join(" ");
  }
  if (a === "sprit") {
    const v = verbrauchProRunde(zaehler.runden);
    const sprit = zaehler.jetzt?.sprit;
    if (!v || sprit == null) return ansage(code, "nochNichts");
    // ab drei Runden zählt das Zehntel nicht mehr
      const reicht = sprit / v, satz = ansage(code, "sprit", { l: z(sprit), v: z(v, 2), r: reicht >= 3 ? Math.floor(reicht) : z(Math.floor(reicht * 10) / 10) });
    return code === "de" ? `${satz} Ob es bis ins Ziel reicht, siehst du unter „Sprit & Stint“.` : satz;
  }
  if (a === "letzte") {
    const r = zaehler.runden.at(-1);
    if (!r) return ansage(code, "nochNichts");
    return `${ansage(code, "letzte", { zeit: zeitIn(code, r.zeit) })}${r.gueltig ? "" : ` ${ungueltigSatz(r, stellenFuer(r, code), code) ?? ansage(code, "rundeUngueltig", { nr: r.nr })}`}`;
  }
  if (a === "beste") return zaehler.beste ? ansage(code, "beste", { zeit: zeitIn(code, zaehler.beste.zeit), nr: zaehler.beste.nr }) : ansage(code, "nochNichts");
  const p = platzJetzt();
  return p != null ? ansage(code, "platz", { p }) : ansage(code, "nochNichts");
}

/** Was die App selbst erledigt oder beantwortet (Zuordnung: verstehen.ts); null = Sache der KI */
function wegAntwort(z: Zuordnung, frage: string): string | null {
  const t = z.text, name = persoenlichkeit?.name ?? "Kim";
  const code = ansageSprache(frage);
  const en = persoenlichkeit?.sprache && persoenlichkeit.sprache !== "auto" ? persoenlichkeit.sprache !== "de" : boxEnglisch(t);
  switch (z.weg) {
    case "funkcheck": return funkCheckAntwort(code); // „Hörst du mich?“ – sofort (Wunsch 29.11.)
    case "name": return funksatz(code, "name", name);
    case "danke": return funksatz(code, "gern");
    case "verstanden": return ""; // „Okay“ braucht am Funk keine Antwort
    case "ruhe": return ruheUmschalten(ruheBefehl(t) === "still");
    case "briefing": return briefingText(code) ?? (code === "de" ? `Für ein Briefing brauche ich die Daten der Sitzung. Steig in ${simFunk()} ins Auto, dann lege ich los.` : code === "en" ? `I need the session data for a briefing. Get in the car in ${simFunk()} and I'll run through it.` : null);
    case "coach": return coachUmschalten(coachBefehl(t) === "an", frage);
    case "modus": return mitfahrModusSetzen(ansageModusBefehl(t) ?? "wichtig", frage);
    case "mitfahren": return mitfahrenUmschalten(mitfahrBefehl(t) === "an", /n(ä|ae)chste\w*\s+runde|next\s+lap/i.test(t));
    case "vorfall": return vorfallAntwort(code);
    // iRating- und Detailfragen: nur das Gefragte (Fund 29.11.: „er labert zu viel“)
    case "irating": { const f = iratingFrage(t); return f && iratingAntwort(f, iratingLage(sitzung?.fahrer ?? [], letztesFeld?.ich ?? null), klassenPlatzJetzt(), en); }
    case "detail": { const f = detailFrage(t); return f && detailAntwort(f, detailInfo(f.wer), en); }
    case "auto": {
      const f = autoFrage(t);
      if (!f || (code !== "de" && code !== "en")) return null;
      const a = autoAntwort(f, letztesFeld?.zustand, code === "en"), s = f === "reifen" && code === "de" && pole() ? reifenStint.jetzt() : null, b = s && stintAuswerten(s);
      return b?.tempo ? `${stintKopf(b)} ${a}` : a; // zuerst, was deine Runden über die Reifen zeigen
    }
    case "schnellste": return schnellsteAntwort(code);
    case "setuprat": return setupFragenAntwort(t, code);
    case "strategie": case "setup": case "boxfrage": case "box": return boxFunk(t);
    case "wetter": return wetterAntwort(t);
    default: return null;
  }
}

let chat: Chat | null = null;
/** Wer per Sprechtaste fragt, bekommt die Antwort auch gesprochen (Funk) – auch wenn „Vorlesen“ aus ist */
let sprachfrageZeit = 0;
function chatEinrichten() {
  chat = new Chat($("cListe"), {
    // nur die zur Frage passenden Messwerte (in der Nachbesprechung alles – da geht es um die ganze Sitzung)
    lage: (frage) => {
      const alles = ohneLeere(chatLage(frage));
      // gesprochene Fragen: Die KI darf offensichtliche Hörfehler deuten, statt am Wort zu kleben
      const gesprochen = Date.now() - sprachfrageZeit < 5000 ? { frage_wurde_gesprochen: true } : {};
      return kiLage({ ...(frage && phase !== "nachbesprechung" ? lageFuer(zuordnen(frage).text, alles) : alles), ...gesprochen });
    },
    // Fund 06.12.: Nach einer Wiedergabe hieß es bis zur nächsten echten Sitzung „Melde dich an“, obwohl angemeldet.
    // Wer selbst fragt, bekommt jetzt auch zur Wiedergabe eine Antwort; von selbst (Funk, Nachbesprechung) bleibt sie ohne KI.
    angemeldet,
    offline: kontoOffline,
    art: () => persoenlichkeit?.art ?? "kumpel",
    name: () => persoenlichkeit?.name ?? "Renningenieur",
    lokal: lokaleAntwort,
    befehl: (frage, rueckfrage) => {
      const az = anzeigen && anzeigenBefehl(frage, anzeigen.schiebt());
      if (az) return anzeigen!.befehl(az, ansageSprache(frage));
      const z = zuordnen(frage, persoenlichkeit?.name ?? "");
      // Hat der Renningenieur gerade selbst etwas gefragt, gehört ein „Okay“ zu seiner Frage – das versteht die KI
      if (z.weg === "verstanden" && rueckfrage) return null;
      // Erklärungen und mehrere Fragen auf einmal: an die KI, wenn sie da ist (sonst lokaleAntwort)
      if (z.weg === "ki" || (z.besserKi && angemeldet() && kiVerfuegbar("frage"))) return null;
      return z.besserKi ? lokaleAntwort(frage) : wegAntwort(z, frage);
    },
    sprache: (frage) => ansageSprache(frage),
    // „Moment, ich schau nach“ nur, wenn die Antwort auch gesprochen wird (Frage per Sprechtaste oder Vorlesen an)
    warten: (text) => { if (funkE.vorlesen || Date.now() - sprachfrageZeit < 120_000) void vorlesen(text); },
    vorlesen: (text, wichtig, antwort) => {
      const perSprache = Date.now() - sprachfrageZeit < 120_000;
      // „Sei leise“: nur noch Antworten auf eigene Fragen (gesprochen, wenn per Sprechtaste gefragt)
      if (stillModus) {
        if (antwort && perSprache) void vorlesen(text);
        return;
      }
      // Wichtiges (Crash, Strafe, Schaden) auch ohne „Vorlesen“, sobald in dieser Sitzung per Sprechtaste gefunkt wurde
      if (funkE.vorlesen || perSprache || (wichtig && sprachfrageZeit > 0)) void vorlesen(text);
      else anzeigen?.funk(persoenlichkeit?.name ?? "Renningenieur", text);
      if (perSprache && aktiverReiter !== "chat") hinweis(`${persoenlichkeit?.name ?? "Renningenieur"}: ${text.slice(0, 220)}`, "ok");
    },
    sparenStarten: () => {
      const a = spar.runden.at(-1);
      const satz = !spar.aktiv ? sparStarten() : a ? sparText(a, null, sparStelle) : "Der Spar-Modus läuft schon – nach der nächsten Runde sage ich dir, ob es reicht.";
      // Die Spar-Sätze gibt es nur auf Deutsch; in anderen Sprachen erklärt es die KI
      return ansageSprache() === "de" ? satz : null;
    },
  });
  // Mehrzeilige Eingabe wie im Messenger: wächst mit (bis zur Höchsthöhe), Enter sendet, Shift+Enter = neue Zeile
  const feld = $<HTMLTextAreaElement>("cFeld");
  const hoehe = () => { feld.style.height = "auto"; feld.style.height = `${Math.min(feld.scrollHeight, 220)}px`; };
  const senden = () => {
    const text = feld.value;
    if (!text.trim()) return;
    feld.value = "";
    hoehe();
    void chat?.senden(text);
  };
  feld.addEventListener("input", hoehe);
  feld.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); senden(); }
  });
  $<HTMLFormElement>("cForm").addEventListener("submit", (e) => { e.preventDefault(); senden(); });
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-frage]")) {
    b.addEventListener("click", () => void chat?.senden(b.dataset.frage ?? ""));
  }
}

// ---------------------------------------------------------------- Live
/** Bremsbalance, TC, ABS, Öl, Wasser, Reifen, Klassenplatz (Wunsch 21.12.) – nur, was das Auto liefert */
let autoWerteStand = "";
function autoWerteZeigen() {
  const k = zustandKacheln(letztesFeld?.zustand);
  const f = letztesFeld, kp = f?.ich != null && (sitzung?.briefing?.klassen ?? 1) > 1 ? f.klassenplatz?.[f.ich] : null;
  if (kp != null && kp > 0) k.unshift({ titel: "Klasse", wert: `P${kp}` });
  // Regen und Nässe, sobald es nicht einfach trocken ist (22.12.)
  const fb = fahrbahnVon(zaehler.jetzt?.naesse), regen = regenProzent(zaehler.jetzt?.regen) ?? 0;
  if (fb && (fb !== "trocken" || regen >= 2)) k.unshift({ titel: "Strecke", wert: FAHRBAHN_NAME[fb], mehr: [regen >= 2 ? `${regenWort(regen)}, ${Math.round(regen)} %` : zaehler.jetzt?.regen == null ? "" : "kein Regen", zaehler.jetzt?.naesseGeschaetzt ? "geschätzt" : ""].filter(Boolean).join(" · ") });
  // Vorhersage, sobald sich etwas ändert (nur Simulationen, die eine nennen)
  const bald = letztesFeld?.zustand?.vorhersage?.find(([min, r]) => min >= 1 && r * 100 >= 2 !== regen >= 2); // Regen ab 2 % wie in wetter.ts
  if (bald) k.unshift({ titel: "Vorhersage", wert: bald[1] * 100 >= 2 ? "Regen" : "Trocken", mehr: `in ${Math.round(bald[0])} min` });
  const stand = JSON.stringify(k);
  if (stand === autoWerteStand) return;
  autoWerteStand = stand;
  const ziel = $("lAuto");
  ziel.hidden = k.length === 0;
  ziel.replaceChildren(...k.map((x) => {
    const e = neu("div", "auto-wert");
    e.append(neu("span", "titel", x.titel), neu("strong", "", x.wert));
    if (x.mehr) e.append(neu("small", "", x.mehr));
    return e;
  }));
}
function live() {
  const p = zaehler.jetzt;
  const l = zaehler.laufend;
  const nass = jetztGruppe(), beste = besteFuer(nass); // Delta nur gegen eine Runde bei ähnlicher Nässe
  // Spotter-Anzeige: 2 links, 3 rechts, 4 beidseitig, 5 zwei links, 6 zwei rechts
  const s = letzteSeite ?? 1;
  $("spotterLinks").classList.toggle("an", s === 2 || s === 4 || s === 5);
  $("spotterRechts").classList.toggle("an", s === 3 || s === 4 || s === 6);
  $("spotterLinks").textContent = s === 5 ? "◀◀ Zwei links" : "◀ Auto links";
  $("spotterRechts").textContent = s === 6 ? "Zwei rechts ▶▶" : "Auto rechts ▶";
  $("lTempo").textContent = p?.tempo != null ? String(Math.round(p.tempo * tempoFaktor())) : "–";
  $("lGang").textContent = p?.gang == null ? "–" : p.gang === 0 ? "N" : p.gang < 0 ? "R" : String(p.gang);
  // Höchstdrehzahl und Schaltpunkt des Autos; nur ohne Angabe die üblichen Werte (Fund 31.12.: 8.500 galten für jedes Auto)
  const rpm = p?.drehzahl ?? 0, rpmMax = (sitzung?.drehzahlMax ?? 0) > 1000 ? sitzung!.drehzahlMax! : 8500, schaltBei = anzeigeSchalt()?.bei ?? rpmMax * 0.93;
  $("lDrehzahl").style.width = `${Math.min(100, Math.max(0, (rpm / rpmMax) * 100))}%`;
  $("lDrehzahl").classList.toggle("schalten", rpm > schaltBei);
  $("lDrehzahlText").textContent = p?.drehzahl != null ? `${Math.round(rpm).toLocaleString("de-DE")} U/min` : "U/min";
  $("lGas").style.height = `${Math.round((p?.gas ?? 0) * 100)}%`;
  $("lBremse").style.height = `${Math.round((p?.bremse ?? 0) * 100)}%`;
  $("lRunde").textContent = l ? String(l.nr) : p?.runde != null ? String(p.runde) : "–";
  $("lRundenzeit").textContent = l ? zeitText(l.t) : "Warte auf die Ziellinie";
  const letzte = zaehler.runden[zaehler.runden.length - 1];
  $("lLetzte").textContent = letzte ? zeitText(letzte.zeit) : "–";
  $("lBeste").textContent = beste ? `Beste${nassKlammer(nass)}: ${zeitText(beste.zeit)}` : " ";

  // Live-Delta: aktuelle Rundenzeit gegen die Bestzeit an derselben Stelle der Strecke
  const deltaEl = $("lDelta");
  let d: number | null = null;
  if (l && beste && !l.grund) {
    const t = zeitBei(beste.punkte, l.a);
    if (t != null) d = l.t - t;
  }
  deltaEl.textContent = d == null ? "–" : Math.abs(d) < 0.005 ? "±0,00 s" : sekunden(d).replace(/(\d),(\d{2})\d/, "$1,$2");
  deltaEl.className = d == null ? "" : d > 0.005 ? "langsamer" : d < -0.005 ? "schneller" : "";
  // Delta-Balken: Mitte = gleich schnell, volle Breite = 1 Sekunde
  const anteil = d == null ? 0 : Math.max(-1, Math.min(1, d));
  const balken = $("lDeltaBalken");
  balken.style.width = `${Math.abs(anteil) * 50}%`;
  balken.style.left = `${anteil < 0 ? 50 - Math.abs(anteil) * 50 : 50}%`;
  balken.className = deltaEl.className;
  // Position im Feld (nur im Rennen mit anderen Autos)
  const platz = platzJetzt();
  const feld = sitzung?.fahrer?.length ?? 0;
  $("lPlatz").textContent = platz != null ? `P${platz}` : "–";
  $("lPlatzInfo").textContent = platz != null ? (feld > 1 ? `von ${feld}` : "im Feld") : "nur im Rennen";
  autoWerteZeigen();
  // gewertete Stellen gleich nennen, nicht erst nach der Linie (Fund 25.12.: Hier stand nur, was schon als Grund feststand)
  const laufend = l?.abseits && l.vorfaelle.length ? laufendeRunde() : null, weg = (laufend && stellenKurz(stellenFuer(laufend, "de", true))) || l?.grund || l?.abseits;
  $("lDeltaInfo").textContent = weg ? `Diese Runde zählt nicht: ${weg}` : !beste ? (nass === "trocken" ? "Noch keine gültige Runde" : "Noch keine gültige Runde bei dieser Nässe") : nass === "trocken" ? "Plus = langsamer als deine Bestzeit" : "Plus = langsamer als deine schnellste bei dieser Nässe";

  const v = verbrauchProRunde(zaehler.runden);
  $("lSprit").textContent = liter(p?.sprit);
  $("lSpritInfo").textContent = v && p?.sprit != null ? `reicht für ${zahl(p.sprit / v, 1)} Runden` : "Verbrauch nach der ersten Runde";

  const c = document.getElementById("lVerlauf") as HTMLCanvasElement | null;
  if (c && aktiverReiter === "live") verlaufZeichnen(c, verlauf.tempo, verlauf.gas, verlauf.bremse, 85);
  if (aktiverReiter === "live") liveKarte(l ? l.a * RASTER : null);
  if (aktiverReiter === "sprit") spritKacheln();
}

// ---------------------------------------------------------------- Anzeigen über dem Spiel (anzeigen.ts, Wunsch 24.12.)
let anzeigen: Anzeigen | null = null;
let anzeigeSprit: { bis: number; wert: AnzeigeStand["sprit"] } | null = null;
let anzeigeKarte: { von: Karte; bild: KartenBild | null } | null = null;
const anzeigeTrend = new AbstandTrend();
const anzeigeSitzung = () => sitzungsArt(sitzung?.sitzungsart ?? (demo.laeuft ? "Rennen" : null));
const SITZUNG_NAME = { rennen: "Rennen", quali: "Qualifying", training: "Training" } as const;
/** Graue Vorlage hinter den Pedalen (Wunsch 29.12.: „so hat der Beste gebremst“): im Pole-Abo eine GSRA-Referenzrunde mit genauen Werten,
 *  sonst deine Bestzeit – immer bei gleicher Nässe. Geladen wird einmal je Strecke, Auto, Nässe und Wahl. */
let vorlageFremd: { fuer: string; bis: number; v: PedalVorlage | null } | null = null;
let vorlageEigen: { von: Runde; v: PedalVorlage | null } | null = null;
function anzeigeVorlage(gegen: string): PedalVorlage | null {
  const beste = besteFuer(), strecke = sitzung?.strecke, auto = sitzung?.fahrzeug;
  if (beste && vorlageEigen?.von !== beste) vorlageEigen = { von: beste, v: vorlageBauen(beste.punkte, beste.zeit, "Deine Bestzeit") };
  const eigene = beste ? vorlageEigen?.v ?? null : null;
  if (gegen === "eigen" || !strecke || !auto || demo.laeuft || !hatPole() || !angemeldet()) return eigene;
  const g = jetztGruppe(), fuer = `${strecke}|${auto}|${g}|${gegen}`;
  if (vorlageFremd?.fuer !== fuer || performance.now() > vorlageFremd.bis) {
    vorlageFremd = { fuer, bis: performance.now() + 600_000, v: vorlageFremd?.fuer === fuer ? vorlageFremd.v : null };
    void (async () => {
      const w = referenzWahl(await referenzZeilen(strecke, auto, 50, g), beste?.zeit ?? null), z = gegen === "naechste" ? w.naechste ?? w.schnellste : w.schnellste;
      const r = z && (await referenzGanz(z.id));
      if (vorlageFremd?.fuer === fuer) vorlageFremd.v = r ? vorlageBauen(r.punkte, r.zeit, z.eigene ? "Deine Bestzeit" : z === w.schnellste ? "Schnellste Runde" : "Nächster Schritt") : null;
    })().catch(() => undefined); // ohne Netz bleibt deine Bestzeit
  }
  return vorlageFremd.v && (!beste || vorlageFremd.v.zeit < beste.zeit) ? vorlageFremd.v : eigene;
}
/** Drehzahl zum Hochschalten: vom Auto je Gang gemeldet, sonst aus der Sitzung; ohne Angabe keine Lichter */
function anzeigeSchalt(): AnzeigeStand["schalt"] {
  const z = letztesFeld?.zustand, max = sitzung?.drehzahlMax ?? null, bei = z?.schaltDrehzahl ?? sitzung?.schaltDrehzahl ?? null;
  return bei != null && bei > 1000 ? { bei, blitz: z?.blitzDrehzahl != null && z.blitzDrehzahl >= bei ? z.blitzDrehzahl : max != null && max > bei ? (bei + max) / 2 : bei * 1.02 } : null;
}
/** Stärke des Felds und iRating-Prognose für den jetzigen Platz – je Sekunde einmal */
let anzeigeRating: { bis: number; staerke: string; prognose: string } | null = null;
function ratingJetzt(rennen: boolean, platz: string): { staerke: string; prognose: string } {
  if (!anzeigeRating || performance.now() > anzeigeRating.bis) {
    const l = iratingLage(sitzung?.fahrer ?? [], letztesFeld?.ich ?? null), d = rennen && l.ich?.irating && platz ? aenderung(l.ich.irating, l.klasse.map((x) => x.irating as number), Number(platz)) : null;
    anzeigeRating = { bis: performance.now() + 1000, staerke: ratingKurz(l.sof), prognose: d == null ? "" : d > 0 ? `+${d}` : d < 0 ? `−${-d}` : "±0" };
  }
  return anzeigeRating;
}
/** Alles, was die Anzeigen gerade zeigen – nur Messwerte; was fehlt, bleibt leer */
function anzeigeStand(w: StandWunsch): AnzeigeStand {
  const p = zaehler.jetzt, l = zaehler.laufend, f = letztesFeld, fahrer = sitzung?.fahrer ?? [], art = anzeigeSitzung(), rennen = art === "rennen";
  const beste = besteFuer(), t = l && beste && !l.grund ? zeitBei(beste.punkte, l.a) : null, d = l && t != null ? l.t - t : null;
  // Ohne eigene Runde und ohne Angabe von iRacing gibt es keine Sekunden – lieber ein Strich als eine erfundene Zahl
  const kennt = mitZeitkurve() || eigeneRundenzeit() != null || sitzung?.rundenzeitTypisch != null;
  const sekunden = (hinten: number, vorn: number) => (kennt ? sekundenZwischen(hinten, vorn) : NaN);
  if (!anzeigeSprit || performance.now() > anzeigeSprit.bis) anzeigeSprit = { bis: performance.now() + 1000, wert: spritBauen(p?.sprit, verbrauchStrategie(zaehler.runden) ?? verbrauchProRunde(zaehler.runden), rennen ? strategiePlan() : null, l?.nr ?? p?.runde ?? null) };
  const x = meineX(), grenze = sitzung?.briefing?.vorfallGrenze ?? null, rest = restText(p?.restZeit), runden = p?.restRunden, bahn = fahrbahnVon(p?.naesse), regen = regenProzent(p?.regen);
  const platz = platzBauen(f, fahrer, rennen), rating = ratingJetzt(rennen, platz.platz), nr = l?.nr ?? p?.runde ?? null, seite = p?.inBox ? 1 : letzteSeite ?? 1;
  // Wie viel ist gefahren? Aus der Länge, die iRacing für diese Sitzung nennt
  const lang = sitzung?.briefing?.sitzungen.find((s) => s.nr === sitzung?.briefing?.aktuell), restS = p?.restZeit, je = (teil: number | null) => (teil != null && Number.isFinite(teil) ? Math.max(0, Math.min(1, teil)) : null);
  const anteil = lang?.runden && nr != null ? je((nr - 1 + (l?.a ?? 0)) / lang.runden) : lang?.sekunden && restS != null && restS >= 0 && restS < 172_800 ? je(1 - restS / lang.sekunden) : null;
  return {
    beispiel: false, kopf: { sitzung: SITZUNG_NAME[art], staerke: rating.staerke }, form: lenkradForm(sitzung?.fahrzeug), schalt: anzeigeSchalt(),
    delta: {
      wert: d, gegen: beste ? `Bestzeit ${zeitText(beste.zeit)}` : "Noch keine Bestzeit", laufend: l ? zeitText(l.t) : "",
      ziel: d != null && beste ? `wird ${zeitText(beste.zeit + d).slice(0, -2)}` : "", hinweis: l?.grund ? "Runde zählt nicht" : "",
    },
    umfeld: umfeldBauen(f, fahrer, sekunden, rennen, 6, anzeigeTrend),
    rang: rangBauen(f, fahrer, sekunden, rennen, zeitText, w.zeilen, w.spitze, w.zumVordermann),
    zeiten: zeitenBauen(zaehler.runden, beste, zeitText),
    rennen: {
      ...platz, runde: nr != null ? String(nr) : "",
      rest: rest || (runden != null && runden >= 0 && runden < 1000 ? `${runden} Rd.` : ""),
      x: x == null ? "" : grenze ? `${x}/${grenze}` : `${x}`, xTon: x != null && grenze != null && grenze - x <= 4 ? "warn" : "ruhig", flagge: flaggeAus(p?.flaggen), staerke: rating.staerke, prognose: rating.prognose, anteil,
    },
    sprit: anzeigeSprit.wert,
    wetter: {
      strecke: p?.streckeTemp != null ? tempText(p.streckeTemp) : "–", luft: p?.luftTemp != null ? tempText(p.luftTemp) : "–", nass: bahn ? FAHRBAHN_NAME[bahn] : "–", regen: regen != null ? `${Math.round(regen)} %` : "–",
      wind: p?.wind != null ? tempoText(p.wind * 3.6) : "–", windWinkel: p?.wind != null && p.wind >= 1 && p.windRichtung != null && p.richtung != null ? p.windRichtung - p.richtung : null,
    },
    seite, seiteM: nebenMeter(f, seite, laenge()),
    autos: autosBauen(f, fahrer, rennen),
  };
}
function anzeigenStarten() {
  const seite = document.getElementById("azSeite");
  if (!seite || webAnsicht) return;
  const name = () => persoenlichkeit?.name ?? "Renningenieur";
  anzeigen = anzeigenEinrichten(seite, {
    istApp, hinweis, pole: hatPole, laeuft: () => demo.laeuft || wiedergabe.laeuft || Boolean(status?.verbunden), echt: () => !demo.laeuft && !wiedergabe.laeuft,
    stand: anzeigeStand, sitzung: anzeigeSitzung, vorlage: anzeigeVorlage,
    bremse: () => { const v = mitfahrVorlage(false), L = laenge(); return v?.stellen.length && L ? { stellen: v.stellen, laengeM: L, quelle: v.quelle } : null; },
    karte: () => {
      if (!karte) return null;
      if (anzeigeKarte?.von !== karte) anzeigeKarte = { von: karte, bild: kartenBild(karte.x, karte.y) };
      if (anzeigeKarte.bild && offizielleKurven.length && anzeigeKarte.bild.kurven?.length !== offizielleKurven.length) anzeigeKarte.bild = { ...anzeigeKarte.bild, kurven: offizielleKurven.map((k) => [k.scheitel, String(k.nr)]) };
      return anzeigeKarte.bild;
    },
    bildrate: () => (!demo.laeuft && !ausWiedergabe && status?.verbunden ? letztesFeld?.zustand?.bildrate ?? null : null),
    sagen: (de, en) => chat?.melden(ansageSprache() === "de" ? de : en, "", true),
    poleKasten: () => poleKasten("Alle Anzeigen, dort, wo du sie haben willst, und jede nach deinem Geschmack: Rangliste, Streckenkarte, Box-Fenster, Bremspunkte, Lenkrad und mehr. Das GSRA-Logo kannst du dann ausblenden.", aboOeffnen, true),
  });
  beiSpruch((text) => anzeigen?.funk(name(), text));
}

// ---------------------------------------------------------------- Runden
function rundenZeigen() {
  const runden = zaehler.runden;
  const beste = zaehler.beste;
  // schnellste Runde ohne Sperre (neben der Strecke, Vorfallpunkte) – nur die darf Referenz werden
  // … trocken, feucht und nass je eine (SQL 078)
  const sauber = zaehler.runden.filter((x) => x.gueltig && !x.sperre && x.punkte.length > 10);
  const sauberJe: Record<Fahrbahn, Runde | null> = { trocken: schnellsteBei(sauber, "trocken"), feucht: schnellsteBei(sauber, "feucht"), nass: schnellsteBei(sauber, "nass") };
  $("rundenAnzahl").textContent = String(runden.length || "");
  letzteFahrtZeigen();
  $("rLeer").hidden = runden.length > 0;
  $("rTabelle").hidden = runden.length === 0;
  // Kennzahlen: Bestzeit, Schnitt und Konstanz aus den gültigen Runden (Ausreißer über +5 % zählen nicht zur Konstanz)
  const gueltige = runden.filter((r) => r.gueltig);
  $("rBeste").textContent = beste ? zeitText(beste.zeit) : "–";
  $("rBesteInfo").textContent = beste ? `in Runde ${beste.nr}` : "noch keine gültige Runde";
  const schnitt = rundenzeitSchnitt(runden);
  $("rSchnitt").textContent = schnitt != null ? zeitText(schnitt) : "–";
  $("rSchnittInfo").textContent = schnitt != null && beste ? `+${zahl(schnitt - beste.zeit, 3)} s zur Besten` : "gültige Runden";
  $("rGueltig").textContent = runden.length ? `${gueltige.length}/${runden.length}` : "–";
  $("rGueltigInfo").textContent = runden.length ? `${Math.round((gueltige.length / runden.length) * 100)} % sauber gefahren` : " ";
  const normal = beste ? gueltige.filter((r) => r.zeit <= beste.zeit * 1.05) : [];
  const mittel = normal.reduce((s, r) => s + r.zeit, 0) / Math.max(1, normal.length);
  const streuung = normal.length >= 3 ? Math.sqrt(normal.reduce((s, r) => s + (r.zeit - mittel) ** 2, 0) / normal.length) : null;
  $("rKonstanz").textContent = streuung != null ? `± ${zahl(streuung, 2)} s` : "–";
  $("rKonstanzInfo").textContent = streuung == null ? "ab 3 sauberen Runden" : streuung < 0.3 ? "sehr konstant" : streuung < 0.7 ? "ordentlich – da geht noch was" : "schwankt stark";
  const zeilen = [...runden].reverse().slice(0, 200).map((r) => {
    const tr = neu("tr", r === beste ? "beste" : r.gueltig ? "" : "ungueltig");
    tr.append(neu("td", "", String(r.nr)), neu("td", "zeit", zeitText(r.zeit)));
    // Abstand zur Besten bei ähnlicher Nässe als Balken (volle Breite = 2 s)
    const abstand = neu("td", "r-abstand"), eigen = r === beste ? beste : besteFuer(gruppe(r));
    if (eigen && r.gueltig && r !== eigen) {
      const d = r.zeit - eigen.zeit;
      const balken = neu("span", "r-balken");
      const fuell = neu("i");
      fuell.style.width = `${Math.min(100, (d / 2) * 100)}%`;
      balken.append(fuell);
      abstand.append(neu("span", "r-abstand-zahl", `+${zahl(d, 3)}`), balken);
    } else abstand.append(neu("span", r === eigen ? "r-abstand-zahl beste" : "r-abstand-zahl", r === beste ? "Bestzeit" : r === eigen ? `Schnellste${nassKlammer(gruppe(r))}` : "–"));
    tr.append(abstand);
    tr.append(neu("td", "", liter(r.sprit, 2)));
    const zustand = neu("td");
    zustand.append(neu("span", `etikett ${r.gueltig ? "ok" : "warn"}`, r.gueltig ? "gültig" : (r.grund ?? "ungültig")));
    if (gruppe(r) !== "trocken") {
      const e = neu("span", "etikett nass", FAHRBAHN_NAME[gruppe(r)]);
      e.title = rundenWetter(r.bedingungen, (a) => ortFuer(a, "de")) ?? "";
      zustand.append(" ", e);
    }
    const stellen = stellenFuer(r);
    if (stellen.length) {
      const wo = neu("small", "r-stellen", stellenKurz(stellen));
      wo.title = !pole() ? "Woran es lag, sagt dir die App mit dem Pole-Abo" : stellen.some((s) => s.ursache) ? "Gemessen in den Sekunden davor, verglichen mit deiner besten Runde" : "In den Sekunden davor war nichts Auffälliges zu messen";
      zustand.append(wo);
    }
    tr.append(zustand);
    const td = neu("td", "r-aktionen");
    // Teilen nur für die schnellste SAUBERE Runde (Wunsch 28.11.: ungültige Runden blockieren – neben der Strecke,
    // Vorfallpunkte); ist die Bestzeit selbst nicht sauber, steht dort der Grund
    const teilbar = istApp && !demo.laeuft && !ausWiedergabe && angemeldet() && Boolean(sitzung?.strecke && sitzung.fahrzeug);
    const nichtTeilbar = r.sperre, besteSauber = sauberJe[gruppe(r)];
    if (teilbar && r === beste && nichtTeilbar && r !== besteSauber) {
      const gesperrt = neu("button", "knopf leise", "Nicht teilbar");
      gesperrt.type = "button";
      gesperrt.disabled = true;
      gesperrt.title = `Nicht teilbar – ${nichtTeilbar}${besteSauber ? `. Teilbar ist Runde ${besteSauber.nr}` : ""}`;
      td.append(gesperrt);
    }
    if ((r === besteSauber || geteilteRunden.has(r)) && teilbar && r.gueltig && !r.sperre && r.punkte.length > 10 && sitzung?.strecke && sitzung.fahrzeug) {
      const teilen = neu("button", "knopf leise", "Als Referenz teilen");
      teilen.type = "button";
      teilen.title = "Anonym als GSRA-Referenz teilen: Zeit, Tempo, Gas, Bremse und Gang – ohne Namen";
      if (geteilteRunden.has(r)) teilen.textContent = "Geteilt ✓ · zurücknehmen";
      teilen.addEventListener("click", async () => {
        let geteiltId = geteilteRunden.get(r) ?? null;
        teilen.disabled = true;
        try {
          if (geteiltId) {
            // zweiter Klick: wieder zurücknehmen
            await referenzLoeschen(geteiltId);
            geteilteRunden.delete(r);
            teilen.textContent = "Als Referenz teilen";
            hinweis("Referenzrunde gelöscht.", "ok");
          } else {
            geteiltId = await eigeneRundeTeilen(sitzungsInfo(), r.zeit, spur(r), nassStufe(r.bedingungen));
            if (geteiltId) geteilteRunden.set(r, geteiltId);
            teilen.textContent = geteiltId ? "Geteilt ✓ · zurücknehmen" : "Zu langsam für die Top 50";
            hinweis(geteiltId ? "Danke! Deine Runde ist jetzt eine anonyme GSRA-Referenzrunde." : "Für diese Strecke gibt es schon 50 schnellere Referenzrunden.", "ok");
            if (!geteiltId) return; // bleibt aus
          }
          teilen.disabled = false;
          fremdeAnsicht.referenzenNeu();
          void referenzenAktualisieren(true);
        } catch (e) {
          teilen.disabled = false;
          hinweis(e instanceof Error ? e.message : "Das hat nicht geklappt.", "fehler");
        }
      });
      td.append(teilen);
    }
    if (r.punkte.length > 10 && beste && r !== beste) {
      const b = neu("button", "knopf leise", "Vergleichen");
      b.type = "button";
      b.title = "Mit Bestzeit vergleichen";
      b.addEventListener("click", () => {
        auswahl = { ref: beste, x: r };
        reiterZeigen("vergleich");
      });
      td.append(b);
    }
    tr.append(td);
    return tr;
  });
  $("rZeilen").replaceChildren(...zeilen);
}

// ---------------------------------------------------------------- Vergleich
let spurCache = new WeakMap<Runde, Spur>();
function spur(r: Runde): Spur {
  let s = spurCache.get(r);
  if (!s) {
    s = abtasten(r.punkte);
    spurCache.set(r, s);
    rundeZurSpur.set(s, r);
  }
  return s;
}
/** Spur mit feiner Fassung (Hundertstel, Wunsch 05.12.) – nur für die beiden Runden im Vergleich */
function spurFein(r: Runde): Spur {
  const s = spur(r);
  if (!s.fein) s.fein = abtasten(r.punkte, RASTER * FEIN);
  return s;
}

let auswahl: { ref: Runde | null; x: Runde | null } = { ref: null, x: null };
/** Optimale Runde als Geist (training.ts, Wunsch 05.12.): beste Abschnitte der gespeicherten Runden dieser Strecke mit
 *  demselben Auto – im Vergleich als Referenz wählbar; in 3D fährt das Referenz-Auto dann die optimale Runde */
let optimal: { schluessel: string; runde: Runde; o: OptimaleRunde; fahrzeug: string | null; quellen: Runde[] } | null = null;
/** Name des Referenz-Autos in 3D: „Geist“, wenn die optimale Runde die Referenz ist */
function refName(): string {
  return optimal && auswahl.ref === optimal.runde ? "Geist" : "Referenz";
}
let ebene: "kurz" | "genau" | "training" | "setup" = "kurz";
let diagramme: Diagramme | null = null;
/** „Genau hinsehen“: Punkte je Raster-Punkt (FEIN mit feiner Fassung) und Beschriftung der Stelle */
let diagrammFaktor = 1;
let diagrammX = (i: number) => String(i);
let zoom: { von: number; bis: number } | null = null;

const rundenName = (r: Runde, beste: Runde | null) => `Runde ${r.nr} · ${zeitText(r.zeit)}${r === beste ? " · Bestzeit" : ""}${nassZusatz(r) && ` · ${nassZusatz(r)}`}${r.gueltig ? "" : ` · ${r.grund ?? "ungültig"}`}`;
const datumKurz = (iso: string) => new Date(iso).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

// Gespeicherte Runden der gewählten Strecke (Rundenarchiv) – zusätzlich zu den Runden dieser Sitzung
const archiv = { strecke: null as string | null, runden: [] as Runde[], info: new Map<Runde, ArchivRunde>(), profil: null as Streckenprofil | null };
// Geteilter Vergleich (SQL 069, Wunsch 07.12.): beide Runden nur im Speicher – nie im Archiv, nie im Konto, nie im Training
let geteilterVergleich: { ref: Runde; du: Runde; v: GeteilterVergleich } | null = null;
let geteiltAnsicht: ReturnType<typeof geteiltEinrichten> | null = null;
// Runden vom Team und GSRA-Referenzen (SQL 078, Wunsch 24.12.): nur im Speicher und nur als Referenz – fremde-runden.ts
let fremde: Runde[] = [];
let fremdNr = 0;
/** Auswahl, bevor eine fremde Runde Referenz wurde – ein zweiter Klick auf sie bringt sie zurück */
let vorFremd: { ref: Runde | null; x: Runde | null } = { ref: null, x: null };
/** deine Runde im Vergleich (nie eine fremde, geteilte oder zusammengesetzte) */
const eigeneRunde = (): Runde | null => [auswahl.x, auswahl.ref].find((r) => r && !herkunft(r) && r !== optimal?.runde && r !== geteilterVergleich?.ref && r !== geteilterVergleich?.du) ?? null;
function fremdeWaehlen(r: Runde) {
  if (auswahl.ref === r) auswahl = { ref: vorFremd.ref, x: auswahl.x && auswahl.x !== vorFremd.ref ? auswahl.x : vorFremd.x };
  else {
    if (!herkunft(auswahl.ref)) vorFremd = { ...auswahl };
    auswahl = { ref: r, x: eigeneRunde() };
  }
  zoom = null;
  vergleichZeigen();
  zuletztZeigen();
}
function fremdeNehmen({ runde, info }: Geladen) {
  const x = eigeneRunde(), a = x ? archiv.info.get(x) : undefined, L = a?.laengeM ?? laenge() ?? null;
  if (!x || (a?.strecke ?? sitzung?.strecke) !== info.strecke) return; // inzwischen eine andere Strecke gewählt
  if (L && info.laengeM && Math.abs(info.laengeM / L - 1) > 0.02) return void hinweis("Diese Runde wurde auf einer anderen Streckenführung gefahren.", "fehler");
  archiv.info.set(runde, { ...info, laengeM: info.laengeM ?? L, id: -1000 - ++fremdNr });
  if (fremde.length >= 8) fremdeWeg(fremde.find((r) => r !== auswahl.ref));
  fremde.push(runde);
  fremdeWaehlen(runde);
}
/** eine fremde Runde vergessen – ohne Angabe alle (anderes Konto, andere Strecke) */
function fremdeWeg(eine?: Runde) {
  for (const r of eine ? [eine] : fremde) {
    archiv.info.delete(r);
    if (auswahl.ref === r) auswahl.ref = null;
  }
  fremde = eine ? fremde.filter((r) => r !== eine) : [];
}
/** letzte Stelle unter dem Cursor in den Diagrammen (Raster) – für „Notiz an dieser Stelle“ */
let letzterCursor: number | null = null;

// Gemeinsames Streckenprofil (065, Wunsch 04.12.): einmal je Strecke laden (angemeldet), danach neu zeichnen. Angezeigt
// wird das gemeinsame (Mitte, Höhen, Breite aus allen Beiträgen) mit den eigenen Randsteinen; eigene Fahrlinien werden
// ins Maß des gemeinsamen Profils umgerechnet.
const gemeinsam = { schluessel: null as string | null, laenge: 0, p: null as GemeinsamesProfil | null };
/** gemeinsames Profil passend zu Strecke und Länge (gleicher Name, andere Variante: Länge weicht um mehr als 3 % ab) */
function gemeinsamFuer(strecke: string | null, laengeM: number | null): GemeinsamesProfil | null {
  const p = gemeinsam.p;
  if (!p || !strecke || p.strecke !== strecke) return null;
  return !laengeM || Math.abs(p.laengeM - laengeM) <= p.laengeM * 0.05 ? p : null;
}
async function gemeinsamHolen(strecke: string, laengeM: number | null, neu = false) {
  if (!angemeldet() || !strecke) return;
  const laenge = laengeM && laengeM > 300 ? laengeM : 0;
  const gleich = gemeinsam.schluessel === strecke && (!laenge || !gemeinsam.laenge || Math.abs(gemeinsam.laenge - laenge) <= laenge * 0.03);
  if (gleich && !neu) return;
  const schluessel = strecke;
  gemeinsam.schluessel = schluessel;
  gemeinsam.laenge = laenge;
  const p = await gemeinsamLaden(strecke, laenge || null).catch(() => null);
  if (gemeinsam.schluessel !== schluessel || gemeinsam.laenge !== laenge) return; // inzwischen andere Strecke
  const vorher = gemeinsam.p;
  gemeinsam.p = p;
  if (vorher === p || (!vorher && !p)) return;
  if (aktiverReiter === "vergleich") {
    vergleichZeigen();
    if (archiv.strecke === strecke) void streckenZeigen();
  }
}
// Abo-Stufe: beim Start und bei jeder Änderung der Anmeldung neu – danach die Auswertung neu zeigen
probeEinrichten({
  sagen: hinweis, anmelden: () => $("kontoKnopf").click(),
  kennung: istApp ? async () => (await import("@tauri-apps/api/core")).invoke("probe_kennung") : null,
  zurApp: () => webBereichZeigen("app.html"),
});
beiKontoWechsel(() => void aboLaden().catch(() => undefined));
/** Konto-Menü: aktuelle Stufe und, wenn möglich, „14 Tage testen“ */
function stufeZeigen() {
  const { bis, tage } = probe(), name = { gast: "", paddock: "Paddock – kostenlos", pole: "Pole-Abo", alliance: "Alliance-Abo" }[aboStufe()];
  $("kontoStufe").textContent = bis ? `Probezeit: Pole bis ${tagText(bis)}` : name;
  $("kontoProbe").hidden = !tage;
  $("kontoProbe").textContent = `${tage} Tage Pole testen`;
}
$("kontoProbe").addEventListener("click", () => { $("kontoMenue").hidden = true; probeAnbieten(); });
stufeZeigen();
beiAboAenderung(() => {
  stufeZeigen();
  fremdeAnsicht.vergessen(); // Team und Referenzen neu fragen
  fortschritt.neu(); // Streckenziele auf oder zu
  if (aktiverReiter !== "web") reiterZeigen(aktiverReiter);
  tipps.neuZeigen();
});
// Einheiten geändert (Menü „Anzeige“): alles Sichtbare neu schreiben
function einheitenZeigen() {
  $("lTempoEinheit").textContent = tempoName();
  $("sTankEinheit").textContent = mengeName() === "gal" ? "Gallonen" : "Liter";
}
einheitenZeigen();
beiEinheiten(() => {
  einheitenZeigen();
  tipps.neuZeigen();
  statusZeigen();
  if (aktiverReiter !== "web") reiterZeigen(aktiverReiter);
});
// Lackierung geändert (Menü „Anzeige“): 3D neu zeichnen
beiLack(() => { if (aktiverReiter === "vergleich") vKarteZeichnen(); });
beiGrafik(() => { if (aktiverReiter === "vergleich") vKarteZeichnen(); });
const extrasWahl = extrasEinrichten({ angemeldet, hinweis });
anzeigeEinrichten({ fuellen: extrasWahl.zeigen });
spracheEinrichten({
  faehrt: () => status?.verbunden === true && !demo.laeuft && !wiedergabe.laeuft && zaehler.jetzt?.aufStrecke === true,
  melden: (text) => hinweis(text),
  weitergeben: async (s) => { if (istApp) await (await import("@tauri-apps/api/core")).invoke("bereiche_sprache", { sprache: s }).catch(() => undefined); },
});
leisteEinrichten();
farbsehenEinrichten({ hinweis });
beiFarbsehen(() => { if (aktiverReiter === "vergleich") vergleichZeigen(); });
anzeigenStarten();
beiAboAenderung(() => anzeigen?.auffrischen());
beiFarbsehen(() => anzeigen?.auffrischen());
beiKontoWechsel(() => {
  gemeinsam.schluessel = null;
  gemeinsam.laenge = 0;
  gemeinsam.p = null;
  if (aktiverReiter === "vergleich") vergleichZeigen();
});
const anzeigeProfile = new WeakMap<Streckenprofil, WeakMap<object, Streckenprofil>>();
const OHNE_LOKAL = {};
function anzeigeProfil(gem: GemeinsamesProfil | null, lokal: Streckenprofil | null): Streckenprofil | null {
  if (!gem) return lokal;
  let m = anzeigeProfile.get(gem);
  if (!m) anzeigeProfile.set(gem, (m = new WeakMap()));
  let p = m.get(lokal ?? OHNE_LOKAL);
  if (!p) m.set(lokal ?? OHNE_LOKAL, (p = zusammenfuehren(gem, lokal)));
  return p;
}
const umgerechnet = new WeakMap<Float32Array, { nach: Ursprung; l: Float32Array }>();
/** eigene Fahrlinie (im Maß des eigenen Profils) im Maß des gezeigten Profils */
function linieFuerAnzeige(l: Float32Array | undefined, lokal: Streckenprofil | null, anzeige: Streckenprofil | null): Float32Array | undefined {
  if (!l || !anzeige || (lokal && anzeige.ursprung === lokal.ursprung)) return l;
  if (!lokal) return undefined; // Maß der Linie unbekannt: lieber die geschätzte Linie
  const e = umgerechnet.get(l);
  if (e && e.nach === anzeige.ursprung) return e.l;
  const neu = linieUmrechnen(l, lokal.ursprung, anzeige.ursprung);
  umgerechnet.set(l, { nach: anzeige.ursprung, l: neu });
  return neu;
}
// Breite je Stelle (Fund 04.12.: „fahre plötzlich auf die Wiese … war ja auf Asphalt“): aus allen gespeicherten Runden
// mit echter Fahrlinie und dem Belag darunter – so passen auch Profile, die vor dieser Änderung entstanden sind
const breitenCache = new WeakMap<Streckenprofil, { schluessel: string; p: Streckenprofil }>();
function profilMitBreiten(profil: Streckenprofil | null, lokal: Streckenprofil | null, runden: Iterable<Runde>, spur: StreckeAusRunden<Runde> | null): Streckenprofil | null {
  if (!profil) return null;
  // auch Runden ohne Telemetrie-Datei zählen, wenn ihre Linie gemessen ist (21.12.): Breite und berührte Randsteine
  const mitLinie = [...new Set(runden)].filter((r) => r.linie || (spur?.abstand.has(r) && mitMessung(r.punkte)));
  const schluessel = `${lokal ? "l" : "-"}|${mitLinie.map((r) => archiv.info.get(r)?.id ?? `s${r.nr}`).join(",")}`;
  const e = breitenCache.get(profil);
  if (e && e.schluessel === schluessel) return e.p;
  // gemessene Querneigung: aus dem Profil, sonst aus allen Runden, die sie kennen
  const quer = profil.quer ?? querMitteln([...new Set(runden)].map((r) => r.quer));
  const gemessen = mitLinie.flatMap((r) => { const a = r.linie ? undefined : spur?.abstand.get(r); return a ? [{ r, a }] : []; });
  const p = mitBreiten({
    ...profil, ...(quer ? { quer } : {}),
    flaechen: gemessen.length ? zusammenfassen([...profil.flaechen, ...gemessen.flatMap(({ r, a }) => randsteineFinden(r.flaechen ?? [], (i) => a[i] + (profil.versatz?.[i] ?? 0)).map(({ art, von, bis, seite }) => ({ art, von, bis, seite })))]) : profil.flaechen,
  }, mitLinie.map((r) => ({ linie: r.linie ? linieFuerAnzeige(r.linie, lokal, profil) : linieNeben(profil, spur!.abstand.get(r)!), flaechen: r.flaechen })));
  breitenCache.set(profil, { schluessel, p });
  return p;
}

// Strecke und Fahrlinien aus den Fahrdaten (21.12., Lédenon: „ganz rechts gefahren, angezeigt wird ganz links“): alle
// Runden dieser Strecke zusammen ergeben Mitte, Breite, Randstein-Seiten und je Runde die Linie – ohne Telemetrie-Datei
let spurStand: { schluessel: string; e: StreckeAusRunden<Runde> | null } | null = null;
const SPUR_RUNDEN = 20;
function spurAusRunden(strecke: string | null, laengeM: number, ref: Runde, x: Runde): StreckeAusRunden<Runde> | null {
  const geist = [ref, x].some((r) => r === optimal?.runde) ? optimal?.quellen ?? [] : [];
  const sitzungsRunden = (sitzung?.strecke ?? null) === strecke ? zaehler.runden : [];
  const gleich = new Set<string>();
  // dieselbe Runde steht in der Sitzung und im Archiv: nur einmal zählen – gewählte Runden behalten ihr eigenes Objekt
  const alle = [ref, x, ...geist, ...(archiv.strecke === strecke ? archiv.runden : []), ...sitzungsRunden].filter((r) => {
    const k = `${r.zeit}|${r.punkte.length}`;
    if (r === optimal?.runde || ohneLenkung(r) || r.punkte.length < 400 || gleich.has(k)) return false;
    gleich.add(k);
    return true;
  });
  const wert = (r: Runde) => (r === ref || r === x || geist.includes(r) ? 8 : 0) + (mitMessung(r.punkte) ? 2 : 0) + (r.gueltig ? 1 : 0);
  const liste = alle.map((r) => ({ r, w: wert(r) })).sort((a, b) => b.w - a.w).slice(0, Math.max(SPUR_RUNDEN, geist.length + 2)).map((q) => q.r);
  const schluessel = `${strecke}|${Math.round(laengeM)}|${liste.map((r) => `${r.zeit}:${r.punkte.length}`).sort().join(",")}`;
  if (spurStand?.schluessel !== schluessel || (spurStand.e && liste.some((r) => r === ref || r === x ? !spurStand!.e!.abstand.has(r) && spurStand!.e!.abstand.size === 0 : false))) {
    spurStand = { schluessel, e: liste.length ? streckeAusRunden(strecke ?? "", liste, laengeM) : null };
  }
  return spurStand.e;
}
const nebenLinien = new WeakMap<Streckenprofil, WeakMap<Float64Array, Float32Array>>();
/** Fahrlinie einer Runde auf dem gezeigten Profil: GPS aus der Telemetrie-Datei, sonst aus den Fahrdaten */
function linieVonRunde(r: Runde, profil: Streckenprofil, lokal: Streckenprofil | null, basis: Streckenprofil | null, spur: StreckeAusRunden<Runde> | null): { l: Float32Array; art: "gps" | "gemessen" | "gerechnet"; /** Abstand zur Ideallinie (m, + = rechts) */ a: Float64Array | null } | null {
  const gps = basis ? linieFuerAnzeige(r.linie, lokal, basis) : undefined;
  if (gps) return { l: gps, art: "gps", a: abstandZurIdeallinie(profil, gps) };
  if (!spur) return null;
  let a: Float64Array | undefined;
  if (r === optimal?.runde) {
    geistAbstand ??= { fuer: optimal, spur, a: abstandZusammensetzen(optimal.o.abschnitte, optimal.quellen.map((q) => spur.abstand.get(q))) };
    if (geistAbstand.fuer !== optimal || geistAbstand.spur !== spur) geistAbstand = { fuer: optimal, spur, a: abstandZusammensetzen(optimal.o.abschnitte, optimal.quellen.map((q) => spur.abstand.get(q))) };
    a = geistAbstand.a ?? undefined;
  } else a = spur.abstand.get(r);
  if (!a) return null;
  let m = nebenLinien.get(profil);
  if (!m) nebenLinien.set(profil, (m = new WeakMap()));
  let l = m.get(a);
  // gerechnete Linie mit dem abgleichen, was iRacing unter dem Auto gemeldet hat (22.12.)
  if (!l) m.set(a, (l = anUntergrundAnpassen(linieNeben(profil, a), profil, r.flaechen)));
  return { l, art: mitMessung(r.punkte) ? "gemessen" : "gerechnet", a };
}
let geistAbstand: { fuer: object; spur: object; a: Float64Array | null } | null = null;
const archivKarten = new Map<Runde, Karte | null>();
/** Streckenlänge für den Vergleich: aus der gespeicherten Referenzrunde, sonst aus der laufenden Sitzung */
function vLaenge(): number {
  const a = auswahl.ref ? archiv.info.get(auswahl.ref) : undefined;
  return a?.laengeM ?? (auswahl.x ? archiv.info.get(auswahl.x)?.laengeM : null) ?? laenge() ?? 4000;
}
const rundeBeschreiben = (r: Runde) => {
  const text = rundeOhneWetter(r), nass = nassZusatz(r);
  return nass ? `${text}, ${nass}` : text;
};
const rundeOhneWetter = (r: Runde) => {
  if (geteilterVergleich && r === geteilterVergleich.ref) return `geteilt: ${geteilterVergleich.v.refInfo}`;
  if (geteilterVergleich && r === geteilterVergleich.du) return `geteilt: ${geteilterVergleich.v.duInfo}`;
  if (optimal && r === optimal.runde) return `optimale Runde: deine besten Abschnitte aus ${optimal.o.aus} Runden${optimal.fahrzeug ? ` (${optimal.fahrzeug})` : ""}`;
  const a = archiv.info.get(r), h = herkunft(r);
  if (h && a) return `${h.art === "team" ? `Runde von ${h.wer} vom ${datumKurz(a.datum)}` : "GSRA-Referenzrunde"}${a.fahrzeug ? ` (${a.fahrzeug})` : ""}`;
  return a ? `gespeicherte Runde vom ${datumKurz(a.datum)}${a.fahrzeug ? ` (${a.fahrzeug})` : ""}` : `Runde ${r.nr} dieser Sitzung`;
};

function auswahlFuellen() {
  const sitzungRunden = zaehler.runden.filter((r) => r.punkte.length > 10);
  const beste = zaehler.beste;
  const archivBeste = archiv.runden.filter((r) => r.gueltig).reduce<Runde | null>((b, r) => (!b || r.zeit < b.zeit ? r : b), null);
  // optimale Runde für das Auto der gewählten Runde (sonst das der Bestzeit) – vor der Prüfung, ob die Auswahl noch passt
  const autoVon = (r: Runde | null) => (r && r !== optimal?.runde ? archiv.info.get(r)?.fahrzeug ?? null : null);
  // … und bei der Nässe deiner Runde (noch keine gewählt: deiner neuesten)
  const neueste = [...sitzungRunden].reverse().find((r) => r.gueltig) ?? archiv.runden.find((r) => r.gueltig) ?? null;
  const vorgabe = auswahl.x ?? neueste, g = gruppe(vorgabe);
  optimalAktualisieren(autoVon(auswahl.x) ?? autoVon(archivBeste), g);
  // von selbst nur zwei Runden bei ähnlicher Nässe nebeneinander – gibt es keine zweite, gilt die Bestzeit (mit Hinweis)
  // … und mit demselben Auto; ein anderes Auto (gleiche Klasse) wählt man mit einem Klick (22.12.)
  const autoG = autoDerRunde(vorgabe), passend = (r: Runde) => r.gueltig && gruppe(r) === g;
  const gleich = [...archiv.runden, ...sitzungRunden].filter(passend), gleichesAuto = gleich.filter((r) => autoDerRunde(r) === autoG);
  const besteGleich = gleichesAuto.length >= 2 ? schnellsteBei(gleichesAuto, g) : gleich.length >= 2 ? schnellsteBei(archiv.runden, g) ?? schnellsteBei(sitzungRunden, g) : null;
  const alle = [...sitzungRunden, ...archiv.runden, ...(optimal ? [optimal.runde] : []), ...(geteilterVergleich ? [geteilterVergleich.ref, geteilterVergleich.du] : [])];
  if (!auswahl.ref || !(alle.includes(auswahl.ref) || fremde.includes(auswahl.ref))) auswahl.ref = besteGleich ?? archivBeste ?? beste ?? sitzungRunden[0] ?? archiv.runden[0] ?? null;
  if (!auswahl.x || !alle.includes(auswahl.x) || auswahl.x === auswahl.ref) {
    const kandidaten = [...[...sitzungRunden].reverse(), ...archiv.runden];
    const autoR = autoDerRunde(auswahl.ref);
    auswahl.x = kandidaten.find((r) => r !== auswahl.ref && r.gueltig && gruppe(r) === gruppe(auswahl.ref) && autoDerRunde(r) === autoR) ?? kandidaten.find((r) => r !== auswahl.ref && r.gueltig && gruppe(r) === gruppe(auswahl.ref)) ?? kandidaten.find((r) => r !== auswahl.ref && r.gueltig) ?? kandidaten.find((r) => r !== auswahl.ref) ?? null;
  }
  const option = (wert: string, text: string, an: boolean) => {
    const o = neu("option", "", text);
    o.value = wert;
    o.selected = an;
    return o;
  };
  for (const [id, gewaehlt] of [["vRef", auswahl.ref], ["vX", auswahl.x]] as const) {
    const sel = $<HTMLSelectElement>(id);
    const teile: HTMLElement[] = [];
    if (!gewaehlt) {
      const leer = option("", id === "vRef" ? "– noch keine Runde –" : "– noch keine zweite Runde –", true);
      leer.disabled = true;
      teile.push(leer);
    }
    if (sitzungRunden.length) {
      const g = neu("optgroup");
      g.label = "Diese Sitzung";
      g.append(...[...sitzungRunden].reverse().map((r) => option(`s:${zaehler.runden.indexOf(r)}`, rundenName(r, beste), r === gewaehlt)));
      teile.push(g);
    }
    if (archiv.runden.length) {
      const g = neu("optgroup");
      g.label = `Gespeichert – ${archiv.strecke ?? ""}`;
      g.append(...archiv.runden.map((r, i) => {
        const a = archiv.info.get(r);
        return option(`a:${i}`, `${a ? datumKurz(a.datum) : ""} · ${zeitText(r.zeit)}${a?.fahrzeug ? ` · ${a.fahrzeug.slice(0, 32)}` : ""}${r === archivBeste ? " · Bestzeit" : ""}${nassZusatz(r) && ` · ${nassZusatz(r)}`}${r.gueltig ? "" : " · ungültig"}`, r === gewaehlt);
      }));
      teile.push(g);
    }
    if (geteilterVergleich) {
      const g = neu("optgroup");
      g.label = "Geteilt";
      g.append(option("g:0", `Referenz · ${zeitText(geteilterVergleich.ref.zeit)}`, geteilterVergleich.ref === gewaehlt), option("g:1", `Runde · ${zeitText(geteilterVergleich.du.zeit)}`, geteilterVergleich.du === gewaehlt));
      teile.push(g);
    }
    // Team und GSRA-Referenz: nur als Referenz
    if (id === "vRef") for (const [art, titel] of [["team", "Team"], ["referenz", "GSRA-Referenz"]] as const) {
      const da = fremde.filter((r) => herkunft(r)?.art === art);
      if (!da.length) continue;
      const g = neu("optgroup");
      g.label = titel;
      g.append(...da.map((r) => option(`f:${fremde.indexOf(r)}`, [herkunft(r)?.wer, zeitText(r.zeit), nassZusatz(r)].filter(Boolean).join(" · "), r === gewaehlt)));
      teile.push(g);
    }
    // Geist: die optimale Runde (nur als Referenz – und nur, wenn sie schneller ist als die Bestzeit)
    if (id === "vRef" && optimal && optimal.o.gewinn > 0.0005) {
      const g = neu("optgroup");
      g.label = "Geist";
      g.append(option("o:0", `Optimale Runde · ${zeitText(optimal.o.zeit)} · aus ${optimal.o.aus} Runden`, optimal.runde === gewaehlt));
      teile.push(g);
    }
    sel.replaceChildren(...teile);
  }
  // Umschalter Geist ↔ echte Bestzeit (Wunsch 06.12.: ohne Suchen im Menü)
  const geist = $<HTMLButtonElement>("vGeist");
  const geistDa = Boolean(optimal && optimal.o.gewinn > 0.0005);
  const echteBeste = schnellsteBei(archiv.runden, gruppe(optimal?.runde)) ?? archivBeste ?? beste;
  geist.hidden = !geistDa || !echteBeste;
  const istGeist = Boolean(optimal && auswahl.ref === optimal.runde);
  geist.setAttribute("aria-pressed", String(istGeist));
  geist.textContent = istGeist ? `Echte Bestzeit ${echteBeste ? zeitText(echteBeste.zeit) : ""}`.trim() : `Geist ${optimal ? zeitText(optimal.o.zeit) : ""}`.trim();
  geist.title = istGeist
    ? "Zur echten Bestzeit wechseln"
    : `Gegen deinen Geist – beste Abschnitte aus ${optimal?.o.aus ?? 0} Runden`;
}

/** Optimale Runde (neu) zusammensetzen, wenn sich Strecke, Auto oder die gespeicherten Runden geändert haben */
function optimalAktualisieren(fahrzeug: string | null, g: Fahrbahn) {
  const gueltig = trainingsRunden(fahrzeug, g).filter((r) => r.gueltig && r.punkte.length > 50);
  const schluessel = `${archiv.strecke ?? ""}|${fahrzeug ?? ""}|${g}|${gueltig.map((r) => archiv.info.get(r)?.id ?? r.zeit).join(",")}`;
  if (optimal?.schluessel === schluessel) return;
  const alt = optimal?.runde ?? null;
  optimal = null;
  if (gueltig.length >= 2) {
    const beste = gueltig.reduce((b, r) => (r.zeit < b.zeit ? r : b));
    const info = archiv.info.get(beste);
    const o = info ? optimaleRunde(gueltig, kurvenFinden(spur(beste), info.laengeM ?? 4000)) : null;
    if (o && info) {
      const runde: Runde = {
        nr: 0, zeit: o.zeit, gueltig: true, grund: null, sprit: null, spritEnde: null, inBox: false, punkte: o.punkte, linie: o.linie,
        flaechen: (beste.flaechen ?? []).filter((f) => f.art === "randstein"),
        ...(g !== "trocken" ? { bedingungen: { sprit: null, streckeTemp: null, luftTemp: null, reifenRunden: null, naesse: nassStufe(beste.bedingungen) ?? undefined } } : {}),
      };
      // wie eine gespeicherte Runde dieser Strecke (Länge, Auto, Profil) – mit eigener Kennung, nie im Archiv
      archiv.info.set(runde, { ...info, id: -1, sitzung: "Optimal", nr: 0, zeit: o.zeit, gueltig: true, grund: null, daten: new Float32Array(0) });
      optimal = { schluessel, runde, o, fahrzeug, quellen: gueltig };
    }
  }
  if (alt) {
    archiv.info.delete(alt);
    if (auswahl.ref === alt) auswahl.ref = optimal?.runde ?? null;
    if (auswahl.x === alt) auswahl.x = null;
  }
}
/** Gespeicherte Runden dieser Strecke mit einem Auto bei gleicher Nässe (Training: optimale Runde, Konstanz, Übungsplan) */
function trainingsRunden(fahrzeug: string | null, g: Fahrbahn): Runde[] {
  return archiv.runden.filter((r) => (archiv.info.get(r)?.fahrzeug ?? null) === fahrzeug && gruppe(r) === g);
}

// Strecken und Runden finden (Wunsch 04.12.: Suchfeld, zuletzt gefahren mit Datum, Strecke und Bestzeit, „≡“ mit allen
// Runden). Aus dem Archiv bleiben nur leichte Einträge im Speicher, die Messdaten lädt erst die gewählte Strecke.
let streckenListe: StreckenKarte[] = [];
let rundenEintraege: Eintrag[] = [];
let alleStreckenOffen = false;
const STRECKEN_OHNE_SUCHE = 6;
const ZULETZT = 5;
const streckeSuche = $<HTMLInputElement>("vStreckeSuche");
const rundenDialog = $<HTMLDialogElement>("rundenDialog");
const rundenSuche = $<HTMLInputElement>("rundenSuche");
const archivId =(r: Runde | null) => (r ? archiv.info.get(r)?.id ?? null : null);
// Runden im Konto (SQL 068, Wunsch 05.12.: auf Laptop und Handy ansehen)
const kontoRundenSteuerung = kontoRundenEinrichten({ angemeldet, hinweis, geholt: () => void streckenZeigen() });
// Wunsch 06.12. („fundamental“): in der App gleicht sich das Konto von selbst ab – beim Start, nach der Anmeldung, nach
// jeder Runde und nach jeder Telemetrie-Datei (Schalter im Dialog „Runden im Konto“, Standard an)
if (!webAnsicht) {
  beiKontoWechsel(() => { if (angemeldet()) kontoRundenSteuerung.abgleichBald(); });
  if (angemeldet()) kontoRundenSteuerung.abgleichBald();
}

// Fortschritt von Woche zu Woche und Erfolge (Wunsch 23.12.) – nur echte Runden, im Rennen warten die Meldungen
const fortschritt = fortschrittEinrichten({
  zeitText, hinweis, istDemo: istDemoRunde, oeffnen: () => reiterZeigen("fortschritt"),
  imRennen: () => Boolean(status?.verbunden) && !demo.laeuft && imRennen() && !zielFlaggeGesehen,
  ton: () => { if (extras().erfolgston && funkE.lautstaerke > 0) erfolgston(funkE); },
  melden: () => extras().erfolge,
  pole: hatPole, poleKasten: (text) => poleKasten(text, aboOeffnen),
  uebungen: () => abzeichenLesen(speicherLesen(ABZEICHEN)).map((a) => Date.parse(a.datum)).filter(Number.isFinite),
  geaendert: () => zielLeisteZeigen(),
});
/** Leiste auf der Live-Seite: nächstes Zeitziel für diese Strecke (Pole-Abo) */
function zielLeisteZeigen() {
  const z = status?.verbunden && !demo.laeuft && sitzung?.strecke && sitzung.fahrzeug ? fortschritt.ziel(sitzung.strecke, sitzung.fahrzeug, jetztGruppe()) : null;
  $("lZiel").hidden = !z;
  if (!z) return;
  $("lZielZeit").textContent = kurzeZeit(z.zeit, zeitText);
  $("lZielBalken").style.width = `${Math.round(Math.max(0.04, 1 - Math.min(1, z.fehlt / (z.zeit * 0.004))) * 100)}%`;
  $("lZielInfo").textContent = `noch ${sek(z.fehlt)}${z.medaille ? ` · ${z.medaille}` : ""}`;
}

/** Kärtchen je gespeicherter Strecke; Klick lädt ihre Runden in die Auswahl */
async function streckenZeigen() {
  try {
    const liste = await alleRundenLeicht();
    fortschritt.abgleich(liste); // Telemetrie-Dateien und Runden aus dem Konto zählen mit
    streckenListe = streckenKarten(liste);
    rundenEintraege = eintraege(liste);
  } catch { /* ohne IndexedDB: nur diese Sitzung */ }
  streckenRendern();
  letzteFahrtZeigen();
  if (aktiverReiter === "bericht") berichtZeigen();
  if (rundenDialog.open) rundenDialogFuellen();
}

/** Knopf für eine gespeicherte Runde: Auto, Datum, Strecke, Zeit – Klick vergleicht sie mit der Bestzeit ihrer Strecke */
function rundenKnopf(e: Eintrag, klick: () => void): HTMLLIElement {
  const b = neu("button", "zuletzt-runde");
  b.type = "button";
  b.title = e.fahrzeug ? `${e.fahrzeug} – mit der Bestzeit vergleichen` : "Mit der Bestzeit vergleichen";
  b.append(autoFotoBauen(e.fahrzeug) ?? neu("span", "auto-foto"), neu("span", "zuletzt-datum", datumKurz(e.datum)), neu("strong", "", e.strecke), neu("span", "zuletzt-zeit", zeitText(e.zeit)),
    neu("small", e.bestzeit ? "bestzeit" : e.gueltig ? "" : "ungueltig", [e.bestzeit ? "Bestzeit" : e.gueltig ? e.fahrzeug ?? "" : "ungültig", e.nass].filter(Boolean).join(" · ")));
  b.addEventListener("click", klick);
  const li = neu("li");
  li.append(b);
  return li;
}
/** Von „Live“, „Runden“ oder „Bericht“ aus: Runde im Vergleich öffnen */
function rundeOeffnen(e: Eintrag) {
  reiterZeigen("vergleich");
  void rundeAusArchiv(e.strecke, e.id, "x");
}

// Ohne laufende Sitzung (23.12.): „Live“, „Runden“ und „Bericht“ zeigen die letzte gespeicherte Fahrt statt leerer Anzeigen
let fahrt: Fahrt | null = null;
let fahrtZeichen = "";
function letzteFahrtZeigen() {
  const f = webAnsicht || zaehler.runden.length ? null : letzteFahrt(rundenEintraege.filter((e) => !istDemoRunde(e)));
  const zeichen = f ? `${f.strecke}|${f.fahrzeug}|${f.datum}|${f.runden.length}|${rundenEintraege.length}|${streckenListe.length}` : "";
  if (zeichen === fahrtZeichen) return;
  fahrtZeichen = zeichen;
  fahrt = f;
  for (const s of ["live", "runden"]) document.querySelector<HTMLElement>(`[data-seite="${s}"]`)?.classList.toggle("mit-fahrt", Boolean(f));
  $("lLetzteFahrt").hidden = $("rLetzte").hidden = !f;
  if (!f) {
    $("lLetzteFahrt").replaceChildren();
    $("rLetzte").replaceChildren();
    return;
  }
  // Runden: die letzten zehn aus dem Archiv
  const ul = neu("ul", "zuletzt-liste");
  ul.append(...rundenEintraege.slice(0, 10).map((e) => rundenKnopf(e, () => rundeOeffnen(e))));
  $("rLetzte").replaceChildren(neu("h2", "", "Zuletzt gespeichert"), ul);

  // Live: letzte Fahrt groß, daneben die anderen Strecken
  const karte = neu("div", "karte fahrt-karte");
  const bild = autoFotoBauen(f.fahrzeug, "fahrt-auto");
  const text = neu("div", "fahrt-text");
  text.append(neu("span", "live-warten-marke", "Deine letzte Fahrt"), neu("h2", "", f.strecke), neu("p", "", [f.fahrzeug, datumKurz(f.datum)].filter(Boolean).join(" · ")));
  const werte = neu("dl", "fahrt-werte");
  const wert = (name: string, zahlText: string, klasse = "") => {
    const d = neu("div", klasse);
    d.append(neu("dt", "", name), neu("dd", "", zahlText));
    werte.append(d);
  };
  const gueltig = f.runden.filter((e) => e.gueltig).length;
  wert("Schnellste Runde", f.beste ? zeitText(f.beste.zeit) : "–", "gelb");
  if (f.beste && f.bestzeit != null) wert("Zu deiner Bestzeit", f.beste.zeit <= f.bestzeit ? "Bestzeit" : `+${zahl(f.beste.zeit - f.bestzeit, 3)} s`, f.beste.zeit <= f.bestzeit ? "gut" : "");
  wert("Runden", gueltig === f.runden.length ? String(gueltig) : `${gueltig} von ${f.runden.length} gültig`);
  const knoepfe = neu("div", "fahrt-knoepfe");
  const ansehen = neu("button", "knopf", "Fahrt ansehen"), bericht = neu("button", "knopf leise", "Bericht");
  ansehen.type = bericht.type = "button";
  // die neueste gültige Runde gegen die Bestzeit – ist sie selbst die Bestzeit, wählt der Vergleich eine passende zweite
  const x = f.runden.find((e) => e.gueltig && e !== f.beste) ?? f.beste ?? f.runden[0];
  ansehen.addEventListener("click", () => rundeOeffnen(x));
  bericht.addEventListener("click", () => reiterZeigen("bericht"));
  knoepfe.append(ansehen, bericht);
  // Layout nur, wenn es noch dieselbe Strecke wie in der letzten Sitzung ist; Nässe der letzten Runde
  const anker = setupAnker(f.fahrzeug ?? "", streckeOhneSim(f.strecke), sitzung?.strecke === f.strecke ? sitzung.variante : null, f.runden[0]?.nass ?? "trocken", SIMS[simDerStrecke(f.strecke)].hub);
  if (anker) {
    const setups = neu("button", "knopf leise", "Passende Setups");
    setups.type = "button";
    setups.title = "Setups für dieses Auto, diese Strecke zuerst";
    setups.addEventListener("click", () => webBereichZeigen("setups.html", anker));
    knoepfe.append(setups);
  }
  karte.append(...(bild ? [bild] : []), text, werte, knoepfe);
  const andere = streckenListe.filter((k) => k.strecke !== f.strecke && !istDemoRunde(k)).slice(0, 4).map((k) => {
    const b = neu("button", "strecke-karte");
    b.type = "button";
    b.append(neu("strong", "", k.strecke), neu("span", "strecke-zeit", k.beste ? zeitText(k.beste) : "–"), neu("small", "", `${k.runden} ${k.runden === 1 ? "Runde" : "Runden"}${k.besteAuto ? ` · ${k.besteAuto}` : ""}`));
    b.addEventListener("click", () => { reiterZeigen("vergleich"); void streckeWaehlen(k.strecke); });
    return b;
  });
  const reihe = neu("div", "strecken-karten");
  reihe.append(...andere);
  $("lLetzteFahrt").replaceChildren(karte, ...(andere.length ? [neu("h3", "fahrt-titel", "Weitere Strecken"), reihe] : []));
}

/** Gespeicherte Runde in den Vergleich: ihre Strecke laden (falls nötig) und als Referenz bzw. deine Runde setzen */
async function rundeAusArchiv(strecke: string, id: number, rolle: "ref" | "x") {
  if (archiv.strecke !== strecke) await streckeWaehlen(strecke);
  else await streckeBereit;
  const r = archiv.runden.find((x) => archiv.info.get(x)?.id === id);
  if (!r) return;
  if (rolle === "ref") {
    auswahl.ref = r;
    if (auswahl.x === r) auswahl.x = null;
  } else {
    auswahl.x = r;
    if (auswahl.ref === r) auswahl.ref = null;
  }
  zoom = null;
  vergleichZeigen();
  zuletztZeigen();
}

/** Zuletzt gefahren: die neuesten Runden aller Strecken – Klick vergleicht sie mit der Bestzeit ihrer Strecke */
function zuletztZeigen() {
  const box = $("vZuletzt");
  const such = streckeSuche.value.trim();
  const liste = rundenEintraege.filter((e) => passt(such, e.strecke, e.fahrzeug)).slice(0, ZULETZT);
  box.hidden = !liste.length;
  if (!liste.length) {
    box.replaceChildren();
    return;
  }
  const xId = archivId(auswahl.x);
  const ul = neu("ul", "zuletzt-liste");
  for (const e of liste) {
    const li = rundenKnopf(e, () => void rundeAusArchiv(e.strecke, e.id, "x"));
    li.firstElementChild?.setAttribute("aria-current", String(e.id === xId));
    ul.append(li);
  }
  box.replaceChildren(neu("h4", "", such ? "Passende Runden" : "Zuletzt gefahren"), ul);
}

function streckenRendern() {
  const box = $("vStrecken");
  zuletztZeigen();
  const karten = streckenListe;
  if (!karten.length) {
    box.replaceChildren(neu("p", "hinweis", webAnsicht
      ? (angemeldet()
        ? "Noch keine Runden in deinem Konto. In der GSRA-App am PC: Vergleich › „Runden im Konto …“ – neue Runden kommen dann von selbst hierher."
        : anmeldeText("Melde dich oben rechts an – dann erscheinen hier deine Runden aus dem Konto (hochgeladen von der GSRA-App am PC)."))
      : "Noch keine gespeicherten Runden – nach jeder Runde (auch in der Demo) landet sie hier, sortiert nach Strecke."));
    return;
  }
  // ohne Suche nur die zuletzt gefahrenen Strecken (die gewählte immer), der Rest über die Suche, „weitere“ oder „≡“
  const such = streckeSuche.value.trim();
  const treffer = karten.filter((k) => passt(such, k.strecke, ...k.autos));
  let zeigen = such || alleStreckenOffen ? treffer : treffer.slice(0, STRECKEN_OHNE_SUCHE);
  const gewaehlt = treffer.find((k) => k.strecke === archiv.strecke);
  if (gewaehlt && !zeigen.includes(gewaehlt)) zeigen = [...zeigen, gewaehlt];
  const elemente: HTMLElement[] = zeigen.map((k) => {
    const an = k.strecke === archiv.strecke;
    const b = neu("button", `strecke-karte${an ? " aktiv" : ""}`);
    b.type = "button";
    b.setAttribute("role", "listitem");
    b.setAttribute("aria-pressed", String(an));
    b.title = an ? "Runden ausblenden" : "Runden dieser Strecke";
    b.append(neu("strong", "", k.strecke), neu("span", "strecke-zeit", k.beste ? zeitText(k.beste) : "–"),
      neu("small", "", `${k.runden} ${k.runden === 1 ? "Runde" : "Runden"}${k.besteAuto ? ` · ${k.besteAuto}` : ""} · zuletzt ${datumKurz(k.zuletzt)}`));
    b.addEventListener("click", () => void streckeWaehlen(an ? null : k.strecke));
    return b;
  });
  if (!treffer.length) elemente.push(neu("p", "hinweis", `Keine Strecke passt zu „${such}“.`));
  else if (treffer.length > zeigen.length) {
    const mehr = neu("button", "knopf leise strecken-mehr", `+ ${treffer.length - zeigen.length} weitere ${treffer.length - zeigen.length === 1 ? "Strecke" : "Strecken"}`);
    mehr.type = "button";
    mehr.addEventListener("click", () => { alleStreckenOffen = true; streckenRendern(); });
    elemente.push(mehr);
  }
  if (archiv.strecke && gewaehlt) {
    const weg = neu("button", "knopf leise strecke-loeschen", "Gespeicherte Runden dieser Strecke löschen");
    weg.type = "button";
    let sicher = false;
    weg.addEventListener("click", () => {
      if (!sicher) {
        sicher = true;
        weg.textContent = `Wirklich alle Runden von „${archiv.strecke}“ löschen? Nochmal klicken.`;
        window.setTimeout(() => { sicher = false; weg.textContent = "Gespeicherte Runden dieser Strecke löschen"; }, 5000);
        return;
      }
      const s = archiv.strecke;
      if (s) void streckeLoeschen(s).then(() => { fortschritt.streckeWeg(s); return streckeWaehlen(null); }).then(() => hinweis(`Gespeicherte Runden von „${s}“ gelöscht.`, "ok"));
    });
    elemente.push(weg);
    // eigenen Beitrag zum gemeinsamen Streckenprofil zurückziehen (der Server rechnet das gemeinsame Profil neu)
    const gp = gemeinsam.p;
    if (gp && gp.strecke === archiv.strecke && gp.eigenerBeitrag) {
      const zurueck = neu("button", "knopf leise strecke-loeschen", "Geteiltes Streckenprofil zurückziehen");
      zurueck.type = "button";
      zurueck.title = `Gemeinsames Profil aus ${gp.beitraege} ${gp.beitraege === 1 ? "Beitrag" : "Beiträgen"} – deiner wird herausgenommen`;
      zurueck.addEventListener("click", () => {
        const s = gp.strecke;
        zurueck.disabled = true;
        teilenSetzen(false);
        if (ibtTeilen) ibtTeilen.checked = false;
        void gemeinsamZurueckziehen(s)
          .then(() => gemeinsamHolen(s, gp.laengeM, true))
          .then(() => {
            hinweis(`Dein Streckenprofil von „${s}“ ist zurückgezogen. Teilen ist ausgeschaltet (wieder an: „Telemetrie-Datei übernehmen …“).`, "ok");
            void streckenZeigen();
          }, (err: unknown) => {
            zurueck.disabled = false;
            hinweis(`Nicht zurückgezogen: ${err instanceof Error ? err.message : String(err)}`, "fehler");
          });
      });
      elemente.push(zurueck);
    }
  }
  box.replaceChildren(...elemente);
}
streckeSuche.addEventListener("input", () => {
  alleStreckenOffen = false;
  streckenRendern();
});

/** Streckenliste ein-/ausklappen (Wunsch 05.12.: „weniger scrollen“). null = von selbst: zu, sobald ein Vergleich
 *  läuft; offen beim Suchen. Ein Klick auf den Knopf gilt, bis die Seite neu geladen wird. */
let streckenOffen: boolean | null = null;
function streckenBereichZeigen() {
  const auf = streckeSuche.value.trim() !== "" || (streckenOffen ?? !(auswahl.ref && auswahl.x));
  document.querySelector(".strecken-bereich")?.classList.toggle("zu", !auf);
  const knopf = $("vStreckenAuf");
  knopf.setAttribute("aria-expanded", String(auf));
  knopf.title = auf ? "Streckenliste einklappen" : "Strecken und letzte Runden";
  $("vStreckenAufText").textContent = auf ? "Strecken ausblenden" : "Strecken zeigen";
}
$("vStreckenAuf").addEventListener("click", () => {
  streckenOffen = $("vStreckenAuf").getAttribute("aria-expanded") !== "true";
  streckenBereichZeigen();
});
streckeSuche.addEventListener("input", streckenBereichZeigen);

// Aufklapp-Menüs („Weitere“): zu nach der Wahl, beim Klick daneben und mit Esc
document.addEventListener("click", (e) => {
  const ziel = e.target instanceof Element ? e.target : null;
  for (const m of document.querySelectorAll<HTMLDetailsElement>("details.mehr[open]")) if (!ziel?.closest("summary") || !m.contains(ziel)) m.open = false;
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  for (const m of document.querySelectorAll<HTMLDetailsElement>("details.mehr[open]")) { m.open = false; m.querySelector("summary")?.focus(); }
});

// „≡ Alle Runden“: jede gespeicherte Runde nach Strecke, je Runde „Referenz“ oder „Du“ – der Dialog bleibt offen, damit
// man beide wählen kann; höchstens 400 Zeilen auf einmal (sonst die Suche eingrenzen)
function rundenDialogFuellen() {
  const such = rundenSuche.value.trim();
  const gruppen = nachStrecke(rundenEintraege.filter((e) => passt(such, e.strecke, e.fahrzeug)));
  const refId = archivId(auswahl.ref), xId = archivId(auswahl.x);
  const teile: HTMLElement[] = [];
  let zeilen = 0;
  const wahl = (text: string, art: "ref" | "du", an: boolean, e: Eintrag) => {
    const k = neu("button", `wahl-knopf ${art}`, text);
    k.type = "button";
    k.setAttribute("aria-pressed", String(an));
    k.title = art === "ref" ? "Als Referenz nehmen" : "Als deine Runde nehmen";
    k.addEventListener("click", () => void rundeAusArchiv(e.strecke, e.id, art === "ref" ? "ref" : "x").then(rundenDialogFuellen));
    return k;
  };
  for (const g of gruppen) {
    if (zeilen >= 400) break;
    const kopf = neu("h3", "runden-strecke");
    kopf.append(neu("span", "", g.strecke), neu("small", "", `${g.runden.length} ${g.runden.length === 1 ? "Runde" : "Runden"}`));
    const ul = neu("ul", "runden-zeilen");
    for (const e of g.runden.slice(0, 400 - zeilen)) {
      zeilen++;
      const li = neu("li", e.id === refId ? "ist-ref" : e.id === xId ? "ist-du" : "");
      const info = neu("span", "runden-info");
      info.append(neu("strong", "", zeitText(e.zeit)), neu("small", "", `${datumKurz(e.datum)}${e.fahrzeug ? ` · ${e.fahrzeug}` : ""}`));
      li.append(info);
      if (e.nass) li.append(neu("span", "marke nass", e.nass));
      if (e.bestzeit) li.append(neu("span", "marke bestzeit", "Bestzeit"));
      else if (!e.gueltig) li.append(neu("span", "marke ungueltig", "ungültig"));
      li.append(wahl("Referenz", "ref", e.id === refId, e), wahl("Du", "du", e.id === xId, e));
      ul.append(li);
    }
    teile.push(kopf, ul);
  }
  if (!gruppen.length) teile.push(neu("p", "hinweis", rundenEintraege.length ? "Keine Runde passt zur Suche." : "Noch keine gespeicherten Runden."));
  else if (zeilen >= 400) teile.push(neu("p", "hinweis", "Mehr als 400 Runden – grenz die Suche ein, um den Rest zu sehen."));
  $("rundenListe").replaceChildren(...teile);
}
$("vAlleRunden").addEventListener("click", () => {
  rundenSuche.value = streckeSuche.value;
  rundenDialogFuellen();
  rundenDialog.showModal();
  if (!matchMedia("(pointer: coarse)").matches) rundenSuche.focus();
});
rundenSuche.addEventListener("input", rundenDialogFuellen);
$("rundenZu").addEventListener("click", () => rundenDialog.close());

/** Läuft noch das Laden einer Strecke? Die zuletzt angeklickte gilt – sonst mischten sich die Runden zweier Strecken (Fund 31.12.) */
let streckenWahl = 0, streckeBereit: Promise<void> = Promise.resolve();
const streckeWaehlen = (strecke: string | null): Promise<void> => (streckeBereit = streckeLaden(strecke, ++streckenWahl));
async function streckeLaden(strecke: string | null, wahl: number): Promise<void> {
  if (geteilterVergleich) {
    geteilterVergleich = null;
    geteiltAnsicht?.beenden();
  }
  fremdeWeg();
  archiv.strecke = strecke;
  archiv.runden = [];
  archiv.info.clear();
  optimal = null;
  archiv.profil = null;
  archivKarten.clear();
  if (strecke) {
    const da = await rundenDerStrecke(strecke).catch(() => [] as ArchivRunde[]);
    if (wahl !== streckenWahl) return;
    for (const a of da) {
      const r = alsRunde(a);
      archiv.runden.push(r);
      archiv.info.set(r, a);
    }
    // Kurvennummern: noch nie hier gefahren, seit die App sie sich merkt? Dann aus den gespeicherten Runden
    const L = archiv.runden.map((r) => archiv.info.get(r)?.laengeM).find((x) => x);
    if (L && !kurvenDerStrecke(strecke, L)) kurvenLernen(strecke, L, sitzung?.strecke === strecke ? sitzung.kurvenAnzahl : null, archiv.runden);
    // Streckenprofil aus einer Telemetrie-Datei (Höhen, Randsteine, Breite) – falls schon übernommen
    const profil = await profilLaden(strecke).catch(() => null);
    if (wahl !== streckenWahl) return;
    archiv.profil = profil;
  }
  messStandZeigen();
  auswahl = { ref: null, x: null };
  zoom = null;
  void streckenZeigen();
  vergleichZeigen();
}

// Telemetrie-Datei (.ibt) übernehmen (Wunsch 04.12.): selbst gewählt → danach die Strecke der Datei zeigen; automatisch
// → nur die Streckenliste auffrischen (und die gezeigte Strecke, falls es dieselbe ist) und kurz Bescheid geben
const ibtDialog = ibtDialogEinrichten({
  istApp,
  fertig: async (e, still) => {
    reifenStint.ausDatei(e.stints);
    setups.schreiben({ strecke: e.strecke, auto: e.fahrzeug }, e.setup, e.setupRunden);
    if (!e.schonDa) kontoRundenSteuerung.abgleichBald(); // neue Runden aus der Datei auch ins Konto
    if (!still) {
      await streckeWaehlen(e.strecke);
      hinweis(ergebnisText(e), "ok");
      if (e.profil && !e.schonDa) void profilTeilen(e.strecke, true);
      return;
    }
    if (e.schonDa) return;
    if (archiv.strecke === e.strecke) await streckeWaehlen(e.strecke);
    else void streckenZeigen();
    hinweis(`Telemetrie-Datei übernommen – ${ergebnisText(e)}`, "ok");
    if (e.profil) void profilTeilen(e.strecke, false);
  },
});
/** Nach dem Übernehmen: das eigene Streckenprofil teilen (abschaltbar im Dialog) und das gemeinsame neu laden. Der Server
 *  prüft Form, Länge und Lage und ersetzt nur den eigenen Beitrag; Fehler beim automatischen Übernehmen bleiben leise. */
async function profilTeilen(strecke: string, laut: boolean) {
  if (!angemeldet() || !teilenAn() || demo.laeuft) return;
  const p = await profilLaden(strecke).catch(() => null);
  if (!p) return;
  try {
    const n = await gemeinsamTeilen(p);
    if (laut) hinweis(`Streckenprofil geteilt – das gemeinsame Profil von „${strecke}“ besteht jetzt aus ${n} ${n === 1 ? "Beitrag" : "Beiträgen"}.`, "ok");
  } catch (err) {
    if (laut) hinweis(`Streckenprofil nicht geteilt: ${err instanceof Error ? err.message : String(err)}`, "fehler");
    return;
  }
  await gemeinsamHolen(strecke, p.laengeM, true);
}
const ibtTeilen = document.getElementById("ibtTeilen") as HTMLInputElement | null;
if (ibtTeilen) {
  ibtTeilen.checked = teilenAn();
  ibtTeilen.addEventListener("change", () => teilenSetzen(ibtTeilen.checked));
}
$("vIbtKnopf").addEventListener("click", () => ibtDialog.oeffnen());
// automatisch: neue Dateien aus Dokumente\iRacing\telemetry, nie während iRacing läuft (dann wird gefahren oder gleich
// gefahren – das Lesen großer Dateien soll nichts stören), nicht in der Demo
if (istApp) {
  const ibtAuto = new IbtAuto({
    liste: async () => (await import("@tauri-apps/api/core")).invoke<TelemetrieDatei[]>("ibt_liste"),
    uebernehmen: async (d) => {
      const { invoke } = await import("@tauri-apps/api/core");
      return !!(await ibtDialog.uebernehmen(() => invoke<ArrayBuffer>("ibt_datei", { name: d.name }), d.name, { still: true }));
    },
    darf: () => status?.verbunden !== true && !demo.laeuft && !ibtDialog.beschaeftigt(),
  });
  ibtAuto.start();
}
// Strecke von selbst vermessen (vermessen.ts): Aufzeichnung in iRacing einschalten, bis die Strecke gut gemessen ist
const vermesser = new Vermesser();
let vermessBasis: { strecke: string; runden: number } | null = null, vermessStart = 0, vermessLaedt = false, vermessHinweis = false;
/** Runden im gespeicherten Profil – Profile ohne Querneigung (vor 22.12.) dürfen noch einmal ergänzt werden */
async function vermessBasisLaden(strecke: string) {
  if (vermessLaedt) return;
  vermessLaedt = true;
  const p = await profilLaden(strecke).catch(() => null);
  vermessBasis = { strecke, runden: p ? (p.quer || p.runden >= 2 * GENUG_RUNDEN ? p.runden : Math.min(p.runden, GENUG_RUNDEN / 2)) : 0 };
  vermessLaedt = false;
}
const vermessText = (): string => {
  const z = letztesFeld?.zustand;
  if (z?.aufzeichnungAn == null) return `– (liefert ${simName()} nicht)`;
  return `${z.aufzeichnungAn ? (z.aufzeichnungLaeuft ? "wird geschrieben" : "eingeschaltet") : "aus"}${vermesser.selbst ? " – von der App" : ""}`;
};
if (istApp) {
  window.setInterval(() => {
    if (demo.laeuft || wiedergabe.laeuft || !istIracing()) return; // nur iRacing schreibt Telemetrie-Dateien
    const strecke = sitzung?.strecke ?? null, verbunden = status?.verbunden === true;
    if (verbunden && strecke && vermessBasis?.strecke !== strecke) return void vermessBasisLaden(strecke);
    if (zaehler.runden.length < vermessStart) vermessStart = 0; // neue Sitzung, die Rundenliste beginnt von vorn
    const neueRunden = vermesser.selbst ? zaehler.runden.length - vermessStart : 0;
    const tat = vermesser.schritt({
      verbunden, strecke, imAuto: zaehler.jetzt?.aufStrecke === true, an: letztesFeld?.zustand?.aufzeichnungAn ?? null,
      profilRunden: vermessBasis?.runden ?? 0, neueRunden,
    }, vermessenAn(), Date.now());
    if (!verbunden) vermessBasis = null; // nach der Fahrt kommt die neue Datei dazu
    if (!tat) return;
    if (tat === "hinweis") {
      vermessHinweis = true;
      messStandZeigen();
      return hinweis("Diese Strecke ist noch nicht ganz vermessen. Drück im Auto Alt+L, dann zeichnet iRacing sie auf.", "fehler");
    }
    if (tat === "ein") vermessStart = zaehler.runden.length;
    else if (vermessBasis) vermessBasis.runden += neueRunden; // schon mitgeschrieben: beim nächsten Einsteigen nicht noch einmal
    void import("@tauri-apps/api/core").then(({ invoke }) => invoke("iracing_aufzeichnung", { an: tat === "ein" })).catch(() => { /* der Hinweis folgt von selbst */ });
  }, 1000);
}
/** Unter den Strecken: wie gut ist die gewählte Strecke gemessen? */
function messStandZeigen() {
  const e = document.getElementById("vMessStand");
  if (!e) return;
  const profil = vKarteDaten?.profil && vKarteDaten.profil.strecke === archiv.strecke ? vKarteDaten.profil : archiv.profil;
  const text = messStand(profil);
  const fehlt = !profil && archiv.strecke ? "Höhen und genaue Form dieser Strecke fehlen noch." : "";
  const weg = !istApp || simDerStrecke(archiv.strecke) !== "iracing" ? "" : vermessHinweis || !vermessenAn() ? "Schalte im Auto mit Alt+L die Aufzeichnung ein, dann misst die App den Rest." : "Beim nächsten Fahren misst die App den Rest von selbst.";
  const fertig = profil?.quer && (profil.seiten?.gemessen ?? 0) > 0.9;
  e.textContent = [text || fehlt, (text || fehlt) && !fertig ? weg : ""].filter(Boolean).join(" ");
  e.hidden = !e.textContent;
}
const ibtVermessen = document.getElementById("ibtVermessen") as HTMLInputElement | null;
if (ibtVermessen) {
  ibtVermessen.checked = vermessenAn();
  ibtVermessen.addEventListener("change", () => {
    vermessenSetzen(ibtVermessen.checked);
    messStandZeigen();
  });
}
// Entwicklung: ?ibt=datei.ibt übernimmt eine Telemetrie-Datei aus privat-testdaten/
if ((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV) {
  const name = new URLSearchParams(location.search).get("ibt");
  if (name && /^[\w.-]+\.ibt$/.test(name)) {
    void ibtDialog.uebernehmen(() => fetch(`/__privat/${encodeURIComponent(name)}`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`)))), name);
  }
}

function archivKarte(r: Runde): Karte | null {
  if (!archivKarten.has(r)) archivKarten.set(r, karteBauen(r.punkte));
  return archivKarten.get(r) ?? null;
}

// Renningenieur erklärt den Vergleich (Wunsch 26.11.) – im Chat, danach sind Rückfragen möglich
let vergleichFuerKi: Record<string, unknown> | null = null;
/** Warum der Zeitunterschied zweier Runden nichts über die Fahrweise sagt: andere Nässe oder andere Fahrzeugklasse; null = vergleichbar */
function nichtVergleichbar(ref: Runde, x: Runde): { titel: string; text: string; was: string; kurz: string; ki: string } | null {
  const m = gemischt(ref, x);
  if (m) return { ...m, was: "Andere Nässe", kurz: "Verschiedene Nässe – der Unterschied ist kein Maß für deine Fahrweise.", ki: "Zeitunterschiede kommen vom Wetter: keine Fahrtipps daraus ableiten." };
  const p = autoPaar(autoDerRunde(ref), autoDerRunde(x));
  return p?.gleich === false ? { titel: p.titel, text: p.text, was: "Andere Klasse", kurz: "Verschiedene Klassen – der Unterschied kommt vor allem vom Auto.", ki: "Die Autos gehören zu verschiedenen Klassen: keine Fahrtipps aus dem Zeitunterschied ableiten." } : null;
}
/** Vergleich zweier Runden; bei verschiedener Nässe oder Klasse ohne Ursachen und Ratschläge */
function rundenVergleich(ref: Runde, x: Runde, l: number): Vergleich {
  const v = vergleichen(spurFein(ref), spurFein(x), l), misch = nichtVergleichbar(ref, x);
  return misch ? ohneRat(v, misch, misch.was) : v;
}
/** Stärken zweier Autos bei dir: aus den bis zu fünf schnellsten Runden je Auto bei gleicher Nässe (autoklasse.ts) */
let autoBildLetztes: { schluessel: string; saetze: string[]; paare: number } | null = null;
function autoVergleich(ref: Runde, x: Runde, kurven: Kurve[], l: number): { saetze: string[]; paare: number } | null {
  const a = autoDerRunde(ref), b = autoDerRunde(x);
  if (!a || !b || a === b || gemischt(ref, x) || herkunft(ref)) return null; // Stärken der Autos nur, wenn du beide gefahren bist
  const g = gruppe(x), alle = [...new Set([ref, x, ...archiv.runden, ...zaehler.runden])];
  const von = (auto: string) => alle.filter((r) => r !== optimal?.runde && r.gueltig && r.punkte.length > 200 && gruppe(r) === g && autoDerRunde(r) === auto).sort((p, q) => p.zeit - q.zeit).slice(0, 5);
  const la = von(a), lb = von(b), schluessel = `${archiv.strecke}|${a}|${b}|${g}|${[...la, ...lb].map((r) => r.zeit).join(",")}|${kurvenZeichen(kurven)}|${tempoName()}`;
  if (autoBildLetztes?.schluessel === schluessel) return autoBildLetztes;
  const bild = autoBild(la.map(spur), lb.map(spur), kurven, l);
  if (!bild.paare) return null;
  autoBildLetztes = { schluessel, saetze: autoSaetze(bild, a, b), paare: bild.paare };
  return autoBildLetztes;
}
function vergleichLage(): Record<string, unknown> | null {
  const { ref, x } = auswahl;
  if (!ref || !x || ref === x) return null;
  const l = vLaenge(), misch = nichtVergleichbar(ref, x);
  const v = rundenVergleich(ref, x, l), paar = autoPaar(autoDerRunde(ref), autoDerRunde(x));
  // je Kurve in Hundertsteln (Wunsch 05.12.): wo genau – beim Bremsen bis zum Scheitel oder am Ausgang – und warum
  const genau = (b: Befund) => ({
    einfahrt_s: runden3(b.einfahrt), ausfahrt_s: runden3(b.ausfahrt),
    bremst_frueher_m: b.bremsDiffM != null ? Math.round(b.bremsDiffM * 10) / 10 : null,
    scheitel_diff_kmh: Math.round(b.scheitelDiffKmh * 10) / 10,
    vollgas_spaeter_m: b.gasDiffM != null ? Math.round(b.gasDiffM * 10) / 10 : null,
  });
  return {
    strecke: archiv.info.get(ref)?.strecke ?? sitzung?.strecke ?? null,
    ...(misch ? { nicht_vergleichbar: `${misch.titel}. ${misch.ki}` } : {}),
    ...(paar ? { autos: { referenz: paar.ref, deine_runde: paar.du, klasse: paar.klasse, gleiche_klasse: paar.gleich, staerken: autoVergleich(ref, x, v.kurven, l)?.saetze ?? null } } : {}),
    referenz: { runde: rundeBeschreiben(ref), zeit_s: runden3(ref.zeit), gueltig: ref.gueltig, wetter: rundenWetter(ref.bedingungen, (a) => ortFuer(a, "de")),
      ...(herkunft(ref) ? { gefahren_von: herkunft(ref)!.art === "team" ? `${herkunft(ref)!.wer} aus dem Team` : "einer anderen Person (anonym), Lenkung und Fahrlinie unbekannt" } : {}) },
    deine_runde: { runde: rundeBeschreiben(x), zeit_s: runden3(x.zeit), gueltig: x.gueltig, wetter: rundenWetter(x.bedingungen, (a) => ortFuer(a, "de")) },
    unterschied_s: runden3(x.zeit - ref.zeit),
    zusammenfassung: v.zusammenfassung.slice(0, 400),
    groesste_verluste: v.befunde.slice(0, 4).map((b) => ({ stelle: kurvenName(b.kurve, l), verlust_s: runden3(b.verlust), ...genau(b), ursachen: b.ursachen.slice(0, 2), tipp: b.tipp.slice(0, 180) })),
    hier_schneller: v.staerken.slice(0, 3).map((b) => ({ stelle: kurvenName(b.kurve, l), gewinn_s: runden3(Math.abs(b.verlust)), ...genau(b) })),
    // alle Kurven kurz: Zeit je Kurve in Tausendsteln (wird es insgesamt zu viel, fällt diese Liste zuerst weg – ki.ts)
    alle_kurven: v.alle.slice(0, 30).map((b) => `${kurveText(b.kurve)}: ${sekunden(b.verlust)} (Ein ${sekunden(b.einfahrt)}, Aus ${sekunden(b.ausfahrt)})`.replace(/ s\b/g, "")),
    // Training (Wunsch 05.12.): Unter-/Übersteuern deiner Runde, Konstanz je Kurve, optimale Runde aus deinen Abschnitten
    ...trainingFuerKi(v, x),
  };
}
function trainingFuerKi(v: Vergleich, x: Runde): Record<string, unknown> {
  const f = verhaltenFuer(x, v.kurven, auswahl.ref);
  const d = trainingDaten(x, v.kurven), h = auswahl.ref && pole() ? haftungFuer(auswahl.ref, x) : null;
  const fw = auswahl.ref && pole() ? fahrwerkFuer(auswahl.ref, x, v.kurven, vLaenge()) : null;
  return {
    haftung: h && auswahl.ref ? haftungFuerKi(haftungsBild(v.kurven, h.ref, h.du, h.gRef, h.gDu, haftungGleich(auswahl.ref, x))) : null,
    fahrwerk: fw?.duWerte ? fahrwerkFuerKi(fw.duWerte, fw.refWerte, fw.saetze, fw.worte) : null,
    // je Kurve kurze Felder statt eines langen Satzes
    fahrverhalten: f.kalibriert ? f.kurven.slice(0, 4).map(verhaltenFuerKi) : null,
    konstanz: d?.konstanz.length ? d.konstanz.slice(0, 3).map(konstanzSatz) : null,
    ideallinie: idealFuerKi(x),
    optimale_runde: d?.opt ? { zeit_s: runden3(d.opt.zeit), schneller_als_bestzeit_s: runden3(d.opt.gewinn), aus_runden: d.opt.aus } : null,
  };
}
/** Anteil der Kurven auf der Ideallinie und die Stellen, an denen die Runde am weitesten daneben war */
function idealFuerKi(x: Runde): Record<string, unknown> | null {
  const du = linieBewerten(x)?.t, r = auswahl.ref ? linieBewerten(auswahl.ref)?.t : null;
  if (!du) return null;
  return {
    in_kurven_auf_der_linie_prozent: Math.round(du.anteil * 100), referenz_prozent: r ? Math.round(r.anteil * 100) : null,
    am_weitesten_daneben: [...du.kurven].sort((a, b) => a.anteil - b.anteil).filter((k) => k.anteil < 0.95).slice(0, 3)
      .map((k) => `${kurveText(k.kurve)}: ${treueSatz(k, wegText(k.groessterM, 1))}`),
  };
}
$("vKi").addEventListener("click", () => {
  const lage = vergleichLage();
  if (!lage) {
    hinweis("Wähle zuerst zwei verschiedene Runden.", "fehler");
    return;
  }
  vergleichFuerKi = lage;
  reiterZeigen("chat");
  if (angemeldet() && kiVerfuegbar()) {
    void chat?.senden("Erklär mir diesen Vergleich: Wo verliere ich die meiste Zeit, warum, und wie hole ich sie mir zurück?");
    return;
  }
  // Ohne KI: die Auswertung der App als Nachricht, mit Hinweis auf die ausführliche Erklärung
  const schonGesagt = new Set<string>();
  const verluste = (lage.groesste_verluste as { stelle: string; verlust_s: number | null; tipp: string }[])
    .map((b) => {
      const tipp = schonGesagt.has(b.tipp) ? "" : ` – ${b.tipp}`; // gleicher Tipp nur einmal
      schonGesagt.add(b.tipp);
      return `${b.stelle}: ${zahl(b.verlust_s ?? 0, 2)} s${tipp}${tipp ? "" : "."}`;
    });
  chat?.melden([String(lage.zusammenfassung), ...verluste,
    angemeldet() ? "" : kontoOffline() ? "Ausführlich erkläre ich es dir, sobald die Verbindung zur GSRA wieder steht."
      : "Angemeldet erklärt dir dein KI-Renningenieur das ausführlich, und du kannst nachfragen."].filter(Boolean).join(" "), "nachbesprechung");
});

for (const id of ["vRef", "vX"] as const) {
  $<HTMLSelectElement>(id).addEventListener("change", (e) => {
    const [art, nr] = (e.target as HTMLSelectElement).value.split(":");
    const r = (art === "g" ? (nr === "0" ? geteilterVergleich?.ref : geteilterVergleich?.du) : art === "o" ? optimal?.runde : art === "f" ? fremde[Number(nr)] : art === "a" ? archiv.runden[Number(nr)] : zaehler.runden[Number(nr)]) ?? null;
    if (id === "vRef") auswahl.ref = r;
    else auswahl.x = r;
    zoom = null;
    vergleichZeigen();
    zuletztZeigen();
  });
}
$("vGeist").addEventListener("click", () => {
  if (!optimal) return;
  if (auswahl.ref === optimal.runde) {
    auswahl.ref = schnellsteBei(archiv.runden, gruppe(optimal.runde)) ?? schnellsteBei(archiv.runden, "trocken") ?? zaehler.beste;
  } else auswahl.ref = optimal.runde;
  if (auswahl.x === auswahl.ref) auswahl.x = null;
  zoom = null;
  vergleichZeigen();
  zuletztZeigen();
});
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-ebene]")) {
  b.addEventListener("click", () => {
    const e = b.dataset.ebene;
    ebene = e === "genau" || e === "training" || e === "setup" ? e : "kurz";
    vergleichZeigen();
  });
}
$("vGanz").addEventListener("click", () => diagramme?.bereich(0, RASTER * diagrammFaktor));

function befundKarte(b: Befund, staerke: boolean, vh?: Verhalten) {
  const l = vLaenge();
  const karte = neu("article", staerke ? "befund staerke" : "befund");
  const kopf = neu("div", "befund-kopf");
  // „Genau hinsehen“ oben im Kopf statt als eigene Zeile (Wunsch 05.12.: weniger scrollen)
  const knopf = neu("button", "link-knopf", "Kurve für Kurve");
  knopf.type = "button";
  knopf.addEventListener("click", () => genauHinsehen(b.kurve));
  const titel = neu("div", "befund-titel");
  titel.append(neu("strong", "", kurvenName(b.kurve, l)), knopf);
  kopf.append(titel, neu("span", staerke ? "gewinn" : "verlust", sekunden(b.verlust)));
  karte.append(kopf);
  if (staerke) {
    karte.append(neu("p", "", "Hier bist du schneller als in der Referenz – genau so weitermachen."));
  } else {
    if (b.ursachen.length) {
      const ul = neu("ul", "ursachen");
      for (const u of b.ursachen) ul.append(neu("li", "", u.charAt(0).toUpperCase() + u.slice(1)));
      karte.append(ul);
    }
    karte.append(neu("p", "tipp-text", b.tipp));
  }
  // Unter-/Übersteuern in dieser Kurve (fahrverhalten.ts): was das Auto gemacht hat und was dagegen hilft
  if (vh) {
    // Nachtrag 06.12.: nicht nur „was“, sondern wie du es verhinderst – der wichtigste Schritt, der Rest in der Kachel
    const p = neu("p", "verhalten-text");
    const erster = verhindern(vh, b)[0];
    const begriff = begriffFuer(vh);
    p.append(neu("span", `t-art ${vh.art}`, verhaltenTitel(vh)), ` ${verhaltenWas(vh)} `, neu("strong", "", "So verhinderst du es: "), `${erster} `,
      begriffVerweis(begriff.id, begriff.name));
    karte.append(p);
  }
  return karte;
}

/** „Genau hinsehen“: Diagramme auf die Kurve gezoomt */
function genauHinsehen(k: Kurve) {
  ebene = "genau";
  const rand = Math.round(RASTER * 0.01);
  zoom = { von: Math.max(0, k.start - rand), bis: Math.min(RASTER, k.ende + rand) };
  vergleichZeigen();
}

// „Genau hinsehen“ = Kurve für Kurve (Wunsch 06.12.: Unterschied zum Zoom in den Diagrammen war unklar): oben die Kurven
// zum Durchklicken, für die gewählte Kurve alle Messwerte Referenz ↔ Du, was zu tun ist, darunter ihre Diagramme.
// Die Kurve ergibt sich aus dem Ausschnitt der Diagramme – wer dort hineinzoomt, sieht die Zahlen der Kurve darin.
let checkStand: { v: Vergleich; sr: Spur; sx: Spur; l: number; ref: Runde; x: Runde } | null = null;
let checkSchluessel = "";
function kurvenCheckZeigen(k: Kurve | null) {
  const box = $("vKurvenCheck");
  const c = checkStand;
  if (!c) {
    checkSchluessel = "";
    box.replaceChildren();
    return;
  }
  const schl = `${c.ref.zeit}|${c.x.zeit}|${c.v.kurven.length}|${k?.nr ?? "-"}`;
  if (schl === checkSchluessel) return;
  checkSchluessel = schl;
  const kurven = [...c.v.kurven].sort((a, b) => a.start - b.start);
  const befund = (kk: Kurve) => c.v.alle.find((b) => b.kurve.nr === kk.nr);
  const waehlen = (kk: Kurve | null) => {
    if (kk) genauHinsehen(kk);
    else {
      zoom = null;
      vergleichZeigen();
    }
  };
  const knopf = (text: string, klasse: string, titel: string, f: () => void) => {
    const b = neu("button", klasse, text);
    b.type = "button";
    b.title = titel;
    b.addEventListener("click", f);
    return b;
  };
  const teile: HTMLElement[] = [neu("p", "check-hilfe",
    "Kurve für Kurve: Wähle eine Kurve – oben stehen ihre Messwerte im Vergleich, darunter ihre Diagramme. (Die Diagramme unter der großen 3D-Ansicht zeigen dagegen immer die Stelle, an der die Autos gerade fahren.)")];
  const reihe = neu("div", "check-kurven");
  const idx = k ? kurven.findIndex((kk) => kk.nr === k.nr) : -1;
  const vorher = idx > 0 ? kurven[idx - 1] : null, nachher = idx < 0 ? kurven[0] ?? null : kurven[idx + 1] ?? null;
  const zurueck = knopf("‹", "check-pfeil", "Vorige Kurve", () => waehlen(vorher));
  zurueck.disabled = !vorher;
  zurueck.setAttribute("aria-label", "Vorige Kurve");
  const weiter = knopf("›", "check-pfeil", "Nächste Kurve", () => waehlen(nachher));
  weiter.disabled = !nachher;
  weiter.setAttribute("aria-label", "Nächste Kurve");
  const ganz = knopf("Ganze Runde", "check-chip", "Diagramme der ganzen Runde", () => waehlen(null));
  ganz.setAttribute("aria-pressed", String(!k));
  reihe.append(zurueck, ganz);
  for (const kk of kurven) {
    const b = befund(kk);
    const art = b && b.verlust > 0.04 ? "verlust" : b && b.verlust < -0.04 ? "gewinn" : "";
    const chip = knopf(kurveKurz(kk), `check-chip ${art}`.trim(), `${kurveText(kk)}${b ? `: ${sekunden(b.verlust)}` : ""}`, () => waehlen(kk));
    chip.setAttribute("aria-pressed", String(k?.nr === kk.nr));
    reihe.append(chip);
  }
  reihe.append(weiter);
  teile.push(reihe);
  // Haftungsdiagramm (24.12.): für die ganze Runde gleich unter der Kurvenwahl, für eine Kurve unter dem Rat
  const haftung = () => haftungKarte({
    daten: pole() ? haftungFuer(c.ref, c.x) : null, kurven, kurve: k, refName: refName(), gleich: haftungGleich(c.ref, c.x), waehlen,
    anonym: ohneLenkung(c.ref),
    gesperrt: pole() ? null : poleKasten("Wie viel Halt der Reifen nutzt du beim Bremsen, Einlenken, in der Kurvenmitte und am Ausgang – und wo lässt du welchen liegen? Pole zeigt es dir im Reifenkreis.", aboOeffnen, true),
    nachschlagen: begriffVerweis("g-g-diagramm", "Im Nachschlagewerk"),
  });
  if (!k) teile.push(haftung());

  if (k) {
    const b = befund(k);
    const kopf = neu("div", "check-kopf");
    kopf.append(neu("h3", "", kurvenName(k, c.l)));
    if (b) {
      const z = neu("span", b.verlust > 0.0005 ? "verlust" : b.verlust < -0.0005 ? "gewinn" : "", sekunden(b.verlust));
      kopf.append(z, neu("small", "", `Einfahrt ${sekunden(b.einfahrt)} · Ausgang ${sekunden(b.ausfahrt)}`));
    }
    const abspielen = knopf("In 3D abspielen", "knopf leise", "Diese Kurve rechts in 3D mitfahren", () => {
      if (vAnsicht !== "3d") document.querySelector<HTMLButtonElement>('[data-ansicht="3d"]')?.click();
      kurveAbspielen(k);
    });
    kopf.append(abspielen);
    teile.push(kopf);

    const tabelle = neu("table", "check-tabelle");
    const kopfZeile = neu("tr");
    for (const t of ["Messwert", refName(), "Du", "Unterschied"]) kopfZeile.append(neu("th", "", t));
    tabelle.append(neu("thead"), neu("tbody"));
    tabelle.tHead!.append(kopfZeile);
    for (const z of checkZeilen(kurvenWerte(c.sr, k, c.l), kurvenWerte(c.sx, k, c.l))) {
      const tr = neu("tr");
      const name = neu("th", "", z.name);
      name.scope = "row";
      name.title = z.hilfe;
      tr.append(name, neu("td", "ref", z.ref), neu("td", "du", z.du), neu("td", `unterschied ${z.art}`.trim(), z.unterschied));
      tabelle.tBodies[0].append(tr);
    }
    teile.push(tabelle);

    // Was tun – derselbe Rat wie in „Kurz gesagt“, dazu Unter-/Übersteuern mit den Schritten dagegen (Pole-Abo)
    if (!pole()) {
      teile.push(poleKasten(b && b.verlust > 0.04 ? `Hier liegen ${sek(b.verlust)}. Pole zeigt dir, woran es liegt und was du anders machst – auch ob das Auto schiebt oder das Heck kommt und wie viel Halt der Reifen du verschenkst.`
        : "Was du in dieser Kurve anders machst – und ob das Auto schiebt oder das Heck kommt, mit den Schritten dagegen. Dazu, wie viel Halt der Reifen du nutzt.", aboOeffnen, true));
      box.replaceChildren(...teile);
      return;
    }
    const rat = neu("div", "check-rat");
    if (b && b.verlust > 0.04) {
      rat.append(neu("strong", "", "Was du hier tun kannst"));
      if (b.ursachen.length) {
        const ul = neu("ul", "ursachen");
        for (const u of b.ursachen) ul.append(neu("li", "", u.charAt(0).toUpperCase() + u.slice(1)));
        rat.append(ul);
      }
      // ohne klare Ursache verweist der Tipp sonst auf „Genau hinsehen“ – hier sind wir schon
      rat.append(neu("p", "", b.ursachen.length || nichtVergleichbar(c.ref, c.x) ? b.tipp
        : "Kein einzelner Punkt sticht heraus: Schau in der Tabelle, wo du kleine Unterschiede hast, und in den Diagrammen darunter, wo die gelbe Linie von der blauen abweicht – meist bei Tempo und Lenkung in der Kurvenmitte."));
    } else if (b && b.verlust < -0.04) {
      rat.append(neu("p", "", "Hier bist du schneller als die Referenz – genau so weitermachen."));
    } else rat.append(neu("p", "", "Hier seid ihr praktisch gleich schnell."));
    const vh = verhaltenFuer(c.x, c.v.kurven, c.ref).kurven.find((kk) => kk.kurve.nr === k.nr);
    if (vh) {
      const box2 = neu("div", "check-verhalten");
      box2.append(neu("span", `t-art ${vh.art}`, verhaltenTitel(vh)), ...verhaltenHilfe(vh, b, 3));
      rat.append(box2);
    }
    teile.push(rat, haftung());
  }
  box.replaceChildren(...teile);
}

// ---------------------------------------------------------------- Training (Wunsch 05.12.)
// Optimale Runde als Geist, Konstanz je Kurve, Unter-/Übersteuern, Übungsplan mit Abzeichen – gerechnet in training.ts
// und fahrverhalten.ts, hier nur gezeigt (alle Texte per textContent). Pläne und Abzeichen bleiben auf diesem Gerät.
/** Auto, mit dem diese Runde gefahren wurde; null = unbekannt */
function autoDerRunde(r: Runde | null): string | null {
  if (!r) return null;
  if (r === optimal?.runde) return optimal.fahrzeug;
  return archiv.info.get(r)?.fahrzeug ?? (zaehler.runden.includes(r) ? sitzung?.fahrzeug ?? null : coachArchiv && (coachArchiv.runden.includes(r) || coachArchiv.ungueltig.includes(r)) ? coachArchiv.fahrzeug : null);
}
/** kleines Bild des Autos – dasselbe Modell wie in der 3D-Ansicht; ohne bekanntes Auto null */
function autoFotoBauen(auto: string | null, klasse = "auto-foto"): HTMLImageElement | null {
  if (!auto) return null;
  const bild = neu("img", klasse);
  bild.src = autoFoto(autoForm(auto, autoTyp(auto)));
  bild.alt = "";
  bild.width = 420;
  bild.height = 150;
  bild.decoding = "async";
  bild.loading = "lazy";
  return bild;
}
/** „Referenz · Porsche“ und „Du · Ferrari“, wenn die Runden mit verschiedenen Autos gefahren wurden */
function namenMitAuto(): [string, string] {
  const a = autoDerRunde(auswahl.ref), b = autoDerRunde(auswahl.x);
  if (!a || !b || a === b) return [refName(), "Du"];
  const [p, q] = kurzNamen(a, b);
  return [`${refName()} · ${p}`, `Du · ${q}`];
}
/** Kopf des Vergleichs: welches Auto fuhr die Referenz, welches du */
function vergleichAutosZeigen(ref: Runde, x: Runde) {
  for (const [platz, r] of [["vRefAuto", ref], ["vXAuto", x]] as const) {
    const auto = autoDerRunde(r), bild = autoFotoBauen(auto), box = $(platz);
    box.hidden = !auto;
    if (box.dataset.auto === (auto ?? "")) continue;
    box.dataset.auto = auto ?? "";
    box.replaceChildren(...(bild && auto ? [bild, neu("span", "", auto)] : []));
  }
}
const kurvenZeichen = (kurven: Kurve[]) => kurven.map((k) => `${k.start}-${k.ende}`).join(",");
/** Lenkmodell des Autos, mit dem diese Runde gefahren wurde – aus bis zu 10 Runden desselben Autos auf dieser Strecke
 *  (21.12.: aus einer einzelnen Runde schwankte es zu stark), trocken und nass getrennt (25.12.: im Regen liegt die Grenze der
 *  Haftung tiefer). Unbekanntes Auto (geteilte Runde): nur aus der Runde selbst */
const modelle = new Map<string, { schluessel: string; m: LenkModell | null }>();
/** Runden von derselben Strecke wie diese, älteste zuerst: gespeicherte und die dieser Sitzung. Im Vergleich kann eine andere
 *  Strecke offen sein, als du gerade fährst – deren Runden sagen nichts über Haftung und Lenkung hier (Fund 25.12.) */
function rundenVonHier(r: Runde): Runde[] {
  const hier = coachOrt().strecke, dort = archiv.info.get(r)?.strecke ?? hier, gleich = dort === hier;
  return [...(gleich ? [...gespeicherteHier()].reverse() : []), ...archiv.runden.filter((q) => archiv.info.get(q)?.strecke === dort).reverse(), ...(gleich ? zaehler.runden : [])];
}
const modellEinzeln = new WeakMap<Runde, { m: LenkModell | null }>();
function lenkModellFuer(r: Runde, a = autoDerRunde(r)): LenkModell | null {
  const g = gruppe(r), gleich = new Set<string>();
  // Runde vom Team: anderes Lenkrad, anderes Setup – deine Runden sagen nichts über ihre Lenkung
  const alle = a === null || herkunft(r) ? [] : rundenVonHier(r).filter((q) => {
    const k = `${q.zeit}:${q.punkte.length}`;
    if (q.punkte.length < 400 || gleich.has(k) || autoDerRunde(q) !== a) return false;
    gleich.add(k);
    return true;
  });
  if (!a || !alle.length) {
    let e = modellEinzeln.get(r);
    if (!e) modellEinzeln.set(r, (e = { m: lenkModell([r.punkte]) }));
    return e.m;
  }
  const { runden, grenze: fuerGrenze } = modellRunden(alle, (q) => gruppe(q) === g), punkte = (l: Runde[]) => l.map((q) => q.punkte);
  const name = `${a}|${g}`, schluessel = [...runden, ...(fuerGrenze ?? [])].map((q) => `${q.zeit}:${q.punkte.length}`).join(",");
  let e = modelle.get(name);
  if (e?.schluessel !== schluessel) modelle.set(name, (e = { schluessel, m: lenkModell(punkte(runden), fuerGrenze && punkte(fuerGrenze)) }));
  return e.m;
}
const kraefteCache = new WeakMap<Runde, { k: Kraefte | null }>();
const kraefteVon = (r: Runde) => {
  let e = kraefteCache.get(r);
  if (!e) kraefteCache.set(r, (e = { k: kraefte(r.punkte) }));
  return e.k;
};
const grenzen = new Map<string, { schluessel: string; g: Grenze | null }>();
/** Haftungsgrenze des Autos dieser Runde: aus den bis zu acht schnellsten gültigen Runden mit demselben Auto bei gleicher
 *  Nässe. Unbekanntes Auto (geteilte Runde): nur aus der Runde selbst (und der gleichen daneben) */
function haftungsGrenze(r: Runde, daneben: Runde | null): Grenze | null {
  const auto = autoDerRunde(r), g = gruppe(r), gleich = new Set<string>();
  const da = [r, ...(daneben ? [daneben] : []), ...(auto === null ? [] : rundenVonHier(r))].filter((q) => {
    const k = `${q.zeit}:${q.punkte.length}`;
    if (q.punkte.length < 100 || q === optimal?.runde || gleich.has(k) || autoDerRunde(q) !== auto || gruppe(q) !== g) return false;
    gleich.add(k);
    return true;
  });
  const gut = da.filter((q) => q.gueltig).sort((a, b) => a.zeit - b.zeit).slice(0, 8), quellen = gut.length ? gut : da.length ? da.slice(0, 2) : [r];
  const platz = `${auto}|${g}`, schluessel = quellen.map((q) => `${q.zeit}:${q.punkte.length}`).join(",");
  let e = grenzen.get(platz);
  if (e?.schluessel !== schluessel) grenzen.set(platz, (e = { schluessel, g: grenze(quellen.map(kraefteVon)) }));
  return e.g;
}
const haftungGleich = (ref: Runde, x: Runde) => autoDerRunde(ref) === autoDerRunde(x) && gruppe(ref) === gruppe(x);
/** Haftung zweier Runden: Kräfte und die Grenze ihres Autos; null ohne Fahrtrichtung (ältere Runden) */
function haftungFuer(ref: Runde, x: Runde): HaftungsDaten | null {
  const r = kraefteVon(ref), d = kraefteVon(x);
  if (!r || !d) return null;
  const gleich = haftungGleich(ref, x), gDu = haftungsGrenze(x, gleich ? ref : null), gRef = gleich ? gDu : haftungsGrenze(ref, null);
  return gRef && gDu ? { ref: r, du: d, gRef, gDu } : null;
}
/** Fahrhöhe, Dämpfer und Aufsetzen beider Runden (Wunsch 24.12.), soweit gemessen – gerechnet in fahrwerk.ts; sonst null */
function fahrwerkFuer(ref: Runde, x: Runde, kurven: Kurve[], l: number) {
  const r = ref.fahrwerk ?? null, d = x.fahrwerk ?? null, sx = spur(x);
  if (!r && !d) return null;
  const refWerte = r && fahrwerkWerte(r, spur(ref)), duWerte = d && fahrwerkWerte(d, sx), gleich = haftungGleich(ref, x);
  const worte: Worte = { ort: (a) => ortText(a, kurven, l, false) ?? `bei ${meterText(a * l)}`, tempo: (kmh) => tempoText(kmh) };
  const schnell = duWerte && schnelleKurven(duWerte, verhaltenFuer(x, kurven, ref).kurven.map((k) => ({ kmh: sx.v[k.kurve.scheitel] * 3.6, art: k.art })));
  const hinweise = duWerte ? fahrwerkHinweise(duWerte, refWerte, gleich, schnell, worte) : [];
  return { ref: r, du: d, refWerte, duWerte, gleich, worte, hinweise, saetze: hinweise.map((h) => h.text) };
}
const verhaltenCache = new WeakMap<Runde, { zeichen: string; ref: Runde | null; m: LenkModell | null; f: Lenkverhalten }>();
/** Unter-/Übersteuern einer Runde für die Kurven des Vergleichs, mit der Referenz daneben (einmal je Paar und Kurvenliste) */
function verhaltenFuer(r: Runde, kurven: Kurve[], ref: Runde | null): Lenkverhalten {
  const zeichen = kurvenZeichen(kurven);
  const e = verhaltenCache.get(r), m = lenkModellFuer(r);
  if (e && e.zeichen === zeichen && e.ref === ref && e.m === m) return e.f;
  const f = lenkverhaltenErkennen(r.punkte, kurven, RASTER, ref && ref !== r ? ref.punkte : undefined, m, ref ? lenkModellFuer(ref) : null);
  verhaltenCache.set(r, { zeichen, ref, m, f });
  return f;
}

const PLAENE = "gsra_uebungsplaene";
const ABZEICHEN = "gsra_abzeichen";
function speicherLesen(k: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(k) ?? "null");
  } catch {
    return null;
  }
}
function speicherSchreiben(k: string, wert: unknown) {
  try {
    localStorage.setItem(k, JSON.stringify(wert));
  } catch { /* privater Modus oder voll: dann nur für jetzt */ }
}
function plaeneLesen(): Map<string, UebungsPlan> {
  const roh = speicherLesen(PLAENE);
  const aus = new Map<string, UebungsPlan>();
  if (roh && typeof roh === "object" && !Array.isArray(roh)) {
    for (const [k, p] of Object.entries(roh).slice(-50)) {
      const plan = planLesen(p);
      if (plan && plan.schluessel === k && k.includes("|")) aus.set(k, plan);
    }
  }
  return aus;
}
function planSpeichern(p: UebungsPlan) {
  const alle = plaeneLesen();
  alle.delete(p.schluessel);
  alle.set(p.schluessel, p);
  speicherSchreiben(PLAENE, Object.fromEntries([...alle].slice(-50)));
}

type TrainingDaten = { strecke: string; fahrzeug: string | null; fahrbahn: Fahrbahn; runden: TrainingsRunde[]; konstanz: KurvenKonstanz[]; opt: OptimaleRunde | null };
let trainingCache: { schluessel: string; d: TrainingDaten } | null = null;
/** Runden, Konstanz und optimale Runde für das Auto der Vergleichsrunde (nur gespeicherte Runden dieser Strecke) */
function trainingDaten(x: Runde, kurven: Kurve[]): TrainingDaten | null {
  const strecke = archiv.strecke;
  if (!strecke) return null;
  const fahrzeug = x === optimal?.runde ? optimal.fahrzeug : archiv.info.get(x)?.fahrzeug ?? (sitzung?.strecke === strecke ? sitzung?.fahrzeug ?? null : null);
  const g = gruppe(x), runden = trainingsRunden(fahrzeug, g);
  if (!runden.length) return null;
  const schluessel = `${strecke}|${fahrzeug ?? ""}|${g}|${runden.map((r) => archiv.info.get(r)?.id ?? r.zeit).join(",")}|${kurvenZeichen(kurven)}|${optimal?.schluessel ?? ""}`;
  if (trainingCache?.schluessel === schluessel) return trainingCache.d;
  const tr: TrainingsRunde[] = runden.map((r) => alsTraining(r, archiv.info.get(r)?.datum));
  const d: TrainingDaten = {
    strecke, fahrzeug, fahrbahn: g, runden: tr,
    konstanz: konstanzJeKurve(tr, kurven, vLaenge()),
    opt: optimal && optimal.fahrzeug === fahrzeug && gruppe(optimal.runde) === g ? optimal.o : null,
  };
  trainingCache = { schluessel, d };
  return d;
}

/** Unter-/Übersteuern-Kachel (Nachtrag 06.12.: „Was es ist, steht im Nachschlagewerk – verlinken; wichtig ist, wie ich
 *  es verhindere“): oben die Begriffe als Verweise, je Kurve eine aufklappbare Zeile mit einem Satz, was passiert ist,
 *  und den Schritten dagegen – mit deinen Messwerten aus dieser Kurve */
let verhaltenOffen: number | null = null; // Kurvennummer der aufgeklappten Zeile (bleibt beim Neuzeichnen offen)
/** Begriff im Nachschlagewerk aufschlagen – in der App im GSRA-Bereich, in der Web-Ansicht in einem neuen Tab */
function begriffZeigen(id: string) {
  if (!/^[a-z0-9-]{1,40}$/.test(id)) return;
  if (webAnsicht) {
    window.open(`/nachschlagewerk.html#${id}`, "_blank", "noopener");
    return;
  }
  grossSetzen(false);
  webBereichZeigen("nachschlagewerk.html", id);
}
function begriffVerweis(id: string, text: string): HTMLButtonElement {
  const b = neu("button", "link-knopf begriff-link", text);
  b.type = "button";
  b.title = "Im Nachschlagewerk";
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    begriffZeigen(id);
  });
  return b;
}
/** Was passiert ist und wie du es verhinderst – für die Kachel und die große Ansicht */
function verhaltenHilfe(vh: Verhalten, b: Befund | null | undefined, max = 4): HTMLElement[] {
  const ol = neu("ol", "t-schritte");
  for (const s of verhindern(vh, b).slice(0, max)) ol.append(neu("li", "", s));
  const begriff = begriffFuer(vh);
  const mehr = neu("p", "t-begriff");
  mehr.append("Was ist das genau? ", begriffVerweis(begriff.id, `${begriff.name} im Nachschlagewerk`));
  return [neu("p", "t-was-text", verhaltenWas(vh)), neu("strong", "t-schritte-titel", "So verhinderst du es"), ol, mehr];
}
function verhaltenKachel(f: Lenkverhalten, alle: Befund[]) {
  const u = kachel("tVerhalten", "Unter-/Übersteuern", "deine Runde");
  if (!pole()) {
    const n = f.kurven.length;
    u.append(poleKasten(n ? `In ${n === 1 ? "einer Kurve" : `${n} Kurven`} schiebt dein Auto oder das Heck kommt. Pole zeigt dir, wo, und wie du es verhinderst.`
      : "Wo dein Auto schiebt (Untersteuern) oder das Heck kommt (Übersteuern) – Kurve für Kurve, mit „Wie verhindere ich das?“.", aboOeffnen, true));
    return;
  }
  const kopf = neu("p", "t-begriffe");
  kopf.append("Nachschlagen: ");
  BEGRIFFE.forEach((b, i) => {
    if (i) kopf.append(" · ");
    kopf.append(begriffVerweis(b.id, b.name));
  });
  u.append(kopf);
  if (!f.kalibriert) {
    u.append(neu("p", "t-text", "Für diese Runde fehlen Lenk- oder Richtungsdaten (ältere Runden) – ab der nächsten Runde erkennt die App, wo das Auto schiebt oder das Heck kommt."));
    return;
  }
  if (!f.kurven.length) {
    u.append(neu("p", "t-text", "Keine Auffälligkeiten – das Auto war in allen Kurven ruhig."));
    return;
  }
  const liste = neu("div", "t-liste");
  for (const vh of f.kurven.slice(0, 4)) {
    const zeile = neu("div", "t-verhalten");
    const z = neu("button", "t-zeile verhalten");
    z.type = "button";
    const offen = verhaltenOffen === vh.kurve.nr;
    z.setAttribute("aria-expanded", String(offen));
    z.title = "Was passiert ist und was hilft";
    const was = neu("span", "t-was");
    was.append(neu("span", `t-art ${vh.art}`, verhaltenTitel(vh)), neu("small", "", verhaltenMerkmale(vh)));
    z.append(neu("span", "t-name", kurveText(vh.kurve)), was, neu("span", "t-pfeil", "›"));
    const mehr = neu("div", "t-details");
    mehr.hidden = !offen;
    const knoepfe = neu("div", "t-details-knoepfe");
    const spielen = neu("button", "knopf leise", "Abspielen");
    spielen.type = "button";
    spielen.title = "Kurve abspielen – du und die Referenz";
    spielen.addEventListener("click", () => {
      kurveAbspielen(vh.kurve);
      requestAnimationFrame(() => $("vKartenKasten").scrollIntoView({ behavior: "smooth", block: "nearest" }));
    });
    const diagramme = neu("button", "knopf leise", "Lenkung im Diagramm");
    diagramme.type = "button";
    diagramme.title = "Diagramme dieser Kurve";
    diagramme.addEventListener("click", () => genauHinsehen(vh.kurve));
    knoepfe.append(spielen, diagramme);
    mehr.append(...verhaltenHilfe(vh, alle.find((b) => b.kurve.nr === vh.kurve.nr)), knoepfe);
    z.addEventListener("click", () => {
      verhaltenOffen = verhaltenOffen === vh.kurve.nr ? null : vh.kurve.nr;
      for (const andere of liste.querySelectorAll<HTMLElement>(".t-verhalten")) {
        const an = andere === zeile && verhaltenOffen != null;
        andere.querySelector(".t-details")?.toggleAttribute("hidden", !an);
        andere.querySelector(".t-zeile")?.setAttribute("aria-expanded", String(an));
      }
    });
    zeile.append(z, mehr);
    liste.append(zeile);
  }
  u.append(liste);
}

/** Kachel mit Überschrift (und kleinem Zusatz) */
function kachel(id: string, titel: string, klein: string): HTMLElement {
  const k = $(id);
  const h = neu("h3", "", titel);
  if (klein) h.append(" ", neu("small", "", klein));
  k.replaceChildren(h);
  return k;
}

// ---------------------------------------------------------------- Setup-Vergleich (Wunsch 07.12.)
// Wie verhält sich das Auto in beiden Runden – und waren die Bedingungen gleich (Sprit, Temperaturen, Reifenalter)?
function setupZeile(titel: string, einheit: string, hilfe: string, r: string, d: string, diff: string, art: string): HTMLElement {
  const z = neu("div", "s-zeile");
  const name = neu("span", "s-name");
  const kopf = neu("span", "s-titel");
  kopf.append(neu("b", "", titel));
  if (einheit) kopf.append(" ", neu("small", "", einheit));
  name.append(kopf, neu("small", "s-hilfe", hilfe));
  z.append(name, neu("span", "s-ref", r), neu("span", "s-du", d), neu("strong", `s-diff ${art}`.trim(), diff));
  return z;
}
function setupKopf(): HTMLElement {
  const z = neu("div", "s-zeile s-kopf");
  z.setAttribute("aria-hidden", "true");
  z.append(neu("span", "", ""), neu("span", "s-ref", "Referenz"), neu("span", "s-du", "Du"), neu("span", "s-diff", "Unterschied"));
  return z;
}
const merkmalArt = (m: Merkmal) => (!m.deutlich ? "" : m.hoeherBesser == null ? "anders" : (m.hoeherBesser ? m.diff > 0 : m.diff < 0) ? "besser" : "schlechter");
/** Unterschied der ANGEZEIGTEN (gerundeten) Werte – sonst stünde bei 96 und 97 „±0“ */
const unterschiedText = (ref: number, du: number, stellen: number) => {
  const f = 10 ** stellen;
  const d = Math.round(du * f) / f - Math.round(ref * f) / f;
  return Math.abs(d) < 0.5 / f ? "±0" : `${d > 0 ? "+" : "−"}${zahl(Math.abs(d), stellen)}`;
};

const inIracing = (r: Runde) => simDerStrecke(archiv.info.get(r)?.strecke ?? sitzung?.strecke) === "iracing";
/** Vorschläge, eigenes Setup und Tagebuch zur gezeigten Runde (setup-ansicht.ts) */
function setupKacheln(ref: Runde, x: Runde, L: number) {
  for (const id of ["sRat", "sSetup", "sTagebuch"]) $(id).hidden = webAnsicht;
  if (webAnsicht) return;
  const g = gruppe(x), auto = autoDerRunde(x), wo = { strecke: archiv.info.get(x)?.strecke ?? sitzung?.strecke ?? null, auto }, du = setupVon(x);
  setupKachelnFuellen({
    rat: kachel("sRat", "Das kannst du ausprobieren", "aus deinen Messwerten"), setup: kachel("sSetup", "Dein Setup", ""), tagebuch: kachel("sTagebuch", "Setup-Tagebuch", auto ?? ""),
    du, ref: setupVon(ref), fremd: herkunft(ref) != null, demo: demo.laeuft || istDemoRunde({ strecke: wo.strecke ?? "", fahrzeug: auto }), simulation: simDerStrecke(wo.strecke), poleKasten: (text) => poleKasten(text, aboOeffnen), zeitText,
    vorschlaege: pole() ? () => (du ? setupVorschlaege(du, rundenVonHier(x), g, L) : { raete: [], runden: 0 }) : null,
    kapitel: pole() ? setups.kapitel(wo, g) : [], fahrbahn: g, nachschlagen: (id, text) => begriffVerweis(id, text),
    leeren: () => { setups.leeren(wo); vergleichZeigen(); },
  });
}

function setupZeigen(sr: Spur, sx: Spur, v: Vergleich, ref: Runde, x: Runde, laengeM: number, autoRef: string | null, autoX: string | null) {
  setupKacheln(ref, x, laengeM);
  const s = setupVergleich(sr, sx, v.kurven, laengeM);
  const a = kachel("sAuto", "Auto-Verhalten", "beide Runden im Vergleich");
  const zwei = !!autoRef && !!autoX && autoRef !== autoX;
  if (zwei) a.append(neu("p", "s-warnung", `Zwei verschiedene Autos (${autoRef} und ${autoX}) – die Unterschiede kommen vor allem vom Auto, nicht vom Setup.`));
  if (!s.merkmale.length) {
    a.append(neu("p", "t-text", "Für diesen Vergleich fehlen Messwerte – dafür braucht es zwei vollständige Runden."));
  } else {
    const tabelle = neu("div", "s-tabelle");
    tabelle.append(setupKopf(), ...s.merkmale.map((m) => {
      const a = inAnzeige(m); // km/h oder mph, Meter oder Fuß
      return setupZeile(m.titel, a.einheit, m.hilfe, zahl(a.ref, m.stellen), zahl(a.du, m.stellen), unterschiedText(a.ref, a.du, m.stellen), merkmalArt(m));
    }));
    a.append(tabelle);
    if (zwei) {
      a.append(neu("p", "t-begriff", "Setup-Ratschläge gibt es nur für zwei Runden mit demselben Auto."));
    } else if (pole()) {
      a.append(neu("h4", "s-unter", "Was das fürs Setup heißen kann"));
      const liste = neu("ul", "s-deutung");
      for (const satz of s.deutung) liste.append(neu("li", "", satz));
      a.append(liste, neu("p", "t-begriff", "Grün = deine Runde ist hier besser, Rot = schlechter. " + (herkunft(ref) ? "Hier ist jemand anderes gefahren: Vieles davon kommt vom Fahren, nicht vom Setup." : "Ein Teil kommt immer auch vom Fahren") + (herkunft(ref) ? " Ändere" : " – ändere") + " am Setup immer nur eine Sache und vergleiche dann wieder."));
    } else {
      a.append(poleKasten("Was die Unterschiede fürs Setup bedeuten – Flügel, Übersetzung, Federn, Differenzial, Bremsbalance – in klaren Sätzen.", aboOeffnen, true));
    }
  }

  // Fahrwerk (24.12., Pole): so hoch liegt das Auto, so nah kommt es der Strecke, so arbeiten die Dämpfer
  const fk = kachel("sFahrwerk", "Fahrwerk", "Fahrhöhe und Dämpfer"), fw = pole() ? fahrwerkFuer(ref, x, v.kurven, laengeM) : null;
  if (!pole()) {
    fk.append(poleKasten("Wie hoch liegt dein Auto bei Tempo, wo kommt es der Strecke zu nah und wie arbeiten die Dämpfer? Pole zeigt es dir im Vergleich zur Referenz – und sagt, was es fürs Setup heißt.", aboOeffnen, true));
  } else if (!fw) {
    fk.append(neu("p", "t-text", `Zu diesen Runden gibt es keine Fahrwerksdaten. Sie kommen mit jeder neuen Runde, soweit das Auto sie nennt${inIracing(x) ? " – am vollständigsten aus der Telemetrie-Datei von iRacing: im Auto mit Alt + L einschalten, die App übernimmt die Datei nach der Fahrt von selbst" : ""}.`));
  } else {
    const auto = autoDerRunde(x), typ = autoTyp(auto), form = autoForm(auto, typ);
    fahrwerkFuellen(fk, { ...fw, datei: inIracing(x), bauform: typ === "formel" ? "formel" : "gt", foto: autoSeite(form), oben: autoOben(form), refName: refName(), kopf: setupKopf, zeile: setupZeile, verweise: [begriffVerweis("rake", "Anstellung"), begriffVerweis("daempfer-histogramm", "Dämpfer lesen"), begriffVerweis("bodenfreiheit-verlauf", "Fahrhöhe")] });
  }

  const f = fairness(ref.bedingungen, x.bedingungen);
  const beide = f.zeilen.filter((z) => z.ref !== "–" && z.du !== "–").length, alles = beide === f.zeilen.length;
  const b = kachel("sBedingungen", "Bedingungen", f.fair === false ? "nicht ganz gleich" : f.fair && alles ? "fairer Vergleich" : "");
  if (f.fair === null) {
    b.append(neu("p", "t-text", "Für diese beiden Runden fehlen die Angaben. Ab jetzt schreibt die App zu jeder Runde mit, wie viel Sprit an Bord war, wie warm Strecke und Luft waren und wie viele Runden die Reifen schon hinter sich hatten – auch beim Einlesen von Telemetrie-Dateien."));
    return;
  }
  const tabelle = neu("div", "s-tabelle");
  tabelle.append(setupKopf(), ...f.zeilen.map((z) => setupZeile(z.titel, "", z.hilfe, z.ref, z.du, z.diff ?? "–", z.auffaellig ? "achtung" : "")));
  b.append(tabelle);
  if (f.hinweise.length) {
    const liste = neu("ul", "s-deutung s-hinweise");
    for (const h of f.hinweise) liste.append(neu("li", "", h));
    b.append(liste);
  } else {
    b.append(neu("p", "t-text", alles ? "Die Bedingungen waren ähnlich – der Unterschied liegt am Fahren oder am Setup." : beide ? "Soweit bekannt, waren die Bedingungen ähnlich. Wo „–“ steht, fehlt die Angabe." : "Ob die Bedingungen ähnlich waren, ist nicht bekannt."));
  }
  if (!ref.bedingungen || !x.bedingungen) b.append(neu("p", "t-begriff", `Bei ${!ref.bedingungen ? "der Referenz" : "deiner Runde"} fehlen die Angaben${ohneLenkung(ref) ? "" : " (ältere Runde)"} – „–“.`));
}

/** Ideallinie (Wunsch: „wie oft die sich auf der Ideallinie halten“): Anteil deiner Runde, der Referenz und im Schnitt
 *  deiner Runden, dazu die Kurven, in denen du am weitesten daneben warst – ein Klick spielt sie ab */
function idealKachel(x: Runde, runden: Runde[]) {
  const k = kachel("tIdeal", "Ideallinie", "deine Runde");
  const du = linieBewerten(x), r = auswahl.ref ? linieBewerten(auswahl.ref) : null;
  if (!du?.t) {
    k.append(neu("p", "t-text", "Für diese Runde lässt sich die gefahrene Linie nicht bestimmen (Lücke in der Aufzeichnung). Bei der nächsten vollständigen Runde siehst du hier, wie oft du auf der Ideallinie warst."));
    return;
  }
  const proz = (t: Linientreue) => `${Math.round(t.anteil * 100)} %`, etwa = du.art === "gerechnet" ? "etwa " : "";
  k.append(neu("strong", "t-gross", `${etwa}${proz(du.t)}`));
  const text = [`So viel der Kurven warst du auf der Ideallinie (höchstens ${wegText(TREFFER_M)} daneben)${r?.t ? `, die Referenz ${proz(r.t)}` : ""}.`];
  const alle = runden.flatMap((q) => linieBewerten(q)?.t ?? []);
  if (alle.length >= 3) text.push(`Im Schnitt deiner ${alle.length} gültigen Runden: ${Math.round((alle.reduce((s, t) => s + t.anteil, 0) / alle.length) * 100)} %.`);
  k.append(neu("p", "t-text", text.join(" ")));
  const liste = neu("div", "t-liste");
  for (const kk of [...du.t.kurven].sort((a, b) => a.anteil - b.anteil).filter((q) => q.anteil < 0.95).slice(0, 4)) {
    const z = neu("button", "t-zeile");
    z.type = "button";
    z.title = "Kurve abspielen";
    const balken = neu("span", "t-balken"), i = neu("i");
    i.style.width = `${Math.max(3, Math.round(kk.anteil * 100))}%`;
    balken.append(i);
    z.append(neu("span", "t-name", kurveText(kk.kurve)), balken, neu("strong", "", `${Math.round(kk.anteil * 100)} %`), neu("small", "", treueSatz(kk, `${etwa}${wegText(kk.groessterM, 1)}`)));
    z.addEventListener("click", () => {
      kurveAbspielen(kk.kurve);
      requestAnimationFrame(() => $("vKartenKasten").scrollIntoView({ behavior: "smooth", block: "nearest" }));
    });
    liste.append(z);
  }
  if (liste.childElementCount) k.append(liste);
  const mehr = neu("p", "t-begriff");
  mehr.append("Weiße Strichlinie in 3D und Karte. Sie kennt weder Reifen noch Verkehr – etwas anders kann auch schnell sein. ", begriffVerweis("ideallinie", "Im Nachschlagewerk"));
  k.append(mehr);
}

function trainingZeigen(v: Vergleich, x: Runde) {
  const box = $("vTraining");
  const d = trainingDaten(x, v.kurven);
  box.hidden = false;
  // ohne gespeicherte Runden dieser Strecke (22.12.: der Reiter war dann leer): zeigen, was die Runde selbst hergibt
  for (const id of ["tPlan", "tKonstanz", "tOptimal"]) $(id).hidden = !d;
  $("vTrainingText").textContent = d ? `Aus all deinen gültigen Runden mit diesem Auto auf dieser Strecke${d.fahrbahn === "trocken" ? "" : ` bei ${d.fahrbahn === "nass" ? "Nässe" : "feuchter Fahrbahn"}`} – nicht nur aus den zwei Runden oben.`
    : "Optimale Runde, Konstanz und Übungsplan kommen dazu, sobald Runden dieser Strecke auf diesem Gerät gespeichert sind.";
  const eigene = d ? trainingsRunden(d.fahrzeug, d.fahrbahn) : zaehler.runden.includes(x) ? zaehler.runden.filter((r) => gruppe(r) === gruppe(x)) : [];
  idealKachel(x, eigene.filter((r) => r.gueltig && r.punkte.length > 400));
  verhaltenKachel(verhaltenFuer(x, v.kurven, auswahl.ref), v.alle);
  if (!d) return;
  const gueltig = d.runden.filter((r) => r.gueltig).length;

  // 1) Optimale Runde als Geist
  const o = kachel("tOptimal", "Optimale Runde", "Geist");
  if (d.opt) {
    o.append(neu("strong", "t-gross", zeitText(d.opt.zeit)));
    o.append(neu("p", "t-text", d.opt.gewinn > 0.0005
      ? `Deine besten Abschnitte aus ${d.opt.aus} Runden – ${zahl(d.opt.gewinn, 3)} s schneller als deine Bestzeit.`
      : `Deine Bestzeit ist schon deine optimale Runde (aus ${d.opt.aus} Runden).`));
    if (d.opt.gewinn > 0.0005 && optimal) {
      const istRef = auswahl.ref === optimal.runde;
      const b = neu("button", "knopf leise", istRef ? "Geist ist die Referenz" : "Gegen den Geist fahren");
      b.type = "button";
      b.disabled = istRef;
      b.title = "Als Referenz nehmen – fährt in 3D blau mit";
      b.addEventListener("click", () => {
        if (!optimal) return;
        auswahl.ref = optimal.runde;
        if (auswahl.x === optimal.runde) auswahl.x = null;
        zoom = null;
        vergleichZeigen();
        document.querySelector<HTMLButtonElement>('[data-ansicht="3d"]')?.click();
        // erst nach dem Neuzeichnen hinscrollen (sonst bricht der Browser das sanfte Scrollen ab)
        requestAnimationFrame(() => $("vKartenKasten").scrollIntoView({ behavior: "smooth", block: "start" }));
      });
      o.append(b);
    }
  } else {
    o.append(neu("p", "t-text", "Ab zwei gültigen Runden mit diesem Auto setzt die App aus deinen besten Abschnitten eine optimale Runde zusammen – und lässt sie als Geist mitfahren."));
  }

  // 2) Konstanz je Kurve
  const k = kachel("tKonstanz", "Konstanz je Kurve", gueltig >= 3 ? `${gueltig} Runden` : "");
  if (d.konstanz.length) {
    const max = Math.max(...d.konstanz.map((x) => x.streuung), 0.001);
    const liste = neu("div", "t-liste");
    for (const kk of d.konstanz.slice(0, 4)) {
      const z = neu("button", "t-zeile");
      z.type = "button";
      z.title = konstanzSatz(kk);
      const balken = neu("span", "t-balken");
      const i = neu("i");
      i.style.width = `${Math.max(4, Math.round((kk.streuung / max) * 100))}%`;
      balken.append(i);
      z.append(neu("span", "t-name", kurveText(kk.kurve)), balken, neu("strong", "", `±${zahl(kk.streuung, 2)} s`),
        neu("small", "", kk.bremsStreuungM != null && kk.bremsStreuungM >= 3 ? `Bremspunkt ±${wegText(kk.bremsStreuungM)}` : ""));
      z.addEventListener("click", () => genauHinsehen(kk.kurve));
      liste.append(z);
    }
    k.append(liste);
    const ruhig = d.konstanz[d.konstanz.length - 1];
    if (d.konstanz.length > 1) k.append(neu("p", "t-text", `Am konstantesten: ${kurveText(ruhig.kurve)} (±${zahl(ruhig.streuung, 2)} s).`));
  } else {
    k.append(neu("p", "t-text", "Ab drei gültigen Runden mit diesem Auto siehst du hier, welche Kurve von Runde zu Runde am meisten schwankt."));
  }

  // 3) Übungsplan mit Abzeichen
  const p = kachel("tPlan", "Übungsplan", d.fahrzeug ?? "");
  const schluessel = planSchluessel(d.strecke, d.fahrzeug, d.fahrbahn);
  const neuerPlan = () => planErstellen(schluessel, d.konstanz, d.opt, new Date(), planDazu(trainingsRunden(d.fahrzeug, d.fahrbahn), d.runden, d.konstanz.map((x) => x.kurve).sort((a, b) => a.start - b.start), vLaenge()));
  let plan = plaeneLesen().get(schluessel) ?? null;
  if (!plan && pole()) {
    plan = neuerPlan();
    if (plan) planSpeichern(plan);
  }
  const alleAbzeichen = abzeichenLesen(speicherLesen(ABZEICHEN));
  if (!pole()) {
    p.append(poleKasten("Drei Aufgaben aus deinen eigenen Runden („Bremspunkt Kurve 4 dreimal sauber treffen“), Häkchen nach jeder Runde und Abzeichen, wenn du sie schaffst.", aboOeffnen, true));
  } else if (!plan) {
    p.append(neu("p", "t-text", "Ab drei gültigen Runden mit diesem Auto stellt dir die App drei Aufgaben zusammen – mit Abzeichen, sobald du sie schaffst."));
  } else {
    const planStand = planPruefen(plan, d.runden);
    const neue = neueAbzeichen(plan, planStand, d.runden, new Set(alleAbzeichen.map((a) => a.id)), d.strecke, new Date());
    if (neue.length) {
      alleAbzeichen.push(...neue);
      speicherSchreiben(ABZEICHEN, alleAbzeichen.slice(-200));
      hinweis(`Abzeichen verdient: ${neue.map((a) => a.titel).join(", ")} – ${d.strecke}`, "ok");
      fortschritt.neu(); // zählt auch bei den Erfolgen (Training)
    }
    const ul = neu("ul", "t-aufgaben");
    for (const fs of planStand) {
      const li = neu("li", fs.erledigt ? "erledigt" : "");
      const balken = neu("span", "t-balken");
      const i = neu("i");
      i.style.width = `${Math.round((fs.geschafft / fs.aufgabe.noetig) * 100)}%`;
      balken.append(i);
      li.append(neu("strong", "", fs.aufgabe.titel), neu("span", "t-stand", fs.erledigt ? "geschafft" : `${fs.geschafft} von ${fs.aufgabe.noetig}`), balken, neu("small", "", fs.aufgabe.text));
      ul.append(li);
    }
    p.append(ul);
    const fertig = planStand.every((x) => x.erledigt);
    const neuPlan = neu("button", fertig ? "knopf" : "link-knopf", fertig ? "Nächster Plan" : "Neuer Plan");
    neuPlan.type = "button";
    neuPlan.title = "Neue Aufgaben – zählen ab jetzt";
    neuPlan.addEventListener("click", () => {
      const neu2 = neuerPlan();
      if (neu2) planSpeichern(neu2);
      vergleichZeigen();
    });
    p.append(neuPlan);
  }
  const hier = alleAbzeichen.filter((a) => a.id.startsWith(`${d.strecke}|`)).slice(-6).reverse();
  if (hier.length) {
    const reihe = neu("div", "t-abzeichen");
    reihe.append(neu("span", "t-abz-titel", `Abzeichen (${alleAbzeichen.length})`));
    for (const a of hier) {
      const c = neu("span", "abzeichen", a.titel);
      c.title = `${a.text} · ${datumKurz(a.datum)}`;
      reihe.append(c);
    }
    p.append(reihe);
  }
}

// ---------------------------------------------------------------- Streckenkarte
let vKarteDaten: {
  verlust: Float64Array; marken: { i: number; text: string; wichtig: boolean }[]; karte: Karte | null;
  // Runden zusammen abspielen (abspielen.ts): Zeitverläufe, Kurven-Abschnitte, Randsteine der Vergleichsrunde
  sr?: Spur; sx?: Spur; kurven?: Kurve[]; flaechen?: Flaeche[]; laengeM?: number;
  /** Streckenprofil aus einer Telemetrie-Datei, sonst aus den Fahrdaten der Runden (Randsteine mit Seite, Breite) */
  profil?: Streckenprofil | null;
  /** gefahrene Linien (Referenz, Vergleich) und woher sie stammen */
  linien?: [ReturnType<typeof linieVonRunde>, ReturnType<typeof linieVonRunde>];
  /** Profil kommt (auch) aus den gemeinsamen Streckendaten aller Fahrer */
  gemeinsam?: { beitraege: number; runden: number; eigenesProfil: boolean } | null;
  typen?: [AutoTyp, AutoTyp]; bau?: [AutoForm, AutoForm];
  /** für die Tipps-Spalte: alle Kurven mit Zeit, Ursachen, Tipp */
  alle?: Befund[]; zusammenfassung?: string; paar?: string;
  /** Unter-/Übersteuern deiner Runde je Kurve (für die Tipps-Spalte in der großen Ansicht) */
  verhalten?: Verhalten[];
  /** Ideallinie (22.12.): dritte Linie neben Referenz und dir */
  ideal?: Float32Array | null;
} | null = null;
/** Wie nah war eine Runde an der Ideallinie? Gilt für die gezeigte Strecke und ihre Kurven; null, wenn nicht bestimmbar */
let linieBewerten: (r: Runde) => { art: "gps" | "gemessen" | "gerechnet"; t: Linientreue | null } | null = () => null;
// 3D mit WebGL (Wunsch 04.12.): Kamera, Kamera bei, Bild, Autos (Abgleich), Linien – gemerkt auf diesem PC
type Optionen3d = { kamera: Kamera3d; bild: "einzeln" | "geteilt"; abgleich: "zeit" | "strecke"; linie: "keine" | "renn" | "pedale" | "balance"; folgen: "x" | "ref"; ideal: "an" | "aus" };
const ERLAUBT_3D: Record<keyof Optionen3d, readonly string[]> = {
  kamera: ["verfolger", "cockpit", "oben"], bild: ["einzeln", "geteilt"], abgleich: ["zeit", "strecke"], linie: ["balance", "renn", "pedale", "keine"], folgen: ["x", "ref"], ideal: ["an", "aus"],
};
const v3d: Optionen3d = (() => {
  const o: Optionen3d = { kamera: "verfolger", bild: "einzeln", abgleich: "zeit", linie: "balance", folgen: "x", ideal: "an" };
  try {
    const roh = JSON.parse(localStorage.getItem("gsra_3d") ?? "{}") as Record<string, unknown>;
    // gespeichert vor dem 21.12.: die neue Linie mit Unter-/Übersteuern einmal zeigen (danach gilt die eigene Wahl)
    if (roh.linie === "renn" && roh.v !== 2) delete roh.linie;
    for (const schl of Object.keys(ERLAUBT_3D) as Array<keyof Optionen3d>) {
      const w = roh[schl];
      if (typeof w === "string" && ERLAUBT_3D[schl].includes(w)) (o as Record<keyof Optionen3d, string>)[schl] = w;
    }
  } catch {
    /* kaputt oder privater Modus: Standard */
  }
  return o;
})();
let szene: Szene3d | null | undefined;
/** ein Video wird gerechnet: solange zeichnet die Ansicht dahinter nicht */
let filmLaeuft = false;
let kurveTakt = 0;
function szeneHolen(): Szene3d | null {
  if (szene === undefined || szene?.verloren) {
    szene = Szene3d.erstellen();
    if (szene) {
      // Grafik-Qualität (Wunsch 07.12.): beim ersten 3D-Bild das Gerät schätzen; ruckelt es dauerhaft, eine Stufe herunter
      if (!erkannteStufe()) geraetMerken(szene.geraet());
      // Himmel fertig gerechnet: Standbild auffrischen (beim Abspielen kommt das nächste Bild von selbst)
      szene.neuZeichnen = () => { if (vAnsicht === "3d" && !vAbspieler.laeuft && aktiverReiter === "vergleich") vKarteZeichnen(); };
      szene.zuLangsam = () => {
        if (grafikDrosseln()) hinweis("3D-Grafik eine Stufe heruntergeschaltet, damit es flüssig läuft (Anzeige → Grafik).");
      };
    }
  }
  szene?.grafikSetzen(grafikProfil());
  return szene;
}
const profilKarten = new WeakMap<Streckenprofil, Karte>();
function profilKarte(p: Streckenprofil): Karte {
  let k = profilKarten.get(p);
  if (!k) {
    k = { x: Float64Array.from(p.x), y: Float64Array.from(p.y), laenge: p.laengeM ?? 0 };
    profilKarten.set(p, k);
  }
  return k;
}
const strecken3d = new WeakMap<object, Strecke3d>();
function strecke3dFuer(d: NonNullable<typeof vKarteDaten>): Strecke3d | null {
  const aus = d.profil ?? d.karte;
  if (!aus) return null;
  let s = strecken3d.get(aus);
  if (!s) strecken3d.set(aus, (s = d.profil ? streckeAusProfil(d.profil) : streckeAusKarte(d.karte!)));
  return s;
}
const pfade = new WeakMap<Float32Array, { s: Strecke3d; p: Pfad | null }>();
/** Weitere gefahrene Linien dieser Strecke (höchstens acht): Sie färben die Gummispur dort dunkler, wo wirklich gefahren wurde */
const gummiMerken = new WeakMap<Strecke3d, { e: object; p: Pfad[] }>();
const KEINE_LINIEN: Pfad[] = [];
function gummiLinien(d: NonNullable<typeof vKarteDaten>, s: Strecke3d): Pfad[] {
  const e = spurStand?.e;
  if (!e || !d.profil) return KEINE_LINIEN;
  let g = gummiMerken.get(s);
  if (g?.e !== e) {
    const profil = d.profil;
    g = { e, p: [...e.abstand.values()].slice(0, 8).flatMap((a) => pfadAusLinie(linieNeben(profil, a), s) ?? []) };
    gummiMerken.set(s, g);
  }
  return g.p;
}
/** Schwimmwinkel einer Runde auf ihrer echten Linie (einmal gerechnet je Linie und Runde) */
const schwimmSpeicher = new WeakMap<Pfad, WeakMap<Runde, Float32Array | null>>();
function schwimmFuer(r: Runde, p: Pfad): Float32Array | null {
  let m = schwimmSpeicher.get(p);
  if (!m) schwimmSpeicher.set(p, (m = new WeakMap()));
  if (!m.has(r)) m.set(r, schwimmwinkel(r.punkte, p, RASTER));
  return m.get(r) ?? null;
}
function pfadFuer(linie: Float32Array | undefined, s: Strecke3d): Pfad | null {
  if (!linie) return null;
  let e = pfade.get(linie);
  if (!e || e.s !== s) pfade.set(linie, (e = { s, p: pfadAusLinie(linie, s) }));
  return e.p;
}
/** Lackierung einer Runde in 3D (Wunsch 07.12.): mit der Runde gespeichert, sonst die der laufenden Sitzung; was gezeigt
 *  wird (iRacing, eigene Farbe, Referenz blau), steht unter „Anzeige“ */
function lackFuer3d(rolle: "du" | "referenz", r: Runde | null): AutoLack {
  const a = r ? archiv.info.get(r) : undefined;
  return autoLack(rolle, a ? a.lack : sitzung?.lack, a ? a.nummer : sitzung?.nummer);
}
/** Unter-/Übersteuern und Winkel des Autos an jeder Stelle einer Runde (fahrverhalten.ts), einmal je Runde gerechnet */
const balanceSpeicher = new WeakMap<Runde, { m: LenkModell | null; b: Balance | null }>();
function balanceFuer(r: Runde | null): Balance | null {
  if (!r) return null;
  const m = lenkModellFuer(r);
  let e = balanceSpeicher.get(r);
  if (!e || e.m !== m) balanceSpeicher.set(r, (e = { m, b: balance(r.punkte, RASTER, m) }));
  return e.b;
}
/** Farbe einer Stelle auf der Karte: pink = Übersteuern, türkis = Untersteuern, null = unauffällig */
const balanceFarbe = (b: Balance | null) => (b ? (i: number) => { const g = b.grad[i] ?? 0; return balanceStaerke(g) > 0.08 ? (g > 0 ? ueberFarbe() : unterFarbe()) : null; } : undefined);
const tipps = new TippSpalte($("vTipps"), (k) => kurveAbspielen(k));
tipps.onZoom = () => vKarteZeichnen();
tipps.onBegriff = (id) => begriffZeigen(id);
tipps.pole = pole;
tipps.onAbo = aboOeffnen;
let vCursor: number | null = null;
let vAusschnitt: { von: number; bis: number } | null = null;
let vProjektion: KartenProjektion | null = null;
let vKurveAktiv: Kurve | null = null;
const vAbspieler = new Abspieler(() => abspielenZeigen());
// Diagramme in der großen Ansicht: ziehen = Stelle wählen, das Auto fährt mit (Wunsch 04.12.)
const spurLeiste = new SpurLeiste($<HTMLCanvasElement>("vSpurBild"));
spurLeiste.onStelle = (i) => {
  const d = vKarteDaten;
  if (!d?.sr || !d.sx) return;
  if (vAbspieler.laeuft) vAbspieler.pause();
  const spurGezeigt = v3d.folgen === "ref" && v3d.bild !== "geteilt" ? d.sr : d.sx;
  vAbspieler.setzen(Math.max(0.001, zeitBeiStelle(spurGezeigt, i)));
};
// Ansicht der Karte: von oben oder Mitfahren hinter dem Auto (3D, Wunsch 02.12.) – gemerkt auf diesem PC
let vAnsicht: "oben" | "3d" = (() => { try { return localStorage.getItem("gsra_vergleich_ansicht") === "3d" ? "3d" : "oben"; } catch { return "oben"; } })();
const baender = new WeakMap<Karte, Band>();
function bandFuer(k: Karte): Band {
  let b = baender.get(k);
  if (!b) {
    b = bandBauen(k);
    baender.set(k, b);
  }
  return b;
}

/** Abstand im Moment des Abspielens: „Du 0,42 s hinter der Referenz“ */
function abstandJetzt(): string | null {
  const d = vKarteDaten;
  if (!d?.sr || !d.sx || (vAbspieler.zeit <= 0 && !vAbspieler.laeuft)) return null;
  const a = abstandBei(d.sr, d.sx, stelleBeiZeit(d.sx, vAbspieler.zeit));
  return Math.abs(a) < 0.0005 ? "gleichauf" : `Du ${zahl(Math.abs(a), 3)} s ${a > 0 ? "hinter" : "vor"} der Referenz`;
}

/** Rundenzeiten des Paars für die Bilanz in der Tipps-Spalte */
const tippZeiten = () => (auswahl.ref && auswahl.x ? { ref: auswahl.ref.zeit, du: auswahl.x.zeit } : null);

/** Schieberegler der Zeitleiste: 100.000 Stufen – bei 100 s Rundenzeit eine Tausendstelsekunde je Stufe */
const ZEIT_STUFEN = 100_000;
/** Stand beim Abspielen: Zeit, Abstand, Knopf, Schieberegler – und die Karte neu */
function abspielenZeigen() {
  const d = vKarteDaten;
  const knopf = document.getElementById("vAbspielKnopf");
  if (knopf) {
    const wort = vAbspieler.laeuft ? "Pause" : vAbspieler.zeit > 0 ? "Weiter" : "Zusammen fahren";
    knopf.classList.toggle("laeuft", vAbspieler.laeuft);
    knopf.setAttribute("aria-label", wort);
    knopf.title = wort;
  }
  const regler = document.getElementById("vZeit") as HTMLInputElement | null;
  if (regler && vAbspieler.dauer > 0) regler.value = String(Math.round((vAbspieler.zeit / vAbspieler.dauer) * ZEIT_STUFEN));
  const stand = document.getElementById("vStand");
  if (stand && d?.sr && d.sx) {
    const abstand = abstandJetzt();
    if (abstand === null) stand.textContent = vAnsicht === "3d" ? "Kurve oben auf der Zeitleiste wählen oder ▶ drücken" : "Kurvennummer anklicken: Zoom auf die Kurve";
    else stand.replaceChildren(neu("strong", "", zeitText(vAbspieler.zeit)), document.createTextNode(` · ${abstand}`));
  }
  // Kurve auf der Zeitleiste hervorheben, in der das gezeigte Auto gerade ist
  if (d?.sr && d.sx && d.kurven) {
    const stelle = stelleBeiZeit(v3d.folgen === "ref" && v3d.bild !== "geteilt" ? d.sr : d.sx, vAbspieler.zeit);
    // „Eine Kurve“ gewählt, aber weit weg geschoben (Zeitleiste, Diagramme): zurück zur ganzen Runde
    if (vKurveAktiv && vAbspieler.zeit > 0) {
      const proM = RASTER / Math.max(500, d.laengeM ?? vLaenge());
      if (stelle < vKurveAktiv.start - 300 * proM || stelle > vKurveAktiv.ende + 200 * proM) {
        vKurveAktiv = null;
        vAusschnitt = null;
      }
    }
    const jetzt = vAbspieler.zeit > 0 ? d.kurven.find((k) => stelle >= k.start && stelle <= k.ende) ?? null : vKurveAktiv;
    for (const b of document.querySelectorAll<HTMLButtonElement>("#vKurvenMarken button")) {
      b.setAttribute("aria-current", String(!!jetzt && b.dataset.nr === String(jetzt.nr)));
    }
  }
  kurvenWahlZeigen();
  vKarteZeichnen();
  geteiltAnsicht?.beobachten();
}

/** Kurven als kleine Marken über der Zeitleiste (an der Zeit, zu der du am Scheitel bist) – anklicken spielt sie ab */
function kurvenMarkenBauen() {
  const ziel = $("vKurvenMarken");
  const d = vKarteDaten;
  geteiltAnsicht?.markenBauen();
  if (!d?.sr || !d.sx || !d.kurven?.length || vAbspieler.dauer <= 0) {
    ziel.replaceChildren();
    return;
  }
  const wichtig = new Set(d.marken.filter((m) => m.wichtig).map((m) => m.text));
  const knoepfe = d.kurven.map((k) => {
    const b = neu("button", wichtig.has(kurveKurz(k)) ? "wichtig" : "", kurveKurz(k));
    b.type = "button";
    b.dataset.nr = String(k.nr);
    b.title = `${kurveText(k)} abspielen`;
    b.setAttribute("aria-label", `${kurveText(k)} abspielen`);
    b.style.left = `${Math.max(0, Math.min(100, (zeitBeiStelle(d.sx!, k.scheitel) / vAbspieler.dauer) * 100))}%`;
    b.addEventListener("click", () => kurveAbspielen(k));
    return b;
  });
  ziel.replaceChildren(...knoepfe);
  // zu eng für Nummern (z. B. Handy, Nordschleife): nur Striche
  const breite = ziel.clientWidth || 300;
  ziel.classList.toggle("eng", d.kurven.length * 18 > breite);
}

/** Zoom auf eine Kurve (Bremszone) und sie abspielen – etwas vor dem Bremsen bis zum Ausgang */
function kurveAbspielen(k: Kurve) {
  const d = vKarteDaten;
  if (!d?.sr || !d.sx) return;
  // eng um die Kurve: höchstens 250 m vor und 220 m nach dem Scheitel (die Bremszone reicht sonst über die Gerade)
  const proM = RASTER / Math.max(500, d.laengeM ?? vLaenge());
  vAusschnitt = {
    von: Math.max(0, Math.max(k.start, k.scheitel - 250 * proM) - 30 * proM),
    bis: Math.min(RASTER, Math.min(k.ende, k.scheitel + 220 * proM) + 30 * proM),
  };
  vKurveAktiv = k;
  // 3D: die Kamera fährt mit, also die ganze Kurvengruppe vom Bremsen bis zum Ausgang (z. B. „Kurve 1 bis 3“)
  const spielVon = vAnsicht === "3d" ? Math.max(0, k.start - 60 * proM) : vAusschnitt.von;
  const spielBis = vAnsicht === "3d" ? Math.min(RASTER, k.ende + 40 * proM) : vAusschnitt.bis;
  // Diagramme zoomen mit auf die Kurve (Wunsch 04.12.: genauer hinschauen)
  spurLeiste.ausschnitt = { von: spielVon, bis: Math.max(spielVon + RASTER * 0.02, spielBis) };
  const von = Math.max(0, Math.min(zeitBeiStelle(d.sr, spielVon), zeitBeiStelle(d.sx, spielVon)) - 0.5);
  const bis = Math.max(zeitBeiStelle(d.sr, spielBis), zeitBeiStelle(d.sx, spielBis));
  vAbspieler.setzen(von);
  vAbspieler.start(bis);
}

function liveKarte(punkt: number | null) {
  const c = document.getElementById("lStrecke") as HTMLCanvasElement | null;
  const h = $("lStreckeHinweis");
  if (!c) return;
  if (!karte) {
    c.hidden = true;
    h.hidden = false;
    h.textContent = zaehler.runden.some((r) => r.gueltig)
      ? "Für die Karte fehlt die Fahrtrichtung aus der Simulation."
      : "Die Karte entsteht nach deiner ersten gültigen Runde.";
    return;
  }
  c.hidden = false;
  h.hidden = true;
  karteZeichnen(c, karte, { verlust: letzterVerlust, marken: kurvenMarken, punkt });
}

/** Strecke, Wetter, Gummispur und beide Autos für ein Bild (Referenz an der Stelle ir, du an ix) – für die 3D-Ansicht und
 *  für das Video */
function dreiAufbauen(d: NonNullable<typeof vKarteDaten>, sz: Szene3d, s3: Strecke3d, ir: number, ix: number, paar: { ref: Runde | null; x: Runde | null }): Auto3d[] {
  const sr = d.sr!, sx = d.sx!;
  sz.streckeSetzen(s3);
  // Sonnenstand, Himmel und Nässe deiner Runde (sonst der Referenz)
  // Regen und Nässe so, wie iRacing sie an dieser Stelle der Runde gemeldet hat
  const wetterRunde = [paar.x, paar.ref].find((r) => r?.bedingungen?.sonne || r?.bedingungen?.himmel != null);
  sz.wetterSetzen(wetterRunde ? { ...wetterRunde.bedingungen, ...wetterBei(wetterRunde.bedingungen, (wetterRunde === paar.x ? ix : ir) / RASTER) } : null);
  sz.spurenSetzen(gummiLinien(d, s3));
  // jedes Auto fährt auf seiner eigenen, wirklich gefahrenen Linie (Wunsch 04.12., Fund 21.12.): GPS aus der
  // Telemetrie-Datei, sonst aus den Fahrdaten; nur wenn das nicht geht, die Mitte (Referenz links, du rechts)
  const [lr, lx] = d.linien ?? [null, null];
  const echtR = pfadFuer(lr?.l, s3), echtX = pfadFuer(lx?.l, s3);
  const pr = echtR ?? ersatzlinie(s3, -0.75), px = echtX ?? ersatzlinie(s3, 0.75);
  const cockpit = (sp: Spur, i: number) => ({ lenkung: wertBei(sp.l, i) || 0, /* unbekannt (GSRA-Referenz): Lenkrad gerade */ tempo: wertBei(sp.v, i) * 3.6, gang: gangBei(sp.gang, i), zeit: wertBei(sp.t, i) });
  // Winkel des Autos zur Fahrspur (Wunsch 07.12.: „dass man sieht, dass man das Heck verliert“): gemessen aus der
  // Querbewegung, sonst aus GPS-Linie gegen Kompass, sonst aus Lenkung gegen Drehung gerechnet
  const balR = balanceFuer(paar.ref), balX = balanceFuer(paar.x);
  const schwimm = (r: Runde | null, b: Balance | null, l: typeof lr, p: Pfad | null, i: number) => {
    if (!r) return 0;
    const w = b?.gemessen ? b.schwimm : (l?.art === "gps" && p ? schwimmFuer(r, p) : null) ?? b?.schwimm;
    return w ? wertBei(w, i) : 0;
  };
  const hinten = (i: number) => abstandBei(sr, sx, i); // + = du bist hinten
  return [
    { stelle: ir, farbe: messfarben().ref, name: namenMitAuto()[0], typ: d.typen?.[0] ?? "gt", bau: d.bau?.[0], pfad: pr, pedale: sr, ...cockpit(sr, ir), abstand: -hinten(ir), schwimm: schwimm(paar.ref, balR, lr, echtR, ir), balance: balR, lack: lackFuer3d("referenz", paar.ref) },
    { stelle: ix, farbe: messfarben().du, name: namenMitAuto()[1], typ: d.typen?.[1] ?? "gt", bau: d.bau?.[1], pfad: px, pedale: sx, ...cockpit(sx, ix), abstand: hinten(ix), schwimm: schwimm(paar.x, balX, lx, echtX, ix), balance: balX, lack: lackFuer3d("du", paar.x) },
  ];
}

/** GSRA-Ladeanzeige über der 3D-Ansicht (Wunsch 22.12.: „der GSRA-Ladevorgang … kann überall eingebaut werden“); null = weg */
let buehneLade: HTMLElement | null = null;
function buehneLaedt(text: string | null) {
  if (!text) {
    buehneLade?.remove();
    buehneLade = null;
    return;
  }
  if (!buehneLade) {
    buehneLade = ladeAnzeige(text);
    buehneLade.classList.add("buehne-lade");
    $("vBuehne").append(buehneLade);
  }
  const zeile = buehneLade.querySelector("p");
  if (zeile && zeile.textContent !== inSprache(text)) zeile.textContent = text;
}
/** Strecken, deren 3D-Fassung schon gebaut ist – beim ersten Mal erst die Ladeanzeige malen, dann rechnen */
const dreiGebaut = new WeakSet<object>();
let dreiGeplant = false;

function vKarteZeichnen() {
  const c = document.getElementById("vStrecke") as HTMLCanvasElement | null;
  const h = $("vStreckeHinweis");
  const c3 = document.getElementById("vStrecke3d") as HTMLCanvasElement | null;
  const d = vKarteDaten;
  if (!c || !d || filmLaeuft) return; // die 3D-Szene gehört gerade dem Video
  if (!d.karte) {
    c.hidden = true;
    if (c3) c3.hidden = true;
    h.textContent = "Für die Karte fehlt die Fahrtrichtung aus der Simulation.";
    return;
  }
  const drei = vAnsicht === "3d" && !!c3 && !!d.sr && !!d.sx;
  c.hidden = drei;
  if (c3) c3.hidden = !drei;
  $("v3dLeiste").hidden = !drei;
  if (!drei) buehneLaedt(null);
  const kasten = $("vKartenKasten");
  kasten.classList.toggle("mit-tipps", drei && kasten.classList.contains("gross") && !kasten.classList.contains("fokus") && !!d.alle?.length);
  // groß: Diagramme zum Schieben unter dem Bild – der Strich steht dort, wo das gezeigte Auto gerade ist; beim Abspielen
  // wandert ein gezoomter Ausschnitt mit
  const mitSpur = kasten.classList.contains("gross") && !!d.sr && !!d.sx;
  $("vSpurLeiste").hidden = !mitSpur;
  $("vSpurKopf").hidden = !mitSpur;
  if (mitSpur && d.sr && d.sx) {
    const gezeigt = v3d.folgen === "ref" && v3d.bild !== "geteilt" ? d.sr : d.sx;
    const stelle = vAbspieler.zeit > 0 ? stelleBeiZeit(gezeigt, vAbspieler.zeit) : vCursor ?? 0;
    if (spurLeiste.ausschnitt && vAbspieler.zeit > 0) spurLeiste.ausschnitt = ausschnittFolgen(spurLeiste.ausschnitt, gezeigt.t.length - 1, stelle);
    spurLeiste.zeichnen(stelle);
  }
  if (drei && c3 && d.sr && d.sx) {
    // Mitfahren: Steht das Abspielen und zeigt die Maus im Diagramm auf eine Stelle: dorthin – mit der Referenz dort, wo
    // sie im selben Moment war (Abgleich „Zeit“) bzw. an derselben Stelle (Abgleich „Strecke“)
    const steht = !vAbspieler.laeuft && vAbspieler.zeit <= 0;
    const t = steht && ebene === "genau" && vCursor !== null ? zeitBeiStelle(d.sx, vCursor) : vAbspieler.zeit;
    let ir = stelleBeiZeit(d.sr, t), ix = stelleBeiZeit(d.sx, t);
    let text = abstandJetzt() ?? undefined;
    const geteilt = v3d.bild === "geteilt";
    if (v3d.abgleich === "strecke") {
      const stelle = v3d.folgen === "ref" && !geteilt ? ir : ix;
      ir = ix = stelle;
      if (!steht || vCursor !== null) {
        const a = abstandBei(d.sr, d.sx, stelle);
        text = Math.abs(a) < 0.005 ? "hier gleichauf" : `Du hier ${zahl(Math.abs(a), 2)} s ${a > 0 ? "hinter" : "vor"} der Referenz`;
      }
    }
    const folgtStelle = v3d.folgen === "ref" && !geteilt ? ir : ix;
    const grundlage = d.profil ?? d.karte;
    if (szene === undefined || !dreiGebaut.has(grundlage)) {
      buehneLaedt("3D-Strecke wird geladen …");
      if (dreiGeplant) return;
      dreiGeplant = true;
      // zwei Bilder abwarten, damit die Anzeige wirklich zu sehen ist (auch wenn das Fenster gerade verdeckt ist)
      window.setTimeout(() => {
        dreiGeplant = false;
        dreiGebaut.add(grundlage);
        szeneHolen();
        if (vAnsicht === "3d") vKarteZeichnen();
      }, 60);
      return;
    }
    const sz = szeneHolen();
    const s3 = sz ? strecke3dFuer(d) : null;
    if (sz && s3 && !sz.bereitFuer(d.typen ?? ["gt"], d.bau)) {
      // nur beim allerersten Mal (oder nach einem Treiber-Update): Grafikprogramme werden im Hintergrund eingerichtet
      buehneLaedt("3D-Grafik wird einmalig für dein Gerät eingerichtet …");
      h.textContent = "";
      window.setTimeout(() => { if (vAnsicht === "3d" && aktiverReiter === "vergleich") vKarteZeichnen(); }, 150);
      return;
    }
    if (sz && s3) {
      const autos = dreiAufbauen(d, sz, s3, ir, ix, auswahl), [lr, lx] = d.linien ?? [null, null];
      const zoom = v3d.kamera === "cockpit" ? 1 : zoom3d[v3d.kamera];
      const blick = v3d.kamera === "cockpit" ? undefined : blick3d[v3d.kamera];
      blickKnopfZeigen();
      const ideal = v3d.ideal === "an" ? pfadFuer(d.ideal ?? undefined, s3) : null;
      if (sz.zeichnen(c3, autos, { kamera: v3d.kamera, geteilt, folgen: v3d.folgen === "ref" ? 0 : 1, linie: v3d.linie, ideal, marken: d.marken, text, zoom, blick })) {
        buehneLaedt(null);
        // unter dem Bild steht ehrlich, woher Strecke und Linien stammen
        const g = d.gemeinsam, pa = d.profil?.ausRunden;
        const quelle = g ? `Strecke aus den gemeinsamen Daten (${g.beitraege} Fahrer, ${g.runden} ${g.runden === 1 ? "Runde" : "Runden"}${g.eigenesProfil ? " und deine eigenen" : ""}).`
          : pa ? `Strecke aus ${d.profil!.runden === 1 ? "einer Runde" : `${d.profil!.runden} Runden`} gerechnet${pa.mitHoehe ? "" : ", ohne Höhen"} – jede weitere Runde macht Breite und Randsteine genauer.`
            : d.profil ? `Strecke aus deiner Telemetrie-Datei (${d.profil.runden} ${d.profil.runden === 1 ? "Runde" : "Runden"}).` : "Nur die Form der Strecke: In diesen Runden fehlen Daten für Breite und Randsteine.";
        const ART = { gps: "aus GPS", gemessen: "aus Tempo und Fahrtrichtung gemessen", gerechnet: "gerechnet, auf etwa einen Meter genau (ältere Aufzeichnung)" } as const;
        const ohne = ohneLenkung(auswahl.ref), wie = (l: typeof lr) => (l ? ART[l.art] : "nicht bestimmbar (Lücke in der Runde) – gezeigt wird die Streckenmitte");
        h.textContent = `${quelle} Fahrlinie: ${ohne ? `deine ${wie(lx)}. Linie und Lenkung der GSRA-Referenz sind nicht bekannt, ihr Auto fährt auf der Streckenmitte` : wie(lr) === wie(lx) ? `beide ${wie(lx)}` : `deine ${wie(lx)}, Referenz ${wie(lr)}`}.`;
        if (kasten.classList.contains("mit-tipps") && d.alle) {
          tipps.zeigen(d.paar ?? "", d.alle, folgtStelle, d.zusammenfassung ?? "", vKurveAktiv, tippZeiten(), d.verhalten ?? []);
          // kleine 3D-Ansicht der Kurve in der Tipp-Karte (nur wenn sichtbar – auf dem Handy ausgeblendet)
          const k = tipps.kurve;
          if (k && tipps.bild3d.isConnected && tipps.bild3d.clientWidth > 0) {
            // schafft das Gerät nicht jedes Bild, zeichnet die kleine Kurvenansicht beim Abspielen nur jedes zweite Mal mit
            if (!sz.halbeRate || !vAbspieler.laeuft || (!sz.ausgelassen && ++kurveTakt % 2 === 0)) sz.kurveZeichnen(tipps.bild3d, autos, { von: k.start, scheitel: k.scheitel, bis: k.ende, folgen: v3d.folgen === "ref" ? 0 : 1, linie: v3d.linie, ideal, zoom: tipps.zoom, blick: tipps.blick });
            tipps.massstab = sz.kurveMassstab;
          }
        }
        return;
      }
    }
    // ohne WebGL: die einfache Ansicht (Canvas 2D)
    buehneLaedt(null);
    zeichnen3d(c3, bandFuer(d.karte), {
      folgen: folgtStelle,
      autos: [{ i: ir, farbe: messfarben().ref, name: namenMitAuto()[0] }, { i: ix, farbe: messfarben().du, name: namenMitAuto()[1] }],
      flaechen: d.profil?.flaechen ?? [], marken: d.marken, text,
    });
    if (kasten.classList.contains("mit-tipps") && d.alle) tipps.zeigen(d.paar ?? "", d.alle, folgtStelle, d.zusammenfassung ?? "", vKurveAktiv, tippZeiten(), d.verhalten ?? []);
    h.textContent = "Einfache Ansicht: Dieses Gerät kann die 3D-Grafik (WebGL) nicht zeigen.";
    return;
  }
  h.textContent = ebene === "genau" ? "Gelber Punkt = Stelle unter der Maus im Diagramm." : "Rote Kreise = Kurven mit dem größten Zeitverlust.";
  const spielt = vAbspieler.laeuft || vAbspieler.zeit > 0;
  const autos = spielt && d.sr && d.sx
    ? [{ i: stelleBeiZeit(d.sr, vAbspieler.zeit), farbe: messfarben().ref, name: namenMitAuto()[0] }, { i: stelleBeiZeit(d.sx, vAbspieler.zeit), farbe: messfarben().du, name: namenMitAuto()[1] }]
    : [];
  vProjektion = karteZeichnen(c, d.karte, {
    verlust: d.verlust, marken: d.marken, punkt: ebene === "genau" && !spielt ? vCursor : null,
    ausschnitt: vAusschnitt, autos, flaechen: vAusschnitt && d.profil ? d.profil.flaechen : d.flaechen ?? [],
    // Zoom auf eine Kurve: echte Breite und beide gefahrenen Linien, rutschende Stellen gefärbt
    rand: d.profil?.seiten ?? (d.profil?.halbe ? { r: d.profil.halbe, l: d.profil.halbe } : null),
    linien: [
      ...(d.ideal && v3d.ideal === "an" ? [{ l: d.ideal, farbe: "#ffffff", gestrichelt: true }] : []),
      ...[{ l: d.linien?.[0], farbe: messfarben().ref, b: auswahl.ref }, { l: d.linien?.[1], farbe: messfarben().du, b: auswahl.x }].flatMap((z) => (z.l ? [{ l: z.l.l, farbe: z.farbe, farbeBei: balanceFarbe(balanceFuer(z.b)) }] : [])),
    ],
  });
}

// Bedienung des Abspielens
$("vAbspielKnopf").addEventListener("click", () => vAbspieler.umschalten());
$("vZurueck").addEventListener("click", () => vAbspieler.springen(-5));
$("vVor").addEventListener("click", () => vAbspieler.springen(5));
// Tempo: ein Knopf, jeder Klick das nächste Tempo
const TEMPI = [0.25, 0.5, 1, 2, 4];
$("vTempo").addEventListener("click", () => {
  const jetzt = TEMPI.indexOf(vAbspieler.tempo);
  vAbspieler.tempo = TEMPI[(jetzt + 1) % TEMPI.length] ?? 1;
  $("vTempo").textContent = `${zahl(vAbspieler.tempo, vAbspieler.tempo < 1 ? 2 : 0)}×`;
});
$<HTMLInputElement>("vZeit").addEventListener("input", (e) => vAbspieler.setzen((Number((e.target as HTMLInputElement).value) / ZEIT_STUFEN) * vAbspieler.dauer));
// Ganze Runde / Kurve davor / danach (Wunsch 04.12.: statt „Ganze Strecke“, das nach dem Klick verschwand) – die Knöpfe
// bleiben immer an ihrem Platz; der Name zeigt die gewählte Kurve
$("vGanzeRunde").addEventListener("click", () => {
  vAusschnitt = null;
  vKurveAktiv = null;
  spurLeiste.ausschnitt = null;
  if (vAbspieler.laeuft) vAbspieler.start(); // weiter bis zum Rundenende statt am Ende der Kurve anzuhalten
  abspielenZeigen();
});
function kurveSchritt(richtung: 1 | -1) {
  const d = vKarteDaten;
  const ks = d?.kurven ?? [];
  if (!d?.sr || !d.sx || !ks.length) return;
  let ziel: Kurve | undefined;
  const aktiv = vKurveAktiv ? ks.findIndex((k) => k.nr === vKurveAktiv!.nr) : -1;
  if (aktiv >= 0) ziel = ks[(aktiv + richtung + ks.length) % ks.length];
  else {
    const st = stelleBeiZeit(v3d.folgen === "ref" && v3d.bild !== "geteilt" ? d.sr : d.sx, vAbspieler.zeit);
    ziel = richtung > 0 ? ks.find((k) => k.scheitel > st + 1) ?? ks[0] : [...ks].reverse().find((k) => k.scheitel < st - 1) ?? ks[ks.length - 1];
  }
  if (ziel) kurveAbspielen(ziel);
}
$("vKurveZurueck").addEventListener("click", () => kurveSchritt(-1));
$("vKurveVor").addEventListener("click", () => kurveSchritt(1));
// „Eine Kurve“: die Kurve, in der das gezeigte Auto gerade ist (sonst die nächste) – vom Bremsen bis zum Ausgang
$("vNurKurve").addEventListener("click", () => {
  const d = vKarteDaten;
  if (vKurveAktiv || !d?.sr || !d.sx || !d.kurven?.length) return;
  const lage = kurveBei(d.kurven, stelleBeiZeit(v3d.folgen === "ref" && v3d.bild !== "geteilt" ? d.sr : d.sx, vAbspieler.zeit));
  if (lage) kurveAbspielen(lage.kurve);
});
function kurvenWahlZeigen() {
  const ks = vKarteDaten?.kurven ?? [];
  $("vGanzeRunde").setAttribute("aria-pressed", String(!vKurveAktiv));
  $("vNurKurve").setAttribute("aria-pressed", String(!!vKurveAktiv));
  $<HTMLButtonElement>("vNurKurve").disabled = !ks.length;
  $("vKurvenWahl").hidden = !vKurveAktiv;
  const name = $("vKurveName");
  name.textContent = vKurveAktiv ? kurveText(vKurveAktiv) : "–";
  name.title = name.textContent;
}
// Feine Schritte (Wunsch 04.12., „sehr wichtig“; 05.12.: verständlich als „Springen um 0,1 / 0,01 / 0,001 s“) – je
// Klick oder Pfeiltaste; zwischen zwei Messpunkten (iRacing misst 60-mal je Sekunde) wird gleichmäßig weitergerechnet
const SCHRITTE = [0.1, 0.01, 0.001];
let feinSchritt = (() => {
  try {
    const w = Number(localStorage.getItem("gsra_schritt"));
    return SCHRITTE.includes(w) ? w : 0.01;
  } catch {
    return 0.01;
  }
})();
function schrittZeigen() {
  for (const b of document.querySelectorAll<HTMLButtonElement>("#vSchritte [data-schritt]")) b.setAttribute("aria-pressed", String(Number(b.dataset.schritt) === feinSchritt));
}
schrittZeigen();
for (const b of document.querySelectorAll<HTMLButtonElement>("#vSchritte [data-schritt]")) {
  b.addEventListener("click", () => {
    const w = Number(b.dataset.schritt);
    if (!SCHRITTE.includes(w)) return;
    feinSchritt = w;
    try {
      localStorage.setItem("gsra_schritt", String(feinSchritt));
    } catch {
      /* privater Modus */
    }
    schrittZeigen();
  });
}
function feinGehen(richtung: 1 | -1, mal = 1) {
  if (vAbspieler.dauer <= 0) return;
  if (vAbspieler.laeuft) vAbspieler.pause();
  vAbspieler.setzen(Math.max(0.001, vAbspieler.zeit + richtung * feinSchritt * mal));
}
$("vFeinZurueck").addEventListener("click", () => feinGehen(-1));
$("vFeinVor").addEventListener("click", () => feinGehen(1));

// 3D-Zoom (Wunsch 04.12., „ganz wichtig“): Mausrad, Touchpad (Zusammenziehen = Strg + Rad) und zwei Finger – im
// Verfolger und von oben, nicht im Cockpit. Klein: nur mit Strg (sonst scrollt die Seite nicht mehr); groß: immer.
// Doppelklick setzt zurück. Je Kamera gemerkt.
const ZOOM_GRENZEN = { verfolger: [0.35, 1.6], oben: [0.3, 3] } as const;
const zoom3d = (() => {
  const z = { verfolger: 1, oben: 1 };
  try {
    const roh = JSON.parse(localStorage.getItem("gsra_3d_zoom") ?? "{}") as Record<string, unknown>;
    for (const k of ["verfolger", "oben"] as const) {
      const w = Number(roh[k]);
      if (Number.isFinite(w)) z[k] = Math.max(ZOOM_GRENZEN[k][0], Math.min(ZOOM_GRENZEN[k][1], w));
    }
  } catch {
    /* Standard */
  }
  return z;
})();
// Blick frei drehen/verschieben (Wunsch 06.12.) – je Kamera, nur für diese Sitzung (beim nächsten Start wieder gerade)
const blick3d: { verfolger: Blick; oben: Blick } = { verfolger: BLICK_NULL, oben: BLICK_NULL };
function blickKnopfZeigen() {
  const k = document.getElementById("v3dBlickZurueck");
  if (k) k.hidden = v3d.kamera === "cockpit" || !blickVeraendert(blick3d[v3d.kamera]);
  document.getElementById("vStrecke3d")?.classList.toggle("fest", v3d.kamera === "cockpit");
}
let zeichnenGeplant = false;
function baldZeichnen() {
  if (zeichnenGeplant) return;
  zeichnenGeplant = true;
  requestAnimationFrame(() => {
    zeichnenGeplant = false;
    vKarteZeichnen();
  });
}
spurLeiste.onAusschnitt = baldZeichnen;
function zoomen(faktor: number, setzen?: number): boolean {
  const k = v3d.kamera;
  if (k === "cockpit") return false;
  const [lo, hi] = ZOOM_GRENZEN[k];
  const neu = Math.max(lo, Math.min(hi, setzen ?? zoom3d[k] * faktor));
  if (neu !== zoom3d[k]) {
    zoom3d[k] = neu;
    try {
      localStorage.setItem("gsra_3d_zoom", JSON.stringify(zoom3d));
    } catch {
      /* privater Modus */
    }
    baldZeichnen();
  }
  return true;
}
let zoomHinweisUhr = 0;
function zoomHinweis(text: string) {
  const h = $("v3dZoomHinweis");
  h.textContent = text;
  h.hidden = false;
  clearTimeout(zoomHinweisUhr);
  zoomHinweisUhr = window.setTimeout(() => { h.hidden = true; }, 1600);
}
{
  const c3 = $<HTMLCanvasElement>("vStrecke3d");
  const gross = () => $("vKartenKasten").classList.contains("gross");
  c3.addEventListener("wheel", (e) => {
    if (v3d.kamera === "cockpit") return;
    if (!gross() && !e.ctrlKey) {
      zoomHinweis("Zoomen: Strg + Mausrad – oder groß öffnen");
      return;
    }
    e.preventDefault();
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    zoomen(Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015)));
  }, { passive: false });
  c3.addEventListener("dblclick", () => {
    if (v3d.kamera === "cockpit") return;
    const gedreht = blickVeraendert(blick3d[v3d.kamera]);
    blick3d[v3d.kamera] = BLICK_NULL;
    zoomen(1, 1);
    baldZeichnen();
    zoomHinweis(gedreht ? "Blick und Zoom zurückgesetzt" : "Zoom zurückgesetzt");
  });
  // Maus darüber: Zeiger als Hand über Kurvennummern und der Mini-Karte
  c3.addEventListener("pointermove", (e) => {
    const sz = szene;
    if (!sz || e.pointerType !== "mouse" || e.buttons) return;
    const r = c3.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    c3.classList.toggle("zeigt", sz.markeBei(x, y) != null || sz.stelleAufKarte(x, y) != null);
  });
  // Ziehen dreht den Blick um das Auto, Shift-/Rechts-Ziehen oder zwei Finger verschieben, zwei Finger zoomen (Wunsch 06.12.);
  // ein kurzer Tipp/Klick: Kurvennummer oder Mini-Karte getroffen?
  let blickGezeigt = false;
  gestenEinrichten(c3, {
    aktiv: () => v3d.kamera !== "cockpit",
    blick: () => (v3d.kamera === "cockpit" ? BLICK_NULL : blick3d[v3d.kamera]),
    setzen: (b) => {
      if (v3d.kamera === "cockpit") return;
      blick3d[v3d.kamera] = b;
      if (!blickGezeigt) {
        blickGezeigt = true;
        zoomHinweis("Doppelklick oder ⟲ oben: Blick zurück");
      }
      baldZeichnen();
    },
    massstab: () => szene?.massstab ?? 0.1,
    zoomen: (f) => { zoomen(f); },
    tippen: (x, y) => {
      const sz = szene, d = vKarteDaten;
      if (!sz || !d?.sr || !d.sx) return;
      const marke = sz.markeBei(x, y);
      const kurve = marke != null ? d.kurven?.find((k) => k.scheitel === marke) : undefined;
      if (kurve) {
        kurveAbspielen(kurve);
        return;
      }
      const stelle = sz.stelleAufKarte(x, y);
      if (stelle != null) {
        // Mini-Karte: dorthin springen (ganze Runde, Abspielen läuft weiter, falls es lief)
        vAusschnitt = null;
        vKurveAktiv = null;
        const spur = v3d.folgen === "ref" && v3d.bild !== "geteilt" ? d.sr : d.sx;
        const lief = vAbspieler.laeuft;
        vAbspieler.setzen(Math.max(0.001, zeitBeiStelle(spur, stelle)));
        if (lief) vAbspieler.start();
      }
    },
  });
  $("v3dBlickZurueck").addEventListener("click", () => {
    if (v3d.kamera === "cockpit") return;
    blick3d[v3d.kamera] = BLICK_NULL;
    baldZeichnen();
  });
}

// Diagramme groß (Wunsch 04.12.): Diagramme füllen den Platz, 3D wird kleiner, Tipps verschwinden, Zeile „Abstand“ dazu
function fokusSetzen(an: boolean) {
  const kasten = $("vKartenKasten");
  kasten.classList.toggle("fokus", an);
  $("vFokus").setAttribute("aria-pressed", String(an));
  $("vFokusText").textContent = an ? "Kleiner" : "Größer";
  $("vFokus").title = an ? "Diagramme kleiner (Taste D)" : "Diagramme größer (Taste D)";
  spurLeiste.mitAbstand = an;
  baldZeichnen();
}
$("vFokus").addEventListener("click", () => fokusSetzen(!$("vKartenKasten").classList.contains("fokus")));
// „Werte“ (Wunsch 06.12.: Gang und alle sinnvollen Messwerte): Zeilen der Diagramme an- und abwählen, gemerkt hier
{
  const SPEICHER = "gsra_spur_zeilen";
  spurLeiste.sichtbar = zeilenLesen(zeilenErgaenzen(speicherLesen(SPEICHER), speicherLesen(SPEICHER + "_v") === 2));
  speicherSchreiben(SPEICHER, spurLeiste.sichtbar);
  speicherSchreiben(SPEICHER + "_v", 2);
  // Großansicht einzelner Diagramme: Knöpfe (dazunehmen, herausnehmen, alle) in der Kopfzeile
  spurLeiste.wahlIn($("vSpurEinzeln"));
  const knopf = $("vWerteKnopf"), menue = $("vWerteMenue");
  // Wunsch 07.12. („übersichtlicher, Begriffe ausschreiben und erklären“): Schnellwahl Einfach/Standard/Alles, Werte
  // nach Gruppen, jede mit Farbe (wie im Diagramm) und kurzer Erklärung direkt darunter
  const setzen = (ids: readonly ZeilenId[]) => {
    spurLeiste.sichtbar = zeilenLesen(ZEILEN_WAHL.map((x) => x.id).filter((id) => ids.includes(id)));
    speicherSchreiben(SPEICHER, spurLeiste.sichtbar);
    spurLeiste.einzelnSetzen([]); // neue Auswahl: wieder alle zeigen
    fuellen();
    baldZeichnen();
  };
  const fuellen = () => {
    const jetzt = new Set(spurLeiste.sichtbar);
    const vorlagen = neu("div", "werte-vorlagen");
    vorlagen.append(...ZEILEN_VORLAGEN.map((v) => {
      const b = neu("button", "", v.name);
      b.type = "button";
      b.title = v.hilfe;
      b.setAttribute("aria-pressed", String(v.ids.length === jetzt.size && v.ids.every((id) => jetzt.has(id))));
      b.addEventListener("click", () => setzen(v.ids));
      return b;
    }));
    const teile: HTMLElement[] = [neu("strong", "werte-titel", "Schnellwahl"), vorlagen];
    for (const g of ["vergleich", "tempo", "pedale", "auto"] as const) {
      teile.push(neu("strong", "werte-titel", GRUPPEN_NAME[g]));
      for (const z of ZEILEN_WAHL.filter((x) => x.gruppe === g)) {
        const b = neu("button", "werte-wahl");
        b.type = "button";
        b.setAttribute("aria-pressed", String(jetzt.has(z.id)));
        b.style.setProperty("--farbe", z.farbe);
        b.append(neu("span", "", z.titel), neu("small", "", z.hilfe));
        b.addEventListener("click", () => {
          const an = new Set(spurLeiste.sichtbar);
          if (an.has(z.id)) an.delete(z.id);
          else an.add(z.id);
          setzen([...an]);
        });
        teile.push(b);
      }
    }
    teile.push(neu("small", "werte-fuss", "Im Diagramm: auf den Namen einer Zeile zeigen oder tippen erklärt sie – anklicken (am Handy nochmal tippen) zeigt nur diese Zeile groß; oben lassen sich bis zu drei dazunehmen."));
    menue.replaceChildren(...teile);
  };
  const zu = () => {
    menue.hidden = true;
    knopf.setAttribute("aria-expanded", "false");
  };
  knopf.addEventListener("click", () => {
    const auf = menue.hidden;
    if (auf) fuellen();
    menue.hidden = !auf;
    knopf.setAttribute("aria-expanded", String(auf));
  });
  document.addEventListener("pointerdown", (e) => {
    if (!menue.hidden && !(e.target as HTMLElement).closest(".spur-werte")) zu();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    // Esc schließt erst das Menü bzw. die Einzelansicht eines Diagramms, nicht gleich die große Ansicht
    if (!menue.hidden) {
      e.stopPropagation();
      zu();
    } else if (spurLeiste.einzeln.length && !$("vSpurLeiste").hidden) {
      e.stopPropagation();
      spurLeiste.einzelnSetzen([]);
    }
  }, true);
}
// Tasten in der großen Ansicht: ← → feine Schritte (Umschalt = 10×), Leertaste Abspielen, + − Zoom, D Diagramme groß
window.addEventListener("keydown", (e) => {
  if (!$("vKartenKasten").classList.contains("gross") || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
  const ziel = e.target as HTMLElement | null;
  if (ziel && (ziel.closest("input, textarea, select, [contenteditable]") || (ziel.closest("button") && (e.key === " " || e.key === "Enter")))) return;
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") feinGehen(e.key === "ArrowLeft" ? -1 : 1, e.shiftKey ? 10 : 1);
  else if (e.key === " ") vAbspieler.umschalten();
  else if (e.key === "+" || e.key === "=") zoomen(1.2);
  else if (e.key === "-") zoomen(1 / 1.2);
  else if (e.key === "d" || e.key === "D") fokusSetzen(!$("vKartenKasten").classList.contains("fokus"));
  else return;
  e.preventDefault();
});
// Von oben / Mitfahren (3D)
function ansichtSetzen(a: "oben" | "3d") {
  vAnsicht = a;
  try {
    localStorage.setItem("gsra_vergleich_ansicht", a);
  } catch {
    /* privater Modus: nur für diese Sitzung */
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-ansicht]")) b.setAttribute("aria-pressed", String(b.dataset.ansicht === a));
  drei3dFelder();
  abspielenZeigen();
}
/** 3D-Bedienung im Bild: gedrückte Knöpfe, „Kamera bei“ nur mit einem Bild, Erklärung zu „Autos“ */
function drei3dFelder() {
  for (const b of document.querySelectorAll<HTMLButtonElement>("#v3dLeiste [data-kamera]")) b.setAttribute("aria-pressed", String(b.dataset.kamera === v3d.kamera));
  for (const zeile of document.querySelectorAll<HTMLElement>("#v3dMenue .menue-zeile[data-wahl]")) {
    const schl = zeile.dataset.wahl as keyof Optionen3d;
    for (const b of zeile.querySelectorAll<HTMLButtonElement>("[data-wert]")) b.setAttribute("aria-pressed", String(b.dataset.wert === v3d[schl]));
    // geteilt: beide Autos haben ihr eigenes Bild – „Kamera bei“ entfällt
    if (schl === "folgen") zeile.hidden = v3d.bild === "geteilt";
  }
  $("v3dHilfe").textContent = v3d.abgleich === "zeit"
    ? "Echter Abstand: beide Autos zum selben Zeitpunkt seit Rundenbeginn – die Referenz fährt so weit vor dir, wie sie wirklich schneller ist."
    : "Nebeneinander: beide Autos an derselben Stelle der Strecke – so vergleichst du Linie, Bremspunkt und Gas direkt. Der Abstand steht dann nur als Zahl unten.";
}
function v3dSetzen<K extends keyof Optionen3d>(schl: K, wert: string) {
  if (!ERLAUBT_3D[schl].includes(wert)) return;
  (v3d as Record<keyof Optionen3d, string>)[schl] = wert;
  try {
    localStorage.setItem("gsra_3d", JSON.stringify({ ...v3d, v: 2 }));
  } catch {
    /* privater Modus: nur für diese Sitzung */
  }
  drei3dFelder();
  abspielenZeigen();
}
for (const b of document.querySelectorAll<HTMLButtonElement>("#v3dLeiste [data-kamera]")) b.addEventListener("click", () => v3dSetzen("kamera", b.dataset.kamera ?? ""));
for (const zeile of document.querySelectorAll<HTMLElement>("#v3dMenue .menue-zeile[data-wahl]")) {
  const schl = zeile.dataset.wahl as keyof Optionen3d;
  if (!(schl in ERLAUBT_3D)) continue;
  for (const b of zeile.querySelectorAll<HTMLButtonElement>("[data-wert]")) b.addEventListener("click", () => v3dSetzen(schl, b.dataset.wert ?? ""));
}
// kleines Menü: auf/zu, schließt bei Klick daneben oder Esc
function v3dMenue(auf: boolean) {
  $("v3dMenue").hidden = !auf;
  if (auf) $("v3dMenue").style.maxHeight = `${Math.max(160, ($("v3dLeiste").parentElement?.clientHeight ?? 400) - 64)}px`;
  $("v3dMehr").setAttribute("aria-expanded", String(auf));
}
$("v3dMehr").addEventListener("click", (e) => {
  e.stopPropagation();
  v3dMenue($("v3dMenue").hidden !== false);
});
document.addEventListener("click", (e) => {
  if (!$("v3dMenue").hidden && !$("v3dLeiste").contains(e.target as Node)) v3dMenue(false);
});
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("v3dMenue").hidden) {
    e.stopImmediatePropagation();
    v3dMenue(false);
  }
}, true);
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-ansicht]")) {
  b.addEventListener("click", () => ansichtSetzen(b.dataset.ansicht === "3d" ? "3d" : "oben"));
}
// Groß: der Kasten füllt das ganze Fenster; Esc oder der Knopf wieder zurück.
// Fund 21.12. („die Maus geht nach 2 Sekunden weg, ich kann nicht weiterarbeiten“): Bisher schaltete „Groß“ zusätzlich auf
// echtes Vollbild. Dort übergibt Windows das Bild der App direkt der Grafikkarte, und mit manchen Treibern und Monitoren
// (veränderliche Bildrate, Bildebenen) verschwindet dabei der Mauszeiger. Darum bleibt es am PC beim maximierten Fenster –
// so viel Platz wie im Vollbild, nur die Taskleiste bleibt. Echtes Vollbild gibt es weiter mit F11. Auf Handy und Tablet
// (kein Mauszeiger) schaltet der Browser wie bisher ins Vollbild.
let vollbildDurchGross = false, maximiertDurchGross = false;
async function vollbildSetzen(an: boolean) {
  try {
    if (istApp) {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      const f = getCurrentWindow();
      if (an && !(await f.isFullscreen()) && !(await f.isMaximized())) {
        await f.toggleMaximize();
        maximiertDurchGross = true;
      } else if (!an && maximiertDurchGross) {
        maximiertDurchGross = false;
        if (await f.isMaximized()) await f.toggleMaximize();
      }
    } else if (an && !document.fullscreenElement && matchMedia("(pointer: coarse)").matches) {
      await $("vKartenKasten").requestFullscreen();
      vollbildDurchGross = true;
    } else if (!an && document.fullscreenElement && vollbildDurchGross) {
      vollbildDurchGross = false;
      await document.exitFullscreen();
    }
  } catch {
    /* Vollbild nicht erlaubt: dann eben groß im Fenster */
  }
}
function grossSetzen(an: boolean) {
  const kasten = $("vKartenKasten");
  if (kasten.classList.contains("gross") === an) return;
  kasten.classList.toggle("gross", an);
  document.body.classList.toggle("gross-offen", an);
  if (!an) {
    kasten.classList.remove("mit-tipps");
    tipps.leeren();
    fokusSetzen(false);
  }
  $("vGross").setAttribute("aria-pressed", String(an));
  $("vGross").setAttribute("aria-label", an ? "Klein" : "Groß");
  void vollbildSetzen(an);
  requestAnimationFrame(() => vKarteZeichnen());
}
$("vGross").addEventListener("click", () => grossSetzen(!$("vKartenKasten").classList.contains("gross")));
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("vKartenKasten").classList.contains("gross")) grossSetzen(false);
});
// Browser: Esc beendet das Vollbild selbst – dann auch „groß“ beenden
document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement && vollbildDurchGross) {
    vollbildDurchGross = false;
    grossSetzen(false);
  }
});
// Größe geändert (Fenster, Groß, Spalten): neu zeichnen – höchstens einmal je Bild
{
  let geplant = false;
  const beobachter = new ResizeObserver(() => {
    if (geplant) return;
    geplant = true;
    requestAnimationFrame(() => {
      geplant = false;
      vKarteZeichnen();
    });
  });
  beobachter.observe($("vKartenKasten"));
  // die Bühne (3D/Karte) ändert ihre Größe auch, wenn nur die Diagramme höher/niedriger werden – sonst wäre das Bild gestreckt
  beobachter.observe($("vBuehne"));
}
// Griff über den Diagrammen (Wunsch 07.12.: „3D deutlich zu klein“): ziehen = Diagramme höher/niedriger, Pfeiltasten
// in Schritten, Doppelklick = automatisch. Gemerkt als Anteil der Fensterhöhe (passt auf Laptop und großem Bildschirm).
{
  const griff = $("vSpurGriff");
  const kasten = $("vKartenKasten");
  const SPEICHER = "gsra_spur_hoehe";
  const GRENZEN = [12, 62] as const;
  const anwenden = (vh: number | null) => {
    if (vh == null) kasten.style.removeProperty("--spur-nutzer");
    else kasten.style.setProperty("--spur-nutzer", `${vh.toFixed(1)}vh`);
    griff.setAttribute("aria-valuetext", vh == null ? "automatisch" : `${Math.round(vh)} % der Höhe`);
  };
  const merken = (vh: number | null) => {
    try {
      if (vh == null) localStorage.removeItem(SPEICHER);
      else localStorage.setItem(SPEICHER, vh.toFixed(1));
    } catch {
      /* privater Modus */
    }
  };
  let gemerkt = Number.NaN;
  try {
    gemerkt = Number(localStorage.getItem(SPEICHER) ?? Number.NaN);
  } catch {
    /* privater Modus */
  }
  let jetzt: number | null = Number.isFinite(gemerkt) && gemerkt >= GRENZEN[0] && gemerkt <= GRENZEN[1] ? gemerkt : null;
  anwenden(jetzt);
  const hoeheVh = () => ($("vSpurLeiste").getBoundingClientRect().height / Math.max(1, window.innerHeight)) * 100;
  const setzen = (vh: number) => {
    jetzt = Math.max(GRENZEN[0], Math.min(GRENZEN[1], vh));
    anwenden(jetzt);
  };
  let start: { y: number; vh: number; id: number } | null = null;
  const loslassen = () => {
    if (!start) return;
    try { if (griff.hasPointerCapture(start.id)) griff.releasePointerCapture(start.id); } catch { /* schon frei */ }
    start = null;
    griff.classList.remove("zieht");
    merken(jetzt);
  };
  griff.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    start = { y: e.clientY, vh: hoeheVh(), id: e.pointerId };
    try { griff.setPointerCapture(e.pointerId); } catch { /* schon losgelassen */ }
    griff.classList.add("zieht");
  });
  griff.addEventListener("pointermove", (e) => {
    if (!start || e.pointerId !== start.id) return;
    if (e.pointerType === "mouse" && e.buttons === 0) {
      loslassen();
      return;
    }
    // nach oben ziehen = Diagramme höher
    setzen(start.vh + ((start.y - e.clientY) / Math.max(1, window.innerHeight)) * 100);
  });
  griff.addEventListener("pointerup", loslassen);
  griff.addEventListener("pointercancel", loslassen);
  griff.addEventListener("lostpointercapture", loslassen);
  griff.addEventListener("dblclick", () => {
    jetzt = null;
    anwenden(null);
    merken(null);
  });
  griff.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    setzen((jetzt ?? hoeheVh()) + (e.key === "ArrowUp" ? 3 : -3));
    merken(jetzt);
  });
}
ansichtSetzen(vAnsicht);
// Kurvennummer auf der Karte anklicken → Zoom auf die Kurve und abspielen
$("vStrecke").addEventListener("click", (e) => {
  const d = vKarteDaten;
  if (!vProjektion || !d?.kurven) return;
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  const mx = e.clientX - r.left, my = e.clientY - r.top;
  let beste: Kurve | null = null, abstand = 18;
  for (const k of d.kurven) {
    const a = Math.hypot(vProjektion.x(k.scheitel) - mx, vProjektion.y(k.scheitel) - my);
    if (a < abstand) { abstand = a; beste = k; }
  }
  if (beste) kurveAbspielen(beste);
});

// ---------------------------------------------------------------- Referenz aus der Lobby (Schnellster im Feld)
type GegenSchnellsten = { name: string; nummer: string; /** sein Auto, wenn es ein anderes ist */ auto: string | null; zeit: number; meine: number; rueckstand: number; delta: Float64Array;
  verluste: Array<{ kurve: string; verlust: number }> };

/** Mit wem im Feld vergleichen (22.12.)? Nur dasselbe Auto oder die ganze Klasse, so wie iRacing sie nennt */
const KLASSE_SPEICHER = "gsra_vergleich_klasse";
let ganzeKlasse = (() => { try { return localStorage.getItem(KLASSE_SPEICHER) === "1"; } catch { return false; } })();
function schnellsteMeinerKlasse(): FeldRunde | null {
  const fahrer = sitzung?.fahrer ?? [], ich = fahrer.find((x) => x.idx === letztesFeld?.ich);
  const k = ich?.klasse ?? null, name = klasseVon(sitzung?.fahrzeug, ich?.klasseName);
  let best: FeldRunde | null = null;
  for (const r of feldRef.beste.values()) {
    const f = fahrer.find((x) => x.idx === r.idx);
    if (!f || !(k != null && f.klasse != null ? f.klasse === k : name != null && klasseVon(f.fahrzeug, f.klasseName) === name)) continue;
    if (!best || r.zeit < best.zeit) best = r;
  }
  return best;
}
/** Schnellste Runde im Feld mit DEMSELBEN Auto (Rennen mit mehreren Klassen: andere Autos zählen nicht) */
function schnellsteGleichesAuto(): FeldRunde | null {
  const mein = sitzung?.fahrzeug ?? null;
  const fahrer = sitzung?.fahrer ?? [];
  let best: FeldRunde | null = null;
  for (const r of feldRef.beste.values()) {
    const auto = fahrer.find((x) => x.idx === r.idx)?.fahrzeug;
    if (mein && auto && auto !== mein) continue;
    if (!best || r.zeit < best.zeit) best = r;
  }
  return best;
}

function gegenSchnellsten(): GegenSchnellsten | null {
  // Schnellster im Feld (gleiches Auto) – oder die schnellste GSRA-Referenzrunde, wenn sie noch schneller ist
  // (oder der ganzen Klasse, 22.12.)
  const lobby = ganzeKlasse ? schnellsteMeinerKlasse() ?? schnellsteGleichesAuto() : schnellsteGleichesAuto();
  // … beide bei der Nässe von jetzt
  const hier: Referenz | undefined = referenzenJetzt()[0], andere = ganzeKlasse && klassenReferenz && (fahrbahnVon(klassenReferenz.naesse) ?? "trocken") === jetztGruppe() && !(hier && hier.zeit <= klassenReferenz.zeit) ? klassenReferenz : null;
  const ref = andere ?? hier;
  const s: FeldRunde | null = ref && (!lobby || ref.zeit < lobby.zeit - 0.0005) ? { idx: -1, runde: 0, zeit: ref.zeit, t: ref.t, naesse: ref.naesse } : lobby;
  const beste = besteFuer();
  if (!s || !beste || beste.punkte.length < 10) return null;
  const L = laenge() ?? 4000;
  const meine = spur(beste);
  const d = deltaZu(s, meine.t);
  const kurven = kurvenFinden(meine, L);
  const info = (sitzung?.fahrer ?? []).find((x) => x.idx === s.idx);
  const sein = s.idx === -1 ? andere?.auto : info?.fahrzeug;
  return {
    auto: sein && sein !== sitzung?.fahrzeug ? sein : null,
    name: s.idx === -1 ? "GSRA-Referenzrunde" : info?.name ?? `Auto ${s.idx}`, nummer: s.idx === -1 ? "" : info?.nummer ?? "", zeit: s.zeit, meine: beste.zeit, rueckstand: beste.zeit - s.zeit, delta: d,
    verluste: kurven.map((k) => ({ kurve: k.name ?? String(k.nr), verlust: verlustIn(d, k.start, k.ende) })).sort((a, b) => b.verlust - a.verlust),
  };
}

function gegenSchnellstenLage(): Record<string, unknown> | null {
  const g = gegenSchnellsten();
  if (!g) return null;
  return {
    fahrer: `${g.nummer ? `#${g.nummer} ` : ""}${g.name}`,
    ...(g.auto ? { sein_auto: g.auto, hinweis: "anderes Auto derselben Klasse: hat andere Stärken, Bremspunkte nicht eins zu eins übernehmen" } : {}),
    seine_zeit_s: runden3(g.zeit), seine_zeit_text: zeitText(g.zeit),
    meine_bestzeit_s: runden3(g.meine), meine_bestzeit_text: zeitText(g.meine), rueckstand_s: runden3(g.rueckstand),
    // nach Kurvennummer (Fahrtrichtung) sortiert, „rang“ = wo am meisten liegt (Fund 28.11.: „nach Kurve 6 folgt Kurve 5“)
    groesste_verluste: g.verluste.filter((v) => v.verlust > 0.02).slice(0, 3).map((v, i) => ({ kurve: `Kurve ${v.kurve}`, rang: i + 1, verlust_s: runden3(v.verlust) }))
      .sort((a, b) => a.kurve.localeCompare(b.kurve, "de", { numeric: true })),
    hier_schneller: g.verluste.filter((v) => v.verlust < -0.02).slice(-2).map((v) => ({ kurve: `Kurve ${v.kurve}`, gewinn_s: runden3(-v.verlust) }))
      .sort((a, b) => a.kurve.localeCompare(b.kurve, "de", { numeric: true })),
  };
}

// Team und GSRA-Referenzen im Vergleich (SQL 078)
const fremdeAnsicht = fremdeEinrichten({
  bereit: () => angemeldet() && !demo.laeuft, pole: hatPole, alliance: () => hatAlliance() && !demo.laeuft,
  kasten: (was, titel) => poleKasten(was, aboOeffnen, true, titel),
  kurzesAuto: (auto, meins) => (meins ? kurzNamen(auto, meins)[0] : auto), zeitText, hinweis, nehmen: fremdeNehmen,
  nochmal: (schluessel) => {
    const r = fremde.find((q) => herkunft(q)?.schluessel === schluessel);
    if (r) fremdeWaehlen(r);
    return !!r;
  },
  autoKonto: kontoAutoAn, eingeschaltet: () => kontoRundenSteuerung.abgleichBald(),
});
beiKontoWechsel(() => {
  fremdeWeg();
  fremdeAnsicht.vergessen();
});
/** „Vergleichen“ bei den Referenz-Kärtchen: deine schnellste Runde dort mit demselben Auto bei gleicher Nässe daneben */
async function mitReferenzVergleichen(z: RefZeile, k: RefKarte) {
  if (archiv.strecke !== k.strecke) await streckeWaehlen(k.strecke);
  const da = [...archiv.runden, ...(sitzung?.strecke === k.strecke ? zaehler.runden : [])].filter((r) => r.punkte.length > 10 && autoDerRunde(r) === k.fahrzeug);
  const meine = schnellsteBei(da, k.gruppe) ?? da.find((r) => r.gueltig) ?? null;
  if (!meine) return void hinweis("Hier hast du mit diesem Auto noch keine Runde. Fahr eine, dann kannst du sie vergleichen.", "fehler");
  if (geteilterVergleich) {
    geteiltWeg();
    geteiltAnsicht?.beenden();
    vergleichInAdresse(null);
  }
  auswahl = { ref: herkunft(auswahl.ref) ? auswahl.ref : null, x: meine };
  const schon = fremde.find((r) => herkunft(r)?.schluessel === refSchluessel(z.id));
  if (schon) {
    if (auswahl.ref !== schon) fremdeWaehlen(schon);
    else vergleichZeigen();
  } else fremdeNehmen(await referenzHolen(z.id));
  document.querySelector(".seite[data-seite='vergleich'] .leiste")?.scrollIntoView({ block: "start" });
}
// GSRA-Referenzrunden als Kärtchen (SQL 061) – lädt höchstens einmal pro Minute nach
const refAnsicht = referenzAnsicht({
  pole: hatPole, vergleichen: mitReferenzVergleichen,
  kasten: () => poleKasten("Tempo, Gas, Bremse und Gang der Referenz neben deinen – Kurve für Kurve, mit dem Grund für jeden Verlust.", aboOeffnen, true),
  angemeldet: () => angemeldet() && !demo.laeuft,
  zeitText: (s) => zeitText(s),
  aktuell: () => ({ strecke: sitzung?.strecke ?? null, fahrzeug: sitzung?.fahrzeug ?? null, gruppe: jetztGruppe() }),
  hinweis: (t, art) => hinweis(t, art ?? "ok"),
  geaendert: () => { fremdeAnsicht.referenzenNeu(); void referenzenAktualisieren(true); },
});
beiKontoWechsel(() => void refAnsicht.zeigen(true).catch(() => undefined));

function feldRefZeigen() {
  void refAnsicht.zeigen().catch(() => undefined);
  const g = gegenSchnellsten();
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-feld-umfang]")) b.setAttribute("aria-pressed", String((b.dataset.feldUmfang === "klasse") === ganzeKlasse));
  const text = $("fRefText");
  const liste = $("fRefListe");
  const c = document.getElementById("fRefStrecke") as HTMLCanvasElement | null;
  if (!g) {
    text.textContent = zaehler.beste
      ? "Sobald ein anderes Auto in deiner Sitzung eine saubere Runde gefahren ist, vergleiche ich dich hier mit dem Schnellsten im Feld."
      : "Fahr eine gültige Runde – dann vergleiche ich dich mit dem Schnellsten in deiner Lobby.";
    liste.replaceChildren();
    if (c) c.hidden = true;
    return;
  }
  const wer = `${g.nummer ? `#${g.nummer} ` : ""}${g.name}${g.auto ? ` im ${g.auto}` : ""}`;
  text.textContent = g.rueckstand > 0.005
    ? `Schnellste Runde ${ganzeKlasse ? "deiner Klasse" : "mit diesem Auto"}: ${wer}, ${zeitText(g.zeit)}. Deine Bestzeit ${zeitText(g.meine)} – ${zahl(g.rueckstand, 2)} s langsamer.`
    : `Du bist der Schnellste ${ganzeKlasse ? "deiner Klasse" : "mit diesem Auto"}! ${wer} kommt mit ${zeitText(g.zeit)} am nächsten (${zahl(Math.max(0, -g.rueckstand), 2)} s langsamer als du).`;
  const saetze: string[] = [];
  const verlust = g.verluste.filter((v) => v.verlust > 0.02).slice(0, 3);
  if (verlust.length) saetze.push(`Am meisten verlierst du in ${verlust.map((v) => `Kurve ${v.kurve} (${zahl(v.verlust, 2)} s)`).join(", ")}.`);
  const gewinn = g.verluste.filter((v) => v.verlust < -0.02).slice(-2).reverse();
  if (gewinn.length) saetze.push(`Schneller als ${g.name.split(/\s+/).at(-1)} bist du in ${gewinn.map((v) => `Kurve ${v.kurve} (${zahl(-v.verlust, 2)} s)`).join(" und ")}.`);
  if (g.auto) saetze.push(`Anderes Auto: ${kurzNamen(g.auto, sitzung?.fahrzeug ?? "")[0]} und ${kurzNamen(g.auto, sitzung?.fahrzeug ?? "")[1]} haben verschiedene Stärken – übernimm Linie und Rhythmus, nicht jeden Bremspunkt.`);
  saetze.push("Tipp: Schau dir die markierte Stelle im Reiter „Vergleich“ mit deinen eigenen Runden genauer an – Bremspunkt und Gas zeigen dir, WIE du die Zeit holst.");
  liste.replaceChildren(...saetze.map((s) => neu("li", "", s)));
  if (c) {
    c.hidden = !karte;
    if (karte) karteZeichnen(c, karte, { verlust: verlustJeAbschnitt(g.delta), marken: kurvenMarken, punkt: null });
  }
}

for (const b of document.querySelectorAll<HTMLButtonElement>("[data-feld-umfang]")) b.addEventListener("click", () => {
  ganzeKlasse = b.dataset.feldUmfang === "klasse";
  try { localStorage.setItem(KLASSE_SPEICHER, ganzeKlasse ? "1" : "0"); } catch { /* gilt dann nur bis zum Schließen */ }
  feldRefZeigen();
});

// Vergleich als Bild teilen (Wunsch 07.12.): Zahlen und Kurven aus dem Vergleich, Bilder aus dem, was gerade zu sehen ist.
// Ohne Pole-Abo nur, wo die Zeit liegt – nicht der Rat dazu (wie im Vergleich selbst). Keine Namen.
teilenEinrichten(() => {
  const { ref, x } = auswahl;
  if (!ref || !x || ref === x) return null;
  const sr = spurFein(ref), sx = spurFein(x);
  const v = rundenVergleich(ref, x, vLaenge());
  const mitTipp = pole() && !nichtVergleichbar(ref, x);
  const sichtbar = (id: string) => {
    const c = document.getElementById(id);
    return c instanceof HTMLCanvasElement && c.offsetParent !== null && c.width > 0 && c.height > 0 ? c : null;
  };
  return {
    daten: {
      strecke: archiv.info.get(ref)?.strecke ?? sitzung?.strecke ?? null,
      fahrzeug: archiv.info.get(x)?.fahrzeug ?? sitzung?.fahrzeug ?? null,
      refZeit: ref.zeit, refInfo: herkunft(ref) ? [herkunft(ref)!.art === "team" ? "Runde aus dem Team" : "GSRA-Referenzrunde", nassZusatz(ref)].filter(Boolean).join(", ") : rundeBeschreiben(ref), duZeit: x.zeit, duInfo: rundeBeschreiben(x),
      verluste: v.befunde.slice(0, 3).map((b) => ({ kurve: kurveText(b.kurve), sekunden: b.verlust, tipp: mitTipp ? b.tipp : null })),
      staerken: v.staerken.slice(0, 2).map((b) => ({ kurve: kurveText(b.kurve), sekunden: Math.abs(b.verlust) })),
      datum: new Date(),
      verlauf: { delta: v.delta, tempoRef: sr.v, tempoDu: sx.v, faktor: tempoFaktor(), einheit: tempoName(), marken: v.kurven.map((k) => ({ i: k.scheitel, text: kurveKurz(k) })) },
    },
    bilder: { strecke: sichtbar("vStrecke3d") ?? sichtbar("vStrecke"), logo: document.querySelector<HTMLImageElement>("img.app-logo") },
  };
}, hinweis);

// Runde als Video (Wunsch 24.12.): Bild für Bild aus derselben 3D-Ansicht, mit Zeit, Abstand, Gang, Tempo und Pedalen.
// Solange gerechnet wird, steht die Ansicht dahinter still. Keine Namen.
/** warten, bis Strecke, Autos, Grafikprogramme und Himmel da sind; null = keine 3D-Grafik */
async function szeneFuerFilm(d: NonNullable<typeof vKarteDaten>, stelle: () => void): Promise<{ sz: Szene3d; s3: Strecke3d } | null> {
  const bis = performance.now() + 40_000, kurz = () => new Promise<void>((w) => window.setTimeout(w, 60));
  const sz = szeneHolen(), s3 = sz ? strecke3dFuer(d) : null;
  if (!sz || !s3) return null;
  while (!sz.bereitFuer(d.typen ?? ["gt"], d.bau) && performance.now() < bis) await kurz();
  if (sz.verloren) return null;
  stelle(); // erst mit dem ersten Bild stehen Sonne und Wolken der Runde fest
  while (!sz.himmelFertig && performance.now() < bis) await kurz();
  return sz.verloren ? null : { sz, s3 };
}
function videoQuelle(): VideoQuelle | null {
  const d = vKarteDaten, { ref, x } = auswahl;
  if (!d?.sr || !d.sx || !(d.profil ?? d.karte) || !ref || !x || ref === x) return null;
  const sr = d.sr, sx = d.sx, paar = { ref, x }, n = sx.t.length - 1, proM = n / Math.max(500, d.laengeM ?? vLaenge());
  if (vAbspieler.laeuft) vAbspieler.pause();
  const diff = new Map((d.alle ?? []).map((b) => [b.kurve.nr, b.verlust])), kurven = d.kurven ?? [];
  const teuerste = kurven.reduce((best, k, i) => ((diff.get(k.nr) ?? 0) > (diff.get(kurven[best]?.nr ?? -1) ?? 0) ? i : best), 0);
  const aktiv = vKurveAktiv ? kurven.findIndex((k) => k.nr === vKurveAktiv!.nr) : -1;
  const [refN, duN] = namenMitAuto(), namen = [refN, duN.replace(/^Du/, "Meine Runde")];
  return {
    duZeit: x.zeit, refZeit: ref.zeit, strecke: archiv.info.get(x)?.strecke ?? sitzung?.strecke ?? null, fahrzeug: autoDerRunde(x),
    kurven: kurven.map((k) => ({ text: kurveText(k), von: zeitBeiStelle(sx, kurveAnfang(sx.b, sx.g, k)), raus: zeitBeiStelle(sx, kurveRaus(sx.l, k, proM)), bis: zeitBeiStelle(sx, k.ende), diff: diff.get(k.nr) ?? null })),
    vorschlag: aktiv >= 0 ? aktiv : teuerste, kamera: v3d.kamera,
    film: async (leinwand, w) => {
      filmLaeuft = true;
      const { zb, zh, mass } = videoMasse(w.format, w.schaerfe), ideal = v3d.ideal === "an", linie = v3d.linie;
      let szf: Szene3d | null = null;
      const bild = (t: number, uhrMs: number): boolean => {
        const sz = szf ?? szeneHolen(), s3 = sz ? strecke3dFuer(d) : null;
        if (!sz || !s3 || sz.verloren) return false;
        const ir = stelleBeiZeit(sr, t), ix = stelleBeiZeit(sx, t);
        sz.filmSetzen({ b: zb, h: zh, mass, zeit: uhrMs });
        const autos = dreiAufbauen(d, sz, s3, ir, ix, paar);
        autos.forEach((a, i) => { a.name = namen[i]; });
        return sz.zeichnen(leinwand, w.mitRef ? autos : [autos[1]], {
          kamera: w.kamera, geteilt: false, folgen: w.mitRef ? 1 : 0, linie, ideal: ideal ? pfadFuer(d.ideal ?? undefined, s3) : null,
          marken: d.marken.map((m) => ({ ...m, wichtig: w.mitRef && m.wichtig })), anzeigen: false, frei: w.frei,
          zoom: w.kamera === "cockpit" ? 1 : zoom3d[w.kamera], blick: w.kamera === "cockpit" ? undefined : blick3d[w.kamera],
        });
      };
      const ende = () => {
        szf?.filmSetzen(null);
        filmLaeuft = false;
        vKarteZeichnen();
      };
      try {
        const da = await szeneFuerFilm(d, () => { bild(0, -1000); });
        if (!da) { ende(); return null; }
        szf = da.sz;
      } catch (e) {
        ende();
        throw e;
      }
      return {
        bild, ende,
        stand: (t) => {
          const ix = stelleBeiZeit(sx, t);
          return {
            zeit: t, anteil: ix / n, abstand: w.mitRef ? abstandBei(sr, sx, ix) : null, tempo: wertBei(sx.v, ix) * tempoFaktor(), einheit: tempoName(),
            gang: gangText(gangBei(sx.gang, ix)), gas: pedalVerlauf(sx.t, sx.g, t, 5, 100), bremse: pedalVerlauf(sx.t, sx.b, t, 5, 100),
          };
        },
      };
    },
  };
}
if (webAnsicht) $("vVideo").hidden = true;
else {
  videoEinrichten({
    holen: videoQuelle, melden: hinweis, pole, poleKasten: (was) => poleKasten(was, () => { $<HTMLDialogElement>("videoDialog").close(); aboOeffnen(); }, true),
    faehrt: () => status?.verbunden === true && !demo.laeuft && !wiedergabe.laeuft && zaehler.jetzt?.aufStrecke === true,
  });
  window.setTimeout(() => void import("./video-export.ts").then((m) => m.videoResteLoeschen()).catch(() => undefined), 20_000);
}

// Vergleich als Link (SQL 069, Wunsch 07.12.): Coach öffnet genau diesen Vergleich, hinterlässt Notizen an Stellen der
// Runde, beide können ihn gemeinsam abspielen. Die geteilten Runden zeigt der Vergleich wie gespeicherte – ohne echte
// Fahrlinie (die liegt im Maß des Streckenprofils der teilenden Person) und ohne sie irgendwo abzulegen.
/** URL ohne bzw. mit ?vergleich= (Neu laden öffnet denselben Vergleich wieder) */
function vergleichInAdresse(id: string | null) {
  try {
    const u = new URL(location.href);
    if (id) u.searchParams.set("vergleich", id);
    else u.searchParams.delete("vergleich");
    history.replaceState(history.state, "", u.pathname + u.search + u.hash);
  } catch { /* ohne Verlauf: egal */ }
}
function geteiltWeg() {
  if (!geteilterVergleich) return;
  const { ref, du } = geteilterVergleich;
  archiv.info.delete(ref);
  archiv.info.delete(du);
  if (auswahl.ref === ref || auswahl.ref === du) auswahl.ref = null;
  if (auswahl.x === ref || auswahl.x === du) auswahl.x = null;
  geteilterVergleich = null;
}
geteiltAnsicht = geteiltEinrichten({
  gesperrt: () => (herkunft(auswahl.ref) ? "Runden aus dem Team und GSRA-Referenzen lassen sich nicht weitergeben. Wähl eine eigene Runde als Referenz – oder teile das Bild." : null),
  auftrag: () => {
    const { ref, x } = auswahl;
    if (!ref || !x || ref === x || herkunft(ref)) return null;
    const strecke = archiv.info.get(ref)?.strecke ?? sitzung?.strecke ?? null;
    if (!strecke) return null;
    return {
      strecke, fahrzeug: archiv.info.get(x)?.fahrzeug ?? sitzung?.fahrzeug ?? null, laengeM: archiv.info.get(ref)?.laengeM ?? laenge() ?? null,
      ref: { runde: ref, info: rundeBeschreiben(ref), ...lackFelder(archiv.info.get(ref)) },
      du: { runde: x, info: rundeBeschreiben(x), ...lackFelder(archiv.info.get(x)) },
      nurMitglieder: false,
    };
  },
  angemeldet,
  anzeigen: async (v) => {
    if (aktiverReiter !== "vergleich") reiterZeigen("vergleich");
    if (archiv.strecke !== v.strecke) await streckeWaehlen(v.strecke); // eigene Runden dieser Strecke bleiben wählbar
    geteiltWeg();
    const ref: Runde = { ...alsRunde(v.ref), linie: undefined };
    const du: Runde = { ...alsRunde(v.du), linie: undefined };
    archiv.info.set(ref, v.ref);
    archiv.info.set(du, v.du);
    geteilterVergleich = { ref, du, v };
    auswahl = { ref, x: du };
    zoom = null;
    vergleichInAdresse(v.id);
    vergleichZeigen();
  },
  entfernen: () => {
    geteiltWeg();
    vergleichInAdresse(null);
    vergleichZeigen();
  },
  stelleJetzt: () => {
    const d = vKarteDaten;
    if (!d?.sx) return 0;
    const i = vAbspieler.zeit > 0 ? stelleBeiZeit(d.sx, vAbspieler.zeit) : vCursor ?? letzterCursor ?? 0;
    return Math.max(0, Math.min(1, i / RASTER));
  },
  stelleText: (s) => {
    const d = vKarteDaten;
    const i = s * RASTER;
    const k = d?.kurven?.find((x) => i >= x.start && i <= x.ende);
    return `${meterText(s * (d?.laengeM ?? vLaenge()))}${k ? ` · ${kurveText(k)}` : ""}`;
  },
  zeitAnteil: (s) => {
    const d = vKarteDaten;
    if (!d?.sx || vAbspieler.dauer <= 0) return null;
    return zeitBeiStelle(d.sx, s * RASTER) / vAbspieler.dauer;
  },
  springen: (s) => {
    const d = vKarteDaten;
    if (!d?.sx) return;
    if (vAbspieler.laeuft) vAbspieler.pause();
    vKurveAktiv = null;
    vAusschnitt = null;
    vAbspieler.setzen(Math.max(0.001, zeitBeiStelle(d.sx, s * RASTER)));
  },
  stand: () => ({ z: vAbspieler.zeit, l: vAbspieler.laeuft, t: vAbspieler.tempo }),
  standSetzen: (a) => {
    if (a.tempo != null && TEMPI.includes(a.tempo)) {
      vAbspieler.tempo = a.tempo;
      $("vTempo").textContent = `${zahl(a.tempo, a.tempo < 1 ? 2 : 0)}×`;
    }
    if (a.zeit != null) vAbspieler.setzen(a.zeit);
    if (a.start) vAbspieler.start();
    else if (a.pause) vAbspieler.pause();
  },
  messengerOeffnen: () => {
    if (!webAnsicht) return webBereichZeigen("messenger.html");
    const ziel = webseitenZiel("messenger.html");
    if (ziel) window.open(ziel, "_blank", "noopener");
  },
  melden: hinweis,
});
// In einer eingebetteten Seite angeklickt (z. B. Coaching-Buchung): webbereich.rs prüft die Kennung, die App zeigt ihn selbst
if (istApp) void import("@tauri-apps/api/event").then(({ listen }) => {
  void listen<string>("gsra://vergleich", (e) => {
    reiterZeigen("vergleich");
    void geteiltAnsicht.oeffnen(String(e.payload));
  });
  // „Pole testen“ auf der Abo-Seite in der App: gleicher Dialog; danach zeigt die Seite den neuen Stand
  void listen("gsra://probe", () => probeAnbieten(webNeuLaden));
  const leiste = anrufleiste = anrufleisteEinrichten({
    oeffnen: () => webBereichZeigen("messenger.html"), messengerOffen: () => webAktiv() === "messenger.html", tat: anrufTat, bereithalten: messengerBereithalten,
    faehrt: () => status?.verbunden === true && !demo.laeuft && !wiedergabe.laeuft && zaehler.jetzt?.aufStrecke === true, angemeldet, spielt: () => aktuellesSpiel() != null,
    sagtAn: () => anrufAnsageAn(),
    nachVorn: () => void import("@tauri-apps/api/core").then(({ invoke }) => invoke("hauptfenster_zeigen")).catch(() => undefined),
    nachrichtZeigen: async (nachricht, offen) => (await import("@tauri-apps/api/core")).invoke<boolean>("nachricht_zeigen", { nachricht, offen }),
    beiStand: (a) => {
      anrufAnsage.stand(a);
      const t = leistenText(a, Date.now()), zuruf = anrufAnsageAn() && sprechSteuerung?.kannHoeren();
      anzeigen?.anruf(a.art === "klingelt" ? { titel: t.titel, lage: t.lage, hilfe: zuruf ? "Sag „Ja“ oder „Nein“" : "Annehmen in der GSRA-App" } : null);
    },
  });
  void listen("gsra://anruf", (e) => leiste.stand(e.payload));
  void listen("gsra://anruf-wahl", (e) => leiste.wahl(e.payload, true));
  void listen<Nachricht>("gsra://nachricht", (e) => void leiste.nachricht(e.payload));
});
// Link geöffnet (Webseite: …/telemetrie/?vergleich=<Kennung>)
{
  const start = new URLSearchParams(location.search).get("vergleich");
  if (start) void geteiltAnsicht.oeffnen(start);
}

/** Über dem Vergleich (22.12.): verschiedene Nässe deutlich sagen, mit einem Klick zur passenden Referenz; sonst bei
 *  Regen eine Zeile, wann und wie stark es in den beiden Runden geregnet hat */
function nassHinweisZeigen(ref: Runde | null, x: Runde | null) {
  const box = $("vNassHinweis"), misch = ref && x ? gemischt(ref, x) : null;
  const ort = (a: number) => ortFuer(a, "de"), wr = ref && rundenWetter(ref.bedingungen, ort), wx = x && rundenWetter(x.bedingungen, ort);
  const regen = [ref, x].some((r) => r && (gruppe(r) !== "trocken" || r.bedingungen?.verlauf));
  box.hidden = !misch && !regen;
  if (box.hidden) return;
  box.classList.toggle("achtung", !!misch);
  const teile: HTMLElement[] = [neu("strong", "", misch ? misch.titel : "Beide Runden bei ähnlicher Nässe")];
  if (misch) teile.push(neu("p", "", misch.text));
  teile.push(neu("p", "nass-wetter", [`Referenz: ${wr ?? "keine Angabe"}`, `Deine Runde: ${wx ?? "keine Angabe"}`].join(" · ")));
  const passend = misch && x ? schnellsteBei([...archiv.runden, ...zaehler.runden].filter((r) => r !== x && r.punkte.length > 10), gruppe(x)) : null;
  if (passend) {
    const b = neu("button", "knopf leise", `Mit ${zeitText(passend.zeit)} vergleichen (${gruppe(passend)})`);
    b.type = "button";
    b.title = "Deine schnellste Runde bei ähnlicher Nässe als Referenz";
    b.addEventListener("click", () => {
      auswahl.ref = passend;
      zoom = null;
      vergleichZeigen();
      zuletztZeigen();
    });
    teile.push(b);
  } else if (misch) teile.push(neu("p", "nass-wetter", "Bei dieser Nässe hast du hier noch keine zweite Runde gespeichert."));
  box.replaceChildren(...teile);
}

/** Autos auf dieser Strecke (22.12.): je Auto deine Bestzeit; ein Klick nimmt sie als Referenz. Nur ab zwei Autos zu sehen */
function autosZeigen(x: Runde | null, ref: Runde | null) {
  const box = $("vAutos"), g = gruppe(x);
  const runden = [...new Set([...archiv.runden, ...zaehler.runden])].filter((r) => r.punkte.length > 10 && gruppe(r) === g);
  const mein = autoDerRunde(x), liste = autosHier(runden, autoDerRunde, mein);
  box.hidden = liste.length < 2 || !x;
  if (box.hidden) return;
  const meine = liste.find((z) => z.auto === mein)?.beste.zeit ?? null, dabei = herkunft(ref) ? null : autoDerRunde(ref);
  box.replaceChildren(neu("span", "autos-titel", "Vergleichen mit"), ...liste.slice(0, 12).map((z) => {
    const b = neu("button", "auto-chip");
    b.type = "button";
    const d = meine != null && z.auto !== mein ? z.beste.zeit - meine : null;
    const foto = autoFotoBauen(z.auto);
    if (foto) b.append(foto);
    b.append(neu("span", "auto-klasse", z.klasse ?? "Klasse unbekannt"), neu("strong", "", z.auto), neu("span", "auto-zeit", zeitText(z.beste.zeit)));
    if (d != null) b.append(neu("small", d < 0 ? "schneller" : "langsamer", `${d < 0 ? "−" : "+"}${zahl(Math.abs(d), 2)} s`));
    b.setAttribute("aria-pressed", String(z.auto === dabei));
    b.title = z.beste === x ? "Das ist deine gewählte Runde" : `Bestzeit mit diesem Auto als Referenz (${z.runden} ${z.runden === 1 ? "Runde" : "Runden"})`;
    b.disabled = z.beste === x;
    b.addEventListener("click", () => {
      auswahl.ref = z.beste;
      zoom = null;
      vergleichZeigen();
      zuletztZeigen();
    });
    return b;
  }));
}
function autoHinweisZeigen(ref: Runde | null, x: Runde | null, kurven: Kurve[], l: number) {
  const box = $("vAutoHinweis"), p = ref && x ? autoPaar(autoDerRunde(ref), autoDerRunde(x)) : null;
  box.hidden = !p;
  if (!p || !ref || !x) return;
  box.classList.toggle("achtung", p.gleich === false);
  const s = autoVergleich(ref, x, kurven, l), teile: HTMLElement[] = [neu("strong", "", p.titel), neu("p", "", p.text)];
  if (s) {
    const liste = neu("ul", "auto-staerken");
    liste.append(...s.saetze.map((t) => neu("li", "", t)));
    teile.push(liste, neu("p", "nass-wetter", s.paare > 1 ? `Gerechnet aus deinen ${s.paare} schnellsten Runden je Auto.` : "Bisher nur aus einer Runde je Auto – mit mehr Runden wird das genauer."));
  }
  box.replaceChildren(...teile);
}

function vergleichZeigen() {
  auswahlFuellen();
  feldRefZeigen();
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-ebene]")) b.setAttribute("aria-selected", String(b.dataset.ebene === ebene));
  const { ref, x } = auswahl;
  const bereit = !!ref && !!x && ref !== x;
  $("vLeer").hidden = bereit;
  $("vRaster").hidden = !bereit;
  $("vEbenen").hidden = !bereit;
  $("vWerte").hidden = !bereit;
  streckenBereichZeigen();
  if (bereit && ref && x) {
    $("vRefZeit").textContent = zeitText(ref.zeit);
    // das Auto steht schon mit Bild daneben
    const ohneAuto = (r: Runde) => rundeBeschreiben(r).replace(` (${autoDerRunde(r)})`, "");
    $("vRefInfo").textContent = ohneAuto(ref);
    $("vXZeit").textContent = zeitText(x.zeit);
    $("vXInfo").textContent = ohneAuto(x);
    vergleichAutosZeigen(ref, x);
    const d = x.zeit - ref.zeit;
    const u = $("vUnterschied");
    u.textContent = `${d > 0 ? "+" : d < 0 ? "−" : "±"}${zahl(Math.abs(d), 3)} s`;
    u.className = d > 0.0005 ? "langsamer" : d < -0.0005 ? "schneller" : "";
    $("vUnterschiedInfo").textContent = d > 0.0005 ? "langsamer als die Referenz" : d < -0.0005 ? "schneller als die Referenz" : "gleich schnell";
  }
  nassHinweisZeigen(bereit ? ref : null, bereit ? x : null);
  autosZeigen(bereit ? x : null, bereit ? ref : null);
  const meine = geteilterVergleich ? null : eigeneRunde(), ort = meine && (archiv.info.get(meine)?.strecke ?? sitzung?.strecke ?? null);
  void fremdeAnsicht.zeigen(meine && ort ? { strecke: ort, auto: autoDerRunde(meine), gruppe: gruppe(meine), meine: meine.zeit, gewaehlt: herkunft(ref)?.schluessel ?? null } : null);
  if (!bereit) $("vAutoHinweis").hidden = true;
  $("vKurz").hidden = !bereit || ebene !== "kurz";
  $("vGenau").hidden = !bereit || ebene !== "genau";
  $("vTrainingSeite").hidden = !bereit || ebene !== "training";
  $("vSetupSeite").hidden = !bereit || ebene !== "setup";
  if (!bereit || !ref || !x) return;
  const l = vLaenge();
  const sr = spurFein(ref);
  const sx = spurFein(x);
  const v = rundenVergleich(ref, x, l), misch = nichtVergleichbar(ref, x);
  autoHinweisZeigen(ref, x, v.kurven, l);
  // Karte: rot, wo die Vergleichsrunde Zeit verliert; die teuersten Kurven hervorgehoben
  const neuesPaar = vKarteDaten?.sr !== sr || vKarteDaten?.sx !== sx;
  // Streckenprofil aus einer Telemetrie-Datei, wenn es zur Strecke der Referenz passt (auch für Runden dieser Sitzung)
  const streckeRef = archiv.info.get(ref)?.strecke ?? sitzung?.strecke ?? null;
  const lokal = archiv.profil && streckeRef === archiv.profil.strecke ? archiv.profil : null;
  // gemeinsames Profil aller Fahrer (065): Mitte, Höhen, Breite; eigene Randsteine kommen dazu
  if (streckeRef && !demo.laeuft) void gemeinsamHolen(streckeRef, lokal?.laengeM ?? l);
  const gem = demo.laeuft ? null : gemeinsamFuer(streckeRef, lokal?.laengeM ?? l);
  // gespeichert ist die Zähllinie von iRacing – für die Anzeige liegt der Asphalt um die echte Mitte (22.12., ideallinie.ts)
  const gespeichert = anzeigeProfil(gem, lokal);
  const basisProfil = gespeichert && asphaltProfil(gespeichert);
  // ohne Telemetrie-Datei: Strecke, Breite und Linien aus den Fahrdaten aller Runden dieser Strecke (21.12.)
  const spur = spurAusRunden(streckeRef, l, ref, x);
  const profil = basisProfil ? profilMitBreiten(basisProfil, lokal, [ref, x, ...(archiv.strecke === streckeRef ? archiv.runden : [])], spur) : spur?.profil ?? null;
  const fahrzeug = (r: Runde) => archiv.info.get(r)?.fahrzeug ?? sitzung?.fahrzeug ?? null, kartenRunde = ohneLenkung(ref) ? x : ref; // die Form der Strecke steckt in der Fahrtrichtung
  vKarteDaten = {
    verlust: verlustJeAbschnitt(v.delta),
    marken: v.kurven.map((k) => ({ i: k.scheitel, text: kurveKurz(k), wichtig: v.befunde.some((b) => b.kurve.nr === k.nr) })),
    karte: profil ? profilKarte(profil) : archiv.info.has(kartenRunde) ? archivKarte(kartenRunde) : karte ?? karteBauen(kartenRunde.punkte),
    sr, sx, kurven: v.kurven, flaechen: x.flaechen ?? [], laengeM: l,
    profil, linien: profil ? [linieVonRunde(ref, profil, lokal, basisProfil, spur), linieVonRunde(x, profil, lokal, basisProfil, spur)] : [null, null],
    gemeinsam: gem ? { beitraege: gem.beitraege, runden: gem.runden, eigenesProfil: !!lokal } : null, typen: [autoTyp(fahrzeug(ref)), autoTyp(fahrzeug(x))], bau: [autoForm(fahrzeug(ref), autoTyp(fahrzeug(ref))), autoForm(fahrzeug(x), autoTyp(fahrzeug(x)))],
    alle: v.alle, zusammenfassung: v.zusammenfassung, paar: `${ref.zeit}|${x.zeit}|${archiv.info.get(ref)?.id ?? "s"}|${archiv.info.get(x)?.id ?? "s"}`,
    verhalten: verhaltenFuer(x, v.kurven, ref).kurven, ideal: ideallinie(profil),
  };
  messStandZeigen();
  linieBewerten = (r) => {
    if (!profil) return null;
    const z = linieVonRunde(r, profil, lokal, basisProfil, spur);
    return z?.a ? { art: z.art, t: linientreue(z.a, profil, v.kurven) } : null;
  };
  vCursor = null;
  // andere Runden gewählt: Abspielen von vorn, ganze Strecke; Kurvenliste neu
  if (neuesPaar) {
    vAbspieler.neu(Math.max(ref.zeit, x.zeit));
    vAusschnitt = null;
    vKurveAktiv = null;
  }
  if (neuesPaar || spurSehen !== sehen()) {
    spurSehen = sehen();
    spurLeiste.setzen(sr, sx, v.kurven, [messfarben().ref, messfarben().du], [ref.punkte, x.punkte], [lenkModellFuer(ref), lenkModellFuer(x)]);
  }
  kurvenMarkenBauen();
  abspielenZeigen();

  if (ebene === "kurz") {
    $("vZusammen").textContent = misch ? misch.kurz : v.zusammenfassung; // das Warum steht im Hinweis darüber
    const fv = verhaltenFuer(x, v.kurven, ref);
    // ohne Pole-Abo: wo die Zeit liegt (Kurve und Zeit), aber nicht der Rat dazu (Wunsch 07.12.)
    const befunde: HTMLElement[] = pole() && !misch
      ? v.befunde.map((b) => befundKarte(b, false, fv.kurven.find((k) => k.kurve.nr === b.kurve.nr)))
      : v.befunde.length ? [(() => {
        const liste = neu("div", "staerken-reihe verlust-reihe");
        for (const b of v.befunde) {
          const k = neu("button", "staerke-chip verlust");
          k.type = "button";
          k.title = "Alle Messwerte dieser Kurve";
          k.append(neu("span", "", kurveText(b.kurve)), neu("strong", "", sekunden(b.verlust)));
          k.addEventListener("click", () => genauHinsehen(b.kurve));
          liste.append(k);
        }
        return liste;
      })(), ...(misch ? [] : [poleKasten(`${v.befunde.length === 1 ? "In dieser Kurve" : `In diesen ${v.befunde.length} Kurven`} liegen zusammen ${sek(v.befunde.reduce((s, b) => s + Math.max(0, b.verlust), 0))}. Pole zeigt dir, warum, und was du anders machst: Bremspunkt, Scheiteltempo, Gas, Unter- und Übersteuern.`, aboOeffnen)])] : [];
    if (!befunde.length && v.gesamt > 0) befunde.push(neu("p", "hinweis", "Keine einzelne Kurve sticht heraus – der Unterschied verteilt sich über die Runde."));
    $("vBefunde").replaceChildren(...befunde);
    const st = $("vStaerken");
    st.replaceChildren();
    if (v.staerken.length) {
      // Wunsch 05.12. („weniger scrollen“): Stärken als eine Zeile mit Kärtchen statt großer Karten
      st.append(neu("h3", "", "Hier bist du schneller"));
      const reihe = neu("div", "staerken-reihe");
      for (const b of v.staerken) {
        const k = neu("button", "staerke-chip");
        k.type = "button";
        k.title = "Alle Messwerte dieser Kurve";
        k.append(neu("span", "", kurveText(b.kurve)), neu("strong", "", sekunden(b.verlust)));
        k.addEventListener("click", () => genauHinsehen(b.kurve));
        reihe.append(k);
      }
      st.append(reihe);
    }
    return;
  }
  if (ebene === "training") {
    trainingZeigen(v, x);
    return;
  }
  if (ebene === "setup") {
    setupZeigen(sr, sx, v, ref, x, l, autoDerRunde(ref), autoDerRunde(x));
    return;
  }

  // Diagramme auf dem feinen Raster (Wunsch 05.12.: Hundertstel) – Zoom und Karte bleiben in Raster-Einheiten
  const fr = feinVon(sr), fx = feinVon(sx);
  const ff = fr.f === fx.f ? fr.f : 1;
  const dr = ff > 1 ? fr.s : sr, dx = ff > 1 ? fx.s : sx;
  diagrammFaktor = ff;
  const nD = dr.t.length - 1;
  const mitMetern = !!(laenge() || archiv.info.get(ref)?.laengeM);
  diagrammX = (i: number) => (mitMetern ? meterText((i / nD) * l) : `${Math.round((i / nD) * 100)} %`);
  if (!diagramme) {
    diagramme = new Diagramme($("vDiagramme"), (i) => diagrammX(i));
    diagramme.onBereich = (von, bis, ganz) => {
      zoom = ganz ? null : { von: von / diagrammFaktor, bis: bis / diagrammFaktor };
      $("vBereich").textContent = ganz ? "Ganze Runde" : `${diagrammX(von)} – ${diagrammX(bis)}`;
      $("vGanz").hidden = ganz;
      // Kurve für Kurve: die Kurve im Ausschnitt oben mit ihren Zahlen
      if (checkStand) kurvenCheckZeigen(zoom ? kurveImBereich(checkStand.v.kurven, zoom.von, zoom.bis, RASTER) : null);
    };
    // Stelle unter der Maus auch auf der Karte zeigen
    diagramme.onCursor = (i) => {
      vCursor = i == null ? null : i / diagrammFaktor;
      if (vCursor != null) letzterCursor = vCursor;
      vKarteZeichnen();
    };
  }
  const BLAU = messfarben().ref;
  const GELB = messfarben().du;
  const plots: Plot[] = [
    { titel: "Zeitunterschied (Delta)", hoehe: 120, nulllinie: true, deltaFlaeche: true, reihen: [{ name: "Delta", werte: ff > 1 ? delta(dr, dx) : v.delta, farbe: "#ffffff", einheit: "s", stellen: 3 }] },
    { titel: "Tempo", hoehe: 190, reihen: [{ name: "Referenz", werte: dr.v, farbe: BLAU, einheit: tempoName(), stellen: 0, faktor: tempoFaktor() }, { name: "Du", werte: dx.v, farbe: GELB, einheit: tempoName(), stellen: 0, faktor: tempoFaktor() }] },
    { titel: "Gas", hoehe: 90, min: 0, max: 100, reihen: [{ name: "Referenz", werte: dr.g, farbe: BLAU, einheit: "%", stellen: 0, faktor: 100 }, { name: "Du", werte: dx.g, farbe: GELB, einheit: "%", stellen: 0, faktor: 100 }] },
    { titel: "Bremse", hoehe: 90, min: 0, max: 100, reihen: [{ name: "Referenz", werte: dr.b, farbe: BLAU, einheit: "%", stellen: 0, faktor: 100 }, { name: "Du", werte: dx.b, farbe: GELB, einheit: "%", stellen: 0, faktor: 100 }] },
    { titel: "Gang", hoehe: 80, stufen: true, reihen: [{ name: "Referenz", werte: dr.gang, farbe: BLAU, einheit: "", stellen: 0 }, { name: "Du", werte: dx.gang, farbe: GELB, einheit: "", stellen: 0 }] },
    { titel: "Lenkung", hoehe: 90, nulllinie: true, reihen: [{ name: "Referenz", werte: dr.l, farbe: BLAU, einheit: "°", stellen: 0, faktor: 57.2958 }, { name: "Du", werte: dx.l, farbe: GELB, einheit: "°", stellen: 0, faktor: 57.2958 }] },
  ];
  // Unter-/Übersteuern (21.12.): über der Linie rutscht das Heck, darunter schieben die Vorderräder
  const balR = balance(ref.punkte, nD, lenkModellFuer(ref)), balX = balance(x.punkte, nD, lenkModellFuer(x));
  if (balR || balX) {
    const leer = new Float32Array(nD + 1).fill(Number.NaN);
    plots.push({ titel: "Übersteuern (oben) · Untersteuern (unten)", hoehe: 100, nulllinie: true, reihen: [{ name: "Referenz", werte: balR?.grad ?? leer, farbe: BLAU, einheit: "°", stellen: 1 }, { name: "Du", werte: balX?.grad ?? leer, farbe: GELB, einheit: "°", stellen: 1 }] });
  }
  // Fahrhöhe bzw. Dämpferweg vorn und hinten (24.12., Pole), wenn gemessen
  const fwR = pole() ? ref.fahrwerk : undefined, fwX = pole() ? x.fahrwerk : undefined, messung = fwX?.art ?? fwR?.art;
  if (messung) {
    const leer = new Float32Array(nD + 1).fill(Number.NaN), lr = fwR?.art === messung ? achsLinien(fwR, nD) : null, lx = fwX?.art === messung ? achsLinien(fwX, nD) : null;
    for (const achse of ["vorn", "hinten"] as const) {
      plots.push({ titel: messung === "hoehe" ? `Fahrhöhe ${achse}` : `Dämpfer ${achse} (oben = eingefedert)`, hoehe: 90, reihen: [{ name: "Referenz", werte: lr?.[achse] ?? leer, farbe: BLAU, einheit: "mm", stellen: 0 }, { name: "Du", werte: lx?.[achse] ?? leer, farbe: GELB, einheit: "mm", stellen: 0 }] });
    }
  }
  diagramme.setzen(plots, v.kurven.map((k) => ({ i: k.scheitel * ff, text: `K${kurveKurz(k)}` })), nD);
  checkStand = { v, sr, sx, l, ref, x };
  checkSchluessel = "";
  if (zoom) diagramme.bereich(zoom.von * ff, zoom.bis * ff);
  else diagramme.bereich(0, nD);
  kurvenCheckZeigen(zoom ? kurveImBereich(v.kurven, zoom.von, zoom.bis, RASTER) : null);
}

// ---------------------------------------------------------------- Bericht (Nachbesprechung)
let berichtFahrt: { zeichen: string; runden: Runde[]; laengeM: number } | null = null;
/** Runden der letzten Fahrt aus dem Archiv holen (Messdaten liegen in der Datenbank) */
async function berichtFahrtLaden(f: Fahrt, zeichen: string) {
  const ids = new Set(f.runden.map((e) => e.id));
  const da = (await rundenDerStrecke(f.strecke).catch(() => [] as ArchivRunde[])).filter((a) => a.id != null && ids.has(a.id)).sort((a, b) => a.datum.localeCompare(b.datum));
  berichtFahrt = { zeichen, runden: da.map(alsRunde), laengeM: da.find((a) => a.laengeM)?.laengeM ?? 4000 };
  if (aktiverReiter === "bericht" && zeichen === fahrtZeichen) berichtZeigen();
}
function berichtZeigen() {
  // ohne Runden in dieser Sitzung: Bericht zur letzten gespeicherten Fahrt (Gegner und Sprit stehen nicht im Archiv)
  const f = zaehler.runden.length ? null : fahrt;
  if (f && berichtFahrt?.zeichen !== fahrtZeichen) void berichtFahrtLaden(f, fahrtZeichen);
  const alt = f && berichtFahrt?.zeichen === fahrtZeichen && berichtFahrt.runden.length ? berichtFahrt : null;
  $("bFahrt").hidden = !alt;
  if (alt && f) $("bFahrt").textContent = `Letzte Fahrt: ${[f.strecke, f.fahrzeug, datumKurz(f.datum)].filter(Boolean).join(" · ")}`;
  document.querySelector<HTMLElement>('[data-seite="bericht"]')?.classList.toggle("alte-fahrt", Boolean(alt));
  const b = alt ? berichtErstellen(alt.runden, null, alt.laengeM) : berichtErstellen(sitzungsRunden().length ? sitzungsRunden() : zaehler.runden, beobachter, laenge() ?? 4000, sitzung?.fahrer ?? []);
  $("bRunden").textContent = b.runden ? String(b.gueltig) : "–";
  $("bRundenInfo").textContent = b.runden ? `gültig von ${b.runden}` : "gültig";
  $("bBeste").textContent = rundenzeitText(b.beste);
  $("bSchnitt").textContent = b.schnitt != null ? `Schnitt ${rundenzeitText(b.schnitt)}` : " ";
  $("bIdeal").textContent = rundenzeitText(b.ideal);
  $("bKonstanz").textContent = b.konstanz != null ? `±${zahl(b.konstanz, 2)} s` : "–";
  const diff = b.startPlatz != null && b.endPlatz != null ? b.startPlatz - b.endPlatz : null;
  $("bPlaetze").textContent = diff == null ? "–" : diff > 0 ? `+${diff}` : diff < 0 ? `−${-diff}` : "±0";
  $("bPlaetzeInfo").textContent = b.startPlatz != null && b.endPlatz != null ? `von P${b.startPlatz} auf P${b.endPlatz}` : "nur im Rennen mit Gegnern";
  $("bSprit").textContent = b.sprit != null ? liter(b.sprit, 2) : "–";
  $("bStopps").textContent = b.sprit != null ? `pro Runde · ${b.stopps} ${b.stopps === 1 ? "Boxenstopp" : "Boxenstopps"}` : " ";

  $("bSaetze").replaceChildren(...b.saetze.map((s) => neu("li", "", s)));

  const kurven = b.kurven.filter((k) => k.runden > 0 && k.schnitt > 0.005).slice(0, 6);
  $("bKurvenLeer").hidden = kurven.length > 0;
  $("bKurven").hidden = kurven.length === 0;
  $("bKurvenZeilen").replaceChildren(
    ...kurven.map((k) => {
      const tr = neu("tr");
      tr.append(neu("td", "zeit", kurveText(k.kurve)), neu("td", "", meterText(k.meter)), neu("td", "warn", `Ø ${zahl(k.schnitt, 2)} s`), neu("td", "tipp-zelle", k.tipp || "–"));
      return tr;
    }),
  );

  const alleKurven = b.kurven.map((k) => k.kurve);
  $("bKaempfeLeer").hidden = b.kaempfe.length > 0;
  $("bKaempfe").replaceChildren(
    ...b.kaempfe.slice(0, 12).map((k) => {
      const li = neu("li");
      const kopf = neu("div", "kampf-kopf");
      kopf.append(neu("strong", "", k.name), neu("span", "", `etwa ${k.dauerRunden} ${k.dauerRunden === 1 ? "Runde" : "Runden"}`));
      li.append(kopf);
      if (k.ueberholungen.length) {
        const ul = neu("ul", "ueberholungen");
        for (const u of k.ueberholungen.slice(0, 6)) {
          ul.append(neu("li", u.ichVorbei ? "gut" : "schlecht", `${u.ichVorbei ? "Vorbei" : "Überholt worden"} ${stelleText(Math.round(u.anteil * RASTER), alleKurven)}`));
        }
        li.append(ul);
      } else li.append(neu("p", "", `Reihenfolge gehalten – knappster Abstand ${zahl(k.minAbstand, 1)} s.`));
      return li;
    }),
  );
  verkehrZeigen(b.verkehr);
}

// ---------------------------------------------------------------- Sprit & Stint
function spritKacheln() {
  const p = zaehler.jetzt;
  const v = verbrauchProRunde(zaehler.runden);
  const schnitt = rundenzeitSchnitt(zaehler.runden);
  $("sTank").textContent = p?.sprit != null ? zahl(mengeWert(p.sprit), 1) : "–";
  $("sVerbrauch").textContent = v ? liter(v, 2) : "–";
  $("sReicht").textContent = v && p?.sprit != null ? zahl(p.sprit / v, 1) : "–";
  $("sSchnitt").textContent = zeitText(schnitt);
}

function spritZeigen() {
  spritKacheln();
  reifenStint.zeigen();
  const form = $<HTMLFormElement>("sForm");
  const art = (form.elements.namedItem("art") as HTMLSelectElement).value === "runden" ? "runden" : "zeit";
  $("sRestLabel").textContent = art === "zeit" ? "Restzeit in Minuten" : "Restrunden";
  const zahlAus = (feld: string) => { const w = (form.elements.namedItem(feld) as HTMLInputElement).value.trim(); return w === "" ? NaN : Number(w); }; // leer ist nicht null
  const rest = zahlAus("rest");
  const reserve = zahlAus("reserve");
  const p = zaehler.jetzt;
  const v = verbrauchProRunde(zaehler.runden);
  const ziel = $("sErgebnis");
  ziel.replaceChildren();
  if (!v || p?.sprit == null) {
    ziel.append(neu("p", "leer", "Sobald eine saubere Runde gefahren ist, rechne ich hier aus, ob der Sprit bis ins Ziel reicht."));
    return;
  }
  if (!Number.isFinite(rest) || rest < 0 || rest > 1440 || !Number.isFinite(reserve) || reserve < 0 || reserve > 5) {
    ziel.append(neu("p", "warn", "Bitte gültige Werte eingeben (Restzeit bis 1440 Minuten, Reserve 0–5 Runden)."));
    return;
  }
  const b = bisZiel({ sprit: p.sprit, verbrauch: v, rundenzeit: rundenzeitSchnitt(zaehler.runden), rest: art === "zeit" ? { sekunden: rest * 60 } : { runden: rest }, reserveRunden: reserve });
  if (!b) {
    ziel.append(neu("p", "leer", "Für Zeitrennen brauche ich zuerst eine gültige Runde (Rundenzeit)."));
    return;
  }
  const zeile = (titel: string, wert: string, klasse = "") => {
    const d = neu("div", `ergebnis-zeile ${klasse}`);
    d.append(neu("span", "", titel), neu("strong", "", wert));
    return d;
  };
  ziel.append(
    zeile("Runden bis ins Ziel", String(b.rundenNoetig)),
    zeile("Sprit nötig (mit Reserve)", liter(b.spritNoetig)),
    b.reicht ? zeile("Ergebnis", "Reicht ohne Tankstopp", "gut") : zeile("Nachtanken", `mindestens ${liter(b.nachtanken)}`, "warn"),
  );
}
// Messwerte an den Stint-Planer der Webseite (er fragt vor dem Übernehmen nach)
$("sStintKnopf").addEventListener("click", async () => {
  const anzeige = $("sStintStatus");
  const gueltige = zaehler.runden.filter((r) => r.gueltig);
  const rundenzeit = rundenzeitSchnitt(zaehler.runden);
  const verbrauch = verbrauchProRunde(zaehler.runden);
  if (!gueltige.length || (rundenzeit == null && verbrauch == null)) {
    anzeige.textContent = "Fahr zuerst ein paar saubere Runden – dann kann ich Rundenzeit und Verbrauch übergeben.";
    return;
  }
  const echt = !demo.laeuft && status?.verbunden === true;
  // alles, was iRacing nennt oder an eigenen Stopps gemessen wurde (Wunsch 22.12.) – nur Vorhandenes
  const p = zaehler.jetzt, box = boxMesser.werte(), rennen = sitzung?.briefing?.sitzungen.find((x) => /race|rennen/i.test(x.art)) ?? null;
  const dauer = rennen?.sekunden != null && rennen.sekunden > 60 ? rennen.sekunden : null;
  const laeuft = echt && imRennen() && p?.sitzungStatus === 4 && dauer != null && p.restZeit != null && p.restZeit > 0 && p.restZeit < dauer && p.sprit != null;
  const daten = messwerteKodieren({
    tank: sitzung?.tankL ?? null, gasse: box.gasse, tankrate: box.tankrate,
    rennenMinuten: dauer != null ? dauer / 60 : null, rennenRunden: dauer == null ? rennen?.runden ?? null : null,
    live: laeuft ? { minuten: (dauer! - p!.restZeit!) / 60, runde: Math.max(0, (p!.runde ?? 1) - 1), sprit: p!.sprit! } : null,
    luft: p?.luftTemp ?? null, asphalt: p?.streckeTemp ?? null,
    rundenzeit, verbrauch, runden: Math.min(5, gueltige.length),
    simulation: echt ? simName() : "",
    strecke: streckeOhneSim(sitzung?.strecke ?? ""), fahrzeug: sitzung?.fahrzeug ?? "",
  });
  if (istApp) {
    anzeige.textContent = "Der Stint-Planer öffnet sich hier in der App – bestätige dort die Übernahme.";
    webBereichZeigen("stintplaner.html", `messwerte=${daten}`);
  } else {
    window.open(`https://gsra-webseite.vercel.app/stintplaner.html#messwerte=${daten}`, "_blank", "noopener");
    anzeige.textContent = "Der Stint-Planer öffnet sich im Browser – bestätige dort die Übernahme.";
  }
});

$("lMitfahren").addEventListener("click", () => hinweis(mitfahrenUmschalten(), "ok"));
for (const b of document.querySelectorAll<HTMLButtonElement>("#lMitfahrModus [data-modus]")) {
  b.addEventListener("click", () => {
    const m = b.dataset.modus as AnsageModus;
    if ((ANSAGE_MODI as readonly string[]).includes(m)) hinweis(mitfahrModusSetzen(m), "ok");
  });
}
mitfahrenAnzeigen();
$("lCoach").addEventListener("click", () => hinweis(coachUmschalten(), "ok"));
coachAnzeigen();

// Prüf-Fenster „Werte aus iRacing“ (Fund 28.11.: X und Schaden kamen beim Renningenieur nicht an) – nur wenn aufgeklappt
const LAGE_TEXT: Record<string, string> = { "-1": "nicht im Auto", "0": "neben der Strecke", "1": "Box-Platz", "2": "Boxeneinfahrt", "3": "auf der Strecke" };
window.setInterval(() => {
  const roh = document.getElementById("lRoh") as HTMLDetailsElement | null;
  if (!roh?.open) return;
  const p = zaehler.jetzt;
  const ich = letztesFeld?.ich;
  const info = ich != null ? (sitzung?.fahrer ?? []).find((x) => x.idx === ich) : undefined;
  const a = fahrverhalten.auswirkung();
  const e = crashWaechter.letzter;
  const g = p?.querBeschl != null && p.laengsBeschl != null ? Math.hypot(p.querBeschl, p.laengsBeschl) / 9.81 : null;
  const s = strafeAus(p?.flaggen);
  const w = p?.motorWarnung ?? 0;
  const letzte = zaehler.runden.at(-1);
  const zeilen: Array<[string, string]> = [
    ["X (Telemetrie)", p?.vorfaelle != null ? `${p.vorfaelle} X` : `– (liefert ${simName()} nicht)`],
    ["X (Fahrerliste)", info?.vorfaelle != null ? `${info.vorfaelle} X` : "–"],
    ["X (Ergebnisliste)", info?.vorfaelleErgebnis != null ? `${info.vorfaelleErgebnis} X` : "–"],
    ["X (je Vorfall gezählt)", `${vorfallZaehler.liste.length && !vorfallZaehler.summe ? `${vorfallZaehler.liste.length} Vorfälle ohne X-Angabe` : `${vorfallZaehler.summe} X`}${vorfallZaehler.liste.length ? ` – zuletzt: ${vorfallZaehler.liste.at(-1)!.text}` : ""}`],
    ["X für den Renningenieur", meineX() != null ? `${meineX()} X` : "–"],
    ["Sitzung", p?.sitzungStatus != null ? (["", "ins Auto", "Aufwärmen", "Einführungsrunde", "Rennen läuft", "karierte Flagge", "Auslaufrunde", ""][p.sitzungStatus] || String(p.sitzungStatus)) : "–"],
    ["Fahrhöhe VL/VR/HL/HR", p?.fahrhoehe?.some((x) => x != null) ? p.fahrhoehe.map((x) => (x == null ? "–" : `${Math.round(x * 1000)} mm`)).join(" / ") : "– (liefert dieses Auto nicht)"],
    ["Dämpferweg VL/VR/HL/HR", p?.daempferWeg?.some((x) => x != null) ? p.daempferWeg.map((x) => (x == null ? "–" : `${zahl(x * 1000, 1)} mm`)).join(" / ") : "– (liefert dieses Auto nicht)"],
    ["Ausflüge (selbst gezählt)", String(a.ausfluege)],
    ["Lage", p?.lage != null ? (LAGE_TEXT[String(p.lage)] ?? String(p.lage)) : "–"],
    ["Flaggen", p?.flaggen != null ? (s === "strafe" ? "Strafe offen" : s === "verwarnung" ? "Verwarnung" : s === "reparatur" ? "Fleischball" : "keine") : "–"],
    ["Reparatur (Pflicht/optional)", p?.reparatur != null || p?.reparaturOptional != null ? `${Math.round(p?.reparatur ?? 0)} s / ${Math.round(p?.reparaturOptional ?? 0)} s` : "–"],
    ["Motor-Warnungen", p?.motorWarnung != null ? ([w & 1 ? "Wasser" : "", w & 2 ? "Benzindruck" : "", w & 4 ? "Öldruck" : "", w & 0x40 ? "Öltemperatur" : ""].filter(Boolean).join(", ") || "keine") : "–"],
    ["Beschleunigung", g != null ? `${zahl(g, 1)} g` : "–"],
    ["Letzter Einschlag", e && p?.zeit != null ? `vor ${Math.round(p.zeit - e.zeit)} s, ${zahl(e.g, 1)} g, vorher ${tempoText(e.tempoVorherKmh)}` : "keiner"],
    ["Lenkrad auf Geraden", a.lenkungSchiefGrad != null ? `${zahl(a.lenkungSchiefGrad, 1)}° schief` : "gerade"],
    ["Topspeed", a.topspeedJetztKmh != null ? `${tempoText(a.topspeedJetztKmh)} (vorher ${tempoText(a.topspeedVorherKmh ?? a.topspeedJetztKmh)})` : "unverändert"],
    ["Letzte Runde", letzte ? [letzte.gueltig ? "gültig" : `ungültig – ${letzte.grund ?? ""}`, stellenKurz(stellenFuer(letzte))].filter(Boolean).join(" · ") : "–"],
    ["Piepton", mitfahrer ? `an – ${mitfahrer.stellen.length} Bremspunkte` : "aus"],
    ["Live-Coaching", !coachAn ? "aus" : liveCoach.plan.length ? `an – ${liveCoach.plan.map((h) => kurveText(h.kurve)).join(", ")}` : "an – wartet auf eine saubere Runde mit Zeitverlust"],
    // Wunsch 29.11.: Wetter, Reifen, Kurven
    ["Wetter", wetterBericht(p, false)?.replace(/^Wetter: /, "") ?? `– (liefert ${simName()} nicht)`],
    ["Reifen jetzt / nächster Stopp", p?.reifenMischung != null ? `${sitzung?.reifenMischungen?.[p.reifenMischung] ?? `Mischung ${p.reifenMischung}`} / ${p.boxMischung != null ? (sitzung?.reifenMischungen?.[p.boxMischung] ?? `Mischung ${p.boxMischung}`) : "–"}` : "–"],
    ["Reifenmischungen des Autos", sitzung?.reifenMischungen?.length ? sitzung.reifenMischungen.join(", ") : "–"],
    ["Kurven (vom Spiel / erkannt)", `${sitzung?.kurvenAnzahl ?? "–"} / ${offizielleKurven.length || "–"}`],
    ["Reifen (Mitte der Lauffläche)", letztesFeld?.zustand?.reifenTemp.some((x) => x != null) ? `${letztesFeld.zustand.reifenTemp.map((x) => (x == null ? "–" : tempText(x))).join(" / ")}${letztesFeld.zustand.reifenLive ? "" : " (Stand Box)"}` : "–"],
    ["Verstellbar im Auto", letztesFeld?.zustand?.einstellungen?.length ? `${letztesFeld.zustand.einstellungen.length} Werte` : "–"],
    ["Sonne", p?.sonneHoehe != null ? `${zahl((p.sonneHoehe * 180) / Math.PI, 0)}° hoch, Uhrzeit ${simUhr(letztesFeld?.zustand?.uhrzeit) ?? "–"}` : "–"],
    ["Gummi auf der Strecke", sitzung?.gummi ?? "–"],
    ["Wanken / Drehrate", p?.wanken != null ? `${zahl((p.wanken * 180) / Math.PI, 1)}° / ${zahl(((p.drehrate ?? 0) * 180) / Math.PI, 0)}° je s` : "–"],
    ["Räder auf dem Randstein", p?.randsteinRaeder != null ? (["VL", "VR", "HL", "HR"].filter((_, i) => (p.randsteinRaeder! >> i) & 1).join(", ") || "keins") : "–"],
    ["Boxengasse (gemessen)", boxMesser.werte().gasse != null ? `${zahl(boxMesser.werte().gasse!, 1)} s Verlust` : "noch kein Stopp"],
    ["Tanken (gemessen)", boxMesser.werte().tankrate != null ? `${zahl(boxMesser.werte().tankrate!, 2)} l pro s` : "noch nicht getankt"],
    istIracing() ? ["Telemetrie-Datei von iRacing", vermessText()] : ["Runde zählt laut Spiel", p?.rundeGueltig == null ? "– (sagt das Spiel nicht)" : p.rundeGueltig ? "ja" : "nein"],
    ["Sitzungskennung", p?.sitzungId != null ? String(p.sitzungId) : "–"],
    ["Aufzeichnung", wiedergabe.laeuft ? `Wiedergabe ${wiedergabeName}: ${Math.round(wiedergabe.stand * 100)} %`
      : aufzeichner ? `läuft – ${Math.round(aufzeichner.anzahl / 60 / 6) / 10} min, wird beim Sitzungsende gespeichert` : aufzeichnungAn() ? "wartet auf deine Simulation" : "aus"],
  ];
  $("lRohListe").replaceChildren(...zeilen.flatMap(([k, v]) => [neu("dt", "", k), neu("dd", "", v)]));
}, 500);

// „Alle Werte aus iRacing“ (Wunsch 29.11.: wirklich alle Daten) – jede Variable mit aktuellem Wert, durchsuchbar,
// als Datei speicherbar. Nur Anzeige auf dem PC (textContent), nichts wird gesendet.
type AlleWert = { name: string; einheit: string; beschreibung: string; werte: Array<number | null> };
const alleText = (w: AlleWert) => {
  const zahlen = w.werte.map((x) => (x == null ? "–" : Number.isInteger(x) ? String(x) : x.toFixed(3)));
  return zahlen.length > 8 ? `${zahlen.slice(0, 8).join(" · ")} … (${zahlen.length})` : zahlen.join(" · ");
};
window.setInterval(async () => {
  const alle = document.getElementById("lAlle") as HTMLDetailsElement | null;
  if (!alle?.open || !istApp) return;
  const { invoke } = await import("@tauri-apps/api/core");
  const stand = await invoke<{ werte: AlleWert[]; sitzung: string } | null>("telemetrie_alle").catch(() => null);
  if (!stand) {
    $("lAlleHinweis").textContent = "Noch keine Daten – läuft deine Simulation und bist du im Auto?";
    return;
  }
  const suche = ($<HTMLInputElement>("lAlleSuche").value || "").trim().toLowerCase();
  const passend = stand.werte.filter((w) => !suche || w.name.toLowerCase().includes(suche) || w.beschreibung.toLowerCase().includes(suche));
  $("lAlleAnzahl").textContent = `${stand.werte.length} Werte, Sitzungsinfo ${Math.round(stand.sitzung.length / 1024)} KB`;
  $("lAlleZeilen").replaceChildren(...passend.slice(0, 400).map((w) => {
    const tr = neu("tr");
    tr.append(neu("td", "", w.name), neu("td", "", alleText(w)), neu("td", "", w.einheit), neu("td", "", w.beschreibung));
    return tr;
  }));
  $("lAlleHinweis").textContent = passend.length > 400 ? `${passend.length} Treffer – die ersten 400 stehen hier, die Suche grenzt ein.` : "Diese Liste bleibt auf deinem PC.";
}, 1000);
$("lAlleSpeichern").addEventListener("click", async () => {
  if (!istApp) return hinweis("Speichern geht in der App.", "fehler");
  const { invoke } = await import("@tauri-apps/api/core");
  try {
    const pfad = await invoke<string>("telemetrie_speichern");
    hinweis(`Gespeichert: ${pfad}`, "ok");
  } catch (e) {
    hinweis(typeof e === "string" ? e : "Speichern hat nicht geklappt.", "fehler");
  }
});
$("sForm").addEventListener("input", () => spritZeigen());
$("sForm").addEventListener("submit", (e) => e.preventDefault());

// ---------------------------------------------------------------- Start
statusZeigen();
live();
if (istApp) {
  appVerbinden().catch(() => {
    status = { simulation: "iracing", verbunden: false, meldung: "Verbindung zur App-Schicht fehlgeschlagen", sitzung: null };
    statusZeigen();
  });
}
// Datenschutz-Hinweis der App
for (const id of ["dsKnopf", "dsKnopf2"]) $(id).addEventListener("click", () => $<HTMLDialogElement>("dsDialog").showModal());
$("dsZu").addEventListener("click", () => $<HTMLDialogElement>("dsDialog").close());

funkEinrichten();
// Windows-Stimme als Ton (systemstimme.rs): Spotter vorne, Renningenieur leiser im Hintergrund statt abgebrochen
if (istApp) {
  systemTonSetzen(async (text, stimme, tempo, hoehe) => {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<ArrayBuffer>("systemstimme", { text, stimme: stimme.name, sprache: stimme.lang, tempo, hoehe });
  });
}
void webEinrichten(istApp);
// Kontomenü oben rechts: liegt vor GSRA-Seiten, die Seite bleibt stehen (Wunsch 04./05.12.)
webMenueAnmelden($("kontoMenue"));
// Automatische Updates (signiert, von GitHub); ein bereitliegendes Update installiert sich beim Schließen
const aktualisierung = aktualisierungEinrichten(istApp, hinweis, () => !status?.verbunden && !demo.laeuft && !funkBeschaeftigt()).catch(() => null);
void fensterEinrichten(istApp, async () => (await aktualisierung)?.vorDemSchliessen() ?? false).catch(() => { /* ohne eigene Fensterleiste weiter */ });
// Profilbild oben neben dem Konto, Suche der Webseite über die Lupe oder Strg+K (ein Kopf für alles, Wunsch 27.11.)
beiKontoWechsel(() => void profilbildZeigen().catch(() => undefined));
$("kopfSuche").addEventListener("click", () => void webSuche(() => webBereichZeigen("index.html")));
window.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    void webSuche(() => webBereichZeigen("index.html"));
  }
});
// Namen nur für angemeldete Mitglieder (Datenbank-Regel wie auf der Webseite) – also auch nach der Anmeldung starten
beiKontoWechsel(() => { if (angemeldet()) void sichtbarkeitStarten().catch(() => { /* ohne Namen weiter */ }); else sichtbarkeitStoppen(); });
berichtKiEinrichten();
chatEinrichten();
// Roter Punkt am Messenger (wie auf der Webseite) – der Stand kommt mit dem Lebenszeichen (praesenz.ts)
function punktSetzen(neu: boolean) {
  $("messengerPunkt").hidden = !neu;
  $("messengerPunktText").hidden = !neu;
  $("navMessenger").classList.toggle("ungelesen", neu);
}
// Online-Status, Spiel und Neues im Messenger: eine Anfrage je Minute, nur bei Bedienung oder laufender Simulation
if (istApp) praesenz.start();
beiKontoWechsel(() => { if (istApp) praesenz.spielGeaendert(); });

// Eine Anmeldung für alles (Wunsch 02.12.): Ist die App angemeldet, bekommen die Webseiten-Bereiche (Messenger,
// Kalender …) einen einmaligen Anmelde-Schlüssel für dasselbe Konto – sobald einer eine GSRA-Seite geladen hat, einmal je
// Konto und App-Start (sind sie schon angemeldet, passiert nichts). Abmelden in der App meldet auch sie ab.
let webAngemeldetFuer: string | null = null;
let webAnmeldungLaeuft = false;
let warAngemeldet = false;
async function webAnmeldungPruefen() {
  if (!istApp || webAnmeldungLaeuft || !angemeldet()) return;
  const id = await angemeldeteId();
  if (!id || id === webAngemeldetFuer) return;
  webAnmeldungLaeuft = true;
  try {
    const schluessel = await webseitenSchluessel();
    if (schluessel) {
      await bereicheAnmelden(schluessel);
      webAngemeldetFuer = id;
    }
  } catch {
    /* noch kein Bereich offen – beim nächsten Laden wieder */
  } finally {
    webAnmeldungLaeuft = false;
  }
}
beiGsraSeite(() => void webAnmeldungPruefen());
beiKontoWechsel(() => {
  const jetzt = angemeldet();
  if (warAngemeldet && !jetzt && istApp) void bereicheAbmelden().catch(() => {});
  if (!jetzt) webAngemeldetFuer = null;
  warAngemeldet = jetzt;
  void webAnmeldungPruefen();
});

// Anrufe ansagen (Wunsch 30.12.: „Person XY ruft dich an, soll ich annehmen?“) – nur, wenn der Renningenieur an ist und gefahren wird
let sprechSteuerung: SprechtasteSteuerung | null = null;
const anrufAnsageAn = () => anrufWahl().ansage && funkE.vorlesen && status?.verbunden === true && !demo.laeuft && !wiedergabe.laeuft;
const anrufAnsage = anrufAnsageEinrichten({
  an: anrufAnsageAn,
  sprache: () => ansageSprache(),
  sagen: (text) => sprechen(text, funkE, { sprache: ansageSprache(), stimmlage: persoenlichkeit?.stimme ?? "ruhig" }),
  kannHoeren: () => sprechSteuerung?.kannHoeren() ?? false,
  hoeren: async () => { await sprechSteuerung?.einmalHoeren(); },
  tat: (wort) => anrufleiste?.wahl(wort),
  pause: (an) => gespraechSetzen(an ? { spotter: anrufWahl().spotter } : null),
});

const sprechtaste = sprechtasteEinrichten(istApp, (text) => {
  if (anrufAnsage.text(text)) return;
  sprachfrageZeit = Date.now();
  if (aktiverReiter !== "chat") hinweis(`Du: ${text.slice(0, 160)}`, "ok");
  void chat?.senden(text);
}, hinweis, () => persoenlichkeit?.name ?? "Kim", () => {
  if (anrufAnsage.nichts()) return;
  // Nichts verstanden: sofort ein fertiger Satz in der Sprache des Fahrers, statt still zu bleiben
  const code = ansageSprache();
  const satz = nichtVerstanden(code);
  if (aktiverReiter !== "chat") hinweis(satz, "fehler");
  void sprechen(satz, { ...funkE, vorlesen: true }, { sprache: code, stimmlage: persoenlichkeit?.stimme ?? "ruhig" });
}, (art) => {
  // Taste gedrückt / Signalwort gehört: Renningenieur hört sofort auf zu reden (Wunsch 29.11.)
  if (art === "an") funkStoppen();
  if (signaltoeneAn()) signalton(art, funkE);
}).catch(() => null);
setTimeout(signaleVorbereiten, 9000); // in Ruhe nach dem Start, dann kommt das erste Signal sofort
void sprechtaste.then((s) => {
  if (!s) return;
  sprechSteuerung = s;
  sprachSim = (an) => s.simGeaendert(an);
  s.simGeaendert(Boolean(status?.verbunden) && !ausWiedergabe);
});

// Eigene Stimme (geklont aus einer Aufnahme mit Zustimmung, nur auf dem PC)
void eigeneStimmeEinrichten(istApp, hinweis, () => funkE, () => persoenlichkeit?.name ?? "Kim",
  () => [...pruefSaetze(persoenlichkeit?.art ?? "kumpel"), nichtVerstanden("de"), nochDran("de")]).catch(() => undefined)
  // danach die fertigen KI-Stimmen (immer nur eine von beiden spricht)
  .then(() => kiStimmenEinrichten(istApp, hinweis, () => funkE, () => persoenlichkeit?.name ?? "Kim")).catch(() => undefined);

// Renningenieur einstellen (unten im Bereich Renningenieur)
const reEinstellungen = reEinstellungenEinrichten({
  angemeldet,
  hinweis,
  gespeichert: async () => {
    persoenlichkeit = await persoenlichkeitLaden().catch(() => persoenlichkeit);
    stimmenFuellen();
    $("cName").textContent = `${persoenlichkeit?.name ?? "Dein Renningenieur"} beantwortet Einfaches sofort, Schwieriges schaut er sich kurz an`;
    (await sprechtaste)?.nameGeaendert(persoenlichkeit?.name ?? "Kim");
  },
  probe: (e) => {
    // Probefunk in der gewählten Sprache (Fund 26.11.: bisher deutscher Satz, z. B. von der englischen Stimme gelesen)
    const code = e.sprache === "auto" ? (frageSprache ?? grundSprache()) : e.sprache;
    void sprechen(ansage(code, "probe", { name: e.name || "Kim" }), { ...funkE, vorlesen: true }, { sprache: code, stimmlage: e.stimme as "ruhig", sofort: true });
  },
});

// Keine Stimme für die Sprache installiert: einmal je Sprache erklären, wie man sie in Windows hinzufügt
const stimmeGemeldet = new Set<string>();
beiFehlenderStimme((code) => {
  if (stimmeGemeldet.has(code)) return;
  stimmeGemeldet.add(code);
  hinweis(`Für ${spracheName(code)} ist auf diesem PC keine Vorlese-Stimme installiert – deshalb bleibt der Funk stumm statt mit einer fremden Stimme zu sprechen. So kommt sie dazu: Windows-Einstellungen › Zeit und Sprache › Sprache und Region › Sprache hinzufügen › ${spracheName(code)} (mit „Sprachausgabe“), danach die App neu starten.`, "fehler");
});
beiKontoWechsel(() => void reEinstellungen.laden());
void reEinstellungen.laden();
sparZeigen();
void kontoStarten(istApp);
window.addEventListener("resize", () => {
  if (aktiverReiter === "live" && !webAktiv()) live();
});

// letzte Fahrt für „Live“, „Runden“ und „Bericht“
if (!webAnsicht) void streckenZeigen();

// Web-Ansicht (/telemetrie/ auf der Webseite, web-ansicht.ts): nur der Vergleich; die Runden kommen aus dem Konto
if (webAnsicht) {
  document.body.classList.add("web-ansicht");
  document.title = "GSRA – Meine Runden";
  $("abmeldenKnopf").textContent = "Abmelden";
  const klein = document.querySelector(".strecken-titel small");
  if (klein) klein.textContent = "aus deinem Konto, in diesem Browser gespeichert: je Auto die 5 schnellsten und die 20 letzten Runden";
  $("vLeer").textContent = "Für einen Vergleich brauchst du zwei Runden auf einer Strecke – wähle oben eine Strecke.";
  beiKontoWechsel(() => streckenRendern());
  reiterZeigen("vergleich");
  let geholtFuer = "";
  const holen = async () => {
    const id = angemeldet() ? (await angemeldeteId()) ?? "" : "";
    if (!id || id === geholtFuer) return;
    geholtFuer = id;
    await kontoRundenSteuerung.holenStill();
  };
  beiKontoWechsel(() => void holen());
  void holen();
}
