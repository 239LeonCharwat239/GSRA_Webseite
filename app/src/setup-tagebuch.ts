// Setup-Tagebuch (Wunsch 24.12.): Welche Runde bin ich mit welchem Setup gefahren, was habe ich geändert – und hat es geholfen? Reine
// Rechnung; aufgehoben wird es in setup-ansicht.ts, nur auf diesem PC. Die Runden im Archiv, im Konto und in geteilten Links wissen
// nichts davon: Welches Setup zu einer Runde gehört, findet nur das Tagebuch heraus (gleiche Strecke, Auto, Zeit und Uhrzeit).
import { zahl } from "./analyse.ts";
import { MAX_WERTE, setupKennung, setupPruefen, setupUnterschiede, type Setup, type SetupUnterschied } from "./fahrzeug-setup.ts";
import type { Fahrbahn } from "./naesse.ts";
import { ernsthaft } from "./training.ts";

export type SetupRunde = {
  /** Uhrzeit (ms), Rundenzeit (s) */
  d: number; zeit: number; gueltig: boolean; fahrbahn: Fahrbahn;
  /** Streckentemperatur (°C) und Sprit zu Beginn der Runde (l), soweit bekannt */
  temp: number | null; sprit: number | null;
};
export type SetupEintrag = Setup & { id: string; strecke: string; auto: string; runden: SetupRunde[] };
export const MAX_EINTRAEGE = 40, MAX_JE_SETUP = 60;
const FAHRBAHNEN: readonly Fahrbahn[] = ["trocken", "feucht", "nass"];

type Wann = { d: number; zeit: number };
/** Dieselbe Runde, einmal live und einmal aus der Telemetrie-Datei? Zeit auf 2 Hundertstel gleich und Zieldurchfahrt weniger als eine
 *  halbe Runde auseinander: Zwei verschiedene Runden trennt immer mindestens eine ganze (Fund 25.12.: Mit 15 Minuten Spielraum gingen
 *  fast gleich schnelle Runden verloren, auch die mit dem nächsten Setup) */
const gleich = (a: Wann, b: Wann) => Math.abs(a.zeit - b.zeit) <= 0.02 && Math.abs(a.d - b.d) <= Math.min(a.zeit, b.zeit) * 500;
const letzte = (e: SetupEintrag) => e.runden.reduce((m, r) => Math.max(m, r.d), 0);

/** Runden zu ihrem Setup schreiben; gleiche Einstellungen = derselbe Eintrag. Neueste Setups zuerst, die ältesten fallen heraus */
export function eintragen(buch: readonly SetupEintrag[], wo: { strecke: string; auto: string }, setup: Setup, runden: readonly SetupRunde[]): SetupEintrag[] {
  if (!runden.length || !wo.strecke || !wo.auto) return [...buch];
  const id = setupKennung(setup), strecke = wo.strecke.slice(0, 120), auto = wo.auto.slice(0, 120), hier = (e: SetupEintrag) => e.strecke === strecke && e.auto === auto;
  // steht eine Runde schon bei einem anderen Setup, bleibt sie dort (die Datei sagt dasselbe wie die Live-Daten)
  const neu = runden.filter((r) => Number.isFinite(r.d) && r.zeit > 0 && !buch.some((e) => hier(e) && e.runden.some((x) => gleich(x, r))));
  if (!neu.length) return [...buch];
  const alt = buch.find((e) => hier(e) && e.id === id);
  const e: SetupEintrag = {
    id, strecke, auto, name: setup.name ?? alt?.name ?? null, geaendert: setup.geaendert, werte: setup.werte,
    runden: [...(alt?.runden ?? []), ...neu].sort((a, b) => a.d - b.d).slice(-MAX_JE_SETUP),
  };
  return [e, ...buch.filter((x) => x !== alt)].sort((a, b) => letzte(b) - letzte(a)).slice(0, MAX_EINTRAEGE);
}
/** Alle Setups einer Strecke mit diesem Auto, neueste zuerst */
export const setupsHier = (buch: readonly SetupEintrag[], strecke: string | null, auto: string | null) => buch.filter((e) => e.strecke === strecke && e.auto === auto).sort((a, b) => letzte(b) - letzte(a));
/** Mit welchem Setup wurde diese Runde gefahren? Im Archiv steht bei Runden aus Dateien der Beginn, sonst das Ende der Runde – beides
 *  gilt, die nächstliegende gewinnt. null = unbekannt */
export function setupDerRunde(buch: readonly SetupEintrag[], wo: { strecke: string | null; auto: string | null }, r: { d: number; zeit: number }): SetupEintrag | null {
  let nah = 5 * 60_000, aus: SetupEintrag | null = null;
  for (const e of setupsHier(buch, wo.strecke, wo.auto)) for (const x of e.runden) {
    const weg = Math.abs(x.zeit - r.zeit) <= 0.02 ? Math.min(Math.abs(x.d - r.d), Math.abs(x.d - r.d - r.zeit * 1000)) : Infinity;
    if (weg < nah) { nah = weg; aus = e; }
  }
  return aus;
}

// ---------------------------------------------------------------- Hat es geholfen?
export type SetupWerteBild = { anzahl: number; beste: number; typisch: number; streuung: number; temp: number | null; sprit: number | null };
const median = (l: readonly number[]) => { const s = [...l].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mitte = (l: ReadonlyArray<number | null>) => { const w = l.filter((x): x is number => x != null); return w.length ? median(w) : null; };
/** Bestzeit und typische Zeit (Median) der ernsthaft gefahrenen, gültigen Runden bei dieser Fahrbahn; null = keine */
export function setupBild(e: SetupEintrag, fahrbahn: Fahrbahn): SetupWerteBild | null {
  const gut = e.runden.filter((r) => r.gueltig && r.fahrbahn === fahrbahn), l = gut.length ? ernsthaft(gut) : [];
  if (!l.length) return null;
  const typisch = median(l.map((r) => r.zeit));
  return {
    anzahl: l.length, beste: Math.min(...l.map((r) => r.zeit)), typisch,
    // Streuung aus der mittleren Abweichung: Ein einzelner Ausreißer verdirbt sie nicht
    streuung: 1.4826 * median(l.map((r) => Math.abs(r.zeit - typisch))), temp: mitte(l.map((r) => r.temp)), sprit: mitte(l.map((r) => r.sprit)),
  };
}
/** so viele Runden braucht jedes Setup, bevor ein Unterschied etwas sagt */
export const MIN_VERGLEICH = 4;
export type Wirkung = {
  /** negativ = mit dem neueren Setup schneller */
  unterschied: number;
  urteil: "schneller" | "langsamer" | "offen" | "zuWenig";
  /** was den Vergleich verfälschen kann */
  haken: string[];
};
/** Neues Setup gegen das vorige. „Schneller“ oder „langsamer“ erst, wenn der Unterschied klar größer ist, als deine Runden ohnehin schwanken */
export function wirkung(alt: SetupWerteBild, neu: SetupWerteBild): Wirkung {
  const u = neu.typisch - alt.typisch, haken: string[] = [];
  if (alt.temp != null && neu.temp != null && Math.abs(neu.temp - alt.temp) >= 5) haken.push(`Die Strecke war ${Math.round(Math.abs(neu.temp - alt.temp))} °C ${neu.temp > alt.temp ? "wärmer" : "kühler"}`);
  if (alt.sprit != null && neu.sprit != null && Math.abs(neu.sprit - alt.sprit) >= 5) haken.push(`du hattest ${Math.round(Math.abs(neu.sprit - alt.sprit))} Liter ${neu.sprit > alt.sprit ? "mehr" : "weniger"} an Bord`);
  if (Math.min(alt.anzahl, neu.anzahl) < MIN_VERGLEICH) return { unterschied: u, urteil: "zuWenig", haken };
  // Ungenauigkeit eines Medians: 1,2533 × Streuung / √n; Untergrenze 0,1 % der Rundenzeit (wenige Runden liegen zufällig dicht beieinander)
  const genau = (b: SetupWerteBild) => (1.2533 * Math.max(b.streuung, b.typisch * 0.001)) / Math.sqrt(b.anzahl);
  const grenze = (Math.min(alt.anzahl, neu.anzahl) < 7 ? 2.6 : 2.1) * Math.hypot(genau(alt), genau(neu));
  return { unterschied: u, urteil: Math.abs(u) <= grenze ? "offen" : u < 0 ? "schneller" : "langsamer", haken };
}
/** Das Ergebnis in einem Satz */
export function wirkungSatz(w: Wirkung, neu: SetupWerteBild, alt: SetupWerteBild): string {
  const s = `${zahl(Math.abs(w.unterschied), 2)} s`, dazu = w.haken.length ? ` ${w.haken.map((h, i) => (i ? h : h.charAt(0).toUpperCase() + h.slice(1))).join(", und ")}: Der Vergleich ist nicht ganz fair.` : "";
  if (w.urteil === "zuWenig") {
    const fehlt = MIN_VERGLEICH - neu.anzahl;
    return fehlt > 0 ? `Noch ${fehlt} gültige ${fehlt === 1 ? "Runde" : "Runden"} mit diesem Setup, dann sage ich dir, ob es hilft.` : `Mit dem Setup davor gibt es nur ${alt.anzahl} ${alt.anzahl === 1 ? "gültige Runde" : "gültige Runden"}: zu wenig für ein Urteil.`;
  }
  if (w.urteil === "offen") return `Kein klarer Unterschied: ${s} ${w.unterschied < 0 ? "schneller" : "langsamer"}, so viel schwanken deine Runden ohnehin.${dazu}`;
  return `Typisch ${s} ${w.urteil} als mit dem Setup davor.${dazu}`;
}

export type Kapitel = { eintrag: SetupEintrag; bild: SetupWerteBild; vorher: SetupEintrag | null; geaendert: SetupUnterschied[]; wirkung: Wirkung | null; satz: string | null };
/** Das Tagebuch einer Strecke bei dieser Fahrbahn: neuestes Setup zuerst, jedes gegen das davor gefahrene. Setups ohne gültige Runde
 *  fehlen (von ihnen ist nichts zu sagen) */
export function kapitel(buch: readonly SetupEintrag[], strecke: string | null, auto: string | null, fahrbahn: Fahrbahn): Kapitel[] {
  const l = setupsHier(buch, strecke, auto).flatMap((eintrag) => { const bild = setupBild(eintrag, fahrbahn); return bild ? [{ eintrag, bild }] : []; });
  return l.map(({ eintrag, bild }, i) => {
    const alt = l[i + 1] ?? null, w = alt && wirkung(alt.bild, bild);
    return { eintrag, bild, vorher: alt?.eintrag ?? null, geaendert: alt ? setupUnterschiede(alt.eintrag.werte, eintrag.werte) : [], wirkung: w, satz: alt && w ? wirkungSatz(w, bild, alt.bild) : null };
  });
}

// ---------------------------------------------------------------- Speichern (nur auf diesem PC)
export const buchPacken = (buch: readonly SetupEintrag[]): unknown => buch.map((e) => ({
  s: e.strecke, a: e.auto, n: e.name, g: e.geaendert ? 1 : 0, w: e.werte.map(([p, w]) => [p, w]),
  r: e.runden.map((r) => [r.d, Math.round(r.zeit * 1000) / 1000, r.gueltig ? 1 : 0, FAHRBAHNEN.indexOf(r.fahrbahn), r.temp == null ? null : Math.round(r.temp * 10) / 10, r.sprit == null ? null : Math.round(r.sprit * 10) / 10]),
}));
export function buchLesen(roh: unknown): SetupEintrag[] {
  if (!Array.isArray(roh)) return [];
  const zahlOk = (x: unknown, von: number, bis: number): x is number => typeof x === "number" && Number.isFinite(x) && x >= von && x <= bis;
  return roh.slice(0, MAX_EINTRAEGE).flatMap((x): SetupEintrag[] => {
    const o = x as Record<string, unknown> | null;
    if (!o || typeof o !== "object" || typeof o.s !== "string" || typeof o.a !== "string" || !o.s || !o.a || !Array.isArray(o.r) || !Array.isArray(o.w) || o.w.length > MAX_WERTE) return [];
    const setup = setupPruefen({ name: o.n, geaendert: o.g === 1, werte: o.w });
    const runden = o.r.slice(-MAX_JE_SETUP).flatMap((r): SetupRunde[] => (Array.isArray(r) && zahlOk(r[0], 0, 1e14) && zahlOk(r[1], 1, 7200) && zahlOk(r[3], 0, 2)
      ? [{ d: r[0], zeit: r[1], gueltig: r[2] === 1, fahrbahn: FAHRBAHNEN[r[3]] ?? "trocken", temp: zahlOk(r[4], -60, 120) ? r[4] : null, sprit: zahlOk(r[5], 0, 1000) ? r[5] : null }] : []));
    return setup && runden.length ? [{ ...setup, id: setupKennung(setup), strecke: o.s.slice(0, 120), auto: o.a.slice(0, 120), runden }] : [];
  });
}
