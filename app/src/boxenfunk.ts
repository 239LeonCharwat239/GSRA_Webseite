// Boxenstopp per Zuruf (Wunsch 28./29.11.): „Box: 20 Liter, vier neue Reifen, kein Fast Repair“ – die App versteht den
// Satz (Deutsch und Englisch), stellt die Box in iRacing ein (boxenfunk.rs, offizielle SDK-Befehle) und sagt ehrlich,
// ob sich das lohnt: wie viel Sprit bis ins Ziel nötig ist, ob er reicht, was ein Stopp ungefähr kostet.
// Alles ohne KI (sofort, kostenlos); Fragen wie „Wie viel soll ich nachtanken?“ beantwortet die Empfehlung.

import { istIracing, simFunk, simJetzt } from "./simulationen.ts";
import type { Probe } from "./typen.ts";

export type BoxArt = "alles_loeschen" | "scheibe" | "tanken" | "reifen_vl" | "reifen_vr" | "reifen_hl" | "reifen_hr"
  | "keine_reifen" | "fast_repair" | "keine_scheibe" | "kein_fast_repair" | "nicht_tanken" | "reifenmischung";
export type BoxBefehl = { art: BoxArt; wert?: number };
export type SpritWunsch = { art: "liter"; liter: number } | { art: "voll" } | { art: "noetig" } | { art: "kein" };
export type Rad = "vl" | "vr" | "hl" | "hr";
export type BoxWunsch = {
  befehle: BoxBefehl[]; sprit: SpritWunsch | null;
  /** Reifen, die gewechselt werden sollen ("keine" = gar keine) */
  reifen: Rad[] | "keine" | null;
  /** Reifen, die ausdrücklich NICHT gewechselt werden sollen (Fund 29.11.: „vorne rechts nicht wechseln“) */
  ohneReifen: Rad[];
  /** Regen- oder Trockenreifen (Wunsch 29.11.) */
  mischung: "nass" | "trocken" | null;
  /** Reifendruck in kPa (aus bar, kPa oder psi) */
  druckKpa: number | null;
  fastRepair: boolean | null; scheibe: boolean | null; loeschen: boolean;
};

/** Lage für die Empfehlung (alles optional – was fehlt, wird nicht behauptet) */
export type BoxLage = {
  sprit: number | null; verbrauch: number | null; rundenzeit: number | null; anteil: number | null;
  restZeit: number | null; restRunden: number | null; tank: number | null; boxVerlust: number | null;
  /** Zeitrennen: So viele Runden ist der Führende auf der Strecke vor dir (0 = du führst) und seine Rundenzeit –
   *  er bekommt die Zielflagge, nicht du (Fund 29.11. Oschersleben: eine Runde zu wenig gerechnet) */
  fuehrungVorRunden?: number | null;
  fuehrungRundenzeit?: number | null;
  /** Zeit und Runden begrenzt, und die Zeit ist um: Dann ist Schluss, auch wenn noch Runden übrig wären */
  zeitAbgelaufen?: boolean;
  /** was gerade in der Box eingestellt ist (PitSvFlags) – für „vorne rechts nicht wechseln“ */
  haken?: number | null;
  /** Reifenmischungen des Autos (Index wie in iRacing), z. B. ["Hard", "Wet"] */
  mischungen?: string[] | null;
};

const FRAGE = /^\s*(hey\s+\w+[,!]?\s*)?(wie\s*viel|wieviel|wie\s+lange|reicht|soll\s+ich|muss\s+ich|brauch\w*\s+ich|lohnt|was\s+(meinst|sagst|empfiehlst)|how\s+much|do\s+i\s+need|should\s+i|is\s+it\s+worth|will\s+.*\s+last)/i;
const BOX_THEMA = /\b(box\w*|pit\w*|(voll|nach|auf)?tank\w*|sprit|benzin|fuel|liter\w*|litre\w*|reifen\w*|\w+reifen|tyres?|tires?|wets|slicks?|räder|fast\s*-?\s*repair|schnellreparatur|scheibe|abreißfolie|abreissfolie|tear\s*-?\s*off\w*|windscreen|windshield|reifendruck|luftdruck|pressure)\b/i;

const AUFTRAG = /\b(box\w*|pit\w*|stell\w*|einstell\w*|wechsel\w*|neue\w*|nimm|gib|mach\w*|(nach)?tank\w*|liter\w*|litre\w*|voll\w*|fast\s*-?\s*repair|schnellreparatur|scheibe|abrei\w*|tear|change|new|set|fill|give|put|keine?n?|ohne|no|clear|reset|nicht|lass\w*|drauf|rauf|außer|ausser|except|keep|leave|auf|zieh\w*|montier\w*|druck|bar|kpa|psi|bitte|please)\b/i;

const RAD_NAMEN: Record<"de" | "en", Record<Rad, string>> = {
  de: { vl: "vorne links", vr: "vorne rechts", hl: "hinten links", hr: "hinten rechts" },
  en: { vl: "front left", vr: "front right", hl: "rear left", hr: "rear right" },
};
const ALLE: Rad[] = ["vl", "vr", "hl", "hr"];

/** Welche Räder nennt dieser Satzteil? Wörter der Reihe nach: Achse (vorne/hinten) und Seite (links/rechts) ergeben
 *  zusammen ein Rad („vorne links und rechts“ = beide vorne, „rechts vorne“ = vorne rechts); eine Achse oder Seite
 *  allein meint beide Räder dort („die Vorderreifen“, „links“); „alle“/„vier“ = alle. Kürzel VL/RF … gehen auch. */
export function raederIn(teil: string): Rad[] {
  if (/\b(alle|vier|komplett|all|four|every)\b/.test(teil)) return [...ALLE];
  const raus = new Set<Rad>();
  const KURZ: Record<string, Rad> = { vl: "vl", lf: "vl", vr: "vr", rf: "vr", hl: "hl", lr: "hl", hr: "hr", rr: "hr" };
  let achse: "v" | "h" | null = null, seite: "l" | "r" | null = null;
  let achseFrei = false, seiteFrei = false; // noch keinem Rad zugeordnet
  const achsen: Array<"v" | "h"> = [], seiten: Array<"l" | "r"> = [];
  for (const w of teil.split(/[^a-zäöüß]+/)) {
    if (KURZ[w]) { raus.add(KURZ[w]); continue; }
    const a = /^(vorn|vorne|vorder\w*|front)$/.test(w) ? "v" : /^(hinten|hinter\w*|rear|back)$/.test(w) ? "h" : null;
    const s = /^(links|linke\w*|left)$/.test(w) ? "l" : /^(rechts|rechte\w*|right)$/.test(w) ? "r" : null;
    if (a) {
      if (achse && achseFrei) achsen.push(achse);
      achse = a; achseFrei = true;
      if (seite && seiteFrei) { raus.add(`${achse}${seite}` as Rad); achseFrei = seiteFrei = false; }
    }
    if (s) {
      if (seite && seiteFrei) seiten.push(seite);
      seite = s; seiteFrei = true;
      if (achse) { raus.add(`${achse}${seite}` as Rad); achseFrei = seiteFrei = false; }
    }
  }
  if (achse && achseFrei) achsen.push(achse);
  if (seite && seiteFrei) seiten.push(seite);
  for (const a of achsen) { raus.add(`${a}l` as Rad); raus.add(`${a}r` as Rad); }
  for (const s of seiten) { raus.add(`v${s}` as Rad); raus.add(`h${s}` as Rad); }
  return ALLE.filter((x) => raus.has(x));
}

const NEIN = /\b(nicht|kein\w*|ohne|lass\w*|bleib\w*|not|no|don'?t|keep|leave)\b/;
const AUSSER = /\b(außer|ausser|bis\s+auf|except|but\s+not|apart\s+from)\b/;
const REIFEN_WORT = /reifen|räder|rad\b|tyres?|tires?|wheels?|wets|slicks?/;

/** Reifen aus dem Satz: was gewechselt werden soll und was ausdrücklich nicht */
function reifenLesen(t: string): { reifen: Rad[] | "keine" | null; ohne: Rad[] } {
  if (!REIFEN_WORT.test(t) && !/\b(vl|vr|hl|hr|lf|rf|lr|rr)\b/.test(t)) return { reifen: null, ohne: [] };
  if (/\b(keine|ohne)\s+(neuen\s+)?reifen\b|\breifen\s+(alle\s+)?(drauf\s+)?(lassen|bleiben|drauflassen)|\bno\s+(new\s+)?(tyres|tires)|keep\s+the\s+(tyres|tires)|leave\s+the\s+(tyres|tires)/.test(t)) return { reifen: "keine", ohne: [] };
  const wechseln = new Set<Rad>();
  const ohne = new Set<Rad>();
  const teile = t.split(AUSSER);
  if (teile.length > 1) {
    // „alle Reifen außer vorne rechts“: davor = wechseln (ohne Angabe: alle), danach = nicht wechseln
    const vor = raederIn(teile[0]);
    (vor.length ? vor : ALLE).forEach((x) => wechseln.add(x));
    raederIn(teile.slice(1).join(" ")).forEach((x) => ohne.add(x));
  } else if (!NEIN.test(t)) {
    // ohne Verneinung: der ganze Satz („neue Reifen vorne links und rechts“, „Reifen wechseln“ = alle)
    const r = raederIn(t);
    (r.length ? r : ALLE).forEach((x) => wechseln.add(x));
  } else {
    // mit Verneinung Satzteil für Satzteil („vier neue Reifen und vorne rechts nicht“, „vorne rechts nicht wechseln“);
    // ein Teil nur aus Radangaben („vorne links und rechts nicht …“) gehört zum nächsten Teil
    const roh = t.split(/,|;|\.|\baber\b|\bbut\b|\bsowie\b|\bund\b|\band\b/);
    const saetze: string[] = [];
    let offen = "";
    for (const teil of roh) {
      const eigen = REIFEN_WORT.test(teil) || NEIN.test(teil) || /neue|wechsel|frisch|change|new|fresh|alle|vier|all|four|zieh|montier|druck|bar|kpa|psi/.test(teil);
      if (!eigen && raederIn(teil).length) { offen += ` ${teil}`; continue; }
      saetze.push(`${offen} ${teil}`);
      offen = "";
    }
    if (offen) saetze.push(offen);
    for (const teil of saetze) {
      const r = raederIn(teil);
      if (!r.length && !REIFEN_WORT.test(teil)) continue;
      const liste = r.length ? r : ALLE;
      if (NEIN.test(teil)) liste.forEach((x) => ohne.add(x));
      else liste.forEach((x) => wechseln.add(x));
    }
  }
  for (const x of ohne) wechseln.delete(x);
  return { reifen: wechseln.size ? ALLE.filter((x) => wechseln.has(x)) : null, ohne: ALLE.filter((x) => ohne.has(x)) };
}

/** Regen- oder Trockenreifen? („Regenreifen“, „nasse Reifen“, „Wets“, „Slicks“, „Trockenreifen“ …) */
function mischungLesen(t: string): "nass" | "trocken" | null {
  if (/(kein\w*|ohne|nicht|no)\s+(\w+\s+)?(regen|nass|wet|rain)/.test(t)) return "trocken";
  if (/regen\s*-?\s*reifen|nass\s*-?\s*reifen|nasse\w*\s+reifen|\bwets?\b|wet\s+(tyres|tires)|rain\s+(tyres|tires)|regenpneu|intermediate|inters?\b|auf\s+(regen|nass)|for\s+the\s+rain/.test(t)) return "nass";
  if (/trocken\s*-?\s*reifen|trockene\w*\s+reifen|\bslicks?\b|dry\s+(tyres|tires)|auf\s+trocken|back\s+to\s+dry/.test(t)) return "trocken";
  return null;
}

/** Reifendruck: „1,8 bar“, „175 kPa“, „26 psi“ → kPa (nur 100–400 kPa) */
function druckLesen(t: string): number | null {
  const m = t.match(/(\d+(?:[.,]\d+)?)\s*(bar|kpa|psi)\b/);
  if (!m) return null;
  const x = Number(m[1].replace(",", "."));
  const kpa = m[2] === "bar" ? x * 100 : m[2] === "psi" ? x * 6.89476 : x;
  return kpa >= 100 && kpa <= 400 ? Math.round(kpa) : null;
}

/** Versteht einen Box-Zuruf; null = kein Box-Befehl (z. B. eine Frage oder ein anderes Thema) */
export function boxWunschLesen(text: string): BoxWunsch | null {
  const t = text.toLowerCase().replace(/[„“"!?]/g, " ").replace(/\s+/g, " ");
  // Nur echte Aufträge („Box: neue Reifen“), keine Feststellungen („meine Reifen sind kaputt“) und keine Fragen
  if (!BOX_THEMA.test(t) || !AUFTRAG.test(t) || FRAGE.test(t)) return null;
  const w: BoxWunsch = { befehle: [], sprit: null, reifen: null, ohneReifen: [], mischung: null, druckKpa: null, fastRepair: null, scheibe: null, loeschen: false };

  if (/\b(box|pit)\w*\s+(zurücksetzen|löschen|leeren|leer|reset)|alles\s+(löschen|zurücksetzen|raus)|clear\s+(all|the\s+pit|pit)/.test(t)) w.loeschen = true;

  // Sprit
  const liter = t.match(/(\d+(?:[.,]\d+)?)\s*(l\b|liter\w*|litre\w*|liters?)/);
  if (/\b(nicht|kein\w*|ohne)\s+(nach)?tank\w*|\bkein(en)?\s+(sprit|benzin)|\bno\s+fuel|don'?t\s+(re)?fuel/.test(t)) w.sprit = { art: "kein" };
  else if (liter) w.sprit = { art: "liter", liter: Math.round(Number(liter[1].replace(",", "."))) };
  else if (/voll\s*tank|tank\s+voll|\bvoll\b|full\s+tank|fill\s+(it\s+|her\s+)?up|\bfull\s+fuel/.test(t)) w.sprit = { art: "voll" };
  else if (/so\s*viel\s+wie\s+nötig|was\s+nötig\s+ist|bis\s+ins\s+ziel|bis\s+zum\s+ende|genug\s+(sprit\s+)?(bis|für)|enough\s+(fuel\s+)?to\s+(finish|the\s+end)|what\s+we\s+need|to\s+the\s+end|\b(nach)?tanken\b|\bfuel\b/.test(t)) w.sprit = { art: "noetig" };

  // Reifen: welche wechseln, welche ausdrücklich nicht (Fund 29.11.), Mischung (Regen/trocken), Druck
  const r = reifenLesen(t);
  w.reifen = r.reifen;
  w.ohneReifen = r.ohne;
  w.mischung = mischungLesen(t);
  w.druckKpa = druckLesen(t);
  // andere Mischung geht nur mit neuen Reifen: ohne Angabe alle vier
  if (w.mischung && w.reifen == null && !w.ohneReifen.length) w.reifen = [...ALLE];
  if (w.druckKpa != null && w.reifen == null && !w.ohneReifen.length) w.reifen = [...ALLE];

  // Fast Repair und Scheibe (Verneinung zuerst)
  if (/\b(kein\w*|ohne|nicht)\s+(den\s+|die\s+)?(fast\s*-?\s*repair|schnellreparatur)|(fast\s*-?\s*repair|schnellreparatur)\s+(aus|nein|weg|nicht)|\bno\s+fast\s*-?\s*repair/.test(t)) w.fastRepair = false;
  else if (/fast\s*-?\s*repair|schnellreparatur/.test(t)) w.fastRepair = true;
  if (/\b(keine|ohne)\s+(scheibe|abrei(ß|ss)folie)|\bno\s+tear\s*-?\s*off/.test(t)) w.scheibe = false;
  else if (/scheibe|abrei(ß|ss)folie|tear\s*-?\s*off|windscreen|windshield/.test(t)) w.scheibe = true;

  if (!w.loeschen && !w.sprit && !w.reifen && !w.ohneReifen.length && !w.mischung && w.fastRepair == null && w.scheibe == null) return null;
  return w;
}

/** Welche Mischung (Index in iRacing) ist „nass“ bzw. „trocken“? Aus der Liste des Autos (DriverTires); ohne Liste:
 *  0 = trocken, 1 = Regen (so ist es bei allen Autos mit Regenreifen in iRacing) */
export function mischungIndex(art: "nass" | "trocken", mischungen: string[] | null | undefined): number | null {
  if (mischungen && mischungen.length) {
    const i = mischungen.findIndex((m) => (art === "nass" ? /wet|rain|regen|nass/i : /^(?!.*(wet|rain|regen|nass)).*/i).test(m));
    return i >= 0 ? i : null;
  }
  return art === "nass" ? 1 : 0;
}

const SETUP = /fahrzeughöhe|fahrhöhe|bodenfreiheit|\bhöhe\b|flügel|heckflügel|spoiler|anstellwinkel|abtrieb|setup|bremsbalance|bremskraftverteilung|stabilisator|\bstabis?\b|\bfedern\b|federrate|dämpfer|\bsturz\b|vorspur|differenzial|differential|traktionskontrolle|\bride\s*height\b|\bwing\b|\bdownforce\b|\bbrake\s*bias\b|\banti-?roll\b|\bsprings?\b|\bdampers?\b|\bcamber\b|\btoe\b|\bgearing\b/i;
const SETUP_AUFTRAG = /stell|änder|verstell|erhöh|senk|höher|tiefer|mehr|weniger|mach|kannst\s+du|set|change|adjust|raise|lower|increase|decrease|more|less|can\s+you/i;

/** Frage zum eigenen Setup: Rat („Was soll ich am Setup ändern?“), Bestand („Welches Setup fahre ich?“), Wirkung („Hat die Änderung
 *  geholfen?“). Fund 25.12.: Wegen „ändern“ kam auf die erste Frage „Das kann ich leider nicht verstellen“ */
export function setupFrage(text: string): "rat" | "welches" | "wirkung" | null {
  const t = text.toLowerCase(), amSetup = SETUP.test(t) || /\b(am|beim|vom)\s+auto\b|\bset-?up/.test(t);
  if (/(geholfen|was\s+gebracht|besser\s+geworden|did\s+(it|that|the\s+\w+)\s+help)/.test(t) && (amSetup || /änderung|umstellung|change/.test(t))) return "wirkung";
  if (/\b(neue\w*|andere\w*|letzte\w*|new)\s+set-?up/.test(t) && /schneller|langsamer|besser|schlechter|faster|slower|better/.test(t)) return "wirkung";
  if (/\b(welche[sm]?|was\s+für\s+ein|which|what)\s+set-?up\b/.test(t) && !/soll|empf|nehm|besser|schneller|should|recommend|better/.test(t)) return "welches";
  if (!amSetup || /^\s*(bitte\s+)?(kannst|könntest|can|could)\s+(du|you)\b(?!.*(helf|hilf|help|rat\b|tipp|vorschl|empfehl|sag|suggest))/.test(t)) return null;
  const wie = /^\s*(und\s+|aber\s+)?(wie|how)\s+(kann|könnte|stell\w*|verstell\w*|änder\w*|can|do)\b/.test(t);
  if (/vorschl[aä]g|empfehl|empfiehl|\btipps?\b|\bhilf|\bhelf|optimier|verbesser|suggest|recommend|improve|\bhelp\b/.test(t)) return "rat";
  return !wie && /^\s*(und\s+|aber\s+)?(was|welche\w*|wie|wo|soll\w*|muss|what|which|how|should)\b/.test(t) && /\b(soll\w*|würde\w*|könnt\w*|kann|muss|müss\w*|änder\w*|verstell\w*|umstell\w*|ausprobier\w*|should|would|change|adjust|try)/.test(t) ? "rat" : null;
}

/** „Stell die Fahrzeughöhe höher“: iRacing erlaubt über die Schnittstelle nur Box-Einstellungen – ehrlich sagen, was geht */
export function setupAntwort(text: string, en: boolean): string | null {
  if (!SETUP.test(text) || !SETUP_AUFTRAG.test(text)) return null;
  if (!istIracing()) {
    return en ? `I can't change that: ${simFunk()} doesn't let apps touch the car. You set that yourself in the game.`
      : `Das kann ich nicht verstellen: ${simFunk()} lässt Apps nicht ans Auto. Das stellst du im Spiel selbst ein.`;
  }
  return en
    ? "I can't change that one: iRacing only lets apps set pit service – fuel, each tyre, tyre pressure, wet or dry tyres, tear-off and fast repair. Ride height, wing and the rest of the setup you change in the garage; brake bias, traction control and ABS on your in-car buttons."
    : "Das kann ich leider nicht verstellen: iRacing lässt Apps nur die Box einstellen – Sprit, jeden Reifen einzeln, Reifendruck, Regen- oder Trockenreifen, Scheibe und Fast Repair. Fahrzeughöhe, Flügel und das übrige Setup änderst du in der Garage, Bremsbalance, Traktionskontrolle und ABS mit den Tasten im Auto.";
}

/** Sicherheit an der Linie: Liegt das Zeitende so knapp an einer Zieldurchfahrt des Führenden, lieber eine Runde mehr
 *  rechnen als ohne Sprit stehenbleiben */
const LINIE_SICHER_S = 3;

/**
 * Zeitrennen: Wie viele Runden fährst DU noch (ab jetzt, mit Bruchteil der laufenden Runde)?
 * Die Zielflagge bekommt der Führende an seiner ersten Zieldurchfahrt nach Ablauf der Zeit; du fährst danach bis zu
 * deiner nächsten Zieldurchfahrt. Fund 29.11. (Oschersleben): Gerechnet wurde nur bis zu deiner eigenen ersten
 * Durchfahrt nach Ablauf der Zeit – der Führende lag aber 13 s vor dir und begann seine letzte Runde noch vor dem
 * Zeitende, also musstest du eine Runde mehr fahren, und der Sprit ging 700 m vor dem Ziel aus.
 * @param anteil  deine Position in der laufenden Runde (0…1)
 * @param vorne   so viele Runden ist der Führende auf der Strecke vor dir (0 = du führst; null = unbekannt)
 */
export function zeitrennenRunden(anteil: number, restZeit: number, meine: number, vorne: number | null | undefined, rundenzeitFuehrender: number | null | undefined): number {
  const v = vorne != null && Number.isFinite(vorne) && vorne > 0 ? vorne : 0;
  const lf = rundenzeitFuehrender != null && rundenzeitFuehrender > 10 ? rundenzeitFuehrender : meine;
  const fL = (anteil + v) % 1; // wo der Führende in seiner Runde ist
  const bisFlagge = (Math.ceil(fL + (restZeit + LINIE_SICHER_S) / lf) - fL) * lf;
  return Math.ceil(anteil + bisFlagge / meine - 1e-6) - anteil;
}

const UNBEGRENZT_S = 172_800; // mehr als zwei Tage: keine Renndauer, sondern „ohne Zeitgrenze“
/** Restrunden und Restzeit so, wie spritBisZiel sie braucht: Runden NACH der laufenden. Fund 31.12.: Alle Simulationen außer iRacing
 *  zählen die laufende Runde mit – der Renningenieur rechnete dort eine Runde zu viel und rief unnötig an die Box.
 *  rundeLaeuft = schon über die Linie gefahren; restzeitZuletzt = letzte Restzeit über null in diesem Rennen */
export function restBisZiel(p: Probe | null | undefined, o: { rennen: boolean; zielflagge: boolean; rundeLaeuft: boolean; restzeitZuletzt: number | null }): Pick<BoxLage, "restRunden" | "restZeit" | "zeitAbgelaufen"> {
  const gruen = (p?.sitzungStatus ?? 4) >= 4;
  let restRunden = p?.restRunden ?? null, restZeit = p?.restZeit ?? null;
  const nachRunden = o.rennen && restRunden != null;
  // vor dem Start (Aufstellung, Einführungsrunde) hat die erste Runde noch nicht begonnen
  if (restRunden != null && !istIracing() && gruen && (o.rundeLaeuft || (p?.anteil ?? 1) < 0.5)) restRunden = Math.max(0, restRunden - 1);
  if (restZeit != null && restZeit > UNBEGRENZT_S) restZeit = null;
  // vor dem Start zählt die Uhr bis zum Start; in Assetto Corsa ist nicht bekannt, was sie in einem Rennen nach Runden zeigt
  if (nachRunden && ((p?.sitzungStatus ?? 4) !== 4 || simJetzt() === "ac")) restZeit = null;
  const zeitAbgelaufen = o.rennen && gruen && simJetzt() !== "ac" && !(p?.restZeit != null && p.restZeit > 0) && o.restzeitZuletzt != null && o.restzeitZuletzt < 10;
  if (zeitAbgelaufen) restZeit = 0;
  if (o.rennen && o.zielflagge) restRunden = 0; // nach der karierten Flagge ist an deiner nächsten Linie Schluss
  return { restRunden, restZeit, ...(zeitAbgelaufen ? { zeitAbgelaufen } : {}) };
}

/** Wie viel Sprit bis ins Ziel? (Runden bis zur Zielflagge, nötige Liter inkl. halber Runde Reserve) */
export function spritBisZiel(l: BoxLage): { runden: number; noetig: number; fehlt: number; passt: number | null } | null {
  if (!l.verbrauch || l.verbrauch <= 0 || l.sprit == null) return null;
  const anteil = Math.min(1, Math.max(0, l.anteil ?? 0));
  let runden: number | null = null;
  const nachRunden = l.restRunden != null && l.restRunden >= 0 && l.restRunden < 10_000 ? l.restRunden + (1 - anteil) : null;
  const nachZeit = l.restZeit != null && l.restZeit >= 0 && l.rundenzeit && l.rundenzeit > 10 ? zeitrennenRunden(anteil, l.restZeit, l.rundenzeit, l.fuehrungVorRunden, l.fuehrungRundenzeit) : null;
  // Runden und Zeit begrenzt („60 Runden oder 45 Minuten“): Es endet, was zuerst kommt (Fund 31.12.: bisher zählten nur die Runden)
  if (nachRunden != null) runden = nachZeit != null && (l.restZeit! > 0 || l.zeitAbgelaufen) ? Math.min(nachRunden, nachZeit) : nachRunden;
  else runden = nachZeit;
  if (runden == null || !Number.isFinite(runden)) return null;
  const noetig = (runden + 0.5) * l.verbrauch;
  const fehlt = Math.max(0, Math.ceil(noetig - l.sprit));
  const passt = l.tank != null ? Math.max(0, Math.floor(l.tank - l.sprit)) : null;
  return { runden: Math.round(runden * 10) / 10, noetig: Math.round(noetig * 10) / 10, fehlt, passt };
}

const z = (x: number, en: boolean) => (en ? String(x) : String(x).replace(".", ","));

/** Welche Reifen nach dem Zuruf gewechselt werden: die genannten, oder – bei „vorne rechts nicht“ – die bisher
 *  eingestellten ohne diesen; null = an den Reifen ändert sich nichts */
export function reifenNachher(w: BoxWunsch, haken: number | null | undefined): Rad[] | null {
  if (w.reifen === "keine") return [];
  if (w.reifen) return w.reifen.filter((x) => !w.ohneReifen.includes(x));
  if (!w.ohneReifen.length) return null;
  const bisher = ALLE.filter((_, i) => haken != null && (haken & (1 << i)) !== 0);
  return bisher.filter((x) => !w.ohneReifen.includes(x));
}

/** Befehle für iRacing aus dem Wunsch; Sprit „nötig“/„voll“ wird hier ausgerechnet */
export function boxBefehle(w: BoxWunsch, l: BoxLage): { befehle: BoxBefehl[]; liter: number | null } {
  const befehle: BoxBefehl[] = [];
  let liter: number | null = null;
  if (w.loeschen) befehle.push({ art: "alles_loeschen" });
  if (w.sprit?.art === "kein") befehle.push({ art: "nicht_tanken" });
  else if (w.sprit) {
    const b = spritBisZiel(l);
    const platz = l.tank != null && l.sprit != null ? Math.max(0, Math.floor(l.tank - l.sprit)) : null;
    liter = w.sprit.art === "liter" ? w.sprit.liter : w.sprit.art === "voll" ? platz ?? 300 : b ? b.fehlt : null;
    if (liter != null) {
      liter = Math.max(0, Math.min(300, platz != null ? Math.min(liter, platz) : liter));
      // 0 hieße für iRacing „die bisher eingestellte Menge“ – dann würde trotzdem getankt (Fund 31.12.)
      befehle.push(liter > 0 ? { art: "tanken", wert: liter } : { art: "nicht_tanken" });
    }
  }
  const reifen = reifenNachher(w, l.haken);
  if (reifen) {
    // iRacing kann einzelne Reifen nicht abwählen: alle Reifen-Haken aus, dann die gewünschten wieder an
    befehle.push({ art: "keine_reifen" });
    for (const r of reifen) befehle.push({ art: `reifen_${r}` as BoxArt, ...(w.druckKpa != null ? { wert: w.druckKpa } : {}) });
  }
  if (w.mischung) {
    const i = mischungIndex(w.mischung, l.mischungen);
    if (i != null) befehle.push({ art: "reifenmischung", wert: i });
  }
  if (w.fastRepair === true) befehle.push({ art: "fast_repair" });
  if (w.fastRepair === false) befehle.push({ art: "kein_fast_repair" });
  if (w.scheibe === true) befehle.push({ art: "scheibe" });
  if (w.scheibe === false) befehle.push({ art: "keine_scheibe" });
  return { befehle, liter };
}

/** Rückmeldung am Funk: was eingestellt ist – und ehrlich, ob es sich lohnt (Deutsch oder Englisch) */
export function boxAntwort(w: BoxWunsch, l: BoxLage, liter: number | null, en: boolean): string {
  const teile: string[] = [];
  if (w.loeschen) teile.push(en ? "pit settings cleared" : "Box zurückgesetzt");
  if (w.sprit?.art === "kein") teile.push(en ? "no fuel" : "kein Sprit");
  else if (w.sprit && liter != null) teile.push(en ? `${liter} litres of fuel` : `${liter} Liter`);
  else if (w.sprit) teile.push(en ? "fuel: I don't know your consumption yet – say an amount" : "Sprit: Deinen Verbrauch kenne ich noch nicht – sag mir eine Menge");
  const reifen = reifenNachher(w, l.haken);
  const namen = RAD_NAMEN[en ? "en" : "de"];
  const liste = (r: Rad[]) => r.length === 2 && r.every((x) => x.startsWith("v")) ? (en ? "both fronts" : "beide vorne")
    : r.length === 2 && r.every((x) => x.startsWith("h")) ? (en ? "both rears" : "beide hinten")
    : r.map((x) => namen[x]).join(", ");
  if (reifen && !reifen.length) teile.push(en ? "no tyres" : "keine Reifen");
  else if (reifen) {
    const art = w.mischung === "nass" ? (en ? "wet " : "Regen") : w.mischung === "trocken" ? (en ? "dry " : "Trocken") : "";
    const druck = w.druckKpa != null ? (en ? ` at ${w.druckKpa} kPa` : ` mit ${z(Math.round(w.druckKpa) / 100, false)} bar`) : "";
    teile.push(reifen.length === 4
      ? (en ? `four new ${art}tyres${druck}` : `vier neue ${art ? `${art}reifen` : "Reifen"}${druck}`)
      : `${en ? `${art}tyres` : art ? `${art}reifen` : "Reifen"} ${liste(reifen)}${druck}`);
  }
  if (w.ohneReifen.length) teile.push(en ? `${liste(w.ohneReifen)} stays on` : `${liste(w.ohneReifen)} ${w.ohneReifen.length === 1 ? "bleibt" : "bleiben"} drauf`);
  if (w.mischung && mischungIndex(w.mischung, l.mischungen) == null) teile.push(en ? "this car has no wet tyres" : "dieses Auto hat keine Regenreifen");
  if (w.fastRepair === true) teile.push("Fast Repair");
  if (w.fastRepair === false) teile.push(en ? "no fast repair" : "kein Fast Repair");
  if (w.scheibe === true) teile.push(en ? "tear-off" : "Scheibe");
  if (w.scheibe === false) teile.push(en ? "no tear-off" : "keine Scheibe");
  const satz = `${en ? "Box is set" : "Box ist eingestellt"}: ${teile.join(", ")}.`;
  return [satz, empfehlung(l, en, liter)].filter(Boolean).join(" ");
}

/** Ehrlicher Rat: reicht der Sprit, lohnt der Stopp, was kostet er ungefähr */
export function empfehlung(l: BoxLage, en: boolean, liter: number | null = null): string | null {
  const b = spritBisZiel(l);
  if (!b) return null;
  const kosten = l.boxVerlust != null && l.boxVerlust > 5 ? (en ? ` A stop costs you about ${Math.round(l.boxVerlust)} seconds.` : ` Ein Stopp kostet dich etwa ${Math.round(l.boxVerlust)} Sekunden.`) : "";
  if (b.fehlt <= 0) {
    const reserve = Math.max(0, Math.floor((l.sprit ?? 0) - b.noetig + 0.5 * (l.verbrauch ?? 0)));
    return en
      ? `Honestly, you don't need fuel: it lasts to the flag with about ${reserve} litres to spare.${kosten} I wouldn't stop just for fuel.`
      : `Ehrlich gesagt brauchst du keinen Sprit: Er reicht bis ins Ziel, etwa ${reserve} Liter bleiben übrig.${kosten} Nur zum Tanken würde ich nicht reinkommen.`;
  }
  const zuWenig = liter != null && liter < b.fehlt;
  const zuViel = liter != null && liter > b.fehlt + Math.max(2, (l.verbrauch ?? 0) * 1.5);
  const tankZuKlein = b.passt != null && b.fehlt > b.passt;
  const basis = en
    ? `To the flag you need about ${b.fehlt} more litres (${z(b.runden, true)} ${b.runden === 1 ? "lap" : "laps"}).`
    : `Bis ins Ziel brauchst du noch etwa ${b.fehlt} Liter (${z(b.runden, false)} ${b.runden === 1 ? "Runde" : "Runden"}).`;
  const hinweis = tankZuKlein
    ? (en ? ` That doesn't fit in one stop – you'll need two, or save fuel.` : ` Das passt nicht in einen Stopp – entweder zweimal rein oder Sprit sparen.`)
    : zuWenig ? (en ? ` ${liter} litres won't be enough.` : ` ${liter} Liter reichen dafür nicht.`)
    : zuViel ? (en ? ` ${liter} litres is more than you need – extra weight costs time.` : ` ${liter} Liter sind mehr als nötig – das Gewicht kostet Zeit.`)
    : "";
  return `${basis}${hinweis}${kosten}`;
}

/** Was ist gerade in der Box eingestellt? (PitSvFlags / PitSvFuel aus iRacing) */
export function boxStand(haken: number | null | undefined, sprit: number | null | undefined, en: boolean): string | null {
  if (haken == null) return null;
  const reifen = [0x01, 0x02, 0x04, 0x08].filter((b) => haken & b).length;
  const teile = [
    haken & 0x10 ? (en ? `${Math.round(sprit ?? 0)} litres` : `${Math.round(sprit ?? 0)} Liter`) : en ? "no fuel" : "kein Sprit",
    reifen === 4 ? (en ? "four tyres" : "vier Reifen") : reifen ? (en ? `${reifen} tyres` : `${reifen} Reifen`) : en ? "no tyres" : "keine Reifen",
    haken & 0x40 ? "Fast Repair" : null,
    haken & 0x20 ? (en ? "tear-off" : "Scheibe") : null,
  ].filter(Boolean);
  return `${en ? "Currently in the box" : "In der Box eingestellt"}: ${teile.join(", ")}.`;
}

const STAND_FRAGE = /was\s+(ist|steht)\s+(in\s+der\s+box|eingestellt)|box\s*-?\s*(stand|status|einstellung)|what('?s| is)\s+(set|selected)\s+(in\s+the\s+)?(pit|box)|pit\s+(status|settings)/i;
const SPRIT_FRAGE = /(wie\s*viel|wieviel).*(nach)?tank|(wie\s*viel|wieviel)\s+sprit\s+(brauch|fehlt)|soll\s+ich\s+(nach)?tanken|reicht\s+(der|mein)\s+sprit|brauch\w*\s+ich\s+sprit|lohnt\s+sich\s+(ein\s+)?(stopp|boxenstopp|tanken)|how\s+much\s+fuel|do\s+i\s+need\s+fuel|should\s+i\s+(pit|box|refuel)|is\s+(a\s+)?(stop|pit)\s+worth/i;

/** Fragen zur Box, die die App selbst beantwortet: Stand der Box oder Sprit-Empfehlung; null = keine solche Frage */
export function boxFrage(text: string): "stand" | "sprit" | null {
  if (STAND_FRAGE.test(text)) return "stand";
  if (SPRIT_FRAGE.test(text)) return "sprit";
  return null;
}

/** Was ein Boxenstopp kostet – gemessen an deinen eigenen Stopps: Einfahrts- und Ausfahrtsrunde gegen eine normale Runde.
 *  null = noch kein Stopp in dieser Sitzung (dann wird nichts behauptet). */
export function boxVerlustMessen(runden: Array<{ zeit: number; inBox: boolean; gueltig: boolean }>): number | null {
  const sauber = runden.filter((r) => r.gueltig && !r.inBox).map((r) => r.zeit).sort((a, b) => a - b);
  if (sauber.length < 2) return null;
  const normal = sauber[Math.floor(sauber.length / 2)];
  const verluste: number[] = [];
  let gruppe: number[] = [];
  // nur abgeschlossene Stopps: Solange die Ausfahrtsrunde läuft, fehlt ihr Verlust noch (Fund 31.12.)
  for (const r of runden) {
    if (r.inBox) { gruppe.push(r.zeit); continue; }
    if (gruppe.length) {
      const v = gruppe.reduce((a, b) => a + b, 0) - gruppe.length * normal;
      if (v > 5 && v < 300) verluste.push(v);
      gruppe = [];
    }
  }
  return verluste.length ? Math.round(verluste.reduce((a, b) => a + b, 0) / verluste.length) : null;
}

/** Englisch oder Deutsch? „Box“ und „Fast Repair“ sagen beide – entscheidend sind die übrigen Wörter */
export function boxEnglisch(text: string): boolean {
  const de = /\b(liter|reifen|tank\w*|nachtank\w*|kein\w*|sprit|vier|vorne|hinten|neue\w*|bitte|und|nicht|ohne|scheibe|voll\w*|wie|soll)\b|[äöüß]/i.test(text);
  const en = /\b(litres?|tyres?|tires?|fuel|pit|new|four|front|rear|clear|please|and|how|should)\b/i.test(text);
  return en && !de;
}
