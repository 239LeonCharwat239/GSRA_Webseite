// Startkarte (30.12.): Welche Simulationen gehen, was geht damit, was muss man einmal im Spiel einschalten?
// Läuft ein Spiel, das noch keine Werte herausgibt, steht hier Schritt für Schritt, wo man das einschaltet. Alles per textContent.
import { IMMER_DABEI, KENNUNGEN, SIMS, simUmfang, type Kennung } from "./simulationen.ts";

export type StartLage = {
  /** Diese Simulation läuft gerade (noch ohne Verbindung) */
  kennung: Kennung | null;
  /** Ein Spiel läuft, das die App nicht lesen kann */
  fremd: string | null;
  /** Es läuft schon länger und gibt keine Werte heraus */
  einschalten: boolean;
};

const neu = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
};
const LOS = "Losfahren – der Rest läuft von selbst";

/** Überschrift, Satz und Schritte – je nachdem, was gerade läuft */
export function startText(l: StartLage): { titel: string; text: string; schritte: readonly string[]; tipp: string | null } {
  if (l.kennung) {
    const s = SIMS[l.kennung];
    if (l.einschalten && s.einschalten.length) {
      return {
        titel: `Noch ein Schritt in ${s.name}`,
        text: "Das Spiel läuft, gibt seine Werte aber erst heraus, wenn du es einmal einschaltest. Danach geht es immer von selbst.",
        schritte: s.einschalten, tipp: s.tipp ?? null,
      };
    }
    return {
      titel: `${s.name} läuft`,
      text: l.einschalten ? "Noch kommen keine Werte an. Fahr auf die Strecke. Bleibt es dort leer, starte das Spiel einmal neu." : "Fahr auf die Strecke, dann verbindet sich die App von selbst.",
      schritte: ["Auf die Strecke fahren", LOS], tipp: null,
    };
  }
  if (l.fremd) {
    return {
      titel: `${l.fremd} läuft`, text: "Dieses Spiel kann die App noch nicht lesen. Mit den Simulationen hier unten geht es schon.",
      schritte: ["Simulation starten", "Auf die Strecke fahren", LOS], tipp: null,
    };
  }
  return {
    titel: "Bereit, wenn du es bist",
    text: "Starte deine Simulation und fahr auf die Strecke – die App verbindet sich von selbst. Tempo, Delta, Spotter und dein Renningenieur laufen dann automatisch.",
    schritte: ["Simulation starten", "Auf die Strecke fahren", LOS], tipp: null,
  };
}

const liste = (klasse: string, titel: string, punkte: readonly string[], geordnet = false): HTMLElement => {
  const k = neu("div", klasse), l = neu(geordnet ? "ol" : "ul");
  l.append(...punkte.map((p) => neu("li", "", p)));
  k.append(neu("h4", "", titel), l);
  return k;
};
/** „Das geht“, „Das gibt das Spiel nicht heraus“ und was man einmal einschaltet */
export function simDetails(k: Kennung): HTMLElement[] {
  const s = SIMS[k], { geht, fehlt } = simUmfang(k);
  return [
    neu("h3", "", s.name),
    liste("sim-geht", "Das geht", [IMMER_DABEI, ...geht]),
    ...(fehlt.length ? [liste("sim-fehlt", "Das gibt das Spiel nicht heraus", fehlt)] : []),
    ...(s.einschalten.length
      ? [liste("sim-ein", "Einmal im Spiel einschalten", s.einschalten, true), ...(s.tipp ? [neu("p", "sim-tipp", s.tipp)] : [])]
      : [neu("p", "sim-tipp", "Einzuschalten ist nichts. Spiel starten und losfahren.")]),
  ];
}

export function startKarteEinrichten(): (l: StartLage) => void {
  const $ = (id: string) => document.getElementById(id);
  const titel = $("lStartTitel"), text = $("lStartText"), schritte = $("lSchritte"), tipp = $("lStartTipp"), wahl = $("lSims"), mehr = $("lSimMehr");
  if (!titel || !text || !schritte || !tipp || !wahl || !mehr) return () => undefined;
  let offen: Kennung | null = null, stand = "";
  const knoepfe = new Map<Kennung, HTMLButtonElement>();
  const zeigen = (k: Kennung | null) => {
    offen = k;
    for (const [x, b] of knoepfe) b.setAttribute("aria-expanded", String(x === k));
    mehr.hidden = !k;
    mehr.replaceChildren(...(k ? simDetails(k) : []));
  };
  for (const k of KENNUNGEN) {
    const b = neu("button", "sim-knopf", SIMS[k].name);
    b.type = "button";
    b.setAttribute("aria-expanded", "false");
    b.setAttribute("aria-controls", "lSimMehr");
    b.addEventListener("click", () => zeigen(offen === k ? null : k));
    knoepfe.set(k, b);
    wahl.append(b);
  }
  return (l) => {
    const neuerStand = JSON.stringify(l);
    if (neuerStand === stand) return;
    stand = neuerStand;
    const t = startText(l);
    titel.textContent = t.titel;
    text.textContent = t.text;
    schritte.replaceChildren(...t.schritte.map((x, i) => {
      const li = neu("li");
      li.append(neu("b", "", String(i + 1)), neu("span", "", x));
      return li;
    }));
    tipp.hidden = !t.tipp;
    tipp.textContent = t.tipp ?? "";
    for (const [k, b] of knoepfe) b.classList.toggle("laeuft", k === l.kennung);
  };
}
