// Stint-Planer im Browser prüfen (Mock-Server): automatischer Plan, eigene Stints, Zeitleiste, Verfügbarkeit, Rückgängig,
// Weitergeben, Rennen läuft, nur ansehen, Schadcode, Handy-Breite. Die Rechnung selbst prüft tests/ui/stint.test.mjs.
// Aufruf auf …/leer-seite-fuer-tests.html: await stintPruefung("planen" | "rennen" | "handy")
window.stintPruefung = async function (teil = "planen") {
  const punkte = [], ok = (name, wert, sonst = "") => punkte.push([name, Boolean(wert), wert ? "" : String(sonst).slice(0, 160)]);
  const warte = (ms) => new Promise((r) => setTimeout(r, ms)), bis = async (fn, ms = 5000) => { for (let i = 0; i < ms / 40; i++) { try { if (fn()) return true; } catch { /* noch nicht da */ } await warte(40); } return false; };
  document.querySelectorAll("iframe.pruef").forEach((x) => x.remove());
  sessionStorage.setItem("attrappe-abo", "pole");
  sessionStorage.removeItem("attrappe-plaene");
  localStorage.removeItem("gsra_stintplaner_v1");
  const f = Object.assign(document.createElement("iframe"), { className: "pruef" }), breite = teil === "handy" ? 390 : 1320, fehler = [];
  f.style.cssText = `position:fixed;left:0;top:0;width:${breite}px;height:860px;border:0;background:#000`;
  document.body.append(f);
  const D = () => f.contentDocument, W = () => f.contentWindow, $ = (q) => D().querySelector(q), $$ = (q) => [...D().querySelectorAll(q)];
  const BOESE = `<img src=x onerror="window.__boese=1">`, hash = (p) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(p)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const laden = async (p, mehr = "") => {
    f.src = `/stintplaner.html?als=mitglied&langsam=0${mehr}&zeit=${Date.now()}${p ? `#plan=${hash(p)}` : ""}`;
    await new Promise((r) => { f.onload = r; });
    W().addEventListener("error", (e) => fehler.push(e.message)); W().addEventListener("unhandledrejection", (e) => fehler.push(String(e.reason)));
    W().__boese = 0;
    return bis(() => $("#spErgebnis .sp-stints, #spErgebnis .sp-offen-box, #spErgebnis .sp-fehler"));
  };
  const zeilen = () => $$(".sp-stint"), dialog = () => $$(".gsra-dialog-overlay:not([hidden]) .gsra-dialog").pop(), runden = (i) => Number($(`[data-fokus="runden-${i}"]`).value), fahrer = (i) => $(`[data-fokus="fahrer-${i}"]`).selectedOptions[0].textContent;
  const knopf = (text, wo = D()) => [...wo.querySelectorAll("button")].find((b) => b.checkVisibility() && b.textContent.trim().startsWith(text)), druecken = async (text, wo) => { const b = knopf(text, wo ?? D()); if (!b) throw new Error(`Knopf „${text}“ fehlt`); b.click(); await warte(60); };
  const setze = (e, wert) => { e.value = wert; e.dispatchEvent(new (W().Event)("input", { bubbles: true })); e.dispatchEvent(new (W().Event)("change", { bubbles: true })); return warte(170); };
  const eigen = () => $('[data-fokus="art-eigen"]').getAttribute("aria-pressed") === "true", feldDialog = (name) => [...dialog().querySelectorAll("label")].find((l) => l.textContent.startsWith(name))?.querySelector("input, select");
  const in_ = (min) => new Date(Date.now() + min * 60000).toISOString();
  const plan = { modus: "zeit", dauerMin: 360, startUtc: in_(600), rundenzeit: 138, verbrauch: 3.4, tank: 100, reserve: 2, boxgasse: 30, fahrer: [{ name: "Lena" }, { name: `Max ${BOESE}` }, { name: "Ole" }], rennen: { simulation: "iRacing", fahrzeug: BOESE, strecke: "Spa", notizen: `Zeile 1\n${BOESE}` } };

  if (teil === "planen") {
    ok("Plan aus dem Link wird gezeigt", await laden(plan) && zeilen().length === 6, zeilen().length);
    ok("Schadcode bleibt Text", !W().__boese && !$("#spErgebnis img") && $(".sp-rennen").textContent.includes("img src=x"));
    ok("Fahrer reihum, volle Tanks", fahrer(0) === "Lena" && fahrer(2) === "Ole" && runden(0) === 28 && !eigen());
    ok("Zeitleiste: je Fahrer eine Zeile, ein Block je Stint", $$(".sp-spur-zeile").length === 4 && $$(".sp-block").length === 6);
    ok("Echte Uhrzeiten in der eigenen Ortszeit", $(".sp-stint .sp-zeit strong").textContent.includes(new Date(plan.startUtc).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })));
    // Einfach anklicken und ändern: Der Vorschlag wird zum eigenen Plan
    await setze($('[data-fokus="fahrer-1"]'), "2");
    ok("Fahrer direkt in der Liste tauschen", eigen() && fahrer(1) === "Ole" && zeilen().length === 6);
    await setze($('[data-fokus="runden-0"]'), "20");
    ok("Runden festlegen: Rest rechnet mit", runden(0) === 20 && $(".sp-runden.fest") && $('[data-fokus="fahrer-1"]').value === "2" && runden(1) === 28);
    $('[data-fokus="runden-0"]').focus(); $('[data-fokus="eine Runde mehr-0"]').click(); await warte(60);
    ok("Plus und Minus", runden(0) === 21);
    await setze($('[data-fokus="runden-0"]'), "");
    ok("Leeren stellt auf automatisch", runden(0) === 28 && !$(".sp-runden.fest"));
    await setze($('[data-fokus="runden-0"]'), "60");
    ok("Zu wenig Sprit: Hinweis mit Lösung", $(".sp-hinweise .fehler").textContent.includes("nur für 28 Runden"));
    await druecken("Kürzen");
    ok("Lösung angewendet", runden(0) === 28 && !$(".sp-hinweise .fehler"));
    $('[data-fokus="reifen-1"]').click(); await warte(60);
    ok("Neue Reifen beim Stopp", $(".sp-stopp-zeile").textContent.includes("neue Reifen"));
    // Stint anlegen über den Dialog
    const vorher = zeilen().length;
    await druecken("Stint anlegen");
    ok("Dialog zum Anlegen", dialog()?.textContent.includes("Stint anlegen") && D().activeElement.tagName === "SELECT");
    feldDialog("Fahrer").value = "0"; await setze(feldDialog("Länge"), "minuten"); await setze(feldDialog("Anzahl"), "23"); await setze(feldDialog("Wo einfügen"), "0"); feldDialog("Notiz").value = `Aufwärmen ${BOESE}`;
    await druecken("Anlegen", dialog());
    ok("Neuer Stint steht vorn: 23 Minuten sind 10 Runden", zeilen().length === vorher + 1 && runden(0) === 10 && fahrer(0) === "Lena" && !W().__boese && $(".sp-marken").textContent.includes("Aufwärmen"), `${zeilen().length} ${runden(0)}`);
    knopf("Stint anlegen").focus(); await druecken("Stint anlegen"); D().dispatchEvent(new (W().KeyboardEvent)("keydown", { key: "Escape", bubbles: true })); await warte(60);
    ok("Escape schließt, der Fokus kehrt zurück", !dialog() && D().activeElement.dataset.fokus === "neu", D().activeElement.outerHTML);
    // Reihenfolge mit den Pfeiltasten, Teilen, Rückgängig
    $('[data-fokus="griff-0"]').focus(); $('[data-fokus="griff-0"]').dispatchEvent(new (W().KeyboardEvent)("keydown", { key: "ArrowDown", bubbles: true })); await warte(60);
    ok("Pfeiltaste verschiebt den Stint, der Fokus wandert mit", runden(1) === 10 && D().activeElement.dataset.fokus === "griff-1", D().activeElement.dataset.fokus);
    D().dispatchEvent(new (W().KeyboardEvent)("keydown", { key: "z", ctrlKey: true, bubbles: true })); await warte(60);
    ok("Strg+Z nimmt es zurück", runden(0) === 10);
    $('[data-fokus="mehr-0"]').click(); await druecken("Teilen", dialog());
    ok("Stint teilen", runden(0) === 5 && runden(1) === 5);
    $('[data-fokus="mehr-1"]').click(); await druecken("Löschen", dialog());
    ok("Stint löschen", runden(0) === 5 && runden(1) !== 5);
    // Block in der Zeitleiste zu einem anderen Fahrer ziehen
    const block = $$(".sp-block").find((b) => b.textContent === "1"), ziel = $$(".sp-spur")[2].getBoundingClientRect(), r = block.getBoundingClientRect(), P = (t, y, wo = W()) => wo.dispatchEvent(new (W().PointerEvent)(t, { bubbles: true, button: 0, pointerType: "mouse", clientX: r.x + 5, clientY: y }));
    P("pointerdown", r.y + 8, block); P("pointermove", r.y + 30); P("pointermove", ziel.y + 10); P("pointerup", ziel.y + 10); await warte(60);
    ok("Block zu Ole gezogen: Ole fährt", fahrer(0) === "Ole", fahrer(0));
    await druecken("Fahrer gerecht verteilen");
    ok("Gerecht verteilt: alle drei fahren", new Set(zeilen().map((_, i) => fahrer(i))).size === 3);
    // Leer anfangen, anhängen, Rest füllen
    await druecken("Leer anfangen");
    ok("Leerer Plan lädt ein", !zeilen().length && $(".sp-offen-box").textContent.includes("noch leer") && !$(".sp-kacheln"));
    await druecken("Stint anhängen"); await druecken("Stint anhängen");
    ok("Zwei Stints, der Rest ist offen", zeilen().length === 2 && /fehlen noch 3:/.test($(".sp-offen-box").textContent), $(".sp-offen-box")?.textContent);
    await druecken("Rest automatisch füllen");
    ok("Rest gefüllt bis ins Ziel", zeilen().length === 6 && !$(".sp-offen-box"));
    await setze($('#spFormular [name="dauerStd"]'), "3");
    ok("Rennen verkürzt: überzählige Stints werden gemeldet", /hinter dem Ziel/.test($(".sp-offen-box")?.textContent ?? ""));
    await druecken("Alle entfernen");
    ok("… und entfernt", !$(".sp-offen-box") && zeilen().length === 3);
    $('[data-fokus="art-auto"]').click(); await warte(60); $('[data-fokus="art-eigen"]').click(); await warte(60);
    ok("Umschalten behält die eigenen Stints", eigen() && zeilen().length === 3);
    // Speichern und neu laden
    ok("Automatisch gespeichert", await bis(() => /Gespeichert um/.test($("#spStatus").textContent), 4000), $("#spStatus").textContent);
    const adresse = W().location.search;
    f.src = `/stintplaner.html${adresse}&als=mitglied`; await new Promise((x) => { f.onload = x; });
    ok("Nach dem Neuladen ist der eigene Plan da", await bis(() => zeilen().length === 3 && eigen()));
  }

  if (teil === "rennen") {
    // Verfügbarkeit
    await laden({ ...plan, dauerMin: 720 });
    $("#spTab-fahrer").click(); $("#spZeiten").click(); await warte(80);
    const zellen = [...dialog().querySelectorAll("tbody tr")].map((tr) => [...tr.querySelectorAll("button")]);
    ok("Raster: 3 Fahrer, 12 Stunden mit Uhrzeit", zellen.length === 3 && zellen[0].length === 12 && /\d\d:\d\d/.test(dialog().querySelector("thead").textContent));
    const zeig = (b, t) => b.dispatchEvent(new (W().PointerEvent)(t, { bubbles: true, button: 0, pointerType: "mouse" }));
    zeig(zellen[0][0], "pointerdown"); for (let h = 1; h < 6; h++) zellen[0][h].dispatchEvent(new (W().PointerEvent)("pointerenter")); zeig(dialog(), "pointerup"); zellen[0][8].dispatchEvent(new (W().PointerEvent)("pointerenter"));
    ok("Ziehen färbt sechs Stunden, Loslassen beendet es", zellen[0].filter((b) => b.dataset.kann === "n").length === 6);
    zellen[1][3].click(); ok("Tastatur: weiter zum nächsten Zustand, Beschriftung stimmt", zellen[1][3].dataset.kann === "n" && zellen[1][3].getAttribute("aria-label").includes("kann nicht"));
    await druecken("Fertig", dialog());
    ok("Der Planer teilt danach ein", zeilen().slice(0, 5).every((_, i) => fahrer(i) !== "Lena") && zeilen().some((_, i) => fahrer(i) === "Lena") && $$(".sp-zeitfeld.n").length === 7 && !$(".sp-hinweise .fehler"));
    ok("Stand im Reiter", $("#spZeitenStand").textContent === "Bei 2 Fahrern eingetragen");
    // Regeln
    $("#spRegeln").open = true; await setze($('[name="regelAmStueck"]'), "0:30");
    ok("Regel verletzt: verständlicher Hinweis", /am Stück, erlaubt sind 30 min/.test($(".sp-hinweise").textContent) && $(".sp-hinweise .mehr"));
    // Fahrer entfernen zieht die eigenen Stints nach
    await setze($('[name="regelAmStueck"]'), ""); await setze($('[data-fokus="fahrer-0"]'), "2");
    $$(".sp-fahrer-zeile .sp-icon-btn")[0].click(); await warte(170);
    ok("Fahrer entfernt: Ole bleibt Ole", fahrer(0) === "Ole" && $$(".sp-spur-zeile").length === 3);
    // Weitergeben
    let text = ""; Object.defineProperty(W().navigator, "clipboard", { configurable: true, value: { writeText: async (t) => { text = t; } } });
    await druecken("Weitergeben"); await druecken("Als Text kopieren", dialog());
    ok("Text für den Team-Chat", text.includes("1. Ole ·") && text.includes("Boxenstopp") && text.includes("Start:"), text);
    let datei = ""; const alt = W().URL.createObjectURL; W().URL.createObjectURL = (b) => { b.text().then((t) => { datei = t; }); return alt.call(W().URL, b); }; W().HTMLAnchorElement.prototype.click = function () { datei ||= this.download; };
    await druecken("Weitergeben"); await druecken("In den Kalender", dialog()); await druecken("Ole", dialog()); await bis(() => datei.startsWith("BEGIN"));
    ok("Kalenderdatei nur mit den eigenen Stints", (datei.match(/^BEGIN:VEVENT/gm) ?? []).length === zeilen().filter((_, i) => fahrer(i) === "Ole").length && datei.includes("TRIGGER:-PT15M"));
    // Das Rennen läuft: Auto ist in der Box
    await laden({ ...plan, startUtc: in_(-40), art: "eigen", eigene: [{ fahrer: 0 }, { fahrer: 1 }, { fahrer: 2 }, { fahrer: 0 }, { fahrer: 1 }, { fahrer: 2 }] });
    ok("„Jetzt laut Plan“", $(".sp-jetzt").textContent.includes("Jetzt laut Plan: Lena") && $(".sp-stint.aktuell").dataset.i === "0" && $(".sp-jetzt-strich"));
    await druecken("Auto ist in der Box"); const feld = dialog().querySelector("input");
    ok("Runde ist schon geschätzt", feld.value === "17", feld.value);
    await druecken("Eintragen", dialog()); await warte(80);
    ok("Ab jetzt zählt die echte Zeit", zeilen()[0].classList.contains("gefahren") && runden(0) === 17 && $('[data-fokus="fahrer-0"]').disabled && $(".sp-marken").textContent.includes("Gefahren"));
    // Messwerte ohne Start, Live-Stand
    await laden({ ...plan, live: { aktiv: true, rennzeitMin: 23, runde: 10, sprit: 65, stand: in_(-1) } });
    ok("Live-Stand rechnet weiter", /reicht noch für 18 Runden, also bis Runde 28/.test($(".sp-live").textContent), $(".sp-live")?.textContent);
    await laden({ ...plan, tank: 3, reserve: 1 });
    ok("Unmögliche Angaben werden erklärt", $(".sp-fehler").textContent.includes("keine einzige Runde"));
    // Nur ansehen
    const id = "11111111-2222-4333-8444-555555555555";
    sessionStorage.setItem("attrappe-plaene", JSON.stringify([{ id, owner_id: "99999999-2222-4333-8444-555555555555", name: "Fremder Plan", data: plan, version: 3, nur: "ansehen" }]));
    await laden(null, `&plan=${id}`);
    ok("Nur ansehen: nichts änderbar, Reiter gehen", await bis(() => $('[data-fokus="fahrer-0"]')?.disabled) && !knopf("Stint anlegen") && $('[data-fokus="mehr-0"]').disabled && !$("#spTab-auto").disabled && $('[name="tank"]').disabled);
    sessionStorage.setItem("attrappe-abo", "paddock"); f.src = `/stintplaner.html?als=mitglied&zeit=${Date.now()}`; await new Promise((x) => { f.onload = x; });
    ok("Ohne Abo: Erklärung statt Planer", await bis(() => $(".sp-sperre")) && $(".sp-layout").hidden);
    sessionStorage.setItem("attrappe-abo", "pole");
  }

  if (teil === "handy") {
    await laden({ ...plan, dauerMin: 1440, art: "eigen", eigene: [{ fahrer: 1, runden: 60, notiz: "Sehr lange Notiz ohne Umbruch".replaceAll(" ", "") + "x".repeat(60), spotter: 2 }, { fahrer: 0 }] });
    const passt = () => D().documentElement.scrollWidth <= 390;
    ok("Nichts ragt seitlich hinaus", passt(), D().documentElement.scrollWidth);
    for (const t of ["auto", "fahrer", "live"]) { $(`#spTab-${t}`).click(); await warte(30); ok(`Reiter ${t} passt`, passt() && !$(`#spTeil-${t}`).hidden && $("#spTeil-rennen").hidden); }
    $('[data-fokus="mehr-0"]').click(); await warte(60);
    const d = dialog().getBoundingClientRect();
    ok("Dialog passt auf den Bildschirm", d.left >= 0 && d.right <= 390 && d.bottom <= 860, `${d.left} ${d.right} ${d.bottom}`);
    await druecken("Fertig", dialog());
    $("#spTab-fahrer").click(); $("#spZeiten").click(); await warte(60);
    ok("Raster lässt sich seitlich schieben", dialog().getBoundingClientRect().right <= 390 && dialog().querySelector(".sp-zeiten-rahmen").scrollWidth > 390);
    const zelle = dialog().querySelector("tbody button"); zelle.dispatchEvent(new (W().PointerEvent)("pointerdown", { bubbles: true, pointerType: "touch" })); ok("Finger auflegen ändert noch nichts (Schieben)", zelle.dataset.kann === "j");
    zelle.dispatchEvent(new (W().PointerEvent)("click", { bubbles: true, pointerType: "touch", detail: 1 })); ok("Tippen ändert", zelle.dataset.kann === "n");
    const klein = $$("#spErgebnis button, #spFormular button").filter((b) => b.checkVisibility() && !b.closest(".sp-leiste") && b.getBoundingClientRect().height < 28).map((b) => b.textContent.trim() || b.title);
    ok("Knöpfe groß genug zum Tippen", !klein.length, klein.join(", "));
  }
  ok("Keine Programmfehler", !fehler.length, fehler.join(" | "));
  f.remove();
  sessionStorage.removeItem("attrappe-abo"); sessionStorage.removeItem("attrappe-plaene");
  return { teil, ok: punkte.filter((p) => p[1]).length, von: punkte.length, schlecht: punkte.filter((p) => !p[1]).map(([n, , s]) => [n, s]) };
};
