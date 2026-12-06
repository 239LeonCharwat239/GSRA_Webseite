// „Genau hinsehen“ = Kurve für Kurve (Wunsch 06.12.: „Unterschied zum Zoom in den Diagrammen ist unklar“).
// Hier: die Messwerte einer Kurve für eine Runde (Bremsbeginn, Bremsdruck, langsamster Punkt, Gang, Vollgas, Lenkung,
// Zeit) und der Vergleich Referenz ↔ Du als fertige Zeilen. Gleiche Schwellen wie vergleichen() in analyse.ts
// (Bremse > 15 %, Gas > 90 %), damit die Zahlen zu den Sätzen der Tipps passen. Reine Rechnung, ohne Fenster prüfbar.
import { feinVon, zahl, type Kurve, type Spur } from "./analyse.ts";
import { tempoName, tempoWert, wegName, wegWert } from "./einheiten.ts";

export type KurvenWerte = {
  /** Meter vor dem Scheitel, an denen die Bremse über 15 % geht (null = nicht gebremst) */
  bremsVorM: number | null;
  /** stärkster Bremsdruck bis zum Scheitel, 0…1 (null = nicht gebremst) */
  bremsMax: number | null;
  /** langsamster Punkt der Kurve, km/h */
  minKmh: number;
  /** Gang im langsamsten Punkt */
  gang: number | null;
  /** Meter nach dem Scheitel bis Gas über 90 % (negativ = schon davor; null = nicht in der Kurve) */
  vollgasNachM: number | null;
  /** größter Lenkeinschlag, Grad */
  lenkGrad: number;
  /** Tempo am Kurvenende, km/h */
  ausgangKmh: number;
  /** Zeit von Kurvenbeginn bis Kurvenende, s */
  zeitS: number;
};

const erstes = (w: Float64Array, von: number, bis: number, ueber: number): number | null => {
  for (let i = von; i <= bis; i++) {
    if (w[i] <= ueber) continue;
    if (i === von || w[i] === w[i - 1]) return i;
    return i - 1 + Math.max(0, Math.min(1, (ueber - w[i - 1]) / (w[i] - w[i - 1])));
  }
  return null;
};

/** Messwerte einer Runde in einer Kurve (auf dem feinen Raster, wenn vorhanden) */
export function kurvenWerte(sp: Spur, k: Kurve, laengeM: number): KurvenWerte {
  const { s, f } = feinVon(sp);
  const n = s.t.length - 1;
  const sch = laengeM / Math.max(1, n);
  const grenze = (i: number) => Math.max(0, Math.min(n, Math.round(i)));
  const s0 = grenze(k.start * f), s1 = grenze(k.scheitel * f), s2 = grenze(k.ende * f);
  let minAt = s0;
  for (let i = s0; i <= s2; i++) if (s.v[i] < s.v[minAt]) minAt = i;
  const brems = erstes(s.b, s0, s1, 0.15);
  let bremsMax = 0, lenk = 0;
  for (let i = s0; i <= s1; i++) bremsMax = Math.max(bremsMax, s.b[i]);
  for (let i = s0; i <= s2; i++) lenk = Math.max(lenk, Math.abs(s.l[i]));
  const gas = erstes(s.g, minAt, s2, 0.9);
  const gang = Number.isFinite(s.gang[minAt]) ? Math.round(s.gang[minAt]) : null;
  return {
    bremsVorM: brems == null ? null : (s1 - brems) * sch,
    bremsMax: brems == null ? null : bremsMax,
    minKmh: s.v[minAt] * 3.6,
    gang,
    vollgasNachM: gas == null ? null : (gas - s1) * sch,
    lenkGrad: (lenk * 180) / Math.PI,
    ausgangKmh: s.v[s2] * 3.6,
    zeitS: Math.max(0, s.t[s2] - s.t[s0]),
  };
}

export type CheckZeile = {
  name: string;
  ref: string;
  du: string;
  /** Unterschied in Worten („8 m früher“), leer = gleich oder nicht vergleichbar */
  unterschied: string;
  /** schlechter für dich (rot) / besser (grün) / neutral */
  art: "verlust" | "gewinn" | "";
  hilfe: string;
};

// Meter bzw. Fuß und km/h bzw. mph je nach Einstellung; Unterschiede aus den gerundeten angezeigten Zahlen
const W = (x: number) => Math.round(wegWert(x));
const m = (x: number) => `${W(x)} ${wegName()}`;
const mz = (z: number) => `${z} ${wegName()}`;
const T = (kmh: number) => Math.round(tempoWert(kmh));
const kmhT = (kmh: number) => `${zahl(tempoWert(kmh), 0)} ${tempoName()}`;
/** 3 m Toleranz in der gewählten Einheit */
const TOL = () => wegWert(3);
/** innerhalb der Toleranz: genau gleich oder „fast gleich“ (die gerundeten Zahlen unterscheiden sich) */
const gleich = (d: number) => (d === 0 ? "gleich" : "fast gleich");
const gangText = (g: number | null) => (g == null ? "–" : g === 0 ? "N" : g < 0 ? "R" : String(g));

/** Zeilen für die Tabelle: Referenz, Du, Unterschied in Worten (aus Sicht „Du“) */
export function checkZeilen(r: KurvenWerte, x: KurvenWerte): CheckZeile[] {
  const zeilen: CheckZeile[] = [];
  // Bremsbeginn: mehr Meter vor dem Scheitel = früher
  {
    const d = r.bremsVorM != null && x.bremsVorM != null ? W(x.bremsVorM) - W(r.bremsVorM) : null;
    zeilen.push({
      name: "Bremsbeginn vor dem Scheitel",
      ref: r.bremsVorM == null ? "ohne Bremse" : m(r.bremsVorM),
      du: x.bremsVorM == null ? "ohne Bremse" : m(x.bremsVorM),
      unterschied: d == null || Math.abs(d) < TOL() ? (d == null ? "" : gleich(d)) : `${mz(Math.abs(d))} ${d > 0 ? "früher" : "später"}`,
      art: d == null || Math.abs(d) < TOL() ? "" : d > 0 ? "verlust" : "",
      hilfe: "Wo die Bremse über 15 % geht – gemessen bis zum Scheitel der Kurve",
    });
  }
  {
    const d = r.bremsMax != null && x.bremsMax != null ? Math.round(x.bremsMax * 100) - Math.round(r.bremsMax * 100) : null;
    zeilen.push({
      name: "Stärkster Bremsdruck",
      ref: r.bremsMax == null ? "–" : `${Math.round(r.bremsMax * 100)} %`,
      du: x.bremsMax == null ? "–" : `${Math.round(x.bremsMax * 100)} %`,
      unterschied: d == null || Math.abs(d) < 3 ? (d == null ? "" : gleich(d)) : `${Math.round(Math.abs(d))} % ${d > 0 ? "mehr" : "weniger"}`,
      art: "",
      hilfe: "Wie fest maximal gebremst wird – weniger Druck heißt meist: früher bremsen müssen",
    });
  }
  {
    const d = T(x.minKmh) - T(r.minKmh);
    zeilen.push({
      name: "Langsamster Punkt",
      ref: kmhT(r.minKmh),
      du: kmhT(x.minKmh),
      unterschied: Math.abs(d) < 1 ? "gleich" : `${Math.abs(d)} ${tempoName()} ${d > 0 ? "schneller" : "langsamer"}`,
      art: Math.abs(d) < 1 ? "" : d < 0 ? "verlust" : "gewinn",
      hilfe: "Mindesttempo in der Kurve – meist kurz vor oder am Scheitel",
    });
  }
  zeilen.push({
    name: "Gang dort",
    ref: gangText(r.gang),
    du: gangText(x.gang),
    unterschied: r.gang == null || x.gang == null || r.gang === x.gang ? (r.gang === x.gang && r.gang != null ? "gleich" : "") : `${Math.abs(x.gang - r.gang)} ${x.gang > r.gang ? "höher" : "tiefer"}`,
    art: "",
    hilfe: "Eingelegter Gang im langsamsten Punkt",
  });
  {
    const d = r.vollgasNachM != null && x.vollgasNachM != null ? W(x.vollgasNachM) - W(r.vollgasNachM) : null;
    const text = (v: number | null) => (v == null ? "nicht in der Kurve" : v >= 0 ? `${m(v)} danach` : `${m(-v)} davor`);
    zeilen.push({
      name: "Vollgas ab Scheitel",
      ref: text(r.vollgasNachM),
      du: text(x.vollgasNachM),
      unterschied: d == null || Math.abs(d) < TOL() ? (d == null ? "" : gleich(d)) : `${mz(Math.abs(d))} ${d > 0 ? "später" : "früher"}`,
      art: d == null || Math.abs(d) < TOL() ? "" : d > 0 ? "verlust" : "gewinn",
      hilfe: "Ab wo das Gas über 90 % steht – gemessen ab dem Scheitel",
    });
  }
  {
    const d = Math.round(x.lenkGrad) - Math.round(r.lenkGrad);
    zeilen.push({
      name: "Größter Lenkeinschlag",
      ref: `${Math.round(r.lenkGrad)}°`,
      du: `${Math.round(x.lenkGrad)}°`,
      unterschied: Math.abs(d) < 3 ? gleich(d) : `${Math.round(Math.abs(d))}° ${d > 0 ? "mehr" : "weniger"}`,
      art: "",
      hilfe: "Mehr Lenkung bei gleichem Tempo deutet auf Schieben über die Vorderräder (Untersteuern)",
    });
  }
  {
    const d = T(x.ausgangKmh) - T(r.ausgangKmh);
    zeilen.push({
      name: "Tempo am Kurvenende",
      ref: kmhT(r.ausgangKmh),
      du: kmhT(x.ausgangKmh),
      unterschied: Math.abs(d) < 1 ? "gleich" : `${Math.abs(d)} ${tempoName()} ${d > 0 ? "schneller" : "langsamer"}`,
      art: Math.abs(d) < 1 ? "" : d < 0 ? "verlust" : "gewinn",
      hilfe: "Wer hier schneller ist, gewinnt auf der ganzen folgenden Geraden",
    });
  }
  {
    const d = Math.round(x.zeitS * 100) / 100 - Math.round(r.zeitS * 100) / 100;
    zeilen.push({
      name: "Zeit für den Abschnitt",
      ref: `${zahl(r.zeitS, 2)} s`,
      du: `${zahl(x.zeitS, 2)} s`,
      unterschied: Math.abs(d) < 0.005 ? "gleich" : `${zahl(Math.abs(d), 2)} s ${d > 0 ? "länger" : "kürzer"}`,
      art: Math.abs(d) < 0.005 ? "" : d > 0 ? "verlust" : "gewinn",
      hilfe: "Vom Beginn der Bremszone bis zum Ende der Kurve – derselbe Abschnitt wie der Zeitverlust oben",
    });
  }
  return zeilen;
}

/** Welche Kurve wird gerade gezeigt? Die mit der größten Überdeckung – nur bei einem engen Ausschnitt (≤ 35 % der Runde) */
export function kurveImBereich(kurven: Kurve[], von: number, bis: number, n: number): Kurve | null {
  if (!(bis > von) || bis - von > n * 0.35) return null;
  let beste: Kurve | null = null, ueber = 0;
  for (const k of kurven) {
    const u = Math.min(bis, k.ende) - Math.max(von, k.start);
    if (u > ueber) { ueber = u; beste = k; }
  }
  return beste;
}
