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
import type { Verhalten } from "./fahrverhalten.ts";
import type { Fahrbahn } from "./naesse.ts";
import type { FunkGrund } from "./ursachen.ts";

export type RundenFakten = {
  zeit: string; // fertig geschrieben: 1:43,412
  /** erste gewertete Runde, neue Bestzeit oder langsamer als die Bestzeit */
  art: "erste" | "best" | "langsamer";
  /** best: so viel schneller als vorher; langsamer: so viel über der Bestzeit (Sekunden) */
  unterschied: number | null;
  stelle: Befund | null;
  /** gemessener Grund an dieser Stelle (Pole-Abo, ursachen.ts) */
  grund?: FunkGrund | null;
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

/** Rutscht das Auto dort (und in der Bestzeit nicht), geht das vor: Mehr Tempo würde es nur schlimmer machen */
const RUTSCHT: Record<"de" | "en", Record<Verhalten["art"], Record<Verhalten["mit"], string>>> = {
  de: {
    untersteuern: { bremse: "Das Auto schiebt dort beim Bremsen über die Vorderräder, lös die Bremse früher.", gas: "Das Auto schiebt dort am Gas über die Vorderräder, erst Lenkung auf, dann Gas.", rollen: "Das Auto schiebt dort über die Vorderräder, geh mit etwas weniger Tempo rein." },
    uebersteuern: { bremse: "Dort kommt dir beim Bremsen das Heck, lös die Bremse sanfter.", gas: "Dort kommt dir am Gas das Heck, geh weicher drauf.", rollen: "Dort kommt dir das Heck, lenk etwas ruhiger." },
  },
  en: {
    untersteuern: { bremse: "The front washes out there on the brakes, release them earlier.", gas: "The front washes out there on throttle, open the wheel first.", rollen: "The front washes out there, take a bit less speed in." },
    uebersteuern: { bremse: "The rear steps out there on the brakes, release them more gently.", gas: "The rear steps out there on throttle, be smoother with it.", rollen: "The rear steps out there, be calmer with the wheel." },
  },
};
/** Es bleibt Haftung übrig: wo und was damit zu tun ist (haftung.ts, ratArt) */
const RESERVE: Record<"de" | "en", Record<string, string>> = {
  de: {
    "bremsen-fester": "Beim Bremsen halten die Reifen dort mehr aus, brems fester und dafür später.", "einlenken-mitnehmen": "Beim Einlenken ist dort noch Haftung übrig, nimm etwas Bremse mit in die Kurve.",
    "einlenken-tempo": "Beim Einlenken ist dort noch Haftung übrig, da geht mehr Tempo.", "mitte-tempo": "In der Kurvenmitte ist dort noch Haftung übrig, da geht mehr Tempo.",
    "ausgang-gas": "Am Ausgang ist dort noch Haftung übrig, geh früher ans Gas.", "ausgang-tempo": "Am Ausgang ist dort noch Haftung übrig, da geht mehr Tempo.",
  },
  en: {
    "bremsen-fester": "The tyres can take more there under braking, brake harder and later.", "einlenken-mitnehmen": "There's grip left there on turn-in, trail a bit of brake into the corner.",
    "einlenken-tempo": "There's grip left there on turn-in, you can carry more speed.", "mitte-tempo": "There's grip left there mid-corner, you can carry more speed.",
    "ausgang-gas": "There's grip left there on exit, get on the throttle earlier.", "ausgang-tempo": "There's grip left there on exit, you can carry more speed.",
  },
};

/** Was der Fahrer an dieser Stelle ändern soll – ein kurzer Satz aus den Messwerten; null = verteilt sich. Im Deutschen auf 5 Meter
 *  gerundet: Genauer trifft beim Fahren niemand, und diese Sätze gibt es als Aufnahme (aufnahme-liste.ts). g = gemessener Grund:
 *  Rutschen geht vor, dann der engere Bogen; bleibt Haftung übrig, sagt der Satz das dazu */
export function stellenRat(b: Befund, en = false, g: FunkGrund | null = null): string | null {
  const brems = b.bremsDiffM, mitte = b.scheitelDiffKmh, gas = b.gasDiffM, l = en ? "en" : "de";
  const weg = (m: number) => wegAnsage(Math.round(Math.abs(m)))[l];
  const tempo = (v: number) => tempoAnsage(Math.round(Math.abs(v)))[l];
  if (brems != null && brems <= -4.5 && mitte <= -2.5) {
    return en ? "You brake later there but lose the middle of the corner, so brake a touch earlier." : "Du bremst dort später, verlierst aber die Kurvenmitte, also eine Spur früher bremsen.";
  }
  const rutscht = g?.rutscht ? RUTSCHT[l][g.rutscht.art][g.rutscht.mit] : null, r = rutscht ? null : g?.reserve ?? null;
  if (rutscht && g?.rutscht?.staerke === "deutlich") return rutscht;
  const rund = (m: number) => `rund ${wegAnsage(auf5(m)).de}`;
  if (brems != null && brems >= 4.5) {
    const dazu = r?.rat === "fester" ? (en ? ", and you can brake harder" : ", und du kannst fester bremsen") : "";
    return en ? `You're braking ${weg(brems)} earlier than on your best lap${dazu}.` : `Du bremst dort ${rund(brems)} früher als auf deiner Bestzeit${dazu}.`;
  }
  if (g?.eng) return en ? "Your line is tighter there than on your best lap, use the full width of the track." : "Dein Bogen ist dort enger als auf deiner Bestzeit, nutz die ganze Breite der Strecke.";
  const uebrig = en ? "and there's still grip left" : "dabei ist dort noch Haftung übrig";
  if (mitte <= -2.5) {
    const was = r?.rat === "mitnehmen" ? (en ? "trail a bit of brake into the corner" : "nimm etwas Bremse mit in die Kurve") : r?.rat === "tempo" && r.phase !== "ausgang" ? uebrig : en ? "so release the brake more gently" : "lös die Bremse weicher";
    return en ? `You're ${tempo(mitte)} slower mid-corner, ${was}.` : `In der Kurvenmitte fehlen dir ${tempo(mitte)}, ${was}.`;
  }
  if (gas != null && gas >= 8.5) {
    const was = r?.phase === "ausgang" ? uebrig : en ? "open the wheel sooner" : "mach die Lenkung früher auf";
    return en ? `You're ${weg(gas)} later on the throttle, ${was}.` : `Du gehst ${rund(gas)} später aufs Gas, ${was}.`;
  }
  return rutscht ?? (r ? RESERVE[l][`${r.phase}-${r.rat}`] ?? null : null);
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
    const rat = stellenRat(b, en, f.grund ?? null);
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
