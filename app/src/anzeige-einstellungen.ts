// Dialog „Anzeige“ (Wunsch 07.12.): Farben (farbwelt.ts), Einheiten nach Land oder einzeln, Lackierung und Grafik-Qualität in 3D. Alles bleibt im Gerätespeicher
// dieser App, nichts wird gesendet. Änderungen gelten sofort; „Fertig“ schließt nur.
import { einheiten, einheitenSetzen, einheitenWahl, WAHL_NAME, type Einheiten, type EinheitenWahl } from "./einheiten.ts";
import { lackWahl, lackWahlSetzen } from "./lackierung.ts";
import { farbwahlEinrichten } from "./farbwelt.ts";
import { aktuelleStufe, beiGrafik, erkannteStufe, grafikWahl, grafikWahlPruefen, grafikWahlSetzen } from "./grafik.ts";

const STUFE_NAME = { ultra: "Ultra", hoch: "Hoch", mittel: "Mittel", niedrig: "Niedrig" } as const;

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;

export function anzeigeEinrichten(weitere?: { fuellen?: () => void }): void {
  const dlg = el<HTMLDialogElement>("anzeigeDialog");
  const knopf = el<HTMLButtonElement>("anzeigeKnopf");
  const land = el<HTMLSelectElement>("anzEinheiten");
  if (!dlg || !knopf || !land) return;
  const einzeln: Array<[keyof Einheiten, HTMLSelectElement | null]> = [
    ["tempo", el("anzTempo")], ["temp", el("anzTemp")], ["menge", el("anzMenge")], ["weg", el("anzWeg")],
  ];
  // Auswahl „Land“ – Texte über textContent
  for (const [wert, name] of Object.entries(WAHL_NAME) as Array<[EinheitenWahl, string]>) {
    const o = document.createElement("option");
    o.value = wert;
    o.textContent = name;
    land.append(o);
  }
  const farbenZeigen = farbwahlEinrichten(el("anzModus"), el("anzWelt"), { feld: el("anzEigeneFarben"), beruehrt: el("anzFarbeBeruehrt"), aktion: el("anzFarbeAktion") });
  // Lackierung
  const lEigen = el<HTMLSelectElement>("anzLackEigen"), lFarbe = el<HTMLInputElement>("anzLackFarbe"), lFarbeFeld = el<HTMLElement>("anzLackFarbeFeld");
  const lRef = el<HTMLSelectElement>("anzLackRef"), lNummer = el<HTMLInputElement>("anzLackNummer");
  // Grafik
  const grafik = el<HTMLSelectElement>("anzGrafik"), grafikStand = el<HTMLElement>("anzGrafikStand");
  const grafikZeigen = () => {
    if (grafik) grafik.value = grafikWahl();
    if (!grafikStand) return;
    const e = erkannteStufe(), jetzt = STUFE_NAME[aktuelleStufe()];
    if (grafikWahl() !== "auto") grafikStand.textContent = `Fest eingestellt: ${jetzt}.`;
    else if (!e) grafikStand.textContent = "Wird beim ersten 3D-Bild für dieses Gerät geschätzt.";
    else grafikStand.textContent = `Erkannt: ${e.text} → ${STUFE_NAME[e.stufe]}.${aktuelleStufe() !== e.stufe ? ` Wegen Ruckelns gerade: ${jetzt}.` : ""}`;
  };
  grafik?.addEventListener("change", () => grafikWahlSetzen(grafikWahlPruefen(grafik.value)));
  beiGrafik(grafikZeigen);
  const fuellen = () => {
    farbenZeigen();
    land.value = einheitenWahl();
    const e = einheiten();
    for (const [k, s] of einzeln) if (s) s.value = e[k];
    const l = lackWahl();
    if (lEigen) lEigen.value = l.eigen;
    if (lFarbe) lFarbe.value = l.farbe;
    if (lFarbeFeld) lFarbeFeld.hidden = l.eigen !== "farbe";
    if (lRef) lRef.value = l.referenz;
    if (lNummer) lNummer.checked = l.nummer;
    grafikZeigen();
    weitere?.fuellen?.();
  };
  lEigen?.addEventListener("change", () => { lackWahlSetzen({ eigen: lEigen.value === "farbe" ? "farbe" : "iracing" }); fuellen(); });
  // Farbe: beim Ziehen im Farbfeld sofort sichtbar („input“), geprüft in lackWahlSetzen
  lFarbe?.addEventListener("input", () => lackWahlSetzen({ farbe: lFarbe.value }));
  lRef?.addEventListener("change", () => lackWahlSetzen({ referenz: lRef.value === "lack" ? "lack" : "blau" }));
  lNummer?.addEventListener("change", () => lackWahlSetzen({ nummer: lNummer.checked }));
  land.addEventListener("change", () => {
    einheitenSetzen(land.value as EinheitenWahl);
    fuellen();
  });
  // eine einzelne Einheit ändern = eigene Auswahl
  for (const [k, s] of einzeln) {
    s?.addEventListener("change", () => {
      einheitenSetzen("eigen", { [k]: s.value } as Partial<Einheiten>);
      fuellen();
    });
  }
  knopf.addEventListener("click", () => {
    fuellen();
    dlg.showModal();
  });
}
