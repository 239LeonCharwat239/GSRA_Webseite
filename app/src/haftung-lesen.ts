// Haftung in einfachen Worten (Wunsch 29.12.: „auch für Anfänger direkt klar“). Reine Rechnung ohne Oberfläche: Aus den Zahlen von
// haftung.ts werden eine Überschrift, eine Wertung je Abschnitt und Tipps mit Titel. Gezeichnet wird in haftung-ansicht.ts.
import { kurveText, type Kurve } from "./analyse.ts";
import { HF, HN, imDiagramm, phasenSatz, type Grenze, type HaftungsBild, type Kraefte, type Phase, type PhasenWert, type RatArt } from "./haftung.ts";

/** gut = wie die Referenz, etwas = kleine Reserve, mehr = hier ist deutlich mehr drin */
export type Wertung = "gut" | "etwas" | "mehr";
export type Urteil = { art: Wertung; text: string };
/** ab hier ist es eine kleine Reserve, ab hier lohnt es sich (derselbe Wert wie bei den Sätzen in haftung.ts) */
const KLEIN = 0.03, DEUTLICH = 0.07;

export function urteil(ref: number, du: number): Urteil {
  const d = du - ref;
  return d <= -DEUTLICH ? { art: "mehr", text: "mehr drin" } : d <= -KLEIN ? { art: "etwas", text: "etwas Luft" } : { art: "gut", text: "passt" };
}
/** Urteil für eine Kurve: Weniger Kraft ist nicht immer schlecht – wer genauso schnell ist, fährt nur den weiteren Bogen */
export function phasenUrteil(w: PhasenWert, gleich: boolean): Urteil {
  const satz = phasenSatz(w, gleich), u = urteil(w.ref.anteil, w.du.anteil);
  if (satz?.art === "eng") return { art: "mehr", text: "Bogen zu eng" };
  return u.art === "mehr" && !satz ? { art: "gut", text: "weiter Bogen" } : u;
}

/** Was in diesem Abschnitt mit den Reifen passiert – ein Satz zum Verstehen */
export const PHASE_ERKLAERT: Record<Phase, string> = {
  bremsen: "Die ganze Kraft der Reifen geht ins Langsamerwerden.",
  einlenken: "Die Reifen bremsen noch und lenken schon.",
  mitte: "Die ganze Kraft hält dich auf dem Bogen.",
  ausgang: "Die Reifen lenken noch und beschleunigen schon.",
};
const WO: Record<Phase, string> = { bremsen: "beim Bremsen", einlenken: "beim Einlenken", mitte: "in der Kurvenmitte", ausgang: "am Kurvenausgang" };
const p = (x: number) => `${Math.round(x * 100)} %`;

export type Ueberschrift = { titel: string; text: string; art: Wertung };
export function titelRunde(b: HaftungsBild): Ueberschrift {
  const schlechteste = [...b.phasen].sort((x, y) => x.du - x.ref - (y.du - y.ref))[0], zuerst = b.reserve[0];
  if (schlechteste.du - schlechteste.ref <= -DEUTLICH) {
    return { art: "mehr", titel: `Den meisten Halt verschenkst du ${WO[schlechteste.phase]}.`, text: `Dort nutzt du im Schnitt ${p(schlechteste.du)} von dem, was die Reifen hergeben. Die Referenz nutzt ${p(schlechteste.ref)}.` };
  }
  if (zuerst) return { art: "etwas", titel: `Im Schnitt passt es. Mehr drin ist in ${kurveText(zuerst.kurve)}.`, text: `Dort nutzt du ${WO[zuerst.phase]} ${p(zuerst.du)} von dem, was die Reifen hergeben. Die Referenz nutzt ${p(zuerst.ref)}.` };
  return { art: "gut", titel: "Du holst aus den Reifen so viel heraus wie die Referenz.", text: "Zeit findest du jetzt eher über den Bremspunkt und die Linie als über mehr Tempo in der Kurve." };
}
export function titelKurve(werte: readonly PhasenWert[], gleich: boolean): Ueberschrift {
  if (!werte.length) return { art: "gut", titel: "Hier wirken kaum Kräfte.", text: "Diese Kurve geht fast geradeaus. Die Reifen haben überall genug Halt." };
  const saetze = werte.map((w) => ({ w, s: phasenSatz(w, gleich) })), offen = saetze.filter((x) => x.s?.art === "reserve").sort((x, y) => x.w.du.anteil - x.w.ref.anteil - (y.w.du.anteil - y.w.ref.anteil))[0];
  if (offen) return { art: "mehr", titel: `Hier ist ${WO[offen.w.phase]} noch Halt übrig.`, text: `Du nutzt dort ${p(offen.w.du.anteil)} von dem, was die Reifen hergeben. Die Referenz nutzt ${p(offen.w.ref.anteil)}.` };
  const eng = saetze.find((x) => x.s?.art === "eng");
  if (eng) return { art: "mehr", titel: `Dein Bogen ist ${WO[eng.w.phase]} zu eng.`, text: "Du forderst die Reifen stärker als die Referenz und bist trotzdem langsamer." };
  return { art: "gut", titel: "Hier forderst du die Reifen wie die Referenz.", text: "Ein Zeitunterschied kommt in dieser Kurve eher vom Bremspunkt oder von der Linie." };
}

export type Tipp = { titel: string; text: string; phase: Phase; ref: number; du: number };
const RAT_TITEL: Record<Exclude<RatArt, "tempo">, string> = { fester: "Fester bremsen", mitnehmen: "Bremse mit in die Kurve nehmen", gas: "Früher ans Gas" };
const TEMPO_TITEL: Record<Phase, string> = { bremsen: "Mehr Tempo mitnehmen", einlenken: "Schneller einlenken", mitte: "Mehr Tempo in der Mitte", ausgang: "Mehr Tempo hinaus" };
export const ratTitel = (r: RatArt, phase: Phase) => (r === "tempo" ? TEMPO_TITEL[phase] : RAT_TITEL[r]);
/** So geht es: ausführlicher als der kurze Satz am Funk (ratText in haftung.ts) */
const RAT_WIE: Record<Exclude<RatArt, "tempo">, string> = {
  fester: "Tritt am Anfang kräftiger aufs Pedal und fang dafür etwas später an. Der erste Druck darf der stärkste sein.",
  mitnehmen: "Lass die Bremse beim Einlenken nicht auf einmal los, sondern langsam. So bleibt Gewicht auf den Vorderrädern und sie haben mehr Halt.",
  gas: "Geh früher ans Gas, während du die Lenkung öffnest. Erst sanft, dann immer mehr.",
};
const TEMPO_WIE: Record<Phase, string> = {
  bremsen: "Nimm mehr Tempo mit bis zur Kurve.",
  einlenken: "Lenk mit etwas mehr Tempo ein. Taste dich Runde für Runde in kleinen Schritten heran.",
  mitte: "Das Auto trägt hier mehr Tempo. Taste dich Runde für Runde in kleinen Schritten heran.",
  ausgang: "Öffne die Lenkung früher und lass dich bis an den Rand tragen. So nimmst du mehr Tempo mit hinaus.",
};
export const ratWie = (r: RatArt, phase: Phase) => (r === "tempo" ? TEMPO_WIE[phase] : RAT_WIE[r]);
/** Höchstens drei Tipps zu einer Kurve, der größte Unterschied zuerst */
export function kurvenTipps(werte: readonly PhasenWert[], gleich: boolean): Tipp[] {
  return werte.flatMap((w): Tipp[] => {
    const s = phasenSatz(w, gleich);
    if (!s) return [];
    const zahlen = { phase: w.phase, ref: w.ref.anteil, du: w.du.anteil };
    return [s.rat ? { titel: ratTitel(s.rat, w.phase), text: ratWie(s.rat, w.phase), ...zahlen }
      : { titel: "Weiter ausholen", text: "Fahr weiter außen an und lass dich am Ausgang bis an den Rand tragen. Ein weiter Bogen trägt mehr Tempo.", ...zahlen }];
  }).sort((x, y) => Math.abs(y.du - y.ref) - Math.abs(x.du - x.ref)).slice(0, 3);
}

/** Wie weit die Reifen in jede Richtung gefordert wurden: Halbmesser je Richtung (0 = rechts, gegen den Uhrzeiger). Eine einzelne
 *  Spitze zählt nicht (90 % der Stellen liegen darunter), Richtungen fast ohne Messung ebenso wenig */
export const RICHTUNGEN = 72;
export function huelle(k: Kraefte, g: Grenze, von = 0, bis = HN): number[] {
  const faecher: number[][] = Array.from({ length: RICHTUNGEN }, () => []);
  for (let i = von; i <= bis; i++) {
    const [x, y] = imDiagramm(k, i, g), r = Math.hypot(x, y);
    if (!(r > 0.08)) continue;
    const f = Math.round((Math.atan2(y, x) / (2 * Math.PI)) * RICHTUNGEN);
    for (let n = -1; n <= 1; n++) faecher[(((f + n) % RICHTUNGEN) + RICHTUNGEN) % RICHTUNGEN].push(Math.min(1.1, r));
  }
  let w = faecher.map((l) => (l.length < HF ? 0.05 : l.sort((x, y) => x - y)[Math.floor((l.length - 1) * 0.9)]));
  for (let runde = 0; runde < 2; runde++) w = w.map((x, i) => (w[(i + RICHTUNGEN - 1) % RICHTUNGEN] + 2 * x + w[(i + 1) % RICHTUNGEN]) / 4);
  return w;
}

/** Fährt diese Kurve nach links? (für das Bild: gespiegelt) */
export function linkskurve(k: Kurve, ref: Kraefte): boolean {
  let s = 0;
  for (let i = Math.round(k.start * HF); i <= Math.min(HN, Math.round(k.ende * HF)); i++) if (Number.isFinite(ref.quer[i])) s += ref.quer[i];
  return s < 0;
}

/** Stellen auf dem gemalten Kurvenbild (in % seiner Linie) */
export const BILD: Record<Phase, [von: number, bis: number]> = { bremsen: [6, 27], einlenken: [29, 44], mitte: [46, 58], ausgang: [60, 86] };
/** Rechnet eine Stelle der Runde auf das Kurvenbild um: Die Phasen liegen dort, wo sie auch gemalt sind */
export function bildStelle(werte: readonly PhasenWert[], von: number, bis: number): (i: number) => number {
  const punkte: Array<[number, number]> = [[von, 0]];
  for (const w of werte) punkte.push([w.von, BILD[w.phase][0]], [w.bis, BILD[w.phase][1]]);
  punkte.push([bis, 100]);
  punkte.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  // nie rückwärts, auch wenn sich Phasen an den Rändern überlappen
  for (let n = 1; n < punkte.length; n++) punkte[n][1] = Math.max(punkte[n][1], punkte[n - 1][1]);
  return (i) => {
    for (let n = 1; n < punkte.length; n++) {
      const [a, x] = punkte[n - 1], [b, y] = punkte[n];
      if (i <= b) return b > a ? x + ((y - x) * Math.max(0, i - a)) / (b - a) : y;
    }
    return 100;
  };
}
