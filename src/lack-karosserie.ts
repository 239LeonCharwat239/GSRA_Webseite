// GSRA – Karosserien der 3D-Autos: gepackte Datei lesen (lack/1/auto/<id>.bin, geschrieben von werkzeuge/lack/packen.mjs).
//
// Die Datei ist gzip-gepackt und rund ein Drittel so groß wie die gepackte JSON-Fassung – ohne einen Wert zu verlieren:
// Das Netz wird als ein Lauf von Dreieck zu Nachbardreieck gespeichert. Jedes neue Dreieck teilt eine Kante mit einem
// bekannten, darum genügt eine Ziffer je Kante („kein Nachbar“, „neuer Punkt“, „bekannter Punkt“). Neue Punkte werden aus dem
// Nachbardreieck vorhergesagt, gespeichert ist nur die kleine Abweichung davon.
// Dieses Modul rechnet nur mit Bytes, ohne Seite und ohne Netz – so lässt es sich im Test genau prüfen.

/** Punkte in 1/6 mm, Richtungen in 1/127, Bildstellen in 1/16 Pixel; i = drei Punkte je Dreieck */
export type Netz = { c: number; p: Int16Array; n: Int8Array; t: Uint16Array; k: Uint8Array; a: Uint8Array; i: Uint32Array };
type P2 = [number, number];
type P3 = [number, number, number];
type P4 = [number, number, number, number];
/** Maße und Anbauteile eines geschlossenen Autos in Millimetern (X ab der Nase, Mitte des Autos bei 0) */
export type Masse = {
  len: number; axle: number; tyre: number; wheels: P4[]; Q2: number; fx: number; cx: number; dye: P2; trim: number; mount?: number;
  wing: { X: number; H: number; chord: number; span: number; up: number; neck: P2; uv: [number, number, number, number, number] };
  mirror: P3; exh: P3[]; driver: P2; spots: Record<string, P3>; can: P4[][]; wip: P3[]; rim: P3[]; pods: [P3, P3, number][]; bars: P3[][];
  kidney?: P3[]; slat: P3[][]; vane: P4[]; split: P2[]; sill: P2[]; cg: P3[][]; plates: P4[][];
};
export type Karosserie = { gt: Masse; haupt: Netz; scheibe: Netz };

export const KENNUNG = "GSRAKAR1";
const zurueck = (z: number) => (z >>> 1) ^ -(z & 1);

/** Ein Netz ab Stelle „ab“; ohneBild = nur Punkte und Richtungen (Scheinwerferglas) */
function netzLesen(b: Uint8Array, ab: number): { netz: Netz; ende: number } {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let stelle = ab;
  const zahl = () => { stelle += 4; return v.getUint32(stelle - 4, true); };
  const c = zahl(), dreiecke = zahl(), mitBild = zahl() === 1;
  const strom = () => { const l = zahl(), s = b.subarray(stelle, stelle + l); stelle += l; return s; };
  // Werte mit mehreren Bytes liegen nach Bytes getrennt: erst alle unteren, dann alle oberen (packt sich besser)
  const breit = (s: Uint8Array, bytes: number) => { const n = s.length / bytes; return (q: number) => { let w = 0; for (let k = bytes - 1; k >= 0; k--) w = w * 256 + s[k * n + q]; return w; }; };
  const kanten = strom(), anfang = breit(strom(), 4), bekannt = breit(strom(), 4);
  const ps = [0, 1, 2].map(() => breit(strom(), 2)), ns = [strom(), strom(), strom()];
  const ts = mitBild ? [breit(strom(), 2), breit(strom(), 2)] : [], ks = mitBild ? strom() : null, as = mitBild ? strom() : null;

  const p = new Int16Array(c * 3), n = new Int8Array(c * 3), t = new Uint16Array(mitBild ? c * 2 : 0), k = new Uint8Array(mitBild ? c : 0), a = new Uint8Array(mitBild ? c : 0), i = new Uint32Array(dreiecke * 3);
  const offenVon = new Int32Array(c).fill(-1), offenZu = new Int32Array(c).fill(-1);
  let punkte = 0, fertig = 0, anfangNr = 0, bekanntNr = 0;
  /** Neuer Punkt: Vorhersage aus der gemeinsamen Kante x–y und der Spitze o gegenüber (−1 = kein Nachbar) */
  const punkt = (x: number, y: number, o: number): number => {
    const w = punkte++;
    for (let q = 0; q < 3; q++) {
      p[w * 3 + q] = (o >= 0 ? p[x * 3 + q] + p[y * 3 + q] - p[o * 3 + q] : x >= 0 ? p[x * 3 + q] : 0) + zurueck(ps[q](w));
      n[w * 3 + q] = (o >= 0 ? (n[x * 3 + q] + n[y * 3 + q]) >> 1 : x >= 0 ? n[x * 3 + q] : 0) + zurueck(ns[q][w]);
    }
    if (ks && as) {
      for (let q = 0; q < 2; q++) t[w * 2 + q] = (o >= 0 ? t[x * 2 + q] + t[y * 2 + q] - t[o * 2 + q] : x >= 0 ? t[x * 2 + q] : 0) + zurueck(ts[q](w));
      k[w] = (x >= 0 ? k[x] : 0) ^ ks[w];
      a[w] = (o >= 0 ? (a[x] + a[y]) >> 1 : x >= 0 ? a[x] : 0) + zurueck(as[w]);
    }
    return w;
  };
  const dreieck = (x: number, y: number, z: number) => {
    i.set([x, y, z], fertig * 3);
    // Die Nachbarn brauchen diese Kanten in Gegenrichtung
    offenVon[y] = x; offenZu[x] = y; offenVon[z] = y; offenZu[y] = z; offenVon[x] = z; offenZu[z] = x;
    return fertig++;
  };
  const stapel: number[] = [];
  while (fertig < dreiecke) {
    if (!stapel.length) {
      const e = [-1, -1, -1];
      for (let q = 0; q < 3; q++) { const d = anfang(anfangNr++); e[q] = d ? punkte - d : punkt(q ? e[q - 1] : punkte - 1, -1, -1); }
      stapel.push(dreieck(e[0], e[1], e[2]));
      continue;
    }
    const f = stapel.pop()! * 3, ziffern = kanten[f / 3], drei = [i[f], i[f + 1], i[f + 2]];
    for (let q = 0, rest = ziffern; q < 3; q++, rest = Math.floor(rest / 5)) {
      const art = rest % 5;
      if (!art) continue;
      const x = drei[q], y = drei[(q + 1) % 3], o = drei[(q + 2) % 3];
      const w = art === 1 ? punkt(x, y, o) : art === 2 ? offenVon[x] : art === 3 ? offenZu[y] : punkte - bekannt(bekanntNr++);
      stapel.push(dreieck(y, x, w));
    }
  }
  if (punkte !== c || i.some((w) => w >= c)) throw new Error("Karosserie beschädigt");
  return { netz: { c, p, n, t, k, a, i }, ende: stelle };
}

/** Ausgepackte Bytes → Karosserie. Wirft bei beschädigten Dateien */
export function karosserieLesen(b: Uint8Array): Karosserie {
  if (new TextDecoder().decode(b.subarray(0, 8)) !== KENNUNG) throw new Error("Keine Karosserie");
  const l = new DataView(b.buffer, b.byteOffset).getUint32(8, true), gt = JSON.parse(new TextDecoder().decode(b.subarray(12, 12 + l))) as Masse;
  const haupt = netzLesen(b, 12 + l), scheibe = netzLesen(b, haupt.ende);
  if (scheibe.ende !== b.length) throw new Error("Karosserie beschädigt");
  return { gt, haupt: haupt.netz, scheibe: scheibe.netz };
}

/** Datei laden und auspacken */
export async function karosserieLaden(adresse: string): Promise<Karosserie> {
  const r = await fetch(adresse);
  if (!r.ok || !r.body) throw new Error(`Karosserie fehlt (${r.status})`);
  return karosserieLesen(new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()));
}
