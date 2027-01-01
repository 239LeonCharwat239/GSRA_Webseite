// Einstellseite „Anzeigen“ und die Verbindung zum Fenster über dem Spiel (anzeigen.rs, anzeigen-fenster.ts).
//  * Ein Schalter oben, alles andere geht schon: ab Werk liegen die Anzeigen an geprüften Plätzen, ohne sich zu überdecken.
//  * Wer mehr will, nimmt eine fertige Anordnung, zieht die Anzeigen in der Vorschau oder direkt im Spiel an ihren Platz und stellt
//    jede einzeln ein (Pole). Welche Regler es gibt, steht in anzeigen-wahl.ts.
//  * Das Hauptfenster rechnet und schickt fertige Texte; das Fenster über dem Spiel zeichnet nur.
import type { Probe } from "./typen.ts";
import {
  alleOptionen, ANZEIGEN, anzeigeInfo, DECKKRAFT, FERTIGE, fertigAnwenden, geltende, GROESSE, istAnzeige, logoAn, optionenStandard, platzAuf, SAETZE, satzFuer, STILE,
  teilPruefen, teilStandard, VR_GRENZEN, VR_STANDARD, wahlPruefen, wahlStandard, type AnzeigeArt, type AnzeigenWahl, type AnzeigeStand, type Aufbau, type BremsVorlage, type Fertig, type KartenBild,
  type Option, type OptionWert, type Satz, type StandWunsch, type Stil, type Teile, type VrLage,
} from "./anzeigen.ts";
import type { AnzeigenBefehl } from "./anzeigen-befehl.ts";
import type { PedalVorlage } from "./anzeigen-vorlage.ts";
import { AnzeigenBild, anzeigenFarben } from "./anzeigen-bild.ts";
import { ziehenEinrichten, type Aenderung } from "./anzeigen-ziehen.ts";
import { BEISPIEL_FUNK, beispielBremse, beispielKarte, beispielProbe, beispielStand, beispielVorlage } from "./anzeigen-beispiel.ts";
import { LeistungsMessung, leistungText, MESSUNG, SparWaechter } from "./anzeigen-last.ts";
import { farben } from "./farbwelt.ts";
import { sehen } from "./farbsehen.ts";
import { simName } from "./simulationen.ts";

const SCHLUESSEL = "gsra_anzeigen";
/** so lange zeigt „Ausprobieren“ die Anzeigen über dem Bildschirm */
const PROBE_S = 12;

/** Antwort von anzeigen.rs */
export type FensterStand = { spiel: boolean; vollbild: boolean; offen: boolean; breite: number; hoehe: number; bearbeiten?: boolean; /** ein anderes Fenster liegt vor dem Spiel */ verdeckt?: boolean; vr?: string };
/** Was unter „In der VR-Brille“ steht, je Zustand aus vr.rs */
export const VR_TEXT: Readonly<Record<string, string>> = {
  aus: "Ausgeschaltet. Am Bildschirm siehst du die Anzeigen weiter.",
  fehlt: "Dafür brauchst du SteamVR, auf diesem PC ist es nicht installiert. Ohne Brille kannst du das so lassen.",
  wartet: "Starte SteamVR und wähl in iRacing oben rechts „OpenVR“ (andere Simulationen: im Startfenster „SteamVR“). Dann stehen deine Anzeigen vor dir im Cockpit, genauso angeordnet wie hier.",
  alt: "Dein SteamVR ist zu alt dafür. Aktualisiere es in Steam, dann klappt es.",
  fehler: "Die Brille nimmt das Bild gerade nicht an. Starte SteamVR einmal neu.",
  bereit: "Brille verbunden. Die Anzeigen kommen, sobald deine Simulation läuft.",
  laeuft: "Läuft in deiner Brille. Sitzen sie schief, sag „Anzeigen vor mich“ oder drück Strg+Umschalt+H.",
};
const VR_REGLER: ReadonlyArray<readonly [keyof VrLage, string, number, (w: number) => string]> = [
  ["breite", "Größe", 0.1, (w) => `${w.toFixed(1).replace(".", ",")} m`],
  ["abstand", "Abstand", 0.1, (w) => `${w.toFixed(1).replace(".", ",")} m`],
  ["hoehe", "Höhe", 0.05, (w) => (Math.abs(w) < 0.03 ? "Augenhöhe" : `${Math.abs(Math.round(w * 100))} cm ${w > 0 ? "darüber" : "darunter"}`)],
  ["woelbung", "Wölbung", 0.1, (w) => (w < 0.05 ? "flach" : `${Math.round(w * 100)} %`)],
];
export type AnzeigenUmgebung = {
  istApp: boolean;
  pole: () => boolean;
  /** Es kommen gerade Werte an (iRacing, Demo oder Wiedergabe) */
  laeuft: () => boolean;
  /** … und zwar aus iRacing – dann schickt anzeigen.rs die Messpunkte selbst */
  echt: () => boolean;
  sitzung: () => Exclude<Satz, "immer">;
  stand: (w: StandWunsch) => AnzeigeStand;
  bremse: () => BremsVorlage | null;
  /** `gegen`: schnellste Runde, nächster Schritt (die nächstschnellere) oder eigene Bestzeit */
  vorlage: (gegen: string) => PedalVorlage | null;
  karte: () => KartenBild | null;
  poleKasten: () => HTMLElement;
  hinweis: (text: string, art?: "ok" | "fehler") => void;
  /** Bilder je Sekunde, die das Spiel gerade schafft; null, wenn es sie nicht nennt */
  bildrate: () => number | null;
  /** Der Renningenieur sagt es an: Wer fährt, sieht einen Hinweis in der App nicht */
  sagen: (deutsch: string, englisch: string) => void;
};
export type Anzeigen = {
  zeigen: () => void; proben: (liste: readonly Probe[]) => void; funk: (name: string, text: string) => void; auffrischen: () => void;
  /** Karte „Lena ruft an“ über dem Spiel; null = weg */
  anruf: (karte: { titel: string; lage: string; hilfe: string } | null) => void;
  /** Sprachbefehl ausführen; Antwort für den Funk („Karte ist weg.“) oder "" */
  befehl: (b: AnzeigenBefehl, code: string) => string;
  /** Wird gerade verschoben? Dann heißt „Fertig“ fertig */
  schiebt: () => boolean;
};

type Senden = (name: string, inhalt: unknown) => void;
const ZAHNRAD = "M4 7h10M18 7h2M4 17h2M10 17h10M14 5v4M6 15v4";

export function anzeigenEinrichten(seite: HTMLElement, u: AnzeigenUmgebung): Anzeigen {
  const hol = <T extends HTMLElement>(id: string): T => seite.querySelector<T>(`#${id}`)!;
  const neu = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text = ""): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); if (klasse) e.className = klasse; if (text) e.textContent = text; return e; };
  const schirm = hol("azSchirm"), an = hol<HTMLInputElement>("azAn"), liste = hol("azListe"), info = hol("azInfo"), probeKnopf = hol<HTMLButtonElement>("azProbe"), schiebKnopf = hol<HTMLButtonElement>("azSchieben"), lastKnopf = hol<HTMLButtonElement>("azLast");
  const fertige = hol("azFertige"), jeFeld = hol("azJeFeld"), je = hol<HTMLInputElement>("azJe"), saetze = hol("azSaetze"), stilFeld = hol("azStil"), deck = hol<HTMLInputElement>("azDeckkraft"), logo = hol<HTMLInputElement>("azLogo"), zurueck = hol<HTMLButtonElement>("azZurueck");
  const tipp = hol("azTipp"), kasten = hol("azPole");
  const vrAn = hol<HTMLInputElement>("azVr"), vrInfo = hol("azVrInfo"), vrMitte = hol<HTMLButtonElement>("azVrMitte"), vrRegler = hol("azVrRegler");
  const bild = new AnzeigenBild(schirm);
  let wahl: AnzeigenWahl = (() => { try { return wahlPruefen(JSON.parse(localStorage.getItem(SCHLUESSEL) ?? "null")); } catch { return wahlStandard(); } })();
  /** Welche Anordnung gerade in der Vorschau bearbeitet wird */
  let satz: Satz = "immer";
  let gewaehlt: AnzeigeArt | null = null, offen: AnzeigeArt | null = null;
  let fenster: FensterStand = { spiel: false, vollbild: false, offen: false, breite: 0, hoehe: 0 };
  let senden: Senden = () => undefined;
  let probeBis = 0, verschieben = false, versteckt = false;
  let letzterStand = 0, letzterAufbau = 0, kennung = "";
  let vorlageGeschickt: PedalVorlage | null | undefined;
  let laufend = 0;
  const spar = new SparWaechter();
  let messung: LeistungsMessung | null = null, lastText = "", lebt = 0, erneuert = -Infinity;

  const merken = () => { try { localStorage.setItem(SCHLUESSEL, JSON.stringify(wahl)); } catch { /* Speicher gesperrt: gilt bis zum Neustart */ } };
  const teile = (): Teile => wahl.saetze[satz];
  const liveSatz = (): Satz => satzFuer(wahl, u.pole(), u.sitzung());
  const beispiel = () => !u.laeuft();
  /** Fund im Probelauf 25.12.: Startete iRacing, standen kurz Beispielwerte über dem Spiel. Ausgedachtes darf dort nur beim Ausprobieren
   *  und beim Verschieben stehen. */
  const nichtsZuZeigen = () => beispiel() && !verschieben && performance.now() > probeBis;
  const bremseJetzt = () => (beispiel() ? beispielBremse() : u.bremse()), karteJetzt = () => (beispiel() ? beispielKarte() : u.karte()), vorlageJetzt = (t: Teile) => (beispiel() ? beispielVorlage() : u.vorlage(u.pole() ? String(t.pedale.o.gegen) : "eigen"));
  const wunsch = (t: Teile): StandWunsch => { const o = t.rangliste.o; return { zeilen: Number(o.zeilen), spitze: Number(o.spitze), zumVordermann: o.zu === "vor" }; };

  // ------------------------------------------------------------ Vorschau
  /** Seitenverhältnis des Spiels (anzeigen.rs), sonst das des Bildschirms; am Handy ein normaler Bildschirm */
  const verhaeltnis = () => {
    const v = fenster.breite > 200 && fenster.hoehe > 200 ? fenster.breite / fenster.hoehe : u.istApp && screen.height > 0 ? screen.width / screen.height : 16 / 9;
    return Math.max(1.2, Math.min(7.2, v));
  };
  const masse = () => {
    const b = schirm.clientWidth, h = Math.round(b / verhaeltnis());
    if (schirm.style.height !== `${h}px`) schirm.style.height = `${h}px`;
    bild.groesse(b, h);
    return { b, h };
  };
  let vorschauKarte: KartenBild | null = null, vorschauArt = "";
  function vorschau(jetzt: number): void {
    const sichtbar = seite.classList.contains("aktiv") && document.visibilityState === "visible";
    if (!sichtbar) { laufend = 0; return; }
    laufend = requestAnimationFrame(vorschau);
    const t = jetzt / 1000, bsp = beispiel();
    if (vorschauArt !== `${bsp}`) {
      vorschauArt = `${bsp}`;
      bild.leeren();
      vorschauKarte = null;
      infoZeigen();
      reglerZeigen();
    }
    if (jetzt - letzteVorschau > 100) {
      letzteVorschau = jetzt;
      masse();
      const w = wunsch(teile());
      bild.standSetzen(bsp ? beispielStand(t, w) : u.stand(w));
      if (bsp) bild.probenDa(Array.from({ length: 6 }, (_, i) => beispielProbe(t - (5 - i) / 60)), jetzt);
      if (!vorschauKarte || jetzt - vorschauAufbau > 2000) {
        vorschauAufbau = jetzt;
        vorschauKarte = karteJetzt();
        bild.karteSetzen(vorschauKarte);
        bild.bremseSetzen(bremseJetzt());
        bild.vorlageSetzen(vorlageJetzt(teile()));
        if (bsp) bild.funkSetzen("Renningenieur", BEISPIEL_FUNK, jetzt);
      }
    }
    bild.zeichnen(jetzt);
  }
  let letzteVorschau = 0, vorschauAufbau = 0;

  function anordnen(): void {
    const pole = u.pole(), g = geltende(teile(), pole);
    bild.anordnen(g, wahl.deckkraft, wahl.stil, logoAn(wahl, pole));
    schirm.classList.toggle("az-bearbeiten", pole);
    for (const { art } of g) {
      const e = bild.element(art);
      if (!e) continue;
      e.classList.toggle("gewaehlt", pole && art === gewaehlt);
      if (pole) { e.tabIndex = 0; e.setAttribute("role", "group"); e.setAttribute("aria-label", `${anzeigeInfo(art).name}, mit den Pfeiltasten verschieben, mit Plus und Minus oder an einer Ecke größer und kleiner`); } else e.removeAttribute("tabindex");
    }
  }

  // ------------------------------------------------------------ Bedienung
  function speichern(): void {
    merken();
    anordnen();
    reglerZeigen();
    aufbauSenden(true);
  }
  function waehlen(art: AnzeigeArt | null): void {
    if (art === gewaehlt) return;
    gewaehlt = art;
    anordnen();
    reglerZeigen();
  }
  /** Eine Bewegung aus der Vorschau oder aus dem Fenster über dem Spiel – immer geprüft */
  function uebernehmen(a: Aenderung, ziel: Satz): void {
    const t = wahl.saetze[ziel], alt = t[a.art];
    t[a.art] = teilPruefen(a.art, { ...alt, ...(a.x != null ? { x: a.x } : {}), ...(a.y != null ? { y: a.y } : {}), ...(a.g != null ? { g: a.g } : {}), ...(a.an != null ? { an: a.an } : {}) });
    if (a.an != null) listeBauen();
    speichern();
  }
  const standardAnordnung = (t: Teile) => ANZEIGEN.every((a) => { const s = teilStandard(a.art), x = t[a.art]; return x.x === s.x && x.y === s.y && x.g === s.g && JSON.stringify(x.o) === JSON.stringify(s.o); });
  const passt = (f: Fertig, t: Teile) => { const s = fertigAnwenden(f); return ANZEIGEN.every(({ art }) => t[art].an === s[art].an && (!t[art].an || JSON.stringify(t[art]) === JSON.stringify(s[art]))); };
  function reglerZeigen(): void {
    const pole = u.pole();
    deck.value = String(Math.round(wahl.deckkraft * 100));
    logo.checked = logoAn(wahl, pole);
    logo.disabled = !pole;
    logo.nextElementSibling!.textContent = pole ? "GSRA-Logo" : "GSRA-Logo (mit Abo ausblendbar)";
    zurueck.hidden = !pole || standardAnordnung(teile());
    jeFeld.hidden = !pole;
    je.checked = wahl.je;
    saetze.hidden = !pole || !wahl.je;
    for (const b of saetze.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.satz === satz));
    for (const b of stilFeld.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.stil === wahl.stil));
    fertige.hidden = !pole;
    for (const b of fertige.querySelectorAll<HTMLElement>("button")) { const f = FERTIGE.find((x) => x.id === b.dataset.fertig); b.setAttribute("aria-pressed", String(Boolean(f && passt(f, teile())))); }
    tipp.textContent = `${beispiel() ? "Beispielwerte. " : ""}${pole ? "Zieh eine Anzeige an ihren Platz. An den Ecken ziehst du sie größer oder kleiner." : "Die drei Anzeigen liegen an festen Plätzen."}`;
  }
  /** Fertige Anordnungen mit kleinem Bild davon */
  function fertigeBauen(): void {
    fertige.replaceChildren(...FERTIGE.map((f) => {
      const b = neu("button", "az-fertig"), mini = neu("span", "az-mini"), t = fertigAnwenden(f);
      b.type = "button";
      b.dataset.fertig = f.id;
      for (const g of geltende(t, true)) {
        if (g.art === "neben") continue;
        const r = platzAuf(g, 1920, 1080), i = neu("i");
        Object.assign(i.style, { left: `${r.links / 19.2}%`, top: `${r.oben / 10.8}%`, width: `${r.b / 19.2}%`, height: `${r.h / 10.8}%` });
        mini.append(i);
      }
      b.append(mini, neu("strong", "", f.name), neu("small", "", f.text));
      b.addEventListener("click", () => { wahl.saetze[satz] = fertigAnwenden(f); gewaehlt = null; listeBauen(); speichern(); });
      return b;
    }));
  }
  /** Ein Regler je Einstellung (anzeigen-wahl.ts) */
  function optionBauen(art: AnzeigeArt, o: Option): HTMLElement {
    const setzen = (w: OptionWert) => { teile()[art].o[o.id] = w; gewaehlt = art; speichern(); }, wert = teile()[art].o[o.id];
    if (o.art === "ja") {
      const l = neu("label", "schalter"), k = neu("input");
      k.type = "checkbox";
      k.checked = wert === true;
      k.addEventListener("change", () => setzen(k.checked));
      l.append(k, neu("span", "", o.name));
      return l;
    }
    const feld = neu("div", "az-stufe"), name = neu("span", "", o.name);
    feld.append(name);
    if (o.art === "wahl") {
      const s = neu("div", "segment klein");
      s.setAttribute("role", "group");
      s.setAttribute("aria-label", o.name);
      s.append(...o.wahl.map(([w, text]) => {
        const b = neu("button", "", text);
        b.type = "button";
        b.setAttribute("aria-pressed", String(w === wert));
        b.addEventListener("click", () => { for (const x of s.children) x.setAttribute("aria-pressed", String(x === b)); setzen(w); });
        return b;
      }));
      feld.append(s);
      return feld;
    }
    const r = neu("input"), aus = neu("output"), text = (w: number) => (w < 0 ? "wie alle" : `${String(w).replace(".", ",")}${o.einheit ? ` ${o.einheit}` : ""}`);
    r.type = "range";
    r.min = String(o.min); r.max = String(o.max); r.step = String(o.schritt); r.value = String(wert);
    r.setAttribute("aria-label", o.name);
    aus.textContent = text(Number(wert));
    r.addEventListener("input", () => { aus.textContent = text(Number(r.value)); setzen(Number(r.value)); });
    feld.append(aus, r);
    return feld;
  }
  function optionenBauen(art: AnzeigeArt): HTMLElement {
    const feld = neu("div", "az-optionen"), ja = neu("div", "az-ja"), alle = alleOptionen(art);
    const groesse = optionBauen(art, { id: "g", art: "zahl", name: "Größe", min: GROESSE.min * 100, max: GROESSE.max * 100, schritt: 5, wert: 100, einheit: "%" }), r = groesse.querySelector("input")!, aus = groesse.querySelector("output")!;
    r.replaceWith(r.cloneNode() as HTMLInputElement); // ohne den Regler-Anschluss für Einstellungen: Größe liegt neben ihnen
    const g = groesse.querySelector("input")!;
    g.value = String(Math.round(teile()[art].g * 100));
    aus.textContent = `${g.value} %`;
    g.addEventListener("input", () => { aus.textContent = `${g.value} %`; teile()[art].g = Number(g.value) / 100; gewaehlt = art; speichern(); });
    ja.append(...alle.filter((o) => o.art === "ja").map((o) => optionBauen(art, o)));
    feld.append(groesse, ...alle.filter((o) => o.art !== "ja").map((o) => optionBauen(art, o)));
    if (ja.childElementCount) feld.append(ja);
    const weg = neu("button", "link-knopf", "Diese Anzeige zurücksetzen");
    weg.type = "button";
    weg.addEventListener("click", () => { teile()[art] = { ...teilStandard(art), an: teile()[art].an, o: optionenStandard(art) }; listeBauen(); speichern(); });
    feld.append(weg);
    return feld;
  }
  function listeBauen(): void {
    const pole = u.pole(), alles: HTMLElement[] = [];
    for (const gruppe of ["Fahren", "Rennen", "Drumherum"] as const) {
      alles.push(neu("p", "az-gruppe", gruppe));
      for (const a of ANZEIGEN.filter((x) => x.gruppe === gruppe)) {
        const gesperrt = a.pole && !pole, istAn = !gesperrt && teile()[a.art].an, zeile = neu("div", `az-zeile${gesperrt ? " gesperrt" : ""}`), l = neu("label", "schalter"), k = neu("input"), text = neu("span"), name = neu("strong", "", a.name);
        k.type = "checkbox";
        k.checked = istAn;
        k.disabled = gesperrt;
        if (gesperrt) name.append(neu("span", "etikett warn", "Pole"));
        text.append(name, neu("small", "", a.text));
        l.append(k, text);
        zeile.append(l);
        k.addEventListener("change", () => {
          teile()[a.art].an = k.checked;
          gewaehlt = k.checked && pole ? a.art : gewaehlt === a.art ? null : gewaehlt;
          if (!k.checked && offen === a.art) offen = null;
          listeBauen();
          speichern();
        });
        alles.push(zeile);
        if (!pole || !istAn) continue;
        const stellen = neu("button", "az-stellen"), auf = offen === a.art, svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), pfad = document.createElementNS("http://www.w3.org/2000/svg", "path");
        stellen.type = "button";
        stellen.setAttribute("aria-expanded", String(auf));
        stellen.setAttribute("aria-label", `${a.name} einstellen`);
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("aria-hidden", "true");
        pfad.setAttribute("d", ZAHNRAD);
        svg.append(pfad);
        stellen.append(svg);
        stellen.addEventListener("click", () => { offen = auf ? null : a.art; gewaehlt = offen; listeBauen(); anordnen(); liste.querySelector<HTMLElement>(`[aria-label="${a.name} einstellen"]`)?.focus(); });
        zeile.append(stellen);
        if (auf) { zeile.classList.add("offen"); alles.push(optionenBauen(a.art)); }
      }
    }
    liste.replaceChildren(...alles);
    kasten.replaceChildren(...(pole ? [] : [u.poleKasten()]));
  }
  function infoZeigen(): void {
    an.checked = wahl.an;
    an.disabled = !u.istApp;
    probeKnopf.hidden = !u.istApp;
    schiebKnopf.hidden = !u.istApp || !u.pole();
    schiebKnopf.textContent = verschieben ? "Fertig mit Verschieben" : "Im Spiel verschieben";
    schiebKnopf.title = "Im Spiel auch mit Strg+Umschalt+G oder per Stimme: „Anzeigen verschieben“";
    lastKnopf.hidden = !u.istApp || !wahl.an || u.bildrate() == null;
    lastKnopf.disabled = messung !== null;
    info.classList.toggle("fehler", wahl.an && fenster.vollbild);
    info.textContent = messung ? `Ich messe ${2 * (MESSUNG.warten + MESSUNG.messen) / 1000} Sekunden lang, erst ohne, dann mit Anzeigen. Lass das Bild im Spiel dabei möglichst gleich, am besten in der Box.` : !u.istApp ? "Die Anzeigen laufen in der GSRA-App am PC. Hier siehst du, wie sie aussehen."
      : fenster.vollbild && wahl.an ? `${simName()} läuft im exklusiven Vollbild, darüber kann Windows nichts anzeigen. Stell im Spiel unter Optionen, Grafik auf „Randloses Fenster“, dann klappt es.`
      : !wahl.an ? "Ausgeschaltet. Einmal einschalten genügt, danach erscheinen sie von selbst, sobald deine Simulation läuft."
      : lastText ? lastText
      : fenster.verdeckt ? `Eingeschaltet. Vor ${simName()} liegt gerade ein anderes Fenster, darum warten sie. Klick ins Spiel, dann sind sie da.`
      : fenster.offen && fenster.spiel ? `Läuft gerade über ${simName()}. Sag „Karte ausblenden“ oder „Anzeigen aus“, wenn du etwas nicht sehen willst.`
      : "Eingeschaltet. Sie erscheinen, sobald deine Simulation läuft.";
    vrZeigen();
  }

  // ------------------------------------------------------------ Brille (vr.rs)
  function vrZeigen(): void {
    vrAn.checked = wahl.vr.an;
    vrAn.disabled = !u.istApp;
    vrMitte.hidden = !u.istApp || !wahl.vr.an || !["bereit", "laeuft"].includes(fenster.vr ?? "");
    const zustand = !wahl.vr.an ? "aus" : fenster.vr && fenster.vr !== "aus" ? fenster.vr : "wartet";
    vrInfo.textContent = !u.istApp ? "Geht mit der GSRA-App am PC: Deine Anzeigen stehen dann vor dir im Cockpit, genauso angeordnet wie hier." : VR_TEXT[zustand] ?? VR_TEXT.wartet;
    vrRegler.classList.toggle("aus", !wahl.vr.an);
  }
  function vrSenden(): void {
    const { an: ein, ...lage } = wahl.vr;
    void befehl("anzeigen_vr", { an: ein && wahl.an, lage });
  }
  let vrTakt = 0;
  function vrReglerBauen(): void {
    vrRegler.replaceChildren(...VR_REGLER.map(([k, name, schritt, text]) => {
      const feld = neu("label", "az-stufe"), aus = neu("output", "", text(wahl.vr[k])), r = neu("input");
      r.type = "range";
      r.min = String(VR_GRENZEN[k][0]); r.max = String(VR_GRENZEN[k][1]); r.step = String(schritt); r.value = String(wahl.vr[k]);
      r.addEventListener("input", () => {
        wahl.vr[k] = Number(r.value);
        aus.textContent = text(wahl.vr[k]);
        window.clearTimeout(vrTakt);
        vrTakt = window.setTimeout(() => { merken(); vrSenden(); }, 60);
      });
      feld.append(neu("span", "", name), aus, r);
      return feld;
    }), Object.assign(neu("button", "link-knopf", "Lage zurücksetzen"), { type: "button", onclick: () => { Object.assign(wahl.vr, VR_STANDARD); merken(); vrReglerBauen(); vrSenden(); } }));
  }
  vrAn.addEventListener("change", () => {
    wahl.vr.an = vrAn.checked;
    // Wer die Brille einschaltet, will die Anzeigen sehen
    if (vrAn.checked && !wahl.an) einschalten(true); else { merken(); vrSenden(); infoZeigen(); }
  });
  vrMitte.addEventListener("click", () => void befehl("anzeigen_vr_mitte", {}));

  function einschalten(ein: boolean): void {
    wahl.an = ein;
    lastText = "";
    merken();
    infoZeigen();
    void befehl("anzeigen_setzen", { an: ein });
    vrSenden();
  }
  an.addEventListener("change", () => { versteckt = false; einschalten(an.checked); });
  probeKnopf.addEventListener("click", () => {
    probeBis = performance.now() + PROBE_S * 1000;
    probeKnopf.disabled = true;
    window.setTimeout(() => { probeKnopf.disabled = false; }, PROBE_S * 1000);
    void befehl("anzeigen_ausprobieren", { sekunden: PROBE_S }).then((ok) => { if (ok) { u.hinweis(`Die Anzeigen liegen jetzt ${PROBE_S} Sekunden über deinem Bildschirm.`, "ok"); probeTakt(); } else probeKnopf.disabled = false; });
  });
  /** „Leistung prüfen“: dasselbe wie aus- und wieder einschalten, nur gemessen */
  lastKnopf.addEventListener("click", () => {
    if (messung || !wahl.an) return;
    const m = (messung = new LeistungsMessung(performance.now()));
    let an = false;
    infoZeigen();
    void befehl("anzeigen_setzen", { an: false });
    const schritt = () => {
      const jetzt = performance.now(), p = m.phase(jetzt);
      m.messen(jetzt, u.bildrate());
      if (p !== "ohne" && !an) { an = true; void befehl("anzeigen_setzen", { an: wahl.an }); }
      if (p !== "fertig") { window.setTimeout(schritt, 200); return; }
      messung = null;
      lastText = leistungText(m.ergebnis());
      infoZeigen();
      u.hinweis(lastText, "ok");
    };
    schritt();
  });
  /** Wird es im Spiel eng, zeichnen die Anzeigen seltener; antwortet ihr Fenster nicht mehr, kommt ein frisches */
  function aufpassen(jetzt: number): void {
    if (fenster.offen && !beispiel() && spar.messen(jetzt, u.bildrate())) aufbauSenden(true);
    if (lastKnopf.hidden && wahl.an && u.bildrate() != null) infoZeigen(); // ab jetzt lässt sich messen
    if (!fenster.offen || jetzt - lebt < 12_000 || jetzt - erneuert < 30_000) return;
    erneuert = lebt = jetzt;
    void befehl("anzeigen_neu", {});
  }
  /** Direkt über dem Spiel verschieben: Das Fenster nimmt Klicks an, bis „Fertig“ kommt */
  function schieben(ein: boolean): void {
    if (ein === verschieben || (ein && !u.pole())) return;
    verschieben = ein;
    versteckt = false;
    satz = liveSatz();
    infoZeigen();
    void befehl("anzeigen_bearbeiten", { an: ein }).then((ok) => {
      if (!ok) { verschieben = false; infoZeigen(); return; }
      aufbauSenden(true);
      if (ein) probeTakt(); else { listeBauen(); anordnen(); reglerZeigen(); }
    });
  }
  schiebKnopf.addEventListener("click", () => schieben(!verschieben));
  deck.min = String(DECKKRAFT.min * 100);
  deck.max = String(DECKKRAFT.max * 100);
  deck.addEventListener("input", () => { wahl.deckkraft = Number(deck.value) / 100; speichern(); });
  logo.addEventListener("change", () => { wahl.logo = logo.checked; speichern(); });
  zurueck.addEventListener("click", () => {
    const t = teile();
    for (const a of ANZEIGEN) t[a.art] = { ...teilStandard(a.art), an: t[a.art].an };
    listeBauen();
    speichern();
  });
  je.addEventListener("change", () => {
    wahl.je = je.checked;
    // beim ersten Einschalten beginnen alle drei mit der bisherigen Anordnung
    if (je.checked && SAETZE.every(([s]) => standardAnordnung(wahl.saetze[s]))) for (const [s] of SAETZE) wahl.saetze[s] = wahlPruefen({ saetze: { immer: wahl.saetze.immer } }).saetze.immer;
    satz = liveSatz();
    listeBauen();
    speichern();
  });
  saetze.append(...SAETZE.map(([s, name]) => { const b = neu("button", "", name); b.type = "button"; b.dataset.satz = s; b.addEventListener("click", () => { satz = s; gewaehlt = null; listeBauen(); anordnen(); reglerZeigen(); }); return b; }));
  stilFeld.append(...STILE.map(([s, name]) => { const b = neu("button", "", name); b.type = "button"; b.dataset.stil = s; b.addEventListener("click", () => { wahl.stil = s as Stil; speichern(); }); return b; }));
  fertigeBauen();
  vrReglerBauen();
  ziehenEinrichten(schirm, bild, { darf: u.pole, masse, waehlen, aendern: (a) => uebernehmen(a, satz) });
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => { if (seite.classList.contains("aktiv")) masse(); }).observe(schirm);

  // ------------------------------------------------------------ Fenster über dem Spiel
  async function befehl(name: string, inhalt: Record<string, unknown>): Promise<boolean> {
    if (!u.istApp) return false;
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke(name, inhalt);
      return true;
    } catch {
      u.hinweis("Die Anzeigen ließen sich nicht öffnen. Starte die App einmal neu.", "fehler");
      return false;
    }
  }
  function aufbauSenden(sofort = false): void {
    if (!fenster.offen) return;
    const t = versteckt && !verschieben ? [] : geltende(wahl.saetze[liveSatz()], u.pole()), will = (a: AnzeigeArt) => t.some((x) => x.art === a);
    const leer = nichtsZuZeigen();
    const a: Aufbau = { teile: t, deckkraft: wahl.deckkraft, stil: wahl.stil, logo: logoAn(wahl, u.pole()), bremse: will("bremse") && !leer ? bremseJetzt() : null, karte: will("karte") && !leer ? karteJetzt() : null };
    // Die Vorlage ist groß und ändert sich selten: eigene Nachricht, nur wenn es eine andere ist
    const v = (will("pedale") || will("lenkrad")) && !leer ? vorlageJetzt(wahl.saetze[liveSatz()]) : null;
    if (v !== vorlageGeschickt) { vorlageGeschickt = v; senden("gsra://anzeigen-vorlage", v); }
    const inhalt = { ...a, farben: farben(), sehen: sehen(), bearbeiten: verschieben, sparsam: spar.sparsam, vr: fenster.vr === "laeuft" }, neuer = JSON.stringify(inhalt);
    if (!sofort && neuer === kennung) return;
    kennung = neuer;
    letzterAufbau = performance.now();
    senden("gsra://anzeigen-aufbau", inhalt);
  }
  function standSenden(jetzt: number): void {
    if (!fenster.offen || jetzt - letzterStand < 95 || nichtsZuZeigen()) return;
    letzterStand = jetzt;
    if (jetzt - letzterAufbau > 2000) { letzterAufbau = jetzt; aufbauSenden(); }
    const w = wunsch(wahl.saetze[liveSatz()]);
    senden("gsra://anzeigen-werte", beispiel() ? beispielStand(jetzt / 1000, w) : u.stand(w));
  }
  /** „Ausprobieren“ und Verschieben ohne iRacing: Beispielwerte im Takt schicken */
  let taktet = false;
  function probeTakt(): void {
    if (taktet) return;
    taktet = true;
    const schritt = () => {
      const jetzt = performance.now();
      if (jetzt > probeBis && !verschieben) { taktet = false; return; }
      if (beispiel()) {
        standSenden(jetzt);
        const t = jetzt / 1000;
        if (fenster.offen) senden("gsra://proben", Array.from({ length: 6 }, (_, i) => beispielProbe(t - (5 - i) / 60)));
      }
      window.setTimeout(schritt, 100);
    };
    schritt();
  }
  if (u.istApp) void (async () => {
    const [{ listen, emitTo }, { invoke }] = await Promise.all([import("@tauri-apps/api/event"), import("@tauri-apps/api/core")]);
    senden = (name, inhalt) => void emitTo("anzeigen", name, inhalt).catch(() => undefined);
    const uebernehmenStand = (s: FensterStand) => {
      const war = fenster;
      fenster = s;
      if (!s.spiel && !messung) lastText = "";
      infoZeigen();
      if (s.offen && !war.offen) { lebt = performance.now(); vorlageGeschickt = undefined; aufbauSenden(true); }
      if (s.vollbild && !war.vollbild && wahl.an) u.hinweis(`Deine Anzeigen kommen nicht über das exklusive Vollbild. Stell ${simName()} auf „Randloses Fenster“.`, "fehler");
      if (s.vollbild && !war.vollbild && wahl.an) u.sagen("Deine Anzeigen sind an, aber über dem Vollbild kann Windows sie nicht zeigen. Stell das Spiel in den Grafik-Optionen auf randloses Fenster.", "Your overlays are on, but Windows can't show them over exclusive fullscreen. Set the game to borderless window in the graphics options.");
    };
    await listen("gsra://anzeigen-lebt", () => { lebt = performance.now(); });
    await listen<FensterStand>("gsra://anzeigen-stand", (e) => uebernehmenStand(e.payload));
    // Das Fenster ist geladen und hört zu: Aufbau und ersten Stand schicken
    await listen("gsra://anzeigen-bereit", () => { fenster.offen = true; vorlageGeschickt = undefined; aufbauSenden(true); letzterStand = 0; standSenden(performance.now()); if (beispiel() && !nichtsZuZeigen()) senden("gsra://anzeigen-funk", { name: "Renningenieur", text: BEISPIEL_FUNK }); });
    // Im Spiel verschoben: nur im Verschiebe-Modus, nur bekannte Anzeigen, jede Zahl geprüft
    await listen<Record<string, unknown> | null>("gsra://anzeigen-aendern", ({ payload: a }) => {
      if (!verschieben || !a) return;
      if (a.fertig === true) { schieben(false); return; }
      const zahl = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : undefined);
      if (istAnzeige(a.art)) uebernehmen({ art: a.art, x: zahl(a.x), y: zahl(a.y), g: zahl(a.g), an: typeof a.an === "boolean" ? a.an : undefined }, liveSatz());
    });
    // Tastenkürzel im Spiel (anzeigen.rs)
    await listen("gsra://anzeigen-taste", () => schieben(!verschieben));
    uebernehmenStand(await invoke<FensterStand>("anzeigen_stand"));
    if (wahl.an) { await invoke("anzeigen_setzen", { an: true }); vrSenden(); }
  })().catch(() => undefined);

  /** Per Stimme (anzeigen-befehl.ts): Einzelne Anzeigen bleiben so, „alle aus“ gilt nur, bis du sie zurückholst oder die App neu startest */
  function sprachbefehl(b: AnzeigenBefehl, code: string): string {
    const de = code === "de", en = code === "en", sagen = (d: string, e: string) => (de ? d : en ? e : "");
    if (!u.istApp) return sagen("Die Anzeigen gibt es nur in der App am PC.", "The overlays only work in the app on your PC.");
    if (b.was === "mitte") {
      if (fenster.vr !== "laeuft" && fenster.vr !== "bereit") return sagen("Deine Brille ist gerade nicht verbunden.", "Your headset isn't connected right now.");
      void befehl("anzeigen_vr_mitte", {});
      return sagen("Liegt vor dir.", "Right in front of you.");
    }
    if (b.was === "verschieben" || b.was === "fertig") {
      if (!u.pole()) return sagen("Verschieben kannst du die Anzeigen mit dem Pole-Abo.", "Moving the overlays is part of the Pole plan.");
      schieben(b.was === "verschieben");
      return b.was === "verschieben" ? sagen("Zieh sie mit der Maus. Sag fertig, wenn es passt.", "Drag them with the mouse. Say done when you're happy.") : sagen("Gespeichert.", "Saved.");
    }
    if (b.art === "alle") {
      versteckt = b.was === "aus";
      if (b.was !== "aus" && !wahl.an) einschalten(true); else aufbauSenden(true);
      return b.was === "aus" ? sagen("Anzeigen sind aus.", "Overlays off.") : sagen("Anzeigen sind da.", "Overlays on.");
    }
    const pole = u.pole(), ziel = liveSatz(), t = wahl.saetze[ziel];
    if (b.art === "logo") {
      if (!pole) return sagen("Das Logo kannst du mit einem Abo ausblenden.", "You can hide the logo with a paid plan.");
      wahl.logo = b.was === "an";
      speichern();
      return wahl.logo ? sagen("Das Logo ist da.", "The logo is on.") : sagen("Das Logo ist weg.", "The logo is gone.");
    }
    const i = anzeigeInfo(b.art);
    if ((i.pole || b.was === "groesser" || b.was === "kleiner") && !pole) return sagen(`${i.name} gehört zum Pole-Abo.`, "That overlay is part of the Pole plan.");
    if (b.was === "groesser" || b.was === "kleiner") { uebernehmen({ art: b.art, g: t[b.art].g + (b.was === "groesser" ? 0.15 : -0.15), an: true }, ziel); return ""; }
    versteckt = false;
    uebernehmen({ art: b.art, an: b.was === "an" }, ziel);
    if (b.was === "an" && !wahl.an) einschalten(true);
    return b.was === "an" ? sagen(`${i.name} ist da.`, "It's on.") : sagen(`${i.name} ist weg.`, "It's gone.");
  }

  const zeigen = () => {
    if (!wahl.je || !u.pole()) satz = "immer"; else if (satz === "immer") satz = liveSatz();
    listeBauen();
    anzeigenFarben(schirm);
    anordnen();
    reglerZeigen();
    infoZeigen();
    masse();
    if (!laufend) laufend = requestAnimationFrame(vorschau);
  };
  document.addEventListener("visibilitychange", () => { if (!laufend && seite.classList.contains("aktiv")) laufend = requestAnimationFrame(vorschau); });
  return {
    zeigen,
    auffrischen: () => { if (seite.classList.contains("aktiv")) zeigen(); aufbauSenden(true); },
    proben: (l) => {
      const jetzt = performance.now();
      if (laufend) bild.probenDa(l, jetzt);
      aufpassen(jetzt);
      if (!fenster.offen) return;
      if (!u.echt()) senden("gsra://proben", l);
      standSenden(jetzt);
    },
    funk: (name, text) => {
      if (laufend) bild.funkSetzen(name, text, performance.now());
      if (fenster.offen) senden("gsra://anzeigen-funk", { name, text: text.slice(0, 400) });
    },
    anruf: (karte) => { if (fenster.offen) senden("gsra://anzeigen-anruf", karte); },
    befehl: sprachbefehl,
    schiebt: () => verschieben,
  };
}
