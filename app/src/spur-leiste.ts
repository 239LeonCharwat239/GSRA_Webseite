// Diagramme in der großen Ansicht (Wunsch 04.12.: „Gas und Bremse und Lenkung … dort langschieben, und das Auto bewegt
// sich mit“): Tempo, Gas, Bremse und Lenkung beider Runden übereinander, ein Strich zeigt die Stelle. Ziehen mit Maus
// oder Finger (oder Pfeiltasten) wählt die Stelle – die 3D-Ansicht fährt mit. Die Kurven werden einmal je Größe,
// Ausschnitt und Rundenpaar gezeichnet; beim Abspielen kommt nur der Strich dazu.
// Genauer hinschauen (Wunsch 04.12., „sehr wichtig“): Mausrad, Touchpad oder zwei Finger zoomen in die Zeitachse,
// Doppelklick zeigt wieder die ganze Runde; mit „Diagramme groß“ kommt die Zeile „Abstand“ dazu (Zeit hinter/vor der
// Referenz an jeder Stelle). Auf dem Handy rücken Name und Werte in eine Zeile (vorher überlappten sie).
// Hundertstel (Wunsch 05.12.: „noch immer in Zehntelsekunden … ich möchte das in Hundertstelsekunden analysiert haben“):
// Gezeichnet wird aus der feinen Fassung der Runden (alle Messwerte, 10× so dicht wie das Raster), man kann bis auf
// wenige Zehntelsekunden der Runde hineinzoomen, und unten läuft eine Zeitachse mit, die bis auf 0,01 s beschriftet.
// Mehr Messwerte (Wunsch 06.12.: „Gang ist noch nicht dabei – alle Daten des Autos mit einbringen“): dazu Gang (als
// Stufen), Längs-G (Bremsen/Beschleunigen, aus dem Tempo), Quer-G (Kurvenkraft, aus Fahrtrichtung und Tempo) und der
// Abstand – welche Zeilen zu sehen sind, wählt man über „Werte“ (gemerkt auf diesem Gerät).
import { feinVon, kurveKurz, type Kurve, type Spur } from "./analyse.ts";
import { stelleBeiZeit } from "./abspielen.ts";
import type { Punkt } from "./runden.ts";

export type ZeilenId = "tempo" | "gas" | "bremse" | "gang" | "lenkung" | "laengs" | "quer" | "abstand";
type Zeile = { id: ZeilenId; titel: string; einheit: string; werte: (s: Spur) => ArrayLike<number>; faktor: number; min?: number; max?: number; nulllinie?: boolean; gewicht: number; kurz?: string;
  /** aus beiden Runden zusammen (Abstand): ersetzt werte für die Vergleichsrunde, die Referenz ist dann die Nulllinie */
  paar?: boolean; stellen?: number; vorzeichen?: boolean;
  /** Gang: als Stufen zeichnen und nicht mitteln */
  stufen?: boolean;
  /** abgeleitete Werte (Längs-/Quer-G): beim Setzen einmal gerechnet */
  abgeleitet?: "laengs" | "quer";
  hilfe: string };
const ZEILEN: Zeile[] = [
  { id: "tempo", titel: "Tempo", einheit: "km/h", werte: (s) => s.v, faktor: 3.6, gewicht: 1.5, hilfe: "Geschwindigkeit in km/h" },
  { id: "gas", titel: "Gas", einheit: "%", werte: (s) => s.g, faktor: 100, min: 0, max: 100, gewicht: 1, hilfe: "Gaspedal in Prozent" },
  { id: "bremse", titel: "Bremse", einheit: "%", werte: (s) => s.b, faktor: 100, min: 0, max: 100, gewicht: 1, hilfe: "Bremspedal in Prozent" },
  { id: "gang", titel: "Gang", einheit: "", werte: (s) => s.gang, faktor: 1, gewicht: 0.8, stufen: true, hilfe: "Eingelegter Gang – wo du früher oder später schaltest" },
  { id: "lenkung", titel: "Lenkung", kurz: "Lenk.", einheit: "°", werte: (s) => s.l, faktor: 57.2958, nulllinie: true, gewicht: 1.15, hilfe: "Lenkradwinkel in Grad" },
  { id: "laengs", titel: "Längs-G", kurz: "Längs", einheit: "g", werte: (s) => s.v, faktor: 1, nulllinie: true, gewicht: 1, stellen: 1, vorzeichen: true, abgeleitet: "laengs",
    hilfe: "Verzögerung (−) und Beschleunigung (+) in g – zeigt, wie hart du bremst und wie gut das Auto herausbeschleunigt" },
  { id: "quer", titel: "Quer-G", kurz: "Quer", einheit: "g", werte: (s) => s.v, faktor: 1, min: 0, gewicht: 1, stellen: 1, abgeleitet: "quer",
    hilfe: "Kurvenkraft in g – wie viel Haftung du in der Kurve nutzt (aus Fahrtrichtung und Tempo; ältere Runden ohne Richtung: leer)" },
  { id: "abstand", titel: "Abstand", kurz: "Abst.", einheit: "s", werte: (s) => s.t, faktor: 1, nulllinie: true, gewicht: 1.3, stellen: 2, vorzeichen: true, paar: true,
    hilfe: "Zeit hinter (+) oder vor (−) der Referenz an jeder Stelle" },
];
/** Für die Auswahl „Werte“: Kennung, Name und Erklärung */
export const ZEILEN_WAHL: readonly { id: ZeilenId; titel: string; hilfe: string }[] = ZEILEN.map(({ id, titel, hilfe }) => ({ id, titel, hilfe }));
export const ZEILEN_STANDARD: readonly ZeilenId[] = ["tempo", "gas", "bremse", "gang", "lenkung"];
/** gespeicherte Auswahl lesen – Unbekanntes fällt weg, leer = Standard */
export function zeilenLesen(roh: unknown): ZeilenId[] {
  const ids = new Set(ZEILEN.map((z) => z.id));
  const liste = Array.isArray(roh) ? roh.filter((x): x is ZeilenId => typeof x === "string" && ids.has(x as ZeilenId)) : [];
  return liste.length ? [...new Set(liste)] : [...ZEILEN_STANDARD];
}

const G = 9.81;
/** Längsbeschleunigung in g je Stelle aus Tempo und Zeit (über mindestens 0,2 s gemittelt, sonst rauscht es) */
export function laengsG(s: Spur): Float64Array {
  const n = s.t.length - 1;
  const aus = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) {
    let a = i, b = i;
    while ((s.t[b] - s.t[a] < 0.2) && (a > 0 || b < n) && b - a < 400) { if (a > 0) a--; if (b < n) b++; }
    const dt = s.t[b] - s.t[a];
    aus[i] = dt > 0.02 ? (s.v[b] - s.v[a]) / dt / G : 0;
  }
  return aus;
}

/** Querbeschleunigung (Betrag) in g auf n+1 Stellen aus Fahrtrichtung und Tempo der Messpunkte; ohne Richtung NaN */
export function querG(punkte: readonly Punkt[], n: number): Float64Array {
  const aus = new Float64Array(n + 1).fill(Number.NaN);
  if (punkte.length < 12) return aus;
  const w = 4;
  const q: { a: number; g: number }[] = [];
  for (let i = w; i < punkte.length - w; i++) {
    const p = punkte[i - w], r = punkte[i + w], m = punkte[i];
    const dt = r.t - p.t;
    if (!Number.isFinite(p.r) || !Number.isFinite(r.r) || !(dt > 0.02 && dt < 1)) continue;
    let d = (r.r - p.r) % (2 * Math.PI);
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    q.push({ a: m.a, g: Math.min(6, Math.abs((d / dt) * m.v) / G) });
  }
  if (q.length < 2) return aus;
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const a = i / n;
    if (a < q[0].a || a > q[q.length - 1].a) continue;
    while (j < q.length - 2 && q[j + 1].a < a) j++;
    const x = q[j], y = q[j + 1];
    // Lücke (fehlende Richtung über mehr als 2 % der Runde): leer lassen statt quer durchzuziehen
    if (y.a - x.a > 0.02) continue;
    const f = y.a > x.a ? Math.min(1, Math.max(0, (a - x.a) / (y.a - x.a))) : 0;
    aus[i] = x.g + (y.g - x.g) * f;
  }
  return aus;
}
const LINKS = 96; // Breite der Beschriftung (CSS-Pixel)
// flache Zeilen (Handy): Name und beide Werte nebeneinander in einer Zeile
const FLACH_WERT1 = 44, FLACH_WERT2 = 70;
/** kleinster Ausschnitt: 0,3 % der Runde (≈ 15 m bei 5 km, eine gute Zehntelsekunde bei Tempo) */
export const MIN_AUSSCHNITT = 0.003;
/** Höhe der Zeitachse unten (CSS-Pixel) */
const ACHSE = 13;
const ZEIT_SCHRITTE = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 30, 60];

/** Abstand der Zeitmarken: so fein wie möglich, aber mindestens „abstandPx“ Pixel auseinander */
export function zeitSchritt(spanneS: number, breitePx: number, abstandPx = 64): number {
  if (!(spanneS > 0) || !(breitePx > 0)) return 60;
  return ZEIT_SCHRITTE.find((s) => (s / spanneS) * breitePx >= abstandPx) ?? 60;
}

/** Zeitmarke „1:23,45“ – Nachkommastellen passend zum Abstand der Marken (0,01 s → zwei Stellen) */
export function zeitMarke(t: number, schritt: number): string {
  const stellen = schritt < 0.1 ? 2 : schritt < 1 ? 1 : 0;
  const r = Math.round(Math.max(0, t) * 10 ** stellen) / 10 ** stellen; // 59,999 → 1:00,00 statt 0:60,00
  const m = Math.floor(r / 60);
  const s = (r - m * 60).toFixed(stellen).padStart(stellen ? 3 + stellen : 2, "0").replace(".", ",");
  return `${m}:${s}`;
}

/** Wert an einer Raster-Stelle mit Bruchteil */
export function wertBei(w: ArrayLike<number>, i: number): number {
  const n = w.length - 1;
  const g = Math.max(0, Math.min(n, i)), a = Math.floor(g), b = Math.min(n, a + 1);
  return w[a] + (w[b] - w[a]) * (g - a);
}

/** Gang an einer Raster-Stelle: nicht mitteln (zwischen 0 und 3 käme sonst „1“ heraus) – während des Schaltens meldet
 *  iRacing kurz 0 (Leerlauf), dann gilt der Gang davor */
export function gangBei(w: ArrayLike<number>, i: number): number {
  const n = w.length - 1;
  let k = Math.max(0, Math.min(n, Math.round(i)));
  for (let schritt = 0; schritt < 8 && w[k] === 0 && k > 0; schritt++) k--;
  return Math.round(w[k]);
}

/** Bereich einer Zeile über beide Runden (feste Grenzen bei Gas/Bremse, sonst mit etwas Luft) – nur im Ausschnitt */
export function bereichFuer(z: Pick<Zeile, "min" | "max" | "faktor" | "nulllinie" | "stellen">, a: ArrayLike<number>, b: ArrayLike<number>, von = 0, bis = Infinity): { min: number; max: number } {
  if (z.min != null && z.max != null) return { min: z.min, max: z.max };
  let lo = Infinity, hi = -Infinity;
  for (const w of [a, b]) {
    const ende = Math.min(w.length - 1, Math.ceil(bis));
    for (let i = Math.max(0, Math.floor(von)); i <= ende; i++) { const v = w[i] * z.faktor; if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
  }
  if (!Number.isFinite(lo)) return { min: z.min ?? 0, max: z.max ?? 1 };
  if (z.nulllinie) { const m = Math.max(Math.abs(lo), Math.abs(hi), z.faktor === 1 ? 0.05 : 1); return { min: -m * 1.05, max: m * 1.05 }; }
  // g-Werte (eine Nachkommastelle) brauchen feine Luft, km/h und Gänge eine ganze Einheit
  const luft = Math.max(z.stellen ? 0.05 : 1, (hi - lo) * 0.08);
  return { min: z.min ?? lo - luft, max: z.max ?? hi + luft };
}

/** Ausschnitt der Zeitachse zoomen: um die Stelle „mitte“ (Raster) mit dem Faktor (> 1 = näher), innerhalb 0…n */
export function ausschnittZoomen(a: { von: number; bis: number }, n: number, mitte: number, faktor: number): { von: number; bis: number } {
  const breite = Math.max(n * MIN_AUSSCHNITT, Math.min(n, (a.bis - a.von) / Math.max(0.05, faktor)));
  const anteil = a.bis > a.von ? (mitte - a.von) / (a.bis - a.von) : 0.5;
  let von = mitte - anteil * breite;
  von = Math.max(0, Math.min(n - breite, von));
  return { von, bis: von + breite };
}

/** Ausschnitt so verschieben, dass die Stelle sichtbar bleibt (beim Abspielen) */
export function ausschnittFolgen(a: { von: number; bis: number }, n: number, stelle: number): { von: number; bis: number } {
  const b = a.bis - a.von;
  if (stelle >= a.von + b * 0.04 && stelle <= a.bis - b * 0.04) return a;
  const von = Math.max(0, Math.min(n - b, stelle - b * 0.25));
  return { von, bis: von + b };
}

export class SpurLeiste {
  private c: HTMLCanvasElement;
  /** sr/sx auf dem Raster (Stellen, Ausschnitt), fr/fx fein (f Punkte je Raster-Punkt) zum Zeichnen und Ablesen */
  private daten: { sr: Spur; sx: Spur; fr: Spur; fx: Spur; f: number; kurven: Kurve[]; farben: [string, string]; abstand: ArrayLike<number>;
    laengs: [Float64Array, Float64Array]; quer: [Float64Array, Float64Array] } | null = null;
  /** gewählte Zeilen („Werte“); Abstand kommt bei „Diagramme größer“ immer dazu */
  sichtbar: ZeilenId[] = [...ZEILEN_STANDARD];
  private vorlage: HTMLCanvasElement | null = null;
  private vorlageFuer = "";
  private stelle = 0;
  private ziehen = false;
  private finger = new Map<number, number>();
  private pinch = 0;
  /** sichtbarer Ausschnitt (Raster); null = ganze Runde */
  ausschnitt: { von: number; bis: number } | null = null;
  /** mit Zeile „Abstand“ (Diagramme groß) */
  mitAbstand = false;
  /** Stelle gewählt (Raster mit Bruchteil) */
  onStelle: ((i: number) => void) | null = null;
  /** Ausschnitt geändert (z. B. neu zeichnen) */
  onAusschnitt: (() => void) | null = null;

  constructor(c: HTMLCanvasElement) {
    this.c = c;
    const stelleBei = (clientX: number) => {
      const d = this.daten;
      if (!d) return null;
      const r = c.getBoundingClientRect();
      const links = this.links(r.width);
      const t = Math.max(0, Math.min(1, (clientX - r.left - links) / Math.max(1, r.width - links - 8)));
      const { von, bis } = this.bereich();
      return von + t * (bis - von);
    };
    const melden = (e: PointerEvent) => {
      const i = stelleBei(e.clientX);
      if (i != null) this.onStelle?.(i);
    };
    let letzterTipp = { zeit: 0, x: 0 };
    c.addEventListener("pointerdown", (e) => {
      // zweimal schnell tippen (Finger) = ganze Runde – nicht jedes Handy meldet dafür einen Doppelklick
      if (e.pointerType === "touch" && this.finger.size === 0) {
        if (e.timeStamp - letzterTipp.zeit < 320 && Math.abs(e.clientX - letzterTipp.x) < 30 && this.ausschnitt) {
          letzterTipp = { zeit: 0, x: 0 };
          this.ausschnittSetzen(null);
          return;
        }
        letzterTipp = { zeit: e.timeStamp, x: e.clientX };
      }
      this.finger.set(e.pointerId, e.clientX);
      c.setPointerCapture(e.pointerId);
      if (this.finger.size === 2) {
        // zwei Finger: zoomen statt ziehen
        this.ziehen = false;
        const [a, b] = [...this.finger.values()];
        this.pinch = Math.abs(a - b);
        return;
      }
      this.ziehen = true;
      melden(e);
    });
    c.addEventListener("pointermove", (e) => {
      if (!this.finger.has(e.pointerId)) return;
      this.finger.set(e.pointerId, e.clientX);
      if (this.finger.size === 2 && this.pinch > 0) {
        const [a, b] = [...this.finger.values()];
        const d = Math.abs(a - b);
        const mitte = stelleBei((a + b) / 2);
        if (d > 10 && mitte != null) this.zoomen(mitte, d / this.pinch);
        this.pinch = d;
        return;
      }
      if (this.ziehen) melden(e);
    });
    const ende = (e: PointerEvent) => {
      this.finger.delete(e.pointerId);
      if (this.finger.size < 2) this.pinch = 0;
      if (!this.finger.size) this.ziehen = false;
    };
    c.addEventListener("pointerup", ende);
    c.addEventListener("pointercancel", ende);
    // Mausrad, Touchpad (zwei Finger schieben = Strg + Rad): in die Zeitachse zoomen; waagerecht schieben = verschieben
    c.addEventListener("wheel", (e) => {
      if (!this.daten) return;
      e.preventDefault();
      const zeile = e.deltaMode === 1 ? 16 : 1;
      const mitte = stelleBei(e.clientX) ?? this.stelle;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.ctrlKey) {
        const { von, bis } = this.bereich(), n = this.daten.sr.t.length - 1;
        const r = c.getBoundingClientRect();
        const dx = (e.deltaX * zeile * (bis - von)) / Math.max(50, r.width);
        const neuVon = Math.max(0, Math.min(n - (bis - von), von + dx));
        this.ausschnittSetzen({ von: neuVon, bis: neuVon + (bis - von) });
        return;
      }
      this.zoomen(mitte, Math.exp(-e.deltaY * zeile * (e.ctrlKey ? 0.01 : 0.0018)));
    }, { passive: false });
    c.addEventListener("dblclick", () => this.ausschnittSetzen(null));
    c.addEventListener("keydown", (e) => {
      const n = this.daten ? this.daten.sr.t.length - 1 : 0;
      if (!n) return;
      if (e.key === "+" || e.key === "-") {
        e.preventDefault();
        this.zoomen(this.stelle, e.key === "+" ? 1.5 : 1 / 1.5);
        return;
      }
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      const { von, bis } = this.bereich();
      const schritt = (e.shiftKey ? 0.02 : 0.005) * (bis - von) * (e.key === "ArrowLeft" ? -1 : 1);
      this.onStelle?.(Math.max(0, Math.min(n, this.stelle + schritt)));
    });
  }

  private links(_w: number) {
    return LINKS;
  }

  private bereich(): { von: number; bis: number } {
    const n = this.daten ? this.daten.sr.t.length - 1 : 1;
    return this.ausschnitt ?? { von: 0, bis: n };
  }

  private zoomen(mitte: number, faktor: number) {
    const d = this.daten;
    if (!d) return;
    const n = d.sr.t.length - 1;
    const neu = ausschnittZoomen(this.bereich(), n, mitte, faktor);
    this.ausschnittSetzen(neu.bis - neu.von >= n * 0.999 ? null : neu);
  }

  ausschnittSetzen(a: { von: number; bis: number } | null) {
    this.ausschnitt = a;
    this.onAusschnitt?.();
  }

  /** punkte = Messpunkte beider Runden (für Quer-G aus der Fahrtrichtung) */
  setzen(sr: Spur, sx: Spur, kurven: Kurve[], farben: [string, string], punkte?: [readonly Punkt[], readonly Punkt[]]) {
    const a = feinVon(sr), b = feinVon(sx);
    const f = a.f === b.f ? a.f : 1;
    const fr = f > 1 ? a.s : sr, fx = f > 1 ? b.s : sx;
    const n = fr.t.length - 1;
    const leer = () => new Float64Array(n + 1).fill(Number.NaN);
    this.daten = {
      sr, sx, fr, fx, f, kurven, farben,
      abstand: Float64Array.from(fx.t, (t, i) => t - fr.t[Math.min(i, fr.t.length - 1)]),
      laengs: [laengsG(fr), laengsG(fx)],
      quer: punkte ? [querG(punkte[0], n), querG(punkte[1], n)] : [leer(), leer()],
    };
    this.nullen = new Float64Array(fr.t.length);
    this.ausschnitt = null;
    this.vorlageFuer = "";
  }
  private nullen = new Float64Array(0);

  private zeilen(): Zeile[] {
    const an = new Set<ZeilenId>(this.sichtbar);
    if (this.mitAbstand) an.add("abstand");
    const liste = ZEILEN.filter((z) => an.has(z.id));
    return liste.length ? liste : ZEILEN.filter((z) => ZEILEN_STANDARD.includes(z.id));
  }
  /** Werte einer Zeile in der feinen Fassung (Index = Raster-Stelle × f) */
  private reihen(z: Zeile): [ArrayLike<number>, ArrayLike<number>] {
    const d = this.daten!;
    // Abstand: Referenz = Nulllinie, du = Abstand
    if (z.paar) return [this.nullen, d.abstand];
    if (z.abgeleitet) return d[z.abgeleitet];
    return [z.werte(d.fr), z.werte(d.fx)];
  }

  /** Kurven einmal je Größe, Ausschnitt und Rundenpaar vorzeichnen */
  private vorzeichnen(W: number, H: number, dpr: number): HTMLCanvasElement | null {
    const d = this.daten;
    if (!d) return null;
    const { von, bis } = this.bereich();
    const zeilen = this.zeilen();
    const schluessel = `${W}x${H}@${dpr}|${von.toFixed(2)}-${bis.toFixed(2)}|${zeilen.map((z) => z.id).join(",")}`;
    if (this.vorlage && this.vorlageFuer === schluessel) return this.vorlage;
    const v = this.vorlage ?? document.createElement("canvas");
    v.width = Math.round(W * dpr);
    v.height = Math.round(H * dpr);
    const c = v.getContext("2d");
    if (!c) return null;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    const links = this.links(W), breite = W - links - 8;
    const X = (i: number) => links + ((i - von) / (bis - von)) * breite;
    const summe = zeilen.reduce((s, z) => s + z.gewicht, 0);
    let y = 14;
    const hoehe = H - 18 - ACHSE;
    // Kurven: dünne Striche mit Nummer oben – Nummern, die sich berühren würden, entfallen
    c.font = "700 10px system-ui, sans-serif";
    c.textAlign = "center";
    let letzteRechts = -Infinity;
    for (const k of d.kurven) {
      if (k.scheitel < von || k.scheitel > bis) continue;
      const x = X(k.scheitel);
      c.strokeStyle = "rgba(255,255,255,0.07)";
      c.beginPath();
      c.moveTo(x, 12);
      c.lineTo(x, H - 4 - ACHSE);
      c.stroke();
      const text = kurveKurz(k), w = c.measureText(text).width;
      if (x - w / 2 < letzteRechts + 4) continue;
      c.fillStyle = "rgba(255,255,255,0.45)";
      c.fillText(text, x, 10);
      letzteRechts = x + w / 2;
    }
    // fein: Index j = Raster-Stelle × f
    const f = d.f;
    const a0 = Math.max(0, Math.floor(von * f)), a1 = Math.min(d.fr.t.length - 1, Math.ceil(bis * f));
    const XF = (j: number) => X(j / f);
    for (const z of zeilen) {
      const h = (hoehe * z.gewicht) / summe;
      const [a, b] = this.reihen(z);
      const { min, max } = bereichFuer(z, a, b, von * f, bis * f);
      const Y = (w: number) => y + h - 3 - ((w * z.faktor - min) / (max - min || 1)) * (h - 6);
      c.fillStyle = "rgba(255,255,255,0.025)";
      c.fillRect(links, y, breite, h - 2);
      if (z.nulllinie) {
        c.strokeStyle = "rgba(255,255,255,0.12)";
        c.beginPath();
        c.moveTo(links, Y(0));
        c.lineTo(links + breite, Y(0));
        c.stroke();
      }
      c.save();
      c.beginPath();
      c.rect(links, y - 1, breite, h);
      c.clip();
      [a, b].forEach((w, k) => {
        if (z.paar && k === 0) return; // Referenz = Nulllinie
        c.strokeStyle = z.paar ? "#ffcc00" : d.farben[k];
        c.globalAlpha = k === 0 ? 0.85 : 1;
        c.lineWidth = 1.4;
        c.beginPath();
        const schritt = Math.max(1, Math.floor((a1 - a0) / breite / 1.5));
        if (z.stufen) {
          // Gang: waagerecht bis zum Schaltpunkt, dann senkrecht (der kurze Leerlauf beim Schalten zählt zum Gang davor)
          let vorY = 0;
          for (let j = a0; j <= a1; j += schritt) {
            const yy = Y(gangBei(w, j));
            if (j === a0) c.moveTo(XF(j), yy);
            else { c.lineTo(XF(j), vorY); c.lineTo(XF(j), yy); }
            vorY = yy;
          }
        } else {
          // Lücken (z. B. Quer-G ohne Fahrtrichtung) unterbrechen die Linie
          let offen = false;
          for (let j = a0; j <= a1; j += schritt) {
            const yy = Y(w[j]);
            if (!Number.isFinite(yy)) { offen = false; continue; }
            if (offen) c.lineTo(XF(j), yy);
            else { c.moveTo(XF(j), yy); offen = true; }
          }
        }
        c.stroke();
        c.globalAlpha = 1;
      });
      c.restore();
      // Titel: in hohen Zeilen oben links, in flachen (Handy) klein in der Mitte der Zeile – Werte daneben (siehe zeichnen)
      c.fillStyle = "rgba(200,208,220,0.75)";
      c.textAlign = "left";
      const flach = h < 30;
      c.font = `700 ${flach ? 9 : 10}px system-ui, sans-serif`;
      c.fillText((flach ? z.kurz ?? z.titel : z.titel).toUpperCase(), flach ? 4 : 8, flach ? y + Math.min(h - 3, h / 2 + 4) : y + 11);
      y += h;
    }
    // Zeitachse unten (Zeit deiner Runde): Marken so fein, wie der Ausschnitt es zulässt – bis auf 0,01 s
    const yAchse = H - 3;
    const t0 = wertBei(d.fx.t, von * f), t1 = wertBei(d.fx.t, bis * f);
    const schrittS = zeitSchritt(t1 - t0, breite);
    c.font = "600 9.5px system-ui, sans-serif";
    c.textAlign = "center";
    let letzteMarke = -Infinity;
    for (let k = Math.ceil(t0 / schrittS - 1e-9); k * schrittS <= t1 + 1e-9 && k - Math.ceil(t0 / schrittS) < 400; k++) {
      const x = XF(stelleBeiZeit(d.fx, k * schrittS));
      const text = zeitMarke(k * schrittS, schrittS), w = c.measureText(text).width;
      c.strokeStyle = "rgba(255,255,255,0.18)";
      c.beginPath();
      c.moveTo(x, H - ACHSE - 4);
      c.lineTo(x, H - ACHSE + 1);
      c.stroke();
      if (x - w / 2 < letzteMarke + 6 || x - w / 2 < links || x + w / 2 > W - 2) continue;
      c.fillStyle = "rgba(200,208,220,0.7)";
      c.fillText(text, x, yAchse);
      letzteMarke = x + w / 2;
    }
    // links neben der Achse: Zoom-Stufe (gelb) bzw. was die Achse zeigt
    c.textAlign = "left";
    c.font = "700 9px system-ui, sans-serif";
    if (this.ausschnitt) {
      c.fillStyle = "rgba(255,204,0,0.9)";
      c.fillText(`ZOOM ${Math.round(((d.sr.t.length - 1) / (bis - von)) * 10) / 10}×`.replace(".", ","), 8, yAchse);
    } else {
      c.fillStyle = "rgba(200,208,220,0.55)";
      c.fillText("ZEIT (DU)", 8, yAchse);
    }
    this.vorlage = v;
    this.vorlageFuer = schluessel;
    return v;
  }

  /** Neu zeichnen mit dem Strich an der Stelle (Raster mit Bruchteil) */
  zeichnen(stelle: number) {
    const d = this.daten;
    const W = this.c.clientWidth, H = this.c.clientHeight;
    if (!d || W < 50 || H < 40) return;
    this.stelle = stelle;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (this.c.width !== Math.round(W * dpr) || this.c.height !== Math.round(H * dpr)) {
      this.c.width = Math.round(W * dpr);
      this.c.height = Math.round(H * dpr);
    }
    const c = this.c.getContext("2d");
    const v = this.vorzeichnen(W, H, dpr);
    if (!c || !v) return;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.c.width, this.c.height);
    c.drawImage(v, 0, 0);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = d.sr.t.length - 1, links = this.links(W), breite = W - links - 8;
    const { von, bis } = this.bereich();
    if (stelle >= von && stelle <= bis) {
      const x = links + ((stelle - von) / (bis - von)) * breite;
      c.strokeStyle = "#ffffff";
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(x, 12);
      c.lineTo(x, H - ACHSE - 2);
      c.stroke();
    }
    // Werte an der Stelle: Referenz (blau) und du (gelb) – in flachen Zeilen neben dem Titel, sonst darunter
    const zeilen = this.zeilen();
    const summe = zeilen.reduce((s, z) => s + z.gewicht, 0);
    let y = 14;
    for (const z of zeilen) {
      const h = ((H - 18 - ACHSE) * z.gewicht) / summe;
      const flach = h < 30;
      const [a, b] = this.reihen(z);
      const text = (w: ArrayLike<number>) => {
        if (z.stufen) {
          const g = gangBei(w, stelle * d.f);
          return g === 0 ? "N" : g < 0 ? "R" : String(g);
        }
        const wert = wertBei(w, stelle * d.f) * z.faktor;
        if (!Number.isFinite(wert)) return "–";
        return z.stellen ? `${z.vorzeichen && wert > 0 ? "+" : ""}${wert.toFixed(z.stellen).replace(".", ",")}` : `${Math.round(wert)}`;
      };
      c.font = `700 ${flach ? 10 : 11}px system-ui, sans-serif`;
      c.textAlign = "left";
      const yText = flach ? y + Math.min(h - 3, h / 2 + 4) : y + 25;
      if (z.paar) {
        c.fillStyle = "#ffcc00";
        c.fillText(text(b), flach ? FLACH_WERT1 : 8, yText);
      } else {
        c.fillStyle = d.farben[0];
        c.fillText(text(a), flach ? FLACH_WERT1 : 8, yText);
        c.fillStyle = d.farben[1];
        c.fillText(text(b), flach ? FLACH_WERT2 : 48, yText);
      }
      y += h;
    }
    this.c.setAttribute("aria-valuenow", String(Math.round((stelle / n) * 100)));
    this.c.setAttribute("aria-valuetext", `${Math.round((stelle / n) * 100)} % der Runde`);
  }
}
