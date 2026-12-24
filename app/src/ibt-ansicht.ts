// Dialog „Telemetrie-Dateien“ (Wunsch 04.12.: nicht über den Datei-Explorer, am besten automatisch): in der App die
// .ibt-Dateien aus Dokumente\iRacing\telemetry mit Strecke und Auto (aus dem Dateikopf, Rust prüft Ordner, Namen und
// Größe), „übernommen“-Haken, Schalter für das automatische Übernehmen und eine Fläche zum Hineinziehen; überall
// zusätzlich „Datei wählen …“. Alle Texte per textContent.
import { autoAn, autoSetzen, dateiSchluessel, gesehenLaden, gesehenMerken, type TelemetrieDatei } from "./ibt-auto.ts";
import { ibtEinlesen, type ImportErgebnis } from "./ibt-import.ts";
import { MAX_IBT_BYTES, sitzungAusYaml } from "./ibt.ts";

const neu = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text?: string) => {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
};
const mb = (b: number) => `${(b / 1024 / 1024).toLocaleString("de-DE", { maximumFractionDigits: 1 })} MB`;
const KOPF_LISTE = 30; // Strecke/Auto nur für die neuesten Dateien lesen

/** Kurzfassung für den Hinweis nach dem Übernehmen */
export function ergebnisText(e: ImportErgebnis): string {
  const n = e.stints.length, reifen = n ? ` ${n === 1 ? "Ein Stint" : `${n} Stints`} mit Reifen-Auswertung – zu sehen unter „Sprit & Stint“.` : "";
  if (e.schonDa) return `${e.strecke}: Diese Datei ist schon übernommen – nichts doppelt gezählt.${reifen}`;
  const teile = [`${e.strecke}: ${e.runden} ${e.runden === 1 ? "vollständige Runde" : "vollständige Runden"} gelesen`];
  if (e.neu) teile.push(`${e.neu} neu im Archiv`);
  if (e.angehaengt) teile.push(`${e.angehaengt} gespeicherte ${e.angehaengt === 1 ? "Runde" : "Runden"} um die Messwerte der Datei ergänzt`);
  let text = `${teile.join(", ")}.`;
  if (e.profil) text += " Streckenprofil mit Höhenmetern, Randsteinen und Breite gespeichert – zu sehen in „Mitfahren (3D)“.";
  else if (!e.mitGps) text += " In der Datei fehlen GPS-Daten – ohne Höhenmeter und Fahrlinie.";
  if (e.fahrwerk) text += " Fahrhöhe und Dämpfer sind dabei – zu sehen im Vergleich unter „Setup“.";
  return text + reifen;
}

/** Strecke und Auto aus dem Dateinamen von iRacing („auto_strecke variante 2026-12-02 19-41-12.ibt“) – Ersatz, solange
 *  der Kopf noch nicht gelesen ist */
export function nameZerlegen(name: string): { auto: string; strecke: string; wann: string } | null {
  const m = /^([^_]+)_(.+?)\s+(\d{4}-\d{2}-\d{2})\s+(\d{2})-(\d{2})-\d{2}\.ibt$/i.exec(name);
  return m ? { auto: m[1], strecke: m[2], wann: `${m[3]} ${m[4]}:${m[5]}` } : null;
}

const kopfSpeicher = new Map<string, { strecke: string | null; fahrzeug: string | null }>();

export type Uebernahme = (holen: () => Promise<ArrayBuffer | Uint8Array>, name: string, o?: { still?: boolean }) => Promise<ImportErgebnis | null>;

export function ibtDialogEinrichten(o: { istApp: boolean; fertig: (e: ImportErgebnis, still: boolean) => void | Promise<void> }) {
  const dialog = document.getElementById("ibtDialog") as HTMLDialogElement | null;
  const listeEl = document.getElementById("ibtListe");
  const stand = document.getElementById("ibtStand");
  const eingabe = document.getElementById("ibtDatei") as HTMLInputElement | null;
  const dateiKnopf = document.getElementById("ibtDateiKnopf");
  const ablage = document.getElementById("ibtAblage");
  const auto = document.getElementById("ibtAuto") as HTMLInputElement | null;
  if (!dialog || !listeEl || !stand || !eingabe || !dateiKnopf) {
    const nichts: Uebernahme = async () => null;
    return { oeffnen: () => {}, uebernehmen: nichts, beschaeftigt: () => false, listeNeu: () => {} };
  }
  let laeuft = false;

  const melden = (text: string, fehler = false) => {
    stand.textContent = text;
    stand.classList.toggle("fehler", fehler);
  };
  const sperren = (an: boolean) => {
    laeuft = an;
    dateiKnopf.classList.toggle("aus", an);
    eingabe.disabled = an;
    ablage?.classList.toggle("aus", an);
    for (const b of listeEl.querySelectorAll("button")) b.disabled = an;
  };

  const uebernehmen: Uebernahme = async (holen, name, opt = {}) => {
    if (laeuft) return null;
    sperren(true);
    melden(`${name}: wird geladen …`);
    try {
      const daten = await holen();
      const e = await ibtEinlesen(daten, (t) => melden(`${name}: ${t}`));
      melden(ergebnisText(e));
      await o.fertig(e, !!opt.still);
      return e;
    } catch (err) {
      melden(err instanceof Error ? err.message : String(err), true);
      return null;
    } finally {
      sperren(false);
      if (dialog.open) void listeZeigen();
    }
  };

  async function kopf(name: string): Promise<{ strecke: string | null; fahrzeug: string | null } | null> {
    const da = kopfSpeicher.get(name);
    if (da) return da;
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const roh = await invoke<ArrayBuffer>("ibt_kopf", { name });
      const info = sitzungAusYaml(new TextDecoder("windows-1252").decode(roh));
      const k = { strecke: info.strecke, fahrzeug: info.fahrzeug };
      kopfSpeicher.set(name, k);
      return k;
    } catch {
      return null;
    }
  }

  const liste: HTMLElement = listeEl;
  async function listeZeigen() {
    if (!o.istApp) {
      liste.replaceChildren(neu("li", "leer-zeile", "Die Liste aus „Dokumente\\iRacing\\telemetry“ zeigt die App – hier die Datei hineinziehen oder „Datei wählen …“."));
      return;
    }
    if (!liste.childElementCount) liste.replaceChildren(neu("li", "leer-zeile", "Suche Telemetrie-Dateien …"));
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const dateien = await invoke<TelemetrieDatei[]>("ibt_liste");
      if (!dateien.length) {
        liste.replaceChildren(neu("li", "leer-zeile", "Noch keine Telemetrie-Dateien. Im Auto Alt+L drücken (Aufzeichnung an), ein paar Runden fahren – danach erscheint die Datei hier und wird von selbst übernommen."));
        return;
      }
      const gesehen = gesehenLaden() ?? new Set<string>();
      liste.replaceChildren(...dateien.map((d, i) => {
        const li = neu("li");
        const text = neu("span");
        const titel = neu("strong", "", d.name);
        const nz = nameZerlegen(d.name);
        if (nz) titel.textContent = `${nz.strecke} · ${nz.auto}`;
        const zeile = neu("small", "", `${mb(d.groesse)} · ${new Date(d.geaendert).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })}`);
        text.title = d.name;
        text.append(titel, zeile);
        if (i < KOPF_LISTE) {
          void kopf(d.name).then((k) => {
            if (k?.strecke) titel.textContent = k.fahrzeug ? `${k.strecke} · ${k.fahrzeug}` : k.strecke;
          });
        }
        const schon = gesehen.has(dateiSchluessel(d));
        if (schon) li.append(neu("span", "ibt-haken", "✓ übernommen"));
        const knopf = neu("button", "knopf leise", schon ? "Erneut" : "Übernehmen");
        knopf.type = "button";
        knopf.disabled = laeuft;
        knopf.title = schon ? "Noch einmal übernehmen" : "Jetzt übernehmen";
        knopf.addEventListener("click", () => {
          void uebernehmen(() => invoke<ArrayBuffer>("ibt_datei", { name: d.name }), d.name).then((e) => {
            if (e) gesehenMerken([dateiSchluessel(d)]);
          });
        });
        li.prepend(text);
        li.append(knopf);
        return li;
      }));
    } catch (err) {
      liste.replaceChildren(neu("li", "leer-zeile", `Ordner nicht lesbar: ${err instanceof Error ? err.message : String(err)}`));
    }
  }

  function dateiPruefen(datei: File): boolean {
    if (!/\.ibt$/i.test(datei.name)) {
      melden("Bitte eine .ibt-Datei von iRacing wählen.", true);
      return false;
    }
    if (datei.size > MAX_IBT_BYTES) {
      melden("Die Datei ist zu groß (über 2 GB).", true);
      return false;
    }
    return true;
  }
  eingabe.addEventListener("change", () => {
    const datei = eingabe.files?.[0];
    eingabe.value = "";
    if (datei && dateiPruefen(datei)) void uebernehmen(() => datei.arrayBuffer(), datei.name);
  });
  // Hineinziehen: irgendwo ins App-Fenster – der Dialog geht auf und übernimmt die Datei. Andere Dateien öffnet das
  // Fenster nie (sonst würde es zur Datei wechseln).
  window.addEventListener("dragover", (e) => {
    if (!e.dataTransfer?.types.includes("Files")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = laeuft ? "none" : "copy";
    ablage?.classList.add("ziel");
  });
  window.addEventListener("dragleave", (e) => {
    if (!e.relatedTarget) ablage?.classList.remove("ziel");
  });
  window.addEventListener("drop", (e) => {
    if (!e.dataTransfer?.types.includes("Files")) return;
    e.preventDefault();
    ablage?.classList.remove("ziel");
    if (!dialog.open) dialog.showModal();
    void listeZeigen();
    if (laeuft) return;
    const dateien = [...e.dataTransfer.files];
    if (dateien.length > 1) melden("Bitte eine Datei auf einmal hineinziehen.", true);
    else if (dateien[0] && dateiPruefen(dateien[0])) void uebernehmen(() => dateien[0].arrayBuffer(), dateien[0].name);
  });
  if (auto) {
    auto.checked = autoAn();
    auto.disabled = !o.istApp;
    auto.addEventListener("change", () => autoSetzen(auto.checked));
  }
  document.getElementById("ibtZu")?.addEventListener("click", () => dialog.close());
  // Wunsch 06.12.: beim ersten Start kommen nur die neuesten Dateien von selbst – „Alle übernehmen“ holt auch die älteren
  const alleKnopf = document.getElementById("ibtAlle") as HTMLButtonElement | null;
  if (alleKnopf) {
    alleKnopf.hidden = !o.istApp;
    alleKnopf.addEventListener("click", async () => {
      if (laeuft) return;
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        const gesehen = gesehenLaden() ?? new Set<string>();
        const offen = (await invoke<TelemetrieDatei[]>("ibt_liste")).filter((d) => !gesehen.has(dateiSchluessel(d)));
        if (!offen.length) {
          melden("Alle Dateien aus der Liste sind schon übernommen.");
          return;
        }
        let ok = 0, runden = 0;
        for (let i = 0; i < offen.length; i++) {
          const d = offen[i];
          const e = await uebernehmen(() => invoke<ArrayBuffer>("ibt_datei", { name: d.name }), `${i + 1}/${offen.length} ${d.name}`, { still: true });
          if (e) {
            ok++;
            runden += e.neu;
            gesehenMerken([dateiSchluessel(d)]);
          }
        }
        melden(`${ok} von ${offen.length} Dateien übernommen – ${runden} ${runden === 1 ? "Runde" : "Runden"} neu im Archiv.`);
      } catch (err) {
        melden(err instanceof Error ? err.message : String(err), true);
      }
    });
  }

  return {
    oeffnen() {
      if (!laeuft) melden("");
      if (!dialog.open) dialog.showModal();
      void listeZeigen();
    },
    uebernehmen,
    beschaeftigt: () => laeuft,
    listeNeu: () => {
      if (dialog.open) void listeZeigen();
    },
  };
}
