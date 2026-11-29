// Funk-Check ohne KI (Wunsch 29.11.): „Hörst du mich?“, „Bist du da?“, „Kannst du mich verstehen?“ beantwortet der
// Renningenieur sofort selbst – kostet nichts und kommt ohne Wartezeit. Nur, wenn die Frage NUR der Funk-Check ist;
// steckt noch eine echte Frage darin („Hörst du mich? Wie viel Sprit hab ich?“), geht sie den normalen Weg.
import { waehle } from "./abwechslung.ts";

const CHECK = [
  String.raw`(h(ö|oe)rst|verstehst)\s+du\s+mich`,
  String.raw`(h(ö|oe)rt|versteht)\s+(ihr|man)\s+mich`,
  String.raw`kannst\s+du\s+mich\s+(gut\s+|noch\s+|jetzt\s+)?(h(ö|oe)ren|verstehen)`,
  String.raw`bist\s+du\s+(noch\s+|jetzt\s+)?(da|dran|online|wach|bereit|am\s+funk|auf\s+empfang)`,
  String.raw`ist\s+(da\s+)?(jemand|wer)\s+(da|am\s+funk)`,
  String.raw`(funk|radio|comms?)\s*-?\s*(check|probe|test)`,
  String.raw`test\s*,?\s*test`,
  String.raw`eins\s*,?\s*zwei(\s*,?\s*drei)?`,
  String.raw`can\s+you\s+(hear|understand)\s+me`,
  String.raw`do\s+you\s+(hear|read|copy)(\s+me)?`,
  String.raw`are\s+you\s+(still\s+)?(there|with\s+me|online|ready|here)`,
  String.raw`how\s+do\s+you\s+read(\s+me)?`,
].join("|");
const CHECK_TEST = new RegExp(CHECK, "i");
const CHECK_ALLE = new RegExp(CHECK, "gi");
// Füllwörter, die neben dem Funk-Check stehen dürfen
const FUELL = /\b(hallo|hey|hi|hey du|ja|jo|na|okay|ok|also|mal|noch|eigentlich|kurz|bitte|jetzt|gut|renningenieur|ingenieur|funk|test|hello|yeah|yes|so|radio|engineer|mate|buddy|over)\b/gi;

/** Ist die Eingabe nur ein Funk-Check? name = Name des Renningenieurs (darf davorstehen) */
export function istFunkCheck(frage: string, name = ""): boolean {
  if (!CHECK_TEST.test(frage)) return false;
  let rest = frage.replace(CHECK_ALLE, " ").replace(FUELL, " ");
  const n = name.trim();
  if (n) rest = rest.split(/\s+/).filter((w) => w.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase() !== n.toLowerCase()).join(" ");
  const woerter = rest.replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(/\s+/).filter(Boolean);
  return woerter.length <= 1;
}

/** Antwort auf den Funk-Check – null in anderen Sprachen (dann antwortet die KI in der richtigen Sprache) */
export function funkCheckAntwort(sprache: string): string | null {
  if (sprache === "de") {
    return waehle("funkcheck-de", ["Laut und deutlich – ich bin da.", "Ja, ich hör dich gut. Was brauchst du?", "Klar und deutlich, ich bin bei dir.",
      "Funk steht – ich versteh dich einwandfrei.", "Ich hör dich. Alles gut, leg los."]);
  }
  if (sprache === "en") {
    return waehle("funkcheck-en", ["Loud and clear – I'm here.", "Yes, I hear you fine. What do you need?", "Reading you loud and clear.",
      "Radio's good, I've got you.", "I can hear you – go ahead."]);
  }
  return null;
}
