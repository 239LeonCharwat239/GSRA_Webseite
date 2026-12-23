// Streckenkarte: Die Form der Strecke entsteht aus der aufgezeichneten Runde – aus Tempo und Fahrtrichtung
// (Richtung zur Nordrichtung). Schritt für Schritt aufsummiert ergibt das den Weg des Autos; die kleine
// Abweichung zwischen Ende und Anfang (Messungenauigkeit) wird gleichmäßig über die Runde verteilt, damit sich
// die Strecke schließt. So passt die Karte zu jeder Strecke (z. B. Monza), ohne fremde Kartendaten.
//
// Darstellung: Asphalt grau, darüber Farbe je Abschnitt – rot = hier verlierst du Zeit, grün = hier gewinnst du.

import type { Punkt } from "./runden.ts";
import { RASTER } from "./analyse.ts";
import { messfarben, mitDeckkraft, sehen } from "./farbsehen.ts";

export type Karte = { x: Float64Array; y: Float64Array; laenge: number };

const mittelWinkel = (a: number, b: number) => Math.atan2(Math.sin(a) + Math.sin(b), Math.cos(a) + Math.cos(b));

/** Baut die Karte aus einer Runde; null, wenn die Fahrtrichtung fehlt oder die Daten nicht reichen */
export function karteBauen(punkte: Punkt[], n = RASTER): Karte | null {
  const p = punkte.filter((q) => Number.isFinite(q.r) && Number.isFinite(q.t) && Number.isFinite(q.v));
  if (p.length < 50 || p.length < punkte.length * 0.9) return null;
  const x = new Float64Array(p.length);
  const y = new Float64Array(p.length);
  const s = new Float64Array(p.length);
  for (let i = 1; i < p.length; i++) {
    const dt = p[i].t - p[i - 1].t;
    if (!(dt >= 0) || dt > 2) return null; // Lücke: Karte wäre falsch
    const weg = ((p[i].v + p[i - 1].v) / 2) * dt;
    const h = mittelWinkel(p[i].r, p[i - 1].r);
    x[i] = x[i - 1] + weg * Math.sin(h); // Osten
    y[i] = y[i - 1] + weg * Math.cos(h); // Norden
    s[i] = s[i - 1] + weg;
  }
  const gesamt = s[s.length - 1];
  if (!(gesamt > 200)) return null;
  // Schließen: Abweichung Ende → Anfang anteilig über die Strecke verteilen
  const ex = x[x.length - 1] - x[0];
  const ey = y[y.length - 1] - y[0];
  if (Math.hypot(ex, ey) > gesamt * 0.15) return null; // zu ungenau (z. B. abgekürzt oder zurückgesetzt)
  for (let i = 0; i < p.length; i++) {
    x[i] -= (ex * s[i]) / gesamt;
    y[i] -= (ey * s[i]) / gesamt;
  }
  // Auf das Raster des Rundenvergleichs legen (gleicher Index = gleiche Stelle der Strecke)
  const kx = new Float64Array(n + 1);
  const ky = new Float64Array(n + 1);
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const a = i / n;
    while (j < p.length - 2 && p[j + 1].a < a) j++;
    const u = p[j];
    const w = p[j + 1];
    const f = w.a > u.a ? Math.min(1, Math.max(0, (a - u.a) / (w.a - u.a))) : 0;
    kx[i] = x[j] + (x[j + 1] - x[j]) * f;
    ky[i] = y[j] + (y[j + 1] - y[j]) * f;
  }
  return { x: kx, y: ky, laenge: gesamt };
}

/** Zeitverlust je Abschnitt aus dem Delta (geglättet): positiv = verloren */
export function verlustJeAbschnitt(delta: Float64Array, glaetten = 6): Float64Array {
  const n = delta.length - 1;
  const roh = new Float64Array(n);
  for (let i = 0; i < n; i++) roh[i] = delta[i + 1] - delta[i];
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let summe = 0;
    let z = 0;
    for (let k = Math.max(0, i - glaetten); k <= Math.min(n - 1, i + glaetten); k++) {
      summe += roh[k];
      z++;
    }
    out[i] = summe / z;
  }
  return out;
}

export type KartenOptionen = {
  verlust?: Float64Array | null;
  marken?: { i: number; text: string; wichtig?: boolean }[];
  punkt?: number | null;
  /** Ausschnitt (Raster-Stellen von–bis): nur diesen Teil der Strecke groß zeigen (Zoom auf eine Kurve) */
  ausschnitt?: { von: number; bis: number } | null;
  /** Autos beim Abspielen: Stelle im Raster (mit Bruchteil), Farbe, Name (steht neben dem Punkt) */
  autos?: Array<{ i: number; farbe: string; name?: string }>;
  /** Randsteine (rot-weiß) und Ausflüge neben die Strecke (orange) einer Runde – Streckenanteil 0…1 */
  flaechen?: Array<{ art: "randstein" | "neben"; von: number; bis: number; seite?: 1 | -1 }>;
  /** nah heran (Ausschnitt): Rand der Strecke je Seite in Metern und die wirklich gefahrenen Linien (21.12.) */
  rand?: { r: ArrayLike<number>; l: ArrayLike<number> } | null;
  linien?: Array<{ l: Float32Array; farbe: string; /** Ideallinie (22.12.): dünn gestrichelt */ gestrichelt?: boolean; /** Farbe je Stelle (Unter-/Übersteuern), sonst farbe */ farbeBei?: (i: number) => string | null }>;
};

/** Lage auf dem Bildschirm (für Klicks auf Kurvennummern): Raster-Stelle → x/y in CSS-Pixeln */
export type KartenProjektion = { x: (i: number) => number; y: (i: number) => number };

/** Wohin die Namensschilder (18 px hoch) neben den Autos kommen: links und rechts vom Punkt. Ist dafür kein Platz – schmale
 *  Karte, Auto am Rand –, dann über und unter die Punkte: Kein Schild verdeckt das andere oder ragt aus der Karte. */
export function schilderLegen(punkte: ReadonlyArray<{ x: number; y: number; w: number }>, breite: number, hoehe: number): Array<{ mitte: number; y: number }> {
  const hoch = (y: number) => Math.max(11, Math.min(hoehe - 11, y));
  const linker = punkte.length === 2 && punkte[1].x < punkte[0].x - 4 ? 1 : 0;
  const lage = punkte.map((p, k) => {
    const seite = punkte.length > 1 && k === linker ? -1 : 1;
    return { mitte: Math.max(p.w / 2 + 2, Math.min(breite - p.w / 2 - 2, p.x + seite * (p.w / 2 + 13))), y: hoch(p.y) };
  });
  if (lage.length === 2 && Math.abs(lage[0].mitte - lage[1].mitte) < (punkte[0].w + punkte[1].w) / 2 + 2 && Math.abs(lage[0].y - lage[1].y) < 20) {
    const oben = punkte[0].y <= punkte[1].y ? 0 : 1;
    lage[1 - oben].y = Math.max(31, hoch(punkte[1 - oben].y + 21));
    lage[oben].y = Math.min(lage[1 - oben].y - 20, hoch(punkte[oben].y - 21));
  }
  return lage;
}

/** Zeichnet die Karte passend in die Fläche (Norden oben); liefert die Projektion für Klicks */
export function karteZeichnen(canvas: HTMLCanvasElement, k: Karte, o: KartenOptionen = {}): KartenProjektion | null {
  const dpr = window.devicePixelRatio || 1;
  const breite = canvas.clientWidth;
  const hoehe = canvas.clientHeight;
  if (!breite || !hoehe) return null;
  canvas.width = Math.round(breite * dpr);
  canvas.height = Math.round(hoehe * dpr);
  const c = canvas.getContext("2d");
  if (!c) return null;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, breite, hoehe);

  const n = k.x.length - 1;
  // Grenzen: ganze Strecke oder nur der Ausschnitt (auch über Start/Ziel hinweg, wenn von > bis)
  const imAusschnitt = (i: number) => !o.ausschnitt || (o.ausschnitt.von <= o.ausschnitt.bis ? i >= o.ausschnitt.von && i <= o.ausschnitt.bis : i >= o.ausschnitt.von || i <= o.ausschnitt.bis);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < k.x.length; i++) {
    if (!imAusschnitt(i)) continue;
    const xx = k.x[i];
    if (xx < minX) minX = xx;
    if (xx > maxX) maxX = xx;
    if (k.y[i] < minY) minY = k.y[i];
    if (k.y[i] > maxY) maxY = k.y[i];
  }
  if (!Number.isFinite(minX)) return null;
  // im Ausschnitt mindestens 120 m zeigen (sonst wird eine kurze Gerade riesig)
  if (o.ausschnitt) {
    const mitteX = (minX + maxX) / 2, mitteY = (minY + maxY) / 2;
    const halb = Math.max(60, (maxX - minX) / 2, (maxY - minY) / 2);
    minX = mitteX - halb; maxX = mitteX + halb; minY = mitteY - halb; maxY = mitteY + halb;
  }
  const rand = o.ausschnitt ? 30 : 22;
  const mass = Math.min((breite - 2 * rand) / Math.max(1, maxX - minX), (hoehe - 2 * rand) / Math.max(1, maxY - minY));
  const ox = (breite - (maxX - minX) * mass) / 2;
  const oy = (hoehe - (maxY - minY) * mass) / 2;
  const X = (i: number) => ox + (k.x[i] - minX) * mass;
  const Y = (i: number) => hoehe - oy - (k.y[i] - minY) * mass;
  // Zwischenstellen (Autos beim Abspielen)
  const zwischen = (f: number, z: (i: number) => number) => {
    const g = Math.max(0, Math.min(n, f));
    const a = Math.floor(g), b = Math.min(n, a + 1);
    return z(a) + (z(b) - z(a)) * (g - a);
  };

  const linie = (farbe: string, dicke: number) => {
    c.strokeStyle = farbe;
    c.lineWidth = dicke;
    c.lineJoin = "round";
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(X(0), Y(0));
    for (let i = 1; i <= n; i++) c.lineTo(X(i), Y(i));
    c.closePath();
    c.stroke();
  };
  // Nah heran: echte Breite, Randsteine auf ihrer Seite, beide Fahrlinien – dort, wo wirklich gefahren wurde
  const nah = !!o.ausschnitt && !!o.rand && !!o.linien?.length && o.rand.r.length === n + 1 && mass > 0.9;
  const PX = (x: number) => ox + (x - minX) * mass, PY = (y: number) => hoehe - oy - (y - minY) * mass;
  const neben = (i: number, q: number): [number, number] => {
    const a = i === 0 ? n - 1 : i - 1, b = i === n ? 1 : i + 1, h = Math.atan2(k.x[b] - k.x[a], k.y[b] - k.y[a]);
    return [PX(k.x[i] + Math.cos(h) * q), PY(k.y[i] - Math.sin(h) * q)];
  };
  if (nah && o.rand) {
    const { r, l } = o.rand;
    c.fillStyle = "#2a3346";
    c.beginPath();
    for (let i = 0; i <= n; i++) c.lineTo(...neben(i, r[i]));
    for (let i = n; i >= 0; i--) c.lineTo(...neben(i, -l[i]));
    c.closePath();
    c.fill("evenodd");
    c.strokeStyle = "rgba(255,255,255,0.75)";
    c.lineWidth = 1.5;
    for (const s of [1, -1]) {
      c.beginPath();
      for (let i = 0; i <= n; i++) c.lineTo(...neben(i, s > 0 ? r[i] : -l[i]));
      c.stroke();
    }
  } else {
    linie("rgba(255,255,255,0.10)", 12);
    linie("#2a3346", 7);
  }

  // Zeitverlust: rot / grün je Abschnitt
  if (!nah && o.verlust && o.verlust.length === n) {
    let max = 0;
    for (const w of o.verlust) max = Math.max(max, Math.abs(w));
    if (max > 1e-6) {
      c.lineCap = "round";
      const mf = messfarben(), dick = sehen() !== "normal"; // sonst zusätzlich: verloren = dicke Linie, gewonnen = schmale
      for (let i = 0; i < n; i++) {
        const w = o.verlust[i] / max;
        if (Math.abs(w) < 0.12) continue;
        c.lineWidth = dick ? (w > 0 ? 8 : 3.5) : 5;
        c.strokeStyle = mitDeckkraft(w > 0 ? mf.verlust : mf.gewinn, Math.min(1, (dick ? 0.5 : 0.25) + Math.abs(w)));
        c.beginPath();
        c.moveTo(X(i), Y(i));
        c.lineTo(X(i + 1), Y(i + 1));
        c.stroke();
      }
    }
  }

  // Randsteine (rot-weiß gestrichelt) und Ausflüge (orange) – dort, wo das Auto selbst darüber fuhr
  for (const f of o.flaechen ?? []) {
    const von = Math.max(0, Math.floor(f.von * n)), bis = Math.min(n, Math.ceil(f.bis * n));
    if (bis < von) continue;
    // nah heran: auf der Seite, auf der das Auto ihn berührt hat (ohne bekannte Seite lieber gar nicht)
    if (nah && !f.seite) continue;
    const ort = (i: number): [number, number] => (nah && o.rand && f.seite ? neben(i, f.seite * ((f.seite > 0 ? o.rand.r : o.rand.l)[i] + (f.art === "neben" ? 1.5 : 0))) : [X(i), Y(i)]);
    const strich = (farbe: string, muster: number[], versatz: number) => {
      c.strokeStyle = farbe;
      c.lineWidth = f.art === "randstein" ? 5 : 6;
      c.lineCap = "butt";
      c.setLineDash(muster);
      c.lineDashOffset = versatz;
      c.beginPath();
      c.moveTo(...ort(von));
      for (let i = von + 1; i <= Math.max(bis, von + 1); i++) c.lineTo(...ort(Math.min(n, i)));
      c.stroke();
    };
    if (f.art === "randstein") {
      strich("#ffffff", [4, 4], 0);
      strich("#e11d2e", [4, 4], 4);
    } else strich("rgba(255,140,0,0.9)", [], 0);
    c.setLineDash([]);
  }

  if (nah) {
    c.lineJoin = "round";
    c.lineCap = "round";
    for (const z of o.linien ?? []) {
      if (z.l.length !== (n + 1) * 3) continue;
      const zug = (von: number, bis: number, farbe: string, dicke: number) => {
        c.strokeStyle = farbe;
        c.lineWidth = dicke;
        c.beginPath();
        for (let i = von; i <= bis; i++) c.lineTo(PX(z.l[i * 3]), PY(z.l[i * 3 + 1]));
        c.stroke();
      };
      if (z.gestrichelt) c.setLineDash([7, 6]);
      zug(0, n, z.farbe, z.gestrichelt ? 1.4 : 2.2);
      c.setLineDash([]);
      if (z.farbeBei) for (let i = 0; i < n; i++) { const f = z.farbeBei(i); if (f) zug(i, i + 1, f, 5); }
    }
  }

  // Start und Ziel: kurzer Querstrich
  const nx = -(Y(1) - Y(0));
  const ny = X(1) - X(0);
  const nl = Math.hypot(nx, ny) || 1;
  c.strokeStyle = "#ffffff";
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(X(0) - (nx / nl) * 9, Y(0) - (ny / nl) * 9);
  c.lineTo(X(0) + (nx / nl) * 9, Y(0) + (ny / nl) * 9);
  c.stroke();

  // Kurven-Nummern
  c.font = "bold 11px 'Segoe UI', system-ui, sans-serif";
  c.textAlign = "center";
  c.textBaseline = "middle";
  for (const m of o.marken ?? []) {
    if (m.i < 0 || m.i > n) continue;
    const r = m.wichtig ? 10 : 8;
    c.fillStyle = m.wichtig ? messfarben().verlust : "rgba(13,20,36,0.92)";
    c.strokeStyle = m.wichtig ? "#ffffff" : "rgba(255,255,255,0.35)";
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(X(m.i), Y(m.i), r, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = m.wichtig && sehen() !== "normal" ? "#0a0e14" : "#ffffff";
    c.fillText(m.text, X(m.i), Y(m.i) + 0.5);
  }

  // Auto bzw. Stelle unter der Maus
  if (o.punkt != null && o.punkt >= 0 && o.punkt <= n) {
    const i = Math.round(o.punkt);
    c.fillStyle = messfarben().du;
    c.strokeStyle = "#000";
    c.lineWidth = 2;
    c.beginPath();
    c.arc(X(i), Y(i), 6, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  }

  // Autos beim Abspielen (Referenz und Vergleich fahren gemeinsam)
  const punkte: Array<{ x: number; y: number; farbe: string; name?: string }> = [];
  for (const a of o.autos ?? []) {
    if (!Number.isFinite(a.i)) continue;
    c.fillStyle = a.farbe;
    c.strokeStyle = "#0b0c10";
    c.lineWidth = 2.5;
    // nah heran steht das Auto auf seiner eigenen Linie, sonst auf der Mitte der Strecke
    const eigene = nah ? o.linien?.find((z) => z.farbe === a.farbe && z.l.length === (n + 1) * 3)?.l : undefined;
    const ax = eigene ? zwischen(a.i, (i) => PX(eigene[i * 3])) : zwischen(a.i, X), ay = eigene ? zwischen(a.i, (i) => PY(eigene[i * 3 + 1])) : zwischen(a.i, Y);
    c.beginPath();
    c.arc(ax, ay, o.ausschnitt ? 8 : 6.5, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    punkte.push({ x: ax, y: ay, farbe: a.farbe, name: a.name });
  }
  // Namen neben den Punkten, ohne dass sich zwei Schilder überdecken (schilderLegen)
  c.font = "700 11px 'Segoe UI', system-ui, sans-serif";
  c.textAlign = "center";
  c.textBaseline = "middle";
  const schilder = punkte.flatMap((p) => p.name ? [{ x: p.x, y: p.y, w: c.measureText(p.name).width + 12, farbe: p.farbe, name: p.name }] : []);
  const lage = schilderLegen(schilder, breite, hoehe);
  schilder.forEach((p, k) => {
    const { mitte, y } = lage[k], w = p.w;
    c.fillStyle = p.farbe;
    c.beginPath();
    c.roundRect(mitte - w / 2, y - 9, w, 18, 6);
    c.fill();
    c.fillStyle = "#0a0e14";
    c.fillText(p.name, mitte, y + 0.5);
  });
  return { x: (i) => zwischen(i, X), y: (i) => zwischen(i, Y) };
}
