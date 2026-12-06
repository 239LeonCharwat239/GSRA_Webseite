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

export type AutoTyp = "gt" | "formel" | "prototyp";
export type Modell = { daten: Float32Array; ecken: number };
/** Material (siehe szene3d.ts): 0 matt, 1 Lack, 4 Glas, 5 Leuchte, 9 Metall, 10 Felge in schneller Drehung, 11 Karbon, 12 Reifen */
type Mat = 0 | 1 | 4 | 5 | 9 | 10 | 11 | 12;
const mat = (m: boolean | Mat): Mat => (m === true ? 1 : m === false ? 0 : m);

/** Fahrzeugart aus dem Namen (iRacing CarScreenName); unbekannt = GT */
export function autoTyp(name: string | null | undefined): AutoTyp {
  const n = (name ?? "").toLowerCase();
  if (/(formula|formel|\bf[1-4]\b|fr2\.0|fr3\.5|super formula|sf2[0-9]|dallara (f3|ir|dw)|\bir-?(18|01|05)\b|indy|skip barber|pro mazda|usf ?2000|star mazda|lotus (49|79)|williams fw|mclaren mp4|mercedes-amg w1[0-9]|\bvee\b)/.test(n)) return "formel";
  if (/(lmp|lmdh|\bgtp\b|hypercar|\bdpi\b|ligier js|radical|v-series\.r|arx-0|m hybrid|\b963\b|\b499p\b|p217|p320|riley|r18|\b919\b|ts0[0-9]0)/.test(n)) return "prototyp";
  return "gt";
}

type Farbe = [number, number, number];
type V = number[];
const LACK: Farbe = [1, 1, 1];
const KOHLE: Farbe = [0.13, 0.13, 0.15];
const GLAS: Farbe = [0.07, 0.09, 0.12];
const REIFEN: Farbe = [0.07, 0.07, 0.075];
const FELGE: Farbe = [0.6, 0.62, 0.66];
const FELGE_TIEF: Farbe = [0.05, 0.05, 0.06];
const SCHEINWERFER: Farbe = [1, 0.96, 0.82];
const RUECKLICHT: Farbe = [0.95, 0.12, 0.1];

const minus = (a: V, b: V) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const kreuz = (a: V, b: V) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const punkt = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const normiert = (a: V) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Querschnitt an der Stelle y: halbe Breite w, Unterkante z0, Oberkante z1, Rundung r (0,2 eckig … 0,6 rund) */
type Spant = { y: number; w: number; z0: number; z1: number; r: number };

class Bauer {
  private w: number[] = [];
  private ecke(p: V, n: V, f: Farbe, m: Mat) {
    this.w.push(p[0], p[1], p[2], n[0], n[1], n[2], f[0], f[1], f[2], m);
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
    for (const ring of [G[0], G[G.length - 1]]) {
      const m = [0, 1, 2].map((a) => ring.reduce((s2, p) => s2 + p[a], 0) / um);
      for (let i = 0; i < um; i++) this.dreieck(m, ring[i], ring[(i + 1) % um], f, lack);
    }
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
    const n = 24, s = Math.sign(x) || 1, innen = x - (s * breite) / 2, aussen = x + (s * breite) / 2;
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
      // Felgenhorn (Metall), Felgenbett nach innen und dunkle Tiefe (Bremse) dahinter
      const xh = aussen - s * 0.004, xt = aussen - s * 0.06;
      this.viereck(P(xh, r * 0.6, k), P(xh, r * 0.6, k + 1), P(xh, r * 0.66, k + 1), P(xh, r * 0.66, k), FELGE, 9);
      this.viereck(P(xh, r * 0.6, k), P(xt, r * 0.6, k), P(xt, r * 0.6, k + 1), P(xh, r * 0.6, k + 1), [0.3, 0.31, 0.34], 9);
      this.dreieck([xt, y, r], P(xt, r * 0.6, k), P(xt, r * 0.6, k + 1), FELGE_TIEF, 0);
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
    // fünf Speichen (zur Mitte breiter) und die Nabe
    for (let k = 0; k < 5; k++) {
      const w = (k / 5) * 2 * Math.PI + 0.3, c = Math.cos(w), sn = Math.sin(w), qc = -sn, qs = c;
      const Q = (rho: number, q: number) => [xs, y + c * rho + qc * q, r + sn * rho + qs * q];
      this.viereck(Q(r * 0.13, -r * 0.1), Q(r * 0.13, r * 0.1), Q(r * 0.61, r * 0.055), Q(r * 0.61, -r * 0.055), FELGE, 9);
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

function gt(raeder = true): Modell {
  const b = new Bauer();
  // Karosserie: eingezogene Taille zwischen den Radhäusern („Coke bottle“), breite Radhäuser
  b.koerper([
    { y: -2.34, w: 0.84, z0: 0.16, z1: 0.78, r: 0.32 }, { y: -2.16, w: 0.97, z0: 0.12, z1: 0.94, r: 0.24 },
    { y: -1.62, w: 1.02, z0: 0.1, z1: 0.98, r: 0.28 }, { y: -1.1, w: 1.0, z0: 0.1, z1: 0.97, r: 0.3 },
    { y: -0.3, w: 0.93, z0: 0.1, z1: 0.9, r: 0.32 }, { y: 0.55, w: 0.95, z0: 0.1, z1: 0.84, r: 0.34 },
    { y: 1.2, w: 1.01, z0: 0.1, z1: 0.79, r: 0.36 }, { y: 1.72, w: 1.0, z0: 0.11, z1: 0.7, r: 0.38 },
    { y: 2.12, w: 0.94, z0: 0.12, z1: 0.56, r: 0.44 }, { y: 2.36, w: 0.82, z0: 0.14, z1: 0.42, r: 0.5 },
  ], LACK, true);
  // Kanzel (Glas) und Dach (Lack)
  b.koerper([
    { y: -1.2, w: 0.58, z0: 0.92, z1: 0.97, r: 0.5 }, { y: -0.75, w: 0.66, z0: 0.86, z1: 1.2, r: 0.45 },
    { y: 0.05, w: 0.69, z0: 0.84, z1: 1.24, r: 0.45 }, { y: 0.9, w: 0.74, z0: 0.8, z1: 0.9, r: 0.5 },
  ], GLAS, 4);
  b.koerper([{ y: -0.6, w: 0.5, z0: 1.18, z1: 1.255, r: 0.5 }, { y: 0.0, w: 0.53, z0: 1.2, z1: 1.272, r: 0.5 }], LACK, true, 0, 16, 2);
  // Splitter, Diffusor, Heckflügel mit Stützen, Schweller, Spiegel, Lichter
  b.quader(-1.0, 1.0, 2.12, 2.48, 0.06, 0.11, KOHLE, 11);
  b.quader(-0.9, 0.9, -2.44, -2.2, 0.06, 0.2, KOHLE, 11);
  // Diffusor-Finnen und Auspuff (Metallrohr, innen schwarz)
  for (const x of [-0.62, -0.31, 0, 0.31, 0.62]) b.quader(x - 0.012, x + 0.012, -2.5, -2.16, 0.06, 0.27, KOHLE, 11);
  for (const s of [-1, 1]) {
    b.rohr([s * 0.3, -2.22, 0.29], [s * 0.3, -2.43, 0.29], 0.05, FELGE, 9, 14);
    b.rohr([s * 0.3, -2.26, 0.29], [s * 0.3, -2.436, 0.29], 0.036, FELGE_TIEF, 0, 14);
  }
  b.koerper([{ y: -2.46, w: 0.94, z0: 1.13, z1: 1.16, r: 0.3 }, { y: -2.28, w: 0.94, z0: 1.12, z1: 1.19, r: 0.4 }, { y: -2.1, w: 0.94, z0: 1.14, z1: 1.17, r: 0.3 }], KOHLE, 11, 0, 12, 2);
  for (const s of [-1, 1]) {
    b.quader(s * 1.0 - 0.03, s * 1.0 + 0.03, -0.95, 0.95, 0.07, 0.17, KOHLE, 11);
    b.quader(s * 0.94 - 0.015, s * 0.94 + 0.015, -2.48, -2.06, 1.0, 1.27, KOHLE, 11);
    b.quader(s * 0.38 - 0.03, s * 0.38 + 0.03, -2.32, -2.22, 0.9, 1.13, KOHLE, 11);
    b.koerper([{ y: 0.6, w: 0.075, z0: 0.94, z1: 1.03, r: 0.5 }, { y: 0.78, w: 0.075, z0: 0.94, z1: 1.03, r: 0.5 }], LACK, true, s * 1.0, 12, 1);
    b.quader(s * 0.62 - 0.18, s * 0.62 + 0.18, 2.2, 2.3, 0.42, 0.5, SCHEINWERFER, 5);
    b.quader(s * 0.68 - 0.19, s * 0.68 + 0.19, -2.37, -2.3, 0.66, 0.73, RUECKLICHT, 5);
    if (raeder) radPaar(b, "gt", s);
  }
  return b.fertig();
}

/** Halo: zwei Bügel, Bogen vorn, Mittelstrebe – runde Rohre, offen in der Mitte (vom Cockpit aus sieht man durch) */
function halo(b: Bauer) {
  for (const s of [-1, 1]) {
    b.rohr([s * 0.3, -0.2, 0.9], [s * 0.29, 0.3, 0.95], 0.028, KOHLE, 11);
    b.rohr([s * 0.29, 0.3, 0.95], [s * 0.15, 0.47, 0.955], 0.028, KOHLE, 11);
    b.rohr([s * 0.15, 0.47, 0.955], [0, 0.5, 0.955], 0.028, KOHLE, 11);
  }
  b.rohr([0, 0.5, 0.95], [0, 0.62, 0.64], 0.03, KOHLE, 11);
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
    // Cockpitrand innen und kleines Armaturenbrett
    for (const s of [-1, 1]) b.rohr([s * 0.36, -0.35, 0.64], [s * 0.36, 0.6, 0.64], 0.04, KOHLE, 11);
    b.leiste(-0.3, 0.3, [[0.66, 0.5], [0.52, 0.52], [0.5, 0.6], [0.55, 0.645], [0.66, 0.64]], KOHLE, 11);
  }
  return b.fertig();
}

function prototyp(raeder = true): Modell {
  const b = new Bauer();
  b.koerper([
    { y: -2.5, w: 0.95, z0: 0.12, z1: 0.72, r: 0.3 }, { y: -1.5, w: 1.0, z0: 0.08, z1: 0.82, r: 0.3 },
    { y: -0.6, w: 0.95, z0: 0.08, z1: 0.66, r: 0.35 }, { y: 0.4, w: 0.92, z0: 0.08, z1: 0.62, r: 0.35 },
    { y: 1.2, w: 1.0, z0: 0.08, z1: 0.72, r: 0.3 }, { y: 2.0, w: 1.0, z0: 0.08, z1: 0.62, r: 0.35 },
    { y: 2.5, w: 0.9, z0: 0.1, z1: 0.3, r: 0.5 },
  ], LACK, true);
  b.koerper([
    { y: -1.8, w: 0.2, z0: 0.7, z1: 0.8, r: 0.5 }, { y: -1.2, w: 0.36, z0: 0.64, z1: 0.96, r: 0.5 },
    { y: -0.4, w: 0.5, z0: 0.6, z1: 1.08, r: 0.5 }, { y: 0.4, w: 0.48, z0: 0.6, z1: 1.0, r: 0.5 }, { y: 1.0, w: 0.3, z0: 0.6, z1: 0.68, r: 0.5 },
  ], GLAS, 4);
  // Kotflügel vorn (beim Prototyp deutlich über der Haube)
  for (const s of [-1, 1]) {
    b.koerper([{ y: 0.9, w: 0.2, z0: 0.4, z1: 0.62, r: 0.5 }, { y: 1.5, w: 0.24, z0: 0.4, z1: 0.8, r: 0.5 }, { y: 2.2, w: 0.2, z0: 0.35, z1: 0.66, r: 0.5 }], LACK, true, s * 0.74);
  }
  // Finne, Heckflügel, Lichter
  b.koerper([{ y: -2.45, w: 0.025, z0: 0.72, z1: 1.12, r: 0.2 }, { y: -0.8, w: 0.025, z0: 0.95, z1: 1.04, r: 0.2 }], LACK, true, 0, 12, 2);
  b.koerper([{ y: -2.62, w: 0.96, z0: 0.99, z1: 1.01, r: 0.3 }, { y: -2.46, w: 0.96, z0: 0.98, z1: 1.04, r: 0.4 }, { y: -2.3, w: 0.96, z0: 1.0, z1: 1.02, r: 0.3 }], KOHLE, 11, 0, 12, 2);
  b.quader(-0.95, 0.95, -2.53, -2.5, 0.6, 0.64, RUECKLICHT, 5); // Leuchtband hinten
  b.quader(-0.98, 0.98, 2.3, 2.6, 0.06, 0.1, KOHLE, 11);
  // Diffusor hinten mit Finnen
  b.quader(-0.85, 0.85, -2.62, -2.3, 0.06, 0.16, KOHLE, 11);
  for (const x of [-0.56, -0.28, 0, 0.28, 0.56]) b.quader(x - 0.012, x + 0.012, -2.66, -2.25, 0.06, 0.3, KOHLE, 11);
  for (const s of [-1, 1]) {
    b.quader(s * 0.96 - 0.012, s * 0.96 + 0.012, -2.65, -2.25, 0.7, 1.08, LACK, true);
    b.quader(s * 0.72 - 0.16, s * 0.72 + 0.16, 2.22, 2.32, 0.5, 0.56, SCHEINWERFER, 5);
    b.koerper([{ y: 0.5, w: 0.06, z0: 0.74, z1: 0.82, r: 0.5 }, { y: 0.64, w: 0.06, z0: 0.74, z1: 0.82, r: 0.5 }], LACK, true, s * 0.95, 12, 1);
    if (raeder) radPaar(b, "prototyp", s);
  }
  return b.fertig();
}

// ---------------------------------------------------------------- Cockpit
// Innenraum: Karbon-Grau statt Schwarz – sonst wirken Armaturenbrett und Säulen im Bild wie schwarze Flächen
const INNEN: Farbe = [0.12, 0.122, 0.135];
const VERKLEIDUNG: Farbe = [0.22, 0.22, 0.24];
const BILDSCHIRM: Farbe = [0.08, 0.3, 0.4];
const KAEFIG: Farbe = [0.36, 0.37, 0.4];

/** Geschlossenes Cockpit (GT, Prototyp): rundes Armaturenbrett mit Hutze und Anzeige, Haube, A-Säulen, Dachrahmen,
 *  Türen, Spiegel und ein Überrollkäfig aus Rohren (wie im echten Rennwagen) */
function geschlossen(p: { hb: number; armZ: number; armY0: number; armY1: number; haubeY1: number; haubeZ: number; dachZ: number; dachY: number;
  saeuleX: number; fahrerX: number; kotfluegel: boolean }): Modell {
  const b = new Bauer();
  const { hb, armZ, armY0, armY1, dachZ, dachY, saeuleX, fahrerX } = p;
  // Armaturenbrett mit runder Vorderkante zum Fahrer
  b.leiste(-hb, hb, [
    [armY0 + 0.03, armZ - 0.34], [armY0, armZ - 0.2], [armY0 - 0.012, armZ - 0.07], [armY0 + 0.015, armZ - 0.012],
    [armY0 + 0.08, armZ], [armY1 - 0.1, armZ - 0.004], [armY1, armZ - 0.03], [armY1, armZ - 0.34],
  ], INNEN, 0);
  // Hutze über der Anzeige vor dem Fahrer, Anzeige darunter, Mittelkonsole
  b.leiste(fahrerX - 0.22, fahrerX + 0.22, [
    [armY0 + 0.19, armZ - 0.002], [armY0 + 0.13, armZ + 0.066], [armY0 + 0.04, armZ + 0.09], [armY0 - 0.03, armZ + 0.083], [armY0 - 0.05, armZ + 0.062],
  ], INNEN, 0);
  b.viereck([fahrerX - 0.15, armY0 - 0.012, armZ + 0.004], [fahrerX + 0.15, armY0 - 0.012, armZ + 0.004],
    [fahrerX + 0.15, armY0 - 0.012, armZ + 0.056], [fahrerX - 0.15, armY0 - 0.012, armZ + 0.056], BILDSCHIRM, 5);
  b.quader(-0.13, 0.13, armY0 - 0.45, armY0, 0.3, armZ - 0.06, VERKLEIDUNG);
  // Haube in Lackfarbe (sichtbar über dem Armaturenbrett), Seiten hinunter
  b.viereck([-hb, armY1, armZ - 0.02], [hb, armY1, armZ - 0.02], [hb * 0.9, p.haubeY1, p.haubeZ], [-hb * 0.9, p.haubeY1, p.haubeZ], LACK, true);
  for (const s of [-1, 1]) b.viereck([s * hb, armY1, armZ - 0.02], [s * hb * 0.9, p.haubeY1, p.haubeZ], [s * hb * 0.9, p.haubeY1, 0.3], [s * hb, armY1, 0.3], LACK, true);
  if (p.kotfluegel) {
    for (const s of [-1, 1]) b.koerper([{ y: armY1 + 0.1, w: 0.2, z0: armZ - 0.2, z1: armZ - 0.02, r: 0.5 }, { y: armY1 + 0.75, w: 0.25, z0: armZ - 0.2, z1: armZ + 0.1, r: 0.5 },
      { y: p.haubeY1 - 0.1, w: 0.2, z0: p.haubeZ - 0.1, z1: p.haubeZ + 0.12, r: 0.5 }], LACK, true, s * (hb - 0.2));
  }
  // A-Säulen (innen dunkel), Dachrahmen und Himmel, B-Säulen, Türverkleidung
  for (const s of [-1, 1]) {
    const unten = (dx: number, dy: number) => [s * (saeuleX - dx), armY1 - 0.06 + dy, armZ];
    const oben = (dx: number, dy: number) => [s * (saeuleX - 0.15 - dx), dachY + dy, dachZ];
    b.viereck(unten(0, 0), unten(0.09, 0), oben(0.09, 0), oben(0, 0), INNEN, 0);
    b.viereck(unten(0, -0.05), unten(0.09, -0.05), oben(0.09, -0.05), oben(0, -0.05), INNEN, 0);
    b.viereck(unten(0.09, 0), unten(0.09, -0.05), oben(0.09, -0.05), oben(0.09, 0), VERKLEIDUNG, 0);
    b.quader(s * (hb - 0.06), s * hb, -0.95, armY1, 0.32, armZ - 0.02, VERKLEIDUNG);
    b.quader(s * (saeuleX - 0.2) - 0.04, s * (saeuleX - 0.2) + 0.04, -0.85, -0.75, armZ - 0.05, dachZ, INNEN);
    // Außenspiegel (rund) mit Spiegelglas zum Fahrer
    b.koerper([{ y: armY1 - 0.12, w: 0.075, z0: armZ + 0.04, z1: armZ + 0.15, r: 0.5 }, { y: armY1 + 0.04, w: 0.075, z0: armZ + 0.04, z1: armZ + 0.15, r: 0.5 }],
      LACK, true, s * (hb + 0.125), 12, 1);
    b.viereck([s * (hb + 0.07), armY1 - 0.131, armZ + 0.06], [s * (hb + 0.18), armY1 - 0.131, armZ + 0.06],
      [s * (hb + 0.18), armY1 - 0.131, armZ + 0.13], [s * (hb + 0.07), armY1 - 0.131, armZ + 0.13], [0.35, 0.4, 0.48], 4);
    // Käfig: Rohr an der A-Säule entlang, Türkreuz auf beiden Seiten
    b.rohr([s * (saeuleX - 0.13), armY1 - 0.16, armZ - 0.02], [s * (saeuleX - 0.27), dachY - 0.06, dachZ - 0.05], 0.022, KAEFIG, 9);
    b.rohr([s * (hb - 0.12), -0.8, 0.36], [s * (hb - 0.12), armY1 - 0.18, armZ - 0.04], 0.022, KAEFIG, 9);
    b.rohr([s * (hb - 0.12), -0.8, armZ - 0.04], [s * (hb - 0.12), armY1 - 0.18, 0.36], 0.022, KAEFIG, 9);
  }
  const dh = saeuleX - 0.15;
  b.quader(-dh, dh, dachY - 0.09, dachY + 0.03, dachZ - 0.07, dachZ, INNEN);
  b.viereck([-dh, dachY - 0.09, dachZ], [dh, dachY - 0.09, dachZ], [dh, -1.3, dachZ], [-dh, -1.3, dachZ], VERKLEIDUNG, 0);
  b.rohr([-(saeuleX - 0.27), dachY - 0.06, dachZ - 0.05], [saeuleX - 0.27, dachY - 0.06, dachZ - 0.05], 0.022, KAEFIG, 9);
  // Innenspiegel
  b.quader(-0.13, 0.13, dachY - 0.02, dachY + 0.02, dachZ - 0.14, dachZ - 0.08, INNEN);
  b.viereck([-0.12, dachY - 0.021, dachZ - 0.135], [0.12, dachY - 0.021, dachZ - 0.135], [0.12, dachY - 0.021, dachZ - 0.085], [-0.12, dachY - 0.021, dachZ - 0.085], [0.35, 0.4, 0.48], 4);
  // Käfig-Querrohr über dem Armaturenbrett
  b.rohr([-hb + 0.1, armY0 + 0.24, armZ + 0.02], [hb - 0.1, armY0 + 0.24, armZ + 0.02], 0.02, KAEFIG, 9);
  return b.fertig();
}

/** Lenkrad in eigenen Maßen: Ebene x–z, Mitte im Ursprung, die Fahrerseite zeigt nach −y. Oben eine gelbe Marke bzw. die
 *  Schaltlichter – daran sieht man, wie weit eingelenkt ist. */
function lenkrad(eckig: boolean, r: number): Modell {
  const b = new Bauer();
  const GRIFF: Farbe = [0.06, 0.06, 0.065];
  if (!eckig) {
    // runder Kranz (Torus) mit weichen Normalen
    const n = 40, m = 8, d = 0.017, R = r - d;
    const P = (k: number, j: number) => {
      const f = (k / n) * 2 * Math.PI, t = (j / m) * 2 * Math.PI;
      const dir = [Math.cos(f) * Math.cos(t), Math.sin(t), Math.sin(f) * Math.cos(t)];
      return { p: [Math.cos(f) * R + dir[0] * d, dir[1] * d, Math.sin(f) * R + dir[2] * d], n: dir };
    };
    for (let k = 0; k < n; k++) {
      const winkel = ((k + 0.5) / n) * 360;
      const f = Math.abs(winkel - 90) < 7 ? ([0.95, 0.78, 0.1] as Farbe) : GRIFF;
      for (let j = 0; j < m; j++) {
        const a = P(k, j), b2 = P(k + 1, j), c = P(k + 1, j + 1), e = P(k, j + 1);
        b.viereckN(a.p, a.n, b2.p, b2.n, c.p, c.n, e.p, e.n, f, 0);
      }
    }
    // Speichen links, rechts, unten (Rohre) und Nabe mit Anzeige
    b.rohr([-0.05, 0, 0], [-R, 0, 0], 0.013, VERKLEIDUNG, 9, 8);
    b.rohr([0.05, 0, 0], [R, 0, 0], 0.013, VERKLEIDUNG, 9, 8);
    b.rohr([0, 0, -0.05], [0, 0, -R], 0.013, VERKLEIDUNG, 9, 8);
    b.koerper([{ y: -0.02, w: 0.065, z0: -0.055, z1: 0.045, r: 0.45 }, { y: 0.025, w: 0.06, z0: -0.05, z1: 0.04, r: 0.45 }], INNEN, 0, 0, 16, 1);
    b.viereck([-0.045, -0.03, -0.02], [0.045, -0.03, -0.02], [0.045, -0.03, 0.03], [-0.045, -0.03, 0.03], BILDSCHIRM, 5);
  } else {
    // Rennlenkrad: Platte mit Bildschirm, runde Griffe links und rechts, Schaltlichter oben, bunte Knöpfe
    const w = r * 0.78;
    b.quader(-w, w, -0.018, 0.018, -r * 0.5, r * 0.42, INNEN);
    for (const s of [-1, 1]) {
      b.rohr([s * r * 0.94, 0, -r * 0.6], [s * r * 0.94, 0, r * 0.44], 0.03, GRIFF, 0, 10);
      b.quader(Math.min(s * w, s * r * 0.92), Math.max(s * w, s * r * 0.92), -0.016, 0.016, -r * 0.4, r * 0.3, GRIFF);
    }
    b.viereck([-r * 0.42, -0.019, -r * 0.12], [r * 0.42, -0.019, -r * 0.12], [r * 0.42, -0.019, r * 0.24], [-r * 0.42, -0.019, r * 0.24], BILDSCHIRM, 5);
    const lichter: Farbe[] = [[0.1, 0.9, 0.2], [0.1, 0.9, 0.2], [0.1, 0.9, 0.2], [1, 0.8, 0.1], [1, 0.8, 0.1], [1, 0.15, 0.1], [1, 0.15, 0.1], [0.2, 0.4, 1]];
    const breite = (r * 0.84) / lichter.length;
    lichter.forEach((f, k) => {
      const x0 = -r * 0.42 + k * breite;
      b.viereck([x0 + 0.002, -0.019, r * 0.29], [x0 + breite - 0.002, -0.019, r * 0.29], [x0 + breite - 0.002, -0.019, r * 0.36], [x0 + 0.002, -0.019, r * 0.36], f, 5);
    });
    const knoepfe: Farbe[] = [[0.9, 0.15, 0.1], [0.1, 0.5, 1], [1, 0.8, 0.1], [0.95, 0.95, 0.95]];
    knoepfe.forEach((f, k) => {
      const s = k % 2 ? 1 : -1, z = -r * 0.25 - Math.floor(k / 2) * r * 0.16;
      b.viereck([s * r * 0.5 - 0.012, -0.019, z], [s * r * 0.5 + 0.012, -0.019, z], [s * r * 0.5 + 0.012, -0.019, z + 0.024], [s * r * 0.5 - 0.012, -0.019, z + 0.024], f, 5);
    });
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
  return gemerkt(typ, () => (typ === "formel" ? formel() : typ === "prototyp" ? prototyp() : gt()));
}

/** Wagen ohne Räder (Wunsch 06.12.: die Vorderräder lenken mit dem echten Lenkwinkel ein; Wunsch 07.12.: alle vier drehen sich) */
export function koerperFuer(typ: AutoTyp): Modell {
  return gemerkt(`koerper-${typ}`, () => (typ === "formel" ? formel(false, false) : typ === "prototyp" ? prototyp(false) : gt(false)));
}
type RadMass = { x: number; y: number; r: number; breite: number };
/** Vorderräder: Mitte quer (x) und längs (y), Halbmesser, Breite */
export const VORDERRAD: Record<AutoTyp, RadMass> = {
  gt: { x: 0.87, y: 1.45, r: 0.34, breite: 0.31 }, formel: { x: 0.8, y: 1.75, r: 0.34, breite: 0.36 }, prototyp: { x: 0.84, y: 1.55, r: 0.35, breite: 0.32 },
};
/** Hinterräder (breiter, beim GT etwas größer) */
export const HINTERRAD: Record<AutoTyp, RadMass> = {
  gt: { x: 0.87, y: -1.35, r: 0.355, breite: 0.33 }, formel: { x: 0.78, y: -1.85, r: 0.36, breite: 0.42 }, prototyp: { x: 0.84, y: -1.6, r: 0.36, breite: 0.34 },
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
/** Lenkübersetzung (Lenkrad-Winkel : Rad-Winkel) – üblich für die Fahrzeugart */
export const LENK_UEBERSETZUNG: Record<AutoTyp, number> = { gt: 13, formel: 11, prototyp: 12 };
/** Mitte der Rücklichter (für den Lichtschein beim Bremsen) */
export const RUECKLICHTER: Record<AutoTyp, Array<[number, number, number]>> = {
  gt: [[-0.68, -2.37, 0.7], [0.68, -2.37, 0.7]], formel: [[0, -2.37, 0.28]], prototyp: [[-0.6, -2.53, 0.62], [0, -2.53, 0.62], [0.6, -2.53, 0.62]],
};

/** Innenraum für die Cockpit-Kamera (Formel: das offene Auto ohne Helm, sonst ein eigener Innenraum) */
export function innenraumFuer(typ: AutoTyp): Modell {
  return gemerkt(`innen-${typ}`, () => {
    if (typ === "formel") return formel(true, false);
    if (typ === "prototyp") {
      return geschlossen({ hb: 0.9, armZ: 0.74, armY0: 0.3, armY1: 0.78, haubeY1: 2.4, haubeZ: 0.4, dachZ: 1.07, dachY: 0.12, saeuleX: 0.6, fahrerX: COCKPIT.prototyp.x, kotfluegel: true });
    }
    return geschlossen({ hb: 0.93, armZ: 0.8, armY0: 0.32, armY1: 0.84, haubeY1: 2.25, haubeZ: 0.62, dachZ: 1.27, dachY: 0.1, saeuleX: 0.8, fahrerX: COCKPIT.gt.x, kotfluegel: false });
  });
}

/** Lenkrad je Art (gedreht wird es in der Szene um seine Achse) */
export function lenkradFuer(typ: AutoTyp): Modell {
  const l = LENKRAD[typ];
  return gemerkt(`lenkrad-${typ}`, () => lenkrad(l.eckig, l.r));
}

/** Halbe Länge (für Abstand der Kamera und Schatten) */
export const HALBE_LAENGE: Record<AutoTyp, number> = { gt: 2.35, formel: 2.85, prototyp: 2.55 };
/** Augenhöhe im Cockpit und Sitz seitlich (Linkslenker-Sitz bei GT) */
export const COCKPIT: Record<AutoTyp, { z: number; x: number; y: number }> = {
  gt: { z: 1.08, x: -0.34, y: -0.25 }, formel: { z: 0.88, x: 0, y: 0.05 }, prototyp: { z: 0.98, x: -0.2, y: -0.15 },
};
/** Lenkrad: Mitte (Auto-Maße), Halbmesser, Neigung zum Fahrer (Bogenmaß), Form */
export const LENKRAD: Record<AutoTyp, { x: number; y: number; z: number; r: number; neigung: number; eckig: boolean }> = {
  gt: { x: -0.34, y: 0.2, z: 0.82, r: 0.18, neigung: 0.38, eckig: false },
  formel: { x: 0, y: 0.42, z: 0.7, r: 0.135, neigung: 0.3, eckig: true },
  prototyp: { x: -0.2, y: 0.22, z: 0.76, r: 0.15, neigung: 0.32, eckig: true },
};
