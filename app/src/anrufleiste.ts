// Anrufe in der App (29.12.): Der Anruf selbst läuft im Messenger (src/anruf.ts der Webseite). Ist gerade ein anderer
// Bereich offen – Live, Vergleich, Setups … –, zeigt diese Leiste, wer anruft oder mit wem man spricht, mit Annehmen,
// Stumm und Auflegen. Den Stand prüft webbereich.rs; hier kommt er nur als Text an.
// Damit Anrufe auch ankommen, wenn der Messenger noch zu ist, lädt ihn die App unsichtbar – nur bei Leuten, die ihn schon
// benutzt haben, und nur, solange „Für Anrufe erreichbar“ eingeschaltet ist (spart Speicher und Verbindungen).

import { klaengeVorbereiten, klang, klingelnStarten, klingelnStoppen } from "../../src/klaenge.ts";

/** melodie, laut: Klingelton und Lautstärke, wie im Messenger eingestellt; leer = Standard */
export interface AnrufStand { art: "klingelt" | "laeuft" | "aus"; name: string; von: string; video: boolean; leise: boolean; erst: boolean; stumm: boolean; spricht: boolean; zahl: number; seit: number; melodie?: string; laut?: number | null }
/** Neue Nachricht, geprüft von webbereich.rs. von: nur bei Gruppen, laut: 0 bis 1 oder null (Standard) */
export interface Nachricht { name: string; von: string; text: string; chat: string; laut?: number | null }
/** ansage: Der Renningenieur sagt Anrufe an (anruf-ansage.ts); spotter: spricht auch beim Telefonieren; nachrichten: Hinweis unten rechts */
export interface AnrufWahl { erreichbar: boolean; fahrtRuhe: boolean; benutzt: boolean; ansage: boolean; spotter: boolean; nachrichten: boolean }

const SPEICHER = "gsra.anrufe";
const NICHTS: AnrufStand = { art: "aus", name: "", von: "", video: false, leise: false, erst: false, stumm: false, spricht: false, zahl: 0, seit: 0 };

/** Gespeicherte Auswahl lesen – Unbekanntes und Kaputtes zählt als Standard (rein, für Tests) */
export function wahlLesen(roh: string | null): AnrufWahl {
  let o: Partial<AnrufWahl> = {};
  try { o = (JSON.parse(roh ?? "{}") as Partial<AnrufWahl> | null) ?? {}; } catch { /* Standard */ }
  return { erreichbar: o.erreichbar !== false, fahrtRuhe: o.fahrtRuhe !== false, benutzt: o.benutzt === true, ansage: o.ansage !== false, spotter: o.spotter === true, nachrichten: o.nachrichten !== false };
}

/** Text der Leiste: Name und was gerade ist (rein, für Tests) */
export function leistenText(a: AnrufStand, jetzt: number): { titel: string; lage: string } {
  if (a.art === "klingelt") return { titel: a.name || "Anruf", lage: `${a.von ? `${a.von} startet einen ` : ""}${a.video ? "Videoanruf" : "Sprachanruf"}` };
  const s = a.seit > 0 ? Math.max(0, Math.floor((jetzt - a.seit) / 1000)) : -1, zwei = (n: number) => String(n).padStart(2, "0");
  const dauer = s < 0 ? "Es klingelt …" : s >= 3600 ? `${Math.floor(s / 3600)}:${zwei(Math.floor(s / 60) % 60)}:${zwei(s % 60)}` : `${Math.floor(s / 60)}:${zwei(s % 60)}`;
  return { titel: a.name || "Anruf", lage: [a.zahl > 2 ? `${a.zahl} dabei` : "", dauer, a.stumm ? "stumm" : ""].filter(Boolean).join(" · ") };
}

/** Klingelt es hörbar? Auf der Strecke nicht (abschaltbar), und nicht, wenn der Klingelton im Messenger aus ist */
export const klingeltHoerbar = (a: AnrufStand, wahl: AnrufWahl, faehrt: boolean) => a.art === "klingelt" && !a.leise && !(wahl.fahrtRuhe && faehrt);

export interface AnrufUmgebung {
  /** Messenger zeigen */
  oeffnen: () => void;
  /** Ist der Messenger gerade der sichtbare Bereich? Dann zeigt er den Anruf selbst */
  messengerOffen: () => boolean;
  faehrt: () => boolean;
  tat: (wort: "annehmen" | "annehmen-video" | "ablehnen" | "stumm" | "auflegen") => Promise<void>;
  bereithalten: () => Promise<void>;
  angemeldet: () => boolean;
  /** Läuft eine Simulation? Dann wird nichts im Hintergrund geladen */
  spielt: () => boolean;
  /** Sagt der Renningenieur Anrufe gerade an? */
  sagtAn?: () => boolean;
  /** Hauptfenster nach vorn holen (Klick im Anruf-Fenster, anruffenster.rs) */
  nachVorn?: () => void;
  /** Nachricht unten rechts zeigen (anruffenster.rs). true = sie ist zu sehen */
  nachrichtZeigen?: (n: Nachricht, messengerOffen: boolean) => Promise<boolean>;
  /** Jeder neue Stand, geprüft: für die Ansage und die Karte über dem Spiel */
  beiStand?: (a: AnrufStand) => void;
}

export const anrufWahl = (): AnrufWahl => wahl();
const wahl = (): AnrufWahl => { try { return wahlLesen(localStorage.getItem(SPEICHER)); } catch { return wahlLesen(null); } };
const wahlSetzen = (neu: Partial<AnrufWahl>) => { try { localStorage.setItem(SPEICHER, JSON.stringify({ ...wahl(), ...neu })); } catch { /* Speicher gesperrt */ } };

export const BILD = {
  hoerer: "M6.5 3.5l3 5-2 2a13 13 0 0 0 6 6l2-2 5 3v2.5a2 2 0 0 1-2.2 2A17 17 0 0 1 3.5 5.7a2 2 0 0 1 2-2.2z",
  weg: "M3 14.5c5-4.6 13-4.6 18 0l-2.4 2.9-3.6-1.7v-2.4a11 11 0 0 0-6 0v2.4l-3.6 1.7z",
  mikro: "M12 3.5a3 3 0 0 0-3 3V12a3 3 0 0 0 6 0V6.5a3 3 0 0 0-3-3zM5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3",
  stumm: "M9 6.5a3 3 0 0 1 6 0V11M15 13.5a3 3 0 0 1-6-1.5V9.5M5.5 11.5a6.5 6.5 0 0 0 10.8 4.9M12 18v3M4 4l16 16",
  video: "M3.5 7h11v10h-11zM14.5 10.5l6-3v9l-6-3z",
} as const;

export interface Anrufleiste {
  stand: (roh: unknown) => void; neuZeichnen: () => void; messengerBenutzt: () => void; nachricht: (n: Nachricht) => Promise<void>;
  /** Annehmen, ablehnen, auflegen von woanders: Anruf-Fenster oder Zuruf */
  wahl: (tat: unknown, ausFenster?: boolean) => void;
}
export function anrufleisteEinrichten(u: AnrufUmgebung): Anrufleiste {
  const leiste = document.getElementById("anrufLeiste");
  let a: AnrufStand = NICHTS, uhr = 0, klingelUhr = 0, klingelt = false;

  // Klingelton wie im Messenger gewählt (src/klaenge.ts); Gruppen haben eine eigene Fassung. Sagt der Renningenieur den Anruf an,
  // klingelt es nicht dazu – sonst versteht man ihn nicht, und das Mikrofon hört den Klingelton statt der Antwort
  const klingelnPruefen = () => {
    const soll = klingeltHoerbar(a, wahl(), u.faehrt()) && !u.sagtAn?.();
    if (soll !== klingelt) {
      klingelt = soll;
      if (soll) klingelnStarten({ melodie: a.melodie, laut: a.laut ?? undefined, gruppe: Boolean(a.von) });
      else klingelnStoppen();
    }
    // Losgefahren, während es klingelt: Dann wird es still
    if (a.art === "klingelt") klingelUhr ||= window.setInterval(klingelnPruefen, 1000);
    else if (klingelUhr) { clearInterval(klingelUhr); klingelUhr = 0; }
  };

  const knopf = (klasse: string, bild: keyof typeof BILD, titel: string, tun: () => void, text = "") => {
    const b = document.createElement("button"), svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    b.type = "button";
    b.className = `al-knopf ${klasse}`;
    b.title = titel;
    b.setAttribute("aria-label", titel);
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    p.setAttribute("d", BILD[bild]);
    svg.append(p);
    b.append(svg);
    if (text) b.append(Object.assign(document.createElement("span"), { textContent: text }));
    b.addEventListener("click", tun);
    return b;
  };
  const tun = (wort: Parameters<AnrufUmgebung["tat"]>[0], zeigen = false) => () => { if (zeigen) u.oeffnen(); void u.tat(wort).catch(() => u.oeffnen()); };

  let gezeichnet = "";
  function zeichnen(): void {
    if (!leiste) return;
    const da = a.art !== "aus" && !u.messengerOffen();
    leiste.hidden = !da;
    if (!da) { gezeichnet = ""; return; }
    const t = leistenText(a, Date.now()), art = `${a.art}|${a.video}|${a.stumm}|${a.spricht}|${a.erst}`;
    if (art !== gezeichnet) {
      gezeichnet = art;
      const text = document.createElement("button"), knoepfe = document.createElement("div");
      text.type = "button";
      text.className = "al-text";
      text.title = "Anruf im Messenger zeigen";
      text.append(document.createElement("strong"), document.createElement("small"));
      text.addEventListener("click", u.oeffnen);
      knoepfe.className = "al-knoepfe";
      if (a.art === "klingelt") {
        // Beim allerersten Anruf und bei Video zeigt der Messenger noch etwas an – dann öffnet er sich mit
        knoepfe.append(knopf("weg", "weg", "Ablehnen", tun("ablehnen"), "Ablehnen"));
        if (a.video) knoepfe.append(knopf("", "mikro", "Nur mit Ton annehmen", tun("annehmen", a.erst), "Nur Ton"));
        knoepfe.append(knopf("an", a.video ? "video" : "hoerer", "Annehmen", tun(a.video ? "annehmen-video" : "annehmen", a.video || a.erst), "Annehmen"));
      } else {
        if (a.spricht) knoepfe.append(knopf(a.stumm ? "aus" : "", a.stumm ? "stumm" : "mikro", a.stumm ? "Mikrofon einschalten" : "Stumm schalten", tun("stumm")));
        knoepfe.append(knopf("weg", "weg", "Auflegen", tun("auflegen")));
      }
      const punkt = document.createElement("i");
      punkt.className = "al-punkt";
      punkt.setAttribute("aria-hidden", "true");
      leiste.dataset.art = a.art;
      leiste.replaceChildren(punkt, text, knoepfe);
    }
    const [stark, klein] = [leiste.querySelector("strong"), leiste.querySelector("small")];
    if (stark && stark.textContent !== t.titel) stark.textContent = t.titel;
    if (klein && klein.textContent !== t.lage) klein.textContent = t.lage;
  }

  // Schalter im Dialog „Anzeige“
  const erreichbar = document.getElementById("anzErreichbar") as HTMLInputElement | null, ruhe = document.getElementById("anzFahrtRuhe") as HTMLInputElement | null;
  if (erreichbar) { erreichbar.checked = wahl().erreichbar; erreichbar.addEventListener("change", () => { wahlSetzen({ erreichbar: erreichbar.checked }); void laden(); }); }
  for (const [id, was] of [["anzAnrufAnsage", "ansage"], ["anzAnrufSpotter", "spotter"], ["anzNachrichten", "nachrichten"]] as const) {
    const f = document.getElementById(id) as HTMLInputElement | null;
    if (f) { f.checked = wahl()[was]; f.addEventListener("change", () => wahlSetzen({ [was]: f.checked })); }
  }
  if (ruhe) { ruhe.checked = wahl().fahrtRuhe; ruhe.addEventListener("change", () => wahlSetzen({ fahrtRuhe: ruhe.checked })); }

  let geladen = false;
  async function laden(): Promise<void> {
    const w = wahl();
    if (geladen || !w.erreichbar || !w.benutzt || !u.angemeldet() || u.spielt()) return;
    geladen = true;
    klaengeVorbereiten({ kurze: false, melodie: "" }); // damit der erste Anruf sofort klingelt
    await u.bereithalten().catch(() => { geladen = false; });
  }
  // erst, wenn die App in Ruhe gestartet ist; danach alle zwei Minuten nachsehen (Anmeldung, Simulation beendet)
  window.setTimeout(() => void laden(), 20_000);
  window.setInterval(() => void laden(), 120_000);

  return {
    stand(roh) {
      const n = (roh ?? {}) as Partial<AnrufStand>;
      a = n.art === "klingelt" || n.art === "laeuft" ? { ...NICHTS, ...n, art: n.art, name: String(n.name ?? ""), von: String(n.von ?? ""), seit: Number(n.seit) || 0, zahl: Number(n.zahl) || 0 } : NICHTS;
      clearInterval(uhr);
      uhr = a.art === "laeuft" ? window.setInterval(zeichnen, 1000) : 0;
      klingelnPruefen();
      zeichnen();
      u.beiStand?.(a);
    },
    neuZeichnen: zeichnen,
    /** Auf der Strecke bleibt es immer ruhig: Dort lenkt eine Nachricht nur ab, und im Messenger steht sie ja */
    async nachricht(n) {
      if (!wahl().nachrichten || u.faehrt() || !(await u.nachrichtZeigen?.(n, u.messengerOffen()).catch(() => false))) return;
      if (a.art === "aus") klang("nachricht", { laut: n.laut ?? undefined });
    },
    wahl(tat, ausFenster = false) {
      if (tat === "zeigen") { u.nachVorn?.(); u.oeffnen(); return; }
      if (tat !== "annehmen" && tat !== "annehmen-video" && tat !== "ablehnen" && tat !== "auflegen") return;
      // Video und der allererste Anruf brauchen den Messenger; sonst bleibt alles, wie es ist – auch das Spiel im Vordergrund
      const zeigen = tat === "annehmen-video" || (tat === "annehmen" && a.erst);
      if (zeigen && ausFenster) u.nachVorn?.();
      tun(tat, zeigen)();
    },
    messengerBenutzt() { geladen = true; if (!wahl().benutzt) wahlSetzen({ benutzt: true }); },
  };
}
