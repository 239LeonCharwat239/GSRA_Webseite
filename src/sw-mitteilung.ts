// Mitteilungen im Service Worker (Wunsch 30.12.): zeigt an, was die Server-Funktion „mitteilungen“ schickt, auch wenn keine
// GSRA-Seite offen ist. Der Inhalt kommt verschlüsselt an und wird erst hier gelesen; Texte sind reiner Text, nie HTML.
// Ein Anruf bleibt stehen, vibriert und meldet sich alle paar Sekunden neu, bis jemand abhebt (das steuert die Datenbank).

interface Was { art?: string; titel?: string; text?: string; marke?: string; ziel?: string; kennwort?: string; verpasst?: boolean }
interface Fenster { url: string; focused: boolean; focus(): Promise<unknown>; navigate(url: string): Promise<unknown>; postMessage(d: unknown): void }
interface Arbeiter {
  location: Location;
  registration: { showNotification(titel: string, o: object): Promise<void>; getNotifications(o?: { tag?: string }): Promise<Notification[]> };
  clients: { matchAll(o: object): Promise<Fenster[]>; openWindow(url: string): Promise<unknown> };
  addEventListener(art: string, f: (e: any) => void): void;
}
const ich = self as unknown as Arbeiter;
const DB = "https://mqqyvpmddaastacldbyy.supabase.co/rest/v1/rpc/push_ablehnen";
const OEFFENTLICH = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1xcXl2cG1kZGFhc3RhY2xkYnl5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc0MzAzNzUsImV4cCI6MjEwMzAwNjM3NX0.OWY2FUS7n9Jw-6FP0Hp1B9aY6AUAkEpZ6Xd7MpS0GLI";
const KLINGELN = [500, 250, 500, 1000, 500, 250, 500, 1000, 500, 250, 500];

const text = (x: unknown, laenge: number) => (typeof x === "string" ? x.slice(0, laenge) : "");
/** Ziele nur innerhalb der eigenen Seite, und nur der Messenger */
export function zielPruefen(ziel: unknown, herkunft: string): string {
  try { const u = new URL(String(ziel), herkunft); if (u.origin === herkunft && u.pathname === "/messenger.html") return u.href; } catch { /* unlesbar */ }
  return `${herkunft}/messenger.html`;
}
/** Wie eine Mitteilung aussieht (rein, für Tests) */
export function aussehen(w: Was, herkunft: string): { titel: string; o: Record<string, unknown> } {
  const anruf = w.art === "anruf", ende = w.art === "anruf-ende";
  return {
    titel: text(w.titel, 80) || "GSRA",
    o: {
      body: text(w.text, 300), tag: text(w.marke, 80) || "gsra", icon: "/app-symbole/gsra-192.png", badge: "/app-symbole/gsra-leiste-96.png", lang: "de",
      // „renotify“: Klingelt bei jeder Wiederholung neu, sonst würde die Mitteilung nur still ersetzt
      renotify: !ende || w.verpasst === true, requireInteraction: anruf, silent: ende && w.verpasst !== true,
      ...(anruf ? { vibrate: KLINGELN, actions: [{ action: "annehmen", title: "Annehmen" }, { action: "ablehnen", title: "Ablehnen" }] } : {}),
      data: { ziel: zielPruefen(w.ziel, herkunft), art: text(w.art, 20), kennwort: /^[0-9a-f-]{36}$/.test(w.kennwort ?? "") ? w.kennwort : "" },
    },
  };
}

if (typeof ich.addEventListener === "function" && ich.registration) {
  const herkunft = ich.location.origin;
  ich.addEventListener("push", (e) => e.waitUntil((async () => {
    let w: Was = {};
    try { w = (e.data?.json() as Was) ?? {}; } catch { /* dann der allgemeine Hinweis */ }
    // Der Messenger ist offen und vorne: Er zeigt es selbst (Ton, Punkt, Klingeln)
    if (w.art === "nachricht" || w.art === "anruf") {
      const offen = await ich.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (offen.some((c) => c.focused && new URL(c.url).pathname.startsWith("/messenger"))) return;
    }
    const { titel, o } = aussehen(w, herkunft);
    await ich.registration.showNotification(titel, o);
    if (w.art === "anruf-ende" && !w.verpasst) setTimeout(() => void ich.registration.getNotifications({ tag: o.tag as string }).then((l) => l.forEach((n) => n.close())), 4000);
  })()));

  ich.addEventListener("notificationclick", (e) => {
    const n = e.notification as Notification & { data: { ziel: string; art: string; kennwort: string } }, d = n.data ?? {};
    n.close();
    if (e.action === "ablehnen") {
      if (d.kennwort) e.waitUntil(fetch(DB, { method: "POST", headers: { "Content-Type": "application/json", apikey: OEFFENTLICH, Authorization: `Bearer ${OEFFENTLICH}` }, body: JSON.stringify({ _kennwort: d.kennwort }) }).catch(() => {}));
      return;
    }
    e.waitUntil((async () => {
      const ziel = zielPruefen(d.ziel, herkunft) + (e.action === "annehmen" ? "&annehmen=1" : "");
      const offen = await ich.clients.matchAll({ type: "window", includeUncontrolled: true });
      const da = offen.find((c) => new URL(c.url).pathname.startsWith("/messenger")) ?? offen[0];
      if (!da) return ich.clients.openWindow(ziel);
      await da.focus().catch(() => {});
      // Offener Messenger: nur den Chat wechseln, damit ein laufender Anruf nicht abreißt
      if (new URL(da.url).pathname.startsWith("/messenger")) da.postMessage({ gsra: "mitteilung", ziel });
      else await da.navigate(ziel).catch(() => ich.clients.openWindow(ziel));
    })());
  });
}
