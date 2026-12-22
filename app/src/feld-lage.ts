// Das ganze Feld für den Renningenieur (Wunsch 21.12.: „Er muss alle Daten rausziehen“). Bisher kannte die KI nur den
// Vorder- und den Hintermann – auf „Wer führt?“, „Wo ist Becker?“ oder „Wie weit ist Platz 3 weg?“ konnte sie nur raten.
// Jetzt bekommt sie einen Auszug: die Spitze, die Autos um dich herum und jeden, nach dem gefragt wird (Name, Startnummer
// oder Platz; Namen auch mit kleinem Hörfehler). Dazu Zeitabstände aus deiner Bestzeit statt aus dem Rundenschnitt.
import type { FahrerInfo, Feld } from "./typen.ts";
import { liveReihenfolge } from "./feld-live.ts";

/** Sekunden zwischen zwei Stellen der Strecke: zeitBei = Zeit seit Start/Ziel je Streckenanteil (aus deiner Bestzeit).
 *  hinten/vorn = Runde + Anteil; ohne Zeitkurve gleichmäßig über die Rundenzeit verteilt */
export function zeitAbstand(hinten: number, vorn: number, rundenzeit: number, zeitBei?: ((anteil: number) => number | null) | null): number {
  const gerade = (vorn - hinten) * rundenzeit;
  if (!zeitBei) return gerade;
  const rest = (x: number) => x - Math.floor(x);
  const a = zeitBei(rest(hinten)), b = zeitBei(rest(vorn));
  if (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b)) return gerade;
  return (Math.floor(vorn) - Math.floor(hinten)) * rundenzeit + (b - a);
}

/** Abstand zweier Autos in Sekunden, solange es noch keine eigene Bestzeit gibt: iRacing schätzt je Auto die Fahrzeit bis zu
 *  seiner Stelle (CarIdxEstTime) – genauer als der gleichmäßige Rundenschnitt. Passt der Wert nicht (kurz nach der Linie,
 *  andere Klasse), gilt der Schnitt. */
export function feldZeit(f: Feld, hinten: number, vorn: number, rundenzeit: number): number {
  const pos = (i: number) => (f.runde[i] ?? 0) + Math.max(0, f.anteil[i] ?? 0);
  const gerade = (pos(vorn) - pos(hinten)) * rundenzeit;
  const a = f.schaetzZeit?.[hinten], b = f.schaetzZeit?.[vorn];
  if (a == null || b == null || !(a > 0) || !(b > 0) || (f.klasse?.[hinten] ?? null) !== (f.klasse?.[vorn] ?? null)) return gerade;
  const s = ((f.runde[vorn] ?? 0) - (f.runde[hinten] ?? 0)) * rundenzeit + (b - a);
  return s >= 0 && Math.abs(s - gerade) < rundenzeit * 0.2 ? s : gerade;
}

const nurWort = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss").replace(/[^\p{L}\p{N} ]/gu, " ");
/** höchstens ein Buchstabe anders (Spracherkennung: „Bäcker“ – „Becker“) */
function fastGleich(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, fehler = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++fehler > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return fehler + (a.length - i) + (b.length - j) <= 1;
}
// Wörter, die auch Nachnamen sein können, zählen nur mit Vornamen
const ALLTAG = new Set(["runde", "vorne", "hinten", "weit", "platz", "schnell", "langsam", "gerade", "kurve", "renner", "sauber", "stark", "jung", "klein", "gross", "lang", "kurz", "schwarz", "weiss", "braun", "box", "best", "may", "will", "long", "young", "king", "race", "turn"]);

/** Nach welchen Fahrern wird gefragt? (Auto-Indizes) */
export function gefragteFahrer(frage: string, fahrer: FahrerInfo[], platzVon: (platz: number) => number | null, ich: number | null): number[] {
  const t = nurWort(frage), woerter = t.split(/\s+/).filter(Boolean);
  const aus = new Set<number>();
  for (const f of fahrer) {
    if (f.idx === ich) continue;
    const teile = nurWort(f.name).split(/\s+/).filter((x) => x.length >= 3 && !/\d/.test(x));
    if (!teile.length) continue;
    const nach = teile[teile.length - 1], vor = teile[0];
    const nachDa = woerter.some((w) => fastGleich(w, nach)), vorDa = teile.length > 1 && woerter.includes(vor);
    if (nachDa && (!ALLTAG.has(nach) || vorDa)) aus.add(f.idx);
    else if (vorDa && !ALLTAG.has(vor) && vor.length >= 4) aus.add(f.idx);
  }
  for (const m of frage.matchAll(/(?:#|\b(?:nummer|startnummer|number|auto|car)\s+|\bdie\s+)(\d{1,3})\b(?!\s*(?:runde|liter|sekunde|meter|prozent|grad|minute))/gi)) {
    const f = fahrer.find((x) => x.nummer === m[1]);
    if (f && f.idx !== ich) aus.add(f.idx);
  }
  const plaetze = [...frage.matchAll(/\b(?:platz|position|p)\s?(\d{1,2})\b|\b(\d{1,2})\.\s*(?:platz|position)/gi)].map((m) => Number(m[1] ?? m[2]));
  const worte: Array<[RegExp, number]> = [[/\b(zweite[rn]?|second)\b/i, 2], [/\b(dritte[rn]?|third)\b/i, 3], [/\b(vierte[rn]?|fourth)\b/i, 4], [/\b(fünfte[rn]?|fifth)\b/i, 5]];
  if (/\b(wer|wo|wie\s+weit|abstand|platz|who|where|how\s+far|gap)\b/i.test(frage)) for (const [r, p] of worte) if (r.test(frage)) plaetze.push(p);
  for (const p of plaetze) { const i = platzVon(p); if (i != null && i !== ich) aus.add(i); }
  return [...aus].slice(0, 4);
}

export type FeldOptionen = {
  rennen: boolean;
  rundenzeit: number;
  zeitBei?: ((anteil: number) => number | null) | null;
  frage?: string;
  zeitText: (s: number) => string;
  mischungen?: string[] | null;
  strafe?: (flaggen: number | null | undefined) => string | null;
};

/** Auszug aus dem Feld: Spitze (3), ±2 um dich herum, Gefragte. null = keine Daten */
export function feldAuszug(f: Feld | null, fahrer: FahrerInfo[], o: FeldOptionen): Record<string, unknown> | null {
  if (!f || f.ich == null) return null;
  const ich = f.ich;
  const live = o.rennen ? liveReihenfolge(f) : null;
  // im Training/Qualifying (und ohne Live-Daten) gilt die offizielle Wertung nach Bestzeit
  const reihe = live ?? f.platz.map((p, i) => ({ p: p ?? 0, i })).filter((x) => x.p > 0).sort((a, b) => a.p - b.p).map((x) => x.i);
  if (reihe.length < 2) return null;
  const k = reihe.indexOf(ich);
  const wahl = new Set<number>(reihe.slice(0, 3));
  if (k >= 0) for (let i = Math.max(0, k - 2); i <= Math.min(reihe.length - 1, k + 2); i++) wahl.add(reihe[i]);
  const gefragt = o.frage ? gefragteFahrer(o.frage, fahrer, (p) => reihe[p - 1] ?? null, ich) : [];
  for (const i of gefragt) wahl.add(i);
  const pos = (i: number) => (f.runde[i] ?? 0) + Math.max(0, f.anteil[i] ?? 0);
  const bestIch = f.beste?.[ich];
  const mehrKlassen = new Set(fahrer.flatMap((x) => (x.klasse != null ? [x.klasse] : []))).size > 1;
  const zeile = (i: number) => {
    const info = fahrer.find((x) => x.idx === i);
    const z: Record<string, unknown> = { platz: reihe.indexOf(i) + 1 || null, wer: i === ich ? "du" : `${info?.nummer ? `#${info.nummer} ` : ""}${info?.name ?? `Auto ${i}`}` };
    const kp = f.klassenplatz?.[i];
    if (kp != null && kp > 0 && kp !== z.platz) z.klassenplatz = kp;
    if (i !== ich && live && k >= 0) {
      const d = pos(i) - pos(ich);
      const runden = Math.trunc(d);
      if (Math.abs(runden) >= 1) z[d > 0 ? "runden_vor_dir" : "runden_hinter_dir"] = Math.abs(runden);
      else {
        const [h, v] = d >= 0 ? [ich, i] : [i, ich];
        const s = o.zeitBei ? zeitAbstand(pos(h), pos(v), o.rundenzeit, o.zeitBei) : feldZeit(f, h, v, o.rundenzeit);
        z[d >= 0 ? "vor_dir_s" : "hinter_dir_s"] = Math.round(Math.max(0, s) * 10) / 10;
      }
    }
    const letzte = f.letzte?.[i], beste = f.beste?.[i];
    if (letzte != null && letzte > 0) z.letzte_runde = o.zeitText(letzte);
    if (beste != null && beste > 0) {
      z.beste_runde = o.zeitText(beste);
      if (i !== ich && !o.rennen && bestIch != null && bestIch > 0) z.schneller_als_du_s = Math.round((bestIch - beste) * 1000) / 1000;
    }
    if (f.inBox[i]) z.in_der_box = true;
    else if (f.lage?.[i] === 0) z.neben_der_strecke = true;
    if (mehrKlassen && info?.klasseName) z.klasse = info.klasseName;
    if ((f.p2pAn?.[i] ?? 0) > 0) z.push_to_pass_an = true;
    const m = f.mischung?.[i];
    if (m != null && o.mischungen && o.mischungen.length > 1 && o.mischungen[m]) z.reifen = o.mischungen[m];
    const st = i !== ich ? o.strafe?.(f.flaggen?.[i]) : null;
    if (st) z.strafe = st;
    if (gefragt.includes(i)) {
      z.danach_gefragt = true;
      if (info?.irating) z.irating = info.irating;
      if (info?.fahrzeug) z.auto = info.fahrzeug;
      if ((f.fastRepairs?.[i] ?? 0) > 0) z.fast_repairs_benutzt = f.fastRepairs![i];
    }
    return z;
  };
  return { autos: reihe.length, reihenfolge: live ? "live auf der Strecke" : "offizielle Wertung", auszug: reihe.filter((i) => wahl.has(i)).map(zeile) };
}
