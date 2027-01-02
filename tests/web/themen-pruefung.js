// Prüft im Browser (Mock-Server) Themen und Termine im Messenger (SQL 093).
//   await themenPruefung("themen")   öffnen, schreiben, zurück, Zähler, Live, Springen, Kanalwechsel
//   await themenPruefung("termine")  Karte, zusagen, anlegen, ändern, absagen, Liste, Kalenderdatei
//   await themenPruefung("standort") eigener Standort, ungefähr, Ortssuche, gesperrt, Karte
//   await themenPruefung("live")     Live-Standort teilen, mitlaufen, ansehen, beenden
//   await themenPruefung("anruf")    Termin als Anruf oder Sprachraum, Vorschlag aus dem Text, Startmeldung, Kalender
//   await themenPruefung("rand")     ohne SQL 093, nur lesen, Handy-Breite, Schadcode
"use strict";
window.themenPruefung = async function (nur, { stehen = false } = {}) {
  const warte = (ms) => new Promise((r) => setTimeout(r, ms)), aus = {}, ID = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, K = ID(103);
  const bis = async (f, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await warte(40); } return false; };
  let rahmen = null;
  const laden = async (mehr = "", breite = 1100) => {
    rahmen?.remove();
    rahmen = Object.assign(document.createElement("iframe"), { style: `position:fixed;left:0;top:0;width:${breite}px;height:850px;z-index:99999;background:#000;border:0` });
    document.body.append(rahmen);
    rahmen.src = `messenger.html?${new URLSearchParams({ als: "mitglied", langsam: "0", alt: "0", ohne079: "0", ohne085: "0", ohne091: "0", ohne093: "0", raum: "0", gruppe: "gruender", ...Object.fromEntries(new URLSearchParams(mehr)), n: Date.now() })}`;
    await new Promise((r) => (rahmen.onload = r));
    const w = rahmen.contentWindow, d = rahmen.contentDocument, $ = (a, wo = d) => wo.querySelector(a), $$ = (a, wo = d) => [...wo.querySelectorAll(a)];
    w.requestAnimationFrame = (g) => w.setTimeout(() => g(performance.now()), 0);
    await bis(() => $$(".wa-chat-item").length >= 3 && w.gsraGruppen && w.gsraChatExtras && w.gsraLesen);
    $$(".wa-chat-item").find((x) => x.textContent.includes("Rennteam")).click();
    await bis(() => w.gsraGruppen.gueltig(K) && $$("#chatMessages .message-bubble").length > 2);
    await warte(300);
    const s = { w, d, $, $$, dialog: () => $$(".gsra-dialog").pop(), blasen: () => $$("#chatMessages .message-bubble"), leiste: () => $("#themenLeiste"),
      knopf: (text, wo) => $$("button", wo ?? s.dialog()).find((x) => x.textContent.trim().startsWith(text)),
      druecken: async (text, wo) => { const b = s.knopf(text, wo); if (!b) throw new Error(`Knopf „${text}“ fehlt`); b.click(); await warte(150); },
      schreiben: async (text) => { const f = $("#messageInput"); f.value = text; f.dispatchEvent(new w.Event("input", { bubbles: true })); $("#sendBtn").click(); return bis(() => s.blasen().some((b) => b.textContent.includes(text))); },
      nachrichten: () => w.__attrappe.tabellen.messages };
    return s;
  };
  const teile = {
    async themen() {
      let s = await laden();
      const wurzel = s.nachrichten().find((m) => m.chat_id === K && m.thema_stand);
      aus["Antworten stehen nicht im Verlauf"] = !s.blasen().some((b) => /Zweite Antwort|Antwort im Thema/.test(b.textContent));
      const z = s.$(`#msg-${wurzel.id} .th-zeile`);
      aus["Zeile an der Nachricht nennt die Zahl"] = Boolean(z) && z.textContent.includes("2 Antworten");
      aus["Leiste meldet Neues"] = await bis(() => s.leiste() && !s.leiste().hidden && s.leiste().textContent.includes("Neue Antwort in einem Thema"));
      z.click();
      aus["Thema zeigt Ausgangsnachricht und beide Antworten"] = await bis(() => s.blasen().length === 3 && s.blasen().some((b) => b.textContent.includes("Zweite Antwort")));
      aus["Leiste führt zurück, Eingabefeld nennt das Thema"] = s.leiste().classList.contains("offen") && s.$("#messageInput").placeholder.startsWith("Im Thema");
      if (stehen) return;
      aus["Antwort geht ins Thema"] = await s.schreiben("Mein Beitrag im Thema") && s.nachrichten().some((m) => m.text === "Mein Beitrag im Thema" && m.thema === wurzel.id);
      aus["Im Thema kein „Später senden“"] = s.w.gsraSchreiben.kannPlanen() === false;
      const f = s.$("#messageInput"); f.value = "Entwurf nur hier"; f.dispatchEvent(new s.w.Event("input", { bubbles: true }));
      s.$("button", s.leiste()).click();
      aus["Zurück: Verlauf ohne Antworten, Zähler ist gestiegen"] = await bis(() => !s.blasen().some((b) => b.textContent.includes("Zweite Antwort")) && s.$(`#msg-${wurzel.id} .th-zeile`)?.textContent.includes("3 Antworten"));
      aus["Der Entwurf bleibt im Thema"] = s.$("#messageInput").value === "";
      aus["Gesehenes ist nicht mehr neu"] = s.leiste().hidden;
      const neu = { id: ID(1240), chat_id: K, thema: wurzel.id, sender_id: ID(2), text: "Live aus dem Thema", created_at: new Date(Date.now() + 120000).toISOString() };
      s.nachrichten().push(neu); s.w.__attrappe.melden("messages", "INSERT", neu);
      wurzel.thema_stand = { n: 4, am: neu.created_at, von: ID(2) }; s.w.__attrappe.melden("messages", "UPDATE", wurzel);
      aus["Live: Zähler und Leiste, nichts im Verlauf"] = await bis(() => s.$(`#msg-${wurzel.id} .th-zeile.neu`)?.textContent.includes("4 Antworten") && !s.leiste().hidden) && !s.blasen().some((b) => b.textContent.includes("Live aus"));
      await s.w.jumpToMessage(ID(1232));
      aus["Springen öffnet das richtige Thema"] = await bis(() => s.$(`#msg-${ID(1232)}`)?.classList.contains("message-highlight"));
      aus["Der Entwurf ist wieder da"] = s.$("#messageInput").value === "Entwurf nur hier";
      s.$$("#kanalLeiste .kn-kanal").find((x) => x.textContent.includes("Setups")).click();
      aus["Kanalwechsel schließt das Thema"] = await bis(() => s.w.gsraThemen.aktiv(K) === null && s.blasen().some((b) => b.textContent.includes("Welcher Reifen")));
      await s.w.jumpToMessage(ID(1232));
      aus["Springen aus einem anderen Kanal"] = await bis(() => s.w.gsraThemen.aktiv(K) === wurzel.id && Boolean(s.$(`#msg-${ID(1232)}`)));
      s.$$("#kanalLeiste .kn-kanal").find((x) => x.textContent.includes("Allgemein")).click();
      aus["Klick auf den offenen Kanal führt zurück"] = await bis(() => s.w.gsraThemen.aktiv(K) === null && s.blasen().length > 3);
      // Neues Thema über das Menü
      const andere = s.nachrichten().find((m) => m.chat_id === K && !m.channel_id && !m.thema && !m.thema_stand && m.sender_id === ID(2) && !m.system_art && m.text && !m.anruf);
      const punkt = s.w.gsraThemen.menue(andere);
      aus["Menü bietet „Im Thema antworten“"] = punkt?.[1] === "Im Thema antworten" && s.w.gsraThemen.menue(wurzel)[1] === "Thema öffnen";
      punkt[2]();
      await bis(() => s.w.gsraThemen.aktiv(K) === andere.id && s.blasen().length === 1);
      aus["Neues Thema entsteht mit der ersten Antwort"] = await s.schreiben("Erste Antwort") && await bis(() => andere.thema_stand?.n === 1);
      await s.w.gsraThemen.schliessen();
      s.w.gsraThemen.uebersicht();
      aus["Übersicht nennt beide Themen"] = await bis(() => s.$$(".kn-pinzeile", s.dialog()).length === 2);
    },
    async termine() {
      const s = await laden(), k = () => s.$(`#msg-${ID(1233)} .tm-karte`), wahl = (t) => s.$$(".tm-knopf", k()).find((b) => b.textContent.startsWith(t));
      aus["Karte mit Datum, Uhrzeit und Ort"] = Boolean(k()) && /\d\d:\d\d – .*\d\d:\d\d/.test(k().querySelector(".tm-text").textContent) && k().textContent.includes("Server GSRA");
      aus["Zusagen der anderen"] = await bis(() => wahl("Dabei")?.textContent === "Dabei2");
      wahl("Dabei").click();
      aus["Zusagen zählt und ist markiert"] = await bis(() => wahl("Dabei").textContent === "Dabei3" && wahl("Dabei").getAttribute("aria-checked") === "true");
      wahl("Nicht").click();
      aus["Umentscheiden"] = await bis(() => wahl("Dabei").textContent === "Dabei2" && wahl("Nicht").textContent === "Nicht dabei1");
      wahl("Nicht").click();
      aus["Noch einmal: zurückgenommen"] = await bis(() => wahl("Nicht").textContent === "Nicht dabei0");
      wahl("Dabei").click(); await bis(() => wahl("Dabei").textContent === "Dabei3");
      aus["Fremder Termin: kein Ändern"] = !s.knopf("Ändern", k()) && !s.knopf("Termin absagen", k());
      await s.druecken("Wer kommt?", k());
      aus["Wer kommt?"] = await bis(() => s.$$("h4", s.dialog()).map((x) => x.textContent).join() === "Dabei · 3,Vielleicht · 0,Nicht dabei · 0");
      s.$(".gsra-dialog-close", s.dialog()).click();
      let datei = null; const andere = [], url = s.w.URL.createObjectURL; s.w.URL.createObjectURL = (b) => { if (b.type.startsWith("text/calendar")) datei = b; else andere.push(b.type); return url.call(s.w.URL, b); };
      s.w.HTMLAnchorElement.prototype.click = function () {};
      await s.druecken("In meinen Kalender", k());
      aus["Kalenderdatei"] = datei?.type.startsWith("text/calendar") && /BEGIN:VEVENT/.test(await datei.text()) || `FEHLER andere: ${andere}`;
      if (stehen) return;
      // Anlegen
      s.w.gsraTermine.erstellen();
      await s.druecken("Senden");
      aus["Ohne Titel wird nichts gesendet"] = Boolean(s.$(".invalid", s.dialog()));
      s.$("input[type=text]", s.dialog()).value = "Quali üben";
      await s.druecken("Morgen Abend");
      s.$$("select", s.dialog()).at(-1).value = "60";
      await s.druecken("Senden");
      const mein = () => s.nachrichten().find((m) => m.termin?.titel === "Quali üben");
      aus["Angelegt: morgen 20 Uhr, eine Stunde"] = await bis(() => mein()) && new Date(mein().termin.am).getHours() === 20 && mein().termin.dauer === 60 && await bis(() => s.$(`#msg-${mein().id} .tm-karte`));
      const mk = () => s.$(`#msg-${mein().id} .tm-karte`);
      await s.druecken("Ändern", mk());
      await s.druecken("Samstag Abend");
      await s.druecken("Speichern");
      aus["Verschoben, mit Nachricht im Chat"] = await bis(() => s.nachrichten().some((m) => m.reply_to === mein().id && m.text.includes("neuer Termin"))) && new Date(mein().termin.am).getDay() === 6;
      await bis(() => s.knopf("Termin absagen", mk()));
      await s.druecken("Termin absagen", mk());
      await s.druecken("Termin absagen");
      aus["Abgesagt: Karte sagt es, niemand kann mehr zusagen"] = await bis(() => mk()?.querySelector(".tm-abgesagt") && !mk().querySelector(".tm-knopf")) && await bis(() => s.nachrichten().some((m) => m.text === "❌ Abgesagt: Quali üben"));
      s.w.gsraLesen.sammlung("termine");
      aus["Liste der kommenden Termine"] = await bis(() => s.$$(".tm-zeile", s.dialog()).length === 1 && s.dialog().textContent.includes("Dabei"));
      s.$(".tm-zeile", s.dialog()).click();
      aus["Aus der Liste zur Nachricht"] = await bis(() => s.$(`#msg-${ID(1233)}`)?.classList.contains("message-highlight"));
      aus["Umfrage, Checkliste und Termin in der Büroklammer"] = ["Umfrage", "Termin", "Checkliste"].every((t) => s.$$(".gsra-attach-tile").some((x) => x.textContent.startsWith(t)));
    },
    async standort() {
      const s = await laden(), melden = (f) => Object.defineProperty(s.w.navigator, "geolocation", { configurable: true, value: { getCurrentPosition: f } });
      melden((ja, nein) => nein({ code: 1 }));
      s.w.gsraStandort.senden();
      aus["Vor der Auswahl lässt sich nichts senden"] = s.knopf("Senden").disabled;
      s.$(".so-hier").click();
      aus["Gesperrt: verständlicher Hinweis"] = await bis(() => s.d.body.textContent.includes("Zugriff auf deinen Standort ist gesperrt"));
      melden((ja) => ja({ coords: { latitude: 50.3356712, longitude: 6.9475099, accuracy: 18.4 } }));
      s.$(".so-hier").click();
      aus["Gefunden, Genauigkeit steht da"] = await bis(() => s.$(".so-wahl").textContent.includes("18 m") && !s.knopf("Senden").disabled);
      aus["Noch nichts gesendet"] = !s.nachrichten().some((m) => m.standort);
      s.$('input[name="grob"]').click();
      await s.druecken("Senden");
      const grob = () => s.nachrichten().find((m) => m.standort?.ungefaehr);
      aus["Ungefähr: schon auf dem Gerät gerundet"] = await bis(() => grob()) && grob().standort.breite === 50.34 && grob().standort.laenge === 6.95;
      const holen = s.w.fetch; let frage = "";
      s.w.fetch = (u, ...x) => (String(u).includes("photon") ? (frage = String(u), Promise.resolve(new s.w.Response(JSON.stringify({ features: [{ geometry: { coordinates: [6.94, 50.33] }, properties: { name: "Nürburgring <img src=x onerror=\"window.__boese=1\">", city: "Nürburg", country: "Deutschland" } }, { geometry: { coordinates: ["x"] }, properties: { name: "Kaputt" } }] })))) : holen.call(s.w, u, ...x));
      s.w.gsraStandort.senden();
      const f = s.$("input[type=search]", s.dialog()); f.value = "Nürb"; f.dispatchEvent(new s.w.Event("input", { bubbles: true }));
      aus["Ortssuche: nur brauchbare Treffer"] = await bis(() => s.$$(".so-treffer", s.dialog()).length === 1) && frage.includes("q=N%C3%BCrb");
      if (stehen) return;
      s.$(".so-treffer", s.dialog()).click();
      await s.druecken("Senden");
      const ort = () => s.nachrichten().find((m) => m.standort && !m.standort.ungefaehr);
      aus["Gesuchter Ort mit Namen gesendet"] = await bis(() => ort() && s.$(`#msg-${ort().id} .so-karte`)) && ort().standort.name.startsWith("Nürburgring");
      const a = s.$(`#msg-${ort().id} .so-karte`);
      aus["Karte: fester, sicherer Link, Name bleibt Text"] = /^https:\/\/(www\.google\.com\/maps|maps\.apple\.com)\//.test(a.href) && /noopener/.test(a.rel) && a.textContent.includes("<img") && !a.querySelector("img") && !s.w.__boese;
      aus["Kachel in der Büroklammer"] = s.$$(".gsra-attach-tile").some((x) => x.textContent.startsWith("Standort"));
    },
    async live() {
      const s = await laden(); let folgen = null, gestoppt = false;
      const ort = (b, l) => ({ coords: { latitude: b, longitude: l, accuracy: 12 } });
      Object.defineProperty(s.w.navigator, "geolocation", { configurable: true, value: { getCurrentPosition: (ja) => ja(ort(50.3356712, 6.9475099)), watchPosition: (ja) => { folgen = ja; setTimeout(() => ja(ort(50.3356712, 6.9475099)), 50); return 7; }, clearWatch: (n) => { gestoppt = n === 7; } } });
      s.w.gsraStandort.senden();
      aus["Dauer erst nach dem eigenen Standort"] = s.$(".so-dauer", s.dialog()).hidden;
      s.$(".so-hier").click();
      await bis(() => !s.$(".so-dauer", s.dialog()).hidden);
      await s.druecken("15 Minuten");
      if (stehen) return;
      await s.druecken("Live teilen");
      const m = () => s.nachrichten().find((x) => x.standort?.live), k = () => s.$(`#msg-${m().id} .so-karte`);
      aus["Nachricht ohne Punkt, nur mit Dauer"] = await bis(() => m() && k()) && m().standort.live === 15 && !("breite" in m().standort);
      aus["Karte zeigt den laufenden Standort"] = await bis(() => k().textContent.includes("50.33567° N") && k().textContent.includes("gerade eben") && /query=50.33567/.test(k().href));
      aus["Deutlicher Hinweis, solange es läuft"] = s.$(".so-leiste")?.textContent.includes("noch 15 Min.") && s.$$(".so-leiste").length === 2;
      aus["Übersteht ein Neuladen"] = JSON.parse(s.w.localStorage.getItem("gsra.standortLive"))?.length === 1;
      const echt = s.w.Date.now; s.w.Date.now = () => echt() + 12000; folgen(ort(50.34, 6.95));
      aus["Läuft mit"] = await bis(() => k().textContent.includes("50.34000° N"), 15000);
      s.w.Date.now = echt;
      s.$("button", s.$(".so-leiste")).click();
      aus["Beendet: Karte sagt es, kein Punkt mehr"] = await bis(() => k()?.textContent.includes("beendet") && !k().href && !s.$(".so-leiste")) && gestoppt && !s.w.localStorage.getItem("gsra.standortLive");
      aus["Kein „Beenden“ mehr an der Nachricht"] = !s.knopf("Beenden", s.$(`#msg-${m().id}`));
    },
    async anruf() {
      const s = await laden("raum=1", stehen === "handy" ? 375 : 1100), sam = new Date(); sam.setDate(sam.getDate() + ((6 - sam.getDay() + 7) % 7 || 7)); sam.setHours(10, 30, 0, 0);
      await s.schreiben("Wollen wir am Samstag um 10:30 Uhr telefonieren?");
      const v = () => s.$$(".tm-vorschlag").at(-1);
      aus["Vorschlag aus dem Text"] = await bis(() => v()) && v().textContent.includes("10:30") && Math.abs((new Date(v().dataset.am) - sam) % (7 * 86400000)) < 3700000;
      await s.schreiben("Bin gestern 1:45.3 gefahren, 10:30 Minuten später wieder");
      aus["Rundenzeiten und Vergangenes: kein Vorschlag"] = s.$$(".tm-vorschlag").length === 1;
      const am = v().dataset.am; v().click(); await warte(200);
      aus["Fertig ausgefüllt: Sprachanruf"] = s.$(".tm-art.an", s.dialog())?.textContent === "Sprachanruf" && s.$("input[type=text]", s.dialog()).value === "";
      if (stehen) return;
      await s.druecken("Senden");
      const m = () => s.nachrichten().find((x) => x.termin?.art === "sprache"), k = (x) => s.$(`#msg-${x.id} .tm-karte`);
      aus["Mit einem Klick angelegt"] = await bis(() => m() && k(m())) && m().termin.am === am && m().termin.titel === "Sprachanruf";
      aus["Vorschlag verschwindet, der Termin ist da"] = !s.$(".tm-vorschlag");
      aus["Vorher noch kein Knopf zum Hineingehen"] = s.$(".tm-rein", k(m())).hidden;
      const rufe = []; s.w.gsraAnruf.anrufen = (video) => rufe.push(video); s.w.gsraAnruf.raumOeffnen = (r) => rufe.push(r.name);
      m().termin.am = new Date(Date.now() - 2000).toISOString(); m().termin.dauer = 60; s.w.gsraMessenger.geaendert({ ...m() });
      aus["Zur Zeit: Knopf führt in den Anruf"] = await bis(() => k(m()) && !s.$(".tm-rein", k(m())).hidden) && (s.$(".tm-rein", k(m())).click(), await bis(() => rufe.length === 1 && rufe[0] === false));
      s.w.__attrappe.rpc && 0;
      await s.w.gsraTermine._vormerken();
      aus["Meldung zum Beginn"] = await bis(() => s.$(".tm-beginn")?.textContent.includes("Es geht los"));
      s.$(".tm-beginn .primary, .tm-beginn button:last-child").click();
      aus["Meldung führt hinein"] = await bis(() => rufe.length === 2 && !s.$(".tm-beginn"));
      s.w.gsraTermine.erstellen(); await warte(150);
      const raum = s.$$(".tm-art", s.dialog()).find((b) => b.textContent === "Sprachraum");
      raum?.click();
      await s.druecken("Morgen Abend"); await s.druecken("Senden");
      const rm = () => s.nachrichten().find((x) => x.termin?.art === "raum");
      aus["Sprachraum als Ort"] = await bis(() => rm()) && Boolean(rm().termin.raum) && await bis(() => k(rm())?.textContent.includes("Sprachraum"));
      s.w.gsraLesen.sammlung("termine");
      aus["Kalender mit markierten Tagen"] = await bis(() => s.$(".tm-monat", s.dialog()) && s.$$(".tm-zeile", s.dialog()).length >= 2);
      const voll = s.$(".tm-tag.voll", s.dialog()), vorher = s.$$(".tm-zeile", s.dialog()).length;
      if (voll) { voll.click(); await warte(80); aus["Tag antippen zeigt nur ihn"] = s.$$(".tm-zeile", s.dialog()).length < vorher && s.$$(".tm-tagtitel", s.dialog()).length === 1; }
    },
    async rand() {
      let s = await laden("ohne093=1");
      aus["Ohne SQL 093: kein Thema, kein Termin, keine Fehler"] = !s.$(".th-zeile, .tm-karte") && s.leiste()?.hidden !== false && !s.w.gsraTermine.bereit() && !s.w.gsraStandort.bereit() && s.w.gsraThemen.menue(s.nachrichten().find((m) => m.chat_id === K && m.sender_id)) === null && s.w.__attrappe.fehler.length === 0;
      aus["Ohne SQL 093: Schreiben geht"] = await s.schreiben("Ganz normal") && !("thema" in s.nachrichten().find((m) => m.text === "Ganz normal"));
      s = await laden("gruppe=lesen");
      const wurzel = s.nachrichten().find((m) => m.chat_id === K && m.thema_stand), ohne = s.nachrichten().find((m) => m.chat_id === K && !m.thema_stand && !m.thema && !m.channel_id && m.sender_id === ID(2));
      aus["Nur lesen: vorhandene Themen ja, neue nein"] = s.w.gsraThemen.menue(wurzel)?.[1] === "Thema öffnen" && s.w.gsraThemen.menue(ohne) === null;
      s = await laden("", 375);
      const d = s.d.documentElement;
      aus["Handy: kein Querscrollen"] = d.scrollWidth <= d.clientWidth + 1;
      const karte = s.$(`#msg-${ID(1233)}`), rand = karte.getBoundingClientRect();
      aus["Handy: Karte passt, Knöpfe groß genug"] = rand.left >= 0 && rand.right <= 375 && s.$$(".tm-knopf", karte).every((b) => b.getBoundingClientRect().height >= 44);
      aus["Schadcode bleibt Text"] = !s.w.__boese && !s.$("#chatMessages img[src='x'], #themenLeiste img, .tm-karte script, .tm-karte img") && karte.textContent.includes("<img");
      aus["Link im Ort nur https und sicher"] = s.$$(".tm-karte a").every((x) => x.href.startsWith("https://") && /noopener/.test(x.rel));
      if (stehen) karte.scrollIntoView({ block: "center" });
      else { s.$(".th-zeile").click(); aus["Handy: Thema öffnet sich, Schadcode bleibt Text"] = await bis(() => s.blasen().length === 3) && !s.$("#chatMessages img[src='x'], #themenLeiste img") && d.scrollWidth <= d.clientWidth + 1; }
      aus["Keine Programmfehler"] = s.w.__attrappe.fehler.length === 0 || `FEHLER ${JSON.stringify(s.w.__attrappe.fehler).slice(0, 300)}`;
    },
  };
  try { await teile[nur](); } catch (e) { aus.abbruch = String(e?.stack ?? e).slice(0, 500); }
  if (!stehen) rahmen?.remove();
  return aus;
};
