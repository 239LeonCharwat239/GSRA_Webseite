// GSRA-Werkstatt – Entwürfe und eigene Bilder auf diesem Gerät (IndexedDB), für jedes Konto getrennt; Gäste haben ein eigenes Fach.
// Nichts davon geht an den Server. Beim Lesen wird jeder Entwurf streng geprüft (entwurfPruefen).
// Eigene Bilder: nur PNG, JPG und WebP – erkannt am Inhalt, nicht am Namen –, begrenzt in Größe und Kantenlänge und immer neu
// gezeichnet und kodiert. Gespeichert wird nur diese neue Fassung, nie die Datei selbst.
import { BILDER_MAX, entwurfPruefen, istKennung, type Entwurf } from "./werkstatt-ebenen";
import { flaecheNeu, zuschneiden } from "./werkstatt-malen";

export type Kurz = { entwurf: Entwurf; kachel: Blob | null };
export type Speicher = {
  liste: () => Promise<Kurz[]>;
  bilder: (entwurf: string) => Promise<Map<string, Blob>>;
  sichern: (e: Entwurf, kachel?: Blob | null) => Promise<void>;
  bildSichern: (entwurf: string, id: string, b: Blob) => Promise<void>;
  bildLoeschen: (entwurf: string, id: string) => Promise<void>;
  loeschen: (entwurf: string) => Promise<void>;
  /** Gast meldet sich gleich an: Dieser Entwurf darf danach ins Konto umziehen */
  mitnehmen: (entwurf: string) => Promise<void>;
  /** false = der Browser lässt nichts speichern (z. B. privates Fenster) */
  bleibt: boolean;
};
type Zeile = { konto: string; id: string; daten: unknown; kachel?: Blob | null; mit?: number };
type BildZeile = { konto: string; entwurf: string; id: string; bild: Blob };
const NAME = "gsra-werkstatt", GAST = "gast", STUNDE = 3_600_000;

const antwort = <T>(r: IDBRequest<T>) => new Promise<T>((ok, nein) => { r.onsuccess = () => ok(r.result); r.onerror = () => nein(r.error); });
const oeffnen = () => new Promise<IDBDatabase>((ok, nein) => {
  const r = indexedDB.open(NAME, 1);
  r.onupgradeneeded = () => { for (const [n, schluessel] of [["entwuerfe", ["konto", "id"]], ["bilder", ["konto", "entwurf", "id"]]] as const) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n, { keyPath: [...schluessel] }).createIndex("konto", "konto"); };
  r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); };
  r.onerror = () => nein(r.error);
  r.onblocked = () => nein(new Error("gesperrt"));
});

export async function speicher(konto: string | null): Promise<Speicher> {
  const fach = konto || GAST;
  let db: IDBDatabase | null = null;
  try { db = await oeffnen(); } catch { /* dann nur bis zum Schließen der Seite */ }
  if (!db) return fluechtig();
  const d = db, lager = (n: "entwuerfe" | "bilder", art: IDBTransactionMode = "readonly") => d.transaction(n, art).objectStore(n);
  const bereich = (entwurf: string, f = fach) => IDBKeyRange.bound([f, entwurf, ""], [f, entwurf, "\uffff"]);
  if (konto) await umziehen(d, konto).catch(() => {});
  return {
    bleibt: true,
    async liste() {
      const zeilen: Zeile[] = await antwort(lager("entwuerfe").index("konto").getAll(fach)), ids = new Map<string, Set<string>>();
      for (const [, entwurf, id] of (await antwort(lager("bilder").index("konto").getAllKeys(fach))) as [string, string, string][]) (ids.get(entwurf) ?? ids.set(entwurf, new Set()).get(entwurf)!).add(id);
      return zeilen.flatMap((z) => { const e = entwurfPruefen(z.daten, ids.get(z.id)); return e && e.id === z.id ? [{ entwurf: e, kachel: z.kachel instanceof Blob && z.kachel.size < 400_000 ? z.kachel : null }] : []; }).sort((a, b) => b.entwurf.am - a.entwurf.am);
    },
    async bilder(entwurf) {
      const zeilen: BildZeile[] = await antwort(lager("bilder").getAll(bereich(entwurf)));
      return new Map(zeilen.slice(0, BILDER_MAX * 3).filter((z) => z.bild instanceof Blob).map((z) => [z.id, z.bild]));
    },
    async sichern(e, kachel) {
      const l = lager("entwuerfe", "readwrite"), alt: Zeile | undefined = await antwort(l.get([fach, e.id]));
      await antwort(l.put({ konto: fach, id: e.id, daten: e, kachel: kachel === undefined ? (alt?.kachel ?? null) : kachel } satisfies Zeile));
    },
    async bildSichern(entwurf, id, bild) { await antwort(lager("bilder", "readwrite").put({ konto: fach, entwurf, id, bild } satisfies BildZeile)); },
    async bildLoeschen(entwurf, id) { await antwort(lager("bilder", "readwrite").delete([fach, entwurf, id])); },
    async loeschen(entwurf) { await antwort(lager("entwuerfe", "readwrite").delete([fach, entwurf])); await antwort(lager("bilder", "readwrite").delete(bereich(entwurf))); },
    async mitnehmen(entwurf) { const l = lager("entwuerfe", "readwrite"), z: Zeile | undefined = await antwort(l.get([fach, entwurf])); if (z) await antwort(l.put({ ...z, mit: Date.now() })); },
  };
}

/** Entwurf eines Gastes, der sich gerade zum Teilen angemeldet hat, ins Konto holen – nur frisch vorgemerkte, sonst bekäme das nächste Konto am selben PC fremde Entwürfe */
async function umziehen(d: IDBDatabase, konto: string): Promise<void> {
  const t = d.transaction(["entwuerfe", "bilder"], "readwrite"), e = t.objectStore("entwuerfe"), b = t.objectStore("bilder");
  for (const z of (await antwort(e.index("konto").getAll(GAST))) as Zeile[]) {
    if (!z.mit || Date.now() - z.mit > STUNDE || !istKennung(z.id)) continue;
    e.put({ konto, id: z.id, daten: z.daten, kachel: z.kachel } satisfies Zeile);
    e.delete([GAST, z.id]);
    for (const x of (await antwort(b.getAll(IDBKeyRange.bound([GAST, z.id, ""], [GAST, z.id, "\uffff"])))) as BildZeile[]) { b.put({ ...x, konto }); b.delete([GAST, x.entwurf, x.id]); }
  }
}

/** Ersatz ohne IndexedDB: hält, solange die Seite offen ist */
const merker = new Map<string, Kurz>(), merkerBilder = new Map<string, Map<string, Blob>>();
const fluechtig = (): Speicher => ({
  bleibt: false, mitnehmen: async () => {}, liste: async () => [...merker.values()].sort((a, b) => b.entwurf.am - a.entwurf.am), bilder: async (e) => merkerBilder.get(e) ?? new Map(),
  sichern: async (e, kachel) => { merker.set(e.id, { entwurf: e, kachel: kachel ?? merker.get(e.id)?.kachel ?? null }); }, loeschen: async (e) => { merker.delete(e); merkerBilder.delete(e); },
  bildLoeschen: async (e, id) => { merkerBilder.get(e)?.delete(id); },
  bildSichern: async (e, id, b) => { (merkerBilder.get(e) ?? merkerBilder.set(e, new Map()).get(e)!).set(id, b); },
});

// ---------- Eigene Bilder ----------
export const BILD_MAX = 10 * 1024 * 1024, KANTE_MAX = 8192, PUNKTE_MAX = 40_000_000, ZIEL = 1024;
/** Art und Maße aus den ersten Bytes lesen, bevor der Browser das Bild auspackt (kleine Datei, riesiges Bild). null = kein PNG, JPG oder WebP */
export function bildMasse(b: Uint8Array): { art: "png" | "jpeg" | "webp"; breite: number; hoehe: number } | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), wort = (i: number) => String.fromCharCode(...b.subarray(i, i + 4));
  if (b.length < 32) return null;
  if (v.getUint32(0) === 0x89504e47 && v.getUint32(4) === 0x0d0a1a0a && wort(12) === "IHDR") return { art: "png", breite: v.getUint32(16), hoehe: v.getUint32(20) };
  if (wort(0) === "RIFF" && wort(8) === "WEBP") {
    const art = wort(12);
    if (art === "VP8X") return { art: "webp", breite: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), hoehe: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
    if (art === "VP8L" && b[20] === 0x2f) { const n = v.getUint32(21, true); return { art: "webp", breite: (n & 0x3fff) + 1, hoehe: ((n >> 14) & 0x3fff) + 1 }; }
    if (art === "VP8 " && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) return { art: "webp", breite: v.getUint16(26, true) & 0x3fff, hoehe: v.getUint16(28, true) & 0x3fff };
    return null;
  }
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { art: "jpeg", breite: v.getUint16(i + 7), hoehe: v.getUint16(i + 5) };
    if (m === 0xd9 || m === 0xda) return null;
    i += m === 0x01 || (m >= 0xd0 && m <= 0xd7) ? 2 : 2 + v.getUint16(i + 2);
  }
  return null;
}

/** Datei prüfen, verkleinern, neu kodieren; Fehler sind fertige Sätze für die Person davor */
export async function bildAufbereiten(datei: Blob): Promise<{ bild: HTMLCanvasElement | ImageBitmap; blob: Blob }> {
  if (datei.size > BILD_MAX) throw new Error("Das Bild ist zu groß (höchstens 10 MB).");
  const m = bildMasse(new Uint8Array(await datei.arrayBuffer()));
  if (!m) throw new Error("Bitte nimm ein Bild als PNG, JPG oder WebP.");
  if (!m.breite || !m.hoehe || m.breite > KANTE_MAX || m.hoehe > KANTE_MAX || m.breite * m.hoehe > PUNKTE_MAX) throw new Error(`Das Bild hat zu viele Bildpunkte (${m.breite} × ${m.hoehe}). Mach es kleiner und versuche es noch einmal.`);
  let roh: ImageBitmap;
  try { roh = await createImageBitmap(new Blob([datei], { type: `image/${m.art}` })); } catch { throw new Error("Dieses Bild ließ sich nicht lesen. Versuche es mit einer anderen Datei."); }
  const f = Math.min(1, ZIEL / Math.max(roh.width, roh.height)), k = flaecheNeu(Math.max(1, Math.round(roh.width * f)), Math.max(1, Math.round(roh.height * f))), c = k.getContext("2d")!;
  c.imageSmoothingQuality = "high";
  c.drawImage(roh, 0, 0, k.width, k.height);
  roh.close();
  const bild = zuschneiden(k) as HTMLCanvasElement, kodiert = (typ: string) => new Promise<Blob | null>((ok) => bild.toBlob(ok, typ, 0.95)), webp = await kodiert("image/webp"), blob = webp?.type === "image/webp" ? webp : await kodiert("image/png");
  if (!blob) throw new Error("Dieses Bild ließ sich nicht verarbeiten. Versuche es mit einer anderen Datei.");
  return { bild, blob };
}
