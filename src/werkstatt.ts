// GSRA-Werkstatt – die eigene Lackierung gestalten: links die ausgebreitete Vorlage, rechts dasselbe am 3D-Auto.
// Lädt erst, wenn jemand „Selbst gestalten“ öffnet (lack-gsra.ts). Aufteilung:
//   werkstatt.ts           Fenster, Startseite, Leisten, Rückgängig, Speichern
//   werkstatt-griffe.ts    anfassen, verschieben, drehen, vergrößern – auf Vorlage und Auto
//   werkstatt-malen.ts     Ebenen auf die Vorlage malen      werkstatt-muster.ts    Muster rechnen (im Arbeiter)
//   werkstatt-ebenen.ts    Ebenen, Prüfung, Spiegelbild      werkstatt-speicher.ts  Entwürfe und eigene Bilder auf dem Gerät
// Der Entwurf wird nie verändert, sondern bei jedem Schritt neu angelegt. Darum ist Rückgängig nur eine Liste alter Stände.
import { db, el, fenster, knopf, symbol, textFeld, toast, w } from "./gruppen-fenster";
import { autoZuOrdner } from "./lack-autos";
import { betrachter, type Betrachter } from "./lack-betrachter";
import type { AutoId } from "./lack-modelle";
import { PLAENE, zusammenfassen } from "./lack-vorlage";
import { hochladenFenster, inApp, insSpiel, type Lack } from "./lackierungen";
import { GSRA_STICKER, gsraStickerBild } from "./sticker-gsra";
import { BILDER_MAX, EBENEN_MAX, ebenenName, farbwert, FORMEN, geaendert, hatLage, NAME_MAX, PALETTEN, SCHRIFTEN, spiegelMatrix, TEXT_MAX, treffer, winkel, type BildEbene, type Ebene, type Entwurf, type Farbe, type Farben, type FormEbene, type Kasten, type Lage, type LageEbene, type MusterEbene, type TextEbene } from "./werkstatt-ebenen";
import { griffeBauen, nummernOrte } from "./werkstatt-griffe";
import { maler, schriftFuer, type Maler } from "./werkstatt-malen";
import { karteBauen, MUSTER, teileFinden, WERTE, type MusterArt, type Teil } from "./werkstatt-muster";
import { bildAufbereiten, speicher, type Kurz, type Speicher } from "./werkstatt-speicher";

export type WerkstattStart = { /** Knopf, der sie geöffnet hat: dorthin geht der Fokus danach zurück */ knopf?: HTMLElement; auto?: AutoId; design?: string; designs: { id: string; name: string }[]; autos: { id: AutoId; kurz: string }[] };
type Tafel = "stil" | "text" | "form" | "logo" | "ebenen" | "auswahl";
const REITER: [Tafel, string, string][] = [["stil", "Stil", "fa-palette"], ["text", "Text", "fa-font"], ["form", "Formen", "fa-shapes"], ["logo", "Logos", "fa-image"], ["ebenen", "Ebenen", "fa-layer-group"]];
const FORM_ICONS: Record<FormEbene["form"], string> = { rechteck: "fa-square", kreis: "fa-circle", streifen: "fa-slash", dreieck: "fa-play fa-rotate-270", blitz: "fa-bolt", stern: "fa-star", pfeil: "fa-left-long" };
const ORT = "/lack/1/", kachelBild = (auto: AutoId, muster: string) => `${ORT}muster/${auto}-${muster}.webp`;
const neueNummer = () => crypto.randomUUID();
const schmal = () => matchMedia("(max-width: 899px)").matches;

// ---------- Kleine Bausteine ----------
const taste = (klasse: string, icon: string, text: string, tun: (b: HTMLButtonElement) => void, nurSymbol = false) => {
  const b = el("button", klasse);
  b.type = "button";
  if (icon) b.append(symbol(icon));
  if (nurSymbol) { b.title = text; b.setAttribute("aria-label", text); } else b.append(el("span", "", text));
  b.addEventListener("click", () => tun(b));
  return b;
};
const gruppe = (titel: string, ...teile: (HTMLElement | null)[]) => { const g = el("section", "ws-gruppe"); if (titel) g.append(el("h3", "", titel)); g.append(...teile.filter((t) => t !== null)); return g; };
const kachel = (bild: string | null, text: string, an: boolean | null, tun: () => void) => {
  const b = el("button", `lk-kachel design${an ? " an" : ""}`), i = el("img");
  b.type = "button";
  if (an !== null) b.setAttribute("aria-pressed", String(an));
  Object.assign(i, { alt: "", width: 320, height: 160, loading: "lazy", decoding: "async" });
  if (bild) i.src = bild; else i.hidden = true;
  b.append(i, el("span", "", text));
  b.addEventListener("click", tun);
  return b;
};
/** Schieberegler; tun läuft beim Ziehen, ende beim Loslassen */
const regler = (name: string, von: number, bis: number, schritt: number, wert: number, zeigen: (v: number) => string, tun: (v: number) => void, ende: () => void) => {
  const z = el("label", "ws-regler"), f = el("input"), a = el("output", "", zeigen(wert));
  Object.assign(f, { type: "range", min: String(von), max: String(bis), step: String(schritt) });
  f.value = String(wert);
  f.addEventListener("input", () => { a.textContent = zeigen(Number(f.value)); tun(Number(f.value)); });
  f.addEventListener("change", ende);
  z.append(el("span", "", name), a, f);
  return z;
};
const prozent = (v: number) => `${Math.round(v * 100)} %`;

let offen: { zu: () => void } | null = null;
export async function werkstattOeffnen(start: WerkstattStart): Promise<void> {
  if (offen) return;
  const rueckkehr = new URLSearchParams(location.search).has("werkstatt"); // zurück von der Anmeldung
  if (rueckkehr) history.replaceState(history.state, "", location.pathname); // sonst ginge die Werkstatt bei jedem Neuladen auf
  const huelle = el("div", "ws");
  huelle.setAttribute("role", "dialog");
  huelle.setAttribute("aria-modal", "true");
  huelle.setAttribute("aria-label", "Lackierung selbst gestalten");
  document.body.append(huelle);
  document.documentElement.classList.add("ws-offen");
  huelle.tabIndex = -1; // Tastatur und Vorleser landen gleich in der Werkstatt
  // Die Seite dahinter ist weder mit der Tastatur noch für Vorleseprogramme erreichbar
  const dahinter = [...document.body.children].filter((e): e is HTMLElement => e instanceof HTMLElement && e !== huelle && /^(HEADER|FOOTER|MAIN) |\bcontainer\b/.test(`${e.tagName} ${e.className}`) && !e.inert), davor = start.knopf ?? (document.activeElement as HTMLElement | null);
  for (const e of dahinter) e.inert = true;
  huelle.style.outline = "none";
  huelle.focus({ preventScroll: true });
  let editor: Editor | null = null, lager: Speicher | null = null, adressen: string[] = [];
  const kachelnWeg = () => { for (const a of adressen) URL.revokeObjectURL(a); adressen = []; };
  const zu = () => {
    offen = null;
    kachelnWeg();
    window.removeEventListener("popstate", zurueck);
    void editor?.schliessen();
    huelle.remove();
    document.documentElement.classList.remove("ws-offen");
    for (const e of dahinter) e.inert = false;
    davor?.focus?.({ preventScroll: true });
  };
  // „Zurück“ am Handy schließt die Werkstatt, statt die Seite zu verlassen
  const zurueck = () => zu();
  history.pushState({ werkstatt: true }, "");
  window.addEventListener("popstate", zurueck);
  const schliessen = () => { if ((history.state as { werkstatt?: boolean } | null)?.werkstatt) history.back(); else zu(); };
  offen = { zu: schliessen };

  let ich: string | null = null;
  try { ich = (await db()?.auth.getSession())?.data?.session?.user?.id ?? null; } catch { /* dann als Gast */ }
  lager = await speicher(ich);
  if (!offen) return;
  if (!lager.bleibt) toast("Dein Browser speichert hier nichts. Dein Entwurf bleibt nur, bis du die Seite schließt.", "info");

  const bearbeiten = async (e: Entwurf) => {
    const z = lager!;
    huelle.replaceChildren(); huelle.focus({ preventScroll: true });
    kachelnWeg();
    const bilder = await z.bilder(e.id).catch(() => new Map<string, Blob>()), gebraucht = new Set(e.ebenen.flatMap((x) => (x.art === "bild" ? [x.bild] : [])));
    for (const id of bilder.keys()) if (!gebraucht.has(id)) { bilder.delete(id); void z.bildLoeschen(e.id, id).catch(() => {}); } // vom letzten Mal übrig
    editor = editorBauen({ huelle, entwurf: e, lager: z, bilder, ich, zurueck: async () => { const alt = editor; editor = null; await alt?.schliessen(); void startseite(); }, schliessen });
  };
  const anlegen = async (auto: AutoId, womit: { muster?: MusterArt; design?: string }) => {
    const ebenen: Ebene[] = [], basis = { id: neueNummer(), name: "", an: true, deck: 1 };
    if (womit.muster) ebenen.push({ ...basis, fest: false, art: "muster", muster: womit.muster, werte: { ...WERTE } } satisfies MusterEbene);
    if (womit.design) ebenen.push({ ...basis, fest: true, art: "gsra", design: womit.design });
    const wunsch = womit.design ? `Mein ${start.designs.find((d) => d.id === womit.design)?.name ?? "Design"}` : "Meine Lackierung", da = new Set((await lager!.liste().catch((): Kurz[] => [])).map((x) => x.entwurf.name));
    let name = wunsch;
    for (let i = 2; da.has(name); i++) name = `${wunsch} ${i}`;
    if (!offen || editor) return; // inzwischen geschlossen oder doppelt geklickt
    void bearbeiten({ v: 1, id: neueNummer(), name, auto, farben: [...PALETTEN[0][1]], ebenen, am: Date.now() });
  };

  // ---------- Startseite: Auto, Startpunkt, eigene Entwürfe ----------
  let auto: AutoId = start.auto ?? "bmwm4gt3";
  async function startseite(): Promise<void> {
    const seite = el("div", "ws-start"), kopf = el("div", "ws-start-kopf");
    const h = el("h2", "", "Selbst gestalten");
    kopf.append(h, taste("ws-icon", "fa-xmark", "Schließen", schliessen, true));
    const autos = el("div", "ws-kacheln autos"), punkte = el("div", "ws-kacheln"), designs = el("div", "ws-kacheln"), meine = el("section", "ws-abschnitt ws-meine");
    const zeigen = () => {
      autos.replaceChildren(...start.autos.map((a) => { const k = kachel(kachelBild(a.id, "keil"), a.kurz, a.id === auto, () => { auto = a.id; zeigen(); }); return k; }));
      punkte.replaceChildren(kachel(kachelBild(auto, "leer"), "Eine Farbe", null, () => void anlegen(auto, {})), ...MUSTER.map((m) => kachel(kachelBild(auto, m.id), m.name, null, () => void anlegen(auto, { muster: m.id }))));
      designs.replaceChildren(...start.designs.map((d) => kachel(`${ORT}kachel/${auto}-${d.id}.webp`, d.name, null, () => void anlegen(auto, { design: d.id }))));
    };
    const abschnitt = (titel: string, klein: string, was: HTMLElement) => { const s = el("section", "ws-abschnitt"), t = el("h3", "", titel); s.append(t); if (klein) s.append(el("p", "", klein)); s.append(was); return s; };
    zeigen();
    meine.hidden = true;
    seite.append(kopf, meine, abschnitt("1. Dein Auto", "", autos), abschnitt("2. Womit fängst du an?", "Farben und Muster kannst du danach jederzeit ändern.", punkte), abschnitt("Oder mit einem GSRA-Design", "Deine Texte und Logos kommen oben drauf.", designs));
    huelle.replaceChildren(seite); huelle.focus({ preventScroll: true });
    (autos.querySelector<HTMLElement>(".an") ?? h).focus({ preventScroll: true });
    const entwuerfe = async () => {
      const liste = await lager!.liste().catch((): Kurz[] => []);
      if (!seite.isConnected) return;
      meine.hidden = !liste.length;
      const reihe = el("div", "ws-kacheln entwuerfe");
      reihe.append(...liste.map(({ entwurf: e, kachel: bild }) => {
        const feld = el("div", "ws-entwurf");
        if (bild) adressen.push(URL.createObjectURL(bild));
        const k = kachel(bild ? adressen[adressen.length - 1] : null, e.name, null, () => { if (!editor) void bearbeiten(e); });
        k.title = `${e.name} · ${PLAENE[e.auto].name}`;
        if (!bild) { const f = el("span", "ws-farbprobe"); f.append(...e.farben.map((x) => { const s = el("i"); s.style.background = x; return s; })); k.prepend(f); }
        feld.append(k, taste("ws-icon klein", "fa-ellipsis-vertical", `Mehr zu ${e.name}`, () => mehr(e), true));
        return feld;
      }));
      meine.replaceChildren(el("h3", "", "Deine Entwürfe"), reihe);
    };
    const mehr = (e: Entwurf) => {
      const f = fenster(e.name, "fa-spray-can-sparkles", "ws-dialog"), name = textFeld("Name", NAME_MAX, e.name), knoepfe = el("div", "ws-liste-taten");
      knoepfe.append(
        taste("co-btn", "fa-clone", "Verdoppeln", async () => { f.zu(); const id = neueNummer(); for (const [b, blob] of await lager!.bilder(e.id)) await lager!.bildSichern(id, b, blob); await lager!.sichern({ ...e, id, name: `${e.name} Kopie`.slice(0, NAME_MAX), am: Date.now() }, (await lager!.liste()).find((x) => x.entwurf.id === e.id)?.kachel ?? null); void entwuerfe(); }),
        taste("co-btn danger", "fa-trash", "Löschen", async () => {
          if (!(await w.showDialog?.({ icon: "fa-trash", title: "Entwurf löschen?", message: `„${e.name}“ ist danach weg. Was du schon hochgeladen oder ins Spiel gelegt hast, bleibt.`, confirmText: "Löschen", cancelText: "Behalten", danger: true }))) return;
          f.zu();
          await lager!.loeschen(e.id);
          void entwuerfe();
        }));
      const taten = el("div", "gsra-dialog-actions");
      taten.append(knopf("Abbrechen", "secondary", f.zu), knopf("Speichern", "primary", async () => { const n = name.value.trim(); f.zu(); if (n && n !== e.name) { await lager!.sichern({ ...e, name: n }); void entwuerfe(); } }));
      f.box.append(name, knoepfe, taten);
      name.focus();
    };
    void entwuerfe();
  }
  huelle.addEventListener("keydown", (e) => {
    if (e.key === "Tab") { // Tastatur bleibt im Fenster
      const alle = [...huelle.querySelectorAll<HTMLElement>("button, input, select, a[href], [tabindex='0']")].filter((x) => x.offsetParent !== null && !(x as HTMLButtonElement).disabled), [erstes, letztes] = [alle[0], alle[alle.length - 1]];
      if (e.shiftKey ? document.activeElement === erstes : document.activeElement === letztes) { e.preventDefault(); (e.shiftKey ? letztes : erstes)?.focus(); }
    } else if (e.key === "Escape" && !editor && !e.defaultPrevented) schliessen();
  });
  const zuletzt = ich && rueckkehr ? (await lager.liste().catch((): Kurz[] => []))[0]?.entwurf : null;
  if (!offen) return;
  if (zuletzt) void bearbeiten(zuletzt); // gleich weiter, wo die Anmeldung dazwischenkam
  else if (start.design) void anlegen(auto, { design: start.design });
  else void startseite();
}

// =========================================================
// Editor
// =========================================================
type Editor = { schliessen: () => Promise<void> };
type Rahmen = { huelle: HTMLElement; entwurf: Entwurf; lager: Speicher; bilder: Map<string, Blob>; ich: string | null; zurueck: () => void; schliessen: () => void };

function editorBauen({ huelle, entwurf: anfang, lager, bilder, ich, zurueck: zurueckZurAuswahl, schliessen: fensterZu }: Rahmen): Editor {
  let entwurf = anfang, auswahl: string | null = null, tafel: Tafel = "stil", tot = false, teile: Teil[] = [], geste = "";
  const alt: Entwurf[] = [], vor: Entwurf[] = [];

  // ---------- Malen: höchstens einmal je Bild ----------
  let plan: Kasten[] | null | undefined, ruf = 0;
  const m: Maler = maler(() => planen(null), (f) => { f.className = "ws-umrisse"; innen.lage.querySelector(".ws-umrisse")?.remove(); innen.lage.insertBefore(f, namen); });
  const planen = (b: Kasten[] | null) => {
    if (tot) return;
    plan = b === null || plan === null ? null : [...(plan ?? []), ...b];
    if (!ruf) ruf = requestAnimationFrame(malen);
  };
  const malen = () => {
    ruf = 0;
    const b = plan && zusammenfassen(plan), schnell = geste !== "" && !b;
    plan = undefined;
    m.malen(entwurf, b ?? null, schnell);
    ansicht.gemalt(schnell, b ?? undefined);
    g.neu();
  };

  // ---------- Ändern, Rückgängig, Speichern ----------
  const uebernehmen = (neu: Entwurf) => {
    const b = geaendert(entwurf, neu);
    entwurf = { ...neu, am: Date.now() };
    if (b === null || b.length) planen(b);
    sichernBald();
    knoepfe();
  };
  /** art: Schritte mit derselben Bezeichnung (Ziehen, Tippen, Regler) sind zusammen ein Schritt für Rückgängig */
  const setzen = (neu: Entwurf, art = "") => {
    if (!art || art !== geste) { alt.push(entwurf); if (alt.length > 100) alt.shift(); }
    geste = art;
    vor.length = 0;
    uebernehmen(neu);
  };
  const gesteEnde = () => { if (!geste) return; const grob = geste !== "zug" && geste !== "pfeile"; geste = ""; if (grob) planen(null); ebenenNeu(); };
  const springen = (von: Entwurf[], nach: Entwurf[]) => {
    gesteEnde();
    const ziel = von.pop();
    if (!ziel) return;
    nach.push(entwurf);
    uebernehmen({ ...ziel, name: entwurf.name });
    if (auswahl && !entwurf.ebenen.some((e) => e.id === auswahl)) auswahl = null;
    if (tafel === "auswahl" && !auswahl) tafel = "ebenen";
    tafelZeigen();
  };
  let uhr = 0, ungesichert = false;
  const sichernBald = () => { ungesichert = true; stand.textContent = ""; window.clearTimeout(uhr); uhr = window.setTimeout(() => void sichern(), 500); };
  const sichern = async (bild?: Blob | null) => {
    window.clearTimeout(uhr);
    if (!ungesichert && bild === undefined) return;
    ungesichert = false;
    try { await lager.sichern(entwurf, bild); if (!tot && lager.bleibt) stand.replaceChildren(symbol("fa-check"), " Gespeichert"); }
    catch { if (!tot) { ungesichert = true; stand.textContent = "Nicht gespeichert"; toast("Der Entwurf ließ sich nicht speichern. Vielleicht ist der Speicher auf deinem Gerät voll.", "error"); } }
  };
  // Beim Wechseln der Seite oder App: sofort sichern, danach noch das kleine Bild für „Deine Entwürfe“
  const beimGehen = () => { if (document.visibilityState !== "hidden" || !alt.length) return; void sichern(); void innen.buehne()?.foto(320, 160, { neutral: true }).then((b) => { if (!tot) void sichern(b); }).catch(() => {}); };
  document.addEventListener("visibilitychange", beimGehen);
  window.addEventListener("pagehide", beimGehen);

  const ebene = (id = auswahl) => entwurf.ebenen.find((e) => e.id === id) ?? null;
  const aendern = <T extends Ebene>(id: string, teil: Partial<T>, art = "") => setzen({ ...entwurf, ebenen: entwurf.ebenen.map((e) => (e.id === id ? ({ ...e, ...teil } as Ebene) : e)) }, art);
  const waehlen = (id: string | null, zeigen = true) => {
    if (geste && geste !== "zug") gesteEnde();
    auswahl = id;
    if (id) { g.zielen(null); schnellZu(); if (zeigen) tafel = "auswahl"; } else if (tafel === "auswahl") tafel = "ebenen";
    tafelZeigen();
    g.neu();
  };
  const loeschen = (id: string) => { setzen({ ...entwurf, ebenen: entwurf.ebenen.filter((e) => e.id !== id) }); if (auswahl === id) waehlen(null); else tafelZeigen(); };
  const verdoppeln = (id: string) => {
    const i = entwurf.ebenen.findIndex((e) => e.id === id), e = entwurf.ebenen[i];
    if (!e || e.art === "gsra" || voll()) return;
    const neu = { ...e, id: neueNummer(), fest: false, ...(hatLage(e) && { x: e.x + 40, y: e.y + 40 }) } as Ebene;
    setzen({ ...entwurf, ebenen: [...entwurf.ebenen.slice(0, i + 1), neu, ...entwurf.ebenen.slice(i + 1)] });
    waehlen(neu.id);
  };
  const umordnen = (id: string, nach: number) => {
    const e = ebene(id), rest = entwurf.ebenen.filter((x) => x.id !== id), i = Math.min(rest.length, Math.max(0, nach));
    if (!e || entwurf.ebenen.indexOf(e) === i) return;
    setzen({ ...entwurf, ebenen: [...rest.slice(0, i), e, ...rest.slice(i)] });
  };
  const voll = () => { if (entwurf.ebenen.length < EBENEN_MAX) return false; toast("Mehr Ebenen gehen nicht. Lösche eine, die du nicht mehr brauchst.", "info"); return true; };
  /** Schriftrahmen passt sich dem Text an, die Höhe bleibt */
  const textBreite = (e: TextEbene): number => { const s = schriftFuer(e); return Math.min(4096, Math.max(16, (e.h * s.b) / s.h)); };

  // ---------- Neue Elemente ----------
  type Neu = Omit<FormEbene, keyof Lage | "id" | "an" | "fest" | "deck" | "name"> | Omit<TextEbene, keyof Lage | "id" | "an" | "fest" | "deck" | "name"> | Omit<BildEbene, keyof Lage | "id" | "an" | "fest" | "deck" | "name">;
  let probe: CanvasRenderingContext2D | null = null;
  /** Akzentfarbe, wenn sie sich hier überall gut abhebt; sonst die Farbe, die am besten zu lesen ist. Auf buntem Untergrund dazu ein Rand */
  const abheben = (x: number, y: number, weit: number): { farbe: Farbe; rand: Farbe | null } => {
    probe ??= Object.assign(el("canvas"), { width: 6, height: 6 }).getContext("2d", { willReadFrequently: true })!;
    probe.imageSmoothingQuality = "high";
    probe.drawImage(m.flaeche, x - weit / 2, y - weit / 2, weit, weit, 0, 0, 6, 6);
    const d = probe.getImageData(0, 0, 6, 6).data, hell = (r: number, gr: number, b: number) => { const l = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * l(r) + 0.7152 * l(gr) + 0.0722 * l(b); };
    const von = (f: string) => { const n = parseInt(f.slice(1), 16); return hell(n >> 16, (n >> 8) & 255, n & 255); }, kontrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    // Zählt, wie gut es an den schwierigen Stellen zu lesen ist: das schlechteste Achtel des Untergrunds
    const grund = Array.from({ length: 36 }, (_, i) => hell(d[i * 4], d[i * 4 + 1], d[i * 4 + 2])), lesbar = (f: string) => grund.map((g) => kontrast(von(f), g)).sort((a, b) => a - b)[4];
    const alle = ([...(["3", "2", "1"] as const), "#ffffff", "#0a0f1e"] as Farbe[]).map((f) => [f, lesbar(farbwert(f, entwurf.farben))] as const), beste = alle[0][1] >= 2.4 ? alle[0] : (alle.slice(0, 3).filter((a) => a[1] >= 2.4)[0] ?? [...alle].sort((a, b) => b[1] - a[1])[0]);
    if (beste[1] >= 2.4) return { farbe: beste[0], rand: null };
    const farbe: Farbe = "3", l = von(farbwert(farbe, entwurf.farben)), rand = (["2", "1", "#0a0f1e", "#ffffff"] as Farbe[]).find((f) => kontrast(l, von(farbwert(f, entwurf.farben))) >= 4) ?? (l > 0.3 ? "#0a0f1e" : "#ffffff");
    return { farbe, rand };
  };
  const anSeite = (t: Teil) => /Seite/.test(t.text);
  /** anteil: Breite im Bild der 3D-Ansicht */
  const einsetzen = (neu: Neu, verhaeltnis: number, anteil: number) => {
    if (voll()) return;
    const lang0 = (je: number) => Math.min(820, Math.max(90, je ? innen.raum.clientWidth * anteil * je : anteil * 1500)), masse = (je: number): [number, number] => { const b = verhaeltnis >= 1 ? lang0(je) : lang0(je) * Math.max(0.3, verhaeltnis); return [b, b / verhaeltnis]; };
    // Im Bild ist nichts mehr frei: auf ein anderes Teil des Autos, das noch leer ist, und das Auto dorthin drehen
    const p = g.platz(masse), ziel = g.ziel(), leer = teile.filter((t) => !treffer(entwurf.auto, entwurf.ebenen, t.x, t.y, 70)), anderswo = p || ziel ? null : (leer.find((t) => nummernOrte(entwurf.auto).every(([x, y]) => Math.hypot(x - t.x, y - t.y) > 170)) ?? leer[0] ?? null), nah = anderswo ?? (ziel && teile.length ? teile.reduce((a, b) => (Math.hypot(a.x - ziel.x, a.y - ziel.y) < Math.hypot(b.x - ziel.x, b.y - ziel.y) ? a : b)) : teile[0]);
    const ort = p ?? { x: ziel?.x ?? nah?.x ?? 1024, y: ziel?.y ?? nah?.y ?? 1024, dreh: nah?.dreh ?? 0, je: 0, seite: nah ? anSeite(nah) : false }, f = p?.passt ?? 1, [b, h] = masse(ort.je).map((x) => x * f), s = spiegelMatrix(entwurf.auto, ort, true);
    const e = { id: neueNummer(), name: "", an: true, fest: false, deck: 1, x: ort.x, y: ort.y, b, h, dreh: ort.dreh, um: false, spiegeln: ort.seite && Math.hypot(s[4] - ort.x, s[5] - ort.y) > b * 0.9, ...neu } as LageEbene;
    if ("farbe" in e) {
      const { farbe, rand } = abheben(ort.x, ort.y, Math.min(b, h * 2));
      e.farbe = farbe;
      if (e.art === "text" && rand) { e.rand = 0.6; e.randFarbe = rand; }
    }
    setzen({ ...entwurf, ebenen: [...entwurf.ebenen, e] });
    g.zielen(null);
    waehlen(e.id);
    if (anderswo) { innen.buehne()?.markieren(anderswo, true); innen.buehne()?.markieren(null); }
    tippWeg();
  };
  const textEinsetzen = (text: string) => { const neu = { art: "text" as const, text, schrift: "renn" as const, schraeg: true, farbe: "3" as Farbe, rand: 0, randFarbe: "1" as Farbe }, s = schriftFuer(neu); einsetzen(neu, s.b / s.h, Math.min(0.34, 0.1 + text.length * 0.022)); };
  const bildEinsetzen = async (art: BildEbene["art"], bild: string) => { const v = await m.verhaeltnis({ art, bild }); if (!tot) einsetzen({ art, bild }, v, art === "sticker" ? 0.11 : 0.17); };
  const eigenesBild = async (datei: File) => {
    const benutzt = new Set(entwurf.ebenen.flatMap((e) => (e.art === "bild" ? [e.bild] : [])));
    if (benutzt.size >= BILDER_MAX) { toast("Mehr eigene Bilder passen nicht in einen Entwurf. Lösche eins, das du nicht mehr brauchst.", "info"); return; }
    try {
      const { bild, blob } = await bildAufbereiten(datei), id = neueNummer();
      await lager.bildSichern(entwurf.id, id, blob);
      if (tot) return;
      bilder.set(id, blob);
      m.bild(id, bild);
      await bildEinsetzen("bild", id);
    } catch (e) { toast((e as Error).message || "Dieses Bild ließ sich nicht verarbeiten.", "error"); }
  };
  const bildWaehlen = () => { const f = el("input"); f.type = "file"; f.accept = "image/png,image/jpeg,image/webp"; f.addEventListener("change", () => { if (f.files?.[0]) void eigenesBild(f.files[0]); }); f.click(); };

  // ---------- Ansicht ----------
  const g = griffeBauen({
    stand: () => ({ entwurf, auswahl }), waehlen,
    lage: (id, teil, art) => { if (art === "tausch") { entwurf = { ...entwurf, ebenen: entwurf.ebenen.map((e) => (e.id === id ? ({ ...e, ...teil } as Ebene) : e)) }; return; } aendern<LageEbene>(id, teil, art); werteNeu(); },
    fertig: gesteEnde, bearbeiten: (id) => { waehlen(id); feld.querySelector<HTMLElement>(".ws-text, input")?.focus(); },
    frei: (wo, s) => { waehlen(null, false); g.zielen(s); schnellAuf(wo, s); },
  });
  const ansicht: Betrachter = betrachter({ sofort: true, ganz: true, ansicht: "beides", werkstatt: { flaeche: m.flaeche, ...g.griffe, bereit: (ok) => void geometrie(ok) } });
  const innen = ansicht.innen;
  let karteDa = false;
  const geometrie = async (ok: boolean) => {
    if (karteDa || tot) return;
    karteDa = true;
    try {
      const roh = ok ? innen.buehne()?.dreiecke() : null, ecken = roh ?? (await (await import("./lack-3d")).lackDreiecke(entwurf.auto));
      if (tot) return;
      const karte = karteBauen(ecken);
      teile = teileFinden(karte, entwurf.auto === "f4" || entwurf.auto === "ray");
      m.karte(entwurf.auto, karte);
      planen(null);
      namen.replaceChildren(...teile.map((t) => { const n = el("span", "", t.text); n.style.left = `${(t.x / 2048) * 100}%`; n.style.top = `${(t.y / 2048) * 100}%`; return n; }));
    } catch { karteDa = false; } // ohne Verbindung: beim nächsten Versuch
  };
  const namen = el("div", "ws-namen");
  namen.setAttribute("aria-hidden", "true");
  innen.lage.append(namen);
  g.verbinden(innen);

  // Kurzes Menü an der angeklickten Stelle
  const schnell = el("div", "ws-schnell");
  schnell.hidden = true;
  schnell.setAttribute("role", "group");
  schnell.setAttribute("aria-label", "Hier einsetzen");
  for (const [t, icon, text] of [["text", "fa-font", "Text"], ["form", "fa-shapes", "Form"], ["logo", "fa-image", "Logo"]] as const) schnell.append(taste("", icon, text, () => { schnellZu(); tafelAuf(t); feld.querySelector<HTMLElement>("input, .ws-form")?.focus(); }));
  const schnellZu = () => { schnell.hidden = true; };
  const schnellAuf = (wo: "auto" | "blatt", s: { x: number; y: number }) => {
    const f = (wo === "auto" ? innen.raum : innen.blatt).getBoundingClientRect(), b = buehne.getBoundingClientRect(), l = innen.lage.getBoundingClientRect(), a = wo === "auto" ? innen.buehne()?.aufBild(s) : { x: l.left - f.left + (s.x / 2048) * l.width, y: l.top - f.top + (s.y / 2048) * l.height };
    if (!a) return;
    schnell.hidden = false;
    const breit = schnell.offsetWidth, x = Math.min(b.width - breit - 8, Math.max(8, f.left - b.left + a.x - breit / 2)), y = f.top - b.top + a.y - 62;
    schnell.style.left = `${x}px`;
    schnell.style.top = `${y < 8 ? y + 84 : y}px`;
  };

  // ---------- Kopfzeile ----------
  const kopf = el("div", "ws-kopf"), name = el("input", "ws-name"), stand = el("span", "ws-stand");
  name.type = "text";
  name.maxLength = NAME_MAX;
  name.value = entwurf.name;
  name.setAttribute("aria-label", "Name der Lackierung");
  name.autocomplete = "off";
  name.addEventListener("input", () => { entwurf = { ...entwurf, name: name.value.trim() || "Meine Lackierung", am: Date.now() }; sichernBald(); });
  const zurueckKnopf = taste("ws-icon", "fa-rotate-left", "Rückgängig (Strg + Z)", () => springen(alt, vor), true), vorKnopf = taste("ws-icon", "fa-rotate-right", "Wiederholen (Strg + Y)", () => springen(vor, alt), true);
  const knoepfe = () => { zurueckKnopf.disabled = !alt.length; vorKnopf.disabled = !vor.length; };
  kopf.append(taste("ws-icon", "fa-arrow-left", "Zu deinen Entwürfen", zurueckZurAuswahl, true), name, el("span", "ws-auto", PLAENE[entwurf.auto].name), stand, zurueckKnopf, vorKnopf, taste("gsra-dialog-btn primary ws-fertig", "", "Fertig", () => void fertig()), taste("ws-icon", "fa-xmark", "Schließen", fensterZu, true));

  // ---------- Tafel ----------
  const feld = el("div", "ws-tafel"), reiter = el("div", "ws-reiter"), buehne = el("div", "ws-buehne");
  reiter.setAttribute("role", "group");
  reiter.setAttribute("aria-label", "Werkzeuge");
  reiter.append(...REITER.map(([t, text, icon]) => { const b = taste("", icon, text, () => { if (tafel === t && schmal()) huelle.classList.toggle("ws-klein"); /* noch einmal tippen: mehr Platz fürs Auto */ else tafelAuf(t); }); b.dataset.tafel = t; return b; }));
  const tafelAuf = (t: Tafel) => { gesteEnde(); if (t !== "auswahl" && t !== "ebenen") { auswahl = null; g.neu(); } tafel = t; huelle.classList.remove("ws-klein"); tafelZeigen(); };
  const heimat = (): Tafel => { const e = ebene(); return tafel !== "auswahl" || !e ? tafel : e.art === "text" ? "text" : e.art === "form" ? "form" : e.art === "farbe" || e.art === "muster" || e.art === "gsra" ? "ebenen" : "logo"; };
  const tafelZeigen = () => {
    const h = heimat();
    reiter.querySelectorAll<HTMLElement>("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tafel === h)));
    const oben = feld.dataset.tafel === tafel ? feld.scrollTop : 0;
    feld.dataset.tafel = tafel;
    feld.replaceChildren(...{ stil: stilTafel, text: textTafel, form: formTafel, logo: logoTafel, ebenen: ebenenTafel, auswahl: auswahlTafel }[tafel]());
    feld.scrollTop = oben;
    knoepfe();
  };
  const ebenenNeu = () => { if (tafel === "ebenen") tafelZeigen(); else if (tafel === "auswahl") werteNeu(); };

  // Drei Farben und das Grundmuster
  const farbFeld = (titel: string, wert: string, tun: (f: string) => void) => {
    const l = el("label", "ws-farbfeld"), f = el("input"), t = el("span", "", titel);
    f.type = "color";
    f.value = wert;
    l.style.setProperty("--farbe", wert);
    f.addEventListener("input", () => { l.style.setProperty("--farbe", f.value); tun(f.value.toLowerCase()); });
    f.addEventListener("change", gesteEnde);
    l.append(f, t);
    return l;
  };
  const grundmuster = () => entwurf.ebenen.find((e): e is MusterEbene => e.art === "muster") ?? null;
  const musterRegler = (e: MusterEbene) => {
    const wert = (k: keyof MusterEbene["werte"], v: number) => { const jetzt = ebene(e.id) as MusterEbene | null; if (jetzt) aendern<MusterEbene>(e.id, { werte: { ...jetzt.werte, [k]: v } }, `muster-${k}`); }, plus = (v: number) => (v > 0 ? `+${Math.round(v * 100)}` : String(Math.round(v * 100)));
    const wuerfel = MUSTER.find((x) => x.id === e.muster)?.wuerfeln || e.muster === "welle" ? taste("co-btn ws-wuerfel", "fa-dice", "Neu würfeln", () => { aendern<MusterEbene>(e.id, { werte: { ...(ebene(e.id) as MusterEbene).werte, wurf: 1 + Math.floor(Math.random() * 9998) } }); }) : null;
    return [regler("Größe", 0.4, 2.5, 0.05, e.werte.groesse, prozent, (v) => wert("groesse", v), gesteEnde), regler("Neigung", -1, 1, 0.02, e.werte.neigung, plus, (v) => wert("neigung", v), gesteEnde), regler("Position", -1, 1, 0.02, e.werte.lage, plus, (v) => wert("lage", v), gesteEnde), wuerfel];
  };
  const musterWahl = (an: MusterArt | null, tun: (a: MusterArt | null) => void, ohne = true) => { const k = el("div", "ws-kacheln"); k.append(...(ohne ? [kachel(kachelBild(entwurf.auto, "leer"), "Ohne", an === null, () => tun(null))] : []), ...MUSTER.map((x) => kachel(kachelBild(entwurf.auto, x.id), x.name, an === x.id, () => tun(x.id)))); return k; };
  function stilTafel(): HTMLElement[] {
    const farben = el("div", "ws-farben"), paletten = el("div", "ws-paletten"), muster = grundmuster();
    const gleich = (p: Farben) => p.every((f, i) => f === entwurf.farben[i]);
    farben.append(...(["Haupt", "Zweit", "Akzent"] as const).map((t, i) => farbFeld(t, entwurf.farben[i], (f) => { setzen({ ...entwurf, farben: entwurf.farben.map((x, k) => (k === i ? f : x)) as Farben }, `farbe-${i}`); [...paletten.children].forEach((b, k) => { const an = gleich(PALETTEN[k][1]); b.classList.toggle("an", an); b.setAttribute("aria-pressed", String(an)); }); })));
    farben.append(taste("ws-icon", "fa-arrows-rotate", "Farben tauschen", () => { const [a, b, c] = entwurf.farben; setzen({ ...entwurf, farben: [b, c, a] }); tafelZeigen(); }, true));
    paletten.append(...PALETTEN.map(([n, p]) => { const b = el("button", `ws-palette${gleich(p) ? " an" : ""}`); b.type = "button"; b.title = n; b.setAttribute("aria-label", `Farben ${n}`); b.setAttribute("aria-pressed", String(gleich(p))); b.append(...p.map((f) => { const s = el("i"); s.style.background = f; return s; })); b.addEventListener("click", () => { setzen({ ...entwurf, farben: [...p] }); tafelZeigen(); }); return b; }));
    const waehle = (a: MusterArt | null) => {
      if (!a) { if (muster) setzen({ ...entwurf, ebenen: entwurf.ebenen.filter((e) => e !== muster && e.id !== muster.id) }); }
      else if (muster) aendern<MusterEbene>(muster.id, { muster: a, werte: { ...WERTE }, an: true });
      else if (!voll()) { const unten = entwurf.ebenen.findIndex((e) => e.art !== "gsra" && e.art !== "farbe"), i = unten < 0 ? entwurf.ebenen.length : unten; setzen({ ...entwurf, ebenen: [...entwurf.ebenen.slice(0, i), { id: neueNummer(), name: "", an: true, fest: false, deck: 1, art: "muster", muster: a, werte: { ...WERTE } }, ...entwurf.ebenen.slice(i)] }); }
      tafelZeigen();
    };
    // Ein GSRA-Design deckt das ganze Auto ab: Ohne Muster wirken die Farben erst bei neuen Texten und Formen
    const deckt = !muster && entwurf.ebenen.some((e) => e.art === "gsra" && e.an);
    return [gruppe("Farben", farben, paletten, deckt ? el("p", "ws-hinweis", "Das GSRA-Design behält seine Farben. Wähl ein Muster, dann siehst du deine darauf.") : null), gruppe("Muster", musterWahl(muster?.muster ?? null, waehle)), ...(muster ? [gruppe("Muster anpassen", ...musterRegler(muster))] : [])];
  }

  const zielHinweis = () => (g.ziel() ? el("p", "ws-hinweis", "Kommt an die Stelle, die du angeklickt hast.") : null);
  function textTafel(): HTMLElement[] {
    const zeile = el("form", "ws-zeile"), f = textFeld("Dein Name, Team, Spruch …", TEXT_MAX);
    zeile.append(f, taste("gsra-dialog-btn primary", "", "Einsetzen", () => zeile.requestSubmit()));
    zeile.addEventListener("submit", (e) => { e.preventDefault(); if (f.value.trim()) textEinsetzen(f.value.trim()); else { f.classList.add("invalid"); f.focus(); } });
    return [gruppe("Text", zielHinweis(), zeile, vorhandene((e) => e.art === "text"))];
  }
  function formTafel(): HTMLElement[] {
    const reihe = el("div", "ws-formen");
    reihe.append(...FORMEN.map(([f, text]) => taste("ws-form", FORM_ICONS[f], text, () => einsetzen({ art: "form", form: f, farbe: "3" }, f === "streifen" ? 6 : f === "pfeil" || f === "rechteck" ? 1.8 : f === "blitz" ? 0.62 : 1, f === "streifen" ? 0.3 : f === "blitz" ? 0.13 : 0.12))));
    return [gruppe("Form einsetzen", zielHinweis(), reihe, vorhandene((e) => e.art === "form"))];
  }
  function logoTafel(): HTMLElement[] {
    const eigenes = taste("ws-ablage", "fa-cloud-arrow-up", "Eigenes Logo oder Bild", bildWaehlen);
    eigenes.append(el("small", "", "PNG, JPG oder WebP bis 10 MB. Am schönsten als PNG ohne Hintergrund."));
    const sticker = el("div", "ws-sticker"), logo = el("button", "ws-form ws-logo"), bild = el("img");
    logo.type = "button";
    bild.src = "/GSRA_Logo_ohne Hintergrund.png";
    bild.alt = "GSRA-Logo";
    logo.append(bild);
    logo.addEventListener("click", () => void bildEinsetzen("logo", ""));
    sticker.append(...GSRA_STICKER.map(({ id, titel }) => { const b = el("button", "ws-form"), i = el("img"); b.type = "button"; b.title = titel; i.alt = titel; i.loading = "lazy"; i.src = gsraStickerBild(id) ?? ""; b.append(i); b.addEventListener("click", () => void bildEinsetzen("sticker", id)); return b; }));
    return [gruppe("Logo einsetzen", zielHinweis(), eigenes, logo), gruppe("Sticker", sticker), vorhandene((e) => e.art === "bild" || e.art === "logo" || e.art === "sticker")].filter((x) => x !== null);
  }
  /** Schon eingesetzte Elemente dieser Art zum Antippen */
  const vorhandene = (welche: (e: Ebene) => boolean) => {
    const da = entwurf.ebenen.filter(welche).reverse();
    if (!da.length) return null;
    const k = el("div", "ws-vorhanden");
    k.append(el("h4", "", "Schon auf dem Auto"), ...da.map((e) => taste("ws-vorhandenes", "fa-pen", ebenenName(e), () => waehlen(e.id))));
    return k;
  };

  // Gewählte Ebene
  let werteNeu: () => void = () => {};
  const farbWahl = (titel: string, wert: Farbe, tun: (f: Farbe, art?: string) => void) => {
    const z = el("div", "ws-farbwahl"), knopfe = (["1", "2", "3"] as const).map((f, i) => { const b = el("button", `ws-farbe${wert === f ? " an" : ""}`); b.type = "button"; b.title = b.ariaLabel = `${titel}: ${["Hauptfarbe", "Zweitfarbe", "Akzentfarbe"][i]}`; b.setAttribute("aria-pressed", String(wert === f)); b.style.setProperty("--farbe", entwurf.farben[i]); b.addEventListener("click", () => { tun(f); tafelZeigen(); }); return b; });
    const eigene = farbFeld("Eigene", wert.startsWith("#") ? wert : farbwert(wert, entwurf.farben), (f) => { knopfe.forEach((b) => b.classList.remove("an")); eigene.classList.add("an"); tun(f as Farbe, `farbe-${titel}`); });
    eigene.classList.toggle("an", wert.startsWith("#"));
    z.append(el("span", "ws-farbname", titel), ...knopfe, eigene);
    return z;
  };
  const schalterZeile = (text: string, klein: string, an: boolean, tun: (an: boolean) => void) => { const l = el("label", "gr-schalter"), f = el("input"), t = el("span", "gr-schalter-text"); f.type = "checkbox"; f.checked = an; f.addEventListener("change", () => tun(f.checked)); t.append(el("strong", "", text)); if (klein) t.append(el("small", "", klein)); l.append(t, f, el("span", "gr-regler")); return l; };
  function auswahlTafel(): HTMLElement[] {
    const e = ebene();
    werteNeu = () => {};
    if (!e) return ebenenTafel();
    const id = e.id, jetzt = () => ebene(id) as LageEbene, oben = el("div", "ws-auswahl-kopf"), h = heimat();
    oben.append(taste("ws-icon klein", "fa-chevron-left", `Zurück zu ${REITER.find((r) => r[0] === h)![1]}`, () => { waehlen(null); tafelAuf(h); }, true), el("strong", "", ebenenName(e)), ...(e.art === "gsra" ? [] : [taste("ws-icon klein", "fa-clone", "Verdoppeln (Strg + D)", () => verdoppeln(id), true)]), taste("ws-icon klein weg", "fa-trash", "Löschen (Entf)", () => loeschen(id), true));
    const aus: HTMLElement[] = [oben];
    if (e.art === "text") {
      const f = textFeld("Text", TEXT_MAX, e.text), schrift = el("div", "ws-schriften");
      f.classList.add("ws-text");
      const neu = (teil: Partial<TextEbene>, art = "") => { const n = { ...(jetzt() as TextEbene), ...teil }; aendern<TextEbene>(id, { ...teil, b: textBreite(n) }, art); };
      f.addEventListener("input", () => { neu({ text: f.value }, "text"); oben.querySelector("strong")!.textContent = f.value.trim() || "Text"; });
      f.addEventListener("change", gesteEnde);
      schrift.append(...SCHRIFTEN.map(([s, text]) => { const b = taste(`ws-schrift ${s}${e.schrift === s ? " an" : ""}`, "", text, () => { neu({ schrift: s }); tafelZeigen(); }); b.setAttribute("aria-pressed", String(e.schrift === s)); return b; }));
      aus.push(gruppe("", f, schrift, schalterZeile("Schräg", "", e.schraeg, (an) => neu({ schraeg: an }))), gruppe("Farbe", farbWahl("Schrift", e.farbe, (x, art) => aendern<TextEbene>(id, { farbe: x }, art)), regler("Rand", 0, 1, 0.05, e.rand, (v) => (v ? prozent(v) : "aus"), (v) => aendern<TextEbene>(id, { rand: v }, "rand"), () => { gesteEnde(); tafelZeigen(); }), e.rand ? farbWahl("Rand", e.randFarbe, (x, art) => aendern<TextEbene>(id, { randFarbe: x }, art)) : null));
    }
    if (e.art === "form" || e.art === "farbe") aus.push(gruppe("Farbe", farbWahl("Farbe", e.farbe, (x, art) => aendern<FormEbene>(id, { farbe: x }, art))));
    if (e.art === "muster") aus.push(gruppe("Muster", musterWahl(e.muster, (a) => { if (a) { aendern<MusterEbene>(id, { muster: a, werte: { ...WERTE } }); tafelZeigen(); } }, false)), gruppe("Anpassen", ...musterRegler(e)));
    if (hatLage(e)) {
      const mitte = (s: LageEbene, f: number) => ({ b: s.b * f, h: s.h * f });
      let von = e;
      const gross = regler("Größe", -1, 1, 0.01, 0, () => "", (v) => aendern<LageEbene>(id, mitte(von, Math.min(4096 / Math.max(von.b, von.h), Math.max(16 / Math.min(von.b, von.h), 4 ** v))), "groesse"), () => { gesteEnde(); von = jetzt(); (gross.querySelector("input") as HTMLInputElement).value = "0"; });
      const dreh = regler("Drehen", -180, 180, 1, Math.round(e.dreh), (v) => `${Math.round(v)}°`, (v) => aendern<LageEbene>(id, { dreh: Math.abs(v % 90) < 4 || Math.abs(v % 90) > 86 ? winkel(Math.round(v / 90) * 90) : v }, "drehen"), gesteEnde);
      werteNeu = () => { const x = jetzt(), r = dreh.querySelector("input")!; if (!x || document.activeElement === r) return; r.value = String(Math.round(x.dreh)); dreh.querySelector("output")!.textContent = `${Math.round(x.dreh)}°`; von = x; };
      const platz = el("div", "ws-plaetze");
      platz.append(...teile.map((t) => taste("ws-platz", "", t.text, () => { const s = spiegelMatrix(entwurf.auto, t, true), x = jetzt(); aendern<LageEbene>(id, { x: t.x, y: t.y, dreh: t.dreh, spiegeln: x.spiegeln && anSeite(t) && Math.hypot(s[4] - t.x, s[5] - t.y) > x.b * 0.6 }); innen.buehne()?.markieren(t, true); innen.buehne()?.markieren(null); tafelZeigen(); })));
      aus.push(gruppe("", schalterZeile("Auf der anderen Seite spiegeln", e.art === "form" ? "" : "Bleibt dort lesbar", e.spiegeln, (an) => aendern<LageEbene>(id, { spiegeln: an }))), gruppe("Größe und Drehung", gross, dreh), ...(teile.length ? [gruppe("Wohin?", platz)] : []));
    }
    const reihen = el("div", "ws-reihe"), i = entwurf.ebenen.indexOf(e);
    reihen.append(taste("co-btn", "fa-arrow-up", "Nach vorn", () => { umordnen(id, entwurf.ebenen.findIndex((x) => x.id === id) + 1); tafelZeigen(); }), taste("co-btn", "fa-arrow-down", "Nach hinten", () => { umordnen(id, entwurf.ebenen.findIndex((x) => x.id === id) - 1); tafelZeigen(); }));
    (reihen.children[0] as HTMLButtonElement).disabled = i === entwurf.ebenen.length - 1;
    (reihen.children[1] as HTMLButtonElement).disabled = i === 0;
    if (hatLage(e) && e.art !== "text") reihen.append(taste("co-btn", "fa-right-left", "Umdrehen", () => aendern<LageEbene>(id, { um: !jetzt().um })));
    aus.push(gruppe("", regler("Deckkraft", 0.05, 1, 0.05, e.deck, prozent, (v) => aendern(id, { deck: v }, "deck"), gesteEnde), e.art === "gsra" ? null : reihen));
    if (e.fest && hatLage(e)) aus.splice(1, 0, el("p", "ws-hinweis", "Diese Ebene ist gesperrt. Zum Verschieben entsperrst du sie unter „Ebenen“."));
    return aus;
  }

  // Ebenenliste: oben liegt vorn
  function ebenenTafel(): HTMLElement[] {
    const liste = el("ol", "ws-ebenen"), oben = [...entwurf.ebenen].reverse();
    liste.append(...oben.map((e) => {
      const z = el("li", `ws-ebene${e.id === auswahl ? " an" : ""}${e.an ? "" : " aus"}`), griff = taste("ws-zieh", "fa-grip-vertical", `${ebenenName(e)} verschieben (Pfeiltasten hoch und runter)`, () => {}, true), auge = taste("ws-icon klein", e.an ? "fa-eye" : "fa-eye-slash", e.an ? "Ausblenden" : "Einblenden", () => { aendern(e.id, { an: !e.an }); tafelZeigen(); }, true), schloss = taste("ws-icon klein", e.fest ? "fa-lock" : "fa-lock-open", e.fest ? "Entsperren" : "Sperren", () => { aendern(e.id, { fest: !e.fest }); tafelZeigen(); }, true);
      const wahl = el("button", "ws-ebenenname"), farbe = el("i", `ws-ebenenfarbe ${e.art}`);
      wahl.type = "button";
      wahl.setAttribute("aria-pressed", String(e.id === auswahl));
      if ("farbe" in e) farbe.style.background = farbwert(e.farbe, entwurf.farben);
      else if (e.art === "muster") farbe.style.background = `linear-gradient(135deg, ${entwurf.farben[1]} 50%, ${entwurf.farben[2]} 50%)`;
      else farbe.append(symbol(e.art === "gsra" ? "fa-palette" : "fa-image"));
      wahl.append(farbe, el("span", "", ebenenName(e)));
      wahl.addEventListener("click", () => waehlen(e.id));
      auge.classList.toggle("an", !e.an);
      schloss.classList.toggle("an", e.fest);
      z.append(griff, wahl, auge, schloss);
      z.dataset.id = e.id;
      griff.addEventListener("keydown", (t) => { const d = t.key === "ArrowUp" ? 1 : t.key === "ArrowDown" ? -1 : 0; if (!d) return; t.preventDefault(); t.stopPropagation(); umordnen(e.id, entwurf.ebenen.findIndex((x) => x.id === e.id) + d); tafelZeigen(); feld.querySelector<HTMLElement>(`[data-id="${e.id}"] .ws-zieh`)?.focus(); });
      griff.addEventListener("pointerdown", (p) => ziehen(p, z, liste));
      return z;
    }));
    const grund = el("div", "ws-ebene ws-grund"), neu = el("div", "ws-reihe");
    grund.append(farbFeld("Grundfarbe", entwurf.farben[0], (f) => setzen({ ...entwurf, farben: [f, entwurf.farben[1], entwurf.farben[2]] }, "farbe-0")));
    const dazu = (e: Ebene) => { if (voll()) return; setzen({ ...entwurf, ebenen: [...entwurf.ebenen, e] }); waehlen(e.id); }, basis = () => ({ id: neueNummer(), name: "", an: true, fest: false });
    neu.append(taste("co-btn", "fa-fill-drip", "Farbe", () => dazu({ ...basis(), deck: 0.5, art: "farbe", farbe: "2" })), taste("co-btn", "fa-chess-board", "Muster", () => dazu({ ...basis(), deck: 1, art: "muster", muster: "splitter", werte: { ...WERTE, wurf: 1 + Math.floor(Math.random() * 9998) } })));
    return [gruppe("Ebenen", ...(oben.length ? [liste] : [el("p", "ws-hinweis", "Hier stehen deine Texte, Formen und Logos. Was oben steht, liegt vorn.")]), grund), gruppe("Über alles legen", neu)];
  }
  /** Ebene an der Griffleiste an ihren neuen Platz ziehen */
  const ziehen = (p: PointerEvent, z: HTMLElement, liste: HTMLElement) => {
    if (p.button !== 0) return;
    p.preventDefault();
    const griff = p.currentTarget as HTMLElement, zeilen = [...liste.children] as HTMLElement[], von = zeilen.indexOf(z), hoch = z.offsetHeight + 4;
    let nach = von;
    griff.setPointerCapture(p.pointerId);
    z.classList.add("faehrt");
    const zug = (e: PointerEvent) => {
      const dy = e.clientY - p.clientY;
      nach = Math.min(zeilen.length - 1, Math.max(0, von + Math.round(dy / hoch)));
      z.style.transform = `translateY(${dy}px)`;
      zeilen.forEach((x, i) => { if (x !== z) x.style.transform = i > von && i <= nach ? `translateY(${-hoch}px)` : i < von && i >= nach ? `translateY(${hoch}px)` : ""; });
    };
    const los = () => { griff.removeEventListener("pointermove", zug); umordnen(z.dataset.id!, zeilen.length - 1 - nach); tafelZeigen(); };
    griff.addEventListener("pointermove", zug);
    griff.addEventListener("pointerup", los, { once: true });
    griff.addEventListener("pointercancel", los, { once: true });
  };

  // ---------- Fertig ----------
  const bildSpeichern = async (name: string) => { const b = await ansicht.foto(2400, 1200); if (!b) { toast("Das Bild ließ sich nicht erstellen.", "error"); return; } const url = URL.createObjectURL(b), a = el("a"); a.href = url; a.download = `GSRA-${name.replace(/[^\wäöüÄÖÜß]+/g, "-").replace(/^-|-$/g, "") || "Lackierung"}.jpg`; document.body.append(a); a.click(); a.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 30_000); };
  const fertig = async () => {
    gesteEnde();
    waehlen(null);
    g.zielen(null);
    void sichern();
    const f = fenster("Deine Lackierung ist fertig", "fa-flag-checkered", "ws-dialog ws-fertig-dialog", () => { if (adresse) URL.revokeObjectURL(adresse); }), bild = el("img", "ws-fertig-bild"), taten = el("div", "ws-taten"), wagen = PLAENE[entwurf.auto];
    let adresse = "";
    bild.alt = `${entwurf.name} auf dem ${wagen.name}`;
    bild.hidden = true;
    void ansicht.foto(1200, 600).catch(() => null).then((b) => { if (!b || !f.box.isConnected) return; adresse = URL.createObjectURL(b); bild.src = adresse; bild.hidden = false; });
    const lack: Lack = { id: entwurf.id, titel: entwurf.name, beschreibung: "", auto_ordner: wagen.ordner, auto_name: wagen.name, klasse: autoZuOrdner(wagen.ordner)?.klasse ?? "gt", eigene_nummer: false, kante: 2048, vorschau: "", bilder: [], pfad: "", glanz: null, oeffentlich: false, benutzt: 0, gemerkt: 0, am: "", eigen: true, ich_gemerkt: false, person: { id: "", name: null, bild: null }, gsra: true, malen: () => m.fertig(entwurf) };
    const teilen = async (b: HTMLButtonElement) => {
      if (!ich) { anmelden("Zum Hochladen"); return; }
      b.disabled = true;
      try {
        const flaeche = await m.fertig(entwurf), blob = await new Promise<Blob | null>((ok) => flaeche.toBlob(ok, "image/png"));
        flaeche.width = 1;
        if (!blob) throw new Error("Die Lackierung ließ sich nicht vorbereiten. Versuche es noch einmal.");
        f.zu();
        hochladenFenster({ datei: new File([blob], "werkstatt.png", { type: "image/png" }), ordner: wagen.ordner, titel: entwurf.name, zu: () => { if (!tot) ansicht.wecken(); } });
      } catch (e) { b.disabled = false; toast((e as Error).message, "error"); }
    };
    // Gäste: ausprobieren ja, mitnehmen mit Konto. Der Entwurf zieht nach der Anmeldung mit um
    const anmelden = (wofuer: string) => {
      const d = fenster("Fast geschafft", "fa-palette", "ws-dialog"), k = el("div", "gsra-dialog-actions"), zurLogin = async (neu: boolean) => { await sichern(); await lager.mitnehmen(entwurf.id).catch(() => {}); location.href = `login.html?${neu ? "registrieren=1&" : ""}weiter=${encodeURIComponent("liveries.html?werkstatt=1")}`; };
      k.append(knopf("Anmelden", "secondary", () => void zurLogin(false)), knopf("Kostenlos mitmachen", "primary", () => void zurLogin(true)));
      d.box.append(el("p", "gsra-dialog-text", `${wofuer} brauchst du ein GSRA-Konto. Es ist kostenlos und in einer Minute angelegt. Dein Entwurf bleibt gespeichert.`), k);
    };
    const zeile = (klasse: string, icon: string, text: string, klein: string, tun: (b: HTMLButtonElement) => void) => { const b = taste(klasse, icon, text, tun); b.append(el("small", "", klein)); return b; };
    taten.append(
      zeile("ws-tat haupt", inApp() ? "fa-gamepad" : "fa-download", inApp() ? "Ins Spiel legen" : "Laden", inApp() ? "Liegt sofort auf deinem Auto in iRacing" : "Als Datei für iRacing", (b) => { if (!ich) anmelden("Zum Laden"); else void insSpiel(lack, b); }),
      zeile("ws-tat", "fa-cloud-arrow-up", "Hochladen", "Zu deinen Lackierungen – nur für dich oder für alle", (b) => void teilen(b)),
      zeile("ws-tat", "fa-camera", "Bild speichern", "Dein Auto als Foto", () => void bildSpeichern(entwurf.name)));
    f.box.append(bild, taten);
  };

  // ---------- Tasten ----------
  const tasten = (e: KeyboardEvent) => {
    if (document.querySelector(".gsra-dialog-overlay:not([hidden])")) return; // ein Fenster liegt darüber
    const z = e.target as HTMLElement, tippt = z instanceof HTMLInputElement && z.type !== "range" && z.type !== "checkbox" && z.type !== "color", strg = e.ctrlKey || e.metaKey, t = e.key.toLowerCase(), tu = (was: () => void) => { e.preventDefault(); e.stopPropagation(); was(); };
    if (strg && t === "z" && !tippt) return tu(() => (e.shiftKey ? springen(vor, alt) : springen(alt, vor)));
    if (strg && t === "y" && !tippt) return tu(() => springen(vor, alt));
    if (e.key === "Escape") return tu(() => { if (tippt) z.blur(); else if (!schnell.hidden || g.ziel()) { schnellZu(); g.zielen(null); tafelZeigen(); } else if (auswahl) waehlen(null); });
    if (!auswahl || tippt || strg !== (t === "d")) return;
    if (t === "d") return tu(() => verdoppeln(auswahl!));
    if (e.key === "Delete" || e.key === "Backspace") return tu(() => { if (!ebene()?.fest) loeschen(auswahl!); });
    const [dx, dy] = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key] ?? [0, 0];
    if ((dx || dy) && !(z instanceof HTMLInputElement) && !z.closest(".ws-ebene")) tu(() => g.schritt(auswahl!, dx, dy, e.shiftKey ? 24 : 4));
  };
  const tasteHoch = (e: KeyboardEvent) => { if (e.key.startsWith("Arrow") && geste === "pfeile") gesteEnde(); };
  huelle.addEventListener("keydown", tasten, true);
  huelle.addEventListener("keyup", tasteHoch, true);
  // Bild einfach ins Fenster ziehen
  const ablegen = (e: DragEvent) => { if (![...(e.dataTransfer?.types ?? [])].includes("Files")) return; e.preventDefault(); if (e.type === "drop" && e.dataTransfer?.files[0]) void eigenesBild(e.dataTransfer.files[0]); };
  huelle.addEventListener("dragover", ablegen);
  huelle.addEventListener("drop", ablegen);

  // ---------- Zusammensetzen ----------
  const tipp = el("div", "ws-tipp"), tippWeg = () => { if (!tipp.isConnected) return; tipp.remove(); try { localStorage.setItem("gsra_werkstatt_tipp", "1"); } catch { /* gesperrt */ } };
  tipp.append(symbol("fa-hand-pointer"), el("span", "", "Klick aufs Auto, wo etwas hin soll. Texte und Logos ziehst du danach mit der Maus."), taste("ws-icon klein", "fa-xmark", "Tipp schließen", tippWeg, true));
  if (matchMedia("(pointer: coarse)").matches) tipp.querySelector("span")!.textContent = "Tipp aufs Auto, wo etwas hin soll. Texte und Logos ziehst du danach mit dem Finger.";
  buehne.append(ansicht.feld, schnell);
  let gesehen = false;
  try { gesehen = localStorage.getItem("gsra_werkstatt_tipp") === "1"; } catch { /* gesperrt */ }
  if (!gesehen) buehne.append(tipp);
  huelle.append(kopf, reiter, feld, buehne);
  if (schmal()) ansicht.ansicht("3d");
  tafelZeigen();
  m.malen(entwurf, null);
  ansicht.zeigen({ auto: entwurf.auto, name: entwurf.name, vorlage: async () => m.flaeche });
  for (const [id, blob] of bilder) void createImageBitmap(blob).then((b) => { if (tot) b.close(); else { m.bild(id, b); planen(null); } }, () => {});
  name.blur();

  return {
    async schliessen() {
      if (tot) return;
      gesteEnde();
      auswahl = null;
      g.zielen(null);
      // Kleines Bild für „Deine Entwürfe“
      const bild = await innen.buehne()?.foto(320, 160, { neutral: true }).catch(() => null);
      const benutzt = sichern(bild ?? undefined);
      tot = true;
      cancelAnimationFrame(ruf);
      document.removeEventListener("visibilitychange", beimGehen);
      window.removeEventListener("pagehide", beimGehen);
      huelle.removeEventListener("keydown", tasten, true);
      huelle.removeEventListener("keyup", tasteHoch, true);
      huelle.removeEventListener("dragover", ablegen);
      huelle.removeEventListener("drop", ablegen);
      ansicht.weg();
      m.weg();
      await benutzt;
    },
  };
}
