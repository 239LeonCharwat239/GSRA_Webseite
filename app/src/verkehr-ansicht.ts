// Anzeige der Rennanalyse „Verkehr gegenüber freier Fahrt“ im Bericht (Auswertung: verkehr.ts).
//
// Drei Zahlen (freies Tempo, Tempo im Verkehr, Verlust je Runde), darunter ein Bild Runde für Runde: Säule = Zeit gegen
// das freie Tempo in der Nähe (nach oben langsamer), Farbe = frei / im Verkehr / gemischt / nicht gewertet, Linie = Platz
// nach der Runde (oben = vorne). Wer mit der Maus darüber fährt oder tippt, sieht die Runde im Klartext.
// Alle Texte über textContent, das Bild aus SVG-Elementen (kein HTML aus Daten).

import { kurveText, zahl } from "./analyse.ts";
import { rundenzeitText } from "./rennbericht.ts";
import type { RundenArt, Verkehrsanalyse, VerkehrZeile } from "./verkehr.ts";

const SVG = "http://www.w3.org/2000/svg";
const B = 1000; // Breite der Zeichenfläche (gestreckt auf die Kartenbreite)
const H = 160;
const RAND = 12;
export const ART_TEXT: Record<RundenArt, string> = { frei: "frei", verkehr: "im Verkehr", gemischt: "gemischt", ohne: "nicht gewertet" };

const $ = (id: string) => {
  const e = document.getElementById(id);
  if (!e) throw new Error(`#${id} fehlt`);
  return e;
};
function svg<K extends keyof SVGElementTagNameMap>(tag: K, attr: Record<string, string | number>): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG, tag);
  for (const [k, w] of Object.entries(attr)) e.setAttribute(k, String(w));
  return e;
}
const sek = (s: number, stellen = 2) => `${s > 0 ? "+" : s < 0 ? "−" : "±"}${zahl(Math.abs(s), stellen)} s`;

/** Eine Runde im Klartext (Zeile unter dem Bild) */
export function rundeText(z: VerkehrZeile): string {
  const teile = [`Runde ${z.nr}`, rundenzeitText(z.zeit), ART_TEXT[z.art]];
  if (z.nahAnteil != null && z.art !== "frei") teile[2] += ` (${Math.floor(z.nahAnteil * 100)} % der Runde ein Auto dicht dran)`; // abgerundet: 24 % bleibt „gemischt“
  if (z.gegenFrei != null) teile.push(`${sek(z.gegenFrei)} gegen frei`);
  if (z.platz != null) teile.push(`P${z.platz}`);
  if (z.grund) teile.push(z.grund);
  return teile.join(" · ");
}

export function verkehrZeigen(v: Verkehrsanalyse) {
  const gewertet = v.zeilen.filter((z) => z.art !== "ohne").length;
  const zeigen = gewertet >= 2 || v.positionen.length >= 2;
  $("bVerkehrLeer").hidden = zeigen;
  $("bVerkehr").hidden = !zeigen;
  if (!zeigen) return;

  $("bFreiTempo").textContent = rundenzeitText(v.freiTempo);
  $("bFreiInfo").textContent = v.frei ? `${v.frei} ${v.frei === 1 ? "freie Runde" : "freie Runden"}` : "noch keine freie Runde";
  $("bVerkehrTempo").textContent = rundenzeitText(v.verkehrTempo);
  $("bVerkehrInfo").textContent = v.verkehr ? `${v.verkehr} ${v.verkehr === 1 ? "Runde" : "Runden"} mit Auto dicht dran` : "kein Verkehr";
  const verlust = $("bVerkehrVerlust");
  verlust.textContent = v.verlustJeRunde != null ? sek(v.verlustJeRunde) : "–";
  verlust.className = v.verlustJeRunde == null ? "" : v.verlustJeRunde >= 0.1 ? "warn" : v.verlustJeRunde <= -0.1 ? "gut" : "";
  $("bVerkehrGesamt").textContent = v.verlustGesamt != null ? `zusammen ${sek(v.verlustGesamt, 1)}` : "ab 2 freien Runden und 1 im Verkehr";

  bildZeichnen(v);

  $("bVerkehrKurvenTitel").hidden = !v.kurven.length;
  $("bVerkehrKurven").replaceChildren(
    ...v.kurven.slice(0, 3).map((k) => {
      const li = document.createElement("li");
      const st = document.createElement("strong");
      st.textContent = kurveText(k.kurve);
      li.append(st, ` – im Verkehr Ø ${sek(k.extra)} mehr als in freien Runden`);
      return li;
    }),
  );
}

function bildZeichnen(v: Verkehrsanalyse) {
  const ziel = $("bVerkehrBild");
  const zeile = $("bVerkehrZeile");
  const n = v.zeilen.length;
  const band = B / Math.max(1, n);
  const werte = v.zeilen.map((z) => z.gegenFrei).filter((x): x is number => x != null);
  const oben = Math.min(3, Math.max(0.3, ...werte)); // langsamer (nach oben)
  const unten = Math.min(1.5, Math.max(0.15, ...werte.map((x) => -x))); // schneller (nach unten)
  const y0 = RAND + (oben / (oben + unten)) * (H - 2 * RAND);
  const proS = (H - 2 * RAND) / (oben + unten);

  const bild = svg("svg", { viewBox: `0 0 ${B} ${H}`, preserveAspectRatio: "none", role: "img" });
  bild.setAttribute("aria-label", `${n} Runden: ${v.frei} frei, ${v.verkehr} im Verkehr${v.verlustJeRunde != null ? `, Verlust ${sek(v.verlustJeRunde)} je Runde` : ""}`);
  const marke = svg("rect", { x: 0, y: 0, width: band, height: H, class: "vb-marke", visibility: "hidden" });
  bild.append(marke, svg("line", { x1: 0, x2: B, y1: y0, y2: y0, class: "vb-null", "vector-effect": "non-scaling-stroke" }));
  v.zeilen.forEach((z, i) => {
    const x = i * band + band * 0.19, w = band * 0.62;
    if (z.art === "ohne" || z.gegenFrei == null) {
      bild.append(svg("rect", { x, y: y0 - 3, width: w, height: 6, class: `vb-${z.art === "ohne" ? "ohne" : z.art}` }));
      return;
    }
    const d = Math.max(-unten, Math.min(oben, z.gegenFrei));
    const h = Math.max(2, Math.abs(d) * proS);
    bild.append(svg("rect", { x, y: d >= 0 ? y0 - h : y0, width: w, height: h, rx: Math.min(2, w / 3), class: `vb-${z.art}` }));
  });
  // Platz nach jeder Runde (oben = vorne)
  const mitPlatz = v.zeilen.map((z, i) => ({ i, p: z.platz })).filter((x): x is { i: number; p: number } => x.p != null);
  if (mitPlatz.length >= 2) {
    const pMin = Math.min(...mitPlatz.map((x) => x.p)), pMax = Math.max(...mitPlatz.map((x) => x.p));
    const yP = (p: number) => (pMax === pMin ? H / 2 : RAND + ((p - pMin) / (pMax - pMin)) * (H - 2 * RAND));
    const punkte = mitPlatz.map((x) => `${((x.i + 0.5) * band).toFixed(1)},${yP(x.p).toFixed(1)}`).join(" ");
    bild.append(svg("polyline", { points: punkte, class: "vb-platz", "vector-effect": "non-scaling-stroke" }));
    $("bVerkehrPlatz").textContent = pMin === pMax ? `Platz ${pMin}` : `Platz ${pMin} (oben) bis ${pMax}`;
  } else $("bVerkehrPlatz").textContent = "";
  ziel.replaceChildren(bild);
  $("bVerkehrVon").textContent = n ? `Runde ${v.zeilen[0].nr}` : "";
  $("bVerkehrBis").textContent = n > 1 ? `Runde ${v.zeilen[n - 1].nr}` : "";

  const grundText = "Fahr mit der Maus über die Runden oder tippe darauf – Säule nach oben = langsamer als frei.";
  zeile.textContent = grundText;
  const zeigen = (e: PointerEvent) => {
    const r = bild.getBoundingClientRect();
    if (!r.width || !n) return;
    const i = Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n)));
    marke.setAttribute("x", String(i * band));
    marke.setAttribute("visibility", "visible");
    zeile.textContent = rundeText(v.zeilen[i]);
  };
  bild.addEventListener("pointermove", zeigen);
  bild.addEventListener("pointerdown", zeigen);
  bild.addEventListener("pointerleave", (e) => {
    if (e.pointerType !== "mouse") return; // auf dem Handy bleibt die angetippte Runde stehen
    marke.setAttribute("visibility", "hidden");
    zeile.textContent = grundText;
  });
}
