// Automodelle aus Blender (Wunsch 22.12.: „3D-Automodelle nochmal überarbeiten“). Gebaut werden sie mit werkzeuge/autos/ –
// eigene Formen, keine Nachbildung eines bestimmten Autos. Hier werden die kleinen Dateien (autos/*.auto) geladen, geprüft und
// in das Format der Szene gebracht. Fehlt eine Datei oder ist sie kaputt, zeichnet die Szene das einfachere Modell aus
// automodelle.ts.
//
// Aufbau einer Datei (alles klein-endig): „GSA2“, Zahl der Ecken, der Dreiecke, der Dreiecke vor der Scheibe (Haube fürs
// Cockpit), der Werkstoffe; je Werkstoff Material-Nummer und Farbe; dann Ort (0,1 mm), Normale, Werkstoff und Himmelslicht je
// Ecke und zuletzt drei Eckennummern je Dreieck.
import type { AutoTyp } from "./automodelle.ts";

/** Bauform: bei GT-Wagen nach der Lage des Motors – so unterscheiden sich die Autos auch innerhalb einer Klasse */
export type Bauform = "gt-front" | "gt-mitte" | "gt-heck" | "cup" | "prototyp" | "formel";
export type Lenkradform = "lenkrad-gt" | "lenkrad-formel" | "lenkrad-prototyp" | "lenkrad-cup";
/** ecken: zehn Werte wie in automodelle.ts; das Himmelslicht steckt im Nachkommateil der Material-Nummer (siehe LICHT_ANTEIL) */
export type AutoDatei = { ecken: Float32Array; folge: Uint32Array; haube: number };

/** Material + (1 − Himmelslicht) · LICHT_ANTEIL: ganze Zahlen (alle anderen Modelle) heißen volles Licht */
export const LICHT_ANTEIL = 0.9;
const MATERIALIEN = [0, 1, 4, 5, 9, 11, 12];
const KOPF = 20, JE_WERKSTOFF = 4, JE_ECKE = 11, HOECHSTENS = 200_000;

/** Bauform aus dem Namen des Autos (iRacing CarScreenName) und seiner Art */
export function bauformFuer(name: string | null | undefined, typ: AutoTyp): Bauform {
  if (typ !== "gt") return typ;
  const n = (name ?? "").toLowerCase();
  if (/cayman|718/.test(n)) return "gt-mitte";
  if (/porsche|\b911\b|\b99[12]\b|\bruf\b/.test(n)) return "gt-heck";
  if (/ferrari|lamborghini|hurac|mclaren|\br8\b|\bnsx\b|\bc8|z06|ford gt\b|\bmc20\b|maserati|lotus/.test(n)) return "gt-mitte";
  return "gt-front";
}

/** Datei prüfen und auspacken; null, wenn etwas nicht stimmt */
export function autoLesen(b: ArrayBuffer): AutoDatei | null {
  if (b.byteLength < KOPF) return null;
  const d = new DataView(b);
  // „GSA2“: Autos in 0,1 mm; „GSL2“: Lenkräder in 0,02 mm
  const kennung = d.getUint32(0, false), mass = kennung === 0x47534132 ? 10_000 : kennung === 0x47534c32 ? 50_000 : 0;
  if (!mass) return null;
  const n = d.getUint32(4, true), dreiecke = d.getUint32(8, true), haube = d.getUint32(12, true), stoffe = d.getUint32(16, true);
  if (!n || !dreiecke || n > HOECHSTENS || dreiecke > HOECHSTENS || haube > dreiecke || !stoffe || stoffe > 64) return null;
  const kurz = n <= 65_536, vor = KOPF + stoffe * JE_WERKSTOFF, ende = vor + n * JE_ECKE, folgeAb = ende + ((4 - (ende % 4)) % 4);
  if (b.byteLength !== folgeAb + dreiecke * 3 * (kurz ? 2 : 4)) return null;
  const farben = new Uint8Array(b, KOPF, stoffe * JE_WERKSTOFF), norm = new Int8Array(b, vor + n * 6, n * 3), stoff = new Uint8Array(b, vor + n * 9, n), licht = new Uint8Array(b, vor + n * 10, n);
  for (let s = 0; s < stoffe; s++) if (!MATERIALIEN.includes(farben[s * 4])) return null;
  const ecken = new Float32Array(n * 10);
  for (let i = 0; i < n; i++) {
    const o = i * 10, s = stoff[i] * 4;
    if (stoff[i] >= stoffe) return null;
    for (let k = 0; k < 3; k++) ecken[o + k] = d.getInt16(vor + (i * 3 + k) * 2, true) / mass;
    const nx = norm[i * 3], ny = norm[i * 3 + 1], nz = norm[i * 3 + 2], l = Math.hypot(nx, ny, nz) || 1;
    ecken[o + 3] = nx / l;
    ecken[o + 4] = ny / l;
    ecken[o + 5] = l === 1 && !nx && !ny && !nz ? 1 : nz / l;
    for (let k = 0; k < 3; k++) ecken[o + 6 + k] = farben[s + 1 + k] / 255;
    ecken[o + 9] = farben[s] + (1 - licht[i] / 255) * LICHT_ANTEIL;
  }
  const folge = Uint32Array.from(kurz ? new Uint16Array(b, folgeAb, dreiecke * 3) : new Uint32Array(b, folgeAb, dreiecke * 3));
  for (let i = 0; i < folge.length; i++) if (folge[i] >= n) return null;
  return { ecken, folge, haube: haube * 3 };
}

/** gebaute Dateien; fehlt eine Bauform, zeigt die Szene das einfachere Modell */
const DATEIEN: Partial<Record<Bauform | Lenkradform, string>> = {
  "gt-front": new URL("./autos/gt-front.auto", import.meta.url).href,
  "gt-mitte": new URL("./autos/gt-mitte.auto", import.meta.url).href,
  "gt-heck": new URL("./autos/gt-heck.auto", import.meta.url).href,
  cup: new URL("./autos/cup.auto", import.meta.url).href,
  prototyp: new URL("./autos/prototyp.auto", import.meta.url).href,
  formel: new URL("./autos/formel.auto", import.meta.url).href,
  "lenkrad-gt": new URL("./autos/lenkrad-gt.auto", import.meta.url).href,
  "lenkrad-formel": new URL("./autos/lenkrad-formel.auto", import.meta.url).href,
  "lenkrad-prototyp": new URL("./autos/lenkrad-prototyp.auto", import.meta.url).href,
  "lenkrad-cup": new URL("./autos/lenkrad-cup.auto", import.meta.url).href,
};
const geladen = new Map<Bauform | Lenkradform, AutoDatei | null | "laedt">();
/** Laden anstoßen; true = fertig (oder es gibt nichts zu laden) */
export function autoBereit(form: Bauform | Lenkradform): boolean {
  const da = geladen.get(form), url = DATEIEN[form];
  if (da !== undefined) return da !== "laedt";
  if (!url || typeof fetch !== "function") { geladen.set(form, null); return true; }
  geladen.set(form, "laedt");
  // höchstens vier Sekunden warten – dann geht es mit dem einfacheren Modell los
  void fetch(url, { signal: AbortSignal.timeout(4000) }).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((b) => { geladen.set(form, autoLesen(b)); })
    .catch(() => { geladen.set(form, null); });
  return false;
}
/** geladenes Modell oder null (noch nicht da, fehlt, kaputt) */
export function autoFuer(form: Bauform | Lenkradform | undefined): AutoDatei | null {
  if (!form) return null;
  if (!geladen.has(form)) autoBereit(form);
  const da = geladen.get(form);
  return da && da !== "laedt" ? da : null;
}
