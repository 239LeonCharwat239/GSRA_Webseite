// Wie groß stehen die Bilder im Anruf, und wie viel Leitung braucht ein Bild dieser Größe? Reine Rechenregeln ohne Browser,
// geprüft in tests/ui/anruf-daten.test.mjs.
//  * Raster: Die Kacheln werden so groß, wie es der Platz erlaubt – zwei Personen füllen das ganze Fenster.
//  * Datensparen wie bei den großen Anbietern: Jedes Gerät sagt den anderen, wie groß es ihr Bild gerade zeigt. Gesendet wird nur
//    diese Größe; ein verdecktes Bild wird gar nicht gesendet. So bleibt das große Bild scharf und das kleine kostet fast nichts.

export type Sparen = "auto" | "beste" | "sparen";
export interface Raster { spalten: number; breite: number; hoehe: number }

/** Größte Kacheln für n Bilder auf w × h. Quer bleiben sie zwischen 16:9 und 4:3, hochkant dürfen sie höher als breit sein */
export function raster(w: number, h: number, n: number, abstand = 10): Raster {
  let best: Raster = { spalten: 1, breite: 0, hoehe: 0 };
  const hoechstens = w < h ? 1.3 : 3 / 4;
  for (let spalten = 1; spalten <= Math.max(1, n); spalten++) {
    const reihen = Math.ceil(n / spalten), b0 = (w - abstand * (spalten - 1)) / spalten, h0 = (h - abstand * (reihen - 1)) / reihen;
    if (b0 <= 0 || h0 <= 0) continue;
    const hoehe = Math.min(h0, b0 * hoechstens), breite = Math.min(b0, (hoehe * 16) / 9);
    if (breite * hoehe > best.breite * best.hoehe) best = { spalten, breite: Math.floor(breite), hoehe: Math.floor(hoehe) };
  }
  return best;
}

/** Stufen, in denen Bilder angefordert werden: Kleine Änderungen am Fenster stellen nicht ständig um. 0 = gerade nicht zu sehen */
export const STUFEN = [0, 180, 270, 360, 540, 720, 1080] as const;
export const stufeFuer = (hoehe: number): number => (hoehe <= 0 ? 0 : STUFEN.find((s) => s >= hoehe * 0.88) ?? 1080);

/** So viel Bit je Sekunde braucht ein sauberes Kamerabild dieser Höhe (24 bis 30 Bilder je Sekunde) */
const BIT: readonly (readonly [number, number])[] = [[180, 130_000], [270, 240_000], [360, 420_000], [540, 850_000], [720, 1_450_000], [1080, 3_000_000]];
export function bitFuer(hoehe: number, schirm = false): number {
  const mal = schirm ? 1.9 : 1; // Schrift braucht mehr
  if (hoehe <= BIT[0][0]) return BIT[0][1] * mal;
  for (let i = 1; i < BIT.length; i++) if (hoehe <= BIT[i][0]) { const [h0, b0] = BIT[i - 1], [h1, b1] = BIT[i]; return Math.round((b0 + ((b1 - b0) * (hoehe - h0)) / (h1 - h0)) * mal); }
  return BIT[BIT.length - 1][1] * mal;
}

/** Was wirklich gesendet wird: nie größer als gewünscht, und nie mehr Bildpunkte, als die erlaubte Leitung sauber trägt */
export function sendung(quelle: number, gewuenscht: number, hoechstBit: number, schirm = false): { aktiv: boolean; teilen: number; bit: number } {
  if (gewuenscht <= 0) return { aktiv: false, teilen: 1, bit: BIT[0][1] };
  const da = quelle > 0 ? quelle : 720;
  let hoehe = Math.min(da, gewuenscht);
  // Lieber kleiner und scharf als groß und verwaschen. Ein Bildschirm bleibt lesbar: nie unter halber Größe
  const unten = schirm ? da / 2 : 120;
  while (hoehe > unten && bitFuer(hoehe, schirm) > hoechstBit * 1.35) hoehe = Math.max(unten, hoehe * 0.85);
  return { aktiv: true, teilen: Math.max(1, Math.round((da / hoehe) * 100) / 100), bit: Math.round(Math.min(hoechstBit, bitFuer(hoehe, schirm))) };
}

/** Sprechpausen werden nicht gesendet, verlorene Silben aus dem nächsten Paket ergänzt. Gilt nur für die Stimme, nicht für den Ton
 *  eines geteilten Bildschirms (der zweite Tonteil bleibt unberührt) */
export function pausenSparen(sdp: string): string {
  const teile = sdp.split(/(?=^m=)/m), i = teile.findIndex((t) => t.startsWith("m=audio"));
  const nr = teile[i]?.match(/^a=rtpmap:(\d+) opus\//im)?.[1];
  if (!nr) return sdp;
  const zeile = new RegExp(`^a=fmtp:${nr} (.*?)(\\r?)$`, "m");
  teile[i] = zeile.test(teile[i])
    ? teile[i].replace(zeile, (_, alt: string, cr: string) => `a=fmtp:${nr} ${[...alt.split(";").map((x) => x.trim()).filter((x) => x && !/^(usedtx|useinbandfec)=/.test(x)), "useinbandfec=1", "usedtx=1"].join(";")}${cr}`)
    : teile[i].replace(new RegExp(`^(a=rtpmap:${nr} .*?)(\\r?)$`, "m"), (_, z: string, cr: string) => `${z}${cr}\na=fmtp:${nr} useinbandfec=1;usedtx=1${cr}`);
  return teile.join("");
}
