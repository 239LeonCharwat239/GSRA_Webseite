// Stufen der Mitgliedschaft in der App (Wunsch 07.12.):
//  • kostenlos: die ganze 3D-Auswertung mit Cockpit, Diagramme (auch groß), Zeiten je Kurve, optimale Runde, Konstanz
//  • Pole-Abo: dazu, was der Algorithmus daraus macht – Tipps, wo und wie du Zeit holst („5 Meter später bremsen“),
//    Unter-/Übersteuern mit „Wie verhindere ich das?“, Live-Coaching, Ansagen beim Mitfahren, Übungsplan mit Abzeichen
//  • später eine weitere Stufe für den ganzen KI-Renningenieur (Pläne, Gedächtnis, Gespräche) – nicht hier
// Die Stufe liefert die Datenbank-Funktion plan_of (SQL 011, für alle ausführbar, nur „paddock/pole/alliance“). Das ist
// eine Anzeige-Grenze: die Rechnung läuft ohnehin auf dem eigenen Gerät; bezahlte Dienste auf dem Server (KI) prüfen
// ihre Rechte selbst. Admins sehen alles (zum Prüfen), die Demo auch (zum Ausprobieren).
import { angemeldeteId, sb } from "./konto.ts";

export type Stufe = "gast" | "paddock" | "pole" | "alliance";
let stufe: Stufe = "gast";
let admin = false;
let demoAn = false;
const hoerer = new Set<() => void>();

/** Hat das Pole-Abo (oder mehr), ist Admin oder schaut die Demo an */
export const hatPole = () => demoAn || admin || stufe === "pole" || stufe === "alliance";
export const aboStufe = () => stufe;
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

/** Stufe neu laden (nach Anmelden/Abmelden). Ohne Verbindung bleibt die letzte bekannte Stufe. */
export async function aboLaden(): Promise<Stufe> {
  const id = await angemeldeteId().catch(() => null);
  let neu: Stufe = "gast", neuAdmin = false;
  if (id) {
    const [plan, rolle] = await Promise.all([
      sb().rpc("plan_of", { _user: id }),
      sb().from("profiles").select("role").eq("id", id).maybeSingle(),
    ]);
    if (plan.error) return stufe; // gerade nicht erreichbar: nichts wegnehmen
    neu = plan.data === "pole" || plan.data === "alliance" ? plan.data : "paddock";
    neuAdmin = (rolle.data as { role?: unknown } | null)?.role === "admin";
  }
  if (neu !== stufe || neuAdmin !== admin) {
    stufe = neu;
    admin = neuAdmin;
    melden();
  }
  return stufe;
}

/** Kasten „Im Pole-Abo“ an Stelle einer gesperrten Auswertung: was es gibt, und ein Weg zur Mitgliedschaft */
export function poleKasten(was: string, oeffnen: () => void, knapp = false): HTMLElement {
  const box = document.createElement("div");
  box.className = knapp ? "pole-kasten knapp" : "pole-kasten";
  const titel = document.createElement("strong");
  titel.textContent = "Im Pole-Abo";
  const text = document.createElement("p");
  text.textContent = was;
  const knopf = document.createElement("button");
  knopf.type = "button";
  knopf.className = "knopf leise";
  knopf.textContent = "Mitgliedschaft ansehen";
  knopf.addEventListener("click", oeffnen);
  box.append(titel, text, knopf);
  return box;
}
