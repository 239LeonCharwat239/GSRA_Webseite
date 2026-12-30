// Zustand des eigenen Autos (Wunsch 21.12.: „Er muss alle Daten rausziehen“): Bremsbalance, Traktionskontrolle, ABS, Öl,
// Wasser, Reifen und freie Reifensätze – für die Live-Anzeige, für schnelle Antworten ohne KI und für die KI selbst.
// Ehrlich bei den Reifen: Profil und Temperatur aktualisiert iRacing nur in der Box, das sagt der Renningenieur dazu. Nach einem
// Wechsel zeigt iRacing bis zum nächsten Halt die Werte der alten Reifen – die kommen hier nicht mehr an (reifen-messung.ts).
import type { Zustand } from "./typen.ts";
import { einheiten, tempText } from "./einheiten.ts";
import { simFunk } from "./simulationen.ts";

const RAD = { de: ["vorne links", "vorne rechts", "hinten links", "hinten rechts"], en: ["front left", "front right", "rear left", "rear right"] };
const da = (x: number | null | undefined): x is number => x != null && Number.isFinite(x);
const komma = (x: number, stellen: number, en: boolean) => {
  const t = x.toFixed(stellen).replace(/\.0+$/, "");
  return en ? t : t.replace(".", ",");
};

export type AutoFrage = "bremsbalance" | "tc" | "abs" | "reifen" | "motor";
const FRAGT = /^\s*(und\s+)?((lassen|bauen|halten|verlieren|werden|sind)\s+(mir\s+)?(die|meine)|(are|do|will)\s+(my|the)|wie|was|welche\w*|auf\s+was|auf\s+welche\w*|wo\s+steht|sag|nenn|zeig|how|what|which|where|tell)\b|\?\s*$/i;
const THEMA: Array<[AutoFrage, RegExp]> = [
  ["bremsbalance", /bremsbalance|bremskraftverteilung|brems\s*-?\s*bias|brake\s*-?\s*(bias|balance)/i],
  ["tc", /traktionskontrolle|\btc\b|traction\s*control/i],
  ["abs", /\babs\b/i],
  ["reifen", /reifen\s*-?\s*(temp\w*|verschlei\w*|zustand|profil|abnutzung)|(wie\s+(warm|heiß|heiss|kalt|abgefahren|runter|gut|weit)|profil|zustand).{0,30}(reifen|gummis)|wie\s+(sind|geht'?s|sehen).{0,20}reifen|(lassen|bauen|verlieren|werden|sind)\s+(mir\s+)?(die|meine)\s+(\S+\s+)?\w*reifen\b.{0,25}\b(nach|ab|durch|runter|schlechter|hin|grip|haftung|platt|fertig|am\s+ende)\b|halten\s+(die|meine)\s+(\S+\s+)?\w*reifen\b|\w*reifen\s+(schon\s+|langsam\s+)?(nachlassen|abbauen)|(are|do|will)\s+(my|the)\s+(\w+\s+)?(tyres|tires)\b.{0,20}\b(going|dropping|fading|worn|done|gone|last|hold)\b|(tyre|tire)s?\s*-?\s*(temp\w*|wear|condition)|how\s+(hot|warm|cold|worn|are).{0,20}(tyres|tires)/i],
  ["motor", /(öl|oel|wasser|motor|kühl)\w*\s*-?\s*temp\w*|wie\s+(heiß|heiss|warm).{0,20}(motor|\böl\b|wasser)|(oil|water|engine)\s*-?\s*temp\w*|how\s+(hot|warm).{0,20}(engine|oil|water)/i],
];
/** Kurze Frage nach einem Wert des Autos? Erklärungen („Wie wirkt sich die Bremsbalance aus?“) gehen an die KI */
export function autoFrage(t: string): AutoFrage | null {
  // Aufträge („Kannst du die Bremsbalance ändern?“) beantwortet setupAntwort: Das geht nur mit den Tasten im Auto
  if (!FRAGT.test(t) || /stell(?!t\b)|änder|erhöh|senk|höher|tiefer|kannst\s+du|can\s+you|\b(set|change|adjust|raise|lower)\b/i.test(t)) return null;
  return THEMA.find(([, r]) => r.test(t))?.[0] ?? null;
}

/** Antwort aus den Messwerten; liefert das Auto den Wert nicht, sagt er genau das */
export function autoAntwort(was: AutoFrage, z: Zustand | null | undefined, en: boolean): string {
  const nicht = en ? `${simFunk()} doesn't send that value for this car.` : `Den Wert liefert ${simFunk()} für dieses Auto nicht.`;
  if (!z) return en ? "I'm not getting any car data right now." : "Ich bekomme gerade keine Werte vom Auto.";
  if (was === "bremsbalance") return da(z.bremsbalance) ? (en ? `Brake bias is at ${komma(z.bremsbalance, 1, true)}.` : `Die Bremsbalance steht auf ${komma(z.bremsbalance, 1, false)}.`) : nicht;
  if (was === "tc") return da(z.tc) ? (en ? `Traction control is on ${komma(z.tc, 0, true)}.` : `Die Traktionskontrolle steht auf ${komma(z.tc, 0, false)}.`) : nicht;
  if (was === "abs") return da(z.abs) ? (en ? `ABS is on ${komma(z.abs, 0, true)}.` : `Das ABS steht auf ${komma(z.abs, 0, false)}.`) : nicht;
  if (was === "motor") {
    const t = [da(z.oelTemp) ? `${en ? "oil" : "Öl"} ${tempText(z.oelTemp)}` : null, da(z.wasserTemp) ? `${en ? "water" : "Wasser"} ${tempText(z.wasserTemp)}` : null].filter(Boolean).join(", ");
    return t ? `${t.charAt(0).toUpperCase()}${t.slice(1)}.` : nicht;
  }
  const r = reifenBild(z), frisch = z.reifenNeu?.filter(Boolean).length ?? 0, km = Math.max(0, ...(z.reifenMeter ?? []).filter((_, i) => z.reifenNeu?.[i]).filter(da)) / 1000;
  const strecke = frisch && km >= 1 ? (en ? `, ${wegKm(km, true)} old` : `, erst ${wegKm(km, false)} gefahren`) : "";
  if (frisch === 4) return en ? `Your tyres are new${strecke}. iRacing only measures their tread at the next stop in the pits.` : `Deine Reifen sind neu${strecke}. Ihr Profil misst iRacing erst beim nächsten Halt in der Box.`;
  if (!r) return nicht;
  const namen = RAD[en ? "en" : "de"];
  const teile: string[] = [];
  if (r.schlechtester != null) {
    const p = Math.round((z.reifenRest[r.schlechtester] as number) * 100);
    teile.push(en ? `Most worn is the ${namen[r.schlechtester]} with ${p} percent tread left` : `Am weitesten runter ist der Reifen ${namen[r.schlechtester]} mit ${p} Prozent Profil`);
  }
  if (r.heissester != null) {
    const t = tempText(z.reifenTemp[r.heissester] as number);
    teile.push(en ? `the hottest is the ${namen[r.heissester]} at ${t}` : `am heißesten ist ${namen[r.heissester]} mit ${t}`);
  }
  if (z.reifenLive) {
    // laufend gemessen: kein „Stand aus der Box“; der Druck gehört dazu
    const satz = teile.join(", ");
    return `${satz.charAt(0).toUpperCase()}${satz.slice(1)}.`;
  }
  const satz = teile.join(", ") + (frisch ? (en ? `. The other ${frisch === 1 ? "tyre is" : `${frisch} tyres are`} new${strecke}` : `. ${frisch === 1 ? "Der andere Reifen ist" : `Die anderen ${frisch} Reifen sind`} neu${strecke}`) : "");
  return en ? `${satz.charAt(0).toUpperCase()}${satz.slice(1)}. That's from the last time in the pits, iRacing doesn't update tyres on track.`
    : `${satz.charAt(0).toUpperCase()}${satz.slice(1)}. Das ist der Stand aus der Box, unterwegs gibt iRacing die Reifenwerte nicht heraus.`;
}

const wegKm = (km: number, en: boolean) => {
  const e = einheiten().weg === "ft", w = Math.round(e ? km * 0.621371 : km);
  return e ? `${w} ${en ? (w === 1 ? "mile" : "miles") : w === 1 ? "Meile" : "Meilen"}` : `${w} ${en ? (w === 1 ? "kilometre" : "kilometres") : "Kilometer"}`;
};

/** schwächster und heißester Reifen (Index VL, VR, HL, HR); null = keine Reifenwerte */
export function reifenBild(z: Zustand): { schlechtester: number | null; heissester: number | null } | null {
  const extrem = (l: Array<number | null>, besser: (a: number, b: number) => boolean) =>
    (l ?? []).reduce<number | null>((b, x, i) => (da(x) && (b == null || besser(x, l[b] as number)) ? i : b), null);
  const schlechtester = extrem(z.reifenRest, (a, b) => a < b), heissester = extrem(z.reifenTemp, (a, b) => a > b);
  return schlechtester == null && heissester == null ? null : { schlechtester, heissester };
}

/** Einstellungen, die man im Auto verstellen kann – so nennt sie iRacing, so heißen sie hier. Unbekanntes bleibt weg. */
const EINSTELLUNG: Record<string, string> = {
  dcBrakeBias: "bremsbalance", dcBrakeBiasFine: "bremsbalance_fein", dcPeakBrakeBias: "bremsbalance_spitze", dcTractionControl: "traktionskontrolle",
  dcTractionControl2: "traktionskontrolle_2", dcABS: "abs", dcAntiRollFront: "stabilisator_vorne", dcAntiRollRear: "stabilisator_hinten",
  dcFuelMixture: "gemisch", dcThrottleShape: "gaskennlinie", dcEnginePower: "motorleistung", dcEngineBraking: "motorbremse",
  dcDiffEntry: "differenzial_einfahrt", dcDiffMiddle: "differenzial_mitte", dcDiffExit: "differenzial_ausfahrt", dcDiffPreload: "differenzial_vorspannung",
  dcWeightJackerLeft: "gewichtsversteller_links", dcWeightJackerRight: "gewichtsversteller_rechts", dcPowerSteering: "servolenkung",
  dcMGUKDeployMode: "hybrid_abgabe", dcMGUKRegenGain: "hybrid_rueckgewinnung", dcLaunchRPM: "startdrehzahl",
};
export function einstellungenLage(l: Zustand["einstellungen"]): Record<string, number> | null {
  const e = (l ?? []).flatMap(([k, v]) => (EINSTELLUNG[k] && Number.isFinite(v) ? [[EINSTELLUNG[k], Math.round(v * 100) / 100] as const] : []));
  return e.length ? Object.fromEntries(e) : null;
}
/** Uhrzeit in der Simulation („14:35“) aus Sekunden seit Mitternacht */
export function simUhr(s: number | null | undefined): string | null {
  if (!da(s) || s < 0 || s >= 90_000) return null;
  const m = Math.floor((s % 86_400) / 60);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** für die KI: benannte Werte mit Einheit im Schlüssel */
export function zustandLage(z: Zustand | null | undefined): Record<string, unknown> | null {
  if (!z) return null;
  const rund = (x: number | null | undefined, f = 1) => (da(x) ? Math.round(x * f) / f : null);
  const raeder = ["vorne_links", "vorne_rechts", "hinten_links", "hinten_rechts"];
  const neue = z.reifenNeu?.some(Boolean) ?? false;
  const reifen = reifenBild(z) || neue ? Object.fromEntries(raeder.map((k, i) => [k, { ...(z.reifenNeu?.[i] ? { neu_seit_letztem_halt: true } : {}), profil_prozent: da(z.reifenRest[i]) ? Math.round((z.reifenRest[i] as number) * 100) : null, temperatur_grad: rund(z.reifenTemp[i] ?? null),
    // links, Mitte, rechts über die Lauffläche – zeigt Sturz und Druck
    ...(z.reifenTempZonen?.slice(i * 3, i * 3 + 3).filter(da).length === 3 ? { temperatur_links_mitte_rechts: z.reifenTempZonen.slice(i * 3, i * 3 + 3).map((t) => rund(t)) } : {}),
    ...(da(z.reifenDruck?.[i]) ? { [z.reifenLive ? "druck_jetzt_kpa" : "druck_kalt_kpa"]: rund(z.reifenDruck![i]) } : {}),
    ...(da(z.reifenMeter?.[i]) && (z.reifenMeter![i] as number) > 500 ? { gefahren_km: rund((z.reifenMeter![i] as number) / 1000) } : {}) }])) : null;
  return {
    bremsbalance: rund(z.bremsbalance, 10), traktionskontrolle: rund(z.tc), abs: rund(z.abs),
    oel_grad: rund(z.oelTemp), wasser_grad: rund(z.wasserTemp),
    reifensaetze_frei: z.reifensaetze, abschleppen_dauert_noch_s: da(z.abschleppen) && z.abschleppen > 0 ? Math.round(z.abschleppen) : null,
    reifen, reifen_stand: reifen ? z.reifenLive ? "laufend gemessen, gilt jetzt" : `gemessen beim letzten Halt in der Box, nicht live${neue ? "; neue Reifen misst iRacing erst beim nächsten Halt" : ""}` : null,
    // seit 22.12.: alles, was das Auto sonst noch meldet – nur vorhandene Werte
    ...weglassen({
      einstellungen_im_auto: einstellungenLage(z.einstellungen), oeldruck_bar: rund(z.oelDruck, 10), benzindruck_bar: rund(z.benzinDruck, 10), spannung_v: rund(z.spannung, 10),
      kuehlwasser_l: rund(z.wasserStand, 10), oel_l: rund(z.oelStand, 10), hybrid_batterie_prozent: da(z.batterie) ? Math.round(z.batterie * 100) : null,
      push_to_pass_uebrig: da(z.p2p) && z.p2p > 0 ? z.p2p : null, zusatzgewicht_kg: z.zusatzGewicht || null, leistung_angepasst_prozent: z.leistung || null,
      boxengasse_offen: z.boxOffen === false ? false : null, crew_arbeitet_am_auto: z.boxArbeit ? true : null,
      laufende_runde_gegen_bestzeit_s: rund(z.deltaBeste, 100), laufende_runde_gegen_beste_der_sitzung_s: rund(z.deltaSitzung, 100),
    }),
  };
}

const weglassen = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null));

/** Kacheln der Live-Anzeige: nur Werte, die das Auto wirklich liefert */
export function zustandKacheln(z: Zustand | null | undefined): Array<{ titel: string; wert: string; mehr?: string }> {
  if (!z) return [];
  const k: Array<{ titel: string; wert: string; mehr?: string }> = [];
  if (da(z.bremsbalance)) k.push({ titel: "Bremsbalance", wert: komma(z.bremsbalance, 1, false) });
  if (da(z.tc)) k.push({ titel: "Traktion", wert: komma(z.tc, 0, false) });
  if (da(z.abs)) k.push({ titel: "ABS", wert: komma(z.abs, 0, false) });
  if (da(z.oelTemp)) k.push({ titel: "Öl", wert: tempText(z.oelTemp) });
  if (da(z.wasserTemp)) k.push({ titel: "Wasser", wert: tempText(z.wasserTemp) });
  const r = reifenBild(z), km = Math.max(0, ...(z.reifenMeter ?? []).filter(da)) / 1000;
  if (z.reifenNeu?.every(Boolean)) k.push({ titel: "Reifen", wert: "neu", mehr: km >= 1 ? `${wegKm(km, false)} gefahren` : "gerade gewechselt" });
  else if (r?.schlechtester != null) k.push({ titel: "Reifen", wert: `${Math.round((z.reifenRest[r.schlechtester] as number) * 100)} %`, mehr: `${RAD.de[r.schlechtester]}${z.reifenLive ? "" : ", Stand Box"}` });
  if (da(z.reifensaetze) && z.reifensaetze < 100) k.push({ titel: "Reifensätze", wert: String(z.reifensaetze), mehr: "noch frei" });
  return k;
}
