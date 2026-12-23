// Seitenleiste einklappen (Fahrplan, 23.12.): Knopf links neben dem Titel oder Strg + B. Eingeklappt bleiben nur die Symbole,
// der Name kommt als Hinweis beim Darüberfahren. Die Wahl liegt nur im Gerätespeicher dieser App.

const SPEICHER = "gsra.leiste";

export function leisteEinrichten(): void {
  const knopf = document.getElementById("leisteKnopf") as HTMLButtonElement | null;
  if (!knopf) return;
  let zu = (() => { try { return localStorage.getItem(SPEICHER) === "zu"; } catch { return false; } })();
  const zeigen = () => {
    document.documentElement.dataset.leiste = zu ? "zu" : "offen";
    knopf.setAttribute("aria-expanded", String(!zu));
    knopf.title = zu ? "Leiste ausklappen (Strg + B)" : "Leiste einklappen (Strg + B)";
    knopf.setAttribute("aria-label", zu ? "Leiste ausklappen" : "Leiste einklappen");
    for (const b of document.querySelectorAll<HTMLButtonElement>(".navi button")) {
      const name = b.querySelector("span")?.textContent ?? "";
      if (zu) { b.title = name; b.setAttribute("aria-label", name); } else { b.removeAttribute("title"); b.removeAttribute("aria-label"); }
    }
  };
  const umschalten = () => {
    zu = !zu;
    try { localStorage.setItem(SPEICHER, zu ? "zu" : "offen"); } catch { /* gilt dann bis zum Neustart */ }
    zeigen();
  };
  knopf.addEventListener("click", umschalten);
  document.addEventListener("keydown", (e) => {
    if (!e.ctrlKey || e.altKey || e.shiftKey || e.key.toLowerCase() !== "b") return;
    e.preventDefault();
    umschalten();
  });
  zeigen();
}
