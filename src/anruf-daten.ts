// Was die Geräte im laufenden Anruf direkt austauschen (Reaktionen, Hand, „ohne Kamera“, Nachrichten im Sprachraum), und wie
// gut die Verbindung ist. Reine Rechen- und Prüfregeln, ohne Browser – geprüft in tests/ui/anruf-daten.test.mjs.
//  * Alles läuft über den Datenkanal der Direktverbindung, nie über die Datenbank.
//  * Was ankommt, ist fremd: Es zählt nur, was genau so aussieht wie hier beschrieben. Emojis kommen als Nummer aus der
//    festen Liste, nie als Text. Zu viel auf einmal wird verworfen (bremse).

export const REAKTIONEN = ["👍", "❤️", "😂", "😮", "👏", "🎉", "🔥", "🏁"] as const;
export const REAKTION_NAMEN = ["Daumen hoch", "Herz", "Lachen", "Staunen", "Applaus", "Feiern", "Feuer", "Zielflagge"] as const;
export const TEXT_HOECHSTENS = 500, PAKET_HOECHSTENS = 2400;

export type Nachricht =
  | { art: "reaktion"; nr: number }
  | { art: "hand"; oben: boolean }
  /** Was an diesem Gerät angeschlossen ist; kommt beim Verbinden und wenn sich etwas ändert */
  | { art: "stand"; kamera: boolean; mikro: boolean; oben: boolean }
  | { art: "text"; text: string }
  /** Wie groß dieses Gerät die Bilder des anderen gerade zeigt (Bildpunkte hoch, 0 = gar nicht) */
  | { art: "will"; kamera: number; schirm: number };

/** Steuerzeichen und Zeichen, die die Leserichtung umdrehen, haben in Nachrichten nichts verloren */
export const textSauber = (roh: string): string => roh.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/\n{3,}/g, "\n\n").trim().slice(0, TEXT_HOECHSTENS);

export function packen(n: Nachricht): string {
  switch (n.art) {
    case "reaktion": return JSON.stringify({ a: "r", n: n.nr });
    case "hand": return JSON.stringify({ a: "h", o: n.oben });
    case "stand": return JSON.stringify({ a: "s", k: n.kamera, m: n.mikro, o: n.oben });
    case "text": return JSON.stringify({ a: "t", t: textSauber(n.text) });
    case "will": return JSON.stringify({ a: "w", k: n.kamera, b: n.schirm });
  }
}
/** Ein Paket der anderen Seite lesen; null = passt nicht, wird übergangen */
export function lesen(roh: unknown): Nachricht | null {
  if (typeof roh !== "string" || roh.length > PAKET_HOECHSTENS) return null;
  let p: Record<string, unknown> | null = null;
  try { p = JSON.parse(roh) as Record<string, unknown> | null; } catch { return null; }
  if (!p || typeof p !== "object" || Array.isArray(p)) return null;
  switch (p.a) {
    case "r": return Number.isInteger(p.n) && (p.n as number) >= 0 && (p.n as number) < REAKTIONEN.length ? { art: "reaktion", nr: p.n as number } : null;
    case "h": return typeof p.o === "boolean" ? { art: "hand", oben: p.o } : null;
    case "s": return [p.k, p.m, p.o].every((x) => typeof x === "boolean") ? { art: "stand", kamera: p.k as boolean, mikro: p.m as boolean, oben: p.o as boolean } : null;
    case "t": { const text = typeof p.t === "string" ? textSauber(p.t) : ""; return text ? { art: "text", text } : null; }
    case "w": return [p.k, p.b].every((x) => Number.isInteger(x) && (x as number) >= 0 && (x as number) <= 2160) ? { art: "will", kamera: p.k as number, schirm: p.b as number } : null;
    default: return null;
  }
}

/** Bremse gegen zu viel auf einmal: „vorrat“ sofort, danach „jeSekunde“ */
export function bremse(vorrat: number, jeSekunde: number, uhr: () => number = () => performance.now()): () => boolean {
  let da = vorrat, zuletzt = uhr();
  return () => {
    const jetzt = uhr();
    da = Math.min(vorrat, da + ((jetzt - zuletzt) / 1000) * jeSekunde);
    zuletzt = jetzt;
    if (da < 1) return false;
    da--;
    return true;
  };
}

export type Gueteklasse = "gut" | "mittel" | "schwach";
/** Zahlen einer Verbindung über die letzten Sekunden: Weg hin und zurück und Schwanken in ms, verlorene Pakete 0 bis 1 */
export interface Messwert { weg: number; schwanken: number; verlustHer: number; verlustHin: number }
export function gueteklasse(m: Messwert): Gueteklasse {
  const verlust = Math.max(m.verlustHer, m.verlustHin);
  return verlust > 0.08 || m.weg > 500 || m.schwanken > 70 ? "schwach" : verlust > 0.03 || m.weg > 280 || m.schwanken > 35 ? "mittel" : "gut";
}
/** Ein verständlicher Satz statt Zahlen; leer = alles gut. „wackelt“: die Namen, bei denen es gerade schwach ist */
export function guetesatz(wackelt: readonly string[], alle: number, bild: boolean): string {
  if (!wackelt.length) return "";
  if (wackelt.length > 1 && wackelt.length === alle) return `Deine Verbindung ist gerade schwach.${bild ? " Ohne Kamera wird der Ton besser." : " Näher am WLAN oder mit Kabel wird es besser."}`;
  if (alle === 1) return `Die Verbindung zu ${wackelt[0]} ist gerade schwach.${bild ? " Ohne Kamera wird der Ton besser." : ""}`;
  return wackelt.length === 1 ? `Die Verbindung zu ${wackelt[0]} ist gerade schwach.` : `Die Verbindung zu ${wackelt.length} Personen ist gerade schwach.`;
}

/** Wer steht in der Sprecher-Ansicht vorn? Gewechselt wird erst, wenn jemand anderes eine Weile deutlich spricht – kein Hin und Her */
export function sprecherWahl(haltenMs = 1100): (pegel: ReadonlyMap<string, number>, jetzt: number) => string | null {
  let vorn: string | null = null, neu: string | null = null, seit = 0;
  return (pegel, jetzt) => {
    if (vorn && !pegel.has(vorn)) vorn = null;
    let lautester: string | null = null, wert = 0.02;
    for (const [id, p] of pegel) if (p > wert) { lautester = id; wert = p; }
    if (!vorn) { vorn = lautester ?? (pegel.keys().next().value as string | undefined) ?? null; return vorn; }
    if (!lautester || lautester === vorn) { if (lautester === vorn) neu = null; return vorn; }
    if (neu !== lautester) { neu = lautester; seit = jetzt; }
    else if (jetzt - seit >= haltenMs) { vorn = lautester; neu = null; }
    return vorn;
  };
}
