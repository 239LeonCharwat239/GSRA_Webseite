// Setup Hub: kommt man aus der App, zeigt die Seite Setups für das eigene Auto, die eigene Strecke zuerst (setups.js filtert)
import { passung, setupAnkerLesen } from "./setup-passend.ts";

declare global {
  interface Window {
    gsraSetupWunsch?: { auto: string; strecke: string; layout?: string; wetter?: string; simulation?: string; passung: (auto: string, strecke: string, wetter?: string) => number } | null;
  }
}

function lesen() {
  const w = setupAnkerLesen(location.hash);
  window.gsraSetupWunsch = w && { ...w, passung: (auto, strecke, wetter) => passung(w, auto, strecke, wetter) };
  document.dispatchEvent(new Event("gsra-setup-wunsch"));
}
window.addEventListener("hashchange", lesen);
lesen();
