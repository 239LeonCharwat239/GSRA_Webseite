// Die eigenen GSRA-Sticker: im Programm gezeichnet (keine Bilddateien, keine Kosten), scharf in jeder Größe.
// Bewegung nur über Attribute der Zeichnung – so gilt sie auch dort, wo die App keine eingebetteten Stile erlaubt.
// Eine Nachricht enthält nur den Namen des Stickers; unbekannte Namen zeigt der Messenger als einfachen Hinweis.

import { schriftzug } from "./renn-schrift";

const BLAU = "#0055ff", BLAU_HELL = "#4d8bff", GELB = "#ffcc00", DUNKEL = "#0a0e1a", WEISS = "#ffffff", ROT = "#ff3341", GRUEN = "#13c964", LILA = "#a335ee", GRAU = "#c9d2e3";
const RAND = `stroke="${DUNKEL}" stroke-width="11" stroke-linejoin="round" stroke-linecap="round"`;
const zahl = (n: number) => +n.toFixed(1);

type Bild = (an: boolean) => string;
export interface GsraSticker { id: string; titel: string; worte: string }

// ---------------------------------------------------------------------------------------------------------------------
// Bausteine
// ---------------------------------------------------------------------------------------------------------------------
/** Bewegung, nur wenn der Sticker leben darf: dreimal, dann ist Ruhe */
const lauf = (an: boolean, attribut: string, werte: string, dauer: number, mehr = "") =>
  an ? `<animate attributeName="${attribut}" values="${werte}" dur="${dauer}s" repeatCount="${Math.ceil(9 / dauer)}" ${mehr}/>` : "";
const dreh = (an: boolean, werte: string, dauer: number, mehr = "") =>
  an ? `<animateTransform attributeName="transform" type="rotate" values="${werte}" dur="${dauer}s" repeatCount="${Math.ceil(9 / dauer)}" ${mehr}/>` : "";
const rutsch = (an: boolean, werte: string, dauer: number, mehr = "") =>
  an ? `<animateTransform attributeName="transform" type="translate" values="${werte}" dur="${dauer}s" repeatCount="${Math.ceil(9 / dauer)}" ${mehr}/>` : "";

/** Schriftzug mittig, schräg, mit Schatten und Kontur; passt sich der Breite an */
function wort(text: string, { y = 392, hoehe = 84, breit = 430, farbe = GELB, tief = "#ff9d00" } = {}): string {
  const s = schriftzug(text), f = Math.min(hoehe / 10, (breit - 34) / (s.breite + 3.4)), h = 10 * f, nr = `w${Math.round(s.breite * 10)}${farbe.slice(1, 4)}`;
  const linie = (breite: number, farbe: string, dx = 0, dy = 0) => `<path d="${s.d}" fill="none" stroke="${farbe}" stroke-width="${breite}" stroke-linejoin="round" stroke-linecap="round"${dx || dy ? ` transform="translate(${dx} ${dy})"` : ""}/>`;
  return `<defs><linearGradient id="${nr}" gradientUnits="userSpaceOnUse" x1="0" y1="${-1 - s.oben}" x2="0" y2="11"><stop offset="0" stop-color="#fff"/><stop offset=".34" stop-color="${farbe}"/><stop offset="1" stop-color="${tief}"/></linearGradient></defs>
    <g transform="translate(${zahl(256 - (s.breite * f) / 2 + h * 0.1)} ${zahl(y + (hoehe - h) / 2)}) skewX(-11) scale(${+f.toFixed(3)})">${linie(5.2, DUNKEL, 0.5, 0.9)}${linie(5, DUNKEL)}${linie(2.7, `url(#${nr})`)}</g>`;
}

/** Schräge Tafel hinter der Schrift */
const tafel = (farbe: string, y = 374, h = 118) => `<path d="M66 ${y} H478 L446 ${y + h} H34 Z" fill="${farbe}" ${RAND}/><path d="M80 ${y + 12} H462 L458 ${y + 27} H76 Z" fill="#fff" opacity=".25"/>`;

/** Helm von schräg vorn; in das Visier kommt das Gesicht */
function helm(gesicht: string, an: boolean, { farbe = BLAU, wippen = "0 0;0 -9;0 0" } = {}): string {
  return `<g>${rutsch(an, wippen, 1.5, 'calcMode="spline" keyTimes="0;.5;1" keySplines=".4 0 .6 1;.4 0 .6 1"')}
    <path d="M256 40 C378 40 452 118 452 222 V286 C452 332 420 358 378 358 H134 C92 358 60 332 60 286 V222 C60 118 134 40 256 40 Z" fill="${farbe}" ${RAND}/>
    <path d="M256 46 C366 46 440 116 446 206 C400 130 330 98 256 98 C182 98 112 130 66 206 C72 116 146 46 256 46 Z" fill="#fff" opacity=".2"/>
    <path d="M222 44 H290 L278 122 H234 Z" fill="${GELB}"/><path d="M200 46 L212 124 M312 46 L300 124" stroke="#fff" stroke-width="9" fill="none"/>
    <path d="M94 176 C94 146 116 130 146 130 H366 C396 130 418 146 418 176 V234 C418 270 392 288 358 288 H154 C120 288 94 270 94 234 Z" fill="#101a33" ${RAND}/>
    <path d="M112 178 C112 158 126 148 148 148 H262 L196 270 H156 C130 270 112 258 112 234 Z" fill="#fff" opacity=".1"/>
    ${gesicht}
    <path d="M186 312 H326 M206 334 H306" stroke="${DUNKEL}" stroke-width="10" stroke-linecap="round"/>
    <circle cx="80" cy="214" r="20" fill="${GELB}" ${RAND}/><circle cx="432" cy="214" r="20" fill="${GELB}" ${RAND}/></g>`;
}
const AUGE = `fill="none" stroke="${GELB}" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"`;
const zwinkern = (an: boolean, x: number) => `<ellipse cx="${x}" cy="208" rx="17" ry="27" fill="${GELB}">${lauf(an, "ry", "27;27;3;27;27", 2.6, 'keyTimes="0;.45;.5;.55;1"')}</ellipse>`;

/** Wehende Flagge; „kariert“ zeichnet Felder, die sich mit dem Stoff bewegen */
function flagge(an: boolean, farbe: string, kariert = false): string {
  const X = 118, Y = 52, B = 330, H = 214, welle = (x: number, t: number) => 20 * Math.sin((x / B) * 6.6 - t) * (0.25 + 0.75 * (x / B));
  const PHASEN = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (i / 8) * Math.PI * 2);
  const kante = (t: number, y: number, von: number, bis: number) => Array.from({ length: 13 }, (_, i) => von + ((bis - von) * i) / 12).map((x) => `${zahl(X + x)} ${zahl(Y + y + welle(x, t))}`);
  const flaeche = (t: number, x0: number, x1: number, y0: number, y1: number) => `M${kante(t, y0, x0, x1).join(" L")} L${kante(t, y1, x1, x0).join(" L")} Z`;
  const pfad = (f: (t: number) => string, mehr: string) => `<path d="${f(0.6)}" ${mehr}>${lauf(an, "d", PHASEN.map((p) => f(p + 0.6)).join(";"), 1.5)}</path>`;
  const spalten = 6, zeilen = 4, felder = (t: number) => Array.from({ length: spalten * zeilen }, (_, i) => [i % spalten, Math.floor(i / spalten)]).filter(([s, z]) => (s + z) % 2 === 0)
    .map(([s, z]) => flaeche(t, (s * B) / spalten, ((s + 1) * B) / spalten, (z * H) / zeilen, ((z + 1) * H) / zeilen)).join(" ");
  return `<path d="M112 40 V372" stroke="${DUNKEL}" stroke-width="30" stroke-linecap="round"/><path d="M112 42 V370" stroke="${GRAU}" stroke-width="12" stroke-linecap="round"/><circle cx="112" cy="38" r="15" fill="${GELB}" ${RAND}/>
    ${pfad((t) => flaeche(t, 0, B, 0, H), `fill="${kariert ? WEISS : farbe}" ${RAND}`)}
    ${kariert ? pfad(felder, `fill="${DUNKEL}"`) : pfad((t) => `${flaeche(t, 60, 104, 6, H - 6)} ${flaeche(t, 214, 262, 6, H - 6)}`, 'fill="#fff" opacity=".22"')}`;
}

/** Reifen von der Seite, dreht sich */
const reifen = (an: boolean, x: number, y: number, r: number, streifen: string, tempo = 2.4) => `<g transform="translate(${x} ${y})"><circle r="${r}" fill="#1b2233" ${RAND}/>
  <circle r="${r * 0.82}" fill="none" stroke="${streifen}" stroke-width="${r * 0.09}" stroke-dasharray="${zahl(r * 1.9)} ${zahl(r * 0.676)}"/>
  <circle r="${r * 0.6}" fill="${GRAU}" ${RAND}/><g>${dreh(an, "0;360", tempo)}${[0, 72, 144, 216, 288].map((w) => `<path d="M0 0 L0 ${-r * 0.5}" stroke="${DUNKEL}" stroke-width="${r * 0.13}" stroke-linecap="round" transform="rotate(${w})"/>`).join("")}</g>
  <circle r="${r * 0.15}" fill="${GELB}" stroke="${DUNKEL}" stroke-width="7"/></g>`;

const tropfen = (x: number, y: number, s = 1, farbe = "#58b7ff") => `<path d="M0 -22 C12 -4 18 4 18 14 A18 18 0 0 1 -18 14 C-18 4 -12 -4 0 -22 Z" transform="translate(${x} ${y}) scale(${s})" fill="${farbe}" stroke="${DUNKEL}" stroke-width="8"/>`;
const herz = (x: number, y: number, s: number, farbe = ROT) => `<path d="M0 26 C-34 2 -30 -26 -12 -26 C-4 -26 0 -18 0 -14 C0 -18 4 -26 12 -26 C30 -26 34 2 0 26 Z" transform="translate(${x} ${y}) scale(${s})" fill="${farbe}" stroke="${DUNKEL}" stroke-width="${zahl(9 / s)}" stroke-linejoin="round"/>`;
const wolke = (y = 0) => `<path d="M136 ${210 + y} C88 ${210 + y} 72 ${150 + y} 116 ${132 + y} C112 ${78 + y} 184 ${54 + y} 214 ${92 + y} C240 ${38 + y} 338 ${46 + y} 344 ${114 + y} C404 ${104 + y} 430 ${204 + y} 364 ${210 + y} Z"`;

// ---------------------------------------------------------------------------------------------------------------------
// Die Sticker
// ---------------------------------------------------------------------------------------------------------------------
const ALLE: (GsraSticker & { bild: Bild })[] = [
  { id: "los", titel: "Los!", worte: "start ampel rennen go", bild: (an) => {
    const lampen = [0, 1, 2, 3, 4].map((i) => `<circle cx="${112 + i * 72}" cy="190" r="26" fill="${an ? "#3a1016" : GRUEN}" stroke="${DUNKEL}" stroke-width="8">${lauf(an, "fill", `${i ? "#3a1016;" : ""}${ROT};${ROT};${GRUEN};${GRUEN}`, 4.2, `calcMode="discrete" keyTimes="${i ? `0;${(0.1 + i * 0.12).toFixed(2)}` : "0"};.7;.74;.99" fill="freeze"`)}</circle>`).join("");
    return `<path d="M256 30 V96" stroke="${DUNKEL}" stroke-width="26"/><rect x="58" y="76" width="396" height="172" rx="24" fill="#232c42" ${RAND}/><path d="M74 96 H438" stroke="#fff" stroke-width="8" opacity=".25"/>
      ${[0, 1, 2, 3, 4].map((i) => `<circle cx="${112 + i * 72}" cy="126" r="17" fill="#0d1220"/>`).join("")}${lampen}${wort("LOS!", { y: 292, hoehe: 146 })}`; } },
  { id: "freie-fahrt", titel: "Freie Fahrt", worte: "grün flagge gruen", bild: (an) => flagge(an, GRUEN) + tafel(GRUEN) + wort("FREIE FAHRT", { farbe: WEISS, tief: "#d9ffe9" }) },
  { id: "vorsicht", titel: "Vorsicht!", worte: "gelb flagge unfall achtung", bild: (an) => flagge(an, GELB) + tafel(DUNKEL) + wort("VORSICHT!") },
  { id: "platz-da", titel: "Platz da!", worte: "blau flagge überrunden", bild: (an) => flagge(an, BLAU) + tafel(BLAU) + wort("PLATZ DA!", { farbe: WEISS, tief: "#bcd4ff" }) },
  { id: "stopp", titel: "Stopp!", worte: "rot flagge abbruch halt", bild: (an) => flagge(an, ROT) + tafel(ROT) + wort("STOPP!", { farbe: WEISS, tief: "#ffd3d6" }) },
  { id: "ziel", titel: "Ziel!", worte: "karierte flagge ende fertig gewonnen", bild: (an) => flagge(an, WEISS, true) + wort("ZIEL!", { y: 332, hoehe: 134 }) },
  { id: "box-box", titel: "Box, Box!", worte: "boxenstopp pit reifenwechsel", bild: (an) => `<path d="M256 330 V476" stroke="${DUNKEL}" stroke-width="40" stroke-linecap="round"/><path d="M256 330 V474" stroke="${GRAU}" stroke-width="20" stroke-linecap="round"/>
      <rect x="54" y="42" width="404" height="306" rx="26" fill="#131a2c" ${RAND}/><rect x="72" y="60" width="368" height="270" rx="14" fill="none" stroke="${GELB}" stroke-width="8"/>
      ${wort("BOX", { y: 84, hoehe: 104, breit: 340 })}${wort("BOX", { y: 212, hoehe: 104, breit: 340, farbe: WEISS, tief: "#c9d8ff" })}
      <g>${rutsch(an, "0 0;14 0;0 0", 0.9)}<path d="M330 402 H420 V376 L484 424 L420 472 V446 H330 Z" fill="${GELB}" ${RAND}/></g>` },
  { id: "p1", titel: "P1", worte: "sieg pokal gewonnen erster", bild: (an) => `<g>${dreh(an, "-4 256 200;4 256 200;-4 256 200", 1.6)}
      <path d="M130 74 H78 C66 150 108 196 164 204 M382 74 H434 C446 150 404 196 348 204" fill="none" stroke="${DUNKEL}" stroke-width="42" stroke-linecap="round"/><path d="M130 74 H78 C66 150 108 196 164 204 M382 74 H434 C446 150 404 196 348 204" fill="none" stroke="${GELB}" stroke-width="20" stroke-linecap="round"/>
      <path d="M124 42 H388 C392 170 352 250 280 266 V304 H324 L344 348 H168 L188 304 H232 V266 C160 250 120 170 124 42 Z" fill="${GELB}" ${RAND}/><path d="M150 60 H196 C194 150 206 200 226 236 C178 216 150 156 150 60 Z" fill="#fff" opacity=".45"/>
      <path d="M256 84 L275 126 L320 131 L286 161 L296 206 L256 183 L216 206 L226 161 L192 131 L237 126 Z" fill="${BLAU}" stroke="${DUNKEL}" stroke-width="8" stroke-linejoin="round"/></g>${wort("P1", { y: 342, hoehe: 136, farbe: WEISS, tief: "#9cc0ff" })}` },
  { id: "bestzeit", titel: "Bestzeit!", worte: "lila sektor schnellste runde stoppuhr", bild: (an) => `<path d="M226 30 H286 V66 H226 Z" fill="${GRAU}" ${RAND}/><path d="M374 76 L402 104" stroke="${DUNKEL}" stroke-width="40" stroke-linecap="round"/>
      <circle cx="256" cy="212" r="152" fill="${LILA}" ${RAND}/><circle cx="256" cy="212" r="114" fill="#fff" stroke="${DUNKEL}" stroke-width="9"/>${Array.from({ length: 12 }, (_, i) => `<path d="M256 112 V${i % 3 ? 124 : 134}" stroke="${DUNKEL}" stroke-width="${i % 3 ? 6 : 10}" transform="rotate(${i * 30} 256 212)"/>`).join("")}
      <path d="M256 212 V98 A114 114 0 0 1 355 155 Z" fill="${LILA}" opacity=".35"/><g transform="rotate(60 256 212)">${dreh(an, "0 256 212;420 256 212;420 256 212", 3, 'keyTimes="0;.7;1" calcMode="spline" keySplines=".2 .8 .3 1;0 0 1 1"')}<path d="M256 232 V124" stroke="${ROT}" stroke-width="13" stroke-linecap="round"/></g><circle cx="256" cy="212" r="15" fill="${DUNKEL}"/>
      ${tafel(LILA)}${wort("BESTZEIT!", { farbe: WEISS, tief: "#ecd2ff" })}` },
  { id: "vollgas", titel: "Vollgas!", worte: "gas schnell tacho push", bild: (an) => `<path d="M60 292 A196 196 0 1 1 452 292 L412 330 H100 Z" fill="#172037" ${RAND}/>
      ${[["M96 286 A160 160 0 0 1 176 148", GRUEN], ["M192 139 A160 160 0 0 1 320 139", GELB], ["M336 148 A160 160 0 0 1 416 286", ROT]].map(([d, f]) => `<path d="${d}" fill="none" stroke="${f}" stroke-width="32"/>`).join("")}
      <g transform="rotate(76 256 288)">${dreh(an, "-70 256 288;72 256 288;78 256 288;70 256 288;78 256 288;72 256 288;-70 256 288", 3)}<path d="M244 290 L256 142 L268 290 Z" fill="#fff" stroke="${DUNKEL}" stroke-width="8" stroke-linejoin="round"/></g><circle cx="256" cy="288" r="28" fill="${GELB}" ${RAND}/>${tafel(ROT, 366)}${wort("VOLLGAS!", { y: 384, farbe: WEISS, tief: "#ffd3d6" })}` },
  { id: "zu-heiss", titel: "Zu heiß!", worte: "reifen überhitzt feuer", bild: (an) => `<path d="M112 306 C40 240 86 160 128 132 C122 168 142 184 160 186 C144 108 200 46 262 26 C250 84 292 104 314 128 C326 108 324 88 318 72 C400 118 446 214 398 306 Z" fill="#ff7a18" ${RAND}>${lauf(an, "d", ["M112 306 C40 240 86 160 128 132 C122 168 142 184 160 186 C144 108 200 46 262 26 C250 84 292 104 314 128 C326 108 324 88 318 72 C400 118 446 214 398 306 Z", "M112 306 C48 236 74 176 112 118 C118 164 146 178 164 176 C160 110 190 66 236 34 C244 88 290 96 322 118 C338 100 344 84 342 60 C408 124 436 220 398 306 Z", "M112 306 C40 240 86 160 128 132 C122 168 142 184 160 186 C144 108 200 46 262 26 C250 84 292 104 314 128 C326 108 324 88 318 72 C400 118 446 214 398 306 Z"].join(";"), 0.9)}</path>
      <path d="M152 300 C120 240 160 200 176 190 C184 222 204 222 212 214 C208 160 240 126 268 108 C266 156 306 176 320 196 C336 186 340 176 340 164 C372 210 380 260 352 300 Z" fill="${GELB}"/>${reifen(an, 256, 254, 104, ROT, 1.6)}${tafel(ROT)}${wort("ZU HEISS!", { farbe: GELB })}` },
  { id: "kalte-reifen", titel: "Kalte Reifen", worte: "winter kein grip eis", bild: (an) => {
    const flocke = (x: number, y: number, r: number, dauer: number) => `<g transform="translate(${x} ${y})"><g>${dreh(an, "0;360", dauer)}${[0, 60, 120].map((w) => `<path d="M0 ${-r} V${r} M${-r * 0.3} ${-r * 0.85} L0 ${-r * 0.55} L${r * 0.3} ${-r * 0.85} M${-r * 0.3} ${r * 0.85} L0 ${r * 0.55} L${r * 0.3} ${r * 0.85}" transform="rotate(${w})" stroke="${DUNKEL}" stroke-width="22" fill="none" stroke-linecap="round"/>`).join("")}${[0, 60, 120].map((w) => `<path d="M0 ${-r} V${r} M${-r * 0.3} ${-r * 0.85} L0 ${-r * 0.55} L${r * 0.3} ${-r * 0.85} M${-r * 0.3} ${r * 0.85} L0 ${r * 0.55} L${r * 0.3} ${r * 0.85}" transform="rotate(${w})" stroke="#d8f1ff" stroke-width="9" fill="none" stroke-linecap="round"/>`).join("")}</g></g>`;
    return `${reifen(false, 256, 196, 146, "#58b7ff")}<path d="M132 118 C160 70 210 42 256 42 C302 42 352 70 380 118 C366 132 352 112 340 128 C328 146 312 106 296 124 C282 142 268 104 250 124 C236 142 220 108 204 126 C190 142 178 112 164 128 C152 140 142 128 132 118 Z" fill="#eaf7ff" stroke="${DUNKEL}" stroke-width="9" stroke-linejoin="round"/>${flocke(96, 96, 46, 9)}${flocke(420, 276, 40, 7)}${tafel("#1d9bf0")}${wort("KALTE REIFEN", { farbe: WEISS, tief: "#cdeaff" })}`; } },
  { id: "sprit-leer", titel: "Sprit leer", worte: "tank benzin kanister", bild: (an) => `<g>${dreh(an, "-3 256 200;3 256 200;-3 256 200", 1.4)}<path d="M296 58 H376 V24 H420 V86 L392 112" fill="none" stroke="${DUNKEL}" stroke-width="40" stroke-linejoin="round"/><path d="M296 58 H376 V24 H420 V86 L392 112" fill="none" stroke="${GRAU}" stroke-width="18" stroke-linejoin="round"/>
      <path d="M124 76 H320 L392 148 V348 H124 Z" fill="${ROT}" ${RAND}/><path d="M150 100 H238" stroke="${DUNKEL}" stroke-width="22" stroke-linecap="round"/><path d="M164 164 L352 320 M352 164 L164 320" stroke="${DUNKEL}" stroke-width="17" opacity=".35"/><rect x="186" y="180" width="144" height="124" rx="16" fill="#fff" stroke="${DUNKEL}" stroke-width="9"/>
      <path d="M204 284 A56 56 0 0 1 312 284" fill="none" stroke="${GRAU}" stroke-width="14"/><g transform="rotate(-58 258 284)">${dreh(an, "-30 258 284;-62 258 284;-54 258 284;-62 258 284;-30 258 284", 2.4)}<path d="M258 284 V220" stroke="${ROT}" stroke-width="11" stroke-linecap="round"/></g><circle cx="258" cy="284" r="11" fill="${DUNKEL}"/></g>${tafel(DUNKEL)}${wort("SPRIT LEER")}` },
  { id: "regen", titel: "Regen!", worte: "nass wetter wolke regenreifen", bild: (an) => `<g><g>${rutsch(an, "0 -30;0 40", 0.8)}${tropfen(150, 258)}${tropfen(256, 280, 1.15)}${tropfen(356, 256)}</g><g opacity="${an ? 1 : 0.9}">${rutsch(an, "0 -50;0 40", 1.1)}${tropfen(204, 318, 0.85)}${tropfen(310, 322, 0.85)}</g></g>
      ${wolke(6)} fill="#7f8fb0" ${RAND}/>${wolke(-8)} fill="#e6ecf8" transform="translate(26 14) scale(.9)"/>${tafel(BLAU)}${wort("REGEN!", { farbe: WEISS, tief: "#bcd4ff" })}` },
  { id: "ups", titel: "Ups!", worte: "dreher spin abflug fehler", bild: (an) => `<path d="M256 192 m-138 0 a138 138 0 1 1 210 118" fill="none" stroke="#2a3040" stroke-width="24" stroke-dasharray="70 16" stroke-linecap="round"/><path d="M256 192 m-92 0 a92 92 0 1 1 140 79" fill="none" stroke="#2a3040" stroke-width="24" stroke-dasharray="54 14" stroke-linecap="round"/>
      <g transform="rotate(38 256 192)">${dreh(an, "38 256 192;758 256 192;758 256 192", 3, 'keyTimes="0;.6;1" calcMode="spline" keySplines=".2 .7 .2 1;0 0 1 1"')}
      ${[[196, 92], [316, 92], [190, 280], [322, 280]].map(([x, y]) => `<rect x="${x - 20}" y="${y - 32}" width="40" height="64" rx="12" fill="#1b2233" ${RAND}/>`).join("")}
      <path d="M176 44 H336 V68 H278 L290 150 L306 200 V272 L282 316 H230 L206 272 V200 L222 150 L234 68 H176 Z" fill="${BLAU}" ${RAND}/><rect x="180" y="314" width="152" height="28" rx="8" fill="${GELB}" ${RAND}/><path d="M248 70 H264 V140 H248 Z M248 262 H264 V306 H248 Z" fill="${GELB}"/><ellipse cx="256" cy="204" rx="26" ry="34" fill="#101a33" stroke="${DUNKEL}" stroke-width="8"/><circle cx="256" cy="206" r="15" fill="${GELB}"/></g>${wort("UPS!", { y: 348, hoehe: 126 })}` },
  { id: "setup", titel: "Setup?", worte: "schrauben werkzeug hilfe", bild: (an) => `<g transform="translate(256 190)"><g>${dreh(an, "0;45", 0.9)}${[0, 45, 90, 135].map((w) => `<rect x="-26" y="-152" width="52" height="304" rx="12" transform="rotate(${w})" fill="${GRAU}" ${RAND}/>`).join("")}<circle r="112" fill="${GRAU}"/><circle r="112" fill="none" stroke="#fff" stroke-width="10" opacity=".5"/></g><circle r="54" fill="#101a33" ${RAND}/></g>
      <g>${dreh(an, "-10 256 190;12 256 190;-10 256 190", 1.8)}<path d="M156 338 L306 134 C292 96 318 56 362 54 L336 96 L356 126 L396 122 L414 82 C436 124 406 170 360 166 L214 372 C196 396 140 366 156 338 Z" fill="${BLAU_HELL}" ${RAND}/><path d="M190 340 L318 164" stroke="#fff" stroke-width="12" stroke-linecap="round" opacity=".5"/></g>${tafel(DUNKEL)}${wort("SETUP?")}` },
  { id: "gg", titel: "GG!", worte: "gut gefahren glückwunsch respekt", bild: (an) => helm(`<path d="M164 220 L194 186 L224 220" ${AUGE}/><path d="M288 220 L318 186 L348 220" ${AUGE}/><path d="M214 246 Q256 276 298 246" ${AUGE}/>`, an) + wort("GG!", { y: 336, hoehe: 136 }) },
  { id: "sorry", titel: "Sorry!", worte: "entschuldigung traurig tut mir leid", bild: (an) => helm(`${zwinkern(an, 196)}${zwinkern(an, 316)}<path d="M160 172 L212 156 M352 172 L300 156" ${AUGE}/><path d="M226 266 Q256 244 286 266" ${AUGE}/><g>${rutsch(an, "0 -14;0 46", 1.3)}${tropfen(344, 236, 0.9)}</g>`, an, { wippen: "0 0;0 5;0 0" }) + tafel(BLAU) + wort("SORRY!", { farbe: WEISS, tief: "#bcd4ff" }) },
  { id: "danke", titel: "Danke!", worte: "herz liebe merci thx", bild: (an) => helm(`<g transform="translate(0 0)">${rutsch(an, "0 0;0 -5;0 0", 0.8)}${herz(196, 208, 1.35)}${herz(316, 208, 1.35)}</g><path d="M220 252 Q256 276 292 252" ${AUGE}/>`, an) + tafel(ROT) + wort("DANKE!", { farbe: WEISS, tief: "#ffd3d6" }) },
  { id: "hey", titel: "Hey!", worte: "sauer wütend unfair rammen", bild: (an) => helm(`<path d="M162 184 L226 214 V236 H172 Z M350 184 L286 214 V236 H340 Z" fill="${ROT}"/><path d="M216 264 H296" ${AUGE.replace(GELB, ROT)}/>`, an, { farbe: "#c81e2e", wippen: "-5 0;5 0;-5 0;5 0;-5 0" }) + wort("HEY!", { y: 336, hoehe: 136, farbe: WEISS, tief: "#ffb3b9" }) },
  { id: "gute-nacht", titel: "Gute Nacht", worte: "schlafen müde zzz", bild: (an) => `${helm(`<path d="M164 206 Q194 230 224 206 M288 206 Q318 230 348 206" ${AUGE}/><ellipse cx="256" cy="256" rx="16" ry="11" fill="${GELB}"/>`, an, { farbe: "#2b3a86", wippen: "0 0;0 7;0 0" })}<g>${rutsch(an, "-10 22;10 -12;-10 22", 2.6)}${wort("Z", { y: 24, hoehe: 72, breit: 700 }).replace("translate(", "translate(150 0) translate(")}${wort("Z", { y: 104, hoehe: 46, breit: 700 }).replace("translate(", "translate(196 0) translate(")}</g>${tafel("#2b3a86")}${wort("GUTE NACHT", { farbe: WEISS, tief: "#c4cdff" })}` },
  { id: "haha", titel: "Haha!", worte: "lachen witzig lol", bild: (an) => helm(`<path d="M160 190 L214 212 L160 232 M352 190 L298 212 L352 232" ${AUGE}/><path d="M208 244 H304 Q300 280 256 280 Q212 280 208 244 Z" fill="${GELB}"/><g>${rutsch(an, "0 -6;-8 18", 0.9)}${tropfen(128, 236, 0.75)}</g><g>${rutsch(an, "0 -6;8 18", 0.9)}${tropfen(384, 236, 0.75)}</g>`, an, { wippen: "0 0;0 -14;0 0" }) + tafel(GELB) + wort("HAHA!", { farbe: WEISS, tief: "#e4ebff" }) },
  { id: "bin-dabei", titel: "Bin dabei!", worte: "zusage ja mitfahren", bild: (an) => helm(`${zwinkern(an, 196)}<path d="M288 212 Q318 188 348 212" ${AUGE}/><path d="M216 246 Q262 278 300 240" ${AUGE}/>`, an) + tafel(GRUEN) + wort("BIN DABEI!", { farbe: WEISS, tief: "#d9ffe9" }) },
  { id: "wer-faehrt", titel: "Wer fährt?", worte: "frage suche mitfahrer fahren", bild: (an) => helm(`${zwinkern(an, 196)}${zwinkern(an, 316)}<ellipse cx="256" cy="260" rx="15" ry="13" fill="${GELB}"/>`, an) + `<g>${dreh(an, "-8 434 70;8 434 70;-8 434 70", 1.4)}${wort("?", { y: 14, hoehe: 104, breit: 700 }).replace("translate(", "translate(176 0) translate(")}</g>` + tafel(DUNKEL) + wort("WER FÄHRT?") },
];

export const GSRA_STICKER: GsraSticker[] = ALLE.map(({ id, titel, worte }) => ({ id, titel, worte }));

const datei = (id: string, bewegt: boolean) => new Blob([gsraStickerSvg(id, bewegt)], { type: "image/svg+xml" });
const fertig = new Map<string, string>();
/** Adresse des stehenden Bildes (im Speicher des Browsers) oder null, wenn es den Sticker nicht gibt */
export function gsraStickerBild(id: string): string | null {
  if (!ALLE.some((x) => x.id === id)) return null;
  if (!fertig.has(id)) fertig.set(id, URL.createObjectURL(datei(id, false)));
  return fertig.get(id)!;
}
/** Bewegung von vorn abspielen: Jedes Mal eine neue Adresse, sonst zeigt der Browser gleich den Endstand */
export function bewegtesBild(id: string, bild: HTMLImageElement): void {
  const adresse = URL.createObjectURL(datei(id, true));
  bild.addEventListener("load", () => URL.revokeObjectURL(adresse), { once: true });
  bild.src = adresse;
}

/** Zeichnung mit weißem Rand rundherum, wie ausgeschnitten */
export function gsraStickerSvg(id: string, bewegt: boolean): string {
  const s = ALLE.find((x) => x.id === id);
  if (!s) return "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512"><defs><filter id="rand" x="-8%" y="-8%" width="116%" height="116%" color-interpolation-filters="sRGB">
    <feGaussianBlur in="SourceAlpha" stdDeviation="7"/><feComponentTransfer><feFuncA type="linear" slope="26" intercept="-1.6"/></feComponentTransfer><feComposite in2="SourceAlpha" operator="over" result="form"/><feFlood flood-color="#fff"/><feComposite in2="form" operator="in" result="weiss"/>
    <feMerge><feMergeNode in="weiss"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><g filter="url(#rand)" transform="translate(25.6 25.6) scale(.9)">${s.bild(bewegt)}</g></svg>`;
}
