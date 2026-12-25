// Runde als Video: Einblendungen über der 3D-Ansicht und der Abspann. Gezeichnet wird nur mit fillText auf die Leinwand
// (kein HTML aus Daten), alle Texte werden gekürzt. Keine Namen – auch nicht der eigene –, keine Konto-Daten.
// Maße in Zeichenpunkten: quer 1280 × 720, hochkant 720 × 1280 (video-plan.ts). Die Minikarte oben rechts malt die Szene.

import { messfarben, mitDeckkraft } from "./farbsehen.ts";
import { diffText, kuerzen, umbrechen, zeitText } from "./teilen-bild.ts";
import type { VideoFormat } from "./video-plan.ts";

export type Flaeche = { x: number; y: number; w: number; h: number };
export type VideoKopf = {
  strecke: string | null; fahrzeug: string | null;
  /** „Kurve 4“ bei einem Kurven-Clip, null = ganze Runde */
  stueck: string | null;
  logo: HTMLImageElement | null;
};
export type VideoStand = {
  /** Sekunden seit der Linie und Anteil der Runde (0 … 1) */
  zeit: number; anteil: number;
  /** Abstand zur Referenz an dieser Stelle (+ = dahinter); null = ohne Referenz */
  abstand: number | null;
  /** Tempo in der gewählten Einheit, Gang als Text */
  tempo: number; einheit: string; gang: string;
  gas: Array<number | null>; bremse: Array<number | null>;
  kurve: { text: string; diff: number | null; vorbei: boolean } | null;
};
export type VideoErgebnis = {
  /** Rundenzeiten; refZeit null = ohne Referenz */
  duZeit: number; refZeit: number | null;
  /** Kurven-Clip: Zeitunterschied in dieser Kurve */
  kurveDiff: number | null;
};

const LEISE = "#aab1bd", GRUND = "rgba(8, 11, 16, 0.78)", RAND = "rgba(255, 255, 255, 0.12)";
const HOCH_UNTEN = 210; // hochkant liegt unten die Bedienung der Kurzvideo-Apps

/** Wo die Einblendungen liegen – die Szene hält dort Schilder und Kurvennummern frei */
export function videoFlaechen(format: VideoFormat): { kopf: Flaeche; zeit: Flaeche; werte: Flaeche; kurve: Flaeche } {
  return format === "quer"
    ? { kopf: { x: 24, y: 22, w: 560, h: 66 }, zeit: { x: 24, y: 588, w: 300, h: 104 }, werte: { x: 856, y: 588, w: 400, h: 104 }, kurve: { x: 24, y: 532, w: 400, h: 52 } }
    : { kopf: { x: 20, y: 30, w: 520, h: 66 }, zeit: { x: 20, y: 1280 - HOCH_UNTEN - 104, w: 290, h: 104 }, werte: { x: 322, y: 1280 - HOCH_UNTEN - 104, w: 378, h: 104 }, kurve: { x: 20, y: 1280 - HOCH_UNTEN - 160, w: 400, h: 52 } };
}

function kasten(c: CanvasRenderingContext2D, f: Flaeche, r = 14) {
  c.fillStyle = GRUND;
  c.beginPath();
  c.roundRect(f.x, f.y, f.w, f.h, r);
  c.fill();
  c.strokeStyle = RAND;
  c.lineWidth = 1;
  c.stroke();
}
const einzeilig = (c: CanvasRenderingContext2D, text: string, breite: number) => umbrechen(text, breite, (s) => c.measureText(s).width, 1)[0] ?? "";

function logoMalen(c: CanvasRenderingContext2D, logo: HTMLImageElement | null, x: number, y: number, h: number): number {
  if (!logo?.complete || !logo.naturalWidth || !logo.naturalHeight) return 0;
  const b = (logo.naturalWidth / logo.naturalHeight) * h;
  c.drawImage(logo, x, y, b, h);
  return b;
}

/** eine Linie Gas bzw. Bremse; Lücken (vor dem Rundenbeginn) bleiben frei */
function pedalLinie(c: CanvasRenderingContext2D, w: Array<number | null>, f: Flaeche, farbe: string) {
  const px = (i: number) => f.x + (f.w * i) / Math.max(1, w.length - 1), py = (v: number) => f.y + f.h - v * f.h;
  let von = -1;
  const stueck = (a: number, b: number) => {
    c.beginPath();
    for (let i = a; i <= b; i++) (i === a ? c.moveTo(px(i), py(w[i]!)) : c.lineTo(px(i), py(w[i]!)));
    c.strokeStyle = farbe;
    c.lineWidth = 2.5;
    c.lineJoin = "round";
    c.stroke();
    c.lineTo(px(b), f.y + f.h);
    c.lineTo(px(a), f.y + f.h);
    c.closePath();
    c.fillStyle = mitDeckkraft(farbe, 0.2);
    c.fill();
  };
  for (let i = 0; i <= w.length; i++) {
    const da = i < w.length && w[i] !== null;
    if (da && von < 0) von = i;
    if (!da && von >= 0) { if (i - von > 1) stueck(von, i - 1); von = -1; }
  }
}

/** Kopf, Zeit, Werte und Kurve über das fertige 3D-Bild zeichnen */
export function videoEinblenden(c: CanvasRenderingContext2D, format: VideoFormat, kopf: VideoKopf, s: VideoStand, schrift: string) {
  const F = (gewicht: number, px: number) => `${gewicht} ${px}px ${schrift}`, M = messfarben(), f = videoFlaechen(format);
  c.save();
  c.textBaseline = "alphabetic";
  c.textAlign = "left";

  // oben links: Logo, Strecke, Auto
  c.shadowColor = "rgba(0, 0, 0, 0.75)";
  c.shadowBlur = 10;
  const lb = logoMalen(c, kopf.logo, f.kopf.x, f.kopf.y + 4, 56), tx = f.kopf.x + (lb ? lb + 16 : 0), tb = f.kopf.w - (tx - f.kopf.x);
  c.fillStyle = "#ffffff";
  c.font = F(700, 25);
  c.fillText(einzeilig(c, kopf.strecke ?? "Rundenvideo", tb), tx, f.kopf.y + 30);
  c.fillStyle = "#d5dae3";
  c.font = F(500, 17);
  c.fillText(einzeilig(c, [kopf.fahrzeug, kopf.stueck].filter(Boolean).join(" · "), tb), tx, f.kopf.y + 55);
  c.shadowBlur = 0;
  c.shadowColor = "transparent";

  // unten links: Zeit seit der Linie, darunter der Abstand zur Referenz
  kasten(c, f.zeit);
  c.fillStyle = M.du;
  c.fillRect(f.zeit.x, f.zeit.y + 16, 4, f.zeit.h - 32);
  c.fillStyle = "#ffffff";
  c.font = F(700, 44);
  c.fillText(zeitText(Math.max(0.001, s.zeit)), f.zeit.x + 20, f.zeit.y + (s.abstand === null ? 67 : 52));
  if (s.abstand !== null) {
    const a = s.abstand;
    c.fillStyle = a > 0.0005 ? M.verlust : a < -0.0005 ? M.gewinn : "#ffffff";
    c.font = F(700, 23);
    const t = diffText(a);
    c.fillText(t, f.zeit.x + 20, f.zeit.y + 86);
    const b = c.measureText(t).width;
    c.fillStyle = LEISE;
    c.font = F(500, 15);
    c.fillText("zur Referenz", f.zeit.x + 30 + b, f.zeit.y + 86);
  }

  // unten rechts: Gang, Tempo, Gas und Bremse der letzten Sekunden
  kasten(c, f.werte);
  c.fillStyle = "#ffcc00";
  c.beginPath();
  c.roundRect(f.werte.x + 14, f.werte.y + 16, 52, 72, 10);
  c.fill();
  c.fillStyle = "#0a0e14";
  c.textAlign = "center";
  c.font = F(800, 46);
  c.fillText(kuerzen(s.gang, 2), f.werte.x + 40, f.werte.y + 69);
  c.fillStyle = "#ffffff";
  c.font = F(700, 38);
  c.fillText(Number.isFinite(s.tempo) ? String(Math.round(s.tempo)) : "–", f.werte.x + 114, f.werte.y + 58);
  c.fillStyle = LEISE;
  c.font = F(500, 15);
  c.fillText(s.einheit, f.werte.x + 114, f.werte.y + 82);
  c.textAlign = "left";
  const kurve: Flaeche = { x: f.werte.x + 170, y: f.werte.y + 32, w: f.werte.w - 186, h: 56 };
  c.font = F(600, 13);
  let lx = kurve.x;
  for (const [text, farbe] of [["Gas", M.gas], ["Bremse", M.bremse]] as const) {
    c.fillStyle = farbe;
    c.beginPath();
    c.arc(lx + 5, f.werte.y + 19, 4.5, 0, 2 * Math.PI);
    c.fill();
    c.fillStyle = "#d5dae3";
    c.fillText(text, lx + 14, f.werte.y + 23.5);
    lx += c.measureText(text).width + 30;
  }
  c.strokeStyle = "rgba(255, 255, 255, 0.16)";
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(kurve.x, kurve.y + kurve.h + 0.5);
  c.lineTo(kurve.x + kurve.w, kurve.y + kurve.h + 0.5);
  c.stroke();
  pedalLinie(c, s.gas, kurve, M.gas);
  pedalLinie(c, s.bremse, kurve, M.bremse);

  // über der Zeit: Kurve, in der das Auto gerade ist – danach kurz, was sie gekostet oder gebracht hat (nicht in der Mitte,
  // dort verdeckte sie im Cockpit das Lenkrad)
  if (s.kurve) {
    const { text, diff, vorbei } = s.kurve, zeigDiff = vorbei && diff !== null && s.abstand !== null;
    c.font = F(700, 21);
    const name = einzeilig(c, text, f.kurve.w - (zeigDiff ? 130 : 36)), nb = c.measureText(name).width, dt = zeigDiff ? diffText(diff, 2) : "", db = zeigDiff ? c.measureText(dt).width + 14 : 0;
    const b = nb + db + 36, x = f.kurve.x;
    kasten(c, { x, y: f.kurve.y + 6, w: b, h: 42 }, 21);
    c.fillStyle = "#ffffff";
    c.fillText(name, x + 18, f.kurve.y + 34);
    if (zeigDiff) {
      c.fillStyle = diff > 0.005 ? M.verlust : diff < -0.005 ? M.gewinn : "#ffffff";
      c.fillText(dt, x + 18 + nb + 14, f.kurve.y + 34);
    }
  }

  // Fortschritt der Runde als schmale Linie ganz unten
  const [B, H] = format === "quer" ? [1280, 720] : [720, 1280];
  c.fillStyle = "rgba(255, 255, 255, 0.16)";
  c.fillRect(0, H - 5, B, 5);
  c.fillStyle = "#ffcc00";
  c.fillRect(0, H - 5, B * Math.max(0, Math.min(1, s.anteil)), 5);
  c.restore();
}

/** Abspann über dem letzten Bild (a = 0 … 1 eingeblendet): Logo, Strecke, Zeiten */
export function videoAbspann(c: CanvasRenderingContext2D, format: VideoFormat, kopf: VideoKopf, e: VideoErgebnis, a: number, schrift: string) {
  if (a <= 0) return;
  const F = (gewicht: number, px: number) => `${gewicht} ${px}px ${schrift}`, M = messfarben(), [B, H] = format === "quer" ? [1280, 720] : [720, 1280], mx = B / 2;
  c.save();
  c.globalAlpha = Math.min(1, a);
  c.fillStyle = "rgba(6, 8, 12, 0.88)";
  c.fillRect(0, 0, B, H);
  c.fillStyle = "#0055ff";
  c.fillRect(0, 0, B, 6);
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  let y = H / 2 - (format === "quer" ? 232 : 280);
  const L = kopf.logo, lh = 104, lb = L?.complete && L.naturalWidth ? (L.naturalWidth / L.naturalHeight) * lh : 0;
  if (lb) logoMalen(c, L, mx - lb / 2, y, lh);
  y += lh + 54;
  c.fillStyle = "#ffffff";
  c.font = F(700, 38);
  c.fillText(einzeilig(c, kopf.strecke ?? "Rundenvideo", B - 80), mx, y);
  y += 34;
  c.fillStyle = LEISE;
  c.font = F(500, 20);
  const zweite = [kopf.fahrzeug, kopf.stueck].filter(Boolean).join(" · ");
  if (zweite) c.fillText(einzeilig(c, zweite, B - 80), mx, y);
  y += 78;
  const spalten: Array<[string, string, string]> = [["MEINE RUNDE", zeitText(e.duZeit), M.du]];
  if (e.refZeit !== null) spalten.push(["REFERENZ", zeitText(e.refZeit), M.ref]);
  const sb = Math.min(300, (B - 60) / spalten.length);
  spalten.forEach(([titel, wert, farbe], i) => {
    const x = mx + (i - (spalten.length - 1) / 2) * sb;
    c.fillStyle = farbe;
    c.fillRect(x - 28, y - 30, 56, 4);
    c.fillStyle = LEISE;
    c.font = F(700, 15);
    c.fillText(titel, x, y);
    c.fillStyle = "#ffffff";
    c.font = F(700, 46);
    c.fillText(wert, x, y + 50);
  });
  y += 122;
  const diff = e.refZeit === null ? null : e.kurveDiff ?? e.duZeit - e.refZeit;
  if (diff !== null) {
    c.fillStyle = diff > 0.0005 ? M.verlust : diff < -0.0005 ? M.gewinn : "#ffffff";
    c.font = F(700, 34);
    c.fillText(kopf.stueck && e.kurveDiff !== null ? `${einzeilig(c, kopf.stueck, B - 320)}: ${diffText(diff)}` : diffText(diff), mx, y);
  }
  c.fillStyle = LEISE;
  c.font = F(500, 18);
  c.fillText("United by Speed. Driven Globally.", mx, H - (format === "quer" ? 40 : HOCH_UNTEN));
  c.restore();
}
