// Runde als Video: Bilder zu einer MP4-Datei (H.264) zusammensetzen. Wird erst geladen, wenn wirklich ein Video entsteht.
//
// Gerechnet wird Bild für Bild und nicht mitgeschnitten: Auch auf einem langsamen PC ruckelt das fertige Video nicht, es
// dauert dann nur länger. Umgerechnet wird mit der Video-Hardware des Geräts (WebCodecs) über die Bibliothek „mediabunny“
// (MPL-2.0, feste Version in package.json – dieselbe wie auf der Webseite). Nichts wird hochgeladen.
//
// Die Datei wächst in einem Zwischenspeicher auf der Platte (Speicher der App), nicht im Arbeitsspeicher: Eine lange Runde
// in 1080p wird mehrere hundert MB groß. Kann das Gerät das nicht, bleibt sie im Arbeitsspeicher.
import { BufferTarget, canEncodeVideo, CanvasSource, Mp4OutputFormat, Output, Quality, StreamTarget } from "mediabunny";

export type VideoAuftrag = {
  breite: number; hoehe: number; rate: number; bit: number; bilder: number;
  leinwand: HTMLCanvasElement;
  /** Bild i auf die Leinwand zeichnen; false = die 3D-Ansicht ist ausgefallen */
  zeichnen: (i: number) => boolean;
  fortschritt: (fertig: number, gesamt: number) => void;
  /** wird vor jedem Bild gefragt; liefert sie ein Versprechen, wartet das Video (z. B. solange gefahren wird) */
  warten?: () => Promise<void> | null;
  abbruch: AbortSignal;
};

const VORSILBE = "gsra-video-";
/** Größte Datei im Arbeitsspeicher, wenn der Zwischenspeicher auf der Platte fehlt */
export const SPEICHER_MAX = 400_000_000;

export class VideoFehler extends Error {}

const ordner = async (): Promise<FileSystemDirectoryHandle | null> => {
  try {
    return (await navigator.storage?.getDirectory?.()) ?? null;
  } catch {
    return null; // privater Modus
  }
};

/** Reste früherer Videos im Zwischenspeicher löschen (beim Start der App und vor jedem neuen Video) */
export async function videoResteLoeschen(): Promise<void> {
  const o = await ordner();
  if (!o) return;
  const namen: string[] = [];
  for await (const n of (o as unknown as { keys(): AsyncIterable<string> }).keys()) if (n.startsWith(VORSILBE)) namen.push(n);
  for (const n of namen) await o.removeEntry(n).catch(() => undefined); // noch offen: beim nächsten Mal
}

/** Kann dieses Gerät ein Video in dieser Größe schreiben? */
export async function videoMoeglich(breite: number, hoehe: number, rate: number, bit: number): Promise<boolean> {
  if (typeof VideoEncoder !== "function") return false;
  return canEncodeVideo("avc", { width: breite, height: hoehe, frameRate: rate, quality: new Quality({ bitrate: bit }) }).catch(() => false);
}

/** Kurz an die Oberfläche abgeben, damit „Abbrechen“ ankommt – ohne Zeitgeber, die im Hintergrund auf 1 s gebremst werden */
const kanal = typeof MessageChannel === "function" ? new MessageChannel() : null;
const luft = () => new Promise<void>((weiter) => {
  if (!kanal) return void setTimeout(weiter, 0);
  kanal.port1.onmessage = () => weiter();
  kanal.port2.postMessage(0);
});

/** Schreibt das Video und liefert die fertige Datei; null = abgebrochen */
export async function videoSchreiben(a: VideoAuftrag): Promise<Blob | null> {
  if (!(await videoMoeglich(a.breite, a.hoehe, a.rate, a.bit))) throw new VideoFehler("Dieses Gerät kann in dieser Größe kein Video schreiben. Versuch es mit 720p.");
  await videoResteLoeschen().catch(() => undefined);
  const o = await ordner();
  let griff: FileSystemFileHandle | null = null, schreiber: FileSystemWritableFileStream | null = null;
  try {
    if (o) {
      griff = await o.getFileHandle(`${VORSILBE}${crypto.randomUUID()}.mp4`, { create: true });
      schreiber = await griff.createWritable();
    }
  } catch {
    griff = schreiber = null;
  }
  if (!schreiber && (a.bilder / a.rate) * (a.bit / 8) > SPEICHER_MAX) throw new VideoFehler("Für ein so langes Video fehlt der Zwischenspeicher. Wähl 720p oder eine einzelne Kurve.");
  const speicher = schreiber ? null : new BufferTarget();
  // Mit Zwischenspeicher steht das Inhaltsverzeichnis am Ende der Datei (sie wird fortlaufend geschrieben); alle
  // Programme und Chats lesen das. Im Arbeitsspeicher kommt es an den Anfang.
  const ausgabe = new Output({
    format: new Mp4OutputFormat({ fastStart: schreiber ? false : "in-memory" }),
    target: schreiber ? new StreamTarget(schreiber as unknown as ConstructorParameters<typeof StreamTarget>[0], { chunked: true, chunkSize: 4 * 1024 * 1024 }) : speicher!,
  });
  const quelle = new CanvasSource(a.leinwand, { codec: "avc", quality: new Quality({ bitrate: a.bit }), keyFrameInterval: 2, latencyMode: "quality" });
  ausgabe.addVideoTrack(quelle, { frameRate: a.rate });
  const weg = async () => {
    await ausgabe.cancel().catch(() => undefined);
    if (o && griff) await o.removeEntry(griff.name).catch(() => undefined);
  };
  try {
    await ausgabe.start();
    for (let i = 0, zuletzt = performance.now(); i < a.bilder; i++) {
      const pause = a.warten?.();
      if (pause) await pause;
      if (a.abbruch.aborted) { await weg(); return null; }
      if (!a.zeichnen(i)) throw new VideoFehler("Die 3D-Ansicht ist ausgefallen. Öffne den Vergleich noch einmal und versuch es erneut.");
      await quelle.add(i / a.rate, 1 / a.rate);
      const jetzt = performance.now();
      if (jetzt - zuletzt > 40) {
        a.fortschritt(i + 1, a.bilder);
        await luft();
        zuletzt = performance.now();
      }
    }
    if (a.abbruch.aborted) { await weg(); return null; }
    a.fortschritt(a.bilder, a.bilder);
    await ausgabe.finalize();
  } catch (e) {
    await weg();
    throw e;
  }
  if (griff) {
    const d = await griff.getFile();
    return d.slice(0, d.size, "video/mp4");
  }
  if (!speicher?.buffer) throw new VideoFehler("Das Video ist leer geblieben. Versuch es noch einmal.");
  return new Blob([speicher.buffer], { type: "video/mp4" });
}
