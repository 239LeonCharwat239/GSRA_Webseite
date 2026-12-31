// GSRA – 3D-Ansicht für Lackierungen. Wird erst geladen, wenn jemand wirklich ein Auto in 3D ansieht (dynamischer Import
// aus lack-betrachter.ts) – die Bibliothek three.js landet dadurch nie auf anderen Seiten.
//
// So benutzt man sie (auch die Werkstatt):
//   const b = lackBuehne(kasten, { beiStelle: (s) => … });
//   await b.auto("bmwm4gt3");            Auto holen und hinstellen
//   b.lack(leinwand);                    Vorlage als Canvas, ImageBitmap oder Bild (2048 × 2048, Aufteilung wie iRacing)
//   b.geaendert(true);                   auf derselben Leinwand wurde gemalt; true = schnell (halbe Auflösung, kurz danach scharf)
//   b.geaendert(true, [[x, y, b, h]]);   nur diese Rechtecke der Vorlage haben sich geändert: sofort scharf und sehr schnell
//   b.lack(bild, { spiegel: "#0055ff" }); wie oben, dazu die Farbe der Außenspiegel (sonst die Farbe daneben)
//   b.nummer("27"); b.blick("seite"); b.zoom(0.8); b.drehen(true); b.markieren({ x, y }); await b.foto(1920, 960); b.weg();
//
// Gezeichnet wird nur, wenn sich etwas ändert. Ist der Rechner langsam, sinkt die Auflösung während der Bewegung und das
// stehende Bild wird wieder scharf.
import * as THREE from "three";
import { karosserieLaden } from "./lack-karosserie";
import { autoBauen, type AutoId, type Modell } from "./lack-modelle";
import { autobildMalen, bereicheImAutobild, KANTE, nummerFarben, PLAENE, stueckBei, zumAutobild, zurVorlage, zusammenfassen, type FesteBilder, type Kasten } from "./lack-vorlage";

export type Blick = "schraeg" | "vorn" | "seite" | "rechts" | "hinten" | "oben";
/** Stelle in der Vorlage, in Pixeln von 2048 */
export type LackStelle = { x: number; y: number };
export type LackBild = HTMLCanvasElement | HTMLImageElement | ImageBitmap;
export type LackBuehne = {
  leinwand: HTMLCanvasElement;
  /** An einen anderen Platz hängen (es gibt je Seite nur eine Bühne, sie zieht um) */
  umziehen: (ziel: HTMLElement, o?: BuehnenOptionen) => void;
  auto: (id: AutoId) => Promise<void>;
  /** Neue Vorlage zeigen. Freiwillig: Farbe der Außenspiegel und ein eigenes Bild für Stellen, die in der Vorlage fehlen */
  lack: (bild: LackBild | null, extra?: { spiegel?: string; flicken?: LackBild | null }) => void;
  /** bereiche: nur diese Rechtecke der Vorlage wurden neu gemalt; ohne Angabe die ganze */
  geaendert: (schnell?: boolean, bereiche?: Kasten[]) => void;
  nummer: (text: string) => void;
  blick: (b: Blick, sofort?: boolean) => void;
  zoom: (faktor: number) => void;
  drehen: (an: boolean) => void;
  stelleBei: (clientX: number, clientY: number) => LackStelle | null;
  /** Liegt hier eine Scheibe, Lampe oder Öffnung über dem Lack? */
  verdeckt: (s: LackStelle) => boolean;
  /** Stelle der Vorlage am Auto zeigen; hin = Auto dreht sich so, dass man sie sieht. false = kommt am Auto nicht vor */
  markieren: (s: LackStelle | null, hin?: boolean) => boolean;
  /** Wo liegt diese Stelle der Vorlage gerade im Bild? x, y in Punkten der Leinwand; j = Bildpunkte je Vorlagenpunkt (quer x, y · hoch x, y);
   *  sicht: 1 = genau von vorn, unter 0 = abgewandt */
  aufBild: (s: LackStelle) => ImBild | null;
  /** Lackierte Dreiecke des gezeigten Autos (siehe lackDreiecke) */
  dreiecke: () => Float32Array | null;
  /** Bild der Ansicht; neutral = aus dem Standard-Blickwinkel und ohne Startnummer. Ohne Hintergrund wird es durchsichtig (WebP) */
  foto: (breite: number, hoehe: number, o?: { grund?: (c: CanvasRenderingContext2D) => void; neutral?: boolean }) => Promise<Blob>;
  weg: () => void;
};
export type ImBild = { x: number; y: number; j: [number, number, number, number]; sicht: number; /** Blech an der Seite des Autos (nicht Haube, Dach, Front oder Heck) */ seite: boolean };
export type BuehnenOptionen = {
  /** Finger oder Maus aufs Auto gesetzt: true = gehört dem Aufrufer (Werkstatt), das Auto dreht sich dann nicht. Danach kommen beiZug und beiLos */
  beiGriff?: (e: PointerEvent) => boolean;
  beiZug?: (e: PointerEvent) => void;
  beiLos?: (e: PointerEvent) => void;
  /** Doppelklick: true = übernommen */
  beiDoppel?: (e: MouseEvent) => boolean;
  /** Nach jedem gezeichneten Bild */
  beiBild?: () => void;
  /** Wischen gehört ganz der Ansicht, die Seite scrollt nicht mit */
  frei?: boolean;
  /** Klick aufs Auto (Stelle der Vorlage) */
  beiKlick?: (s: LackStelle, e: PointerEvent) => void;
  /** Zeiger fährt übers Auto; null = daneben */
  beiStelle?: (s: LackStelle | null) => void;
  beiBewegung?: () => void;
  /** Grafik des Geräts ist ausgefallen */
  beiAusfall?: () => void;
  /** Das Mausrad gehört ganz der Ansicht. Sonst scrollt die Seite weiter, bis man ins Bild klickt */
  ganz?: boolean;
};

const ORT = "/lack/1/auto/";
/** Bildausschnitt der Vorschaubilder: Breite zu Höhe. Die Kamera passt sich an wie „object-fit: contain“ – darum passt das Standbild genau */
export const AUSSCHNITT = 2;
/** Blickwinkel: Abstand der Kamera vom Blickpunkt, dazu der Blickpunkt längs des Autos (Nase bei −4,5) */
const BLICKE: Record<Blick, [number, number, number, number?]> = { schraeg: [-7.4, 3, 10.2], rechts: [-7.4, 3, -10.2], vorn: [-8.4, 1.8, 1.9, -2.9], hinten: [7.4, 2.7, 7.4, 1.5], seite: [0, 1.1, 13.8], oben: [0, 15.6, 0.02] };
const MITTE = new THREE.Vector3(0, 0.8, 0), NAH = 2.2, FERN = 26;
const ruhig = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.bewegung === "aus";

const bildHolen = async (adresse: string): Promise<ImageBitmap> => {
  const r = await fetch(adresse);
  if (!r.ok) throw new Error(`Bild fehlt (${r.status})`);
  return createImageBitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
};

type Wagen = { modell: Modell; maske: THREE.Texture; feste: FesteBilder | null; suche: Suche | null; decke?: Uint8ClampedArray };
/** Autos bleiben geladen, solange die Seite offen ist (höchstens drei, das älteste geht zuerst) */
async function wagenLaden(id: AutoId, renderer: THREE.WebGLRenderer): Promise<Wagen> {
  const eigenes = PLAENE[id].eigenesBild, b = (n: string) => bildHolen(`${ORT}${id}-${n}.webp`);
  const [karosserie, maskenbild, fest, loch, feld] = await Promise.all([eigenes ? karosserieLaden(`${ORT}${id}.bin`) : null, b("maske"), eigenes ? b("fest") : null, eigenes ? b("loch") : null, eigenes ? b("feld") : null]);
  const f = Object.assign(document.createElement("canvas"), { width: maskenbild.width, height: maskenbild.height });
  f.getContext("2d")!.drawImage(maskenbild, 0, 0);
  maskenbild.close();
  const maske = new THREE.CanvasTexture(f);
  maske.anisotropy = 4;
  renderer.initTexture(maske);
  return { modell: autoBauen(id, karosserie), maske, feste: fest && loch && feld ? { fest, loch, feld } : null, suche: null };
}

/** Fotostudio aus weichen Leuchtflächen: lange, ruhige Spiegelungen entlang der Karosserie */
function studio(): THREE.Scene {
  const s = new THREE.Scene();
  const flaeche = (w: number, h: number, x: number, y: number, z: number, i: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffffff).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  s.add(new THREE.Mesh(new THREE.SphereGeometry(40, 24, 16), new THREE.MeshBasicMaterial({ color: 0x8c929c, side: THREE.BackSide })));
  flaeche(26, 5, 0, 14, 0, 4.2); flaeche(24, 2.4, 0, 8, 13, 3.4); flaeche(24, 2.4, 0, 8, -13, 3.4); flaeche(7, 9, -19, 6, 0, 2); flaeche(7, 9, 19, 6, 0, 2); flaeche(60, 60, 0, -9, 0, 0.42);
  return s;
}

// ---------- Bildstelle → Ort am Auto: Dreiecke in ein Gitter über dem Bild einsortiert ----------
type Suche = (u: number, v: number) => { ort: THREE.Vector3; richtung: THREE.Vector3 }[];
function sucheBauen(netze: THREE.Mesh[]): Suche {
  const G = 96, teile = netze.map((n) => { const g = n.geometry; return { p: g.attributes.position.array, n: g.attributes.normal.array, t: g.attributes.uv.array, i: g.index!.array }; });
  const zelle = (w: number) => Math.min(G - 1, Math.max(0, Math.floor(w * G))), zahl = new Uint32Array(G * G + 1);
  const jede = (tun: (z: number, t: number, f: number) => void) => teile.forEach((T, t) => {
    for (let f = 0; f < T.i.length; f += 3) {
      const [a, b, c] = [T.i[f] * 2, T.i[f + 1] * 2, T.i[f + 2] * 2], x0 = zelle(Math.min(T.t[a], T.t[b], T.t[c])), x1 = zelle(Math.max(T.t[a], T.t[b], T.t[c])), y0 = zelle(Math.min(T.t[a + 1], T.t[b + 1], T.t[c + 1])), y1 = zelle(Math.max(T.t[a + 1], T.t[b + 1], T.t[c + 1]));
      if ((x1 - x0) * (y1 - y0) > 400) continue; // Dreieck quer über das Bild: Naht, keine echte Fläche
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) tun(y * G + x, t, f);
    }
  });
  jede((z) => zahl[z + 1]++);
  for (let z = 0; z < G * G; z++) zahl[z + 1] += zahl[z];
  const liste = new Uint32Array(zahl[G * G]), platz = zahl.slice();
  jede((z, t, f) => { liste[platz[z]++] = (t << 28) | (f / 3); });
  return (u, v) => {
    const z = zelle(v) * G + zelle(u), aus: ReturnType<Suche> = [];
    for (let q = zahl[z]; q < zahl[z + 1]; q++) {
      const T = teile[liste[q] >>> 28], f = (liste[q] & 0xfffffff) * 3, e = [T.i[f], T.i[f + 1], T.i[f + 2]], [ax, ay, bx, by, cx, cy] = e.flatMap((n) => [T.t[n * 2], T.t[n * 2 + 1]]);
      const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(d) < 1e-12) continue;
      const g = [((by - cy) * (u - cx) + (cx - bx) * (v - cy)) / d, ((cy - ay) * (u - cx) + (ax - cx) * (v - cy)) / d, 0];
      g[2] = 1 - g[0] - g[1];
      if (g.some((w) => w < -1e-4)) continue;
      const misch = (a: ArrayLike<number>) => { const r = new THREE.Vector3(); e.forEach((n, k) => { r.x += a[n * 3] * g[k]; r.y += a[n * 3 + 1] * g[k]; r.z += a[n * 3 + 2] * g[k]; }); return r; };
      aus.push({ ort: misch(T.p), richtung: misch(T.n).normalize() });
      if (aus.length > 12) break;
    }
    return aus;
  };
}

/** Alle lackierten Dreiecke eines Autos, je Ecke fünf Werte: Stelle in der Vorlage (X, Y) und Ort am Auto (x längs, y hoch, z quer).
 *  Damit legt die Werkstatt Muster nahtlos ums Auto. Braucht keine 3D-Grafik */
export async function lackDreiecke(id: AutoId): Promise<Float32Array> {
  const modell = autoBauen(id, PLAENE[id].eigenesBild ? await karosserieLaden(`${ORT}${id}.bin`) : null), aus = dreieckeVon(id, modell);
  modell.weg();
  return aus;
}
function dreieckeVon(id: AutoId, modell: Modell): Float32Array {
  const aus = new Float32Array(modell.lackNetze.reduce((s, n) => s + n.geometry.index!.count, 0) * 5);
  let o = 0;
  for (const n of modell.lackNetze) {
    const p = n.geometry.attributes.position.array, t = n.geometry.attributes.uv.array, i = n.geometry.index!.array;
    for (let f = 0; f < i.length; f += 3) {
      const e = [i[f], i[f + 1], i[f + 2]], um = stueckBei(id, ((t[e[0] * 2] + t[e[1] * 2] + t[e[2] * 2]) / 3) * KANTE, (1 - (t[e[0] * 2 + 1] + t[e[1] * 2 + 1] + t[e[2] * 2 + 1]) / 3) * KANTE);
      if (um) for (const k of e) { const [x, y] = um(t[k * 2] * KANTE, (1 - t[k * 2 + 1]) * KANTE); aus[o++] = x; aus[o++] = y; aus[o++] = p[k * 3]; aus[o++] = p[k * 3 + 1]; aus[o++] = p[k * 3 + 2]; }
    }
  }
  return aus.slice(0, o);
}

export function lackBuehne(platz: HTMLElement, optionen: BuehnenOptionen = {}): LackBuehne {
  let ziel = platz, o = optionen, tot = false;
  const leinwand = document.createElement("canvas");
  leinwand.className = "lk-3d";
  leinwand.tabIndex = 0;
  leinwand.setAttribute("role", "img");
  const marke = document.createElement("span");
  marke.className = "lk-marke";
  marke.hidden = true;
  const renderer = new THREE.WebGLRenderer({ canvas: leinwand, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // das Auto steht: Schatten nur neu, wenn Auto oder Licht wechselt
  renderer.toneMapping = THREE.NoToneMapping;

  // ---------- Szene ----------
  const szene = new THREE.Scene(), kamera = new THREE.PerspectiveCamera(28, 2, 0.1, 100), pmrem = new THREE.PMREMGenerator(renderer);
  szene.environment = pmrem.fromScene(studio(), 0.025).texture;
  szene.environmentIntensity = 0.55;
  szene.add(new THREE.HemisphereLight(0xffffff, 0xdfe6f2, 0.42));
  const sonne = new THREE.DirectionalLight(0xffffff, 1.35);
  sonne.castShadow = true;
  sonne.shadow.mapSize.set(2048, 2048);
  Object.assign(sonne.shadow.camera, { left: -7, right: 7, top: 6, bottom: -6 });
  sonne.shadow.radius = 6;
  sonne.shadow.bias = -0.0006;
  sonne.shadow.normalBias = 0.03;
  const boden = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.3 }));
  boden.rotation.x = -Math.PI / 2;
  boden.receiveShadow = true;
  // weicher Schatten direkt unter dem Auto
  const q = Object.assign(document.createElement("canvas"), { width: 256, height: 128 }), qc = q.getContext("2d")!;
  qc.shadowColor = "rgba(6, 9, 18, 0.75)";
  qc.shadowBlur = 24;
  qc.shadowOffsetX = 600;
  qc.fillRect(36 - 600, 38, 184, 52);
  const unter = new THREE.Mesh(new THREE.PlaneGeometry(13.4, 6.4), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(q), transparent: true, depthWrite: false }));
  unter.rotation.x = -Math.PI / 2;
  unter.position.y = 0.004;
  szene.add(sonne, boden, unter);

  // ---------- Lackbild: Vorlage → Autobild → Grafikkarte ----------
  const bildFlaeche = (kante: number) => {
    const f = Object.assign(document.createElement("canvas"), { width: kante, height: kante }), t = new THREE.CanvasTexture(f);
    // ohne sRGB-Angabe: Das Hochladen ist so um ein Vielfaches schneller, umgerechnet wird im Lack-Material (lack-modelle.ts)
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return { c: f.getContext("2d")!, t };
  };
  // Handys mit wenig Speicher (unter 4 GB) bekommen das halbe Bild
  const wenig = ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) < 4;
  const scharf = bildFlaeche(renderer.capabilities.maxTextureSize >= KANTE && !wenig ? KANTE : 1024);
  let grob: ReturnType<typeof bildFlaeche> | null = null, quelle: LackBild | null = null, nummer = "", farben: string[] | undefined, extra: { spiegel?: string; flicken?: LackBild | null } = {}, offen: "" | "grob" | "scharf" = "", nachschaerfen = 0, zeigt: ReturnType<typeof bildFlaeche> | null = null, teile: Kasten[] = [];
  const kleine: ReturnType<typeof bildFlaeche>[] = [];
  const wagen = new Map<AutoId, Wagen>();
  let id: AutoId | null = null, lauf = 0;
  const malen = () => {
    const w = id && wagen.get(id);
    if (!w || !quelle || !id) return;
    if (!offen && teile.length && zeigt === scharf) teileMalen(id, w, quelle);
    teile = [];
    if (!offen) return;
    const f = zeigt = offen === "grob" ? (grob ??= bildFlaeche(1024)) : scharf;
    autobildMalen(f.c, id, quelle, w.feste, { nummer, farben, ...extra });
    f.t.needsUpdate = true;
    w.modell.bildSetzen(f.t, w.maske);
    offen = "";
  };
  /** Nur die geänderten Rechtecke: jedes auf einer kleinen Fläche malen und an seinen Platz auf der Grafikkarte legen */
  const teileMalen = (auto: AutoId, w: Wagen, bild: LackBild) => {
    const m = scharf.c.canvas.width / KANTE;
    zusammenfassen(teile.flatMap((k) => bereicheImAutobild(auto, k))).forEach(([x, y, b, h], i) => {
      // auf 64 Punkte gerundet, damit die kleine Fläche beim Ziehen ihre Größe behält
      const x0 = x & ~1, y0 = y & ~1, breit = Math.min(KANTE - x0, Math.ceil((x + b - x0) / 64) * 64), hoch = Math.min(KANTE - y0, Math.ceil((y + h - y0) / 64) * 64), f = (kleine[i] ??= bildFlaeche(64)), l = f.c.canvas;
      if (l.width !== breit * m || l.height !== hoch * m) { l.width = breit * m; l.height = hoch * m; }
      autobildMalen(f.c, auto, bild, w.feste, { nummer, farben, ...extra }, { x: x0, y: y0, m });
      renderer.copyTextureToTexture(f.t, scharf.t, null, new THREE.Vector2(x0 * m, (KANTE - y0 - hoch) * m));
    });
  };

  // ---------- Kamera: Winkel, Abstand und Blickpunkt laufen weich auf ihr Ziel zu ----------
  const ist = { az: 0, el: 0.2, d: 13, t: MITTE.clone() }, soll = { az: 0, el: 0.2, d: 13, t: MITTE.clone() };
  let drehtSich = false, zuletzt = 0;
  const winkel = (x: number, y: number, z: number) => { const d = Math.hypot(x, y, z); return { az: Math.atan2(x, z), el: Math.asin(y / d), d }; };
  const naechster = (a: number) => { while (a - soll.az > Math.PI) a -= Math.PI * 2; while (a - soll.az < -Math.PI) a += Math.PI * 2; return a; };
  const springen = () => { Object.assign(ist, { az: soll.az, el: soll.el, d: soll.d }); ist.t.copy(soll.t); };
  const grenzen = () => { soll.el = Math.min(1.56, Math.max(-0.02, soll.el)); soll.d = Math.min(FERN, Math.max(NAH, soll.d)); soll.t.clamp(new THREE.Vector3(-5.5, 0.2, -2.6), new THREE.Vector3(5.5, 2.6, 2.6)); };
  const kameraSetzen = () => {
    kamera.position.set(Math.sin(ist.az) * Math.cos(ist.el), Math.sin(ist.el), Math.cos(ist.az) * Math.cos(ist.el)).multiplyScalar(ist.d).add(ist.t);
    kamera.position.y = Math.max(0.12, kamera.position.y);
    kamera.lookAt(ist.t);
    const sx = kamera.position.x > 2 ? 4 : -3, sz = kamera.position.z < 0 ? -7 : 7;
    if (sonne.position.x !== sx || sonne.position.z !== sz) { sonne.position.set(sx, 12, sz); renderer.shadowMap.needsUpdate = true; }
  };

  // ---------- Zeichnen nur bei Bedarf ----------
  let bestellt = 0, breite = 0, hoehe = 0, stufe = 1, bewegt = false, langsam = 0, sichtbar = true;
  const feinheit = () => Math.min(devicePixelRatio || 1, 2);
  // Steht links Text auf der Bühne, rückt das Auto nach rechts: Anteil der Breite aus der CSS-Angabe --versatz
  let versatz = 0;
  const ausschnitt = (b: number, h: number, seitlich = 0) => { if (seitlich) kamera.setViewOffset(b, h, -b * seitlich, 0, b, h); else kamera.clearViewOffset(); kamera.aspect = b / h; kamera.fov = (Math.atan(Math.tan((14 * Math.PI) / 180) * Math.max(1, AUSSCHNITT / kamera.aspect)) * 360) / Math.PI; kamera.updateProjectionMatrix(); };
  const aufloesung = (s: number) => { renderer.setPixelRatio(feinheit() * s); renderer.setSize(breite, hoehe, false); };
  const zeichne = () => { if (!bestellt && !tot) bestellt = requestAnimationFrame(bild); };
  function bild(jetzt: number): void {
    bestellt = 0;
    if (tot || !breite || !hoehe) return;
    const dt = Math.min(0.1, (jetzt - (zuletzt || jetzt - 16)) / 1000), warBewegt = bewegt;
    zuletzt = jetzt;
    if (drehtSich && sichtbar) { soll.az += dt * 0.35; }
    const k = ruhig() ? 1 : 1 - Math.exp(-dt * 9);
    ist.az += (soll.az - ist.az) * k; ist.el += (soll.el - ist.el) * k; ist.d += (soll.d - ist.d) * k; ist.t.lerp(soll.t, k);
    bewegt = Math.abs(soll.az - ist.az) + Math.abs(soll.el - ist.el) > 4e-4 || Math.abs(soll.d - ist.d) > 0.004 || soll.t.distanceToSquared(ist.t) > 1e-6;
    // Langsamer Rechner: in Bewegung gröber zeichnen, im Stand wieder scharf
    if (warBewegt && bewegt) { langsam = langsam * 0.8 + dt * 0.2; if (langsam > 0.034 && stufe > 0.45) { stufe = Math.max(0.45, stufe * 0.8); langsam = 0.02; aufloesung(stufe); } }
    if (!bewegt) { springen(); if (renderer.getPixelRatio() !== feinheit()) aufloesung(1); } else if (!warBewegt && stufe < 1) aufloesung(stufe);
    malen();
    kameraSetzen();
    renderer.render(szene, kamera);
    markeSetzen();
    o.beiBild?.();
    if (bewegt) o.beiBewegung?.();
    if (bewegt || (drehtSich && sichtbar)) zeichne(); else zuletzt = 0;
  }
  const groesse = () => {
    const b = ziel.clientWidth, h = ziel.clientHeight;
    const seitlich = Number(getComputedStyle(ziel).getPropertyValue("--versatz")) || 0;
    if (!b || !h || (b === breite && h === hoehe && seitlich === versatz)) return;
    breite = b; hoehe = h; versatz = seitlich;
    ausschnitt(b, h, versatz);
    aufloesung(bewegt ? stufe : 1);
    // sofort zeichnen, sonst flackert das leere Bild beim Ziehen am Fenster
    if (id) { malen(); kameraSetzen(); renderer.render(szene, kamera); markeSetzen(); o.beiBild?.(); }
    zeichne();
  };
  const masse = new ResizeObserver(groesse), blickfeld = new IntersectionObserver(([e]) => { sichtbar = e.isIntersecting; if (sichtbar) zeichne(); });

  // ---------- Marke am Auto ----------
  let markiert: { ort: THREE.Vector3; richtung: THREE.Vector3 } | null = null;
  const v = new THREE.Vector3();
  const markeSetzen = () => {
    marke.hidden = !markiert;
    if (!markiert) return;
    v.copy(markiert.ort).project(kamera);
    marke.style.transform = `translate(${((v.x + 1) / 2) * breite}px, ${((1 - v.y) / 2) * hoehe}px)`;
    marke.classList.toggle("hinten", v.copy(kamera.position).sub(markiert.ort).dot(markiert.richtung) < 0);
  };

  // ---------- Welche Stelle liegt unter dem Zeiger? Ein Bild, in dem die Farbe die Bildstelle ist ----------
  // Einmal je Kamerastellung zeichnen und zurücklesen, danach ist jede Frage nur ein Griff in den Speicher: Auf die Grafikkarte
  // zu warten kostet sonst bei jeder Zeigerbewegung über 20 ms (gemessen beim Ziehen in der Werkstatt)
  const stellenBild = new THREE.WebGLRenderTarget(1, 1);
  let stellen: { fuer: string; b: number; h: number; farbe: Uint8Array } = { fuer: "", b: 0, h: 0, farbe: new Uint8Array(4) };
  const suchLack = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { maske: { value: null }, formel: { value: false } },
    vertexShader: "varying vec2 vS;void main(){vS=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: "varying vec2 vS;uniform sampler2D maske;uniform bool formel;void main(){if(formel&&texture2D(maske,vS).g<.5)discard;vec2 s=clamp(vS,0.,.99999)*256.;gl_FragColor=vec4(floor(s)/255.,fract(s)).xzyw;}" });
  const suchRest = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide, toneMapped: false });
  const stellenLesen = (w: Wagen, auto: AutoId): void => {
    const p = kamera.position, k = kamera.quaternion, fuer = [auto, breite, hoehe, versatz, p.x, p.y, p.z, k.x, k.y, k.z, k.w].join();
    if (stellen.fuer === fuer) return;
    const b = Math.max(1, Math.round(breite)), h = Math.max(1, Math.round(hoehe)), vorher: [THREE.Mesh, THREE.Material, boolean][] = [];
    suchLack.uniforms.maske.value = w.maske;
    suchLack.uniforms.formel.value = !PLAENE[auto].eigenesBild;
    w.modell.gruppe.traverse((n) => { if (n instanceof THREE.Mesh) { const m = n.material as THREE.Material; vorher.push([n, m, n.visible]); if (w.modell.lackNetze.includes(n)) n.material = suchLack; else if (m.transparent) n.visible = false; else n.material = suchRest; } });
    boden.visible = unter.visible = false;
    const umgebung = szene.environment;
    szene.environment = null;
    if (stellen.b !== b || stellen.h !== h) { stellenBild.setSize(b, h); stellen = { fuer: "", b, h, farbe: new Uint8Array(b * h * 4) }; }
    renderer.setRenderTarget(stellenBild);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(szene, kamera);
    renderer.readRenderTargetPixels(stellenBild, 0, 0, b, h, stellen.farbe);
    renderer.setRenderTarget(null);
    szene.environment = umgebung;
    boden.visible = unter.visible = true;
    for (const [n, m, s] of vorher) { n.material = m; n.visible = s; }
    stellen.fuer = fuer;
  };
  const stelleBei = (clientX: number, clientY: number): LackStelle | null => {
    const w = id && wagen.get(id), r = leinwand.getBoundingClientRect(), x = clientX - r.left, y = clientY - r.top;
    if (!w || !id || !breite || !hoehe || x < 0 || y < 0 || x >= r.width || y >= r.height) return null;
    stellenLesen(w, id);
    const o = ((stellen.h - 1 - Math.min(stellen.h - 1, Math.floor((y / r.height) * stellen.h))) * stellen.b + Math.min(stellen.b - 1, Math.floor((x / r.width) * stellen.b))) * 4, [a, b, c, d] = stellen.farbe.subarray(o, o + 4);
    if (a + b + c + d === 0) return null;
    const s = zurVorlage(id, ((a + b / 256) / 256) * KANTE, (1 - (c + d / 256) / 256) * KANTE);
    return s && { x: s[0], y: s[1] };
  };
  const verdeckt = (s: LackStelle): boolean => {
    const w = id && wagen.get(id);
    if (!w?.feste || !id) return false;
    if (!w.decke) {
      const c = Object.assign(document.createElement("canvas"), { width: 256, height: 256 }).getContext("2d", { willReadFrequently: true })!;
      c.imageSmoothingQuality = "high"; // verkleinert verschwinden Fugen und Schrauben, Scheiben und Lampen bleiben
      c.drawImage(w.feste.fest, 0, 0, 256, 256);
      w.decke = c.getImageData(0, 0, 256, 256).data;
    }
    const d = w.decke;
    return zumAutobild(id, s.x, s.y).some(([x, y]) => d[(Math.min(255, Math.max(0, y >> 3)) * 256 + Math.min(255, Math.max(0, x >> 3))) * 4 + 3] > 140);
  };
  const markieren = (s: LackStelle | null, hin = false): boolean => {
    const w = id && wagen.get(id);
    markiert = null;
    if (s && w && id) {
      w.suche ??= sucheBauen(w.modell.lackNetze);
      const treffer = zumAutobild(id, s.x, s.y).flatMap(([x, y]) => w.suche!(x / KANTE, 1 - y / KANTE));
      // Mehrere Orte (z. B. Haube und Stoßfänger): der, der gerade am besten zu sehen ist
      const sicht = (z: { ort: THREE.Vector3; richtung: THREE.Vector3 }) => v.copy(kamera.position).sub(z.ort).normalize().dot(z.richtung);
      markiert = treffer.sort((a, b) => sicht(b) - sicht(a))[0] ?? null;
      if (markiert && hin && sicht(markiert) < 0.35) {
        const n = markiert.richtung;
        // Dach und Haube von vorn: So herum stehen dort Schrift und Logos
        soll.az = naechster(Math.atan2(n.y > 0.75 && markiert.ort.x < 2 ? -0.3 : n.x + markiert.ort.x * 0.05, n.z));
        soll.el = Math.max(0.16, Math.min(1.1, Math.asin(Math.max(-1, Math.min(1, n.y))) * 0.8 + 0.12));
        if (soll.d > 11) soll.d = Math.max(soll.d, 15); // quer braucht das Auto mehr Platz
        drehtSich = false;
        grenzen();
      }
    }
    zeichne();
    return Boolean(markiert);
  };

  const aufBild = (s: LackStelle): ImBild | null => {
    const w = id && wagen.get(id);
    if (!w || !id || !breite) return null;
    w.suche ??= sucheBauen(w.modell.lackNetze);
    const orte = (x: number, y: number) => zumAutobild(id!, x, y).flatMap(([a, b]) => w.suche!(a / KANTE, 1 - b / KANTE)), sicht = (z: { ort: THREE.Vector3; richtung: THREE.Vector3 }) => v.copy(kamera.position).sub(z.ort).normalize().dot(z.richtung);
    const mitte = orte(s.x, s.y).sort((a, b) => sicht(b) - sicht(a))[0];
    if (!mitte) return null;
    const punkt = (p: THREE.Vector3): [number, number] => { v.copy(p).project(kamera); return [((v.x + 1) / 2) * breite, ((1 - v.y) / 2) * hoehe]; }, [x, y] = punkt(mitte.ort);
    // Richtung der Vorlage am Auto: ein kleiner Schritt zur Seite, dorthin, wo das Blech weitergeht
    const schritt = (dx: number, dy: number): [number, number] | null => {
      for (const q of [10, -10, 4, -4]) {
        const n = orte(s.x + dx * q, s.y + dy * q).sort((a, b) => a.ort.distanceToSquared(mitte.ort) - b.ort.distanceToSquared(mitte.ort))[0];
        if (n && n.ort.distanceTo(mitte.ort) < Math.abs(q) * 0.012) { const [a, b] = punkt(n.ort); return [(a - x) / q, (b - y) / q]; }
      }
      return null;
    }, quer = schritt(1, 0), hoch = schritt(0, 1);
    return quer && hoch && { x, y, j: [quer[0], quer[1], hoch[0], hoch[1]], sicht: sicht(mitte), seite: Math.abs(mitte.richtung.z) > 0.6 };
  };

  // ---------- Bedienung: ziehen dreht, zwei Finger zoomen und schieben, Doppelklick geht näher ran ----------
  const finger = new Map<number, { x: number; y: number }>();
  const fremd = new Set<number>(); // Finger, die gerade dem Aufrufer gehören
  let weg = 0, abstandVorher = 0, aktiv = false, zeigerRuf = 0;
  const zoom = (f: number) => { soll.d *= f; grenzen(); zeichne(); };
  const lauscher = new AbortController(), hoeren = <K extends keyof HTMLElementEventMap>(art: K, tun: (e: HTMLElementEventMap[K]) => void, passiv = true) => leinwand.addEventListener(art, tun, { signal: lauscher.signal, passive: passiv });
  hoeren("pointerdown", (e) => { if (!finger.size && (fremd.size || (o.beiGriff && e.button === 0 && !e.shiftKey)) && o.beiGriff?.(e)) { fremd.add(e.pointerId); aktiv = true; drehtSich = false; try { leinwand.setPointerCapture(e.pointerId); } catch { /* Zeiger schon weg */ } return; } finger.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (finger.size === 1) weg = 0; abstandVorher = 0; aktiv = true; drehtSich = false; try { leinwand.setPointerCapture(e.pointerId); } catch { /* Zeiger schon weg */ } });
  hoeren("pointermove", (e) => {
    const f = finger.get(e.pointerId);
    if (fremd.has(e.pointerId)) { o.beiZug?.(e); return; }
    if (!f) { // nur drübergefahren
      if (o.beiStelle && e.pointerType === "mouse" && !zeigerRuf) { const { clientX, clientY } = e; zeigerRuf = requestAnimationFrame(() => { zeigerRuf = 0; if (!tot && !bewegt) o.beiStelle?.(stelleBei(clientX, clientY)); }); }
      return;
    }
    const dx = e.clientX - f.x, dy = e.clientY - f.y;
    weg += Math.abs(dx) + Math.abs(dy);
    f.x = e.clientX; f.y = e.clientY;
    const rechts = v.set(1, 0, 0).applyQuaternion(kamera.quaternion).clone(), oben = v.set(0, 1, 0).applyQuaternion(kamera.quaternion).clone();
    const schieben = (mx: number, my: number) => { const m = (ist.d * Math.tan((kamera.fov * Math.PI) / 360) * 2) / hoehe; soll.t.addScaledVector(rechts, -mx * m).addScaledVector(oben, my * m); };
    if (finger.size === 2) {
      const [a, b] = [...finger.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (abstandVorher) soll.d *= abstandVorher / Math.max(20, d);
      abstandVorher = d;
      schieben(dx / 2, dy / 2);
    } else if (e.shiftKey || e.buttons === 2) schieben(dx, dy);
    else { soll.az -= (dx / Math.max(320, breite)) * Math.PI * 1.7; if (o.frei || e.pointerType !== "touch" || document.fullscreenElement) soll.el += (dy / Math.max(240, hoehe)) * 1.6; }
    grenzen();
    zeichne();
  });
  const los = (e: PointerEvent) => {
    if (fremd.delete(e.pointerId)) { o.beiLos?.(e); return; }
    const war = finger.delete(e.pointerId);
    abstandVorher = 0;
    if (war && e.type === "pointerup" && !finger.size && weg < 6 && e.button === 0) { const s = o.beiKlick ? stelleBei(e.clientX, e.clientY) : null; if (s) o.beiKlick?.(s, e); }
  };
  hoeren("pointerup", los);
  hoeren("pointercancel", los);
  hoeren("pointerleave", (e) => { if (!finger.has(e.pointerId)) { aktiv = false; o.beiStelle?.(null); } });
  hoeren("contextmenu", (e) => { if (weg > 6) e.preventDefault(); }, false);
  hoeren("wheel", (e) => { if (!o.ganz && !aktiv && !e.ctrlKey) return; e.preventDefault(); zoom(Math.exp(Math.max(-1, Math.min(1, e.deltaY / 100)) * 0.16)); }, false);
  hoeren("dblclick", (e) => {
    if (o.beiDoppel?.(e)) return;
    const s = stelleBei(e.clientX, e.clientY);
    if (!s || !markieren(s) || !markiert) return;
    soll.t.copy(markiert.ort);
    soll.d = Math.max(3, soll.d * 0.45);
    if (!o.beiKlick) markiert = null;
    grenzen();
    zeichne();
  });
  hoeren("keydown", (e) => {
    const t: Record<string, () => void> = { ArrowLeft: () => { soll.az -= 0.2; }, ArrowRight: () => { soll.az += 0.2; }, ArrowUp: () => { soll.el += 0.12; }, ArrowDown: () => { soll.el -= 0.12; }, "+": () => { soll.d *= 0.85; }, "-": () => { soll.d *= 1.18; } };
    if (!t[e.key] || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    drehtSich = false;
    t[e.key]();
    grenzen();
    zeichne();
  }, false);
  hoeren("webglcontextlost" as "error", (e) => { e.preventDefault(); if (!tot) o.beiAusfall?.(); }, false);
  hoeren("webglcontextrestored" as "error", () => { renderer.shadowMap.needsUpdate = true; offen = "scharf"; zeichne(); });

  const umziehen = (neu: HTMLElement, opt: BuehnenOptionen = {}) => {
    masse.disconnect();
    blickfeld.disconnect();
    ziel = neu; o = opt;
    finger.clear();
    fremd.clear();
    markiert = null;
    drehtSich = aktiv = false;
    breite = hoehe = 0;
    ziel.append(leinwand, marke);
    masse.observe(ziel);
    blickfeld.observe(ziel);
    groesse();
  };
  const blick = (b: Blick, sofort = false) => {
    const [x, y, z, laengs = 0] = BLICKE[b], w = winkel(x, y, z);
    soll.az = naechster(w.az);
    soll.el = w.el;
    soll.d = w.d;
    soll.t.copy(MITTE).setX(laengs);
    drehtSich = false;
    grenzen();
    if (sofort || ruhig()) springen();
    zeichne();
  };
  umziehen(platz, optionen);
  blick("schraeg", true);

  return {
    leinwand, umziehen, stelleBei, verdeckt, markieren, zoom, blick, aufBild,
    dreiecke() { const w = id && wagen.get(id); return w && id ? dreieckeVon(id, w.modell) : null; },
    async auto(neu) {
      const n = ++lauf;
      let w = wagen.get(neu);
      if (!w) {
        w = await wagenLaden(neu, renderer);
        if (tot) { w.modell.weg(); return; }
        wagen.set(neu, w);
        for (const [alt, a] of wagen) if (wagen.size > 3 && alt !== neu && alt !== id) { szene.remove(a.modell.gruppe); a.modell.weg(); a.maske.dispose(); wagen.delete(alt); }
      }
      if (n !== lauf) return; // inzwischen ein anderes Auto gewählt
      stellen.fuer = "";
      if (id !== neu) { for (const a of wagen.values()) szene.remove(a.modell.gruppe); id = neu; szene.add(w.modell.gruppe); markiert = null; renderer.shadowMap.needsUpdate = true; }
      farben = quelle && nummer ? nummerFarben(neu, quelle) : undefined;
      offen = "scharf";
      leinwand.setAttribute("aria-label", `3D-Ansicht: ${PLAENE[neu].name}. Mit den Pfeiltasten drehen, mit Plus und Minus zoomen.`);
      zeichne();
    },
    lack(b, mehr = {}) { quelle = b; extra = mehr; farben = b && id && nummer ? nummerFarben(id, b) : undefined; offen = "scharf"; zeichne(); },
    geaendert(schnell = false, bereiche) {
      if (bereiche && !offen && zeigt === scharf) { teile.push(...bereiche); zeichne(); return; }
      if (!schnell && quelle && id && nummer) farben = nummerFarben(id, quelle);
      window.clearTimeout(nachschaerfen);
      if (schnell) { if (offen !== "scharf") offen = "grob"; nachschaerfen = window.setTimeout(() => { offen = "scharf"; zeichne(); }, 220); } else offen = "scharf";
      zeichne();
    },
    nummer(t) { nummer = t.replace(/\D/g, "").slice(0, 3); farben = quelle && id && nummer ? nummerFarben(id, quelle) : undefined; offen = "scharf"; zeichne(); },
    drehen(an) { drehtSich = an && !ruhig(); zeichne(); },
    async foto(b, h, { grund, neutral } = {}) {
      const f = Object.assign(document.createElement("canvas"), { width: b, height: h }), c = f.getContext("2d")!;
      grund?.(c);
      const vorher = { nummer, az: ist.az, el: ist.el, d: ist.d, t: ist.t.clone() };
      if (neutral) { const [x, y, z] = BLICKE.schraeg; Object.assign(ist, winkel(x, y, z)); ist.t.copy(MITTE); if (nummer) { nummer = ""; offen = "scharf"; } }
      malen();
      renderer.setPixelRatio(1);
      renderer.setSize(b, h, false);
      ausschnitt(b, h);
      kameraSetzen();
      renderer.render(szene, kamera);
      c.drawImage(leinwand, 0, 0);
      if (neutral) { Object.assign(ist, { az: vorher.az, el: vorher.el, d: vorher.d }); ist.t.copy(vorher.t); if (vorher.nummer) { nummer = vorher.nummer; offen = "scharf"; malen(); } kameraSetzen(); }
      if (breite && hoehe) { ausschnitt(breite, hoehe, versatz); aufloesung(1); renderer.render(szene, kamera); }
      return new Promise((ok, fehler) => f.toBlob((x) => (x ? ok(x) : fehler(new Error("Bild ließ sich nicht erstellen"))), grund ? "image/jpeg" : "image/webp", grund ? 0.92 : 0.82));
    },
    weg() {
      if (tot) return;
      tot = true;
      cancelAnimationFrame(bestellt);
      window.clearTimeout(nachschaerfen);
      lauscher.abort();
      masse.disconnect();
      blickfeld.disconnect();
      for (const a of wagen.values()) { a.modell.weg(); a.maske.dispose(); }
      wagen.clear();
      scharf.t.dispose();
      grob?.t.dispose();
      for (const f of kleine) f.t.dispose();
      stellenBild.dispose();
      suchLack.dispose();
      suchRest.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      leinwand.remove();
      marke.remove();
    },
  };
}
