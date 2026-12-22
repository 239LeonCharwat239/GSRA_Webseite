// Werkstatt-Seite für die 3D-Ansicht (nur Entwicklung, gehört nicht zum fertigen Programm): Teststrecken und echte
// Telemetrie-Dateien (../privat-testdaten, nur lokal) aus jeder Sicht. Aufruf siehe drei-vorschau.html.
import { RASTER } from "./analyse.ts";
import type { AutoTyp } from "./automodelle.ts";
import { PROFILE, type GrafikStufe } from "./grafik.ts";
import { ibtLesen } from "./ibt.ts";
import { asphaltProfil } from "./ideallinie.ts";
import { linieFuer, mitBreiten, profilBauen, type Streckenprofil } from "./profil.ts";
import { pfadAusLinie, streckeAusProfil, Szene3d, type Auto3d, type Kamera3d, type Pfad } from "./szene3d.ts";

const q = new URLSearchParams(location.search), zahl = (n: string, sonst: number) => { const v = Number(q.get(n) ?? NaN); return Number.isFinite(v) && q.has(n) ? v : sonst; };
const wrap = (i: number, n: number) => ((i % n) + n) % n;

/** Geschlossene Kurve durch Eckpunkte, gleichmäßig auf das Raster verteilt */
function teststrecke(ecken: number[][], hoehe: (x: number, y: number, a: number) => number, kippen = 0): Streckenprofil {
  const m = ecken.length, dicht: number[][] = [];
  for (let i = 0; i <= m * 60; i++) {
    const t = (i % 60) / 60, [a, b, c, d] = [-1, 0, 1, 2].map((o) => ecken[wrap(Math.floor(i / 60) + o, m)]);
    dicht.push([0, 1].map((x) => 0.5 * (2 * b[x] + (c[x] - a[x]) * t + (2 * a[x] - 5 * b[x] + 4 * c[x] - d[x]) * t * t + (3 * b[x] - a[x] - 3 * c[x] + d[x]) * t ** 3)));
  }
  const s = [0];
  for (let i = 1; i < dicht.length; i++) s.push(s[i - 1] + Math.hypot(dicht[i][0] - dicht[i - 1][0], dicht[i][1] - dicht[i - 1][1]));
  const L = s[s.length - 1], x = new Float32Array(RASTER + 1), y = new Float32Array(RASTER + 1), z = new Float32Array(RASTER + 1);
  for (let i = 0, j = 0; i <= RASTER; i++) {
    const w = (i / RASTER) * L;
    while (j < s.length - 2 && s[j + 1] < w) j++;
    const f = (w - s[j]) / (s[j + 1] - s[j] || 1);
    x[i] = dicht[j][0] + (dicht[j + 1][0] - dicht[j][0]) * f;
    y[i] = dicht[j][1] + (dicht[j + 1][1] - dicht[j][1]) * f;
    z[i] = hoehe(x[i], y[i], i / RASTER);
  }
  // Testfall Querneigung: in jeder Kurve nach innen geneigt (nur für diese Seite ausgedacht)
  const quer = kippen ? Float32Array.from(x, (_, i) => {
    const a = wrap(i - 4, RASTER), b = wrap(i + 4, RASTER), h = (p: number, r: number) => Math.atan2(x[r] - x[p], y[r] - y[p]), d = h(i % RASTER, b) - h(a, i % RASTER);
    return -kippen * Math.tanh(Math.atan2(Math.sin(d), Math.cos(d)) * 12);
  }) : undefined;
  return { strecke: "Test", datum: "", ...(quer ? { quer } : {}), ursprung: { lat: 0, lon: 0 }, x, y, z, breite: 11, flaechen: [{ art: "randstein", von: 0.1, bis: 0.14, seite: 1 }, { art: "neben", von: 0.2, bis: 0.22, seite: -1 }], runden: 1, laengeM: L };
}
const TESTS: Record<string, () => Streckenprofil> = {
  hang: () => teststrecke([[0, 0], [150, 0], [300, 0], [330, 20], [300, 40], [150, 40], [30, 42], [0, 62], [30, 82], [150, 80], [300, 80], [330, 100], [300, 122], [150, 125], [-60, 125], [-100, 60]], (_x, y) => 0.14 * y),
  steilkurve: () => teststrecke([[0, 0], [300, 0], [450, 80], [450, 230], [300, 310], [0, 310], [-150, 230], [-150, 80]], () => 0, 0.32),
  huegel: () => teststrecke([[0, 0], [400, 50], [800, 0], [1000, 300], [700, 600], [300, 500], [-100, 600], [-200, 250]], (x, y) => 12 * Math.sin(x / 260) + 9 * Math.cos(y / 210)),
  bruecke: () => teststrecke([[0, 0], [200, 200], [400, 400], [600, 400], [600, 200], [400, 180], [200, 200], [0, 380], [-200, 380], [-250, 150], [-120, -20]], (_x, _y, a) => 3.5 * Math.cos(2 * Math.PI * (a - 0.15))),
};

async function los() {
  const name = q.get("strecke") ?? "hang";
  let profil: Streckenprofil, linie: Float32Array | null = null;
  if (name.endsWith(".ibt")) {
    const d = ibtLesen(await (await fetch(`/__privat/${name}`)).arrayBuffer());
    const roh = profilBauen(d.strecke ?? "", d.runden.filter((r) => r.geo).map((r) => ({ geo: r.geo!, flaechen: r.flaechen, gueltig: r.gueltig, quer: r.quer })), d.laengeM, null)!;
    const linien = d.runden.filter((r) => r.geo).map((r) => ({ linie: linieFuer(r.geo!, roh.ursprung), flaechen: r.flaechen }));
    profil = mitBreiten(asphaltProfil(roh)!, linien);
    linie = linien[0].linie;
  } else profil = (TESTS[name] ?? TESTS.hang)();
  const s = streckeAusProfil(profil), szene = Szene3d.erstellen();
  if (!szene) throw new Error("3D nicht möglich");
  szene.grafikSetzen(PROFILE[(q.get("stufe") ?? "hoch") as GrafikStufe] ?? PROFILE.hoch);
  szene.streckeSetzen(s);
  const grad = (n: string) => (zahl(n, 0) * Math.PI) / 180;
  if (["sonne", "himmel", "nass", "regen"].some((k) => q.has(k))) szene.wetterSetzen({ ...(q.has("sonne") ? { sonne: [grad("sonne"), grad("richtung")] as [number, number] } : {}), himmel: zahl("himmel", 1), naesse: zahl("nass", 1), regen: zahl("regen", 0) });
  const typ = (q.get("typ") ?? "gt") as AutoTyp, pfad: Pfad | null = linie ? pfadAusLinie(linie, s) : null;
  const auto = (versatz: number, farbe: string, dName: string): Auto3d => ({ stelle: zahl("stelle", 100), farbe, name: dName, typ, pfad: versatz ? null : pfad, versatz, pedale: null,
    lenkung: (zahl("lenkung", 0) * Math.PI) / 180, tempo: zahl("tempo", 120), gang: zahl("gang", 4), zeit: zahl("zeit", 42.1), abstand: 0.18 });
  const c = document.getElementById("bild") as HTMLCanvasElement;
  const malen = () => szene.zeichnen(c, [auto(-2, "#4d8dff", "Referenz"), auto(0, "#ffcc00", "Du")], { kamera: (q.get("kamera") ?? "verfolger") as Kamera3d, geteilt: false, folgen: 1, linie: "renn", karte: false, zoom: zahl("zoom", 1),
    blick: { drehung: (zahl("drehen", 0) * Math.PI) / 180, neigung: (zahl("hoch", 0) * Math.PI) / 180, rechts: 0, vor: 0 } });
  szene.neuZeichnen = malen;
  const warten = () => { if (szene.bereitFuer([typ])) { for (let i = 0; i < 3; i++) malen(); document.title = "fertig"; } else setTimeout(warten, 100); };
  warten();
  Object.assign(window, { szene, s, malen, setze: (k: string, v: string) => { q.set(k, v); malen(); } });
}
void los();
