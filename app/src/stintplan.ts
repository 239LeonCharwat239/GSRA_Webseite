// Der Stint-Plan des Teams in der App (Wunsch 31.12.): Der Renningenieur weiß im Rennen, wer laut Plan fährt, wann der nächste Stopp
// ansteht und wann du wieder dran bist. Gerechnet wird mit derselben Rechnung wie auf der Webseite (src/stint-rechnung.ts).
// Pläne kommen aus dem eigenen Konto (Leseregel der Datenbank). Notizen gehen nie an die KI, Namen nur gekürzt.
import { berechnen, liveAb, pruefen, stintZurZeit, text, type Ergebnis, type Plan, type Stint } from "../../src/stint-rechnung.ts";
import { sb } from "./konto.ts";

export type TeamPlan = { id: string; name: string; stand: string; plan: Plan };
/** namen: false = Datenschutz-Schalter „Fahrernamen an die KI“ ist aus, dann heißen die anderen „Fahrer 1“, „Fahrer 2“ … */
export type Umstand = { strecke: string | null; ich: Array<string | null | undefined>; namen?: boolean };
type Zeile = { id: string; name: string; updated_at: string };

const VORHER = 12 * 3600_000, NACHHER = 30 * 60_000;
const glatt = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, " ").trim();
const beginn = (p: Plan): number | null => { const t = Date.parse(p.startUtc); return Number.isFinite(t) ? t : null; };

/** Gleiche Strecke? Der Plan sagt oft nur „Spa“, die Simulation „Circuit de Spa-Francorchamps“ */
export function gleicheStrecke(a: string, b: string | null): boolean | null {
  const x = glatt(a), y = glatt(b ?? "");
  if (!x || !y) return null; // nicht zu sagen
  const worte = (s: string) => s.split(" ").filter((w) => w.length > 2 && !/^(circuit|autodromo|international|internazionale|speedway|raceway|ring|park|the|und|grand|prix)$/.test(w));
  return worte(x).some((w) => worte(y).some((v) => v === w || (w.length > 4 && v.startsWith(w)) || (v.length > 4 && w.startsWith(v))));
}

/** Der Plan, um den es gerade geht: läuft schon oder beginnt in den nächsten zwölf Stunden, und nicht auf einer anderen Strecke */
export function planWaehlen(plaene: TeamPlan[], jetzt: number, strecke: string | null): TeamPlan | null {
  const k = plaene.flatMap((t) => {
    const s = beginn(t.plan);
    if (s == null || gleicheStrecke(t.plan.rennen.strecke, strecke) === false) return [];
    const e = berechnen(t.plan), ende = s + e.rennzeit * 1000;
    if (e.fehler || jetzt < s - VORHER || jetzt > ende + NACHHER) return [];
    return [{ t, laeuft: jetzt >= s, fern: Math.abs(jetzt - s), passt: gleicheStrecke(t.plan.rennen.strecke, strecke) === true }];
  });
  k.sort((a, b) => Number(b.passt) - Number(a.passt) || Number(b.laeuft) - Number(a.laeuft) || a.fern - b.fern);
  return k[0]?.t ?? null;
}

const min = (sek: number) => Math.max(0, Math.round(sek / 60));
/** Dein Name im Plan: genau gleich, sonst der eindeutige Vor- oder Nachname */
export function meinIndex(p: Plan, ich: Umstand["ich"]): number {
  const namen = p.fahrer.map((f) => glatt(f.name)), wer = ich.map((x) => glatt(x ?? "")).filter(Boolean);
  for (const w of wer) { const i = namen.indexOf(w); if (i >= 0) return i; }
  for (const w of wer) {
    const treffer = namen.flatMap((n, i) => (n.split(" ").some((a) => a.length > 2 && w.split(" ").includes(a)) ? [i] : []));
    if (treffer.length === 1) return treffer[0];
  }
  return -1;
}

/** Was der Renningenieur über den Plan weiß. Alles sind geplante Werte, keine Messung – deshalb sagt das Feld es dazu */
export function stintplanLage(t: TeamPlan, jetzt: number, u: Umstand): Record<string, unknown> | null {
  const p = t.plan, s0 = beginn(p);
  if (s0 == null) return null;
  const sek = (jetzt - s0) / 1000, roh = berechnen(p), ab = p.live.aktiv ? liveAb(p, roh) : null, e: Ergebnis = ab ? berechnen(p, 1, 0, ab) : roh;
  if (e.fehler || !e.stints.length) return null;
  const uhr = (x: number) => new Date(s0 + x * 1000).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  const ich = meinIndex(p, u.ich), name = (i: number) => (u.namen === false ? (i === ich ? "du" : `Fahrer ${i + 1}`) : text(p.fahrer[i]?.name, 40));
  const jetztStint = stintZurZeit(e, sek), i = jetztStint ? e.stints.indexOf(jetztStint) : -1, naechster = e.stints.find((s) => s.start > sek) ?? null;
  const wechsel = i >= 0 ? e.stints.slice(i + 1).find((s) => s.fahrerIdx !== jetztStint!.fahrerIdx) ?? null : null;
  const meine = ich < 0 ? [] : e.stints.filter((s) => s.fahrerIdx === ich && s.start > sek).slice(0, 3);
  const stopp = (s: Stint) => s.stopp ? {
    in_minuten: min(s.ende - sek), uhrzeit: uhr(s.ende), nach_runde: s.startRunde + s.runden - 1, liter_tanken: Math.round(s.stopp.sprit), neue_reifen: s.stopp.reifen, fahrerwechsel: s.stopp.fahrerwechsel,
  } : null;
  return {
    hinweis: "geplant, nicht gemessen; bei Widerspruch gelten die Messwerte",
    name: text(t.name, 60), strecke: text(p.rennen.strecke, 60),
    ...(sek < 0 ? { rennstart_in_minuten: min(-sek), rennstart_uhrzeit: uhr(0), startfahrer: name(e.stints[0].fahrerIdx) } : { rennen_laeuft_minuten: min(sek) }),
    ziel_uhrzeit: uhr(e.rennzeit), boxenstopps_gesamt: e.stints.filter((s) => s.stopp).length,
    laut_plan_faehrt: jetztStint ? name(jetztStint.fahrerIdx) : null, stint: jetztStint ? `${jetztStint.nr} von ${e.stints.length}` : null,
    naechster_stopp: jetztStint ? stopp(jetztStint) : null,
    naechster_fahrer: wechsel ? { name: name(wechsel.fahrerIdx), ab: uhr(wechsel.start), in_minuten: min(wechsel.start - sek) } : null,
    du: ich < 0 ? null : {
      name: name(ich), faehrst_laut_plan_gerade: jetztStint?.fahrerIdx === ich,
      deine_naechsten_stints: meine.map((s) => ({ ab: uhr(s.start), in_minuten: min(s.start - sek), minuten: min(s.ende - s.start), runden: s.runden })),
      kein_weiterer_stint: sek >= 0 && !meine.length && naechster != null ? true : null,
    },
  };
}

// ---------- Laden ----------
const ALLE = 5 * 60_000;
/** Hält die Pläne frisch: erst die Liste (klein), dann nur die geänderten Pläne. Fehler bleiben still – der Plan ist eine Zugabe */
export class Stintplaene {
  private plaene = new Map<string, TeamPlan>();
  private zuletzt = -Infinity;
  private laeuft: Promise<void> | null = null;
  private zugang: () => boolean;
  constructor(zugang: () => boolean) { this.zugang = zugang; }

  /** Höchstens alle fünf Minuten; ohne Pole oder Alliance gar nicht */
  auffrischen(jetzt = Date.now()): Promise<void> {
    if (!this.zugang()) { this.plaene.clear(); this.zuletzt = -Infinity; return Promise.resolve(); }
    if (this.laeuft || jetzt - this.zuletzt < ALLE) return this.laeuft ?? Promise.resolve();
    this.zuletzt = jetzt;
    return (this.laeuft = this.laden().catch(() => {}).finally(() => { this.laeuft = null; }));
  }
  private async laden(): Promise<void> {
    const { data, error } = await sb().rpc("stint_plan_list");
    if (error || !Array.isArray(data)) return;
    const liste = (data as Zeile[]).slice(0, 20), neu = liste.filter((z) => this.plaene.get(z.id)?.stand !== z.updated_at).map((z) => z.id);
    for (const id of [...this.plaene.keys()]) if (!liste.some((z) => z.id === id)) this.plaene.delete(id);
    if (!neu.length) return;
    const a = await sb().from("stint_plans").select("id, name, updated_at, data").in("id", neu);
    if (a.error || !this.zugang()) return;
    for (const z of (a.data ?? []) as Array<Zeile & { data: Partial<Plan> }>) this.plaene.set(z.id, { id: z.id, name: z.name, stand: z.updated_at, plan: pruefen(z.data ?? {}) });
  }
  /** Für die KI: der passende Plan, sonst null */
  lage(u: Umstand, jetzt = Date.now()): Record<string, unknown> | null {
    if (!this.zugang()) return null;
    const t = planWaehlen([...this.plaene.values()], jetzt, u.strecke);
    return t ? stintplanLage(t, jetzt, u) : null;
  }
  vergessen(): void { this.plaene.clear(); this.zuletzt = -Infinity; }
}
