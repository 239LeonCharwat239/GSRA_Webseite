// Dialog „Anzeige“ (Wunsch 07.12.): Einheiten nach Land oder einzeln, Lackierung in 3D. Alles bleibt im Gerätespeicher
// dieser App, nichts wird gesendet. Änderungen gelten sofort; „Fertig“ schließt nur.
import { einheiten, einheitenSetzen, einheitenWahl, WAHL_NAME, type Einheiten, type EinheitenWahl } from "./einheiten.ts";
import { lackWahl, lackWahlSetzen } from "./lackierung.ts";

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
  // Lackierung
  const lEigen = el<HTMLSelectElement>("anzLackEigen"), lFarbe = el<HTMLInputElement>("anzLackFarbe"), lFarbeFeld = el<HTMLElement>("anzLackFarbeFeld");
  const lRef = el<HTMLSelectElement>("anzLackRef"), lNummer = el<HTMLInputElement>("anzLackNummer");
  const fuellen = () => {
    land.value = einheitenWahl();
    const e = einheiten();
    for (const [k, s] of einzeln) if (s) s.value = e[k];
    const l = lackWahl();
    if (lEigen) lEigen.value = l.eigen;
    if (lFarbe) lFarbe.value = l.farbe;
    if (lFarbeFeld) lFarbeFeld.hidden = l.eigen !== "farbe";
    if (lRef) lRef.value = l.referenz;
    if (lNummer) lNummer.checked = l.nummer;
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
