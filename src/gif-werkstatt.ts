// GIF-Macher: aus einem Video oder einer GIF-Datei ein kurzer Clip ohne Ton. Gespeichert wird er als Video (H.264) – das ist
// etwa zehnmal kleiner als eine GIF-Datei und läuft überall. Alles rechnet auf dem Gerät; das Video selbst wird nie hochgeladen.
// Vorschau und Ergebnis benutzen dieselben Bilder: Was man sieht, wird gesendet.

import { BlobSource, BufferTarget, CanvasSink, CanvasSource, canEncodeVideo, Input, MATROSKA, MP4, Mp4OutputFormat, Output, QTFF, Quality, WEBM } from "mediabunny";
import { el, fenster, knopf, textFeld, toast } from "./gruppen-fenster";
import { flaeche, schreiben, stift, TEXTFARBEN, type Flaeche } from "./sticker-bild";
import { chips, dateiWahl, farbwahl, gruppe, regler, type Fertig } from "./sticker-werkstatt";

const SEITE = 480, GRENZE = 2 * 1024 * 1024 - 4096, BILDER_JE_S = 20;
type Tempo = "normal" | "schnell" | "zeitlupe" | "zurueck";
/** Faktor und längste Auswahl: Der fertige Clip dauert nie länger als sechs Sekunden */
const TEMPO: Record<Tempo, { faktor: number; max: number; name: string; icon: string }> = {
  normal: { faktor: 1, max: 6, name: "Normal", icon: "fa-play" }, schnell: { faktor: 2, max: 10, name: "Schnell", icon: "fa-forward" },
  zeitlupe: { faktor: 0.5, max: 3, name: "Zeitlupe", icon: "fa-gauge-simple" }, zurueck: { faktor: 1, max: 3, name: "Hin und zurück", icon: "fa-right-left" },
};
class Unlesbar extends Error {}

/** Quelle der Bilder: „bilder“ liefert zu jeder Zeit das passende Bild, schon verkleinert */
interface Quelle { dauer: number; breite: number; hoehe: number; bilder: (zeiten: number[], breite: number, hoehe: number, weiter: () => boolean) => Promise<Flaeche[]>; zu: () => void }

async function ausVideo(datei: File): Promise<Quelle> {
  const input = new Input({ source: new BlobSource(datei), formats: [MP4, QTFF, WEBM, MATROSKA] }), spur = await input.getPrimaryVideoTrack().catch(() => null);
  if (!spur) throw new Unlesbar("In dieser Datei ist kein Video. Nimm ein Video (MP4, MOV, WebM) oder ein GIF.");
  if (!(await spur.canDecode())) throw new Unlesbar("Dieses Video-Format kann dein Browser nicht lesen. In der GSRA-App oder in Chrome und Edge klappt es meist.");
  const anfang = Math.max(0, await spur.getFirstTimestamp()), ende = await spur.computeDuration();
  return {
    dauer: Math.max(0.1, ende - anfang), breite: await spur.getDisplayWidth(), hoehe: await spur.getDisplayHeight(), zu: () => input.dispose(),
    async bilder(zeiten, breite, hoehe, weiter) {
      const sink = new CanvasSink(spur, { width: breite, height: hoehe, fit: "cover" }), liste: Flaeche[] = [];
      for await (const b of sink.canvasesAtTimestamps(zeiten.map((t) => anfang + t))) {
        if (!weiter()) break;
        if (!b) { if (liste.length) liste.push(liste[liste.length - 1]); continue; }
        const f = flaeche(breite, hoehe);
        stift(f).drawImage(b.canvas, 0, 0);
        liste.push(f);
      }
      return liste;
    },
  };
}

async function ausGif(datei: File): Promise<Quelle> {
  const Leser = (window as any).ImageDecoder;
  if (typeof Leser !== "function" || !(await Leser.isTypeSupported("image/gif"))) throw new Unlesbar("Dieser Browser kann GIF-Dateien nicht zerlegen. Nimm ein Video – oder die GSRA-App, Chrome oder Edge.");
  if (datei.size > 40 * 1024 * 1024) throw new Unlesbar("Diese GIF-Datei ist zu groß (höchstens 40 MB).");
  const leser = new Leser({ data: await datei.arrayBuffer(), type: "image/gif" });
  await leser.tracks.ready;
  const anzahl = Math.min(500, leser.tracks.selectedTrack?.frameCount ?? 0), einzeln: { t: number; bild: ImageBitmap }[] = [];
  let zeit = 0, breite = 0, hoehe = 0;
  for (let i = 0; i < anzahl; i++) {
    const { image } = await leser.decode({ frameIndex: i }), f = Math.min(1, 720 / Math.max(image.displayWidth, image.displayHeight));
    breite = image.displayWidth;
    hoehe = image.displayHeight;
    einzeln.push({ t: zeit, bild: await createImageBitmap(image, { resizeWidth: Math.max(1, Math.round(breite * f)), resizeHeight: Math.max(1, Math.round(hoehe * f)) }) });
    zeit += Math.max(0.02, (image.duration ?? 100_000) / 1e6);
    image.close();
  }
  leser.close();
  if (!einzeln.length) throw new Unlesbar("Diese GIF-Datei ist leer oder beschädigt.");
  return {
    dauer: zeit, breite, hoehe, zu: () => einzeln.forEach((e) => e.bild.close()),
    async bilder(zeiten, b, h) {
      return zeiten.map((t) => {
        const e = einzeln.filter((x) => x.t <= t + 1e-6).pop() ?? einzeln[0], f = flaeche(b, h), mass = Math.max(b / e.bild.width, h / e.bild.height);
        stift(f).drawImage(e.bild, (b - e.bild.width * mass) / 2, (h - e.bild.height * mass) / 2, e.bild.width * mass, e.bild.height * mass);
        return f;
      });
    },
  };
}
const quelleAus = (datei: File) => (datei.type === "image/gif" || /\.gif$/i.test(datei.name) ? ausGif(datei) : ausVideo(datei));

const gerade = (n: number) => Math.max(32, Math.round(n / 2) * 2);
/** Größe des Clips: längste Seite 480, gerade Zahlen (verlangt das Format) */
export function clipMass(breite: number, hoehe: number, quadrat: boolean): { b: number; h: number } {
  if (quadrat) { const s = gerade(Math.min(SEITE, Math.max(160, Math.min(breite, hoehe)))); return { b: s, h: s }; }
  const f = Math.min(1, SEITE / Math.max(breite, hoehe));
  return { b: gerade(breite * f), h: gerade(hoehe * f) };
}
/** Zeitpunkte im Video für jedes Bild des Clips */
export function clipZeiten(start: number, laenge: number, tempo: Tempo): number[] {
  const { faktor } = TEMPO[tempo], n = Math.max(2, Math.round((laenge / faktor) * BILDER_JE_S));
  return Array.from({ length: n }, (_, i) => start + (i * faktor) / BILDER_JE_S);
}
/** Hin und zurück: ohne das erste und letzte Bild doppelt zu zeigen */
const reihenfolge = (n: number, tempo: Tempo) => { const hin = Array.from({ length: n }, (_, i) => i); return tempo === "zurueck" ? [...hin, ...hin.slice(1, -1).reverse()] : hin; };

/** Fertige Bilder als kurzes Video ohne Ton; wird es zu groß, noch einmal mit weniger Datenrate */
export async function clipBauen(bilder: Flaeche[], folge: number[], zeichnen: (c: CanvasRenderingContext2D) => void, stand?: (anteil: number) => void): Promise<Blob | null> {
  const { width: b, height: h } = bilder[0];
  let rate = Math.round(b * h * BILDER_JE_S * 0.17);
  if (!(await canEncodeVideo("avc", { width: b, height: h, quality: new Quality({ bitrate: rate }) }))) throw new Unlesbar("Dein Browser kann keine Videos erstellen. In der GSRA-App oder in Chrome und Edge klappt es.");
  for (let versuch = 0; versuch < 3; versuch++, rate = Math.round(rate * 0.55)) {
    const malflaeche = flaeche(b, h), c = stift(malflaeche), target = new BufferTarget(), output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
    const quelle = new CanvasSource(malflaeche, { codec: "avc", quality: new Quality({ bitrate: rate }), keyFrameInterval: 3 });
    output.addVideoTrack(quelle, { frameRate: BILDER_JE_S });
    await output.start();
    for (const [i, nr] of folge.entries()) {
      c.drawImage(bilder[nr], 0, 0);
      zeichnen(c);
      await quelle.add(i / BILDER_JE_S, 1 / BILDER_JE_S);
      stand?.(i / folge.length);
    }
    await output.finalize();
    if (target.buffer && target.buffer.byteLength <= GRENZE) return new Blob([target.buffer], { type: "video/mp4" });
  }
  return null;
}

export function gifErstellen(fertig: Fertig, kannSenden: boolean): void {
  let quelle: Quelle | null = null, start = 0, laenge = 3, tempo: Tempo = "normal", quadrat = false, text = "", textfarbe = "weiss", oben = false;
  let bilder: Flaeche[] = [], folge: number[] = [], lauf = 0, uhr = 0, wartet = 0, offen = true;
  const { box, zu } = fenster("GIF erstellen", "fa-film", "gr-breit sw-dialog", () => { offen = false; lauf++; clearInterval(uhr); clearTimeout(wartet); quelle?.zu(); });
  const anfang = el("div", "sw-anfang sw-eins"), arbeit = el("div", "sw-arbeit"), unten = el("div", "gsra-dialog-actions");
  arbeit.hidden = unten.hidden = true;
  box.append(anfang, arbeit, unten);

  // ---------- Vorschau: läuft in Schleife wie später im Chat ----------
  const buehne = el("div", "sw-buehne sw-film"), vorschau = flaeche(SEITE, 270), laedt = el("span", "sw-laedt", "Bilder werden geholt …");
  vorschau.className = "sw-vorschau";
  vorschau.setAttribute("role", "img");
  vorschau.setAttribute("aria-label", "Vorschau des GIFs");
  buehne.append(vorschau, laedt);
  const beschriften = (c: CanvasRenderingContext2D) => { const { width: b, height: h } = c.canvas, gross = Math.min(54, h * 0.2); if (text.trim()) schreiben(c, text, b / 2, oben ? gross * 0.85 : h - gross * 0.85, gross, b * 0.94, textfarbe); };
  let nr = 0;
  const zeigen = () => {
    if (!bilder.length) return;
    const c = stift(vorschau);
    c.drawImage(bilder[folge[nr % folge.length]], 0, 0);
    beschriften(c);
  };
  /** Bilder für die Auswahl holen; eine neuere Anfrage bricht die ältere ab */
  const holenJetzt = async () => {
    if (!quelle) return;
    const meiner = ++lauf, { b, h } = clipMass(quelle.breite, quelle.hoehe, quadrat);
    laedt.hidden = false;
    try {
      const neu = await quelle.bilder(clipZeiten(start, laenge, tempo), b, h, () => meiner === lauf && offen);
      if (meiner !== lauf || !offen) return;
      if (neu.length < 2) throw new Unlesbar("Diese Stelle des Videos lässt sich nicht lesen. Wähle eine andere.");
      bilder = neu;
      folge = reihenfolge(neu.length, tempo);
      nr = 0;
      vorschau.width = b;
      vorschau.height = h;
      laedt.hidden = true;
      unten.querySelectorAll("button").forEach((x) => (x.disabled = false));
      zeigen();
    } catch (e) {
      if (meiner === lauf && offen) { laedt.hidden = true; toast(e instanceof Unlesbar ? e.message : "Dieses Video lässt sich nicht lesen.", "error"); }
    }
  };
  const neuHolen = (gleich = false) => { clearTimeout(wartet); unten.querySelectorAll("button").forEach((x) => (x.disabled = true)); wartet = window.setTimeout(() => void holenJetzt(), gleich ? 0 : 280); };

  // ---------- Filmstreifen: Stelle im Video ----------
  const streifen = el("div", "sw-streifen"), fensterchen = el("span", "sw-ausschnitt"), stelle = el("input");
  stelle.type = "range";
  stelle.min = "0";
  stelle.step = "0.05";
  stelle.setAttribute("aria-label", "Anfang des Clips");
  const zeitText = el("small", "sw-zeit"), z = (n: number) => `${Math.floor(n / 60)}:${(n % 60).toFixed(1).padStart(4, "0").replace(".", ",")}`;
  const laengeRegler = regler("Länge", 0.5, 6, 0.1, laenge, (n) => { laenge = n; grenzen(); neuHolen(); });
  function grenzen(): void {
    const d = quelle!.dauer, max = Math.min(TEMPO[tempo].max, d);
    laenge = Math.min(Math.max(Math.min(0.5, max), laenge), max);
    start = Math.max(0, Math.min(start, d - laenge));
    laengeRegler.feld.min = String(Math.min(0.5, max));
    laengeRegler.feld.max = String(max);
    laengeRegler.feld.value = String(laenge);
    laengeRegler.text.textContent = `Länge ${laenge.toFixed(1).replace(".", ",")} s`;
    stelle.max = String(Math.max(0, d - laenge));
    stelle.value = String(start);
    fensterchen.style.left = `${(start / d) * 100}%`;
    fensterchen.style.width = `${(laenge / d) * 100}%`;
    zeitText.textContent = `${z(start)} bis ${z(start + laenge)} von ${z(d)}`;
    stelle.setAttribute("aria-valuetext", zeitText.textContent);
  }
  stelle.addEventListener("input", () => { start = Number(stelle.value); grenzen(); neuHolen(); });
  const streifenMalen = async () => {
    const q = quelle!, bild = flaeche(640, 48), c = stift(bild), n = 10;
    bild.className = "sw-bilder";
    streifen.replaceChildren(bild, fensterchen, stelle);
    try { (await q.bilder(Array.from({ length: n }, (_, i) => (q.dauer * (i + 0.5)) / n), 64, 48, () => offen)).forEach((b, i) => c.drawImage(b, i * 64, 0)); } catch { /* ohne Bildchen geht es auch */ }
  };

  // ---------- Werkzeuge ----------
  const werkzeuge = el("div", "sw-werkzeuge"), wort = textFeld("z. B. Uff!", 28);
  wort.addEventListener("input", () => { text = wort.value; zeigen(); });
  werkzeuge.append(
    gruppe("Tempo", chips("Tempo", Object.entries(TEMPO).map(([id, t]) => [id as Tempo, t.name, t.icon]), tempo, (t) => { tempo = t; grenzen(); neuHolen(true); }).reihe),
    gruppe("Text", wort, chips("Platz der Schrift", [["unten", "Unten", "fa-arrow-down"], ["oben", "Oben", "fa-arrow-up"]], "unten", (p) => { oben = p === "oben"; zeigen(); }).reihe, farbwahl("Farbe der Schrift", TEXTFARBEN.map((f) => ({ id: f.id, name: f.name, farbe: f.hell })), textfarbe, (id) => { textfarbe = id; zeigen(); })),
    gruppe("Form", chips("Form", [["ganz", "Ganzes Bild", "fa-expand"], ["quadrat", "Quadrat", "fa-square"]], "ganz", (f) => { quadrat = f === "quadrat"; neuHolen(true); }).reihe),
  );
  const links = el("div", "sw-links");
  links.append(buehne, streifen, zeitText, laengeRegler.zeile);
  arbeit.append(links, werkzeuge);

  // ---------- Speichern ----------
  const speichern = async (gleichSenden: boolean, b: HTMLButtonElement) => {
    if (bilder.length < 2) return;
    const alt = b.textContent;
    unten.querySelectorAll("button").forEach((x) => (x.disabled = true));
    clearInterval(uhr);
    arbeit.inert = true; // beim Erstellen nichts mehr ändern, sonst wechselt mitten im Clip der Text
    try {
      const datei = await clipBauen(bilder, folge, beschriften, (a) => { b.textContent = `Wird erstellt … ${Math.round(a * 100)} %`; });
      if (!offen) return;
      if (!datei) toast("Der Clip ist zu groß geworden. Nimm eine kürzere Stelle.", "error");
      else { b.textContent = "Wird gespeichert …"; if (await fertig(datei, bilder[0].width, bilder[0].height, gleichSenden)) return zu(); }
    } catch (e) { toast(e instanceof Unlesbar ? e.message : "Das GIF konnte nicht erstellt werden. Versuch es mit einem anderen Video.", "error"); }
    if (!offen) return;
    b.textContent = alt;
    arbeit.inert = false;
    unten.querySelectorAll("button").forEach((x) => (x.disabled = false));
    abspielen();
  };
  const abspielen = () => { clearInterval(uhr); uhr = window.setInterval(() => { nr++; zeigen(); }, 1000 / BILDER_JE_S); };
  const nur = knopf(kannSenden ? "Nur speichern" : "Speichern", kannSenden ? "secondary" : "primary", () => void speichern(false, nur));
  unten.append(nur);
  if (kannSenden) { const gleich = knopf("Speichern und senden", "primary", () => void speichern(true, gleich)); unten.append(gleich); }

  // ---------- Anfang ----------
  const wahl = dateiWahl("Video oder GIF wählen", "zum Beispiel ein Kurven-Clip aus der App – das Video bleibt auf deinem Gerät", "fa-film", "video/*,image/gif", async (datei) => {
    wahl.classList.add("sw-wartet");
    try {
      quelle = await quelleAus(datei);
      if (!offen) return quelle.zu();
      anfang.hidden = true;
      arbeit.hidden = unten.hidden = false;
      grenzen();
      await streifenMalen();
      neuHolen(true);
      abspielen();
    } catch (e) { toast(e instanceof Unlesbar ? e.message : "Diese Datei lässt sich nicht lesen. Nimm ein Video (MP4, MOV, WebM) oder ein GIF.", "error"); }
    wahl.classList.remove("sw-wartet");
  });
  anfang.append(wahl);
}
