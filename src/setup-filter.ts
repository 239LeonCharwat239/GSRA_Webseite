// Setup Hub: Filter Simulation → Fahrzeug → Strecke → Layout → Wetter (Wunsch 29.12.) und die Vorschläge im Hochladen-Fenster.
// setups.js meldet die geladenen Setups (setzen) und fragt je Setup nach (passt). Der Filter steht in der Adresse, damit man
// ihn als Link teilen kann: setups.html?sim=iRacing&strecke=…&layout=…&wetter=nass
import { gleichesLayout, ortVon, RALLYE, streckenVon, WETTER, wetterPasst, wetterText, zerlegen, type Wetter } from "./strecken-daten.ts";

type Setup = { simulation?: string | null; car_model?: string | null; track_name?: string | null; wetter?: string | null; setup_type?: string | null };
type Stand = { sim: string; auto: string; strecke: string; layout: string; wetter: Wetter | "" };
type Feld = keyof Stand;

declare global {
  interface Window {
    gsraSetupFilter?: {
      setzen: (setups: Setup[], sims: { key: string; label: string }[]) => void;
      /** 0 = nein, sonst je höher, desto genauer (Wetter genau vor ähnlich) */
      passt: (s: Setup) => number;
      aktiv: () => boolean;
      loeschen: () => void;
      strecken: (sim: string) => string[];
      layouts: (sim: string, strecke: string) => string[];
      wetter: (sim: string) => { wert: string; text: string; erklaert: string }[];
      wetterMarke: (s: Setup) => { text: string; icon: string } | null;
    };
  }
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;
const simVon = (s: Setup) => s.simulation || "iRacing";
const stand: Stand = { sim: "", auto: "", strecke: "", layout: "", wetter: "" };
let setups: Setup[] = [], simListe: { key: string; label: string }[] = [];

const teile = new WeakMap<Setup, { strecke: string; layout: string; ort: string }>();
function teil(s: Setup) {
  let t = teile.get(s);
  if (!t) {
    const z = zerlegen(s.track_name || "", simVon(s));
    teile.set(s, t = { ...z, ort: ortVon(z.strecke) });
  }
  return t;
}

/** Gehört das Setup zur gewählten Strecke? Mit Simulation zählt der genaue Name (auch „… 2009“), sonst der Ort */
function streckePasst(s: Setup, strecke: string): boolean {
  const t = teil(s);
  if (t.strecke === strecke) return true;
  if (!stand.sim) return t.ort === ortVon(strecke);
  // frühere Schreibweisen: steht der Name nicht in der Liste, entscheidet der Ort
  return t.ort === ortVon(strecke) && !streckenVon(stand.sim).some((x) => x.name === t.strecke);
}

/** Passt ein Setup? „ohne“ lässt ein Feld weg – so stimmen die Zahlen in den Auswahllisten */
function wert(s: Setup, ohne?: Feld): number {
  if (ohne !== "sim" && stand.sim && simVon(s) !== stand.sim) return 0;
  if (ohne !== "auto" && stand.auto && s.car_model !== stand.auto) return 0;
  if (ohne !== "strecke" && stand.strecke && !streckePasst(s, stand.strecke)) return 0;
  if (ohne !== "layout" && ohne !== "strecke" && stand.layout && !gleichesLayout(teil(s).layout, stand.layout)) return 0;
  return ohne !== "wetter" && stand.wetter ? wetterPasst(stand.wetter, s.wetter, s.setup_type) : 2;
}

/** Namen mit Anzahl der Setups; gleiche Namen werden zusammengezählt */
function zaehlen(ohne: Feld, name: (s: Setup) => string): Map<string, number> {
  const m = new Map<string, number>();
  for (const s of setups) {
    const n = wert(s, ohne) ? name(s) : "";
    if (n) m.set(n, (m.get(n) ?? 0) + 1);
  }
  return m;
}

const nachName = (a: string, b: string) => a.localeCompare(b, "de");
function option(wertText: string, text: string, zahl = 0): HTMLOptionElement {
  const o = document.createElement("option");
  o.value = wertText;
  o.textContent = zahl ? `${text} (${zahl})` : text;
  o.dataset.name = text;
  if (zahl) o.dataset.zahl = String(zahl);
  return o;
}
/** Auswahlliste füllen: oben alles mit Setups, darunter der Rest der offiziellen Liste */
function fuellen(id: string, alle: string, gewaehlt: string, mit: Map<string, number>, rest: string[], titel: [string, string], text = (n: string) => n) {
  const feld = $<HTMLSelectElement>(id);
  if (!feld) return;
  const teileListe: Node[] = [option("", alle)];
  const namen = [...mit.keys()].sort((a, b) => nachName(text(a), text(b))), uebrig = rest.filter((n) => !mit.has(n));
  if (gewaehlt && !mit.has(gewaehlt) && !uebrig.includes(gewaehlt)) uebrig.push(gewaehlt);
  const gruppe = (label: string, liste: Node[]) => {
    const g = document.createElement("optgroup");
    g.label = label;
    g.append(...liste);
    return g;
  };
  const a = namen.map((n) => option(n, text(n), mit.get(n))), b = uebrig.sort((x, y) => nachName(text(x), text(y))).map((n) => option(n, text(n)));
  if (a.length) teileListe.push(uebrig.length ? gruppe(titel[0], a) : a[0], ...(uebrig.length ? [] : a.slice(1)));
  if (b.length) teileListe.push(a.length || titel[1] ? gruppe(titel[1], b) : b[0]);
  feld.replaceChildren(...teileListe);
  feld.value = gewaehlt;
  feld.closest(".sh-feld")?.classList.toggle("gesetzt", Boolean(gewaehlt));
}

/** Alle Layouts der gewählten Strecke: aus der offiziellen Liste und aus den Setups */
function layoutsHier(): { bekannt: string[]; mit: Map<string, number> } {
  const bekannt = stand.sim ? streckenVon(stand.sim).find((x) => x.name === stand.strecke)?.layouts ?? [] : [];
  const mit = new Map<string, number>();
  if (stand.strecke) for (const s of setups) {
    const l = wert(s, "layout") ? teil(s).layout : "";
    if (!l) continue;
    const name = bekannt.find((x) => gleichesLayout(x, l)) ?? [...mit.keys()].find((x) => gleichesLayout(x, l)) ?? l;
    mit.set(name, (mit.get(name) ?? 0) + 1);
  }
  return { bekannt, mit };
}

function zeichnen() {
  const label = new Map(simListe.map((s) => [s.key, s.label]));
  fuellen("shSim", "Alle Simulationen", stand.sim, zaehlen("sim", simVon), simListe.map((s) => s.key), ["Mit Setups", "Weitere Simulationen"], (k) => label.get(k) ?? k);
  fuellen("shAuto", "Alle Fahrzeuge", stand.auto, zaehlen("auto", (s) => s.car_model || ""), [], ["", ""]);
  const namen = stand.sim ? streckenVon(stand.sim).map((x) => x.name) : [...new Set(simListe.flatMap((s) => streckenVon(s.key)).map((x) => ortVon(x.name)))];
  // früher anders benannte Strecken unter dem heutigen Namen zählen
  const heute = (s: Setup) => { const t = teil(s); return !stand.sim ? t.ort : namen.includes(t.strecke) ? t.strecke : namen.find((n) => ortVon(n) === t.ort) ?? t.strecke; };
  fuellen("shStrecke", "Alle Strecken", stand.strecke, zaehlen("strecke", heute), namen, ["Mit Setups", "Noch ohne Setup"]);
  const { bekannt, mit } = layoutsHier(), feld = $<HTMLSelectElement>("shLayout");
  if (stand.layout && !mit.has(stand.layout)) for (const n of [...mit.keys(), ...bekannt]) if (gleichesLayout(n, stand.layout)) { stand.layout = n; break; }
  const leer = !stand.strecke ? "Erst Strecke wählen" : bekannt.length + mit.size ? "Alle Layouts" : "Nur ein Layout";
  fuellen("shLayout", leer, stand.layout, mit, bekannt, ["Mit Setups", "Noch ohne Setup"]);
  if (feld) feld.disabled = !stand.strecke || !(bekannt.length + mit.size);

  const box = $("shWetter");
  if (box) {
    const rallye = stand.sim ? RALLYE.has(stand.sim) : setups.some((s) => s.wetter === "schnee");
    const knopf = (w: Wetter | "", text: string, icon: string, titel: string) => {
      const b = document.createElement("button"), i = document.createElement("i"), t = document.createElement("span");
      b.type = "button";
      b.dataset.wetter = w;
      b.title = titel;
      b.className = stand.wetter === w ? "active" : "";
      b.setAttribute("aria-pressed", String(stand.wetter === w));
      i.className = `fa-solid ${icon}`;
      t.textContent = text;
      b.append(i, t);
      return b;
    };
    const fokus = box.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.wetter : undefined;
    box.replaceChildren(knopf("", "Jedes Wetter", "fa-earth-europe", "Setups für jedes Wetter zeigen"),
      ...WETTER.filter((w) => !w.nur || rallye).map((w) => knopf(w.wert, w.kurz, w.icon, `${w.text}: ${w.erklaert}`)));
    if (fokus !== undefined) box.querySelector<HTMLElement>(`[data-wetter="${fokus}"]`)?.focus({ preventScroll: true });
  }
  const weg = $("shFilterWeg");
  if (weg) weg.hidden = !aktiv();
}
const aktiv = () => (Object.values(stand) as string[]).some(Boolean);

function geaendert() {
  const u = new URL(location.href);
  for (const k of Object.keys(stand) as Feld[]) stand[k] ? u.searchParams.set(k, stand[k]) : u.searchParams.delete(k);
  history.replaceState(null, "", u.pathname + u.search + u.hash);
  zeichnen();
  document.dispatchEvent(new Event("gsra-setup-filter"));
}

function waehlen(feld: Feld, neu: string) {
  if (feld === "wetter") stand.wetter = neu as Wetter | "";
  else stand[feld] = neu;
  if (feld === "sim") {
    // dieselbe Strecke in der neuen Simulation behalten, wenn es sie dort gibt
    const ort = stand.strecke && ortVon(stand.strecke);
    stand.strecke = !ort ? "" : !neu ? ort : streckenVon(neu).find((x) => ortVon(x.name) === ort)?.name ?? "";
    stand.layout = "";
    if (stand.auto && !setups.some((s) => s.car_model === stand.auto && (!neu || simVon(s) === neu))) stand.auto = "";
    if (stand.wetter === "schnee" && neu && !RALLYE.has(neu)) stand.wetter = "";
  }
  if (feld === "strecke") stand.layout = "";
  geaendert();
}

// Aus der Adresse: nur bekannte Simulationen und Wetterstufen, übrige Texte kurz; angezeigt wird alles als Text
const kurz = (v: string | null) => (v ?? "").replace(/[\u0000-\u001f\u007f<>`]/g, "").trim().slice(0, 120);
function ausAdresse() {
  const p = new URLSearchParams(location.search), w = p.get("wetter");
  const sim = kurz(p.get("sim"));
  stand.sim = streckenVon(sim).length ? sim : "";
  stand.auto = kurz(p.get("auto"));
  stand.strecke = kurz(p.get("strecke"));
  stand.layout = stand.strecke ? kurz(p.get("layout")) : "";
  stand.wetter = WETTER.find((x) => x.wert === w)?.wert ?? "";
}

function starten() {
  ausAdresse();
  for (const [id, feld] of [["shSim", "sim"], ["shAuto", "auto"], ["shStrecke", "strecke"], ["shLayout", "layout"]] as const) {
    $<HTMLSelectElement>(id)?.addEventListener("change", (e) => waehlen(feld, (e.target as HTMLSelectElement).value));
  }
  $("shWetter")?.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("[data-wetter]");
    if (b) waehlen("wetter", b.dataset.wetter ?? "");
  });
  $("shFilterWeg")?.addEventListener("click", () => window.gsraSetupFilter?.loeschen());
  window.gsraSetupFilter = {
    setzen: (neu, sims) => { setups = neu; simListe = sims; zeichnen(); },
    passt: (s) => wert(s),
    aktiv,
    loeschen: () => { Object.assign(stand, { sim: "", auto: "", strecke: "", layout: "", wetter: "" }); geaendert(); },
    strecken: (sim) => streckenVon(sim).map((x) => x.name),
    layouts: (sim, strecke) => streckenVon(sim).find((x) => x.name === strecke.trim())?.layouts ?? [],
    wetter: (sim) => WETTER.filter((w) => !w.nur || RALLYE.has(sim)),
    wetterMarke: (s) => { const text = wetterText(s.wetter); return text ? { text, icon: WETTER.find((w) => w.wert === s.wetter)!.icon } : null; },
  };
}
starten();
