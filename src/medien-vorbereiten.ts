// GSRA – Fotos und Videos vor dem Senden im Chat vorbereiten: Vorschaubilder und kleinere Videos.
// Alles läuft auf dem Gerät der sendenden Person; hochgeladen wird erst das fertige, verkleinerte Ergebnis.
//
// - Vorschaubild (JPEG, längste Seite 640 px) für Fotos und Videos: Der Chat zeigt zuerst nur das kleine Bild,
//   das Original lädt erst beim Öffnen. Videos werden im Chat gar nicht mehr vorgeladen. Das spart Ladezeit auf dem
//   Handy und Datenvolumen bei Supabase (ein Foto: etwa 50 KB statt 1–3 MB, ein Video: 0 statt einige MB).
// - Videos über 8 MB oder mit mehr als 1280 px werden auf höchstens 1280 px (720p, H.264) umgerechnet. Lange Videos
//   bekommen eine kleinere Auflösung, damit sie in die Grenze des Kontos passen (SQL 076) – niemand muss selbst rechnen.
//   Die Umrechnung nutzt die Video-Hardware des Geräts (WebCodecs) über die Bibliothek „mediabunny“, die erst geladen
//   wird, wenn ein Video vorbereitet wird.
// - Metadaten (Aufnahmeort, Gerät) werden bei jedem Video entfernt – auch kleine Videos werden dafür neu verpackt.
//
// Der Messenger ist ein klassisches Skript und ruft window.gsraMedienVorbereiten(datei, fortschritt, grenze in MB) auf.

export const MAX_UPLOAD = 50 * 1024 * 1024;
const MAX_EINGANG_VIDEO = 1024 * 1024 * 1024;
const VORSCHAU_SEITE = 640;
const VIDEO_UMRECHNEN_AB = 8 * 1024 * 1024;

export type Vorbereitet = {
  datei: File;
  vorschau: Blob | null;
  dauer: number | null;
};

export class MedienFehler extends Error {}

const TON = 96_000; // Datenrate des Tons in Bit je Sekunde
// Längste Seite in Pixeln, übliche Datenrate dafür und die kleinste, mit der es noch gut aussieht
const STUFEN = [[1280, 2_500_000, 1_400_000], [960, 1_400_000, 750_000], [720, 800_000, 400_000], [480, 400_000, 180_000]] as const;

/** Auflösung und Datenrate, mit denen ein Video dieser Länge sicher in die Grenze passt (null = zu lang) */
export function videoZiel(dauer: number | null, grenze: number): { seite: number; rate: number } | null {
  const platz = dauer ? (grenze * 8 * 0.9) / dauer - TON : Infinity;
  const stufe = STUFEN.find(([, , mindestens]) => platz >= mindestens);
  return stufe ? { seite: stufe[0], rate: Math.round(Math.min(stufe[1], platz)) } : null;
}
/** So viele volle Minuten passen höchstens in die Grenze */
export const hoechstMinuten = (grenze: number): number => Math.floor((grenze * 8 * 0.9) / (STUFEN[STUFEN.length - 1][2] + TON) / 60);

const istVideo = (d: Blob) => d.type.startsWith("video/");
// Animierte GIFs bleiben unverändert (ein Standbild würde die Animation verstecken); HEIC kann der Browser oft nicht lesen
const vorschauFuerBild = (d: Blob) => /^image\/(jpeg|png|webp)$/.test(d.type);

function alsJpeg(quelle: CanvasImageSource, breite: number, hoehe: number): Promise<Blob | null> {
  const faktor = Math.min(1, VORSCHAU_SEITE / Math.max(breite, hoehe, 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(breite * faktor));
  canvas.height = Math.max(1, Math.round(hoehe * faktor));
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);
  ctx.drawImage(quelle, 0, 0, canvas.width, canvas.height);
  return new Promise((fertig) => canvas.toBlob((b) => fertig(b && b.size > 0 ? b : null), "image/jpeg", 0.75));
}

export async function bildVorschau(datei: Blob): Promise<Blob | null> {
  if (!vorschauFuerBild(datei) || typeof createImageBitmap !== "function") return null;
  try {
    const bild = await createImageBitmap(datei, { imageOrientation: "from-image" });
    try {
      return await alsJpeg(bild, bild.width, bild.height);
    } finally {
      bild.close();
    }
  } catch {
    return null;
  }
}

// Länge und ein Standbild eines Videos – über ein unsichtbares Video-Element (nur lokal auf dem Gerät)
export function videoAnalyse(datei: Blob): Promise<{ vorschau: Blob | null; dauer: number | null; seite: number }> {
  return new Promise((fertig) => {
    const adresse = URL.createObjectURL(datei);
    const video = document.createElement("video");
    let erledigt = false;
    const ende = (vorschau: Blob | null) => {
      if (erledigt) return;
      erledigt = true;
      window.clearTimeout(notbremse);
      const dauer = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null;
      const seite = Math.max(video.videoWidth, video.videoHeight);
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(adresse);
      fertig({ vorschau, dauer, seite });
    };
    const notbremse = window.setTimeout(() => ende(null), 15000);
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.addEventListener("error", () => ende(null), { once: true });
    video.addEventListener("loadedmetadata", () => {
      // Ein Bild aus dem ersten Drittel (höchstens Sekunde 1) – das allererste Bild ist oft schwarz
      video.currentTime = Number.isFinite(video.duration) ? Math.min(1, video.duration / 3) : 0.1;
    }, { once: true });
    video.addEventListener("seeked", () => {
      if (!video.videoWidth || !video.videoHeight) { ende(null); return; }
      void alsJpeg(video, video.videoWidth, video.videoHeight).then(ende, () => ende(null));
    }, { once: true });
    video.src = adresse;
  });
}

// Video umrechnen (H.264) – oder ohne ziel nur ohne Metadaten neu verpacken.
// null = nicht möglich (bzw. beim Verkleinern nicht kleiner) → Original verwenden.
export async function videoVerkleinern(datei: File, fortschritt?: (anteil: number) => void, ziel: { seite: number; rate: number } | null = null): Promise<File | null> {
  if (ziel && (typeof VideoEncoder === "undefined" || typeof VideoDecoder === "undefined")) return null;
  try {
    const { umrechnen } = await import("./video-umrechnen");
    const ergebnis = await umrechnen(datei, fortschritt, ziel);
    if (!ergebnis || ergebnis.byteLength === 0 || (ziel && ergebnis.byteLength >= datei.size)) return null;
    const name = `${datei.name.replace(/\.[^.]+$/, "") || "video"}.mp4`;
    return new File([ergebnis], name, { type: "video/mp4", lastModified: Date.now() });
  } catch (err) {
    console.warn("Video konnte nicht verkleinert werden, das Original wird verwendet:", err);
    return null;
  }
}

export async function vorbereiten(original: File, fortschritt?: (anteil: number) => void, grenzeMb = 50): Promise<Vorbereitet> {
  const grenze = Math.min(MAX_UPLOAD, grenzeMb * 1024 * 1024), mb = Math.round(grenze / 1024 / 1024), mitAbo = grenze < MAX_UPLOAD;
  if (istVideo(original)) {
    if (original.size > MAX_EINGANG_VIDEO) throw new MedienFehler("Das Video ist zu groß (höchstens 1 GB). Bitte kürze es vor dem Senden.");
    const { vorschau, dauer, seite } = await videoAnalyse(original);
    let datei = original;
    // Große Dateien und hohe Auflösungen (z. B. kurze 4K-Clips) umrechnen; kleine Videos bleiben unverändert.
    // seite = 0: Der Browser kann das Video nicht abspielen – die Umrechnung versucht es trotzdem (eigene Decoder).
    if (original.size > Math.min(VIDEO_UMRECHNEN_AB, grenze) || seite > STUFEN[0][0] || seite === 0) {
      const ziel = videoZiel(dauer, grenze);
      if (!ziel && original.size > grenze) {
        throw new MedienFehler(`Dieses Video ist zu lang zum Senden. Bitte kürze es auf höchstens ${hoechstMinuten(grenze)} Minuten.${mitAbo ? " Längere Videos sendest du mit dem Pole-Abo." : ""}`);
      }
      if (ziel) {
        datei = (await videoVerkleinern(original, fortschritt, ziel)) ?? original;
        // Sehr unruhige Bilder brauchen manchmal mehr Platz als geplant: einmal passend nachrechnen
        if (datei !== original && datei.size > grenze) {
          datei = (await videoVerkleinern(original, fortschritt, { ...ziel, rate: Math.round(ziel.rate * (grenze / datei.size) * 0.85) })) ?? datei;
        }
      }
    }
    // Kleine Videos (und solche, die sich nicht verkleinern ließen): ohne Metadaten neu verpacken – Handys speichern
    // dort oft den Aufnahmeort. Klappt das nicht, bleibt es beim Original.
    if (datei === original) datei = (await videoVerkleinern(original, fortschritt)) ?? original;
    if (datei.size > grenze) throw new MedienFehler(`Das Video ist auch verkleinert größer als ${mb} MB. Bitte kürze es vor dem Senden.${mitAbo ? " Größere Videos sendest du mit dem Pole-Abo." : ""}`);
    return { datei, vorschau, dauer };
  }
  if (original.size > grenze) throw new MedienFehler(`Diese Datei ist größer als ${mb} MB${mitAbo ? ". Größere Dateien sendest du mit dem Pole-Abo." : " und kann nicht gesendet werden."}`);
  return { datei: original, vorschau: await bildVorschau(original), dauer: null };
}

declare global {
  interface Window {
    gsraMedienVorbereiten?: typeof vorbereiten;
    gsraMedienFehler?: typeof MedienFehler;
  }
}
window.gsraMedienVorbereiten = vorbereiten;
window.gsraMedienFehler = MedienFehler;
