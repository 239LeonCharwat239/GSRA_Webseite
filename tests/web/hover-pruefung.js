// Prüft im Browser (Mock-Server) die Hover-Zustände aller Seiten:  await hoverPruefung(["index.html", …])
// In der App-Vorschau (Port 1420) prüft  await hoverPruefungHier()  die gerade gezeigte Ansicht;
// laden mit  await import("/__pruefung/hover-pruefung.js")
//
// Hover lässt sich nicht fernsteuern. Deshalb wird jede :hover-Regel zusätzlich mit der Klasse .hov-an angelegt und
// auf jedes anklickbare Element angewendet. Gemeldet wird je Element-Art:
//   schlecht  Schrift gegen Fläche unter 4,5 : 1 (das ist auch jedes „Gelb auf Gelb“)
//   starr     beim Überfahren ändert sich nichts Sichtbares
//   ruhe      Texte, die schon ohne Hover schlecht lesbar sind (große Schrift: 3 : 1, sonst 4,5 : 1)
"use strict";

const WAHL = "a[href], button, summary, select, [role=button], [role=tab], [role=option], label:has(input[type=checkbox]), .mk-card, .co-card, .sh-card, .home-event, .wa-chat-item, .wa-quick-tile";

function hoverRegelnKopieren(dok) {
  let text = "";
  const gehen = (regeln, vor = "", nach = "") => {
    for (const r of regeln) {
      if (r.type === 4) { if (dok.defaultView.matchMedia(r.conditionText).matches) gehen(r.cssRules, vor, nach); }
      else if (r.cssRules && r.selectorText === undefined) gehen(r.cssRules, vor, nach);
      else if (r.selectorText?.includes(":hover")) text += `${r.selectorText.replaceAll(":hover", ".hov-an")}{${r.style.cssText}}\n`;
    }
  };
  for (const s of dok.styleSheets) { try { gehen(s.cssRules); } catch { /* fremde Schrift-Datei */ } }
  const stil = dok.createElement("style");
  stil.textContent = `*:not(#_a):not(#_b),*:not(#_a):not(#_b)::before,*:not(#_a):not(#_b)::after{transition:none!important;animation:none!important}\n${text}`;
  dok.head.append(stil);
}

const farbe = (w) => { const m = w.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0]; return { r: m[0], g: m[1], b: m[2], a: m[3] ?? 1 }; };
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
      if (v.content !== "none" && v.position === "absolute" && v.zIndex === "-1" && Number(v.opacity) > 0.5 && !/calc\(50%/.test(v.clipPath)) f = ueber(farbe(v.backgroundColor), f);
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

async function seitePruefen(rahmen, adresse, warten) {
  rahmen.src = adresse;
  await new Promise((r) => (rahmen.onload = r));
  await new Promise((r) => setTimeout(r, warten));
  return dokumentPruefen(rahmen.contentWindow, rahmen.contentDocument);
}

function dokumentPruefen(sicht, dok) {
  if (!dok.hoverKopiert) { hoverRegelnKopieren(dok); dok.hoverKopiert = true; }
  const schlecht = new Map(), starr = new Map(), ruhe = ruhePruefen(dok, sicht);
  let zahl = 0;
  for (const el of dok.querySelectorAll(WAHL)) {
    if (!el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) || el.disabled) continue;
    zahl++;
    const vorher = bild(el, sicht), kinder = [...el.querySelectorAll("*")], kv = kinder.map((k) => bild(k, sicht)).join();
    const an = []; for (let e = el; e; e = e.parentElement) { e.classList.add("hov-an"); an.push(e); }
    const art = `${el.tagName.toLowerCase()}.${[...el.classList].filter((k) => k !== "hov-an").join(".")}`;
    for (const t of [el, ...kinder]) {
      if (![...t.childNodes].some((k) => k.nodeType === 3 && k.textContent.trim()) && !t.matches("i")) continue;
      if (!t.checkVisibility()) continue;
      const k = kontrast(ueber(farbe(sicht.getComputedStyle(t).color), flaeche(t, sicht)), flaeche(t, sicht));
      if (k < (t.matches("i") ? 3 : 4.5)) schlecht.set(`${art}${t === el ? "" : ` > ${t.tagName.toLowerCase()}.${t.className}`}`, `${k.toFixed(1)} „${t.textContent.trim().slice(0, 24)}“`);
    }
    if (bild(el, sicht) === vorher && kinder.map((k) => bild(k, sicht)).join() === kv) starr.set(art, el.textContent.trim().slice(0, 24));
    an.forEach((e) => e.classList.remove("hov-an"));
  }
  return { geprueft: zahl, ruhe, schlecht: Object.fromEntries(schlecht), starr: Object.fromEntries(starr) };
}

/** Die offene Ansicht prüfen, ohne neu zu laden (App) */
window.hoverPruefungHier = () => dokumentPruefen(window, document);

/** Seiten nacheinander in einem Rahmen öffnen und prüfen */
window.hoverPruefung = async function (seiten, { breite = 1400, warten = 1500 } = {}) {
  const rahmen = document.createElement("iframe");
  rahmen.style.cssText = `position:fixed;left:0;top:0;width:${breite}px;height:900px;z-index:99999;background:#000`;
  document.body.append(rahmen);
  const aus = {};
  for (const s of seiten) { try { aus[s] = await seitePruefen(rahmen, s, warten); } catch (e) { aus[s] = String(e); } }
  rahmen.remove();
  return aus;
};
