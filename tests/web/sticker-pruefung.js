// Prüft im Browser (Mock-Server) Sticker und GIFs (SQL 080):
//   await stickerPruefung("chat")       Darstellung, Auswahl, Senden, Sammlung, Weiterleiten, ohne SQL 080
//   await stickerPruefung("werkstatt")  eigener Sticker aus Foto und Text, Hintergrund entfernen
//   await stickerPruefung("gif")        kurzes Video und GIF-Datei zu einem Clip machen
//   await stickerPruefung("admin")      gemeldeten Sticker ansehen und überall entfernen
"use strict";

window.stickerPruefung = async function (nur) {
  const warte = (ms) => new Promise((r) => setTimeout(r, ms)), aus = {};
  const bis = async (f, ms = 5000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await warte(40); } return false; };
  const ID = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  let rahmen;
  const laden = async (seite = "messenger.html", mehr = "", breite = 1300) => {
    rahmen?.remove();
    rahmen = document.createElement("iframe");
    rahmen.style.cssText = `position:fixed;left:0;top:0;width:${breite}px;height:860px;z-index:99999;background:#000`;
    document.body.append(rahmen);
    rahmen.src = `${seite}?${new URLSearchParams({ als: "mitglied", langsam: "0", alt: "0", ohne093: "1", ohne079: "0", ohne080: "0", raum: "0", gruppe: "moderator", ...Object.fromEntries(new URLSearchParams(mehr)), n: Date.now() })}`;
    await new Promise((r) => (rahmen.onload = r));
    rahmen.contentWindow.requestAnimationFrame = (f) => rahmen.contentWindow.setTimeout(() => f(performance.now()), 0); // im verdeckten Browser malt sonst niemand
    const w = rahmen.contentWindow, d = rahmen.contentDocument, $ = (a, wo = d) => wo.querySelector(a), $$ = (a, wo = d) => [...wo.querySelectorAll(a)];
    const s = {
      w, d, $, $$, nachrichten: () => w.__attrappe.tabellen.messages, dialog: () => $$(".gsra-dialog").pop(),
      chat: async (text) => { await bis(() => $$(".wa-chat-item").length >= 3); $$(".wa-chat-item").find((e) => e.textContent.includes(text)).click(); await warte(450); },
      druecken: async (text, wo) => { $$("button", wo ?? s.dialog()).find((b) => b.textContent.trim().startsWith(text)).click(); await warte(200); },
      feld: async (reiter) => { if ($("#emojiPickerWrapper").style.display !== "block") $("#emojiToggleBtn").click(); await bis(() => $(".st-reiter")); $(`.st-reiter [data-reiter="${reiter}"]`).click(); await bis(() => reiter === "emoji" || $$(".st-kachel").length > 1 || $(".st-neu")); await warte(150); },
      menue: async (id) => { $$(".wa-msg-dropdown").forEach((m) => { m.style.display = "none"; }); $(`#msg-${CSS.escape(id)} [title="Mehr Optionen"]`).click(); await warte(60); return $$(`#msg-${CSS.escape(id)} .wa-msg-dropdown button`).filter((b) => !b.hidden).map((b) => b.textContent.trim()); },
      datei: (eingabe, datei) => { const t = new w.DataTransfer(); t.items.add(new w.File([datei], datei.name, { type: datei.type })); eingabe.files = t.files; eingabe.dispatchEvent(new w.Event("change")); },
    };
    return s;
  };
  const malfeld = (b, h, malen) => { const f = Object.assign(document.createElement("canvas"), { width: b, height: h }); malen(f.getContext("2d")); return f; };
  const alsDatei = (f, name, typ = "image/png") => new Promise((ok) => f.toBlob((x) => ok(new File([x], name, { type: typ })), typ));

  const teile = {
    async chat() {
      let s = await laden();
      localStorage.removeItem("gsra_sticker_zuletzt"); localStorage.removeItem("gsra_sticker_reiter"); localStorage.removeItem("gsra_sticker_da");
      await s.chat("Rennteam");
      await bis(() => s.$(`#msg-${ID(231)} .st-karte img`));
      aus["GSRA-Sticker erscheint als Bild ohne Text"] = !!s.$(`#msg-${ID(231)} .st-karte img[alt="Box, Box!"]`) && !s.$(`#msg-${ID(231)} .message-text`);
      aus["Eigener Sticker einer anderen Person erscheint"] = !!s.$(`#msg-${ID(232)} .st-karte img`);
      aus["Unbekannter Sticker: verständlicher Hinweis"] = s.$(`#msg-${ID(233)}`).textContent.includes("nicht verfügbar");
      aus["Fremde Adresse wird nie geladen"] = s.$(`#msg-${ID(234)}`).textContent.includes("nicht verfügbar") && !s.d.documentElement.innerHTML.includes("javascript:alert(1)\" class=\"st") && s.w.__boese === undefined;
      aus["Gelöschtes GIF: Hinweis statt Bild"] = s.$(`#msg-${ID(235)}`).textContent.includes("wurde gelöscht") && !s.$(`#msg-${ID(235)} video`);
      const menue = await s.menue(ID(232));
      aus["Menü: kein Kopieren, aber Weiterleiten und Behalten"] = !menue.includes("Kopieren") && menue.includes("Weiterleiten") && menue.includes("Zu meinen Stickern");
      aus["Menü eigener GIF-Nachricht: kein Bearbeiten"] = !(await s.menue(ID(235))).includes("Bearbeiten");
      s.d.body.click();
      const abfragen = s.w.__attrappe.aufrufe.filter((a) => a === "rpc sticker_liste").length;
      await s.feld("sticker");
      await s.feld("gif"); await s.feld("sticker");
      aus["Sammlung wird nur einmal abgefragt"] = abfragen === 0 && s.w.__attrappe.aufrufe.filter((a) => a === "rpc sticker_liste").length === 1;
      aus["Auswahl: drei Reiter, Erstellen, eigene und 24 von GSRA"] = s.$$(".st-reiter button").length === 3 && !!s.$(".st-neu") && s.$$(".st-kachel").length === 26;
      const suche = s.$(".st-suche");
      suche.value = "regen"; suche.dispatchEvent(new s.w.Event("input")); await warte(120);
      aus["Suche findet Regen, Feld bleibt stehen"] = s.$$(".st-kachel").length === 1 && s.$(".st-kachel").title === "Regen!" && s.$(".st-suche") === suche;
      suche.value = ""; suche.dispatchEvent(new s.w.Event("input")); await warte(120);
      s.$$(".st-kachel").find((k) => k.title === "Danke!").click(); await warte(350);
      let neu = s.nachrichten().at(-1);
      aus["Ein Klick sendet, Feld schließt"] = neu.sticker?.gsra === "danke" && neu.chat_id === ID(103) && !neu.channel_id && s.$("#emojiPickerWrapper").style.display === "none" && !!s.$(`#msg-${neu.id} .st-karte`);
      aus["Chatliste zeigt den Sticker als Text"] = s.$$(".wa-chat-item").find((e) => e.textContent.includes("Rennteam")).textContent.includes("Sticker");
      s.$$("#kanalLeiste .kn-kanal").find((b) => b.textContent.includes("Setups")).click(); await warte(350);
      const frage = s.$$("#chatMessages .message-bubble").find((b) => b.id === `msg-${ID(212)}`);
      [...frage.querySelectorAll(".wa-msg-dropdown button")].find((b) => b.textContent.includes("Antworten")).click();
      await s.feld("sticker");
      aus["Zuletzt benutzt steht vorn"] = s.$(".st-kopf").textContent === "Zuletzt benutzt" && s.$(".st-kachel").title === "Danke!";
      s.$$(".st-kachel").find((k) => k.title === "Eigener Sticker").click(); await warte(350);
      neu = s.nachrichten().at(-1);
      aus["Im Kanal und als Antwort gesendet"] = neu.channel_id === ID(922) && neu.reply_to === ID(212) && neu.sticker?.id === ID(941) && s.$("#replyPreviewBanner").style.display === "none";
      s.$$("#kanalLeiste .kn-kanal").find((b) => b.textContent.includes("Allgemein")).click(); await warte(350);
      s.$(`#msg-${ID(232)} .st-karte`).click(); await warte(200);
      aus["Klick zeigt groß mit Behalten"] = !!s.$(".st-buehne img") && s.dialog().textContent.includes("Zu meinen Stickern") && !s.dialog().textContent.includes("Überall löschen");
      await s.druecken("Zu meinen Stickern");
      await s.feld("sticker");
      aus["Behaltener Sticker liegt in der Sammlung"] = s.$$('.st-kachel[title="Eigener Sticker"]').length >= 2;
      s.$$(".st-kopf button").find((b) => b.textContent === "Ordnen").click(); await warte(120);
      aus["Ordnen zeigt Löschkreuze nur an eigenen"] = s.$$(".st-weg").length === 2;
      s.$$(".st-weg")[0].closest("button").click(); await warte(150);
      aus["Fremden Sticker kann man nur aus der Sammlung nehmen"] = s.dialog().textContent.includes("Nur aus meiner Sammlung") && !s.dialog().textContent.includes("Überall löschen");
      await s.druecken("Nur aus meiner Sammlung");
      aus["Entfernt aus der Sammlung"] = s.$$(".st-weg").length === 1;
      s.$(".st-weg").closest("button").click(); await warte(150);
      await s.druecken("Überall löschen"); await warte(250);
      aus["Überall gelöscht: auch in gesendeten Nachrichten"] = s.nachrichten().filter((m) => m.sticker?.id === ID(941)).every((m) => m.sticker.weg);
      s.d.dispatchEvent(new s.w.KeyboardEvent("keydown", { key: "Escape" }));
      aus["Esc schließt das Feld"] = s.$("#emojiPickerWrapper").style.display === "none";
      await s.menue(ID(231));
      s.$$(`#msg-${ID(231)} .wa-msg-dropdown button`).find((b) => b.textContent.includes("Weiterleiten")).click(); await warte(200);
      s.$$(".gsra-dialog .wa-chat-item, .gsra-dialog [role=checkbox]").find((z) => !z.textContent.includes("Rennteam")).click();
      await s.druecken("Senden"); await warte(200);
      neu = s.nachrichten().at(-1);
      aus["Weitergeleitet als Sticker"] = neu.weitergeleitet === true && neu.sticker?.gsra === "box-box" && neu.chat_id !== ID(103);
      s = await laden("messenger.html", "", 390);
      await s.chat("Rennteam"); await s.feld("sticker");
      const r = s.$("#emojiPickerWrapper").getBoundingClientRect();
      aus["Handy: Feld passt auf den Bildschirm"] = r.left >= 0 && r.right <= 390 && r.top >= 0 && s.d.documentElement.scrollWidth <= 390;
      s = await laden("messenger.html", "ohne080=1");
      await s.chat("Rennteam"); s.$("#emojiToggleBtn").click(); await warte(400);
      aus["Ohne SQL 080: nur Emojis wie bisher"] = !s.$(".st-reiter") && s.$("#emojiPickerWrapper").style.display === "block" && getComputedStyle(s.$("emoji-picker")).display !== "none";
      await laden("messenger.html", "ohne080=0");
    },
    async werkstatt() {
      const s = await laden(); await s.chat("Rennteam"); await s.feld("sticker");
      s.$(".st-neu").click(); await bis(() => s.$(".sw-start"));
      aus["Anfang: Foto oder nur Text"] = s.$$(".sw-start").length === 2 && s.$("#emojiPickerWrapper").style.display === "none";
      // Rotes Auto (Rechteck) mit weißem Fleck in der Mitte vor hellgrauem Hintergrund
      const foto = await alsDatei(malfeld(600, 400, (c) => { c.fillStyle = "#dfe3e8"; c.fillRect(0, 0, 600, 400); c.fillStyle = "#d01020"; c.fillRect(150, 100, 300, 200); c.fillStyle = "#dfe3e8"; c.fillRect(270, 170, 60, 60); }), "auto.png");
      s.datei(s.$(".sw-start input"), foto);
      await bis(() => !s.$(".sw-arbeit").hidden); await warte(300);
      const punkt = (x, y) => [...s.$("canvas.sw-vorschau").getContext("2d").getImageData(x, y, 1, 1).data];
      const mitte = punkt(256, 256), rot = punkt(100, 256), ecke = punkt(256, 40);
      aus["Hintergrund ist weg, Motiv bleibt"] = ecke[3] === 0 && rot[3] === 255 && rot[0] > 180 && rot[1] < 60; // und das Motiv füllt den Sticker
      aus["Heller Fleck im Motiv bleibt stehen"] = mitte[3] === 255 && mitte[0] > 200 && mitte[1] > 200;
      const feld = s.$(".sw-werkzeuge .gsra-dialog-input");
            const anteil = () => { const d = s.$("canvas.sw-vorschau").getContext("2d").getImageData(0, 0, 512, 512).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 128) n++; return n; };
      let vor = anteil();
      feld.value = "Übel schnell!"; feld.dispatchEvent(new s.w.Event("input"));
      aus["Text erscheint in der Vorschau"] = await bis(() => anteil() > vor + 3000, 3000);
      vor = anteil();
      await s.druecken("🔥"); aus["Emoji kommt dazu"] = await bis(() => anteil() > vor + 1000, 3000);
      await s.druecken("Kreis"); aus["Kreis: Ecken frei, Mitte voll"] = await bis(() => punkt(60, 60)[3] === 0 && punkt(256, 80)[3] === 255, 3000);
      await s.druecken("Speichern und senden"); await bis(() => !s.$(".sw-dialog"));
      const neu = s.nachrichten().at(-1), datei = [...s.w.__attrappe.stickerDateien.values()].at(-1);
      aus["Fertiger Sticker: WebP, klein, gesendet"] = datei?.type === "image/webp" && datei.size < 400 * 1024 && neu.sticker?.art === "sticker" && neu.sticker.b === 512 && !!s.$(`#msg-${neu.id} .st-karte img`);
      aus._stickerKB = Math.round(datei.size / 1024);
      await s.feld("sticker"); s.$(".st-neu").click(); await bis(() => s.$(".sw-start"));
      await s.druecken("Nur Text");
      const f2 = s.$(".sw-werkzeuge .gsra-dialog-input");
      f2.value = "<img src=x onerror=alert(1)>"; f2.dispatchEvent(new s.w.Event("input")); await warte(120);
      aus["Text bleibt Text, höchstens 24 Zeichen erlaubt"] = f2.maxLength === 24 && !s.$('.sw-dialog img[src="x"]');
      await s.druecken("Nur speichern"); await bis(() => !s.$(".sw-dialog"));
      aus["Nur speichern sendet nichts"] = s.nachrichten().at(-1).id === neu.id && s.w.__attrappe.stickerAlle.filter((x) => x.bereit && x.eigen).length === 3;
      await s.feld("sticker"); s.$(".st-neu").click(); await bis(() => s.$(".sw-start"));
      s.datei(s.$(".sw-start input"), new File([new Uint8Array([1, 2, 3])], "kaputt.png", { type: "image/png" })); await warte(300);
      aus["Kaputtes Bild: Meldung statt Absturz"] = s.d.body.textContent.includes("kann dein Browser nicht lesen") && !s.$(".sw-start").hidden;
      const h = await laden("messenger.html", "", 390); await h.chat("Rennteam"); await h.feld("sticker"); h.$(".st-neu").click(); await bis(() => h.$(".sw-start"));
      await h.druecken("Nur Text"); await warte(150);
      aus["Handy: Werkstatt ohne Querrollen"] = h.dialog().scrollWidth <= h.dialog().clientWidth && h.dialog().getBoundingClientRect().right <= 390;
    },
    async gif() {
      const s = await laden(); await s.chat("Rennteam"); await s.feld("gif");
      s.$(".st-neu").click(); await bis(() => s.$(".sw-start"));
      const m = await import("/src/gif-werkstatt.ts");
      // Testvideo: vier Sekunden, ein Balken wandert von links nach rechts
      const bilder = Array.from({ length: 80 }, (_, i) => malfeld(640, 360, (c) => { c.fillStyle = "#103060"; c.fillRect(0, 0, 640, 360); c.fillStyle = "#ffcc00"; c.fillRect(i * 7, 0, 60, 360); }));
      const video = await m.clipBauen(bilder, bilder.map((_, i) => i), () => {});
      aus["Testvideo erstellt"] = video?.type === "video/mp4" && video.size > 1000;
      s.datei(s.$(".sw-start input"), new File([video], "runde.mp4", { type: "video/mp4" }));
      const bereit = () => { const b = s.$$(".gsra-dialog-actions button", s.dialog()); return b.length === 2 && !b[1].disabled && s.$(".sw-laedt")?.hidden; };
      aus["Vorschau und Filmstreifen erscheinen"] = await bis(bereit, 9000) && !!s.$(".sw-bilder") && s.$(".sw-zeit").textContent.includes("von 0:04,0");
      const v = s.$("canvas.sw-vorschau");
      aus["Seitenverhältnis bleibt, längste Seite 480"] = v.width === 480 && v.height === 270;
      await s.druecken("Hin und zurück"); await bis(bereit, 6000);
      const feld = s.$(".sw-werkzeuge .gsra-dialog-input"); feld.value = "Uff!"; feld.dispatchEvent(new s.w.Event("input"));
      const st = s.$(".sw-streifen input"); st.value = "1"; st.dispatchEvent(new s.w.Event("input")); await warte(320); await bis(bereit, 6000);
      aus["Ausschnitt verschoben"] = s.$(".sw-zeit").textContent.startsWith("0:01,0 bis 0:04,0");
      await s.druecken("Speichern und senden"); await bis(() => !s.$(".sw-dialog"), 12000);
      const neu = s.nachrichten().at(-1), datei = [...s.w.__attrappe.stickerDateien.values()].at(-1);
      aus["Clip gesendet: MP4, unter 2 MB"] = neu.sticker?.art === "gif" && neu.sticker.b === 480 && neu.sticker.h === 270 && datei?.type === "video/mp4" && datei.size < 2 * 1024 * 1024;
      aus._gifKB = Math.round((datei?.size ?? 0) / 1024);
      const im = await new Promise((ok) => { const x = document.createElement("video"); x.preload = "auto"; x.onloadedmetadata = () => ok(x); x.onerror = () => ok(null); x.src = URL.createObjectURL(datei); });
      aus["Clip dauert knapp sechs Sekunden, kein Ton"] = im && im.duration > 5.6 && im.duration < 6.1 && im.videoWidth === 480 && !im.webkitAudioDecodedByteCount;
      await bis(() => s.$(`#msg-${neu.id} video`)?.src);
      const film = s.$(`#msg-${neu.id} video`);
      aus["Läuft im Chat stumm und in Schleife"] = film?.muted && film.loop && !film.controls;
      // GIF-Datei: zwei Bilder, je 0,5 s (2×2 Punkte, rot und blau)
      const gif = Uint8Array.from(atob("R0lGODlhAgACAIAAAP8AAAAA/yH/C05FVFNDQVBFMi4wAwEAAAAh+QQAMgAAACwAAAAAAgACAAACAoRRACH5BAAyAAAALAAAAAACAAIAAAICjF8AOw=="), (c) => c.charCodeAt(0));
      await s.feld("gif"); s.$(".st-neu").click(); await bis(() => s.$(".sw-start"));
      s.datei(s.$(".sw-start input"), new File([gif], "klein.gif", { type: "image/gif" }));
      aus["GIF-Datei wird gelesen"] = await bis(bereit, 6000);
      if (!aus["GIF-Datei wird gelesen"]) aus._gifMeldung = s.$$(".gsra-toast, .toast").map((t) => t.textContent).join(" | ");
      s.d.dispatchEvent(new s.w.KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await warte(100);
      await s.feld("gif"); s.$(".st-neu").click(); await bis(() => s.$(".sw-start"));
      s.datei(s.$(".sw-start input"), new File(["kein Video"], "text.mp4", { type: "video/mp4" })); await warte(700);
      aus["Falsche Datei: verständliche Meldung"] = /kein Video|nicht lesen/.test(s.d.body.textContent) && !s.$(".sw-start").closest("[hidden]");
    },
    async admin() {
      const s = await laden("admin.html", "als=admin");
      const { tabellen, ID: nr } = s.w.__attrappe;
      tabellen.reports.push({ id: nr(982), reporter_id: nr(1), reported_id: nr(2), scope: "auswahl", reason: "Beleidigung", details: "", status: "offen", chat_id: nr(103), created_at: new Date().toISOString(),
        context: [{ id: nr(232), sender_id: nr(2), sender_name: "Lena", text: "🏁 Sticker", created_at: new Date().toISOString(), reported: true }, { id: nr(231), sender_id: nr(3), sender_name: "Max", text: "🏁 Sticker", created_at: new Date().toISOString() }] });
      s.$$("button, [data-tab], [data-filter]").find((b) => /Offen|Aktualisieren/.test(b.textContent))?.click();
      await bis(() => s.$(".admin-msg-sticker img"), 4000);
      aus["Gemeldeter Sticker ist zu sehen"] = !!s.$(".admin-msg-sticker img");
      aus["GSRA-Sticker mit Namen"] = s.$$(".admin-msg-sticker").some((x) => x.textContent.includes("box-box"));
      const k = s.$(".admin-msg-sticker button"); k?.click(); await warte(150);
      if (k) { await s.druecken("Überall entfernen"); await warte(250); }
      aus["Überall entfernt"] = s.$$(".admin-msg-sticker").some((x) => x.textContent.includes("Überall entfernt")) && tabellen.messages.find((m) => m.id === nr(232)).sticker.weg === true;
      await laden("messenger.html");
    },
  };
  for (const [name, f] of Object.entries(teile)) if (!nur || nur === name) try { await f(); } catch (e) { aus[`${name}: Abbruch`] = false; aus[`_${name}`] = String(e?.stack ?? e).slice(0, 400); }
  rahmen?.remove();
  const pruefungen = Object.entries(aus).filter(([k]) => !k.startsWith("_"));
  return { ok: pruefungen.filter(([, v]) => v === true).length, von: pruefungen.length, falsch: pruefungen.filter(([, v]) => v !== true).map(([k]) => k), ...Object.fromEntries(Object.entries(aus).filter(([k]) => k.startsWith("_"))) };
};