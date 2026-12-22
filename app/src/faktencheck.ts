// Faktencheck für Funksprüche der KI (Fund 21.12.: „Sie erzählt manchmal echten Hirngespinst“): Ein Funkspruch wird nur
// gesprochen, wenn jede Zahl darin aus den Messwerten oder aus der Vorlage der App stammt. Sonst bleibt es beim fertigen
// Satz der App. Rundungen sind erlaubt („0,31“ statt 0,308), auch Zehntel („drei Zehntel“) und Rundenzeiten ohne letzte
// Stelle. Nur für den Funk – bei Fragen darf die KI rechnen (z. B. Runden mal Verbrauch).

/** alle Zahlen eines Textes; Rundenzeiten 1:43,412 als Sekunden */
export function zahlenIn(text: string): { wert: number; stellen: number }[] {
  const aus: { wert: number; stellen: number }[] = [];
  const rest = text.replace(/\b(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?/g, (_, m: string, s: string, n: string | undefined) => {
    aus.push({ wert: Number(m) * 60 + Number(s) + (n ? Number(`0.${n}`) : 0), stellen: n?.length ?? 0 });
    return " ";
  }).replace(/(\d)\.(\d{3})(?!\d)/g, "$1$2"); // 1.250 = tausend
  for (const m of rest.matchAll(/\d+(?:[.,](\d+))?/g)) aus.push({ wert: Number(m[0].replace(",", ".")), stellen: m[1]?.length ?? 0 });
  return aus;
}

function sammeln(wert: unknown, ziel: number[], tiefe = 0): void {
  if (tiefe > 6 || wert == null) return;
  if (typeof wert === "number") { if (Number.isFinite(wert)) ziel.push(Math.abs(wert)); return; }
  if (typeof wert === "string") { for (const z of zahlenIn(wert)) ziel.push(z.wert); return; }
  if (Array.isArray(wert)) { for (const w of wert) sammeln(w, ziel, tiefe + 1); return; }
  if (typeof wert === "object") for (const w of Object.values(wert as Record<string, unknown>)) sammeln(w, ziel, tiefe + 1);
}

/** Zahlen im Text, die in keiner Quelle vorkommen (leer = alles belegt) */
export function unbelegteZahlen(text: string, ...quellen: unknown[]): number[] {
  const da: number[] = [];
  for (const q of quellen) sammeln(q, da);
  return zahlenIn(text).filter(({ wert, stellen }) => {
    const halb = 0.5 * 10 ** -stellen + 1e-6;
    // kleine ganze Zahlen aus der Sprache („ein, zwei Runden“ schreibt die KI manchmal als Ziffer) sind harmlos
    if (stellen === 0 && wert <= 2) return false;
    // gerundet auf so viele Stellen, wie dasteht – oder abgeschnitten (1:43,4 für 103,46)
    return !da.some((d) => Math.abs(d - wert) <= halb || (d >= wert && d - wert < 2 * halb));
  }).map((x) => x.wert);
}
