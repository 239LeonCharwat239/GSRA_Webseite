/* =========================================
   GSRA - Eigene Dialoge & Hinweise (statt der Browser-Fenster alert/confirm/prompt)
========================================= */

// Alles, was sich über die Seite legt. Das zuletzt geöffnete liegt oben (die Suche immer ganz oben).
const GSRA_FENSTER = ".gsra-dialog-overlay, .modal-overlay, .gsra-lightbox, .gsra-action-menu, .gsra-search";
const gsraOffeneFenster = () => [...document.querySelectorAll(GSRA_FENSTER)].filter(f => f.getClientRects().length > 0);
function gsraOberstesFenster() {
    const offen = gsraOffeneFenster();
    return offen.find(f => f.classList.contains("gsra-search")) || offen[offen.length - 1] || null;
}

// Tastatur und Vorleser für alle Fenster, egal welches Skript sie öffnet: Der Fokus springt beim Öffnen hinein, Tab bleibt
// darin, danach geht es zurück zum Knopf davor. Liegen mehrere übereinander, schließt Escape nur das oberste.
(() => {
    const TASTBAR = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, iframe, video[controls], audio[controls], [contenteditable="true"], [tabindex]';
    /** @type {Map<Element, Element | null>} offenes Fenster → was davor den Fokus hatte */
    const offen = new Map();
    /** @type {Array<Element | null>} die letzten Stellen mit Fokus (null = nirgends) */
    const spur = [];
    let nummer = 0;
    const merken = (e) => { spur.push(e); if (spur.length > 6) spur.shift(); };
    const karte = (f) => f.querySelector('[role="dialog"], .gsra-dialog, .modal-content') || f;
    const frei = () => !document.activeElement || document.activeElement === document.body || !document.activeElement.getClientRects().length;

    function geoeffnet(f) {
        offen.set(f, [...spur].reverse().find(e => !e || !f.contains(e)) || null);
        const k = karte(f);
        k.setAttribute("role", "dialog");
        k.setAttribute("aria-modal", "true");
        if (!k.hasAttribute("aria-label") && !k.hasAttribute("aria-labelledby")) {
            const titel = k.querySelector("h1, h2, h3, h4");
            if (titel) {
                if (!titel.id) titel.id = `fensterTitel${++nummer}`;
                k.setAttribute("aria-labelledby", titel.id);
            }
        }
        // Felder ohne eigene Beschriftung: Vorleser nennen sonst nur "Eingabefeld"
        const titelText = k.querySelector("h1, h2, h3, h4")?.textContent.trim() || "";
        for (const feld of /** @type {NodeListOf<HTMLInputElement>} */ (k.querySelectorAll('input:not([type="hidden"]), textarea, select'))) {
            const name = feld.placeholder || titelText;
            if (name && !feld.labels?.length && !feld.title && !feld.hasAttribute("aria-label") && !feld.hasAttribute("aria-labelledby")) feld.setAttribute("aria-label", name);
        }
        if (f.contains(document.activeElement)) return;
        if (!k.hasAttribute("tabindex")) k.setAttribute("tabindex", "-1");
        k.style.outline = "none";
        k.focus({ preventScroll: true });
    }
    function geschlossen(f) {
        const davor = offen.get(f);
        offen.delete(f);
        if (!frei()) return;
        const oben = gsraOberstesFenster();
        // Am Handy nicht zurück in ein Textfeld: sonst klappt die Tastatur auf
        const textfeld = davor?.matches("input, textarea, [contenteditable]") && window.matchMedia("(pointer: coarse)").matches;
        if (davor?.isConnected && davor.getClientRects().length && !textfeld && (!oben || oben.contains(davor))) {
            davor.focus({ preventScroll: true });
            // Der Knopf ist noch gesperrt, bis seine Aufgabe zu Ende ist: gleich noch einmal
            if (document.activeElement !== davor) setTimeout(() => { if (frei() && davor.isConnected && gsraOberstesFenster() === oben) davor.focus({ preventScroll: true }); }, 60);
        }
        else if (oben && !oben.classList.contains("gsra-action-menu")) karte(oben).focus({ preventScroll: true });
    }
    function nachsehen() {
        const jetzt = gsraOffeneFenster().filter(f => !f.matches(".gsra-action-menu, .gsra-search"));
        for (const f of [...offen.keys()]) if (!jetzt.includes(f)) geschlossen(f);
        for (const f of jetzt) if (!offen.has(f)) geoeffnet(f);
    }
    function starten() {
        const waechter = new MutationObserver(nachsehen);
        waechter.observe(document.body, { childList: true });
        // Fenster, die schon in der Seite stehen, werden nur ein- und ausgeblendet
        document.querySelectorAll(".gsra-dialog-overlay, .modal-overlay").forEach(f => waechter.observe(f, { attributes: true, attributeFilter: ["hidden", "style", "class"] }));
        nachsehen();
    }
    document.addEventListener("focusin", (e) => { if (e.target instanceof Element) merken(e.target); }, true);
    document.addEventListener("focusout", (e) => { if (!e.relatedTarget && !/** @type {any} */ (e.target)?.disabled) merken(null); }, true); // ein gesperrter Knopf verliert den Fokus nur vorübergehend

    // Vor allen anderen (window, capture): Bei mehreren Fenstern würde sonst jedes auf dieselbe Escape-Taste hören
    window.addEventListener("keydown", (e) => {
        if (e.key !== "Escape" || e.isComposing || document.querySelector(".gsra-select-list, .gsra-dp-pop")) return;
        // Offene Vorschlagsliste unter einem Feld: Escape schließt zuerst die Liste
        if ([...document.querySelectorAll(".autocomplete-dropdown, .combo-box-dropdown, .gsra-combo-list")].some(l => l.getClientRects().length)) return;
        const alle = gsraOffeneFenster(), oben = gsraOberstesFenster();
        if (!oben || (alle.length < 2 && !oben.classList.contains("modal-overlay"))) return;
        const zu = /** @type {any} */ (oben).gsraZu || oben.querySelector(".gsra-dialog-close, .modal-close, .gsra-lightbox-close, .gsra-search-close");
        if (!zu) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (typeof zu === "function") zu();
        else if (!zu.disabled) zu.click();
    }, true);
    document.addEventListener("keydown", (e) => {
        if (e.key !== "Tab" || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
        const f = gsraOberstesFenster(), jetzt = document.activeElement;
        if (!f || (jetzt && jetzt !== document.body && !f.contains(jetzt))) return;
        const felder = /** @type {any[]} */ ([...f.querySelectorAll(TASTBAR)]).filter(x => !x.disabled && x.tabIndex >= 0 && x.getClientRects().length
            && !(x.type === "radio" && !x.checked && x.name && f.querySelector(`input[type="radio"][name="${CSS.escape(x.name)}"]:checked`)));
        const erstes = felder[0], letztes = felder[felder.length - 1], draussen = !jetzt || jetzt === document.body || jetzt === karte(f);
        if (!erstes) { e.preventDefault(); return; }
        const ziel = e.shiftKey ? (draussen || jetzt === erstes ? letztes : null) : (draussen || jetzt === letztes ? erstes : null);
        if (!ziel) return;
        e.preventDefault();
        ziel.focus();
    });
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", starten);
    else starten();
})();

// Dialog im GSRA-Design. Ergebnis: eingegebener Text bzw. true – beim Abbrechen null (mit Eingabefeld) bzw. false.
// input.multiline: mehrzeiliges Feld (Strg+Enter bestätigt). choices: mehrere Knöpfe [{ value, text, danger }],
// Ergebnis ist dann der value des gewählten Knopfs (Abbrechen: null).
// closeOnBackdrop: false = ein Klick neben das Fenster schließt es nicht (z. B. bei der Code-Abfrage).
function showDialog({ icon = "fa-circle-info", title = "", message = "", input = null, confirmText = "OK", cancelText = "", danger = false, choices = null, closeOnBackdrop = true }) {
    return new Promise((resolve) => {
        const overlay = document.createElement("div");
        overlay.className = "gsra-dialog-overlay";
        const field = !input ? "" : (input.multiline
            ? '<textarea class="gsra-dialog-input" rows="4"></textarea>'
            : '<input type="text" class="gsra-dialog-input" autocomplete="off">');
        overlay.innerHTML = `
            <div class="gsra-dialog${danger ? " danger" : ""}" role="dialog" aria-modal="true">
                <button type="button" class="gsra-dialog-close" title="Schließen"><i class="fa-solid fa-xmark"></i></button>
                <div class="gsra-dialog-icon"><i class="fa-solid ${icon}"></i></div>
                <h3 class="gsra-dialog-title"></h3>
                <p class="gsra-dialog-message"></p>
                ${field}
                <div class="gsra-dialog-actions${choices ? " stacked" : ""}">
                    ${choices ? "" : (cancelText ? '<button type="button" class="gsra-dialog-btn secondary"></button>' : "")}
                    ${choices ? "" : '<button type="button" class="gsra-dialog-btn primary"></button>'}
                </div>
            </div>`;
        overlay.querySelector(".gsra-dialog-title").textContent = title;
        const messageEl = overlay.querySelector(".gsra-dialog-message");
        if (message) messageEl.textContent = message;
        else messageEl.remove();

        const inputEl = overlay.querySelector(".gsra-dialog-input");
        if (inputEl) {
            inputEl.placeholder = input.placeholder || "";
            inputEl.value = input.value || "";
            inputEl.maxLength = input.maxLength || 60;
            inputEl.readOnly = Boolean(input.readOnly);
            if (input.inputMode) inputEl.inputMode = input.inputMode;
            if (input.autocomplete) inputEl.autocomplete = input.autocomplete;
        }
        // Mehrere Auswahlknöpfe untereinander (z. B. „Für alle löschen“ / „Für mich löschen“), darunter Abbrechen
        if (choices) {
            const actions = overlay.querySelector(".gsra-dialog-actions");
            choices.forEach(choice => {
                const btn = document.createElement("button");
                btn.type = "button";
                btn.className = `gsra-dialog-btn ${choice.danger ? "primary danger-choice" : "primary"}`;
                btn.textContent = choice.text;
                btn.addEventListener("click", () => close(choice.value));
                actions.appendChild(btn);
            });
            if (cancelText) {
                const cancel = document.createElement("button");
                cancel.type = "button";
                cancel.className = "gsra-dialog-btn secondary";
                actions.appendChild(cancel);
            }
        }

        const confirmBtn = overlay.querySelector(".gsra-dialog-btn.primary");
        if (!choices) confirmBtn.textContent = confirmText;
        const cancelBtn = overlay.querySelector(".gsra-dialog-btn.secondary");
        if (cancelBtn) cancelBtn.textContent = cancelText;

        const cancelResult = (choices || (input && !input.readOnly)) ? null : false;
        const close = (result) => {
            document.removeEventListener("keydown", onKey, true);
            overlay.remove();
            resolve(result);
        };
        const submit = () => {
            if (inputEl && !input.readOnly) {
                const value = inputEl.value.trim();
                if (!value) {
                    inputEl.classList.add("invalid");
                    inputEl.focus();
                    return;
                }
                close(value);
            } else {
                close(true);
            }
        };
        const onKey = (e) => {
            if (e.isComposing || gsraOberstesFenster() !== overlay) return;
            const amKnopf = document.activeElement instanceof HTMLButtonElement && overlay.contains(document.activeElement) ? document.activeElement : null;
            // Enter noch gedrückt vom Öffnen des Fensters: bestätigt nichts
            if (e.key === "Enter" && e.repeat && !input?.multiline) { e.preventDefault(); return; }
            // Im mehrzeiligen Feld macht Enter eine neue Zeile (Strg+Enter bestätigt); mit Auswahlknöpfen bestätigt Enter nichts.
            // Steht der Fokus auf „Abbrechen“ oder dem Kreuz, drückt Enter genau diesen Knopf
            const enterSubmits = e.key === "Enter" && !choices && (!input?.multiline || e.ctrlKey || e.metaKey) && (!amKnopf || amKnopf === confirmBtn);
            if (e.key === "Escape" || enterSubmits) {
                e.preventDefault();
                e.stopPropagation();
                if (e.key === "Escape") close(cancelResult);
                else submit();
            }
        };

        if (!choices) confirmBtn.addEventListener("click", submit);
        if (cancelBtn) cancelBtn.addEventListener("click", () => close(cancelResult));
        overlay.querySelector(".gsra-dialog-close").addEventListener("click", () => close(cancelResult));
        overlay.addEventListener("mousedown", (e) => {
            if (e.target === overlay && closeOnBackdrop) close(cancelResult);
        });
        if (inputEl) inputEl.addEventListener("input", () => inputEl.classList.remove("invalid"));
        document.addEventListener("keydown", onKey, true);

        document.body.appendChild(overlay);
        if (inputEl) {
            inputEl.focus();
            inputEl.select();
        } else if (choices) {
            // Bei Auswahlknöpfen liegt der Fokus auf „Abbrechen“, damit Enter nie versehentlich löscht
            if (cancelBtn) cancelBtn.focus();
        } else {
            confirmBtn.focus();
        }
    });
}

// Bilder vor dem Hochladen verkleinern (längste Seite höchstens maxSize Pixel) und Metadaten entfernen –
// z. B. den GPS-Standort, den Handyfotos mitspeichern. Das Dateiformat bleibt gleich (wichtig für die Speicher-Regeln).
// GIF (Animation), Videos und alles andere bleiben unverändert; bei Fehlern wird das Original genutzt.
async function gsraShrinkImage(file, maxSize = 1600, quality = 0.85) {
    if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type) || typeof createImageBitmap !== "function") return file;
    try {
        const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
        const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
        // Kleine PNG/WebP bleiben, wie sie sind; JPEG wird immer neu gespeichert (entfernt Standort und Kameradaten)
        if (scale === 1 && file.type !== "image/jpeg") {
            bitmap.close?.();
            return file;
        }
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close?.();
        const blob = await new Promise(resolve => canvas.toBlob(resolve, file.type, quality));
        if (!blob || blob.type !== file.type) return file;
        const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[file.type];
        return new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "bild"}.${ext}`, { type: file.type, lastModified: Date.now() });
    } catch (err) {
        return file;
    }
}
window.gsraShrinkImage = gsraShrinkImage;

// Verständliche statt technischer Fehlermeldungen (Sicherheitsbericht Nr. 15).
// Eigene deutsche Meldungen der Datenbank („Du hast schon 5 offene Anfragen …“) bleiben unverändert; technische
// Texte wie „permission denied for table …“ oder „Failed to fetch“ werden übersetzt. Der Originaltext landet nur
// in der Browser-Konsole bzw. im Fehlerprotokoll für das Team – Nutzer sehen keine internen Details.
/** @type {Array<[pattern: RegExp, text: string]>} */
const GSRA_FRIENDLY_ERRORS = [
    [/failed to fetch|networkerror|load failed|network request failed|err_internet/i, "Keine Verbindung zum Server. Bitte prüfe deine Internetverbindung und versuche es erneut."],
    [/jwt expired|invalid jwt|jwt|auth session missing|refresh token|not authenticated|invalid claim|session.*expired/i, "Deine Anmeldung ist abgelaufen. Bitte melde dich neu an."],
    [/permission denied|row-level security|violates row-level|not allowed|unauthorized|forbidden|\b401\b|\b403\b/i, "Dafür fehlt dir die Berechtigung."],
    [/duplicate key|already exists|unique constraint/i, "Das gibt es bereits."],
    [/too many requests|rate limit|\b429\b/i, "Zu viele Anfragen in kurzer Zeit. Bitte warte einen Moment und versuche es dann erneut."],
    [/exceeded the maximum allowed size|payload too large|entity too large|\b413\b|file size/i, "Die Datei ist zu groß."],
    [/mime type|not supported|unsupported file/i, "Dieser Dateityp wird nicht unterstützt."],
    [/timeout|timed out|\b50[234]\b|bad gateway|service unavailable/i, "Der Server antwortet gerade nicht. Bitte versuche es gleich noch einmal."],
    [/could not find the (function|table|column)|schema cache|does not exist|relation .* does not exist/i, "Diese Funktion ist gerade nicht verfügbar. Bitte versuche es später erneut."],
    [/violates (check|foreign key|not-null) constraint|invalid input|value too long|out of range|malformed/i, "Die Eingabe ist ungültig. Bitte prüfe deine Angaben."]
];
const GSRA_GERMAN_HINT = /[äöüßÄÖÜ„“]|\b(bitte|nicht|du|dein|deine|dich|der|die|das|ist|kann|kannst|wurde|noch|schon|nur|mit|ohne|zu|für)\b/i;
const GSRA_TECH_HINT = /\b(error|failed|invalid|denied|violates|constraint|relation|column|function|null|undefined|unexpected|token|exception|status|cannot|could not|not found|syntax)\b|[{}[\]<>]|\bat\s+\S+\.js/i;
const GSRA_ENGLISH_HINT = /\b(the|is|was|of|to|for|not|and|with|your|this|that|could|cannot|went|wrong|please|error|failed|something|unknown)\b/i;
function gsraFriendlyError(message, fallback = "Das hat leider nicht geklappt. Bitte versuche es erneut.") {
    const text = String(message ?? "").trim();
    if (!text) return fallback;
    // Begründungen von Stripe sind gewollt sichtbar (z. B. bei der Einrichtung für Coaches)
    if (/Stripe meldet:/.test(text)) return text.slice(0, 300);
    // „Fehler beim Löschen: permission denied …“ → deutsche Einleitung behalten, technischen Teil übersetzen
    const split = /^([^:]{3,60}):\s+(.+)$/s.exec(text);
    const prefix = split && GSRA_GERMAN_HINT.test(split[1]) && !GSRA_TECH_HINT.test(split[1]) ? split[1] : null;
    const tail = prefix ? split[2] : text;
    const known = GSRA_FRIENDLY_ERRORS.find(([pattern]) => pattern.test(tail));
    let friendly = null;
    if (known) friendly = known[1];
    else if (GSRA_TECH_HINT.test(tail) && !GSRA_GERMAN_HINT.test(tail)) friendly = fallback;
    else if (!GSRA_GERMAN_HINT.test(tail) && GSRA_ENGLISH_HINT.test(tail)) friendly = fallback; // englischer Text
    if (!friendly) return text.slice(0, 300);
    console.warn("Technische Fehlermeldung (für Nutzer übersetzt):", text);
    if (typeof window.gsraReportError === "function") window.gsraReportError({ message: text, source: "toast" });
    return prefix ? `${prefix}: ${friendly}` : friendly;
}
window.gsraFriendlyError = gsraFriendlyError;

// Kurze Hinweise unten rechts (Fehlermeldungen verständlich und etwas länger sichtbar)
function showToast(message, type = "info", dauerMs = 0) {
    if (type === "error") message = gsraFriendlyError(message);
    let container = document.getElementById("toastContainer");
    if (!container) {
        container = document.createElement("div");
        container.id = "toastContainer";
        document.body.appendChild(container);
    }

    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.setAttribute("role", type === "error" ? "alert" : "status"); // Vorleser sagen den Hinweis an

    let icon = '<i class="fa-solid fa-circle-info text-blue"></i>';
    if (type === "success") icon = '<i class="fa-solid fa-circle-check" style="color: var(--h-gruen, #00ff88);"></i>';
    if (type === "error") icon = '<i class="fa-solid fa-circle-exclamation" style="color: var(--h-rot, #ff4d4d);"></i>';

    toast.innerHTML = `${icon} <span></span>`;
    toast.querySelector("span").textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = "0";
        toast.style.transform = "translateX(110%)";
        toast.style.transition = "all 0.35s ease";
        setTimeout(() => toast.remove(), 350);
    }, dauerMs || (type === "error" ? 6000 : 3500));
}

// Kleines Auswahlmenü an einem Element (z. B. Profil- oder Forenbild): items = [{ icon, text, danger, onClick }]
function showActionMenu(anchor, items) {
    document.querySelectorAll(".gsra-action-menu").forEach(m => m.remove());
    const menu = document.createElement("div");
    menu.className = "gsra-action-menu";
    items.forEach(item => {
        const btn = document.createElement("button");
        btn.type = "button";
        if (item.danger) btn.className = "danger";
        btn.innerHTML = `<i class="fa-solid ${item.icon}"></i><span></span>`;
        btn.querySelector("span").textContent = item.text;
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            close();
            item.onClick();
        });
        menu.appendChild(btn);
    });
    const close = () => {
        document.removeEventListener("mousedown", onOutside, true);
        document.removeEventListener("keydown", onKey, true);
        const drin = menu.contains(document.activeElement);
        menu.remove();
        if (drin && anchor.isConnected) anchor.focus({ preventScroll: true });
    };
    /** @type {any} */ (menu).gsraZu = close;
    const onOutside = (e) => { if (!menu.contains(e.target)) close(); };
    const onKey = (e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        close();
    };
    document.body.appendChild(menu);

    // Unter dem Element, passt es dort nicht mehr hin, darüber
    const rect = anchor.getBoundingClientRect();
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    const left = Math.min(Math.max(8, rect.left + rect.width / 2 - width / 2), window.innerWidth - width - 8);
    const below = rect.bottom + 8 + height <= window.innerHeight;
    menu.style.left = `${left}px`;
    menu.style.top = `${below ? rect.bottom + 8 : Math.max(8, rect.top - height - 8)}px`;

    setTimeout(() => {
        document.addEventListener("mousedown", onOutside, true);
        document.addEventListener("keydown", onKey, true);
    }, 0);
    menu.querySelector("button")?.focus();
}

// Bild in Großansicht (Profil- und Forenbilder)
function showImageLightbox(url) {
    if (!url) return;
    const overlay = document.createElement("div");
    overlay.className = "gsra-lightbox";
    overlay.setAttribute("aria-label", "Bild in Großansicht");
    overlay.innerHTML = '<button type="button" class="gsra-lightbox-close" title="Schließen (Esc)"><i class="fa-solid fa-xmark"></i></button><img alt="Großansicht">';
    overlay.querySelector("img").src = url;
    const close = () => {
        document.removeEventListener("keydown", onKey, true);
        overlay.remove();
    };
    const onKey = (e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        close();
    };
    overlay.addEventListener("click", (e) => { if (e.target !== overlay.querySelector("img")) close(); });
    document.addEventListener("keydown", onKey, true);
    document.body.appendChild(overlay);
}

// Social-Media-Links: Plattform am Link erkennen und mit ihrem Logo anzeigen
const SOCIAL_PLATFORMS = [
    { hosts: ["youtube.com", "youtu.be"], name: "YouTube", icon: "fa-brands fa-youtube", color: "#ff0033" },
    { hosts: ["twitch.tv"], name: "Twitch", icon: "fa-brands fa-twitch", color: "#9146ff" },
    { hosts: ["instagram.com"], name: "Instagram", icon: "fa-brands fa-instagram", color: "#e1306c" },
    { hosts: ["tiktok.com"], name: "TikTok", icon: "fa-brands fa-tiktok", color: "#25f4ee" },
    { hosts: ["x.com", "twitter.com"], name: "X", glyph: "𝕏", color: "#ffffff" },
    { hosts: ["facebook.com", "fb.com"], name: "Facebook", icon: "fa-brands fa-facebook", color: "#1877f2" },
    { hosts: ["discord.gg", "discord.com"], name: "Discord", icon: "fa-brands fa-discord", color: "#5865f2" },
    { hosts: ["reddit.com"], name: "Reddit", icon: "fa-brands fa-reddit", color: "#ff4500" },
    { hosts: ["steamcommunity.com", "steampowered.com"], name: "Steam", icon: "fa-brands fa-steam", color: "#c7d5e0" },
    { hosts: ["kick.com"], name: "Kick", glyph: "K", color: "#53fc18" },
    { hosts: ["linkedin.com"], name: "LinkedIn", icon: "fa-brands fa-linkedin", color: "#0a66c2" },
    { hosts: ["github.com"], name: "GitHub", icon: "fa-brands fa-github", color: "#ffffff" },
    { hosts: ["patreon.com"], name: "Patreon", icon: "fa-brands fa-patreon", color: "#ff424d" },
    { hosts: ["spotify.com"], name: "Spotify", icon: "fa-brands fa-spotify", color: "#1db954" },
    { hosts: ["wa.me", "whatsapp.com"], name: "WhatsApp", icon: "fa-brands fa-whatsapp", color: "#25d366" },
    { hosts: ["t.me", "telegram.me"], name: "Telegram", icon: "fa-brands fa-telegram", color: "#2aabee" },
    { hosts: ["iracing.com"], name: "iRacing", icon: "fa-solid fa-flag-checkered", color: "#0055ff" }
];

// Eingabe zu einem sicheren Link (nur http/https) machen – ohne „https://“ wird es ergänzt. Ungültig: null
function normalizeSocialUrl(input) {
    const value = String(input || "").trim();
    if (!value) return null;
    try {
        const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`);
        if (!["http:", "https:"].includes(url.protocol) || !url.hostname.includes(".") || url.href.length > 300) return null;
        return url.href;
    } catch (e) {
        return null;
    }
}

function socialPlatformOf(link) {
    let host = "";
    try { host = new URL(link).hostname.toLowerCase().replace(/^www\.|^m\./, ""); } catch (e) { /* kein gültiger Link */ }
    const platform = SOCIAL_PLATFORMS.find(p => p.hosts.some(h => host === h || host.endsWith(`.${h}`)));
    return platform || { name: "Webseite", icon: "fa-solid fa-globe", color: "#a0a5b1" };
}

// Logo der Plattform (Font Awesome bzw. Schriftzeichen, z. B. 𝕏)
function socialIconHtml(platform) {
    return platform.glyph
        ? `<span class="gsra-social-glyph">${platform.glyph}</span>`
        : `<i class="${platform.icon}"></i>`;
}

// Lesbare Kurzform eines Links, z. B. youtube.com/@kanal
function socialLinkLabel(link) {
    try {
        const url = new URL(link);
        const path = decodeURIComponent(url.pathname).replace(/\/+$/, "");
        return `${url.hostname.replace(/^www\./, "")}${path}`.slice(0, 60);
    } catch (e) {
        return String(link).slice(0, 60);
    }
}

// Social-Media-Links als Streifen mit dem Logo der Plattform (Profil im Messenger und im Marktplatz)
function renderSocialLinks(container, links) {
    container.replaceChildren();
    const valid = (Array.isArray(links) ? links : []).map(normalizeSocialUrl).filter(Boolean);
    container.style.display = valid.length ? "" : "none";
    valid.forEach(link => {
        const platform = socialPlatformOf(link);
        const a = document.createElement("a");
        a.className = "gsra-social-link";
        a.href = link;
        a.target = "_blank";
        a.rel = "noopener noreferrer nofollow";
        a.style.setProperty("--platform-color", platform.color);
        a.innerHTML = `<span class="gsra-social-icon">${socialIconHtml(platform)}</span><span class="gsra-social-text"><strong></strong><small></small></span><i class="fa-solid fa-arrow-up-right-from-square"></i>`;
        a.querySelector("strong").textContent = platform.name;
        a.querySelector("small").textContent = socialLinkLabel(link);
        container.appendChild(a);
    });
}

/* =========================================
   Auswahllisten im GSRA-Design
   Das <select> bleibt das echte Bedienelement (Formulare, Tastatur und Skripte funktionieren unverändert);
   ersetzt wird nur die aufklappende Liste des Browsers. Auf Touch-Geräten bleibt die Auswahl des Geräts,
   weil sie dort am besten bedienbar ist. Ab 13 Einträgen filtert Tippen die Liste (Wunsch 29.12.: Strecken finden).
   option.dataset.name/zahl: Name und Anzahl getrennt anzeigen.
========================================= */
(() => {
    const desktop = window.matchMedia("(hover: hover) and (pointer: fine)");
    let state = null; // { select, list, items: [{ el, option }], active, suche, feld, alt }
    const SUCHE_AB = 13;
    const flach = (text) => String(text).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

    const usable = (select) => select && desktop.matches && !select.multiple && !(select.size > 1) && !select.disabled;

    function close(focus = false) {
        if (!state) return;
        const { select, list } = state;
        state = null;
        list.remove();
        select.classList.remove("gsra-select-open");
        if (focus) select.focus({ preventScroll: true });
    }

    function setActive(index, scroll = true) {
        if (!state || !state.items.length) return;
        const next = Math.max(0, Math.min(state.items.length - 1, index));
        state.items.forEach((item, i) => item.el.classList.toggle("active", i === next));
        state.active = next;
        if (scroll) state.items[next].el.scrollIntoView({ block: "nearest" });
    }

    // Nächste wählbare Zeile in eine Richtung (deaktivierte werden übersprungen)
    function step(direction) {
        if (!state) return;
        let i = state.active;
        do { i += direction; } while (state.items[i] && (state.items[i].option.disabled || state.items[i].el.hidden));
        if (state.items[i]) setActive(i);
    }

    function choose(index) {
        if (!state) return;
        const item = state.items[index];
        if (!item || item.option.disabled || item.el.hidden) return;
        const select = state.select;
        const changed = select.value !== item.option.value || select.selectedIndex !== item.option.index;
        close(true);
        if (!changed) return;
        select.selectedIndex = item.option.index;
        select.dispatchEvent(new Event("input", { bubbles: true }));
        select.dispatchEvent(new Event("change", { bubbles: true }));
    }

    function place(select, list) {
        const rect = select.getBoundingClientRect();
        const gap = 6;
        const below = window.innerHeight - rect.bottom - gap - 8;
        const above = rect.top - gap - 8;
        const wanted = Math.min(340, list.scrollHeight + 2);
        const openUp = below < Math.min(wanted, 180) && above > below;
        const height = Math.max(120, Math.min(wanted, openUp ? above : below));
        list.style.maxHeight = `${height}px`;
        list.style.minWidth = `${Math.max(rect.width, 180)}px`;
        list.style.maxWidth = `${Math.min(440, document.documentElement.clientWidth - 16)}px`;
        const width = list.offsetWidth;
        list.style.left = `${Math.max(8, Math.min(rect.left, document.documentElement.clientWidth - width - 8))}px`;
        list.style.top = openUp ? `${rect.top - gap - Math.min(height, list.offsetHeight)}px` : `${rect.bottom + gap}px`;
        list.classList.toggle("up", openUp);
    }

    // Suchtext geändert: passende Zeilen zeigen, leere Gruppen ausblenden, ersten Treffer markieren
    function filtern(text) {
        if (!state?.feld) return;
        state.suche = text.slice(0, 40);
        const woerter = flach(state.suche).split(/\s+/).filter(Boolean);
        state.items.forEach(item => { item.el.hidden = !woerter.every(w => item.text.includes(w)); });
        state.list.querySelectorAll(".gsra-select-group").forEach(gruppe => {
            let zeile = gruppe.nextElementSibling;
            while (zeile && zeile.hidden && !zeile.classList.contains("gsra-select-group")) zeile = zeile.nextElementSibling;
            gruppe.hidden = !zeile || zeile.classList.contains("gsra-select-group");
        });
        const erster = state.items.findIndex(item => !item.el.hidden && !item.option.disabled);
        const wort = state.feld.querySelector("span");
        wort.textContent = state.suche || "Tippen zum Suchen";
        state.feld.classList.toggle("tippt", Boolean(state.suche));
        state.feld.classList.toggle("leer", erster < 0);
        state.active = -1;
        state.items.forEach(item => item.el.classList.remove("active"));
        if (erster >= 0) setActive(erster, false);
        state.list.scrollTop = 0;
    }

    function open(select) {
        close();
        const list = document.createElement("div");
        list.className = "gsra-select-list";
        list.setAttribute("role", "listbox");
        const items = [];
        const addOption = (option) => {
            if (option.hidden || option.style.display === "none") return;
            const el = document.createElement("div");
            el.className = "gsra-select-option";
            el.setAttribute("role", "option");
            el.setAttribute("aria-selected", String(option.selected));
            if (option.disabled) el.classList.add("disabled");
            if (option.selected) el.classList.add("selected");
            const label = document.createElement("span");
            label.textContent = option.dataset.name || option.label || option.textContent;
            el.appendChild(label);
            if (option.dataset.zahl) {
                const zahl = document.createElement("b");
                zahl.textContent = option.dataset.zahl;
                el.appendChild(zahl);
            }
            if (option.selected) el.insertAdjacentHTML("beforeend", '<i class="fa-solid fa-check"></i>');
            const index = items.length;
            el.addEventListener("mousemove", () => { if (state && state.active !== index && !option.disabled) setActive(index, false); });
            el.addEventListener("click", () => choose(index));
            list.appendChild(el);
            items.push({ el, option, text: flach(label.textContent) });
        };
        [...select.children].forEach(child => {
            if (child.tagName === "OPTGROUP") {
                const group = document.createElement("div");
                group.className = "gsra-select-group";
                group.textContent = child.label;
                list.appendChild(group);
                [...child.children].forEach(addOption);
            } else if (child.tagName === "OPTION") addOption(child);
        });
        if (!items.length) return;
        let feld = null;
        if (items.length >= SUCHE_AB) {
            feld = document.createElement("div");
            feld.className = "gsra-select-suche";
            feld.innerHTML = '<i class="fa-solid fa-magnifying-glass"></i><span aria-live="polite">Tippen zum Suchen</span>';
            list.prepend(feld);
        }
        // Klicks in der Liste lassen den Fokus auf dem Auswahlfeld
        list.addEventListener("mousedown", (e) => e.preventDefault());
        document.body.appendChild(list);
        state = { select, list, items, active: -1, suche: "", feld };
        select.classList.add("gsra-select-open");
        place(select, list);
        const selected = items.findIndex(item => item.option.selected);
        setActive(selected >= 0 ? selected : 0);
    }

    // Maus: die Liste des Browsers unterdrücken und die eigene zeigen
    document.addEventListener("mousedown", (e) => {
        const select = e.target instanceof Element ? e.target.closest("select") : null;
        if (state && !state.list.contains(e.target) && select !== state.select) close();
        if (!select || e.button !== 0 || !usable(select)) return;
        e.preventDefault();
        select.focus({ preventScroll: true });
        if (state && state.select === select) close();
        else open(select);
    }, true);

    // Tastatur: Leertaste, Alt+Pfeil und F4 öffnen; in der Liste Pfeile, Pos1/Ende, Enter, Escape und Tippen
    let typed = "";
    let typedTimer = null;
    document.addEventListener("keydown", (e) => {
        const select = document.activeElement;
        if (!(select instanceof HTMLSelectElement) || !usable(select)) return;
        const isOpen = state && state.select === select;
        if (!isOpen) {
            if (e.key === " " || e.key === "F4" || (e.altKey && (e.key === "ArrowDown" || e.key === "ArrowUp"))) {
                e.preventDefault();
                open(select);
            }
            return;
        }
        if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); close(true); }
        else if (e.key === "ArrowDown") { e.preventDefault(); step(1); }
        else if (e.key === "ArrowUp") { e.preventDefault(); step(-1); }
        else if (e.key === "Home") { e.preventDefault(); state.active = -1; step(1); }
        else if (e.key === "End") { e.preventDefault(); state.active = state.items.length; step(-1); }
        else if (state.feld && e.key === "Backspace") { e.preventDefault(); filtern(state.suche.slice(0, -1)); }
        else if (e.key === "Enter" || (e.key === " " && !state.suche)) { e.preventDefault(); choose(state.active); }
        else if (e.key === "Tab") choose(state.active);
        else if (state.feld && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); filtern(state.suche + e.key); }
        else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
            // Tippen springt zum ersten passenden Eintrag
            e.preventDefault();
            clearTimeout(typedTimer);
            typed += e.key.toLowerCase();
            typedTimer = setTimeout(() => { typed = ""; }, 700);
            const hit = state.items.findIndex(item => !item.option.disabled && item.el.textContent.trim().toLowerCase().startsWith(typed));
            if (hit >= 0) setActive(hit);
        }
    }, true);

    // Schließen, sobald sich darunter etwas bewegt oder das Feld den Fokus verliert
    window.addEventListener("scroll", (e) => { if (state && !(e.target instanceof Node && state.list.contains(e.target))) close(); }, true);
    window.addEventListener("resize", () => close());
    document.addEventListener("focusout", (e) => { if (state && e.target === state.select) setTimeout(() => { if (state && document.activeElement !== state.select) close(); }, 0); });
})();
