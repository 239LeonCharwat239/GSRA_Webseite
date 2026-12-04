// Diagramme in der großen Ansicht (Wunsch 04.12.: „Gas und Bremse und Lenkung … dort langschieben, und das Auto bewegt
// sich mit“): Tempo, Gas, Bremse und Lenkung beider Runden übereinander, ein Strich zeigt die Stelle. Ziehen mit Maus
// oder Finger (oder Pfeiltasten) wählt die Stelle – die 3D-Ansicht fährt mit. Die Kurven werden einmal je Größe und
// Rundenpaar gezeichnet; beim Abspielen kommt nur der Strich dazu.
import { kurveKurz, type Kurve, type Spur } from "./analyse.ts";

type Zeile = { titel: string; einheit: string; werte: (s: Spur) => ArrayLike<number>; faktor: number; min?: number; max?: number; nulllinie?: boolean; gewicht: number };
const ZEILEN: Zeile[] = [
  { titel: "Tempo", einheit: "km/h", werte: (s) => s.v, faktor: 3.6, gewicht: 1.5 },
  { titel: "Gas", einheit: "%", werte: (s) => s.g, faktor: 100, min: 0, max: 100, gewicht: 1 },
  { titel: "Bremse", einheit: "%", werte: (s) => s.b, faktor: 100, min: 0, max: 100, gewicht: 1 },
  { titel: "Lenkung", einheit: "°", werte: (s) => s.l, faktor: 57.2958, nulllinie: true, gewicht: 1.15 },
];
const LINKS = 96; // Breite der Beschriftung (CSS-Pixel)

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

/** Bereich einer Zeile über beide Runden (feste Grenzen bei Gas/Bremse, sonst mit etwas Luft) */
export function bereichFuer(z: Zeile, a: ArrayLike<number>, b: ArrayLike<number>): { min: number; max: number } {
  if (z.min != null && z.max != null) return { min: z.min, max: z.max };
  let lo = Infinity, hi = -Infinity;
  for (const w of [a, b]) for (let i = 0; i < w.length; i++) { const v = w[i] * z.faktor; if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
  if (!Number.isFinite(lo)) return { min: 0, max: 1 };
  if (z.nulllinie) { const m = Math.max(Math.abs(lo), Math.abs(hi), 1); return { min: -m * 1.05, max: m * 1.05 }; }
  const luft = Math.max(1, (hi - lo) * 0.08);
  return { min: lo - luft, max: hi + luft };
}

export class SpurLeiste {
  private c: HTMLCanvasElement;
  private daten: { sr: Spur; sx: Spur; kurven: Kurve[]; farben: [string, string] } | null = null;
  private vorlage: HTMLCanvasElement | null = null;
  private vorlageFuer = "";
  private stelle = 0;
  private ziehen = false;
  /** Stelle gewählt (Raster mit Bruchteil) */
  onStelle: ((i: number) => void) | null = null;

  constructor(c: HTMLCanvasElement) {
    this.c = c;
    const melden = (e: PointerEvent) => {
      const d = this.daten;
      if (!d) return;
      const r = c.getBoundingClientRect();
      const n = d.sr.t.length - 1;
      const t = Math.max(0, Math.min(1, (e.clientX - r.left - LINKS) / Math.max(1, r.width - LINKS - 8)));
      this.onStelle?.(t * n);
    };
    c.addEventListener("pointerdown", (e) => {
      this.ziehen = true;
      c.setPointerCapture(e.pointerId);
      melden(e);
    });
    c.addEventListener("pointermove", (e) => { if (this.ziehen) melden(e); });
    const ende = () => { this.ziehen = false; };
    c.addEventListener("pointerup", ende);
    c.addEventListener("pointercancel", ende);
    c.addEventListener("keydown", (e) => {
      const n = this.daten ? this.daten.sr.t.length - 1 : 0;
      if (!n || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
      e.preventDefault();
      const schritt = (e.shiftKey ? 0.02 : 0.005) * n * (e.key === "ArrowLeft" ? -1 : 1);
      this.onStelle?.(Math.max(0, Math.min(n, this.stelle + schritt)));
    });
  }

  setzen(sr: Spur, sx: Spur, kurven: Kurve[], farben: [string, string]) {
    this.daten = { sr, sx, kurven, farben };
    this.vorlageFuer = "";
  }

  /** Kurven einmal je Größe und Rundenpaar vorzeichnen */
  private vorzeichnen(W: number, H: number, dpr: number): HTMLCanvasElement | null {
    const d = this.daten;
    if (!d) return null;
    const schluessel = `${W}x${H}@${dpr}`;
    if (this.vorlage && this.vorlageFuer === schluessel) return this.vorlage;
    const v = this.vorlage ?? document.createElement("canvas");
    v.width = Math.round(W * dpr);
    v.height = Math.round(H * dpr);
    const c = v.getContext("2d");
    if (!c) return null;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    const n = d.sr.t.length - 1, breite = W - LINKS - 8;
    const X = (i: number) => LINKS + (i / n) * breite;
    const summe = ZEILEN.reduce((s, z) => s + z.gewicht, 0);
    let y = 14;
    const hoehe = H - 18;
    // Kurven: dünne Striche mit Nummer oben
    c.font = "700 10px system-ui, sans-serif";
    c.textAlign = "center";
    for (const k of d.kurven) {
      const x = X(k.scheitel);
      c.strokeStyle = "rgba(255,255,255,0.07)";
      c.beginPath();
      c.moveTo(x, 12);
      c.lineTo(x, H - 4);
      c.stroke();
      c.fillStyle = "rgba(255,255,255,0.45)";
      c.fillText(kurveKurz(k), x, 10);
    }
    for (const z of ZEILEN) {
      const h = (hoehe * z.gewicht) / summe;
      const a = z.werte(d.sr), b = z.werte(d.sx);
      const { min, max } = bereichFuer(z, a, b);
      const Y = (w: number) => y + h - 3 - ((w * z.faktor - min) / (max - min || 1)) * (h - 6);
      c.fillStyle = "rgba(255,255,255,0.025)";
      c.fillRect(LINKS, y, breite, h - 2);
      if (z.nulllinie) {
        c.strokeStyle = "rgba(255,255,255,0.12)";
        c.beginPath();
        c.moveTo(LINKS, Y(0));
        c.lineTo(LINKS + breite, Y(0));
        c.stroke();
      }
      [a, b].forEach((w, k) => {
        c.strokeStyle = d.farben[k];
        c.globalAlpha = k === 0 ? 0.85 : 1;
        c.lineWidth = 1.4;
        c.beginPath();
        const schritt = Math.max(1, Math.floor(n / breite / 1.5));
        for (let i = 0; i <= n; i += schritt) (i ? c.lineTo(X(i), Y(w[i])) : c.moveTo(X(i), Y(w[i])));
        c.stroke();
        c.globalAlpha = 1;
      });
      c.fillStyle = "rgba(200,208,220,0.75)";
      c.textAlign = "left";
      c.font = "700 10px system-ui, sans-serif";
      c.fillText(z.titel.toUpperCase(), 8, y + 11);
      y += h;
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
    const n = d.sr.t.length - 1, breite = W - LINKS - 8, x = LINKS + (Math.max(0, Math.min(n, stelle)) / n) * breite;
    c.strokeStyle = "#ffffff";
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(x, 12);
    c.lineTo(x, H - 2);
    c.stroke();
    // Werte an der Stelle links neben dem Titel: Referenz (blau) und du (gelb)
    const summe = ZEILEN.reduce((s, z) => s + z.gewicht, 0);
    let y = 14;
    c.font = "700 11px system-ui, sans-serif";
    c.textAlign = "left";
    for (const z of ZEILEN) {
      const h = ((H - 18) * z.gewicht) / summe;
      const text = (s: Spur) => `${Math.round(wertBei(z.werte(s), stelle) * z.faktor)}`;
      c.fillStyle = d.farben[0];
      c.fillText(text(d.sr), 8, y + 25);
      c.fillStyle = d.farben[1];
      c.fillText(text(d.sx), 48, y + 25);
      y += h;
    }
    this.c.setAttribute("aria-valuenow", String(Math.round((stelle / n) * 100)));
    this.c.setAttribute("aria-valuetext", `${Math.round((stelle / n) * 100)} % der Runde`);
  }
}
