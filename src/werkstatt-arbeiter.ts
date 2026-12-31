// GSRA-Werkstatt – rechnet Muster im Hintergrund, damit sich beim Ziehen am Regler nichts verhakt (Auftrag und Antwort: werkstatt-malen.ts)
import type { AnArbeiter, VomArbeiter } from "./werkstatt-malen";
import { deckungNeu, musterRechnen, schablonen, umrisse, type Karte } from "./werkstatt-muster";

const buehne = self as unknown as { onmessage: ((e: MessageEvent<AnArbeiter>) => void) | null; postMessage: (a: VomArbeiter, mit: Transferable[]) => void };
const karten = new Map<string, Karte>();
buehne.onmessage = async ({ data: a }) => {
  if (a.art === "karte") { // es ist immer nur ein Auto in Arbeit
    karten.clear();
    karten.set(a.auto, a.karte);
    const bild = await createImageBitmap(new ImageData(umrisse(a.karte, 1024), 1024, 1024));
    buehne.postMessage({ umriss: bild }, [bild]);
    return;
  }
  const karte = karten.get(a.auto);
  if (!karte) return;
  const d = deckungNeu(a.kante);
  musterRechnen(karte, a.muster, a.werte, d);
  const [zweit, akzent] = await Promise.all(schablonen(d).map((p) => createImageBitmap(new ImageData(p, a.kante, a.kante))));
  buehne.postMessage({ nr: a.nr, zweit, akzent }, [zweit, akzent]);
};
