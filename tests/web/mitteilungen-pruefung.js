// Prüft im Browser (Mock-Server) das Fenster „Mitteilungen“ und das Angebot im Messenger (src/mitteilungen.ts, SQL 089):
//   await mitteilungenPruefung("fenster")  einschalten, Schalter, Ruhezeit, Geräte, ausschalten, Schadcode im Gerätenamen
//   await mitteilungenPruefung("sonst")    iPhone ohne Installation, abgelehnt, Datenbank noch alt, in der App, Abmelden, anderes Konto
//   await mitteilungenPruefung("angebot")  Karte im Messenger: nicht beim ersten Besuch, höchstens zweimal
// Der Mitteilungs-Dienst des Browsers wird nachgestellt; es geht nichts ins Internet.
"use strict";

window.mitteilungenPruefung = async function (nur) {
  const warte = (ms) => new Promise((r) => setTimeout(r, ms)), aus = {}, MERKER = "gsra-mitteilungen", KEY = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
  const bis = async (f, was, ms = 8000) => { for (const ende = Date.now() + ms; Date.now() < ende; await warte(60)) { const r = await f(); if (r) return r; } throw new Error(`Zeit abgelaufen: ${was}`); };
  const kennung = async (a) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(a)))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
  let rahmen;
  /** Eine Seite mit nachgestelltem Mitteilungs-Dienst und nachgestellter Datenbank */
  const seite = async (pfad, { erlaubnis = "default", antwort = "granted", kann = true, agent = "", app = false, alt = false, breite = 1000, geraete = [], schluessel = KEY } = {}) => {
    rahmen?.remove();
    rahmen = document.createElement("iframe");
    rahmen.style.cssText = `position:fixed;left:0;top:0;width:${breite}px;height:800px;z-index:99999;background:#111`;
    const z = { rufe: [], gemeldet: null, geraete: [...geraete], wahl: { nachrichten: true, anrufe: true, vorschau: true, ruhe_ab: null, ruhe_bis: null, zone: "Europe/Berlin" }, erlaubnis };
    document.body.append(rahmen);
    const vorher = (w) => {
      if (w.__mt) return;
      w.__mt = true;
      if (app) w.gsraAppKann = ["setups", "anruf"];
      if (agent) Object.defineProperty(w.navigator, "userAgent", { get: () => agent });
      const anmeldung = () => z.gemeldet && { endpoint: z.gemeldet, options: { applicationServerKey: Uint8Array.from(atob(KEY.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)).buffer }, toJSON: () => ({ keys: { p256dh: KEY, auth: "a".repeat(22) } }), unsubscribe: async () => { z.gemeldet = null; z.rufe.push("unsubscribe"); return true; } };
      const reg = { pushManager: { getSubscription: async () => anmeldung(), subscribe: async (o) => { z.rufe.push(`subscribe ${o.userVisibleOnly}`); z.gemeldet = "https://fcm.googleapis.com/fcm/send/neu"; return anmeldung(); } } };
      Object.defineProperty(w.navigator, "serviceWorker", { value: { register: async (u) => { z.rufe.push(`register ${u}`); return reg; }, getRegistration: async () => reg, ready: Promise.resolve(reg), addEventListener() {}, controller: null }, configurable: true });
      if (!kann) { delete w.PushManager; delete w.Notification; }
      else Object.defineProperty(w, "Notification", { value: { get permission() { return z.erlaubnis; }, requestPermission: async () => (z.erlaubnis = antwort) }, configurable: true });
    };
    rahmen.src = pfad;
    await bis(() => { try { const w = rahmen.contentWindow; if (w.location.href !== "about:blank") vorher(w); return w.document.readyState === "complete" && w.gsraMitteilungen && w.__attrappe; } catch { return false; } }, `Seite ${pfad}`, 15000);
    const w = rahmen.contentWindow;
    const stand = () => ({ schluessel, geraete: z.geraete, wahl: z.wahl });
    const fehler = () => ({ __fehler: "Could not find the function public.push_stand in the schema cache" });
    Object.assign(w.__attrappe.rpc, alt ? { push_stand: fehler } : {
      push_stand: stand,
      push_anmelden: async (x) => { z.rufe.push(`an ${x._name}`); z.geraete = z.geraete.filter((g) => g.id !== "neu").concat({ id: "neu", name: x._name, art: "web", seit: new Date().toISOString(), zuletzt: null, kennung: z.neu }); return stand(); },
      push_abmelden: (x) => { z.rufe.push(`ab ${x._id ?? x._adresse.slice(-3)}`); z.geraete = z.geraete.filter((g) => (x._id ? g.id !== x._id : g.id !== "neu")); return stand(); },
      push_wahl_setzen: (x) => { z.rufe.push("wahl"); z.wahl = { ...x._wahl }; return stand(); },
      push_testen: () => { z.rufe.push("test"); return null; },
    });
    z.neu = await kennung("https://fcm.googleapis.com/fcm/send/neu");
    const box = () => w.document.querySelector(".mt-dialog"), knopf = (t) => [...(box()?.querySelectorAll("button") ?? [])].find((b) => b.textContent.trim() === t);
    return { w, d: w.document, z, box, knopf, text: () => box()?.innerText ?? "", auf: async () => { w.gsraMitteilungen(); await bis(() => box() && !/Einen Moment/.test(box().innerText), "Fenster"); } };
  };
  const gleich = (ist, soll, text) => { if (JSON.stringify(ist) !== JSON.stringify(soll)) throw new Error(`${text}: ${JSON.stringify(ist)} statt ${JSON.stringify(soll)}`); };
  const zaehler = () => { let n = 0; return Object.assign((ist, soll, text) => { gleich(ist, soll, text); n++; }, { n: () => n }); };

  const pruefungen = {
    async fenster() {
      const ok = zaehler();
      localStorage.removeItem(MERKER);
      const s = await seite("/dashboard.html?als=mitglied", { geraete: [{ id: "alt", name: "<img src=x onerror=\"window.boese=1\">", art: "web", seit: "2026-12-01T10:00:00Z", zuletzt: "2026-12-29T10:00:00Z", kennung: "0000000000000000" }] });
      const menue = s.d.getElementById("mitteilungenBtn");
      ok(Boolean(menue) && /Mitteilungen/.test(menue.textContent), true, "Menüpunkt im Profil-Menü");
      menue.click();
      await bis(() => s.knopf("Einschalten"), "Knopf Einschalten");
      ok(/Auf diesem Gerät aus/.test(s.text()), true, "Lage: aus");
      ok([s.w.boese ?? 0, s.box().querySelectorAll("img").length, s.text().includes("<img src=x")], [0, 0, true], "Gerätename bleibt Text");
      s.knopf("Einschalten").click();
      await bis(() => /Eingeschaltet auf diesem Gerät/.test(s.text()), "eingeschaltet");
      ok(s.z.rufe.slice(0, 2), ["register /sw.js", "subscribe true"], "erst Service Worker, dann anmelden");
      ok(s.z.rufe.some((r) => /^an .+ auf Windows|^an /.test(r)), true, "Gerät in der Datenbank");
      ok(/\(dieses Gerät\)/.test(s.text()), true, "dieses Gerät ist gekennzeichnet");
      ok(Boolean(JSON.parse(localStorage.getItem(MERKER)).wer), true, "gemerkt, wem das Gerät gehört");
      s.knopf("Ausprobieren").click();
      await bis(() => s.z.rufe.includes("test"), "Probe");
      await bis(() => s.knopf("Ausprobieren") && !s.knopf("Ausprobieren").disabled, "wieder bereit");
      const feld = (n) => s.box().querySelector(`input[name="mt-${n}"]`);
      feld("vorschau").click();
      await bis(() => s.z.wahl.vorschau === false && feld("vorschau") && !feld("vorschau").checked, "Vorschau aus");
      ok([s.z.wahl.nachrichten, s.z.wahl.anrufe], [true, true], "die anderen bleiben an");
      feld("ruhe").click();
      await bis(() => s.box().querySelectorAll('input[type="time"]').length === 2, "Ruhezeit");
      ok([s.z.wahl.ruhe_ab, s.z.wahl.ruhe_bis, s.z.wahl.vorschau], ["22:00", "07:00", false], "Ruhezeit mit Vorschlag");
      const von = s.box().querySelector('input[type="time"]');
      von.value = "23:30";
      von.dispatchEvent(new s.w.Event("change"));
      await bis(() => s.z.wahl.ruhe_ab === "23:30", "Uhrzeit geändert");
      ok(s.z.wahl.ruhe_bis, "07:00", "Ende bleibt");
      [...s.box().querySelectorAll(".mt-geraet button")][0].click();
      await bis(() => s.z.rufe.includes("ab alt") && s.box().querySelectorAll(".mt-geraet").length === 1, "anderes Gerät entfernt");
      s.knopf("Ausschalten").click();
      await bis(() => /Auf diesem Gerät aus/.test(s.text()), "ausgeschaltet");
      ok([s.z.rufe.includes("ab neu"), s.z.rufe.includes("unsubscribe"), JSON.parse(localStorage.getItem(MERKER)).wer], [true, true, ""], "überall abgemeldet");
      // Handy: nichts ragt hinaus
      rahmen.style.width = "390px";
      await warte(150);
      ok(s.box().getBoundingClientRect().right <= 390 && s.d.documentElement.scrollWidth <= 390, true, "passt auf 390 Pixel");
      return ok.n();
    },
    async sonst() {
      const ok = zaehler();
      localStorage.removeItem(MERKER);
      let s = await seite("/impressum.html?als=mitglied", { kann: false, agent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1", breite: 390 });
      await s.auf();
      ok([/Home-Bildschirm liegt/.test(s.text()), /Tippe in Safari auf „Teilen“/.test(s.text()), Boolean(s.knopf("Einschalten"))], [true, true, false], "iPhone im Browser: erst installieren, mit Anleitung");
      s = await seite("/impressum.html?als=mitglied", { antwort: "denied" });
      await s.auf();
      s.knopf("Einschalten").click();
      await bis(() => /blockiert Mitteilungen/.test(s.d.body.innerText), "Hinweis bei abgelehnter Erlaubnis");
      ok([s.z.rufe.some((r) => r.startsWith("an ")), Boolean(s.knopf("Einschalten"))], [false, true], "abgelehnt: nichts angemeldet, Knopf bleibt");
      s = await seite("/impressum.html?als=mitglied", { schluessel: null });
      await s.auf();
      ok(s.knopf("Wird gerade eingerichtet …")?.disabled, true, "Server noch nicht bereit");
      s = await seite("/impressum.html?als=mitglied", { alt: true });
      await s.auf();
      ok(/gleich verfügbar/.test(s.text()), true, "Datenbank noch alt: ruhiger Hinweis");
      s = await seite("/impressum.html?als=mitglied", { app: true });
      const m = s.d.getElementById("mitteilungenBtn");
      ok(m ? s.w.getComputedStyle(m).display : "none", "none", "in der GSRA-App kein Menüpunkt");
      // Abmelden vom Konto meldet auch das Gerät ab
      s = await seite("/impressum.html?als=mitglied", { erlaubnis: "granted" });
      await s.auf();
      s.knopf("Einschalten").click();
      await bis(() => /Eingeschaltet/.test(s.text()), "an");
      await s.w.gsraMitteilungenAb();
      ok([s.z.rufe.includes("ab neu"), s.z.rufe.includes("unsubscribe")], [true, true], "Abmelden vom Konto");
      return ok.n();
    },
    async angebot() {
      const ok = zaehler();
      localStorage.removeItem(MERKER);
      const karte = (s) => s.d.querySelector(".mt-angebot"), lies = () => JSON.parse(localStorage.getItem(MERKER) ?? "{}");
      let s = await seite("/messenger.html?als=mitglied");
      await bis(() => lies().spaeter, "erster Besuch gemerkt", 14000);
      ok(Boolean(karte(s)), false, "beim ersten Besuch kein Angebot");
      localStorage.setItem(MERKER, JSON.stringify({ spaeter: Date.now() - 1 }));
      s = await seite("/messenger.html?als=mitglied", { breite: 390 });
      await bis(() => karte(s), "Angebot", 14000);
      const r = karte(s).getBoundingClientRect();
      ok(r.left >= 0 && r.right <= 390, true, "Karte passt aufs Handy");
      [...karte(s).querySelectorAll("button")].find((b) => b.textContent === "Später").click();
      ok([Boolean(karte(s)), lies().mal, lies().spaeter > Date.now() + 29 * 864e5], [false, 1, true], "Später: ein Monat Ruhe");
      localStorage.setItem(MERKER, JSON.stringify({ mal: 2, spaeter: 1 }));
      s = await seite("/messenger.html?als=mitglied");
      await warte(10500);
      ok(Boolean(karte(s)), false, "nie öfter als zweimal");
      return ok.n();
    },
  };
  for (const [name, f] of Object.entries(pruefungen)) {
    if (nur && nur !== name) continue;
    try { aus[name] = `${await f()} Fälle ok`; } catch (e) { aus[name] = `FEHLER ${e.message}`; }
  }
  rahmen?.remove();
  localStorage.removeItem(MERKER);
  return aus;
};
