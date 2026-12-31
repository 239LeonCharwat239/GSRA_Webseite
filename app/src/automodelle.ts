// Eigene, vereinfachte Automodelle für die 3D-Ansicht (Wunsch 04.12.: „schicker als die Kästen“).
//
// Die Modelle aus iRacing sind verschlüsselt und geschützt – auslesen geht nicht und ist nicht erlaubt. Darum baut die App
// je Fahrzeugart ein eigenes Modell aus Querschnitten (wie Spanten im Bootsbau): GT-Wagen, Formelwagen, Prototyp.
// Maße in Metern, Ursprung Mitte Auto auf dem Boden; x rechts, y vorn, z oben. Ausgabe: Dreiecke mit Normalen und
// Farbe; der vierte Wert ist das Material (szene3d.ts): 0 matt, 1 Lack (die Szene färbt ihn in der Farbe des Autos und
// lässt ihn glänzen), 4 Glas (spiegelt), 5 Leuchte, 9 Metall, 10 drehende Felge (verwischt), 11 Karbon, 12 Reifen.
// Für die Cockpit-Kamera (Wunsch 04.12.: „ins Cockpit reinsetzen“) gibt es je Art einen Innenraum mit Armaturenbrett,
// Säulen bzw. Halo und ein eigenes Lenkrad, das sich mit dem Lenkwinkel der Runde dreht.
//
// Runder statt kantig (Wunsch 04.12.: „fast wie ein Spiel, nicht so kantig“): Querschnitte als Superellipse mit 20 Ecken,
// längs weich zwischen den Spanten verlaufend, Normalen je Ecke gemittelt (weiche Schattierung); Räder mit runden
// Reifenschultern und Speichenfelge, Rohre für Halo, Käfig und Griffe. Alles wird einmal je Art gebaut (wenige
// Tausend Ecken) – Ladezeit und Bildrate bleiben auch auf schwachen Geräten gleich.

import { abgerundet, fahrerBauen, formelCockpit, innenraumBauen, lenkradBauen, lenkradZier } from "./cockpit.ts";
import type { AutoMasse } from "./auto-datei.ts";
import { CUP, CUP_KANZEL, GT, GT_KANZEL, PROTO, PROTO_KANZEL, RADHAUS_LUFT, type Form } from "./karosserie.ts";

/** cup = Tourenwagen und Markenpokale (kompaktes Coupé ohne großen Flügel, z. B. GR86 oder MX-5) */
export type AutoTyp = "gt" | "formel" | "prototyp" | "cup";
export type Modell = { daten: Float32Array; ecken: number };
/** Material (siehe szene3d.ts): 0 matt, 1 Lack, 4 Glas, 5 Leuchte, 9 Metall, 10 Felge in schneller Drehung, 11 Karbon, 12 Reifen,
 *  14 Bildschirm (Farbe = Lage im Bild), 15 Bremsscheibe, 18 Kanzel (Lack mit Scheiben, die der Bildpunkt-Rechner einsetzt) */
export type Mat = 0 | 1 | 4 | 5 | 9 | 10 | 11 | 12 | 14 | 15 | 18;
const mat = (m: boolean | Mat): Mat => (m === true ? 1 : m === false ? 0 : m);

/** Fahrzeugart aus dem Namen (iRacing CarScreenName); unbekannt = GT */
export function autoTyp(name: string | null | undefined): AutoTyp {
  const n = (name ?? "").toLowerCase();
  if (/(formula|formel|\bf[1-4]\b|fr2\.0|fr3\.5|super formula|sf2[0-9]|dallara[ -](f3|ir|il|dw)|\bir-?(18|01|05)\b|indy|skip[ -]barber|(pro|star)[ -]mazda|usf[ -]?2000|lotus[ -](49|79)|williams.*fw|mp4-?30|mercedes-amg.* w1[0-9]|mercedes-amg-w1[0-9]|\bvee\b|ff ?1600|\bdw-?12)/.test(n)) return "formel";
  if (/(lmp|lmdh|\bgtp\b|hypercar|\bdpi\b|ligier js|radical|v-series\.r|arx[ -]?0|m hybrid|\b963\b|\b499p\b|p217|p320|riley|r18|\b919\b|ts0[0-9]0|\blmh\b|valkyrie|daytona prototype)/.test(n)) return "prototyp";
  if (/gt[1-4e]\b|gt3|gt4/.test(n)) return "gt";
  if (/(gr ?86|\bbrz\b|mx-5|miata|clio|\bm2\b|tcr\b|\btc\b|rs ?3 lms|jetta|wrx|optima|solstice|cruze|civic|elantra|i30|\bcup\b|nascar|stock|camaro|mustang|xfinity|truck|legends|late model|street stock|sprint car|micro|midget|modified|beetle|fiesta|subaru|cross ?car|off.?road|pro ?-?[24]\b|charger|silverado|tundra|caterham|spec[ -]racer|sports? ?coupe|\barca\b|taurus|monte carlo|gen ?4\b|silver crown)/.test(n) && !/porsche|\b992\b|\b991\b|ferrari|lamborghini/.test(n)) return "cup";
  return "gt";
}

export type Farbe = [number, number, number];
type V = number[];
const LACK: Farbe = [1, 1, 1];
const KOHLE: Farbe = [0.13, 0.13, 0.15];
const REIFEN: Farbe = [0.07, 0.07, 0.075];
const FELGE: Farbe = [0.6, 0.62, 0.66];
const FELGE_TIEF: Farbe = [0.05, 0.05, 0.06];
const RUECKLICHT: Farbe = [0.95, 0.12, 0.1];

const minus = (a: V, b: V) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const kreuz = (a: V, b: V) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const punkt = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const normiert = (a: V) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Querschnitt an der Stelle y: halbe Breite w, Unterkante z0, Oberkante z1, Rundung r (0,2 eckig … 0,6 rund) */
type Spant = { y: number; w: number; z0: number; z1: number; r: number };

export class Bauer {
  private w: number[] = [];
  private tf: { o: V; c: number; s: number; cg: number; sg: number } | null = null;
  private ecke(p: V, n: V, f: Farbe, m: Mat) {
    const t = this.tf;
    if (t) {
      const dreh = (a: V) => { const y = a[1] * t.c - a[2] * t.s, z = a[1] * t.s + a[2] * t.c; return [a[0] * t.cg - y * t.sg, a[0] * t.sg + y * t.cg, z]; };
      const q = dreh(p);
      p = [q[0] + t.o[0], q[1] + t.o[1], q[2] + t.o[2]];
      n = dreh(n);
    }
    this.w.push(p[0], p[1], p[2], n[0], n[1], n[2], f[0], f[1], f[2], m);
  }
  /** alles in f an die Stelle o setzen: die Vorderseite (−y) schaut um `neigung` nach oben und um `gier` nach links (Bogenmaß) */
  mit(o: V, neigung: number, gier: number, f: () => void) {
    const alt = this.tf;
    this.tf = { o, c: Math.cos(neigung), s: -Math.sin(neigung), cg: Math.cos(gier), sg: -Math.sin(gier) };
    f();
    this.tf = alt;
  }
  /** Bildschirm-Fläche a (links unten), b (rechts unten), c (rechts oben), d (links oben); lage = Ausschnitt der Bildtafel */
  bild(a: V, b: V, c: V, d: V, lage: readonly [number, number, number, number]) {
    const n = normiert(kreuz(minus(b, a), minus(d, a))), [u0, v0, u1, v1] = lage;
    const e = (p: V, u: number, v: number) => this.ecke(p, n, [u, v, 0], 14);
    e(a, u0, v1); e(b, u1, v1); e(c, u1, v0);
    e(a, u0, v1); e(c, u1, v0); e(d, u0, v0);
  }
  /**
   * Schlauch entlang einer Punktfolge (weich verbunden): Griffe, Säulen, Käfig. bezug = Richtung, die im Querschnitt fest
   * bleibt (nicht gleichlaufend mit dem Weg); flach = Dicke in dieser Richtung. zu = geschlossener Ring (letzter Punkt =
   * erster), offen = ohne Kappen, sonst enden beide Seiten rund.
   */
  schlauch(punkte: V[], r: number | number[], f: Farbe, m: Mat, o: { flach?: number; bezug?: V; seiten?: number; unter?: number; zu?: boolean; offen?: boolean } = {}) {
    const { flach = 1, bezug = [0, 0, 1], seiten = 12, unter = 5, zu = false, offen = false } = o, n = punkte.length;
    const P = (i: number) => (zu ? punkte[(((i % (n - 1)) + n - 1) % (n - 1))] : punkte[Math.max(0, Math.min(n - 1, i))]), Ra = (i: number) => (typeof r === "number" ? r : r[Math.max(0, Math.min(n - 1, i))]);
    const mitte: V[] = [], dick: number[] = [];
    for (let i = 0; i + 1 < n; i++) {
      for (let k = 0; k < unter; k++) {
        const u = k / unter, [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
        mitte.push([0, 1, 2].map((j) => 0.5 * (2 * b[j] + (-a[j] + c[j]) * u + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u + (-a[j] + 3 * b[j] - 3 * c[j] + d[j]) * u * u * u)));
        dick.push(Ra(i) + (Ra(i + 1) - Ra(i)) * (u * u * (3 - 2 * u)));
      }
    }
    mitte.push(P(n - 1));
    dick.push(Ra(n - 1));
    const L = mitte.length, ringe: Array<{ p: V[]; n: V[] }> = [];
    const ring = (i: number, schrumpf: number, vor: number) => {
      const t = normiert(zu ? minus(mitte[(i + 1) % (L - 1)], mitte[(i - 1 + L - 1) % (L - 1)]) : minus(mitte[Math.min(L - 1, i + 1)], mitte[Math.max(0, i - 1)]));
      const q = punkt(bezug, t), v = normiert([bezug[0] - t[0] * q, bezug[1] - t[1] * q, bezug[2] - t[2] * q]), w = kreuz(t, v), rr = dick[i];
      const p: V[] = [], nn: V[] = [];
      for (let k = 0; k <= seiten; k++) {
        const a = (k / seiten) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
        p.push([0, 1, 2].map((j) => mitte[i][j] + (w[j] * c + v[j] * s * flach) * rr * schrumpf + t[j] * vor * rr));
        nn.push(normiert([0, 1, 2].map((j) => (w[j] * c + (v[j] * s) / flach) * schrumpf + t[j] * vor)));
      }
      ringe.push({ p, n: nn });
    };
    const kappe = !zu && !offen;
    if (kappe) for (const w of [1.5, 1.0, 0.5]) ring(0, Math.cos(w), -Math.sin(w));
    for (let i = 0; i < L; i++) ring(i, 1, 0);
    if (kappe) for (const w of [0.5, 1.0, 1.5]) ring(L - 1, Math.cos(w), Math.sin(w));
    for (let i = 0; i + 1 < ringe.length; i++) for (let k = 0; k < seiten; k++) {
      const a = ringe[i], b = ringe[i + 1];
      this.viereckN(a.p[k], a.n[k], a.p[k + 1], a.n[k + 1], b.p[k + 1], b.n[k + 1], b.p[k], b.n[k], f, m);
    }
  }
  /** Platte mit beliebigem Umriss (x, z) von y0 (vorn, zum Fahrer) bis y1, vorn mit Fase */
  platte(umriss: ReadonlyArray<readonly [number, number]>, y0: number, y1: number, fase: number, f: Farbe, m: Mat) {
    const n = umriss.length, mx = umriss.reduce((s, p) => s + p[0], 0) / n, mz = umriss.reduce((s, p) => s + p[1], 0) / n;
    const innen = umriss.map(([x, z]) => { const l = Math.hypot(x - mx, z - mz) || 1, k = Math.max(0, 1 - fase / l); return [mx + (x - mx) * k, mz + (z - mz) * k]; });
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, [ax, az] = umriss[i], [bx, bz] = umriss[j], [cx, cz] = innen[i], [dx, dz] = innen[j];
      this.dreieck([mx, y0, mz], [cx, y0, cz], [dx, y0, dz], f, m);
      this.viereck([cx, y0, cz], [ax, y0 + fase, az], [bx, y0 + fase, bz], [dx, y0, dz], f, m);
      this.viereck([ax, y0 + fase, az], [ax, y1, az], [bx, y1, bz], [bx, y0 + fase, bz], f, m);
      this.dreieck([mx, y1, mz], [bx, y1, bz], [ax, y1, az], f, m);
    }
  }
  /** runder Knopf auf der Ebene durch p, Kappe zeigt nach −y, h hoch, Kante gebrochen */
  knopf(p: V, r: number, h: number, f: Farbe, m: Mat, n = 14) {
    const P = (k: number, rr: number, y: number) => [p[0] + Math.cos((k / n) * 2 * Math.PI) * rr, p[1] - y, p[2] + Math.sin((k / n) * 2 * Math.PI) * rr];
    const N = (k: number, vor: number) => normiert([Math.cos((k / n) * 2 * Math.PI), -vor, Math.sin((k / n) * 2 * Math.PI)]);
    const weich = n > 9, kn = (k: number, s: number, vor: number) => (weich ? N(k + s, vor) : N(k + 0.5, vor));
    for (let k = 0; k < n; k++) {
      this.viereckN(P(k, r, 0), kn(k, 0, 0), P(k + 1, r, 0), kn(k, 1, 0), P(k + 1, r, h * 0.7), kn(k, 1, 0.25), P(k, r, h * 0.7), kn(k, 0, 0.25), f, m);
      this.viereckN(P(k, r, h * 0.7), kn(k, 0, 0.6), P(k + 1, r, h * 0.7), kn(k, 1, 0.6), P(k + 1, r * 0.82, h), kn(k, 1, 2), P(k, r * 0.82, h), kn(k, 0, 2), f, m);
      this.dreieck([p[0], p[1] - h, p[2]], P(k, r * 0.82, h), P(k + 1, r * 0.82, h), f, m);
    }
  }
  dreieck(a: V, b: V, c: V, f: Farbe, lack: boolean | Mat) {
    const n = normiert(kreuz(minus(b, a), minus(c, a)));
    const m = mat(lack);
    for (const p of [a, b, c]) this.ecke(p, n, f, m);
  }
  viereck(a: V, b: V, c: V, d: V, f: Farbe, lack: boolean | Mat) {
    this.dreieck(a, b, c, f, lack);
    this.dreieck(a, c, d, f, lack);
  }
  /** Viereck mit Normale je Ecke (weich schattiert) */
  viereckN(a: V, na: V, b: V, nb: V, c: V, nc: V, d: V, nd: V, f: Farbe, lack: boolean | Mat) {
    const m = mat(lack);
    this.ecke(a, na, f, m); this.ecke(b, nb, f, m); this.ecke(c, nc, f, m);
    this.ecke(a, na, f, m); this.ecke(c, nc, f, m); this.ecke(d, nd, f, m);
  }
  /** Quader von–bis (Flügel, Splitter, kleine Teile) */
  quader(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, f: Farbe, lack: boolean | Mat = false) {
    const p = (x: number, y: number, z: number) => [x, y, z];
    this.viereck(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), f, lack); // oben
    this.viereck(p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), p(x1, y0, z0), f, lack); // unten
    this.viereck(p(x0, y1, z0), p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), f, lack); // vorn
    this.viereck(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1), f, lack); // hinten
    this.viereck(p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), p(x1, y0, z1), f, lack); // rechts
    this.viereck(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), f, lack); // links
  }
  /**
   * Glatter Körper aus Spanten (von hinten nach vorn): Querschnitt als Superellipse (r klein = kastig mit runden Ecken,
   * r groß = rund), oben leicht eingezogen, längs weich zwischen den Spanten (Catmull-Rom, ohne Überschwingen), Nase und
   * Heck abgerundet. Normalen je Ecke aus den Nachbarn → weiche Schattierung. cx = seitlicher Versatz.
   */
  koerper(s: Spant[], f: Farbe, lack: boolean | Mat, cx = 0, um = 20, teile = 3) {
    const ein = (q: Spant, dy: number): Spant => {
      const h = q.z1 - q.z0;
      return { y: q.y + dy, w: q.w * 0.86, z0: q.z0 + h * 0.1, z1: q.z1 - h * 0.12, r: Math.min(0.6, q.r + 0.08) };
    };
    const rand = Math.min(0.06, Math.abs(s[s.length - 1].y - s[0].y) * 0.05);
    const alle = [ein(s[0], -rand), ...s, ein(s[s.length - 1], rand)];
    const ringe: Spant[] = [];
    for (let k = 0; k + 1 < alle.length; k++) {
      const p0 = alle[Math.max(0, k - 1)], p1 = alle[k], p2 = alle[k + 1], p3 = alle[Math.min(alle.length - 1, k + 2)];
      const schritte = k === 0 || k === alle.length - 2 ? 1 : teile;
      for (let t = 0; t < schritte; t++) {
        const u = t / schritte;
        const cr = (key: "w" | "z0" | "z1") => {
          const a = p0[key], b = p1[key], c = p2[key], d = p3[key];
          const v = 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u);
          return Math.min(Math.max(b, c) + 0.25 * Math.abs(c - b), Math.max(Math.min(b, c) - 0.25 * Math.abs(c - b), v));
        };
        ringe.push({ y: p1.y + (p2.y - p1.y) * u, w: cr("w"), z0: cr("z0"), z1: cr("z1"), r: p1.r + (p2.r - p1.r) * u });
      }
    }
    ringe.push(alle[alle.length - 1]);
    const ecke = (q: Spant, i: number) => {
      const wi = (i / um) * 2 * Math.PI, c = Math.cos(wi), sn = Math.sin(wi);
      const p = Math.max(2, Math.min(6, 2 + (0.62 - q.r) * 9));
      const ex = 2 / p, ez = 2 / (sn < 0 ? Math.max(p, 4.5) : p); // unten flacher (Boden)
      const hz = (q.z1 - q.z0) / 2, zc = (q.z0 + q.z1) / 2;
      const einzug = 1 - 0.07 * Math.max(0, sn) ** 2; // oben etwas schmaler
      return [cx + q.w * einzug * Math.sign(c) * Math.abs(c) ** ex, q.y, zc + hz * Math.sign(sn) * Math.abs(sn) ** ez];
    };
    const G = ringe.map((q) => Array.from({ length: um }, (_, i) => ecke(q, i)));
    const N = G.map((ring, k) => ring.map((p, i) => {
      const t1 = minus(ring[(i + 1) % um], ring[(i - 1 + um) % um]);
      const t2 = minus(G[Math.min(G.length - 1, k + 1)][i], G[Math.max(0, k - 1)][i]);
      let n = kreuz(t1, t2);
      const aus = [p[0] - cx, 0, p[2] - (ringe[k].z0 + ringe[k].z1) / 2];
      if (punkt(n, aus) < 0) n = [-n[0], -n[1], -n[2]];
      return normiert(n);
    }));
    for (let k = 0; k + 1 < G.length; k++) {
      for (let i = 0; i < um; i++) {
        const j = (i + 1) % um;
        this.viereckN(G[k][i], N[k][i], G[k][j], N[k][j], G[k + 1][j], N[k + 1][j], G[k + 1][i], N[k + 1][i], f, lack);
      }
    }
    // Deckel hinten und vorn (klein, weil die Enden eingezogen sind)
    // (Umlaufsinn so, dass die Normale nach außen zeigt – daran erkennt der Bildpunkt-Rechner Lufteinlässe)
    const vorn = s[s.length - 1].y > s[0].y ? 1 : 0;
    [G[0], G[G.length - 1]].forEach((ring, e) => {
      const m = [0, 1, 2].map((a) => ring.reduce((s2, p) => s2 + p[a], 0) / um);
      for (let i = 0; i < um; i++) {
        const p = ring[i], q = ring[(i + 1) % um];
        if (e === vorn) this.dreieck(m, q, p, f, lack);
        else this.dreieck(m, p, q, f, lack);
      }
    });
  }
  /** Rohr von a nach b (Halo, Käfig, Querlenker, Griffe), weich schattiert, Enden zu */
  rohr(a: V, b: V, r: number, f: Farbe, lack: boolean | Mat, seiten = 10) {
    const t = normiert(minus(b, a));
    const u = normiert(kreuz(t, Math.abs(t[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), v = kreuz(t, u);
    const n = (k: number) => {
      const w = (k / seiten) * 2 * Math.PI;
      return [u[0] * Math.cos(w) + v[0] * Math.sin(w), u[1] * Math.cos(w) + v[1] * Math.sin(w), u[2] * Math.cos(w) + v[2] * Math.sin(w)];
    };
    const auf = (p: V, d: V) => [p[0] + d[0] * r, p[1] + d[1] * r, p[2] + d[2] * r];
    for (let k = 0; k < seiten; k++) {
      const n0 = n(k), n1 = n(k + 1);
      this.viereckN(auf(a, n0), n0, auf(b, n0), n0, auf(b, n1), n1, auf(a, n1), n1, f, lack);
      this.dreieck(a, auf(a, n1), auf(a, n0), f, lack);
      this.dreieck(b, auf(b, n0), auf(b, n1), f, lack);
    }
  }
  /** Leiste quer von x0 bis x1 mit Querschnitt in y–z (Armaturenbrett, Hutze), weich schattiert, Enden zu */
  leiste(x0: number, x1: number, profil: Array<[number, number]>, f: Farbe, lack: boolean | Mat) {
    const n = profil.map((p, i) => {
      const a = profil[Math.max(0, i - 1)], b = profil[Math.min(profil.length - 1, i + 1)];
      return normiert([0, b[1] - a[1], -(b[0] - a[0])]);
    });
    for (let i = 0; i + 1 < profil.length; i++) {
      const [ya, za] = profil[i], [yb, zb] = profil[i + 1];
      this.viereckN([x0, ya, za], n[i], [x1, ya, za], n[i], [x1, yb, zb], n[i + 1], [x0, yb, zb], n[i + 1], f, lack);
    }
    const my = profil.reduce((s, p) => s + p[0], 0) / profil.length, mz = profil.reduce((s, p) => s + p[1], 0) / profil.length;
    for (const x of [x0, x1]) {
      for (let i = 0; i + 1 < profil.length; i++) this.dreieck([x, my, mz], [x, profil[i][0], profil[i][1]], [x, profil[i + 1][0], profil[i + 1][1]], f, lack);
    }
  }
  /** Rad um die x-Achse: Reifen mit runden Schultern, Felge mit fünf Speichen, dunkler Tiefe dahinter und Nabe.
   *  unscharf: statt der Speichen eine Scheibe, auf der die Szene die verwischten Speichen einer schnell drehenden Felge
   *  zeichnet (Wunsch 07.12.: drehende Räder – ab etwa 40 km/h sieht man wie im Video keine einzelnen Speichen mehr) */
  rad(x: number, y: number, r: number, breite: number, unscharf = false) {
    const n = 36, s = Math.sign(x) || 1, innen = x - (s * breite) / 2, aussen = x + (s * breite) / 2;
    const profil: Array<[number, number]> = [
      [innen, r * 0.66], [innen + s * 0.006, r * 0.9], [innen + s * 0.028, r * 0.985], [innen + s * 0.065, r],
      [aussen - s * 0.065, r], [aussen - s * 0.028, r * 0.985], [aussen - s * 0.006, r * 0.9], [aussen, r * 0.66],
    ];
    const pn = profil.map((p, i) => {
      const a = profil[Math.max(0, i - 1)], b = profil[Math.min(profil.length - 1, i + 1)];
      const dx = b[0] - a[0], dr = b[1] - a[1], l = Math.hypot(dx, dr) || 1;
      return [(s * -dr) / l, (s * dx) / l];
    });
    const um = (k: number) => [Math.cos((k / n) * 2 * Math.PI), Math.sin((k / n) * 2 * Math.PI)];
    const P = (xx: number, rho: number, k: number) => { const [c, sn] = um(k); return [xx, y + c * rho, r + sn * rho]; };
    const Nr = (nx: number, nr: number, k: number) => { const [c, sn] = um(k); return [nx, c * nr, sn * nr]; };
    for (let k = 0; k < n; k++) {
      for (let i = 0; i + 1 < profil.length; i++) {
        const [xa, ra] = profil[i], [xb, rb] = profil[i + 1];
        this.viereckN(P(xa, ra, k), Nr(pn[i][0], pn[i][1], k), P(xa, ra, k + 1), Nr(pn[i][0], pn[i][1], k + 1),
          P(xb, rb, k + 1), Nr(pn[i + 1][0], pn[i + 1][1], k + 1), P(xb, rb, k), Nr(pn[i + 1][0], pn[i + 1][1], k), REIFEN, 12);
      }
      // Felgenhorn (Metall), Felgenbett nach innen, dunkle Tiefe und davor die Bremsscheibe
      const xh = aussen - s * 0.004, xt = aussen - s * 0.12, xb = aussen - s * 0.098;
      this.viereck(P(xh, r * 0.63, k), P(xh, r * 0.63, k + 1), P(xh, r * 0.66, k + 1), P(xh, r * 0.66, k), FELGE, 9);
      this.viereck(P(xh, r * 0.63, k), P(xt, r * 0.59, k), P(xt, r * 0.59, k + 1), P(xh, r * 0.63, k + 1), [0.3, 0.31, 0.34], 9);
      this.dreieck([xt, y, r], P(xt, r * 0.59, k), P(xt, r * 0.59, k + 1), FELGE_TIEF, 0);
      this.viereck(P(xb, r * 0.24, k), P(xb, r * 0.24, k + 1), P(xb, r * 0.53, k + 1), P(xb, r * 0.53, k), [0.4, 0.4, 0.42], 15);
    }
    const xs = aussen - s * 0.018;
    if (unscharf) {
      // Scheibe über Speichen und Nabe (Normale nach außen); die Szene malt darauf die Wischspuren
      for (let k = 0; k < n; k++) {
        const a = (k / n) * 2 * Math.PI, b2 = ((k + 1) / n) * 2 * Math.PI;
        const Sn = (w: number, rho: number) => [xs, y + Math.cos(w) * rho, r + Math.sin(w) * rho];
        this.dreieck([xs + s * 0.004, y, r], Sn(s > 0 ? a : b2, r * 0.61), Sn(s > 0 ? b2 : a, r * 0.61), FELGE, 10);
      }
      return;
    }
    // fünf Doppelspeichen: zur Nabe hin nach innen gewölbt, mit Flanken; dazu die Nabe
    for (let k = 0; k < 10; k++) {
      const w = (Math.floor(k / 2) / 5) * 2 * Math.PI + 0.3 + (k % 2 ? 0.17 : -0.17), wi = (Math.floor(k / 2) / 5) * 2 * Math.PI + 0.3 + (k % 2 ? 0.1 : -0.1);
      const Q = (rho: number, q: number, tief: number, ww: number) => [xs - s * tief, y + Math.cos(ww) * rho - Math.sin(ww) * q, r + Math.sin(ww) * rho + Math.cos(ww) * q];
      const stufen = [[0.1, 0.05, 0.036, wi], [0.3, 0.036, 0.03, wi + (w - wi) * 0.45], [0.48, 0.03, 0.016, wi + (w - wi) * 0.8], [0.635, 0.036, 0.002, w]] as const;
      for (let i = 0; i + 1 < stufen.length; i++) {
        const [r0, b0, t0, w0] = stufen[i], [r1, b1, t1, w1] = stufen[i + 1];
        this.viereck(Q(r * r0, -r * b0, t0, w0), Q(r * r0, r * b0, t0, w0), Q(r * r1, r * b1, t1, w1), Q(r * r1, -r * b1, t1, w1), FELGE, 9);
        for (const f of [-1, 1]) this.viereck(Q(r * r0, f * r * b0, t0, w0), Q(r * r1, f * r * b1, t1, w1), Q(r * r1, f * r * b1, t1 + 0.03, w1), Q(r * r0, f * r * b0, t0 + 0.03, w0), [0.34, 0.35, 0.38], 9);
      }
    }
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * 2 * Math.PI, b = ((k + 1) / 12) * 2 * Math.PI;
      const Rn = (w: number, rho: number) => [xs + s * 0.004, y + Math.cos(w) * rho, r + Math.sin(w) * rho];
      this.dreieck([xs + s * 0.006, y, r], Rn(a, r * 0.16), Rn(b, r * 0.16), FELGE, 9);
    }
  }
  fertig(): Modell {
    return { daten: new Float32Array(this.w), ecken: this.w.length / 10 };
  }
}

/** Kotflügelkanten und Radschalen für alle vier Räder */
function radhaeuser(b: Bauer, form: Form, typ: AutoTyp, kante: { farbe: Farbe; mat: Mat; dick: number }, innen = 0.53) {
  const v = VORDERRAD[typ], h = HINTERRAD[typ];
  form.radhaus(b, v.y, v.r, v.r + RADHAUS_LUFT.vorn, kante, innen);
  form.radhaus(b, h.y, h.r, h.r + RADHAUS_LUFT.hinten, kante, innen);
}
/** Außenspiegel mit Fuß und Glas */
function spiegel(b: Bauer, x: number, y: number, z: number) {
  for (const s of [-1, 1]) {
    b.rohr([s * (x - 0.16), y - 0.02, z - 0.07], [s * (x - 0.02), y + 0.03, z], 0.012, KOHLE, 11, 6);
    b.koerper([{ y: y - 0.035, w: 0.085, z0: z - 0.045, z1: z + 0.055, r: 0.42 }, { y: y + 0.03, w: 0.08, z0: z - 0.042, z1: z + 0.052, r: 0.5 }, { y: y + 0.1, w: 0.045, z0: z - 0.02, z1: z + 0.03, r: 0.6 }], LACK, true, s * (x + 0.04), 14, 3);
    b.platte(abgerundet([[s * (x + 0.04) - 0.064, z - 0.03], [s * (x + 0.04) + 0.064, z - 0.03], [s * (x + 0.04) + 0.064, z + 0.04], [s * (x + 0.04) - 0.064, z + 0.04]], 0.022), y - 0.0455, y - 0.041, 0.001, [0.3, 0.35, 0.42], 4);
  }
}
/** Flügelprofil quer über das Auto: oben fast eben, unten gewölbt, hinten angestellt */
function fluegel(b: Bauer, halb: number, y: number, z: number, tief: number, anstellung: number, f: Farbe, m: Mat) {
  const n = 12, prof: Array<[number, number]> = [];
  for (let i = 0; i <= n; i++) { const u = i / n; prof.push([u, 0.045 * Math.sqrt(u) * (1 - u) * 1.6 + 0.008]); }
  for (let i = n - 1; i >= 0; i--) { const u = i / n; prof.push([u, -0.1 * Math.sqrt(u) * (1 - u) * 1.9]); }
  const c = Math.cos(anstellung), s = Math.sin(anstellung);
  const pkt = prof.map(([u, h]) => { const a = -u * tief, k = h * tief; return [y + a * c - k * s, z - a * s + k * c] as [number, number]; });
  b.leiste(-halb, halb, [...pkt, pkt[0]], f, m);
}

function gt(raeder = true): Modell {
  const b = new Bauer();
  GT.bauen(b, LACK, 1, 72);
  GT_KANZEL.bauen(b, LACK, 18, 48);
  radhaeuser(b, GT, "gt", { farbe: LACK, mat: 1, dick: 0.014 });
  // Splitter mit Seitenplatten und Streben, Schwellerbretter, Diffusor mit Finnen, Auspuff
  b.quader(-0.97, 0.97, 1.9, 2.5, 0.055, 0.085, KOHLE, 11);
  b.quader(-0.9, 0.9, -2.44, -1.75, 0.075, 0.1, KOHLE, 11);
  b.viereck([-0.88, -1.78, 0.1], [0.88, -1.78, 0.1], [0.88, -2.36, 0.27], [-0.88, -2.36, 0.27], KOHLE, 11);
  for (const x of [-0.72, -0.48, -0.24, 0, 0.24, 0.48, 0.72]) b.quader(x - 0.008, x + 0.008, -2.48, -1.95, 0.075, 0.27, KOHLE, 11);
  for (const s of [-1, 1]) {
    b.quader(s * 0.965 - 0.012, s * 0.965 + 0.012, 1.98, 2.46, 0.06, 0.2, KOHLE, 11);
    b.rohr([s * 0.45, 2.42, 0.085], [s * 0.45, 2.27, 0.27], 0.008, FELGE, 9, 6);
    b.quader(Math.min(s * 0.86, s * 1.0), Math.max(s * 0.86, s * 1.0), -0.88, 0.98, 0.065, 0.09, KOHLE, 11);
    // Leitbleche vorn (Dive Planes)
    for (const [z, y] of [[0.3, 2.06], [0.42, 1.98]] as const) b.viereck([s * 0.9, y + 0.12, z], [s * 1.03, y + 0.06, z - 0.02], [s * 1.045, y - 0.2, z + 0.1], [s * 0.96, y - 0.2, z + 0.1], KOHLE, 11);
    b.rohr([s * 0.16, -2.2, 0.37], [s * 0.16, -2.41, 0.37], 0.048, FELGE, 9, 18);
    b.rohr([s * 0.16, -2.24, 0.37], [s * 0.16, -2.414, 0.37], 0.038, FELGE_TIEF, 0, 18);
    // Flügelstützen von oben (Schwanenhals) und Endplatten
    b.viereck([s * 0.36, -1.72, 0.93], [s * 0.36, -1.98, 0.93], [s * 0.36, -2.36, 1.215], [s * 0.36, -2.24, 1.255], KOHLE, 11);
    b.rohr([s * 0.36, -2.18, 1.25], [s * 0.36, -2.36, 1.215], 0.014, KOHLE, 11, 6);
    b.viereck([s * 0.955, -2.06, 1.06], [s * 0.955, -2.5, 1.02], [s * 0.955, -2.5, 1.265], [s * 0.955, -2.1, 1.235], KOHLE, 11);
    if (raeder) radPaar(b, "gt", s);
  }
  fluegel(b, 0.955, -2.1, 1.18, 0.33, -0.12, KOHLE, 11);
  // Dachluke, Antenne, Regenlicht
  b.rohr([0, -0.75, 1.19], [0, -0.8, 1.31], 0.004, KOHLE, 0, 5);
  b.quader(-0.05, 0.05, -2.375, -2.35, 0.52, 0.56, RUECKLICHT, 5);
  spiegel(b, 0.94, 0.62, 0.98);
  return b.fertig();
}

/** Tourenwagen/Markenpokal: kompaktes Coupé mit Bürzel, dezentem Splitter und zwei Endrohren */
function cup(raeder = true): Modell {
  const b = new Bauer();
  CUP.bauen(b, LACK, 1, 72);
  CUP_KANZEL.bauen(b, LACK, 18, 48);
  radhaeuser(b, CUP, "cup", { farbe: LACK, mat: 1, dick: 0.011 });
  b.quader(-0.8, 0.8, 1.72, 2.14, 0.115, 0.14, KOHLE, 11);
  b.viereck([-0.72, -1.72, 0.15], [0.72, -1.72, 0.15], [0.72, -2.14, 0.3], [-0.72, -2.14, 0.3], KOHLE, 11);
  for (const x of [-0.4, -0.13, 0.13, 0.4]) b.quader(x - 0.007, x + 0.007, -2.17, -1.85, 0.14, 0.3, KOHLE, 11);
  // Abrisskante auf dem Heckdeckel
  b.koerper([{ y: -2.17, w: 0.7, z0: 1.03, z1: 1.062, r: 0.3 }, { y: -2.06, w: 0.72, z0: 1.0, z1: 1.042, r: 0.4 }, { y: -1.92, w: 0.72, z0: 0.98, z1: 1.008, r: 0.3 }], LACK, true, 0, 16, 3);
  for (const s of [-1, 1]) {
    b.quader(Math.min(s * 0.77, s * 0.875), Math.max(s * 0.77, s * 0.875), -0.86, 0.82, 0.12, 0.145, KOHLE, 11);
    b.rohr([s * 0.52, -2.0, 0.27], [s * 0.52, -2.2, 0.27], 0.042, FELGE, 9, 18);
    b.rohr([s * 0.52, -2.05, 0.27], [s * 0.52, -2.204, 0.27], 0.033, FELGE_TIEF, 0, 18);
    if (raeder) radPaar(b, "cup", s);
  }
  b.rohr([0, -0.95, 1.25], [0, -1.0, 1.35], 0.004, KOHLE, 0, 5);
  spiegel(b, 0.84, 0.56, 1.0);
  return b.fertig();
}

/** Halo: zwei Bügel, Bogen vorn, Mittelstrebe – runde Rohre, offen in der Mitte (vom Cockpit aus sieht man durch) */
function halo(b: Bauer) {
  const halb = (s: number) => [[s * 0.3, -0.34, 0.8], [s * 0.305, -0.16, 0.9], [s * 0.295, 0.14, 0.945], [s * 0.235, 0.37, 0.957], [s * 0.11, 0.485, 0.96]];
  b.schlauch([...halb(-1), [0, 0.505, 0.96], ...halb(1).reverse()], 0.027, KOHLE, 11, { flach: 1.15 });
  b.schlauch([[0, 0.5, 0.955], [0, 0.545, 0.86], [0, 0.63, 0.63]], [0.024, 0.017, 0.022], KOHLE, 11, { flach: 1.9, bezug: [0, 1, 0.3] });
}

function formel(cockpit = false, raeder = true): Modell {
  const b = new Bauer();
  b.koerper([
    { y: -2.3, w: 0.14, z0: 0.14, z1: 0.4, r: 0.5 }, { y: -1.4, w: 0.3, z0: 0.08, z1: 0.58, r: 0.45 },
    { y: -0.4, w: 0.42, z0: 0.06, z1: 0.66, r: 0.4 }, { y: 0.4, w: 0.38, z0: 0.08, z1: 0.66, r: 0.4 },
    { y: 1.2, w: 0.3, z0: 0.12, z1: 0.56, r: 0.45 }, { y: 2.2, w: 0.16, z0: 0.18, z1: 0.42, r: 0.5 },
    { y: 2.82, w: 0.09, z0: 0.2, z1: 0.3, r: 0.5 },
  ], LACK, true);
  // Motorabdeckung mit Lufteinlass
  b.koerper([
    { y: -1.7, w: 0.08, z0: 0.45, z1: 0.6, r: 0.5 }, { y: -0.6, w: 0.18, z0: 0.55, z1: 0.95, r: 0.5 }, { y: -0.18, w: 0.15, z0: 0.6, z1: 1.0, r: 0.5 },
  ], LACK, true);
  for (const s of [-1, 1]) {
    // Seitenkästen mit Spiegeln
    b.koerper([
      { y: -1.6, w: 0.08, z0: 0.12, z1: 0.3, r: 0.5 }, { y: -1.2, w: 0.14, z0: 0.1, z1: 0.4, r: 0.45 },
      { y: -0.3, w: 0.22, z0: 0.08, z1: 0.52, r: 0.4 }, { y: 0.3, w: 0.18, z0: 0.1, z1: 0.45, r: 0.45 },
    ], LACK, true, s * 0.58);
    b.rohr([s * 0.52, 0.23, 0.5], [s * 0.52, 0.23, 0.66], 0.01, KOHLE, 11, 6);
    b.koerper([{ y: 0.19, w: 0.09, z0: 0.65, z1: 0.72, r: 0.5 }, { y: 0.27, w: 0.09, z0: 0.65, z1: 0.72, r: 0.5 }], KOHLE, 11, s * 0.52, 12, 1);
    // Flügel-Endplatten
    b.quader(s * 1.0 - 0.012, s * 1.0 + 0.012, 2.4, 2.9, 0.08, 0.32, LACK, true);
    b.quader(s * 0.56 - 0.012, s * 0.56 + 0.012, -2.68, -2.25, 0.45, 1.0, LACK, true);
    if (raeder) radPaar(b, "formel", s);
    // Querlenker vorn und hinten
    b.rohr([s * 0.2, 1.62, 0.3], [s * 0.66, 1.75, 0.33], 0.018, KOHLE, 11, 6);
    b.rohr([s * 0.2, 1.88, 0.42], [s * 0.66, 1.75, 0.4], 0.018, KOHLE, 11, 6);
    b.rohr([s * 0.18, -1.7, 0.3], [s * 0.62, -1.85, 0.33], 0.018, KOHLE, 11, 6);
  }
  // Frontflügel (zwei Blätter) und Heckflügel
  b.koerper([{ y: 2.45, w: 1.0, z0: 0.1, z1: 0.12, r: 0.3 }, { y: 2.6, w: 1.0, z0: 0.09, z1: 0.15, r: 0.4 }, { y: 2.85, w: 1.0, z0: 0.1, z1: 0.12, r: 0.3 }], KOHLE, 11, 0, 12, 2);
  b.quader(-0.98, 0.98, 2.5, 2.72, 0.17, 0.2, LACK, true);
  b.koerper([{ y: -2.66, w: 0.56, z0: 0.93, z1: 0.95, r: 0.3 }, { y: -2.5, w: 0.56, z0: 0.92, z1: 0.99, r: 0.4 }, { y: -2.3, w: 0.56, z0: 0.94, z1: 0.96, r: 0.3 }], KOHLE, 11, 0, 12, 2);
  b.quader(-0.56, 0.56, -2.6, -2.36, 0.8, 0.84, KOHLE, 11);
  // Diffusor zwischen den Hinterrädern mit Finnen
  b.quader(-0.42, 0.42, -2.42, -2.02, 0.05, 0.12, KOHLE, 11);
  for (const x of [-0.3, -0.1, 0.1, 0.3]) b.quader(x - 0.01, x + 0.01, -2.44, -2.0, 0.05, 0.24, KOHLE, 11);
  // Regenlicht hinten an der Crashstruktur (leuchtet beim Bremsen, szene3d.ts)
  b.quader(-0.07, 0.07, -2.37, -2.31, 0.24, 0.32, RUECKLICHT, 5);
  halo(b);
  // Helm nur von außen (im Cockpit sitzt dort die Kamera)
  if (!cockpit) b.koerper([{ y: -0.14, w: 0.12, z0: 0.68, z1: 0.92, r: 0.6 }, { y: 0.0, w: 0.13, z0: 0.67, z1: 0.94, r: 0.6 }, { y: 0.15, w: 0.12, z0: 0.68, z1: 0.9, r: 0.6 }], [0.92, 0.92, 0.95], 1, 0, 16, 2);
  else {
    formelCockpit(b);
  }
  return b.fertig();
}

function prototyp(raeder = true): Modell {
  const b = new Bauer();
  PROTO.bauen(b, LACK, 1, 80);
  PROTO_KANZEL.bauen(b, LACK, 18, 48);
  radhaeuser(b, PROTO, "prototyp", { farbe: LACK, mat: 1, dick: 0.012 }, 0.67);
  // Finne, Heckflügel mit Endplatten, Splitter, Diffusor mit Finnen
  b.viereck([0, -0.55, 1.03], [0, -2.5, 0.62], [0, -2.5, 1.03], [0, -1.05, 1.05], LACK, true);
  b.quader(-0.98, 0.98, 2.1, 2.62, 0.05, 0.075, KOHLE, 11);
  b.viereck([-0.85, -1.95, 0.08], [0.85, -1.95, 0.08], [0.85, -2.58, 0.3], [-0.85, -2.58, 0.3], KOHLE, 11);
  for (const x of [-0.7, -0.46, -0.22, 0, 0.22, 0.46, 0.7]) b.quader(x - 0.008, x + 0.008, -2.64, -2.1, 0.06, 0.3, KOHLE, 11);
  fluegel(b, 0.95, -2.34, 0.985, 0.32, -0.1, KOHLE, 11);
  for (const s of [-1, 1]) {
    b.viereck([s * 0.95, -2.2, 0.62], [s * 0.95, -2.7, 0.66], [s * 0.95, -2.7, 1.07], [s * 0.95, -2.32, 1.04], LACK, true);
    b.quader(Math.min(s * 0.9, s * 1.0), Math.max(s * 0.9, s * 1.0), -1.1, 1.05, 0.045, 0.07, KOHLE, 11);
    b.rohr([s * 0.6, 0.86, 0.6], [s * 0.74, 0.92, 0.72], 0.01, KOHLE, 11, 6);
    b.koerper([{ y: 0.88, w: 0.075, z0: 0.7, z1: 0.79, r: 0.45 }, { y: 0.99, w: 0.05, z0: 0.72, z1: 0.77, r: 0.6 }], LACK, true, s * 0.8, 12, 2);
    if (raeder) radPaar(b, "prototyp", s);
  }
  return b.fertig();
}

const speicher = new Map<string, Modell>();
const gemerkt = (schluessel: string, bauen: () => Modell) => {
  let m = speicher.get(schluessel);
  if (!m) speicher.set(schluessel, (m = bauen()));
  return m;
};
export function modellFuer(typ: AutoTyp): Modell {
  return gemerkt(typ, () => (typ === "formel" ? formel() : typ === "prototyp" ? prototyp() : typ === "cup" ? cup() : gt()));
}

/** Wagen ohne Räder (Wunsch 06.12.: die Vorderräder lenken mit dem echten Lenkwinkel ein; Wunsch 07.12.: alle vier drehen sich) */
export function koerperFuer(typ: AutoTyp): Modell {
  return gemerkt(`koerper-${typ}`, () => (typ === "formel" ? formel(false, false) : typ === "prototyp" ? prototyp(false) : typ === "cup" ? cup(false) : gt(false)));
}
export type RadMass = { x: number; y: number; r: number; breite: number };
/** Vorderräder: Mitte quer (x) und längs (y), Halbmesser, Breite */
export const VORDERRAD: Record<AutoTyp, RadMass> = {
  gt: { x: 0.845, y: 1.42, r: 0.345, breite: 0.3 }, cup: { x: 0.755, y: 1.26, r: 0.322, breite: 0.235 }, formel: { x: 0.8, y: 1.75, r: 0.34, breite: 0.36 }, prototyp: { x: 0.84, y: 1.55, r: 0.35, breite: 0.32 },
};
/** Hinterräder (breiter, beim GT etwas größer) */
export const HINTERRAD: Record<AutoTyp, RadMass> = {
  gt: { x: 0.845, y: -1.33, r: 0.355, breite: 0.31 }, cup: { x: 0.76, y: -1.31, r: 0.322, breite: 0.245 }, formel: { x: 0.78, y: -1.85, r: 0.36, breite: 0.42 }, prototyp: { x: 0.84, y: -1.6, r: 0.36, breite: 0.34 },
};
function radPaar(b: Bauer, typ: AutoTyp, s: number) {
  const v = VORDERRAD[typ], h = HINTERRAD[typ];
  b.rad(s * v.x, v.y, v.r, v.breite);
  b.rad(s * h.x, h.y, h.r, h.breite);
}
/**
 * Ein Rad (seite −1 links, 1 rechts) für die Szene: quer (x) an seiner Stelle, längs bei y = 0, Achse in Höhe r – die
 * Szene schiebt es an seinen Platz, lenkt (vorn) und dreht es um die Achse. unscharf = schnell drehend (Scheibe).
 */
export function radFuer(typ: AutoTyp, achse: "vorn" | "hinten", seite: 1 | -1, unscharf = false): Modell {
  const m = (achse === "vorn" ? VORDERRAD : HINTERRAD)[typ];
  return gemerkt(`rad-${typ}-${achse}-${seite}-${unscharf ? "u" : "s"}`, () => {
    const b = new Bauer();
    b.rad(seite * m.x, 0, m.r, m.breite, unscharf);
    return b.fertig();
  });
}
/** Felgen aus Blender (autos/felge-*.auto): Halbmesser und Breite, für die sie gebaut sind */
export const FELGE_MASS = { r: 0.35, breite: 0.3 };
/** Schleier vor einer schnell drehenden Felge aus Blender: Scheibe bis zum Felgenhorn; hoch = Achshöhe der Scheibe (uRadR) */
export const SCHLEIER_HOCH = 0.23 / 0.61;
export function radSchleier(): Modell {
  return gemerkt("schleier", () => {
    const b = new Bauer(), n = 40, P = (k: number) => [0.1, Math.cos((k / n) * 2 * Math.PI) * 0.23, SCHLEIER_HOCH + Math.sin((k / n) * 2 * Math.PI) * 0.23];
    for (let k = 0; k < n; k++) b.dreieck([0.104, 0, SCHLEIER_HOCH], P(k), P(k + 1), [0.36, 0.37, 0.4], 10);
    return b.fertig();
  });
}
/** Formelwagen und geschlossene Felgen (Stahl, Schüssel) zeigen keinen Bremssattel */
export const mitSattel = (typ: AutoTyp, felge: string) => typ !== "formel" && !/^felge-(7|10|13|14)$/.test(felge);
/** Bremssattel hinter den Speichen (Maße wie die Felge aus Blender, Mitte = Achse, außen +x); er dreht sich nicht mit */
export function bremssattel(): Modell {
  return gemerkt("sattel", () => {
    const b = new Bauer(), n = 9, f: Farbe = [0.47, 0.46, 0.45], P = (x: number, r: number, k: number) => { const w = (0.5 - k / n) * 1.12; return [x, -Math.cos(w) * r, Math.sin(w) * r]; };
    const N = (x: number, r: number, k: number) => { const w = (0.5 - k / n) * 1.12, l = Math.hypot(x, r); return [x / l, (-Math.cos(w) * r) / l, (Math.sin(w) * r) / l]; };
    // Querschnitt von innen nach außen: Unterkante, gebrochene Kante, Deckfläche, Kante, Außenkante über der Scheibe
    const q: Array<[number, number]> = [[0.006, 0.128], [0.034, 0.13], [0.043, 0.139], [0.043, 0.193], [0.034, 0.206], [-0.03, 0.208]], nq: Array<[number, number]> = [[0, -1], [0.7, -0.7], [1, 0], [0.7, 0.7], [0, 1]];
    for (let k = 0; k < n; k++) for (let i = 0; i + 1 < q.length; i++) {
      const [x0, r0] = q[i], [x1, r1] = q[i + 1], [nx, nr] = nq[i];
      b.viereckN(P(x0, r0, k), N(nx, nr, k), P(x1, r1, k), N(nx, nr, k), P(x1, r1, k + 1), N(nx, nr, k + 1), P(x0, r0, k + 1), N(nx, nr, k + 1), f, 9);
    }
    for (const k of [0, n]) for (let i = 1; i + 1 < q.length; i++) b.dreieck(P(...q[0], k), P(...q[i], k), P(...q[i + 1], k), f, 9);
    // Kolbenkappen
    for (const k of [1.6, 4.5, 7.4]) { const m = P(0.046, 0.166, k); for (let j = 0; j < 12; j++) { const c = (w: number) => [0.046, m[1] + Math.cos((w / 12) * 2 * Math.PI) * 0.019, m[2] + Math.sin((w / 12) * 2 * Math.PI) * 0.019]; b.dreieck(m, c(j), c(j + 1), [0.62, 0.62, 0.62], 9); } }
    return b.fertig();
  });
}
/** Lenkübersetzung (Lenkrad-Winkel : Rad-Winkel) – üblich für die Fahrzeugart */
export const LENK_UEBERSETZUNG: Record<AutoTyp, number> = { gt: 13, formel: 11, prototyp: 12, cup: 13.5 };
/** Mitte der Rücklichter (für den Lichtschein beim Bremsen) */
export const RUECKLICHTER: Record<AutoTyp, Array<[number, number, number]>> = {
  gt: [[-0.64, -2.34, 0.745], [0.64, -2.34, 0.745]], cup: [[-0.64, -2.15, 0.84], [0.64, -2.15, 0.84]], formel: [[0, -2.38, 0.28]], prototyp: [[-0.81, -2.56, 0.6], [0, -2.61, 0.355], [0.81, -2.56, 0.6]],
};

/** Innenraum für die Cockpit-Kamera (Formel: das offene Auto ohne Helm, sonst ein eigener Innenraum) */
export function innenraumFuer(typ: AutoTyp, haube = true): Modell {
  return gemerkt(`innen-${typ}${haube ? "" : "-ohne-haube"}`, () => {
    if (typ === "formel" && haube) return formel(true, false);
    const b = new Bauer();
    if (typ === "formel") {
      formelCockpit(b, 0.57);
      return b.fertig();
    }
    if (typ === "prototyp") {
      if (haube) PROTO_KANZEL.bauen(b, LACK, 1, 16, 4, 0.82);
      innenraumBauen(b, { form: haube ? PROTO : null, hb: 0.72, armZ: 0.7, armY0: 0.36, armY1: 0.82, dachZ: 1.12, dachY: 0.1, saeuleX: 0.56, saeuleEin: 0.13, fahrerX: COCKPIT.prototyp.x });
      if (haube) spiegel(b, 0.86, 1.0, 0.86);
      return b.fertig();
    }
    if (typ === "cup") {
      innenraumBauen(b, { form: haube ? CUP : null, hb: 0.79, armZ: 0.83, armY0: 0.36, armY1: 0.8, dachZ: 1.3, dachY: 0.08, saeuleX: 0.71, saeuleEin: 0.14, fahrerX: COCKPIT.cup.x, tafel: { y: 0.44, z: 0.838, breite: 0.155 } });
      if (haube) spiegel(b, 0.84, 0.56, 1.0);
      return b.fertig();
    }
    innenraumBauen(b, { form: haube ? GT : null, hb: 0.86, armZ: 0.8, armY0: 0.36, armY1: 0.84, dachZ: 1.28, dachY: 0.1, saeuleX: 0.77, saeuleEin: 0.15, fahrerX: COCKPIT.gt.x, ...(haube ? {} : { tafel: { y: 0.4, z: 0.906, breite: 0.132 } }) });
    if (haube) spiegel(b, 0.94, 0.62, 0.98);
    return b.fertig();
  });
}

/** Innenraum eines einzelnen Autos nach seinen Maßen (die Haube kommt aus seinem Modell); kaefig = nur das Armaturenbrett */
export function innenraumNach(m: AutoMasse, aussen = false, offen = false, kaefig = false, ohneSpiegel = false): Modell {
  const b = new Bauer();
  innenraumBauen(b, { form: null, ...m.innen, fahrerX: m.auge.x, aussen, offen, kaefig, ohneSpiegel });
  return b.fertig();
}

export function fahrerNach(m: AutoMasse): Modell {
  const b = new Bauer();
  fahrerBauen(b, m.auge, m.lenkrad);
  return b.fertig();
}

/** Lenkrad je Art (gedreht wird es in der Szene um seine Achse) */
export function lenkradFuer(typ: AutoTyp): Modell {
  return gemerkt(`lenkrad-${typ}`, () => {
    const b = new Bauer();
    lenkradBauen(b, typ, LENKRAD[typ].r);
    return b.fertig();
  });
}
/** Emblem und Bildschirm für das Lenkrad aus Blender (autos/lenkrad-*.auto) */
export function lenkradZierFuer(typ: AutoTyp): Modell {
  return gemerkt(`lenkrad-zier-${typ}`, () => {
    const b = new Bauer();
    lenkradZier(b, typ);
    return b.fertig();
  });
}

/** Halbe Länge (für Abstand der Kamera und Schatten) */
export const HALBE_LAENGE: Record<AutoTyp, number> = { gt: 2.35, formel: 2.85, prototyp: 2.55, cup: 2.12 };
/** Augenhöhe im Cockpit und Sitz seitlich (Linkslenker-Sitz bei GT) */
export const COCKPIT: Record<AutoTyp, { z: number; x: number; y: number }> = {
  gt: { z: 1.08, x: -0.34, y: -0.25 }, cup: { z: 1.1, x: -0.36, y: -0.22 }, formel: { z: 0.88, x: 0, y: 0.05 }, prototyp: { z: 0.98, x: -0.2, y: -0.15 },
};
/** Lenkrad: Mitte (Auto-Maße), Halbmesser, Neigung (Bogenmaß, die Fahrerseite schaut nach oben zum Auge); Form: cockpit.ts */
export const LENKRAD: Record<AutoTyp, { x: number; y: number; z: number; r: number; neigung: number }> = {
  gt: { x: -0.34, y: 0.2, z: 0.86, r: 0.15, neigung: 0.4 },
  cup: { x: -0.36, y: 0.22, z: 0.84, r: 0.175, neigung: 0.38 },
  formel: { x: 0, y: 0.42, z: 0.72, r: 0.138, neigung: 0.38 },
  prototyp: { x: -0.2, y: 0.26, z: 0.78, r: 0.142, neigung: 0.4 },
};
