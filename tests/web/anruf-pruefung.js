// Prüft im Browser (Mock-Server) Anrufe und Sprachräume (SQL 081). Zwei Rahmen nebeneinander sind zwei Personen, die sich
// über echte Direktverbindungen anrufen; Mikrofon, Kamera und Bildschirm sind künstliche Ströme.
//   await anrufPruefung("einzel")   klingeln, annehmen, Ton, Kamera, Bildschirm, stumm, auflegen, ablehnen, verpassen
//   await anrufPruefung("gruppe")   Gruppenanruf, Sprachräume, nur zuhören, entfernen, Raum anlegen
//   await anrufPruefung("rand")     ohne SQL 081, ohne Mikrofon, Forum, Abbrechen, voller Raum, Schadcode
"use strict";

window.anrufPruefung = async function (nur, { stehen = false } = {}) {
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
    const s = { w, d, $, $$, f, gestoppt: [], wunsch: [], mikro: true };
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
    md.getUserMedia = async (o) => { s.wunsch.push(o); if (o.audio && !s.mikro) throw new w.DOMException("Nein", "NotAllowedError"); return o.audio ? ton() : bild(ich === 1 ? "#0055ff" : "#a02060"); };
    md.getDisplayMedia = async (o) => { s.wunsch.push(o); return bild("#1c6b3a", 1280, 720); };
    Object.assign(s, {
      dialog: () => $$(".gsra-dialog").pop(), ruf: () => $(".an-ruf"), fenster: () => $("#anrufFenster"), lage: () => $("#anrufFenster .an-lage")?.textContent ?? "",
      stand: () => w.gsraAnruf.laeuft(), nachrichten: () => w.__attrappe.tabellen.messages,
      chat: async (text) => { await bis(() => $$(".wa-chat-item").length >= 3); $$(".wa-chat-item").find((e) => e.textContent.includes(text)).click(); await bis(() => w.gsraAnruf?.bereit() || mehr.includes("ohne081=1")); await warte(300); },
      druecken: async (text, wo) => { $$("button", wo ?? s.dialog()).find((b) => b.textContent.trim().startsWith(text)).click(); await warte(120); },
      netz: () => [...(w.gsraAnruf._netz()?._paare.values() ?? [])],
      verbunden: () => bis(() => s.netz().length && s.netz().every((p) => p.pc.connectionState === "connected"), 9000),
      toast: () => $$(".toast, .gsra-toast, [class*=toast]").map((e) => e.textContent).join(" | "),
      hinweis: async () => { if (await bis(() => s.dialog()?.textContent.includes("ersten Anruf"), 700)) await s.druecken("Verstanden"); },
    });
    return s;
  };
  const weg = () => { while (rahmen.length) { const f = rahmen.pop(); f.contentWindow.onbeforeunload = null; f.remove(); } window.__anrufZentrale = undefined; };

  const teile = {
    async einzel() {
      localStorage.removeItem("gsra_anruf");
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
      aus["Kostenlos: Kamera mit 360 Zeilen"] = a.wunsch.some((o) => o.video?.height?.ideal === 360);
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
      aus["Einstellungen sagen, was sichtbar ist"] = a.dialog().textContent.includes("IP-Adresse") && a.dialog().textContent.includes("360p");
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
    async gruppe() {
      localStorage.setItem("gsra_anruf", JSON.stringify({ gewusst: true }));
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
    async rand() {
      localStorage.setItem("gsra_anruf", JSON.stringify({ gewusst: true }));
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
  try { await teile[nur](); } catch (e) { fehler = String(e?.stack ?? e).slice(0, 500); }
  if (!stehen) { weg(); localStorage.removeItem("gsra_anruf"); }
  const schlecht = Object.entries(aus).filter(([, v]) => v !== true);
  return { teil: nur, gut: Object.keys(aus).length - schlecht.length, von: Object.keys(aus).length, schlecht, fehler, sekunden: Math.round((Date.now() - beginn) / 1000) };
};
