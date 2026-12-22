// GSRA – Lichtpunkt: Auf anklickbaren Karten folgt ein sanftes Licht der Maus (design.css, Abschnitt 3).
// Gemeinsam genutzt von Webseite und App. Ein einziger Zuhörer für die ganze Seite; geschrieben wird höchstens
// einmal je Bild und nur auf der Karte unter der Maus – kostet auch bei langen Listen nichts.

const KARTEN = ".mk-card, .co-card, .sh-card, .home-event, .kal-event, .marketplace-card-clickable, .dash-own-item, .co-pro-teaser, "
  + ".sh-teaser, .wa-quick-tile, .gsra-attach-tile, #modalSellerBox, .mk-create-boost, .wissen-eintrag, .home-bereich, button.strecke-karte, .zuletzt-runde";

let ziel: HTMLElement | null = null, x = 0, y = 0, geplant = false, gestartet = false;

function zeichnen(): void {
  geplant = false;
  if (!ziel?.isConnected) return;
  const r = ziel.getBoundingClientRect();
  ziel.style.setProperty("--mx", `${Math.round(x - r.left)}px`);
  ziel.style.setProperty("--my", `${Math.round(y - r.top)}px`);
}

/** Einmal je Seite starten. Ohne Maus (Handy) oder bei „Bewegung reduzieren“ passiert nichts. */
export function lichtpunktStarten(auswahl = KARTEN): void {
  if (gestartet) return;
  if (!matchMedia("(hover: hover)").matches || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  gestartet = true;
  document.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || !(e.target instanceof Element)) return;
    ziel = e.target.closest<HTMLElement>(auswahl);
    if (!ziel) return;
    x = e.clientX; y = e.clientY;
    if (!geplant) { geplant = true; requestAnimationFrame(zeichnen); }
  }, { passive: true });
}
