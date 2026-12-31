// Prüft im Browser (Mock-Server) die Lackierungen (SQL 082, src/lackierungen.ts):
//   await lackPruefung("bibliothek") GSRA-Lackierungen: Auswahl, 3D, Vorlage, Startnummer, ins Spiel legen, „Live am Auto“, ohne 3D-Grafik
//   await lackPruefung("galerie")    Liste, Filter, Merken, groß ansehen, Schadcode, Moderation, ohne SQL 082
//   await lackPruefung("spiel")      ins Spiel legen: Paket für die App Byte für Byte, Rückfragen, zurücknehmen; Browser ohne App
//   await lackPruefung("hochladen")  TGA und PNG umrechnen, Fehler verständlich melden, Speichern, bearbeiten, löschen
"use strict";

window.lackPruefung = async function (nur) {
  const warte = (ms) => new Promise((r) => setTimeout(r, ms)), aus = {};
  const bis = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await warte(40); } return false; };
  const ID = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  let rahmen;
  const laden = async (mehr = "", { app = false, breite = 1300, ohne3d = false } = {}) => {
    rahmen?.remove();
    rahmen = document.createElement("iframe");
    rahmen.style.cssText = `position:fixed;left:0;top:0;width:${breite}px;height:860px;z-index:99999;background:#000`;
    document.body.append(rahmen);
    rahmen.src = `liveries.html?${new URLSearchParams({ als: "mitglied", langsam: "0", ohne082: "0", ...Object.fromEntries(new URLSearchParams(mehr)), n: Date.now() })}`;
    // Die App setzt ihre Fähigkeiten, bevor die Seite startet
    await bis(() => rahmen.contentWindow?.location.pathname.endsWith("liveries.html"));
    if (app) rahmen.contentWindow.gsraAppKann = ["setups", "lack"];
    if (ohne3d) { const p = rahmen.contentWindow.HTMLCanvasElement.prototype, alt = p.getContext; p.getContext = function (art, o) { return /webgl/.test(art) ? null : alt.call(this, art, o); }; }
    if (rahmen.contentDocument.readyState !== "complete") await new Promise((r) => (rahmen.onload = r));
    if (app) rahmen.contentWindow.gsraAppKann = ["setups", "lack"];
    const w = rahmen.contentWindow, d = rahmen.contentDocument, $ = (a, wo = d) => wo.querySelector(a), $$ = (a, wo = d) => [...wo.querySelectorAll(a)];
    w.requestAnimationFrame = (f) => w.setTimeout(() => f(performance.now()), 0);
    // Heruntergeladenes abfangen statt speichern
    const geladen = [], alt = w.HTMLAnchorElement.prototype.click;
    w.HTMLAnchorElement.prototype.click = function () { if (this.download) geladen.push({ name: this.download, bytes: fetch(this.href).then((r) => r.arrayBuffer()).then((b) => new Uint8Array(b)) }); else alt.call(this); };
    const s = {
      w, d, $, $$, geladen, karten: () => $$("#lkListe .lk-karte"), dialog: () => $$(".gsra-dialog-overlay:not([hidden]) .gsra-dialog").pop(),
      karte: (text) => s.karten().find((k) => k.textContent.includes(text)),
      druecken: async (text, wo) => { const b = $$("button", wo ?? s.dialog()).find((x) => x.textContent.trim().startsWith(text)); if (!b) throw new Error(`Knopf „${text}“ fehlt`); b.click(); await warte(150); },
      meldung: (text) => bis(() => $$(".gsra-toast, .toast, [class*=toast]").some((t) => t.textContent.includes(text)), 6000),
      waehlen: async (id, wert, art = "change") => { const f = $(id); f.value = wert; f.dispatchEvent(new w.Event(art)); await warte(art === "input" ? 520 : 150); },
      datei: async (wo, ...dateien) => { const t = new w.DataTransfer(); dateien.forEach((x) => t.items.add(new w.File([x], x.name, { type: x.type }))); wo.files = t.files; wo.dispatchEvent(new w.Event("change")); await warte(80); },
    };
    if (!mehr.includes("ohne082=1") && !mehr.includes("gast")) await bis(() => s.karten().length);
    return s;
  };
  /** Paket auseinandernehmen wie die App (lackablage.rs) */
  const paket = (b) => {
    const t = new TextDecoder(), v = new DataView(b.buffer), teile = [];
    let i = 10;
    while (i < b.length) { const l = v.getUint32(i, true); teile.push(b.slice(i + 4, i + 4 + l)); i += 4 + l; }
    return { kennung: t.decode(b.slice(0, 10)), auftrag: JSON.parse(t.decode(teile[0])), bild: teile[1], glanz: teile[2], teile: teile.length, genau: i === b.length };
  };
  /** Farbe eines Punkts (von oben links) aus einem RLE-TGA mit 24 Bit */
  const punkt = (b, x, y) => {
    const kante = b[12] | (b[13] << 8), ziel = (kante - 1 - y) * kante + x;
    let i = 18, n = 0;
    while (n <= ziel) { const k = b[i++], l = (k & 127) + 1; if (n + l > ziel) { const p = k > 127 ? i : i + (ziel - n) * 3; return [b[p + 2], b[p + 1], b[p]]; } i += k > 127 ? 3 : l * 3; n += l; }
    return null;
  };
  const malfeld = (kante, malen) => { const f = Object.assign(document.createElement("canvas"), { width: kante, height: kante }); malen(f.getContext("2d")); return f; };
  const alsDatei = (f, name, typ = "image/png") => new Promise((ok) => f.toBlob((x) => ok(new File([x], name, { type: typ })), typ));
  const vierFarben = (kante) => malfeld(kante, (c) => { [["#e01020", 0, 0], ["#10c030", 1, 0], ["#1040e0", 0, 1], ["#f0f0f0", 1, 1]].forEach(([f, x, y]) => { c.fillStyle = f; c.fillRect(x * kante / 2, y * kante / 2, kante / 2, kante / 2); }); });

  const teile = {
    async bibliothek() {
      localStorage.removeItem("gsra_lack_gsra"); localStorage.removeItem("gsra_lack_nummer"); localStorage.removeItem("gsra_lack_nummer_an");
      let s = await laden("gsra=por992gt3-fracture", { app: true });
      const kachel = (t) => s.$$(".lk-kachel").find((k) => k.textContent === t), feld = () => s.$("#lkGsra .lk-betrachter"), geholt = () => s.w.performance.getEntriesByType("resource").map((e) => new URL(e.name).pathname).filter((p) => /^\/lack\/|three/.test(p));
      const zeiger = (wo, art, x, y, mehr = {}) => wo.dispatchEvent(new s.w.PointerEvent(art, { bubbles: true, pointerType: "mouse", clientX: x, clientY: y, ...mehr }));
      aus["Bibliothek oben: fünf Autos, neun Designs, Saison extra"] = s.$$(".lk-kachel.auto").length === 5 && s.$$(".lk-reihe.rennen .lk-kachel").length === 5 && s.$$(".lk-reihe.saison .lk-kachel").length === 4 && s.$("#lkGsra").compareDocumentPosition(s.$("#lkListe")) === 4;
      aus["Link öffnet Auto und Design"] = s.$(".lk-design").textContent === "Fracture" && s.$(".lk-wagen").textContent.includes("Porsche") && kachel("Fracture").getAttribute("aria-pressed") === "true";
      await warte(400);
      aus["Vor der Berührung laden nur Kacheln und ein Standbild"] = geholt().every((p) => /\/(kachel|bild)\//.test(p)) && geholt().filter((p) => p.includes("/bild/")).length === 1;
      zeiger(s.$(".lk-raum"), "pointerdown", 0, 0);
      aus["3D-Auto erscheint nach der ersten Berührung"] = await bis(() => feld().classList.contains("hat-3d"), 20000) && s.$(".lk-3d").getAttribute("aria-label").includes("Porsche 911");
      aus["Dafür keine Spieldatei geladen"] = !geholt().some((p) => p.includes("/spiel/"));
      // Beides: Stelle auf dem Auto anklicken → Marke auf der Vorlage → dieselbe Stelle in der Vorlage führt wieder zum Klickpunkt
      s.$('[data-ansicht="beides"]').click(); await warte(700);
      const auto = s.$(".lk-3d"), r = auto.getBoundingClientRect(), marken = () => [s.$(".lk-raum .lk-marke"), s.$(".lk-lage .lk-marke")];
      let treffer = 0, versuche = 0, abstand = 0;
      for (const [fx, fy] of [[0.45, 0.5], [0.55, 0.45], [0.6, 0.5], [0.35, 0.52], [0.5, 0.55]]) {
        const x = r.left + r.width * fx, y = r.top + r.height * fy;
        zeiger(auto, "pointermove", x, y); await warte(120);
        const m = marken()[1];
        if (m.hidden) continue;
        versuche++;
        const f = s.$(".lk-flach").getBoundingClientRect();
        zeiger(s.$(".lk-blatt"), "pointermove", f.left + f.width * parseFloat(m.style.left) / 100, f.top + f.height * parseFloat(m.style.top) / 100); await warte(120);
        const [, mx, my] = /translate\(([-\d.]+)px, ([-\d.]+)px/.exec(marken()[0].style.transform).map(Number), d = Math.hypot(mx - (x - r.left), my - (y - r.top));
        abstand = Math.max(abstand, d);
        if (d < 6) treffer++;
        zeiger(s.$(".lk-blatt"), "pointerleave", 0, 0);
      }
      aus["Auto → Vorlage → Auto trifft dieselbe Stelle"] = versuche >= 3 && treffer === versuche ? true : `${treffer}/${versuche}, ${abstand.toFixed(1)} px`;
      const nr = s.$(".lk-nr");
      nr.value = "4a7b"; nr.dispatchEvent(new s.w.Event("input"));
      aus["Startnummer: nur Ziffern, wird gemerkt"] = nr.value === "47" && localStorage.getItem("gsra_lack_nummer") === "47";
      kachel("FIA F4").click(); kachel("Topo").click();
      aus["Wechseln: Name, Standbild und 3D ziehen mit"] = await bis(() => feld().classList.contains("hat-3d") && s.$(".lk-3d").getAttribute("aria-label").includes("FIA F4"), 15000) && s.$(".lk-design").textContent === "Topo" && s.$(".lk-standbild").src.endsWith("/bild/f4-topo.webp");
      s.$('[data-ansicht="3d"]').click();
      // Ins Spiel legen: derselbe Weg wie bei allen, mit der Datei in voller Güte
      const knopf = () => s.$(".lk-taten [data-lack-knopf] button");
      aus["In der App: Ins Spiel legen"] = knopf().textContent.trim() === "Ins Spiel legen";
      knopf().click(); await bis(() => s.geladen.length === 1, 20000);
      const p = paket(await s.geladen[0].bytes), vor = await createImageBitmap(await (await fetch("/lack/1/spiel/f4-topo.webp")).blob(), { colorSpaceConversion: "none" }), c = malfeld(2048, (k) => k.drawImage(vor, 0, 0)).getContext("2d");
      aus["Paket: richtiger Ordner, gültige Kennung, 2048"] = p.auftrag.ordner === "formulair04" && /^[0-9a-f-]{36}$/.test(p.auftrag.id) && p.auftrag.titel === "GSRA Topo" && (p.bild[12] | (p.bild[13] << 8)) === 2048;
      aus["Farben wie im Original"] = [[300, 300], [1200, 700], [600, 1700], [1900, 1900]].every(([x, y]) => punkt(p.bild, x, y).join() === [...c.getImageData(x, y, 1, 1).data].slice(0, 3).join());
      s.w.gsraAppLack({ art: "liegt", neuGeladen: false, gesichert: false, stand: { formulair04: { id: p.auftrag.id, titel: "GSRA Topo" } } });
      aus["Danach lässt sie sich herausnehmen"] = await bis(() => knopf().textContent.trim() === "Aus dem Spiel nehmen");
      aus["Zählt nicht in der Datenbank"] = !s.w.__attrappe.aufrufe.includes("rpc lack_benutzt");
      // Live am Auto: Datei verfolgen
      const hol = async (n) => (await fetch(`/lack/1/schau/f4-${n}.webp`)).blob(), a = await hol("topo"), b = await hol("gift"), dat = (x, t) => new s.w.File([x], "mein-auto.webp", { type: "image/webp", lastModified: t });
      let jetzt = dat(a, 1);
      localStorage.setItem("gsra_lack_auto", "formulair04");
      s.w.showOpenFilePicker = async () => [{ kind: "file", getFile: async () => jetzt }];
      s.$("#lkLive").click(); await warte(150); s.$(".lk-live-leer").click();
      const satz = () => s.$(".lk-live-stand").textContent;
      aus["Live: Datei gewählt, Auto da"] = await bis(() => satz().includes("wird verfolgt") && s.$(".lk-live .hat-3d"), 15000);
      const flach = () => { const k = malfeld(8, (x) => x.drawImage(s.$(".lk-live .lk-flach"), 0, 0, 8, 8)); return [...k.getContext("2d").getImageData(0, 0, 8, 8).data].join(); };
      s.$('.lk-live [data-ansicht="beides"]').click(); await warte(200);
      const bild1 = flach();
      jetzt = dat(b, 2);
      aus["Live: nach dem Speichern neuer Stand"] = await bis(() => flach() !== bild1, 6000);
      jetzt = dat(b.slice(0, 5000), 3); await warte(1500);
      aus["Live: halb geschriebene Datei stört nicht"] = satz().includes("wird verfolgt");
      jetzt = dat(a, 4);
      aus["Live: danach geht es weiter"] = await bis(() => flach() === bild1, 6000);
      await s.druecken("Hochladen");
      aus["Live → Hochladen übernimmt Datei und Auto"] = await bis(() => s.$(".lk-hochladen .lk-datei-bild canvas")) && s.$(".lk-hochladen select").value === "formulair04" && s.$(".lk-hochladen .gsra-dialog-input").value === "mein auto";
      localStorage.removeItem("gsra_lack_auto");
      s = await laden("gsra=ray-knit", { ohne3d: true });
      zeiger(s.$(".lk-raum"), "pointerdown", 0, 0);
      aus["Ohne 3D-Grafik: Standbild bleibt, ein Satz erklärt es"] = await bis(() => s.$(".lk-hinweis-3d").textContent.includes("kein 3D")) && s.$(".lk-standbild").naturalWidth === 1440;
      s.$('[data-ansicht="vorlage"]').click();
      aus["Ohne 3D-Grafik: Vorlage geht"] = await bis(() => s.$(".lk-flach").width === 2048);
      s = await laden("als=gast"); await warte(300);
      aus["Ohne Anmeldung: Bibliothek baut sich ohne Fehler auf"] = s.$$(".lk-kachel").length === 14 && s.$(".lk-taten button").textContent.trim() === "Laden";
      aus["Gast: Bibliothek offen, Community und Painter nicht"] = await bis(() => s.$(".lk-gast")) && !s.$("#loginRequired") && s.$("#lkGsra").checkVisibility() && !["#lkListe", ".co-tabs", "#lkHochladen", "#lkLive"].some((x) => s.$(x).checkVisibility());
      { let geholt = 0; const holen = s.w.fetch.bind(s.w); s.w.fetch = (...a) => { if (/\/spiel\//.test(String(a[0]))) geholt++; return holen(...a); }; s.$(".lk-taten button").click(); await warte(400); aus["Gast: Laden führt zum Konto, nicht zur Datei"] = /kostenlos/.test(s.dialog()?.textContent ?? "") && geholt === 0; }
      s = await laden("als=gast&tab=angebote"); await warte(500);
      aus["Gast: Painter brauchen weiter ein Konto"] = Boolean(s.$("#loginRequired"));
      s = await laden("als=mitglied&gsra=<img src=x onerror=__boese=1>-world");
      aus["Unsinn im Link stört nicht"] = s.w.__boese === undefined && s.$$(".lk-kachel.an").length === 2;
      s = await laden("", { breite: 375 });
      aus["Handy: Bibliothek ragt nicht heraus"] = s.d.documentElement.scrollWidth <= 376 && s.$(".lk-designs").scrollWidth > s.$(".lk-designs").clientWidth;
      localStorage.removeItem("gsra_lack_gsra"); localStorage.removeItem("gsra_lack_nummer");
    },

    async galerie() {
      let s = await laden();
      aus["Lackierungen sind der erste Reiter"] = s.$(".co-tab.active").dataset.tab === "lackierungen" && !s.$('[data-panel="lackierungen"]').hidden && s.$("#lvFilterArea").hidden && s.$('[data-schritte="painter"]').hidden;
      aus["Erst 24, dann der Rest"] = s.karten().length === 24 && !s.$("#lkMehr").hidden;
      s.$("#lkMehr").click(); await warte(200);
      aus["Mehr laden hängt an, nichts doppelt"] = s.karten().length === 31 && new Set(s.karten().map((k) => k.dataset.lack)).size === 31 && s.$("#lkMehr").hidden;
      await s.waehlen("#lkSort", "beliebt");
      aus["Beliebteste zuerst"] = s.karten()[0].textContent.includes("Blauer Blitz");
      await s.waehlen("#lkAuto", "klasse:gt");
      aus["Klasse filtert"] = s.karten().length === 2;
      aus["Schadcode bleibt Text"] = s.w.__boese === undefined && !s.$('#lkListe img[src="x"]') && s.karte("Regen").textContent.includes("<img src=x");
      await s.waehlen("#lkAuto", "formulair04");
      aus["Auto filtert"] = s.karten().length === 1 && s.karten()[0].textContent.includes("Nachtschicht");
      await s.waehlen("#lkAuto", "");
      await s.waehlen("#lkSuche", "gibt es nicht", "input");
      aus["Nichts gefunden: Hinweis mit Zurücksetzen"] = !s.karten().length && s.$("#lkListe").textContent.includes("noch keine Lackierung");
      await s.druecken("Filter zurücksetzen", s.$("#lkListe"));
      aus["Zurücksetzen bringt alles wieder"] = s.karten().length === 24 && s.$("#lkSuche").value === "" && s.$("#lkAuto").value === "" && s.$("#lkSort").value === "neu";
      s.$('#lkArt [data-art="gemerkt"]').click(); await warte(150);
      aus["Gemerkt"] = s.karten().length === 1;
      s.$('#lkArt [data-art="alle"]').click(); await warte(150);
      const herz = s.$(".lk-herz", s.karte("Blauer Blitz"));
      herz.click(); await warte(150);
      aus["Merken zählt sofort"] = herz.classList.contains("an") && herz.textContent.trim() === "97" && s.w.__attrappe.lackAlle.find((l) => l.titel === "Blauer Blitz").ich_gemerkt;
      s.$(".lv-card-bild", s.karte("Blauer Blitz")).click(); await warte(200);
      let g = s.dialog();
      aus["Groß ansehen: Bilder und 3D"] = s.$$(".lv-leiste button", g).length === 3 && g.textContent.includes("1024 × 1024") && !g.textContent.includes("Löschen") && g.textContent.includes("Melden");
      aus["Bild lässt sich vergrößern"] = (s.$(".lk-buehne", g).click(), s.$(".lk-buehne", g).classList.contains("nah"));
      s.$$(".lv-leiste button", g)[2].click();
      aus["Eigenes Auto in 3D"] = await bis(() => s.$(".lk-betrachter.hat-3d", g), 15000) && s.$(".lk-buehne", g).hidden;
      await s.druecken("Melden");
      await bis(() => s.dialog() !== g);
      await s.druecken("Beleidigend", s.dialog());
      aus["Melden"] = await bis(() => s.w.__attrappe.aufrufe.includes("rpc lack_melden"));
      s.$(".gsra-dialog-close", g).click();
      s.$(".lv-card-bild", s.karte("Regen")).click(); await warte(200);
      g = s.dialog();
      aus["Schadcode in der Beschreibung bleibt Text"] = s.w.__boese === undefined && g.textContent.includes("onerror") && !s.$('img[src="x"]', g);
      s.$(".gsra-dialog-close", g).click();
      const ohne = s.karten().find((k) => !/BMW M4|Ferrari 296|Porsche 911|FIA F4|Ray FF|iR-04/.test(k.textContent));
      s.$(".lv-card-bild", ohne).click(); await warte(200);
      aus["Auto ohne 3D-Modell: wie bisher mit Vorlage"] = !s.$(".lk-betrachter", s.dialog()) && s.$$(".lv-leiste button", s.dialog()).pop().textContent.includes("Vorlage");
      s.$(".gsra-dialog-close", s.dialog()).click();
      s = await laden(`lack=${ID(961)}`);
      aus["Geteilter Link öffnet die Lackierung"] = await bis(() => s.dialog()?.textContent.includes("Blauer Blitz"));
      s = await laden(`lack=${ID(1999)}`);
      aus["Link auf Gelöschtes: Hinweis"] = await s.meldung("gibt es nicht mehr");
      s = await laden("suche=GT3");
      aus["Links aus der Suche führen zu den Paintern"] = s.$(".co-tab.active").dataset.tab === "angebote" && !s.$("#lvFilterArea").hidden;
      s = await laden("als=admin");
      s.$(".lv-card-bild", s.karte("Blauer Blitz")).click(); await warte(200);
      await s.druecken("Entfernen (Moderation)"); await warte(150); await s.druecken("Löschen");
      aus["Moderation entfernt"] = await bis(() => !s.w.__attrappe.lackAlle.some((l) => l.titel === "Blauer Blitz"));
      s = await laden("ohne082=1&als=mitglied"); await warte(500);
      aus["Ohne SQL 082: verständlicher Hinweis"] = s.$("#lkListe").textContent.includes("gleich verfügbar");
      s = await laden("", { breite: 375 });
      aus["Handy: nichts ragt heraus"] = s.d.documentElement.scrollWidth <= 376;
      s.$(".lv-card-bild").click(); await warte(200);
      aus["Handy: Fenster passt"] = s.dialog().getBoundingClientRect().width <= 375 && s.dialog().scrollWidth <= s.dialog().clientWidth + 1;
    },

    async spiel() {
      let s = await laden("", { app: true });
      const knopf = (text) => s.$("[data-lack-knopf] button", s.karte(text));
      aus["In der App: Ins Spiel legen"] = knopf("Blauer Blitz").textContent.trim() === "Ins Spiel legen";
      knopf("Blauer Blitz").click();
      aus["Paket wird erzeugt"] = await bis(() => s.geladen.length === 1);
      let p = paket(await s.geladen[0].bytes);
      aus["Name und Aufbau, wie die App sie erwartet"] = s.geladen[0].name === "gsra-lackierung.gsralack" && p.kennung === "GSRALACK1\n" && p.teile === 3 && p.genau;
      aus["Auftrag vollständig"] = p.auftrag.tat === "legen" && p.auftrag.ordner === "ferrari296gt3" && p.auftrag.id === ID(961) && p.auftrag.eigene_nummer === false && p.auftrag.nummer === null;
      aus["TGA: 24 Bit, RLE, 1024"] = p.bild[2] === 10 && p.bild[16] === 24 && (p.bild[12] | (p.bild[13] << 8)) === 1024 && p.glanz.length === 0;
      // Kundennummer fehlt: einmal fragen, dann noch einmal schicken
      s.w.gsraAppLack({ art: "nummer", neuGeladen: false, gesichert: false, stand: {} });
      aus["Fehlt die Nummer, fragt die Seite"] = await bis(() => s.dialog()?.textContent.includes("Deine iRacing-Nummer"));
      s.$("input", s.dialog()).value = "123456"; await s.druecken("Weiter");
      await bis(() => s.geladen.length === 2);
      p = paket(await s.geladen[1].bytes);
      aus["Zweites Paket mit Nummer"] = p.auftrag.nummer === 123456;
      s.w.gsraAppLack({ art: "liegt", nummer: 123456, neuGeladen: true, gesichert: true, stand: { ferrari296gt3: { id: ID(961), titel: "Blauer Blitz", dateien: {}, sicherung: {} } } });
      aus["Meldung sagt, was passiert ist"] = await s.meldung("iRacing lädt dein Auto gerade neu. Deine bisherige Lackierung ist gesichert");
      aus["Karte zeigt „Im Spiel“"] = await bis(() => knopf("Blauer Blitz").textContent.trim() === "Im Spiel") && !knopf("Blauer Blitz").disabled;
      aus["Zählt als benutzt"] = s.w.__attrappe.aufrufe.includes("rpc lack_benutzt");
      knopf("Blauer Blitz").click(); await warte(200);
      await s.druecken("Aus dem Spiel nehmen");
      await bis(() => s.geladen.length === 3);
      p = paket(await s.geladen[2].bytes);
      aus["Zurücknehmen schickt „weg“"] = p.auftrag.tat === "weg" && p.auftrag.ordner === "ferrari296gt3" && p.bild.length === 0;
      s.w.gsraAppLack({ art: "weg", neuGeladen: false, gesichert: false, stand: {} });
      aus["Danach wieder „Ins Spiel legen“"] = await bis(() => s.dialog().textContent.includes("Ins Spiel legen")) && knopf("Blauer Blitz").textContent.trim() === "Ins Spiel legen";
      s.$(".gsra-dialog-close", s.dialog()).click();
      knopf("Nachtschicht").click(); await bis(() => s.geladen.length === 4);
      p = paket(await s.geladen[3].bytes);
      aus["Mit Glanz und Startnummer im Bild"] = p.auftrag.eigene_nummer === true && p.glanz.length > 1000 && p.glanz[2] === 10;
      s.w.gsraAppLack({ art: "fehler", grund: "kein-iracing", stand: {} });
      aus["Kein iRacing: verständlich"] = await s.meldung("noch keinen iRacing-Ordner");
      s.w.gsraAppLack({ art: "stand", stand: { bmwm4gt3: { id: ID(962), titel: "x" } } });
      aus["Stand beim Laden markiert Karten"] = await bis(() => knopf("Regen").textContent.trim() === "Im Spiel");

      localStorage.removeItem("gsra_iracing_nummer");
      s = await laden();
      aus["Im Browser: Laden"] = knopf("Nachtschicht").textContent.trim() === "Laden";
      knopf("Nachtschicht").click();
      await bis(() => s.dialog()?.textContent.includes("Deine iRacing-Nummer"));
      s.$("input", s.dialog()).value = "77x"; await s.druecken("Weiter");
      aus["Falsche Nummer: Hinweis, kein Download"] = await s.meldung("keine iRacing-Nummer") && !s.geladen.length;
      await bis(() => !knopf("Nachtschicht").disabled);
      knopf("Nachtschicht").click(); await bis(() => s.dialog()?.textContent.includes("Deine iRacing-Nummer"));
      s.$("input", s.dialog()).value = "4711"; await s.druecken("Weiter");
      await bis(() => s.geladen.length === 2);
      aus["Fertig benannte Dateien"] = s.geladen.map((x) => x.name).join() === "car_num_4711.tga,car_spec_4711.tga";
      aus["Anleitung nennt den Ordner"] = await bis(() => s.dialog()?.textContent.includes("Dokumente\\iRacing\\paint\\formulair04"));
      localStorage.removeItem("gsra_iracing_nummer");
    },

    async hochladen() {
      localStorage.removeItem("gsra_lack_auto");
      let s = await laden("", { app: true });
      const oeffnen = async () => { s.$("#lkHochladen").click(); await warte(150); return s.dialog(); };
      let f = await oeffnen();
      const eingaben = () => s.$$('input[type="file"]', s.dialog()), los = () => s.$$("button", s.dialog()).find((b) => b.classList.contains("primary"));
      los().click();
      aus["Ohne Datei: Hinweis"] = await s.meldung("Wähle zuerst deine Lackierung");
      await s.datei(eingaben()[0], await alsDatei(vierFarben(1000), "klein.png"));
      aus["Falsche Größe: mit Maßen erklärt"] = await s.meldung("deine Datei: 1000 × 1000");
      await s.datei(eingaben()[0], new File(["PSD"], "auto.psd"));
      aus["Photoshop-Datei: erklärt"] = await s.meldung("Photoshop-Dateien gehen hier nicht");
      await s.datei(eingaben()[0], new File(["kaputt"], "car_1.tga"));
      aus["Kaputtes TGA: erklärt"] = await s.meldung("ließ sich nicht lesen");
      // 32-Bit-TGA, unkomprimiert, oben beginnend, halb durchsichtig – so kommt es aus manchen Programmen
      const kante = 1024, c = vierFarben(kante).getContext("2d").getImageData(0, 0, kante, kante).data, tga = new Uint8Array(18 + kante * kante * 4);
      tga.set([0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4, 0, 4, 32, 0x28]);
      for (let i = 0; i < c.length; i += 4) { tga[18 + i] = c[i + 2]; tga[19 + i] = c[i + 1]; tga[20 + i] = c[i]; tga[21 + i] = 100; }
      await s.datei(eingaben()[0], new File([tga], "Mein_Rennwagen-2027.tga"));
      aus["TGA gelesen, Vorschau da"] = await bis(() => s.$(".lk-datei-bild canvas", f));
      const titel = s.$(".gsra-dialog-input", f);
      aus["Name wird vorgeschlagen"] = titel.value === "Mein Rennwagen 2027";
      los().click();
      aus["Ohne Auto: Hinweis"] = await s.meldung("Für welches Auto ist sie?");
      s.$("select", f).value = "ferrari296gt3"; s.$("select", f).dispatchEvent(new s.w.Event("change"));
      aus["Eigene Lackierung sofort auf dem 3D-Auto"] = await bis(() => s.$(".lk-probe .hat-3d", f), 15000);
      los().click();
      aus["Ohne Bestätigung: Hinweis"] = await s.meldung("bestätige noch");
      const foto = malfeld(900, (k) => { k.fillStyle = "#345"; k.fillRect(0, 0, 900, 900); });
      await s.datei(eingaben()[1], ...(await Promise.all([1, 2, 3, 4].map((n) => alsDatei(foto, `bild${n}.jpg`, "image/jpeg")))));
      aus["Höchstens drei Bilder, erstes ist Titelbild"] = s.$$(".lv-upload figure", f).length === 3 && s.$(".lv-upload figure", f).textContent.includes("Titelbild") && eingaben()[1].closest("label").hidden;
      s.$$(".lv-bild-knoepfe button", f)[2].click();
      await s.datei(eingaben()[2], await alsDatei(malfeld(1024, (k) => { k.fillStyle = "#0f0"; k.fillRect(0, 0, 1024, 1024); }), "car_spec_1.png"));
      s.$('input[name="darf"]', f).checked = true;
      los().click();
      aus["Hochladen klappt"] = await bis(() => !s.d.contains(f), 25000) && s.w.__attrappe.lackAlle[0].bereit;
      const l = s.w.__attrappe.lackAlle[0], d = s.w.__attrappe.lackDateien;
      aus["Richtig gespeichert"] = l.titel === "Mein Rennwagen 2027" && l.auto_name === "Ferrari 296 GT3" && l.klasse === "gt" && l.kante === 1024 && l.bilder.length === 2 && !!l.glanz && d.size === 5;
      aus["Klein genug"] = d.get(l.pfad).size < 2.6e6 && d.get(l.vorschau).size < 256 * 1024 && l.bilder.every((p) => d.get(p).size < 1.5e6);
      aus["Danach unter „Meine“"] = s.$('#lkArt [data-art="meine"]').classList.contains("active") && await bis(() => s.karte("Mein Rennwagen"));
      // Der ganze Weg: TGA rein, WebP im Speicher, TGA raus – Farben und Lage müssen stimmen
      s.$("[data-lack-knopf] button", s.karte("Mein Rennwagen")).click();
      await bis(() => s.geladen.length === 1);
      const p = paket(await s.geladen[0].bytes), farben = [[10, 10], [1000, 10], [10, 1000], [1000, 1000]].map(([x, y]) => punkt(p.bild, x, y).join());
      aus["Farben und Lage unverändert"] = farben.join(" ") === "224,16,32 16,192,48 16,64,224 240,240,240";
      aus["Glanz unverändert"] = punkt(p.glanz, 500, 500).join() === "0,255,0";
      s.w.gsraAppLack({ art: "liegt", stand: {} }); await warte(200);
      // Bearbeiten und löschen
      s.$(".lv-card-bild", s.karte("Mein Rennwagen")).click(); await warte(200);
      await s.druecken("Bearbeiten");
      s.$(".gsra-dialog-input", s.dialog()).value = "Neuer Name"; s.$('input[name="alle"]', s.dialog()).checked = false;
      await s.druecken("Speichern"); await warte(200);
      aus["Bearbeiten"] = l.titel === "Neuer Name" && l.oeffentlich === false && s.karte("Neuer Name").textContent.includes("Nur du");
      s.$(".lv-card-bild", s.karte("Neuer Name")).click(); await warte(200);
      await s.druecken("Löschen"); await warte(150); await s.druecken("Löschen");
      aus["Löschen"] = await bis(() => !s.karte("Neuer Name")) && !s.w.__attrappe.lackAlle.includes(l);
      f = await oeffnen();
      aus["Letztes Auto ist vorausgewählt"] = s.$("select", f).value === "ferrari296gt3";
      await s.datei(eingaben()[0], await alsDatei(malfeld(4096, (k) => { k.fillStyle = "#a02"; k.fillRect(0, 0, 2048, 4096); }), "gross.png"));
      aus["4096 wird verkleinert, Durchsichtiges erklärt"] = await s.meldung("Auf 2048 × 2048 Pixel verkleinert") && await s.meldung("im Spiel schwarz");
      s = await laden("", { breite: 375 });
      f = await oeffnen();
      aus["Handy: Formular passt"] = f.getBoundingClientRect().width <= 375 && f.scrollWidth <= f.clientWidth + 1;
      localStorage.removeItem("gsra_lack_auto");
    },
  };
  for (const [name, tun] of Object.entries(teile)) {
    if (nur && name !== nur) continue;
    try { await tun(); } catch (e) { aus[`${name}: abgebrochen`] = String(e.stack || e).slice(0, 400); }
  }
  rahmen?.remove();
  const schlecht = Object.entries(aus).filter(([, ok]) => ok !== true && !(ok instanceof Object && ok));
  return { punkte: Object.keys(aus).length, fehler: schlecht };
};
