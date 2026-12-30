// Setup im Vergleich (Wunsch 24.12.: Grundstein für „eigene Setups“): „Das kannst du ausprobieren“ (setup-rat.ts), „Dein Setup“
// (fahrzeug-setup.ts) und das Setup-Tagebuch (setup-tagebuch.ts). Dazu der Speicher: das Setup, das iRacing gerade nennt, und das
// Tagebuch – beides nur auf diesem PC, nie in Links, Aufzeichnungen oder im Konto. Alle Texte per textContent (Setup-Namen und
// Werte kommen von außen).
import { GRUPPEN, setupKennung, setupName, setupPruefen, setupUnterschiede, setupZeilen, type Setup, type SetupUnterschied } from "./fahrzeug-setup.ts";
import type { Fahrbahn } from "./naesse.ts";
import { MIN_RUNDEN, type Aenderung, type SetupRat } from "./setup-rat.ts";
import { simFunk, simHat, SIMS, type Kennung } from "./simulationen.ts";
import { buchLesen, buchPacken, eintragen, kapitel, setupDerRunde, setupsHier, type Kapitel, type SetupEintrag, type SetupRunde } from "./setup-tagebuch.ts";

const neu = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text?: string) => {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
};
const knopf = (text: string, klasse: string, f: () => void) => {
  const b = neu("button", klasse, text);
  b.type = "button";
  b.addEventListener("click", f);
  return b;
};

// ---------------------------------------------------------------- Speicher
const SPEICHER = "gsra_setups";
export type SetupWo = { strecke: string | null; auto: string | null };
/** Das Setup im Auto und das Tagebuch dieses PCs */
export class SetupBuch {
  private buch: SetupEintrag[] = [];
  private live: Setup | null = null;
  constructor() {
    try { this.buch = buchLesen(JSON.parse(localStorage.getItem(SPEICHER) ?? "null")); } catch { /* gesperrt oder kaputt: leer beginnen */ }
  }
  private sichern(): void {
    try { localStorage.setItem(SPEICHER, JSON.stringify(buchPacken(this.buch))); } catch { /* voll oder gesperrt: gilt bis zum Neustart */ }
  }
  /** iRacing nennt ein (anderes) Setup; null = nicht mehr verbunden */
  melden(roh: unknown): void { this.live = setupPruefen(roh); }
  /** Setup, das gerade im Auto steckt */
  jetzt(): Setup | null { return this.live; }
  /** Runden zu ihrem Setup schreiben (live eine, aus einer Telemetrie-Datei alle) */
  schreiben(wo: SetupWo, setup: Setup | null, runden: readonly SetupRunde[]): void {
    if (!setup || !wo.strecke || !wo.auto || !runden.length) return;
    this.buch = eintragen(this.buch, { strecke: wo.strecke, auto: wo.auto }, setup, runden);
    this.sichern();
  }
  derRunde(wo: SetupWo, r: { d: number; zeit: number }): SetupEintrag | null { return setupDerRunde(this.buch, wo, r); }
  kapitel(wo: SetupWo, fahrbahn: Fahrbahn): Kapitel[] { return kapitel(this.buch, wo.strecke, wo.auto, fahrbahn); }
  /** Tagebuch dieser Strecke mit diesem Auto löschen */
  leeren(wo: SetupWo): void {
    const weg = new Set(setupsHier(this.buch, wo.strecke, wo.auto));
    this.buch = this.buch.filter((e) => !weg.has(e));
    this.sichern();
  }
}

// ---------------------------------------------------------------- Kacheln
export type SetupSicht = {
  /** leere Kacheln mit Überschrift */
  rat: HTMLElement; setup: HTMLElement; tagebuch: HTMLElement;
  /** Setup deiner Runde und der Referenz; null = unbekannt. fremd = die Referenz ist nicht von dir */
  du: Setup | null; ref: Setup | null; fremd: boolean;
  demo: boolean;
  /** Simulation, in der die Runde gefahren wurde */
  simulation: Kennung;
  /** Vorschläge rechnen; null = nicht freigeschaltet (Pole-Abo) */
  vorschlaege: (() => { raete: SetupRat[]; runden: number }) | null;
  poleKasten: (text: string) => HTMLElement;
  kapitel: Kapitel[]; fahrbahn: Fahrbahn;
  leeren: () => void;
  zeitText: (s: number) => string;
  nachschlagen: (id: string, text: string) => HTMLElement;
};

function aenderungZeigen(a: Aenderung, nachschlagen: SetupSicht["nachschlagen"]): HTMLElement[] {
  const tun = neu("p", "su-tun"), garage = neu("p", "su-garage"), folgen = neu("ul", "su-folgen");
  tun.append(neu("strong", "", a.name), ` ${a.tun}`);
  garage.append("In der Garage: ", neu("b", "", a.garage), `, jetzt ${a.jetzt} · `, nachschlagen(a.begriff, "Was ist das?"));
  folgen.append(neu("li", "gut", a.wirkung), neu("li", "preis", a.preis));
  return [tun, garage, folgen];
}

function ratFuellen(k: HTMLElement, s: SetupSicht): void {
  if (!s.vorschlaege) {
    k.append(s.poleKasten("Welche Einstellung solltest du als Nächstes ändern – und hat es geholfen? Pole liest das aus deinen Messwerten: Unter- und Übersteuern, Fahrhöhe, Reifen. Dazu ein Tagebuch, das jedes Setup mit dem davor vergleicht."));
    return;
  }
  if (!s.du) {
    k.append(neu("p", "t-text", s.demo ? "In der Demo gibt es kein echtes Setup. Sobald du in iRacing fährst, rechnet die App hier mit deinen Werten."
      : !simHat("setup", s.simulation) ? `${SIMS[s.simulation].name} gibt das Setup nicht heraus. Vorschläge zum Setup gibt es deshalb nur für Runden aus iRacing.`
      : "Dafür muss die App dein Setup kennen. Sie liest es aus iRacing, sobald du fährst, und aus jeder Telemetrie-Datei. Ältere Dateien kannst du einfach noch einmal übernehmen."));
    return;
  }
  const { raete, runden } = s.vorschlaege();
  if (runden < MIN_RUNDEN) {
    k.append(neu("p", "t-text", `${runden ? `${runden === 1 ? "Eine gültige Runde" : `${runden} gültige Runden`} mit diesem Setup gibt es schon.` : "Mit diesem Setup gibt es noch keine gültige Runde."} Ab ${MIN_RUNDEN} sagt dir die App, was sich zu ändern lohnt.`));
    return;
  }
  if (!raete.length) {
    k.append(neu("p", "su-ruhig", "Lass das Setup, wie es ist."), neu("p", "t-text", `In deinen ${runden} Runden zeigt kein Messwert klar aufs Auto. Zeit findest du gerade eher beim Fahren: Im Reiter „Training“ steht dein Übungsplan.`));
    return;
  }
  const liste = neu("ol", "su-raete");
  raete.forEach((r, i) => {
    const li = neu("li", "su-rat"), titel = neu("h4", "", r.titel);
    titel.prepend(neu("span", "su-nr", String(i + 1)));
    li.append(titel, neu("p", "su-beleg", r.beleg), ...aenderungZeigen(r.aenderung, s.nachschlagen));
    if (r.sonst) {
      const d = neu("details", "su-sonst");
      d.append(neu("summary", "", "Hilft das nicht?"), ...aenderungZeigen(r.sonst, s.nachschlagen));
      li.append(d);
    }
    liste.append(li);
  });
  k.append(liste, neu("p", "t-begriff", `Aus ${runden} Runden mit diesem Setup. Ändere immer nur eine Sache, speichere das Setup in der Garage unter neuem Namen und fahr mindestens vier Runden. Ob es geholfen hat, steht danach im Setup-Tagebuch.`));
}

function werteTabelle(s: Setup): HTMLElement {
  const box = neu("div", "su-werte"), zeilen = setupZeilen(s.werte);
  for (const g of GRUPPEN) {
    const l = zeilen.filter((z) => z.gruppe === g);
    if (!l.length) continue;
    const dl = neu("dl", "su-gruppe");
    for (const z of l) {
      const dt = neu("dt", "", z.name);
      dt.append(" ", neu("small", "", z.garage));
      dl.append(dt, neu("dd", "", z.wert));
    }
    const teil = neu("section");
    teil.append(neu("h4", "s-unter", g), dl);
    box.append(teil);
  }
  return box;
}
const unterschiedListe = (l: readonly SetupUnterschied[]) => {
  const ul = neu("ul", "su-wechsel");
  for (const u of l.slice(0, 8)) {
    const li = neu("li"), werte = neu("span", "su-pfeil");
    werte.append(u.vorher, neu("i", "", "→"), neu("b", "", u.nachher));
    li.append(neu("span", "", u.zeile.name), werte);
    ul.append(li);
  }
  if (l.length > 8) ul.append(neu("li", "su-mehr", `und ${l.length - 8} weitere`));
  return ul;
};

let werteOffen = false;
function setupFuellen(k: HTMLElement, s: SetupSicht): void {
  if (!s.du) {
    k.append(neu("p", "t-text", s.demo ? "In der Demo gibt es kein echtes Setup." : "Zu deiner Runde kennt die App das Setup nicht. Bei neuen Runden schreibt sie es von selbst mit."));
    return;
  }
  k.append(neu("p", "su-name", `${setupName(s.du)}${s.du.geaendert ? " (seit dem Laden verändert)" : ""}`));
  if (s.ref) {
    const u = setupKennung(s.ref) === setupKennung(s.du) ? [] : setupUnterschiede(s.ref.werte, s.du.werte);
    if (u.length) k.append(neu("p", "t-text", `Die Referenz bist du mit einem anderen Setup gefahren (${setupName(s.ref)}). Das ist jetzt anders:`), unterschiedListe(u));
    else k.append(neu("p", "t-text", "Beide Runden bist du mit denselben Einstellungen gefahren. Der Unterschied kommt vom Fahren und von den Bedingungen."));
  } else if (s.fremd) k.append(neu("p", "t-text", "Das Setup der Referenz ist nicht bekannt. Setups anderer zeigt die App nie."));
  const d = neu("details", "su-alle");
  d.open = werteOffen;
  d.addEventListener("toggle", () => { werteOffen = d.open; });
  d.append(neu("summary", "", "Alle Einstellungen ansehen"), werteTabelle(s.du));
  k.append(d, neu("p", "t-begriff", "Ändern kannst du es in iRacing in der Garage. Dein Setup bleibt auf diesem PC und steht nie in einem geteilten Link. Der Renningenieur bekommt Werte daraus nur, wenn du nach dem Auto fragst, und bei der Nachbesprechung."));
}

const URTEIL = { schneller: ["Hat geholfen", "gut"], langsamer: ["Langsamer", "schlecht"], offen: ["Kein klarer Unterschied", ""], zuWenig: ["Noch offen", ""] } as const;
const GEZEIGT = 5;
let tagebuchGanz = false;
function tagebuchFuellen(k: HTMLElement, s: SetupSicht): void {
  if (!s.kapitel.length) {
    k.append(neu("p", "t-text", "Hier steht nach jeder Fahrt, was du am Setup geändert hast und ob du damit schneller warst."));
    return;
  }
  const liste = neu("ol", "su-tagebuch");
  for (const x of tagebuchGanz ? s.kapitel : s.kapitel.slice(0, GEZEIGT)) {
    const li = neu("li"), kopf = neu("div", "su-kopf"), letzte = Math.max(...x.eintrag.runden.map((r) => r.d));
    kopf.append(neu("strong", "", setupName(x.eintrag)), neu("small", "", new Date(letzte).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit" })));
    if (x.wirkung) kopf.append(neu("span", `su-urteil ${URTEIL[x.wirkung.urteil][1]}`.trim(), URTEIL[x.wirkung.urteil][0]));
    li.append(kopf);
    if (x.geaendert.length) li.append(unterschiedListe(x.geaendert));
    li.append(neu("p", "su-zeiten", `${x.bild.anzahl === 1 ? "1 Runde" : `${x.bild.anzahl} Runden`} · typisch ${s.zeitText(x.bild.typisch)} · beste ${s.zeitText(x.bild.beste)}`));
    if (x.satz) li.append(neu("p", "t-text", x.satz));
    liste.append(li);
  }
  k.append(liste);
  const fuss = neu("p", "su-fuss");
  if (s.kapitel.length > GEZEIGT) fuss.append(knopf(tagebuchGanz ? "Weniger zeigen" : `Alle ${s.kapitel.length} Setups zeigen`, "link-knopf", () => { tagebuchGanz = !tagebuchGanz; k.replaceChildren(...[...k.children].slice(0, 1)); tagebuchFuellen(k, s); }));
  // zweimal klicken statt Rückfrage-Fenster: Gelöschtes kommt nicht wieder
  let sicher = false;
  const leeren = knopf("Tagebuch leeren", "link-knopf", () => {
    if (sicher) return s.leeren();
    sicher = true;
    leeren.textContent = "Wirklich alle Einträge dieser Strecke löschen?";
    window.setTimeout(() => { sicher = false; leeren.textContent = "Tagebuch leeren"; }, 5000);
  });
  fuss.append(leeren);
  k.append(fuss, neu("p", "t-begriff", `Verglichen wird mit dem Setup davor, nur gültige Runden ${s.fahrbahn === "trocken" ? "im Trockenen" : s.fahrbahn === "nass" ? "bei Nässe" : "auf feuchter Strecke"}. „Hat geholfen“ steht erst da, wenn der Unterschied klar größer ist, als deine Runden ohnehin schwanken.`));
}

export function setupKachelnFuellen(s: SetupSicht): void {
  ratFuellen(s.rat, s);
  setupFuellen(s.setup, s);
  s.tagebuch.hidden = !s.vorschlaege;
  if (s.vorschlaege) tagebuchFuellen(s.tagebuch, s);
}

// ---------------------------------------------------------------- Für den Renningenieur und die Antwort ohne KI
const GRUPPE_KI: Record<(typeof GRUPPEN)[number], string> = { Reifen: "reifen", Aerodynamik: "aerodynamik", "Fahrwerk vorn": "fahrwerk_vorn", "Fahrwerk hinten": "fahrwerk_hinten", "Bremse und Antrieb": "bremse_und_antrieb", Weiteres: "weiteres" };
/** Die Einstellungen als kurze Texte je Gruppe („Stabilisator vorn (Arb Blade): 5“) */
export function setupFuerKi(s: Setup): Record<string, unknown> {
  const zeilen = setupZeilen(s.werte);
  return {
    name: setupName(s), seit_dem_laden_veraendert: s.geaendert,
    ...Object.fromEntries(GRUPPEN.map((g) => [GRUPPE_KI[g], zeilen.filter((z) => z.gruppe === g).slice(0, 14).map((z) => `${z.name} (${z.garage}): ${z.wert}`)])),
  };
}
/** Die letzte Änderung und was sie gebracht hat */
export function tagebuchFuerKi(l: readonly Kapitel[]): Record<string, unknown> | null {
  const x = l[0];
  if (!x?.vorher) return null;
  return { setup: setupName(x.eintrag), davor: setupName(x.vorher), geaendert: x.geaendert.slice(0, 8).map((u) => `${u.zeile.name}: ${u.vorher} → ${u.nachher}`), ergebnis: x.satz };
}
/** „Welches Setup fahre ich?“ */
export function setupSatz(s: Setup | null): string {
  if (!s && !simHat("setup")) return `Dein Setup sehe ich nicht, ${simFunk()} gibt es nicht heraus.`;
  if (!s) return "Dein Setup sehe ich gerade nicht. Steig in iRacing ins Auto, dann lese ich es aus.";
  const wert = (hebel: string, achse?: string) => setupZeilen(s.werte).find((z) => z.hebel === hebel && (!achse || z.achse === achse));
  const teile = [wert("fluegel", "vorn"), wert("fluegel", "hinten"), wert("stabi", "vorn"), wert("stabi", "hinten"), wert("bremsbalance")].flatMap((z) => (z ? [`${z.name} ${z.wert}`] : []));
  return `Du fährst das Setup „${setupName(s)}“${s.geaendert ? ", seit dem Laden verändert" : ""}.${teile.length ? ` ${teile.join(", ")}.` : ""}`;
}
/** „Hat die Änderung geholfen?“ */
export function wirkungAntwort(l: readonly Kapitel[]): string {
  const x = l[0];
  if (!x?.vorher || !x.satz) return "Dafür brauche ich gültige Runden mit zwei verschiedenen Setups auf dieser Strecke. Danach sage ich dir, welches schneller war.";
  const was = x.geaendert.slice(0, 3).map((u) => `${u.zeile.name} von ${u.vorher} auf ${u.nachher}`);
  return `${was.length ? `Geändert hast du: ${was.join(", ")}. ` : ""}${x.satz}`;
}
