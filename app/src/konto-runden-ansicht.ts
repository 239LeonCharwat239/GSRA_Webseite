// Dialog „Runden in deinem Konto“ (SQL 068, Wunsch 05.12.): Runden vom Renn-PC ins private Konto laden und auf dem
// Laptop oder Handy wieder abholen – dort laufen Vergleich, Diagramme und 3D wie gewohnt aus dem Rundenarchiv.
// Neue Runden lädt die App (angemeldet, Schalter an) nach dem Speichern von selbst hoch – eine nach der anderen.
// Alle Texte nur über textContent; Löschen mit zweitem Klick.
import { alleRunden, einfuegen, streckeLoeschen, type ArchivRunde } from "./rundenarchiv.ts";
import { hochladeReihenfolge, istDemoRunde, kontoRundeHochladen, kontoRundeHolen, kontoRundeLoeschen, kontoRunden, rundenSchluessel, sperrFehler, type KontoRunde } from "./konto-runden.ts";
import { anmeldeText } from "./konto-ansicht.ts";
import { gruppe } from "./naesse.ts";
import { webAnsicht } from "./web-ansicht.ts";
import { ladeAnzeige } from "../../src/ladeanimation.ts";

const AUTO = "gsra_konto_runden_auto";
const HOCH = "gsra_konto_runden_hoch"; // schon hochgeladen (Schlüssel), damit nichts doppelt geht

const lesen = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
/** Kommen neue Runden von selbst ins Konto? (Voraussetzung dafür, dass das Team sie sieht) */
export const kontoAutoAn = () => lesen(AUTO) !== "0";
const schreiben = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* privater Modus */ } };
const $ = <T extends HTMLElement = HTMLElement>(id: string) => {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Element #${id} fehlt`);
  return e as T;
};
const neu = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text?: string) => {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
};
export const zeitKurz = (s: number) => {
  if (!Number.isFinite(s) || s <= 0) return "–";
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(3).padStart(6, "0").replace(".", ",")}`;
};
const datumKurz = (d: string) => {
  const t = new Date(d);
  return Number.isNaN(t.getTime()) ? "" : t.toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
};

function hochgeladen(): Set<string> {
  try {
    const l = JSON.parse(lesen(HOCH) ?? "[]") as unknown;
    return new Set(Array.isArray(l) ? l.filter((x): x is string => typeof x === "string").slice(-3000) : []);
  } catch {
    return new Set();
  }
}
function merken(schluessel: string) {
  const s = hochgeladen();
  s.add(schluessel);
  schreiben(HOCH, JSON.stringify([...s].slice(-3000)));
}

export interface KontoRundenSteuerung {
  /** nach dem Speichern einer echten Runde (nicht Demo/Wiedergabe): automatisch hochladen, falls eingeschaltet */
  nachAblegen: (a: ArchivRunde) => void;
  /** fehlende Runden ohne Dialog holen (Web-Ansicht beim Start); Ergebnis = Anzahl neu geholter Runden */
  holenStill: () => Promise<number>;
  /** in Kürze alle noch fehlenden Runden dieses Geräts hochladen (App-Start, Anmeldung, nach einer Telemetrie-Datei) */
  abgleichBald: () => void;
}

export function kontoRundenEinrichten(o: {
  angemeldet: () => boolean;
  hinweis: (t: string, art?: "ok" | "fehler") => void;
  /** nach dem Holen: Streckenliste neu zeigen */
  geholt: () => void;
}): KontoRundenSteuerung {
  const dialog = $<HTMLDialogElement>("kontoRundenDialog");
  const auto = $<HTMLInputElement>("krAuto");
  const stand = $("krStand");
  const liste = $("krListe");
  const hoch = $<HTMLButtonElement>("krHoch");
  const holen = $<HTMLButtonElement>("krHolen");
  auto.checked = lesen(AUTO) !== "0";
  auto.addEventListener("change", () => schreiben(AUTO, auto.checked ? "1" : "0"));

  let beschaeftigt = false;

  const knoepfe = () => {
    const an = o.angemeldet();
    hoch.disabled = !an || beschaeftigt;
    holen.disabled = !an || beschaeftigt;
    auto.disabled = !an;
  };

  async function listeZeigen() {
    knoepfe();
    if (!o.angemeldet()) {
      liste.replaceChildren(neu("p", "hinweis", anmeldeText("Melde dich an, um Runden in deinem Konto zu speichern und auf anderen Geräten anzusehen.")));
      return;
    }
    liste.replaceChildren(ladeAnzeige("Runden werden geladen …", true));
    try {
      const [konto, hier] = await Promise.all([kontoRunden(), alleRunden().catch(() => [] as ArchivRunde[])]);
      const lokal = new Set(hier.map((r) => rundenSchluessel(r)));
      if (!konto.length) {
        liste.replaceChildren(neu("p", "hinweis", "Noch keine Runden im Konto. „Alle Runden von hier hochladen“ legt sie an – neue Runden kommen danach von selbst dazu."));
        return;
      }
      const fehlen = konto.filter((r) => !lokal.has(rundenSchluessel(r))).length;
      stand.textContent = `${konto.length} ${konto.length === 1 ? "Runde" : "Runden"} im Konto${fehlen ? ` · ${fehlen} davon noch nicht auf diesem Gerät` : " · alle auch auf diesem Gerät"}.`;
      const nachStrecke = new Map<string, KontoRunde[]>();
      for (const r of konto) nachStrecke.set(r.strecke, [...(nachStrecke.get(r.strecke) ?? []), r]);
      const teile: HTMLElement[] = [];
      for (const [strecke, runden] of nachStrecke) {
        const gruppe = neu("section", "kr-gruppe");
        gruppe.append(neu("h3", "", `${strecke} (${runden.length})`));
        const ul = neu("ul", "kr-runden");
        for (const r of runden) {
          const li = neu("li");
          const da = lokal.has(rundenSchluessel(r));
          li.append(neu("span", "kr-datum", datumKurz(r.datum)), neu("strong", r.gueltig ? "" : "ungueltig", zeitKurz(r.zeit)),
            neu("span", "kr-auto", r.fahrzeug ?? ""), neu("span", da ? "kr-da" : "kr-fehlt", da ? "hier" : "nur im Konto"));
          const weg = neu("button", "link-knopf kr-weg", "Löschen");
          weg.type = "button";
          let sicher = false;
          weg.addEventListener("click", async () => {
            if (!sicher) {
              sicher = true;
              weg.textContent = "Wirklich? Nochmal klicken";
              window.setTimeout(() => { sicher = false; weg.textContent = "Löschen"; }, 4000);
              return;
            }
            try {
              await kontoRundeLoeschen(r);
              o.hinweis("Runde aus dem Konto gelöscht (auf diesem Gerät bleibt sie).", "ok");
            } catch (e) {
              o.hinweis(e instanceof Error ? e.message : "Löschen hat nicht geklappt.", "fehler");
            }
            void listeZeigen();
          });
          li.append(weg);
          ul.append(li);
        }
        gruppe.append(ul);
        teile.push(gruppe);
      }
      liste.replaceChildren(...teile);
    } catch (e) {
      liste.replaceChildren(neu("p", "hinweis", e instanceof Error ? e.message : "Die Runden im Konto ließen sich nicht laden."));
    }
  }

  /**
   * Abgleich (Wunsch 06.12.: „sobald ich neue Runden fahre, müssen sie im Konto sein – fundamental“): alle Runden dieses
   * Geräts, die noch nicht oben sind, ohne Demo-Runden, jede Strecke früh (hochladeReihenfolge). Eine einzelne kaputte
   * Runde hält nichts auf; bei Limit, Anmeldung oder Sperre geht es später von selbst weiter.
   */
  async function abgleichen(fortschritt: (t: string) => void): Promise<{ neu: number; fehler: number; offen: number; gestoppt: string | null; letzter: string }> {
    const runden = hochladeReihenfolge((await alleRunden()).filter((r) => !istDemoRunde(r)));
    const schon = hochgeladen();
    // Runden bei Nässe einmal mehr: So trägt die Datenbank bei älteren Runden im Konto die Nässe nach (SQL 078)
    const marke = (r: ArchivRunde) => rundenSchluessel(r) + (gruppe(r) === "trocken" ? "" : "|nass");
    const offen = runden.filter((r) => !schon.has(marke(r)));
    let neuZahl = 0, fehler = 0, gestoppt: string | null = null, letzter = "";
    for (let i = 0; i < offen.length; i++) {
      fortschritt(`Lade hoch … ${i + 1} von ${offen.length}`);
      try {
        if ((await kontoRundeHochladen(offen[i])) === "neu") neuZahl++;
        merken(marke(offen[i]));
      } catch (e) {
        const m = e instanceof Error ? e.message : "Hochladen hat nicht geklappt.";
        if (sperrFehler(m)) {
          gestoppt = m;
          break;
        }
        fehler++;
        letzter = m;
      }
    }
    return { neu: neuZahl, fehler, offen: offen.length, gestoppt, letzter };
  }
  const abgleichText = (e: Awaited<ReturnType<typeof abgleichen>>) =>
    !e.offen ? "Alle Runden von hier sind im Konto."
      : `${e.neu} ${e.neu === 1 ? "Runde" : "Runden"} neu im Konto${e.fehler ? ` · ${e.fehler} nicht geklappt (${e.letzter})` : ""}${e.gestoppt ? ` · angehalten: ${e.gestoppt} Es geht später von selbst weiter.` : ""}`;

  /** Demo-Runden, die früher mit hochgeladen wurden, wieder aus dem Konto nehmen (nur die ausgedachte Demo-Strecke) */
  async function demoAufraeumen(): Promise<number> {
    const demo = (await kontoRunden()).filter((r) => istDemoRunde(r));
    let weg = 0;
    for (const r of demo) {
      try {
        await kontoRundeLoeschen(r);
        weg++;
      } catch { /* beim nächsten Mal */ }
    }
    return weg;
  }

  // Automatisch: beim Start, nach jeder Runde, nach einer Telemetrie-Datei; nach einem Limit in 20 Minuten erneut
  let autoTimer: number | null = null;
  let autoLaeuft = false;
  let demoGeprueft = false;
  function autoPlanen(verzoegerungMs = 3000) {
    if (webAnsicht || autoTimer != null) return;
    autoTimer = window.setTimeout(async () => {
      autoTimer = null;
      if (autoLaeuft || beschaeftigt || !o.angemeldet() || lesen(AUTO) === "0") return;
      autoLaeuft = true;
      try {
        if (!demoGeprueft) {
          demoGeprueft = true;
          const weg = await demoAufraeumen().catch(() => 0);
          if (weg) o.hinweis(`${weg} Demo-${weg === 1 ? "Runde" : "Runden"} aus deinem Konto entfernt – dort gehören nur echte Runden hin.`, "ok");
        }
        const e = await abgleichen(() => {});
        if (e.gestoppt) {
          if (/zu viele/i.test(e.gestoppt)) autoPlanen(20 * 60_000);
          else o.hinweis(`Runden im Konto: ${e.gestoppt}`, "fehler");
        }
        if (dialog.open) {
          stand.textContent = abgleichText(e);
          void listeZeigen();
        }
      } catch { /* offline: beim nächsten Anlass */ } finally {
        autoLaeuft = false;
      }
    }, verzoegerungMs);
  }

  // alle Runden dieses Geräts hochladen (was schon oben ist, überspringt die Datenbank von selbst)
  hoch.addEventListener("click", async () => {
    if (beschaeftigt || autoLaeuft) return;
    beschaeftigt = true;
    knoepfe();
    try {
      await demoAufraeumen().catch(() => 0);
      stand.textContent = abgleichText(await abgleichen((t) => { stand.textContent = t; }));
    } catch (e) {
      stand.textContent = e instanceof Error ? e.message : "Hochladen hat nicht geklappt.";
    } finally {
      beschaeftigt = false;
      void listeZeigen();
    }
  });

  /** fehlende Runden aus dem Konto auf dieses Gerät holen (fortschritt: Zwischenstand anzeigen) */
  async function fehlendeHolen(fortschritt: (t: string) => void): Promise<{ geholt: number; fehler: number; offen: number; letzter: string }> {
    let geholt = 0, fehler = 0, letzter = "";
    const [konto, hier] = await Promise.all([kontoRunden(), alleRunden().catch(() => [] as ArchivRunde[])]);
    const lokal = new Set(hier.map((r) => rundenSchluessel(r)));
    const offen = konto.filter((r) => !istDemoRunde(r) && !lokal.has(rundenSchluessel(r)));
    for (let i = 0; i < offen.length; i++) {
      fortschritt(`Hole … ${i + 1} von ${offen.length}`);
      try {
        if (await einfuegen(await kontoRundeHolen(offen[i]))) geholt++;
        merken(rundenSchluessel(offen[i]));
      } catch (e) {
        fehler++;
        letzter = `${offen[i].strecke}: ${e instanceof Error ? e.message : "nicht lesbar"}`;
      }
    }
    if (geholt) o.geholt();
    return { geholt, fehler, offen: offen.length, letzter };
  }

  holen.addEventListener("click", async () => {
    if (beschaeftigt) return;
    beschaeftigt = true;
    knoepfe();
    try {
      const { geholt, fehler, offen, letzter } = await fehlendeHolen((t) => { stand.textContent = t; });
      stand.textContent = offen
        ? `${geholt} ${geholt === 1 ? "Runde" : "Runden"} auf dieses Gerät geholt${fehler ? ` · ${fehler} nicht lesbar (${letzter})` : ""}. Je Auto bleiben die 5 schnellsten und die 20 letzten.`
        : "Alle Runden aus dem Konto sind schon auf diesem Gerät.";
    } catch (e) {
      stand.textContent = e instanceof Error ? e.message : "Holen hat nicht geklappt.";
    } finally {
      beschaeftigt = false;
      void listeZeigen();
    }
  });

  $("vKontoRunden").addEventListener("click", () => {
    stand.textContent = "";
    dialog.showModal();
    void listeZeigen();
  });
  $("krZu").addEventListener("click", () => dialog.close());

  // Web-Ansicht (/telemetrie/): hier entsteht keine Runde – nichts hochladen, nur holen
  if (webAnsicht) {
    $("krText").textContent = "Deine Runden aus dem Konto – hochgeladen von der GSRA-App am PC. Hier siehst du sie mit Vergleich, Diagrammen und 3D; dafür liegen sie auch im Speicher dieses Browsers. Privat – nur du siehst sie, und dein Team nur, wenn du das unter „Vergleich im Team“ einschaltest.";
    $("krAutoZeile").hidden = true;
    hoch.hidden = true;
    holen.textContent = "Neue Runden holen";
  }

  return {
    holenStill: async () => {
      if (!o.angemeldet() || beschaeftigt) return 0;
      beschaeftigt = true;
      try {
        // Demo-Runden, die früher aus dem Konto kamen, aus dem Speicher dieses Browsers nehmen
        const lokalDemo = new Set((await alleRunden().catch(() => [] as ArchivRunde[])).filter((r) => istDemoRunde(r)).map((r) => r.strecke));
        for (const s of lokalDemo) await streckeLoeschen(s).catch(() => undefined);
        await demoAufraeumen().catch(() => 0);
        const { geholt, fehler, letzter } = await fehlendeHolen(() => {});
        if (geholt || lokalDemo.size) o.geholt();
        if (geholt) o.hinweis(`${geholt} ${geholt === 1 ? "Runde" : "Runden"} aus deinem Konto geladen.`, "ok");
        if (fehler) o.hinweis(`${fehler} ${fehler === 1 ? "Runde ließ" : "Runden ließen"} sich nicht laden – ${letzter}`, "fehler");
        return geholt;
      } catch {
        return 0;
      } finally {
        beschaeftigt = false;
      }
    },
    nachAblegen: (a) => {
      if (istDemoRunde(a)) return;
      autoPlanen(1500);
    },
    abgleichBald: () => autoPlanen(3000),
  };
}
