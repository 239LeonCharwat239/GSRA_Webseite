// Einstellseite „Anzeigen“ und die Verbindung zum Fenster über dem Spiel (anzeigen.rs, anzeigen-fenster.ts).
//  * Ein Schalter oben, alles andere geht schon: ab Werk liegen die Anzeigen an geprüften Plätzen, ohne sich zu überdecken.
//  * Vorschau = kleiner Bildschirm mit denselben Anzeigen; mit Pole-Abo zieht man sie dort an ihren Platz (Maus, Finger, Pfeiltasten).
//  * Das Hauptfenster rechnet und schickt fertige Texte; das Fenster über dem Spiel zeichnet nur.
import type { Probe } from "./typen.ts";
import {
  ANZEIGEN, anzeigeInfo, DECKKRAFT, geltende, GROESSE, lageAus, platzAuf, teilStandard, wahlPruefen, wahlStandard,
  type AnzeigeArt, type AnzeigenWahl, type AnzeigeStand, type Aufbau, type BremsVorlage, type KartenBild,
} from "./anzeigen.ts";
import { AnzeigenBild, anzeigenFarben } from "./anzeigen-bild.ts";
import { BEISPIEL_FUNK, beispielBremse, beispielKarte, beispielProbe, beispielStand } from "./anzeigen-beispiel.ts";
import { farben } from "./farbwelt.ts";
import { sehen } from "./farbsehen.ts";

const SCHLUESSEL = "gsra_anzeigen";
/** so lange zeigt „Ausprobieren“ die Anzeigen über dem Bildschirm */
const PROBE_S = 12;

/** Antwort von anzeigen.rs */
export type FensterStand = { spiel: boolean; vollbild: boolean; offen: boolean; breite: number; hoehe: number };
export type AnzeigenUmgebung = {
  istApp: boolean;
  pole: () => boolean;
  /** Es kommen gerade Werte an (iRacing, Demo oder Wiedergabe) */
  laeuft: () => boolean;
  /** … und zwar aus iRacing – dann schickt anzeigen.rs die Messpunkte selbst */
  echt: () => boolean;
  stand: () => AnzeigeStand;
  bremse: () => BremsVorlage | null;
  karte: () => KartenBild | null;
  poleKasten: () => HTMLElement;
  hinweis: (text: string, art?: "ok" | "fehler") => void;
};
export type Anzeigen = { zeigen: () => void; proben: (liste: readonly Probe[]) => void; funk: (name: string, text: string) => void; auffrischen: () => void };

type Senden = (name: string, inhalt: unknown) => void;

export function anzeigenEinrichten(seite: HTMLElement, u: AnzeigenUmgebung): Anzeigen {
  const hol = <T extends HTMLElement>(id: string): T => seite.querySelector<T>(`#${id}`)!;
  const schirm = hol("azSchirm"), an = hol<HTMLInputElement>("azAn"), liste = hol("azListe"), info = hol("azInfo"), probeKnopf = hol<HTMLButtonElement>("azProbe");
  const groesse = hol<HTMLInputElement>("azGroesse"), groesseName = hol("azGroesseName"), groesseFeld = hol("azGroesseFeld"), deck = hol<HTMLInputElement>("azDeckkraft"), zurueck = hol<HTMLButtonElement>("azZurueck");
  const tipp = hol("azTipp"), kasten = hol("azPole");
  const bild = new AnzeigenBild(schirm);
  let wahl: AnzeigenWahl = (() => { try { return wahlPruefen(JSON.parse(localStorage.getItem(SCHLUESSEL) ?? "null")); } catch { return wahlStandard(); } })();
  let gewaehlt: AnzeigeArt | null = null;
  let fenster: FensterStand = { spiel: false, vollbild: false, offen: false, breite: 0, hoehe: 0 };
  let senden: Senden = () => undefined;
  let probeBis = 0;
  let letzterStand = 0, letzterAufbau = 0, kennung = "";
  let laufend = 0;

  const merken = () => { try { localStorage.setItem(SCHLUESSEL, JSON.stringify(wahl)); } catch { /* Speicher gesperrt: gilt bis zum Neustart */ } };
  const beispiel = () => !u.laeuft();
  /** Fund im Probelauf 25.12.: Startete iRacing, standen kurz Beispielwerte über dem Spiel. Ausgedachtes darf dort nur beim Ausprobieren stehen. */
  const nichtsZuZeigen = () => beispiel() && performance.now() > probeBis;
  const bremseJetzt = () => (beispiel() ? beispielBremse() : u.bremse()), karteJetzt = () => (beispiel() ? beispielKarte() : u.karte());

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
      const s = bsp ? beispielStand(t) : u.stand();
      bild.standSetzen(s);
      if (bsp) bild.probenDa(Array.from({ length: 6 }, (_, i) => beispielProbe(t - (5 - i) / 60)), jetzt);
      if (!vorschauKarte || jetzt - vorschauAufbau > 2000) {
        vorschauAufbau = jetzt;
        vorschauKarte = karteJetzt();
        bild.karteSetzen(vorschauKarte);
        bild.bremseSetzen(bremseJetzt());
        if (bsp) bild.funkSetzen("Renningenieur", BEISPIEL_FUNK, jetzt);
      }
    }
    bild.zeichnen(jetzt);
  }
  let letzteVorschau = 0, vorschauAufbau = 0;

  function anordnen(): void {
    const pole = u.pole();
    bild.anordnen(geltende(wahl, pole), wahl.deckkraft);
    schirm.classList.toggle("az-bearbeiten", pole);
    for (const g of geltende(wahl, pole)) {
      const e = bild.element(g.art);
      if (!e) continue;
      e.classList.toggle("gewaehlt", pole && g.art === gewaehlt);
      if (pole) { e.tabIndex = 0; e.setAttribute("role", "group"); e.setAttribute("aria-label", `${anzeigeInfo(g.art).name}, mit den Pfeiltasten verschieben`); } else e.removeAttribute("tabindex");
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
    gewaehlt = art;
    anordnen();
    reglerZeigen();
  }
  function reglerZeigen(): void {
    const pole = u.pole(), art = pole && gewaehlt && wahl.teile[gewaehlt].an ? gewaehlt : null;
    groesseFeld.hidden = !art;
    if (art) {
      groesseName.textContent = anzeigeInfo(art).name;
      groesse.value = String(Math.round(wahl.teile[art].g * 100));
    }
    deck.value = String(Math.round(wahl.deckkraft * 100));
    zurueck.hidden = !pole || ANZEIGEN.every((a) => { const t = wahl.teile[a.art], s = teilStandard(a.art); return t.x === s.x && t.y === s.y && t.g === s.g; });
    tipp.textContent = `${beispiel() ? "Beispielwerte. " : ""}${pole ? "Zieh eine Anzeige an ihren Platz oder klick sie an und nimm die Pfeiltasten." : "Diese drei Anzeigen liegen an festen Plätzen."}`;
  }
  function listeBauen(): void {
    const pole = u.pole();
    liste.replaceChildren(...ANZEIGEN.map((a) => {
      const zeile = document.createElement("label"), kaestchen = document.createElement("input"), text = document.createElement("span"), name = document.createElement("strong"), was = document.createElement("small");
      const gesperrt = a.pole && !pole;
      zeile.className = `schalter az-zeile${gesperrt ? " gesperrt" : ""}`;
      kaestchen.type = "checkbox";
      kaestchen.checked = !gesperrt && wahl.teile[a.art].an;
      kaestchen.disabled = gesperrt;
      name.textContent = a.name;
      was.textContent = a.text;
      if (gesperrt) {
        const e = document.createElement("span");
        e.className = "etikett warn";
        e.textContent = "Pole";
        name.append(e);
      }
      text.append(name, was);
      zeile.append(kaestchen, text);
      kaestchen.addEventListener("change", () => {
        wahl.teile[a.art].an = kaestchen.checked;
        gewaehlt = kaestchen.checked && pole ? a.art : gewaehlt === a.art ? null : gewaehlt;
        speichern();
      });
      return zeile;
    }));
    kasten.replaceChildren(...(pole ? [] : [u.poleKasten()]));
  }
  function infoZeigen(): void {
    an.checked = wahl.an;
    an.disabled = !u.istApp;
    probeKnopf.hidden = !u.istApp;
    info.classList.toggle("fehler", wahl.an && fenster.vollbild);
    info.textContent = !u.istApp ? "Die Anzeigen laufen in der GSRA-App am PC. Hier siehst du, wie sie aussehen."
      : fenster.vollbild && wahl.an ? "iRacing läuft im exklusiven Vollbild, darüber kann Windows nichts anzeigen. Stell in iRacing unter Optionen, Grafik auf „Randloses Fenster“, dann klappt es."
      : !wahl.an ? "Ausgeschaltet. Einmal einschalten genügt, danach erscheinen sie von selbst, sobald iRacing läuft."
      : fenster.offen && fenster.spiel ? "Läuft gerade über iRacing."
      : "Eingeschaltet. Sie erscheinen, sobald iRacing läuft. In der VR-Brille sind sie nicht zu sehen.";
  }

  an.addEventListener("change", () => {
    wahl.an = an.checked;
    merken();
    infoZeigen();
    void befehl("anzeigen_setzen", { an: wahl.an });
  });
  probeKnopf.addEventListener("click", () => {
    probeBis = performance.now() + PROBE_S * 1000;
    probeKnopf.disabled = true;
    window.setTimeout(() => { probeKnopf.disabled = false; }, PROBE_S * 1000);
    void befehl("anzeigen_ausprobieren", { sekunden: PROBE_S }).then((ok) => { if (ok) { u.hinweis(`Die Anzeigen liegen jetzt ${PROBE_S} Sekunden über deinem Bildschirm.`, "ok"); probeTakt(); } else probeKnopf.disabled = false; });
  });
  groesse.min = String(GROESSE.min * 100);
  groesse.max = String(GROESSE.max * 100);
  deck.min = String(DECKKRAFT.min * 100);
  deck.max = String(DECKKRAFT.max * 100);
  groesse.addEventListener("input", () => { if (gewaehlt) { wahl.teile[gewaehlt].g = Number(groesse.value) / 100; speichern(); } });
  deck.addEventListener("input", () => { wahl.deckkraft = Number(deck.value) / 100; speichern(); });
  zurueck.addEventListener("click", () => {
    for (const a of ANZEIGEN) wahl.teile[a.art] = { ...teilStandard(a.art), an: wahl.teile[a.art].an };
    speichern();
  });

  const artVon = (e: Event): AnzeigeArt | null => (e.target instanceof Element ? ((e.target.closest<HTMLElement>("[data-anzeige]")?.dataset.anzeige as AnzeigeArt | undefined) ?? null) : null);
  let zug: { art: AnzeigeArt; dx: number; dy: number; id: number } | null = null;
  schirm.addEventListener("pointerdown", (e) => {
    if (!u.pole() || e.button !== 0) return;
    const art = artVon(e);
    waehlen(art);
    if (!art) return;
    const { b, h } = masse(), t = wahl.teile[art], r = platzAuf({ art, ...t }, b, h), k = schirm.getBoundingClientRect();
    zug = { art, id: e.pointerId, dx: e.clientX - k.left - (r.links + r.b / 2), dy: e.clientY - k.top - (r.oben + r.h / 2) };
    schirm.setPointerCapture(e.pointerId);
    bild.element(art)?.focus({ preventScroll: true });
    e.preventDefault();
  });
  schirm.addEventListener("pointermove", (e) => {
    if (!zug || e.pointerId !== zug.id) return;
    const { b, h } = masse(), k = schirm.getBoundingClientRect(), t = wahl.teile[zug.art];
    Object.assign(t, lageAus(zug.art, e.clientX - k.left - zug.dx, e.clientY - k.top - zug.dy, t.g, b, h));
    speichern();
  });
  const loslassen = (e: PointerEvent) => { if (zug?.id === e.pointerId) zug = null; };
  schirm.addEventListener("pointerup", loslassen);
  schirm.addEventListener("pointercancel", loslassen);
  schirm.addEventListener("focusin", (e) => { const art = artVon(e); if (art && art !== gewaehlt && u.pole()) waehlen(art); });
  schirm.addEventListener("keydown", (e) => {
    const art = artVon(e), schritt = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!art || !schritt || !u.pole()) return;
    e.preventDefault();
    const { b, h } = masse(), t = wahl.teile[art], r = platzAuf({ art, ...t }, b, h), weit = Math.max(1, h / (e.shiftKey ? 25 : 100));
    // die Mitte zieht beim Ziehen an – mit den Pfeiltasten muss man wieder herauskommen
    const raus = t.x === 0 && schritt[0] ? Math.max(weit, (b * 0.0105)) : weit;
    Object.assign(t, lageAus(art, r.links + r.b / 2 + schritt[0] * raus, r.oben + r.h / 2 + schritt[1] * weit, t.g, b, h));
    speichern();
  });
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
    const teile = geltende(wahl, u.pole()), will = (a: AnzeigeArt) => teile.some((t) => t.art === a);
    const leer = nichtsZuZeigen();
    const a: Aufbau = { teile, deckkraft: wahl.deckkraft, bremse: will("bremse") && !leer ? bremseJetzt() : null, karte: will("karte") && !leer ? karteJetzt() : null };
    const neu = JSON.stringify([a, farben(), sehen()]);
    if (!sofort && neu === kennung) return;
    kennung = neu;
    letzterAufbau = performance.now();
    senden("gsra://anzeigen-aufbau", { ...a, farben: farben(), sehen: sehen() });
  }
  function standSenden(jetzt: number): void {
    if (!fenster.offen || jetzt - letzterStand < 95 || nichtsZuZeigen()) return;
    letzterStand = jetzt;
    if (jetzt - letzterAufbau > 2000) { letzterAufbau = jetzt; aufbauSenden(); }
    senden("gsra://anzeigen-werte", beispiel() ? beispielStand(jetzt / 1000) : u.stand());
  }
  /** „Ausprobieren“ ohne iRacing: Beispielwerte im Takt schicken */
  function probeTakt(): void {
    const jetzt = performance.now();
    if (jetzt > probeBis) return;
    if (beispiel()) {
      standSenden(jetzt);
      const t = jetzt / 1000;
      if (fenster.offen) senden("gsra://proben", Array.from({ length: 6 }, (_, i) => beispielProbe(t - (5 - i) / 60)));
    }
    window.setTimeout(probeTakt, 100);
  }
  if (u.istApp) void (async () => {
    const [{ listen, emitTo }, { invoke }] = await Promise.all([import("@tauri-apps/api/event"), import("@tauri-apps/api/core")]);
    senden = (name, inhalt) => void emitTo("anzeigen", name, inhalt).catch(() => undefined);
    const uebernehmen = (s: FensterStand) => {
      const war = fenster;
      fenster = s;
      infoZeigen();
      if (s.offen && !war.offen) aufbauSenden(true);
      if (s.vollbild && !war.vollbild && wahl.an) u.hinweis("Deine Anzeigen kommen nicht über das exklusive Vollbild. Stell iRacing auf „Randloses Fenster“.", "fehler");
    };
    await listen<FensterStand>("gsra://anzeigen-stand", (e) => uebernehmen(e.payload));
    // Das Fenster ist geladen und hört zu: Aufbau und ersten Stand schicken
    await listen("gsra://anzeigen-bereit", () => { fenster.offen = true; aufbauSenden(true); letzterStand = 0; standSenden(performance.now()); if (beispiel() && !nichtsZuZeigen()) senden("gsra://anzeigen-funk", { name: "Renningenieur", text: BEISPIEL_FUNK }); });
    uebernehmen(await invoke<FensterStand>("anzeigen_stand"));
    if (wahl.an) await invoke("anzeigen_setzen", { an: true });
  })().catch(() => undefined);

  const zeigen = () => {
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
      if (!fenster.offen) return;
      if (!u.echt()) senden("gsra://proben", l);
      standSenden(jetzt);
    },
    funk: (name, text) => {
      if (laufend) bild.funkSetzen(name, text, performance.now());
      if (fenster.offen) senden("gsra://anzeigen-funk", { name, text: text.slice(0, 400) });
    },
  };
}
