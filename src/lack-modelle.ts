// GSRA – 3D-Modelle der Autos im Lackierungs-Bereich (aus dem Livery-Studio der GSRA, hier als TypeScript).
// Formelautos entstehen ganz aus Formeln in dieser Datei, geschlossene Autos bekommen ihre Karosserie aus lack/1/auto/<id>.bin
// (src/lack-karosserie.ts); Räder, Fahrer, Flügel und Anbauteile baut auch dort dieser Code. Die Modelle sind nachgebaut und
// keine Originale aus einem Spiel. Jedes Auto ist rund 10 Einheiten lang, die Nase zeigt in Richtung −x.
//
// Am Ende werden alle Teile mit gleichem Material zu einem Netz verschmolzen: Aus rund 200 Einzelteilen werden etwa 20 –
// das hält auch langsame Rechner flüssig.
import * as THREE from "three";
import type { Karosserie, Netz } from "./lack-karosserie";

export type AutoId = "bmwm4gt3" | "fer296gt3" | "por992gt3" | "f4" | "ray";
export type Stelle = "nose" | "cockpit" | "side" | "rear";
/** Lackbild lesen und erst hier in lineare Farben umrechnen. Als sRGB-Textur bräuchte das Hochladen auf vielen Grafikkarten das Sechzehnfache (gemessen: 96 statt 6 ms) */
const LACKBILD = "#ifdef USE_MAP\ndiffuseColor*=sRGBTransferEOTF(texture2D(map,vMapUv));\n#endif";
export type Modell = {
  gruppe: THREE.Group;
  /** Lackierte Flächen (für „Wo sitzt das am Auto?“), Bildstellen im Attribut uv */
  lackNetze: THREE.Mesh[];
  stellen: Record<Stelle, THREE.Vector3>;
  /** Lackbild und Maske aufs Auto legen */
  bildSetzen: (bild: THREE.Texture, maske: THREE.Texture) => void;
  weg: () => void;
};

type P2 = [number, number];
type P3 = [number, number, number];
type Pkt = readonly number[];
/** Material oder eine Stelle im Lackbild, deren Farbe das Teil bekommt */
type Stoff = THREE.Material | P2;
type Felge = { rim: number; metal: THREE.Material; cal: THREE.Material; n: number; twin: boolean; sw: number; arc?: boolean; groove?: boolean };

const linear = (xs: number[], ys: number[]) => (x: number): number => {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * ((x - xs[i - 1]) / (xs[i] - xs[i - 1]));
  return ys[ys.length - 1];
};
const weich = (f: (x: number) => number, r = 30) => (x: number): number => { let s = 0; for (let i = -3; i <= 3; i++) s += f(x + (i * r) / 3); return s / 7; };
const S = 1 / 200, OX = 1050, PI = Math.PI;
const V = (x: number, y: number, z: number): P3 => [(x - OX) * S, y * S, z * S];
const L = (a: number, b: number, t: number) => a + (b - a) * t;
const beide = (f: (s: number) => void) => { f(1); f(-1); };
const reihe = (g: THREE.BufferGeometry, name: string, werte: ArrayLike<number>, je: number) => g.setAttribute(name, new THREE.BufferAttribute(werte instanceof Float32Array ? werte : new Float32Array(werte), je));

/** Fläche aus einem Raster: fn(i/nx, j/nt) → Ort und Bildstelle; mit „both“ gespiegelt für die andere Seite */
function raster(nx: number, nt: number, fn: (a: number, t: number) => { p: Pkt; u: Pkt }, both: boolean, A: number, innen = both): THREE.BufferGeometry[] {
  return (both ? [1, -1] : [1]).map((sd) => {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nt; j++) {
      const { p, u } = fn(i / nx, j / nt);
      pos.push(...V(p[0], p[1], p[2] * sd));
      uv.push(u[0] / 2048, 1 - (sd > 0 ? u[1] : 2 * A - u[1]) / 2048);
    }
    for (let i = 0; i < nx; i++) for (let j = 0; j < nt; j++) {
      const a = i * (nt + 1) + j, b = a + 1, c = a + nt + 1, d = c + 1;
      if (sd > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    reihe(g, "position", pos, 3);
    reihe(g, "uv", uv, 2);
    reihe(g, "aIn", new Float32Array(pos.length / 3).fill(innen ? 1 : 0), 1);
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}

/** Ovaler Querschnitt entlang einer Kurve; size(t) → [halbe Breite, halbe Höhe] */
function rohr(pts: Pkt[], size: (t: number) => P2, seg = 60, ring = 18): THREE.BufferGeometry {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...V(p[0], p[1], p[2]))), false, "centripetal"), pos: number[] = [], idx: number[] = [], uv: number[] = [];
  const up = new THREE.Vector3(0, 1, 0), sd = new THREE.Vector3(), n = new THREE.Vector3(), last = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, p = c.getPointAt(t), d = c.getTangentAt(t);
    sd.crossVectors(d, up);
    if (sd.lengthSq() < 1e-4) sd.copy(last);
    sd.normalize();
    if (sd.dot(last) < 0 && i) sd.negate();
    last.copy(sd);
    n.crossVectors(sd, d).normalize();
    const [w, h] = size(t);
    for (let j = 0; j <= ring; j++) {
      const a = (j / ring) * PI * 2, q = p.clone().addScaledVector(sd, Math.cos(a) * w * S).addScaledVector(n, Math.sin(a) * h * S);
      pos.push(q.x, q.y, q.z);
      uv.push(t, j / ring);
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < ring; j++) { const a = i * (ring + 1) + j, b = a + 1, e = a + ring + 1, f = e + 1; idx.push(a, b, e, b, f, e); }
  for (const [r, i0] of [[0, 0], [1, seg * (ring + 1)]]) { // Enden schließen
    const p = c.getPointAt(r), k = pos.length / 3;
    pos.push(p.x, p.y, p.z);
    uv.push(0, 0);
    for (let j = 0; j < ring; j++) if (r) idx.push(k, i0 + j, i0 + j + 1); else idx.push(k, i0 + j + 1, i0 + j);
  }
  const g = new THREE.BufferGeometry();
  reihe(g, "position", pos, 3);
  reihe(g, "uv", uv, 2);
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Teile mit gleichem Material zu einem Netz verschmelzen; felder = zusätzliche Werte je Punkt mit ihrer Länge */
function verschmelzen(teile: THREE.Mesh[], felder: [string, number][]): THREE.BufferGeometry {
  let punkte = 0, ecken = 0;
  for (const t of teile) { punkte += t.geometry.attributes.position.count; ecken += t.geometry.index?.count ?? t.geometry.attributes.position.count; }
  const pos = new Float32Array(punkte * 3), nor = new Float32Array(punkte * 3), idx = new Uint32Array(ecken), mehr = felder.map(([, je]) => new Float32Array(punkte * je));
  const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  let ab = 0, e = 0;
  for (const t of teile) {
    const g = t.geometry, P = g.attributes.position, N = g.attributes.normal, anzahl = P.count;
    nm.getNormalMatrix(t.matrixWorld);
    for (let i = 0; i < anzahl; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(t.matrixWorld).toArray(pos, (ab + i) * 3);
      v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize().toArray(nor, (ab + i) * 3);
    }
    felder.forEach(([name, je], f) => { const a = g.attributes[name] as THREE.BufferAttribute | undefined; if (a) mehr[f].set(a.array as Float32Array, ab * je); });
    if (g.index) for (let i = 0; i < g.index.count; i++) idx[e++] = g.index.getX(i) + ab;
    else for (let i = 0; i < anzahl; i++) idx[e++] = i + ab;
    ab += anzahl;
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  reihe(g, "position", pos, 3);
  reihe(g, "normal", nor, 3);
  felder.forEach(([name, je], f) => reihe(g, name, mehr[f], je));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

/** Auto bauen. Geschlossene Autos brauchen ihre Karosserie, Formelautos nicht */
export function autoBauen(id: AutoId, karosserie: Karosserie | null): Modell {
  const wurzel = new THREE.Group();
  const M = (color: number, roughness: number, metalness = 0, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide, ...o });
  const lack = new THREE.MeshPhysicalMaterial({ roughness: 0.42, metalness: 0, clearcoat: 0.65, clearcoatRoughness: 0.08, side: THREE.DoubleSide, alphaTest: 0.5, envMapIntensity: 0.62 });
  const carbon = M(0x101216, 0.42, 0.1), schwarz = M(0x050608, 0.9), gummi = M(0x0d0e10, 0.86), wand = M(0x141518, 0.72), scheibe = M(0x33363c, 0.42, 0.85), stahl = M(0xaab0ba, 0.34, 0.85), alu = M(0xc3c8d0, 0.3, 0.8);
  const gun = M(0x272a31, 0.36, 0.75), gelb = M(0xffcc00, 0.45), anzug = M(0x0b1a44, 0.8), handschuh = M(0x0055ff, 0.7), gurt = M(0x0055ff, 0.75), polster = M(0x16181d, 0.95), spiegel = M(0xdfe8f5, 0.06, 1), licht = M(0xd01010, 0.35, 0, { emissive: 0x7a0505 });
  let glas: THREE.MeshPhysicalMaterial | null = null;
  // Maske der Formelautos: Grün = Punkt behalten, Rot = lackiert. Behalten, aber nicht lackiert = Öffnung, wird dunkles Carbon.
  // Innenseiten bleiben auch dunkel, damit keine Schrift von der anderen Seite spiegelverkehrt durchscheint.
  lack.onBeforeCompile = (q) => {
    q.vertexShader = `attribute float aIn;varying float vIn;\n${q.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvIn=aIn;")}`;
    q.fragmentShader = `varying float vIn;\n${q.fragmentShader.replace("#include <map_fragment>", LACKBILD + "\n#ifdef USE_ALPHAMAP\nif(texture2D(alphaMap,vAlphaMapUv).r<.5)diffuseColor.rgb=vec3(.008,.009,.012);\n#endif\nif(!gl_FrontFacing&&vIn>.5)diffuseColor.rgb=vec3(.006,.008,.016);")}`;
  };

  let hinein: THREE.Object3D = wurzel;
  const add = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; hinein.add(o); return o; };
  const haut = (nx: number, nt: number, f: (a: number, t: number) => { p: Pkt; u: Pkt }, b: boolean, A: number, innen = b) => { for (const g of raster(nx, nt, f, b, A, innen)) add(g, lack); };
  const glatt = (nx: number, nt: number, f: (a: number, t: number) => Pkt, m: THREE.Material = carbon) => { for (const g of raster(nx, nt, (a, t) => ({ p: f(a, t), u: [0, 0] }), true, 0)) add(g, m); };
  /** Ganzes Teil in der Farbe einer Stelle im Lackbild */
  const faerben = (g: THREE.BufferGeometry, u: P2) => {
    const n = g.attributes.position.count, uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { uv[i * 2] = u[0] / 2048; uv[i * 2 + 1] = 1 - u[1] / 2048; }
    reihe(g, "uv", uv, 2);
    reihe(g, "aIn", new Float32Array(n), 1);
    reihe(g, "color", new Float32Array(n * 3).fill(1), 3);
    return g;
  };
  const teil = (g: THREE.BufferGeometry, m: Stoff) => (Array.isArray(m) ? add(faerben(g, m), lack) : add(g, m));
  const zug = (pts: Pkt[], size: P2 | ((t: number) => P2), m: Stoff, seg?: number, ring?: number) => teil(rohr(pts, typeof size === "function" ? size : () => size, seg, ring), m);
  const stab = (a: Pkt, b: Pkt, w: number, h: number, m: Stoff) => zug([a, b], [w, h], m, 1, 12);
  const setzen = <T extends THREE.Object3D>(o: T, x: number, h: number, z: number): T => { o.position.set(...V(x, h, z)); return o; };
  const kasten = (l: number, h: number, w: number, r: number, m: Stoff, seg = 4) => {
    const sh = new THREE.Shape(), a = l / 2 - r, b = h / 2 - r;
    sh.absarc(a, b, r, 0, PI / 2);
    sh.absarc(-a, b, r, PI / 2, PI);
    sh.absarc(-a, -b, r, PI, PI * 1.5);
    sh.absarc(a, -b, r, PI * 1.5, PI * 2);
    const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.1, w - r), bevelEnabled: true, bevelSize: r * 0.5, bevelThickness: r * 0.5, bevelSegments: seg, curveSegments: 8 });
    g.translate(0, 0, -(w - r) / 2);
    g.scale(S, S, S);
    return teil(g, m);
  };
  const platte = (pts: Pkt[], h: number, th: number, m: THREE.Material) => {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map((p) => new THREE.Vector2((p[0] - OX) * S, -p[1] * S))), { depth: th * S, bevelEnabled: true, bevelSize: 2 * S, bevelThickness: 2 * S, bevelSegments: 2 });
    g.rotateX(-PI / 2);
    const o = add(g, m);
    o.position.y = h * S;
    return o;
  };
  const schild = (pts: Pkt[], z: number, th: number, m: THREE.Material) => {
    const o = add(new THREE.ExtrudeGeometry(new THREE.Shape(pts.map((p) => new THREE.Vector2((p[0] - OX) * S, p[1] * S))), { depth: th * S, bevelEnabled: false }), m);
    o.position.z = (z - th / 2) * S;
    return o;
  };

  // ---------- Räder ----------
  const rad = (x: number, r: number, w: number, z: number, o: Felge) => beide((s) => {
    const g = new THREE.Group(), L2 = (q: Pkt) => new THREE.Vector2(q[0] * r * S, s * q[1] * w * S), rr = o.rim;
    const dazu = (geo: THREE.BufferGeometry, m: THREE.Material) => { const k = new THREE.Mesh(geo, m); k.castShadow = k.receiveShadow = true; g.add(k); return k; };
    const dreh = (pts: Pkt[], seg: number, m: THREE.Material) => dazu(new THREE.LatheGeometry(pts.map(L2), seg), m);
    // Reifen: flache Lauffläche, runde Schulter, gewölbte Flanke
    const half: P2[] = [[rr, 0.4], [rr + 0.03, 0.455], [0.72, 0.505], [0.82, 0.512], [0.9, 0.49], [0.955, 0.445], [0.985, 0.39], [1, 0.31]], tread: P2[] = [];
    if (o.groove) for (const k of [0.2, 0.065, -0.065, -0.2]) tread.push([1, k + 0.022], [0.968, k + 0.014], [0.968, k - 0.014], [1, k - 0.022]);
    dreh([...half, ...tread, ...half.map((q): P2 => [q[0], -q[1]]).reverse()], 96, gummi);
    dreh([[rr + 0.05, 0.468], [0.7, 0.5065], [0.72, 0.5085]], 96, wand);
    // Felgenbett, Horn und Bremse
    dreh([[rr, 0.4], [rr + 0.012, 0.43], [rr - 0.004, 0.442], [rr - 0.03, 0.43], [rr - 0.045, 0.36], [rr - 0.06, 0.1], [rr - 0.06, -0.42]], 96, o.metal);
    dreh([[0.05, -0.02], [rr - 0.12, -0.02], [rr - 0.12, -0.07], [0.05, -0.07]], 64, scheibe);
    const cal = dazu(new THREE.TorusGeometry(r * (rr - 0.17) * S, r * 0.075 * S, 10, 20, 0.9), o.cal);
    cal.rotation.x = PI / 2;
    cal.rotation.z = -0.4;
    cal.position.y = -s * w * 0.045 * S;
    dreh([[0, -0.1], [rr - 0.05, -0.1]], 48, schwarz);
    // Speichen: schlank, zur Nabe hin eingezogen
    for (let i = 0; i < o.n; i++) {
      const a = (i / o.n) * PI * 2, pt = (q: P2, d: number) => new THREE.Vector3(Math.cos(a + d) * q[0] * r * S, s * q[1] * w * S, Math.sin(a + d) * q[0] * r * S);
      for (const d of o.twin ? [-0.085, 0.085] : [0]) dazu(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([pt([0.12, 0.27], d * 0.3), pt([rr * 0.62, 0.33], d * 0.8), pt([rr - 0.035, 0.4], d * 1.5)]), 10, r * o.sw * S, 8), o.metal);
    }
    dreh([[0, 0.36], [0.05, 0.36], [0.07, 0.335], [0.15, 0.3], [0.17, 0.2], [0.17, 0.05]], 40, o.metal);
    dreh([[0, 0.425], [0.034, 0.425], [0.046, 0.4], [0.05, 0.33]], 6, gelb);
    if (o.arc) for (const k of [0, PI]) {
      const ring = dazu(new THREE.TorusGeometry(r * 0.8 * S, r * 0.013 * S, 6, 40, 1.15), gelb);
      ring.rotation.x = PI / 2;
      ring.rotation.z = k;
      ring.position.y = s * w * 0.508 * S;
    }
    g.rotation.x = PI / 2;
    g.position.set(...V(x, r, s * z));
    wurzel.add(g);
  });

  // ---------- Fahrer ----------
  const fahrer = (x: number, h: number) => {
    const helm = new THREE.MeshPhysicalMaterial({ color: 0xf6f8fc, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide }), g = new THREE.Group(), R = 45 * S;
    const m = (geo: THREE.BufferGeometry, mat: THREE.Material) => { const o = new THREE.Mesh(geo, mat); o.castShadow = true; g.add(o); return o; };
    m(new THREE.SphereGeometry(R, 48, 36), helm).scale.set(1.12, 1.02, 0.9);
    const kinn = m(new THREE.SphereGeometry(R * 0.66, 32, 24), helm);
    kinn.position.set(-R * 0.52, -R * 0.5, 0);
    kinn.scale.set(1, 0.72, 0.98);
    const visier = m(new THREE.SphereGeometry(R * 1.012, 48, 20, PI * 1.6, PI * 0.8, PI * 0.37, PI * 0.19), new THREE.MeshPhysicalMaterial({ color: 0x070a12, roughness: 0.08, clearcoat: 1, side: THREE.DoubleSide }));
    visier.scale.set(1.14, 1.02, 0.91);
    visier.rotation.y = PI;
    for (const [c, y, t] of [[0x0055ff, 0, 0.13], [0xffcc00, 0.2, 0.035], [0xffcc00, -0.2, 0.035]]) {
      const b = m(new THREE.CylinderGeometry(R * 1.012, R * 1.012, R * t, 48, 1, true, PI, PI), M(c, 0.35));
      b.rotation.x = PI / 2;
      b.position.z = R * y;
      b.scale.set(1.13, 1, 1.03);
    }
    g.position.set(...V(x, h, 0));
    hinein.add(g);
    setzen(add(new THREE.CylinderGeometry(26 * S, 34 * S, 40 * S, 24), anzug), x + 12, h - 52, 0);
    const rumpf = add(new THREE.SphereGeometry(1, 32, 20), anzug);
    rumpf.scale.set(48 * S, 34 * S, 86 * S);
    setzen(rumpf, x + 26, h - 82, 0);
    beide((s) => {
      zug([[x + 16, h - 78, s * 66], [x - 50, h - 98, s * 82], [x - 116, h - 92, s * 44]], (t) => [17 - 5 * t, 17 - 5 * t], anzug, 20, 12);
      setzen(add(new THREE.SphereGeometry(13 * S, 16, 12), handschuh), x - 122, h - 88, s * 38);
      zug([[x + 40, h - 52, s * 34], [x + 4, h - 50, s * 32], [x - 20, h - 80, s * 26]], [10, 2.5], gurt, 16, 10);
    });
    const lenkrad = kasten(52, 9, 3, 4, schwarz);
    lenkrad.rotation.y = PI / 2;
    setzen(lenkrad, x - 134, h - 84, 0);
    beide((s) => zug([[x - 134, h - 66, s * 36], [x - 136, h - 84, s * 42], [x - 134, h - 102, s * 34]], [6, 6], schwarz, 14, 10));
  };

  let stellen: Record<string, Pkt> = {};
  if (karosserie) {
    glas = geschlossen(karosserie);
  } else if (id === "f4") fiaF4();
  else rayFf();

  // ---------- geschlossenes Auto: ein durchgehender Körper in Millimetern, X ab der Nase, Mitte des Autos bei 0 ----------
  function geschlossen({ gt: G, haupt, scheibe: deckel }: Karosserie): THREE.MeshPhysicalMaterial {
    const k = 1 / 2.173, U = 434.6, hl = G.len / 2, Q = (X: number, h: number, z: number): P3 => [(X - hl) * k + OX, h * k, z * k];
    // Linke Hälfte aus der Datei, rechte gespiegelt; das Lackbild wird dabei nie gespiegelt
    const half = (d: Netz, s: number, bild: boolean) => {
      const c = d.c, P0 = new Float32Array(c * 3), N = new Float32Array(c * 3), I0 = new Uint32Array(d.i);
      for (let j = 0; j < c; j++) {
        P0[j * 3] = (d.p[j * 3] / 6 - hl) / U; P0[j * 3 + 1] = d.p[j * 3 + 1] / 6 / U; P0[j * 3 + 2] = (s * d.p[j * 3 + 2]) / 6 / U;
        N[j * 3] = d.n[j * 3] / 127; N[j * 3 + 1] = d.n[j * 3 + 1] / 127; N[j * 3 + 2] = (s * d.n[j * 3 + 2]) / 127;
      }
      if (s < 0) for (let j = 0; j < I0.length; j += 3) { const t = I0[j]; I0[j] = I0[j + 1]; I0[j + 1] = t; }
      const g = new THREE.BufferGeometry();
      reihe(g, "position", P0, 3);
      reihe(g, "normal", N, 3);
      g.setIndex(new THREE.BufferAttribute(I0, 1));
      if (!bild) return g;
      const uv = new Float32Array(c * 2), cl = new Float32Array(c * 3);
      for (let j = 0; j < c; j++) {
        let u = d.t[j * 2] / 16, v = d.t[j * 2 + 1] / 16;
        if (s < 0) { if (d.k[j] === 0) v = G.Q2 - v; else if (d.k[j] === 1) u = 2 * G.fx - u; else if (d.k[j] === 2) u = 2 * G.cx - u; }
        uv[j * 2] = (u + 0.5) / 2048;
        uv[j * 2 + 1] = 1 - (v + 0.5) / 2048;
        cl.fill(0.22 + 0.78 * Math.pow(d.a[j] / 255, 1.1), j * 3, j * 3 + 3); // Schatten in Ecken und Fugen
      }
      reihe(g, "uv", uv, 2);
      reihe(g, "color", cl, 3);
      return g;
    };
    Object.assign(lack, { vertexColors: true, alphaTest: 0, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.05, envMapIntensity: 0.42 });
    lack.specularIntensity = 0.4;
    lack.color.setScalar(1.16);
    // Maske: Rot = Glanz, Blau = durchsichtige Scheibe
    lack.onBeforeCompile = (q) => {
      q.fragmentShader = q.fragmentShader.replace("#include <map_fragment>", LACKBILD).replace("#include <alphamap_fragment>", "float gs_=1.;\n#ifdef USE_ALPHAMAP\nvec3 mk_=texture2D(alphaMap,vAlphaMapUv).rgb;gs_=mk_.r;if(mk_.b>.5)discard;\n#endif")
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(.85,roughness,gs_);")
        .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.clearcoat*=smoothstep(.45,1.,gs_);");
    };
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x0b1018, roughness: 0.02, transparent: true, opacity: 0.62, envMapIntensity: 0.6, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false, side: THREE.FrontSide });
    glass.onBeforeCompile = (q) => { q.fragmentShader = q.fragmentShader.replace("#include <alphamap_fragment>", "#ifdef USE_ALPHAMAP\nif(texture2D(alphaMap,vAlphaMapUv).b<.5)discard;\n#endif"); };
    const cover = new THREE.MeshPhysicalMaterial({ color: 0xdfe8f4, roughness: 0.02, transparent: true, opacity: 0.13, envMapIntensity: 1.5, clearcoat: 1, clearcoatRoughness: 0.01, depthWrite: false });
    const innen = M(0x14161b, 0.9), boden = M(0x0c0d10, 0.7), led = M(0xffffff, 0.3, 0, { emissive: 0xeaf2ff, emissiveIntensity: 1.1 }), rot = M(0xe0101a, 0.3, 0, { emissive: 0xb00810 }), topf = M(0x9aa3b2, 0.18, 0.95), buegel = M(0xb9c2d0, 0.4, 0.35);
    for (const s of [1, -1]) {
      add(half(haupt, s, true), lack);
      const w = add(half(haupt, s, true), glass);
      w.castShadow = false;
      w.renderOrder = 2;
      const c = add(half(deckel, s, false), cover);
      c.castShadow = false;
      c.renderOrder = 3;
    }
    const mir = (p: Pkt[], s: number): P3[] => p.map((q) => [q[0], q[1], q[2] * s]);
    const S3 = (pts: Pkt[], w: number | ((t: number) => P2), h: number, m: Stoff, seg = 40, ring = 14) => zug(pts.map((p) => Q(p[0], p[1], p[2])), typeof w === "function" ? w : [w * k, h * k], m, seg, ring);
    const band = (rows: [Pkt, Pkt][], m: THREE.Material) => {
      const p: number[] = [], ix: number[] = [];
      rows.forEach(([a, b], i) => { p.push((a[0] - hl) / U, a[1] / U, a[2] / U, (b[0] - hl) / U, b[1] / U, b[2] / U); if (i < rows.length - 1) { const e = i * 2; ix.push(e, e + 1, e + 2, e + 1, e + 3, e + 2); } });
      const g = new THREE.BufferGeometry();
      reihe(g, "position", p, 3);
      g.setIndex(ix);
      g.computeVertexNormals();
      return add(g, m);
    };
    // Scheinwerfer: tiefer Topf, einzelne Lichter, dunkle Dichtung
    beide((s) => {
      S3([...mir(G.rim, s), [G.rim[0][0], G.rim[0][1], s * G.rim[0][2]]], 5, 5, schwarz, G.rim.length * 2, 8);
      for (const [p, n, r] of G.pods) {
        const d = new THREE.Vector3(n[0] * 0.55 - 0.6, n[1] * 0.42, s * n[2] * 0.5).normalize(), g = new THREE.Group(), q = (geo: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(geo, m); g.add(o); return o; };
        const L3 = (a: Pkt[]) => new THREE.LatheGeometry(a.map((v) => new THREE.Vector2((v[0] * r) / U, (v[1] * r) / U)), 36);
        q(L3([[1.08, -0.9], [1.1, 0.18], [1.02, 0.24], [0.94, 0.16], [0.74, -0.35], [0.34, -0.62], [0, -0.66]]), topf);
        q(new THREE.SphereGeometry((r * 0.44) / U, 24, 16), led).position.y = (-r * 0.34) / U;
        q(L3([[1.1, 0.16], [1.17, 0.2], [1.17, -0.6]]), gun);
        g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
        g.position.set(...V(...Q(p[0], p[1], s * p[2])));
        wurzel.add(g);
      }
      for (const b of G.bars) S3(mir(b, s), 6.5, 6.5, led, 40, 10);
      for (const l of G.slat) S3(mir(l, s), 5, G.kidney ? 13 : 4, gun, 16, 8);
      for (const [X, z, a, b] of G.vane) if (z || s > 0) S3([[X, a, s * z], [X - 6, b, s * z]], 5, 16, gun, 2, 8);
      if (G.kidney) { const c = mir(G.kidney, s); S3([...c, c[0]], 10, 14, gun, 120, 12); }
    });
    // Räder
    const [f0] = G.wheels, felge: Felge = { ...[{ n: 10, twin: false, sw: 0.03 }, { n: 7, twin: false, sw: 0.044 }, { n: 7, twin: true, sw: 0.026 }][G.trim], rim: 0.7, metal: gun, cal: gelb, arc: true };
    for (const [X, halb, z, tr] of G.wheels) {
      rad(Q(X, 0, 0)[0], tr * k, G.tyre * k, (z - G.tyre / 2 - 4) * k, felge);
      beide((s) => { const d = add(new THREE.CircleGeometry(halb / U, 48), schwarz); d.rotation.y = s < 0 ? PI : 0; setzen(d, ...Q(X, G.axle, s * 575)); });
    }
    // Innenraum hinter getönten Scheiben
    {
      const [a, b, c] = G.cg;
      setzen(add(new THREE.BoxGeometry((c[0][0] - a[0][0] + 520) / U, 30 / U, 1480 / U), innen), ...Q((a[0][0] + c[0][0]) / 2, 470, 0));
      setzen(kasten(300 * k, 150 * k, 1360 * k, 60 * k, innen), ...Q(a[0][0] + 60, a[2][1] - 70, 0));
      setzen(add(new THREE.BoxGeometry(24 / U, 460 / U, 1180 / U), innen), ...Q(c[0][0] + 60, 700, 0));
      S3([b[3], b[2], b[1], [b[0][0], b[0][1], 0], ...mir([b[1], b[2], b[3]], -1)], 20, 20, buegel, 70, 10);
      beide((s) => {
        const A = mir(a, s), B = mir(b, s), C = mir(c, s);
        S3([B[1], [C[1][0], C[1][1] - 40, C[1][2] * 0.86]], 18, 18, buegel, 2, 10);
        S3([B[1], [B[1][0] + 20, 500, -B[2][2] * 0.7]], 16, 16, buegel, 2, 10);
        S3([[A[2][0] + 260, 500, A[2][2] * 0.92], [B[2][0], B[2][1] - 190, B[2][2] * 0.96]], 18, 18, buegel, 2, 10);
      });
      hinein = new THREE.Group();
      hinein.position.z = 350 / U;
      wurzel.add(hinein);
      fahrer(...(Q(G.driver[0], G.driver[1], 0).slice(0, 2) as P2));
      const X = G.driver[0], h = G.driver[1] - 1000, sitz = kasten(120 * k, 600 * k, 430 * k, 70 * k, innen);
      sitz.rotation.z = -0.24;
      setzen(sitz, ...Q(X + 190, 770 + h, 0));
      beide((s) => setzen(kasten(200 * k, 220 * k, 44 * k, 30 * k, innen), ...Q(X + 100, 985 + h, s * 212)));
      hinein = wurzel;
    }
    // Unterboden: Splitter, Schweller, Diffusor
    const flach = (pts: Pkt[], h: number, th: number, m: THREE.Material) => platte(pts.map((p) => [Q(p[0], 0, 0)[0], p[1] * k]), h * k, th * k, m), ring = (p: Pkt[]): Pkt[] => [...p.slice().reverse().map((q) => [q[0], -q[1]]), ...p];
    const ende = G.sill[G.sill.length - 1];
    flach(ring(G.split), 66, 13, boden);
    flach(ring([[G.sill[0][0], G.sill[0][1] - 60], ...G.sill.map((p) => [p[0], p[1] + 13]), [ende[0], ende[1] - 60]]), 76, 13, carbon);
    flach([[f0[0] - 300, -560], [G.len - 300, -560], [G.len - 300, 560], [f0[0] - 300, 560]], 92, 16, boden);
    beide((s) => schild([[f0[0] - 560, 70], [f0[0] - 390, 70], [f0[0] - 400, 168], [f0[0] - 520, 150]].map((p) => Q(p[0], p[1], 0)), s * 1024 * k, 7 * k, carbon));
    glatt(8, 8, (a, t) => Q(G.len - 560 + a * 566, 104 + a * a * 216, 700 * t), boden);
    beide((s) => { for (const z of [90, 270, 450, 640]) schild([[G.len - 470, 86], [G.len - 34, 86], [G.len - 18, 150], [G.len - 40, 300], [G.len - 150, 190]].map((q) => Q(q[0], q[1], 0)), s * z * k, 7 * k, carbon); });
    setzen(kasten(7, 20, 60, 4, rot), ...Q(G.len + 2, 262, 0));
    // Luftleitbleche folgen den Ecken der Front
    beide((s) => { for (const c of G.can) {
      band(c.map(([X, h, z, w]) => [[X, h, s * (z - 10)], [X + w * 0.18, h + w * 0.05, s * (z + w)]]), carbon);
      band(c.map(([X, h, z, w]) => [[X + w * 0.18, h + w * 0.05 - 1, s * (z + w)], [X + w * 0.18, h + w * 0.05 + 13, s * (z + w)]]), carbon);
    } });
    // Auspuff
    for (const [X, h, z] of G.exh) beide((s) => {
      const e = add(new THREE.CylinderGeometry(50 / U, 50 / U, 130 / U, 36, 1, true), stahl), q = add(new THREE.CircleGeometry(47 / U, 32), schwarz), r = add(new THREE.TorusGeometry(50 / U, 4 / U, 10, 40), stahl);
      e.rotation.z = PI / 2;
      q.rotation.y = r.rotation.y = PI / 2;
      setzen(e, ...Q(X - 40, h, s * z));
      setzen(q, ...Q(X - 10, h, s * z));
      setzen(r, ...Q(X + 25, h, s * z));
    });
    // Heckflügel: echtes Profil, Lack oben und unten
    {
      const w = G.wing, [ux, v0, vl, v1, uw] = w.uv, n = 22, m = 24, pos: number[] = [], uv: number[] = [], ix: number[] = [], prof: P2[] = [];
      for (let i = 0; i <= 2 * n; i++) {
        const up = i <= n, t = up ? 1 - i / n : (i - n) / n, q = t ** 1.6, th = 0.062 * (Math.sqrt(q) * 1.35 - 0.55 * q - 0.8 * q * q) * w.chord * 1.5, cam = -0.062 * w.chord * 4 * q * (1 - q) + q * q * 78 + q * 8;
        prof.push([w.X + q * w.chord, w.H + cam + (up ? th * 0.45 : -th)]);
      }
      const V0 = w.up ? [v0, vl, v1] : [v1, vl, v0], arc = [0]; // Schrift behält entlang der Wölbung ihre Form
      for (let i = 1; i < prof.length; i++) arc.push(arc[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
      prof.forEach(([X, h], i) => {
        const v = i <= n ? L(V0[0], V0[1], arc[i] / arc[n]) : L(V0[1], V0[2], (arc[i] - arc[n]) / (arc[2 * n] - arc[n]));
        for (let j = 0; j <= m; j++) {
          pos.push((X - hl) / U, h / U, ((j / m - 0.5) * w.span) / U);
          uv.push((ux + (w.up ? j / m : 1 - j / m) * uw) / 2048, 1 - v / 2048);
          if (i < 2 * n && j < m) { const a = i * (m + 1) + j, b = a + 1, c = a + m + 1, d = c + 1; ix.push(a, b, c, b, d, c); }
        }
      });
      const g = new THREE.BufferGeometry();
      reihe(g, "position", pos, 3);
      reihe(g, "uv", uv, 2);
      reihe(g, "color", new Float32Array(pos.length).fill(1), 3);
      g.setIndex(ix);
      g.computeVertexNormals();
      add(g, lack);
      // Endplatten: außen Lack, innen Carbon
      G.plates.forEach((P0, i) => {
        const s = i ? -1 : 1, sh = new THREE.Shape(P0.map((p) => new THREE.Vector2((p[0] - hl) / U, p[1] / U))), z = s * (w.span / 2 + 5);
        add(new THREE.ExtrudeGeometry(sh, { depth: 9 / U, bevelEnabled: false }), carbon).position.z = (z - (s > 0 ? 9 : 0)) / U;
        const q = new THREE.ShapeGeometry(sh), c = q.attributes.position, t: number[] = [];
        // gerade Umrechnung von der Stelle am Auto zur Stelle im Bild
        const a = P0[0], d = P0.reduce((x, p) => (Math.abs(p[0] - a[0]) > Math.abs(x[0] - a[0]) ? p : x), a), e = P0.reduce((x, p) => (Math.abs(p[1] - a[1]) > Math.abs(x[1] - a[1]) ? p : x), a), kx = (d[2] - a[2]) / (d[0] - a[0]), ky = (e[3] - a[3]) / (e[1] - a[1]);
        for (let j = 0; j < c.count; j++) t.push((a[2] + (c.getX(j) * U + hl - a[0]) * kx) / 2048, 1 - (a[3] + (c.getY(j) * U - a[1]) * ky) / 2048);
        reihe(q, "uv", t, 2);
        reihe(q, "color", new Float32Array(c.count * 3).fill(1), 3);
        if (s < 0) {
          const I0 = q.index!.array;
          for (let j = 0; j < I0.length; j += 3) { const y = I0[j]; I0[j] = I0[j + 1]; I0[j + 1] = y; }
          for (let j = 0; j < c.count; j++) (q.attributes.normal as THREE.BufferAttribute).setZ(j, -1);
        }
        add(q, lack).position.z = (z + s * 0.8) / U;
      });
      // Schwanenhälse halten den Flügel von oben
      const [NX, NH] = w.neck, zn = G.mount ?? 330, P1 = [[0, 0], [0.1, 0.55], [0.32, 0.98], [0.62, 1.12], [1, 1.02]].map(([a, b]) => new THREE.Vector2((NX + a * (w.X + 170 - NX) - hl) / U, (NH - 30 + b * (w.H + 52 - NH)) / U));
      beide((s) => {
        const cu = new THREE.SplineCurve(P1).getPoints(30), n1 = cu.map((p, i) => { const a = cu[Math.max(0, i - 1)], b = cu[Math.min(30, i + 1)], d = b.clone().sub(a).normalize(), t = L(74, 34, Math.min(1, i / 22)) / U; return [new THREE.Vector2(p.x - d.y * t, p.y + d.x * t), new THREE.Vector2(p.x + d.y * t, p.y - d.x * t)]; });
        add(new THREE.ExtrudeGeometry(new THREE.Shape([...n1.map((a) => a[0]), ...n1.map((a) => a[1]).reverse()]), { depth: 11 / U, bevelEnabled: true, bevelSize: 2 / U, bevelThickness: 2 / U, bevelSegments: 2 }), carbon).position.z = (s * zn - 5) / U;
      });
    }
    // Spiegel an zwei Streben, Wischer, Antennen
    beide((s) => {
      const [X, h, z] = G.mirror, b = kasten(128 * k, 88 * k, 186 * k, 40 * k, G.dye);
      b.rotation.y = s * 0.12;
      setzen(b, ...Q(X, h, s * z));
      const m = add(new THREE.PlaneGeometry(148 / U, 60 / U), spiegel);
      m.rotation.y = PI / 2;
      setzen(m, ...Q(X + 75, h, s * z));
      S3([[X + 10, h - 44, s * (z - 60)], [X + 16, h - 78, s * (z - 110)], [X + 34, h - 104, s * (z - 165)]], 24, 8, carbon, 16, 12);
    });
    S3(G.wip, 7, 6, schwarz, 24, 8);
    const [X, h] = G.cg[1][0];
    S3([[X + 60, h + 44, 0], [X + 66, h + 330, 0]], 3, 3, schwarz, 6, 8);
    setzen(kasten(120 * k, 52 * k, 16 * k, 7 * k, schwarz), ...Q(X + 260, h + 48, 0));
    stellen = Object.fromEntries(Object.entries(G.spots).map(([n, p]) => [n, Q(p[0], p[1], p[2])]));
    return glass;
  }

  // ---------- FIA F4 ----------
  function fiaF4(): void {
    const A = 1128.6, G = 1660, hwT = linear([10, 75, 175, 318, 530, 678, 790, 917, 1018, 1140], [40, 54, 62, 77, 89, 97, 104, 132, 155, 180]);
    const yt = weich(linear([10, 64, 200, 300, 400, 500, 600, 800, 1200], [1562, 1550, 1500, 1462, 1424, 1386, 1369, 1364, 1364]), 40), sb = weich(linear([10, 64, 200, 300, 400, 500, 800, 900, 1000, 1400], [1596, 1596, 1596, 1584, 1576, 1573, 1573, 1590, 1611, 1612]), 30);
    // Nase und Wanne
    haut(110, 16, (a, t) => { const x = L(10, 1140, a), w = hwT(x); return { p: [x, G - yt(x) + Math.cos((t * PI) / 2) * w * 0.1, w * t], u: [x, A + w * t] }; }, true, A);
    haut(130, 14, (a, t) => { const x = L(12, 1400, a), y0 = yt(x), y1 = sb(x), w = x < 1140 ? hwT(x) : L(180, 176, (x - 1140) / 260), y = L(y0, y1, t); return { p: [x, G - y, w * (1 - 0.22 * Math.pow(t, 3)) + Math.sin(t * PI) * 5 * Math.min(1, (x - 12) / 70)], u: x < 68 ? [68, L(yt(68) + 9, sb(68) - 9, t)] : [x, y] }; }, true, A);
    // hochgezogene Cockpit-Flanke
    const flanke = linear([1128, 1200, 1330, 1400], [1352, 1312, 1290, 1290]);
    haut(20, 6, (a, t) => { const x = L(1128, 1400, a), y = L(flanke(x), 1364, t); return { p: [x, G - y, 178 - (1 - t) * 22], u: [x, y] }; }, true, A);
    // Motorabdeckung
    const gap = linear([1530, 1600, 1700, 1800, 1880, 1965], [0, 19, 56, 93, 119, 140]), mid = linear([1400, 1530, 1600, 1700, 1800, 1880, 1950], [1320, 1320, 1325, 1328, 1336, 1345, 1351]), inn = linear([1330, 1440, 1500, 1600, 1700, 1800, 1880, 1950, 1965], [0, 0, 10, 21, 28, 34, 39, 94, 100]), wB = linear([1328, 1450, 1965], [176, 170, 84]);
    const profil = (x: number): P3[] => {
      const s0 = A + inn(x) + gap(x), s1 = 1467, n = 60, pts: P3[] = [], W = wB(x), len = s1 - s0;
      let y = 0, h = 0;
      for (let i = 0; i <= n; i++) {
        const s = (len * i) / n, ds = len / n;
        pts.push([s0 + s, y, h]);
        const th = y >= W ? 1.5 : Math.min(1, s / 78) * 1.17;
        y += Math.cos(th) * ds;
        h -= Math.sin(th) * ds;
      }
      const k = G - s1 - pts[n][2];
      for (const q of pts) q[2] += k;
      return pts;
    };
    const at = (pts: P3[], s: number): P2 => { const s0 = pts[0][0], s1 = pts[60][0], f = Math.max(0, Math.min(59.999, ((s - s0) / (s1 - s0)) * 60)), i = Math.floor(f); return [L(pts[i][1], pts[i + 1][1], f - i), L(pts[i][2], pts[i + 1][2], f - i)]; };
    haut(80, 24, (a, t) => { const x = L(1328, 1965, a), y = L(A + inn(x), mid(x) - gap(x) / 2, t), q = at(profil(x), y + gap(x)); return { p: [x, q[1], q[0]], u: [x, y] }; }, true, A);
    haut(80, 14, (a, t) => { const x = L(1328, 1965, a), y = L(mid(x) + gap(x) / 2, 1467, t), q = at(profil(x), y); return { p: [x, q[1], q[0]], u: [x, y] }; }, true, A);
    { // geschlossene Nasenspitze in Lackfarbe
      const x0 = 11, w = hwT(x0), h1 = G - yt(x0), h0 = G - sb(x0), hm = (h1 + h0) / 2;
      haut(10, 24, (a, t) => { const e = (a * PI) / 2, k = Math.cos(e), v = t < 0.45 ? [w * (t / 0.45), h1 + Math.cos(((t / 0.45) * PI) / 2) * w * 0.1] : t < 0.7 ? [L(w, w * 0.78, (t - 0.45) / 0.25), L(h1, h0, (t - 0.45) / 0.25)] : [w * 0.78 * (1 - (t - 0.7) / 0.3), h0]; return { p: [x0 - 17 * Math.sin(e), hm + (v[1] - hm) * k, v[0] * L(0.35, 1, k)], u: [30, A + w * 0.6 * Math.min(1, t * 2)] }; }, true, A, false);
    }
    // Unterseite
    glatt(60, 4, (a, t) => { const x = L(12, 1400, a), w = x < 1140 ? hwT(x) : L(180, 176, (x - 1140) / 260); return [x, G - sb(x) - t * (1 - t) * 8, w * 0.78 * t]; });
    // Seitenkästen
    const ti = linear([140, 200, 300, 400, 500, 700, 850, 906], [1672, 1666, 1665, 1664, 1662, 1648, 1630, 1636]), pg = linear([400, 500, 700, 850, 906], [0, 33, 116, 179, 199]), pm = linear([90, 160, 200, 300, 500, 700, 850, 906], [1790, 1800, 1810, 1818, 1815, 1804, 1796, 1795]), wi = linear([1010, 1400, 1830], [165, 165, 92]);
    const yo = (x: number) => wi(x + 922) + (pm(x) - pg(x) / 2 - ti(x)) * 0.98, zt = (x: number) => G - (pm(x) + pg(x) / 2 - 416);
    haut(60, 10, (a, t) => { const x = L(140, 906, a), y = L(ti(x), pm(x) - pg(x) / 2, t); return { p: [x + 922, zt(x) + Math.cos((t * PI) / 2) * 26, L(wi(x + 922), yo(x), t)], u: [x, y] }; }, true, A);
    haut(60, 12, (a, t) => { const x = L(90, 906, a), y = L(pm(x) + pg(x) / 2, 2026, t); return { p: [x + 922, G - (y - 416), yo(Math.max(x, 150)) + Math.sin(t * PI) * 7 - t * t * 26], u: [x, y] }; }, true, A);
    beide((s) => {
      const z0 = s * 158, z1 = s * 286;
      setzen(add(new THREE.BoxGeometry(6 * S, 205 * S, 128 * S), schwarz), 1168, 152, (z0 + z1) / 2);
      setzen(add(new THREE.BoxGeometry(150 * S, 4 * S, 128 * S), schwarz), 1100, 50, (z0 + z1) / 2);
      for (let i = 0; i < 5; i++) setzen(add(new THREE.BoxGeometry(3 * S, 196 * S, 2 * S), gun), 1162, 152, L(z0, z1, (i + 0.6) / 5.2));
    });
    // Unterboden mit Stufe, Kante und Diffusor
    platte([[860, -60], [930, -150], [985, -268], [1040, -304], [1530, -304], [1590, -246], [1640, -206], [1900, -196], [1900, 196], [1640, 206], [1590, 246], [1530, 304], [1040, 304], [985, 268], [930, 150], [860, 60]], 26, 7, carbon);
    platte([[900, -62], [1500, -70], [1500, 70], [900, 62]], 17, 7, M(0x241b12, 0.85));
    beide((s) => { zug([[1050, 40, s * 303], [1300, 44, s * 305], [1528, 42, s * 303]], [3, 8], carbon, 20, 10); for (const z of [70, 130, 192]) schild([[1850, 28], [2010, 28], [2030, 96], [1880, 60]], s * z, 4, carbon); });
    glatt(8, 8, (a, t) => [L(1880, 2028, a), 30 + a * a * 68, 196 * t]);
    // Frontflügel: Hauptblatt und zwei Klappen mit echter Dicke
    const blatt = (a0: number, a1: number, x0: number, x1: number, h0: number, h1: number, z0: number) => {
      const hh = (a: number, z: number) => L(h0, h1, a * a) + Math.pow(Math.abs(z) / 392, 3) * 10 * a, xx = (a: number, z: number) => L(x0, x1, a) + Math.pow(Math.abs(z) / 392, 2) * 20;
      for (const [zA, zB] of z0 ? [[-388, -z0], [z0, 388]] : [[-388, 388]]) {
        haut(10, 40, (a, t) => { const z = L(zA, zB, t); return { p: [xx(a, z), hh(a, z), z], u: [L(1400, 2020, (z + 392) / 784), L(655, 524, L(a0, a1, a))] }; }, false, A);
        for (const g of raster(10, 40, (a, t) => { const z = L(zA, zB, t); return { p: [xx(a, z) - (a < 0.05 ? 2 : 0), hh(a, z) - Math.pow(Math.sin(PI * Math.pow(a, 0.55)), 0.8) * 8 - 0.4, z], u: [0, 0] }; }, false, 0)) add(g, carbon);
      }
    };
    blatt(0, 0.66, 20, 126, 52, 68, 0);
    blatt(0.66, 0.85, 120, 160, 74, 94, 62);
    blatt(0.85, 1, 154, 190, 100, 124, 62);
    beide((s) => { for (const x of [62, 98]) schild([[x + 18, 56], [x + 62, 58], [x + 78, 86], [x + 40, 88]], s * 24, 4, carbon); });
    // Endplatten mit Carbon-Rücken und Fuß
    const endplatte = (u0: number, v0: number, u1: number, v1: number, x0: number, x1: number, h0: number, h1: number, z: number) => haut(1, 1, (a, t) => ({ p: [L(x0, x1, a), L(h1, h0, t), z], u: [L(u0, u1, a), L(v0, v1, t)] }), false, A);
    endplatte(1211, 421, 1412, 519, 24, 226, 42, 140, 394);
    endplatte(2024, 421, 1823, 519, 24, 226, 42, 140, -394);
    beide((s) => {
      schild([[25, 43], [225, 43], [225, 139], [34, 139], [25, 130]], s * 391, 4, carbon);
      zug([[26, 44, s * 396], [120, 42, s * 409], [224, 44, s * 400]], (t) => [10 * Math.sin(PI * Math.min(0.93, t + 0.07)) + 2, 2.5], carbon, 24, 10);
      zug([[120, 120, s * 396], [180, 136, s * 403], [228, 142, s * 398]], [6, 2], carbon, 14, 10);
    });
    // Heckflügel
    const heck = (x0: number, x1: number, h: number, k: number, b: number, u0: number, v0: number, u1: number, v1: number) => {
      const f = (a: number) => h + a * a * k - Math.sin(a * PI) * b;
      haut(12, 30, (a, t) => ({ p: [L(x0, x1, a), f(a), L(-227, 227, t)], u: [L(u0, u1, t), L(v0, v1, a)] }), false, A);
      for (const g of raster(12, 30, (a, t) => ({ p: [L(x0, x1, a), f(a) - Math.pow(Math.sin(PI * Math.pow(a, 0.5)), 0.85) * (x1 - x0) * 0.1 - 0.4, L(-227, 227, t)], u: [0, 0] }), false, 0)) add(g, carbon);
      zug([[x0 + 1, f(0) - 1, -226], [x0 + 1, f(0) - 1, 226]], [2.6, 2.6], carbon, 1, 10);
    };
    heck(1902, 2040, 414, 40, 8, 1008, 1741, 1420, 1624);
    heck(2032, 2114, 462, 48, 4, 1006, 1951, 1419, 1868);
    endplatte(1038, 18, 1290, 297, 1868, 2110, 262, 532, 233);
    endplatte(2033, 18, 1781, 297, 1868, 2110, 262, 532, -233);
    beide((s) => {
      schild([[1970, 531], [2109, 531], [2109, 446], [2033, 264], [1924, 264], [1870, 347]], s * 230, 4, carbon);
      schild([[1846, 150], [1905, 150], [1985, 300], [1990, 408], [1930, 406], [1925, 320]], s * 26, 6, carbon);
    });
    // Getriebe, Crashbox, Auspuff und Regenlicht
    zug([[1780, 150, 0], [1880, 146, 0], [2000, 136, 0], [2072, 132, 0]], (t) => [L(74, 30, t), L(70, 26, t)], carbon, 24, 24);
    setzen(kasten(7, 40, 26, 3, licht), 2076, 133, 0);
    zug([[1830, 214, 52], [1905, 218, 60], [1950, 226, 62]], [14, 14], stahl, 20, 16);
    zug([[1948, 226, 62], [1953, 226.6, 62]], [10.5, 10.5], schwarz, 1, 16);
    { // Lufthutze und Überrollbügel: lackierte Front mit echtem Einlass
      const x0 = 1350, pr = profil(x0), n = pr.length, top = pr[0][2], lo = G - 1467, mitte = L(lo, top, 0.6), o = pr.map((q): P2 => [q[1] * 0.985, mitte + (q[2] - 2 - mitte)]);
      haut(4, 60, (a, t) => { const q = o[Math.min(n - 1, Math.round(t * (n - 1)))], k = 1 - a; return { p: [x0 + Math.sin((a * PI) / 2) * 16 - (14 * (q[1] - lo)) / (top - lo), L(mitte, q[1], k), q[0] * k], u: [L(1448, 1428, a), A + L(4, 100, t)] }; }, true, A, false);
      const iy = top - 38, loch = add(new THREE.CircleGeometry(1, 40), schwarz);
      loch.scale.set(37 * S, 25 * S, 1);
      loch.rotation.y = -PI / 2;
      setzen(loch, x0 - 19, iy, 0);
      zug(Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * PI * 2; return [x0 - 20 - 4 * Math.sin(a), iy + Math.sin(a) * 25, Math.cos(a) * 37]; }), [3.5, 3.5], carbon, 60, 10);
      setzen(kasten(34, 12, 22, 4, schwarz), x0 + 34, top + 8, 0);
    }
    // Halo: schlanker Ring in Lackfarbe, Mittelstrebe
    const HC: P2 = [553, 921];
    zug([[1348, 392, 146], [1290, 408, 158], [1190, 412, 160], [1085, 402, 142], [1005, 388, 98], [972, 380, 46], [963, 377, 0], [972, 380, -46], [1005, 388, -98], [1085, 402, -142], [1190, 412, -160], [1290, 408, -158], [1348, 392, -146]], (t) => { const e = Math.abs(t - 0.5) * 2; return [L(15, 13, e), L(11, 14, e)]; }, HC, 110, 20);
    zug([[968, 376, 0], [940, 348, 0], [905, 308, 0], [876, 276, 0]], (t) => [L(7, 9, t), L(11, 22, t)], HC, 26, 18);
    beide((s) => zug([[1348, 392, s * 146], [1378, 362, s * 142], [1396, 330, s * 140]], [13, 13], HC, 16, 16));
    // Cockpit
    glatt(24, 8, (a, t) => [L(945, 1330, a), L(268, 214, Math.sin((Math.min(1, a * 1.6) * PI) / 2)) - t * 10, L(0, 150, t)], schwarz);
    const rand = [[1138, 126], [1060, 119], [1000, 105], [950, 80], [926, 46], [915, 0]];
    zug([...rand.map((q) => [q[0], 302, q[1]]), ...rand.slice(0, -1).reverse().map((q) => [q[0], 302, -q[1]])], [4.5, 5.5], polster, 90, 12);
    zug([[1120, 300, 116], [1190, 322, 108], [1262, 344, 86], [1300, 352, 40], [1306, 354, 0], [1300, 352, -40], [1262, 344, -86], [1190, 322, -108], [1120, 300, -116]], (t) => [10, L(8, 22, 1 - Math.abs(t - 0.5) * 2)], polster, 70, 14);
    fahrer(1182, 352);
    // Spiegel an zwei Streben
    beide((s) => {
      setzen(kasten(38, 34, 72, 11, HC), 925, 352, s * 268);
      const m = add(new THREE.PlaneGeometry(58 * S, 25 * S), spiegel);
      m.rotation.y = PI / 2;
      setzen(m, 945.5, 352, s * 268);
      zug([[930, 300, s * 132], [928, 330, s * 190], [926, 344, s * 236]], [8, 3], carbon, 18, 10);
      zug([[985, 296, s * 150], [958, 322, s * 200], [936, 336, s * 240]], [7, 2.5], carbon, 18, 10);
    });
    // Radaufhängung
    beide((s) => {
      const fx = 447, rx = 1710, lenker = (paare: [P3, P3][], h: number) => { for (const [a, b] of paare) stab([a[0], a[1], s * a[2]], [b[0], b[1], s * b[2]], 11, h, carbon); };
      lenker([[[fx - 4, 186, 300], [392, 206, 98]], [[fx + 4, 186, 300], [575, 216, 112]], [[fx - 4, 84, 304], [398, 112, 76]], [[fx + 4, 84, 304], [610, 106, 100]]], 3.6);
      stab([fx - 26, 150, s * 300], [404, 168, s * 92], 8, 3, carbon);
      stab([fx + 2, 96, s * 286], [486, 226, s * 98], 7, 5, carbon);
      setzen(kasten(48, 120, 16, 8, gun), fx, 134, s * 298);
      zug([[fx - 52, 150, s * 296], [fx - 66, 146, s * 262]], [14, 26], carbon, 6, 16);
      lenker([[[rx - 6, 196, 292], [1618, 222, 84]], [[rx + 8, 196, 292], [1800, 212, 66]], [[rx - 6, 86, 296], [1590, 92, 82]], [[rx + 8, 86, 296], [1822, 108, 62]]], 3.8);
      stab([rx + 30, 150, s * 292], [1836, 150, s * 64], 7, 3, carbon);
      stab([rx, 104, s * 280], [1688, 232, s * 80], 7, 5, carbon);
      stab([rx, 133, s * 292], [1760, 140, s * 60], 8, 8, stahl);
      setzen(kasten(52, 126, 18, 8, gun), rx, 140, s * 290);
    });
    const o: Felge = { rim: 0.61, metal: gun, cal: gelb, n: 7, twin: true, sw: 0.024, arc: true };
    rad(447, 129, 96, 345, o);
    rad(1710, 133, 126, 336, o);
    stellen = { nose: [230, 110, 0], cockpit: [1130, 330, 0], side: [1330, 190, 250], rear: [1960, 330, 0] };
  }

  // ---------- Ray FF1600 ----------
  function rayFf(): void {
    const A = 1025.8, G = 1665, hw = linear([24, 70, 150, 300, 450, 530, 700, 860, 889], [15, 36, 67, 111, 132, 141, 146, 150, 150]);
    const yt = weich(linear([24, 60, 300, 450, 530, 700, 850, 900, 1000, 1200, 1300, 1400, 1700, 1880, 2048], [1604, 1592, 1510, 1459, 1428, 1380, 1340, 1290, 1285, 1278, 1230, 1203, 1256, 1300, 1345]), 34), sb = weich(linear([24, 880, 900, 1660, 1700, 2048], [1630, 1630, 1521, 1521, 1470, 1440]), 12);
    const wt = weich(linear([24, 70, 150, 300, 450, 530, 700, 860, 1000, 1200, 1300, 1400, 1700, 1910, 2048], [15, 36, 67, 111, 132, 141, 146, 150, 128, 96, 95, 98, 96, 74, 52]), 30), wb = linear([24, 150, 450, 860, 1400, 1700, 2048], [15, 62, 125, 150, 150, 130, 70]);
    haut(90, 14, (a, t) => { const x = L(24, 945, a), w = hw(x); return { p: [x, G - yt(x) + Math.cos((t * PI) / 2) * w * 0.2, wt(x) * t], u: [x, A + w * t] }; }, true, A);
    haut(150, 18, (a, t) => { const x = L(27, 2046, a), y = L(yt(x), sb(x), t); return { p: [x, G - y, L(wt(x), wb(x), Math.pow(t, 0.8)) + Math.sin(t * PI) * 6 * Math.min(1, (x - 27) / 80)], u: x < 76 ? [76, L(yt(76) + 8, sb(76) - 8, t)] : [x, y] }; }, true, A);
    const inn = linear([880, 1450, 1500, 1700, 1880, 1910], [0, 0, 9, 76, 124, 132]), ot = linear([880, 1000, 1200, 1300, 1400, 1500, 1700, 1910], [25, 55, 83, 93, 97, 101, 122, 150]);
    haut(90, 12, (a, t) => { const x = L(889, 1893, a); return { p: [x, G - yt(x) + Math.cos((t * PI) / 2) * 26, Math.min(wt(x), x < 1150 ? ot(x) * 1.05 : 999) * t], u: [x, A + L(inn(x), ot(x), t)] }; }, true, A);
    const ti = linear([895, 1000, 1300, 1400, 1700, 1790], [1541, 1543, 1570, 1573, 1594, 1600]), ue = linear([900, 1400, 1500, 1700, 1790], [1714, 1716, 1712, 1660, 1630]), ls = linear([900, 1400, 1700, 1790], [1717, 1718, 1752, 1752]);
    const yo = (x: number) => wb(x - 25) + (ue(x) - ti(x)) * 0.9;
    haut(60, 10, (a, t) => { const x = L(888, 1790, a); return { p: [x - 25, G - (ls(x) - 222) + Math.cos((t * PI) / 2) * 30, L(wb(x - 25) - 6, yo(x), t)], u: [x, L(ti(x), ue(x), t)] }; }, true, A);
    haut(60, 10, (a, t) => { const x = L(888, 1790, a), y = L(ls(x), 1851, t); return { p: [x - 25, G - (y - 222), yo(x) + Math.sin(t * PI) * 6 - t * t * 14], u: [x, y] }; }, true, A);
    { // geschlossene Nasenspitze
      const x0 = 26, w = hw(x0), h1 = G - yt(x0), h0 = G - sb(x0), hm = (h1 + h0) / 2;
      haut(10, 24, (a, t) => { const e = (a * PI) / 2, k = Math.cos(e), v = t < 0.45 ? [w * (t / 0.45), h1 + Math.cos(((t / 0.45) * PI) / 2) * w * 0.2] : t < 0.7 ? [w, L(h1, h0, (t - 0.45) / 0.25)] : [w * (1 - (t - 0.7) / 0.3), h0]; return { p: [x0 - 14 * Math.sin(e), hm + (v[1] - hm) * k, v[0] * L(0.3, 1, k)], u: [60, A + w * 0.6 * Math.min(1, t * 2)] }; }, true, A, false);
    }
    glatt(70, 4, (a, t) => { const x = L(40, 2040, a); return [x, G - sb(x), wb(x) * t]; });
    // Die Abdeckung schließt sich über dem Getriebe, in der Farbe des Rückens
    haut(14, 12, (a, t) => { const x = L(1888, 2046, a); return { p: [x, G - yt(x) + Math.cos((t * PI) / 2) * L(26, 14, a), wt(x) * t], u: [1880, A + 110] }; }, true, A, false);
    glatt(1, 8, (a, t) => [2040, L(G - sb(2040), G - yt(2040), a), L(wb(2040) * 0.98, wt(2040) * 0.98, a) * t], schwarz);
    // Einlässe der Seitenkästen
    beide((s) => {
      setzen(add(new THREE.BoxGeometry(6 * S, 108 * S, 136 * S), schwarz), 935, 98, s * 216);
      setzen(add(new THREE.BoxGeometry(90 * S, 3 * S, 150 * S), schwarz), 900, 44, s * 222);
      for (let i = 0; i < 6; i++) setzen(add(new THREE.BoxGeometry(3 * S, 104 * S, 2 * S), alu), 930, 97, s * L(154, 280, (i + 0.5) / 6));
    });
    platte([[830, -60], [880, -292], [1700, -292], [1780, -190], [1960, -120], [1960, 120], [1780, 190], [1700, 292], [880, 292], [830, 60]], 22, 6, carbon);
    // Cockpit
    glatt(24, 8, (a, t) => [L(880, 1180, a), 296 - Math.sin(a * PI) * 34 - t * 10, L(0, 104, t)], schwarz);
    zug([[905, 372, 118], [1000, 384, 112], [1090, 392, 98], [1150, 398, 60], [1162, 400, 0], [1150, 398, -60], [1090, 392, -98], [1000, 384, -112], [905, 372, -118]], [7, 9], polster, 60, 12);
    setzen(kasten(16, 58, 84, 9, polster), 1074, 392, 0);
    fahrer(992, 418);
    // Überrollbügel mit Streben, lackiert wie der echte Rohrrahmen
    const HC: P2 = [322, 130];
    zug([[1108, 292, 84], [1108, 400, 78], [1109, 486, 58], [1110, 528, 30], [1110, 540, 0], [1110, 528, -30], [1109, 486, -58], [1108, 400, -78], [1108, 292, -84]], [9.5, 9.5], HC, 80, 16);
    beide((s) => stab([1112, 498, s * 46], [1262, 398, s * 62], 7, 7, HC));
    stab([1109, 470, 62], [1109, 470, -62], 5, 5, HC);
    // Windabweiser
    const sc = new THREE.MeshPhysicalMaterial({ color: 0xb9cdea, transparent: true, opacity: 0.3, roughness: 0.04, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });
    for (const g of raster(18, 20, (a, t) => ({ p: [L(800, 872, a) + t * t * 46, L(G - yt(800) + 24, G - yt(872) + 78, a) - t * t * L(6, 42, a), 112 * t], u: [0, 0] }), true, 0)) add(g, sc).castShadow = false;
    // Spiegel
    beide((s) => {
      setzen(kasten(40, 36, 62, 12, HC), 822, 404, s * 236);
      const m = add(new THREE.PlaneGeometry(50 * S, 26 * S), spiegel);
      m.rotation.y = PI / 2;
      setzen(m, 843.5, 404, s * 236);
      zug([[838, 336, s * 138], [830, 366, s * 176], [826, 388, s * 212]], [5, 5], stahl, 18, 10);
    });
    // Radaufhängung: Rohr-Querlenker und Druckstreben
    beide((s) => {
      const fx = 600, rx = 1850, lenker = (paare: [P3, P3][], d: number) => { for (const [a, b] of paare) stab([a[0], a[1], s * a[2]], [b[0], b[1], s * b[2]], d, d, stahl); };
      lenker([[[fx - 4, 182, 304], [496, 196, 126]], [[fx + 4, 182, 304], [706, 214, 136]], [[fx - 4, 72, 306], [486, 78, 116]], [[fx + 4, 72, 306], [724, 80, 136]]], 5.5);
      stab([fx - 28, 140, s * 304], [520, 150, s * 126], 4.5, 4.5, stahl);
      stab([fx, 84, s * 290], [606, 226, s * 132], 5.5, 5.5, stahl);
      setzen(kasten(44, 118, 14, 8, alu), fx, 126, s * 304);
      lenker([[[rx - 6, 196, 294], [1700, 262, 92]], [[rx + 8, 196, 294], [1930, 220, 62]], [[rx - 6, 80, 298], [1660, 84, 108]], [[rx + 8, 80, 298], [1956, 104, 50]]], 6);
      stab([rx, 92, s * 284], [1822, 270, s * 82], 6, 6, stahl);
      stab([rx, 132, s * 296], [1880, 140, s * 50], 8, 8, gun);
      setzen(kasten(48, 126, 16, 8, alu), rx, 138, s * 296);
    });
    // Getriebe, Auspuff, Regenlicht
    zug([[1840, 140, 0], [1930, 138, 0], [2010, 134, 0], [2062, 132, 0]], (t) => [L(54, 34, t), L(58, 38, t)], alu, 20, 20);
    setzen(kasten(7, 34, 30, 3, licht), 2067, 150, 0);
    zug([[1560, 120, -172], [1700, 150, -178], [1860, 182, -120], [1990, 190, -104], [2060, 190, -104]], [12, 12], stahl, 50, 16);
    zug([[2058, 190, -104], [2063, 190, -104]], [9, 9], schwarz, 1, 14);
    const o: Felge = { rim: 0.6, metal: alu, cal: gun, n: 6, twin: false, sw: 0.045, groove: true };
    rad(600, 124, 80, 350, o);
    rad(1850, 132, 106, 346, o);
    stellen = { nose: [230, 120, 0], cockpit: [1000, 390, 0], side: [1300, 150, 240], rear: [1880, 280, 0] };
  }

  // ---------- Verschmelzen: ein Netz je Material (und Schattenwurf) ----------
  wurzel.updateMatrixWorld(true);
  const gruppen = new Map<string, THREE.Mesh[]>();
  wurzel.traverse((o) => { if (o instanceof THREE.Mesh) { const s = `${(o.material as THREE.Material).uuid} ${o.castShadow}`, l = gruppen.get(s); if (l) l.push(o); else gruppen.set(s, [o]); } });
  const gruppe = new THREE.Group(), lackNetze: THREE.Mesh[] = [];
  for (const teile of gruppen.values()) {
    const m = teile[0].material as THREE.Material, mitBild = m === lack || m === glas;
    const netz = new THREE.Mesh(verschmelzen(teile, mitBild ? [["uv", 2], ...(karosserie ? [["color", 3]] : [["aIn", 1]]) as [string, number][]] : []), m);
    netz.castShadow = teile[0].castShadow;
    netz.receiveShadow = teile[0].receiveShadow;
    netz.renderOrder = teile[0].renderOrder;
    gruppe.add(netz);
    if (m === lack) lackNetze.push(netz);
  }
  return {
    gruppe, lackNetze,
    stellen: Object.fromEntries(Object.entries(stellen).map(([n, p]) => [n, new THREE.Vector3(...V(p[0], p[1], p[2]))])) as Record<Stelle, THREE.Vector3>,
    bildSetzen: (bild, maske) => {
      const neu = !lack.map || !lack.alphaMap;
      lack.map = bild;
      lack.alphaMap = maske;
      if (glas) glas.alphaMap = maske;
      if (neu) { lack.needsUpdate = true; if (glas) glas.needsUpdate = true; } // nur beim ersten Mal neu übersetzen
    },
    weg: () => gruppe.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }),
  };
}
