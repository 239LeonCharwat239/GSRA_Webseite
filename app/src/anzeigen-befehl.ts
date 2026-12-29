// Anzeigen per Stimme ein- und ausblenden (Wunsch 29.12.): „Karte ausblenden“, „Zeig mir die Rangliste“, „Anzeigen aus“, „Mach das Delta
// größer“, „Anzeigen verschieben“. Deutsch und Englisch, geprüft VOR der KI (chat.ts „befehl“). Lieber einmal nicht verstanden als eine
// normale Frage verschluckt: Wörter, die auch in Fragen vorkommen („Reicht der Sprit aus?“, „Wetter“), zählen nur zusammen mit „Anzeige“
// oder „einblenden/ausblenden“.
import type { AnzeigeArt } from "./anzeigen-wahl.ts";

export type AnzeigenBefehl = { art: AnzeigeArt | "alle" | "logo"; was: "an" | "aus" | "groesser" | "kleiner" | "verschieben" | "fertig" | "mitte" };

/** [Anzeige, Wort, eindeutig?] – das erste passende Wort gewinnt, deshalb Genaues zuerst */
const WORTE: ReadonlyArray<readonly [AnzeigeArt | "logo", RegExp, boolean]> = [
  ["schalten", /schalt-?\s?(lichter|leuchten|anzeige|blitz)|shift\s?-?lights?/, true],
  ["lenkrad", /lenkrad(anzeige)?|steering\s?wheel|wheel\s+(overlay|display)/, true],
  ["pedale", /pedal(e|en|anzeige)?s?\b|input\s?(overlay|telemetry|display)|\binputs\b/, true],
  ["rangliste", /rangliste|positionstabelle|standings|leaderboard/, true],
  ["karte", /strecken-?\s?karte|\b(mini)?(karte|map)\b|track\s?map/, true],
  ["zeiten", /(letzten?\s+runden|rundenzeiten?)|lap\s?times?/, false],
  ["neben", /auto\s+neben\s+mir|seiten-?\s?anzeige|\bradar\b|blind\s?spot/, true],
  ["bremse", /brems(punkt(e)?|ampel|anzeige)|brak(e|ing)\s?(point|marker)s?/, false],
  ["kraefte", /g-?\s?kr(ä|ae)fte|kr(ä|ae)fte|g-?\s?forces?|g-?\s?meter/, false],
  ["funk", /funk\s?(text|zum\s+mitlesen|anzeige)|untertitel|subtitles|radio\s+text/, true],
  ["delta", /\bdelta(anzeige)?\b/, true],
  ["sprit", /sprit(anzeige)?|tank(anzeige)|box-?en?-?\s?fenster|fuel/, false],
  ["wetter", /wetter(anzeige)?|weather/, false],
  ["rennen", /renn-?\s?(anzeige|infos?)|session\s+info/, false],
  ["abstand", /autos\s+um\s+mich|abst(ä|ae)nde|abstands-?\s?(anzeige|tabelle)|\brelatives?\b|umfeld/, false],
  ["logo", /\blogo\b|wasserzeichen|watermark/, true],
];
const ALLE = /\b(alle\s+|die\s+|meine\s+|the\s+|all\s+|my\s+)?(anzeigen|overlays?|einblendungen|displays)\b/;
const FRAGE = /^(wie|was|wer|wo|wann|warum|wieso|weshalb|welche[rsnm]?|reicht|habe?|bin|ist|sind|wird|how|what|who|where|when|why|which|is|are|does|do)\b/;

/** `schiebt`: Es wird gerade verschoben – dann genügt ein einfaches „Fertig“ oder „Passt“ */
export function anzeigenBefehl(roh: string, schiebt = false): AnzeigenBefehl | null {
  const t = roh.toLowerCase().replace(/[.!?,;:„“"']/g, " ").replace(/\s+/g, " ").trim();
  if (!t || t.length > 90 || FRAGE.test(t)) return null;
  const alle = ALLE.test(t), blenden = /blend|\bhide\b|\bshow\b|einschalt|ausschalt|turn (on|off)/.test(t), anzeige = /anzeige|overlay|display/.test(t);
  if (schiebt && /^(ja\s+)?(so\s+)?(ich\s+bin\s+|das\s+|es\s+)?(fertig|passt|passt\s+so|gut\s+so|done|that\s+s\s+(it|good)|finished|i\s+m\s+done)(\s+so)?$/.test(t)) return { art: "alle", was: "fertig" };
  // Brille: Fläche vor sich hinlegen
  if (/\b(vor\s+(mich|mir)|in\s+die\s+mitte|mittig|zentrier\w*|neu\s+ausricht\w*|ausrichten|cent(er|re)|recent(er|re)|in\s+front\s+of\s+me)\b/.test(t) && (alle || anzeige || /\bbrille\b|\bheadset\b|\bvr\b/.test(t))) return { art: "alle", was: "mitte" };
  if (/verschieb|anordn|bewegen|umstellen|\b(move|arrange|rearrange)\b/.test(t) && (alle || anzeige)) return { art: "alle", was: /fertig|nicht\s+mehr|beenden|\bdone\b|stop/.test(t) ? "fertig" : "verschieben" };
  if (/^(anzeigen?\s+)?(ich\s+bin\s+)?fertig(\s+(mit\s+(dem\s+)?(verschieben|anordnen)|mit\s+den\s+anzeigen))$|^(anzeigen|overlays)\s+(fertig|done)$|^done\s+(moving|arranging)/.test(t)) return { art: "alle", was: "fertig" };
  const treffer = WORTE.find(([, w, klar]) => w.test(t) && (klar || blenden || anzeige));
  const groesser = /gr(ö|oe)(ß|ss)er|\b(bigger|larger)\b/.test(t), kleiner = /kleiner|\bsmaller\b/.test(t);
  if (treffer && treffer[0] !== "logo" && (groesser || kleiner)) return { art: treffer[0], was: groesser ? "groesser" : "kleiner" };
  // „aus“ zuerst: „Schalte die Karte aus“ enthält auch „schalte“, „blende … aus“ auch „ein“ in anderen Wörtern
  const aus = /ausblend|ausschalt|\b(blende?|schalte?|mach|nimm)\b.*\b(aus|weg|raus)\b|\b(aus|weg)\b$|versteck|wegmachen|\bhide\b|\b(turn|switch)\s.*\boff\b|\boff\b$|\bremove\b/.test(t);
  const an = !aus && /einblend|einschalt|anschalt|\b(blende?|schalte?|mach|hol)\b.*\b(ein|an|rein|wieder)\b|\bzeige?\b|\b(an|ein|wieder da)\b$|\bshow\b|\b(turn|switch)\s.*\bon\b|\bon\b$/.test(t);
  if (!aus && !an) return null;
  if (treffer) return { art: treffer[0], was: aus ? "aus" : "an" };
  return alle || /^(blende|mach)\s+alles\s+(aus|weg|ein|wieder an)$/.test(t) ? { art: "alle", was: aus ? "aus" : "an" } : null;
}
