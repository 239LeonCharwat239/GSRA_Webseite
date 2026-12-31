// Fenster „Mitteilungen“ (Profil-Menü): dieses Gerät ein- und ausschalten, was sich melden darf, Ruhezeit, alle Geräte,
// und wie man GSRA als App aufs Handy legt. Gespeichert wird alles in der Datenbank (SQL 089).
import { el, fehlt, fenster, knopf, kleinerKnopf, schalter, symbol, w, zeit } from "./gruppen-fenster";
import { alsApp, anmeldungHier, arbeiter, geraetMelden, installieren, iphone, merkerSetzen, moeglich } from "./mitteilungen-start";

interface Geraet { id: string; name: string; art: string; seit: string; zuletzt: string | null; kennung: string }
interface Wahl { nachrichten: boolean; anrufe: boolean; vorschau: boolean; ruhe_ab: string | null; ruhe_bis: string | null; zone: string }
interface Stand { schluessel: string | null; geraete: Geraet[]; wahl: Wahl }
const db = () => w.supabaseClient || w.supabase;

const kennung = async (adresse: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(adresse)))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const grund = (e: any) => (fehlt(e) ? "Mitteilungen sind gleich verfügbar (Datenbank wird aktualisiert)." : w.gsraFriendlyError?.(e?.message) || e?.message || "Das hat nicht geklappt.");

export async function einschalten(schluessel: string): Promise<Stand> {
  const erlaubt = await Notification.requestPermission();
  if (erlaubt !== "granted") throw new Error(erlaubt === "denied" ? "Dein Browser blockiert Mitteilungen von GSRA. Erlaube sie in den Einstellungen der Seite (Symbol links neben der Adresse)." : "Ohne deine Erlaubnis geht es nicht. Du kannst es jederzeit wieder versuchen.");
  const r = await arbeiter(), key = bytes(schluessel);
  let s = await r.pushManager.getSubscription();
  // Mit einem alten Schlüssel angemeldet: neu anmelden, sonst käme nichts an
  const alt = s?.options.applicationServerKey ? new Uint8Array(s.options.applicationServerKey) : null;
  if (s && alt && (alt.length !== key.length || alt.some((b, i) => b !== key[i]))) { await s.unsubscribe(); s = null; }
  s ??= await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }).catch(() => { throw new Error("Der Mitteilungs-Dienst deines Browsers antwortet nicht. Bitte versuche es später noch einmal."); });
  const stand = (await geraetMelden(s)) as Stand, { data } = await db().auth.getSession();
  merkerSetzen({ wer: data?.session?.user?.id ?? "", am: Date.now() });
  return stand;
}
export async function ausschalten(): Promise<Stand | null> {
  const s = await anmeldungHier();
  merkerSetzen({ wer: "", am: 0 });
  if (!s) return null;
  const { data, error } = await db().rpc("push_abmelden", { _adresse: s.endpoint });
  await s.unsubscribe();
  if (error) throw error;
  return data as Stand;
}

export async function oeffnen(gleichAn = false): Promise<void> {
  const { data: sitzung } = await db().auth.getSession();
  if (!sitzung?.session) { location.href = "login.html"; return; }
  const { box } = fenster("Mitteilungen", "fa-bell", "mt-dialog");
  const inhalt = el("div", "mt-inhalt");
  inhalt.append(el("p", "mt-text", "Einen Moment …"));
  box.append(inhalt);
  const { data, error } = await db().rpc("push_stand");
  if (error || !data) { inhalt.replaceChildren(el("p", "mt-text", error ? grund(error) : "Das hat nicht geklappt. Bitte lade die Seite neu.")); return; }
  let stand = data as Stand, hier = "";
  const s = await anmeldungHier();
  if (s) hier = await kennung(s.endpoint);
  // Rückmeldung im Fenster selbst: Nicht jede Seite lädt die Hinweise unten rechts
  let meldung = "", art = "";
  const sagen = (text: string, wie: "gut" | "schlecht" | "") => { meldung = text; art = wie; };

  const speichern = async (neu: Partial<Wahl>) => {
    const davor = stand.wahl, wahl = { ...davor, ...neu, zone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Berlin" };
    stand = { ...stand, wahl }; // gleich merken: Ein zweiter Schalter kurz danach nähme den ersten sonst wieder zurück
    const r = await db().rpc("push_wahl_setzen", { _wahl: wahl });
    sagen(r.error ? grund(r.error) : "", r.error ? "schlecht" : "");
    if (stand.wahl !== wahl) return; // inzwischen kam eine neuere Änderung dazu
    stand = r.error ? { ...stand, wahl: davor } : (r.data as Stand);
    zeichnen();
  };
  const tun = async (arbeit: () => Promise<Stand | null>, gut: string) => {
    for (const b of inhalt.querySelectorAll("button")) b.disabled = true;
    try {
      const neu = await arbeit();
      if (neu) stand = neu;
      const jetzt = await anmeldungHier();
      hier = jetzt ? await kennung(jetzt.endpoint) : "";
      sagen(gut, "gut");
    } catch (e) { sagen(grund(e), "schlecht"); }
    zeichnen();
  };

  function zeichnen(): void {
    const an = stand.geraete.some((g) => g.kennung === hier), teile: HTMLElement[] = [];
    // 1) Dieses Gerät
    const lage = el("div", `mt-lage${an ? " an" : ""}`), wort = el("div"), kann = moeglich();
    lage.append(symbol(an ? "fa-circle-check" : "fa-bell-slash"), wort);
    wort.append(el("strong", "", an ? "Eingeschaltet auf diesem Gerät" : "Auf diesem Gerät aus"));
    const satz = an ? "Anrufe und Nachrichten kommen an, auch wenn GSRA geschlossen ist." : kann ? "Einmal einschalten, dann meldet sich dein Gerät bei Anrufen und Nachrichten." : iphone() && !alsApp()
      ? "Auf dem iPhone und iPad geht es, sobald GSRA auf dem Home-Bildschirm liegt (unten steht, wie)." : "Dieser Browser kann keine Mitteilungen empfangen. Mit Chrome, Edge, Firefox oder Safari geht es.";
    wort.append(el("small", "", satz));
    teile.push(lage);
    if (meldung) { const m = el("p", `mt-meldung ${art}`, meldung); m.setAttribute("role", "status"); teile.push(m); }
    if (kann) {
      const reihe = el("div", "mt-reihe");
      if (!an) {
        const b = knopf(stand.schluessel ? "Einschalten" : "Wird gerade eingerichtet …", "primary", () => void tun(() => einschalten(stand.schluessel!), "Mitteilungen sind eingeschaltet."));
        b.disabled = !stand.schluessel;
        reihe.append(b);
      } else reihe.append(
        knopf("Ausprobieren", "primary", () => void tun(async () => { const r = await db().rpc("push_testen"); if (r.error) throw r.error; return null; }, "Gleich kommt eine Mitteilung.")),
        knopf("Ausschalten", "secondary", () => void tun(ausschalten, "Mitteilungen sind aus.")));
      teile.push(reihe);
    }
    // 2) Was sich melden darf
    if (stand.geraete.length) {
      const liste = el("div", "mt-schalter");
      for (const [was, titel, erklaert] of [["anrufe", "Anrufe", "Dein Gerät klingelt, wenn dich jemand anruft"], ["nachrichten", "Nachrichten", "In großen Gruppen nur, wenn du erwähnt wirst"], ["vorschau", "Text der Nachricht zeigen", "Aus: Es steht nur „Neue Nachricht“ da"]] as const) {
        const { zeile, feld } = schalter(titel, erklaert, stand.wahl[was], true, `mt-${was}`);
        feld.addEventListener("change", () => void speichern({ [was]: feld.checked }));
        liste.append(zeile);
      }
      const ruhe = Boolean(stand.wahl.ruhe_ab), { zeile, feld } = schalter("Ruhezeit", "In dieser Zeit meldet sich nichts, auch keine Anrufe", ruhe, true, "mt-ruhe");
      feld.addEventListener("change", () => void speichern(feld.checked ? { ruhe_ab: "22:00", ruhe_bis: "07:00" } : { ruhe_ab: null, ruhe_bis: null }));
      liste.append(zeile);
      if (ruhe) {
        const zeiten = el("div", "mt-zeiten");
        for (const [was, titel] of [["ruhe_ab", "Von"], ["ruhe_bis", "Bis"]] as const) {
          const l = el("label", "", ""), e = el("input", "gsra-dialog-input");
          e.type = "time";
          e.value = (stand.wahl[was] ?? "").slice(0, 5);
          e.addEventListener("change", () => { if (e.value) void speichern({ [was]: e.value }); });
          l.append(el("span", "", titel), e);
          zeiten.append(l);
        }
        liste.append(zeiten);
      }
      teile.push(liste);
      // 3) Alle Geräte
      const geraete = el("div", "mt-geraete");
      geraete.append(el("h4", "", "Deine Geräte"));
      for (const g of stand.geraete) {
        const z = el("div", "mt-geraet"), t = el("div");
        t.append(el("strong", "", g.name + (g.kennung === hier ? " (dieses Gerät)" : "")), el("small", "", g.zuletzt ? `Letzte Mitteilung: ${zeit(g.zuletzt)} Uhr` : `Dabei seit ${zeit(g.seit)} Uhr`));
        z.append(symbol(/Android|iPhone|iPad/.test(g.name) ? "fa-mobile-screen" : "fa-desktop"), t);
        if (g.kennung !== hier) z.append(kleinerKnopf("fa-xmark", "Gerät entfernen", g.name, true, () => void tun(async () => { const r = await db().rpc("push_abmelden", { _id: g.id }); if (r.error) throw r.error; return r.data as Stand; }, "Gerät entfernt.")));
        geraete.append(z);
      }
      teile.push(geraete);
    }
    // 4) GSRA als App auf dem Handy
    if (!alsApp()) {
      const handy = el("div", "mt-handy");
      handy.append(el("h4", "", "GSRA als App auf dem Handy"));
      const angebot = installieren();
      if (angebot) handy.append(el("p", "mt-text", "Mit eigenem Symbol und ohne Adressleiste, kostenlos und ohne App-Laden."), knopf("Installieren", "secondary", () => void angebot.prompt().catch(() => {})));
      else {
        const schritte = el("ol", "mt-schritte");
        for (const t of iphone() ? ["Tippe in Safari auf „Teilen“ (Quadrat mit Pfeil).", "Wähle „Zum Home-Bildschirm“.", "Öffne GSRA über das neue Symbol und schalte hier die Mitteilungen ein."]
          : ["Öffne diese Seite auf dem Handy: Android in Chrome, iPhone in Safari.", "Android: Menü mit den drei Punkten, dann „App installieren“. iPhone: „Teilen“, dann „Zum Home-Bildschirm“.", "Öffne GSRA über das neue Symbol und schalte hier die Mitteilungen ein."]) schritte.append(el("li", "", t));
        handy.append(schritte);
      }
      teile.push(handy);
    }
    inhalt.replaceChildren(...teile);
  }
  zeichnen();
  if (gleichAn && moeglich() && stand.schluessel && !stand.geraete.some((g) => g.kennung === hier)) void tun(() => einschalten(stand.schluessel!), "Mitteilungen sind eingeschaltet.");
}
