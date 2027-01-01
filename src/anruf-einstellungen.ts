// Einstellungen für Anrufe: Mikrofon, Kamera, Klänge – mit Test für alles (Pegel, Vorschau, Testton).
// Geht im Anruf und davor. Mikrofon und Kamera öffnen sich vor dem Anruf nur auf Knopfdruck und gehen mit dem Fenster wieder aus.

import { auswahlFeld, el, fenster, knopf, schalter, symbol } from "./gruppen-fenster";
import { geraeteLesen, kameraOeffnen, kannWeich, klangLaut, merke, merken, mikrofonOeffnen, modus, pegelmesser, schwelle, sparen, TASTE, tastenName, weichzeichnen, type Fehlt, type Messer, type Modus } from "./anruf-geraete";
import { klang, KLINGELTOENE, vorhoeren, vorhoerenStoppen } from "./klaenge";
import type { Guete } from "./anruf-verbindung";
import type { Sparen } from "./anruf-bild";

export type Reiter = "mikrofon" | "kamera" | "klaenge";
export interface Umgebung {
  /** Mikrofon des laufenden Anrufs, sonst null */ mikro: () => MediaStream | null;
  /** Kamera des laufenden Anrufs, sonst null */ kamera: () => MediaStream | null;
  mikroNeu: () => void; kameraNeu: () => void; /** Bildqualität oder Spiegelung geändert */ bildNeu: () => void; ausgabeNeu: () => void; modusNeu: () => void; schwelleNeu: (db: number) => void;
  guete: () => Guete & { kameraHoehe: number; schirmHoehe: number }; frei: () => boolean;
}

export const MIKRO_SATZ: Record<Exclude<Fehlt, "">, string> = {
  keins: "Hier ist kein Mikrofon angeschlossen. Du hörst die anderen und kannst schreiben und reagieren.",
  gesperrt: "Das Mikrofon ist gesperrt. Erlaube es im Browser, bis dahin hörst du nur zu.",
  belegt: "Das Mikrofon lässt sich gerade nicht öffnen. Vielleicht benutzt es ein anderes Programm.",
};
export const KAMERA_SATZ: Record<Exclude<Fehlt, "">, string> = {
  keins: "Hier ist keine Kamera angeschlossen. Du siehst die anderen, sie sehen dein Profilbild.",
  gesperrt: "Die Kamera ist gesperrt. Erlaube sie im Browser und tippe noch einmal auf die Kamera.",
  belegt: "Die Kamera lässt sich gerade nicht öffnen. Meistens benutzt sie ein anderes Programm.",
};

/** Schieberegler mit Überschrift und Wert daneben */
export function regler(titel: string, von: number, bis: number, wert: number, text: (n: number) => string, dann: (n: number) => void): { feld: HTMLElement; ein: HTMLInputElement } {
  const feld = el("label", "an-regler"), ein = el("input"), aus = el("output");
  ein.type = "range";
  ein.min = String(von);
  ein.max = String(bis);
  ein.value = String(Math.round(wert));
  const zeigen = () => { aus.textContent = text(Number(ein.value)); ein.setAttribute("aria-valuetext", aus.textContent); };
  ein.addEventListener("input", () => { zeigen(); dann(Number(ein.value)); });
  zeigen();
  feld.append(el("strong", "", titel), ein, aus);
  return { feld, ein };
}

export async function einstellungen(u: Umgebung, start: Reiter = "mikrofon"): Promise<void> {
  let messer: Messer | null = null, uhr = 0, eigenesMikro: MediaStream | null = null, vorschau: MediaStream | null = null, offen = true, mikroNr = 0, kameraNr = 0, tasteWeg: (() => void) | null = null;
  const mikroAus = () => { messer?.ende(); messer = null; eigenesMikro?.getTracks().forEach((t) => t.stop()); eigenesMikro = null; };
  const kameraAus = () => { vorschau?.getTracks().forEach((t) => t.stop()); vorschau = null; };
  const { box } = fenster("Ton und Bild", "fa-sliders", "an-einstellungen", () => { offen = false; clearInterval(uhr); tasteWeg?.(); mikroAus(); kameraAus(); vorhoerenStoppen(); navigator.mediaDevices?.removeEventListener?.("devicechange", neuLesen); });
  const reiter = el("div", "gr-reiter"), seiten = {} as Record<Reiter, HTMLElement>, tasten = {} as Record<Reiter, HTMLButtonElement>;
  reiter.setAttribute("role", "tablist");
  const zeigen = (r: Reiter) => { for (const k of Object.keys(seiten) as Reiter[]) { seiten[k].hidden = k !== r; tasten[k].classList.toggle("aktiv", k === r); tasten[k].setAttribute("aria-selected", String(k === r)); tasten[k].tabIndex = k === r ? 0 : -1; } if (r !== "klaenge") vorhoerenStoppen(); if (r !== "kamera") vorschauZeigen(false); };
  const NAMEN: [Reiter, string][] = [["mikrofon", "Mikrofon"], ["kamera", "Kamera und Bild"], ["klaenge", "Klänge"]];
  for (const [k, titel] of NAMEN) {
    const b = el("button", "", titel), s = el("div", "an-seite");
    b.type = "button";
    b.id = `anReiter-${k}`;
    b.setAttribute("role", "tab");
    s.setAttribute("role", "tabpanel");
    s.setAttribute("aria-labelledby", b.id);
    b.addEventListener("click", () => zeigen(k));
    tasten[k] = b;
    seiten[k] = s;
    reiter.append(b);
  }
  reiter.addEventListener("keydown", (e) => {
    const i = NAMEN.findIndex(([k]) => tasten[k] === document.activeElement), weiter = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (i < 0 || !weiter) return;
    const [k] = NAMEN[(i + weiter + NAMEN.length) % NAMEN.length];
    zeigen(k);
    tasten[k].focus();
  });
  box.append(reiter, seiten.mikrofon, seiten.kamera, seiten.klaenge);

  // ---------- Geräte auswählen ----------
  const wahlen = { mikro: el("div"), kamera: el("div"), ausgabe: el("div") };
  async function geraete(): Promise<void> {
    const g = await geraeteLesen(), m = merken();
    if (!offen) return;
    const wahl = (ziel: HTMLElement, titel: string, liste: MediaDeviceInfo[], jetzt: string | undefined, fehlt: string, dann: (id: string) => void) => {
      const echte = liste.filter((x) => x.deviceId && x.deviceId !== "default" && x.deviceId !== "communications");
      if (g.bekannt && !liste.length && fehlt) { ziel.replaceChildren(el("p", "gr-hinweis an-fehlt", fehlt)); return; }
      if (!echte.length) { ziel.replaceChildren(); return; }
      const f = auswahlFeld(titel, "", [["", "Standard des Geräts"], ...echte.map((x, i): [string, string] => [x.deviceId, x.label || `${titel} ${i + 1}`])], jetzt ?? "");
      f.wahl.addEventListener("change", () => dann(f.wahl.value));
      ziel.replaceChildren(f.feld);
    };
    wahl(wahlen.mikro, "Mikrofon", g.mikros, m.mikro, "Hier ist kein Mikrofon angeschlossen.", (id) => { merke({ mikro: id || undefined }); mikroWechseln(); });
    wahl(wahlen.kamera, "Kamera", g.kameras, m.kamera, "Hier ist keine Kamera angeschlossen.", (id) => { merke({ kamera: id || undefined }); if (vorschau) void vorschauZeigen(true); u.kameraNeu(); });
    wahl(wahlen.ausgabe, "Lautsprecher", "setSinkId" in HTMLMediaElement.prototype ? g.lautsprecher : [], m.ausgabe, "", (id) => { merke({ ausgabe: id || undefined }); u.ausgabeNeu(); });
  }
  const neuLesen = () => void geraete();
  navigator.mediaDevices?.addEventListener?.("devicechange", neuLesen);

  // ---------- Mikrofon ----------
  const pegel = el("div", "an-pegel"), fuellung = el("i"), marke = el("b"), pegelSatz = el("p", "gr-hinweis an-pegelsatz", "");
  pegel.setAttribute("aria-hidden", "true");
  pegel.append(fuellung, marke);
  const anteil = (db: number) => Math.max(0, Math.min(1, (db + 70) / 55)); // −70 bis −15 dB, wie der Regler darunter
  const testen = knopf("Mikrofon testen", "secondary", async () => {
    if (eigenesMikro) { mikroAus(); testZeigen(); return; }
    const nr = ++mikroNr, { strom, fehlt } = await mikrofonOeffnen();
    if (!offen || nr !== mikroNr) { strom?.getTracks().forEach((t) => t.stop()); return; }
    if (fehlt) { pegelSatz.textContent = MIKRO_SATZ[fehlt]; return; }
    eigenesMikro = strom;
    messer = strom ? pegelmesser(strom) : null;
    testZeigen();
    void geraete(); // jetzt verrät der Browser auch die Namen
  });
  // Sich selbst hören: vier Sekunden aufnehmen und gleich abspielen. Bleibt auf diesem Gerät
  const probe = knopf("Aufnehmen und anhören", "secondary", async () => {
    const quelle = u.mikro() ?? eigenesMikro ?? (await mikrofonOeffnen()).strom;
    if (!quelle || !offen || typeof MediaRecorder !== "function") { pegelSatz.textContent = "Die Probeaufnahme geht hier gerade nicht."; return; }
    const geliehen = quelle !== u.mikro() && quelle !== eigenesMikro, rekorder = new MediaRecorder(quelle), teile: Blob[] = [];
    probe.disabled = true;
    probe.textContent = "Sprich jetzt …";
    rekorder.ondataavailable = (e) => teile.push(e.data);
    rekorder.onstop = () => {
      if (geliehen) quelle.getTracks().forEach((t) => t.stop());
      const url = URL.createObjectURL(new Blob(teile, { type: rekorder.mimeType })), a = new Audio(url), fertig = () => { URL.revokeObjectURL(url); probe.disabled = false; probe.textContent = "Aufnehmen und anhören"; };
      if (!offen) { fertig(); return; }
      probe.textContent = "So hören dich die anderen";
      const ziel = merken().ausgabe, mitZiel = a as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
      a.onended = a.onerror = fertig;
      void (ziel && mitZiel.setSinkId ? mitZiel.setSinkId(ziel).catch(() => {}) : Promise.resolve()).then(() => a.play().catch(fertig));
    };
    rekorder.start();
    window.setTimeout(() => { if (rekorder.state !== "inactive") rekorder.stop(); }, 4000);
  });
  let letzterWert = -90, stilleSeit = 0;
  function testZeigen(): void {
    const imAnruf = Boolean(u.mikro());
    testen.hidden = imAnruf;
    testen.textContent = eigenesMikro ? "Test beenden" : "Mikrofon testen";
    pegel.hidden = !messer;
    pegelSatz.textContent = messer ? "Sag etwas: Der Balken schlägt aus, wenn dein Mikrofon dich hört." : imAnruf ? "" : "Prüfe vor dem Anruf, ob man dich hört.";
    stilleSeit = Date.now();
  }
  function mikroWechseln(): void {
    u.mikroNeu();
    if (eigenesMikro) { mikroAus(); testen.click(); } else window.setTimeout(anrufMikro, 900);
  }
  /** Im Anruf zeigt der Balken das Mikrofon, das gerade benutzt wird */
  function anrufMikro(): void {
    const s = u.mikro();
    if (!offen || eigenesMikro) return;
    messer?.ende();
    messer = s ? pegelmesser(s) : null;
    testZeigen();
  }
  uhr = window.setInterval(() => {
    if (!messer || seiten.mikrofon.hidden) return;
    const db = messer.db();
    letzterWert = db > letzterWert ? db : letzterWert + (db - letzterWert) * 0.3;
    fuellung.style.transform = `scaleX(${anteil(letzterWert).toFixed(3)})`;
    pegel.classList.toggle("durch", modus() !== "stimme" || db > schwelle());
    if (db > -60) stilleSeit = Date.now();
    else if (Date.now() - stilleSeit > 6000 && !pegelSatz.dataset.still) { pegelSatz.dataset.still = "1"; pegelSatz.textContent = "Es kommt nichts an. Ist das richtige Mikrofon gewählt und nicht am Gerät stumm geschaltet?"; }
    if (db > -45 && pegelSatz.dataset.still) { delete pegelSatz.dataset.still; testZeigen(); }
  }, 70);

  const empfindlich = regler("Ab wann zählt es als Sprechen?", -70, -15, schwelle(), (n) => (n < -55 ? "sehr leise" : n < -42 ? "leise" : n < -30 ? "normal" : "laut"), (n) => { merke({ schwelle: n }); marke.style.left = `${anteil(n) * 100}%`; u.schwelleNeu(n); });
  empfindlich.feld.classList.add("an-schwelle");
  marke.style.left = `${anteil(schwelle()) * 100}%`;
  const taste = el("div", "an-tastenwahl"), tasteKnopf = knopf(tastenName(merken().taste ?? TASTE), "secondary", () => {
    tasteWeg?.();
    tasteKnopf.textContent = "Taste drücken …";
    const hoeren = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      tasteWeg?.();
      if (e.code && e.code !== "Escape") merke({ taste: e.code });
      tasteKnopf.textContent = tastenName(merken().taste ?? TASTE);
    };
    addEventListener("keydown", hoeren, true);
    tasteWeg = () => { removeEventListener("keydown", hoeren, true); tasteWeg = null; };
  });
  taste.append(el("strong", "", "Sprechtaste"), tasteKnopf, el("small", "", "Halten zum Sprechen, auf dem Handy den Mikrofon-Knopf. Die Taste wirkt nur, solange die GSRA im Vordergrund ist. Beim Fahren nimm „Beim Sprechen“."));
  const art = auswahlFeld("Wann hören dich die anderen?", "", [["offen", "Immer, solange das Mikrofon an ist"], ["stimme", "Beim Sprechen (Sprachaktivierung)"], ["taste", "Nur mit gedrückter Sprechtaste"]], modus());
  const artZeigen = () => { empfindlich.feld.hidden = marke.hidden = modus() !== "stimme"; taste.hidden = modus() !== "taste"; };
  art.wahl.addEventListener("change", () => { merke({ modus: art.wahl.value as Modus }); artZeigen(); u.modusNeu(); });
  artZeigen();
  const m = merken(), ton = (titel: string, text: string, name: "rauschen" | "echo" | "pegel") => {
    const s = schalter(titel, text, m[name] !== false, true, `anruf-${name}`);
    s.feld.addEventListener("change", () => { merke({ [name]: s.feld.checked }); mikroWechseln(); });
    return s.zeile;
  };
  const proben = el("div", "an-proben");
  proben.append(testen, probe);
  seiten.mikrofon.append(wahlen.mikro, pegel, pegelSatz, proben, art.feld, empfindlich.feld, taste,
    ton("Geräusche unterdrücken", "Lüfter, Pedale und Tastatur werden leiser", "rauschen"), ton("Echo unterdrücken", "Aus nur mit Kopfhörern, sonst hören sich die anderen selbst", "echo"), ton("Lautstärke angleichen", "Leises wird lauter, Lautes leiser", "pegel"),
    el("p", "gr-hinweis", merken().vermittler ? "Dieser Anruf läuft verschlüsselt über einen Vermittler. Deine IP-Adresse bleibt verborgen." : "Anrufe laufen verschlüsselt direkt zwischen euren Geräten. Die anderen im Anruf können deine IP-Adresse sehen."));

  // ---------- Kamera ----------
  const bild = el("video", "an-vorschau"), bildSatz = el("p", "gr-hinweis", ""), g = u.guete();
  bild.muted = bild.autoplay = bild.playsInline = true;
  bild.hidden = true;
  const qualitaet = auswahlFeld("Bildqualität", "Gesendet wird immer nur, was die anderen wirklich sehen. Ein verdecktes Bild kostet nichts", [["auto", "Automatisch (empfohlen)"], ["beste", "Immer so scharf wie möglich"], ["sparen", "Daten sparen, zum Beispiel unterwegs"]], sparen());
  qualitaet.wahl.addEventListener("change", () => { merke({ sparen: qualitaet.wahl.value as Sparen }); u.bildNeu(); });
  const spiegel = schalter("Mein Bild spiegeln", "Nur für dich. Die anderen sehen dich richtig herum", !m.ungespiegelt, true, "anruf-spiegel");
  spiegel.feld.addEventListener("change", () => { merke({ ungespiegelt: !spiegel.feld.checked }); bild.classList.toggle("gerade", !spiegel.feld.checked); u.bildNeu(); });
  bild.classList.toggle("gerade", m.ungespiegelt === true);
  const vor = auswahlFeld("Vor dem Anruf einstellen", "Zeigt dir vorher dein Bild, dein Mikrofon und deine Geräte", [["video", "Nur bei Videoanrufen"], ["immer", "Vor jedem Anruf"], ["nie", "Nie, sofort anrufen"]], m.vorher ?? "video");
  vor.wahl.addEventListener("change", () => merke({ vorher: vor.wahl.value as "immer" | "video" | "nie" }));
  const vorschauKnopf = knopf("Kamera testen", "secondary", () => void vorschauZeigen(!vorschau));
  const weich = schalter("Hintergrund weichzeichnen", "Das macht deine Kamera oder dein Betriebssystem selbst", m.weich === true, true, "anruf-weich");
  weich.zeile.hidden = !kannWeich(u.kamera()?.getVideoTracks()[0]);
  weich.feld.addEventListener("change", () => { merke({ weich: weich.feld.checked }); for (const t of [vorschau, u.kamera()]) { const spur = t?.getVideoTracks()[0]; if (spur && kannWeich(spur)) void weichzeichnen(spur, weich.feld.checked); } });
  async function vorschauZeigen(an: boolean): Promise<void> {
    const nr = ++kameraNr; // nur die letzte Anfrage zählt, sonst bliebe bei einem Doppelklick eine Kamera an
    kameraAus();
    bild.srcObject = null;
    bild.hidden = true;
    vorschauKnopf.textContent = "Kamera testen";
    bildSatz.textContent = "";
    if (!an) return;
    const { strom, fehlt } = await kameraOeffnen(u.guete());
    if (!offen || nr !== kameraNr || seiten.kamera.hidden) { strom?.getTracks().forEach((t) => t.stop()); return; }
    if (fehlt) { bildSatz.textContent = KAMERA_SATZ[fehlt]; return; }
    vorschau = strom;
    bild.srcObject = strom;
    bild.hidden = false;
    vorschauKnopf.textContent = "Test beenden";
    bildSatz.textContent = "So sehen dich die anderen. Die Vorschau sieht nur du.";
    weich.zeile.hidden = !kannWeich(strom?.getVideoTracks()[0]);
    void geraete();
  }
  seiten.kamera.append(wahlen.kamera, bild, bildSatz, vorschauKnopf, qualitaet.feld, spiegel.zeile, weich.zeile, vor.feld,
    el("p", "gr-hinweis", `Dein Bild: Kamera bis ${g.kameraHoehe}p, Bildschirm bis ${g.schirmHoehe}p mit ${g.bilderSchirm} Bildern je Sekunde.${u.frei() ? " Mit Pole: Kamera in 1080p und Bildschirm mit 60 Bildern." : ""}`));

  // ---------- Klänge ----------
  const liste = el("div", "an-toene"), nochAn = () => ({ laut: klangLaut(), ausgabe: merken().ausgabe });
  liste.setAttribute("role", "radiogroup");
  liste.setAttribute("aria-label", "Klingelton");
  const gewaehlt = () => merken().melodie ?? KLINGELTOENE[0].id;
  for (const k of KLINGELTOENE) {
    const zeile = el("div", "an-ton-zeile"), wahl = el("button", "an-ton-wahl"), text = el("span");
    wahl.type = "button";
    wahl.setAttribute("role", "radio");
    wahl.dataset.ton = k.id;
    text.append(el("strong", "", k.name), el("small", "", k.art));
    wahl.append(symbol("fa-check"), text);
    wahl.addEventListener("click", () => { merke({ melodie: k.id }); toeneZeigen(); });
    const hoeren = (gruppe: boolean) => {
      const b = el("button", "an-hoeren"), icon = gruppe ? "fa-users" : "fa-play", titel = `${k.name} anhören${gruppe ? ", Fassung für Gruppenanrufe" : ""}`;
      b.type = "button";
      b.title = titel;
      b.setAttribute("aria-label", titel);
      b.append(symbol(icon));
      b.addEventListener("click", () => {
        if (b.classList.contains("an")) { vorhoerenStoppen(); return; }
        liste.querySelectorAll(".an-hoeren.an").forEach((x) => x.classList.remove("an"));
        b.classList.add("an");
        b.replaceChildren(symbol("fa-stop"));
        vorhoeren({ ...nochAn(), melodie: k.id, gruppe }, () => { b.classList.remove("an"); b.replaceChildren(symbol(icon)); });
      });
      return b;
    };
    zeile.append(wahl, hoeren(false), hoeren(true));
    liste.append(zeile);
  }
  const toeneZeigen = () => liste.querySelectorAll<HTMLButtonElement>(".an-ton-wahl").forEach((b) => { const an = b.dataset.ton === gewaehlt(); b.classList.toggle("gewaehlt", an); b.setAttribute("aria-checked", String(an)); });
  toeneZeigen();
  const klingel = schalter("Klingeln", "Bei eingehenden Anrufen den Klingelton spielen", !m.leise, true, "klingelton");
  klingel.feld.addEventListener("change", () => merke({ leise: !klingel.feld.checked }));
  const imAnruf = schalter("Klänge im Anruf", "Wenn jemand kommt oder geht, die Hand hebt oder reagiert", !m.ohneKlaenge, true, "anruf-klaenge");
  imAnruf.feld.addEventListener("change", () => merke({ ohneKlaenge: !imAnruf.feld.checked }));
  const lauter = regler("Lautstärke der Klänge", 0, 100, klangLaut() * 100, (n) => `${n} %`, (n) => merke({ klangLaut: n / 100 }));
  lauter.ein.addEventListener("change", () => klang("nachricht", nochAn()));
  const kopfzeile = el("h4", "", "Klingelton");
  seiten.klaenge.append(wahlen.ausgabe, knopf("Lautsprecher testen", "secondary", () => klang("test", nochAn())), kopfzeile, liste, lauter.feld, klingel.zeile, imAnruf.zeile);

  zeigen(start);
  anrufMikro();
  await geraete();
}
