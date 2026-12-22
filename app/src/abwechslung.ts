// Mehr Abwechslung in festen Sätzen (Wunsch 29.11.: „damit man denkt, dass dort ein richtiger Mensch sitzt“): Feste
// Ansagen ohne KI haben mehrere Fassungen; gewählt wird zufällig, aber nie zweimal hintereinander dieselbe. Kostet nichts
// und kommt sofort. Deutsch und Englisch; andere Sprachen behalten ihren einen Satz.

const zuletzt = new Map<string, number>();

/** Eine Fassung wählen – nie dieselbe wie beim letzten Mal unter diesem Schlüssel */
export function waehle<T>(schluessel: string, liste: readonly T[], zufall: () => number = Math.random): T {
  if (liste.length <= 1) return liste[0];
  let i = Math.min(liste.length - 1, Math.floor(zufall() * liste.length));
  if (i === zuletzt.get(schluessel)) i = (i + 1) % liste.length;
  zuletzt.set(schluessel, i);
  return liste[i];
}

/** Nach einem Einschlag: sorgend, mal kurz, mal mit Frage nach Verletzung oder Motor */
export const CRASH_VARIANTEN: Record<"de" | "en", string[]> = {
  de: [
    "Alles okay bei dir? Das war ein harter Einschlag. Wenn das Auto zieht oder sich komisch anfühlt, komm an die Box.",
    "Puh, das hat gekracht. Geht's dir gut? Sag Bescheid, wenn am Auto was nicht stimmt.",
    "Bist du okay? Hast du dich verletzt? Wenn ja: anhalten und durchatmen. Sonst schau, ob das Auto noch geradeaus läuft.",
    "Das war heftig. Läuft der Motor noch? Wenn ja, vorsichtig weiter und auf Vibrationen achten.",
    "Autsch. Alles gut bei dir? Ich schau mir gleich an, was das Auto sagt, und melde mich mit dem Schaden.",
  ],
  en: [
    "You okay? That was a big hit. If the car pulls or feels wrong, bring it into the pits.",
    "Ouch, that was a big one. Are you alright? Tell me if anything feels off with the car.",
    "Are you okay? Are you hurt? If so, stop and breathe. Otherwise check the car still runs straight.",
    "That was heavy. Engine still running? If so, carry on carefully and watch for vibrations.",
    "Big hit. All good? I'll check the car and come back to you with the damage.",
  ],
};

/** Feste Satzanfänge, die abgewechselt werden (der Rest des Satzes bleibt) */
const ANFAENGE: Array<[string, string[]]> = [
  ["Schaden-Check:", ["Schaden-Check:", "Ich hab mir das Auto angeschaut:", "Kurzes Update zum Auto:"]],
  ["Damage check:", ["Damage check:", "I've had a look at the car:", "Quick car update:"]],
  ["Box ist eingestellt:", ["Box ist eingestellt:", "Alles klar, die Box steht:", "Verstanden – für den Stopp eingestellt:"]],
  ["Box is set:", ["Box is set:", "Copy, the box is ready:", "Got it – set for the stop:"]],
  ["Strategie:", ["Strategie:", "Zur Strategie:", "Mein Plan für dich:"]],
  ["Strategy:", ["Strategy:", "On strategy:", "Here's the plan:"]],
  ["Neu vor dir:", ["Neu vor dir:", "Neuer Vordermann:", "Jetzt vor dir:"]],
  ["Neu hinter dir:", ["Neu hinter dir:", "Neuer Hintermann:", "Jetzt hinter dir:"]],
  ["New car ahead:", ["New car ahead:", "New car in front:", "Now ahead of you:"]],
  ["New car behind:", ["New car behind:", "New car on your tail:", "Now behind you:"]],
];

/** Ganze feste Sätze, die abgewechselt werden */
const SAETZE: Array<[string, string[]]> = [
  ["Diese Runde musst du rein, sonst reicht der Sprit nicht.", [
    "Diese Runde musst du rein, sonst reicht der Sprit nicht.",
    "Box, Box – diese Runde rein, der Sprit wird knapp.",
    "Komm diese Runde an die Box, der Sprit reicht sonst nicht.",
  ]],
  ["Box this lap – otherwise the fuel won't last.", [
    "Box this lap – otherwise the fuel won't last.",
    "Box, box – this lap, fuel is getting tight.",
    "Pit this lap, otherwise we run out of fuel.",
  ]],
  ["Alles klar, kein Piepen mehr.", ["Alles klar, kein Piepen mehr.", "Okay, Piepton ist aus.", "Verstanden – ich piepe nicht mehr."]],
  ["Okay, no more beeps.", ["Okay, no more beeps.", "Copy, beeps off.", "Got it – no more beeping."]],
];

/** Fester Satz → eine der Fassungen (unbekannte Sätze und KI-Antworten bleiben unverändert) */
export function variieren(text: string, zufall: () => number = Math.random): string {
  for (const [satz, liste] of SAETZE) if (text === satz) return waehle(satz, liste, zufall);
  for (const [anfang, liste] of ANFAENGE) {
    if (text.startsWith(anfang)) return `${waehle(anfang, liste, zufall)}${text.slice(anfang.length)}`;
  }
  return text;
}
