// GSRA-Werkstatt – Entwurf und Ebenen: was es gibt, welche Werte erlaubt sind, wo eine Ebene liegt und wo ihr Spiegelbild.
// Alles hier ist reine Rechnung ohne Browser (Test: tests/ui/werkstatt.test.mjs). Entwürfe kommen aus dem Speicher des Geräts und
// werden beim Laden Wert für Wert geprüft (entwurfPruefen) – Unbekanntes fliegt raus, Zahlen bleiben in ihren Grenzen.
import type { AutoId } from "./lack-modelle";
import { MUSTER, type MusterArt, type MusterWerte } from "./werkstatt-muster";

export const KANTE = 2048, EBENEN_MAX = 60, BILDER_MAX = 12, TEXT_MAX = 40, NAME_MAX = 60;
export const AUTO_IDS: AutoId[] = ["bmwm4gt3", "fer296gt3", "por992gt3", "f4", "ray"];
/** Farbe einer Ebene: Platz 1 bis 3 der Palette (färbt mit um) oder eine eigene */
export type Farbe = "1" | "2" | "3" | `#${string}`;
export type Farben = [haupt: string, zweit: string, akzent: string];

export const FORMEN = [["rechteck", "Rechteck"], ["kreis", "Kreis"], ["streifen", "Streifen"], ["dreieck", "Dreieck"], ["blitz", "Blitz"], ["stern", "Stern"], ["pfeil", "Pfeil"]] as const;
export type FormArt = (typeof FORMEN)[number][0];
/** Schriften, die auf den Geräten schon da sind – es wird nichts geladen */
export const SCHRIFTEN = [["renn", "Rennschrift"], ["fett", "Kräftig"], ["schmal", "Schmal"], ["technik", "Technik"], ["klassisch", "Klassisch"], ["hand", "Handschrift"]] as const;
export type SchriftArt = (typeof SCHRIFTEN)[number][0];

type Basis = { id: string; name: string; an: boolean; fest: boolean; deck: number };
/** Lage in der Vorlage: Mitte, Breite, Höhe, Drehung in Grad; spiegeln = auch auf der anderen Seite des Autos; um = Inhalt seitenverkehrt */
export type Lage = { x: number; y: number; b: number; h: number; dreh: number; spiegeln: boolean; um: boolean };
export type FarbEbene = Basis & { art: "farbe"; farbe: Farbe };
/** Malt Zweit- und Akzentfarbe; darunter liegt immer die Hauptfarbe (oder was sonst schon da ist) */
export type MusterEbene = Basis & { art: "muster"; muster: MusterArt; werte: MusterWerte };
export type GsraEbene = Basis & { art: "gsra"; design: string };
export type FormEbene = Basis & Lage & { art: "form"; form: FormArt; farbe: Farbe };
export type TextEbene = Basis & Lage & { art: "text"; text: string; schrift: SchriftArt; schraeg: boolean; farbe: Farbe; rand: number; randFarbe: Farbe };
/** bild: Schlüssel eines eigenen Bildes im Entwurf · logo: das GSRA-Logo · sticker: Name eines GSRA-Stickers */
export type BildEbene = Basis & Lage & { art: "bild" | "sticker" | "logo"; bild: string };
export type Ebene = FarbEbene | MusterEbene | GsraEbene | FormEbene | TextEbene | BildEbene;
export type LageEbene = FormEbene | TextEbene | BildEbene;
export const hatLage = (e: Ebene | null | undefined): e is LageEbene => Boolean(e && "dreh" in e);

export type Entwurf = { v: 1; id: string; name: string; auto: AutoId; farben: Farben; ebenen: Ebene[]; am: number };
export const DESIGN_IDS = ["world", "fracture", "topo", "grid", "shard", "winter", "knit", "gift", "newyear"];

/** Fertige Farbtrios; das erste ist der Anfang */
export const PALETTEN: [string, Farben][] = [
  ["GSRA", ["#0055ff", "#0a1433", "#ffcc00"]], ["Weiß, Blau, Rot", ["#f4f6fa", "#0b1f4d", "#ff3b30"]], ["Glut", ["#15161a", "#e4002b", "#ff9500"]], ["Neon", ["#101418", "#19e68c", "#eaff00"]],
  ["Meer", ["#e9f4f7", "#0092a8", "#062f4f"]], ["Orange", ["#ff6a13", "#1b1d22", "#ffffff"]], ["Violett", ["#2a1259", "#a335ee", "#35e0ff"]], ["Grün, Gold", ["#0c3b2e", "#f2efe4", "#c9a227"]],
  ["Rosa", ["#fff3f7", "#ff4f9a", "#3b1130"]], ["Silber", ["#c9ced6", "#2b2f38", "#e4002b"]],
];
export const farbwert = (f: Farbe, farben: Farben): string => (f === "1" ? farben[0] : f === "2" ? farben[1] : f === "3" ? farben[2] : f);

// ---------- Prüfen ----------
type Roh = Record<string, unknown>;
const istRoh = (w: unknown): w is Roh => typeof w === "object" && w !== null && !Array.isArray(w);
const zahl = (w: unknown, von: number, bis: number, sonst: number) => (typeof w === "number" && Number.isFinite(w) ? Math.min(bis, Math.max(von, w)) : sonst);
const wort = (w: unknown, hoechstens: number, sonst = "") => (typeof w === "string" ? [...w.replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, " ")].slice(0, hoechstens).join("") : sonst);
export const istHex = (w: unknown): w is `#${string}` => typeof w === "string" && /^#[0-9a-f]{6}$/i.test(w);
const farbe = (w: unknown, sonst: Farbe): Farbe => (w === "1" || w === "2" || w === "3" || istHex(w) ? w : sonst);
const einesVon = <T extends string>(w: unknown, liste: readonly T[]): T | null => (liste as readonly unknown[]).includes(w) ? (w as T) : null;
export const winkel = (g: number) => { const w = ((g % 360) + 360) % 360; return w > 180 ? w - 360 : w; };
export const istKennung = (w: unknown): w is string => typeof w === "string" && /^[0-9a-z-]{4,40}$/i.test(w);
const neueNummer = () => crypto.randomUUID();

export function lagePruefen(w: Roh): Lage {
  return { x: zahl(w.x, -512, KANTE + 512, KANTE / 2), y: zahl(w.y, -512, KANTE + 512, KANTE / 2), b: zahl(w.b, 8, 4096, 300), h: zahl(w.h, 8, 4096, 300), dreh: winkel(zahl(w.dreh, -3600, 3600, 0)), spiegeln: w.spiegeln === true, um: w.um === true };
}
function ebenePruefen(w: unknown, bilder: ReadonlySet<string>): Ebene | null {
  if (!istRoh(w)) return null;
  const basis: Basis = { id: istKennung(w.id) ? w.id : neueNummer(), name: wort(w.name, NAME_MAX), an: w.an !== false, fest: w.fest === true, deck: zahl(w.deck, 0.05, 1, 1) };
  if (w.art === "farbe") return { ...basis, art: "farbe", farbe: farbe(w.farbe, "1") };
  if (w.art === "gsra") { const design = einesVon(w.design, DESIGN_IDS); return design ? { ...basis, art: "gsra", design } : null; }
  if (w.art === "muster") {
    const muster = einesVon(w.muster, MUSTER.map((m) => m.id)), r = istRoh(w.werte) ? w.werte : {};
    return muster && { ...basis, art: "muster", muster, werte: { groesse: zahl(r.groesse, 0.4, 2.5, 1), neigung: zahl(r.neigung, -1, 1, 0), lage: zahl(r.lage, -1, 1, 0), wurf: Math.round(zahl(r.wurf, 0, 9999, 1)) } };
  }
  const lage = lagePruefen(w);
  if (w.art === "form") { const form = einesVon(w.form, FORMEN.map((f) => f[0])); return form && { ...basis, ...lage, art: "form", form, farbe: farbe(w.farbe, "3") }; }
  if (w.art === "text") {
    const text = wort(w.text, TEXT_MAX);
    return { ...basis, ...lage, art: "text", text, schrift: einesVon(w.schrift, SCHRIFTEN.map((s) => s[0])) ?? "renn", schraeg: w.schraeg === true, farbe: farbe(w.farbe, "3"), rand: zahl(w.rand, 0, 1, 0), randFarbe: farbe(w.randFarbe, "1") };
  }
  if (w.art === "logo") return { ...basis, ...lage, art: "logo", bild: "" };
  if (w.art === "sticker") return typeof w.bild === "string" && /^[a-z0-9-]{1,40}$/.test(w.bild) ? { ...basis, ...lage, art: "sticker", bild: w.bild } : null;
  if (w.art === "bild") return typeof w.bild === "string" && bilder.has(w.bild) ? { ...basis, ...lage, art: "bild", bild: w.bild } : null;
  return null;
}
/** Entwurf aus dem Speicher lesen; null = nicht zu retten */
export function entwurfPruefen(w: unknown, bilder: ReadonlySet<string> = new Set()): Entwurf | null {
  if (!istRoh(w) || w.v !== 1 || !istKennung(w.id) || !Array.isArray(w.ebenen)) return null;
  const auto = einesVon(w.auto, AUTO_IDS), f = Array.isArray(w.farben) ? w.farben : [];
  if (!auto) return null;
  const kennungen = new Set<string>(), ebenen: Ebene[] = [];
  for (const roh of w.ebenen.slice(0, EBENEN_MAX)) {
    const e = ebenePruefen(roh, bilder);
    if (!e) continue;
    if (kennungen.has(e.id)) e.id = neueNummer();
    kennungen.add(e.id);
    ebenen.push(e);
  }
  const anfang = PALETTEN[0][1];
  return { v: 1, id: w.id, name: wort(w.name, NAME_MAX).trim() || "Entwurf", auto, farben: [0, 1, 2].map((i) => (istHex(f[i]) ? f[i].toLowerCase() : anfang[i])) as Farben, ebenen, am: zahl(w.am, 0, 8e15, 0) };
}

// ---------- Lage, Treffer, Spiegelbild ----------
/** 2 × 3-Matrix wie bei Canvas: X = a·x + c·y + e, Y = b·x + d·y + f */
export type Matrix = [a: number, b: number, c: number, d: number, e: number, f: number];
const mal = (m: Matrix, n: Matrix): Matrix => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
export const matrixVon = ({ x, y, dreh, um }: Stelle): Matrix => { const w = (dreh * Math.PI) / 180, c = Math.cos(w), s = Math.sin(w), q = um ? -1 : 1; return [c * q, s * q, -s, c, x, y]; };
type Stelle = Pick<Lage, "x" | "y" | "dreh"> & { um?: boolean };

/** Wo liegt die andere Seite des Autos in der Vorlage? Je Auto Rechtecke [x0, y0, x1, y1] mit x' = ±x + tx, y' = ±y + ty.
 *  Aus der Karosserie gemessen (30.12.2026): Punkt am Auto, quer gespiegelt, zurück in die Vorlage – je Stück auf den Punkt genau */
type SpiegelRegel = [x0: number, y0: number, x1: number, y1: number, sx: 1 | -1, tx: number, sy: 1 | -1, ty: number];
const SPIEGEL: Record<AutoId, SpiegelRegel[]> = {
  bmwm4gt3: [[1389, 316, 2048, 592, -1, 3425.5, 1, 0], [1484, 200, 1642, 292, 1, 168, -1, 508], [1642, 200, 1804, 292, 1, -168, -1, 508], [1802, 900, 2048, 1730, 1, 0, -1, 2616], [0, 0, 2048, 2048, 1, 0, -1, 2624]],
  fer296gt3: [[0, 16, 896, 262, -1, 916, 1, 0], [1396, 1818, 2048, 2048, -1, 3449.6, 1, 0], [0, 0, 2048, 2048, 1, 0, -1, 2048]],
  por992gt3: [[0, 0, 745, 345, -1, 754.3, 1, 0], [770, 90, 2048, 285, -1, 2830, 1, 0], [0, 0, 2048, 2048, 1, 0, -1, 2600]],
  f4: [[1030, 0, 2048, 285, -1, 3072, 1, 0], [1205, 410, 2048, 508, -1, 3236, 1, 0], [1400, 518, 2048, 642, -1, 3420, 1, 0], [1000, 1610, 1410, 1940, -1, 2426.6, 1, 0], [0, 0, 2048, 2048, 1, 0, -1, 2256]],
  ray: [[0, 0, 2048, 2048, 1, 0, -1, 2052]],
};
/** lesbar: Text, Logos und Bilder stehen auf der anderen Seite richtig herum; Formen werden echt gespiegelt (ein Pfeil zeigt weiter nach vorn) */
export function spiegelMatrix(auto: AutoId, lage: Stelle, lesbar: boolean): Matrix {
  const { x, y } = lage, r = SPIEGEL[auto].find((z) => x >= z[0] && y >= z[1] && x < z[2] && y < z[3]) ?? SPIEGEL[auto][SPIEGEL[auto].length - 1];
  const m = mal([r[4], 0, 0, r[6], r[5], r[7]], matrixVon(lage));
  return lesbar ? mal(m, [-1, 0, 0, 1, 0, 0]) : m;
}
export const istLesbar = (e: LageEbene) => e.art !== "form";
/** Alle Stellen, an denen eine Ebene gemalt wird: sie selbst und ihr Spiegelbild (liegt sie genau auf der Mitte, reicht einmal) */
export function lagen(auto: AutoId, e: LageEbene): Matrix[] {
  const m = matrixVon(e);
  if (!e.spiegeln) return [m];
  const s = spiegelMatrix(auto, e, istLesbar(e));
  return Math.hypot(s[4] - m[4], s[5] - m[5]) < 2 && istLesbar(e) ? [m] : [m, s];
}

export type Kasten = [x: number, y: number, b: number, h: number];
/** Umgebendes Rechteck einer gemalten Stelle, mit Rand für Kontur und weiche Kanten */
export function kasten(m: Matrix, b: number, h: number, rand = 4): Kasten {
  const x = (Math.abs(m[0]) * b + Math.abs(m[2]) * h) / 2 + rand, y = (Math.abs(m[1]) * b + Math.abs(m[3]) * h) / 2 + rand;
  return [m[4] - x, m[5] - y, x * 2, y * 2];
}
/** Ganze Punkte innerhalb der Vorlage; null = liegt daneben */
export function beschneiden([x, y, b, h]: Kasten, kante = KANTE): Kasten | null {
  const x0 = Math.max(0, Math.floor(x)), y0 = Math.max(0, Math.floor(y)), x1 = Math.min(kante, Math.ceil(x + b)), y1 = Math.min(kante, Math.ceil(y + h));
  return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null;
}
export const kaestenVon = (auto: AutoId, e: LageEbene): Kasten[] => lagen(auto, e).map((m) => beschneiden(kasten(m, e.b, e.h, 6 + (e.art === "text" ? (e.rand * RAND + UEBERSTAND) * e.h : 0)))).filter((k) => k !== null);
/** Umlaut-Punkte, Unterlängen und Schwünge ragen über den Rahmen einer Schrift hinaus: Anteil der Höhe, der beim Neumalen mit muss */
const UEBERSTAND = 0.45;
/** Stärke der Schriftkontur: Anteil der Höhe bei voll aufgedrehtem Regler */
export const RAND = 0.2;
/** Was hat sich geändert? Rechtecke der Vorlage, die neu gemalt werden müssen; null = alles (Farben, Muster, Reihenfolge) */
export function geaendert(alt: Entwurf, neu: Entwurf): Kasten[] | null {
  if (alt === neu) return [];
  if (alt.auto !== neu.auto || alt.farben.some((f, i) => f !== neu.farben[i])) return null;
  const da = new Map(neu.ebenen.map((e) => [e.id, e])), war = new Map(alt.ebenen.map((e) => [e.id, e])), aus: Kasten[] = [];
  const dazu = (e: Ebene) => { if (!e.an) return true; if (!hatLage(e)) return false; aus.push(...kaestenVon(neu.auto, e)); return true; };
  for (const e of alt.ebenen) if (da.get(e.id) !== e && !dazu(e)) return null;
  for (const e of neu.ebenen) if (war.get(e.id) !== e && !dazu(e)) return null;
  const r1 = alt.ebenen.filter((e) => da.has(e.id)).map((e) => e.id), r2 = neu.ebenen.filter((e) => war.has(e.id)).map((e) => e.id);
  return r1.every((id, i) => id === r2[i]) ? aus : null;
}

/** Punkt der Vorlage im eigenen Maß der Ebene (Mitte 0, 0; ungedreht) */
export function hinein(m: Matrix, x: number, y: number): [number, number] {
  const dx = x - m[4], dy = y - m[5], t = m[0] * m[3] - m[1] * m[2];
  return [(m[3] * dx - m[2] * dy) / t, (-m[1] * dx + m[0] * dy) / t];
}
/** Oberste Ebene unter dieser Stelle. spiegel = das Spiegelbild wurde getroffen */
export function treffer(auto: AutoId, ebenen: readonly Ebene[], x: number, y: number, rand = 6): { e: LageEbene; spiegel: boolean } | null {
  for (let i = ebenen.length - 1; i >= 0; i--) {
    const e = ebenen[i];
    if (!hatLage(e) || !e.an || e.fest) continue;
    const l = lagen(auto, e);
    for (let k = 0; k < l.length; k++) { const [u, v] = hinein(l[k], x, y); if (Math.abs(u) <= e.b / 2 + rand && Math.abs(v) <= e.h / 2 + rand) return { e, spiegel: k === 1 }; }
  }
  return null;
}
/** Spiegelbild einer Lage als eigene Lage (wenn man am Auto das Spiegelbild anfasst, wird es zur Hauptseite) */
export function lageGespiegelt(auto: AutoId, e: LageEbene): Pick<Lage, "x" | "y" | "dreh" | "um"> {
  const lesbar = istLesbar(e), m = spiegelMatrix(auto, e, lesbar), um = lesbar ? e.um : !e.um, q = um ? -1 : 1;
  return { x: m[4], y: m[5], dreh: winkel((Math.atan2(m[1] * q, m[0] * q) * 180) / Math.PI), um };
}

/** Namen für die Ebenenliste, wenn niemand selbst einen vergeben hat */
export function ebenenName(e: Ebene): string {
  if (e.name.trim()) return e.name;
  if (e.art === "text") return e.text.trim() || "Text";
  if (e.art === "form") return FORMEN.find((f) => f[0] === e.form)![1];
  if (e.art === "muster") return `Muster: ${MUSTER.find((m) => m.id === e.muster)!.name}`;
  return { farbe: "Farbe", gsra: "GSRA-Design", bild: "Bild", logo: "GSRA-Logo", sticker: "Sticker" }[e.art];
}

/** Eckpunkte der Formen, Breite und Höhe je 1, Mitte 0; null = Kreis */
export const FORM_PUNKTE: Record<FormArt, [number, number][] | null> = {
  rechteck: [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]], kreis: null, streifen: [[-0.38, -0.5], [0.5, -0.5], [0.38, 0.5], [-0.5, 0.5]], dreieck: [[-0.5, 0.5], [0, -0.5], [0.5, 0.5]],
  blitz: [[0.14, -0.5], [-0.38, 0.08], [-0.03, 0.08], [-0.16, 0.5], [0.38, -0.12], [0.03, -0.12], [0.3, -0.5]],
  stern: Array.from({ length: 10 }, (_, i): [number, number] => { const r = i % 2 ? 0.2 : 0.5, w = (i * Math.PI) / 5 - Math.PI / 2; return [Math.cos(w) * r, Math.sin(w) * r]; }),
  pfeil: [[-0.5, 0], [-0.08, -0.5], [-0.08, -0.22], [0.5, -0.22], [0.5, 0.22], [-0.08, 0.22], [-0.08, 0.5]],
};
