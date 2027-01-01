// Mikrofon, Kamera, Lautsprecher der Anrufe: was ist angeschlossen, was hat die Person eingestellt, und warum geht etwas nicht?
//  * Vor dem Öffnen wird nachgesehen, ob es das Gerät überhaupt gibt (Fernseher ohne Kamera, PC ohne Mikrofon). Fehlt es,
//    geht der Anruf trotzdem weiter – nur ohne eigenes Bild bzw. ohne eigenen Ton.
//  * Die Sprachaktivierung ist aus festen Bausteinen des Browsers gebaut und läuft in dessen Ton-Werk: Sie arbeitet auch dann
//    gleichmäßig, wenn die Seite im Hintergrund ist (beim Fahren).
//  * Einstellungen bleiben auf diesem Gerät.

import type { Guete } from "./anruf-verbindung";
import type { Sparen } from "./anruf-bild";

export interface Merken {
  mikro?: string; kamera?: string; ausgabe?: string; gewusst?: boolean; vermittler?: boolean;
  /** Klingeln aus */ leise?: boolean; /** Klänge im Anruf aus */ ohneKlaenge?: boolean; melodie?: string; /** 0 bis 1 */ klangLaut?: number;
  /** Wann wird gesendet? Immer, nur beim Sprechen, nur bei gedrückter Taste */ modus?: Modus; /** dB, ab hier zählt es als Sprechen */ schwelle?: number; /** KeyboardEvent.code der Sprechtaste */ taste?: string;
  /** false = aus */ rauschen?: boolean; echo?: boolean; pegel?: boolean;
  /** Hintergrund weichzeichnen, wenn Kamera oder System das können */ weich?: boolean;
  /** Bildqualität */ sparen?: Sparen; /** Eigenes Bild nicht gespiegelt zeigen */ ungespiegelt?: boolean; /** Vor dem Anruf erst einstellen */ vorher?: "immer" | "video" | "nie";
  ansicht?: "raster" | "sprecher"; /** Lautstärke je Person, 0 bis 2 */ laut?: Record<string, number>;
}
export type Modus = "offen" | "stimme" | "taste";
export const SCHWELLE = -46, TASTE = "Space";

const SPEICHER = "gsra_anruf";
export const merken = (): Merken => { try { const m = JSON.parse(localStorage.getItem(SPEICHER) || "{}"); return m && typeof m === "object" ? m : {}; } catch { return {}; } };
export const merke = (neu: Merken): void => { try { localStorage.setItem(SPEICHER, JSON.stringify({ ...merken(), ...neu })); } catch { /* Speicher gesperrt */ } };
export const modus = (): Modus => { const m = merken().modus; return m === "stimme" || m === "taste" ? m : "offen"; };
export const schwelle = (): number => { const s = Number(merken().schwelle ?? SCHWELLE); return Number.isFinite(s) ? Math.max(-70, Math.min(-15, s)) : SCHWELLE; };
export const sparen = (): Sparen => { const s = merken().sparen; return s === "beste" || s === "sparen" ? s : "auto"; };
export const klangLaut = (): number => { const l = Number(merken().klangLaut ?? 0.8); return Number.isFinite(l) ? Math.max(0, Math.min(1, l)) : 0.8; };
export const lautVon = (id: string): number => { const l = Number(merken().laut?.[id] ?? 1); return Number.isFinite(l) ? Math.max(0, Math.min(2, l)) : 1; };
/** Höchstens 200 Personen merken, die zuletzt geänderten bleiben */
export const lautMerken = (id: string, wert: number): void => { const { [id]: _, ...rest } = merken().laut ?? {}; merke({ laut: Object.fromEntries([...Object.entries(rest), ...(wert === 1 ? [] : [[id, wert] as const])].slice(-200)) }); };

/** Warum geht ein Gerät nicht? "" = es geht */
export type Fehlt = "" | "keins" | "gesperrt" | "belegt";
export const grundVon = (e: unknown): Fehlt => { const n = (e as { name?: string } | null)?.name ?? ""; return n === "NotAllowedError" || n === "SecurityError" ? "gesperrt" : n === "NotFoundError" || n === "OverconstrainedError" || n === "DevicesNotFoundError" ? "keins" : "belegt"; };

export interface Geraete { mikros: MediaDeviceInfo[]; kameras: MediaDeviceInfo[]; lautsprecher: MediaDeviceInfo[]; /** false: Der Browser verrät nichts, dann einfach versuchen */ bekannt: boolean }
export async function geraeteLesen(): Promise<Geraete> {
  const alle = await navigator.mediaDevices?.enumerateDevices?.().catch(() => [] as MediaDeviceInfo[]) ?? [];
  const art = (k: MediaDeviceKind) => alle.filter((g) => g.kind === k);
  return { mikros: art("audioinput"), kameras: art("videoinput"), lautsprecher: art("audiooutput"), bekannt: alle.length > 0 };
}

const kann = (name: string): boolean => Boolean((navigator.mediaDevices?.getSupportedConstraints?.() as Record<string, boolean> | undefined)?.[name]);

export async function mikrofonOeffnen(): Promise<{ strom: MediaStream | null; fehlt: Fehlt }> {
  const g = await geraeteLesen(), m = merken();
  if (g.bekannt && !g.mikros.length) return { strom: null, fehlt: "keins" };
  try {
    return { strom: await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: m.echo !== false, noiseSuppression: m.rauschen !== false, autoGainControl: m.pegel !== false, ...(m.mikro ? { deviceId: { ideal: m.mikro } } : {}) } }), fehlt: "" };
  } catch (e) { return { strom: null, fehlt: grundVon(e) }; }
}
export async function kameraOeffnen(g: Guete & { kameraHoehe: number }): Promise<{ strom: MediaStream | null; fehlt: Fehlt }> {
  const da = await geraeteLesen(), wahl = merken().kamera;
  if (da.bekannt && !da.kameras.length) return { strom: null, fehlt: "keins" };
  try {
    const strom = await navigator.mediaDevices.getUserMedia({ video: { height: { ideal: g.kameraHoehe }, width: { ideal: Math.round((g.kameraHoehe * 16) / 9) }, frameRate: { max: g.bilderKamera }, ...(wahl ? { deviceId: { ideal: wahl } } : {}) } });
    if (kannWeich(strom.getVideoTracks()[0])) await weichzeichnen(strom.getVideoTracks()[0], merken().weich === true);
    return { strom, fehlt: "" };
  } catch (e) { return { strom: null, fehlt: grundVon(e) }; }
}
/** Bildschirm, wo möglich mit Ton. Der Ton dieses Tabs bleibt draußen, sonst hören sich die anderen selbst */
export async function bildschirmOeffnen(g: Guete & { schirmHoehe: number }): Promise<{ strom: MediaStream | null; fehlt: Fehlt }> {
  try {
    const ton = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, ...(kann("restrictOwnAudio") ? { restrictOwnAudio: true } : {}) };
    const strom = await navigator.mediaDevices.getDisplayMedia({ video: { height: { max: g.schirmHoehe }, frameRate: { max: g.bilderSchirm } }, audio: ton, systemAudio: "include", windowAudio: "window", selfBrowserSurface: "exclude", surfaceSwitching: "include" } as DisplayMediaStreamOptions);
    return { strom, fehlt: "" };
  } catch (e) { return { strom: null, fehlt: grundVon(e) }; }
}

/** Kann die Kamera (oder Windows, macOS …) den Hintergrund selbst weichzeichnen und lässt sich das hier umschalten? */
export function kannWeich(t: MediaStreamTrack | null | undefined): boolean {
  const k = (t?.getCapabilities?.() as { backgroundBlur?: boolean[] } | undefined)?.backgroundBlur;
  return Array.isArray(k) && k.includes(true) && k.includes(false);
}
export const weichzeichnen = async (t: MediaStreamTrack, an: boolean): Promise<void> => { await t.applyConstraints({ advanced: [{ backgroundBlur: an } as MediaTrackConstraintSet] }).catch(() => {}); };

// ---------------------------------------------------------------------------------------------------------------------
// Ton-Werk: Pegel messen, Sprachaktivierung, Personen lauter als 100 %
// ---------------------------------------------------------------------------------------------------------------------
let werk: AudioContext | null = null;
export function tonwerk(): AudioContext {
  werk ??= new AudioContext({ latencyHint: "interactive" });
  if (werk.state === "suspended") void werk.resume().catch(() => {});
  return werk;
}
export const ausgabeSetzen = (ziel: { setSinkId?: (id: string) => Promise<void> } | null): void => { void ziel?.setSinkId?.(merken().ausgabe ?? "").catch(() => {}); };
/** Den gewählten Lautsprecher auch für verstärkte Personen benutzen */
export const werkAusgabe = (): void => ausgabeSetzen(werk as { setSinkId?: (id: string) => Promise<void> } | null);

export interface Messer { /** Lautstärke gerade, in dB (−90 = still) */ db: () => number; ende: () => void }
export function pegelmesser(strom: MediaStream): Messer | null {
  try {
    const w = tonwerk(), quelle = w.createMediaStreamSource(strom), knoten = w.createAnalyser(), daten = new Float32Array(1024);
    knoten.fftSize = 1024;
    quelle.connect(knoten);
    return { db: () => { knoten.getFloatTimeDomainData(daten); let s = 0; for (const x of daten) s += x * x; return Math.max(-90, 10 * Math.log10(s / daten.length + 1e-9)); }, ende: () => quelle.disconnect() };
  } catch { return null; }
}

export interface Tor { spur: MediaStreamTrack; schwelle: (db: number) => void; ende: () => void }
/** Sprachaktivierung: lässt den Ton nur durch, solange jemand spricht.
 *  Nebenweg: Betrag bilden → glätten (Lautstärke) → über der Schwelle? → 0,4 s halten → weicher Öffner. Hauptweg: 45 ms Verzögerung,
 *  damit das Tor schon offen ist, wenn das erste Wort durchkommt. */
export function sprachtor(strom: MediaStream, ab: number): Tor | null {
  try {
    const w = tonwerk(), quelle = w.createMediaStreamSource(strom), ziel = w.createMediaStreamDestination(), spaeter = w.createDelay(0.2), oeffner = w.createGain();
    const tief = w.createBiquadFilter(), betrag = w.createWaveShaper(), glatt = w.createBiquadFilter(), mehr = w.createGain(), pruefen = w.createWaveShaper(), summe = w.createGain(), kappen = w.createWaveShaper(), sanft = w.createBiquadFilter();
    ziel.channelCount = 1;
    tief.type = "highpass"; tief.frequency.value = 110; // Brummen und Tritte zählen nicht als Sprechen
    betrag.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.abs(i / 512 - 1));
    glatt.type = "lowpass"; glatt.frequency.value = 18; glatt.Q.value = 0.5;
    mehr.gain.value = 8;
    const kurve = (db: number) => { const grenze = 10 ** (db / 20) * 0.9 * 8; return Float32Array.from({ length: 16_385 }, (_, i) => { const x = i / 8192 - 1; return x <= grenze * 0.8 ? 0 : x >= grenze ? 1 : (x - grenze * 0.8) / (grenze * 0.2); }); };
    pruefen.curve = kurve(ab);
    kappen.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.max(0, Math.min(1, (i / 512 - 1) * 8)));
    summe.gain.value = 1 / 8;
    sanft.type = "lowpass"; sanft.frequency.value = 22; sanft.Q.value = 0.5;
    spaeter.delayTime.value = 0.045;
    oeffner.gain.value = 0;
    quelle.connect(tief).connect(betrag).connect(glatt).connect(mehr).connect(pruefen);
    pruefen.connect(summe);
    for (const s of [0.08, 0.16, 0.24, 0.32, 0.4]) { const d = w.createDelay(0.5); d.delayTime.value = s; pruefen.connect(d); d.connect(summe); }
    summe.connect(kappen).connect(sanft).connect(oeffner.gain);
    quelle.connect(spaeter).connect(oeffner).connect(ziel);
    return { spur: ziel.stream.getAudioTracks()[0], schwelle: (db) => { pruefen.curve = null; pruefen.curve = kurve(db); }, ende: () => { quelle.disconnect(); oeffner.disconnect(); ziel.stream.getTracks().forEach((t) => t.stop()); } };
  } catch { return null; }
}

export interface Verstaerker { laut: (wert: number) => void; ende: () => void }
/** Eine Person lauter als 100 % – mit Begrenzer, damit nichts kratzt */
export function verstaerker(strom: MediaStream, wert: number): Verstaerker | null {
  try {
    const w = tonwerk(), quelle = w.createMediaStreamSource(strom), regler = w.createGain(), grenze = w.createDynamicsCompressor();
    grenze.threshold.value = -6; grenze.ratio.value = 12; grenze.attack.value = 0.003; grenze.release.value = 0.15; grenze.knee.value = 4;
    regler.gain.value = wert;
    werkAusgabe();
    quelle.connect(regler).connect(grenze).connect(w.destination);
    return { laut: (x) => regler.gain.setTargetAtTime(x, w.currentTime, 0.03), ende: () => { quelle.disconnect(); grenze.disconnect(); } };
  } catch { return null; }
}

/** Name einer Taste, wie er auf der Tastatur steht */
export const tastenName = (code: string): string => ({ Space: "Leertaste", ControlLeft: "Strg links", ControlRight: "Strg rechts", ShiftLeft: "Umschalt links", ShiftRight: "Umschalt rechts", AltLeft: "Alt", AltRight: "Alt Gr", CapsLock: "Feststelltaste", Backquote: "^", Tab: "Tab" } as Record<string, string>)[code] ?? code.replace(/^Key|^Digit/, "").replace(/^Numpad/, "Ziffernblock ").replace(/^Arrow/, "Pfeil ").slice(0, 24);
