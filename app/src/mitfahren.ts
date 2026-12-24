import { auf5, wegAnsage } from "./einheiten.ts";
// „Fahr eine Runde mit mir“ (Wunsch 27./28.11.): Ein kurzer Piepton genau dort, wo in der Referenzrunde die Bremse
// kommt – so lernt man die Bremspunkte, ohne auf den Bildschirm zu schauen. Referenz: die schnellste GSRA-Referenzrunde
// mit Pedalwerten (geteilte eigene Runden), sonst deine eigene Bestzeit. Von fremden Autos gibt es keine Pedale.

/** Bremspunkte als Streckenanteil: Bremse von unter 15 % auf mindestens 30 %, nach mindestens 60 m ohne Bremse.
 *  Der Übergang wird zwischen zwei Messpunkten genau eingerechnet (wichtig bei 201 Stützstellen). */
export function bremsStellen(anteil: ArrayLike<number>, bremse: ArrayLike<number>, laengeM: number): number[] {
  const stellen: number[] = [];
  const n = Math.min(anteil.length, bremse.length);
  const AUS = 0.15, AN = 0.3;
  let freiSeit: number | null = null; // Anteil, ab dem die Bremse los war
  for (let i = 1; i < n; i++) {
    const a0 = anteil[i - 1], a1 = anteil[i];
    const b0 = bremse[i - 1], b1 = bremse[i];
    if (![a0, a1, b0, b1].every(Number.isFinite)) continue;
    if (b0 < AUS && freiSeit == null) freiSeit = a0;
    if (b1 >= AN && b0 < AN && freiSeit != null && (a1 - freiSeit) * laengeM >= 60) {
      const f = b1 === b0 ? 0 : Math.max(0, Math.min(1, (AN - b0) / (b1 - b0)));
      const a = a0 + (a1 - a0) * f;
      if (!stellen.length || (a - stellen[stellen.length - 1]) * laengeM >= 80) stellen.push(a);
      freiSeit = null;
    }
    // Fund 29.11. (Monza, 60 Hz): erst zurücksetzen, wenn wirklich gebremst wird – vorher ging beim Durchlaufen von
    // 15–30 % (ein Messpunkt dazwischen) jeder Bremspunkt verloren, die Liste war leer und der Piepton startete nie
    if (b1 >= AN) freiSeit = null;
  }
  return stellen;
}

/** Bremse in Prozent (0–100, wie in der Datenbank) → Bremspunkte; 201 Stützstellen über die Runde */
export function bremsStellenAusReferenz(bremseProzent: number[], laengeM: number): number[] {
  const n = bremseProzent.length;
  const a = Array.from({ length: n }, (_, i) => i / (n - 1));
  return bremsStellen(a, bremseProzent.map((x) => x / 100), laengeM);
}

// ---------------------------------------------------------------- Ansagen beim Mitfahren (Wunsch 06.12.)
// „Wenn ich sage ‚Fahr eine Runde mit mir‘, soll er mir bei den wichtigen Kurven auch sagen ‚brems mal 5 Meter früher‘ –
// oder bei allen Kurven – ‚ab dem 100-Meter-Schild‘.“ Grundlage: deine Bremsung je Bremspunkt aus der letzten Runde
// (Mitfahrer misst sie ohnehin für die Bilanz) und der Abstand vom Bremspunkt bis zum Kurvenbeginn.
export type AnsageModus = "wichtig" | "alle" | "aus";
export const ANSAGE_MODI: readonly AnsageModus[] = ["wichtig", "alle", "aus"];
/** ab so vielen Metern Abweichung lohnt ein Satz */
export const SPUERBAR_M = 5;

/** Meter vom Bremspunkt bis zur Kurve → „etwa beim 100er-Schild“ (±15 m an einem 50er-Schritt) oder „rund 120 Meter
 *  vor der Kurve“. Die Schilder an echten Strecken zählen bis zum Einlenkpunkt – „etwa“, weil die App sie nicht sieht. */
export function schildText(meter: number | null, en = false): string | null {
  if (meter == null || !Number.isFinite(meter) || meter < 25 || meter > 400) return null;
  const schild = Math.round(meter / 50) * 50;
  if (schild >= 50 && schild <= 300 && Math.abs(meter - schild) <= 15) return en ? `around the ${schild} board` : `etwa beim ${schild}er-Schild`;
  const r = wegAnsage(Math.round(meter / 10) * 10);
  return en ? `about ${r.en} before the corner` : `rund ${r.de} vor der Kurve`;
}

export type BremsZiel = { de: string; en: string; vorKurveM: number | null };

/** Die Kurve hinter einem Bremspunkt: die erste, deren Scheitel danach kommt (höchstens 600 m weiter, auch über die
 *  Ziellinie). vorKurveM = Meter bis zum Kurvenbeginn (null, wenn die Kurve schon vor dem Bremspunkt beginnt). */
export function kurveNachBremspunkt(stelle: number, kurven: readonly { nr: number; name?: string; start: number; scheitel: number }[], n: number, laengeM: number): BremsZiel | null {
  let best: { k: (typeof kurven)[number]; d: number } | null = null;
  for (const k of kurven) {
    const d = (((k.scheitel / n - stelle) % 1) + 1) % 1;
    if (d * laengeM > 600) continue;
    if (!best || d < best.d) best = { k, d };
  }
  if (!best) return null;
  const name = best.k.name ?? String(best.k.nr);
  const vor = ((((best.k.start / n - stelle) % 1) + 1.5) % 1) - 0.5; // −0,5…0,5 Runde
  return {
    de: `Kurve ${name}`,
    en: `Turn ${name.replace(/ und /g, " and ").replace(/ bis /g, " to ")}`,
    vorKurveM: vor * laengeM >= 10 ? Math.round(vor * laengeM) : null,
  };
}

/** Bremspunkte, die im Modus „wichtig“ angesagt werden: die (höchstens max) mit der größten Abweichung ab 5 m */
export function wichtigeBremspunkte(abweichung: ReadonlyMap<number, number>, max = 4): Set<number> {
  return new Set([...abweichung.entries()].filter(([, m]) => Math.abs(m) >= SPUERBAR_M)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, max).map(([i]) => i));
}

/** Satz vor Bremspunkt i. abw = deine Abweichung in der letzten Runde (Meter, + = später gebremst als die Vorlage,
 *  null = nicht gemessen). null = hier nichts sagen. */
export function bremsAnsage(i: number, abw: number | null, ziel: BremsZiel | null, modus: AnsageModus, wichtig: ReadonlySet<number>): { de: string; en: string } | null {
  if (modus === "aus") return null;
  const de = ziel?.de ?? `${i + 1}. Bremspunkt`, en = ziel?.en ?? `Braking point ${i + 1}`;
  const sDe = schildText(ziel?.vorKurveM ?? null), sEn = schildText(ziel?.vorKurveM ?? null, true);
  if (abw != null && Math.abs(abw) >= SPUERBAR_M && (modus === "alle" || wichtig.has(i))) {
    const m = Math.min(30, auf5(abw));
    const spaeter = abw < 0; // eben zu früh gebremst → später bremsen
    const w = wegAnsage(m); // Meter oder Fuß (Menü „Anzeige“)
    return {
      de: `${de}: ${w.de} ${spaeter ? "später" : "früher"} bremsen${sDe ? ` – ${sDe}` : ""}.`,
      en: `${en}: brake ${w.en} ${spaeter ? "later" : "earlier"}${sEn ? `, ${sEn}` : ""}.`,
    };
  }
  if (modus !== "alle") return null;
  if (abw != null) return { de: `${de}: Bremspunkt passt${sDe ? ` – ${sDe}` : ""}.`, en: `${en}: braking point spot on${sEn ? `, ${sEn}` : ""}.` };
  return { de: `${de}: bremsen${sDe ? `, ${sDe}` : " beim Piepton"}.`, en: `${en}: brake ${sEn ?? "on the beep"}.` };
}

/** Sagt, wann gepiept wird: wenn das Auto den nächsten Bremspunkt erreicht (mit kurzem Vorlauf für die Tonausgabe) */
export class Mitfahrer {
  private vorher: number | null = null;
  readonly stellen: number[];
  private readonly laengeM: number;
  private readonly vorlaufS: number;
  private gepiept = new Set<number>();
  // eigene Bremsungen dieser Runde je Bremspunkt (Meter: negativ = früher gebremst als die Referenz)
  private bremsungen = new Map<number, number>();
  private vorherBremse = 0;
  /** Bilanz der zuletzt beendeten Runde (null = noch keine) */
  letzteBilanz: Bilanz | null = null;
  /** Abweichung je Bremspunkt aus der letzten ganzen Runde (Meter, + = später gebremst als die Vorlage) */
  letzteAbweichung: Map<number, number> = new Map();
  /** zählt die Runden seit dem Start (für die Ansagen: einmal je Bremspunkt und Runde) */
  runde = 0;
  private angesagt = new Map<number, number>();

  /** Bremspunkt, vor dem jetzt eine Ansage kommen soll – zwischen vorS und mindestS Sekunden davor (beim aktuellen
   *  Tempo) und erst, wenn der vorige Bremspunkt 30 m hinter dir liegt. Einmal je Bremspunkt und Runde; soll(i) = gibt
   *  es für diesen Bremspunkt etwas zu sagen. */
  ansageFaellig(anteil: number, tempo: number, soll: (i: number) => boolean, vorS = 4.5, mindestS = 1.6): number | null {
    if (!Number.isFinite(anteil) || !(tempo > 8) || !this.stellen.length) return null;
    const L = this.laengeM;
    for (let i = 0; i < this.stellen.length; i++) {
      const s = this.stellen[i];
      const d = ((((s - anteil) % 1) + 1) % 1) * L;
      if (d > tempo * vorS || d < tempo * mindestS) continue;
      const vorige = this.stellen[(i - 1 + this.stellen.length) % this.stellen.length];
      const luecke = this.stellen.length > 1 ? ((((s - vorige) % 1) + 1) % 1) * L : L;
      if (d > luecke - 30) continue;
      const fuerRunde = s >= anteil ? this.runde : this.runde + 1; // Bremspunkt kurz nach der Ziellinie
      if (this.angesagt.get(i) === fuerRunde || !soll(i)) continue;
      this.angesagt.set(i, fuerRunde);
      return i;
    }
    return null;
  }

  constructor(stellen: number[], laengeM: number, vorlaufS = 0.08) {
    this.stellen = [...stellen].sort((x, y) => x - y);
    this.laengeM = laengeM;
    this.vorlaufS = vorlaufS;
  }

  /** anteil 0…1, tempo in m/s, bremse 0…1; true = jetzt piepen */
  aufnehmen(anteil: number, tempo: number, bremse = 0): boolean {
    if (!Number.isFinite(anteil) || anteil < 0 || anteil > 1.0001) return false;
    const vorher = this.vorher;
    this.vorher = anteil;
    const bremstVorher = this.vorherBremse;
    this.vorherBremse = Number.isFinite(bremse) ? bremse : 0;
    if (vorher == null) return false;
    if (anteil < vorher - 0.5) {
      // neue Runde: Bilanz der alten, dann von vorn
      if (this.bremsungen.size) this.letzteBilanz = this.auswerten();
      this.letzteAbweichung = new Map(this.bremsungen);
      this.runde++;
      this.gepiept.clear();
      this.bremsungen.clear();
    }
    if (anteil < vorher) return false; // rückwärts / zurückgesetzt
    // Wo bremst du selbst? Im Fenster ±80 m um jeden Bremspunkt der erste Tritt auf die Bremse
    if (bremstVorher < 0.3 && this.vorherBremse >= 0.3) {
      for (let i = 0; i < this.stellen.length; i++) {
        const meter = (anteil - this.stellen[i]) * this.laengeM;
        if (Math.abs(meter) <= 80 && !this.bremsungen.has(i)) this.bremsungen.set(i, Math.round(meter));
      }
    }
    const vorlauf = Math.max(0, tempo) * this.vorlaufS / this.laengeM;
    for (let i = 0; i < this.stellen.length; i++) {
      const s = this.stellen[i];
      if (this.gepiept.has(i)) continue;
      // erreicht (mit Vorlauf), aber nicht schon weit vorbei (Sprung, Box)
      if (anteil + vorlauf >= s && vorher + vorlauf < s) {
        this.gepiept.add(i);
        if (anteil + vorlauf - s <= 30 / this.laengeM) return true;
      }
    }
    return false;
  }

  private auswerten(): Bilanz {
    const werte = [...this.bremsungen.entries()];
    const passend = werte.filter(([, m]) => Math.abs(m) <= 10).length;
    const frueh = werte.filter(([, m]) => m < -10).length;
    const spaet = werte.filter(([, m]) => m > 10).length;
    const g = werte.reduce<[number, number] | null>((b, x) => (!b || Math.abs(x[1]) > Math.abs(b[1]) ? x : b), null);
    return { gemessen: werte.length, von: this.stellen.length, passend, frueh, spaet, groesste: g && Math.abs(g[1]) > 10 ? { nr: g[0] + 1, meter: g[1] } : null };
  }
}

export type Bilanz = { gemessen: number; von: number; passend: number; frueh: number; spaet: number; groesste: { nr: number; meter: number } | null };

/** Kurze Rückmeldung nach der Runde (Deutsch oder Englisch). ort(nr) = Kurve hinter Bremspunkt nr: „vor Kurve 5“ sagt dem Fahrer mehr als
 *  „am 3. Bremspunkt“ */
export function bilanzSatz(b: Bilanz, en: boolean, ort: (nr: number) => BremsZiel | null = () => null): string {
  const g = b.groesste;
  if (en) {
    return `Braking points: ${b.passend} of ${b.gemessen} spot on${b.frueh ? `, ${b.frueh} too early` : ""}${b.spaet ? `, ${b.spaet} too late` : ""}.${
      g ? ` Biggest gap at braking point ${g.nr}: ${Math.abs(g.meter)} metres ${g.meter < 0 ? "too early" : "too late"}.` : ""}`;
  }
  if (b.passend === b.gemessen) return `Alle ${b.gemessen} Bremspunkte passen.`;
  const zahl = (n: number, wie: string) => (n ? `${n === 1 ? "einer" : n} ${wie}` : "");
  const liste = [zahl(b.passend, b.passend === 1 ? "passt" : "passen"), zahl(b.frueh, "zu früh"), zahl(b.spaet, "zu spät")].filter(Boolean).join(", ");
  const k = g ? ort(g.nr) : null;
  return `Bremspunkte: ${liste}.${g ? ` Am deutlichsten: ${k ? `vor ${k.de}` : `am ${g.nr}. Bremspunkt`}, ${wegAnsage(auf5(g.meter)).de} zu ${g.meter < 0 ? "früh" : "spät"}.` : ""}`;
}

// Funk-Befehl (Deutsch und Englisch) – wird VOR der KI ausgewertet (chat.ts „befehl“).
// Fund 29.11. (Oschersleben): „Schalte den Piepton bitte aus“ und „Ich möchte nicht mehr mit dir gemeinsam fahren“
// schalteten den Piepton EIN – erkannt wurde nur „Piepton aus“ direkt hintereinander. Jetzt: erst das Thema (Piepton,
// mitfahren, zusammen fahren, Bremspunkte), dann irgendwo im Satz ein „aus“-Wort → aus, sonst an.
const MITFAHR_THEMA = /piep\w*|\bbeep\w*|mitfahr\w*|fahr\w*\s+(eine\s+|ne\s+|einer\s+)?runde\s+mit|runde\s+zusammen|(zusammen|gemeinsam)\s*-?\s*(eine\s+|ne\s+)?(runde\s+)?fahr\w*|mit\s+(mir|dir)\s+(eine\s+|ne\s+)?(runde\s+)?(zusammen\s*|gemeinsam\s*)?fahr\w*|bremspunkt\w*|ride\s*-?\s*along|lap\s+together|(drive|do|ride)\s+(a\s+lap\s+)?with\s+me|braking\s+points?/i;
export const AUS_WORT = /\b(aus|ausschalten|ausmachen|abschalten|abstellen|ausstellen|beenden|beende|beendet|stopp?|stoppen|aufhören|nicht\s+mehr|kein\w*|genug|lass\s+(das|es)|ohne|off|disable|no\s+more|don'?t|do\s+not|enough|quit|end)\b|\bhör\w*\s+(\w+\s+){0,3}auf\b|\bhoer\w*\s+(\w+\s+){0,3}auf\b|\bstop\b|\bschluss\b/i;

/** „Fahr eine Runde mit mir“ → "an", „Piepton aus“ / „nicht mehr zusammen fahren“ → "aus", sonst null */
export function mitfahrBefehl(frage: string): "an" | "aus" | null {
  if (!MITFAHR_THEMA.test(frage)) return null;
  return AUS_WORT.test(frage) ? "aus" : "an";
}

// Ansagen beim Mitfahren per Funk: „Sag mir bei allen Kurven den Bremspunkt“, „nur die wichtigen Kurven“, „nur piepen“.
// Wird VOR mitfahrBefehl geprüft – „nur piepen, ohne Ansagen“ enthält „ohne“ und würde sonst den Piepton ausschalten.
// nur mit „piep“/„beep“ im Satz – „Keine Ansagen mehr“ allein soll den Piepton nicht einschalten
const NUR_PIEP = /nur\s+(noch\s+)?(den\s+)?(piep\w*|beep\w*)|(piep\w*|beep\w*)\s+(nur|only)|just\s+(the\s+)?beeps?|beeps?\s+only/i;
const ALLE_KURVEN = /(alle[nr]?|jede[nrm]?)\s+(den\s+)?(kurven?|bremspunkte?n?|bremszonen?)|every\s+(corner|turn|braking)|all\s+(the\s+)?(corners|turns|braking)/i;
const NUR_WICHTIG = /wichtig\w*\s+(kurven|stellen|bremspunkte)|nur\s+(da|dort|wo)\b.{0,20}(daneben|falsch|zu\s+fr(ü|ue)h|zu\s+sp(ä|ae)t)|important\s+(corners|turns|ones)|only\s+where/i;
const ANSAGE_KONTEXT = /brems|brak|ansag|sag\s+(mir|du)|tell\s+me|call|piep|beep|mitfahr|runde\s+mit|with\s+me/i;

/** Ansagen beim Mitfahren umstellen: "alle" Kurven, nur "wichtig"e (wo du eben daneben lagst), "aus" (nur Piepton);
 *  null = darum ging es nicht */
export function ansageModusBefehl(frage: string): AnsageModus | null {
  // Fragen („Wo bremse ich in allen Kurven zu spät?“) sind keine Befehle
  if (/^\s*(wo|wie|warum|wieso|weshalb|wann|welche\w*|where|why|how|when|which)\b/i.test(frage)) return null;
  if (NUR_PIEP.test(frage)) return "aus";
  if (!ANSAGE_KONTEXT.test(frage)) return null;
  if (ALLE_KURVEN.test(frage)) return "alle";
  if (NUR_WICHTIG.test(frage)) return "wichtig";
  return null;
}
