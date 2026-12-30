// KI-Stimmen (Wunsch 22.12.): frei erfundene Stimmen zum Auswählen. Feste Ansagen und Rundenzeiten sind fertig
// aufgenommen (stimmpaket.rs) und kommen sofort; freie Sätze – etwa mit Fahrernamen – spricht das kleine Stimm-Modell
// auf dem PC mit derselben Stimme (stimme.rs). Fehlt das Modell, spricht diese Sätze die Windows-Stimme.
// Es gilt immer nur eins: KI-Stimme oder eigene Stimme (eigene-stimme.ts) – die beiden sagen sich über „gsra-stimme“ ab.
import { stimmeAusApp, stimmeGewaehlt, type Aufruf, type Fortschritt, type Stand } from "./eigene-stimme.ts";
import { putzen, zerlegen } from "./aufnahmen.ts";
import { aufnahmenSetzen, eigeneStimmeSetzen, type FunkEinstellungen, sprechen } from "./funk.ts";

interface KiStimme { id: string; titel: string; groesse_mb: number; installiert: boolean }
interface Liste { laedt: boolean; stimmen: KiStimme[] }

const SPEICHER = "gsra-ki-stimme";
const $ = <T extends HTMLElement = HTMLElement>(id: string) => {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Element #${id} fehlt`);
  return e as T;
};
const merken = (id: string) => { try { localStorage.setItem(SPEICHER, id); } catch { /* egal */ } };
const fehlertext = (err: unknown, sonst: string) => (typeof err === "string" ? err : sonst);

/** Hörprobe nur aus Sätzen, die in dieser Stimme wirklich aufgenommen sind (Fund 24.12.: „Du liegst auf Platz 3“ fehlte in
 *  drei von fünf Stimmen – dann sprach das kleine Modell die ganze Probe) */
export function probeSatz(hat: (k: string) => boolean): string {
  const gibtEs = (s: string) => zerlegen(s, hat) !== null;
  const teile = [["Neue Bestzeit: 1:27,1.", "Neue Bestzeit: 1:31,4.", "Neue Bestzeit: 1:35,2."], ["Stark!"],
    ["Du liegst auf Platz 3.", "Du liegst auf Platz 2.", "Du liegst auf Platz 10.", "Du liegst auf Platz 11.", "Letzte Runde."]].map((g) => g.find(gibtEs));
  return teile.filter(Boolean).join(" ") || "Neue Bestzeit: 1:27,1. Stark!";
}

export async function kiStimmenEinrichten(istApp: boolean, hinweis: (t: string, art?: "ok" | "fehler") => void,
  funk: () => FunkEinstellungen, name: () => string): Promise<void> {
  if (!istApp) return;
  const { invoke } = await import("@tauri-apps/api/core");
  const { listen } = await import("@tauri-apps/api/event");
  const aufrufen = invoke as Aufruf;
  let liste = await aufrufen<Liste>("stimmpakete");
  if (!liste.stimmen.length) return; // noch keine fertigen Stimmen: Der Bereich bleibt verborgen
  let modell = await aufrufen<Stand>("stimme_status");
  let gemerkt = "";
  try { gemerkt = localStorage.getItem(SPEICHER) ?? ""; } catch { /* egal */ }
  /** ausgewählt (vielleicht noch nicht geladen) und was gerade wirklich spricht: „<Name>“, „<Name>+“ mit freien Sätzen */
  let wahl = liste.stimmen.some((s) => s.id === gemerkt) ? gemerkt : "";
  let spricht = "";
  let laedt: "" | "stimme" | "modell" = "";
  let hatAufnahme: (k: string) => boolean = () => false;

  const gewaehlt = () => liste.stimmen.find((s) => s.id === wahl);
  const anwenden = async () => {
    const s = gewaehlt();
    const soll = !s?.installiert ? "" : modell.installiert ? `${s.id}+` : s.id;
    if (soll === spricht) return;
    const vorher = spricht;
    spricht = soll;
    if (!s || !soll) {
      aufnahmenSetzen(null);
      eigeneStimmeSetzen(null);
      await aufrufen("stimmpaket_schliessen");
      return;
    }
    stimmeGewaehlt("ki"); // eigene Stimme aus
    if (vorher.replace("+", "") !== s.id) {
      aufnahmenSetzen(null);
      let schluessel: Set<string>;
      try {
        schluessel = new Set(await aufrufen<string[]>("stimmpaket_oeffnen", { id: s.id }));
      } catch (err) {
        if (spricht === soll) spricht = "";
        throw err;
      }
      if (spricht !== soll) return; // inzwischen anders entschieden
      const lesen = new OfflineAudioContext(1, 1, 48_000);
      hatAufnahme = (k) => schluessel.has(k);
      aufnahmenSetzen({
        sprache: "de",
        hat: (k) => schluessel.has(k),
        laden: async (k) => {
          const puffer = await lesen.decodeAudioData(await aufrufen<ArrayBuffer>("stimmpaket_ton", { schluessel: k }));
          return { rate: puffer.sampleRate, ton: putzen(puffer.getChannelData(0), puffer.sampleRate, k) };
        },
      });
    }
    eigeneStimmeSetzen(modell.installiert ? { ...stimmeAusApp(aufrufen, true), wieAufnahmen: true } : null);
    if (modell.installiert) void aufrufen("stimme_vorbereiten"); // der erste freie Satz kommt dann schneller
  };

  const auswahl = $("kiAuswahl");
  const chip = (id: string, titel: string, text: string) => {
    const l = document.createElement("label"), i = document.createElement("input"), s = document.createElement("span");
    const kopf = document.createElement("strong"), klein = document.createElement("small");
    i.type = "radio";
    i.name = "kiStimme";
    i.value = id;
    kopf.textContent = titel;
    klein.textContent = text;
    s.append(kopf, klein);
    l.append(i, s);
    i.addEventListener("change", () => {
      wahl = id;
      if (!id || gewaehlt()?.installiert) merken(id);
      void uebernehmen();
    });
    return l;
  };
  const chips = () => {
    auswahl.replaceChildren(chip("", "Keine", "Windows- oder eigene Stimme"),
      ...liste.stimmen.map((s) => chip(s.id, s.titel, s.installiert ? "KI-Stimme, geladen" : `KI-Stimme, ${s.groesse_mb} MB`)));
  };
  const zeigen = () => {
    for (const i of auswahl.querySelectorAll<HTMLInputElement>("input")) {
      i.checked = i.value === wahl;
      i.disabled = laedt !== "";
    }
    const s = gewaehlt();
    const mb = s ? (s.installiert ? 0 : s.groesse_mb) + modell.fehlt_mb : 0;
    const knopf = $<HTMLButtonElement>("kiLaden");
    knopf.hidden = !s || laedt !== "" || mb === 0;
    knopf.textContent = s?.installiert ? `Freie Sätze ergänzen (einmalig ${mb} MB)` : `${s?.titel ?? ""} laden (${mb} MB)`;
    $("kiBalken").hidden = laedt === "";
    $<HTMLButtonElement>("kiProbe").disabled = !s?.installiert || laedt !== "";
    $("kiStand").textContent = laedt || !s ? "" : !s.installiert ? "" : modell.installiert ? "Bereit – auch für freie Sätze."
      : "Bereit für feste Ansagen und Zeiten. Freie Sätze spricht bis dahin die Windows-Stimme.";
  };
  const uebernehmen = async () => {
    zeigen();
    try {
      await anwenden();
    } catch (err) {
      const text = fehlertext(err, "Die Stimme ließ sich nicht öffnen.");
      $("kiStand").textContent = text;
      hinweis(text, "fehler");
    }
  };
  const neuLesen = async () => {
    [liste, modell] = await Promise.all([aufrufen<Liste>("stimmpakete"), aufrufen<Stand>("stimme_status")]);
    chips();
  };

  chips();
  $("kiBereich").hidden = false;
  await uebernehmen();

  /** neue Fassung einer Stimme, die schon geladen war (ohne Klick): nur die Aufnahmen, nie ungefragt das große Modell */
  let auffrischen = false;
  // Erst die Aufnahmen, dann (einmalig für alle Stimmen) das Modell für freie Sätze
  const starten = async (was: "stimme" | "modell") => {
    laedt = was;
    $("kiBalkenWert").style.width = "0%";
    zeigen();
    try {
      await (was === "stimme" ? aufrufen("stimmpaket_installieren", { id: wahl }) : aufrufen("stimme_installieren"));
    } catch (err) {
      laedt = "";
      zeigen();
      hinweis(fehlertext(err, "Das Laden ließ sich nicht starten."), "fehler");
    }
  };
  const fortschritt = (was: "stimme" | "modell") => async (e: { payload: Fortschritt }) => {
    const f = e.payload;
    if (laedt !== was) {
      // das Modell wurde über „Eigene Stimme“ geladen
      if (f.fertig) { await neuLesen(); await uebernehmen(); }
      return;
    }
    $("kiBalkenWert").style.width = `${Math.max(0, Math.min(100, f.prozent))}%`;
    if (f.fehler) {
      laedt = "";
      zeigen();
      $("kiStand").textContent = f.fehler;
      hinweis(f.fehler, "fehler");
    } else if (f.fertig) {
      await neuLesen();
      if (was === "stimme") merken(wahl);
      laedt = "";
      await uebernehmen();
      if (auffrischen) hinweis(`${gewaehlt()?.titel ?? "Deine KI-Stimme"} ist auf dem neuesten Stand.`, "ok");
      else if (!modell.installiert && !modell.laedt) await starten("modell");
      else hinweis(`${gewaehlt()?.titel ?? "Die KI-Stimme"} ist bereit. Hör dir die Probe an.`, "ok");
    } else $("kiStand").textContent = `${was === "stimme" ? "Ansagen werden geladen" : "Modell für freie Sätze wird geladen"} … ${f.prozent} %`;
  };
  await listen<Fortschritt>("gsra://stimmpaket-laden", fortschritt("stimme"));
  await listen<Fortschritt>("gsra://stimme-laden", fortschritt("modell"));
  $("kiLaden").addEventListener("click", () => { auffrischen = false; void starten(gewaehlt()?.installiert ? "modell" : "stimme"); });
  // Gemerkt wird nur, was schon geladen war. Fehlt es, kennt die App jetzt eine neuere Fassung (rund 30 MB) – ohne das spräche
  // nach dem Update plötzlich wieder die Windows-Stimme
  if (wahl && !gewaehlt()?.installiert && !liste.laedt) { auffrischen = true; await starten("stimme"); }
  $("kiProbe").addEventListener("click", () => {
    const e = { ...funk(), vorlesen: true };
    void sprechen(probeSatz(hatAufnahme), e, { sprache: "de", sofort: true });
    if (modell.installiert) void sprechen(`Hier ist ${name()}. Vor dir fährt Weber, etwa 2,5 Sekunden.`, e, { sprache: "de" });
  });
  document.addEventListener("gsra-stimme", (e) => {
    if ((e as CustomEvent<string>).detail !== "eigene" || !wahl) return;
    wahl = "";
    merken("");
    void uebernehmen();
  });
}
