// Grafik-Qualität der 3D-Ansicht (Wunsch 07.12.: „viel realistischer, aber so, dass es sich anpasst – ein Handy hat nicht
// so viel Grafikspeicher wie ein PC“).
//
// Vier Stufen, dazu „Automatisch“ (Standard): Die App schätzt beim Start aus dem Gerät (Handy oder PC, Arbeitsspeicher,
// Prozessorkerne, Name des Grafikchips), was flüssig läuft. Während des Abspielens beobachtet die Szene die Bildrate:
// Erst rechnet sie mit weniger Bildpunkten (szene3d.ts: Schärfe), reicht das nicht, geht „Automatisch“ eine Stufe
// herunter – nur für diese Sitzung, beim nächsten Start wird neu geschätzt. Eine fest gewählte Stufe bleibt, wie sie ist.
//
//   Ultra:   für starke Grafikkarten: alles aus „Hoch“, doppelt so feine Schatten und Wolken, dichtere Wiese
//   Hoch:    echte Sonnenschatten (scharf, weich gefiltert), volle Pixeldichte bis 2×, Gelände-Details, Feinheiten im Lack
//   Mittel:  Sonnenschatten in halber Auflösung, Pixeldichte bis 1,5×
//   Niedrig: weicher Schatten unter dem Auto statt Sonnenschatten, Pixeldichte 1×, weniger Rechenarbeit je Bildpunkt
//
// Gespeichert wird nur die Wahl (Gerätespeicher), streng geprüft.

export type GrafikStufe = "ultra" | "hoch" | "mittel" | "niedrig";
export type GrafikWahl = "auto" | GrafikStufe;

export type GrafikProfil = {
  stufe: GrafikStufe;
  /** Pixeldichte (Bildpunkte je CSS-Pixel), mit der die Szene mindestens rechnet; kleine Bilder rechnen feiner, solange
   *  sie unter `punkte` Bildpunkten bleiben (Handy: kleine Fläche, aber dreifache Dichte) */
  pixel: number; punkte: number;
  /** Kantenlänge der Schattenkarte (4 Felder: je Auto eins); 0 = kein Sonnenschatten */
  schatten: number;
  /** Proben je Schattenpunkt (weicher Rand): 1, 4 oder 9 */
  schattenProben: 1 | 4 | 9;
  /** kleinste Schärfe, auf die die Szene bei Ruckeln geht (Anteil der Bildpunkte je Richtung) */
  minSchaerfe: number;
  /** feine Details im Bildpunkt-Rechner (Körnung, Gras, Lack-Flocken) */
  details: boolean;
  /** Nachbearbeitung (nachbild.ts): Proben der Kantenglättung im Zwischenbild (0 = keine Nachbearbeitung), Lichtschein
   *  (Stufen), Umgebungsschatten (Proben) und Bewegungsunschärfe */
  nach: { proben: number; schein: number; umgebung: number; bewegung: boolean };
  /** Himmel-Rundumbild: Breite und Feinheit der Wolken */
  himmel: readonly [number, number];
  /** Kantenlänge der Oberflächen (Asphalt, Rasen) und Schärfe bei flachem Blick */
  textur: number; aniso: number;
  /** Grasbüschel je Streckenpunkt und wie weit weg sie noch zu sehen sind (Meter); 0 = keine */
  halme: number; halmWeite: number;
};

export const PROFILE: Record<GrafikStufe, GrafikProfil> = {
  ultra: { stufe: "ultra", pixel: 2, punkte: 4e6, schatten: 4096, schattenProben: 9, minSchaerfe: 0.85, details: true,
    nach: { proben: 4, schein: 6, umgebung: 14, bewegung: true }, himmel: [4096, 56], textur: 1024, aniso: 16, halme: 96, halmWeite: 60 },
  hoch: { stufe: "hoch", pixel: 1.75, punkte: 2.5e6, schatten: 2048, schattenProben: 9, minSchaerfe: 0.8, details: true,
    nach: { proben: 4, schein: 5, umgebung: 10, bewegung: true }, himmel: [2048, 44], textur: 1024, aniso: 8, halme: 56, halmWeite: 45 },
  mittel: { stufe: "mittel", pixel: 1.25, punkte: 9e5, schatten: 1024, schattenProben: 4, minSchaerfe: 0.72, details: true,
    nach: { proben: 2, schein: 4, umgebung: 0, bewegung: false }, himmel: [2048, 32], textur: 512, aniso: 4, halme: 24, halmWeite: 28 },
  niedrig: { stufe: "niedrig", pixel: 1, punkte: 5e5, schatten: 0, schattenProben: 1, minSchaerfe: 0.7, details: false,
    nach: { proben: 2, schein: 0, umgebung: 0, bewegung: false }, himmel: [1024, 20], textur: 512, aniso: 2, halme: 0, halmWeite: 0 },
};

/** Bildpunkte je CSS-Pixel: `rechnen` für die 3D-Szene, `aus` für das fertige Bild. Das fertige Bild hat (bis 2,6 Mio.
 *  Punkte) immer die volle Auflösung des Bildschirms – Schrift und Kanten bleiben scharf, auch wenn die Szene mit weniger
 *  rechnet; hochgerechnet wird mit einem scharfen Filter (nachbild.ts). anteil: kleine Nebenansicht = weniger */
export function bildmasse(p: GrafikProfil, breite: number, hoehe: number, dpr: number, anteil = 1): { aus: number; rechnen: number } {
  const f = Math.max(1, breite * hoehe), d = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  const rechnen = Math.min(d, Math.max(p.pixel, Math.sqrt((p.punkte * anteil) / f)));
  return { rechnen, aus: p.nach.proben ? Math.min(d, Math.max(rechnen, Math.sqrt((2.6e6 * anteil) / f))) : rechnen };
}

/**
 * Bildrate und Schärfe beim Abspielen (neu am 22.12.: „die Grafik auf meinem Laptop ist extrem pixelig“).
 *
 * Früher wurde bei Ruckeln sofort die Auflösung gesenkt, bis auf die Hälfte je Richtung – ein kleines Bild bestand dann nur
 * noch aus rund 240 Zeilen. Jetzt gilt: scharf geht vor schnell.
 *  1. volle Schärfe, jedes Bild
 *  2. geht das nicht flüssig: volle Schärfe, dafür ruhige 30 Bilder je Sekunde (nach einer Weile wird Stufe 1 neu versucht)
 *  3. erst wenn auch das nicht reicht: etwas weniger Bildpunkte, nie unter der Grenze der Qualitätsstufe
 *  4. bleibt es dann zu langsam: „Automatisch“ schaltet eine Stufe herunter
 */
export class Bildregler {
  schaerfe = 1;
  halb = false;
  private min: number;
  private takt = 0;
  private letztes = 0;
  /** so viele Bilder nicht bewerten (am Anfang und nach jeder Änderung ruckelt es immer kurz) */
  private ruhe = 30;
  private amBoden = 0;
  private flott = 0;
  private versuchAb = 0;
  private wartezeit = 10_000;

  constructor(min: number) {
    this.min = min;
  }
  /** neue Qualitätsstufe: von vorn */
  neu(min: number) {
    Object.assign(this, new Bildregler(min));
  }
  /** Ist das nächste Bild fällig? Bei halber Bildrate frühestens 27 ms nach dem letzten */
  faellig(jetzt: number): boolean {
    return !this.halb || jetzt - this.letztes >= 27 || jetzt < this.letztes;
  }
  /** nach jedem gezeichneten Bild; true = dauerhaft zu langsam (eine Stufe herunter) */
  bild(jetzt: number): boolean {
    const abstand = jetzt - this.letztes;
    this.letztes = jetzt;
    // Pause, Klick oder Fenster im Hintergrund: sagt nichts über die Geschwindigkeit
    if (!(abstand > 0 && abstand < 400)) { this.ruhe = Math.max(this.ruhe, 6); return false; }
    this.takt = this.takt ? this.takt * 0.85 + abstand * 0.15 : abstand;
    if (this.ruhe > 0) { this.ruhe--; return false; }
    if (!this.halb) {
      if (this.takt <= 23) return false;
      this.halb = true;
      this.versuchAb = jetzt + this.wartezeit;
      this.wartezeit = Math.min(300_000, this.wartezeit * 2);
      this.warten(33);
      return false;
    }
    if (this.takt > 43) {
      this.flott = 0;
      if (this.schaerfe > this.min) {
        this.schaerfe = Math.max(this.min, Math.round(this.schaerfe * 90) / 100);
        this.warten(33);
      } else if (++this.amBoden > 90) {
        this.amBoden = 0;
        return true;
      }
    } else {
      this.amBoden = 0;
      if (this.takt > 37 || ++this.flott < 60) return false;
      this.flott = 0;
      if (this.schaerfe < 1) {
        this.schaerfe = Math.min(1, Math.round((this.schaerfe / 0.92) * 100) / 100);
        this.warten(33);
      } else if (jetzt > this.versuchAb) {
        this.halb = false;
        this.warten(16);
      }
    }
    return false;
  }
  private warten(takt: number) {
    this.takt = takt;
    this.ruhe = 24;
    this.flott = 0;
    this.amBoden = 0;
  }
}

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
/** Karten mit reichlich Luft für die Stufe „Ultra“ (ohne die kleinen 50er) */
const SEHR_STARK = /rtx (?![2-5]050)(a?\d{4})|gtx 10[78]0|\brx ?(5700|6[6-9]\d\d|7[6-9]\d\d|9\d{3})|arc b\d{3}|apple m\d (pro|max|ultra)/i;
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
  if (SEHR_STARK.test(chip) && kerne >= 6) return "ultra";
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
const WAHLEN: readonly GrafikWahl[] = ["auto", "ultra", "hoch", "mittel", "niedrig"];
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

const TIEFER: Record<GrafikStufe, GrafikStufe | null> = { ultra: "hoch", hoch: "mittel", mittel: "niedrig", niedrig: null };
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
