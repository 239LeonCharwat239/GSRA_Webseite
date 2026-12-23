// Lackierung der Autos in der 3D-Ansicht (Wunsch 07.12.): Farben und Muster aus iRacing, wahlweise eine eigene Farbe.
//
// iRacing nennt die Lackierung jedes Autos in der Sitzungsinfo als „CarDesignStr: 22,ff0000,ffffff,000000“ – Nummer des
// Musters und bis zu vier Farben. Die echten Muster-Vorlagen sind geschützt; die App zeichnet je Musternummer einen
// eigenen, vereinfachten Stil (Streifen, Teilung, Bänder …) in genau diesen Farben – dein Auto erkennst du sofort wieder.
// Dazu die Startnummer auf Türen bzw. Finne/Nase. Alles wird streng geprüft (nur Ziffern und Hex-Farben), Einstellungen
// bleiben im Gerätespeicher.

export type Lack = { muster: number; farben: string[] };
export type LackWahl = {
  /** dein Auto: wie in iRacing oder eine eigene Farbe */
  eigen: "iracing" | "farbe";
  farbe: string;
  /** Referenz: blau (zum Unterscheiden – oft fährst du gegen dich selbst) oder die Lackierung ihrer Runde */
  referenz: "blau" | "lack";
  nummer: boolean;
};

const MUSTER = /^(\d{1,3})((?:,[0-9a-f]{6}){1,4})$/;
const FARBE = /^#[0-9a-f]{6}$/;
const SCHLUESSEL = "gsra.lack";
export const DU_FARBE = "#ffcc00";
export const REF_FARBE = "#4d8dff";
/** so viele eigene Stile zeichnet die App (Musternummer modulo) */
export const STILE = 8;

/** „22,FF0000,ffffff,000000“ → { muster: 22, farben: ["#ff0000", …] }; alles andere → null */
export function lackLesen(roh: unknown): Lack | null {
  if (typeof roh !== "string" || roh.length > 40) return null;
  const m = MUSTER.exec(roh.trim().toLowerCase());
  if (!m) return null;
  return { muster: Number(m[1]), farben: m[2].slice(1).split(",").map((f) => `#${f}`) };
}

/** geprüfte Lackierung in der Form, wie sie gespeichert wird („22,ff0000,ffffff“), sonst null */
export function lackNormal(roh: unknown): string | null {
  return lackLesen(roh) ? (roh as string).trim().toLowerCase() : null;
}

/** Startnummer: nur Ziffern und Buchstaben, höchstens 3 Zeichen (iRacing: „42“, „7b“) */
export function nummerLesen(roh: unknown): string | null {
  if (typeof roh !== "string") return null;
  const n = roh.replace(/[^0-9a-z]/gi, "").slice(0, 3);
  return n || null;
}

/** Farbe aus Hex (#rrggbb) als 0…1 – ungültig → null */
export function hexRgb(f: string): [number, number, number] | null {
  if (!FARBE.test(f)) return null;
  return [parseInt(f.slice(1, 3), 16) / 255, parseInt(f.slice(3, 5), 16) / 255, parseInt(f.slice(5, 7), 16) / 255];
}

const STANDARD: LackWahl = { eigen: "iracing", farbe: DU_FARBE, referenz: "blau", nummer: true };

export function lackWahlPruefen(roh: unknown): LackWahl {
  const o = (roh && typeof roh === "object" ? roh : {}) as Record<string, unknown>;
  const farbe = typeof o.farbe === "string" && FARBE.test(o.farbe.toLowerCase()) ? o.farbe.toLowerCase() : STANDARD.farbe;
  return {
    eigen: o.eigen === "farbe" ? "farbe" : "iracing",
    farbe,
    referenz: o.referenz === "lack" ? "lack" : "blau",
    nummer: o.nummer !== false,
  };
}

let stand: LackWahl | null = null;
const hoerer = new Set<() => void>();
export function lackWahl(): LackWahl {
  if (stand) return stand;
  try {
    stand = lackWahlPruefen(JSON.parse(localStorage.getItem(SCHLUESSEL) ?? "null"));
  } catch {
    stand = { ...STANDARD };
  }
  return stand;
}
export function lackWahlSetzen(teil: Partial<LackWahl>): void {
  stand = lackWahlPruefen({ ...lackWahl(), ...teil });
  try {
    localStorage.setItem(SCHLUESSEL, JSON.stringify(stand));
  } catch {
    /* privater Modus: nur für diese Sitzung */
  }
  for (const f of hoerer) f();
}
export function beiLack(f: () => void): () => void {
  hoerer.add(f);
  return () => hoerer.delete(f);
}

/** Standard ohne eigene Lackierung: Rundenfarbe mit dunklem Fuß und feiner Trennlinie – wie ein Rennwagen, nicht wie ein
 *  einfarbiges Modell (Wunsch 23.12.); die Farbe der Runde bleibt auf den ersten Blick erkennbar */
export const RENNDESIGN = STILE;
/** Was die 3D-Ansicht zeichnet: Stil (−1 = einfarbig, `RENNDESIGN` = Standard), drei Farben (0…1) und die Nummer (oder null) */
export type AutoLack = { stil: number; farben: [[number, number, number], [number, number, number], [number, number, number]]; nummer: string | null };

/** Kontrastfarbe zu einer Farbe (für Muster mit nur einer Farbe): sehr hell → fast schwarz, sonst weiß */
function kontrast(c: [number, number, number]): [number, number, number] {
  const hell = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return hell > 0.6 ? [0.08, 0.08, 0.09] : [0.95, 0.95, 0.96];
}

/**
 * Lackierung eines Autos in der 3D-Ansicht. rolle „du“ = deine Runde, „referenz“ = die Vergleichsrunde.
 * lack/nummer = aus iRacing (Sitzung oder gespeicherte Runde), ungeprüft – wird hier geprüft.
 */
export function autoLack(rolle: "du" | "referenz", lack: unknown, nummer: unknown, wahl: LackWahl = lackWahl()): AutoLack {
  const einfach = (hex: string): AutoLack => {
    const c = hexRgb(hex) ?? [1, 0.8, 0];
    return { stil: RENNDESIGN, farben: [c, [0.045, 0.047, 0.055], kontrast(c)], nummer: wahl.nummer ? nummerLesen(nummer) : null };
  };
  if (rolle === "referenz" && wahl.referenz === "blau") return einfach(REF_FARBE);
  if (rolle === "du" && wahl.eigen === "farbe") return einfach(wahl.farbe);
  const l = lackLesen(lack);
  if (!l) return einfach(rolle === "du" ? DU_FARBE : REF_FARBE);
  const f = l.farben.map((x) => hexRgb(x)!);
  const c1 = f[0], c2 = f[1] ?? kontrast(c1), c3 = f[2] ?? kontrast(c2);
  return { stil: l.muster % STILE, farben: [c1, c2, c3], nummer: wahl.nummer ? nummerLesen(nummer) : null };
}
