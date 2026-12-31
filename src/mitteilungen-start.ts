// Mitteilungen aufs Gerät: der kleine Teil, der auf jeder Seite läuft. Das Fenster dazu (mitteilungen.ts) lädt erst beim Öffnen.
//  * Knopf „Mitteilungen“ im Profil-Menü (auth-nav.js)
//  * Beim Abmelden vom Konto wird auch das Gerät abgemeldet – sonst kämen auf einem geteilten Handy fremde Nachrichten an
//  * Einmal am Tag wird nachgesehen, ob die Anmeldung des Geräts noch stimmt (Browser wechseln die Adresse manchmal)

const w = window as any;
const MERKER = "gsra-mitteilungen"; // { wer, am, spaeter, mal }
export interface Merker { wer?: string; am?: number; spaeter?: number; mal?: number }
export const merker = (): Merker => { try { return (JSON.parse(localStorage.getItem(MERKER) ?? "{}") as Merker) ?? {}; } catch { return {}; } };
export const merkerSetzen = (neu: Merker) => { try { localStorage.setItem(MERKER, JSON.stringify({ ...merker(), ...neu })); } catch { /* gesperrt */ } };

export const inApp = () => Array.isArray(w.gsraAppKann);
export const moeglich = () => !inApp() && window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
export const alsApp = () => window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
export const iphone = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const db = () => w.supabaseClient || w.supabase;

/** Service Worker anmelden. Als Modul; wer das nicht kann, bekommt ihn als gewöhnliches Skript */
export const arbeiter = async (): Promise<ServiceWorkerRegistration> => {
  await navigator.serviceWorker.register("/sw.js", { type: "module" }).catch(() => navigator.serviceWorker.register("/sw.js"));
  return navigator.serviceWorker.ready;
};
/** Anmeldung dieses Browsers beim Mitteilungs-Dienst, falls es eine gibt */
export const anmeldungHier = async (): Promise<PushSubscription | null> => {
  try { return (await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription()) ?? null; } catch { return null; }
};
export async function geraetMelden(s: PushSubscription): Promise<any> {
  const k = s.toJSON().keys ?? {};
  const { data, error } = await db().rpc("push_anmelden", { _adresse: s.endpoint, _schluessel: k.p256dh ?? "", _geheim: k.auth ?? "", _name: geraetename(navigator.userAgent) });
  if (error) throw error;
  return data;
}
/** „Chrome auf Android“ – zum Wiedererkennen in der Geräteliste */
export function geraetename(ua: string): string {
  const system = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Macintosh/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "";
  const browser = /Edg(A|iOS)?\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /(Firefox|FxiOS)\//.test(ua) ? "Firefox" : /(Chrome|CriOS)\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return system ? `${browser} auf ${system}` : browser;
}

/** „App installieren“: Android und PC bieten es selbst an. Das Ereignis kommt früh, darum hier merken */
export type Angebot = Event & { prompt: () => Promise<unknown> };
let angebot: Angebot | null = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); angebot = e as Angebot; });
window.addEventListener("appinstalled", () => { angebot = null; });
export const installieren = () => angebot;

w.gsraMitteilungen = () => void import("./mitteilungen").then((m) => m.oeffnen());
/** Vor dem Abmelden vom Konto (auth-nav.js) */
w.gsraMitteilungenAb = async () => {
  if (!merker().wer) return;
  const s = await anmeldungHier();
  merkerSetzen({ wer: "", am: 0 });
  if (!s) return;
  await db()?.rpc("push_abmelden", { _adresse: s.endpoint });
  await s.unsubscribe();
};

async function nachsehen(): Promise<void> {
  const m = merker(), { data } = await db().auth.getSession(), wer = data?.session?.user?.id as string | undefined;
  if (!wer) return;
  if (m.wer && Notification.permission === "granted") {
    if (m.wer === wer && Date.now() - (m.am ?? 0) < 86_400_000) return;
    const s = await anmeldungHier();
    // Anderes Konto in diesem Browser: Es bekommt erst Mitteilungen, wenn es sie selbst einschaltet
    if (m.wer !== wer) { merkerSetzen({ wer: "", am: 0 }); await s?.unsubscribe(); return; }
    if (s) await geraetMelden(s);
    merkerSetzen(s ? { am: Date.now() } : { wer: "", am: 0 });
    return;
  }
  // Im Messenger höchstens zweimal anbieten, mit einem Monat Abstand
  if (!/^\/messenger/.test(location.pathname) || Notification.permission !== "default" || (m.mal ?? 0) >= 2 || Date.now() < (m.spaeter ?? 0)) return;
  if (!(m.mal ?? 0) && !m.spaeter) { merkerSetzen({ spaeter: Date.now() + 3_600_000 }); return; } // nicht gleich beim ersten Besuch
  anbieten(m.mal ?? 0);
}
function anbieten(mal: number): void {
  const karte = document.createElement("div"), t = document.createElement("div"), knoepfe = document.createElement("div");
  const bauen = (tag: "strong" | "p" | "button", text: string, klasse = "") => Object.assign(document.createElement(tag), { textContent: text, className: klasse });
  const zu = () => { karte.remove(); merkerSetzen({ mal: mal + 1, spaeter: Date.now() + 30 * 86_400_000 }); };
  karte.className = "mt-angebot";
  karte.setAttribute("role", "status");
  t.append(bauen("strong", "Anrufe und Nachrichten nicht verpassen?"), bauen("p", "Dein Gerät meldet sich dann auch, wenn GSRA geschlossen ist."));
  const an = bauen("button", "Einschalten", "gsra-dialog-btn primary"), aus = bauen("button", "Später", "gsra-dialog-btn secondary");
  an.addEventListener("click", () => { zu(); void import("./mitteilungen").then((x) => x.oeffnen(true)); });
  aus.addEventListener("click", zu);
  knoepfe.append(aus, an);
  karte.append(t, knoepfe);
  document.body.append(karte);
}

if (inApp()) document.documentElement.classList.add("gsra-in-app"); // eigene Hinweise der App, der Menüpunkt entfällt
else if (moeglich()) window.setTimeout(() => void nachsehen().catch(() => {}), 9000);
