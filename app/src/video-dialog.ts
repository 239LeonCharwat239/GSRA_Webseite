// Dialog „Runde als Video“ (Wunsch 24.12.): Ausschnitt, Kamera, Format und Schärfe wählen, Vorschau ansehen, rechnen lassen,
// speichern. Das Video entsteht ganz auf dem PC; hochgeladen wird hier nichts. Regeln der Stufen: video-plan.ts.

import { ohnePfade } from "./klartext.ts";
import type { Kamera3d } from "./szene3d.ts";
import { videoAbspann, videoEinblenden, videoFlaechen, type Flaeche, type VideoKopf, type VideoStand } from "./video-bild.ts";
import {
  bildZeit, clipStueck, groesseText, kurveZurZeit, laengeText, restText, SCHAERFEN, videoErlaubt, videoMasse, videoName, videoPlanen,
  type VideoFormat, type VideoKurve, type VideoPlan, type VideoSchaerfe,
} from "./video-plan.ts";

export type FilmWahl = { format: VideoFormat; schaerfe: VideoSchaerfe; kamera: Kamera3d; mitRef: boolean; frei: Flaeche[] };
export type Film = {
  /** 3D-Bild zur Zeit t (Sekunden der Runde) auf die Leinwand; uhrMs = Zeit im Video. false = Ansicht ausgefallen */
  bild: (t: number, uhrMs: number) => boolean;
  /** Werte für die Einblendungen zur Zeit t */
  stand: (t: number) => Omit<VideoStand, "kurve">;
  ende: () => void;
};
export type VideoQuelle = {
  /** Dauer deiner Runde und der Referenz */
  duZeit: number; refZeit: number;
  strecke: string | null; fahrzeug: string | null;
  kurven: VideoKurve[];
  /** vorgeschlagene Kurve (Platz in der Liste): die gerade geöffnete, sonst die mit dem größten Zeitverlust */
  vorschlag: number;
  kamera: Kamera3d;
  /** 3D-Ansicht für das Video herrichten; wartet, bis Strecke, Autos und Himmel da sind. null = keine 3D-Grafik */
  film: (leinwand: HTMLCanvasElement, w: FilmWahl) => Promise<Film | null>;
};
export type VideoHelfer = {
  holen: () => VideoQuelle | null;
  melden: (text: string, art?: "ok" | "fehler") => void;
  pole: () => boolean;
  poleKasten: (was: string) => HTMLElement;
  /** true, solange gerade in iRacing gefahren wird: dann gehört die Grafikkarte dem Spiel */
  faehrt: () => boolean;
};

const $ = <T extends HTMLElement = HTMLElement>(id: string) => {
  const e = document.getElementById(id);
  if (!e) throw new Error(`#${id} fehlt`);
  return e as T;
};
const RUNDE = "runde";

export function videoEinrichten(h: VideoHelfer) {
  const dialog = $<HTMLDialogElement>("videoDialog"), stueck = $<HTMLSelectElement>("videoStueck"), leinwand = $<HTMLCanvasElement>("videoLeinwand");
  const fertig = $<HTMLVideoElement>("videoFertig"), stand = $("videoStand"), balken = $("videoBalken"), info = $("videoInfo");
  const start = $<HTMLButtonElement>("videoStart"), speichern = $<HTMLButtonElement>("videoSpeichern"), system = $<HTMLButtonElement>("videoSystem");
  const neu = $<HTMLButtonElement>("videoNeu"), abbrechen = $<HTMLButtonElement>("videoAbbrechen"), zu = $<HTMLButtonElement>("videoZu"), mitRef = $<HTMLInputElement>("videoRef");
  const wahl: { format: VideoFormat; schaerfe: VideoSchaerfe; kamera: Kamera3d } = { format: "quer", schaerfe: "hd", kamera: "verfolger" };
  let quelle: VideoQuelle | null = null, laeuft: AbortController | null = null, ergebnis: { datei: Blob; url: string; name: string } | null = null;
  let vorschauNr = 0, vorschauLauf: Promise<void> = Promise.resolve(), schrift = "Segoe UI, system-ui, sans-serif";

  const gruppen = [...dialog.querySelectorAll<HTMLButtonElement>("[data-video]")];
  const kurve = () => (stueck.value === RUNDE ? null : quelle?.kurven[Number(stueck.value)] ?? null);
  const plan = (): VideoPlan | null => (quelle ? videoPlanen(quelle.duZeit, clipStueck(kurve()), wahl.schaerfe, h.pole()) : null);
  const kopf = (): VideoKopf => ({
    strecke: quelle?.strecke ?? null, fahrzeug: quelle?.fahrzeug ?? null, stueck: kurve()?.text ?? null, logo: document.querySelector<HTMLImageElement>("img.app-logo"),
  });

  function wegwerfen() {
    if (ergebnis) URL.revokeObjectURL(ergebnis.url);
    ergebnis = null;
    fertig.pause();
    fertig.removeAttribute("src");
    fertig.load();
    fertig.hidden = true;
  }

  /** Auswahl, Knöpfe und Angaben auf den Stand bringen */
  function zeigen() {
    const pole = h.pole();
    if (videoErlaubt(stueck.value === RUNDE, wahl.schaerfe, pole).schaerfe !== wahl.schaerfe) wahl.schaerfe = "hd";
    for (const b of gruppen) {
      const [art, wert] = (b.dataset.video ?? "").split(":");
      b.setAttribute("aria-pressed", String((wahl as Record<string, string>)[art] === wert));
      const gesperrt = art === "schaerfe" && SCHAERFEN[wert as VideoSchaerfe].pole && !pole;
      b.disabled = !!laeuft || gesperrt;
      b.title = gesperrt ? "Im Pole-Abo" : b.dataset.titel ?? "";
    }
    stueck.disabled = mitRef.disabled = !!laeuft;
    for (const o of stueck.options) if (o.value === RUNDE) o.disabled = !pole;
    leinwand.hidden = !!ergebnis;
    $("videoWahl").hidden = !!ergebnis;
    $("videoPole").hidden = pole || !!laeuft || !!ergebnis;
    start.hidden = !!laeuft || !!ergebnis;
    abbrechen.hidden = !laeuft;
    speichern.hidden = neu.hidden = !ergebnis;
    if (!ergebnis) system.hidden = true;
    zu.disabled = !!laeuft;
    balken.hidden = !laeuft;
    $("videoVorschau").classList.toggle("hoch", wahl.format === "hoch");
    const p = plan();
    start.disabled = !p;
    info.textContent = ergebnis ? "" : p
      ? `${laengeText(p.dauer)}, etwa ${groesseText(p.bytes)}.${p.gekuerzt ? " Der kostenlose Clip endet nach 15 Sekunden." : ""} Ohne Ton und ohne Namen.`
      : "Dieser Abschnitt ist zu kurz für ein Video.";
  }

  function malen(film: Film, p: VideoPlan, i: number): boolean {
    const q = quelle, c = leinwand.getContext("2d");
    if (!q || !c) return false;
    const { t, abspann } = bildZeit(p, i), k = kurve(), m = videoMasse(wahl.format, wahl.schaerfe);
    if (!film.bild(t, (i * 1000) / p.rate)) return false;
    c.setTransform(m.mass, 0, 0, m.mass, 0, 0);
    if (abspann < 1) videoEinblenden(c, wahl.format, kopf(), { ...film.stand(t), kurve: kurveZurZeit(q.kurven, t) }, schrift);
    videoAbspann(c, wahl.format, kopf(), { duZeit: q.duZeit, refZeit: mitRef.checked ? q.refZeit : null, kurveDiff: k ? k.diff : null }, abspann, schrift);
    return true;
  }
  const filmHolen = (q: VideoQuelle) => {
    const m = videoMasse(wahl.format, wahl.schaerfe), f = videoFlaechen(wahl.format);
    leinwand.width = m.b;
    leinwand.height = m.h;
    return q.film(leinwand, { ...wahl, mitRef: mitRef.checked, frei: [f.kopf, f.zeit, f.werte, f.kurve] });
  };

  /** ein Standbild aus der Mitte des Ausschnitts, genau so wie im Video; schnelle Klicks: nur das letzte zählt */
  function vorschau(): Promise<void> {
    const nr = ++vorschauNr;
    vorschauLauf = vorschauLauf.then(async () => {
      if (nr !== vorschauNr || laeuft || ergebnis || !dialog.open || !quelle) return;
      const p = plan();
      if (!p) return;
      stand.textContent = "Vorschau wird gezeichnet …";
      let film: Film | null = null;
      try {
        film = await filmHolen(quelle);
        const i = Math.round((p.fahrt - 1) * 0.5);
        // zwei Bilder: Bewegungsunschärfe und Räder brauchen ein voriges
        const ok = !!film && dialog.open && malen(film, p, i - 1) && malen(film, p, i);
        stand.textContent = ok ? "" : film ? "" : "Dieses Gerät kann die 3D-Grafik nicht zeigen, deshalb geht hier kein Video.";
        start.disabled = !film;
      } catch (e) {
        stand.textContent = `Die Vorschau ging nicht: ${ohnePfade(e instanceof Error ? e.message : String(e))}`;
      } finally {
        film?.ende();
      }
    });
    return vorschauLauf;
  }

  /** solange gefahren wird, macht das Video Pause */
  const warten = (): Promise<void> | null => {
    if (!h.faehrt()) return null;
    stand.textContent = "Pause, solange du fährst. Danach geht es von selbst weiter.";
    return new Promise((weiter) => {
      const uhr = window.setInterval(() => {
        if (h.faehrt() && !laeuft?.signal.aborted) return;
        window.clearInterval(uhr);
        weiter();
      }, 1000);
    });
  };

  async function rechnen() {
    const q = quelle, p = plan();
    if (!q || !p || laeuft) return;
    const lauf = laeuft = new AbortController();
    vorschauNr++;
    zeigen();
    stand.textContent = "Video wird vorbereitet …";
    const i = balken.querySelector("i")!, stelle = (n: number) => { i.style.width = `${(n * 100).toFixed(1)}%`; balken.setAttribute("aria-valuenow", String(Math.round(n * 100))); };
    stelle(0);
    let film: Film | null = null, beginn = 0, gewartet = 0, gemeldet = 0;
    try {
      await vorschauLauf;
      const { videoSchreiben } = await import("./video-export.ts");
      film = await filmHolen(q);
      if (!film) throw new Error("Dieses Gerät kann die 3D-Grafik nicht zeigen.");
      const f = film, m = videoMasse(wahl.format, wahl.schaerfe), s = SCHAERFEN[wahl.schaerfe];
      beginn = performance.now();
      const datei = await videoSchreiben({
        breite: m.b, hoehe: m.h, rate: p.rate, bit: s.bit, bilder: p.bilder, leinwand, abbruch: lauf.signal,
        zeichnen: (n) => malen(f, p, n),
        warten: () => {
          const w = warten(), ab = performance.now();
          return w && w.then(() => { gewartet += performance.now() - ab; });
        },
        fortschritt: (n, g) => {
          stelle(n / g);
          // höchstens einmal je Sekunde neuer Text (Vorleseprogramme lesen jede Änderung vor)
          const jetzt = performance.now();
          if (jetzt - gemeldet < 1000) return;
          gemeldet = jetzt;
          const rest = restText(n, g, jetzt - beginn - gewartet);
          stand.textContent = `Video wird gerechnet: ${Math.floor((n / g) * 100)} %${rest ? `, ${rest}` : ""}.`;
        },
      });
      if (!datei) stand.textContent = "Abgebrochen. Es wurde nichts gespeichert.";
      else {
        ergebnis = { datei, url: URL.createObjectURL(datei), name: videoName(q.strecke, kurve()?.text ?? null, new Date()) };
        fertig.src = ergebnis.url;
        fertig.hidden = false;
        stand.textContent = `Fertig: ${laengeText(p.dauer)}, ${groesseText(datei.size)}.`;
        const alsDatei = new File([datei], ergebnis.name, { type: "video/mp4" });
        system.hidden = !(typeof navigator.canShare === "function" && navigator.canShare({ files: [alsDatei] }));
        if (!dialog.open) h.melden("Dein Video ist fertig.", "ok");
      }
    } catch (e) {
      console.warn("Video:", e);
      stand.textContent = `Das Video ließ sich nicht erstellen: ${ohnePfade(e instanceof Error ? e.message : String(e))}`;
    } finally {
      film?.ende();
      laeuft = null;
      zeigen();
      if (!ergebnis) { const text = stand.textContent; await vorschau(); stand.textContent = text; }
    }
  }

  $("vVideo").addEventListener("click", () => {
    quelle = h.holen();
    if (!quelle) return h.melden("Wähl zuerst zwei Runden für den Vergleich.", "fehler");
    wegwerfen();
    const q = quelle, pole = h.pole();
    schrift = getComputedStyle(document.documentElement).getPropertyValue("--anzeige").trim() || schrift;
    wahl.kamera = q.kamera;
    const eintrag = (wert: string, text: string) => { const o = document.createElement("option"); o.value = wert; o.textContent = text; return o; };
    stueck.replaceChildren(eintrag(RUNDE, pole ? "Ganze Runde" : "Ganze Runde (Pole-Abo)"), ...q.kurven.map((k, i) => eintrag(String(i), k.text)));
    stueck.value = q.kurven.length ? String(Math.max(0, Math.min(q.kurven.length - 1, q.vorschlag))) : RUNDE;
    $("videoPole").replaceChildren(h.poleKasten("Mit Pole wird die ganze Runde zum Video, dazu in 1080p mit 60 Bildern je Sekunde."));
    stand.textContent = "";
    zeigen();
    if (!dialog.open) dialog.showModal();
    void vorschau();
  });
  for (const b of gruppen) b.addEventListener("click", () => {
    const [art, wert] = (b.dataset.video ?? "").split(":");
    if (!(art in wahl) || laeuft) return;
    (wahl as Record<string, string>)[art] = wert;
    zeigen();
    void vorschau();
  });
  for (const e of [stueck, mitRef]) e.addEventListener("change", () => { zeigen(); void vorschau(); });
  start.addEventListener("click", () => {
    if (h.faehrt()) { stand.textContent = "Du fährst gerade. Mach das Video nach der Fahrt, dann ruckelt dein Spiel nicht."; return; }
    void rechnen();
  });
  abbrechen.addEventListener("click", () => { laeuft?.abort(); stand.textContent = "Wird abgebrochen …"; });
  speichern.addEventListener("click", () => {
    if (!ergebnis) return;
    const a = document.createElement("a");
    a.href = ergebnis.url;
    a.download = ergebnis.name;
    a.rel = "noopener";
    document.body.append(a);
    a.click();
    a.remove();
    stand.textContent = `Gespeichert als „${ergebnis.name}“ (im Download-Ordner).`;
  });
  system.addEventListener("click", async () => {
    if (!ergebnis) return;
    try {
      await navigator.share({ files: [new File([ergebnis.datei], ergebnis.name, { type: "video/mp4" })], title: "GSRA-Runde" });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) stand.textContent = "Teilen ging hier nicht. Speichere das Video als Datei.";
    }
  });
  neu.addEventListener("click", () => { wegwerfen(); stand.textContent = ""; zeigen(); void vorschau(); });
  zu.addEventListener("click", () => dialog.close());
  // Esc würde ein halb fertiges Video wegwerfen
  dialog.addEventListener("cancel", (e) => { if (laeuft) { e.preventDefault(); stand.textContent = "Das Video wird noch gerechnet. Zum Aufhören auf „Abbrechen“ klicken."; } });
  dialog.addEventListener("close", () => { vorschauNr++; laeuft?.abort(); wegwerfen(); });
}
