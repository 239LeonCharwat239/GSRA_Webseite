// Klänge der GSRA für Anrufe: Klingeltöne, Freizeichen, verbunden, aufgelegt, Hand heben …
//  * Keine Dateien: Jeder Klang wird beim ersten Gebrauch einmal gerechnet (klaenge-rechnen.ts, im Hintergrund) und dann aus
//    dem Speicher abgespielt. Das kostet nichts, lädt nichts und klingt auf jedem Gerät gleich.
//  * Benutzen die Webseite (src/anruf.ts) und die App. Darum steht hier nichts über Seiten, Einstellungen oder Speicher:
//    Lautstärke, Klingelton und Lautsprecher gibt der Aufrufer mit.
//  * Browser erlauben Ton erst nach dem ersten Klick auf der Seite. Klingeln wartet darauf, kurze Klänge entfallen bis dahin.
import { fuerSchluessel, KLAENGE, KLINGELTOENE, type KlangName, type Klingelton, type Puffer } from "./klaenge-rechnen.ts";
export { KLAENGE, KLINGELTOENE, type KlangName, type Klingelton };

export interface Wahl { /** 0 bis 1, Standard 0,8 */ laut?: number; /** Nummer des Lautsprechers (setSinkId), leer = Standard */ ausgabe?: string }
export interface KlingelWahl extends Wahl { /** Fassung für Gruppenanrufe */ gruppe?: boolean; /** id aus KLINGELTOENE */ melodie?: string }

let werk: AudioContext | null = null, ausgabeJetzt = "";
interface Lauf { quelle: AudioBufferSourceNode; regler: GainNode }
let klingelt: Lauf | null = null, klingelNr = 0, probe: Lauf | null = null, probeNr = 0, tutet: Lauf | null = null, tutNr = 0;

/** Das Tonwerk des Browsers, bereit zum Abspielen – oder null, solange der Browser noch keinen Ton erlaubt */
async function bereit(ausgabe = ""): Promise<AudioContext | null> {
  try {
    werk ??= new AudioContext({ latencyHint: "interactive" });
    const w = werk as AudioContext & { setSinkId?: (id: string) => Promise<void> };
    if (ausgabe !== ausgabeJetzt && w.setSinkId) { ausgabeJetzt = ausgabe; await w.setSinkId(ausgabe).catch(() => { ausgabeJetzt = ""; }); }
    if (w.state !== "running") await Promise.race([w.resume(), new Promise((r) => setTimeout(r, 400))]);
    return (w.state as string) === "running" ? w : null;
  } catch { return null; } // ohne Ton geht es auch
}

// Rechnen im Hintergrund; geht das nicht (gesperrt, alter Browser), dann hier. Nach einer ruhigen halben Minute wird der Speicher frei
let arbeiter: Worker | null = null, arbeiterAus = false, feierabend: ReturnType<typeof setTimeout> | undefined;
const gerechnet = new Map<string, Promise<AudioBuffer>>(), wartet = new Map<string, (p: Puffer) => void>();
function rechnenLassen(schluessel: string): Promise<Puffer> {
  return new Promise((fertig) => {
    if (!arbeiter && !arbeiterAus) {
      try {
        arbeiter = new Worker(new URL("./klaenge-arbeiter.ts", import.meta.url), { type: "module" });
        arbeiter.onmessage = (e: MessageEvent<Puffer & { schluessel: string }>) => {
          wartet.get(e.data.schluessel)?.(e.data);
          wartet.delete(e.data.schluessel);
          clearTimeout(feierabend);
          if (!wartet.size) feierabend = setTimeout(() => { arbeiter?.terminate(); arbeiter = null; }, 30_000);
        };
        arbeiter.onerror = () => { arbeiterAus = true; arbeiter?.terminate(); arbeiter = null; for (const [s, f] of [...wartet]) { wartet.delete(s); f(fuerSchluessel(s)); } };
      } catch { arbeiterAus = true; }
    }
    if (!arbeiter) { fertig(fuerSchluessel(schluessel)); return; }
    clearTimeout(feierabend);
    wartet.set(schluessel, fertig);
    arbeiter.postMessage(schluessel);
  });
}
function puffer(schluessel: string): Promise<AudioBuffer> {
  let b = gerechnet.get(schluessel);
  if (!b) {
    b = rechnenLassen(schluessel).then((p) => {
      const a = new AudioBuffer({ numberOfChannels: 2, length: p.links.length, sampleRate: p.rate });
      a.getChannelData(0).set(p.links);
      a.getChannelData(1).set(p.rechts);
      return a;
    });
    gerechnet.set(schluessel, b);
  }
  return b;
}

/** Regler 0 bis 1 so, dass halber Weg auch halb so laut klingt; 0,8 ist die gemessene Lautheit */
const staerke = (laut = 0.8) => Math.min(1.25, (Math.max(0, Math.min(1, laut)) / 0.8) ** 1.7);
function starten(w: AudioContext, b: AudioBuffer, laut: number, endlos = false, anstieg = 0): Lauf {
  const quelle = w.createBufferSource(), regler = w.createGain(), t = w.currentTime + 0.01;
  quelle.buffer = b;
  if (endlos) { quelle.loop = true; quelle.loopStart = b.duration / 2; quelle.loopEnd = b.duration; }
  regler.gain.setValueAtTime(anstieg ? laut * 0.45 : laut, t);
  if (anstieg) regler.gain.linearRampToValueAtTime(laut, t + anstieg);
  quelle.connect(regler).connect(w.destination);
  quelle.start(t);
  return { quelle, regler };
}
function ausblenden(l: Lauf | null, sekunden = 0.12): void {
  if (!l || !werk) return;
  const t = werk.currentTime;
  l.regler.gain.cancelScheduledValues(t);
  l.regler.gain.setTargetAtTime(0, t, sekunden / 4);
  try { l.quelle.stop(t + sekunden * 2); } catch { /* schon zu Ende */ }
}
const melodieVon = (id?: string) => (KLINGELTOENE.some((k) => k.id === id) ? id! : KLINGELTOENE[0].id);

/** Einen kurzen Klang abspielen. Kommt er mehr als eine Sekunde zu spät (Rechner beschäftigt), entfällt er */
export function klang(name: KlangName, o: Wahl = {}): void {
  if (!staerke(o.laut) || !KLAENGE.includes(name)) return;
  const start = performance.now();
  void bereit(o.ausgabe).then(async (w) => { if (!w) return; const b = await puffer(name); if (name === "test" || performance.now() - start < 1000) starten(w, b, staerke(o.laut)); });
}
/** Klingeln, bis klingelnStoppen() kommt: beginnt leiser und wird in vier Sekunden voll. Läuft auch im Hintergrund gleichmäßig */
export function klingelnStarten(o: KlingelWahl = {}): void {
  klingelnStoppen();
  const nr = ++klingelNr, schluessel = `ruf/${melodieVon(o.melodie)}/${o.gruppe ? 1 : 0}`;
  if (!staerke(o.laut)) return;
  const versuchen = () => void bereit(o.ausgabe).then(async (w) => {
    if (nr !== klingelNr) return;
    if (!w) { // Der Browser erlaubt Ton erst nach einem Klick: dann sofort
      const los = () => { removeEventListener("pointerdown", los, true); removeEventListener("keydown", los, true); if (nr === klingelNr) versuchen(); };
      addEventListener("pointerdown", los, true);
      addEventListener("keydown", los, true);
      return;
    }
    const b = await puffer(schluessel);
    if (nr === klingelNr) klingelt = starten(w, b, staerke(o.laut), true, 4);
  });
  versuchen();
}
export function klingelnStoppen(): void { klingelNr++; ausblenden(klingelt); klingelt = null; }
/** Freizeichen für den, der anruft, bis freizeichenStoppen() kommt */
export function freizeichenStarten(o: Wahl = {}): void {
  freizeichenStoppen();
  const nr = ++tutNr;
  if (!staerke(o.laut)) return;
  void bereit(o.ausgabe).then(async (w) => { if (!w) return; const b = await puffer("endlos/frei"); if (nr === tutNr) tutet = starten(w, b, staerke(o.laut), true); });
}
export function freizeichenStoppen(): void { tutNr++; ausblenden(tutet, 0.3); tutet = null; }
/** Klingelton einmal anhören; ein neuer Aufruf löst den vorigen ab. „danach“ kommt am Ende oder beim Abbrechen */
export function vorhoeren(o: KlingelWahl = {}, danach?: () => void): void {
  vorhoerenStoppen();
  const nr = ++probeNr;
  void bereit(o.ausgabe).then(async (w) => {
    const b = w && (await puffer(`probe/${melodieVon(o.melodie)}/${o.gruppe ? 1 : 0}`));
    if (!w || !b || nr !== probeNr) { danach?.(); return; }
    probe = starten(w, b, staerke(o.laut));
    probe.quelle.onended = () => danach?.();
  });
}
export function vorhoerenStoppen(): void { probeNr++; ausblenden(probe); probe = null; }
/** Schon in Ruhe rechnen, damit beim ersten Gebrauch nichts wartet: die kurzen Klänge, auf Wunsch auch einen Klingelton */
export function klaengeVorbereiten(o: { kurze?: boolean; /** nur diese */ nur?: readonly KlangName[]; melodie?: string; gruppe?: boolean } = {}): void {
  if (o.nur) { for (const n of o.nur) void puffer(n); return; }
  if (o.melodie !== undefined) void puffer(`ruf/${melodieVon(o.melodie)}/${o.gruppe ? 1 : 0}`);
  if (o.kurze !== false) for (const n of KLAENGE) if (!["test", "frei", "erfolg", "funk-an", "funk-aus"].includes(n)) void puffer(n);
}
/** Nur für Prüfungen: Was läuft gerade? */
export const _laeuft = () => ({ klingelt: Boolean(klingelt), tutet: Boolean(tutet), probe: Boolean(probe), zustand: werk?.state ?? "aus", gerechnet: [...gerechnet.keys()], arbeiter: !arbeiterAus });
