// Prüft im Browser (Mock-Server) die Hover-Zustände aller Seiten:  await hoverPruefung(["index.html", …])
// In der App-Vorschau (Port 1420) prüft  await hoverPruefungHier()  die gerade gezeigte Ansicht;
// laden mit  await import("/__pruefung/hover-pruefung.js")
//
// Hover lässt sich nicht fernsteuern. Deshalb wird jede :hover-Regel zusätzlich für das Attribut data-hov-an angelegt und
// auf jedes anklickbare Element angewendet. Gemeldet wird je Element-Art:
//   schlecht  Schrift gegen Fläche unter 4,5 : 1 (das ist auch jedes „Gelb auf Gelb“)
//   starr     beim Überfahren ändert sich nichts Sichtbares
//   ruhe      Texte, die schon ohne Hover schlecht lesbar sind (große Schrift: 3 : 1, sonst 4,5 : 1)
//   verdeckt  Ausgewähltes, dessen Kennzeichen unter der Maus verschwindet (Wunsch 23.12.: „klicke an, kurz gelb, dann wieder
//             blau“). Jede Element-Art wird dafür künstlich ausgewählt (ZUSTAENDE) – so fallen auch Zustände auf, die die
//             Seite gerade nicht zeigt. „weg“ = sieht aus wie nicht ausgewählt; „Farbe“ = Kennzeichen wechselt den Farbton.
//   kasten    eine eckige Fläche ohne Luft um ein Zeichen – sieht aus wie markierter Text (Wunsch 24.12., Schließen-Kreuze)
//   reste     Blau, das in einer anderen Farbwelt stehen geblieben ist (nur mit { farben }, z. B. Rennrot)
// Farbwelten:  await hoverPruefung(seiten, { farben: { modus: "hell", werte: { "--gsra-blue": "#c8102e", … } } })
// Die Werte liefert seitenVariablen() aus app/src/farbwelt.ts.
"use strict";

const WAHL = "a[href], button, summary, select, [role=button], [role=tab], [role=option], label:has(input[type=checkbox]), .mk-card, .co-card, .sh-card, .home-event, .wa-chat-item, .wa-quick-tile";

function hoverRegelnKopieren(dok) {
  // direkt hinter der echten Regel einfügen – am Ende der Datei würde die Kopie sonst Regeln schlagen, gegen die :hover verliert
  const gehen = (gruppe) => {
    for (let i = gruppe.cssRules.length - 1; i >= 0; i--) {
      const r = gruppe.cssRules[i];
      if (r.cssRules?.length && r.selectorText === undefined) gehen(r);
      else if (r.selectorText?.includes(":hover")) {
        // einzeln absichern: „::-webkit-slider-thumb[data-hov-an]“ gibt es nicht, der Rest der Datei muss trotzdem kopiert werden
        try { gruppe.insertRule(`${r.selectorText.replaceAll(":hover", "[data-hov-an]")}{${r.style.cssText}}`, i + 1); } catch { dok.hoverUebersprungen = [...(dok.hoverUebersprungen ?? []), r.selectorText]; }
      }
    }
  };
  for (const s of dok.styleSheets) { try { gehen(s); } catch { /* fremde Schrift-Datei */ } }
  const stil = dok.createElement("style");
  stil.textContent = `*:not(#_a):not(#_b),*:not(#_a):not(#_b)::before,*:not(#_a):not(#_b)::after{transition:none!important;animation:none!important}`;
  dok.head.append(stil);
}

const farbe = (w) => { const m = w.replace("srgb", "").match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0], k = w.startsWith("color(") ? 255 : 1; return { r: m[0] * k, g: m[1] * k, b: m[2] * k, a: m[3] ?? 1 }; };
const ueber = (o, u) => ({ r: o.r * o.a + u.r * (1 - o.a), g: o.g * o.a + u.g * (1 - o.a), b: o.b * o.a + u.b * (1 - o.a), a: 1 });
const hell = (f) => { const k = [f.r, f.g, f.b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2]; };
const kontrast = (a, b) => { const [x, y] = [hell(a), hell(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

/** Farbe hinter dem Text: Flächen von außen nach innen übereinander, bei schrägen Knöpfen zählt die offene Innenfläche */
function flaeche(el, sicht) {
  const kette = [];
  for (let e = el; e; e = e.parentElement) kette.unshift(e);
  let f = { r: 11, g: 12, b: 16, a: 1 };
  for (const e of kette) {
    const s = sicht.getComputedStyle(e);
    f = ueber(farbe(s.backgroundColor), f);
    // Verläufe: die deckendste Farbe zählt (vorsichtig gerechnet), url() und durchsichtige Lichter nicht
    // (gezeichnete Linien unter Links zählen nicht als Fläche)
    if (!/^0px|1\.5px/.test(s.backgroundSize)) for (const w of s.backgroundImage.match(/rgba?\([^)]+\)/g) ?? []) { const c = farbe(w); if (c.a > 0.5) f = ueber(c, f); }
    for (const wo of ["::before", "::after"]) {
      const v = sicht.getComputedStyle(e, wo);
      if (v.content !== "none" && v.position === "absolute" && v.zIndex === "-1" && Number(v.opacity) > 0.5 && !/calc\(50%/.test(v.clipPath)) {
        f = ueber(farbe(v.backgroundColor), f);
        for (const w of v.backgroundImage.match(/rgba?\([^)]+\)/g) ?? []) { const c = farbe(w); if (c.a > 0.5) f = ueber(c, f); }
      }
    }
  }
  return f;
}

function bild(el, sicht) {
  const s = sicht.getComputedStyle(el), v = sicht.getComputedStyle(el, "::before"), n = sicht.getComputedStyle(el, "::after");
  return [s.color, s.backgroundColor, s.backgroundImage, s.backgroundSize, s.borderColor, s.boxShadow, s.transform, s.textDecorationLine, s.filter, s.opacity, v.clipPath, v.backgroundColor, v.opacity, n.width, n.opacity, n.backgroundColor, n.clipPath, n.transform].join("|");
}

/** Alle sichtbaren Texte ohne Hover */
function ruhePruefen(dok, sicht) {
  const aus = new Map();
  for (const t of dok.body.querySelectorAll("*")) {
    if (![...t.childNodes].some((k) => k.nodeType === 3 && k.textContent.trim()) || t.closest("option, script, style, [disabled], .disabled")) continue;
    if (!t.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const s = sicht.getComputedStyle(t), px = parseFloat(s.fontSize), gross = px >= 24 || (px >= 18.6 && Number(s.fontWeight) >= 700);
    const f = flaeche(t, sicht), k = kontrast(ueber(farbe(s.color), f), f);
    if (k < (gross ? 3 : 4.5)) aus.set(`${t.tagName.toLowerCase()}.${t.className}`, `${k.toFixed(1)} „${t.textContent.trim().slice(0, 24)}“`);
  }
  return Object.fromEntries(aus);
}

// Zustände „ausgewählt“, wie sie Webseite und App verwenden: [Name, setzen, zurücknehmen]
const attr = (n, w) => [`${n}=${w}`, (e) => { const alt = e.getAttribute(n); e.setAttribute(n, w); return () => (alt == null ? e.removeAttribute(n) : e.setAttribute(n, alt)); },
  (e) => { const alt = e.getAttribute(n); if (alt === w) e.setAttribute(n, "false"); return () => { if (alt === w) e.setAttribute(n, w); }; }];
const klasse = (k) => [`.${k}`, (e) => { const da = e.classList.contains(k); e.classList.add(k); return () => { if (!da) e.classList.remove(k); }; },
  (e) => { const da = e.classList.contains(k); e.classList.remove(k); return () => { if (da) e.classList.add(k); }; }];
const ZUSTAENDE = [attr("aria-pressed", "true"), attr("aria-selected", "true"), attr("aria-current", "true"), attr("aria-current", "page"), attr("aria-checked", "true"), attr("aria-expanded", "true"),
  ...["active", "aktiv", "selected", "gewaehlt", "an", "on", "current", "favorited", "markiert", "checked", "voted", "user-reacted", "voll", "done"].map(klasse),
  ["Häkchen", (e) => haken(e, true), (e) => haken(e, false)]];
// Auswahl über ein verstecktes Feld: „label:has(input:checked)“
function haken(e, an) {
  const f = e.matches("label, [data-haken]") ? e.querySelector("input[type=checkbox], input[type=radio]") : null, alt = f?.checked;
  if (f) f.checked = an;
  return () => { if (f) f.checked = alt; };
}

/** alles, womit eine Auswahl gezeigt werden kann – je Eigenschaft einzeln, für das Element und seine Kinder */
function kennzeichen(el, sicht) {
  const aus = {};
  [el, ...el.querySelectorAll("*")].slice(0, 14).forEach((e, i) => {
    const s = sicht.getComputedStyle(e);
    aus[`${i} Schrift`] = s.color; aus[`${i} Fläche`] = s.backgroundColor + (s.backgroundImage === "none" ? "" : s.backgroundImage);
    aus[`${i} Rand`] = s.borderTopWidth === "0px" && s.borderBottomWidth === "0px" ? "" : `${s.borderTopColor} ${s.borderBottomColor}`; aus[`${i} Schein`] = s.boxShadow;
    for (const wo of ["::before", "::after"]) { const v = sicht.getComputedStyle(e, wo); if (v.content !== "none") aus[`${i} ${wo}`] = `${v.backgroundColor} ${v.borderTopColor} ${v.width} ${v.opacity}`; }
  });
  return aus;
}
/** Farbton der kräftigsten Farbe eines Wertes in Grad – null bei Grau */
function ton(wert) {
  let best = null, kraft = 0.25;
  for (const m of String(wert).match(/rgba?\([^)]+\)|color\(srgb [^)]+\)/g) ?? []) {
    const { r, g, b, a } = farbe(m);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), k = ((max - min) / 255) * Math.min(1, a * 1.5);
    if (k <= kraft) continue;
    kraft = k;
    const d = max - min;
    best = (60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4)) % 360;
  }
  return best;
}
const tonWeit = (a, b) => { const x = ton(a), y = ton(b); if (x == null || y == null) return false; const d = Math.abs(x - y); return Math.min(d, 360 - d) > 35; };

/** Aus jeder Stil-Regel mit einem Zustand („.co-slot-day.active“) ein Testelement bauen – so sind auch Dialoge, Menüs und
 *  Kalender dabei, die gerade nicht offen sind. Liefert den Behälter; danach wieder entfernen. */
function probenBauen(dok) {
  const kasten = dok.createElement("div");
  kasten.id = "hoverProben";
  kasten.style.cssText = "position:fixed;left:0;top:0;width:900px;height:600px;overflow:auto;z-index:99998;background:#0b0c10";
  const zustand = /\.(active|aktiv|selected|gewaehlt|an|on|current|favorited|markiert|checked|voted|user-reacted|done)(?![\w-])|\[aria-(pressed|selected|current|checked|expanded)|:has\(input:checked\)/;
  const gebaut = new Set();
  const teilen = (s) => { const t = []; let tief = 0, x = ""; for (const c of s) { if (c === "(" || c === "[") tief++; if (c === ")" || c === "]") tief--; if (c === "," && !tief) { t.push(x); x = ""; } else x += c; } return [...t, x]; };
  const bauen = (selektor) => {
    if (!zustand.test(selektor) || /[+~]|:checked/.test(selektor.replace(/\[[^\]]*\]/g, "").replace(/:has\(input:checked\)/g, ""))) return;
    const schlicht = selektor.replace(/:has\(input:checked\)/g, "[data-haken]").replace(/::[\w-]+(\([^)]*\))?/g, "").replace(/:(not|has|where)\((?:[^()]|\([^()]*\))*\)/g, "").replace(/:is\(([^(),]*)[^()]*(?:\([^()]*\)[^()]*)*\)/g, "$1").replace(/:[\w-]+(\([^)]*\))?/g, "");
    const glieder = schlicht.split(/\s*>\s*|\s+/).map((g) => g.trim()).filter(Boolean);
    let mitte = -1;
    glieder.forEach((g, i) => { if (zustand.test(g) || g.includes("[data-haken]")) mitte = i; });
    if (mitte < 0 || gebaut.has(glieder.slice(0, mitte + 1).join(" "))) return;
    gebaut.add(glieder.slice(0, mitte + 1).join(" "));
    let ziel = kasten;
    for (const [i, g] of glieder.entries()) {
      const tag = /^[a-z][\w-]*/i.exec(g)?.[0] ?? (i === mitte ? "button" : "div");
      if (/^(html|body|main)$/i.test(tag)) continue;
      const e = dok.createElement(tag);
      for (const m of g.replace(/\[[^\]]*\]/g, "").matchAll(/\.([\w-]+)/g)) e.classList.add(m[1]);
      for (const m of g.matchAll(/\[([\w-]+)(?:[~^$*|]?=["']?([^"'\]]*)["']?)?\]/g)) e.setAttribute(m[1], m[2] ?? "");
      const id = /#([\w-]+)/.exec(g.replace(/\[[^\]]*\]/g, ""))?.[1];
      if (id) e.id = id;
      if (i === mitte) e.dataset.probe = glieder.slice(0, mitte + 1).join(" ");
      if (e.dataset.haken !== undefined) { const f = dok.createElement("input"); f.type = "checkbox"; e.append(f); }
      ziel.append(e);
      ziel = e;
    }
    if (!ziel.childElementCount) ziel.append("Probe");
  };
  const gehen = (gruppe) => { for (const r of gruppe.cssRules) { if (r.selectorText !== undefined) teilen(r.selectorText).forEach((s) => { if (!s.includes(":hover") && !s.includes("[data-hov-an]")) try { bauen(s.trim()); } catch { /* unbaubar */ } }); else if (r.cssRules?.length) gehen(r); } };
  for (const s of dok.styleSheets) { try { gehen(s); } catch { /* fremd */ } }
  dok.body.append(kasten);
  return kasten;
}

function auswahlPruefen(dok, sicht) {
  const kasten = probenBauen(dok);
  try { return auswahlVergleichen(dok, sicht); } finally { kasten.remove(); }
}

function auswahlVergleichen(dok, sicht) {
  const aus = new Map(), gesehen = new Set();
  // nur Zustände, die in den Stilvorlagen überhaupt vorkommen
  let stile = "";
  for (const s of dok.styleSheets) { try { for (const r of s.cssRules) stile += r.cssText; } catch { /* fremd */ } }
  const zustaende = ZUSTAENDE.filter(([n]) => n === "Häkchen" ? stile.includes(":has(input:checked)") : n.startsWith(".") ? new RegExp(`\\${n}(?![\\w-])`).test(stile) : stile.includes(n.split("=")[0]));
  const proben = [...dok.querySelectorAll("#hoverProben [data-probe]")];
  aus.set("(Testelemente aus den Stilvorlagen)", String(proben.length));
  for (const el of [...[...dok.querySelectorAll(WAHL)].filter((e) => !e.closest("#hoverProben")), ...proben]) {
    if (!el.dataset.probe && (!el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) || el.disabled)) continue;
    const art = el.dataset.probe ? `Stil „${el.dataset.probe}“` : `${el.tagName.toLowerCase()}${el.id && !/\d/.test(el.id) ? `#${el.id}` : ""}.${[...el.classList].join(".")} in .${[...(el.parentElement?.classList ?? [])].join(".")}`;
    if (gesehen.has(art)) continue;
    gesehen.add(art);
    const kette = []; for (let e = el; e; e = e.parentElement) kette.push(e);
    const mitHover = () => { kette.forEach((e) => e.setAttribute("data-hov-an", "")); const k = kennzeichen(el, sicht); kette.forEach((e) => e.removeAttribute("data-hov-an")); return k; };
    for (const [name, setzen, nehmen] of zustaende) {
      let zurueck = nehmen(el);
      const ohne = kennzeichen(el, sicht);
      zurueck();
      zurueck = setzen(el);
      const mit = kennzeichen(el, sicht), zeigt = Object.keys(mit).filter((k) => mit[k] !== ohne[k]);
      const mitMaus = zeigt.length ? mitHover() : null;
      zurueck();
      if (!mitMaus) continue; // dieser Zustand hat hier kein Aussehen
      zurueck = nehmen(el);
      const ohneMaus = mitHover();
      zurueck();
      // bleibt mindestens ein Kennzeichen unverändert stehen, ist die Auswahl weiter zu erkennen
      const weg = zeigt.some((k) => mitMaus[k] === mit[k]) ? [] : zeigt.filter((k) => mitMaus[k] === ohneMaus[k]), falsch = zeigt.filter((k) => mitMaus[k] !== mit[k] && tonWeit(mit[k], mitMaus[k]));
      if (weg.length && weg.length === zeigt.length) aus.set(`${art} ${name}`, `weg: ${weg.join(", ")}`);
      else if (falsch.length) aus.set(`${art} ${name}`, `Farbe: ${falsch.map((k) => `${k} ${mit[k].slice(0, 40)} → ${mitMaus[k].slice(0, 40)}`).join("; ")}`);
    }
  }
  return Object.fromEntries(aus);
}

function farbenSetzen(dok, farben) {
  for (const [n, w] of Object.entries(farben?.werte ?? {})) dok.documentElement.style.setProperty(n, w);
  if (farben?.modus) dok.documentElement.dataset.modus = farben.modus;
}

async function seitePruefen(rahmen, adresse, warten, farben) {
  rahmen.src = adresse;
  await new Promise((r) => (rahmen.onload = r));
  farbenSetzen(rahmen.contentDocument, farben);
  await new Promise((r) => setTimeout(r, warten));
  return dokumentPruefen(rahmen.contentWindow, rahmen.contentDocument, farben);
}

/** Hover-Fläche, die eng und eckig um ein Zeichen liegt (Regeln aus den Stilvorlagen als Testelemente, dazu alles Sichtbare) */
function kastenPruefen(dok, sicht) {
  const aus = new Map(), kasten = dok.createElement("div");
  kasten.style.cssText = "position:fixed;left:0;top:0;width:900px;height:600px;overflow:auto;z-index:99998";
  const klassen = new Set();
  const gehen = (g) => { for (const r of g.cssRules) { if (r.selectorText !== undefined) { if (r.selectorText.includes(":hover")) for (const m of r.selectorText.matchAll(/(?:^|[\s,>])((?:button|a|span|div)?(?:\.[\w-]+)+)(?::not\([^)]*\))*:hover/g)) klassen.add(m[1]); } else if (r.cssRules?.length) gehen(r); } };
  for (const s of dok.styleSheets) { try { gehen(s); } catch { /* fremd */ } }
  for (const k of klassen) {
    const e = dok.createElement(/^[a-z]+/.exec(k)?.[0] ?? "button");
    for (const m of k.matchAll(/\.([\w-]+)/g)) e.classList.add(m[1]);
    e.innerHTML = '<i class="fa-solid fa-xmark"></i>';
    e.dataset.kasten = k;
    kasten.append(e);
  }
  dok.body.append(kasten);
  for (const e of [...kasten.children, ...[...dok.querySelectorAll(WAHL)].filter((x) => x.checkVisibility?.() && !x.closest("#hoverProben"))]) {
    const s = sicht.getComputedStyle(e), eng = parseFloat(s.paddingLeft) + parseFloat(s.paddingRight) < 8 && s.borderTopLeftRadius === "0px" && s.clipPath === "none";
    if (!eng) continue;
    const vorher = farbe(s.backgroundColor).a, breite = e.getBoundingClientRect().width, inhalt = parseFloat(s.fontSize);
    if (breite > inhalt * 2.2 && e.dataset.kasten === undefined) continue; // breite Zeilen und Kacheln sind gewollt
    if (s.height !== "auto" && breite >= 34 && parseFloat(s.height) >= 34) continue; // feste Knopffläche in einer Leiste, das Zeichen hat Luft
    e.setAttribute("data-hov-an", "");
    const nachher = farbe(sicht.getComputedStyle(e).backgroundColor).a;
    e.removeAttribute("data-hov-an");
    if (nachher > vorher + 0.04) aus.set(e.dataset.kasten ?? `${e.tagName.toLowerCase()}#${e.id}.${[...e.classList].join(".")}`, "eckige Fläche ohne Rand");
  }
  kasten.remove();
  return Object.fromEntries(aus);
}

/** Blautöne, die trotz anderer Farbwelt zu sehen sind – auch unter der Maus */
function restePruefen(dok, sicht) {
  const aus = new Map();
  const blau = (w) => { const t = ton(w); return t !== null && t > 203 && t < 252; };
  const EIG = ["color", "backgroundColor", "backgroundImage", "borderTopColor", "borderLeftColor", "borderBottomColor", "boxShadow", "outlineColor"];
  const alle = [...dok.body.querySelectorAll("*")].filter((e) => !e.closest(".gsra-lade, svg, img, [data-marke], .icon-discord, .logo-link") && e.checkVisibility?.());
  const sehen = (e, wann) => {
    for (const wo of ["", "::before", "::after"]) {
      const s = sicht.getComputedStyle(e, wo || undefined);
      if (wo && s.content === "none") continue;
      for (const x of EIG) {
        if (/border/.test(x) && s[x.replace("Color", "Width")] === "0px") continue;
        if (x === "outlineColor" && s.outlineStyle === "none") continue;
        if (blau(s[x])) aus.set(`${e.tagName.toLowerCase()}.${[...e.classList].join(".")}${wo} ${x}${wann}`, String(s[x]).slice(0, 60));
      }
    }
  };
  for (const e of alle) sehen(e, "");
  for (const e of alle.filter((x) => x.matches(WAHL))) { e.setAttribute("data-hov-an", ""); sehen(e, " (Maus)"); e.removeAttribute("data-hov-an"); }
  return Object.fromEntries(aus);
}

function dokumentPruefen(sicht, dok, farben) {
  if (!dok.hoverKopiert) { hoverRegelnKopieren(dok); dok.hoverKopiert = true; }
  const schlecht = new Map(), starr = new Map(), ruhe = ruhePruefen(dok, sicht);
  let zahl = 0;
  for (const el of dok.querySelectorAll(WAHL)) {
    if (!el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) || el.disabled) continue;
    zahl++;
    const vorher = bild(el, sicht), kinder = [...el.querySelectorAll("*")], kv = kinder.map((k) => bild(k, sicht)).join();
    const an = []; for (let e = el; e; e = e.parentElement) { e.setAttribute("data-hov-an", ""); an.push(e); }
    const art = `${el.tagName.toLowerCase()}.${[...el.classList].join(".")}`;
    for (const t of [el, ...kinder]) {
      if (![...t.childNodes].some((k) => k.nodeType === 3 && k.textContent.trim()) && !t.matches("i")) continue;
      if (!t.checkVisibility()) continue;
      const k = kontrast(ueber(farbe(sicht.getComputedStyle(t).color), flaeche(t, sicht)), flaeche(t, sicht));
      if (k < (t.matches("i") ? 3 : 4.5)) schlecht.set(`${art}${t === el ? "" : ` > ${t.tagName.toLowerCase()}.${t.className}`}`, `${k.toFixed(1)} „${t.textContent.trim().slice(0, 24)}“`);
    }
    if (bild(el, sicht) === vorher && kinder.map((k) => bild(k, sicht)).join() === kv) starr.set(art, el.textContent.trim().slice(0, 24));
    an.forEach((e) => e.removeAttribute("data-hov-an"));
  }
  return { geprueft: zahl, uebersprungen: dok.hoverUebersprungen ?? [], verdeckt: auswahlPruefen(dok, sicht), kasten: kastenPruefen(dok, sicht), reste: farben?.werte?.["--gsra-blue"] ? restePruefen(dok, sicht) : {}, ruhe, schlecht: Object.fromEntries(schlecht), starr: Object.fromEntries(starr) };
}

/** Die offene Ansicht prüfen, ohne neu zu laden (App) */
window.hoverPruefungHier = (farben) => dokumentPruefen(window, document, farben);

/** Seiten nacheinander in einem Rahmen öffnen und prüfen */
window.hoverPruefung = async function (seiten, { breite = 1400, warten = 1500, farben = null } = {}) {
  const rahmen = document.createElement("iframe");
  rahmen.style.cssText = `position:fixed;left:0;top:0;width:${breite}px;height:900px;z-index:99999;background:#000`;
  document.body.append(rahmen);
  const aus = {};
  for (const s of seiten) { try { aus[s] = await seitePruefen(rahmen, s, warten, farben); } catch (e) { aus[s] = String(e); } }
  rahmen.remove();
  return aus;
};
