// Ganz am Anfang jeder Seite, nur wenn nicht Deutsch gewählt ist (src/sprache.ts): kurz warten, bis die Übersetzung da ist
// (sonst blitzt Deutsch auf), und Datum und Zahlen in der gewählten Sprache schreiben.
"use strict";
(() => {
    const w = /** @type {any} */ (window);
    let sprache = typeof w.gsraAppSprache === "string" ? w.gsraAppSprache : null;
    try { sprache ??= localStorage.getItem("gsra.sprache"); } catch { /* gesperrt: Deutsch */ }
    if (sprache !== "en") return;
    const html = document.documentElement;
    html.lang = "en";
    html.classList.add("sprache-laedt");
    window.setTimeout(() => html.classList.remove("sprache-laedt"), 2500); // nie länger leer, auch wenn das Laden scheitert

    // Alles im Code schreibt „de-DE“. Das Datum wird 1 Jan 2027 statt 01/01/2027: Das lesen Briten und Amerikaner gleich.
    const ORT = "en-GB", istDe = (/** @type {any} */ l) => l === undefined || l === "de-DE" || (l === "de" && !("__TAURI_INTERNALS__" in w));
    const MONATE = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const klar = (/** @type {string} */ s) => s.replace(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g, (_, t, m, j) => `${Number(t)} ${MONATE[Number(m) - 1] ?? m}${j ? ` ${j}` : ""}`);
    const D = /** @type {any} */ (Date.prototype);
    for (const name of ["toLocaleString", "toLocaleDateString", "toLocaleTimeString"]) {
        const alt = D[name];
        D[name] = function (/** @type {any} */ l, /** @type {any} */ o) { return istDe(l) ? klar(alt.call(this, ORT, o)) : alt.call(this, l, o); };
    }
    // Zahlen: Tausender mit schmalem Leerzeichen; das Komma wird beim Übersetzen überall gleich zum Punkt (auch in 1:23,456)
    const N = /** @type {any} */ (Number.prototype), zahl = N.toLocaleString;
    N.toLocaleString = function (/** @type {any} */ l, /** @type {any} */ o) { return istDe(l) ? zahl.call(this, "de-DE", o).replace(/(\d)\.(?=\d{3})/g, "$1\u202f") : zahl.call(this, l, o); };
    const I = /** @type {any} */ (Intl);
    for (const name of ["DateTimeFormat", "RelativeTimeFormat", "ListFormat", "PluralRules", "DisplayNames"]) {
        if (!I[name]) continue;
        const neu = (/** @type {any[]} */ a) => [istDe(a[0]) ? ORT : a[0], ...a.slice(1)];
        I[name] = new Proxy(I[name], { construct: (z, a) => new z(...neu(a)), apply: (z, d, a) => z.apply(d, neu(a)) });
    }
})();
