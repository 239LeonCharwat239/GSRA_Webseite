// Tipps-Spalte in der großen 3D-Ansicht (Wunsch 04.12.: „links für die jeweilige Kurve, wo man gerade ist, was man
// hätte besser machen können“ – und „ist Kurve 4 erledigt, springt er auf Kurve 5“). Aufbau seit 05.12. („bessere
// Struktur, kein schwarzer Bereich unten links“): oben die Kurvenkarte (gewählte Kurve fest, sonst die, in der das Auto
// gerade ist) mit 3D-Bild, Einfahrt/Ausgang, drei festen Zeilen (Bremsen, Scheitel, Vollgas), Ursachen und Tipp; darunter
// alle Kurven als Balkenliste, die den Rest der Höhe füllt; unten die Bilanz. Neu gebaut wird nur, wenn sich etwas ändert.
import { kurveKurz, kurveText, zahl, type Befund, type Kurve } from "./analyse.ts";
import { BLICK_NULL, gestenEinrichten, type Blick } from "./blick-steuerung.ts";
import type { Verhalten } from "./fahrverhalten.ts";
import { poleKasten } from "./abo.ts";
import { tempoName, tempoText, tempoWert, wegName, wegText, wegWert } from "./einheiten.ts";
import { begriffFuer, verhaltenMerkmale, verhaltenTitel, verhaltenWas, verhindern } from "./fahrverhalten-erklaert.ts";

const neu = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text?: string) => {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
};

const SPUERBAR = 0.02; // Sekunden: darunter „etwa gleich“

/** Zoom der kleinen 3D-Ansicht: 0,5× (weiter weg) bis 4× (ganz nah) */
export const tippZoomBegrenzen = (z: number) => (Number.isFinite(z) ? Math.round(Math.max(0.5, Math.min(4, z)) * 1000) / 1000 : 1);
function zoomLaden(): number {
  try {
    const w = Number(localStorage.getItem("gsra_tipp_zoom"));
    return w > 0 ? tippZoomBegrenzen(w) : 1;
  } catch {
    return 1;
  }
}

/** Kurve an der Stelle (drin) oder die nächste in Fahrtrichtung */
export function kurveBei(kurven: Kurve[], stelle: number): { kurve: Kurve; drin: boolean } | null {
  if (!kurven.length) return null;
  const drin = kurven.find((k) => stelle >= k.start && stelle <= k.ende);
  if (drin) return { kurve: drin, drin: true };
  const naechste = kurven.filter((k) => k.start > stelle).sort((a, b) => a.start - b.start)[0] ?? [...kurven].sort((a, b) => a.start - b.start)[0];
  return { kurve: naechste, drin: false };
}

export function zeitText(verlust: number): { text: string; art: "verlust" | "gewinn" | "" } {
  if (verlust > SPUERBAR) return { text: `+${zahl(verlust, 2)} s`, art: "verlust" };
  if (verlust < -SPUERBAR) return { text: `−${zahl(-verlust, 2)} s`, art: "gewinn" };
  return { text: "±0", art: "" };
}

/** Die drei Kennzahlen einer Kurve in Worten (nur, was spürbar ist); schlecht = kostet Zeit */
export function kennzahlen(b: Befund): Array<{ text: string; schlecht: boolean }> {
  const out: Array<{ text: string; schlecht: boolean }> = [];
  if (b.bremsDiffM != null && Math.abs(b.bremsDiffM) >= 3) {
    out.push({ text: `Bremsen ${wegText(Math.abs(b.bremsDiffM))} ${b.bremsDiffM > 0 ? "früher" : "später"}`, schlecht: b.bremsDiffM > 0 });
  }
  if (Math.abs(b.scheitelDiffKmh) >= 1) {
    out.push({ text: `Scheitel ${tempoText(Math.abs(b.scheitelDiffKmh))} ${b.scheitelDiffKmh < 0 ? "langsamer" : "schneller"}`, schlecht: b.scheitelDiffKmh < 0 });
  }
  if (b.gasDiffM != null && Math.abs(b.gasDiffM) >= 3) {
    out.push({ text: `Vollgas ${wegText(Math.abs(b.gasDiffM))} ${b.gasDiffM > 0 ? "später" : "früher"}`, schlecht: b.gasDiffM > 0 });
  }
  return out;
}

// in der gewählten Einheit (Meter/Fuß, km/h/mph); kleine Werte mit einer Nachkommastelle
const meter = (x: number) => { const w = wegWert(x); return w < 10 ? `${zahl(w, 1)} ${wegName()}` : wegText(x); };
const kmh = (x: number) => { const w = tempoWert(x); return w < 10 ? `${zahl(w, 1)} ${tempoName()}` : tempoText(x); };

/** Die drei festen Zeilen der Kurvenkarte (Wunsch 05.12.: „bessere Struktur“) – immer alle drei, damit nichts springt.
 *  art: schlecht = kostet Zeit, gut = bringt Zeit, "" = gleich/unbekannt */
export function werte(b: Befund): Array<{ name: string; text: string; art: "schlecht" | "gut" | "" }> {
  const art = (x: number, grenze: number, schlechtWennPositiv: boolean) =>
    Math.abs(x) < grenze ? "" : (x > 0) === schlechtWennPositiv ? "schlecht" : "gut";
  const br = b.bremsDiffM;
  const ga = b.gasDiffM;
  const sc = b.scheitelDiffKmh;
  return [
    { name: "Bremsen", text: br == null ? "–" : Math.abs(br) < 1 ? "gleich" : `${meter(Math.abs(br))} ${br > 0 ? "früher" : "später"}`,
      art: br == null ? "" : art(br, 3, true) },
    { name: "Scheitel", text: !Number.isFinite(sc) ? "–" : Math.abs(sc) < 0.5 ? "gleich" : `${kmh(Math.abs(sc))} ${sc < 0 ? "langsamer" : "schneller"}`,
      art: Number.isFinite(sc) ? art(sc, 1, false) : "" },
    { name: "Vollgas", text: ga == null ? "–" : Math.abs(ga) < 1 ? "gleich" : `${meter(Math.abs(ga))} ${ga > 0 ? "später" : "früher"}`,
      art: ga == null ? "" : art(ga, 3, true) },
  ];
}

/** Bilanz unten in der Spalte: Abstand, was in den Kurven liegt und was ohne die Verluste möglich wäre */
export function bilanz(alle: Befund[], zeiten: { ref: number; du: number } | null) {
  const verloren = alle.reduce((s, b) => s + Math.max(0, b.verlust), 0);
  const gewonnen = alle.reduce((s, b) => s + Math.min(0, b.verlust), 0);
  const ok = !!zeiten && Number.isFinite(zeiten.du) && zeiten.du > 0 && Number.isFinite(zeiten.ref) && zeiten.ref > 0;
  return {
    abstand: ok ? zeiten!.du - zeiten!.ref : null,
    verloren,
    gewonnen,
    moeglich: ok ? Math.max(0, zeiten!.du - verloren) : null,
  };
}

/** Rundenzeit in Hundertsteln („1:23,45“) */
export function rundeText(s: number): string {
  if (!Number.isFinite(s) || s <= 0) return "–";
  const h = Math.round(s * 100);
  const m = Math.floor(h / 6000);
  const rest = (h - m * 6000) / 100;
  return `${m}:${rest.toFixed(2).padStart(5, "0").replace(".", ",")}`;
}

export class TippSpalte {
  private schluessel = "";
  private el: HTMLElement;
  private waehlen: (k: Kurve) => void;
  /** kleine 3D-Ansicht der Kurve (Wunsch 04.12.) – ein festes Bild, das in die jeweils aktuelle Karte wandert */
  readonly bild3d: HTMLCanvasElement;
  /** Kurve, die gerade oben steht (für die kleine 3D-Ansicht) */
  kurve: Kurve | null = null;
  /** Zoom der kleinen 3D-Ansicht (> 1 = näher; Wunsch 05.12.: Mausrad, zwei Finger, Touchpad) – gemerkt auf diesem Gerät */
  zoom = zoomLaden();
  /** Zoom oder Blick geändert → neu zeichnen */
  onZoom: (() => void) | null = null;
  /** frei gedreht/verschoben (Wunsch 06.12.) – bei der nächsten Kurve wieder gerade */
  blick: Blick = BLICK_NULL;
  /** Meter je Pixel im letzten Bild (setzt main.ts nach dem Zeichnen) */
  massstab = 0.1;
  /** Begriff im Nachschlagewerk aufschlagen (Kennung) */
  onBegriff: ((id: string) => void) | null = null;
  /** Pole-Abo (Wunsch 07.12.): ohne nur Zeiten je Kurve – Rat, Werte und Unter-/Übersteuern gibt es im Pole-Abo */
  pole: () => boolean = () => true;
  /** Weg zur Mitgliedschaft */
  onAbo: (() => void) | null = null;
  /** beim nächsten Zeigen neu aufbauen (z. B. Abo geändert) */
  neuZeigen() {
    this.schluessel = "";
  }
  constructor(el: HTMLElement, waehlen: (k: Kurve) => void) {
    this.el = el;
    this.waehlen = waehlen;
    this.bild3d = document.createElement("canvas");
    this.bild3d.className = "tipp-3d";
    this.bild3d.title = "Ziehen: drehen · Shift- oder Rechts-Ziehen: verschieben · Mausrad/zwei Finger: zoomen · Doppelklick: zurück";
    this.bild3d.setAttribute("aria-label", "Die Kurve von schräg oben mit Referenz und dir – drehbar, verschiebbar und zoombar");
    const setzen = (z: number) => {
      const neu = tippZoomBegrenzen(z);
      if (neu === this.zoom) return;
      this.zoom = neu;
      try {
        localStorage.setItem("gsra_tipp_zoom", String(neu));
      } catch {
        /* privater Modus */
      }
      this.onZoom?.();
    };
    const c = this.bild3d;
    c.addEventListener("wheel", (e) => {
      e.preventDefault();
      const zeile = e.deltaMode === 1 ? 16 : 1;
      // Touchpad-Spreizen kommt als Strg + Rad (fein), das Mausrad grob
      setzen(this.zoom * Math.exp(-e.deltaY * zeile * (e.ctrlKey ? 0.01 : 0.0015)));
    }, { passive: false });
    c.addEventListener("dblclick", () => {
      this.blick = BLICK_NULL;
      if (this.zoom === 1) this.onZoom?.();
      else setzen(1);
    });
    // Wunsch 06.12.: frei drehen und verschieben (Zoom mit zwei Fingern wie bisher)
    gestenEinrichten(c, {
      blick: () => this.blick,
      setzen: (b) => {
        this.blick = b;
        this.onZoom?.();
      },
      massstab: () => this.massstab,
      zoomen: (f) => setzen(this.zoom * f),
    });
  }

  leeren() {
    this.schluessel = "";
    this.kurve = null;
    this.el.replaceChildren();
  }

  /** paar = Kennung des Rundenpaars (neu gewählt → neu bauen). gewaehlt = „Eine Kurve“ ist an: genau diese Kurve bleibt
   *  stehen (Wunsch 05.12.: „ich klicke drauf und komme erst noch auf eine ganz andere Kurve“ – der Vorlauf vor dem Bremsen
   *  lag oft noch in der Kurve davor). zeiten = Rundenzeiten für die Bilanz unten. */
  zeigen(paar: string, alle: Befund[], stelle: number, zusammenfassung: string, gewaehlt: Kurve | null = null,
    zeiten: { ref: number; du: number } | null = null, verhalten: Verhalten[] = []) {
    const fest = gewaehlt && alle.some((b) => b.kurve.nr === gewaehlt.nr) ? alle.find((b) => b.kurve.nr === gewaehlt.nr)!.kurve : null;
    const lage = fest ? { kurve: fest, drin: stelle >= fest.start && stelle <= fest.ende } : kurveBei(alle.map((b) => b.kurve), stelle);
    const schluessel = `${paar}|${lage?.kurve.nr ?? "-"}|${fest ? "f" : lage?.drin ? 1 : 0}|${zeiten?.ref ?? ""}|${zeiten?.du ?? ""}|${zusammenfassung.length}|${verhalten.length}|${this.pole() ? "p" : "-"}`;
    if ((lage?.kurve.nr ?? null) !== (this.kurve?.nr ?? null)) this.blick = BLICK_NULL; // neue Kurve: Blick wieder gerade
    this.kurve = lage?.kurve ?? null;
    if (schluessel === this.schluessel) return;
    this.schluessel = schluessel;
    const sortiert = [...alle].sort((p, q) => p.kurve.start - q.kurve.start);
    const teile: HTMLElement[] = [];
    if (lage) {
      const karte = this.karte(lage.kurve, fest ? "Gewählte Kurve" : lage.drin ? "Jetzt" : "Gleich", alle.find((x) => x.kurve === lage.kurve));
      // Unter-/Übersteuern in dieser Kurve (Wunsch 06.12.: „nur auf der Startseite“ – jetzt auch hier, ohne zu scrollen):
      // was passiert ist, die zwei wichtigsten Schritte dagegen und der Begriff im Nachschlagewerk
      const vh = verhalten.find((v) => v.kurve.nr === lage.kurve.nr);
      if (vh && this.pole()) karte.append(this.verhaltenBlock(vh, alle.find((x) => x.kurve === lage.kurve)));
      teile.push(karte);
    }
    if (alle.length) teile.push(this.liste(sortiert, lage?.kurve ?? null, verhalten));
    const bi = bilanz(alle, zeiten);
    if (alle.length) {
      const box = neu("section", "tipp-bilanz");
      const zeile = (name: string, wert: string, klasse = "", titel = "") => {
        const z = neu("div", `bilanz-zeile ${klasse}`.trim());
        if (titel) z.title = titel;
        z.append(neu("span", "", name), neu("strong", "", wert));
        box.append(z);
      };
      if (bi.abstand != null) {
        const a = zeitText(bi.abstand);
        zeile("Abstand zur Referenz", a.art ? a.text : "±0,00 s", a.art);
      }
      zeile("In Kurven verloren", bi.verloren > 0.005 ? `+${zahl(bi.verloren, 2)} s` : "0,00 s", bi.verloren > 0.005 ? "verlust" : "");
      if (bi.gewonnen < -0.005) zeile("In Kurven gewonnen", `−${zahl(-bi.gewonnen, 2)} s`, "gewinn");
      if (bi.moeglich != null && bi.verloren > 0.005) {
        zeile("Möglich", rundeText(bi.moeglich), "moeglich",
          "Deine Runde ohne die Verluste in den Kurven – überall mindestens so gut wie die Referenz, wo du schon schneller bist, bleibt es so");
      }
      teile.push(box);
    }
    if (zusammenfassung) teile.push(neu("p", "zusammenfassung-klein", zusammenfassung));
    this.el.replaceChildren(...teile);
  }

  /** Unter-/Übersteuern kompakt: Art und Phase, ein Satz, zwei Schritte, Verweis ins Nachschlagewerk */
  private verhaltenBlock(vh: Verhalten, b: Befund | undefined): HTMLElement {
    const box = neu("section", "tipp-verhalten");
    const kopf = neu("div", "tipp-verhalten-kopf");
    kopf.append(neu("span", `t-art ${vh.art}`, verhaltenTitel(vh)), neu("small", "", verhaltenMerkmale(vh)));
    box.append(kopf, neu("p", "", verhaltenWas(vh)));
    const ol = neu("ol");
    for (const s of verhindern(vh, b).slice(0, 2)) ol.append(neu("li", "", s));
    box.append(neu("strong", "tipp-verhalten-titel", "So verhinderst du es"), ol);
    const begriff = begriffFuer(vh);
    const link = neu("button", "link-knopf begriff-link", `${begriff.name} im Nachschlagewerk ›`);
    link.type = "button";
    link.title = "Was das genau ist – im Nachschlagewerk";
    link.addEventListener("click", () => this.onBegriff?.(begriff.id));
    box.append(link);
    return box;
  }

  /** Kurvenkarte: Kopf, kleine 3D-Ansicht, Einfahrt/Ausgang, drei feste Zeilen, Ursachen und Tipp */
  private karte(kurve: Kurve, wann: string, b: Befund | undefined): HTMLElement {
    const z = zeitText(b?.verlust ?? 0);
    const karte = neu("section", `tipp-jetzt ${z.art}`);
    const kopf = neu("div", "tipp-kopf");
    kopf.append(neu("span", "tipp-wann", wann), neu("strong", "", kurveText(kurve)), neu("span", `tipp-zeit ${z.art}`, z.art ? z.text : "±0"));
    karte.append(kopf, this.bild3d);
    if (!b) return karte;
    // wo die Zeit liegt: bis zum Scheitel (Bremsen, Einlenken) oder danach (Herausbeschleunigen)
    const teile = neu("div", "tipp-teile");
    for (const [name, hilfe, wert] of [["Einfahrt", "Bremsen bis Scheitel", b.einfahrt], ["Ausgang", "Scheitel bis Kurvenende", b.ausfahrt]] as const) {
      const t = zeitText(wert);
      const zelle = neu("div", `tipp-teil ${t.art}`);
      zelle.title = hilfe;
      zelle.append(neu("span", "", name), neu("strong", "", t.art ? t.text : "±0"));
      teile.append(zelle);
    }
    karte.append(teile);
    if (!this.pole()) {
      karte.append(poleKasten("Was du hier anders machst (Bremspunkt, Scheiteltempo, Gas) und ob das Auto schiebt oder das Heck kommt.", () => this.onAbo?.(), true));
      return karte;
    }
    const dl = neu("dl", "tipp-werte");
    for (const w of werte(b)) {
      const zeile = neu("div", w.art);
      zeile.append(neu("dt", "", w.name), neu("dd", "", w.text));
      dl.append(zeile);
    }
    karte.append(dl);
    if (z.art === "verlust") {
      // Bremsen/Scheitel/Vollgas stehen schon in den drei Zeilen – hier nur, was dort nicht steht („später gebremst,
      // aber langsamer durch“)
      const mehr = b.ursachen.filter((u) => u.includes(" aber "));
      if (mehr.length) {
        const ul = neu("ul");
        for (const u of mehr.slice(0, 2)) ul.append(neu("li", "", u.charAt(0).toUpperCase() + u.slice(1)));
        karte.append(ul);
      }
      karte.append(neu("p", "tipp-rat", b.tipp));
    } else if (z.art === "gewinn") {
      karte.append(neu("p", "", "Hier bist du schneller als die Referenz – genau so weitermachen."));
    } else {
      karte.append(neu("p", "", "Hier liegt kaum Zeit – Linie und Pedale passen zur Referenz."));
    }
    return karte;
  }

  /** Alle Kurven als Liste mit Balken (rot = verloren, grün = gewonnen) – füllt den Rest der Spalte */
  private liste(sortiert: Befund[], aktuell: Kurve | null, verhalten: Verhalten[] = []): HTMLElement {
    const box = neu("section", "tipp-liste");
    const kopf = neu("div", "tipp-liste-kopf");
    kopf.append(neu("h3", "", "Alle Kurven"), neu("span", "", "anklicken = abspielen"));
    box.append(kopf);
    const groesste = Math.max(0.05, ...sortiert.map((b) => Math.abs(b.verlust)));
    const ul = neu("ul", "tipp-kurven");
    for (const b of sortiert) {
      const z = zeitText(b.verlust);
      const knopf = neu("button", z.art);
      knopf.type = "button";
      knopf.setAttribute("aria-current", String(b.kurve === aktuell));
      knopf.title = `${kurveText(b.kurve)} abspielen`;
      const balken = neu("span", "k-balken");
      const strich = neu("i");
      strich.style.width = `${z.art ? Math.max(4, Math.round((Math.abs(b.verlust) / groesste) * 100)) : 0}%`;
      balken.append(strich);
      const name = neu("span", "k-name", `Kurve ${kurveKurz(b.kurve)}`);
      // Unter-/Übersteuern in dieser Kurve: kleiner Punkt (blau = schiebt, rot = Heck) – Klick zeigt die Erklärung oben
      const vh = verhalten.find((v) => v.kurve.nr === b.kurve.nr);
      if (vh) {
        const punkt = neu("i", `k-verhalten ${vh.art}`);
        punkt.title = verhaltenTitel(vh);
        name.append(punkt);
        knopf.title = `${kurveText(b.kurve)} abspielen – ${verhaltenTitel(vh)}`;
      }
      knopf.append(name, balken, neu("span", "k-zeit", z.text));
      knopf.addEventListener("click", () => this.waehlen(b.kurve));
      const li = neu("li");
      li.append(knopf);
      ul.append(li);
    }
    box.append(ul);
    return box;
  }
}
