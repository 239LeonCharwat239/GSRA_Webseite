// Was will der Fahrer? (Fund 21.12.: „Wie heißt du?“ → Wetterbericht, weil „wie heiß“ darin steckt.) Bisher suchte jede
// Funktion für sich nach Stichwörtern und nahm die Frage an sich, sobald eines vorkam. Jetzt entscheidet EINE Stelle:
//  1. Gehörtes glätten: typische Hörfehler der Spracherkennung („Sprint“ statt „Sprit“, „Ei-Rating“) – nur für die
//     Zuordnung, der Fahrer sieht weiter genau das, was er gesagt hat.
//  2. Befehle („Box: 20 Liter“, „Piepton aus“) führt die App selbst aus – aber nur echte Aufträge, keine Fragen.
//  3. Kurze, eindeutige Faktenfragen beantwortet die App sofort selbst.
//  4. Alles andere – Erklärungen, mehrere Fragen auf einmal, Rückfragen – geht an die KI (besserKi). Ohne KI bleibt die
//     App-Antwort als Ersatz, wenn sie passt.
// Reine Zuordnung ohne Wirkung, damit sie sich mit vielen echten Sätzen testen lässt (tests/app.test.ts).
import { coachBefehl } from "./live-coaching.ts";
import { ansageModusBefehl, AUS_WORT, mitfahrBefehl } from "./mitfahren.ts";
import { boxFrage, boxWunschLesen, setupAntwort, setupFrage } from "./boxenfunk.ts";
import { istStrategieFrage } from "./strategie.ts";
import { iratingFrage } from "./irating.ts";
import { detailFrage } from "./fahrer-info.ts";
import { wetterFrage } from "./wetter.ts";
import { istFunkCheck } from "./funkcheck.ts";
import { autoFrage } from "./zustand.ts";
import { schnellsteFrage } from "./schnellste-runde.ts";
import { vorfallFrage } from "./rundenansage.ts";

export type Weg =
  | "funkcheck" | "name" | "danke" | "verstanden" | "briefing" | "coach" | "modus" | "mitfahren" | "ruhe"
  | "vorfall" | "irating" | "detail" | "schnellste" | "strategie" | "auto" | "setup" | "setuprat" | "boxfrage" | "box" | "wetter" | "ki";
export type Zuordnung = {
  weg: Weg;
  /** Es ist eine Frage, die die KI besser beantwortet (Erklärung, mehrere Themen); die App antwortet nur ohne KI */
  besserKi: boolean;
  /** geglättete Fassung – damit arbeiten die Funktionen der App weiter */
  text: string;
};

const HOERFEHLER: Array<[RegExp, string]> = [
  [/wie\s+hei(ß|ss)(\s+(du|ihr|der|die)\b)/gi, "wie heißt$2"],
  [/\b(ei|eye|ey|ai|i)\s*[-–]?\s*(rating|räting|reiting|rate\s?ing)\b/gi, "iRating"],
  [/\b(säfti|säifti|safty|save\s*ty|saftey)\s*[-–]?\s*(rating|räting|reiting)\b/gi, "Safety Rating"],
  [/\b(fast|fest|vast)\s*[-–]?\s*(repär|ripär|ripper|rippe[ar]|repeir|repeat)\b/gi, "Fast Repair"],
  [/\b(unter|über)\s+(steuer\w*)/gi, "$1$2"],
  [/\bbox(en)?\s+(stop+s?)\b/gi, "Boxenstopp"],
  [/\bbest\s+zeit/gi, "Bestzeit"],
  [/\brunden\s+zeit/gi, "Rundenzeit"],
  [/\b(vorder|hinter)\s+mann\b/gi, "$1mann"],
  [/\bbrems\s+punkt/gi, "Bremspunkt"],
  [/\bspritt\b/gi, "Sprit"],
];
/** „Wie viel Sprint habe ich noch?“ – Sprint nur dann Sprit, wenn es um Menge, Tank oder Reichweite geht */
const SPRINT_IST_SPRIT = /(wie\s*viel|wieviel|noch|genug|reicht|liter|tank\w*|verbrauch\w*|spar\w*|bis\s+(ins|zum)\s+(ziel|ende)|leer)/i;

/** Anrede vorn weg („Hey Kim, …“) und typische Hörfehler glätten */
export function glaetten(frage: string, name = ""): string {
  let t = frage.replace(/\s+/g, " ").trim();
  const n = name.trim().replace(/[^\p{L}\p{N} -]/gu, "");
  const wer = ["renningenieur", "ingenieur", "race engineer", "engineer", n.toLowerCase()].filter(Boolean).join("|");
  t = t.replace(new RegExp(`^\\s*(?:(?:hey|hallo|hi|okay|ok|du|so|äh+m?|ähm|also)[,!.\\s]+)*(?:(?:${wer})(?![\\p{L}\\p{N}])[,!.:\\s]*)?`, "iu"), "") || t;
  for (const [r, neu] of HOERFEHLER) t = t.replace(r, neu);
  if (/\bsprint\b/i.test(t) && SPRINT_IST_SPRIT.test(t) && !/sprint\s*-?\s*(rennen|race)|im\s+sprint\b/i.test(t)) t = t.replace(/\bsprint\b/gi, "Sprit");
  return t.trim();
}

/** Will der Fahrer etwas erklärt, bewertet oder verbessert haben? Das kann nur die KI sinnvoll beantworten. */
const ERKLAERT = new RegExp([
  String.raw`\b(warum|wieso|weshalb|weswegen|inwiefern)\b`,
  String.raw`\bwie\s+(kann|könnte|soll|sollte|muss|werde|würde|komme?|krieg\w*|bekomm\w*|schaff\w*|verbesser\w*|verhinder\w*|vermeid\w*|erhöh\w*|steiger\w*|funktionier\w*|wirkt|stark|fahre?|bremse?|lenke?)\b(?!\s+(ist|es)\b)`,
  String.raw`\b(erklär|erläuter|verbesser|beeinfluss|auswirk|einfluss|unterschied|bedeutet|was\s+heißt|was\s+bringt|vorteil|nachteil|tipps?\b|ratschlag|analysier|vergleich)`,
  String.raw`\bwas\s+(mach\w*|mache|muss|sollte?|kann|könnte)\s+ich\b`,
  String.raw`\b(why|explain|improve|affect|difference|meaning|advice|analy[sz]e|compare)\b|how\s+(can|do|should|would|could)\s+(i|we|you)\b|how\s+does|what\s+(does|should|can)\b`,
].join("|"), "i");
/** Ausnahmen: klare Faktenfragen, die so anfangen */
const DOCH_FAKT = /wie\s+(stark|soll)\s+(ist|wird)|soll\s+ich\s+(nach)?tanken|wie\s*viel\s+soll|how\s+(do|can)\s+i\s+(pit|box|refuel)|how\s+do\s+you\s+read|what\s+should\s+i\s+fuel/i;
export const istErklaerfrage = (t: string) => ERKLAERT.test(t) && !DOCH_FAKT.test(t);

/** Mehrere Dinge auf einmal („Wie ist das Wetter und wie viel Sprit habe ich?“) oder ein ganzer Gedanke */
export function istMehrteilig(t: string): boolean {
  if ((t.match(/\?/g) ?? []).length > 1) return true;
  if (/\b(und|oder|and|or)\s+(wie|was|wer|wo|wann|warum|welche\w*|ob|soll|muss|kann|reicht|hab\w*|bin|ist|how|what|who|where|when|why|which|should|do|does|is|am)\b/i.test(t)) return true;
  return t.split(/\s+/).length > 22;
}

/** Die einzelnen Fragen („Wie ist das Wetter“, „wie viel Sprit habe ich noch?“) – für die Antwort ohne KI */
export const teilfragen = (t: string): string[] =>
  t.split(/\?\s+|\s+(?:und|oder|and|or)\s+(?=(?:wie|was|wer|wo|wann|warum|welche\w*|soll|muss|kann|reicht|how|what|who|where|when|why|which|should)\b)/i).map((x) => x.trim()).filter((x) => x.length > 3).slice(0, 4);

const FRAGEWORT = /^\s*(und\s+|aber\s+)?(wo|wie|warum|wieso|weshalb|wann|was|wer|wen|wem|welche\w*|ob|where|why|how|when|which|what|who)\b/i;

/** „Wie heißt du?“, „Wer bist du?“ – in allen Sprachen des Renningenieurs */
const NAME = new RegExp([
  String.raw`wie\s+(heißt|heisst|heiß|heiss)\s+(du|ihr)(?![a-zäöüß])`, String.raw`(wie\s+ist|was\s+ist|sag\w*\s+(mir\s+)?(mal\s+)?|kennst\s+du)\s*(dein|deinen)\s+name`, String.raw`wer\s+bist\s+du(?![a-zäöüß])`, String.raw`mit\s+wem\s+(spreche|rede|funke)\s+ich`,
  String.raw`what('?s|\s+is)\s+your\s+name`, String.raw`who\s+are\s+you(?!\s+\w+ing)`, String.raw`c[oó]mo\s+te\s+llamas`, String.raw`qui[eé]n\s+eres`, String.raw`comment\s+tu\s+t'?\s*appelles`, String.raw`(tu\s+es\s+qui|qui\s+es[- ]tu)`,
  String.raw`come\s+ti\s+chiami`, String.raw`chi\s+sei`, String.raw`como\s+(te\s+chamas|você\s+se\s+chama)`, String.raw`quem\s+(és|é\s+você)`, String.raw`hoe\s+heet\s+je`, String.raw`wie\s+ben\s+(je|jij)`,
  String.raw`jak\s+(masz\s+na\s+imię|się\s+nazywasz)`, String.raw`kim\s+jesteś`, String.raw`как\s+тебя\s+зовут`, String.raw`(ты|кто)\s+(кто|ты)(?=\s*\??$)`, String.raw`як\s+тебе\s+(звати|звуть)`, String.raw`хто\s+ти(?=\s*\??$)`,
  String.raw`vad\s+heter\s+du`, String.raw`vem\s+är\s+du`, String.raw`hvad\s+hedder\s+du`, String.raw`hvem\s+er\s+du`, String.raw`mikä\s+sinun\s+nimesi\s+on`, String.raw`mikä\s+on\s+nimesi`, String.raw`kuka\s+(sinä\s+)?olet`,
  String.raw`jak\s+se\s+jmenuješ`, String.raw`kdo\s+jsi`, String.raw`ako\s+sa\s+voláš`, String.raw`kto\s+si(?=\s*\??$)`, String.raw`kako\s+(ti\s+je\s+ime|se\s+zoveš)`, String.raw`(kdo|tko)\s+si(?=\s*\??$)`,
  String.raw`hogy\s+hívnak`, String.raw`ki\s+vagy`, String.raw`cum\s+te\s+cheamă`, String.raw`cine\s+ești`, String.raw`как\s+се\s+казваш`, String.raw`кой\s+си(?=\s*\??$)`, String.raw`πώς\s+σε\s+λένε`, String.raw`ποιος\s+είσαι`,
  String.raw`mis\s+(su|sinu)\s+nimi\s+on`, String.raw`kes\s+(sa|sina)\s+oled`, String.raw`kā\s+(tevi|tev)\s+sauc`, String.raw`kas\s+tu\s+esi`, String.raw`koks\s+tavo\s+vardas`, String.raw`kas\s+tu(?=\s*\??$)`, String.raw`x'?jismek`, String.raw`min\s+int(?=\s*\??$)`,
  String.raw`(adın\s+ne|ismin\s+ne)`, String.raw`kimsin`, String.raw`你叫什么`, String.raw`你是谁`, String.raw`(名前は|お名前|あなたは誰|誰ですか)`,
].join("|"), "iu");
export const istNamensfrage = (t: string) => NAME.test(t) && t.split(/\s+/).length <= 9;

const DANKE = /^(ja\s+|ok(ay)?[,\s]+|super[,\s]+|alles\s+klar[,\s]+|gut[,\s]+)*(vielen\s+dank|danke(\s*(dir|schön|sehr))?|dankeschön|merci|top[,\s]+danke|thanks?(\s+(you|mate|a\s+lot))?|cheers)[.!\s]*$/i;
const VERSTANDEN = /^(ok(ay)?|alles\s+klar|verstanden|geht\s+klar|passt|copy(\s+that)?|roger|jo|gut|super|understood|got\s+it|all\s+right)[.!\s]*$/i;

/** „Briefing“, „Was steht heute an?“, „Infos zum Rennen“ */
const BRIEFING = /\bbriefing\b|briefe?\s+mich|was\s+(steht\s+(heute\s+|jetzt\s+)?an|erwartet\s+(mich|uns))|(infos?|eckdaten|überblick|übersicht)\s+(zum|über\s+das|zur|über\s+die)\s+(rennen|session|sitzung|strecke)|\bbrief\s+me\b|race\s+(overview|info)|what('?s|\s+is)\s+(the\s+plan|ahead)\s+(for\s+)?today/i;

/** „Stopp“, „Sei leise“ → still; „Funk an“ → wieder melden. Fund 22.12.: „Halt mich auf dem Laufenden“ schaltete den
 *  Funk still, weil nur das erste Wort zählte – einzelne Wörter gelten jetzt nur noch allein. */
export function ruheBefehl(frage: string): "still" | "an" | null {
  const t = frage.toLowerCase().replace(/[,!.?]+/g, " ").replace(/\s+/g, " ").trim();
  if (/(funk\s+(wieder\s+)?an\b|du\s+(darfst|kannst)\s+wieder|melde?\s+dich\s+wieder|sprich\s+wieder|wieder\s+reden|radio\s+on|you\s+can\s+talk\s+again)/.test(t)) return "an";
  const rest = t.replace(/^(bitte|jetzt|mal|kim)\s+/, "").replace(/\s+(bitte|jetzt|mal|please|now)$/, "");
  if (/^(stopp?|halt|ruhe|still|leise|klappe|pst+|quiet|silence|shut\s+up|be\s+quiet|stop\s+talking|funkstille|radio\s+silence)$/.test(rest)) return "still";
  if (/^(sei|bitte\s+sei)\s+(bitte\s+)?(jetzt\s+)?(mal\s+)?(ruhig|leise|still)$/.test(rest) || /^sei\s+(bitte\s+)?(mal\s+)?(ruhig|leise|still)\b/.test(t)) return "still";
  if (/^(halt|halte)\s+(bitte\s+)?(mal\s+)?(die\s+klappe|den\s+mund|deinen\s+mund)/.test(t) || /(nicht\s+mehr\s+(reden|sprechen|funken)|hör\s+auf\s+zu\s+(reden|funken|sprechen))/.test(t)) return "still";
  return null;
}

/** Aussage über das Auto („Die Reifen haben keinen Grip“, „Ich glaube, der Sprit reicht nicht“) – kein Box-Auftrag */
const AUSSAGE = /^\s*(ich\s+(glaube|denke|finde|habe?|hatte|fühle?|spüre?|merke?|bin|war)|(mein\w*|der|die|das|dein\w*)\s+(\p{L}+\s+){0,3}(ist|sind|hat|haben|war|waren|fühl\w*|rutsch\w*|zieht|reicht|geht|gehen|wird|werden|bau\w*)|es\s+|das\s+(ist|war|fühlt)|er\s+|i\s+(think|feel|have|had)|(my|the)\s+(\w+\s+){0,3}(is|are|has|have|feels?|was|were)\b)/iu;

/** Welche Stelle der App (oder die KI) ist zuständig? */
export function zuordnen(roh: string, name = ""): Zuordnung {
  const text = glaetten(roh, name);
  const w = (weg: Weg, besserKi = false): Zuordnung => ({ weg, besserKi, text });
  if (istFunkCheck(roh, name)) return w("funkcheck");
  if (istNamensfrage(text)) return w("name");
  if (DANKE.test(text)) return w("danke");
  if (VERSTANDEN.test(text)) return w("verstanden");
  const ruhe = ruheBefehl(text);
  if (ruhe) return w("ruhe");

  const erklaeren = istErklaerfrage(text);
  const mehrteilig = istMehrteilig(text);
  const frage = FRAGEWORT.test(text);
  if (BRIEFING.test(text) && !erklaeren) return w("briefing");

  // Befehle: nie, wenn jemand etwas fragt oder erklärt haben will
  if (!erklaeren && !frage) {
    if (coachBefehl(text)) return w("coach");
    if (ansageModusBefehl(text)) return w("modus");
    if (mitfahrBefehl(text)) return w("mitfahren");
  } else if (!erklaeren && /piep|beep/i.test(text) && AUS_WORT.test(text) && mitfahrBefehl(text) === "aus") {
    return w("mitfahren"); // „Wie mache ich den Piepton aus?“ – einfach ausschalten
  }

  // Faktenfragen und Box
  const ki = erklaeren || mehrteilig;
  // „Warum ist die Runde ungültig?“ – die App hat jede Stelle samt Ursache gemessen
  if (vorfallFrage(text)) return w("vorfall", mehrteilig);
  // „Was soll ich am Setup ändern?“ – die App hat gemessen, was klar am Auto liegt
  if (setupFrage(text)) return w("setuprat", mehrteilig);
  if (iratingFrage(text)) return w("irating", ki);
  if (!erklaeren && detailFrage(text)) return w("detail", ki);
  if (!erklaeren && schnellsteFrage(text)) return w("schnellste", ki);
  if (istStrategieFrage(text)) return w("strategie", ki);
  if (!erklaeren && autoFrage(text)) return w("auto", ki);
  if (!erklaeren && setupAntwort(text, false)) return w("setup");
  if (boxFrage(text)) return w("boxfrage", ki);
  if (!erklaeren && !frage && !AUSSAGE.test(text) && boxWunschLesen(text)) return w("box");
  if (wetterFrage(text)) return w("wetter", ki);
  return w("ki", true);
}
