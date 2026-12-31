// Messenger: Foto vor dem Senden bearbeiten – zuschneiden, drehen, zeichnen, Pfeil und Text. Wird erst beim Antippen eines
// Vorschaubilds geladen (src/chat-schreiben.ts). Alles bleibt auf dem Gerät; gesendet wird das fertige Bild. Beim Speichern
// entsteht die Datei neu, Aufnahmeort und andere Zusatzangaben des Originals sind darin nicht mehr enthalten.

import { el, fenster, knopf, symbol, textFeld, toast } from "./gruppen-fenster";

type Punkt = { x: number; y: number };
type Schritt = { art: "drehen" } | { art: "schnitt"; a: Punkt; b: Punkt } | { art: "stift"; punkte: Punkt[]; farbe: string; dicke: number } | { art: "pfeil"; a: Punkt; b: Punkt; farbe: string; dicke: number } | { art: "text"; a: Punkt; text: string; farbe: string; dicke: number };
type Werkzeug = "stift" | "pfeil" | "text" | "schnitt";

const KANTE = 3000; // größer wird im Chat nie angezeigt
const WERKZEUGE: [Werkzeug, string, string][] = [["stift", "Zeichnen", "fa-pen"], ["pfeil", "Pfeil", "fa-arrow-right-long"], ["text", "Text", "fa-font"], ["schnitt", "Zuschneiden", "fa-crop-simple"]];
const FARBEN: [string, string][] = [["#ff3b30", "Rot"], ["#ffcc00", "Gelb"], ["#1f6bff", "Blau"], ["#ffffff", "Weiß"], ["#000000", "Schwarz"]];
const HINWEIS: Record<Werkzeug, string> = { stift: "Zeichne mit der Maus oder dem Finger auf das Bild.", pfeil: "Ziehe vom Anfang des Pfeils zu seiner Spitze.", text: "Text eingeben, dann auf die Stelle im Bild tippen.", schnitt: "Ziehe ein Rechteck auf – nur das bleibt übrig." };
/** Bewegte Bilder und Zeichnungen (SVG) würden beim Bearbeiten kaputtgehen */
export const bearbeitbaresBild = (f: File) => /^image\/(jpeg|png|webp|bmp|avif)$/.test(f.type);

const flaeche = (b: number, h: number) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(b)); c.height = Math.max(1, Math.round(h)); return c; };
const rechteck = (a: Punkt, b: Punkt, c: HTMLCanvasElement) => { const x = Math.max(0, Math.min(a.x, b.x)), y = Math.max(0, Math.min(a.y, b.y)); return { x, y, b: Math.min(c.width, Math.max(a.x, b.x)) - x, h: Math.min(c.height, Math.max(a.y, b.y)) - y }; };

function zeichnen(g: CanvasRenderingContext2D, s: Schritt): void {
  if (s.art === "drehen" || s.art === "schnitt") return;
  g.save();
  g.strokeStyle = g.fillStyle = s.farbe;
  g.lineWidth = s.dicke;
  g.lineCap = g.lineJoin = "round";
  if (s.art === "stift") {
    g.beginPath();
    s.punkte.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    if (s.punkte.length === 1) g.lineTo(s.punkte[0].x + 0.1, s.punkte[0].y);
    g.stroke();
  } else if (s.art === "pfeil") {
    const w = Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x), l = Math.min(s.dicke * 5, Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) * 0.6);
    g.beginPath();
    g.moveTo(s.a.x, s.a.y);
    g.lineTo(s.b.x, s.b.y);
    for (const d of [-0.5, 0.5]) { g.moveTo(s.b.x, s.b.y); g.lineTo(s.b.x - l * Math.cos(w + d), s.b.y - l * Math.sin(w + d)); }
    g.stroke();
  } else {
    g.font = `700 ${s.dicke * 6}px "Segoe UI", system-ui, sans-serif`;
    g.textBaseline = "middle";
    g.lineWidth = s.dicke;
    g.strokeStyle = s.farbe === "#000000" ? "#ffffff" : "#000000"; // Rand, damit die Schrift überall lesbar ist
    g.strokeText(s.text, s.a.x, s.a.y);
    g.fillText(s.text, s.a.x, s.a.y);
  }
  g.restore();
}

/** Öffnet das Fenster. Ergebnis: neue Datei, „weg“ (aus der Auswahl nehmen) oder null (nichts geändert) */
export async function bildBearbeiten(datei: File): Promise<File | "weg" | null> {
  let bild: ImageBitmap;
  try { bild = await createImageBitmap(datei); } catch { toast("Dieses Bild lässt sich hier nicht bearbeiten.", "info"); return null; }
  const mass = Math.min(1, KANTE / Math.max(bild.width, bild.height)), grund = flaeche(bild.width * mass, bild.height * mass);
  grund.getContext("2d")!.drawImage(bild, 0, 0, grund.width, grund.height);
  bild.close();

  return new Promise((fertig) => {
    const { box, zu } = fenster("Bild bearbeiten", "fa-image", "gr-breit"), schritte: Schritt[] = [];
    let stand = grund, werkzeug: Werkzeug = "stift", farbe = FARBEN[0][0], laufend: Schritt | null = null, erledigt = false;
    const ende = (e: File | "weg" | null) => { if (erledigt) return; erledigt = true; waechter.disconnect(); fertig(e); };
    // Auch Esc, Kreuz und ein Klick daneben schließen das Fenster: Dann bleibt das Bild, wie es war
    const waechter = new MutationObserver(() => { if (!box.isConnected) ende(null); });
    waechter.observe(document.body, { childList: true });

    const dicke = () => Math.max(3, Math.max(stand.width, stand.height) / 160);
    /** Alle Schritte noch einmal auf das Original anwenden – so ist „Rückgängig“ ohne Kopien möglich */
    const rechnen = () => {
      let c = flaeche(grund.width, grund.height);
      c.getContext("2d")!.drawImage(grund, 0, 0);
      for (const s of schritte) {
        if (s.art === "drehen") { const n = flaeche(c.height, c.width), g = n.getContext("2d")!; g.translate(n.width, 0); g.rotate(Math.PI / 2); g.drawImage(c, 0, 0); c = n; }
        else if (s.art === "schnitt") { const r = rechteck(s.a, s.b, c), n = flaeche(r.b, r.h); n.getContext("2d")!.drawImage(c, r.x, r.y, r.b, r.h, 0, 0, n.width, n.height); c = n; }
        else zeichnen(c.getContext("2d")!, s);
      }
      stand = c;
      malen();
    };
    const sicht = el("canvas", "sb-bild");
    sicht.setAttribute("role", "img");
    sicht.setAttribute("aria-label", "Dein Bild");
    const malen = () => {
      if (sicht.width !== stand.width || sicht.height !== stand.height) { sicht.width = stand.width; sicht.height = stand.height; }
      const g = sicht.getContext("2d")!;
      g.clearRect(0, 0, sicht.width, sicht.height);
      g.drawImage(stand, 0, 0);
      if (laufend?.art === "schnitt") {
        const r = rechteck(laufend.a, laufend.b, stand);
        g.fillStyle = "rgba(0, 0, 0, 0.6)";
        g.fillRect(0, 0, sicht.width, sicht.height);
        if (r.b >= 1 && r.h >= 1) g.drawImage(stand, r.x, r.y, r.b, r.h, r.x, r.y, r.b, r.h);
        g.strokeStyle = "#ffcc00";
        g.lineWidth = dicke() / 2;
        g.strokeRect(r.x, r.y, r.b, r.h);
      } else if (laufend) zeichnen(g, laufend);
      zurueck.disabled = !schritte.length;
    };
    const dazu = (s: Schritt) => { schritte.push(s); rechnen(); };

    const leiste = el("div", "sb-leiste"), farben = el("div", "sb-farben"), hinweis = el("p", "gr-hinweis"), text = textFeld("Dein Text", 60);
    leiste.setAttribute("role", "toolbar");
    leiste.setAttribute("aria-label", "Werkzeuge");
    farben.setAttribute("role", "group");
    farben.setAttribute("aria-label", "Farbe");
    const taste = (icon: string, titel: string, tun: () => void) => { const b = el("button", "sb-taste"); b.type = "button"; b.title = titel; b.setAttribute("aria-label", titel); b.append(symbol(icon)); b.addEventListener("click", tun); return b; };
    const wahl = WERKZEUGE.map(([id, titel, icon]) => taste(icon, titel, () => { werkzeug = id; zeigen(); if (id === "text") text.focus(); }));
    const zurueck = taste("fa-rotate-left", "Rückgängig", () => { schritte.pop(); rechnen(); });
    leiste.append(...wahl, taste("fa-rotate-right", "Nach rechts drehen", () => dazu({ art: "drehen" })), zurueck);
    const toene = FARBEN.map(([wert, name]) => { const b = el("button", "sb-farbe"); b.type = "button"; b.title = name; b.setAttribute("aria-label", name); b.style.setProperty("--ton", wert); b.addEventListener("click", () => { farbe = wert; zeigen(); }); return b; });
    farben.append(...toene);
    const zeigen = () => {
      wahl.forEach((b, i) => b.setAttribute("aria-pressed", String(WERKZEUGE[i][0] === werkzeug)));
      toene.forEach((b, i) => b.setAttribute("aria-pressed", String(FARBEN[i][0] === farbe)));
      farben.hidden = werkzeug === "schnitt";
      text.hidden = werkzeug !== "text";
      hinweis.textContent = HINWEIS[werkzeug];
    };

    const punkt = (e: PointerEvent): Punkt => { const r = sicht.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * sicht.width, y: ((e.clientY - r.top) / r.height) * sicht.height }; };
    sicht.addEventListener("pointerdown", (e) => {
      if (e.button || laufend) return;
      e.preventDefault();
      const p = punkt(e);
      if (werkzeug === "text") {
        const t = text.value.trim();
        if (!t) { text.classList.add("invalid"); return text.focus(); }
        dazu({ art: "text", a: p, text: t, farbe, dicke: dicke() });
        text.value = "";
        return;
      }
      try { sicht.setPointerCapture(e.pointerId); } catch { /* Zeiger schon weg */ }
      laufend = werkzeug === "stift" ? { art: "stift", punkte: [p], farbe, dicke: dicke() } : werkzeug === "pfeil" ? { art: "pfeil", a: p, b: p, farbe, dicke: dicke() * 1.4 } : { art: "schnitt", a: p, b: p };
      malen();
    });
    sicht.addEventListener("pointermove", (e) => {
      if (!laufend) return;
      const p = punkt(e);
      if (laufend.art === "stift") laufend.punkte.push(p); else if (laufend.art === "pfeil" || laufend.art === "schnitt") laufend.b = p;
      malen();
    });
    const los = () => {
      const s = laufend;
      if (!s) return;
      laufend = null;
      const klein = Math.max(stand.width, stand.height) / 25;
      if (s.art === "schnitt") { const r = rechteck(s.a, s.b, stand); if (r.b < klein || r.h < klein) return malen(); }
      if (s.art === "pfeil" && Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) < klein) return malen();
      dazu(s);
    };
    sicht.addEventListener("pointerup", los);
    sicht.addEventListener("pointercancel", () => { laufend = null; malen(); });

    const speichern = knopf("Fertig", "primary", () => {
      if (!schritte.length) { zu(); return ende(null); }
      speichern.disabled = true;
      const png = datei.type === "image/png", ziel = flaeche(stand.width, stand.height), g = ziel.getContext("2d")!;
      if (!png) { g.fillStyle = "#ffffff"; g.fillRect(0, 0, ziel.width, ziel.height); }
      g.drawImage(stand, 0, 0);
      ziel.toBlob((b) => {
        speichern.disabled = false;
        if (!b) return toast("Das Bild konnte nicht gespeichert werden.", "error");
        ende(new File([b], `${datei.name.replace(/\.[^.]*$/, "") || "Bild"}.${png ? "png" : "jpg"}`, { type: b.type, lastModified: Date.now() }));
        zu();
      }, png ? "image/png" : "image/jpeg", 0.92);
    });
    const unten = el("div", "gsra-dialog-actions"), buehne = el("div", "sb-buehne");
    buehne.append(sicht);
    unten.append(knopf("Bild entfernen", "secondary", () => { ende("weg"); zu(); }), speichern);
    box.append(leiste, buehne, farben, text, hinweis, unten);
    zeigen();
    rechnen();
  });
}
