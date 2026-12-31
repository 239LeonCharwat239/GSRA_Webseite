/* =========================================
   GSRA – Chat-Anhänge aus dem privaten Speicher (SQL 032, Sicherheitsbericht Nr. 9)
   In der Nachricht steht weiterhin die Adresse der Datei (…/object/public/chat_attachments/<Pfad>).
   Seit 032 ist der Speicher privat: Zum Anzeigen holt die Seite kurzlebige Links (2 Stunden). Sie gibt es nur, wenn die
   Datenbank es erlaubt – also für Mitglieder des Chats und die Moderation.

   Wie bei großen Messengern (24.12., SQL 076): Der Verlauf zeigt nur kleine Vorschaubilder. Das Original lädt erst beim
   Öffnen, bleibt dann auf dem Gerät und wird nie ein zweites Mal übertragen. Auf dem Server liegen große Dateien nur
   begrenzte Zeit. Das hält die Kosten klein – der Abruf großer Dateien war der größte Posten je Mitglied.
========================================= */
(() => {
    const BUCKET = "chat_attachments";
    const MARK = `/storage/v1/object/public/${BUCKET}/`;
    const LIFETIME = 2 * 3600;             // Sekunden
    const RENEW_BEFORE = 15 * 60 * 1000;   // 15 Minuten vor Ablauf neu holen
    const cache = new Map();               // Pfad → { url, expires }
    const client = () => window.supabaseClient || window.supabase;

    // Pfad im Speicher aus der gespeicherten Adresse (andere Adressen: null)
    function pathOf(address) {
        const text = String(address || "");
        const at = text.indexOf(MARK);
        if (at < 0) return null;
        try { return decodeURIComponent(text.slice(at + MARK.length).split(/[?#]/)[0]) || null; } catch (e) { return null; }
    }
    const fresh = (entry) => Boolean(entry) && entry.expires - Date.now() > RENEW_BEFORE;

    // ---------- Vorschaubilder (src/medien-vorbereiten.ts) ----------
    // Neue Fotos und Videos heißen „chatv_<Zeit>_<Zufall>[_<Sekunden>s].<Endung>“; daneben liegt ein kleines
    // „chatv_<Zeit>_<Zufall>.vorschau.jpg“. Der Chat zeigt nur die Vorschau, das Original lädt erst beim Öffnen.
    // Ältere Anhänge („chat_…“) haben keine Vorschau und erscheinen wie bisher.
    // In Kanälen (SQL 079) steht „k_<Kanal>_“ davor: Daran erkennt der Speicher, wer die Datei öffnen darf.
    const WITH_THUMB = /^((?:k_[0-9a-f-]{36}_)?chatv_\d+_[a-z0-9]+)(?:_(\d{1,5})s)?\.[A-Za-z0-9]{1,5}$/;
    function thumbPathOf(path) {
        if (!path) return null;
        const slash = path.lastIndexOf("/");
        const match = WITH_THUMB.exec(path.slice(slash + 1));
        return match ? `${path.slice(0, slash + 1)}${match[1]}.vorschau.jpg` : null;
    }
    // Adresse des Vorschaubilds (gleiche Form wie die gespeicherte Adresse) – oder null, wenn es keins gibt
    function thumbOf(address) {
        const thumb = thumbPathOf(pathOf(address));
        if (!thumb) return null;
        const text = String(address);
        return `${text.slice(0, text.indexOf(MARK) + MARK.length)}${thumb}`;
    }
    // Videolänge in Sekunden aus dem Dateinamen (spart das Vorladen des Videos nur für die Längenangabe)
    function durationOf(address) {
        const path = pathOf(address);
        const match = path && WITH_THUMB.exec(path.slice(path.lastIndexOf("/") + 1));
        return match && match[2] ? Number(match[2]) : null;
    }

    // ---------- Gerätespeicher: jede Datei höchstens einmal pro Gerät laden ----------
    // Anhänge ändern sich nie (jeder hat einen eigenen Namen). Wird es eng, geht zuerst, was am längsten nicht angesehen wurde.
    // Beim Abmelden wird der Speicher geleert (auth-nav.js → window.gsraChatMediaClear).
    const DEVICE_CACHE = "gsra-chat-medien-v1";
    const INDEX_KEY = "gsra_chat_medien_index"; // [{ p: Pfad, g: Größe, t: zuletzt angesehen }]
    const MAX_ENTRIES = 3000;
    const GESAMT = 600 * 1024 * 1024;           // höchstens – und nie mehr als ein Zehntel dessen, was der Browser erlaubt
    const MAX_DATEI = 50 * 1024 * 1024;
    const KLEIN = 8 * 1024 * 1024;              // bis hierher lädt ein Anhang ohne Vorschaubild im Hintergrund
    const GANZ_LADEN = 16 * 1024 * 1024;        // größere Videos laufen als Stream, damit man nicht warten muss
    const hasDeviceCache = () => typeof caches !== "undefined" && window.isSecureContext;
    const cacheKey = (path) => `/__gsra_medien__/${encodeURIComponent(path)}`;
    const istSprache = (path) => /(^|\/)(k_[0-9a-f-]{36}_)?voice_[^/]*$/.test(path);
    const istVideo = (path) => /\.(mp4|webm|mov|3gp|mkv|ogg)$/i.test(path) && !istSprache(path);
    // Nur echte Bild-, Video- und Tontypen: Eine als Foto getarnte Webseite darf nie unter der GSRA-Adresse laufen
    const TYPEN = /^(image\/(jpeg|png|webp|gif|avif|heic|heif)|video\/(mp4|webm|quicktime|ogg|3gpp|x-matroska)|audio\/[a-z0-9.+-]+)$/;
    const sichererTyp = (typ) => { const t = String(typ || "").split(";")[0].trim().toLowerCase(); return TYPEN.test(t) ? t : "application/octet-stream"; };

    /** @returns {{ p: string, g: number, t: number }[] | null} */
    function readIndex() {
        try {
            const liste = JSON.parse(localStorage.getItem(INDEX_KEY) || "null");
            return Array.isArray(liste) ? liste.map(e => (typeof e === "string" ? { p: e, g: 300000, t: 0 } : e)).filter(e => e && typeof e.p === "string") : null;
        } catch (e) { return null; }
    }
    const writeIndex = (liste) => { try { localStorage.setItem(INDEX_KEY, JSON.stringify(liste)); } catch (e) { /* egal */ } };
    let ablage = Promise.resolve(); // eins nach dem anderen, damit sich die Liste nicht selbst überschreibt
    const nacheinander = (f) => (ablage = ablage.then(f).catch(() => {}));
    let platz = null;
    const platzGrenze = () => (platz ??= (async () => {
        try { return Math.min(GESAMT, ((await navigator.storage.estimate()).quota || GESAMT) / 10); } catch (e) { return GESAMT / 10; }
    })());

    let benutzt = new Set(), benutztUhr = null;
    function alsBenutztMerken(path) {
        benutzt.add(path);
        benutztUhr ??= setTimeout(() => {
            const jetzt = benutzt, t = Date.now();
            benutzt = new Set();
            benutztUhr = null;
            nacheinander(async () => {
                const liste = readIndex();
                if (!liste) return;
                liste.forEach(e => { if (jetzt.has(e.p)) e.t = t; });
                writeIndex(liste);
            });
        }, 5000);
    }

    const grosse = []; // große Dateien: nur die letzten vier im Arbeitsspeicher halten
    function lokalMerken(path, blob) {
        const url = URL.createObjectURL(blob);
        cache.set(path, { url, expires: Infinity, local: true });
        alsBenutztMerken(path);
        if (blob.size > KLEIN && grosse.push(path) > 4) {
            const alt = grosse.shift(), eintrag = cache.get(alt);
            if (alt !== path && eintrag?.local) { URL.revokeObjectURL(eintrag.url); cache.delete(alt); }
        }
        return url;
    }

    async function fromDevice(paths) {
        if (!hasDeviceCache() || !paths.length) return;
        try {
            const store = await caches.open(DEVICE_CACHE);
            await Promise.all(paths.map(async (path) => {
                const hit = await store.match(cacheKey(path));
                if (hit) lokalMerken(path, await hit.blob());
            }));
        } catch (e) { /* ohne Gerätespeicher wie bisher */ }
    }

    /** Datei auf dem Gerät behalten – auch selbst Gesendetes, das wird so nie wieder heruntergeladen */
    function behalten(path, daten) {
        if (!path || !daten?.size) return ablage;
        const blob = new Blob([daten], { type: sichererTyp(daten.type) });
        if (!cache.get(path)?.local) lokalMerken(path, blob);
        if (!hasDeviceCache() || blob.size > MAX_DATEI) return ablage;
        return nacheinander(async () => {
            let liste = readIndex();
            if (!liste) { await caches.delete(DEVICE_CACHE); liste = []; } // Verzeichnis weg: Der Rest wäre nicht mehr zuzuordnen
            const store = await caches.open(DEVICE_CACHE), grenze = await platzGrenze();
            await store.put(cacheKey(path), new Response(blob, { headers: { "Content-Type": blob.type } }));
            liste = liste.filter(e => e.p !== path).concat({ p: path, g: blob.size, t: Date.now() }).sort((a, b) => a.t - b.t);
            let summe = liste.reduce((s, e) => s + (e.g || 0), 0);
            while (liste.length > 1 && (summe > grenze || liste.length > MAX_ENTRIES)) {
                const weg = liste.shift();
                summe -= weg.g || 0;
                await store.delete(cacheKey(weg.p));
            }
            writeIndex(liste);
        });
    }

    // Kleines nach dem Anzeigen im Hintergrund ablegen (der Browser hat die Datei dann meist schon – kein zweiter Download)
    async function keepOnDevice(path, signedUrl) {
        if (!hasDeviceCache() || istVideo(path)) return;
        try {
            const response = await fetch(signedUrl, { cache: "force-cache" });
            if (!response.ok) return;
            const blob = await response.blob();
            if (blob.size <= KLEIN) await behalten(path, blob);
        } catch (e) { /* nicht wichtig genug für eine Meldung */ }
    }

    // Ausgewählte, noch nicht gesendete Dateien eines Entwurfs (src/chat-ablage.ts): überstehen so auch ein Neuladen.
    // Höchstens 10 Dateien und zusammen 60 MB je Chat; beim Abmelden verschwindet alles mit dem Speicher.
    const ENTWURF = "/__gsra_entwurf__/", ENTWURF_ZAHL = 10, ENTWURF_GROESSE = 60 * 1024 * 1024;
    const entwurfKey = (ort, nr) => `${ENTWURF}${encodeURIComponent(ort)}/${nr}`;
    function entwurfAblegen(ort, dateien) {
        if (!hasDeviceCache()) return Promise.resolve();
        return nacheinander(async () => {
            if (!readIndex()) { await caches.delete(DEVICE_CACHE); writeIndex([]); } // sonst räumt „behalten“ die Dateien gleich wieder weg
            const store = await caches.open(DEVICE_CACHE);
            for (let nr = 0; nr < ENTWURF_ZAHL; nr++) await store.delete(entwurfKey(ort, nr));
            if (dateien.length > ENTWURF_ZAHL || dateien.reduce((s, f) => s + f.size, 0) > ENTWURF_GROESSE) return; // bleibt bis zum Neuladen im Speicher
            for (const [nr, f] of dateien.entries()) await store.put(entwurfKey(ort, nr), new Response(f, { headers: { "Content-Type": sichererTyp(f.type), "X-Name": encodeURIComponent(f.name).slice(0, 300) } }));
        });
    }
    async function entwurfHolen(ort) {
        const liste = [];
        if (!hasDeviceCache()) return liste;
        try {
            const store = await caches.open(DEVICE_CACHE);
            for (let nr = 0; nr < ENTWURF_ZAHL; nr++) {
                const hit = await store.match(entwurfKey(ort, nr));
                if (!hit) break;
                const blob = await hit.blob();
                liste.push(new File([blob], decodeURIComponent(hit.headers.get("X-Name") || "datei"), { type: hit.headers.get("Content-Type") || blob.type }));
            }
        } catch (e) { /* dann eben ohne */ }
        return liste;
    }

    async function clearDevice() {
        try { if (typeof caches !== "undefined") await caches.delete(DEVICE_CACHE); } catch (e) { /* egal */ }
        try { localStorage.removeItem(INDEX_KEY); } catch (e) { /* egal */ }
        cache.clear();
    }

    // Links für mehrere Anhänge auf einmal holen (nur fehlende oder bald ablaufende); zuerst im Gerätespeicher nachsehen.
    // Hat ein Anhang ein Vorschaubild, genügt dessen Link – das Original holt oeffnen(). Mit originale = true (Moderation) beide.
    async function sign(addresses, { originale = false } = {}) {
        const all = (addresses || []).map(pathOf).filter(Boolean).flatMap(p => { const t = thumbPathOf(p); return t ? (originale ? [p, t] : [t]) : [p]; });
        let paths = [...new Set(all)].filter(p => !fresh(cache.get(p)));
        if (!paths.length) return;
        await fromDevice(paths);
        paths = paths.filter(p => !fresh(cache.get(p)));
        if (!paths.length) return;
        for (let i = 0; i < paths.length; i += 100) {
            const links = await linksHolen(paths.slice(i, i + 100));
            // Originale mit Vorschaubild nicht im Hintergrund laden – genau diesen Download spart die Vorschau
            links?.forEach((link, path) => { if (link && !thumbPathOf(path)) setTimeout(() => keepOnDevice(path, link), 1500); });
        }
    }

    /** Kurzlebige Links: Pfad → Link, null = gibt es nicht (mehr). Ergebnis null = gerade nicht erreichbar */
    async function linksHolen(paths) {
        try {
            const { data, error } = await client().storage.from(BUCKET).createSignedUrls(paths, LIFETIME);
            if (error || !data?.length) return null;
            const links = new Map();
            data.forEach((item, i) => {
                const path = item.path || paths[i], url = item.error ? null : item.signedUrl || item.signedURL || null;
                links.set(path, url);
                if (url) cache.set(path, { url, expires: Date.now() + LIFETIME * 1000 });
            });
            return links;
        } catch (e) { return null; }
    }

    /**
     * Original ansehen oder abspielen: vom eigenen Gerät, sonst einmal laden und behalten.
     * quelle: "geraet", "netz", "stream" (große Videos), "weg" (nicht mehr auf dem Server), "fehler" (z. B. kein Netz)
     * @param {string} address @param {(anteil: number) => void} [fortschritt] @param {AbortSignal} [signal]
     * @returns {Promise<{ url: string | null, quelle: string }>}
     */
    async function oeffnen(address, fortschritt, signal) {
        const path = pathOf(address);
        if (!path) return { url: String(address || ""), quelle: "netz" };
        if (!cache.get(path)?.local) await fromDevice([path]);
        const da = cache.get(path);
        if (da?.local) { alsBenutztMerken(path); return { url: da.url, quelle: "geraet" }; }
        let link = fresh(da) ? da.url : null;
        if (!link) {
            const links = await linksHolen([path]);
            if (!links) return { url: null, quelle: "fehler" };
            link = links.get(path);
            if (!link) return { url: null, quelle: "weg" };
        }
        try {
            const antwort = await fetch(link, { signal });
            if (!antwort.ok) {
                cache.delete(path);
                return { url: null, quelle: [400, 404].includes(antwort.status) ? "weg" : "fehler" };
            }
            const groesse = Number(antwort.headers.get("content-length")) || 0;
            if (istVideo(path) && (!groesse || groesse > GANZ_LADEN)) {
                antwort.body?.cancel().catch(() => {});
                return { url: link, quelle: "stream" };
            }
            const teile = [], leser = antwort.body.getReader();
            for (let geladen = 0; ;) {
                const { done, value } = await leser.read();
                if (done) break;
                teile.push(value);
                geladen += value.length;
                if (groesse) fortschritt?.(Math.min(1, geladen / groesse));
            }
            behalten(path, new Blob(teile, { type: antwort.headers.get("content-type") || "" }));
            return { url: cache.get(path).url, quelle: "netz" };
        } catch (e) { return { url: null, quelle: "fehler" }; }
    }

    // Größte Datei und Aufbewahrung für mein Konto (SQL 076), einmal je Seite gefragt
    let regelnFrage = null;
    const regeln = () => (regelnFrage ??= (async () => {
        const { data, error } = await client().rpc("chat_datei_regeln");
        if (error || !data?.mb) { regelnFrage = null; return { mb: 50, tage: null, tage_abo: null }; }
        return data;
    })());

    // Anzuzeigende Adresse: kurzlebiger Link, falls vorhanden – sonst die gespeicherte Adresse
    function url(address) {
        const path = pathOf(address);
        const entry = path && cache.get(path);
        return entry ? entry.url : address;
    }
    async function signOne(address) {
        const path = pathOf(address);
        if (path) cache.delete(path); // z. B. abgelaufen: sicher neu holen
        await sign([address], { originale: true });
        return url(address);
    }
    // Speicherort neuer Anhänge: <Chat-ID>/<eigene Nutzer-ID>/[k_<Kanal-ID>_]<Datei>
    const uploadPath = (chatId, userId, fileName, kanal = null) => `${chatId}/${userId}/${kanal ? `k_${kanal}_` : ""}${fileName}`;

    window.gsraChatMedia = { sign, url, signOne, oeffnen, behalten, regeln, uploadPath, pathOf, thumbOf, vorschauPfad: thumbPathOf, durationOf, entwurfAblegen, entwurfHolen };
    window.gsraChatMediaClear = clearDevice;
})();
