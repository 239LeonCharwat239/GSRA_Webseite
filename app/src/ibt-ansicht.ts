// Dialog „Telemetrie-Datei übernehmen“ (Wunsch 04.12.): in der App die .ibt-Dateien aus Dokumente\iRacing\telemetry
// zur Auswahl (Rust prüft Ordner, Namen und Größe), überall zusätzlich „Andere Datei wählen …“. Alle Texte per textContent.
import { ibtEinlesen, type ImportErgebnis } from "./ibt-import.ts";
import { MAX_IBT_BYTES } from "./ibt.ts";

type TelemetrieDatei = { name: string; groesse: number; geaendert: number };

const neu = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text?: string) => {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
};
const mb = (b: number) => `${(b / 1024 / 1024).toLocaleString("de-DE", { maximumFractionDigits: 1 })} MB`;

/** Kurzfassung für den Hinweis nach dem Übernehmen */
export function ergebnisText(e: ImportErgebnis): string {
  if (e.schonDa) return `${e.strecke}: Diese Datei ist schon übernommen – nichts doppelt gezählt.`;
  const teile = [`${e.strecke}: ${e.runden} ${e.runden === 1 ? "vollständige Runde" : "vollständige Runden"} gelesen`];
  if (e.neu) teile.push(`${e.neu} neu im Archiv`);
  if (e.angehaengt) teile.push(`${e.angehaengt} gespeicherte ${e.angehaengt === 1 ? "Runde" : "Runden"} um die echte Fahrlinie ergänzt`);
  let text = `${teile.join(", ")}.`;
  if (e.profil) text += " Streckenprofil mit Höhenmetern, Randsteinen und Breite gespeichert – zu sehen in „Mitfahren (3D)“.";
  else if (!e.mitGps) text += " In der Datei fehlen GPS-Daten – ohne Höhenmeter und Fahrlinie.";
  return text;
}

export function ibtDialogEinrichten(o: { istApp: boolean; fertig: (e: ImportErgebnis) => void | Promise<void> }) {
  const dialog = document.getElementById("ibtDialog") as HTMLDialogElement | null;
  const listeEl = document.getElementById("ibtListe");
  const stand = document.getElementById("ibtStand");
  const eingabe = document.getElementById("ibtDatei") as HTMLInputElement | null;
  const dateiKnopf = document.getElementById("ibtDateiKnopf");
  if (!dialog || !listeEl || !stand || !eingabe || !dateiKnopf) return { oeffnen: () => {}, uebernehmen: async () => {} };
  let laeuft = false;

  const melden = (text: string, fehler = false) => {
    stand.textContent = text;
    stand.classList.toggle("fehler", fehler);
  };
  const sperren = (an: boolean) => {
    laeuft = an;
    dateiKnopf.classList.toggle("aus", an);
    eingabe.disabled = an;
    for (const b of listeEl.querySelectorAll("button")) b.disabled = an;
  };

  async function uebernehmen(holen: () => Promise<ArrayBuffer | Uint8Array>, name: string) {
    if (laeuft) return;
    sperren(true);
    melden(`${name}: wird geladen …`);
    try {
      const daten = await holen();
      const e = await ibtEinlesen(daten, (t) => melden(`${name}: ${t}`));
      melden(ergebnisText(e));
      await o.fertig(e);
    } catch (err) {
      melden(err instanceof Error ? err.message : String(err), true);
    } finally {
      sperren(false);
    }
  }

  const liste: HTMLElement = listeEl;
  async function listeZeigen() {
    if (!o.istApp) {
      liste.replaceChildren(neu("li", "leer-zeile", "Die Liste aus „Dokumente\\iRacing\\telemetry“ zeigt die App – hier über „Andere Datei wählen …“."));
      return;
    }
    liste.replaceChildren(neu("li", "leer-zeile", "Suche Telemetrie-Dateien …"));
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const dateien = await invoke<TelemetrieDatei[]>("ibt_liste");
      if (!dateien.length) {
        liste.replaceChildren(neu("li", "leer-zeile", "Noch keine Telemetrie-Dateien. Im Auto Alt+L drücken (Aufzeichnung an), ein paar Runden fahren – danach steht die Datei hier."));
        return;
      }
      liste.replaceChildren(...dateien.map((d) => {
        const li = neu("li");
        const text = neu("span");
        text.append(neu("strong", "", d.name), neu("small", "", `${mb(d.groesse)} · ${new Date(d.geaendert).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })}`));
        const knopf = neu("button", "knopf leise", "Übernehmen");
        knopf.type = "button";
        knopf.disabled = laeuft;
        knopf.addEventListener("click", () => void uebernehmen(() => invoke<ArrayBuffer>("ibt_datei", { name: d.name }), d.name));
        li.append(text, knopf);
        return li;
      }));
    } catch (err) {
      liste.replaceChildren(neu("li", "leer-zeile", `Ordner nicht lesbar: ${err instanceof Error ? err.message : String(err)}`));
    }
  }

  eingabe.addEventListener("change", () => {
    const datei = eingabe.files?.[0];
    eingabe.value = "";
    if (!datei) return;
    if (!/\.ibt$/i.test(datei.name)) return melden("Bitte eine .ibt-Datei von iRacing wählen.", true);
    if (datei.size > MAX_IBT_BYTES) return melden("Die Datei ist zu groß (über 2 GB).", true);
    void uebernehmen(() => datei.arrayBuffer(), datei.name);
  });
  document.getElementById("ibtZu")?.addEventListener("click", () => dialog.close());

  return {
    oeffnen() {
      if (!laeuft) melden("");
      if (!dialog.open) dialog.showModal();
      void listeZeigen();
    },
    /** ohne Dialog (Entwicklung: ?ibt=…) */
    uebernehmen,
  };
}
