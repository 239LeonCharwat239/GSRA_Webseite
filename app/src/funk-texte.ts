// Feste Funksprüche rund um Mitfahren, Coaching, Funkstille und Zielflagge (Deutsch und Englisch). Sie stehen hier und
// nicht in main.ts, damit die Stimmen-Werkstatt sie aufnehmen kann: aufnahme-liste.ts ruft genau diese Vorlagen auf.
// Sätze mit Werten sind so gebaut, dass der Wert zwischen zwei natürlichen Sprechpausen steht – dann besteht der ganze
// Funkspruch aus Aufnahmen (Fund 24.12.: Beim Fahren sprach fast nur das kleine Modell, deshalb klang es anders als in
// der Stimmen-Werkstatt).
import { waehle } from "./abwechslung.ts";
import type { AnsageModus } from "./mitfahren.ts";

// ---------------------------------------------------------------- „Fahr eine Runde mit mir“
/** Zusatz zur Startmeldung: was außer dem Piepton kommt */
export function modusZusatz(modus: AnsageModus, en: boolean): string {
  if (modus === "alle") return en ? "Before every corner I'll tell you where to brake." : "Vor jeder Kurve sage ich dir vorher, wo du bremst.";
  if (modus === "wichtig") return en ? "From the next lap I'll also tell you where you were off, in metres." : "Ab der nächsten Runde sage ich dir vorher, wo du daneben lagst, in Metern.";
  return "";
}
export function modusGewechselt(modus: AnsageModus, en: boolean): string {
  if (modus === "aus") return en ? "Okay – just the beep at the braking points, no call-outs." : "Alles klar – nur noch der Piepton an den Bremspunkten, ohne Ansagen.";
  if (modus === "alle") return en ? "Okay – before every corner I'll tell you where to brake, and beep right there." : "Alles klar – vor jeder Kurve sage ich dir, wo du bremst, und piepe genau dort.";
  return en ? "Okay – I'll only call the corners where you were off last lap, in metres." : "Alles klar – ich sage nur da etwas, wo du in der letzten Runde daneben lagst, in Metern.";
}
/** quelle: „deiner Bestzeit 1:43,412“; anzahl der Bremspunkte steht auf dem Bildschirm (im Deutschen nicht im Satz) */
export function mitfahrStart(o: { quelle: string; anzahl: number; mitten: boolean; modus: AnsageModus }, en: boolean): string {
  return [
    en ? `Got it – I'll beep at ${o.anzahl} braking points from ${o.quelle}, every lap until you say "beep off".`
      : `Alles klar – ich piepe an den Bremspunkten aus ${o.quelle}, jede Runde, bis du „Piepton aus“ sagst.`,
    o.mitten ? (en ? "This lap from the next braking point." : "In dieser Runde ab dem nächsten Bremspunkt.") : "",
    modusZusatz(o.modus, en),
  ].filter(Boolean).join(" ");
}
export const mitfahrNaechste = (quelle: string, anzahl: number, en: boolean): string => (en
  ? `Got it – from the next lap I'll beep at ${anzahl} braking points from ${quelle}. Say "beep off" to stop.`
  : `Alles klar – ab der nächsten Runde piepe ich an den Bremspunkten aus ${quelle}. Sag „Piepton aus“, wenn ich aufhören soll.`);
export const mitfahrWartet = (en: boolean): string => (en
  ? "Will do – as soon as you've done a clean lap, I'll beep at its braking points. No need to ask again."
  : "Mach ich – sobald du eine saubere Runde hast, piepe ich dir an ihren Bremspunkten. Du musst nicht nochmal fragen.");
export const mitfahrJetzt = (quelle: string, anzahl: number, en: boolean): string => (en
  ? `Clean lap in the bag – from now on I'll beep at ${anzahl} braking points from ${quelle}.`
  : `Saubere Runde im Kasten – ab jetzt piepe ich an den Bremspunkten aus ${quelle}.`);
export const mitfahrNeueVorlage = (nass: boolean, en: boolean): string => (en
  ? `${nass ? "Your quickest in these conditions" : "New best lap"} – I'm using its braking points from now on.`
  : `${nass ? "Deine schnellste bei dieser Nässe" : "Neue Bestzeit"} – ab jetzt piepe ich an ihren Bremspunkten.`);
export const mitfahrWechsel = (quelle: string, en: boolean): string => (en ? `The beep now follows ${quelle}.` : `Der Piepton kommt jetzt aus ${quelle}.`);
export const mitfahrPause = (en: boolean): string => (en
  ? "The beep pauses until you've done a clean lap in these conditions."
  : "Der Piepton macht Pause, bis du bei dieser Nässe eine saubere Runde hast.");
/** Woher die Bremspunkte kommen, ohne die Zeit (Nässe wie in naesse.ts) */
export function mitfahrQuellen(art: "referenz" | "trocken" | "feucht" | "nass", en: boolean): string {
  if (art === "referenz") return en ? "the GSRA reference lap" : "der GSRA-Referenzrunde";
  if (art === "trocken") return en ? "your best lap" : "deiner Bestzeit";
  return en ? `your best ${art === "nass" ? "wet" : "damp"} lap` : `deiner schnellsten Runde bei ${art === "nass" ? "Nässe" : "feuchter Strecke"}`;
}

// ---------------------------------------------------------------- Live-Coaching
export const COACH_AUS = { de: "Alles klar, kein Coaching mehr.", en: "Okay, coaching off." };
export const COACH_ABO = {
  de: "Live-Coaching gibt es im Pole-Abo – unter „Mitgliedschaft“ kannst du es dir ansehen.",
  en: "Live coaching is part of the Pole membership – you'll find it under Membership.",
};
/** Es fehlen noch Runden zum Vergleichen */
export const coachWartet = (fehlen: number, en: boolean): string => (en
  ? `Will do – ${fehlen === 1 ? "after your next clean lap" : "once you have two clean laps"} I'll tell you before the corners where the time is.`
  : `Mach ich – ${fehlen === 1 ? "nach deiner nächsten sauberen Runde" : "sobald du zwei saubere Runden hast,"} sage ich dir vor den Kurven, wo die Zeit liegt.`);
export const coachNahDran = (gegenEn: string, en: boolean): string => (en
  ? `Will do – right now you're close to ${gegenEn} everywhere. As soon as time is lost somewhere, I'll tell you before that corner.`
  : "Mach ich. Gerade bist du überall nah dran. Sobald irgendwo Zeit liegt, sage ich es dir vor der Kurve.");
/** gegen: „deine Bestzeit 1:43,412“ */
export const coachStart = (gegen: string, kurven: number, en: boolean): string => (en
  ? `Got it – I'm coaching you against ${gegen}: before ${kurven === 1 ? "one corner" : `${kurven} corners`} I'll tell you what to change, and after the lap whether it worked. Say "coaching off" to stop.`
  : `Alles klar – ich coache dich gegen ${gegen}. Vor den Kurven sage ich dir kurz, was du ändern kannst, und nach der Runde, ob es geholfen hat. Sag „Coaching aus“, wenn ich aufhören soll.`);
export const coachArchivDa = (gegen: string, en: boolean): string => (en
  ? `Found your saved laps here – coaching starts right away against ${gegen}.`
  : `Deine gespeicherten Runden von hier sind da – das Coaching läuft ab sofort gegen ${gegen}.`);

// ---------------------------------------------------------------- „Sei leise“ und „Funk an“
export const funkStille = (en: boolean): string => (en
  ? waehle("still-en", ["Copy, radio silence. I'll only answer when you ask. Say \"radio on\" to bring me back.", "Understood – I'm quiet until you say \"radio on\"."])
  : waehle("still-de", ["Verstanden, Funkstille. Ich antworte nur noch, wenn du mich fragst. Sag „Funk an“, wenn ich mich wieder melden soll.", "Alles klar, ich bin ganz still – bis du „Funk an“ sagst."]));
export const funkWiederAn = (en: boolean): string => (en
  ? "I'm back on the radio."
  : waehle("funk-an-de", ["Alles klar, ich melde mich wieder jede Runde.", "Bin wieder da – ab jetzt melde ich mich wieder."]));

// ---------------------------------------------------------------- Zielflagge
export type Ziel = {
  start: number | null;
  ende: number;
  /** vor dem Ziel stehen geblieben – dann nicht „sauber nach Hause gefahren“ (Fund 29.11., Oschersleben) */
  liegengeblieben?: "ohne Sprit" | "ja" | null;
  /** fertiger Satz zum iRating oder leer */
  irating?: string;
};
/** „5 Plätze gutgemacht“ – gesprochen „fünf Plätze“, bei einem Platz richtig gebeugt */
const plaetze = (n: number) => (n === 1 ? "einen Platz gutgemacht" : `${n} Plätze gutgemacht`);
/** Satz bei der Zielflagge; mehrere Fassungen je Fall (abwechslung.ts) – klingt nicht jedes Mal gleich */
export function zielText(z: Ziel, en: boolean): string {
  const { ende, start } = z, diff = start != null ? start - ende : 0, ir = z.irating ? ` ${z.irating}` : "";
  if (z.liegengeblieben) {
    const leer = z.liegengeblieben === "ohne Sprit";
    return en
      ? `The race is over – ${leer ? "you ran out of fuel just before the line" : "you stopped before the line"}, P${ende}.${ir}${leer ? " We'll look at the fuel plan in the debrief." : ""}`
      : `Das Rennen ist vorbei – ${leer ? "der Sprit war kurz vor dem Ziel leer" : "du bist vor dem Ziel stehen geblieben"}, Platz ${ende}.${ir}${leer ? " Den Sprit-Plan schauen wir uns in der Nachbesprechung an." : ""}`;
  }
  const fall = diff > 0 ? "vor" : diff < 0 ? "zurueck" : "gehalten";
  if (en) {
    const kern = waehle(`ziel-en-${fall}`, {
      vor: [`Chequered flag! Great race – from P${start} up to P${ende}.`, `That's the flag! P${ende}, you gained ${diff} ${diff === 1 ? "place" : "places"} – brilliant.`, `Flag's out – P${ende}! Fought your way up from P${start}, well done.`],
      zurueck: [`Chequered flag! P${ende} – not everything went right today, that's what the debrief is for.`, `That's the flag, P${ende}. Tough one – we'll look at it together.`, `Flag's out. P${ende} – we lost a few places, but we'll learn from it.`],
      gehalten: [`Chequered flag! P${ende}, position held – clean drive home.`, `That's the flag – P${ende}, held it all the way. Solid.`, `Flag's out, P${ende}. Kept it clean and kept your spot.`],
    }[fall]);
    return `${kern}${ir} ${waehle("ziel-en-schluss", ["Debrief is coming up.", "Let's talk it through in a moment.", "Debrief in a minute."])}`;
  }
  const kern = waehle(`ziel-de-${fall}`, {
    vor: [`Zielflagge! Platz ${ende}, ${plaetze(diff)}. Starkes Rennen.`, `Das ist die Flagge! Platz ${ende}, ${plaetze(diff)}. Richtig stark.`, `Zielflagge! Platz ${ende}, ${plaetze(diff)}. Nach vorne gekämpft, klasse gemacht.`],
    zurueck: [`Zielflagge! Platz ${ende}, heute lief nicht alles rund. Genau dafür gibt es die Nachbesprechung.`, `Das ist die Flagge! Platz ${ende}, war ein zähes Rennen. Wir schauen es uns gleich zusammen an.`, `Zielflagge! Platz ${ende}, ein paar Plätze verloren. Aber daraus lernen wir.`],
    gehalten: [`Zielflagge! Platz ${ende}, sauber nach Hause gefahren.`, `Das ist die Flagge! Platz ${ende}, die ganze Zeit gehalten. Solide.`, `Zielflagge! Platz ${ende}, sauber gefahren und den Platz verteidigt.`],
  }[fall]);
  return `${kern}${ir} ${waehle("ziel-de-schluss", ["Gleich kommt die Nachbesprechung.", "Gleich sprechen wir drüber.", "Nachbesprechung kommt gleich."])}`;
}
