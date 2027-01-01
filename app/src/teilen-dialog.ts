// Dialog „Vergleich teilen“ (Wunsch 07.12.): Bild erzeugen, Vorschau zeigen, dann kopieren (zum Einfügen in Discord,
// WhatsApp, GSRA-Messenger …), als PNG speichern oder – wo das Gerät es kann – über das Teilen-Menü des Systems senden.
// Das Bild entsteht nur auf dem Gerät; hochgeladen wird hier nichts.

import { ohnePfade } from "./klartext.ts";
import { bildName, teilenBildErstellen, type TeilenBilder, type TeilenDaten } from "./teilen-bild.ts";

type Holen = () => { daten: TeilenDaten; bilder: TeilenBilder } | null;
type Melden = (text: string, art?: "ok" | "fehler") => void;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => {
  const e = document.getElementById(id);
  if (!e) throw new Error(`#${id} fehlt`);
  return e as T;
};

let bild: { blob: Blob; url: string; name: string } | null = null;

function freigeben() {
  if (bild) URL.revokeObjectURL(bild.url);
  bild = null;
}

export function teilenEinrichten(holen: Holen, melden: Melden) {
  const dialog = $<HTMLDialogElement>("teilenDialog");
  const vorschau = $<HTMLImageElement>("teilenBild");
  const stand = $("teilenStand");
  const knoepfe = [$<HTMLButtonElement>("teilenKopieren"), $<HTMLButtonElement>("teilenSpeichern"), $<HTMLButtonElement>("teilenSystem")];
  const bereit = (an: boolean) => { for (const k of knoepfe) k.disabled = !an; };

  $("vTeilen").addEventListener("click", async () => {
    const h = holen();
    if (!h) return melden("Wähl zuerst zwei Runden für den Vergleich.", "fehler");
    freigeben();
    vorschau.removeAttribute("src");
    stand.textContent = "Bild wird erstellt …";
    bereit(false);
    if (!dialog.open) dialog.showModal();
    try {
      const schrift = getComputedStyle(document.documentElement).getPropertyValue("--anzeige").trim() || undefined;
      const blob = await teilenBildErstellen(h.daten, h.bilder, schrift);
      bild = { blob, url: URL.createObjectURL(blob), name: bildName(h.daten) };
      vorschau.src = bild.url;
      stand.textContent = "";
      bereit(true);
      // Teilen-Menü des Systems nur, wenn das Gerät Bilder teilen kann
      const datei = new File([blob], bild.name, { type: "image/png" });
      $("teilenSystem").hidden = !(typeof navigator.canShare === "function" && navigator.canShare({ files: [datei] }));
    } catch (e) {
      stand.textContent = `Das Bild ließ sich nicht erstellen: ${ohnePfade(e instanceof Error ? e.message : String(e))}`;
    }
  });

  $("teilenKopieren").addEventListener("click", async () => {
    if (!bild) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": bild.blob })]);
      stand.textContent = "Kopiert – jetzt in Discord, WhatsApp oder im GSRA-Messenger einfügen (Strg + V).";
    } catch (e) {
      console.warn("Bild kopieren:", e);
      stand.textContent = "Kopieren ging hier nicht – speichere das Bild stattdessen als Datei.";
    }
  });

  $("teilenSpeichern").addEventListener("click", () => {
    if (!bild) return;
    const a = document.createElement("a");
    a.href = bild.url;
    a.download = bild.name;
    a.rel = "noopener";
    document.body.append(a);
    a.click();
    a.remove();
    stand.textContent = `Gespeichert als „${bild.name}“ (im Download-Ordner).`;
  });

  $("teilenSystem").addEventListener("click", async () => {
    if (!bild) return;
    try {
      await navigator.share({ files: [new File([bild.blob], bild.name, { type: "image/png" })], title: "GSRA-Rundenvergleich" });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) stand.textContent = "Teilen ging hier nicht – kopiere das Bild oder speichere es.";
    }
  });

  $("teilenZu").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", freigeben);
}
