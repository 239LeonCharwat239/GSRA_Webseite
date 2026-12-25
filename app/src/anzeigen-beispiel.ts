// Beispielwerte für die Anzeigen (anzeigen.ts): damit man in der Vorschau und beim Ausprobieren ohne iRacing sieht, wie alles
// aussieht. Namen ausgedacht, die Runde ist eine gezeichnete Beispielstrecke – in der App steht dabei immer „Beispielwerte“.
import type { Probe } from "./typen.ts";
import type { AnzeigeStand, AutoZeile, BremsVorlage, KartenBild } from "./anzeigen.ts";
import { mengeText, tempText } from "./einheiten.ts";

const LAENGE = 4200, TEMPO = 58, STELLEN = [0.08, 0.24, 0.41, 0.6, 0.77, 0.93];
export const beispielBremse = (): BremsVorlage => ({ stellen: STELLEN, laengeM: LAENGE, quelle: "Beispiel" });
export const beispielKarte = (): KartenBild => {
  const k: KartenBild = { x: [], y: [] };
  for (let i = 0; i < 240; i++) {
    const u = (i / 240) * Math.PI * 2, r = 0.33 + 0.075 * Math.cos(3 * u + 0.6) + 0.05 * Math.sin(5 * u);
    k.x.push(0.5 + r * 1.12 * Math.cos(u));
    k.y.push(0.5 + r * 0.95 * Math.sin(u));
  }
  return k;
};
const stelle = (t: number) => ((t * TEMPO) / LAENGE) % 1;

export function beispielProbe(t: number): Probe {
  const a = stelle(t);
  let m = Infinity; // Meter seit dem letzten Bremspunkt
  for (const s of STELLEN) m = Math.min(m, ((a - s + 1) % 1) * LAENGE);
  const bremst = m < 95, tempo = bremst ? 71 - m * 0.4 : 33 + Math.min(38, (m - 95) * 0.1);
  return {
    tick: Math.round(t * 60), zeit: t, runde: 12, anteil: a, meter: a * LAENGE, tempo, drehzahl: 6200, gang: Math.max(2, Math.min(6, Math.round(tempo / 12))),
    gas: bremst || m < 120 ? 0 : Math.min(1, (m - 120) / 60), bremse: bremst ? Math.max(0, 1 - m / 115) : 0, lenkung: 0, sprit: 38.2, rundenzeit: 41, letzteRunde: 97.4, besteRunde: 97.09,
    aufStrecke: true, inBox: false, richtung: null, seite: 1, absGreift: bremst && m > 12 && m < 40,
  };
}

const AUTOS: ReadonlyArray<{ platz: number; nummer: string; name: string; rating: string; lizenz: string; vor: number; runden?: number; box?: boolean }> = [
  { platz: 1, nummer: "11", name: "Mia Schulz", rating: "4,1k", lizenz: "A 4,62", vor: 14.8 },
  { platz: 2, nummer: "4", name: "Jonas Hartmann", rating: "3,6k", lizenz: "A 3,10", vor: 9.3 },
  { platz: 3, nummer: "27", name: "Lena Weber", rating: "2,9k", lizenz: "A 4,99", vor: 5.1 },
  { platz: 4, nummer: "88", name: "Ben Krüger", rating: "2,8k", lizenz: "B 3,75", vor: 1.6 },
  { platz: 5, nummer: "1", name: "Du", rating: "2,7k", lizenz: "A 2,88", vor: 0 },
  { platz: 6, nummer: "7", name: "Tom Becker", rating: "2,6k", lizenz: "A 3,40", vor: -0.8 },
  { platz: 7, nummer: "52", name: "Emil Vogt", rating: "2,3k", lizenz: "B 4,12", vor: -4.4 },
  { platz: 8, nummer: "19", name: "Paula Sommer", rating: "2,2k", lizenz: "C 3,66", vor: -7.9 },
  { platz: 17, nummer: "60", name: "Nico Brandt", rating: "1,4k", lizenz: "C 2,20", vor: 3.2, runden: -1 },
];
export function beispielStand(t: number): AnzeigeStand {
  const atmen = (i: number) => Math.sin(t / 5 + i * 1.7) * 0.25;
  const zeile = (x: (typeof AUTOS)[number], wert: string): AutoZeile => ({ platz: x.platz, nummer: x.nummer, name: x.name, rating: x.rating, lizenz: x.lizenz, klasse: "", wert, runden: x.runden ?? 0, box: x.box ?? false, ich: x.platz === 5 });
  const sek = (s: number) => `${s < 0 ? "−" : "+"}${Math.abs(s).toFixed(1).replace(".", ",")}`;
  const vor = (x: (typeof AUTOS)[number], i: number) => (x.vor ? x.vor + atmen(i) : 0);
  const wert = 0.24 * Math.sin(t / 2.6) - 0.08, um = AUTOS.map((x, i) => ({ x, d: vor(x, i) })).sort((a, b) => b.d - a.d), k = um.findIndex((q) => q.x.platz === 5);
  const seite = t % 11 < 2.6 ? 2 : t % 11 > 7 && t % 11 < 9 ? 3 : 1, flagge = t % 16 > 12.5;
  return {
    beispiel: true,
    delta: { wert, gegen: "Bestzeit 1:37,089", laufend: "", ziel: `wird 1:${(37.089 + wert).toFixed(1).replace(".", ",")}`, hinweis: "" },
    umfeld: um.slice(Math.max(0, k - 3), k + 4).map(({ x, d }) => zeile(x, x.platz === 5 ? "du" : sek(d))),
    rang: AUTOS.filter((x) => x.platz < 10).map((x, i) => zeile(x, x.platz === 1 ? "Spitze" : sek(AUTOS[0].vor - x.vor + atmen(i) * 0.4))),
    rennen: { platz: "5", von: "von 18", runde: "12/24", rest: "", x: "4/17", xTon: "ruhig", flagge: flagge ? { art: "blau", text: "Blau: Platz machen" } : null },
    sprit: { menge: mengeText(24.6, 1), runden: "8,0 Runden", je: `${mengeText(3.08, 2)} je Runde`, satz: `Box Runde 15 bis 19, ${mengeText(15)} tanken`, ton: "warn" },
    wetter: { strecke: tempText(31), luft: tempText(22), nass: "Trocken", regen: "0 %" },
    seite,
    autos: AUTOS.map((x, i) => ({ a: (((stelle(t) + (vor(x, i) * TEMPO) / LAENGE) % 1) + 1) % 1, ich: x.platz === 5, platz: x.platz, box: false, runden: x.runden ?? 0 })),
  };
}
export const BEISPIEL_FUNK = "Tom Becker ist acht Zehntel hinter dir. Kurve 4 kannst du etwas später bremsen.";
