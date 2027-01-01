// Prüft im Browser (Mock-Server) Kanäle, Anpinnen, Umfragen, Weiterleiten, Erwähnungen, Einladungen und Protokoll (SQL 079):
//   await kanaelePruefung()          alles
//   await kanaelePruefung("rechte")  nur ein Teil: verlauf | rechte | extras | fenster | ohne
// Jeder Teil lädt den Messenger neu in einen eigenen Rahmen; die Teile laufen nacheinander (gemeinsamer Tab-Speicher).
"use strict";

window.kanaelePruefung = async function (nur) {
  const warte = (ms) => new Promise((r) => setTimeout(r, ms));
  const aus = {};
  // Entwürfe früherer Durchläufe überstehen seit SQL 085 das Neuladen: vorher wegräumen
  delete window.top.__schreib085;
  Object.keys(localStorage).filter((k) => k.startsWith("gsra_merker_entwurf:")).forEach((k) => localStorage.removeItem(k));
  const bis = async (f, ms = 4000) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await warte(40); } return false; };
  const ID = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const GRUPPE = ID(103), ANKUENDIGUNG = ID(921), SETUPS = ID(922), RENNLEITUNG = ID(923), LENA = ID(2);
  let rahmen;
  const laden = async (mehr = "", breite = 1300) => {
    rahmen?.remove();
    rahmen = document.createElement("iframe");
    rahmen.style.cssText = `position:fixed;left:0;top:0;width:${breite}px;height:860px;z-index:99999;background:#000`;
    document.body.append(rahmen);
    rahmen.src = `messenger.html?${new URLSearchParams({ als: "mitglied", langsam: "0", alt: "0", ohne079: "0", raum: "0", gruppe: "moderator", ...Object.fromEntries(new URLSearchParams(mehr)), n: Date.now() })}`;
    await new Promise((r) => (rahmen.onload = r));
    const w = rahmen.contentWindow, d = rahmen.contentDocument;
    await bis(() => d.querySelectorAll(".wa-chat-item").length >= 3);
    const s = {
      w, d, eingabe: d.getElementById("messageInput"), wert: (a) => w.eval(a),
      chat: async (text) => { [...d.querySelectorAll(".wa-chat-item")].find((e) => e.textContent.includes(text)).click(); await warte(350); },
      kanal: async (name) => { [...d.querySelectorAll("#kanalLeiste .kn-kanal")].find((b) => b.textContent.includes(name)).click(); await warte(300); },
      texte: () => [...d.querySelectorAll("#chatMessages .message-bubble:not(.system-message) .message-text")].map((e) => e.innerText).join("\n"),
      leiste: () => [...d.querySelectorAll("#kanalLeiste .kn-kanal")].map((b) => b.textContent),
      nachrichten: () => w.__attrappe.tabellen.messages,
      menue: async (id, text) => { [...d.querySelectorAll(".wa-msg-dropdown")].forEach((m) => { m.style.display = "none"; }); d.querySelector(`#msg-${CSS.escape(id)} [title="Mehr Optionen"]`).click(); await warte(60); return [...d.querySelectorAll(`#msg-${CSS.escape(id)} .wa-msg-dropdown button`)].find((b) => b.textContent.includes(text)); },
      dialog: () => [...d.querySelectorAll(".gsra-dialog")].pop(),
      druecken: async (text, wo) => { [...(wo ?? s.dialog()).querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(text)).click(); await warte(250); },
      senden: async (text) => { s.eingabe.value = text; s.eingabe.dispatchEvent(new w.Event("input")); d.getElementById("chatForm").requestSubmit(); await warte(300); },
      live: async (zeile) => { const z = { id: crypto.randomUUID(), chat_id: GRUPPE, sender_id: LENA, created_at: new Date().toISOString(), ...zeile }; w.__attrappe.tabellen.messages.push(z); w.__attrappe.melden("messages", "INSERT", z); await warte(350); return z.id; },
      boese: () => w.__boese === undefined && ![...d.querySelectorAll("img")].some((i) => i.getAttribute("src") === "x") && !d.querySelector("#kanalLeiste i:not([class]), .kn-liste i:not([class])"),
    };
    return s;
  };

  const teile = {
    async verlauf() {
      const s = await laden();
      await s.chat("Rennteam");
      aus["Leiste zeigt Allgemein und drei Kanäle"] = s.leiste().length === 4 && s.leiste()[0].includes("Allgemein");
      aus["Allgemein zeigt nur eigene Nachrichten"] = s.texte().includes("Start ist um 19 Uhr") && !s.texte().includes("Donnerstag");
      aus["Erwähnung im anderen Kanal: @ in Leiste und Liste"] = !!s.d.querySelector("#kanalLeiste .kn-at") && !!s.d.querySelector(".wa-erwaehnt");
      s.eingabe.value = "Entwurf Allgemein";
      await s.kanal("Setups");
      aus["Kanal zeigt nur seine Nachrichten"] = s.texte().includes("schau dir das an") && !s.texte().includes("19 Uhr");
      aus["Entwurf bleibt im Kanal, aus dem er stammt"] = s.eingabe.value === "";
      aus["Platzhalter nennt den Kanal"] = s.eingabe.placeholder.includes("Setups");
      aus["Erwähnung gelesen: @ verschwindet"] = !s.d.querySelector("#kanalLeiste .kn-at") && !s.d.querySelector(".wa-erwaehnt");
      await s.senden("Neues Setup für Spa");
      const neu = s.nachrichten().find((m) => m.text === "Neues Setup für Spa");
      aus["Gesendet mit Kanal"] = neu?.channel_id === SETUPS && neu?.chat_id === GRUPPE && s.texte().includes("Neues Setup für Spa");
      await s.kanal("Allgemein");
      aus["Entwurf ist wieder da"] = s.eingabe.value === "Entwurf Allgemein";
      aus["Nachricht erscheint nicht im Hauptkanal"] = !s.texte().includes("Neues Setup für Spa");
      await s.live({ channel_id: SETUPS, text: "Live im Setup-Kanal" });
      aus["Live aus anderem Kanal: nur Punkt"] = !s.texte().includes("Live im Setup-Kanal") && !!s.d.querySelector("#kanalLeiste .kn-punkt");
      await s.live({ channel_id: SETUPS, text: "@TestFahrer!", erwaehnt: [s.wert("currentUser.id")] });
      aus["Live-Erwähnung: @"] = !!s.d.querySelector("#kanalLeiste .kn-at");
      await s.live({ text: "Live im Hauptkanal" });
      aus["Live im offenen Kanal erscheint"] = s.texte().includes("Live im Hauptkanal");
      // Kanalwechsel während des Hochladens
      const speicher = s.w.supabaseClient.storage, von = speicher.from.bind(speicher), pfade = [];
      s.w.supabaseClient.storage.from = (n) => ({ ...von(n), upload: async (p) => { pfade.push(p); await warte(500); return { data: { path: p }, error: null }; } });
      await s.kanal("Setups");
      const bild = await new Promise((r) => { const c = document.createElement("canvas"); c.width = c.height = 40; c.toBlob(r, "image/png"); });
      s.wert("addMediaFiles")([new s.w.File([bild], "foto.png", { type: "image/png" })]);
      s.eingabe.value = "Bild nur für Setups";
      s.d.getElementById("chatForm").requestSubmit();
      await warte(150);
      await s.kanal("Allgemein");
      await bis(() => s.nachrichten().some((m) => m.text === "Bild nur für Setups"));
      aus["Kanalwechsel beim Hochladen: richtiger Kanal"] = s.nachrichten().find((m) => m.text === "Bild nur für Setups")?.channel_id === SETUPS && !s.texte().includes("Bild nur für Setups");
      aus["Datei trägt den Kanal im Namen"] = pfade.length > 0 && pfade.every((p) => p.split("/")[2].startsWith(`k_${SETUPS}_`));
      // Zu einer Nachricht in einem anderen Kanal springen
      await s.wert(`jumpToMessage("${ID(211)}")`);
      await warte(300);
      aus["Sprung wechselt in den richtigen Kanal"] = s.wert("kanalJetzt()") === ANKUENDIGUNG && !!s.d.getElementById(`msg-${ID(211)}`);
      const zeile = s.d.querySelector(`#msg-${CSS.escape(ID(211))} .message-text`);
      aus["Formatierung: fett, kursiv, Link"] = zeile.querySelector("strong, b")?.textContent === "Donnerstag" && !!zeile.querySelector("em, i") && zeile.querySelector("a")?.getAttribute("href") === "https://example.com/plan";
      await s.chat("Lena");
      aus["Einzelchat ohne Leiste"] = s.d.getElementById("kanalLeiste").hidden && s.d.getElementById("pinLeiste").hidden;
      aus["Schadcode bleibt Text"] = s.boese();
    },

    async rechte() {
      let s = await laden("gruppe=mitglied");
      await s.chat("Rennteam");
      aus["Mitglied sieht den privaten Kanal nicht"] = !s.leiste().some((t) => t.includes("Rennleitung")) && s.leiste().length === 3;
      aus["Mitglied hat keinen Knopf zum Anlegen"] = !s.d.querySelector('#kanalLeiste [title="Kanal anlegen"]');
      await s.kanal("Ankündigungen");
      aus["Nur-Lesen-Kanal: Eingabe gesperrt"] = s.eingabe.disabled && /nur lesen/i.test(s.eingabe.placeholder);
      aus["Mitglied kann nicht anpinnen"] = !(await s.menue(ID(211), "Anpinnen")) && !(await s.menue(ID(211), "anpinnen"));
      await s.kanal("Setups");
      aus["Schreibkanal: Eingabe frei"] = !s.eingabe.disabled;
      aus["Alle erwähnen wird nicht angeboten"] = JSON.stringify(s.w.gsraChatExtras.erwaehnungen("Hallo @alle")) === "{}";
      // Kanal wird gelöscht, während er offen ist
      s.w.__attrappe.rpc.group_channel_delete({ _id: SETUPS });
      await s.wert("refreshGroupMembers(allChatsCache.find(c => c.id === activeChatId))");
      await warte(300);
      aus["Gelöschter Kanal: zurück zu Allgemein"] = s.wert("kanalJetzt()") === null && s.texte().includes("19 Uhr");
      s = await laden("gruppe=stumm");
      await s.chat("Rennteam");
      await s.kanal("Setups");
      aus["Stummgeschaltet gilt auch im Kanal"] = s.eingabe.disabled && /stumm/i.test(s.eingabe.placeholder);
    },

    async extras() {
      const s = await laden();
      await s.chat("Rennteam");
      // Anpinnen
      aus["Angepinnte Nachricht steht oben"] = !s.d.getElementById("pinLeiste").hidden && s.d.getElementById("pinLeiste").textContent.includes("19 Uhr");
      (await s.menue(ID(203), "Anpinnen")).click();
      await warte(400);
      aus["Anpinnen: Zahl steigt, Meldung im Verlauf"] = s.d.getElementById("pinLeiste").textContent.includes("1 von 2") && s.d.getElementById("chatMessages").textContent.includes("Du hast eine Nachricht angepinnt.");
      const loesen = await s.menue(ID(203), "Nicht mehr anpinnen");
      loesen?.click();
      await warte(400);
      aus["Lösen klappt"] = !!loesen && !s.d.getElementById("pinLeiste").textContent.includes("von 2");
      // Umfrage: abstimmen, ändern, erstellen
      await s.kanal("Setups");
      const karte = () => s.d.querySelector(`.um-karte[data-umfrage="${ID(213)}"]`);
      await bis(() => karte()?.textContent.includes("2 Stimmen"));
      const zahlen = () => [...karte().querySelectorAll(".um-text b")].map((b) => b.textContent).join();
      aus["Umfrage zeigt den Stand"] = zahlen() === "1,0,1";
      karte().querySelectorAll(".um-antwort")[1].click();
      await warte(200);
      karte().querySelectorAll(".um-antwort")[2].click();
      await warte(200);
      aus["Abstimmen und umentscheiden"] = zahlen() === "1,0,2" && karte().textContent.includes("3 Stimmen");
      s.w.gsraChatExtras.umfrageErstellen();
      const felder = () => [...s.dialog().querySelectorAll("input.gsra-dialog-input")];
      const tippen = (f, t) => { f.value = t; f.dispatchEvent(new s.w.Event("input")); };
      tippen(felder()[0], "Wann fahren wir?");
      tippen(felder()[1], "Heute");
      tippen(felder()[2], "Morgen");
      aus["Neues Antwortfeld kommt von selbst"] = felder().length === 4;
      await s.druecken("Umfrage senden");
      await warte(200);
      const umfrage = s.nachrichten().find((m) => m.umfrage?.frage === "Wann fahren wir?");
      aus["Umfrage gesendet, im Kanal"] = umfrage?.channel_id === SETUPS && umfrage.umfrage.optionen.length === 2 && !s.dialog();
      // Erwähnen
      s.eingabe.value = "Hey @Max";
      s.eingabe.selectionStart = s.eingabe.selectionEnd = 8;
      s.eingabe.dispatchEvent(new s.w.Event("input"));
      await warte(60);
      aus["Vorschläge beim Erwähnen"] = !s.d.querySelector(".erw-liste").hidden && s.d.querySelector(".erw-liste").textContent.includes("@Max Bremser");
      s.eingabe.dispatchEvent(new s.w.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      aus["Eingabetaste setzt den Namen ein und sendet nicht"] = s.eingabe.value === "Hey @Max Bremser ";
      await s.senden("Hey @Max Bremser und @alle, x@alle.de");
      const mitAt = s.nachrichten().find((m) => m.text?.startsWith("Hey @Max Bremser und"));
      aus["Erwähnte Personen gespeichert"] = JSON.stringify(mitAt?.erwaehnt) === JSON.stringify([ID(3)]) && mitAt?.alle_erwaehnt === true;
      aus["Erwähnung hervorgehoben"] = s.d.querySelectorAll(`#msg-${CSS.escape(mitAt.id)} .chat-erwaehnung`).length === 2;
      aus["Eigene Erwähnung hebt die Nachricht hervor"] = !!s.d.querySelector(`#msg-${CSS.escape(ID(212))}.meint-mich`);
      const spoiler = s.d.querySelector(`#msg-${CSS.escape(ID(212))} .chat-spoiler`);
      spoiler?.click();
      aus["Spoiler öffnet auf Klick"] = !!spoiler?.classList.contains("offen");
      // Weiterleiten
      (await s.menue(mitAt.id, "Weiterleiten")).click();
      await warte(100);
      s.dialog().querySelector(".wa-chat-item").click();
      const ziel = s.dialog().querySelector(".wl-an .wa-chat-name").textContent;
      await s.druecken("Senden");
      await warte(300);
      const weiter = s.nachrichten().filter((m) => m.weitergeleitet);
      aus["Weitergeleitet, ohne die Erwähnungen"] = weiter.length === 1 && !weiter[0].erwaehnt && !weiter[0].channel_id && ziel.length > 0;
      await s.chat(ziel.slice(0, 6));
      aus["Hinweis „Weitergeleitet“"] = !!s.d.querySelector(".msg-weitergeleitet");
      // Stummschalten
      await s.chat("Lena");
      const chat = s.wert("allChatsCache").find((c) => c.id === ID(102)), fertig = s.w.gsraChatExtras.stummschalten(chat);
      await warte(100);
      await s.druecken("8 Stunden");
      await s.druecken("Bestätigen").catch(() => {});
      await Promise.race([fertig, warte(1500)]);
      s.wert("renderChatsList()");
      aus["Stummschalten: Glocke in der Liste"] = !!chat.stumm_bis && !!s.d.querySelector(".wa-chat-item.stumm .wa-stumm");
      s.w.gsraChatExtras.medienUebersicht({ id: GRUPPE });
      await warte(150);
      await s.druecken("Links");
      aus["Übersicht: Links"] = s.dialog().textContent.includes("example.com/plan");
      aus["Schadcode bleibt Text (Extras)"] = s.boese();
    },

    async fenster() {
      let s = await laden();
      await s.chat("Rennteam");
      s.d.querySelector('#kanalLeiste [title="Alle Kanäle"]').click();
      await warte(100);
      aus["Übersicht aller Kanäle"] = s.dialog().querySelectorAll(".kn-kanal").length === 4 && s.dialog().textContent.includes("Termine und Wichtiges");
      await s.druecken("Kanäle verwalten");
      const reiter = () => [...s.dialog().querySelectorAll(".gr-reiter button")].filter((b) => !b.hidden).map((b) => b.textContent);
      aus["Reiter für Moderatoren"] = reiter().join() === "Kanäle,Rollen,Einladungen,Protokoll,Gesperrt";
      await s.druecken("Neuer Kanal");
      const name = s.dialog().querySelector("input.gsra-dialog-input");
      name.value = "Strategie";
      s.dialog().querySelector('[data-stufe="0"]').click();
      aus["Satz erklärt, wer was darf"] = /Gruppenadmins/.test(s.dialog().querySelector(".kn-satz").textContent);
      const rolle = s.dialog().querySelector('select[aria-label="Zugang für Moderator"]');
      aus["Eigene Rolle nicht änderbar"] = rolle.disabled;
      await s.druecken("Kanal anlegen");
      await warte(400);
      aus["Kanal angelegt (privat)"] = s.w.__attrappe.kanalListe.some((k) => k.name === "Strategie" && k.rechte[0].stufe === 0);
      await s.druecken("Einladungen");
      aus["Aktive Links gelistet"] = s.dialog().textContent.includes("2 von 5 beigetreten");
      await s.druecken("Link erstellen");
      aus["Neuer Link steht da"] = /messenger\.html\?einladung=Neu/.test(s.dialog().querySelector(".kn-link input")?.value ?? "");
      await s.druecken("Protokoll");
      const zeilen = () => s.dialog().querySelectorAll(".kn-eintrag").length;
      aus["Protokoll: 50 je Seite"] = zeilen() === 50;
      aus["Protokoll in ganzen Sätzen"] = ["hat eine Nachricht von", "Du hast den Kanal", "beigetreten.", "das Gruppenbild entfernt"].every((t) => s.dialog().textContent.includes(t));
      await s.druecken("Weitere laden");
      aus["Protokoll: weitere laden"] = zeilen() === 58;
      await s.druecken("Rollen");
      await s.druecken("Neue Rolle");
      await warte(100);
      aus["Neue Rechte heißen verständlich"] = /Kanäle verwalten/.test(s.dialog().textContent) && /Alle erwähnen/.test(s.dialog().textContent);
      aus["Schadcode bleibt Text (Fenster)"] = s.boese();
      // Einladungslink öffnen und beitreten
      s = await laden("einladung=TestEinladung");
      await bis(() => s.dialog());
      aus["Einladung zeigt die Gruppe"] = !!s.dialog() && s.dialog().textContent.includes("12 Mitglieder") && s.dialog().textContent.includes("lädt dich");
      aus["Bild nur von https"] = !s.dialog().querySelector(".gsra-dialog-icon img");
      aus["Adresse ist wieder sauber"] = !s.w.location.search.includes("einladung");
      await s.druecken("Beitreten");
      await warte(700);
      aus["Beigetreten und geöffnet"] = s.wert("activeChatId") === ID(104);
      aus["Schadcode bleibt Text (Einladung)"] = s.boese();
      s = await laden("einladung=Ungueltig123");
      await warte(300);
      aus["Ungültige Einladung: verständliche Meldung"] = /abgelaufen oder ungültig/.test(s.d.body.textContent) && !s.dialog();
    },

    async ohne() {
      const s = await laden("ohne079=1");
      aus["Ohne SQL 079: Funktion erkennt es"] = s.w.gsraMessenger.kann079() === false;
      await s.chat("Rennteam");
      aus["Ohne SQL 079: keine Leisten"] = s.d.getElementById("kanalLeiste").hidden && s.d.getElementById("pinLeiste").hidden;
      aus["Ohne SQL 079: keine neuen Menüpunkte"] = !(await s.menue(ID(204), "Weiterleiten")) && !(await s.menue(ID(204), "Anpinnen"));
      await s.senden("Wie immer @Max Bremser");
      const z = s.nachrichten().find((m) => m.text === "Wie immer @Max Bremser");
      aus["Ohne SQL 079: Senden ohne neue Felder"] = !!z && !["channel_id", "erwaehnt", "alle_erwaehnt", "weitergeleitet", "umfrage"].some((f) => f in z);
      s.w.gsraMessenger.kanaeleVerwalten();
      await warte(150);
      aus["Ohne SQL 079: Fenster wie bisher"] = [...s.dialog().querySelectorAll(".gr-reiter button")].filter((b) => !b.hidden).map((b) => b.textContent).join() === "Rollen,Gesperrt" && !/Kanäle verwalten/.test(s.dialog().textContent);
      sessionStorage.setItem("attrappe-ohne079", "0");
    },
  };
  for (const [name, teil] of Object.entries(teile)) {
    if (nur && nur !== name) continue;
    try { await teil(); } catch (e) { aus[`Abbruch in ${name}`] = String(e?.stack ?? e).slice(0, 500); }
  }
  rahmen?.remove();
  const schlecht = Object.fromEntries(Object.entries(aus).filter(([, v]) => v !== true));
  return { gut: Object.values(aus).filter((v) => v === true).length, schlecht };
};
