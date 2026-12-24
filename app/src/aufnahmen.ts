// Fertig aufgenommene Ansagen (Wunsch 22.12.: menschliche Stimme, die je Satz nichts kostet): Feste Funksprüche liegen
// als Aufnahme einer erfundenen Stimme bereit und kommen sofort. Ein Satz mit Werten wird aus wenigen Aufnahmen
// zusammengesetzt („Neue Bestzeit“ + „eins siebenundzwanzig Komma eins“ + „Stark“) – nur an Stellen, an denen auch ein
// Mensch kurz absetzt. Fehlt ein Teil (Fahrername, freie Antwort der KI), spricht das kleine Modell mit derselben Stimme
// diesen Satz ganz: Mitten im Satz von der Aufnahme zum Modell zu wechseln klingt schlechter als gar keine Aufnahme.
// Was aufgenommen wird, steht in aufnahme-liste.ts.
import { zahlenAusschreiben, zumSprechen } from "./ansagen.ts";

export type Ton = { rate: number; ton: Float32Array };
export type Aufnahmen = {
  sprache: string;
  hat: (schluessel: string) => boolean;
  laden: (schluessel: string) => Promise<Ton>;
};

/** So steht ein Satz im Verzeichnis der Aufnahmen: gesprochene Wörter, klein, ohne Satzzeichen */
export const aufnahmeSchluessel = (gesprochen: string): string =>
  gesprochen.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const gesprochen = (satz: string) => zahlenAusschreiben(zumSprechen(satz, "de"));

/** Satz aus möglichst wenigen Aufnahmen zusammensetzen; null, wenn ein Teil fehlt. Zusammengefügt wird nur, wo ein Satzzeichen
 *  steht: Dort setzt auch ein Mensch kurz ab. Mitten im Satzteil („bremsen in Kurve vier“) klänge es zerhackt. */
export function zerlegen(satz: string, hat: (schluessel: string) => boolean): string[] | null {
  const woerter: string[] = [], pause: boolean[] = [];
  for (const [, wort, danach] of gesprochen(satz).toLowerCase().matchAll(/([\p{L}\p{N}]+)([^\p{L}\p{N}]*)/gu)) {
    woerter.push(wort!);
    pause.push(/[,.:;!?…()„“"–—]|\s-\s/.test(danach!));
  }
  // von hinten: beste[i] = kürzeste Zerlegung ab Wort i
  const beste: Array<string[] | null> = Array(woerter.length + 1).fill(null);
  beste[woerter.length] = [];
  for (let i = woerter.length - 1; i >= 0; i--) {
    for (let j = woerter.length; j > i; j--) {
      if (j < woerter.length && !pause[j - 1]) continue;
      const rest = beste[j], teil = woerter.slice(i, j).join(" ");
      if (rest && (!beste[i] || rest.length + 1 < beste[i]!.length) && hat(teil)) beste[i] = [teil, ...rest];
    }
  }
  return woerter.length ? beste[0] : null;
}

/** Ein Satz des Funkspruchs: aus diesen Aufnahmen oder (null) frei zu sprechen */
export type Stueck = { satz: string; aufnahmen: string[] | null };
/** Funkspruch Satz für Satz planen. Freie Sätze hintereinander kommen zusammen (zusammenlegen: kurze an den nächsten
 *  hängen). null = nichts davon ist aufgenommen */
export function spruchPlanen(saetze: string[], hat: (schluessel: string) => boolean, zusammenlegen: (s: string[]) => string[] = (s) => s): Stueck[] | null {
  const plan: Stueck[] = [];
  let frei: string[] = [];
  const freieFertig = () => { plan.push(...zusammenlegen(frei).map((satz) => ({ satz, aufnahmen: null }))); frei = []; };
  for (let i = 0; i < saetze.length;) {
    // Eine Aufnahme kann mehrere Sätze enthalten („Outlap vorbei. Ab jetzt läuft die Zeit.“): die längste zuerst
    let bis = saetze.length, satz = "", aufnahmen: string[] | null = null;
    for (; bis > i; bis--) {
      satz = saetze.slice(i, bis).join(" ");
      const ganz = bis > i + 1 ? aufnahmeSchluessel(gesprochen(satz)) : "";
      aufnahmen = !ganz ? zerlegen(satz, hat) : hat(ganz) ? [ganz] : null;
      if (aufnahmen) break;
    }
    if (!aufnahmen) { frei.push(saetze[i++]!); continue; }
    freieFertig();
    plan.push({ satz, aufnahmen });
    i = bis;
  }
  freieFertig();
  return plan.some((p) => p.aufnahmen) ? plan : null;
}

// ---------------------------------------------------------------- Ränder und Lautstärke
/** Mittel der Sprache und höchste Spitze – für alle Ansagen gleich, sonst wirkt derselbe Sprecher mal nah, mal fern */
const LAUT = 0.1, SPITZE = 0.95;
/** Luft vor und nach der Sprache (in 10 ms): Leise erste Laute und das Ausklingen bleiben erhalten */
const VORLAUF = 6, NACHLAUF = 16;
type Insel = { von: number; bis: number; hoch: number };

/** Aufnahme zuschneiden und gleich laut machen. Fund 24.12.: Bei „Klar 2“ begannen 1.222 von 1.274 Aufnahmen mit dem letzten
 *  Laut der Stimmprobe, danach kam bis zu 1,5 s Stille. Hintereinander abgespielt klang das nach jedem Satz wie ein
 *  abgehacktes „Ja“. Weg kommen nur kurze Laute am Rand, die eine deutliche Pause vom Satz trennt.
 *  satz: was die Aufnahme sagt. Damit fallen vorn auch leise Reste nach kurzer Pause weg – nur nicht vor „St“ und „Sp“:
 *  Da macht der Mund mitten im Laut selbst eine Pause („Sch-tark“). */
export function putzen(ton: Float32Array, rate: number, satz = ""): Float32Array {
  const n = Math.max(1, Math.round(rate / 100)), pegel: number[] = [];
  for (let i = 0; i < ton.length; i += n) {
    const ende = Math.min(ton.length, i + n);
    let q = 0;
    for (let j = i; j < ende; j++) q += ton[j]! ** 2;
    pegel.push(Math.sqrt(q / (ende - i)));
  }
  const max = pegel.reduce((a, b) => Math.max(a, b), 0);
  if (max < 0.005) return ton;
  // Stellen mit Ton (34 dB unter der lautesten), Lücken bis 50 ms gehören dazu
  const inseln: Insel[] = [];
  for (const [i, v] of pegel.entries()) {
    if (v <= Math.max(0.0015, max * 0.02)) continue;
    const l = inseln.at(-1);
    if (l && i - l.bis <= 5) { l.bis = i + 1; l.hoch = Math.max(l.hoch, v); } else inseln.push({ von: i, bis: i + 1, hoch: v });
  }
  // Gehört ein Stück am Rand nicht zum Satz? kurz und mindestens 10 dB leiser mit 200 ms Pause, sehr leise (26 dB) mit 120 ms
  // Pause – oder am Ende kurz mit 300 ms Pause, auch laut: ein ganzes „Ja“. So kurz und so abgesetzt endet kein Satz (gemessen
  // an 6.258 Aufnahmen: das kürzeste echte letzte Stück war „Prüfe.“ mit 350 ms).
  // Vorn und mit bekanntem Satz: 15 dB leiser mit 60 ms Pause. Gegengelesen an 275 Aufnahmen – gebraucht wurden davon nur
  // zwei Stücke, beide lauter (12 dB).
  const leise = satz && !/^s[tp]/i.test(satz) ? max * 0.178 : 0;
  const fremd = (teil: Insel[], pause: number, hinten: boolean) => {
    const lang = teil.at(-1)!.bis - teil[0]!.von, hoch = teil.reduce((h, x) => Math.max(h, x.hoch), 0);
    return (lang <= 26 && (hoch < max * 0.32 ? pause >= 20 : hinten && pause >= 30)) || (hoch < max * 0.05 && pause >= 12) || (!hinten && lang <= 30 && hoch < leise && pause >= 6);
  };
  let a = 0, b = inseln.length;
  for (let i = 1; i < b; i++) if (fremd(inseln.slice(a, i), inseln[i]!.von - inseln[i - 1]!.bis, false)) a = i;
  for (let i = b - 1; i > a; i--) if (fremd(inseln.slice(i, b), inseln[i]!.von - inseln[i - 1]!.bis, true)) b = i;
  let ab = a ? inseln[a - 1]!.bis + 1 : 0, bis = b < inseln.length ? inseln[b]!.von - 1 : pegel.length;
  const { von } = inseln[a]!, ende = inseln[b - 1]!.bis;
  ab = Math.max(ab, von - VORLAUF, 0) * n;
  bis = Math.min(ton.length, Math.min(bis, ende + NACHLAUF) * n);
  // Fehlt Luft (das kleine Modell hört oft mitten im Ausklingen auf), kommt Stille dazu: Die Pausen bleiben gleich lang
  const davor = VORLAUF * n - (von * n - ab), schluss = davor + bis - ab;
  const aus = new Float32Array(Math.max(schluss, davor + (ende + NACHLAUF) * n - ab));
  aus.set(ton.subarray(ab, bis), davor);
  // gleich laut: Mittel nur über die Sprache, Pausen zählen nicht
  let summe = 0, zahl = 0, spitze = 0;
  for (let i = Math.floor(ab / n); i * n < bis; i++) if (pegel[i]! > max * 0.05) { summe += pegel[i]! ** 2; zahl++; }
  for (const v of aus) spitze = Math.max(spitze, Math.abs(v));
  const mal = Math.min(LAUT / Math.sqrt(summe / Math.max(1, zahl)), SPITZE / spitze, 6);
  for (let i = 0; i < aus.length; i++) aus[i] = aus[i]! * mal;
  // weich ein- und ausblenden, damit an der Schnittstelle nichts knackt
  const ein = Math.min(n, bis - ab), weg = Math.min(n * 4, bis - ab);
  for (let i = 0; i < ein; i++) aus[davor + i] = aus[davor + i]! * (i / ein);
  for (let i = 0; i < weg; i++) aus[schluss - 1 - i] = aus[schluss - 1 - i]! * (i / weg);
  return aus;
}

/** Längste Pause mitten im Spruch und was davon bleibt (in 10 ms) */
const PAUSE_LANG = 45, PAUSE_BLEIBT = 36;
/** Pausen mitten im Spruch kürzen: Das kleine Modell schwieg zwischen zwei Sätzen bis zu 1,2 s (Messung 24.12.) – am Funk
 *  klingt das wie ein Abbruch. Geschnitten wird nur in der Stille, beide Seiten laufen weich aus. */
export function pausenKuerzen(ton: Float32Array, rate: number): Float32Array {
  const n = Math.max(1, Math.round(rate / 100)), pegel: number[] = [];
  for (let i = 0; i + n <= ton.length; i += n) {
    let q = 0;
    for (let j = i; j < i + n; j++) q += ton[j]! ** 2;
    pegel.push(Math.sqrt(q / n));
  }
  const grenze = Math.max(0.0015, pegel.reduce((a, b) => Math.max(a, b), 0) * 0.02);
  const teile: Array<[number, number]> = [];
  let ab = 0, stillAb = -1;
  for (const [i, v] of pegel.entries()) {
    if (v <= grenze) { if (stillAb < 0) stillAb = i; continue; }
    if (stillAb > 0 && i - stillAb > PAUSE_LANG) {
      teile.push([ab, (stillAb + PAUSE_BLEIBT / 2) * n]);
      ab = (i - PAUSE_BLEIBT / 2) * n;
    }
    stillAb = -1;
  }
  if (!teile.length) return ton;
  teile.push([ab, ton.length]);
  const aus = new Float32Array(teile.reduce((s, [a, b]) => s + b - a, 0));
  let pos = 0;
  for (const [k, [a, b]] of teile.entries()) {
    aus.set(ton.subarray(a, b), pos);
    for (let i = 0; i < n; i++) {
      if (k) aus[pos + i] = aus[pos + i]! * (i / n);
      if (k < teile.length - 1) aus[pos + b - a - 1 - i] = aus[pos + b - a - 1 - i]! * (i / n);
    }
    pos += b - a;
  }
  return aus;
}
