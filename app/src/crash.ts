// Crash und Schaden (Fund 28.11.: „mir sind zahlreiche Achsen durchgebrochen“, aber der Renningenieur wusste nichts –
// iRacing meldet die Reparaturzeit (PitRepairLeft) oft erst in der Box). Darum erkennt die App einen Einschlag selbst:
//  * harte Beschleunigungsspitze (LatAccel/LongAccel), die plötzlich kommt – Kurven und Bremsen bauen sich langsam auf,
//  * Tempo bricht innerhalb einer Viertelsekunde um mindestens 50 km/h ein (kein Auto bremst so),
//  * +4 Vorfallpunkte auf einmal (harter Kontakt).
// Danach fragt der Renningenieur mit einem fertigen Satz (ohne KI-Kosten) „Alles okay?“, und die KI bekommt den Einschlag
// zusammen mit Fleischball-Flagge und Motor-Warnungen mit, wenn man nach Schaden fragt.
import type { Probe } from "./typen.ts";
import { CRASH_VARIANTEN, waehle } from "./abwechslung.ts";
import { AusflugErkennung } from "./ausflug.ts";
import { istIracing, simName } from "./simulationen.ts";

const G = 9.81;
const SPITZE_G = 4.5; // so stark muss die Spitze sein …
const SPRUNG_G = 3; // … und so plötzlich kommen (gegenüber dem kleinsten Wert der letzten 0,15 s)
const EINBRUCH_KMH = 50; // Tempo-Einbruch in …
const EINBRUCH_S = 0.25; // … dieser Zeit
const RUHE_S = 8; // ein Crash ist ein Ereignis, auch wenn er mehrere Messpunkte dauert
const FLEISCHBALL = 0x0010_0000; // SessionFlags: schwarze Flagge mit orangem Punkt = Pflicht-Reparatur

export type Einschlag = {
  /** Sitzungszeit des Einschlags (s) */
  zeit: number;
  /** stärkste gemessene Beschleunigung (g) */
  g: number;
  tempoVorherKmh: number;
  /** Vorfallpunkte, die dabei dazukamen (iRacing: 4 = harter Kontakt) */
  vorfaelle: number;
};

type Punkt = { zeit: number; tempo: number; g: number | null };

export class CrashWaechter {
  private verlauf: Punkt[] = [];
  private vorfaelle: number | null = null;
  private vorfaelleSeit: { zeit: number; wert: number } | null = null;
  letzter: Einschlag | null = null;

  zuruecksetzen() {
    this.verlauf = [];
    this.vorfaelle = null;
    this.vorfaelleSeit = null;
    this.letzter = null;
  }

  /** Beschleunigung über die letzten 50 ms gemittelt (g) – so wie man den Einschlag spürt, ohne einzelne Messspitzen */
  private glatt(zeit: number): number | null {
    const w = this.verlauf.filter((x) => zeit - x.zeit <= 0.05 && x.g != null).map((x) => x.g as number);
    return w.length ? w.reduce((a, b) => a + b, 0) / w.length : null;
  }

  /** Einschlag, den iRacing selbst meldet (Vorfall „Kollision mit Wand/Auto“) – falls die Messung ihn nicht sah */
  melden(zeit: number, vorfaelle: number): Einschlag | null {
    if (this.letzter && zeit >= this.letzter.zeit && zeit - this.letzter.zeit < RUHE_S) {
      this.letzter.vorfaelle = Math.max(this.letzter.vorfaelle, vorfaelle);
      return null;
    }
    const tempo = Math.max(0, ...this.verlauf.map((x) => x.tempo));
    const g = Math.max(0, ...this.verlauf.map((x) => x.g ?? 0));
    this.letzter = { zeit, g: Math.round(g * 10) / 10, tempoVorherKmh: Math.round(tempo), vorfaelle };
    return this.letzter;
  }

  /** Neuer Messpunkt; gibt den Einschlag zurück, sobald einer erkannt ist (einmal je Ereignis) */
  aufnehmen(p: Probe): Einschlag | null {
    const zeit = p.zeit;
    if (zeit == null || !Number.isFinite(zeit)) return null;
    const vorher = this.verlauf.at(-1);
    if (vorher && (zeit < vorher.zeit || zeit - vorher.zeit > 1)) this.verlauf = []; // Sprung (Wiederholung, Neustart)
    const tempo = (p.tempo ?? 0) * 3.6;
    const g = p.querBeschl != null && p.laengsBeschl != null ? Math.hypot(p.querBeschl, p.laengsBeschl) / G : null;
    this.verlauf.push({ zeit, tempo, g });
    while (this.verlauf.length && zeit - this.verlauf[0].zeit > 0.5) this.verlauf.shift();

    // Vorfallpunkte: Zuwachs innerhalb von 2 s zählt zusammen
    let neueVorfaelle = 0;
    if (p.vorfaelle != null) {
      if (this.vorfaelle != null && p.vorfaelle > this.vorfaelle) {
        if (!this.vorfaelleSeit || zeit - this.vorfaelleSeit.zeit > 2) this.vorfaelleSeit = { zeit, wert: this.vorfaelle };
        neueVorfaelle = p.vorfaelle - this.vorfaelleSeit.wert;
      }
      this.vorfaelle = p.vorfaelle;
    }

    // Laufendes Ereignis: stärkste Spitze nachtragen, sonst nichts Neues. Fund 29.11.: Der Fahrer meinte „vor 4 Sekunden“,
    // gesagt wurde „vor 12“ – gezählt wurde ab dem ersten Ausschlag (Wegrutschen), nicht ab dem Einschlag in die Wand.
    // Jetzt zählt der letzte harte Treffer des Ereignisses; die Stärke ist über 50 ms gemittelt (einzelne Messspitzen
    // von iRacing ergaben sonst über 100 g).
    if (this.letzter && zeit - this.letzter.zeit < RUHE_S) {
      const gl = this.glatt(zeit);
      if (gl != null && gl >= SPITZE_G && gl >= this.letzter.g * 0.6 && zeit - this.letzter.zeit >= 0.3) this.letzter.zeit = zeit;
      if (gl != null && zeit - this.letzter.zeit < 1) this.letzter.g = Math.max(this.letzter.g, Math.round(gl * 10) / 10);
      if (neueVorfaelle > this.letzter.vorfaelle) this.letzter.vorfaelle = neueVorfaelle;
      return null;
    }
    if (this.letzter && zeit < this.letzter.zeit) this.letzter = null; // Sitzung neu

    // Nur im Auto auf der Strecke oder daneben – nicht im Stand in der Box, nicht beim Abschleppen/Zurücksetzen
    const imAuto = p.aufStrecke !== false && p.inBox !== true && p.lage !== -1 && p.lage !== 1;
    if (!imAuto) return null;

    const juengst = this.verlauf.filter((x) => zeit - x.zeit <= 0.15 && x.g != null).map((x) => x.g as number);
    const spitze = g != null && g >= SPITZE_G && juengst.length > 1 && g - Math.min(...juengst) >= SPRUNG_G;
    const fenster = this.verlauf.filter((x) => zeit - x.zeit <= EINBRUCH_S);
    const vorherMax = Math.max(...fenster.map((x) => x.tempo));
    const einbruch = fenster.length > 2 && vorherMax - tempo >= EINBRUCH_KMH;
    const kontakt = neueVorfaelle >= 4;
    if (!spitze && !einbruch && !kontakt) return null;

    const tempoVorher = Math.max(...this.verlauf.map((x) => x.tempo));
    const staerke = Math.max(this.glatt(zeit) ?? 0, einbruch ? (vorherMax - tempo) / 3.6 / EINBRUCH_S / G : 0);
    this.letzter = { zeit, g: Math.round(staerke * 10) / 10, tempoVorherKmh: Math.round(tempoVorher), vorfaelle: Math.max(0, neueVorfaelle) };
    return this.letzter;
  }
}

/** Wie lange ist der Einschlag her – in Worten, mit etwas Abwechslung */
export function wannText(vorS: number, zufall: () => number = Math.random): string {
  if (vorS <= 10) return waehle("wann-eben", ["gerade eben", "eben gerade", "unmittelbar eben"], zufall);
  if (vorS <= 25) return waehle("wann-paar", ["vor ein paar Sekunden", "vor wenigen Sekunden"], zufall);
  if (vorS <= 50) return "vor etwa einer halben Minute";
  if (vorS <= 90) return "vor etwa einer Minute";
  return `vor etwa ${Math.round(vorS / 60)} Minuten`;
}

/** Schaden für den Renningenieur: Reparaturzeit (falls iRacing sie schon meldet), Fleischball, Motor-Warnungen und
 *  der letzte Einschlag. null = keine Angaben (Simulation liefert nichts). */
export function schadenBild(p: Probe | null, einschlag: Einschlag | null, jetzt: number | null, aus: Auswirkung | null = null): Record<string, unknown> | string | null {
  if (!p) return null;
  const pflicht = Math.round(p.reparatur ?? 0);
  const optional = Math.round(p.reparaturOptional ?? 0);
  const fleischball = p.flaggen != null && (p.flaggen & FLEISCHBALL) !== 0;
  const w = p.motorWarnung ?? 0;
  // Fund 29.11. (Monza): Bei stehendem Motor (Garage, Box, abgewürgt) meldet iRacing immer Benzin- und Öldruck –
  // das ist kein Schaden. Druck-Warnungen zählen nur bei laufendem Motor, und nichts, solange das Auto nicht auf der Strecke ist.
  const motorLaeuft = (w & 0x08) === 0 && (p.drehzahl == null || p.drehzahl >= 500);
  const imAuto = p.lage !== -1;
  const warnungen = !imAuto ? [] : [
    w & 0x01 ? "Wassertemperatur" : null,
    motorLaeuft && w & 0x02 ? "Benzindruck" : null,
    motorLaeuft && w & 0x04 ? "Öldruck" : null,
    w & 0x40 ? "Öltemperatur" : null,
  ].filter((x): x is string => Boolean(x));
  const vor = einschlag && jetzt != null && jetzt >= einschlag.zeit ? Math.round(jetzt - einschlag.zeit) : null;
  // „wann“ als Wort (Wunsch 29.11.: „unmittelbar eben“ statt einer Sekundenzahl, die bis zur Antwort schon nicht mehr stimmt)
  const einschlagText = einschlag && vor != null && vor <= 20 * 60
    ? { wann: wannText(vor), vor_s: vor, staerke_g: einschlag.g, tempo_vorher_kmh: einschlag.tempoVorherKmh, vorfallpunkte_dazu: einschlag.vorfaelle }
    : null;
  const hoehe = fahrhoeheText(aus?.fahrhoeheMm);
  const spuerbar = aus && (aus.lenkungSchiefGrad != null || aus.topspeedJetztKmh != null || hoehe)
    ? {
        ...(aus.lenkungSchiefGrad != null ? { lenkrad_auf_geraden_schief_grad: aus.lenkungSchiefGrad } : {}),
        ...(aus.topspeedJetztKmh != null ? { topspeed_vorher_kmh: aus.topspeedVorherKmh, topspeed_jetzt_kmh: aus.topspeedJetztKmh } : {}),
        ...(hoehe ? { fahrhoehe_anders_mm: hoehe } : {}),
      }
    : null;
  const laeuft = aus?.messung && (!aus.messung.lenkung || !aus.messung.topspeed)
    ? `Auswirkung am Auto wird noch gemessen: ${[!aus.messung.lenkung ? "Lenkung nach ein paar Sekunden Vollgas geradeaus" : null, !aus.messung.topspeed ? "Topspeed nach der nächsten ganzen Runde" : null].filter(Boolean).join(", ")}`
    : null;
  const nichts = pflicht <= 0 && optional <= 0 && !fleischball && !warnungen.length && !einschlagText && !spuerbar && !laeuft;
  if (nichts) {
    const bekannt = p.reparatur != null || p.flaggen != null || p.motorWarnung != null;
    return bekannt ? "kein Schaden gemeldet und kein Einschlag gemessen" : null;
  }
  return {
    ...(pflicht > 0 ? { pflicht_reparatur_s: pflicht } : {}),
    ...(optional > 0 ? { optionale_reparatur_s: optional } : {}),
    ...(fleischball ? { fleischball_flagge: "Pflicht-Reparatur: sofort an die Box" } : {}),
    ...(warnungen.length ? { motor_warnungen: warnungen } : {}),
    ...(einschlagText ? { letzter_einschlag: einschlagText } : {}),
    ...(spuerbar ? { am_auto_gemessen: spuerbar } : {}),
    ...(laeuft ? { messung_laeuft: laeuft } : {}),
    hinweis: `${istIracing() ? "iRacing zeigt die genaue Reparaturzeit oft erst in der Box." : `${simName()} nennt keine Reparaturzeit.`} Nach einem harten Einschlag ist Schaden an Aufhängung oder Lenkung wahrscheinlich.`,
  };
}

/** „Alles okay?“ nach einem Einschlag – fertige Sätze, ohne KI (28 Sprachen wie der Spotter) */
export const CRASH_SAETZE: Record<string, string> = {
  de: "Alles okay bei dir? Das war ein harter Einschlag. Wenn das Auto zieht oder sich komisch anfühlt, komm an die Box.",
  en: "You okay? That was a big hit. If the car pulls or feels wrong, bring it into the pits.",
  es: "¿Estás bien? Ha sido un golpe fuerte. Si el coche tira hacia un lado o se siente raro, entra en boxes.",
  fr: "Ça va ? C'était un gros choc. Si la voiture tire ou se comporte bizarrement, rentre aux stands.",
  pt: "Estás bem? Foi uma pancada forte. Se o carro puxar ou estiver estranho, vem às boxes.",
  it: "Tutto bene? È stato un colpo forte. Se la macchina tira o sembra strana, rientra ai box.",
  nl: "Alles goed? Dat was een flinke klap. Als de auto trekt of raar aanvoelt, kom dan naar de pits.",
  pl: "Wszystko w porządku? To było mocne uderzenie. Jeśli auto ściąga albo dziwnie się prowadzi, zjedź do boksu.",
  tr: "İyi misin? Sert bir darbeydi. Araç çekiyorsa ya da garip hissettiriyorsa pite gel.",
  ru: "Ты в порядке? Это был сильный удар. Если машину уводит или она ведёт себя странно, заезжай в боксы.",
  zh: "你还好吗？刚才撞得很重。如果赛车跑偏或感觉不对，就进维修区。",
  ja: "大丈夫？かなり強くぶつかったね。車が流れたり違和感があったら、ピットに入って。",
  uk: "Ти в порядку? Це був сильний удар. Якщо машину веде вбік або вона поводиться дивно, заїжджай у бокси.",
  sv: "Är du okej? Det var en rejäl smäll. Om bilen drar eller känns konstig, kör in i depån.",
  da: "Er du okay? Det var et hårdt slag. Hvis bilen trækker eller føles mærkelig, så kør i pit.",
  fi: "Oletko kunnossa? Se oli kova isku. Jos auto vetää sivulle tai tuntuu oudolta, tule varikolle.",
  cs: "Jsi v pořádku? To byla tvrdá rána. Jestli auto táhne nebo se chová divně, zajeď do boxů.",
  sk: "Si v poriadku? To bol tvrdý náraz. Ak auto ťahá alebo sa správa divne, zíď do boxov.",
  sl: "Si v redu? To je bil močan udarec. Če avto vleče ali se čudno obnaša, pridi v bokse.",
  hr: "Jesi li dobro? To je bio jak udarac. Ako auto vuče ili se čudno ponaša, dođi u boks.",
  hu: "Minden rendben? Ez kemény ütközés volt. Ha húz az autó vagy furcsán viselkedik, gyere be a boxba.",
  ro: "Ești bine? A fost un impact puternic. Dacă mașina trage sau se simte ciudat, intră la boxe.",
  bg: "Добре ли си? Това беше силен удар. Ако колата дърпа или се държи странно, влез в бокса.",
  el: "Είσαι καλά; Ήταν δυνατό χτύπημα. Αν το αυτοκίνητο τραβάει ή φέρεται περίεργα, μπες στα πιτ.",
  et: "Kas kõik on korras? See oli kõva löök. Kui auto tõmbab või tundub imelik, tule boksi.",
  lv: "Vai viss kārtībā? Tas bija spēcīgs trieciens. Ja mašīna velk uz sāniem vai jūtas dīvaini, iebrauc boksos.",
  lt: "Ar viskas gerai? Tai buvo stiprus smūgis. Jei automobilis traukia ar elgiasi keistai, užsuk į boksus.",
  mt: "Kollox sew? Dik kienet daqqa qawwija. Jekk il-karozza tiġbed jew tħossha stramba, idħol fil-pits.",
};
/** Deutsch und Englisch mit mehreren Fassungen (abwechslung.ts), die übrigen Sprachen mit ihrem Satz */
export const crashSatz = (sprache: string) =>
  sprache === "de" || sprache === "en" ? waehle(`crash-${sprache}`, CRASH_VARIANTEN[sprache]) : CRASH_SAETZE[sprache] ?? CRASH_SAETZE.de;

// ---------------------------------------------------------------- Schaden aus dem Fahrverhalten (Fund 28./29.11.)
// iRacing gibt Apps während der Fahrt keinen Schadenswert (auch Crew Chief & Co. bekommen keinen) – die Reparaturzeit
// (PitRepairLeft) meist erst in der Box. Was man im Fahren MESSEN kann: Nach einem Einschlag steht das Lenkrad auf
// Geraden schief (Spur/Aufhängung verbogen), die Fahrhöhe einer Ecke ändert sich (Rad/Aufhängung/Reifen) und der
// Topspeed fällt (Aero, Motor). Das misst die App selbst und vergleicht mit der Zeit vor dem Einschlag.

const GERADE_TEMPO = 27; // m/s (~100 km/h)
const GERADE_QUER = 1.5; // m/s² – kaum Querkraft
const LENK_FENSTER = 900; // Messpunkte (~15 s Geradeaus-Fahrt bei 60 Hz)
const ECKEN_NAMEN = { de: ["vorne links", "vorne rechts", "hinten links", "hinten rechts"], en: ["front left", "front right", "rear left", "rear right"] };

export type Auswirkung = {
  lenkungSchiefGrad: number | null; topspeedVorherKmh: number | null; topspeedJetztKmh: number | null; ausfluege: number;
  /** Fahrhöhe nach dem Einschlag gegenüber vorher in mm je Ecke (VL, VR, HL, HR); null = unauffällig oder keine Daten */
  fahrhoeheMm?: Array<number | null> | null;
  /** nach einem Einschlag: was schon gemessen ist (null = kein Einschlag) */
  messung: { lenkung: boolean; topspeed: boolean } | null;
};

type Summe = { s: number; n: number };
const leer4 = (): Summe[] => [0, 0, 0, 0].map(() => ({ s: 0, n: 0 }));

export class Fahrverhalten {
  private vorCrash: number[] = []; // Lenkwinkel geradeaus vor dem Einschlag (rad)
  private nachCrash: number[] = [];
  private hoeheVor = leer4(); // Fahrhöhe je Ecke auf Geraden (Meter, Summe und Anzahl)
  private hoeheNach = leer4();
  // Topspeed (Fund 29.11. Oschersleben: „34 km/h weniger“, obwohl nichts kaputt war): verglichen wird der typische
  // Höchstwert ganzer Runden vor dem Einschlag (Median, also ohne einzelne Windschatten-Runde) mit der ersten GANZEN
  // Runde danach – nicht mit dem Reststück der Unfallrunde
  private topListe: number[] = []; // Höchsttempo je ganzer Runde vor dem Einschlag (m/s), die letzten 5
  private topRunde = 0; // höchstes Tempo in der laufenden Runde
  private topLetzte: number | null = null; // höchstes Tempo der letzten ganzen Runde nach dem Einschlag
  private crash = false;
  private crashRunde: number | null = null;
  private runde: number | null = null;
  // Ausflüge wie iRacing zählen (ausflug.ts, Fund 29.11. Monza: kurzes Flackern am Randstein ist kein Ausflug)
  private readonly ausflug = new AusflugErkennung<null>();
  ausfluege = 0;

  zuruecksetzen() {
    this.vorCrash = [];
    this.nachCrash = [];
    this.hoeheVor = leer4();
    this.hoeheNach = leer4();
    this.topListe = [];
    this.topRunde = 0;
    this.topLetzte = null;
    this.crash = false;
    this.crashRunde = null;
    this.runde = null;
    this.ausflug.zuruecksetzen();
    this.ausfluege = 0;
  }

  /** Gab es einen Einschlag, dessen Auswirkung gemessen wird? */
  get nachEinschlag(): boolean {
    return this.crash;
  }

  /** Auto ist wieder heil (Reparatur, Garage, Abschleppen): „nachher“-Messung verwerfen, Grundwerte des Autos behalten */
  repariert() {
    this.crash = false;
    this.crashRunde = null;
    this.nachCrash = [];
    this.hoeheNach = leer4();
    this.topRunde = 0;
    this.topLetzte = null;
  }

  /** Einschlag erkannt: ab jetzt wird „nachher“ gemessen (Topspeed erst ab der nächsten ganzen Runde) */
  einschlag() {
    this.crash = true;
    this.crashRunde = this.runde;
    this.nachCrash = [];
    this.hoeheNach = leer4();
    this.topRunde = 0;
    this.topLetzte = null;
  }

  aufnehmen(p: Probe): void {
    // eigene Zählung der Ausflüge neben die Strecke: mit X von iRacing oder (ohne X-Zählung) ab 2 s neben der Strecke
    if (p.zeit != null && Number.isFinite(p.zeit)) {
      if (p.lage === -1) this.ausflug.abbrechen();
      else {
        const w = this.ausflug.aufnehmen(p.zeit, p.lage, p.vorfaelle, null);
        if (w?.art === "neben_strecke" && w.erste) this.ausfluege++;
      }
    }
    if (p.inBox || p.aufStrecke === false) return;
    const v = p.tempo ?? 0;
    if (p.runde != null && p.runde !== this.runde) {
      if (this.runde != null && this.topRunde > 0) {
        if (!this.crash) {
          this.topListe.push(this.topRunde);
          if (this.topListe.length > 5) this.topListe.shift();
        } else if (this.crashRunde == null || this.runde > this.crashRunde) this.topLetzte = this.topRunde;
      }
      this.topRunde = 0;
      this.runde = p.runde;
    }
    this.topRunde = Math.max(this.topRunde, v);
    const geradeaus = v > GERADE_TEMPO && p.querBeschl != null && Math.abs(p.querBeschl) < GERADE_QUER
      && (p.gas ?? 0) > 0.8 && (p.bremse ?? 0) < 0.05 && p.lenkung != null && Math.abs(p.lenkung) < 0.5;
    if (!geradeaus) return;
    (p.fahrhoehe ?? []).forEach((h, i) => {
      if (h == null || i > 3) return;
      const z = (this.crash ? this.hoeheNach : this.hoeheVor)[i];
      if (z.n < 5000) { z.s += h; z.n++; }
    });
    const ziel = this.crash ? this.nachCrash : this.vorCrash;
    ziel.push(p.lenkung as number);
    if (ziel.length > LENK_FENSTER) ziel.shift();
  }

  /** Was man am Auto merkt; null-Werte = (noch) nichts Auffälliges oder zu wenig Daten */
  auswirkung(): Auswirkung {
    const mittel = (w: number[]) => w.reduce((a, b) => a + b, 0) / w.length;
    let schief: number | null = null;
    if (this.crash && this.nachCrash.length >= 120) {
      const basis = this.vorCrash.length >= 120 ? mittel(this.vorCrash) : 0;
      const grad = ((mittel(this.nachCrash) - basis) * 180) / Math.PI;
      if (Math.abs(grad) >= 2) schief = Math.round(Math.abs(grad) * 10) / 10;
    }
    const sortiert = [...this.topListe].sort((a, b) => a - b);
    const median = sortiert.length ? sortiert[Math.floor(sortiert.length / 2)] : null;
    const vorher = median != null && median > 0 ? Math.round(median * 3.6) : null;
    const jetzt = this.topLetzte != null ? Math.round(this.topLetzte * 3.6) : null;
    // spürbar: mindestens 4 % bzw. 6 km/h (Windschatten macht schon ein paar km/h aus)
    const verlust = vorher != null && jetzt != null && vorher - jetzt >= Math.max(6, vorher * 0.04);
    // Fahrhöhe: mindestens 8 mm Unterschied an einer Ecke (je 120 Messpunkte vorher und nachher)
    const hoehen = this.crash
      ? this.hoeheVor.map((a, i) => {
          const b = this.hoeheNach[i];
          if (a.n < 120 || b.n < 120) return null;
          const mm = Math.round((b.s / b.n - a.s / a.n) * 1000);
          return Math.abs(mm) >= 8 ? mm : null;
        })
      : null;
    return {
      lenkungSchiefGrad: schief, topspeedVorherKmh: verlust ? vorher : null, topspeedJetztKmh: verlust ? jetzt : null, ausfluege: this.ausfluege,
      fahrhoeheMm: hoehen && hoehen.some((x) => x != null) ? hoehen : null,
      messung: this.crash ? { lenkung: this.nachCrash.length >= 120, topspeed: this.topLetzte != null } : null,
    };
  }
}

/** Schaden, mit dem man nicht weiterfahren sollte (Fund 07.12.: Rad verloren – die Strategie sagte trotzdem „kein Stopp
 *  nötig“). Für die Box-Pflicht (strategie.ts); Grenzen bewusst höher als bei der Schaden-Ansage: Fahrhöhe einer Ecke
 *  ≥ 15 mm anders, iRacing meldet ≥ 30 s Pflicht-Reparatur, Lenkrad ≥ 5° schief oder ≥ 15 km/h Topspeed weniger. */
export function schwererSchaden(a: Auswirkung | null, pflichtReparaturS: number | null | undefined): { de: string; en: string } | null {
  const ecken = (a?.fahrhoeheMm ?? []).map((x, i) => ({ x, i })).filter((q): q is { x: number; i: number } => q.x != null && Math.abs(q.x) >= 15);
  if (ecken.length) {
    const e = ecken.reduce((m, q) => (Math.abs(q.x) > Math.abs(m.x) ? q : m));
    const mm = Math.abs(e.x);
    return {
      de: `Die Fahrhöhe ${ECKEN_NAMEN.de[e.i]} ist ${mm} Millimeter ${e.x < 0 ? "tiefer" : "höher"} als vorher, Rad oder Aufhängung sind kaputt`,
      en: `ride height ${ECKEN_NAMEN.en[e.i]} is ${mm} mm ${e.x < 0 ? "lower" : "higher"} than before, wheel or suspension is broken`,
    };
  }
  const reparatur = Math.round(pflichtReparaturS ?? 0);
  if (reparatur >= 30) return { de: `iRacing meldet ${reparatur} Sekunden Pflicht-Reparatur`, en: `iRacing shows ${reparatur} seconds of mandatory repairs` };
  if (a?.lenkungSchiefGrad != null && Math.abs(a.lenkungSchiefGrad) >= 5) {
    const g = Math.abs(a.lenkungSchiefGrad);
    return { de: `Dein Lenkrad steht auf den Geraden ${String(g).replace(".", ",")} Grad schief, die Aufhängung ist verbogen`, en: `your steering is ${g} degrees off centre on the straights, the suspension is bent` };
  }
  if (a?.topspeedVorherKmh != null && a.topspeedJetztKmh != null && a.topspeedVorherKmh - a.topspeedJetztKmh >= 15) {
    const d = a.topspeedVorherKmh - a.topspeedJetztKmh;
    return { de: `Dir fehlen ${d} km/h Topspeed`, en: `you've lost ${d} km/h of top speed` };
  }
  return null;
}

/** Fahrhöhen-Abweichung für die KI: { vorne_links: -14, … } */
export function fahrhoeheText(mm: Array<number | null> | null | undefined): Record<string, number> | null {
  if (!mm) return null;
  const namen = ["vorne_links", "vorne_rechts", "hinten_links", "hinten_rechts"];
  const r: Record<string, number> = {};
  mm.forEach((x, i) => { if (x != null) r[namen[i]] = x; });
  return Object.keys(r).length ? r : null;
}

/** Nach einem Einschlag das Messergebnis von selbst ansagen (wie der Crew Chief in iRacing: „aero damage is slowing
 *  you“) – jedes Ergebnis einmal; gesagt merkt sich, was schon angesagt ist. Deutsch oder Englisch. */
export function schadenMeldung(a: Auswirkung, gesagt: Set<string>, en: boolean): string | null {
  if (!a.messung) return null;
  const hoehe = a.fahrhoeheMm;
  if (hoehe && !gesagt.has("hoehe")) {
    gesagt.add("hoehe");
    let i = 0;
    hoehe.forEach((x, j) => { if (x != null && (hoehe[i] == null || Math.abs(x) > Math.abs(hoehe[i] as number))) i = j; });
    const mm = hoehe[i] as number;
    const ecke = (en ? ECKEN_NAMEN.en : ECKEN_NAMEN.de)[i];
    return en ? `Damage check: ride height ${ecke} is ${Math.abs(mm)} mm ${mm < 0 ? "lower" : "higher"} than before – suspension or tyre damage. I would box.`
      : `Schaden-Check: Die Fahrhöhe ${ecke} ist ${Math.abs(mm)} Millimeter ${mm < 0 ? "tiefer" : "höher"} als vorher – Aufhängung oder Reifen sind beschädigt. Ich würde reinkommen.`;
  }
  if (a.lenkungSchiefGrad != null && !gesagt.has("lenkung")) {
    gesagt.add("lenkung");
    const g = String(a.lenkungSchiefGrad).replace(".", en ? "." : ",");
    return en ? `Damage check: on the straights your steering is ${g} degrees off centre – the alignment is bent, the car will pull. If it gets worse, box.`
      : `Schaden-Check: Auf den Geraden steht dein Lenkrad ${g} Grad schief – Spur oder Aufhängung sind verbogen, das Auto zieht. Wird es schlimmer, komm an die Box.`;
  }
  if (a.topspeedJetztKmh != null && a.topspeedVorherKmh != null && !gesagt.has("topspeed")) {
    gesagt.add("topspeed");
    const d = a.topspeedVorherKmh - a.topspeedJetztKmh;
    return en ? `Damage check: you have lost about ${d} km/h of top speed (${a.topspeedJetztKmh} instead of ${a.topspeedVorherKmh}) – probably aero or engine damage.`
      : `Schaden-Check: Dir fehlen etwa ${d} km/h Topspeed (${a.topspeedJetztKmh} statt ${a.topspeedVorherKmh}) – wahrscheinlich Aero- oder Motorschaden.`;
  }
  if (a.messung.lenkung && a.messung.topspeed && a.lenkungSchiefGrad == null && a.topspeedJetztKmh == null && !hoehe && !gesagt.has("ok")) {
    gesagt.add("ok");
    return en ? "Good news: after the hit I can't measure anything wrong with the car – steering straight, top speed as before."
      : "Gute Nachricht: Nach dem Einschlag messe ich am Auto nichts Auffälliges – Lenkung gerade, Topspeed wie vorher.";
  }
  return null;
}

// ---------------------------------------------------------------- X je Vorfall (Fund 29.11.: X stimmten nicht)
// iRacing meldet jeden Vorfall in „PlayerIncidents“: unteres Byte die Art, oberes Byte die X-Stufe. Die App zählt
// mit – als weitere Quelle neben den Zählern, die iRacing nicht in jeder Sitzungsart füllt.
export type Vorfall = { art: number; x: number; text: string };
const VORFALL_ART: Record<number, string> = { 1: "Kontrolle verloren", 2: "neben der Strecke", 4: "Kontakt mit der Wand", 5: "Einschlag in die Wand", 7: "Kontakt mit einem Auto", 8: "Kollision mit einem Auto" };
const X_STUFE: Record<number, number> = { 1: 0, 2: 1, 3: 2, 4: 4 };

export class VorfallZaehler {
  private vorher = 0;
  summe = 0;
  liste: Vorfall[] = [];

  zuruecksetzen() {
    this.vorher = 0;
    this.summe = 0;
    this.liste = [];
  }

  /** neuer Wert von PlayerIncidents; gibt den Vorfall zurück, wenn ein neuer gemeldet wurde */
  aufnehmen(log: number | null | undefined): Vorfall | null {
    if (log == null || !Number.isFinite(log) || log === this.vorher) return null;
    this.vorher = log;
    const art = log & 0xff, stufe = (log >> 8) & 0xff;
    // „läuft noch“ (3, 6) und leere Meldungen nicht doppelt zählen. Fund 25.12. (echte Fahrten): iRacing nennt meistens nur die Art,
    // ohne X – dann zählt der Vorfall mit 0 X (die X stehen in eigenen Zählern), aber ein Einschlag wird trotzdem bemerkt
    if (!art || art === 3 || art === 6) return null;
    const v = { art, x: X_STUFE[stufe] ?? 0, text: VORFALL_ART[art] ?? "Vorfall" };
    this.summe += v.x;
    this.liste.push(v);
    if (this.liste.length > 50) this.liste.shift();
    return v;
  }
}
