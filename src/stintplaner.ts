// GSRA – Stint-Planer (Pole und Alliance): Formular, Konto und Team. Gerechnet wird in stint-rechnung.ts, gezeichnet in
// stint-ansicht.ts. Pläne liegen im Konto (SQL 045) und werden mit dem Team live abgeglichen. Jede Eingabe wird beim Laden auf
// sinnvolle Grenzen geprüft (pruefen), alle Texte werden mit textContent ausgegeben. Teilen per Link (#plan=…) geht weiterhin.
// Aus der GSRA-App (Reiter „Sprit & Stint“): gemessene Werte kommen per Link (#messwerte=…) und werden erst nach Bestätigung
// übernommen (stint-messwerte.ts). Aus dem Rennkalender (#rennen=<Event>): legt einen fertigen Plan an.
import { messwerteLesen } from "./stint-messwerte";
import { rennenAusZeile, rennenKennung } from "./renn-dauer";
import { el, frage, icon, knopf, komma, mehrzahl, rundenzeitText, stundenMinuten, toast, zeitLesen } from "./stint-bausteine";
import { berechnen, MAX_FAHRER, neuerFahrer, ohneFahrer, pruefen, STANDARD, zahl, type Fahrer, type Plan } from "./stint-rechnung";
import { planZeigen, type Umgebung } from "./stint-ansicht";
import { zeitenDialog } from "./stint-dialoge";

const SPEICHER = "gsra_stintplaner_v1";

const feld = (name: string) => document.querySelector<HTMLInputElement>(`#spFormular [name="${name}"]`);
const sb = () => (window as any).supabaseClient;

// ---------- Formular ----------
/** Der geltende Plan. Eigene Stints, Planungsart und Verfügbarkeit stehen nicht im Formular und bleiben hier erhalten. */
let aktuell: Plan = pruefen(STANDARD);

function planAusFormular(): Plan {
  const wert = (n: string) => feld(n)?.value ?? "", dezimal = (n: string) => Number(wert(n).replace(",", "."));
  const minuten = (n: string) => stundenMinuten(wert(n)) ?? 0;
  const fahrer: Fahrer[] = [...document.querySelectorAll<HTMLElement>(".sp-fahrer-zeile")].map((z) => {
    const v = Number((z.querySelector<HTMLInputElement>(".sp-fahrer-verbrauch")?.value || "").replace(",", "."));
    return {
      name: (z.querySelector<HTMLInputElement>(".sp-fahrer-name")?.value || "").trim(),
      rundenzeit: zeitLesen(z.querySelector<HTMLInputElement>(".sp-fahrer-zeit")?.value || ""), verbrauch: v > 0 ? v : null, kann: z.dataset.kann ?? "",
    };
  });
  const liveAktiv = Boolean(feld("liveAktiv")?.checked), start = wert("start");
  return pruefen({
    ...aktuell,
    modus: (document.querySelector<HTMLInputElement>('#spFormular [name="modus"]:checked')?.value as Plan["modus"]) || "zeit",
    dauerMin: zahl(wert("dauerStd"), 0, 33, 0) * 60 + zahl(wert("dauerMin"), 0, 59, 0),
    runden: Number(wert("runden")), start, startUtc: start === aktuell.start ? aktuell.startUtc : "",
    rundenzeit: zeitLesen(wert("rundenzeit")) ?? undefined, verbrauch: dezimal("verbrauch"), tank: dezimal("tank"), reserve: dezimal("reserve"),
    reifenRunden: Number(wert("reifenRunden")), boxgasse: dezimal("boxgasse"), tankrate: dezimal("tankrate"), reifenzeit: dezimal("reifenzeit"),
    fahrerwechsel: dezimal("fahrerwechsel"), parallel: Boolean(feld("parallel")?.checked),
    fahrer, stintsAmStueck: Number(wert("stintsAmStueck")), sparProzent: dezimal("sparProzent"), sparVerlust: dezimal("sparVerlust"),
    nassProzent: dezimal("nassProzent"), nassVerlust: dezimal("nassVerlust"),
    regeln: { amStueck: minuten("regelAmStueck"), gesamt: minuten("regelGesamt"), mindestens: minuten("regelMindestens"), pause: minuten("regelPause") },
    rennen: { simulation: wert("simulation"), fahrzeug: wert("fahrzeug"), strecke: wert("strecke"),
      notizen: (document.querySelector<HTMLTextAreaElement>('#spFormular [name="notizen"]')?.value ?? "") },
    live: {
      aktiv: liveAktiv, rennzeitMin: stundenMinuten(wert("liveZeit")) ?? 0, runde: Number(wert("liveRunde")) || 0,
      sprit: dezimal("liveSprit") || 0, stand: liveAktiv ? (aktuell.live.stand || new Date().toISOString()) : "",
    },
  });
}

function fahrerZeile(f: Fahrer, liste: HTMLElement) {
  const z = el("div", "sp-fahrer-zeile"), punkt = el("span", "sp-fahrer-punkt");
  z.dataset.kann = f.kann;
  z.style.setProperty("--sp-farbe", `var(--sp-f${(liste.children.length % 8) + 1})`);
  const e = (klasse: string, wert: string, platz: string, name: string, max: number) => {
    const i = el("input", klasse);
    i.type = "text"; i.maxLength = max; i.value = wert; i.placeholder = platz; i.title = name; i.setAttribute("aria-label", name); i.autocomplete = "off";
    if (klasse !== "sp-fahrer-name") i.inputMode = "decimal"; else i.setAttribute("list", "spTeamNamen");
    return i;
  };
  const weg = knopf("sp-icon-btn", "fa-xmark", "Fahrer entfernen", () => {
    if (liste.children.length < 2) return;
    const stelle = [...liste.children].indexOf(z);
    merken("Fahrer entfernt");
    aktuell = { ...aktuell, eigene: ohneFahrer(aktuell.eigene, stelle) };
    z.remove();
    [...liste.children].forEach((x, i) => (x as HTMLElement).style.setProperty("--sp-farbe", `var(--sp-f${(i % 8) + 1})`));
    aktualisieren();
  }, true);
  z.append(punkt, e("sp-fahrer-name", f.name, "Name", "Name des Fahrers", 30), e("sp-fahrer-zeit", f.rundenzeit ? rundenzeitText(f.rundenzeit) : "", "Zeit", "Eigene Rundenzeit, leer = wie beim Auto", 9),
    e("sp-fahrer-verbrauch", f.verbrauch ? komma(f.verbrauch, 2) : "", "l/Rd.", "Eigener Verbrauch je Runde in Litern, leer = wie beim Auto", 6), weg);
  liste.append(z);
}

const alsStunden = (min: number) => (min ? `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, "0")}` : "");
function formularFuellen(p: Plan) {
  aktuell = p;
  const setze = (n: string, v: string) => { const f = feld(n); if (f) f.value = v; };
  const modus = document.querySelector<HTMLInputElement>(`#spFormular [name="modus"][value="${p.modus}"]`);
  if (modus) modus.checked = true;
  setze("dauerStd", String(Math.floor(p.dauerMin / 60)));
  setze("dauerMin", String(Math.round(p.dauerMin % 60)));
  setze("runden", String(p.runden));
  setze("start", p.start);
  setze("rundenzeit", rundenzeitText(p.rundenzeit));
  for (const k of ["verbrauch", "tank", "reserve", "reifenRunden", "boxgasse", "tankrate", "reifenzeit", "fahrerwechsel", "stintsAmStueck", "sparProzent", "sparVerlust", "nassProzent", "nassVerlust"] as const)
    setze(k, String(p[k]).replace(".", ","));
  const parallel = feld("parallel");
  if (parallel) parallel.checked = p.parallel;
  setze("regelAmStueck", alsStunden(p.regeln.amStueck)); setze("regelGesamt", alsStunden(p.regeln.gesamt));
  setze("regelMindestens", alsStunden(p.regeln.mindestens)); setze("regelPause", alsStunden(p.regeln.pause));
  const regeln = document.getElementById("spRegeln") as HTMLDetailsElement | null;
  if (regeln && Object.values(p.regeln).some((v) => v > 0)) regeln.open = true;
  setze("simulation", p.rennen.simulation);
  setze("fahrzeug", p.rennen.fahrzeug);
  setze("strecke", p.rennen.strecke);
  const notizen = document.querySelector<HTMLTextAreaElement>('#spFormular [name="notizen"]');
  if (notizen) notizen.value = p.rennen.notizen;
  const live = feld("liveAktiv");
  if (live) live.checked = p.live.aktiv;
  setze("liveZeit", p.live.aktiv ? alsStunden(p.live.rennzeitMin) || "0:00" : "");
  setze("liveRunde", p.live.aktiv && p.live.runde ? String(p.live.runde) : "");
  setze("liveSprit", p.live.aktiv && p.live.sprit ? komma(p.live.sprit) : "");
  const liste = document.getElementById("spFahrer") as HTMLElement;
  liste.replaceChildren();
  p.fahrer.forEach((f) => fahrerZeile(f, liste));
}

// ---------- Rückgängig ----------
/** Letzte Stände der Planung (nur, was hier geändert wurde; fremde Änderungen aus dem Team leeren die Liste) */
const verlauf: Array<{ art: Plan["art"]; eigene: Plan["eigene"]; fahrer: Fahrer[]; was: string }> = [];
function merken(was: string) {
  verlauf.push({ art: aktuell.art, eigene: aktuell.eigene, fahrer: aktuell.fahrer, was });
  if (verlauf.length > 50) verlauf.shift();
}
function rueckgaengig() {
  const v = verlauf.pop();
  if (!v || konto.rolle === "ansehen") return;
  uebernehmen({ ...aktuell, art: v.art, eigene: v.eigene, fahrer: v.fahrer });
  toast(`Zurückgenommen: ${v.was}`, "info");
}
/** Neuer Plan aus der Ansicht: ins Formular, anzeigen, speichern */
function uebernehmen(neu: Plan) {
  formularFuellen(pruefen(neu));
  zeigen(aktuell);
  sichern();
}
const umgebung: Umgebung = {
  aendern: (neu, was) => { if (konto.rolle === "ansehen") return; merken(was); uebernehmen({ ...aktuell, ...neu }); },
  zurueck: rueckgaengig, kannZurueck: () => verlauf.length > 0, nurAnsehen: () => konto.rolle === "ansehen",
  name: () => (document.getElementById("spPlanName") as HTMLInputElement | null)?.value.trim() || konto.name, ich: () => namen.get(konto.ich) ?? "", linkKopieren: () => teilen(),
};

function zeigen(p: Plan) {
  aktuell = p;
  document.querySelectorAll<HTMLElement>(".sp-nur-zeit").forEach((e) => { e.hidden = p.modus !== "zeit"; });
  document.querySelectorAll<HTMLElement>(".sp-nur-runden").forEach((e) => { e.hidden = p.modus !== "runden"; });
  document.querySelectorAll<HTMLElement>(".sp-nur-live").forEach((e) => { e.hidden = !p.live.aktiv; });
  const stand = document.getElementById("spZeitenStand");
  if (stand) { const n = p.fahrer.filter((f) => f.kann).length; stand.textContent = n ? `Bei ${mehrzahl(n, "Fahrer", "Fahrern")} eingetragen` : "Alle können immer"; }
  planZeigen(document.getElementById("spErgebnis") as HTMLElement, p, umgebung);
}

// ---------- Konto: Pläne speichern, Team, Live-Abgleich (SQL 045) ----------
type PlanZeile = { id: string; name: string; owner_name: string; role: string; updated_at: string; members: number };
const konto = {
  aktiv: false, ich: "" as string, planId: null as string | null, version: null as number | null, rolle: "eigentuemer",
  name: "Mein Stintplan", plaene: [] as PlanZeile[], kanal: null as any, gespeichert: "", speichernTimer: 0 as number | undefined,
  laeuft: false, ausFremdAenderung: false,
};
const namen = new Map<string, string>();

function status(t: string, art: "" | "ok" | "warn" = "") {
  const s = document.getElementById("spStatus");
  if (!s) return;
  s.textContent = t;
  s.className = `sp-status ${art}`;
}

function nurAnsehen(an: boolean) {
  document.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLTextAreaElement | HTMLSelectElement>(
    "#spFormular input, #spFormular textarea, #spFormular select, #spFormular button").forEach((e) => {
    if (e.getAttribute("role") === "tab") return;
    e.disabled = an;
  });
  const name = document.getElementById("spPlanName") as HTMLInputElement | null;
  if (name) name.disabled = an;
}

function leisteAktualisieren() {
  const wahl = document.getElementById("spPlanWahl") as HTMLSelectElement | null;
  const name = document.getElementById("spPlanName") as HTMLInputElement | null;
  const loeschen = document.getElementById("spPlanLoeschen") as HTMLButtonElement | null;
  const team = document.getElementById("spTeamKnopf") as HTMLButtonElement | null;
  if (!wahl || !name || !loeschen || !team) return;
  wahl.replaceChildren();
  if (!konto.planId) {
    const o = el("option", "", `${konto.name} (noch nicht gespeichert)`);
    o.value = "";
    wahl.append(o);
  }
  for (const p of konto.plaene) {
    const o = el("option", "", p.role === "eigentuemer" ? p.name : `${p.name} – von ${p.owner_name}${p.role === "ansehen" ? " (ansehen)" : ""}`);
    o.value = p.id;
    wahl.append(o);
  }
  wahl.value = konto.planId ?? "";
  name.value = konto.name;
  loeschen.hidden = konto.rolle !== "eigentuemer" || !konto.planId;
  team.disabled = !konto.planId;
  team.title = konto.planId ? "Team verwalten" : "Speichere den Plan zuerst";
}

async function listeLaden(): Promise<boolean> {
  const { data, error } = await sb().rpc("stint_plan_list");
  if (error) return false;
  konto.plaene = (data || []) as PlanZeile[];
  return true;
}

async function speichern() {
  if (!konto.aktiv || konto.rolle === "ansehen" || konto.laeuft) return;
  window.clearTimeout(timer);
  const plan = planAusFormular();
  const json = JSON.stringify(plan);
  const name = (document.getElementById("spPlanName") as HTMLInputElement | null)?.value.trim() || konto.name;
  if (json === konto.gespeichert && name === konto.name && konto.planId) return;
  konto.laeuft = true;
  status("Wird gespeichert …");
  const { data, error } = await sb().rpc("stint_plan_save", { _id: konto.planId, _name: name, _data: plan, _version: konto.version });
  konto.laeuft = false;
  if (error) {
    const msg = String(error.message || "");
    if (/gerade von jemand anderem geändert/.test(msg) && konto.planId) {
      toast("Jemand aus dem Team hat den Plan gerade geändert – er wurde neu geladen.", "info");
      await planOeffnen(konto.planId);
      return;
    }
    status(/Zu viele|Pole und Alliance|nur ansehen|zu groß|25 Stintpläne/.test(msg) ? msg : "Speichern fehlgeschlagen – bitte prüfe deine Verbindung.", "warn");
    return;
  }
  const neu = !konto.planId;
  konto.planId = data.id;
  konto.version = data.version;
  konto.name = name;
  konto.gespeichert = json;
  status(`Gespeichert um ${new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr`, "ok");
  if (neu) {
    await listeLaden();
    leisteAktualisieren();
    abonnieren(konto.planId!);
    history.replaceState(null, "", `${location.pathname}?plan=${konto.planId}`);
  } else {
    const zeile = konto.plaene.find((x) => x.id === konto.planId);
    if (zeile && zeile.name !== name) { zeile.name = name; leisteAktualisieren(); }
  }
}

function speichernBald() {
  if (!konto.aktiv || konto.ausFremdAenderung) return;
  window.clearTimeout(konto.speichernTimer);
  konto.speichernTimer = window.setTimeout(() => void speichern(), 1200);
}

function abonnieren(id: string) {
  const client = sb();
  if (!client?.channel) return;
  if (konto.kanal) { client.removeChannel?.(konto.kanal); konto.kanal = null; }
  konto.kanal = client.channel(`stintplan-${id}`)
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "stint_plans", filter: `id=eq.${id}` }, (payload: any) => {
      const neu = payload?.new;
      if (!neu || neu.id !== konto.planId || (konto.version != null && neu.version <= konto.version)) return;
      konto.version = neu.version;
      if (neu.updated_by === konto.ich) return; // eigene Änderung (Echo)
      konto.ausFremdAenderung = true;
      konto.name = String(neu.name || konto.name);
      const plan = pruefen(neu.data || {});
      verlauf.length = 0;
      formularFuellen(plan);
      konto.gespeichert = JSON.stringify(plan);
      zeigen(plan);
      leisteAktualisieren();
      konto.ausFremdAenderung = false;
      const wer = namen.get(neu.updated_by) || "Jemand aus dem Team";
      status(`${wer} hat den Plan um ${new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr geändert`, "ok");
    })
    .subscribe();
}

async function planOeffnen(id: string) {
  const { data, error } = await sb().from("stint_plans").select("id, name, data, version, owner_id").eq("id", id).maybeSingle();
  if (error || !data) { toast("Dieser Plan ist nicht (mehr) verfügbar.", "error"); return false; }
  konto.planId = data.id;
  konto.version = data.version;
  konto.name = data.name;
  konto.rolle = konto.plaene.find((x) => x.id === id)?.role || (data.owner_id === konto.ich ? "eigentuemer" : "ansehen");
  const plan = pruefen(data.data || {});
  verlauf.length = 0;
  konto.ausFremdAenderung = true;
  formularFuellen(plan);
  konto.gespeichert = JSON.stringify(plan);
  zeigen(plan);
  konto.ausFremdAenderung = false;
  nurAnsehen(konto.rolle === "ansehen");
  if (konto.rolle === "ansehen") zeigen(aktuell);
  leisteAktualisieren();
  abonnieren(id);
  status(konto.rolle === "ansehen" ? "Nur ansehen – Änderungen erscheinen hier live" : "Alle Änderungen werden automatisch gespeichert", konto.rolle === "ansehen" ? "warn" : "ok");
  history.replaceState(null, "", `${location.pathname}?plan=${id}`);
  void teamNamenLaden(id);
  return true;
}

async function teamNamenLaden(id: string) {
  const { data } = await sb().rpc("stint_plan_team", { _plan: id });
  (data || []).forEach((m: any) => namen.set(m.user_id, m.username));
  // Namen aus dem Team als Vorschläge für die Fahrer
  document.getElementById("spTeamNamen")?.replaceChildren(...(data || []).map((m: any) => { const o = el("option"); o.value = String(m.username ?? "").slice(0, 30); return o; }));
}

async function neuerPlan(vorlage: Plan = pruefen(STANDARD), name = "Neuer Stintplan") {
  window.clearTimeout(konto.speichernTimer);
  if (konto.kanal) { sb().removeChannel?.(konto.kanal); konto.kanal = null; }
  konto.planId = null;
  konto.version = null;
  konto.rolle = "eigentuemer";
  konto.name = name;
  konto.gespeichert = "";
  verlauf.length = 0;
  nurAnsehen(false);
  formularFuellen(vorlage);
  zeigen(vorlage);
  leisteAktualisieren();
  history.replaceState(null, "", location.pathname);
  await speichern();
}

/** Vom Knopf „Stint-Plan“ im Rennkalender: Plan zu diesem Rennen öffnen oder neu anlegen. false = kein Rennen gewünscht/gefunden */
async function planZumRennen(): Promise<boolean> {
  const id = rennenKennung(ankerBeimStart);
  if (!id) return false;
  if (rennenKennung(location.hash)) history.replaceState(null, "", location.pathname + location.search);
  const { data, error } = await sb().from("events").select("*").eq("id", id).maybeSingle();
  const r = error ? null : rennenAusZeile(data);
  if (!r) {
    toast("Dieses Rennen steht nicht mehr im Kalender.", "error");
    return false;
  }
  const name = (r.titel || r.strecke || "Rennen").slice(0, 60);
  // schon einmal angelegt? Dann den vorhandenen Plan öffnen statt eines zweiten
  const da = konto.plaene.find((x) => x.name === name);
  if (konto.aktiv && da && await planOeffnen(da.id)) {
    toast("Zu diesem Rennen hast du schon einen Plan – hier ist er.", "info");
    return true;
  }
  const plan = pruefen({ ...STANDARD, start: r.start, dauerMin: r.dauerMin ?? STANDARD.dauerMin, rennen: { ...STANDARD.rennen, simulation: r.simulation, strecke: r.strecke } });
  await neuerPlan(plan, name);
  toast(`Plan für „${name}“ angelegt: Start, Strecke${r.dauerMin ? " und Renndauer" : ""} sind schon eingetragen.${r.dauerMin ? "" : " Bitte prüfe noch die Renndauer."} Rundenzeit und Verbrauch kommen aus der GSRA-App oder von dir.`, "success");
  return true;
}

async function planLoeschen() {
  if (!konto.planId || konto.rolle !== "eigentuemer") return;
  const dialog = (window as any).showDialog;
  const ok = typeof dialog === "function"
    ? await dialog({ icon: "fa-trash", title: "Plan löschen?", message: `„${konto.name}“ wird für dich und das ganze Team endgültig gelöscht.`, confirmText: "Löschen", cancelText: "Abbrechen" })
    : window.confirm("Plan löschen?");
  if (!ok) return;
  const { error } = await sb().rpc("stint_plan_delete", { _id: konto.planId });
  if (error) return toast("Der Plan konnte nicht gelöscht werden.", "error");
  toast("Plan gelöscht.", "success");
  await listeLaden();
  if (konto.plaene[0]) await planOeffnen(konto.plaene[0].id);
  else await neuerPlan();
}

// ---------- Team-Fenster ----------
async function teamFenster() {
  if (!konto.planId) return;
  document.getElementById("spTeamDialog")?.remove();
  const overlay = el("div", "gsra-dialog-overlay");
  overlay.id = "spTeamDialog";
  const fenster = el("div", "gsra-dialog sp-team-dialog");
  fenster.setAttribute("role", "dialog");
  fenster.setAttribute("aria-modal", "true");
  const zu = el("button", "gsra-dialog-close");
  zu.type = "button"; zu.title = "Schließen"; zu.append(icon("fa-xmark"));
  const titel = el("h3", "gsra-dialog-title", "Team für diesen Plan");
  const info = el("p", "sp-team-info", "Mitglieder mit Pole oder Alliance sehen den Plan live. Mit „bearbeiten“ können sie ihn auch ändern – etwa den Live-Stand im Rennen eintragen.");
  const liste = el("ul", "sp-team-liste");
  fenster.append(zu, titel, info, liste);
  overlay.append(fenster);
  const schliessen = () => overlay.remove();
  zu.addEventListener("click", schliessen);
  overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) schliessen(); });
  document.body.append(overlay);

  const laden = async () => {
    const { data, error } = await sb().rpc("stint_plan_team", { _plan: konto.planId });
    liste.replaceChildren();
    if (error) { liste.append(el("li", "", "Das Team konnte nicht geladen werden.")); return; }
    for (const m of (data || []) as Array<{ user_id: string; username: string; avatar_url: string | null; gsra_id: number | null; role: string }>) {
      namen.set(m.user_id, m.username);
      const li = el("li", "sp-team-zeile");
      const bild = el("span", "sp-team-bild");
      if (m.avatar_url && /^https:\/\//.test(m.avatar_url)) { const img = el("img"); img.src = m.avatar_url; img.alt = ""; bild.append(img); }
      else bild.textContent = (m.username || "?").charAt(0).toUpperCase();
      const name = el("span", "sp-team-name");
      name.append(el("strong", "", m.user_id === konto.ich ? `${m.username} (Du)` : m.username),
        el("small", "", m.role === "eigentuemer" ? "Angelegt von" : m.role === "bearbeiten" ? "Darf bearbeiten" : "Darf ansehen"));
      li.append(bild, name);
      if (konto.rolle === "eigentuemer" && m.role !== "eigentuemer") {
        const rolle = el("select", "sp-team-rolle");
        rolle.setAttribute("aria-label", `Rolle von ${m.username}`);
        for (const [w, t] of [["ansehen", "Ansehen"], ["bearbeiten", "Bearbeiten"]]) { const o = el("option", "", t); o.value = w; rolle.append(o); }
        rolle.value = m.role;
        rolle.addEventListener("change", async () => {
          if (!m.gsra_id) return;
          const { error: e } = await sb().rpc("stint_plan_member_add", { _plan: konto.planId, _gsra_id: m.gsra_id, _role: rolle.value });
          toast(e ? (e.message || "Die Rolle konnte nicht geändert werden.") : "Rolle geändert.", e ? "error" : "success");
        });
        const weg = el("button", "sp-icon-btn");
        weg.type = "button"; weg.title = "Aus dem Team entfernen"; weg.setAttribute("aria-label", `${m.username} entfernen`);
        weg.append(icon("fa-user-minus"));
        weg.addEventListener("click", async () => {
          const { error: e } = await sb().rpc("stint_plan_member_remove", { _plan: konto.planId, _user: m.user_id });
          if (e) toast("Entfernen fehlgeschlagen.", "error"); else void laden();
        });
        li.append(rolle, weg);
      }
      liste.append(li);
    }
  };

  if (konto.rolle === "eigentuemer") {
    const form = el("form", "sp-team-form");
    const eingabe = el("input");
    eingabe.type = "text"; eingabe.inputMode = "numeric"; eingabe.placeholder = "GSRA-ID, z. B. 100002"; eingabe.maxLength = 12;
    eingabe.setAttribute("aria-label", "GSRA-ID des Mitglieds");
    const rolle = el("select");
    for (const [w, t] of [["bearbeiten", "Darf bearbeiten"], ["ansehen", "Darf ansehen"]]) { const o = el("option", "", t); o.value = w; rolle.append(o); }
    const knopf = el("button", "sp-btn primaer", "Einladen");
    knopf.type = "submit";
    form.append(eingabe, rolle, knopf);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const id = Number(eingabe.value.replace(/\D/g, ""));
      if (!id) return toast("Bitte gib eine GSRA-ID ein.", "error");
      knopf.disabled = true;
      const { data, error } = await sb().rpc("stint_plan_member_add", { _plan: konto.planId, _gsra_id: id, _role: rolle.value });
      knopf.disabled = false;
      if (error) return toast(error.message || "Einladen fehlgeschlagen.", "error");
      toast(`${data} ist jetzt im Team.`, "success");
      eingabe.value = "";
      void laden();
    });
    fenster.insertBefore(form, liste);
  } else {
    const raus = el("button", "sp-btn gefahr", "Plan verlassen");
    raus.type = "button";
    raus.addEventListener("click", async () => {
      const { error } = await sb().rpc("stint_plan_member_remove", { _plan: konto.planId, _user: konto.ich });
      if (error) return toast("Austreten fehlgeschlagen.", "error");
      schliessen();
      toast("Du hast den Plan verlassen.", "success");
      await listeLaden();
      if (konto.plaene[0]) await planOeffnen(konto.plaene[0].id); else await neuerPlan();
    });
    fenster.append(raus);
  }
  await laden();
}

// ---------- Aktualisieren, Teilen, Laden ----------
let timer: number | undefined;
function sichern() {
  try { localStorage.setItem(SPEICHER, JSON.stringify(aktuell)); } catch { /* ohne Speicher */ }
  speichernBald();
}
function aktualisieren() {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => { zeigen(planAusFormular()); sichern(); }, 120);
}

function teilen() {
  if (konto.planId) {
    const link = `${location.origin}${location.pathname}?plan=${konto.planId}`;
    navigator.clipboard?.writeText(link).then(
      () => toast("Link kopiert – öffnen können ihn alle Mitglieder des Plan-Teams.", "success"),
      () => toast("Kopieren nicht möglich – bitte den Link aus der Adresszeile nehmen.", "info"));
    return;
  }
  const p = planAusFormular();
  // Leere Angaben weglassen, damit der Link kurz bleibt
  const bytes = new TextEncoder().encode(JSON.stringify(p, (_, v) => (v === null || v === "" ? undefined : v)));
  const daten = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const link = `${location.origin}${location.pathname}#plan=${daten}`;
  navigator.clipboard?.writeText(link).then(
    () => toast("Link zum Plan kopiert – im Team-Chat einfügen.", "success"),
    () => toast("Kopieren nicht möglich – bitte den Link aus der Adresszeile nehmen.", "info"));
  history.replaceState(null, "", `#plan=${daten}`);
}

function planAusLinkOderGeraet(): Plan | null {
  const m = /#plan=([\w-]{1,60000})$/.exec(location.hash);
  if (m) {
    try {
      const b64 = m[1].replace(/-/g, "+").replace(/_/g, "/");
      const t = new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
      return pruefen(JSON.parse(t));
    } catch { /* ungültiger Link */ }
  }
  return null;
}
function planVomGeraet(): Plan {
  try {
    const gespeichert = localStorage.getItem(SPEICHER);
    if (gespeichert) return pruefen(JSON.parse(gespeichert));
  } catch { /* egal */ }
  return pruefen(STANDARD);
}

// ---------- Verbrauch messen ----------
function messenEinrichten() {
  const wert = (id: string) => Number((document.getElementById(id) as HTMLInputElement | null)?.value.replace(",", ".") || "");
  const ergebnis = document.getElementById("spMessErgebnis");
  const rechne = () => {
    const vorher = wert("spMessVorher"), nachher = wert("spMessNachher"), runden = wert("spMessRunden");
    if (!(vorher > nachher) || !(runden >= 1)) { if (ergebnis) ergebnis.textContent = ""; return null; }
    const proRunde = (vorher - nachher) / runden;
    if (ergebnis) ergebnis.textContent = `Durchschnitt: ${komma(proRunde, 2)} l pro Runde.`;
    return proRunde;
  };
  ["spMessVorher", "spMessNachher", "spMessRunden"].forEach((id) => document.getElementById(id)?.addEventListener("input", (e) => { e.stopPropagation(); rechne(); }));
  document.getElementById("spMessUebernehmen")?.addEventListener("click", () => {
    const v = rechne();
    if (v == null) return toast("Bitte Sprit vorher, nachher und die Rundenzahl eintragen.", "error");
    const f = feld("verbrauch");
    if (f) f.value = komma(v, 2);
    aktualisieren();
    toast("Verbrauch übernommen.", "success");
  });
}

// ---------- Messwerte aus der GSRA-App übernehmen ----------
// Der Anker wird gleich beim Start gelesen – beim Öffnen eines gespeicherten Plans ändert sich die Adresse.
const ankerBeimStart = typeof location !== "undefined" ? location.hash : "";
async function messwerteAnbieten() {
  if (!/^#messwerte=/.test(ankerBeimStart)) return;
  const m = messwerteLesen(ankerBeimStart);
  // Anker entfernen (wird nicht gespeichert und nicht beim Teilen mitkopiert)
  if (/^#messwerte=/.test(location.hash)) history.replaceState(null, "", location.pathname + location.search);
  if (!m) return toast("Die Messwerte aus der App waren unvollständig und wurden nicht übernommen.", "error");
  const zeilen = [
    m.rundenzeit != null ? `Rundenzeit: ${rundenzeitText(m.rundenzeit)} (Schnitt aus ${m.runden} ${m.runden === 1 ? "Runde" : "Runden"})` : "",
    m.verbrauch != null ? `Verbrauch: ${komma(m.verbrauch, 2)} l pro Runde` : "",
    m.simulation ? `Simulation: ${m.simulation}` : "",
    m.strecke ? `Strecke: ${m.strecke}` : "",
    m.fahrzeug ? `Fahrzeug: ${m.fahrzeug}` : "",
    m.rennenMinuten ? `Rennen: ${Math.floor(m.rennenMinuten / 60)}:${String(m.rennenMinuten % 60).padStart(2, "0")} Stunden` : m.rennenRunden ? `Rennen: ${m.rennenRunden} Runden` : "",
    m.tank ? `Tankgröße: ${komma(m.tank, 1)} l` : "",
    m.gasse ? `Boxengasse: ${komma(m.gasse, 1)} s Verlust (gemessen)` : "",
    m.tankrate ? `Tanken: ${komma(m.tankrate, 2)} l pro Sekunde (gemessen)` : "",
    m.live ? `Rennen läuft: ${Math.floor(m.live.minuten / 60)}:${String(m.live.minuten % 60).padStart(2, "0")} gefahren, Runde ${m.live.runde}, ${komma(m.live.sprit, 1)} l im Tank` : "",
    m.luft != null || m.asphalt != null ? `Gemessen bei ${[m.luft != null ? `${m.luft} °C Luft` : "", m.asphalt != null ? `${m.asphalt} °C Strecke` : ""].filter(Boolean).join(", ")}` : "",
  ].filter(Boolean);
  const bleibt = ["Reserve", m.tank ? "" : "Tank", m.gasse && m.tankrate ? "Reifen- und Fahrerwechsel" : "Boxenzeiten ohne Messung"].filter(Boolean);
  const zeigeDialog = (window as unknown as { showDialog?: (o: Record<string, unknown>) => Promise<unknown> }).showDialog;
  const ok = zeigeDialog
    ? await zeigeDialog({ icon: "fa-gauge-high", title: "Messwerte aus der GSRA-App übernehmen?",
        message: `${zeilen.join("\n")}\n\nDie Werte ersetzen die Angaben in diesem Plan. ${bleibt.slice(0, -1).join(", ")} und ${bleibt.at(-1)} bleiben, wie sie sind.`,
        confirmText: "Übernehmen", cancelText: "Nicht übernehmen" })
    : window.confirm(`Messwerte aus der GSRA-App übernehmen?\n\n${zeilen.join("\n")}`);
  if (!ok) return;
  const setze = (n: string, v: string) => { const f = feld(n); if (f && v) f.value = v; };
  if (m.rundenzeit != null) setze("rundenzeit", rundenzeitText(m.rundenzeit));
  if (m.verbrauch != null) setze("verbrauch", komma(m.verbrauch, 2));
  setze("simulation", m.simulation);
  setze("strecke", m.strecke);
  setze("fahrzeug", m.fahrzeug);
  if (m.tank) setze("tank", komma(m.tank, 1));
  if (m.gasse) setze("boxgasse", komma(m.gasse, 1));
  if (m.tankrate) setze("tankrate", komma(m.tankrate, 2));
  if (m.rennenMinuten || m.rennenRunden) {
    const art = document.querySelector<HTMLInputElement>(`#spFormular [name="modus"][value="${m.rennenMinuten ? "zeit" : "runden"}"]`);
    if (art) {
      art.checked = true;
      art.dispatchEvent(new Event("change", { bubbles: true }));
    }
    if (m.rennenMinuten) {
      setze("dauerStd", String(Math.floor(m.rennenMinuten / 60)));
      setze("dauerMin", String(m.rennenMinuten % 60));
    } else setze("runden", String(m.rennenRunden));
  }
  if (m.live) {
    const an = feld("liveAktiv");
    if (an) {
      an.checked = true;
      an.dispatchEvent(new Event("change", { bubbles: true }));
    }
    setze("liveZeit", `${Math.floor(m.live.minuten / 60)}:${String(m.live.minuten % 60).padStart(2, "0")}`);
    setze("liveRunde", String(m.live.runde));
    setze("liveSprit", komma(m.live.sprit, 1));
  }
  aktualisieren();
  toast("Messwerte aus der App übernommen.", "success");
}

// ---------- Zugang: Teil von Pole und Alliance ----------
// Gespeicherte Pläne prüft die Datenbank selbst (SQL 045); diese Prüfung entscheidet nur über die Anzeige.
type Zugang = "frei" | "gast" | "gesperrt" | "fehler";

async function zugangPruefen(): Promise<Zugang> {
  const client = sb();
  if (!client) return "fehler";
  try {
    const { data } = await client.auth.getSession();
    const user = data?.session?.user;
    if (!user) return "gast";
    konto.ich = user.id;
    const [plan, profil] = await Promise.all([
      client.rpc("plan_of", { _user: user.id }),
      client.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    ]);
    if (plan.error) return "fehler";
    if (plan.data === "pole" || plan.data === "alliance" || profil.data?.role === "admin") return "frei";
    return "gesperrt";
  } catch {
    return "fehler";
  }
}

function sperreZeigen(ziel: HTMLElement, art: Exclude<Zugang, "frei">) {
  ziel.replaceChildren();
  if (art === "gast") return; // die Anmelde-Karte über der Seite kommt aus auth-nav.js
  const karte = el("div", "sp-sperre");
  karte.append(icon(art === "fehler" ? "fa-triangle-exclamation" : "fa-lock"));
  if (art === "fehler") {
    karte.append(el("h2", "", "Der Zugang konnte nicht geprüft werden"),
      el("p", "", "Bitte lade die Seite neu. Bleibt die Meldung, versuche es in ein paar Minuten noch einmal."));
    const neu = el("button", "sp-btn primaer", "Neu laden");
    neu.type = "button";
    neu.addEventListener("click", () => location.reload());
    karte.append(neu);
  } else {
    karte.append(el("h2", "", "Der Stint-Planer ist Teil von Pole und Alliance"),
      el("p", "", "Plane Kraftstoff, Stints, Reifen- und Fahrerwechsel für Langstreckenrennen – gemeinsam mit deinem Team, live abgeglichen, mit Empfehlungen und dem Live-Stand im Rennen. Mit Pole oder Alliance ist der Planer für dich freigeschaltet."));
    const liste = el("ul", "sp-sperre-liste");
    for (const punkt of ["Pläne im Konto speichern und mit dem Team live bearbeiten", "Stints selbst anlegen oder automatisch einteilen lassen", "Zeiten eintragen, zu denen jeder Fahrer kann",
      "Live-Stand im Rennen: Sprit, nächster Stopp, wer gerade fährt", "Stints in den eigenen Kalender übernehmen"]) {
      liste.append(el("li", "", punkt));
    }
    const abo = el("a", "sp-btn primaer", "Abos ansehen");
    abo.href = "abo.html";
    karte.append(liste, abo);
  }
  ziel.append(karte);
}

async function kontoStarten() {
  const leiste = document.getElementById("spPlanLeiste");
  if (!(await listeLaden())) {
    // SQL 045 fehlt: weiter wie bisher nur auf diesem Gerät
    if (!(await planZumRennen())) formularFuellen(planAusLinkOderGeraet() ?? planVomGeraet());
    return;
  }
  konto.aktiv = true;
  if (leiste) leiste.hidden = false;
  document.getElementById("spPlanWahl")?.addEventListener("change", (e) => {
    const id = (e.target as HTMLSelectElement).value;
    if (id) void planOeffnen(id);
  });
  document.getElementById("spPlanName")?.addEventListener("change", () => void speichern());
  document.getElementById("spPlanNeu")?.addEventListener("click", () => void neuerPlan());
  document.getElementById("spPlanLoeschen")?.addEventListener("click", () => void planLoeschen());
  document.getElementById("spTeamKnopf")?.addEventListener("click", () => void teamFenster());

  const ausLink = planAusLinkOderGeraet();
  const wunsch = new URLSearchParams(location.search).get("plan");
  if (await planZumRennen()) {
    /* aus dem Rennkalender */
  } else if (ausLink) {
    konto.name = "Plan aus geteiltem Link";
    formularFuellen(ausLink);
    leisteAktualisieren();
    status("Aus einem Link geöffnet – wird beim ersten Ändern als neuer Plan gespeichert");
  } else if (wunsch && /^[0-9a-f-]{36}$/.test(wunsch) && await planOeffnen(wunsch)) {
    /* geöffnet */
  } else if (konto.plaene[0]) {
    await planOeffnen(konto.plaene[0].id);
  } else {
    konto.name = "Mein erster Stintplan";
    formularFuellen(planVomGeraet());
    leisteAktualisieren();
    status("Noch nicht gespeichert – sobald du etwas änderst, liegt der Plan in deinem Konto");
  }
}

/** Links vier Reiter statt einer langen Seite; der zuletzt offene bleibt beim Neuladen */
function reiterEinrichten() {
  const tabs = [...document.querySelectorAll<HTMLButtonElement>(".sp-reiter [role=tab]")];
  const zeige = (id: string) => tabs.forEach((t) => {
    const an = t.dataset.teil === id;
    t.setAttribute("aria-selected", String(an));
    t.tabIndex = an ? 0 : -1;
    const teil = document.getElementById(`spTeil-${t.dataset.teil}`);
    if (teil) teil.hidden = !an;
    if (an) try { sessionStorage.setItem("gsra_stint_reiter", id); } catch { /* ohne Speicher */ }
  });
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => zeige(t.dataset.teil ?? ""));
    t.addEventListener("keydown", (e) => { const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (d) { const n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); zeige(n.dataset.teil ?? ""); } });
  });
  let zuletzt = "";
  try { zuletzt = sessionStorage.getItem("gsra_stint_reiter") ?? ""; } catch { /* ohne Speicher */ }
  zeige(tabs.some((t) => t.dataset.teil === zuletzt) ? zuletzt : "rennen");
}

async function starten() {
  const form = document.getElementById("spFormular") as HTMLFormElement | null;
  const zugangBox = document.getElementById("spZugang");
  if (!form || !zugangBox) return;
  const zugang = await zugangPruefen();
  if (zugang !== "frei") { sperreZeigen(zugangBox, zugang); return; }
  zugangBox.remove();
  document.querySelector<HTMLElement>(".sp-layout")?.removeAttribute("hidden");
  reiterEinrichten();
  await kontoStarten();
  form.addEventListener("input", aktualisieren);
  form.addEventListener("change", aktualisieren);
  form.addEventListener("submit", (e) => e.preventDefault());
  document.getElementById("spFahrerNeu")?.addEventListener("click", () => {
    const liste = document.getElementById("spFahrer") as HTMLElement;
    if (liste.children.length >= MAX_FAHRER) return toast(`Ein Plan hat höchstens ${MAX_FAHRER} Fahrer.`, "info");
    fahrerZeile(neuerFahrer(liste.children.length + 1), liste);
    aktualisieren();
    const name = liste.lastElementChild?.querySelector<HTMLInputElement>(".sp-fahrer-name");
    name?.focus(); name?.select();
  });
  document.getElementById("spZeiten")?.addEventListener("click", () => {
    const p = planAusFormular(), e = berechnen(p);
    zeitenDialog(p, Math.max(p.modus === "zeit" ? p.dauerMin * 60 : 0, e.rennzeit), (kann) => { merken("Zeiten geändert"); uebernehmen({ ...aktuell, fahrer: p.fahrer.map((f, i) => ({ ...f, kann: kann[i] ?? "" })) }); });
  });
  document.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== "z" || document.querySelector(".gsra-dialog-overlay:not([hidden])")) return;
    if (/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? "") && !(document.activeElement as HTMLElement).dataset.fokus) return; // im Formular gehört Strg+Z dem Feld
    if (verlauf.length) { e.preventDefault(); rueckgaengig(); }
  });
  // Live-Stand: Zeitpunkt der Eingabe merken (für „eingetragen um …“)
  ["liveZeit", "liveRunde", "liveSprit", "liveAktiv"].forEach((n) => feld(n)?.addEventListener("input", () => {
    aktuell = { ...aktuell, live: { ...aktuell.live, stand: new Date().toISOString() } };
  }));
  document.getElementById("spZurueck")?.addEventListener("click", async () => {
    if (!await frage({ icon: "fa-rotate-left", title: "Alles zurücksetzen?", message: "Rennen, Auto, Fahrer und eigene Stints in diesem Plan werden auf die Vorgaben gesetzt.", confirmText: "Zurücksetzen", cancelText: "Abbrechen", danger: true })) return;
    verlauf.length = 0;
    history.replaceState(null, "", konto.planId ? `${location.pathname}?plan=${konto.planId}` : location.pathname);
    uebernehmen(pruefen(STANDARD));
  });
  messenEinrichten();
  zeigen(planAusFormular());
  await messwerteAnbieten();
  // Die Uhr „Jetzt laut Plan“ jede halbe Minute auffrischen – nicht, während jemand etwas eintippt oder zieht
  window.setInterval(() => { if (aktuell.start && !document.hidden && !document.querySelector("#spErgebnis input:focus, #spErgebnis select:focus, #spErgebnis .zieht")) zeigen(aktuell); }, 30000);
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => void starten());
else void starten();
