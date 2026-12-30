// Karte „Reifen über den Stint“ (Wunsch 24.12.) auf der Seite „Sprit & Stint“: sammelt die Runden je Reifensatz (reifen-messung.ts
// sieht bei den Stopps zu), hebt echte Stints auf – nur auf diesem PC – und zeichnet Kurventempo, Rundenzeit und die vier Reifen.
// Gerechnet wird in reifen-stint.ts. Bilder als SVG in der Breite der Karte: So gelten Hell/Dunkel, Farbwelt und „Farben sehen“ von
// selbst, und die Schrift bleibt auch auf schmalen Bildschirmen lesbar. Alle Texte per textContent.
import { zahl, type Kurve } from "./analyse.ts";
import { druckText, einheitenKennung, mengeText, tempText, tempWert } from "./einheiten.ts";
import type { LenkModell } from "./fahrverhalten.ts";
import { ohneAlteReifen, RAD_NAMEN, reifenLaufend, ReifenSammler, ReifenWaechter, reifenZeile, type ReifenMessung, type RundenReifen } from "./reifen-messung.ts";
import {
  eineTemperatur, gleicherStint, grad, istNass, lohnt, MIN_STINT, profilSatz, reifenDesStints, stintAufnehmen, stintAuswerten, stintBauen, stintKopf, stintSaetze, stintsLesen, stintsPacken, stintsTeilen, stintVergleich, temperaturRat, zaehlt,
  type Abschnitt, type ReifenBild, type Stint, type StintBild, type StintPunkt, type Trend,
} from "./reifen-stint.ts";
import type { Runde } from "./runden.ts";
import { istIracing, simDerStrecke } from "./simulationen.ts";
import type { Probe, Zustand } from "./typen.ts";

const SVG = "http://www.w3.org/2000/svg", SPEICHER = "gsra_stints";
const neu = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text?: string) => {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
};
const form = (tag: string, werte: Record<string, string | number>, text?: string) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, w] of Object.entries(werte)) e.setAttribute(k, String(w));
  if (text != null) e.textContent = text;
  return e;
};
const r1 = (x: number) => Math.round(x * 10) / 10;
const rundenWort = (n: number) => `${n} ${n === 1 ? "Runde" : "Runden"}`;

// ---------------------------------------------------------------- Diagramm: Werte über die Runden
type Reihe = { wer: "du" | "ref"; punkte: Array<{ x: number; y: number; hohl: boolean }>; linie: { von: [number, number]; bis: [number, number]; klar: boolean } | null };
type Verlauf = { text: string; hoehe: number; reihen: Reihe[]; yText: (y: number) => string; stufen: readonly number[]; spanne: number; grund?: number; marke?: number | null; mitX: boolean };
const LINKS = 56, RECHTS = 12;

function verlaufBild(breite: number, xEnde: number, v: Verlauf): { svg: SVGSVGElement; zeiger: SVGElement } {
  const s = document.createElementNS(SVG, "svg"), H = v.hoehe, oben = 10, unten = H - (v.mitX ? 34 : 8);
  for (const [k, w] of Object.entries({ viewBox: `0 0 ${breite} ${H}`, width: breite, height: H, class: "rs-bild", role: "img", "aria-label": v.text })) s.setAttribute(k, String(w));
  const werte = [...v.reihen.flatMap((r) => [...r.punkte.map((p) => p.y), ...(r.linie ? [r.linie.von[1], r.linie.bis[1]] : [])]), ...(v.grund != null ? [v.grund] : [])];
  let lo = Math.min(...werte), hi = Math.max(...werte);
  const fehlt = Math.max(0, v.spanne - (hi - lo)) / 2, luft = Math.max(hi - lo, v.spanne) * 0.08;
  lo -= fehlt + luft;
  hi += fehlt + luft;
  const x = (r: number) => LINKS + ((r - 0.5) / xEnde) * (breite - LINKS - RECHTS), y = (w: number) => unten - ((w - lo) / (hi - lo)) * (unten - oben);
  const stufe = v.stufen.find((t) => (hi - lo) / t <= 4.5) ?? v.stufen[v.stufen.length - 1];
  for (let w = Math.ceil(lo / stufe) * stufe; w <= hi + 1e-9; w += stufe) {
    s.append(form("path", { d: `M${LINKS} ${r1(y(w))}H${breite - RECHTS}`, class: v.grund != null && Math.abs(w - v.grund) < 1e-6 ? "rs-grund" : "rs-gitter" }),
      form("text", { x: LINKS - 8, y: r1(y(w) + 4), class: "rs-zahl", "text-anchor": "end" }, v.yText(w)));
  }
  if (v.mitX) {
    const schritt = [1, 2, 5, 10, 20, 50, 100].find((t) => xEnde / t <= (breite - LINKS) / 42) ?? 200;
    for (let r = schritt === 1 ? 1 : schritt; r <= xEnde; r += schritt) s.append(form("text", { x: r1(x(r)), y: unten + 15, class: "rs-zahl", "text-anchor": "middle" }, String(r)));
    if (schritt > 1) s.append(form("text", { x: r1(x(1)), y: unten + 15, class: "rs-zahl", "text-anchor": "middle" }, "1"));
    s.append(form("text", { x: r1((LINKS + breite - RECHTS) / 2), y: H - 3, class: "rs-zahl", "text-anchor": "middle" }, "Runde auf diesen Reifen"));
  }
  if (v.marke != null) {
    const m = x(v.marke - 0.5), rechtsVon = m < breite - 150;
    s.append(form("path", { d: `M${r1(m)} ${oben}V${unten}`, class: "rs-marke" }), form("text", { x: r1(m + (rechtsVon ? 6 : -6)), y: oben + 9, class: "rs-zahl", "text-anchor": rechtsVon ? "start" : "end" }, "ab hier langsamer"));
  }
  const klein = (breite - LINKS) / xEnde < 11 ? 3 : 4;
  for (const r of v.reihen) if (r.linie) s.append(form("path", { d: `M${r1(x(r.linie.von[0]))} ${r1(y(r.linie.von[1]))}L${r1(x(r.linie.bis[0]))} ${r1(y(r.linie.bis[1]))}`, class: `rs-linie ${r.wer}${r.linie.klar ? "" : " unklar"}` }));
  for (const r of v.reihen) for (const p of r.punkte) s.append(form("circle", { cx: r1(x(p.x)), cy: r1(y(p.y)), r: klein, class: `rs-punkt ${r.wer}${p.hohl ? " hohl" : ""}` }));
  const zeiger = form("path", { d: `M0 ${oben}V${unten}`, class: "rs-zeiger", visibility: "hidden" });
  s.append(zeiger);
  return { svg: s, zeiger };
}

type Seite = { stint: Stint; bild: StintBild; wer: "du" | "ref"; name: string };
const linieAus = (t: Trend | null, l: readonly StintPunkt[], weg: boolean): Reihe["linie"] => (t && !weg && l.length ? { von: [l[0].x, t.anfang], bis: [l[l.length - 1].x, t.ende], klar: t.deutlich } : null);

/** Kurventempo und Rundenzeit untereinander, mit gemeinsamem Zeiger */
function verlaeufe(breite: number, seiten: readonly Seite[], zeitText: (s: number) => string): HTMLElement {
  const box = neu("div", "rs-verlauf"), du = seiten.find((s) => s.wer === "du")!, xEnde = Math.max(MIN_STINT, ...seiten.map((s) => s.bild.punkte.length));
  const reihen = (wert: (p: StintPunkt) => number | null, trend: ((b: StintBild) => Trend | null) | null): Reihe[] => [...seiten].sort((a) => (a.wer === "ref" ? -1 : 1)).map((s) => {
    const l = s.bild.punkte.filter((p) => zaehlt(p.r) && wert(p) != null);
    return { wer: s.wer, punkte: l.map((p) => ({ x: p.x, y: wert(p)!, hohl: p.r.art === "fehler" })), linie: trend ? linieAus(trend(s.bild), l.slice(1), s.bild.naesse != null) : null };
  });
  const tempo = verlaufBild(breite, xEnde, { text: "Kurventempo je Runde, 100 Prozent = Anfang des Stints", hoehe: 178, reihen: reihen((p) => p.tempo, (b) => b.tempo), yText: (y) => `${zahl(y, Number.isInteger(Math.round(y * 1e6) / 1e6) ? 0 : 1)} %`,
    stufen: [0.5, 1, 2, 5, 10], spanne: 2, grund: 100, marke: du.bild.naesse ? null : du.bild.ab, mitX: false });
  const zeit = verlaufBild(breite, xEnde, { text: "Rundenzeit je Runde", hoehe: 134, reihen: reihen((p) => p.r.zeit, null), yText: (y) => zeitText(y).slice(0, -2), stufen: [0.2, 0.5, 1, 2, 5, 10, 20], spanne: 0.8, mitX: true });
  const kopf = (titel: string, klein: string) => { const h = neu("h4", "", titel); h.append(" ", neu("small", "", klein)); return h; };
  const stelle = neu("p", "haft-stelle", "Zeig auf ein Bild: die Werte dieser Runde");
  if (seiten.length > 1) {
    const legende = neu("p", "haft-legende");
    for (const s of [...seiten].sort((a) => (a.wer === "ref" ? -1 : 1))) legende.append(neu("span", `punkt ${s.wer === "du" ? "gelb" : "blau"}`), `${s.name} `);
    box.append(legende);
  }
  box.append(kopf("Tempo in den Kurven", "100 % = am Anfang des Stints"), tempo.svg, kopf("Rundenzeit", ""), zeit.svg, stelle);
  // Zeiger: nächste Runde in beiden Bildern, Werte als Text darunter
  const ruhe = stelle.textContent, innen = breite - LINKS - RECHTS;
  const worte = (s: Seite, r: number): string => {
    const p = s.bild.punkte[r - 1];
    if (!p) return "";
    const zusatz = p.r.art === "fehler" ? " (neben der Strecke)" : p.r.art === "langsam" ? " (langsam, zählt nicht)" : p.r.art === "weg" ? " (Box, zählt nicht)" : "";
    return [zeitText(p.r.zeit), ...(p.tempo != null ? [`${zahl(p.tempo, 1)} % Kurventempo`] : [])].join(", ") + zusatz;
  };
  for (const b of [tempo, zeit]) {
    b.svg.addEventListener("pointermove", (e) => {
      const k = b.svg.getBoundingClientRect(), px = ((e.clientX - k.left) / k.width) * breite, r = Math.max(1, Math.min(xEnde, Math.round(((px - LINKS) / innen) * xEnde + 0.5)));
      const teile = seiten.map((s) => [s, worte(s, r)] as const).filter(([, t]) => t);
      for (const z of [tempo.zeiger, zeit.zeiger]) {
        z.setAttribute("visibility", teile.length ? "visible" : "hidden");
        z.setAttribute("transform", `translate(${r1(LINKS + ((r - 0.5) / xEnde) * innen)} 0)`);
      }
      stelle.textContent = teile.length ? `Runde ${r}: ${teile.map(([s, t]) => (seiten.length > 1 ? `${s.name}: ${t}` : t)).join(" – ")}` : ruhe;
    });
    b.svg.addEventListener("pointerleave", () => {
      for (const z of [tempo.zeiger, zeit.zeiger]) z.setAttribute("visibility", "hidden");
      stelle.textContent = ruhe;
    });
  }
  return box;
}

// ---------------------------------------------------------------- Die vier Reifen
function reifenKacheln(b: ReifenBild): HTMLElement {
  const box = neu("div", "rs-reifen"), kopf = neu("h4", "", "Die vier Reifen"), vier = neu("div", "rs-raeder");
  const wann = b.profil === "box" && b.temperatur === "box" ? ["Stand vom letzten Halt"] : [b.profil ? `Profil ${b.profil === "box" ? "vom letzten Halt" : "nach der letzten Runde"}` : "", b.temperatur ? `Temperatur ${b.temperatur === "box" ? "vom letzten Halt" : "in den letzten Runden"}` : ""].filter(Boolean);
  kopf.append(" ", neu("small", "", wann.join(", ")));
  const alle = b.raeder.flatMap((r) => r.zonen ?? []), lo = Math.min(...alle), hi = Math.max(...alle, lo + 12);
  b.raeder.forEach((r, i) => {
    const k = neu("div", "rs-rad"), titel = neu("div", "rs-rad-kopf");
    titel.append(neu("span", "", RAD_NAMEN[i]));
    if (r.rest != null) {
      titel.append(neu("strong", "", `${Math.round(r.rest * 100)} %`));
      const balken = neu("span", "rs-profil"), fuell = neu("i");
      fuell.style.width = `${Math.round(r.rest * 1000) / 10}%`;
      balken.append(fuell);
      k.append(titel, balken);
    } else k.append(titel);
    if (r.zonen) {
      const zonen = neu("div", "rs-zonen");
      const eins = eineTemperatur(r);
      if (eins) zonen.classList.add("eins");
      r.zonen.slice(0, eins ? 1 : 3).forEach((t, z) => {
        const feld = neu("span");
        feld.style.setProperty("--warm", String(Math.round((0.05 + 0.42 * ((t - lo) / (hi - lo))) * 100) / 100));
        feld.append(neu("b", "", `${Math.round(tempWert(t))}°`), neu("small", "", eins ? "Kern" : z === 1 ? "Mitte" : (z === 0) === (i % 2 === 0) ? "außen" : "innen"));
        zonen.append(feld);
      });
      k.append(zonen);
    }
    const zeilen = [r.jeRunde != null && r.jeRunde >= 1e-4 ? `${zahl(r.jeRunde * 100, r.jeRunde < 0.001 ? 2 : 1)} % je Runde` : "", r.druck != null ? `${druckText(r.druck)} ${b.druck === "warm" ? "warm" : "kalt"}` : "", r.waermer != null && r.waermer >= 3 ? `${grad(r.waermer)} wärmer` : ""].filter(Boolean);
    if (zeilen.length) {
      const fuss = neu("div", "rs-rad-fuss");
      for (const t of zeilen) fuss.append(neu("span", "", t));
      k.append(fuss);
    }
    vier.append(k);
  });
  box.append(kopf, vier);
  return box;
}

/** Alle Runden als Tabelle – die Zahlen hinter den Bildern */
function rundenTabelle(s: Stint, b: StintBild, zeitText: (s: number) => string): HTMLElement {
  const spalten: Array<[string, (p: StintPunkt) => string]> = [
    ["Runde", (p) => String(p.x)], ["Zeit", (p) => zeitText(p.r.zeit)], ["Kurventempo", (p) => (p.tempo != null ? `${zahl(p.tempo, 1)} %` : "–")],
    ["Lenkung", (p) => (p.r.lenkung != null ? `${zahl(p.r.lenkung, 0)} %` : "–")], ["Heck", (p) => (p.r.heck != null ? `${p.r.heck > 0 ? "+" : ""}${zahl(p.r.heck, 1)}°` : "–")],
    ["Tank", (p) => (p.r.sprit != null ? mengeText(p.r.sprit) : "–")], ["Strecke", (p) => (p.r.temp != null ? tempText(p.r.temp) : "–")],
    ["", (p) => (p.r.art === "fehler" ? "neben der Strecke" : p.r.art === "langsam" ? "langsam, zählt nicht" : p.r.art === "weg" ? "Box, zählt nicht" : "")],
  ];
  const da = spalten.filter(([, f]) => b.punkte.some((p) => !["–", ""].includes(f(p))));
  const t = neu("table"), kopf = neu("tr"), koerper = neu("tbody"), oben = neu("thead");
  for (const [name] of da) kopf.append(neu("th", "", name));
  oben.append(kopf);
  for (const p of b.punkte) {
    const z = neu("tr", zaehlt(p.r) ? "" : "blass");
    z.title = `Runde ${p.r.nr} der Sitzung`;
    for (const [, f] of da) z.append(neu("td", "", f(p)));
    koerper.append(z);
  }
  t.append(oben, koerper);
  const rolle = neu("div", "rs-rolle");
  rolle.append(t);
  if (da.some(([n]) => n === "Lenkung" || n === "Heck")) rolle.append(neu("p", "t-begriff", "Lenkung: so viel lenkst du für dieselben Kurven ein, 100 % = am Anfang. Heck: so viel weiter läuft es nach außen."));
  if (s.quelle === "datei") rolle.append(neu("p", "t-begriff", "Aus einer Telemetrie-Datei von iRacing."));
  return rolle;
}

// ---------------------------------------------------------------- Karte
export type StintOptionen = {
  /** Runden der laufenden Sitzung (auch Demo und Wiedergabe) */
  runden: () => readonly Runde[];
  angaben: () => { strecke: string | null; auto: string | null; sitzung: string | null; laengeM: number | null };
  kurven: () => readonly Kurve[];
  modell: (r: Runde) => LenkModell | null;
  /** echte Fahrt (keine Demo, keine Wiedergabe)? Nur die wird aufgehoben */
  echt: () => boolean;
  pole: () => boolean; poleKasten: (text: string) => HTMLElement;
  zeitText: (s: number) => string;
  nachschlagen: (id: string, text: string) => HTMLElement;
};
export type StintKarte = {
  fahren(p: Probe): void;
  /** Zustand des Autos ansehen; zurück kommt er ohne die Werte abgenommener Reifen */
  werte(z: Zustand | undefined): Zustand | undefined;
  runde(r: Runde): void;
  zuruecksetzen(): void;
  zeigen(): void;
  ausDatei(l: readonly Stint[]): void;
  /** der laufende Stint – für den Renningenieur */
  jetzt(): Stint | null;
  /** Reifenbild des neuesten Stints, in dem eine dieser Runden liegt (Uhrzeiten am Rundenende, ms); null = nicht gemessen */
  reifenZu(strecke: string, auto: string, zeiten: readonly number[]): ReifenBild | null;
};

export function stintEinrichten(o: StintOptionen): StintKarte {
  const inhalt = document.getElementById("rsInhalt"), was = document.getElementById("rsWas");
  const waechter = new ReifenWaechter(), satzVon = new WeakMap<Runde, number>(), laufend = new WeakMap<Runde, RundenReifen>();
  let sammler: ReifenSammler | null = null;
  const beginn = new Map<number, { d: number; sitzung: string | null }>(), fest = new Map<number, { ab: Abschnitt[]; m: LenkModell | null }>();
  let buch: Stint[] = [], gemessen: ReifenMessung | null = null, memo: { schluessel: string; liste: Stint[] } = { schluessel: "", liste: [] };
  let gewaehlt = "", daneben = "", tabelleOffen = false, breite = 0, gezeigt: unknown[] = [];
  try { buch = stintsLesen(JSON.parse(localStorage.getItem(SPEICHER) ?? "null")); } catch { /* gesperrt oder kaputt: leer beginnen */ }
  const sichern = () => { try { localStorage.setItem(SPEICHER, JSON.stringify(stintsPacken(buch))); } catch { /* voll oder gesperrt: gilt bis zum Neustart */ } };
  const offen = () => document.querySelector('.seite[data-seite="sprit"]')?.classList.contains("aktiv") === true;
  const kennung = (s: Stint) => `${s.d}|${s.strecke}`;

  /** Stints dieser Sitzung, der laufende zuletzt */
  function hier(): Stint[] {
    const alle = o.runden(), letzte = alle.at(-1);
    if (!letzte) return [];
    const schluessel = [alle.length, letzte.nr, letzte.zeit, alle.reduce((n, r) => n + Number(r.gueltig), 0), waechter.satz, gemessen?.stand.rest.join()].join("|");
    if (memo.schluessel === schluessel) return memo.liste;
    const a = o.angaben();
    const liste = stintsTeilen(alle, (r) => satzVon.get(r) ?? null).flatMap((g, i): Stint[] => {
      const satz = satzVon.get(g[0]) ?? -1 - i, f = fest.get(satz), start = beginn.get(satz), m = f ? f.m : o.modell(g[g.length - 1]);
      const s = stintBauen(g, { d: start?.d ?? i, strecke: a.strecke ?? "Strecke", auto: a.auto ?? "Auto", sitzung: start ? start.sitzung : a.sitzung, quelle: "live", laengeM: a.laengeM,
        kurven: f ? [] : o.kurven(), modell: m, messung: waechter.messung(satz), abschnitte: f?.ab, reifen: (r) => laufend.get(r) });
      if (s && !f && lohnt(s)) fest.set(satz, { ab: s.abschnitte, m });
      return s ? [s] : [];
    });
    memo = { schluessel, liste };
    return liste;
  }
  /** echten Stint aufheben: nach jeder Runde und sobald iRacing in der Box das Profil misst */
  function aufheben() {
    const s = o.echt() ? hier().at(-1) : null, a = o.angaben();
    if (!s || !a.strecke || !a.auto || !lohnt(s)) return;
    buch = stintAufnehmen(buch, s);
    sichern();
  }

  const datum = (s: Stint) => new Date(s.d).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const zusatz = (s: Stint) => `${rundenWort(s.runden.filter(zaehlt).length)}${s.regenreifen ? ", Regenreifen" : ""}`;
  function eintraege(): Array<{ id: string; s: Stint; name: string; lang: string; vorbei: boolean }> {
    const h = hier(), laeuft = h.length > 0 && satzVon.get(o.runden().at(-1)!) === waechter.satz;
    const name = (i: number) => (i === h.length - 1 ? (laeuft ? "Dieser Stint" : "Letzter Stint") : i === h.length - 2 ? "Stint davor" : `Stint ${i + 1}`);
    const sitzung = h.map((s, i) => ({ id: kennung(s), s, name: name(i), vorbei: !laeuft || i < h.length - 1 })).filter((e, i) => i === h.length - 1 || lohnt(e.s)).reverse();
    const frueher = [...buch].reverse().filter((s) => !h.some((x) => gleicherStint(x, s))), a = h[0] ?? frueher[0], gemischt = frueher.some((s) => s.strecke !== a.strecke || s.auto !== a.auto);
    return [...sitzung.map((e) => ({ ...e, lang: `${e.name} (${zusatz(e.s)})` })),
      ...frueher.map((s) => ({ id: kennung(s), s, name: datum(s), vorbei: true, lang: `${datum(s)}${gemischt ? `, ${s.strecke}, ${s.auto}` : ""} (${zusatz(s)})` }))];
  }

  function wahlFeld(titel: string, liste: Array<[string, string]>, wert: string, waehlen: (id: string) => void): HTMLElement {
    const l = neu("label", "feld-klein", `${titel} `), w = neu("select");
    for (const [id, name] of liste) { const e = neu("option", "", name); e.value = id; e.selected = id === wert; w.append(e); }
    w.addEventListener("change", () => { waehlen(w.value); zeigen(); });
    l.append(w);
    return l;
  }

  function zeigen() {
    if (!inhalt || !offen()) return;
    const b = Math.floor(inhalt.clientWidth);
    if (b < 100) return;
    const alle = eintraege(), wahl = alle.find((e) => e.id === gewaehlt) ?? alle[0], frei = o.pole();
    const neben = wahl ? alle.filter((e) => e !== wahl && e.s.strecke === wahl.s.strecke && e.s.auto === wahl.s.auto && lohnt(e.s)) : [], anderer = neben.find((e) => e.id === daneben);
    // nichts Neues? Dann bleibt alles stehen (aufgeklappte Tabelle, Zeiger)
    const stand = [wahl?.s, anderer?.s, frei, einheitenKennung(), b, alle.map((e) => e.lang).join("\n")];
    if (stand.length === gezeigt.length && stand.every((x, i) => x === gezeigt[i])) return;
    gezeigt = stand;
    breite = b;
    if (was) was.textContent = wahl ? [wahl.name, wahl.s.strecke, wahl.s.auto].join(" · ") : "Was machen die Reifen von Runde zu Runde?";
    const bild = wahl ? stintAuswerten(wahl.s) : null;
    if (!frei) {
      const klar = bild?.tempo?.deutlich && bild.tempo.gesamt <= -0.4 && !bild.naesse;
      inhalt.replaceChildren(o.poleKasten(klar ? `Nach ${rundenWort(bild!.punkte.length)} bist du in den Kurven langsamer als am Anfang. Pole zeigt dir, ab welcher Runde, was es dich kostet und welche Reifen zuerst nachgeben.`
        : "Halten deine Reifen bis zum Ende? Pole zeigt dir Runde für Runde, ob du in den Kurven Tempo verlierst, was es dich kostet und welche Reifen zuerst nachgeben – mit Profil, Temperatur und Druck."));
      return;
    }
    const teile: HTMLElement[] = [];
    if (!wahl || !bild) {
      inhalt.replaceChildren(neu("p", "leer", `Fahr ${rundenWort(MIN_STINT)} am Stück, dann sehe ich, wie sich deine Reifen entwickeln.${istIracing() ? " Fährst du mit Telemetrie-Aufzeichnung (im Auto Alt + L), kommen nach der Fahrt auch Temperatur und Druck dazu." : ""}`));
      return;
    }
    teile.push(neu("p", "rs-satz", stintKopf(bild, wahl.vorbei)));
    if (alle.length > 1) {
      const leiste = neu("div", "funk-leiste rs-wahl");
      leiste.append(wahlFeld("Stint", alle.map((e) => [e.id, e.lang]), wahl.id, (id) => { gewaehlt = id === alle[0].id ? "" : id; }));
      if (neben.length) leiste.append(wahlFeld("Vergleichen mit", [["", "nichts"], ...neben.map((e): [string, string] => [e.id, `${e.name} (${zusatz(e.s)})`])], anderer?.id ?? "", (id) => { daneben = id; }));
      teile.push(leiste);
    }
    const reifen = reifenDesStints(wahl.s), zwei = !!reifen && b >= 760, innen = neu("div", zwei ? "rs-innen zwei" : "rs-innen"), seiten: Seite[] = [{ stint: wahl.s, bild, wer: "du", name: wahl.name }];
    if (anderer) seiten.push({ stint: anderer.s, bild: stintAuswerten(anderer.s), wer: "ref", name: anderer.name });
    if (bild.gezaehlt >= 2) innen.append(verlaeufe(zwei ? b - 324 : b, seiten, o.zeitText));
    if (reifen) innen.append(reifenKacheln(reifen));
    if (innen.childElementCount) teile.push(innen);
    const saetze = [...stintSaetze(bild, wahl.s), ...(anderer ? [stintVergleich(bild, seiten[1].bild)] : []), ...(reifen ? [profilSatz(reifen), temperaturRat(reifen, wahl.s.abschnitte, istNass(wahl.s))] : [])].filter((s): s is string => !!s);
    if (saetze.length) {
      const ul = neu("ul", "haft-saetze rs-saetze");
      for (const s of saetze) ul.append(neu("li", "", s));
      teile.push(ul);
    }
    if (bild.punkte.length >= 2) {
      const d = neu("details", "rs-tabelle");
      d.open = tabelleOffen;
      d.addEventListener("toggle", () => { tabelleOffen = d.open; });
      d.append(neu("summary", "", "Alle Runden als Tabelle"), rundenTabelle(wahl.s, bild, o.zeitText));
      teile.push(d);
    }
    const fuss = neu("p", "t-begriff"), hinweise = ["Verglichen wird immer die Zeit durch dieselben Kurven mit deiner zweiten bis vierten Runde."];
    if (bild.punkte.some((p) => p.r.art === "fehler")) hinweise.push("Offene Punkte: neben der Strecke.");
    if (bild.punkte.some((p) => p.r.art === "langsam")) hinweise.push("Runden, die mehr als 7 % langsamer sind als deine beste, zählen nicht mit.");
    if (!reifen && simDerStrecke(wahl.s.strecke) === "iracing") hinweise.push("Profil und Temperatur misst iRacing beim nächsten Halt in der Box. Mit Telemetrie-Aufzeichnung (im Auto Alt + L) kommen sie nach der Fahrt auch ohne Halt dazu.");
    fuss.append(`${hinweise.join(" ")} `, o.nachschlagen("stint-analyse", "Stint-Analyse"), " · ", o.nachschlagen("reifentemperatur", "Reifentemperatur"));
    teile.push(fuss);
    inhalt.replaceChildren(...teile);
  }
  if (inhalt && typeof ResizeObserver !== "undefined") new ResizeObserver(() => { if (Math.abs(inhalt.clientWidth - breite) >= 8) zeigen(); }).observe(inhalt);

  return {
    fahren: (p) => waechter.fahren(p),
    werte(z) {
      if (!z) return z;
      waechter.werte(z);
      if (z.reifenLive) (sammler ??= new ReifenSammler()).dazu(reifenZeile(z));
      const m = waechter.messung();
      if (m && m !== gemessen) {
        gemessen = m;
        aufheben();
        zeigen();
      }
      return ohneAlteReifen(z, waechter.veraltet);
    },
    runde(r) {
      satzVon.set(r, waechter.satz);
      const w = sammler && reifenLaufend(sammler);
      if (w) laufend.set(r, w);
      sammler = null;
      memo = { schluessel: "", liste: [] };
      if (!beginn.has(waechter.satz)) beginn.set(waechter.satz, { d: Math.round(Date.now() - r.zeit * 1000), sitzung: o.angaben().sitzung });
      aufheben();
    },
    zuruecksetzen() {
      waechter.zuruecksetzen();
      sammler = null;
      gemessen = null;
      gewaehlt = daneben = "";
    },
    zeigen,
    ausDatei(l) {
      const gut = l.filter(lohnt);
      if (!gut.length) return;
      for (const s of gut) buch = stintAufnehmen(buch, s);
      sichern();
      zeigen();
    },
    jetzt: () => hier().at(-1) ?? null,
    reifenZu(strecke, auto, zeiten) {
      const jetzt = o.echt() ? hier() : [], alle = [...jetzt, ...buch].filter((s) => s.strecke === strecke && s.auto === auto).sort((a, b) => b.d - a.d);
      for (const s of alle) {
        const bis = s.d + s.runden.reduce((n, r) => n + r.zeit, 0) * 1000 + 10 * 60_000, bild = zeiten.some((z) => z >= s.d && z <= bis) ? reifenDesStints(s) : null;
        if (bild?.raeder.some((r) => r.zonen)) return bild;
      }
      return null;
    },
  };
}
