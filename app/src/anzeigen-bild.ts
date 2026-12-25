// Zeichnet die Anzeigen (anzeigen.ts) – dieselben in der Vorschau der App und im durchsichtigen Fenster über iRacing.
//  * Alle Texte per textContent: Fahrernamen kommen aus der Simulation und dürfen nichts ausführen.
//  * Was sich nicht geändert hat, wird nicht neu geschrieben; nur Pedale, Karte und Bremspunkt laufen je Bild mit.
//  * Farbe nie allein: Flagge, Sprit und Delta tragen immer auch ein Wort oder ein Zeichen.
import type { Probe } from "./typen.ts";
import { bremsWeg, kartenPunkt, platzAuf, type AnzeigeArt, type AnzeigeStand, type AutoZeile, type BremsVorlage, type Geltend, type KartenBild } from "./anzeigen.ts";
import { messfarben, mitDeckkraft } from "./farbsehen.ts";
import { bildFarben } from "./farbwelt.ts";
import { tempoFaktor, tempoName, wegText } from "./einheiten.ts";

const SPUR_S = 4;
/** Ab dieser Entfernung (m) zählt die Anzeige zum Bremspunkt herunter */
const BREMS_AB_M = 200;
const FUNK_S = 9;

const neu = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text = ""): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text) e.textContent = text;
  return e;
};
const schreiben = (e: HTMLElement, text: string) => { if (e.textContent !== text) e.textContent = text; };
const klasse = (e: HTMLElement, name: string) => { if (e.className !== name) e.className = name; };
const zeigen = (e: HTMLElement, an: boolean) => { if (e.hidden === an) e.hidden = !an; };

/** Zeichenfläche in Bildpunkten des Bildschirms; null, solange sie keine Größe hat */
function flaeche(c: HTMLCanvasElement): { g: CanvasRenderingContext2D; b: number; h: number } | null {
  const f = window.devicePixelRatio || 1, b = c.clientWidth, h = c.clientHeight;
  if (b < 2 || h < 2) return null;
  const w = Math.round(b * f), z = Math.round(h * f);
  if (c.width !== w || c.height !== z) { c.width = w; c.height = z; }
  const g = c.getContext("2d");
  if (!g) return null;
  g.setTransform(f, 0, 0, f, 0, 0);
  g.clearRect(0, 0, b, h);
  return { g, b, h };
}

/** Zeilen mit Autos (Umfeld und Rangliste) – Elemente werden wiederverwendet statt neu gebaut */
class AutoTafel {
  readonly wurzel = neu("div", "az-autos");
  private readonly zeilen: Array<{ z: HTMLElement; platz: HTMLElement; nummer: HTMLElement; name: HTMLElement; zusatz: HTMLElement; rating: HTMLElement; wert: HTMLElement }> = [];
  private readonly leer = neu("p", "az-leer");
  constructor(leer: string) { this.leer.textContent = leer; this.wurzel.append(this.leer); }
  setzen(liste: readonly AutoZeile[]): void {
    zeigen(this.leer, liste.length === 0);
    while (this.zeilen.length < liste.length) {
      const z = neu("div", "az-auto"), platz = neu("b", "az-platz"), nummer = neu("span", "az-nummer"), name = neu("span", "az-name"), zusatz = neu("i", "az-zusatz"), rating = neu("span", "az-rating"), wert = neu("strong", "az-wert");
      z.append(platz, nummer, name, zusatz, rating, wert);
      this.wurzel.append(z);
      this.zeilen.push({ z, platz, nummer, name, zusatz, rating, wert });
    }
    this.zeilen.forEach((e, i) => {
      const a = liste[i];
      zeigen(e.z, Boolean(a));
      if (!a) return;
      klasse(e.z, `az-auto${a.ich ? " ich" : ""}${a.box ? " box" : ""}`);
      schreiben(e.platz, a.platz != null ? String(a.platz) : "");
      schreiben(e.nummer, a.nummer ? `#${a.nummer}` : "");
      schreiben(e.name, a.name);
      const runden = a.runden > 0 ? `+${a.runden} R` : a.runden < 0 ? `−${-a.runden} R` : "";
      const zusatz = a.box ? "Box" : runden || a.klasse;
      schreiben(e.zusatz, zusatz);
      klasse(e.zusatz, `az-zusatz${!a.box && a.runden > 0 ? " vor" : !a.box && a.runden < 0 ? " zurueck" : ""}`);
      zeigen(e.zusatz, zusatz !== "");
      schreiben(e.rating, [a.rating, a.lizenz].filter(Boolean).join("  "));
      schreiben(e.wert, a.wert);
    });
  }
}

type TeilBild = { el: HTMLElement; stand?: (s: AnzeigeStand) => void; bild?: (jetzt: number) => void };

export class AnzeigenBild {
  private readonly teile = new Map<AnzeigeArt, TeilBild>();
  private liste: Geltend[] = [];
  private b = 0;
  private h = 0;
  private letzter: AnzeigeStand | null = null;
  private brems: BremsVorlage | null = null;
  private karte: KartenBild | null = null;
  private pfad: { b: number; k: KartenBild; p: Path2D } | null = null;
  /** Gas, Bremse der letzten Sekunden mit der Uhrzeit ihrer Ankunft */
  private spur: Array<{ t: number; g: number; b: number }> = [];
  private probe: { p: Probe; t: number } | null = null;
  private funk: { bis: number; name: string; text: string } | null = null;

  constructor(private readonly schirm: HTMLElement) {
    schirm.classList.add("az-schirm");
  }

  element(art: AnzeigeArt): HTMLElement | null { return this.teile.get(art)?.el ?? null; }

  groesse(b: number, h: number): void {
    if (b === this.b && h === this.h) return;
    this.b = b;
    this.h = h;
    this.plaetze();
  }
  anordnen(liste: readonly Geltend[], deckkraft: number): void {
    this.liste = [...liste];
    this.schirm.style.setProperty("--az-deck", String(deckkraft));
    const an = new Set(liste.map((g) => g.art));
    for (const [art, t] of this.teile) if (!an.has(art)) { t.el.remove(); this.teile.delete(art); }
    for (const g of liste) {
      if (this.teile.has(g.art)) continue;
      const t = this.bauen(g.art);
      t.el.dataset.anzeige = g.art;
      this.teile.set(g.art, t);
      this.schirm.append(t.el);
      if (this.letzter) t.stand?.(this.letzter);
    }
    this.plaetze();
  }
  private plaetze(): void {
    if (!this.b || !this.h) return;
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
  karteSetzen(k: KartenBild | null): void { this.karte = k; }
  funkSetzen(name: string, text: string, jetzt: number): void { this.funk = text ? { name, text, bis: jetzt + FUNK_S * 1000 } : null; }
  standSetzen(s: AnzeigeStand): void {
    this.letzter = s;
    for (const t of this.teile.values()) t.stand?.(s);
  }
  /** Messpunkte eines Stapels gleichmäßig auf die Zeit seit dem letzten verteilen – so läuft die Spur ohne Stufen */
  probenDa(liste: readonly Probe[], jetzt: number): void {
    const n = liste.length;
    liste.forEach((p, i) => this.spur.push({ t: jetzt - ((n - 1 - i) * 1000) / 60, g: p.gas ?? 0, b: p.bremse ?? 0 }));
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

  private bauen(art: AnzeigeArt): TeilBild {
    const el = neu("section", `az az-${art}`);
    switch (art) {
      case "abstand": {
        const t = new AutoTafel("Kein Auto in der Nähe");
        el.append(t.wurzel);
        return { el, stand: (s) => t.setzen(s.umfeld) };
      }
      case "rangliste": {
        const t = new AutoTafel("Noch keine Wertung");
        el.append(t.wurzel);
        return { el, stand: (s) => t.setzen(s.rang) };
      }
      case "delta": return this.delta(el);
      case "pedale": return this.pedale(el);
      case "rennen": return this.rennen(el);
      case "sprit": return this.sprit(el);
      case "karte": return this.karteTeil(el);
      case "neben": return this.neben(el);
      case "bremse": return this.bremse(el);
      case "wetter": return this.wetter(el);
      case "funk": return this.funkTeil(el);
    }
  }

  private delta(el: HTMLElement): TeilBild {
    const zahl = neu("strong", "az-delta-zahl", "–"), balken = neu("div", "az-delta-balken"), fuell = neu("i"), unten = neu("div", "az-delta-unten"), links = neu("span"), rechts = neu("span");
    balken.append(fuell);
    unten.append(links, rechts);
    el.append(zahl, balken, unten);
    return { el, stand: ({ delta: d }) => {
      const w = d.wert, art = w == null || Math.abs(w) < 0.005 ? "" : w > 0 ? "langsamer" : "schneller", f = messfarben();
      schreiben(zahl, w == null ? "–" : `${w > 0.004 ? "+" : w < -0.004 ? "−" : "±"}${Math.abs(w).toFixed(2).replace(".", ",")}`);
      const farbe = art === "langsamer" ? f.verlust : art === "schneller" ? f.gewinn : "";
      zahl.style.color = farbe;
      fuell.style.background = farbe;
      // Mitte = gleich schnell, volle Breite = eine Sekunde; langsamer nach rechts, schneller nach links
      const a = w == null ? 0 : Math.max(-1, Math.min(1, w));
      fuell.style.transform = `translateX(${a < 0 ? -100 : 0}%) scaleX(${Math.abs(a).toFixed(3)})`;
      fuell.style.transformOrigin = a < 0 ? "right center" : "left center";
      schreiben(links, d.hinweis || d.gegen);
      klasse(links, d.hinweis ? "warn" : "");
      schreiben(rechts, d.ziel || d.laufend);
    } };
  }

  private pedale(el: HTMLElement): TeilBild {
    const c = neu("canvas", "az-spur"), rechts = neu("div", "az-gang"), gang = neu("strong", "", "–"), tempo = neu("span"), abs = neu("i", "az-abs", "ABS");
    rechts.append(gang, tempo, abs);
    el.append(c, rechts);
    return { el, bild: (jetzt) => {
      const p = this.probe && jetzt - this.probe.t < 2000 ? this.probe.p : null;
      schreiben(gang, p?.gang == null ? "–" : p.gang === 0 ? "N" : p.gang < 0 ? "R" : String(p.gang));
      schreiben(tempo, p?.tempo != null ? `${Math.round(p.tempo * tempoFaktor())} ${tempoName()}` : "");
      zeigen(abs, p?.absGreift === true);
      const f = flaeche(c);
      if (!f) return;
      const { g, b, h } = f, farbe = messfarben(), rand = Math.max(1, h * 0.03), breit = b - h * 0.34, hoehe = h - 2 * rand;
      g.strokeStyle = "rgba(255,255,255,.12)";
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(0, Math.round(h / 2) + 0.5);
      g.lineTo(breit, Math.round(h / 2) + 0.5);
      g.stroke();
      const ende = jetzt - 50; // ein Stapel Vorlauf: so ruckelt nichts
      const linie = (was: "g" | "b", hex: string) => {
        g.beginPath();
        let erster = true, x = 0;
        for (const q of this.spur) {
          x = breit - ((ende - q.t) / (SPUR_S * 1000)) * breit;
          if (x < 0) continue;
          if (x > breit) break;
          const y = rand + (1 - Math.max(0, Math.min(1, q[was]))) * hoehe;
          if (erster) { g.moveTo(x, y); erster = false; } else g.lineTo(x, y);
        }
        if (erster) return;
        g.strokeStyle = hex;
        g.lineWidth = Math.max(1.5, h * 0.026);
        g.lineJoin = "round";
        g.stroke();
      };
      linie("g", farbe.gas);
      linie("b", farbe.bremse);
      // Balken mit dem Stand von jetzt: links Bremse, rechts Gas – wie die Pedale im Auto
      const bb = h * 0.12;
      ([[breit + h * 0.07, p?.bremse ?? 0, farbe.bremse], [breit + h * 0.22, p?.gas ?? 0, farbe.gas]] as const).forEach(([x, w, hex]) => {
        g.fillStyle = "rgba(255,255,255,.1)";
        g.fillRect(x, rand, bb, hoehe);
        g.fillStyle = hex;
        const y = Math.max(0, Math.min(1, w)) * hoehe;
        g.fillRect(x, rand + hoehe - y, bb, y);
      });
    } };
  }

  private rennen(el: HTMLElement): TeilBild {
    const feld = (titel: string) => { const f = neu("div", "az-feld"), w = neu("strong", "", "–"), t = neu("span", "", titel); f.append(w, t); el.append(f); return { f, w, t }; };
    const platz = feld("Platz"), runde = feld("Runde"), rest = feld("Rest"), x = feld("Vorfälle"), flagge = neu("div", "az-flagge");
    el.append(flagge);
    return { el, stand: ({ rennen: r }) => {
      schreiben(platz.w, r.platz || "–");
      schreiben(platz.t, r.von || "Platz");
      schreiben(runde.w, r.runde || "–");
      schreiben(rest.w, r.rest);
      zeigen(rest.f, r.rest !== "");
      schreiben(x.w, r.x);
      klasse(x.w, r.xTon === "warn" ? "warn" : "");
      zeigen(x.f, r.x !== "" && !r.flagge);
      zeigen(flagge, Boolean(r.flagge));
      if (r.flagge) { klasse(flagge, `az-flagge ${r.flagge.art}`); schreiben(flagge, r.flagge.text); }
    } };
  }

  private sprit(el: HTMLElement): TeilBild {
    const oben = neu("div", "az-sprit-oben"), menge = neu("strong", "", "–"), runden = neu("b"), je = neu("span", "az-sprit-je"), satz = neu("p", "az-sprit-satz");
    oben.append(menge, runden);
    el.append(oben, je, satz);
    return { el, stand: ({ sprit: s }) => {
      schreiben(menge, s.menge);
      schreiben(runden, s.runden);
      schreiben(je, s.je);
      schreiben(satz, s.satz);
      klasse(satz, `az-sprit-satz ${s.ton}`);
      zeigen(satz, s.satz !== "");
    } };
  }

  private karteTeil(el: HTMLElement): TeilBild {
    const c = neu("canvas", "az-karte-bild"), leer = neu("p", "az-leer", "Die Karte entsteht nach deiner ersten gültigen Runde");
    el.append(c, leer);
    let autos: AnzeigeStand["autos"] = [];
    // Autos laufen zwischen zwei Ständen weiter: gezeigte Stelle nähert sich der gemeldeten, sonst springen sie zehnmal je Sekunde
    let gezeigt: number[] = [];
    return { el, stand: (s) => { if (gezeigt.length !== s.autos.length) gezeigt = s.autos.map((a) => a.a); autos = s.autos; }, bild: () => {
      const k = this.karte;
      zeigen(leer, !k);
      zeigen(c, Boolean(k));
      const f = k ? flaeche(c) : null;
      if (!k || !f) return;
      const { g, b } = f, rand = b * 0.07, w = b - 2 * rand;
      if (this.pfad?.k !== k || this.pfad.b !== b) {
        const p = new Path2D();
        k.x.forEach((x, i) => (i ? p.lineTo(rand + x * w, rand + k.y[i] * w) : p.moveTo(rand + x * w, rand + k.y[i] * w)));
        p.closePath();
        this.pfad = { b, k, p };
      }
      g.lineJoin = "round";
      g.strokeStyle = "rgba(0,0,0,.55)";
      g.lineWidth = b * 0.034;
      g.stroke(this.pfad.p);
      g.strokeStyle = "rgba(255,255,255,.82)";
      g.lineWidth = b * 0.014;
      g.stroke(this.pfad.p);
      const start = kartenPunkt(k, 0), danach = kartenPunkt(k, 0.004), rx = danach.y - start.y, ry = start.x - danach.x, l = Math.hypot(rx, ry) || 1, q = b * 0.03;
      g.strokeStyle = "#ffffff";
      g.lineWidth = b * 0.012;
      g.beginPath();
      g.moveTo(rand + start.x * w - (rx / l) * q, rand + start.y * w - (ry / l) * q);
      g.lineTo(rand + start.x * w + (rx / l) * q, rand + start.y * w + (ry / l) * q);
      g.stroke();
      const welt = bildFarben(), du = messfarben().du;
      const punkt = (a: AnzeigeStand["autos"][number], i: number) => {
        let d = a.a - gezeigt[i];
        d -= Math.round(d);
        gezeigt[i] = Math.abs(d) > 0.02 ? a.a : gezeigt[i] + d * 0.25;
        const p = kartenPunkt(k, gezeigt[i]), x = rand + p.x * w, y = rand + p.y * w, r = b * (a.ich ? 0.036 : 0.028);
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fillStyle = a.ich ? du : a.box ? "#5b616e" : a.runden > 0 ? messfarben().verlust : a.runden < 0 ? welt.beruehrt : "#e8ebf2";
        g.fill();
        g.lineWidth = b * 0.008;
        g.strokeStyle = "#07090d";
        g.stroke();
        if (a.platz != null) {
          g.fillStyle = a.box || a.runden ? "#ffffff" : "#07090d";
          g.font = `700 ${Math.round(r * 1.15)}px "Segoe UI", sans-serif`;
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.fillText(String(a.platz), x, y + r * 0.06);
        }
      };
      autos.forEach((a, i) => { if (!a.ich) punkt(a, i); });
      autos.forEach((a, i) => { if (a.ich) punkt(a, i); }); // du liegst immer oben
    } };
  }

  private neben(el: HTMLElement): TeilBild {
    const l = neu("div", "az-seite links"), r = neu("div", "az-seite rechts"), lt = neu("span"), rt = neu("span");
    l.append(neu("i"), lt);
    r.append(rt, neu("i"));
    el.append(l, r);
    return { el, stand: ({ seite: s }) => {
      l.classList.toggle("an", s === 2 || s === 4 || s === 5);
      r.classList.toggle("an", s === 3 || s === 4 || s === 6);
      schreiben(lt, s === 5 ? "2 links" : "links");
      schreiben(rt, s === 6 ? "2 rechts" : "rechts");
    } };
  }

  private bremse(el: HTMLElement): TeilBild {
    const text = neu("strong"), schiene = neu("div", "az-brems-schiene"), fuell = neu("i");
    schiene.append(fuell);
    el.append(text, schiene);
    let vorher = Infinity, seit = -Infinity;
    return { el, bild: (jetzt) => {
      const p = this.probe, v = this.brems;
      // zwischen zwei Stapeln mit dem gemessenen Tempo weiterrechnen (höchstens 0,15 s)
      const weiter = p ? (Math.max(0, Math.min(0.15, (jetzt - p.t) / 1000)) * (p.p.tempo ?? 0)) / (v?.laengeM ?? 1) : 0;
      const m = p && v && p.p.anteil != null && (p.p.tempo ?? 0) > 8 && jetzt - p.t < 1000 && !p.p.inBox ? bremsWeg(v, p.p.anteil + weiter) : null;
      if (m != null && vorher < 15 && m > vorher + 50) seit = jetzt; // gerade darüber gefahren
      vorher = m ?? Infinity;
      const jetztBremsen = jetzt - seit < 450, nah = m != null && m <= BREMS_AB_M;
      el.classList.toggle("ruht", !jetztBremsen && !nah);
      el.classList.toggle("jetzt", jetztBremsen);
      if (jetztBremsen) { schreiben(text, "Bremsen"); fuell.style.transform = "scaleX(1)"; }
      else if (nah) {
        schreiben(text, wegText(Math.max(0, Math.round(m / 5) * 5)));
        fuell.style.transform = `scaleX(${(m / BREMS_AB_M).toFixed(3)})`;
      } else schreiben(text, v ? "Bremspunkt" : "Bremspunkt nach deiner ersten Runde");
    } };
  }

  private wetter(el: HTMLElement): TeilBild {
    const feld = (titel: string) => { const f = neu("div", "az-feld"), w = neu("strong", "", "–"); f.append(w, neu("span", "", titel)); el.append(f); return w; };
    const strecke = feld("Strecke"), luft = feld("Luft"), nass = feld("Fahrbahn"), regen = feld("Regen");
    return { el, stand: ({ wetter: w }) => { schreiben(strecke, w.strecke); schreiben(luft, w.luft); schreiben(nass, w.nass); schreiben(regen, w.regen); } };
  }

  private funkTeil(el: HTMLElement): TeilBild {
    const wer = neu("b"), text = neu("p");
    el.append(wer, text);
    return { el, bild: (jetzt) => {
      const f = this.funk && jetzt < this.funk.bis ? this.funk : null;
      el.classList.toggle("ruht", !f);
      if (f) { schreiben(wer, f.name); schreiben(text, f.text); }
    } };
  }
}

/** Farben, die die Anzeigen als CSS-Variablen brauchen (Farbsehen und Farbwelt) */
export function anzeigenFarben(schirm: HTMLElement): void {
  const f = messfarben(), w = bildFarben();
  for (const [name, wert] of Object.entries({ "--az-gut": f.gewinn, "--az-schlecht": f.verlust, "--az-du": f.du, "--az-du-zart": mitDeckkraft(f.du, 0.16), "--az-akzent": w.aktion, "--az-blau": w.beruehrt })) schirm.style.setProperty(name, wert);
}
