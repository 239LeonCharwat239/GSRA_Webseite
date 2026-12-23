// Werkstatt-Seite für die 3D-Ansicht (nur Entwicklung, gehört nicht zum fertigen Programm): Teststrecken und echte
// Telemetrie-Dateien (../privat-testdaten, nur lokal) aus jeder Sicht. Aufruf siehe drei-vorschau.html.
import { RASTER } from "./analyse.ts";
import { bauformFuer, type AutoForm } from "./auto-datei.ts";
import type { AutoTyp } from "./automodelle.ts";
import { PROFILE, type GrafikStufe } from "./grafik.ts";
import { ibtLesen } from "./ibt.ts";
import { asphaltProfil } from "./ideallinie.ts";
import { hexRgb, nummerLesen, type AutoLack } from "./lackierung.ts";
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

/** alle Bauformen nebeneinander (?blatt=alle&dreh=148) */
const ALLE: Array<[AutoTyp, AutoForm, string]> = [["gt", "gt-front", "#f4b400"], ["gt", "gt-mitte", "#c81e1e"], ["gt", "gt-heck", "#e9ebee"], ["cup", "cup", "#1f6fe0"], ["prototyp", "prototyp", "#1d2a44"], ["formel", "formel", "#ff6a13"]];
/** die aktuelle GT3-Klasse nebeneinander (?blatt=gt3) */
const GT3: typeof ALLE = ([["porsche-992-gt3r", "#e9ebee"], ["ferrari-296-gt3", "#c4161c"], ["bmw-m4-gt3", "#2f6fd0"], ["mercedes-amg-gt3", "#9aa3ad"], ["audi-r8-gt3-evo2", "#d8dde3"], ["lamborghini-huracan-gt3-evo", "#5fae2e"],
  ["mclaren-720s-gt3-evo", "#ff7a12"], ["corvette-z06-gt3r", "#ffcc00"], ["aston-martin-vantage-gt3-evo", "#0f6a5b"], ["ford-mustang-gt3", "#1d3f8f"], ["acura-nsx-gt3-evo", "#b3202a"], ["lamborghini-temerario-gt3", "#f2a900"]] as Array<[AutoForm, string]>).map(([b, f]) => ["gt", b, f]);
/** Modellblatt (?blatt=1): das Auto allein aus sechs Richtungen, Kamera kreist um die Wagenmitte. [Drehung, Höhe, Abstand] */
function blatt(szene: Szene3d, a: Auto3d, typen: AutoTyp[], bau: AutoForm[]) {
  const liste = q.get("blatt") === "gt3" ? GT3 : ALLE, alle = q.get("blatt") === "alle" || liste === GT3;
  if (alle) { typen = liste.map((x) => x[0]); bau = liste.map((x) => x[1]); }
  const eins = q.get("blatt") === "eins";
  const ansichten = eins ? [[zahl("dreh", 148), zahl("hoch", 9), zahl("weit", 5)]] : alle ? liste.map(() => [zahl("dreh", 148), zahl("hoch", 11), zahl("weit", 7)]) : (q.get("blatt") === "2" ? [[180, 4, 7.5], [0, 6, 7.5], [90, 3, 8.5], [160, 62, 8.5], [130, 6, 4.2], [38, 10, 4.2]] : [[148, 11, 7.2], [32, 11, 7.2], [90, 3, 8.5], [215, 22, 7.2], [128, 5, 4.6], [-20, 24, 6]]);
  const altes = document.getElementById("bild")!, feld = document.createElement("div");
  feld.style.cssText = `display:grid;grid-template-columns:repeat(${eins ? 1 : liste === GT3 ? 4 : 3},1fr);grid-template-rows:repeat(${eins ? 1 : liste === GT3 ? 3 : 2},1fr);gap:2px;width:100vw;height:100vh`;
  altes.replaceWith(feld);
  const bilder = ansichten.map(() => { const c = document.createElement("canvas"); c.style.cssText = "display:block;width:100%;height:100%;min-width:0;min-height:0"; feld.append(c); return c; });
  const innen = szene as unknown as { kamera: (a: Auto3d) => unknown; lage: (a: Auto3d) => { x: number; y: number; z: number; h: number } };
  const malen = () => ansichten.forEach(([dreh, hoch, weit], i) => {
    innen.kamera = (x) => {
      const l = innen.lage(x), w = l.h + (dreh * Math.PI) / 180, n = (hoch * Math.PI) / 180, ziel = [l.x, l.y, l.z + 0.55];
      if (eins) { ziel[0] += Math.sin(l.h) * zahl("vor", 0); ziel[1] += Math.cos(l.h) * zahl("vor", 0); ziel[2] += zahl("auf", 0); }
      if (i >= 4 && !alle) { const v = q.get("blatt") === "2" ? 0 : i === 4 ? 1.5 : 0.2; ziel[0] += Math.sin(l.h) * v; ziel[1] += Math.cos(l.h) * v; }
      return { auge: [ziel[0] - Math.sin(w) * Math.cos(n) * weit, ziel[1] - Math.cos(w) * Math.cos(n) * weit, ziel[2] + Math.sin(n) * weit], ziel, oben: [0, 0, 1], fov: 0.62, dichte: 0.0015 };
    };
    szene.zeichnen(bilder[i], [alle ? { ...a, typ: liste[i][0], bau: liste[i][1], farbe: liste[i][2], ...(a.lack ? { lack: { ...a.lack, farben: [hexRgb(liste[i][2])!, a.lack.farben[1], a.lack.farben[2]] } } : {}) } : a], { kamera: "verfolger", geteilt: false, folgen: 0, linie: "renn", karte: false, zoom: 1, blick: { drehung: 0, neigung: 0, rechts: 0, vor: 0 } });
  });
  const warten = () => { if (szene.bereitFuer(typen, bau)) { malen(); malen(); document.title = "fertig"; } else setTimeout(warten, 100); };
  warten();
  Object.assign(window, { szene, malen });
}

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
  const typ = (q.get("typ") ?? "gt") as AutoTyp, bau = (q.get("bau") ?? bauformFuer("", typ)) as AutoForm, pfad: Pfad | null = linie ? pfadAusLinie(linie, s) : null;
  const auto = (versatz: number, farbe: string, dName: string): Auto3d => ({ stelle: zahl("stelle", 100), farbe, name: dName, typ, bau: q.get("bau") === "alt" ? undefined : bau, pfad: versatz ? null : pfad, versatz, pedale: null,
    ...(q.has("muster") || q.has("nummer") ? { lack: { stil: zahl("muster", 0), farben: [farbe, "#" + (q.get("f2") ?? "0c0c0e"), "#" + (q.get("f3") ?? "f2f2f4")].map((x) => hexRgb(x)!) as AutoLack["farben"], nummer: nummerLesen(q.get("nummer")) } } : {}),
    lenkung: (zahl("lenkung", 0) * Math.PI) / 180, tempo: zahl("tempo", 120), gang: zahl("gang", 4), zeit: zahl("zeit", 42.1), abstand: 0.18 });
  const c = document.getElementById("bild") as HTMLCanvasElement;
  const malen = () => szene.zeichnen(c, [auto(-2, "#4d8dff", "Referenz"), auto(0, "#ffcc00", "Du")], { kamera: (q.get("kamera") ?? "verfolger") as Kamera3d, geteilt: false, folgen: 1, linie: "renn", karte: false, zoom: zahl("zoom", 1),
    blick: { drehung: (zahl("drehen", 0) * Math.PI) / 180, neigung: (zahl("hoch", 0) * Math.PI) / 180, rechts: 0, vor: 0 } });
  if (q.has("blatt")) return blatt(szene, auto(0, "#" + (q.get("farbe") ?? "ffcc00"), ""), [typ], [bau]);
  szene.neuZeichnen = malen;
  const warten = () => { if (szene.bereitFuer([typ], [bau])) { for (let i = 0; i < 3; i++) malen(); document.title = "fertig"; } else setTimeout(warten, 100); };
  warten();
  Object.assign(window, { szene, s, malen, setze: (k: string, v: string) => { q.set(k, v); malen(); } });
}
void los();
