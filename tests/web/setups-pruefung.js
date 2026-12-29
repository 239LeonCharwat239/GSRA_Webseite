// Setup Hub im Browser prüfen (Mock-Server gsra-mock-test): Filter Simulation → Fahrzeug → Strecke → Layout → Wetter,
// Suche in langen Auswahllisten, Hochladen mit Layout und Wetter, Schadcode-Probedaten, Handy-Breite.
// Aufruf auf http://localhost:8765/leer-seite-fuer-tests.html: await setupsPruefung("filter" | "hochladen")
window.setupsPruefung = async function (teil = "filter") {
  const punkte = [], ok = (name, wert) => punkte.push([name, Boolean(wert)]);
  const warte = (ms) => new Promise((r) => setTimeout(r, ms));
  const bis = async (fn, ms = 6000) => { for (let i = 0; i < ms / 50; i++) { try { if (fn()) return true; } catch { /* noch nicht da */ } await warte(50); } return false; };
  document.querySelectorAll("iframe.pruef").forEach((f) => f.remove());
  const f = Object.assign(document.createElement("iframe"), { className: "pruef" });
  f.style.cssText = "position:fixed;inset:0 auto auto 0;width:1200px;height:820px;border:0;background:#000";
  document.body.append(f);
  const laden = async (adresse) => {
    f.src = `/setups.html?als=mitglied&langsam=0&${adresse}&zeit=${Date.now()}`;
    await new Promise((r) => { f.onload = r; });
    f.contentWindow.__boese = 0;
    return bis(() => f.contentDocument.querySelector("#setupList .sh-card, #setupList .sh-empty strong"));
  };
  const D = () => f.contentDocument, W = () => f.contentWindow, $ = (q) => D().querySelector(q), alle = (q) => [...D().querySelectorAll(q)];
  const karten = () => alle("#setupList .sh-card").map((k) => k.querySelector(".sh-track").textContent.trim());
  const waehle = (id, wert) => { const s = $(id); s.value = wert; s.dispatchEvent(new (W().Event)("change", { bubbles: true })); };
  const namen = (id) => alle(`${id} option`).map((o) => o.dataset.name || o.textContent);
  const zahl = (id, wert) => alle(`${id} option`).find((o) => o.value === wert)?.dataset.zahl;

  if (teil === "filter") {
    ok("Seite lädt", await laden("neu=1"));
    ok("alle Setups sichtbar", karten().length === 12);
    ok("21 Simulationen zur Wahl", alle("#shSim option").length === 22);
    ok("Simulationen mit Setups stehen oben, mit Anzahl", $("#shSim optgroup").label === "Mit Setups" && Number(zahl("#shSim", "iRacing")) === 7);
    ok("ohne Simulation: Orte aus allen Simulationen", namen("#shStrecke").includes("Silverstone") && namen("#shStrecke").length > 250);
    ok("Silverstone zählt über Simulationen hinweg", zahl("#shStrecke", "Silverstone") === "3");
    ok("Layout erst nach der Strecke", $("#shLayout").disabled && $("#shLayout").options[0].text === "Erst Strecke wählen");
    waehle("#shStrecke", "Silverstone");
    ok("Silverstone: iRacing, ACC und lizenzfreier Name", karten().length === 3 && karten().some((t) => t.includes("Northampton")));
    waehle("#shSim", "iRacing");
    ok("Strecke bleibt beim Wechsel der Simulation", $("#shStrecke").value === "Silverstone Circuit" && karten().length === 1);
    waehle("#shStrecke", "Autodromo Nazionale di Monza");
    ok("alte Schreibweise zählt mit", karten().length === 3);
    ok("alle Layouts von Monza", namen("#shLayout").includes("Junior") && namen("#shLayout").includes("Oval"));
    waehle("#shLayout", "Grand Prix");
    ok("nur Grand Prix", karten().length === 1 && karten()[0].endsWith("Grand Prix"));
    ok("Filter steht in der Adresse", new URLSearchParams(W().location.search).get("layout") === "Grand Prix");
    $('#shWetter [data-wetter="nass"]').click();
    ok("nichts gefunden: hilfreicher Hinweis", $("#setupList .sh-empty strong").textContent === "Dafür gibt es noch kein Setup");
    $("#shLeerWeg").click();
    ok("Zurücksetzen zeigt wieder alles", karten().length === 12 && $("#shFilterWeg").hidden && !new URLSearchParams(W().location.search).has("sim"));
    $('#shWetter [data-wetter="nass"]').click();
    ok("Nass: genau passende zuerst, ähnliche danach", karten().length === 3 && karten()[2].startsWith("Silverstone"));
    ok("älteres „Nass“-Setup ohne Wetterstufe zählt", karten().some((t) => t.includes("Sarthe")));
    ok("Wetterknopf markiert", $('#shWetter [data-wetter="nass"]').getAttribute("aria-pressed") === "true");
    $("#shFilterWeg").click();
    waehle("#shSim", "iRacing");
    ok("Schnee nur bei Rallye-Spielen", !$('#shWetter [data-wetter="schnee"]'));
    waehle("#shSim", "EA SPORTS WRC");
    ok("Rallye: Schnee wählbar", Boolean($('#shWetter [data-wetter="schnee"]')) && karten().length === 1);
    ok("Rallye ohne Layouts", (waehle("#shStrecke", "Rallye Schweden"), $("#shLayout").disabled && $("#shLayout").options[0].text === "Nur ein Layout"));
    $("#shFilterWeg").click();
    ok("Schadcode wird nie ausgeführt", !W().__boese && !W().__xss && !$("#shStrecke img") && !$("#setupList img[src=x]"));
    // geteilter Link, auch mit Unsinn
    await laden(`sim=iRacing&strecke=${encodeURIComponent("Autodromo Nazionale di Monza")}&layout=GP&wetter=trocken`);
    ok("geteilter Link stellt den Filter ein", $("#shStrecke").value.includes("Monza") && $("#shLayout").value === "Grand Prix" && karten().length === 1);
    await laden(`sim=${encodeURIComponent("<img src=x onerror=window.__boese=1>")}&strecke=${encodeURIComponent("<img src=x onerror=window.__boese=1>")}&wetter=sturm`);
    ok("Unsinn im Link schadet nicht", !W().__boese && $("#shSim").value === "" && !$("#shStrecke img"));
    // lange Liste durchsuchen
    await laden("neu=2");
    waehle("#shSim", "iRacing");
    const s = $("#shStrecke"), taste = (key) => { s.focus(); s.dispatchEvent(new (W().KeyboardEvent)("keydown", { key, bubbles: true, cancelable: true })); };
    if (W().matchMedia("(hover: hover) and (pointer: fine)").matches) {
      taste(" ");
      ok("Liste mit Suchzeile", Boolean($(".gsra-select-suche")));
      for (const t of "nurburg") taste(t);
      const da = () => alle(".gsra-select-option").filter((o) => !o.hidden).map((o) => o.querySelector("span").textContent);
      ok("Tippen filtert, auch ohne Umlaut", da().length === 3 && da().every((t) => t.startsWith("Nürburgring")));
      ok("leere Gruppen verschwinden", alle(".gsra-select-group").filter((g) => !g.hidden).length === 1);
      for (const t of " nord") taste(t);
      ok("zweites Wort grenzt ein", da().length === 1);
      taste("Enter");
      ok("Enter wählt den Treffer", s.value === "Nürburgring Nordschleife" && !$(".gsra-select-list"));
      taste(" ");
      for (const t of "xyz") taste(t);
      ok("kein Treffer wird gesagt", $(".gsra-select-suche").classList.contains("leer"));
      for (let i = 0; i < 3; i++) taste("Backspace");
      ok("Rücktaste zeigt wieder alles", da().length > 140);
      taste("Escape");
      ok("Escape schließt ohne Änderung", !$(".gsra-select-list") && s.value === "Nürburgring Nordschleife");
    }
    f.style.width = "375px";
    await warte(200);
    ok("Handy: nichts ragt heraus", D().documentElement.scrollWidth <= 376);
    ok("Handy: Felder in zwei Spalten", $("#shSim").getBoundingClientRect().top === $("#shAuto").getBoundingClientRect().top);
  }

  if (teil === "hochladen") {
    await laden("neu=3");
    $("#openUploadBtn").click();
    ok("Fenster offen", $("#uploadModal").style.display === "flex");
    ok("Layout wartet auf die Strecke", $("#layoutInput").disabled);
    ok("Wetter steht auf Trocken, mit Erklärung", $("#wetterSelect").value === "trocken" && $("#wetterHinweis").textContent.length > 10);
    const tippen = (id, text) => { const i = $(id); i.focus(); i.value = text; i.dispatchEvent(new (W().Event)("input", { bubbles: true })); };
    tippen("#trackInput", "enzo imola");
    ok("Vorschlag trotz anderer Reihenfolge", alle("#trackDropdown .combo-option").length === 1);
    $("#trackDropdown .combo-option").click();
    ok("Strecke übernommen, Layout verlangt", $("#trackInput").value.includes("Imola") && $("#layoutInput").required && $("#layoutLabel").textContent === "Layout*");
    $("#layoutInput").focus();
    $("#layoutInput").dispatchEvent(new (W().KeyboardEvent)("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    if (!$("#layoutDropdown .active")) $("#layoutInput").dispatchEvent(new (W().KeyboardEvent)("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    $("#layoutInput").dispatchEvent(new (W().KeyboardEvent)("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    ok("Layout mit Pfeiltaste und Enter", $("#layoutInput").value === "Grand Prix");
    tippen("#carInput", "Ferrari 296 GT3");
    waehle("#wetterSelect", "feucht");
    const t = new (W().DataTransfer)();
    t.items.add(new (W().File)(["x"], "imola.sto"));
    $("#setupFile").files = t.files;
    const vorher = W().__attrappe.tabellen.setups.length;
    $("#setupUploadForm").requestSubmit();
    ok("Setup gespeichert", await bis(() => W().__attrappe.tabellen.setups.length === vorher + 1));
    const neu = W().__attrappe.tabellen.setups.find((s) => s.file_name === "imola.sto");
    ok("mit Strecke, Layout und Wetter", neu?.track_name.endsWith("(Imola) - Grand Prix") && neu?.wetter === "feucht");
    ok("Karte zeigt das Wetter", await bis(() => alle(".sh-wetter-marke").some((m) => m.textContent.includes("Feucht"))));
    // Datenbank noch ohne Wetterstufe (SQL 083 fehlt): Hochladen klappt trotzdem
    await laden("neu=4&ohne083=1");
    $("#openUploadBtn").click();
    tippen("#trackInput", "Motorsport Arena Oschersleben");
    $("#layoutInput").value = "Grand Prix";
    tippen("#carInput", "BMW M4 GT3 EVO");
    const t2 = new (W().DataTransfer)();
    t2.items.add(new (W().File)(["x"], "osche.sto"));
    $("#setupFile").files = t2.files;
    $("#setupUploadForm").requestSubmit();
    ok("ohne SQL 083: Setup wird ohne Wetter gespeichert", await bis(() => { const s = W().__attrappe.tabellen.setups.find((x) => x.file_name === "osche.sto"); return s && !("wetter" in s); }));
    W().sessionStorage.removeItem("attrappe-ohne083");
    await laden("neu=5&ohne083=0");
    $("#openUploadBtn").click();
    waehle("#simSelect", "EA SPORTS WRC");
    ok("Rallye: Schnee wählbar, Strecke geleert", alle("#wetterSelect option").some((o) => o.value === "schnee") && !$("#trackInput").value);
    waehle("#simSelect", "Gran Turismo 7");
    ok("Spiele ohne Datei: Werte eintragen", $("#fileField").hidden && !$("#manualField").hidden);
    f.style.width = "375px";
    $("#uploadModal").style.display = "flex";
    await warte(200);
    ok("Handy: Fenster passt", D().documentElement.scrollWidth <= 376 && $(".sh-modal").getBoundingClientRect().right <= 376);
    ok("Schadcode wird nie ausgeführt", !W().__boese && !W().__xss);
  }
  f.remove();
  return { punkte: punkte.length, fehler: punkte.filter(([, w]) => !w) };
};
