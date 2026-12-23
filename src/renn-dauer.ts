// GSRA – Rennen aus dem Rennkalender für den Stint-Planer (Wunsch 23.12.: „Stint-Plan direkt aus dem Rennkalender anlegen“).
// Steht beim Event eine Renndauer (SQL 074), gilt sie. Sonst wird sie aus Titel und Beschreibung gelesen („6 Stunden von
// Spa“, „2,4h“, „90 Minuten“) – nur, wenn sie dort eindeutig steht; geraten wird nichts.

export type KalenderRennen = { id: string; titel: string; simulation: string; strecke: string; start: string; dauerMin: number | null };

const MIN = 5, MAX = 2000;
const gueltig = (m: number) => (Number.isFinite(m) && m >= MIN && m <= MAX ? Math.round(m) : null);
const zahl = (s: string) => Number(s.replace(",", "."));

/** Renndauer in Minuten aus einem Text – null, wenn keine oder mehrere verschiedene Angaben darin stehen */
export function dauerAusText(text: string): number | null {
  const t = String(text ?? "").slice(0, 1500);
  const gefunden = new Set<number>();
  const merken = (m: number) => { const g = gueltig(m); if (g != null) gefunden.add(g); };
  // „1:30 h“, „2:24 Stunden“ – zuerst, damit „30 h“ darin nicht noch einmal zählt
  const rest = t.replace(/\b(\d{1,2}):([0-5]\d)\s*(?:h|std\.?|stunden?)(?![a-zäöüß])/gi, (_, h: string, m: string) => { merken(Number(h) * 60 + Number(m)); return " "; })
    // „2 Std. 30 Min.“
    .replace(/\b(\d{1,2})\s*(?:h|std\.?|stunden?)\s*(?:und\s*)?(\d{1,2})\s*(?:min\.?|minuten)(?![a-zäöüß])/gi, (_, h: string, m: string) => { merken(Number(h) * 60 + Number(m)); return " "; });
  for (const m of rest.matchAll(/(?<![\d:.,])(\d{1,2}(?:[.,]\d{1,2})?)\s*-?\s*(?:h|std\.?|stunden?|hours?)(?![a-zäöüß])/gi)) merken(zahl(m[1]) * 60);
  for (const m of rest.matchAll(/(?<![\d:.,])(\d{1,4})\s*-?\s*(?:min\.?|minuten|minutes)(?![a-zäöüß])/gi)) merken(Number(m[1]));
  return gefunden.size === 1 ? [...gefunden][0] : null;
}

/** Datum als Ortszeit für das Feld „Start“ (datetime-local) */
export function ortszeit(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

/** Kennung aus „#rennen=<uuid>“ – sonst null */
export function rennenKennung(anker: string): string | null {
  const m = /^#rennen=([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.exec(anker);
  return m ? m[1].toLowerCase() : null;
}

/** Zeile aus der Tabelle events prüfen und übersetzen */
export function rennenAusZeile(z: unknown): KalenderRennen | null {
  if (!z || typeof z !== "object") return null;
  const r = z as Record<string, unknown>;
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
  if (typeof r.id !== "string") return null;
  const eingetragen = typeof r.dauer_min === "number" ? gueltig(r.dauer_min) : null;
  const titel = text(r.title, 120);
  return {
    id: r.id, titel, simulation: text(r.simulation, 40), strecke: text(r.track, 60), start: typeof r.event_date === "string" ? ortszeit(r.event_date) : "",
    dauerMin: eingetragen ?? dauerAusText(titel) ?? dauerAusText(text(r.description, 1000)),
  };
}
