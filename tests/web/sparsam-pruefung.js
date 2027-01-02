// Prüft im Browser (Mock-Server) den sparsamen Messenger:  await sparsamPruefung()   und   await anfragenZaehlen()
// Auftrag 24.12.2026: Kosten je Mitglied drastisch senken – dieselbe Bedienung mit einem Bruchteil der Anfragen, Dateien nur
// einmal je Gerät. Dabei behobene Fehler sind hier mit abgesichert (Chatwechsel, Live-Nachrichten, Gruppen mit „Official“).
"use strict";

(() => {
  const warte = (ms) => new Promise((r) => setTimeout(r, ms));
  const bis = async (f, ms = 4000) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await warte(40); } return false; };
  const LENA = "00000000-0000-4000-8000-000000000102", TEAM = "00000000-0000-4000-8000-000000000103", FORUM = "00000000-0000-4000-8000-000000000101";
  const WER = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

  async function oeffnen(seite, vorher) {
    const rahmen = document.createElement("iframe");
    rahmen.style.cssText = "position:fixed;left:0;top:0;width:1300px;height:860px;z-index:99999;background:#000";
    document.body.append(rahmen);
    rahmen.src = `${seite}${seite.includes("?") ? "&" : "?"}n=${Date.now()}`;
    const fehler = [];
    if (vorher) await bis(() => rahmen.contentWindow?.__attrappe && (vorher(rahmen.contentWindow), true));
    await bis(() => rahmen.contentDocument?.readyState === "complete" && rahmen.contentWindow.location.href !== "about:blank", 15000);
    const w = rahmen.contentWindow, d = rahmen.contentDocument;
    w.addEventListener("error", (e) => fehler.push(e.message));
    w.addEventListener("unhandledrejection", (e) => fehler.push(String(e.reason?.message ?? e.reason)));
    return { rahmen, w, d, fehler, wert: (a) => w.eval(a), zu: () => rahmen.remove() };
  }
  async function messenger(mehr = "", vorher) {
    const s = await oeffnen(`messenger.html?als=mitglied&langsam=0&alt=0&ohne093=1&${mehr}`, vorher);
    await bis(() => s.d.querySelectorAll(".wa-chat-item").length >= 3);
    const eintrag = (text) => [...s.d.querySelectorAll(".wa-chat-item")].find((e) => e.textContent.includes(text));
    const anzahl = (was) => s.w.__attrappe.aufrufe.filter((a) => a.includes(was)).length;
    const schreibt = (chat, wer, text, zusatz = {}) => s.w.__attrappe.client.from("messages").insert([{ chat_id: chat, sender_id: WER(wer), text, ...zusatz }]).select("*").then((a) => a.data[0]);
    return Object.assign(s, { eintrag, anzahl, schreibt, chat: async (text, ms = 300) => { eintrag(text).click(); await warte(ms); }, blasen: () => s.d.getElementById("chatMessages").textContent });
  }

  /** Anfragen je Seite: erster Besuch (nichts gemerkt) und gleich danach noch einmal */
  window.anfragenZaehlen = async function (seiten = ["index.html", "marktplatz.html", "setups.html", "messenger.html"], dauer = 3500) {
    const aus = {};
    for (const seite of seiten) {
      aus[seite] = {};
      for (const art of ["erster Besuch", "danach"]) {
        if (art === "erster Besuch") [sessionStorage, localStorage].forEach((o) => Object.keys(o).filter((k) => k.startsWith("gsra_merker_")).forEach((k) => o.removeItem(k)));
        const s = await oeffnen(`${seite}?als=mitglied&langsam=0&alt=0`);
        await warte(dauer);
        const liste = s.w.__attrappe.aufrufe, je = {};
        liste.forEach((a) => { je[a] = (je[a] ?? 0) + 1; });
        aus[seite][art] = { zahl: liste.length, je: Object.entries(je).sort((a, b) => b[1] - a[1]).map(([a, n]) => (n > 1 ? `${n}× ${a}` : a)).join(", ") };
        s.zu();
      }
    }
    return aus;
  };

  window.sparsamPruefung = async function () {
    const aus = {}, ok = (name, gut, mehr = "") => { aus[name] = gut ? true : `FEHLER ${mehr}`; };
    const offen = [];
    const neu = async (...a) => { const s = await messenger(...a); offen.push(s); return s; };
    try {
      // 1. Liste: eine Abfrage statt vieler; Live-Nachrichten ändern sie ohne neue Anfrage
      Object.keys(localStorage).filter((k) => /^gsra_(last_read|ungelesen)_/.test(k)).forEach((k) => localStorage.removeItem(k)); // Reste eines früheren Durchlaufs
      // Entwürfe früherer Durchläufe überstehen seit SQL 085 das Neuladen: vorher wegräumen
      delete window.top.__schreib085;
      Object.keys(localStorage).filter((k) => k.startsWith("gsra_merker_entwurf:")).forEach((k) => localStorage.removeItem(k));
      let s = await neu();
      await warte(600);
      ok("Chatliste mit einer Abfrage", s.anzahl("chat_uebersicht") === 1 && s.anzahl("select messages") === 0 && s.anzahl("select chats") === 0, s.w.__attrappe.aufrufe.join(", "));
      ok("Ungelesen stimmt mit der Datenbank überein", s.eintrag("Lena").classList.contains("unread") || !!s.eintrag("Lena").querySelector("[class*=unread]"), s.eintrag("Lena").outerHTML.slice(0, 300));
      let vorher = s.w.__attrappe.aufrufe.length;
      await s.schreibt(LENA, 2, `Live ${s.w.__attrappe.BOESE} da`);
      await warte(400);
      ok("Live: Vorschau in der Liste ohne neue Anfrage", s.eintrag("Lena").textContent.includes("Live <img") && s.w.__attrappe.aufrufe.length === vorher + 1, s.w.__attrappe.aufrufe.slice(vorher).join(", "));
      ok("Live: Chat rückt nach oben", [...s.d.querySelectorAll(".wa-chat-item")].findIndex((e) => e.textContent.includes("Lena")) <= 1);

      // 2. Offener Chat: Nachrichten erscheinen sofort, „gelesen“ wird gebündelt gemeldet
      await s.chat("Lena", 900);
      vorher = s.w.__attrappe.aufrufe.length;
      for (let i = 1; i <= 8; i++) { await s.schreibt(LENA, 2, `Schnell ${i}`); await warte(60); }
      await warte(700);
      const danach = s.w.__attrappe.aufrufe.slice(vorher);
      ok("Offener Chat: acht Live-Nachrichten da", [1, 2, 3, 4, 5, 6, 7, 8].every((i) => s.blasen().includes(`Schnell ${i}`)));
      ok("Offener Chat: nichts neu geladen", !danach.some((a) => /select messages|chat_uebersicht/.test(a)), danach.join(", "));
      ok("„Gelesen“ gebündelt", danach.filter((a) => a.includes("mark_chat")).length <= 1, danach.join(", "));
      const letzte = (await s.w.__attrappe.client.from("messages").select("*").eq("text", "Schnell 8")).data[0];
      await s.w.__attrappe.client.from("messages").update({ text: "Geändert 8", is_edited: true, edited_at: new Date().toISOString(), edit_count: 1 }).eq("id", letzte.id);
      await warte(300);
      ok("Live: Bearbeitung erscheint", s.blasen().includes("Geändert 8") && !s.blasen().includes("Schnell 8"));
      // Schon Gesehenes wird beim Verstecken des Tabs sofort gemeldet
      vorher = s.anzahl("mark_chat");
      Object.defineProperty(s.d, "hidden", { configurable: true, get: () => true });
      s.d.dispatchEvent(new s.w.Event("visibilitychange"));
      await warte(100);
      ok("Beim Verlassen: „gelesen“ sofort gemeldet", s.anzahl("mark_chat") === vorher + 1);
      delete s.d.hidden;

      // 3. Eigene Nachricht: genau eine Anfrage zum Speichern, danach nichts neu laden
      vorher = s.w.__attrappe.aufrufe.length;
      s.d.getElementById("messageInput").value = "Meine Antwort";
      s.d.getElementById("chatForm").requestSubmit();
      await warte(700);
      const gesendet = s.w.__attrappe.aufrufe.slice(vorher);
      ok("Senden: einmal speichern, nichts neu laden", gesendet.filter((a) => a === "insert messages").length === 1 && !gesendet.some((a) => /select messages|chat_uebersicht|update chats/.test(a)) && s.blasen().split("Meine Antwort").length === 2, gesendet.join(", "));
      ok("Senden: Vorschau in der Liste", s.eintrag("Lena").textContent.includes("Meine Antwort"));

      // 4. Von Hand als ungelesen markieren: Chat schließt, bleibt über das Neuladen hinweg markiert, Öffnen hebt es auf
      const fremde = (await s.w.__attrappe.client.from("messages").select("*").eq("text", "Schnell 7")).data[0];
      s.w.markMessageUnread ? s.w.markMessageUnread(fremde) : s.wert("markMessageUnread")(fremde);
      await warte(200);
      ok("Als ungelesen markiert: Chat geschlossen", s.wert("activeChatId") === null);
      s.zu();
      s = await neu();
      await warte(300);
      ok("Als ungelesen markiert: bleibt nach dem Neuladen", s.wert("allChatsCache").find((c) => c.id === LENA).unread === true);
      await s.chat("Lena", 400);
      ok("Öffnen hebt die Markierung auf", s.wert("allChatsCache").find((c) => c.id === LENA).unread === false && s.w.gsraMarkiert.liste(WER(1)).length === 0);

      // 5. Neue Gruppe taucht von selbst auf; „Official“ im Namen macht sie nicht zum offiziellen Forum
      const NEU = WER(177);
      await s.w.__attrappe.client.from("chats").insert([{ id: NEU, title: "Official Racing Team", user1_id: WER(3), user2_id: WER(3) }]);
      await s.w.__attrappe.client.from("chat_members").insert([{ chat_id: NEU, user_id: WER(1), role: "member" }]);
      await warte(700);
      ok("Neue Gruppe erscheint ohne Neuladen", !!s.eintrag("Official Racing Team"));
      ok("„Official“ im Namen ist nicht das offizielle Forum", s.wert("isOfficialForum")(NEU) === false && s.wert("isOfficialForum")(FORUM) === true);
      await s.schreibt(NEU, 3, "Willkommen im Team");
      await warte(500);
      ok("Neue Gruppe: Live-Nachricht kommt an", s.eintrag("Official Racing Team").textContent.includes("Willkommen im Team"));
      s.zu();

      // 6. Schneller Chatwechsel bei langsamer Leitung: nie der Verlauf des vorigen Chats
      s = await neu("");
      const echt = s.w.__attrappe.client.from;
      s.w.__attrappe.client.from = (t) => { const q = echt(t); return t !== "messages" ? q : new Proxy(q, { get: (z, n) => (n === "then" ? (ja, nein) => warte(s.wert("activeChatId") === TEAM ? 60 : 900).then(() => z.then(ja, nein)) : (...a) => { z[n](...a); return s.w.__attrappe.client.__letzte = new Proxy(z, { get: (y, k) => (k === "then" ? (ja, nein) => warte(s.wert("activeChatId") === TEAM ? 60 : 900).then(() => y.then(ja, nein)) : (...b) => { y[k](...b); return s.w.__attrappe.client.__letzte; }) }); }) }); };
      s.eintrag("Lena").click();
      await warte(80);
      s.eintrag("Rennteam").click();
      await warte(1700);
      ok("Schneller Wechsel: richtiger Verlauf", s.blasen().includes("Wer fährt den ersten Stint?") && !s.blasen().includes("Hallo <img"), s.blasen().slice(0, 200));
      s.zu();

      // 7. Dateien: nur Vorschaubilder im Verlauf, Original beim Öffnen – und danach nie wieder laden
      const bild = (breite, farbe) => new Promise((r) => { const c = document.createElement("canvas"); c.width = breite; c.height = Math.round(breite * 0.6); const x = c.getContext("2d"); x.fillStyle = farbe; x.fillRect(0, 0, c.width, c.height); c.toBlob(r, "image/jpeg", 0.9); });
      const ort = `${LENA}/${WER(2)}/`, basis = "https://attrappe.test/storage/v1/object/public/chat_attachments/";
      const gross = await bild(1600, "#c8102e"), klein = await bild(320, "#c8102e");
      const mitBildern = (w) => {
        const a = w.__attrappe;
        a.dateien.set(`${ort}chatv_1_eins.jpg`, gross).set(`${ort}chatv_1_eins.vorschau.jpg`, klein).set(`${ort}chatv_2_weg.jpg`, gross).set(`${ort}chatv_2_weg.vorschau.jpg`, klein)
          .set(`${ort}chatv_3_boese.jpg`, new Blob(["<script>parent.__boese=1</script>"], { type: "text/html" })).set(`${ort}chatv_3_boese.vorschau.jpg`, klein);
        ["1_eins", "2_weg", "3_boese"].forEach((n, i) => a.tabellen.messages.push({ id: WER(1000 + i), chat_id: LENA, sender_id: WER(2), text: "", image_url: `${basis}${ort}chatv_${n}.jpg`, created_at: new Date(Date.now() - (9 - i) * 1000).toISOString() }));
      };
      await window.gsraChatMediaClear?.();
      try { await caches.delete("gsra-chat-medien-v1"); localStorage.removeItem("gsra_chat_medien_index"); } catch { /* egal */ }
      s = await neu("", mitBildern);
      await s.chat("Lena", 900);
      ok("Verlauf: ein Aufruf nur für drei Vorschaubilder", s.w.__attrappe.aufrufe.filter((a) => a.startsWith("speicher")).join() === "speicher 3 Links", s.w.__attrappe.aufrufe.filter((a) => a.startsWith("speicher")).join());
      const betrachter = s.d.getElementById("imageModal"), voll = s.d.getElementById("modalImageFull"), kacheln = () => [...s.d.querySelectorAll("#chatMessages img")].filter((i) => /^blob:/.test(i.src));
      const zeig = async (n, ms = 700) => { kacheln()[n].click(); await warte(ms); };
      await zeig(0);
      ok("Betrachter: Original da", betrachter.style.display === "flex" && voll.naturalWidth === 1600 && !voll.classList.contains("laedt"), `${voll.naturalWidth}`);
      ok("Herunterladen mit sprechendem Namen", /^GSRA-Foto \d{4}-\d\d-\d\d\.jpg$/.test(s.d.getElementById("viewerDownloadBtn").download), s.d.getElementById("viewerDownloadBtn").download);
      s.d.getElementById("closeImageModal").click();
      vorher = s.anzahl("speicher");
      await zeig(0, 400);
      ok("Zweites Öffnen ohne Anfrage", s.anzahl("speicher") === vorher && voll.naturalWidth === 1600);
      s.d.getElementById("closeImageModal").click();
      s.w.__attrappe.dateien.delete(`${ort}chatv_2_weg.jpg`);
      await zeig(1);
      const hinweis = s.d.getElementById("viewerStatus").textContent;
      ok("Nicht mehr auf dem Server: verständlicher Hinweis", /nicht mehr auf dem Server/.test(hinweis) && /30 Tage/.test(hinweis) && /ein Jahr/.test(hinweis) && voll.naturalWidth === 320, hinweis);
      s.d.getElementById("closeImageModal").click();
      await zeig(2);
      const getarnt = await s.w.gsraChatMedia.oeffnen(`${basis}${ort}chatv_3_boese.jpg`);
      ok("Getarnte Webseite läuft nie als Seite", (await (await fetch(getarnt.url)).blob()).type === "application/octet-stream");
      s.d.getElementById("closeImageModal").click();
      await warte(1800);
      s.zu();
      s = await neu("", (w) => { mitBildern(w); w.__attrappe.dateien.clear(); });
      await s.chat("Lena", 900);
      await zeig(0);
      ok("Nach dem Neuladen alles vom eigenen Gerät", s.anzahl("speicher") === 0 && s.d.getElementById("modalImageFull").naturalWidth === 1600, s.w.__attrappe.aufrufe.filter((a) => a.startsWith("speicher")).join());
      // Kurz kein Netz: Hinweis mit „Erneut versuchen“
      s.d.getElementById("closeImageModal").click();
      const speicher = s.w.__attrappe.client.storage, vorigerSpeicher = speicher.from;
      speicher.from = (n) => ({ ...vorigerSpeicher(n), createSignedUrls: async () => ({ data: null, error: { message: "Failed to fetch" } }) });
      await zeig(1);
      const nochmal = s.d.querySelector("#viewerStatus button");
      ok("Kein Netz: Knopf „Erneut versuchen“", !!nochmal && /konnte gerade nicht geladen werden/.test(s.d.getElementById("viewerStatus").textContent));
      speicher.from = vorigerSpeicher;
      s.w.__attrappe.dateien.set(`${ort}chatv_2_weg.jpg`, gross);
      nochmal?.click();
      await warte(600);
      ok("Erneut versuchen klappt", s.d.getElementById("modalImageFull").naturalWidth === 1600 && s.d.getElementById("viewerStatus").hidden);
      s.zu();

      // 7b. GSRA-App: Hinweis auf neue Nachrichten über den Titel, mit denselben Regeln wie die Mitteilungen aufs Handy
      s = await neu();
      await warte(500);
      const titel = [];
      new s.w.MutationObserver(() => { if (s.d.title.startsWith("gsra-nachricht:")) titel.push(JSON.parse(s.d.title.slice(15))); }).observe(s.d.head, { subtree: true, childList: true, characterData: true });
      const inApp = async (...a) => { titel.length = 0; await s.schreibt(...a); await warte(450); return titel.at(-1) ?? null; };
      ok("Im Browser kein Hinweis über den Titel", (await inApp(LENA, 2, "Nur im Browser")) === null);
      s.w.gsraAppKann = ["anruf", "nachricht"];
      let h = await inApp(LENA, 2, `Hallo **du** ${s.w.__attrappe.BOESE}`);
      ok("App: Hinweis mit Name, Text und Chat", h?.name?.includes("Lena") && h.von === "" && h.text.startsWith("Hallo du") && h.chat === LENA, JSON.stringify(h));
      h = await inApp(TEAM, 3, "x".repeat(900));
      ok("App: Gruppe nennt Gruppe und Person, Text gekürzt", h?.name?.startsWith("Rennteam") && h.von.length > 1 && h.text.length === 180, JSON.stringify(h));
      ok("App: eigene Nachricht meldet sich nicht", (await inApp(LENA, Number(s.wert("currentUser.id").slice(-12)), "Von mir")) === null);
      ok("App: leise Nachricht meldet sich nicht", (await inApp(LENA, 2, "Leise", { leise: true })) === null);
      ok("App: Forum meldet sich nicht", (await inApp(FORUM, 3, "Im Forum")) === null);
      ok("App: alte Nachricht meldet sich nicht", (await inApp(LENA, 2, "Alt", { created_at: new Date(Date.now() - 600000).toISOString() })) === null);
      h = await inApp(LENA, 2, "Geheim", { expires_at: new Date(Date.now() + 60000).toISOString() });
      ok("App: selbstlöschende Nachricht ohne Text", h?.text === "Neue Nachricht", JSON.stringify(h));
      s.zu();

      // 8. Datenbank noch ohne SQL 076: alles läuft über die alten Wege weiter
      s = await neu("alt=1");
      for (let i = 0; i < 40 && !s.eintrag("Rennteam")?.textContent.includes("Start ist um 19 Uhr"); i++) await warte(100);
      ok("Ohne SQL 076: Liste steht", !!s.eintrag("Lena") && !!s.eintrag("Rennteam") && s.eintrag("Rennteam").textContent.includes("Start ist um 19 Uhr"), s.eintrag("Rennteam")?.textContent);
      await s.chat("Rennteam", 500);
      await s.schreibt(TEAM, 3, "Auch ohne 076 live");
      await warte(400);
      ok("Ohne SQL 076: Live-Nachricht kommt an", s.blasen().includes("Auch ohne 076 live"));
      s.zu();
      s = await neu(); // Schalter zurückstellen
      ok("Schadcode bleibt Text", offen.every((x) => x.w?.__boese === undefined) && window.__boese === undefined);
      ok("Keine Skriptfehler", offen.every((x) => !x.fehler.length), offen.flatMap((x) => x.fehler).join(" | "));
    } catch (e) { aus.abbruch = String(e?.stack ?? e).slice(0, 500); }
    offen.forEach((x) => x.zu());
    return aus;
  };
})();
