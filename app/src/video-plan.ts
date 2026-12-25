// Runde als Video (Wunsch 24.12.): was aufs Video kommt, wie groß es wird und wie viele Bilder gerechnet werden.
// Nur Rechnen, keine Oberfläche – gezeichnet wird in video-bild.ts, geschrieben in video-export.ts, bedient in video-dialog.ts.
//
// Paddock (kostenlos): eine Kurve als kurzer Clip, höchstens 15 Sekunden, 720p mit 30 Bildern je Sekunde.
// Pole: die ganze Runde oder jede Kurve in voller Länge, auf Wunsch 1080p mit 60 Bildern je Sekunde.
// Das Video entsteht ganz auf dem PC und wird nirgends hochgeladen – es kostet uns nichts, egal wie viele es nutzen.

export type VideoFormat = "quer" | "hoch";
export type VideoSchaerfe = "hd" | "fullhd";

/** Bitrate so, dass ein 15-Sekunden-Clip unter 10 MB bleibt (Grenze vieler Chats, auch im GSRA-Messenger ohne Abo) */
export const SCHAERFEN: Record<VideoSchaerfe, { kurz: number; rate: number; bit: number; pole: boolean }> = {
  hd: { kurz: 720, rate: 30, bit: 5_000_000, pole: false },
  fullhd: { kurz: 1080, rate: 60, bit: 14_000_000, pole: true },
};
/** kostenloser Clip: höchstens so lang, samt Abspann */
export const CLIP_MAX_S = 15;
/** Abspann mit Zeiten und Logo */
export const ABSPANN_S = 2.5;
/** so viel vor dem Bremsen beginnt ein Kurven-Clip */
const VORLAUF_S = 1.5;

/** Bildpunkte des Videos (b × h) und die Zeichengröße (zb × zh); mass = Bildpunkte je Zeichenpunkt. Beide Schärfen
 *  zeichnen dieselbe Anordnung, nur feiner */
export function videoMasse(format: VideoFormat, schaerfe: VideoSchaerfe): { b: number; h: number; zb: number; zh: number; mass: number } {
  const mass = SCHAERFEN[schaerfe].kurz / 720, [zb, zh] = format === "quer" ? [1280, 720] : [720, 1280];
  return { b: Math.round(zb * mass), h: Math.round(zh * mass), zb, zh, mass };
}

export type VideoPlan = {
  /** gezeigter Teil der Runde (Sekunden seit der Linie) */
  von: number; bis: number;
  /** Bilder je Sekunde, Bilder der Fahrt, Bilder insgesamt (mit Abspann) */
  rate: number; fahrt: number; bilder: number;
  /** Länge des Videos in Sekunden und ungefähre Größe in Bytes */
  dauer: number; bytes: number;
  /** ohne Pole-Abo am Ende abgeschnitten */
  gekuerzt: boolean;
};

/** Was ohne Pole-Abo nicht geht, wird auf das Erlaubte zurückgesetzt – auch wenn jemand am Formular vorbei fragt */
export function videoErlaubt(ganzeRunde: boolean, schaerfe: VideoSchaerfe, pole: boolean): { ganzeRunde: boolean; schaerfe: VideoSchaerfe } {
  return pole ? { ganzeRunde, schaerfe } : { ganzeRunde: false, schaerfe: SCHAERFEN[schaerfe].pole ? "hd" : schaerfe };
}

/** rundeS = Dauer deiner Runde; stueck = Anfang und Ende der Kurve in Sekunden, null = ganze Runde */
export function videoPlanen(rundeS: number, stueck: { von: number; bis: number } | null, schaerfe: VideoSchaerfe, pole: boolean): VideoPlan | null {
  if (!Number.isFinite(rundeS) || rundeS <= 0) return null;
  if (!stueck && !pole) return null;
  const { rate, bit } = SCHAERFEN[videoErlaubt(!stueck, schaerfe, pole).schaerfe];
  let von = 0, bis = rundeS;
  if (stueck) {
    if (!Number.isFinite(stueck.von) || !Number.isFinite(stueck.bis)) return null;
    von = Math.max(0, Math.min(rundeS, stueck.von - VORLAUF_S));
    bis = Math.max(von, Math.min(rundeS, stueck.bis));
  }
  if (bis - von < 0.5) return null;
  const laengste = CLIP_MAX_S - ABSPANN_S, gekuerzt = !pole && bis - von > laengste + 1e-6;
  if (gekuerzt) {
    // erst am Vorlauf sparen (höchstens eine Sekunde), dann am Ende: der Kurvenausgang ist wichtiger
    von = Math.min(von + 1, bis - laengste);
    bis = von + laengste;
  }
  // das letzte Bild der Fahrt liegt genau auf „bis“
  const fahrt = Math.max(2, Math.round((bis - von) * rate) + 1), bilder = fahrt + Math.round(ABSPANN_S * rate), dauer = bilder / rate;
  return { von, bis, rate, fahrt, bilder, dauer, bytes: Math.round((dauer * bit) / 8), gekuerzt };
}

/** Zeit in der Runde zum Bild i und wie weit der Abspann eingeblendet ist (0 = noch in der Fahrt) */
export function bildZeit(p: VideoPlan, i: number): { t: number; abspann: number } {
  if (i < p.fahrt - 1) return { t: Math.min(p.bis, p.von + i / p.rate), abspann: 0 };
  return { t: p.bis, abspann: Math.min(1, Math.max(0, (i - p.fahrt + 1) / (0.4 * p.rate))) };
}

/** „8 Sekunden“, „1:38 Minuten“ */
export function laengeText(s: number): string {
  const g = Math.max(1, Math.round(s));
  return g < 60 ? `${g} ${g === 1 ? "Sekunde" : "Sekunden"}` : `${Math.floor(g / 60)}:${String(g % 60).padStart(2, "0")} Minuten`;
}
/** „9 MB“ (unter 10 mit einer Stelle) */
export function groesseText(bytes: number): string {
  const mb = bytes / 1e6;
  return `${mb < 9.95 ? mb.toFixed(1).replace(".", ",") : Math.round(mb)} MB`;
}
/** Restzeit aus dem bisherigen Tempo – erst, wenn genug Bilder gemessen sind; null = noch keine ehrliche Angabe */
export function restText(fertig: number, gesamt: number, vergangenMs: number): string | null {
  if (fertig < 20 || vergangenMs < 1500 || fertig >= gesamt) return null;
  const s = ((vergangenMs / fertig) * (gesamt - fertig)) / 1000;
  if (s < 10) return "gleich fertig";
  if (s < 55) return `noch etwa ${Math.ceil(s / 10) * 10} Sekunden`;
  const m = Math.max(1, Math.round(s / 60));
  return `noch etwa ${m} ${m === 1 ? "Minute" : "Minuten"}`;
}

/** Gas und Bremse der letzten Sekunden als gleichmäßige Reihe (ältester Wert zuerst); vor dem Rundenbeginn null */
export function pedalVerlauf(t: ArrayLike<number>, werte: ArrayLike<number>, jetzt: number, sekunden: number, punkte: number): Array<number | null> {
  const n = Math.min(t.length, werte.length) - 1, aus: Array<number | null> = [];
  let i = 0;
  for (let k = 0; k < punkte; k++) {
    const z = jetzt - sekunden + (sekunden * k) / Math.max(1, punkte - 1);
    if (n < 1 || z < 0 || z > t[n] + 0.05) { aus.push(null); continue; }
    while (i < n - 1 && t[i + 1] < z) i++;
    const d = t[i + 1] - t[i], f = d > 0 ? Math.max(0, Math.min(1, (z - t[i]) / d)) : 0, w = werte[i] + (werte[i + 1] - werte[i]) * f;
    aus.push(Number.isFinite(w) ? Math.max(0, Math.min(1, w)) : null);
  }
  return aus;
}

/** Sekunden der eigenen Runde: von = Anbremsen, raus = Kurvenausgang, bis = Ende des Abschnitts (die Gerade danach zählt
 *  mit, dort zeigt sich ein guter Ausgang); diff = Zeitunterschied im ganzen Abschnitt */
export type VideoKurve = { text: string; von: number; raus: number; bis: number; diff: number | null };
/** Ein Kurven-Clip läuft nach dem Ausgang noch so lange weiter (nicht die ganze Gerade) */
const AUSLAUF_S = 4;
export const clipStueck = (k: VideoKurve | null): { von: number; bis: number } | null => (k ? { von: k.von, bis: Math.min(k.bis, k.raus + AUSLAUF_S) } : null);

/** Wo beginnt die Kurve? Dort, wo vor dem langsamsten Punkt gebremst wird, sonst wo das Gas weggeht (die Abschnitte der
 *  Auswertung beginnen schon am schnellsten Punkt davor – ein kurzer Clip bestünde dann fast nur aus der Geraden) */
export function kurveAnfang(bremse: ArrayLike<number>, gas: ArrayLike<number>, k: { start: number; scheitel: number }): number {
  const a = Math.max(0, Math.ceil(k.start)), e = Math.floor(k.scheitel);
  for (let i = a; i <= e; i++) if (bremse[i] > 0.05) return i;
  for (let i = a; i <= e; i++) if (gas[i] < 0.7) return i;
  return k.start;
}

/**
 * Wo ist die Kurve vorbei? Letzte Stelle, an der noch deutlich gelenkt wird (40 % des größten Einschlags), plus 20 m.
 * Ohne Lenkwerte: 80 m nach dem langsamsten Punkt. Alles in Rasterstellen; proM = Rasterstellen je Meter.
 */
export function kurveRaus(lenkung: ArrayLike<number>, k: { start: number; scheitel: number; ende: number }, proM: number): number {
  let groesste = 0;
  for (let i = Math.max(0, Math.ceil(k.start)); i <= k.ende; i++) if (Math.abs(lenkung[i]) > groesste) groesste = Math.abs(lenkung[i]);
  if (!(groesste > 0.01)) return Math.min(k.ende, k.scheitel + 80 * proM);
  let raus = k.scheitel;
  for (let i = Math.ceil(k.scheitel); i <= k.ende; i++) if (Math.abs(lenkung[i]) > groesste * 0.4) raus = i;
  return Math.min(k.ende, raus + 20 * proM);
}

/** Welche Kurve gehört zu dieser Zeit? In der Kurve ihr Name, am Ende ihres Abschnitts 1,8 s lang mit dem Zeitunterschied,
 *  dazwischen (auf der Geraden) nichts */
export function kurveZurZeit(kurven: readonly VideoKurve[], t: number): { text: string; diff: number | null; vorbei: boolean } | null {
  const k = kurven.find((w) => t >= w.von && t < w.bis);
  if (!k) return null;
  if (t < k.raus) return { text: k.text, diff: null, vorbei: false };
  return k.diff !== null && k.bis - k.raus >= 0.8 && t >= k.bis - 1.8 ? { text: k.text, diff: k.diff, vorbei: true } : null;
}

/** Dateiname: nur Kleinbuchstaben, Ziffern, Bindestrich */
export function videoName(strecke: string | null, stueck: string | null, datum: Date): string {
  const sauber = (s: string, max: number) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase().slice(0, max).replace(/-+$/, "");
  const tag = Number.isFinite(datum.getTime()) ? `${datum.getFullYear()}-${String(datum.getMonth() + 1).padStart(2, "0")}-${String(datum.getDate()).padStart(2, "0")}` : "";
  return `${["gsra", sauber(strecke ?? "", 40) || "runde", sauber(stueck ?? "", 24), tag].filter(Boolean).join("-")}.mp4`;
}
