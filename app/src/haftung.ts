// Haftung der Reifen (Telemetrie-Lücke 22.12., Wunsch 24.12.: „Haftungsdiagramm“): Wie viel von dem, was die Reifen
// hergeben, nutzt du – beim Bremsen, Einlenken, in der Kurvenmitte und am Ausgang – und wie viel nutzt die Referenz?
//
// Ein Reifen überträgt nur eine begrenzte Kraft, egal ob längs (bremsen, beschleunigen), quer (Kurve) oder beides zugleich.
// Beide Kräfte stecken in jeder Runde: längs aus Tempo und Zeit, quer aus Tempo und Fahrtrichtung. Darum klappt das auch
// mit älteren und geteilten Runden, ohne zusätzliche Messwerte.
//
// Die Grenze eines Autos steht nirgends. Sie kommt aus den Runden selbst: so viel Kraft hat das Auto hier schon gehalten.
// Sie gilt je Tempo, weil Flügel bei mehr Tempo stärker andrücken – sonst sähe jede langsame Kurve so aus, als würde man
// Haftung verschenken. Umgekehrt gilt: Was das Auto bei wenig Tempo hält, hält es bei mehr Tempo erst recht. 100 % heißt also
// „mehr hat dieses Auto bei diesem oder weniger Tempo hier nie gezeigt“, nicht: „mehr ist unmöglich“.
// Nachgemessen an echten Runden (24.12.): Die Querkraft weicht vom Messwert der Simulation um 0,7 % ab, längs um 3 bis 5 %.
import { kurveText, RASTER, zahl, type Kurve } from "./analyse.ts";
import { tempoText } from "./einheiten.ts";
import type { Punkt } from "./runden.ts";

const G = 9.81;
/** Stellen je Runde: viermal so dicht wie das Raster (bei 5 km alle 1,25 m, auf 25 km noch alle 6 m) */
export const HF = 4;
export const HN = RASTER * HF;

/** Kräfte einer Runde auf HN+1 Stellen in g: quer (+ = Rechtskurve), laengs (+ = beschleunigen); v in m/s, dt = Sekunden bis
 *  zur nächsten Stelle. NaN = unbekannt */
export type Kraefte = { quer: Float32Array; laengs: Float32Array; v: Float32Array; dt: Float32Array };

/** so weit wird vor und nach jeder Stelle gemessen (s): kürzer rauscht, länger verwischt das Einlenken */
const HALB = 0.12;
const klemmen = (x: number) => Math.max(-6, Math.min(6, x));

/** Kräfte aus den Messpunkten einer Runde; null ohne Fahrtrichtung (ältere Runden) */
export function kraefte(punkte: readonly Punkt[]): Kraefte | null {
  const n = punkte.length;
  if (n < 100) return null;
  // Kurs = wohin das Auto wirklich fährt: Nase plus gemessener Schräglauf (beim Rutschen dreht die Nase schneller als der Kurs)
  let gemessen = 0;
  for (const p of punkte) if (p.q != null && Number.isFinite(p.q)) gemessen++;
  const mitQuer = gemessen > n * 0.95;
  const kurs = Float64Array.from(punkte, (p) => p.r + (mitQuer && p.v > 5 ? Math.asin(Math.max(-0.8, Math.min(0.8, (p.q ?? 0) / p.v))) : 0));
  const q = new Float64Array(n).fill(NaN), l = new Float64Array(n).fill(NaN);
  let a = 0, b = 0, da = 0;
  for (let i = 0; i < n; i++) {
    const t = punkte[i].t;
    while (punkte[a].t < t - HALB) a++;
    b = Math.max(b, i);
    while (b < n - 1 && punkte[b + 1].t <= t + HALB) b++;
    const x = a === i && i > 0 ? i - 1 : a, y = b === i && i < n - 1 ? i + 1 : b, dt = punkte[y].t - punkte[x].t;
    if (!(dt > 0.04 && dt < 1)) continue;
    l[i] = klemmen((punkte[y].v - punkte[x].v) / dt / G);
    const d = kurs[y] - kurs[x];
    if (!Number.isFinite(d)) continue;
    q[i] = klemmen(((Math.atan2(Math.sin(d), Math.cos(d)) / dt) * punkte[i].v) / G);
    da++;
  }
  if (da < n * 0.8) return null;
  const leer = () => new Float32Array(HN + 1);
  const k: Kraefte = { quer: leer(), laengs: leer(), v: leer(), dt: leer() };
  for (let i = 0, j = 0, vorher = 0; i <= HN; i++) {
    const s = i / HN;
    while (j < n - 2 && punkte[j + 1].a < s) j++;
    const p = punkte[j], r = punkte[j + 1], f = r.a > p.a ? Math.max(0, Math.min(1, (s - p.a) / (r.a - p.a))) : 0;
    // Lücke über mehr als 2 % der Runde: leer lassen statt quer durchzuziehen
    const luecke = r.a - p.a > 0.02;
    k.quer[i] = luecke ? NaN : q[j] + (q[j + 1] - q[j]) * f;
    k.laengs[i] = luecke ? NaN : l[j] + (l[j + 1] - l[j]) * f;
    k.v[i] = p.v + (r.v - p.v) * f;
    const t = p.t + (r.t - p.t) * f;
    if (i) k.dt[i - 1] = Math.max(0, t - vorher);
    vorher = t;
  }
  return k;
}

// ---------------------------------------------------------------- Grenze des Autos
/** Grenze in g je Tempostufe (Mitte der Stufe in m/s, steigt nie ab); runden = aus so vielen Runden */
export type Grenze = { stufen: Array<{ v: number; g: number }>; runden: number };

const STUFE = 4; // m/s je Tempostufe
/** so lange muss eine Runde die Kraft in einer Tempostufe insgesamt gehalten haben (s) – ein Schlag vom Randstein ist kürzer */
const HALTEN = 0.3;
/** ragt eine Runde in einer Stufe so weit über alle anderen hinaus, war es ein Rutscher oder eine Berührung */
const AUSREISSER = 1.12;

/** Kraft je Tempostufe, die eine Runde HALTEN Sekunden lang übertragen hat */
function gehalten(k: Kraefte): Map<number, number> {
  const stufen = new Map<number, Array<[g: number, dt: number]>>();
  for (let i = 0; i < HN; i++) {
    const g = Math.hypot(k.quer[i], k.laengs[i]), v = k.v[i];
    if (!(g > 0.25) || !(v > 6)) continue;
    const s = Math.floor(v / STUFE), l = stufen.get(s);
    if (l) l.push([g, k.dt[i]]);
    else stufen.set(s, [[g, k.dt[i]]]);
  }
  const aus = new Map<number, number>();
  for (const [s, l] of stufen) {
    l.sort((x, y) => y[0] - x[0]);
    let zeit = 0;
    for (const [g, dt] of l) if ((zeit += dt) >= HALTEN) { aus.set(s, g); break; }
  }
  return aus;
}
/** Grenze eines Autos aus seinen Runden (gleiche Strecke, ähnliche Nässe); null, wenn es zu wenig gibt */
export function grenze(liste: ReadonlyArray<Kraefte | null>): Grenze | null {
  const runden = liste.flatMap((k) => (k ? [gehalten(k)] : []));
  const nummern = [...new Set(runden.flatMap((m) => [...m.keys()]))].sort((x, y) => x - y);
  const stufen: Grenze["stufen"] = [];
  let bisher = 0;
  for (const s of nummern) {
    const l = runden.flatMap((m) => m.get(s) ?? []).sort((x, y) => y - x);
    bisher = Math.max(bisher, l.length > 2 && l[0] > l[1] * AUSREISSER ? l[1] : l[0]);
    stufen.push({ v: (s + 0.5) * STUFE, g: bisher });
  }
  return bisher > 0.4 ? { stufen, runden: runden.length } : null;
}
/** Grenze in g bei diesem Tempo (m/s), zwischen den Stufen gemischt */
export function grenzeBei(g: Grenze, v: number): number {
  const s = g.stufen;
  if (v <= s[0].v) return s[0].g;
  for (let i = 1; i < s.length; i++) if (v <= s[i].v) return s[i - 1].g + ((s[i].g - s[i - 1].g) * (v - s[i - 1].v)) / (s[i].v - s[i - 1].v);
  return s[s.length - 1].g;
}

/** Lage einer Stelle im Diagramm: x = Kurve (+ rechts), y = längs (+ Gas, − Bremse), 1 = Grenze bei diesem Tempo */
export function imDiagramm(k: Kraefte, i: number, g: Grenze): [x: number, y: number] {
  const w = grenzeBei(g, k.v[i]);
  return [k.quer[i] / w, k.laengs[i] / w];
}
/** Anteil der Haftung an einer Stelle (1 = alles, was das Auto hier schon gezeigt hat) */
export const nutzung = (k: Kraefte, i: number, g: Grenze): number => { const [x, y] = imDiagramm(k, i, g); return Math.hypot(x, y); };

// ---------------------------------------------------------------- Kurven in vier Phasen
export type Phase = "bremsen" | "einlenken" | "mitte" | "ausgang";
export const PHASEN: Record<Phase, string> = { bremsen: "Bremsen", einlenken: "Einlenken", mitte: "Kurvenmitte", ausgang: "Ausgang" };
/** eine Runde in einer Phase: Anteil = mittlere Nutzung (höchstens 1), Tempo, Längskraft (+ Gas, − Bremse) und Querkraft in g */
export type Seite = { anteil: number; kmh: number; laengs: number; quer: number };
export type PhasenWert = { phase: Phase; /** Stellen auf HN */ von: number; bis: number; ref: Seite; du: Seite };

const mittel = (von: number, bis: number, f: (i: number) => number): number => {
  let s = 0, n = 0;
  for (let i = von; i <= bis; i++) { const x = f(i); if (Number.isFinite(x)) { s += x; n++; } }
  return n >= (bis - von + 1) * 0.7 ? s / n : NaN;
};
/** ab dieser Verzögerung (g) wird gebremst – Ausrollen liegt darunter */
const BREMST = 0.35;

/** Haftung in den Phasen einer Kurve, beide Runden an denselben Stellen (nur die Bremszone hat jeder für sich) */
export function kurvenHaftung(k: Kurve, ref: Kraefte, du: Kraefte, gRef: Grenze, gDu: Grenze): PhasenWert[] {
  const s0 = Math.round(k.start * HF), s1 = Math.round(k.scheitel * HF), s2 = Math.min(HN, Math.round(k.ende * HF));
  let qm = 0;
  for (let i = s0; i <= s2; i++) if (Math.abs(ref.quer[i]) > qm) qm = Math.abs(ref.quer[i]);
  if (qm < 0.3) return [];
  // Von der Mitte aus nach vorn und hinten, solange die Referenz spürbar Kurvenkraft hat (Schikane: erster und letzter Teil)
  const rand = (schritt: 1 | -1, ziel: number, anteil: number) => {
    let e = s1, drin = false;
    for (let i = s1; i !== ziel; i += schritt) {
      if (Math.abs(ref.quer[i]) >= anteil * qm) { drin = true; e = i; }
      else if (drin) break;
    }
    return e;
  };
  const ein = rand(-1, s0, 0.35), aus = rand(1, s2, 0.25);
  const w = Math.max(HF, Math.round((aus - ein) * 0.12)), m0 = Math.max(ein, s1 - w), m1 = Math.min(aus, s1 + w);
  const werte: PhasenWert[] = [];
  const seite = (x: Kraefte, g: Grenze, [von, bis]: [number, number]): Seite => ({
    anteil: Math.min(1, mittel(von, bis, (i) => nutzung(x, i, g))), kmh: 3.6 * mittel(von, bis, (i) => x.v[i]),
    laengs: mittel(von, bis, (i) => x.laengs[i]), quer: mittel(von, bis, (i) => Math.abs(x.quer[i])),
  });
  const dazu = (phase: Phase, r: [number, number], d: [number, number]) => {
    if (r[1] - r[0] < HF || d[1] - d[0] < HF) return;
    const x: PhasenWert = { phase, von: Math.min(r[0], d[0]), bis: Math.max(r[1], d[1]), ref: seite(ref, gRef, r), du: seite(du, gDu, d) };
    if (Number.isFinite(x.ref.anteil + x.du.anteil)) werte.push(x);
  };
  // Bremsen: jeder ab seinem eigenen Bremspunkt – gefragt ist, wie fest gebremst wird; das Wann steht in der Tabelle
  const bremsAb = (x: Kraefte) => { for (let i = s0; i < ein; i++) if (x.laengs[i] < -BREMST) return i; return null; };
  const bR = bremsAb(ref), bD = bremsAb(du);
  if (bR != null && bD != null) dazu("bremsen", [bR, ein], [bD, ein]);
  dazu("einlenken", [ein, m0], [ein, m0]);
  dazu("mitte", [m0, m1], [m0, m1]);
  dazu("ausgang", [m1, aus], [m1, aus]);
  return werte;
}

const prozent = (x: number) => `${Math.round(x * 100)} %`;
/** ab diesem Unterschied lohnt ein Satz */
const DEUTLICH = 0.07;
export const WANN: Record<Phase, string> = { bremsen: "Beim Bremsen", einlenken: "Beim Einlenken", mitte: "In der Kurvenmitte", ausgang: "Am Ausgang" };
/** Was du in einer Phase anders machen kannst, wenn du weniger Haftung nutzt – Funk, Übungsplan und KI bauen darauf auf (ursachen.ts) */
export type RatArt = "fester" | "mitnehmen" | "gas" | "tempo";
/** Nur, was die Messwerte zeigen; null = nichts zu holen */
export function ratArt(w: PhasenWert): RatArt | null {
  const { ref, du } = w;
  if (w.phase === "bremsen") return du.laengs > ref.laengs + 0.05 ? "fester" : null;
  if (w.phase === "einlenken" && ref.laengs < -0.15 && du.laengs > ref.laengs + 0.08) return "mitnehmen";
  if (w.phase === "ausgang" && du.laengs < ref.laengs - 0.04) return "gas";
  return du.kmh < ref.kmh - 0.5 ? "tempo" : null; // gleich schnell mit weniger Kraft: dein Bogen ist weiter – das ist gut
}
const MEHR_TEMPO: Record<Phase, string> = { bremsen: "", einlenken: "Du kannst mit mehr Tempo einlenken.", mitte: "Hier trägt das Auto mehr Tempo.", ausgang: "Nimm mehr Tempo aus der Kurve mit hinaus." };
export const ratText = (r: RatArt, phase: Phase): string => (r === "fester" ? "Du kannst fester bremsen und dafür später anfangen."
  : r === "mitnehmen" ? "Nimm etwas Bremse mit in die Kurve und lass sie langsam los – so haben die Vorderräder mehr Halt."
    : r === "gas" ? "Geh früher ans Gas, während du die Lenkung öffnest." : MEHR_TEMPO[phase]);
/** Was der Unterschied in einer Phase heißt; null = praktisch gleich. gleich = selbes Auto bei gleicher Nässe (nur dann
 *  lassen sich Tempo und Bogen direkt vergleichen) */
export function phasenSatz(w: PhasenWert, gleich = true): { art: "reserve" | "eng"; rat: RatArt | null; text: string } | null {
  const { ref, du } = w, d = du.anteil - ref.anteil;
  if (d <= -DEUTLICH) {
    const rat = ratArt(w);
    return rat ? { art: "reserve", rat, text: `${WANN[w.phase]} nutzt du ${prozent(du.anteil)} der Haftung, die Referenz ${prozent(ref.anteil)}: ${ratText(rat, w.phase)}` } : null;
  }
  // mehr Querkraft bei weniger Tempo: Der Bogen ist enger (Kraft = Tempo² durch Halbmesser)
  if (gleich && d >= DEUTLICH && w.phase !== "bremsen" && du.quer > ref.quer * 1.05 && ref.kmh - du.kmh >= 2)
    return { art: "eng", rat: null, text: `${WANN[w.phase]} forderst du die Reifen mehr als die Referenz (${prozent(du.anteil)} statt ${prozent(ref.anteil)}) und bist trotzdem ${tempoText(ref.kmh - du.kmh)} langsamer: Dein Bogen ist enger. Nutz die ganze Breite der Strecke.` };
  return null;
}

// ---------------------------------------------------------------- Ganze Runde
export type HaftungsBild = {
  /** Mittel über alle Kurven je Phase */
  phasen: Array<{ phase: Phase; ref: number; du: number; kurven: number }>;
  /** Kurven, in denen am meisten Haftung übrig bleibt (größte zuerst): fehlt = Anteil im Schnitt der Kurve */
  reserve: Array<{ kurve: Kurve; fehlt: number; phase: Phase; ref: number; du: number }>;
  /** Kurven, in denen dein Bogen enger ist und du deshalb langsamer bist (größter Tempoverlust zuerst) */
  eng: Array<{ kurve: Kurve; phase: Phase; kmh: number }>;
};
export function haftungsBild(kurven: readonly Kurve[], ref: Kraefte, du: Kraefte, gRef: Grenze, gDu: Grenze, gleich = true): HaftungsBild | null {
  const summe = new Map<Phase, { ref: number; du: number; n: number }>(), reserve: HaftungsBild["reserve"] = [], eng: HaftungsBild["eng"] = [];
  for (const k of kurven) {
    const werte = kurvenHaftung(k, ref, du, gRef, gDu);
    let fehlt = 0, laenge = 0, groesste: PhasenWert | null = null, enger: PhasenWert | null = null;
    for (const w of werte) {
      const s = summe.get(w.phase) ?? { ref: 0, du: 0, n: 0 };
      s.ref += w.ref.anteil; s.du += w.du.anteil; s.n++;
      summe.set(w.phase, s);
      const l = w.bis - w.von;
      laenge += l;
      const art = phasenSatz(w, gleich)?.art;
      if (art === "eng" && (!enger || w.ref.kmh - w.du.kmh > enger.ref.kmh - enger.du.kmh)) enger = w;
      if (art !== "reserve") continue;
      fehlt += (w.ref.anteil - w.du.anteil) * l;
      if (!groesste || w.ref.anteil - w.du.anteil > groesste.ref.anteil - groesste.du.anteil) groesste = w;
    }
    if (groesste) reserve.push({ kurve: k, fehlt: fehlt / laenge, phase: groesste.phase, ref: groesste.ref.anteil, du: groesste.du.anteil });
    if (enger) eng.push({ kurve: k, phase: enger.phase, kmh: enger.ref.kmh - enger.du.kmh });
  }
  if (!summe.size) return null;
  const phasen = (Object.keys(PHASEN) as Phase[]).flatMap((phase) => { const s = summe.get(phase); return s ? [{ phase, ref: s.ref / s.n, du: s.du / s.n, kurven: s.n }] : []; });
  return { phasen, reserve: reserve.sort((x, y) => y.fehlt - x.fehlt), eng: eng.sort((x, y) => y.kmh - x.kmh) };
}

/** „bei 100 km/h 1,8 g, bei 200 km/h 2,3 g“ – nur für Tempo, bei dem wirklich gemessen wurde */
export function grenzeText(g: Grenze): string {
  const s = g.stufen, da = [60, 100, 150, 200, 250, 300].filter((v) => v / 3.6 >= s[0].v - STUFE && v / 3.6 <= s[s.length - 1].v + STUFE);
  const wahl = da.length > 2 ? [da.includes(100) ? 100 : da[0], da.includes(200) ? 200 : da[da.length - 1]] : da;
  return wahl.map((v) => `bei ${tempoText(v)} ${zahl(grenzeBei(g, v / 3.6), 1)} g`).join(", ");
}

/** für die KI: kurze Zahlen je Phase und die Kurven mit der größten Reserve */
export function haftungFuerKi(b: HaftungsBild | null): Record<string, unknown> | null {
  if (!b) return null;
  const p = (x: number) => Math.round(x * 100);
  return {
    was: "genutzte Reifenhaftung in Prozent (100 = mehr hat dieses Auto hier bei diesem Tempo nie gezeigt)",
    ...Object.fromEntries(b.phasen.map((x) => [x.phase === "mitte" ? "kurvenmitte" : x.phase, { du: p(x.du), referenz: p(x.ref) }])),
    groesste_reserve: b.reserve.slice(0, 3).map((r) => `${kurveText(r.kurve)}, ${PHASEN[r.phase]}: ${p(r.du)} statt ${p(r.ref)} %`),
    ...(b.eng.length ? { bogen_enger: b.eng.slice(0, 3).map((e) => `${kurveText(e.kurve)}, ${PHASEN[e.phase]}: ${tempoText(e.kmh)} langsamer`) } : {}),
  };
}
