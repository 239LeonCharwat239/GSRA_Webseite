// Anzeigen mit der Maus an ihren Platz ziehen – dieselbe Bedienung in der Vorschau der App und direkt über dem Spiel (Wunsch 29.12.:
// „direkt im Spiel verschieben … so einfach wie möglich“): ziehen, an einer Ecke ziehen = größer oder kleiner (Wunsch 01.01.; das Mausrad geht weiter), Pfeiltasten für Feinheiten.
// Geändert wird hier nichts selbst; jede Bewegung geht als neue Lage an `aendern` (die App prüft und speichert).
import { anzeigeInfo, ANZEIGEN, ECKEN, GROESSE, groesseAus, lageAus, platzAuf, type AnzeigeArt, type Ecke, type Geltend } from "./anzeigen.ts";
import type { AnzeigenBild } from "./anzeigen-bild.ts";

export type Aenderung = { art: AnzeigeArt; x?: number; y?: number; g?: number; an?: boolean };
export type ZiehUmgebung = {
  darf: () => boolean;
  masse: () => { b: number; h: number };
  waehlen: (art: AnzeigeArt | null) => void;
  aendern: (a: Aenderung) => void;
};
const artVon = (e: Event): AnzeigeArt | null => (e.target instanceof Element ? ((e.target.closest<HTMLElement>("[data-anzeige]")?.dataset.anzeige as AnzeigeArt | undefined) ?? null) : null);
export const stufe = (g: number, um: number): number => Math.round(Math.max(GROESSE.min, Math.min(GROESSE.max, g + um)) * 100) / 100;

export function ziehenEinrichten(schirm: HTMLElement, bild: AnzeigenBild, u: ZiehUmgebung): void {
  let zug: { art: AnzeigeArt; dx: number; dy: number; id: number; /** an dieser Ecke, gerechnet immer ab dem Stand beim Anfassen */ ecke: Ecke | null; von: Geltend } | null = null;
  schirm.addEventListener("pointerdown", (e) => {
    if (!u.darf() || e.button !== 0 || (e.target instanceof Element && e.target.closest("button"))) return;
    const art = artVon(e);
    u.waehlen(art);
    const g = art && bild.geltend(art);
    if (!art || !g) return;
    const { b, h } = u.masse(), r = platzAuf(g, b, h), k = schirm.getBoundingClientRect(), x = e.clientX - k.left, y = e.clientY - k.top;
    const roh = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-ecke]")?.dataset.ecke : undefined, ecke = ECKEN.find((q) => q === roh) ?? null;
    // Abstand der Maus zum Punkt, der ihr folgt: die Mitte oder die Ecke selbst
    const px = !ecke ? r.links + r.b / 2 : ecke[0] === "r" ? r.links + r.b : r.links, py = !ecke ? r.oben + r.h / 2 : ecke[1] === "u" ? r.oben + r.h : r.oben;
    zug = { art, id: e.pointerId, ecke, von: { ...g }, dx: x - px, dy: y - py };
    schirm.classList.toggle("az-zieht-ecke", ecke !== null);
    schirm.setPointerCapture(e.pointerId);
    bild.element(art)?.focus({ preventScroll: true });
    e.preventDefault();
  });
  schirm.addEventListener("pointermove", (e) => {
    const g = zug && e.pointerId === zug.id ? bild.geltend(zug.art) : null;
    if (!zug || !g) return;
    const { b, h } = u.masse(), k = schirm.getBoundingClientRect(), x = e.clientX - k.left - zug.dx, y = e.clientY - k.top - zug.dy;
    u.aendern({ art: zug.art, ...(zug.ecke ? groesseAus(zug.von, zug.ecke, x, y, b, h) : lageAus(g, x, y, b, h)) });
  });
  const loslassen = (e: PointerEvent) => { if (zug?.id !== e.pointerId) return; zug = null; schirm.classList.remove("az-zieht-ecke"); };
  schirm.addEventListener("pointerup", loslassen);
  schirm.addEventListener("pointercancel", loslassen);
  schirm.addEventListener("wheel", (e) => {
    const art = artVon(e), g = art && bild.geltend(art);
    if (!u.darf() || !art || !g) return;
    e.preventDefault();
    u.waehlen(art);
    u.aendern({ art, g: stufe(g.g, e.deltaY < 0 ? 0.05 : -0.05) });
  }, { passive: false });
  schirm.addEventListener("focusin", (e) => { const art = artVon(e); if (art && u.darf()) u.waehlen(art); });
  schirm.addEventListener("keydown", (e) => {
    const art = artVon(e), g = art && bild.geltend(art);
    if (!u.darf() || !art || !g) return;
    if (e.key === "+" || e.key === "-") { e.preventDefault(); u.aendern({ art, g: stufe(g.g, e.key === "+" ? 0.05 : -0.05) }); return; }
    if (e.key === "Delete") { e.preventDefault(); u.aendern({ art, an: false }); return; }
    const schritt = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!schritt) return;
    e.preventDefault();
    const { b, h } = u.masse(), r = platzAuf(g, b, h), weit = Math.max(1, h / (e.shiftKey ? 25 : 100));
    // die Mitte zieht beim Ziehen an – mit den Pfeiltasten muss man wieder herauskommen
    const raus = g.x === 0 && schritt[0] ? Math.max(weit, b * 0.0105) : weit;
    u.aendern({ art, ...lageAus(g, r.links + r.b / 2 + schritt[0] * raus, r.oben + r.h / 2 + schritt[1] * weit, b, h) });
  });
}

/** Bedienleiste über dem Spiel: ein Satz, ausgeblendete Anzeigen zum Hinzufügen, Fertig – und am gewählten Teil kleiner, größer, weg */
export class ZiehLeiste {
  private readonly leiste = document.createElement("div");
  private readonly mehr = document.createElement("div");
  private readonly teil = document.createElement("div");
  private readonly zeiger = document.createElement("div");
  private stand = "";
  private art: AnzeigeArt | null = null;
  constructor(private readonly schirm: HTMLElement, private readonly bild: AnzeigenBild, private readonly aendern: (a: Aenderung) => void, fertig: () => void) {
    const knopf = (text: string, name: string, f: () => void, klasse = "") => { const b = document.createElement("button"); b.type = "button"; b.textContent = text; b.className = klasse; if (name) b.setAttribute("aria-label", name); b.addEventListener("click", f); return b; };
    this.leiste.className = "az-werkzeug";
    const satz = document.createElement("p");
    satz.textContent = "Zieh jede Anzeige dorthin, wo du sie haben willst. Zieh an einer Ecke, um sie größer oder kleiner zu machen.";
    this.mehr.className = "az-mehr";
    this.leiste.append(satz, this.mehr, knopf("Fertig", "", fertig, "haupt"));
    this.teil.className = "az-teilknoepfe";
    this.teil.append(
      knopf("−", "Kleiner", () => this.groesser(-0.1)), knopf("+", "Größer", () => this.groesser(0.1)),
      knopf("Ausblenden", "", () => { if (this.art) { this.aendern({ art: this.art, an: false }); this.waehlen(null); } }),
    );
    this.zeiger.className = "az-zeiger";
    schirm.addEventListener("pointermove", (e) => { this.zeiger.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`; });
  }
  private groesser(um: number): void { const g = this.art && this.bild.geltend(this.art); if (this.art && g) this.aendern({ art: this.art, g: stufe(g.g, um) }); }
  waehlen(art: AnzeigeArt | null): void { this.art = art; this.lage(); }
  /** nach jedem neuen Aufbau: Leiste zeigen, fehlende Anzeigen anbieten. `vr`: eigener Mauszeiger, in der Brille sieht man den von Windows nicht */
  zeigen(an: boolean, vr: boolean): void {
    if (!an) { this.leiste.remove(); this.teil.remove(); this.zeiger.remove(); this.stand = ""; this.art = null; return; }
    if (!this.leiste.isConnected) this.schirm.append(this.leiste, this.teil);
    if (vr) this.schirm.append(this.zeiger); else this.zeiger.remove();
    const fehlt = ANZEIGEN.filter((a) => !this.bild.geltend(a.art)), stand = fehlt.map((a) => a.art).join();
    if (stand !== this.stand || !this.mehr.childElementCount) {
      this.stand = stand;
      this.mehr.replaceChildren(...fehlt.map((a) => { const b = document.createElement("button"); b.type = "button"; b.textContent = `+ ${a.name}`; b.addEventListener("click", () => { this.aendern({ art: a.art, an: true }); this.waehlen(a.art); }); return b; }));
    }
    this.lage();
  }
  private lage(): void {
    const g = this.art && this.bild.geltend(this.art), b = this.schirm.clientWidth, h = this.schirm.clientHeight;
    this.teil.hidden = !g;
    if (!g) return;
    const r = platzAuf(g, b, h), unten = r.oben + r.h + 8;
    this.teil.style.transform = `translate(${Math.max(4, Math.min(b - 230, r.links + r.b / 2 - 112))}px, ${unten + 42 < h ? unten : Math.max(4, r.oben - 46)}px)`;
    this.teil.setAttribute("aria-label", anzeigeInfo(g.art).name);
  }
}
