// Reiter im Dashboard (30.12.): Profil, Karriere, Inserate und Setups, Abo und Team, Sicherheit – statt einer langen Seite.
//  * Jeder Bereich trägt data-reiter; die Skripte dahinter merken nichts davon (sie blenden ihre Karten weiter selbst aus).
//  * Die Adresse merkt sich den Reiter: dashboard.html#abo öffnet das Abo. Auch die Nummer einer Karte geht (…#mfaCard).
//  * Zurück von der Bezahlseite (?abo=…) oder mit einer Team-Einladung (?team=…) steht das Abo vorn.

const inhalt = document.getElementById("userContent"), leiste = document.getElementById("dashReiter");

if (inhalt && leiste) {
  const teile = [...inhalt.querySelectorAll<HTMLElement>("[data-reiter]")], knoepfe = [...leiste.querySelectorAll<HTMLButtonElement>("[data-tab]")];
  const name = (k: HTMLButtonElement) => k.dataset.tab ?? "";

  const ausAdresse = (): string => {
    const ziel = location.hash.slice(1); // Namen ohne Umlaute; ein kaputter Link („#%“) darf die Reiter nicht aufhalten
    if (knoepfe.some((k) => name(k) === ziel)) return ziel;
    const karte = ziel ? document.getElementById(ziel)?.closest<HTMLElement>("[data-reiter]") : null;
    if (karte && inhalt.contains(karte)) return karte.dataset.reiter ?? "";
    return new URLSearchParams(location.search).has("abo") || new URLSearchParams(location.search).has("team") ? "abo" : name(knoepfe[0]);
  };
  const zeigen = (wahl: string): void => {
    for (const k of knoepfe) {
      const an = name(k) === wahl;
      k.classList.toggle("active", an);
      k.setAttribute("aria-selected", String(an));
      k.tabIndex = an ? 0 : -1;
      if (an) k.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    for (const t of teile) t.classList.toggle("dash-zu", t.dataset.reiter !== wahl);
  };
  const waehlen = (k: HTMLButtonElement): void => { zeigen(name(k)); history.replaceState(null, "", `#${name(k)}`); };

  for (const k of knoepfe) k.addEventListener("click", () => waehlen(k));
  leiste.addEventListener("keydown", (e) => {
    const weiter = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0, i = knoepfe.indexOf(document.activeElement as HTMLButtonElement);
    if (!weiter || i < 0) return;
    e.preventDefault();
    const k = knoepfe[(i + weiter + knoepfe.length) % knoepfe.length];
    waehlen(k);
    k.focus();
  });
  window.addEventListener("hashchange", () => zeigen(ausAdresse()));
  zeigen(ausAdresse());
}
