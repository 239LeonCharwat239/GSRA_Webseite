// Vergleich als Bild teilen (Wunsch 07.12.: „Vergleich als Bild oder Link für Teamkollegen – wächst von selbst über
// Discord und Ligen“).
//
// Ein Bild 1600 × 1000 im GSRA-Look: Strecke und Auto, die 3D-Ansicht (bzw. die Karte), Referenz, deine Runde und der
// Unterschied, die drei Kurven mit dem größten Zeitverlust (mit Pole-Abo samt Tipp) und darunter Delta und Tempo über
// die ganze Runde – direkt aus den Messwerten gezeichnet, egal welche Ansicht gerade offen ist. Keine Namen (auch nicht der eigene), keine Konto-Daten – nur, was der Vergleich zeigt.
// Gezeichnet wird mit fillText (kein HTML aus Daten); alle Texte werden gekürzt.

import { messfarben, mitDeckkraft } from "./farbsehen.ts";

export const BILD_B = 1600;
export const BILD_H = 1000;

export type TeilenDaten = {
  strecke: string | null;
  fahrzeug: string | null;
  refZeit: number;
  refInfo: string;
  duZeit: number;
  duInfo: string;
  /** größte Verluste (höchstens 3 werden gezeichnet) */
  verluste: { kurve: string; sekunden: number; tipp: string | null }[];
  /** wo du schneller bist (höchstens 2) */
  staerken: { kurve: string; sekunden: number }[];
  datum: Date;
  /** Verlauf über die Runde (gleiches Raster): Delta in s (+ = du langsamer), Tempo in m/s; Kurvenmarken am Scheitel */
  verlauf?: { delta: ArrayLike<number>; tempoRef: ArrayLike<number>; tempoDu: ArrayLike<number>; faktor: number; einheit: string; marken: { i: number; text: string }[] } | null;
};
export type TeilenBilder = {
  /** 3D-Ansicht oder Karte */
  strecke: HTMLCanvasElement | null;
  logo: HTMLImageElement | null;
};

const LEISE = "#9aa1ad";
let BLAU = "#4d8dff", GELB = "#ffcc00", ROT = "#ef4444", GRUEN = "#22c55e"; // je Bild aus farbsehen.ts

/** Rundenzeit 1:48,650 */
export function zeitText(s: number): string {
  if (!Number.isFinite(s) || s <= 0) return "–";
  const ms = Math.round(s * 1000); // erst runden: 59,9996 s wird 1:00,000 und nicht 0:60,000
  const m = Math.floor(ms / 60000);
  return `${m}:${((ms - m * 60000) / 1000).toFixed(3).padStart(6, "0").replace(".", ",")}`;
}
/** ±0,532 s */
export function diffText(s: number, stellen = 3): string {
  if (!Number.isFinite(s)) return "–";
  return `${s > 0.0005 ? "+" : s < -0.0005 ? "−" : "±"}${Math.abs(s).toFixed(stellen).replace(".", ",")} s`;
}
/** Steuerzeichen raus, Leerraum zusammen, höchstens max Zeichen (mit „…“) */
export function kuerzen(t: string | null | undefined, max: number): string {
  const s = String(t ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, Math.max(0, max - 1)).trimEnd()}…` : s;
}
/** Dateiname für das Bild: nur Buchstaben, Ziffern, Bindestrich */
export function bildName(d: Pick<TeilenDaten, "strecke" | "datum">): string {
  const ort = kuerzen(d.strecke ?? "", 60).normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss")
    .replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase().slice(0, 40);
  const t = d.datum;
  const tag = Number.isFinite(t.getTime()) ? `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}` : "bild";
  return `gsra-vergleich-${ort ? `${ort}-` : ""}${tag}.png`;
}
/** Text in Zeilen umbrechen (Breite über messen), höchstens maxZeilen – die letzte endet sonst auf „…“ */
export function umbrechen(text: string, breite: number, messen: (s: string) => number, maxZeilen: number): string[] {
  const woerter = kuerzen(text, 400).split(" ").filter(Boolean);
  const zeilen: string[] = [];
  let zeile = "";
  for (const w of woerter) {
    const probe = zeile ? `${zeile} ${w}` : w;
    if (messen(probe) <= breite || !zeile) zeile = probe;
    else {
      zeilen.push(zeile);
      zeile = w;
    }
  }
  if (zeile) zeilen.push(zeile);
  if (zeilen.length > maxZeilen) {
    const rest = zeilen.slice(0, maxZeilen);
    let letzte = rest[maxZeilen - 1];
    while (letzte.length > 1 && messen(`${letzte}…`) > breite) letzte = letzte.slice(0, -1);
    rest[maxZeilen - 1] = `${letzte.trimEnd()}…`;
    return rest;
  }
  // ein einzelnes zu langes Wort: hart kürzen
  return zeilen.map((z) => {
    let s = z;
    while (s.length > 1 && messen(s) > breite) s = s.slice(0, -2) + "…";
    return s;
  });
}

const datumText = (t: Date) => (Number.isFinite(t.getTime()) ? t.toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" }) : "");

function rund(c: CanvasRenderingContext2D, x: number, y: number, b: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + b, y, x + b, y + h, r);
  c.arcTo(x + b, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + b, y, r);
  c.closePath();
}

/** Quelle so in den Rahmen, dass sie ihn füllt (abgeschnitten) bzw. ganz hineinpasst */
function einpassen(c: CanvasRenderingContext2D, q: HTMLCanvasElement | HTMLImageElement, x: number, y: number, b: number, h: number, fuellen: boolean) {
  const qb = q instanceof HTMLImageElement ? q.naturalWidth : q.width;
  const qh = q instanceof HTMLImageElement ? q.naturalHeight : q.height;
  if (!qb || !qh) return false;
  const s = fuellen ? Math.max(b / qb, h / qh) : Math.min(b / qb, h / qh);
  const zb = qb * s, zh = qh * s;
  c.drawImage(q, x + (b - zb) / 2, y + (h - zh) / 2, zb, zh);
  return true;
}

/** Zeichnet das ganze Bild in c (Größe BILD_B × BILD_H) */
export function teilenBildZeichnen(c: CanvasRenderingContext2D, d: TeilenDaten, bilder: TeilenBilder, schrift = "Segoe UI, system-ui, sans-serif") {
  const F = (gewicht: number, px: number) => `${gewicht} ${px}px ${schrift}`;
  ({ ref: BLAU, du: GELB, verlust: ROT, gewinn: GRUEN } = messfarben());
  // Grund
  const g = c.createLinearGradient(0, 0, 0, BILD_H);
  g.addColorStop(0, "#0d0f14");
  g.addColorStop(1, "#08090c");
  c.fillStyle = g;
  c.fillRect(0, 0, BILD_B, BILD_H);
  const glanz = c.createRadialGradient(160, 40, 0, 160, 40, 700);
  glanz.addColorStop(0, "rgba(0, 85, 255, 0.22)");
  glanz.addColorStop(1, "rgba(0, 85, 255, 0)");
  c.fillStyle = glanz;
  c.fillRect(0, 0, BILD_B, BILD_H);
  c.fillStyle = "#0055ff";
  c.fillRect(0, 0, BILD_B, 5);
  c.textBaseline = "alphabetic";

  // Kopf: Logo, Strecke, Auto, Datum
  let x0 = 48;
  if (bilder.logo && bilder.logo.complete && bilder.logo.naturalWidth) {
    const h = 64, b = (bilder.logo.naturalWidth / bilder.logo.naturalHeight) * h;
    c.drawImage(bilder.logo, 48, 26, b, h);
    x0 = 48 + b + 24;
  }
  c.fillStyle = GELB;
  c.font = F(700, 16);
  c.fillText("RUNDENVERGLEICH", x0, 46);
  c.fillStyle = "#ffffff";
  c.font = F(700, 34);
  c.fillText(kuerzen(d.strecke ?? "Strecke", 60), x0, 84);
  c.fillStyle = LEISE;
  c.font = F(400, 18);
  c.textAlign = "right";
  c.fillText(kuerzen(d.fahrzeug ?? "", 50), BILD_B - 48, 84);
  c.fillText(datumText(d.datum), BILD_B - 48, 54);
  c.textAlign = "left";

  // 3D-Ansicht oder Karte (16:9)
  const sx = 48, sy = 120, sb = 880, sh = 495;
  c.save();
  rund(c, sx, sy, sb, sh, 18);
  c.fillStyle = "#14161c";
  c.fill();
  c.clip();
  if (!bilder.strecke || !einpassen(c, bilder.strecke, sx, sy, sb, sh, true)) {
    c.fillStyle = LEISE;
    c.font = F(400, 18);
    c.fillText("Streckenbild nicht verfügbar", sx + 32, sy + sh / 2);
  }
  c.restore();
  c.strokeStyle = "rgba(255, 255, 255, 0.08)";
  c.lineWidth = 1;
  rund(c, sx + 0.5, sy + 0.5, sb - 1, sh - 1, 18);
  c.stroke();

  // rechts: Zeiten und wo die Zeit liegt
  const rx = 968, rb = BILD_B - 48 - rx;
  const block = (y: number, titel: string, wert: string, farbe: string, info: string) => {
    c.fillStyle = LEISE;
    c.font = F(700, 14);
    c.fillText(titel, rx, y);
    c.fillStyle = farbe;
    c.font = F(600, 40);
    c.fillText(wert, rx, y + 44);
    c.fillStyle = LEISE;
    c.font = F(400, 15);
    c.fillText(umbrechen(info, rb, (s) => c.measureText(s).width, 1)[0] ?? "", rx, y + 68);
  };
  c.fillStyle = BLAU;
  c.fillRect(rx - 16, 128, 4, 70);
  block(142, "REFERENZ", zeitText(d.refZeit), "#ffffff", d.refInfo);
  c.fillStyle = GELB;
  c.fillRect(rx - 16, 226, 4, 70);
  block(240, "DEINE RUNDE", zeitText(d.duZeit), GELB, d.duInfo);
  const diff = d.duZeit - d.refZeit;
  c.fillStyle = LEISE;
  c.font = F(700, 14);
  c.fillText("UNTERSCHIED", rx, 346);
  c.fillStyle = diff > 0.0005 ? ROT : diff < -0.0005 ? GRUEN : "#ffffff";
  c.font = F(700, 54);
  c.fillText(diffText(diff), rx, 402);

  let y = 446;
  const verluste = d.verluste.filter((v) => v.sekunden > 0.0005).slice(0, 3);
  c.fillStyle = "#ffffff";
  c.font = F(700, 14);
  c.fillText(verluste.length ? "HIER LIEGT DIE ZEIT" : "KEINE KURVE STICHT HERAUS", rx, y);
  y += 10;
  for (const v of verluste) {
    if (y > 600) break;
    c.fillStyle = mitDeckkraft(ROT, 0.1);
    const tipp = v.tipp ? umbrechen(v.tipp, rb - 24, (s) => { c.font = F(400, 13); return c.measureText(s).width; }, 2) : [];
    const h = 30 + tipp.length * 16;
    rund(c, rx, y, rb, h, 8);
    c.fill();
    c.fillStyle = ROT;
    c.fillRect(rx, y, 3, h);
    c.fillStyle = "#ffffff";
    c.font = F(600, 17);
    c.fillText(kuerzen(v.kurve, 34), rx + 14, y + 21);
    c.fillStyle = ROT;
    c.textAlign = "right";
    c.fillText(diffText(v.sekunden), rx + rb - 12, y + 21);
    c.textAlign = "left";
    c.fillStyle = LEISE;
    c.font = F(400, 13);
    tipp.forEach((t, i) => c.fillText(t, rx + 14, y + 38 + i * 16));
    y += h + 6;
  }
  const staerken = d.staerken.filter((s) => s.sekunden > 0.0005).slice(0, 2);
  if (staerken.length && y <= 612) {
    c.fillStyle = GRUEN;
    c.font = F(600, 15);
    c.fillText(umbrechen(`Schneller: ${staerken.map((s) => `${kuerzen(s.kurve, 24)} (${diffText(-s.sekunden)})`).join(", ")}`, rb, (s) => c.measureText(s).width, 1)[0] ?? "", rx, y + 18);
  }

  // Delta und Tempo über die ganze Runde
  const dx = 48, dy = 640, db = BILD_B - 96, dh = 300;
  c.save();
  rund(c, dx, dy, db, dh, 14);
  c.fillStyle = "#101217";
  c.fill();
  c.clip();
  if (!d.verlauf || !verlaufZeichnen(c, d.verlauf, dx, dy, db, dh, F)) {
    c.fillStyle = LEISE;
    c.font = F(400, 18);
    c.fillText("Diagramme nicht verfügbar", dx + 24, dy + dh / 2);
  }
  c.restore();

  // Fuß: Legende und Herkunft
  c.font = F(600, 16);
  c.fillStyle = BLAU;
  c.beginPath();
  c.arc(56, 968, 6, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = "#ffffff";
  c.fillText("Referenz", 70, 974);
  c.fillStyle = GELB;
  c.beginPath();
  c.arc(170, 968, 6, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = "#ffffff";
  c.fillText("Du", 184, 974);
  c.fillStyle = LEISE;
  c.font = F(400, 15);
  c.textAlign = "right";
  c.fillText("Erstellt mit der GSRA-App · Telemetrie, Vergleich und KI-Renningenieur", BILD_B - 48, 974);
  c.textAlign = "left";
}

const endlich = (w: number, sonst: number) => (Number.isFinite(w) ? w : sonst);

/** Delta (oben) und Tempo (unten) über die Runde; false = zu wenig Daten */
function verlaufZeichnen(c: CanvasRenderingContext2D, vl: NonNullable<TeilenDaten["verlauf"]>, x: number, y: number, b: number, h: number, F: (g: number, px: number) => string): boolean {
  const n = Math.min(vl.delta.length, vl.tempoRef.length, vl.tempoDu.length);
  if (n < 10 || !(vl.faktor > 0)) return false;
  const lx = x + 104, lb = b - 104 - 24;
  const px = (i: number) => lx + (i / (n - 1)) * lb;
  const schritt = Math.max(1, Math.floor(n / lb));
  // Kurvenmarken am Scheitel
  c.font = F(600, 12);
  c.textAlign = "center";
  for (const m of vl.marken.slice(0, 40)) {
    if (!(m.i >= 0 && m.i < n)) continue;
    const X = px(m.i);
    c.strokeStyle = "rgba(255, 255, 255, 0.07)";
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(X, y + 30);
    c.lineTo(X, y + h - 12);
    c.stroke();
    c.fillStyle = LEISE;
    c.fillText(kuerzen(m.text, 8), X, y + 22);
  }
  c.textAlign = "left";

  // Delta: + = du langsamer (rot, nach oben), − = schneller (grün, nach unten)
  const d0 = y + 34, dH = 84, dM = d0 + dH / 2;
  let dMax = 0.1;
  for (let i = 0; i < n; i++) dMax = Math.max(dMax, Math.abs(endlich(vl.delta[i], 0)));
  const dY = (w: number) => dM - (endlich(w, 0) / dMax) * (dH / 2);
  const flaeche = () => {
    c.beginPath();
    c.moveTo(px(0), dM);
    for (let i = 0; i < n; i += schritt) c.lineTo(px(i), dY(vl.delta[i]));
    c.lineTo(px(n - 1), dY(vl.delta[n - 1]));
    c.lineTo(px(n - 1), dM);
    c.closePath();
  };
  for (const [oben, farbe] of [[true, mitDeckkraft(ROT, 0.35)], [false, mitDeckkraft(GRUEN, 0.35)]] as const) {
    c.save();
    c.beginPath();
    c.rect(lx, oben ? d0 - 2 : dM, lb, dH / 2 + 2);
    c.clip();
    flaeche();
    c.fillStyle = farbe;
    c.fill();
    c.restore();
  }
  c.strokeStyle = "rgba(255, 255, 255, 0.25)";
  c.setLineDash([4, 4]);
  c.beginPath();
  c.moveTo(lx, dM);
  c.lineTo(lx + lb, dM);
  c.stroke();
  c.setLineDash([]);
  c.strokeStyle = "#ffffff";
  c.lineWidth = 1.6;
  c.beginPath();
  for (let i = 0; i < n; i += schritt) (i ? c.lineTo(px(i), dY(vl.delta[i])) : c.moveTo(px(i), dY(vl.delta[i])));
  c.stroke();
  c.fillStyle = "#ffffff";
  c.font = F(700, 13);
  c.fillText("DELTA", x + 20, d0 + 14);
  c.fillStyle = LEISE;
  c.font = F(400, 12);
  c.fillText(diffText(dMax, 2), x + 20, d0 + 32);
  c.fillText("+ = du langsamer", x + 20, d0 + 48);

  // Tempo: Referenz blau, du gelb
  const t0 = y + 136, tH = h - 136 - 16;
  let vMin = Infinity, vMax = -Infinity;
  for (let i = 0; i < n; i++) {
    for (const w of [vl.tempoRef[i], vl.tempoDu[i]]) {
      if (Number.isFinite(w) && w > 0) {
        vMin = Math.min(vMin, w);
        vMax = Math.max(vMax, w);
      }
    }
  }
  if (!(vMax > vMin)) return true;
  const rand = (vMax - vMin) * 0.06;
  const tY = (w: number) => t0 + tH - ((endlich(w, vMin) - (vMin - rand)) / (vMax - vMin + 2 * rand)) * tH;
  for (const [werte, farbe] of [[vl.tempoRef, BLAU], [vl.tempoDu, GELB]] as const) {
    c.strokeStyle = farbe;
    c.lineWidth = 2;
    c.beginPath();
    for (let i = 0; i < n; i += schritt) (i ? c.lineTo(px(i), tY(werte[i])) : c.moveTo(px(i), tY(werte[i])));
    c.stroke();
  }
  c.fillStyle = "#ffffff";
  c.font = F(700, 13);
  c.fillText("TEMPO", x + 20, t0 + 14);
  c.fillStyle = LEISE;
  c.font = F(400, 12);
  c.fillText(`${Math.round(vMax * vl.faktor)} ${kuerzen(vl.einheit, 6)}`, x + 20, t0 + 32);
  c.fillText(`${Math.round(vMin * vl.faktor)} ${kuerzen(vl.einheit, 6)}`, x + 20, t0 + tH);
  return true;
}

/** Bild als PNG */
export async function teilenBildErstellen(d: TeilenDaten, bilder: TeilenBilder, schrift?: string): Promise<Blob> {
  const leinwand = document.createElement("canvas");
  leinwand.width = BILD_B;
  leinwand.height = BILD_H;
  const c = leinwand.getContext("2d");
  if (!c) throw new Error("Zeichnen nicht möglich");
  try {
    await document.fonts?.ready;
  } catch {
    /* ohne Warten auf Schriften */
  }
  teilenBildZeichnen(c, d, bilder, schrift);
  return await new Promise<Blob>((ok, fehler) => leinwand.toBlob((b) => (b ? ok(b) : fehler(new Error("Bild konnte nicht erstellt werden"))), "image/png"));
}
