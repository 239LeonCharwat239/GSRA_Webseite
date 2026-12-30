// Setup-Vergleich und faire Bedingungen (Wunsch 07.12.: „Setup-Vergleich … Faire Vergleiche sind auch wichtig mit
// Streckentemperatur, Sprit- und Reifenalter“).
//
// Die Setup-Werte des eigenen Autos kennt die App (fahrzeug-setup.ts), die der anderen nie. Darum vergleichen wir hier, wie sich das Auto in beiden
// Runden VERHÄLT – Höchsttempo, Tempo in langsamen und schnellen Kurven, Traktion, Bremsen, Lenkwinkel – und sagen,
// welche Setup-Richtung dazu passt. Die Bedingungen (Sprit an Bord, Strecken- und Lufttemperatur, Runden auf den Reifen)
// schreibt die App seit 07.12. je Runde mit; ältere Runden haben sie nicht.
import type { Kurve, Spur } from "./analyse.ts";
import type { Bedingungen } from "./runden.ts";
import { gemischt, nassWort, staerksterRegen, wetterBekannt } from "./naesse.ts";
import { gewichtText, mengeName, mengeText, mengeWert, tempDiffText, tempName, tempoName, tempoText, tempoWert, tempWert, wegName, wegWert } from "./einheiten.ts";

export type MerkmalId = "endtempo" | "langsam" | "schnell" | "traktion" | "bremsen" | "lenkung";
export type Merkmal = {
  id: MerkmalId;
  titel: string;
  hilfe: string;
  einheit: string;
  stellen: number;
  ref: number;
  du: number;
  /** du − ref */
  diff: number;
  /** true: höher ist schneller; false: niedriger ist schneller; null: weder noch (Lenkwinkel) */
  hoeherBesser: boolean | null;
  /** groß genug, um etwas darüber zu sagen */
  deutlich: boolean;
};
export type SetupVergleich = { merkmale: Merkmal[]; deutung: string[] };

const KMH = 3.6;
const ERDE = 9.81;
const GRAD = 57.2958;
/** Kurven mit Scheiteltempo darunter: „langsam“ (mechanischer Grip) bzw. ab SCHNELL: „schnell“ (Abtrieb) */
export const LANGSAM_KMH = 120;
export const SCHNELL_KMH = 150;
/** Ab wann ein Unterschied „deutlich“ ist (gerundet nie unter der Schwelle im Satz) */
const SCHWELLE = { tempo: 2.5, traktionM: 7.5, bremsG: 0.08, lenkGrad: 2.5 };

function minIndex(v: Float64Array, von: number, bis: number): number {
  let b = von;
  for (let i = von; i <= bis; i++) if (v[i] < v[b]) b = i;
  return b;
}
function erstesUeber(w: Float64Array, von: number, bis: number, schwelle: number): number | null {
  for (let i = von; i <= bis; i++) if (w[i] > schwelle) return i;
  return null;
}
const mittel = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

type KurvenWerte = { scheitelKmh: number; traktionM: number | null; verzoegerungG: number | null; lenkGrad: number };

/** Messwerte einer Runde in einer Kurve (Raster der Referenz: start → scheitel → ende) */
export function kurveMessen(s: Spur, k: Kurve, schrittM: number): KurvenWerte | null {
  const n = s.v.length - 1;
  const von = Math.max(0, Math.min(n, k.start)), bis = Math.max(0, Math.min(n, k.ende));
  if (bis - von < 2) return null;
  const scheitel = minIndex(s.v, von, bis);
  const vs = s.v[scheitel];
  if (!Number.isFinite(vs)) return null;
  // Traktion: vom langsamsten Punkt bis voll am Gas (über 90 %)
  const gas = erstesUeber(s.g, scheitel, bis, 0.9);
  // Bremsen: mittlere Verzögerung vom Bremsbeginn (über 15 %) bis zum langsamsten Punkt
  const brems = erstesUeber(s.b, von, scheitel, 0.15);
  let verzoegerungG: number | null = null;
  if (brems != null && scheitel - brems >= 2) {
    const v0 = s.v[brems];
    const weg = (scheitel - brems) * schrittM;
    const dv2 = v0 * v0 - vs * vs;
    if (weg > 5 && dv2 > 0) verzoegerungG = dv2 / (2 * weg) / ERDE;
  }
  // Lenkwinkel im Scheitel: Mittel über ±2 Rasterpunkte
  let l = 0, m = 0;
  for (let i = Math.max(von, scheitel - 2); i <= Math.min(bis, scheitel + 2); i++) {
    if (!Number.isFinite(s.l[i])) continue;
    l += Math.abs(s.l[i]);
    m++;
  }
  return { scheitelKmh: vs * KMH, traktionM: gas != null ? (gas - scheitel) * schrittM : null, verzoegerungG, lenkGrad: m ? (l / m) * GRAD : Number.NaN };
}

function merkmal(id: MerkmalId, titel: string, hilfe: string, einheit: string, stellen: number, ref: number, du: number, hoeherBesser: boolean | null, schwelle: number, auchAnteil = 0): Merkmal {
  const diff = du - ref;
  const deutlich = Math.abs(diff) >= schwelle && (auchAnteil <= 0 || Math.abs(diff) >= Math.abs(ref) * auchAnteil);
  return { id, titel, hilfe, einheit, stellen, ref, du, diff, hoeherBesser, deutlich };
}

/** Vergleicht das Verhalten des Autos in zwei Runden (beide auf demselben Raster) */
export function setupVergleich(ref: Spur, du: Spur, kurven: Kurve[], laengeM: number): SetupVergleich {
  const n = ref.v.length - 1;
  if (n < 10 || du.v.length !== ref.v.length || !(laengeM > 0)) return { merkmale: [], deutung: [] };
  const schritt = laengeM / n;
  const merkmale: Merkmal[] = [];
  let maxR = 0, maxD = 0;
  for (let i = 0; i <= n; i++) {
    if (ref.v[i] > maxR) maxR = ref.v[i];
    if (du.v[i] > maxD) maxD = du.v[i];
  }
  merkmale.push(merkmal("endtempo", "Höchsttempo", "Schnellster Punkt der Runde – Flügel, Übersetzung, Windschatten", "km/h", 0, maxR * KMH, maxD * KMH, true, SCHWELLE.tempo));

  const paare = kurven.map((k) => ({ r: kurveMessen(ref, k, schritt), d: kurveMessen(du, k, schritt) }))
    .filter((p): p is { r: KurvenWerte; d: KurvenWerte } => !!p.r && !!p.d);
  const langsam = paare.filter((p) => p.r.scheitelKmh < LANGSAM_KMH);
  const schnell = paare.filter((p) => p.r.scheitelKmh >= SCHNELL_KMH);
  const anzahl = (k: number) => `${k} ${k === 1 ? "Kurve" : "Kurven"}`;
  if (langsam.length) {
    merkmale.push(merkmal("langsam", "Langsame Kurven", `Tempo im Scheitel, unter ${tempoText(LANGSAM_KMH)} (${anzahl(langsam.length)}) – mechanischer Grip`, "km/h", 0,
      mittel(langsam.map((p) => p.r.scheitelKmh)), mittel(langsam.map((p) => p.d.scheitelKmh)), true, SCHWELLE.tempo));
  }
  if (schnell.length) {
    merkmale.push(merkmal("schnell", "Schnelle Kurven", `Tempo im Scheitel, ab ${tempoText(SCHNELL_KMH)} (${anzahl(schnell.length)}) – Abtrieb`, "km/h", 0,
      mittel(schnell.map((p) => p.r.scheitelKmh)), mittel(schnell.map((p) => p.d.scheitelKmh)), true, SCHWELLE.tempo));
  }
  const traktion = paare.filter((p) => p.r.traktionM != null && p.d.traktionM != null);
  if (traktion.length) {
    merkmale.push(merkmal("traktion", "Traktion am Ausgang", "Weg vom langsamsten Punkt bis Vollgas, im Schnitt – kürzer ist besser", "m", 0,
      mittel(traktion.map((p) => p.r.traktionM!)), mittel(traktion.map((p) => p.d.traktionM!)), false, SCHWELLE.traktionM));
  }
  const bremsen = paare.filter((p) => p.r.verzoegerungG != null && p.d.verzoegerungG != null);
  if (bremsen.length) {
    merkmale.push(merkmal("bremsen", "Bremsen", "Mittlere Verzögerung vom Bremsbeginn bis zum langsamsten Punkt", "g", 2,
      mittel(bremsen.map((p) => p.r.verzoegerungG!)), mittel(bremsen.map((p) => p.d.verzoegerungG!)), true, SCHWELLE.bremsG));
  }
  // Lenkwinkel nur dort, wo beide ähnlich schnell waren – sonst vergleicht man Tempo, nicht das Auto
  const lenk = paare.filter((p) => Math.abs(p.r.scheitelKmh - p.d.scheitelKmh) < 4 && Number.isFinite(p.r.lenkGrad) && Number.isFinite(p.d.lenkGrad));
  if (lenk.length >= 2) {
    merkmale.push(merkmal("lenkung", "Lenkwinkel im Scheitel", `Bei ähnlichem Tempo (${anzahl(lenk.length)}) – mehr Lenkung heißt: die Front schiebt`, "°", 0,
      mittel(lenk.map((p) => p.r.lenkGrad)), mittel(lenk.map((p) => p.d.lenkGrad)), null, SCHWELLE.lenkGrad, 0.1));
  }
  return { merkmale, deutung: deuten(merkmale) };
}

/** Merkmal in der gewählten Einheit (km/h → mph, m → ft); gerechnet und bewertet wird weiter in km/h und Metern */
export function inAnzeige(m: Merkmal): { einheit: string; ref: number; du: number } {
  if (m.einheit === "km/h") return { einheit: tempoName(), ref: tempoWert(m.ref), du: tempoWert(m.du) };
  if (m.einheit === "m") return { einheit: wegName(), ref: wegWert(m.ref), du: wegWert(m.du) };
  return { einheit: m.einheit, ref: m.ref, du: m.du };
}

/** Welche Setup-Richtung passt zu den Unterschieden? Nur deutliche Unterschiede, in Sätzen für Einsteiger */
export function deuten(m: Merkmal[]): string[] {
  const d = (id: MerkmalId) => m.find((x) => x.id === id && x.deutlich) ?? null;
  const end = d("endtempo"), schnell = d("schnell"), langsam = d("langsam"), trak = d("traktion"), brems = d("bremsen"), lenk = d("lenkung");
  const s: string[] = [];
  if (end && schnell && Math.sign(end.diff) !== Math.sign(schnell.diff)) {
    s.push(end.diff > 0
      ? "Mehr Höchsttempo, aber langsamer in schnellen Kurven: typisch für weniger Abtrieb (flacherer Flügel)."
      : "Weniger Höchsttempo, dafür schneller in schnellen Kurven: typisch für mehr Abtrieb (steilerer Flügel).");
  } else {
    if (end) s.push(end.diff > 0
      ? "Mehr Höchsttempo: weniger Flügel, eine längere Übersetzung – oder Windschatten auf der Geraden."
      : "Weniger Höchsttempo: mehr Flügel, eine kürzere Übersetzung – oder ein schlechterer Ausgang aus der Kurve davor.");
    if (schnell) s.push(schnell.diff > 0
      ? "Schneller in schnellen Kurven: mehr Abtrieb oder eine ruhigere Plattform (Fahrzeughöhe, Federn)."
      : "Langsamer in schnellen Kurven: weniger Abtrieb oder ein unruhiges Auto bei hohem Tempo.");
  }
  if (langsam && trak && langsam.diff > 0 && trak.diff < 0) {
    s.push("In langsamen Kurven schneller und früher voll am Gas: mehr mechanischer Grip (Federn, Stabilisatoren, Differenzial).");
  } else if (langsam && trak && langsam.diff < 0 && trak.diff > 0) {
    s.push("In langsamen Kurven langsamer und später voll am Gas: weniger mechanischer Grip (Federn, Stabilisatoren, Differenzial).");
  } else {
    if (langsam) s.push(langsam.diff > 0
      ? "Mehr Tempo in langsamen Kurven: mehr mechanischer Grip – oder einfach mutiger gefahren."
      : "Weniger Tempo in langsamen Kurven: weniger mechanischer Grip – oder vorsichtiger gefahren.");
    if (trak) s.push(trak.diff < 0
      ? "Früher voll am Gas: das Auto hat am Ausgang mehr Traktion (Hinterachse, Differenzial, Traktionskontrolle)."
      : "Später voll am Gas: oft weniger Traktion am Ausgang (Hinterachse, Differenzial, Traktionskontrolle) oder ein Heck, das kommt.");
  }
  if (brems) s.push(brems.diff > 0
    ? "Stärker verzögert beim Bremsen: Bremsbalance, mehr Abtrieb – oder entschlossener gebremst."
    : "Schwächer verzögert beim Bremsen: Bremsbalance, weniger Abtrieb – oder früher und sanfter gebremst.");
  if (lenk) s.push(lenk.diff > 0
    ? "Mehr Lenkwinkel bei ähnlichem Tempo: das Auto schiebt mehr über die Vorderräder (Untersteuern)."
    : "Weniger Lenkwinkel bei ähnlichem Tempo: die Front greift besser – oder das Heck dreht mit (Übersteuern).");
  if (!s.length) s.push("Keine deutlichen Unterschiede im Verhalten des Autos – die beiden Runden unterscheiden sich vor allem im Fahren.");
  return s;
}

// ---------------------------------------------------------------- faire Bedingungen

export type BedingungId = "sprit" | "strecke" | "luft" | "reifen" | "fahrbahn" | "regen" | "mischung";
export type BedingungZeile = { id: BedingungId; titel: string; hilfe: string; ref: string; du: string; diff: string | null; auffaellig: boolean };
/** fair: true = nichts Auffälliges (soweit bekannt), false = Unterschiede, null = keine Angaben */
export type Fairness = { zeilen: BedingungZeile[]; hinweise: string[]; fair: boolean | null };

/** Sprit wiegt etwa 0,75 kg je Liter */
const KG_JE_LITER = 0.75;
const GRENZE = { spritL: 5, tempC: 4, reifenRunden: 4 };

const ganz = (x: number) => String(Math.round(x));
const mitZeichen = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : "±"}${ganz(Math.abs(x))}`;
const runden = (r: number) => `${r} ${r === 1 ? "Runde" : "Runden"}`;

/** Bedingungen beider Runden nebeneinander, mit Hinweisen, wo der Vergleich hinkt */
export function fairness(ref: Bedingungen | undefined, du: Bedingungen | undefined): Fairness {
  const zeilen: BedingungZeile[] = [];
  const hinweise: string[] = [];
  if (!ref && !du) return { zeilen, hinweise, fair: null };
  // wert = angezeigte Zahl (Liter/Gallonen, °C/°F …); text bekommt den gerechneten Wert
  const zeile = (id: BedingungId, titel: string, hilfe: string, a: number | null | undefined, b: number | null | undefined, text: (x: number) => string, grenze: number, wert: (x: number) => number = (x) => x) => {
    if (a == null && b == null) return null;
    const diff = a != null && b != null ? b - a : null;
    const z: BedingungZeile = { id, titel, hilfe, ref: a != null ? text(a) : "–", du: b != null ? text(b) : "–", diff: null, auffaellig: diff != null && Math.abs(diff) >= grenze };
    // Unterschied der angezeigten (ganzen) Zahlen – sonst stünde bei „42 L“ und „43 L“ ein „±0“
    const gezeigt = a != null && b != null ? Math.round(wert(b)) - Math.round(wert(a)) : 0;
    if (gezeigt !== 0) z.diff = mitZeichen(gezeigt);
    zeilen.push(z);
    return diff;
  };
  // Nässe zuerst: Sie macht mehr aus als alles andere zusammen
  const nr = nassWort(ref), nd = nassWort(du), misch = gemischt({ bedingungen: ref }, { bedingungen: du });
  if (nr || nd) zeilen.push({ id: "fahrbahn", titel: "Fahrbahn", hilfe: "Nässe der ganzen Strecke im Schnitt, nasseste Stufe der Runde (sieben Stufen von trocken bis extrem nass)", ref: nr ?? "–", du: nd ?? "–", diff: null, auffaellig: !!misch?.sicher });
  if (misch?.sicher) hinweise.push(`${misch.titel}: ${misch.text}`);
  const rr = staerksterRegen(ref), rd = staerksterRegen(du);
  if (rr >= 2 || rd >= 2) zeilen.push({ id: "regen", titel: "Regen", hilfe: "Stärkster Regen in der Runde, gemessen an Start und Ziel", ref: wetterBekannt(ref) ? `${ganz(rr)} %` : "–", du: wetterBekannt(du) ? `${ganz(rd)} %` : "–", diff: Math.abs(rd - rr) >= 1 ? mitZeichen(rd - rr) : null, auffaellig: Math.abs(rd - rr) >= 20 });
  if (ref?.regenreifen || du?.regenreifen) {
    const anders = !!ref?.regenreifen !== !!du?.regenreifen;
    zeilen.push({ id: "mischung", titel: "Reifenart", hilfe: "Regenreifen oder normale Reifen", ref: ref?.regenreifen ? "Regenreifen" : "normal", du: du?.regenreifen ? "Regenreifen" : "normal", diff: null, auffaellig: anders });
    if (anders) hinweise.push(`${du?.regenreifen ? "Du fuhrst" : "Die Referenz fuhr"} auf Regenreifen, ${du?.regenreifen ? "die Referenz" : "du"} nicht – Bremspunkte und Kurventempo sind nicht vergleichbar.`);
  }
  const sprit = zeile("sprit", "Sprit an Bord", "Zu Rundenbeginn – mehr Sprit heißt ein schwereres Auto", ref?.sprit, du?.sprit, (x) => `${ganz(mengeWert(x))} ${mengeName()}`, GRENZE.spritL, mengeWert);
  if (sprit != null && Math.abs(sprit) >= GRENZE.spritL) {
    const l = mengeText(Math.abs(sprit)), kg = gewichtText(Math.abs(sprit) * KG_JE_LITER);
    hinweise.push(sprit > 0
      ? `Du hattest ${l} mehr Sprit an Bord (etwa ${kg} schwerer) – ein Teil des Unterschieds kommt vom Gewicht.`
      : `Du hattest ${l} weniger Sprit an Bord (etwa ${kg} leichter) – das macht deine Runde etwas leichter.`);
  }
  const strecke = zeile("strecke", "Strecke", "Temperatur des Asphalts", ref?.streckeTemp, du?.streckeTemp, (x) => `${ganz(tempWert(x))} ${tempName()}`, GRENZE.tempC, tempWert);
  if (strecke != null && Math.abs(strecke) >= GRENZE.tempC) {
    hinweise.push(strecke > 0
      ? `Die Strecke war bei deiner Runde ${tempDiffText(strecke)} wärmer – meist etwas weniger Grip.`
      : `Die Strecke war bei deiner Runde ${tempDiffText(-strecke)} kühler – meist etwas mehr Grip.`);
  }
  const luft = zeile("luft", "Luft", "Wärmere Luft ist dünner: weniger Motorleistung und Abtrieb", ref?.luftTemp, du?.luftTemp, (x) => `${ganz(tempWert(x))} ${tempName()}`, GRENZE.tempC, tempWert);
  if (luft != null && Math.abs(luft) >= GRENZE.tempC) {
    hinweise.push(luft > 0
      ? `Die Luft war ${tempDiffText(luft)} wärmer – etwas weniger Motorleistung und Abtrieb.`
      : `Die Luft war ${tempDiffText(-luft)} kühler – etwas mehr Motorleistung und Abtrieb.`);
  }
  const reifen = zeile("reifen", "Reifen", "Runden seit der Boxengasse zu Rundenbeginn (wurden beim Stopp keine Reifen gewechselt, sind sie älter)",
    ref?.reifenRunden, du?.reifenRunden, (x) => runden(x), GRENZE.reifenRunden);
  if (reifen != null && Math.abs(reifen) >= GRENZE.reifenRunden) {
    hinweise.push(reifen > 0
      ? `Deine Reifen hatten ${runden(reifen)} mehr hinter sich – ältere Reifen haben meist weniger Grip.`
      : `Deine Reifen waren ${runden(-reifen)} frischer – das hilft beim Grip.`);
  }
  // erste schnelle Runde nach der Box: Reifen oft noch nicht ganz warm
  const kalt = (b: Bedingungen | undefined) => b?.reifenRunden != null && b.reifenRunden <= 1;
  const z = zeilen.find((x) => x.id === "reifen");
  if (kalt(ref) || kalt(du)) {
    const wer = kalt(ref) && kalt(du) ? "Beide Runden waren" : kalt(ref) ? "Die Referenz war" : "Deine Runde war";
    hinweise.push(`${wer} gleich nach der Boxengasse – die Reifen sind dann oft noch nicht ganz warm.`);
    if (z) z.auffaellig = true;
  }
  return { zeilen, hinweise, fair: !zeilen.some((x) => x.auffaellig) };
}
