// Ansagen zu ungültigen Runden, Outlap und Inlap (Fund 29.11., Monza): „Runde 1 zählt nicht (Neben der Strecke)“
// klang, als ginge es um die Outlap – iRacing zählt die Outlap als Runde 0, der Fahrer als Runde 1. Deshalb:
//  * keine Rundennummer im Funk, sondern „die Runde eben“, und WO es passiert ist (Kurve aus der Bestzeit oder Meter),
//  * die Outlap wird als Outlap angesagt („ab jetzt zählt jede Runde“), die Boxenrunde als Boxenrunde,
//  * mit den X, die iRacing gegeben hat – damit klar ist, dass die App dieselbe Wertung hat wie iRacing,
//  * jede Stelle einzeln (Fund 24.12.: „2x, du bist in Kurve 3 abgekommen“ – das zweite X kam aber in Kurve 7) und dazu, woran
//    es lag – aber nur, wenn das gemessen ist (ausflug-ursache.ts).
// Feste Sätze in mehreren Fassungen (abwechslung.ts), Deutsch und Englisch; andere Sprachen: null (bisheriger Satz).
// Start und letzte Runde gibt es in allen 28 Sprachen (funksaetze.ts).
import type { Kurve } from "./analyse.ts";
import { RASTER } from "./analyse.ts";
import type { VorfallArt } from "./ausflug.ts";
import type { Ursache } from "./ausflug-ursache.ts";
import type { Runde } from "./runden.ts";
import { waehle } from "./abwechslung.ts";
import { auf5, tempoAnsage, tempoText, wegAnsage, wegText } from "./einheiten.ts";
import { FUNKSAETZE } from "./funksaetze.ts";
import { GESTRICHEN } from "./runden.ts";
import { simFunk } from "./simulationen.ts";

const meter = (m: number, en: boolean) => `${Math.round(m).toLocaleString(en ? "en-GB" : "de-DE")} m`;

/** „in Kurve 5“, „nach Kurve 3“, „vor Kurve 1“ oder „bei 2.620 m“ – Kurven aus der Bestzeit (Raster 0…1000) */
export function ortText(anteil: number | null | undefined, kurven: Kurve[], laengeM: number | null, en: boolean): string | null {
  if (anteil == null || !Number.isFinite(anteil)) return null;
  const i = anteil * RASTER;
  const m = laengeM ? anteil * laengeM : null;
  const proM = laengeM ? laengeM / RASTER : null;
  // Nummer wie auf dem Streckenplan (k.name, kurven-offiziell.ts), sonst die laufende Nummer
  const nr = (k: Kurve) => (k.name ?? String(k.nr)).replace(/ und /g, en ? " and " : " und ").replace(/ bis /g, en ? " to " : " bis ");
  const wort = (k: Kurve) => (en ? `turn${/ (and|to) /.test(nr(k)) ? "s" : ""} ${nr(k)}` : `Kurve ${nr(k)}`);
  const drin = kurven.find((k) => i >= k.start && i <= k.ende);
  if (drin) return `in ${wort(drin)}`;
  if (proM) {
    // bis 250 m nach dem Kurvenende: „nach Kurve N“ (Ausgang), bis 150 m davor: „vor Kurve N“ (Anbremsen)
    const nach = kurven.filter((k) => i > k.ende && (i - k.ende) * proM <= 250).at(-1);
    if (nach) return en ? `after ${wort(nach)}` : `nach ${wort(nach)}`;
    const vor = kurven.find((k) => i < k.start && (k.start - i) * proM <= 150);
    if (vor) return en ? `before ${wort(vor)}` : `vor ${wort(vor)}`;
  }
  return m != null ? (en ? `at ${meter(m, true)}` : `bei ${meter(m, false)}`) : null;
}

const xText = (x: number) => `${x}x`;
const gross = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const klein = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Eine gewertete Stelle zum Ansagen: Ort („in Kurve 3“), X, was iRacing dazu meldet und die gemessene Ursache */
export type StelleAnsage = {
  ort: string | null; x: number; art: VorfallArt | null; ursache?: Ursache | null;
  /** in so vielen Runden dieser Sitzung ist es hier schon passiert (mit dieser) */
  male?: number;
  /** das Spiel selbst hat die Runde hier gestrichen (Simulationen ohne X) */
  spiel?: true;
};

// ---------------------------------------------------------------- Woran lag es?
/** bis hierhin nennt er die Zahl, darüber „viel“ */
export const SPAET_BIS_M = 60, SCHNELLER_BIS_KMH = 30;

/** Ursache in allen Fassungen. Deutsch beginnt jeder Satz mit „Da“: So passt er allein und hinter den Ort („In Kurve 3, da hat das
 *  Auto untersteuert“) und muss nur einmal aufgenommen werden. Englisch als Nebensatz („the car understeered“). */
export function ursacheFassungen(u: Ursache, en = false): string[] {
  const l = en ? "en" : "de";
  if (u.art === "untersteuern") {
    if (u.bremsM != null) return en ? ["you braked too late and the car understeered"] : ["Da hast du zu spät gebremst, und das Auto hat untersteuert."];
    if (u.kmh != null) return en ? ["you were too fast and the car understeered"] : ["Da warst du zu schnell, und das Auto hat untersteuert."];
    return en ? ["the car understeered", "the front pushed wide"] : ["Da hat das Auto untersteuert.", "Da hat das Auto über die Vorderräder geschoben."];
  }
  if (u.art === "uebersteuern") {
    if (u.mit === "gas") return en ? ["the car oversteered on the throttle", "the rear stepped out on the throttle"] : ["Da hat das Auto am Gas übersteuert.", "Da ist dir am Gas das Heck weggerutscht."];
    if (u.bremsM != null) return en ? ["you braked too late and the rear stepped out"] : ["Da hast du zu spät gebremst, und das Heck ist weggerutscht."];
    if (u.kmh != null) return en ? ["you were too fast and the rear stepped out"] : ["Da warst du zu schnell, und das Heck ist weggerutscht."];
    if (u.mit === "bremse") return en ? ["the car oversteered under braking", "the rear stepped out under braking"] : ["Da hat das Auto auf der Bremse übersteuert.", "Da ist dir auf der Bremse das Heck weggerutscht."];
    return en ? ["the car oversteered", "the rear stepped out"] : ["Da hat das Auto übersteuert.", "Da ist dir das Heck weggerutscht."];
  }
  if (u.art === "spaet") {
    const m = u.bremsM != null && u.bremsM <= SPAET_BIS_M ? wegAnsage(auf5(u.bremsM))[l] : null;
    return en ? [`you braked ${m ?? "much"} later than on your best lap`] : [`Da hast du ${m ?? "viel"} später gebremst als in deiner besten Runde.`];
  }
  if (u.art === "schneller") {
    const v = u.kmh != null && u.kmh <= SCHNELLER_BIS_KMH ? tempoAnsage(u.kmh)[l] : null;
    return en ? [`you were ${v ?? "much"} faster than on your best lap`] : [`Da warst du ${v ?? "viel"} schneller als in deiner besten Runde.`];
  }
  return en ? ["you were on full throttle earlier than on your best lap"] : ["Da bist du früher voll aufs Gas gegangen als in deiner besten Runde."];
}
const ursacheSatz = (u: Ursache, en: boolean) => waehle(`ursache-${en ? "en" : "de"}-${u.art}-${u.mit}`, ursacheFassungen(u, en));

/** Ursache in Stichworten, für Tabellen und die KI: „untersteuert“, „zu schnell, untersteuert“, „15 m später gebremst“ */
export function ursacheKurz(u: Ursache): string {
  const vorher = u.bremsM != null ? "zu spät gebremst, " : u.kmh != null ? "zu schnell, " : "";
  if (u.art === "untersteuern") return `${vorher}untersteuert`;
  if (u.art === "uebersteuern") return u.mit === "gas" ? "am Gas übersteuert" : vorher ? `${vorher}übersteuert` : u.mit === "bremse" ? "auf der Bremse übersteuert" : "übersteuert";
  if (u.art === "spaet") return `${wegText(u.bremsM ?? 0)} später gebremst`;
  return u.art === "schneller" ? `${tempoText(u.kmh ?? 0)} schneller` : "früher voll am Gas";
}

// ---------------------------------------------------------------- Was war?
const MAL = {
  de: ["", "", "zweimal", "dreimal", "viermal", "fünfmal", "sechsmal", "siebenmal", "achtmal"],
  en: ["", "", "twice", "three times", "four times", "five times", "six times", "seven times", "eight times"],
};
const ZAHL = { de: ["", "", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht"], en: ["", "", "two", "three", "four", "five", "six", "seven", "eight"] };
/** „du warst neben der Strecke“, „du warst zweimal neben der Strecke“; art null = Verschiedenes oder unbekannt */
function wasWar(art: VorfallArt | null, n: number, en: boolean): string {
  const mal = n > 1 ? ` ${en ? MAL.en[n] ?? "several times" : MAL.de[n] ?? "mehrmals"}` : "";
  if (en) {
    return art === "neben" ? `you went off${mal}` : art === "kontrolle" ? `you lost the car${mal}` : art === "wand" ? `you hit the barrier${mal}`
      : art === "auto" ? `there was contact with another car${mal}` : `there were ${ZAHL.en[n] ?? "several"} incidents`;
  }
  return art === "neben" ? `du warst${mal} neben der Strecke` : art === "kontrolle" ? `du hast das Auto${mal} verloren` : art === "wand" ? `du hattest${mal} Kontakt mit der Begrenzung`
    : art === "auto" ? `es gab${mal} Kontakt mit einem anderen Auto` : `es gab ${ZAHL.de[n] ?? "mehrere"} Vorfälle`;
}
/** dasselbe hinter dem Ort, wenn an jeder Stelle etwas anderes war: „In Kurve 3, da warst du neben der Strecke“ */
const DORT: Record<VorfallArt, [string, string]> = {
  neben: ["da warst du neben der Strecke", "you went off"], kontrolle: ["da hast du das Auto verloren", "you lost the car"],
  wand: ["da hattest du Kontakt mit der Begrenzung", "you hit the barrier"], auto: ["da gab es Kontakt mit einem anderen Auto", "there was contact with another car"],
};
const NTES = { de: ["", "", "", "dritte", "vierte", "fünfte", "sechste", "siebte", "achte"], en: ["", "", "", "third", "fourth", "fifth", "sixth", "seventh", "eighth"] };
/** „Das ist schon das dritte Mal an dieser Stelle.“ – beim dritten Mal, danach jedes zweite Mal */
function wiederHier(male: number | undefined, en: boolean): string {
  const n = male ?? 0, wort = NTES[en ? "en" : "de"][n];
  if (n < 3 || n % 2 === 0 || !wort) return "";
  return en ? ` That's the ${wort} time there.` : ` Das ist schon das ${wort} Mal an dieser Stelle.`;
}

/** Eine Stelle: was, wo, woran es lag, wie viele X */
function eineStelle(s: StelleAnsage, en: boolean): string {
  const x = xText(s.x), u = s.ursache ? ursacheSatz(s.ursache, en) : null;
  const wo = !s.ort ? "" : en ? ` ${s.ort}` : `, ${s.ort}`, warum = (u ? (en ? ` That's where ${u}.` : ` ${u}`) : "") + wiederHier(s.male, en);
  if (s.spiel) {
    // ohne X: Das Spiel hat die Runde gestrichen – sofort, nicht erst nach ein paar Sekunden
    const neben = s.art === "neben";
    return (en
      ? waehle("spiel-en", [`That lap doesn't count, ${neben ? "you went off" : "the game cancelled it"}${wo}.`, `Lap invalid, ${neben ? "you were off track" : "the game took it away"}${wo}.`])
      : waehle("spiel-de", [`Die Runde zählt nicht, ${neben ? "du warst neben der Strecke" : "das Spiel hat sie gestrichen"}${wo}.`, `Runde ungültig, ${neben ? "du warst neben der Strecke" : "das Spiel wertet sie nicht"}${wo}.`])) + warum;
  }
  if (s.x <= 0) return (en ? `That lap doesn't count – you were off track${wo} for a couple of seconds.` : `Die Runde zählt nicht, du warst ein paar Sekunden neben der Strecke${wo}.`) + warum;
  if (!s.art) {
    return (en ? waehle("vorfall-en", [`That lap doesn't count, ${x}${wo}.`, `Lap invalid, ${simFunk()} gave you ${x}${wo}.`])
      : waehle("vorfall-de", [`Die Runde zählt nicht, ${x}${wo}.`, `Runde ungültig, du hast ${x} bekommen${wo}.`])) + warum;
  }
  const was = wasWar(s.art, 1, en), neben = s.art === "neben";
  return en
    ? waehle("abseits-x-en", [
      `That lap doesn't count – ${was}${wo}, ${simFunk()} gave you ${x}.${warum}`,
      `Lap invalid: ${neben ? "four wheels off" : was}${wo}, ${x} from ${simFunk()}.${warum}`,
      `Lap's gone – ${neben ? "off track" : was}${wo}, that's ${x}.${warum}`,
    ])
    : waehle("abseits-x-de", [
      `Die Runde zählt nicht, ${was}${wo}.${warum} Dafür gab's ${x}.`,
      `Runde ungültig: ${neben ? "alle vier Räder neben der Strecke" : was}${wo}.${warum} Das macht ${x}.`,
      `Die geht nicht in die Wertung, ${was}${wo}.${warum} Dafür gab's ${x}.`,
    ]);
}

/** Bei drei und mehr Stellen nur, was meistens los war */
const MEIST: Record<Ursache["art"], [string, string]> = {
  untersteuern: ["Meist hat das Auto untersteuert.", "Mostly the car understeered."], uebersteuern: ["Meist hat das Auto übersteuert.", "Mostly the car oversteered."],
  spaet: ["Meist hast du später gebremst als in deiner besten Runde.", "Mostly you braked later than on your best lap."],
  schneller: ["Meist warst du schneller als in deiner besten Runde.", "Mostly you were faster than on your best lap."],
  gas: ["Meist bist du früher voll aufs Gas gegangen als in deiner besten Runde.", "Mostly you were on full throttle earlier than on your best lap."],
};

/** Mehrere Stellen: bei zweien jede mit Ursache, ab drei die Orte hintereinander – sonst wird es am Funk ein Vortrag */
function mehrereStellen(stellen: readonly StelleAnsage[], en: boolean): string {
  const n = stellen.length, x = stellen.reduce((s, v) => s + v.x, 0), i = en ? 1 : 0;
  const art = stellen.every((s) => s.art === stellen[0].art) ? stellen[0].art : null;
  const kopf = `${en ? "That lap doesn't count –" : "Die Runde zählt nicht,"} ${wasWar(art, n, en)}`;
  const schluss = x > 0 ? (en ? ` That's ${xText(x)} in total.` : ` Zusammen ${xText(x)}.`) : "";
  if (n === 2 && stellen.every((s) => s.ort)) {
    const [a, b] = stellen, wo = a.ort === b.ort;
    if (wo) {
      const gleich = a.ursache && b.ursache?.art === a.ursache.art ? ursacheSatz(a.ursache, en) : null;
      return en ? `${kopf}, both times ${a.ort}.${gleich ? ` That's where ${gleich}.` : ""}${schluss}` : `${kopf}, beide Male: ${a.ort}.${gleich ? ` ${gleich}` : ""}${schluss}`;
    }
    // X je Stelle nur, wenn sie verschieden sind („1x“ und „4x“) – sonst reicht die Summe
    const einzeln = a.x !== b.x;
    const dort = (s: StelleAnsage) => (!art && s.art && (!s.ursache || s.art === "wand" || s.art === "auto") ? DORT[s.art][i] : s.ursache ? klein(ursacheSatz(s.ursache, en)).replace(/\.$/, "") : null);
    if (en) {
      const teil = (s: StelleAnsage) => { const d = dort(s); return `${s.ort}${einzeln ? ` with ${xText(s.x)}` : ""}${d ? `, where ${d}` : ""}`; };
      return `${kopf}. ${gross(teil(a))}${dort(a) ? "," : ""} and ${art ? "again" : "then"} ${teil(b)}.${schluss}`;
    }
    const teil = (s: StelleAnsage) => [s.ort, einzeln ? xText(s.x) : null, dort(s)].filter(Boolean).join(", ");
    return `${kopf}. ${gross(teil(a))}. Und dann${art ? " noch mal" : ""}, ${teil(b)}.${schluss}`;
  }
  // ab sechs Stellen nur die drei mit den meisten X, in der Reihenfolge der Runde
  const wahl = n > 5 ? [...stellen].sort((a, b) => b.x - a.x).slice(0, 3) : stellen;
  const orte = [...new Set(stellen.filter((s) => wahl.includes(s)).map((s) => s.ort).filter((o): o is string => o != null))];
  const zahl = new Map<Ursache["art"], number>();
  for (const s of stellen) if (s.ursache) zahl.set(s.ursache.art, (zahl.get(s.ursache.art) ?? 0) + 1);
  const meist = [...zahl].find(([, k]) => k >= 2 && k * 2 > n)?.[0];
  return `${kopf}${!orte.length ? "" : `${n > 5 ? (en ? ", among others" : ", unter anderem") : ""}: ${orte.join(", ")}`}.${meist ? ` ${MEIST[meist][i]}` : ""}${schluss}`;
}

const ANDERE_GRUENDE: Record<string, [string, string]> = {
  "Zurückgesetzt": ["das Auto wurde zurückgesetzt", "the car was reset"],
  "Datenlücke": ["zwischendurch fehlten Daten aus dem Spiel", "the game stopped sending data for a moment"],
  "Rückwärts über die Linie": ["du bist rückwärts über die Linie gefahren", "you crossed the line backwards"],
  "Nicht auf der Strecke": ["das Auto war zwischendurch nicht auf der Strecke", "the car left the track session for a moment"],
};

/** Satz zur ungültigen Runde (null = andere Sprache oder kein Grund für eine eigene Ansage) */
export function ungueltigSatz(r: Runde, stellen: readonly StelleAnsage[], sprache: string): string | null {
  if (r.gueltig || (sprache !== "de" && sprache !== "en")) return null;
  const en = sprache === "en";
  if (r.ausBox) return outlapSatz(sprache);
  if (r.inBox) {
    return en
      ? waehle("inlap-en", ["Pit lap – that one doesn't count for the timesheet.", "That was the pit lap, it won't count for your best time."])
      : waehle("inlap-de", ["Boxenrunde – die zählt nicht für die Bestzeit.", "Das war die Runde mit der Box, die kommt nicht in die Wertung."]);
  }
  const g = r.grund ? ANDERE_GRUENDE[r.grund] : undefined;
  if (g) return en ? `That lap doesn't count – ${g[1]}.` : `Die Runde zählt nicht – ${g[0]}.`;
  if (stellen.length) return stellen.length === 1 ? eineStelle(stellen[0], en) : mehrereStellen(stellen, en);
  if (r.grund === "Neben der Strecke") return eineStelle({ ort: null, x: 0, art: "neben" }, en);
  if (r.grund === GESTRICHEN) return eineStelle({ ort: null, x: 0, art: null, spiel: true }, en);
  return r.grund === "Vorfallpunkte in der Runde" ? (en ? "That lap doesn't count, incident points." : "Die Runde zählt nicht, Vorfallpunkte.") : null;
}

/** Outlap vorbei: ab jetzt zählt jede Runde */
export function outlapSatz(sprache: string): string | null {
  if (sprache === "en") return waehle("outlap-en", ["Out lap done – every lap counts from here.", "That's the out lap. Your first timed lap starts now.", "Out lap complete. The clock is running now."]);
  if (sprache === "de") return waehle("outlap-de", ["Outlap geschafft – ab jetzt zählt jede Runde.", "Das war die Outlap. Jetzt läuft deine erste gezeitete Runde.", "Outlap vorbei. Ab jetzt läuft die Zeit."]);
  return null;
}

/** Grüne Flagge zum Start (Wunsch 29.11.) – sagt nur, was ist; ohne Anfeuern (Fund 21.12.: „Es ist grün, auf geht's“
 *  ergab am Funk keinen Sinn) */
export function startSatz(sprache: string): string | null {
  if (sprache === "de") return waehle("start-de", ["Grüne Flagge, das Rennen läuft.", "Das Rennen ist freigegeben."]);
  if (sprache === "en") return waehle("start-en", ["Green flag, the race is on.", "Green, green, green."]);
  return FUNKSAETZE[sprache]?.start ?? null;
}

/** Weiße Flagge = deine letzte Runde (Wunsch 02.12.) */
export function letzteRundeSatz(sprache: string): string | null {
  if (sprache === "de") return waehle("letzte-de", ["Letzte Runde.", "Weiße Flagge, letzte Runde.", "Das ist die letzte Runde. Bring das Auto sauber ins Ziel."]);
  if (sprache === "en") return waehle("letzte-en", ["White flag, last lap.", "This is the last lap.", "Last lap. Bring it home clean."]);
  return FUNKSAETZE[sprache]?.letzte ?? null;
}

/** Eine schon angesagte Runde wird nachträglich ungültig (iRacing gab das X erst nach der Ziellinie) */
export function korrekturSatz(s: StelleAnsage, sprache: string): string | null {
  const en = sprache === "en", u = s.ursache ? ursacheSatz(s.ursache, en) : null;
  if (en) return `Correction: the last lap doesn't count after all – ${simFunk()} flagged the ${s.art === "neben" ? "off-track" : s.art === "wand" || s.art === "auto" ? "contact" : "incident"}${s.ort ? ` ${s.ort}` : ""}${s.x ? ` with ${xText(s.x)}` : ""}.${u ? ` That's where ${u}.` : ""}`;
  if (sprache === "de") return `Korrektur: Die Runde eben zählt doch nicht, der ${s.art === "neben" ? "Ausflug" : s.art === "wand" || s.art === "auto" ? "Kontakt" : "Vorfall"} wurde gewertet${s.x ? `, ${xText(s.x)}` : ""}${s.ort ? `, ${s.ort}` : ""}.${u ? ` ${u}` : ""}`;
  return null;
}

/** Frage nach ungültigen Runden, aber es gab keine; ohneX = iRacing zählt mit und steht auf null */
export const nichtsWarSatz = (ohneX: boolean, en: boolean) => (en ? `No invalid lap${ohneX ? " and no incident points" : ""} so far.` : `Bisher hast du keine ungültige Runde${ohneX ? " und kein X" : ""}.`);

const WAS: Record<VorfallArt, string> = { neben: "neben der Strecke", kontrolle: "Kontrolle über das Auto verloren", wand: "Kontakt mit der Begrenzung", auto: "Kontakt mit einem anderen Auto" };
/** Stelle für den KI-Renningenieur. warum = Ursachen werden gerechnet (Pole-Abo): Dann steht auch da, wenn nichts Auffälliges
 *  gemessen wurde – sonst denkt er sich etwas aus */
export function stelleFuerKi(s: StelleAnsage, warum: boolean): Record<string, unknown> {
  const u = s.ursache;
  return {
    wo: s.ort, x: s.x, was: s.art ? WAS[s.art] : null, ursache_gemessen: u ? ursacheKurz(u) : warum ? "nichts Auffälliges" : null,
    gegen_beste_runde: u && (u.bremsM != null || u.kmh != null) ? [u.bremsM != null ? `${wegText(u.bremsM)} später gebremst` : null, u.kmh != null ? `${tempoText(u.kmh)} schneller` : null].filter(Boolean).join(", ") : null,
    schon_so_oft_hier: (s.male ?? 0) >= 2 ? s.male : null,
  };
}
/** Alle Stellen einer Runde in einer Zeile, für die Rundentabelle: „Kurve 3 (untersteuert), nach Kurve 7 · 2x“ */
export function stellenKurz(stellen: readonly StelleAnsage[]): string {
  const x = stellen.reduce((s, v) => s + v.x, 0);
  const orte = stellen.map((s) => [s.ort?.replace(/^in /, "") ?? null, s.ursache ? (s.ort ? `(${ursacheKurz(s.ursache)})` : ursacheKurz(s.ursache)) : null].filter(Boolean).join(" ")).filter(Boolean);
  return [orte.join(", "), x > 0 ? xText(x) : ""].filter(Boolean).join(" · ");
}

/** „Warum ist die Runde ungültig?“, „Wofür habe ich das X bekommen?“, „Wo war ich neben der Strecke?“ */
const VORFALL_FRAGE = new RegExp([
  String.raw`\b(warum|wieso|weshalb|weswegen|wofür|woran|wo|womit)\b.*(ung(ü|ue)ltig|z(ä|ae)hlte?\s+(die\s+|meine\s+)?((letzte\s+)?runde\s+)?nicht|nicht\s+(gez(ä|ae)hlt|gewertet|z(ä|ae)hlt)|gestrichen|annulliert)`,
  String.raw`\b(warum|wieso|weshalb|wofür|woher|wo)\b.*\b(\d+\s*x|x|vorfallpunkte?|vorf(a|ä)lle?|inciden\w+)\b.*\b(habe|hab|hatte|bekommen|gekriegt|kam(en)?|gab|geholt|war(en)?)\b|\b(warum|wofür|wieso|wo)\s+(habe|hab|hatte|gab|kam|kamen|waren)\b.*\b(\d+\s*x|x|vorfallpunkte?|vorf(a|ä)lle?)\b`,
  String.raw`\bwo\s+(war|bin)\s+ich\b.*(neben\s+der\s+strecke|von\s+der\s+strecke|abgekommen|draußen|rausgeflogen|raus\b|abgeflogen)`,
  String.raw`\bwor(an|um)\s+(lag|ging|hing)\s+(das|der|die)\s+(\d+\s*x|x|vorf(a|ä)ll\w*|ausflug|ausrutscher|abflug|dreher)`,
  String.raw`\b(why|where)\b.*(invalid|(doesn'?t|didn'?t|not)\s+count|off\s+track|go\s+off|went\s+off|incident)`,
].join("|"), "i");
export const vorfallFrage = (t: string): boolean => VORFALL_FRAGE.test(t);
