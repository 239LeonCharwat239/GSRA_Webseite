// Seite „Fortschritt“ (Wunsch 23.12.): Kilometer und Runden, Verlauf von Woche zu Woche und Erfolge – für alle kostenlos.
// Gerechnet wird in fahrtenbuch.ts und erfolge.ts, hier nur Anzeige, Speicher und die kleine Meldung beim Schaffen.
// Im Rennen stört nichts: Neue Erfolge warten bis zur Zielflagge bzw. bis die Sitzung vorbei ist.

import { ausArchiv, buchLesen, buchPacken, paare, rennenEintragen, rundenEintragen, streckeAusBuch, wochenAbstand, wochenFortschritt, wochenSerie, type Buch, type BuchRennen, type Woche } from "./fahrtenbuch.ts";
import { erfolge, geschafft, naechste, neueErfolge, type ErfolgId, type ErfolgStand } from "./erfolge.ts";
import type { ArchivRunde } from "./rundenarchiv.ts";

const SPEICHER = "gsra_fahrtenbuch";
const SVG = "http://www.w3.org/2000/svg";
const BILD: Record<ErfolgId, string> = {
  runden: "M20 12a8 8 0 1 1-2.4-5.7M20 3.5v4.3h-4.3",
  kilometer: "M7.5 20 10 4M16.5 20 14 4M12 5v2.5M12 10.5V13M12 16v3",
  bestzeit: "M12 21a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15zM12 10v3.6l2.2 1.4M10 3h4",
  sauber: "M5 12.8l4.4 4.4L19 7.6",
  uhrwerk: "M3 12h3.6l2-5 3.2 10.5L14.4 9l1.6 3h5",
  wochen: "M5 6h14v14H5zM5 10.5h14M9 3.8V7M15 3.8V7",
  strecken: "M12 21s6.5-5.8 6.5-11a6.5 6.5 0 1 0-13 0C5.5 15.2 12 21 12 21zM12 12.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z",
  autos: "M4 16.5V13l2-5h12l2 5v3.5zM4 13h16M7.5 19v-2.5M16.5 19v-2.5",
  regen: "M12 3.8s6 6.4 6 10.6a6 6 0 0 1-12 0c0-4.2 6-10.6 6-10.6z",
  rennen: "M6 21V4h12.5l-2.7 4.5 2.7 4.5H6",
  aufholer: "M6 12.5l6-6 6 6M6 19l6-6 6 6",
  podium: "M3.5 20v-6H9v6M9 20V9h6v11M15 20v-8.500h5.500V20M2.500 20h19",
  sieg: "M8 4h8v6a4 4 0 0 1-8 0zM8 6H5a3.200 3.200 0 0 0 3.200 4M16 6h3a3.200 3.200 0 0 1-3.200 4M12 14v4M8.500 20h7",
};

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

export type Fortschritt = {
  /** echte Runde gerade fertig (schon im Archiv abgelegt) */
  runde(a: ArchivRunde): void;
  /** gespeicherte Runden nachtragen – ohne Meldungen */
  abgleich(liste: ArchivRunde[]): void;
  rennen(r: BuchRennen): void;
  /** Rennen vorbei oder Sitzung verlassen: wartende Meldungen zeigen */
  frei(): void;
  streckeWeg(strecke: string): void;
  zeigen(): void;
};

export function fortschrittEinrichten(o: { zeitText: (s: number) => string; imRennen: () => boolean; melden: () => boolean; ton: () => void; oeffnen: () => void; hinweis: (text: string, art?: "ok" | "fehler") => void; istDemo: (r: ArchivRunde) => boolean }): Fortschritt {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;
  const lesen = (): unknown => { try { return JSON.parse(localStorage.getItem(SPEICHER) ?? "null"); } catch { return null; } };
  const roh = lesen();
  let erstesMal = roh == null;
  const buch: Buch = buchLesen(roh);
  let stand = erfolge(buch);
  let wartend: ErfolgStand[] = [];
  let gewaehlt = "";
  const sichern = () => { try { localStorage.setItem(SPEICHER, JSON.stringify(buchPacken(buch))); } catch { /* voll oder gesperrt: gilt bis zum Neustart */ } };
  const offen = () => document.querySelector('.seite[data-seite="fortschritt"]')?.classList.contains("aktiv") === true;

  // ---- Meldung: eine nach der anderen, Klick öffnet die Seite
  let laeuft = false;
  const naechsteMeldung = () => {
    if (laeuft || o.imRennen()) return;
    if (!o.melden()) wartend = []; // unter „Anzeige“ ausgeschaltet: zählt weiter, meldet sich aber nicht
    const e = wartend.shift();
    if (!e) return;
    laeuft = true;
    const b = el("button", "erfolg-meldung");
    b.type = "button";
    b.setAttribute("aria-live", "polite");
    const t = el("span", "em-text");
    t.append(el("small", "", e.stufe === 1 ? "Neuer Erfolg" : `Stufe ${e.stufe} geschafft`), el("strong", "", e.name), el("span", "", geschafft(e)));
    b.append(medaille({ ...e, anteil: 1 }), t);
    document.body.append(b);
    o.ton();
    const weg = () => {
      if (!b.isConnected) return;
      b.classList.add("weg");
      window.setTimeout(() => { b.remove(); laeuft = false; naechsteMeldung(); }, 320);
    };
    b.title = "Klick: alle Erfolge ansehen (ausschalten unter „Anzeige“)";
    b.addEventListener("click", () => { weg(); o.oeffnen(); });
    window.setTimeout(weg, 6500);
  };
  const neuRechnen = (melden: boolean) => {
    const jetzt = erfolge(buch);
    if (melden) {
      const neu = neueErfolge(stand, jetzt);
      wartend = [...wartend.filter((w) => !neu.some((n) => n.id === w.id)), ...neu];
    }
    stand = jetzt;
    sichern();
    if (offen()) zeigen();
    if (melden) naechsteMeldung();
  };

  const verlaufZeigen = () => {
    const wahl = $<HTMLSelectElement>("fsPaar"), ziel = $("fsVerlauf"), satz = $("fsSatz");
    if (!wahl || !ziel || !satz) return;
    const alle = paare(buch);
    const schluessel = (p: { strecke: string; auto: string }) => JSON.stringify([p.strecke, p.auto]);
    if (!alle.some((p) => schluessel(p) === gewaehlt)) gewaehlt = alle.length ? schluessel(alle.find((p) => p.wochen > 1) ?? alle[0]!) : "";
    wahl.replaceChildren(...alle.slice(0, 200).map((p) => { const x = el("option", "", `${p.strecke} – ${p.auto}`); x.value = schluessel(p); return x; }));
    wahl.value = gewaehlt;
    wahl.hidden = !alle.length;
    const p = alle.find((x) => schluessel(x) === gewaehlt);
    const w = p ? wochenFortschritt(buch, p.strecke, p.auto) : [];
    satz.textContent = verlaufSatz(w);
    ziel.replaceChildren(...(w.length > 1 ? [verlaufBild(w, o.zeitText)] : []));
    const legende = $("fsLegende");
    if (legende) legende.hidden = w.length < 2;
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
    verlaufZeigen();
    const summe = stand.reduce((s, e) => s + e.stufe, 0), alle = stand.reduce((s, e) => s + e.stufen, 0);
    text("fsZahl", `${summe} von ${alle} Stufen`);
    const bald = naechste(stand);
    const alsNaechstes = $("fsNaechste");
    if (alsNaechstes) {
      alsNaechstes.hidden = !bald.length;
      alsNaechstes.replaceChildren(el("span", "fs-klein", "Als Nächstes"), ...bald.map((e) => el("span", "fs-bald", `${e.zielText} (${e.wertText}${e.id === "uhrwerk" ? "" : ` von ${e.zielWert}`})`)));
    }
    $("fsErfolge")?.replaceChildren(...stand.map((e) => {
      const li = el("li", e.stufe ? "" : "offen");
      const t = el("div", "er-text");
      t.append(el("strong", "", e.name), el("span", "", e.zielText),
        el("small", "", [e.stufe ? `Stufe ${e.stufe} von ${e.stufen}` : "Noch offen", e.wert == null ? "" : `bisher ${e.wertText}`].filter(Boolean).join(" · ")));
      li.append(medaille(e), t);
      if (e.datum) li.title = `Stufe ${e.stufe} geschafft am ${datumLang(e.datum)}`;
      return li;
    }));
  }
  $<HTMLSelectElement>("fsPaar")?.addEventListener("change", (ev) => { gewaehlt = (ev.target as HTMLSelectElement).value; verlaufZeigen(); });

  return {
    runde(a) { if (rundenEintragen(buch, ausArchiv([a], o.istDemo))) neuRechnen(true); },
    abgleich(liste) {
      const n = rundenEintragen(buch, ausArchiv(liste, o.istDemo));
      if (n) neuRechnen(false);
      if (erstesMal && n) {
        const stufen = stand.reduce((s, e) => s + e.stufe, 0);
        if (stufen) o.hinweis(`Neu: Erfolge. Mit deinen gespeicherten Runden hast du schon ${stufen === 1 ? "eine Stufe" : `${stufen} Stufen`} geschafft – unter „Fortschritt“.`, "ok");
      }
      if (n) erstesMal = false;
    },
    rennen(r) { rennenEintragen(buch, r); neuRechnen(true); },
    frei: naechsteMeldung,
    streckeWeg(strecke) { streckeAusBuch(buch, strecke); neuRechnen(false); },
    zeigen,
  };
}
