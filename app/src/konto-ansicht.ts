// Konto-Knopf in der Kopfzeile der App: anmelden über die Webseite, Zwei-Faktor-Code, abmelden.
// Alle Texte per textContent.

import { abmelden, beiAnmeldeAenderung, codeBestaetigen, einloesen, KontoOffline, kontoLaden, pruefsumme, zufall, type Konto } from "./konto.ts";
import { ohnePfade } from "./klartext.ts";
import { anmeldeZiel, webAnsicht } from "./web-ansicht.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Element #${id} fehlt`);
  return e as T;
};

let hinweisTimer: ReturnType<typeof setTimeout> | null = null;
export function hinweis(text: string, art: "info" | "fehler" | "ok" = "info") {
  const h = $("hinweis");
  h.textContent = ohnePfade(text);
  h.className = `toast sichtbar ${art}`;
  if (hinweisTimer) clearTimeout(hinweisTimer);
  hinweisTimer = setTimeout(() => (h.className = "toast"), art === "fehler" ? 9000 : 6000);
}

let konto: Konto | null = null;
let wartet = false;
/** Gespeicherte Anmeldung da, aber gerade keine Verbindung (Fund 06.12.) – dann nicht „Anmelden“ zeigen, sondern neu versuchen */
let offline = false;
/** Name vom letzten Mal, damit der Knopf auch ohne Netz weiß, wer angemeldet ist */
const NAME = "gsra.konto-name";
const nameMerken = (n: string | null) => { try { if (n) localStorage.setItem(NAME, n); else localStorage.removeItem(NAME); } catch { /* ohne Gerätespeicher: „Offline“ */ } };
const nameGemerkt = () => { try { return localStorage.getItem(NAME)?.slice(0, 40) ?? ""; } catch { return ""; } };
const beobachter = new Set<() => void>();

/** Angemeldet und (falls eingerichtet) Zwei-Faktor bestätigt */
export const angemeldet = () => !!konto && !konto.braucheCode;
/** Angemeldet, aber die Verbindung zur GSRA fehlt gerade (der Renningenieur sagt dann nicht „melde dich an“) */
export const kontoOffline = () => offline && !konto;
/** „Melde dich an …“ – außer die Anmeldung ist da und nur die Verbindung fehlt */
export const anmeldeText = (text: string) =>
  kontoOffline() ? "Gerade keine Verbindung zur GSRA – du bist angemeldet, sobald sie wieder steht, geht es hier von selbst weiter." : text;
/** Wird aufgerufen, wenn sich die Anmeldung ändert (z. B. um die Einstellungen des Renningenieurs zu laden) */
export const beiKontoWechsel = (f: () => void) => { beobachter.add(f); };
let laufend: { geheimnis: string } | null = null;

function zeigen() {
  const knopf = $<HTMLButtonElement>("kontoKnopf");
  const menue = $("kontoMenue");
  menue.hidden = true;
  knopf.disabled = false;
  if (wartet) {
    knopf.textContent = "Bestätige im Browser …";
    knopf.title = "Anmeldung abbrechen";
  } else if (konto) {
    knopf.textContent = konto.braucheCode ? "Code eingeben" : konto.name;
    knopf.title = konto.braucheCode ? "Zwei-Faktor-Code bestätigen" : "Konto";
  } else if (offline) {
    knopf.textContent = nameGemerkt() ? `${nameGemerkt()} · offline` : "Offline";
    knopf.title = "Keine Verbindung – klicken für einen neuen Versuch";
  } else {
    knopf.textContent = "Anmelden";
    knopf.title = "Mit deinem GSRA-Konto anmelden";
  }
  $("kontoName").textContent = konto ? konto.name : "";
  // auch „ohne Verbindung“ melden, damit Hinweise nicht „Melde dich an“ stehen lassen
  const jetzt = angemeldet() ? konto?.id ?? "" : kontoOffline() ? "~offline" : "";
  if (jetzt !== zuletztGemeldet) {
    zuletztGemeldet = jetzt;
    for (const f of beobachter) f();
  }
}
let zuletztGemeldet = "";

let ladeNr = 0;
let nochmalUhr: ReturnType<typeof setTimeout> | null = null;
let nochmalWarten = 5_000;
async function aktualisieren() {
  const nr = ++ladeNr;
  let neu: Konto | null;
  let ohneNetz = false;
  try {
    neu = await kontoLaden();
  } catch (e) {
    ohneNetz = e instanceof KontoOffline;
    // ohne Netz: ein schon geladenes Konto behalten (es meldet sich nicht ab, nur weil das WLAN kurz weg ist)
    neu = ohneNetz ? konto : null;
  }
  if (nr !== ladeNr) return; // eine neuere Prüfung läuft schon
  const vorherCode = konto?.braucheCode ?? false;
  // Anmeldung gültig, aber der Name kam nicht an: den bekannten behalten und gleich noch einmal versuchen (Fund 31.12.)
  const ohneName = neu?.nameFehlt === true;
  if (neu && ohneName) neu = { ...neu, name: (konto?.id === neu.id ? konto.name : "") || nameGemerkt() || neu.name };
  konto = neu;
  offline = ohneNetz;
  if (!ohneNetz && !ohneName) nameMerken(neu && !neu.braucheCode ? neu.name : null);
  if (nochmalUhr) clearTimeout(nochmalUhr);
  nochmalUhr = null;
  if (ohneNetz || ohneName) {
    // 5 s, 10 s, 20 s … höchstens jede Minute neu versuchen (und sofort, sobald Windows wieder Netz meldet)
    nochmalUhr = setTimeout(() => void aktualisieren(), nochmalWarten);
    nochmalWarten = Math.min(60_000, nochmalWarten * 2);
  } else {
    nochmalWarten = 5_000;
  }
  zeigen();
  if (konto?.braucheCode && !vorherCode) codeFragen();
}

function codeFragen() {
  const d = $<HTMLDialogElement>("codeDialog");
  const feld = $<HTMLInputElement>("codeFeld");
  $("codeFehler").textContent = "";
  feld.value = "";
  if (!d.open) d.showModal();
  feld.focus();
}

async function starten(istApp: boolean) {
  // Web-Ansicht: die normale Anmeldung der Webseite, danach zurück hierher
  if (webAnsicht) {
    location.assign(anmeldeZiel());
    return;
  }
  if (!istApp) {
    hinweis("Die Anmeldung funktioniert in der installierten GSRA-App (nicht in der Browser-Vorschau).");
    return;
  }
  const { invoke } = await import("@tauri-apps/api/core");
  const geheimnis = zufall(32);
  laufend = { geheimnis };
  wartet = true;
  zeigen();
  try {
    await invoke("anmeldung_starten", { challenge: await pruefsumme(geheimnis), zustand: zufall(16) });
    hinweis("Im Browser hat sich die GSRA-Webseite geöffnet – bestätige dort die Anmeldung.");
  } catch (e) {
    laufend = null;
    wartet = false;
    zeigen();
    hinweis(typeof e === "string" ? e : "Die Anmeldung konnte nicht gestartet werden.", "fehler");
  }
}

async function abbrechen() {
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("anmeldung_abbrechen").catch(() => {});
  laufend = null;
  wartet = false;
  zeigen();
  hinweis("Anmeldung abgebrochen.");
}

export async function kontoStarten(istApp: boolean) {
  const knopf = $<HTMLButtonElement>("kontoKnopf");
  const menue = $("kontoMenue");
  knopf.addEventListener("click", () => {
    if (wartet) void abbrechen();
    else if (!konto && offline) void aktualisieren();
    else if (!konto) void starten(istApp);
    else if (konto.braucheCode) codeFragen();
    else menue.hidden = !menue.hidden;
  });
  document.addEventListener("click", (e) => {
    if (!menue.hidden && !menue.contains(e.target as Node) && e.target !== knopf) menue.hidden = true;
  });
  // Klick in eine eingebettete GSRA-Seite (eigenes Fenster, kein Klick hier) oder Escape: Menü zu
  window.addEventListener("blur", () => { menue.hidden = true; });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !menue.hidden) {
      menue.hidden = true;
      knopf.focus();
    }
  });
  $("abmeldenKnopf").addEventListener("click", async () => {
    await abmelden().catch(() => {});
    konto = null;
    zeigen();
    hinweis(webAnsicht ? "Du bist abgemeldet." : "Du bist in der App abgemeldet.");
  });

  // Zwei-Faktor-Code
  const form = $<HTMLFormElement>("codeForm");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const knopfOk = form.querySelector<HTMLButtonElement>("button[type=submit]");
    if (knopfOk) knopfOk.disabled = true;
    try {
      await codeBestaetigen($<HTMLInputElement>("codeFeld").value);
      $<HTMLDialogElement>("codeDialog").close();
      await aktualisieren();
      hinweis(`Angemeldet als ${konto?.name ?? "GSRA-Mitglied"}.`, "ok");
    } catch (err) {
      $("codeFehler").textContent = err instanceof Error ? err.message : "Das hat nicht geklappt.";
    } finally {
      if (knopfOk) knopfOk.disabled = false;
    }
  });
  $("codeAbbrechen").addEventListener("click", async () => {
    $<HTMLDialogElement>("codeDialog").close();
    await abmelden().catch(() => {});
    konto = null;
    zeigen();
    hinweis("Ohne Zwei-Faktor-Code bleibt die App abgemeldet.");
  });

  if (istApp) {
    const { listen } = await import("@tauri-apps/api/event");
    await listen<string>("gsra://anmeldung", async (e) => {
      const l = laufend;
      laufend = null;
      wartet = false;
      if (!l || typeof e.payload !== "string") return zeigen();
      $<HTMLButtonElement>("kontoKnopf").disabled = true;
      $("kontoKnopf").textContent = "Melde an …";
      try {
        await einloesen(e.payload, l.geheimnis);
        await aktualisieren();
        if (konto && !konto.braucheCode) hinweis(`Angemeldet als ${konto.name}.`, "ok");
      } catch (err) {
        zeigen();
        hinweis(err instanceof Error ? err.message : "Die Anmeldung hat nicht geklappt.", "fehler");
      }
    });
    await listen<string>("gsra://anmeldung-ende", () => {
      if (!wartet) return;
      laufend = null;
      wartet = false;
      zeigen();
      hinweis("Die Anmeldung ist abgelaufen. Starte sie bei Bedarf neu.", "fehler");
    });
  }
  // Anmeldung aufgefrischt / in einem anderen Tab an- oder abgemeldet: neu einlesen (Fund 06.12.: bisher nur beim Start)
  beiAnmeldeAenderung(() => void aktualisieren());
  window.addEventListener("online", () => { if (offline) void aktualisieren(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && offline) void aktualisieren(); });
  await aktualisieren();
}
