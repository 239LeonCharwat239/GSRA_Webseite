// Tipps-Spalte in der großen 3D-Ansicht (Wunsch 04.12.: „links für die jeweilige Kurve, wo man gerade ist, was man
// hätte besser machen können“ – und „ist Kurve 4 erledigt, springt er auf Kurve 5“). Oben die Kurve, in der das Auto
// gerade ist (sonst die nächste) mit Zeit, den drei Kennzahlen (Bremsen, Scheitel, Vollgas), Ursachen und Tipp; darunter
// die nächste Kurve als Vorschau und alle Kurven als Kärtchen zum Anspringen. Neu gebaut wird nur, wenn die Kurve wechselt.
import { kurveKurz, kurveText, zahl, type Befund, type Kurve } from "./analyse.ts";

const neu = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text?: string) => {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
};

const SPUERBAR = 0.02; // Sekunden: darunter „etwa gleich“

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
    out.push({ text: `Bremsen ${Math.round(Math.abs(b.bremsDiffM))} m ${b.bremsDiffM > 0 ? "früher" : "später"}`, schlecht: b.bremsDiffM > 0 });
  }
  if (Math.abs(b.scheitelDiffKmh) >= 1) {
    out.push({ text: `Scheitel ${Math.round(Math.abs(b.scheitelDiffKmh))} km/h ${b.scheitelDiffKmh < 0 ? "langsamer" : "schneller"}`, schlecht: b.scheitelDiffKmh < 0 });
  }
  if (b.gasDiffM != null && Math.abs(b.gasDiffM) >= 3) {
    out.push({ text: `Vollgas ${Math.round(Math.abs(b.gasDiffM))} m ${b.gasDiffM > 0 ? "später" : "früher"}`, schlecht: b.gasDiffM > 0 });
  }
  return out;
}

export class TippSpalte {
  private schluessel = "";
  private el: HTMLElement;
  private waehlen: (k: Kurve) => void;
  /** kleine 3D-Ansicht der Kurve (Wunsch 04.12.) – ein festes Bild, das in die jeweils aktuelle Karte wandert */
  readonly bild3d: HTMLCanvasElement;
  /** Kurve, die gerade oben steht (für die kleine 3D-Ansicht) */
  kurve: Kurve | null = null;
  constructor(el: HTMLElement, waehlen: (k: Kurve) => void) {
    this.el = el;
    this.waehlen = waehlen;
    this.bild3d = document.createElement("canvas");
    this.bild3d.className = "tipp-3d";
    this.bild3d.setAttribute("aria-label", "Die Kurve von schräg oben mit Referenz und dir");
  }

  leeren() {
    this.schluessel = "";
    this.kurve = null;
    this.el.replaceChildren();
  }

  /** paar = Kennung des Rundenpaars (neu gewählt → neu bauen) */
  zeigen(paar: string, alle: Befund[], stelle: number, zusammenfassung: string) {
    const lage = kurveBei(alle.map((b) => b.kurve), stelle);
    const schluessel = `${paar}|${lage?.kurve.nr ?? "-"}|${lage?.drin ? 1 : 0}`;
    this.kurve = lage?.kurve ?? null;
    if (schluessel === this.schluessel) return;
    this.schluessel = schluessel;
    const sortiert = [...alle].sort((p, q) => p.kurve.start - q.kurve.start);
    const teile: HTMLElement[] = [];
    if (lage) {
      const b = alle.find((x) => x.kurve === lage.kurve);
      const z = zeitText(b?.verlust ?? 0);
      const karte = neu("section", `tipp-jetzt ${z.art}`);
      const kopf = neu("div", "tipp-kopf");
      kopf.append(neu("span", "tipp-wann", lage.drin ? "Jetzt" : "Gleich"), neu("strong", "", kurveText(lage.kurve)),
        neu("span", `tipp-zeit ${z.art}`, z.art === "verlust" ? `${z.text}` : z.art === "gewinn" ? z.text : "±0"));
      karte.append(kopf, this.bild3d);
      if (b) {
        const zahlen = kennzahlen(b);
        if (zahlen.length) {
          const reihe = neu("div", "tipp-zahlen");
          for (const k of zahlen) reihe.append(neu("span", k.schlecht ? "schlecht" : "gut", k.text));
          karte.append(reihe);
        }
      }
      if (b && z.art === "verlust") {
        if (b.ursachen.length) {
          const ul = neu("ul");
          for (const u of b.ursachen.slice(0, 2)) ul.append(neu("li", "", u.charAt(0).toUpperCase() + u.slice(1)));
          karte.append(ul);
        }
        karte.append(neu("p", "tipp-rat", b.tipp));
      } else if (z.art === "gewinn") {
        karte.append(neu("p", "", "Hier bist du schneller als die Referenz – genau so weitermachen."));
      } else {
        karte.append(neu("p", "", "Hier liegt kaum Zeit – Linie und Pedale passen zur Referenz."));
      }
      teile.push(karte);
      // Vorschau: die Kurve danach
      const pos = sortiert.findIndex((x) => x.kurve === lage.kurve);
      const danach = pos >= 0 ? sortiert[(pos + 1) % sortiert.length] : null;
      if (danach && danach.kurve !== lage.kurve) {
        const zd = zeitText(danach.verlust);
        const v = neu("button", "tipp-danach");
        v.type = "button";
        v.title = "Diese Kurve abspielen";
        v.append(neu("span", "", `Danach: ${kurveText(danach.kurve)}`), neu("span", zd.art, zd.text));
        v.addEventListener("click", () => this.waehlen(danach.kurve));
        teile.push(v);
      }
    }
    if (alle.length) {
      teile.push(neu("h3", "", "Alle Kurven"));
      const ul = neu("ul", "tipp-kurven");
      for (const b of sortiert) {
        const z = zeitText(b.verlust);
        const knopf = neu("button");
        knopf.type = "button";
        knopf.setAttribute("aria-current", String(b.kurve === lage?.kurve));
        knopf.title = `${kurveText(b.kurve)} abspielen`;
        knopf.append(neu("span", "", `K${kurveKurz(b.kurve)}`), neu("span", z.art, z.text));
        knopf.addEventListener("click", () => this.waehlen(b.kurve));
        const li = neu("li");
        li.append(knopf);
        ul.append(li);
      }
      teile.push(ul);
    }
    if (zusammenfassung) teile.push(neu("p", "zusammenfassung-klein", zusammenfassung));
    this.el.replaceChildren(...teile);
  }
}
