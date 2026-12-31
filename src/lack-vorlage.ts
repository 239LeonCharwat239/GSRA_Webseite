// GSRA – von der iRacing-Vorlage aufs 3D-Auto und zurück.
//
// Eine Lackierung ist immer ein Bild in der Aufteilung, die iRacing für dieses Auto vorgibt („Vorlage“, 2048 × 2048). Die drei
// GT3-Karosserien benutzen eine eigene Aufteilung („Autobild“): dieselben Stücke, nur anders angeordnet. Hier steht, welches
// Rechteck wohin gehört – gefunden durch Punktvergleich aller neun GSRA-Designs mit ihren Originalen (30.12.2026).
// Formelautos benutzen die Vorlage direkt.
//
// Auf manchen Stellen der Vorlage liegen bei iRacing andere Teile (Carbon, Endplatten). Der nachgebaute Körper braucht dort
// aber Lack: Diese Löcher füllt ein Stück aus der Nähe oder von der anderen Seite. Scheiben, Fugen und Leuchten kommen
// als eigenes Bild darüber – so passt es für jede Lackierung, auch für selbst gemalte.
// Reine Zeichen-Arbeit (Canvas 2D), kein 3D: Die Seite kann damit auch ohne 3D-Ansicht rechnen.
import type { AutoId } from "./lack-modelle";

type Pkt = [x: number, y: number];
/** Rechteck im Autobild ← Vorlage: x, y, Breite, Höhe, Lage (Index in LAGEN), Verschiebung x, y */
type Regel = [x: number, y: number, b: number, h: number, lage: number, tx: number, ty: number];
/** Startnummer: Mitte, Drehung in Grad, Schriftgröße; Farbe = fest oder je nach Untergrund */
type Platz = [x: number, y: number, dreh: number, groesse: number, farbe?: string];

export const KANTE = 2048;
// X = a·x + b·y + tx, Y = c·x + d·y + ty (Drehungen um 90° und Spiegelungen)
const LAGEN = [[1, 0, 0, 1], [-1, 0, 0, 1], [1, 0, 0, -1], [-1, 0, 0, -1], [0, 1, 1, 0], [0, -1, 1, 0], [0, 1, -1, 0], [0, -1, -1, 0]];

type Plan = { ordner: string; name: string; regeln: Regel[]; loecher: Regel[]; /** Stelle der Vorlage, deren Farbe die Spiegel bekommen */ spiegel: Pkt; nummern: Platz[]; eigenesBild: boolean };
const GLEICH: Regel[] = [[0, 0, KANTE, KANTE, 0, 0, 0]];

export const PLAENE: Record<AutoId, Plan> = {
  bmwm4gt3: {
    ordner: "bmwm4gt3", name: "BMW M4 GT3 EVO", eigenesBild: true, spiegel: [968, 1687], nummern: [[886, 1260, 0, 70, "#fff"], [886, 212, 180, 70, "#fff"], [676, 557, 90, 66, "#fff"]],
    regeln: [[0, 0, 2048, 1472, 0, 0, 576], [4, 1484, 648, 274, 0, 1385, -1168], [660, 1476, 912, 180, 6, 311, 2344], [660, 1656, 912, 80, 7, 3624, 2344], [900, 1790, 1010, 258, 5, 2080, -88], [0, 1880, 190, 128, 0, 1478, -1694], [198, 1880, 180, 128, 0, 1450, -1694]],
    loecher: [[1372, 0, 496, 28, 2, 0, 2048], [476, 108, 216, 224, 0, 0, 780], [476, 1116, 216, 224, 2, 0, 2232], [644, 1468, 128, 64, 6, 307, 2212], [1300, 1468, 280, 272, 6, 315, 2576], [644, 1548, 128, 192, 6, 315, 2256], [892, 1820, 1016, 228, 5, 2104, -132], [892, 1868, 80, 152, 5, 2108, 4]],
  },
  fer296gt3: {
    ordner: "ferrari296gt3", name: "Ferrari 296 GT3", eigenesBild: true, spiegel: [905, 1555], nummern: [[1381, 1387, 2, 66, "#fff"], [1381, 221, 178, 66, "#fff"], [426, 602, 90, 64, "#fff"]],
    regeln: [[0, 0, 2048, 1608, 0, 0, 220], [4, 1620, 646, 224, 0, 1398, 200], [756, 1612, 900, 270, 0, -760, -1596], [900, 1890, 1010, 158, 5, 2070, -376], [4, 1890, 160, 80, 0, 1788, -304], [198, 1890, 170, 80, 0, 1588, -304], [390, 1890, 170, 80, 0, 1480, -244], [590, 1890, 170, 80, 0, 1280, -1552]],
    loecher: [[0, 0, 772, 84, 0, 64, 136], [780, 0, 152, 84, 2, -96, 1824], [1500, 0, 336, 28, 0, 4, 236], [132, 92, 152, 200, 2, -68, 1620], [268, 116, 216, 136, 0, 172, 196], [228, 228, 256, 88, 0, 216, 308], [196, 292, 256, 120, 0, 24, 464], [268, 396, 144, 72, 2, -4, 1744], [1364, 420, 248, 168, 0, 192, 224], [1284, 500, 88, 128, 0, -128, 152], [1612, 564, 104, 56, 0, 8, 204], [1196, 612, 64, 72, 0, -24, 252], [1196, 940, 64, 64, 2, -24, 1872], [1284, 988, 88, 128, 2, -128, 1764], [1372, 1020, 240, 168, 0, 188, 236], [268, 1140, 144, 72, 0, -4, 132], [196, 1196, 256, 120, 2, 40, 2092], [228, 1292, 256, 88, 0, 212, 132], [52, 1324, 640, 296, 0, 348, 108], [268, 1356, 216, 136, 2, 168, 1804], [1388, 1580, 660, 40, 2, -4, 1844], [1308, 1788, 360, 104, 0, -852, -1672], [1468, 1852, 192, 40, 0, -880, -1672], [892, 1876, 1016, 40, 5, 2088, -376]],
  },
  por992gt3: {
    ordner: "porsche992rgt3", name: "Porsche 911 GT3 R (992)", eigenesBild: true, spiegel: [1010, 1685], nummern: [[918, 1233, 0, 70, "#fff"], [921, 239, 180, 70, "#fff"], [504, 737, 90, 70, "#fff"]],
    regeln: [[0, 0, 2048, 1472, 0, 0, 564], [2, 1484, 740, 342, 0, 4, -1476], [756, 1476, 1280, 320, 0, 20, -1384], [900, 1850, 1010, 198, 5, 2044, -100], [2, 1886, 186, 120, 0, 1538, -1486], [196, 1886, 194, 120, 0, 1352, -1484]],
    loecher: [[892, 1844, 328, 40, 7, 2080, 2700], [1308, 1844, 184, 40, 5, 2024, -100], [1580, 1844, 328, 40, 5, 2080, -96]],
  },
  f4: { ordner: "formulair04", name: "FIA F4", eigenesBild: false, spiegel: [553, 921], regeln: GLEICH, loecher: [], nummern: [[1174, 122, 0, 92], [1896, 122, 0, 92], [372, 1129, 90, 88]] },
  ray: { ordner: "raygr22", name: "Ray FF1600", eigenesBild: false, spiegel: [322, 130], regeln: GLEICH, loecher: [], nummern: [[1740, 1381, 0, 84], [1740, 673, 180, 84], [501, 1026, 90, 84]] },
};

/** Gibt es zu diesem iRacing-Ordner ein 3D-Auto? */
export const autoIdZu = (ordner: string): AutoId | null => (Object.keys(PLAENE) as AutoId[]).find((id) => PLAENE[id].ordner === ordner) ?? null;

type Bild = CanvasImageSource;
/** Feste Bilder eines Autos (null bei Formelautos): Scheiben und Fugen, Form der Löcher, Startnummern-Felder */
export type FesteBilder = { fest: Bild; loch: Bild; feld: Bild };
type Flaeche = CanvasRenderingContext2D;

/** Welcher Teil des Autobilds auf der Fläche zu sehen ist: Ecke in Pixeln von 2048 und Maßstab */
export type Sicht = { x: number; y: number; m: number };
/** Rechteck: x, y, Breite, Höhe in Pixeln von 2048 */
export type Kasten = [x: number, y: number, b: number, h: number];
const einstellen = (c: Flaeche, { x, y, m }: Sicht) => c.setTransform(m, 0, 0, m, -x * m, -y * m);

/** Ein Rechteck der Vorlage an seinen Platz im Autobild zeichnen */
function stueck(c: Flaeche, vorlage: Bild, [x, y, b, h, lage, tx, ty]: Regel, sicht: Sicht): void {
  if (x >= sicht.x + c.canvas.width / sicht.m || y >= sicht.y + c.canvas.height / sicht.m || x + b <= sicht.x || y + h <= sicht.y) return;
  const [a, bb, cc, d] = LAGEN[lage];
  c.save();
  einstellen(c, sicht);
  c.beginPath();
  c.rect(x, y, b, h);
  c.clip();
  // Umkehrung von X = a·x + b·y + tx: Drehungen und Spiegelungen um 90° sind ihre eigene Transponierte
  // (LAGEN rechnet mit ganzen Punkten; der halbe Punkt Versatz bei Spiegelung steckt in „+ 1“)
  const vx = tx + (a + bb < 0 ? 1 : 0), vy = ty + (cc + d < 0 ? 1 : 0);
  c.transform(a, bb, cc, d, -(a * vx + cc * vy), -(bb * vx + d * vy));
  c.drawImage(vorlage, 0, 0, KANTE, KANTE);
  c.restore();
}

/** flicken: eigenes Bild für die Löcher (nur GSRA-Designs), sonst füllt sie ein Stück aus der Nähe */
export type Zutaten = { nummer?: string; farben?: string[]; spiegel?: string; flicken?: Bild | null };
let hilfe: HTMLCanvasElement | null = null;
/**
 * Vorlage → Autobild auf die Fläche c (quadratisch, 2048 oder kleiner).
 * nummer: nur mitgeben, wenn eine Startnummer aufs Auto soll; spiegel: Farbe der Außenspiegel (sonst die Farbe daneben).
 * sicht: nur dieser Ausschnitt, die Fläche darf dann beliebig klein sein (Werkstatt: nur das Geänderte neu malen).
 */
export function autobildMalen(c: Flaeche, id: AutoId, vorlage: Bild, feste: FesteBilder | null, { nummer = "", farben, spiegel, flicken }: Zutaten = {}, sicht: Sicht = { x: 0, y: 0, m: c.canvas.width / KANTE }): void {
  const plan = PLAENE[id], { width: breite, height: hoehe } = c.canvas;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = "source-over";
  if (!plan.eigenesBild) { einstellen(c, sicht); c.drawImage(vorlage, 0, 0, KANTE, KANTE); }
  else {
    c.fillStyle = "#000";
    c.fillRect(0, 0, breite, hoehe);
    for (const r of plan.regeln) stueck(c, vorlage, r, sicht);
    einstellen(c, sicht);
    if (flicken) c.drawImage(flicken, 0, 0, KANTE, KANTE);
    else if (feste) {
      hilfe ??= document.createElement("canvas");
      if (hilfe.width !== breite || hilfe.height !== hoehe) { hilfe.width = breite; hilfe.height = hoehe; }
      const h = hilfe.getContext("2d")!;
      h.setTransform(1, 0, 0, 1, 0, 0);
      h.clearRect(0, 0, breite, hoehe);
      for (const r of plan.loecher) stueck(h, vorlage, r, sicht);
      einstellen(h, sicht);
      h.globalCompositeOperation = "destination-in";
      h.imageSmoothingQuality = "high";
      h.drawImage(feste.loch, 0, 0, KANTE, KANTE);
      h.globalCompositeOperation = "source-over";
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.drawImage(hilfe, 0, 0);
      einstellen(c, sicht);
    }
    if (feste) c.drawImage(feste.fest, 0, 0, KANTE, KANTE);
    // Spiegelgehäuse: kleines Feld unten rechts in der Farbe neben dem Spiegel (ringsum bleibt es schwarz: Kühler und Öffnungen)
    if (spiegel) { c.fillStyle = spiegel; c.fillRect(...GEHAEUSE); }
    else c.drawImage(vorlage, (plan.spiegel[0] - 2) * breiteVon(vorlage), (plan.spiegel[1] - 2) * breiteVon(vorlage), 4 * breiteVon(vorlage), 4 * breiteVon(vorlage), ...GEHAEUSE);
  }
  if (nummer) nummerMalen(c, id, nummer, feste, farben, sicht);
}
const GEHAEUSE: Kasten = [1980, 2031, 50, 17];

/** Überlappende Rechtecke zusammenlegen; mehr als acht werden zu einem */
export function zusammenfassen(liste: Kasten[]): Kasten[] {
  const aus: Kasten[] = [], mit = (a: Kasten, b: Kasten): Kasten => { const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]); return [x, y, Math.max(a[0] + a[2], b[0] + b[2]) - x, Math.max(a[1] + a[3], b[1] + b[3]) - y]; };
  for (let k of liste) {
    for (let i = 0; i < aus.length; i++) { const g = mit(aus[i], k); if (g[2] * g[3] <= (aus[i][2] * aus[i][3] + k[2] * k[3]) * 1.15) { k = g; aus.splice(i, 1); i = -1; } }
    aus.push(k);
  }
  return aus.length > 8 ? [aus.reduce(mit)] : aus;
}

/** Welche Rechtecke des Autobilds ändern sich, wenn sich dieses Rechteck der Vorlage ändert? */
export function bereicheImAutobild(id: AutoId, [X, Y, B, H]: Kasten): Kasten[] {
  const { regeln, loecher, spiegel: [sx, sy], eigenesBild } = PLAENE[id], aus: Kasten[] = [];
  for (const r of [...regeln, ...loecher]) {
    const [a, b, c, d] = LAGEN[r[4]], um = (u: number, v: number) => [a * (u - r[5]) + c * (v - r[6]), b * (u - r[5]) + d * (v - r[6])], [x1, y1] = um(X, Y), [x2, y2] = um(X + B, Y + H);
    const x = Math.max(r[0], Math.floor(Math.min(x1, x2)) - 1), y = Math.max(r[1], Math.floor(Math.min(y1, y2)) - 1), xe = Math.min(r[0] + r[2], Math.ceil(Math.max(x1, x2)) + 1), ye = Math.min(r[1] + r[3], Math.ceil(Math.max(y1, y2)) + 1);
    if (xe > x && ye > y) aus.push([x, y, xe - x, ye - y]);
  }
  if (eigenesBild && sx + 3 > X && sx - 3 < X + B && sy + 3 > Y && sy - 3 < Y + H) aus.push(GEHAEUSE);
  return aus;
}
const breiteVon = (b: Bild) => ("naturalWidth" in b ? b.naturalWidth : (b as HTMLCanvasElement | ImageBitmap).width) / KANTE;

/** Startnummer ins Autobild; für die Vorlage ist die Sicht verschoben (siehe nummerInVorlage) */
function nummerMalen(c: Flaeche, id: AutoId, nummer: string, feste: FesteBilder | null, farben: string[] | undefined, sicht: Sicht): void {
  c.save();
  einstellen(c, sicht);
  if (feste) c.drawImage(feste.feld, 0, 0, KANTE, KANTE);
  c.textAlign = "center";
  c.lineJoin = "round";
  PLAENE[id].nummern.forEach(([x, y, dreh, groesse, farbe], i) => {
    const g = groesse * (nummer.length > 2 ? 0.72 : 1);
    einstellen(c, sicht);
    c.translate(x, y);
    c.rotate((dreh * Math.PI) / 180);
    c.font = `italic 900 ${g}px "Segoe UI Black", "Arial Black", Impact, system-ui, sans-serif`;
    c.fillStyle = farbe ?? farben?.[i] ?? "#fff";
    c.fillText(nummer, 0, g * 0.35);
  });
  c.restore();
}

/** Startnummer an dieselben Stellen der Vorlage malen (nur zum Ansehen, nie in die Datei fürs Spiel) */
export function nummerInVorlage(c: Flaeche, id: AutoId, nummer: string, feste: FesteBilder | null, farben?: string[]): void {
  nummerMalen(c, id, nummer, feste, farben, { x: 0, y: -PLAENE[id].regeln[0][6], m: c.canvas.width / KANTE }); // alle Felder liegen im großen Karosserie-Stück
}

let probe: CanvasRenderingContext2D | null = null;
/** Schriftfarbe je Startnummer: dunkel auf hellem Lack, hell auf dunklem (nur bei Autos ohne eigenes Nummernfeld nötig) */
export function nummerFarben(id: AutoId, vorlage: Bild): string[] | undefined {
  if (PLAENE[id].eigenesBild) return undefined;
  probe ??= Object.assign(document.createElement("canvas"), { width: 4, height: 4 }).getContext("2d", { willReadFrequently: true });
  const s = breiteVon(vorlage);
  return PLAENE[id].nummern.map(([x, y]) => {
    probe!.drawImage(vorlage, (x - 40) * s, (y - 40) * s, 80 * s, 80 * s, 0, 0, 4, 4);
    const d = probe!.getImageData(0, 0, 4, 4).data;
    let hell = 0;
    for (let i = 0; i < d.length; i += 4) hell += d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
    return hell / 16 > 140 ? "#0a1433" : "#fff";
  });
}

/** Stelle im Autobild → Stelle in der Vorlage (beides in Pixeln von 2048); null = gehört zu keinem Stück */
export function zurVorlage(id: AutoId, x: number, y: number): Pkt | null {
  const r = PLAENE[id].regeln.filter((z) => x >= z[0] && y >= z[1] && x < z[0] + z[2] && y < z[1] + z[3]).pop(); // bei Überlappung gilt das zuletzt gemalte
  if (!r) return null;
  const [a, b, c, d] = LAGEN[r[4]];
  return [a * x + b * y + r[5], c * x + d * y + r[6]];
}
/** Umrechnung des Stücks, zu dem diese Stelle im Autobild gehört (für ganze Dreiecke: alle Ecken mit demselben Stück) */
export function stueckBei(id: AutoId, x: number, y: number): ((x: number, y: number) => Pkt) | null {
  const r = PLAENE[id].regeln.filter((z) => x >= z[0] && y >= z[1] && x < z[0] + z[2] && y < z[1] + z[3]).pop();
  if (!r) return null;
  const [a, b, c, d] = LAGEN[r[4]];
  return (u, v) => [a * u + b * v + r[5], c * u + d * v + r[6]];
}
/** Stelle in der Vorlage → alle Stellen im Autobild, die sie benutzen */
export function zumAutobild(id: AutoId, X: number, Y: number): Pkt[] {
  return PLAENE[id].regeln.flatMap((r) => {
    const [a, b, c, d] = LAGEN[r[4]], dx = X - r[5], dy = Y - r[6], x = a * dx + c * dy, y = b * dx + d * dy;
    return x >= r[0] && y >= r[1] && x < r[0] + r[2] && y < r[1] + r[3] ? [[x, y] as Pkt] : [];
  });
}
