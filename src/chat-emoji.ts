// Emoji-Vorschläge beim Tippen von „:wort“ im Messenger. Die häufigsten stehen hier und sind sofort da; weitere kommen aus der
// Liste der Emoji-Auswahl neben dem Eingabefeld (sie liegt nach dem ersten Mal auf dem Gerät). Lädt erst beim ersten „:wort“.

const HAEUFIG: [string, string, string][] = [
  ["👍", "Daumen hoch", "gut ok ja super like"], ["👎", "Daumen runter", "schlecht nein"], ["❤️", "Herz", "liebe rot"], ["😂", "Freudentränen", "lachen lustig haha lol"], ["🤣", "Schlapplachen", "lachen boden"],
  ["😅", "Schweiß", "lachen puh knapp"], ["😊", "Lächeln", "freundlich froh"], ["😎", "Sonnenbrille", "cool lässig"], ["😉", "Zwinkern", ""], ["😍", "Verliebt", "herz augen"], ["😮", "Staunen", "wow oh"], ["😢", "Traurig", "weinen träne"], ["😭", "Heulen", "weinen traurig"],
  ["😡", "Wütend", "sauer böse"], ["🤔", "Nachdenken", "hm überlegen"], ["🙄", "Augenrollen", ""], ["😴", "Schlafen", "müde nacht"], ["🥳", "Feiern", "party geburtstag"], ["🤯", "Kopf explodiert", "krass wahnsinn"], ["😬", "Zähne", "ups unangenehm"], ["🫡", "Salutieren", "jawohl verstanden"],
  ["🙏", "Bitte und Danke", "danke beten hoffen"], ["👏", "Klatschen", "applaus bravo"], ["💪", "Stark", "muskel kraft"], ["🤝", "Handschlag", "deal abgemacht"], ["👋", "Winken", "hallo tschüss hi"], ["✌️", "Frieden", "peace sieg"], ["🤞", "Daumen drücken", "glück hoffen"], ["👀", "Augen", "schauen gucken"],
  ["🏁", "Zielflagge", "rennen ende flagge karo"], ["🏎️", "Rennwagen", "auto formel rennen"], ["🚗", "Auto", "wagen fahren"], ["🏆", "Pokal", "sieg gewonnen"], ["🥇", "Gold", "erster sieg medaille"], ["🥈", "Silber", "zweiter medaille"], ["🥉", "Bronze", "dritter medaille"], ["🍾", "Champagner", "feiern sieg sekt"],
  ["🔧", "Schraubenschlüssel", "werkzeug setup reparieren"], ["🛞", "Reifen", "rad gummi"], ["⛽", "Tanken", "sprit benzin box"], ["🚦", "Ampel", "start licht"], ["🚩", "Rote Flagge", "abbruch"], ["🟡", "Gelb", "gelbe flagge vorsicht"], ["🟢", "Grün", "grüne flagge frei los"], ["⏱️", "Stoppuhr", "zeit runde"],
  ["🌧️", "Regen", "nass wetter"], ["☀️", "Sonne", "wetter trocken"], ["💨", "Schnell", "wind rauch"], ["🔥", "Feuer", "heiß krass stark"], ["💥", "Knall", "unfall crash"], ["🚀", "Rakete", "schnell start"], ["🎮", "Controller", "spiel gaming"], ["🖥️", "Bildschirm", "monitor pc computer"],
  ["🎉", "Konfetti", "feiern glückwunsch party"], ["🎂", "Torte", "geburtstag kuchen"], ["🍺", "Bier", "prost trinken"], ["🍕", "Pizza", "essen"], ["☕", "Kaffee", "pause"], ["✅", "Haken", "erledigt fertig ja"], ["❌", "Kreuz", "nein falsch"], ["⚠️", "Achtung", "warnung vorsicht"], ["❓", "Fragezeichen", "frage"],
  ["❗", "Ausrufezeichen", "wichtig"], ["💡", "Idee", "lampe licht tipp"], ["📅", "Kalender", "termin datum"], ["⏰", "Wecker", "zeit uhr"], ["🎤", "Mikrofon", "sprechen"], ["🎧", "Kopfhörer", "musik headset"], ["🤷", "Schulterzucken", "keine ahnung egal"], ["🤦", "Facepalm", "oh nein"], ["💯", "Hundert", "perfekt genau"],
];
const klein = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss");

/** Höchstens sechs Treffer: erst Namen, die so anfangen, dann Stichwörter, dann die große Liste */
export async function emojiSuchen(wort: string): Promise<[string, string][]> {
  const w = klein(wort.replace(/_/g, " ")), gut: [string, string][] = [], auch: [string, string][] = [];
  for (const [z, name, mehr] of HAEUFIG) {
    if (klein(name).split(" ").some((t) => t.startsWith(w)) || klein(name).startsWith(w)) gut.push([z, name]);
    else if (klein(mehr).split(" ").some((t) => t.startsWith(w))) auch.push([z, name]);
  }
  const liste = [...gut, ...auch].slice(0, 6);
  if (liste.length >= 6 || wort.length < 3) return liste;
  try {
    const auswahl = document.querySelector("#emojiPickerWrapper emoji-picker") as any;
    const mehr = await Promise.race([auswahl?.database?.getEmojiBySearchQuery(wort) as Promise<any[]> | undefined, new Promise<any[]>((r) => setTimeout(() => r([]), 1500))]);
    for (const e of mehr ?? []) {
      if (liste.length >= 6) break;
      if (typeof e?.unicode === "string" && !liste.some(([z]) => z.replace(/\uFE0F/g, "") === e.unicode.replace(/\uFE0F/g, ""))) liste.push([e.unicode, String(e.annotation ?? "")]);
    }
  } catch { /* große Liste gerade nicht erreichbar: die häufigen reichen */ }
  return liste;
}
