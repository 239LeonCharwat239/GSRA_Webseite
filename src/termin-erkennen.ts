// „Samstag um 10:30 Uhr telefonieren?“ → Termin-Vorschlag. Reine Rechnung auf dem Gerät, ohne KI und ohne Kosten
// (getestet in tests/ui/termine.test.mjs). Im Zweifel kein Vorschlag: Rundenzeiten und Vergangenes sind keine Termine.

export type TerminArt = "sprache" | "video" | "raum" | "treffen" | "strecke";
export interface Erkannt { am: Date; art: TerminArt | null }

const wort = (s: string) => new RegExp(`(?<![\\p{L}\\d])(?:${s})(?![\\p{L}])`, "iu");
const VERGANGEN = wort("gestern|vorgestern|war|waren|hatte|hatten|yesterday|was|were|last");
const TAGE = ["sonntag|sunday", "montag|monday", "dienstag|tuesday", "mittwoch|wednesday", "donnerstag|thursday", "freitag|friday", "samstag|sonnabend|saturday"].map((t) => wort(`(?:${t})s?(?:früh|morgen|vormittag|mittag|nachmittag|abend|nacht)?`));
const UEBERMORGEN = wort("übermorgen|day after tomorrow"), MORGEN = /(?<![\p{L}\d])(?<!(?:guten|heute|am|jeden|schönen)\s)(?:morgen(?:früh|abend|mittag|nachmittag)?|tomorrow)(?!\p{L})/iu, HEUTE = wort("heute|heut|today|tonight");
const ABENDS = /abend|nachmittag|tonight|evening|afternoon/iu;
const ZAHL: Record<string, number> = { eins: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12 };
const ARTEN: [TerminArt, RegExp][] = [
  ["raum", /sprachraum|voice ?(?:room|channel)/iu],
  ["video", /video|meeting|besprechung|besprechen|(?<!\p{L})cam(?!\p{L})/iu],
  ["sprache", /telefon|anruf|sprachchat|quatschen|(?<!\p{L})(?:sprechen|reden|anrufen|callen|calls?|phone|talk|chat)(?!\p{L})/iu],
  ["strecke", /training|trainieren|quali|(?<!\p{L})(?:rennen|race|racing|stint|fahren|practice|practise|drive|strecke)(?!\p{L})/iu],
  ["treffen", /treffen|(?<!\p{L})(?:meet|treff)(?!\p{L})/iu],
];

/** Uhrzeit im Text („4 am Samstag“ ist nicht 4 a.m.); sicher = mit „um“, „Uhr“, „pm“ … und damit keine Rundenzeit */
function uhrzeit(t: string): { h: number; m: number; sicher: boolean; fest: boolean } | null {
  const halb = /(?<!\p{L})halb\s+(\p{L}+|\d{1,2})(?!\p{L})/iu.exec(t);
  if (halb) { const n = ZAHL[halb[1].toLowerCase()] ?? Number(halb[1]); return n >= 1 && n <= 12 ? { h: n - 1, m: 30, sicher: true, fest: false } : null; }
  const voll = /(?<![\d:.,])(um|ab|gegen|at|@)?\s*(\d{1,2})([:.])(\d{2})(?![\d:]|[.,]\d)\s*(uhr|h|am(?!\s+(?:\S*tag|mittwoch|sonnabend|\S*abend|\S*morgen|\S*mittag|\d))|pm)?(?!\p{L})/iu.exec(t);
  const kurz = /(?<![\d:.,])(um|ab|gegen|at|@)?\s*(\d{1,2})(?![\d:.,]*\d)\s*(uhr|h|am(?!\s+(?:\S*tag|mittwoch|sonnabend|\S*abend|\S*morgen|\S*mittag|\d))|pm|o.clock)?(?!\p{L})/iu;
  let vorn: string | undefined, h: number, m = 0, hinten: string | undefined;
  if (voll && (voll[3] === ":" || voll[1] || voll[5])) { vorn = voll[1]; h = Number(voll[2]); m = Number(voll[4]); hinten = voll[5]?.toLowerCase(); }
  else {
    const k = [...t.matchAll(new RegExp(kurz.source, "giu"))].find((x) => x[1] || x[3]);
    if (!k) return null;
    vorn = k[1]; h = Number(k[2]); hinten = k[3]?.toLowerCase();
  }
  if (hinten === "pm" && h < 12) h += 12;
  if (hinten === "am" && h === 12) h = 0;
  return h > 23 || m > 59 ? null : { h, m, sicher: Boolean(vorn || hinten), fest: h > 12 || hinten === "pm" || hinten === "am" };
}

export function terminErkennen(text: string, basis: Date): Erkannt | null {
  if (!text || text.length > 300 || VERGANGEN.test(text)) return null;
  const art = ARTEN.find(([, r]) => r.test(text))?.[0] ?? null;
  const datum = /(?<![\d.])(\d{1,2})\.\s?(\d{1,2})\.(?:\s?(20\d{2}))?(?!\d)/u.exec(text), zeit = uhrzeit(datum ? text.replace(datum[0], " ") : text);
  if (!zeit) return null;
  const um = (jahr: number, monat: number, tag: number, h = zeit.h) => new Date(jahr, monat, tag, h, zeit.m), plus = (tage: number, h = zeit.h) => um(basis.getFullYear(), basis.getMonth(), basis.getDate() + tage, h);
  const h = ABENDS.test(text) && zeit.h < 12 && !zeit.fest ? zeit.h + 12 : zeit.h, wochentag = TAGE.findIndex((r) => r.test(text));
  let am: Date;
  if (datum) {
    const tag = Number(datum[1]), monat = Number(datum[2]) - 1;
    am = um(datum[3] ? Number(datum[3]) : basis.getFullYear(), monat, tag, h);
    if (am.getMonth() !== monat || am.getDate() !== tag) return null; // den 31.02. gibt es nicht
    if (!datum[3] && am <= basis) am = um(basis.getFullYear() + 1, monat, tag, h);
  } else if (UEBERMORGEN.test(text)) am = plus(2, h);
  else if (MORGEN.test(text)) am = plus(1, h);
  else if (wochentag >= 0) { am = plus((wochentag - basis.getDay() + 7) % 7, h); if (am <= basis) am = plus(7 + ((wochentag - basis.getDay() + 7) % 7), h); }
  else {
    const heute = HEUTE.test(text);
    if (!heute && !(zeit.sicher && art)) return null;
    am = plus(0, h);
    if (am <= basis && h < 12 && !zeit.fest) am = plus(0, h + 12); // „heute um 8“, geschrieben am Nachmittag
    if (am <= basis) { if (heute) return null; am = plus(1, h); }
  }
  return am > basis && am.getTime() - basis.getTime() < 360 * 86_400_000 ? { am, art } : null;
}
