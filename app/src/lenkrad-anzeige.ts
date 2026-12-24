// Bild auf dem Bildschirm im Lenkrad (Wunsch 22.12.: Gangzahl richtig ins Lenkrad einbauen): Gang groß in der Mitte, links
// das Tempo, rechts der Abstand zur anderen Runde, oben die Rundenzeit, unten Bremse und Gas. Alles kommt aus den Fahrdaten
// der gezeigten Runde an genau dieser Stelle – was fehlt, bleibt leer. Gemalt wird auf eine kleine Leinwand, die als Textur
// ins 3D-Bild geht (Material 14 in szene-shader.ts); neu gemalt nur, wenn sich etwas sichtbar geändert hat.
// Das GSRA-Emblem darunter ist kein Bild mehr, sondern ein eigener Körper (emblem.ts).
import { tempoName, tempoWert } from "./einheiten.ts";
import { messfarbe } from "./farbsehen.ts";
import { bildFarben } from "./farbwelt.ts";

/** Maße der Bildtafel */
const B = 512, H = 320;
export const ANZEIGE_BILD = { verhaeltnis: H / B, lage: [0.002, 0.002, 0.998, 0.996] as const };

export type AnzeigeWerte = {
  gang?: number | null; tempo?: number | null; /** Bremse und Gas 0…1 */ bremse?: number | null; gas?: number | null;
  /** Zeit seit der Ziellinie (Sekunden) und Abstand zur anderen Runde (+ = hinten) */
  zeit?: number | null; abstand?: number | null;
};
const zahl = (x: number | null | undefined): x is number => typeof x === "number" && Number.isFinite(x);

/** Gang wie auf dem Lenkrad: 1…9, N (Leerlauf), R (rückwärts); „–“ ohne Daten */
export function gangText(g: number | null | undefined): string {
  if (!zahl(g)) return "–";
  const r = Math.round(g);
  return r < 0 ? "R" : r === 0 ? "N" : String(Math.min(9, r));
}
/** Texte und Balken der Anzeige – getrennt vom Malen, damit es prüfbar ist */
export function anzeigeInhalt(w: AnzeigeWerte) {
  const anteil = (x: number | null | undefined) => (zahl(x) ? Math.round(Math.max(0, Math.min(1, x)) * 25) / 25 : 0);
  let zeit = "";
  if (zahl(w.zeit) && w.zeit >= 0 && w.zeit < 3600) {
    const z = Math.floor(w.zeit * 10 + 1e-6);
    zeit = `${Math.floor(z / 600)}:${String(Math.floor(z / 10) % 60).padStart(2, "0")},${z % 10}`;
  }
  const a = zahl(w.abstand) ? Math.max(-99, Math.min(99, w.abstand)) : null;
  return {
    gang: gangText(w.gang), tempo: zahl(w.tempo) ? String(Math.round(Math.max(0, tempoWert(w.tempo)))) : "", einheit: zahl(w.tempo) ? tempoName() : "", zeit,
    abstand: a == null ? "" : Math.abs(a) < 0.005 ? "0,00" : `${a > 0 ? "+" : "−"}${Math.abs(a).toFixed(2).replace(".", ",")}`,
    /** hinten = rot, vorn = grün */
    lage: a == null || Math.abs(a) < 0.005 ? 0 : a > 0 ? 1 : -1, balken: a == null ? 0 : Math.round(Math.max(-1, Math.min(1, a)) * 50) / 50,
    bremse: anteil(w.bremse), gas: anteil(w.gas),
  };
}

const SCHRIFT = '"Barlow Condensed", "Arial Narrow", "Segoe UI", system-ui, sans-serif';
function malen(g: CanvasRenderingContext2D, i: ReturnType<typeof anzeigeInhalt>) {
  const text = (t: string, x: number, y: number, groesse: number, farbe: string, breit: number, ausrichtung: CanvasTextAlign = "center", dick = 700) => {
    g.font = `${dick} ${groesse}px ${SCHRIFT}`;
    g.textAlign = ausrichtung;
    g.textBaseline = "middle";
    g.fillStyle = farbe;
    g.fillText(t, x, y, breit);
  };
  const kasten = (x: number, y: number, b: number, h: number, r: number, farbe: string) => {
    g.fillStyle = farbe;
    g.beginPath();
    g.roundRect(x, y, b, h, r);
    g.fill();
  };
  const v = g.createLinearGradient(0, 0, 0, H);
  v.addColorStop(0, "#0a1220");
  v.addColorStop(1, "#04070c");
  g.fillStyle = v;
  g.fillRect(0, 0, B, H);
  // oben: Abstand als Balken aus der Mitte (volle Breite = 1 Sekunde), darunter die Rundenzeit
  kasten(16, 14, 480, 16, 8, "#1a2436");
  if (i.balken) {
    const l = Math.max(10, Math.abs(i.balken) * 240);
    kasten(i.balken > 0 ? 256 - l : 256, 14, l, 16, 8, i.balken > 0 ? messfarbe("verlust", "#ff3b30") : messfarbe("gewinn", "#22d36b"));
  }
  g.fillStyle = "#fff";
  g.fillRect(253, 8, 6, 28);
  // Gang: groß in der Mitte
  kasten(172, 52, 168, 196, 22, bildFarben().beruehrt);
  kasten(178, 58, 156, 184, 17, "#071021");
  text(i.gang, 256, 157, 196, i.gang === "R" ? "#ff5a4d" : i.gang === "N" ? bildFarben().aktion : "#ffffff", 140, "center", 800);
  // Tempo links, Zeit und Abstand rechts
  text(i.tempo, 87, 128, 92, "#ffffff", 156, "center", 800);
  text(i.einheit, 87, 196, 38, "#93a5c4", 150);
  text(i.abstand, 426, 128, 66, i.lage > 0 ? messfarbe("verlust", "#ff6a5e") : i.lage < 0 ? messfarbe("gewinn", "#38e07f") : "#ffffff", 160, "center", 800);
  text(i.zeit, 426, 196, 46, bildFarben().aktion, 158);
  // unten: Bremse nach links, Gas nach rechts
  kasten(16, 268, 234, 34, 8, "#1a2436");
  kasten(262, 268, 234, 34, 8, "#1a2436");
  if (i.bremse) kasten(250 - Math.max(12, 234 * i.bremse), 268, Math.max(12, 234 * i.bremse), 34, 8, messfarbe("bremse", "#ff3b30"));
  if (i.gas) kasten(262, 268, Math.max(12, 234 * i.gas), 34, 8, messfarbe("gas", "#22d36b"));
}

/** Bildschirm eines Autos als Textur */
export class LenkradAnzeige {
  private leinwand: HTMLCanvasElement | null = null;
  private stift: CanvasRenderingContext2D | null = null;
  private textur: WebGLTexture | null = null;
  private stand = "";
  /** Textur mit dem aktuellen Inhalt (null, wenn das Gerät keine 2D-Leinwand hergibt) */
  holen(gl: WebGL2RenderingContext, w: AnzeigeWerte): WebGLTexture | null {
    const i = anzeigeInhalt(w), schl = [...Object.values(i), bildFarben().beruehrt, bildFarben().aktion].join("|");
    if (this.textur && schl === this.stand) return this.textur;
    if (!this.stift) {
      this.leinwand = document.createElement("canvas");
      this.leinwand.width = B;
      this.leinwand.height = H;
      this.stift = this.leinwand.getContext("2d");
    }
    if (!this.stift || !this.leinwand) return null;
    malen(this.stift, i);
    this.stand = schl;
    const neu = !this.textur;
    this.textur ??= gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + 6);
    gl.bindTexture(gl.TEXTURE_2D, this.textur);
    if (neu) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.leinwand);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    } else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.leinwand);
    gl.generateMipmap(gl.TEXTURE_2D);
    return this.textur;
  }
}
