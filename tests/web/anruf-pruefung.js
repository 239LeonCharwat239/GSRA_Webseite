// Prüft im Browser (Mock-Server) Anrufe und Sprachräume (SQL 081). Zwei Rahmen nebeneinander sind zwei Personen, die sich
// über echte Direktverbindungen anrufen; Mikrofon, Kamera und Bildschirm sind künstliche Ströme.
//   await anrufPruefung("einzel")   klingeln, annehmen, Ton, Kamera, Bildschirm, stumm, auflegen, ablehnen, verpassen
//   await anrufPruefung("gruppe")   Gruppenanruf, Sprachräume, nur zuhören, entfernen, Raum anlegen
//   await anrufPruefung("rand")     ohne SQL 081, ohne Mikrofon, Forum, Abbrechen, voller Raum, Schadcode
//   await anrufPruefung("ohne")     ohne Kamera und Mikrofon (PC am Fernseher), Geräte an- und abstecken im Gespräch
//   await anrufPruefung("neu")      Reaktionen, Hand, Raum-Chat, Schadcode über den Datenkanal, Sprechtaste, Sprachaktivierung, 200 %, Bildschirm mit Ton
//   await anrufPruefung("zweit")    zweiter Anruf, Antwort beim Ablehnen, noch einmal anrufen, Chat daneben, kleines Fenster, weitere dazuholen (SQL 086)
//   await anrufPruefung("mitteilung")  aus einer Mitteilung auf dem Gerät geöffnet (SQL 089): klingeln, hervorheben, vorbei
//   await anrufPruefung("umweg")    über einen echten kleinen Vermittler (vermittler.ts): Rahmen je Stufe, nur Ton, erneuern (SQL 084)
"use strict";

// Eigene Szene, z. B. für Bildschirmfotos: anrufPruefung("schau", { stehen: true, szene: async ({ laden, bis, warte, ID }) => { … } })
window.anrufPruefung = async function (nur, { stehen = false, szene = null } = {}) {
  const warte = (ms) => new Promise((r) => setTimeout(r, ms)), aus = {};
  const bis = async (f, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await warte(40); } return false; };
  const ID = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const rahmen = [];
  document.querySelectorAll("iframe").forEach((f) => f.remove());
  window.__anrufZentrale = undefined;

  const laden = async (ich, mehr = "", breite = 640, links = (ich - 1) * 650) => {
    const f = document.createElement("iframe");
    f.allow = "camera; microphone; display-capture";
    f.style.cssText = `position:fixed;left:${links}px;top:0;width:${breite}px;height:850px;z-index:99999;background:#000;border:0`;
    document.body.append(f);
    rahmen.push(f);
    f.src = `messenger.html?${new URLSearchParams({ als: "mitglied", ich, langsam: "0", alt: "0", ohne079: "0", ohne080: "0", ohne081: "0", raum: "1", gruppe: "moderator", stufe: "paddock", ...Object.fromEntries(new URLSearchParams(mehr)), n: Date.now() })}`;
    await new Promise((r) => (f.onload = r));
    const w = f.contentWindow, d = f.contentDocument, $ = (a, wo = d) => wo.querySelector(a), $$ = (a, wo = d) => [...wo.querySelectorAll(a)];
    w.requestAnimationFrame = (g) => w.setTimeout(() => g(performance.now()), 0);
    const s = { w, d, $, $$, f, gestoppt: [], wunsch: [], mikro: true, geraete: ["audioinput", "videoinput", "audiooutput"], spuren: [] };
    // Künstliche Geräte
    const bild = (farbe, b = 640, h = 360) => {
      const c = Object.assign(d.createElement("canvas"), { width: b, height: h }), g = c.getContext("2d");
      let i = 0;
      const uhr = w.setInterval(() => { g.fillStyle = farbe; g.fillRect(0, 0, b, h); g.fillStyle = "#fff"; g.fillRect((i++ * 7) % b, h / 3, 60, 60); g.font = "40px sans-serif"; g.fillText(`Person ${ich}`, 24, 60); }, 60);
      const st = c.captureStream(15), t = st.getVideoTracks()[0], stop = t.stop.bind(t);
      t.stop = () => { w.clearInterval(uhr); s.gestoppt.push("bild"); stop(); };
      return st;
    };
    const ton = () => { const a = new w.AudioContext(), o = a.createOscillator(), z = a.createMediaStreamDestination(); o.connect(z); o.start(); const t = z.stream.getAudioTracks()[0], stop = t.stop.bind(t); t.stop = () => { s.gestoppt.push("ton"); stop(); }; return z.stream; };
    const md = w.navigator.mediaDevices;
    // s.geraete: was angesteckt ist, z. B. ["audioinput", "videoinput:2"]; stecken() tauscht es aus und meldet es wie der Browser
    const nummer = (g) => `${g.split(":")[0]}-${g.split(":")[1] ?? 1}`;
    md.enumerateDevices = async () => s.geraete.map((g) => ({ kind: g.split(":")[0], deviceId: nummer(g), groupId: "", label: `${{ videoinput: "Kamera", audioinput: "Mikrofon", audiooutput: "Lautsprecher" }[g.split(":")[0]]} ${g.split(":")[1] ?? 1}` }));
    const gewaehlt = (art, wunsch) => { const da = s.geraete.filter((g) => g.startsWith(art)).map(nummer); if (!da.length) throw new w.DOMException("Nichts da", "NotFoundError"); return da.includes(wunsch?.deviceId?.ideal) ? wunsch.deviceId.ideal : da[0]; };
    md.getUserMedia = async (o) => {
      s.wunsch.push(o);
      if (o.audio && !s.mikro) throw new w.DOMException("Nein", "NotAllowedError");
      const id = gewaehlt(o.audio ? "audioinput" : "videoinput", o.audio || o.video), st = o.audio ? ton() : bild(ich === 1 ? "#0055ff" : "#a02060"), t = st.getTracks()[0];
      t.getSettings = () => ({ deviceId: id });
      s.spuren.push(t);
      return st;
    };
    md.getDisplayMedia = async (o) => { s.wunsch.push(o); const st = bild("#1c6b3a", 1280, 720); if (s.schirmMitTon) st.addTrack(ton().getAudioTracks()[0]); return st; };
    /** Geräte an- oder abstecken: Weggenommene hören auf (wie im echten Browser), dann kommt „devicechange“ */
    s.stecken = async (...neu) => {
      s.geraete = neu;
      for (const t of s.spuren) if (t.readyState === "live" && !neu.map(nummer).includes(t.getSettings().deviceId)) { const h = t.onended; t.stop(); h?.call(t, new w.Event("ended")); }
      md.dispatchEvent(new w.Event("devicechange"));
      await warte(700);
    };
    Object.assign(s, {
      dialog: () => $$(".gsra-dialog").pop(), ruf: () => $(".an-ruf"), fenster: () => $("#anrufFenster"), lage: () => $("#anrufFenster .an-lage")?.textContent ?? "",
      stand: () => w.gsraAnruf.laeuft(), nachrichten: () => w.__attrappe.tabellen.messages,
      chat: async (text) => { await bis(() => $$(".wa-chat-item").length >= 3); $$(".wa-chat-item").find((e) => e.textContent.includes(text)).click(); await bis(() => w.gsraAnruf?.bereit() || mehr.includes("ohne081=1")); await warte(300); },
      druecken: async (text, wo) => { $$("button", wo ?? s.dialog()).find((b) => b.textContent.trim().startsWith(text)).click(); await warte(120); },
      netz: () => [...(w.gsraAnruf._netz()?._paare.values() ?? [])],
      verbunden: () => bis(() => s.netz().length && s.netz().every((p) => p.pc.connectionState === "connected"), 9000),
      toast: () => $$(".toast, .gsra-toast, [class*=toast]").map((e) => e.textContent).join(" | "),
      hinweis: async () => { if (await bis(() => s.dialog()?.textContent.includes("ersten Anruf"), 700)) await s.druecken("Verstanden"); },
      rufen: async (video) => { s.$$("#chatActions .an-start")[video ? 1 : 0].click(); await warte(150); },
      zeile: () => { const z = s.$(".an-hinweis"); return z && !z.hidden ? z.textContent : ""; },
      kachel: (n) => s.$$(".an-kachel:not(.schirm)").find((k) => k.querySelector(".an-name").textContent.startsWith(n)),
      taste: (key, code, art = "keydown", ziel = s.w) => ziel.dispatchEvent(new s.w.KeyboardEvent(art, { key, code, bubbles: true, cancelable: true, composed: true })),
      /** Wie viel Ton kam in der Zeit bei dieser Person an? */
      hoert: async (ms = 700) => { const e = async () => { let n = 0; (await s.netz()[0].pc.getStats()).forEach((r) => { if (r.type === "inbound-rtp" && r.kind === "audio" && r.mid === "0") n += r.totalAudioEnergy ?? 0; }); return n; }, vor = await e(); await warte(ms); return (await e()) - vor; },
      zu: () => { s.$$(".gsra-dialog-overlay").forEach((o) => o.querySelector(".gsra-dialog-close")?.click()); },
    });
    return s;
  };
  const weg = () => { while (rahmen.length) { const f = rahmen.pop(); f.contentWindow.onbeforeunload = null; f.remove(); } window.__anrufZentrale = undefined; };

  const teile = {
    async einzel() {
      localStorage.setItem("gsra_anruf", JSON.stringify({ vorher: "nie" }));
      const a = await laden(1), b = await laden(2);
      await a.chat("Lena");
      await b.chat("TestFahrer");
      const start = a.$$("#chatActions .an-start").filter((x) => x.style.display !== "none");
      aus["Telefon und Kamera stehen im Chatkopf"] = start.length === 2;
      start[0].click();
      aus["Vor dem ersten Anruf: Hinweis zur IP-Adresse"] = await bis(() => a.dialog()?.textContent.includes("IP-Adresse"));
      aus["Mikrofon geht erst nach dem Hinweis an"] = a.wunsch.length === 0;
      await a.druecken("Verstanden");
      aus["Bei der anderen Person klingelt es mit Namen"] = await bis(() => b.ruf()?.textContent.includes("TestFahrer") && b.ruf().textContent.includes("Sprachanruf"));
      aus["Anrufer sieht: Es klingelt"] = await bis(() => a.lage().includes("klingelt"));
      aus["Seitentitel meldet den Anruf"] = await bis(() => b.d.title.includes("ruft an"), 2500);
      aus["Anruf steht im Chat: Läuft gerade"] = await bis(() => a.$(".an-karte.laeuft")?.textContent.includes("Läuft gerade"));
      await b.druecken("Annehmen", b.ruf());
      await b.hinweis();
      aus["Direkte Verbindung steht auf beiden Seiten"] = (await a.verbunden()) && (await b.verbunden());
      aus["Klingeln hört auf, Titel wie vorher"] = !b.ruf() && (await bis(() => !b.d.title.includes("ruft an"), 1500));
      aus["Ton läuft in beide Richtungen"] = await bis(async () => { for (const s of [a, b]) { let n = 0; (await s.netz()[0].pc.getStats()).forEach((r) => { if (r.type === "inbound-rtp" && r.kind === "audio") n += r.packetsReceived; }); if (n < 10) return false; } return true; });
      aus["Beide sehen zwei Kacheln und die Dauer"] = [a, b].every((s) => s.$$(".an-kachel").length === 2) && /^\d+:\d\d$/.test(a.lage());
      aus["Wenige Signale für den Aufbau (höchstens 10)"] = window.__anrufZentrale.signale <= 10 || window.__anrufZentrale.signale;
      // Stumm
      a.$(".an-mikro").click();
      aus["Stumm: Spur ist aus und die andere Seite sieht es"] = await bis(() => b.stand().liste.find((p) => p.id === ID(1)).ton === false && b.$$(".an-kachel").some((k) => k.querySelector(".an-zeichen .fa-microphone-slash")));
      a.$(".an-mikro").click();
      aus["Wieder laut"] = await bis(() => b.stand().liste.find((p) => p.id === ID(1)).ton === true);
      // Kamera
      a.$(".an-kamera").click();
      aus["Kamera an: Bild kommt bei der anderen Person an"] = await bis(() => { const v = b.$$(".an-kachel:not(.eigen) video")[0]; return v && !v.hidden && v.srcObject; });
      aus["Direkte Verbindung: auch kostenlos mit 720 Zeilen"] = a.wunsch.some((o) => o.video?.height?.ideal === 720);
      aus["Erstes Bild: Fenster wird von selbst groß"] = await bis(() => b.fenster().dataset.groesse === "gross");
      const flaeche = (s) => { const r = s.w.document.documentElement.getBoundingClientRect(), k = s.$$(".an-kachel").map((x) => x.getBoundingClientRect()); return k.reduce((n, x) => n + x.width * x.height, 0) / (r.width * s.w.innerHeight); };
      aus["Beide Bilder füllen das Fenster (über 55 %)"] = await bis(() => b.$$(".an-kachel").length === 2 && flaeche(b) > 0.55, 2000) || Math.round(flaeche(b) * 100);
      aus["Gesendet wird in der gezeigten Größe, unsichtbar gar nicht"] = await (async () => {
        const kodierung = () => a.netz()[0].pc.getSenders().find((x) => x.track?.kind === "video").getParameters().encodings[0];
        // erst den echten Wunsch der anderen Seite abwarten (Startwert 720), dann selbst einen vorgeben
        if (!(await bis(() => a.netz()[0].will.kamera !== 720 && kodierung().active, 4000))) return "kein Wunsch";
        await warte(900);
        a.w.gsraAnruf._netz().wunsch(ID(2), { kamera: 0, schirm: 0 });
        if (!(await bis(() => kodierung().active === false, 2000))) return `sendet weiter ${JSON.stringify(a.netz()[0].will)}`;
        a.w.gsraAnruf._netz().wunsch(ID(2), { kamera: 180, schirm: 0 });
        return (await bis(() => kodierung().active && kodierung().scaleResolutionDownBy >= 2 && kodierung().maxBitrate <= 140000, 2000)) || JSON.stringify(kodierung());
      })();
      a.w.gsraAnruf._netz().wunsch(ID(2), { kamera: 720, schirm: 1080 });
      aus["Kamerabild fließt wirklich"] = await bis(async () => { let n = 0; (await b.netz()[0].pc.getStats()).forEach((r) => { if (r.type === "inbound-rtp" && r.kind === "video") n += r.bytesReceived; }); return n > 2000; });
      // Bildschirm
      b.$(".an-schirm").click();
      aus["Bildschirm teilen: große Kachel mit Namen"] = await bis(() => a.$(".an-kachel.schirm.vorn")?.textContent.includes("Bildschirm von Lena"));
    // Fund 30.12.: in breiteren kleinen Fenstern lagen die kleinen Bilder auf dem geteilten Bildschirm
    aus["Kacheln überdecken sich nicht"] = [a, b].every((s) => {
        const k = [...s.w.document.querySelectorAll(".an-kachel")].map((e) => e.getBoundingClientRect());
        return k.length >= 3 && k.every((r, i) => k.every((q, j) => i >= j || r.bottom <= q.top + 1 || q.bottom <= r.top + 1 || r.right <= q.left + 1 || q.right <= r.left + 1));
    });
      aus["Kein Neuaufbau beim Umschalten"] = a.netz()[0].pc.connectionState === "connected" && window.__anrufZentrale.signale <= 10;
      if (stehen) return;
      b.$(".an-schirm").click();
      aus["Teilen beendet: Kachel verschwindet, Aufnahme gestoppt"] = (await bis(() => !a.$(".an-kachel.schirm"))) && b.gestoppt.includes("bild");
      // Lautstärke je Person
      a.$$(".an-kachel:not(.eigen) .an-mehr")[0].click();
      await bis(() => a.dialog()?.querySelector("input[type=range]"));
      const regler = a.dialog().querySelector("input[type=range]");
      regler.value = "30"; regler.dispatchEvent(new a.w.Event("input"));
      aus["Lautstärke nur für mich"] = Math.abs(a.$("audio").volume - 0.3) < 0.01 && !a.dialog().textContent.includes("entfernen");
      a.$(".gsra-dialog-close", a.dialog()).click();
      // Verkleinern, Einstellungen
      a.w.gsraAnruf.beitreten({ chat: ID(102), kanal: null, titel: "x", direkt: true });
      await warte(100);
      aus["Noch einmal anrufen öffnet nur das Fenster"] = window.__anrufZentrale.anrufe.length === 1 && a.fenster().dataset.groesse === "gross";
      a.$(".an-gross").click();
      aus["Verkleinern: der Chat bleibt benutzbar"] = a.fenster().dataset.groesse === "klein" && a.$("#messageInput") && !a.$("#messageInput").disabled;
      a.$(".an-optionen").click();
      await bis(() => a.dialog()?.textContent.includes("Klingelton"));
      aus["Einstellungen sagen, was sichtbar ist"] = a.dialog().textContent.includes("IP-Adresse") && a.dialog().textContent.includes("720p");
      a.$(".gsra-dialog-close", a.dialog()).click();
      // Link im Anruf: neuer Tab statt Abbruch
      let ziel = null;
      a.w.open = (u) => { ziel = u; };
      a.$("header a[href]:not([target])")?.click();
      aus["Links öffnen sich daneben, der Anruf läuft weiter"] = Boolean(ziel) && Boolean(a.stand());
      // Auflegen
      await warte(400);
      b.$(".an-weg").click();
      aus["Auflegen beendet den Anruf für beide"] = await bis(() => !a.stand() && !b.stand() && !a.fenster() && !b.fenster());
      aus["Mikrofon und Kamera sind danach wirklich aus"] = a.gestoppt.includes("ton") && a.gestoppt.includes("bild") && b.gestoppt.includes("ton") && a.$$("audio").length === 0;
      aus["Dauer steht im Chat"] = await bis(() => /Videoanruf|Sprachanruf/.test(a.$$(".an-karte").pop()?.textContent) && /\d+ (Sek|Min)\./.test(a.$$(".an-karte").pop().textContent));
      aus["Anruf-Zeile: kein Bearbeiten, Weiterleiten, Kopieren"] = (() => { const id = a.nachrichten().find((m) => m.anruf).id, k = a.$(`#msg-${CSS.escape(id)} [title="Mehr Optionen"]`); k?.click(); return !a.$$(`#msg-${CSS.escape(id)} .wa-msg-dropdown button`).filter((x) => !x.hidden).some((x) => /Bearbeiten|Weiterleiten|Kopieren/.test(x.textContent)); })();
      // Ablehnen
      a.$$("#chatActions .an-start")[1].click();
      await bis(() => b.ruf());
      aus["Videoanruf bietet „Nur Ton“ an"] = b.ruf().textContent.includes("Videoanruf") && b.ruf().textContent.includes("Nur Ton");
      await b.druecken("Ablehnen", b.ruf());
      aus["Ablehnen: Anrufer erfährt es"] = await bis(() => !a.stand() && a.$$(".an-karte").pop()?.textContent.includes("Abgelehnt"));
      // Verpasst
      await warte(300);
      a.$$("#chatActions .an-start")[0].click();
      await bis(() => b.ruf());
      a.$(".an-weg").click();
      aus["Aufgelegt vor dem Rangehen: Klingeln stoppt, „Verpasst“ mit Zurückrufen"] = (await bis(() => !b.ruf())) && (await bis(() => b.$$(".an-karte").pop()?.textContent.includes("Verpasst") && b.$$(".an-karte").pop().textContent.includes("Zurückrufen")));
      aus["Kein Schadcode ausgeführt"] = a.w.__boese === undefined && b.w.__boese === undefined;
    },
    async vorraum() {
      localStorage.setItem("gsra_anruf", JSON.stringify({ gewusst: true }));
      const a = await laden(1), b = await laden(2);
      await a.chat("Lena");
      await b.chat("TestFahrer");
      await a.rufen(true);
      aus["Vor dem Videoanruf: erst einstellen, es klingelt noch nicht"] = (await bis(() => a.$(".an-vorraum"))) && !b.ruf() && !a.stand();
      aus["Eigenes Bild groß"] = await bis(() => { const v = a.$(".an-vor-buehne video"); return v && !v.hidden && v.srcObject && v.getBoundingClientRect().width > 300; });
      aus["Pegel und alle drei Geräte zur Wahl"] = await bis(() => a.$(".an-vorraum .an-pegel:not([hidden])") && a.$$(".an-vor-wahl select").length === 3);
      aus["Nichts ragt heraus"] = a.$$(".an-vorraum *").every((x) => { const r = x.getBoundingClientRect(); return r.width === 0 || r.right <= a.w.innerWidth + 1; });
      if (stehen) return;
      const [mikro, kamera] = a.$$(".an-vor-leiste .an-knopf");
      kamera.click();
      aus["Kamera aus: Bild weg, Kamera gestoppt"] = (await bis(() => a.$(".an-vor-buehne video").hidden)) && a.gestoppt.includes("bild");
      mikro.click();
      const vorher = a.gestoppt.length;
      await a.druecken("Abbrechen", a.$(".an-vorraum").closest(".gsra-dialog-overlay") ?? a.d);
      aus["Abbrechen: kein Anruf, Mikrofon aus"] = (await bis(() => !a.$(".an-vorraum"))) && !a.stand() && !b.ruf() && a.gestoppt.length > vorher;
      await a.rufen(true);
      await bis(() => a.$(".an-vor-buehne video")?.srcObject);
      a.$$(".an-vor-leiste .an-knopf")[0].click();
      await a.druecken("Jetzt anrufen", a.$(".an-vorraum").closest(".gsra-dialog-overlay") ?? a.d);
      aus["Jetzt anrufen: klingelt, mit Kamera und stumm"] = (await bis(() => b.ruf()?.textContent.includes("Videoanruf"))) && (await bis(() => a.stand()?.stumm === true && a.$(".an-kamera.an")));
      a.$(".an-weg").click();
      await bis(() => !a.stand());
      await warte(300);
      await a.rufen(false);
      aus["Sprachanruf ohne Umweg"] = (await bis(() => b.ruf())) && !a.$(".an-vorraum");
      a.$(".an-weg").click();
      await warte(300);
      aus["Kein Schadcode ausgeführt"] = a.w.__boese === undefined;
    },
    async gruppe() {
      localStorage.setItem("gsra_anruf", JSON.stringify({ vorher: "nie", gewusst: true }));
      const a = await laden(1), b = await laden(2, "gruppe=mitglied");
      await a.chat("Rennteam");
      await b.chat("Rennteam");
      aus["Sprachräume stehen in der Kanalleiste"] = await bis(() => a.$$(".kn-kanal.raum").length === 2 && a.$(".kn-kanal.raum .fa-volume-high"));
      a.$$(".kn-kanal.raum")[0].click();
      await bis(() => a.dialog()?.textContent.includes("Mitreden"));
      aus["Klick zeigt erst den Raum, Mikrofon bleibt aus"] = a.dialog().textContent.includes("niemand hier") && a.wunsch.length === 0 && a.dialog().textContent.includes("Für das Rennen <img");
      await a.druecken("Mitreden");
      aus["Im Raum: allein, ohne Klingeln"] = (await bis(() => a.lage().includes("allein"))) && !b.ruf() && !a.nachrichten().some((m) => m.anruf);
      await b.w.gsraAnruf.raeumeLaden();
      aus["Andere sehen, wer im Raum ist"] = await bis(() => b.$(".kn-kanal.raum.belegt .kn-zahl")?.textContent === "1" && b.$(".kn-kanal.raum.belegt").title.includes("TestFahrer"));
      b.$$(".kn-kanal.raum")[0].click();
      await bis(() => b.dialog()?.textContent.includes("TestFahrer"));
      await b.druecken("Nur zuhören");
      aus["Nur zuhören: Mikrofon wird gar nicht erst geöffnet"] = (await a.verbunden()) && b.wunsch.length === 0 && (await bis(() => a.stand().liste.find((p) => p.id === ID(2))?.ton === false));
      b.$(".an-mikro").click();
      aus["Später doch mitreden"] = await bis(() => b.wunsch.length === 1 && a.stand().liste.find((p) => p.id === ID(2)).ton === true);
      aus["Zahl in der Leiste stimmt sofort"] = await bis(() => a.$(".kn-kanal.raum.drin .kn-zahl")?.textContent === "2");
      // Moderation
      a.$$(".an-kachel:not(.eigen) .an-mehr")[0].click();
      await bis(() => a.dialog()?.textContent.includes("Aus dem Anruf entfernen"));
      await a.druecken("Aus dem Anruf entfernen");
      aus["Moderator entfernt jemanden"] = (await bis(() => !b.stand())) && (await bis(() => a.stand().liste.length === 1));
      b.$$(".kn-kanal.raum")[0].click();
      await bis(() => b.dialog()?.textContent.includes("Mitreden"));
      await b.druecken("Mitreden");
      aus["Entfernte Person kommt vorerst nicht zurück"] = await bis(() => !b.stand() && !b.fenster());
      a.$(".an-weg").click();
      await bis(() => !a.stand());
      // Zuhör-Raum
      const nurHoeren = b.$$(".kn-kanal.raum")[1];
      nurHoeren.click();
      await bis(() => b.dialog()?.textContent.includes("Durchsage"));
      aus["Durchsage-Raum bietet nur Zuhören"] = !b.dialog().textContent.includes("Mitreden");
      const vorher = b.wunsch.length;
      await b.druecken("Zuhören");
      aus["Dort sind Mikrofon und Kamera gesperrt"] = (await bis(() => b.stand()?.id && b.$(".an-mikro").disabled && b.$(".an-kamera").disabled)) && b.wunsch.length === vorher;
      b.$(".an-weg").click();
      await bis(() => !b.stand());
      // Gruppenanruf
      a.$$("#chatActions .an-start")[0].click();
      aus["Gruppenanruf klingelt mit Gruppenname"] = await bis(() => b.ruf()?.textContent.includes("Rennteam") && b.ruf().textContent.includes("startet einen Sprachanruf"));
      await b.druecken("Ablehnen", b.ruf());
      aus["Ablehnen beendet ihn nicht für die anderen"] = (await warte(300), Boolean(a.stand()));
      aus["Später noch beitreten"] = await (async () => { const k = b.$$(".an-karte.laeuft .an-karte-knopf").pop(); if (!k || k.textContent !== "Beitreten") return false; k.click(); return (await b.verbunden()) && a.stand().liste.length === 2; })();
      b.$(".an-weg").click();
      a.$(".an-weg").click();
      await bis(() => !a.stand());
      // Raum anlegen
      a.w.gsraMessenger.kanaeleVerwalten("kanaele");
      await bis(() => a.dialog()?.textContent.includes("Neuer Sprachraum"));
      await a.druecken("Neuer Sprachraum");
      aus["Beim Anlegen steht, was ein Sprachraum ist"] = a.dialog().textContent.includes("Funkkanal") && a.dialog().textContent.includes("Alle reden mit") && !a.dialog().textContent.includes("Langsam-Modus");
      a.dialog().querySelector("input[type=text]").value = "Strategie";
      await a.druecken("Sprachraum anlegen");
      aus["Neuer Raum erscheint in der Leiste"] = await bis(() => a.$$(".kn-kanal.raum").some((k) => k.textContent.includes("Strategie")));
      aus["Kein Schadcode ausgeführt"] = a.w.__boese === undefined && b.w.__boese === undefined;
    },
    async ohne() {
      localStorage.setItem("gsra_anruf", JSON.stringify({ vorher: "nie", gewusst: true }));
      const a = await laden(1), b = await laden(2);
      await a.chat("Lena");
      await b.chat("TestFahrer");
      // PC am Fernseher: keine Kamera. Der Videoanruf startet trotzdem
      await a.stecken("audioinput", "audiooutput");
      await a.rufen(true);
      aus["Ohne Kamera: Der Videoanruf startet trotzdem"] = await bis(() => b.ruf()?.textContent.includes("Videoanruf") && a.stand()?.id);
      aus["Ein freundlicher Satz statt eines Fehlers"] = a.zeile().includes("Hier ist keine Kamera angeschlossen. Du siehst die anderen, sie sehen dein Profilbild.") && !/Fehler|error/i.test(a.toast());
      aus["Der Kamera-Knopf sagt, warum er aus ist"] = a.$(".an-kamera").classList.contains("fehlt") && a.$(".an-kamera").title.includes("keine Kamera") && !a.$(".an-kamera").disabled && a.$(".an-kamera").getAttribute("aria-label") === a.$(".an-kamera").title;
      aus["Es wird gar nicht erst nach der Kamera gefragt"] = !a.wunsch.some((o) => o.video);
      await b.druecken("Annehmen", b.ruf());
      aus["Verbunden"] = (await a.verbunden()) && (await b.verbunden());
      aus["Bei der anderen Person geht die Kamera von selbst an"] = await bis(() => b.stand().liste.find((p) => p.id === ID(2)).bild && !a.$(".an-kachel:not(.eigen) video").hidden);
      aus["Die andere Person sieht „ohne Kamera“"] = await bis(() => { const k = b.kachel("TestFahrer"); return !k.querySelector(".an-ohne").hidden && k.textContent.includes("ohne Kamera"); });
      a.$(".an-kamera").click();
      await warte(250);
      aus["Klick auf den Knopf zeigt den Satz noch einmal"] = a.zeile().includes("keine Kamera angeschlossen") && a.$(".an-hinweis").classList.contains("blinkt") && !a.stand().liste.find((p) => p.id === ID(1)).bild;
      // Kamera anstecken
      await a.stecken("audioinput", "audiooutput", "videoinput");
      aus["Kamera angesteckt: Knopf ist sofort benutzbar, sie geht aber nicht von selbst an"] = !a.$(".an-kamera").classList.contains("fehlt") && a.zeile().includes("Kamera erkannt") && !a.wunsch.some((o) => o.video);
      aus["… und „ohne Kamera“ verschwindet drüben"] = await bis(() => b.kachel("TestFahrer").querySelector(".an-ohne").hidden);
      a.$(".an-kamera").click();
      aus["… ein Klick, und das Bild kommt an"] = await bis(() => !b.$(".an-kachel:not(.eigen) video").hidden && a.zeile() === "");
      // Kamera im Gespräch abziehen und wieder anstecken
      await a.stecken("audioinput", "audiooutput");
      aus["Kamera abgezogen: Profilbild statt Standbild, mit Satz"] = (await bis(() => b.$(".an-kachel:not(.eigen) video").hidden && !b.kachel("TestFahrer").querySelector(".an-ohne").hidden)) && a.zeile().includes("abgezogen") && a.$(".an-kachel.eigen video").hidden;
      await a.stecken("audioinput", "audiooutput", "videoinput");
      aus["Nur gewackelt: Die Kamera kommt von selbst zurück"] = await bis(() => !b.$(".an-kachel:not(.eigen) video").hidden && a.zeile() === "");
      // Mikrofon wechseln, abziehen, wieder anstecken
      const vorher = a.netz()[0].pc.getTransceivers()[0].sender.track;
      await a.stecken("audioinput:2", "audiooutput", "videoinput");
      aus["Mikrofon abgezogen, ein anderes ist da: es übernimmt"] = (await bis(() => { const t = a.netz()[0].pc.getTransceivers()[0].sender.track; return t && t !== vorher && t.readyState === "live"; })) && a.toast().includes("Mikrofon gewechselt") && a.stand().stumm === false && (await b.hoert()) > 0;
      await a.stecken("audiooutput", "videoinput");
      aus["Kein Mikrofon mehr: man hört weiter zu, mit Satz"] = (await bis(() => a.zeile().includes("Mikrofon wurde abgezogen") && a.$(".an-mikro").classList.contains("fehlt"))) && (await a.hoert()) > 0;
      aus["Die andere Person sieht das Zuhör-Zeichen"] = await bis(() => b.kachel("TestFahrer").querySelector(".an-zeichen .fa-headphones"));
      await a.stecken("audioinput:2", "audiooutput", "videoinput");
      aus["Mikrofon wieder da: es geht von selbst weiter"] = (await bis(() => a.zeile() === "" && !a.$(".an-mikro").classList.contains("fehlt") && b.stand().liste.find((p) => p.id === ID(1)).ton)) && (await b.hoert()) > 0;
      aus["Die Verbindung stand die ganze Zeit"] = a.netz()[0].pc.connectionState === "connected" && window.__anrufZentrale.anrufe.length === 1;
      a.$(".an-weg").click();
      await bis(() => !a.stand() && !b.stand());
      // Weder Kamera noch Mikrofon
      await a.stecken("audiooutput");
      await warte(400);
      await b.rufen(true);
      await bis(() => a.ruf());
      aus["Schon beim Klingeln steht da, dass Annehmen geht"] = await bis(() => a.ruf()?.textContent.includes("keine Kamera angeschlossen. Annehmen geht trotzdem"));
      const fragen = a.wunsch.length;
      await a.druecken("Annehmen", a.ruf());
      aus["Ohne beides: verbunden, ohne Nachfrage, ohne Fehler"] = (await a.verbunden()) && (await b.verbunden()) && a.wunsch.length === fragen && !a.$(".toast-error, .toast.error");
      aus["Bild und Ton der anderen kommen an"] = (await bis(() => !a.$(".an-kachel:not(.eigen) video").hidden)) && (await a.hoert()) > 0;
      a.$(".an-reaktionen").click();
      a.$$(".an-emojis button")[6].click();
      aus["Reagieren geht trotzdem"] = await bis(() => b.kachel("TestFahrer").querySelector(".an-schwebt")?.textContent === "🔥");
      a.$(".an-mikro").click();
      await warte(300);
      aus["Mikrofon-Knopf erklärt sich"] = a.$(".an-mikro").title.includes("kein Mikrofon angeschlossen") && a.stand().stumm === true;
      await a.stecken("audiooutput", "audioinput");
      aus["Mikrofon angesteckt: bietet sich an, geht aber nicht von selbst an"] = a.stand().stumm === true && [...a.w.gsraAnruf._laufend().fehlt.mikro].length === 0;
      a.$(".an-mikro").click();
      aus["… ein Klick, und man wird gehört"] = (await bis(() => a.stand().stumm === false && b.stand().liste.find((p) => p.id === ID(1)).ton)) && (await b.hoert()) > 0;
      aus["Kein Schadcode ausgeführt"] = a.w.__boese === undefined && b.w.__boese === undefined;
    },
    async neu() {
      localStorage.setItem("gsra_anruf", JSON.stringify({ vorher: "nie", gewusst: true }));
      const a = await laden(1), b = await laden(2, "gruppe=mitglied");
      await a.chat("Rennteam");
      await b.chat("Rennteam");
      await bis(() => a.$$(".kn-kanal.raum").length);
      for (const s of [a, b]) { s.$$(".kn-kanal.raum")[0].click(); await bis(() => s.dialog()?.textContent.includes("Mitreden")); await s.druecken("Mitreden"); await bis(() => s.stand()?.id); }
      await a.verbunden();
      const kanal = () => b.w.gsraAnruf._netz();
      aus["Datenkanal steht"] = await bis(() => a.w.gsraAnruf._netz().kanalOffen(ID(2)) && kanal().kanalOffen(ID(1)));
      await warte(600); // späte Wegangaben vom Aufbau gehören nicht zu dem, was hier gezählt wird
      const meldungen = window.__anrufZentrale.signale;
      // Reaktionen
      a.$(".an-reaktionen").click();
      aus["Reaktionen klappen auf, mit Tastatur bedienbar"] = !a.$(".an-klappe-reaktionen").hidden && a.$$(".an-emojis button").length === 8 && a.d.activeElement === a.$(".an-emojis button") && a.$(".an-reaktionen").getAttribute("aria-expanded") === "true";
      a.$$(".an-emojis button")[7].click();
      aus["Reaktion schwebt auf beiden Seiten"] = Boolean(a.$(".an-kachel.eigen .an-schwebt")) && (await bis(() => b.kachel("TestFahrer").querySelector(".an-schwebt")?.textContent === "🏁"));
      aus["Vorlesehilfen erfahren es auch"] = await bis(() => b.$(".an-ansage").textContent === "TestFahrer: Zielflagge");
      a.$(".an-klappe-reaktionen").dispatchEvent(new a.w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      aus["Esc schließt und gibt den Fokus zurück"] = a.$(".an-klappe-reaktionen").hidden && a.d.activeElement === a.$(".an-reaktionen");
      a.d.documentElement.setAttribute("data-ruhig", "");
      await warte(400);
      a.taste("1", "Digit1");
      aus["Weniger Bewegung: das Emoji steht still"] = await bis(() => a.$(".an-kachel.eigen .an-schwebt.still")?.textContent === "👍" && a.w.getComputedStyle(a.$(".an-schwebt.still")).animationName === "none");
      a.d.documentElement.removeAttribute("data-ruhig");
      // Hand
      a.taste("h", "KeyH");
      aus["Hand heben: bleibt bei allen sichtbar"] = (await bis(() => !b.kachel("TestFahrer").querySelector(".an-hand").hidden)) && (await warte(3000), !b.kachel("TestFahrer").querySelector(".an-hand").hidden && !a.$(".an-kachel.eigen .an-hand").hidden);
      a.taste("h", "KeyH");
      aus["… bis sie gesenkt wird"] = await bis(() => b.kachel("TestFahrer").querySelector(".an-hand").hidden && a.$(".an-kachel.eigen .an-hand").hidden);
      // Chat im Raum
      a.$(".an-chat").click();
      aus["Raum-Chat sagt, dass nichts gespeichert wird"] = a.$(".an-raumchat") && !a.$(".an-raumchat").hidden && a.$(".an-raumchat").textContent.includes("Nichts wird gespeichert") && a.fenster().dataset.groesse === "gross";
      const schreiben = (s, t) => { const f = s.$(".an-raumchat textarea"); f.value = t; f.dispatchEvent(new s.w.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); }, boese = '<img src=x onerror="window.__boese=1"> Box diese Runde?', vorher = a.nachrichten().length;
      schreiben(a, boese);
      aus["Punkt am Chat-Knopf, solange er zu ist"] = await bis(() => b.$(".an-chat").classList.contains("neu") && b.$(".an-chat").getAttribute("aria-label").includes("neue Nachricht"));
      b.$(".an-chat").click();
      aus["Nachricht kommt direkt an, Schadcode bleibt Text"] = b.$(".an-raumtext span")?.textContent === boese && !b.$(".an-raumchat img") && b.w.__boese === undefined && !b.$(".an-chat").classList.contains("neu");
      aus["Nichts davon in der Datenbank"] = a.nachrichten().length === vorher && !a.nachrichten().some((m) => m.text?.includes("Box diese Runde"));
      schreiben(a, "   ");
      schreiben(a, "x".repeat(900));
      aus["Leeres geht nicht raus, Langes wird gekürzt"] = await bis(() => b.$$(".an-raumtext").length === 2 && b.$$(".an-raumtext span")[1].textContent.length === 500);
      for (let i = 0; i < 12; i++) schreiben(a, `Flut ${i}`);
      await warte(500);
      aus["Zu viel auf einmal wird gebremst, mit Hinweis"] = b.$$(".an-raumtext").length <= 8 && a.toast().includes("Etwas langsamer") && a.$(".an-raumchat textarea").value.startsWith("Flut");
      a.$(".an-raumchat textarea").value = "";
      // Fremde Daten: nur was genau passt, zählt
      const vorText = b.$$(".an-raumtext").length, vorFehler = b.w.__fehlerZahl ?? 0;
      b.w.addEventListener("error", () => { b.w.__fehlerZahl = (b.w.__fehlerZahl ?? 0) + 1; });
      await warte(1500);
      b.$$(".an-schwebt").forEach((x) => x.remove());
      for (const roh of ["", "{", "null", "[]", '{"a":"r","n":99}', '{"a":"r","n":"0"}', '{"a":"r","n":1.5}', '{"a":"h","o":"ja"}', '{"a":"s","k":1}', '{"a":"t","t":{"x":1}}', '{"a":"t","t":""}', '{"a":"ende"}', '{"__proto__":{"a":"t"}}', "x".repeat(5000)]) a.w.gsraAnruf._netz().sagen(roh);
      a.netz()[0].kanal?.send?.(new Uint8Array(64));
      await warte(400);
      aus["Unsinn über den Datenkanal wird übergangen"] = b.$$(".an-raumtext").length === vorText && !b.$(".an-schwebt") && b.kachel("TestFahrer").querySelector(".an-hand").hidden && (b.w.__fehlerZahl ?? 0) === vorFehler;
      for (let i = 0; i < 120; i++) a.w.gsraAnruf._netz().sagen('{"a":"r","n":2}');
      await warte(400);
      aus["Emoji-Flut: höchstens 12 je Kachel, der Anruf läuft"] = b.$$(".an-schwebt").length <= 12 && b.$$(".an-schwebt").length > 0 && a.netz()[0].pc.connectionState === "connected";
      aus["Alles davon ohne eine einzige Meldung an die Datenbank"] = window.__anrufZentrale.signale === meldungen || `${meldungen} → ${window.__anrufZentrale.signale}`;
      a.$(".an-chat").click();
      b.$(".an-chat").click();
      // Tastenkürzel
      a.taste("m", "KeyM");
      const stumm = await bis(() => a.stand().stumm);
      a.$("#messageInput").dispatchEvent(new a.w.KeyboardEvent("keydown", { key: "m", code: "KeyM", bubbles: true, composed: true }));
      await warte(100);
      aus["M schaltet stumm, beim Schreiben passiert nichts"] = stumm && a.stand().stumm === true;
      a.taste("m", "KeyM");
      await bis(() => !a.stand().stumm);
      a.taste("v", "KeyV");
      aus["V schaltet die Kamera"] = await bis(() => !b.$(".an-kachel:not(.eigen) video").hidden);
      a.taste("v", "KeyV");
      await bis(() => b.$(".an-kachel:not(.eigen) video").hidden);
      // Bildschirm mit Ton
      a.schirmMitTon = true;
      a.taste("b", "KeyB");
      aus["Bildschirm teilen nimmt den Ton mit"] = (await bis(() => b.$$("audio").length === 2)) && (await bis(async () => { let n = 0; (await b.netz()[0].pc.getStats()).forEach((r) => { if (r.type === "inbound-rtp" && r.kind === "audio" && r.mid === "3") n += r.totalAudioEnergy ?? 0; }); return n > 0; }));
      aus["Der eigene Tab bleibt dabei draußen"] = a.wunsch.some((o) => o.systemAudio === "include" && o.selfBrowserSurface === "exclude" && o.audio);
      a.taste("b", "KeyB");
      aus["Teilen beendet: der Ton dazu ist weg"] = await bis(() => b.$$("audio").length === 1 && !b.$(".an-kachel.schirm"));
      // Lautstärke bis 200 %
      b.$$(".an-kachel:not(.eigen) .an-mehr")[0].click();
      await bis(() => b.dialog()?.querySelector("input[type=range]"));
      const regler = b.dialog().querySelector("input[type=range]"), stellen = (n) => { regler.value = String(n); regler.dispatchEvent(new b.w.Event("input")); };
      stellen(200);
      aus["Bis 200 %: läuft durch den Verstärker"] = regler.max === "200" && b.$("audio").muted === true && JSON.parse(localStorage.getItem("gsra_anruf")).laut[ID(1)] === 2;
      stellen(100);
      aus["Zurück auf 100 %: wieder direkt"] = b.$("audio").muted === false && b.$("audio").volume === 1;
      b.zu();
      // Sprecher-Ansicht
      b.fenster().dataset.groesse === "klein" && b.$(".an-gross").click();
      b.$(".an-ansicht").click();
      aus["Sprecher-Ansicht: Wer spricht, steht groß"] = await bis(() => b.kachel("TestFahrer").classList.contains("vorn") && b.$(".an-kacheln").classList.contains("mit-vorn"));
      b.$(".an-ansicht").click();
      aus["Und zurück zum Raster"] = await bis(() => !b.$(".an-kachel.vorn"));
      // Verbindungsqualität in Worten
      const n = b.w.gsraAnruf._netz(), echt = n.messwert;
      n.messwert = async () => ({ weg: 900, schwanken: 120, verlustHer: 0.2, verlustHin: 0 });
      await b.w.gsraAnruf._guete(); await b.w.gsraAnruf._guete();
      aus["Schwache Verbindung: ein Satz ohne Zahlen, Zeichen an der Kachel"] = b.zeile().includes("Die Verbindung zu TestFahrer ist gerade schwach") && !/\d/.test(b.zeile()) && !b.kachel("TestFahrer").querySelector(".an-netz").hidden;
      n.messwert = echt;
      await b.w.gsraAnruf._guete(); await warte(300); await b.w.gsraAnruf._guete();
      aus["Wieder gut: der Satz geht von selbst"] = b.zeile() === "" && b.kachel("TestFahrer").querySelector(".an-netz").hidden;
      // Einstellungen mit Test
      const reden = b.w.gsraAnruf;
      a.w.gsraAnruf.einstellungen("mikrofon");
      await bis(() => a.dialog()?.querySelector(".an-pegel"));
      const wahl = (s, wert) => { const x = [...s.dialog().querySelectorAll("select")].find((y) => [...y.options].some((o) => o.value === wert)); x.value = wert; x.dispatchEvent(new s.w.Event("change")); };
      aus["Pegel schlägt aus"] = await bis(() => /scaleX\(0?\.[2-9]|scaleX\(1/.test(a.$(".an-pegel i").style.transform));
      // Sprechtaste
      wahl(a, "taste");
      a.zu();
      await warte(500);
      const still = await b.hoert();
      a.taste(" ", "Space");
      await warte(250);
      const laut = await b.hoert();
      a.taste(" ", "Space", "keyup");
      await warte(1200);
      const danach = await b.hoert();
      aus["Sprechtaste: nur beim Halten zu hören"] = (still < 1e-4 && laut > 0.01 && danach < 1e-4) || [still, laut, danach].map((x) => x.toFixed(5)).join(" ");
      a.$(".an-mikro").dispatchEvent(new a.w.PointerEvent("pointerdown", { bubbles: true }));
      await warte(250);
      const finger = await b.hoert(400);
      a.$(".an-mikro").dispatchEvent(new a.w.PointerEvent("pointerup", { bubbles: true }));
      aus["Sprechtaste auf dem Handy: Mikrofon-Knopf halten"] = finger > 0.005 || finger;
      // Sprachaktivierung: Der Testton ist etwa −3 dB laut, die Schwelle entscheidet
      a.w.gsraAnruf.einstellungen("mikrofon");
      await bis(() => a.dialog()?.querySelector(".an-pegel"));
      wahl(a, "stimme");
      await warte(900);
      const offenLaut = await b.hoert(), schwelle = a.dialog().querySelector(".an-schwelle input");
      aus["Sprachaktivierung: Sprechen kommt durch"] = (!a.dialog().querySelector(".an-schwelle").hidden && offenLaut > 0.01) || offenLaut;
      a.spuren.filter((t) => t.kind === "audio").forEach((t) => (t.enabled = false));
      await warte(900);
      const stille = await b.hoert();
      a.spuren.filter((t) => t.kind === "audio").forEach((t) => (t.enabled = true));
      aus["… Stille nicht"] = stille < 1e-4 || stille;
      schwelle.value = "-15"; schwelle.dispatchEvent(new a.w.Event("input"));
      aus["Schwelle lässt sich einstellen und wird gemerkt"] = JSON.parse(localStorage.getItem("gsra_anruf")).schwelle === -15 && a.dialog().querySelector(".an-schwelle output").textContent === "laut";
      wahl(a, "offen");
      // Klingeltöne
      a.$$(".gr-reiter button", a.dialog())[2].click();
      aus["Sechs Klingeltöne zur Wahl, je einzeln und für Gruppen anzuhören"] = a.$$(".an-ton-wahl").length === 6 && a.$$(".an-hoeren").length === 12;
      a.$$(".an-ton-wahl")[3].click();
      aus["Auswahl bleibt auf dem Gerät"] = JSON.parse(localStorage.getItem("gsra_anruf")).melodie === a.$$(".an-ton-wahl")[3].dataset.ton && a.$$('.an-ton-wahl[aria-checked="true"]').length === 1;
      const k = await a.w.eval('import("/src/klaenge")').catch(() => null);
      a.$$(".an-hoeren")[0].click();
      aus["Vorhören spielt und lässt sich stoppen"] = a.$$(".an-hoeren.an").length === 1 && (!k || (await bis(() => k._laeuft().probe, 4000)));
      a.$$(".an-hoeren")[0].click();
      aus["… gestoppt"] = await bis(() => a.$$(".an-hoeren.an").length === 0);
      const l = [...a.dialog().querySelectorAll("input[type=range]")].pop();
      l.value = "35"; l.dispatchEvent(new a.w.Event("input"));
      aus["Lautstärke der Klänge wird gemerkt"] = JSON.parse(localStorage.getItem("gsra_anruf")).klangLaut === 0.35;
      a.$$(".gr-reiter button", a.dialog())[1].click();
      await a.druecken("Kamera testen");
      aus["Kamera-Vorschau nur für mich"] = (await bis(() => !a.$(".an-vorschau").hidden)) && a.stand().liste.find((p) => p.id === ID(1)).bild === false;
      const bilder = a.gestoppt.filter((x) => x === "bild").length;
      a.zu();
      aus["Fenster zu: Vorschau-Kamera ist aus"] = a.gestoppt.filter((x) => x === "bild").length === bilder + 1 && Boolean(reden);
      aus["Kein Schadcode ausgeführt"] = a.w.__boese === undefined && b.w.__boese === undefined;
    },
    async zweit() {
      localStorage.setItem("gsra_anruf", JSON.stringify({ vorher: "nie", gewusst: true }));
      const a = await laden(1, "", 1000, 0), b = await laden(2), c = await laden(3, "gruppe=mitglied", 640, 1300);
      await a.chat("Lena");
      await b.chat("TestFahrer");
      await c.chat("Rennteam");
      // Ablehnen mit Nachricht
      await b.rufen(false);
      await bis(() => a.ruf());
      a.$(".an-kurz-auf").click();
      aus["Fertige Antworten zum Ablehnen"] = !a.$(".an-kurz-liste").hidden && a.$(".an-kurz-liste").textContent.includes("Bin gerade im Rennen, melde mich gleich.") && a.$(".an-kurz-auf").getAttribute("aria-expanded") === "true";
      a.$(".an-kurz-liste button").click();
      aus["Ein Klick: abgelehnt, die Nachricht steht im Chat"] = (await bis(() => !b.stand())) && (await bis(() => a.nachrichten().some((m) => m.text === "Bin gerade im Rennen, melde mich gleich." && m.sender_id === ID(1) && m.chat_id === ID(102))));
      aus["Danach: noch einmal anrufen oder Sprachnachricht"] = await bis(() => b.$(".an-danach")?.textContent.includes("abgelehnt") && b.$(".an-danach").textContent.includes("Noch einmal") && b.$(".an-danach").textContent.includes("Sprachnachricht"));
      await warte(300);
      await b.druecken("Noch einmal", b.$(".an-danach"));
      aus["Noch einmal anrufen mit einem Klick"] = (await bis(() => a.ruf())) && !b.$(".an-danach");
      await a.druecken("Annehmen", a.ruf());
      await a.verbunden(); await b.verbunden();
      // Chat neben dem großen Fenster
      a.$(".an-gross").click();
      a.$(".an-chat").click();
      await warte(500);
      await bis(() => !a.$(".toast"), 7000); // die Meldung vom Ablehnen liegt sonst noch über dem Textfeld
      const f = a.fenster().getBoundingClientRect(), feld = a.$("#messageInput").getBoundingClientRect();
      aus["Großes Fenster und Chat liegen nebeneinander"] = (a.d.body.classList.contains("an-neben") && f.width > 400 && feld.width > 120 && (feld.left >= f.right - 1 || feld.top >= f.bottom - 1) && feld.right <= 1001 && a.d.elementFromPoint(feld.left + feld.width / 2, feld.top + feld.height / 2)?.id === "messageInput") || JSON.stringify([f, feld, a.d.elementFromPoint(feld.left + feld.width / 2, feld.top + feld.height / 2)?.outerHTML.slice(0, 160)]);
      a.$("#messageInput").value = "Ich schreibe mitten im Anruf";
      a.$("#messageInput").dispatchEvent(new a.w.Event("input", { bubbles: true }));
      a.$("#messageInput").dispatchEvent(new a.w.KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true }));
      aus["Es ist der echte Chat: die Nachricht wird gespeichert"] = await bis(() => a.nachrichten().some((m) => m.text === "Ich schreibe mitten im Anruf" && m.chat_id === ID(102)));
      a.$(".an-chat").click();
      aus["Chat wieder zu: alles wie vorher"] = !a.d.body.classList.contains("an-neben") && a.fenster().getBoundingClientRect().width > 900;
      // Zweiter Anruf mitten im Gespräch
      await c.rufen(false);
      aus["Zweiter Anruf klopft an, der erste läuft weiter"] = (await bis(() => a.ruf()?.textContent.includes("Rennteam"))) && a.stand().chat === ID(102) && a.netz()[0].pc.connectionState === "connected";
      aus["Es steht da, was beim Annehmen passiert"] = a.ruf().textContent.includes("endet dein jetziger Anruf") && [...a.ruf().querySelectorAll("button")].some((x) => x.textContent.trim() === "Wechseln");
      await a.druecken("Ablehnen", a.ruf());
      aus["Ablehnen: der erste Anruf merkt nichts"] = !a.ruf() && a.stand().chat === ID(102);
      if (b.ruf()) await b.druecken("Ablehnen", b.ruf());
      c.$(".an-weg").click();
      await bis(() => !c.stand());
      await warte(400);
      await c.rufen(false);
      await bis(() => a.ruf());
      await a.druecken("Wechseln", a.ruf());
      aus["Wechseln: der alte Anruf endet, der neue steht"] = (await bis(() => a.stand()?.chat === ID(103) && a.netz()[0]?.pc.connectionState === "connected", 9000)) && (await bis(() => !b.stand() || b.stand().chat !== ID(102)));
      if (b.ruf()) await b.druecken("Ablehnen", b.ruf());
      // Weitere dazuholen (SQL 086)
      window.__anrufZentrale.ohne086 = true;
      a.$(".an-menue").click();
      await warte(300);
      aus["Ohne SQL 086: „Weitere anrufen“ erscheint nicht"] = a.$(".an-holen").hidden && !a.$(".an-optionen").hidden;
      a.$(".an-menue").click();
      window.__anrufZentrale.ohne086 = false;
      c.$(".an-menue").click();
      aus["Mit SQL 086 schon"] = await bis(() => !c.$(".an-holen").hidden);
      c.$(".an-holen").click();
      await bis(() => c.dialog()?.querySelector(".an-raumperson"));
      aus["Nur wer noch fehlt, Schadcode im Namen bleibt Text"] = c.dialog().querySelectorAll(".an-raumperson").length === 1 && c.dialog().textContent.includes("Lena <img") && !c.dialog().querySelector("img[src=x]");
      await c.druecken("Anrufen", c.dialog().querySelector(".an-raumperson"));
      aus["Dort klingelt es"] = (await bis(() => b.ruf()?.textContent.includes("Rennteam"))) && c.dialog().textContent.includes("Klingelt");
      c.zu();
      await b.druecken("Annehmen", b.ruf());
      aus["Zu dritt im Gruppenanruf, jeder mit jedem"] = await bis(() => [a, b, c].every((s) => s.stand()?.liste.length === 3 && s.netz().length === 2 && s.netz().every((p) => p.pc.connectionState === "connected")), 12000);
      // Eigenes kleines Fenster (im Rahmen nachgestellt, das echte geht nur in einem ganzen Tab)
      const klein = a.d.createElement("iframe");
      klein.style.cssText = "position:fixed;right:8px;top:8px;width:360px;height:300px;z-index:99999";
      a.d.body.append(klein);
      Object.defineProperty(a.w, "documentPictureInPicture", { configurable: true, value: { requestWindow: async () => { klein.contentWindow.close = () => klein.contentWindow.dispatchEvent(new klein.contentWindow.Event("pagehide")); return klein.contentWindow; } } });
      a.$(".an-menue").click();
      aus["Kleines Fenster steht unter „Mehr“"] = !a.$(".an-pip").hidden;
      a.$(".an-pip").click();
      aus["Das Anruf-Fenster zieht um und bleibt bedienbar"] = await bis(() => { const x = klein.contentDocument.querySelector("#anrufFenster"); return x?.dataset.groesse === "pip" && !a.fenster() && x.querySelectorAll(".an-kachel").length === 3; });
      klein.contentDocument.querySelector(".an-mikro").click();
      aus["Stumm schalten geht von dort"] = await bis(() => a.stand().stumm === true);
      klein.contentWindow.close();
      aus["Geschlossen: das Fenster ist wieder in der Seite"] = await bis(() => a.fenster()?.dataset.groesse !== "pip" && a.$$(".an-kachel").length === 3);
      klein.remove();
      for (const s of [a, b, c]) { s.$(".an-weg")?.click(); await warte(150); }
      aus["Alles beendet, nichts bleibt offen"] = await bis(() => [a, b, c].every((s) => !s.stand() && !s.fenster() && !s.$$("audio").length && !s.d.body.classList.contains("an-neben")));
      aus["Kein Schadcode ausgeführt"] = [a, b, c].every((s) => s.w.__boese === undefined);
    },
    async mitteilung() {
      localStorage.setItem("gsra_anruf", JSON.stringify({ vorher: "nie", gewusst: true }));
      const b = await laden(2);
      await b.chat("TestFahrer");
      await b.rufen(true);
      await bis(() => b.stand()?.id);
      let a = await laden(1, `chat=${ID(102)}&anruf=1&annehmen=1`);
      aus["Seite neu geöffnet: Der Klingel-Dialog ist da, mit Name und Videoanruf"] = await bis(() => a.ruf()?.textContent.includes("Lena <img") && a.ruf().textContent.includes("Videoanruf") && !a.$(".an-ruf img"), 9000);
      aus["„Annehmen“ ist hervorgehoben und mit der Eingabetaste erreichbar"] = await bis(() => a.ruf().classList.contains("hervor") && a.d.activeElement === a.$(".an-ruf .an-taste.an"));
      await warte(500);
      aus["Nichts geht von selbst an"] = a.wunsch.length === 0 && !a.stand();
      aus["Die Adresse ist aufgeräumt"] = !/anruf|annehmen/.test(a.w.location.search) || a.w.location.search;
      await a.druecken("Annehmen", a.ruf());
      aus["Ein Tipp, und das Gespräch steht"] = (await a.verbunden()) && (await b.verbunden());
      const post = (s, ziel) => s.w.navigator.serviceWorker.dispatchEvent(new s.w.MessageEvent("message", { data: { gsra: "mitteilung", ziel } }));
      if (a.w.navigator.serviceWorker) {
        a.$(".an-gross").click();
        post(a, `/messenger.html?chat=${ID(102)}&anruf=1`);
        aus["Schon in diesem Anruf: nur das Fenster kommt nach vorn"] = await bis(() => a.fenster().dataset.groesse === "gross" && !a.ruf());
        b.$(".an-weg").click();
        await bis(() => !a.stand() && !b.stand());
        await warte(300);
        post(a, `/messenger.html?chat=${ID(102)}&anruf=1`);
        aus["Der Anruf ist vorbei: kurzer Hinweis, kein Klingeln"] = await bis(() => a.toast().includes("Der Anruf ist schon vorbei") && !a.ruf());
        // Gruppenanruf, Messenger war offen
        await b.chat("Rennteam");
        await b.rufen(false);
        await bis(() => a.ruf());
        post(a, `/messenger.html?chat=${ID(103)}&anruf=1&annehmen=1`);
        aus["Klingelt es schon, wird nur hervorgehoben (kein zweiter Dialog)"] = await bis(() => a.$$(".an-ruf").length === 1 && a.ruf().classList.contains("hervor"));
        a.w.gsraAnruf.tat("ablehnen");
        await warte(200);
        post(a, `/messenger.html?chat=${ID(103)}&anruf=1`);
        aus["Gruppenanruf aus der Mitteilung ohne Neuladen, mit Gruppenname"] = await bis(() => a.ruf()?.textContent.includes("Rennteam") && a.ruf().textContent.includes("startet einen Sprachanruf") && !a.ruf().classList.contains("hervor"), 9000);
        a.w.gsraAnruf.tat("ablehnen");
        for (const z of [`https://boese.example/messenger.html?chat=${ID(103)}&anruf=1`, "/messenger.html?chat=<img src=x>&anruf=1", `/messenger.html?chat=${ID(103)}`, "http://["]) post(a, z);
        a.w.navigator.serviceWorker.dispatchEvent(new a.w.MessageEvent("message", { data: { gsra: "mitteilung", ziel: { x: 1 } } }));
        await warte(500);
        aus["Fremde oder kaputte Ziele bewirken nichts"] = !a.ruf() && a.w.__boese === undefined;
      }
      // In der App klingelt die App selbst: Der Titel sagt ihr, mit welchem Klingelton und wie laut
      const merken = (neu) => localStorage.setItem("gsra_anruf", JSON.stringify({ vorher: "nie", gewusst: true, ...neu })), titel = () => JSON.parse(a.d.title.slice("gsra-anruf:".length));
      const klingelt = async () => { b.stand() && b.$(".an-weg").click(); await bis(() => !b.stand() && !a.ruf()); await warte(300); await b.rufen(false); await bis(() => a.ruf()); await warte(100); };
      a.w.gsraAppKann = ["anruf"];
      await b.chat("TestFahrer");
      merken({ melodie: "nacht", klangLaut: 0.5 });
      await klingelt();
      aus["App: Titel mit Klingelton und Lautstärke, unter 1.200 Zeichen"] = (a.d.title.startsWith("gsra-anruf:{") && titel().art === "klingelt" && titel().melodie === "nacht" && titel().laut === 0.5 && a.d.title.length < 1200) || a.d.title;
      merken({ melodie: '"><img src=x onerror="window.__boese=1">', klangLaut: "laut" });
      await klingelt();
      aus["App: Unbekannter Klingelton wird leer, unlesbare Lautstärke null"] = (titel().melodie === "" && titel().laut === null) || a.d.title;
      a.w.gsraAnruf.tat("ablehnen");
      await bis(() => !a.ruf());
      aus["Kein Schadcode ausgeführt"] = a.w.__boese === undefined && b.w.__boese === undefined;
    },
    async umweg() {
      localStorage.setItem("gsra_anruf", JSON.stringify({ vorher: "nie", gewusst: true }));
      const a = await laden(1), b = await laden(2), z = window.__anrufZentrale, namen = { 1: [], 2: [] };
      const stand = async () => (await fetch("/vermittler-stand.json")).json(), summe = async (wer) => { const s = await stand(); return namen[wer].reduce((n, x) => n + s[x].vonGeraet, 0); };
      let gueltig = 600, laut = null;
      z.vermittler = { noch: 2, verbergen: true, zugang: async (wer) => { const w = wer === ID(1) ? 1 : 2, d = await (await fetch(`/vermittler.json?gueltig=${gueltig}`)).json(); namen[w].push(d.name); return { iceServers: d.iceServers, bild: z.vermittler.noch === 2, gueltig: laut ?? gueltig }; } };
      const tonFliesst = async (s) => { const zahl = async () => { let n = 0; (await s.netz()[0].pc.getStats()).forEach((r) => { if (r.type === "inbound-rtp" && r.kind === "audio") n += r.packetsReceived; }); return n; }, vorher = await zahl(); return bis(async () => (await zahl()) > vorher + 10, 5000); };
      const bitrate = (s, i) => s.netz()[0].pc.getTransceivers()[i].sender.getParameters().encodings[0].maxBitrate;
      const video = (s) => s.$$(".an-kachel:not(.eigen) video")[0];
      // Die Obergrenze zeigt sich nur, wenn die andere Seite das Bild groß haben will
      const gross = (s, an) => s.w.gsraAnruf._netz().wunsch(ID(an), { kamera: 1080, schirm: 1080 });
      const meldenLassen = (s, mb) => { const n = s.w.gsraAnruf._netz(), echt = n.messen; n.messen = async () => { n.messen = echt; await echt(); return mb; }; s.$(".an-mikro").click(); };
      const anrufen = async () => { await warte(400); a.$$("#chatActions .an-start")[0].click(); await bis(() => b.ruf()); await b.druecken("Annehmen", b.ruf()); return (await a.verbunden()) && (await b.verbunden()); };
      const auflegen = async () => { a.$(".an-weg").click(); return bis(() => !a.stand() && !b.stand()); };
      await a.chat("Lena");
      await b.chat("TestFahrer");
      sessionStorage.setItem("attrappe-abo", "pole"); // gilt für alle, die danach beitreten

      // Adressen verborgen: alles läuft über den Vermittler
      aus["Verbindung über den Vermittler steht"] = await anrufen();
      aus["Beide Seiten erkennen den Umweg"] = await bis(() => a.netz()[0].umweg && b.netz()[0].umweg);
      aus["Keine eigene Adresse verraten"] = [a, b].every((s) => { const sdp = s.netz()[0].pc.localDescription.sdp; return !/typ (host|srflx)/.test(sdp) && /typ relay/.test(sdp); });
      aus["Ton kommt an"] = (await tonFliesst(a)) && (await tonFliesst(b));
      a.$(".an-kamera").click();
      aus["Kamera kommt an"] = await bis(async () => { let n = 0; (await b.netz()[0].pc.getStats()).forEach((r) => { if (r.type === "inbound-rtp" && r.kind === "video") n += r.framesDecoded ?? 0; }); return n > 5 && !video(b).hidden; }, 9000);
      aus["Mit Abo über den Umweg: Kamera 900 kbit/s, Bildschirm 2,5 Mbit/s"] = (await bis(() => { gross(a, 2); return bitrate(a, 1) === 900_000 && bitrate(a, 2) === 2_500_000; })) || `${bitrate(a, 1)} ${bitrate(a, 2)}`;
      // Zählt die Seite dasselbe wie der Vermittler?
      const vor = await summe(1), erst = await a.w.gsraAnruf._netz().messen();
      await warte(3000);
      const mb = await a.w.gsraAnruf._netz().messen(), echt = ((await summe(1)) - vor) / 1e6;
      aus["Gezählt wird, was wirklich über den Vermittler läuft"] = (erst > 0 && mb > 0.05 && Math.abs(mb / echt - 1) < 0.15) || `Seite ${mb.toFixed(3)} MB, Vermittler ${echt.toFixed(3)} MB`;

      // Rahmen fast leer: nur noch Ton
      z.vermittler.noch = 1;
      meldenLassen(a, 6);
      aus["Verbrauch wird gemeldet"] = await bis(() => z.gemeldet?.some((m) => m.wer === ID(1) && m.mb >= 6 && m.mb < 9));
      aus["Danach nur noch Ton: das Gesicht statt eines stehenden Bildes"] = await bis(() => b.netz()[0].ohneBild === true && video(b).hidden && !a.netz()[0].pc.getTransceivers()[1].sender.track);
      aus["Wer sendet, erfährt es einmal – ohne Zahlen"] = await bis(() => a.toast().includes("Dein Bild kommt gerade nicht an") && !/\d+ ?(MB|GB)/.test(a.toast()));
      a.$(".an-mikro").click();
      aus["Der Ton läuft weiter"] = (await tonFliesst(b)) && (await tonFliesst(a));
      aus["Die eigene Vorschau bleibt"] = !a.$(".an-kachel.eigen video").hidden;
      z.vermittler.noch = 2;
      meldenLassen(a, 6);
      aus["Wieder Platz: das Bild ist zurück"] = await bis(() => b.netz()[0].ohneBild === false && !video(b).hidden && Boolean(a.netz()[0].pc.getTransceivers()[1].sender.track));
      if (stehen) return;
      aus["Auflegen klappt"] = await auflegen();
      aus["Zugangsdaten nur einmal geholt"] = (namen[1].length === 1 && namen[2].length === 1) || `${namen[1].length} ${namen[2].length}`;

      // Zugangsdaten laufen im Gespräch ab: rechtzeitig erneuert, nichts reißt ab
      sessionStorage.setItem("attrappe-abo", "paddock");
      namen[1].length = namen[2].length = 0;
      gueltig = 7; laut = 5;
      const steht = anrufen();
      await bis(() => namen[1].length && namen[2].length, 9000);
      gueltig = 600; laut = 10800;
      const verbunden = await steht, alt = [namen[1][0], namen[2][0]];
      aus["Neue Zugangsdaten kommen von selbst"] = verbunden && (await bis(() => namen[1].length === 2 && namen[2].length === 2, 8000));
      aus["Kostenlos über den Umweg: Kamera 300 kbit/s"] = (await bis(() => { gross(a, 2); return bitrate(a, 1) === 300_000; })) || bitrate(a, 1);
      await warte(8500);
      const s2 = await stand();
      aus["Nach dem Ablauf der alten läuft das Gespräch weiter"] = [a, b].every((s) => s.stand() && s.netz()[0].pc.connectionState === "connected") && (await tonFliesst(a)) && (await tonFliesst(b));
      aus["… und zwar über die neuen"] = ([namen[1][1], namen[2][1]].every((n) => s2[n].vonGeraet > 5000) && alt.every((n) => s2[n].zuteilungen > 0) && namen[1].length === 2) || JSON.stringify([...namen[1], ...namen[2]].map((n) => s2[n]));
      await auflegen();

      // Normale Gruppe: Der Vermittler steht bereit, wird aber nur benutzt, wenn es nötig ist
      z.vermittler.verbergen = false;
      z.gemeldet = [];
      await anrufen();
      await warte(1800);
      gross(a, 2);
      await warte(200);
      aus["Direkt geht vor: kein Umweg, volle Bildqualität, nichts gezählt"] = (!a.netz()[0].umweg && bitrate(a, 1) >= 1_400_000 && (await a.w.gsraAnruf._netz().messen()) < 0.01) || `${a.netz()[0].umweg} ${bitrate(a, 1)}`;
      await auflegen();

      // Rahmen aufgebraucht: direkte Anrufe gehen weiter, öffentliche Gruppen sagen freundlich ab
      z.vermittler.noch = 0;
      aus["Rahmen leer: direkte Anrufe gehen immer"] = (await anrufen()) && (await tonFliesst(a));
      await auflegen();
      z.vermittler.verbergen = true;
      await warte(400);
      a.$$("#chatActions .an-start")[0].click();
      aus["Öffentlich ohne Vermittler: verständlich abgesagt, Mikrofon aus"] = await bis(() => !a.stand() && a.toast().includes("In privaten Gruppen und mit Freunden") && a.$$("audio").length === 0);
      aus["Direkte Anrufe melden nichts"] = z.gemeldet.length === 0 || JSON.stringify(z.gemeldet);
      aus["Kein Schadcode ausgeführt"] = a.w.__boese === undefined && b.w.__boese === undefined;
    },
    async rand() {
      localStorage.setItem("gsra_anruf", JSON.stringify({ vorher: "nie", gewusst: true }));
      let a = await laden(1, "ohne081=1");
      await a.chat("Lena");
      await warte(400);
      aus["Ohne SQL 081: keine Knöpfe, kein Fehler"] = !a.$$("#chatActions .an-start").some((x) => x.style.display !== "none") && !a.w.gsraAnruf.bereit();
      weg();
      a = await laden(1);
      const b = await laden(2);
      await a.chat("GSRA Official");
      aus["Offizielles Forum: keine Anrufe"] = !a.$$("#chatActions .an-start").some((x) => x.style.display !== "none");
      await a.chat("Lena");
      await b.chat("TestFahrer");
      a.mikro = false;
      a.$$("#chatActions .an-start")[0].click();
      await bis(() => b.ruf());
      aus["Ohne Mikrofon: Hinweis, Anruf geht trotzdem"] = a.stand()?.stumm === true;
      // Bei der zweiten Person ist der Name der ersten harmlos, umgekehrt enthält er Schadcode
      a.$(".an-weg").click();
      await bis(() => !a.stand());
      await warte(200);
      b.$$("#chatActions .an-start")[0].click();
      await bis(() => a.ruf());
      aus["Name mit Schadcode bleibt Text"] = a.ruf().textContent.includes("Lena <img") && !a.$(".an-ruf img") && a.w.__boese === undefined;
      a.mikro = true;
      await a.druecken("Annehmen", a.ruf());
      aus["Annehmen klappt"] = (await a.verbunden()) && (await b.verbunden());
      // Gefälschte und veraltete Meldungen
      const k = [...a.w.__attrappe.kanaele].find((x) => x.topic.startsWith("person:")), schicken = (p) => k.hoert.forEach(([, , f]) => f({ payload: p }));
      for (const p of [null, {}, { art: "stand", anruf: a.stand().id, liste: "x" }, { art: "stand", anruf: "falsch", liste: [] }, { art: "signal", anruf: a.stand().id, von: ID(2), sitzung: "falsch", daten: { antwort: "kaputt" } }, { art: "ende", anruf: "falsch" }]) schicken(p);
      await warte(300);
      aus["Kaputte Meldungen stören nicht"] = Boolean(a.stand()) && a.stand().liste.length === 2;
      // Verbindung bricht ab: sie baut sich selbst wieder auf
      a.netz()[0].pc.close();
      a.w.gsraAnruf._netz().abgleichen([]);
      a.w.gsraAnruf._netz().abgleichen(a.stand().liste);
      aus["Nach einem Abbruch verbindet es sich von selbst neu"] = await bis(() => a.netz()[0]?.pc.connectionState === "connected" && a.netz()[0].lage === "verbunden", 24000);
      // Fenster schließen meldet ab
      b.w.dispatchEvent(new b.w.Event("pagehide"));
      aus["Seite geschlossen: der andere bleibt nicht hängen"] = await bis(() => !a.stand());
      await warte(300);
      // Voller Raum
      window.__anrufZentrale.personen = 0;
      await a.chat("Rennteam");
      await bis(() => a.$$(".kn-kanal.raum").length);
      a.$$(".kn-kanal.raum")[0].click();
      await bis(() => a.dialog()?.textContent.includes("Mitreden"));
      await a.druecken("Mitreden");
      aus["Voller Raum: verständliche Meldung, Mikrofon wieder aus"] = (await bis(() => !a.stand() && !a.fenster())) && a.gestoppt.filter((x) => x === "ton").length >= 1;
      aus["Kein Schadcode ausgeführt"] = a.w.__boese === undefined && b.w.__boese === undefined;
    },
  };
  const beginn = Date.now();
  let fehler = "";
  try { await (szene ? szene({ laden, bis, warte, ID, aus }) : teile[nur]()); } catch (e) { fehler = String(e?.stack ?? e).slice(0, 500); }
  if (!stehen) { weg(); localStorage.removeItem("gsra_anruf"); }
  const schlecht = Object.entries(aus).filter(([, v]) => v !== true);
  return { teil: nur, gut: Object.keys(aus).length - schlecht.length, von: Object.keys(aus).length, schlecht, fehler, sekunden: Math.round((Date.now() - beginn) / 1000) };
};
