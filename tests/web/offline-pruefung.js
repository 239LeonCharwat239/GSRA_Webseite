// Prüft im Browser (Mock-Server), wie die Seiten in der GSRA-App ohne Internet weiterarbeiten (supabase-client.js, src/sw.ts):
//   await offlinePruefung("daten")     gemerkte Antworten: lesen ja, schreiben nie, je Konto, Ablauf, Abmelden, Browser ohne App
//   await offlinePruefung("anmeldung") angemeldet bleiben ohne Netz, auch mit Zwei-Faktor
//   await offlinePruefung("seiten")    Service Worker: Seiten kommen ohne Server vom PC (nutzt den Mock-Server, räumt danach auf)
"use strict";

window.offlinePruefung = async function (nur) {
  const warte = (ms) => new Promise((r) => setTimeout(r, ms)), aus = {};
  const DB = "https://mqqyvpmddaastacldbyy.supabase.co", ANMELDUNG = "sb-mqqyvpmddaastacldbyy-auth-token";
  const b64 = (o) => btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
  const sitzung = (id, { aal = "aal1", faktor = false } = {}) => ({ access_token: `${b64({ alg: "x" })}.${b64({ sub: id, aal })}.x`, refresh_token: "r", expires_at: 1, user: { id, factors: faktor ? [{ status: "verified" }] : [] } });
  const quelle = await (await fetch("/supabase-client.js")).text();
  const alteAnmeldung = localStorage.getItem(ANMELDUNG);
  let rahmen;
  /** supabase-client.js in einem leeren Rahmen starten; „netz“ antwortet statt des Internets, gezählt wird jede echte Anfrage */
  const starten = async ({ app = true, als = "nutzer-a", ...mehr } = {}) => {
    rahmen?.remove();
    rahmen = document.createElement("iframe");
    rahmen.style.cssText = "position:fixed;left:0;top:0;width:900px;height:500px;z-index:99999;background:#111";
    document.body.append(rahmen);
    const w = rahmen.contentWindow, d = rahmen.contentDocument;
    if (als) localStorage.setItem(ANMELDUNG, JSON.stringify(sitzung(als, mehr))); else localStorage.removeItem(ANMELDUNG);
    if (app) w.gsraAppKann = ["setups"];
    const n = { an: true, anfragen: [], antwort: () => new w.Response(JSON.stringify([{ wert: 1 }]), { status: 200, headers: { "content-type": "application/json", "content-range": "0-0/7" } }) };
    w.fetch = async (ziel, o) => { n.anfragen.push(`${o?.method ?? "GET"} ${String(ziel).slice(DB.length)}`); if (!n.an) throw new w.TypeError("Failed to fetch"); return n.antwort(String(ziel), o); };
    const hoerer = [], netzfehler = { name: "AuthRetryableFetchError" };
    const auth = {
      getSession: async () => (n.an ? { data: { session: JSON.parse(localStorage.getItem(ANMELDUNG)) }, error: null } : { data: { session: null }, error: netzfehler }),
      getUser: async () => (n.an ? { data: { user: { id: als } }, error: null } : { data: { user: null }, error: netzfehler }),
      mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: "vom Server", nextLevel: "vom Server" }, error: null }) },
      onAuthStateChange: (f) => { hoerer.push(f); return { data: { subscription: { unsubscribe() {} } } }; },
    };
    let holen = null;
    w.supabase = { createClient: (_u, _k, o) => { holen = o.global.fetch; return { auth, rpc() {}, from() {}, channel() {}, removeChannel() {} }; } };
    const s = d.createElement("script");
    s.textContent = quelle;
    d.head.append(s);
    if (!holen) throw new Error("createClient bekam kein fetch");
    const lesen = async (pfad, o) => { try { const r = await holen(DB + pfad, o); return { ok: r.ok, status: r.status, text: await r.text(), bereich: r.headers.get("content-range"), alt: r.headers.has("x-gsra-stand") }; } catch (e) { return { wirft: e.name }; } };
    const hinweis = () => { const h = d.querySelector(".lade-hinweis"); return h && !h.hidden ? h.textContent : ""; };
    return { w, d, n, auth, lesen, hinweis, ereignis: (was) => hoerer.forEach((f) => f(was)), rpc: (name, inhalt = {}) => lesen(`/rest/v1/rpc/${name}`, { method: "POST", body: JSON.stringify(inhalt) }) };
  };
  const gleich = (ist, soll, text) => { if (JSON.stringify(ist) !== JSON.stringify(soll)) throw new Error(`${text}: ${JSON.stringify(ist)} statt ${JSON.stringify(soll)}`); };
  const leeren = async () => { const s = await starten(); await s.w.gsraOfflineLeeren(); };

  const pruefungen = {
    async daten() {
      await leeren();
      let s = await starten(), z = 0;
      const ok = (ist, soll, text) => { gleich(ist, soll, text); z++; };
      await s.lesen("/rest/v1/setups?select=*");
      await s.rpc("chat_uebersicht", { _n: 1 });
      await s.rpc("setup_speichern", { x: 1 });
      await s.lesen("/rest/v1/plaene?bis=gte.2026-12-30T10:11:12.000Z&art=eq.a");
      await warte(250);
      s.n.an = false;
      const da = await s.lesen("/rest/v1/setups?select=*");
      ok([da.ok, da.text, da.bereich, da.alt], [true, '[{"wert":1}]', "0-0/7", true], "gelesene Liste ist noch da, mit Anzahl");
      ok(/Du bist offline\. Du siehst den Stand von heute/.test(s.hinweis()), true, "Hinweis mit Zeitpunkt");
      ok((await s.rpc("chat_uebersicht", { _n: 1 })).alt, true, "Lese-Funktion");
      ok((await s.rpc("chat_uebersicht", { _n: 2 })).wirft, "TypeError", "andere Frage, andere Antwort");
      ok((await s.lesen("/rest/v1/plaene?bis=gte.2026-12-31T08:00:00.000Z&art=eq.a")).alt, true, "nur die Uhrzeit ist anders");
      ok((await s.lesen("/rest/v1/plaene?bis=gte.2026-12-31T08:00:00.000Z&art=eq.b")).wirft, "TypeError", "ein anderer Filter bekommt nichts Falsches");
      ok((await s.rpc("setup_speichern", { x: 1 })).wirft, "TypeError", "Schreiben wird nie vorgetäuscht");
      ok(/Senden und Speichern geht wieder/.test(s.hinweis()), true, "Hinweis beim Speichern");
      ok((await s.lesen("/rest/v1/setups?id=eq.1", { method: "DELETE" })).wirft, "TypeError", "Löschen ebenso");
      const vorher = s.n.anfragen.length;
      await s.lesen("/rest/v1/setups?select=*");
      ok(s.n.anfragen.length, vorher, "bekannt offline: fragt nicht erst nach");
      ok(s.d.querySelectorAll(".lade-hinweis").length, 1, "genau ein Hinweis");

      s = await starten({ als: "nutzer-b" });
      s.n.an = false;
      ok((await s.lesen("/rest/v1/setups?select=*")).wirft, "TypeError", "anderes Konto sieht nichts davon");
      s = await starten();
      s.n.antwort = () => new s.w.Response("x".repeat(700_000), { status: 200 });
      await s.lesen("/rest/v1/riesig?select=*");
      s.n.antwort = () => new s.w.Response("{}", { status: 403 });
      await s.lesen("/rest/v1/verboten?select=*");
      await warte(250);
      s.n.an = false;
      ok((await s.lesen("/rest/v1/riesig?select=*")).wirft, "TypeError", "sehr große Antworten werden nicht gemerkt");
      ok((await s.lesen("/rest/v1/verboten?select=*")).wirft, "TypeError", "Fehler werden nicht gemerkt");
      ok((await s.lesen("/rest/v1/setups?select=*")).alt, true, "nach dem Neustart noch da");
      s.ereignis("SIGNED_OUT");
      await warte(250);
      ok((await s.lesen("/rest/v1/setups?select=*")).wirft, "TypeError", "nach dem Abmelden ist alles weg");

      s = await starten({ app: false });
      await s.lesen("/rest/v1/setups?select=*");
      await warte(250);
      s.n.an = false;
      ok((await s.lesen("/rest/v1/setups?select=*")).wirft, "TypeError", "normaler Browser: merkt sich nichts");
      ok(/ließ sich|geladen/i.test(s.hinweis()) && !/offline/.test(s.hinweis()), true, "normaler Browser: Hinweis wie bisher");
      return `${z} Fälle`;
    },
    async anmeldung() {
      let s = await starten(), z = 0;
      const ok = (ist, soll, text) => { gleich(ist, soll, text); z++; };
      ok((await s.auth.getSession()).data.session.user.id, "nutzer-a", "mit Netz");
      s.n.an = false;
      const r = await s.auth.getSession();
      ok([r.data.session?.user.id, r.error], ["nutzer-a", null], "ohne Netz weiter angemeldet, obwohl der Zugang abgelaufen ist");
      ok((await s.auth.getUser()).data.user?.id, "nutzer-a", "getUser ebenso");
      ok((await s.auth.mfa.getAuthenticatorAssuranceLevel()).data.nextLevel, "aal1", "ohne Zwei-Faktor");
      s = await starten({ faktor: true });
      s.n.an = false;
      await s.auth.getSession();
      let m = (await s.auth.mfa.getAuthenticatorAssuranceLevel()).data;
      ok([m.currentLevel, m.nextLevel], ["aal1", "aal2"], "Zwei-Faktor eingerichtet, Code nie bestätigt: zählt auch offline nicht");
      s = await starten({ faktor: true, aal: "aal2" });
      s.n.an = false;
      await s.auth.getSession();
      m = (await s.auth.mfa.getAuthenticatorAssuranceLevel()).data;
      ok([m.currentLevel, m.nextLevel], ["aal2", "aal2"], "Code bestätigt");
      s = await starten({ als: null });
      s.n.an = false;
      ok((await s.auth.getSession()).data.session, null, "nie angemeldet: bleibt abgemeldet");
      s = await starten({ app: false });
      s.n.an = false;
      ok((await s.auth.getSession()).data.session, null, "normaler Browser: wie bisher");
      return `${z} Fälle`;
    },
    async seiten() {
      let z = 0;
      const ok = (ist, soll, text) => { gleich(ist, soll, text); z++; };
      // Im Browser (nur Mitteilungen) legt er nichts ab, das tut er nur in der App mit „?offline“
      await navigator.serviceWorker.register("/sw.js", { type: "module" });
      await navigator.serviceWorker.ready;
      for (let i = 0; i < 100 && !navigator.serviceWorker.controller; i++) await warte(50);
      await fetch("/style.css?vorher=1");
      await warte(200);
      ok(await caches.has("gsra-seiten-1") && Boolean(await (await caches.open("gsra-seiten-1")).match("/style.css")), false, "im Browser nichts abgelegt");
      const reg = await navigator.serviceWorker.register("/sw.js?offline", { type: "module" });
      for (let i = 0; i < 100 && !/offline/.test(navigator.serviceWorker.controller?.scriptURL ?? ""); i++) await warte(50);
      try {
        await navigator.serviceWorker.ready;
        for (let i = 0; i < 100 && !navigator.serviceWorker.controller; i++) await warte(50);
        ok(Boolean(navigator.serviceWorker.controller), true, "gilt für alle Seiten");
        await fetch("/hilfe.html?als=mitglied");
        const l = await caches.open("gsra-seiten-1");
        // Eine Seite wird beim Öffnen abgelegt, unter ihrem Namen ohne „?…“
        const f = document.createElement("iframe");
        f.src = "/hilfe.html?als=mitglied&x=1";
        document.body.append(f);
        await new Promise((r) => (f.onload = r));
        await warte(300);
        ok(Boolean(await l.match("/hilfe.html")), true, "Seite abgelegt");
        ok(Boolean(await l.match("/style.css")), true, "Gestaltung abgelegt");
        ok((await (await l.match("/hilfe.html")).text()).includes("</html>"), true, "vollständig");
        // Nur im Lager, nicht auf dem Server: So sieht der Service Worker eine Seite, deren Server gerade fehlt
        await l.put("/nur-im-lager.html", new Response("<title>vom PC</title>", { headers: { "content-type": "text/html" } }));
        await l.put("/assets/fest-123.js", new Response("vom PC"));
        ok(await (await fetch("/assets/fest-123.js")).text(), "vom PC", "Dateien mit eindeutigem Namen kommen gleich vom PC");
        ok((await fetch("/gibt-es-nicht.js")).status, 404, "Fehler des Servers bleiben Fehler");
        ok(Boolean(await l.match("/gibt-es-nicht.js")), false, "und werden nicht abgelegt");
        ok(Boolean(await l.match("/telemetrie/")), false, "die Web-Ansicht bleibt außen vor");
        f.remove();
        return `${z} Fälle`;
      } finally {
        await reg.unregister();
        for (const n of await caches.keys()) if (n.startsWith("gsra-seiten-")) await caches.delete(n);
      }
    },
  };
  try {
    for (const [name, f] of Object.entries(pruefungen)) if (!nur || nur === name) { try { aus[name] = await f(); } catch (e) { aus[name] = `FEHLER ${e.message}`; } }
  } finally {
    rahmen?.remove();
    indexedDB.deleteDatabase("gsra-offline");
    if (alteAnmeldung === null) localStorage.removeItem(ANMELDUNG); else localStorage.setItem(ANMELDUNG, alteAnmeldung);
  }
  return aus;
};
