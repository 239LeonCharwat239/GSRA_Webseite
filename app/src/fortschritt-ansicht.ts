// Seite „Fortschritt“ (Wunsch 23.12., erweitert 24.12.): Kilometer und Runden, Verlauf von Woche zu Woche und Erfolge – für
// alle kostenlos; dazu Streckenziele mit Medaillen (Pole-Abo). Gerechnet wird in fahrtenbuch.ts, erfolge.ts und
// streckenziele.ts, hier nur Anzeige, Speicher und die kleine Meldung beim Schaffen.
// Im Rennen stört nichts: Neue Erfolge warten bis zur Zielflagge bzw. bis die Sitzung vorbei ist.

import { ausArchiv, buchLesen, buchPacken, rennenEintragen, rundenEintragen, streckeAusBuch, wochenAbstand, wochenFortschritt, wochenSerie, type Buch, type BuchRennen, type Woche } from "./fahrtenbuch.ts";
import { erfolge, festhalten, geschafft, GRUPPEN, naechste, neueErfolge, rang, type ErfolgStand, type Gruppe } from "./erfolge.ts";
import { BILD } from "./erfolge-bilder.ts";
import { FAHRBAHN_NAME, type Fahrbahn } from "./naesse.ts";
import type { ArchivRunde } from "./rundenarchiv.ts";
import { bisMedaille, GOLD, kurzeZeit, MEDAILLEN, streckenziele, ZIEL_NAME, zielSatz, zeitZiel, type Erreicht, type StreckenStand, type ZielArt } from "./streckenziele.ts";

const SPEICHER = "gsra_fahrtenbuch";
const SVG = "http://www.w3.org/2000/svg";
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text?: string) => {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
};
const zahl = (n: number, stellen = 0) => n.toLocaleString("de-DE", { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
const tag = (ms: number) => new Date(ms).toLocaleDateString("de-DE", { day: "numeric", month: "numeric" });
const datumLang = (ms: number) => new Date(ms).toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" });

/** Medaille: Sechseck in der Farbe der Stufe, außen der Weg zur nächsten Stufe */
export function medaille(e: Pick<ErfolgStand, "id" | "stufe" | "anteil">, ring = true): HTMLElement {
  const box = el("span", `medaille st-${Math.min(7, e.stufe)}`);
  box.setAttribute("aria-hidden", "true");
  const s = document.createElementNS(SVG, "svg");
  s.setAttribute("viewBox", "0 0 64 64");
  const teil = (d: string, klasse: string, extra: Record<string, string> = {}) => {
    const p = document.createElementNS(SVG, "path");
    p.setAttribute("d", d);
    p.setAttribute("class", klasse);
    for (const [k, w] of Object.entries(extra)) p.setAttribute(k, w);
    s.append(p);
  };
  const KREIS = "M32 3a29 29 0 1 1 0 58 29 29 0 1 1 0-58z";
  if (ring) {
    teil(KREIS, "m-bahn");
    teil(KREIS, "m-weg", { pathLength: "100", "stroke-dasharray": `${Math.round(e.anteil * 100)} 100` });
  }
  teil("M32 9.500 51.500 20.750v22.500L32 54.500 12.500 43.250v-22.500z", "m-feld");
  teil("M32 13.500 48 22.700v18.600L32 50.500 16 41.300V22.700z", "m-kante");
  teil(BILD[e.id], "m-bild", { transform: "translate(17.600 17.600) scale(1.2)" });
  box.append(s);
  return box;
}

/** schöne Schrittweite für 3 bis 5 Linien */
const schritt = (spanne: number) => [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20].find((s) => spanne / s <= 4.2) ?? 60;

/** Ein Satz zum Verlauf – nur, was die Zahlen hergeben */
export function verlaufSatz(w: Woche[]): string {
  const a = w[0], z = w[w.length - 1];
  if (!a || !z) return "Sobald du gültige Runden fährst, siehst du hier, wie du dich von Woche zu Woche verbesserst.";
  if (w.length === 1) return `Bisher eine Woche mit ${z.runden === 1 ? "einer Runde" : `${zahl(z.runden)} Runden`} auf dieser Strecke. Ab der zweiten Woche siehst du hier deinen Fortschritt.`;
  const bestJetzt = Math.min(...w.map((x) => x.beste)), diffBeste = a.beste - bestJetzt, diffTypisch = a.typisch - z.typisch;
  const saetze: string[] = [];
  const seit = `Seit der Woche vom ${tag(a.start)}`;
  if (diffBeste >= 0.005) saetze.push(`${seit} ist deine Bestzeit ${zahl(diffBeste, 2)} s schneller geworden.`);
  else saetze.push(`${seit} steht deine Bestzeit.`);
  if (diffTypisch >= 0.05) saetze.push(`Eine normale Runde ist ${zahl(diffTypisch, 2)} s schneller.`);
  else if (diffTypisch <= -0.05) saetze.push(`Eine normale Runde war zuletzt ${zahl(-diffTypisch, 2)} s langsamer als am Anfang.`);
  if (a.schwankung != null && z.schwankung != null && Math.abs(a.schwankung - z.schwankung) >= 0.05) {
    saetze.push(z.schwankung < a.schwankung ? `Du fährst gleichmäßiger: ±${zahl(z.schwankung, 2)} s statt ±${zahl(a.schwankung, 2)} s.` : `Deine Runden schwanken etwas mehr: ±${zahl(z.schwankung, 2)} s statt ±${zahl(a.schwankung, 2)} s.`);
  }
  return saetze.join(" ");
}

function verlaufBild(w: Woche[], zeitText: (s: number) => string): HTMLElement {
  const box = el("div", "fs-bild");
  const alle = w.flatMap((x) => [x.beste, x.typisch]);
  let von = Math.min(...alle), bis = Math.max(...alle);
  const luft = Math.max(0.1, (bis - von) * 0.12);
  von -= luft;
  bis += luft;
  const letzte = Math.max(1, wochenAbstand(w[0]!.start, w[w.length - 1]!.start));
  const x = (s: Woche) => (wochenAbstand(w[0]!.start, s.start) / letzte) * 100;
  const y = (zeit: number) => ((zeit - von) / (bis - von)) * 100; // oben = schneller
  const flaeche = el("div", "fs-flaeche");
  const s = schritt(bis - von);
  for (let t = Math.ceil(von / s) * s; t <= bis; t += s) {
    const l = el("span", "fs-linie", zeitText(t).replace(/(,\d)\d\d$/, "$1"));
    l.style.top = `${y(t)}%`;
    flaeche.append(l);
  }
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 100 100");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  for (const art of ["typisch", "beste"] as const) {
    const p = document.createElementNS(SVG, "polyline");
    p.setAttribute("points", w.map((a) => `${x(a).toFixed(2)},${y(a[art]).toFixed(2)}`).join(" "));
    p.setAttribute("class", `fs-${art}`);
    svg.append(p);
  }
  flaeche.append(svg);
  const jede = Math.max(1, Math.ceil(w.length / 8));
  w.forEach((a, i) => {
    for (const art of ["typisch", "beste"] as const) {
      const p = el("span", `fs-punkt fs-${art}`);
      p.style.left = `${x(a)}%`;
      p.style.top = `${y(a[art])}%`;
      p.title = `Woche vom ${tag(a.start)}: ${art === "beste" ? "Bestzeit" : "normale Runde"} ${zeitText(a[art])} · ${a.runden === 1 ? "1 Runde" : `${zahl(a.runden)} Runden`}`;
      flaeche.append(p);
    }
    if (i % jede === 0 || i === w.length - 1) {
      const d = el("span", "fs-datum", tag(a.start));
      d.style.left = `${x(a)}%`;
      flaeche.append(d);
    }
  });
  box.append(flaeche);
  return box;
}

/** „Zeit, Sauberkeit und Erfahrung“ */
const undListe = (w: string[]) => (w.length < 2 ? w.join("") : `${w.slice(0, -1).join(", ")} und ${w[w.length - 1]}`);
/** Name einer Strecke mit Auto, bei Nässe mit Zusatz */
const paarName = (s: { strecke: string; auto: string; naesse: Fahrbahn }) => `${s.strecke} – ${s.auto}${s.naesse === "trocken" ? "" : ` (${FAHRBAHN_NAME[s.naesse]})`}`;

export type Fortschritt = {
  /** nächstes Zeitziel für Strecke, Auto und Nässe (Pole-Abo) – für die Leiste beim Fahren und den Renningenieur */
  ziel(strecke: string, auto: string, naesse: Fahrbahn): { zeit: number; fehlt: number; medaille: string; saetze: string[] } | null;
  /** echte Runde gerade fertig (schon im Archiv abgelegt) */
  runde(a: ArchivRunde): void;
  /** gespeicherte Runden nachtragen – ohne Meldungen */
  abgleich(liste: ArchivRunde[]): void;
  rennen(r: BuchRennen): void;
  /** Rennen vorbei oder Sitzung verlassen: wartende Meldungen zeigen */
  frei(): void;
  streckeWeg(strecke: string): void;
  /** Abo geändert oder Aufgabe geschafft: neu rechnen, ohne Meldung */
  neu(): void;
  zeigen(): void;
};

type Meldung = { bild: HTMLElement; klein: string; gross: string; text: string };
export type FortschrittOptionen = {
  zeitText: (s: number) => string; imRennen: () => boolean; melden: () => boolean; ton: () => void; oeffnen: () => void;
  hinweis: (text: string, art?: "ok" | "fehler") => void; istDemo: (r: ArchivRunde) => boolean;
  /** Streckenziele freigeschaltet? und der Kasten, wenn nicht */
  pole: () => boolean; poleKasten: (text: string) => HTMLElement;
  /** wann Aufgaben aus dem Übungsplan geschafft wurden */
  uebungen: () => number[];
  /** nach jeder Neuberechnung (Ziel-Leiste beim Fahren) */
  geaendert: () => void;
};
export function fortschrittEinrichten(o: FortschrittOptionen): Fortschritt {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;
  const lesen = (): unknown => { try { return JSON.parse(localStorage.getItem(SPEICHER) ?? "null"); } catch { return null; } };
  const roh = lesen();
  let erstesMal = roh == null;
  const buch: Buch = buchLesen(roh);
  let strecken: ReturnType<typeof streckenziele> = { staende: [], erreicht: [] };
  const rechnen = (): ErfolgStand[] => {
    strecken = streckenziele(buch);
    const frei = o.pole();
    return erfolge(buch, frei ? {
      ziele: strecken.erreicht.filter((e) => e.art !== "medaille").map((e) => e.d), gold: strecken.erreicht.filter((e) => e.art === "medaille" && e.stufe === GOLD).map((e) => e.d), uebung: o.uebungen(),
    } : undefined);
  };
  let stand = rechnen();
  let warteErfolge: ErfolgStand[] = [], warteZiele: Erreicht[] = [];
  let gewaehlt = "", gruppe: Gruppe | "ueberblick" = "ueberblick";
  const sichern = () => { festhalten(buch, stand); try { localStorage.setItem(SPEICHER, JSON.stringify(buchPacken(buch))); } catch { /* voll oder gesperrt: gilt bis zum Neustart */ } };
  const offen = () => document.querySelector('.seite[data-seite="fortschritt"]')?.classList.contains("aktiv") === true;
  const vonSchluessel = (k: string) => strecken.staende.find((s) => s.schluessel === k);

  // ---- Meldung: eine nach der anderen, Klick öffnet die Seite. Viele auf einmal werden zu einer zusammengefasst.
  let laeuft = false;
  const naechsteMeldungBauen = (): Meldung | null => {
    if (warteZiele.length) {
      const neu = warteZiele, letztes = [...neu].reverse().find((e) => e.art === "medaille") ?? neu[neu.length - 1]!, s = vonSchluessel(letztes.schluessel);
      warteZiele = [];
      if (s) {
        const zeit = [...neu].reverse().find((e) => e.art === "zeit" && e.schluessel === s.schluessel), naechstes = s.ziele.zeit.ziel;
        const arten = undListe([...new Set(neu.filter((e) => e.art !== "medaille").map((e) => ZIEL_NAME[e.art as ZielArt]))]);
        return {
          bild: medaille({ id: letztes.art === "medaille" ? "gold" : "ziele", stufe: Math.max(1, s.medaille), anteil: 1 }),
          klein: letztes.art === "medaille" ? `${MEDAILLEN[letztes.stufe]} geholt` : "Streckenziel geschafft",
          gross: s.strecke,
          text: zeit && s.anfang != null ? `Zeitziel ${kurzeZeit(zeitZiel(s.anfang, zeit.stufe), o.zeitText)} unterboten${naechstes != null ? ` – als Nächstes ${kurzeZeit(naechstes, o.zeitText)}` : ""}` : arten,
        };
      }
    }
    if (warteErfolge.length > 3) {
      const alle = warteErfolge;
      warteErfolge = [];
      return { bild: medaille({ ...alle[0]!, anteil: 1 }), klein: `${alle.length} neue Erfolge`, gross: `${alle[0]!.name} und mehr`, text: undListe(alle.slice(1, 4).map((e) => e.name)) + (alle.length > 4 ? ` und ${alle.length - 4} weitere` : "") };
    }
    const e = warteErfolge.shift();
    return e ? { bild: medaille({ ...e, anteil: 1 }), klein: e.stufe === 1 ? "Neuer Erfolg" : `Stufe ${e.stufe} geschafft`, gross: e.name, text: geschafft(e) } : null;
  };
  const naechsteMeldung = () => {
    if (laeuft || o.imRennen()) return;
    if (!o.melden()) { warteErfolge = []; warteZiele = []; } // unter „Anzeige“ ausgeschaltet: zählt weiter, meldet sich aber nicht
    const m = naechsteMeldungBauen();
    if (!m) return;
    laeuft = true;
    const b = el("button", "erfolg-meldung");
    b.type = "button";
    b.setAttribute("aria-live", "polite");
    const t = el("span", "em-text");
    t.append(el("small", "", m.klein), el("strong", "", m.gross), el("span", "", m.text));
    b.append(m.bild, t);
    document.body.append(b);
    o.ton();
    const weg = () => {
      if (!b.isConnected) return;
      b.classList.add("weg");
      window.setTimeout(() => { b.remove(); laeuft = false; naechsteMeldung(); }, 320);
    };
    b.title = "Klick: Fortschritt öffnen (ausschalten unter „Anzeige“)";
    b.addEventListener("click", () => { weg(); o.oeffnen(); });
    window.setTimeout(weg, 6500);
  };
  const neuRechnen = (melden: boolean) => {
    const zieleVorher = new Set(strecken.erreicht.map((e) => `${e.schluessel}|${e.art}|${e.stufe}`));
    const jetzt = rechnen();
    if (melden) {
      const neu = neueErfolge(stand, jetzt);
      warteErfolge = [...warteErfolge.filter((w) => !neu.some((n) => n.id === w.id)), ...neu];
      if (o.pole()) warteZiele.push(...strecken.erreicht.filter((e) => !zieleVorher.has(`${e.schluessel}|${e.art}|${e.stufe}`)));
    }
    stand = jetzt;
    sichern();
    o.geaendert();
    if (offen()) zeigen();
    if (melden) naechsteMeldung();
  };

  // ---- Eine Strecke: Medaille, vier Ziele und der Verlauf von Woche zu Woche
  const streckeZeigen = () => {
    const wahl = $<HTMLSelectElement>("fsPaar"), ziel = $("fsVerlauf"), satz = $("fsSatz"), ziele = $("fsZiele"), leiste = $("fsMedaillen");
    if (!wahl || !ziel || !satz || !ziele || !leiste) return;
    const alle = strecken.staende;
    if (!vonSchluessel(gewaehlt)) gewaehlt = (alle.find((p) => p.runden >= 5) ?? alle[0])?.schluessel ?? "";
    wahl.replaceChildren(...alle.slice(0, 200).map((p) => { const x = el("option", "", paarName(p)); x.value = p.schluessel; return x; }));
    wahl.value = gewaehlt;
    wahl.hidden = !alle.length;
    const s = vonSchluessel(gewaehlt), frei = o.pole();
    ziele.replaceChildren(...(s ? (frei ? zieleBauen(s) : [o.poleKasten(poleText(s))]) : [el("p", "fs-satz", "Fahr eine gültige Runde – dann entstehen hier deine eigenen Ziele für diese Strecke.")]));
    // kleine Medaillen aller Strecken: ein Klick wechselt dorthin
    const mit = frei ? alle.filter((p) => p.runden >= 5).slice(0, 24) : [];
    leiste.hidden = mit.length < 2;
    leiste.replaceChildren(...mit.map((p) => {
      const b = el("button", "sz-klein"), t = el("span");
      b.type = "button";
      b.setAttribute("aria-pressed", String(p.schluessel === gewaehlt));
      t.append(el("strong", "", p.strecke), el("small", "", `${p.auto}${p.naesse === "trocken" ? "" : ` · ${FAHRBAHN_NAME[p.naesse]}`} · ${p.medaille ? MEDAILLEN[p.medaille] : "noch keine Medaille"}`));
      b.append(medaille({ id: "gold", stufe: p.medaille, anteil: 0 }, false), t);
      b.addEventListener("click", () => { gewaehlt = p.schluessel; streckeZeigen(); });
      return b;
    }));
    const w = s ? wochenFortschritt(buch, s.strecke, s.auto, s.naesse) : [];
    satz.textContent = verlaufSatz(w);
    ziel.replaceChildren(...(w.length > 1 ? [verlaufBild(w, o.zeitText)] : []));
    const legende = $("fsLegende");
    if (legende) legende.hidden = w.length < 2;
  };
  const poleText = (s: StreckenStand) => {
    const z = s.ziele.zeit.ziel;
    return `${z != null ? `Dein nächstes Ziel hier wäre ${kurzeZeit(z, o.zeitText)} – dir fehlen ${zahl(Math.max(0, s.beste - z), 2)} s. ` : ""}Mit Pole bekommt jede Strecke eigene Ziele aus deinen Runden: Zeit, Konstanz, Sauberkeit und Erfahrung. Dafür gibt es Medaillen von Bronze bis Meister.`;
  };
  const zieleBauen = (s: StreckenStand): HTMLElement[] => {
    const links = el("div", "sz-medaille"), bis = bisMedaille(s), t = el("div");
    t.append(el("strong", "", s.medaille ? MEDAILLEN[s.medaille]! : "Noch keine Medaille"),
      el("p", "", bis ? (s.anfang == null ? "Fahr fünf gültige Runden, dann geht es los." : `Für ${bis.name} fehlt noch: ${undListe(bis.fehlt.map((a) => ZIEL_NAME[a]))}`) : "Mehr geht nicht – nur noch schneller."));
    const fertig = bis ? (4 - bis.fehlt.length) / 4 : 1;
    links.append(medaille({ id: "gold", stufe: s.medaille, anteil: fertig }), t);
    const liste = el("ul", "sz-ziele");
    for (const art of ["zeit", "konstanz", "sauber", "erfahrung"] as const) {
      const z = s.ziele[art], { was, stand: wieWeit } = zielSatz(s, art, o.zeitText), li = el("li", `${art === "zeit" ? "sz-zeit" : ""}${bis?.fehlt.includes(art) ? " fehlt" : ""}`.trim());
      const kopf = el("div", "sz-kopf"), balken = el("span", "sz-balken"), i = el("i");
      kopf.append(el("span", "sz-name", ZIEL_NAME[art]), el("span", "sz-stufe", z.stufe ? `Stufe ${z.stufe}` : "Stufe 0"));
      i.style.width = `${Math.round(z.anteil * 100)}%`;
      balken.append(i);
      li.append(kopf, el("strong", "", was), balken, el("small", "", wieWeit));
      liste.append(li);
    }
    return [links, liste];
  };

  // ---- Erfolge
  const kachel = (e: ErfolgStand) => {
    const li = el("li", e.stufe ? "" : "offen"), t = el("div", "er-text");
    t.append(el("strong", "", e.name), el("span", "", e.zielText),
      el("small", "", [e.stufe ? `Stufe ${e.stufe} von ${e.stufen}` : "Noch offen", e.wert == null ? "" : `bisher ${e.wertText}`].filter(Boolean).join(" · ")));
    li.append(medaille(e), t);
    if (e.datum) li.title = `Stufe ${e.stufe} geschafft am ${datumLang(e.datum)}: ${geschafft(e)}`;
    return li;
  };
  const liste = (titel: string, was: ErfolgStand[]): HTMLElement[] => {
    if (!was.length) return [];
    const ul = el("ul", "erfolge");
    ul.append(...was.map(kachel));
    return [...(titel ? [el("h3", "er-titel", titel)] : []), ul];
  };
  const erfolgeZeigen = () => {
    const ziel = $("fsErfolge"), wahl = $("fsGruppen"), kopf = $("fsRang");
    if (!ziel || !wahl || !kopf) return;
    const r = rang(stand), text = el("div"), balken = el("span", "sz-balken"), i = el("i");
    i.style.width = `${Math.round(r.anteil * 100)}%`;
    balken.append(i);
    text.append(el("strong", "", r.name), el("small", "", r.naechster ? `${zahl(r.stufen)} von ${zahl(r.alle)} Stufen · noch ${zahl(r.fehlen)} bis „${r.naechster}“` : `${zahl(r.stufen)} von ${zahl(r.alle)} Stufen`), balken);
    kopf.replaceChildren(medaille({ id: "siegserie", stufe: Math.min(7, r.nr), anteil: r.anteil }), text);
    wahl.replaceChildren(...([["ueberblick", "Überblick"], ...GRUPPEN] as Array<[Gruppe | "ueberblick", string]>).map(([id, name]) => {
      const b = el("button", "", name), da = stand.filter((e) => e.gruppe === id);
      b.type = "button";
      b.setAttribute("aria-pressed", String(id === gruppe));
      if (da.length) b.append(el("small", "", `${da.reduce((s, e) => s + e.stufe, 0)}/${da.reduce((s, e) => s + e.stufen, 0)}`));
      b.addEventListener("click", () => { gruppe = id; erfolgeZeigen(); });
      return b;
    }));
    if (gruppe === "ueberblick") {
      const zuletzt = stand.filter((e) => e.datum).sort((a, b) => b.datum! - a.datum!).slice(0, 6);
      ziel.replaceChildren(...liste("Als Nächstes", naechste(stand, 6)), ...liste("Zuletzt geschafft", zuletzt), ...(zuletzt.length ? [] : liste("Zum Anfangen", stand.filter((e) => ["runden", "sauber", "strecken", "rennen", "uhrwerk", "bestzeit"].includes(e.id)))));
      return;
    }
    const hier = stand.filter((e) => e.gruppe === gruppe);
    ziel.replaceChildren(...(gruppe === "training" && !o.pole() ? [o.poleKasten("Streckenziele und Übungsplan gehören zum Pole-Abo. Was du schon gefahren bist, zählt sofort mit.")] : []), ...liste("", hier));
  };
  function zeigen() {
    const gueltig = buch.runden.filter((r) => r.gueltig);
    const text = (id: string, t: string) => { const e = $(id); if (e) e.textContent = t; };
    text("fsKm", `${zahl(buch.alt.km + gueltig.reduce((s, r) => s + r.km, 0))} km`);
    text("fsRunden", zahl(buch.alt.runden + gueltig.length));
    text("fsStrecken", zahl(new Set(gueltig.map((r) => r.strecke)).size));
    const autos = new Set(gueltig.map((r) => r.auto)).size;
    text("fsStreckenInfo", autos === 1 ? "mit einem Auto" : `mit ${zahl(autos)} Autos`);
    const serie = wochenSerie(buch, Date.now());
    text("fsWochen", zahl(serie.jetzt));
    text("fsWochenInfo", serie.laengste > serie.jetzt ? `am längsten: ${zahl(serie.laengste)}` : serie.jetzt > 1 ? "deine längste Reihe" : "Wochen am Stück gefahren");
    streckeZeigen();
    erfolgeZeigen();
  }
  $<HTMLSelectElement>("fsPaar")?.addEventListener("change", (ev) => { gewaehlt = (ev.target as HTMLSelectElement).value; streckeZeigen(); });

  return {
    ziel(strecke, auto, naesse) {
      const s = o.pole() ? strecken.staende.find((x) => x.strecke === strecke && x.auto === auto && x.naesse === naesse) : undefined, z = s?.ziele.zeit.ziel;
      if (!s || z == null) return null;
      const arten: ZielArt[] = ["konstanz", "sauber", "erfahrung"];
      return { zeit: z, fehlt: Math.max(0, s.beste - z), medaille: s.medaille ? MEDAILLEN[s.medaille]! : "", saetze: arten.filter((a) => s.ziele[a].ziel != null).map((a) => { const t = zielSatz(s, a, o.zeitText); return `${t.was} (${t.stand})`; }) };
    },
    runde(a) { if (rundenEintragen(buch, ausArchiv([a], o.istDemo))) neuRechnen(true); },
    abgleich(liste) {
      const n = rundenEintragen(buch, ausArchiv(liste, o.istDemo));
      if (n) neuRechnen(false);
      if (erstesMal && n) {
        const stufen = stand.reduce((s, e) => s + e.stufe, 0);
        if (stufen) o.hinweis(`Mit deinen gespeicherten Runden hast du schon ${stufen === 1 ? "eine Stufe" : `${stufen} Stufen`} geschafft – unter „Fortschritt“.`, "ok");
      }
      if (n) erstesMal = false;
    },
    rennen(r) { rennenEintragen(buch, r); neuRechnen(true); },
    frei: naechsteMeldung,
    streckeWeg(strecke) { streckeAusBuch(buch, strecke); neuRechnen(false); },
    neu() { neuRechnen(false); },
    zeigen,
  };
}
