// Haftung der Reifen zeigen (haftung.ts rechnet, haftung-lesen.ts sagt es in Worten). Neu am 29.12. („sehr modern, für Anfänger direkt
// klar“): Oben steht in einem Satz, was herauskommt. Darunter eine gemalte Kurve mit den vier Abschnitten und daneben der Reifenkreis:
// Je größer deine Fläche, desto mehr holst du aus den Reifen. Bei einer Kurve fährt auf Knopfdruck ein Punkt mit.
// Gezeichnet als SVG, Texte per textContent – Hell/Dunkel, Farbwelt und „Farben sehen“ gelten von selbst.
import { kurveKurz, kurveText, zahl, type Kurve } from "./analyse.ts";
import { aufklapper, aussage, bild, form, legende, marke, neu, r1, rundAnzeige, tippKarte, tippReihe } from "./auswertung-bausteine.ts";
import { grenzeText, haftungsBild, HF, HN, imDiagramm, kurvenHaftung, nutzung, PHASEN, WANN, type Grenze, type Kraefte, type Phase, type PhasenWert } from "./haftung.ts";
import { bildStelle, huelle, kurvenTipps, linkskurve, PHASE_ERKLAERT, phasenUrteil, RICHTUNGEN, titelKurve, titelRunde, urteil, BILD, type Urteil } from "./haftung-lesen.ts";
import { tempoText } from "./einheiten.ts";

export type HaftungsDaten = { ref: Kraefte; du: Kraefte; gRef: Grenze; gDu: Grenze };
const ALLE = Object.keys(PHASEN) as Phase[];
const prozent = (x: number) => `${Math.round(x * 100)} %`;

// ---------------------------------------------------------------- Reifenkreis
/** Bildgröße, Halbmesser des Grenzkreises und Mitte */
const B = 320, H = 300, R = 112, X = B / 2, M = H / 2;
/** weiter außen als 115 % wird am Rand gezeichnet (kurze Spitzen, Randstein) */
const platz = ([x, y]: [number, number]): [number, number] | null => {
  if (!Number.isFinite(x + y)) return null;
  const f = Math.min(1, 1.15 / Math.max(1e-6, Math.hypot(x, y)));
  return [X + x * f * R, M - y * f * R];
};
/** Weg durch einen Abschnitt, fürs Auge leicht geglättet (Lücken bleiben Lücken) */
function weg(k: Kraefte, g: Grenze, von: number, bis: number): string {
  let d = "", auf = false;
  for (let i = von; i <= bis; i += 2) {
    let x = 0, y = 0, n = 0;
    for (let j = Math.max(von, i - 5); j <= Math.min(bis, i + 5); j++) { const [a, b] = imDiagramm(k, j, g); if (Number.isFinite(a + b)) { x += a; y += b; n++; } }
    const p = n ? platz([x / n, y / n]) : null;
    if (!p) { auf = false; continue; }
    d += `${auf ? "L" : "M"}${r1(p[0])} ${r1(p[1])}`;
    auf = true;
  }
  return d;
}
/** Fläche: So weit forderst du die Reifen in jede Richtung */
function flaeche(k: Kraefte, g: Grenze): string {
  const p = huelle(k, g).map((r, i) => { const w = (i / RICHTUNGEN) * 2 * Math.PI; return [X + Math.cos(w) * r * R, M - Math.sin(w) * r * R]; }), n = p.length;
  const mitte = (i: number) => { const a = p[i % n], b = p[(i + 1) % n]; return `${r1((a[0] + b[0]) / 2)} ${r1((a[1] + b[1]) / 2)}`; };
  return `M${mitte(n - 1)}${p.map((q, i) => `Q${r1(q[0])} ${r1(q[1])} ${mitte(i)}`).join("")}Z`;
}
let nummer = 0;
type Kreis = { el: SVGSVGElement; zeigen: (i: number | null) => void };
/** kurve = nur dieser Abschnitt als Weg, sonst die ganze Runde als Fläche */
function reifenkreis(d: HaftungsDaten, kurve: Kurve | null): Kreis {
  const s = bild(B, H, "hf-kreis", "Reifenkreis: oben Gas, unten Bremse, links und rechts Kurven. Der äußere Ring ist die Grenze der Reifen."), id = `hf${++nummer}`;
  const verlauf = form("radialGradient", { id }), defs = form("defs", {});
  for (const [offset, klasse] of [[0, "innen"], [0.72, "innen"], [1, "aussen"]] as const) verlauf.append(form("stop", { offset, class: klasse }));
  defs.append(verlauf);
  s.append(defs, form("circle", { cx: X, cy: M, r: R, fill: `url(#${id})` }), form("circle", { cx: X, cy: M, r: R / 2, class: "hf-ring" }), form("path", { d: `M${X - R} ${M}H${X + R}M${X} ${M - R}V${M + R}`, class: "hf-achse" }));
  const zwei = [[d.ref, d.gRef, "ref"], [d.du, d.gDu, "du"]] as const;
  if (!kurve) for (const [k, g, wer] of zwei) s.append(form("path", { d: flaeche(k, g), class: `hf-flaeche ${wer}` }));
  s.append(form("circle", { cx: X, cy: M, r: R, class: "hf-grenze" }));
  if (kurve) {
    const von = Math.round(kurve.start * HF), bis = Math.min(HN, Math.round(kurve.ende * HF));
    for (const [k, g, wer] of zwei) s.append(form("path", { d: weg(k, g, von, bis), class: `hf-weg ${wer}` }));
  }
  for (const [x, y, t, anker] of [[X, M - R - 12, "Gas", "middle"], [X, M + R + 22, "Bremse", "middle"], [X - R - 8, M + 4, "links", "end"], [X + R + 8, M + 4, "rechts", "start"]] as const) s.append(form("text", { x, y, class: "hf-name", "text-anchor": anker }, t));
  s.append(form("text", { x: X + 4, y: M - R / 2 - 4, class: "hf-zahl" }, "50 %"), form("text", { x: X + R * 0.71 + 5, y: M - R * 0.71 - 5, class: "hf-zahl" }, "Grenze"));
  const punkte = zwei.map(([k, g, wer]) => { const strahl = form("path", { class: `hf-strahl ${wer}` }), e = form("circle", { r: 7, class: `hf-punkt ${wer}` }), gr = form("g", { visibility: "hidden" }); gr.append(strahl, e); s.append(gr); return { k, g, e, strahl, gr }; });
  return { el: s, zeigen: (i) => {
    for (const p of punkte) {
      const q = i == null ? null : platz(imDiagramm(p.k, i, p.g));
      p.gr.setAttribute("visibility", q ? "visible" : "hidden");
      if (!q) continue;
      p.e.setAttribute("cx", String(r1(q[0]))); p.e.setAttribute("cy", String(r1(q[1])));
      p.strahl.setAttribute("d", `M${X} ${M}L${r1(q[0])} ${r1(q[1])}`);
    }
  } };
}

// ---------------------------------------------------------------- gemalte Kurve
/** Weg durch die Kurve: außen anfahren, innen am Scheitel, außen hinaus (560 × 380, Rechtskurve) */
const LINIE = "M183 392V240C183 192 219 160 250 129C284 95 340 62 412 62H575";
type KurvenBild = { el: HTMLElement; zeigen: (anteil: number | null) => void };
type Station = { phase: Phase; ref: number; du: number; urteil: Urteil; titel: string };
function kurvenBild(stationen: readonly Station[], links: boolean): KurvenBild {
  const el = neu("div", `hf-strecke${links ? " links" : ""}`), s = bild(560, 380, "", "Schema einer Kurve mit den Abschnitten Bremsen, Einlenken, Kurvenmitte und Ausgang"), g = form("g", links ? { transform: "translate(560 0) scale(-1 1)" } : {});
  s.setAttribute("preserveAspectRatio", "xMidYMid slice");
  const strasse = "M200 392V194A115 115 0 0 1 315 79H575", kerb = "M231 171A84 84 0 0 1 296 112";
  g.append(form("path", { d: strasse, class: "hf-rand" }), form("path", { d: strasse, class: "hf-asphalt" }), form("path", { d: kerb, class: "hf-kerb weiss" }), form("path", { d: kerb, class: "hf-kerb" }),
    form("path", { d: LINIE, class: "hf-linie" }));
  const da = new Map(stationen.map((x) => [x.phase, x]));
  for (const phase of ALLE) {
    const x = da.get(phase), [a, b] = BILD[phase];
    if (x) for (const art of ["schein", "band"]) g.append(form("path", { d: LINIE, pathLength: 100, "stroke-dasharray": `0 ${a} ${b - a} 200`, class: `hf-${art} ${x.urteil.art}` }));
  }
  // kurze Striche von der Linie zu den runden Anzeigen
  const STRICH: Record<Phase, string> = { bremsen: "M175 292H104", einlenken: "M190 196L108 72", mitte: "M262 131L292 214", ausgang: "M428 70V126" };
  for (const x of stationen) g.append(form("path", { d: STRICH[x.phase], class: "hf-zeig" }));
  const wagen = form("g", { visibility: "hidden", class: "hf-wagen" });
  wagen.append(form("circle", { r: 12, class: "hof" }), form("circle", { r: 7 }));
  g.append(wagen);
  s.append(g);
  el.append(s);
  for (const x of stationen) {
    const t = neu("div", `hf-station ${x.phase} ${x.urteil.art}`), text = neu("div", "hf-station-text");
    t.title = x.titel;
    text.append(neu("b", "", PHASEN[x.phase]), neu("small", "", `Referenz ${prozent(x.ref)}`), marke(x.urteil.art, x.urteil.text));
    t.append(rundAnzeige(x.ref, x.du), text);
    el.append(t);
  }
  const linie = g.querySelector<SVGPathElement>(".hf-linie")!;
  let laenge = 0;
  return { el, zeigen: (anteil) => {
    wagen.setAttribute("visibility", anteil == null ? "hidden" : "visible");
    if (anteil == null) return;
    laenge ||= linie.getTotalLength();
    const q = linie.getPointAtLength((laenge * anteil) / 100);
    wagen.setAttribute("transform", `translate(${r1(q.x)} ${r1(q.y)})`);
  } };
}

// ---------------------------------------------------------------- Werte in Worten
function kraftText(k: Kraefte, g: Grenze, i: number): string {
  const q = k.quer[i], l = k.laengs[i];
  const kraft = [Math.abs(l) >= 0.1 ? `${zahl(Math.abs(l), 1)} g ${l > 0 ? "Gas" : "Bremse"}` : "", Math.abs(q) >= 0.1 ? `${zahl(Math.abs(q), 1)} g ${q > 0 ? "rechts" : "links"}` : ""].filter(Boolean).join(", ") || "kaum Kraft";
  return `${prozent(Math.min(1, nutzung(k, i, g)))} · ${tempoText(k.v[i] * 3.6)} · ${kraft}`;
}
/** Zwei Zeilen unter dem Kreis: Du und die Referenz an derselben Stelle */
function werteFeld(refName: string, ruhe: string) {
  const el = neu("figcaption", "hf-werte"), satz = neu("p", "", ruhe), zeilen = neu("div", "hf-werte-zeilen"), text: Record<"du" | "ref", HTMLElement> = { du: neu("span"), ref: neu("span") };
  for (const wer of ["du", "ref"] as const) { const z = neu("p"); z.append(neu("i", wer), neu("b", "", wer === "du" ? "Du" : refName), text[wer]); zeilen.append(z); }
  zeilen.hidden = true;
  el.append(satz, zeilen);
  return { el, setzen: (d: HaftungsDaten, i: number | null) => {
    zeilen.hidden = i == null;
    satz.hidden = i != null;
    if (i == null) return;
    text.du.textContent = kraftText(d.du, d.gDu, i);
    text.ref.textContent = kraftText(d.ref, d.gRef, i);
  } };
}

export type HaftungsKarte = {
  daten: HaftungsDaten | null;
  kurven: readonly Kurve[];
  /** gewählte Kurve; null = ganze Runde */
  kurve: Kurve | null;
  refName: string;
  /** selbes Auto bei gleicher Nässe? Sonst gilt für jede Runde ihre eigene Grenze */
  gleich: boolean;
  /** Pole-Abo? sonst steht hier der Kasten dazu */
  gesperrt: HTMLElement | null;
  /** Referenz ist eine GSRA-Referenz (ohne Fahrtrichtung) */
  anonym?: boolean;
  waehlen: (k: Kurve) => void;
  nachschlagen: HTMLElement;
};

/** Die ganze Karte „Haftung der Reifen“ für „Kurve für Kurve“ */
export function haftungKarte(o: HaftungsKarte): HTMLElement {
  const box = neu("section", "aw-karte hf-karte"), kopf = neu("header", "aw-kopf"), titel = neu("h3", "", "Haftung der Reifen");
  titel.append(" ", neu("small", "", o.kurve ? kurveText(o.kurve) : "ganze Runde"));
  kopf.append(titel);
  box.append(kopf);
  if (o.gesperrt) {
    box.append(o.gesperrt);
    return box;
  }
  const d = o.daten;
  if (!d) {
    box.append(neu("p", "t-text", o.anonym ? "GSRA-Referenzen enthalten keine Fahrtrichtung. Die Haftung siehst du im Vergleich mit deinen eigenen Runden und mit denen deines Teams." : "In einer der beiden Runden fehlt die Fahrtrichtung (ältere Runde). Bei neuen Runden ist sie immer dabei."));
    return box;
  }
  kopf.append(legende(o.refName));
  const buehne = neu("div", "hf-buehne"), figur = neu("figure", "hf-figur"), kreis = reifenkreis(d, o.kurve);
  const felder = werteFeld(o.refName, o.kurve ? "Der Weg durch die Kurve. Je näher am Ring, desto mehr fordern die Reifen." : "Je größer deine Fläche, desto mehr holst du aus den Reifen heraus.");
  figur.append(neu("h4", "aw-titel", "Dein Reifenkreis"), kreis.el, felder.el);
  if (o.kurve) {
    const werte = kurvenHaftung(o.kurve, d.ref, d.du, d.gRef, d.gDu), t = titelKurve(werte, o.gleich);
    const strecke = kurvenBild(werte.map((w) => ({ phase: w.phase, ref: w.ref.anteil, du: w.du.anteil, urteil: phasenUrteil(w, o.gleich), titel: `${PHASE_ERKLAERT[w.phase]} Im Schnitt: du ${tempoText(w.du.kmh)}, ${o.refName} ${tempoText(w.ref.kmh)}.` })), linkskurve(o.kurve, d.ref));
    const von = Math.round(o.kurve.start * HF), bis = Math.min(HN, Math.round(o.kurve.ende * HF)), stelle = bildStelle(werte, von, bis);
    const zeigen = (i: number | null) => { kreis.zeigen(i); strecke.zeigen(i == null ? null : stelle(i)); felder.setzen(d, i); };
    figur.append(abspielKnopf(d, von, bis, zeigen));
    zeigerFolgen(kreis.el, d, von, bis, zeigen);
    buehne.append(strecke.el, figur);
    box.append(aussage(t.art, t.titel, t.text), buehne);
    const tipps = kurvenTipps(werte, o.gleich);
    if (tipps.length) box.append(tippReihe("Das kannst du hier tun", tipps.map((x, i) => tippKarte(i + 1, { klein: `${WANN[x.phase]} · ${prozent(x.du)} statt ${prozent(x.ref)}`, titel: x.titel, text: x.text }))));
  } else {
    const b = haftungsBild(o.kurven, d.ref, d.du, d.gRef, d.gDu, o.gleich);
    if (!b) {
      box.append(neu("p", "t-text", "Auf dieser Runde sind keine Kurven erkannt."));
      return box;
    }
    const t = titelRunde(b), strecke = kurvenBild(b.phasen.map((x) => ({ phase: x.phase, ref: x.ref, du: x.du, urteil: urteil(x.ref, x.du), titel: `${PHASE_ERKLAERT[x.phase]} Mittel aus ${x.kurven} ${x.kurven === 1 ? "Kurve" : "Kurven"}.` })), false);
    zeigerFolgen(kreis.el, d, 0, HN, (i) => { kreis.zeigen(i); felder.setzen(d, i); });
    buehne.append(strecke.el, figur);
    box.append(aussage(t.art, t.titel, t.text), buehne);
    if (b.reserve.length) {
      box.append(tippReihe("Hier ist am meisten drin", b.reserve.slice(0, 3).map((r, i) => {
        const w = kurvenHaftung(r.kurve, d.ref, d.du, d.gRef, d.gDu), x = kurvenTipps(w, o.gleich).find((y) => y.phase === r.phase);
        return tippKarte(i + 1, { klein: `${PHASEN[r.phase]} · ${prozent(r.du)} statt ${prozent(r.ref)}`, titel: kurveText(r.kurve), text: x?.text ?? "Hier bleibt Halt übrig.", klick: () => o.waehlen(r.kurve), hinweis: "Diese Kurve genau ansehen" });
      })));
    }
    box.append(kurvenTafel(o, d));
  }
  const runden = d.gDu.runden, werte = grenzeText(d.gDu), lesen = neu("div", "hf-lesen");
  for (const [was, text] of [
    ["100 %", `ist die Grenze: Mehr hat ${o.gleich ? "dieses Auto" : "das jeweilige Auto bei seinen Bedingungen"} hier bei diesem Tempo noch nie gezeigt${o.gleich && runden > 1 ? ` (gemessen in ${runden} Runden)` : ""}. Ganz dorthin kommt auf Dauer niemand.`],
    ["Ein Reifen", "kann bremsen, lenken und beschleunigen, aber nur begrenzt viel davon zugleich. Wer voll bremst, hat zum Lenken nichts mehr übrig."],
    ["1 g", `ist die Kraft, mit der dich die Erde anzieht. ${o.gleich ? "Dieses Auto" : "Dein Auto"} schafft hier ${werte || "je nach Tempo unterschiedlich viel"}.`],
  ] as const) { const z = neu("p"); z.append(neu("b", "", was), ` ${text}`); lesen.append(z); }
  const mehr = neu("p", "t-begriff");
  mehr.append(o.nachschlagen);
  box.append(aufklapper("So liest du das", lesen, mehr));
  return box;
}

/** Alle Kurven auf einen Blick: je Abschnitt deine Nutzung, gefärbt nach dem Abstand zur Referenz */
function kurvenTafel(o: HaftungsKarte, d: HaftungsDaten): HTMLElement {
  const rolle = neu("div", "hf-tafel"), t = neu("table"), kopf = neu("tr"), koerper = neu("tbody"), th = neu("thead");
  const spalten = o.kurven.flatMap((k) => { const w = kurvenHaftung(k, d.ref, d.du, d.gRef, d.gDu); return w.length ? [{ k, w: new Map(w.map((x): [Phase, PhasenWert] => [x.phase, x])) }] : []; });
  kopf.append(neu("th", "", "Kurve"));
  for (const { k } of spalten) { const h = neu("th", "", kurveKurz(k)); h.scope = "col"; kopf.append(h); }
  th.append(kopf);
  for (const phase of ALLE) {
    const z = neu("tr"), name = neu("th", "", PHASEN[phase]);
    name.scope = "row";
    z.append(name);
    for (const { k, w } of spalten) {
      const c = neu("td"), x = w.get(phase);
      if (x) {
        const u = phasenUrteil(x, o.gleich), b = neu("button", u.art, String(Math.round(x.du.anteil * 100)));
        b.type = "button";
        b.title = `${kurveText(k)}, ${PHASEN[phase]}: du ${prozent(x.du.anteil)}, Referenz ${prozent(x.ref.anteil)} (${u.text})`;
        b.addEventListener("click", () => o.waehlen(k));
        c.append(b);
      } else c.append(neu("span", "", "–"));
      z.append(c);
    }
    koerper.append(z);
  }
  t.append(th, koerper);
  rolle.append(t);
  const e = neu("section", "hf-alle"), oben = neu("div", "hf-alle-kopf"), zeichen = neu("div", "hf-alle-legende");
  zeichen.append(marke("gut", "passt"), marke("etwas", "etwas Luft"), marke("mehr", "mehr drin"));
  oben.append(neu("h4", "aw-titel", "Alle Kurven: so viel % Haftung nutzt du"), zeichen);
  e.append(oben, rolle);
  return e;
}

/** „Abspielen“: beide Runden fahren gemeinsam durch die Kurve, etwas langsamer als in echt */
function abspielKnopf(d: HaftungsDaten, von: number, bis: number, zeigen: (i: number | null) => void): HTMLElement {
  const k = neu("button", "knopf leise hf-abspielen", "Kurve abspielen");
  k.type = "button";
  let lauf = 0;
  const ende = () => { cancelAnimationFrame(lauf); lauf = 0; k.textContent = "Kurve abspielen"; zeigen(null); };
  k.addEventListener("click", () => {
    if (lauf) { ende(); return; }
    k.textContent = "Anhalten";
    let i = von, vorrat = 0, zuletzt = performance.now();
    const bildchen = (jetzt: number) => {
      if (!k.isConnected) { lauf = 0; return; }
      // Zeit bis zur nächsten Stelle aus deiner Runde, bei halbem Tempo
      vorrat += Math.min(0.1, (jetzt - zuletzt) / 1000) * 0.5;
      zuletzt = jetzt;
      while (i < bis && vorrat >= d.du.dt[i]) vorrat -= d.du.dt[i++];
      if (i >= bis) { ende(); return; }
      zeigen(i);
      lauf = requestAnimationFrame(bildchen);
    };
    lauf = requestAnimationFrame(bildchen);
  });
  return k;
}

/** Maus oder Finger auf dem Kreis: die nächste Stelle deiner Runde und die Referenz an derselben Stelle der Strecke */
function zeigerFolgen(kreis: SVGSVGElement, d: HaftungsDaten, von: number, bis: number, zeigen: (i: number | null) => void) {
  const schritt = bis - von > 2000 ? 4 : 1;
  kreis.addEventListener("pointermove", (e) => {
    const r = kreis.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * B, y = ((e.clientY - r.top) / r.height) * H;
    let beste: number | null = null, nah = 16 ** 2;
    for (let i = von; i <= bis; i += schritt) {
      const p = platz(imDiagramm(d.du, i, d.gDu));
      if (!p) continue;
      const a = (p[0] - x) ** 2 + (p[1] - y) ** 2;
      if (a < nah) { nah = a; beste = i; }
    }
    zeigen(beste);
  });
  kreis.addEventListener("pointerleave", () => zeigen(null));
}
