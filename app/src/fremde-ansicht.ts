// Zeile „Vergleichen mit“ für Runden, die nicht dir gehören (Wunsch 24.12.): dein Team und die GSRA-Referenzen – ein Klick, und die
// Runde ist die Referenz. Dazu der Dialog „Vergleich im Team“ mit einem Schalter: teilen oder nicht. Logik: fremde-runden.ts.
// Alle Namen und Autos nur über textContent.
import { refSchluessel, referenzHolen, teamRundeHolen, teamRunden, teamSchluessel, teamStand, teamTeilen, teamWahl, type Geladen, type TeamRunde, type TeamStand } from "./fremde-runden.ts";
import type { Fahrbahn } from "./naesse.ts";
import { referenzWahl, referenzZeilen, type RefZeile } from "./referenz.ts";

export type FremdeLage = { strecke: string; auto: string | null; gruppe: Fahrbahn; /** Zeit deiner Runde */ meine: number; /** gerade als Referenz gewählt */ gewaehlt: string | null };
type Optionen = {
  /** angemeldet und keine Demo */
  bereit: () => boolean;
  pole: () => boolean;
  alliance: () => boolean;
  /** Kasten für das Pole- bzw. Alliance-Abo */
  kasten: (was: string, titel?: string) => HTMLElement;
  kurzesAuto: (auto: string, meins: string | null) => string;
  zeitText: (s: number) => string;
  hinweis: (text: string, art: "ok" | "fehler") => void;
  /** geladene Runde als Referenz nehmen */
  nehmen: (g: Geladen) => void;
  /** schon geladene Runde als Referenz nehmen; false = noch nicht geladen */
  nochmal: (schluessel: string) => boolean;
  /** Kommen neue Runden von selbst ins Konto? */
  autoKonto: () => boolean;
  /** gerade eingeschaltet: Runden dieses Geräts ins Konto bringen */
  eingeschaltet: () => void;
};

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text = "") => {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text) e.textContent = text;
  return e;
};
const meldung = (e: unknown) => (e instanceof Error && e.message ? e.message : "Das hat nicht geklappt.");
const FRISCH_MS = 3 * 60_000;

export function fremdeEinrichten(o: Optionen) {
  const box = document.getElementById("vFremde")!, dialog = document.getElementById("teamDialog") as HTMLDialogElement;
  const teil = document.getElementById("teamTeilen") as HTMLInputElement, zeile = document.getElementById("teamZeile")!, stand = document.getElementById("teamStand")!;
  const liste = document.getElementById("teamListe")!, angebot = document.getElementById("teamAngebot")!;
  let team: TeamStand | null = null, teamUm = 0, lage: FremdeLage | null = null, lauf = 0, laedt: string | null = null, poleFrage = false;
  const runden = new Map<string, { um: number; l: TeamRunde[] }>(), refs = new Map<string, { um: number; l: RefZeile[] }>();
  const frisch = (e: { um: number } | undefined) => !!e && Date.now() - e.um < FRISCH_MS;
  const refKey = (l: FremdeLage) => `${l.strecke}|${l.auto}|${l.gruppe}`;

  async function standHolen(neu = false) {
    if (!o.alliance() || !o.bereit()) team = null;
    else if (neu || !frisch({ um: teamUm })) {
      teamUm = Date.now();
      team = (await teamStand().catch(() => null)) ?? team;
    }
    return team;
  }

  async function waehlen(schluessel: string, holen: () => Promise<Geladen>) {
    if (laedt || o.nochmal(schluessel)) return;
    laedt = schluessel;
    zeichnen();
    try {
      const g = await holen();
      laedt = null;
      o.nehmen(g);
    } catch (e) {
      laedt = null;
      o.hinweis(meldung(e), "fehler");
      zeichnen();
    }
  }
  function chip(schluessel: string, name: string, auto: string | null, zeit: number, titel: string, klick: () => void, marke = "") {
    const b = el("button", "auto-chip fremd-chip"), d = zeit - lage!.meine;
    b.type = "button";
    if (marke) b.append(el("span", "auto-klasse", marke));
    b.append(el("strong", "", name));
    if (auto) b.append(el("span", "fremd-auto", auto));
    b.append(el("span", "auto-zeit", o.zeitText(zeit)), el("small", d < 0 ? "schneller" : "langsamer", `${d < 0 ? "−" : "+"}${Math.abs(d).toFixed(2).replace(".", ",")} s`));
    b.setAttribute("aria-pressed", String(lage!.gewaehlt === schluessel));
    b.disabled = laedt != null;
    if (laedt === schluessel) b.setAttribute("aria-busy", "true");
    b.title = titel;
    b.addEventListener("click", klick);
    return b;
  }
  function zeichnen() {
    const l = lage;
    if (!l) return void (box.hidden = true);
    const teile: HTMLElement[] = [], da = (team?.team && runden.get(l.strecke)?.l) || [], wahl = teamWahl(da, l.auto, l.gruppe);
    if (team?.team) {
      teile.push(el("span", "autos-titel", "Dein Team"), ...wahl.map((r) => chip(teamSchluessel(r), r.name, r.fahrzeug && r.fahrzeug !== l.auto ? o.kurzesAuto(r.fahrzeug, l.auto) : null, r.zeit,
        `Schnellste Runde${r.fahrzeug ? ` mit ${r.fahrzeug}` : ""} vom ${new Date(r.datum).toLocaleDateString("de-DE")}`, () => void waehlen(teamSchluessel(r), () => teamRundeHolen(r)))));
      const b = el("button", "link-knopf", wahl.length ? "Einrichten" : team.mitglieder.some((m) => m.teilt) ? "Hier noch keine Runde vom Team" : team.teile ? "Noch teilt sonst niemand" : "Runden im Team teilen");
      b.type = "button";
      b.title = "Vergleich im Team einrichten";
      b.addEventListener("click", () => void oeffnen());
      teile.push(b);
    }
    const { naechste, schnellste } = referenzWahl(refs.get(refKey(l))?.l ?? [], l.meine);
    if (schnellste) {
      const pole = o.pole(), ref = (z: RefZeile, name: string, titel: string) => chip(refSchluessel(z.id), name, null, z.zeit, titel, () => {
        if (pole || z.eigene) return void waehlen(refSchluessel(z.id), () => referenzHolen(z.id));
        poleFrage = !poleFrage;
        zeichnen();
      }, pole || z.eigene ? "" : "Pole");
      teile.push(el("span", "autos-titel", "GSRA-Referenz"));
      if (naechste) teile.push(ref(naechste, "Knapp vor dir", "Die nächste Runde vor deiner – daran lernst du am meisten"));
      teile.push(ref(schnellste, schnellste.eigene ? "Schnellste (deine)" : "Schnellste", `Schnellste geteilte Runde mit deinem Auto${l.gruppe === "trocken" ? "" : `, Strecke ${l.gruppe}`}`));
      if (poleFrage && !pole) teile.push(o.kasten("Tempo, Gas, Bremse und Gang der Referenz neben deinen – Kurve für Kurve, mit dem Grund für jeden Verlust."));
    }
    box.hidden = !teile.length;
    box.replaceChildren(...teile);
  }

  /** zur gezeigten Runde passend neu zeichnen; Listen kommen höchstens alle drei Minuten neu */
  async function zeigen(l: FremdeLage | null) {
    if (!l || !lage || refKey(l) !== refKey(lage)) poleFrage = false;
    lage = l && o.bereit() ? l : null;
    zeichnen();
    if (!lage) return;
    const nr = ++lauf, jetzt = lage;
    const holen: Promise<unknown>[] = [];
    if (jetzt.auto && !frisch(refs.get(refKey(jetzt)))) {
      refs.set(refKey(jetzt), { um: Date.now(), l: refs.get(refKey(jetzt))?.l ?? [] });
      holen.push(referenzZeilen(jetzt.strecke, jetzt.auto, 20, jetzt.gruppe, true).then((z) => refs.set(refKey(jetzt), { um: Date.now(), l: z }), () => undefined));
    }
    holen.push(standHolen().then(async (t) => {
      if (!t?.mitglieder.some((m) => m.teilt) || frisch(runden.get(jetzt.strecke))) return;
      runden.set(jetzt.strecke, { um: Date.now(), l: runden.get(jetzt.strecke)?.l ?? [] });
      runden.set(jetzt.strecke, { um: Date.now(), l: await teamRunden(jetzt.strecke) });
    }).catch(() => undefined));
    await Promise.all(holen);
    if (nr === lauf) zeichnen();
  }

  function dialogZeigen() {
    const drin = team?.team === true;
    angebot.replaceChildren();
    zeile.hidden = liste.hidden = !drin;
    if (!o.bereit()) stand.textContent = "Melde dich an, um deine Runden mit dem Team zu vergleichen.";
    else if (!o.alliance()) {
      stand.textContent = "";
      angebot.append(o.kasten("Eure Runden nebeneinander: Wo ist wer schneller, und was macht die Person dort anders? Mit Tempo, Pedalen, Lenkung und Fahrlinie.", "Im Alliance-Abo"));
    } else stand.textContent = !team ? "Gerade nicht zu erreichen – versuch es gleich noch einmal." : !drin ? "Du bist in keinem Team. Dein Team richtest du unter „Mitgliedschaft“ ein." : !teil.checked ? "" : o.autoKonto() ? "Neue Runden kommen von selbst dazu." : "Neue Runden kommen gerade nicht von selbst ins Konto. Einschalten: „Weitere“ › „Runden im Konto“.";
    if (!drin) return;
    liste.replaceChildren(...(team!.mitglieder.length ? team!.mitglieder.map((m) => {
      const li = el("li");
      li.append(el("strong", "", m.name), el("span", m.teilt ? "etikett ok" : "etikett", m.teilt ? "teilt" : "teilt noch nicht"));
      return li;
    }) : [el("li", "", "Außer dir ist noch niemand im Team.")]));
  }
  async function oeffnen() {
    dialog.showModal();
    teil.checked = team?.teile === true;
    dialogZeigen();
    await standHolen(true);
    teil.checked = team?.teile === true;
    dialogZeigen();
  }
  teil.addEventListener("change", async () => {
    const an = teil.checked;
    teil.disabled = true;
    try {
      teil.checked = await teamTeilen(an);
      if (team) team.teile = teil.checked;
      if (teil.checked) o.eingeschaltet();
      o.hinweis(teil.checked ? "Dein Team sieht jetzt deine gültigen Runden." : "Ausgeschaltet – dein Team sieht deine Runden nicht mehr.", "ok");
    } catch (e) {
      teil.checked = !an;
      o.hinweis(meldung(e), "fehler");
    } finally {
      teil.disabled = false;
      dialogZeigen();
      zeichnen();
    }
  });
  document.getElementById("teamZu")!.addEventListener("click", () => dialog.close());
  document.getElementById("vTeamKnopf")!.addEventListener("click", () => void oeffnen());

  return {
    zeigen,
    /** anderes Konto oder andere Stufe: alles vergessen */
    vergessen: () => { team = null; teamUm = 0; runden.clear(); refs.clear(); },
    /** eigene Referenz geteilt oder gelöscht */
    referenzenNeu: () => refs.clear(),
  };
}
