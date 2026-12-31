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

// Ohne Internet weiterarbeiten (nur in der GSRA-App, Wunsch 30.12.). Der Browser bleibt wie er war.
//  * Jede gelungene Leseanfrage wird auf diesem PC gemerkt. Fehlt das Netz, kommt die gemerkte Antwort – mit dem Hinweis, von
//    wann sie ist. Geschrieben wird ohne Netz nie: Das sagt der Hinweis auch.
//  * Gemerkt wird je Konto, höchstens 30 Tage; beim Abmelden ist alles weg.
//  * Die Seiten selbst legt der Service Worker ab (src/sw.ts). Test: tests/web/offline-pruefung.js
const gsraOffline = (() => {
    const ANMELDUNG = `sb-${new URL(SUPABASE_URL).hostname.split(".")[0]}-auth-token`;
    const an = Array.isArray(/** @type {any} */ (window).gsraAppKann) && typeof indexedDB !== "undefined";
    const GROESSE_MAX = 600_000, EINTRAEGE_MAX = 800, ALTER_MAX = 30 * 86_400_000;
    // Datenbank-Funktionen, die nur lesen. Alles andere wird ohne Netz nie „beantwortet“
    const LESEN = /^(app_zugang|my_membership|my_support|plan_of|supporter_badges|supporter_wall|visibility_names|career_milestones|chat_uebersicht|messenger_start|gemerkte_liste|chat_datei_regeln|group_state|poll_state|message_pins_list|user_public_forums|shared_chats_with|sticker_liste|stint_plan_list|stint_plan_team|lack_liste|lack_eine|painter_status|is_pro_creator|is_site_admin|search_marketplace|search_public_groups|profile_reputation|coach_away_info|coach_license_status|coach_payment_ready|coaching_calendar_coaches|coaching_away_coaches|coaching_free_slots(_dauer)?|coaching_fee_percent|coaching_vergleiche_meine|vergleich_meine)$/;
    let ohneNetz = an && navigator.onLine === false, aeltester = 0, rohAlt = "", sitzungAlt = null;
    /** @type {HTMLElement | null} */ let box = null;
    /** @type {Promise<IDBDatabase> | null} */ let offen = null;

    /** Die auf diesem PC gespeicherte Anmeldung, auch wenn sie ohne Netz gerade nicht aufgefrischt werden kann */
    const sitzung = () => {
        try {
            const roh = localStorage.getItem(ANMELDUNG) || "";
            if (roh !== rohAlt) { rohAlt = roh; const s = JSON.parse(roh || "null"); sitzungAlt = s?.user?.id && s.access_token ? s : null; }
            return sitzungAlt;
        } catch (e) { return null; }
    };
    const oeffnen = () => (offen ??= new Promise((ok, nein) => {
        const r = indexedDB.open("gsra-offline", 1);
        r.onupgradeneeded = () => { const s = r.result.createObjectStore("stand", { keyPath: "k" }); s.createIndex("n", "n"); s.createIndex("am", "am"); };
        r.onsuccess = () => ok(r.result);
        r.onerror = () => nein(r.error);
    }));
    /** @param {IDBTransactionMode} art @param {(s: IDBObjectStore) => IDBRequest | void} tun @returns {Promise<any>} */
    const lager = async (art, tun) => {
        const d = await oeffnen();
        return new Promise((ok, nein) => { const t = d.transaction("stand", art), r = tun(t.objectStore("stand")); t.oncomplete = () => ok(r ? r.result : undefined); t.onerror = t.onabort = () => nein(t.error); });
    };
    /** Ein und dieselbe Frage; „n“ lässt den Zeitpunkt weg („alles ab jetzt“ fragt jedes Mal mit einer anderen Uhrzeit)
     * @param {string} url @param {string} art @param {unknown} inhalt */
    const schluessel = (url, art, inhalt) => {
        const u = new URL(url), k = `${sitzung()?.user.id || "gast"}|${art} ${u.pathname}${u.search}|${typeof inhalt === "string" ? inhalt : ""}`;
        return { k, n: k.replace(/(=gte?\.)[^&|]*\d{2}(:|%3A)\d{2}[^&|]*/gi, "$1jetzt") };
    };
    /** @param {string} url @param {string} art */
    const lesend = (url, art) => an && url.startsWith(`${SUPABASE_URL}/rest/v1/`) && (url.includes("/rest/v1/rpc/") ? art === "POST" && LESEN.test(new URL(url).pathname.split("/").pop() || "") : art === "GET");

    /** @param {string} url @param {string} art @param {unknown} inhalt @param {Response} antwort */
    const merken = async (url, art, inhalt, antwort) => {
        try {
            const text = await antwort.clone().text();
            if (text.length > GROESSE_MAX) return;
            const s = schluessel(url, art, inhalt);
            await lager("readwrite", (l) => l.put({ ...s, am: Date.now(), text, status: antwort.status, art: antwort.headers.get("content-type"), bereich: antwort.headers.get("content-range") }));
        } catch (e) { /* Speicher voll oder gesperrt: dann eben ohne */ }
    };
    /** @param {string} url @param {string} art @param {unknown} inhalt @returns {Promise<Response | null>} */
    const holen = async (url, art, inhalt) => {
        try {
            const s = schluessel(url, art, inhalt);
            const e = (await lager("readonly", (l) => l.get(s.k))) || (await lager("readonly", (l) => l.index("n").getAll(s.n))).sort((a, b) => b.am - a.am)[0];
            if (!e || Date.now() - e.am > ALTER_MAX) return null;
            aeltester = aeltester ? Math.min(aeltester, e.am) : e.am;
            hinweis("lesen");
            const kopf = new Headers({ "x-gsra-stand": String(e.am) });
            if (e.art) kopf.set("content-type", e.art);
            if (e.bereich) kopf.set("content-range", e.bereich);
            return new Response(e.status === 204 ? null : e.text, { status: e.status, headers: kopf });
        } catch (e) { return null; }
    };
    const leeren = async () => { if (an) await lager("readwrite", (l) => l.clear()).catch(() => {}); };
    /** Altes und Überzähliges weg, eine halbe Minute nach dem Start */
    const aufraeumen = () => void lager("readwrite", (l) => {
        l.index("am").openKeyCursor(IDBKeyRange.upperBound(Date.now() - ALTER_MAX)).onsuccess = (e) => { const c = /** @type {any} */ (e.target).result; if (c) { l.delete(c.primaryKey); c.continue(); } };
        l.count().onsuccess = (e) => {
            let zuViel = /** @type {any} */ (e.target).result - EINTRAEGE_MAX;
            if (zuViel > 0) l.index("am").openKeyCursor().onsuccess = (f) => { const c = /** @type {any} */ (f.target).result; if (c && zuViel-- > 0) { l.delete(c.primaryKey); c.continue(); } };
        };
    }).catch(() => {});

    const wann = (/** @type {number} */ ms) => {
        const d = new Date(ms), zeit = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
        return d.toDateString() === new Date().toDateString() ? `heute, ${zeit} Uhr` : `${d.toLocaleDateString("de-DE", { day: "numeric", month: "long" })}, ${zeit} Uhr`;
    };
    /** Kleiner Hinweis unten: offline, und von wann der gezeigte Stand ist @param {"lesen" | "leer" | "schreiben" | "da"} was */
    function hinweis(was) {
        if (!document.body) { document.addEventListener("DOMContentLoaded", () => hinweis(was), { once: true }); return; }
        if (!box) {
            if (was === "da") return;
            box = document.createElement("div");
            box.className = "lade-hinweis offline";
            box.setAttribute("role", "status");
            const zu = document.createElement("button");
            zu.type = "button";
            zu.className = "lade-hinweis-zu";
            zu.setAttribute("aria-label", "Hinweis schließen");
            zu.textContent = "×";
            zu.addEventListener("click", () => { if (box) box.hidden = true; });
            box.append(document.createElement("p"), zu);
            document.body.append(box);
        }
        const text = box.firstElementChild;
        if (!text) return;
        if (was === "da") {
            text.textContent = "Du bist wieder online.";
            if (!box.querySelector(".lade-hinweis-neu")) {
                const neu = document.createElement("button");
                neu.type = "button";
                neu.className = "lade-hinweis-neu";
                neu.textContent = "Neu laden";
                neu.addEventListener("click", () => location.reload());
                text.after(neu);
            }
        } else text.textContent = was === "schreiben" ? "Du bist offline. Senden und Speichern geht wieder, sobald du Internet hast."
            : aeltester ? `Du bist offline. Du siehst den Stand von ${wann(aeltester)}.` : "Du bist offline. Dieser Teil war auf diesem PC noch nicht geladen.";
        if (was !== "lesen" || !box.dataset.war) box.hidden = false;
        box.dataset.war = "1";
    }
    /** Schreibt die Person gerade etwas, ist ein Fenster offen oder läuft ein Anruf? Dann nicht von selbst neu laden */
    const beschaeftigt = () => Boolean(document.querySelector(".gsra-dialog, dialog[open]") || /** @type {any} */ (window).gsraAnruf?.laeuft?.()
        || [...document.querySelectorAll("textarea, input:not([type]), input[type=text]")].some((f) => /** @type {HTMLInputElement} */ (f).value !== /** @type {HTMLInputElement} */ (f).defaultValue));
    /** Kommt wirklich niemand durch? (Der Browser meldet „online“ auch, wenn nur der Router antwortet) */
    const pruefen = async () => {
        try { await fetch(`${SUPABASE_URL}/auth/v1/health`, { headers: { apikey: SUPABASE_ANON_KEY }, signal: AbortSignal.timeout(4000) }); ohneNetz = false; } catch (e) { ohneNetz = true; }
        return ohneNetz;
    };

    if (an) {
        window.addEventListener("offline", () => { ohneNetz = true; });
        window.addEventListener("online", () => {
            ohneNetz = false;
            if (!box) return;
            hinweis("da");
            window.setTimeout(() => { if (!ohneNetz && !beschaeftigt()) location.reload(); }, 1500);
        });
        window.setTimeout(aufraeumen, 30_000);
        // Seiten auf dem PC ablegen: erst, wenn die Seite fertig ist
        if (navigator.serviceWorker && window.isSecureContext) window.addEventListener("load", () => {
            navigator.serviceWorker.register("/sw.js?offline", { type: "module" }).then(() => navigator.serviceWorker.ready).then((r) => { window.setTimeout(() => r.active?.postMessage("bereithalten"), 6000); }).catch(() => {});
        });
    }

    /** Anmeldung ohne Netz: Der Client würde bis zu 30 Sekunden versuchen, sie aufzufrischen, und dann „nicht angemeldet“ sagen
     * @param {any} client */
    const anmeldungBehalten = (client) => {
        if (!an) return;
        const { auth } = client, sitzungHolen = auth.getSession.bind(auth), nutzerHolen = auth.getUser.bind(auth), stufeHolen = auth.mfa?.getAuthenticatorAssuranceLevel?.bind(auth.mfa);
        const netzfehler = (/** @type {any} */ f) => f?.name === "AuthRetryableFetchError";
        auth.getSession = async () => {
            const da = sitzung();
            if (!da) return sitzungHolen();
            if (ohneNetz) return { data: { session: da }, error: null };
            const lauf = sitzungHolen(), r = await Promise.race([lauf, new Promise((ok) => setTimeout(() => ok(null), 5000))]);
            if (r && !netzfehler(r.error)) return r;
            return (await pruefen()) ? { data: { session: da }, error: null } : lauf;
        };
        auth.getUser = async (/** @type {string | undefined} */ jwt) => {
            const da = sitzung();
            if (!jwt && da && ohneNetz) return { data: { user: da.user }, error: null };
            const r = await nutzerHolen(jwt);
            return !jwt && da && netzfehler(r.error) && (await pruefen()) ? { data: { user: da.user }, error: null } : r;
        };
        if (stufeHolen) auth.mfa.getAuthenticatorAssuranceLevel = async (/** @type {string | undefined} */ jwt) => {
            const da = sitzung();
            if (jwt || !da || !ohneNetz) return stufeHolen(jwt);
            let stufe = "aal1";
            try { stufe = JSON.parse(atob(da.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).aal || "aal1"; } catch (e) { /* unlesbar: niedrigste Stufe */ }
            const zweiter = (da.user.factors || []).some((/** @type {any} */ f) => f.status === "verified");
            return { data: { currentLevel: stufe, nextLevel: zweiter ? "aal2" : stufe, currentAuthenticationMethods: [] }, error: null };
        };
        auth.onAuthStateChange((/** @type {string} */ was) => { if (was === "SIGNED_OUT") void leeren(); });
    };
    return { an, lesend, merken, holen, hinweis, leeren, anmeldungBehalten, ohneNetz: () => ohneNetz, netzWeg: () => { ohneNetz = an; }, netzDa: () => { ohneNetz = false; } };
})();
window.gsraOfflineLeeren = gsraOffline.leeren;

// Ladefehler sichtbar machen (Fund 22.12.: an rund 55 Stellen sah ein Ladefehler aus wie „nichts vorhanden“).
// Alle Seiten laden über diesen einen Client. Schlägt eine Leseanfrage fehl, versucht er es einmal erneut (Lesen ändert
// nichts, das ist gefahrlos). Klappt es wieder nicht, steht unten auf der Seite ein Hinweis mit „Neu laden“.
// Schreiben wird nie wiederholt – das meldet jede Seite wie bisher selbst. Test: tests/ui/ladefehler.test.mjs
const gsraLadeWacht = (() => {
    const START_MS = 20_000, PAUSE_MS = 700, seit = Date.now();
    // Meldet die Seite nur von selbst (online, gelesen, Anruf-Takt): Dafür braucht es ohne Netz keinen Hinweis zum Speichern
    const STILL = /\/rpc\/(gsra_puls|presence_ping|touch_presence|messenger_hinweis|messenger_ablegen|mark_\w+|freunde_online|last_seen_of|anruf_(puls|signal|raeume|vermittelt|verlassen|holen)|ensure_official_forum|coaching_(review_prompts|expire_stale)|log_client_error|lack_benutzt)$/;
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
        const merkbar = gsraOffline.lesend(url, art), inhalt = o?.body;
        // Ohne Netz gar nicht erst warten: die gemerkte Antwort nehmen
        if (merkbar && gsraOffline.ohneNetz()) { const da = await gsraOffline.holen(url, art, inhalt); if (da) return da; }
        const voruebergehend = (/** @type {number} */ s) => s === 502 || s === 503 || s === 504 || s === 520 || s === 522 || s === 524;
        for (let versuch = 1; ; versuch++) {
            try {
                const r = await fetch(ziel, o);
                if (lesen && versuch === 1 && voruebergehend(r.status)) { await new Promise((ok) => setTimeout(ok, PAUSE_MS)); continue; }
                if ((lesen || aufbau) && (r.status >= 500 || r.status === 429)) hinweisZeigen();
                if (gsraOffline.an) { gsraOffline.netzDa(); if (merkbar && r.ok) void gsraOffline.merken(url, art, inhalt, r); }
                return r;
            } catch (e) {
                const abgebrochen = o?.signal?.aborted || (e instanceof Error && e.name === "AbortError") || verlassen;
                if (lesen && versuch === 1 && !abgebrochen && !gsraOffline.ohneNetz()) { await new Promise((ok) => setTimeout(ok, PAUSE_MS)); continue; }
                if (gsraOffline.an && !abgebrochen) {
                    gsraOffline.netzWeg();
                    const da = merkbar ? await gsraOffline.holen(url, art, inhalt) : null;
                    if (da) return da;
                    if (url.includes("/rest/v1/")) gsraOffline.hinweis(merkbar || lesen ? "leer" : STILL.test(url) ? "lesen" : "schreiben");
                } else if ((lesen || aufbau) && !abgebrochen) hinweisZeigen();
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
    gsraOffline.anmeldungBehalten(client);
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
