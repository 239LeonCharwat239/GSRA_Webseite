// Reifen über den Stint (Wunsch 24.12.): Was machen die Reifen von Runde zu Runde, und was davon kostet Zeit?
//
// iRacing nennt Profil und Temperatur erst in der Box. Unterwegs zählt darum, was die Reifen wirklich leisten:
//  * Kurventempo – die Zeit in immer denselben Kurven-Abschnitten, verglichen mit den ersten Runden auf diesen Reifen. An
//    echten Runden nachgemessen (24.12., 15 Runden) schwankt sie nur um 0,3 bis 0,4 % je Runde, die Querkraft um 1,2 bis 2,1 %.
//    Je Runde gilt der mittlere Wert aller Kurven: Ein einzelner Fehler verschiebt nichts.
//  * Lenkung – wie viel Lenkwinkel dieselbe Kurve braucht: Wird es mehr, geben die Vorderreifen nach.
//  * Heck – wie weit das Heck nach außen läuft (nur mit gemessener Querbewegung): Wird es mehr, geben die Hinterreifen nach.
// Bewusst langsame Runden (mehr als 7 % über der besten, z. B. hinter dem Safety-Car) zählen nicht mit. Ein Trend gilt erst, wenn
// er deutlich größer ist als die Schwankung zwischen den Runden und sich durch fast alle Runden zieht. Der Tank wird im Stint leichter, das
// macht auch in Kurven schneller – der Abbau ist also eher etwas größer als gezeigt. Beides steht so in der Anzeige.
//
// Profil, Temperatur und Druck kommen aus reifen-messung.ts. Alles reine Rechnung – die Karte zeichnet reifen-stint-ansicht.ts.
import { kurveText, RASTER, zahl, zeitBei, type Kurve } from "./analyse.ts";
import { tempText } from "./einheiten.ts";
import type { LenkModell } from "./fahrverhalten.ts";
import { querVorzeichen } from "./fahrspur.ts";
import { reifenSatz } from "./funksaetze.ts";
import { HF, HN, kraefte } from "./haftung.ts";
import { da, leer4, profilJeRunde, RAD_NAMEN, type Reifenstand, type ReifenMessung, type RundenReifen, type Vier } from "./reifen-messung.ts";
import type { Punkt, Runde } from "./runden.ts";

const mitte = (l: readonly number[]): number => {
  const s = l.filter(Number.isFinite).sort((a, b) => a - b), n = s.length;
  return n ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : NaN;
};

// ---------------------------------------------------------------- Kurven-Abschnitte
/** Teil der Strecke, in dem die Reifen quer arbeiten; seite: 1 Rechtskurve, −1 Linkskurve, 0 unbekannt */
export type Abschnitt = { von: number; bis: number; name: string; seite: -1 | 0 | 1 };

/** Kurven-Abschnitte aus einer sauberen Runde: von der Kurvenmitte nach außen, solange mindestens ein Drittel der Spitzenkraft
 *  anliegt. Knicke mit Vollgas fallen weg (dort zählt der Motor, nicht der Reifen), solange genug andere Kurven da sind */
export function abschnitteFinden(ref: readonly Punkt[], kurven: readonly Kurve[]): Abschnitt[] {
  const k = kraefte(ref), aus: Array<Abschnitt & { voll: boolean }> = [];
  let zuletzt = 0;
  for (const c of kurven) {
    let von = c.start / RASTER, bis = c.ende / RASTER, seite: Abschnitt["seite"] = 0;
    if (k) {
      const a = Math.round(c.start * HF), m = Math.round(c.scheitel * HF), e = Math.min(HN, Math.round(c.ende * HF));
      let s = a;
      for (let i = a; i <= e; i++) if (Math.abs(k.quer[i]) > (Math.abs(k.quer[s]) || 0)) s = i;
      const spitze = Math.abs(k.quer[s]);
      if (!(spitze >= 0.6)) continue; // geht fast geradeaus
      seite = k.quer[s] > 0 ? 1 : -1;
      const rand = (schritt: 1 | -1, ziel: number) => {
        let ende = m, drin = false;
        for (let i = m; schritt > 0 ? i <= ziel : i >= ziel; i += schritt) {
          if (Math.abs(k.quer[i]) >= 0.35 * spitze) { drin = true; ende = i; } else if (drin) break;
        }
        return ende / HN;
      };
      von = rand(-1, a);
      bis = rand(1, e);
    }
    von = Math.max(von, zuletzt);
    const t0 = zeitBei(ref as Punkt[], von), t1 = zeitBei(ref as Punkt[], bis);
    if (t0 == null || t1 == null || t1 - t0 < 0.5) continue; // zu kurz für eine ruhige Messung
    let gas = 0, n = 0;
    for (const p of ref) if (p.a >= von && p.a <= bis) { n++; if (p.g >= 0.95) gas++; }
    aus.push({ von, bis, name: kurveText(c), seite, voll: n > 0 && gas >= n * 0.9 });
    zuletzt = bis;
  }
  const echt = aus.filter((x) => !x.voll);
  return (echt.length >= 2 ? echt : aus).map(({ voll: _, ...x }) => x);
}

type Messung = { zeiten: number[]; lenkung: number[]; heck: number[] };
/** Eine Runde in den Abschnitten messen: Sekunden, Lenkung im Verhältnis zum Bedarf der Kurve, Winkel des Hecks (Grad) */
function messen(punkte: readonly Punkt[], ab: readonly Abschnitt[], m: LenkModell | null): Messung {
  const vz = querVorzeichen(punkte), aus: Messung = { zeiten: [], lenkung: [], heck: [] };
  let i = 0;
  for (const s of ab) {
    const t0 = zeitBei(punkte as Punkt[], s.von), t1 = zeitBei(punkte as Punkt[], s.bis);
    aus.zeiten.push(t0 != null && t1 != null && t1 > t0 ? t1 - t0 : NaN);
    while (i > 0 && punkte[i - 1].a >= s.von) i--;
    while (i < punkte.length && punkte[i].a < s.von) i++;
    let j = i, summe = 0, ist = 0, soll = 0, heck = 0, n = 0;
    for (; j < punkte.length && punkte[j].a <= s.bis; j++) summe += punkte[j].l;
    const seite = Math.sign(summe) || 1;
    // Drehung über ±0,1 s: kürzer rauscht, länger verwischt das Einlenken
    for (let x = i, u = i, w = i; x < j; x++) {
      const p = punkte[x];
      while (u < x && p.t - punkte[u].t > 0.1) u++;
      while (u > 0 && p.t - punkte[u - 1].t <= 0.1) u--;
      w = Math.max(w, x);
      while (w < punkte.length - 1 && punkte[w + 1].t - p.t <= 0.1) w++;
      const d = punkte[w].r - punkte[u].r, dt = punkte[w].t - punkte[u].t;
      if (!Number.isFinite(d) || !(dt > 0.02) || p.v < 5) continue;
      const k = Math.atan2(Math.sin(d), Math.cos(d)) / dt / p.v;
      if (m) { soll += Math.abs(m.A * k + m.B * k * p.v * p.v); ist += seite * p.l; }
      if (vz && da(p.q)) heck -= Math.sign(k) * Math.atan2(vz * p.q, p.v);
      n++;
    }
    aus.lenkung.push(n >= 8 && soll > 0 ? ist / soll : NaN);
    aus.heck.push(n >= 8 && vz ? ((heck / n) * 180) / Math.PI : NaN);
  }
  return aus;
}

// ---------------------------------------------------------------- Stint
/** art: „gut“ und „fehler“ (neben der Strecke, Vorfallpunkte) zählen für den Verlauf, „langsam“ und „weg“ (Boxengasse,
 *  Datenlücke) nicht */
export type StintRunde = {
  nr: number; zeit: number; art: "gut" | "fehler" | "langsam" | "weg";
  /** Sekunden je Kurven-Abschnitt (leer, wenn die Runde nicht zählt) */
  kurven: number[];
  /** Lenkung für dieselben Kurven gegenüber dem Anfang des Stints (%, 100 = gleich) */
  lenkung: number | null;
  /** so viel Grad weiter außen läuft das Heck als am Anfang */
  heck: number | null;
  sprit: number | null; temp: number | null; naesse: number | null;
  /** nur aus Telemetrie-Dateien */
  reifen?: RundenReifen;
};
export type Stint = {
  /** Beginn (Millisekunden) – zugleich die Kennung */
  d: number;
  strecke: string; auto: string; sitzung: string | null; quelle: "live" | "datei"; laengeM: number | null;
  abschnitte: Abschnitt[];
  runden: StintRunde[];
  messung?: ReifenMessung;
  regenreifen?: true;
};

const istBox = (r: Runde) => !!r.inBox || !!r.ausBox || /box/i.test(r.grund ?? "");
const zaehltNicht = (r: Runde) => istBox(r) || r.punkte.length < 100 || (!r.gueltig && !/neben|vorfall|gestrichen/i.test(r.grund ?? ""));

/** zählt diese Runde für den Verlauf? */
export const zaehlt = (r: StintRunde) => r.art === "gut" || r.art === "fehler";
/** so viel über der besten Runde des Stints ist es keine schnelle Runde mehr */
const LANGSAM = 1.07;

/** Runden je Reifensatz zusammenfassen. satz = Nummer des Satzes, soweit die App den Stopp gesehen hat (ReifenWaechter);
 *  sonst beginnt nach jeder Boxengasse ein neuer Stint */
export function stintsTeilen(runden: readonly Runde[], satz: (r: Runde) => number | null = () => null): Runde[][] {
  const aus: Runde[][] = [];
  let vor: Runde | null = null;
  for (const r of runden) {
    let neu = !vor;
    if (vor) {
      const s = satz(r), sv = satz(vor), a = r.bedingungen?.reifenRunden, av = vor.bedingungen?.reifenRunden;
      neu = s != null && sv != null ? s !== sv : !!r.ausBox || (a != null && (av != null ? a <= av : istBox(vor) && a <= 1));
    }
    if (neu) aus.push([]);
    aus[aus.length - 1].push(r);
    vor = r;
  }
  return aus;
}

export type StintAngaben = Pick<Stint, "d" | "strecke" | "auto" | "sitzung" | "quelle" | "laengeM"> & {
  kurven: readonly Kurve[]; modell: LenkModell | null; messung?: ReifenMessung | null; reifen?: (r: Runde) => RundenReifen | undefined;
  /** schon festgelegte Abschnitte dieses Stints: So behalten ältere Runden ihre Zahl, wenn eine neue Bestzeit kommt */
  abschnitte?: Abschnitt[] | null;
};
const gemerkt = new WeakMap<Runde, { ab: readonly Abschnitt[]; m: LenkModell | null; w: Messung }>();
/** Kennwerte eines Stints; null, wenn keine Runde zählt oder keine Kurven bekannt sind */
export function stintBauen(runden: readonly Runde[], o: StintAngaben): Stint | null {
  const ganze = runden.filter((r) => !zaehltNicht(r) || (o.abschnitte && gemerkt.get(r)?.ab === o.abschnitte)); // sehr alte Runden haben keine Messpunkte mehr
  if (!ganze.length) return null;
  const ref = [...ganze].sort((a, b) => Number(b.gueltig) - Number(a.gueltig) || a.zeit - b.zeit)[0];
  const gut = ganze.filter((r) => r.zeit <= ref.zeit * LANGSAM);
  const ab = o.abschnitte?.length ? o.abschnitte : abschnitteFinden(ref.punkte, o.kurven);
  if (!ab.length) return null;
  const werte = new Map(gut.map((r) => {
    let e = gemerkt.get(r);
    if (e?.ab !== ab || (e.m !== o.modell && r.punkte.length)) gemerkt.set(r, (e = { ab, m: o.modell, w: messen(r.punkte, ab, o.modell) }));
    return [r, e.w] as const;
  }));
  const anfang = anfangsRunden(gut).map((r) => werte.get(r)!), basis = (f: "lenkung" | "heck") => ab.map((_, i) => mitte(anfang.map((w) => w[f][i])));
  const bl = basis("lenkung"), bh = basis("heck");
  const rund = (x: number, f: number) => (Number.isFinite(x) ? Math.round(x * f) / f : null);
  return {
    d: o.d, strecke: o.strecke, auto: o.auto, sitzung: o.sitzung, quelle: o.quelle, laengeM: o.laengeM, abschnitte: ab,
    runden: runden.map((r) => {
      const w = werte.get(r), b = r.bedingungen, reifen = o.reifen?.(r);
      return {
        nr: r.nr, zeit: Math.round(r.zeit * 1000) / 1000, art: w ? (r.gueltig ? "gut" : "fehler") : ganze.includes(r) ? "langsam" : "weg",
        kurven: w ? w.zeiten.map((t) => (Number.isFinite(t) ? Math.round(t * 1000) / 1000 : 0)) : [],
        lenkung: w ? rund(100 * mitte(w.lenkung.map((x, i) => x / bl[i])), 10) : null, heck: w ? rund(mitte(w.heck.map((x, i) => x - bh[i])), 100) : null,
        sprit: rund(b?.sprit ?? NaN, 10), temp: rund(b?.streckeTemp ?? NaN, 10), naesse: b?.naesse ?? null, ...(reifen ? { reifen } : {}),
      };
    }),
    ...(o.messung ? { messung: o.messung } : {}), ...(gut.some((r) => r.bedingungen?.regenreifen) ? { regenreifen: true as const } : {}),
  };
}
/** „Am Anfang“: die zweite bis vierte Runde, die zählt – die erste ist oft noch kalt oder kommt aus dem Stand */
const anfangsRunden = <T>(l: readonly T[]): T[] => (l.length >= 4 ? l.slice(1, 4) : l.slice(0, 3));

// ---------------------------------------------------------------- Auswertung
/** Gerade durch die Runden (Median aller Steigungen: einzelne Ausreißer ändern nichts). gesamt = Ende gegen den Anfang (basis);
 *  deutlich = größer, als es die Schwankung zwischen den Runden erklären kann, und fast alle Runden zeigen in dieselbe Richtung
 *  (Rangtest nach Mann und Kendall: An einem echten Rennen hätte die Steigung allein einen Abbau behauptet, den es nicht gab) */
export type Trend = { jeRunde: number; anfang: number; ende: number; gesamt: number; streuung: number; deutlich: boolean };
export function trend(x: readonly number[], y: readonly number[], mindestStreuung: number, basis = NaN): Trend | null {
  const p = x.map((v, i) => [v, y[i]] as const).filter(([, v]) => Number.isFinite(v)), n = p.length;
  if (n < 5) return null;
  const st: number[] = [];
  let rang = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (p[j][0] !== p[i][0]) {
    st.push((p[j][1] - p[i][1]) / (p[j][0] - p[i][0]));
    rang += Math.sign(p[j][1] - p[i][1]);
  }
  if (!st.length) return null;
  const m = mitte(st), c = mitte(p.map(([a, b]) => b - m * a));
  const streuung = Math.max(mindestStreuung, 1.4826 * mitte(p.map(([a, b]) => Math.abs(b - c - m * a))));
  const xm = p.reduce((s, [a]) => s + a, 0) / n, sxx = p.reduce((s, [a]) => s + (a - xm) ** 2, 0);
  const anfang = c + m * p[0][0], ende = c + m * p[n - 1][0], sicher = (Math.abs(rang) - 1) / Math.sqrt((n * (n - 1) * (2 * n + 5)) / 18);
  return { jeRunde: m, anfang, ende, gesamt: ende - (Number.isFinite(basis) ? basis : anfang), streuung, deutlich: sicher >= 1.96 && Math.abs(m) > (2 * streuung) / Math.sqrt(sxx) };
}

/** Ab so vielen Runden, die zählen, gibt es einen Verlauf (die erste zählt nur als Punkt mit) */
export const MIN_STINT = 6;
export type StintPunkt = { /** wievielte Runde auf diesen Reifen */ x: number; r: StintRunde; /** Kurventempo in % vom Anfang */ tempo: number | null };
export type StintBild = {
  punkte: StintPunkt[]; gezaehlt: number;
  tempo: Trend | null; lenkung: Trend | null; heck: Trend | null;
  /** Zeit außerhalb der Kurven (s) */
  geraden: Trend | null;
  /** so viel kosten die Kurven am Ende je Runde mehr als am Anfang (s; negativ = schneller) */
  kostet: number | null;
  /** ab dieser Runde auf den Reifen bleibt das Kurventempo klar unten */
  ab: number | null;
  /** welche Achse zuerst nachgibt */
  achse: "vorn" | "hinten" | "beide" | null;
  /** Kurven, in denen am meisten Zeit dazukommt */
  kurven: Array<{ name: string; s: number }>;
  /** Tank leichter (Liter), Strecke wärmer (°C) vom ersten bis zum letzten Wert */
  tank: number | null; waermer: number | null;
  /** Nässe hat sich im Stint geändert: dann sagt das Kurventempo nichts über die Reifen */
  naesse: "nasser" | "trockener" | null;
};

export function stintAuswerten(s: Stint): StintBild {
  const alle = s.runden.map((r, i) => ({ x: i + 1, r })), gut = alle.filter((p) => zaehlt(p.r));
  const anfang = anfangsRunden(gut), bezug = s.abschnitte.map((_, i) => mitte(anfang.map((p) => p.r.kurven[i] || NaN)));
  const punkte: StintPunkt[] = alle.map((p) => {
    const t = !zaehlt(p.r) ? NaN : 100 * mitte(p.r.kurven.map((z, i) => (z > 0 ? bezug[i] / z : NaN)));
    return { ...p, tempo: Number.isFinite(t) ? t : null };
  });
  const lauf = punkte.filter((p) => zaehlt(p.r)).slice(1), x = lauf.map((p) => p.x), genug = lauf.length >= MIN_STINT - 1;
  const linie = (f: (p: StintPunkt) => number | null, streuung: number, basis?: number) => (genug ? trend(x, lauf.map((p) => f(p) ?? NaN), streuung, basis) : null);
  const summe = (r: StintRunde) => r.kurven.reduce((a, b) => a + b, 0);
  const tempo = linie((p) => p.tempo, 0.25, 100), lenkung = linie((p) => p.r.lenkung, 1.5, 100), heck = linie((p) => p.r.heck, 0.2, 0);
  const geraden = linie((p) => p.r.zeit - summe(p.r), 0.08, mitte(anfang.map((p) => p.r.zeit - summe(p.r))));
  const zeit = bezug.reduce((a, b) => a + (b || 0), 0), kostet = tempo ? (-tempo.gesamt / 100) * zeit : null;
  const vorn = !!lenkung?.deutlich && lenkung.gesamt >= 4, hinten = !!heck?.deutlich && heck.gesamt >= 0.4;
  const kurven = genug ? s.abschnitte.flatMap((a, i) => {
    const t = trend(x, lauf.map((p) => p.r.kurven[i] || NaN), 0.02, bezug[i]);
    return t?.deutlich && t.gesamt >= 0.03 ? [{ name: a.name, s: t.gesamt }] : [];
  }).sort((a, b) => b.s - a.s).slice(0, 3) : [];
  const spanne = (f: (r: StintRunde) => number | null) => { const l = alle.map((p) => f(p.r)).filter(da); return l.length >= 2 ? l[l.length - 1] - l[0] : null; };
  const nass = alle.map((p) => p.r.naesse).filter(da), n0 = nass[0], n1 = nass[nass.length - 1];
  const naesse = nass.length >= 2 && Math.max(...nass) >= 2 && Math.max(...nass) !== Math.min(...nass) ? (n1 >= n0 ? "nasser" : "trockener") : null;
  const tank = spanne((r) => r.sprit), warm = spanne((r) => r.temp);
  return {
    punkte, gezaehlt: gut.length, tempo, lenkung, heck, geraden, kostet, ab: tempo?.deutlich && tempo.gesamt < 0 ? abWann(lauf, tempo.streuung) : null,
    achse: vorn && hinten ? "beide" : vorn ? "vorn" : hinten ? "hinten" : null, kurven, tank: tank != null && tank < 0 ? -tank : null, waermer: warm, naesse,
  };
}
/** erste Runde, ab der drei Runden am Stück klar langsamer sind und es auch bleiben */
function abWann(l: readonly StintPunkt[], streuung: number): number | null {
  const y = l.filter((p) => p.tempo != null), g = Math.max(1, 2.5 * streuung);
  const drei = y.slice(0, -2).map((_, i) => mitte([y[i].tempo!, y[i + 1].tempo!, y[i + 2].tempo!]));
  const i = drei.findIndex((w, k) => w <= 100 - g && drei.slice(k).every((z) => z <= 100 - g / 2));
  return i > 0 ? y[i].x : null;
}

// ---------------------------------------------------------------- Reifenbild für Anzeige und Renningenieur
export type RadBild = { rest: number | null; jeRunde: number | null; /** links, Mitte, rechts */ zonen: [number, number, number] | null; druck: number | null; /** so viel wärmer als am Anfang des Stints (°C) */ waermer: number | null };
export type ReifenBild = { raeder: RadBild[]; profil: "box" | "fahrt" | null; temperatur: "box" | "fahrt" | null; druck: "kalt" | "warm" | null };

/** nur eine Temperatur für den ganzen Reifen bekannt (Assetto Corsa, F1 25)? */
export const eineTemperatur = (r: RadBild) => !!r.zonen && r.zonen[0] === r.zonen[1] && r.zonen[1] === r.zonen[2];
/** Alles, was über die Reifen dieses Stints bekannt ist; null, wenn es nichts gibt */
export function reifenDesStints(s: Stint): ReifenBild | null {
  const m = s.messung, mit = s.runden.filter((r) => r.reifen && zaehlt(r)), l = mit.slice(-3).map((r) => r.reifen!), a = mit.slice(1, 4).map((r) => r.reifen!);
  const im = (k: "rest" | "temp" | "druck") => l.length > 0 && l.every((r) => r.live[k]);
  const mw = (liste: Vier[], i: number) => { const w = liste.map((v) => v[i]).filter(da); return w.length ? w.reduce((x, y) => x + y, 0) / w.length : null; };
  const profilFahrt = im("rest"), tempFahrt = im("temp"), warm = im("druck"), letzter = l[l.length - 1];
  const jeBox = m ? profilJeRunde(m, s.laengeM) : leer4();
  const raeder = RAD_NAMEN.map((_, i): RadBild => {
    const verlauf = profilFahrt ? trend(mit.map((r) => r.nr), mit.map((r) => r.reifen!.rest[i] ?? NaN), 1e-6) : null;
    const z = [0, 1, 2].map((k) => (tempFahrt ? mw(l.map((r) => r.zonen), i * 3 + k) : m?.stand.zonen[i * 3 + k] ?? null));
    const vorn = tempFahrt && a.length ? [0, 1, 2].map((k) => mw(a.map((r) => r.zonen), i * 3 + k)) : [];
    const ganz = z.every(da) ? (z as [number, number, number]) : null, mittel = (w: Array<number | null>) => (w.length === 3 && w.every(da) ? (w[0]! + w[1]! + w[2]!) / 3 : null);
    const t1 = mittel(z), t0 = mittel(vorn);
    return {
      rest: profilFahrt ? letzter.rest[i] : m?.stand.rest[i] ?? null, jeRunde: profilFahrt ? (verlauf && verlauf.jeRunde < 0 ? -verlauf.jeRunde : null) : jeBox[i],
      zonen: ganz, druck: warm ? mw(l.map((r) => r.druck), i) : m?.stand.druck[i] ?? letzter?.druck[i] ?? null, waermer: t1 != null && t0 != null ? t1 - t0 : null,
    };
  });
  if (!raeder.some((r) => r.rest != null || r.zonen || r.druck != null)) return null;
  return {
    raeder, profil: raeder.some((r) => r.rest != null) ? (profilFahrt ? "fahrt" : "box") : null,
    temperatur: raeder.some((r) => r.zonen) ? (tempFahrt ? "fahrt" : "box") : null, druck: raeder.some((r) => r.druck != null) ? (warm ? "warm" : "kalt") : null,
  };
}

/** nasse Strecke oder Regenreifen? */
export const istNass = (s: Stint) => !!s.regenreifen || s.runden.some((r) => zaehlt(r) && (r.naesse ?? 0) >= 3);
/** Auffälligstes Rad in der Temperaturverteilung (Druck: Mitte gegen Kanten, Sturz: innen gegen außen). Nur Rundstrecken mit Links-
 *  und Rechtskurven – auf dem Oval ist der Sturz absichtlich schief. Bei Nässe nie: Das Wasser kühlt Mitte und Innenkante, an der
 *  echten Regenfahrt vom 24.12. waren alle vier Außenkanten 9 °C wärmer, ohne dass am Sturz etwas falsch war */
export function temperaturRat(b: ReifenBild, abschnitte: readonly Abschnitt[], nass = false): string | null {
  if (nass) return null;
  let bester: { w: number; text: string } | null = null;
  const beide = abschnitte.some((a) => a.seite > 0) && abschnitte.some((a) => a.seite < 0);
  b.raeder.forEach((r, i) => {
    if (!r.zonen) return;
    const [l, m, re] = r.zonen, [aussen, innen] = i % 2 === 0 ? [l, re] : [re, l], rad = RAD_NAMEN[i], gross = rad[0].toUpperCase() + rad.slice(1);
    const kern = m - (l + re) / 2, sturz = aussen - innen, melde = (w: number, text: string) => { if (!bester || w > bester.w) bester = { w, text }; };
    if (kern >= 5) melde(kern / 5, `${gross} ist die Mitte ${grad(kern)} heißer als die Kanten: Der Druck ist eher zu hoch.`);
    else if (kern <= -5) melde(-kern / 5, `${gross} sind die Kanten ${grad(-kern)} heißer als die Mitte: Der Druck ist eher zu niedrig.`);
    if (!beide) return;
    if (sturz >= 6) melde(sturz / 6, `${gross} ist die Außenkante ${grad(sturz)} heißer als die Innenkante: Mehr negativer Sturz verteilt die Last besser.`);
    else if (-sturz >= 18) melde(-sturz / 18, `${gross} ist die Innenkante ${grad(-sturz)} heißer als die Außenkante: Weniger negativer Sturz schont den Reifen.`);
  });
  return (bester as { text: string } | null)?.text ?? null;
}
/** Temperatur-Unterschied in der gewählten Einheit („8 °C“, „14 °F“) */
export function grad(c: number): string {
  const f = /F/.test(tempText(0));
  return `${Math.round(f ? c * 1.8 : c)} °${f ? "F" : "C"}`;
}

// ---------------------------------------------------------------- Worte
const runden = (n: number) => `${n} ${n === 1 ? "Runde" : "Runden"}`;
const prozent = (x: number, stellen = 1) => `${zahl(Math.abs(x), stellen)} %`;
/** kleinste Änderung des Kurventempos, über die sich ein Satz lohnt (%) */
const SPUERBAR = 0.4;

/** Der große Satz über dem Diagramm; vorbei = dieser Stint wird nicht mehr länger */
export function stintKopf(b: StintBild, vorbei = false): string {
  if (!b.tempo) {
    if (vorbei) return `Mit ${b.gezaehlt === 1 ? "einer schnellen Runde" : `${b.gezaehlt} schnellen Runden`} war der Stint zu kurz, um einen Verlauf zu sehen. Das geht ab ${MIN_STINT} Runden am Stück.`;
    const fehlen = Math.max(1, MIN_STINT - b.gezaehlt);
    return b.gezaehlt ? `Noch ${runden(fehlen)} am Stück, dann sehe ich, wie sich deine Reifen entwickeln.` : `Fahr ${runden(MIN_STINT)} am Stück, dann sehe ich, wie sich deine Reifen entwickeln.`;
  }
  const n = b.punkte.length;
  if (b.naesse) return `Die Strecke wurde ${b.naesse}. Das ändert dein Kurventempo mehr als die Reifen – ein Abbau lässt sich hier nicht ablesen.`;
  const w = b.tempo.gesamt;
  if (!b.tempo.deutlich || Math.abs(w) < SPUERBAR) return `Deine Reifen halten: Nach ${runden(n)} bist du in den Kurven so schnell wie am Anfang.`;
  if (w > 0) return `Du wirst in den Kurven schneller: nach ${runden(n)} ${prozent(w)} mehr Tempo als am Anfang.`;
  return `Nach ${runden(n)} bist du in den Kurven ${prozent(w)} langsamer als am Anfang. Das kostet dich etwa ${zahl(b.kostet ?? 0, 1)} s pro Runde.`;
}

/** Was steckt dahinter, was hilft? Höchstens vier Sätze, das Wichtigste zuerst */
export function stintSaetze(b: StintBild, s: Stint): string[] {
  const aus: string[] = [], t = b.tempo;
  if (!t || b.naesse) return aus;
  const langsamer = t.deutlich && t.gesamt <= -SPUERBAR, mehr = b.lenkung ? prozent(b.lenkung.gesamt, 0) : "", weiter = b.heck ? `${zahl(b.heck.gesamt, 1)}°` : "";
  if (langsamer && b.ab != null) aus.push(`Bis Runde ${b.ab - 1} hältst du das Tempo, danach bleibt es unten.`);
  if (b.achse === "vorn") aus.push(langsamer ? `Für dieselben Kurven lenkst du ${mehr} mehr ein: Die Vorderreifen geben zuerst nach. Lenk ruhiger und eine Spur später ein und nimm vor der Kurve etwas mehr Tempo heraus.`
    : `Du lenkst schon ${mehr} mehr ein als am Anfang. Das ist oft das erste Zeichen, dass die Vorderreifen nachgeben.`);
  else if (b.achse === "hinten") aus.push(langsamer ? `Das Heck läuft ${weiter} weiter nach außen: Die Hinterreifen geben zuerst nach. Geh am Kurvenausgang weicher ans Gas.`
    : `Das Heck läuft schon ${weiter} weiter nach außen als am Anfang. Das ist oft das erste Zeichen, dass die Hinterreifen nachgeben.`);
  else if (b.achse === "beide") aus.push(`Du lenkst ${mehr} mehr ein, und das Heck läuft ${weiter} weiter nach außen: Vorder- und Hinterreifen geben nach.`);
  else if (langsamer) aus.push("Lenkung und Heck sind dabei gleich geblieben. Dann bauen alle Reifen gleichmäßig ab – oder du fährst inzwischen vorsichtiger.");
  if (langsamer && b.kurven.length) aus.push(`Am meisten kommt dazu in ${b.kurven.map((k) => `${k.name} (+${zahl(k.s, 2)} s)`).join(", ").replace(/, ([^,]*)$/, " und $1")}.`);
  const gerade = b.geraden?.deutlich && b.geraden.gesamt <= -0.1 ? -b.geraden.gesamt : 0;
  if (langsamer && gerade) aus.push(`Auf den Geraden bist du dafür ${zahl(gerade, 1)} s schneller, weil der Tank leichter wird. An der Rundenzeit allein siehst du den Abbau deshalb kaum.`);
  else if (langsamer && b.waermer != null && b.waermer >= 4) aus.push(`Die Strecke wurde dabei ${grad(b.waermer)} wärmer. Auch das kostet Haftung, nicht nur der Reifen.`);
  else if (b.tank != null && b.tank >= 10 && Math.abs(t.gesamt) < SPUERBAR) aus.push(`Der Tank wurde dabei ${Math.round(b.tank)} Liter leichter. Das gleicht einen kleinen Abbau aus.`);
  if (s.regenreifen && langsamer) aus.push("Regenreifen bauen auf abtrocknender Strecke besonders schnell ab.");
  return aus.slice(0, 4);
}
// ---------------------------------------------------------------- Funk
/** Eine Meldung während der Fahrt muss sitzen: erst ab acht gezählten Runden, klar messbar und in der Rundenzeit spürbar. achse = welche
 *  Reifen zuerst nachgeben („alle“, wenn sich das nicht trennen lässt). null = nichts zu melden */
export function reifenMeldung(b: StintBild): { achse: "vorn" | "hinten" | "alle"; kostet: number } | null {
  if (!b.tempo?.deutlich || b.tempo.gesamt > -0.6 || b.gezaehlt < 8 || b.naesse || !b.kostet || b.kostet < 0.1) return null;
  return { achse: b.achse === "vorn" || b.achse === "hinten" ? b.achse : "alle", kostet: b.kostet };
}
/** Lohnen sich neue Reifen? Jede Restrunde wäre damit etwa um „kostet“ schneller, weil der Abbau von vorn beginnt. stoppS = was ein
 *  Stopp hier gemessen kostet. lohnt = klar mehr, als er kostet; gewinn = was davon übrig bleibt (Sekunden) */
export function reifenWechsel(b: StintBild, restRunden: number | null, stoppS: number | null): { bringt: number; stopp: number; gewinn: number; lohnt: boolean } | null {
  const m = reifenMeldung(b);
  if (!m || restRunden == null || !(restRunden > 0) || stoppS == null || !(stoppS > 0)) return null;
  const bringt = m.kostet * restRunden;
  return { bringt, stopp: stoppS, gewinn: bringt - stoppS, lohnt: bringt > stoppS * 1.2 + 2 };
}
/** Der Funkspruch dazu: 28 Sprachen für die Reifen, die Zahlen nur deutsch und englisch */
export function reifenAnsage(m: { achse: "vorn" | "hinten" | "alle"; kostet: number }, gewinn: number | null, code = "de"): string {
  const erst = reifenSatz(code, m.achse), z = Math.round(m.kostet * 10), en = code === "en";
  if (code !== "de" && !en) return erst;
  const was = en ? (z < 1.5 ? "about a tenth" : z < 10 ? `about ${z} tenths` : z < 15 ? "about a second" : "well over a second") : z < 1.5 ? "rund ein Zehntel" : z < 10 ? `rund ${z} Zehntel` : z < 15 ? "rund eine Sekunde" : "deutlich über eine Sekunde";
  const s = Math.min(60, Math.max(5, Math.round((gewinn ?? 0) / 5) * 5));
  return [erst, en ? `That's costing you ${was} a lap in the corners.` : `Das kostet dich in den Kurven ${was} pro Runde.`,
    gewinn == null ? "" : en ? `On paper a stop for new tyres pays off, that's about ${s} seconds by the finish.` : `Rein rechnerisch lohnt sich ein Stopp für neue Reifen, das bringt bis ins Ziel rund ${s} Sekunden.`].filter(Boolean).join(" ");
}

/** Satz zum Profil: welcher Reifen am weitesten ist und wie lange es so weiterginge */
export function profilSatz(b: ReifenBild): string | null {
  const l = b.raeder.map((r, i) => ({ ...r, i })).filter((r) => r.rest != null).sort((x, y) => (y.jeRunde ?? 0) - (x.jeRunde ?? 0) || x.rest! - y.rest!), r = l[0];
  if (!r) return null;
  const name = RAD_NAMEN[r.i], stand = `Am stärksten nutzt sich der Reifen ${name} ab: noch ${Math.round(r.rest! * 100)} % Profil`;
  if (r.jeRunde == null || r.jeRunde < 1e-4) return r.rest! < 0.995 ? `${stand}.` : null;
  const in20 = Math.max(0, r.rest! - r.jeRunde * 20);
  return `${stand}, etwa ${zahl(r.jeRunde * 100, 1)} % je Runde. In 20 Runden wären es noch ${Math.round(in20 * 100)} %.`;
}
/** Vergleich zweier Stints in einem Satz */
export function stintVergleich(du: StintBild, anderer: StintBild): string | null {
  if (!du.tempo || !anderer.tempo || du.naesse || anderer.naesse) return null;
  const a = du.tempo.jeRunde * 10, b = anderer.tempo.jeRunde * 10, d = a - b, je = (x: number) => (Math.abs(x) < 0.05 ? "kaum etwas" : prozent(x));
  if (Math.abs(d) < 0.2) return "Beide Stints entwickeln sich fast gleich.";
  return `Auf 10 Runden ${a < 0 ? "verlierst" : "gewinnst"} du hier ${je(a)} Kurventempo, im anderen Stint ${a < 0 === b < 0 || Math.abs(b) < 0.05 ? "" : b < 0 ? "verlierst du " : "gewinnst du "}${je(b)}. ${d > 0 ? "Dieser Stint schont die Reifen besser." : "Der andere Stint schont die Reifen besser."}`;
}

/** Für den Renningenieur: benannte Werte, nur Gemessenes */
export function stintFuerKi(s: Stint): Record<string, unknown> | null {
  const b = stintAuswerten(s), r = reifenDesStints(s);
  if (!b.tempo && !r) return null;
  const r1 = (x: number, f = 10) => Math.round(x * f) / f, t = b.tempo;
  const aus: Record<string, unknown> = { runden_auf_diesen_reifen: s.runden.length };
  if (t) Object.assign(aus, {
    kurventempo_prozent_gegen_anfang: r1(t.gesamt), kurventempo_deutlich_veraendert: t.deutlich, kostet_je_runde_s: b.kostet != null ? r1(b.kostet, 100) : null,
    ...(b.ab != null ? { langsamer_ab_runde_auf_den_reifen: b.ab } : {}), ...(b.lenkung?.deutlich ? { lenkung_prozent_gegen_anfang: r1(b.lenkung.gesamt) } : {}),
    ...(b.heck?.deutlich ? { heck_grad_weiter_aussen: r1(b.heck.gesamt) } : {}), gibt_zuerst_nach: b.achse === "vorn" ? "Vorderreifen" : b.achse === "hinten" ? "Hinterreifen" : b.achse === "beide" ? "Vorder- und Hinterreifen" : null,
    ...(b.kurven.length ? { groesster_zuwachs: b.kurven.map((k) => `${k.name}: +${r1(k.s, 100)} s`) } : {}), ...(b.tank ? { tank_leichter_l: Math.round(b.tank) } : {}),
    ...(b.waermer != null && Math.abs(b.waermer) >= 2 ? { strecke_waermer_grad: Math.round(b.waermer) } : {}), ...(b.naesse ? { strecke_wurde: b.naesse } : {}), kurz: stintKopf(b),
  });
  if (r) aus.reifen = Object.fromEntries(r.raeder.map((x, i) => [RAD_NAMEN[i].replace(" ", "_"), {
    ...(x.rest != null ? { profil_prozent: Math.round(x.rest * 100) } : {}), ...(x.jeRunde != null ? { profil_je_runde_prozent: r1(x.jeRunde * 100, 100) } : {}),
    ...(x.zonen ? (eineTemperatur(x) ? { temperatur: Math.round(x.zonen[1]) } : { temperatur_links_mitte_rechts: x.zonen.map(Math.round) }) : {}), ...(x.druck != null ? { [`druck_${r.druck}_kpa`]: Math.round(x.druck) } : {}),
  }]));
  const wo = (x: "box" | "fahrt") => (x === "fahrt" ? "während der Fahrt" : "beim Halt in der Box");
  if (r) aus.reifen_gemessen = { ...(r.profil ? { profil: wo(r.profil) } : {}), ...(r.temperatur ? { temperatur: wo(r.temperatur) } : {}) };
  return aus;
}

// ---------------------------------------------------------------- Speichern
export const MAX_STINTS = 40;
/** Aufheben lohnt sich ab MIN_STINT Runden, die zählen – mit gemessenen Reifen (Box oder Telemetrie-Datei) schon ab drei */
export const lohnt = (s: Stint) => { const n = s.runden.filter(zaehlt).length; return n >= MIN_STINT || (n >= 3 && (!!s.messung || s.runden.some((r) => zaehlt(r) && !!r.reifen?.live.temp))); };
const ARTEN = ["gut", "fehler", "weg", "langsam"] as const;

/** derselbe Stint aus zwei Quellen (live und Telemetrie-Datei)? Gleiche Strecke, gleiches Auto und dieselben Zeiten in derselben
 *  Reihenfolge – einzelne gleiche Zeiten hat jeder gleichmäßige Fahrer auch in zwei verschiedenen Stints */
export function gleicherStint(a: Stint, b: Stint): boolean {
  if (a.d === b.d && a.strecke === b.strecke) return true;
  if (a.strecke !== b.strecke || a.auto !== b.auto || Math.abs(a.d - b.d) > 12 * 3_600_000) return false;
  const x = a.runden, y = b.runden, mindestens = Math.max(3, Math.min(x.length, y.length) * 0.6);
  for (let v = 1 - y.length; v < x.length; v++) {
    let paare = 0, gleich = 0;
    for (let i = Math.max(0, v); i < x.length && i - v < y.length; i++) { paare++; if (Math.abs(x[i].zeit - y[i - v].zeit) <= 0.05) gleich++; }
    if (gleich >= mindestens && gleich >= paare * 0.8) return true;
  }
  return false;
}
/** Stint aufnehmen: derselbe wird ersetzt (die vollständigere Fassung gewinnt, Reifenwerte beider bleiben), höchstens MAX_STINTS */
export function stintAufnehmen(liste: readonly Stint[], neu: Stint): Stint[] {
  if (!lohnt(neu)) return [...liste];
  let s = neu;
  const rest = liste.filter((a) => {
    if (!gleicherStint(a, s)) return true;
    const haupt = a.quelle === s.quelle || s.runden.length >= a.runden.length ? s : a, neben = haupt === s ? a : s;
    s = { ...haupt, runden: haupt.runden.map((r) => { const g = r.reifen ? null : neben.runden.find((x) => x.reifen && Math.abs(x.zeit - r.zeit) <= 0.05); return g ? { ...r, reifen: g.reifen } : r; }),
      ...(haupt.messung ?? neben.messung ? { messung: haupt.messung ?? neben.messung } : {}) };
    return false;
  });
  return [...rest, s].sort((a, b) => a.d - b.d).slice(-MAX_STINTS);
}

const ganz = (x: number | null | undefined, f: number) => (da(x) ? Math.round(x * f) : null);
const vierPacken = (v: Vier, f: number) => v.map((x) => ganz(x, f));
/** Platzsparend als ganze Zahlen (etwa 100 Zeichen je Runde) */
export function stintsPacken(l: readonly Stint[]): unknown {
  const stand = (s: Reifenstand) => [vierPacken(s.rest, 1e4), vierPacken(s.meter, 1), vierPacken(s.zonen, 10), vierPacken(s.druck, 10)];
  return { v: 1, s: l.map((s) => ({
    d: s.d, o: s.strecke, a: s.auto, z: s.sitzung, q: s.quelle === "datei" ? 1 : 0, l: ganz(s.laengeM, 1), n: s.regenreifen ? 1 : 0,
    k: s.abschnitte.map((a) => [Math.round(a.von * 1e5), Math.round(a.bis * 1e5), a.name, a.seite]),
    r: s.runden.map((r) => [r.nr, ganz(r.zeit, 1000), ARTEN.indexOf(r.art), ganz(r.lenkung, 10), ganz(r.heck, 100), ganz(r.sprit, 10), ganz(r.temp, 10), r.naesse, r.kurven.map((t) => Math.round(t * 1000)),
      ...(r.reifen ? [[vierPacken(r.reifen.rest, 1e5), vierPacken(r.reifen.zonen, 10), vierPacken(r.reifen.druck, 10), (r.reifen.live.rest ? 1 : 0) | (r.reifen.live.temp ? 2 : 0) | (r.reifen.live.druck ? 4 : 0)]] : [])]),
    ...(s.messung ? { m: [stand(s.messung.stand), vierPacken(s.messung.start, 1e4), s.messung.runden] } : {}),
  })) };
}
/** Gespeichertes streng prüfen: Falsches fällt weg, nie ein Absturz */
export function stintsLesen(roh: unknown): Stint[] {
  const liste = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
  const z = (x: unknown, von: number, bis: number, f = 1): number | null => (typeof x === "number" && Number.isFinite(x) && x >= von * f && x <= bis * f ? x / f : null);
  const text = (x: unknown) => (typeof x === "string" && x.trim() ? x.trim().slice(0, 120) : null);
  const viele = (x: unknown, n: number, von: number, bis: number, f: number): Vier => { const l = liste(x); return Array.from({ length: n }, (_, i) => z(l[i], von, bis, f)); };
  const aus: Stint[] = [];
  if (!roh || typeof roh !== "object") return aus;
  for (const e of liste((roh as { s?: unknown }).s).slice(-MAX_STINTS)) {
    if (!e || typeof e !== "object") continue;
    const o = e as Record<string, unknown>, d = z(o.d, Date.UTC(2015, 0, 1), Date.UTC(2100, 0, 1)), strecke = text(o.o), auto = text(o.a);
    const abschnitte = liste(o.k).slice(0, 200).flatMap((k): Abschnitt[] => {
      const [v, b, n, s] = liste(k), von = z(v, 0, 1, 1e5), bis = z(b, 0, 1, 1e5), name = text(n);
      return von != null && bis != null && bis > von && name ? [{ von, bis, name, seite: s === 1 ? 1 : s === -1 ? -1 : 0 }] : [];
    });
    if (d == null || !strecke || !auto || !abschnitte.length || abschnitte.length !== liste(o.k).length) continue;
    const runden = liste(o.r).slice(0, 500).flatMap((x): StintRunde[] => {
      const [nr, zeit, art, lenkung, heck, sprit, temp, naesse, kurven, reifen] = liste(x);
      const n = z(nr, 0, 1e6), t = z(zeit, 5, 7200, 1000), k = liste(kurven).map((y) => z(y, 0, 600, 1000)), w = typeof art === "number" ? ARTEN[art] : undefined, mit = w === "gut" || w === "fehler";
      if (n == null || t == null || !w || (mit && (k.length !== abschnitte.length || k.some((y) => y == null)))) return [];
      const re = Array.isArray(reifen) ? reifen : null, live = re && typeof re[3] === "number" ? re[3] : 0;
      return [{ nr: n, zeit: t, art: w, kurven: mit ? (k as number[]) : [], lenkung: z(lenkung, 0, 1000, 10), heck: z(heck, -90, 90, 100), sprit: z(sprit, 0, 500, 10), temp: z(temp, -40, 90, 10), naesse: z(naesse, 0, 7),
        ...(re ? { reifen: { rest: viele(re[0], 4, 0, 1, 1e5), zonen: viele(re[1], 12, 0, 300, 10), druck: viele(re[2], 4, 0, 1000, 10), live: { rest: !!(live & 1), temp: !!(live & 2), druck: !!(live & 4) } } } : {}) }];
    });
    const m = liste(o.m), st = liste(m[0]);
    const messung: ReifenMessung | null = st.length === 4 ? { stand: { rest: viele(st[0], 4, 0, 1, 1e4), meter: viele(st[1], 4, 0, 1e7, 1), zonen: viele(st[2], 12, 0, 300, 10), druck: viele(st[3], 4, 0, 1000, 10) }, start: viele(m[1], 4, 0, 1, 1e4), runden: z(m[2], 0, 1000) ?? 0 } : null;
    const s: Stint = { d, strecke, auto, sitzung: text(o.z), quelle: o.q === 1 ? "datei" : "live", laengeM: z(o.l, 100, 100_000), abschnitte, runden, ...(messung ? { messung } : {}), ...(o.n === 1 ? { regenreifen: true as const } : {}) };
    if (lohnt(s)) aus.push(s);
  }
  return aus.sort((a, b) => a.d - b.d);
}
