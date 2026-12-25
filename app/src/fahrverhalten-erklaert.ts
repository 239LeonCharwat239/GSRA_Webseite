// Unter- und Übersteuern verständlich (Fund 06.12.: „Übersteuern · Scheitel – man weiß gar nicht, was damit gemeint ist,
// und anklicken tut nichts“; Nachtrag: „Was es ist, steht im Nachschlagewerk – verlinken. Wichtig ist: Wie verhindere
// ich das in diesem Fall?“). Hier stehen die Texte an einer Stelle: ein Satz, was passiert ist (mit der Phase in Worten),
// die Schritte, mit denen du es in genau dieser Kurve verhinderst (mit deinen Messwerten gegen die Referenz), der
// passende Begriff im Nachschlagewerk, kurze Sätze für den Renningenieur und die Antwort auf „Wo untersteuere ich?“.
// Nur reine Texte – die Seite setzt sie per textContent.
import { kurveText, type Befund } from "./analyse.ts";
import type { Verhalten } from "./fahrverhalten.ts";

const PHASE_IM = { einlenken: "beim Einlenken", scheitel: "im Scheitel", ausgang: "am Ausgang" } as const;
const PHASE_EN = { einlenken: "on turn-in", scheitel: "at the apex", ausgang: "on exit" } as const;
/** Was die Phasen meinen – in Klammern hinter der Phase */
const PHASE_KURZ = {
  einlenken: "vom Bremspunkt, bis das Lenkrad drin ist",
  scheitel: "der innerste, langsamste Punkt der Kurve",
  ausgang: "vom Scheitel bis zum Kurvenende, beim Gasgeben",
} as const;

const gross = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const artName = (v: Verhalten) => (v.art === "untersteuern" ? "Untersteuern" : "Übersteuern");

/** „Übersteuern am Ausgang“ statt „Übersteuern · Scheitel“ */
export function verhaltenTitel(v: Verhalten): string {
  return `${artName(v)} ${PHASE_IM[v.phase]}`;
}

/** kleine Zeile darunter: „mit Gas · deutlich · Gegenlenken“ */
export function verhaltenMerkmale(v: Verhalten): string {
  const teile = [v.mit === "bremse" ? "auf der Bremse" : v.mit === "gas" ? "mit Gas" : "ohne Pedal", v.staerke];
  if (v.gegenlenken) teile.push("Gegenlenken");
  return teile.join(" · ");
}

/** Ein Satz, was passiert ist – die Phase in Worten erklärt */
export function verhaltenWas(v: Verhalten): string {
  const wo = `${gross(PHASE_IM[v.phase])} (${PHASE_KURZ[v.phase]})`;
  const pedal = v.mit === "bremse" ? ", noch auf der Bremse" : v.mit === "gas" ? ", schon mit Gas" : "";
  if (v.art === "untersteuern") {
    const mehr = v.mehrLenkung != null ? ` Du lenkst dabei etwa ${v.mehrLenkung} % mehr, als die Kurve bräuchte.` : "";
    return `${wo} rutschen die Vorderräder${pedal} – das Auto schiebt nach außen, statt einzulenken.${mehr}`;
  }
  return `${wo} rutscht das Heck nach außen${pedal}${v.gegenlenken ? " – du musstest gegenlenken" : ""}.`;
}

const m = (x: number) => `${Math.round(Math.abs(x))} m`;
const kmh = (x: number) => `${Math.round(Math.abs(x))} km/h`;

/**
 * So verhinderst du es – zwei bis vier Schritte für genau diese Kurve. b = Vergleich dieser Kurve mit der Referenz
 * (bremsDiffM > 0: du bremst früher; scheitelDiffKmh > 0: du bist im Scheitel schneller; gasDiffM > 0: du gibst später
 * Vollgas). Was die Messung zeigt, kommt zuerst.
 */
export function verhindern(v: Verhalten, b?: Befund | null): string[] {
  const s: string[] = [];
  const br = b?.bremsDiffM ?? null, sc = b && Number.isFinite(b.scheitelDiffKmh) ? b.scheitelDiffKmh : null, ga = b?.gasDiffM ?? null;
  if (v.art === "untersteuern") {
    if (sc != null && sc >= 2 && v.phase !== "ausgang") s.push(`Du kommst ${kmh(sc)} schneller zum Scheitel als die Referenz – genau das schiebt die Front. Etwas weniger Tempo mit hinein.`);
    if (br != null && br <= -3 && v.phase !== "ausgang") s.push(`Du bremst ${m(br)} später als die Referenz – brems etwas früher, dann bist du beim Einlenken langsam genug.`);
    if (v.phase === "ausgang" || v.mit === "gas") {
      s.push("Erst die Lenkung aufmachen, dann Gas: Je weiter das Lenkrad offen ist, desto mehr Gas verträgt die Front.");
      if (ga != null && ga <= -3) s.push(`Du bist ${m(ga)} früher voll auf dem Gas als die Referenz – etwas später und gleichmäßiger.`);
    } else if (v.mit === "bremse") {
      s.push("Beim Einlenken weniger Bremsdruck: Die Vorderräder können nicht gleichzeitig voll bremsen und voll lenken – die Bremse langsam lösen, während du einlenkst.");
    } else {
      s.push("Nicht ohne Pedal in die Kurve rollen: die Bremse leicht bis ins Einlenken mitnehmen (Trail-Braking) – das drückt die Front auf die Straße.");
    }
    s.push("Wenn es schiebt, nicht noch mehr einlenken – das macht es schlimmer. Lenkung minimal öffnen, bis die Vorderräder wieder greifen.");
  } else {
    if (v.mit === "gas") {
      if (ga != null && ga <= -3) s.push(`Du bist ${m(ga)} früher voll auf dem Gas als die Referenz – das ist hier zu früh für die Hinterräder.`);
      s.push("Gas in zwei Stufen: erst sanft anlegen, voll erst, wenn das Lenkrad fast gerade ist.");
      s.push("Kommt das Heck trotzdem: am Ausgang einen Gang höher oder eine Stufe mehr Traktionskontrolle.");
    } else if (v.mit === "bremse") {
      if (br != null && br <= -3) s.push(`Du bremst ${m(br)} später als die Referenz – dadurch bremst du beim Einlenken noch hart.`);
      s.push("Die Bremse beim Einlenken langsam lösen, nicht schlagartig – plötzliches Loslassen nimmt dem Heck die Last.");
      s.push("Weniger Bremsdruck, sobald du lenkst: hart bremsen nur geradeaus.");
    } else {
      s.push("Nicht abrupt vom Gas gehen: Bist du zu schnell, das Gas eher halten und die Lenkung etwas öffnen statt zu lupfen.");
      s.push("Vor der Kurve fertig bremsen und mit leichtem Teilgas durch den Scheitel – das hält das Heck ruhig.");
    }
    if (v.gegenlenken) s.push("Gegenlenken klein halten und früh zurücknehmen – zu langes Gegenlenken schleudert das Heck in die andere Richtung.");
  }
  if (v.referenz === "nicht") s.push(`Die Referenz fährt hier ohne ${v.art === "untersteuern" ? "Schieben" : "ausbrechendes Heck"} – „Abspielen“ zeigt dir, wie sie bremst und Gas gibt.`);
  if (v.referenz === "auch") s.push(`Die Referenz hat das auch – dann hilft eher das Setup: ${v.art === "untersteuern" ? "mehr Haftung vorn (Stabilisator vorn weicher, mehr Flügel vorn)" : "mehr Stabilität hinten (Stabilisator hinten weicher, mehr Heckflügel)"}.`);
  return s;
}

/** Passender Begriff im Nachschlagewerk (Kennung wie in src/wissen/*.ts) */
export function begriffFuer(v: Verhalten): { id: string; name: string } {
  if (v.art === "untersteuern") return { id: "untersteuern", name: "Untersteuern" };
  if (v.mit === "gas") return { id: "power-oversteer", name: "Leistungsübersteuern" };
  if (v.mit === "rollen") return { id: "lastwechsel", name: "Lift-off-Übersteuern" };
  return { id: "uebersteuern", name: "Übersteuern" };
}
/** Grundbegriffe für die Kopfzeile der Kachel */
export const BEGRIFFE: readonly { id: string; name: string }[] = [{ id: "untersteuern", name: "Untersteuern" }, { id: "uebersteuern", name: "Übersteuern" }];

/** kurzer Rat (höchstens 60 Zeichen – so viel nimmt der Renningenieur-Server je Text) */
export function kurzRat(v: Pick<Verhalten, "art" | "phase" | "mit">, en = false): string {
  if (v.art === "untersteuern") {
    if (v.phase === "ausgang" || v.mit === "gas") return en ? "Open the wheel first, then full throttle" : "Erst Lenkung öffnen, dann voll aufs Gas";
    if (v.mit === "bremse") return en ? "Less brake pressure while turning in" : "Weniger Bremsdruck beim Einlenken";
    return en ? "Slower in, trail the brake into the turn" : "Langsamer rein, Bremse bis ins Einlenken";
  }
  if (v.mit === "gas") return en ? "Squeeze the throttle more gently" : "Gas gefühlvoller aufbauen";
  if (v.mit === "bremse") return en ? "Release the brake more gently on turn-in" : "Bremse beim Einlenken sanfter lösen";
  return en ? "No abrupt lift mid-corner" : "Nicht abrupt vom Gas gehen";
}

/** Für die KI: je Kurve kurze Felder (jeder Text unter 60 Zeichen, Schlüssel nur a–z und _) */
export function verhaltenFuerKi(v: Verhalten): Record<string, string | boolean> {
  return {
    stelle: kurveText(v.kurve),
    art: v.art,
    phase: v.phase,
    pedal: v.mit,
    staerke: v.staerke,
    gegenlenken: v.gegenlenken,
    ursache: v.referenz === "auch" ? "eher_auto_setup" : v.referenz === "nicht" ? "fahrweise" : "unbekannt",
    rat: kurzRat(v),
  };
}

/** Gesprochener Satz: „Kurve 4: Am Ausgang kommt das Heck – du musst gegenlenken. Gas gefühlvoller aufbauen.“ */
export function verhaltenSatz(v: Verhalten, en = false): string {
  if (en) {
    const was = v.art === "untersteuern" ? "the front washes out" : "the rear steps out";
    const name = (v.kurve.name ?? String(v.kurve.nr)).replace(/ und /g, " and ").replace(/ bis /g, " to ");
    return `Turn ${name}: ${was} ${PHASE_EN[v.phase]}${v.gegenlenken ? " – you had to countersteer" : ""}. ${kurzRat(v, true)}.`;
  }
  const was = v.art === "untersteuern" ? "schiebt das Auto über die Vorderräder" : "kommt das Heck";
  return `${kurveText(v.kurve)}: ${gross(PHASE_IM[v.phase])} ${was}${v.gegenlenken ? " – du musst gegenlenken" : ""}. ${kurzRat(v)}.`;
}

/** Fragt jemand nach Unter- oder Übersteuern? („Wo untersteuere ich?“, „Wo kommt das Heck?“, „does it understeer“) */
export const VERHALTEN_FRAGE = /untersteu|übersteu|uebersteu|understeer|oversteer|(heck|rear)\b.{0,20}(kommt|raus|steps? out|loose)|schiebt (das auto|die front)|front (washes|pushes)/i;

/** Antwort des Renningenieurs auf „Wo untersteuere ich?“ aus einer Runde (kalibriert = Lenk- und Richtungsdaten da) */
export function verhaltenAntwort(f: { kalibriert: boolean; kurven: Verhalten[] } | null, frage: string, en = false): string {
  if (!f) return en ? "I need two clean laps on this track first – then I can tell you where the car understeers or oversteers." : "Dafür brauche ich erst zwei saubere Runden hier – dann sage ich dir, wo das Auto schiebt oder das Heck kommt.";
  if (!f.kalibriert) return en ? "This lap has no steering or heading data, so I can't judge it – the next lap will." : "In dieser Runde fehlen Lenk- oder Richtungsdaten – ab der nächsten Runde kann ich das sagen.";
  const nur = /untersteu|understeer|schiebt|front/i.test(frage) && !/übersteu|uebersteu|oversteer|heck|rear/i.test(frage) ? "untersteuern"
    : /übersteu|uebersteu|oversteer|heck|rear/i.test(frage) && !/untersteu|understeer/i.test(frage) ? "uebersteuern" : null;
  const liste = f.kurven.filter((v) => !nur || v.art === nur).slice(0, 3);
  if (!liste.length) {
    if (nur === "untersteuern") return en ? "No real understeer in your last lap – the front was fine everywhere." : "Kein auffälliges Untersteuern in deiner letzten Runde – die Front hat überall gehalten.";
    if (nur === "uebersteuern") return en ? "No real oversteer in your last lap – the rear stayed calm." : "Kein auffälliges Übersteuern in deiner letzten Runde – das Heck war überall ruhig.";
    return en ? "The car was calm in every corner last lap – no understeer or oversteer worth mentioning." : "Das Auto war in deiner letzten Runde überall ruhig – kein auffälliges Unter- oder Übersteuern.";
  }
  const saetze = liste.map((v) => verhaltenSatz(v, en));
  const setup = liste.filter((v) => v.referenz === "auch").length;
  if (setup && setup === liste.length) saetze.push(en ? "Your reference lap does the same there, so it's more the car or setup than you." : "Die Referenz macht dort dasselbe – das liegt eher am Auto oder Setup als an dir.");
  return saetze.join(" ");
}
