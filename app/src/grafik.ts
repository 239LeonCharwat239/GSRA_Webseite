// Grafik-Qualität der 3D-Ansicht (Wunsch 07.12.: „viel realistischer, aber so, dass es sich anpasst – ein Handy hat nicht
// so viel Grafikspeicher wie ein PC“).
//
// Drei Stufen, dazu „Automatisch“ (Standard): Die App schätzt beim Start aus dem Gerät (Handy oder PC, Arbeitsspeicher,
// Prozessorkerne, Name des Grafikchips), was flüssig läuft. Während des Abspielens beobachtet die Szene die Bildrate:
// Erst rechnet sie mit weniger Bildpunkten (szene3d.ts: Schärfe), reicht das nicht, geht „Automatisch“ eine Stufe
// herunter – nur für diese Sitzung, beim nächsten Start wird neu geschätzt. Eine fest gewählte Stufe bleibt, wie sie ist.
//
//   Hoch:    echte Sonnenschatten (scharf, weich gefiltert), volle Pixeldichte bis 2×, Gelände-Details, Feinheiten im Lack
//   Mittel:  Sonnenschatten in halber Auflösung, Pixeldichte bis 1,5×
//   Niedrig: weicher Schatten unter dem Auto statt Sonnenschatten, Pixeldichte 1×, weniger Rechenarbeit je Bildpunkt
//
// Gespeichert wird nur die Wahl (Gerätespeicher), streng geprüft.

export type GrafikStufe = "hoch" | "mittel" | "niedrig";
export type GrafikWahl = "auto" | GrafikStufe;

export type GrafikProfil = {
  stufe: GrafikStufe;
  /** höchste Pixeldichte (Bildpunkte je CSS-Pixel) */
  pixel: number;
  /** Kantenlänge der Schattenkarte (4 Felder: je Auto eins); 0 = kein Sonnenschatten */
  schatten: number;
  /** Proben je Schattenpunkt (weicher Rand): 1, 4 oder 9 */
  schattenProben: 1 | 4 | 9;
  /** kleinste Schärfe, auf die die Szene bei Ruckeln geht (Anteil der Bildpunkte) */
  minSchaerfe: number;
  /** feine Details im Bildpunkt-Rechner (Körnung, Gras, Lack-Flocken) */
  details: boolean;
};

export const PROFILE: Record<GrafikStufe, GrafikProfil> = {
  hoch: { stufe: "hoch", pixel: 2, schatten: 2048, schattenProben: 9, minSchaerfe: 0.6, details: true },
  mittel: { stufe: "mittel", pixel: 1.5, schatten: 1024, schattenProben: 4, minSchaerfe: 0.5, details: true },
  niedrig: { stufe: "niedrig", pixel: 1, schatten: 0, schattenProben: 1, minSchaerfe: 0.45, details: false },
};

export type GeraetInfo = {
  mobil: boolean;
  /** navigator.deviceMemory (GB, gerundet; nur manche Browser) */
  speicherGB: number | null;
  kerne: number | null;
  /** Name des Grafikchips, wenn der Browser ihn nennt */
  chip: string | null;
  /** größte Texturkante (WebGL) */
  maxTextur: number;
};

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i;
const SCHWACH_MOBIL = /mali-[gt]?[1-6]\d\b|adreno \(tm\) [1-5]\d\d|powervr|videocore|sgx/i;
const INTEGRIERT = /intel|uhd|iris|hd graphics|mali|adreno|powervr|apple gpu|vivante|radeon\(tm\) graphics|radeon(\(tm\))? \d{3}m\b|vega \d/i;
const STARK = /nvidia|geforce|rtx|gtx|quadro|radeon (rx|pro)|\brx ?\d{3,4}|apple m\d|arc a\d/i;

/** Welche Stufe passt zum Gerät? Lieber eine Stufe zu niedrig als ruckeln – nach oben geht es von Hand. */
export function geraetEinschaetzen(g: GeraetInfo): GrafikStufe {
  const chip = g.chip ?? "";
  if (SOFTWARE.test(chip)) return "niedrig";
  if (g.maxTextur > 0 && g.maxTextur < 4096) return "niedrig";
  const speicher = g.speicherGB ?? (g.mobil ? 4 : 8);
  const kerne = g.kerne ?? 4;
  if (g.mobil) {
    if (speicher <= 3 || kerne <= 4 || SCHWACH_MOBIL.test(chip)) return "niedrig";
    return "mittel";
  }
  // Browser melden den Speicher abgerundet (8-GB-Laptop mit Grafik im Prozessor: „4“) – am PC reicht das für Mittel
  if (speicher <= 2 || kerne <= 2) return STARK.test(chip) ? "mittel" : "niedrig";
  if (speicher <= 4) return STARK.test(chip) ? "hoch" : "mittel";
  if (STARK.test(chip)) return "hoch";
  if (INTEGRIERT.test(chip)) return speicher >= 16 && kerne >= 8 ? "hoch" : "mittel";
  // unbekannter Chip auf dem PC: nach Speicher und Kernen
  return speicher >= 8 && kerne >= 6 ? "hoch" : "mittel";
}

/** Gerät auslesen (Browser); gl ist ein vorhandener WebGL2-Zusammenhang */
export function geraetLesen(gl: WebGL2RenderingContext | null): GeraetInfo {
  const n = typeof navigator !== "undefined" ? navigator : null;
  const ua = n?.userAgent ?? "";
  const grob = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  const mobil = /android|iphone|ipad|ipod|mobile/i.test(ua) || (grob && (n?.maxTouchPoints ?? 0) > 1 && !/windows nt|macintosh/i.test(ua));
  let chip: string | null = null, maxTextur = 0;
  if (gl) {
    try {
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      const roh = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      chip = typeof roh === "string" ? roh.slice(0, 200) : null;
      const t = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      maxTextur = typeof t === "number" ? t : 0;
    } catch {
      /* ohne Angaben: nach Speicher und Kernen */
    }
  }
  const speicher = (n as (Navigator & { deviceMemory?: number }) | null)?.deviceMemory;
  return {
    mobil,
    speicherGB: typeof speicher === "number" && speicher > 0 ? speicher : null,
    kerne: typeof n?.hardwareConcurrency === "number" && n.hardwareConcurrency > 0 ? n.hardwareConcurrency : null,
    chip,
    maxTextur,
  };
}

/** Kurz, was erkannt wurde – für die Einstellungen („Erkannt: …“) */
export function geraetText(g: GeraetInfo): string {
  const teile = [g.mobil ? "Handy/Tablet" : "PC/Laptop"];
  if (g.speicherGB) teile.push(`${g.speicherGB >= 8 ? "8+" : g.speicherGB} GB Arbeitsspeicher`);
  if (g.kerne) teile.push(`${g.kerne} Kerne`);
  return teile.join(", ");
}

const SCHLUESSEL = "gsra.grafik";
const WAHLEN: readonly GrafikWahl[] = ["auto", "hoch", "mittel", "niedrig"];
export function grafikWahlPruefen(roh: unknown): GrafikWahl {
  return typeof roh === "string" && (WAHLEN as readonly string[]).includes(roh) ? (roh as GrafikWahl) : "auto";
}

let wahl: GrafikWahl | null = null;
/** „Automatisch“ hat in dieser Sitzung wegen Ruckelns heruntergeschaltet (null = nicht) */
let gedrosselt: GrafikStufe | null = null;
let erkannt: { stufe: GrafikStufe; text: string } | null = null;
const hoerer = new Set<() => void>();

export function grafikWahl(): GrafikWahl {
  if (wahl) return wahl;
  try {
    wahl = grafikWahlPruefen(localStorage.getItem(SCHLUESSEL));
  } catch {
    wahl = "auto";
  }
  return wahl;
}
export function grafikWahlSetzen(w: GrafikWahl): void {
  wahl = grafikWahlPruefen(w);
  gedrosselt = null;
  try {
    localStorage.setItem(SCHLUESSEL, wahl);
  } catch {
    /* privater Modus: nur für diese Sitzung */
  }
  for (const f of hoerer) f();
}
export function beiGrafik(f: () => void): () => void {
  hoerer.add(f);
  return () => hoerer.delete(f);
}

/** einmal beim ersten 3D-Bild: was das Gerät kann */
export function geraetMerken(g: GeraetInfo): void {
  erkannt = { stufe: geraetEinschaetzen(g), text: geraetText(g) };
}
export function erkannteStufe(): { stufe: GrafikStufe; text: string } | null {
  return erkannt;
}

const TIEFER: Record<GrafikStufe, GrafikStufe | null> = { hoch: "mittel", mittel: "niedrig", niedrig: null };
/** Ruckelt es trotz kleinster Schärfe: bei „Automatisch“ eine Stufe herunter (true = geschaltet) */
export function grafikDrosseln(): boolean {
  if (grafikWahl() !== "auto") return false;
  const jetzt = aktuelleStufe();
  const neu = TIEFER[jetzt];
  if (!neu) return false;
  gedrosselt = neu;
  for (const f of hoerer) f();
  return true;
}

/** Stufe, mit der gerade gezeichnet wird */
export function aktuelleStufe(w: GrafikWahl = grafikWahl()): GrafikStufe {
  if (w !== "auto") return w;
  return gedrosselt ?? erkannt?.stufe ?? "mittel";
}
export function grafikProfil(): GrafikProfil {
  return PROFILE[aktuelleStufe()];
}
/** nur für Tests: Sitzungszustand zurücksetzen */
export function grafikZuruecksetzen(): void {
  wahl = null;
  gedrosselt = null;
  erkannt = null;
}
