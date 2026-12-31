// Bedienen statt nur ansehen (Mock-Server):  await bedienungPruefung("fenster")
//   Teile: fenster | anmelden | markt | setups | termine | konto | suche | coaching | messenger | seiten
// Jeder Punkt ist ein Fehler, den es auf der Webseite wirklich gab: Doppelklick, spät eintreffende Antworten, Tastatur,
// abgelehnte Schreibzugriffe, Tageswechsel. Jede Seite läuft in einem eigenen Rahmen; gemeldet wird nur, was nicht stimmt.
"use strict";

const bpWarte = (ms) => new Promise((r) => setTimeout(r, ms));
const bpBis = async (f, ms = 4000) => { const t = Date.now(); while (Date.now() - t < ms) { try { const e = f(); if (e) return e; } catch { /* noch nicht so weit */ } await bpWarte(15); } return null; };
const bpText = (e) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
const bpDa = (e) => Boolean(e?.getClientRects().length);
const bpRahmen = [];

/** Seite öffnen. „vorher“ läuft, sobald die Attrappe steht und bevor die Seite etwas fragt (Testdaten ändern) */
async function bpOeffnen(adresse, vorher = null, breite = 1280) {
  const f = document.createElement("iframe");
  f.style.cssText = `position:fixed;left:0;top:0;width:${breite}px;height:${breite < 600 ? 844 : 900}px;z-index:99999;background:#0b0c10;border:0`;
  f.src = `/${adresse}${adresse.includes("?") ? "&" : "?"}leer=0&n=${Math.random().toString(36).slice(2)}`.replace(/(#[^&]*)(&.*)$/, "$2$1");
  document.body.append(f);
  bpRahmen.push(f);
  const A = await bpBis(() => f.contentWindow?.__attrappe, 8000);
  if (!A) throw new Error(`${adresse} lädt nicht`);
  const w = f.contentWindow;
  vorher?.(w, A);
  await bpBis(() => w.document.readyState === "complete", 12000);
  await bpWarte(350);
  const d = w.document;
  return { f, w, d, A, $: (s) => d.querySelector(s), $$: (s) => [...d.querySelectorAll(s)], zu: () => f.remove() };
}
/** Eine Funktion der Attrappe verzögern oder ablehnen lassen: antwort(werte) → Ergebnis oder Promise */
const bpFrage = (daten, ms, error = null) => { const p = { then: (ja, nein) => bpWarte(ms).then(() => ({ data: daten, error })).then(ja, nein) }; return new Proxy(p, { get: (o, n) => (n === "then" ? o.then : () => new Proxy(p, { get: (q, m) => (m === "then" ? q.then : () => bpFrage(daten, ms, error)) })) }); };
/** Taste drücken wie ein Mensch: Enter auf einem Knopf drückt ihn (macht sonst der Browser) */
function bpTaste(s, key, mehr = {}) {
  const ziel = s.d.activeElement ?? s.d.body, e = new s.w.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...mehr });
  const weiter = ziel.dispatchEvent(e);
  if (weiter && (key === "Enter" || key === " ") && ziel.matches("button, a[href], summary")) ziel.click();
  return e.defaultPrevented;
}
/** Mausklick mit Drücken und Loslassen (los: anderes Ziel zum Loslassen) */
function bpKlick(s, e, los = e) {
  e.dispatchEvent(new s.w.MouseEvent("mousedown", { bubbles: true, cancelable: true }));
  los.dispatchEvent(new s.w.MouseEvent("mouseup", { bubbles: true, cancelable: true }));
  const gemeinsam = e === los ? e : (() => { let p = e; while (p && !p.contains(los)) p = p.parentElement; return p; })();
  gemeinsam?.dispatchEvent(new s.w.MouseEvent("click", { bubbles: true, cancelable: true }));
}
const bpSetzen = (s, feld, wert) => { const e = typeof feld === "string" ? s.$(feld) : feld; e.value = wert; e.dispatchEvent(new s.w.Event("input", { bubbles: true })); e.dispatchEvent(new s.w.Event("change", { bubbles: true })); };
const bpFenster = (s) => s.$$(".gsra-dialog-overlay, .modal-overlay").filter(bpDa);

const BP_TEILE = {
  // ---------------------------------------------------------------- Dialoge und Auswahl
  async fenster(ok) {
    const s = await bpOeffnen("kuendigen.html?als=gast");
    const knopf = s.d.createElement("button");
    knopf.textContent = "Auslöser";
    s.$("main, .container, body").append(knopf);
    let e = "offen";
    const frage = (o) => { e = "offen"; knopf.focus(); s.w.showDialog({ title: "Wirklich löschen?", message: "Test", confirmText: "Löschen", cancelText: "Abbrechen", danger: true, ...o }).then((x) => { e = x; }); return bpWarte(30); };

    await frage();
    s.$(".gsra-dialog-btn.secondary").focus();
    bpTaste(s, "Enter"); await bpWarte(30);
    ok("Enter auf „Abbrechen“ bricht ab", e === false, `Ergebnis: ${e}`);
    ok("Fokus geht nach dem Schließen zurück zum Knopf", s.d.activeElement === knopf, s.d.activeElement?.tagName);

    await frage();
    s.$(".gsra-dialog-close").focus();
    bpTaste(s, "Enter"); await bpWarte(30);
    ok("Enter auf dem Kreuz bricht ab", e === false, `Ergebnis: ${e}`);

    await frage();
    bpTaste(s, "Enter", { repeat: true }); await bpWarte(30);
    ok("Noch gedrücktes Enter bestätigt nicht", e === "offen", `Ergebnis: ${e}`);
    const box = s.$(".gsra-dialog"), name = box && (box.getAttribute("aria-label") || s.d.getElementById(box.getAttribute("aria-labelledby") || "")?.textContent);
    ok("Fenster hat einen Namen", name === "Wirklich löschen?", String(name));
    s.$$(".gsra-dialog button").at(-1).focus();
    bpTaste(s, "Tab");
    ok("Tab bleibt im Fenster", s.d.activeElement === s.$$(".gsra-dialog button")[0], bpText(s.d.activeElement));
    bpTaste(s, "Tab", { shiftKey: true });
    ok("Umschalt+Tab bleibt im Fenster", s.d.activeElement === s.$$(".gsra-dialog button").at(-1), bpText(s.d.activeElement));
    s.$(".gsra-dialog-btn.primary")?.focus();
    bpTaste(s, "Enter"); await bpWarte(30);
    ok("Enter auf „Löschen“ bestätigt", e === true, `Ergebnis: ${e}`);

    // Zwei übereinander: Escape schließt nur das obere
    let unten = "offen";
    s.w.showDialog({ title: "Unten", confirmText: "OK", cancelText: "Nein" }).then((x) => { unten = x; });
    await frage();
    bpTaste(s, "Escape"); await bpWarte(30);
    ok("Escape schließt nur das obere Fenster", e === false && unten === "offen", `oben ${e}, unten ${unten}`);
    bpTaste(s, "Escape"); await bpWarte(30);
    ok("Zweites Escape schließt das untere", unten === false, String(unten));

    s.w.showDialog({ title: "Wahl", choices: [{ value: 1, text: "Eins" }] }).then((x) => { e = x; });
    await bpWarte(30);
    ok("Auswahl ohne „Abbrechen“: Fokus ist im Fenster", Boolean(s.d.activeElement?.closest(".gsra-dialog")), s.d.activeElement?.tagName);
    bpTaste(s, "Escape"); await bpWarte(30);
    s.w.showToast("Gespeichert.", "success");
    ok("Hinweise werden vorgelesen", Boolean(s.$(".toast[role=status], .toast[role=alert]")));

    // Datum: Zurücksetzen des Formulars leert auch die Anzeige
    const form = s.d.createElement("form");
    form.innerHTML = '<label for="bpTag">Renntag</label><input type="date" id="bpTag">';
    s.d.body.append(form);
    if (!s.w.gsraDatePicker) { const t = s.d.createElement("script"); t.src = "/datum-zeit.js"; s.d.head.append(t); await new Promise((r) => (t.onload = r)); }
    await bpBis(() => form.querySelector(".gsra-dp-trigger"));
    form.querySelector("#bpTag").value = "2027-01-01";
    const ausloeser = form.querySelector(".gsra-dp-trigger");
    ok("Datum steht im Feld und im Namen für Vorleser", /01\.01\.2027/.test(bpText(ausloeser)) && /Renntag.*01\.01\.2027/.test(ausloeser.getAttribute("aria-label")), ausloeser.getAttribute("aria-label"));
    form.reset(); await bpWarte(30);
    ok("Nach dem Zurücksetzen ist das Datum leer", !/2027/.test(bpText(ausloeser)), bpText(ausloeser));
    s.zu();
  },

  // ---------------------------------------------------------------- Anmelden und Registrieren
  async anmelden(ok) {
    let mails = [];
    const s = await bpOeffnen(`login.html?als=gast&registrieren=1&weiter=${encodeURIComponent("coaching.html?tab=anfragen#bewerten-abc_1")}`, (w, A) => {
      A.client.auth.signUp = (o) => { mails.push(o); return bpWarte(250).then(() => ({ data: { user: {}, session: null }, error: null })); };
    });
    s.w.gsraCaptcha.enabled = false;
    bpSetzen(s, "#username", "Neuer Fahrer"); bpSetzen(s, "#email", "neu@example.test"); bpSetzen(s, "#password", "Ein-langes-Wort-7"); bpSetzen(s, "#passwordRepeat", "Ein-langes-Wort-7");
    s.$("#acceptTerms").checked = true;
    const senden = () => s.$("#loginForm").dispatchEvent(new s.w.Event("submit", { bubbles: true, cancelable: true }));
    senden(); senden(); await bpWarte(60);
    ok("Knopf ist während der Anfrage gesperrt", s.$("#submitBtn").disabled);
    await bpWarte(500);
    ok("Doppelklick registriert nur einmal", mails.length === 1, `${mails.length}-mal`);
    ok("E-Mail-Link ohne Sprungmarke", /coaching\.html\?tab=anfragen$/.test(mails[0]?.options.emailRedirectTo ?? ""), mails[0]?.options.emailRedirectTo);
    ok("Danach geht der Knopf wieder", !s.$("#submitBtn").disabled && bpText(s.$("#submitBtn")) === "Konto erstellen", bpText(s.$("#submitBtn")));
    s.zu();

    // Anmelde-Link merkt sich die Sprungmarke aus der E-Mail, nie einen Anmelde-Schlüssel
    const c = await bpOeffnen("coaching.html?als=gast#bewerten-abc_1");
    ok("Anmelden führt zurück zur Stelle aus der E-Mail", c.$$(".gsra-login-actions a").some((a) => decodeURIComponent(a.href).includes("#bewerten-abc_1")), c.$(".gsra-login-actions a")?.href);
    c.zu();

    // Bot-Schutz: nach einem Fehlschlag prüft der nächste Versuch neu
    const b = await bpOeffnen("login.html?als=gast", (w) => {
      w.turnstile = { render: (_k, o) => { w.__ts = o; return 1; }, reset: () => { w.__neu = (w.__neu ?? 0) + 1; setTimeout(() => w.__ts.callback("marke"), 60); }, remove: () => {} };
    });
    const kasten = b.d.createElement("div");
    b.d.body.append(kasten);
    const widget = await b.w.gsraCaptcha.mount(kasten);
    if (!widget) ok("Bot-Schutz ist eingeschaltet", false);
    else {
      b.w.__ts["error-callback"]();
      ok("Gescheiterte Prüfung wird gemeldet", widget.failed() && (await widget.token(200)) === null);
      widget.reset();
      ok("Nächster Versuch prüft neu", (await widget.token(800)) === "marke");
    }
    b.zu();
  },

  // ---------------------------------------------------------------- Marktplatz
  async markt(ok) {
    let s = await bpOeffnen("marktplatz.html?als=mitglied");
    await bpBis(() => s.$(".mk-card"));
    const eigene = s.A.tabellen.marketplace.find((a) => a.user_id === s.A.ID(1)), fremde = s.A.tabellen.marketplace.filter((a) => a.user_id !== s.A.ID(1));
    eigene.images = ["/GSRA_Logo_ohne Hintergrund.png", "/GSRA_Logo_ohne Hintergrund.png?2"]; delete eigene.image_urls;

    // Bearbeiten abbrechen lässt die Bilder in Ruhe
    s.w.eval("openDetailModal")(eigene);
    await bpWarte(60);
    s.$("#modalEditBtn").click(); await bpWarte(40);
    ok("Formular ist offen und heißt „Artikel Bearbeiten“", bpFenster(s).length === 1 && /Artikel/.test(s.d.getElementById(s.$("#itemCreateModal .modal-content").getAttribute("aria-labelledby") || "")?.textContent ?? ""));
    s.$(".existing-img-remove").click();
    bpTaste(s, "Escape"); await bpWarte(40);
    ok("Escape schließt das Formular", !bpFenster(s).length);
    ok("Abgebrochenes Bearbeiten lässt die Bilder stehen", eigene.images.length === 2, `${eigene.images.length} Bilder`);
    for (const x of bpFenster(s)) x.style.display = "none";

    // Neues Angebot: Eingaben überleben ein versehentliches Schließen; Text markieren und außerhalb loslassen schließt nicht
    s.$("#openItemModalBtn").click(); await bpWarte(30);
    bpSetzen(s, "#itemTitle", "Mein Lenkrad");
    bpKlick(s, s.$("#itemTitle"), s.$("#itemCreateModal"));
    ok("Markieren bis außerhalb schließt nicht", bpDa(s.$("#itemCreateModal")));
    s.$("#itemCreateModal").style.display = "none";
    s.$("#openItemModalBtn").click(); await bpWarte(30);
    ok("Eingaben stehen nach dem erneuten Öffnen noch da", s.$("#itemTitle").value === "Mein Lenkrad", s.$("#itemTitle").value);

    // Doppelklick auf „Veröffentlichen“
    const bild = await new Promise((r) => { const c = document.createElement("canvas"); c.width = c.height = 40; c.getContext("2d").fillRect(0, 0, 40, 40); c.toBlob(r, "image/png"); });
    const t = new s.w.DataTransfer();
    t.items.add(new s.w.File([bild], "bild.png", { type: "image/png" }));
    s.$("#itemImages").files = t.files;
    for (const [f, v] of [["#itemManufacturer", "GSRA"], ["#itemModel", "X1"], ["#itemPrice", "99.5"], ["#itemLocation", "Köln"], ["#itemDescription", "Gut"]]) bpSetzen(s, f, v);
    if (bpDa(s.$("#itemSpec"))) bpSetzen(s, "#itemSpec", "8");
    const speicher = s.A.client.storage.from.bind(s.A.client.storage);
    s.A.client.storage.from = (b) => (b === "marketplace" ? { ...speicher(b), upload: () => bpWarte(80).then(() => ({ data: {}, error: null })) } : speicher(b));
    const vorher = s.A.tabellen.marketplace.length, senden = () => s.$("#create-item-form").dispatchEvent(new s.w.Event("submit", { bubbles: true, cancelable: true }));
    senden(); senden();
    await bpBis(() => s.A.tabellen.marketplace.length > vorher); await bpWarte(500);
    ok("Doppelklick legt nur ein Inserat an", s.A.tabellen.marketplace.length === vorher + 1, `${s.A.tabellen.marketplace.length - vorher} Inserate`);
    ok("Preis mit Nachkommastellen kommt an", s.A.tabellen.marketplace.at(-1).price === 99.5, String(s.A.tabellen.marketplace.at(-1).price));
    s.$("#openItemModalBtn").click(); await bpWarte(30);
    ok("Nach dem Speichern ist das Formular leer", s.$("#itemTitle").value === "", s.$("#itemTitle").value);
    s.$("#itemCreateModal").style.display = "none";

    // Zwei Inserate schnell nacheinander: der Verkäufer des ersten darf nicht im zweiten stehen
    const von = s.A.client.from;
    s.A.client.from = (n) => (n === "profiles" ? new Proxy({}, { get: (_, m) => (m === "then" ? undefined : () => ({ eq: (_f, id) => ({ maybeSingle: () => bpWarte(id === s.A.ID(3) ? 250 : 20).then(() => ({ data: { username: id === s.A.ID(3) ? "Langsamer Max" : "Schnelle Lena", avatar_url: null }, error: null })) }) })) }) : von(n));
    const oeffne = s.w.eval("openDetailModal");
    oeffne({ ...fremde[0], user_id: s.A.ID(3) }); oeffne({ ...fremde[1], user_id: s.A.ID(2) });
    await bpWarte(420);
    ok("Verkäufername gehört zum offenen Inserat", bpText(s.$("#modalSeller")) === "Schnelle Lena", bpText(s.$("#modalSeller")));
    s.A.client.from = von;

    // Löschen, das die Datenbank ablehnt (0 Zeilen), ist kein Erfolg
    oeffne(eigene); await bpWarte(40);
    s.A.client.from = (n) => (n === "marketplace" ? { ...von(n), delete: () => ({ eq: () => ({ then: (j) => Promise.resolve({ data: [], error: null }).then(j), select: async () => ({ data: [], error: null }) }) }) } : von(n));
    s.$("#modalDeleteBtn").click(); await bpWarte(60);
    s.$(".gsra-dialog-btn.primary").click(); await bpWarte(120);
    ok("Abgelehntes Löschen meldet keinen Erfolg", !s.$$(".toast").some((x) => /erfolgreich gelöscht/.test(x.textContent)), s.$$(".toast").map(bpText).join(" | "));
    s.A.client.from = von;

    // „gestern“ ist der Kalendertag davor
    const timeAgo = s.w.eval("timeAgo"), tag = (n, h) => { const x = new Date(); x.setDate(x.getDate() - n); x.setHours(h, 0, 0, 0); return x.toISOString(); };
    ok("Vorgestern heißt nicht „gestern“", timeAgo(tag(2, 23)) === "vor 2 Tagen", timeAgo(tag(2, 23)));

    // Fehler beim Nachladen lässt die Liste stehen
    const suche = s.A.client.rpc, karten = s.$$("#marketplaceGrid .mk-card").length;
    s.A.client.rpc = (n, a) => (n === "search_marketplace" ? bpFrage(null, 20, { message: "Failed to fetch" }) : suche(n, a));
    s.w.eval("loadMarketplaceItems")(true); await bpWarte(150);
    ok("Fehler beim Nachladen löscht die Liste nicht", s.$$("#marketplaceGrid .mk-card").length === karten, `${s.$$("#marketplaceGrid .mk-card").length} statt ${karten}`);
    s.A.client.rpc = suche;
    ok("Kein Schadcode", !s.w.__boese);
    s.zu();

    // Am Handy steht der Ort lesbar auf der Karte
    s = await bpOeffnen("marktplatz.html?als=mitglied", null, 390);
    await bpBis(() => s.$(".mk-card-where"));
    const enge = s.$$("#marketplaceGrid .mk-card-where").filter((e) => e.scrollWidth > e.clientWidth + 1);
    ok("Ort auf der Karte ist am Handy lesbar", !enge.length, enge.map(bpText).slice(0, 2).join(" | "));
    s.zu();
  },

  // ---------------------------------------------------------------- Setups
  async setups(ok) {
    const s = await bpOeffnen("setups.html?als=mitglied#setupUploadForm");
    await bpBis(() => s.$(".sh-card"));
    ok("Link aus dem Dashboard öffnet das Hochladen", bpDa(s.$("#uploadModal")));
    s.$("#uploadModal").style.display = "flex"; await bpWarte(30);
    s.$("#carInput").focus(); await bpWarte(30);
    bpTaste(s, "ArrowDown"); await bpWarte(250); // die Farbe blendet kurz über
    const zeile = s.$("#carDropdown .active");
    ok("Mit Pfeiltasten gewählte Zeile ist zu sehen", zeile && s.w.getComputedStyle(zeile).backgroundColor !== s.w.getComputedStyle(zeile.nextElementSibling).backgroundColor);
    bpTaste(s, "Escape"); await bpWarte(20);
    ok("Escape schließt zuerst die Vorschläge", !bpDa(s.$("#carDropdown")) && bpDa(s.$("#uploadModal")));
    bpTaste(s, "Escape"); await bpWarte(20);
    ok("Danach schließt Escape das Fenster", !bpDa(s.$("#uploadModal")));
    s.$("#uploadModal").style.display = "none";

    // Zwei Setups schnell nacheinander: Werte des ersten nicht im Fenster des zweiten
    const [a, b] = s.A.tabellen.setups, von = s.A.client.from;
    s.A.client.from = (n) => (n === "setup_contents" ? { select: () => ({ eq: (_f, id) => ({ maybeSingle: () => bpWarte(id === a.id ? 200 : 20).then(() => ({ data: { manual_values: id === a.id ? "WERTE-EINS" : "WERTE-ZWEI", screenshots: [] }, error: null })) }) }) } : von(n));
    const oeffne = s.w.eval("openSetupDetails");
    oeffne(a); oeffne(b); await bpWarte(400);
    ok("Werte gehören zum offenen Setup", bpText(s.$(".sh-values")) === "WERTE-ZWEI", bpText(s.$(".sh-values")));
    s.$("#detailModal").style.display = "none";

    // Inhalte lassen sich nicht speichern: kein leeres Setup zurücklassen, kein Datenbank-Englisch
    s.A.client.from = (n) => (n === "setup_contents" ? { insert: async () => ({ data: null, error: { message: 'new row violates row-level security policy for table "setup_contents"' } }) } : von(n));
    const vorher = s.A.tabellen.setups.length;
    s.$("#openUploadBtn").click();
    bpSetzen(s, "#simSelect", "F1 25"); await bpWarte(20);
    bpSetzen(s, "#carInput", "McLaren"); bpSetzen(s, "#trackInput", "Monza"); bpSetzen(s, "#manualValues", "Frontflügel: 30");
    s.$("#setupUploadForm").dispatchEvent(new s.w.Event("submit", { bubbles: true, cancelable: true }));
    await bpWarte(300);
    ok("Kein halb gespeichertes Setup", s.A.tabellen.setups.length === vorher, `${s.A.tabellen.setups.length - vorher} zu viel`);
    ok("Verständliche Meldung", bpText(s.$("#uploadStatus")).length > 5 && !/violates|policy/.test(bpText(s.$("#uploadStatus"))), bpText(s.$("#uploadStatus")));
    s.A.client.from = von;

    // Reste aus „Werte“ gehen nicht mit einer Datei auf die Reise
    bpSetzen(s, "#simSelect", "iRacing"); await bpWarte(20);
    bpSetzen(s, "#carInput", "BMW M4 GT3 / GT3 EVO"); bpSetzen(s, "#trackInput", "Eigene Strecke");
    const t = new s.w.DataTransfer();
    t.items.add(new s.w.File(["x"], "test.sto"));
    s.$("#setupFile").files = t.files;
    s.$("#setupUploadForm").dispatchEvent(new s.w.Event("submit", { bubbles: true, cancelable: true }));
    await bpBis(() => s.A.tabellen.setups.length > vorher); await bpWarte(150);
    const neu = s.A.tabellen.setups.at(-1);
    ok("Datei-Setup bekommt keine alten Werte", neu.simulation === "iRacing" && !(s.A.tabellen.setup_contents ?? []).some((c) => c.setup_id === neu.id && c.manual_values), JSON.stringify((s.A.tabellen.setup_contents ?? []).at(-1) ?? null)?.slice(0, 90));

    // Fehler beim Auffrischen nach einer Stimme lässt die Liste stehen
    s.A.client.from = (n) => (n === "setups" ? bpFrage(null, 10, { message: "Failed to fetch" }) : von(n));
    s.w.eval("loadSetups")(); await bpWarte(150);
    ok("Fehler beim Auffrischen löscht die Liste nicht", s.$$(".sh-card").length > 0);
    s.A.client.from = von;
    ok("Kein Schadcode", !s.w.__boese);
    s.zu();
  },

  // ---------------------------------------------------------------- Rennkalender
  async termine(ok) {
    const s = await bpOeffnen("kalender.html?als=admin", (w, A) => {
      const e = A.tabellen.events[0];
      A.tabellen.events.unshift({ ...e, id: A.ID(811), title: "24 Stunden Test", dauer_min: 1440, event_date: new Date(Date.now() - 10 * 3600e3).toISOString() }, { ...e, id: A.ID(812), title: "Sprint schon vorbei", dauer_min: 45, event_date: new Date(Date.now() - 2 * 3600e3).toISOString() });
    });
    await bpBis(() => s.$(".kal-event"));
    const titel = () => s.$$(".kal-title, #kalNext").map(bpText).join(" | ");
    ok("24-Stunden-Rennen läuft nach zehn Stunden noch", /24 Stunden Test/.test(titel()), titel());
    ok("Beendetes Rennen ist weg", !/schon vorbei/.test(titel()), titel());
    const knopf = s.$(".kal-event button, .kal-event a");
    knopf?.focus();
    s.w.eval("typeof countdownAuffrischen === 'function' ? countdownAuffrischen() : renderEvents()");
    ok("Countdown nimmt den Fokus nicht weg", !knopf || s.d.activeElement === knopf);

    await bpBis(() => !s.$("#kalCreateBtn").hidden);
    s.$("#kalCreateBtn").click(); await bpWarte(30);
    const ab = new Date(Date.now() + 864e5), ort = new Date(ab.getTime() - ab.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
    bpSetzen(s, "#ev-title", "Doppelt?"); bpSetzen(s, "#ev-track", "Monza"); bpSetzen(s, "#ev-date", ort);
    const senden = () => s.$("#create-event-form").dispatchEvent(new s.w.Event("submit", { bubbles: true, cancelable: true }));
    const vorher = s.A.tabellen.events.length;
    senden(); senden();
    await bpBis(() => s.A.tabellen.events.length > vorher); await bpWarte(200);
    ok("Doppelklick legt nur ein Event an", s.A.tabellen.events.length === vorher + 1, `${s.A.tabellen.events.length - vorher} Events`);
    const von = s.A.client.from, da = s.$$(".kal-event").length;
    s.A.client.from = (n) => (n === "events" ? bpFrage(null, 10, { message: "Failed to fetch" }) : von(n));
    await s.w.eval("loadEvents()");
    ok("Fehler beim Auffrischen löscht den Kalender nicht", s.$$(".kal-event").length === da, `${s.$$(".kal-event").length} statt ${da}`);
    ok("Kein Schadcode", !s.w.__boese);
    s.zu();
  },

  // ---------------------------------------------------------------- Dashboard
  async konto(ok) {
    // Profil lässt sich nicht laden: kein leeres Formular, das beim Speichern alles löschen würde
    let s = await bpOeffnen("dashboard.html?als=mitglied", (w, A) => { const von = A.client.from; A.client.from = (n) => (n === "profiles" ? bpFrage(null, 10, { message: "Failed to fetch" }) : von(n)); });
    await bpWarte(300);
    ok("Ohne Profil kein leeres Formular", !bpDa(s.$("#editUsername")));
    ok("Stattdessen steht dort, was los ist", /konnte gerade nicht geladen werden/.test(bpText(s.$("main, .container"))));
    s.zu();

    s = await bpOeffnen("dashboard.html?als=mitglied#%", (w, A) => { A.tabellen.career_entries = [{ id: A.ID(1), user_id: A.ID(1), year: 2024, month: null, kind: "team", title: "Altes Team", detail: null, link: null }, { id: A.ID(2), user_id: A.ID(1), year: 2025, month: 3, kind: "rennen", title: "Neues Rennen", detail: null, link: null }]; });
    await bpBis(() => s.$(".career-zeile"));
    ok("Kaputter Link hält die Reiter nicht auf", s.$$("[data-reiter].dash-zu").length > 0);
    s.$('[data-tab="karriere"]').click(); await bpWarte(30);
    s.$$(".career-zeile")[0].querySelector("button").click();
    s.$$(".career-zeile")[0].querySelector(".gefahr").click(); await bpWarte(60);
    s.$(".gsra-dialog-btn.primary").click(); await bpWarte(150);
    ok("Gelöschte Station steht nicht mehr im Formular", s.$('#careerForm [name="title"]').value === "" && bpText(s.$("#careerForm [type=submit]")) === "Station hinzufügen", s.$('#careerForm [name="title"]').value);
    ok("Kein Schadcode", !s.w.__boese);
    s.zu();
  },

  // ---------------------------------------------------------------- Suche auf jeder Seite
  async suche(ok) {
    const mitSuche = (w, A) => { A.rpc.gsra_search = (x) => (/monza/i.test(x._q) ? { setups: [{ id: "1", car_model: "MonzaAuto", track_name: "Monza", simulation: "iRacing", setup_type: null, is_pro: false }] } : { marktplatz: [{ id: "alt-1", title: "Lenkrad", price: 5, status: "aktiv", image: null }] }); };
    let s = await bpOeffnen("kuendigen.html?als=mitglied", mitSuche);
    await bpBis(() => s.w.gsraSucheOeffnen);
    s.w.showDialog({ title: "Offenes Fenster", confirmText: "OK", cancelText: "Nein" }); await bpWarte(30);
    await s.w.gsraSucheOeffnen(); await bpWarte(30);
    s.$(".gsra-search input").focus();
    bpTaste(s, "Escape"); await bpWarte(30);
    ok("Escape schließt nur die Suche", s.$(".gsra-search").hidden && bpFenster(s).length === 1, `Suche ${s.$(".gsra-search").hidden ? "zu" : "offen"}, Fenster ${bpFenster(s).length}`);
    bpTaste(s, "Escape"); await bpWarte(30);

    await s.w.gsraSucheOeffnen();
    const feld = s.$(".gsra-search input");
    feld.focus();
    bpTaste(s, "Tab", { shiftKey: true });
    ok("Tab bleibt in der Suche", Boolean(s.d.activeElement?.closest(".gsra-search")) && s.d.activeElement !== feld, s.d.activeElement?.className);
    feld.focus();
    bpSetzen(s, feld, "Lenkrad");
    await bpBis(() => s.$(".gsra-search-item[href*=inserat]"));
    // schneller als die Suche: sofort Enter. Es darf nie der Treffer zum alten Text aufgehen
    bpSetzen(s, feld, "monza");
    bpTaste(s, "Enter");
    await bpBis(() => !s.w.location.pathname.startsWith("/kuendigen"), 4000);
    ok("Schnelles Enter öffnet den Treffer zum neuen Text", s.w.location.pathname.includes("setups"), s.w.location.pathname + s.w.location.search);
    s.zu();
  },

  // ---------------------------------------------------------------- Coaching
  async coaching(ok) {
    let gebucht = [];
    const s = await bpOeffnen("coaching.html?als=mitglied", (w, A) => {
      const rufen = A.client.rpc;
      A.client.rpc = (n, a) => { if (/^coaching_book/.test(n)) gebucht.push([n, a]); return n === "coaching_free_slots" || n === "coaching_free_slots_dauer" ? bpFrage(A.rpc.coaching_free_slots(), 500) : rufen(n, a); };
    });
    await bpBis(() => s.$("#coOffers .co-card"));
      // Angebote von Pro-Coaches stehen in einem eigenen Bereich
    const karte = s.$$("#coOffers .co-card, #coProOffers .co-card").find((k) => /Bremspunkte/.test(k.textContent)), knopf = [...(karte?.querySelectorAll("button") ?? [])].find((b) => /anfragen|buchen/i.test(b.textContent));
    knopf?.click();
    ok("Buchungsfenster ist offen", Boolean(await bpBis(() => bpDa(s.$("#coBookModal .gsra-dialog, #coBookModal form")))), karte ? bpText(knopf) : "keine Karte");
    const form = s.$("#coBookModal form"), senden = () => form.dispatchEvent(new s.w.Event("submit", { bubbles: true, cancelable: true }));
    senden(); await bpWarte(80);
    ok("Solange die Termine laden, geht keine Anfrage ohne Termin raus", !gebucht.length, JSON.stringify(gebucht[0]));
    await bpBis(() => s.$(".co-slot-time"), 3000);
    s.$(".co-slot-time").click(); await bpWarte(20);
    senden(); senden(); await bpWarte(250);
    ok("Mit Termin geht genau eine Anfrage raus", gebucht.length === 1 && Boolean(gebucht[0][1]._scheduled_at), `${gebucht.length}-mal`);
    ok("Kein Schadcode", !s.w.__boese);
    s.zu();
  },

  // ---------------------------------------------------------------- Messenger
  async messenger(ok) {
    const NAME = "Max (GT3 a+b", jetzt = (m) => new Date(Date.now() - m * 6e4).toISOString();
    let klicker = 0;
    let s = await bpOeffnen("messenger.html?als=mitglied&gruppe=mitglied", (w, A) => {
      A.tabellen.profiles[0].username = NAME;
      const zeile = (n, chat, text, m, wer = 1) => ({ id: A.ID(2000 + n), chat_id: A.ID(chat), sender_id: A.ID(wer), text, created_at: jetzt(m) });
      A.tabellen.messages.push(zeile(1, 103, `${NAME} hat das Forum in "Neuer Name" umbenannt.`, 9), zeile(2, 103, "Nachricht danach", 8, 3),
        zeile(3, 102, "Hab mein Setup umbenannt", 7), zeile(4, 102, "Hab mein Setup umbenannt", 6));
      const dazu = w.document.addEventListener.bind(w.document);
      w.document.addEventListener = (art, ...r) => { if (art === "click") klicker++; return dazu(art, ...r); };
    });
    await bpBis(() => s.$$(".wa-chat-item").length >= 2);
    const reihe = (t) => s.$$("#chatsList .wa-chat-item").find((e) => e.textContent.includes(t)), oeffne = async (t) => { reihe(t).click(); await bpWarte(350); };

    // Tastatur: Chat öffnen
    const erste = reihe("Rennteam");
    erste.focus();
    bpTaste(s, "Enter"); await bpWarte(400);
    ok("Chat lässt sich mit Enter öffnen", s.w.eval("activeChatId") === s.A.ID(103), String(s.w.eval("activeChatId")));
    if (s.w.eval("activeChatId") !== s.A.ID(103)) await oeffne("Rennteam");
    const verlauf = () => bpText(s.$("#chatMessages"));
    ok("Sonderzeichen im Namen brechen den Verlauf nicht ab", /Nachricht danach/.test(verlauf()), verlauf().slice(0, 150));
    ok("Eigener Hinweis heißt „Du hast …“", /Du hast .* in "Neuer Name" umbenannt/.test(verlauf()), verlauf().slice(0, 150));

    // Gewöhnliche Sätze sind keine Systemhinweise
    await oeffne("Lena");
    const gleiche = s.$$("#chatMessages .message-bubble").filter((b) => /Setup umbenannt/.test(b.textContent));
    ok("„… umbenannt“ in einer Nachricht bleibt eine Nachricht", gleiche.length === 2 && gleiche.every((b) => b.querySelector(".wa-msg-dropdown")), `${gleiche.length} von 2`);
    const zuvor = klicker;
    for (let i = 0; i < 3; i++) await s.w.eval("loadChatMessages(activeChatId)");
    await bpWarte(100);
    ok("Neu zeichnen hinterlässt keine Zuhörer", klicker - zuvor <= 3, `${klicker - zuvor} neue`);

    // Weitergetippt, während noch gesendet wird
    const von = s.A.client.from, feld = s.$("#messageInput");
    s.A.client.from = (n) => (n !== "messages" ? von(n) : new Proxy(von(n), { get: (q, m) => (m === "insert" ? (z) => ({ select: () => ({ then: (j, nein) => bpWarte(300).then(() => von("messages").insert(z).select("*")).then(j, nein) }) }) : q[m]) }));
    bpSetzen(s, feld, "Erster Satz");
    s.$("#chatForm").requestSubmit(); await bpWarte(60);
    bpSetzen(s, feld, "Erster Satz und noch einer");
    await bpWarte(600);
    ok("Beim Senden Weitergeschriebenes bleibt stehen", feld.value === "und noch einer", `„${feld.value}“`);
    ok("Gesendet wurde nur der erste Satz", s.A.tabellen.messages.filter((m) => m.text === "Erster Satz").length === 1);
    s.A.client.from = von;
    bpSetzen(s, feld, "");

    // Mikrofon: zweimal geklickt, während der Browser noch fragt; danach Chat gewechselt
    let gefragt = 0, gestoppt = 0;
    Object.defineProperty(s.w.navigator, "mediaDevices", { configurable: true, value: { getUserMedia: () => { gefragt++; return bpWarte(200).then(() => ({ getTracks: () => [{ stop: () => { gestoppt++; } }], getAudioTracks: () => [] })); } } });
    s.$("#voiceRecordBtn").click(); s.$("#voiceRecordBtn").click();
    ok("Zweiter Klick fragt nicht noch einmal nach dem Mikrofon", gefragt === 1, `${gefragt}-mal`);
    await oeffne("Rennteam");
    await bpWarte(100);
    ok("Chat gewechselt: Mikrofon geht wieder aus", gestoppt === gefragt && !s.$(".voice-recorder, .voice-rec"), `${gestoppt} von ${gefragt}`);

    // Weiterleiten an zwei Chats, einer lehnt ab: Der bleibt gewählt, der andere bekommt nichts doppelt
    s.A.client.from = (n) => (n !== "messages" ? von(n) : new Proxy(von(n), { get: (q, m) => (m === "insert" ? (z) => ([z].flat()[0].chat_id === s.A.ID(102) ? bpFrage(null, 10, { message: "Failed to fetch" }) : von(n).insert(z)) : q[m]) }));
    s.w.gsraChatExtras.weiterleiten({ id: s.A.ID(2002), chat_id: s.A.ID(103), sender_id: s.A.ID(3), text: "Weitergesagt", created_at: jetzt(1) }); await bpWarte(50);
    const wahl = (t) => s.$$(".gr-dialog .gsra-people-list > *").find((z) => z.textContent.includes(t));
    wahl("Rennteam").click(); wahl("Lena").click();
    [...s.$$(".gr-dialog .gsra-dialog-btn.primary")].pop().click(); await bpWarte(300);
    const nochGewaehlt = s.$$(".gr-dialog .wl-an").map(bpText).join(" | ");
    ok("Weiterleiten: Wer nichts bekam, bleibt gewählt", /Lena/.test(nochGewaehlt) && !/Rennteam/.test(nochGewaehlt) && s.A.tabellen.messages.filter((m) => m.text === "Weitergesagt").length === 1, nochGewaehlt || "Fenster zu");
    s.$(".gr-dialog .gsra-dialog-close")?.click();
    s.A.client.from = von;

    // Einstellungen: Doppelklick auf „Kamera testen“ darf keine zweite Kamera offen lassen
    const stroeme = [];
    Object.defineProperty(s.w.navigator, "mediaDevices", { configurable: true, value: { getUserMedia: () => bpWarte(80).then(() => { const c = s.d.createElement("canvas"); c.getContext("2d"); stroeme.push(c.captureStream()); return stroeme[stroeme.length - 1]; }) } });
    void s.w.gsraAnruf.einstellungen("kamera"); await bpWarte(80);
    const probe = s.$$(".an-einstellungen button").find((b) => bpText(b) === "Kamera testen");
    probe.click(); probe.click(); await bpWarte(300);
    s.$(".an-einstellungen .gsra-dialog-close").click(); await bpWarte(30);
    const offene = stroeme.flatMap((m) => m.getTracks()).filter((t) => t.readyState === "live").length;
    ok("Kamera-Test geht mit dem Fenster ganz aus", stroeme.length > 0 && !offene, `${offene} von ${stroeme.length} noch an`);

    // Löschen fragt nach – öffnet sich inzwischen ein anderer Chat, bleibt der verschont
    await oeffne("Lena");
    s.$("#deleteChatBtn").click(); await bpWarte(80);
    s.w.eval(`openChatById("${s.A.ID(103)}")`); await bpWarte(300);
    s.$(".gsra-dialog-btn.danger, .gsra-dialog-btn.primary").click(); await bpWarte(400);
    ok("Gelöscht wird der gemeinte Chat", !reihe("Lena") && Boolean(reihe("Rennteam")) && s.w.eval("activeChatId") === s.A.ID(103), s.$$("#chatsList .wa-chat-item").map(bpText).join(" | ").slice(0, 150));

    // Stickersuche behält den Fokus
    s.$("#emojiToggleBtn").click();
    await bpBis(() => s.$('.st-reiter [data-reiter="sticker"]'));
    s.$('.st-reiter [data-reiter="sticker"]')?.click();
    const suche = await bpBis(() => s.$(".st-suche"));
    suche?.focus();
    if (suche) { bpSetzen(s, suche, "re"); await bpWarte(150); }
    ok("Stickersuche behält beim Tippen den Fokus", suche && s.d.activeElement === suche && suche.isConnected, s.d.activeElement?.tagName);
    ok("Kein Schadcode", !s.w.__boese);
    s.zu();

    // Verlauf lädt nicht: das ist kein leerer Chat
    s = await bpOeffnen("messenger.html?als=mitglied");
    await bpBis(() => s.$$(".wa-chat-item").length >= 2);
    const echt = s.A.client.from;
    s.A.client.from = (n) => (n === "messages" ? bpFrage(null, 10, { message: "Failed to fetch" }) : echt(n));
    s.$$("#chatsList .wa-chat-item").find((e) => e.textContent.includes("Lena")).click(); await bpWarte(400);
    const nochmal = s.$("#chatMessages .chat-list-retry");
    ok("Ladefehler steht als Fehler da", Boolean(nochmal), bpText(s.$("#chatMessages")).slice(0, 100));
    s.A.client.from = echt;
    nochmal?.click(); await bpWarte(300);
    ok("„Erneut versuchen“ holt den Verlauf", /Hallo/.test(bpText(s.$("#chatMessages"))), bpText(s.$("#chatMessages")).slice(0, 100));
    s.zu();
  },

  // ---------------------------------------------------------------- Renningenieur, Hilfe, Unterstützen
  async seiten(ok) {
    let gemerkt = 0, gespeichert = 0;
    let s = await bpOeffnen("renningenieur.html?als=mitglied", (w, A) => {
      const von = A.client.from, rufen = A.client.rpc;
      A.client.from = (n) => (n === "race_engineer_settings" ? bpFrage(null, 10, { message: "Failed to fetch" }) : von(n));
      A.client.rpc = (n, a) => { if (n === "race_engineer_remember") gemerkt++; if (n === "race_engineer_save") gespeichert++; return /^race_engineer/.test(n) ? bpFrage(null, 80) : rufen(n, a); };
    });
    await bpWarte(200);
    const ab = (f) => s.$(f).dispatchEvent(new s.w.Event("submit", { bubbles: true, cancelable: true }));
    bpSetzen(s, '#reMerkenForm [name="text"]', "Abstände nur auf Geraden");
    ab("#reMerkenForm"); ab("#reMerkenForm"); await bpWarte(250);
    ok("Doppelklick merkt sich nur einmal", gemerkt === 1, `${gemerkt}-mal`);
    ab("#reForm"); await bpWarte(150);
    ok("Nicht geladene Einstellungen werden nicht überschrieben", gespeichert === 0);
    s.zu();

    s = await bpOeffnen("hilfe.html?als=gast");
    await bpBis(() => s.$(".wissen-eintrag"));
    bpSetzen(s, "#wissenSuche", "Sprachraum"); await bpWarte(250);
    s.w.location.hash = "#rechnungen"; await bpWarte(150);
    ok("Link zu einer herausgefilterten Antwort öffnet sie", Boolean(s.$('details[data-id="rechnungen"][open]')));
    s.zu();

    let bezahlt = null;
    s = await bpOeffnen("unterstuetzen.html?als=mitglied", (w, A) => {
      const rufen = A.client.rpc;
      A.client.rpc = (n, a) => (n === "set_supporter_visibility" ? bpFrage(null, 150) : rufen(n, a));
      A.client.functions.invoke = async (n, o) => { bezahlt = o.body; return { data: { error: "Test" }, error: null }; };
    });
    await bpBis(() => s.$(".ut-betrag"));
    bpSetzen(s, "#utEigen", "50");
    s.$("#utWeiter").click(); await bpWarte(30);
    const monatlich = s.$('input[name="art"][value="support_monthly"]');
    monatlich.checked = true; monatlich.dispatchEvent(new s.w.Event("change", { bubbles: true }));
    await bpBis(() => bezahlt);
    ok("Umschalten während der Anfrage ändert die Zahlung nicht", bezahlt?.kind === "support_once" && bezahlt.amount_eur === 50, JSON.stringify(bezahlt));
    s.zu();
  },
};

window.bedienungPruefung = async function (teil = "fenster") {
  await bpBis(() => document.readyState === "complete" && document.body, 15000); // auf langsamen Rechnern steht die Startseite noch nicht
  const fehler = [];
  let gut = 0;
  const ok = (name, stimmt, mehr = "") => { if (stimmt) gut++; else fehler.push(mehr ? `${name}: ${String(mehr).slice(0, 160)}` : name); };
  try { await BP_TEILE[teil](ok); } catch (e) { fehler.push(`Abbruch nach ${gut + fehler.length} Punkten: ${String(e?.stack ?? e).slice(0, 400)}`); }
  for (const f of bpRahmen.splice(0)) f.remove();
  return { gut, fehler };
};
