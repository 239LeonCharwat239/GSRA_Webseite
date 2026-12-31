// Prüft im Browser (Mock-Server) die Lackierungs-Werkstatt (src/werkstatt*.ts):
//   await werkstattPruefung("anlegen")   Einstieg, Auto und Muster wählen, Farben, Text, Rückgängig und Wiederholen
//   await werkstattPruefung("aendern")   auf Auto und Vorlage anklicken, ziehen, drehen, spiegeln, Ebenen ordnen, Tasten
//   await werkstattPruefung("speichern") Entwürfe bleiben, umbenennen, löschen, Schadcode, kaputte Entwürfe, je Konto getrennt
//   await werkstattPruefung("bilder")    eigene Bilder: erlaubt, falscher Typ, zu groß, kaputt, Schadcode im Dateinamen
//   await werkstattPruefung("ende")      ins Spiel legen (Byte für Byte), hochladen, Foto, Datei im Browser
//   await werkstattPruefung("gast")      ohne Konto ausprobieren, Anmeldung nimmt den Entwurf mit
//   await werkstattPruefung("handy")     390 px: passt alles, Finger, Leiste einklappen; ohne 3D-Grafik
"use strict";

window.werkstattPruefung = async function (nur) {
  const warte = (ms) => new Promise((r) => setTimeout(r, ms)), aus = {};
  const bis = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await warte(40); } return false; };
  const BOESE = `<img src=x onerror="window.__boese=1">`;
  let rahmen;
  const laden = async (mehr = "", { app = false, breite = 1300, ohne3d = false } = {}) => {
    rahmen?.remove();
    rahmen = document.createElement("iframe");
    rahmen.style.cssText = `position:fixed;left:0;top:0;width:${breite}px;height:844px;z-index:99999;background:#000;border:0`;
    document.body.append(rahmen);
    rahmen.src = `liveries.html?${new URLSearchParams({ als: "mitglied", langsam: "0", ohne082: "0", ...Object.fromEntries(new URLSearchParams(mehr)), n: Date.now() })}`;
    await bis(() => rahmen.contentWindow?.location.pathname.endsWith("liveries.html"));
    const vorab = () => { if (app) rahmen.contentWindow.gsraAppKann = ["setups", "lack"]; };
    vorab();
    if (ohne3d) { const p = rahmen.contentWindow.HTMLCanvasElement.prototype, alt = p.getContext; p.getContext = function (art, o) { return /webgl/.test(art) ? null : alt.call(this, art, o); }; }
    if (rahmen.contentDocument.readyState !== "complete") await new Promise((r) => (rahmen.onload = r));
    vorab();
    const w = rahmen.contentWindow, d = rahmen.contentDocument, $ = (a, wo = d) => wo.querySelector(a), $$ = (a, wo = d) => [...wo.querySelectorAll(a)];
    w.requestAnimationFrame = (f) => w.setTimeout(() => f(performance.now()), 0);
    w.Element.prototype.setPointerCapture = () => {}; // nachgestellte Zeiger kennt der Browser nicht
    const geladen = [], alt = w.HTMLAnchorElement.prototype.click;
    w.HTMLAnchorElement.prototype.click = function () { if (this.download) geladen.push({ name: this.download, bytes: fetch(this.href).then((r) => r.arrayBuffer()).then((b) => new Uint8Array(b)) }); else alt.call(this); };
    const zeiger = (wo, art, x, y, mehr = {}) => wo.dispatchEvent(new w.PointerEvent(art, { bubbles: true, cancelable: true, pointerId: 5, pointerType: "mouse", button: art === "pointermove" ? -1 : 0, buttons: art === "pointerup" ? 0 : 1, clientX: x, clientY: y, ...mehr }));
    const s = {
      w, d, $, $$, geladen, zeiger, dialog: () => $$(".gsra-dialog-overlay:not([hidden]) .gsra-dialog").pop(),
      druecken: async (text, wo) => { const b = $$("button", wo ?? s.dialog()).find((x) => x.textContent.trim().startsWith(text)); if (!b) throw new Error(`Knopf „${text}“ fehlt`); b.click(); await warte(200); },
      titel: (t, wo) => $$("button", wo ?? $(".ws")).find((b) => (b.getAttribute("aria-label") || "").startsWith(t)),
      meldung: (text) => bis(() => $$(".gsra-toast, .toast, [class*=toast]").some((t) => t.textContent.includes(text)), 6000),
      kachel: (t, wo) => $$(".lk-kachel", wo ?? $(".ws")).find((k) => k.textContent.trim() === t),
      reiter: async (t) => { $(`.ws-reiter [data-tafel="${t}"]`).click(); await warte(80); },
      oeffnen: async () => { $(".lk-selbst").click(); return bis(() => $(".ws-start .lk-kachel"), 15000); },
      /** Werkstatt mit diesem Auto und Startpunkt öffnen und warten, bis Auto und Muster stehen */
      anfangen: async (auto = "BMW M4", womit = "Eine Farbe") => {
        if (!$(".ws-start")) await s.oeffnen();
        s.kachel(auto, $(".ws-kacheln.autos")).click(); await warte(80);
        s.kachel(womit).click();
        return bis(() => $(".ws .hat-3d") && $$(".ws-namen span").length, 40000);
      },
      punkt: (x, y) => [...$(".ws .lk-flach").getContext("2d").getImageData(x, y, 1, 1).data].slice(0, 3).join(),
      /** Farbanteil in einem Rechteck der Vorlage */
      anteil: (farbe, x, y, b, h) => { const z = $(".ws .lk-flach").getContext("2d").getImageData(x, y, b, h).data; let n = 0; for (let i = 0; i < z.length; i += 4) if (Math.abs(z[i] - farbe[0]) + Math.abs(z[i + 1] - farbe[1]) + Math.abs(z[i + 2] - farbe[2]) < 24) n++; return n / (b * h); },
      text: async (t) => { await s.reiter("text"); $(".ws-zeile input").value = t; $(".ws-zeile").requestSubmit(); await warte(350); },
      feld: (f, wert, art = "input") => { f.value = wert; f.dispatchEvent(new w.Event(art, { bubbles: true })); },
      taste: (key, mehr = {}, wo = $(".ws")) => wo.dispatchEvent(new w.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...mehr })),
      ebenen: async () => { await s.reiter("ebenen"); return $$(".ws-ebenen .ws-ebene").map((e) => $(".ws-ebenenname", e).textContent); },
      /** Mitte des Rahmens in der Vorlage, in Pixeln von 2048, dazu Breite und Drehung */
      rahmen: () => { const p = $(".lk-blatt .ws-rahmen.an .ws-umriss:not(.zweiter)")?.getAttribute("points")?.split(" ").map((q) => q.split(",").map(Number)); if (!p) return null; const l = $(".ws .lk-lage").getBoundingClientRect(), f = $(".ws .lk-blatt").getBoundingClientRect(), m = 2048 / l.width, c = p.map(([x, y]) => [(x + f.left - l.left) * m, (y + f.top - l.top) * m]); return { x: c.reduce((a, q) => a + q[0], 0) / 4, y: c.reduce((a, q) => a + q[1], 0) / 4, b: Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]), dreh: (Math.atan2(c[1][1] - c[0][1], c[1][0] - c[0][0]) * 180) / Math.PI }; },
      aufBlatt: (x, y) => { const l = $(".ws .lk-lage").getBoundingClientRect(); return [l.left + (x / 2048) * l.width, l.top + (y / 2048) * l.height]; },
      ziehen: async (wo, x, y, dx, dy, mehr) => { zeiger(wo, "pointerdown", x, y, mehr); await warte(30); for (let i = 1; i <= 6; i++) { zeiger(wo, "pointermove", x + (dx * i) / 6, y + (dy * i) / 6, mehr); await warte(30); } zeiger(wo, "pointerup", x + dx, y + dy, mehr); await warte(150); },
      datei: async (blob, name, typ = blob.type) => { const t = new w.DataTransfer(); t.items.add(new w.File([blob], name, { type: typ })); $(".ws").dispatchEvent(new w.DragEvent("drop", { dataTransfer: t, bubbles: true, cancelable: true })); await warte(250); },
    };
    await bis(() => $(".lk-selbst"));
    return s;
  };
  const bankLeeren = () => new Promise((ok) => { rahmen?.remove(); rahmen = null; const r = indexedDB.deleteDatabase("gsra-werkstatt"); r.onsuccess = r.onerror = r.onblocked = () => ok(); });
  const bank = async (tun) => { const d = await new Promise((ok, nein) => { const r = indexedDB.open("gsra-werkstatt"); r.onsuccess = () => ok(r.result); r.onerror = () => nein(r.error); }); try { return await tun((n, art = "readonly") => d.transaction(n, art).objectStore(n)); } finally { d.close(); } };
  const antwort = (r) => new Promise((ok, nein) => { r.onsuccess = () => ok(r.result); r.onerror = () => nein(r.error); });
  const malfeld = (b, h, malen) => { const f = Object.assign(document.createElement("canvas"), { width: b, height: h }); malen(f.getContext("2d")); return f; };
  const alsBlob = (f, typ = "image/png") => new Promise((ok) => f.toBlob(ok, typ));
  const paket = (b) => { const t = new TextDecoder(), v = new DataView(b.buffer), teile = []; let i = 10; while (i < b.length) { const l = v.getUint32(i, true); teile.push(b.slice(i + 4, i + 4 + l)); i += 4 + l; } return { auftrag: JSON.parse(t.decode(teile[0])), bild: teile[1] }; };
  /** Farbe eines Punkts (von oben links) aus einem RLE-TGA mit 24 Bit */
  const tgaPunkt = (b, x, y) => { const kante = b[12] | (b[13] << 8), ziel = (kante - 1 - y) * kante + x; let i = 18, n = 0; while (n <= ziel) { const k = b[i++], l = (k & 127) + 1; if (n + l > ziel) { const p = k > 127 ? i : i + (ziel - n) * 3; return [b[p + 2], b[p + 1], b[p]].join(); } i += k > 127 ? 3 : l * 3; n += l; } return null; };
  const BLAU = "0,85,255", GELB = [255, 204, 0];

  const teile = {
    async anlegen() {
      await bankLeeren();
      const s = await laden(), geholt = () => s.w.performance.getEntriesByType("resource").map((e) => new URL(e.name).pathname).filter((p) => /werkstatt[\w-]*\.ts|three/.test(p));
      aus["Die Werkstatt lädt erst beim Öffnen"] = geholt().length === 0;
      aus["„Selbst gestalten“ öffnet die Auswahl"] = await s.oeffnen() && s.$$(".ws-kacheln.autos .lk-kachel").length === 5 && s.$$(".ws-start .lk-kachel").length === 5 + 9 + 9 && s.$(".ws-meine").hidden;
      aus["Seite dahinter ist gesperrt"] = s.$("header").inert && s.$(".lv-page").inert && s.$(".ws").getAttribute("aria-modal") === "true";
      s.kachel("Ferrari 296", s.$(".ws-kacheln.autos")).click(); await warte(80);
      aus["Auto gewählt: Muster zeigen dieses Auto"] = s.$$(".ws-start .lk-kachel img").filter((i) => i.src.includes("/muster/fer296gt3-")).length === 9 + 1;
      aus["Editor steht, 3D-Auto und Vorlage zusammen"] = await s.anfangen("BMW M4", "Keil") && s.$(".ws .lk-betrachter").dataset.ansicht === "beides" && s.$(".ws .lk-flach").width === 2048 && s.$(".ws .lk-3d").getAttribute("aria-label").includes("BMW M4");
      aus["Teile sind beschriftet"] = ["Linke Seite", "Rechte Seite", "Haube", "Dach", "Heckflügel"].every((t) => s.$$(".ws-namen span").some((n) => n.textContent === t));
      aus["Muster ist gemalt: alle drei Farben"] = await bis(() => s.anteil(GELB, 0, 0, 2048, 2048) > 0.005 && s.anteil([10, 20, 51], 0, 0, 2048, 2048) > 0.05 && s.anteil([0, 85, 255], 0, 0, 2048, 2048) > 0.1, 15000);
      const zurueck = () => s.titel("Rückgängig"), vor = () => s.titel("Wiederholen");
      aus["Am Anfang gibt es nichts rückgängig zu machen"] = zurueck().disabled && vor().disabled;
      const f = s.$(".ws-farben input"), haube = [600, 1312];
      for (const c of ["#ff0000", "#ee1100", "#22aa33"]) { s.feld(f, c); await warte(30); }
      s.feld(f, "#22aa33", "change");
      aus["Farbe ändern färbt sofort um"] = await bis(() => s.punkt(...haube) === "34,170,51");
      aus["Eigene Farbe: keine Palette mehr markiert"] = !s.$(".ws-palette.an");
      zurueck().click();
      aus["Rückgängig: einmal genügt für das ganze Ziehen am Farbfeld"] = await bis(() => s.punkt(...haube) === BLAU) && zurueck().disabled;
      vor().click();
      aus["Wiederholen"] = await bis(() => s.punkt(...haube) === "34,170,51");
      s.$$(".ws-palette")[2].click();
      aus["Fertige Farben: ein Klick"] = await bis(() => s.punkt(...haube) === "21,22,26") && s.$$(".ws-palette")[2].getAttribute("aria-pressed") === "true";
      s.kachel("Karo", s.$(".ws-tafel")).click(); await warte(300);
      s.taste("z", { ctrlKey: true }); s.taste("z", { ctrlKey: true }); s.taste("z", { ctrlKey: true });
      aus["Strg + Z bis zum Anfang"] = await bis(() => s.punkt(...haube) === BLAU) && zurueck().disabled && s.kachel("Keil", s.$(".ws-tafel")).getAttribute("aria-pressed") === "true";
      s.taste("y", { ctrlKey: true }); await warte(100);
      aus["Strg + Y geht vor"] = await bis(() => s.punkt(...haube) === "34,170,51");
      s.taste("z", { ctrlKey: true }); await warte(150);
      s.kachel("Ohne", s.$(".ws-tafel")).click();
      aus["Ohne Muster: überall die Hauptfarbe"] = await bis(() => s.anteil([0, 85, 255], 0, 0, 2048, 2048) > 0.99);
      await s.text("Müller");
      const r = s.rahmen();
      aus["Text sitzt und ist gewählt"] = Boolean(r) && s.$(".ws-tafel .ws-text").value === "Müller" && s.anteil([0, 85, 255], Math.round(r.x - r.b / 2), Math.round(r.y - 20), Math.round(r.b), 40) < 0.9;
      const oben = Math.round(r.y - r.b * 0.4); // Punkte auf dem Ü ragen über den Rahmen
      aus["Umlaut-Punkte sind nicht abgeschnitten"] = (() => { const c = s.$(".ws .lk-flach").getContext("2d"), z = c.getImageData(Math.round(r.x - r.b / 2), oben, Math.round(r.b), Math.round(r.b * 0.8)).data, reihen = []; const b = Math.round(r.b); for (let y = 0; y < z.length / 4 / b; y++) { let n = 0; for (let x = 0; x < b; x++) if (z[(y * b + x) * 4] > 120) n++; reihen.push(n); } const erste = reihen.findIndex((n) => n > 0), luecke = reihen.findIndex((n, i) => i > erste && n === 0); return luecke > erste && reihen.slice(luecke).some((n) => n > 20); })();
      const nr = r.y;
      await s.text("Zwei");
      aus["Zweiter Text liegt nicht auf dem ersten"] = (() => { const q = s.rahmen(); return Math.hypot(q.x - r.x, q.y - nr) > 40; })();
      aus["Zwei Ebenen, die neue liegt vorn"] = (await s.ebenen()).join() === "Zwei,Müller";
    },

    async aendern() {
      await bankLeeren();
      const s = await laden(), aktiv = () => s.$(".ws-ebene.an .ws-ebenenname")?.textContent;
      aus["Werkstatt steht"] = await s.anfangen();
      const auto = s.$(".ws .lk-3d"), blatt = s.$(".ws .lk-flach"), a = auto.getBoundingClientRect(), marke = s.$(".ws .lk-raum .lk-marke"), ring = () => { const k = s.$(".lk-blatt .ws-ring"), l = s.$(".ws .lk-lage").getBoundingClientRect(), f = s.$(".ws .lk-blatt").getBoundingClientRect(); return k.style.display === "none" ? null : [((Number(k.getAttribute("cx")) + f.left - l.left) / l.width) * 2048, ((Number(k.getAttribute("cy")) + f.top - l.top) / l.height) * 2048]; };
      // Auto → Vorlage
      const [kx, ky] = [a.left + a.width * 0.62, a.top + a.height * 0.5];
      s.zeiger(auto, "pointerdown", kx, ky); s.zeiger(auto, "pointerup", kx, ky); await warte(250);
      const stelle = ring();
      aus["Klick aufs Auto zeigt die Stelle auf der Vorlage"] = Boolean(stelle) && !marke.hidden && !s.$(".ws-schnell").hidden;
      const [, mx, my] = /translate\(([-\d.]+)px, ([-\d.]+)px/.exec(marke.style.transform).map(Number);
      aus["Die Marke am Auto sitzt unter dem Klick"] = Math.hypot(mx - (kx - a.left), my - (ky - a.top)) < 4;
      s.$$(".ws-schnell button")[0].click(); await warte(100);
      s.$(".ws-zeile input").value = "Hier"; s.$(".ws-zeile").requestSubmit(); await warte(350);
      let r = s.rahmen();
      aus["Text kommt genau dorthin"] = Math.hypot(r.x - stelle[0], r.y - stelle[1]) < 6;
      // Vorlage → Auto
      s.taste("Escape"); await warte(80);
      aus["Esc hebt nur die Auswahl auf"] = !s.rahmen() && Boolean(s.$(".ws"));
      const [bx, by] = s.aufBlatt(600, 1312);
      s.zeiger(blatt, "pointerdown", bx, by); s.zeiger(blatt, "pointerup", bx, by); await warte(250);
      aus["Klick auf die Vorlage zeigt die Stelle am Auto"] = !marke.hidden && ring() && Math.hypot(ring()[0] - 600, ring()[1] - 1312) < 6;
      s.taste("Escape"); await warte(80);
      // Ziehen auf der Vorlage
      let [x, y] = s.aufBlatt(r.x, r.y);
      const schritte = () => { let n = 0; while (!s.titel("Rückgängig").disabled) { s.taste("z", { ctrlKey: true }); n++; } for (let i = 0; i < n; i++) s.taste("y", { ctrlKey: true }); return n; }, vorher = schritte();
      await s.ziehen(blatt, x, y, -30, -12);
      let q = s.rahmen(), m = 2048 / s.$(".ws .lk-lage").getBoundingClientRect().width;
      aus["Ziehen auf der Vorlage"] = Math.hypot(q.x - (r.x - 30 * m), q.y - (r.y - 12 * m)) < 14 ? true : JSON.stringify([r, q, m]);
      aus["Ein Zug ist ein Schritt für Rückgängig"] = schritte() === vorher + 1;
      // Ziehen am Auto: Text folgt dem Zeiger
      r = s.rahmen() ?? (s.$$(".ws-ebenenname")[0]?.click(), await warte(80), s.rahmen());
      const p = s.$(".lk-raum .ws-rahmen.an .ws-umriss:not(.zweiter)").getAttribute("points").split(" ").map((z) => z.split(",").map(Number)), mitte = [a.left + p.reduce((n, z) => n + z[0], 0) / 4, a.top + p.reduce((n, z) => n + z[1], 0) / 4];
      await s.ziehen(auto, ...mitte, 26, 8);
      const p2 = s.$(".lk-raum .ws-rahmen.an .ws-umriss:not(.zweiter)").getAttribute("points").split(" ").map((z) => z.split(",").map(Number)), weg = [p2.reduce((n, z) => n + z[0], 0) / 4 - (mitte[0] - a.left), p2.reduce((n, z) => n + z[1], 0) / 4 - (mitte[1] - a.top)];
      aus["Ziehen am 3D-Auto: folgt dem Zeiger"] = Math.hypot(weg[0] - 26, weg[1] - 8) < 6 ? true : weg.join();
      // Griffe
      q = s.rahmen();
      const griff = (n) => { const g = s.$(`.lk-blatt .ws-griff.${n}`), k = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(g.getAttribute("transform")).slice(1).map(Number), f = s.$(".ws .lk-blatt").getBoundingClientRect(); return [g, f.left + k[0], f.top + k[1]]; };
      let g = griff("gross"), [cx, cy] = s.aufBlatt(q.x, q.y);
      await s.ziehen(g[0], g[1], g[2], (g[1] - cx) * 0.5, (g[2] - cy) * 0.5);
      aus["Ecke ziehen vergrößert"] = Math.abs(s.rahmen().b / q.b - 1.5) < 0.12 ? true : s.rahmen().b / q.b;
      g = griff("dreh"); q = s.rahmen(); [cx, cy] = s.aufBlatt(q.x, q.y);
      const vek = [g[1] - cx, g[2] - cy];
      await s.ziehen(g[0], g[1], g[2], -vek[1] - vek[0], vek[0] - vek[1]); // eine Vierteldrehung
      aus["Drehgriff dreht um 90°"] = Math.abs(((s.rahmen().dreh - q.dreh + 540) % 360) - 180 - 90) < 2 ? true : s.rahmen().dreh - q.dreh;
      s.taste("z", { ctrlKey: true }); await warte(100);
      if (!s.rahmen()) { await s.reiter("ebenen"); s.$$(".ws-ebenenname")[0].click(); await warte(80); }
      const schalter = () => s.$$(".ws-tafel .gr-schalter input").pop(), zweiter = () => s.$(".lk-blatt .ws-umriss.zweiter").style.display !== "none";
      if (schalter().checked) schalter().click();
      await warte(80);
      const ohne = !zweiter();
      schalter().click(); await warte(80);
      aus["Spiegeln: zweiter Rahmen auf der anderen Seite"] = ohne && zweiter();
      q = s.rahmen(); s.taste("ArrowRight"); s.taste("ArrowRight"); await warte(80);
      aus["Pfeiltasten verschieben"] = Math.abs(Math.hypot(s.rahmen().x - q.x, s.rahmen().y - q.y) - 8) < 1.5;
      s.taste("d", { ctrlKey: true }); await warte(100);
      aus["Strg + D verdoppelt"] = (await s.ebenen()).join() === "Hier,Hier";
      s.$$(".ws-ebenenname")[0].click(); await warte(80);
      s.taste("Delete"); await warte(80);
      aus["Entf löscht"] = (await s.ebenen()).join() === "Hier";
      // Form, Ebenen ordnen, ausblenden, sperren
      await s.reiter("form"); s.$$(".ws-form").find((b) => b.textContent.includes("Stern")).click(); await warte(300);
      const stern = s.rahmen(), sternDa = () => s.punkt(Math.round(stern.x), Math.round(stern.y)) !== BLAU;
      aus["Form eingesetzt"] = (await s.ebenen()).join() === "Stern,Hier" && sternDa();
      s.taste("ArrowDown", {}, s.$(".ws-ebenen .ws-zieh")); await warte(80);
      aus["Reihenfolge mit der Tastatur ändern"] = s.$$(".ws-ebenen .ws-ebenenname").map((e) => e.textContent).join() === "Hier,Stern";
      const zeile = () => s.$$(".ws-ebenen .ws-ebene").find((e) => e.textContent.includes("Stern")), hoehe = zeile().getBoundingClientRect(), zieh = s.$(".ws-zieh", zeile());
      await s.ziehen(zieh, hoehe.left + 10, hoehe.top + 20, 0, -50);
      aus["Reihenfolge durch Ziehen ändern"] = s.$$(".ws-ebenen .ws-ebenenname").map((e) => e.textContent).join() === "Stern,Hier";
      s.titel("Ausblenden", zeile()).click(); await warte(120);
      const weg2 = !sternDa();
      s.titel("Einblenden", zeile()).click(); await warte(120);
      aus["Ausblenden und einblenden"] = weg2 && sternDa();
      s.titel("Sperren", zeile()).click(); await warte(80);
      s.taste("Escape"); await warte(50);
      await s.ziehen(blatt, ...s.aufBlatt(stern.x, stern.y), 25, 0);
      aus["Gesperrtes lässt sich nicht verschieben"] = sternDa() && aktiv() !== "Stern";
      await s.reiter("ebenen"); s.titel("Entsperren", zeile())?.click();
      s.$(".ws-ebenenname", zeile()).click(); await warte(80);
      const regler = (n) => s.$$(".ws-regler").find((l) => l.textContent.startsWith(n)).querySelector("input");
      s.feld(regler("Drehen"), "45"); s.feld(regler("Drehen"), "45", "change"); await warte(80);
      aus["Regler „Drehen“"] = Math.abs(s.rahmen().dreh - 45) < 1;
      s.feld(regler("Deckkraft"), "0.5"); s.feld(regler("Deckkraft"), "0.5", "change"); await warte(120);
      aus["Deckkraft mischt mit dem Untergrund"] = (() => { const [rot, gruen] = s.punkt(Math.round(stern.x), Math.round(stern.y)).split(",").map(Number); return rot > 100 && rot < 155 && gruen > 120 && gruen < 170; })() ? true : s.punkt(Math.round(stern.x), Math.round(stern.y));
      s.$$(".ws-platz").find((b) => b.textContent === "Dach").click(); await warte(150);
      aus["„Wohin?“ setzt aufs Dach"] = Math.abs(s.rahmen().y - 1312) < 60;
    },

    async speichern() {
      await bankLeeren();
      let s = await laden();
      aus["Werkstatt steht"] = await s.anfangen("FIA F4", "Punkte");
      const name = s.$(".ws-name");
      s.feld(name, `Mein ${BOESE}`.slice(0, 60));
      await s.text(BOESE.slice(0, 40));
      aus["Schadcode im Text: nur Text"] = s.$(".ws-auswahl-kopf strong").textContent === BOESE.slice(0, 40) && !s.$('.ws img[src="x"]');
      await s.ebenen();
      aus["Speichert von selbst"] = await bis(() => s.$(".ws-stand").textContent.includes("Gespeichert"));
      s.titel("Zu deinen Entwürfen").click();
      aus["Entwurf steht in der Liste, mit Bild"] = await bis(() => s.$(".ws-meine .ws-entwurf img")?.naturalWidth === 320, 15000) && s.$(".ws-meine").textContent.includes("<img src=x");
      aus["Schadcode im Namen: nur Text"] = !s.$('.ws img[src="x"]') && !s.w.__boese && !window.__boese;
      s = await laden();
      await s.oeffnen(); await bis(() => s.$(".ws-entwurf"));
      s.$(".ws-entwurf .lk-kachel").click(); await bis(() => s.$(".ws .hat-3d"), 40000);
      aus["Nach dem Neuladen ist alles noch da"] = (await s.ebenen()).join() === `${BOESE.slice(0, 40).trim()},Muster: Punkte` && s.$(".ws-auto").textContent.includes("F4");
      s.titel("Zu deinen Entwürfen").click(); await bis(() => s.$(".ws-entwurf"));
      const mehr = async () => { s.$(".ws-entwurf > .ws-icon").click(); await warte(150); };
      await mehr(); s.$(".gsra-dialog-input", s.dialog()).value = "Umbenannt"; await s.druecken("Speichern");
      aus["Umbenennen"] = await bis(() => s.$(".ws-entwurf").textContent === "Umbenannt");
      await mehr(); await s.druecken("Verdoppeln");
      aus["Verdoppeln"] = await bis(() => s.$$(".ws-entwurf").length === 2 && s.$(".ws-meine").textContent.includes("Umbenannt Kopie"));
      await mehr(); await s.druecken("Löschen"); await s.druecken("Löschen");
      aus["Löschen fragt nach und löscht"] = await bis(() => s.$$(".ws-entwurf").length === 1);
      s.titel("Schließen").click(); await warte(300);
      aus["Schließen: zurück auf der Seite"] = !s.$(".ws") && !s.$("header").inert && !s.d.documentElement.classList.contains("ws-offen");
      // Von Hand verdrehter Speicher
      const [echt] = await bank(async (l) => antwort(l("entwuerfe").getAll())), konto = echt.konto, ebene = { art: "text", text: "x", x: 1e12, b: -5, h: "x", dreh: null, farbe: "url(x)" };
      await bank(async (l) => {
        for (const [id, daten, k = konto] of [["kaputt-01", { v: 1, id: "kaputt-01", auto: "panzer", ebenen: [] }], ["kaputt-02", "Text statt Entwurf"], ["voll-0001", { v: 1, id: "voll-0001", name: "Voll", auto: "ray", farben: ["rot"], ebenen: Array(500).fill(ebene), am: 9e12 }], ["fremd-001", { v: 1, id: "fremd-001", name: "Fremd", auto: "ray", farben: [], ebenen: [], am: 9e12 }, "anderes-konto"]]) await antwort(l("entwuerfe", "readwrite").put({ konto: k, id, daten, kachel: "kein Bild" }));
      });
      await s.oeffnen(); await bis(() => s.$$(".ws-entwurf").length === 2);
      aus["Kaputte Entwürfe und fremde Konten tauchen nicht auf"] = s.$$(".ws-entwurf").map((e) => e.textContent).join() === "Voll,Umbenannt";
      s.$(".ws-entwurf .lk-kachel").click(); await bis(() => s.$(".ws .hat-3d"), 40000);
      aus["Überladener Entwurf: höchstens 60 Ebenen, Werte im Rahmen"] = (await s.ebenen()).length === 60;
      await s.text("Zu viel");
      aus["Bei 60 ist Schluss, mit einem Satz dazu"] = await s.meldung("Mehr Ebenen gehen nicht") && (await s.ebenen()).length === 60;
      s = await laden("als=gast");
      await s.oeffnen(); await warte(300);
      aus["Gäste sehen keine Entwürfe des Kontos"] = s.$$(".ws-entwurf").length === 0 && s.$(".ws-meine").hidden;
    },

    async bilder() {
      await bankLeeren();
      const s = await laden();
      aus["Werkstatt steht"] = await s.anfangen("Ray FF1600");
      const bunt = malfeld(3000, 1000, (c) => { c.fillStyle = "#e01020"; c.fillRect(500, 200, 2000, 600); });
      await s.datei(await alsBlob(bunt), `"><img src=x onerror="window.__boese=1">.png`);
      aus["Eigenes Bild wird eingesetzt"] = await bis(async () => s.rahmen() && s.$(".ws-auswahl-kopf strong")?.textContent === "Bild", 10000);
      const r = s.rahmen();
      aus["Eigenes Bild ist gemalt"] = s.punkt(Math.round(r.x), Math.round(r.y)) === "224,16,32";
      aus["Schadcode im Dateinamen landet nirgends"] = !s.$('img[src="x"]') && !s.w.__boese && !s.$(".ws").textContent.includes("onerror");
      const [abgelegt] = await bank(async (l) => antwort(l("bilder").getAll())), masse = await createImageBitmap(abgelegt.bild);
      aus["Durchsichtiger Rand ist weg, Form stimmt"] = Math.abs(masse.width / masse.height - 2000 / 600) < 0.25; // der Rahmen selbst ist bei flachen Bildern höher, damit man ihn greifen kann
      aus["Gespeichert wird nur die neu gezeichnete, kleine Fassung"] = abgelegt.bild.type === "image/webp" && Math.max(masse.width, masse.height) <= 1024 && !JSON.stringify(Object.keys(abgelegt)).includes("name");
      const zahl = async () => (await s.ebenen()).length;
      await s.datei(new Blob([`<svg xmlns="http://www.w3.org/2000/svg" onload="window.__boese=1"><rect width="9" height="9"/></svg>`], { type: "image/png" }), "logo.png");
      aus["SVG mit falschem Namen: abgelehnt"] = await s.meldung("als PNG, JPG oder WebP") && await zahl() === 1;
      await s.datei(new Blob([new Uint8Array(10 * 1024 * 1024 + 1)], { type: "image/png" }), "riesig.png");
      aus["Zu große Datei: abgelehnt"] = await s.meldung("höchstens 10 MB") && await zahl() === 1;
      // Kleine Datei, die 60000 × 60000 Punkte verspricht
      const kopf = new Uint8Array(await (await alsBlob(malfeld(8, 8, () => {}))).arrayBuffer()), v = new DataView(kopf.buffer);
      v.setUint32(16, 60000); v.setUint32(20, 60000);
      await s.datei(new Blob([kopf], { type: "image/png" }), "bombe.png");
      aus["Zu viele Bildpunkte: abgelehnt, ohne auszupacken"] = await s.meldung("zu viele Bildpunkte") && await zahl() === 1;
      const halb = new Uint8Array(await (await alsBlob(bunt)).arrayBuffer()).slice(0, 60);
      await s.datei(new Blob([halb], { type: "image/png" }), "halb.png");
      aus["Kaputtes Bild: abgelehnt"] = await s.meldung("ließ sich nicht lesen") && await zahl() === 1;
      await s.datei(await alsBlob(malfeld(400, 400, (c) => { c.fillStyle = "#10c030"; c.fillRect(0, 0, 400, 400); }), "image/jpeg"), "foto.jpg");
      aus["JPG geht auch"] = await bis(async () => await zahl() === 2);
      await s.reiter("logo"); s.$(".ws-sticker .ws-form").click();
      aus["GSRA-Sticker"] = await bis(async () => await zahl() === 3, 10000);
      await s.reiter("logo"); s.$(".ws-logo").click();
      aus["GSRA-Logo"] = await bis(async () => await zahl() === 4, 10000);
      const umgedreht = s.$$(".ws-ebenenname").pop();
      umgedreht.click(); await warte(80);
      await s.druecken("Umdrehen", s.$(".ws-tafel")); await warte(100);
      aus["Umdrehen behält die Lage"] = Math.hypot(s.rahmen().x - r.x, s.rahmen().y - r.y) < 3;
      await warte(700);
      s.titel("Zu deinen Entwürfen").click(); await bis(() => s.$(".ws-entwurf"), 15000);
      s.$(".ws-entwurf .lk-kachel").click(); await bis(() => s.$(".ws .hat-3d"), 40000);
      aus["Nach dem Wiederöffnen sind die Bilder da"] = await bis(() => s.punkt(Math.round(r.x), Math.round(r.y)).split(",").every((x, i) => Math.abs(x - [224, 16, 32][i]) <= 6)); // gespeichert als WebP: Farben weichen minimal ab
    },

    async ende() {
      await bankLeeren();
      let s = await laden("gsra=f4-topo", { app: true });
      await s.druecken("Anpassen", s.$("#lkGsra"));
      aus["„Anpassen“: GSRA-Design liegt gesperrt darunter"] = await bis(() => s.$(".ws .hat-3d"), 40000) && s.$(".ws-name").value === "Mein Topo" && (await s.ebenen()).join() === "GSRA-Design" && Boolean(s.titel("Entsperren", s.$(".ws-ebenen")));
      await s.reiter("form"); s.$$(".ws-form").find((b) => b.textContent.includes("Rechteck")).click(); await warte(300);
      const r = s.rahmen(), x = Math.round(r.x), y = Math.round(r.y), farbe = s.punkt(x, y), foto = async () => { const n = s.geladen.length; await s.druecken("Bild speichern"); await bis(() => s.geladen.length > n, 15000); return s.geladen[n]; };
      const fertig = async () => { s.$(".ws-fertig").click(); await warte(250); };
      await fertig();
      const d = s.dialog(), m = d.getBoundingClientRect(), oben = s.d.elementFromPoint(m.left + m.width / 2, m.top + 40);
      aus["„Fertig“ zeigt das Auto und drei Wege, über der Werkstatt"] = d.contains(oben) && s.$$(".ws-tat", d).length === 3 && await bis(() => s.$(".ws-fertig-bild", d).naturalWidth === 1200, 10000);
      const f1 = await foto(), b1 = await f1.bytes;
      aus["Bild speichern: JPG mit dem Namen der Lackierung"] = f1.name === "GSRA-Mein-Topo.jpg" && b1[0] === 0xff && b1[1] === 0xd8 && b1.length > 60_000;
      s.geladen.length = 0;
      await s.druecken("Ins Spiel legen"); await bis(() => s.geladen.length === 1, 30000);
      const p = paket(await s.geladen[0].bytes), vor = await createImageBitmap(await (await fetch("/lack/1/spiel/f4-topo.webp")).blob(), { colorSpaceConversion: "none" }), c = malfeld(2048, 2048, (k) => k.drawImage(vor, 0, 0)).getContext("2d");
      aus["Ins Spiel: Ordner, Name, Kennung, volle Größe"] = p.auftrag.ordner === "formulair04" && p.auftrag.titel === "Mein Topo" && /^[0-9a-f-]{36}$/.test(p.auftrag.id) && (p.bild[12] | (p.bild[13] << 8)) === 2048;
      aus["Ins Spiel: das Design in voller Güte, darüber das eigene Rechteck"] = tgaPunkt(p.bild, x, y) === farbe && [[300, 300], [600, 1700], [1900, 1900]].filter(([a, b]) => Math.hypot(a - r.x, b - r.y) > 250).every(([a, b]) => tgaPunkt(p.bild, a, b) === [...c.getImageData(a, b, 1, 1).data].slice(0, 3).join());
      s.w.gsraAppLack({ art: "liegt", neuGeladen: true, gesichert: false, stand: { formulair04: { id: p.auftrag.id, titel: "Mein Topo" } } }); await warte(300);
      aus["Zählt nicht in der Datenbank"] = !s.w.__attrappe.aufrufe.includes("rpc lack_benutzt");
      while (s.dialog()) { (s.$(".gsra-dialog-close", s.dialog()) ?? s.$$("button", s.dialog()).pop()).click(); await warte(200); }
      // Hochladen über das vorhandene Formular
      await fertig(); await s.druecken("Hochladen", s.dialog());
      await bis(() => s.$(".lk-hochladen .lk-datei-bild canvas"), 20000);
      const h = s.$(".lk-hochladen");
      aus["Hochladen: Formular kennt Datei, Auto und Name"] = s.$("select", h).value === "formulair04" && s.$(".gsra-dialog-input", h).value === "Mein Topo";
      s.$('input[name="alle"]', h).checked = false; s.$('input[name="darf"]', h).checked = true;
      await s.druecken("Hochladen", s.$(".gsra-dialog-actions", h));
      aus["Hochladen klappt, auch nur für mich"] = await bis(() => !s.d.contains(h), 40000) && (({ titel, oeffentlich, auto_ordner, bereit }) => titel === "Mein Topo" && oeffentlich === false && auto_ordner === "formulair04" && bereit)(s.w.__attrappe.lackAlle[0]);
      aus["Danach geht es in der Werkstatt weiter, mit 3D-Auto"] = await bis(() => s.$(".ws .hat-3d") && s.$(".ws .lk-raum .lk-3d"), 20000);
      s.titel("Schließen").click(); await warte(1200);
      aus["Die Bibliothek darunter funktioniert weiter"] = !s.$(".ws") && (s.zeiger(s.$("#lkGsra .lk-raum"), "pointerdown", 0, 0), await bis(() => s.$("#lkGsra .hat-3d"), 20000));
      // Browser ohne App
      localStorage.setItem("gsra_iracing_nummer", "123456");
      s = await laden(); await s.anfangen("Porsche 911", "Welle");
      s.$(".ws-fertig").click(); await warte(250); await s.druecken("Laden"); await bis(() => s.geladen.length === 1, 30000);
      const t = await s.geladen[0].bytes;
      aus["Im Browser: fertig benannte TGA-Datei"] = s.geladen[0].name === "car_123456.tga" && t[2] === 10 && (t[12] | (t[13] << 8)) === 2048 && s.dialog().textContent.includes("porsche992rgt3");
      aus["Im Muster stecken alle drei Farben"] = (() => { const da = new Set(); for (let a = 420; a < 1650; a += 41) for (let b = 760; b < 1840; b += 90) da.add(tgaPunkt(t, a, b)); return [BLAU, "10,20,51", GELB.join()].every((f) => da.has(f)); })();
      localStorage.removeItem("gsra_iracing_nummer");
    },

    async gast() {
      await bankLeeren();
      let s = await laden("als=gast");
      aus["Gäste können die Werkstatt öffnen"] = await s.anfangen("Ferrari 296", "Streifen");
      await s.text("Gast 7");
      s.$(".ws-fertig").click(); await warte(250);
      await s.druecken("Laden");
      aus["Laden: freundlicher Hinweis aufs Konto"] = s.dialog().textContent.includes("GSRA-Konto") && s.dialog().textContent.includes("Dein Entwurf bleibt gespeichert") && s.geladen.length === 0;
      await s.druecken("Kostenlos mitmachen");
      aus["Weiter zur Anmeldung, mit Rückweg"] = await bis(() => rahmen.contentWindow.location.pathname.endsWith("login.html") && new URLSearchParams(rahmen.contentWindow.location.search).get("weiter") === "liveries.html?werkstatt=1", 10000);
      s = await laden("werkstatt=1");
      aus["Nach der Anmeldung geht es mit demselben Entwurf weiter"] = await bis(() => s.$(".ws-kopf") && s.$(".ws .hat-3d"), 40000) && (await s.ebenen()).join() === "Gast 7,Muster: Streifen";
      aus["Neuladen öffnet die Werkstatt nicht noch einmal"] = !s.w.location.search.includes("werkstatt");
      s = await laden("als=gast"); await s.oeffnen(); await warte(300);
      aus["Im Gästefach liegt er nicht mehr"] = s.$$(".ws-entwurf").length === 0;
    },

    async handy() {
      await bankLeeren();
      let s = await laden("", { breite: 390 });
      const passt = () => { const zuBreit = s.$$(".ws *").filter((e) => { const r = e.getBoundingClientRect(); return r.width && !e.closest(".ws-kacheln.entwuerfe, svg, .lk-lage") && (r.right > 391 || r.left < -1); }); return zuBreit.length ? zuBreit.slice(0, 3).map((e) => e.className || e.tagName).join() : true; };
      aus["Einstieg passt auf 390 px"] = s.d.documentElement.scrollWidth <= 390 && s.$(".lk-selbst").getBoundingClientRect().width > 300;
      await s.oeffnen();
      aus["Auswahl passt auf 390 px"] = passt();
      aus["Editor steht, zuerst nur das 3D-Auto"] = await s.anfangen("Porsche 911", "Zweifarbig") && s.$(".ws .lk-betrachter").dataset.ansicht === "3d";
      for (const t of ["stil", "text", "form", "logo", "ebenen"]) { await s.reiter(t); aus[`Tafel „${t}“ passt`] = passt(); }
      aus["Reiter sind groß genug für den Finger"] = s.$$(".ws-reiter button").every((b) => { const r = b.getBoundingClientRect(); return r.width >= 44 && r.height >= 44; });
      await s.text("Handy");
      aus["Tafel der Auswahl passt"] = passt();
      const auto = s.$(".ws .lk-3d"), a = auto.getBoundingClientRect(), ort = () => { const p = s.$(".lk-raum .ws-rahmen.an .ws-umriss:not(.zweiter)")?.getAttribute("points")?.split(" ").map((z) => z.split(",").map(Number)); return p && [p.reduce((n, z) => n + z[0], 0) / 4, p.reduce((n, z) => n + z[1], 0) / 4]; };
      const o = ort();
      await s.ziehen(auto, a.left + o[0], a.top + o[1], -14, 0, { pointerType: "touch" });
      aus["Finger verschiebt das Gewählte"] = Math.abs(ort()[0] - o[0] + 14) < 6 ? true : ort()[0] - o[0];
      s.taste("Escape"); await warte(60);
      const vorher = s.$(".ws .lk-3d").getBoundingClientRect().height;
      await s.reiter("stil"); await s.reiter("ebenen"); await s.reiter("ebenen");
      aus["Nochmal tippen klappt die Tafel ein: mehr Platz fürs Auto"] = await bis(() => s.$(".ws").classList.contains("ws-klein") && s.$(".ws .lk-3d").getBoundingClientRect().height > vorher + 100);
      await s.reiter("stil");
      s.$('.ws [data-ansicht="beides"]').click(); await warte(200);
      aus["„Beides“ passt auch am Handy"] = passt() === true && s.$(".ws .lk-lage").getBoundingClientRect().width > 120 ? true : `${passt()} ${s.$(".ws .lk-lage").getBoundingClientRect().width}`;
      s.w.history.back(); await bis(() => !s.$(".ws"), 6000);
      aus["Die Zurück-Taste schließt die Werkstatt, nicht die Seite"] = !s.$(".ws") && s.w.location.pathname.endsWith("liveries.html");
      // Gerät ohne 3D-Grafik
      s = await laden("", { ohne3d: true });
      await s.oeffnen(); s.kachel("BMW M4", s.$(".ws-kacheln.autos")).click(); await warte(80); s.kachel("Keil").click();
      aus["Ohne 3D-Grafik: Vorlage mit Muster"] = await bis(() => s.$(".ws .lk-flach")?.width === 2048 && s.$$(".ws-namen span").length === 7 && s.anteil(GELB, 0, 0, 2048, 2048) > 0.005, 30000);
      await s.text("Ohne 3D");
      aus["Ohne 3D-Grafik: Text einsetzen"] = Boolean(s.rahmen()) && (await s.ebenen()).join() === "Ohne 3D,Muster: Keil";
      s.$(".ws-fertig").click(); await warte(1500);
      aus["Ohne 3D-Grafik: „Fertig“ geht"] = s.$$(".ws-tat", s.dialog()).length === 3;
    },
  };
  for (const [name, tun] of Object.entries(teile)) {
    if (nur && name !== nur) continue;
    try { await tun(); } catch (e) { aus[`${name}: abgebrochen`] = String(e.stack || e).slice(0, 400); }
  }
  if (window.__boese) aus["Schadcode lief"] = false;
  rahmen?.remove();
  return { punkte: Object.keys(aus).length, fehler: Object.entries(aus).filter(([, ok]) => ok !== true) };
};
