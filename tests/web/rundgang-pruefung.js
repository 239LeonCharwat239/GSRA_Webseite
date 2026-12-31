// Rundgang durch alle Seiten (Mock-Server), am PC (1280 px) und am Handy (390 px):  await rundgangPruefung("mitglied")
//   Teile: gast | mitglied | admin | leer (ohne Inhalte)   Aufbau, Texte, Links, Beschriftungen, Kontrast
//          knoepfe1 … knoepfe4                               jeden Knopf drücken: tut er etwas? Fenster per Tastatur bedienbar?
// Meldet je Seite nur, was nicht stimmt. Das Fehlerbuch (Programmfehler, fehlende Dateien) führt attrappe-supabase.js.
"use strict";

const RG_SEITEN = ["index.html", "marktplatz.html", "setups.html", "coaching.html", "nachschlagewerk.html", "kalender.html", "dashboard.html", "messenger.html", "login.html", "abo.html", "hilfe.html", "videos.html",
  "liveries.html", "stintplaner.html", "renningenieur.html", "app.html", "unterstuetzen.html", "kuendigen.html", "impressum.html", "datenschutz.html", "nutzungsbedingungen.html", "passwort-neu.html", "app-verbinden.html", "admin.html"];
// Bewusst so (im Bild oder Code geprüft): [Seite oder *, Art, Muster, nur für diese Rolle]
const RG_ERLAUBT = [
  ["*", "Fehler", /challenges\.cloudflare|Turnstile/i], // Bot-Schutz: auf dem Prüfrechner ohne Cloudflare
  ["*", "Text", /sr-only/],
  ["*", "Kontrast", /co-step-num/], // große, blasse Zierziffer; der Schritt steht im Text daneben
  ["marktplatz.html", "Text", /übereinander: h3\.mk-card-title/], // auf zwei Zeilen gekürzt, der Rest ist unsichtbar
  ["liveries.html", "Text", /übereinander: strong .*lk-herz/], // langer Name, mit „…“ gekürzt
  ["liveries.html", "Fenster", /Escape schließt nicht .*(Selbst gestalten|Anpassen)/], // Werkstatt: Esc hebt nur die Auswahl auf, sonst ginge sie versehentlich zu
  ["liveries.html", "Knopf", /ohne Wirkung: .*Bild speichern/], // lädt eine Datei herunter, das dauert einen Moment
  ["messenger.html", "Text", /ragt über den Rand: (h1\.hero-title|span\.text-blue|p\.hero-subtitle)/], // nur für Vorleseprogramme
  ["hilfe.html", "Link", /dashboard\.html#(karriere|sicherheit)/], // Reiter, dashboard-reiter.ts öffnet sie
  ["app.html", "Link", /hilfe\.html#simulationen/], // Frage aus wissen-daten.ts, entsteht beim Laden
  ["coaching.html", "Leer", /Coachings werden geladen/, "gast"], // liegt hinter der Anmeldung
  ["videos.html", "Leer", /Videos werden geladen/, "gast"],
  ["dashboard.html", "Leer", /Dashboard wird geladen/, "gast"],
];
const rgWarte = (ms) => new Promise((r) => setTimeout(r, ms));
const rgBis = async (f, ms = 4000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (f()) return true; } catch { /* Seite wechselt gerade */ } await rgWarte(40); } return false; };
const rgKurz = (e) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ""}${[...e.classList].slice(0, 2).map((k) => `.${k}`).join("")} „${(e.textContent || e.getAttribute("aria-label") || e.getAttribute("placeholder") || "").trim().replace(/\s+/g, " ").slice(0, 34)}“`;
const rgSichtbar = (e) => Boolean(e.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) && e.getClientRects().length);
const rgKonserve = new Map();
/** Datei einmal holen: { ok, ids } */
const rgHolen = (url) => {
  if (!rgKonserve.has(url)) rgKonserve.set(url, fetch(url).then(async (r) => ({ ok: r.ok, ids: new Set([...(await r.text()).matchAll(/\b(?:id|name)="([^"]+)"/g)].map((m) => m[1])) }), () => ({ ok: false, ids: new Set() })));
  return rgKonserve.get(url);
};

/** Vorlesbarer Name eines Bedienelements (vereinfacht) */
function rgName(e, dok) {
  const ueber = (e.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean).map((i) => dok.getElementById(i)?.textContent ?? "").join(" ");
  const bild = [...e.querySelectorAll("img[alt]")].map((b) => b.alt).join(" "), beschriftung = [...(e.labels ?? [])].map((l) => l.textContent).join(" ");
  return `${ueber} ${e.getAttribute("aria-label") || ""} ${beschriftung} ${/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName) ? "" : e.textContent} ${bild} ${e.getAttribute("title") || ""}`.trim();
}

/** Alles, was man ohne Klicken sieht */
async function rgAnsehen(w, d, seite, breite, melde) {
  const alle = [...d.body.querySelectorAll("*")].filter((e) => !e.closest("script, style, template, noscript"));
  // Seitlich hinausragen
  const el = d.documentElement;
  if (el.scrollWidth > el.clientWidth + 1) melde("Breite", `scrollt seitlich: ${el.scrollWidth} statt ${el.clientWidth}, weit rechts: ${alle.filter((e) => rgSichtbar(e) && e.getBoundingClientRect().right > el.clientWidth + 1).slice(-2).map(rgKurz).join(" | ")}`);
  // Texte: abgeschnitten, hinter dem Rand, übereinander
  const texte = [];
  for (const e of alle) {
    if (texte.length > 700) break;
    if (![...e.childNodes].some((k) => k.nodeType === 3 && k.textContent.trim()) || !rgSichtbar(e) || e.closest("option, [aria-hidden=true], .gsra-visibility, .gsra-lade")) continue;
    const s = w.getComputedStyle(e), r = e.getBoundingClientRect();
    if (e.closest(".sr-only") || r.width < 3 || r.height < 3 || s.fontSize === "0px") continue;
    let schneidet = null, rollt = false;
    for (let p = e; p && p !== d.body; p = p.parentElement) { const x = w.getComputedStyle(p); if (/auto|scroll/.test(x.overflowX)) rollt = true; if (!schneidet && !rollt && /hidden|clip/.test(x.overflowX)) schneidet = p; }
    if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth && /hidden|clip/.test(s.overflowX) && s.textOverflow !== "ellipsis") melde("Text", `abgeschnitten: ${rgKurz(e)}`);
    if (e.scrollHeight > e.clientHeight + 5 && e.clientHeight && /hidden|clip/.test(s.overflowY) && s.webkitLineClamp === "none" && s.textOverflow !== "ellipsis") melde("Text", `unten abgeschnitten: ${rgKurz(e)}`);
    const lauf = d.createRange(); lauf.selectNodeContents(e);
    const kaesten = [...lauf.getClientRects()].filter((k) => k.width > 2 && k.height > 2);
    if (!rollt && kaesten.some((k) => k.right > el.clientWidth + 1 || k.left < -1) && s.textOverflow !== "ellipsis") melde("Text", `ragt über den Rand: ${rgKurz(e)}`);
    else if (schneidet && schneidet !== e && s.textOverflow !== "ellipsis" && w.getComputedStyle(schneidet).textOverflow !== "ellipsis") { const b = schneidet.getBoundingClientRect(); if (b.width > 8 && kaesten.some((k) => k.right > b.right + 2 && k.left < b.right)) melde("Text", `von ${rgKurz(schneidet).slice(0, 40)} abgeschnitten: ${rgKurz(e)}`); }
    let ebene = null;
    for (let p = e; p && p !== d.body; p = p.parentElement) if (/absolute|fixed|sticky/.test(w.getComputedStyle(p).position)) { ebene = p; break; }
    texte.push({ e, ebene, kaesten: [...e.childNodes].filter((k) => k.nodeType === 3 && k.textContent.trim()).flatMap((k) => { const l = d.createRange(); l.selectNodeContents(k); return [...l.getClientRects()]; }).filter((k) => k.width > 4 && k.height > 4) });
  }
  let ueber = 0;
  for (let i = 0; i < texte.length && ueber < 4; i++) for (let j = i + 1; j < texte.length && ueber < 4; j++) {
    const a = texte[i], b = texte[j];
    if (a.ebene !== b.ebene || a.e.contains(b.e) || b.e.contains(a.e)) continue;
    if (a.kaesten.some((p) => b.kaesten.some((q) => Math.min(p.right, q.right) - Math.max(p.left, q.left) > 4 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > Math.min(p.height, q.height) * 0.45))) { ueber++; melde("Text", `übereinander: ${rgKurz(a.e)} und ${rgKurz(b.e)}`); }
  }
  // Leere und hängende Bereiche
  for (const e of alle) {
    if (!rgSichtbar(e)) continue;
    if (e.matches("main, section, .card, .container, ul, ol, table, .hero-section") && !e.textContent.trim() && !e.querySelector("img, canvas, svg, input, video, iframe, i, button") && e.getBoundingClientRect().height > 24) melde("Leer", rgKurz(e));
    if (!e.children.length && /^(Lade …|Laden …|.{0,40}(wird|werden) geladen ?…?)$/.test(e.textContent.trim())) melde("Leer", `lädt noch: ${rgKurz(e)}`);
    if (!e.children.length && /\b(undefined|null|NaN|\[object Object\]|Invalid Date)\b/.test(e.textContent)) melde("Leer", `Platzhalter im Text: ${rgKurz(e)}`);
    if (e.tagName === "IMG" && e.complete && !e.naturalWidth && e.getAttribute("src") && !/onerror/.test(e.outerHTML)) melde("Datei", `Bild fehlt: ${e.getAttribute("src").slice(0, 80)}`);
  }
  // Doppelte Kennungen, Verweise auf Kennungen, die es nicht gibt
  const ids = new Map();
  for (const e of d.querySelectorAll("[id]")) ids.set(e.id, (ids.get(e.id) ?? 0) + 1);
  for (const [i, n] of ids) if (n > 1) melde("Kennung", `${n}-mal #${i}`);
  for (const a of ["for", "aria-labelledby", "aria-controls", "aria-describedby"]) for (const e of d.querySelectorAll(`[${a}]`)) for (const i of e.getAttribute(a).split(/\s+/).filter(Boolean)) if (!ids.has(i) && !(a === "aria-controls" && e.getAttribute("aria-expanded") === "false")) melde("Kennung", `${a} zeigt ins Leere: #${i}`);
  // Beschriftungen
  for (const e of d.querySelectorAll("button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=dialog], dialog")) {
    const fenster = e.matches("[role=dialog], dialog");
    if (!fenster && !rgSichtbar(e) && !e.closest("[role=dialog], dialog, .gsra-dialog-overlay")) continue;
    if (e.closest("[aria-hidden=true]") || (e.type === "file" && !rgSichtbar(e))) continue;
    if (fenster ? !(e.getAttribute("aria-label") || (e.getAttribute("aria-labelledby") && d.getElementById(e.getAttribute("aria-labelledby")))) : !rgName(e, d)) melde("Beschriftung", rgKurz(e) + (e.name || e.type ? ` ${e.type}/${e.name}` : ""));
  }
  for (const b of d.querySelectorAll("img:not([alt])")) melde("Beschriftung", `Bild ohne Text: ${(b.getAttribute("src") || "").slice(0, 60)}`);
  // Links
  for (const a of d.querySelectorAll("a")) {
    const ziel = a.getAttribute("href");
    if (ziel === null) { if (rgSichtbar(a)) melde("Link", `ohne Ziel: ${rgKurz(a)}`); continue; }
    if (/^(mailto:|tel:|https:\/\/|blob:|data:)/.test(ziel)) { if (/^https:/.test(ziel) && a.target === "_blank" && !/noopener/.test(a.rel)) melde("Link", `ohne noopener: ${rgKurz(a)}`); continue; }
    if (/^(javascript|http):/i.test(ziel) || ziel === "" || ziel === "#") { melde("Link", `${ziel || "leer"}: ${rgKurz(a)}`); continue; }
    const u = new URL(a.href), anker = decodeURIComponent(u.hash.slice(1)), hier = u.pathname === w.location.pathname;
    if (u.pathname.startsWith("/telemetrie/")) continue; // Web-Ansicht der App, entsteht erst beim Bauen
    const da = await rgHolen(u.pathname);
    if (!da.ok) melde("Link", `Seite fehlt: ${ziel}`);
    // Anker mit Werten („#rennen=…“, „#bewerten-…“) und Menüpunkte mit eigenem Verhalten übersetzt die Zielseite selbst
    else if (anker && !/[=]|^(bewerten-|reklamation|mitteilungen$)/.test(anker) && !(hier ? d.getElementById(anker) : da.ids.has(anker))) melde("Link", `Sprungmarke fehlt: ${ziel}`);
  }
  // Kontrast (gerechnet in hover-pruefung.js)
  if (breite > 600) for (const [wer, wie] of Object.entries(ruhePruefen(d, w))) melde("Kontrast", `${wer} ${wie}`);
}

/** Seite in einem Rahmen öffnen und warten, bis sie steht */
async function rgLaden(rahmen, adresse, breite) {
  rahmen.style.cssText = `position:fixed;left:0;top:0;width:${breite}px;height:${breite < 600 ? 844 : 900}px;z-index:99999;background:#0b0c10;border:0`;
  rahmen.src = "about:blank";
  await rgWarte(20);
  rahmen.src = adresse;
  await new Promise((r) => { rahmen.onload = r; setTimeout(r, 12000); });
  const w = rahmen.contentWindow, d = rahmen.contentDocument;
  await rgWarte(700);
  // ruhig, sobald eine Weile nichts mehr angefragt wird und keine Ladeanzeige mehr steht
  let n = -1;
  await rgBis(() => { const jetzt = w.__attrappe?.aufrufe.length ?? 0, ruhig = jetzt === n && ![...d.querySelectorAll(".gsra-lade")].some(rgSichtbar); n = jetzt; return ruhig; }, 3500);
  await rgWarte(150);
  return { w, d };
}

/** Knöpfe drücken: Es muss etwas passieren, Fenster müssen mit der Tastatur bedienbar sein */
async function rgDruecken(rahmen, adresse, melde, frist) {
  let { w, d } = await rgLaden(rahmen, adresse, 1280), zahl = 0;
  const WAS = "main button, main [role=button], main [role=tab], main summary, .container button, .container [role=tab], .container summary, .wa-app button, footer button";
  const merkmal = (e) => `${e.tagName}#${e.id}.${e.className}|${(e.textContent || "").trim().slice(0, 30)}|${e.getAttribute("aria-label") || e.title}`;
  const vorbereiten = () => {
    w.__rg = 0;
    const zaehlen = (o, n) => { try { const alt = o[n]; o[n] = function (...a) { w.__rg++; return /^(open|print|click|showPicker|reload)$/.test(n) ? null : alt.apply(this, a); }; } catch { /* nicht überschreibbar */ } };
    zaehlen(w, "open"); zaehlen(w, "print"); zaehlen(w.navigator.clipboard ?? {}, "writeText"); zaehlen(w.HTMLElement.prototype, "requestFullscreen");
    const klick = w.HTMLInputElement.prototype.click; w.HTMLInputElement.prototype.click = function () { w.__rg++; if (this.type !== "file") klick.call(this); };
    new w.MutationObserver(() => { w.__rg++; }).observe(d.documentElement, { childList: true, subtree: true, attributes: true, characterData: true });
    w.addEventListener("scroll", () => { w.__rg++; }, true);
    w.addEventListener("beforeunload", () => { rahmen.__weg = true; });
  };
  vorbereiten();
  const offen = () => [...d.querySelectorAll("[role=dialog], dialog[open], .gsra-dialog, .gsra-lightbox")].filter(rgSichtbar);
  const gesehen = new Map(), liste = [...new Set([...d.querySelectorAll(WAS)])].filter((e) => rgSichtbar(e) && !e.disabled && !e.closest("header, [role=dialog]") && e.id !== "logoutBtn")
    .map((e) => merkmal(e)).filter((m) => { gesehen.set(m, (gesehen.get(m) ?? 0) + 1); return gesehen.get(m) === 1; });
  for (const m of liste.slice(0, 45)) {
    if (Date.now() > frist) { melde("Zeit", `nur ${zahl} von ${liste.length} Knöpfen geprüft`); break; }
    let e = [...d.querySelectorAll(WAS)].find((x) => merkmal(x) === m && rgSichtbar(x));
    if (!e) { ({ w, d } = await rgLaden(rahmen, adresse, 1280)); vorbereiten(); e = [...d.querySelectorAll(WAS)].find((x) => merkmal(x) === m && rgSichtbar(x)); if (!e) continue; }
    if (e.disabled || offen().length) continue;
    // Aufgeklappte Menüs schließt sonst der Mausdruck vor dem Klick, den es hier nicht gibt
    for (let i = 0; i < 3 && d.querySelector(".gsra-action-menu"); i++) { d.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); await rgWarte(60); }
    zahl++;
    const war = w.__rg + w.__attrappe.aufrufe.length, schonAn = e.matches(".active, .aktiv, [aria-selected=true], [aria-pressed=true], [aria-current]"), name = rgKurz(e);
    rahmen.__weg = false;
    e.focus();
    e.click();
    const tut = await rgBis(() => rahmen.__weg || rahmen.contentDocument !== d || w.__rg + w.__attrappe.aufrufe.length !== war || d.querySelector(":invalid:focus"), 450);
    if (!tut && !schonAn) melde("Knopf", `ohne Wirkung: ${name}`);
    await rgWarte(180);
    if (rahmen.__weg || rahmen.contentDocument !== d) { await rgWarte(300); ({ w, d } = await rgLaden(rahmen, adresse, 1280)); vorbereiten(); continue; }
    const fenster = offen().at(-1);
    if (!fenster) continue;
    if (!(fenster.getAttribute("aria-label") || d.getElementById(fenster.getAttribute("aria-labelledby") || "")?.textContent.trim())) melde("Fenster", `ohne Namen (${name}): ${rgKurz(fenster).slice(0, 70)}`);
    const drin = fenster.closest(".gsra-dialog-overlay") ?? fenster;
    if (!drin.contains(d.activeElement)) melde("Fenster", `Fokus bleibt draußen (${name}): ${rgKurz(d.activeElement ?? d.body).slice(0, 50)}`);
    for (const b of drin.querySelectorAll("button, input:not([type=hidden]), select, textarea, a[href]")) if (rgSichtbar(b) && !rgName(b, d)) melde("Beschriftung", `im Fenster (${name}): ${rgKurz(b)} ${b.type ?? ""}`);
    if (fenster.scrollWidth > fenster.clientWidth + 2) melde("Breite", `Fenster (${name}) scrollt seitlich`);
    for (let i = 0; i < 3 && offen().length; i++) { (d.activeElement ?? d.body).dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); await rgWarte(330); }
    if (offen().length) { melde("Fenster", `Escape schließt nicht (${name})`); ({ w, d } = await rgLaden(rahmen, adresse, 1280)); vorbereiten(); }
    else if (e.isConnected && rgSichtbar(e) && d.activeElement !== e && (!d.activeElement || d.activeElement === d.body)) melde("Fenster", `Fokus geht nach dem Schließen verloren (${name})`);
  }
  return { w, zahl };
}

window.rundgangPruefung = async function (teil = "mitglied", nurSeiten = null) {
  await rgBis(() => document.readyState === "complete" && document.body, 15000);
  if (typeof ruhePruefen !== "function") { const s = document.createElement("script"); s.src = "/hover-pruefung.js"; document.head.append(s); await new Promise((r) => (s.onload = r)); }
  delete window.top.__schreib085;
  const start = Date.now(), funde = new Map(), knoepfe = /^knoepfe(\d)$/.exec(teil), rolle = knoepfe ? "mitglied" : teil === "leer" ? "mitglied" : teil;
  let seiten = nurSeiten ?? RG_SEITEN, gut = 0;
  if (knoepfe && !nurSeiten) seiten = RG_SEITEN.filter((_, i) => i % 4 === Number(knoepfe[1]) - 1);
  // Seiten, auf die das Menü zeigt, die hier aber fehlen
  const menue = [...document.querySelectorAll("header a[href]")].map((a) => a.getAttribute("href").split(/[?#]/)[0]).filter((h) => /^[\w-]+\.html$/.test(h) && !RG_SEITEN.includes(h));
  if (menue.length) funde.set("Rundgang", [`unbekannte Seiten: ${[...new Set(menue)].join(", ")}`]);
  const auftraege = seiten.flatMap((s) => (knoepfe ? [[s, 1280]] : [[s, 1280], [s, 390]]));
  const einer = async () => {
    const rahmen = document.createElement("iframe");
    document.body.append(rahmen);
    for (let a; (a = auftraege.shift());) {
      const [seite, breite] = a, meldungen = new Set(), wo = knoepfe ? `${seite} (Knöpfe)` : `${seite} ${breite}`;
      const melde = (art, text) => { if (!RG_ERLAUBT.some(([s, k, muster, nur]) => (s === "*" || s === seite) && k === art && (!nur || nur === rolle) && muster.test(text))) meldungen.add(`${art}: ${text}`); };
      const rolleHier = seite === "admin.html" && knoepfe ? "admin" : rolle, adresse = `${seite}?als=${rolleHier}&langsam=0&leer=${teil === "leer" ? 1 : 0}&stufe=pole&n=${Date.now()}`;
      let w = null;
      try {
        if (knoepfe) ({ w } = await rgDruecken(rahmen, adresse, melde, start + 85000));
        else { let d; ({ w, d } = await rgLaden(rahmen, adresse, breite)); await rgAnsehen(w, d, seite, breite, melde); }
        for (const f of w.__attrappe?.fehler ?? []) melde("Fehler", `${f.art}: ${f.text.replace(/\s+/g, " ").slice(0, 220)}`);
        if (w.__boese) melde("Schadcode", "wurde ausgeführt");
        for (const r of w.performance.getEntriesByType("resource")) if (r.responseStatus >= 400) melde("Datei", `${r.responseStatus} ${r.name.replace(location.origin, "").slice(0, 90)}`);
      } catch (e) { melde("Abbruch", String(e?.stack ?? e).slice(0, 300)); }
      if (meldungen.size) funde.set(wo, [...meldungen]); else gut++;
    }
    rahmen.remove();
  };
  // Knöpfe nur nacheinander: Es gibt nur einen Tastatur-Fokus, mehrere Rahmen nähmen ihn sich gegenseitig weg
  await Promise.all(knoepfe ? [einer()] : [einer(), einer(), einer()]);
  return { gut, schlecht: Object.fromEntries(funde) };
};
