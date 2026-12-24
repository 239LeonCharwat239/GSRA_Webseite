// Farben der App (Wunsch 23.12.: „Hell-Dunkel-Modus und vielleicht noch andere Farbenmodus“): Modus (Dunkel, Hell, wie Windows,
// Tiefschwarz) und Farbwelt (GSRA oder andere, auch eigene Farben). Gesetzt werden nur data-modus und wenige CSS-Variablen am
// <html> (stil.css rechnet den Rest). Die Wahl liegt nur im Gerätespeicher dieser App und wird beim Lesen streng geprüft.
// Messfarben (du gelb, Referenz blau) bleiben in jeder Farbwelt gleich, damit Diagramme und Erklärungen immer stimmen.

export type Modus = "dunkel" | "hell" | "windows" | "schwarz";
export type Welt = "gsra" | "rennrot" | "renngruen" | "violett" | "papaya" | "silber" | "eigen";
export type Farbwahl = { modus: Modus; welt: Welt; beruehrt: string; aktion: string };

export const MODUS_NAME: Record<Modus, string> = { dunkel: "Dunkel", hell: "Hell", windows: "Windows", schwarz: "Schwarz" };
/** beruehrt = gewählt und berührt (bei GSRA Blau), aktion = Knöpfe und Hervorhebungen (bei GSRA Gelb) */
export const WELTEN: Record<Exclude<Welt, "eigen">, { name: string; beruehrt: string; aktion: string }> = {
  gsra: { name: "GSRA", beruehrt: "#0055ff", aktion: "#ffcc00" },
  rennrot: { name: "Rennrot", beruehrt: "#c8102e", aktion: "#ffb703" },
  renngruen: { name: "Renngrün", beruehrt: "#00784a", aktion: "#e9c46a" },
  violett: { name: "Violett", beruehrt: "#6d3df5", aktion: "#ffa94d" },
  papaya: { name: "Papaya", beruehrt: "#0077b6", aktion: "#ff8000" },
  silber: { name: "Silber", beruehrt: "#566176", aktion: "#cfd6e2" },
};
const MODI: readonly Modus[] = ["dunkel", "hell", "windows", "schwarz"];
const SCHLUESSEL = "gsra.farben";
const STANDARD: Farbwahl = { modus: "dunkel", welt: "gsra", beruehrt: WELTEN.gsra.beruehrt, aktion: WELTEN.gsra.aktion };

// ---------------------------------------------------------------- Farben rechnen (rein, getestet)
/** nur #rrggbb, sonst der Ersatzwert */
export const hexPruefen = (roh: unknown, sonst: string): string => (typeof roh === "string" && /^#[0-9a-f]{6}$/i.test(roh) ? roh.toLowerCase() : sonst);
const teile = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const alsHex = (rgb: readonly number[]) => `#${rgb.map((w) => Math.round(Math.max(0, Math.min(255, w))).toString(16).padStart(2, "0")).join("")}`;
export function leuchtdichte(hex: string): number {
  const [r, g, b] = teile(hex).map((w) => { const c = w / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** Kontrast nach WCAG: 1 = gleich, 21 = Schwarz auf Weiß; ab 4,5 ist normale Schrift gut lesbar */
export function kontrast(a: string, b: string): number {
  const x = leuchtdichte(a), y = leuchtdichte(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
export function mischen(a: string, b: string, anteil: number): string {
  const x = teile(a), y = teile(b);
  return alsHex(x.map((w, i) => w + (y[i]! - w) * anteil));
}
/** dieselbe Farbe, so weit aufgehellt (oder abgedunkelt), bis sie auf dem Grund lesbar ist */
export function lesbar(farbe: string, grund: string, ziel = 4.5): string {
  const richtung = leuchtdichte(grund) < 0.18 ? "#ffffff" : "#000000";
  for (let i = 0; i <= 50; i++) {
    const f = mischen(farbe, richtung, i / 50);
    if (kontrast(f, grund) >= ziel) return f;
  }
  return richtung;
}
/** Schrift auf einer farbigen Fläche: Weiß oder fast Schwarz – was besser lesbar ist */
export const schriftAuf = (flaeche: string): string => (kontrast("#ffffff", flaeche) >= kontrast("#111111", flaeche) ? "#ffffff" : "#111111");

/** Die Variablen einer Farbwelt – Grundlage sind nur die zwei Farben */
export function weltVariablen(beruehrt: string, aktion: string): Record<string, string> {
  const gsra = beruehrt === WELTEN.gsra.beruehrt && aktion === WELTEN.gsra.aktion;
  return {
    "--blau": beruehrt,
    "--blau-hell": gsra ? "#4d8dff" : lesbar(beruehrt, "#23262e", 4.6),
    "--gelb": aktion,
    "--auf-blau": schriftAuf(beruehrt),
    "--auf-gelb": schriftAuf(aktion),
    "--gelb-d": lesbar(aktion, "#23262e", 4.6),
    "--gelb-h": lesbar(aktion, "#e4e8ef", 4.6),
    "--blau-h": lesbar(beruehrt, "#e4e8ef", 4.6),
    "--slogan-blau": gsra ? beruehrt : lesbar(beruehrt, "#0b0c10", 3.3),
  };
}

/** Farben der Welt für gezeichnete Bilder (Diagramm, 3D-Anzeige, Lenkrad): auf dunklem Grund lesbar, Schrift passend dazu */
export type BildFarben = { beruehrt: string; aktion: string; aufAktion: string };
export const bildFarbenAus = (beruehrt: string, aktion: string): BildFarben => {
  const a = lesbar(aktion, "#0b0c10", 4.6);
  return { beruehrt: lesbar(beruehrt, "#0b0c10", 3), aktion: a, aufAktion: schriftAuf(a) };
};
/** „rgba(…)“ aus #rrggbb und Deckkraft */
export const hexMitAlpha = (hex: string, a: number): string => `rgba(${teile(hex).join(",")},${a})`;

/** Dieselbe Farbwelt für die GSRA-Seiten in der App (Messenger, Marktplatz, Setups …; Wunsch 24.12.: „dann soll schon die ganze
 *  App so sein“): alle Blau- und Gelbtöne aus style.css. GSRA auf dunklem Grund braucht nichts, dort stehen genau diese Werte. */
export function seitenVariablen(beruehrt: string, aktion: string, hell: boolean): Record<string, string> {
  const gsra = beruehrt === WELTEN.gsra.beruehrt && aktion === WELTEN.gsra.aktion;
  if (gsra && !hell) return {};
  const rgb = (hex: string) => teile(hex).join(", ");
  const blauH = lesbar(beruehrt, "#e4e8ef", 5.6), gelbH = lesbar(aktion, "#e4e8ef", 5.2); // mit Reserve für getönte Flächen
  const linie = hell ? blauH : lesbar(beruehrt, "#23262e", 4.6), blauHell = hell ? blauH : lesbar(beruehrt, "#23262e", 5.6), gelbSchrift = hell ? gelbH : lesbar(aktion, "#23262e", 4.6);
  return {
    "--gsra-blue": beruehrt,
    "--gsra-blue-rgb": rgb(beruehrt),
    "--gsra-blue-light": linie,
    "--gsra-blue-light-rgb": rgb(linie),
    "--blau-kraft": mischen(beruehrt, "#ffffff", 0.16),
    "--blau-tief": mischen(beruehrt, "#000000", 0.25),
    "--blau-nacht": hell ? mischen(beruehrt, "#ffffff", 0.86) : mischen(beruehrt, "#0b0c10", 0.72),
    "--blau-hell": blauHell,
    "--blau-zart": hell ? blauH : mischen(blauHell, "#ffffff", 0.38),
    "--blau-hauch": hell ? blauH : mischen(blauHell, "#ffffff", 0.72),
    "--blau-schrift": hell ? blauH : lesbar(beruehrt, "#0b0c10", 3.3),
    "--blau-auf-gelb": lesbar(beruehrt, mischen(aktion, "#000000", 0.06), 6.5),
    "--auf-blau": schriftAuf(beruehrt),
    "--gsra-yellow": aktion,
    "--gsra-yellow-rgb": rgb(aktion),
    "--gelb-schrift": gelbSchrift,
    "--gelb-licht": lesbar(aktion, "#0b0c10", 5),
    "--gelb-hell": mischen(aktion, "#ffffff", 0.25),
    "--gelb-tief": mischen(aktion, "#000000", 0.06),
    "--gelb-zart": hell ? gelbH : mischen(gelbSchrift, "#ffffff", 0.6),
    "--gelb-nacht": lesbar(mischen(aktion, "#000000", 0.7), aktion, 4.6),
    "--auf-gelb": schriftAuf(aktion),
    "--flaeche-ton": hell ? "#f7f9fc" : mischen("#15161a", beruehrt, 0.1),
  };
}

/** Gespeicherten Wert streng prüfen – Unbekanntes fällt auf den Standard zurück */
export function farbenPruefen(roh: unknown): Farbwahl {
  if (!roh || typeof roh !== "object") return { ...STANDARD };
  const o = roh as Record<string, unknown>;
  const welt = o.welt === "eigen" || (typeof o.welt === "string" && Object.hasOwn(WELTEN, o.welt)) ? (o.welt as Welt) : "gsra";
  return {
    modus: MODI.includes(o.modus as Modus) ? (o.modus as Modus) : "dunkel",
    welt,
    beruehrt: hexPruefen(o.beruehrt, STANDARD.beruehrt),
    aktion: hexPruefen(o.aktion, STANDARD.aktion),
  };
}
/** Welcher Modus wirklich gilt („wie Windows“ aufgelöst) */
export const modusAufloesen = (m: Modus, windowsHell: boolean): Exclude<Modus, "windows"> => (m === "windows" ? (windowsHell ? "hell" : "dunkel") : m);
export const weltFarben = (w: Farbwahl): { beruehrt: string; aktion: string } => (w.welt === "eigen" ? { beruehrt: w.beruehrt, aktion: w.aktion } : WELTEN[w.welt]);

// ---------------------------------------------------------------- Anwenden und merken
const speicher = (): Storage | null => { try { return typeof localStorage !== "undefined" ? localStorage : null; } catch { return null; } };
const windowsHell = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: light)") : null;
let stand: Farbwahl = (() => { try { return farbenPruefen(JSON.parse(speicher()?.getItem(SCHLUESSEL) ?? "null")); } catch { return { ...STANDARD }; } })();

/** Farben für die eingebetteten GSRA-Seiten: Modus und die Töne aus seitenVariablen() */
export type SeitenFarben = { modus: Exclude<Modus, "windows">; werte: Record<string, string> };
const seitenFarben = (): SeitenFarben => {
  const modus = modusAufloesen(stand.modus, windowsHell?.matches ?? false), f = weltFarben(stand);
  return { modus, werte: seitenVariablen(f.beruehrt, f.aktion, modus === "hell") };
};
let bild: BildFarben = bildFarbenAus(weltFarben(stand).beruehrt, weltFarben(stand).aktion);
export const bildFarben = (): BildFarben => bild;
let anSeiten: ((f: SeitenFarben) => void) | null = null;
/** meldet die Farben sofort und bei jeder Änderung (webbereich.ts gibt sie an die Seiten weiter) */
export function beiSeitenFarben(f: (farben: SeitenFarben) => void): void {
  anSeiten = f;
  f(seitenFarben());
}

function anwenden(): void {
  if (typeof document === "undefined") return;
  const html = document.documentElement;
  html.dataset.modus = modusAufloesen(stand.modus, windowsHell?.matches ?? false);
  const f = weltFarben(stand);
  for (const [name, wert] of Object.entries(weltVariablen(f.beruehrt, f.aktion))) html.style.setProperty(name, wert);
  bild = bildFarbenAus(f.beruehrt, f.aktion);
  anSeiten?.(seitenFarben());
}
windowsHell?.addEventListener?.("change", () => { if (stand.modus === "windows") anwenden(); });
anwenden();

export const farben = (): Farbwahl => ({ ...stand });
export function farbenSetzen(neu: Partial<Farbwahl>): void {
  stand = farbenPruefen({ ...stand, ...neu });
  try { speicher()?.setItem(SCHLUESSEL, JSON.stringify(stand)); } catch { /* Speicher voll oder gesperrt: gilt bis zum Neustart */ }
  anwenden();
}

// ---------------------------------------------------------------- Auswahl im Dialog „Anzeige“
export function farbwahlEinrichten(modusFeld: HTMLElement | null, weltFeld: HTMLElement | null, eigen: { feld: HTMLElement | null; beruehrt: HTMLInputElement | null; aktion: HTMLInputElement | null }): () => void {
  const knopf = (klasse: string, name: string, punkte: readonly string[], klick: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = klasse;
    const p = document.createElement("span");
    p.className = "fw-punkte";
    p.setAttribute("aria-hidden", "true");
    for (const farbe of punkte) { const i = document.createElement("i"); i.style.setProperty("background", farbe); p.append(i); }
    b.append(p, name);
    b.addEventListener("click", klick);
    return b;
  };
  const MUSTER: Record<Modus, readonly string[]> = { dunkel: ["#0b0c10", "#23262e"], hell: ["#ffffff", "#dfe4ec"], windows: ["#ffffff", "#0b0c10"], schwarz: ["#000000", "#0d0e12"] };
  const modi = new Map<Modus, HTMLButtonElement>(), welten = new Map<Welt, HTMLButtonElement>();
  for (const m of MODI) {
    const b = knopf("fw-knopf", MODUS_NAME[m], MUSTER[m], () => { farbenSetzen({ modus: m }); zeigen(); });
    modi.set(m, b);
    modusFeld?.append(b);
  }
  for (const [w, x] of Object.entries(WELTEN) as Array<[Exclude<Welt, "eigen">, (typeof WELTEN)["gsra"]]>) {
    const b = knopf("fw-knopf", x.name, [x.beruehrt, x.aktion], () => { farbenSetzen({ welt: w }); zeigen(); });
    welten.set(w, b);
    weltFeld?.append(b);
  }
  // Eigene Farben: startet mit den Farben, die man gerade sieht
  const b = knopf("fw-knopf", "Eigene", [stand.beruehrt, stand.aktion], () => { if (stand.welt !== "eigen") farbenSetzen({ welt: "eigen", ...weltFarben(stand) }); zeigen(); });
  welten.set("eigen", b);
  weltFeld?.append(b);
  const zeigen = () => {
    for (const [m, k] of modi) k.setAttribute("aria-pressed", String(stand.modus === m));
    for (const [w, k] of welten) k.setAttribute("aria-pressed", String(stand.welt === w));
    const [p1, p2] = [...b.querySelectorAll<HTMLElement>(".fw-punkte i")];
    p1?.style.setProperty("background", stand.beruehrt);
    p2?.style.setProperty("background", stand.aktion);
    if (eigen.feld) eigen.feld.hidden = stand.welt !== "eigen";
    if (eigen.beruehrt) eigen.beruehrt.value = stand.beruehrt;
    if (eigen.aktion) eigen.aktion.value = stand.aktion;
  };
  eigen.beruehrt?.addEventListener("input", () => { farbenSetzen({ beruehrt: eigen.beruehrt!.value }); zeigen(); });
  eigen.aktion?.addEventListener("input", () => { farbenSetzen({ aktion: eigen.aktion!.value }); zeigen(); });
  return zeigen;
}