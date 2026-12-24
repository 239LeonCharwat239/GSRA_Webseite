// Stufen der Mitgliedschaft in der App (Wunsch 07.12., neu geordnet 24.12.):
//  • Paddock (kostenlos) zeigt dir, WO du Zeit verlierst: Live-Werte, 3D mit Cockpit, Diagramme, Zeiten je Kurve,
//    optimale Runde, Konstanz, Fortschritt und Erfolge
//  • Pole zeigt dir, WARUM, und macht dich schneller: Tipps, Unter-/Übersteuern, Live-Coaching, Ansagen beim Mitfahren,
//    Übungsplan, Streckenziele, Haftung, Fahrwerk, Reifen über den Stint, Vergleich mit den GSRA-Referenzrunden
//  • Alliance macht das Team schneller: Vergleich mit den besten Runden der Teamkollegen
// Wer mag, probiert Pole einmal 14 Tage aus – ein Klick, ohne Zahlungsdaten, endet von selbst (app_zugang und
// app_probe_starten, SQL 076). Das ist eine Anzeige-Grenze: Die Rechnung läuft ohnehin auf dem eigenen Gerät. Alles, was auf
// dem Server Geld kostet (KI, Dateien), prüft seine Rechte selbst und bleibt in der Probezeit wie kostenlos.
// Admins sehen alles (zum Prüfen), die Demo auch (zum Ausprobieren).
import { angemeldeteId, sb, serverMeldung } from "./konto.ts";

export type Stufe = "gast" | "paddock" | "pole" | "alliance";
export type Zugang = { stufe: Stufe; admin: boolean; probeBis: number | null; probeTage: number };

/** Antwort von app_zugang prüfen (rein, für Tests) */
export function zugangLesen(d: unknown): Zugang {
  const z = (d ?? {}) as Record<string, unknown>;
  const bis = typeof z.probe_bis === "string" ? Date.parse(z.probe_bis) : NaN;
  return {
    stufe: z.plan === "paddock" || z.plan === "pole" || z.plan === "alliance" ? z.plan : "gast",
    admin: z.admin === true,
    probeBis: Number.isFinite(bis) ? bis : null,
    probeTage: Math.max(0, Math.min(60, Math.floor(Number(z.probe_tage) || 0))),
  };
}
/** Was ist freigeschaltet? Die Probezeit öffnet Pole, nicht das Team (rein, für Tests) */
export function rechte(z: Zugang, jetzt: number): { pole: boolean; alliance: boolean } {
  const alliance = z.admin || z.stufe === "alliance";
  return { alliance, pole: alliance || z.stufe === "pole" || (z.probeBis ?? 0) > jetzt };
}

let zugang: Zugang = { stufe: "gast", admin: false, probeBis: null, probeTage: 0 };
let demoAn = false;
const hoerer = new Set<() => void>();

/** Hat das Pole-Abo (oder mehr), probiert es gerade aus, ist Admin oder schaut die Demo an */
export const hatPole = () => demoAn || rechte(zugang, Date.now()).pole;
/** Hat das Alliance-Abo (Vergleich im Team) */
export const hatAlliance = () => demoAn || rechte(zugang, Date.now()).alliance;
export const aboStufe = () => zugang.stufe;
/** Probezeit: bis wann sie läuft, oder wie viele Tage man noch ausprobieren kann (0 = schon genutzt oder nicht nötig) */
export const probe = () => ({ bis: (zugang.probeBis ?? 0) > Date.now() ? zugang.probeBis : null, tage: zugang.probeTage });
export function beiAboAenderung(f: () => void): void {
  hoerer.add(f);
}
const melden = () => { for (const f of hoerer) f(); };

/** Demo zeigt alles (wer ausprobiert, soll sehen, was das Pole-Abo kann) */
export function aboDemo(an: boolean): void {
  if (demoAn === an) return;
  demoAn = an;
  melden();
}

const GEMERKT = "gsra.probe-bis";
export const tagText = (ms: number) => new Date(ms).toLocaleDateString("de-DE", { day: "numeric", month: "long" });
let sagen: (text: string, art?: "ok" | "fehler" | "info") => void = () => undefined;
let anmelden: () => void = () => undefined;
let wunsch = false; // „ausprobieren“ gedrückt, aber noch nicht angemeldet
let endeUhr = 0;
/** Meldungen und Anmeldung der App anschließen */
export function probeEinrichten(o: { sagen: typeof sagen; anmelden: () => void }): void {
  ({ sagen, anmelden } = o);
}

function uebernehmen(neu: Zugang): void {
  const vorher = zugang;
  zugang = neu;
  window.clearTimeout(endeUhr);
  try {
    if (neu.probeBis) {
      localStorage.setItem(GEMERKT, String(neu.probeBis));
      endeUhr = window.setTimeout(() => void aboLaden().catch(() => undefined), Math.max(1000, Math.min(2 ** 31 - 1, neu.probeBis - Date.now() + 2000)));
    } else if (neu.stufe !== "gast") {
      const bis = Number(localStorage.getItem(GEMERKT));
      localStorage.removeItem(GEMERKT);
      if (bis && bis < Date.now() && neu.stufe === "paddock") sagen("Deine Probezeit ist zu Ende. Deine Runden, Vergleiche und Erfolge bleiben dir – weiter geht es unter „Mitgliedschaft“.");
    }
  } catch { /* ohne Gerätespeicher: kein Hinweis zum Ende */ }
  if (JSON.stringify(vorher) !== JSON.stringify(neu)) melden();
}

/** Stufe neu laden (nach Anmelden/Abmelden). Ohne Verbindung bleibt die letzte bekannte Stufe. */
export async function aboLaden(): Promise<Stufe> {
  const { data, error } = await sb().rpc("app_zugang");
  if (!error) uebernehmen(zugangLesen(data));
  else if (/could not find the function|schema cache/i.test(error.message)) {
    // Datenbank noch ohne SQL 076
    const id = await angemeldeteId().catch(() => null);
    if (!id) uebernehmen(zugangLesen(null));
    else {
      const [plan, rolle] = await Promise.all([sb().rpc("plan_of", { _user: id }), sb().from("profiles").select("role").eq("id", id).maybeSingle()]);
      if (plan.error) return zugang.stufe; // gerade nicht erreichbar: nichts wegnehmen
      uebernehmen(zugangLesen({ plan: plan.data === "pole" || plan.data === "alliance" ? plan.data : "paddock", admin: (rolle.data as { role?: unknown } | null)?.role === "admin" }));
    }
  }
  if (wunsch && zugang.stufe !== "gast") {
    wunsch = false;
    if (zugang.stufe === "paddock" && zugang.probeTage) await probeStarten();
  }
  return zugang.stufe;
}

/** Pole ausprobieren: ein Klick, ohne Zahlungsdaten. Noch nicht angemeldet? Dann startet es gleich nach der Anmeldung. */
export async function probeStarten(): Promise<void> {
  if (zugang.stufe === "gast") {
    wunsch = true;
    anmelden();
    return;
  }
  const { data, error } = await sb().rpc("app_probe_starten");
  if (error) {
    sagen(await serverMeldung(error.message), "fehler");
    return;
  }
  uebernehmen(zugangLesen(data));
  const { bis } = probe();
  if (bis) sagen(`Viel Spaß! Bis ${tagText(bis)} ist in der App alles aus dem Pole-Abo offen. Es endet von selbst.`, "ok");
}

/** Kasten „Im Pole-Abo“ an Stelle einer gesperrten Auswertung: was es gibt, ausprobieren, Weg zur Mitgliedschaft */
export function poleKasten(was: string, oeffnen: () => void, knapp = false, titelText = "Im Pole-Abo"): HTMLElement {
  const neu = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse: string, text: string) => Object.assign(document.createElement(tag), { className: klasse, textContent: text });
  const box = neu("div", knapp ? "pole-kasten knapp" : "pole-kasten", ""), reihe = neu("div", "pole-knoepfe", "");
  const knopf = (text: string, klasse: string, f: () => void) => {
    const b = neu("button", klasse, text);
    b.type = "button";
    b.addEventListener("click", f);
    reihe.append(b);
    return b;
  };
  const { tage } = probe(), test = tage > 0 && titelText === "Im Pole-Abo";
  if (test) {
    const b = knopf(`${tage} Tage kostenlos testen`, "knopf", () => {
      b.disabled = true;
      void probeStarten().finally(() => { b.disabled = false; });
    });
  }
  knopf("Mitgliedschaft ansehen", "knopf leise", oeffnen);
  box.append(neu("strong", "", titelText), neu("p", "", was), reihe);
  if (test && !knapp) box.append(neu("small", "", "Ohne Zahlungsdaten, endet von selbst."));
  return box;
}
