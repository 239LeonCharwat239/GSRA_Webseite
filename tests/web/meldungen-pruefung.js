// Prüft im Browser (Mock-Server) das Meldesystem (SQL 092).
//   await meldungenPruefung("nutzer")  eigene Meldungen, Verwarnung, Einspruch, neue Gründe, Link aus der E-Mail
//   await meldungenPruefung("team")    Einsprüche, Begründung, Frist, aufbewahren, löschen
"use strict";
window.meldungenPruefung = async function (nur, { stehen = false } = {}) {
  const warte = (ms) => new Promise((r) => setTimeout(r, ms)), aus = {}, ID = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const bis = async (f, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await warte(40); } return false; };
  let rahmen = null;
  const laden = async (adresse, breite = 1100) => {
    rahmen?.remove();
    rahmen = Object.assign(document.createElement("iframe"), { style: `position:fixed;left:0;top:0;width:${breite}px;height:850px;z-index:99999;background:#000;border:0` });
    document.body.append(rahmen);
    rahmen.src = adresse;
    await new Promise((r) => (rahmen.onload = r));
    const w = rahmen.contentWindow, d = rahmen.contentDocument, $ = (a, wo = d) => wo.querySelector(a), $$ = (a, wo = d) => [...wo.querySelectorAll(a)];
    w.requestAnimationFrame = (g) => w.setTimeout(() => g(performance.now()), 0);
    const s = { w, d, $, $$, dialog: () => $$(".gsra-dialog").pop(), druecken: async (text, wo) => { const b = $$("button", wo ?? s.dialog()).find((x) => x.textContent.trim().startsWith(text)); if (!b) throw new Error(`Knopf „${text}“ fehlt`); b.click(); await warte(150); } };
    return s;
  };
  const teile = {
    async nutzer() {
      let s = await laden(`messenger.html?als=mitglied&langsam=0&alt=0&ohne079=0&ohne091=0&n=${Date.now()}`);
      aus["Punkt am Menü: Es gibt ein Ergebnis"] = await bis(() => s.$("#sidebarMenuBtn.ml-punkt"));
      s.$(".ml-oeffnen").click();
      await bis(() => s.$$(".ml-karte").length === 3);
      aus["Verwarnung und zwei Meldungen mit Stand"] = ["Verwarnung", "kein Verstoß", "Wird geprüft"].every((x) => s.dialog().textContent.includes(x));
      aus["Löschfristen stehen da"] = s.dialog().textContent.includes("30 Tage") && s.dialog().textContent.includes("6 Monate");
      aus["Punkt verschwindet nach dem Ansehen"] = await bis(() => !s.$("#sidebarMenuBtn.ml-punkt"));
      if (stehen) return;
      s.$(".ml-karte.warnung .ml-verweis").click();
      await warte(80);
      const feld = s.dialog().querySelector("textarea"), senden = s.$$("button", s.dialog()).find((b) => b.textContent === "Abschicken");
      feld.value = "kurz"; feld.dispatchEvent(new s.w.Event("input"));
      aus["Zu kurze Begründung geht nicht hinaus"] = senden.disabled;
      feld.value = "Das war ein Missverständnis."; feld.dispatchEvent(new s.w.Event("input"));
      senden.click();
      aus["Einspruch eingelegt"] = await bis(() => s.$(".ml-karte.warnung")?.textContent.includes("wird geprüft"));
      s.$$(".gsra-dialog-close").forEach((x) => x.click());
      s.w.openReportDialog(ID(2), {});
      await warte(100);
      aus["Neun und mehr Gründe"] = s.$$(".gsra-report-reason").length === 10;
      s.$$(".gsra-report-reason").find((b) => b.textContent.includes("Minderjährige")).click();
      aus["Dringend: Hinweis auf 112 und 110"] = !s.$(".gsra-report-notfall").hidden && s.$(".gsra-report-notfall").textContent.includes("112");
      aus["Kein Schadcode im Messenger"] = s.w.__boese === undefined;
      s = await laden(`login.html?als=gast&n=${Date.now()}#einspruch=${ID(977)}`, 390);
      aus["Link aus der E-Mail: Grund und Einspruch ohne Anmeldung"] = await bis(() => s.dialog()?.textContent.includes("gesperrt") && s.dialog().textContent.includes("Einspruch einlegen"));
      aus["Code steht danach nicht mehr in der Adresse"] = s.w.location.hash === "";
      aus["Handy: nichts ragt heraus"] = s.$$(".gsra-dialog *").every((x) => { const r = x.getBoundingClientRect(); return r.width === 0 || r.right <= 391; });
      aus["Kein Schadcode bei der Anmeldung"] = s.w.__boese === undefined;
    },
    async team() {
      const s = await laden(`admin.html?als=admin&langsam=0&alt=0&ohne079=0&ohne091=0&n=${Date.now()}`);
      aus["Zahl am Reiter „Einsprüche“"] = await bis(() => s.$("#countAppeals")?.textContent === "1" && !s.$("#countAppeals").hidden);
      s.$('[data-tab="einsprueche"]').click();
      await bis(() => s.$(".admin-report")?.textContent.includes("Einspruch:"));
      aus["Einspruch mit Begründung und wer entschied"] = s.$(".admin-report").textContent.includes("Mehrfach Werbung") && s.$(".admin-report").textContent.includes("von Max");
      await s.druecken("Stattgeben", s.$(".admin-report"));
      s.dialog().querySelector("textarea").value = "Du hast recht, das tut uns leid.";
      await s.druecken("Stattgeben");
      aus["Entschieden mit Antwort"] = await bis(() => s.$(".admin-report")?.textContent.includes("Stattgegeben") && s.$(".admin-report").textContent.includes("tut uns leid"));
      s.$('[data-tab="offen"]').click();
      await bis(() => s.$$(".admin-btn").some((b) => b.textContent.includes("30 Tage")));
      await s.druecken("30 Tage sperren", s.$(".admin-report"));
      aus["Sperren verlangt eine Begründung"] = Boolean(s.dialog().querySelector("textarea")) && s.dialog().textContent.includes("Einspruch");
      await s.druecken("30 Tage sperren");
      await bis(() => s.$(".admin-empty")?.textContent.includes("Keine offenen"));
      s.$('[data-tab="erledigt"]').click();
      await bis(() => s.$(".admin-frist"));
      aus["Erledigt: Löschdatum steht dabei"] = /gelöscht, der Rest am \d\d\.\d\d\.\d{4}/.test(s.$(".admin-frist").textContent);
      if (stehen) return;
      await s.druecken("Aufbewahren", s.$(".admin-report"));
      aus["Aufbewahren"] = await bis(() => s.$(".admin-frist")?.textContent.includes("aufbewahrt"));
      await s.druecken("Freigeben", s.$(".admin-report"));
      await bis(() => s.$$(".admin-btn").some((b) => b.textContent.includes("Jetzt löschen")));
      await s.druecken("Jetzt löschen", s.$(".admin-report"));
      await s.druecken("Löschen");
      aus["Gelöscht"] = await bis(() => s.$(".admin-empty")?.textContent.includes("Keine erledigten"));
      aus["Kein Schadcode ausgeführt"] = s.w.__boese === undefined;
    },
  };
  for (const t of nur ? [nur] : Object.keys(teile)) { try { await teile[t](); } catch (f) { aus[`${t}: Ablauf`] = String(f.stack ?? f).slice(0, 400); } }
  if (!stehen) rahmen?.remove();
  const schlecht = Object.entries(aus).filter(([, v]) => v !== true);
  return { teil: nur, gut: Object.keys(aus).length - schlecht.length, von: Object.keys(aus).length, schlecht };
};
