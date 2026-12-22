// Blick frei bewegen in den 3D-Ansichten (Wunsch 06.12.: „die kleine Ansicht in der Ecke und die 3D-Perspektiven
// verschieben können“): Ziehen dreht um das Blickziel, Shift- oder Rechts-Ziehen (zwei Finger) verschiebt, zwei Finger
// zoomen und drehen. Doppelklick setzt zurück (macht der Besitzer). Reine Rechnung (blickAnwenden) ist ohne Fenster prüfbar.

export type V3 = [number, number, number];
/** Abweichung vom Standard-Blick: drehung/neigung in Bogenmaß, rechts/vor in Metern (relativ zur Blickrichtung) */
export type Blick = { drehung: number; neigung: number; rechts: number; vor: number };
export const BLICK_NULL: Blick = Object.freeze({ drehung: 0, neigung: 0, rechts: 0, vor: 0 });

const NEIGUNG = [-0.7, 1.45] as const;
const SCHIEB_MAX = 250;
const GRAD = Math.PI / 180;

export const blickVeraendert = (b: Blick | null | undefined): boolean =>
  !!b && (Math.abs(b.drehung) > 1e-3 || Math.abs(b.neigung) > 1e-3 || Math.abs(b.rechts) > 0.05 || Math.abs(b.vor) > 0.05);

/** Grenzen: Neigung nicht unter den Boden oder über Kopf, Verschieben höchstens 250 m, Drehung auf ±π gefaltet */
export function blickBegrenzen(b: Blick): Blick {
  const zahl = (x: number) => (Number.isFinite(x) ? x : 0);
  let d = zahl(b.drehung) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return {
    drehung: d,
    neigung: Math.max(NEIGUNG[0], Math.min(NEIGUNG[1], zahl(b.neigung))),
    rechts: Math.max(-SCHIEB_MAX, Math.min(SCHIEB_MAX, zahl(b.rechts))),
    vor: Math.max(-SCHIEB_MAX, Math.min(SCHIEB_MAX, zahl(b.vor))),
  };
}

/** Kamera um das Ziel drehen/neigen und beides verschieben. Abstand bleibt; Blick bleibt zwischen 3° und 86° über dem Boden */
export function blickAnwenden(auge: V3, ziel: V3, b: Blick): { auge: V3; ziel: V3 } {
  const dx = auge[0] - ziel[0], dy = auge[1] - ziel[1], dz = auge[2] - ziel[2];
  const D = Math.hypot(dx, dy, dz);
  if (!(D > 1e-6)) return { auge, ziel };
  const phi = Math.atan2(dx, dy) + b.drehung;
  const theta = Math.max(3 * GRAD, Math.min(86 * GRAD, Math.atan2(dz, Math.hypot(dx, dy)) + b.neigung));
  // Blickrichtung waagerecht (vom Auge zum Ziel) und rechts davon
  const vx = -Math.sin(phi), vy = -Math.cos(phi);
  const rx = vy, ry = -vx;
  const z: V3 = [ziel[0] + rx * b.rechts + vx * b.vor, ziel[1] + ry * b.rechts + vy * b.vor, ziel[2]];
  const a: V3 = [z[0] + Math.sin(phi) * Math.cos(theta) * D, z[1] + Math.cos(phi) * Math.cos(theta) * D, z[2] + Math.sin(theta) * D];
  return { auge: a, ziel: z };
}

/** Fährt ein anderes Auto zwischen Kamera und gezeigtem Auto, verdeckt es genau das, was man sehen will (Fund 22.12.: die
 *  Referenz klebte dicht hinter dem eigenen Auto). 1 = steht nicht im Weg, 0 = ganz ausblenden. */
export function freieSicht(auge: V3, eigenes: V3, anderes: V3): number {
  const a = [eigenes[0] - auge[0], eigenes[1] - auge[1], eigenes[2] - auge[2]], weit = Math.hypot(a[0], a[1], a[2]);
  if (weit < 0.5) return 1;
  const b = [anderes[0] - auge[0], anderes[1] - auge[1], anderes[2] - auge[2]];
  const laengs = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / weit;
  const quer = Math.sqrt(Math.max(0, b[0] * b[0] + b[1] * b[1] + b[2] * b[2] - laengs * laengs));
  const grenze = (x: number) => Math.max(0, Math.min(1, x));
  // im Verhältnis zum Abstand der Kamera (weit herausgezoomt stört es nicht): übliche Verfolgeransicht (9 m) = ab 2 m
  // dahinter langsam ausblenden, ab 5 m ganz; seitlich versetzt (über 2,6 m) bleibt es stehen
  return Math.max(grenze((laengs / weit - 0.47) / 0.31), grenze(quer - 1.6));
}

/** Meter je Bildschirm-Pixel am Blickziel (für „verschieben“: der Boden bleibt unter dem Finger) */
export function massstabFuer(auge: V3, ziel: V3, fov: number, hoeheCss: number): number {
  const D = Math.hypot(auge[0] - ziel[0], auge[1] - ziel[1], auge[2] - ziel[2]);
  return hoeheCss > 0 && D > 0 ? (2 * D * Math.tan(fov / 2)) / hoeheCss : 0.1;
}

export type Gesten = {
  /** darf gerade gedreht/verschoben werden (z. B. nicht im Cockpit) */
  aktiv?: () => boolean;
  blick: () => Blick;
  setzen: (b: Blick) => void;
  /** Meter je CSS-Pixel am Blickziel (aus dem letzten Bild) */
  massstab: () => number;
  /** zwei Finger auseinander/zusammen */
  zoomen?: (faktor: number) => void;
  /** kurzer Tipp/Klick ohne Ziehen: Stelle im Element (CSS-Pixel) */
  tippen?: (x: number, y: number) => void;
};

/** Zeiger-Gesten auf einem Bild: Ziehen = drehen, Shift/Rechts/zwei Finger = verschieben, zwei Finger = zoomen */
export function gestenEinrichten(el: HTMLElement, g: Gesten): void {
  const finger = new Map<number, { x: number; y: number }>();
  let start: { x: number; y: number; t: number; schieben: boolean } | null = null;
  let modus: "drehen" | "schieben" | "aus" | null = null;
  let zwei: { abstand: number; winkel: number; mx: number; my: number } | null = null;
  const zweiMessen = () => {
    const [a, b] = [...finger.values()];
    if (!a || !b) return null;
    return { abstand: Math.hypot(a.x - b.x, a.y - b.y), winkel: Math.atan2(b.y - a.y, b.x - a.x), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  };
  const darf = () => g.aktiv?.() ?? true;
  const schieben = (dx: number, dy: number) => {
    const m = g.massstab();
    const b = g.blick();
    g.setzen(blickBegrenzen({ ...b, rechts: b.rechts - dx * m, vor: b.vor + dy * m * 1.6 }));
  };

  el.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0 && e.button !== 2) return;
    finger.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { el.setPointerCapture(e.pointerId); } catch { /* schon losgelassen */ }
    if (finger.size === 1) {
      start = { x: e.clientX, y: e.clientY, t: performance.now(), schieben: e.button === 2 || e.shiftKey };
      modus = null;
    } else {
      start = null;
      zwei = zweiMessen();
    }
  });
  el.addEventListener("pointermove", (e) => {
    const alt = finger.get(e.pointerId);
    if (!alt) return;
    // Maus ohne gedrückte Taste, obwohl wir noch „ziehen“: das Loslassen ging verloren (Fenster/Vollbild, Kontextmenü,
    // anderes Programm). Fehler 07.12. am PC: danach drehte jede Mausbewegung das Bild („zittert“) und nichts war mehr
    // anklickbar – jetzt sofort beenden.
    if (e.pointerType === "mouse" && e.buttons === 0) {
      los(e, false);
      return;
    }
    const neu = { x: e.clientX, y: e.clientY };
    finger.set(e.pointerId, neu);
    if (finger.size === 1 && start) {
      if (modus == null) {
        if (Math.hypot(neu.x - start.x, neu.y - start.y) <= 6) return;
        modus = !darf() ? "aus" : start.schieben ? "schieben" : "drehen";
        el.classList.toggle("zieht", modus !== "aus");
      }
      const dx = neu.x - alt.x, dy = neu.y - alt.y;
      if (modus === "drehen") {
        const b = g.blick();
        g.setzen(blickBegrenzen({ ...b, drehung: b.drehung - dx * 0.008, neigung: b.neigung + dy * 0.006 }));
      } else if (modus === "schieben") schieben(dx, dy);
      return;
    }
    if (finger.size === 2 && zwei) {
      const jetzt = zweiMessen();
      if (!jetzt) return;
      if (zwei.abstand > 10 && jetzt.abstand > 10) g.zoomen?.(jetzt.abstand / zwei.abstand);
      if (darf()) {
        schieben(jetzt.mx - zwei.mx, jetzt.my - zwei.my);
        let dw = jetzt.winkel - zwei.winkel;
        if (dw > Math.PI) dw -= 2 * Math.PI;
        if (dw < -Math.PI) dw += 2 * Math.PI;
        const b = g.blick();
        if (Math.abs(dw) > 0.002) g.setzen(blickBegrenzen({ ...b, drehung: b.drehung - dw }));
      }
      zwei = jetzt;
    }
  });
  function los(e: PointerEvent, tipp: boolean) {
    const s = start;
    const warZiehen = modus != null;
    if (!finger.has(e.pointerId)) return;
    finger.delete(e.pointerId);
    try { if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId); } catch { /* schon frei */ }
    if (finger.size < 2) zwei = null;
    if (finger.size === 0) {
      start = null;
      modus = null;
      el.classList.remove("zieht");
    }
    if (tipp && s && !warZiehen && finger.size === 0 && performance.now() - s.t <= 600 && Math.hypot(e.clientX - s.x, e.clientY - s.y) <= 8) {
      const r = el.getBoundingClientRect();
      g.tippen?.(e.clientX - r.left, e.clientY - r.top);
    }
  }
  el.addEventListener("pointerup", (e) => los(e, e.button === 0 || e.pointerType !== "mouse"));
  el.addEventListener("pointercancel", (e) => los(e, false));
  // Fang verloren (z. B. Fenster wechselt in den Vollbildmodus) oder Fenster verliert den Fokus: alles loslassen
  el.addEventListener("lostpointercapture", (e) => los(e, false));
  window.addEventListener("blur", () => {
    finger.clear();
    start = null;
    modus = null;
    zwei = null;
    el.classList.remove("zieht");
  });
  // Rechts-Ziehen = verschieben: kein Kontextmenü über dem Bild
  el.addEventListener("contextmenu", (e) => { if (darf()) e.preventDefault(); });
}
