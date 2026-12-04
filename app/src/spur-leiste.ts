// Diagramme in der großen Ansicht (Wunsch 04.12.: „Gas und Bremse und Lenkung … dort langschieben, und das Auto bewegt
// sich mit“): Tempo, Gas, Bremse und Lenkung beider Runden übereinander, ein Strich zeigt die Stelle. Ziehen mit Maus
// oder Finger (oder Pfeiltasten) wählt die Stelle – die 3D-Ansicht fährt mit. Die Kurven werden einmal je Größe,
// Ausschnitt und Rundenpaar gezeichnet; beim Abspielen kommt nur der Strich dazu.
// Genauer hinschauen (Wunsch 04.12., „sehr wichtig“): Mausrad, Touchpad oder zwei Finger zoomen in die Zeitachse,
// Doppelklick zeigt wieder die ganze Runde; mit „Diagramme groß“ kommt die Zeile „Abstand“ dazu (Zeit hinter/vor der
// Referenz an jeder Stelle). Auf dem Handy rücken Name und Werte in eine Zeile (vorher überlappten sie).
import { kurveKurz, type Kurve, type Spur } from "./analyse.ts";

type Zeile = { titel: string; einheit: string; werte: (s: Spur) => ArrayLike<number>; faktor: number; min?: number; max?: number; nulllinie?: boolean; gewicht: number; kurz?: string;
  /** aus beiden Runden zusammen (Abstand): ersetzt werte für die Vergleichsrunde, die Referenz ist dann die Nulllinie */
  paar?: (sr: Spur, sx: Spur) => ArrayLike<number>; stellen?: number };
const ZEILEN: Zeile[] = [
  { titel: "Tempo", einheit: "km/h", werte: (s) => s.v, faktor: 3.6, gewicht: 1.5 },
  { titel: "Gas", einheit: "%", werte: (s) => s.g, faktor: 100, min: 0, max: 100, gewicht: 1 },
  { titel: "Bremse", einheit: "%", werte: (s) => s.b, faktor: 100, min: 0, max: 100, gewicht: 1 },
  { titel: "Lenkung", kurz: "Lenk.", einheit: "°", werte: (s) => s.l, faktor: 57.2958, nulllinie: true, gewicht: 1.15 },
];
/** Abstand zur Referenz je Stelle (Sekunden, + = du liegst zurück) */
const ABSTAND: Zeile = { titel: "Abstand", kurz: "Abst.", einheit: "s", werte: (s) => s.t, faktor: 1, nulllinie: true, gewicht: 1.3, stellen: 2,
  paar: (sr, sx) => Float64Array.from(sx.t, (t, i) => t - sr.t[Math.min(i, sr.t.length - 1)]) };
const LINKS = 96; // Breite der Beschriftung (CSS-Pixel)
// flache Zeilen (Handy): Name und beide Werte nebeneinander in einer Zeile
const FLACH_WERT1 = 44, FLACH_WERT2 = 70;
/** kleinster Ausschnitt: 2 % der Runde (≈ 100 m bei 5 km) */
export const MIN_AUSSCHNITT = 0.02;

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
export function bereichFuer(z: Pick<Zeile, "min" | "max" | "faktor" | "nulllinie">, a: ArrayLike<number>, b: ArrayLike<number>, von = 0, bis = Infinity): { min: number; max: number } {
  if (z.min != null && z.max != null) return { min: z.min, max: z.max };
  let lo = Infinity, hi = -Infinity;
  for (const w of [a, b]) {
    const ende = Math.min(w.length - 1, Math.ceil(bis));
    for (let i = Math.max(0, Math.floor(von)); i <= ende; i++) { const v = w[i] * z.faktor; if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
  }
  if (!Number.isFinite(lo)) return { min: 0, max: 1 };
  if (z.nulllinie) { const m = Math.max(Math.abs(lo), Math.abs(hi), z.faktor === 1 ? 0.05 : 1); return { min: -m * 1.05, max: m * 1.05 }; }
  const luft = Math.max(1, (hi - lo) * 0.08);
  return { min: lo - luft, max: hi + luft };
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
  private daten: { sr: Spur; sx: Spur; kurven: Kurve[]; farben: [string, string]; abstand: ArrayLike<number> } | null = null;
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

  setzen(sr: Spur, sx: Spur, kurven: Kurve[], farben: [string, string]) {
    this.daten = { sr, sx, kurven, farben, abstand: ABSTAND.paar!(sr, sx) };
    this.ausschnitt = null;
    this.vorlageFuer = "";
  }

  private zeilen(): Zeile[] {
    return this.mitAbstand ? [...ZEILEN, ABSTAND] : ZEILEN;
  }
  private reihen(z: Zeile): [ArrayLike<number>, ArrayLike<number>] {
    const d = this.daten!;
    // Abstand: Referenz = Nulllinie, du = Abstand
    return z.paar ? [new Float64Array(d.abstand.length), d.abstand] : [z.werte(d.sr), z.werte(d.sx)];
  }

  /** Kurven einmal je Größe, Ausschnitt und Rundenpaar vorzeichnen */
  private vorzeichnen(W: number, H: number, dpr: number): HTMLCanvasElement | null {
    const d = this.daten;
    if (!d) return null;
    const { von, bis } = this.bereich();
    const zeilen = this.zeilen();
    const schluessel = `${W}x${H}@${dpr}|${von.toFixed(2)}-${bis.toFixed(2)}|${zeilen.length}`;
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
    const hoehe = H - 18;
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
      c.lineTo(x, H - 4);
      c.stroke();
      const text = kurveKurz(k), w = c.measureText(text).width;
      if (x - w / 2 < letzteRechts + 4) continue;
      c.fillStyle = "rgba(255,255,255,0.45)";
      c.fillText(text, x, 10);
      letzteRechts = x + w / 2;
    }
    const a0 = Math.max(0, Math.floor(von)), a1 = Math.min(d.sr.t.length - 1, Math.ceil(bis));
    for (const z of zeilen) {
      const h = (hoehe * z.gewicht) / summe;
      const [a, b] = this.reihen(z);
      const { min, max } = bereichFuer(z, a, b, von, bis);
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
        for (let i = a0; i <= a1; i += schritt) (i === a0 ? c.moveTo(X(i), Y(w[i])) : c.lineTo(X(i), Y(w[i])));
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
    // Ausschnitt: kleiner Hinweis unten rechts – auf dunklem Grund, damit er keine Linie kreuzt; schmal nur die Zahl
    if (this.ausschnitt) {
      const faktor = `${Math.round((d.sr.t.length - 1) / (bis - von) * 10) / 10}×`.replace(".", ",");
      const text = W < 520 ? `Zoom ${faktor} · 2× tippen = alles` : `Zoom ${faktor} · Doppelklick = ganze Runde`;
      c.font = "600 10px system-ui, sans-serif";
      c.textAlign = "right";
      const tw = c.measureText(text).width;
      c.fillStyle = "rgba(11,13,18,0.82)";
      c.fillRect(W - 14 - tw, H - 15, tw + 8, 14);
      c.fillStyle = "rgba(255,204,0,0.9)";
      c.fillText(text, W - 10, H - 4);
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
      c.lineTo(x, H - 2);
      c.stroke();
    }
    // Werte an der Stelle: Referenz (blau) und du (gelb) – in flachen Zeilen neben dem Titel, sonst darunter
    const zeilen = this.zeilen();
    const summe = zeilen.reduce((s, z) => s + z.gewicht, 0);
    let y = 14;
    for (const z of zeilen) {
      const h = ((H - 18) * z.gewicht) / summe;
      const flach = h < 30;
      const [a, b] = this.reihen(z);
      const text = (w: ArrayLike<number>) => {
        const wert = wertBei(w, stelle) * z.faktor;
        return z.stellen ? `${wert > 0 ? "+" : ""}${wert.toFixed(z.stellen).replace(".", ",")}` : `${Math.round(wert)}`;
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
