// Setup-Vorschläge aus den eigenen Messwerten (Wunsch 24.12.: Grundstein für „eigene Setups“). Feste Regeln, keine KI: Was macht das
// Auto auch in deiner schnellsten Runde falsch, setzt es auf, wie warm sind die Reifen – und welche Einstellung dieses Autos hilft
// dagegen? Der Renningenieur bekommt genau diese Vorschläge und darf keine anderen erfinden.
//
// Grundsätze:
//  * Nur, was gemessen ist. Rutscht es nur in den langsameren Runden, liegt es am Fahren und gehört in den Übungsplan.
//  * Nur Einstellungen, die dieses Auto wirklich hat, immer nur eine Stufe, höchstens drei Vorschläge.
//  * Eine Zahl nennen wir nur, wo die Richtung eindeutig ist (Bremsbalance, Fahrhöhe). Beim Stabilisator nicht: Meist heißt die
//    kleinere Zahl weicher, aber beim Porsche Cup ist Stufe 7 weicher als Stufe 6 (Handbuch von iRacing).
// Wirkung der Einstellungen nach den Handbüchern von iRacing (Super Formula SF23, Porsche 911 Cup 992.2, gelesen 25.12.2026).
import { zahl } from "./analyse.ts";
import { setupZeilen, wertZahl, type Achse, type Hebel, type SetupWerte, type SetupZeile } from "./fahrzeug-setup.ts";
import type { FahrwerkWerte } from "./fahrwerk.ts";
import type { ReifenBild } from "./reifen-stint.ts";
import type { KurvenGrund } from "./ursachen.ts";

/** ab hier trägt vor allem der Abtrieb (wie im Setup-Vergleich) */
const SCHNELL_KMH = 150;
/** so viele Runden mit demselben Setup braucht es, bevor wir etwas raten (die schnellste zählt mit) */
export const MIN_RUNDEN = 3;

/** Eine Stelle, an der das Auto auch in der schnellsten Runde rutscht */
export type Beleg = { kurve: string; kmh: number; art: "untersteuern" | "uebersteuern"; mit: "bremse" | "gas" | "rollen"; deutlich: boolean };
/** Aus den Gründen je Kurve (ursachen.ts) nur, was die schnellste Runde genauso zeigt: Das spricht fürs Auto, nicht fürs Fahren */
export function belege(gruende: readonly KurvenGrund[], name: (g: KurvenGrund) => string, kmh: (g: KurvenGrund) => number): Beleg[] {
  return gruende.flatMap((g): Beleg[] => (g.rutscht?.auto ? [{ kurve: name(g), kmh: kmh(g), art: g.rutscht.v.art, mit: g.rutscht.v.mit, deutlich: g.rutscht.deutlich }] : []));
}

export type RatLage = {
  werte: SetupWerte;
  belege: readonly Beleg[];
  /** Fahrhöhe und Dämpfer jeder Runde mit diesem Setup, die schnellste zuerst; leer = nicht gemessen */
  fahrwerk: readonly FahrwerkWerte[];
  /** Reifen des Stints; null = nicht gemessen */
  reifen: ReifenBild | null;
  /** Bremsbalance, die gerade im Auto eingestellt ist (Prozent vorn); null = es gilt der Wert aus der Garage */
  bremsbalance?: number | null;
  nass: boolean;
  /** „Kurve 4“ zum Streckenanteil */
  ort: (a: number) => string;
};
export type Aenderung = {
  hebel: Hebel; achse: Achse;
  /** „Stabilisator vorn“, in der Garage „Arb Blade“, jetzt „5“ */
  name: string; garage: string; jetzt: string;
  /** „eine Stufe weicher“ */
  tun: string;
  /** was es bringt und was es kostet */
  wirkung: string; preis: string;
  /** Eintrag im Nachschlagewerk */
  begriff: string;
};
export type SetupRat = { id: string; titel: string; beleg: string; aenderung: Aenderung; sonst: Aenderung | null };

type Richtung = "weicher" | "haerter" | "steiler" | "flacher" | "vor" | "zurueck" | "hoeher" | "weniger" | "mehr";
const GEGENTEIL: Record<Richtung, Richtung> = { weicher: "haerter", haerter: "weicher", steiler: "flacher", flacher: "steiler", vor: "zurueck", zurueck: "vor", hoeher: "weniger", weniger: "mehr", mehr: "weniger" };
type Versuch = [hebel: Hebel, achse: Achse, richtung: Richtung];
const BEGRIFF: Record<Hebel, string> = { stabi: "stabilisator", feder: "federrate", druckstufe: "druckstufe", zugstufe: "zugstufe", fluegel: "heckfluegel", hoehe: "bodenfreiheit-verlauf", bremsbalance: "bremsbalance", reifendruck: "reifendruck", sturz: "sturz" };

const WIRKUNG: Record<string, [bringt: string, kostet: string]> = {
  "stabi|vorn|weicher": ["Die Vorderreifen bekommen in der Kurve mehr Halt.", "Das Auto neigt sich mehr und lenkt etwas träger ein."],
  "stabi|hinten|weicher": ["Die Hinterreifen bekommen in der Kurve mehr Halt.", "Das Auto schiebt dafür etwas eher über die Vorderräder."],
  "stabi|hinten|haerter": ["Das Heck hilft beim Drehen, die Front schiebt weniger.", "Am Gas wird das Heck unruhiger."],
  "feder|vorn|weicher": ["Mehr Halt vorn in langsamen Kurven.", "Die Front taucht bei Tempo tiefer ein: Achte aufs Aufsetzen."],
  "feder|hinten|weicher": ["Mehr Halt hinten beim Herausbeschleunigen.", "Das Heck sinkt bei Tempo tiefer ein."],
  "feder|vorn|haerter": ["Die Front bleibt bei Tempo weiter oben.", "In langsamen Kurven hat sie etwas weniger Halt."],
  "feder|hinten|haerter": ["Das Heck bleibt bei Tempo weiter oben.", "In langsamen Kurven kommt es etwas eher."],
  "druckstufe|vorn|weicher": ["Weniger Untersteuern beim Bremsen und Einlenken.", "Die Front taucht beim Bremsen schneller ein."],
  "druckstufe|hinten|weicher": ["Weniger Untersteuern, wenn du aufs Gas gehst.", "Das Heck sackt beim Gasgeben schneller ein."],
  "zugstufe|vorn|weicher": ["Die Front behält beim Gasgeben länger Halt.", "Die Front hebt sich beim Beschleunigen schneller."],
  "zugstufe|hinten|haerter": ["Das Heck bleibt beim Bremsen ruhiger.", "Beim Einlenken schiebt das Auto etwas mehr."],
  "fluegel|vorn|steiler": ["Mehr Abtrieb vorn: Die Front greift in schnellen Kurven besser.", "Das Heck wird dort leichter, dazu etwas weniger Höchsttempo."],
  "fluegel|vorn|flacher": ["Weniger Abtrieb vorn: Das Heck liegt in schnellen Kurven ruhiger.", "Die Front greift dort etwas weniger."],
  "fluegel|hinten|steiler": ["Mehr Abtrieb hinten: Das Heck liegt in schnellen Kurven ruhiger.", "Auf der Geraden verlierst du Höchsttempo."],
  "fluegel|hinten|flacher": ["Die Balance wandert nach vorn, dazu mehr Höchsttempo.", "Das Heck hat in schnellen Kurven weniger Halt."],
  "bremsbalance||vor": ["Mehr Bremskraft vorn: Das Heck bleibt beim Bremsen ruhig.", "Die Vorderräder blockieren früher."],
  "bremsbalance||zurueck": ["Weniger Bremskraft vorn: Die Front lenkt beim Bremsen besser ein.", "Das Heck wird beim Bremsen leichter."],
  "hoehe|vorn|hoeher": ["Die Front bekommt Luft und setzt nicht mehr auf.", "Etwas weniger Abtrieb vorn."],
  "hoehe|hinten|hoeher": ["Das Heck bekommt Luft und setzt nicht mehr auf.", "Die Balance wandert etwas nach vorn."],
  "reifendruck||weniger": ["Der Reifen liegt gleichmäßiger auf und hat mehr Halt.", "Er rollt etwas schwerer und wird schneller warm."],
  "reifendruck||mehr": ["Der Reifen liegt gleichmäßiger auf und rollt leichter.", "Zu viel kostet Halt."],
  "sturz||mehr": ["Die Außenkante wird entlastet, in schnellen Kurven hast du mehr Halt.", "Beim Bremsen und Gasgeben etwas weniger."],
  "sturz||weniger": ["Die Innenkante wird geschont, beim Bremsen und Gasgeben hast du mehr Halt.", "In schnellen Kurven etwas weniger."],
};

/** Was genau zu tun ist – mit Zahl nur, wo die Richtung sicher ist */
function tun(z: SetupZeile, richtung: Richtung, zeilen: readonly SetupZeile[], balance: number | null): string {
  const w = wertZahl(z.wert.replace(",", ".").replace("−", "-"));
  switch (richtung) {
    case "vor": case "zurueck": {
      const jetzt = balance ?? (w?.einheit === "%" ? w.zahl : null), neu = jetzt != null ? jetzt + (richtung === "vor" ? 0.5 : -0.5) : null;
      return `etwa einen halben Prozentpunkt nach ${richtung === "vor" ? "vorn" : "hinten"}${neu != null ? ` (auf ${zahl(neu, 1)} %)` : ""}`;
    }
    case "hoeher": {
      const ueber = z.ergebnis ? zeilen.find((x) => x.achse === z.achse && /\(Fahrhöhe\)/.test(x.name)) : null;
      return `${w?.einheit === "mm" ? "etwa 2 mm" : "ein kleines Stück"} höher${ueber ? `, eingestellt über „${ueber.garage}“ (jetzt ${ueber.wert})` : ""}`;
    }
    case "weniger": case "mehr": return z.hebel === "sturz" ? `etwas ${richtung} negativen Sturz` : `eine Stufe ${richtung === "mehr" ? "höher" : "niedriger, falls die Garage es zulässt"}`;
    case "weicher": case "haerter": {
      const hart = richtung === "haerter", zahlText = z.hebel === "feder" ? "" : ` (meist die ${hart ? "größere" : "kleinere"} Zahl)`;
      return `eine Stufe ${hart ? "härter" : "weicher"}${zahlText}`;
    }
    default: return `eine Stufe ${richtung}`;
  }
}
/** Einstellung zum Hebel; „links/rechts verschieden“ ist in Ordnung (Oval), ohne passende Einstellung null */
function aenderung([hebel, achse, richtung]: Versuch, zeilen: readonly SetupZeile[], balance: number | null): Aenderung | null {
  const z = zeilen.find((x) => x.hebel === hebel && (achse == null || x.achse === achse));
  const worte = WIRKUNG[`${hebel}|${hebel === "reifendruck" || hebel === "sturz" ? "" : achse ?? ""}|${richtung}`];
  if (!z || !worte) return null;
  const imAuto = hebel === "bremsbalance" && balance != null ? `${zahl(balance, 1)} %` : null;
  return { hebel, achse, name: z.name, garage: z.garage, jetzt: imAuto && imAuto !== z.wert ? `${imAuto} im Auto, ${z.wert} in der Garage` : z.wert, tun: tun(z, richtung, zeilen, balance), wirkung: worte[0], preis: worte[1], begriff: hebel === "fluegel" && achse === "vorn" ? "frontfluegel" : BEGRIFF[hebel] };
}

type Fall = { id: string; titel: string; beleg: string; gewicht: number; versuche: Versuch[] };
const aufzaehlen = (l: readonly string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} ${l.some((x) => x.includes(" und ")) ? "sowie" : "und"} ${l[l.length - 1]}`);

/** Unter-/Übersteuern: nach Tempo und Pedal getrennt, denn dagegen hilft jeweils etwas anderes */
function balance(alle: readonly Beleg[]): Fall[] {
  const faelle: Fall[] = [];
  const fall = (id: string, titel: string, l: readonly Beleg[], satz: (wo: string) => string, versuche: Versuch[]) => {
    const gewicht = l.reduce((s, b) => s + (b.deutlich ? 2 : 1), 0);
    // eine einzelne Kurve mit leichtem Rutschen ist ein Grenzfall der Messung
    if (gewicht >= 2) faelle.push({ id, titel, gewicht, versuche, beleg: satz(aufzaehlen([...new Set(l.map((b) => b.kurve))].slice(0, 3))) });
  };
  const auch = "auch in deiner schnellsten Runde", nimm = (art: Beleg["art"], schnell: boolean, mit?: Beleg["mit"]) => alle.filter((b) => b.art === art && (b.kmh >= SCHNELL_KMH) === schnell && (!mit || b.mit === mit));
  const su = nimm("untersteuern", true), so = nimm("uebersteuern", true), staerke = (l: readonly Beleg[]) => l.reduce((s, b) => s + (b.deutlich ? 2 : 1), 0);
  // schiebt es in einer schnellen Kurve und kommt das Heck in einer anderen, ist es nicht der Abtrieb
  if (staerke(su) > staerke(so)) fall("schiebt-schnell", "Die Front schiebt in schnellen Kurven", su, (wo) => `In ${wo} schiebt das Auto ${auch} über die Vorderräder.`, [["fluegel", "vorn", "steiler"], ["fluegel", "hinten", "flacher"], ["stabi", "vorn", "weicher"]]);
  if (staerke(so) > staerke(su)) fall("heck-schnell", "Das Heck kommt in schnellen Kurven", so, (wo) => `In ${wo} kommt das Heck ${auch}.`, [["fluegel", "hinten", "steiler"], ["fluegel", "vorn", "flacher"], ["stabi", "hinten", "weicher"]]);
  fall("schiebt-bremse", "Die Front schiebt beim Bremsen und Einlenken", nimm("untersteuern", false, "bremse"), (wo) => `In ${wo} schiebt das Auto auf der Bremse, ${auch}.`, [["bremsbalance", null, "zurueck"], ["druckstufe", "vorn", "weicher"], ["stabi", "vorn", "weicher"]]);
  fall("schiebt-rollen", "Die Front schiebt mitten in der Kurve", nimm("untersteuern", false, "rollen"), (wo) => `In ${wo} schiebt das Auto ${auch} über die Vorderräder.`, [["stabi", "vorn", "weicher"], ["stabi", "hinten", "haerter"], ["feder", "vorn", "weicher"]]);
  fall("schiebt-gas", "Die Front schiebt beim Gasgeben", nimm("untersteuern", false, "gas"), (wo) => `In ${wo} schiebt das Auto am Gas, ${auch}.`, [["stabi", "vorn", "weicher"], ["zugstufe", "vorn", "weicher"], ["druckstufe", "hinten", "weicher"]]);
  fall("heck-bremse", "Das Heck kommt beim Bremsen", nimm("uebersteuern", false, "bremse"), (wo) => `In ${wo} kommt das Heck auf der Bremse, ${auch}.`, [["bremsbalance", null, "vor"], ["zugstufe", "hinten", "haerter"], ["stabi", "hinten", "weicher"]]);
  fall("heck-gas", "Das Heck kommt beim Gasgeben", nimm("uebersteuern", false, "gas"), (wo) => `In ${wo} kommt das Heck am Gas, ${auch}.`, [["stabi", "hinten", "weicher"], ["feder", "hinten", "weicher"]]);
  fall("heck-rollen", "Das Heck kommt mitten in der Kurve", nimm("uebersteuern", false, "rollen"), (wo) => `In ${wo} kommt das Heck ${auch}.`, [["stabi", "hinten", "weicher"], ["feder", "hinten", "weicher"]]);
  return faelle;
}

/** So tief, dass das Auto an dieser Stelle praktisch aufsetzt. Tief fahren ist sonst gewollt und schnell – deshalb raten wir erst hier
 *  zu mehr Höhe (die Anzeige „Fahrwerk“ weist schon ab 5 mm darauf hin) */
const ENG_MM = 2;
/** Aufsetzen zählt erst, wenn es in mindestens der Hälfte der Runden vorkommt (und in zweien): Ein einzelner Schlag ist Fahren */
function aufsetzen(alle: readonly FahrwerkWerte[], ort: (a: number) => string): Fall[] {
  const mit = alle.flatMap((f) => (f.tief ? [f.tief] : []));
  return (["vorn", "hinten"] as const).flatMap((achse, i): Fall[] => {
    const unten = mit.map((t) => t[i]).filter((t) => t.mm <= ENG_MM), t = unten[0], tief = Math.min(...unten.map((x) => x.mm));
    return !t || unten.length < 2 || unten.length * 2 < mit.length ? [] : [{
      id: `aufsetzen-${achse}`, gewicht: tief <= 0.5 ? 6 : 3.5, titel: `${i ? "Hinten" : "Vorn"} setzt das Auto ${tief <= 0.5 ? "" : "fast "}auf`,
      beleg: `In ${unten.length} von ${mit.length} Runden kommt es ${achse} bis auf ${Math.max(0, Math.round(tief))} mm an die Strecke, zum Beispiel ${ort(t.bei)}. Setzt es auf, fehlt dort plötzlich Haftung.`,
      versuche: [["hoehe", achse, "hoeher"], ["feder", achse, "haerter"]],
    }];
  });
}

const RAD = ["vorn links", "vorn rechts", "hinten links", "hinten rechts"];
/** Druck aus den Temperaturen über die Lauffläche – nur im Trockenen, das Wasser kühlt sonst die Mitte (Fund 24.12.) */
function reifen(b: ReifenBild | null, nass: boolean): Fall[] {
  if (!b || nass) return [];
  const kern = b.raeder.map((r) => (r.zonen ? r.zonen[1] - (r.zonen[0] + r.zonen[2]) / 2 : 0));
  const heiss = kern.flatMap((k, i) => (k >= 5 ? [i] : [])), kalt = kern.flatMap((k, i) => (k <= -5 ? [i] : []));
  if (!heiss.length === !kalt.length) return []; // nichts oder widersprüchlich
  const l = heiss.length ? heiss : kalt, grad = Math.round(Math.max(...l.map((i) => Math.abs(kern[i]))));
  return [{
    id: "reifendruck", gewicht: 1.5 + l.length / 4, titel: heiss.length ? "Der Reifendruck ist eher zu hoch" : "Der Reifendruck ist eher zu niedrig",
    beleg: `${aufzaehlen(l.map((i) => RAD[i])).replace(/^./, (c) => c.toUpperCase())} ${heiss.length ? "ist die Mitte" : "sind die Kanten"} bis zu ${grad} °C heißer als ${heiss.length ? "die Kanten" : "die Mitte"}.`,
    versuche: [["reifendruck", l.every((i) => i < 2) ? "vorn" : l.every((i) => i > 1) ? "hinten" : null, heiss.length ? "weniger" : "mehr"]],
  }];
}

/** Höchstens drei Vorschläge, das Deutlichste zuerst. Jede Einstellung kommt nur einmal vor, und nie eine, die einem früheren
 *  Vorschlag widerspricht (vorn weicher und zugleich vorn härter) */
export function setupRat(l: RatLage): SetupRat[] {
  const zeilen = setupZeilen(l.werte), faelle = [...balance(l.belege), ...aufsetzen(l.fahrwerk, l.ort), ...reifen(l.reifen, l.nass)].sort((a, b) => b.gewicht - a.gewicht);
  const vergeben = new Map<string, Richtung>(), aus: SetupRat[] = [], bb = l.bremsbalance, balanceJetzt = bb != null && bb >= 30 && bb <= 80 ? bb : null;
  for (const f of faelle) {
    if (aus.length === 3) break;
    const frei = f.versuche.flatMap((v) => {
      const schluessel = `${v[0]}|${v[1] ?? ""}`, a = vergeben.has(schluessel) ? null : aenderung(v, zeilen, balanceJetzt);
      // Flügel vorn und hinten verschieben dieselbe Balance: nicht beide in entgegengesetzte Richtung
      const andere = v[0] === "fluegel" ? vergeben.get(`fluegel|${v[1] === "vorn" ? "hinten" : "vorn"}`) : undefined;
      return a && andere !== GEGENTEIL[v[2]] ? [{ schluessel, richtung: v[2], a }] : [];
    });
    if (!frei.length) continue;
    vergeben.set(frei[0].schluessel, frei[0].richtung);
    aus.push({ id: f.id, titel: f.titel, beleg: f.beleg, aenderung: frei[0].a, sonst: frei[1]?.a ?? null });
  }
  return aus;
}

/** „Stabilisator vorn (jetzt 5): eine Stufe weicher“ */
export const aenderungKurz = (a: Aenderung) => `${a.name} (jetzt ${a.jetzt}): ${a.tun}`;
/** Gesprochen, ohne KI: der wichtigste Vorschlag */
export function ratGesprochen(raete: readonly SetupRat[], runden: number): string {
  const r = raete[0];
  if (runden < MIN_RUNDEN) return `Dafür brauche ich mindestens ${MIN_RUNDEN} gültige Runden mit diesem Setup. Dann sage ich dir, was sich zu ändern lohnt.`;
  if (!r) return "Ich würde das Setup gerade so lassen. Meine Messwerte zeigen nichts, was klar am Auto liegt.";
  return `${r.beleg} Probier das zuerst: ${r.aenderung.name} ${r.aenderung.tun}. ${r.aenderung.wirkung} Ändere nur das und fahr dann mindestens vier Runden.`;
}
/** Für den Renningenieur: Er darf nur daraus vorschlagen */
export const ratFuerKi = (raete: readonly SetupRat[]) => raete.map((r) => ({
  problem: r.titel, gemessen: r.beleg, aendern: aenderungKurz(r.aenderung), in_der_garage: r.aenderung.garage, bringt: r.aenderung.wirkung, kostet: r.aenderung.preis,
  sonst: r.sonst ? `${aenderungKurz(r.sonst)}. ${r.sonst.wirkung}` : null,
}));
