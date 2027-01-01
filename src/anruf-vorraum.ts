// Kurz vor dem Anruf: sich selbst sehen, Mikrofon, Kamera und Lautsprecher wählen, erst dann klingelt es bei den anderen.
// Kamera und Mikrofon gehen mit dem Fenster wieder aus; der Anruf öffnet sie dann selbst.

import { el, fenster, knopf, symbol } from "./gruppen-fenster";
import { geraeteLesen, kameraOeffnen, merke, merken, mikrofonOeffnen, pegelmesser, type Fehlt, type Messer } from "./anruf-geraete";
import { KAMERA_SATZ, MIKRO_SATZ } from "./anruf-einstellungen";
import type { Guete } from "./anruf-verbindung";

export type Vorher = "immer" | "video" | "nie";
export const vorher = (): Vorher => { const v = merken().vorher; return v === "immer" || v === "nie" ? v : "video"; };
export interface Start { video: boolean; stumm: boolean }

/** null = abgebrochen */
export function vorraum(o: { titel: string; video: boolean; guete: Guete & { kameraHoehe: number }; gesicht: HTMLElement; mehr: () => void }): Promise<Start | null> {
  return new Promise((fertig) => {
    let offen = true, kamera: MediaStream | null = null, mikro: MediaStream | null = null, messer: Messer | null = null, mitBild = o.video, stumm = false, nrK = 0, nrM = 0, antwort: Start | null = null;
    const aus = (s: MediaStream | null) => s?.getTracks().forEach((t) => t.stop());
    const { box, zu } = fenster(o.titel, o.video ? "fa-video" : "fa-phone", "an-vorraum", () => {
      offen = false;
      clearInterval(uhr);
      messer?.ende();
      aus(kamera);
      aus(mikro);
      navigator.mediaDevices?.removeEventListener?.("devicechange", neuLesen);
      fertig(antwort);
    });
    const buehne = el("div", "an-vor-buehne"), bild = el("video"), satz = el("p", "an-vor-satz"), pegel = el("div", "an-pegel"), fuellung = el("i");
    bild.muted = bild.autoplay = bild.playsInline = true;
    bild.hidden = true;
    satz.setAttribute("role", "status");
    pegel.setAttribute("aria-hidden", "true");
    pegel.append(fuellung);
    const rund = (titel: string, tun: () => void) => { const b = el("button", "an-knopf"); b.type = "button"; b.title = titel; b.addEventListener("click", tun); return b; };
    const mikroKnopf = rund("Mikrofon", () => { stumm = !stumm; zeigen(); }), kameraKnopf = rund("Kamera", () => { mitBild = !mitBild; zeigen(); void kameraLaden(); });
    const leiste = el("div", "an-vor-leiste");
    leiste.append(mikroKnopf, kameraKnopf);
    buehne.append(o.gesicht, bild, leiste);
    const wahlen = el("div", "an-vor-wahlen");

    const melden = (f: Fehlt, was: "mikro" | "kamera") => { satz.textContent = f ? (was === "mikro" ? MIKRO_SATZ : KAMERA_SATZ)[f] : ""; };
    function zeigen(): void {
      mikroKnopf.replaceChildren(symbol(stumm || !mikro ? "fa-microphone-slash" : "fa-microphone"));
      mikroKnopf.classList.toggle("an", !stumm && Boolean(mikro));
      mikroKnopf.setAttribute("aria-label", stumm ? "Mikrofon einschalten" : "Stumm beitreten");
      kameraKnopf.replaceChildren(symbol(mitBild ? "fa-video" : "fa-video-slash"));
      kameraKnopf.classList.toggle("an", mitBild);
      kameraKnopf.setAttribute("aria-label", mitBild ? "Kamera ausschalten" : "Kamera einschalten");
      bild.hidden = !mitBild || !kamera;
      pegel.hidden = !messer || stumm;
    }
    async function kameraLaden(): Promise<void> {
      const nr = ++nrK;
      aus(kamera);
      kamera = null;
      bild.srcObject = null;
      if (mitBild) {
        const { strom, fehlt } = await kameraOeffnen(o.guete);
        if (!offen || nr !== nrK || !mitBild) { aus(strom); return; }
        kamera = strom;
        bild.srcObject = strom;
        melden(fehlt, "kamera");
        void geraete();
      } else satz.textContent = "";
      zeigen();
    }
    async function mikroLaden(): Promise<void> {
      const nr = ++nrM;
      messer?.ende();
      messer = null;
      aus(mikro);
      mikro = null;
      const { strom, fehlt } = await mikrofonOeffnen();
      if (!offen || nr !== nrM) { aus(strom); return; }
      mikro = strom;
      messer = strom ? pegelmesser(strom) : null;
      if (fehlt) melden(fehlt, "mikro");
      zeigen();
      void geraete();
    }
    async function geraete(): Promise<void> {
      const g = await geraeteLesen(), m = merken();
      if (!offen) return;
      const zeile = (icon: string, titel: string, liste: MediaDeviceInfo[], jetzt: string | undefined, dann: (id: string) => void): HTMLElement | null => {
        const echte = liste.filter((x) => x.deviceId && x.deviceId !== "default" && x.deviceId !== "communications");
        if (!echte.length) return null;
        const f = el("label", "an-vor-wahl"), wahl = el("select");
        wahl.setAttribute("aria-label", titel);
        wahl.append(new Option(`${titel}: Standard`, ""), ...echte.map((x, i) => new Option(x.label || `${titel} ${i + 1}`, x.deviceId, false, x.deviceId === jetzt)));
        wahl.addEventListener("change", () => dann(wahl.value));
        f.append(symbol(icon), wahl);
        return f;
      };
      wahlen.replaceChildren(...[
        zeile("fa-microphone", "Mikrofon", g.mikros, m.mikro, (id) => { merke({ mikro: id || undefined }); void mikroLaden(); }),
        zeile("fa-video", "Kamera", g.kameras, m.kamera, (id) => { merke({ kamera: id || undefined }); if (mitBild) void kameraLaden(); }),
        zeile("fa-volume-high", "Lautsprecher", "setSinkId" in HTMLMediaElement.prototype ? g.lautsprecher : [], m.ausgabe, (id) => merke({ ausgabe: id || undefined })),
      ].filter((x): x is HTMLElement => Boolean(x)));
    }
    const neuLesen = () => void geraete();
    navigator.mediaDevices?.addEventListener?.("devicechange", neuLesen);
    let wert = 0;
    const uhr = window.setInterval(() => {
      if (!messer || stumm) return;
      const neu = Math.max(0, Math.min(1, (messer.db() + 70) / 55));
      wert = neu > wert ? neu : wert + (neu - wert) * 0.3;
      fuellung.style.transform = `scaleX(${wert.toFixed(3)})`;
    }, 70);

    const direkt = el("label", "an-vor-direkt"), haken = el("input");
    haken.type = "checkbox";
    direkt.append(haken, " Beim nächsten Mal direkt anrufen");
    const unten = el("div", "gsra-dialog-actions"), mehr = el("button", "an-testen", "Alle Einstellungen");
    mehr.type = "button";
    mehr.addEventListener("click", o.mehr);
    const los = knopf("Jetzt anrufen", "primary", () => { if (haken.checked) merke({ vorher: "nie" }); antwort = { video: mitBild, stumm }; zu(); });
    unten.append(knopf("Abbrechen", "secondary", zu), los);
    box.append(buehne, pegel, satz, wahlen, direkt, unten, mehr);
    zeigen();
    los.focus();
    void (async () => { await mikroLaden(); if (offen && mitBild) await kameraLaden(); })();
  });
}
