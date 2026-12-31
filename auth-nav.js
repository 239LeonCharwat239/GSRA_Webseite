/* =========================================
   GSRA - Zentrale Auth- & Navigationssteuerung (Präzise Live-Abfrage)
========================================= */

// App-Ansicht (Wunsch 26.11.): In der GSRA-App laufen die Seiten direkt im App-Fenster; die Seitenleiste der App
// ersetzt Logo und Hauptmenü. Erkennung: nur in eingebetteten Windows-Ansichten (WebView2) gibt es window.chrome.webview –
// in normalen Browsern nicht, ein Link kann die App-Ansicht also nicht auslösen. Bleibt: Anmelden/Profil, Suche, Fußzeile
// (Impressum, Datenschutz, „Verträge hier kündigen“).
if (window.chrome && window.chrome.webview && window.top === window.self) {
    document.documentElement.classList.add("gsra-app");
}

// Die App legt Downloads selbst ab (setupablage.rs) und meldet hier, wo die Datei liegt – Setups für iRacing direkt in der Garage
window.gsraAppDownload = (d) => {
    const melden = /** @type {any} */ (window).showToast; // ui-dialogs.js, nicht auf jeder Seite geladen
    if (typeof melden !== "function" || !d || typeof d !== "object") return;
    const datei = String(d.datei || "Datei").slice(0, 120);
    if (d.art === "iracing") return melden(`Fertig! Das Setup liegt in iRacing: Garage, Ordner „GSRA“, „${datei.replace(/\.sto$/i, "")}“.`, "success", 10000);
    if (d.art === "fehler") return melden("Der Download hat nicht geklappt. Bitte versuche es noch einmal.", "error");
    const warum = d.grund === "kein-iracing" ? "Auf diesem PC gibt es keinen iRacing-Ordner. "
        : d.grund === "auto-unbekannt" ? "Für dieses Auto kennt die App den iRacing-Ordner noch nicht. "
        : d.grund ? "Der iRacing-Ordner ließ sich nicht beschreiben. " : "";
    melden(`${warum}Gespeichert unter „Downloads“: ${datei}`, warum ? "info" : "success", 8000);
};

// ---------- Weniger Anfragen (24.12., SQL 076) ----------
// Kleine Antworten kurz merken: Wer durch die Seiten klickt, fragt nicht auf jeder Seite dasselbe noch einmal.
// Je Konto, höchstens für die angegebenen Minuten; „alleTabs“ gilt für alle offenen GSRA-Seiten. Beim Abmelden ist alles weg.
const GSRA_MERKER = "gsra_merker_";
window.gsraMerker = {
    lesen(name, nutzer, minuten, alleTabs = false) {
        try {
            const m = JSON.parse((alleTabs ? localStorage : sessionStorage).getItem(GSRA_MERKER + name) || "null");
            return m && m.u === nutzer && Math.abs(Date.now() - m.t) < minuten * 60000 ? m.w : undefined;
        } catch (e) { return undefined; }
    },
    setzen(name, nutzer, wert, alleTabs = false) {
        try { (alleTabs ? localStorage : sessionStorage).setItem(GSRA_MERKER + name, JSON.stringify({ u: nutzer, t: Date.now(), w: wert })); } catch (e) { /* ohne Speicher: wird eben neu gefragt */ }
    },
    weg(name) {
        try { sessionStorage.removeItem(GSRA_MERKER + name); localStorage.removeItem(GSRA_MERKER + name); } catch (e) { /* egal */ }
    },
    allesWeg() {
        try { [sessionStorage, localStorage].forEach(ort => Object.keys(ort).filter(k => k.startsWith(GSRA_MERKER)).forEach(k => ort.removeItem(k))); } catch (e) { /* egal */ }
    }
};
// Von Hand als ungelesen markierte Chats (Messenger, nur in diesem Browser): Der rote Punkt leuchtet dann auf jeder Seite
window.gsraMarkiert = {
    liste(nutzer) {
        try { const l = JSON.parse(localStorage.getItem(`gsra_ungelesen_${nutzer}`) || "[]"); return Array.isArray(l) ? l.map(String) : []; } catch (e) { return []; }
    },
    setzen(nutzer, chat, an) {
        const vorher = window.gsraMarkiert.liste(nutzer), neu = vorher.filter(c => c !== String(chat)).concat(an ? [String(chat)] : []);
        if (!an && neu.length === vorher.length) return;
        try { localStorage.setItem(`gsra_ungelesen_${nutzer}`, JSON.stringify(neu)); } catch (e) { /* egal */ }
    }
};
// Letztes Lebenszeichen: { am, ungelesen, freunde, chats } – gemeinsam für alle Seiten und Tabs
window.gsraPuls = {
    stand: (nutzer) => window.gsraMerker.lesen("puls", nutzer, 24 * 60, true) || null,
    /** Der Messenger kennt jeden Chat genau und trägt seinen Stand hier ein, damit die nächste Seite ihn gleich zeigt */
    ungelesenSetzen(nutzer, ungelesen) {
        const alt = window.gsraPuls.stand(nutzer);
        if (alt && alt.ungelesen !== ungelesen) window.gsraMerker.setzen("puls", nutzer, { ...alt, ungelesen }, true);
    }
};

const initAuthNav = async () => {
    const client = window.supabaseClient || window.supabase;

    if (!client) {
        console.error("Supabase Client nicht gefunden!");
        return;
    }

    // Navigation aus der zentralen Liste (GSRA_NAV) aufbauen – muss vor allem anderen passieren,
    // weil die Knöpfe für Login und Abmelden dabei neu entstehen
    buildMainNav();

    const loginNavBtn = document.getElementById("loginNavBtn");
    const logoutBtn = document.getElementById("logoutBtn");
    const guestNotice = document.getElementById("guestNotice");
    const userContent = document.getElementById("userContent");

    const updateUI = (session) => {
        if (session) {
            if (loginNavBtn) loginNavBtn.style.setProperty("display", "none", "important");
            if (logoutBtn) logoutBtn.style.setProperty("display", "flex", "important");
        } else {
            if (loginNavBtn) loginNavBtn.style.setProperty("display", "inline-block", "important");
            if (logoutBtn) logoutBtn.style.setProperty("display", "none", "important");
        }
        // Profil-Menü und Messenger-Symbol nur für Angemeldete
        document.querySelectorAll(".gsra-account, .gsra-nav-tools .gsra-nav-icon[data-only-member]")
            .forEach(el => { el.hidden = !session; });

        if (guestNotice && userContent && session !== "vermutet") {
            if (session) {
                guestNotice.style.display = "none";
                userContent.style.display = "block";
            } else {
                guestNotice.style.display = "block";
                userContent.style.display = "none";
            }
        }
    };

    // Ruhiger Seitenaufbau: Liegt ein Anmelde-Token im Browser, gleich das Profil-Menü statt „Login“ zeigen.
    // Das ist nur die Anzeige – die echte Prüfung (getSession) folgt sofort und korrigiert, falls nötig.
    try {
        if (Object.keys(localStorage).some(k => /^sb-.+-auth-token$/.test(k))) updateUI("vermutet");
    } catch (e) { /* ohne Speicher: wie bisher */ }

    // Ein Lebenszeichen für alles (gsra_puls, SQL 076): online melden, „zugestellt“ setzen, roter Punkt – eine kleine Anfrage je
    // Minute. Vorher fragte jede Seite beim Öffnen und bei JEDER neuen Nachricht auf ganz GSRA alle eigenen Chats einzeln ab
    // und hielt dafür zwei Live-Verbindungen offen. Live hört jetzt nur noch der Messenger selbst.
    const PULS_TAKT = 60 * 1000, PULS_RUHE = 5 * 60 * 1000, PULS_FRISCH = 20 * 1000;
    const FUNKTION_FEHLT = /could not find the function|schema cache/i;
    let pulsNeu = true, pulsLaeuft = false; // pulsNeu = false: Datenbank noch ohne SQL 076
    const imMessenger = () => typeof window.gsraMessengerUserId === "function";
    const punktZeigen = (userId, ungelesen) => {
        if (imMessenger()) return; // dort zeigt der Messenger den Punkt selbst
        const knopf = document.getElementById("messengerNavBtn") || document.querySelector('a[href="messenger.html"]');
        knopf?.classList.toggle("nav-unread-glow", ungelesen || window.gsraMarkiert.liste(userId).length > 0);
    };
    const pulsHolen = async (aktiv) => {
        if (pulsNeu) {
            const { data, error } = await client.rpc("gsra_puls", { _aktiv: aktiv });
            if (!error) return data;
            if (!FUNKTION_FEHLT.test(error.message || "")) return null;
            pulsNeu = false;
        }
        // Ohne SQL 076: dasselbe mit den bisherigen Einzelfunktionen (066, 058, 004)
        if (aktiv) await client.rpc("presence_ping");
        const { data, error } = await client.rpc("messenger_hinweis");
        if (error) return null;
        if (data === true) await client.rpc("mark_chats_delivered");
        return { ungelesen: data === true };
    };
    const puls = async (userId, sofort = false) => {
        if (!userId) return;
        const letzter = window.gsraPuls.stand(userId);
        if (letzter) punktZeigen(userId, letzter.ungelesen);
        if (pulsLaeuft || (!sofort && letzter && Date.now() - letzter.am < PULS_FRISCH)) return;
        pulsLaeuft = true;
        const antwort = await pulsHolen(isActive()).catch(() => null); // ohne Netz: beim nächsten Takt wieder
        pulsLaeuft = false;
        if (!antwort) return;
        const stand = { am: Date.now(), ungelesen: antwort.ungelesen === true, freunde: antwort.freunde ?? null, chats: antwort.chats ?? null };
        window.gsraMerker.setzen("puls", userId, stand, true);
        punktZeigen(userId, stand.ungelesen);
        document.dispatchEvent(new CustomEvent("gsra:puls", { detail: stand })); // Messenger: neuer Chat? Freunde online?
        // Andere Zahl an Freunden als zuletzt: Hat jemand deine Anfrage angenommen?
        if (stand.freunde === null || stand.freunde !== bekannteFreunde(userId)?.length) checkAcceptedRequests(userId);
        // Offizielles Forum fehlt (z. B. nach dem Leeren der Tabelle): Die Datenbank legt es neu an, höchstens einmal je Stunde
        if (stand.chats === 0 && !window.gsraMerker.lesen("forum", userId, 60)) {
            window.gsraMerker.setzen("forum", userId, true);
            client.rpc("ensure_official_forum").then(() => {}, () => {});
        }
    };

    // Gesperrte Konten: sofort abmelden und auf der Login-Seite den Hinweis mit der Dauer zeigen
    const checkBan = async (userId) => {
        const { data, error } = await client.from("user_bans").select("banned_until, lifted_at").eq("user_id", userId).is("lifted_at", null);
        if (error || !data) return false;
        const activeBan = data.find(b => !b.banned_until || new Date(b.banned_until) > new Date());
        if (!activeBan) return false;
        await client.auth.signOut();
        // Auf der Login-Seite nicht erneut umleiten (sonst Endlosschleife, falls das Abmelden einmal scheitert)
        if (!window.location.pathname.endsWith("login.html")) {
            window.location.href = `login.html?gesperrt=${encodeURIComponent(activeBan.banned_until || "dauerhaft")}`;
        }
        return true;
    };

    // Admins sehen in der Navigation zusätzlich den Admin-Bereich – er leuchtet rot, sobald neue Meldungen eingehen
    let isAdmin = false;
    const isAdminPage = /admin(\.html)?$/.test(window.location.pathname);
    const checkAdminNews = async () => {
        const link = document.querySelector('header a[href="admin.html"]');
        if (!isAdmin || !link) return;
        if (isAdminPage) {
            localStorage.setItem("gsra_admin_seen_at", new Date().toISOString());
            link.classList.remove("nav-unread-glow");
            return;
        }
        const { data } = await client.from("reports").select("created_at").eq("status", "offen").order("created_at", { ascending: false }).limit(1);
        const seenAt = localStorage.getItem("gsra_admin_seen_at");
        const hasNews = Boolean(data?.[0] && (!seenAt || new Date(data[0].created_at) > new Date(seenAt)));
        link.classList.toggle("nav-unread-glow", hasNews);
    };
    const showAdminLink = async (userId) => {
        // Rolle, Name und Bild 10 Minuten merken – im Dashboard, wo man sie ändert, immer frisch
        const amAendern = currentPageName() === "dashboard";
        if (amAendern) window.gsraMerker.weg("profil");
        let data = amAendern ? null : window.gsraMerker.lesen("profil", userId, 10);
        if (!data) {
            ({ data } = await client.from("profiles").select("role, username, avatar_url").eq("id", userId).maybeSingle());
            if (data && !amAendern) window.gsraMerker.setzen("profil", userId, data);
        }
        fillAccountButton(data);
        // Admins und Moderatoren sehen den Moderationsbereich – im Profil-Menü
        const menu = document.querySelector(".gsra-account-menu") || document.querySelector("header nav");
        isAdmin = ["admin", "moderator"].includes(data?.role);
        if (!isAdmin || !menu) return;
        let adminLink = menu.querySelector('a[href="admin.html"]');
        if (!adminLink) {
            adminLink = document.createElement("a");
            adminLink.href = "admin.html";
            adminLink.setAttribute("role", "menuitem");
            menu.insertBefore(adminLink, logoutBtn && menu.contains(logoutBtn) ? logoutBtn : null);
        }
        adminLink.innerHTML = '<i class="fa-solid fa-shield-halved"></i> ';
        adminLink.append(data.role === "admin" ? "Admin" : "Moderation");
        checkAdminNews();
        // Neue Meldungen live (wie beim Messenger) – auf der Admin-Seite wird die Liste gleich aufgefrischt
        client
            .channel("gsra_admin_reports_channel")
            .on("postgres_changes", { event: "INSERT", schema: "public", table: "reports" }, () => {
                checkAdminNews();
                document.dispatchEvent(new CustomEvent("gsra:new-report"));
            })
            .subscribe();
    };

    // Coaches: offene Reklamation → Hinweis oben auf jeder Seite, bis geantwortet ist (SQL 035/036).
    // Die E-Mail kann im Spam landen – dieser Hinweis nicht. Ohne SQL 035 passiert einfach nichts.
    const showCoachDisputeNotice = async (userId) => {
        try {
            if (window.gsraMerker.lesen("reklamation", userId, 10) === "keine") return;
            const { data, error } = await client.from("coaching_disputes")
                .select("id, respond_until, coaching_bookings(offer_title)")
                .eq("coach_id", userId).eq("status", "offen")
                .order("respond_until", { ascending: true }).limit(10);
            const header = document.querySelector("header");
            if (!error && !data?.length) window.gsraMerker.setzen("reklamation", userId, "keine");
            if (error || !data?.length || !header || document.getElementById("gsraDisputeNotice")) return;
            const first = data[0];
            const until = new Date(first.respond_until);
            const hoursLeft = (until.getTime() - Date.now()) / 3600000;
            const bar = document.createElement("div");
            bar.id = "gsraDisputeNotice";
            bar.className = `gsra-dispute-notice${hoursLeft < 24 ? " urgent" : ""}`;
            bar.setAttribute("role", "alert");
            bar.innerHTML = '<i class="fa-solid fa-scale-balanced gsra-dispute-notice-icon" aria-hidden="true"></i>';
            const text = document.createElement("span");
            text.className = "gsra-dispute-notice-text";
            const strong = document.createElement("strong");
            strong.textContent = data.length > 1
                ? `${data.length} Reklamationen zu deinen Coachings`
                : `Reklamation zu deinem Coaching „${first.coaching_bookings?.offer_title || "Coaching"}“`;
            const when = until.toLocaleString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
            text.append(strong, hoursLeft > 0
                ? ` – bitte antworte bis ${when} Uhr: erstatten oder widersprechen. Ohne Antwort entscheidet die Moderation, bei „nicht erschienen“ wird automatisch erstattet.`
                : " – deine Antwortfrist ist abgelaufen, die Moderation entscheidet jetzt. Erstatten kannst du weiterhin.");
            const link = document.createElement("a");
            link.href = "coaching.html?tab=coach#reklamation";
            link.className = "gsra-dispute-notice-btn";
            link.innerHTML = '<i class="fa-solid fa-arrow-right"></i> Jetzt ansehen';
            bar.append(text, link);
            // Am Anfang des Inhalts (die Kopfzeile ist fest; .container hält schon Abstand zu ihr)
            const host = document.querySelector("header ~ .container");
            if (host) host.prepend(bar);
            else header.insertAdjacentElement("afterend", bar);
            document.querySelector('header nav a[href="coaching.html"]')?.classList.add("nav-unread-glow");
        } catch (e) {
            /* kein Hinweis – die E-Mail und der Bereich „Als Coach“ bleiben */
        }
    };

    // Nach einem Coaching: „Wie war dein Coaching?“ direkt auf der Seite (SQL 038) – statt gleich eine E-Mail zu schicken.
    // „Später“ blendet die Frage bis zum nächsten Browser-Start aus, „Nicht bewerten“ dauerhaft (dann auch keine E-Mail).
    const showReviewPrompt = async (userId) => {
        try {
            if (/\/(login|passwort-neu)(\.html)?$/.test(window.location.pathname) || window.gsraMerker.lesen("bewertung", userId, 30) === "keine") return;
            const { data, error } = await client.rpc("coaching_review_prompts");
            if (error || !Array.isArray(data)) return;
            if (!data.length) window.gsraMerker.setzen("bewertung", userId, "keine");
            let later = [];
            try { later = JSON.parse(sessionStorage.getItem("gsra_bewertung_spaeter") || "[]"); } catch (e) { later = []; }
            const p = data.find(x => !later.includes(x.id));
            if (!p || document.getElementById("gsraReviewPrompt")) return;
            let stack = document.getElementById("gsraNotifyStack");
            if (!stack) {
                stack = document.createElement("div");
                stack.id = "gsraNotifyStack";
                stack.className = "gsra-notify-stack";
                document.body.appendChild(stack);
            }
            const card = document.createElement("div");
            card.id = "gsraReviewPrompt";
            card.className = "gsra-notify-card gsra-review-card";
            card.setAttribute("role", "dialog");
            card.setAttribute("aria-label", "Coaching bewerten");
            card.innerHTML = `
                <div class="gsra-notify-avatar"><i class="fa-solid fa-star"></i></div>
                <div class="gsra-notify-body">
                    <div class="gsra-notify-title"><i class="fa-solid fa-flag-checkered"></i> Wie war dein Coaching?</div>
                    <div class="gsra-notify-text"></div>
                    <div class="gsra-review-actions">
                        <a class="gsra-notify-action" href="coaching.html?tab=anfragen#bewerten-${encodeURIComponent(p.id)}"><i class="fa-solid fa-star"></i> Jetzt bewerten</a>
                        <button type="button" class="gsra-review-later">Später</button>
                        <button type="button" class="gsra-review-never">Nicht bewerten</button>
                    </div>
                </div>
                <button type="button" class="gsra-notify-close" title="Später"><i class="fa-solid fa-xmark"></i></button>`;
            const text = card.querySelector(".gsra-notify-text");
            text.append("„");
            const strong = document.createElement("strong");
            strong.textContent = p.titel || "Coaching";
            text.append(strong, `“ mit ${p.coach_name || "deinem Coach"} – deine Bewertung hilft anderen Fahrern und dem Coach.`);
            const remove = () => {
                card.classList.add("leaving");
                setTimeout(() => card.remove(), 300);
            };
            const snooze = () => {
                try { sessionStorage.setItem("gsra_bewertung_spaeter", JSON.stringify([...later, p.id])); } catch (e) { /* egal */ }
                remove();
            };
            card.querySelector(".gsra-review-later").addEventListener("click", snooze);
            card.querySelector(".gsra-notify-close").addEventListener("click", snooze);
            card.querySelector(".gsra-review-never").addEventListener("click", async () => {
                await client.rpc("coaching_review_dismiss", { _booking_id: p.id }).then(() => {}, () => {});
                remove();
            });
            card.querySelector(".gsra-notify-action").addEventListener("click", remove);
            stack.appendChild(card);
        } catch (e) {
            /* ohne SQL 038 einfach keine Abfrage */
        }
    };

    // Angenommene Freundschaftsanfrage: Hinweis im GSRA-Design – beim Öffnen einer Seite und live
    const showFriendAccepted = async (friendId) => {
        const { data: friend } = await client.from("profiles").select("username, avatar_url").eq("id", friendId).maybeSingle();
        let stack = document.getElementById("gsraNotifyStack");
        if (!stack) {
            stack = document.createElement("div");
            stack.id = "gsraNotifyStack";
            stack.className = "gsra-notify-stack";
            document.body.appendChild(stack);
        }
        const card = document.createElement("div");
        card.className = "gsra-notify-card";
        card.setAttribute("role", "status");
        card.innerHTML = `
            <div class="gsra-notify-avatar"><i class="fa-solid fa-user"></i></div>
            <div class="gsra-notify-body">
                <div class="gsra-notify-title"><i class="fa-solid fa-user-check"></i> Neue Freundschaft</div>
                <div class="gsra-notify-text"><strong></strong> hat deine Freundschaftsanfrage angenommen.</div>
                <a class="gsra-notify-action" href="messenger.html?friendId=${encodeURIComponent(friendId)}"><i class="fa-solid fa-comment"></i> Nachricht schreiben</a>
            </div>
            <button type="button" class="gsra-notify-close" title="Schließen"><i class="fa-solid fa-xmark"></i></button>
            <div class="gsra-notify-progress"></div>`;
        card.querySelector("strong").textContent = friend?.username || "Ein Fahrer";
        if (friend?.avatar_url) {
            const img = document.createElement("img");
            img.src = friend.avatar_url;
            img.alt = "";
            card.querySelector(".gsra-notify-avatar").replaceChildren(img);
        }
        const remove = () => {
            card.classList.add("leaving");
            setTimeout(() => card.remove(), 300);
        };
        card.querySelector(".gsra-notify-close").addEventListener("click", remove);
        stack.appendChild(card);
        setTimeout(remove, 12000);
        // Im Messenger erscheint der neue Freund sofort in der Liste
        // (refreshSocialState/currentUser gibt es nur auf der Messenger-Seite, daher über window)
        if (typeof window.refreshSocialState === "function" && window.gsraMessengerUserId?.()) window.refreshSocialState();
    };
    /** Zuletzt bekannte Freunde (null = noch nie gemerkt) */
    const bekannteFreunde = (userId) => {
        try { const l = JSON.parse(localStorage.getItem(`gsra_known_friends_${userId}`) || "null"); return Array.isArray(l) ? l : null; } catch (e) { return null; }
    };
    const checkAcceptedRequests = async (userId) => {
        const { data, error } = await client.from("friendships").select("friend_id").eq("user_id", userId).eq("status", "accepted");
        if (error || !data) return;
        const ids = data.map(f => f.friend_id);
        const known = bekannteFreunde(userId);
        localStorage.setItem(`gsra_known_friends_${userId}`, JSON.stringify(ids));
        if (!known) return; // erster Besuch: nur merken – keine Hinweise für alte Freundschaften
        ids.filter(id => !known.includes(id)).slice(0, 3).forEach(showFriendAccepted);
    };

    // Online-Status (Fund 02.12.: wer einen GSRA-Tab offen ließ, stand rund um die Uhr auf „online“): Lebenszeichen
    // nur, wenn die Seite in den letzten 5 Minuten benutzt wurde (Maus, Tastatur, Scrollen, Tippen, Zurückkommen).
    // Wer selbst ein Spiel als Status gesetzt hat (Messenger), fährt oft mit der Seite im Hintergrund – dann bleibt das
    // Lebenszeichen bis zu 2 Stunden nach der letzten Bedienung. Die App meldet das Fahren selbst (iRacing verbunden).
    let lastActivity = Date.now();
    const ACTIVE_MS = 5 * 60 * 1000;
    const GAME_MS = 2 * 60 * 60 * 1000;
    const noteActivity = () => {
        const pause = Date.now() - lastActivity;
        lastActivity = Date.now();
        if (pause > ACTIVE_MS && !document.hidden) document.dispatchEvent(new Event("gsra:zurueck"));
    };
    ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll"].forEach(type => window.addEventListener(type, noteActivity, { passive: true, capture: true }));
    const gameSet = () => { try { return Boolean(localStorage.getItem("gsra_eigenes_spiel")); } catch (e) { return false; } };
    const isActive = () => {
        const idle = Date.now() - lastActivity;
        return (!document.hidden && idle < ACTIVE_MS) || (gameSet() && idle < GAME_MS);
    };
    // Fund 04.12.: Alte, noch offene Tabs melden über touch_presence auch ohne Nutzung – das zählt seit SQL 066 nicht mehr.
    // Gemeldet wird über das gemeinsame Lebenszeichen (puls).

    addNavToggle();
    addSiteFooter();
    addAppBanner();
    kopfHoeheMerken();
    // Login-Knopf in der Kopfzeile führt nach der Anmeldung zurück zur aktuellen Unterseite
    if (loginNavBtn && !PUBLIC_PAGES.includes(currentPageName())) loginNavBtn.href = loginLinkHere();

    // Eine Anmeldung für alles (Wunsch 02.12.): Die GSRA-App gibt ihren eingebetteten Bereichen einen einmaligen
    // Anmelde-Schlüssel für das Konto, mit dem sie selbst angemeldet ist (Server-Funktion „app-anmelden“). Nur in der
    // App-Ansicht; ein Link kann das nicht auslösen. Mit Zwei-Faktor fragt die Seite danach den Code ab.
    if (document.documentElement.classList.contains("gsra-app")) {
        const ladeMfa = () => window.gsraMfa ? Promise.resolve() : new Promise((resolve) => {
            const s = document.createElement("script");
            s.src = "mfa.js";
            s.onload = s.onerror = () => resolve();
            document.head.appendChild(s);
        });
        window.gsraAppAnmeldung = async (schluessel) => {
            if (typeof schluessel !== "string" || !/^[0-9a-f]{20,128}$/i.test(schluessel)) return;
            const { data: { session: jetzt } } = await client.auth.getSession();
            if (jetzt?.user?.id) return; // schon angemeldet
            const { error } = await client.auth.verifyOtp({ token_hash: schluessel, type: "email" });
            if (error) return;
            if (client.auth.mfa) {
                const { data: stufe } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
                if (stufe && stufe.nextLevel === "aal2" && stufe.currentLevel !== "aal2") {
                    await ladeMfa();
                    if (!window.gsraMfa || !(await window.gsraMfa.promptAfterLogin(client))) return;
                }
            }
            window.location.reload();
        };
        window.gsraAppAbmeldung = async () => {
            const { data: { session: jetzt } } = await client.auth.getSession();
            if (!jetzt?.user?.id) return;
            await client.auth.signOut({ scope: "local" });
            window.location.reload();
        };
    }

    let { data: { session } } = await client.auth.getSession();

    // Zwei-Faktor-Anmeldung eingerichtet, aber der Code wurde nie bestätigt (z. B. Code-Fenster abgebrochen):
    // Diese Sitzung zählt nicht – sofort abmelden und zurück zum Login (dort wird der Code abgefragt)
    if (session?.user?.id && client.auth.mfa) {
        const { data: aal } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
            await client.auth.signOut();
            if (currentPageName() !== "login") {
                window.location.href = loginLinkHere("zweifaktor=1&");
                return;
            }
            session = null;
        }
    }
    updateUI(session);

    // Ohne Anmeldung: Hinweis über der ganzen Seite (außer Startseite und Login)
    if (!session?.user?.id) showLoginRequiredOverlay();

    if (session?.user?.id && await checkBan(session.user.id)) return;
    if (session?.user?.id) showAdminLink(session.user.id);
    if (session?.user?.id) showCoachDisputeNotice(session.user.id);
    if (session?.user?.id) setTimeout(() => showReviewPrompt(session.user.id), 1500); // nach dem Seitenaufbau, nicht sofort aufdringlich

    if (session?.user?.id) {
        // In der App fliegen die Namen in der Kopfzeile der App – hier nicht noch einmal (Wunsch 27.11.)
        if (!document.documentElement.classList.contains("gsra-app")) startVisibilityHeader(client);
        const ich = session.user.id;
        puls(ich);
        setInterval(() => {
            if (!document.hidden) checkAdminNews(); // die Admin-Hinweise ruhen im versteckten Tab
            // Bei echter Nutzung (isActive) jede Minute, sichtbar aber unbenutzt alle 5 Minuten, versteckt gar nicht.
            // Sind mehrere GSRA-Tabs offen, zählt das Lebenszeichen für alle.
            const alter = Date.now() - (window.gsraPuls.stand(ich)?.am || 0);
            if (isActive() ? alter > PULS_TAKT - 5000 : !document.hidden && alter > PULS_RUHE - 5000) puls(ich, true);
        }, PULS_TAKT);
        document.addEventListener("visibilitychange", () => {
            if (document.hidden) return;
            noteActivity();
            puls(ich);
        });
        document.addEventListener("gsra:zurueck", () => puls(ich)); // nach einer Pause wieder am Platz
        window.addEventListener("storage", (e) => {
            const stand = window.gsraPuls.stand(ich);
            if (e.key === `${GSRA_MERKER}puls` || e.key === `gsra_ungelesen_${ich}`) punktZeigen(ich, stand?.ungelesen === true);
            // Ein anderer Tab hat gefragt: Der Messenger hier bekommt dieselbe Antwort
            let vorher = 0;
            try { vorher = JSON.parse(e.oldValue || "null")?.w?.am || 0; } catch (f) { /* egal */ }
            if (e.key === `${GSRA_MERKER}puls` && stand && stand.am !== vorher) document.dispatchEvent(new CustomEvent("gsra:puls", { detail: stand }));
        });

        // Neue Freundschaft live nur im Messenger; auf allen anderen Seiten bemerkt sie das Lebenszeichen
        if (imMessenger()) {
            let freundeKanal = null;
            const freundeHoeren = () => {
                freundeKanal = client
                    .channel("gsra_friendships_channel")
                    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "friendships", filter: `user_id=eq.${ich}` }, (payload) => {
                        if (payload.new?.status === "accepted") checkAcceptedRequests(ich);
                    })
                    .subscribe();
            };
            freundeHoeren();
            // im Hintergrund-Tab nach 3 Minuten getrennt (supabase-client.js)
            if (window.gsraHintergrund) window.gsraHintergrund(() => {
                if (freundeKanal) client.removeChannel(freundeKanal);
                freundeKanal = null;
            }, () => {
                freundeHoeren();
                checkAcceptedRequests(ich);
            });
        }
    }

    client.auth.onAuthStateChange((_event, session) => {
        updateUI(session);
        if (session?.user?.id) puls(session.user.id);
    });

    if (logoutBtn) {
        logoutBtn.addEventListener("click", async (e) => {
            e.preventDefault();
            // Beim Abmelden sofort offline – der Spielstatus verschwindet
            // … und dieses Gerät bekommt keine Mitteilungen mehr für dieses Konto
            await Promise.race([Promise.all([client.rpc("touch_presence", { _offline: true }), window.gsraMitteilungenAb?.()]), new Promise(resolve => setTimeout(resolve, 2500))]).catch(() => {});
            await client.auth.signOut();
            await clearDeviceMedia();
            window.location.href = "login.html";
        });
    }
};

// Auf dem Gerät gespeicherte Chat-Fotos, Videos und Sprachnachrichten (chat-medien.js) beim Abmelden entfernen –
// wichtig auf geteilten Rechnern. Wird auch nach dem Löschen des Kontos und „Auf allen Geräten abmelden“ genutzt.
async function clearDeviceMedia() {
    try { if (window.caches) await caches.delete("gsra-chat-medien-v1"); } catch (e) { /* egal */ }
    try { localStorage.removeItem("gsra_chat_medien_index"); } catch (e) { /* egal */ }
    await window.gsraOfflineLeeren?.();
    window.gsraMerker.allesWeg();
}
window.gsraClearDeviceMedia = clearDeviceMedia;

// Visibility-Header: Namen der Mitglieder mit Pole oder Alliance schweben hinter der Navigation von links nach rechts.
// Fair: Alle Namen werden gemischt und nacheinander gezeigt, erst danach neu gemischt – jeder kommt gleich oft dran.
// Wer das nicht möchte, schaltet es im Dashboard ab. Bei „Bewegung reduzieren“ (Systemeinstellung) bleibt es aus.
async function startVisibilityHeader(client) {
    const header = document.querySelector("header");
    if (!header || header.querySelector(".gsra-visibility")) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Die Namen gelten für alle gleich und werden 10 Minuten gemerkt – nicht auf jeder Seite neu geholt
    let data = window.gsraMerker.lesen("namen", "alle", 10, true);
    if (!data) {
        const antwort = await client.rpc("visibility_names");
        if (antwort.error || !Array.isArray(antwort.data)) return;
        data = antwort.data;
        window.gsraMerker.setzen("namen", "alle", data, true);
    }
    if (!data.length) return;
    const layer = document.createElement("div");
    layer.className = "gsra-visibility";
    layer.setAttribute("aria-hidden", "true");
    header.prepend(layer);

    let queue = [];
    const nextName = () => {
        if (!queue.length) {
            queue = data.slice();
            for (let i = queue.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [queue[i], queue[j]] = [queue[j], queue[i]];
            }
        }
        return queue.pop();
    };
    // Feste Spuren übereinander: pro Spur schwebt immer nur ein Name, so überlappen sich keine Namen
    const lanes = () => (window.innerWidth < 700 ? [18, 58] : [6, 28, 50, 72]);
    const busy = new Set();
    const spawn = () => {
        if (document.hidden) return;
        const free = lanes().filter(top => !busy.has(top));
        if (!free.length) return;
        const entry = nextName();
        if (!entry?.username) return;
        const top = free[Math.floor(Math.random() * free.length)];
        busy.add(top);
        // „Rennstrecke“: außen fährt der Name von links nach rechts (gleichmäßig, mit Schwung oder als Überholer),
        // innen wippt er sanft, ein Lichtreflex läuft über die Schrift, Fahrtwind-Streifen ziehen hinterher
        const el = document.createElement("span");
        el.className = `gsra-vis-name ${entry.plan === "alliance" ? "alliance" : "pole"}`;
        const inner = document.createElement("span");
        inner.className = "gsra-vis-inner";
        inner.textContent = entry.username;
        el.appendChild(inner);
        el.style.top = `${top}%`;
        el.style.animationDuration = `${14 + Math.random() * 10}s`;
        el.style.animationTimingFunction = ["linear", "cubic-bezier(.55, .05, .45, .95)", "cubic-bezier(.25, .7, .35, 1)", "cubic-bezier(.7, 0, .85, .6)"][Math.floor(Math.random() * 4)];
        inner.style.setProperty("--bob", `${2.2 + Math.random() * 1.8}s`);
        inner.style.setProperty("--amp", `${2 + Math.random() * 3}px`);
        inner.style.animationDelay = `${(-Math.random() * 3).toFixed(2)}s, ${(-Math.random() * 3).toFixed(2)}s`;
        el.addEventListener("animationend", () => {
            busy.delete(top);
            el.remove();
        });
        layer.appendChild(el);
    };
    spawn();
    setInterval(spawn, 3800);
}

// Nicht angemeldet: Hinweis über der ganzen Seite im Design des Messengers – auf jeder Unterseite außer der Startseite
const LOGIN_REQUIRED_TEXTS = {
    "app-verbinden": ["die GSRA-App", "Melde dich hier an – danach bestätigst du mit einem Klick, dass die GSRA-App auf deinem PC dein Konto nutzen darf."],
    messenger:["den Messenger", "Mit deinem GSRA-Konto chattest du mit Freunden, trittst Foren bei und bleibst im offiziellen GSRA-Forum auf dem Laufenden."],
    marktplatz: ["den Marktplatz", "Mit deinem GSRA-Konto kaufst und verkaufst du Sim-Racing-Hardware in der Community."],
    setups: ["die Setups", "Mit deinem GSRA-Konto lädst du Setups herunter und teilst deine eigenen mit der Community."],
    coaching: ["das Coaching", "Mit deinem GSRA-Konto buchst du Coachings bei erfahrenen Fahrern – oder wirst mit der GSRA-Coach-Lizenz selbst Coach."],
    nachschlagewerk: ["das Nachschlagewerk", "Mit deinem GSRA-Konto hast du Zugriff auf das komplette Sim-Racing-Wissen der GSRA."],
    stintplaner: ["den Stint-Planer", "Der Stint-Planer ist Teil von Pole und Alliance: Stints selbst anlegen oder automatisch einteilen lassen, mit Sprit, Reifen und Fahrerwechseln."],
    kalender: ["den Rennkalender","Mit deinem GSRA-Konto siehst du alle Rennen und Events der GSRA-Community."],
    dashboard: ["dein Dashboard", "Im Dashboard verwaltest du dein Profil, dein Profilbild und deine GSRA-ID."],
    admin: ["den Admin-Bereich", "Der Admin-Bereich ist nur für Administratoren der GSRA."]
};

// Seiten ohne Anmelde-Pflicht (Startseite, Login, Abos/Preise und Rechtstexte)
// Seiten ohne Anmeldung (Wissen ist für alle lesbar, auch für Suchmaschinen)
const PUBLIC_PAGES = ["", "index", "login", "passwort-neu", "abo", "kuendigen", "impressum", "datenschutz", "nutzungsbedingungen", "hilfe", "nachschlagewerk", "unterstuetzen"];

// Abo-Stufen der GSRA: Paddock (kostenlos), Pole (Premium), Alliance (Team) – Abzeichen in Profilen und beim Verkäufer
const GSRA_PLANS = {
    paddock: { name: "Paddock", icon: "fa-flag-checkered" },
    pole: { name: "Pole", icon: "fa-stopwatch" },
    alliance: { name: "Alliance", icon: "fa-people-group" }
};
const planCache = new Map();
window.GSRA_PLANS = GSRA_PLANS;
// „Zuletzt online“ (auf allen GSRA-Seiten gemessen): Freunde sehen die Uhrzeit, alle anderen nur den Tag.
// Ergebnis: { online, text } oder null (nicht angemeldet, blockiert, SQL fehlt, noch nie online)
window.lastSeenInfo = async (userId) => {
    const client = window.supabaseClient || window.supabase;
    if (!client || !userId) return null;
    const { data, error } = await client.rpc("last_seen_of", { _user: userId });
    if (error || !data?.last_seen_at) return null;
    if (data.online) return { online: true, text: "Online" };
    const seen = new Date(data.last_seen_at), gestern = new Date();
    gestern.setDate(gestern.getDate() - 1);
    const day = seen.toDateString() === new Date().toDateString() ? "heute"
        : seen.toDateString() === gestern.toDateString() ? "gestern" : null;
    const time = seen.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    const minutes = Math.floor((Date.now() - seen.getTime()) / 60000);
    if (data.exact && minutes < 2) return { online: false, text: "Zuletzt online gerade eben" };
    if (data.exact && minutes < 60) return { online: false, text: `Zuletzt online vor ${minutes} Min.` };
    if (day) return { online: false, text: data.exact ? `Zuletzt online ${day} um ${time}` : `Zuletzt online ${day}` };
    return { online: false, text: `Zuletzt online am ${seen.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })}` };
};

window.showPlanBadge = async (target, userId, { link = true } = {}) => {
    const client = window.supabaseClient || window.supabase;
    if (!target || !userId || !client) return;
    target.dataset.planUser = userId;
    if (!planCache.has(userId)) {
        planCache.set(userId, client.rpc("plan_of", { _user: userId }).then(({ data, error }) => { if (error) planCache.delete(userId); return error ? null : data; }, () => { planCache.delete(userId); return null; }));
    }
    const plan = await planCache.get(userId);
    // Ohne die Zahlungs-Tabellen (SQL noch nicht ausgeführt) oder bei einem anderen Profil inzwischen: kein Abzeichen
    if (!GSRA_PLANS[plan] || target.dataset.planUser !== userId) return;
    const badge = document.createElement(link ? "a" : "span");
    if (link) badge.href = "abo.html";
    badge.className = `plan-badge ${plan}`;
    badge.title = `Abo: ${GSRA_PLANS[plan].name}`;
    badge.innerHTML = `<i class="fa-solid ${GSRA_PLANS[plan].icon}"></i>`;
    badge.append(` ${GSRA_PLANS[plan].name}`);
    target.replaceChildren(badge);
    // Unterstützer-Abzeichen (SQL 043): nur, wer es selbst eingeschaltet hat – nie mit Betrag
    if (await isPublicSupporter(client, userId) && target.dataset.planUser === userId && !target.querySelector(".plan-badge.supporter")) {
        const heart = document.createElement(link ? "a" : "span");
        if (link) heart.href = "unterstuetzen.html";
        heart.className = "plan-badge supporter";
        heart.title = "Unterstützt die GSRA";
        heart.innerHTML = '<i class="fa-solid fa-heart"></i>';
        heart.append(" Unterstützer");
        target.append(heart);
    }
};
const supporterCache = new Map();
function isPublicSupporter(client, userId) {
    if (!supporterCache.has(userId)) {
        supporterCache.set(userId, client.rpc("supporter_badges", { _users: [userId] })
            .then(({ data, error }) => !error && Array.isArray(data) && data.length > 0, () => false));
    }
    return supporterCache.get(userId);
}
const currentPageName = () => (window.location.pathname.split("/").pop() || "").replace(/\.html$/, "").toLowerCase();

// Login-Link, der nach der Anmeldung zur aktuellen Seite zurückführt
const loginLinkHere = (extra = "") => {
    // Sprungmarken aus E-Mails („#bewerten-…“) und aus der App („#fuer=…“) mitnehmen, nie Angaben der Anmeldung („#access_token=…“)
    const marke = /^#[\w=-]{1,700}$/.test(window.location.hash) && !/token|error|code=/i.test(window.location.hash) ? window.location.hash : "";
    const here = (window.location.pathname.split("/").pop() || "index.html") + window.location.search + marke;
    return `login.html?${extra}weiter=${encodeURIComponent(here)}`;
};

// Höhe der festen Kopfzeile als CSS-Variable (--gsra-kopf-hoehe): Die App-Ansicht (Messenger) füllt genau den
// Platz darunter, auch wenn die Kopfzeile auf schmalen Bildschirmen höher oder niedriger ist
function kopfHoeheMerken() {
    const kopf = document.querySelector("body > header");
    if (!kopf) return;
    const setzen = () => document.documentElement.style.setProperty("--gsra-kopf-hoehe", `${Math.ceil(kopf.getBoundingClientRect().height)}px`);
    setzen();
    new ResizeObserver(setzen).observe(kopf); // z. B. wenn das Menü auf dem Handy die Kopfzeile verändert
    window.addEventListener("resize", setzen);
}

// Fußzeile auf jeder Seite: schlanke Leiste mit Abos, Kündigen, Impressum, Datenschutz, Nutzungsbedingungen.
// „Folge GSRA“ steht nur noch auf der Startseite (eigener Bereich, Wunsch 25.11.).
// Hinweis „App installieren“ (Wunsch 26.11.): oben auf jeder Seite, nur am Windows-PC, nicht in der App selbst,
// nicht auf der App-Seite; ausblendbar (30 Tage). Alle Texte fest im Code, kein Inhalt von außen.
function addAppBanner() {
    const ohne = ["app", "messenger", "login", "app-verbinden", "passwort-neu", "admin", "kuendigen"];
    if (document.documentElement.classList.contains("gsra-app") || ohne.includes(currentPageName())) return;
    if (!/Windows NT/i.test(navigator.userAgent) || /Mobile|Android/i.test(navigator.userAgent)) return;
    let zu = 0;
    try { zu = Number(localStorage.getItem("gsra_app_banner_zu") || 0); } catch { /* egal */ }
    if (Date.now() - zu < 30 * 24 * 60 * 60 * 1000) return;
    const ziel = document.querySelector("main") || document.querySelector(".container");
    if (!ziel || document.getElementById("gsraAppBanner")) return;
    const banner = document.createElement("div");
    banner.id = "gsraAppBanner";
    banner.className = "gsra-app-banner";
    banner.setAttribute("role", "region");
    banner.setAttribute("aria-label", "GSRA-App");
    banner.innerHTML = `
        <i class="fa-solid fa-desktop" aria-hidden="true"></i>
        <span><strong>Neu: die GSRA-App für Windows</strong> – Live-Telemetrie, Spotter und dein Renningenieur per Funk und Sprechtaste.</span>
        <a href="app.html#installieren" class="gsra-app-banner-knopf">App installieren</a>
        <button type="button" class="gsra-app-banner-zu" aria-label="Hinweis ausblenden"><i class="fa-solid fa-xmark"></i></button>`;
    banner.querySelector("button").addEventListener("click", () => {
        try { localStorage.setItem("gsra_app_banner_zu", String(Date.now())); } catch { /* egal */ }
        banner.remove();
    });
    ziel.prepend(banner);
}

function addSiteFooter() {
    if (document.getElementById("gsraSiteFooter")) return;
    const footer = document.createElement("footer");
    footer.id = "gsraSiteFooter";
    footer.className = "gsra-site-footer";
    footer.innerHTML = `
        <span>© ${new Date().getFullYear()} Global Simracing Alliance</span>
        <div class="gsra-site-footer-links">
            <a href="abo.html">Abos</a>
            <a href="unterstuetzen.html">Unterstützen</a>
            <a href="kuendigen.html" class="gsra-footer-cancel">Verträge hier kündigen</a>
            <a href="impressum.html">Impressum</a>
            <a href="datenschutz.html">Datenschutz</a>
            <a href="nutzungsbedingungen.html">Nutzungsbedingungen</a>
        </div>`;
    document.body.appendChild(footer);
}

// =========================================
// Hauptnavigation – EINE Liste für alle Seiten (Entscheidung 22.11.: Themen-Menüs)
// Neue Unterseite = eine Zeile hier. „bald: true“ zeigt sie schon im Menü, aber noch nicht anklickbar.
// =========================================
const GSRA_NAV = [
    { label: "Home", href: "index.html" },
    // Messenger als eigener Hauptpunkt (Wunsch 22.11.); neue Nachrichten zeigt ein dezenter Punkt am Wort
    { label: "Messenger", href: "messenger.html", id: "messengerNavBtn" },
    { label: "Community", items: [
        { label: "Rennkalender", href: "kalender.html", icon: "fa-flag-checkered", text: "Events, Countdown, Server-Passwörter" },
        { label: "Videos", href: "videos.html", icon: "fa-film", text: "Neue Videos unserer Pro-Fahrer" }
    ] },
    { label: "Garage", items: [
        { label: "Setups", href: "setups.html", icon: "fa-sliders", text: "Setup Hub für alle Simulationen" },
        { label: "Stint-Planer", href: "stintplaner.html", icon: "fa-gas-pump", text: "Stints selbst anlegen oder automatisch planen" },
        // Telemetrie gibt es in der GSRA-App (Wunsch 26.11.: auf der Webseite erklären, was die App bringt)
        { label: "GSRA-App", href: "app.html", icon: "fa-desktop", text: "Telemetrie, Spotter und Funk am PC", vorschau: true },
        // Web-Ansicht der App (05.12.): Runden aus dem Konto mit Vergleich, Diagrammen und 3D – auch am Handy
        { label: "Meine Runden", href: "telemetrie/", icon: "fa-chart-line", text: "Vergleich, Diagramme und 3D – auch am Handy", vorschau: true },
        { label: "Renningenieur", href: "renningenieur.html", icon: "fa-headset", text: "Dein KI-Renningenieur", vorschau: true },
        { label: "Liveries", href: "liveries.html", icon: "fa-palette", text: "Lackierungen ins Spiel legen, Painter finden" }
    ] },
    { label: "Marktplatz", href: "marktplatz.html" },
    { label: "Coaching", href: "coaching.html" },
    { label: "Wissen", items: [
        { label: "Nachschlagewerk", href: "nachschlagewerk.html", icon: "fa-book", text: "Motorsport- und Physik-Begriffe" },
        { label: "Hilfe-Center", href: "hilfe.html", icon: "fa-circle-question", text: "So funktioniert die GSRA" }
    ] }
];
// Profil-Menü (nur angemeldet); Moderation/Admin kommt bei Bedarf dazu
const GSRA_ACCOUNT_MENU = [
    { label: "Dashboard", href: "dashboard.html", icon: "fa-gauge-high" },
    { label: "Abo", href: "abo.html", icon: "fa-crown" },
    // Entschieden 22.11.: einmalig + monatlich, freiwillig mit Namen auf der Unterstützerwand und Abzeichen (SQL 043)
    { label: "Unterstützen", href: "unterstuetzen.html", icon: "fa-heart" }
];

const navEscape = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[c]);

function buildMainNav() {
    const header = document.querySelector("header");
    const nav = header?.querySelector("nav");
    if (!header || !nav || nav.dataset.built) return;
    nav.dataset.built = "1";
    nav.classList.add("gsra-nav");
    nav.setAttribute("aria-label", "Hauptnavigation");
    const page = currentPageName() || "index";
    const isHere = (href) => href && href.replace(/\.html$/, "") === page;

    const entry = (it) => it.bald
        ? `<span class="gsra-nav-item soon" aria-disabled="true"><span class="gsra-nav-item-icon"><i class="fa-solid ${it.icon}"></i></span>
             <span class="gsra-nav-item-text"><strong>${navEscape(it.label)} <em>Bald</em></strong><small>${navEscape(it.text)}</small></span></span>`
        : `<a class="gsra-nav-item${isHere(it.href) ? " active" : ""}" role="menuitem" href="${it.href}"${isHere(it.href) ? ' aria-current="page"' : ""}>
             <span class="gsra-nav-item-icon"><i class="fa-solid ${it.icon}"></i></span>
             <span class="gsra-nav-item-text"><strong>${navEscape(it.label)}${it.vorschau ? " <em class=\"vorschau\">Vorschau</em>" : ""}</strong><small>${navEscape(it.text)}</small></span></a>`;

    nav.innerHTML = GSRA_NAV.map((g, i) => {
        if (!g.items) return `<a href="${g.href}"${g.id ? ` id="${g.id}"` : ""} class="gsra-nav-link${isHere(g.href) ? " active" : ""}"${isHere(g.href) ? ' aria-current="page"' : ""}>${navEscape(g.label)}${g.id === "messengerNavBtn" ? '<span class="gsra-nav-badge" aria-hidden="true"></span><span class="sr-only gsra-nav-badge-text"> – neue Nachrichten</span>' : ""}</a>`;
        const active = g.items.some(it => isHere(it.href));
        return `<div class="gsra-nav-group">
            <button type="button" class="gsra-nav-trigger${active ? " active" : ""}" aria-expanded="false" aria-controls="gsraNavMenu${i}">${navEscape(g.label)} <i class="fa-solid fa-chevron-down"></i></button>
            <div class="gsra-nav-menu" id="gsraNavMenu${i}" role="menu">${g.items.map(entry).join("")}</div>
        </div>`;
    }).join("");

    // Rechts: Suche (src/suche.ts), Hilfe, Messenger, Login bzw. Profil-Menü
    const tools = document.createElement("div");
    tools.className = "gsra-nav-tools";
    tools.innerHTML = `
        <a href="hilfe.html" class="gsra-nav-icon gsra-help-btn${isHere("hilfe.html") ? " active" : ""}" title="Hilfe-Center" aria-label="Hilfe-Center"><i class="fa-solid fa-question"></i></a>
        <a href="login.html" class="login-btn" id="loginNavBtn">Login</a>
        <div class="gsra-nav-group gsra-account" hidden>
            <button type="button" class="gsra-account-btn" aria-expanded="false" aria-controls="gsraAccountMenu" aria-label="Profil-Menü">
                <span class="gsra-account-avatar"><i class="fa-solid fa-user"></i></span><i class="fa-solid fa-chevron-down"></i>
            </button>
            <div class="gsra-nav-menu gsra-account-menu" id="gsraAccountMenu" role="menu">
                <div class="gsra-account-name"></div>
                ${GSRA_ACCOUNT_MENU.map(it => `<a role="menuitem" href="${it.href}"${isHere(it.href) ? ' class="active"' : ""}><i class="fa-solid ${it.icon}"></i> ${navEscape(it.label)}</a>`).join("")}
                <a role="menuitem" href="#mitteilungen" id="mitteilungenBtn"><i class="fa-solid fa-bell"></i> Mitteilungen</a>
                <button type="button" id="logoutBtn" role="menuitem"><i class="fa-solid fa-right-from-bracket"></i> Abmelden</button>
            </div>
        </div>`;
    nav.insertAdjacentElement("afterend", tools);
    tools.querySelector("#mitteilungenBtn")?.addEventListener("click", (e) => { e.preventDefault(); document.querySelector(".gsra-nav-group.open")?.classList.remove("open"); window.gsraMitteilungen?.(); });
    // Die Suche kann schon vor der Navigation entstanden sein – dann nach rechts zu den Werkzeugen holen
    const search = header.querySelector(".gsra-search-btn");
    if (search) tools.prepend(search);

    // Aufklappen: Maus (Desktop) über CSS, Klick und Tastatur für alle Geräte
    const groups = () => [...header.querySelectorAll(".gsra-nav-group")];
    const close = (except) => groups().forEach(g => {
        if (g === except) return;
        g.classList.remove("open");
        g.querySelector("button[aria-expanded]")?.setAttribute("aria-expanded", "false");
    });
    // Am PC mit Maus öffnen die Menüs beim Darüberfahren (style.css) – ein Klick soll nichts zusätzlich umklappen
    const hoverDesktop = () => window.matchMedia("(hover: hover) and (min-width: 901px)").matches;
    header.addEventListener("click", (e) => {
        const btn = /** @type {Element} */ (e.target).closest(".gsra-nav-trigger, .gsra-account-btn");
        if (!btn) return;
        if (hoverDesktop()) { e.preventDefault(); return; }
        const group = btn.closest(".gsra-nav-group");
        const open = !group.classList.contains("open");
        close(group);
        group.classList.toggle("open", open);
        btn.setAttribute("aria-expanded", String(open));
    });
    document.addEventListener("click", (e) => { if (!/** @type {Element} */ (e.target).closest?.(".gsra-nav-group")) close(null); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(null); });
}

// Profilbild und Name im Profil-Menü
function fillAccountButton(profile) {
    const avatar = document.querySelector(".gsra-account-avatar");
    const name = document.querySelector(".gsra-account-name");
    if (name) name.textContent = profile?.username || "Dein Konto";
    if (!avatar) return;
    const url = String(profile?.avatar_url || "");
    if (/^https:\/\//i.test(url)) {
        const img = document.createElement("img");
        img.src = window.gsraAvatarKlein ? window.gsraAvatarKlein(url) : url; // kleine Fassung (128 px) genügt fürs Menü
        img.alt = "";
        img.referrerPolicy = "no-referrer";
        avatar.replaceChildren(img);
    } else if (profile?.username) {
        avatar.textContent = profile.username.trim().charAt(0).toUpperCase();
    }
}

// Handy: Menü-Knopf blendet die Navigation ein und aus (siehe style.css, bis 900 px Breite)
function addNavToggle() {
    const header = document.querySelector("header");
    const nav = header?.querySelector("nav");
    if (!header || !nav || header.querySelector(".nav-toggle")) return;
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "nav-toggle";
    toggle.innerHTML = "<span></span><span></span><span></span>";
    header.insertBefore(toggle, nav);

    const setOpen = (open) => {
        header.classList.toggle("nav-open", open);
        toggle.setAttribute("aria-expanded", String(open));
        toggle.setAttribute("aria-label", open ? "Menü schließen" : "Menü öffnen");
    };
    setOpen(false);
    toggle.addEventListener("click", () => setOpen(!header.classList.contains("nav-open")));
    // Links schließen das Menü; die Themen-Knöpfe klappen nur ihre Gruppe auf
    nav.addEventListener("click", (e) => { if (e.target.closest("a")) setOpen(false); });
    document.addEventListener("click", (e) => { if (!header.contains(/** @type {Node} */ (e.target))) setOpen(false); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") setOpen(false); });
}

/** Die GSRA-Lackierungen sind feste, öffentliche Dateien: Gäste sehen sie in 3D. Laden, Community und Painter brauchen ein Konto.
 *  Links zu einem Angebot oder Painter führen wie bisher zur Anmeldung. */
function lackierungenFuerGaeste() {
    const bibliothek = document.getElementById("lkGsra"), fragen = new URLSearchParams(window.location.search);
    if (!bibliothek || ["tab", "suche", "angebot"].some((f) => fragen.has(f))) return false;
    document.body.classList.add("nur-ansehen");
    const karte = document.createElement("div");
    karte.className = "lk-gast";
    karte.innerHTML = `
        <div><strong>Fahr sie selbst</strong><span>Mit einem kostenlosen Konto lädst du jede Lackierung mit einem Klick, dazu alle aus der Community.</span></div>
        <a href="${loginLinkHere("registrieren=1&")}" class="gsra-dialog-btn primary"><i class="fa-solid fa-user-plus"></i> Kostenlos mitmachen</a>
        <a href="${loginLinkHere()}" class="gsra-dialog-btn secondary"><i class="fa-solid fa-right-to-bracket"></i> Anmelden</a>`;
    bibliothek.after(karte);
    // „Laden“ führt Gäste zum Konto statt zur Datei
    bibliothek.addEventListener("click", async (e) => {
        if (!/** @type {Element} */ (e.target).closest("[data-lack-knopf]")) return;
        e.preventDefault();
        e.stopPropagation();
        const ja = await window.showDialog?.({ icon: "fa-palette", title: "Fast geschafft", message: "Zum Laden brauchst du ein GSRA-Konto. Es ist kostenlos und in einer Minute angelegt.", confirmText: "Kostenlos mitmachen", cancelText: "Später" });
        if (ja) window.location.href = loginLinkHere("registrieren=1&");
    }, true);
    return true;
}

function showLoginRequiredOverlay() {
    const page = currentPageName();
    if (PUBLIC_PAGES.includes(page) || document.getElementById("loginRequired")) return;
    if (page === "liveries" && lackierungenFuerGaeste()) return;
    const [area, text] = LOGIN_REQUIRED_TEXTS[page] || ["diese Seite", "Mit deinem GSRA-Konto hast du Zugriff auf alle Bereiche der Global Simracing Alliance."];
    const overlay = document.createElement("div");
    overlay.id = "loginRequired";
    overlay.className = "gsra-login-required";
    overlay.innerHTML = `
        <div class="gsra-login-card">
            <img src="GSRA_Logo_ohne Hintergrund.png" alt="GSRA" class="gsra-login-logo">
            <h2>Melde dich an, um ${area} zu nutzen</h2>
            <p>${text}</p>
            <div class="gsra-login-actions">
                <a href="${loginLinkHere()}" class="gsra-dialog-btn primary"><i class="fa-solid fa-right-to-bracket"></i> Anmelden</a>
                <a href="${loginLinkHere("registrieren=1&")}" class="gsra-dialog-btn secondary"><i class="fa-solid fa-user-plus"></i> Konto erstellen</a>
            </div>
            <a href="index.html" class="gsra-login-back"><i class="fa-solid fa-arrow-left"></i> Zur Startseite</a>
            <div class="gsra-login-legal">
                <a href="impressum.html">Impressum</a> · <a href="datenschutz.html">Datenschutz</a> · <a href="nutzungsbedingungen.html">Nutzungsbedingungen</a>
            </div>
        </div>`;
    document.body.appendChild(overlay);
    document.body.style.overflow = "hidden";
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initAuthNav);
} else {
    initAuthNav();
}