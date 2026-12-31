// GSRA – Lackierungen: hochladen, ansehen, mit einem Klick ins Spiel legen (SQL 082, Wunsch 29.12.).
// In der App legt die Seite die Dateien selbst in den iRacing-Ordner (app/src-tauri/src/lackablage.rs); im Browser gibt es
// sie fertig umgerechnet zum Herunterladen. Umgerechnet wird immer auf dem eigenen Gerät (src/lack-datei.ts).
// Alle Texte anderer Leute gehen mit textContent auf die Seite.
import { CACHE_EIN_JAHR, vorschau } from "./bilder";
import { profilZeigen } from "./fenster";
import { auswahlFeld, db, el, fehlt, fenster, holen, kopieren, knopf, rufen, schalter, symbol, textFeld, toast, w } from "./gruppen-fenster";
import { autoZuOrdner, KLASSEN, LACK_AUTOS, type Klasse } from "./lack-autos";
import { betrachter, vorlageVon, type Betrachter } from "./lack-betrachter";
import { GROESSEN, paketPacken, tgaLesen, tgaSchreiben, type Auftrag } from "./lack-datei";
import { liveFenster } from "./lack-verfolgen";
import { autoIdZu } from "./lack-vorlage";

export type Lack = {
  id: string; titel: string; beschreibung: string; auto_ordner: string; auto_name: string; klasse: Klasse; eigene_nummer: boolean; kante: number;
  vorschau: string; bilder: string[]; pfad: string; glanz: string | null; oeffentlich: boolean; benutzt: number; gemerkt: number; am: string;
  eigen: boolean; ich_gemerkt: boolean; person: { id: string; name: string | null; bild: string | null };
  /** Aus der GSRA-Bibliothek oder der Werkstatt: steht nicht in der Datenbank */
  gsra?: boolean;
  /** Werkstatt: Die Vorlage wird erst jetzt in voller Güte gemalt, statt sie zu laden */
  malen?: () => Promise<HTMLCanvasElement>;
};
type Stand = Record<string, { id: string; titel: string }>;
type Antwort = { art: "liegt" | "weg" | "nummer" | "fehler" | "stand"; grund?: string; nummer?: number; neuGeladen?: boolean; gesichert?: boolean; stand?: Stand };

const NOCH_NICHT = "Die Lackierungen sind gleich verfügbar (Datenbank wird aktualisiert).";
const DATEI_ZIEL = 2.5 * 1024 * 1024, DATEI_MAX = 6 * 1024 * 1024, BILD_MAX = 1.5 * 1024 * 1024;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T | null;
export const inApp = () => Array.isArray(w.gsraAppKann) && w.gsraAppKann.includes("lack");
const adresse = (pfad: string): string => pfad.startsWith("/lack/1/") ? pfad : db()?.storage.from("lackierungen").getPublicUrl(pfad).data.publicUrl || "";

const zustand = { ich: null as string | null, moderator: false, art: "alle" as "alle" | "gemerkt" | "meine", klasse: "" as Klasse | "", auto: "", suche: "", sort: "neu", liste: [] as Lack[], mehr: false, lauf: 0, im: {} as Stand };

const mitSymbol = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse: string, icon: string, text: string) => {
  const e = el(tag, klasse);
  e.append(symbol(icon), ` ${text}`);
  return e;
};
const taste = (klasse: string, icon: string, text: string, tun: (b: HTMLButtonElement) => void) => {
  const b = mitSymbol("button", klasse, icon, text);
  b.type = "button";
  b.addEventListener("click", () => tun(b));
  return b;
};
const liegt = (l: Lack) => zustand.im[l.auto_ordner]?.id === l.id;

// ---------------------------------------------------------
// Bilder lesen und umrechnen
// ---------------------------------------------------------
export type Vorlage = { flaeche: HTMLCanvasElement; kante: number; durchsichtig: boolean; verkleinert: boolean };

const flaecheMit = (kante: number) => {
  const f = Object.assign(document.createElement("canvas"), { width: kante, height: kante });
  return { f, c: f.getContext("2d", { willReadFrequently: true, colorSpace: "srgb" })! };
};

/** Quadratische Vorlage aus TGA, PNG, JPG oder WebP; Fehler sind fertige Sätze für die Person davor */
export async function vorlageLesen(datei: File): Promise<Vorlage> {
  if (datei.size > 80 * 1024 * 1024) throw new Error("Die Datei ist zu groß (höchstens 80 MB).");
  let bild: ImageBitmap;
  if (/\.tga$/i.test(datei.name)) {
    const t = tgaLesen(new Uint8Array(await datei.arrayBuffer()));
    if (!t) throw new Error("Diese TGA-Datei ließ sich nicht lesen. Speichere sie als TGA mit 24 Bit oder als PNG.");
    bild = await createImageBitmap(new ImageData(t.punkte, t.breite, t.hoehe));
  } else {
    if (!/^image\/(png|jpeg|webp)$/.test(datei.type)) throw new Error(/\.psd$/i.test(datei.name) ? "Photoshop-Dateien gehen hier nicht. Speichere die Lackierung dort als TGA oder PNG." : "Bitte wähle eine TGA-, PNG-, JPG- oder WebP-Datei.");
    try {
      bild = await createImageBitmap(datei, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
    } catch {
      throw new Error("Dieses Bild ließ sich nicht lesen. Versuche es mit einer anderen Datei.");
    }
  }
  const { width: b, height: h } = bild;
  if (b !== h || !(GROESSEN.some((g) => g === b) || b === 4096 || b === 8192)) {
    bild.close();
    throw new Error(`Die Lackierung muss 2048 × 2048 Pixel groß sein (deine Datei: ${b} × ${h}). Nimm die Vorlage deines Autos aus iRacing und ändere ihre Größe nicht.`);
  }
  const ziel = Math.min(b, 2048), { f, c } = flaecheMit(ziel);
  // Durchsichtige Stellen gibt es in iRacing nicht (nur bei PNG und WebP möglich; ein kleines Abbild reicht zum Nachsehen)
  const { c: probe } = flaecheMit(256);
  probe.drawImage(bild, 0, 0, 256, 256);
  const durchsichtig = probe.getImageData(0, 0, 256, 256).data.some((wert, i) => i % 4 === 3 && wert < 250);
  c.fillStyle = "#000";
  c.fillRect(0, 0, ziel, ziel);
  c.imageSmoothingQuality = "high";
  c.drawImage(bild, 0, 0, ziel, ziel);
  bild.close();
  return { flaeche: f, kante: ziel, durchsichtig, verkleinert: b > ziel };
}

const alsBlob = (f: HTMLCanvasElement, typ: string, q?: number) => new Promise<Blob | null>((ok) => f.toBlob((b) => ok(b?.type === typ && b.size ? b : null), typ, q));

/** Zum Speichern: erst verlustfrei, sonst die beste Fassung, die klein genug ist (kein WebP im Browser → PNG) */
async function verkleinern(f: HTMLCanvasElement): Promise<Blob> {
  let beste: Blob | null = null;
  for (const q of [1, 0.95, 0.9, 0.85, 0.78]) {
    const b = await alsBlob(f, "image/webp", q);
    if (!b) break;
    beste = b;
    if (b.size <= DATEI_ZIEL) return b;
  }
  beste ??= await alsBlob(f, "image/png");
  if (!beste || beste.size > DATEI_MAX) throw new Error("Dieses Bild ist zu aufwendig zum Speichern. Öffne die Seite in Chrome, Edge oder der GSRA-App.");
  return beste;
}

/** Gespeichertes Bild → TGA für iRacing */
async function alsTga(pfad: string, malen?: Lack["malen"]): Promise<Uint8Array<ArrayBuffer>> {
  if (malen) { const f = await malen(), { c } = flaecheMit(f.width); c.drawImage(f, 0, 0); return tgaSchreiben(c.getImageData(0, 0, f.width, f.width).data, f.width); }
  const a = await fetch(adresse(pfad));
  if (!a.ok) throw new Error("Die Lackierung ließ sich nicht laden. Prüfe deine Verbindung und versuche es noch einmal.");
  const bild = await createImageBitmap(await a.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  if (bild.width !== bild.height || !GROESSEN.some((g) => g === bild.width)) throw new Error("Diese Lackierung ist beschädigt.");
  const { c } = flaecheMit(bild.width), kante = bild.width;
  c.drawImage(bild, 0, 0);
  bild.close();
  return tgaSchreiben(c.getImageData(0, 0, kante, kante).data, kante);
}

// ---------------------------------------------------------
// Ins Spiel legen (App) oder herunterladen (Browser)
// ---------------------------------------------------------
let wartet: ((a: Antwort) => void) | null = null;
w.gsraAppLack = (a: Antwort) => {
  if (a?.stand && typeof a.stand === "object") { zustand.im = a.stand; markieren(); }
  if (a?.art !== "stand") { wartet?.(a); wartet = null; }
};
if (w.gsraLackStand && typeof w.gsraLackStand === "object") zustand.im = w.gsraLackStand; // die Bibliothek braucht ihn auch ohne Anmeldung

const speichern = (inhalt: Uint8Array<ArrayBuffer>, name: string) => {
  const url = URL.createObjectURL(new Blob([inhalt], { type: "application/octet-stream" })), a = el("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

const anApp = (auftrag: Auftrag, bild: Uint8Array | null, glanz: Uint8Array | null) => new Promise<Antwort>((ok) => {
  const ende = window.setTimeout(() => { wartet = null; ok({ art: "fehler", grund: "zeit" }); }, 25_000);
  wartet = (a) => { window.clearTimeout(ende); ok(a); };
  speichern(paketPacken(auftrag, bild, glanz), "gsra-lackierung.gsralack");
});

const GRUENDE: Record<string, string> = {
  "kein-iracing": "Auf diesem PC gibt es noch keinen iRacing-Ordner. Starte iRacing einmal und versuche es dann noch einmal.",
  "auto-unbekannt": "iRacing hat für dieses Auto noch keinen Ordner angelegt. Fahre es einmal kurz auf die Strecke und versuche es dann noch einmal.",
  bild: "Diese Lackierung ist beschädigt und wurde nicht ins Spiel gelegt.",
  datei: "Der iRacing-Ordner ließ sich nicht beschreiben. Schließe Programme, die ihn gerade benutzen, und versuche es noch einmal.",
  zeit: "Die App hat nicht geantwortet. Starte sie neu und versuche es noch einmal.",
};

/** iRacing-Kundennummer: braucht nur, wer iRacing auf diesem PC noch nie mit der App benutzt hat */
async function nummerFragen(warum: string): Promise<number | null> {
  const a = await w.showDialog?.({ icon: "fa-id-card", title: "Deine iRacing-Nummer",
    message: `${warum} Du findest sie in iRacing unter deinem Profil als „Customer ID“ – eine Zahl mit fünf bis sieben Stellen. Sie bleibt auf diesem PC.`,
    input: { placeholder: "z. B. 123456", maxLength: 8 }, confirmText: "Weiter", cancelText: "Abbrechen" });
  if (!a) return null;
  const n = Number(String(a).trim());
  if (Number.isInteger(n) && n > 0 && n < 100_000_000) return n;
  toast("Das ist keine iRacing-Nummer. Sie besteht nur aus Ziffern.", "error");
  return null;
}

let arbeitet = false;
export async function insSpiel(l: Lack, b?: HTMLButtonElement): Promise<void> {
  if (arbeitet) return;
  arbeitet = true;
  const vorher = b ? [...b.childNodes] : [];
  if (b) { b.disabled = true; b.replaceChildren(symbol("fa-spinner fa-spin"), " Wird hingelegt …"); }
  try {
    const [bild, glanz] = await Promise.all([alsTga(l.pfad, l.malen), l.glanz ? alsTga(l.glanz) : null]);
    if (!inApp()) return await herunterladen(l, bild, glanz);
    const auftrag: Auftrag = { tat: "legen", ordner: l.auto_ordner, id: l.id, titel: l.titel, eigene_nummer: l.eigene_nummer, nummer: null };
    let a = await anApp(auftrag, bild, glanz);
    if (a.art === "nummer") {
      const n = await nummerFragen("Damit iRacing die Lackierung deinem Auto zuordnet, braucht die App einmal deine Nummer.");
      if (!n) return;
      a = await anApp({ ...auftrag, nummer: n }, bild, glanz);
    }
    if (a.art !== "liegt") { toast(GRUENDE[a.grund || ""] || GRUENDE.datei, "error"); return; }
    if (!l.gsra) void db().rpc("lack_benutzt", { _id: l.id }).then(() => {}, () => {}); // ohne „then“ schickt der Client nichts ab
    toast(`Fertig! „${l.titel}“ liegt im Spiel. ${a.neuGeladen ? "iRacing lädt dein Auto gerade neu." : "Beim nächsten Start siehst du sie auf deinem Auto."}${l.eigene_nummer ? " Schalte in iRacing die Startnummern aus, denn diese Lackierung hat schon eine." : ""}${a.gesichert ? " Deine bisherige Lackierung ist gesichert." : ""}`, "success");
  } catch (e) {
    toast((e as Error).message || "Das hat nicht geklappt. Bitte versuche es noch einmal.", "error");
  } finally {
    arbeitet = false;
    if (b) { b.disabled = false; b.replaceChildren(...vorher); }
    markieren();
  }
}

async function ausSpiel(l: Lack): Promise<void> {
  if (arbeitet) return;
  arbeitet = true;
  try {
    const a = await anApp({ tat: "weg", ordner: l.auto_ordner }, null, null);
    if (a.art === "weg") toast("Aus dem Spiel genommen. Dein Auto sieht wieder aus wie vorher.", "success");
    else toast(GRUENDE[a.grund || ""] || GRUENDE.datei, "error");
  } finally {
    arbeitet = false;
    markieren();
  }
}

/** Im Browser: fertige Dateien mit dem richtigen Namen, dazu der Ordner */
async function herunterladen(l: Lack, bild: Uint8Array<ArrayBuffer>, glanz: Uint8Array<ArrayBuffer> | null): Promise<void> {
  let nummer = Number(localStorage.getItem("gsra_iracing_nummer")) || null;
  if (!nummer) {
    nummer = await nummerFragen("Mit der GSRA-App geht das mit einem Klick. Hier im Browser bekommst du die Datei fertig benannt, dafür braucht sie deine Nummer.");
    if (!nummer) return;
    localStorage.setItem("gsra_iracing_nummer", String(nummer));
  }
  speichern(bild, `car_${l.eigene_nummer ? "num_" : ""}${nummer}.tga`);
  if (glanz) speichern(glanz, `car_spec_${nummer}.tga`);
  const f = fenster("Noch ein Schritt", "fa-folder-open", "lk-anleitung");
  const ordner = `Dokumente\\iRacing\\paint\\${l.auto_ordner}`;
  const liste = el("ol", "lk-schritte");
  liste.append(el("li", "", `Öffne den Ordner „Downloads“. Dort ${glanz ? "liegen zwei Dateien" : "liegt eine Datei"}: ${`car_${l.eigene_nummer ? "num_" : ""}${nummer}.tga`}${glanz ? ` und car_spec_${nummer}.tga` : ""}.`),
    el("li", "", `Verschiebe sie in diesen Ordner: ${ordner}`), el("li", "", "Läuft iRacing gerade, drücke dort Strg + R."));
  const app = mitSymbol("p", "co-form-note", "fa-bolt", "Mit der GSRA-App entfällt das alles: ein Klick, und die Lackierung liegt im Spiel. ");
  const link = el("a", "", "Zur App");
  link.href = "app.html";
  app.append(link);
  const knoepfe = el("div", "gsra-dialog-actions");
  knoepfe.append(knopf("Ordner kopieren", "secondary", () => void kopieren(ordner, "Ordner kopiert.")), knopf("Verstanden", "primary", f.zu));
  f.box.append(liste, app, knoepfe);
}

// ---------------------------------------------------------
// Galerie
// ---------------------------------------------------------
const bildVon = (pfad: string, alt = "") => {
  const i = el("img");
  i.src = adresse(pfad);
  i.alt = alt;
  i.loading = "lazy";
  i.decoding = "async";
  return i;
};

/** Knopf „Ins Spiel legen“. Liegt sie schon: auf der Karte nur ein Hinweis, groß angesehen lässt sie sich wieder herausnehmen */
function spielKnopf(l: Lack, klasse: string): HTMLButtonElement {
  if (inApp() && liegt(l)) return klasse.startsWith("gsra") ? taste("gsra-dialog-btn secondary", "fa-rotate-left", "Aus dem Spiel nehmen", () => void ausSpiel(l)) : taste("co-btn lk-liegt", "fa-circle-check", "Im Spiel", () => details(l));
  return taste(klasse, inApp() ? "fa-gamepad" : "fa-download", inApp() ? "Ins Spiel legen" : "Laden", (b) => void insSpiel(l, b));
}

/** Knöpfe neu zeichnen, wenn sich im Spiel etwas geändert hat (Bibliothek, Liste und offenes Fenster bleiben stehen) */
const bekannt = new Map<string, Lack>();
function markieren(): void {
  document.querySelectorAll<HTMLElement>("[data-lack-knopf]").forEach((platz) => {
    const l = bekannt.get(platz.dataset.lackKnopf || "");
    if (l) platz.replaceChildren(spielKnopf(l, platz.dataset.klasse || "co-btn primary"));
  });
}
export const spielPlatz = (l: Lack, klasse: string) => {
  const p = el("span", "lk-platz");
  bekannt.set(l.id, l);
  p.dataset.lackKnopf = l.id;
  p.dataset.klasse = klasse;
  p.append(spielKnopf(l, klasse));
  return p;
};

function herz(l: Lack, klasse: string): HTMLButtonElement {
  const b = el("button", klasse);
  b.type = "button";
  const zeichnen = () => {
    b.classList.toggle("an", l.ich_gemerkt);
    b.setAttribute("aria-pressed", String(l.ich_gemerkt));
    b.title = l.ich_gemerkt ? "Gemerkt" : "Merken";
    b.setAttribute("aria-label", `${b.title}: ${l.titel}`);
    b.replaceChildren(symbol("fa-heart"), l.gemerkt ? ` ${l.gemerkt}` : "");
  };
  b.addEventListener("click", async () => {
    b.disabled = true;
    const an = !l.ich_gemerkt;
    if (await rufen("lack_merken", { _id: l.id, _an: an }, "", NOCH_NICHT)) { l.ich_gemerkt = an; l.gemerkt = Math.max(0, l.gemerkt + (an ? 1 : -1)); }
    b.disabled = false;
    zeichnen();
  });
  zeichnen();
  return b;
}

function person(l: Lack): HTMLButtonElement {
  const b = el("button", "co-coach"), bild = el("span", "co-avatar"), t = el("span", "co-coach-text"), name = l.person?.name || "GSRA-Mitglied";
  b.type = "button";
  b.title = "Profil ansehen";
  if (/^https:\/\//i.test(l.person?.bild || "")) {
    const i = el("img");
    i.src = w.gsraAvatarKlein?.(l.person.bild) || l.person.bild!;
    i.alt = "";
    i.loading = "lazy";
    bild.append(i);
  } else bild.textContent = name.trim().charAt(0).toUpperCase() || "?";
  t.append(el("strong", "", l.eigen ? "Von dir" : name), el("small", "", l.benutzt ? `${l.benutzt.toLocaleString("de-DE")}× ins Spiel gelegt` : new Date(l.am).toLocaleDateString("de-DE")));
  b.append(bild, t);
  b.addEventListener("click", () => profilZeigen(l.person.id));
  return b;
}

function karte(l: Lack): HTMLElement {
  const k = el("article", "co-card lv-card lk-karte"), bild = el("button", "lv-card-bild");
  k.dataset.lack = l.id;
  bild.type = "button";
  bild.setAttribute("aria-label", `${l.titel} groß ansehen`);
  bild.append(bildVon(l.vorschau));
  if (!l.oeffentlich) bild.append(mitSymbol("span", "lv-card-zahl", "fa-lock", "Nur du"));
  else if (l.bilder.length > 1) bild.append(mitSymbol("span", "lv-card-zahl", "fa-images", String(l.bilder.length)));
  bild.addEventListener("click", () => details(l));
  const kopf = el("div", "co-card-head");
  kopf.append(person(l), herz(l, "lk-herz"));
  const fuss = el("div", "co-card-foot"), knoepfe = el("div", "co-actions");
  knoepfe.append(taste("co-btn", "fa-magnifying-glass-plus", "Ansehen", () => details(l)), spielPlatz(l, "co-btn primary"));
  fuss.append(knoepfe);
  k.append(bild, el("h3", "co-card-title", l.titel), mitSymbol("p", "lk-auto", KLASSEN[l.klasse]?.icon || "fa-car", l.auto_name), kopf, fuss);
  return k;
}

async function laden(mehr = false): Promise<void> {
  const box = $("lkListe"), lauf = ++zustand.lauf;
  if (!box) return;
  if (!mehr) box.setAttribute("aria-busy", "true");
  const { data, error } = await db().rpc("lack_liste", { _art: zustand.art, _suche: zustand.suche, _auto: zustand.auto, _klasse: zustand.klasse, _sort: zustand.sort, _ab: mehr ? zustand.liste.length : 0 });
  if (lauf !== zustand.lauf) return; // inzwischen anders gefiltert
  box.removeAttribute("aria-busy");
  const antwort = data as { liste: Lack[]; mehr: boolean } | null;
  if (error || !antwort) {
    zustand.liste = [];
    box.replaceChildren(el("div", "co-empty", fehlt(error) ? NOCH_NICHT : "Die Lackierungen konnten nicht geladen werden."));
    return;
  }
  const da = new Set(mehr ? zustand.liste.map((l) => l.id) : []), neu = antwort.liste.filter((l) => !da.has(l.id));
  zustand.liste = mehr ? [...zustand.liste, ...neu] : neu;
  zustand.mehr = antwort.mehr;
  if (mehr) box.append(...neu.map(karte));
  else if (neu.length) box.replaceChildren(...neu.map(karte));
  else box.replaceChildren(leer());
  const knopfMehr = $("lkMehr");
  if (knopfMehr) knopfMehr.hidden = !zustand.mehr;
}

function leer(): HTMLElement {
  const box = el("div", "co-empty lk-leer"), gefiltert = Boolean(zustand.suche || zustand.auto || zustand.klasse);
  box.append(symbol(zustand.art === "gemerkt" ? "fa-heart" : "fa-spray-can-sparkles"), el("p", "", gefiltert ? "Dazu gibt es noch keine Lackierung."
    : zustand.art === "gemerkt" ? "Hier landet alles, was du mit dem Herz merkst." : zustand.art === "meine" ? "Du hast noch keine Lackierung hochgeladen." : "Noch keine Lackierung da. Mach den Anfang!"));
  if (gefiltert) box.append(taste("co-btn", "fa-rotate-left", "Filter zurücksetzen", () => zuruecksetzen()));
  else if (zustand.art !== "gemerkt") box.append(taste("co-btn primary", "fa-cloud-arrow-up", "Lackierung hochladen", () => hochladenFenster()));
  return box;
}

// ---------------------------------------------------------
// Groß ansehen
// ---------------------------------------------------------
function details(l: Lack): void {
  // Für einige Autos gibt es ein 3D-Modell: dort zeigt der Betrachter Auto und Vorlage. Die Datei lädt erst beim ersten Blick
  const auto = autoIdZu(l.auto_ordner), drei = auto ? betrachter({ sofort: true, nummer: !l.eigene_nummer }) : null;
  const f = fenster(l.titel, "fa-spray-can-sparkles", "lv-details lk-details", () => drei?.weg());
  f.box.querySelector(".gsra-dialog-icon")?.remove();
  const buehne = el("button", "lv-buehne lk-buehne"), leiste = el("div", "lv-leiste"), gross = el("img");
  buehne.type = "button";
  buehne.title = "Vergrößern";
  buehne.append(gross);
  buehne.addEventListener("click", () => { buehne.classList.toggle("nah"); buehne.title = buehne.classList.contains("nah") ? "Verkleinern" : "Vergrößern"; });
  // Bilder aus dem Spiel zuerst, am Ende die Vorlage selbst (so sieht man jedes Detail)
  const alle = [...l.bilder.map((p, i) => ({ p, text: `Bild ${i + 1}` })), drei ? { p: "", text: "3D-Ansicht" } : { p: l.pfad, text: "Vorlage" }];
  let geladen = false;
  const zeigen = (i: number) => {
    const im3d = !alle[i].p;
    buehne.hidden = im3d;
    if (drei) drei.feld.hidden = !im3d;
    if (!im3d) { gross.src = adresse(alle[i].p); gross.alt = `${l.titel}: ${alle[i].text}`; }
    else if (!geladen && drei && auto) { geladen = true; drei.zeigen({ auto, name: l.titel, vorlage: () => vorlageVon(adresse(l.pfad)) }); }
    buehne.classList.remove("nah");
    [...leiste.children].forEach((k, j) => k.classList.toggle("aktiv", i === j));
  };
  alle.forEach((b, i) => {
    const t = el("button");
    t.type = "button";
    t.setAttribute("aria-label", b.text);
    if (!b.p) t.append(mitSymbol("span", "lk-vorlage", "fa-cube", "3D"));
    else if (b.p === l.pfad) t.append(mitSymbol("span", "lk-vorlage", "fa-vector-square", "Vorlage"));
    else t.append(bildVon(b.p));
    t.addEventListener("click", () => zeigen(i));
    leiste.append(t);
  });
  zeigen(0);
  const kopf = el("div", "co-card-head");
  kopf.append(person(l), herz(l, "lk-herz"));
  const meta = el("div", "co-meta");
  meta.append(mitSymbol("span", "", KLASSEN[l.klasse]?.icon || "fa-car", l.auto_name), mitSymbol("span", "", "fa-expand", `${l.kante} × ${l.kante}`));
  if (l.glanz) meta.append(mitSymbol("span", "", "fa-wand-magic-sparkles", "Mit eigenem Glanz"));
  if (l.eigene_nummer) meta.append(mitSymbol("span", "", "fa-hashtag", "Startnummer im Bild"));
  if (!l.oeffentlich) meta.append(mitSymbol("span", "", "fa-lock", "Nur für dich sichtbar"));
  const links = el("div", "lk-links"), rechts = el("div", "lk-rechts"), zwei = el("div", "lk-zwei");
  links.append(buehne, ...(drei ? [drei.feld] : []), leiste);
  leiste.hidden = alle.length < 2;
  rechts.append(kopf, meta);
  zwei.append(links, rechts);
  f.box.append(zwei);
  if (l.beschreibung) {
    const t = el("p", "lv-details-text");
    if (w.gsraTextMitLinks) w.gsraTextMitLinks(t, l.beschreibung);
    else t.textContent = l.beschreibung;
    rechts.append(t);
  }
  const haupt = el("div", "gsra-dialog-actions lk-haupt");
  haupt.append(spielPlatz(l, "gsra-dialog-btn primary"));
  const mehr = el("div", "lk-mehr");
  if (l.oeffentlich) mehr.append(taste("co-btn", "fa-link", "Link kopieren", () => void kopieren(`${location.origin}/liveries.html?lack=${l.id}`)));
  if (l.eigen) mehr.append(taste("co-btn", "fa-pen", "Bearbeiten", () => bearbeiten(l, f.zu)));
  if (l.eigen || zustand.moderator) mehr.append(taste("co-btn danger", "fa-trash", l.eigen ? "Löschen" : "Entfernen (Moderation)", () => void loeschen(l, f.zu)));
  if (!l.eigen) mehr.append(taste("co-btn", "fa-flag", "Melden", () => void melden(l)));
  rechts.append(haupt, mitSymbol("p", "lk-hinweis", "fa-circle-info", "Andere sehen deine Lackierung im Rennen nur, wenn dieselbe Datei auch auf ihrem PC liegt. iRacing überträgt eigene Lackierungen nicht."), mehr);
}

async function melden(l: Lack): Promise<void> {
  const grund = await w.showDialog?.({ icon: "fa-flag", title: "Lackierung melden", message: "Was stimmt damit nicht? Das GSRA-Team prüft deine Meldung vertraulich.",
    choices: ["Beleidigend oder verboten", "Von jemand anderem kopiert", "Nacktheit oder Gewalt", "Spam", "Sonstiges"].map((t) => ({ value: t, text: t })), cancelText: "Abbrechen" });
  if (!grund) return;
  let details: string | null = null;
  if (grund === "Sonstiges" || String(grund).startsWith("Von jemand")) {
    details = await w.showDialog?.({ icon: "fa-flag", title: "Was ist dir aufgefallen?", message: "Beschreibe es kurz, dann kann das Team schneller helfen.",
      input: { placeholder: "z. B. Original steht hier: …", maxLength: 500, multiline: true }, confirmText: "Melden", cancelText: "Abbrechen" });
    if (!details) return;
  }
  await rufen("lack_melden", { _id: l.id, _grund: grund, _details: details }, "Danke! Das GSRA-Team sieht sich das an.", NOCH_NICHT);
}

async function loeschen(l: Lack, zu: () => void): Promise<void> {
  const ok = await w.showDialog?.({ icon: "fa-trash", title: "Lackierung löschen?", confirmText: "Löschen", cancelText: "Abbrechen", danger: true,
    message: l.eigen ? `„${l.titel}“ verschwindet aus der GSRA. Wer sie schon im Spiel hat, behält sie dort.` : "Sie wird sofort gelöscht; der Schritt steht im Moderationsprotokoll." });
  if (!ok || !(await rufen("lack_loeschen", { _id: l.id }, "Gelöscht.", NOCH_NICHT))) return;
  zu();
  void laden();
}

function bearbeiten(l: Lack, zu: () => void): void {
  const f = fenster("Lackierung bearbeiten", "fa-pen", "lk-dialog");
  const titel = textFeld("Name", 60, l.titel), text = beschreibungFeld(l.beschreibung);
  const nummer = schalter("Startnummer ist schon im Bild", "", l.eigene_nummer, true, "nummer"), alle = schalter("Für alle sichtbar", "Ausgeschaltet siehst nur du sie", l.oeffentlich, true, "alle");
  const knoepfe = el("div", "gsra-dialog-actions");
  knoepfe.append(knopf("Abbrechen", "secondary", f.zu), knopf("Speichern", "primary", async () => {
    if (titel.value.trim().length < 3) { titel.classList.add("invalid"); titel.focus(); toast("Der Name braucht mindestens 3 Zeichen.", "error"); return; }
    if (!(await rufen("lack_aendern", { _id: l.id, _titel: titel.value, _beschreibung: text.wahl.value, _oeffentlich: alle.feld.checked, _eigene_nummer: nummer.feld.checked }, "Gespeichert.", NOCH_NICHT))) return;
    f.zu();
    zu();
    void laden();
  }));
  f.box.append(titel, text.feld, nummer.zeile, alle.zeile, knoepfe);
}

function beschreibungFeld(wert = ""): { feld: HTMLElement; wahl: HTMLTextAreaElement } {
  const feld = el("label", "gr-feld"), wahl = el("textarea");
  wahl.maxLength = 600;
  wahl.rows = 3;
  wahl.value = wert;
  wahl.placeholder = "z. B. Vorbild, Team oder Saison";
  feld.append(el("strong", "", "Beschreibung (freiwillig)"), wahl);
  return { feld, wahl };
}

// ---------------------------------------------------------
// Hochladen
// ---------------------------------------------------------
/** Alle Autos nach Klassen geordnet */
function autosFuellen(wahl: HTMLSelectElement, leerText: string, gewaehlt = "", mitKlassen = false): void {
  wahl.replaceChildren(new Option(leerText, ""));
  for (const k of Object.keys(KLASSEN) as Klasse[]) {
    const autos = LACK_AUTOS.filter((a) => a.klasse === k).sort((a, b) => a.name.localeCompare(b.name, "de"));
    if (!autos.length) continue;
    const g = el("optgroup");
    g.label = KLASSEN[k].text;
    if (mitKlassen) g.append(new Option(`Alle ${KLASSEN[k].text}`, `klasse:${k}`));
    g.append(...autos.map((a) => new Option(a.name, a.ordner)));
    wahl.append(g);
  }
  wahl.value = autoZuOrdner(gewaehlt) ? gewaehlt : "";
}

/** Feld zum Hineinziehen oder Auswählen einer Datei */
function dateiFeld(icon: string, titel: string, klein: string, annehmen: string, mehrere: boolean, tun: (d: File[]) => void): { feld: HTMLLabelElement; bild: (e: HTMLElement | null, text?: string) => void } {
  const feld = el("label", "lv-dropzone lk-datei"), eingabe = el("input"), t = el("strong", "", titel), s = el("small", "", klein), platz = el("span", "lk-datei-bild");
  eingabe.type = "file";
  eingabe.accept = annehmen;
  eingabe.multiple = mehrere;
  eingabe.className = "lk-versteckt";
  eingabe.setAttribute("aria-label", titel);
  feld.append(symbol(icon), t, s, platz, eingabe);
  eingabe.addEventListener("change", () => { const d = [...(eingabe.files || [])]; eingabe.value = ""; if (d.length) tun(d); });
  feld.addEventListener("dragover", (e) => { e.preventDefault(); feld.classList.add("drag"); });
  for (const a of ["dragleave", "dragend"]) feld.addEventListener(a, () => feld.classList.remove("drag"));
  feld.addEventListener("drop", (e) => { e.preventDefault(); feld.classList.remove("drag"); const d = [...(e.dataTransfer?.files || [])]; if (d.length) tun(mehrere ? d : d.slice(0, 1)); });
  return { feld, bild: (e, text) => { feld.classList.toggle("mit-bild", Boolean(e)); platz.replaceChildren(...(e ? [e] : [])); t.textContent = e ? text || "Andere Datei wählen" : titel; } };
}

/** vorab: Datei und Auto aus „Live am Auto“ oder der Werkstatt (die auch den Namen kennt und nach dem Schließen weitermacht) */
export function hochladenFenster(vorab?: { datei: File; ordner: string; titel?: string; zu?: () => void }): void {
  if (!zustand.ich) { toast("Melde dich an, um Lackierungen hochzuladen.", "info"); return; }
  const adressen: string[] = [];
  const f = fenster("Lackierung hochladen", "fa-spray-can-sparkles", "lk-dialog lk-hochladen", () => { adressen.forEach((a) => URL.revokeObjectURL(a)); drei?.weg(); vorab?.zu?.(); });
  let auto: Vorlage | null = null, glanz: Vorlage | null = null;
  const fotos: File[] = [];
  const klein = (v: Vorlage) => { const { f: k, c } = flaecheMit(320); c.imageSmoothingQuality = "high"; c.drawImage(v.flaeche, 0, 0, 320, 320); return k; };

  // Gibt es das Auto in 3D, sieht man die eigene Lackierung sofort darauf
  let drei: Betrachter | null = null;
  const probe = el("div", "lk-probe"), probeZeigen = () => {
    const id = autoIdZu(wahl.wahl.value), flaeche = auto?.flaeche;
    probe.hidden = !id || !flaeche;
    haupt.feld.classList.toggle("in-3d", !probe.hidden);
    if (!id || !flaeche) return;
    if (!drei) { drei = betrachter({ sofort: true, nummer: false }); probe.append(drei.feld); }
    drei.zeigen({ auto: id, name: titel.value.trim() || "Deine Lackierung", vorlage: async () => flaeche });
  };
  probe.hidden = true;
  const haupt = dateiFeld("fa-cloud-arrow-up", "Lackierung hierher ziehen oder auswählen", "TGA, PNG, JPG oder WebP · 2048 × 2048 Pixel", ".tga,image/png,image/jpeg,image/webp", false, ([d]) => void nehmen(d));
  const nehmen = async (d: File) => {
    try {
      auto = await vorlageLesen(d);
      haupt.bild(klein(auto), "Andere Lackierung wählen");
      if (!titel.value) titel.value = /^(car|car_num|car_team)_\d+$/i.test(d.name.replace(/\.\w+$/, "")) ? "" : d.name.replace(/\.\w+$/, "").replace(/[_-]+/g, " ").slice(0, 60);
      if (auto.verkleinert) toast("Auf 2048 × 2048 Pixel verkleinert – mehr nimmt iRacing nicht.", "info");
      if (auto.durchsichtig) toast("Durchsichtige Stellen sind im Spiel schwarz.", "info");
      probeZeigen();
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const wahl = auswahlFeld("Auto", "Jede Vorlage passt nur auf genau ein Auto.", [], "");
  autosFuellen(wahl.wahl, "Auto wählen …", vorab?.ordner || localStorage.getItem("gsra_lack_auto") || "");
  wahl.wahl.addEventListener("change", probeZeigen);
  const titel = textFeld("Name der Lackierung", 60, vorab?.titel ?? ""), text = beschreibungFeld();

  const fotoBox = el("div", "lv-upload");
  const fotoFeld = dateiFeld("fa-camera", "Bilder aus dem Spiel", "Freiwillig, bis zu 3 · so sehen andere, wie sie auf dem Auto wirkt", "image/png,image/jpeg,image/webp", true, (d) => {
    const gut = d.filter((x) => /^image\/(png|jpeg|webp)$/.test(x.type) && x.size < 40 * 1024 * 1024);
    if (gut.length < d.length) toast("Nur Bilder als PNG, JPG oder WebP.", "error");
    if (fotos.length + gut.length > 3) toast("Höchstens drei Bilder.", "info");
    fotos.push(...gut.slice(0, 3 - fotos.length));
    fotosZeigen();
  });
  const fotosZeigen = () => {
    fotoBox.replaceChildren(...fotos.map((d, i) => {
      const fig = el("figure", i ? "" : "titel"), img = el("img"), url = URL.createObjectURL(d), leiste = el("div", "lv-bild-knoepfe"), weg = el("button");
      adressen.push(url);
      img.src = url;
      img.alt = `Bild ${i + 1}`;
      weg.type = "button";
      weg.title = "Bild entfernen";
      weg.append(symbol("fa-xmark"));
      weg.addEventListener("click", () => { fotos.splice(i, 1); fotosZeigen(); });
      leiste.append(weg);
      fig.append(img, leiste);
      if (!i) fig.append(el("figcaption", "", "Titelbild"));
      return fig;
    }));
    fotoFeld.feld.hidden = fotos.length >= 3;
  };

  // Seltener Gebrauchtes eingeklappt: So bleibt das Formular kurz
  const mehr = el("details", "lk-extra"), glanzFeld = dateiFeld("fa-wand-magic-sparkles", "Glanz-Datei (car_spec)", "Bestimmt, was matt, glänzend oder metallisch ist · gleiche Größe", ".tga,image/png,image/webp", false, async ([d]) => {
    try { glanz = await vorlageLesen(d); glanzFeld.bild(klein(glanz), "Andere Glanz-Datei wählen"); } catch (e) { toast((e as Error).message, "error"); }
  });
  const nummer = schalter("Startnummer ist schon im Bild", "Dann soll iRacing keine eigene darüber legen", false, true, "nummer");
  mehr.append(el("summary", "", "Glanz und Startnummer"), glanzFeld.feld, nummer.zeile);

  const alle = schalter("Für alle sichtbar", "Ausgeschaltet siehst nur du sie", true, true, "alle");
  const darf = el("label", "co-check lk-darf"), haken = el("input");
  haken.type = "checkbox";
  haken.name = "darf";
  darf.append(haken, " ", el("span", "", "Ich habe sie selbst gemacht oder darf sie hier teilen."));

  const los = knopf("Hochladen", "primary", async () => {
    const wagen = autoZuOrdner(wahl.wahl.value);
    if (!auto) { toast("Wähle zuerst deine Lackierung.", "error"); haupt.feld.scrollIntoView({ block: "center" }); return; }
    if (!wagen) { toast("Für welches Auto ist sie?", "error"); wahl.wahl.focus(); return; }
    if (titel.value.trim().length < 3) { titel.classList.add("invalid"); titel.focus(); toast("Gib ihr einen Namen mit mindestens 3 Zeichen.", "error"); return; }
    if (!haken.checked) { toast("Bitte bestätige noch, dass du sie teilen darfst.", "error"); haken.focus(); return; }
    los.disabled = true;
    const stand = (t: string) => { los.replaceChildren(symbol("fa-spinner fa-spin"), ` ${t}`); };
    try {
      stand("Wird verkleinert …");
      await new Promise((r) => window.setTimeout(r, 30)); // Text erst zeigen, dann rechnen
      const bild = await verkleinern(auto.flaeche), glanzBild = glanz ? await verkleinern(glanz.flaeche) : null;
      const grosse = await Promise.all(fotos.map(async (d) => { const b = (await vorschau(d, 1600, 0.84)) ?? null; return b && b.size > BILD_MAX ? vorschau(d, 1280, 0.76) : b; }));
      if (grosse.some((b) => !b || b.size > BILD_MAX)) throw new Error("Ein Bild aus dem Spiel ließ sich nicht verkleinern. Nimm es heraus oder wähle ein anderes.");
      // Ohne Bild aus dem Spiel zeigt die Kachel das Auto in 3D, sonst die Vorlage
      const kachel = await vorschau(fotos[0] ?? (probe.hidden ? null : await drei?.titelbild(1280, 720)) ?? bild, 640, 0.76);
      if (!kachel) throw new Error("Das Vorschaubild ließ sich nicht erstellen.");
      const endung = bild.type === "image/webp" && (!glanzBild || glanzBild.type === "image/webp") ? "webp" : "png";
      const [a, g] = endung === "png" && bild.type !== "image/png" ? await Promise.all([alsBlob(auto.flaeche, "image/png"), glanz ? alsBlob(glanz.flaeche, "image/png") : null]) : [bild, glanzBild];
      if (!a) throw new Error("Das Bild ließ sich nicht speichern.");
      stand("Wird hochgeladen …");
      const platz = await holen<{ id: string; pfad: string; glanz: string | null; vorschau: string; bilder: string[] }>("lack_neu", {
        _daten: { titel: titel.value.trim(), beschreibung: text.wahl.value, auto_ordner: wagen.ordner, auto_name: wagen.name, klasse: wagen.klasse, eigene_nummer: nummer.feld.checked, kante: auto.kante, oeffentlich: alle.feld.checked },
        _endung: endung, _glanz: Boolean(g), _bilder: grosse.length }, NOCH_NICHT);
      if (!platz) return;
      const p = platz.data, dateien: [string, Blob][] = [[p.pfad, a], [p.vorschau, kachel], ...(g && p.glanz ? [[p.glanz, g] as [string, Blob]] : []), ...grosse.map((b, i) => [p.bilder[i], b!] as [string, Blob])];
      const fehler = (await Promise.all(dateien.map(([pfad, d]) => db().storage.from("lackierungen").upload(pfad, d, { contentType: d.type, cacheControl: CACHE_EIN_JAHR })))).find((r) => r.error);
      if (fehler) throw new Error("Das Hochladen hat nicht geklappt. Prüfe deine Verbindung und versuche es noch einmal.");
      if (!(await rufen("lack_fertig", { _id: p.id }, "Deine Lackierung ist da. Mit einem Klick liegt sie auch im Spiel."))) return;
      localStorage.setItem("gsra_lack_auto", wagen.ordner);
      f.zu();
      zuruecksetzen(false);
      artWaehlen("meine");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      los.disabled = false;
      los.textContent = "Hochladen";
    }
  });
  const knoepfe = el("div", "gsra-dialog-actions");
  knoepfe.append(knopf("Abbrechen", "secondary", f.zu), los);
  // Links die Dateien, rechts die Angaben; auf schmalen Bildschirmen untereinander
  const zwei = el("div", "lk-zwei gleich"), links = el("div"), rechts = el("div");
  links.append(haupt.feld, probe, fotoBox, fotoFeld.feld);
  rechts.append(wahl.feld, titel, text.feld, mehr);
  zwei.append(links, rechts);
  f.box.append(zwei, alle.zeile, darf, knoepfe);
  if (vorab) void nehmen(vorab.datei);
}

// ---------------------------------------------------------
// Filter und Start
// ---------------------------------------------------------
function artWaehlen(art: typeof zustand.art): void {
  zustand.art = art;
  document.querySelectorAll<HTMLElement>("#lkArt [data-art]").forEach((b) => { const an = b.dataset.art === art; b.classList.toggle("active", an); b.setAttribute("aria-pressed", String(an)); });
  void laden();
}
function zuruecksetzen(neuLaden = true): void {
  zustand.suche = zustand.auto = zustand.klasse = "";
  zustand.sort = "neu";
  for (const [id, wert] of [["lkSuche", ""], ["lkAuto", ""], ["lkSort", "neu"]] as const) { const f = $<HTMLInputElement>(id); if (f) f.value = wert; }
  if (neuLaden) void laden();
}

export async function lackierungenStarten(ich: string, moderator: boolean): Promise<void> {
  zustand.ich = ich;
  zustand.moderator = moderator;
  if (w.gsraLackStand && typeof w.gsraLackStand === "object") zustand.im = w.gsraLackStand;
  const auto = $<HTMLSelectElement>("lkAuto"), sort = $<HTMLSelectElement>("lkSort"), suche = $<HTMLInputElement>("lkSuche");
  if (auto) autosFuellen(auto, "Alle Autos", "", true);
  auto?.addEventListener("change", () => {
    const klasse = auto.value.startsWith("klasse:");
    zustand.klasse = klasse ? auto.value.slice(7) as Klasse : "";
    zustand.auto = klasse ? "" : auto.value;
    void laden();
  });
  sort?.addEventListener("change", () => { zustand.sort = sort.value; void laden(); });
  let t = 0;
  suche?.addEventListener("input", () => { window.clearTimeout(t); t = window.setTimeout(() => { zustand.suche = suche.value.trim(); void laden(); }, 350); });
  document.querySelectorAll<HTMLElement>("#lkArt [data-art]").forEach((b) => b.addEventListener("click", () => artWaehlen(b.dataset.art as typeof zustand.art)));
  $("lkHochladen")?.addEventListener("click", () => hochladenFenster());
  $("lkLive")?.addEventListener("click", () => liveFenster((datei, ordner) => hochladenFenster({ datei, ordner })));
  $("lkMehr")?.addEventListener("click", () => void laden(true));
  await laden();
  const id = new URLSearchParams(location.search).get("lack");
  if (id && /^[0-9a-f-]{36}$/i.test(id)) {
    const { data } = await db().rpc("lack_eine", { _id: id });
    if ((data as Lack | null)?.id) details(data as Lack);
    else toast("Diese Lackierung gibt es nicht mehr oder sie ist nicht für alle sichtbar.", "info");
  }
}
