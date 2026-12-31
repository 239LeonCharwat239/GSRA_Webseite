// GSRA-Werkstatt – malt einen Entwurf auf die Vorlage (2048 × 2048, Aufteilung wie iRacing).
// Beim Verschieben wird nur das geänderte Rechteck neu gemalt. Muster rechnet ein Arbeiter im Hintergrund: beim Ziehen am Regler
// grob, danach scharf. Fehlt noch ein Bild oder Muster, wird ohne es gemalt und gleich darauf mit ihm (beiNeuem).
// Text kommt nur über fillText und Linien auf die Fläche, eigene Bilder sind vorher neu kodiert (werkstatt-speicher.ts).
import { vorlageVon } from "./lack-betrachter";
import type { AutoId } from "./lack-modelle";
import { farbwert, FORM_PUNKTE, hatLage, KANTE, kaestenVon, lagen, RAND, type Entwurf, type Ebene, type Kasten, type LageEbene, type MusterEbene, type SchriftArt, type TextEbene } from "./werkstatt-ebenen";
import { deckungNeu, musterRechnen, schablonen, umrisse, type Karte, type MusterArt, type MusterWerte } from "./werkstatt-muster";
import { lesbar, schriftzug } from "./renn-schrift";
import { gsraStickerBild } from "./sticker-gsra";

export type AnArbeiter = { art: "karte"; auto: AutoId; karte: Karte } | { art: "muster"; nr: number; auto: AutoId; muster: MusterArt; werte: MusterWerte; kante: number };
type Fertig = { nr: number; zweit: ImageBitmap; akzent: ImageBitmap };
export type VomArbeiter = Fertig | { umriss: ImageBitmap };
type Bild = HTMLCanvasElement | ImageBitmap;
type Flaeche = CanvasRenderingContext2D;
type Maske = { schluessel: string; kante: number; zweit: ImageBitmap; akzent: ImageBitmap };

export type Maler = {
  /** Die fertige Vorlage – immer auf dem Stand des letzten malen() */
  flaeche: HTMLCanvasElement;
  /** bereiche: nur diese Rechtecke; schnell: Muster dürfen grob sein (gerade wird gezogen) */
  malen: (e: Entwurf, bereiche: Kasten[] | null, schnell?: boolean) => void;
  /** Geometrie des Autos, ohne die es keine Muster gibt */
  karte: (auto: AutoId, k: Karte) => void;
  /** Eigenes Bild bekannt machen */
  bild: (id: string, b: Bild) => void;
  /** Breite zu Höhe eines Logos, Stickers oder eigenen Bildes */
  verhaeltnis: (e: { art: "bild" | "sticker" | "logo"; bild: string }) => Promise<number>;
  /** Neue Fläche in voller Güte für das Spiel und zum Hochladen */
  fertig: (e: Entwurf) => Promise<HTMLCanvasElement>;
  weg: () => void;
};

export const flaecheNeu = (b: number, h = b) => Object.assign(document.createElement("canvas"), { width: b, height: h });
/** Durchsichtigen Rand abschneiden, damit der Rahmen eng am Motiv sitzt */
export function zuschneiden(bild: Bild): Bild {
  const m = Math.min(1, 256 / Math.max(bild.width, bild.height)), b = Math.max(1, Math.round(bild.width * m)), h = Math.max(1, Math.round(bild.height * m)), c = flaecheNeu(b, h).getContext("2d", { willReadFrequently: true })!;
  c.drawImage(bild, 0, 0, b, h);
  const d = c.getImageData(0, 0, b, h).data;
  let x0 = b, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < b; x++) if (d[(y * b + x) * 4 + 3] > 8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < 0 || (x0 <= 1 && y0 <= 1 && x1 >= b - 2 && y1 >= h - 2)) return bild;
  const x = Math.max(0, x0 - 1) / m, y = Math.max(0, y0 - 1) / m, breit = Math.min(bild.width - x, (x1 - x0 + 3) / m), hoch = Math.min(bild.height - y, (y1 - y0 + 3) / m), f = flaecheNeu(Math.round(breit), Math.round(hoch));
  f.getContext("2d")!.drawImage(bild, x, y, breit, hoch, 0, 0, f.width, f.height);
  return f;
}

// ---------- Schrift: die eigene Rennschrift als Linien, sonst was auf dem Gerät da ist ----------
const FAMILIEN: Record<Exclude<SchriftArt, "renn">, string> = {
  fett: `900 100px "Segoe UI Black", "Arial Black", Impact, system-ui, sans-serif`, schmal: `400 100px Impact, "Arial Narrow", "Roboto Condensed", sans-serif-condensed, sans-serif`,
  technik: `700 100px Consolas, "Roboto Mono", Menlo, monospace`, klassisch: `700 100px Georgia, "Times New Roman", serif`, hand: `700 100px "Segoe Script", "Brush Script MT", "Snell Roundhand", cursive`,
};
type Schrift = { b: number; h: number; malen: (c: Flaeche, farbe: string, rand: number, randFarbe: string) => void };
const schriften = new Map<string, Schrift>(), SCHRAEG = -0.21, STRICH = 2.7;
let messen: Flaeche | null = null;
export function schriftFuer({ text, schrift, schraeg }: Pick<TextEbene, "text" | "schrift" | "schraeg">): Schrift {
  const schluessel = `${schrift}|${schraeg}|${text}`, da = schriften.get(schluessel);
  if (da) return da;
  if (schriften.size > 200) schriften.clear();
  const renn = schrift === "renn" && lesbar(text) !== "";
  let s: Schrift;
  if (renn) {
    // Zeichen, die die Rennschrift nicht kennt, lässt sie weg; besteht der Text nur aus solchen, springt die kräftige Schrift ein
    const z = schriftzug(text), pfad = new Path2D(z.d), b = z.breite + STRICH, h = 10 + STRICH;
    s = { b: b + (schraeg ? h * -SCHRAEG : 0), h, malen(c, farbe, rand, randFarbe) {
      c.transform(1, 0, schraeg ? SCHRAEG : 0, 1, 0, 0);
      c.translate(-z.breite / 2, -5);
      c.lineJoin = c.lineCap = "round";
      if (rand) { c.strokeStyle = randFarbe; c.lineWidth = STRICH + rand * 2 * h * RAND; c.stroke(pfad); }
      c.strokeStyle = farbe;
      c.lineWidth = STRICH;
      c.stroke(pfad);
    } };
  } else {
    messen ??= flaecheNeu(1).getContext("2d")!;
    const font = `${schraeg ? "italic " : ""}${FAMILIEN[schrift === "renn" ? "fett" : schrift]}`;
    messen.font = font;
    const m = messen.measureText(text || " "), hoch = messen.measureText("H").actualBoundingBoxAscent || 72, links = Math.max(0, m.actualBoundingBoxLeft), breit = Math.max(m.width, m.actualBoundingBoxRight) + links;
    s = { b: Math.max(20, breit), h: hoch * 1.16, malen(c, farbe, rand, randFarbe) {
      c.font = font;
      c.textAlign = "left";
      c.lineJoin = "round";
      if (rand) { c.strokeStyle = randFarbe; c.lineWidth = rand * 2 * hoch * 1.16 * RAND; c.strokeText(text, links - breit / 2, hoch / 2); }
      c.fillStyle = farbe;
      c.fillText(text, links - breit / 2, hoch / 2);
    } };
  }
  schriften.set(schluessel, s);
  return s;
}

/** beiNeuem: ein Bild oder Muster ist da, bitte neu malen · beiUmriss: Folie, die alles abdunkelt, was am Auto nicht vorkommt */
export function maler(beiNeuem: () => void, beiUmriss: (f: HTMLCanvasElement) => void = () => {}): Maler {
  const flaeche = flaecheNeu(KANTE), haupt = flaeche.getContext("2d", { alpha: false })!;
  let hilfe: Flaeche | null = null, hilfe2: Flaeche | null = null, tot = false;
  // Geräte mit wenig Speicher bekommen beim Gestalten halb so feine Muster; die fertige Datei ist immer voll aufgelöst
  const FEIN = ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) < 4 ? 1024 : 2048;

  // ---------- Bilder ----------
  const bilder = new Map<string, Bild | null>(), laedt = new Map<string, Promise<Bild | null>>();
  const holen = (schluessel: string, wie: () => Promise<Bild>): Promise<Bild | null> => {
    if (bilder.has(schluessel)) return Promise.resolve(bilder.get(schluessel)!);
    let p = laedt.get(schluessel);
    if (!p) { p = wie().catch(() => null).then((b) => { laedt.delete(schluessel); if (tot) return null; if (b) bilder.set(schluessel, b); return b; }); laedt.set(schluessel, p); }
    return p;
  };
  const stickerMalen = (id: string) => new Promise<Bild>((ok, nein) => {
    const i = new Image(), adresse = gsraStickerBild(id);
    if (!adresse) { nein(new Error("Sticker fehlt")); return; }
    i.onload = () => { const f = flaecheNeu(640); f.getContext("2d")!.drawImage(i, 0, 0, 640, 640); ok(zuschneiden(f)); };
    i.onerror = nein;
    i.src = adresse;
  });
  const motiv = (e: { art: "bild" | "sticker" | "logo"; bild: string }): Promise<Bild | null> => e.art === "bild" ? Promise.resolve(bilder.get(`bild:${e.bild}`) ?? null)
    : e.art === "sticker" ? holen(`sticker:${e.bild}`, () => stickerMalen(e.bild)) : holen("logo", () => vorlageVon("/GSRA_Logo_ohne Hintergrund.png").then(zuschneiden));
  const design = (auto: AutoId, name: string, voll = false) => holen(`${voll ? "spiel" : "schau"}/${auto}-${name}`, () => vorlageVon(`/lack/1/${voll ? "spiel" : "schau"}/${auto}-${name}.webp`));
  /** Bild sofort, wenn es da ist; sonst holen und danach neu malen lassen */
  const jetzt = (schluessel: string, wie: () => Promise<Bild | null>): Bild | null => {
    const b = bilder.get(schluessel);
    if (b === undefined && !laedt.has(schluessel)) void wie().then((x) => { if (x && !tot) beiNeuem(); });
    return b ?? null;
  };

  // ---------- Muster ----------
  const karten = new Map<AutoId, Karte>(), masken = new Map<string, Maske>(), wartet = new Map<number, (a: Fertig) => void>(), unterwegs = new Map<string, string>(), danach = new Map<string, () => void>();
  let arbeiter: Worker | null = null, nr = 0;
  try {
    arbeiter = new Worker(new URL("./werkstatt-arbeiter.ts", import.meta.url), { type: "module" });
    arbeiter.onmessage = ({ data }: MessageEvent<VomArbeiter>) => { if ("umriss" in data) { const f = flaecheNeu(data.umriss.width); f.getContext("2d")!.drawImage(data.umriss, 0, 0); data.umriss.close(); if (!tot) beiUmriss(f); return; } wartet.get(data.nr)?.(data); wartet.delete(data.nr); };
    arbeiter.onerror = () => { arbeiter?.terminate(); arbeiter = null; const offen = [...wartet.values()]; wartet.clear(); for (const f of offen) f({ nr: -1 } as Fertig); };
  } catch { arbeiter = null; } // dann eben hier rechnen
  const rechnen = async (auto: AutoId, e: MusterEbene, kante: number): Promise<Fertig | null> => {
    const karte = karten.get(auto);
    if (!karte) return null;
    if (arbeiter) {
      const a = await new Promise<Fertig>((ok) => { wartet.set(++nr, ok); arbeiter!.postMessage({ art: "muster", nr, auto, muster: e.muster, werte: e.werte, kante } satisfies AnArbeiter); });
      if (a.nr >= 0) return a;
    }
    const d = deckungNeu(kante);
    musterRechnen(karte, e.muster, e.werte, d);
    const [zweit, akzent] = await Promise.all(schablonen(d).map((p) => createImageBitmap(new ImageData(p, kante, kante))));
    return { nr: 0, zweit, akzent };
  };
  const schluesselVon = (auto: AutoId, e: MusterEbene) => `${auto}|${e.muster}|${Object.values(e.werte).join("|")}`;
  /** Schablone einer Ebene; gibt zurück, was gerade da ist, und bestellt Besseres. Je Ebene läuft nur ein Auftrag, danach gleich der neueste */
  const maske = (auto: AutoId, e: MusterEbene, kante: number): Maske | null => {
    const da = masken.get(e.id) ?? null, will = schluesselVon(auto, e);
    if (!karten.has(auto)) return null;
    if (da?.schluessel === will && da.kante >= kante) return da;
    const los = () => {
      unterwegs.set(e.id, will);
      void rechnen(auto, e, kante).then((a) => {
        unterwegs.delete(e.id);
        const weiter = danach.get(e.id);
        danach.delete(e.id);
        if (!a) return;
        if (tot) { a.zweit.close(); a.akzent.close(); return; }
        const alt = masken.get(e.id);
        alt?.zweit.close();
        alt?.akzent.close();
        masken.set(e.id, { schluessel: will, kante, zweit: a.zweit, akzent: a.akzent });
        beiNeuem();
        weiter?.();
      });
    };
    if (unterwegs.has(e.id)) { if (unterwegs.get(e.id) !== will || kante > 512) danach.set(e.id, los); } else los();
    return da && da.schluessel.startsWith(`${auto}|`) ? da : null;
  };

  // ---------- Malen ----------
  const ganz: Kasten = [0, 0, KANTE, KANTE];
  const formMalen = (c: Flaeche, e: LageEbene, entwurf: Entwurf, bild: Bild | null) => {
    if (e.art === "form") {
      const p = FORM_PUNKTE[e.form];
      c.fillStyle = farbwert(e.farbe, entwurf.farben);
      c.beginPath();
      if (p) p.forEach(([x, y], i) => { if (i) c.lineTo(x * e.b, y * e.h); else c.moveTo(x * e.b, y * e.h); }); else c.ellipse(0, 0, e.b / 2, e.h / 2, 0, 0, Math.PI * 2);
      c.fill();
    } else if (e.art === "text") {
      const s = schriftFuer(e);
      c.scale(e.b / s.b, e.h / s.h);
      s.malen(c, farbwert(e.farbe, entwurf.farben), e.rand, farbwert(e.randFarbe, entwurf.farben));
    } else if (bild) { c.imageSmoothingQuality = "high"; c.drawImage(bild, -e.b / 2, -e.h / 2, e.b, e.h); }
  };
  /** Fläche zum Zusammensetzen einer Ebene, im Rechteck geleert und darauf beschnitten */
  const leer = (c: Flaeche, [x, y, b, h]: Kasten) => { c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = "source-over"; c.clearRect(x, y, b, h); return c; };
  const einfaerben = (c: Flaeche, schablone: CanvasImageSource, farbe: string, k: Kasten) => {
    const h = leer((hilfe2 ??= flaecheNeu(KANTE).getContext("2d")!), k);
    h.save();
    h.beginPath();
    h.rect(...k);
    h.clip();
    h.fillStyle = farbe;
    h.fillRect(...k);
    h.globalCompositeOperation = "destination-in";
    h.imageSmoothingQuality = "high";
    h.drawImage(schablone, 0, 0, KANTE, KANTE);
    h.restore();
    c.drawImage(h.canvas, ...k, ...k);
  };
  type Zeug = { maske: (e: MusterEbene) => Pick<Maske, "zweit" | "akzent"> | null; design: (name: string) => Bild | null };
  const ebeneMalen = (c: Flaeche, e: Ebene, entwurf: Entwurf, k: Kasten, zeug: Zeug) => {
    if (e.art === "farbe") { c.fillStyle = farbwert(e.farbe, entwurf.farben); c.fillRect(...k); return; }
    if (e.art === "gsra") { const b = zeug.design(e.design); if (b) c.drawImage(b, 0, 0, KANTE, KANTE); return; }
    if (e.art === "muster") { const m = zeug.maske(e); if (m) { einfaerben(c, m.zweit, entwurf.farben[1], k); einfaerben(c, m.akzent, entwurf.farben[2], k); } return; }
    const bild = e.art === "form" || e.art === "text" ? null : jetzt(e.art === "logo" ? "logo" : `${e.art}:${e.bild}`, () => motiv(e));
    for (const m of lagen(entwurf.auto, e)) { c.save(); c.transform(...m); formMalen(c, e, entwurf, bild); c.restore(); }
  };
  const allesMalen = (c: Flaeche, entwurf: Entwurf, bereiche: Kasten[], zeug: Zeug) => {
    const liste = entwurf.ebenen.filter((e) => e.an).map((e) => ({ e, orte: hatLage(e) ? kaestenVon(entwurf.auto, e) : null }));
    for (const k of bereiche) {
      const [x, y, b, h] = k;
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.beginPath();
      c.rect(x, y, b, h);
      c.clip();
      c.fillStyle = entwurf.farben[0];
      c.fillRect(x, y, b, h);
      for (const { e, orte } of liste) {
        if (orte && !orte.some((o) => o[0] < x + b && o[1] < y + h && o[0] + o[2] > x && o[1] + o[3] > y)) continue;
        if (e.deck >= 1) { ebeneMalen(c, e, entwurf, k, zeug); continue; }
        const z = leer((hilfe ??= flaecheNeu(KANTE).getContext("2d")!), k); // halb durchsichtig: erst fertig malen, dann als Ganzes auflegen
        ebeneMalen(z, e, entwurf, k, zeug);
        c.globalAlpha = e.deck;
        c.drawImage(z.canvas, ...k, ...k);
        c.globalAlpha = 1;
      }
      c.restore();
    }
  };

  return {
    flaeche, verhaeltnis: async (e) => { const b = await motiv(e); return b ? b.width / b.height : 1; },
    malen(e, bereiche, schnell = false) {
      for (const [id, m] of masken) if (!e.ebenen.some((x) => x.id === id)) { m.zweit.close(); m.akzent.close(); masken.delete(id); }
      allesMalen(haupt, e, bereiche ?? [ganz], { maske: (x) => maske(e.auto, x, schnell ? 512 : FEIN), design: (n) => jetzt(`schau/${e.auto}-${n}`, () => design(e.auto, n)) });
    },
    karte(auto, k) {
      karten.clear();
      karten.set(auto, k);
      if (arbeiter) arbeiter.postMessage({ art: "karte", auto, karte: k } satisfies AnArbeiter);
      else { const f = flaecheNeu(1024); f.getContext("2d")!.putImageData(new ImageData(umrisse(k, 1024), 1024, 1024), 0, 0); beiUmriss(f); }
    },
    bild(id, b) { bilder.set(`bild:${id}`, b); },
    async fertig(e) {
      const sicht = e.ebenen.filter((x) => x.an), muster = new Map<string, Pick<Maske, "zweit" | "akzent">>(), designs = new Map<string, Bild>(), eigene: ImageBitmap[] = [];
      for (const x of sicht) {
        if (x.art === "muster") {
          const da = masken.get(x.id);
          if (da?.schluessel === schluesselVon(e.auto, x) && da.kante === KANTE) { muster.set(x.id, da); continue; }
          const neu = await rechnen(e.auto, x, KANTE);
          if (!neu) throw new Error("Das Muster ließ sich nicht berechnen. Versuche es noch einmal.");
          eigene.push(neu.zweit, neu.akzent);
          muster.set(x.id, neu);
        } else if (x.art === "gsra") {
          const b = await design(e.auto, x.design, true);
          if (!b) throw new Error("Das GSRA-Design ließ sich nicht laden. Prüfe deine Verbindung und versuche es noch einmal.");
          designs.set(x.design, b);
        } else if (x.art === "logo" || x.art === "sticker" || x.art === "bild") { if (!(await motiv(x))) throw new Error("Ein Logo oder Bild ließ sich nicht laden. Versuche es noch einmal."); }
      }
      const f = flaecheNeu(KANTE);
      allesMalen(f.getContext("2d", { alpha: false })!, e, [ganz], { maske: (x) => muster.get(x.id) ?? null, design: (n) => designs.get(n) ?? null });
      for (const b of eigene) b.close();
      for (const [n] of designs) { const s = `spiel/${e.auto}-${n}`, b = bilder.get(s); bilder.delete(s); if (b instanceof ImageBitmap) b.close(); } // groß und nur dafür gebraucht
      return f;
    },
    weg() {
      tot = true;
      arbeiter?.terminate();
      for (const m of masken.values()) { m.zweit.close(); m.akzent.close(); }
      for (const b of bilder.values()) if (b instanceof ImageBitmap) b.close();
      masken.clear();
      bilder.clear();
      flaeche.width = flaeche.height = 1; // Speicher sofort frei
      for (const h of [hilfe, hilfe2]) if (h) h.canvas.width = h.canvas.height = 1;
    },
  };
}
