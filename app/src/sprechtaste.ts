import { t as inSprache } from "../../src/sprache.ts";
import { sprachtestEinrichten } from "./sprachtest.ts";
// Sprechtaste (Wunsch 26.11.): Halten, Antippen oder Signalwort – ausgelöst über den Knopf in der App, eine Taste
// auf der Tastatur oder einen Knopf am Lenkrad. Mikrofon und Spracherkennung laufen in Rust (src-tauri/src/sprache.rs,
// lenkrad.rs), der Ton verlässt den PC nie. Hier: Bedienung, Einrichtung, Installation des Sprachmodells.

type Aufruf = <T>(befehl: string, daten?: Record<string, unknown>) => Promise<T>;
interface Status {
  installiert: boolean;
  laedt: boolean;
  groesse_mb: number;
  fehlt_mb: number;
  taste: string | null;
  tasten: string[];
}
interface Meldung {
  zustand: "hoert" | "erkennt" | "text" | "fehler" | "leer" | "signal" | "dauerhaft" | "dauerhaft-aus" | "gehoert";
  text: string;
}
interface Fortschritt { prozent: number; fertig: boolean; fehler: string | null }
type Art = "halten" | "antippen" | "signalwort";
/** Belegung: Tastatur-Taste (z. B. „F9“) oder Lenkrad-Knopf („VID_…&PID_…#12“) */
interface Belegung { art: "tastatur" | "lenkrad"; wert: string; name: string }

const SPEICHER = { art: "gsra-sprechart", belegung: "gsra-sprechbelegung", woerter: "gsra-signalwoerter", mikrofon: "gsra-mikrofon" };
interface Mikrofone { namen: string[]; standard: string | null; gewaehlt: string | null; zuletzt: string }
const TASTEN_NAMEN: Record<string, string> = {
  Pause: "Pause", ScrollLock: "Rollen", Insert: "Einfg", Home: "Pos1", End: "Ende", PageUp: "Bild ↑", PageDown: "Bild ↓",
  NumpadAdd: "Ziffernblock +", NumpadSubtract: "Ziffernblock −", NumpadMultiply: "Ziffernblock ×", NumpadDivide: "Ziffernblock ÷",
};
const tastenName = (t: string) => TASTEN_NAMEN[t] ?? t.replace(/^Numpad(\d)$/, "Ziffernblock $1");
const KNOPF_TEXT: Record<Art, string> = { halten: "Halten und sprechen", antippen: "Antippen und sprechen", signalwort: "Antippen oder Signalwort sagen" };

const $ = <T extends HTMLElement = HTMLElement>(id: string) => {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Element #${id} fehlt`);
  return e as T;
};
const lesen = (k: string) => { try { return localStorage.getItem(k) ?? ""; } catch { return ""; } };
const schreiben = (k: string, v: string) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* egal */ } };

function belegungLesen(): Belegung | null {
  try {
    const b = JSON.parse(lesen(SPEICHER.belegung) || "null") as Belegung | null;
    return b && (b.art === "tastatur" || b.art === "lenkrad") && typeof b.wert === "string" && typeof b.name === "string" ? b : null;
  } catch { return null; }
}

export interface SprechtasteSteuerung {
  /** Signalwörter neu setzen (z. B. wenn der Renningenieur einen neuen Namen bekommt) */
  nameGeaendert: (name: string) => void;
  /** Spracherkennung im Hintergrund laden (z. B. beim Öffnen des Renningenieurs), damit die erste Frage schnell geht */
  vorbereiten: () => void;
  /** iRacing läuft (true) oder nicht – das Signalwort hört nur dann dauerhaft mit */
  simGeaendert: (an: boolean) => void;
  /** Ist die Spracherkennung eingerichtet? */
  kannHoeren: () => boolean;
  /** Einmal zuhören, bis die Person fertig gesprochen hat (Antwort auf „Soll ich annehmen?“), höchstens 7 Sekunden Stille */
  einmalHoeren: () => Promise<void>;
}

/** Wirksame Art für Rust: Das Signalwort hält das Mikrofon dauerhaft offen. Ohne laufende Simulation bleibt es zu
 *  (Fund 05.12.: am Laptop klang Musik über Bluetooth-Kopfhörer dumpf, sobald die App offen war – ein offenes Mikrofon
 *  schaltet solche Kopfhörer in den Telefon-Modus, und Windows senkt andere Töne ab). Knopf und Taste gehen weiter. */
export const wirksameArt = (art: Art, simLaeuft: boolean): Art => (art === "signalwort" && !simLaeuft ? "antippen" : art);

/**
 * @param beiText erkannter Text (wie eine getippte Frage)
 * @param hinweis kurze Meldung unten (auch wenn gerade ein anderer Bereich offen ist)
 * @param nichtVerstanden gesprochen, aber nichts verstanden (oder Signalwort ohne Frage) – der Renningenieur sagt es
 * @param ton Signalton: „an“ = hört zu (gedrückt, angetippt, Signalwort gehört), „aus“ = Frage aufgenommen
 */
export async function sprechtasteEinrichten(istApp: boolean, beiText: (text: string) => void,
  hinweis: (t: string, art?: "ok" | "fehler") => void, name: () => string, nichtVerstanden?: () => void,
  ton?: (art: "an" | "aus") => void): Promise<SprechtasteSteuerung> {
  const knopf = $<HTMLButtonElement>("sKnopf");
  const status = $("sStatus");
  const leer: SprechtasteSteuerung = { nameGeaendert: () => {}, vorbereiten: () => {}, simGeaendert: () => {}, kannHoeren: () => false, einmalHoeren: async () => {} };
  if (!istApp) {
    knopf.disabled = true;
    status.textContent = "Sprechen geht in der GSRA-App für Windows.";
    $("sEinstellung").hidden = true;
    return leer;
  }
  const { invoke } = await import("@tauri-apps/api/core");
  const { listen } = await import("@tauri-apps/api/event");
  const aufrufen = invoke as Aufruf;

  let stand = await aufrufen<Status>("sprache_status");
  let art: Art = (["halten", "antippen", "signalwort"] as const).find((a) => a === lesen(SPEICHER.art)) ?? "halten";
  let belegung = belegungLesen();
  let simLaeuft = false;
  const signalFeld = $<HTMLInputElement>("sSignalwoerter");
  signalFeld.value = lesen(SPEICHER.woerter);

  const signalwoerter = () => {
    const eigene = signalFeld.value.split(",").map((w) => w.trim()).filter((w) => /^[\p{L} -]{2,30}$/u.test(w));
    return [...new Set([name(), "Renningenieur", "Race Engineer", ...eigene].filter(Boolean))].slice(0, 6);
  };

  const zeigen = () => {
    knopf.disabled = !stand.installiert;
    knopf.querySelector("span")!.textContent = KNOPF_TEXT[art];
    const knopfInstall = $("sInstallieren");
    knopfInstall.hidden = stand.installiert || stand.laedt;
    knopfInstall.textContent = stand.fehlt_mb < stand.groesse_mb
      ? `Spracherkennung ergänzen (noch ${stand.fehlt_mb} MB)`
      : `Spracherkennung installieren (einmalig ${stand.groesse_mb} MB)`;
    $("sBalken").hidden = !stand.laedt;
    $("sInstallText").textContent = stand.installiert ? "Installiert – bereit." : stand.laedt ? "Wird geladen …" : "";
    for (const r of document.querySelectorAll<HTMLInputElement>('input[name="sArt"]')) {
      r.checked = r.value === art;
      r.disabled = !stand.installiert;
    }
    $("sSignal").hidden = art !== "signalwort";
    $("sSignalAktiv").textContent = `Hört auf: ${signalwoerter().map((w) => `„${w}“`).join(", ")} – auch mit „Hey“, „Hallo“ oder „Okay“ davor.`
      + (simLaeuft ? " Das Mikrofon hört jetzt mit." : " Das Mikrofon hört erst mit, wenn deine Simulation läuft – bis dahin bleibt es aus (Knopf und Taste gehen trotzdem).");
    $("sBelegung").textContent = belegung ? belegung.name : "Keine";
    $("sEntfernen").hidden = !belegung;
    $<HTMLButtonElement>("sFestlegen").disabled = !stand.installiert;
    if (!stand.installiert && !stand.laedt) status.textContent = "Richte die Sprechtaste unten einmal ein.";
    else if (status.textContent === inSprache("Richte die Sprechtaste unten einmal ein.")) status.textContent = "";
  };

  const artSetzen = async (neuArt: Art, still = false) => {
    try {
      await aufrufen("hoermodus_setzen", { modus: wirksameArt(neuArt, simLaeuft), signalwoerter: signalwoerter() });
      art = neuArt;
      schreiben(SPEICHER.art, art);
      if (!still) hinweis(neuArt === "signalwort" ? (simLaeuft ? `Sag „Hey ${name()}“ und dann deine Frage.` : `Sobald deine Simulation läuft: „Hey ${name()}“ und dann deine Frage.`) :neuArt === "antippen" ? "Einmal drücken – ich höre zu, bis du fertig bist." : "Taste halten, sprechen, loslassen.", "ok");
    } catch (e) {
      hinweis(typeof e === "string" ? e : "Das ging nicht.", "fehler");
    }
    zeigen();
  };

  const belegungAnwenden = async (b: Belegung | null) => {
    await aufrufen("sprechtaste_belegen", { taste: b?.art === "tastatur" ? b.wert : null });
    await aufrufen("lenkrad_belegen", { belegung: b?.art === "lenkrad" ? b.wert : null });
    belegung = b;
    schreiben(SPEICHER.belegung, b ? JSON.stringify(b) : "");
    if (b) void aufrufen("sprache_vorbereiten");
    zeigen();
  };

  // Mikrofon wählen (Fund 27.11.: zu Hause nahm Windows nicht das Headset) – mit Anzeige, welches zuletzt lief
  const mikroFeld = $<HTMLSelectElement>("sMikrofon");
  const mikroZeigen = async () => {
    const m = await aufrufen<Mikrofone>("mikrofone").catch(() => null);
    if (!m) return;
    const standard = document.createElement("option");
    standard.value = "";
    standard.textContent = `Windows-Standard${m.standard ? ` (${m.standard.slice(0, 60)})` : ""}`;
    mikroFeld.replaceChildren(standard, ...m.namen.map((n) => {
      const o = document.createElement("option");
      o.value = n;
      o.textContent = n.slice(0, 80);
      return o;
    }));
    mikroFeld.value = m.gewaehlt && m.namen.includes(m.gewaehlt) ? m.gewaehlt : "";
    const bt = /hands-?free|freisprech/i.test(m.zuletzt || m.gewaehlt || m.standard || "");
    $("sMikroInfo").textContent = (m.zuletzt ? `Zuletzt benutzt: ${m.zuletzt}.` : "")
      + (bt ? " Achtung: Bluetooth im Telefon-Modus klingt dumpf und wird schlechter verstanden – besser ein Kabel- oder USB-Headset." : "");
  };
  const gespeichertesMikro = lesen(SPEICHER.mikrofon);
  if (gespeichertesMikro) await aufrufen("mikrofon_setzen", { name: gespeichertesMikro }).catch(() => undefined);
  void mikroZeigen();
  mikroFeld.addEventListener("focus", () => void mikroZeigen());
  mikroFeld.addEventListener("change", async () => {
    try {
      await aufrufen("mikrofon_setzen", { name: mikroFeld.value || null });
      schreiben(SPEICHER.mikrofon, mikroFeld.value);
      if (art === "signalwort") void artSetzen("signalwort", true); // Zuhören mit dem neuen Mikrofon neu starten
      hinweis(mikroFeld.value ? `Mikrofon: ${mikroFeld.value.slice(0, 60)}` : "Mikrofon: Windows-Standard", "ok");
    } catch (e) {
      hinweis(typeof e === "string" ? e : "Dieses Mikrofon ließ sich nicht wählen.", "fehler");
      void mikroZeigen();
    }
  });

  sprachtestEinrichten(aufrufen, name);

  zeigen();
  if (stand.installiert) {
    void artSetzen(art, true);
    // Belegt sie gerade ein anderes Programm, bleibt die Wahl gespeichert – bisher war sie dann ohne ein Wort weg (Fund 31.12.)
    if (belegung) void belegungAnwenden(belegung).catch(() => hinweis(`Deine Sprechtaste (${belegung?.name ?? ""}) ist gerade belegt, vermutlich von einem anderen Programm. Leg im Reiter „Renningenieur“ eine andere fest oder starte die App neu.`, "fehler"));
  }

  for (const r of document.querySelectorAll<HTMLInputElement>('input[name="sArt"]')) {
    r.addEventListener("change", () => { if (r.checked) void artSetzen(r.value as Art); });
  }
  // Signalwörter gelten sofort beim Tippen (Fund 26.11.: bisher erst nach Verlassen des Feldes)
  let tippen = 0;
  const woerterUebernehmen = () => {
    window.clearTimeout(tippen);
    schreiben(SPEICHER.woerter, signalFeld.value.trim());
    if (art === "signalwort") void artSetzen("signalwort", true);
    else zeigen();
  };
  signalFeld.addEventListener("input", () => { window.clearTimeout(tippen); tippen = window.setTimeout(woerterUebernehmen, 600); });
  signalFeld.addEventListener("change", woerterUebernehmen);

  // Taste festlegen: nächste Taste auf der Tastatur ODER nächster Knopf am Lenkrad
  let lernt = false, lernUhr = 0;
  /** Neue Taste ging nicht: die bisherige wieder anmelden – sie steht ja weiter da (Fund 31.12.) */
  const alteWieder = () => void belegungAnwenden(belegung).catch(() => undefined);
  const lernenEnde = () => {
    lernt = false;
    window.clearTimeout(lernUhr); // sonst bricht sie das nächste „Festlegen“ zu früh ab
    $("sLernen").hidden = true;
    window.removeEventListener("keydown", tasteGedrueckt, true);
    void aufrufen("lenkrad_lernen", { an: false });
  };
  const tasteGedrueckt = (e: KeyboardEvent) => {
    if (!lernt) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape") {
      lernenEnde();
      alteWieder();
      return;
    }
    if (!stand.tasten.includes(e.code)) {
      hinweis("Diese Taste geht nicht – nimm F6 bis F12, Pause, Pos1, Ende, Bild ↑/↓ oder den Ziffernblock (oder einen Knopf am Lenkrad).", "fehler");
      return;
    }
    lernenEnde();
    void belegungAnwenden({ art: "tastatur", wert: e.code, name: `Tastatur: ${tastenName(e.code)}` })
      .then(() => hinweis(`Sprechtaste: ${tastenName(e.code)}`, "ok"))
      .catch((err) => { hinweis(typeof err === "string" ? err : "Diese Taste ist schon belegt.", "fehler"); alteWieder(); });
  };
  await listen<{ belegung: string; bezeichnung: string }>("gsra://lenkrad", (e) => {
    if (!lernt) return;
    lernenEnde();
    void belegungAnwenden({ art: "lenkrad", wert: e.payload.belegung, name: e.payload.bezeichnung })
      .then(() => hinweis(`Sprechtaste: ${e.payload.bezeichnung}`, "ok"))
      .catch(() => { hinweis("Dieser Knopf ließ sich nicht belegen.", "fehler"); alteWieder(); });
  });
  $("sFestlegen").addEventListener("click", async () => {
    lernt = true;
    $("sLernen").hidden = false;
    await aufrufen("sprechtaste_belegen", { taste: null }); // sonst schluckt Windows die alte Taste
    await aufrufen("lenkrad_lernen", { an: true });
    window.addEventListener("keydown", tasteGedrueckt, true);
    window.clearTimeout(lernUhr);
    lernUhr = window.setTimeout(() => { if (lernt) { lernenEnde(); alteWieder(); } }, 20_000);
  });
  $("sEntfernen").addEventListener("click", () => void belegungAnwenden(null));

  // Installation (nur nach Klick)
  await listen<Fortschritt>("gsra://sprache-laden", async (e) => {
    const f = e.payload;
    $("sBalkenWert").style.width = `${Math.max(0, Math.min(100, f.prozent))}%`;
    if (f.fehler) {
      stand = { ...stand, laedt: false };
      zeigen();
      $("sInstallText").textContent = f.fehler;
      hinweis(f.fehler, "fehler");
    } else if (f.fertig) {
      stand = await aufrufen<Status>("sprache_status");
      zeigen();
      hinweis("Spracherkennung installiert. Leg unten fest, wie du sprechen willst.", "ok");
      void aufrufen("sprache_vorbereiten");
      void artSetzen(art, true);
    } else {
      $("sInstallText").textContent = `Wird geladen … ${f.prozent} %`;
    }
  });
  $("sInstallieren").addEventListener("click", async () => {
    try {
      await aufrufen("sprache_installieren");
      stand = { ...stand, laedt: true };
      zeigen();
    } catch (e) {
      hinweis(typeof e === "string" ? e : "Die Installation ließ sich nicht starten.", "fehler");
    }
  });

  // Was gerade passiert (Knopf in der App, Tastatur, Lenkrad, Signalwort)
  let letzterAnTon = 0;
  await listen<Meldung>("gsra://sprache", (e) => {
    const m = e.payload;
    // Signaltöne (Wunsch 29.11.): Signalwort meldet „signal“ und gleich danach „hoert“ – dann nur einmal piepen
    if (m.zustand === "signal" || (m.zustand === "hoert" && Date.now() - letzterAnTon > 600)) {
      letzterAnTon = Date.now();
      ton?.("an");
    } else if (m.zustand === "erkennt") ton?.("aus");
    if (m.zustand === "dauerhaft" || m.zustand === "dauerhaft-aus") {
      document.body.classList.toggle("signalwort-an", m.zustand === "dauerhaft");
      return;
    }
    document.body.classList.toggle("hoert", m.zustand === "hoert");
    knopf.classList.toggle("aktiv", m.zustand === "hoert");
    if (m.zustand === "hoert") status.textContent = "Ich höre …";
    else if (m.zustand === "signal") status.textContent = "Ja?";
    else if (m.zustand === "erkennt") {
      status.textContent = "Verstehe …";
      void mikroZeigen();
    }
    // Signalwort-Modus: etwas gehört, aber ohne Signalwort am Anfang – zeigen, was verstanden wurde
    else if (m.zustand === "gehoert") status.textContent = `Gehört: „${m.text.slice(0, 80)}“ – kein Signalwort erkannt`;
    else if (m.zustand === "text") {
      status.textContent = "";
      beiText(m.text);
    } else {
      status.textContent = m.zustand === "leer" && !m.text ? "Signalwort gehört, aber keine Frage." : m.text;
      if (m.zustand === "fehler") hinweis(m.text, "fehler");
      // „Zu kurz“ ist meist ein versehentlicher Tastendruck – dann still bleiben
      if (m.zustand === "leer" && !/^Zu kurz/.test(m.text)) nichtVerstanden?.();
    }
  });

  // Knopf: Halten = gedrückt halten; Antippen/Signalwort = einmal drücken (Rust entscheidet je nach Art)
  let unten = false;
  const druecken = (an: boolean) => {
    if (knopf.disabled || unten === an) return;
    unten = an;
    void aufrufen("sprechtaste", { gedrueckt: an });
  };
  knopf.addEventListener("pointerdown", (e) => { knopf.setPointerCapture(e.pointerId); druecken(true); });
  for (const ereignis of ["pointerup", "pointercancel", "lostpointercapture"]) knopf.addEventListener(ereignis, () => druecken(false));
  knopf.addEventListener("keydown", (e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); druecken(true); } });
  knopf.addEventListener("keyup", (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); druecken(false); } });
  knopf.addEventListener("blur", () => druecken(false));

  return {
    nameGeaendert: () => { if (art === "signalwort") void artSetzen("signalwort", true); },
    vorbereiten: () => { if (stand.installiert) void aufrufen("sprache_vorbereiten"); },
    simGeaendert: (an: boolean) => {
      if (an === simLaeuft) return;
      simLaeuft = an;
      if (art === "signalwort" && stand.installiert) void artSetzen("signalwort", true);
      else zeigen();
    },
    kannHoeren: () => stand.installiert,
    einmalHoeren: () => aufrufen("einmal_hoeren"),
  };
}
