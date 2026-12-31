// GSRA – „Live am Auto“: Wer in einem Malprogramm arbeitet, wählt hier seine Datei. Nach jedem Speichern zeigt das 3D-Auto
// sofort den neuen Stand. Die Datei bleibt auf dem Gerät: Die Seite sieht nur nach, ob sie sich geändert hat, und liest sie neu.
// Kann der Browser das nicht (Firefox, Handy), gibt es stattdessen den Knopf „Neu einlesen“.
import { auswahlFeld, el, fenster, knopf, symbol, toast, w } from "./gruppen-fenster";
import { betrachter } from "./lack-betrachter";
import { autoIdZu, PLAENE } from "./lack-vorlage";
import { vorlageLesen } from "./lackierungen";

/** So oft wird nachgesehen (nur, solange die Seite zu sehen ist) */
const TAKT = 1200;
const ARTEN = { description: "Lackierung (TGA, PNG)", accept: { "image/x-tga": [".tga"], "image/png": [".png"], "image/webp": [".webp"], "image/jpeg": [".jpg", ".jpeg"] } };

/** Ruft beiNeu bei jeder neuen Fassung auf. beiNeu meldet false, wenn die Datei noch halb geschrieben ist – dann noch ein Versuch */
export function dateiVerfolgen(griff: FileSystemFileHandle, beiNeu: (d: File) => Promise<boolean>, beiWeg: () => void): () => void {
  let stand = "", laeuft = false, zu = false, versuche = 0;
  const marke = (d: File) => `${d.lastModified}|${d.size}`;
  const nachsehen = async () => {
    if (laeuft || zu || document.hidden) return;
    laeuft = true;
    try {
      const erst = await griff.getFile();
      if (marke(erst) !== stand) {
        await new Promise((r) => window.setTimeout(r, 120)); // Programme schreiben große Dateien in Stücken
        const d = await griff.getFile();
        if (marke(d) === marke(erst) && !zu && ((await beiNeu(d)) || ++versuche > 4)) { stand = marke(d); versuche = 0; }
      }
    } catch { if (!zu) beiWeg(); } finally { laeuft = false; }
  };
  const uhr = window.setInterval(() => void nachsehen(), TAKT), gleich = () => void nachsehen();
  document.addEventListener("visibilitychange", gleich);
  void nachsehen();
  return () => { zu = true; window.clearInterval(uhr); document.removeEventListener("visibilitychange", gleich); };
}

export function liveFenster(hochladen: (datei: File, ordner: string) => void): void {
  const waehler = w.showOpenFilePicker as undefined | ((o: object) => Promise<FileSystemFileHandle[]>);
  let halt: (() => void) | null = null, datei: File | null = null, gezeigt = "";
  const f = fenster("Live am Auto", "fa-tower-broadcast", "lk-dialog lk-live", () => { halt?.(); b.weg(); });
  const b = betrachter({ sofort: true, nummer: false }), flaeche = Object.assign(el("canvas"), { width: 2048, height: 2048 });
  const wahl = auswahlFeld("Auto", "", [], ""), stand = el("p", "lk-live-stand"), buehne = el("div", "lk-live-buehne"), leer = el("button", "lv-dropzone lk-live-leer"), eingabe = el("input", "lk-versteckt");
  wahl.wahl.append(...Object.values(PLAENE).map((p) => new Option(p.name, p.ordner)));
  try { const letztes = localStorage.getItem("gsra_lack_auto") || ""; if (autoIdZu(letztes)) wahl.wahl.value = letztes; } catch { /* gesperrt */ }
  stand.setAttribute("role", "status");
  const melden = (icon: string, text: string) => stand.replaceChildren(symbol(icon), ` ${text}`);
  const zeigen = () => {
    const auto = autoIdZu(wahl.wahl.value);
    if (!auto || !datei) return;
    gezeigt = auto;
    b.zeigen({ auto, name: datei.name.replace(/\.\w+$/, ""), vorlage: async () => flaeche });
  };
  const lesen = async (d: File, leise = false): Promise<boolean> => {
    try {
      const v = await vorlageLesen(d), erstes = !datei;
      flaeche.getContext("2d")!.drawImage(v.flaeche, 0, 0, 2048, 2048);
      datei = d;
      leer.hidden = true;
      b.feld.hidden = false;
      for (const k of [andere, neu, hoch]) k.hidden = k === neu && Boolean(halt);
      if (erstes || gezeigt !== autoIdZu(wahl.wahl.value)) zeigen(); else b.gemalt();
      const uhr = new Date().toLocaleTimeString("de-DE");
      melden(halt ? "fa-circle lk-puls" : "fa-circle-check", halt ? `${d.name} wird verfolgt. Neuester Stand von ${uhr} Uhr.` : `${d.name} eingelesen um ${uhr} Uhr.`);
      return true;
    } catch (e) {
      if (!leise) { toast((e as Error).message, "error"); melden("fa-triangle-exclamation", (e as Error).message); }
      return false;
    }
  };
  const verfolgen = (griff: FileSystemFileHandle) => {
    halt?.();
    let fehler = 0;
    halt = dateiVerfolgen(griff, async (d) => { const ok = await lesen(d, fehler < 4); fehler = ok ? 0 : fehler + 1; return ok; }, () => melden("fa-triangle-exclamation", "Die Datei ist gerade nicht lesbar. Sobald sie wieder da ist, geht es weiter."));
  };
  const waehlen = async () => {
    if (!waehler) { eingabe.click(); return; }
    try { const [griff] = await waehler.call(window, { types: [ARTEN], multiple: false }); if (griff) verfolgen(griff); } catch (e) { if ((e as Error).name !== "AbortError") eingabe.click(); }
  };
  eingabe.type = "file";
  eingabe.accept = ".tga,image/png,image/jpeg,image/webp";
  eingabe.tabIndex = -1;
  eingabe.setAttribute("aria-label", "Datei wählen");
  eingabe.addEventListener("change", () => { const d = eingabe.files?.[0]; eingabe.value = ""; if (d) { halt?.(); halt = null; void lesen(d); } });
  leer.type = "button";
  leer.append(symbol("fa-file-image"), el("strong", "", "Deine Datei wählen oder hierher ziehen"), el("small", "", "TGA, PNG, JPG oder WebP · 2048 × 2048 Pixel · bleibt auf deinem Gerät"));
  leer.addEventListener("click", () => void waehlen());
  buehne.addEventListener("dragover", (e) => { e.preventDefault(); leer.classList.add("drag"); });
  buehne.addEventListener("dragleave", () => leer.classList.remove("drag"));
  buehne.addEventListener("drop", (e) => {
    e.preventDefault();
    leer.classList.remove("drag");
    const teil = e.dataTransfer?.items[0], d = e.dataTransfer?.files[0], griff = (teil as unknown as { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> })?.getAsFileSystemHandle?.();
    if (!griff) { if (d) { halt?.(); halt = null; void lesen(d); } return; }
    void griff.then((g) => { if (g?.kind === "file") verfolgen(g as FileSystemFileHandle); });
  });
  wahl.wahl.addEventListener("change", zeigen);
  b.feld.hidden = true;
  const andere = knopf("Andere Datei", "secondary", () => void waehlen()), neu = knopf("Neu einlesen", "secondary", () => eingabe.click()), hoch = knopf("Hochladen", "primary", () => { if (datei) { const d = datei, ordner = wahl.wahl.value; f.zu(); hochladen(d, ordner); } });
  for (const k of [andere, neu, hoch]) k.hidden = true;
  const knoepfe = el("div", "gsra-dialog-actions"), oben = el("div", "lk-live-oben");
  oben.append(el("p", "co-form-note", waehler ? "Male in deinem Programm weiter. Nach jedem Speichern zeigt das Auto sofort den neuen Stand." : "Male in deinem Programm weiter. Hast du gespeichert, klicke auf „Neu einlesen“ und wähle die Datei noch einmal."), wahl.feld);
  buehne.append(leer, b.feld, eingabe);
  knoepfe.append(andere, neu, hoch);
  f.box.append(oben, buehne, stand, knoepfe);
}
