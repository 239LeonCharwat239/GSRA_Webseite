// GSRA – Lackierungen umrechnen (alles auf dem eigenen Gerät): TGA lesen, TGA für iRacing schreiben, Paket für die App packen.
// iRacing erwartet ein TGA mit 24 Bit und RLE, 1024 × 1024 oder 2048 × 2048 Pixel
// (https://support.iracing.com/support/solutions/articles/31000133480). Gespeichert wird bei uns WebP: ein Bruchteil der Größe.
// Dieses Modul rechnet nur mit Bytes, ohne Seite und ohne Netz – so lässt es sich im Test genau prüfen.

export type Bild = { breite: number; hoehe: number; /** RGBA, oben links beginnend */ punkte: Uint8ClampedArray<ArrayBuffer> };

export const GROESSEN = [1024, 2048] as const;
/** Bis zu dieser Kantenlänge wird gelesen (größere Vorlagen rechnet die Seite auf 2048 herunter) */
const KANTE_MAX = 8192;

/** TGA lesen: Farbbilder mit 24 oder 32 Bit, unkomprimiert oder RLE. null = kein lesbares TGA */
export function tgaLesen(b: Uint8Array): Bild | null {
  if (b.length < 18) return null;
  const art = b[2], bit = b[16], breite = b[12] | (b[13] << 8), hoehe = b[14] | (b[15] << 8), lage = b[17];
  if ((art !== 2 && art !== 10) || (bit !== 24 && bit !== 32) || b[1] !== 0 || !breite || !hoehe || breite > KANTE_MAX || hoehe > KANTE_MAX) return null;
  const je = bit / 8, zahl = breite * hoehe, punkte = new Uint8ClampedArray(zahl * 4);
  const vonOben = Boolean(lage & 0x20), vonRechts = Boolean(lage & 0x10);
  let i = 18 + b[0], n = 0;
  // n = wievielter Punkt der Datei → Platz im Bild (oben links beginnend)
  const setzen = (von: number) => {
    const x = n % breite, y = (n - x) / breite;
    const p = ((vonOben ? y : hoehe - 1 - y) * breite + (vonRechts ? breite - 1 - x : x)) * 4;
    punkte[p] = b[von + 2];
    punkte[p + 1] = b[von + 1];
    punkte[p + 2] = b[von];
    punkte[p + 3] = 255; // wie im Spiel: Die Farbe zählt auch dort, wo die Datei durchsichtig ist
    n++;
  };
  if (art === 2) {
    if (b.length < i + zahl * je) return null;
    for (; n < zahl; i += je) setzen(i);
  } else {
    while (n < zahl) {
      const k = b[i++], laenge = (k & 127) + 1, lauf = k > 127;
      if (k === undefined || i + (lauf ? je : laenge * je) > b.length || n + laenge > zahl) return null;
      for (let j = 0; j < laenge; j++) setzen(lauf ? i : i + j * je);
      i += lauf ? je : laenge * je;
    }
  }
  return { breite, hoehe, punkte };
}

/** TGA für iRacing: 24 Bit, RLE, unten links beginnend (so schreiben es auch Zeichenprogramme) */
export function tgaSchreiben(punkte: Uint8ClampedArray, kante: number): Uint8Array<ArrayBuffer> {
  const aus = new Uint8Array(18 + kante * kante * 3 + kante * Math.ceil(kante / 128)); // schlimmster Fall: nichts wiederholt sich
  aus.set([0, 0, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0, kante & 255, kante >> 8, kante & 255, kante >> 8, 24, 0]);
  let i = 18;
  const farbe = new Uint32Array(kante);
  for (let y = kante - 1; y >= 0; y--) {
    for (let x = 0, p = y * kante * 4; x < kante; x++, p += 4) farbe[x] = (punkte[p] << 16) | (punkte[p + 1] << 8) | punkte[p + 2];
    let x = 0;
    while (x < kante) {
      let lauf = 1;
      while (x + lauf < kante && lauf < 128 && farbe[x + lauf] === farbe[x]) lauf++;
      if (lauf > 1) {
        aus[i++] = 127 + lauf;
        const f = farbe[x];
        aus[i++] = f & 255; aus[i++] = (f >> 8) & 255; aus[i++] = f >> 16;
        x += lauf;
        continue;
      }
      let einzeln = 1; // bis zur nächsten Wiederholung
      while (x + einzeln < kante && einzeln < 128 && (x + einzeln + 1 >= kante || farbe[x + einzeln] !== farbe[x + einzeln + 1])) einzeln++;
      aus[i++] = einzeln - 1;
      for (let j = 0; j < einzeln; j++) {
        const f = farbe[x + j];
        aus[i++] = f & 255; aus[i++] = (f >> 8) & 255; aus[i++] = f >> 16;
      }
      x += einzeln;
    }
  }
  return aus.slice(0, i);
}

export type Auftrag = { tat: "legen" | "weg"; ordner: string; id?: string; titel?: string; eigene_nummer?: boolean; nummer?: number | null };

/** Paket für die App (lackablage.rs): Kennung, dann je Teil Länge und Inhalt – Auftrag, Auto-Bild, Glanz (leer = keiner) */
export function paketPacken(auftrag: Auftrag, bild: Uint8Array | null, glanz: Uint8Array | null): Uint8Array<ArrayBuffer> {
  const teile = [new TextEncoder().encode(JSON.stringify(auftrag)), bild ?? new Uint8Array(0), glanz ?? new Uint8Array(0)];
  const kennung = new TextEncoder().encode("GSRALACK1\n");
  const aus = new Uint8Array(kennung.length + teile.reduce((s, t) => s + 4 + t.length, 0));
  aus.set(kennung);
  let i = kennung.length;
  for (const t of teile) {
    new DataView(aus.buffer).setUint32(i, t.length, true);
    aus.set(t, i + 4);
    i += 4 + t.length;
  }
  return aus;
}
