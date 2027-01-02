// Termine: reine Rechnungen ohne Seite (getestet in tests/ui/termine.test.mjs)

export interface Termin { titel: string; am: string; dauer?: number | null; ort?: string | null; text?: string | null; abgesagt?: boolean; art?: "sprache" | "video" | "raum" | "treffen" | "strecke" | null; raum?: string | null }

/** Ohne Angabe gilt ein Termin zwei Stunden lang als laufend (wie termin_ende in SQL 093) */
export const endeVon = (t: Termin): Date => new Date(new Date(t.am).getTime() + (t.dauer || 120) * 60_000);

const utc = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
/** Sonderzeichen nach RFC 5545; fremder Text darf keine eigene Zeile beginnen */
const sicher = (s: string) => s.replace(/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/g, " ").replace(/\\/g, "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/([,;])/g, "\\$1");
/** Höchstens 75 Byte je Zeile, Fortsetzung mit Leerzeichen; Zeichen werden nicht zerteilt */
function falten(zeile: string): string {
  const aus: string[] = [], maschine = new TextEncoder();
  let teil = "", groesse = 0;
  for (const z of zeile) {
    const n = maschine.encode(z).length;
    if (groesse + n > 74) { aus.push(teil); teil = ""; groesse = 0; }
    teil += z;
    groesse += n;
  }
  return [...aus, teil].join("\r\n ");
}

/** Kalenderdatei (.ics) mit Erinnerung 15 Minuten vorher */
export function alsKalender(id: string, t: Termin, jetzt = new Date()): string {
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//GSRA//Messenger//DE", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
    `UID:${id}@gsra`, `DTSTAMP:${utc(jetzt)}`, `DTSTART:${utc(new Date(t.am))}`, `DTEND:${utc(endeVon(t))}`, `SUMMARY:${sicher(t.titel)}`,
    ...(t.ort ? [`LOCATION:${sicher(t.ort)}`] : []), ...(t.text ? [`DESCRIPTION:${sicher(t.text)}`] : []),
    "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:-PT15M", `DESCRIPTION:${sicher(t.titel)}`, "END:VALARM", "END:VEVENT", "END:VCALENDAR", "",
  ].map(falten).join("\r\n");
}
