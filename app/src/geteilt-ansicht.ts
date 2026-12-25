// Ansicht „Vergleich per Link teilen“ (SQL 069, Wunsch 07.12.): Link erstellen (Teilen-Dialog), geteilte Vergleiche
// öffnen und verwalten (eigener Dialog), Leiste über dem Vergleich mit Notizen für den Coach und „gemeinsam ansehen“.
// Logik und Datenbank: vergleich-teilen.ts. Alle Texte über textContent; Links nur https und nur zur GSRA-Webseite.

import { ladeAnzeige } from "../../src/ladeanimation.ts";
import {
  anBuchungHaengen, coachZiele, Gleichlauf, gemeinsamVerbinden, kennungAus, linkFuer, meineVergleiche, MAX_NOTIZ, notizenHolen, notizLoeschen, notizSchreiben,
  vergleichHolen, vergleichLoeschen, vergleichTeilen,
  type AbspielStand, type GeteilterVergleich, type Notiz, type TeilenAuftrag, type Verbindung,
} from "./vergleich-teilen.ts";

type Melden = (text: string, art?: "ok" | "fehler") => void;
export type GeteiltWirt = {
  /** der gerade gezeigte Vergleich zum Teilen (null = keine zwei Runden gewählt) */
  auftrag(): TeilenAuftrag | null;
  /** Warum sich dieser Vergleich nicht als Link teilen lässt (fremde Runde als Referenz); null = geht */
  gesperrt(): string | null;
  angemeldet(): boolean;
  /** beide Runden in den Vergleich legen und zeigen */
  anzeigen(v: GeteilterVergleich): Promise<void>;
  /** geteilte Runden wieder aus dem Vergleich nehmen */
  entfernen(): void;
  /** Stelle (0 = Start, 1 = Ziel), an der Abspielen bzw. Cursor gerade sind */
  stelleJetzt(): number;
  stelleText(stelle: number): string;
  /** Anteil der Abspielzeit (0–1) an einer Stelle – für die Marken auf der Zeitleiste; null = nichts zu zeigen */
  zeitAnteil(stelle: number): number | null;
  springen(stelle: number): void;
  stand(): AbspielStand;
  standSetzen(a: { zeit: number | null; start: boolean; pause: boolean; tempo: number | null }): void;
  messengerOeffnen(): void;
  melden: Melden;
};

const $ = <T extends HTMLElement = HTMLElement>(id: string) => {
  const e = document.getElementById(id);
  if (!e) throw new Error(`#${id} fehlt`);
  return e as T;
};
function neu<K extends keyof HTMLElementTagNameMap>(tag: K, klasse = "", text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text) e.textContent = text;
  return e;
}
const knopf = (text: string, klasse = "knopf leise") => {
  const b = neu("button", klasse, text);
  b.type = "button";
  return b;
};
const datumText = (iso: string) => new Date(iso).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const tagText = (iso: string) => new Date(iso).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
const fehlerText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const rundenzeit = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(3).padStart(6, "0")}`.replace(".", ",");

async function kopieren(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    console.warn("Link kopieren:", e);
    return false;
  }
}

export function geteiltEinrichten(w: GeteiltWirt) {
  let aktiv: GeteilterVergleich | null = null;
  let notizen: Notiz[] = [];
  let verbindung: Verbindung | null = null;
  let gleichlauf: Gleichlauf | null = null;
  let letzterLink: string | null = null;
  let notizStelle = 0;

  // ------------------------------------------------------------ Teilen-Dialog: Link erstellen
  const linkStand = $("teilenLinkStand");
  const linkFeld = $<HTMLInputElement>("teilenLinkFeld");
  const linkFertig = $("teilenLinkFertig");
  const erstellen = $<HTMLButtonElement>("teilenLinkErstellen");
  const linkSystem = $<HTMLButtonElement>("teilenLinkSystem");
  /** beim Öffnen des Teilen-Dialogs: Stand zurücksetzen, Anmeldung prüfen */
  function linkBereichZeigen() {
    linkFertig.hidden = true;
    letzterLink = null;
    linkFeld.value = "";
    erstellen.disabled = false;
    const an = w.angemeldet();
    erstellen.hidden = !an;
    $("teilenWer").hidden = !an;
    linkStand.textContent = an ? "" : "Zum Erstellen eines Links bitte in der GSRA anmelden – das Bild oben geht auch ohne.";
  }
  // Ein Klick für den Coach: teilen (nur Mitglieder) und an die Buchung hängen
  const coachStand = $("teilenCoachStand");
  let oeffnung = 0;
  async function coachBereichZeigen() {
    const bereich = $("teilenCoach"), liste = $("teilenCoachListe"), nr = ++oeffnung;
    bereich.hidden = true;
    coachStand.textContent = "";
    if (!w.angemeldet()) return;
    const ziele = await coachZiele().catch(() => []);
    if (nr !== oeffnung || !ziele.length) return;
    let geteilt: string | null = null;
    const knoepfe = ziele.map((z) => {
      const b = knopf(`${z.titel} bei ${z.coach}${z.termin ? ` · ${datumText(z.termin)}` : ""}`, "knopf");
      b.addEventListener("click", async () => {
        const auftrag = w.auftrag();
        if (!auftrag) return void (coachStand.textContent = w.gesperrt() ?? "Wähl zuerst zwei Runden für den Vergleich.");
        for (const k of knoepfe) k.disabled = true;
        coachStand.textContent = "Runden werden gepackt und hochgeladen …";
        try {
          geteilt ??= await vergleichTeilen({ ...auftrag, nurMitglieder: true });
          const bis = await anBuchungHaengen(z.id, geteilt);
          coachStand.textContent = `Fertig – ${z.coach} sieht den Vergleich jetzt bei eurer Buchung${bis ? ` (bis ${tagText(bis)})` : ""}.${z.vergleich ? " Der bisherige Vergleich dort wurde ersetzt." : ""}`;
          z.vergleich = geteilt;
        } catch (e) {
          coachStand.textContent = fehlerText(e);
        } finally {
          for (const k of knoepfe) k.disabled = false;
        }
      });
      return b;
    });
    liste.replaceChildren(...knoepfe);
    bereich.hidden = false;
  }
  $("vTeilen").addEventListener("click", () => {
    linkBereichZeigen();
    void coachBereichZeigen();
  });
  erstellen.addEventListener("click", async () => {
    const auftrag = w.auftrag();
    if (!auftrag) return void (linkStand.textContent = w.gesperrt() ?? "Wähl zuerst zwei Runden für den Vergleich.");
    const nur = document.querySelector<HTMLInputElement>('input[name="teilenWer"]:checked')?.value === "mitglieder";
    erstellen.disabled = true;
    linkStand.textContent = "Runden werden gepackt und hochgeladen …";
    try {
      const id = await vergleichTeilen({ ...auftrag, nurMitglieder: nur });
      letzterLink = linkFuer(id);
      linkFeld.value = letzterLink;
      linkFertig.hidden = false;
      linkSystem.hidden = !(typeof navigator.share === "function");
      const kopiert = await kopieren(letzterLink);
      linkStand.textContent = `${kopiert ? "Link erstellt und kopiert" : "Link erstellt"} – 30 Tage gültig${nur ? ", nur für angemeldete GSRA-Mitglieder" : ""}. Dein Coach kann darin Notizen hinterlassen.`;
    } catch (e) {
      linkStand.textContent = fehlerText(e);
    } finally {
      erstellen.disabled = false;
    }
  });
  $("teilenLinkKopieren").addEventListener("click", async () => {
    if (!letzterLink) return;
    if (await kopieren(letzterLink)) linkStand.textContent = "Kopiert – jetzt in WhatsApp, Discord oder im GSRA-Messenger einfügen (Strg + V).";
    else {
      linkFeld.select();
      linkStand.textContent = "Kopieren ging hier nicht – der Link ist markiert, kopiere ihn mit Strg + C.";
    }
  });
  $("teilenMessenger").addEventListener("click", async () => {
    if (!letzterLink) return;
    const kopiert = await kopieren(letzterLink);
    w.melden(kopiert ? "Link kopiert – im Messenger den Chat mit deinem Coach öffnen und einfügen (Strg + V)." : "Im Messenger den Link einfügen – er steht im Teilen-Dialog.", "ok");
    ($("teilenDialog") as HTMLDialogElement).close();
    w.messengerOeffnen();
  });
  linkSystem.addEventListener("click", async () => {
    if (!letzterLink) return;
    try {
      await navigator.share({ title: "GSRA-Rundenvergleich", text: "Schau dir meinen Rundenvergleich an:", url: letzterLink });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) linkStand.textContent = "Teilen ging hier nicht – kopiere den Link.";
    }
  });

  // ------------------------------------------------------------ Dialog: geteilten Vergleich öffnen, eigene verwalten
  const dialog = $<HTMLDialogElement>("geteiltDialog");
  const feld = $<HTMLInputElement>("geteiltFeld");
  const stand = $("geteiltStand");
  async function eigeneZeigen() {
    const liste = $("geteiltListe");
    const bereich = $("geteiltEigene");
    if (!w.angemeldet()) {
      bereich.hidden = true;
      return;
    }
    bereich.hidden = false;
    const laedt = neu("li", "hinweis");
    laedt.append(ladeAnzeige("Wird geladen …", true));
    liste.replaceChildren(laedt);
    let eigene;
    try {
      eigene = await meineVergleiche();
    } catch (e) {
      liste.replaceChildren(neu("li", "hinweis", fehlerText(e)));
      return;
    }
    if (!eigene.length) return void liste.replaceChildren(neu("li", "hinweis", "Noch nichts geteilt – im Vergleich auf „Teilen“ › „Link erstellen“."));
    liste.replaceChildren(...eigene.map((m) => {
      const li = neu("li");
      const info = neu("div", "geteilt-info");
      info.append(neu("strong", "", m.strecke), neu("span", "", `${rundenzeit(m.refZeit)} gegen ${rundenzeit(m.duZeit)}${m.fahrzeug ? ` · ${m.fahrzeug}` : ""}`),
        neu("small", "", `geteilt ${datumText(m.erstellt)} · gültig bis ${tagText(m.gueltigBis)} · ${m.nurMitglieder ? "nur Mitglieder" : "alle mit Link"}${m.notizen ? ` · ${m.notizen} ${m.notizen === 1 ? "Notiz" : "Notizen"}` : ""}`));
      const oeffnen = knopf("Öffnen", "knopf");
      oeffnen.addEventListener("click", () => {
        dialog.close();
        void geteiltOeffnen(m.id);
      });
      const link = knopf("Link kopieren");
      link.addEventListener("click", async () => {
        stand.textContent = (await kopieren(linkFuer(m.id))) ? "Link kopiert." : `Link: ${linkFuer(m.id)}`;
      });
      const weg = knopf("Löschen", "knopf leise gefahr");
      weg.addEventListener("click", async () => {
        if (!confirm(`Geteilten Vergleich „${m.strecke}“ löschen? Der Link funktioniert danach nicht mehr, die Notizen sind weg.`)) return;
        try {
          await vergleichLoeschen(m.id);
          if (aktiv?.id === m.id) beenden(true);
          stand.textContent = "Gelöscht.";
          void eigeneZeigen();
        } catch (e) {
          stand.textContent = fehlerText(e);
        }
      });
      const knoepfe = neu("div", "geteilt-knoepfe");
      knoepfe.append(oeffnen, link, weg);
      li.append(info, knoepfe);
      return li;
    }));
  }
  $("vGeteiltKnopf").addEventListener("click", () => {
    feld.value = "";
    stand.textContent = "";
    dialog.showModal();
    void eigeneZeigen();
  });
  $("geteiltForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const id = kennungAus(feld.value);
    if (!id) return void (stand.textContent = "Das ist kein Link zu einem geteilten GSRA-Vergleich.");
    dialog.close();
    void geteiltOeffnen(id);
  });
  $("geteiltZu").addEventListener("click", () => dialog.close());

  // ------------------------------------------------------------ Leiste über dem Vergleich
  const leiste = $("vGeteilt");
  const gemeinsamKnopf = $<HTMLButtonElement>("vGemeinsam");
  const gemeinsamStand = $("vGemeinsamStand");

  async function geteiltOeffnen(kennung: string) {
    w.melden("Geteilter Vergleich wird geladen …");
    let v: GeteilterVergleich;
    try {
      v = await vergleichHolen(kennung);
    } catch (e) {
      w.melden(fehlerText(e), "fehler");
      return;
    }
    beenden(false);
    await w.anzeigen(v);
    aktiv = v;
    notizen = [];
    $("vGeteiltInfo").textContent = `${v.strecke}${v.fahrzeug ? ` · ${v.fahrzeug}` : ""} · ${v.eigen ? "von dir geteilt" : "mit dir geteilt"} am ${tagText(v.erstellt)} · bis ${tagText(v.gueltigBis)}`;
    leiste.hidden = false;
    $("vNotizNeu").hidden = !w.angemeldet();
    $("vNotizAnmelden").hidden = w.angemeldet();
    w.melden(v.eigen ? "Dein geteilter Vergleich ist geöffnet." : "Geteilter Vergleich geöffnet – hier siehst du, was dein Fahrer geteilt hat.", "ok");
    await notizenLaden();
  }

  async function notizenLaden() {
    if (!aktiv) return;
    const id = aktiv.id;
    try {
      const n = await notizenHolen(id);
      if (aktiv?.id !== id) return;
      notizen = n;
    } catch (e) {
      $("vNotizenListe").replaceChildren(neu("li", "hinweis", fehlerText(e)));
      return;
    }
    notizenZeigen();
  }

  function notizenZeigen() {
    const liste = $("vNotizenListe");
    $("vNotizenZahl").textContent = notizen.length ? String(notizen.length) : "";
    if (!notizen.length) {
      liste.replaceChildren(neu("li", "hinweis", w.angemeldet()
        ? "Noch keine Notizen. Spiel die Runde ab oder fahr über die Diagramme und halte fest, was an dieser Stelle auffällt."
        : "Noch keine Notizen."));
    } else {
      liste.replaceChildren(...notizen.map((n) => {
        const li = neu("li", n.vomErsteller ? "vom-fahrer" : "vom-coach");
        const sprung = neu("button", "notiz-sprung");
        sprung.type = "button";
        sprung.title = "Zur Stelle springen";
        const wer = n.von ?? (n.vomErsteller ? "Fahrer" : "Coach");
        sprung.append(neu("span", "notiz-stelle", w.stelleText(n.stelle)), neu("span", "notiz-text", n.text), neu("small", "", `${wer}${n.eigen ? " (du)" : ""} · ${datumText(n.erstellt)}`));
        sprung.addEventListener("click", () => w.springen(n.stelle));
        li.append(sprung);
        if (n.loeschbar) {
          const weg = neu("button", "notiz-weg", "×");
          weg.type = "button";
          weg.title = "Notiz löschen";
          weg.setAttribute("aria-label", "Notiz löschen");
          weg.addEventListener("click", async () => {
            if (!confirm("Diese Notiz löschen?")) return;
            try {
              await notizLoeschen(n.id);
              await notizenLaden();
            } catch (e) {
              w.melden(fehlerText(e), "fehler");
            }
          });
          li.append(weg);
        }
        return li;
      }));
    }
    markenBauen();
  }

  /** Notizen als Marken über der Zeitleiste – anklicken springt hin */
  function markenBauen() {
    const ziel = $("vNotizMarken");
    if (!aktiv || !notizen.length) {
      ziel.hidden = true;
      ziel.replaceChildren();
      return;
    }
    const marken = notizen.flatMap((n) => {
      const anteil = w.zeitAnteil(n.stelle);
      if (anteil == null) return [];
      const b = neu("button");
      b.type = "button";
      b.style.left = `${Math.max(0, Math.min(100, anteil * 100))}%`;
      b.title = `${w.stelleText(n.stelle)}: ${n.text.slice(0, 80)}`;
      b.setAttribute("aria-label", `Notiz bei ${w.stelleText(n.stelle)}`);
      b.addEventListener("click", () => w.springen(n.stelle));
      return [b];
    });
    ziel.replaceChildren(...marken);
    ziel.hidden = !marken.length;
  }

  // Notiz schreiben (Dialog, Wunsch: Formulare als Dialog) – Stelle wird beim Öffnen festgehalten
  const notizDialog = $<HTMLDialogElement>("notizDialog");
  const notizText = $<HTMLTextAreaElement>("notizText");
  const notizRest = $("notizRest");
  const notizStand = $("notizStand");
  const restZeigen = () => (notizRest.textContent = `${MAX_NOTIZ - [...notizText.value].length} Zeichen frei`);
  notizText.maxLength = MAX_NOTIZ;
  notizText.addEventListener("input", restZeigen);
  $("vNotizNeu").addEventListener("click", () => {
    if (!aktiv) return;
    notizStelle = w.stelleJetzt();
    $("notizStelle").textContent = w.stelleText(notizStelle);
    notizText.value = "";
    notizStand.textContent = "";
    restZeigen();
    notizDialog.showModal();
    notizText.focus();
  });
  $("notizForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!aktiv) return notizDialog.close();
    const knopfSpeichern = $<HTMLButtonElement>("notizSpeichern");
    knopfSpeichern.disabled = true;
    try {
      await notizSchreiben(aktiv.id, notizStelle, notizText.value);
      notizDialog.close();
      await notizenLaden();
    } catch (err) {
      notizStand.textContent = fehlerText(err);
    } finally {
      knopfSpeichern.disabled = false;
    }
  });
  $("notizAbbrechen").addEventListener("click", () => notizDialog.close());
  $("vNotizenNeuLaden").addEventListener("click", () => void notizenLaden());

  // ------------------------------------------------------------ gemeinsam ansehen
  function gemeinsamAus() {
    verbindung?.trennen();
    verbindung = null;
    gleichlauf = null;
    gemeinsamKnopf.setAttribute("aria-pressed", "false");
    gemeinsamKnopf.textContent = "Gemeinsam ansehen";
    gemeinsamStand.textContent = "";
  }
  gemeinsamKnopf.addEventListener("click", () => {
    if (!aktiv) return;
    if (verbindung) return gemeinsamAus();
    gemeinsamKnopf.setAttribute("aria-pressed", "true");
    gemeinsamKnopf.textContent = "Gemeinsam ansehen beenden";
    gemeinsamStand.textContent = "Verbinde …";
    const gl = new Gleichlauf((s) => verbindung?.senden(s));
    gleichlauf = gl;
    gl.beobachten(w.stand(), performance.now()); // Ausgangsstand: der erste Sprung danach wird schon gemeldet
    let bisher = 0;
    try {
      verbindung = gemeinsamVerbinden(aktiv.id, {
        stand: (s) => {
          if (gleichlauf !== gl) return;
          w.standSetzen(gl.uebernehmen(s, w.stand(), performance.now()));
        },
        anzahl: (n) => {
          if (gleichlauf !== gl) return;
          // jemand ist dazugekommen: den eigenen Stand einmal melden – aber nur, wer schon da war (sonst überschriebe
          // der Neue den Stand der anderen)
          if (bisher >= 1 && n > bisher) gl.melden(w.stand(), performance.now());
          bisher = n;
          gemeinsamStand.textContent = n <= 1 ? "Warte auf deinen Coach – er öffnet denselben Link und tippt auf „Gemeinsam ansehen“." : `${n} schauen gemeinsam – Abspielen, Pause und Springen laufen bei allen mit.`;
        },
        status: (ok) => {
          if (gleichlauf !== gl) return;
          if (!ok) {
            gemeinsamAus();
            gemeinsamStand.textContent = "Gemeinsam ansehen ging gerade nicht – bitte später noch einmal versuchen.";
          }
        },
      });
    } catch (e) {
      gemeinsamAus();
      gemeinsamStand.textContent = fehlerText(e);
    }
  });

  $("vGeteiltLink").addEventListener("click", async () => {
    if (!aktiv) return;
    w.melden((await kopieren(linkFuer(aktiv.id))) ? "Link kopiert." : `Link: ${linkFuer(aktiv.id)}`, "ok");
  });
  $("vGeteiltZu").addEventListener("click", () => beenden(true));

  /** Geteilten Vergleich schließen (mitEntfernen: Runden auch aus dem Vergleich nehmen) */
  function beenden(mitEntfernen: boolean) {
    const war = aktiv;
    gemeinsamAus();
    aktiv = null;
    notizen = [];
    leiste.hidden = true;
    markenBauen();
    if (war && mitEntfernen) w.entfernen();
  }

  return {
    oeffnen: geteiltOeffnen,
    aktiv: () => aktiv,
    /** bei jedem neuen Bild des Abspielers */
    beobachten() {
      if (gleichlauf) gleichlauf.beobachten(w.stand(), performance.now());
    },
    markenBauen,
    /** Strecke gewechselt o. Ä.: Leiste zu, Runden sind schon weg */
    beenden: () => beenden(false),
  };
}
