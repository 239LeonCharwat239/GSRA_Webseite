// Sticker-Werkstatt: aus einem Foto oder nur aus Text einen eigenen Sticker machen. Das Foto bleibt auf dem Gerät,
// hochgeladen wird nur der fertige Sticker (512 × 512, höchstens 400 KB, ohne Aufnahmeort und andere Angaben des Fotos).

import { el, fenster, knopf, symbol, textFeld, toast } from "./gruppen-fenster";
import { alsBild, flaeche, freigestellt, mitUmriss, schreiben, sichtbar, stift, TEXTFARBEN, type Bereich, type Flaeche } from "./sticker-bild";

export type Fertig = (datei: Blob, breite: number, hoehe: number, gleichSenden: boolean) => Promise<boolean>;

const SEITE = 512, GRENZE = 400 * 1024;
type Schnitt = "frei" | "umfahren" | "kreis" | "eckig" | "ganz";
const SCHNITTE: [Schnitt, string, string][] = [
  ["frei", "Hintergrund weg", "fa-wand-magic-sparkles"], ["umfahren", "Umfahren", "fa-pencil"], ["kreis", "Kreis", "fa-circle"], ["eckig", "Eckig", "fa-square"], ["ganz", "Ganzes Bild", "fa-image"],
];
const RAENDER: [string | null, string][] = [["#ffffff", "Weiß"], ["#0a0e1a", "Schwarz"], ["#0055ff", "Blau"], ["#ffcc00", "Gelb"], [null, "Ohne Rand"]];
const EMOJIS = ["🔥", "🏁", "🏆", "😂", "😡", "❤️", "👑", "💨"];

interface Teil { art: "foto" | "text" | "emoji"; x: number; y: number; gross: number; emoji?: string; b: number; h: number }

/** Wahl aus wenigen Möglichkeiten, eine ist an */
export function chips<T extends string>(name: string, werte: [T, string, string?][], an: T, tun: (wert: T) => void): { reihe: HTMLElement; setzen: (wert: T) => void } {
  const reihe = el("div", "sw-chips");
  reihe.setAttribute("role", "radiogroup");
  reihe.setAttribute("aria-label", name);
  const setzen = (wert: T) => reihe.querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.wert === wert)));
  for (const [wert, text, icon] of werte) {
    const b = el("button");
    b.type = "button";
    b.dataset.wert = wert;
    b.setAttribute("role", "radio");
    if (icon) b.append(symbol(icon));
    b.append(el("span", "", text));
    b.addEventListener("click", () => { setzen(wert); tun(wert); });
    reihe.append(b);
  }
  setzen(an);
  return { reihe, setzen };
}
/** Farbpunkte mit Namen für Vorleser und beim Darüberfahren */
export function farbwahl(name: string, werte: { id: string; name: string; farbe: string | null }[], an: string, tun: (id: string) => void): HTMLElement {
  const reihe = el("div", "gr-farben sw-farben");
  reihe.setAttribute("role", "radiogroup");
  reihe.setAttribute("aria-label", name);
  for (const f of werte) {
    const b = el("button");
    b.type = "button";
    b.title = f.name;
    b.setAttribute("aria-label", f.name);
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(f.id === an));
    if (f.farbe) b.style.background = f.farbe; else { b.classList.add("sw-ohne"); b.append(symbol("fa-ban")); }
    b.addEventListener("click", () => { reihe.querySelectorAll("button").forEach((x) => x.setAttribute("aria-checked", String(x === b))); tun(f.id); });
    reihe.append(b);
  }
  return reihe;
}
export function regler(titel: string, von: number, bis: number, schritt: number, wert: number, tun: (n: number) => void): { zeile: HTMLElement; feld: HTMLInputElement; text: HTMLElement } {
  const zeile = el("label", "sw-regler"), text = el("span", "", titel), feld = el("input");
  Object.assign(feld, { type: "range", min: String(von), max: String(bis), step: String(schritt), value: String(wert) });
  feld.addEventListener("input", () => tun(Number(feld.value)));
  zeile.append(text, feld);
  return { zeile, feld, text };
}
export const gruppe = (titel: string, ...inhalt: HTMLElement[]) => { const g = el("div", "sw-gruppe"); g.append(el("h4", "", titel), ...inhalt); return g; };

/** Datei wählen oder hineinziehen */
export function dateiWahl(titel: string, erklaert: string, icon: string, accept: string, tun: (datei: File) => void): HTMLElement {
  const b = el("button", "sw-start"), eingabe = el("input");
  b.type = "button";
  eingabe.type = "file";
  eingabe.accept = accept;
  eingabe.hidden = true;
  b.append(symbol(icon), el("strong", "", titel), el("small", "", erklaert), eingabe);
  b.addEventListener("click", () => eingabe.click());
  eingabe.addEventListener("click", (e) => e.stopPropagation());
  eingabe.addEventListener("change", () => { const d = eingabe.files?.[0]; eingabe.value = ""; if (d) tun(d); });
  b.addEventListener("dragover", (e) => { e.preventDefault(); b.classList.add("ueber"); });
  b.addEventListener("dragleave", () => b.classList.remove("ueber"));
  b.addEventListener("drop", (e) => { e.preventDefault(); e.stopPropagation(); b.classList.remove("ueber"); const d = e.dataTransfer?.files[0]; if (d) tun(d); });
  return b;
}

async function fotoLesen(datei: File): Promise<Flaeche | null> {
  try {
    const bild = await createImageBitmap(datei, { imageOrientation: "from-image" }), f = Math.min(1, 900 / Math.max(bild.width, bild.height)), klein = flaeche(bild.width * f, bild.height * f);
    const c = stift(klein, true);
    c.imageSmoothingQuality = "high";
    c.drawImage(bild, 0, 0, klein.width, klein.height);
    bild.close();
    return klein;
  } catch { return null; }
}

export function stickerErstellen(fertig: Fertig, kannSenden: boolean): void {
  let foto: Flaeche | null = null, frei: { bild: Flaeche; bereich: Bereich | null } | null = null, schnitt: Schnitt = "frei", staerke = 22, rand: string | null = "#ffffff", text = "", textfarbe = "gelb";
  let linie: { x: number; y: number }[] = [], zeichnet = false, bild = 0;
  const teile: Teil[] = [];
  let gewaehlt: Teil | null = null;
  const { box, zu } = fenster("Sticker erstellen", "fa-note-sticky", "gr-breit sw-dialog", () => cancelAnimationFrame(bild));

  const start = el("div", "sw-anfang"), arbeit = el("div", "sw-arbeit"), unten = el("div", "gsra-dialog-actions");
  arbeit.hidden = unten.hidden = true;
  box.append(start, arbeit, unten);

  // ---------- Zeichnen ----------
  const vorschau = flaeche(SEITE, SEITE), buehne = el("div", "sw-buehne");
  vorschau.className = "sw-vorschau";
  vorschau.tabIndex = 0;
  vorschau.setAttribute("role", "img");
  vorschau.setAttribute("aria-label", "Vorschau. Mit den Pfeiltasten verschieben.");
  buehne.append(vorschau);
  const teil = (art: Teil["art"]) => teile.find((t) => t.art === art);

  const freiBild = () => { if (!frei) { const b = freigestellt(foto!, staerke); frei = { bild: b, bereich: sichtbar(b) }; } return frei; };
  /** Welcher Teil des Fotos den Sticker füllt: nach dem Ausschneiden nur noch das Motiv */
  function bereich(): Bereich {
    if (schnitt === "umfahren" && linie.length > 8 && !zeichnet) {
      const xs = linie.map((p) => Math.max(0, Math.min(foto!.width, p.x))), ys = linie.map((p) => Math.max(0, Math.min(foto!.height, p.y))), x = Math.min(...xs), y = Math.min(...ys);
      return { x, y, b: Math.max(8, Math.max(...xs) - x), h: Math.max(8, Math.max(...ys) - y) };
    }
    return (schnitt === "frei" ? freiBild().bereich : null) ?? { x: 0, y: 0, b: foto!.width, h: foto!.height };
  }
  function motiv(): Flaeche {
    const m = flaeche(SEITE, SEITE), c = stift(m);
    c.imageSmoothingQuality = "high";
    const f = teil("foto");
    if (foto && f) {
      const quelle = schnitt === "frei" ? freiBild().bild : foto, form = schnitt === "kreis" || schnitt === "eckig", teilbild = bereich();
      const mass = (form ? Math.max : Math.min)(440 / teilbild.b, 440 / teilbild.h) * f.gross;
      f.b = form ? 440 : teilbild.b * mass;
      f.h = form ? 440 : teilbild.h * mass;
      c.save();
      if (form) {
        c.beginPath();
        if (schnitt === "kreis") c.arc(SEITE / 2, SEITE / 2, 220, 0, Math.PI * 2); else c.roundRect(36, 36, 440, 440, 56);
        c.clip();
      }
      c.translate(f.x, f.y);
      c.scale(mass, mass);
      c.translate(-teilbild.x - teilbild.b / 2, -teilbild.y - teilbild.h / 2);
      if (schnitt === "umfahren" && linie.length > 8 && !zeichnet) {
        c.beginPath();
        linie.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
        c.closePath();
        c.clip();
      }
      c.drawImage(quelle, 0, 0);
      c.restore();
    }
    for (const t of teile) {
      if (t.art === "text" && text.trim()) Object.assign(t, schreiben(c, text, t.x, t.y, 92 * t.gross, 470, textfarbe));
      if (t.art === "emoji") {
        c.font = `${110 * t.gross}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillStyle = "#000";
        c.fillText(t.emoji!, t.x, t.y);
        t.b = t.h = 128 * t.gross;
      }
    }
    return m;
  }
  const ergebnis = () => mitUmriss(motiv(), rand, 10);
  const malen = () => {
    cancelAnimationFrame(bild);
    bild = requestAnimationFrame(() => {
      const c = stift(vorschau), m = ergebnis();
      c.clearRect(0, 0, SEITE, SEITE);
      c.drawImage(m, 0, 0);
      const f = teil("foto");
      if (schnitt === "umfahren" && f && foto && linie.length && (zeichnet || linie.length <= 8)) {
        const mass = Math.min(440 / foto.width, 440 / foto.height) * f.gross;
        c.save();
        c.translate(f.x, f.y);
        c.scale(mass, mass);
        c.translate(-foto.width / 2, -foto.height / 2);
        c.beginPath();
        linie.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
        for (const [breite, farbe] of [[9, "#0a0e1a"], [5, "#ffcc00"]] as const) { c.lineWidth = breite / mass; c.strokeStyle = farbe; c.lineJoin = c.lineCap = "round"; c.stroke(); }
        c.restore();
      }
      if (gewaehlt && teile.length > 1 && gewaehlt.b) {
        c.save();
        c.setLineDash([10, 8]);
        for (const [breite, farbe] of [[5, "#0a0e1a"], [2.5, "#ffcc00"]] as const) { c.lineWidth = breite; c.strokeStyle = farbe; c.strokeRect(gewaehlt.x - gewaehlt.b / 2 - 6, gewaehlt.y - gewaehlt.h / 2 - 6, gewaehlt.b + 12, gewaehlt.h + 12); }
        c.restore();
      }
    });
  };

  // ---------- Anfassen ----------
  const groesse = regler("Größe", 0.3, 2.5, 0.01, 1, (n) => { if (gewaehlt) { gewaehlt.gross = n; malen(); } });
  const NAME = { foto: "Größe des Fotos", text: "Größe der Schrift", emoji: "Größe des Emojis" };
  const waehlen = (t: Teil | null) => {
    gewaehlt = t;
    groesse.zeile.hidden = !t;
    if (t) { groesse.text.textContent = NAME[t.art]; groesse.feld.value = String(t.gross); }
    malen();
  };
  const punkt = (e: PointerEvent) => { const r = vorschau.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * SEITE, y: ((e.clientY - r.top) / r.height) * SEITE }; };
  const aufFoto = (p: { x: number; y: number }) => {
    const f = teil("foto")!, mass = Math.min(440 / foto!.width, 440 / foto!.height) * f.gross;
    return { x: (p.x - f.x) / mass + foto!.width / 2, y: (p.y - f.y) / mass + foto!.height / 2 };
  };
  let griff: { t: Teil; dx: number; dy: number } | null = null;
  vorschau.addEventListener("pointerdown", (e) => {
    const p = punkt(e), trifft = [...teile].reverse().find((t) => t.art !== "foto" && t.b && Math.abs(p.x - t.x) <= t.b / 2 + 12 && Math.abs(p.y - t.y) <= t.h / 2 + 12);
    e.preventDefault();
    vorschau.focus({ preventScroll: true });
    vorschau.setPointerCapture(e.pointerId);
    if (!trifft && schnitt === "umfahren" && foto && linie.length <= 8) { zeichnet = true; linie = [aufFoto(p)]; return malen(); }
    const t = trifft ?? teil("foto") ?? teil("text") ?? null;
    if (!t) return;
    waehlen(t);
    griff = { t, dx: t.x - p.x, dy: t.y - p.y };
  });
  vorschau.addEventListener("pointermove", (e) => {
    const p = punkt(e);
    if (zeichnet) { linie.push(aufFoto(p)); return malen(); }
    if (!griff) return;
    griff.t.x = Math.max(0, Math.min(SEITE, p.x + griff.dx));
    griff.t.y = Math.max(0, Math.min(SEITE, p.y + griff.dy));
    malen();
  });
  const loslassen = () => {
    griff = null;
    if (!zeichnet) return;
    zeichnet = false;
    if (linie.length <= 8) { linie = []; toast("Fahre einmal ganz um das Motiv herum.", "info"); }
    hilfen();
    malen();
  };
  vorschau.addEventListener("pointerup", loslassen);
  vorschau.addEventListener("pointercancel", loslassen);
  vorschau.addEventListener("wheel", (e) => {
    if (!gewaehlt) return;
    e.preventDefault();
    gewaehlt.gross = Math.max(0.3, Math.min(2.5, gewaehlt.gross * (e.deltaY < 0 ? 1.06 : 0.94)));
    groesse.feld.value = String(gewaehlt.gross);
    malen();
  }, { passive: false });
  vorschau.addEventListener("keydown", (e) => {
    const weg = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[e.key];
    if (!weg || !gewaehlt) return;
    e.preventDefault();
    gewaehlt.x += weg[0];
    gewaehlt.y += weg[1];
    malen();
  });

  // ---------- Werkzeuge ----------
  const werkzeuge = el("div", "sw-werkzeuge"), hinweis = el("p", "gr-hinweis");
  const wieviel = regler("Wie viel weg?", 0, 100, 1, staerke, (n) => { staerke = n; frei = null; malen(); });
  const nochmal = knopf("Neu zeichnen", "secondary", () => { linie = []; hilfen(); malen(); });
  nochmal.classList.add("sw-klein");
  function hilfen(): void {
    wieviel.zeile.hidden = schnitt !== "frei";
    nochmal.hidden = schnitt !== "umfahren" || linie.length <= 8;
    hinweis.textContent = schnitt === "frei" ? "Klappt am besten vor einem einfarbigen Hintergrund. Sonst nimm „Umfahren“."
      : schnitt === "umfahren" && linie.length <= 8 ? "Fahre in der Vorschau mit Maus oder Finger einmal um dein Motiv herum." : "";
    hinweis.hidden = !hinweis.textContent;
    vorschau.classList.toggle("sw-stift", schnitt === "umfahren" && linie.length <= 8);
  }
  const schnittWahl = chips("Ausschneiden", SCHNITTE, schnitt, (s) => { schnitt = s; linie = []; const f = teil("foto"); if (f) Object.assign(f, { x: SEITE / 2, y: SEITE / 2 }); hilfen(); malen(); });
  const ausschnitt = gruppe("Ausschneiden", schnittWahl.reihe, wieviel.zeile, hinweis, nochmal);
  const wort = textFeld("z. B. Box, Box!", 24);
  wort.addEventListener("input", () => {
    text = wort.value;
    let t = teil("text");
    if (text.trim() && !t) { t = { art: "text", x: SEITE / 2, y: foto ? 420 : SEITE / 2, gross: foto ? 1 : 1.5, b: 0, h: 0 }; teile.push(t); }
    if (!text.trim() && t) { teile.splice(teile.indexOf(t), 1); waehlen(teile[0] ?? null); return; }
    if (t && gewaehlt !== t) waehlen(t); else malen();
  });
  const schrift = gruppe("Text", wort, farbwahl("Farbe der Schrift", TEXTFARBEN.map((f) => ({ id: f.id, name: f.name, farbe: f.hell })), textfarbe, (id) => { textfarbe = id; malen(); }));
  const emojis = el("div", "sw-emojis");
  for (const zeichen of EMOJIS) {
    const b = el("button", "", zeichen);
    b.type = "button";
    b.setAttribute("aria-label", `${zeichen} dazu oder weg`);
    b.setAttribute("aria-pressed", "false");
    b.addEventListener("click", () => {
      const da = teile.find((t) => t.emoji === zeichen);
      if (da) { teile.splice(teile.indexOf(da), 1); waehlen(teile[0] ?? null); }
      else {
        const n = teile.filter((t) => t.art === "emoji").length;
        if (n >= 4) return toast("Höchstens vier Emojis – sonst sieht man das Motiv nicht mehr.", "info");
        teile.push({ art: "emoji", emoji: zeichen, x: n % 2 ? 110 : 402, y: n > 1 ? 390 : 110, gross: 1, b: 0, h: 0 });
        waehlen(teile[teile.length - 1]);
      }
      b.setAttribute("aria-pressed", String(!da));
    });
    emojis.append(b);
  }
  werkzeuge.append(ausschnitt, schrift, gruppe("Emoji dazu", emojis), gruppe("Rand", farbwahl("Rand", RAENDER.map(([farbe, name]) => ({ id: farbe ?? "ohne", name, farbe })), rand!, (id) => { rand = id === "ohne" ? null : id; malen(); })));
  const links = el("div", "sw-links");
  links.append(buehne, groesse.zeile, el("p", "sw-tipp", "Ziehen verschiebt, der Regler ändert die Größe."));
  arbeit.append(links, werkzeuge);

  // ---------- Speichern ----------
  const speichern = async (gleichSenden: boolean, b: HTMLButtonElement) => {
    if (!teile.some((t) => t.b > 0)) return toast("Wähle ein Foto oder schreibe einen Text.", "info");
    const alt = b.textContent;
    unten.querySelectorAll("button").forEach((x) => (x.disabled = true));
    b.textContent = "Wird gespeichert …";
    const bildDatei = await alsBild(ergebnis(), GRENZE).catch(() => null);
    if (!bildDatei) toast("Der Sticker konnte nicht gespeichert werden. Versuch es mit einem anderen Foto.", "error");
    else if (await fertig(bildDatei.datei, bildDatei.seite, bildDatei.seite, gleichSenden)) return zu();
    unten.querySelectorAll("button").forEach((x) => (x.disabled = false));
    b.textContent = alt;
  };
  const nur = knopf(kannSenden ? "Nur speichern" : "Speichern", kannSenden ? "secondary" : "primary", () => void speichern(false, nur));
  unten.append(nur);
  if (kannSenden) { const gleich = knopf("Speichern und senden", "primary", () => void speichern(true, gleich)); unten.append(gleich); }

  // ---------- Anfang ----------
  const los = () => {
    start.hidden = true;
    arbeit.hidden = unten.hidden = false;
    ausschnitt.hidden = !foto;
    hilfen();
    waehlen(teile[0] ?? null);
    if (!foto) wort.focus();
  };
  start.append(
    dateiWahl("Foto wählen", "Auto, Gesicht, Helm … – das Foto bleibt auf deinem Gerät", "fa-image", "image/*", async (datei) => {
      foto = await fotoLesen(datei);
      if (!foto) return toast("Dieses Bild kann dein Browser nicht lesen. Nimm ein JPG oder PNG.", "error");
      teile.unshift({ art: "foto", x: SEITE / 2, y: SEITE / 2, gross: 1, b: 0, h: 0 });
      los();
    }),
    (() => { const b = el("button", "sw-start"); b.type = "button"; b.append(symbol("fa-font"), el("strong", "", "Nur Text"), el("small", "", "dein Spruch in der GSRA-Rennschrift")); b.addEventListener("click", los); return b; })(),
  );
}
