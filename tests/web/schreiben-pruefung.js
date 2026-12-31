// Prüft im Browser (Mock-Server) alles rund ums Schreiben, Lesen und Ordnen im Messenger (SQL 085):
//   await schreibenPruefung()             alles
//   await schreibenPruefung("entwuerfe")  nur ein Teil: entwuerfe | notizen | format | bild | spaeter | listen | lesen | mitteilung | merken | loeschen | ordnung | handy | ohne
// Jeder Teil lädt den Messenger neu in einen eigenen Rahmen; die Teile laufen nacheinander (gemeinsamer Tab-Speicher).
"use strict";

window.schreibenPruefung = async function (nur) {
  const warte = (ms) => new Promise((r) => setTimeout(r, ms));
  const aus = {};
  const bis = async (f, ms = 5000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (f()) return true; } catch { /* noch nicht da */ } await warte(40); } return false; };
  const ID = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const DIREKT = ID(102), GRUPPE = ID(103), NOTIZEN = ID(105), SETUPS = ID(922), LENA = ID(2);
  let rahmen;
  /** Datenbank und Gerät auf Anfang */
  const leeren = () => {
    delete window.top.__schreib085;
    Object.keys(localStorage).filter((k) => /^gsra_merker_(entwurf:|ordnung|loeschen)/.test(k) || k === "gsra_merker_ablage-stand" || k === "gsra_chat_aussehen").forEach((k) => localStorage.removeItem(k));
  };
  const laden = async (mehr = "", breite = 1300) => {
    rahmen?.remove();
    rahmen = document.createElement("iframe");
    rahmen.style.cssText = `position:fixed;left:0;top:0;width:${breite}px;height:860px;z-index:99999;background:#000`;
    document.body.append(rahmen);
    rahmen.src = `messenger.html?${new URLSearchParams({ als: "mitglied", langsam: "0", alt: "0", ohne079: "0", ohne085: "0", raum: "0", gruppe: "moderator", ...Object.fromEntries(new URLSearchParams(mehr)), n: Date.now() })}`;
    await new Promise((r) => (rahmen.onload = r));
    const w = rahmen.contentWindow, d = rahmen.contentDocument;
    await bis(() => d.querySelectorAll(".wa-chat-item").length >= 3 && w.gsraLesen && w.gsraMessenger);
    await bis(() => w.__attrappe.aufrufe.includes("rpc messenger_start"));
    await warte(150);
    const s = {
      w, d, eingabe: d.getElementById("messageInput"), wert: (a) => w.eval(a),
      eintrag: (text) => [...d.querySelectorAll(".wa-chat-item")].find((e) => e.textContent.includes(text)),
      chat: async (text) => { s.eintrag(text).click(); await warte(400); },
      kanal: async (name) => { [...d.querySelectorAll("#kanalLeiste .kn-kanal")].find((b) => b.textContent.includes(name)).click(); await warte(300); },
      nachrichten: () => w.__attrappe.tabellen.messages,
      tippen: (text) => { s.eingabe.focus(); s.eingabe.value = text; s.eingabe.dispatchEvent(new w.Event("input", { bubbles: true })); },
      taste: (key, mehr = {}) => { const e = new w.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...mehr }); s.eingabe.dispatchEvent(e); return e.defaultPrevented; },
      senden: async (text) => { s.tippen(text); d.getElementById("chatForm").requestSubmit(); await warte(300); return s.nachrichten().at(-1); },
      blase: (id) => d.querySelector(`#msg-${CSS.escape(String(id))}`),
      sichtbar: (e) => Boolean(e && e.offsetParent),
      gezeigt: (e) => Boolean(e && !e.hidden && w.getComputedStyle(e).display !== "none"),
      menue: async (id, text) => { [...d.querySelectorAll(".wa-msg-dropdown")].forEach((m) => { m.style.display = "none"; }); s.blase(id).querySelector('[title="Mehr Optionen"]').click(); await warte(80); return text === undefined ? [...s.blase(id).querySelectorAll(".wa-msg-dropdown button")] : [...s.blase(id).querySelectorAll(".wa-msg-dropdown button")].find((b) => b.textContent.includes(text)); },
      dialog: () => [...d.querySelectorAll(".gsra-dialog")].pop(),
      druecken: async (text, wo) => { [...(wo ?? s.dialog()).querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(text)).click(); await warte(250); },
      kontext: async (text) => { [...d.querySelectorAll(".msg-context-list button")].find((b) => b.textContent.includes(text)).click(); await warte(200); },
      rechtsklick: async (e) => { const r = e.getBoundingClientRect(); e.dispatchEvent(new w.MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + 10, clientY: r.top + 10 })); await warte(80); },
      live: async (zeile) => { const z = { id: crypto.randomUUID(), chat_id: DIREKT, sender_id: LENA, created_at: new Date().toISOString(), ...zeile }; w.__attrappe.tabellen.messages.push(z); w.__attrappe.melden("messages", "INSERT", z); await warte(350); return z.id; },
      aufrufe: (name) => w.__attrappe.aufrufe.filter((a) => a === name).length,
      boese: () => w.__boese === undefined && ![...d.querySelectorAll("img")].some((i) => i.getAttribute("src") === "x"),
      bild: async (name = "foto.png") => { const c = d.createElement("canvas"); c.width = 80; c.height = 60; c.getContext("2d").fillRect(0, 0, 40, 60); return new w.File([await new Promise((r) => c.toBlob(r, "image/png"))], name, { type: "image/png" }); },
      ablage: () => window.top.__schreib085.ablage,
    };
    return s;
  };

  const teile = {
    async entwuerfe() {
      leeren();
      let s = await laden();
      await s.chat("Lena");
      s.tippen("Hallo *Entwurf* <img src=x onerror=\"window.__boese=1\">");
      await warte(500);
      aus["Entwurf: beim Tippen kein Schreibvorgang"] = s.aufrufe("rpc messenger_ablegen") === 0;
      await s.chat("Rennteam");
      aus["Entwurf: ein Schreibvorgang beim Verlassen"] = s.aufrufe("rpc messenger_ablegen") === 1 && s.ablage().get(`e:${DIREKT}`)?.t.startsWith("Hallo");
      aus["Entwurf: steht in der Chatliste"] = /Entwurf:\s*Hallo Entwurf/.test(s.eintrag("Lena").innerText) && !!s.eintrag("Lena").querySelector(".wa-entwurf i");
      aus["Entwurf: anderer Chat ist leer"] = s.eingabe.value === "";
      s.tippen("Für alle");
      await s.kanal("Setups");
      aus["Entwurf: Kanal ist leer"] = s.eingabe.value === "";
      s.tippen("Nur Setups");
      await s.chat("Lena");
      aus["Entwurf: wieder da"] = s.eingabe.value.startsWith("Hallo *Entwurf*");
      // Antwort dazu, dann neu laden – der Aufruf an die Datenbank kommt dabei nie an
      const fremd = s.nachrichten().find((m) => m.chat_id === DIREKT && m.sender_id === LENA);
      (await s.menue(fremd.id, "Antworten")).click();
      s.tippen("Neu geladen");
      await warte(500);
      s = await laden();
      aus["Entwurf: nach Neuladen in der Liste"] = /Entwurf:\s*Neu geladen/.test(s.eintrag("Lena").innerText);
      await s.chat("Lena");
      aus["Entwurf: nach Neuladen samt Antwort"] = s.eingabe.value === "Neu geladen" && s.sichtbar(s.d.getElementById("replyPreviewBanner")) && s.wert("replyingToId") === fremd.id;
      await s.chat("Rennteam");
      aus["Entwurf: je Kanal nach Neuladen"] = s.eingabe.value === "Für alle";
      await s.kanal("Setups");
      aus["Entwurf: im Kanal nach Neuladen"] = s.eingabe.value === "Nur Setups";
      // Senden räumt überall auf
      await s.chat("Lena");
      s.d.getElementById("chatForm").requestSubmit();
      await warte(400);
      aus["Entwurf: nach dem Senden überall weg"] = !s.ablage().has(`e:${DIREKT}`) && !localStorage.getItem(`gsra_merker_entwurf:${DIREKT}`) && s.nachrichten().at(-1).reply_to === fremd.id;
      await s.chat("Rennteam");
      aus["Entwurf: Liste zeigt wieder die letzte Nachricht"] = !s.eintrag("Lena").querySelector(".wa-entwurf");
      // Bearbeitungstext und Dateien überstehen den Wechsel
      await s.chat("Lena");
      const eigene = await s.senden("Meine Nachricht");
      s.w.gsraMessenger.bearbeiten(eigene);
      s.tippen("Meine geänderte Nachricht");
      await s.chat("Rennteam");
      aus["Bearbeiten: in der Liste als Änderung"] = /Änderung:/.test(s.eintrag("Lena").innerText);
      await s.chat("Lena");
      aus["Bearbeiten: Text und Leiste wieder da"] = s.eingabe.value === "Meine geänderte Nachricht" && s.wert("editingMessageId") === eigene.id;
      s.taste("Escape");
      aus["Bearbeiten: Esc bricht ab"] = s.wert("editingMessageId") === null && s.eingabe.value === "";
      s.wert("addMediaFiles")([await s.bild()]);
      await warte(100);
      await s.chat("Rennteam");
      await warte(200);
      s = await laden();
      await warte(300);
      await s.chat("Lena");
      aus["Dateien: überstehen Neuladen"] = await bis(() => s.d.querySelectorAll("#previewThumbsList > *").length === 1);
      s.d.getElementById("removeImageBtn").click();
      await s.chat("Rennteam");
      // Von einem anderen Gerät
      s.ablage().set(`e:${DIREKT}`, { t: "Vom Handy", z: Date.now() });
      s = await laden();
      aus["Anderes Gerät: Entwurf kommt an"] = /Entwurf:\s*Vom Handy/.test(s.eintrag("Lena").innerText);
      s.ablage().delete(`e:${DIREKT}`);
      s = await laden();
      aus["Anderes Gerät: dort gesendet, hier weg"] = !s.eintrag("Lena").querySelector(".wa-entwurf");
      // Aufruf abgebrochen: Der Entwurf bleibt trotzdem
      const rpc = s.w.supabaseClient.rpc.bind(s.w.supabaseClient);
      s.w.supabaseClient.rpc = (n, a) => (n === "messenger_ablegen" ? new Promise(() => {}) : rpc(n, a));
      await s.chat("Lena");
      s.tippen("Darf nicht verloren gehen");
      await s.chat("Rennteam");
      s = await laden();
      aus["Abgebrochener Abgleich: Entwurf bleibt"] = /Darf nicht verloren gehen/.test(s.eintrag("Lena").innerText);
      // Ohne Netz kommt die alte Antwort aus dem Offline-Speicher: Sie darf keinen Entwurf entfernen
      await s.chat("Lena");
      s.tippen("Schon abgeglichen");
      await s.chat("Rennteam");
      await warte(200);
      const fest = s.w.gsraMerker.lesen("ablage-stand", s.wert("currentUser.id"), 1e6, true);
      window.top.__schreib085.altesStart = { jetzt: fest, planer: true, ablage: [], gemerkt: [], erinnern: [], geplant: [] };
      s = await laden();
      aus["Alte Offline-Antwort: Entwurf bleibt"] = /Schon abgeglichen/.test(s.eintrag("Lena").innerText);
      delete window.top.__schreib085.altesStart;
      aus["Entwurf: Schadcode bleibt Text"] = s.boese();
      // Abmelden leert das Gerät
      const vorAbmelden = Object.keys(localStorage).some((k) => k.startsWith("gsra_merker_entwurf:"));
      s.w.gsraMerker.allesWeg();
      aus["Abmelden: Entwürfe weg"] = vorAbmelden && !Object.keys(localStorage).some((k) => k.startsWith("gsra_merker_entwurf:"));
      leeren();
    },

    async notizen() {
      leeren();
      let s = await laden();
      s.d.getElementById("sidebarMenuBtn")?.click();
      await warte(80);
      const punkt = s.d.querySelector('#sidebarMenu [data-action="notes"]');
      aus["Notizen: im Menü"] = !!punkt && !punkt.hidden;
      punkt.click();
      aus["Notizen: angelegt und geöffnet"] = await bis(() => s.wert("activeChatId") === NOTIZEN);
      await warte(300);
      const kopf = s.d.getElementById("chatHeader").innerText;
      aus["Notizen: Kopfzeile ohne „online“"] = kopf.includes("Notizen") && kopf.includes("Nur für dich") && !/online/i.test(kopf) && !s.d.getElementById("chatSubtitleText").classList.contains("is-online");
      aus["Notizen: kein Blockieren, kein Umbenennen"] = !s.sichtbar(s.d.getElementById("blockUserBtn")) && !s.sichtbar(s.d.getElementById("editChatTitleBtn"));
      const n = await s.senden("Reifendruck 1,8");
      aus["Notizen: Senden geht"] = n.chat_id === NOTIZEN && /Reifendruck/.test(s.blase(n.id).innerText);
      aus["Notizen: keine Lesehaken"] = !s.blase(n.id).querySelector(".read-ticks, .fa-check-double");
      await s.chat("Rennteam");
      const e = s.eintrag("Notizen");
      aus["Notizen: in der Liste mit eigenem Symbol, nicht ungelesen"] = !!e?.querySelector(".icon-notizen") && !e.classList.contains("unread") && !e.querySelector(".wa-unread-dot, .wa-online-dot");
      // Weiterleiten dorthin
      const m = s.nachrichten().find((x) => x.chat_id === GRUPPE && !x.channel_id && x.text?.includes("19 Uhr"));
      (await s.menue(m.id, "Weiterleiten")).click();
      await warte(150);
      const erste = s.dialog().querySelector(".gsra-people-list > *");
      aus["Weiterleiten: Notizen stehen oben"] = erste?.textContent.includes("Notizen");
      erste.click();
      await s.druecken("Senden");
      await warte(300);
      aus["Weiterleiten: kommt in den Notizen an"] = s.nachrichten().at(-1).chat_id === NOTIZEN && s.nachrichten().at(-1).text.includes("19 Uhr");
      // Ohne vorhandenen Chat legt ihn das Weiterleiten an
      leeren();
      s = await laden();
      await s.chat("Rennteam");
      (await s.menue(m.id, "Weiterleiten")).click();
      await warte(150);
      s.dialog().querySelector(".gsra-people-list > *").click();
      await s.druecken("Senden");
      await warte(500);
      aus["Weiterleiten: legt die Notizen an"] = !!window.top.__schreib085.notizen && s.nachrichten().at(-1).chat_id === NOTIZEN;
      await s.w.gsraOrdnung.notizenOeffnen();
      await warte(400);
      s.d.getElementById("chatHeaderInfo").click();
      await warte(200);
      const info = s.d.getElementById("chatInfoPanel")?.textContent ?? "";
      aus["Notizen: Info ohne Stummschalten und Blockieren"] = info.includes("Notizen") && !/stumm|blockier/i.test(info);
      leeren();
    },

    async format() {
      leeren();
      const s = await laden(), f = s.eingabe;
      await s.chat("Lena");
      s.tippen("alles gut");
      f.setSelectionRange(0, 5);
      s.taste("b", { ctrlKey: true });
      aus["Fett mit Strg+B"] = f.value === "*alles* gut";
      s.taste("b", { ctrlKey: true });
      aus["Fett nimmt sich wieder zurück"] = f.value === "alles gut";
      f.setSelectionRange(0, 9);
      s.d.dispatchEvent(new s.w.Event("selectionchange"));
      const leiste = s.d.querySelector(".sf-leiste");
      aus["Leiste nur bei markiertem Text"] = s.sichtbar(leiste) && leiste.querySelectorAll("button").length === 7;
      leiste.querySelector('[title^="Verdeckt"]').click();
      aus["Verdeckt über die Leiste"] = f.value === "||alles gut||";
      f.setSelectionRange(3, 3);
      s.d.dispatchEvent(new s.w.Event("selectionchange"));
      aus["Leiste verschwindet ohne Markierung"] = !s.sichtbar(leiste);
      s.tippen("eins\nzwei");
      f.setSelectionRange(0, 9);
      leiste.querySelector('[title="Liste"]').click();
      aus["Liste über die Leiste"] = f.value === "- eins\n- zwei";
      f.setSelectionRange(f.value.length, f.value.length);
      s.taste("Enter", { shiftKey: true });
      aus["Liste geht weiter"] = f.value === "- eins\n- zwei\n- ";
      s.taste("Enter", { shiftKey: true });
      aus["Leerer Punkt beendet die Liste"] = f.value === "- eins\n- zwei\n";
      const m = await s.senden("> Zitat <b>x</b>\nText\n- eins\n- *zwei*\n3. drei\n4. vier\n```\n- kein Punkt\n```"), b = s.blase(m.id);
      aus["Zitat und Listen werden angezeigt"] = b.querySelector(".chat-zitat")?.textContent === "Zitat <b>x</b>" && b.querySelectorAll("ul.chat-liste li").length === 2 && b.querySelector("ol.chat-liste")?.start === 3 && !!b.querySelector("ul strong, ul b") && b.querySelectorAll("li").length === 4;
      const z = await s.senden("2 > 1 und 3 - 2\n-5 Grad");
      aus["Rechnungen bleiben Text"] = !s.blase(z.id).querySelector(".chat-zitat, .chat-liste");
      // Pfeil nach oben
      s.taste("ArrowUp");
      aus["Pfeil nach oben bearbeitet die letzte"] = s.wert("editingMessageId") === z.id && f.value.startsWith("2 > 1");
      s.tippen("2 > 1, geändert");
      s.d.getElementById("chatForm").requestSubmit();
      await warte(300);
      aus["Geändert mit Vermerk"] = s.nachrichten().find((x) => x.id === z.id).is_edited === true && /bearbeitet/i.test(s.blase(z.id).innerText);
      // Emoji-Vorschläge
      s.tippen("Super :ziel");
      f.setSelectionRange(11, 11);
      f.dispatchEvent(new s.w.Event("input", { bubbles: true }));
      const liste = () => s.d.querySelector(".erw-liste");
      aus["Emoji-Vorschlag erscheint"] = await bis(() => s.sichtbar(liste()) && liste().textContent.includes("🏁"));
      s.taste("Enter");
      aus["Emoji wird eingesetzt"] = f.value === "Super 🏁 ";
      s.tippen("Start um 19:30");
      f.setSelectionRange(14, 14);
      f.dispatchEvent(new s.w.Event("input", { bubbles: true }));
      await warte(200);
      aus["Uhrzeit löst nichts aus"] = !s.sichtbar(liste());
      // Bild einfügen
      s.tippen("");
      const daten = new s.w.DataTransfer();
      daten.items.add(await s.bild("image.png"));
      f.dispatchEvent(new s.w.ClipboardEvent("paste", { clipboardData: daten, bubbles: true, cancelable: true }));
      aus["Bild aus der Zwischenablage"] = await bis(() => s.d.querySelectorAll("#previewThumbsList > *").length === 1);
      s.d.getElementById("removeImageBtn").click();
      // Enter-Einstellung
      localStorage.setItem("gsra_chat_aussehen", JSON.stringify({ enter: false }));
      s.tippen("Zeile");
      const n = s.nachrichten().length;
      s.taste("Enter");
      await warte(150);
      const nochNicht = s.nachrichten().length === n;
      s.taste("Enter", { ctrlKey: true });
      await warte(300);
      aus["Einstellung: Strg+Enter sendet"] = nochNicht && s.nachrichten().length === n + 1;
      localStorage.removeItem("gsra_chat_aussehen");
      aus["Format: Schadcode bleibt Text"] = s.boese();
    },

    async bild() {
      leeren();
      const s = await laden(), dialog = () => s.d.querySelector(".sb-bild")?.closest(".gsra-dialog"), auswahl = () => [...s.d.getElementById("imageUploadInput").files];
      await s.chat("Lena");
      const c = s.d.createElement("canvas");
      c.width = 400;
      c.height = 200;
      const g = c.getContext("2d");
      g.fillStyle = "#00ff00";
      g.fillRect(0, 0, 400, 200);
      const datei = new s.w.File([await new Promise((r) => c.toBlob(r, "image/png"))], "strecke.png", { type: "image/png" });
      s.wert("addMediaFiles")([datei, new s.w.File(["GIF89a"], "bewegt.gif", { type: "image/gif" })]);
      aus["Bild: Fotos bearbeitbar, GIFs nicht"] = s.d.querySelectorAll("#previewThumbsList .sb-vorschau").length === 1 && s.d.querySelectorAll("#previewThumbsList > *").length === 2;
      const oeffnen = async () => { s.d.querySelector(".sb-vorschau").click(); await bis(() => dialog()); await warte(100); };
      await oeffnen();
      const bild = () => s.d.querySelector(".sb-bild"), werkzeug = (t) => dialog().querySelector(`.sb-leiste [title="${t}"]`);
      const zieh = (...punkte) => { const r = bild().getBoundingClientRect(), art = (i) => (i === 0 ? "pointerdown" : "pointermove"), senden = (name, [x, y]) => bild().dispatchEvent(new s.w.PointerEvent(name, { bubbles: true, cancelable: true, button: 0, clientX: r.left + x * r.width, clientY: r.top + y * r.height })); punkte.forEach((p, i) => senden(art(i), p)); senden("pointerup", punkte.at(-1)); };
      const farbe = (x, y) => [...bild().getContext("2d").getImageData(x * bild().width, y * bild().height, 1, 1).data].slice(0, 3).join();
      zieh([0.1, 0.5], [0.5, 0.5], [0.9, 0.5]);
      aus["Bild: zeichnen"] = farbe(0.5, 0.5) === "255,59,48" && farbe(0.5, 0.1) === "0,255,0";
      werkzeug("Rückgängig").click();
      aus["Bild: rückgängig"] = farbe(0.5, 0.5) === "0,255,0" && werkzeug("Rückgängig").disabled;
      werkzeug("Pfeil").click();
      dialog().querySelector('.sb-farbe[title="Blau"]').click();
      zieh([0.1, 0.2], [0.8, 0.2]);
      aus["Bild: Pfeil in Blau"] = farbe(0.4, 0.2) === "31,107,255";
      werkzeug("Text").click();
      dialog().querySelector("input").value = "Bremspunkt <b>";
      zieh([0.2, 0.7]);
      aus["Bild: Text steht im Bild"] = bild().getContext("2d").getImageData(80, 120, 200, 40).data.some((v, i) => i % 4 === 1 && v !== 255) && dialog().querySelector("input").value === "";
      werkzeug("Zuschneiden").click();
      zieh([0.5, 0], [1, 1]);
      aus["Bild: zuschneiden"] = bild().width === 200 && bild().height === 200;
      werkzeug("Nach rechts drehen").click();
      werkzeug("Zuschneiden").click();
      zieh([0, 0], [1, 0.5]);
      aus["Bild: drehen und nochmal zuschneiden"] = bild().width === 200 && bild().height === 100;
      await s.druecken("Fertig", dialog());
      aus["Bild: ersetzt das Original"] = await bis(() => !dialog() && auswahl().length === 2 && auswahl()[0].name === "strecke.png" && auswahl()[0].lastModified !== datei.lastModified);
      const maß = await s.w.createImageBitmap(auswahl()[0]);
      aus["Bild: Ergebnis hat die neue Größe"] = maß.width === 200 && maß.height === 100;
      await oeffnen();
      zieh([0.1, 0.5], [0.9, 0.5]);
      const vorher = auswahl()[0];
      s.d.dispatchEvent(new s.w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      dialog()?.querySelector(".gsra-dialog-close")?.click();
      await warte(200);
      aus["Bild: Abbrechen lässt es, wie es war"] = !dialog() && auswahl()[0] === vorher;
      await oeffnen();
      await s.druecken("Bild entfernen", dialog());
      aus["Bild: einzeln entfernen"] = auswahl().length === 1 && auswahl()[0].name === "bewegt.gif";
      s.d.getElementById("removeImageBtn").click();
      leeren();
    },

    async spaeter() {
      leeren();
      const s = await laden(), knopf = s.d.getElementById("sendBtn");
      await s.chat("Lena");
      await s.rechtsklick(knopf);
      aus["Senden-Menü nur mit Text"] = !s.d.querySelector(".msg-context-menu");
      s.tippen("Leiser Gruß");
      await s.rechtsklick(knopf);
      await s.kontext("Leise senden");
      await warte(300);
      aus["Leise gesendet"] = s.nachrichten().at(-1).leise === true && s.nachrichten().at(-1).text === "Leiser Gruß";
      aus["Leise gilt nur einmal"] = !("leise" in (await s.senden("Normal")));
      s.tippen("Bis morgen");
      await s.rechtsklick(knopf);
      await s.kontext("Später senden");
      aus["Fenster übernimmt den Text"] = s.dialog().querySelector("textarea").value === "Bis morgen";
      const zahl = s.nachrichten().length;
      await s.druecken("Morgen früh");
      await s.druecken("Planen");
      aus["Geplant, nicht gesendet, Feld leer"] = window.top.__schreib085.geplant.length === 1 && s.nachrichten().length === zahl && s.eingabe.value === "";
      aus["Zeile über dem Eingabefeld"] = /Geplant: morgen, 09:00|Geplant: morgen, 9:00/.test(s.d.querySelector(".sz-zeile")?.innerText ?? "");
      await s.chat("Rennteam");
      await warte(100);
      aus["Zeile nur im richtigen Chat"] = !s.d.querySelector(".sz-zeile");
      await s.chat("Lena");
      await warte(100);
      s.d.querySelector(".sz-zeile").click();
      await warte(150);
      aus["Übersicht zeigt Geplantes"] = s.dialog().querySelector(".ls-geplant")?.innerText.includes("Bis morgen");
      s.dialog().querySelector('.ls-geplant [title="Ändern"]').click();
      await warte(150);
      s.dialog().querySelector("textarea").value = "Bis übermorgen";
      await s.druecken("Speichern");
      aus["Geplantes geändert"] = window.top.__schreib085.geplant.length === 1 && window.top.__schreib085.geplant[0].text === "Bis übermorgen";
      s.d.querySelector(".sz-zeile").click();
      await warte(150);
      s.dialog().querySelector('.ls-geplant [title="Jetzt senden"]').click();
      await warte(500);
      aus["Jetzt senden"] = window.top.__schreib085.geplant.length === 0 && s.nachrichten().at(-1).text === "Bis übermorgen" && !s.d.querySelector(".sz-zeile");
      leeren();
    },

    async listen() {
      leeren();
      const s = await laden();
      await s.chat("Lena");
      s.d.getElementById("attachMenuBtn").click();
      await warte(80);
      const kachel = [...s.d.querySelectorAll(".gsra-attach-tile")].find((b) => b.textContent.includes("Checkliste"));
      aus["Checkliste in der Büroklammer"] = s.sichtbar(kachel);
      kachel.click();
      await warte(150);
      const felder = () => [...s.dialog().querySelectorAll("input[type=text], input:not([type])")];
      felder()[0].value = "Vor dem Rennen";
      felder()[1].value = "Reifen <img src=x onerror=\"window.__boese=1\">";
      felder()[1].dispatchEvent(new s.w.Event("input"));
      felder()[2].value = "Sprit";
      felder()[2].dispatchEvent(new s.w.Event("input"));
      aus["Nächster Punkt kommt von selbst"] = felder().length === 4;
      await s.druecken("Senden");
      await warte(300);
      const m = s.nachrichten().at(-1), karte = () => s.blase(m.id).querySelector(".li-karte");
      aus["Checkliste gesendet"] = m.liste?.punkte.length === 2 && karte().innerText.includes("0 von 2 erledigt");
      karte().querySelector(".um-antwort").click();
      await bis(() => karte().innerText.includes("1 von 2"));
      aus["Abhaken geht"] = m.liste.punkte[0].ok === true && karte().querySelector(".um-antwort").getAttribute("aria-checked") === "true";
      await s.druecken("Punkt ergänzen", karte());
      const f = karte().querySelector("input");
      f.value = "Helm";
      f.dispatchEvent(new s.w.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      aus["Punkt ergänzen"] = await bis(() => karte().innerText.includes("1 von 3") && karte().innerText.includes("Helm"));
      const fremd = await s.live({ text: "☑️ Ihre Liste", liste: { titel: "Ihre Liste", punkte: [{ t: "Nur Lena", ok: false }], alle: false } });
      aus["Fremde Liste: nicht für alle abhakbar"] = s.blase(fremd).querySelector(".li-karte .um-antwort").disabled && !s.blase(fremd).querySelector(".li-karte .um-link");
      aus["Checkliste: Schadcode bleibt Text"] = s.boese();
      leeren();
    },

    async lesen() {
      leeren();
      const s = await laden();
      // Viele neue Nachrichten in einem ungelesenen Chat
      const start = Date.now() - 50 * 60_000;
      for (let i = 0; i < 30; i++) s.nachrichten().push({ id: crypto.randomUUID(), chat_id: DIREKT, sender_id: LENA, text: `Neu ${i} https://gsra.example/${i}`, created_at: new Date(start + i * 60_000).toISOString(), reactions: {} });
      const chat = s.w.gsraMessenger.alle().find((c) => c.id === DIREKT);
      chat.unread = true;
      chat.fremdAm = Date.now() - 20 * 60_000;
      chat.gelesenAm = 0;
      const gelesen = s.w.getLastReadTime;
      s.w.getLastReadTime = (id) => (id === DIREKT ? start - 1000 : gelesen(id));
      await s.chat("Lena");
      await warte(300);
      const strich = s.d.querySelector(".ls-neu"), verlauf = s.d.getElementById("chatMessages");
      aus["Trennlinie „Neue Nachrichten“"] = strich?.innerText === "31 neue Nachrichten"; // 30 und Lenas „Hallo“ dazwischen
      aus["Beginnt beim ersten Neuen"] = !!strich && strich.getBoundingClientRect().top >= verlauf.getBoundingClientRect().top && strich.getBoundingClientRect().bottom <= verlauf.getBoundingClientRect().bottom;
      const unten = s.d.querySelector(".ls-unten");
      aus["Knopf nach unten sichtbar"] = s.sichtbar(unten);
      await s.live({ text: "Ganz neu" });
      verlauf.dispatchEvent(new s.w.Event("scroll"));
      await warte(100);
      aus["Knopf nach unten zählt"] = Number(unten.querySelector(".ls-zahl").textContent) >= 1 && /neue Nachricht/.test(unten.getAttribute("aria-label"));
      verlauf.scrollTop = verlauf.scrollHeight;
      verlauf.dispatchEvent(new s.w.Event("scroll")); // im Hintergrund-Tab meldet der Browser es nicht selbst
      await warte(150);
      aus["Unten: Knopf weg"] = !s.sichtbar(unten);
      await s.senden("Gelesen!");
      aus["Nach der Antwort: Linie weg"] = !s.d.querySelector(".ls-neu");
      s.w.getLastReadTime = gelesen;
      // Suche
      const vorher = s.aufrufe("select messages");
      s.d.getElementById("chatSucheBtn").click();
      await warte(80);
      const suche = s.d.querySelector(".ls-suche"), feld = suche.querySelector("input[type=search]");
      aus["Kalender ist nur ein Symbol"] = suche.querySelector(".gsra-dp").getBoundingClientRect().width <= 44 && feld.getBoundingClientRect().width > 300;
      aus["Suche öffnet ohne Abfrage"] = s.aufrufe("select messages") === vorher && s.d.activeElement === feld;
      feld.value = "neu 1";
      feld.dispatchEvent(new s.w.Event("input"));
      aus["Suche findet und hebt hervor"] = await bis(() => suche.querySelectorAll(".ls-eintrag").length === 11 && suche.querySelector("mark").textContent.toLowerCase() === "neu 1");
      feld.value = "50%_";
      feld.dispatchEvent(new s.w.Event("input"));
      aus["Sonderzeichen sind keine Platzhalter"] = await bis(() => suche.innerText.includes("Nichts gefunden"));
      feld.value = "";
      await s.druecken("Links", suche);
      aus["Filter Links"] = await bis(() => suche.querySelectorAll(".ls-eintrag").length >= 30);
      suche.querySelector(".ls-eintrag button").click();
      await warte(300);
      aus["Treffer springt zur Nachricht"] = !!s.d.querySelector(".message-highlight");
      feld.dispatchEvent(new s.w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      aus["Esc schließt die Suche"] = !s.d.querySelector(".ls-suche");
      // Doppelklick, Reaktion mit Schadcode
      const id = await s.live({ text: "Reagier mal", reactions: { [LENA]: '<img src=x onerror="window.__boese=1">' } });
      s.blase(id).dispatchEvent(new s.w.MouseEvent("dblclick", { bubbles: true, cancelable: true }));
      await warte(300);
      aus["Doppelklick reagiert mit 👍"] = Object.values(s.nachrichten().find((m) => m.id === id).reactions ?? {}).includes("👍");
      aus["Reaktion als Schadcode bleibt Text"] = s.boese();
      // Gelesen von
      await s.chat("Rennteam");
      const meine = await s.senden("Wer liest das?");
      const punkt = await s.menue(meine.id, "Gelesen von");
      aus["„Gelesen von“ in Gruppen"] = !!punkt;
      punkt.click();
      await warte(150);
      aus["„Gelesen von“ zeigt ein Fenster"] = /Noch hat niemand|zuletzt im Chat/.test(s.dialog().innerText);
      leeren();
    },

    async mitteilung() {
      leeren();
      const s = await laden(), melden = async (daten) => { s.w.navigator.serviceWorker.dispatchEvent(new s.w.MessageEvent("message", { data: daten })); await warte(500); };
      s.w.__nochDa = true;
      await melden({ gsra: "mitteilung", ziel: `/messenger.html?chat=${DIREKT}` });
      aus["Mitteilung öffnet den Chat"] = s.wert("activeChatId") === DIREKT && s.w.__nochDa === true;
      s.tippen("Halber Satz");
      const m = s.nachrichten().find((x) => x.chat_id === GRUPPE && !x.channel_id && x.text?.includes("19 Uhr"));
      await melden({ gsra: "mitteilung", ziel: `/messenger.html?chat=${GRUPPE}&msg=${m.id}` });
      aus["Mitteilung springt zur Nachricht"] = s.wert("activeChatId") === GRUPPE && s.blase(m.id)?.classList.contains("message-highlight");
      aus["Mitteilung: halber Satz bleibt als Entwurf"] = /Halber Satz/.test(s.eintrag("Lena").innerText);
      for (const ziel of [`https://boese.example/messenger.html?chat=${DIREKT}`, `/marktplatz.html?chat=${DIREKT}`, `//boese.example/messenger.html?chat=${DIREKT}`, `javascript:alert(1)?chat=${DIREKT}`, null, 5]) await melden({ gsra: "mitteilung", ziel });
      await melden({ gsra: "anderes", ziel: `/messenger.html?chat=${DIREKT}` });
      aus["Mitteilung: fremde Ziele abgelehnt"] = s.wert("activeChatId") === GRUPPE && s.w.__nochDa === true;
      leeren();
    },

    async merken() {
      leeren();
      let s = await laden();
      await s.chat("Lena");
      const m = await s.senden("Wichtig: Setup prüfen");
      const knoepfe = await s.menue(m.id), sofort = knoepfe.filter((b) => s.gezeigt(b)).map((b) => b.textContent.trim());
      aus["Nachrichtenmenü bleibt kurz"] = sofort.length <= 8 && sofort.some((t) => t.startsWith("Mehr")) && sofort.includes("Merken") && !sofort.includes("Erinnern");
      knoepfe.find((b) => b.classList.contains("wa-mehr")).click();
      aus["„Mehr“ zeigt den Rest"] = s.gezeigt(knoepfe.find((b) => b.textContent.includes("Erinnern"))) && !s.gezeigt(s.blase(m.id).querySelector(".wa-mehr"));
      (await s.menue(m.id, "Merken")).click();
      await warte(200);
      aus["Gemerkt mit Stern"] = !!s.blase(m.id).querySelector(".ls-stern") && !!window.top.__schreib085.marken.get(String(m.id))?.gemerkt;
      (await s.menue(m.id, "Erinnern")).click();
      await warte(150);
      await s.druecken("In 1 Stunde");
      await s.druecken("Erinnern");
      aus["Erinnerung gesetzt"] = !!window.top.__schreib085.marken.get(String(m.id))?.erinnern && !!s.blase(m.id).querySelector(".ls-wecker");
      s.d.getElementById("sidebarMenuBtn").click();
      s.d.querySelector('#sidebarMenu [data-action="saved"]').click();
      aus["Übersicht: Gemerktes"] = await bis(() => s.dialog()?.innerText.includes("Wichtig: Setup prüfen"));
      await s.druecken("Erinnerungen");
      aus["Übersicht: Erinnerungen"] = /Erinnerung (heute|morgen)/.test(s.dialog().innerText);
      await s.druecken("Geplant");
      aus["Übersicht: Geplantes leer"] = s.dialog().innerText.includes("Nichts geplant");
      // Fällig beim nächsten Öffnen
      const alt = s.nachrichten().find((x) => x.chat_id === DIREKT && x.sender_id === LENA);
      window.top.__schreib085.marken.set(String(alt.id), { erinnern: new Date(Date.now() - 60_000).toISOString() });
      s = await laden();
      const karte = await bis(() => s.d.querySelector(".ls-erinnerung"));
      aus["Fällige Erinnerung wird gezeigt"] = karte;
      await s.druecken("Ansehen", s.d.querySelector(".ls-erinnerung"));
      await warte(700);
      aus["Ansehen öffnet den Chat"] = s.wert("activeChatId") === DIREKT && !s.d.querySelector(".ls-erinnerung") && !window.top.__schreib085.marken.get(String(alt.id));
      aus["Merken: Schadcode bleibt Text"] = s.boese();
      leeren();
    },

    async loeschen() {
      leeren();
      const s = await laden();
      await s.chat("Lena");
      const loeschen = async (m) => { (await s.menue(m.id, "Löschen")).click(); await warte(100); s.d.getElementById("executeMultiDeleteBtn").click(); await warte(150); await s.druecken("Für alle"); };
      const a = await s.senden("Bleibt doch");
      await loeschen(a);
      aus["Gelöscht: sofort ausgeblendet, noch da"] = !s.sichtbar(s.blase(a.id)) && s.nachrichten().find((m) => m.id === a.id).text === "Bleibt doch";
      await s.druecken("Rückgängig", s.d.querySelector(".ls-rueckgaengig"));
      aus["Rückgängig holt sie zurück"] = s.sichtbar(s.blase(a.id)) && !s.d.querySelector(".ls-rueckgaengig");
      const b = await s.senden("Weg damit");
      await loeschen(b);
      await s.chat("Rennteam");
      await warte(300);
      aus["Chatwechsel löscht endgültig"] = /gelöscht/.test(s.nachrichten().find((m) => m.id === b.id).text) && !localStorage.getItem("gsra_merker_loeschen");
      aus["Die andere ist unberührt"] = s.nachrichten().find((m) => m.id === a.id).text === "Bleibt doch";
      leeren();
    },

    async ordnung() {
      leeren();
      let s = await laden();
      await s.rechtsklick(s.eintrag("Lena"));
      await s.kontext("Oben anheften");
      aus["Oben angeheftet mit Nadel"] = s.d.querySelector(".wa-chat-item").textContent.includes("Lena") && !!s.d.querySelector(".wa-chat-item .or-nadel");
      await s.rechtsklick(s.eintrag("GSRA Official"));
      await s.kontext("Archivieren");
      aus["Archiviert: aus der Liste, Zeile oben"] = !s.eintrag("GSRA Official") && s.d.querySelector(".or-archiv")?.innerText.includes("Archiviert");
      s.d.querySelector(".or-archiv").click();
      await warte(150);
      aus["Archiv lässt sich öffnen"] = !!s.eintrag("GSRA Official") && !s.eintrag("Lena");
      s.d.querySelector(".or-archiv").click();
      await warte(150);
      await s.rechtsklick(s.eintrag("Rennteam"));
      await s.kontext("In einen Ordner");
      s.dialog().querySelector("input").value = "Team <b>";
      await s.druecken("Speichern");
      const zeile = () => s.d.querySelector("#ordnerZeile button");
      aus["Ordner steht unter den Filtern"] = zeile()?.innerText.trim() === "Team <b>";
      zeile().click();
      await warte(150);
      aus["Ordner filtert"] = s.d.querySelectorAll(".wa-chat-item").length === 1 && !!s.eintrag("Rennteam");
      zeile().click();
      await warte(4300);
      aus["Ordnung: ein einziger Schreibvorgang"] = s.aufrufe("rpc messenger_ablegen") === 1 && s.ablage().get("ordnung")?.oben[0] === DIREKT;
      s = await laden();
      aus["Ordnung übersteht Neuladen"] = s.d.querySelector(".wa-chat-item").textContent.includes("Lena") && !!s.d.querySelector("#ordnerZeile button") && !s.eintrag("GSRA Official");
      // Neue Nachricht holt den Chat aus dem Archiv
      s.w.gsraMessenger.alle().find((c) => c.id === s.wert("officialForumChatId")).fremdAm = Date.now() + 1000;
      s.w.renderChatsList();
      await warte(100);
      aus["Neues holt Chat aus dem Archiv"] = !!s.eintrag("GSRA Official");
      // Darstellung
      s.w.gsraOrdnung.einstellungen();
      await warte(100);
      const wahl = s.dialog().querySelectorAll("select");
      wahl[0].value = "18";
      wahl[0].dispatchEvent(new s.w.Event("change"));
      wahl[1].value = "karo";
      wahl[1].dispatchEvent(new s.w.Event("change"));
      const v = s.d.getElementById("chatMessages");
      aus["Schriftgröße und Hintergrund"] = v.style.getPropertyValue("--chat-schrift") === "18px" && v.dataset.grund === "karo";
      await s.druecken("Tasten");
      aus["Tastenkürzel-Übersicht"] = s.dialog().querySelectorAll(".or-tasten dt").length >= 10;
      leeren();
    },

    async handy() {
      leeren();
      const s = await laden("", 390);
      await s.chat("Lena");
      const breit = () => s.d.documentElement.scrollWidth <= 391;
      const druecken = async (e, ms, weit = 0) => { const art = (name, x) => { const t = new s.w.Event(name, { bubbles: true, cancelable: true }); t.touches = name === "touchend" ? [] : [{ clientX: x, clientY: 300 }]; e.dispatchEvent(t); return t; }; art("touchstart", 100); if (weit) art("touchmove", 100 + weit); await warte(ms); return art("touchend", 100); };
      const auf = () => !!s.d.querySelector(".msg-context-menu"), zu = () => s.d.querySelector(".msg-context-menu")?.remove();
      const lang = await druecken(s.eintrag("Rennteam"), 700);
      aus["Langes Drücken in der Chatliste: Menü statt Öffnen"] = auf() && lang.defaultPrevented;
      zu();
      const kurz = await druecken(s.eintrag("Rennteam"), 150), rollen = await druecken(s.eintrag("Rennteam"), 700, 40);
      aus["Kurzes Tippen und Rollen: kein Menü"] = !auf() && !kurz.defaultPrevented && !rollen.defaultPrevented;
      s.tippen("Mit Gedrückthalten");
      await druecken(s.d.getElementById("sendBtn"), 700);
      aus["Langes Drücken auf Senden"] = auf() && s.d.querySelector(".msg-context-menu").textContent.includes("Später senden");
      zu();
      s.tippen("");
      aus["390 px: nichts ragt heraus"] = breit();
      const m = s.nachrichten().find((x) => x.chat_id === DIREKT && x.sender_id === LENA), b = s.blase(m.id);
      const finger = (art, x) => { const e = new s.w.Event(art, { bubbles: true, cancelable: true }); e.touches = art === "touchend" ? [] : [{ clientX: x, clientY: 300 }]; b.dispatchEvent(e); };
      finger("touchstart", 50); finger("touchmove", 70); finger("touchmove", 140); finger("touchend", 140);
      await warte(300);
      aus["Wischen antwortet"] = s.wert("replyingToId") === m.id && b.style.transform === "";
      s.d.getElementById("cancelReplyBtn").click();
      finger("touchstart", 50); finger("touchmove", 75); finger("touchend", 75);
      aus["Kurzes Wischen tut nichts"] = s.wert("replyingToId") === null;
      s.d.getElementById("chatSucheBtn").click();
      await warte(100);
      aus["390 px: Suche passt"] = breit();
      s.d.querySelector('.ls-suche [title="Suche schließen"]').click();
      s.w.gsraLesen.sammlung();
      await warte(150);
      aus["390 px: Übersicht passt"] = breit() && s.dialog().getBoundingClientRect().right <= 391;
      leeren();
    },

    async ohne() {
      leeren();
      let s = await laden("ohne085=1");
      aus["Ohne SQL 085: keine Notizen, nichts Geplantes"] = !s.w.gsraOrdnung.kannNotizen() && !s.w.gsraSchreiben.kannListe() && !s.w.gsraSchreiben.kannPlanen();
      s.d.getElementById("sidebarMenuBtn").click();
      aus["Ohne SQL 085: Menü ohne neue Punkte"] = s.d.querySelector('#sidebarMenu [data-action="notes"]').hidden && s.d.querySelector('#sidebarMenu [data-action="saved"]').hidden;
      await s.chat("Lena");
      s.tippen("Bleibt auf dem Gerät");
      await s.chat("Rennteam");
      aus["Ohne SQL 085: Entwurf geht trotzdem"] = /Bleibt auf dem Gerät/.test(s.eintrag("Lena").innerText) && s.aufrufe("rpc messenger_ablegen") === 0;
      s = await laden("ohne085=1");
      aus["Ohne SQL 085: auch nach Neuladen"] = /Bleibt auf dem Gerät/.test(s.eintrag("Lena").innerText);
      await s.chat("Lena");
      const z = await s.senden("Wie immer");
      aus["Ohne SQL 085: Senden ohne neue Felder"] = !("leise" in z) && !("liste" in z);
      const texte = (await s.menue(z.id)).map((b) => b.textContent.trim());
      aus["Ohne SQL 085: Menü ohne Merken"] = !texte.some((t) => /Merken|Erinnern/.test(t)) && texte.some((t) => t.includes("Bearbeiten"));
      sessionStorage.setItem("attrappe-ohne085", "0");
      leeren();
    },
  };
  // „ohne“: Der Schalter bleibt im Tab-Speicher, bis er zurückgesetzt wird
  for (const [name, teil] of Object.entries(teile)) {
    if (nur && nur !== name) continue;
    try { await teil(); } catch (e) { aus[`Abbruch in ${name}`] = String(e?.stack ?? e).slice(0, 500); }
  }
  sessionStorage.setItem("attrappe-ohne085", "0");
  rahmen?.remove();
  const schlecht = Object.fromEntries(Object.entries(aus).filter(([, v]) => v !== true));
  return { gut: Object.values(aus).filter((v) => v === true).length, schlecht };
};
