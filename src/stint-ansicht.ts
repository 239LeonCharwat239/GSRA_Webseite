// GSRA – Stint-Planer, rechte Seite: Kennzahlen, Zeitleiste je Fahrer, Stintliste zum direkten Ändern, Hinweise und Tipps.
// Jede Änderung an einem Stint macht aus dem automatischen Plan einen eigenen (Rückgängig bringt ihn zurück).
import { auswahl, dauerText, el, frage, icon, knopf, komma, kurz, liter, mehrzahl, rennzeit, startZeit, toast, uhr, zeitpunkt } from "./stint-bausteine";
import { stintDialog, stoppEintragen, weitergebenDialog } from "./stint-dialoge";
import { alsEigene, berechnen, gerechtVerteilen, hinweise, LEERER_STINT, liveAb, MAX_EIGENE, restFuellen, stintZurZeit, verschieben, zahl, type EigenerStint, type Ergebnis, type Plan, type Stint } from "./stint-rechnung";

export type Umgebung = {
  /** Neuer Plan nach einer Änderung hier (Fahrer, eigene Stints); was: für „Rückgängig“ */
  aendern: (neu: Partial<Plan>, was: string) => void;
  zurueck: () => void; kannZurueck: () => boolean; nurAnsehen: () => boolean;
  name: () => string; ich: () => string; linkKopieren: () => void;
};
/** Nach dem Verschieben wandert der Fokus mit dem Stint */
let naechsterFokus: string | null = null;
const farbe = (i: number) => `var(--sp-f${(i % 8) + 1})`;

export function planZeigen(ziel: HTMLElement, p: Plan, u: Umgebung): void {
  // Fokus und Cursor überstehen das Neuzeichnen
  const alt = document.activeElement as HTMLElement | null, fokus = naechsterFokus ?? (alt && ziel.contains(alt) ? alt.dataset.fokus : undefined);
  naechsterFokus = null;
  const e = berechnen(p), zu = u.nurAnsehen();
  ziel.replaceChildren();
  if (e.fehler) {
    const f = el("div", "sp-fehler");
    f.append(icon("fa-triangle-exclamation"), el("span", "", e.fehler));
    ziel.append(f);
    return;
  }
  /** Eigene Stints ändern; im automatischen Plan wird zuerst der Vorschlag übernommen */
  const eigeneBasis = (): Plan => (p.art === "eigen" ? p : { ...p, art: "eigen", eigene: alsEigene(p, e) });
  const setzen = (eigene: EigenerStint[], was: string) => u.aendern({ art: "eigen", eigene }, was);
  const stintSetzen = (i: number, neu: Partial<EigenerStint>, was = "Stint geändert") => setzen(eigeneBasis().eigene.map((x, k) => (k === i ? { ...x, ...neu } : x)), was);

  kopfZeigen(ziel, p, e, u, eigeneBasis, setzen, zu);
  liveZeigen(ziel, p, e);
  kacheln(ziel, p, e);
  zeitleiste(ziel, p, e, (i, fahrer) => stintSetzen(i, { fahrer }, "Fahrer getauscht"), zu);
  werkzeuge(ziel, p, e, u, setzen, zu);
  hinweiseZeigen(ziel, p, e, stintSetzen, zu);
  stintListe(ziel, p, e, eigeneBasis, setzen, stintSetzen, zu);
  tippsZeigen(ziel, p, e);
  if (fokus) ziel.querySelector<HTMLElement>(`[data-fokus="${CSS.escape(fokus)}"]`)?.focus({ preventScroll: true });
}

// ---------- Rennen und „Jetzt“ ----------
function kopfZeigen(ziel: HTMLElement, p: Plan, e: Ergebnis, u: Umgebung, basis: () => Plan, setzen: (x: EigenerStint[], was: string) => void, zu: boolean): void {
  const info = [p.rennen.simulation, p.rennen.fahrzeug, p.rennen.strecke].filter(Boolean), box = el("div", "sp-jetzt"), rennen = el("div", "sp-rennen");
  if (info.length) rennen.append(el("strong", "", info.join(" · ")));
  if (p.rennen.notizen) rennen.append(el("p", "", p.rennen.notizen));
  if (rennen.childElementCount) { box.append(rennen); ziel.append(box); }
  const s0 = startZeit(p);
  if (s0 == null) return;
  const sek = (Date.now() - s0) / 1000, st = stintZurZeit(e, sek);
  if (sek < 0) {
    const t = el("div");
    t.append(el("strong", "", sek > -86400 ? `Start in ${kurz(-sek)}` : `Start am ${new Date(s0).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" })}`), el("span", "", `${e.stints[0] ? `${e.stints[0].fahrer} beginnt um` : "Los geht es um"} ${uhr(s0)} Uhr.`));
    box.append(icon("fa-flag-checkered"), t);
    ziel.append(box);
  }
  if (!st) return;
  const t = el("div"), stelle = st.nr - 1, danach = e.stints[stelle + 1];
  t.append(el("strong", "", `Jetzt laut Plan: ${st.fahrer} · Stint ${st.nr}`),
    el("span", "", st.stopp ? `Nächster Stopp um ${uhr(s0 + st.ende * 1000)} Uhr (in ${kurz(Math.max(0, st.ende - sek))})${danach && danach.fahrerIdx !== st.fahrerIdx ? `, danach fährt ${danach.fahrer}` : ""}.` : `Letzter Stint, Ziel gegen ${uhr(s0 + st.ende * 1000)} Uhr.`));
  box.append(icon("fa-clock"), t);
  if (!zu && st.stopp && !st.gefahren && sek > st.start + 60) box.append(knopf("sp-btn", "fa-wrench", "Auto ist in der Box", () => void (async () => {
    const jetzt = (Date.now() - s0) / 1000, neu = await stoppEintragen(basis(), e, stelle, jetzt);
    if (neu) setzen(neu, "Boxenstopp eingetragen");
  })()));
  ziel.append(box);
}

function liveZeigen(ziel: HTMLElement, p: Plan, e: Ergebnis): void {
  const ab = liveAb(p, e);
  if (!ab) return;
  const live = berechnen(p, 1, 0, ab), box = el("div", "sp-live"), kopf = el("h3", "", "Live-Stand");
  if (p.live.stand) kopf.append(el("small", "", ` · eingetragen ${uhr(Date.parse(p.live.stand))} Uhr`));
  box.append(kopf);
  if (live.fehler) box.append(el("p", "", live.fehler));
  else {
    const erster = live.stints[0], liste = el("ul", "sp-live-liste"), z = (t: string) => liste.append(el("li", "", t));
    const imTank = Math.max(0, Math.floor((p.live.sprit - p.reserve) / p.verbrauch));
    z(`Der Sprit reicht noch für ${mehrzahl(imTank, "Runde", "Runden")}${erster ? `, also bis Runde ${erster.startRunde + Math.min(imTank, erster.runden)}` : ""}.`);
    if (erster?.stopp) z(`Nächster Stopp${startZeit(p) == null ? "" : ` gegen ${zeitpunkt(p, erster.ende, e.rennzeit)} Uhr`} (Rennzeit ${dauerText(erster.ende)}): ${liter(erster.stopp.sprit)} nachtanken${erster.stopp.reifen ? ", Reifen wechseln" : ""}${erster.stopp.fahrerwechsel ? `, Fahrerwechsel zu ${live.stints[1]?.fahrer ?? "–"}` : ""}.`);
    else z("Der Sprit reicht bis ins Ziel, kein weiterer Stopp nötig.");
    const noch = Math.max(0, live.stints.length - 1), geplant = e.stints.filter((s) => s.ende > ab.zeit && s.stopp).length;
    if (noch) z(`Noch ${mehrzahl(noch, "Stopp", "Stopps")} bis zum Ziel, insgesamt ${liter(live.sprit)} nachtanken.`);
    if (geplant !== noch) z(`Das ${Math.abs(noch - geplant) === 1 ? "ist" : "sind"} ${mehrzahl(Math.abs(noch - geplant), "Stopp", "Stopps")} ${noch > geplant ? "mehr" : "weniger"} als geplant.`);
    box.append(liste);
  }
  ziel.append(box);
}

function kacheln(ziel: HTMLElement, p: Plan, e: Ergebnis): void {
  if (!e.stints.length) return; // leerer Plan: noch nichts zu zählen
  const reihe = el("div", "sp-kacheln"), s0 = startZeit(p);
  const k = (titel: string, wert: string, ic: string) => { const x = el("div", "sp-kachel"); x.append(icon(ic), el("strong", "", wert), el("span", "", titel)); reihe.append(x); };
  k("Boxenstopps", String(Math.max(0, e.stints.length - 1)), "fa-wrench");
  k(p.modus === "zeit" ? "Runden (geschätzt)" : "Runden", String(e.runden), "fa-flag-checkered");
  k(s0 == null ? "Renndauer" : "Ziel gegen", s0 == null ? kurz(e.rennzeit) : `${uhr(s0 + e.rennzeit * 1000)} Uhr`, "fa-stopwatch");
  k("Kraftstoff gesamt", liter(e.sprit), "fa-gas-pump");
  k("Zeit in der Box", dauerText(e.boxzeit), "fa-hourglass-half");
  ziel.append(reihe);
}

// ---------- Zeitleiste: eine Zeile je Fahrer ----------
const SCHRITTE = [5, 10, 15, 30, 60, 120, 180, 240, 360];

function zeitleiste(ziel: HTMLElement, p: Plan, e: Ergebnis, tauschen: (i: number, fahrer: number) => void, zu: boolean): void {
  if (!e.stints.length) return;
  const dauer = Math.max(e.rennzeit, p.modus === "zeit" ? p.dauerMin * 60 : 0, 60), s0 = startZeit(p), x = (s: number) => `${(Math.min(1, Math.max(0, s / dauer)) * 100).toFixed(3)}%`;
  const box = el("div", "sp-leiste-rahmen"), leiste = el("div", "sp-leiste");
  leiste.style.minWidth = `${140 + e.stints.length * 21}px`; // genug Platz für jede Nummer, auf dem Handy notfalls zum Schieben
  leiste.setAttribute("role", "group");
  leiste.setAttribute("aria-label", "Zeitleiste der Stints");
  const spuren: HTMLElement[] = [];
  p.fahrer.forEach((f, i) => {
    const seine = e.stints.filter((s) => s.fahrerIdx === i), zeile = el("div", "sp-spur-zeile"), kopf = el("div", "sp-spur-kopf"), spur = el("div", "sp-spur");
    zeile.style.setProperty("--sp-farbe", farbe(i));
    kopf.append(el("strong", "", f.name), el("small", "", seine.length ? `${mehrzahl(seine.length, "Stint", "Stints")} · ${kurz(seine.reduce((a, s) => a + s.ende - s.start, 0))}` : "kein Stint"));
    for (let h = 0; h * 3600 < dauer; h++) {
      const z = f.kann[h];
      if (z !== "n" && z !== "v") continue;
      const b = el("span", `sp-zeitfeld ${z}`);
      b.style.left = x(h * 3600); b.style.width = `calc(${x(Math.min(dauer, (h + 1) * 3600))} - ${x(h * 3600)})`;
      b.title = z === "n" ? `${f.name} kann hier nicht` : `${f.name} kann hier vielleicht`;
      spur.append(b);
    }
    for (const s of seine) spur.append(block(s));
    zeile.append(kopf, spur);
    spuren.push(spur);
    leiste.append(zeile);
  });
  function block(s: Stint): HTMLElement {
    const b = el("button", `sp-block${s.gefahren ? " gefahren" : ""}`, String(s.nr)), i = s.nr - 1;
    b.type = "button";
    b.style.left = x(s.start); b.style.width = `calc(${x(s.ende)} - ${x(s.start)})`;
    b.title = `Stint ${s.nr}: ${s.fahrer}, ${zeitpunkt(p, s.start, dauer)}–${zeitpunkt(p, s.ende, dauer)}, ${mehrzahl(s.runden, "Runde", "Runden")}${zu || s.gefahren || p.fahrer.length < 2 ? "" : "\nZum Tauschen zu einem anderen Fahrer ziehen"}`;
    b.setAttribute("aria-label", b.title.split("\n")[0]);
    let gezogen = false;
    b.addEventListener("click", () => { if (!gezogen) stintFinden(ziel, i); });
    if (zu || s.gefahren || p.fahrer.length < 2) return b;
    b.addEventListener("pointerdown", (ev) => {
      if (ev.button || ev.pointerType === "touch") return;
      gezogen = false;
      const y0 = ev.clientY;
      let auf = s.fahrerIdx;
      const bewegt = (m: PointerEvent) => {
        if (Math.abs(m.clientY - y0) < 8 && !gezogen) return;
        gezogen = true;
        const n = spuren.findIndex((sp) => { const r = sp.getBoundingClientRect(); return m.clientY >= r.top - 4 && m.clientY <= r.bottom + 4; });
        auf = n < 0 ? s.fahrerIdx : n;
        spuren.forEach((sp, k) => sp.classList.toggle("ziel", k === auf && auf !== s.fahrerIdx));
        b.classList.add("zieht");
        b.style.transform = `translateY(${m.clientY - y0}px)`;
      };
      const los = () => {
        window.removeEventListener("pointermove", bewegt); window.removeEventListener("pointerup", los); window.removeEventListener("pointercancel", los);
        spuren.forEach((sp) => sp.classList.remove("ziel"));
        b.classList.remove("zieht"); b.style.transform = "";
        if (gezogen && auf !== s.fahrerIdx) tauschen(i, auf);
      };
      window.addEventListener("pointermove", bewegt); window.addEventListener("pointerup", los); window.addEventListener("pointercancel", los);
    });
    return b;
  }
  // Uhr unten: höchstens neun Striche, auf volle Zeiten gelegt
  const achse = el("div", "sp-achse"), schritt = (SCHRITTE.find((m) => dauer / 60 / m <= 9) ?? 480) * 60, versatz = s0 == null ? 0 : (((new Date(s0).getHours() * 60 + new Date(s0).getMinutes()) * 60) % schritt);
  for (let t = versatz ? schritt - versatz : 0; t <= dauer; t += schritt) { const m = el("span", "", s0 == null ? rennzeit(t) : uhr(s0 + t * 1000)); m.style.left = x(t); if (t / dauer > 0.96) m.className = "rechts"; achse.append(m); }
  const unten = el("div", "sp-spur-zeile sp-achse-zeile");
  unten.append(el("div", "sp-spur-kopf"), achse);
  leiste.append(unten);
  if (e.offen) for (const sp of spuren) { const o = el("span", "sp-offen"); o.style.left = x(e.rennzeit); o.style.width = `calc(100% - ${x(e.rennzeit)})`; sp.append(o); }
  const jetzt = s0 == null ? -1 : (Date.now() - s0) / 1000;
  if (jetzt >= 0 && jetzt <= dauer) for (const sp of spuren) { const l = el("span", "sp-jetzt-strich"); l.style.left = x(jetzt); sp.append(l); }
  box.append(leiste);
  ziel.append(box);
}
function stintFinden(ziel: HTMLElement, i: number): void {
  const z = ziel.querySelector<HTMLElement>(`.sp-stint[data-i="${i}"]`);
  if (!z) return;
  z.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  z.classList.remove("blinkt"); void z.offsetWidth; z.classList.add("blinkt");
  z.querySelector<HTMLElement>("select, input, button")?.focus({ preventScroll: true });
}

// ---------- Leiste über den Stints ----------
async function eigenBeginnen(p: Plan, e: Ergebnis): Promise<EigenerStint[] | null> {
  const wahl = await frage({ icon: "fa-user-pen", title: "Selbst planen", message: "Womit möchtest du anfangen? Du kannst danach jeden Stint ändern.", cancelText: "Abbrechen",
    choices: [{ value: "vorschlag", text: "Mit dem Vorschlag des Planers" }, { value: "leer", text: "Mit einem leeren Plan" }] });
  return wahl === "vorschlag" ? alsEigene(p, e) : wahl === "leer" ? [] : null;
}
function werkzeuge(ziel: HTMLElement, p: Plan, e: Ergebnis, u: Umgebung, setzen: (x: EigenerStint[], was: string) => void, zu: boolean): void {
  const reihe = el("div", "sp-werkzeuge"), schalter = el("div", "sp-art");
  schalter.setAttribute("role", "group");
  schalter.setAttribute("aria-label", "Wie wird geplant?");
  const art = (wert: Plan["art"], name: string, hilfe: string) => {
    const b = el("button", "", name);
    b.type = "button"; b.title = hilfe; b.disabled = zu; b.dataset.fokus = `art-${wert}`;
    b.setAttribute("aria-pressed", String(p.art === wert));
    b.addEventListener("click", () => {
      if (p.art === wert) return;
      if (wert === "auto") u.aendern({ art: "auto" }, "Automatischer Plan"); // die eigenen Stints bleiben gespeichert
      else if (p.eigene.length) u.aendern({ art: "eigen" }, "Eigener Plan");
      else void eigenBeginnen(p, e).then((x) => { if (x) setzen(x, "Eigener Plan"); });
    });
    schalter.append(b);
  };
  art("auto", "Automatisch", "Der Planer teilt alle Stints selbst ein");
  art("eigen", "Selbst planen", "Du legst die Stints an, der Planer rechnet mit");
  reihe.append(schalter);
  if (!zu) {
    const neu = knopf("sp-btn primaer", "fa-plus", "Stint anlegen", () => void (async () => {
      const eigene = p.art === "eigen" ? p.eigene : p.eigene.length ? p.eigene : await eigenBeginnen(p, e);
      if (!eigene) return;
      if (eigene.length >= MAX_EIGENE) { toast(`Ein Plan hat höchstens ${MAX_EIGENE} eigene Stints.`, "info"); return; }
      const b: Plan = { ...p, art: "eigen", eigene };
      stintDialog(b, berechnen(b), null, setzen);
    })());
    neu.dataset.fokus = "neu";
    reihe.append(neu);
    const zurueck = knopf("sp-rund", "fa-rotate-left", "Rückgängig", u.zurueck, true);
    zurueck.disabled = !u.kannZurueck();
    zurueck.dataset.fokus = "zurueck";
    reihe.append(zurueck);
  }
  const weiter = knopf("sp-btn", "fa-share-nodes", "Weitergeben", () => weitergebenDialog(p, e, u.name(), u.ich(), u.linkKopieren));
  weiter.classList.add("sp-rechts");
  reihe.append(weiter);
  ziel.append(reihe);
  if (p.art !== "eigen" || zu) return;
  const zweite = el("div", "sp-kleine-taten");
  if (p.fahrer.length > 1 && p.eigene.length > 1) zweite.append(knopf("sp-link", "fa-scale-balanced", "Fahrer gerecht verteilen", () => setzen(gerechtVerteilen(p), "Fahrer verteilt")));
  if (p.eigene.length) {
    zweite.append(knopf("sp-link", "fa-wand-magic-sparkles", "Vorschlag neu übernehmen", () => setzen(alsEigene({ ...p, art: "auto" }), "Vorschlag übernommen")),
      knopf("sp-link", "fa-eraser", "Leer anfangen", () => setzen([], "Leerer Plan")));
  }
  ziel.append(zweite);
}

function hinweiseZeigen(ziel: HTMLElement, p: Plan, e: Ergebnis, stintSetzen: (i: number, neu: Partial<EigenerStint>, was?: string) => void, zu: boolean): void {
  const alle = hinweise(p, e).sort((a, b) => Number(b.art === "fehler") - Number(a.art === "fehler"));
  if (!alle.length) return;
  const box = el("ul", "sp-hinweise"), zeige = (von: number, bis: number) => alle.slice(von, bis).forEach((h) => {
    const li = el("li", h.art);
    li.append(icon(h.art === "fehler" ? "fa-circle-exclamation" : "fa-triangle-exclamation"), el("span", "", h.text));
    const l = h.loesung, i = (h.stint ?? 0) - 1;
    if (l && !zu && i >= 0) { const b = el("button", "sp-link", l.text); b.type = "button"; b.addEventListener("click", () => stintSetzen(i, l.runden != null ? { runden: l.runden } : { fahrer: l.fahrer ?? null })); li.append(b); }
    box.append(li);
  });
  zeige(0, 4);
  if (alle.length > 4) {
    const li = el("li", "mehr"), b = el("button", "sp-link", `${alle.length - 4} weitere anzeigen`);
    b.type = "button";
    b.addEventListener("click", () => { li.remove(); zeige(4, 60); });
    li.append(b);
    box.append(li);
  }
  ziel.append(box);
}

// ---------- Stintliste ----------
function stintListe(ziel: HTMLElement, p: Plan, e: Ergebnis, basis: () => Plan, setzen: (x: EigenerStint[], was: string) => void, stintSetzen: (i: number, neu: Partial<EigenerStint>, was?: string) => void, zu: boolean): void {
  const liste = el("ol", "sp-stints"), s0 = startZeit(p), jetzt = s0 == null ? -1 : (Date.now() - s0) / 1000, eigen = p.art === "eigen";
  liste.setAttribute("aria-label", "Stints");
  let zieht = -1;
  if (e.stints.length) {
    const k = el("li", "sp-spalten");
    k.setAttribute("aria-hidden", "true");
    for (const t of ["", "Fahrer", "Zeit", "Runden", "Tank (l)", "Reifen", ""]) k.append(el("span", "", t));
    liste.append(k);
  }
  e.stints.forEach((s, i) => {
    const x = eigen ? p.eigene[i] : undefined, li = el("li", "sp-stint"), sperre = zu || s.gefahren;
    li.dataset.i = String(i);
    li.style.setProperty("--sp-farbe", farbe(s.fahrerIdx));
    if (jetzt >= s.start && jetzt < (s.stopp ? s.ende + s.stopp.dauer : s.ende)) li.classList.add("aktuell");
    if (s.gefahren) li.classList.add("gefahren");
    const nr = el("span", "sp-nr", String(s.nr));

    const fahrer = auswahl(p.fahrer.map((f, k) => [String(k), f.name] as const), String(s.fahrerIdx));
    fahrer.disabled = sperre; fahrer.dataset.fokus = `fahrer-${i}`; fahrer.setAttribute("aria-label", `Fahrer von Stint ${s.nr}`);
    fahrer.addEventListener("change", () => stintSetzen(i, { fahrer: Number(fahrer.value) }, "Fahrer getauscht"));

    const zeit = el("div", "sp-zeit");
    zeit.append(el("strong", "", `${zeitpunkt(p, s.start, e.rennzeit)} – ${zeitpunkt(p, s.ende, e.rennzeit)}`), el("small", "", `${kurz(s.ende - s.start)}, bis Runde ${s.startRunde + s.runden}`));

    const runden = el("div", "sp-runden"), feld = el("input"), stufe = (d: number, sym: string, was: string) => {
      const b = knopf("", sym, `Stint ${s.nr}: ${was}`, () => stintSetzen(i, { runden: Math.max(1, s.runden + d) }), true);
      b.disabled = sperre || (d < 0 && s.runden <= 1); b.dataset.fokus = `${was}-${i}`;
      return b;
    };
    feld.type = "text"; feld.inputMode = "numeric"; feld.maxLength = 4; feld.value = String(s.runden); feld.disabled = sperre; feld.dataset.fokus = `runden-${i}`;
    feld.setAttribute("aria-label", `Runden in Stint ${s.nr}`);
    feld.title = x?.runden == null ? "Automatisch: so lang der Tank reicht oder bis ins Ziel" : "Von dir festgelegt. Leeren stellt auf automatisch.";
    if (x?.runden != null) runden.classList.add("fest");
    feld.addEventListener("focus", () => feld.select());
    feld.addEventListener("change", () => { const t = feld.value.trim(), n = Math.round(Number(t)); if (!t) stintSetzen(i, { runden: null }); else if (n > 0) stintSetzen(i, { runden: Math.min(2000, n) }); else feld.value = String(s.runden); });
    runden.append(stufe(-1, "fa-minus", "eine Runde weniger"), feld, stufe(1, "fa-plus", "eine Runde mehr"), el("small", "", "Runden"));
    if (s.runden > s.moeglich) { runden.classList.add("zuviel"); feld.title = `Der Sprit reicht nur für ${s.moeglich}`; }

    const tank = el("label", `sp-tank${x?.sprit != null ? " fest" : ""}`), tf = el("input");
    tf.type = "text"; tf.inputMode = "decimal"; tf.maxLength = 6; tf.value = komma(s.spritStart); tf.disabled = sperre; tf.dataset.fokus = `tank-${i}`;
    tf.setAttribute("aria-label", `Sprit zu Beginn von Stint ${s.nr} in Litern`);
    tf.title = x?.sprit == null ? "Automatisch: so viel, wie der Stint braucht" : "Von dir festgelegt. Leeren stellt auf automatisch.";
    tf.addEventListener("focus", () => tf.select());
    tf.addEventListener("change", () => { const t = tf.value.trim(), n = zahl(t, 0, p.tank, NaN); if (!t) stintSetzen(i, { sprit: null }); else if (!Number.isNaN(n)) stintSetzen(i, { sprit: n }); else tf.value = komma(s.spritStart); });
    tank.append(tf, el("small", "", "l im Tank"));

    const reifen = el("button", `sp-reifen${s.reifenNeu ? " neu" : ""}`);
    reifen.type = "button"; reifen.disabled = sperre || i === 0; reifen.dataset.fokus = `reifen-${i}`;
    reifen.setAttribute("aria-pressed", String(s.reifenNeu));
    reifen.title = i === 0 ? "Zum Start sind die Reifen neu" : s.reifenNeu ? "Neue Reifen beim Stopp davor. Klicken: Reifen drauflassen" : `Reifen bleiben drauf (${s.reifenAlter} Runden alt). Klicken: neue Reifen`;
    reifen.append(icon(s.reifenNeu ? "fa-circle-check" : "fa-circle-notch"), el("span", "", s.reifenNeu ? "Neue Reifen" : `Reifen ${s.reifenAlter} R. alt`));
    reifen.addEventListener("click", () => stintSetzen(i, { reifen: !s.reifenNeu }, "Reifen geändert"));

    const mehr = knopf("sp-rund", "fa-ellipsis", `Stint ${s.nr} bearbeiten`, () => { const b = basis(); stintDialog(b, berechnen(b), i, setzen); }, true);
    mehr.disabled = zu; mehr.dataset.fokus = `mehr-${i}`;
    li.append(nr, fahrer, zeit, runden, tank, reifen, mehr);

    const marken = [x?.tempo === "sparen" ? "Sprit sparen" : x?.tempo === "nass" ? "Nass" : "", x?.rundenzeit != null ? "Eigene Rundenzeit" : "", x?.spotter != null ? `Spotter ${p.fahrer[x.spotter]?.name ?? ""}` : "", s.gefahren ? "Gefahren" : "", x?.notiz ?? ""].filter(Boolean);
    if (marken.length) { const m = el("div", "sp-marken"); marken.forEach((t) => m.append(el("em", "", t))); li.append(m); }

    // Reihenfolge ändern: am Griff ziehen oder mit den Pfeiltasten
    if (eigen && !sperre && p.eigene.length > 1) {
      nr.classList.add("griff"); nr.tabIndex = 0; nr.title = "Ziehen oder Pfeiltasten: Reihenfolge ändern"; nr.dataset.fokus = `griff-${i}`;
      nr.setAttribute("role", "button"); nr.setAttribute("aria-label", `Stint ${s.nr} verschieben, Pfeil hoch oder runter`);
      const schieben = (nach: number) => { if (nach >= 0 && nach < e.stints.length && !e.stints[nach].gefahren) { naechsterFokus = `griff-${nach}`; setzen(verschieben(p.eigene, i, nach), "Reihenfolge geändert"); } };
      nr.addEventListener("keydown", (ev) => { if (ev.key === "ArrowUp" || ev.key === "ArrowDown") { ev.preventDefault(); schieben(i + (ev.key === "ArrowUp" ? -1 : 1)); } });
      nr.draggable = true;
      nr.addEventListener("dragstart", (ev) => { zieht = i; li.classList.add("zieht"); if (ev.dataTransfer) { ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", String(i)); ev.dataTransfer.setDragImage(li, 20, 20); } });
      nr.addEventListener("dragend", () => { zieht = -1; liste.querySelectorAll(".zieht, .drauf").forEach((q) => q.classList.remove("zieht", "drauf")); });
      li.addEventListener("dragover", (ev) => { if (zieht < 0 || zieht === i) return; ev.preventDefault(); liste.querySelectorAll(".drauf").forEach((q) => q.classList.remove("drauf")); li.classList.add("drauf"); });
      li.addEventListener("drop", (ev) => { ev.preventDefault(); if (zieht >= 0 && zieht !== i) setzen(verschieben(p.eigene, zieht, i), "Reihenfolge geändert"); });
    }
    liste.append(li);
    if (s.stopp) {
      const st = el("li", "sp-stopp-zeile"), teile = [`${dauerText(s.stopp.dauer)}`, s.stopp.sprit > 0.05 ? `+${liter(s.stopp.sprit)}` : "ohne Tanken", s.stopp.reifen ? "neue Reifen" : "", s.stopp.fahrerwechsel ? `${e.stints[i + 1]?.fahrer ?? "Wechsel"} steigt ein` : ""].filter(Boolean);
      st.append(icon("fa-wrench"), el("span", "", `Boxenstopp ${teile.join(" · ")}`));
      liste.append(st);
    }
  });
  ziel.append(liste);

  if (e.offen) {
    const box = el("div", "sp-offen-box"), t = el("div");
    t.append(el("strong", "", e.stints.length ? `Bis zum Ziel fehlen noch ${kurz(e.offen.sekunden)}` : "Dein Plan ist noch leer"), el("span", "", e.stints.length ? `Das sind ungefähr ${mehrzahl(e.offen.runden, "Runde", "Runden")}.` : "Lege deinen ersten Stint an, oder lass den Planer alles einteilen."));
    box.append(t);
    if (!zu) {
      box.append(knopf("sp-btn primaer", "fa-plus", "Stint anhängen", () => setzen([...p.eigene, { ...LEERER_STINT }], "Stint angehängt")), knopf("sp-btn", "fa-wand-magic-sparkles", e.stints.length ? "Rest automatisch füllen" : "Automatisch füllen", () => setzen(restFuellen(p), "Rest gefüllt")));
    }
    ziel.append(box);
  } else if (e.zuviel) {
    const box = el("div", "sp-offen-box"), t = el("div");
    t.append(el("strong", "", `${mehrzahl(e.zuviel, "Stint liegt", "Stints liegen")} hinter dem Ziel`), el("span", "", "Das Rennen ist vorher zu Ende."));
    box.append(t);
    if (!zu) box.append(knopf("sp-btn", "fa-trash", e.zuviel === 1 ? "Entfernen" : "Alle entfernen", () => setzen(p.eigene.slice(0, p.eigene.length - e.zuviel), "Überzählige Stints entfernt")));
    ziel.append(box);
  }
}

// ---------- Tipps: gerechnet, ohne KI ----------
export function empfehlungen(p: Plan, e: Ergebnis): string[] {
  const out: string[] = [], stopps = e.stints.length - 1, auto: Plan = { ...p, art: "auto" }, basis = p.art === "auto" ? e : berechnen(auto);
  if (p.art === "auto" && stopps > 0) for (let prozent = 0.5; prozent <= 20; prozent += 0.5) {
    const test = berechnen(p, 1 - prozent / 100);
    if (!test.fehler && test.stints.length - 1 < stopps) { out.push(`Mit ${komma(prozent)} % weniger Verbrauch (${komma(p.verbrauch * (1 - prozent / 100), 2)} statt ${komma(p.verbrauch, 2)} l je Runde) sparst du einen Boxenstopp.`); break; }
  }
  if (p.art === "eigen" && !e.offen && !basis.fehler && !p.eigene.some((x) => x.ist || x.tempo !== "normal" || x.rundenzeit != null)) {
    const mehr = e.stints.length - basis.stints.length, zeit = e.rennzeit - basis.rennzeit;
    if (mehr > 0) out.push(`Dein Plan hat ${mehrzahl(mehr, "Stopp", "Stopps")} mehr als nötig. Vollere Tanks sparen die Zeit in der Box.`);
    else if (p.modus === "runden" && zeit > 5) out.push(`Der automatische Plan wäre etwa ${dauerText(zeit)} schneller im Ziel.`);
    else if (p.modus === "zeit" && basis.runden > e.runden) out.push(`Der automatische Plan käme auf ${mehrzahl(basis.runden - e.runden, "Runde", "Runden")} mehr.`);
  }
  const letzter = e.stints[e.stints.length - 1], vorletzter = e.stints[e.stints.length - 2], voll = Math.floor((p.tank - p.reserve) / p.verbrauch);
  if (letzter && vorletzter?.stopp && !e.offen && letzter.runden < voll * 0.35) out.push(`Der letzte Stint hat nur ${mehrzahl(letzter.runden, "Runde", "Runden")}. Genau hier lohnt sich Sprit sparen am meisten.`);
  const zeiten = p.fahrer.map((_, i) => e.stints.reduce((a, s) => a + (s.fahrerIdx === i ? s.ende - s.start : 0), 0));
  if (p.fahrer.length > 1 && e.stints.length >= p.fahrer.length && !e.offen) {
    const max = Math.max(...zeiten), min = Math.min(...zeiten);
    if (min === 0) out.push(`${p.fahrer[zeiten.indexOf(0)].name} fährt in diesem Plan gar nicht.`);
    else if (max > min * 1.3) out.push(`${p.fahrer[zeiten.indexOf(max)].name} fährt ${kurz(max - min)} länger als ${p.fahrer[zeiten.indexOf(min)].name}.`);
  } else if (p.fahrer.length > e.stints.length && !e.offen) out.push(`Bei ${mehrzahl(e.stints.length, "Stint", "Stints")} kommen nicht alle ${p.fahrer.length} Fahrer dran.`);
  if (p.reserve < p.verbrauch * 0.5) out.push("Die Reserve ist kleiner als eine halbe Runde. Plane mehr Puffer für Verkehr und eine Zusatzrunde ein.");
  if (!p.parallel && stopps > 0) { const gewinn = e.boxzeit - berechnen({ ...p, parallel: true }).boxzeit; if (gewinn >= 5) out.push(`Darf dein Team Tanken, Reifen und Fahrerwechsel gleichzeitig machen, sparst du etwa ${dauerText(gewinn)} in der Box.`); }
  if (p.modus === "zeit") out.push("Zeitrennen enden erst, wenn der Führende nach Ablauf der Zeit über die Linie fährt. Plane Sprit für eine Runde mehr ein.");
  return out;
}

function tippsZeigen(ziel: HTMLElement, p: Plan, e: Ergebnis): void {
  const tipps = empfehlungen(p, e), box = el("div", "sp-tipps"), kopf = el("h3"), liste = el("ul");
  if (!e.stints.length) return;
  kopf.append(icon("fa-headset"), " Tipps zur Strategie");
  // Vollgas gegen Sprit sparen, für das ganze Rennen gerechnet
  const auto: Plan = { ...p, art: "auto" }, voll = berechnen(auto), spar = p.sparProzent > 0 ? berechnen(auto, 1 - p.sparProzent / 100, p.sparVerlust) : null;
  if (spar && !spar.fehler && !voll.fehler) {
    const diff = p.modus === "runden" ? voll.rennzeit - spar.rennzeit : spar.runden - voll.runden, gleich = Math.abs(diff) < 1, um = p.modus === "runden" ? dauerText(Math.abs(diff)) : mehrzahl(Math.abs(diff), "Runde", "Runden");
    liste.append(el("li", diff >= 1 ? "gut" : "", `${komma(p.sparProzent)} % Sprit sparen (je Runde ${komma(p.sparVerlust)} s langsamer): ${mehrzahl(spar.stints.length - 1, "Stopp", "Stopps")} statt ${voll.stints.length - 1}. ${gleich ? "Beides ist gleich schnell, Vollgas ist einfacher." : diff > 0 ? `Sparen bringt ${um} Vorsprung.` : `Vollgas bleibt ${um} vorn.`}`));
  }
  tipps.forEach((t) => liste.append(el("li", "", t)));
  if (!liste.childElementCount) return;
  box.append(kopf, liste);
  ziel.append(box);
}
