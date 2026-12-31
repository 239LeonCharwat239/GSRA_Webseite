// Eigene Ansicht der App, wenn eine GSRA-Seite ohne Internet nicht laden kann (Wunsch 30.12.: „nicht so eine Browser-Anzeige“).
// Meistens braucht es sie nicht: Die Seiten liegen nach dem ersten Besuch auf dem PC (Service Worker der Webseite). Fehlt eine
// doch, steht hier, was los ist und was auch ohne Internet geht. Ist die Verbindung zurück, geht es von selbst weiter.

import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./konto.ts";

const GEHT_OFFLINE = [
  ["live", "Live-Telemetrie", "Werte, Spotter und Ansagen"],
  ["runden", "Deine Runden", "aufzeichnen und ansehen"],
  ["vergleich", "Vergleich", "auf der 3D-Strecke"],
  ["anzeigen", "Anzeigen", "über dem Spiel und in VR"],
] as const;
const NACHSEHEN_MS = 10_000;

/** Antwortet die GSRA? Jede Antwort zählt, auch eine Ablehnung (rein, für Tests: holen und online kommen von außen) */
export async function erreichbar(holen: typeof fetch = fetch, online = navigator.onLine): Promise<boolean> {
  if (!online) return false;
  try {
    await holen(`${SUPABASE_URL}/auth/v1/health`, { headers: { apikey: SUPABASE_ANON_KEY }, cache: "no-store", signal: AbortSignal.timeout(5000) });
    return true;
  } catch {
    return false;
  }
}

const bau = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text = "") => Object.assign(document.createElement(tag), { className: klasse, textContent: text });

export type OfflineAnsicht = { zeigen: (titel: string) => void; weg: () => void; offen: () => boolean };
/** @param o.erneut Seite neu laden  @param o.gehe zu einem Bereich der App, der ohne Internet läuft */
export function offlineAnsicht(platz: HTMLElement, o: { erneut: () => void; gehe: (reiter: string) => void }): OfflineAnsicht {
  const box = bau("div", "offline-ansicht"), kopf = bau("h2"), text = bau("p"), nochmal = bau("button", "knopf", "Noch einmal versuchen"), stand = bau("p", "offline-stand"), kacheln = bau("div", "offline-kacheln");
  const zeichen = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  zeichen.setAttribute("viewBox", "0 0 24 24");
  zeichen.setAttribute("aria-hidden", "true");
  zeichen.append(Object.assign(document.createElementNS("http://www.w3.org/2000/svg", "path")));
  zeichen.firstElementChild?.setAttribute("d", "M3 3l18 18M8.5 15.6a5 5 0 0 1 6-.8M5 12.1a10 10 0 0 1 4.2-2.4M19 12.1a10 10 0 0 0-5.3-2.7M2 8.6a15 15 0 0 1 4.2-2.7M22 8.6A15 15 0 0 0 10.6 5M12 19.5h.01");
  box.hidden = true;
  box.setAttribute("role", "status");
  nochmal.type = "button";
  for (const [reiter, name, was] of GEHT_OFFLINE) {
    const k = bau("button", "offline-kachel");
    k.type = "button";
    k.append(bau("strong", "", name), bau("span", "", was));
    k.addEventListener("click", () => o.gehe(reiter));
    kacheln.append(k);
  }
  box.append(zeichen, kopf, text, nochmal, stand, bau("h3", "", "Das geht auch ohne Internet"), kacheln);
  platz.append(box);

  let uhr = 0, prueft = false;
  const nachsehen = async (vonHand: boolean) => {
    if (prueft || box.hidden) return;
    prueft = true;
    if (vonHand) { nochmal.disabled = true; stand.textContent = "Ich sehe nach …"; }
    const da = await erreichbar();
    prueft = false;
    nochmal.disabled = false;
    if (box.hidden) return;
    if (da || vonHand) o.erneut();
    stand.textContent = da ? "Verbindung ist da, die Seite wird geladen …" : vonHand ? "Noch keine Verbindung. Ich versuche es weiter." : "";
  };
  nochmal.addEventListener("click", () => void nachsehen(true));
  window.addEventListener("online", () => void nachsehen(false));
  return {
    offen: () => !box.hidden,
    zeigen: (titel) => {
      const online = navigator.onLine;
      kopf.textContent = online ? "Die GSRA ist gerade nicht erreichbar" : "Du bist gerade offline";
      text.textContent = `„${titel}“ braucht Internet und war auf diesem PC noch nicht geladen. Sobald die Verbindung wieder da ist, geht es hier von selbst weiter.`;
      if (box.hidden) stand.textContent = "";
      box.hidden = false;
      window.clearInterval(uhr);
      uhr = window.setInterval(() => void nachsehen(false), NACHSEHEN_MS);
    },
    weg: () => {
      box.hidden = true;
      window.clearInterval(uhr);
    },
  };
}
