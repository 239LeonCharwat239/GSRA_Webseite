// Erfolge (Wunsch 23.12.: „ein bisschen einen kleinen Dopaminschub“; 24.12.: „deutlich mehr, vielleicht das 5- bis
// 6-Fache“): nur aus echten Runden und Rennen im Fahrtenbuch gerechnet, für alle kostenlos – nur die Gruppe „Training“
// gehört zu Funktionen aus dem Pole-Abo. Jeder Erfolg hat Stufen; Name, Ziel und Fortschritt stehen immer dabei. Was einmal
// geschafft ist, bleibt (buch.geschafft). Reine Rechnung – getestet in tests/app.test.ts.

import { klasseVon } from "./autoklasse.ts";
import { paarung, wochenAbstand, wochenStart, type Buch, type BuchRunde } from "./fahrtenbuch.ts";

export type Gruppe = "fahren" | "tempo" | "sauber" | "strecken" | "wetter" | "rennen" | "training";
export const GRUPPEN: ReadonlyArray<readonly [Gruppe, string]> = [["fahren", "Fahren"], ["tempo", "Tempo"], ["sauber", "Sauber und konstant"], ["strecken", "Strecken und Autos"], ["wetter", "Wetter"], ["rennen", "Rennen"], ["training", "Training"]];
type Art = { name: string; gruppe: Gruppe; stufen: readonly number[]; /** kleiner ist besser (Schwankung) */ kleiner?: true; ziel: (n: number) => string; einheit: (wert: number) => string };

const z = (n: number, stellen = 0) => n.toLocaleString("de-DE", { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
/** ganze Zahlen ohne, andere mit so vielen Stellen wie nötig */
const zk = (n: number) => n.toLocaleString("de-DE", { maximumFractionDigits: 3 });
const mal = (n: number, eins: string, viele: string) => (n === 1 ? eins : `${z(n)} ${viele}`);
const zahl = (w: number) => z(w), sek = (w: number) => `${z(w, 2)} s`, tage = (w: number) => (w === 1 ? "1 Tag" : `${z(w)} Tage`), kmText = (w: number) => `${z(w)} km`;
/** ab so vielen Autos im Feld zählen Podium und Sieg */
export const FELD_AB = 5;
const art = (gruppe: Gruppe, name: string, stufen: readonly number[], ziel: (n: number) => string, einheit: (w: number) => string = zahl, kleiner?: true): Art => ({ name, gruppe, stufen, ziel, einheit, ...(kleiner ? { kleiner } : {}) });

export const ARTEN = {
  // ---- Fahren
  runden: art("fahren", "Rundensammler", [1, 25, 100, 250, 500, 1000, 2500], (n) => mal(n, "Eine gültige Runde fahren", "gültige Runden fahren")),
  kilometer: art("fahren", "Kilometerfresser", [50, 250, 1000, 2500, 5000, 10000, 25000], (n) => `${z(n)} km in gültigen Runden`, kmText),
  stunden: art("fahren", "Am Steuer", [1, 5, 10, 25, 50, 100, 250], (n) => mal(n, "Eine Stunde in gültigen Runden", "Stunden in gültigen Runden"), (w) => `${z(w, 1)} h`),
  fahrtage: art("fahren", "Stammgast", [3, 10, 25, 50, 100, 200], (n) => `An ${z(n)} Tagen gefahren`),
  wochen: art("fahren", "Dranbleiber", [2, 4, 8, 12, 26, 52], (n) => `${z(n)} Wochen am Stück gefahren`),
  tagesserie: art("fahren", "Tag für Tag", [2, 3, 5, 7, 14], (n) => `${z(n)} Tage am Stück gefahren`),
  monate: art("fahren", "Ganzjährig", [2, 3, 6, 12, 24], (n) => `In ${z(n)} verschiedenen Monaten gefahren`),
  tagesrunden: art("fahren", "Volles Programm", [10, 25, 50, 75, 100], (n) => `${z(n)} gültige Runden an einem Tag`),
  tageskm: art("fahren", "Fernfahrer", [100, 200, 350, 500], (n) => `${z(n)} km an einem Tag`, kmText),
  stint: art("fahren", "Langer Atem", [10, 15, 20, 30, 45], (n) => `${z(n)} Runden am Stück ohne Boxenstopp`),
  stintzeit: art("fahren", "Dauerläufer", [20, 40, 60, 90, 120], (n) => `${z(n)} Minuten am Stück ohne Pause`, (w) => `${z(Math.floor(w))} min`),
  nacht: art("fahren", "Nachteule", [1, 25, 100, 250], (n) => mal(n, "Nach 22 Uhr eine gültige Runde fahren", "gültige Runden zwischen 22 und 4 Uhr")),
  frueh: art("fahren", "Frühaufsteher", [1, 25, 100], (n) => mal(n, "Vor 8 Uhr morgens eine gültige Runde fahren", "gültige Runden zwischen 5 und 8 Uhr")),
  wochenende: art("fahren", "Wochenendfahrer", [2, 5, 10, 25, 50], (n) => `An ${z(n)} Wochenenden gefahren`),
  rueckkehr: art("fahren", "Comeback", [30, 90, 180], (n) => `Nach ${z(n)} Tagen Pause wieder eingestiegen`, tage),
  // ---- Tempo
  bestzeit: art("tempo", "Bestzeitjäger", [1, 10, 25, 50, 100, 250], (n) => mal(n, "Eine eigene Bestzeit unterbieten", "Mal eine eigene Bestzeit unterbieten")),
  sprung: art("tempo", "Quantensprung", [0.3, 0.5, 1, 2], (n) => `Eine Bestzeit auf einmal um ${zk(n)} s unterbieten`, sek),
  steigerung: art("tempo", "Steigerung", [0.5, 1, 2, 3, 5], (n) => `Auf einer Strecke ${zk(n)} s schneller werden`, sek),
  haarscharf: art("tempo", "Haarscharf", [0.05, 0.02, 0.01, 0.003], (n) => `Eine Bestzeit um höchstens ${zk(n)} s unterbieten`, (w) => `${z(w, 3)} s`, true),
  lauf: art("tempo", "Im Fluss", [2, 3, 4, 5], (n) => `${z(n)} Bestzeiten direkt hintereinander`),
  tagesbestzeiten: art("tempo", "Großer Tag", [2, 3, 5], (n) => `An einem Tag ${z(n)} verschiedene Bestzeiten verbessern`),
  ueberall: art("tempo", "Überall schneller", [2, 5, 10, 20, 30], (n) => `Auf ${z(n)} Strecken die eigene Bestzeit verbessern`),
  aufanhieb: art("tempo", "Auf Anhieb", [1, 5, 15, 40], (n) => mal(n, "Gleich in der ersten Runde nah an der Bestzeit (1 %)", "Mal gleich in der ersten Runde nah an der Bestzeit (1 %)")),
  amlimit: art("tempo", "Am Limit", [2, 1.5, 1, 0.7, 0.5], (n) => `10 Runden am Stück höchstens ${zk(n)} % über der Bestzeit`, (w) => `${z(w, 2)} %`, true),
  vmax: art("tempo", "Vollgas", [200, 250, 275, 300, 325, 350], (n) => `${z(n)} km/h schnell fahren`, (w) => `${z(w)} km/h`),
  schnitt: art("tempo", "Schneller Schnitt", [130, 160, 180, 200, 220, 250], (n) => `Eine gültige Runde mit ${z(n)} km/h im Schnitt`, (w) => `${z(w)} km/h`),
  // ---- Sauber und konstant
  sauber: art("sauber", "Saubere Serie", [5, 10, 20, 40, 75, 100], (n) => `${z(n)} gültige Runden am Stück`),
  uhrwerk: art("sauber", "Uhrwerk", [1, 0.5, 0.3, 0.2], (n) => `5 Runden am Stück innerhalb von ${z(n, 1)} s`, sek, true),
  metronom: art("sauber", "Metronom", [2, 1, 0.7, 0.5, 0.3], (n) => `10 Runden am Stück innerhalb von ${z(n, 1)} s`, sek, true),
  zwillinge: art("sauber", "Zwillinge", [0.05, 0.02, 0.01, 0.002], (n) => `Zwei Runden nacheinander, höchstens ${zk(n)} s Unterschied`, (w) => `${z(w, 3)} s`, true),
  drillinge: art("sauber", "Drillinge", [0.3, 0.15, 0.08, 0.03], (n) => `Drei Runden nacheinander innerhalb von ${zk(n)} s`, (w) => `${z(w, 3)} s`, true),
  serien: art("sauber", "Ohne Fehl und Tadel", [1, 5, 15, 40, 100], (n) => mal(n, "Einmal 10 gültige Runden am Stück", "Mal 10 gültige Runden am Stück")),
  ruhig: art("sauber", "Ruhige Hand", [1, 5, 15, 40], (n) => mal(n, "Eine Fahrt mit 5 Runden innerhalb von 0,5 s", "Fahrten mit 5 Runden innerhalb von 0,5 s")),
  quote: art("sauber", "Weiße Weste", [80, 90, 95, 98, 100], (n) => `Von 100 Runden nacheinander ${n === 100 ? "alle" : z(n)} gültig`, (w) => `${z(w)} von 100`),
  reifen: art("sauber", "Reifenflüsterer", [15, 25, 35, 50], (n) => `Mit ${z(n)} Runden alten Reifen höchstens 1 % über der Bestzeit`, (w) => `${z(w)} Runden`),
  // ---- Strecken und Autos
  strecken: art("strecken", "Weltenbummler", [2, 5, 10, 20, 30, 45], (n) => `Auf ${z(n)} Strecken gültige Runden fahren`),
  autos: art("strecken", "Umsteiger", [2, 5, 10, 20, 40], (n) => `Mit ${z(n)} Autos gültige Runden fahren`),
  klassen: art("strecken", "Klassenwechsel", [2, 3, 5, 7, 9], (n) => `In ${z(n)} Fahrzeugklassen gültige Runden fahren`),
  kombis: art("strecken", "Alleskönner", [5, 10, 25, 50, 100], (n) => `${z(n)} Paarungen aus Strecke und Auto fahren`),
  heimstrecke: art("strecken", "Heimspiel", [25, 100, 250, 500, 1000], (n) => `${z(n)} gültige Runden auf einer Strecke`),
  stammauto: art("strecken", "Unzertrennlich", [25, 100, 250, 500, 1000], (n) => `${z(n)} gültige Runden mit einem Auto`),
  streckenkenner: art("strecken", "Streckenkenner", [1, 3, 5, 10, 20], (n) => (n === 1 ? "Auf einer Strecke 25 gültige Runden" : `Auf ${z(n)} Strecken je 25 gültige Runden`)),
  autokenner: art("strecken", "Autokenner", [1, 3, 5, 10], (n) => (n === 1 ? "Mit einem Auto 50 gültige Runden" : `Mit ${z(n)} Autos je 50 gültige Runden`)),
  reisetag: art("strecken", "Rundreise", [2, 3, 4, 5], (n) => `An einem Tag auf ${z(n)} Strecken fahren`),
  testtag: art("strecken", "Testtag", [2, 3, 4, 5], (n) => `An einem Tag ${z(n)} Autos fahren`),
  vergleichstest: art("strecken", "Vergleichstest", [2, 3, 5, 8], (n) => `Mit ${z(n)} Autos auf derselben Strecke fahren`),
  langerunde: art("strecken", "Lange Runde", [5, 7, 13, 20], (n) => `Eine gültige Runde auf einer Strecke ab ${z(n)} km`, (w) => `${z(w, 1)} km`),
  kurzerunde: art("strecken", "Kurz und knackig", [3, 2, 1], (n) => `Eine gültige Runde auf einer Strecke bis ${z(n)} km`, (w) => `${z(w, 1)} km`, true),
  entdecker: art("strecken", "Entdecker", [2, 3, 5, 8], (n) => `In einem Monat ${z(n)} neue Strecken fahren`),
  altliebe: art("strecken", "Alte Liebe", [30, 90, 180, 365], (n) => `Nach ${z(n)} Tagen auf eine Strecke zurückkehren`, tage),
  // ---- Wetter
  regen: art("wetter", "Regenmeister", [1, 10, 50, 150], (n) => mal(n, "Eine gültige Runde auf nasser Strecke", "gültige Runden auf nasser Strecke")),
  feucht: art("wetter", "Halb nass, halb trocken", [1, 10, 50], (n) => mal(n, "Eine gültige Runde auf feuchter Strecke", "gültige Runden auf feuchter Strecke")),
  regenstrecken: art("wetter", "Überall Pfützen", [2, 5, 10, 15], (n) => `Auf ${z(n)} Strecken im Nassen fahren`),
  wasserlaeufer: art("wetter", "Wasserläufer", [5, 10, 20, 30], (n) => `${z(n)} gültige Runden am Stück auf nasser Strecke`),
  regentanz: art("wetter", "Regentanz", [1, 5, 15, 30], (n) => mal(n, "Eine eigene Regen-Bestzeit unterbieten", "Mal eine eigene Regen-Bestzeit unterbieten")),
  wetterfest: art("wetter", "Wetterfest", [1, 5, 10, 25], (n) => mal(n, "An einem Tag trocken und nass fahren", "Tage mit trockenen und nassen Runden")),
  dunkel: art("wetter", "Nachtfahrt", [1, 10, 50, 150], (n) => mal(n, "Eine gültige Runde im Dunkeln", "gültige Runden im Dunkeln")),
  hitze: art("wetter", "Hitzeschlacht", [40, 45, 50, 55], (n) => `Eine gültige Runde bei ${z(n)} °C Streckentemperatur`, (w) => `${z(w)} °C`),
  kaelte: art("wetter", "Kalter Asphalt", [15, 10, 5], (n) => `Eine gültige Runde bei höchstens ${z(n)} °C Streckentemperatur`, (w) => `${z(w)} °C`, true),
  // ---- Rennen
  rennen: art("rennen", "Rennfahrer", [1, 10, 25, 50, 100, 250], (n) => mal(n, "Ein Rennen beenden", "Rennen beenden")),
  haelfte: art("rennen", "Obere Hälfte", [1, 10, 25, 50, 100], (n) => mal(n, "Ein Rennen in der oberen Hälfte beenden (ab 10 Autos)", "Rennen in der oberen Hälfte beenden")),
  topzehn: art("rennen", "Top Ten", [1, 10, 25, 50, 100], (n) => mal(n, "Unter die ersten zehn (ab 15 Autos)", "Mal unter die ersten zehn")),
  vorne: art("rennen", "Vorne dabei", [1, 5, 10, 25, 50], (n) => mal(n, "Unter die ersten fünf (ab 10 Autos)", "Mal unter die ersten fünf")),
  podium: art("rennen", "Podium", [1, 5, 10, 25, 50], (n) => mal(n, `Unter die ersten drei (ab ${FELD_AB} Autos)`, "Mal unter die ersten drei")),
  sieg: art("rennen", "Sieger", [1, 5, 10, 25, 50], (n) => mal(n, `Ein Rennen gewinnen (ab ${FELD_AB} Autos)`, "Rennen gewinnen")),
  siegserie: art("rennen", "Siegesserie", [2, 3, 5], (n) => `${z(n)} Rennen in Folge gewinnen`),
  podiumserie: art("rennen", "Dauergast auf dem Podium", [2, 3, 5, 10], (n) => `${z(n)} Rennen in Folge unter den ersten drei`),
  startziel: art("rennen", "Start und Ziel", [1, 3, 10], (n) => mal(n, "Vom ersten Startplatz gewinnen", "Mal vom ersten Startplatz gewinnen")),
  vonhinten: art("rennen", "Von ganz hinten", [5, 10, 15, 20], (n) => `Von Startplatz ${z(n)} oder weiter hinten gewinnen`, (w) => `Startplatz ${z(w)}`),
  aufholer: art("rennen", "Aufholjagd", [3, 6, 10, 15], (n) => `In einem Rennen ${z(n)} Plätze gewinnen`),
  ueberholt: art("rennen", "Überholspur", [10, 50, 100, 250, 500], (n) => `Insgesamt ${z(n)} Plätze in Rennen gewinnen`),
  gehalten: art("rennen", "Nichts verschenkt", [2, 3, 5, 10], (n) => `${z(n)} Rennen in Folge keinen Platz verlieren`),
  fehlerfrei: art("rennen", "Null Vorfälle", [1, 5, 10, 25, 50], (n) => mal(n, "Ein Rennen ohne einen Vorfallpunkt beenden", "Rennen ohne einen Vorfallpunkt beenden")),
  schnellste: art("rennen", "Schnellste Runde", [1, 5, 10, 25], (n) => mal(n, "Die schnellste Rennrunde deiner Klasse fahren", "Mal die schnellste Rennrunde deiner Klasse fahren")),
  feld: art("rennen", "Großes Feld", [20, 30, 40, 50], (n) => `Ein Rennen mit ${z(n)} Autos deiner Klasse beenden`, (w) => `${z(w)} Autos`),
  starkesfeld: art("rennen", "Starkes Feld", [1500, 2000, 2500, 3000, 4000], (n) => `Ein Rennen mit Feldstärke ${z(n)} beenden`),
  irating: art("rennen", "Aufsteiger", [1500, 2000, 2500, 3000, 4000, 5000], (n) => `Mit ${z(n)} iRating an den Start gehen`),
  langstrecke: art("rennen", "Langstrecke", [30, 60, 120, 240], (n) => `Ein Rennen über ${z(n)} Minuten beenden`, (w) => `${z(w)} min`),
  renntag: art("rennen", "Rennwochenende", [2, 3, 5], (n) => `${z(n)} Rennen an einem Tag beenden`),
  rennstrecken: art("rennen", "Auf Tour", [3, 5, 10, 20], (n) => `Auf ${z(n)} Strecken ein Rennen beenden`),
  // ---- Training (Pole)
  ziele: art("training", "Zielsicher", [1, 5, 15, 40, 100, 250], (n) => mal(n, "Ein Streckenziel erreichen", "Streckenziele erreichen")),
  gold: art("training", "Goldgräber", [1, 3, 5, 10, 20], (n) => (n === 1 ? "Auf einer Strecke Gold holen" : `Auf ${z(n)} Strecken Gold holen`)),
  uebung: art("training", "Fleißarbeit", [1, 5, 15, 40, 100], (n) => mal(n, "Eine Aufgabe aus dem Übungsplan schaffen", "Aufgaben aus dem Übungsplan schaffen")),
} as const satisfies Record<string, Art>;
export type ErfolgId = keyof typeof ARTEN;
export const REIHE = Object.keys(ARTEN) as ErfolgId[];
const arten: Record<ErfolgId, Art> = ARTEN;

export type ErfolgStand = {
  id: ErfolgId; name: string; gruppe: Gruppe;
  /** erreichte Stufen und wie viele es gibt */
  stufe: number; stufen: number;
  /** bester Wert bisher; null = noch nie */
  wert: number | null; wertText: string;
  /** nächstes Ziel; null = alle Stufen geschafft */
  ziel: number | null; zielText: string; zielWert: string;
  /** Weg zur nächsten Stufe 0…1 */
  anteil: number;
  /** kleiner ist besser (z. B. Schwankung) */
  kleiner: boolean;
  /** wann die letzte Stufe geschafft war */
  datum: number | null;
};
/** Zeitpunkte aus dem Training: erreichte Streckenziele, Gold auf einer Strecke, Aufgaben aus dem Übungsplan */
export type Training = { ziele: number[]; gold: number[]; uebung: number[] };

const TAG = 86_400_000;
const mitternacht = (ms: number) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
const tageZwischen = (a: number, b: number) => Math.round((b - a) / TAG); // Mitternächte; Sommerzeit egal
const stufeBei = (a: Art, w: number) => a.stufen.filter((s) => (a.kleiner ? w <= s + 1e-9 : w >= s - 1e-9)).length;

/** Alle Erfolge aus dem Buch: die Einträge werden der Reihe nach durchgegangen, daraus kommen Werte und Daten der Stufen */
export function erfolge(b: Buch, training: Training = { ziele: [], gold: [], uebung: [] }): ErfolgStand[] {
  const wert = new Map<ErfolgId, number>(), datum = new Map<ErfolgId, number>(), stufe = new Map<ErfolgId, number>();
  const setzen = (id: ErfolgId, w: number, d: number) => {
    const a = arten[id], alt = wert.get(id);
    if (alt != null && (a.kleiner ? w >= alt : w <= alt)) return;
    wert.set(id, w);
    const n = stufeBei(a, w);
    if (n > (stufe.get(id) ?? 0)) { stufe.set(id, n); datum.set(id, d); }
  };
  // Zähler: zahl("regen", d) zählt eins hoch, sammeln() zählt Verschiedenes, jeMit() zählt je Name
  const n = new Map<ErfolgId, number>();
  const plus = (id: ErfolgId, d: number, um = 1) => { const w = (n.get(id) ?? 0) + um; n.set(id, w); setzen(id, w, d); };
  const mengen = new Map<ErfolgId, Set<string | number>>();
  const sammeln = (id: ErfolgId, was: string | number, d: number) => { let m = mengen.get(id); if (!m) mengen.set(id, (m = new Set())); if (!m.has(was)) setzen(id, m.add(was).size, d); };
  const je = new Map<string, number>();
  const jeMit = (was: string) => { const w = (je.get(was) ?? 0) + 1; je.set(was, w); return w; };
  const autosJe = new Map<string, Set<string>>(), klassen = new Map<string, string | null>();

  // ---- Runden
  let runden = b.alt.runden, km = b.alt.km, stunden = 0, davor: BuchRunde | null = null;
  const erste = b.runden[0]?.d ?? 0;
  if (runden) { setzen("runden", runden, erste); setzen("kilometer", km, erste); }
  const beste = new Map<string, number>(), anfang = new Map<string, number>(), anzahl = new Map<string, number>(), zuletztAuf = new Map<string, number>();
  let sauber = 0, stint = 0, stintZeit = 0, nassReihe = 0, lauf = 0, ersteDerFahrt = true, ruhigGezaehlt = false, fenster: number[] = [];
  const letzte: boolean[] = []; // die letzten 100 Runden ohne Box: gültig?
  let gueltigDavon = 0;
  // heute
  let tagVon = 0, tagBis = -1, letzterTag: number | null = null, tageReihe = 0, woche: number | null = null, wochen = 0;
  let heuteRunden = 0, heuteKm = 0, trocken = false, nass = false, beides = false, monat = "", neuImMonat = 0;
  let heuteStrecken = new Set<string>(), heuteAutos = new Set<string>(), heuteBestzeiten = new Set<string>();

  for (const r of b.runden) {
    // „Am Stück“ heißt: gleiche Fahrt (Strecke, Auto, nächste Rundennummer, höchstens eine Stunde dazwischen)
    if (!davor || davor.strecke !== r.strecke || davor.auto !== r.auto || r.nr !== davor.nr + 1 || r.d - davor.d > 3_600_000) {
      sauber = stint = stintZeit = nassReihe = lauf = 0;
      fenster = [];
      ersteDerFahrt = true;
      ruhigGezaehlt = false;
    }
    davor = r;
    if (r.box) stint = stintZeit = 0;
    else {
      setzen("stint", ++stint, r.d);
      setzen("stintzeit", (stintZeit += r.zeit) / 60, r.d);
      letzte.push(r.gueltig);
      if (r.gueltig) gueltigDavon++;
      if (letzte.length > 100 && letzte.shift()) gueltigDavon--;
      if (letzte.length === 100) setzen("quote", gueltigDavon, r.d);
    }
    if (!r.gueltig) {
      if (!r.box) sauber = nassReihe = lauf = 0; // Boxenrunden unterbrechen die Serie nicht, zählen aber auch nicht mit
      fenster = [];
      continue;
    }
    // neuer Tag?
    if (r.d < tagVon || r.d >= tagBis) {
      tagVon = mitternacht(r.d);
      const morgen = new Date(tagVon);
      tagBis = new Date(morgen.getFullYear(), morgen.getMonth(), morgen.getDate() + 1).getTime();
      const abstand = letzterTag == null ? null : tageZwischen(letzterTag, tagVon);
      tageReihe = abstand === 1 ? tageReihe + 1 : 1;
      if (abstand != null) setzen("rueckkehr", abstand, r.d);
      letzterTag = tagVon;
      plus("fahrtage", r.d);
      setzen("tagesserie", tageReihe, r.d);
      const w = wochenStart(r.d), wt = morgen.getDay(), m = `${morgen.getFullYear()}-${morgen.getMonth()}`;
      if (w !== woche) { wochen = woche != null && wochenAbstand(woche, w) === 1 ? wochen + 1 : 1; woche = w; setzen("wochen", wochen, r.d); }
      if (wt === 0 || wt === 6) sammeln("wochenende", w, r.d);
      sammeln("monate", m, r.d);
      if (m !== monat) { monat = m; neuImMonat = 0; }
      heuteRunden = heuteKm = 0;
      trocken = nass = beides = false;
      heuteStrecken = new Set();
      heuteAutos = new Set();
      heuteBestzeiten = new Set();
    }
    // Fahren
    setzen("runden", ++runden, r.d);
    setzen("kilometer", (km += r.km), r.d);
    setzen("stunden", (stunden += r.zeit / 3600), r.d);
    setzen("tagesrunden", ++heuteRunden, r.d);
    setzen("tageskm", (heuteKm += r.km), r.d);
    const uhr = new Date(r.d).getHours();
    if (uhr >= 22 || uhr < 4) plus("nacht", r.d);
    else if (uhr >= 5 && uhr < 8) plus("frueh", r.d);
    // Strecken und Autos
    const da = zuletztAuf.get(r.strecke);
    if (da == null) setzen("entdecker", ++neuImMonat, r.d);
    else if (da !== tagVon) setzen("altliebe", tageZwischen(da, tagVon), r.d);
    zuletztAuf.set(r.strecke, tagVon);
    sammeln("strecken", r.strecke, r.d);
    sammeln("autos", r.auto, r.d);
    let klasse = klassen.get(r.auto);
    if (klasse === undefined) klassen.set(r.auto, (klasse = klasseVon(r.auto)));
    if (klasse) sammeln("klassen", klasse, r.d);
    sammeln("kombis", `${r.strecke}\u0000${r.auto}`, r.d);
    const aufStrecke = jeMit(`s${r.strecke}`), mitAuto = jeMit(`a${r.auto}`);
    setzen("heimstrecke", aufStrecke, r.d);
    setzen("stammauto", mitAuto, r.d);
    if (aufStrecke === 25) plus("streckenkenner", r.d);
    if (mitAuto === 50) plus("autokenner", r.d);
    setzen("reisetag", heuteStrecken.add(r.strecke).size, r.d);
    setzen("testtag", heuteAutos.add(r.auto).size, r.d);
    let hier = autosJe.get(r.strecke);
    if (!hier) autosJe.set(r.strecke, (hier = new Set()));
    setzen("vergleichstest", hier.add(r.auto).size, r.d);
    if (r.km > 0) { setzen("langerunde", r.km, r.d); setzen("kurzerunde", r.km, r.d); setzen("schnitt", Math.floor(r.km / (r.zeit / 3600)), r.d); }
    // Wetter
    if (r.naesse === "nass") {
      plus("regen", r.d);
      sammeln("regenstrecken", r.strecke, r.d);
      setzen("wasserlaeufer", ++nassReihe, r.d);
      nass = true;
    } else {
      nassReihe = 0;
      if (r.naesse === "feucht") plus("feucht", r.d);
      else trocken = true;
    }
    if (trocken && nass && !beides) { beides = true; plus("wetterfest", r.d); }
    if (r.dunkel) plus("dunkel", r.d);
    if (r.temp != null) { setzen("hitze", r.temp, r.d); setzen("kaelte", Math.max(0, r.temp), r.d); }
    // Tempo
    if (r.vmax != null) setzen("vmax", r.vmax, r.d);
    const k = paarung(r), bisher = beste.get(k), schon = anzahl.get(k) ?? 0;
    if (ersteDerFahrt && schon >= 10 && r.zeit <= bisher! * 1.01) plus("aufanhieb", r.d);
    ersteDerFahrt = false;
    if (bisher != null && r.zeit < bisher - 0.0005) {
      plus("bestzeit", r.d);
      if (r.naesse === "nass") plus("regentanz", r.d);
      if (schon >= 5) { // die ersten Runden auf einer neuen Strecke werden immer schneller – das zählt hier noch nicht
        setzen("sprung", bisher - r.zeit, r.d);
        setzen("haarscharf", bisher - r.zeit, r.d);
        sammeln("ueberall", r.strecke, r.d);
        setzen("tagesbestzeiten", heuteBestzeiten.add(k).size, r.d);
      }
      lauf = schon >= 10 ? lauf + 1 : 0;
      if (lauf) setzen("lauf", lauf, r.d);
    } else lauf = 0;
    const best = Math.min(bisher ?? Infinity, r.zeit);
    beste.set(k, best);
    anzahl.set(k, schon + 1);
    if (schon < 5) anfang.set(k, best);
    else setzen("steigerung", anfang.get(k)! - best, r.d);
    if (r.reifen != null && schon >= 10 && r.zeit <= best * 1.01) setzen("reifen", r.reifen, r.d);
    // Sauber und konstant
    setzen("sauber", ++sauber, r.d);
    if (sauber % 10 === 0) plus("serien", r.d);
    fenster = [...fenster, r.zeit].slice(-10);
    const spanne = (l: number) => { const f = fenster.slice(-l); return Math.max(...f) - Math.min(...f); };
    if (fenster.length >= 2) setzen("zwillinge", spanne(2), r.d);
    if (fenster.length >= 3) setzen("drillinge", spanne(3), r.d);
    if (fenster.length >= 5) {
      const s = spanne(5);
      setzen("uhrwerk", s, r.d);
      if (s <= 0.5 && !ruhigGezaehlt) { ruhigGezaehlt = true; plus("ruhig", r.d); }
    }
    if (fenster.length === 10) { setzen("metronom", spanne(10), r.d); setzen("amlimit", (Math.max(...fenster) / best - 1) * 100, r.d); }
  }

  // ---- Rennen
  let siege = 0, podien = 0, gehalten = 0, rennTag = 0, amTag = 0;
  for (const r of b.rennen) {
    plus("rennen", r.d);
    sammeln("rennstrecken", r.strecke, r.d);
    const tag = mitternacht(r.d);
    amTag = tag === rennTag ? amTag + 1 : 1;
    rennTag = tag;
    setzen("renntag", amTag, r.d);
    if (r.start != null) {
      const plaetze = r.start - r.platz;
      if (plaetze > 0) { setzen("aufholer", plaetze, r.d); plus("ueberholt", r.d, plaetze); }
      gehalten = plaetze >= 0 ? gehalten + 1 : 0;
      if (gehalten) setzen("gehalten", gehalten, r.d);
    }
    if (r.x === 0) plus("fehlerfrei", r.d);
    if (r.schnellste) plus("schnellste", r.d);
    if (r.sof != null) setzen("starkesfeld", r.sof, r.d);
    if (r.irating != null) setzen("irating", r.irating, r.d);
    if (r.minuten != null) setzen("langstrecke", r.minuten, r.d);
    const feld = r.feld ?? 0;
    if (feld) setzen("feld", feld, r.d);
    if (feld >= 10 && r.platz <= feld / 2) plus("haelfte", r.d);
    if (feld >= 15 && r.platz <= 10) plus("topzehn", r.d);
    if (feld >= 10 && r.platz <= 5) plus("vorne", r.d);
    if (feld < FELD_AB) continue;
    podien = r.platz <= 3 ? podien + 1 : 0;
    siege = r.platz === 1 ? siege + 1 : 0;
    if (podien) { plus("podium", r.d); setzen("podiumserie", podien, r.d); }
    if (siege) {
      plus("sieg", r.d);
      setzen("siegserie", siege, r.d);
      if (r.start === 1) plus("startziel", r.d);
      if (r.start != null) setzen("vonhinten", r.start, r.d);
    }
  }
  // ---- Training
  for (const id of ["ziele", "gold", "uebung"] as const) for (const d of [...training[id]].sort((x, y) => x - y)) plus(id, d);

  return REIHE.map((id) => {
    const a = arten[id], alt = b.geschafft[id];
    // einmal Geschafftes bleibt, auch wenn die Runden dazu nicht mehr im Buch stehen
    if (alt && (wert.get(id) == null || (a.kleiner ? alt[0] < wert.get(id)! : alt[0] > wert.get(id)!))) {
      wert.set(id, alt[0]);
      const s = stufeBei(a, alt[0]);
      if (s > (stufe.get(id) ?? 0)) { stufe.set(id, s); datum.set(id, alt[1]); }
    }
    const s = stufe.get(id) ?? 0, w = wert.get(id) ?? null, ziel = a.stufen[s] ?? null;
    const anteil = ziel == null ? 1 : w == null ? 0 : a.kleiner ? Math.min(1, ziel / Math.max(w, 1e-6)) : Math.min(1, w / ziel);
    return { id, name: a.name, gruppe: a.gruppe, stufe: s, stufen: a.stufen.length, wert: w, wertText: w == null ? "–" : a.einheit(w), ziel, zielText: ziel == null ? "Alle Stufen geschafft" : a.ziel(ziel),
      zielWert: ziel == null ? "" : a.einheit(ziel), anteil, kleiner: a.kleiner === true, datum: datum.get(id) ?? null };
  });
}
/** Geschaffte Stufen ins Buch schreiben, damit sie bleiben, auch wenn alte Runden wegfallen */
export function festhalten(b: Buch, stand: ErfolgStand[]): void {
  for (const e of stand) if (e.stufe && e.wert != null && e.datum != null) b.geschafft[e.id] = [e.wert, e.datum];
}
/** Was man für die schon erreichte Stufe geschafft hat (für die Meldung) */
export const geschafft = (e: Pick<ErfolgStand, "id" | "stufe">): string => { const s = arten[e.id].stufen[e.stufe - 1]; return s == null ? "" : arten[e.id].ziel(s); };
/** Welche Erfolge haben eine neue Stufe? (vorher → nachher) */
export function neueErfolge(vorher: ErfolgStand[], nachher: ErfolgStand[]): ErfolgStand[] {
  const alt = new Map(vorher.map((e) => [e.id, e.stufe]));
  return nachher.filter((e) => e.stufe > (alt.get(e.id) ?? 0));
}
/** Was man sich nicht vornehmen kann (Pause, Wetter, Teilnehmer) – kein Ziel für „Als Nächstes“ */
const ZUFALL = new Set<ErfolgId>(["rueckkehr", "altliebe", "hitze", "kaelte", "feld", "starkesfeld"]);
/** Was als Nächstes erreichbar ist: angefangene Erfolge mit dem kürzesten Weg zuerst */
export const naechste = (liste: ErfolgStand[], n = 3): ErfolgStand[] => liste.filter((e) => e.ziel != null && e.anteil > 0 && !ZUFALL.has(e.id)).sort((a, b) => b.anteil - a.anteil).slice(0, n);

/** Rang aus allen geschafften Stufen: Name, wie weit bis zum nächsten */
const RAENGE: ReadonlyArray<readonly [number, string]> = [[0, "Neuling"], [8, "Einsteiger"], [25, "Stammfahrer"], [55, "Racer"], [100, "Könner"], [160, "Ass"], [230, "Meister"], [300, "Legende"]];
export function rang(liste: ErfolgStand[]): { nr: number; name: string; stufen: number; alle: number; naechster: string | null; fehlen: number; anteil: number } {
  const stufen = liste.reduce((s, e) => s + e.stufe, 0), alle = liste.reduce((s, e) => s + e.stufen, 0);
  const nr = RAENGE.filter(([ab]) => stufen >= ab).length - 1, [ab, name] = RAENGE[nr]!, n = RAENGE[nr + 1];
  return { nr, name, stufen, alle, naechster: n?.[1] ?? null, fehlen: n ? n[0] - stufen : 0, anteil: n ? (stufen - ab) / (n[0] - ab) : 1 };
}
