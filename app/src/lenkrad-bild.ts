// Das Lenkrad der Anzeigen (Wunsch 29.12.: rund, ohne Weiß in der Mitte, „eines der schönsten“): eigene 3D-Modelle, in Blender gerendert
// (werkzeuge/lenkraeder/rendern.py) und als Bild mit Durchsichtigkeit dabei. Hier dreht sich nur dieses Bild, einmal je Größe scharf
// gerechnet – das kostet die Grafikkarte neben iRacing fast nichts. Der Schimmer von oben kommt danach darüber und dreht sich nicht mit.
// Ein eigenes Lenkrad je Auto braucht später nur ein Bild mehr und eine Zeile in BILD.
import { bildFarben } from "./farbwelt.ts";
import type { LenkradForm } from "./anzeigen.ts";

const BILD: Record<LenkradForm, string> = { gt: "lenkraeder/gt.webp", rund: "lenkraeder/rund.webp", formel: "lenkraeder/formel.webp" };
const geladen = new Map<LenkradForm, HTMLImageElement>();
/** Bild je Form und Größe, fertig verkleinert */
const fertig = new Map<string, HTMLCanvasElement>();

function bildHolen(form: LenkradForm): HTMLImageElement | null {
  let b = geladen.get(form);
  if (!b && typeof Image !== "undefined") {
    b = new Image();
    b.src = BILD[form];
    geladen.set(form, b);
  }
  return b?.complete && b.naturalWidth > 0 ? b : null;
}
/** Ist das Bild dieser Form schon geladen? */
export const lenkradDa = (form: LenkradForm): boolean => bildHolen(form) !== null;
/** In Hälften verkleinern: So bleiben Naht und Schriftzug auch klein sauber */
function verkleinert(quelle: HTMLImageElement, px: number): HTMLCanvasElement {
  let von: HTMLImageElement | HTMLCanvasElement = quelle, gross = quelle.naturalWidth;
  for (;;) {
    const ziel = Math.max(px, Math.ceil(gross / 2)), c = document.createElement("canvas"), g = c.getContext("2d");
    c.width = c.height = ziel;
    if (!g) return c;
    g.imageSmoothingQuality = "high";
    g.drawImage(von, 0, 0, ziel, ziel);
    von = c;
    gross = ziel;
    if (ziel <= px) return c;
  }
}

/** Lenkrad um (x, y) mit Halbmesser r, gedreht um `winkel` (iRacing: links positiv, Bogenmaß). Zeichnet als Erstes auf eine leere
 *  Fläche: Der Schimmer legt sich auf alles, was schon da ist. */
export function lenkradZeichnen(g: CanvasRenderingContext2D, x: number, y: number, r: number, winkel: number, form: LenkradForm): void {
  const quelle = bildHolen(form);
  if (!quelle) return;
  const f = window.devicePixelRatio || 1, px = Math.max(16, Math.min(768, Math.ceil((r * 2 * f) / 8) * 8)), schl = `${px}|${form}`;
  let c = fertig.get(schl);
  if (!c) {
    if (fertig.size > 8) fertig.clear(); // beim Größerziehen entstehen viele Größen
    fertig.set(schl, (c = verkleinert(quelle, px)));
  }
  g.save();
  g.translate(x, y);
  g.rotate(-winkel);
  g.drawImage(c, -r, -r, r * 2, r * 2);
  g.restore();
  // Licht von oben, Schatten nach unten: bleibt stehen, während sich das Lenkrad dreht
  const licht = g.createLinearGradient(x - r * 0.35, y - r, x + r * 0.35, y + r);
  licht.addColorStop(0, "rgba(255,255,255,.3)");
  licht.addColorStop(0.38, "rgba(255,255,255,.04)");
  licht.addColorStop(0.55, "rgba(0,0,0,0)");
  licht.addColorStop(1, "rgba(0,0,0,.42)");
  g.save();
  g.globalCompositeOperation = "source-atop";
  g.fillStyle = licht;
  g.fillRect(x - r, y - r, r * 2, r * 2);
  g.restore();
}

/** Skala um das Lenkrad: gelb dein Einschlag, grau der Einschlag der besten Runde an dieser Stelle (null = keine Vorlage) */
export function einschlagZeichnen(g: CanvasRenderingContext2D, x: number, y: number, r: number, meiner: number, bester: number | null): void {
  const oben = -Math.PI / 2, a = oben - meiner, dick = r * 0.055;
  g.save();
  g.lineWidth = dick * 0.55;
  g.strokeStyle = "rgba(255,255,255,.13)";
  g.beginPath(); g.arc(x, y, r, oben - Math.PI * 0.78, oben + Math.PI * 0.78); g.stroke();
  g.lineWidth = dick * 0.4;
  g.strokeStyle = "rgba(255,255,255,.4)";
  g.beginPath();
  for (const w of [-90, -45, 0, 45, 90]) { const q = oben + (w * Math.PI) / 180, i = r - dick * (w % 90 ? 0.5 : 0.85), z = r + dick * (w % 90 ? 0.5 : 0.85); g.moveTo(x + Math.cos(q) * i, y + Math.sin(q) * i); g.lineTo(x + Math.cos(q) * z, y + Math.sin(q) * z); }
  g.stroke();
  g.lineCap = "round";
  const punkt = (w: number, farbe: string, gr: number) => { g.fillStyle = farbe; g.beginPath(); g.arc(x + Math.cos(w) * r, y + Math.sin(w) * r, dick * gr, 0, Math.PI * 2); g.fill(); };
  if (bester != null) {
    const b = oben - bester;
    g.lineWidth = dick * 0.9;
    g.strokeStyle = "rgba(214,220,232,.42)";
    g.beginPath(); g.arc(x, y, r, Math.min(a, b), Math.max(a, b)); g.stroke();
    punkt(b, "#e3e8f2", 1.15);
  }
  g.shadowColor = bildFarben().aktion;
  g.shadowBlur = dick * 1.6;
  punkt(a, bildFarben().aktion, 0.95);
  g.restore();
}
