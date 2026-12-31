// Prüft im Browser (Mock-Server, angemeldet als Mitglied) die heiklen Abläufe im Messenger:  await messengerPruefung()
// Fund 22.12.2026: Beim Chatwechsel während des Sendens landete eine Nachricht im falschen Chat; Antwort, Bearbeiten und
// getippter Text blieben stehen; Bearbeiten, Löschen und Favoriten meldeten Erfolg, auch wenn die Datenbank ablehnte.
"use strict";

window.messengerPruefung = async function () {
  const warte = (ms) => new Promise((r) => setTimeout(r, ms));
  const rahmen = document.createElement("iframe");
  rahmen.style.cssText = "position:fixed;left:0;top:0;width:1300px;height:860px;z-index:99999;background:#000";
  document.body.append(rahmen);
  const aus = {};
  // Entwürfe früherer Durchläufe überstehen seit SQL 085 das Neuladen: vorher wegräumen
  delete window.top.__schreib085;
  Object.keys(localStorage).filter((k) => k.startsWith("gsra_merker_entwurf:")).forEach((k) => localStorage.removeItem(k));
  const bis = async (f, ms = 4000) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await warte(40); } return false; };
  const laden = async () => {
    rahmen.src = `messenger.html?als=mitglied&langsam=0&n=${Date.now()}`;
    await new Promise((r) => (rahmen.onload = r));
    const w = rahmen.contentWindow, d = rahmen.contentDocument;
    await bis(() => d.querySelectorAll(".wa-chat-item").length >= 2);
    const chat = async (text) => { [...d.querySelectorAll(".wa-chat-item")].find((e) => e.textContent.includes(text)).click(); await warte(250); };
    const tabelle = async (name, spalte, wert) => (await w.supabaseClient.from(name).select("*").eq(spalte, wert)).data;
    return { w, d, chat, tabelle, eingabe: d.getElementById("messageInput"), wert: (ausdruck) => w.eval(ausdruck) };
  };
  const ZWEI = "00000000-0000-4000-8000-000000000102", DREI = "00000000-0000-4000-8000-000000000103";
  const dritterChat = async (s) => {
    const ich = s.wert("currentUser.id"), andere = (await s.tabelle("profiles", "username", "Max Bremser"))[0].id, muster = (await s.w.supabaseClient.from("chats").select("*")).data.find((c) => !c.title);
    await s.w.supabaseClient.from("chats").insert([{ id: DREI, title: null, user1_id: ich, user2_id: andere, created_at: new Date().toISOString() }]);
    await s.wert("loadUserChats()");
    await warte(150);
    return muster.id;
  };

  try {
    // 1. Foto senden und währenddessen den Chat wechseln
    let s = await laden();
    const lena = await dritterChat(s);
    await s.chat("Lena");
    const speicher = s.w.supabaseClient.storage, von = speicher.from.bind(speicher);
    s.w.supabaseClient.storage.from = (n) => ({ ...von(n), upload: async () => { await warte(600); return { data: { path: "x" }, error: null }; }, getPublicUrl: (p) => ({ data: { publicUrl: `https://beispiel.test/${p}` } }) });
    const bild = await new Promise((r) => { const c = document.createElement("canvas"); c.width = c.height = 40; c.toBlob(r, "image/png"); });
    s.wert("addMediaFiles")([new s.w.File([bild], "foto.png", { type: "image/png" })]);
    s.eingabe.value = "Nur für Lena";
    s.d.getElementById("chatForm").requestSubmit();
    await warte(150);
    await s.chat("Max Bremser");
    s.eingabe.value = "Entwurf für Max";
    await warte(2600);
    const beiLena = (await s.tabelle("messages", "text", "Nur für Lena")).map((m) => m.chat_id);
    aus["Nachricht im richtigen Chat"] = beiLena.length === 1 && beiLena[0] === lena;
    aus["Entwurf im anderen Chat bleibt stehen"] = s.eingabe.value === "Entwurf für Max";
    await s.chat("Lena");
    aus["Gesendeter Text ist weg"] = s.eingabe.value === "";
    await s.chat("Max Bremser");
    aus["Entwurf ist nach dem Wechsel wieder da"] = s.eingabe.value === "Entwurf für Max";

    // 2. Antworten und Bearbeiten enden beim Chatwechsel
    s = await laden();
    await dritterChat(s);
    await s.chat("Lena");
    [...s.d.querySelectorAll(".wa-msg-dropdown button")].find((b) => b.textContent.includes("Antworten")).click();
    const antwort = s.wert("replyingToId");
    await s.chat("Max Bremser");
    aus["Antwort wandert nicht in den anderen Chat"] = !!antwort && s.wert("replyingToId") === null && !s.d.getElementById("replyPreviewBanner").checkVisibility();
    await s.chat("Lena");
    aus["Antwort ist im alten Chat wieder da"] = s.wert("replyingToId") === antwort;

    // 3. Datenbank lehnt ab: ehrlich melden, nichts verlieren
    s = await laden();
    await s.w.supabaseClient.from("messages").insert([{ id: DREI, chat_id: ZWEI, sender_id: s.wert("currentUser.id"), text: "Alter Text" }]);
    await s.chat("Lena");
    const echt = s.w.supabaseClient.from.bind(s.w.supabaseClient);
    const ablehnen = (name) => { s.w.supabaseClient.from = (t) => { const q = echt(t); return t !== name ? q : new Proxy(q, { get: (z, n) => (["update", "delete", "insert"].includes(n) ? () => { const nein = new Proxy({}, { get: (_, k) => (k === "then" ? (ja) => Promise.resolve({ data: null, error: { message: "abgelehnt" } }).then(ja) : () => nein) }); return nein; } : z[n]) }); }; };
    const meldungen = () => [...s.d.querySelectorAll("[class*=toast]")].map((e) => e.textContent).join(" ");
    [...s.d.querySelectorAll(".wa-msg-dropdown button")].find((b) => b.textContent.includes("Bearbeiten")).click();
    s.eingabe.value = "Neuer Text";
    ablehnen("messages");
    s.d.getElementById("chatForm").requestSubmit();
    await warte(400);
    aus["Bearbeiten abgelehnt: Text bleibt, Meldung kommt"] = s.eingabe.value === "Neuer Text" && s.wert("editingMessageId") === DREI && /nicht/i.test(meldungen());
    ablehnen("chat_favorites");
    s.d.querySelector(".wa-favorite-btn").click();
    await warte(250);
    aus["Favorit abgelehnt: Stern bleibt aus"] = !s.d.querySelector(".wa-favorite-btn.favorited");
    ablehnen("chats");
    s.d.getElementById("deleteChatBtn").click();
    await warte(150);
    s.d.querySelector(".gsra-dialog-btn.danger, .gsra-dialog-btn.primary").click();
    await warte(500);
    aus["Löschen abgelehnt: kein „gelöscht“"] = !/wurde gelöscht/.test(meldungen());
  } catch (e) { aus.abbruch = String(e?.stack ?? e).slice(0, 400); }
  rahmen.remove();
  return aus;
};
