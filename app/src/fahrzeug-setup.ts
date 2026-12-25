// Das Setup des eigenen Autos (Wunsch 24.12.: „dass man diese KI mit diesen eigenen Setups erstellen schon mal einbaut“). iRacing nennt
// in der Sitzungsinfo alles, was in der Garage steht (Block „CarSetup“) – live und in jeder Telemetrie-Datei. Jedes Auto hat andere
// Werte. Deshalb lesen wir alles als Liste „Ort → Wert“ und übersetzen, was wir kennen; Unbekanntes behält den Namen aus der Garage.
//
// Setups sind vertraulich: Sie bleiben auf diesem PC, gehen nie in geteilte Links, Referenzen, Aufzeichnungen oder ins Konto. Der
// Renningenieur bekommt Werte daraus nur bei Fragen zum Auto (lage-auswahl.ts) und in der Nachbesprechung.
export type SetupWerte = ReadonlyArray<readonly [pfad: string, wert: string]>;
export type Setup = {
  /** Dateiname in der Garage („baseline.sto“); null = unbekannt */
  name: string | null;
  /** seit dem Laden verändert, aber noch nicht gespeichert */
  geaendert: boolean;
  werte: SetupWerte;
};
export const MAX_WERTE = 200, MAX_WERT = 60;
const PFAD = /^[A-Za-z0-9_]{1,40}(?:\.[A-Za-z0-9_]{1,40}){1,4}$/;

/** Aus Speicher, App oder Datei: nur Form und Länge, die iRacing wirklich schreibt; sonst null */
export function setupPruefen(x: unknown): Setup | null {
  const o = x as { name?: unknown; geaendert?: unknown; werte?: unknown } | null;
  if (!o || typeof o !== "object" || !Array.isArray(o.werte)) return null;
  const gesehen = new Set<string>();
  const werte = o.werte.slice(0, MAX_WERTE).flatMap((w): Array<[string, string]> => {
    if (!Array.isArray(w) || typeof w[0] !== "string" || typeof w[1] !== "string" || !PFAD.test(w[0]) || gesehen.has(w[0])) return [];
    // eslint-disable-next-line no-control-regex
    const wert = w[1].replace(/[\u0000-\u001f\u007f-\u009f]/g, "").slice(0, MAX_WERT).trim();
    if (!wert) return [];
    gesehen.add(w[0]);
    return [[w[0], wert]];
  });
  // eslint-disable-next-line no-control-regex
  const name = typeof o.name === "string" ? o.name.replace(/[\u0000-\u001f\u007f-\u009f]/g, "").slice(0, 80).trim() || null : null;
  return werte.length ? { name, geaendert: o.geaendert === true, werte } : null;
}

// ---------------------------------------------------------------- Übersetzen
export type Achse = "vorn" | "hinten" | null;
/** woran die Vorschläge drehen (setup-rat.ts) */
export type Hebel = "stabi" | "feder" | "druckstufe" | "zugstufe" | "fluegel" | "hoehe" | "bremsbalance" | "reifendruck" | "sturz";
export const GRUPPEN = ["Reifen", "Aerodynamik", "Fahrwerk vorn", "Fahrwerk hinten", "Bremse und Antrieb", "Weiteres"] as const;
export type Gruppe = (typeof GRUPPEN)[number];
export type SetupZeile = {
  /** eindeutig je Auto, ohne links/rechts */
  id: string;
  /** „Sturz vorn“ */
  name: string;
  /** so heißt es in der Garage von iRacing („Camber“) */
  garage: string;
  gruppe: Gruppe;
  achse: Achse;
  /** fertig zum Anzeigen; verschiedene Seiten: „links −4,0°, rechts −3,8°“ */
  wert: string;
  hebel: Hebel | null;
  /** nur ein Ergebnis anderer Einstellungen (Fahrhöhe bei Autos mit Druckstange oder Federteller) */
  ergebnis: boolean;
  /** Sprit: gehört nicht zum Setup-Vergleich, er ändert sich vor jeder Fahrt */
  sprit: boolean;
};

/** Messwerte und Rechenhilfen der Garage: keine Einstellungen */
const GEMESSEN = /^(LastHotPressure|LastTemps\w*|TreadRemaining|CornerWeight|CrossWeight|NoseWeight|FrontWeight|WeightDist\w*|UpdateCount|ShockDefl\w*|SpringDefl\w*|\w*Deflection)$/;
/** Lampen, Anzeigen, Warnungen: ändern nichts am Fahren */
const EGAL = /Display|Led|Light|Lamp|Warning|DashPage|Livery/;
type Regel = [muster: RegExp, name: string, hebel?: Hebel | "sprit" | "teller", gruppe?: Gruppe];
/** erste passende Regel gilt; „*“ steht für die Achse (vorn/hinten) */
const REGELN: Regel[] = [
  [/^(Cold|Starting)Pressure$/, "Reifendruck kalt *", "reifendruck", "Reifen"],
  [/^Tire(Type|Compound)$/, "Reifenart", undefined, "Reifen"],
  [/^(MainplaneAngle|WingAngle|WingSetting|WingAoa|Wing)$/, "Flügel *", "fluegel", "Aerodynamik"],
  [/^(FlapAngle|FlapOffset|FlapSetting|Flap)$/, "Flügelklappe *", "fluegel", "Aerodynamik"],
  [/^Spoiler(Angle|Setting)?$/, "Spoiler", "fluegel", "Aerodynamik"],
  [/^(GurneyFlap|Gurney|Wicker)\w*$/, "Gurney-Leiste *", undefined, "Aerodynamik"],
  [/^\w*Splitter\w*$/, "Splitter", undefined, "Aerodynamik"],
  [/^Arb(Blades?|Setting|Position|Arms?|Stiffness)$/, "Stabilisator *", "stabi"],
  [/^(Arb|AntiRollBar)\w*$/, "Stabilisator-Stab *", "stabi"],
  [/^(SpringRate|SpringSelected|SpringStiffness|Spring)$/, "Federn *", "feder"],
  [/^TorsionBar(?!Turns)\w*$/, "Drehstabfeder *", "feder"],
  [/^(Heave|Third|3rd)Spring(Rate)?$/, "Heave-Feder *"],
  [/^(DamperCompression\w*|Ls?Comp\w*|LowSpeedComp\w*|Comp(ression)?(Damping|Stiffness)|BumpStiffness)$/, "Druckstufe *", "druckstufe"],
  [/^(DamperRebound\w*|Ls?R(bd|eb)\w*|LowSpeedReb\w*|R(bd|ebound)(Damping|Stiffness))$/, "Zugstufe *", "zugstufe"],
  [/^(Hs|HighSpeed)Comp\w*$/, "Druckstufe für Bodenwellen *"],
  [/^(Hs|HighSpeed)R(bd|eb)\w*$/, "Zugstufe für Bodenwellen *"],
  [/^RideHeight$/, "Fahrhöhe *", "hoehe"],
  [/^Pushrod\w*$/, "Druckstange (Fahrhöhe) *", "teller"],
  [/^(SpringPerch\w*|ShockCollar\w*|TorsionBarTurns)$/, "Federteller (Fahrhöhe) *", "teller"],
  [/^BumpRubber\w*$/, "Luft bis zum Anschlaggummi *"],
  [/^Packer\w*$/, "Anschlag-Scheiben *"],
  [/^Camber$/, "Sturz *", "sturz"],
  [/^Toe(In)?$/, "Vorspur *"],
  [/^Caster$/, "Nachlauf *"],
  [/^Brake(Pressure)?Bias\w*$/, "Bremsbalance", "bremsbalance", "Bremse und Antrieb"],
  [/^BrakePad\w*$/, "Bremsbeläge *", undefined, "Bremse und Antrieb"],
  [/^MasterCyl\w*$/, "Hauptbremszylinder *", undefined, "Bremse und Antrieb"],
  [/^(Diff\w*Preload|Preload)$/, "Differenzial: Vorspannung", undefined, "Bremse und Antrieb"],
  [/^(\w*FrictionFaces|ClutchPlates|Clutch\w*Plates)$/, "Differenzial: Reibscheiben", undefined, "Bremse und Antrieb"],
  [/^(Tc|TractionControl)\w*$/, "Traktionskontrolle", undefined, "Bremse und Antrieb"],
  [/^Abs\w*$/, "ABS", undefined, "Bremse und Antrieb"],
  [/^(GearStack|FinalDrive\w*)$/, "Übersetzung", undefined, "Bremse und Antrieb"],
  [/^Fuel(Level|FillTo)\w*$/, "Sprit", "sprit", "Weiteres"],
];

/** Wo sitzt es? Aus den Abschnitten („LeftFront“, „Rear“) und dem Anfang des Namens („RearWingAngle“) */
function ort(teile: readonly string[]): { achse: Achse; seite: "l" | "r" | null } {
  for (const t of [...teile].reverse()) {
    const m = /^(Left|Right)?(Front|Rear)(?![a-z])/.exec(t) ?? /^([LR])([FR])(?![A-Za-z])/.exec(t);
    if (m) return { achse: /^F/.test(m[2]) ? "vorn" : "hinten", seite: m[1] ? (m[1][0] === "L" ? "l" : "r") : null };
  }
  return { achse: null, seite: null };
}
/** „DamperCompressionStiffness“ → „Damper Compression Stiffness“ (so steht es in der Garage) */
const ausgeschrieben = (s: string) => s.replace(/_/g, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/^(Left|Right) (Front|Rear) /, "");
/** Wert, wie man ihn auf Deutsch schreibt: „-4.0°“ → „−4,0°“, „+7 clicks“ → „+7 Klicks“ */
export function wertText(w: string): string {
  return w.replace(/(\d)\.(\d)/g, "$1,$2").replace(/(^|[\s(])-(?=\d)/g, "$1−").replace(/\bclicks?\b/gi, (k) => (/s$/i.test(k) ? "Klicks" : "Klick")).replace(/\bturns\b/gi, "Umdrehungen").replace(/(\d)%/g, "$1 %")
    .replace(/^Dry$/i, "Trockenreifen").replace(/^Wet$/i, "Regenreifen").replace(/\s+/g, " ").trim();
}
/** Zahl am Anfang des Werts mit Einheit; null bei Texten und Brüchen („3/8"“) */
export function wertZahl(w: string): { zahl: number; einheit: string } | null {
  const m = /^([+-]?\d+(?:\.\d+)?)\s*([^\d\s/:,.][^\d]*)?$/.exec(w.trim());
  return m ? { zahl: Number(m[1]), einheit: (m[2] ?? "").trim() } : null;
}

const zeilenSpeicher = new WeakMap<SetupWerte, SetupZeile[]>();
/** Alle Einstellungen eines Setups, links und rechts zusammengefasst, in der Reihenfolge der Gruppen */
export function setupZeilen(werte: SetupWerte): SetupZeile[] {
  const da = zeilenSpeicher.get(werte);
  if (da) return da;
  type Roh = Omit<SetupZeile, "wert" | "ergebnis"> & { teller: boolean; l?: string; r?: string; m?: string };
  const alle = new Map<string, Roh>();
  for (const [pfad, wert] of werte) {
    const teile = pfad.split("."), schluessel = teile[teile.length - 1];
    if (GEMESSEN.test(schluessel) || EGAL.test(pfad) || teile.some((t) => /^Aero(Calc\w*|Balance\w*)$/.test(t))) continue;
    const o = ort(teile), kern = schluessel.replace(/^(Left|Right)?(Front|Rear)(?=[A-Z])/, "") || schluessel;
    const regel = REGELN.find(([m]) => m.test(kern)), art = regel?.[2];
    // ein Flügel ohne Ortsangabe sitzt hinten
    const achse: Achse = o.achse ?? (art === "fluegel" ? "hinten" : null);
    const id = teile.map((t) => t.replace(/^(Left|Right)(?=Front|Rear)/, "").replace(/^[LR](?=[FR](?![A-Za-z]))/, "")).join(".");
    const z: Roh = alle.get(id) ?? {
      id, achse, garage: ausgeschrieben(schluessel),
      name: (regel ? regel[1] : `${ausgeschrieben(kern)} *`).replace(/ ?\*/, regel?.[1].includes("*") || !regel ? (achse ? ` ${achse}` : "") : "").replace(/^Flügel vorn$/, "Frontflügel").replace(/^Flügel hinten$/, "Heckflügel"),
      gruppe: regel?.[3] ?? (regel && achse ? (achse === "vorn" ? "Fahrwerk vorn" : "Fahrwerk hinten") : "Weiteres"),
      hebel: art && art !== "sprit" && art !== "teller" ? art : null, sprit: art === "sprit", teller: art === "teller",
    };
    z[o.seite ?? "m"] = wert;
    alle.set(id, z);
  }
  const liste = [...alle.values()], mitTeller = new Set(liste.filter((z) => z.teller).map((z) => z.achse));
  const aus = liste.map(({ teller: _t, l, r, m, ...z }): SetupZeile => ({
    ...z, ergebnis: z.hebel === "hoehe" && mitTeller.has(z.achse),
    wert: m != null ? wertText(m) : l != null && r != null ? (l === r ? wertText(l) : `links ${wertText(l)}, rechts ${wertText(r)}`) : `${l != null ? "links" : "rechts"} ${wertText(l ?? r ?? "")}`,
  })).sort((a, b) => GRUPPEN.indexOf(a.gruppe) - GRUPPEN.indexOf(b.gruppe));
  zeilenSpeicher.set(werte, aus);
  return aus;
}

/** Was das Setup ausmacht: ohne Sprit und ohne Werte, die nur ein Ergebnis sind */
const eigene = (w: SetupWerte) => setupZeilen(w).filter((z) => !z.sprit && !z.ergebnis);
/** Kennung aus den Einstellungen: gleiche Werte = gleiches Setup, egal wie die Datei heißt */
export function setupKennung(s: Pick<Setup, "werte">): string {
  let a = 0x811c9dc5, b = 0x1b873593;
  for (const c of eigene(s.werte).map((z) => `${z.id}=${z.wert}`).sort().join("\n")) {
    const n = c.codePointAt(0)!;
    a = Math.imul(a ^ n, 0x01000193) >>> 0;
    b = Math.imul(b ^ n, 0x85ebca6b) >>> 0;
    b = (b ^ (b >>> 13)) >>> 0;
  }
  return a.toString(36).padStart(7, "0") + b.toString(36).padStart(7, "0");
}
export type SetupUnterschied = { zeile: SetupZeile; vorher: string; nachher: string };
/** Was sich an den Einstellungen geändert hat */
export function setupUnterschiede(vorher: SetupWerte, nachher: SetupWerte): SetupUnterschied[] {
  const alt = new Map(eigene(vorher).map((z) => [z.id, z])), neu = eigene(nachher), da = new Set(neu.map((z) => z.id));
  return [
    ...neu.flatMap((z) => { const v = alt.get(z.id)?.wert ?? "–"; return v === z.wert ? [] : [{ zeile: z, vorher: v, nachher: z.wert }]; }),
    ...[...alt.values()].filter((z) => !da.has(z.id)).map((z) => ({ zeile: z, vorher: z.wert, nachher: "–" })),
  ];
}
/** „Stabilisator vorn 5 → 4“ */
export const unterschiedKurz = (u: SetupUnterschied) => `${u.zeile.name} ${u.vorher} → ${u.nachher}`;
/** Name ohne Endung; „ohne Namen“, wenn iRacing keinen nennt */
export const setupName = (s: { name: string | null }) => s.name?.replace(/\.sto$/i, "").trim() || "ohne Namen";
