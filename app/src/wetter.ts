// Wetterbericht (Wunsch 29.11.: „Er konnte mir keinen Bericht über das Wetter geben“): iRacing liefert Luft- und
// Streckentemperatur, Wind, Luftfeuchte, Himmel, Regen und die Nässe der Strecke laufend mit. Der Renningenieur
// antwortet darauf sofort selbst (ohne KI, kostenlos) – und rät ehrlich zu Regen- oder Trockenreifen. Eine Vorhersage
// gibt iRacing nicht heraus; das sagt er dann auch so.
import { simFunk, simHat, simName } from "./simulationen.ts";
import type { Probe } from "./typen.ts";

const HIMMEL = { de: ["klar", "leicht bewölkt", "stark bewölkt", "bedeckt"], en: ["clear", "partly cloudy", "mostly cloudy", "overcast"] };
// TrackWetness: 0 unbekannt, 1 trocken … 7 extrem nass
const NAESSE = {
  de: ["", "trocken", "fast trocken", "ganz leicht feucht", "leicht nass", "mäßig nass", "sehr nass", "extrem nass"],
  en: ["", "dry", "mostly dry", "very lightly wet", "lightly wet", "moderately wet", "very wet", "extremely wet"],
};
/** ab so viel Prozent gilt es als Regen – wie in naesse.ts, sonst hieße es „Es fängt an zu regnen“ und gleich danach „kein Regen“ */
const REGEN_AB = 2;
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
export function wetterLage(p: Probe | null | undefined, mehr: { uhr?: string | null; gummi?: string | null; nebel?: number | null; dichte?: number | null; vorhersage?: Vorhersage } = {}): Record<string, unknown> | null {
  if (!wetterDa(p)) return null;
  const q = p as Probe;
  return {
    luft_grad: q.luftTemp != null ? Math.round(q.luftTemp) : null,
    strecke_grad: q.streckeTemp != null ? Math.round(q.streckeTemp) : null,
    himmel: q.himmel != null ? HIMMEL.de[q.himmel] : null,
    regen_prozent: prozent(q.regen) != null ? Math.round(prozent(q.regen) as number) : null,
    strecke: q.naesse ? `${NAESSE.de[q.naesse]}${q.naesseGeschaetzt ? " (geschätzt aus Regen und Reifen)" : ""}` : null,
    nass_erklaert: q.nassErklaert ?? null,
    wind_kmh: q.wind != null ? Math.round(q.wind * 3.6) : null,
    luftfeuchte_prozent: prozent(q.feuchte) != null ? Math.round(prozent(q.feuchte) as number) : null,
    wind_aus: q.wind != null && q.wind >= 1 && q.windRichtung != null ? himmelsrichtung(q.windRichtung, false) : null,
    nebel_prozent: prozent(mehr.nebel) ? Math.round(prozent(mehr.nebel) as number) : null,
    luftdichte_kg_m3: mehr.dichte != null ? Math.round(mehr.dichte * 1000) / 1000 : null,
    uhrzeit_an_der_strecke: mehr.uhr ?? null,
    sonne: q.sonneHoehe == null ? null : q.sonneHoehe < 0 ? "untergegangen" : q.sonneHoehe < 0.17 ? "steht sehr tief" : "steht hoch am Himmel",
    gummi_auf_der_strecke: mehr.gummi || null,
    ...(mehr.vorhersage?.length
      ? { vorhersage_regen_prozent: Object.fromEntries(mehr.vorhersage.map(([min, r]) => [`in_${Math.round(min)}_min`, Math.round(r * 100)])), hinweis: `Die Vorhersage kommt von ${simName()} selbst.` }
      : { hinweis: `${simName()} liefert keine Wettervorhersage – nur den Stand jetzt.` }),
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
  if (r != null) teile.push(r < REGEN_AB ? (en ? "no rain" : "kein Regen") : r < 30 ? (en ? "light rain" : "leichter Regen") : r < 60 ? (en ? "moderate rain" : "mäßiger Regen") : (en ? "heavy rain" : "starker Regen"));
  if (q.naesse && !(q.naesseGeschaetzt && q.naesse <= 1)) teile.push(en ? `track ${q.naesseGeschaetzt ? "probably " : ""}${NAESSE.en[q.naesse]}` : `Strecke ${q.naesseGeschaetzt ? "vermutlich " : ""}${NAESSE.de[q.naesse]}`);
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

export type Vorhersage = ReadonlyArray<readonly [minuten: number, regen: number]>;
/** „In 5 Minuten mäßiger Regen, in 30 Minuten trocken.“ – nur, wenn die Simulation eine Vorhersage herausgibt. Genannt wird,
 *  was sich ändert; bleibt alles gleich, ein kurzer Satz */
export function vorhersageSatz(l: Vorhersage | null | undefined, jetztRegen: number | null | undefined, en: boolean): string {
  const s = simFunk();
  if (!l?.length) return en ? `${s} doesn't give out a forecast – that's the current state.` : `Eine Vorhersage gibt ${s} nicht heraus – das ist der Stand jetzt.`;
  const wort = (r: number) => { const p = r * 100; return p < REGEN_AB ? (en ? "no rain" : "kein Regen") : p < 30 ? (en ? "light rain" : "leichter Regen") : p < 60 ? (en ? "moderate rain" : "mäßiger Regen") : en ? "heavy rain" : "starker Regen"; };
  let davor = wort((prozent(jetztRegen) ?? 0) / 100);
  const teile: string[] = [];
  for (const [min, r] of l) {
    if (min < 1) continue;
    const w = wort(r);
    if (w !== davor) teile.push(en ? `in ${Math.round(min)} minutes ${w}` : `in ${Math.round(min)} Minuten ${w}`);
    davor = w;
  }
  const ende = Math.round(l[l.length - 1][0]);
  if (!teile.length) return en ? `The forecast stays the same for the next ${ende} minutes: ${davor}.` : `Laut Vorhersage bleibt es die nächsten ${ende} Minuten so: ${davor}.`;
  return `${en ? "Forecast" : "Vorhersage"}: ${teile.slice(0, 3).join(", ")}.`;
}

/** Regen- oder Trockenreifen? Ehrlicher Rat aus Nässe und „nass erklärt“; mischungen = Reifen des Autos */
export function reifenRat(p: Probe | null | undefined, mischungen: string[] | null | undefined, en: boolean): string {
  // Kommt die Nässe nur von den Regenreifen auf dem Auto (kein Regenwert), weiß die App über Regen und Strecke nichts (Fund 31.12.)
  if (!p || !p.naesse || (p.naesseGeschaetzt && p.regen == null)) return en ? `${simFunk()} doesn't tell me how wet the track is right now – look at the track and your lap times.` : `Wie nass die Strecke ist, meldet ${simFunk()} gerade nicht – achte auf die Strecke und deine Rundenzeiten.`;
  const keineRegenreifen = mischungen && mischungen.length > 0 && !mischungen.some((m) => /wet|rain|regen|nass/i.test(m));
  const zustand = NAESSE[en ? "en" : "de"][p.naesse];
  if (p.naesseGeschaetzt) {
    // nur aus Regen und Reifen abgeleitet: nicht so tun, als wäre es gemessen; die Box stellt der Fahrer selbst ein
    const s = simFunk();
    return p.naesse >= 5 ? (en ? `${s} only tells me about the rain, and after that much rain wets should be faster. Check it against your lap times.` : `${s} meldet mir nur den Regen, und nach so viel Regen sollten Regenreifen schneller sein. Prüf es an deinen Rundenzeiten.`)
      : p.naesse >= 3 ? (en ? `Borderline. ${s} only tells me about the rain, not how wet the track is. If your lap times drop off, switch to wets.` : `Grenzfall. ${s} meldet mir nur den Regen, nicht die Nässe. Werden deine Rundenzeiten deutlich langsamer, wechsle auf Regenreifen.`)
      : (prozent(p.regen) ?? 0) >= REGEN_AB ? (en ? "Not yet – it has only just started raining. Stay on slicks and watch your lap times." : "Noch nicht – es regnet gerade erst. Bleib auf Slicks und achte auf deine Rundenzeiten.")
      : en ? "No – it isn't raining. Stay on slicks." : "Nein – es regnet nicht. Bleib auf Slicks.";
  }
  if (keineRegenreifen) return en ? `The track is ${zustand}, but this car has no wet tyres – stay on slicks and be gentle on the throttle.` : `Die Strecke ist ${zustand}, aber dieses Auto hat keine Regenreifen – bleib auf Slicks und geh sanft aufs Gas.`;
  const erlaubt = p.nassErklaert === false ? (en ? " Note: the track isn't declared wet yet – in some series wets aren't allowed until then." : " Achtung: Die Strecke ist noch nicht nass erklärt – in manchen Serien sind Regenreifen erst danach erlaubt.") : "";
  if (p.naesse >= 5) return en ? `Yes – the track is ${zustand}. On wets you'll be clearly faster.${simHat("box") ? ' Say "wet tyres" and I\'ll set the box.' : ""}${erlaubt}` : `Ja – die Strecke ist ${zustand}. Auf Regenreifen bist du deutlich schneller.${simHat("box") ? " Sag „Regenreifen drauf“, dann stelle ich die Box ein." : ""}${erlaubt}`;
  if (p.naesse >= 3) return en ? `Borderline – the track is ${zustand}. Stay on slicks while the racing line is drying; if it gets wetter or your laps drop off, switch to wets.${erlaubt}` : `Grenzfall – die Strecke ist ${zustand}. Bleib auf Slicks, solange die Ideallinie trocken ist; wird es nasser oder brechen deine Rundenzeiten ein, wechsel auf Regenreifen.${erlaubt}`;
  return en ? `No – the track is ${zustand}. Stay on slicks.` : `Nein – die Strecke ist ${zustand}. Bleib auf Slicks.`;
}
