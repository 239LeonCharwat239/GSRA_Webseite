// Autos derselben Klasse vergleichen (Wunsch 22.12.: „Ich will einen Porsche mit einem Ferrari vergleichen, unter einer
// Klasse – die App soll erkennen, dass beides GT3 ist, und beide auslesen“).
//
// Im Rennen nennt iRacing die Klasse jedes Autos selbst (CarClassID) – das gilt immer zuerst. Bei gespeicherten Runden
// steht nur der Name des Autos da; der enthält die Klasse („Ferrari 296 GT3“) oder ist eindeutig (P217 = LMP2). Was sich
// nicht sicher zuordnen lässt, bleibt ohne Klasse: Dann behauptet die App auch keine.
import type { Kurve, Spur } from "./analyse.ts";
import { setupVergleich, type Merkmal, type MerkmalId } from "./setup-vergleich.ts";
import { tempoName, tempoWert, wegName, wegWert } from "./einheiten.ts";

const REGELN: Array<[RegExp, string]> = [
  [/porsche.*\bcup\b/i, "Porsche Cup"], // vor GT3: „Porsche 911 GT3 Cup (992)“ ist kein GT3-Auto
  [/\bnascar cup\b/i, "NASCAR Cup"], [/\bnascar xfinity\b/i, "NASCAR Xfinity"], [/\bnascar.*truck\b/i, "NASCAR Truck"],
  [/\bgen ?4\b/i, "NASCAR Gen 4"], [/\bnascar legends\b/i, "NASCAR Legends"], [/\barca\b/i, "ARCA"], [/^(?!.*dirt).*\bstreet stock\b/i, "Street Stock"],
  [/\bgt3\b/i, "GT3"], [/\bgt4\b/i, "GT4"], [/\bgte\b|\b911 rsr\b/i, "GTE"], [/\bgt2\b/i, "GT2"],
  [/\bgtp\b|\blmdh\b|\bm hybrid v8\b|\barx-?06\b|\bporsche 963\b|\b499p\b|\bv-series\.r\b|\bvalkyrie\b/i, "GTP"],
  [/\blmp1\b|\baudi r18\b|\bporsche 919\b/i, "LMP1"], [/\bsupercars?\b/i, "Supercars"],
  [/\blmp2\b|\bp217\b/i, "LMP2"], [/\blmp3\b|\bjs ?p320\b/i, "LMP3"],
  [/\btcr\b|\belantra n tc\b|\bveloster n tc\b/i, "TCR"],
  [/\bfia f4\b|\bformula 4\b/i, "Formel 4"],
];

/** Klasse eines Autos aus seinem Namen (oder dem Klassennamen der Simulation); null = nicht sicher bekannt */
export function klasseVon(auto: string | null | undefined, offiziell?: string | null): string | null {
  for (const t of [offiziell, auto]) if (t) for (const [r, k] of REGELN) if (r.test(t.slice(0, 80))) return k;
  return null;
}

const ZWEI = /^(aston martin|alfa romeo|mercedes-amg|mercedes amg)\b/i;
/** Marke: das erste Wort, bei zweiteiligen Marken beide */
export function marke(auto: string): string {
  const t = auto.trim(), z = ZWEI.exec(t);
  return z ? t.slice(0, z[0].length) : t.split(/\s+/)[0] || t;
}
/** Kurze Namen für zwei Autos: nur die Marke, wenn sie die beiden schon unterscheidet */
export function kurzNamen(a: string, b: string): [string, string] {
  const [x, y] = [marke(a), marke(b)];
  return x.toLowerCase() !== y.toLowerCase() ? [x, y] : [a, b];
}

export type AutoPaar = {
  ref: string; du: string;
  /** gemeinsame Klasse; null = verschieden oder unbekannt */
  klasse: string | null;
  /** true = gleiche Klasse, false = sicher verschieden, null = nicht bekannt */
  gleich: boolean | null;
  titel: string; text: string;
};
/** Zwei verschiedene Autos einordnen; null = dasselbe Auto oder eines unbekannt */
export function autoPaar(ref: string | null | undefined, du: string | null | undefined): AutoPaar | null {
  if (!ref || !du || ref === du) return null;
  const a = klasseVon(ref), b = klasseVon(du), gleich = a && b ? a === b : null;
  const [r, d] = kurzNamen(ref, du);
  return {
    ref, du, klasse: gleich ? a : null, gleich,
    titel: gleich ? `Klassen-Vergleich ${a}: ${r} gegen ${d}` : gleich === false ? `Verschiedene Klassen: ${a} gegen ${b}` : `Zwei verschiedene Autos: ${r} gegen ${d}`,
    text: gleich
      ? "Gleiche Klasse, also ein fairer Vergleich. Jedes Auto hat aber andere Stärken: Bremspunkte und Kurventempo kannst du nicht eins zu eins übernehmen, Linie und Rhythmus schon."
      : gleich === false
        ? "Die Autos sind verschieden schnell gebaut. Die Zeiten sagen darum nichts darüber, wer besser gefahren ist. Linie und Blickpunkte kannst du trotzdem vergleichen."
        : "Ob beide zur selben Klasse gehören, ist nicht bekannt. Ein Teil des Unterschieds kommt vom Auto.",
  };
}

type MitZeit = { zeit: number; gueltig: boolean };
export type AutoZeile<T extends MitZeit> = { auto: string; klasse: string | null; beste: T; runden: number };
/** Welche Autos bist du hier gefahren, und wie schnell? Je Auto die schnellste gültige Runde; die Klasse deines Autos zuerst */
export function autosHier<T extends MitZeit>(runden: T[], autoVon: (r: T) => string | null, meins: string | null): AutoZeile<T>[] {
  const m = new Map<string, AutoZeile<T>>();
  for (const r of runden) {
    const auto = autoVon(r);
    if (!auto || !r.gueltig || !(r.zeit > 0)) continue;
    const z = m.get(auto);
    if (!z) m.set(auto, { auto, klasse: klasseVon(auto), beste: r, runden: 1 });
    else {
      z.runden++;
      if (r.zeit < z.beste.zeit) z.beste = r;
    }
  }
  const k = klasseVon(meins);
  return [...m.values()].sort((a, b) => Number(k != null && b.klasse === k) - Number(k != null && a.klasse === k) || a.beste.zeit - b.beste.zeit);
}

export type AutoBild = { merkmale: Merkmal[]; paare: number };
const mitte = (l: number[]) => { const s = [...l].sort((a, b) => a - b), n = s.length >> 1; return s.length % 2 ? s[n] : (s[n - 1] + s[n]) / 2; };
/** Was macht das Auto, was macht die einzelne Runde? Mittlere Werte aus den schnellsten Runden beider Autos (je bis zu fünf):
 *  Ein einzelner Fehler zählt dann nicht mehr als Eigenschaft des Autos. Alle Runden auf demselben Raster. */
export function autoBild(ref: Spur[], du: Spur[], kurven: Kurve[], laengeM: number): AutoBild {
  const n = Math.min(5, ref.length, du.length);
  const alle = Array.from({ length: n }, (_, i) => setupVergleich(ref[i], du[i], kurven, laengeM).merkmale);
  if (!n) return { merkmale: [], paare: 0 };
  const merkmale = alle[0].flatMap((m) => {
    const l = alle.flatMap((x) => x.filter((y) => y.id === m.id));
    if (l.length < Math.ceil(n / 2)) return [];
    const r = mitte(l.map((x) => x.ref)), d = mitte(l.map((x) => x.du));
    // deutlich nur, wenn die Mehrheit der Paare in dieselbe Richtung deutlich ist
    const richtung = Math.sign(d - r), dafuer = l.filter((x) => x.deutlich && Math.sign(x.diff) === richtung).length;
    return [{ ...m, ref: r, du: d, diff: d - r, deutlich: richtung !== 0 && dafuer > l.length / 2 }];
  });
  return { merkmale, paare: n };
}

const komma = (x: number, n: number) => Math.abs(x).toFixed(n).replace(".", ",");
const VORTEIL: Partial<Record<MerkmalId, (m: Merkmal) => string>> = {
  endtempo: (m) => `${komma(tempoWert(m.du) - tempoWert(m.ref), 0)} ${tempoName()} mehr auf der Geraden`,
  langsam: (m) => `${komma(tempoWert(m.du) - tempoWert(m.ref), 0)} ${tempoName()} schneller in langsamen Kurven`,
  schnell: (m) => `${komma(tempoWert(m.du) - tempoWert(m.ref), 0)} ${tempoName()} schneller in schnellen Kurven`,
  traktion: (m) => `${komma(wegWert(m.du) - wegWert(m.ref), 0)} ${wegName()} früher voll am Gas`,
  bremsen: () => "stärkere Verzögerung beim Bremsen",
};
/** Stärken beider Autos bei dir, nur deutliche Unterschiede – je Auto höchstens ein Satz */
export function autoSaetze(bild: AutoBild, ref: string, du: string): string[] {
  const [r, d] = kurzNamen(ref, du), fuerRef: string[] = [], fuerDu: string[] = [];
  for (const m of bild.merkmale) {
    const satz = VORTEIL[m.id];
    if (!satz || !m.deutlich || m.hoeherBesser == null) continue;
    ((m.diff > 0) === m.hoeherBesser ? fuerDu : fuerRef).push(satz(m));
  }
  const zeile = (name: string, l: string[]) => (l.length ? [`${name}: ${l.join(", ")}.`] : []);
  const s = [...zeile(r, fuerRef), ...zeile(d, fuerDu)];
  return s.length ? s : ["Beide Autos liegen bei dir überall fast gleichauf."];
}
