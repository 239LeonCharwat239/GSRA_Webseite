// GSRA-Werkstatt – anfassen, verschieben, drehen und vergrößern: auf der Vorlage und direkt am 3D-Auto mit denselben Griffen.
// Gerechnet wird immer in der Vorlage. Am Auto sagt die Bühne, welche Stelle der Vorlage unter dem Zeiger liegt und wie sie im Bild
// gerade liegt (aufBild). Rutscht ein Element auf ein anderes Blechstück, dreht es sich so mit, dass es im Bild aufrecht bleibt.
import type { Betrachter, Werkstattgriffe } from "./lack-betrachter";
import type { LackStelle } from "./lack-3d";
import { PLAENE } from "./lack-vorlage";
import { hatLage, hinein, lageGespiegelt, lagen, matrixVon, spiegelMatrix, treffer, winkel, type Entwurf, type Lage, type LageEbene, type Matrix } from "./werkstatt-ebenen";

type Wo = "auto" | "blatt";
/** Mitte im Bild (Punkte der Fläche) und Bildpunkte je Vorlagenpunkt: quer x, y · hoch x, y */
type Abbild = { x: number; y: number; j: [number, number, number, number]; sicht: number; seite: boolean };
type Art = "schieben" | "gross" | "breit" | "hoch" | "dreh" | "zwei";
export type Auftraggeber = {
  stand: () => { entwurf: Entwurf; auswahl: string | null };
  waehlen: (id: string | null) => void;
  lage: (id: string, teil: Partial<Lage>, geste: string) => void;
  /** Geste zu Ende (ein Schritt für Rückgängig) */
  fertig: () => void;
  /** Klick auf eine freie Stelle */
  frei: (wo: Wo, s: LackStelle) => void;
  bearbeiten: (id: string) => void;
};
/** Mitten der Startnummern in der Vorlage */
export const nummernOrte = (auto: Entwurf["auto"]): [number, number][] => PLAENE[auto].nummern.map(([x, y]) => [x, y + PLAENE[auto].regeln[0][6]]);
export type Platz = { x: number; y: number; dreh: number; /** Vorlagenpunkte je Bildpunkt */ je: number; /** So viel kleiner muss es sein, damit es hier ganz aufs Blech passt */ passt?: number; /** Seite des Autos: Dort gehört das meiste auf beide Seiten */ seite: boolean };

const rueck = ([a, b, c, d]: Abbild["j"], x: number, y: number): [number, number] => { const t = a * d - b * c || 1e-9; return [(d * x - c * y) / t, (a * y - b * x) / t]; };
const vor = ([a, b, c, d]: Abbild["j"] | Matrix, x: number, y: number): [number, number] => [a * x + c * y, b * x + d * y];
const grad = (x: number, y: number) => (Math.atan2(y, x) * 180) / Math.PI;
const rund90 = (g: number) => Math.round(winkel(g) / 90) * 90;
/** In welche Richtung der Vorlage geht es im Bild nach rechts? */
const rechts = (a: Abbild) => grad(...rueck(a.j, 1, 0));
const svgEl = <K extends keyof SVGElementTagNameMap>(n: K, klasse: string) => { const e = document.createElementNS("http://www.w3.org/2000/svg", n); e.setAttribute("class", klasse); return e; };
const PROBEN = [-1, -0.67, -0.33, 0, 0.33, 0.67, 1].flatMap((x) => [[x, -1], [x, 0], [x, 1]]);
const EINRASTEN = 4, KLEIN = 16, GROSS = 4096;

export function griffeBauen(z: Auftraggeber) {
  let innen: Betrachter["innen"] | null = null, ziel: LackStelle | null = null;
  const flaeche = (wo: Wo) => (wo === "auto" ? innen!.raum : innen!.blatt);
  const abbild = (wo: Wo, s: LackStelle): Abbild | null => {
    if (!innen) return null;
    if (wo === "auto") return innen.buehne()?.aufBild(s) ?? null;
    const r = innen.lage.getBoundingClientRect(), f = innen.blatt.getBoundingClientRect(), m = r.width / 2048;
    return m ? { x: r.left - f.left + s.x * m, y: r.top - f.top + s.y * m, j: [m, 0, 0, m], sicht: 1, seite: false } : null;
  };
  const stelle = (wo: Wo, e: PointerEvent | MouseEvent): LackStelle | null => (wo === "auto" ? (innen?.buehne()?.stelleBei(e.clientX, e.clientY) ?? null) : (innen?.stelleAuf(e) ?? null));
  const ebene = (id: string | null): LageEbene | null => { const e = z.stand().entwurf.ebenen.find((x) => x.id === id); return hatLage(e) ? e : null; };

  // ---------- Rahmen mit Griffen, einmal je Fläche ----------
  type Rahmen = { svg: SVGSVGElement; umriss: SVGPolygonElement; zweiter: SVGPolygonElement; stiel: SVGLineElement; punkte: Record<string, SVGGElement>; ring: SVGCircleElement; gerade: { a: Abbild; m: Matrix; spiegel: boolean } | null };
  const bauen = (wo: Wo): Rahmen => {
    const svg = svgEl("svg", "ws-rahmen"), umriss = svgEl("polygon", "ws-umriss"), zweiter = svgEl("polygon", "ws-umriss zweiter"), stiel = svgEl("line", "ws-stiel"), ring = svgEl("circle", "ws-ring"), punkte: Rahmen["punkte"] = {};
    svg.setAttribute("aria-hidden", "true");
    ring.setAttribute("r", "10");
    svg.append(ring, zweiter, umriss, stiel);
    for (const [n, art] of [["lo", "gross"], ["ro", "gross"], ["lu", "gross"], ["ru", "gross"], ["r", "breit"], ["u", "hoch"], ["d", "dreh"]] as [string, Art][]) {
      const g = svgEl("g", `ws-griff ${art}`), feld = svgEl("circle", "ws-greifbar"), k = svgEl("circle", "ws-punkt");
      feld.setAttribute("r", "18");
      k.setAttribute("r", art === "dreh" ? "8" : art === "gross" ? "6.5" : "5");
      g.append(feld, k);
      g.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 || g0) return;
        e.stopPropagation();
        e.preventDefault();
        g.setPointerCapture(e.pointerId);
        griffStarten(wo, art, e);
      });
      g.addEventListener("pointermove", (e) => { if (g0) { e.stopPropagation(); ziehen(e); } });
      for (const los of ["pointerup", "pointercancel"] as const) g.addEventListener(los, (e) => { e.stopPropagation(); loslassen(e); });
      punkte[n] = g;
      svg.append(g);
    }
    return { svg, umriss, zweiter, stiel, punkte, ring, gerade: null };
  };
  const rahmen: Record<Wo, Rahmen> = { auto: bauen("auto"), blatt: bauen("blatt") };
  const ecken = (a: Abbild, m: Matrix, b: number, h: number) => ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([x, y]) => { const [u, v] = vor(m, (x * b) / 2, (y * h) / 2), [p, q] = vor(a.j, u, v); return [a.x + p, a.y + q] as const; });
  const setzen = (g: SVGGElement, x: number, y: number) => g.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
  const zeichnen = (wo: Wo) => {
    const r = rahmen[wo], { entwurf, auswahl } = z.stand(), e = ebene(auswahl), l = e && e.an ? lagen(entwurf.auto, e) : [];
    r.gerade = null;
    // Am Auto gehört der Rahmen an die Seite, die man gerade sieht
    const orte = l.map((m, i) => ({ m, spiegel: i === 1, a: abbild(wo, { x: m[4], y: m[5] }) })).filter((o): o is typeof o & { a: Abbild } => Boolean(o.a && o.a.sicht > 0.06));
    if (wo === "auto") orte.sort((a, b) => b.a.sicht - a.a.sicht);
    const o = orte[0];
    r.svg.classList.toggle("an", Boolean(o));
    r.svg.classList.toggle("fest", Boolean(e?.fest));
    if (e && o) {
      // Winzige Elemente bekommen einen größeren Rahmen, sonst liegen die Griffe übereinander
      const lang = (x: number, y: number) => { const [u, v] = vor(o.m, x, y); return Math.hypot(...vor(o.a.j, u, v)); }, b = Math.max(e.b, 40 / Math.max(1e-3, lang(1, 0))), h = Math.max(e.h, 28 / Math.max(1e-3, lang(0, 1))), p = ecken(o.a, o.m, b, h);
      r.umriss.setAttribute("points", p.map((q) => q.map((w) => w.toFixed(1)).join(",")).join(" "));
      ["lo", "ro", "ru", "lu"].forEach((n, i) => setzen(r.punkte[n], ...p[i]));
      const mitte = (i: number, k: number): [number, number] => [(p[i][0] + p[k][0]) / 2, (p[i][1] + p[k][1]) / 2], oben = mitte(0, 1), unten = mitte(2, 3), hoch = Math.hypot(oben[0] - o.a.x, oben[1] - o.a.y) || 1;
      setzen(r.punkte.r, ...mitte(1, 2));
      setzen(r.punkte.u, ...unten);
      // Drehgriff über dem Rahmen; ist dort kein Platz, darunter
      const drueber = (von: [number, number]): [number, number] => [von[0] + ((von[0] - o.a.x) / hoch) * 28, von[1] + ((von[1] - o.a.y) / hoch) * 28], f = flaeche(wo), passt = ([x, y]: [number, number]) => x > 10 && y > 10 && x < f.clientWidth - 10 && y < f.clientHeight - 10, start = passt(drueber(oben)) ? oben : unten, d = drueber(start);
      setzen(r.punkte.d, ...d);
      for (const [k, w] of [["x1", start[0]], ["y1", start[1]], ["x2", d[0]], ["y2", d[1]]] as const) r.stiel.setAttribute(k, w.toFixed(1));
      for (const n of ["r", "u"]) r.punkte[n].style.display = e.art === "form" ? "" : "none";
      r.gerade = o;
      const anderer = wo === "blatt" ? orte[1] : null;
      r.zweiter.style.display = anderer ? "" : "none";
      if (anderer) r.zweiter.setAttribute("points", ecken(anderer.a, anderer.m, e.b, e.h).map((q) => q.map((w) => w.toFixed(1)).join(",")).join(" "));
    }
    const zeig = wo === "blatt" ? (schwebt ?? ziel) : null, a = zeig && abbild("blatt", zeig);
    r.ring.style.display = a ? "" : "none";
    if (a) { r.ring.setAttribute("cx", String(a.x)); r.ring.setAttribute("cy", String(a.y)); }
  };
  let schwebt: LackStelle | null = null;
  const neu = () => { if (!innen) return; zeichnen("auto"); zeichnen("blatt"); };

  // ---------- Gesten ----------
  type Geste = { art: Art; wo: Wo; id: string; start: LageEbene; a: Abbild | null; m: Matrix; finger: Map<number, { x: number; y: number }>; x0: number; y0: number; bewegt: boolean; /** Mitte vom Zeiger aus, im Maß der Ebene */ lokal: [number, number]; phi: number; weit: number; dreh0: number };
  let g0: Geste | null = null, ruf = 0;
  const aufFlaeche = (wo: Wo, p: { x: number; y: number }): [number, number] => { const r = flaeche(wo).getBoundingClientRect(); return [p.x - r.left, p.y - r.top]; };
  /** Wer das Spiegelbild anfasst, arbeitet damit weiter: Es wird zur Hauptseite, zu sehen ist dasselbe */
  const tauschen = (e: LageEbene) => { z.lage(e.id, lageGespiegelt(z.stand().entwurf.auto, e), "tausch"); return ebene(e.id)!; };
  const start = (art: Art, wo: Wo, e: LageEbene, p: PointerEvent, teil: Partial<Geste>) => {
    g0 = { art, wo, id: e.id, start: e, a: null, m: lagen(z.stand().entwurf.auto, e)[0], finger: new Map([[p.pointerId, { x: p.clientX, y: p.clientY }]]), x0: p.clientX, y0: p.clientY, bewegt: false, lokal: [0, 0], phi: 0, weit: 1, dreh0: 0, ...teil };
    innen?.raum.closest(".ws")?.classList.add("zieht");
  };
  function griffStarten(wo: Wo, art: Art, p: PointerEvent): void {
    const g = rahmen[wo].gerade;
    let e = ebene(z.stand().auswahl);
    if (!g || !e || e.fest) return;
    if (g.spiegel) e = tauschen(e);
    const m = lagen(z.stand().entwurf.auto, e)[0], a = abbild(wo, { x: e.x, y: e.y }) ?? g.a, [x, y] = aufFlaeche(wo, { x: p.clientX, y: p.clientY }), [u, v] = rueck(a.j, x - a.x, y - a.y);
    start(art, wo, e, p, { a, m, weit: Math.max(4, Math.hypot(u, v)), dreh0: grad(u, v) });
  }
  const zweiFinger = (g: Geste) => { const [a, b] = [...g.finger.values()]; return { weit: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), dreh: grad(b.x - a.x, b.y - a.y) }; };
  const rasten = (d: number) => { const w = winkel(d), r = Math.round(w / 45) * 45; return Math.abs(w - r) < EINRASTEN ? winkel(r) : Math.round(w * 10) / 10; };
  const groesse = (s: LageEbene, f: number) => { const k = Math.min(GROSS / Math.max(s.b, s.h), Math.max(KLEIN / Math.min(s.b, s.h), f)); return { b: s.b * k, h: s.h * k }; };
  const arbeiten = () => {
    ruf = 0;
    const g = g0;
    if (!g || !innen) return;
    const s = g.start, p = [...g.finger.values()][0];
    if (g.art === "zwei") {
      if (g.finger.size < 2) return;
      const f = zweiFinger(g);
      z.lage(g.id, { ...groesse(s, f.weit / g.weit), dreh: rasten(s.dreh + f.dreh - g.dreh0) }, "zug");
    } else if (g.art === "schieben") {
      const q = stelle(g.wo, { clientX: p.x, clientY: p.y } as PointerEvent);
      if (!q) return; // neben dem Auto: bleibt, wo es zuletzt war
      const a = g.wo === "auto" ? abbild("auto", q) : null, dreh = winkel(s.dreh + (a && a.sicht > 0.15 ? rund90(rechts(a) - g.phi) : g.wo === "auto" ? winkel((ebene(g.id)?.dreh ?? s.dreh) - s.dreh) : 0)), w = (dreh * Math.PI) / 180;
      let x = q.x + Math.cos(w) * g.lokal[0] - Math.sin(w) * g.lokal[1], y = q.y + Math.sin(w) * g.lokal[0] + Math.cos(w) * g.lokal[1];
      // Mitte des Autos: in der Nähe rastet das Element ein
      const auto = z.stand().entwurf.auto, m = spiegelMatrix(auto, { x, y, dreh }, true), weit = Math.hypot(m[4] - x, m[5] - y);
      if (weit < 26) { x = (x + m[4]) / 2; y = (y + m[5]) / 2; }
      z.lage(g.id, { x: Math.min(2560, Math.max(-512, x)), y: Math.min(2560, Math.max(-512, y)), dreh }, "zug");
    } else if (g.a) {
      const [x, y] = aufFlaeche(g.wo, p), [u, v] = rueck(g.a.j, x - g.a.x, y - g.a.y);
      if (g.art === "gross") z.lage(g.id, groesse(s, Math.hypot(u, v) / g.weit), "zug");
      else if (g.art === "dreh") z.lage(g.id, { dreh: rasten(s.dreh + grad(u, v) - g.dreh0) }, "zug");
      else {
        const [a, b, c, d] = g.m, laengs = Math.abs(u * a + v * b), hoch = Math.abs(u * c + v * d);
        z.lage(g.id, g.art === "breit" ? { b: Math.min(GROSS, Math.max(KLEIN, laengs * 2)) } : { h: Math.min(GROSS, Math.max(KLEIN, hoch * 2)) }, "zug");
      }
    }
  };
  const ziehen = (e: PointerEvent) => {
    const g = g0, f = g?.finger.get(e.pointerId);
    if (!g || !f) return;
    f.x = e.clientX;
    f.y = e.clientY;
    if (!g.bewegt && Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < (e.pointerType === "mouse" ? 3 : 7) && g.art !== "zwei") return;
    g.bewegt = true;
    if (!ruf) ruf = requestAnimationFrame(arbeiten);
  };
  const loslassen = (e: PointerEvent) => {
    const g = g0;
    if (!g || !g.finger.has(e.pointerId)) return;
    if (ruf) { cancelAnimationFrame(ruf); arbeiten(); } // letzter Stand zählt
    g.finger.delete(e.pointerId);
    if (g.finger.size && g.art !== "zwei") return;
    g0 = null; // nach dem Zwei-Finger-Griff bewegt der übrige Finger nichts mehr
    innen?.raum.closest(".ws")?.classList.remove("zieht");
    z.fertig();
    neu();
  };
  /** Was liegt hier? Die gewählte Ebene geht vor, auch wenn etwas darüber liegt */
  const hier = (s: LackStelle, touch: boolean) => {
    const { entwurf, auswahl } = z.stand(), rand = touch ? 26 : 8, gewaehlt = ebene(auswahl);
    return (gewaehlt && treffer(entwurf.auto, [gewaehlt], s.x, s.y, rand)) ?? treffer(entwurf.auto, entwurf.ebenen, s.x, s.y, rand);
  };

  const griffe: Omit<Werkstattgriffe, "flaeche" | "bereit"> = {
    griff(wo, e) {
      if (g0) { // zweiter Finger: vergrößern und drehen
        if (g0.art === "schieben" && g0.finger.size === 1) {
          g0.finger.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const jetzt = ebene(g0.id), f = zweiFinger(g0);
          if (jetzt) Object.assign(g0, { art: "zwei", start: jetzt, weit: f.weit, dreh0: f.dreh, bewegt: true });
        }
        return true;
      }
      const s = stelle(wo, e), touch = e.pointerType !== "mouse", t = s && hier(s, touch);
      if (!s || !t || t.e.fest) return false;
      // Mit dem Finger zieht man nur, was schon gewählt ist – sonst ließe sich das Auto neben Elementen nicht mehr drehen
      if (touch && t.e.id !== z.stand().auswahl) return false;
      if (t.e.id !== z.stand().auswahl) z.waehlen(t.e.id);
      const o = t.spiegel ? tauschen(t.e) : t.e, w = (-o.dreh * Math.PI) / 180, dx = o.x - s.x, dy = o.y - s.y, a = wo === "auto" ? abbild("auto", s) : null;
      start("schieben", wo, o, e, { lokal: [Math.cos(w) * dx - Math.sin(w) * dy, Math.sin(w) * dx + Math.cos(w) * dy], phi: a ? rechts(a) : 0 });
      return true;
    },
    zug: ziehen,
    los: loslassen,
    klick(wo, s, e) {
      const t = hier(s, e.pointerType !== "mouse");
      if (t) { z.waehlen(t.e.id); return; }
      z.frei(wo, s);
    },
    doppel(wo, e) {
      const s = stelle(wo, e), t = s && hier(s, false);
      if (t) z.bearbeiten(t.e.id);
      return Boolean(t);
    },
    schweben(wo, s) {
      if (g0 || !innen) return;
      const t = s && hier(s, false);
      flaeche(wo).classList.toggle("ws-fasst", Boolean(t));
      // Dieselbe Stelle auf der anderen Fläche zeigen
      if (wo === "blatt") innen.buehne()?.markieren(t ? null : (s ?? ziel)); else { schwebt = t ? null : s; zeichnen("blatt"); }
    },
    bild: neu,
  };
  return {
    griffe, neu,
    zieht: () => Boolean(g0),
    verbinden(i: Betrachter["innen"]) { innen = i; i.raum.append(rahmen.auto.svg); i.blatt.append(rahmen.blatt.svg); },
    /** Markierte Stelle: Dorthin kommt das nächste Element */
    zielen(s: LackStelle | null) { ziel = s; schwebt = null; innen?.buehne()?.markieren(s); neu(); },
    ziel: () => ziel,
    /** Platz für ein neues Element: die markierte Stelle, sonst ein freies Stück Blech in der Mitte des Bildes, auf das es ganz passt –
     *  nicht über Radkasten, Fugen, Startnummer oder ein anderes Element. Aufrecht im Bild. null = kein 3D oder nichts frei
     *  masse: Breite und Höhe in der Vorlage, wenn dort so viele Punkte auf einen Bildpunkt kommen */
    platz(masse: (je: number) => [b: number, h: number]): Platz | null {
      const b = innen?.buehne();
      if (!innen || !b || !innen.raum.clientWidth) return null;
      const als = (s: LackStelle | null): Platz | null => {
        const a = s && abbild("auto", s);
        if (!s || !a || a.sicht < 0.12) return null;
        const phi = rechts(a), gerade = rund90(phi), je = 1 / Math.max(0.02, Math.hypot(a.j[0], a.j[1]));
        return { ...s, dreh: Math.abs(winkel(phi - gerade)) < 32 ? winkel(gerade) : Math.round(winkel(phi)), je, seite: a.seite };
      };
      if (ziel) return als(ziel);
      const r = innen.raum.getBoundingClientRect(), { entwurf } = z.stand(), nummern = nummernOrte(entwurf.auto);
      const orte: { p: Platz; wert: number }[] = [];
      for (let y = 0.3; y < 0.76; y += 0.02) for (let x = 0.16; x < 0.86; x += 0.025) {
        const s = b.stelleBei(r.left + r.width * x, r.top + r.height * y), p = als(s), sicht = p ? (abbild("auto", p)?.sicht ?? 0) : 0;
        // Blech, das im Bild schräg liegt (die Haube von der Seite gesehen), kommt zuletzt: Dort stünde es am Auto quer
        if (p) orte.push({ p, wert: Math.hypot(x - 0.52, (y - 0.52) * 1.4) + (1 - sicht) * 0.35 + (p.dreh % 90 ? 5 : 0) });
      }
      orte.sort((a, c) => a.wert - c.wert);
      for (const f of [1, 0.85, 0.7, 0.55]) for (const { p } of orte) {
        if (p.dreh % 90) break;
        const a = abbild("auto", p), [breit, hoch] = masse(p.je), m = a && matrixVon(p);
        if (!a || !m) continue;
        // Punkte am Rand und im Inneren des Elements: Liegt unter jedem im Bild auch wirklich das Blech, das die Vorlage dort erwartet?
        const passt = PROBEN.every(([u, w]) => {
          const [dx, dy] = vor(m, (u * breit * f * 1.06) / 2, (w * hoch * f * 1.25) / 2), [q, k] = vor(a.j, dx, dy), s = b.stelleBei(r.left + a.x + q, r.top + a.y + k);
          return s && !b.verdeckt(s) && Math.hypot(s.x - p.x - dx, s.y - p.y - dy) < 14 + breit * f * 0.12 && !treffer(entwurf.auto, entwurf.ebenen, s.x, s.y, 10);
        });
        if (passt && !nummern.some(([x, y]) => { const [u, w] = hinein(m, x, y); return Math.abs(u) < (breit * f) / 2 + 80 && Math.abs(w) < (hoch * f) / 2 + 80; })) return { ...p, passt: f };
      }
      return null;
    },
    /** Bewegung mit den Pfeiltasten: Richtung im Bild → Richtung in der Vorlage */
    schritt(id: string, dx: number, dy: number, weit: number) {
      const e = ebene(id);
      if (!e || e.fest) return;
      const a = innen?.raum.clientWidth ? abbild("auto", { x: e.x, y: e.y }) : null, w = a && a.sicht > 0.06 ? (rund90(rechts(a)) * Math.PI) / 180 : 0;
      z.lage(id, { x: e.x + (Math.cos(w) * dx - Math.sin(w) * dy) * weit, y: e.y + (Math.sin(w) * dx + Math.cos(w) * dy) * weit }, "pfeile");
    },
  };
}
