// Gemeinsame Ecken zusammenlegen (22.12.: gute Grafik auch auf schwachen Geräten).
//
// Jedes Dreieck brachte bisher seine drei Ecken selbst mit; auf glatten Flächen gehört eine Ecke aber zu bis zu sechs
// Dreiecken und wurde genauso oft gerechnet. Hier wird jede Ecke nur einmal abgelegt, die Dreiecke zeigen über Nummern
// darauf. Das Bild ist Bildpunkt für Bildpunkt dasselbe, die Grafikkarte hat nur viel weniger zu tun.

/** Werte je Ecke: Ort 3, Normale 3, Farbe 3, Material 1 */
export const WERTE_JE_ECKE = 10;

/** ecken = jede Ecke einmal; folge = Nummern in der alten Reihenfolge (die n-te alte Ecke steht bei folge[n]) */
export function eckenTeilen(daten: Float32Array, breit = WERTE_JE_ECKE): { ecken: Float32Array; folge: Uint32Array } {
  const n = Math.floor(daten.length / breit), roh = new Uint32Array(daten.buffer, daten.byteOffset, n * breit);
  let platz = 16;
  while (platz < n * 2) platz *= 2;
  // offene Streutabelle: Eintrag = Nummer der Ecke + 1, 0 = frei
  const tafel = new Uint32Array(platz), maske = platz - 1, folge = new Uint32Array(n), neu = new Uint32Array(n * breit);
  let zahl = 0;
  for (let i = 0; i < n; i++) {
    const o = i * breit;
    let h = 2166136261;
    for (let k = 0; k < breit; k++) h = Math.imul(h ^ roh[o + k], 16777619) ^ (h >>> 15);
    h ^= h >>> 13;
    for (let p = h & maske; ; p = (p + 1) & maske) {
      const e = tafel[p];
      if (!e) {
        tafel[p] = ++zahl;
        folge[i] = zahl - 1;
        const z = (zahl - 1) * breit;
        for (let k = 0; k < breit; k++) neu[z + k] = roh[o + k];
        break;
      }
      const z = (e - 1) * breit;
      let k = 0;
      while (k < breit && neu[z + k] === roh[o + k]) k++;
      if (k === breit) { folge[i] = e - 1; break; }
    }
  }
  return { ecken: new Float32Array(neu.buffer.slice(0, zahl * breit * 4)), folge };
}
