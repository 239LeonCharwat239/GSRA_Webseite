// „Meldungen und Entscheidungen“ (SQL 092): Wer gemeldet hat, sieht, was daraus wurde. Wer verwarnt oder gesperrt wurde, sieht
// den Grund. Beide können einmal Einspruch einlegen – auch gesperrte Konten, über den Link in ihrer E-Mail.

import { db, el, fehlt, fenster, holen, knopf, symbol, toast, w } from "./gruppen-fenster";

interface Einspruch { status: "offen" | "stattgegeben" | "abgelehnt"; antwort: string | null; am: string }
interface Gemeldet { id: string; am: string; grund: string; wer: string; wo: string; stand: "offen" | "kein_verstoss" | "massnahme"; erledigt_am: string | null; neu: boolean; einspruch: Einspruch | null; einspruch_moeglich: boolean }
export interface Massnahme { art: "verwarnung" | "sperre"; am: string; bis?: string | null; aufgehoben_am?: string | null; text: string | null; meldung: string | null; grund: string | null; einspruch: Einspruch | null; einspruch_moeglich: boolean }
interface Alles { gemeldet: Gemeldet[]; massnahmen: Massnahme[] }

const tag = (iso: string) => new Date(iso).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
const WO: Record<string, string> = { inserat: "Inserat", bewertung: "Bewertung", lackierung: "Lackierung", profil: "Profil" };
const STAND: Record<Gemeldet["stand"], [string, string, string]> = {
  offen: ["fa-hourglass-half", "Wird geprüft", "offen"],
  kein_verstoss: ["fa-circle-check", "Geprüft: kein Verstoß gegen die Regeln", ""],
  massnahme: ["fa-shield-halved", "Geprüft: Wir haben etwas unternommen", "gut"],
};
const EINSPRUCH: Record<Einspruch["status"], string> = { offen: "Dein Einspruch wird geprüft.", stattgegeben: "Deinem Einspruch wurde stattgegeben.", abgelehnt: "Dein Einspruch wurde abgelehnt." };

/** Begründung schreiben und abschicken; true = angekommen */
export function einspruchFenster(meldung: string, text: string, alsCode = false): Promise<boolean> {
  return new Promise((fertig) => {
    let ok = false;
    const { box, zu } = fenster("Einspruch einlegen", "fa-scale-balanced", "", () => fertig(ok)), feld = el("textarea", "gsra-dialog-input"), zahl = el("small", "ml-zahl", "");
    feld.rows = 6;
    feld.maxLength = 2000;
    feld.placeholder = "Warum ist die Entscheidung aus deiner Sicht falsch?";
    feld.setAttribute("aria-label", "Begründung");
    const zaehlen = () => { const n = feld.value.trim().length; zahl.textContent = n < 10 ? "Mindestens 10 Zeichen" : `${n} von 2.000 Zeichen`; los.disabled = n < 10; };
    const los = knopf("Abschicken", "primary", async () => {
      los.disabled = true;
      ok = Boolean(alsCode ? await holen("einspruch_mit_code", { _code: meldung, _text: feld.value.trim() }) : await holen("einspruch_einlegen", { _meldung: meldung, _text: feld.value.trim() }));
      if (ok) { toast("Dein Einspruch ist angekommen. Ein Mensch aus dem GSRA-Team prüft ihn.", "success"); zu(); } else zaehlen();
    });
    feld.addEventListener("input", zaehlen);
    const unten = el("div", "gsra-dialog-actions");
    unten.append(knopf("Abbrechen", "secondary", zu), los);
    box.append(el("p", "gr-hinweis", text), feld, zahl, unten);
    zaehlen();
    feld.focus();
  });
}

function einspruchTeil(karte: HTMLElement, x: { einspruch: Einspruch | null; einspruch_moeglich: boolean }, meldung: string | null, satz: string, neu: () => void): void {
  if (x.einspruch) {
    const p = el("p", "ml-einspruch", EINSPRUCH[x.einspruch.status]);
    if (x.einspruch.antwort) p.append(el("span", "", ` Antwort: ${x.einspruch.antwort}`));
    karte.append(p);
  } else if (x.einspruch_moeglich && meldung) {
    const b = el("button", "ml-verweis", "Einspruch einlegen");
    b.type = "button";
    b.addEventListener("click", async () => { if (await einspruchFenster(meldung, satz)) neu(); });
    karte.append(b);
  }
}

export async function oeffnen(): Promise<void> {
  const { box } = fenster("Meldungen und Entscheidungen", "fa-flag", "gr-breit"), inhalt = el("div", "ml-liste");
  box.append(inhalt);
  inhalt.append(el("p", "gr-leer", "Wird geladen …"));
  const zeigen = async () => {
    const a = await holen<Alles>("meine_meldungen", {});
    if (!a) { inhalt.replaceChildren(el("p", "gr-leer", "Gerade nicht verfügbar. Bitte versuche es gleich noch einmal.")); return; }
    const { gemeldet = [], massnahmen = [] } = a.data ?? { gemeldet: [], massnahmen: [] };
    inhalt.replaceChildren();
    if (massnahmen.length) inhalt.append(el("h4", "", "Entscheidungen zu deinem Konto"));
    for (const m of massnahmen) {
      const k = el("div", "ml-karte warnung"), kopf = el("div", "ml-kopf"), laeuft = m.art === "sperre" && !m.aufgehoben_am && (!m.bis || Date.parse(m.bis) > Date.now());
      kopf.append(symbol(m.art === "sperre" ? "fa-ban" : "fa-triangle-exclamation"), el("strong", "", m.art === "verwarnung" ? "Verwarnung" : m.aufgehoben_am ? "Sperre (aufgehoben)" : laeuft ? (m.bis ? `Sperre bis ${tag(m.bis)}` : "Dauerhafte Sperre") : "Sperre (abgelaufen)"), el("time", "", tag(m.am)));
      k.append(kopf);
      if (m.grund) k.append(el("p", "ml-grund", `Grund: ${m.grund}`));
      if (m.text && m.text !== m.grund) k.append(el("p", "ml-wortlaut", m.text));
      einspruchTeil(k, m, m.meldung, "Ein anderer Mensch aus dem GSRA-Team schaut sich die Entscheidung noch einmal an. Schreib kurz, was aus deiner Sicht wirklich passiert ist.", () => void zeigen());
      inhalt.append(k);
    }
    inhalt.append(el("h4", "", "Von dir gemeldet"));
    for (const g of gemeldet) {
      const [icon, text, klasse] = STAND[g.stand] ?? STAND.offen, k = el("div", `ml-karte ${klasse}`.trim()), kopf = el("div", "ml-kopf");
      kopf.append(symbol(icon), el("strong", "", text), el("time", "", tag(g.am)));
      if (g.neu) kopf.append(el("span", "ml-neu", "Neu"));
      k.append(kopf, el("p", "ml-grund", `${g.wer} · ${g.grund}${WO[g.wo] ? ` · ${WO[g.wo]}` : ""}`));
      einspruchTeil(k, g, g.id, "Wir sehen uns deine Meldung dann noch einmal an. Schreib kurz, was wir übersehen haben.", () => void zeigen());
      inhalt.append(k);
    }
    if (!gemeldet.length) inhalt.append(el("p", "gr-leer", "Du hast noch nichts gemeldet."));
    inhalt.append(el("p", "gr-hinweis", "Meldungen bleiben vertraulich: Die gemeldete Person erfährt nicht, von wem sie kommen. Kopien von Nachrichten löschen wir 30 Tage nach einer Meldung ohne Verstoß und spätestens 6 Monate nach einer Maßnahme."));
    if (gemeldet.some((g) => g.neu)) void db().rpc("meldungen_gelesen").then(() => punkt(false), () => {});
  };
  await zeigen();
}

/** Ein Punkt am Menü: Zu einer deiner Meldungen gibt es ein Ergebnis */
function punkt(an: boolean): void {
  document.querySelector(".ml-oeffnen")?.classList.toggle("ml-punkt", an);
  document.getElementById("sidebarMenuBtn")?.classList.toggle("ml-punkt", an);
}

/** Link aus der E-Mail: login.html#einspruch=… (der Code steht hinter dem #, er landet in keinem Server-Protokoll) */
async function mitCode(code: string): Promise<void> {
  history.replaceState(null, "", location.pathname + location.search);
  const { data } = await db().rpc("einspruch_ansehen", { _code: code });
  const m = data as (Massnahme & { einspruch_moeglich: boolean }) | null, { box, zu } = fenster(m ? (m.art === "sperre" ? "Dein Konto ist gesperrt" : "Verwarnung zu deinem Konto") : "Einspruch", "fa-scale-balanced"), unten = el("div", "gsra-dialog-actions");
  if (!m) box.append(el("p", "gsra-dialog-message", "Dieser Link gilt nicht mehr."));
  else {
    if (m.art === "sperre") box.append(el("p", "gsra-dialog-message", m.bis ? `Die Sperre gilt bis zum ${tag(m.bis)}.` : "Die Sperre gilt dauerhaft."));
    if (m.grund) box.append(el("p", "ml-grund", `Grund: ${m.grund}`));
    if (m.text && m.text !== m.grund) box.append(el("p", "ml-wortlaut", m.text));
    if (m.einspruch) box.append(el("p", "ml-einspruch", `${EINSPRUCH[m.einspruch.status]}${m.einspruch.antwort ? ` Antwort: ${m.einspruch.antwort}` : ""}`));
    if (m.einspruch_moeglich) unten.append(knopf("Einspruch einlegen", "secondary", async () => { if (await einspruchFenster(code, "Ein Mensch aus dem GSRA-Team schaut sich die Entscheidung noch einmal an. Die Antwort bekommst du per E-Mail.", true)) zu(); }));
  }
  unten.append(knopf("Schließen", "primary", zu));
  box.append(unten);
}

function menueEintrag(): void {
  const menue = document.getElementById("sidebarMenu");
  if (!menue || menue.querySelector(".ml-oeffnen")) return;
  const b = el("button", "ml-oeffnen");
  b.type = "button";
  b.append(symbol("fa-flag"), " Meldungen und Entscheidungen");
  b.addEventListener("click", () => void oeffnen());
  menue.insertBefore(b, menue.querySelector('[data-action="logout"]'));
  const warten = window.setInterval(() => {
    if (!w.gsraMessenger?.context?.().userId) return;
    clearInterval(warten);
    void db().rpc("meldung_neu").then(({ data, error }: { data: unknown; error: unknown }) => { if (!error) punkt(data === true); else if (fehlt(error)) b.remove(); }, () => {});
  }, 700);
}
menueEintrag();
const code = /^#einspruch=([0-9a-f-]{36})$/i.exec(location.hash)?.[1];
if (code) window.setTimeout(() => void mitCode(code), 300);
w.gsraMeldungen = { oeffnen, einspruchFenster };
