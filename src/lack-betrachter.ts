// GSRA – Betrachter für Lackierungen: das Auto in 3D, die Vorlage flach, oder beides nebeneinander.
// Zuerst steht nur ein kleines Standbild da. Das 3D-Auto (Bibliothek, Karosserie, Lackbild) lädt erst, wenn jemand die Bühne
// berührt – so kostet ein Besuch fast nichts. Ohne 3D-Grafik bleibt das Standbild, die Vorlage geht trotzdem.
// Je Seite gibt es nur EINE 3D-Bühne; sie zieht dorthin um, wo sie gerade gebraucht wird (spart Speicher auf dem Handy).
import type { Blick, LackBild, LackBuehne, LackStelle } from "./lack-3d";
import type { AutoId } from "./lack-modelle";
import { el, symbol, toast } from "./gruppen-fenster";
import { KANTE, nummerFarben, nummerInVorlage, PLAENE, type Kasten } from "./lack-vorlage";

export type Ansicht = "3d" | "vorlage" | "beides";
export type Motiv = {
  auto: AutoId; name: string;
  /** Vorlage holen (2048 × 2048, Aufteilung wie iRacing); erst beim ersten Blick aufgerufen */
  vorlage: () => Promise<LackBild>;
  /** Standbild aus demselben Blickwinkel, durchsichtig, Breite zu Höhe 2 : 1 */
  standbild?: string;
  /** Farbe der Außenspiegel, sonst die Farbe daneben */
  spiegel?: string;
  /** Bild für Stellen, die in der Vorlage fehlen (nur GSRA-Designs) */
  flicken?: () => Promise<ImageBitmap>;
};
export type Betrachter = {
  feld: HTMLElement;
  /** Platz für Name und Knöpfe des Aufrufers über der Bühne */
  ueber: HTMLElement;
  zeigen: (m: Motiv | null) => void;
  /** Auf der Vorlage-Leinwand wurde gemalt (Werkstatt, verfolgte Datei) */
  gemalt: (schnell?: boolean, bereiche?: Kasten[]) => void;
  ansicht: (a: Ansicht) => void;
  /** Neutrales Bild für Kacheln: Standard-Blickwinkel, ohne Startnummer. null = kein 3D möglich */
  titelbild: (breite: number, hoehe: number) => Promise<Blob | null>;
  /** Foto der jetzigen Ansicht mit Hintergrund (JPG) */
  foto: (breite: number, hoehe: number) => Promise<Blob | null>;
  /** 3D-Bühne zurückholen, wenn sie zwischendurch woanders gebraucht wurde */
  wecken: () => void;
  /** Für die Werkstatt: die Flächen, die 3D-Bühne (sobald das Auto steht) und die Stelle der Vorlage unter dem Zeiger */
  innen: { raum: HTMLElement; blatt: HTMLElement; lage: HTMLElement; buehne: () => LackBuehne | null; stelleAuf: (e: PointerEvent | MouseEvent) => LackStelle | null };
  weg: () => void;
};
/** Die Werkstatt malt selbst auf der Vorlage und bekommt jeden Griff zuerst – auf dem Auto genauso wie auf der Vorlage */
export type Werkstattgriffe = {
  flaeche: HTMLCanvasElement;
  /** true = der Griff gehört der Werkstatt, bis der Finger wieder weg ist */
  griff: (wo: "auto" | "blatt", e: PointerEvent) => boolean;
  zug: (e: PointerEvent) => void;
  los: (e: PointerEvent) => void;
  klick: (wo: "auto" | "blatt", s: LackStelle, e: PointerEvent) => void;
  doppel: (wo: "auto" | "blatt", e: MouseEvent) => boolean;
  schweben: (wo: "auto" | "blatt", s: LackStelle | null) => void;
  /** Auto oder Vorlage haben sich im Bild bewegt */
  bild: () => void;
  /** Das 3D-Auto steht (oder geht auf diesem Gerät nicht) */
  bereit: (ok: boolean) => void;
};
type Optionen = { /** 3D gleich laden (Großansicht) */ sofort?: boolean; /** Das Mausrad zoomt immer */ ganz?: boolean; /** Startnummer am Anfang zeigen */ nummer?: boolean; ansicht?: Ansicht; werkstatt?: Werkstattgriffe };

const BLICKE: [Blick, string][] = [["schraeg", "Schräg"], ["vorn", "Vorn"], ["seite", "Seite"], ["hinten", "Hinten"], ["oben", "Oben"]];
const ANSICHTEN: [Ansicht, string, string][] = [["3d", "3D", "fa-cube"], ["vorlage", "Vorlage", "fa-vector-square"], ["beides", "Beides", "fa-table-columns"]];
const merken = (k: string, v?: string): string | null => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* gesperrt */ } return null; };

// ---------- die eine Bühne ----------
let buehne: LackBuehne | null = null, laedt: Promise<LackBuehne> | null = null, besitzer: { abgeben: () => void } | null = null, geht = true;
async function buehneHolen(platz: HTMLElement): Promise<LackBuehne> {
  if (buehne) return buehne;
  laedt ??= import("./lack-3d").then((m) => { try { return (buehne = m.lackBuehne(platz)); } catch (e) { geht = false; throw e; } }); // geht = false: keine 3D-Grafik. Scheitert nur das Laden, darf man es noch einmal versuchen
  try { return await laedt; } catch (e) { laedt = null; throw e; }
}

const knopf = (klasse: string, icon: string, text: string, tun: () => void, nurSymbol = false) => {
  const b = el("button", klasse);
  b.type = "button";
  b.append(symbol(icon));
  if (nurSymbol) { b.title = text; b.setAttribute("aria-label", text); } else b.append(el("span", "", text));
  b.addEventListener("click", tun);
  return b;
};

/** Hintergrund für gespeicherte Bilder: Studio mit hellem Fleck hinter dem Auto */
export function fotoGrund(c: CanvasRenderingContext2D): void {
  const { width: b, height: h } = c.canvas, g = c.createRadialGradient(b / 2, h * 0.5, h * 0.05, b / 2, h * 0.5, b * 0.62);
  g.addColorStop(0, "#8b95a8");
  g.addColorStop(0.45, "#4a5265");
  g.addColorStop(1, "#171b25");
  c.fillStyle = g;
  c.fillRect(0, 0, b, h);
}

export function betrachter({ sofort = false, ganz = false, nummer = true, ansicht: anfang = "3d", werkstatt: griffe }: Optionen = {}): Betrachter {
  const feld = el("div", "lk-betrachter"), flaechen = el("div", "lk-flaechen"), raum = el("div", "lk-raum"), blatt = el("div", "lk-blatt"), standbild = el("img", "lk-standbild"), ueber = el("div", "lk-ueber");
  let motiv: Motiv | null = null, bild: LackBild | null = null, stand = 0, ansicht: Ansicht = anfang, hier = false, tot = false, dreht = false;
  standbild.alt = "";
  standbild.decoding = "async";
  const hinweis = el("div", "lk-hinweis-3d");
  hinweis.setAttribute("role", "status");
  const melden = (icon: string, text: string) => { hinweis.replaceChildren(...(text ? [symbol(icon), ` ${text}`] : [])); };
  raum.append(standbild, hinweis);
  if (!sofort) { // Das Standbild verrät nicht, dass man es drehen kann
    const einladung = el("span", "lk-einladung");
    einladung.append(symbol("fa-hand-pointer"), " Zum Drehen ziehen");
    raum.append(einladung);
    raum.addEventListener("pointerdown", () => einladung.remove(), { once: true });
  }

  // ---------- Vorlage (flach) ----------
  const lage = el("div", "lk-lage"), flach = griffe?.flaeche ?? Object.assign(el("canvas"), { width: 1, height: 1 }), marke = el("span", "lk-marke");
  // In der Werkstatt ist die Vorlage selbst zu sehen; die Startnummer liegt dann als eigene Folie darüber
  const folie = griffe ? Object.assign(el("canvas", "lk-folie"), { width: KANTE / 2, height: KANTE / 2 }) : null;
  flach.classList.add("lk-flach");
  marke.hidden = true;
  flach.setAttribute("role", "img");
  lage.append(flach, ...(folie ? [folie] : []), marke);
  blatt.append(lage);
  const zoom = { z: 1, x: 0, y: 0 };
  const lageSetzen = () => {
    const s = lage.offsetWidth, b = blatt.clientWidth, h = blatt.clientHeight, rand = (weg: number, platz: number) => { const w = Math.max(0, (s * zoom.z - platz) / 2); return Math.min(w, Math.max(-w, weg)); };
    zoom.x = rand(zoom.x, b);
    zoom.y = rand(zoom.y, h);
    lage.style.transform = `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.z})`;
    marke.style.setProperty("--klein", String(1 / zoom.z));
    blatt.classList.toggle("nah", zoom.z > 1.01);
    griffe?.bild();
  };
  const blattZoom = (f: number, mx = 0, my = 0) => {
    const z = Math.min(8, Math.max(1, zoom.z * f)), q = z / zoom.z;
    zoom.x = mx - (mx - zoom.x) * q;
    zoom.y = my - (my - zoom.y) * q;
    zoom.z = z;
    lageSetzen();
  };
  const stelleAuf = (e: PointerEvent | MouseEvent): LackStelle | null => { const r = flach.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * KANTE, y = ((e.clientY - r.top) / r.height) * KANTE; return x >= 0 && y >= 0 && x < KANTE && y < KANTE ? { x, y } : null; };
  const blattMarke = (s: LackStelle | null, hin = false) => {
    marke.hidden = !s;
    if (!s) return;
    marke.style.left = `${(s.x / KANTE) * 100}%`;
    marke.style.top = `${(s.y / KANTE) * 100}%`;
    if (hin && zoom.z > 1.01) { zoom.x = (0.5 - s.x / KANTE) * lage.offsetWidth * zoom.z; zoom.y = (0.5 - s.y / KANTE) * lage.offsetHeight * zoom.z; lageSetzen(); }
  };
  const flachMalen = () => {
    if (!bild || !motiv || ansicht === "3d") return;
    if (folie) {
      const f = folie.getContext("2d")!;
      f.setTransform(1, 0, 0, 1, 0, 0);
      f.clearRect(0, 0, folie.width, folie.height);
      if (zahl()) nummerInVorlage(f, motiv.auto, zahl(), null, nummerFarben(motiv.auto, bild));
      return;
    }
    if (flach.width !== KANTE) flach.width = flach.height = KANTE;
    const c = flach.getContext("2d")!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(bild, 0, 0, KANTE, KANTE);
    if (zahl()) nummerInVorlage(c, motiv.auto, zahl(), null, nummerFarben(motiv.auto, bild));
  };
  let ruhe = 0, zieht: { x: number; y: number; weg: number } | null = null;
  const mitAuto = () => ansicht === "beides" && hier && !griffe;
  // Werkstatt: ein Finger greift eine Ebene oder schiebt die vergrößerte Vorlage, zwei Finger zoomen
  if (griffe) {
    const finger = new Map<number, { x: number; y: number }>(), fremd = new Set<number>();
    let weg = 0, weite = 0, ruf = 0;
    const los = (e: PointerEvent) => {
      if (fremd.delete(e.pointerId)) { griffe.los(e); return; }
      if (!finger.delete(e.pointerId)) return;
      weite = 0;
      const s = stelleAuf(e);
      if (s && !finger.size && weg < 6 && e.type === "pointerup" && e.button === 0) griffe.klick("blatt", s, e);
    };
    blatt.addEventListener("pointerdown", (e) => {
      if (e.button > 1) return;
      try { blatt.setPointerCapture(e.pointerId); } catch { /* Zeiger schon weg */ }
      if (!finger.size && e.button === 0 && griffe.griff("blatt", e)) { fremd.add(e.pointerId); return; }
      if (!finger.size) weg = 0;
      weite = 0;
      finger.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    blatt.addEventListener("pointermove", (e) => {
      if (fremd.has(e.pointerId)) { griffe.zug(e); return; }
      const f = finger.get(e.pointerId);
      if (!f) { if (e.pointerType === "mouse" && !ruf) ruf = requestAnimationFrame(() => { ruf = 0; griffe.schweben("blatt", stelleAuf(e)); }); return; }
      const dx = e.clientX - f.x, dy = e.clientY - f.y;
      weg += Math.abs(dx) + Math.abs(dy);
      f.x = e.clientX;
      f.y = e.clientY;
      zoom.x += dx / finger.size;
      zoom.y += dy / finger.size;
      if (finger.size === 2) {
        const [a, b] = [...finger.values()], d = Math.hypot(a.x - b.x, a.y - b.y), r = blatt.getBoundingClientRect();
        if (weite) blattZoom(d / weite, (a.x + b.x) / 2 - r.left - r.width / 2, (a.y + b.y) / 2 - r.top - r.height / 2);
        weite = d;
      }
      lageSetzen();
    });
    blatt.addEventListener("pointerup", los);
    blatt.addEventListener("pointercancel", los);
    blatt.addEventListener("pointerleave", () => griffe.schweben("blatt", null));
    blatt.addEventListener("dblclick", (e) => { if (griffe.doppel("blatt", e)) return; const r = blatt.getBoundingClientRect(); if (zoom.z > 1.01) blattZoom(0.01); else blattZoom(3, e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2); });
  }
  blatt.addEventListener("pointermove", (e) => {
    if (griffe) return;
    if (zieht && zoom.z > 1.01) { zoom.x += e.clientX - zieht.x; zoom.y += e.clientY - zieht.y; zieht.weg += Math.abs(e.clientX - zieht.x) + Math.abs(e.clientY - zieht.y); zieht.x = e.clientX; zieht.y = e.clientY; lageSetzen(); return; }
    if (e.pointerType !== "mouse" || !mitAuto()) return;
    const s = stelleAuf(e);
    marke.hidden = true;
    const da = buehne!.markieren(s);
    // Sitzt die Stelle auf der abgewandten Seite: nach einem Moment dreht sich das Auto von selbst dorthin
    window.clearTimeout(ruhe);
    if (s && da) ruhe = window.setTimeout(() => { if (mitAuto()) buehne!.markieren(s, true); }, 260);
  });
  blatt.addEventListener("pointerdown", (e) => { if (griffe) return; zieht = { x: e.clientX, y: e.clientY, weg: 0 }; if (zoom.z > 1.01) blatt.setPointerCapture(e.pointerId); });
  const blattLos = (e: PointerEvent) => {
    const klick = zieht && zieht.weg < 6 && e.type === "pointerup";
    zieht = null;
    if (!klick) return;
    const s = stelleAuf(e);
    if (ansicht === "beides") { window.clearTimeout(ruhe); void laden3d().then((ok) => { if (ok) { if (s && !buehne!.markieren(s, true)) toast("Diese Stelle kommt am Auto nicht vor.", "info"); blattMarke(s); } }); }
    else { const r = blatt.getBoundingClientRect(); if (zoom.z > 1.01) blattZoom(0.01); else blattZoom(3, e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2); }
  };
  blatt.addEventListener("pointerup", blattLos);
  blatt.addEventListener("pointercancel", blattLos);
  blatt.addEventListener("pointerleave", () => { window.clearTimeout(ruhe); if (mitAuto() && marke.hidden) buehne!.markieren(null); });
  blatt.addEventListener("wheel", (e) => { if (!ganz && !e.ctrlKey && zoom.z <= 1.01) return; e.preventDefault(); const r = blatt.getBoundingClientRect(); blattZoom(Math.exp(-Math.max(-1, Math.min(1, e.deltaY / 100)) * 0.2), e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2); }, { passive: false });

  // ---------- Startnummer ----------
  const nrFeld = el("input", "lk-nr"), nrAn = knopf("lk-werkzeug lk-nr-an", "fa-hashtag", "Startnummer zeigen", () => { nummerAn = !nummerAn; if (nummer) merken("gsra_lack_nummer_an", nummerAn ? "1" : "0"); nummerNeu(); }, true);
  let nummerAn = nummer && merken("gsra_lack_nummer_an") !== "0";
  nrFeld.type = "text";
  nrFeld.inputMode = "numeric";
  nrFeld.maxLength = 3;
  nrFeld.autocomplete = "off";
  nrFeld.value = (merken("gsra_lack_nummer") || "27").replace(/\D/g, "").slice(0, 3);
  nrFeld.setAttribute("aria-label", "Deine Startnummer");
  nrFeld.title = "Deine Startnummer. Im Spiel setzt iRacing sie selbst aufs Auto";
  const zahl = () => (nummerAn ? nrFeld.value : "");
  const nummerNeu = () => { nrAn.setAttribute("aria-pressed", String(nummerAn)); nrFeld.hidden = !nummerAn; if (hier) buehne!.nummer(zahl()); flachMalen(); };
  nrFeld.addEventListener("input", () => { nrFeld.value = nrFeld.value.replace(/\D/g, "").slice(0, 3); merken("gsra_lack_nummer", nrFeld.value); nummerNeu(); });
  // Zahl oder Schalter sagt: Ich will sie am Auto sehen
  nrFeld.addEventListener("focus", () => void laden3d());

  // ---------- Leisten ----------
  const umschalter = el("div", "lk-umschalter"), blicke = el("div", "lk-blicke"), werkzeuge = el("div", "lk-werkzeuge"), unten = el("div", "lk-unten");
  umschalter.setAttribute("role", "group");
  umschalter.setAttribute("aria-label", "Ansicht");
  umschalter.append(...ANSICHTEN.map(([a, text, icon]) => { const b = knopf("", icon, text, () => { ansichtSetzen(a); if (a !== "vorlage") void laden3d(); }); b.dataset.ansicht = a; return b; }));
  blicke.setAttribute("role", "group");
  blicke.setAttribute("aria-label", "Blickwinkel");
  blicke.append(...BLICKE.map(([b, text]) => { const t = el("button", "", text); t.type = "button"; t.addEventListener("click", () => void laden3d().then((ok) => { if (ok) { drehenAus(); buehne!.blick(b); } })); return t; }));
  const drehKnopf = knopf("lk-werkzeug", "fa-rotate", "Von selbst drehen", () => void laden3d().then((ok) => { if (!ok) return; dreht = !dreht; buehne!.drehen(dreht); drehKnopf.setAttribute("aria-pressed", String(dreht)); }), true);
  drehKnopf.setAttribute("aria-pressed", "false");
  const drehenAus = () => { dreht = false; drehKnopf.setAttribute("aria-pressed", "false"); };
  const naeher = (f: number) => { if (ansicht === "vorlage") blattZoom(1 / f); else void laden3d().then((ok) => { if (ok) buehne!.zoom(f); }); };
  const vollbild = knopf("lk-werkzeug", "fa-expand", "Vollbild", () => { if (document.fullscreenElement) void document.exitFullscreen(); else feld.requestFullscreen().catch(() => toast("Vollbild geht hier nicht.", "info")); }, true);
  vollbild.hidden = !document.fullscreenEnabled;
  const vollbildNeu = () => { const an = document.fullscreenElement === feld; vollbild.replaceChildren(symbol(an ? "fa-compress" : "fa-expand")); vollbild.title = an ? "Vollbild beenden" : "Vollbild"; vollbild.setAttribute("aria-label", vollbild.title); window.setTimeout(lageSetzen, 60); };
  document.addEventListener("fullscreenchange", vollbildNeu);
  werkzeuge.append(knopf("lk-werkzeug", "fa-minus", "Weiter weg", () => naeher(1.28), true), knopf("lk-werkzeug", "fa-plus", "Näher ran", () => naeher(0.78), true), drehKnopf, knopf("lk-werkzeug", "fa-camera", "Bild speichern", () => void bildSpeichern(), true), vollbild);
  const nr = el("div", "lk-nummer");
  nr.append(nrAn, nrFeld);
  unten.append(blicke, nr, werkzeuge);
  flaechen.append(raum, blatt);
  feld.append(flaechen, ueber, umschalter, unten);

  const ansichtSetzen = (a: Ansicht) => {
    ansicht = a;
    feld.dataset.ansicht = a;
    umschalter.querySelectorAll<HTMLElement>("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.ansicht === a)));
    if (a !== "beides") { marke.hidden = true; if (hier) buehne!.markieren(null); }
    if (a !== "3d") void vorlageHolen().then(() => { flachMalen(); lageSetzen(); });
  };

  // ---------- Laden ----------
  const vorlageHolen = async (): Promise<LackBild | null> => {
    const m = motiv, n = stand;
    if (!m || bild) return bild;
    try {
      const b = await m.vorlage();
      if (n !== stand || tot) return null;
      return (bild = b);
    } catch { if (n === stand) melden("fa-triangle-exclamation", "Die Lackierung ließ sich nicht laden. Prüfe deine Verbindung."); return null; }
  };
  const abgeben = () => { hier = false; feld.classList.remove("hat-3d"); drehenAus(); };
  const ich = { abgeben };
  let laeuft: Promise<boolean> | null = null;
  /** 3D-Auto mit dem aktuellen Motiv zeigen; false = geht auf diesem Gerät nicht oder Motiv inzwischen gewechselt */
  const laden3d = (): Promise<boolean> => (laeuft ??= (async () => {
    if (!motiv || !geht || tot) return false;
    if (hier && besitzer === ich && fertigFuer === stand) return true;
    const n = stand, m = motiv, warten = window.setTimeout(() => melden("fa-spinner fa-spin", "Auto wird geladen …"), 180);
    try {
      const [b, v, flicken] = await Promise.all([buehneHolen(raum), vorlageHolen(), m.flicken?.().catch(() => null) ?? null]);
      if (tot || n !== stand || !v) { flicken?.close(); return false; }
      if (besitzer !== ich) { besitzer?.abgeben(); besitzer = ich; b.umziehen(raum, wuensche); b.blick("schraeg", true); }
      b.nummer("");
      b.lack(v, { spiegel: m.spiegel, flicken });
      flickenAlt?.close();
      flickenAlt = flicken;
      await b.auto(m.auto);
      if (tot || n !== stand || besitzer !== ich) return false;
      b.nummer(zahl());
      hier = true;
      fertigFuer = n;
      melden("", "");
      griffe?.bereit(true);
      requestAnimationFrame(() => requestAnimationFrame(() => { if (hier) feld.classList.add("hat-3d"); }));
      return true;
    } catch (e) {
      console.warn("3D-Ansicht:", e);
      if (n === stand) melden("fa-image", geht ? "Das 3D-Auto ließ sich nicht laden. Tippe noch einmal darauf." : "Dein Gerät kann kein 3D. Du siehst das Standbild.");
      feld.classList.toggle("ohne-3d", !geht);
      griffe?.bereit(false);
      if (!geht && !m.standbild && ansicht === "3d") { melden("", ""); ansichtSetzen("vorlage"); } // kein leeres Feld: dann eben flach
      return false;
    } finally { window.clearTimeout(warten); }
  })().finally(() => { laeuft = null; if (nochmal) { nochmal = false; void laden3d(); } }));
  let flickenAlt: ImageBitmap | null = null, fertigFuer = -1, nochmal = false;
  const wuensche = {
    ganz,
    frei: Boolean(griffe),
    ...(griffe && { beiGriff: (e: PointerEvent) => griffe.griff("auto", e), beiZug: griffe.zug, beiLos: griffe.los, beiDoppel: (e: MouseEvent) => griffe.doppel("auto", e), beiBild: griffe.bild }),
    beiKlick: (s: LackStelle, e: PointerEvent) => { if (griffe) griffe.klick("auto", s, e); else if (ansicht === "beides") { buehne!.markieren(s); blattMarke(s, true); } },
    beiStelle: (s: LackStelle | null) => { if (griffe) griffe.schweben("auto", s); else if (ansicht === "beides" && !feld.classList.contains("fest")) blattMarke(s); },
    beiAusfall: () => { abgeben(); melden("fa-image", "Die 3D-Grafik ist kurz ausgefallen. Tippe auf das Auto, um sie neu zu starten."); },
  };
  // Erste Berührung lädt das 3D-Auto (Maus: kurz verweilen genügt)
  let verweilen = 0;
  raum.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse" && !hier) verweilen = window.setTimeout(() => void laden3d(), 140); });
  raum.addEventListener("pointerleave", () => window.clearTimeout(verweilen));
  raum.addEventListener("pointerdown", () => { if (!hier) void laden3d(); drehenAus(); });

  const foto = async (b: number, h: number, neutral = false) => ((await laden3d()) ? buehne!.foto(b, h, { grund: fotoGrund, neutral }) : null);
  async function bildSpeichern(): Promise<void> {
    if (!motiv) return;
    const name = `GSRA ${motiv.name} ${PLAENE[motiv.auto].name}`.replace(/[^\wäöüÄÖÜß]+/g, "-").replace(/^-|-$/g, "");
    let datei: Blob | null = null;
    if (ansicht === "vorlage" || !geht) { if (await vorlageHolen()) { flachMalen(); datei = await new Promise((r) => flach.toBlob(r, "image/png")); } } else datei = await foto(2400, 1200);
    if (!datei) return;
    const url = URL.createObjectURL(datei), a = el("a");
    a.href = url;
    a.download = `${name}.${datei.type === "image/png" ? "png" : "jpg"}`;
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  ansichtSetzen(anfang);
  nummerNeu();
  return {
    feld, ueber, titelbild: (b, h) => foto(b, h, true).catch(() => null),
    zeigen(m) {
      stand++;
      if (hier) buehne!.lack(null); // das Auto behält seinen Lack, bis der neue da ist
      if (bild instanceof ImageBitmap) bild.close();
      bild = null;
      motiv = m;
      melden("", "");
      feld.classList.toggle("leer", !m);
      if (!m) return;
      flach.setAttribute("aria-label", `Vorlage: ${m.name}, ${PLAENE[m.auto].name}`);
      standbild.hidden = !m.standbild;
      if (m.standbild) standbild.src = m.standbild;
      standbild.alt = `${m.name} auf dem ${PLAENE[m.auto].name}`;
      if (ansicht !== "3d") void vorlageHolen().then(flachMalen);
      if (hier || sofort) { if (laeuft) nochmal = true; else void laden3d(); }
    },
    gemalt(schnell, bereiche) { if (hier) buehne!.geaendert(schnell, bereiche); if (!griffe || !schnell) flachMalen(); },
    foto: (b, h) => foto(b, h),
    wecken: () => { if (motiv && !hier) void laden3d(); },
    innen: { raum, blatt, lage, buehne: () => (hier ? buehne : null), stelleAuf },
    ansicht: ansichtSetzen,
    weg() {
      tot = true;
      stand++;
      window.clearTimeout(ruhe);
      window.clearTimeout(verweilen);
      document.removeEventListener("fullscreenchange", vollbildNeu);
      if (besitzer === ich) { besitzer = null; buehne?.leinwand.remove(); buehne?.lack(null); }
      flickenAlt?.close();
      hier = false;
      if (bild instanceof ImageBitmap) bild.close();
      bild = null;
      feld.remove();
    },
  };
}

/** Bilddatei der Webseite oder des Speichers als Zeichenquelle holen (über fetch, damit 3D sie benutzen darf) */
export async function vorlageVon(adresse: string): Promise<ImageBitmap> {
  const r = await fetch(adresse);
  if (!r.ok) throw new Error(`Bild fehlt (${r.status})`);
  return createImageBitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
}
