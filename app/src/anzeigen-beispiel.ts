// Beispielwerte für die Anzeigen (anzeigen.ts): damit man in der Vorschau und beim Ausprobieren ohne iRacing sieht, wie alles
// aussieht. Namen ausgedacht, die Runde ist eine gezeichnete Beispielstrecke – in der App steht dabei immer „Beispielwerte“.
import type { Probe } from "./typen.ts";
import type { AnzeigeStand, AutoZeile, BremsVorlage, KartenBild, StandWunsch } from "./anzeigen.ts";
import { VORLAGE_N, type PedalVorlage } from "./anzeigen-vorlage.ts";
import { mengeText, tempoText, tempText } from "./einheiten.ts";

const LAENGE = 4200, TEMPO = 58;
/** Bremspunkt als Streckenanteil, Stärke 0…1, Länge der Bremszone (m), Richtung der Kurve (+ = links) und wie eng sie ist */
const KURVEN = [[0.08, 1, 92, 1, 1], [0.24, 0.72, 60, -1, 0.7], [0.41, 1, 105, -1, 1.15], [0.6, 0.45, 40, 1, 0.55], [0.77, 0.9, 80, 1, 0.9], [0.93, 0.66, 55, -1, 0.75]] as const;
export const beispielBremse = (): BremsVorlage => ({ stellen: KURVEN.map((k) => k[0]), laengeM: LAENGE, quelle: "Beispiel" });
export const beispielKarte = (): KartenBild => {
  const k: KartenBild = { x: [], y: [], kurven: KURVEN.map((q, i) => [q[0] + 0.03, String(i + 1)]) };
  for (let i = 0; i < 240; i++) {
    const u = (i / 240) * Math.PI * 2, r = 0.33 + 0.075 * Math.cos(3 * u + 0.6) + 0.05 * Math.sin(5 * u);
    k.x.push(0.5 + r * 1.12 * Math.cos(u));
    k.y.push(0.5 + r * 0.95 * Math.sin(u));
  }
  return k;
};
const stelle = (t: number) => ((t * TEMPO) / LAENGE) % 1;
const weich = (x: number) => { const w = Math.max(0, Math.min(1, x)); return w * w * (3 - 2 * w); };

/** Pedale und Lenkung an einer Stelle; `spaeter` verschiebt den Bremspunkt (m), `kurz` staucht die Bremszone */
function fahrt(a: number, spaeter: number, kurz: number): { gas: number; bremse: number; lenkung: number; tempo: number; abs: boolean } {
  let m = Infinity, k: (typeof KURVEN)[number] = KURVEN[0];
  for (const q of KURVEN) { const d = ((((a - q[0]) % 1) + 1) % 1) * LAENGE - spaeter, w = d < 0 ? d + LAENGE : d; if (w < m) { m = w; k = q; } }
  const [, staerke, roh, seite, eng] = k, zone = roh * kurz, scheitel = zone + 26 * eng, raus = scheitel + 70 * eng;
  const bremse = m < zone ? staerke * weich(m / 9) * (1 - weich((m - zone * 0.32) / (zone * 0.72)) * 0.94) : 0;
  const gas = m < scheitel - 6 ? 1 - weich((m + 1) / 5) : weich((m - scheitel + 6) / (62 * eng));
  const lenkung = seite * eng * 1.25 * weich((m - zone * 0.45) / (scheitel - zone * 0.45)) * (1 - weich((m - scheitel) / (raus - scheitel)));
  const langsam = 74 - 40 * staerke * Math.min(1, eng + 0.15), tempo = m < zone ? 74 - (74 - langsam) * weich(m / zone) : langsam + (74 - langsam) * weich((m - scheitel) / 420);
  return { gas, bremse, lenkung, tempo, abs: staerke > 0.85 && m > 10 && m < zone * 0.42 };
}
let vorlage: PedalVorlage | null = null;
/** Die „beste Runde“ des Beispiels: bremst etwas später und kürzer und ist früher wieder am Gas */
export function beispielVorlage(): PedalVorlage {
  if (vorlage) return vorlage;
  const v: PedalVorlage = { quelle: "Schnellste Runde", zeit: 96.41, t: [], g: [], b: [], v: [], l: [] };
  for (let i = 0; i <= VORLAGE_N; i++) {
    const f = fahrt(i / VORLAGE_N, 9, 0.84);
    v.t.push(Math.round((i / VORLAGE_N) * (LAENGE / TEMPO) * 1000));
    v.g.push(Math.round(f.gas * 100));
    v.b.push(Math.round(f.bremse * 100));
    v.v.push(Math.round(f.tempo * 10));
    v.l!.push(Math.round((f.lenkung * 0.9 * 1800) / Math.PI));
  }
  return (vorlage = v);
}

const GAENGE = [0, 15, 25, 36, 48, 61, 76];
export const BEISPIEL_SCHALT = { bei: 7150, blitz: 7350 };
export function beispielProbe(t: number): Probe {
  const a = stelle(t), f = fahrt(a, 0, 1), vor = fahrt(stelle(t + 0.05), 0, 1), gang = Math.max(2, GAENGE.findIndex((g) => f.tempo < g));
  return {
    tick: Math.round(t * 60), zeit: t, runde: 12, anteil: a, meter: a * LAENGE, tempo: f.tempo, drehzahl: Math.round((7450 * f.tempo) / GAENGE[gang]), gang,
    gas: f.gas, bremse: f.bremse, kupplung: 1, lenkung: f.lenkung, sprit: 38.2, rundenzeit: 41, letzteRunde: 97.4, besteRunde: 97.09,
    querBeschl: 16.5 * Math.tanh(f.lenkung * 1.5) + Math.sin(t * 9) * 0.4, laengsBeschl: f.bremse > 0.02 ? -17 * f.bremse : 4.6 * f.gas * (1 - f.tempo / 90) + (vor.tempo - f.tempo) * 0.2,
    aufStrecke: true, inBox: false, richtung: null, seite: 1, absGreift: f.abs,
  };
}

const AUTOS: ReadonlyArray<{ platz: number; nummer: string; name: string; rating: string; lizenz: string; vor: number; letzte: string; trend?: number; runden?: number; box?: boolean }> = [
  { platz: 1, nummer: "11", name: "Mia Schulz", rating: "4,1k", lizenz: "A 4,62", vor: 14.8, letzte: "1:36,2" },
  { platz: 2, nummer: "4", name: "Jonas Hartmann", rating: "3,6k", lizenz: "A 3,10", vor: 9.3, letzte: "1:36,7" },
  { platz: 3, nummer: "27", name: "Lena Weber", rating: "2,9k", lizenz: "A 4,99", vor: 5.1, letzte: "1:37,3" },
  { platz: 4, nummer: "88", name: "Ben Krüger", rating: "2,8k", lizenz: "B 3,75", vor: 1.6, letzte: "1:37,9", trend: 1 },
  { platz: 5, nummer: "1", name: "Du", rating: "2,7k", lizenz: "A 2,88", vor: 0, letzte: "1:37,4" },
  { platz: 6, nummer: "7", name: "Tom Becker", rating: "2,6k", lizenz: "A 3,40", vor: -0.8, letzte: "1:37,2", trend: 1 },
  { platz: 7, nummer: "52", name: "Emil Vogt", rating: "2,3k", lizenz: "B 4,12", vor: -4.4, letzte: "1:38,0", trend: -1 },
  { platz: 8, nummer: "19", name: "Paula Sommer", rating: "2,2k", lizenz: "C 3,66", vor: -7.9, letzte: "1:38,1" },
  { platz: 9, nummer: "33", name: "Finn Lorenz", rating: "2,0k", lizenz: "B 2,05", vor: -11.2, letzte: "1:38,3" },
  { platz: 10, nummer: "74", name: "Clara Neumann", rating: "1,9k", lizenz: "C 4,41", vor: -13.6, letzte: "1:38,0" },
  { platz: 11, nummer: "5", name: "Luis Franke", rating: "1,8k", lizenz: "D 3,02", vor: -18.4, letzte: "1:38,9" },
  { platz: 12, nummer: "91", name: "Hanna Seidel", rating: "1,7k", lizenz: "C 2,77", vor: -22.7, letzte: "1:39,2" },
  { platz: 17, nummer: "60", name: "Nico Brandt", rating: "1,4k", lizenz: "R 2,20", vor: 3.2, letzte: "1:41,5", trend: 1, runden: -1 },
];
export function beispielStand(t: number, w: StandWunsch = { zeilen: 9, spitze: 3, zumVordermann: false }): AnzeigeStand {
  const atmen = (i: number) => Math.sin(t / 5 + i * 1.7) * 0.25;
  const zeile = (x: (typeof AUTOS)[number], wert: string): AutoZeile => ({ platz: x.platz, nummer: x.nummer, name: x.name, rating: x.rating, lizenz: x.lizenz, klasse: "", wert, runden: x.runden ?? 0, box: x.box ?? false, ich: x.platz === 5, letzte: x.letzte, trend: x.trend ?? 0 });
  const sek = (s: number) => `${s < 0 ? "−" : "+"}${Math.abs(s).toFixed(1).replace(".", ",")}`;
  const vor = (x: (typeof AUTOS)[number], i: number) => (x.vor ? x.vor + atmen(i) : 0);
  const wert = 0.24 * Math.sin(t / 2.6) - 0.08, um = AUTOS.map((x, i) => ({ x, d: vor(x, i) })).sort((a, b) => b.d - a.d), k = um.findIndex((q) => q.x.platz === 5);
  const seite = t % 11 < 2.6 ? 2 : t % 11 > 7 && t % 11 < 9 ? 3 : 1, flagge = t % 16 > 12.5;
  const spitze = Math.min(w.spitze, w.zeilen), reihe = AUTOS.filter((x) => x.platz < 17), rang = reihe.length <= w.zeilen ? reihe : [...reihe.slice(0, spitze), ...reihe.slice(Math.max(spitze, Math.min(reihe.length - (w.zeilen - spitze), 4 - Math.floor((w.zeilen - spitze) / 2)))).slice(0, w.zeilen - spitze)];
  return {
    beispiel: true, kopf: { sitzung: "Rennen", staerke: "2,4k" }, form: "gt", schalt: BEISPIEL_SCHALT,
    delta: { wert, gegen: "Bestzeit 1:37,089", laufend: `0:${(20 + (t % 38)).toFixed(1).padStart(4, "0").replace(".", ",")}`, ziel: `wird 1:${(37.089 + wert).toFixed(1).replace(".", ",")}`, hinweis: "" },
    umfeld: um.slice(Math.max(0, k - 6), k + 7).map(({ x, d }) => zeile(x, x.platz === 5 ? "du" : sek(d))),
    rang: rang.map((x) => zeile(x, x.platz === 1 ? "Spitze" : sek((w.zumVordermann ? AUTOS[x.platz - 2].vor : AUTOS[0].vor) - x.vor + atmen(x.platz) * 0.3))),
    rennen: { platz: "5", von: "von 18", runde: "12", rest: "18:24", x: "4/17", xTon: "ruhig", flagge: flagge ? { art: "blau", text: "Blau: Platz machen" } : null, staerke: "2,4k", prognose: "+34", anteil: 0.54 },
    sprit: { menge: mengeText(24.6, 1), runden: "8,0 Runden", je: `${mengeText(3.08, 2)} je Runde`, satz: `Box Runde 15 bis 19, ${mengeText(15)} tanken`, ton: "warn", fenster: { jetzt: 12, von: 15, bis: 19, ende: 24 } },
    wetter: { strecke: tempText(31), luft: tempText(22), nass: "Trocken", regen: "0 %", wind: tempoText(11), windWinkel: 0.7 + Math.sin(t / 6) },
    seite, seiteM: seite === 1 ? null : 4.4 * Math.cos((t % 11) * 1.4),
    zeiten: [["11", "1:37,412", "+0,32", "gut"], ["10", "1:37,089", "Bestzeit", "beste"], ["9", "1:37,634", "+0,55", "langsam"], ["8", "1:38,201", "zählt nicht", "ungueltig"], ["7", "1:37,498", "+0,41", "gut"], ["6", "1:37,902", "+0,81", "langsam"], ["5", "1:38,015", "+0,93", "langsam"], ["4", "1:38,340", "+1,25", "langsam"], ["3", "1:38,772", "+1,68", "langsam"], ["2", "1:39,105", "+2,02", "langsam"]]
      .map(([nr, zeit, diff, art]) => ({ nr: Number(nr), zeit, diff, art: art as "gut" })),
    autos: AUTOS.map((x, i) => ({ a: (((stelle(t) + (vor(x, i) * TEMPO) / LAENGE) % 1) + 1) % 1, ich: x.platz === 5, platz: x.platz, box: false, runden: x.runden ?? 0, nummer: x.nummer })),
  };
}
export const BEISPIEL_FUNK = "Tom Becker ist acht Zehntel hinter dir. Kurve 4 kannst du etwas später bremsen.";
