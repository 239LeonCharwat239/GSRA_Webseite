// Strategievorschläge (Wunsch 27.–29.11.): Wie viele Stopps, wann das Box-Fenster offen ist, ob Sprit sparen einen Stopp
// spart und wo du nach dem Stopp wieder rauskommst. Gerechnet aus deinem Verbrauch, der Restzeit bzw. den Restrunden,
// der Tankgröße und dem gemessenen Zeitverlust deiner Stopps – ohne KI, sofort. Sätze auf Deutsch oder Englisch.
import { spritBisZiel, type BoxLage } from "./boxenfunk.ts";

export type StrategieLage = BoxLage & { runde: number | null };

export type Plan = {
  /** Runden bis zur Zielflagge (ab jetzt, mit Bruchteil) */
  runden: number;
  /** fehlende Liter bis ins Ziel (inkl. halber Runde Reserve) */
  fehlt: number;
  stopps: number;
  /** erster Stopp: frühestens / spätestens am Ende dieser Runde (Rundennummern) */
  fensterVon: number | null;
  fensterBis: number | null;
  /** Liter beim (ersten) Stopp */
  liter: number | null;
  /** ohne Stopp ins Ziel: so viel pro Runde sparen (nur wenn höchstens 12 %) */
  sparenL: number | null;
  sparenProzent: number | null;
  /** Sparen lohnt sich, solange es pro Runde weniger kostet als dieser Wert (Stopp-Verlust / Runden) */
  sparenGrenzeS: number | null;
  /** deine letzte Runde (Rundennummer) – danach ist Schluss */
  zielRunde?: number | null;
  /** Für einen Stopp ist es zu spät (letzte Runde läuft): nur noch sparen. Fund 29.11. (Oschersleben): In der letzten
   *  Runde kam „Diese Runde musst du rein“, obwohl danach das Rennen vorbei war. */
  zuSpaet?: boolean;
  /** bei zuSpaet: so viele Liter fehlen ohne Reserve bis ins Ziel (≤ 0 = es reicht knapp) */
  fehltOhneReserve?: number | null;
};

const RESERVE = 0.5; // Runden

export function planen(l: StrategieLage): Plan | null {
  const b = spritBisZiel(l);
  const v = l.verbrauch;
  if (!b || !v || v <= 0 || l.sprit == null || l.runde == null) return null;
  const s = l.sprit;
  const d0 = 1 - Math.min(1, Math.max(0, l.anteil ?? 0)); // bis zum Ende der laufenden Runde
  const zielRunde = l.runde + Math.max(0, Math.round(b.runden - d0));
  if (b.fehlt <= 0) return { runden: b.runden, fehlt: 0, stopps: 0, fensterVon: null, fensterBis: null, liter: null, sparenL: null, sparenProzent: null, sparenGrenzeS: null, zielRunde };
  // Letzte Runde: ein Stopp bringt nichts mehr – ehrlich sagen, wie viel fehlt, und sparen
  if (zielRunde <= l.runde) {
    const fehltOhneReserve = Math.round((b.runden * v - s) * 10) / 10;
    const noetig = b.runden > 0 ? s / b.runden : 0;
    const spar = v - noetig;
    return {
      runden: b.runden, fehlt: b.fehlt, stopps: 0, fensterVon: null, fensterBis: null, liter: null,
      sparenL: spar > 0 ? Math.round(spar * 100) / 100 : null, sparenProzent: spar > 0 ? Math.round((spar / v) * 100) : null,
      sparenGrenzeS: null, zielRunde, zuSpaet: true, fehltOhneReserve,
    };
  }
  const tank = l.tank;
  const nachfuellbar = tank ? Math.max(1, tank - RESERVE * v) : Infinity;
  const stopps = Math.max(1, Math.ceil(b.fehlt / nachfuellbar));
  // spätestens: bis dahin reicht der Sprit (mit Reserve) – und nie in der letzten Runde (danach ist Schluss);
  // frühestens: danach passt der Rest in den Tank (nur bei 1 Stopp)
  const kMax = Math.floor((s - RESERVE * v) / v - d0);
  const kMin = stopps === 1 && tank ? Math.ceil(b.runden + RESERVE - tank / v - d0) : 0;
  const fensterBis = Math.min(zielRunde - 1, l.runde + Math.max(0, kMax));
  const fensterVon = Math.min(fensterBis, l.runde + Math.max(0, kMin));
  const liter = Math.min(b.fehlt, Number.isFinite(nachfuellbar) ? Math.floor(nachfuellbar) : b.fehlt);
  // Ohne Stopp: nötiger Verbrauch pro Runde, damit es mit Reserve reicht
  let sparenL: number | null = null, sparenProzent: number | null = null;
  if (stopps === 1) {
    const noetig = s / (b.runden + RESERVE);
    const spar = v - noetig;
    if (spar > 0 && spar / v <= 0.12) {
      sparenL = Math.round(spar * 100) / 100;
      sparenProzent = Math.round((spar / v) * 100);
    }
  }
  const sparenGrenzeS = sparenL != null && l.boxVerlust != null && b.runden > 0 ? Math.round((l.boxVerlust / b.runden) * 10) / 10 : null;
  return { runden: b.runden, fehlt: b.fehlt, stopps, fensterVon, fensterBis, liter, sparenL, sparenProzent, sparenGrenzeS, zielRunde };
}

export type Hintermann = { name: string; abstand: number };

/** Wo kommst du nach dem Stopp wieder raus? Abstände zu den Autos hinter dir in Sekunden */
export function wiedereinstieg(platz: number | null, hinter: Hintermann[], verlust: number | null): { platz: number; vor: Hintermann | null; hinter: Hintermann | null } | null {
  if (platz == null || verlust == null || verlust <= 0) return null;
  const sortiert = [...hinter].filter((h) => Number.isFinite(h.abstand) && h.abstand > 0).sort((a, b) => a.abstand - b.abstand);
  const davor = sortiert.filter((h) => h.abstand < verlust);
  const danach = sortiert.find((h) => h.abstand >= verlust) ?? null;
  return { platz: platz + davor.length, vor: davor.at(-1) ?? null, hinter: danach };
}

const z = (x: number, en: boolean) => (en ? String(x) : String(x).replace(".", ","));

/** Der Plan in einem Satz */
export function planSatz(p: Plan, en: boolean): string {
  if (p.zuSpaet) {
    const f = p.fehltOhneReserve ?? 0;
    if (f <= 0) return en ? "Fuel is very tight but should just last – no risks now, and lift a little early before the last braking zones." : "Der Sprit wird ganz knapp, sollte aber reichen – keine Risiken mehr, und vor den letzten Bremspunkten etwas früher vom Gas.";
    const p2 = p.sparenProzent;
    const wie = en ? "lift early before every braking point and coast" : "früher vom Gas vor jedem Bremspunkt und rollen lassen";
    const kaum = p2 != null && p2 > 30 ? (en ? " That will be very hard." : " Das wird sehr schwer.") : "";
    return en
      ? `Too late for a stop now, you're about ${z(f, true)} litres short. Save all you can: ${wie}${p2 != null ? `, ${p2} % less per lap` : ""}.${kaum}`
      : `Für einen Stopp ist es zu spät, bis ins Ziel fehlen etwa ${z(f, false)} Liter. Spar jetzt: ${wie}${p2 != null ? `, ${p2} % weniger pro Runde` : ""}.${kaum}`;
  }
  if (p.stopps === 0) return en ? "Strategy: your fuel lasts to the flag – no stop needed." : "Strategie: Dein Sprit reicht bis ins Ziel – kein Stopp nötig.";
  const fenster = p.fensterVon != null && p.fensterBis != null
    ? p.fensterVon === p.fensterBis
      ? (en ? `box at the end of lap ${p.fensterBis}` : `Box am Ende von Runde ${p.fensterBis}`)
      : (en ? `pit window laps ${p.fensterVon} to ${p.fensterBis}` : `Box-Fenster Runde ${p.fensterVon} bis ${p.fensterBis}`)
    : "";
  const teil = p.stopps === 1
    ? (en ? `Strategy: one stop, ${fenster}, about ${p.liter} litres.` : `Strategie: ein Stopp, ${fenster}, etwa ${p.liter} Liter.`)
    : (en ? `Strategy: ${p.stopps} stops – first one at the latest at the end of lap ${p.fensterBis}.` : `Strategie: ${p.stopps} Stopps – der erste spätestens am Ende von Runde ${p.fensterBis}.`);
  const sparen = p.sparenL != null
    ? en
      ? ` Or save ${z(p.sparenL, true)} litres per lap (${p.sparenProzent} %) and run to the end without stopping${p.sparenGrenzeS != null ? ` – worth it as long as it costs you less than ${z(p.sparenGrenzeS, true)} seconds per lap` : ""}.`
      : ` Oder du sparst ${z(p.sparenL, false)} Liter pro Runde (${p.sparenProzent} %) und kommst ohne Stopp durch${p.sparenGrenzeS != null ? ` – lohnt sich, solange es dich weniger als ${z(p.sparenGrenzeS, false)} Sekunden pro Runde kostet` : ""}.`
    : "";
  return `${teil}${sparen}`;
}

export function wiedereinstiegSatz(w: NonNullable<ReturnType<typeof wiedereinstieg>>, en: boolean): string {
  const nach = w.hinter ? (en ? `, just ahead of ${w.hinter.name}` : `, knapp vor ${w.hinter.name}`) : "";
  const vor = w.vor ? (en ? ` – behind ${w.vor.name}` : ` – hinter ${w.vor.name}`) : "";
  return en ? `If you stop now, you come out around P${w.platz}${vor}${nach}.` : `Kommst du jetzt rein, kommst du etwa auf Platz ${w.platz} raus${vor}${nach}.`;
}

// ---------------------------------------------------------------- Box-Pflicht (Fund 07.12.)
// Rad verloren, Fleischball-Flagge: „Muss ich rein?“ → „Ja“, aber „Gib mir eine Strategie“ → „Sprit reicht, kein Stopp
// nötig“. Eine offene Strafe (schwarze Flagge), die Pflicht-Reparatur (Fleischball) und schwerer Schaden gehen jeder
// Sprit-Rechnung vor – die Strategie sagt dann zuerst „rein“ und nur noch, was beim Stopp mit dem Sprit zu tun ist.
const SCHWARZ = 0x0001_0000; // Strafe offen (Durchfahrt, Stop-and-Go …)
const FLEISCHBALL = 0x0010_0000; // schwarze Flagge mit orangem Punkt = Pflicht-Reparatur
export type BoxPflicht = { grund: "strafe" | "reparatur" | "schaden"; schaden?: { de: string; en: string } };

/** Muss das Auto unabhängig vom Sprit an die Box? flaggen = SessionFlags des eigenen Autos; schaden = schwerer Schaden
 *  (crash.ts: schwererSchaden). Reihenfolge: Strafe, Fleischball, Schaden. */
export function boxPflicht(l: { flaggen?: number | null; schaden?: { de: string; en: string } | null }): BoxPflicht | null {
  const f = l.flaggen;
  if (f != null && Number.isFinite(f) && f > 0) {
    if (f & SCHWARZ) return { grund: "strafe" };
    if (f & FLEISCHBALL) return { grund: "reparatur" };
  }
  return l.schaden ? { grund: "schaden", schaden: l.schaden } : null;
}

/** „Rein!“ mit Grund – und was beim Stopp mit dem Sprit zu tun ist (bei einer Strafe wird nicht getankt) */
export function pflichtSatz(b: BoxPflicht, p: Plan | null, en: boolean): string {
  const grund = b.grund === "strafe"
    ? (en ? "Box as soon as you can: you have a penalty to serve – details in the black box. If you don't serve it, you'll be disqualified."
      : "Komm so bald wie möglich rein: Du hast eine Strafe offen – Details in der Black Box. Absitzen musst du sie, sonst wirst du disqualifiziert.")
    : b.grund === "reparatur"
      ? (en ? "Box now: meatball flag – mandatory repair. You have to come in, no matter how much fuel you have."
        : "Sofort an die Box: Fleischball-Flagge, Pflicht-Reparatur. Du musst rein, egal wie viel Sprit du hast.")
      : (en ? `Box this lap: ${b.schaden?.en ?? "the car is badly damaged"}. The repair costs less than driving on like this.`
        : `Komm diese Runde rein: ${b.schaden?.de ?? "das Auto ist schwer beschädigt"}. Die Reparatur kostet weniger, als so weiterzufahren.`);
  if (b.grund === "strafe" || !p || p.zuSpaet) return grund;
  const sprit = p.stopps === 0
    ? (en ? " Fuel-wise you don't need any – it lasts to the flag." : " Tanken musst du dabei nicht, der Sprit reicht bis ins Ziel.")
    : p.liter != null
      ? p.stopps === 1
        ? (en ? ` Take about ${p.liter} litres of fuel while you're in – then you won't need to stop again.` : ` Nimm dabei gleich etwa ${p.liter} Liter Sprit mit – dann musst du später nicht noch einmal rein.`)
        : (en ? ` Take about ${p.liter} litres of fuel while you're in – that saves time later.` : ` Nimm dabei gleich etwa ${p.liter} Liter Sprit mit – das spart später Zeit.`)
      : "";
  return `${grund}${sprit}`;
}

export const fensterOffen = (bis: number, en: boolean): string => (en
  ? `Pit window is open – you can box any time until the end of lap ${bis}.`
  : `Das Box-Fenster ist offen, du kannst ab jetzt rein. Letzte Möglichkeit: Runde ${bis}.`);

/** Meldet sich von selbst: Plan (einmal und wenn er sich ändert), Box-Fenster offen, letzte Runde zum Reinkommen */
export class StrategieWaechter {
  private planKennung = "";
  private gemeldet = new Set<string>();

  zuruecksetzen() {
    this.planKennung = "";
    this.gemeldet.clear();
  }

  /** nach jeder Runde; gibt die Ansagen zurück (meist keine) – wichtig = „diese Runde rein“. pflicht = Box-Pflicht
   *  (Strafe, Fleischball, schwerer Schaden): dann keine Sprit-Ansagen („kein Stopp nötig“ wäre falsch) */
  pruefen(p: Plan | null, runde: number | null, en: boolean, pflicht: BoxPflicht | null = null): Array<{ text: string; wichtig: boolean }> {
    if (runde == null) return [];
    const raus: Array<{ text: string; wichtig: boolean }> = [];
    if (pflicht) {
      // Strafe und Fleischball sagt der Strafen-Wächter schon sofort an; gemessenen schweren Schaden einmal hier
      if (pflicht.grund === "schaden" && !this.gemeldet.has("pflicht-schaden")) {
        this.gemeldet.add("pflicht-schaden");
        raus.push({ text: pflichtSatz(pflicht, p, en), wichtig: true });
      }
      return raus;
    }
    if (!p) return raus;
    // letzte Runde und Sprit zu knapp: einmal ehrlich sagen, was noch geht (kein „rein“ mehr)
    if (p.zuSpaet) {
      if (!this.gemeldet.has("zuspaet")) {
        this.gemeldet.add("zuspaet");
        raus.push({ text: planSatz(p, en), wichtig: (p.fehltOhneReserve ?? 0) > 0 });
      }
      return raus;
    }
    const kennung = `${p.stopps}|${p.fensterBis ?? ""}|${p.sparenL != null}`;
    // neuer Plan: erst ansagen, wenn er sich wirklich geändert hat (Fenster verschiebt sich um mehr als eine Runde)
    const alt = this.planKennung.split("|");
    const geaendert = !this.planKennung || alt[0] !== String(p.stopps) || Math.abs(Number(alt[1] || 0) - (p.fensterBis ?? 0)) > 1 || alt[2] !== String(p.sparenL != null);
    if (geaendert) {
      // nur „Sparen reicht (nicht mehr)“ hat sich geändert: genau das sagen, nicht den ganzen Plan wiederholen
      const nurSparen = !!this.planKennung && p.stopps > 0 && p.fensterBis != null && alt[0] === String(p.stopps) && Math.abs(Number(alt[1] || 0) - p.fensterBis) <= 1;
      this.planKennung = kennung;
      raus.push({
        text: !nurSparen ? planSatz(p, en)
          : p.sparenL != null
            ? (en ? `Saving works now: ${z(p.sparenL, true)} litres less per lap and you make it without a stop.` : `Sparen geht jetzt: ${z(p.sparenL, false)} Liter weniger pro Runde, dann reicht es ohne Stopp.`)
            : (en ? `Saving alone won't do it any more. Box by the end of lap ${p.fensterBis}${p.stopps === 1 && p.liter != null ? `, about ${p.liter} litres` : ""}.` : `Sparen allein reicht nicht mehr. Box spätestens am Ende von Runde ${p.fensterBis}${p.stopps === 1 && p.liter != null ? `, etwa ${p.liter} Liter` : ""}.`),
        wichtig: false,
      });
    }
    if (p.stopps > 0 && p.fensterVon != null && p.fensterBis != null) {
      const letzte = p.zielRunde != null && runde >= p.zielRunde;
      if (runde >= p.fensterBis && !letzte && !this.gemeldet.has(`muss${p.fensterBis}`)) {
        this.gemeldet.add(`muss${p.fensterBis}`);
        raus.push({ text: en ? `Box this lap – otherwise the fuel won't last.` : `Diese Runde musst du rein, sonst reicht der Sprit nicht.`, wichtig: true });
      } else if (runde >= p.fensterVon && runde < p.fensterBis && !this.gemeldet.has(`offen${p.stopps}`)) {
        // „Fenster offen“ einmal je Plan (Fund 29.11.: kam jede Runde, weil das Fenster mitwandert) – und nicht
        // direkt nach dem Plan-Satz, der das Fenster schon nennt
        this.gemeldet.add(`offen${p.stopps}`);
        if (!geaendert) raus.push({ text: fensterOffen(p.fensterBis, en), wichtig: false });
      }
    }
    return raus;
  }
}

const STRATEGIE_FRAGE = /strategie|wann\s+(soll|muss)\s+ich\s+(rein|an\s+die\s+box|in\s+die\s+box|stoppen)|wie\s*viele\s+stopps|box-?fenster|(what'?s|what\s+is)\s+the\s+strategy|when\s+(should|do)\s+i\s+(pit|box|stop)|how\s+many\s+stops|pit\s+window/i;
/** „Was ist die Strategie?“, „Wann soll ich rein?“ – die App antwortet selbst */
export const istStrategieFrage = (text: string) => STRATEGIE_FRAGE.test(text);
