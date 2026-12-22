// Wetterbericht (Wunsch 29.11.: „Er konnte mir keinen Bericht über das Wetter geben“): iRacing liefert Luft- und
// Streckentemperatur, Wind, Luftfeuchte, Himmel, Regen und die Nässe der Strecke laufend mit. Der Renningenieur
// antwortet darauf sofort selbst (ohne KI, kostenlos) – und rät ehrlich zu Regen- oder Trockenreifen. Eine Vorhersage
// gibt iRacing nicht heraus; das sagt er dann auch so.
import type { Probe } from "./typen.ts";

const HIMMEL = { de: ["klar", "leicht bewölkt", "stark bewölkt", "bedeckt"], en: ["clear", "partly cloudy", "mostly cloudy", "overcast"] };
// TrackWetness: 0 unbekannt, 1 trocken … 7 extrem nass
const NAESSE = {
  de: ["", "trocken", "fast trocken", "ganz leicht feucht", "leicht nass", "mäßig nass", "sehr nass", "extrem nass"],
  en: ["", "dry", "mostly dry", "very lightly wet", "lightly wet", "moderately wet", "very wet", "extremely wet"],
};
const RICHTUNG = { de: ["Norden", "Nordosten", "Osten", "Südosten", "Süden", "Südwesten", "Westen", "Nordwesten"], en: ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"] };

/** Anteil 0…1 oder Prozent → Prozent */
const prozent = (x: number | null | undefined) => (x == null || !Number.isFinite(x) ? null : x <= 1 ? x * 100 : x);

export type WetterFrage = "bericht" | "reifen";
const FRAGE_REIFEN = /soll\s+ich\s+(auf\s+)?(regen|slicks?|trocken|wets?|nass)|regenreifen\s*\??$|brauch\w*\s+ich\s+(regen|slicks?|wets?)|lohn\w*\s+sich\s+(regen|wets?)|(should|do)\s+i\s+(need\s+|go\s+(to|on)\s+|switch\s+to\s+|pit\s+for\s+|put\s+on\s+)?(wets|wet\s+(tyres|tires)|rain\s+(tyres|tires)|slicks)|time\s+for\s+(wets|slicks)/i;
const FRAGE_WETTER = /wetter|regnet|regnen|\bregen\b|niesel|schauer|gewitter|temperatur|wie\s+(warm|kalt|heiß|heiss|nass|feucht)(?![a-zäöüß])|\bwind(?!schatten)\w*|luftfeucht|bewölk|wolken|\bsonne|streckentemp|asphalt|ist\s+es\s+nass|wird\s+es\s+nass|nass\s+ist\s+die\s+strecke|trocknet|weather|\brain\w*|temperature|how\s+(hot|cold|warm|wet)|\bwindy\b|humid|cloud|sunny|track\s+temp|is\s+it\s+(wet|dry)|wet\s+is\s+the\s+track|forecast|vorhersage/i;
// keine Wetterfragen: Reifen-, Brems-, Motortemperatur, Windschatten
// „Wie heißt du?“ ist keine Wetterfrage (Fund 21.12.) – auch nicht, wenn die Spracherkennung „Wie heiß du“ versteht
const KEIN_WETTER = /wie\s+hei(ß|ss)t?\s+(du|ihr|er|sie|der|die|das)(?![a-zäöüß])|(wie\s+(warm|heiß|heiss|kalt)|how\s+(hot|warm|cold)).{0,24}(reifen|bremse|motor|\böl\b|wasser|tyres|tires|brakes|engine|\boil\b)|reifen\w*\s*-?\s*temp|(tyre|tire)s?\s+temp|brems\w*\s*-?\s*temp|brake\s+temp|(öl|oel|wasser|motor|kühl)\w*\s*-?\s*temp|(oil|water|engine)\s+temp|windschatten|slipstream|draft/i;
export const VORHERSAGE = /vorhersage|wird\s+es\s+(regnen|nass|trocken)|kommt\s+(noch\s+)?regen|forecast|will\s+it\s+(rain|dry)/i;

/** Fragt jemand nach dem Wetter oder nach Regenreifen? (Box-Befehle wie „Regenreifen drauf“ gehen vorher an den Boxenfunk) */
export function wetterFrage(text: string): WetterFrage | null {
  if (KEIN_WETTER.test(text)) return null;
  if (FRAGE_REIFEN.test(text)) return "reifen";
  if (FRAGE_WETTER.test(text)) return "bericht";
  return null;
}

/** Liefert iRacing überhaupt Wetter? */
export const wetterDa = (p: Probe | null | undefined) => p != null && (p.luftTemp != null || p.streckeTemp != null || p.naesse != null);

/** Wetter für die KI (nur gemessene Werte) */
export function wetterLage(p: Probe | null | undefined, mehr: { uhr?: string | null; gummi?: string | null; nebel?: number | null; dichte?: number | null } = {}): Record<string, unknown> | null {
  if (!wetterDa(p)) return null;
  const q = p as Probe;
  return {
    luft_grad: q.luftTemp != null ? Math.round(q.luftTemp) : null,
    strecke_grad: q.streckeTemp != null ? Math.round(q.streckeTemp) : null,
    himmel: q.himmel != null ? HIMMEL.de[q.himmel] : null,
    regen_prozent: prozent(q.regen) != null ? Math.round(prozent(q.regen) as number) : null,
    strecke: q.naesse ? NAESSE.de[q.naesse] : null,
    nass_erklaert: q.nassErklaert ?? null,
    wind_kmh: q.wind != null ? Math.round(q.wind * 3.6) : null,
    luftfeuchte_prozent: prozent(q.feuchte) != null ? Math.round(prozent(q.feuchte) as number) : null,
    wind_aus: q.wind != null && q.wind >= 1 && q.windRichtung != null ? himmelsrichtung(q.windRichtung, false) : null,
    nebel_prozent: prozent(mehr.nebel) ? Math.round(prozent(mehr.nebel) as number) : null,
    luftdichte_kg_m3: mehr.dichte != null ? Math.round(mehr.dichte * 1000) / 1000 : null,
    uhrzeit_an_der_strecke: mehr.uhr ?? null,
    sonne: q.sonneHoehe == null ? null : q.sonneHoehe < 0 ? "untergegangen" : q.sonneHoehe < 0.17 ? "steht sehr tief" : "steht hoch am Himmel",
    gummi_auf_der_strecke: mehr.gummi || null,
    hinweis: "iRacing liefert keine Wettervorhersage – nur den Stand jetzt.",
  };
}

const himmelsrichtung = (rad: number, en: boolean) => {
  const grad = ((rad * 180) / Math.PI % 360 + 360) % 360;
  return RICHTUNG[en ? "en" : "de"][Math.round(grad / 45) % 8];
};

/** Wetterbericht in zwei, drei Sätzen; null = iRacing liefert (noch) kein Wetter */
export function wetterBericht(p: Probe | null | undefined, en: boolean): string | null {
  if (!wetterDa(p)) return null;
  const q = p as Probe;
  const s = en ? "en" : "de";
  const teile: string[] = [];
  if (q.luftTemp != null || q.streckeTemp != null) {
    teile.push(en
      ? [q.luftTemp != null ? `${Math.round(q.luftTemp)} degrees air` : null, q.streckeTemp != null ? `track ${Math.round(q.streckeTemp)} degrees` : null].filter(Boolean).join(", ")
      : [q.luftTemp != null ? `${Math.round(q.luftTemp)} Grad Luft` : null, q.streckeTemp != null ? `Strecke ${Math.round(q.streckeTemp)} Grad` : null].filter(Boolean).join(", "));
  }
  if (q.himmel != null) teile.push(HIMMEL[s][q.himmel]);
  const r = prozent(q.regen);
  if (r != null) teile.push(r < 5 ? (en ? "no rain" : "kein Regen") : r < 30 ? (en ? "light rain" : "leichter Regen") : r < 60 ? (en ? "moderate rain" : "mäßiger Regen") : (en ? "heavy rain" : "starker Regen"));
  if (q.naesse) teile.push(en ? `track ${NAESSE.en[q.naesse]}` : `Strecke ${NAESSE.de[q.naesse]}`);
  const satz1 = `${en ? "Weather" : "Wetter"}: ${teile.join(", ")}.`;
  const zwei: string[] = [];
  if (q.wind != null) {
    const kmh = Math.round(q.wind * 3.6);
    zwei.push(kmh < 3 ? (en ? "hardly any wind" : "kaum Wind") : en ? `wind ${kmh} km/h${q.windRichtung != null ? ` from the ${himmelsrichtung(q.windRichtung, true)}` : ""}` : `Wind ${kmh} km/h${q.windRichtung != null ? ` aus ${himmelsrichtung(q.windRichtung, false)}` : ""}`);
  }
  const f = prozent(q.feuchte);
  if (f != null) zwei.push(en ? `humidity ${Math.round(f)} percent` : `Luftfeuchte ${Math.round(f)} Prozent`);
  const satz2 = zwei.length ? ` ${zwei[0].charAt(0).toUpperCase()}${zwei[0].slice(1)}${zwei[1] ? `, ${zwei[1]}` : ""}.` : "";
  const erklaert = q.nassErklaert ? (en ? " Race control has declared the track wet." : " Die Rennleitung hat die Strecke nass erklärt.") : "";
  return `${satz1}${satz2}${erklaert}`;
}

/** Regen- oder Trockenreifen? Ehrlicher Rat aus Nässe und „nass erklärt“; mischungen = Reifen des Autos */
export function reifenRat(p: Probe | null | undefined, mischungen: string[] | null | undefined, en: boolean): string {
  if (!p || !p.naesse) return en ? "iRacing doesn't tell me how wet the track is right now – look at the track and your lap times." : "Wie nass die Strecke ist, meldet iRacing gerade nicht – achte auf die Strecke und deine Rundenzeiten.";
  const keineRegenreifen = mischungen && mischungen.length > 0 && !mischungen.some((m) => /wet|rain|regen|nass/i.test(m));
  const zustand = NAESSE[en ? "en" : "de"][p.naesse];
  if (keineRegenreifen) return en ? `The track is ${zustand}, but this car has no wet tyres – stay on slicks and be gentle on the throttle.` : `Die Strecke ist ${zustand}, aber dieses Auto hat keine Regenreifen – bleib auf Slicks und geh sanft aufs Gas.`;
  const erlaubt = p.nassErklaert === false ? (en ? " Note: the track isn't declared wet yet – in some series wets aren't allowed until then." : " Achtung: Die Strecke ist noch nicht nass erklärt – in manchen Serien sind Regenreifen erst danach erlaubt.") : "";
  if (p.naesse >= 5) return en ? `Yes – the track is ${zustand}. On wets you'll be clearly faster. Say "wet tyres" and I'll set the box.${erlaubt}` : `Ja – die Strecke ist ${zustand}. Auf Regenreifen bist du deutlich schneller. Sag „Regenreifen drauf“, dann stelle ich die Box ein.${erlaubt}`;
  if (p.naesse >= 3) return en ? `Borderline – the track is ${zustand}. Stay on slicks while the racing line is drying; if it gets wetter or your laps drop off, switch to wets.${erlaubt}` : `Grenzfall – die Strecke ist ${zustand}. Bleib auf Slicks, solange die Ideallinie trocken ist; wird es nasser oder brechen deine Rundenzeiten ein, wechsel auf Regenreifen.${erlaubt}`;
  return en ? `No – the track is ${zustand}. Stay on slicks.` : `Nein – die Strecke ist ${zustand}. Bleib auf Slicks.`;
}
