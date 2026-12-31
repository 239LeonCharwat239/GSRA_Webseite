// GSRA – Bibliothek der eigenen GSRA-Lackierungen: neun Designs für fünf Autos, oben auf der Liveries-Seite.
// Alles sind feste Dateien der Webseite unter /lack/1/ (ein Jahr zwischengespeichert; ändern sich Bilder, kommt ein neuer Ordner):
//   kachel/  kleine Autobilder (rund 8 KB)     bild/   großes Standbild (rund 60 KB)
//   schau/   Lackbild für 3D und Vorlage       spiel/  Lackbild in voller Güte, nur für „Ins Spiel legen“
//   auto/    Karosserie und feste Teile        flicken/ Lack für Stellen, an denen in der Vorlage andere Teile liegen
// Zuerst laden nur Kacheln und ein Standbild. Datenbank wird keine gefragt – die Bibliothek geht auch ohne Anmeldung.
import { el, kopieren, symbol, toast } from "./gruppen-fenster";
import { betrachter, vorlageVon } from "./lack-betrachter";
import type { AutoId } from "./lack-modelle";
import { PLAENE } from "./lack-vorlage";
import { spielPlatz, type Lack } from "./lackierungen";

type Design = { id: string; name: string; text: string; saison?: true; spiegel: string };
const BLAU = "#0055ff", GELB = "#ffcc00";
export const DESIGNS: Design[] = [
  { id: "world", name: "World", text: "Fahrer aus aller Welt in einem Startfeld. Für alle, die international racen.", spiegel: GELB },
  { id: "fracture", name: "Fracture", text: "Im Rückspiegel nicht zu übersehen. Für Fahrer, die auffallen wollen.", spiegel: BLAU },
  { id: "topo", name: "Topo", text: "Gelb und Blau, geschichtet wie eine Höhenkarte. Schon von Weitem zu erkennen.", spiegel: GELB },
  { id: "grid", name: "Grid Dissolve", text: "Viel Weiß und klare Kanten. Für alle, die es aufgeräumt mögen.", spiegel: BLAU },
  { id: "shard", name: "Shard", text: "Klassischer Rennlook mit scharfen Kanten. Passt in jede Liga.", spiegel: BLAU },
  { id: "winter", name: "Winter Night", text: "Schnee, Tannen und Lichterketten für deine Rennen im Winter.", saison: true, spiegel: "#fafafa" },
  { id: "knit", name: "Xmas Jumper", text: "Der Weihnachtspulli fürs Auto. Für das letzte Rennen vor den Feiertagen.", saison: true, spiegel: GELB },
  { id: "gift", name: "Gift Wrap", text: "Dein Auto als Geschenk verpackt, mit Schleife auf der Nase.", saison: true, spiegel: GELB },
  { id: "newyear", name: "New Year", text: "Feuerwerk über der Skyline für deinen ersten Start im neuen Jahr.", saison: true, spiegel: GELB },
];
const AUTOS: { id: AutoId; kurz: string; klasse: Lack["klasse"] }[] = [
  { id: "bmwm4gt3", kurz: "BMW M4", klasse: "gt" }, { id: "fer296gt3", kurz: "Ferrari 296", klasse: "gt" }, { id: "por992gt3", kurz: "Porsche 911", klasse: "gt" },
  { id: "f4", kurz: "FIA F4", klasse: "formel" }, { id: "ray", kurz: "Ray FF1600", klasse: "formel" },
];
const ORT = "/lack/1/", MERKER = "gsra_lack_gsra";
const bildname = (a: AutoId, d: string) => `${a}-${d}.webp`;

/** Als gewöhnliche Lackierung, damit „Ins Spiel legen“ genau denselben Weg geht wie bei allen anderen */
export function alsLack(a: AutoId, d: Design): Lack {
  const wagen = AUTOS.findIndex((x) => x.id === a), nr = DESIGNS.indexOf(d);
  return { id: `0095ca00-000${wagen + 1}-4000-8000-${String(nr + 1).padStart(12, "0")}`, titel: `GSRA ${d.name}`, beschreibung: d.text, auto_ordner: PLAENE[a].ordner, auto_name: PLAENE[a].name, klasse: AUTOS[wagen].klasse,
    eigene_nummer: false, kante: 2048, vorschau: `${ORT}kachel/${bildname(a, d.id)}`, bilder: [], pfad: `${ORT}spiel/${bildname(a, d.id)}`, glanz: null, oeffentlich: true, benutzt: 0, gemerkt: 0, am: "", eigen: false, ich_gemerkt: false, person: { id: "", name: "GSRA", bild: null }, gsra: true };
}

/** Design zur Jahreszeit: im Dezember Winter, um den Jahreswechsel Silvester; sonst keins */
function saisonDesign(heute = new Date()): string | null {
  const tag = (heute.getMonth() + 1) * 100 + heute.getDate();
  return tag >= 1227 || tag <= 106 ? "newyear" : tag >= 1201 ? "winter" : null;
}

/** Eigene Lackierung gestalten (werkstatt.ts); der Baustein lädt erst mit dem ersten Klick */
async function werkstatt(auto: AutoId, design?: string, b?: HTMLButtonElement): Promise<void> {
  if (b) b.disabled = true;
  try { await (await import("./werkstatt")).werkstattOeffnen({ knopf: b, auto, design, autos: AUTOS.map(({ id, kurz }) => ({ id, kurz })), designs: DESIGNS.map(({ id, name }) => ({ id, name })) }); }
  catch (e) { console.warn("Werkstatt:", e); toast("Die Werkstatt ließ sich nicht laden. Prüfe deine Verbindung und versuche es noch einmal.", "error"); }
  finally { if (b) b.disabled = false; }
}

export function gsraBibliothek(box: HTMLElement): void {
  const b = betrachter(), kopf = el("div", "lk-kopf"), titel = el("h2", "lk-design"), wagen = el("p", "lk-wagen"), text = el("p", "lk-design-text"), taten = el("div", "lk-taten");
  let gemerkt: string[] = [];
  try { gemerkt = (localStorage.getItem(MERKER) || "").split("|"); } catch { /* gesperrt */ }
  const link = /^([a-z0-9]+)-([a-z]+)$/.exec(new URLSearchParams(location.search).get("gsra") || "");
  let auto = AUTOS.find((a) => a.id === (link?.[1] ?? gemerkt[0]))?.id ?? "bmwm4gt3";
  let design = DESIGNS.find((d) => d.id === (link?.[2] ?? gemerkt[1])) ?? DESIGNS.find((d) => d.id === (saisonDesign() ?? "world"))!;

  type Kachel = { feld: HTMLButtonElement; bild: HTMLImageElement };
  const kachel = (klasse: string, name: string, tun: () => void): Kachel => {
    const feld = el("button", `lk-kachel ${klasse}`), bild = el("img");
    feld.type = "button";
    bild.alt = "";
    bild.width = 320;
    bild.height = 160;
    bild.loading = "lazy";
    bild.decoding = "async";
    feld.append(bild, el("span", "", name));
    feld.addEventListener("click", tun);
    return { feld, bild };
  };
  const autos = AUTOS.map((a) => ({ a, k: kachel("auto", a.kurz, () => { auto = a.id; zeigen(); }) }));
  const designs = DESIGNS.map((d) => ({ d, k: kachel("design", d.name, () => { design = d; zeigen(); }) }));
  const reihe = (klasse: string, name: string, teile: HTMLElement[]) => {
    const g = el("div", `lk-reihe ${klasse}`), r = el("div", "lk-kacheln");
    g.setAttribute("role", "group");
    g.setAttribute("aria-label", name);
    r.append(...teile);
    g.append(el("h3", "", name), r);
    return g;
  };

  function zeigen(): void {
    try { localStorage.setItem(MERKER, `${auto}|${design.id}`); } catch { /* gesperrt */ }
    const an = (k: Kachel, ja: boolean) => { k.feld.classList.toggle("an", ja); k.feld.setAttribute("aria-pressed", String(ja)); };
    for (const { a, k } of autos) { an(k, a.id === auto); k.bild.src = `${ORT}kachel/${bildname(a.id, design.id)}`; }
    for (const { d, k } of designs) { an(k, d === design); k.bild.src = `${ORT}kachel/${bildname(auto, d.id)}`; }
    const l = alsLack(auto, design), adresse = `${ORT}schau/${bildname(auto, design.id)}`;
    titel.textContent = design.name;
    wagen.textContent = PLAENE[auto].name;
    text.textContent = design.text;
    const teilen = el("button", "co-btn lk-teilen");
    teilen.type = "button";
    teilen.title = "Link kopieren";
    teilen.setAttribute("aria-label", "Link kopieren");
    teilen.append(symbol("fa-link"));
    teilen.addEventListener("click", () => void kopieren(`${location.origin}/liveries.html?gsra=${l.pfad.replace(/^.*\/|\.webp$/g, "")}`, "Link kopiert."));
    const anpassen = el("button", "co-btn lk-anpassen");
    anpassen.type = "button";
    anpassen.title = "Dieses Design mit eigenen Texten und Logos weiter gestalten";
    anpassen.append(symbol("fa-pen-ruler"), " Anpassen");
    anpassen.addEventListener("click", () => void werkstatt(auto, design.id, anpassen));
    taten.replaceChildren(spielPlatz(l, "gsra-dialog-btn primary"), anpassen, teilen);
    b.zeigen({ auto, name: `GSRA ${design.name}`, spiegel: design.spiegel, standbild: `${ORT}bild/${bildname(auto, design.id)}`, vorlage: () => vorlageVon(adresse),
      flicken: PLAENE[auto].loecher.length > 5 ? () => vorlageVon(adresse.replace("/schau/", "/flicken/")) : undefined });
  }
  kopf.append(wagen, titel, text, taten);
  b.ueber.append(kopf);
  // In der Saison stehen die Winter-Designs vorn, das übrige Jahr hinten
  const vorn = Boolean(saisonDesign()), leiste = el("div", `lk-designs${vorn ? " saison-zuerst" : ""}`);
  const reihen = [reihe("rennen", "Rennen", designs.filter((x) => !x.d.saison).map((x) => x.k.feld)), reihe("saison", "Winter & Silvester", designs.filter((x) => x.d.saison).map((x) => x.k.feld))];
  leiste.append(...(vorn ? reihen.reverse() : reihen));
  const oben = el("div", "lk-oben"), selbst = el("button", "gsra-dialog-btn primary lk-selbst");
  selbst.type = "button";
  selbst.append(symbol("fa-pen-ruler"), " Selbst gestalten");
  selbst.addEventListener("click", () => void werkstatt(auto, undefined, selbst));
  oben.append(reihe("autos", "Auto", autos.map((x) => x.k.feld)), selbst);
  box.replaceChildren(oben, b.feld, leiste);
  zeigen();
  if (new URLSearchParams(location.search).has("werkstatt")) void werkstatt(auto); // Link zur Werkstatt und Rückkehr von der Anmeldung
  // Bei schmalem Bildschirm die gewählte Kachel ins Bild holen, ohne die Seite zu verschieben
  for (const k of box.querySelectorAll<HTMLElement>(".lk-kachel.an")) { const r = k.closest<HTMLElement>(k.classList.contains("auto") ? ".lk-kacheln" : ".lk-designs"); if (r) r.scrollLeft = k.offsetLeft - (r.clientWidth - k.offsetWidth) / 2; }
}
