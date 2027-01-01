// Zeichnet die Anzeigen (anzeigen.ts, anzeigen-wahl.ts) – dieselben in der Vorschau der App und im durchsichtigen Fenster über iRacing.
//  * Alle Texte per textContent: Fahrernamen kommen aus der Simulation und dürfen nichts ausführen.
//  * Was sich nicht geändert hat, wird nicht neu geschrieben und nicht neu gemalt (01.01.: die Grafikkarte gehört dem Spiel). Je Bild
//    laufen nur Pedalspur und Bremspunkt mit; Ring, Lenkrad und Lichter nur bei neuem Stand, die Karte zehnmal je Sekunde.
//  * Farbe nie allein: Flagge, Sprit, Delta und Lizenz tragen immer auch ein Wort oder ein Zeichen.
//  * Neues Aussehen seit 29.12.: links der Drehzahlring mit Gang und Schaltlichtern, rechts das Lenkrad als 3D-Modell, dazwischen die
//    Pedale mit der besten Runde in Grau; Zeilen gleiten beim Platzwechsel; das GSRA-Logo gehört zur Anzeige (Kopfzeile, Hintergrund).
import { t as inSprache } from "../../src/sprache.ts";
import type { Probe } from "./typen.ts";
import {
  bremsWeg, ECKEN, kartenPunkt, lichterStand, platzAuf, spurZeiten, type AnzeigeArt, type AnzeigeStand, type AutoZeile, type BremsVorlage, type Geltend, type KartenBild,
  type LenkradForm, type OptionWerte, type Stil,
} from "./anzeigen.ts";
import { stelleNach, wertBei, type PedalVorlage } from "./anzeigen-vorlage.ts";
import { einschlagZeichnen, lenkradDa, lenkradZeichnen } from "./lenkrad-bild.ts";
import { messfarben, mitDeckkraft } from "./farbsehen.ts";
import { bildFarben } from "./farbwelt.ts";
import { tempoFaktor, tempoName, wegText } from "./einheiten.ts";

/** längster einstellbarer Rückblick (s) */
const SPUR_S = 10;
export const ZIFFERN = '"Bahnschrift", "DIN Alternate", "Segoe UI", system-ui, sans-serif';
const GRAU = "214,220,232";
/** Farben der Klassen (schnellste zuerst) – der Name der Klasse steht immer daneben */
const KLASSE = ["#ff5c7a", "#4dc3ff", "#b78bff", "#5fe0a0", "#ffa14d"] as const;

const neu = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text = ""): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text) e.textContent = text;
  return e;
};
const schreiben = (e: HTMLElement, roh: string) => { const text = inSprache(roh); if (e.textContent !== text) e.textContent = text; };
const klasse = (e: HTMLElement, name: string) => { if (e.className !== name) e.className = name; };
const zeigen = (e: HTMLElement, an: boolean) => { if (e.hidden === an) e.hidden = !an; };
const eins = (x: number) => Math.max(0, Math.min(1, x));
const wahr = (o: OptionWerte, id: string) => o[id] === true;

/** Muss neu gemalt werden? Nur, wenn sich der Schlüssel seit dem letzten Mal geändert hat */
const merker = (): ((schl: string) => boolean) => { let alt: string | null = null; return (schl) => schl !== alt && ((alt = schl), true); };
const grad = (rad: number | null | undefined): string => (rad == null ? "" : ((rad * 180) / Math.PI).toFixed(0));
/** Zeichenfläche in Bildpunkten des Bildschirms; null, solange sie keine Größe hat */
function flaeche(c: HTMLCanvasElement): { g: CanvasRenderingContext2D; b: number; h: number } | null {
  const f = window.devicePixelRatio || 1, b = c.clientWidth, h = c.clientHeight;
  if (b < 2 || h < 2) return null;
  const w = Math.round(b * f), z = Math.round(h * f);
  if (c.width !== w || c.height !== z) { c.width = w; c.height = z; }
  const g = c.getContext("2d");
  if (!g) return null;
  g.reset?.(); // auch einen Beschnitt aus dem letzten Bild
  g.setTransform(f, 0, 0, f, 0, 0);
  g.clearRect(0, 0, b, h);
  return { g, b, h };
}
const LICHT = ["#22c55e", "#22c55e", "#22c55e", "#22c55e", "#ffd400", "#ffd400", "#ffd400", "#ef4444", "#ef4444", "#ef4444"] as const;
const BLITZ = "#5aa2ff";
function lichtFarbe(i: number): string {
  const f = messfarben();
  return f.gewinn === "#22c55e" ? LICHT[i] : i < 4 ? f.gewinn : i < 7 ? "#ffd400" : f.verlust;
}
/** Schaltlichter nebeneinander: runde Punkte oder längliche Leuchten */
function lichterMalen(g: CanvasRenderingContext2D, b: number, h: number, l: { anteil: number; blinkt: boolean } | null, jetzt: number): void {
  const n = LICHT.length, je = b / n, an = l ? (l.blinkt ? (jetzt % 160 < 90 ? n : 0) : Math.round(l.anteil * n)) : 0, bb = Math.min(je * 0.82, h * 0.9), hh = Math.min(h * 0.62, bb);
  for (let i = 0; i < n; i++) {
    const hell = i < an, farbe = l?.blinkt ? BLITZ : lichtFarbe(i), x = i * je + (je - bb) / 2, y = (h - hh) / 2;
    g.beginPath();
    g.roundRect(x, y, bb, hh, hh / 2);
    g.fillStyle = hell ? farbe : mitDeckkraft(farbe, 0.16);
    if (hell) { g.shadowColor = farbe; g.shadowBlur = hh * 0.9; }
    g.fill();
    g.shadowBlur = 0;
    if (!hell) continue;
    g.fillStyle = "rgba(255,255,255,.42)"; // Glanz oben auf der Linse
    g.beginPath(); g.roundRect(x + bb * 0.18, y + hh * 0.14, bb * 0.64, hh * 0.26, hh * 0.13); g.fill();
  }
}
const hexTeile = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const gemischt = (a: string, b: string, t: number): string => { const x = hexTeile(a), y = hexTeile(b); return `rgb(${x.map((w, i) => Math.round(w + (y[i] - w) * t)).join(",")})`; };
/** Drehzahlring über drei Viertel des Kreises. Mit Schaltlichtern sind die letzten zehn Felder breiter und farbig: erst grün, dann gelb,
 *  dann rot, und wenn du schalten musst, blitzt der ganze Ring blau. `voll`: Drehzahl, bei der er voll ist. */
const FELDER = 44;
type RingStand = { licht: number; unten: number; oben: number; blitz: boolean };
function ringStand(drehzahl: number | null | undefined, voll: number, l: { anteil: number; blinkt: boolean } | null, jetzt: number): RingStand {
  const licht = l ? LICHT.length : 0;
  return { licht, unten: Math.ceil(eins((drehzahl ?? 0) / (l ? voll * 0.86 : voll)) * (FELDER - licht)), oben: l ? Math.round(l.anteil * licht) : 0, blitz: l?.blinkt === true && jetzt % 160 < 90 };
}
function ringMalen(g: CanvasRenderingContext2D, m: number, { licht, unten, oben, blitz }: RingStand): void {
  const ruhig = FELDER - licht, je = (Math.PI * 1.5) / FELDER, start = Math.PI * 0.75, r = m * 0.945, blau = bildFarben().beruehrt;
  for (let i = 0; i < FELDER; i++) {
    const k = i - ruhig, breit = m * (k >= 0 ? 0.15 : 0.085), an = blitz || (k >= 0 ? k < oben : i < unten), farbe = blitz ? BLITZ : k >= 0 ? lichtFarbe(k) : gemischt(blau, "#eef3ff", i / ruhig);
    g.lineWidth = breit;
    g.strokeStyle = an ? farbe : k >= 0 ? mitDeckkraft(farbe, 0.2) : "rgba(255,255,255,.11)";
    if (an && k >= 0) { g.shadowColor = farbe; g.shadowBlur = m * 0.14; }
    g.beginPath();
    g.arc(m, m, r - breit / 2, start + je * (i + 0.13), start + je * (i + 0.87));
    g.stroke();
    g.shadowBlur = 0;
  }
}
const gangName = (g: number | null | undefined): string => (g == null ? "–" : g === 0 ? "N" : g < 0 ? "R" : String(g));
const gradText = (rad: number): string => { const w = Math.round((Math.abs(rad) * 180) / Math.PI); return w < 1 ? "gerade" : `${w}° ${rad > 0 ? "links" : "rechts"}`; };

const bildDatei = (datei: string, name: string, alt = ""): HTMLImageElement => { const b = neu("img", name); b.src = datei; b.alt = alt; b.draggable = false; return b; };
/** GSRA-Schriftzug auf dunkler Plakette; ist das Logo aus (Abo), bleibt davon ein Farbkeil */
const plakette = (): HTMLElement => { const e = neu("span", "az-plakette"); e.append(bildDatei("gsra-schrift.svg", "", "GSRA")); return e; };
/** Typenschild am Rahmen des Cockpits. Regel (Rückmeldung 29.12.): je Anzeige höchstens ein Logo, nie hinter Werten oder Kurven */
const schild = (): HTMLElement => { const e = neu("span", "az-schild"); e.append(bildDatei("gsra-schrift.svg", "", "GSRA")); return e; };
/** Titelzeile: Logo (oder nur der Farbkeil, damit es nicht überall steht), Name, rechts kleine Angaben */
function kopfZeile(titel: string, logo = true): { el: HTMLElement; rechts: HTMLElement } {
  const el = neu("header", "az-kopfzeile"), rechts = neu("span", "az-kopfrechts");
  el.append(logo ? plakette() : neu("i", "az-keil"), neu("b", "", titel), rechts);
  return { el, rechts };
}

function reiheBauen() {
  const z = neu("div", "az-auto"), e = {
    z, i: -1, platz: neu("b", "az-platz"), farbe: neu("i", "az-farbe"), nummer: neu("span", "az-nummer"), name: neu("span", "az-name"), zusatz: neu("i", "az-zusatz"),
    lizenz: neu("span", "az-lizenz"), lizenzArt: neu("b"), lizenzWert: neu("em"), rating: neu("span", "az-rating"), letzte: neu("span", "az-letzte"), trend: neu("i", "az-trend"), wert: neu("strong", "az-wert"),
  };
  e.lizenz.append(e.lizenzArt, e.lizenzWert);
  z.append(e.platz, e.farbe, e.nummer, e.name, e.zusatz, e.lizenz, e.rating, e.letzte, e.trend, e.wert);
  return e;
}
/** Zeilen mit Autos (Umfeld und Rangliste): Jedes Auto behält seine Zeile und gleitet beim Platzwechsel an die neue Stelle */
class AutoTafel {
  readonly wurzel = neu("div", "az-autos");
  private readonly feld = neu("div", "az-autofeld");
  private readonly reihen = new Map<string, ReturnType<typeof reiheBauen>>();
  private readonly leer = neu("p", "az-leer");
  constructor(leer: string, private readonly o: () => OptionWerte) { this.leer.textContent = leer; this.wurzel.append(this.leer, this.feld); }
  setzen(liste: readonly AutoZeile[]): void {
    const o = this.o(), da = new Set<string>();
    klasse(this.wurzel, `az-autos ${String(o.zeile ?? "normal")}`);
    zeigen(this.leer, liste.length === 0);
    this.feld.style.setProperty("--n", String(liste.length));
    liste.forEach((a, i) => {
      let schl = a.ich ? "ich" : `${a.nummer}|${a.name}`;
      while (da.has(schl)) schl += "'";
      da.add(schl);
      let e = this.reihen.get(schl);
      if (!e) { this.reihen.set(schl, (e = reiheBauen())); this.feld.append(e.z); }
      if (e.i !== i) { e.i = i; e.z.style.setProperty("--i", String(i)); }
      klasse(e.z, `az-auto${i % 2 ? " dunkel" : ""}${a.ich ? " ich" : ""}${a.box ? " box" : ""}`);
      schreiben(e.platz, a.platz != null ? String(a.platz) : "");
      zeigen(e.farbe, a.klasseNr != null);
      if (a.klasseNr != null) e.farbe.style.background = KLASSE[a.klasseNr % KLASSE.length];
      zeigen(e.nummer, wahr(o, "nummer"));
      schreiben(e.nummer, a.nummer ? `#${a.nummer}` : "");
      schreiben(e.name, a.name);
      const runden = a.runden > 0 ? `+${a.runden} R` : a.runden < 0 ? `−${-a.runden} R` : "";
      const zusatz = a.box ? "Box" : runden || a.klasse;
      schreiben(e.zusatz, zusatz);
      klasse(e.zusatz, `az-zusatz${!a.box && a.runden > 0 ? " vor" : !a.box && a.runden < 0 ? " zurueck" : ""}`);
      zeigen(e.zusatz, zusatz !== "");
      zeigen(e.lizenz, wahr(o, "lizenz"));
      klasse(e.lizenz, `az-lizenz${a.lizenz ? ` l-${a.lizenz[0].toLowerCase()}` : " ohne"}`);
      schreiben(e.lizenzArt, a.lizenz.slice(0, 1));
      schreiben(e.lizenzWert, a.lizenz.slice(2).replace(/(,\d)\d$/, "$1"));
      zeigen(e.rating, wahr(o, "irating"));
      klasse(e.rating, `az-rating${a.rating ? "" : " ohne"}`);
      schreiben(e.rating, a.rating);
      zeigen(e.letzte, wahr(o, "letzte"));
      schreiben(e.letzte, a.letzte ?? "");
      zeigen(e.trend, wahr(o, "trend"));
      klasse(e.trend, `az-trend${a.trend === 1 ? " naeher" : a.trend === -1 ? " weiter" : ""}`);
      schreiben(e.wert, a.wert);
    });
    for (const [schl, e] of this.reihen) if (!da.has(schl)) { e.z.remove(); this.reihen.delete(schl); }
  }
}

type TeilBild = { el: HTMLElement; stand?: (s: AnzeigeStand) => void; bild?: (jetzt: number) => void };
type SpurPunkt = { t: number; a: number; g: number; b: number; k: number; l: number; abs: boolean; qx: number; qy: number };

export class AnzeigenBild {
  private readonly teile = new Map<AnzeigeArt, TeilBild>();
  private liste: Geltend[] = [];
  private b = 0;
  private h = 0;
  private letzter: AnzeigeStand | null = null;
  private brems: BremsVorlage | null = null;
  private vorlage: PedalVorlage | null = null;
  private karte: KartenBild | null = null;
  /** Fahrdaten der letzten Sekunden mit der Uhrzeit ihrer Ankunft */
  private spur: SpurPunkt[] = [];
  private probe: { p: Probe; t: number } | null = null;
  private funk: { seit: number; name: string; text: string } | null = null;
  /** zählt mit, wenn sich Anordnung, Größe oder Farben ändern: dann wird alles einmal neu gemalt */
  private auflage = 0;

  constructor(private readonly schirm: HTMLElement) {
    schirm.classList.add("az-schirm");
  }

  element(art: AnzeigeArt): HTMLElement | null { return this.teile.get(art)?.el ?? null; }
  /** gilt gerade (für Ziehen und Einstellen) */
  geltend(art: AnzeigeArt): Geltend | null { return this.liste.find((g) => g.art === art) ?? null; }

  groesse(b: number, h: number): void {
    if (b === this.b && h === this.h) return;
    this.b = b;
    this.h = h;
    this.plaetze();
  }
  anordnen(liste: readonly Geltend[], deckkraft: number, stil: Stil, logo = true): void {
    this.liste = [...liste];
    this.auflage++;
    this.schirm.classList.toggle("az-ohne-logo", !logo);
    this.schirm.style.setProperty("--az-deck", String(deckkraft));
    const an = new Set(liste.map((g) => g.art));
    for (const [art, t] of this.teile) if (!an.has(art)) { t.el.remove(); this.teile.delete(art); }
    for (const g of liste) {
      let t = this.teile.get(g.art);
      if (!t) {
        t = this.bauen(g.art);
        t.el.dataset.anzeige = g.art;
        for (const ecke of ECKEN) { const e = neu("i", "az-griff"); e.dataset.ecke = ecke; e.setAttribute("aria-hidden", "true"); t.el.append(e); }
        this.teile.set(g.art, t);
        this.schirm.append(t.el);
      }
      const fl = g.o.flaeche === "wie" ? stil : String(g.o.flaeche), deck = Number(g.o.deck);
      t.el.dataset.flaeche = g.art === "neben" ? "ohne" : fl;
      if (deck >= 0) t.el.style.setProperty("--az-deck", String(deck / 100)); else t.el.style.removeProperty("--az-deck");
      if (this.letzter) t.stand?.(this.letzter);
    }
    this.plaetze();
  }
  private plaetze(): void {
    if (!this.b || !this.h) return;
    this.auflage++;
    for (const g of this.liste) {
      const t = this.teile.get(g.art), r = platzAuf(g, this.b, this.h);
      if (!t) continue;
      const s = t.el.style;
      s.transform = `translate(${Math.round(r.links)}px, ${Math.round(r.oben)}px)`;
      s.width = `${r.b}px`;
      s.height = `${r.h}px`;
      s.fontSize = `${16 * r.e}px`;
    }
  }
  bremseSetzen(v: BremsVorlage | null): void { this.brems = v; }
  vorlageSetzen(v: PedalVorlage | null): void { this.vorlage = v; }
  karteSetzen(k: KartenBild | null): void { this.karte = k; }
  funkSetzen(name: string, text: string, jetzt: number): void { this.funk = text ? { name, text, seit: jetzt } : null; }
  standSetzen(s: AnzeigeStand): void {
    this.letzter = s;
    for (const t of this.teile.values()) t.stand?.(s);
  }
  probenDa(liste: readonly Probe[], jetzt: number): void {
    const n = liste.length, zeiten = spurZeiten(n, this.spur.at(-1)?.t ?? null, jetzt);
    liste.forEach((p, i) => this.spur.push({
      t: zeiten[i], a: p.anteil ?? Number.NaN, g: p.gas ?? 0, b: p.bremse ?? 0, k: p.kupplung == null ? 0 : 1 - p.kupplung, l: p.lenkung ?? 0, abs: p.absGreift === true,
      qx: (p.querBeschl ?? 0) / 9.81, qy: (p.laengsBeschl ?? 0) / 9.81,
    }));
    if (n) this.probe = { p: liste[n - 1], t: jetzt };
    const alt = jetzt - (SPUR_S + 0.5) * 1000;
    let k = 0;
    while (k < this.spur.length && this.spur[k].t < alt) k++;
    if (k) this.spur.splice(0, k);
  }
  leeren(): void {
    this.spur = [];
    this.probe = null;
    this.funk = null;
  }
  zeichnen(jetzt: number): void { for (const t of this.teile.values()) t.bild?.(jetzt); }
  private readonly o = (art: AnzeigeArt): OptionWerte => this.liste.find((g) => g.art === art)?.o ?? {};
  private frisch(jetzt: number): Probe | null { return this.probe && jetzt - this.probe.t < 2000 ? this.probe.p : null; }
  private form(o: OptionWerte): LenkradForm { return o.form && o.form !== "auto" ? (o.form as LenkradForm) : this.letzter?.form ?? "gt"; }

  private bauen(art: AnzeigeArt): TeilBild {
    const el = neu("section", `az az-${art}`);
    switch (art) {
      case "abstand": return this.tafel(el, "abstand", "Um dich herum", "Kein Auto in der Nähe");
      case "rangliste": return this.tafel(el, "rangliste", "Rangliste", "Noch keine Wertung");
      case "delta": return this.delta(el);
      case "pedale": return this.pedale(el);
      case "lenkrad": return this.lenkrad(el);
      case "schalten": return this.schalten(el);
      case "zeiten": return this.zeiten(el);
      case "kraefte": return this.kraefte(el);
      case "rennen": return this.rennen(el);
      case "sprit": return this.sprit(el);
      case "karte": return this.karteTeil(el);
      case "neben": return this.neben(el);
      case "bremse": return this.bremse(el);
      case "wetter": return this.wetter(el);
      case "funk": return this.funkTeil(el);
    }
  }

  private tafel(el: HTMLElement, art: "abstand" | "rangliste", titel: string, leer: string): TeilBild {
    const k = kopfZeile(titel, art === "abstand"), t = new AutoTafel(leer, () => this.o(art));
    el.append(k.el, t.wurzel);
    return { el, stand: (s) => {
      const o = this.o(art);
      zeigen(k.el, wahr(o, "kopf"));
      schreiben(k.rechts, [s.kopf?.sitzung, s.kopf?.staerke ? `Stärke ${s.kopf.staerke}` : ""].filter(Boolean).join("  ·  "));
      if (art === "rangliste") { t.setzen(s.rang); return; }
      const ich = s.umfeld.findIndex((x) => x.ich);
      t.setzen(ich < 0 ? s.umfeld : s.umfeld.slice(Math.max(0, ich - Number(o.vorn)), ich + 1 + Number(o.hinten)));
    } };
  }

  private delta(el: HTMLElement): TeilBild {
    const verlauf = neu("canvas", "az-delta-verlauf"), zahl = neu("strong", "az-delta-zahl", "–"), balken = neu("div", "az-delta-balken"), fuell = neu("i"), unten = neu("div", "az-delta-unten"), links = neu("span"), mitte = neu("span"), rechts = neu("span");
    balken.append(fuell);
    unten.append(links, mitte, rechts);
    el.append(verlauf, zahl, balken, unten);
    const kurve: Array<{ t: number; d: number }> = [];
    return { el, stand: ({ delta: d }) => {
      const o = this.o("delta"), n = Number(o.stellen ?? 2), voll = Number(o.weite ?? 1), w = d.wert, halb = 0.5 * 10 ** -n;
      const art = w == null || Math.abs(w) < halb ? "" : w > 0 ? "langsamer" : "schneller", f = messfarben();
      schreiben(zahl, w == null ? "–" : `${art === "langsamer" ? "+" : art === "schneller" ? "−" : "±"}${Math.abs(w).toFixed(n).replace(".", ",")}`);
      const farbe = art === "langsamer" ? f.verlust : art === "schneller" ? f.gewinn : "#ffffff";
      zahl.style.color = farbe;
      zahl.style.setProperty("--schein", art ? mitDeckkraft(farbe, 0.5) : "transparent");
      balken.style.setProperty("--farbe", farbe);
      balken.style.setProperty("--zart", mitDeckkraft(farbe, 0.35));
      // Mitte = gleich schnell; langsamer nach rechts, schneller nach links
      const a = w == null ? 0 : Math.max(-1, Math.min(1, w / voll));
      klasse(fuell, a < 0 ? "links" : "rechts");
      fuell.style.width = `${(Math.abs(a) * 50).toFixed(2)}%`;
      zeigen(balken, wahr(o, "balken"));
      zeigen(unten, wahr(o, "zeiten"));
      schreiben(links, d.laufend);
      schreiben(mitte, d.hinweis || d.gegen);
      klasse(mitte, d.hinweis ? "warn" : "");
      schreiben(rechts, d.ziel);
      zeigen(verlauf, wahr(o, "verlauf"));
      const t = performance.now();
      if (w != null && (!kurve.length || t - kurve[kurve.length - 1].t > 180)) kurve.push({ t, d: w });
      if (w == null && kurve.length && t - kurve[kurve.length - 1].t > 1500) kurve.length = 0;
      while (kurve.length && t - kurve[0].t > 30_000) kurve.shift();
      const c = wahr(o, "verlauf") ? flaeche(verlauf) : null;
      if (!c || kurve.length < 3) return;
      const { g, b, h } = c, y = (x: number) => h / 2 + Math.max(-1, Math.min(1, x / voll)) * h * 0.46, x = (z: number) => b - ((t - z) / 30_000) * b;
      g.beginPath();
      kurve.forEach((q, i) => (i ? g.lineTo(x(q.t), y(q.d)) : g.moveTo(x(q.t), y(q.d))));
      g.lineWidth = Math.max(1, h * 0.02);
      g.strokeStyle = "rgba(255,255,255,.34)";
      g.stroke();
      g.lineTo(x(kurve[kurve.length - 1].t), h / 2);
      g.lineTo(x(kurve[0].t), h / 2);
      g.closePath();
      g.fillStyle = mitDeckkraft(farbe, 0.13);
      g.fill();
    } };
  }

  /** Cockpit: Drehzahlring, Pedale, Lenkrad. Rechts von der hellen Linie liegt, was gleich kommt – grau die beste Runde an genau
   *  dieser Stelle der Strecke */
  private pedale(el: HTMLElement): TeilBild {
    const tacho = neu("div", "az-scheibe az-tacho"), ring = neu("canvas"), gang = neu("strong", "", "–"), tempo = neu("b"), einheit = neu("small"), lenk = neu("div", "az-scheibe az-lenk"), rad = neu("canvas");
    const mitte = neu("div", "az-mitte"), kopf = neu("div", "az-spurkopf"), quelle = neu("small", "az-quelle"), abs = neu("i", "az-abs", "ABS"), c = neu("canvas", "az-spur");
    tacho.append(ring, gang, tempo, einheit);
    lenk.append(rad);
    kopf.append(quelle, abs);
    mitte.append(kopf, c);
    el.append(schild(), mitte, tacho, lenk);
    const ringNeu = merker(), radNeu = merker();
    let hoechste = 4000; // ohne genannte Schaltdrehzahl: die höchste, die dieses Auto bisher gezeigt hat
    return { el, stand: () => {
      const o = this.o("pedale"), v = this.vorlage;
      zeigen(tacho, wahr(o, "gang"));
      zeigen(lenk, wahr(o, "lenkrad"));
      el.classList.toggle("mit-tacho", wahr(o, "gang"));
      el.classList.toggle("mit-rad", wahr(o, "lenkrad"));
      schreiben(quelle, !wahr(o, "vorlage") ? "" : v ? `${v.quelle} ${zeitKurz(v.zeit)}` : "Vorlage nach deiner ersten Runde");
    }, bild: (jetzt) => {
      const o = this.o("pedale"), p = this.frisch(jetzt), v = wahr(o, "vorlage") ? this.vorlage : null, farbe = messfarben(), a = p?.anteil ?? null;
      zeigen(abs, p?.absGreift === true);
      const s = this.letzter?.schalt ?? null;
      if (wahr(o, "gang")) {
        if (p?.drehzahl != null) hoechste = Math.max(hoechste, p.drehzahl);
        const l = wahr(o, "lichter") ? lichterStand(p?.drehzahl, s) : null;
        const stand = ringStand(p?.drehzahl, s?.bei ?? hoechste, l, jetzt), ri = ringNeu(`${this.auflage}|${Object.values(stand).join()}`) ? flaeche(ring) : null;
        if (ri) ringMalen(ri.g, Math.min(ri.b, ri.h) / 2, stand);
        schreiben(gang, gangName(p?.gang));
        schreiben(tempo, p?.tempo != null ? String(Math.round(p.tempo * tempoFaktor())) : "–");
        schreiben(einheit, tempoName());
        tacho.classList.toggle("schalt", l?.blinkt === true);
      }
      if (wahr(o, "lenkrad")) {
        const w = p?.lenkung ?? 0, form = this.form({}), soll = v?.l && a != null ? (wertBei(v.l, a) * Math.PI) / 1800 : null;
        const lr = radNeu(`${this.auflage}|${form}|${lenkradDa(form)}|${grad(w)}|${grad(soll)}`) ? flaeche(rad) : null;
        if (lr) {
          const m = Math.min(lr.b, lr.h) / 2;
          lenkradZeichnen(lr.g, m, m, m * 0.8, w, form);
          einschlagZeichnen(lr.g, m, m, m * 0.915, w, soll);
        }
      }
      const f = flaeche(c);
      if (!f) return;
      const { g, b, h } = f, balken = wahr(o, "balken") ? h * 0.5 : 0, breit = b - balken - (balken ? h * 0.12 : 0), voraus = v ? Number(o.voraus) : 0, zurueck = Number(o.zurueck);
      const jetztX = (breit * zurueck) / (zurueck + voraus), je = breit / (zurueck + voraus), oben = h * 0.07, hoehe = h * 0.86, y = (w: number) => oben + (1 - eins(w)) * hoehe;
      const dicke = Math.max(1.4, h * (o.dicke === "fein" ? 0.018 : o.dicke === "dick" ? 0.045 : 0.03)), ende = jetzt - 50; // ein Stapel Vorlauf: so ruckelt nichts
      g.save();
      g.beginPath();
      g.rect(0, 0, breit, h);
      g.clip();
      // Raster: viertel, halb, dreiviertel
      g.lineWidth = 1;
      for (const q of [0.25, 0.5, 0.75]) { g.strokeStyle = q === 0.5 ? "rgba(255,255,255,.12)" : "rgba(255,255,255,.055)"; g.beginPath(); const z = Math.round(y(q)) + 0.5; g.moveTo(0, z); g.lineTo(breit, z); g.stroke(); }
      const da = this.spur.filter((q) => q.t <= ende && q.t >= ende - zurueck * 1000 - 200), xVon = (t: number) => jetztX - ((ende - t) / 1000) * je;
      // Vorlage: gleiche Stelle der Strecke, danach das, was gleich kommt
      if (v) {
        const punkte: Array<{ x: number; a: number }> = da.filter((q) => Number.isFinite(q.a)).map((q) => ({ x: xVon(q.t), a: q.a })), hier = punkte.at(-1)?.a ?? a;
        if (hier != null && voraus) for (let i = 1, n = Math.ceil(voraus * 20); i <= n; i++) { const s = (i / n) * voraus; punkte.push({ x: jetztX + s * je, a: stelleNach(v, hier, s) }); }
        if (punkte.length > 1) {
          if (voraus) { g.fillStyle = `rgba(${GRAU},.05)`; g.fillRect(jetztX, 0, breit - jetztX, h); }
          const weg = (reihe: readonly number[]) => { g.beginPath(); punkte.forEach((q, i) => (i ? g.lineTo(q.x, y(wertBei(reihe, q.a) / 100)) : g.moveTo(q.x, y(wertBei(reihe, q.a) / 100)))); };
          weg(v.b);
          g.lineJoin = "round";
          g.lineWidth = dicke;
          g.strokeStyle = `rgba(${GRAU},.6)`;
          g.stroke();
          g.lineTo(punkte[punkte.length - 1].x, oben + hoehe);
          g.lineTo(punkte[0].x, oben + hoehe);
          g.closePath();
          g.fillStyle = `rgba(${GRAU},.2)`;
          g.fill();
          if (wahr(o, "vorlageGas")) { weg(v.g); g.lineWidth = dicke * 0.7; g.strokeStyle = `rgba(${GRAU},.34)`; g.setLineDash([h * 0.05, h * 0.045]); g.stroke(); g.setLineDash([]); }
        }
      }
      const linie = (wert: (q: SpurPunkt) => number, hex: string, d: number, flaech: boolean) => {
        if (da.length < 2) return;
        g.beginPath();
        da.forEach((q, i) => (i ? g.lineTo(xVon(q.t), y(wert(q))) : g.moveTo(xVon(q.t), y(wert(q)))));
        g.lineJoin = "round";
        g.lineWidth = d;
        g.strokeStyle = hex;
        g.stroke();
        if (!flaech) return;
        g.lineTo(xVon(da[da.length - 1].t), oben + hoehe);
        g.lineTo(xVon(da[0].t), oben + hoehe);
        g.closePath();
        const v2 = g.createLinearGradient(0, oben, 0, oben + hoehe);
        v2.addColorStop(0, mitDeckkraft(hex, 0.34));
        v2.addColorStop(1, mitDeckkraft(hex, 0.02));
        g.fillStyle = v2;
        g.fill();
      };
      if (wahr(o, "lenkspur")) linie((q) => 0.5 + Math.max(-0.5, Math.min(0.5, q.l / (Math.PI * 1.5))), "rgba(255,255,255,.55)", dicke * 0.6, false);
      if (wahr(o, "kupplung")) linie((q) => q.k, "#7fb2ff", dicke * 0.7, false);
      linie((q) => q.g, farbe.gas, dicke, false);
      linie((q) => q.b, farbe.bremse, dicke, true);
      // Wo ABS geregelt hat, ist die Bremslinie hell nachgezogen
      g.strokeStyle = bildFarben().aktion;
      g.lineWidth = dicke * 1.25;
      g.beginPath();
      for (let i = 1; i < da.length; i++) if (da[i].abs && da[i - 1].abs) { g.moveTo(xVon(da[i - 1].t), y(da[i - 1].b)); g.lineTo(xVon(da[i].t), y(da[i].b)); }
      g.stroke();
      // Was alt ist, läuft links aus
      const aus = g.createLinearGradient(0, 0, breit * 0.14, 0);
      aus.addColorStop(0, "#000");
      aus.addColorStop(1, "rgba(0,0,0,0)");
      g.globalCompositeOperation = "destination-out";
      g.fillStyle = aus;
      g.fillRect(0, 0, breit * 0.14, h);
      g.globalCompositeOperation = "source-over";
      if (voraus) { const v3 = g.createLinearGradient(0, 0, 0, h); v3.addColorStop(0, "rgba(255,255,255,0)"); v3.addColorStop(0.25, "rgba(255,255,255,.75)"); v3.addColorStop(0.75, "rgba(255,255,255,.75)"); v3.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = v3; g.fillRect(jetztX - 0.75, 0, 1.5, h); }
      const letzter = da.at(-1);
      if (letzter) for (const [wert, hex] of [[letzter.g, farbe.gas], [letzter.b, farbe.bremse]] as const) {
        const x = xVon(letzter.t) - (voraus ? 0 : dicke * 1.6);
        g.shadowColor = hex;
        g.shadowBlur = dicke * 3;
        g.fillStyle = hex;
        g.beginPath(); g.arc(x, y(wert), dicke * 1.45, 0, Math.PI * 2); g.fill();
        g.shadowBlur = 0;
        g.fillStyle = "#fff";
        g.beginPath(); g.arc(x, y(wert), dicke * 0.6, 0, Math.PI * 2); g.fill();
      }
      g.restore();
      if (!balken) return;
      // Balken mit dem Stand von jetzt: links Bremse, rechts Gas – wie die Pedale im Auto; grauer Strich = beste Runde
      const bb = balken * 0.4, soll = v && a != null ? { b: wertBei(v.b, a) / 100, g: wertBei(v.g, a) / 100 } : null;
      ([[breit + h * 0.12, p?.bremse ?? 0, farbe.bremse, soll?.b], [breit + h * 0.12 + balken * 0.6, p?.gas ?? 0, farbe.gas, soll?.g]] as const).forEach(([x, w, hex, s]) => {
        g.fillStyle = "rgba(0,0,0,.42)";
        g.strokeStyle = "rgba(255,255,255,.2)";
        g.lineWidth = 1;
        g.beginPath(); g.roundRect(x, oben, bb, hoehe, bb * 0.32); g.fill(); g.stroke();
        const z = eins(w) * hoehe, v2 = g.createLinearGradient(0, oben, 0, oben + hoehe);
        v2.addColorStop(0, hex);
        v2.addColorStop(1, mitDeckkraft(hex, 0.62));
        g.fillStyle = v2;
        if (z > 0.5) { g.shadowColor = mitDeckkraft(hex, 0.7); g.shadowBlur = bb * 0.5; g.beginPath(); g.roundRect(x, oben + hoehe - z, bb, z, Math.min(z / 2, bb * 0.32)); g.fill(); g.shadowBlur = 0; }
        if (s != null) { g.fillStyle = `rgb(${GRAU})`; g.fillRect(x - bb * 0.14, y(s) - 1, bb * 1.28, 2); }
      });
    } };
  }

  private lenkrad(el: HTMLElement): TeilBild {
    const c = neu("canvas", "az-rad-gross"), winkel = neu("strong", "", "gerade"), radNeu = merker();
    el.append(c, winkel);
    return { el, bild: (jetzt) => {
      const o = this.o("lenkrad"), p = this.frisch(jetzt), w = p?.lenkung ?? 0, v = wahr(o, "vorlage") ? this.vorlage : null, form = this.form(o), soll = v?.l && p?.anteil != null ? (wertBei(v.l, p.anteil) * Math.PI) / 1800 : null;
      zeigen(winkel, wahr(o, "winkel"));
      schreiben(winkel, p?.lenkung == null ? "–" : gradText(w));
      const f = radNeu(`${this.auflage}|${form}|${lenkradDa(form)}|${grad(w)}|${grad(soll)}`) ? flaeche(c) : null;
      if (!f) return;
      const m = Math.min(f.b, f.h) / 2;
      lenkradZeichnen(f.g, f.b / 2, f.h / 2, m * 0.82, w, form);
      einschlagZeichnen(f.g, f.b / 2, f.h / 2, m * 0.935, w, soll);
    } };
  }

  private schalten(el: HTMLElement): TeilBild {
    const gang = neu("strong", "", "–"), c = neu("canvas", "az-licht"), rpm = neu("span"), leer = neu("p", "az-leer", "Dieses Auto nennt keine Schaltdrehzahl"), lichtNeu = merker();
    el.append(gang, c, leer, rpm);
    return { el, stand: (s) => { zeigen(leer, !s.schalt); zeigen(c, Boolean(s.schalt)); }, bild: (jetzt) => {
      const o = this.o("schalten"), p = this.frisch(jetzt), s = this.letzter?.schalt ?? null, l = lichterStand(p?.drehzahl, s);
      zeigen(gang, wahr(o, "gang"));
      zeigen(rpm, wahr(o, "drehzahl"));
      schreiben(gang, gangName(p?.gang));
      schreiben(rpm, p?.drehzahl != null ? (Math.round(p.drehzahl / 10) * 10).toLocaleString("de-DE") : "");
      el.classList.toggle("schalt", l?.blinkt === true);
      const genau = o.form === "punkte" ? Math.round((l?.anteil ?? 0) * LICHT.length) : Math.round((p?.drehzahl ?? 0) / 40);
      const f = lichtNeu(`${this.auflage}|${s?.bei}|${genau}|${l?.blinkt === true && jetzt % 160 < 90}|${l?.blinkt}`) ? flaeche(c) : null;
      if (!f) return;
      if (o.form === "punkte") { lichterMalen(f.g, f.b, f.h, l, jetzt); return; }
      const voll = s ? eins((p?.drehzahl ?? 0) / Math.max(s.blitz, s.bei)) : 0, v2 = f.g.createLinearGradient(0, 0, f.b, 0), m = messfarben();
      v2.addColorStop(0, "#d6dce8"); v2.addColorStop(0.7, m.gewinn); v2.addColorStop(0.88, "#ffd400"); v2.addColorStop(1, m.verlust);
      f.g.beginPath();
      f.g.roundRect(0, f.h * 0.26, f.b, f.h * 0.48, f.h * 0.24);
      f.g.clip();
      f.g.fillStyle = "rgba(255,255,255,.1)";
      f.g.fillRect(0, 0, f.b, f.h);
      f.g.fillStyle = l?.blinkt && jetzt % 160 < 90 ? BLITZ : v2;
      f.g.fillRect(0, 0, f.b * voll, f.h);
    } };
  }

  private zeiten(el: HTMLElement): TeilBild {
    const k = kopfZeile("Letzte Runden", false), wurzel = neu("div", "az-runden"), leer = neu("p", "az-leer", "Noch keine Runde");
    el.append(k.el, wurzel, leer);
    return { el, stand: (s) => {
      const o = this.o("zeiten"), l = (s.zeiten ?? []).slice(0, Number(o.zeilen));
      zeigen(k.el, wahr(o, "kopf"));
      zeigen(leer, l.length === 0);
      while (wurzel.children.length < l.length) { const z = neu("div"); z.append(neu("span"), neu("strong"), neu("em")); wurzel.append(z); }
      [...wurzel.children].forEach((z, i) => {
        const r = l[i], [nr, zeit, diff] = [...z.children] as HTMLElement[];
        zeigen(z as HTMLElement, Boolean(r));
        if (!r) return;
        klasse(z as HTMLElement, `az-runde ${r.art}`);
        schreiben(nr, String(r.nr));
        schreiben(zeit, r.zeit);
        zeigen(diff, wahr(o, "abstand"));
        schreiben(diff, r.diff);
      });
    } };
  }

  private kraefte(el: HTMLElement): TeilBild {
    const c = neu("canvas", "az-g"), text = neu("strong", "", "–");
    el.append(c, text);
    return { el, bild: (jetzt) => {
      const o = this.o("kraefte"), f = flaeche(c), p = this.frisch(jetzt), max = Number(o.skala ?? 3), da = p?.querBeschl != null && p.laengsBeschl != null;
      zeigen(text, wahr(o, "werte"));
      schreiben(text, da ? `${(Math.hypot(p.querBeschl!, p.laengsBeschl!) / 9.81).toFixed(1).replace(".", ",")} g` : "–");
      if (!f) return;
      const { g, b, h } = f, x0 = b / 2, y0 = h / 2, r = Math.min(b, h) * 0.45, je = r / max;
      const grund = g.createRadialGradient(x0, y0, 0, x0, y0, r);
      grund.addColorStop(0, "rgba(255,255,255,.1)");
      grund.addColorStop(1, "rgba(255,255,255,.02)");
      g.fillStyle = grund;
      g.beginPath(); g.arc(x0, y0, r, 0, Math.PI * 2); g.fill();
      for (let i = 1; i <= max; i++) { g.strokeStyle = i === max ? "rgba(255,255,255,.42)" : "rgba(255,255,255,.15)"; g.lineWidth = i === max ? 1.6 : 1; g.beginPath(); g.arc(x0, y0, je * i, 0, Math.PI * 2); g.stroke(); }
      g.strokeStyle = "rgba(255,255,255,.15)";
      g.beginPath(); g.moveTo(x0 - r, y0); g.lineTo(x0 + r, y0); g.moveTo(x0, y0 - r); g.lineTo(x0, y0 + r); g.stroke();
      if (!da) return;
      // Bremsen zieht nach oben (nach vorn), eine Linkskurve drückt dich nach rechts – so, wie es sich im Auto anfühlt
      const lage = (q: { qx: number; qy: number }) => { const w = Math.hypot(q.qx, q.qy), k = w > max ? max / w : 1; return [x0 + q.qx * k * je, y0 + q.qy * k * je] as const; };
      if (wahr(o, "spur")) {
        const l = this.spur.filter((q) => q.t > jetzt - 3000);
        for (let i = 1; i < l.length; i++) {
          const [ax, ay] = lage(l[i - 1]), [bx, by] = lage(l[i]);
          g.strokeStyle = mitDeckkraft(messfarben().du, 0.5 * eins(1 - (jetzt - l[i].t) / 3000));
          g.lineWidth = Math.max(1.2, r * 0.03);
          g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
        }
      }
      const [x, y] = lage({ qx: p.querBeschl! / 9.81, qy: p.laengsBeschl! / 9.81 });
      g.shadowColor = messfarben().du;
      g.shadowBlur = r * 0.18;
      g.fillStyle = messfarben().du;
      g.beginPath(); g.arc(x, y, r * 0.09, 0, Math.PI * 2); g.fill();
      g.shadowBlur = 0;
      g.lineWidth = 1.5;
      g.strokeStyle = "#07090d";
      g.stroke();
    } };
  }

  private rennen(el: HTMLElement): TeilBild {
    const reihe = neu("div", "az-reihe"), feld = (titel: string) => { const f = neu("div", "az-feld"), w = neu("strong", "", "–"), t = neu("span", "", titel); f.append(w, t); reihe.append(f); return { f, w, t }; };
    const platz = feld("Platz"), runde = feld("Runde"), rest = feld("Rest"), x = feld("Vorfälle"), staerke = feld("Stärke"), prognose = feld("iRating etwa"), flagge = neu("div", "az-flagge"), strich = neu("div", "az-strich"), fuell = neu("i");
    strich.append(fuell);
    platz.f.classList.add("gross");
    el.append(plakette(), reihe, strich, flagge);
    return { el, stand: ({ rennen: r }) => {
      const o = this.o("rennen");
      schreiben(platz.w, r.platz || "–");
      schreiben(platz.t, r.von || "Platz");
      zeigen(platz.f, wahr(o, "platz"));
      schreiben(runde.w, r.runde || "–");
      zeigen(runde.f, wahr(o, "runde"));
      schreiben(rest.w, r.rest);
      zeigen(rest.f, r.rest !== "" && wahr(o, "rest"));
      schreiben(x.w, r.x);
      klasse(x.w, r.xTon === "warn" ? "warn" : "");
      zeigen(x.f, r.x !== "" && wahr(o, "x"));
      schreiben(staerke.w, r.staerke || "–");
      zeigen(staerke.f, wahr(o, "staerke"));
      schreiben(prognose.w, r.prognose || "–");
      prognose.w.style.color = r.prognose?.startsWith("+") ? messfarben().gewinn : r.prognose?.startsWith("−") ? messfarben().verlust : "";
      zeigen(prognose.f, wahr(o, "prognose"));
      zeigen(strich, wahr(o, "fortschritt") && r.anteil != null);
      fuell.style.transform = `scaleX(${eins(r.anteil ?? 0).toFixed(3)})`;
      zeigen(flagge, Boolean(r.flagge));
      if (r.flagge) { klasse(flagge, `az-flagge ${r.flagge.art}`); schreiben(flagge, r.flagge.text); }
    } };
  }

  private sprit(el: HTMLElement): TeilBild {
    const k = kopfZeile("Sprit", false), oben = neu("div", "az-sprit-oben"), menge = neu("strong", "", "–"), runden = neu("b"), schiene = neu("div", "az-fenster"), offen = neu("i", "offen"), hier = neu("i", "hier"), von = neu("span"), bis = neu("span"), satz = neu("p", "az-sprit-satz");
    oben.append(menge, runden);
    schiene.append(offen, hier, von, bis);
    el.append(k.el, oben, schiene, satz);
    return { el, stand: ({ sprit: s }) => {
      const o = this.o("sprit"), f = s.fenster ?? null;
      zeigen(k.el, wahr(o, "kopf"));
      schreiben(k.rechts, wahr(o, "je") ? s.je : "");
      schreiben(menge, s.menge);
      schreiben(runden, s.runden);
      zeigen(schiene, wahr(o, "fenster"));
      klasse(schiene, `az-fenster${f ? "" : " leer"}`);
      if (f) {
        const spanne = Math.max(1, f.ende - f.jetzt), x = (r: number) => eins((r - f.jetzt) / spanne) * 100;
        offen.style.left = `${x(Math.max(f.von, f.jetzt))}%`;
        offen.style.width = `${Math.max(3, x(f.bis + 1) - x(Math.max(f.von, f.jetzt)))}%`;
        schreiben(von, `Runde ${f.jetzt}`);
        schreiben(bis, `Ziel ${f.ende}`);
      } else { schreiben(von, ""); schreiben(bis, ""); }
      schreiben(satz, s.satz);
      klasse(satz, `az-sprit-satz ${s.ton}`);
      zeigen(satz, s.satz !== "" && wahr(o, "satz"));
    } };
  }

  private karteTeil(el: HTMLElement): TeilBild {
    const c = neu("canvas", "az-karte-bild"), leer = neu("p", "az-leer", "Die Karte entsteht nach deiner ersten gültigen Runde");
    el.append(c, leer);
    let autos: AnzeigeStand["autos"] = [];
    // Autos laufen zwischen zwei Ständen weiter: gezeigte Stelle nähert sich der gemeldeten, sonst springen sie zehnmal je Sekunde
    let gezeigt: number[] = [], gemalt = -Infinity, gemaltMit = "", grund: HTMLCanvasElement | null = null, grundFuer = "";
    return { el, stand: (s) => { if (gezeigt.length !== s.autos.length) gezeigt = s.autos.map((a) => a.a); autos = s.autos; }, bild: (jetzt) => {
      const k = this.karte, o = this.o("karte"), stand = `${this.auflage}|${k?.kurven?.length ?? 0}|${k ? k.x.length + k.x[1] : 0}`;
      zeigen(leer, !k);
      zeigen(c, Boolean(k));
      if (stand === gemaltMit && jetzt - gemalt < 95) return;
      const f = k ? flaeche(c) : null;
      if (!k || !f) return;
      gemalt = jetzt;
      gemaltMit = stand;
      const { g: schirmG, b, h } = f, rand = b * 0.08, w = b - 2 * rand, d = Number(o.drehen) || 0, dick = o.dicke === "fein" ? 0.7 : o.dicke === "dick" ? 1.5 : 1;
      const dreh = (p: { x: number; y: number }): [number, number] => { const [x, y] = d === 90 ? [1 - p.y, p.x] : d === 180 ? [1 - p.x, 1 - p.y] : d === 270 ? [p.y, 1 - p.x] : [p.x, p.y]; return [rand + x * w, rand + y * w]; };
      // Die Strecke selbst ändert sich nie: einmal malen, danach nur noch das fertige Bild hinlegen
      if (!grund || grundFuer !== stand || grund.width !== c.width || grund.height !== c.height) {
        grund = document.createElement("canvas");
        grund.width = c.width;
        grund.height = c.height;
        grundFuer = stand;
        const g = grund.getContext("2d");
        if (!g) return;
        g.scale(c.width / b, c.height / h);
      const pfad = new Path2D();
      k.x.forEach((x, i) => { const [px, py] = dreh({ x, y: k.y[i] }); if (i) pfad.lineTo(px, py); else pfad.moveTo(px, py); });
      pfad.closePath();
      g.lineJoin = "round";
      for (const [breite, farbe] of [[0.074, "rgba(0,0,0,.2)"], [0.056, "rgba(0,0,0,.34)"], [0.04, "rgba(8,11,18,.95)"], [0.026, mitDeckkraft(bildFarben().beruehrt, 0.9)], [0.019, "#f3f6fc"]] as const) { g.strokeStyle = farbe; g.lineWidth = b * breite * dick; g.stroke(pfad); }
      // Start und Ziel: kurzer Querstrich in der Aktionsfarbe
      const [sx, sy] = dreh(kartenPunkt(k, 0)), [nx, ny] = dreh(kartenPunkt(k, 0.004)), rx = ny - sy, ry = sx - nx, l = Math.hypot(rx, ry) || 1, q = b * 0.034 * dick;
      g.strokeStyle = bildFarben().aktion;
      g.lineWidth = b * 0.014;
      g.beginPath();
      g.moveTo(sx - (rx / l) * q, sy - (ry / l) * q);
      g.lineTo(sx + (rx / l) * q, sy + (ry / l) * q);
      g.stroke();
      g.textAlign = "center";
      g.textBaseline = "middle";
      if (wahr(o, "kurven")) for (const [a, name] of k.kurven ?? []) {
        const [x, y] = dreh(kartenPunkt(k, a)), dx = x - b / 2, dy = y - b / 2, e = Math.hypot(dx, dy) || 1;
        g.font = `600 ${b * 0.042}px ${ZIFFERN}`;
        g.fillStyle = "rgba(214,220,232,.85)";
        g.fillText(name, x - (dx / e) * b * 0.06, y - (dy / e) * b * 0.06);
      }
      }
      const g = schirmG;
      g.drawImage(grund, 0, 0, b, h);
      g.textAlign = "center";
      g.textBaseline = "middle";
      const welt = bildFarben(), mess = messfarben();
      const punkt = (a: AnzeigeStand["autos"][number], i: number) => {
        let u = a.a - gezeigt[i];
        u -= Math.round(u);
        gezeigt[i] = Math.abs(u) > 0.02 ? a.a : gezeigt[i] + u * 0.6;
        const [x, y] = dreh(kartenPunkt(k, gezeigt[i])), art = String(o.zeigt), r = b * (art === "punkte" ? (a.ich ? 0.028 : 0.019) : a.ich ? 0.04 : 0.032);
        if (a.ich) { const hof = g.createRadialGradient(x, y, r * 0.6, x, y, r * 2.3); hof.addColorStop(0, mitDeckkraft(mess.du, 0.6)); hof.addColorStop(1, mitDeckkraft(mess.du, 0)); g.fillStyle = hof; g.beginPath(); g.arc(x, y, r * 2.3, 0, Math.PI * 2); g.fill(); }
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fillStyle = a.ich ? mess.du : a.box ? "#5b616e" : a.klasseNr != null ? KLASSE[a.klasseNr % KLASSE.length] : a.runden > 0 ? mess.verlust : a.runden < 0 ? welt.beruehrt : "#e8ebf2";
        g.fill();
        g.lineWidth = b * 0.008;
        g.strokeStyle = "#07090d";
        g.stroke();
        const text = art === "platz" ? (a.platz != null ? String(a.platz) : "") : art === "nummer" ? a.nummer ?? "" : "";
        if (!text) return;
        g.fillStyle = a.box || (a.runden && a.klasseNr == null && !a.ich) ? "#ffffff" : "#07090d";
        g.font = `700 ${Math.round(r * (text.length > 2 ? 0.92 : 1.22))}px ${ZIFFERN}`;
        g.fillText(text, x, y + r * 0.08);
      };
      autos.forEach((a, i) => { if (!a.ich) punkt(a, i); });
      autos.forEach((a, i) => { if (a.ich) punkt(a, i); }); // du liegst immer oben
    } };
  }

  private neben(el: HTMLElement): TeilBild {
    const seite = (s: "links" | "rechts") => { const e = neu("div", `az-seite ${s}`), marke = neu("i"), text = neu("span"), meter = neu("b"); e.append(marke, text, meter); el.append(e); return { e, marke, text, meter }; };
    const l = seite("links"), r = seite("rechts");
    return { el, stand: ({ seite: s, seiteM: m }) => {
      const o = this.o("neben"), an = { l: s === 2 || s === 4 || s === 5, r: s === 3 || s === 4 || s === 6 };
      for (const [x, da, text] of [[l, an.l, s === 5 ? "2 links" : "links"], [r, an.r, s === 6 ? "2 rechts" : "rechts"]] as const) {
        klasse(x.e, `az-seite ${x === l ? "links" : "rechts"} ${String(o.form ?? "balken")}${da ? " an" : ""}`);
        schreiben(x.text, text);
        const zeigt = wahr(o, "meter") && m != null && da && !(an.l && an.r);
        zeigen(x.meter, zeigt);
        if (zeigt) schreiben(x.meter, Math.abs(m) < 0.75 ? "genau neben dir" : `${wegText(Math.round(Math.abs(m)))} ${m > 0 ? "vor" : "hinter"} dir`);
        // Die helle Stelle wandert mit: oben = vor dir, unten = hinter dir
        x.marke.style.setProperty("--lage", `${50 - Math.max(-1, Math.min(1, (m ?? 0) / 8)) * 40}%`);
      }
    } };
  }

  private bremse(el: HTMLElement): TeilBild {
    const text = neu("strong"), schiene = neu("div", "az-brems-schiene"), fuell = neu("i"), ampel = neu("div", "az-ampel"), lichter = Array.from({ length: 5 }, () => neu("i"));
    schiene.append(fuell);
    ampel.append(...lichter);
    el.append(text, schiene, ampel);
    let vorher = Infinity, seit = -Infinity;
    return { el, bild: (jetzt) => {
      const o = this.o("bremse"), ab = Number(o.ab ?? 200), p = this.probe, v = this.brems;
      zeigen(schiene, o.form === "balken");
      zeigen(ampel, o.form !== "balken");
      // zwischen zwei Stapeln mit dem gemessenen Tempo weiterrechnen (höchstens 0,15 s)
      const weiter = p ? (Math.max(0, Math.min(0.15, (jetzt - p.t) / 1000)) * (p.p.tempo ?? 0)) / (v?.laengeM ?? 1) : 0;
      const m = p && v && p.p.anteil != null && (p.p.tempo ?? 0) > 8 && jetzt - p.t < 1000 && !p.p.inBox ? bremsWeg(v, p.p.anteil + weiter) : null;
      if (m != null && vorher < 15 && m > vorher + 50) seit = jetzt; // gerade darüber gefahren
      vorher = m ?? Infinity;
      const jetztBremsen = jetzt - seit < 450, nah = m != null && m <= ab;
      el.classList.toggle("ruht", !jetztBremsen && !nah);
      el.classList.toggle("jetzt", jetztBremsen);
      el.classList.toggle("leer", !v && !jetztBremsen);
      const voll = jetztBremsen ? 5 : nah ? Math.min(5, 1 + Math.floor((1 - m / ab) * 5)) : 0;
      lichter.forEach((x, i) => klasse(x, i < voll ? "an" : ""));
      fuell.style.transform = `scaleX(${(jetztBremsen ? 1 : nah ? m / ab : 0).toFixed(3)})`;
      schreiben(text, jetztBremsen ? "Bremsen" : nah ? wegText(Math.max(0, Math.round(m / 5) * 5)) : v ? "Bremspunkt" : "Bremspunkt nach deiner ersten Runde");
    } };
  }

  private wetter(el: HTMLElement): TeilBild {
    const feld = (titel: string) => { const f = neu("div", "az-feld"), w = neu("strong", "", "–"); f.append(w, neu("span", "", titel)); el.append(f); return { f, w }; };
    const strecke = feld("Strecke"), luft = feld("Luft"), nass = feld("Fahrbahn"), regen = feld("Regen"), wind = feld("Wind"), pfeil = neu("i", "az-wind"), windText = neu("em");
    wind.w.replaceChildren(pfeil, windText);
    return { el, stand: ({ wetter: w }) => {
      const o = this.o("wetter");
      for (const [f, id, text] of [[strecke, "strecke", w.strecke], [luft, "luft", w.luft], [nass, "nass", w.nass], [regen, "regen", w.regen]] as const) { zeigen(f.f, wahr(o, id)); schreiben(f.w, text); }
      zeigen(wind.f, wahr(o, "wind"));
      schreiben(windText, w.wind || "–");
      zeigen(pfeil, w.windWinkel != null);
      if (w.windWinkel != null) pfeil.style.transform = `rotate(${Math.round((w.windWinkel * 180) / Math.PI + 180)}deg)`; // zeigt, wohin er dich drückt
    } };
  }

  private funkTeil(el: HTMLElement): TeilBild {
    const wellen = neu("div", "az-wellen"), wer = neu("b"), text = neu("p"), rechts = neu("div", "az-funk-text");
    wellen.append(neu("i"), neu("i"), neu("i"), neu("i"));
    rechts.append(wer, text);
    el.append(wellen, rechts);
    return { el, bild: (jetzt) => {
      const o = this.o("funk"), f = this.funk && jetzt < this.funk.seit + Number(o.dauer ?? 9) * 1000 ? this.funk : null;
      el.classList.toggle("ruht", !f);
      text.style.setProperty("-webkit-line-clamp", String(o.zeilen ?? 2));
      if (f) { schreiben(wer, f.name); schreiben(text, f.text); }
    } };
  }
}
const zeitKurz = (s: number): string => { const z = Math.round(s * 10), m = Math.floor(z / 600); return `${m}:${String(Math.floor((z % 600) / 10)).padStart(2, "0")},${z % 10}`; };

/** Farben, die die Anzeigen als CSS-Variablen brauchen (Farbsehen und Farbwelt) */
export function anzeigenFarben(schirm: HTMLElement): void {
  const f = messfarben(), w = bildFarben();
  for (const [name, wert] of Object.entries({
    "--az-gut": f.gewinn, "--az-schlecht": f.verlust, "--az-du": f.du, "--az-du-zart": mitDeckkraft(f.du, 0.26), "--az-du-aus": mitDeckkraft(f.du, 0.02),
    "--az-akzent": w.aktion, "--az-auf-akzent": w.aufAktion, "--az-blau": w.beruehrt, "--az-blau-zart": mitDeckkraft(w.beruehrt, 0.34), "--az-blau-hauch": mitDeckkraft(w.beruehrt, 0.2), "--az-ziffern": ZIFFERN,
  })) schirm.style.setProperty(name, wert);
}
