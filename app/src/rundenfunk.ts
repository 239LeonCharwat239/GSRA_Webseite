// Der Funkspruch nach einer Runde (Fund 21.12.: „Sie schwafelt manchmal einen Kram, den ich gar nicht verstehe“). Vorher
// kam alles auf einmal: Zeit, Abstand, Kurve, Ursache, Tipp, der Schnellste im Feld und beide Nachbarn – bis zu sieben
// Sätze. Ein echter Renningenieur wählt aus:
//  * im Rennen zuerst der Zweikampf, sonst die eine Stelle, die Zeit kostet,
//  * im Training und Qualifying die Zeit, die eine Stelle und was dort zu ändern ist,
//  * höchstens drei kurze Sätze, keine Ausrufe, nichts doppelt.
// Fertige Sätze aus Messwerten, ohne KI – Deutsch und Englisch (andere Sprachen: ansagen.ts).
import type { Befund } from "./analyse.ts";
import { kurveText } from "./analyse.ts";
import { auf5, tempoAnsage, wegAnsage } from "./einheiten.ts";
import { abstandSatz, type Gegner } from "./vorlagen.ts";
import { waehle } from "./abwechslung.ts";
import type { Fahrbahn } from "./naesse.ts";

export type RundenFakten = {
  zeit: string; // fertig geschrieben: 1:43,412
  /** erste gewertete Runde, neue Bestzeit oder langsamer als die Bestzeit */
  art: "erste" | "best" | "langsamer";
  /** best: so viel schneller als vorher; langsamer: so viel über der Bestzeit (Sekunden) */
  unterschied: number | null;
  stelle: Befund | null;
  rennen: boolean;
  vor: Gegner | null;
  hinter: Gegner | null;
  /** der Schnellste im Feld – nur im Training/Qualifying und nicht jede Runde */
  schnellster: { name: string; rueckstand: number; kurve: string | null; verlust: number | null } | null;
  /** mit dieser Runde bist du der Schnellste im Feld (schnellste-runde.ts) */
  schnellsteImFeld?: boolean;
  /** Nässe dieser Runde: „Bestzeit“ meint dann die schnellste bei ähnlicher Nässe – und so heißt sie auch */
  fahrbahn?: Fahrbahn;
};

const z = (x: number, stellen: number, en: boolean) => (en ? x.toFixed(stellen) : x.toFixed(stellen).replace(".", ","));

/** Was der Fahrer an dieser Stelle ändern soll – ein kurzer Satz aus den Messwerten; null = verteilt sich. Im Deutschen auf 5 Meter
 *  gerundet: Genauer trifft beim Fahren niemand, und diese Sätze gibt es als Aufnahme (aufnahme-liste.ts) */
export function stellenRat(b: Befund, en = false): string | null {
  const brems = b.bremsDiffM, mitte = b.scheitelDiffKmh, gas = b.gasDiffM;
  const weg = (m: number) => wegAnsage(Math.round(Math.abs(m)))[en ? "en" : "de"];
  const tempo = (v: number) => tempoAnsage(Math.round(Math.abs(v)))[en ? "en" : "de"];
  if (brems != null && brems <= -4.5 && mitte <= -2.5) {
    return en ? "You brake later there but lose the middle of the corner, so brake a touch earlier." : "Du bremst dort später, verlierst aber die Kurvenmitte, also eine Spur früher bremsen.";
  }
  const rund = (m: number) => `rund ${wegAnsage(auf5(m)).de}`;
  if (brems != null && brems >= 4.5) return en ? `You're braking ${weg(brems)} earlier than on your best lap.` : `Du bremst dort ${rund(brems)} früher als auf deiner Bestzeit.`;
  if (mitte <= -2.5) return en ? `You're ${tempo(mitte)} slower mid-corner, so release the brake more gently.` : `In der Kurvenmitte fehlen dir ${tempo(mitte)}, lös die Bremse weicher.`;
  if (gas != null && gas >= 8.5) return en ? `You're ${weg(gas)} later on the throttle, open the wheel sooner.` : `Du gehst ${rund(gas)} später aufs Gas, mach die Lenkung früher auf.`;
  return null;
}

/** Hinter mir drängt einer, oder der Vordermann ist nah genug – dann geht es um den Zweikampf, nicht um Kurven */
export const imZweikampf = (f: Pick<RundenFakten, "vor" | "hinter">) => (f.vor != null && f.vor.abstand <= 3) || (f.hinter != null && f.hinter.abstand <= 1.5 && (f.hinter.trend == null || f.hinter.trend <= 0.05));

export function rundenFunk(f: RundenFakten, art = "kumpel", en = false): string {
  const knapp = art === "knapp";
  const s: string[] = [];
  const u = f.unterschied;
  const wo = f.fahrbahn === "nass" ? { de: "im Nassen", vorn: "Im Nassen: ", en: "in the wet" } : f.fahrbahn === "feucht" ? { de: "bei feuchter Strecke", vorn: "Bei feuchter Strecke: ", en: "on a damp track" } : null;
  if (f.art === "best") {
    const um = u != null && u >= 0.005 ? (en ? `, ${z(u, 2, en)} seconds quicker` : `, ${z(u, 2, en)} Sekunden schneller als vorher`) : "";
    s.push(wo ? (en ? `Your best lap ${wo.en}, ${f.zeit}${um}.` : `Deine schnellste Runde ${wo.de}: ${f.zeit}${um}.`) : en ? `Best lap, ${f.zeit}${um}.` : `Bestzeit, ${f.zeit}${um}.`);
    if (f.schnellsteImFeld) s.push(en ? "That's the fastest lap in the field." : "Das ist die schnellste Runde im Feld.");
    else if (art === "motivator" && !(f.rennen && imZweikampf(f))) s.push(en ? "Well done." : "Stark gemacht.");
  } else if (f.art === "langsamer" && u != null && (!f.rennen || u < 3)) {
    if (en) s.push(knapp ? `${f.zeit}, plus ${z(u, 2, en)}.` : `${f.zeit}, ${z(u, 2, en)} seconds off your best${wo ? ` ${wo.en}` : ""}.`);
    else {
      const um = u < 0.005 ? ", gleichauf mit deiner Bestzeit" : !knapp ? `, ${z(u, 2, en)} Sekunden über deiner Bestzeit` : u < 2.95 ? `, plus ${z(u, 2, en)} s` : "";
      s.push(`${wo?.vorn ?? ""}${f.zeit}${um}.`);
    }
  } else {
    s.push(`${f.zeit}.`);
    if (f.schnellsteImFeld) s.push(en ? "That's the fastest lap in the field." : "Das ist die schnellste Runde im Feld.");
  }

  if (f.rennen && imZweikampf(f)) {
    const a = en ? abstandEn(f.vor, f.hinter) : abstandSatz(art, f.vor, f.hinter);
    if (a) s.push(a);
    return s.join(" ");
  }
  const b = f.stelle;
  if (b && b.verlust >= 0.05 && (!f.rennen || b.verlust >= 0.15)) {
    const ort = en ? `Turn ${(b.kurve.name ?? String(b.kurve.nr)).replace(/ und /g, " and ").replace(/ bis /g, " to ")}` : kurveText(b.kurve);
    s.push(knapp ? `${ort}: ${z(b.verlust, 2, en)}${en ? "" : " s"}.`
      : en ? waehle("stelle-en", [`Most of it is in ${ort}, ${z(b.verlust, 2, en)}.`, `${ort} costs you the most, ${z(b.verlust, 2, en)}.`])
        : waehle("stelle-de", [`Die meiste Zeit liegt hier: ${ort}, ${z(b.verlust, 2, en)} Sekunden.`, `Größter Verlust: ${ort}, ${z(b.verlust, 2, en)} Sekunden.`]));
    const rat = stellenRat(b, en);
    if (rat && !knapp) s.push(rat);
    return s.join(" ");
  }
  const g = f.schnellster;
  if (g && !f.rennen && g.rueckstand > 0.05) {
    const wo = g.kurve && g.verlust != null && g.verlust > 0.02 ? (en ? `, mostly in turn ${g.kurve}` : `, am meisten in Kurve ${g.kurve}`) : "";
    s.push(en ? `${g.name} is quickest, ${z(g.rueckstand, 2, en)} ahead of you${wo}.` : `Der Schnellste ist ${g.name}, dir fehlen ${z(g.rueckstand, 2, en)} Sekunden${wo}.`);
  }
  return s.join(" ");
}

function abstandEn(vor: Gegner | null, hinter: Gegner | null): string | null {
  const nach = (g: Gegner) => g.name.trim().split(/\s+/).at(-1) ?? g.name;
  const teile: string[] = [];
  if (vor && vor.abstand <= 3) {
    const t = vor.trend;
    teile.push(`${nach(vor)} is ${z(vor.abstand, 1, true)} ahead${t != null && t < -0.05 ? `, you're gaining ${z(-t, 1, true)} a lap` : t != null && t > 0.05 ? `, pulling away ${z(t, 1, true)} a lap` : ""}.`);
  }
  if (hinter && hinter.abstand <= 1.5 && (hinter.trend == null || hinter.trend <= 0.05)) {
    teile.push(`${nach(hinter)} is ${z(hinter.abstand, 1, true)} behind${hinter.trend != null && hinter.trend < -0.05 ? `, closing ${z(-hinter.trend, 1, true)} a lap` : ""}.`);
  }
  return teile.length ? teile.join(" ") : null;
}
