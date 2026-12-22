// Strecke und Fahrlinien aus den Fahrdaten der Runden (21.12.) – für alle Runden ohne Telemetrie-Datei. fahrspur.ts
// rechnet Zähllinie und Abstand jeder Runde aus; hier entsteht daraus dasselbe wie aus einer Telemetrie-Datei: ein
// Streckenprofil mit Breite je Seite und Randsteinen auf der Seite, auf der das Auto sie wirklich berührt hat.
//
// Vorher galt ohne Telemetrie-Datei die gefahrene Runde selbst als Mitte einer überall 12 m breiten Strecke, die Seite der
// Randsteine war aus der Kurve geraten. Seit 22.12. liegt der Asphalt um die echte Mitte statt um die Zähllinie
// (ideallinie.ts) – beides zusammen war der Grund, warum ein Auto ganz am Rand in der Mitte oder links stand (Lédenon).
import { RASTER } from "./analyse.ts";
import { fahrspurBerechnen } from "./fahrspur.ts";
import { HALB_TYPISCH, mitteAusZaehllinie } from "./ideallinie.ts";
import { halbeBreiten, randsteineFinden, richtungen, seitenBreiten, zusammenfassen, type Streckenprofil } from "./profil.ts";
import { querMitteln } from "./querneigung.ts";
import type { Flaeche, Punkt } from "./runden.ts";

export type SpurRunde = { punkte: Punkt[]; flaechen?: Flaeche[]; gueltig: boolean; quer?: Float32Array };
export type StreckeAusRunden<R extends SpurRunde = SpurRunde> = {
  profil: Streckenprofil;
  /** je brauchbarer Runde: Abstand zur Zähllinie (= Ideallinie) auf dem Raster (Meter, + = rechts) */
  abstand: Map<R, Float64Array>;
};

/** Runde mit gemessener Querbewegung (App ab 21.12. oder Telemetrie-Datei)? Dann ist die Linie auf Dezimeter genau */
export const mitMessung = (punkte: readonly Punkt[]) => {
  let n = 0;
  for (let i = 0; i < punkte.length; i += 10) if (punkte[i].q != null) n++;
  return n * 10 >= punkte.length * 0.8;
};

const quantil = (w: number[], q: number) => (w.length ? [...w].sort((a, b) => a - b)[Math.min(w.length - 1, Math.floor(q * w.length))] : NaN);

/** Linie (x, y, z auf dem Raster) aus dem Abstand zur Zähllinie eines Profils – auch eines echten aus GPS: iRacing zählt
 *  die Meter immer entlang derselben Linie */
export function linieNeben(p: Pick<Streckenprofil, "x" | "y" | "z" | "zaehllinie">, abstand: ArrayLike<number>): Float32Array {
  const { x, y } = p.zaehllinie ?? p;
  const n = x.length - 1, h = richtungen(x, y, n), l = new Float32Array((n + 1) * 3);
  for (let i = 0; i <= n; i++) {
    l[i * 3] = x[i] + Math.cos(h[i]) * abstand[i];
    l[i * 3 + 1] = y[i] - Math.sin(h[i]) * abstand[i];
    l[i * 3 + 2] = p.z[i];
  }
  return l;
}

/** Abstand einer zusammengesetzten Runde (Geist: beste Abschnitte): je Abschnitt aus seiner Runde, an den Nahtstellen
 *  über ±12 Stellen weich gemischt. null, wenn eine beteiligte Runde keinen Abstand hat */
export function abstandZusammensetzen(abschnitte: ReadonlyArray<{ von: number; bis: number; quelle: number }>, quellen: ReadonlyArray<Float64Array | undefined>): Float64Array | null {
  const o = new Float64Array(RASTER + 1);
  for (const a of abschnitte) {
    const q = quellen[a.quelle];
    if (!q) return null;
    for (let i = a.von; i <= a.bis; i++) o[i] = q[i];
  }
  const W = 12;
  for (let k = 1; k < abschnitte.length; k++) {
    const a = quellen[abschnitte[k - 1].quelle]!, b = quellen[abschnitte[k].quelle]!, m = abschnitte[k].von;
    if (a === b) continue;
    for (let i = Math.max(0, m - W); i <= Math.min(RASTER, m + W); i++) {
      const t = (i - m + W) / (2 * W), f = t * t * (3 - 2 * t);
      o[i] = a[i] + (b[i] - a[i]) * f;
    }
  }
  return o;
}

/**
 * Strecke aus Runden: Mitte, Höhe (wenn gemessen), Breite je Seite, Randsteine – und je Runde ihr Abstand zur Zähllinie.
 * null, wenn keine Runde genügt (Lücken in den Daten, keine Fahrtrichtung).
 */
export function streckeAusRunden<R extends SpurRunde>(strecke: string, runden: readonly R[], laengeM: number): StreckeAusRunden<R> | null {
  const f = fahrspurBerechnen(runden.map((r) => r.punkte), laengeM);
  if (!f) return null;
  const n = RASTER;
  const abstand = new Map<R, Float64Array>();
  runden.forEach((r, i) => { const a = f.abstaende[i]; if (a) abstand.set(r, a); });
  if (!abstand.size) return null;
  const zaehllinie = { x: Float32Array.from(f.x), y: Float32Array.from(f.y) }, z = Float32Array.from(f.z);
  const echt = mitteAusZaehllinie(f.x, f.y);
  if (!echt) return null;
  const { versatz } = echt, mitte = { x: echt.x, y: echt.y, z };
  // Breite und Randsteine nur aus sauberen Runden, wenn es welche gibt (ein Ausflug macht die Strecke nicht breiter)
  const alle = [...abstand.entries()], sauber = alle.filter(([r]) => r.gueltig), laeufe = sauber.length ? sauber : alle;
  const funde = alle.flatMap(([r, a]) => randsteineFinden(r.flaechen ?? [], (i) => a[i] + versatz[i], n));
  // Typische halbe Breite: wo Autos auf dem Randstein waren, ist der Rand; ohne Randsteine die übliche Breite einer
  // Rennstrecke – breiter wird sie nur dort, wo wirklich auf Asphalt gefahren wurde (seitenBreiten)
  const rand = funde.filter((x) => x.art === "randstein");
  const halb = rand.length >= 3 ? Math.max(4.25, Math.min(7.5, quantil(rand.map((x) => x.abstand), 0.5) + 0.6)) : HALB_TYPISCH;
  // Örtlich und je Seite: nahe an einem berührten Randstein gilt dessen Abstand, weiter weg geht es zur typischen Breite
  // zurück
  const abfall = Math.exp(-(laengeM / n) / 60);
  const oertlich = (seite: 1 | -1): Float64Array => {
    const bekannt = new Float64Array(n + 1).fill(NaN);
    for (const x of rand) {
      if (x.seite !== seite) continue;
      for (let i = Math.floor(x.von * n); i <= Math.min(n, Math.ceil(x.bis * n)); i++) bekannt[i] = Number.isFinite(bekannt[i]) ? Math.max(bekannt[i], x.abstand + 0.6) : x.abstand + 0.6;
    }
    const summe = new Float64Array(n + 1).fill(0.35), wert = new Float64Array(n + 1).fill(0.35 * halb);
    for (const richtung of [1, -1]) {
      let g = 0, v = 0;
      for (let runde = 0; runde < 2; runde++) {
        for (let k = 0; k <= n; k++) {
          const i = richtung > 0 ? k : n - k;
          g *= abfall;
          if (Number.isFinite(bekannt[i])) { g = 1; v = bekannt[i]; }
          if (runde) { summe[i] += g; wert[i] += g * v; }
        }
      }
    }
    return wert.map((w, i) => Math.max(3.5, Math.min(9, w / summe[i])));
  };
  const breite = halb * 2;
  const linien = laeufe.map(([r, a]) => {
    const l = linieNeben({ ...zaehllinie, z }, a), x = new Float64Array(n + 1), y = new Float64Array(n + 1);
    for (let i = 0; i <= n; i++) { x[i] = l[i * 3]; y[i] = l[i * 3 + 1]; }
    return { x, y, flaechen: r.flaechen ?? [], luft: mitMessung(r.punkte) ? 1 : 0.5 };
  });
  const m2 = { ...mitte, breite };
  const seiten = seitenBreiten(m2, linien, { r: oertlich(1), l: oertlich(-1) }) ?? undefined;
  const quer = querMitteln(laeufe.map(([r]) => r.quer));
  let laenge = 0;
  for (let i = 1; i <= n; i++) laenge += Math.hypot(mitte.x[i] - mitte.x[i - 1], mitte.y[i] - mitte.y[i - 1]);
  return {
    abstand,
    profil: {
      strecke, datum: new Date().toISOString(), ursprung: { lat: 0, lon: 0 }, ...mitte, breite, halbe: halbeBreiten(m2, linien, null), ...(seiten ? { seiten } : {}), ...(quer ? { quer } : {}),
      flaechen: zusammenfassen(funde.map(({ art, von, bis, seite }) => ({ art, von, bis, seite }))), runden: f.runden, laengeM: laenge,
      zaehllinie, versatz, ausRunden: { gemessen: f.gemessen, mitHoehe: f.mitHoehe },
    },
  };
}
