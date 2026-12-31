// Der Renningenieur sagt Anrufe an (Wunsch 30.12.): „Lena ruft dich an. Soll ich annehmen?“ – „Ja“ oder „Nein“ genügt. Während
// des Gesprächs schweigt er, danach ist er wieder da. Das Mikrofon öffnet die App dafür von selbst, höchstens ein paar Sekunden
// und nur gleich nach der Frage; erkannt wird auf dem PC (sprache.rs). Alles ohne KI.
import { ABGELEHNT, AUFLEGEN, JA, NEIN, RUFT, ZURUECK } from "./anruf-woerter.ts";
import type { AnrufStand } from "./anrufleiste.ts";

const klar = (t: string) => t.toLowerCase().normalize("NFC").replace(/[’`´]/g, "'").trim();
/** Kommt eins der Wörter vor? Als ganzes Wort – außer in Sprachen ohne Leerzeichen */
const enthaelt = (text: string, muster: string, code: string) =>
  new RegExp(code === "zh" || code === "ja" ? `(${muster})` : `(^|[^\\p{L}'])(${muster})(?=[^\\p{L}']|$)`, "u").test(text);
const sprachen = (code: string) => [...new Set([code, "de", "en"])];

/** „Ja“ oder „Nein“ aus dem Gesagten lesen; null = etwas anderes (rein, für Tests). Zuerst in der eigenen Sprache, dort gewinnt
 *  „Nein“ („nicht annehmen“); danach Deutsch und Englisch */
export function antwortLesen(text: string, code: string): "ja" | "nein" | null {
  const t = klar(text);
  if (!t || t.split(/\s+/).length > 7) return null; // so antwortet niemand – das ist eine Frage an den Renningenieur
  if (/kein problem|no problem|warum nicht|why not/.test(t)) return "ja";
  for (const s of sprachen(code)) {
    if (NEIN[s] && enthaelt(t, NEIN[s], s)) return "nein";
    if (JA[s] && enthaelt(t, JA[s], s)) return "ja";
  }
  return null;
}
/** „Leg auf“ während des Gesprächs (rein, für Tests) */
export function auflegenGemeint(text: string, code: string): boolean {
  const t = klar(text);
  return Boolean(t) && t.split(/\s+/).length <= 6 && sprachen(code).some((s) => AUFLEGEN[s] && enthaelt(t, AUFLEGEN[s], s));
}
/** Name zum Vorlesen: ohne Zeichen, die keiner spricht; in Gruppen wer anruft und wo */
export function anruferName(a: Pick<AnrufStand, "name" | "von">): string {
  const rein = (n: string) => n.replace(/[_\-.·|/\\]+/g, " ").replace(/[^\p{L}\p{N} ']/gu, "").replace(/\s+/g, " ").trim().slice(0, 40);
  const [name, von] = [rein(a.name), rein(a.von)];
  return von && von !== name ? `${von}${name ? ` (${name})` : ""}` : name;
}
/** Ansage; frage = mit „Soll ich annehmen?“ (nur, wenn die App die Antwort auch hören kann) */
export function anrufSatz(code: string, a: Pick<AnrufStand, "name" | "von">, frage: boolean): string {
  const [satz, dazu] = RUFT[code] ?? RUFT.de;
  return `${satz.replace("{name}", anruferName(a) || "GSRA")}${frage ? `${/[。？]$/.test(satz) ? "" : " "}${dazu}` : ""}`;
}

export interface AnsageUmgebung {
  /** Renningenieur eingeschaltet, Simulation läuft und die Ansage ist erwünscht */
  an: () => boolean;
  sprache: () => string;
  sagen: (text: string) => Promise<void>;
  /** Kann die App die Antwort hören (Spracherkennung eingerichtet)? */
  kannHoeren: () => boolean;
  hoeren: () => Promise<void>;
  tat: (wort: "annehmen" | "ablehnen" | "auflegen") => void;
  /** Ansagen während des Gesprächs aus bzw. danach wieder an */
  pause: (an: boolean) => void;
  warten?: (ms: number) => Promise<void>;
}
export interface AnrufAnsage {
  stand: (a: AnrufStand) => void;
  /** Gesprochenes; true = war für den Anruf */
  text: (t: string) => boolean;
  /** Nichts verstanden; true = gehörte zur Frage nach dem Anruf */
  nichts: () => boolean;
}

const ANTWORT_MS = 15_000, NOCHMAL_MS = 5_000;
export function anrufAnsageEinrichten(u: AnsageUmgebung): AnrufAnsage {
  const warten = u.warten ?? ((ms: number) => new Promise<void>((ok) => window.setTimeout(ok, ms)));
  let nr = 0, art: AnrufStand["art"] = "aus", wer = "", sprach = false;
  let fertig: (() => void) | null = null; // gesetzt, solange auf die Antwort gehört wird
  const hoerenBeenden = () => { const f = fertig; fertig = null; f?.(); };

  async function fragen(a: AnrufStand, meine: number): Promise<void> {
    // zweimal fragen reicht: Danach bleibt die Karte stehen, und es ist wieder Ruhe zum Fahren
    for (let mal = 0; mal < 2; mal++) {
      if (mal) await warten(NOCHMAL_MS);
      if (meine !== nr || !u.an()) return;
      const hoert = u.kannHoeren();
      await u.sagen(anrufSatz(u.sprache(), a, hoert));
      if (meine !== nr || !hoert) return;
      const antwort = new Promise<void>((ok) => { fertig = ok; });
      try { await u.hoeren(); } catch { hoerenBeenden(); return; }
      await Promise.race([antwort, warten(ANTWORT_MS)]);
      if (meine === nr) fertig = null;
    }
  }

  return {
    stand(a) {
      const neuerAnruf = a.art === "klingelt" && (art !== "klingelt" || a.name + a.von !== wer);
      if (a.art === art && !neuerAnruf) return;
      art = a.art;
      wer = a.name + a.von;
      nr++;
      hoerenBeenden();
      if (art === "klingelt") void fragen(a, nr);
      if (art === "laeuft" && !sprach) { sprach = true; u.pause(true); }
      if (art === "aus" && sprach) {
        sprach = false;
        u.pause(false);
        if (u.an()) void u.sagen(ZURUECK[u.sprache()] ?? ZURUECK.de);
      }
    },
    text(t) {
      const code = u.sprache();
      if (art === "laeuft" && auflegenGemeint(t, code)) { u.tat("auflegen"); return true; }
      if (art !== "klingelt") return false;
      const antwort = antwortLesen(t, code);
      // Etwas Längeres ist eine Frage an den Renningenieur und geht wie immer an ihn
      if (!antwort) { const war = fertig !== null; hoerenBeenden(); return war && t.trim().split(/\s+/).length <= 3; }
      nr++;
      hoerenBeenden();
      u.tat(antwort === "ja" ? "annehmen" : "ablehnen");
      if (antwort === "nein" && u.an()) void u.sagen(ABGELEHNT[code] ?? ABGELEHNT.de);
      return true;
    },
    nichts() { const war = fertig !== null; hoerenBeenden(); return war; },
  };
}
