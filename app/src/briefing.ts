// Gesprochenes Briefing (Wunsch 21.12.: „weil es gibt dort jetzt irgendwie die Briefing-Funktion“). iRacings neues
// Briefing-Fenster (2027 Season 1) hat keine eigene Schnittstelle – die Angaben darin stehen aber in der Sitzungsinfo:
// Länge, Startart, X-Grenze, Fast Repairs, Boxentempo, Klassen. Daraus, aus Startplatz, Wetter und deinem Verbrauch baut
// der Renningenieur sein eigenes Briefing: von selbst vor dem Rennen (einmal, abschaltbar) und auf Zuruf „Briefing“.
// Nur, was wirklich bekannt ist – fehlt etwas, wird es nicht erwähnt.
import type { Briefing, Sitzung } from "./typen.ts";

export type BriefingLage = {
  sitzung: Sitzung | null;
  platz: number | null;
  autos: number | null;
  vor: string | null;
  hinter: string | null;
  /** fertiger kurzer Wettersatz oder null */
  wetter: string | null;
  verbrauch: number | null;
  rundenzeit: number | null;
  /** Das Rennen läuft schon (oder ist vorbei): Platz statt Startplatz, keine Startart, kein Spritplan ab Runde 0 */
  laeuft?: boolean;
  /** eigene Bestzeit hier, fertig geschrieben */
  bestzeit: string | null;
};

type Ablauf = Briefing["sitzungen"][number];
export type SitzungsArt = "rennen" | "quali" | "training";
export const sitzungsArt = (art: string | null | undefined): SitzungsArt => (/race|rennen|heat|feature|consolation/i.test(art ?? "") ? "rennen" : /qual/i.test(art ?? "") ? "quali" : "training");
const NAME = { de: { rennen: "Rennen", quali: "Qualifying", training: "Training" }, en: { rennen: "race", quali: "qualifying", training: "practice" } };
const z = (x: number, stellen: number, en: boolean) => (en ? x.toFixed(stellen) : x.toFixed(stellen).replace(".", ","));

function dauer(a: Ablauf, en: boolean): string | null {
  const teile: string[] = [];
  if (a.runden != null && a.runden > 0) teile.push(en ? `${a.runden} lap${a.runden === 1 ? "" : "s"}` : `${a.runden} Runde${a.runden === 1 ? "" : "n"}`);
  // Rennen mit Rundenzahl haben in iRacing meist noch eine lange Höchstzeit – die nennt niemand im Briefing
  if (a.sekunden != null && a.sekunden > 0 && !teile.length) {
    const min = Math.round(a.sekunden / 60);
    teile.push(en ? `${min} minutes` : `${min} Minuten`);
  }
  return teile[0] ?? null;
}

/** Runden bis ins Ziel aus Rundenzahl oder Zeit (eine Runde kommt nach Ablauf der Zeit noch dazu); beides begrenzt: was zuerst kommt */
export function rennRunden(a: Ablauf | null, rundenzeit: number | null): number | null {
  if (!a) return null;
  const nachZeit = a.sekunden != null && a.sekunden > 0 && rundenzeit != null && rundenzeit > 20 ? Math.ceil(a.sekunden / rundenzeit) + 1 : null;
  if (a.runden != null && a.runden > 0) return nachZeit != null ? Math.min(a.runden, nachZeit) : a.runden;
  return nachZeit;
}

export function briefingSatz(l: BriefingLage, en: boolean): string | null {
  const s = l.sitzung, b = s?.briefing;
  if (!s || (!s.strecke && !b)) return null;
  const n = NAME[en ? "en" : "de"];
  const jetzt = b?.sitzungen.find((x) => x.nr === b.aktuell) ?? null;
  const art = sitzungsArt(jetzt?.art ?? s.sitzungsart);
  const satz: string[] = [];
  const wo = s.strecke ?? "";
  const d = jetzt ? dauer(jetzt, en) : null;
  satz.push(en ? `Briefing${wo ? ` for ${wo}` : ""}: ${n[art]}${d ? `, ${d}` : ""}.` : `Briefing${wo ? ` für ${wo}` : ""}: ${n[art]}${d ? `, ${d}` : ""}.`);

  if (art === "rennen") {
    if (l.platz != null && l.platz > 0) {
      const nachbarn = [l.vor ? (en ? `${l.vor} ahead` : `vor dir ${l.vor}`) : null, l.hinter ? (en ? `${l.hinter} behind` : `hinter dir ${l.hinter}`) : null].filter(Boolean).join(", ");
      if (l.laeuft) satz.push(en ? `You're P${l.platz}${l.autos ? ` of ${l.autos}` : ""}${nachbarn ? `, ${nachbarn}` : ""}.` : `Du bist auf Platz ${l.platz}${l.autos ? ` von ${l.autos}` : ""}${nachbarn ? `, ${nachbarn}` : ""}.`);
      else satz.push(en ? `You start P${l.platz}${l.autos ? ` of ${l.autos}` : ""}${nachbarn ? `, ${nachbarn}` : ""}.` : `Du startest von Platz ${l.platz}${l.autos ? ` von ${l.autos}` : ""}${nachbarn ? `, ${nachbarn}` : ""}.`);
    }
    if (b?.stehend != null && !l.laeuft) satz.push(b.stehend ? (en ? "Standing start." : "Stehender Start.") : (en ? "Rolling start." : "Fliegender Start."));
    const runden = rennRunden(jetzt, l.rundenzeit);
    if (runden != null && l.verbrauch != null && l.verbrauch > 0 && !l.laeuft) {
      const liter = Math.ceil((runden + 0.5) * l.verbrauch);
      const tank = s.tankL ?? null;
      const stopps = tank ? Math.ceil(liter / tank) - 1 : 0;
      satz.push(en
        ? `At ${z(l.verbrauch, 1, true)} litres a lap you need about ${liter} litres${stopps > 0 ? `, so plan ${stopps} fuel stop${stopps > 1 ? "s" : ""}` : ", no fuel stop needed"}.`
        : `Bei ${z(l.verbrauch, 1, false)} Litern pro Runde brauchst du etwa ${liter} Liter${stopps > 0 ? `, also ${stopps === 1 ? "ein Tankstopp" : `${stopps} Tankstopps`}` : ", ohne Tankstopp"}.`);
    }
  } else {
    // „Danach Qualifying, 2 Runden, und Rennen, 20 Runden.“
    const danach = (b?.sitzungen ?? []).filter((x) => jetzt != null && x.nr > jetzt.nr && sitzungsArt(x.art) !== "training").slice(0, 2)
      .map((x) => { const dd = dauer(x, en); return `${n[sitzungsArt(x.art)]}${dd ? (en ? ` (${dd})` : ` mit ${dd}`).replace("mit 1 Runde", "mit einer Runde") : ""}`; });
    if (danach.length) satz.push(en ? `After that: ${danach.join(", then ")}.` : `Danach ${danach.join(" und ")}.`);
    if (l.bestzeit) satz.push(en ? `Your best here is ${l.bestzeit}.` : `Deine Bestzeit hier ist ${l.bestzeit}.`);
  }
  if (b?.klassen != null && b.klassen > 1) satz.push(en ? `${b.klassen} car classes on track.` : `${b.klassen} Fahrzeugklassen im Feld.`);
  const regeln: string[] = [];
  if (b?.vorfallGrenze != null) regeln.push(en ? `the limit is ${b.vorfallGrenze}x` : `bei ${b.vorfallGrenze} X ist Schluss`);
  if (b?.fastRepairs != null && art === "rennen") regeln.push(b.fastRepairs === 0 ? (en ? "no fast repair" : "kein Fast Repair") : b.fastRepairs > 20 ? "" : b.fastRepairs === 1 ? (en ? "one fast repair" : "ein Fast Repair") : (en ? `${b.fastRepairs} fast repairs` : `${b.fastRepairs} Fast Repairs`));
  if (b?.boxTempoKmh != null) regeln.push(en ? `pit speed ${Math.round(b.boxTempoKmh)} km/h` : `Boxentempo ${Math.round(b.boxTempoKmh)} km/h`);
  const r = regeln.filter(Boolean).join(", ");
  if (r) satz.push(`${r.charAt(0).toUpperCase()}${r.slice(1)}.`);
  if (l.wetter) satz.push(l.wetter);
  return satz.length > 1 ? satz.join(" ") : null;
}

/** Dieselben Eckdaten für die KI („Wie lange geht das Rennen?“, „Wie viele X darf ich haben?“) */
export function veranstaltungLage(s: Sitzung | null): Record<string, unknown> | null {
  const b = s?.briefing;
  if (!b) return null;
  return {
    ort: [b.ort, b.land].filter(Boolean).join(", ") || null,
    ablauf: b.sitzungen.slice(0, 6).map((x) => `${NAME.de[sitzungsArt(x.art)]}${dauer(x, false) ? `: ${dauer(x, false)}` : ""}${x.nr === b.aktuell ? " (läuft gerade)" : ""}`),
    start: b.stehend == null ? null : b.stehend ? "stehend" : "fliegend",
    x_grenze: b.vorfallGrenze, fast_repairs_erlaubt: b.fastRepairs, boxentempo_kmh: b.boxTempoKmh != null ? Math.round(b.boxTempoKmh) : null,
    fahrzeugklassen: b.klassen,
  };
}
