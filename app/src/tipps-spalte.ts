// Tipps-Spalte in der großen 3D-Ansicht (Wunsch 04.12.: „links für die jeweilige Kurve, wo man gerade ist, was man
// hätte besser machen können“). Oben die Kurve, in der das Auto gerade ist (sonst die nächste), mit Zeit, Ursachen und
// Tipp aus dem Vergleich; darunter alle Kurven zum Anspringen. Neu gebaut wird nur, wenn sich die Kurve ändert.
import { kurveText, zahl, type Befund, type Kurve } from "./analyse.ts";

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

export class TippSpalte {
  private schluessel = "";
  private el: HTMLElement;
  private waehlen: (k: Kurve) => void;
  constructor(el: HTMLElement, waehlen: (k: Kurve) => void) {
    this.el = el;
    this.waehlen = waehlen;
  }

  leeren() {
    this.schluessel = "";
    this.el.replaceChildren();
  }

  /** paar = Kennung des Rundenpaars (neu gewählt → neu bauen) */
  zeigen(paar: string, alle: Befund[], stelle: number, zusammenfassung: string) {
    const lage = kurveBei(alle.map((b) => b.kurve), stelle);
    const schluessel = `${paar}|${lage?.kurve.nr ?? "-"}|${lage?.drin ? 1 : 0}`;
    if (schluessel === this.schluessel) return;
    this.schluessel = schluessel;
    const teile: HTMLElement[] = [];
    if (lage) {
      const b = alle.find((x) => x.kurve === lage.kurve);
      const z = zeitText(b?.verlust ?? 0);
      const karte = neu("section", `tipp-jetzt ${z.art}`);
      karte.append(neu("h3", "", lage.drin ? "Jetzt" : "Als Nächstes"), neu("strong", "", kurveText(lage.kurve)));
      karte.append(neu("span", "tipp-zeit", z.art === "verlust" ? `${z.text} verloren` : z.art === "gewinn" ? `${z.text.slice(1)} gewonnen` : "etwa gleich schnell"));
      if (b && z.art === "verlust") {
        if (b.ursachen.length) {
          const ul = neu("ul");
          for (const u of b.ursachen.slice(0, 3)) ul.append(neu("li", "", u.charAt(0).toUpperCase() + u.slice(1)));
          karte.append(ul);
        }
        karte.append(neu("p", "", b.tipp));
      } else if (z.art === "gewinn") {
        karte.append(neu("p", "", "Hier bist du schneller als die Referenz – genau so weitermachen."));
      } else {
        karte.append(neu("p", "", "Hier liegt kaum Zeit – Linie und Pedale passen zur Referenz."));
      }
      teile.push(karte);
    }
    if (alle.length) {
      teile.push(neu("h3", "", "Alle Kurven"));
      const ul = neu("ul", "tipp-kurven");
      for (const b of [...alle].sort((p, q) => p.kurve.start - q.kurve.start)) {
        const z = zeitText(b.verlust);
        const knopf = neu("button");
        knopf.type = "button";
        knopf.setAttribute("aria-current", String(b.kurve === lage?.kurve));
        knopf.title = "Diese Kurve abspielen";
        knopf.append(neu("span", "", kurveText(b.kurve)), neu("span", z.art, z.text));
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
