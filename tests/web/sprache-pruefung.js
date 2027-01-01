// Prüft im Browser (Mock-Server) die Sprachumstellung (src/sprache.ts).
//   await sprachePruefung("umstellen")       Knopf, Dialog, Einheiten, Nutzertexte bleiben, zurück auf Deutsch
//   await sprachePruefung("seiten", {liste}) öffnet Seiten auf Englisch und meldet, was deutsch geblieben ist
"use strict";
window.sprachePruefung = async function (nur, { liste = null, alle = false } = {}) {
  const warte = (ms) => new Promise((r) => setTimeout(r, ms)), aus = {};
  const bis = async (f, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await warte(40); } return false; };
  let rahmen = null;
  const laden = async (adresse, breite = 1200) => {
    rahmen?.remove();
    rahmen = Object.assign(document.createElement("iframe"), { style: `position:fixed;left:0;top:0;width:${breite}px;height:850px;z-index:99999;background:#000;border:0` });
    document.body.append(rahmen);
    rahmen.src = adresse;
    await new Promise((r) => (rahmen.onload = r));
    const s = {};
    const neu = () => { s.w = rahmen.contentWindow; s.d = rahmen.contentDocument; s.$ = (a) => s.d.querySelector(a); s.$$ = (a) => [...s.d.querySelectorAll(a)]; s.w.requestAnimationFrame = (g) => s.w.setTimeout(() => g(performance.now()), 0); };
    neu();
    s.neu = neu;
    return s;
  };
  const offen = {};
  const teile = {
    async umstellen() {
      localStorage.removeItem("gsra.sprache"); localStorage.removeItem("gsra.einheiten");
      const s = await laden(`messenger.html?als=mitglied&langsam=0&alt=0&ohne079=0&ohne091=0&n=${Date.now()}`);
      aus["Knopf oben zeigt DE"] = await bis(() => s.$(".sp-knopf")?.textContent === "DE");
      aus["Im Fuß steht die Sprache auch"] = Boolean(s.$(".sp-fuss"));
      s.$(".sp-knopf").click();
      const an = () => s.$$(".sp-dialog input:checked").map((x) => x.value).join();
      aus["Dialog: Deutsch und metrisch sind vorgewählt"] = an() === "de,metrisch";
      s.$('.sp-dialog input[value="en"]').click();
      s.$('.sp-dialog input[value="usa"]').click();
      const geladen = new Promise((r) => rahmen.addEventListener("load", r, { once: true }));
      s.$(".sp-dialog .primary").click();
      await geladen;
      s.neu();
      aus["Danach ist alles englisch"] = await bis(() => s.$(".gsra-nav")?.textContent.includes("Race Calendar") && s.$(".sp-knopf")?.textContent === "EN");
      aus["Einheiten gemerkt"] = JSON.parse(localStorage.getItem("gsra.einheiten")).wahl === "usa";
      aus["Seite ist sichtbar"] = s.w.getComputedStyle(s.d.body).visibility === "visible" && s.d.documentElement.lang === "en";
      await bis(() => s.$$(".wa-chat-item, .chat-item").length > 1);
      aus["Kein Schadcode ausgeführt"] = s.w.__boese === undefined;
      // Was Nutzer schreiben, bleibt: eigene Nachricht mit deutschen Wörtern, die auch im Wörterbuch stehen
      const e = s.d.createElement("div");
      e.innerHTML = '<div class="msg-text">Abbrechen</div><p>Abbrechen</p><p>Zuletzt online vor 5 Min.</p><p>12,5 l und 1:45,300</p><select><option>Trocken</option></select>';
      s.d.body.append(e);
      await warte(50);
      const p = [...e.querySelectorAll("p")].map((x) => x.textContent);
      aus["Nachrichten bleiben unübersetzt"] = e.querySelector(".msg-text").textContent === "Abbrechen";
      aus["Später Eingefügtes wird übersetzt, auch mit Zahlen"] = (p[0] === "Cancel" && p[1] === "Last online 5 min ago") || p.join(" | ");
      aus["Dezimalpunkt statt Komma"] = p[2] === "12.5 l and 1:45.300" || p[2];
      aus["Auswahl meldet weiter den deutschen Wert"] = (e.querySelector("option").textContent === "Dry" && e.querySelector("select").value === "Trocken") || e.querySelector("select").value;
      aus["Datum eindeutig"] = s.w.eval('new Date(2027,0,2).toLocaleDateString("de-DE")') === "2 Jan 2027" || s.w.eval('new Date(2027,0,2).toLocaleDateString("de-DE")');
      e.remove();
      localStorage.setItem("gsra.sprache", "de");
      const z = await laden(`index.html?als=gast&n=${Date.now()}`, 390);
      aus["Zurück auf Deutsch, Knopf auch am Handy"] = await bis(() => z.$(".sp-knopf")?.textContent === "DE" && z.$(".gsra-nav").textContent.includes("Rennkalender"));
      aus["Handy: Kopfzeile ragt nicht heraus"] = z.d.documentElement.scrollWidth <= 391 || z.d.documentElement.scrollWidth;
      aus["Mit gesperrtem Wörterbuch bleibt die Seite bedienbar"] = await (async () => {
        localStorage.setItem("gsra.sprache", "en");
        const k = await laden(`impressum.html?als=gast&n=${Date.now()}`);
        k.w.fetch = () => Promise.reject(new Error("weg"));
        return bis(() => k.w.getComputedStyle(k.d.body).visibility === "visible", 3500);
      })();
    },
    async seiten() {
      localStorage.setItem("gsra.sprache", "en");
      for (const a of liste) {
        const s = await laden(`${a}${a.includes("?") ? "&" : "?"}langsam=0&alt=0&ohne079=0&ohne091=0&n=${Date.now()}`);
        await bis(() => s.$(".gsra-nav")?.textContent.includes("Race Calendar"));
        await warte(1100);
        const o = s.w.gsraSprache?.offen() ?? ["kein Skript"];
        // Testdaten der Nachbildung sind deutsch, das sind Nutzertexte
        offen[a.split("?")[0]] = alle ? o : o.slice(0, 60);
        aus[`${a}: kein Schadcode`] = s.w.__boese === undefined;
      }
    },
  };
  try { await teile[nur](); } catch (f) { aus[`${nur}: Ablauf`] = String(f.stack ?? f).slice(0, 400); }
  rahmen?.remove();
  localStorage.removeItem("gsra.sprache"); localStorage.removeItem("gsra.einheiten");
  const schlecht = Object.entries(aus).filter(([, v]) => v !== true);
  return { teil: nur, gut: Object.keys(aus).length - schlecht.length, von: Object.keys(aus).length, schlecht, ...(Object.keys(offen).length ? { offen } : {}) };
};
