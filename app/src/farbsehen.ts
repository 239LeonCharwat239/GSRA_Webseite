// Farbsehen (Wunsch 23.12.: „wichtige Möglichkeiten auch für farbenblinde Leute direkt erreichbar … dass du die direkt an die Hand
// nimmst“). Man wählt in Alltagssprache, was zutrifft (oder macht den kurzen Test) – danach stellen Zahlen, Diagramme, Karten und
// 3D auf Farben um, die man auch mit dieser Farbschwäche sicher unterscheidet. Ob das stimmt, wird nachgerechnet, nicht geschätzt:
// simuliere() zeigt eine Farbe so, wie sie bei Rot-, Grün- oder Blaublindheit ankommt (Machado, Oliveira, Fernandes 2009,
// volle Ausprägung), die Tests prüfen für jedes Paar den Abstand. Der Test ist eine Orientierung, keine Untersuchung.
// Gespeichert wird nur in dieser App auf diesem PC; nichts davon wird gesendet.

export type Sehen = "normal" | "protan" | "deutan" | "tritan" | "mono";
export const SEHEN: readonly Sehen[] = ["normal", "protan", "deutan", "tritan", "mono"];

/** Farben mit Bedeutung – überall in der App gleich */
export type Messfarben = {
  verlust: string; gewinn: string;
  /** dein Auto und die Referenz */
  du: string; ref: string;
  gas: string; bremse: string;
  ueber: string; unter: string;
};
const NORMAL: Messfarben = { verlust: "#ef4444", gewinn: "#22c55e", du: "#ffcc00", ref: "#4d8dff", gas: "#22c55e", bremse: "#ef4444", ueber: "#ff3da8", unter: "#19e3d2" };
// Rot-Grün: dunkles Orange gegen helles Cyan. Blau-Grün: Orangerot gegen helles Türkis. Ohne Farben: hell gegen dunkel.
// Gesucht wurden die Farben, bei denen auch das ähnlichste Paar noch deutlich verschieden wirkt (Tests: „Farbsehen“).
const ROT_GRUEN: Messfarben = { ...NORMAL, verlust: "#cc7f3a", gewinn: "#40e0ff", gas: "#40e0ff", bremse: "#cc7f3a", ueber: "#cc7f3a", unter: "#60ffff" };
export const FARBEN: Record<Sehen, Messfarben> = {
  normal: NORMAL,
  protan: ROT_GRUEN,
  deutan: ROT_GRUEN,
  tritan: { ...NORMAL, verlust: "#e8621f", gewinn: "#d5fffa", gas: "#d5fffa", bremse: "#e8621f", ueber: "#e040e0", unter: "#d8fff0" },
  mono: { verlust: "#8b8f98", gewinn: "#ffffff", du: "#ffffff", ref: "#858a94", gas: "#ffffff", bremse: "#8b8f98", ueber: "#ffffff", unter: "#7d828c" },
};
/** Wörter dazu – damit Beschreibungen immer die Farbe nennen, die man wirklich sieht */
const WOERTER: Record<Sehen, Record<"verlust" | "gewinn" | "du" | "ref", string>> = {
  normal: { verlust: "rot", gewinn: "grün", du: "gelb", ref: "blau" },
  protan: { verlust: "orange", gewinn: "hellblau", du: "gelb", ref: "blau" },
  deutan: { verlust: "orange", gewinn: "hellblau", du: "gelb", ref: "blau" },
  tritan: { verlust: "orangerot", gewinn: "helltürkis", du: "gelb", ref: "blau" },
  mono: { verlust: "dunkel", gewinn: "hell", du: "hell", ref: "dunkel" },
};

export const AUSWAHL: Record<Sehen, { titel: string; text: string; fach: string }> = {
  normal: { titel: "Ich sehe alle Farben", text: "Rot, Grün, Blau und Gelb kannst du sicher unterscheiden.", fach: "" },
  deutan: { titel: "Rot und Grün sehen ähnlich aus", text: "Am häufigsten. Ampel, Rasen und rote Beeren: Beides wirkt gelblich oder bräunlich.", fach: "Grünschwäche oder Grünblindheit (Deuteranopie)" },
  protan: { titel: "Rot und Grün ähnlich – und Rot wirkt dunkel", text: "Rote Rücklichter oder rote Schrift auf Schwarz sind für dich schwer zu sehen.", fach: "Rotschwäche oder Rotblindheit (Protanopie)" },
  tritan: { titel: "Blau und Grün sehen ähnlich aus", text: "Selten. Auch Gelb und helles Rosa sind schwer zu unterscheiden.", fach: "Blauschwäche oder Blaublindheit (Tritanopie)" },
  mono: { titel: "Ich sehe kaum oder keine Farben", text: "Du unterscheidest vor allem hell und dunkel.", fach: "Farbenblindheit (Achromatopsie)" },
};

// ---------------------------------------------------------------- Nachrechnen (rein, getestet)
const MATRIX: Record<"protan" | "deutan" | "tritan", readonly number[]> = {
  protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritan: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
};
type Drei = [number, number, number];
const linear = (w: number) => (w <= 0.04045 ? w / 12.92 : ((w + 0.055) / 1.055) ** 2.4);
const anzeige = (w: number) => { const c = Math.max(0, Math.min(1, w)); return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055; };
const lesen = (hex: string): Drei => [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255)) as Drei;
const schreiben = (f: Drei) => `#${f.map((w) => Math.round(anzeige(w) * 255).toString(16).padStart(2, "0")).join("")}`;
/** So kommt eine Farbe bei dieser Art zu sehen an */
export function simuliere(hex: string, art: Sehen): string {
  const [r, g, b] = lesen(hex);
  if (art === "normal") return hex;
  if (art === "mono") { const y = 0.2126 * r + 0.7152 * g + 0.0722 * b; return schreiben([y, y, y]); }
  const m = MATRIX[art];
  return schreiben([0, 3, 6].map((i) => m[i]! * r + m[i + 1]! * g + m[i + 2]! * b) as Drei);
}
function lab(hex: string): Drei {
  const [r, g, b] = lesen(hex);
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const x = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047), y = f(0.2126729 * r + 0.7151522 * g + 0.072175 * b), z = f((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
/** Wie verschieden zwei Farben wirken (Abstand im Lab-Farbraum): unter 5 kaum zu sehen, ab 30 auf einen Blick verschieden */
export function farbAbstand(a: string, b: string): number {
  const x = lab(a), y = lab(b);
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

// ---------------------------------------------------------------- Testbilder: Punkte wie im bekannten Zahlentest, selbst gerechnet
export type Tafel = { id: string; zahl: number; figur: readonly string[]; grund: readonly string[]; art: "probe" | "rotgruen" | "blaugelb" };
/** Farben auf einer Verwechslungslinie: für die eine Farbschwäche gleich, für alle anderen klar verschieden */
export const TAFELN: readonly Tafel[] = [
  { id: "probe", zahl: 12, art: "probe", figur: ["#1d3a6b", "#24457d"], grund: ["#d9c9a3", "#e6d8b6", "#cdbb92"] },
  { id: "rg1", zahl: 6, art: "rotgruen", figur: ["#e0a97d", "#cf9a6f"], grund: ["#46ca7d", "#3fb870"] },
  { id: "rg2", zahl: 9, art: "rotgruen", figur: ["#51b46e", "#49a463"], grund: ["#d5936e", "#c48562"] },
  { id: "bg", zahl: 5, art: "blaugelb", figur: ["#46cac8", "#3fb8b6"], grund: ["#51d541", "#49c23b"] },
];
/** Auswertung: was wurde gesehen (null = keine Zahl erkannt)? */
export function auswerten(antworten: Record<string, number | null>): { sehen: Sehen | null; text: string } {
  const ok = (id: string) => antworten[id] === TAFELN.find((t) => t.id === id)?.zahl;
  if (!ok("probe")) return { sehen: null, text: "Die erste Zahl sieht man auch ganz ohne Farben. Stell den Bildschirm heller und versuch es noch einmal – oder wähle selbst, was am besten passt." };
  const rg = (ok("rg1") ? 0 : 1) + (ok("rg2") ? 0 : 1), bg = !ok("bg");
  if (rg && bg) return { sehen: "mono", text: "Du hast vor allem Unterschiede in der Helligkeit erkannt. Die App nutzt dafür Hell und Dunkel statt Farben." };
  if (rg) return { sehen: "deutan", text: "Rot und Grün sehen für dich wahrscheinlich ähnlich aus. Die App nimmt dafür Orange und Hellblau. Wirkt Rot für dich außerdem dunkel, wähle die Zeile darunter." };
  if (bg) return { sehen: "tritan", text: "Blau und Grün sehen für dich wahrscheinlich ähnlich aus. Die App nimmt dafür Orangerot und helles Türkis." };
  return { sehen: "normal", text: "Du hast alle Zahlen erkannt – die normalen Farben passen für dich." };
}

// ---------------------------------------------------------------- Wahl merken und anwenden
const SCHLUESSEL = "gsra.farbsehen";
export const sehenPruefen = (roh: unknown): Sehen => (SEHEN.includes(roh as Sehen) ? (roh as Sehen) : "normal");
const speicher = (): Storage | null => { try { return typeof localStorage !== "undefined" ? localStorage : null; } catch { return null; } };
let stand: Sehen = (() => { try { return sehenPruefen(speicher()?.getItem(SCHLUESSEL)); } catch { return "normal"; } })();
const hoerer = new Set<() => void>();

export const sehen = (): Sehen => stand;
/** hat man sich schon entschieden (auch für „Ich sehe alle Farben“)? */
export const sehenGewaehlt = (): boolean => { try { return speicher()?.getItem(SCHLUESSEL) != null; } catch { return true; } };
export const messfarben = (): Messfarben => FARBEN[stand];
/** Farbe mit Bedeutung; `sonst` = der gewohnte Ton an dieser Stelle, solange man alle Farben sieht */
export const messfarbe = (was: keyof Messfarben, sonst: string): string => (stand === "normal" ? sonst : FARBEN[stand][was]);
export const farbwort = (was: "verlust" | "gewinn" | "du" | "ref"): string => WOERTER[stand][was];
/** „#rrggbb“ mit Deckkraft */
export const mitDeckkraft = (hex: string, a: number): string => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",")},${a})`;
export const beiFarbsehen = (f: () => void): void => { hoerer.add(f); };

function anwenden(): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.sehen = stand; // Farben dazu: stil.css
  for (const e of document.querySelectorAll<HTMLElement>("[data-farbwort]")) e.textContent = farbwort(e.dataset.farbwort as "verlust");
}
export function sehenSetzen(neu: Sehen): void {
  stand = sehenPruefen(neu);
  try { speicher()?.setItem(SCHLUESSEL, stand); } catch { /* Speicher voll oder gesperrt: gilt bis zum Neustart */ }
  anwenden();
  for (const f of hoerer) f();
}
anwenden();
