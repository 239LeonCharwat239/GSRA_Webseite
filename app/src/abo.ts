// Stufen der Mitgliedschaft in der App (Wunsch 07.12., neu geordnet 24.12.):
//  • Paddock (kostenlos) zeigt dir, WO du Zeit verlierst: Live-Werte, 3D mit Cockpit, Diagramme, Zeiten je Kurve,
//    optimale Runde, Konstanz, Fortschritt und Erfolge
//  • Pole zeigt dir, WARUM, und macht dich schneller: Tipps, Unter-/Übersteuern, Live-Coaching, Ansagen beim Mitfahren,
//    Übungsplan, Streckenziele, Haftung, Fahrwerk, Reifen über den Stint, Vergleich mit den GSRA-Referenzrunden
//  • Alliance macht das Team schneller: Vergleich mit den besten Runden der Teamkollegen
// Wer mag, probiert Pole einmal 14 Tage aus – ohne Zahlungsdaten, endet von selbst (app_zugang und app_probe_starten,
// SQL 076/077). Einmal je Person: Die Datenbank erkennt E-Mail, PC und iRacing-Konto an Prüfsummen wieder. Das hier ist eine
// Anzeige-Grenze, die Rechnung läuft ohnehin auf dem eigenen Gerät. Alles, was auf dem Server Geld kostet, prüft seine Rechte
// selbst: Der Renningenieur hat in der Probezeit einen eigenen kleinen Rahmen, Dateien und Pro Setups bleiben wie kostenlos.
// Admins sehen alles (zum Prüfen), die Demo auch (zum Ausprobieren).
import { angemeldeteId, sb, serverMeldung } from "./konto.ts";
import { webAnsicht } from "./web-ansicht.ts";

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

const GEMERKT = "gsra.probe-bis", GEMELDET = "gsra.probe-iracing";
export const tagText = (ms: number) => new Date(ms).toLocaleDateString("de-DE", { day: "numeric", month: "long" });

/** Woran die Datenbank dieselbe Person wiedererkennt (probezeit.rs): Prüfsumme des PCs, iRacing-Nummer sobald iRacing läuft */
export type Kennung = { geraet: string | null; iracing: string | null };
/** Antwort der App prüfen (rein, für Tests) */
export function kennungLesen(d: unknown): Kennung {
  const k = (d ?? {}) as Record<string, unknown>;
  return {
    geraet: typeof k.geraet === "string" && /^[0-9a-f]{64}$/.test(k.geraet) ? k.geraet : null,
    iracing: typeof k.iracing === "string" && /^[1-9]\d{0,9}$/.test(k.iracing) ? k.iracing : null,
  };
}

type Anschluss = {
  sagen: (text: string, art?: "ok" | "fehler" | "info") => void;
  anmelden: () => void;
  /** Kennung dieses PCs; null in der Web-Ansicht – gestartet wird nur in der App */
  kennung: (() => Promise<unknown>) | null;
  /** Web-Ansicht: zur Seite mit der App */
  zurApp: () => void;
};
let an: Anschluss = { sagen: () => undefined, anmelden: () => undefined, kennung: null, zurApp: () => undefined };
let dialog: { zeigen: (tage: number) => void } | null = null;
let wunsch = false; // „testen“ gedrückt, aber noch nicht angemeldet
let nachStart: (() => void) | null = null;
let endeUhr = 0;
/** Meldungen, Anmeldung und Kennung der App anschließen */
export function probeEinrichten(o: Anschluss): void {
  an = o;
  dialog = dialogBauen();
}

const bau = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text = "") => Object.assign(document.createElement(tag), { className: klasse, textContent: text });
/** Dialog „Pole testen“: was offen ist, dass es die Probezeit einmal gibt und was dafür gemerkt wird. Erst der Knopf startet. */
function dialogBauen() {
  const d = bau("dialog", "dialog probe-dialog"), titel = bau("h2"), liste = bau("ul", "probe-liste"), fehler = bau("p", "fehler"), knoepfe = bau("div", "dialog-knoepfe");
  const spaeter = bau("button", "knopf leise", "Später"), los = bau("button", "knopf", "Jetzt starten");
  titel.id = "probeTitel";
  d.setAttribute("aria-labelledby", titel.id);
  fehler.setAttribute("aria-live", "polite");
  spaeter.type = los.type = "button";
  for (const t of ["Tipps je Kurve und gesprochene Hinweise, während du fährst", "Unter- und Übersteuern, Übungsplan und Streckenziele", "Dein Renningenieur bespricht deine Runden ausführlich"]) liste.append(bau("li", "", t));
  knoepfe.append(spaeter, los);
  d.append(titel, bau("p", "", "Pole zeigt dir, warum du Zeit verlierst, und macht dich schneller:"), liste,
    bau("p", "", an.kennung ? "Ohne Zahlungsdaten, endet von selbst. Du kannst Pole einmal testen – am besten startest du, wenn du in den nächsten Tagen fährst."
      : "Die Probezeit startest du in der GSRA-App auf deinem PC. Danach gilt sie auch hier."),
    ...(an.kennung ? [bau("p", "probe-klein", "Einmal je Person: Dafür merkt sich die GSRA 24 Monate lang Prüfsummen deiner E-Mail-Adresse, dieses PCs und deiner iRacing-Nummer – nie die Angaben selbst.")] : []), fehler, knoepfe);
  if (!an.kennung) los.textContent = "Zur GSRA-App";
  spaeter.addEventListener("click", () => d.close());
  los.addEventListener("click", async () => {
    if (!an.kennung) return an.zurApp();
    los.disabled = true;
    fehler.textContent = "";
    const problem = await probeStarten().catch(() => "Keine Verbindung zur GSRA. Bitte prüfe deine Internetverbindung.");
    los.disabled = false;
    if (problem) fehler.textContent = problem;
    else d.close();
  });
  document.body.append(d);
  return {
    zeigen: (tage: number) => {
      titel.textContent = `${tage} Tage Pole testen`;
      fehler.textContent = "";
      if (!d.open) d.showModal();
    },
  };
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
      if (bis && bis < Date.now() && neu.stufe === "paddock") an.sagen("Deine Probezeit ist zu Ende. Deine Runden, Vergleiche und Erfolge bleiben dir – weiter geht es unter „Mitgliedschaft“.");
    }
  } catch { /* ohne Gerätespeicher: kein Hinweis zum Ende */ }
  if (JSON.stringify(vorher) !== JSON.stringify(neu)) melden();
}

// Ohne Internet starten (30.12.): Alles, was Pole auswertet, rechnet dieser PC. Wer sein Abo hat, soll es im Rennen auch ohne
// Netz nutzen können – die zuletzt bestätigte Stufe gilt 14 Tage weiter, nur für dasselbe angemeldete Konto.
const STAND = "gsra.zugang", OHNE_NETZ_MS = 14 * 86_400_000;
/** Gemerkte Stufe prüfen (rein, für Tests) */
export function zugangGemerkt(roh: string | null, konto: string | null, jetzt: number): Zugang | null {
  try {
    const s = JSON.parse(roh ?? "null") as { id?: unknown; am?: unknown; plan?: unknown; probe_bis?: unknown } | null;
    if (!s || !konto || s.id !== konto || typeof s.am !== "number" || s.am > jetzt + 60_000 || jetzt - s.am > OHNE_NETZ_MS) return null;
    const z = zugangLesen({ plan: s.plan, probe_bis: s.probe_bis });
    return z.stufe === "gast" ? null : z;
  } catch { return null; }
}
/** Konto der gespeicherten Anmeldung, ohne den Server zu fragen */
const kontoAufDemPc = () => { try { return (JSON.parse(localStorage.getItem("gsra-app-auth") ?? "null") as { user?: { id?: string } } | null)?.user?.id ?? null; } catch { return null; } };
function zugangMerken(z: Zugang): void {
  const id = kontoAufDemPc();
  try {
    if (z.stufe === "gast" || !id) localStorage.removeItem(STAND);
    else localStorage.setItem(STAND, JSON.stringify({ id, am: Date.now(), plan: z.stufe, probe_bis: z.probeBis ? new Date(z.probeBis).toISOString() : null }));
  } catch { /* ohne Gerätespeicher: ohne Netz gilt Paddock */ }
}
function ohneNetz(): void {
  if (zugang.stufe !== "gast" || webAnsicht) return;
  let roh: string | null = null;
  try { roh = localStorage.getItem(STAND); } catch { /* kein Gerätespeicher */ }
  const z = zugangGemerkt(roh, kontoAufDemPc(), Date.now());
  if (z) uebernehmen(z);
}

/** Stufe neu laden (nach Anmelden/Abmelden). Ohne Verbindung bleibt die letzte bekannte Stufe. */
export async function aboLaden(): Promise<Stufe> {
  if (!navigator.onLine) ohneNetz(); // gleich, nicht erst nach allen Versuchen
  const { data, error } = await sb().rpc("app_zugang");
  if (!error) {
    const neu = zugangLesen(data);
    // Ohne aufgefrischte Anmeldung fragt der Zugang als Gast an: Das nimmt niemandem etwas weg, der hier angemeldet ist
    if (neu.stufe === "gast" && kontoAufDemPc() && !(await angemeldeteId().catch(() => null))) ohneNetz();
    else {
      uebernehmen(neu);
      if (!webAnsicht) zugangMerken(neu);
    }
  }
  else if (/could not find the function|schema cache/i.test(error.message)) {
    // Datenbank noch ohne SQL 076
    const id = await angemeldeteId().catch(() => null);
    if (!id) uebernehmen(zugangLesen(null));
    else {
      const [plan, rolle] = await Promise.all([sb().rpc("plan_of", { _user: id }), sb().from("profiles").select("role").eq("id", id).maybeSingle()]);
      if (plan.error) return zugang.stufe; // gerade nicht erreichbar: nichts wegnehmen
      uebernehmen(zugangLesen({ plan: plan.data === "pole" || plan.data === "alliance" ? plan.data : "paddock", admin: (rolle.data as { role?: unknown } | null)?.role === "admin" }));
    }
  } else ohneNetz();
  if (wunsch && zugang.stufe !== "gast") {
    wunsch = false;
    if (zugang.stufe === "paddock" && zugang.probeTage) probeAnbieten(nachStart);
  }
  void probeAbgleichen().catch(() => undefined);
  return zugang.stufe;
}

/** „Pole testen“ gedrückt: Dialog zeigen. Noch nicht angemeldet? Dann kommt er gleich nach der Anmeldung. */
export function probeAnbieten(danach: (() => void) | null = null): void {
  nachStart = danach;
  const { bis, tage } = probe();
  if (zugang.stufe === "gast") {
    wunsch = true;
    an.anmelden();
  } else if (bis) an.sagen(`Deine Probezeit läuft schon – bis ${tagText(bis)} ist Pole offen.`);
  else if (tage) dialog?.zeigen(tage);
  else an.sagen(zugang.stufe === "paddock" ? "Du hast die Probezeit schon genutzt." : "Du hast schon ein Abo – alles ist freigeschaltet.");
}

/** Fehlt in der Datenbank noch SQL 077? (rein, für Tests) */
export const probeFehlt = (text: string) => /could not find the function|schema cache/i.test(text);

/** Probezeit starten; Antwort: was nicht geklappt hat, oder null */
async function probeStarten(): Promise<string | null> {
  const k = kennungLesen(await an.kennung?.());
  if (!k.geraet) return "Dein PC ließ sich nicht erkennen. Bitte starte die App neu. Hilft das nicht, schreib der GSRA.";
  const { data, error } = await sb().rpc("app_probe_starten", { _geraet: k.geraet, _iracing: k.iracing });
  if (error) return probeFehlt(error.message) ? "Die Probezeit wird gerade eingerichtet. Bitte versuch es später noch einmal." : serverMeldung(error.message);
  uebernehmen(zugangLesen(data));
  const { bis } = probe();
  if (bis) {
    if (k.iracing) gemeldet(bis);
    an.sagen(`Viel Spaß! Bis ${tagText(bis)} sind die Auswertungen und das Coaching aus Pole offen. Es endet von selbst.`, "ok");
  }
  nachStart?.();
  return null;
}

let gleicht = false, naechsterAbgleich = 0;
const gemeldet = (bis: number) => { try { localStorage.setItem(GEMELDET, String(bis)); } catch { /* dann fragt sie noch einmal */ } };
const schonGemeldet = (bis: number) => { try { return localStorage.getItem(GEMELDET) === String(bis); } catch { return false; } };
/** Läuft die Probezeit, meldet die App einmal, mit welchem iRacing-Konto gefahren wird. Wurde damit schon getestet, endet sie. */
export async function probeAbgleichen(): Promise<void> {
  const { bis } = probe();
  if (!an.kennung || !bis || gleicht || Date.now() < naechsterAbgleich || schonGemeldet(bis)) return;
  gleicht = true;
  try {
    const { iracing } = kennungLesen(await an.kennung());
    if (!iracing) return; // iRacing lief noch nicht
    naechsterAbgleich = Date.now() + 60_000;
    const { data, error } = await sb().rpc("app_probe_iracing", { _iracing: iracing });
    if (error) return;
    gemeldet(bis);
    uebernehmen(zugangLesen(data));
    if ((data as { beendet?: unknown } | null)?.beendet === "iracing") an.sagen("Mit diesem iRacing-Konto wurde Pole schon getestet, deshalb endet die Probezeit hier. Weiter geht es unter „Mitgliedschaft“.");
  } finally {
    gleicht = false;
  }
}

/** Kasten „Im Pole-Abo“ an Stelle einer gesperrten Auswertung: was es gibt, ausprobieren, Weg zur Mitgliedschaft */
export function poleKasten(was: string, oeffnen: () => void, knapp = false, titelText = "Im Pole-Abo"): HTMLElement {
  const box = bau("div", knapp ? "pole-kasten knapp" : "pole-kasten"), reihe = bau("div", "pole-knoepfe");
  const knopf = (text: string, klasse: string, f: () => void) => {
    const b = bau("button", klasse, text);
    b.type = "button";
    b.addEventListener("click", f);
    reihe.append(b);
    return b;
  };
  const { tage } = probe(), test = tage > 0 && titelText === "Im Pole-Abo";
  if (test) {
    knopf(`${tage} Tage kostenlos testen`, "knopf", () => probeAnbieten());
  }
  knopf("Mitgliedschaft ansehen", "knopf leise", oeffnen);
  box.append(bau("strong", "", titelText), bau("p", "", was), reihe);
  if (test && !knapp) box.append(bau("small", "", "Ohne Zahlungsdaten, endet von selbst."));
  return box;
}
