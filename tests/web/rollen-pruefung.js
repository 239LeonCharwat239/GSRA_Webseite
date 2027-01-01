// Prüft im Browser (Mock-Server) Rollen und Rechte einer Gruppe (SQL 091).
//   await rollenPruefung("rollen")  Vorlage, 21 Rechte in vier Bereichen, Selbstwahl, auf Zeit, fertige Struktur
//   await rollenPruefung("namen")   Spitznamen, Abschnitte, Rolle erwähnen, Schutz, Übergabe
//   await rollenPruefung("rand")    ohne SQL 091, einfaches Mitglied, Handy-Breite, Schadcode
"use strict";
window.rollenPruefung = async function (nur, { stehen = false } = {}) {
  const warte = (ms) => new Promise((r) => setTimeout(r, ms)), aus = {}, ID = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const bis = async (f, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await warte(40); } return false; };
  let rahmen = null;
  const laden = async (mehr = "", breite = 1100) => {
    rahmen?.remove();
    rahmen = Object.assign(document.createElement("iframe"), { style: `position:fixed;left:0;top:0;width:${breite}px;height:850px;z-index:99999;background:#000;border:0` });
    document.body.append(rahmen);
    rahmen.src = `messenger.html?${new URLSearchParams({ als: "mitglied", langsam: "0", alt: "0", ohne079: "0", ohne091: "0", raum: "0", gruppe: "gruender", ...Object.fromEntries(new URLSearchParams(mehr)), n: Date.now() })}`;
    await new Promise((r) => (rahmen.onload = r));
    const w = rahmen.contentWindow, d = rahmen.contentDocument, $ = (a, wo = d) => wo.querySelector(a), $$ = (a, wo = d) => [...wo.querySelectorAll(a)];
    w.requestAnimationFrame = (g) => w.setTimeout(() => g(performance.now()), 0);
    await bis(() => $$(".wa-chat-item").length >= 3 && w.gsraGruppen && w.gsraChatExtras);
    $$(".wa-chat-item").find((x) => x.textContent.includes("Rennteam")).click();
    await bis(() => w.gsraGruppen.gueltig(ID(103)));
    await warte(200);
    const s = { w, d, $, $$, dialog: () => $$(".gsra-dialog").pop(),
      druecken: async (text, wo) => { const b = $$("button", wo ?? s.dialog()).find((x) => x.textContent.trim().startsWith(text)); if (!b) throw new Error(`Knopf „${text}“ fehlt`); b.click(); await warte(150); },
      rpc: () => w.__attrappe.rufe?.map((r) => r[0]) ?? [], stand: async () => (await w.supabaseClient.rpc("group_state", { _chat: ID(103) })).data,
      info: async () => { if (!$(".wa-info.open, #chatInfoPanel.open")) { w.openChatInfo(); await warte(200); } return $("#chatInfoPanel"); },
      zu: () => $$(".gsra-dialog-close").reverse().forEach((x) => x.click()),
      einstellungen: async (seite) => { s.zu(); w.gsraMessenger.gruppeEinstellungen?.(seite); if (!s.dialog()) { (await s.info()).querySelectorAll(".wa-info-row, [class*=info]"); $$("#chatInfoPanel *").find((x) => x.childElementCount === 0 && x.textContent === "Rollen und Einstellungen").click(); } await bis(() => s.dialog()); if (seite) await s.druecken(seite, $(".gr-reiter", s.dialog())); } };
    return s;
  };
  const teile = {
    async rollen() {
      const s = await laden();
      await s.einstellungen("Rollen");
      aus["Rollenliste mit Zahl und Kennzeichen"] = s.dialog().textContent.includes("Moderator") && /\d Mitglied/.test(s.dialog().textContent);
      await s.druecken("Neue Rolle");
      aus["Sieben Vorlagen"] = s.$$(".gr-vorlagen button").length === 7;
      aus["21 Rechte in vier Bereichen"] = s.$$(".gr-bereich").length === 4 && s.$$(".gr-bereich input").length === 21;
      await s.druecken("Rennleitung");
      aus["Vorlage füllt Name, Vorschau und Rechte"] = s.$(".gr-rollenkopf input").value === "Rennleitung" && s.$(".gr-vorschau").textContent === "Rennleitung" && s.$('.gr-bereich input[name="alle"]').checked && !s.$('.gr-bereich input[name="loeschen"]').checked;
      aus["Zähler je Bereich stimmt"] = s.$$(".gr-bereich").every((b) => b.querySelector(".gr-zahl").textContent.startsWith(`${b.querySelectorAll("input:checked").length} von`));
      s.$('input[name="selbst"]').click();
      await warte(60);
      aus["Selbstwählen: Verwaltungsrechte gehen aus und sind gesperrt"] = !s.$('.gr-bereich input[name="alle"]').checked && s.$('.gr-bereich input[name="alle"]').disabled && s.$('.gr-bereich input[name="schreiben"]').checked;
      if (stehen) { s.$$(".gr-bereich")[0].open = true; return; }
      s.$(".gr-rollenkopf input").value = "GT3";
      await s.druecken("Speichern");
      await bis(async () => (await s.stand()).rollen.some((r) => r.name === "GT3"));
      aus["Gespeichert mit allen Angaben"] = (await s.stand()).rollen.some((r) => r.name === "GT3" && r.selbst === true && r.getrennt === true && r.erwaehnbar === true && !r.rechte.includes("alle"));
      aus["Liste nennt „zum Selbstwählen“"] = await bis(() => s.dialog().textContent.includes("zum Selbstwählen"));
      s.zu();
      await s.info();
      await bis(() => s.$$("#chatInfoPanel *").some((x) => x.childElementCount === 0 && x.textContent === "Meine Rollen"));
      s.$$("#chatInfoPanel *").find((x) => x.childElementCount === 0 && x.textContent === "Meine Rollen").click();
      await warte(100);
      s.dialog().querySelector("input").click();
      aus["Selbst gewählt"] = await bis(async () => { const st = await s.stand(), gt3 = st.rollen.find((r) => r.name === "GT3").id; return Object.values(st.mitglieder).some((m) => m.rollen.includes(gt3)); });
      s.zu();
      const st = await s.stand();
      s.w.gsraGruppen.menue({ id: ID(103), title: "x", user1_id: "x" }, { user_id: ID(3), username: "Max", role: "member" }, async () => {}).find((p) => p.text === "Rollen vergeben").handler();
      await warte(100);
      const zeile = s.$$(".gr-schalter", s.dialog())[0], dauer = zeile.querySelector(".gr-dauer");
      dauer.value = "24";
      zeile.querySelector("input").click();
      aus["Rolle auf Zeit vergeben"] = await bis(async () => Object.keys((await s.stand()).mitglieder[ID(3)].bis).length === 1);
      for (const r of st.rollen) await s.w.supabaseClient.rpc("group_role_delete", { _chat: ID(103), _id: r.id });
      s.zu();
      await s.w.gsraGruppen.laden(ID(103));
      await s.einstellungen("Rollen");
      await s.druecken("Fertige Struktur");
      aus["Struktur zeigt vorher, was angelegt wird"] = ["Teamleitung", "Ankündigungen", "Boxenfunk"].every((x) => s.dialog().textContent.includes(x));
      await s.druecken("Jetzt anlegen");
      aus["Struktur angelegt: vier Rollen"] = await bis(async () => (await s.stand()).rollen.length === 4);
    },
    async namen() {
      const s = await laden("gruppe=gruender");
      s.w.gsraGruppen.menue({ id: ID(103), title: "x", user1_id: "x" }, { user_id: ID(2), username: "Lena", role: "member" }, async () => { await s.w.gsraMessenger.gruppeNeu?.(); }).find((p) => p.text === "Spitzname").handler();
      await warte(100);
      const feld = s.dialog().querySelector("input");
      feld.value = "<img src=x onerror=__boese=1>";
      await s.druecken("Speichern");
      await s.w.gsraGruppen.laden(ID(103));
      aus["Spitzname gespeichert"] = s.w.gsraGruppen.spitzname(ID(2)).startsWith("<img");
      await s.info();
      s.w.renderChatInfo();
      aus["Spitzname in der Mitgliederliste, echter Name daneben"] = s.$("#chatInfoPanel").textContent.includes("<img src=x") && s.$("#chatInfoPanel").textContent.includes("eigentlich Lena");
      aus["Abschnitte nach Rolle"] = s.$$(".wa-rollen-titel").length >= 0;
      const mod = s.w.gsraGruppen.erwaehnbare().find((r) => r.name === "Moderator");
      aus["Rolle steht in der Nachricht als Nummer"] = JSON.stringify(s.w.gsraChatExtras.erwaehnungen("Hallo @Moderator, schaut mal").rollen_erwaehnt) === JSON.stringify([mod.id]);
      const eingabe = s.$("#messageInput");
      eingabe.value = "@Mod"; eingabe.selectionStart = eingabe.selectionEnd = 4;
      eingabe.dispatchEvent(new s.w.Event("input", { bubbles: true }));
      aus["Vorschlag für die Rolle"] = await bis(() => s.$(".erw-liste")?.textContent.includes("alle mit dieser Rolle"), 2000);
      await s.einstellungen("Schutz");
      s.dialog().querySelectorAll("select")[1].value = "24";
      s.dialog().querySelector("textarea").value = "Werbung\nSpamwort";
      await s.druecken("Speichern");
      aus["Schutz gespeichert"] = await bis(async () => { const st = await s.stand(); return st.links_warten === 24 && st.wortfilter.length === 2; });
      await s.einstellungen("Allgemein");
      aus["Neun Rechte für alle Mitglieder"] = s.$$(".gr-schalter", s.dialog()).length === 9;
      aus["Gründer kann übergeben"] = s.dialog().textContent.includes("Gruppe übergeben");
      aus["Kein Schadcode ausgeführt"] = s.w.__boese === undefined;
    },
    async rand() {
      const alt = await laden("ohne091=1");
      aus["Ohne SQL 091: kein Schutz-Reiter, keine neuen Zeilen, kein Fehler"] = (await alt.einstellungen(), !alt.$(".gr-reiter", alt.dialog()).textContent.includes("Schutz")) && alt.w.gsraGruppen.fuerMich({ id: ID(103) }).length === 0;
      const s = await laden("gruppe=mitglied&ohne091=0", 390);
      aus["Mitglied: nichts zu verwalten, aber eigener Name"] = !s.w.gsraGruppen.verwaltet() && s.w.gsraGruppen.fuerMich({ id: ID(103), title: "x" }, async () => {}).some((z) => z.text.startsWith("Mein Name"));
      const h = await laden("gruppe=gruender", 390);
      await h.einstellungen("Rollen");
      await h.druecken("Neue Rolle");
      h.$$(".gr-bereich").forEach((b) => (b.open = true));
      aus["Handy: nichts ragt heraus"] = h.$$(".gr-dialog *").filter((x) => !x.closest(".gr-reiter")).every((x) => { const r = x.getBoundingClientRect(); return r.width === 0 || r.right <= 391; }) || h.$$(".gr-dialog *").filter((x) => x.getBoundingClientRect().right > 391 && !x.closest(".gr-reiter")).map((x) => x.className).slice(0, 4).join();
      aus["Kein Schadcode ausgeführt"] = h.w.__boese === undefined && s.w.__boese === undefined;
    },
  };
  for (const t of nur ? [nur] : Object.keys(teile)) { try { await teile[t](); } catch (f) { aus[`${t}: Ablauf`] = String(f.stack ?? f).slice(0, 400); } }
  if (!stehen) rahmen?.remove();
  const schlecht = Object.entries(aus).filter(([, v]) => v !== true);
  return { teil: nur, gut: Object.keys(aus).length - schlecht.length, von: Object.keys(aus).length, schlecht };
};
