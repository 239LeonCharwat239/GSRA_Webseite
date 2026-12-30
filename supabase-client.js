/* =========================================
   GSRA - Supabase Client Initialisierung
========================================= */

const SUPABASE_URL = 'https://mqqyvpmddaastacldbyy.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1xcXl2cG1kZGFhc3RhY2xkYnl5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc0MzAzNzUsImV4cCI6MjEwMzAwNjM3NX0.OWY2FUS7n9Jw-6FP0Hp1B9aY6AUAkEpZ6Xd7MpS0GLI';

// Bezahlseite öffnen (Abo, Marktplatz, Coaching, Unterstützung). App-Fassungen bis 30.12. können sie nicht anzeigen (Fund:
// „Something went wrong“, main.rs): Dort geht sie im normalen Browser auf – http-Adressen gibt die App immer dorthin, der
// Browser macht daraus sofort wieder https. Antwort: true = im Browser geöffnet, die Seite hier bleibt stehen
window.gsraBezahlseite = (/** @type {string} */ url) => {
    const w = /** @type {any} */ (window), alteApp = Boolean(w.chrome?.webview) && window.top === window.self && !(Array.isArray(w.gsraAppKann) && w.gsraAppKann.includes("zahlung"));
    if (!/^https:\/\//.test(url)) throw new Error("Die Bezahlseite konnte nicht geöffnet werden.");
    if (!alteApp) { window.location.href = url; return false; }
    window.location.href = url.replace(/^https:/, "http:");
    w.showToast?.("Die Bezahlseite öffnet sich in deinem Browser. Komm danach einfach hierher zurück.", "info", 10000);
    window.setTimeout(() => window.addEventListener("focus", () => window.location.reload(), { once: true }), 3000);
    return true;
};

// Ladefehler sichtbar machen (Fund 22.12.: an rund 55 Stellen sah ein Ladefehler aus wie „nichts vorhanden“).
// Alle Seiten laden über diesen einen Client. Schlägt eine Leseanfrage fehl, versucht er es einmal erneut (Lesen ändert
// nichts, das ist gefahrlos). Klappt es wieder nicht, steht unten auf der Seite ein Hinweis mit „Neu laden“.
// Schreiben wird nie wiederholt – das meldet jede Seite wie bisher selbst. Test: tests/ui/ladefehler.test.mjs
const gsraLadeWacht = (() => {
    const START_MS = 20_000, PAUSE_MS = 700, seit = Date.now();
    let verlassen = false, gezeigt = false;
    window.addEventListener("pagehide", () => { verlassen = true; }); // beim Verlassen bricht der Browser Anfragen ab
    window.addEventListener("pageshow", () => { verlassen = false; });

    function hinweisZeigen() {
        if (gezeigt || verlassen || !document.body) return;
        gezeigt = true;
        const box = document.createElement("div");
        box.className = "lade-hinweis";
        box.setAttribute("role", "status");
        const text = document.createElement("p");
        text.textContent = "Ein Teil dieser Seite konnte gerade nicht geladen werden. Was hier leer aussieht, ist vielleicht gar nicht leer.";
        const neu = document.createElement("button");
        neu.type = "button";
        neu.className = "lade-hinweis-neu";
        neu.textContent = "Neu laden";
        neu.addEventListener("click", () => location.reload());
        const zu = document.createElement("button");
        zu.type = "button";
        zu.className = "lade-hinweis-zu";
        zu.setAttribute("aria-label", "Hinweis schließen");
        zu.textContent = "×";
        zu.addEventListener("click", () => box.remove());
        box.append(text, neu, zu);
        document.body.append(box);
    }

    /** @param {RequestInfo | URL} ziel @param {RequestInit} [o] */
    return async function ladeWacht(ziel, o) {
        const url = String(ziel instanceof Request ? ziel.url : ziel), art = String(o?.method || (ziel instanceof Request ? ziel.method : "GET")).toUpperCase();
        const lesen = (art === "GET" || art === "HEAD") && url.includes("/rest/v1/");
        // Datenbank-Funktionen lesen und schreiben gleichermaßen per POST: nie wiederholen; ein Fehler beim Aufbau der Seite zählt als Ladefehler
        const aufbau = art === "POST" && url.includes("/rest/v1/rpc/") && !url.includes("/log_client_error") && Date.now() - seit < START_MS;
        // „Gelesen“ kommt auch noch an, wenn man direkt danach die Seite wechselt – sonst leuchtet der Punkt dort weiter
        if (url.includes("/rest/v1/rpc/mark_chat") || url.includes("/rest/v1/rpc/anruf_verlassen")) o = { ...o, keepalive: true };
        const voruebergehend = (/** @type {number} */ s) => s === 502 || s === 503 || s === 504 || s === 520 || s === 522 || s === 524;
        for (let versuch = 1; ; versuch++) {
            try {
                const r = await fetch(ziel, o);
                if (lesen && versuch === 1 && voruebergehend(r.status)) { await new Promise((ok) => setTimeout(ok, PAUSE_MS)); continue; }
                if ((lesen || aufbau) && (r.status >= 500 || r.status === 429)) hinweisZeigen();
                return r;
            } catch (e) {
                const abgebrochen = o?.signal?.aborted || (e instanceof Error && e.name === "AbortError") || verlassen;
                if (lesen && versuch === 1 && !abgebrochen) { await new Promise((ok) => setTimeout(ok, PAUSE_MS)); continue; }
                if ((lesen || aufbau) && !abgebrochen) hinweisZeigen();
                throw e;
            }
        }
    };
})();

if (window.supabase && typeof window.supabase.createClient === 'function') {
    // In der App bleibt der Messenger im Hintergrund erreichbar (Anrufe). Der Browser bremst versteckte Seiten aus – darum
    // gibt dort ein eigener Worker den Takt der Live-Verbindung vor.
    const inApp = Array.isArray(/** @type {any} */ (window).gsraAppKann) && /** @type {any} */ (window).gsraAppKann.includes("anruf");
    const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { fetch: gsraLadeWacht }, ...(inApp ? { realtime: { worker: true } } : {}) });
    window.supabaseClient = client;
    window.supabase = client;
} else if (!window.supabaseClient && !window.supabase) {
    console.error("Supabase SDK nicht geladen! Bitte stelle sicher, dass das CDN-Skript eingebunden ist.");
}

// Weniger Datenvolumen (24.11.): kleine Fassungen von Bildern (erzeugt beim Hochladen, src/bilder.ts).
// Nur Dateien mit Kennzeichen haben eine kleine Fassung – alles andere lädt wie bisher das Original.
//  * Profilbild „…/avatars/<id>/<zeit>_k.png“ → „…_k.klein.jpg“ (128 px statt 512 px)
//  * Marktplatz-Bild „…/marketplace/<id>/<name>_v.jpg“ → „…_v.vorschau.jpg“ (640 px)
window.gsraAvatarKlein = (url) => {
    const s = String(url || "");
    return /\/avatars\/[0-9a-f-]{36}\/[\w-]+_k\.(png|jpe?g|webp)$/i.test(s) ? s.replace(/_k\.(png|jpe?g|webp)$/i, "_k.klein.jpg") : s;
};
window.gsraVorschau = (url) => {
    const s = String(url || "");
    return /\/marketplace\/[0-9a-f-]{36}\/[\w-]+_v\.(png|jpe?g|webp)$/i.test(s) ? s.replace(/_v\.(png|jpe?g|webp)$/i, "_v.vorschau.jpg") : s;
};

// Echtzeit im Hintergrund pausieren (24.11.): Ist der Tab länger als 3 Minuten nicht sichtbar, trennen die Seiten
// ihre Live-Verbindungen; beim Zurückkommen verbinden sie sich neu und laden den aktuellen Stand. Spart
// gleichzeitige Verbindungen und Datenvolumen – niemand liest einen Chat in einem versteckten Tab.
(() => {
    const PAUSE_NACH_MS = 3 * 60 * 1000;
    const eintraege = [];
    let timer = null;
    let pausiert = false;
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
            clearTimeout(timer);
            timer = setTimeout(() => {
                if (!document.hidden || pausiert) return;
                pausiert = true;
                eintraege.forEach(e => { try { e.pause(); } catch (err) { console.warn("Echtzeit-Pause:", err); } });
            }, PAUSE_NACH_MS);
        } else {
            clearTimeout(timer);
            if (!pausiert) return;
            pausiert = false;
            eintraege.forEach(e => { try { e.weiter(); } catch (err) { console.warn("Echtzeit fortsetzen:", err); } });
        }
    });
    window.gsraHintergrund = (pause, weiter) => { eintraege.push({ pause, weiter }); };
    window.gsraPausiert = () => pausiert;
})();
