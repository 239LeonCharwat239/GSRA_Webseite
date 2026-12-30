// GSRA – Setups passend zu Auto und Strecke (gemeinsam: die App baut den Link, der Setup Hub liest ihn, 23.12.).
// Link: …/setups.html#fuer=<base64url(JSON)>. Der Anker geht nie an einen Server; gelesen werden nur zwei kurze Texte.
// iRacing nennt Autos und Strecken etwas anders als die Auswahllisten im Setup Hub („BMW M4 GT3 EVO“ und
// „BMW M4 GT3 / GT3 EVO“), deshalb wird nach Wörtern verglichen statt nach dem genauen Text.
import { gleichesLayout, SIMS_MIT_STRECKEN, WETTER, wetterPasst, type Wetter } from "./strecken-daten.ts";

/** simulation = Schlüssel im Setup Hub („ACC“); fehlt bei iRacing */
export type SetupWunsch = { auto: string; strecke: string; layout?: string; wetter?: Wetter; simulation?: string };

const sauber = (v: unknown) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>`]/g, "").replace(/\s+/g, " ").trim().slice(0, 80) : "");

/** Anker für setups.html (ohne „#“); null ohne Auto */
export function setupAnker(auto: string, strecke: string, layout?: string | null, wetter?: Wetter | null, simulation = "iRacing"): string | null {
  const a = sauber(auto);
  if (!a) return null;
  const b = new TextEncoder().encode(JSON.stringify({ v: 1, a, s: sauber(strecke), ...(sauber(layout) ? { l: sauber(layout) } : {}), ...(wetter ? { w: wetter } : {}), ...(simulation !== "iRacing" ? { g: simulation } : {}) }));
  return `fuer=${btoa(Array.from(b, (x) => String.fromCharCode(x)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}

export function setupAnkerLesen(anker: string): SetupWunsch | null {
  const m = /^#fuer=([A-Za-z0-9_-]{8,600})$/.exec(anker);
  if (!m) return null;
  try {
    const roh = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(atob(m[1].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)))) as Record<string, unknown> | null;
    const auto = sauber(roh?.a);
    if (roh?.v !== 1 || !auto) return null;
    const layout = sauber(roh.l), wetter = WETTER.find((x) => x.wert === roh.w)?.wert;
    const simulation = SIMS_MIT_STRECKEN.find((x) => x === roh.g && x !== "iRacing");
    return { auto, strecke: sauber(roh.s), ...(layout ? { layout } : {}), ...(wetter ? { wetter } : {}), ...(simulation ? { simulation } : {}) };
  } catch {
    return null;
  }
}

const woerter = (t: string) => new Set(t.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
// sagt nichts über das Modell aus: Ausbaustufen, Jahre, Zusätze
const AUTO_EGAL = /^(evo|ii|iii|gen2|lms|the|car|f82|g82|20\d\d|\d\d)$/;
// trennt Autos mit gleichem Namen: muss auf beiden Seiten stehen
const KLASSE = new Set(["gt2", "gt3", "gt4", "gte", "cup", "r", "tcr", "gtp", "lmp2", "lmp3", "challenge", "f3", "f4", "supercar", "xfinity", "truck"]);
const STRECKE_EGAL = /^(circuit|circuito|autodromo|autodrom|nazionale|nacional|international|internacional|internazionale|motor|speedway|raceway|racing|course|park|motorsports?|arena|grand|prix|gp|full|the|at|of|de|di|do|e|des|la|le|jose|carlos)$/;

/** Gleiches Auto? Alle wichtigen Wörter des iRacing-Namens müssen vorkommen; ein Zusatz ohne Ziffer darf fehlen */
export function gleichesAuto(auto: string, setup: string): boolean {
  const a = woerter(auto), b = woerter(setup);
  // „MX-5“ zerfällt in „mx“ und „5“ – eine einzelne Ziffer zählt mit, zweistellige Baujahre nicht
  const wichtig = [...a].filter((w) => !AUTO_EGAL.test(w));
  if (!wichtig.length) return false;
  for (const k of KLASSE) if (a.has(k) && !b.has(k)) return false;
  // Baureihe (991/992): fehlt sie im Setup, ist das kein Widerspruch – eine andere dagegen schon
  const reihe = [...b].some((w) => /^99\d$/.test(w));
  const fehlt = wichtig.filter((w) => !b.has(w) && (reihe || !/^99\d$/.test(w)));
  return !fehlt.length || (fehlt.length === 1 && wichtig.length >= 3 && !/\d/.test(fehlt[0]));
}

/** Gleiche Strecke? Mehr als die Hälfte der aussagekräftigen Wörter stimmt überein; die Variante („Strecke - Variante“)
 *  zählt nicht mit, sie steht auf jeder Setup-Karte */
export function gleicheStrecke(strecke: string, setup: string): boolean {
  const kern = (t: string) => { const w = [...woerter(t)], k = w.filter((x) => !STRECKE_EGAL.test(x)); return new Set(k.length ? k : w); };
  const ohneVariante = (t: string) => t.split(/ [–-] /)[0];
  const a = kern(ohneVariante(strecke)), b = kern(ohneVariante(setup));
  if (!a.size || !b.size) return false;
  const gemeinsam = [...a].filter((w) => b.has(w)).length;
  return gemeinsam / Math.max(a.size, b.size) > 0.5;
}

/** 0 = anderes Auto, 1 = dein Auto, ab 2 = dein Auto auf dieser Strecke (dazu +0,5 für dasselbe Layout, bis +0,25 für das Wetter) */
export function passung(w: SetupWunsch, auto: string, strecke: string, wetter = ""): number {
  if (!gleichesAuto(w.auto, auto)) return 0;
  if (!w.strecke || !gleicheStrecke(w.strecke, strecke)) return 1;
  const i = strecke.lastIndexOf(" - "), layout = i > 0 ? strecke.slice(i + 3) : "";
  return 2 + (w.layout && layout && gleichesLayout(w.layout, layout) ? 0.5 : 0) + (w.wetter ? wetterPasst(w.wetter, wetter) / 8 : 0);
}
