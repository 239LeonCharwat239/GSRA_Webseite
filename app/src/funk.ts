// Funk des Renningenieurs in der App – alles läuft auf dem PC, nichts wird hochgeladen.
//  * Sprachausgabe über die Stimmen des Systems (natürliche Stimmen zuerst).
//  * Klang (Fund 24.12.: „die Stimmen klingen schlechter als in der Werkstatt“ – die App schickte jede Aufnahme durch ein
//    nachgebildetes Funkgerät): „Natürlich“ = genau wie aufgenommen (Standard), „Leichter Funk“ = leiser Klick, volle
//    Stimme, „Funkgerät“ = enges Sprachband, Verzerrung, Kompressor und Rauschen wie früher.
//  * Testaufnahme: eine eigene Sprachaufnahme (z. B. WhatsApp-Sprachnachricht) läuft immer durch den Funk-Filter.
//    Die Datei wird nur gelesen, nicht gespeichert.
// Hinweis: Spricht der Browser selbst (nur in der Vorschau), gibt es den Ton nicht als Daten – dort nur Klick und Rauschen.

import { LAENDERCODE, spracheVonText } from "./sprachen.ts";
import { amSatzende } from "./kuerzen.ts";
import { zahlenAusschreiben, zumSprechen } from "./ansagen.ts";
import { pausenKuerzen, putzen, spruchPlanen } from "./aufnahmen.ts";
import type { Aufnahmen, Ton } from "./aufnahmen.ts";

export type Stimmlage = "ruhig" | "energisch" | "tief" | "hell";
export type Klang = "natuerlich" | "leicht" | "funk";
export const KLAENGE: readonly Klang[] = ["natuerlich", "leicht", "funk"];
/** namenAnKi: Namen anderer Fahrer an den KI-Renningenieur schicken (aus = nur Startnummern; Datenschutz) */
export type FunkEinstellungen = { vorlesen: boolean; klang: Klang; lautstaerke: number; stimme: string; spotter: boolean; namenAnKi: boolean };

const SPEICHER = "gsra_funk";
const STANDARD: FunkEinstellungen = { vorlesen: true, klang: "natuerlich", lautstaerke: 0.8, stimme: "", spotter: true, namenAnKi: true };

export function funkLaden(): FunkEinstellungen {
  try {
    const roh = JSON.parse(localStorage.getItem(SPEICHER) || "{}") as Partial<FunkEinstellungen>;
    return {
      vorlesen: typeof roh.vorlesen === "boolean" ? roh.vorlesen : STANDARD.vorlesen,
      klang: KLAENGE.includes(roh.klang as Klang) ? roh.klang as Klang : STANDARD.klang, // früher nur an/aus: gilt als „Natürlich“
      lautstaerke: typeof roh.lautstaerke === "number" && roh.lautstaerke >= 0 && roh.lautstaerke <= 1 ? roh.lautstaerke : STANDARD.lautstaerke,
      stimme: typeof roh.stimme === "string" ? roh.stimme.slice(0, 200) : "",
      spotter: typeof roh.spotter === "boolean" ? roh.spotter : STANDARD.spotter,
      namenAnKi: typeof roh.namenAnKi === "boolean" ? roh.namenAnKi : STANDARD.namenAnKi,
    };
  } catch {
    return { ...STANDARD };
  }
}
export function funkSpeichern(e: FunkEinstellungen): void {
  try { localStorage.setItem(SPEICHER, JSON.stringify(e)); } catch { /* privater Modus: dann eben nur für diese Sitzung */ }
}

// ---------------------------------------------------------------- Ton-Bausteine (Web Audio)
let ctx: AudioContext | null = null;
function audio(): AudioContext {
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function rauschen(c: AudioContext, sekunden: number): AudioBuffer {
  const p = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * sekunden)), c.sampleRate);
  const d = p.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return p;
}

/** Funkgerät nachbilden: nur das Sprachband (≈ 300–3.400 Hz), mittig betont, leicht übersteuert, stark komprimiert */
function funkKette(c: AudioContext, ziel: AudioNode): AudioNode {
  const hoch = new BiquadFilterNode(c, { type: "highpass", frequency: 320, Q: 0.8 });
  const tief = new BiquadFilterNode(c, { type: "lowpass", frequency: 3300, Q: 0.9 });
  const mitte = new BiquadFilterNode(c, { type: "peaking", frequency: 1700, Q: 1.1, gain: 6 });
  const kurve = new Float32Array(1024);
  for (let i = 0; i < kurve.length; i++) { const x = (i / (kurve.length - 1)) * 2 - 1; kurve[i] = Math.tanh(2.4 * x) / Math.tanh(2.4); }
  const verzerrung = new WaveShaperNode(c, { curve: kurve, oversample: "2x" });
  const kompressor = new DynamicsCompressorNode(c, { threshold: -26, knee: 6, ratio: 8, attack: 0.003, release: 0.12 });
  hoch.connect(tief).connect(mitte).connect(verzerrung).connect(kompressor).connect(ziel);
  return hoch;
}

/** Leichter Funk: Die Stimme bleibt ganz, nur Bässe und Zischen etwas weniger und die Lautstärke gleichmäßiger */
function leichteKette(c: AudioContext, ziel: AudioNode): AudioNode {
  const hoch = new BiquadFilterNode(c, { type: "highpass", frequency: 170, Q: 0.6 });
  const tief = new BiquadFilterNode(c, { type: "lowpass", frequency: 7200, Q: 0.6 });
  const mitte = new BiquadFilterNode(c, { type: "peaking", frequency: 2100, Q: 0.8, gain: 2 });
  const kompressor = new DynamicsCompressorNode(c, { threshold: -22, knee: 12, ratio: 3, attack: 0.005, release: 0.15 });
  hoch.connect(tief).connect(mitte).connect(kompressor).connect(ziel);
  return hoch;
}
const kette = (c: AudioContext, ziel: AudioNode, klang: Klang): AudioNode => (klang === "funk" ? funkKette(c, ziel) : klang === "leicht" ? leichteKette(c, ziel) : ziel);
/** Klick am Anfang und Ende: beim leichten Funk deutlich leiser */
const klickPegel = (e: FunkEinstellungen, klang = e.klang) => e.lautstaerke * (klang === "leicht" ? 0.45 : 1);

/** Klick + kurzes Rauschen (Taste am Funkgerät gedrückt bzw. losgelassen) */
function funkKlick(c: AudioContext, ziel: AudioNode, wann: number, lautstaerke: number, lang = 0.11): void {
  const quelle = new AudioBufferSourceNode(c, { buffer: rauschen(c, lang) });
  const band = new BiquadFilterNode(c, { type: "bandpass", frequency: 2200, Q: 0.7 });
  const g = new GainNode(c, { gain: 0 });
  g.gain.setValueAtTime(0, wann);
  g.gain.linearRampToValueAtTime(0.35 * lautstaerke, wann + 0.004);
  g.gain.exponentialRampToValueAtTime(0.001, wann + lang);
  quelle.connect(band).connect(g).connect(ziel);
  quelle.start(wann);
  const ton = new OscillatorNode(c, { type: "square", frequency: 1250 });
  const tg = new GainNode(c, { gain: 0 });
  tg.gain.setValueAtTime(0.06 * lautstaerke, wann);
  tg.gain.exponentialRampToValueAtTime(0.0005, wann + 0.035);
  ton.connect(tg).connect(ziel);
  ton.start(wann);
  ton.stop(wann + 0.04);
}

/** Leises Funk-Rauschen unter einem Spruch; gibt eine Funktion zum Ausblenden zurück */
function rauschBett(c: AudioContext, lautstaerke: number): () => void {
  const quelle = new AudioBufferSourceNode(c, { buffer: rauschen(c, 2), loop: true });
  const band = new BiquadFilterNode(c, { type: "bandpass", frequency: 1800, Q: 0.5 });
  const g = new GainNode(c, { gain: 0 });
  g.gain.linearRampToValueAtTime(0.025 * lautstaerke, c.currentTime + 0.05);
  quelle.connect(band).connect(g).connect(c.destination);
  quelle.start();
  return () => {
    const t = c.currentTime;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.linearRampToValueAtTime(0, t + 0.08);
    quelle.stop(t + 0.1);
  };
}

// ---------------------------------------------------------------- Sprachausgabe
/** Stimmen für eine Sprache, die natürlichsten zuerst (neuronale/Online-Stimmen klingen am menschlichsten) */
export function stimmenFuer(sprache: string): SpeechSynthesisVoice[] {
  if (!("speechSynthesis" in window)) return [];
  const code = (sprache || "de").slice(0, 2).toLowerCase();
  const rang = (v: SpeechSynthesisVoice) => (/natural|neural/i.test(v.name) ? 0 : /online/i.test(v.name) ? 1 : !v.localService ? 2 : 3);
  return window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith(code)).sort((a, b) => rang(a) - rang(b));
}

/** Gibt es auf diesem PC Stimmen, aber keine für die Sprache? Dann lieber schweigen als mit fremder Stimme
 *  vorlesen (Fund 26.11.: Bulgarisch wurde von der deutschen Stimme gelesen). Leere Liste = Stimmen noch nicht geladen. */
export function stimmeFehlt(sprache: string): boolean {
  if (!("speechSynthesis" in window)) return false;
  return window.speechSynthesis.getVoices().length > 0 && stimmenFuer(sprache).length === 0;
}
let fehltMelden: ((sprache: string) => void) | null = null;
/** Wird aufgerufen, wenn für eine Sprache keine Stimme installiert ist (Hinweis in der App) */
export function beiFehlenderStimme(f: (sprache: string) => void): void {
  fehltMelden = f;
}

/** Eigene (geklonte) Stimme aus der App (stimme.rs): erzeugt den Ton auf dem PC; null = Systemstimmen */
export type EigeneStimme = {
  sprache: string;
  /** dieselbe Stimme wie die fertigen Aufnahmen (KI-Stimme): Beides darf sich in einem Funkspruch abwechseln */
  wieAufnahmen?: boolean;
  erzeugen: (text: string) => Promise<Ton>;
  /** laufende Erzeugung in der App abbrechen (veralteter Spruch) */
  abbrechen?: () => void;
};
let eigene: EigeneStimme | null = null;
// Kurze Sätze der eigenen Stimme bleiben fertig erzeugt im Speicher („Moment, ich schau nach.“) – kommen dann sofort
const tonSpeicher = new Map<string, Promise<Ton>>();
const SPEICHER_MAX = 60;
const SPEICHER_LAENGE = 90;
export function eigeneStimmeSetzen(s: EigeneStimme | null): void {
  eigene = s;
  tonSpeicher.clear();
}

/** Windows-Stimme als Ton aus der App (systemstimme.rs, Wunsch 28.11.): dann spielt der Renningenieur über WebAudio –
 *  durch den echten Funk-Filter, und der Spotter kann dazwischenrufen, während er leiser weiterspricht.
 *  null = nur die Sprachausgabe des Browsers (z. B. Vorschau im Browser). */
export type SystemTon = (text: string, stimme: { name: string; lang: string }, tempo: number, hoehe: number) => Promise<ArrayBuffer>;
let systemTon: SystemTon | null = null;
export function systemTonSetzen(f: SystemTon | null): void {
  systemTon = f;
}

/** Fertig aufgenommene Ansagen (aufnahmen.ts): kommen sofort und haben Vorrang. null = keine für die gewählte Stimme */
let aufnahmen: Aufnahmen | null = null;
export function aufnahmenSetzen(a: Aufnahmen | null): void {
  aufnahmen = a;
}

/** Besteht der ganze Spruch aus Aufnahmen der gewählten Stimme? Dann kommt er sofort, kostet nichts und klingt am besten */
export function ganzAufgenommen(text: string, sprache: string): boolean {
  const da = aufnahmen;
  return Boolean(da && da.sprache === sprache && spruchPlanen(saetze(text), da.hat)?.every((p) => p.aufnahmen));
}

/** Mengen kurz wie am Funk: „31,5 Liter“ → „31 Liter“ (Sprit nie aufgerundet), „2,41 Liter“ → „2,4 Liter“, „27,8 °C“ → „28 °C“.
 *  An langen Zahlwörtern mit „Komma“ verschluckte sich das kleine Modell (Messung 24.12.: „einunddreißig Komfün Liter“). */
const mengenKurz = (satz: string) => satz
  .replace(/(?<![\d.,:])(\d{2,3}),(\d+)(?=\s*(Liter|l|Grad|°C|km\/h|Prozent|%)(?![\p{L}\d]))/gu, (_, a: string, b: string, einheit: string) => (/^l/i.test(einheit) ? a : String(Math.round(Number(`${a}.${b}`)))))
  .replace(/(?<![\d.,:])(\d,\d)\d+(?=\s*(?:Liter|l)(?![\p{L}\d]))/gu, "$1");

/** Text für die eigene Stimme: wie zum Vorlesen aufbereitet, Zahlen in Worten (die Stimme liest keine Ziffern).
 *  Doppelpunkte werden zu Kommas: Dort erfand das kleine Modell in 3 von 3 Versuchen ein Wort dazu (Messung 24.12.). */
export const fuerEigene = (satz: string, sprache: string) => zahlenAusschreiben(zumSprechen((sprache === "de" ? mengenKurz(satz) : satz).replace(/\s*\(([^()]*)\)/g, ", $1,").replace(/,\s*(?=[,.:;!?]|$)/g, ""), sprache)).replace(/:(?=\s)/g, ",");

function eigenerTon(stimme: EigeneStimme, text: string): Promise<Ton> {
  const da = tonSpeicher.get(text);
  if (da) {
    tonSpeicher.delete(text);
    tonSpeicher.set(text, da); // zuletzt benutzt nach hinten
    return da;
  }
  const p = stimme.erzeugen(text).then((t) => ({ rate: t.rate, ton: pausenKuerzen(putzen(t.ton, t.rate), t.rate) })); // Ränder und Lautstärke wie bei den Aufnahmen
  if (text.length <= SPEICHER_LAENGE) {
    tonSpeicher.set(text, p);
    p.catch(() => tonSpeicher.delete(text));
    while (tonSpeicher.size > SPEICHER_MAX) tonSpeicher.delete(tonSpeicher.keys().next().value as string);
  }
  return p;
}

/** Kurze Sätze vorab mit der eigenen Stimme erzeugen (im Leerlauf, einer nach dem anderen) */
export async function vorwaermen(saetzeListe: string[]): Promise<void> {
  for (const s of saetzeListe) {
    const stimme = eigene;
    if (!stimme) return;
    while (aktuell) await new Promise((ok) => window.setTimeout(ok, 500)); // Funk hat Vorrang
    await eigenerTon(stimme, fuerEigene(s, stimme.sprache)).catch(() => undefined);
  }
}

/** Text in Sätze teilen – so beginnt der Funk mit dem ersten Satz, während die nächsten noch entstehen.
 *  „23. Runde“ wird nicht geteilt (Punkt nach einer Zahl), sehr lange Sätze an Komma oder Gedankenstrich. */
export function saetze(text: string): string[] {
  const teile = text.replace(/\s+/g, " ").trim().split(/(?<=[^\d\s][.!?…])\s+(?=\S)/u);
  const ergebnis: string[] = [];
  for (let s of teile) {
    while (s.length > 160) {
      const mitte = s.length / 2;
      const stellen = [...s.matchAll(/, | – | - /g)].map((m) => m.index! + 1).filter((i) => i > 30 && i < s.length - 30);
      if (!stellen.length) break;
      const i = stellen.reduce((b, x) => (Math.abs(x - mitte) < Math.abs(b - mitte) ? x : b));
      ergebnis.push(s.slice(0, i).trim());
      s = s.slice(i).replace(/^[–-]\s*/, "").trim();
    }
    if (s) ergebnis.push(s);
  }
  return ergebnis;
}

/** Für die eigene Stimme: Sätze unter 30 Zeichen an den nächsten hängen (fertige kurze Sätze aus dem Speicher bleiben einzeln) */
export function stueckeFuerEigene(liste: string[], fertig: (s: string) => boolean = () => false): string[] {
  const ergebnis: string[] = [];
  let offen = "";
  for (const s of liste) {
    offen = offen ? `${offen} ${s}` : s;
    if (offen.length >= 30 || fertig(offen)) {
      ergebnis.push(offen);
      offen = "";
    }
  }
  if (offen) {
    if (ergebnis.length && !fertig(offen)) ergebnis[ergebnis.length - 1] += ` ${offen}`;
    else ergebnis.push(offen);
  }
  return ergebnis;
}

// ---------------------------------------------------------------- Warteschlange (Fund 26.11.: Sprüche schnitten sich ab)
// Sprüche laufen nacheinander. Wartet mehr als MAX_WARTEND, fällt der älteste wartende weg (veraltete Rundenmeldung).
// Nur funkStoppen() und Sprüche mit „sofort“ (Probe-Knöpfe) brechen den laufenden ab. Der Spotter ruft dazwischen:
// Der Renningenieur spricht währenddessen leiser im Hintergrund weiter (eigene Stimme und Windows-Stimme als Ton);
// nur wenn es die Stimme nicht als Ton gibt, bricht der Satz ab und es geht mit dem nächsten weiter.
/** im Gespräch erlaubt = Antwort auf eine eigene Frage */
export type SprechOptionen = { sprache?: string; stimmlage?: Stimmlage; sofort?: boolean; imGespraech?: boolean };
/** Telefonat (Wunsch 30.12.: „dann schaltet er sich automatisch ab“): Der Renningenieur schweigt, auch Bremspunkt-Töne; der Spotter
 *  nur auf Wunsch weiter. Eigene Fragen beantwortet er trotzdem. */
let gespraech: { spotter: boolean } | null = null;
export function gespraechSetzen(an: { spotter: boolean } | null): void {
  gespraech = an;
  if (an) funkStoppen();
}
type Auftrag = { saetze: string[]; sprache: string; e: FunkEinstellungen; opt: SprechOptionen; index: number; abgebrochen: boolean; fertig: () => void };
const MAX_WARTEND = 3;
const warteschlange: Auftrag[] = [];
let aktuell: Auftrag | null = null;
let aktiveQuelle: AudioBufferSourceNode | null = null;
let ingenieurPegel: GainNode | null = null;
let spotterAktiv = false;
let spotterEnde: Promise<void> = Promise.resolve();

/** Mitlesen (anzeigen.ts, „Funk zum Mitlesen“): meldet jeden Spruch in dem Moment, in dem er beginnt */
let mitleser: ((text: string) => void) | null = null;
export const beiSpruch = (f: (text: string) => void): void => { mitleser = f; };

/** Läuft gerade ein Spruch oder wartet einer? */
export const funkBeschaeftigt = () => Boolean(aktuell) || warteschlange.length > 0;

export function funkStoppen(): void {
  for (const w of warteschlange.splice(0)) {
    w.abgebrochen = true;
    w.fertig();
  }
  if (aktuell) aktuell.abgebrochen = true;
  eigene?.abbrechen?.();
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  aktiveQuelle?.stop();
  aktiveQuelle = null;
  aktiveAufnahme?.stop();
  aktiveAufnahme = null;
}

/** Spruch vorlesen – mit Funk-Klang, wenn eingeschaltet. Läuft schon einer, kommt dieser danach dran. */
export function sprechen(text: string, e: FunkEinstellungen, opt: SprechOptionen = {}): Promise<void> {
  const roh = amSatzende(text.replace(/\s+/g, " "), 2400);
  if (!roh || !("speechSynthesis" in window) || (gespraech && !opt.imGespraech && !opt.sofort)) return Promise.resolve();
  // „Automatisch“: Stimme in der Sprache der Antwort (sonst Deutsch)
  const sprache = opt.sprache === "auto" ? (spracheVonText(roh) ?? "de") : opt.sprache || "de";
  if (opt.sofort) funkStoppen();
  return new Promise((fertig) => {
    warteschlange.push({ saetze: saetze(roh), sprache, e, opt, index: 0, abgebrochen: false, fertig });
    while (warteschlange.length > MAX_WARTEND) {
      // der älteste wartende fällt weg – aber nie einer, der ausdrücklich sofort kommen soll (Probe-Knöpfe)
      const i = warteschlange.findIndex((w) => !w.opt.sofort);
      const alt = warteschlange.splice(Math.max(0, i), 1)[0];
      alt.abgebrochen = true;
      alt.fertig();
    }
    if (!aktuell) void naechster();
  });
}

async function naechster(): Promise<void> {
  const a = warteschlange.shift();
  aktuell = a ?? null;
  if (!a) return;
  mitleser?.(a.saetze.join(" "));
  try {
    await auftragSprechen(a);
  } catch { /* nächster Spruch trotzdem */ }
  a.fertig();
  void naechster();
}

const warten = (ms: number) => new Promise<void>((ok) => window.setTimeout(ok, ms));

async function auftragSprechen(a: Auftrag): Promise<void> {
  // Klick und Rauschen erst, wenn der erste Ton bereit ist (sonst rauscht es während der Erzeugung)
  let bettAus: (() => void) | null = null;
  const beginnen = async () => {
    if (bettAus || a.e.klang === "natuerlich" || a.abgebrochen) return;
    const c = audio();
    funkKlick(c, c.destination, c.currentTime + 0.01, klickPegel(a.e));
    bettAus = a.e.klang === "funk" ? rauschBett(c, a.e.lautstaerke) : () => undefined;
    await warten(a.e.klang === "funk" ? 160 : 90);
  };
  try {
    if (await aufnahmenSprechen(a, beginnen)) return;
    const stimme = eigene;
    if (stimme && stimme.sprache === a.sprache) {
      try {
        await eigeneSprechen(a, stimme, beginnen);
        return;
      } catch {
        if (a.abgebrochen) return; // sonst: Rest mit der Systemstimme
      }
    }
    await systemSprechen(a, beginnen);
  } finally {
    if (bettAus) {
      (bettAus as () => void)();
      if (!a.abgebrochen) { const c = audio(); funkKlick(c, c.destination, c.currentTime + 0.02, klickPegel(a.e), a.e.klang === "funk" ? 0.16 : 0.08); }
    }
  }
}

/** Funkspruch aus fertigen Aufnahmen; false = nicht möglich, dann (oder für die restlichen Sätze) die bisherige Stimme.
 *  Sätze, die es nicht als Aufnahme gibt (Fahrername, freie Antwort), spricht das kleine Modell mit derselben Stimme – es
 *  rechnet schon, während die Aufnahme davor läuft. Früher sprach es dann den ganzen Spruch (Fund 24.12.: Weil „Du liegst
 *  auf Platz 3“ fehlte, war selbst die Hörprobe nicht die Stimme aus der Werkstatt). Mit der Windows-Stimme wird nie gemischt. */
async function aufnahmenSprechen(a: Auftrag, beginnen: () => Promise<void>): Promise<boolean> {
  const quelle = aufnahmen;
  if (!quelle || quelle.sprache !== a.sprache) return false;
  const stimme = eigene?.wieAufnahmen && eigene.sprache === a.sprache ? eigene : null;
  const plan = spruchPlanen(a.saetze, quelle.hat, stueckeFuerEigene);
  if (!plan || (!stimme && plan.some((p) => !p.aufnahmen))) return false;
  let folge: Promise<unknown> = Promise.resolve();
  const toene = plan.map(({ satz, aufnahmen: teile }) => {
    let t: Promise<Ton[]>;
    if (teile) t = Promise.all(teile.map(quelle.laden));
    else {
      t = folge.then(() => (a.abgebrochen ? Promise.reject(new Error("abgebrochen")) : eigenerTon(stimme!, fuerEigene(satz, a.sprache)))).then((ton) => [ton]);
      folge = t.catch(() => undefined);
    }
    t.catch(() => undefined); // abgebrochene Sätze sind kein Fehler
    return t;
  });
  for (const [i, laden] of toene.entries()) {
    let teile: Ton[];
    try {
      teile = await laden;
    } catch {
      if (a.abgebrochen) return true;
      // Eine Datei fehlt oder das Modell blieb stumm: Den Rest spricht die bisherige Stimme – gesagt wird jeder Satz nur einmal
      [a.saetze, a.index] = [plan.slice(i).map((p) => p.satz), 0];
      return false;
    }
    for (const [j, ton] of teile.entries()) {
      if (a.abgebrochen) return true;
      await beginnen();
      await tonAbspielen(ton.rate, ton.ton, a.e, i && !j ? SATZPAUSE : 0);
    }
    if (a.abgebrochen) return true;
  }
  return true;
}

/** Eigene Stimme: Die Sätze entstehen nacheinander und der Wiedergabe voraus – der erste spricht, sobald er fertig ist */
async function eigeneSprechen(a: Auftrag, stimme: EigeneStimme, beginnen: () => Promise<void>): Promise<void> {
  // Jeder Satz kostet rund 1 s Anlauf (Messung 27.11.): sehr kurze Sätze („Funkcheck.“) mit dem nächsten zusammenlegen,
  // sonst entsteht nach einem einzelnen Wort eine lange Pause
  if (a.index === 0) a.saetze = stueckeFuerEigene(a.saetze, (s) => tonSpeicher.has(fuerEigene(s, a.sprache)));
  const texte = a.saetze.map((s) => fuerEigene(s, a.sprache));
  const toene: Promise<Ton>[] = [];
  let kette: Promise<unknown> = Promise.resolve();
  for (let i = a.index; i < texte.length; i++) {
    const p = kette.then(() => (a.abgebrochen ? Promise.reject(new Error("abgebrochen")) : eigenerTon(stimme, texte[i])));
    p.catch(() => undefined); // abgebrochene Sätze sind kein Fehler
    toene[i] = p;
    kette = p.catch(() => undefined);
  }
  for (let i = a.index; i < texte.length; i++) {
    const { rate, ton } = await toene[i];
    if (a.abgebrochen) return;
    await beginnen();
    await tonAbspielen(rate, ton, a.e, a.index ? SATZPAUSE : 0);
    if (a.abgebrochen) return;
    a.index = i + 1;
  }
}

/** Kurz absetzen zwischen zwei Sätzen (Sekunden, dazu kommen Vor- und Nachlauf aus aufnahmen.ts: zusammen knapp 0,4 s) */
const SATZPAUSE = 0.16;
/** Aufnahme oder Ton der eigenen Stimme abspielen; während der Spotter spricht, leiser */
function tonAbspielen(rate: number, ton: Float32Array, e: FunkEinstellungen, pause = 0): Promise<void> {
  if (!ton.length) return Promise.resolve();
  const c = audio();
  const puffer = c.createBuffer(1, ton.length, rate);
  puffer.copyToChannel(ton as Float32Array<ArrayBuffer>, 0);
  return pufferAbspielen(puffer, e, pause);
}

/** Pegel des Renningenieurs, während der Spotter spricht (Wunsch 28.11.: im Hintergrund noch hörbar) */
const IM_HINTERGRUND = 0.65; // Wunsch 28./29.11.: 30 % und 50 % waren zu leise

function pufferAbspielen(puffer: AudioBuffer, e: FunkEinstellungen, pause = 0): Promise<void> {
  const c = audio();
  const ausgang = new GainNode(c, { gain: Math.max(0, Math.min(1, e.lautstaerke)) });
  ausgang.connect(c.destination);
  const pegel = new GainNode(c, { gain: spotterAktiv ? IM_HINTERGRUND : 1 });
  pegel.connect(ausgang);
  ingenieurPegel = pegel;
  const quelle = new AudioBufferSourceNode(c, { buffer: puffer });
  quelle.connect(kette(c, pegel, e.klang));
  aktiveQuelle = quelle;
  return new Promise((fertig) => {
    const ende = () => {
      window.clearTimeout(notaus);
      if (aktiveQuelle === quelle) aktiveQuelle = null;
      fertig();
    };
    const notaus = window.setTimeout(() => { try { quelle.stop(); } catch { /* lief nie */ } ende(); }, (puffer.duration + pause) * 1000 + NOTAUS_MS);
    quelle.onended = ende;
    quelle.start(pause ? c.currentTime + pause : 0);
  });
}
/** Notausgang (Fund 31.12.): Kommt vom Ton oder von der Sprachausgabe nie „fertig“ (Tonausgabe weg, Stimme hängt), wartete die
 *  Reihe für immer – der Renningenieur blieb bis zum Neustart stumm. So lange nach dem erwarteten Ende geht es trotzdem weiter */
const NOTAUS_MS = 4000;
/** spricht gerade – festgehalten, sonst räumt der Browser den Satz mitunter weg, bevor er „fertig“ meldet */
const gesprochen = new Set<SpeechSynthesisUtterance>();

/** Systemstimme: Satz für Satz. In der App als Ton (Spotter ruft dazwischen, der Renningenieur wird nur leiser);
 *  sonst über die Sprachausgabe des Browsers – dort bricht der Spotter den Satz ab und es geht mit dem nächsten weiter. */
async function systemSprechen(a: Auftrag, beginnen: () => Promise<void>): Promise<void> {
  if (stimmeFehlt(a.sprache)) {
    fehltMelden?.(a.sprache);
    return;
  }
  const alle = stimmenFuer(a.sprache);
  const gewaehlt = (a.opt.sprache === "auto" ? undefined : alle.find((v) => v.voiceURI === a.e.stimme)) || alle[0];
  const [tempo, hoehe] = { ruhig: [1.0, 1], energisch: [1.1, 1.08], tief: [0.96, 0.78], hell: [1.03, 1.25] }[a.opt.stimmlage || "ruhig"];
  const erzeuger = systemTon;
  if (erzeuger && gewaehlt && gewaehlt.localService) {
    try {
      await systemTonSprechen(a, erzeuger, { name: gewaehlt.name, lang: gewaehlt.lang }, tempo, hoehe, beginnen);
      return;
    } catch {
      if (a.abgebrochen) return; // sonst: Rest über die Sprachausgabe des Browsers
    }
  }
  await beginnen();
  while (a.index < a.saetze.length && !a.abgebrochen) {
    while (spotterAktiv) await spotterEnde;
    if (a.abgebrochen) return;
    const u = new SpeechSynthesisUtterance(zumSprechen(a.saetze[a.index], a.sprache));
    if (gewaehlt) u.voice = gewaehlt;
    u.lang = gewaehlt?.lang || LAENDERCODE[a.sprache] || "de-DE";
    u.rate = tempo;
    u.pitch = hoehe;
    u.volume = Math.max(0, Math.min(1, a.e.lautstaerke));
    const unterbrochen = await new Promise<boolean>((ok) => {
      const ende = (x: boolean) => { window.clearTimeout(notaus); gesprochen.delete(u); ok(x); };
      // gut doppelt so lange, wie der Satz höchstens dauert
      const notaus = window.setTimeout(() => { ende(false); window.speechSynthesis.cancel(); }, NOTAUS_MS + u.text.length * 160);
      gesprochen.add(u);
      u.onend = () => ende(false);
      u.onerror = (ev) => ende(ev.error === "interrupted" || ev.error === "canceled");
      window.speechSynthesis.speak(u);
    });
    if (a.abgebrochen) return;
    // Spotter war dazwischen: NICHT wiederholen (Fund 27.11.: das Wiederholen nervt im Rennen) – weiter mit dem nächsten Satz
    if (unterbrochen) while (spotterAktiv) await spotterEnde;
    a.index++;
  }
}

/** Windows-Stimme als Ton: der nächste Satz entsteht, während der aktuelle läuft (Windows braucht ~0,1 s je Satz) */
async function systemTonSprechen(a: Auftrag, erzeuger: SystemTon, stimme: { name: string; lang: string }, tempo: number, hoehe: number,
  beginnen: () => Promise<void>): Promise<void> {
  const c = audio();
  const puffer: Promise<AudioBuffer>[] = [];
  let kette: Promise<unknown> = Promise.resolve();
  for (let i = a.index; i < a.saetze.length; i++) {
    const text = zumSprechen(a.saetze[i], a.sprache);
    const p = kette.then(() => (a.abgebrochen ? Promise.reject(new Error("abgebrochen")) : erzeuger(text, stimme, tempo, hoehe)))
      .then((wav) => c.decodeAudioData(wav));
    p.catch(() => undefined);
    puffer[i] = p;
    kette = p.catch(() => undefined);
  }
  for (let i = a.index; i < a.saetze.length; i++) {
    const ton = await puffer[i]; // Fehler: weiter über die Browser-Stimme ab diesem Satz
    if (a.abgebrochen) return;
    await beginnen();
    await pufferAbspielen(ton, a.e);
    if (a.abgebrochen) return;
    a.index = i + 1;
  }
}

/** Spotter-Ansage: sofort, kurz, hat Vorrang (Sicherheit). Eigene, zweite Stimme, damit man Spotter und
 *  Renningenieur auseinanderhält. Spricht der Renningenieur als Ton (App), läuft er leiser im Hintergrund weiter;
 *  nur die Browser-Stimme muss abbrechen (sie kann nicht zwei Sätze gleichzeitig). */
export function spotterSprechen(text: string, e: FunkEinstellungen, sprache: string): void {
  if (!e.spotter || !text || !("speechSynthesis" in window) || (gespraech && !gespraech.spotter)) return;
  const code = sprache === "auto" ? "de" : sprache; // Spotter-Sätze kommen aus festen Vorlagen
  if (stimmeFehlt(code)) return; // keine fremde Stimme; der Hinweis kommt beim Funk
  const u = new SpeechSynthesisUtterance(text);
  const alle = stimmenFuer(code);
  const ingenieur = alle.find((v) => v.voiceURI === e.stimme) || alle[0];
  const andere = alle.find((v) => v !== ingenieur) || ingenieur;
  if (andere) u.voice = andere;
  u.lang = andere?.lang || LAENDERCODE[code] || "de-DE";
  u.rate = 1.25;
  u.volume = Math.max(0, Math.min(1, e.lautstaerke));
  spotterAktiv = true;
  if (window.speechSynthesis.speaking || window.speechSynthesis.pending) window.speechSynthesis.cancel();
  if (ingenieurPegel) ingenieurPegel.gain.setTargetAtTime(IM_HINTERGRUND, audio().currentTime, 0.03);
  spotterEnde = new Promise((ok) => {
    const ende = () => {
      window.clearTimeout(notaus);
      gesprochen.delete(u);
      if (spotterEnde === aktuellesEnde) {
        spotterAktiv = false;
        if (ingenieurPegel) ingenieurPegel.gain.setTargetAtTime(1, audio().currentTime, 0.08);
      }
      ok();
    };
    const notaus = window.setTimeout(ende, NOTAUS_MS + text.length * 100);
    gesprochen.add(u);
    u.onend = ende;
    u.onerror = ende;
  });
  const aktuellesEnde = spotterEnde;
  window.speechSynthesis.speak(u);
}
/** Signalton der Sprechtaste (Wunsch 29.11.): „an“ = Mikrofon hört zu (Taste gedrückt, angetippt oder Signalwort
 *  gehört) – zwei kurze steigende Töne; „aus“ = Frage aufgenommen, wird verstanden – ein tiefer, weicher Ton.
 *  Leise und kurz, damit er im Rennen nicht stört, aber im Kopfhörer klar zu hören ist. */
export function signalton(art: "an" | "aus", e: FunkEinstellungen): void {
  const c = audio();
  const laut = 0.16 * Math.max(0.25, Math.min(1, e.lautstaerke));
  const toene = art === "an" ? [[880, 0], [1320, 0.07]] : [[660, 0]];
  for (const [frequenz, versatz] of toene) {
    const t = c.currentTime + 0.005 + versatz;
    const ton = new OscillatorNode(c, { type: "sine", frequency: frequenz });
    const g = new GainNode(c, { gain: 0 });
    ton.connect(g).connect(c.destination);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(laut, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, t + (art === "an" ? 0.07 : 0.12));
    ton.start(t);
    ton.stop(t + 0.14);
  }
}
/** Neuer Erfolg (Wunsch 23.12.: „kleiner Dopaminschub“): drei helle, weiche Töne nach oben, der letzte klingt aus */
export function erfolgston(e: FunkEinstellungen): void {
  const c = audio();
  const laut = 0.13 * Math.max(0.2, Math.min(1, e.lautstaerke));
  for (const [i, frequenz] of [784, 988, 1319].entries()) {
    const t = c.currentTime + 0.01 + i * 0.09, ende = t + (i === 2 ? 0.7 : 0.22);
    for (const [vielfach, anteil] of [[1, 1], [2, 0.22]] as const) {
      const ton = new OscillatorNode(c, { type: "sine", frequency: frequenz * vielfach });
      const g = new GainNode(c, { gain: 0 });
      ton.connect(g).connect(c.destination);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(laut * anteil, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0006, ende);
      ton.start(t);
      ton.stop(ende + 0.02);
    }
  }
}
/** Kurzer Piepton (Bremspunkt, „Fahr eine Runde mit mir“): direkt, ohne Funk-Filter, auch während jemand spricht */
export function piepen(e: FunkEinstellungen): void {
  if (gespraech) return;
  const c = audio();
  const t = c.currentTime + 0.005;
  const laut = 0.3 * Math.max(0.2, Math.min(1, e.lautstaerke));
  const ton = new OscillatorNode(c, { type: "sine", frequency: 1320 });
  const g = new GainNode(c, { gain: 0 });
  ton.connect(g).connect(c.destination);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(laut, t + 0.006);
  g.gain.setValueAtTime(laut, t + 0.09);
  g.gain.linearRampToValueAtTime(0, t + 0.11);
  ton.start(t);
  ton.stop(t + 0.12);
}

// ---------------------------------------------------------------- Testaufnahme durch den Funk-Filter
let aktiveAufnahme: AudioBufferSourceNode | null = null;
export const AUFNAHME_MAX_BYTES = 20 * 1024 * 1024;

/** Eigene Aufnahme (Datei vom PC) durch den Funk-Filter abspielen. Gibt die Länge in Sekunden zurück. */
export async function aufnahmeAbspielen(datei: File, e: FunkEinstellungen): Promise<number> {
  if (datei.size > AUFNAHME_MAX_BYTES) throw new Error("Die Datei ist zu groß (höchstens 20 MB).");
  if (datei.type && !/^audio\//.test(datei.type) && !/\.(ogg|opus|mp3|m4a|wav|webm)$/i.test(datei.name)) throw new Error("Bitte eine Audiodatei wählen.");
  const c = audio();
  let puffer: AudioBuffer;
  try {
    puffer = await c.decodeAudioData(await datei.arrayBuffer());
  } catch {
    throw new Error("Diese Audiodatei kann ich nicht abspielen.");
  }
  funkStoppen();
  const lautstaerke = Math.max(0, Math.min(1, e.lautstaerke));
  const quelle = new AudioBufferSourceNode(c, { buffer: puffer });
  const ausgang = new GainNode(c, { gain: 0.9 * lautstaerke });
  ausgang.connect(c.destination);
  const start = c.currentTime + 0.18, klang: Klang = e.klang === "leicht" ? "leicht" : "funk", klick = klickPegel({ ...e, lautstaerke }, klang);
  quelle.connect(kette(c, ausgang, klang));
  funkKlick(c, c.destination, c.currentTime + 0.02, klick);
  const aus = klang === "funk" ? rauschBett(c, lautstaerke) : () => undefined;
  quelle.onended = () => { aus(); funkKlick(c, c.destination, c.currentTime + 0.02, klick, 0.16); };
  quelle.start(start);
  aktiveAufnahme = quelle;
  return puffer.duration;
}
