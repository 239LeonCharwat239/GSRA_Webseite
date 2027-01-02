/* =========================================
   GSRA - Messenger Logik (Vollständig & Korrigiert)
========================================= */

let currentUser = null;
// Für auth-nav.js (läuft auf jeder Seite): angemeldeter Messenger-Nutzer, sonst null
window.gsraMessengerUserId = () => currentUser?.id || null;
// Für die TypeScript-Module (src/chat-anhang.ts, src/kanaele.ts, src/chat-extras.ts): geöffneter Chat, Kanal und was sie auslösen
window.gsraMessenger = {
    context: () => ({ chatId: activeChatId, kanal: kanalJetzt(), thema: themaJetzt(), userId: currentUser?.id || null, istAdmin: isAdminUser, canPost: Boolean(activeChatId && messageInput && !messageInput.disabled) }),
    afterSend: (zeile) => { if (activeChatId) markChatAsRead(activeChatId); eigeneNachricht("INSERT", zeile); },
    eigeneNachricht: (zeile) => eigeneNachricht("INSERT", zeile),
    geaendert: (zeile) => eigeneNachricht("UPDATE", zeile),
    antwortAuf: () => replyingToId, // „Antworten“ gilt auch für Sticker (src/sticker.ts)
    antwortErledigt: () => cancelReplyBtn?.click(),
    // Entwürfe, Schreiben, Lesen und Ordnung (src/chat-ablage.ts, chat-schreiben.ts, chat-lesen.ts, chat-ordnung.ts)
    get entwuerfe() { return chatEntwuerfe; },
    ort: () => eingabeOrt,
    eingabe: () => eingabeJetzt(),
    eingabeSetzen: (entwurf) => { eingabeSetzen(entwurf); sendeknopfZeigen(); },
    eingabeErledigt: (ort) => eingabeErledigt(ort),
    bearbeiten: (msg) => bearbeitenStarten(msg),
    nachricht: (id) => messagesCacheMap.get(id),
    verlauf: () => messageWindow,
    alle: () => allChatsCache,
    chat: (id = activeChatId) => allChatsCache.find(c => c.id === id) || null,
    favorit: (id) => userFavorites.has(id),
    filter: () => currentFilter,
    laeuft: () => laufendeSendungen.has(ortJetzt()),
    lesestaende: () => (typeof chatReads === "undefined" ? [] : chatReads),
    kann079: () => allChatsCache.some(c => "kanal_stand" in c), // Kanäle, Anpinnen, Umfragen … (SQL 079)
    istForum: (id) => isOfficialForum(id),
    chatOeffnen: (id) => openChatById(id),
    istGruppe: (id) => { const c = allChatsCache.find(x => x.id === id); return Boolean(c && c.title !== null && c.user1_id === c.user2_id && !isOfficialForum(c.id)); },
    name: (id) => userNamesCache[id] || (id === currentUser?.id ? currentUsername : "") || "Fahrer",
    mitglieder: () => activeGroupMembers,
    darfLoeschen: () => darfModerieren(),
    /** Alle Chats, in die man weiterleiten kann – die zuletzt benutzten zuerst */
    chats: () => allChatsCache.filter(c => !isOfficialForum(c.id) || isAdminUser).map(c => {
        const direkt = c.user1_id !== c.user2_id, person = direkt ? (c.user1_id === currentUser.id ? c.user2_id : c.user1_id) : null;
        return { id: c.id, titel: istNotizen(c) ? NOTIZEN : direkt ? getChatAlias(c.id) || c.title || userNamesCache[person] || "Fahrer" : c.title, bild: direkt ? profileCache[person]?.avatar_url : c.image_url, icon: chatIconClass(c) };
    }),
    gruppeAuffrischen: () => {
        clearTimeout(gruppenUhr);
        gruppenUhr = setTimeout(() => { const c = allChatsCache.find(x => x.id === activeChatId); if (c && c.user1_id === c.user2_id && !isOfficialForum(c.id) && !istNotizen(c)) refreshGroupMembers(c); }, 400);
    },
    kanalVerlassen: () => { if (typeof gelesenMelden === "function") gelesenMelden(); exitMultiSelectMode(); },
    kanalGezeigt: async () => {
        const c = allChatsCache.find(x => x.id === activeChatId);
        renderGeneration++; // ein noch laufender Aufbau des vorigen Kanals hört sofort auf
        if (chatMessages) chatMessages.innerHTML = "";
        if (c) gruppenEingabeZeigen(c);
        markChatAsRead(activeChatId);
        renderChatsList();
        await loadChatMessages(activeChatId);
    },
    kanaeleVerwalten: (seite) => {
        const c = allChatsCache.find(x => x.id === activeChatId);
        if (c) window.gsraGruppen?.einstellungenOeffnen(c, () => activeGroupMembers, () => refreshGroupMembers(c), seite);
    }
};
let gruppenUhr = null;
let currentUsername = "";
let activeChatId = null;
let messageSubscription = null;   // Live im geöffneten offiziellen Forum: Reaktionen und Änderungen
let globalListenerChannel = null; // Live in allen eigenen Chats: neue und geänderte Nachrichten
let neueChatsKanal = null;        // Live: neue Chats und Gruppen (SQL 076)
let gehoerteChats = "";           // für diese Chats gilt der Kanal gerade
const alteKanaele = new Set();    // enden, sobald die neue Verbindung steht
let allChatsCache = [];
let currentFilter = 'all';
let userFavorites = new Set();
let isAdminUser = false;
let userNamesCache = {};
let officialForumChatId = null;
let isRendering = false;

let replyingToId = null;
let editingMessageId = null;
let isMultiSelectMode = false;
let selectedMessageIds = new Set();
let messagesCacheMap = new Map();

// Gruppen können Kanäle haben (SQL 079, src/kanaele.ts). „Ort“ = Chat oder „Chat/Kanal“; der Hauptkanal ist der Chat selbst.
const kanalJetzt = () => window.gsraKanaele?.aktiv(activeChatId) || null;
const ortVon = (chatId, kanal) => (kanal ? `${chatId}/${kanal}` : chatId || "");
const themaJetzt = () => window.gsraThemen?.aktiv(activeChatId) || null; // Unterhaltung zu einer einzelnen Nachricht (SQL 093, src/chat-themen.ts)
const ortJetzt = () => ortVon(activeChatId, themaJetzt() || kanalJetzt());
// Was der Verlauf gerade zeigt: Hat die Gruppe Kanäle, zeigt „Allgemein“ nur noch, was keinem Kanal gehört
const sichtJetzt = () => `${ortJetzt()}${window.gsraKanaele?.hatKanaele(activeChatId) ? "#" : ""}`;
const nurDieserKanal = (abfrage, chatId) => (window.gsraKanaele ? window.gsraKanaele.filter(abfrage, chatId) : abfrage);

// Das Eingabefeld gehört immer zu genau einem Ort (Fund 22.12.2026: Beim Chatwechsel während des Hochladens landete die
// Nachricht im falschen Chat). Beim Wechsel wird Angefangenes gemerkt.
let eingabeOrt = null;
// Auf dem Gerät und für die anderen eigenen Geräte sichert es src/chat-ablage.ts.
/** @type {Map<string, { text: string, antwort?: string | null, autor?: string, zitat?: string, bearbeitet?: string | null, vorher?: string, dateien?: File[] }>} */
const chatEntwuerfe = new Map();
let textVorBearbeiten = ""; // stand schon im Feld, als „Bearbeiten“ gewählt wurde – kommt danach zurück
/** Laufende Sendungen je Ort: Fortschritt als Text („40%“) oder "" @type {Map<string, string>} */
const laufendeSendungen = new Map();

let viewerItems = [];
let viewerIndex = 0;

let selectedMediaFiles = [];
let mediaPickedAt = 0;
let chatMediaItems = [];
let viewerThumbObserver = null;

// Gruppen: Mitglieder des geöffneten Chats und deine Rolle darin ("admin" = Gruppenadmin, "member", null = kein Mitglied)
let activeGroupMembers = [];
let activeGroupRole = null;

// Suche „Suchen oder neuen Chat beginnen“: gefundene GSRA-Mitglieder, mit denen du noch nicht chattest
let peopleSearchResults = [];
let peopleSearchTimer = null;

// Freunde, Blockierungen, „Für mich gelöscht“, Verwarnungen und Profile (Funktionen dazu in messenger-social.js).
// socialReady ist true, sobald die Datenbank-Erweiterung dafür eingerichtet ist.
let socialReady = false;
let blockedUserIds = new Set();
let friendshipRows = [];
let hiddenMessageIds = new Set();
let openWarnings = [];
let profileCache = {};
let publicGroupResults = [];
const ADMIN_DELETED_TEXT = "Diese Nachricht wurde von einem Gruppenadmin gelöscht";
const OFFIZIELLES_FORUM = "GSRA Official / Community Forum";
const DELETED_TEXTS = ["Du hast diese Nachricht gelöscht", "Diese Nachricht wurde gelöscht", ADMIN_DELETED_TEXT];

// Emoji-Auswahl auf Deutsch (Suche, Kategorien)
const EMOJI_DATA_SOURCE_DE = "https://cdn.jsdelivr.net/npm/emoji-picker-element-data@1.8.0/de/cldr/data.json";

// Persönliche Willkommensnachricht im offiziellen Forum: Sie wird nur im Browser des jeweiligen Mitglieds
// erzeugt (nicht in der Datenbank gespeichert) und ist deshalb ausschließlich für dieses Mitglied sichtbar.
const WELCOME_MESSAGE_ID = "gsra-welcome";
const WELCOME_PREVIEW_TEXT = "Willkommen in der Global Simracing Alliance (GSRA)!";
const WELCOME_MESSAGE_HTML = `
    <div class="wa-welcome-title">Willkommen in der Global Simracing Alliance (GSRA)!</div>
    <div class="wa-welcome-block">Hallo Simracer! Schön, dass du Teil der Global Simracing Alliance bist – der Plattform von Simracern für Simracer. Dieser offizielle Kanal dient als zentrale Anlaufstelle für wichtige Ankündigungen, Plattform-Updates, Reglement-Änderungen und Event-Benachrichtigungen rund um die GSRA.</div>
    <div class="wa-welcome-block"><strong>Was dich erwartet:</strong></div>
    <ul>
        <li><strong>Marktplatz:</strong> Hardware-Equipment sicher kaufen und verkaufen.</li>
        <li><strong>Setups &amp; Telemetrie:</strong> Fahrzeugeinstellungen für iRacing und Co. teilen und optimieren.</li>
        <li><strong>Rennkalender:</strong> Alle offiziellen Events und Community-Rennen auf einen Blick.</li>
        <li><strong>Messenger &amp; Foren:</strong> Direkter Austausch mit der Community.</li>
    </ul>
    <div class="wa-welcome-block"><strong>Hinweis:</strong> Dieser Kanal ist für offizielle Mitteilungen reserviert; für den normalen Austausch stehen dir deine privaten Chats und Foren zur Verfügung.</div>
    <div>Wir wünschen dir maximale Pace und viel Spaß!</div>
    <div>United by Speed. Driven Globally. Dein GSRA-Team.</div>
`;

function escapeHtml(str) {
    if (!str) return "";
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// Einzeilig und ohne Formatzeichen (*fett*, ||verdeckt|| …) für Zitate und die Chatliste
function sanitizeQuoteText(text) {
    if (!text) return "";
    if (window.gsraOhneFormat) return window.gsraOhneFormat(text);
    return text.replace(/\s+/g, ' ').trim();
}

function formatCount(num) {
    if (num >= 1000000) {
        return (num / 1000000).toFixed(1).replace('.', ',') + " Mio.";
    }
    if (num >= 1000) {
        return (num / 1000).toFixed(1).replace('.', ',') + " Tsd.";
    }
    return num.toString();
}

function isVideoUrl(url) {
    return /\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(url);
}

function formatDuration(seconds) {
    const total = Math.round(seconds);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

// Das offizielle Forum darf nie umbenannt oder gelöscht werden – auch nicht, falls es doppelt (mit anderer ID) existiert
// Notizen: der Chat mit sich selbst (SQL 085). Gruppen haben immer einen Titel, dieser Chat nie.
const NOTIZEN = "Notizen";
const istNotizen = (chat) => Boolean(chat && chat.title === null && chat.user1_id === chat.user2_id);
const istOffiziellesForum = (chat) => chat.title === OFFIZIELLES_FORUM && chat.user1_id === chat.user2_id;
function isOfficialForum(chatId) {
    const chat = allChatsCache.find(c => c.id === chatId);
    return chatId === officialForumChatId || Boolean(chat && istOffiziellesForum(chat));
}

// Symbol eines Chats ohne Bild: offizielles Forum = rotes Megafon, öffentliches Forum = gelbes Megafon, Gruppe = drei Personen
function chatIconClass(chat) {
    if (!chat) return "fa-users";
    if (isOfficialForum(chat.id)) return "fa-bullhorn icon-official";
    if (istNotizen(chat)) return "fa-note-sticky icon-notizen";
    if (chat.user1_id !== chat.user2_id) return "fa-user";
    return chat.is_public ? "fa-bullhorn icon-public" : "fa-users";
}

// Eigener Name für Direktchats: nur für dich sichtbar und nur im Browser gespeichert. In der Datenbank kennzeichnet
// ein Titel Foren/Gruppen, und Chats mit Titel sind für alle lesbar – ein Direktchat mit Titel wäre nicht mehr privat.
function getChatAlias(chatId) {
    if (!currentUser?.id || !chatId) return null;
    return localStorage.getItem(`gsra_chat_name_${currentUser.id}_${chatId}`);
}

function setChatAlias(chatId, name) {
    if (!currentUser?.id || !chatId) return;
    localStorage.setItem(`gsra_chat_name_${currentUser.id}_${chatId}`, name);
}

const chatsList = document.getElementById("chatsList");
const chatTitleText = document.getElementById("chatTitleText");
const chatMessages = document.getElementById("chatMessages");
const messageInput = document.getElementById("messageInput");
const sendBtn = document.getElementById("sendBtn");
const chatForm = /** @type {HTMLFormElement} */ (document.getElementById("chatForm"));
const chatActions = document.getElementById("chatActions");
const editChatTitleBtn = document.getElementById("editChatTitleBtn");
const deleteChatBtn = document.getElementById("deleteChatBtn");
const blockUserBtn = document.getElementById("blockUserBtn");
const addMemberBtn = document.getElementById("addMemberBtn");
const imageUploadInput = document.getElementById("imageUploadInput");
const emojiToggleBtn = document.getElementById("emojiToggleBtn");
const emojiPickerWrapper = document.getElementById("emojiPickerWrapper");
const imagePreviewContainer = document.getElementById("imagePreviewContainer");
const previewThumbsList = document.getElementById("previewThumbsList");
const imagePreviewName = document.getElementById("imagePreviewName");
const removeImageBtn = document.getElementById("removeImageBtn");
const imageModal = document.getElementById("imageModal");
const modalImageFull = document.getElementById("modalImageFull");
const modalVideoFull = /** @type {HTMLVideoElement} */ (document.getElementById("modalVideoFull"));
const closeImageModal = document.getElementById("closeImageModal");
const viewerStage = document.getElementById("viewerStage");
const viewerPrevBtn = document.getElementById("viewerPrevBtn");
const viewerNextBtn = document.getElementById("viewerNextBtn");
const viewerThumbs = document.getElementById("viewerThumbs");
const viewerCounter = document.getElementById("viewerCounter");
const viewerSenderName = document.getElementById("viewerSenderName");
const viewerSenderTime = document.getElementById("viewerSenderTime");
const viewerDownloadBtn = document.getElementById("viewerDownloadBtn");
const waWelcomeScreen = document.getElementById("waWelcomeScreen");
const waChatActivePane = document.getElementById("waChatActivePane");
const chatSearchInput = document.getElementById("chatSearchInput");
const tileInvite = document.getElementById("tileInvite");
const tileAddFriend = document.getElementById("tileAddFriend");
const tileForum = document.getElementById("tileForum");
const newChatPlusBtn = document.getElementById("newChatPlusBtn");
const sidebarMenuBtn = document.getElementById("sidebarMenuBtn");
const sidebarMenu = document.getElementById("sidebarMenu");
const newChatPanel = document.getElementById("newChatPanel");
const newChatSearchInput = document.getElementById("newChatSearchInput");
const newChatList = document.getElementById("newChatList");
const closeNewChatPanelBtn = document.getElementById("closeNewChatPanel");
const chatHeaderInfo = document.getElementById("chatHeaderInfo");
const chatHeaderAvatar = document.getElementById("chatHeaderAvatar");
const chatSubtitleText = document.getElementById("chatSubtitleText");
const chatInfoPanel = document.getElementById("chatInfoPanel");
const chatInfoHeading = document.getElementById("chatInfoHeading");
const chatInfoBody = document.getElementById("chatInfoBody");
const closeChatInfoBtn = document.getElementById("closeChatInfoBtn");

const replyPreviewBanner = document.getElementById("replyPreviewBanner");
const replyBannerAuthor = document.getElementById("replyBannerAuthor");
const replyBannerText = document.getElementById("replyBannerText");
const cancelReplyBtn = document.getElementById("cancelReplyBtn");

let editPreviewBanner = document.getElementById("editPreviewBanner");
if (!editPreviewBanner && chatForm) {
    editPreviewBanner = document.createElement("div");
    editPreviewBanner.id = "editPreviewBanner";
    editPreviewBanner.style.cssText = "display: none; background: #202c33; border-left: 4px solid var(--gsra-blue); padding: 8px 14px; align-items: center; justify-content: space-between; font-size: 13px; color: #fff; margin-bottom: 8px; border-radius: 4px; width: 100%; box-sizing: border-box;";
    editPreviewBanner.innerHTML = `
        <div style="display: flex; flex-direction: column; overflow: hidden; max-width: calc(100% - 30px);">
            <span style="font-weight: bold; color: var(--gsra-blue-light); font-size: 11px; text-transform: uppercase;">Nachricht bearbeiten</span>
            <span id="editBannerText" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--text-muted); font-size: 12px;"></span>
        </div>
        <button type="button" id="cancelEditBtn" class="gsra-kreuz" title="Bearbeiten abbrechen"><i class="fa-solid fa-xmark"></i></button>
    `;
    chatForm.parentNode.insertBefore(editPreviewBanner, chatForm);

    document.getElementById("cancelEditBtn").addEventListener("click", () => {
        editingMessageId = null;
        editPreviewBanner.style.display = "none";
        if (messageInput) {
            messageInput.value = textVorBearbeiten;
            feldhoehe();
            messageInput.focus();
            messageInput.dispatchEvent(new Event("input", { bubbles: true }));
        }
        textVorBearbeiten = "";
    });
}

let multiDeleteBar = document.getElementById("multiDeleteBar");
if (!multiDeleteBar && chatForm) {
    multiDeleteBar = document.createElement("div");
    multiDeleteBar.id = "multiDeleteBar";
    multiDeleteBar.style.cssText = "display: none; background: #202c33; border-top: 1px solid var(--border-subtle); padding: 12px 20px; align-items: center; justify-content: space-between; font-size: 14px; color: #fff; flex-shrink: 0;";
    multiDeleteBar.innerHTML = `
        <span id="multiDeleteCount" style="font-weight: bold; color: var(--gelb-schrift);">0 ausgewählt</span>
        <div style="display: flex; gap: 12px; align-items: center;">
            <button type="button" id="executeMultiDeleteBtn" class="btn-delete" style="padding: 6px 14px;"><i class="fa-solid fa-trash"></i> Ausgewählte löschen</button>
            <button type="button" id="cancelMultiDeleteBtn" class="gsra-kreuz" title="Abbrechen"><i class="fa-solid fa-xmark"></i></button>
        </div>
    `;
    chatForm.parentNode.insertBefore(multiDeleteBar, chatForm);

    document.getElementById("cancelMultiDeleteBtn").addEventListener("click", () => {
        exitMultiSelectMode();
    });

    document.getElementById("executeMultiDeleteBtn").addEventListener("click", async () => {
        if (selectedMessageIds.size === 0) return;
        // Eigene Nachrichten: für alle oder nur für mich löschen (wie bei WhatsApp)
        const choice = await showDialog({
            icon: "fa-trash",
            title: "Nachrichten löschen?",
            message: selectedMessageIds.size === 1 ? "Wie möchtest du die ausgewählte Nachricht löschen?" : `Wie möchtest du die ${selectedMessageIds.size} ausgewählten Nachrichten löschen?`,
            choices: socialReady
                ? [{ value: "all", text: "Für alle löschen", danger: true }, { value: "me", text: "Für mich löschen" }]
                : [{ value: "all", text: "Löschen", danger: true }],
            cancelText: "Abbrechen",
            danger: true
        });
        if (choice !== "me" && choice !== "all") return;
        const ids = [...selectedMessageIds];
        exitMultiSelectMode();
        // Ein paar Sekunden lang rückgängig zu machen (src/chat-lesen.ts), dann erst wird gelöscht
        if (window.gsraLesen) window.gsraLesen.loeschen(ids, choice);
        else await nachrichtenLoeschen(ids, choice);
    });
}

// Eigene Nachrichten löschen: „all“ = für alle, „me“ = nur für mich ausblenden
async function nachrichtenLoeschen(ids, fuer) {
    const supabase = window.supabaseClient || window.supabase;
    if (!supabase || !ids.length) return;
    if (fuer === "me") return hideMessagesForMe(ids);
    let nichtGeloescht = 0;
    for (const msgId of ids) {
        const changes = {
            text: "Du hast diese Nachricht gelöscht",
            image_url: null,
            reply_to: null,
            is_edited: false,
            reactions: {}
        };
        // Sprachnachrichten: Audiodatei und Transkript ebenfalls entfernen
        if (messagesCacheMap.get(msgId)?.audio_url) Object.assign(changes, { audio_url: null, transcript: null, voice_duration: null, voice_waveform: null });
        const { data: geleert, error } = await supabase.from("messages").update(changes).eq("id", msgId).select("*");
        if (error || !geleert?.length) nichtGeloescht++; else eigeneNachricht("UPDATE", geleert[0]);
    }
    if (nichtGeloescht) showToast(nichtGeloescht === 1 ? "Eine Nachricht konnte nicht gelöscht werden." : `${nichtGeloescht} Nachrichten konnten nicht gelöscht werden.`, "error");
}

function exitMultiSelectMode() {
    isMultiSelectMode = false;
    selectedMessageIds.clear();
    document.body.classList.remove("multi-select-active");
    if (multiDeleteBar) multiDeleteBar.style.display = "none";
    document.querySelectorAll(".message-bubble").forEach(b => {
        b.classList.remove("selection-mode", "selected-bubble");
        const cb = b.querySelector(".msg-selection-checkbox");
        if (cb) cb.innerHTML = "";
    });
}

function updateMultiDeleteCount() {
    const countSpan = document.getElementById("multiDeleteCount");
    if (countSpan) {
        countSpan.innerText = `${selectedMessageIds.size} ausgewählt`;
    }
}

document.addEventListener("DOMContentLoaded", async () => {
    const supabase = window.supabaseClient || window.supabase;
    if (!supabase) return;

    const { data: { session } } = await supabase.auth.getSession();
    currentUser = session?.user || null;

    if (!currentUser || !currentUser.id) {
        if (chatsList) chatsList.innerHTML = `<p style="padding: 15px; font-size: 13px; color: var(--text-muted);">Bitte logge dich ein.</p>`;
        if (typeof showLoginRequired === "function") showLoginRequired();
        return;
    }

    allChatsCache = [];
    activeChatId = null;
    window.gsraAblage?.start(currentUser.id); // Entwürfe vom Gerät sofort, der Rest folgt in einer Antwort
    // Was nicht voneinander abhängt, lädt gleichzeitig
    [currentUsername] = await Promise.all([fetchUserName(currentUser.id), loadFavorites(), typeof loadSocialState === "function" ? loadSocialState() : null]);
    isAdminUser = profileCache[currentUser.id]?.role === "admin";
    await loadUserChats();
    await checkUrlParameters();
    if (typeof initSocialFeatures === "function") initSocialFeatures();
    if (typeof initStatusFeatures === "function") initStatusFeatures();

    document.querySelectorAll(".wa-pill").forEach(pill => pill.addEventListener("click", () => filterSetzen(pill.getAttribute("data-filter"))));

    if (chatSearchInput) {
        chatSearchInput.addEventListener("input", () => {
            renderChatsList();
            // Zusätzlich GSRA-Mitglieder suchen (kurz verzögert, damit nicht bei jedem Tastendruck gesucht wird)
            clearTimeout(peopleSearchTimer);
            peopleSearchTimer = setTimeout(updatePeopleSearch, 250);
        });
    }

    if (cancelReplyBtn) {
        cancelReplyBtn.addEventListener("click", () => {
            replyingToId = null;
            if (replyPreviewBanner) replyPreviewBanner.style.display = "none";
        });
    }

    if (messageInput) {
        messageInput.addEventListener("input", feldhoehe);

        messageInput.addEventListener("keydown", (e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
                if (!e.ctrlKey && !e.metaKey && window.gsraOrdnung?.aussehen().enter === false) return; // Einstellung: Strg + Enter sendet
                e.preventDefault();
                if (chatForm) chatForm.requestSubmit();
            }
        });
    }

    // „+“ öffnet wie bei WhatsApp „Neuer Chat“: Neue Gruppe, deine Kontakte und die Namenssuche über alle GSRA-Mitglieder
    if (newChatPlusBtn) newChatPlusBtn.addEventListener("click", openNewChatPanel);
    if (tileAddFriend) tileAddFriend.addEventListener("click", openNewChatPanel);
    if (closeNewChatPanelBtn) closeNewChatPanelBtn.addEventListener("click", hideNewChatPanel);
    if (newChatSearchInput) {
        let newChatSearchTimer = null;
        newChatSearchInput.addEventListener("input", () => {
            clearTimeout(newChatSearchTimer);
            newChatSearchTimer = setTimeout(renderNewChatPanel, 200);
        });
        newChatSearchInput.addEventListener("keydown", (e) => {
            if (e.key === "Escape") hideNewChatPanel();
        });
    }

    if (tileInvite) tileInvite.addEventListener("click", inviteFriend);

    // ⋮-Menü der Chatliste
    if (sidebarMenuBtn && sidebarMenu) {
        sidebarMenuBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            const open = !sidebarMenu.classList.contains("open"), neu = Boolean(window.gsraOrdnung?.kannNotizen()); // ab SQL 085
            sidebarMenu.querySelectorAll('[data-action="notes"], [data-action="saved"]').forEach(b => { b.hidden = !neu; });
            sidebarMenu.classList.toggle("open", open);
            sidebarMenuBtn.classList.toggle("active", open);
        });
        sidebarMenu.addEventListener("click", (e) => {
            const action = e.target.closest("button")?.dataset.action;
            if (action === "new-group") createNewGroup();
            else if (action === "notes") window.gsraOrdnung?.notizenOeffnen();
            else if (action === "saved") window.gsraLesen?.sammlung();
            else if (action === "settings") window.gsraOrdnung?.einstellungen();
            else if (action === "read-all") {
                const offen = allChatsCache.filter(c => c.unread).map(c => c.id);
                if (window.gsraMessenger.kann079()) window.gsraKanaele?.alleGelesen();
                allChatsCache.forEach(c => { if (c.erwaehnt) c.erwaehnt = false; });
                offen.forEach(id => markChatAsRead(id));
                if (offen.length) chatsGelesenMelden(offen);
                renderChatsList();
                showToast("Alle Chats wurden als gelesen markiert.", "success");
            }
            else if (action === "invite") inviteFriend();
            else if (action === "requests") openFriendRequestsPanel();
            else if (action === "forums") openForumDirectory();
            else if (action === "game") openGameStatusDialog();
            else if (action === "logout") document.getElementById("logoutBtn")?.click();
        });
    }

    // Offene Menüs schließen, sobald woanders hingeklickt wird
    document.addEventListener("click", () => {
        if (sidebarMenu) sidebarMenu.classList.remove("open");
        if (sidebarMenuBtn) sidebarMenuBtn.classList.remove("active");
        document.querySelectorAll(".wa-member-row .wa-menu.open").forEach(m => m.classList.remove("open"));
    });

    // Klick auf die Kopfzeile des Chats öffnet die Gruppen- bzw. Kontaktinfo
    if (chatHeaderInfo) mitTaste(chatHeaderInfo).addEventListener("click", openChatInfo);
    if (closeChatInfoBtn) closeChatInfoBtn.addEventListener("click", closeChatInfo);

    if (tileForum) {
        tileForum.addEventListener("click", () => {
            if (officialForumChatId) {
                activeChatId = officialForumChatId;
                markChatAsRead(activeChatId);
                if (waWelcomeScreen) waWelcomeScreen.style.display = "none";
                if (waChatActivePane) waChatActivePane.style.display = "flex";
                renderChatsList();
                openForumChat(allChatsCache.find(c => c.id === officialForumChatId));
            }
        });
    }

    if (addMemberBtn) {
        addMemberBtn.addEventListener("click", () => {
            if (!currentUser?.id || !activeChatId) return;

            // Mitglieder dürfen nur zu einem Forum / einer Gruppe (title gesetzt) hinzugefügt werden
            const activeChatObj = allChatsCache.find(c => c.id === activeChatId);
            if (!activeChatObj || activeChatObj.title === null || activeChatObj.title === undefined || activeChatObj.user1_id !== activeChatObj.user2_id) {
                showToast("Mitglieder können nur zu einem Forum / einer Gruppe hinzugefügt werden.", "error");
                return;
            }
            openMemberPicker(activeChatObj);
        });
    }

    if (emojiToggleBtn && emojiPickerWrapper) {
        emojiToggleBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            const isVisible = emojiPickerWrapper.style.display === "block";
            emojiPickerWrapper.style.display = isVisible ? "none" : "block";
        });

        document.addEventListener("click", (e) => {
            if (!emojiPickerWrapper.contains(/** @type {Node} */ (e.target)) && e.target !== emojiToggleBtn) {
                emojiPickerWrapper.style.display = "none";
            }
        });

        const picker = emojiPickerWrapper.querySelector("emoji-picker");
        if (picker) {
            picker.addEventListener("emoji-click", (event) => {
                if (messageInput) {
                    messageInput.value += event.detail.unicode;
                    messageInput.focus();
                    messageInput.dispatchEvent(new Event('input'));
                }
            });
        }
    }

    if (imageUploadInput) {
        imageUploadInput.addEventListener("change", () => addMediaFiles(Array.from(imageUploadInput.files)));
    }

    // Schutz vor versehentlichem Senden: Klicks mit gedrückter Strg-/Umschalt-Taste (z. B. Mehrfachauswahl, wenn sich der
    // Dateidialog vorzeitig schließt und der nächste Klick auf "Senden" landet) und Klicks direkt nach der Dateiauswahl senden nicht
    if (sendBtn) {
        sendBtn.addEventListener("click", (e) => {
            if (e.ctrlKey || e.metaKey || e.shiftKey || Date.now() - mediaPickedAt < 1000) e.preventDefault();
        });
    }

    // Handy: Chatliste und geöffneter Chat wechseln sich ab (siehe style.css, bis 850 px Breite)
    const waContainer = document.querySelector(".wa-container");
    if (waContainer && waChatActivePane) {
        const syncMobileView = () => waContainer.classList.toggle("chat-open", waChatActivePane.style.display !== "none");
        new MutationObserver(syncMobileView).observe(waChatActivePane, { attributes: true, attributeFilter: ["style"] });
        syncMobileView();
    }
    const chatBackBtn = document.getElementById("chatBackBtn");
    if (chatBackBtn) {
        chatBackBtn.addEventListener("click", () => {
            closeChatInfo();
            activeChatId = null;
            if (waWelcomeScreen) waWelcomeScreen.style.display = "flex";
            if (waChatActivePane) waChatActivePane.style.display = "none";
        });
    }

    // Fotos & Videos per Drag & Drop in den geöffneten Chat ziehen
    const isFileDrag = (e) => Array.from(e.dataTransfer?.types || []).includes("Files");
    if (waChatActivePane) {
        let dragHideTimer = null;
        waChatActivePane.addEventListener("dragover", (e) => {
            if (!isFileDrag(e) || (messageInput && messageInput.disabled)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
            waChatActivePane.classList.add("drag-active");
            clearTimeout(dragHideTimer);
            dragHideTimer = setTimeout(() => waChatActivePane.classList.remove("drag-active"), 250);
        });
        waChatActivePane.addEventListener("drop", (e) => {
            if (!isFileDrag(e)) return;
            e.preventDefault();
            clearTimeout(dragHideTimer);
            waChatActivePane.classList.remove("drag-active");
            if (!(messageInput && messageInput.disabled)) addMediaFiles(Array.from(e.dataTransfer.files));
        });
    }
    // Neben dem Chat abgelegte Dateien nicht im Browser öffnen
    window.addEventListener("dragover", (e) => {
        if (!isFileDrag(e)) return;
        e.preventDefault();
        if (!waChatActivePane || !waChatActivePane.contains(/** @type {Node} */ (e.target)) ||(messageInput && messageInput.disabled)) e.dataTransfer.dropEffect = "none";
    });
    window.addEventListener("drop", (e) => {
        if (isFileDrag(e)) e.preventDefault();
    });

    if (removeImageBtn) {
        removeImageBtn.addEventListener("click", () => {
            if (imageUploadInput) imageUploadInput.value = "";
            if (previewThumbsList) previewThumbsList.innerHTML = "";
            if (imagePreviewContainer) imagePreviewContainer.style.display = "none";
        });
    }

    if (closeImageModal && imageModal) {
        closeImageModal.addEventListener("click", closeMediaViewer);
        imageModal.addEventListener("click", (e) => {
            if (e.target === imageModal || e.target === viewerStage) closeMediaViewer();
        });
        if (viewerPrevBtn) viewerPrevBtn.addEventListener("click", () => showViewerItem(viewerIndex - 1));
        if (viewerNextBtn) viewerNextBtn.addEventListener("click", () => showViewerItem(viewerIndex + 1));

        // Tastatur: ← / → blättern, Esc schließt (im fokussierten Video bleiben die Pfeiltasten zum Spulen)
        document.addEventListener("keydown", (e) => {
            if (imageModal.style.display !== "flex") return;
            if (e.key === "Escape") closeMediaViewer();
            else if (e.key === "Tab") {
                const ziele = [...imageModal.querySelectorAll("a[href], button, video, [tabindex='0']")].filter(z => /** @type {HTMLElement} */ (z).offsetParent && getComputedStyle(z).visibility !== "hidden"), i = ziele.indexOf(document.activeElement);
                if (i < 0 || (e.shiftKey ? i === 0 : i === ziele.length - 1)) { e.preventDefault(); /** @type {HTMLElement} */ (ziele.at(e.shiftKey ? -1 : 0))?.focus(); }
            }
            else if (e.target === modalVideoFull) return;
            else if (e.key === "ArrowLeft") showViewerItem(viewerIndex - 1);
            else if (e.key === "ArrowRight") showViewerItem(viewerIndex + 1);
        });

        // Wischen auf Touch-Geräten
        let touchStartX = null;
        if (viewerStage) {
            viewerStage.addEventListener("touchstart", (e) => { touchStartX = e.touches[0].clientX; }, { passive: true });
            viewerStage.addEventListener("touchend", (e) => {
                if (touchStartX === null) return;
                const deltaX = e.changedTouches[0].clientX - touchStartX;
                touchStartX = null;
                if (Math.abs(deltaX) > 50) showViewerItem(viewerIndex + (deltaX < 0 ? 1 : -1));
            });
        }

        // Bild-im-Bild-Fenster geschlossen, während der Betrachter zu ist: Video stoppen (kein unsichtbarer Ton)
        if (modalVideoFull) {
            modalVideoFull.addEventListener("leavepictureinpicture", () => {
                if (imageModal.style.display !== "flex") stopViewerVideo();
            });
        }
    }
});

// Medien-Betrachter im WhatsApp-Stil: blättert durch alle Fotos & Videos des Chats.
// Die Medien der angeklickten Nachricht sind hervorgehoben, alle anderen ausgegraut.
/** @type {any} */
let viewerDavor = null; // was vor dem Öffnen den Fokus hatte
function openMediaViewer(items, startIndex) {
    if (!imageModal) return;
    viewerItems = items;

    if (viewerThumbs) {
        viewerThumbs.innerHTML = "";
        viewerThumbs.style.display = items.length > 1 ? "flex" : "none";

        // Miniaturen erst laden, wenn sie in der Leiste sichtbar werden (ein Chat kann hunderte Medien enthalten)
        if (viewerThumbObserver) viewerThumbObserver.disconnect();
        viewerThumbObserver = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (!entry.isIntersecting) return;
                const media = entry.target.firstElementChild;
                if (media && media.dataset.src) {
                    media.src = media.dataset.src;
                    delete media.dataset.src;
                }
                viewerThumbObserver.unobserve(entry.target);
            });
        }, { root: viewerThumbs, rootMargin: "0px 300px" });

        items.forEach((item, idx) => {
            const thumb = document.createElement("div");
            thumb.className = "wa-viewer-thumb";
            if (item.thumb) {
                // Vorschaubild statt Original: Die Leiste lädt nur wenige Kilobyte pro Medium
                const img = document.createElement("img");
                img.dataset.src = item.thumb;
                img.alt = `Medium ${idx + 1}`;
                thumb.appendChild(img);
                if (item.video ?? isVideoUrl(item.url)) thumb.insertAdjacentHTML("beforeend", '<i class="fa-solid fa-play"></i>');
            } else if (item.video ?? isVideoUrl(item.url)) {
                const vid = document.createElement("video");
                vid.dataset.src = `${item.url}#t=0.1`;
                vid.preload = "metadata";
                vid.muted = true;
                thumb.appendChild(vid);
                thumb.insertAdjacentHTML("beforeend", '<i class="fa-solid fa-play"></i>');
            } else {
                const img = document.createElement("img");
                img.dataset.src = item.url;
                img.alt = `Medium ${idx + 1}`;
                thumb.appendChild(img);
            }
            mitTaste(thumb, "button", `Medium ${idx + 1} zeigen`).addEventListener("click", () => showViewerItem(idx));
            viewerThumbs.appendChild(thumb);
            viewerThumbObserver.observe(thumb);
        });
    }

    viewerDavor = document.activeElement;
    document.body.style.overflow = "hidden";
    imageModal.style.display = "flex";
    closeImageModal?.focus({ preventScroll: true });
    showViewerItem(startIndex);
}

function showViewerItem(index) {
    if (index < 0 || index >= viewerItems.length) return;
    viewerIndex = index;
    const item = viewerItems[index];

    // Absender und Zeitpunkt der Nachricht, zu der das aktuelle Medium gehört
    if (viewerSenderName) viewerSenderName.innerText = item.sender;
    if (viewerSenderTime) {
        const dateStr = item.date.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
        const timeStr = item.date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        viewerSenderTime.innerText = `${dateStr} um ${timeStr}`;
    }
    if (viewerCounter) viewerCounter.innerText = item.albumSize > 1 ? `${item.albumIndex + 1} von ${item.albumSize}` : "";
    if (viewerPrevBtn) viewerPrevBtn.style.visibility = index > 0 ? "visible" : "hidden";
    if (viewerNextBtn) viewerNextBtn.style.visibility = index < viewerItems.length - 1 ? "visible" : "hidden";

    if (viewerThumbs) {
        Array.from(viewerThumbs.children).forEach((thumb, i) => {
            thumb.classList.toggle("active", i === index);
            thumb.classList.toggle("other-album", viewerItems[i].msgId !== item.msgId);
        });
        const activeThumb = /** @type {HTMLElement} */ (viewerThumbs.children[index]);
        if (activeThumb) {
            viewerThumbs.scrollLeft = activeThumb.offsetLeft - (viewerThumbs.clientWidth - activeThumb.offsetWidth) / 2;
        }
    }
    viewerOriginal(item, item.video ?? isVideoUrl(item.url));
}

// Original zeigen: vom eigenen Gerät, sonst einmal laden und behalten (chat-medien.js). Bis es da ist, steht die unscharfe
// Vorschau mit Fortschritt da; große Videos laufen als Stream.
/** @type {AbortController | null} */
let viewerLaedt = null;
async function viewerOriginal(item, isVideo) {
    const media = window.gsraChatMedia, adresse = item.adresse || item.url, abbruch = new AbortController();
    viewerLaedt?.abort();
    viewerLaedt = abbruch;
    viewerStatus();
    viewerHerunterladen(null);
    const nebenbei = modalVideoFull && document.pictureInPictureElement === modalVideoFull;
    if (nebenbei && isVideo && modalVideoFull.dataset.adresse === adresse) {
        // Bild-im-Bild: Dasselbe Video kehrt in den Betrachter zurück
        document.exitPictureInPicture().catch(() => {});
        if (modalImageFull) modalImageFull.style.display = "none";
        modalVideoFull.style.display = "block";
        viewerHerunterladen(modalVideoFull.src, item, true);
        return;
    }
    if (nebenbei && !isVideo) modalVideoFull.style.display = "none"; // ein Foto ansehen, das kleine Fenster läuft weiter
    else if (modalVideoFull) {
        if (nebenbei) document.exitPictureInPicture().catch(() => {});
        stopViewerVideo();
    }
    if (modalImageFull) {
        modalImageFull.classList.add("laedt");
        if (item.thumb) modalImageFull.src = item.thumb;
        modalImageFull.style.display = item.thumb ? "block" : "none";
    }
    const ring = setTimeout(() => viewerStatus("ring"), 120); // vom Gerät geht es schneller, dann erscheint er gar nicht
    const { url, quelle } = item.adresse && media?.oeffnen
        ? await media.oeffnen(item.adresse, (anteil) => { if (viewerLaedt === abbruch) viewerStatus("ring", anteil); }, abbruch.signal)
        : { url: item.url, quelle: "netz" };
    clearTimeout(ring);
    if (viewerLaedt !== abbruch) return; // weitergeblättert oder geschlossen
    if (!url) {
        const { tage, tage_abo: tageAbo } = quelle === "weg" ? await media.regeln() : {};
        if (viewerLaedt === abbruch) viewerStatus(quelle, 0, { was: isVideo ? "Dieses Video" : "Dieses Foto", tage, tageAbo, nochmal: () => viewerOriginal(item, isVideo) });
        return;
    }
    if (isVideo) {
        if (modalImageFull) modalImageFull.style.display = "none";
        modalVideoFull.dataset.adresse = adresse;
        modalVideoFull.poster = item.thumb || "";
        modalVideoFull.src = url;
        modalVideoFull.style.display = "block";
        modalVideoFull.play().catch(() => {});
    } else if (modalImageFull) {
        // Erst tauschen, wenn das Original fertig gelesen ist – so flackert nichts
        const bild = new Image();
        bild.src = url;
        await bild.decode().catch(() => {});
        if (viewerLaedt !== abbruch) return;
        modalImageFull.src = url;
        modalImageFull.classList.remove("laedt");
        modalImageFull.style.display = "block";
    }
    viewerStatus();
    viewerHerunterladen(url, item, isVideo);
}

/** Fortschritt oder Hinweis über dem Medium; ohne Angabe: ausblenden */
function viewerStatus(art = "", anteil = 0, hinweis = null) {
    const box = document.getElementById("viewerStatus");
    if (!box) return;
    box.hidden = !art;
    if (!art) { box.replaceChildren(); return; }
    if (art === "ring") {
        let ring = /** @type {HTMLElement} */ (box.querySelector(".wa-viewer-ring"));
        if (!ring) {
            box.innerHTML = '<span class="wa-viewer-ring" role="progressbar" aria-label="Wird geladen"></span>';
            ring = /** @type {HTMLElement} */ (box.firstElementChild);
        }
        ring.classList.toggle("unbestimmt", !anteil);
        if (anteil) ring.style.setProperty("--anteil", String(Math.round(anteil * 100)));
        return;
    }
    const weg = art === "weg", lange = (tage) => (tage === 365 ? "ein Jahr" : `${tage} Tage`);
    // Wer kostenlos dabei ist, bekommt die genauen Zeiten; sonst reicht der allgemeine Satz
    const frist = hinweis.tage && hinweis.tageAbo && hinweis.tage < hinweis.tageAbo
        ? `Große Dateien sind ${lange(hinweis.tage)} lang abrufbar, von Mitgliedern mit Pole oder Alliance ${lange(hinweis.tageAbo)}.`
        : "Große Dateien sind nur begrenzte Zeit abrufbar.";
    box.innerHTML = `<div class="wa-viewer-hinweis"><i class="fa-solid ${weg ? "fa-clock-rotate-left" : "fa-triangle-exclamation"}"></i><p></p>${weg ? "" : '<button type="button" class="gsra-dialog-btn primary">Erneut versuchen</button>'}</div>`;
    box.querySelector("p").textContent = weg
        ? `${hinweis.was} liegt nicht mehr auf dem Server. ${frist} Was du dir ansiehst, bleibt auf deinem Gerät.`
        : `${hinweis.was} konnte gerade nicht geladen werden.`;
    box.querySelector("button")?.addEventListener("click", hinweis.nochmal);
}

function viewerHerunterladen(url, item = null, isVideo = false) {
    if (!viewerDownloadBtn) return;
    const knopf = /** @type {HTMLAnchorElement} */ (viewerDownloadBtn), lokal = /^blob:/i.test(url || ""), imNetz = /^https?:\/\//i.test(url || "");
    knopf.style.display = lokal || imNetz ? "flex" : "none";
    knopf.href = lokal ? url : imNetz ? `${url}${url.includes("?") ? "&" : "?"}download=` : "#";
    if (!lokal) { knopf.removeAttribute("download"); return; }
    // Vom Gerät: sprechender Dateiname, z. B. „GSRA-Video 2026-12-24.mp4“
    const endung = /\.([a-z0-9]{2,5})(?:[?#]|$)/i.exec(item?.adresse || "")?.[1]?.toLowerCase() || (isVideo ? "mp4" : "jpg");
    knopf.download = `GSRA-${isVideo ? "Video" : "Foto"} ${item.date.toLocaleDateString("sv-SE")}.${endung}`;
}

function closeMediaViewer() {
    if (!imageModal) return;
    imageModal.style.display = "none";
    document.body.style.overflow = "";
    if (viewerDavor?.isConnected) viewerDavor.focus({ preventScroll: true });
    viewerDavor = null;
    viewerLaedt?.abort();
    viewerLaedt = null;
    viewerStatus();
    // Läuft das Video im Bild-im-Bild-Fenster, spielt es nach dem Schließen weiter (man kann nebenbei chatten)
    if (modalVideoFull && document.pictureInPictureElement !== modalVideoFull) stopViewerVideo();
    if (modalImageFull) modalImageFull.style.display = "none";
}

function stopViewerVideo() {
    modalVideoFull.pause();
    modalVideoFull.removeAttribute("src");
    modalVideoFull.load();
    modalVideoFull.style.display = "none";
}

// Größte erlaubte Datei: Fotos 50 MB (Speicher, SQL 032); Videos bis 1 GB, sie werden vor dem Hochladen verkleinert
function medienGrenze(file) {
    return (file.type.startsWith("video/") && window.gsraMedienVorbereiten ? 1024 : 50) * 1024 * 1024;
}

// Fügt Fotos/Videos der aktuellen Auswahl hinzu (Dateiauswahl oder Drag & Drop) – bereits gewählte Dateien bleiben erhalten
function addMediaFiles(newFiles) {
    if (!imageUploadInput) return;
    // Die bisherige Auswahl zählt nur, solange ihre Vorschau sichtbar ist (Senden und Entfernen blenden sie aus)
    if (!imagePreviewContainer || imagePreviewContainer.style.display !== "flex") selectedMediaFiles = [];
    const media = newFiles.filter(f => f.type.startsWith("image/") || f.type.startsWith("video/"));

    if (newFiles.length > 0 && media.length === 0) {
        showToast("Es können nur Fotos und Videos gesendet werden.", "error");
    } else if (media.some(f => f.size > medienGrenze(f))) {
        showToast("Diese Datei ist zu groß: Fotos bis 50 MB, Videos bis 1 GB.", "error");
    } else if (media.length > 0) {
        const fileKey = (f) => `${f.name}_${f.size}_${f.lastModified}`;
        const known = new Set(selectedMediaFiles.map(fileKey));
        selectedMediaFiles = [...selectedMediaFiles, ...media.filter(f => !known.has(fileKey(f)))];
        mediaPickedAt = Date.now();
    }

    // Das Eingabefeld enthält immer die gesamte Auswahl (wird beim Senden ausgelesen)
    const transfer = new DataTransfer();
    selectedMediaFiles.forEach(f => transfer.items.add(f));
    imageUploadInput.files = transfer.files;

    if (selectedMediaFiles.length === 0) {
        if (imagePreviewContainer) imagePreviewContainer.style.display = "none";
        return;
    }
    if (previewThumbsList) {
        previewThumbsList.innerHTML = "";
        selectedMediaFiles.forEach(file => {
            const elem = file.type.startsWith("video/") ? document.createElement("video") : document.createElement("img");
            elem.src = URL.createObjectURL(file);
            elem.style.cssText = "width: 40px; height: 40px; object-fit: cover; border-radius: 4px; border: 1px solid var(--gsra-blue);";
            // Fotos antippen: zuschneiden, zeichnen, beschriften (src/chat-bild.ts)
            const bearbeiten = window.gsraSchreiben?.bildKnopf(elem, file, dateiTauschen);
            previewThumbsList.appendChild(bearbeiten || elem);
        });
    }
    if (imagePreviewName) imagePreviewName.textContent = `${selectedMediaFiles.length} ${selectedMediaFiles.length === 1 ? "Datei" : "Dateien"} ausgewählt`;
    if (imagePreviewContainer) imagePreviewContainer.style.display = "flex";
}

// Eine ausgewählte Datei durch die bearbeitete ersetzen (ohne „neu“: aus der Auswahl nehmen)
function dateiTauschen(alt, neu) {
    if (!selectedMediaFiles.includes(alt)) return;
    selectedMediaFiles = selectedMediaFiles.flatMap(f => (f === alt ? (neu ? [neu] : []) : [f]));
    addMediaFiles([]);
}

// Große Emoji-Auswahl für Reaktionen – dieselbe Komponente wie beim Schreiben (deutsch, alle Emojis, Kategorien, Suche)
function createReactionEmojiPicker(msg, popup) {
    const picker = document.createElement("emoji-picker");
    picker.className = "dark gsra-reaction-picker";
    picker.setAttribute("locale", "de");
    picker.setAttribute("data-source", EMOJI_DATA_SOURCE_DE);
    if (window.gsraEmojiI18n) picker.i18n = window.gsraEmojiI18n;
    picker.addEventListener("emoji-click", async (event) => {
        popup.style.display = "none";
        popup.replaceChildren();
        await toggleReaction(msg, event.detail.unicode);
    });
    return picker;
}

// Öffnet ein kleines Nachrichten-Popup (Schnellleiste, Menü) dort, wo im sichtbaren Chatbereich Platz ist
function placeMessagePopup(popup, anchor, baseClass, dirPrefix) {
    const area = chatMessages.getBoundingClientRect();
    const anchorRect = anchor.getBoundingClientRect();
    const spaceAbove = anchorRect.top - area.top - 6;
    const spaceBelow = area.bottom - anchorRect.bottom - 6;

    popup.className = `${baseClass} ${dirPrefix}-below`;
    popup.style.visibility = "hidden";
    popup.style.display = "flex";
    const height = popup.offsetHeight;

    let below;
    if (spaceAbove >= height) below = false;
    else if (spaceBelow >= height) below = true;
    else below = spaceBelow > spaceAbove;

    popup.className = `${baseClass} ${dirPrefix}-${below ? "below" : "above"}`;
    popup.style.visibility = "";
}

// Große Emoji-Auswahl für Reaktionen: schwebt frei über der Seite, damit der Chatbereich sie nie abschneidet.
// Bevorzugt passt sie in den Chat (auf der Seite der Schnellleiste); sonst ragt sie wie bei WhatsApp über Kopfzeile oder
// Eingabefeld hinaus. Nur wenn selbst das Browserfenster zu niedrig ist, wird sie kleiner.
function placeReactionPicker(popup, anchor, preferBelow, picker) {
    const area = chatMessages.getBoundingClientRect();
    const anchorRect = anchor.getBoundingClientRect();
    // Die feste Kopfzeile der Webseite (Logo & Navigation) liegt immer obenauf – bis dorthin darf die Auswahl reichen
    const siteHeader = document.querySelector("header");
    const windowTop = Math.max(0, siteHeader ? siteHeader.getBoundingClientRect().bottom : 0) + 8;
    const windowBottom = window.innerHeight - 8;

    picker.style.height = "";
    popup.className = "message-react-picker-popup popup-below";
    popup.style.visibility = "hidden";
    popup.style.display = "flex";
    const height = popup.offsetHeight;

    const spaceBetween = (top, bottom, below) => (below ? bottom - anchorRect.bottom : anchorRect.top - top) - 2;
    const sides = [preferBelow, !preferBelow];
    let below = sides.find(side => spaceBetween(area.top + 6, area.bottom - 6, side) >= height);
    if (below === undefined) below = sides.find(side => spaceBetween(windowTop, windowBottom, side) >= height);
    if (below === undefined) {
        below = spaceBetween(windowTop, windowBottom, true) > spaceBetween(windowTop, windowBottom, false);
        const space = spaceBetween(windowTop, windowBottom, below);
        picker.style.height = `${Math.max(150, picker.offsetHeight - (height - space))}px`;
    }
    popup.className = `message-react-picker-popup popup-${below ? "below" : "above"}`;

    // Bündig mit der Aktionsleiste (eigene Nachrichten: rechte Kante, fremde: linke Kante), aber immer im Fenster
    const width = popup.offsetWidth;
    const left = anchor.closest(".message-own") ? anchorRect.right - width : anchorRect.left;
    popup.style.left = `${Math.min(Math.max(8, left), document.documentElement.clientWidth - width - 8)}px`;
    popup.style.top = `${below ? anchorRect.bottom + 2 : anchorRect.top - 2 - popup.offsetHeight}px`;
    popup.style.visibility = "";
}

// Die schwebende Emoji-Auswahl gehört zu ihrer Nachricht: Scrollt der Chat, schließt sie; scrollt die Seite, wandert sie mit
function closeReactionPickers() {
    document.querySelectorAll(".message-react-picker-popup").forEach(p => {
        p.style.display = "none";
        p.replaceChildren();
    });
}

if (chatMessages) chatMessages.addEventListener("scroll", closeReactionPickers);

// Rechtsklick (auf dem Handy langes Drücken) auf eine Nachricht: Menü senkrecht, darunter die Reaktionen
function closeMessageContextMenu() {
    document.querySelectorAll(".msg-context-menu, .message-react-picker-popup[data-ctx]").forEach(el => el.remove());
}

function openMessageContextMenu(x, y, msg, optionButtons, emojis) {
    closeMessageContextMenu();
    closeReactionPickers();
    document.querySelectorAll(".wa-msg-dropdown, .wa-quick-reaction-bar").forEach(el => el.style.display = "none");

    const menu = document.createElement("div");
    menu.className = "msg-context-menu";
    menu.addEventListener("click", (e) => e.stopPropagation());
    menu.addEventListener("contextmenu", (e) => e.preventDefault());

    // Die Einträge entsprechen dem Menü am Pfeil (Antworten, Kopieren, Bearbeiten, Löschen …)
    const list = document.createElement("div");
    list.className = "msg-context-list";
    optionButtons.forEach(original => {
        if (original.hidden) return;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.innerHTML = original.innerHTML;
        if (original.dataset.mehr) btn.dataset.mehr = "1";
        if (original.classList.contains("wa-mehr")) {
            btn.className = "wa-mehr";
            btn.addEventListener("click", () => {
                list.classList.add("alles");
                menu.style.top = `${Math.max(8, Math.min(menu.offsetTop, window.innerHeight - menu.offsetHeight - 8))}px`;
            });
            list.appendChild(btn);
            return;
        }
        if (original.style.color) btn.classList.add("danger");
        btn.addEventListener("click", () => {
            closeMessageContextMenu();
            original.click();
        });
        list.appendChild(btn);
    });

    // Darunter angeheftet: genau dieselbe Reaktionsleiste wie am Smiley der Nachricht
    const box = document.createElement("div");
    box.className = "msg-context-box";
    box.appendChild(list);
    const reactions = document.createElement("div");
    reactions.className = "wa-quick-reaction-bar in-context";
    emojis.forEach(emoji => {
        const span = document.createElement("span");
        span.innerText = emoji;
        span.title = `Mit ${emoji} reagieren`;
        span.addEventListener("click", async () => {
            closeMessageContextMenu();
            await toggleReaction(msg, emoji);
        });
        reactions.appendChild(span);
    });
    const more = document.createElement("span");
    more.title = "Weitere Emojis";
    more.innerHTML = '<i class="fa-solid fa-plus" style="font-size: 12px;"></i>';
    more.addEventListener("click", () => {
        // Große Emoji-Auswahl an der Stelle des Menüs
        const popup = document.createElement("div");
        popup.className = "message-react-picker-popup";
        popup.dataset.ctx = "1"; // wird beim nächsten Klick daneben entfernt
        popup.addEventListener("click", (e) => e.stopPropagation());
        document.body.appendChild(popup);
        const picker = createReactionEmojiPicker(msg, popup);
        popup.appendChild(picker);
        placeReactionPicker(popup, menu, true, picker);
        menu.remove();
        setTimeout(() => picker.shadowRoot?.querySelector("input")?.focus({ preventScroll: true }), 50);
    });
    reactions.appendChild(more);

    menu.append(box, reactions);
    document.body.appendChild(menu);

    // An der Mausposition öffnen, aber immer vollständig im Fenster
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    menu.style.left = `${Math.max(8, Math.min(x, document.documentElement.clientWidth - width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - height - 8))}px`;
}

// Klick daneben oder Escape schließt die Menüs an den Nachrichten – ein Zuhörer für alle, nicht einer je gezeichneter Nachricht
function closeMessageMenus() {
    document.querySelectorAll(".wa-msg-dropdown, .wa-quick-reaction-bar:not(.in-context)").forEach(m => { /** @type {HTMLElement} */ (m).style.display = "none"; });
    closeReactionPickers();
    closeMessageContextMenu();
}
document.addEventListener("click", closeMessageMenus);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMessageMenus(); });
window.addEventListener("resize", closeMessageContextMenu);
if (chatMessages) chatMessages.addEventListener("scroll", closeMessageContextMenu);

let lastPageScrollY = window.scrollY;
window.addEventListener("scroll", () => {
    const delta = window.scrollY - lastPageScrollY;
    lastPageScrollY = window.scrollY;
    document.querySelectorAll(".message-react-picker-popup").forEach(p => {
        if (p.style.display === "flex") p.style.top = `${parseFloat(p.style.top) - delta}px`;
    });
});

async function loadFavorites() {
    const supabase = window.supabaseClient || window.supabase;
    if (!supabase || !currentUser?.id) return;
    try {
        const { data } = await supabase
            .from("chat_favorites")
            .select("chat_id")
            .eq("user_id", currentUser.id);

        if (data) {
            userFavorites = new Set(data.map(f => f.chat_id));
        }
    } catch (e) {
        userFavorites = new Set();
    }
}

async function toggleFavorite(chatId, event) {
    if (event) event.stopPropagation();
    const supabase = window.supabaseClient || window.supabase;
    if (!supabase || !currentUser?.id) return;

    try {
        if (userFavorites.has(chatId)) {
            const { error } = await supabase.from("chat_favorites").delete().match({ user_id: currentUser.id, chat_id: chatId });
            if (error) throw error;
            userFavorites.delete(chatId);
        } else {
            const { error } = await supabase.from("chat_favorites").insert([{ user_id: currentUser.id, chat_id: chatId }]);
            if (error) throw error;
            userFavorites.add(chatId);
        }
        renderChatsList();
    } catch (e) {
        console.error("Favoriten-Fehler:", e);
        showToast("Der Favorit konnte nicht gespeichert werden.", "error");
    }
}

async function fetchUserName(userId) {
    if (userNamesCache[userId]) return userNamesCache[userId];
    const supabase = window.supabaseClient || window.supabase;
    if (!supabase || !userId) return `Fahrer`;
    
    try {
        // Ganzes Profil laden (Name, Profilbild, GSRA-ID …) – es wird für Profilansicht und Avatare zwischengespeichert
        const { data, error } = await supabase
            .from("profiles")
            .select("*")
            .eq("id", userId)
            .maybeSingle();

        if (error) return `Fahrer`; // nicht merken: beim nächsten Mal klappt es vielleicht
        if (data) profileCache[userId] = data;
        const name = data?.username || data?.full_name || `Fahrer`;
        userNamesCache[userId] = name;
        return name;
    } catch (e) {
        return `Fahrer`;
    }
}

// Leiste „Um dieses Inserat geht es“ unter der Kopfzeile (SQL 075, src/markt-bewertung.ts) – nur in Direktchats
/** @type {{ id: string, name: string } | null} */
let marktChat = null;
function marktLeisteZeigen(chatId = "", name = "") {
    marktChat = chatId ? { id: chatId, name } : null;
    if (marktChat) window.gsraMarkt?.leiste(marktChat.id, marktChat.name);
    else window.gsraMarkt?.leisteLeeren();
}
document.addEventListener("gsra-markt-bereit", () => { if (marktChat) window.gsraMarkt.leiste(marktChat.id, marktChat.name); });

// Einen Chat aus der Liste öffnen – genau wie ein Klick in der Chatliste
function openChatById(chatId) {
    const chat = allChatsCache.find(c => String(c.id) === String(chatId));
    if (!chat) return false;
    const isOfficial = chat.id === officialForumChatId;
    const isForumOrGroup = isOfficial || (chat.title !== null && chat.user1_id === chat.user2_id);
    const otherUserId = chat.user1_id === currentUser.id ? chat.user2_id : chat.user1_id;
    activeChatId = chat.id;
    markChatAsRead(chat.id);
    if (waWelcomeScreen) waWelcomeScreen.style.display = "none";
    if (waChatActivePane) waChatActivePane.style.display = "flex";
    if (isForumOrGroup) openForumChat(chat);
    else openChat(chat.id, userNamesCache[otherUserId] || "Fahrer", chat.title);
    renderChatsList();
    return true;
}

// Einen vielleicht gerade erst angelegten Direktchat öffnen: erst in die Liste aufnehmen, dann wie ein Klick darauf
async function direktchatOeffnen(chatId, name, titel = null) {
    if (!allChatsCache.some(c => c.id === chatId)) await loadUserChats();
    if (openChatById(chatId)) return;
    if (waWelcomeScreen) waWelcomeScreen.style.display = "none";
    if (waChatActivePane) waChatActivePane.style.display = "flex";
    openChat(chatId, name, titel);
}

// Geöffneten Chat schließen und die Startseite des Messengers zeigen
function chatSchliessen() {
    activeChatId = null;
    window.gsraKanaele?.oeffnen(null);
    closeChatInfo();
    if (waWelcomeScreen) waWelcomeScreen.style.display = "flex";
    if (waChatActivePane) waChatActivePane.style.display = "none";
}

// Aus der globalen Suche: Chat öffnen und zur Nachricht springen bzw. die Vorschau eines öffentlichen Forums
async function openFromSearch(urlParams) {
    const chatParam = urlParams.get("chat");
    const msgParam = urlParams.get("msg");
    const forumParam = urlParams.get("forum");
    if (!chatParam && !forumParam) return false;
    window.history.replaceState({}, document.title, window.location.pathname);
    const idOk = (v) => /^[\w-]{1,64}$/.test(v || "");
    if (chatParam && idOk(chatParam)) {
        if (!openChatById(chatParam)) {
            showToast("Dieser Chat ist für dich nicht (mehr) verfügbar.", "info");
            return true;
        }
        if (msgParam && idOk(msgParam)) {
            // warten, bis der Verlauf geladen ist, dann zur Nachricht (lädt bei Bedarf ältere nach)
            for (let i = 0; i < 50 && messageWindow.chatId !== chatParam; i++) await new Promise(r => setTimeout(r, 100));
            await jumpToMessage(msgParam);
        }
        return true;
    }
    if (forumParam && idOk(forumParam) && typeof openPublicGroupPreview === "function") {
        if (openChatById(forumParam)) return true; // schon Mitglied
        const { data } = await (window.supabaseClient || window.supabase).rpc("search_public_groups", { _term: urlParams.get("titel") || "" });
        const group = (data || []).find(g => String(g.id) === forumParam);
        if (group) openPublicGroupPreview(group);
        else showToast("Dieses Forum ist nicht (mehr) öffentlich.", "info");
        return true;
    }
    return true;
}

// Mitteilung des Geräts angeklickt (src/sw-mitteilung.ts), während der Messenger schon offen ist: nur den Chat wechseln, ohne neu
// zu laden – ein laufender Anruf oder ein halber Satz bleibt. Angenommen werden nur Ziele im eigenen Messenger.
async function mitteilungOeffnen(ziel) {
    let adresse;
    try { adresse = new URL(String(ziel), window.location.origin); } catch (e) { return; }
    if (adresse.origin !== window.location.origin || !/^\/messenger(\.html)?$/.test(adresse.pathname)) return;
    const chat = adresse.searchParams.get("chat"), msg = adresse.searchParams.get("msg");
    if (!chat) return;
    for (let i = 0; i < 100 && !(currentUser?.id && allChatsCache.length); i++) await new Promise(r => setTimeout(r, 100)); // die Seite lädt noch
    if (!allChatsCache.some(c => String(c.id) === chat)) await loadUserChats(); // ein Chat, den die Liste noch nicht kennt
    if (!msg && String(activeChatId) === chat) return;
    await openFromSearch(new URLSearchParams(msg ? { chat, msg } : { chat }));
}
navigator.serviceWorker?.addEventListener("message", (e) => { if (e.data?.gsra === "mitteilung") mitteilungOeffnen(e.data.ziel); });

async function checkUrlParameters() {
    const supabase = window.supabaseClient || window.supabase;
    if (!supabase || !currentUser?.id) return;
    const urlParams = new URLSearchParams(window.location.search);
    const einladung = urlParams.get("einladung"); // Einladungslink einer Gruppe (SQL 079)
    if (einladung) {
        window.history.replaceState({}, document.title, window.location.pathname);
        window.gsraGruppen?.einladungZeigen(einladung);
        return;
    }
    if (await openFromSearch(urlParams)) return;
    // Aus dem Marktplatz: vollständiges Profil einer Person öffnen (Freundschaft, Melden, Blockieren)
    const profileId = urlParams.get("profil");
    if (profileId) {
        window.history.replaceState({}, document.title, window.location.pathname);
        openUserProfile(profileId);
        return;
    }
    const sellerId = urlParams.get("sellerId");
    const sellerName = urlParams.get("sellerName") || "Verkäufer";
    const itemTitle = urlParams.get("itemTitle");
    const friendId = urlParams.get("friendId");
    const itemId = urlParams.get("itemId");

    const targetId = sellerId || friendId;
    if (targetId && targetId !== currentUser.id) {
        const [u1, u2] = [currentUser.id, targetId].sort();
        let existingChat = null;

        // Über die Datenbank-Funktion: bestehender Chat wird wiederverwendet, Marktplatz-Anfragen gehen auch ohne Freundschaft
        const sysMsg = itemTitle ? `Anfrage zu: ${itemTitle}` : `${currentUsername} hat den Chat eröffnet.`;
        // Zu einem Inserat (SQL 075) merkt sich die Datenbank den Kontakt – nur wer wirklich Kontakt hatte, kann später bewerten
        /** @type {{ chatId?: string, missing?: boolean, error?: string } | null} */
        let started = null;
        if (sellerId && /^[\w-]{1,64}$/.test(itemId || "")) {
            const { data, error } = await supabase.rpc("markt_kontakt", { _listing_id: itemId });
            if (!error && data) started = { chatId: data };
            else if (!/could not find the function|schema cache/i.test(error?.message || "")) started = { error: error?.message || "Der Chat konnte nicht gestartet werden." };
        }
        if (!started) started = await requestDirectChat(targetId, sysMsg);
        if (started.chatId) existingChat = { id: started.chatId, title: null };
        else if (!started.missing) {
            showToast(started.error, "error");
            window.history.replaceState({}, document.title, window.location.pathname);
            openUserProfile(targetId);
            return;
        }

        const { data: fetched } = existingChat ? { data: null } : await supabase
            .from("chats")
            .select("*")
            .eq("user1_id", u1)
            .eq("user2_id", u2)
            .maybeSingle();

        if (existingChat) {
            // bereits über die Datenbank-Funktion geöffnet
        } else if (fetched && fetched.user1_id !== fetched.user2_id) {
            existingChat = fetched;
        } else {
            const { data: newChat, error } = await supabase
                .from("chats")
                .insert([{
                    user1_id: u1,
                    user2_id: u2,
                    title: null,
                    last_message: sysMsg
                }])
                .select()
                .single();

            if (!error && newChat) {
                await supabase.from("messages").insert([{
                    chat_id: newChat.id,
                    sender_id: currentUser.id,
                    text: sysMsg
                }]);
                existingChat = newChat;
            }
        }

        if (existingChat) {
            window.history.replaceState({}, document.title, window.location.pathname);
            await direktchatOeffnen(existingChat.id, sellerName, existingChat.title);
        }
    }
}

// ---------- Live und Chatliste (24.12., SQL 076) ----------
// Vorher hörte jeder offene Messenger auf JEDE Nachricht der ganzen Plattform, und die Chatliste stellte für jeden Chat
// vier Abfragen – bei jeder gesendeten oder unbekannten Nachricht von vorn. Jetzt kommt die Liste mit einer Abfrage, und
// eine einzige Live-Verbindung zu den eigenen Chats hält Liste und geöffneten Chat aktuell.
const zeitwert = (zeit) => (zeit ? new Date(zeit).getTime() || 0 : 0);

// Echtzeit im Hintergrund pausieren (supabase-client.js): nach 3 Minuten im versteckten Tab trennen,
// beim Zurückkommen neu verbinden und Chatliste sowie offenen Chat frisch laden – es geht nichts verloren
let imHintergrund = false;
if (window.gsraHintergrund) window.gsraHintergrund(() => {
    const supabase = window.supabaseClient || window.supabase;
    if (appZeigtHinweise()) { imHintergrund = true; setupGlobalMessageListener(); return; }
    [globalListenerChannel, neueChatsKanal, messageSubscription, ...alteKanaele].forEach(kanal => { if (kanal) supabase.removeChannel(kanal); });
    globalListenerChannel = neueChatsKanal = messageSubscription = null;
    alteKanaele.clear();
}, () => {
    imHintergrund = false;
    if (!currentUser?.id) return;
    setupGlobalMessageListener();
    loadUserChats();
    if (activeChatId) loadChatMessages(activeChatId);
});

const CHATS_JE_FILTER = 100; // mehr nimmt ein Live-Filter nicht an
function setupGlobalMessageListener() {
    const supabase = window.supabaseClient || window.supabase;
    if (!supabase || !currentUser?.id) return;
    const ids = allChatsCache.map(c => String(c.id)).filter(id => id !== officialForumChatId).sort();
    const forum = imHintergrund ? null : officialForumChatId;
    const schluessel = [forum, ...ids].join();
    if ((globalListenerChannel && schluessel === gehoerteChats) || (!ids.length && !forum)) return;
    const bekannt = new Set(gehoerteChats.split(",")), neueDabei = Boolean(globalListenerChannel) && ids.some(id => !bekannt.has(id));
    gehoerteChats = schluessel;
    if (globalListenerChannel) alteKanaele.add(globalListenerChannel);

    let kanal = supabase.channel(`gsra_chats_${Math.random().toString(36).slice(2)}`);
    const hoeren = (event, filter) => { kanal = kanal.on("postgres_changes", { event, schema: "public", table: "messages", filter }, nachrichtLive); };
    for (let i = 0; i < ids.length; i += CHATS_JE_FILTER) {
        const filter = `chat_id=in.(${ids.slice(i, i + CHATS_JE_FILTER).join(",")})`;
        hoeren("INSERT", filter);
        hoeren("UPDATE", filter);
    }
    if (forum) hoeren("INSERT", `chat_id=eq.${forum}`); // Reaktionen dort nur, solange es offen ist
    globalListenerChannel = kanal;
    let verbunden = false;
    kanal.subscribe((status) => {
        if (status !== "SUBSCRIBED" || kanal !== globalListenerChannel) return;
        // Die alte Verbindung endet erst, wenn die neue steht – dazwischen geht keine Nachricht verloren
        alteKanaele.forEach(alt => supabase.removeChannel(alt));
        alteKanaele.clear();
        // Neuer Chat dabei oder die Verbindung war weg: einmal nachholen, was in der Zwischenzeit kam
        if (verbunden || neueDabei) loadUserChats();
        if (activeChatId) loadChatMessages(activeChatId);
        verbunden = true;
    });

    // Neue Chats und Gruppen melden sich live erst mit SQL 076 – ohne bemerkt sie das Lebenszeichen
    if (neueChatsKanal || !uebersichtNeu) return;
    const ich = currentUser.id, neu = (table, filter) => ["postgres_changes", { event: "INSERT", schema: "public", table, filter }, () => { loadUserChats(); }];
    neueChatsKanal = supabase.channel(`gsra_neue_chats_${Math.random().toString(36).slice(2)}`)
        .on(...neu("chats", `user1_id=eq.${ich}`)).on(...neu("chats", `user2_id=eq.${ich}`)).on(...neu("chat_members", `user_id=eq.${ich}`))
        .subscribe();
}

// Reaktionen und Änderungen im offiziellen Forum (alle Mitglieder lesen es): live nur, solange es geöffnet ist
function forumLiveHoeren(chatId) {
    const supabase = window.supabaseClient || window.supabase, offen = chatId === officialForumChatId;
    if (offen && messageSubscription) return;
    if (messageSubscription) supabase.removeChannel(messageSubscription);
    messageSubscription = !offen ? null : supabase.channel(`gsra_forum_${Math.random().toString(36).slice(2)}`)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages", filter: `chat_id=eq.${chatId}` }, nachrichtLive)
        .subscribe();
}

/** Neue oder geänderte Nachricht: hält Chatliste und geöffneten Chat ohne weitere Abfrage aktuell */
function nachrichtLive(meldung) {
    const msg = meldung?.new;
    if (!msg?.id || !msg.chat_id) return;
    const chat = allChatsCache.find(c => c.id === msg.chat_id);
    if (chat) {
        chatEreignis(chat, meldung.eventType, msg);
        listeBaldZeigen();
        if (meldung.eventType === "INSERT") void appHinweis(chat, msg);
    } else if (meldung.eventType === "INSERT") loadUserChats(); // ein Chat, den die Liste noch nicht kennt
    offenenChatLive(meldung);
}

// GSRA-App: Neue Nachrichten zeigt sie kurz unten rechts. Diese Seite hat keine App-Rechte, darum trägt der Titel den Hinweis
// hinüber (webbereich.rs prüft ihn, die App entscheidet, ob sie ihn zeigt). Es gelten dieselben Regeln wie bei den
// Mitteilungen aufs Handy (SQL 089): nichts aus stummen Chats, aus Foren nur, wenn man selbst gemeint ist.
const appZeigtHinweise = () => Array.isArray(window.gsraAppKann) && window.gsraAppKann.includes("nachricht");
let hinweisNr = 0;
async function appHinweis(chat, msg) {
    const ich = String(currentUser?.id || "");
    if (!appZeigtHinweise() || !ich || !msg.sender_id || String(msg.sender_id) === ich || msg.leise || msg.anruf || msg.system_art || istNotizen(chat)) return;
    const gemeint = Boolean(window.gsraKanaele?.meintMich(msg)), gruppe = chat.title !== null && chat.user1_id === chat.user2_id;
    if (!gemeint && (istStumm(chat) || isOfficialForum(chat.id) || chat.is_public === true)) return;
    if (Date.now() - zeitwert(msg.created_at) > 60000 || blockedUserIds.has(msg.sender_id)) return;
    await fetchProfiles([msg.sender_id]);
    const name = (!gruppe && getChatAlias(chat.id)) || userNamesCache[msg.sender_id] || "Fahrer";
    const text = msg.expires_at ? "Neue Nachricht" : msg.audio_url ? "🎤 Sprachnachricht" : msg.text && msg.text !== "[Medien]" ? sanitizeQuoteText(msg.text) : msg.image_url ? "📎 Bild oder Datei" : "Neue Nachricht";
    let klang = {};
    try { klang = JSON.parse(localStorage.getItem("gsra_anruf") || "{}") || {}; } catch (e) { /* Standard */ }
    const laut = klang.leise === true ? 0 : typeof klang.klangLaut === "number" ? Math.max(0, Math.min(1, klang.klangLaut)) : null;
    document.title = `gsra-nachricht:${JSON.stringify({ nr: ++hinweisNr, name: gruppe ? String(chat.title).slice(0, 80) : name, von: gruppe ? name : "", text: String(text).slice(0, 180), chat: chat.id, laut })}`;
}

/** Selbst gesendet, bearbeitet, gelöscht oder reagiert: Die Datenbank hat die fertige Zeile schon zurückgegeben */
function eigeneNachricht(art, zeile) {
    if (zeile?.id) nachrichtLive({ eventType: art, new: zeile });
    else loadUserChats();
}

// Ein Ereignis in den Stand eines Chats einarbeiten: letzte Nachricht, die fünf neuesten Reaktionen und Bearbeitungen
function chatEreignis(chat, art, msg) {
    const e = (chat.ereignisse ??= { letzte: null, reaktionen: [], bearbeitet: [] });
    if (e.letzte?.id === msg.id) e.letzte = { ...e.letzte, ...msg };
    else if (art === "INSERT" && zeitwert(msg.created_at) >= zeitwert(e.letzte?.created_at)) e.letzte = msg;
    const einsortieren = (liste, feld) => [...(msg[feld] ? [{ ...liste.find(x => x.id === msg.id), ...msg }] : []), ...liste.filter(x => x.id !== msg.id)]
        .sort((a, b) => zeitwert(b[feld]) - zeitwert(a[feld])).slice(0, 5);
    e.reaktionen = einsortieren(e.reaktionen, "last_reaction_at");
    e.bearbeitet = einsortieren(e.bearbeitet, "edited_at");
    if (art !== "INSERT" || String(msg.sender_id) === String(currentUser.id)) return;
    chat.fremdAm = Math.max(chat.fremdAm || 0, zeitwert(msg.created_at));
    if (window.gsraKanaele?.meintMich(msg)) chat.erwaehnt = true;
    if (chat.id === activeChatId && !document.hidden) markChatAsRead(chat.id);
    else chat.unread = istUngelesen(chat);
}

let listeUhr = null;
function listeBaldZeigen() { // viele Meldungen auf einmal: einmal zeichnen
    listeUhr ??= setTimeout(() => { listeUhr = null; chatlisteZeigen(); }, 80);
}

// Vorschauzeile eines Chats: Das jüngste Ereignis zählt – Nachricht, Reaktion (auch auf ältere) oder Bearbeitung
function chatVorschau(chat) {
    const { letzte, reaktionen, bearbeitet } = chat.ereignisse || {};
    // Nur gültige Reaktionen (sie besteht noch, die Nachricht ist nicht gelöscht)
    const reaktion = (reaktionen || []).find(r => r.last_reaction_user && r.last_reaction_emoji && r.reactions
        && String(r.reactions[r.last_reaction_user]) === String(r.last_reaction_emoji));
    const bearbeitung = (bearbeitet || []).find(m => m.is_edited === true && !DELETED_TEXTS.includes(m.text));
    const nachrichtAm = zeitwert(letzte?.created_at), reaktionAm = zeitwert(reaktion?.last_reaction_at), bearbeitetAm = zeitwert(bearbeitung?.edited_at);
    // Persönliche Willkommensnachricht im offiziellen Forum (Zeitpunkt der Registrierung)
    if (chat.id === officialForumChatId && zeitwert(currentUser?.created_at) > Math.max(nachrichtAm, reaktionAm, bearbeitetAm)) return { zeit: currentUser.created_at, text: WELCOME_PREVIEW_TEXT };
    if (!letzte) return { zeit: chat.created_at, text: "Keine Nachrichten" };
    const ergebnis = { zeit: letzte.created_at, text: sanitizeQuoteText(letzte.text) || "[Medien]", person: null };
    const wer = (id) => { ergebnis.person = id; return String(id) === String(currentUser.id) ? "Du hast" : `${displayName(id)} hat`; };
    if (bearbeitetAm > nachrichtAm && bearbeitetAm >= reaktionAm) ergebnis.text = `${wer(bearbeitung.sender_id)} ${Number(bearbeitung.edit_count) > 1 ? "die Nachricht erneut" : "eine Nachricht"} bearbeitet`;
    else if (reaktionAm > nachrichtAm) ergebnis.text = `${wer(reaktion.last_reaction_user)} mit ${reaktion.last_reaction_emoji} reagiert`;
    return ergebnis;
}

async function chatlisteZeigen() {
    const ich = currentUser?.id;
    if (!ich) return;
    // Fehlende Namen und Bilder in einer Abfrage holen: Gesprächspartner und wer in der Vorschau genannt wird
    await fetchProfiles(allChatsCache.flatMap(c => [c.user1_id === c.user2_id ? null : c.user1_id === ich ? c.user2_id : c.user1_id, chatVorschau(c).person]));
    for (const chat of allChatsCache) {
        const { zeit, text } = chatVorschau(chat);
        chat.last_msg_time = zeit;
        chat.last_message = text;
    }
    allChatsCache.sort((a, b) => zeitwert(b.last_msg_time || b.created_at) - zeitwert(a.last_msg_time || a.created_at));
    updateGlobalUnreadState();
    renderChatsList();
}

// Stummgeschaltete Chats (SQL 079) melden sich nur, wenn man selbst gemeint ist
const istStumm = (chat) => Boolean(chat.stumm_bis && window.gsraChatExtras?.istStumm(chat));
const hatUngelesenes = () => allChatsCache.some(c => c.unread === true && (!istStumm(c) || c.erwaehnt)) || openWarnings.length > 0
    || friendshipRows.some(f => f.status === "pending" && f.friend_id === currentUser?.id);

function updateGlobalUnreadState() {
    // Leuchtet auch bei offenen Freundschaftsanfragen und unbestätigten Verwarnungen
    const ungelesen = hatUngelesenes();
    (document.getElementById("messengerNavBtn") || document.querySelector('a[href="messenger.html"]'))?.classList.toggle("nav-unread-glow", ungelesen);
    // Für die anderen Seiten und Tabs (auth-nav.js) – erst wenn die Chats bekannt sind
    if (currentUser?.id && allChatsCache.length) window.gsraPuls?.ungelesenSetzen(currentUser.id, ungelesen);
}

// Lebenszeichen (auth-nav.js, höchstens jede Minute): Kam ein Chat dazu oder fehlt einer? Meldet die Datenbank etwas Neues,
// das hier noch nicht zu sehen ist (Freundschaftsanfrage, Verwarnung)? Dann einmal nachsehen.
let chatZahl = null, nachgesehenAm = 0;
document.addEventListener("gsra:puls", async (e) => {
    const { ungelesen, chats } = e.detail || {};
    if (!currentUser?.id || !allChatsCache.length) return;
    const andereZahl = typeof chats === "number" && chatZahl !== null && chats !== chatZahl;
    if (typeof chats === "number") chatZahl = chats;
    if (!andereZahl && !(ungelesen === true && !hatUngelesenes() && Date.now() - nachgesehenAm > 10 * 60000)) return;
    nachgesehenAm = Date.now();
    const offen = activeChatId, warInListe = allChatsCache.some(c => c.id === offen);
    await refreshSocialState({ reloadChats: true });
    renderWarningBar();
    if (offen && warInListe && activeChatId === offen && !allChatsCache.some(c => c.id === offen)) {
        chatSchliessen();
        showToast("Dieser Chat ist nicht mehr verfügbar.", "info");
    }
});

function getLastReadTime(chatId) {
    if (!currentUser?.id) return 0;
    return zeitwert(localStorage.getItem(`gsra_last_read_${currentUser.id}_${chatId}`));
}

// Neuestes von anderen; im offiziellen Forum zählt auch die Willkommensnachricht (Zeitpunkt der Registrierung)
const neuestesFremdes = (chat) => Math.max(chat.fremdAm || 0, chat.id === officialForumChatId ? zeitwert(currentUser?.created_at) : 0);
// Gelesen gilt auf allen Geräten: Es zählt der spätere Stand aus diesem Browser und aus der Datenbank
const istUngelesen = (chat) => Boolean(window.gsraMarkiert?.liste(currentUser.id).includes(String(chat.id))) || neuestesFremdes(chat) > Math.max(getLastReadTime(chat.id), chat.gelesenAm || 0);

function markChatAsRead(chatId) {
    if (!currentUser?.id || !chatId) return;
    const chat = allChatsCache.find(c => c.id === chatId);
    // Gemerkt wird die Zeit der neuesten Nachricht, nicht die Uhr dieses Geräts – die kann vor- oder nachgehen
    if (chat?.unread && neuestesFremdes(chat) > 0) chat.neuAb = Math.max(getLastReadTime(chatId), chat.gelesenAm || 0); // für „Neue Nachrichten“ (src/chat-lesen.ts)
    const bis = chat ? Math.max(neuestesFremdes(chat), getLastReadTime(chatId)) : Date.now();
    if (bis) localStorage.setItem(`gsra_last_read_${currentUser.id}_${chatId}`, new Date(bis).toISOString());
    window.gsraMarkiert?.setzen(currentUser.id, chatId, false);
    if (chat) {
        chat.unread = false;
        chat.erwaehnt = Boolean(window.gsraKanaele?.erwaehnungOffen(chatId)); // vielleicht wartet noch ein anderer Kanal
    }
    updateGlobalUnreadState();
}

/** Mehrere Chats auf einmal als gelesen melden („Alle als gelesen markieren“, Lesestände aus diesem Browser) */
async function chatsGelesenMelden(ids) {
    const supabase = window.supabaseClient || window.supabase;
    const { error } = await supabase.rpc("mark_chats_read", { _chats: ids });
    if (error && isMissingFunction(error)) for (const id of ids.slice(0, 10)) await supabase.rpc("mark_chat_read", { _chat_id: id });
}

let uebersichtNeu = true; // false: Datenbank noch ohne SQL 076
async function chatlisteHolen(supabase) {
    if (uebersichtNeu) {
        const { data, error } = await supabase.rpc("chat_uebersicht");
        if (!error) return (data || []).map(z => ({ ...z.chat, ereignisse: { letzte: z.letzte, reaktionen: z.reaktionen || [], bearbeitet: z.bearbeitet || [] }, fremdAm: zeitwert(z.fremd_am), gelesenAm: zeitwert(z.gelesen_am) }));
        if (!isMissingFunction(error)) return null;
        uebersichtNeu = false;
    }
    // Ohne SQL 076: dasselbe aus Einzelabfragen
    const ich = currentUser.id, chats = () => supabase.from("chats").select("*");
    const [einer, anderer, gruppen, gelesen] = await Promise.all([chats().eq("user1_id", ich), chats().eq("user2_id", ich), chats().not("title", "is", null), supabase.from("chat_reads").select("chat_id, last_read_at").eq("user_id", ich)]);
    if (einer.error || anderer.error || gruppen.error) return null;
    const liste = [...new Map([...einer.data, ...anderer.data, ...gruppen.data.filter(c => c.user1_id === c.user2_id)].map(c => [c.id, c])).values()];
    for (let i = 0; i < liste.length; i += 6) await Promise.all(liste.slice(i, i + 6).map(async (chat) => {
        const neueste = (feld, zahl, filter = (q) => q.not(feld, "is", null)) => filter(supabase.from("messages").select("*").eq("chat_id", chat.id)).order(feld, { ascending: false }).limit(zahl).then(a => a.data || []);
        const [letzte, reaktionen, bearbeitet, fremd] = await Promise.all([neueste("created_at", 1), neueste("last_reaction_at", 5), neueste("edited_at", 5), neueste("created_at", 1, q => q.neq("sender_id", ich))]);
        Object.assign(chat, { ereignisse: { letzte: letzte[0] || null, reaktionen, bearbeitet }, fremdAm: zeitwert(fremd[0]?.created_at), gelesenAm: zeitwert(gelesen.data?.find(g => g.chat_id === chat.id)?.last_read_at) });
    }));
    return liste;
}

// Mehrere Aufrufe kurz hintereinander: Läuft schon eine Abfrage, folgt danach genau eine weitere
let listeLaedt = null, listeDanach = null;
function loadUserChats() {
    if (listeLaedt) return (listeDanach ??= listeLaedt.then(() => { listeDanach = null; return loadUserChats(); }));
    return (listeLaedt = chatlisteLaden().catch(err => console.error("Fehler beim Laden der Chats:", err)).finally(() => { listeLaedt = null; }));
}

async function chatlisteLaden() {
    const supabase = window.supabaseClient || window.supabase;
    if (!chatsList || !currentUser?.id || !supabase) return;
    let chats = await chatlisteHolen(supabase);
    if (chats && !chats.some(istOffiziellesForum)) {
        // Offizielles Forum fehlt (z. B. nach dem Leeren der Tabelle): Die Datenbank legt es an oder nennt das vorhandene
        const { data: forumId } = await supabase.rpc("ensure_official_forum");
        if (forumId) chats = await chatlisteHolen(supabase) || chats;
    }
    if (!chats) {
        // Ladefehler (z. B. kurz kein Netz): Eine schon gezeigte Liste bleibt stehen
        if (allChatsCache.length) return;
        chatsList.innerHTML = '<p style="padding: 15px; font-size: 13px; color: var(--text-muted);">Deine Chats konnten gerade nicht geladen werden. <button type="button" class="chat-list-retry">Erneut versuchen</button></p>';
        chatsList.querySelector("button").addEventListener("click", () => loadUserChats());
        return;
    }
    // Gibt es das offizielle Forum (versehentlich) mehrfach, gilt immer das älteste – für alle Mitglieder gleich
    officialForumChatId = chats.filter(istOffiziellesForum).sort((a, b) => zeitwert(a.created_at) - zeitwert(b.created_at))[0]?.id || officialForumChatId;
    allChatsCache = chats.filter(chat => {
        if (istOffiziellesForum(chat)) return chat.id === officialForumChatId;
        // Forum/Gruppe = Titel gesetzt UND user1_id === user2_id; umbenannte Direktchats bleiben Chats
        if (chat.user1_id === chat.user2_id) return chat.title !== null || chat.user1_id === currentUser.id; // ohne Titel: die eigenen Notizen
        // Direktchats mit blockierten Personen sind für dich ausgeblendet
        return !blockedUserIds.has(chat.user1_id === currentUser.id ? chat.user2_id : chat.user1_id);
    });

    const nachmelden = [];
    for (const chat of allChatsCache) {
        chat.unread = chat.id !== activeChatId && istUngelesen(chat);
        if (chat.id === activeChatId && chat.erwaehnt) chat.erwaehnt = Boolean(window.gsraKanaele?.erwaehnungOffen(chat.id));
        // Hier gelesen, aber die Datenbank weiß es noch nicht (Stände von früher lagen nur im Browser): einmal nachmelden,
        // damit der rote Punkt auf allen Seiten und Geräten stimmt
        if (!chat.unread && chat.id !== activeChatId && neuestesFremdes(chat) > (chat.gelesenAm || 0)) nachmelden.push(chat.id);
    }
    if (nachmelden.length) chatsGelesenMelden(nachmelden);
    await chatlisteZeigen();
    setupGlobalMessageListener();
}

// Ansicht der Chatliste: die festen Filter, ein eigener Ordner („ordner:…“) oder das Archiv (src/chat-ordnung.ts)
function filterSetzen(filter) {
    currentFilter = filter;
    document.querySelectorAll(".wa-pill").forEach(p => p.classList.toggle("active", p.getAttribute("data-filter") === filter));
    renderChatsList();
}

async function renderChatsList() {
    if (!chatsList || isRendering) return;
    isRendering = true;

    // Die Liste entsteht neu, sobald sich etwas tut: Wer mit der Tastatur darin steht, bleibt an seiner Stelle
    const inListe = /** @type {HTMLElement | null} */ (chatsList.contains(document.activeElement) ? document.activeElement.closest(".wa-chat-item[data-chat-id]") : null), fokusChat = inListe?.dataset.chatId;
    chatsList.innerHTML = "";
    const searchTerm = chatSearchInput ? chatSearchInput.value.trim().toLowerCase() : "";

    let filtered = allChatsCache.filter(chat => {
        const isOfficial = chat.id === officialForumChatId;
        const isGroup = (chat.title !== null && chat.user1_id === chat.user2_id && !isOfficial);
        const otherUserId = (chat.user1_id !== chat.user2_id) ? (chat.user1_id === currentUser.id ? chat.user2_id : chat.user1_id) : null;
        const otherUserName = otherUserId ? (userNamesCache[otherUserId] || "Fahrer") : "";
        
        const searchTarget = (istNotizen(chat) ? `${NOTIZEN} an mich` : [chat.title, getChatAlias(chat.id), otherUserName].filter(Boolean).join(" ")).toLowerCase();
        const matchesSearch = searchTarget.includes(searchTerm);
        if (!matchesSearch) return false;
        const eigene = window.gsraOrdnung?.passt(chat, currentFilter, Boolean(searchTerm.trim())) ?? null;
        if (eigene !== null) return eigene;

        if (currentFilter === 'unread') return chat.unread === true;
        if (currentFilter === 'favorites') return userFavorites.has(chat.id);
        // Foren = öffentlich geschaltete Gruppen und das offizielle Forum, Gruppen = private Gruppen
        if (currentFilter === 'forums') return isOfficial || (isGroup && chat.is_public === true);
        if (currentFilter === 'groups') return isGroup && chat.is_public !== true;
        if (currentFilter === 'direct') return !isGroup && !isOfficial;
        return true;
    });
    if (window.gsraOrdnung) filtered = window.gsraOrdnung.sortiert(filtered);
    const kopfzeilen = window.gsraOrdnung?.kopf(currentFilter, Boolean(searchTerm.trim())) ?? [];
    window.gsraOrdnung?.ordnerZeile();

    // Während der Suche: gefundene GSRA-Mitglieder ohne Chat (auch per GSRA-ID) und öffentliche Foren
    const people = searchTerm.trim() ? peopleSearchResults : [];
    const forums = searchTerm.trim() ? publicGroupResults : [];
    const requestsRow = (!searchTerm.trim() && currentFilter === 'all' && typeof createFriendRequestsRow === "function") ? createFriendRequestsRow() : null;

    if (filtered.length === 0 && people.length === 0 && forums.length === 0 && !requestsRow) {
        chatsList.innerHTML = `<p style="padding: 15px; font-size: 13px; color: var(--text-muted);">Keine Chats gefunden.</p>`;
        chatsList.prepend(...kopfzeilen);
        isRendering = false;
        if (typeof renderWelcomeInfo === "function") renderWelcomeInfo();
        return;
    }

    const fragment = document.createDocumentFragment();
    fragment.append(...kopfzeilen);
    if (requestsRow) fragment.appendChild(requestsRow);

    for (const chat of filtered) {
        const isOfficial = chat.id === officialForumChatId;
        const isGroup = (chat.title !== null && chat.user1_id === chat.user2_id && !isOfficial);
        const isForumOrGroup = isOfficial || isGroup;

        let otherUserName = "Fahrer";
        let avatarUrl = isGroup ? chat.image_url : null;
        if (!isForumOrGroup && chat.user1_id !== chat.user2_id) {
            const otherUserId = chat.user1_id === currentUser.id ? chat.user2_id : chat.user1_id;
            otherUserName = userNamesCache[otherUserId] || "Fahrer";
            avatarUrl = profileCache[otherUserId]?.avatar_url;
        }
        if (isOfficial) avatarUrl = chat.image_url;

        const item = document.createElement("div");
        const isSelected = chat.id === activeChatId;
        const isUnread = chat.unread === true;
        const isFav = userFavorites.has(chat.id);

        item.className = `wa-chat-item ${isSelected ? 'active' : ''} ${isUnread ? 'unread' : ''}`;
        item.dataset.chatId = chat.id;
        mitTaste(item, "link");
        
        const customName = isForumOrGroup ? null : (getChatAlias(chat.id) || chat.title);
        let displayTitle = istNotizen(chat) ? NOTIZEN : isOfficial ? "GSRA Official / Community Forum" : (isGroup ? chat.title : (customName ? `${customName} (${otherUserName})` : `Chat mit ${otherUserName}`));
        const lastMsg = escapeHtml(asGroupWording(chat.last_message, chat.id) || 'Keine Nachrichten');

        item.innerHTML = `
            <div class="wa-avatar">${avatarInner(window.gsraAvatarKlein(avatarUrl), chatIconClass(chat))}</div>
            <div class="wa-chat-info">
                <div class="wa-chat-row">
                    <span class="wa-chat-name">${escapeHtml(displayTitle)}</span>
                    <button class="wa-favorite-btn ${isFav ? 'favorited' : ''}" title="Als Favorit markieren"><i class="fa-solid fa-star"></i></button>
                </div>
                <div class="wa-chat-msg">${lastMsg}</div>
            </div>
        `;

        item.querySelector(".wa-favorite-btn").addEventListener("click", (e) => toggleFavorite(chat.id, e));
        if (typeof decorateChatItem === "function") decorateChatItem(item, chat);
        if (istStumm(chat)) {
            item.classList.add("stumm");
            item.querySelector(".wa-chat-name").insertAdjacentHTML("afterend", '<i class="fa-solid fa-bell-slash wa-stumm" title="Stummgeschaltet"></i>');
        }
        const entwurf = window.gsraAblage?.zeile(chat.id);
        if (entwurf) {
            const zeile = item.querySelector(".wa-chat-msg"), wort = document.createElement("span");
            wort.className = "wa-entwurf";
            wort.innerHTML = '<i class="fa-solid fa-pen"></i> ';
            wort.append(entwurf.bearbeiten ? "Änderung: " : "Entwurf: ");
            zeile.replaceChildren(wort, entwurf.text);
        }
        window.gsraOrdnung?.eintrag(item, chat);
        if (chat.erwaehnt) item.querySelector(".wa-chat-msg").insertAdjacentHTML("beforebegin", '<span class="wa-erwaehnt" title="Du wurdest erwähnt">@</span>');

        item.addEventListener("click", () => {
            activeChatId = chat.id;
            markChatAsRead(chat.id);
            if (waWelcomeScreen) waWelcomeScreen.style.display = "none";
            if (waChatActivePane) waChatActivePane.style.display = "flex";

            if (isForumOrGroup) openForumChat(chat);
            else openChat(chat.id, otherUserName, chat.title);
            renderChatsList();
        });

        fragment.appendChild(item);
    }

    if (forums.length > 0) {
        fragment.appendChild(createSectionTitle("Öffentliche Foren"));
        forums.forEach(group => {
            const row = createPersonRow(group.title, { icon: "fa-bullhorn icon-public", avatarUrl: group.image_url, note: `${group.member_count} Mitgl.` });
            row.addEventListener("click", () => openPublicGroupPreview(group));
            fragment.appendChild(row);
        });
    }

    // Personen öffnen ihr Profil – dort gibt es Freundschaftsanfrage, Nachricht, Melden und Blockieren
    if (people.length > 0) {
        fragment.appendChild(createSectionTitle("Personen"));
        people.forEach(person => {
            const row = createPersonRow(person.username, { avatarUrl: person.avatar_url, note: person.gsra_id ? `#${String(person.gsra_id).padStart(6, "0")}` : "" });
            row.addEventListener("click", () => openUserProfile(person.id));
            fragment.appendChild(row);
        });
    }

    chatsList.appendChild(fragment);
    if (fokusChat) [...chatsList.querySelectorAll(".wa-chat-item[data-chat-id]")].find(z => z.dataset.chatId === fokusChat)?.focus({ preventScroll: true });
    isRendering = false;
    if (typeof renderWelcomeInfo === "function") renderWelcomeInfo();
}

// Zeilen und Kacheln, die keine echten Knöpfe sind, auch mit der Tastatur: Tab erreicht sie, Enter und Leertaste öffnen sie
function mitTaste(element, rolle = "button", name = "") {
    element.tabIndex = 0;
    element.dataset.taste = "1";
    element.setAttribute("role", rolle);
    if (name) element.setAttribute("aria-label", name);
    return element;
}
document.addEventListener("keydown", (e) => {
    const ziel = /** @type {HTMLElement} */ (e.target);
    if (e.defaultPrevented || (e.key !== "Enter" && e.key !== " ") || !ziel?.dataset?.taste) return;
    e.preventDefault();
    if (!e.repeat) ziel.click();
});

// Profil- bzw. Forenbild, sonst das passende Symbol
function avatarInner(url, iconClass) {
    return url ? `<img src="${escapeHtml(url)}" alt="" loading="lazy">` : `<i class="fa-solid ${iconClass}"></i>`;
}

// Kontakte: deine Freunde (angenommene Freundschaftsanfragen). Ohne Datenbank-Erweiterung wie bisher alle,
// mit denen du einen Direktchat hast.
function getContacts() {
    if (socialReady) {
        return friendshipRows
            .filter(f => f.status === "accepted")
            .map(f => (f.user_id === currentUser.id ? f.friend_id : f.user_id))
            .map(id => ({ id, username: userNamesCache[id] || profileCache[id]?.username || "Fahrer" }))
            .sort((a, b) => a.username.localeCompare(b.username, "de"));
    }
    const contacts = new Map();
    allChatsCache.forEach(c => {
        if (c.user1_id === c.user2_id) return;
        const id = c.user1_id === currentUser.id ? c.user2_id : c.user1_id;
        contacts.set(id, { id, username: userNamesCache[id] || "Fahrer" });
    });
    return Array.from(contacts.values()).sort((a, b) => a.username.localeCompare(b.username, "de"));
}

// Sucht GSRA-Mitglieder nach Namen (Teil des Namens genügt, Groß-/Kleinschreibung egal) – oder genau nach der GSRA-ID
// (z. B. „100042“, „#100042“ oder „GSRA-ID 100042“), damit gleiche Namen kein Problem sind
async function searchProfiles(term) {
    const supabase = window.supabaseClient || window.supabase;
    if (!supabase || !currentUser?.id || !term) return [];
    const idMatch = term.trim().match(/^(?:#|gsra[\s-]*(?:id)?[\s:#-]*)(\d{1,12})$/i) || term.trim().match(/^(\d{4,12})$/); // GSRA-ID ab 1, auch „#7“ oder „000007“ (064)
    let query = supabase.from("profiles").select("*");
    query = idMatch ? query.eq("gsra_id", Number(idMatch[1])) : query.ilike("username", `%${term.replace(/[\\%_]/g, "\\$&")}%`);
    const { data } = await query
        .neq("id", currentUser.id)
        .order("username", { ascending: true })
        .limit(20);
    const found = (data || []).filter(p => p.username);
    found.forEach(p => {
        userNamesCache[p.id] = p.username;
        profileCache[p.id] = p;
    });
    return found;
}

// Eine Zeile in Personenlisten: Bild bzw. Symbol + Name, rechts optional ein Hinweis (z. B. „Gruppenadmin“)
function createPersonRow(name, { icon = "fa-user", accent = false, note = "", avatarUrl = null } = {}) {
    const row = document.createElement("div");
    row.className = "wa-chat-item";
    row.innerHTML = `
        <div class="wa-avatar${accent ? " accent" : ""}">${avatarInner(window.gsraAvatarKlein(avatarUrl), icon)}</div>
        <div class="wa-chat-info"><span class="wa-chat-name"></span></div>
    `;
    row.querySelector(".wa-chat-name").textContent = name;
    mitTaste(row, "link");
    if (note) {
        const noteEl = document.createElement("span");
        noteEl.className = "wa-person-note";
        noteEl.textContent = note;
        row.appendChild(noteEl);
    }
    return row;
}

function createSectionTitle(text) {
    const title = document.createElement("div");
    title.className = "wa-section-title";
    title.textContent = text;
    return title;
}

// Füllt eine Personenliste: passende Freunde zuerst, darunter weitere GSRA-Mitglieder aus der Namenssuche.
// excludeIds blendet Personen aus (z. B. wer schon Mitglied ist); onPick(person, row) läuft beim Anklicken eines Freundes,
// onPickOther bei allen anderen. friendsOnly: nur Freunde (z. B. beim Hinzufügen zu Gruppen).
async function renderPeopleList(container, term, onPick, excludeIds = new Set(), { onPickOther = onPick, friendsOnly = false } = {}) {
    const token = (container.peopleToken || 0) + 1;
    container.peopleToken = token;
    const needle = term.trim().toLowerCase();
    const contacts = getContacts().filter(p => !excludeIds.has(p.id));
    const contactIds = new Set(contacts.map(p => p.id));
    const matchingContacts = contacts.filter(p => p.username.toLowerCase().includes(needle));
    const others = (needle && !friendsOnly) ? (await searchProfiles(needle)).filter(p => !excludeIds.has(p.id) && !contactIds.has(p.id)) : [];
    if (container.peopleToken !== token) return; // inzwischen wurde weitergetippt

    const results = document.createElement("div");
    results.className = "wa-people-results";
    const addSection = (title, list, handler) => {
        if (list.length === 0) return;
        results.appendChild(createSectionTitle(title));
        list.forEach(person => {
            const profile = profileCache[person.id];
            const row = createPersonRow(person.username, { avatarUrl: profile?.avatar_url, note: !contactIds.has(person.id) && profile?.gsra_id ? `#${String(profile.gsra_id).padStart(6, "0")}` : "" });
            if (typeof decoratePersonRow === "function") decoratePersonRow(row, person.id);
            row.addEventListener("click", () => handler(person, row));
            results.appendChild(row);
        });
    };
    addSection(socialReady ? "Deine Freunde" : "Deine Kontakte", matchingContacts, onPick);
    addSection("Weitere GSRA-Mitglieder", others, onPickOther);
    if (!results.hasChildNodes()) {
        const note = document.createElement("p");
        note.className = "wa-empty-note";
        if (friendsOnly) note.textContent = needle ? "Kein Freund mit diesem Namen." : "Hinzufügen kannst du nur Freunde – sende zuerst eine Freundschaftsanfrage.";
        else note.textContent = needle ? "Niemand mit diesem Namen oder dieser GSRA-ID gefunden." : "Noch keine Freunde – suche oben nach Namen oder GSRA-ID.";
        results.appendChild(note);
    }
    container.querySelectorAll(".wa-people-results").forEach(el => el.remove());
    container.appendChild(results);
}

// „Neuer Chat“ wie bei WhatsApp (ohne Communities): Neue Gruppe, Freund einladen, Kontakte und Namenssuche
function openNewChatPanel() {
    if (!newChatPanel) return;
    if (newChatSearchInput) newChatSearchInput.value = "";
    renderNewChatPanel();
    newChatPanel.classList.add("open");
    setTimeout(() => { if (!gsraOberstesFenster()) newChatSearchInput?.focus(); }, 250); // nicht aus einem inzwischen geöffneten Fenster heraus
}

function hideNewChatPanel() {
    if (newChatPanel) newChatPanel.classList.remove("open");
}

function renderNewChatPanel() {
    if (!newChatList) return;
    const term = newChatSearchInput ? newChatSearchInput.value : "";
    newChatList.querySelectorAll(".wa-new-chat-action").forEach(el => el.remove());
    if (!term.trim()) {
        const groupRow = createPersonRow("Neue Gruppe", { icon: "fa-users", accent: true });
        groupRow.addEventListener("click", () => createNewGroup());
        const actionRows = [groupRow];
        if (window.gsraOrdnung?.kannNotizen()) {
            const notizenRow = createPersonRow(NOTIZEN, { icon: "fa-note-sticky", accent: true, note: "nur für dich" });
            notizenRow.addEventListener("click", () => window.gsraOrdnung.notizenOeffnen());
            actionRows.unshift(notizenRow);
        }
        if (socialReady) {
            const incoming = friendshipRows.filter(f => f.status === "pending" && f.friend_id === currentUser.id).length;
            const requestsRow = createPersonRow("Freundschaftsanfragen", { icon: "fa-user-clock", accent: true, note: incoming ? String(incoming) : "" });
            requestsRow.addEventListener("click", () => openFriendRequestsPanel());
            const forumsRow = createPersonRow("Öffentliche Foren entdecken", { icon: "fa-compass", accent: true });
            forumsRow.addEventListener("click", () => openForumDirectory());
            actionRows.push(requestsRow, forumsRow);
        }
        const inviteRow = createPersonRow("Freund einladen", { icon: "fa-user-group", accent: true });
        inviteRow.addEventListener("click", () => inviteFriend());
        actionRows.push(inviteRow);
        actionRows.forEach(row => row.classList.add("wa-new-chat-action"));
        newChatList.prepend(...actionRows);
    }
    // Freunde: Chat öffnen; alle anderen: Profil (mit Freundschaftsanfrage)
    renderPeopleList(newChatList, term, (person) => {
        hideNewChatPanel();
        openDirectChatWith(person);
    }, new Set(), { onPickOther: (person) => (socialReady ? openUserProfile(person.id) : (hideNewChatPanel(), openDirectChatWith(person))) });
}

// Hauptsuche „Suchen oder neuen Chat beginnen“: findet zusätzlich GSRA-Mitglieder (auch per GSRA-ID), mit denen
// du noch keinen Chat hast, und öffentliche Foren, in denen du noch nicht Mitglied bist
async function updatePeopleSearch() {
    const term = chatSearchInput ? chatSearchInput.value.trim() : "";
    const [found, groups] = await Promise.all([
        term ? searchProfiles(term) : [],
        term && socialReady ? searchPublicGroups(term) : []
    ]);
    if (!chatSearchInput || chatSearchInput.value.trim() !== term) return; // inzwischen wurde weitergetippt
    const chatPartnerIds = new Set(allChatsCache.filter(c => c.user1_id !== c.user2_id).map(c => (c.user1_id === currentUser.id ? c.user2_id : c.user1_id)));
    peopleSearchResults = found.filter(p => !chatPartnerIds.has(p.id));
    publicGroupResults = groups.filter(g => !g.is_member);
    renderChatsList();
}

// Öffnet den Direktchat mit einer Person. Gibt es schon einen, wird dieser geöffnet – nie zwei Chats mit derselben Person.
async function openDirectChatWith(person) {
    const supabase = window.supabaseClient || window.supabase;
    if (!supabase || !currentUser?.id || !person?.id) return;
    if (person.id === currentUser.id) {
        showToast("Du kannst keinen Chat mit dir selbst beginnen.", "error");
        return;
    }

    const [u1, u2] = [currentUser.id, person.id].sort();
    let existingChat = allChatsCache.find(c => c.user1_id !== c.user2_id && [c.user1_id, c.user2_id].sort().join() === `${u1},${u2}`);

    // Neue Chats über die Datenbank-Funktion: nur mit Freunden (bestehende Chats werden wiederverwendet)
    if (!existingChat) {
        const started = await requestDirectChat(person.id, null);
        if (started.chatId) existingChat = { id: started.chatId, title: null };
        else if (!started.missing) {
            showToast(started.error, "error");
            openUserProfile(person.id);
            return;
        }
    }

    if (!existingChat) {
        const { data: fetched } = await supabase
            .from("chats")
            .select("*")
            .eq("user1_id", u1)
            .eq("user2_id", u2)
            .maybeSingle();

        if (fetched && fetched.user1_id !== fetched.user2_id) {
            existingChat = fetched;
        } else {
            const sysMsg = `${currentUsername} hat den Chat eröffnet.`;
            const { data: newChat, error: newErr } = await supabase
                .from("chats")
                .insert([{
                    user1_id: u1,
                    user2_id: u2,
                    title: null,
                    last_message: sysMsg
                }])
                .select()
                .single();

            if (!newErr && newChat) {
                await supabase.from("messages").insert([{
                    chat_id: newChat.id,
                    sender_id: currentUser.id,
                    text: sysMsg
                }]);
                existingChat = newChat;
            }
        }
    }

    if (!existingChat) {
        showToast("Der Chat konnte nicht gestartet werden.", "error");
        return;
    }
    await direktchatOeffnen(existingChat.id, person.username, existingChat.title);
}

// Neue Gruppe / neues Forum: Namen eingeben – danach öffnet sie sich und du kannst gleich Mitglieder hinzufügen
async function createNewGroup() {
    const supabase = window.supabaseClient || window.supabase;
    const forumName = await showDialog({
        icon: "fa-users",
        title: "Neue Gruppe erstellen",
        message: "Gib deiner Gruppe einen Namen. Danach kannst du direkt Mitglieder hinzufügen. Schaltest du sie später in der Gruppeninfo öffentlich, wird sie zum Forum.",
        input: { placeholder: "z. B. GT3 Setup Talk", maxLength: 50 },
        confirmText: "Gruppe erstellen",
        cancelText: "Abbrechen"
    });
    if (!forumName || !supabase || !currentUser?.id) return;

    const sysMsg = `${currentUsername} hat das Forum erstellt.`;
    const { data: createdGroup, error } = await supabase.from("chats").insert([{
        user1_id: currentUser.id,
        user2_id: currentUser.id,
        title: forumName,
        last_message: sysMsg
    }]).select().single();

    if (error || !createdGroup) {
        showToast("Fehler beim Erstellen: " + (error?.message || "Unbekannter Fehler"), "error");
        return;
    }
    await supabase.from("messages").insert([{
        chat_id: createdGroup.id,
        sender_id: currentUser.id,
        text: sysMsg
    }]);
    await loadUserChats();
    showToast(`Die Gruppe „${forumName}“ wurde erstellt.`, "success");

    hideNewChatPanel();
    if (waWelcomeScreen) waWelcomeScreen.style.display = "none";
    if (waChatActivePane) waChatActivePane.style.display = "flex";
    const groupChat = allChatsCache.find(c => c.id === createdGroup.id) || createdGroup;
    openForumChat(groupChat);
    openMemberPicker(groupChat);
}

// „Freund einladen“: Link zum GSRA Messenger zum Kopieren
async function inviteFriend() {
    const inviteLink = window.location.origin + "/messenger.html";
    const copyLink = await showDialog({
        icon: "fa-user-group",
        title: "Freund einladen",
        message: "Teile diesen Link, damit dein Freund dem GSRA Messenger beitreten kann:",
        input: { value: inviteLink, readOnly: true, maxLength: 300 },
        confirmText: "Link kopieren",
        cancelText: "Schließen"
    });
    if (copyLink) {
        navigator.clipboard.writeText(inviteLink).then(
            () => showToast("Link in die Zwischenablage kopiert.", "success"),
            () => showToast("Kopieren nicht möglich – bitte den Link markieren und kopieren.", "error")
        );
    }
}

function openForumChat(forumChat = null) {
    const chatId = forumChat?.id || officialForumChatId;
    if (!chatId) return;
    activeChatId = chatId;
    markChatAsRead(chatId);
    closeChatInfo();
    marktLeisteZeigen();

    const isOfficialAnnouncement = (chatId === officialForumChatId);
    const chatObj = forumChat || allChatsCache.find(c => c.id === chatId);
    const isFounder = Boolean(chatObj && chatObj.user1_id === currentUser.id);
    setChatHeader(
        isOfficialAnnouncement ? "fa-bullhorn icon-official" : chatIconClass(chatObj),
        forumChat?.title || "GSRA Official / Community Forum",
        isOfficialAnnouncement ? "Offizielle Ankündigungen des GSRA-Teams" : "Klicke hier für die Gruppeninfo",
        chatObj?.image_url
    );
    if (chatActions) chatActions.style.display = "flex";
    if (blockUserBtn) blockUserBtn.style.display = "none";

    // Das offizielle Forum kann weder umbenannt noch gelöscht werden – die Knöpfe erscheinen dort gar nicht erst.
    // In Gruppen entscheidet die Rolle: Gruppenadmins fügen hinzu und benennen um, löschen darf nur der Gründer.
    const showAdminButtons = !isOfficialAnnouncement && isFounder;
    if (addMemberBtn) addMemberBtn.style.display = showAdminButtons ? "" : "none";
    if (editChatTitleBtn) editChatTitleBtn.style.display = showAdminButtons ? "" : "none";
    if (deleteChatBtn) deleteChatBtn.style.display = showAdminButtons ? "" : "none";
    activeGroupMembers = [];
    window.gsraGruppen?.leeren();
    if (imageUploadInput) imageUploadInput.disabled = false;
    if (emojiToggleBtn) emojiToggleBtn.disabled = false;
    activeGroupRole = isFounder ? "admin" : null;
    window.gsraKanaele?.oeffnen(chatObj || null);
    if (!isOfficialAnnouncement && chatObj) refreshGroupMembers(chatObj);
    if (isOfficialAnnouncement && !isAdminUser) {
        if (messageInput) { messageInput.disabled = true; messageInput.placeholder = "Nur Administratoren können im offiziellen Forum schreiben."; }
    } else {
        if (messageInput) { messageInput.disabled = false; messageInput.placeholder = "Nachricht schreiben …"; }
    }

    if (chatMessages) {
        chatMessages.innerHTML = "";
    }
    loadChatMessages(chatId);
    renderChatsList();
}

// Vor dem Laden eines Chats oder Kanals: Angefangenes des bisherigen Orts merken, das des neuen wieder einsetzen
function eingabeWechseln(ort) {
    if (eingabeOrt !== ort) {
        if (eingabeOrt) {
            const rest = eingabeJetzt(), vorher = eingabeOrt;
            if (rest) chatEntwuerfe.set(vorher, rest); else chatEntwuerfe.delete(vorher);
            window.gsraAblage?.verlassen(vorher);
        }
        eingabeOrt = ort;
        eingabeSetzen(chatEntwuerfe.get(ort));
    }
    sendeknopfZeigen();
}

// Höhe des Eingabefelds an den Text anpassen
function feldhoehe() {
    if (!messageInput) return;
    messageInput.style.height = "42px";
    if (messageInput.value) messageInput.style.height = Math.min(messageInput.scrollHeight, 140) + "px";
}

// Was gerade angefangen ist: Text, Antwort, begonnene Bearbeitung und ausgewählte Dateien. null = nichts
function eingabeJetzt() {
    const text = messageInput?.value || "", dateien = imagePreviewContainer?.style.display === "flex" ? [...selectedMediaFiles] : [];
    // Bearbeiten geöffnet, aber nichts geändert: kein Entwurf – höchstens das, was vorher im Feld stand
    if (editingMessageId && text === messagesCacheMap.get(editingMessageId)?.text) return textVorBearbeiten.trim() ? { text: textVorBearbeiten } : null;
    if (!text.trim() && !replyingToId && !dateien.length) return null;
    return { text, antwort: replyingToId, autor: replyBannerAuthor?.innerText || "", zitat: replyBannerText?.innerText || "", dateien,
        ...(editingMessageId ? { bearbeitet: editingMessageId, vorher: textVorBearbeiten } : {}) };
}

// Eigene Nachricht im Eingabefeld ändern (Menü der Nachricht oder Pfeil nach oben)
function bearbeitenStarten(msg) {
    if (!messageInput || messageInput.disabled || !msg?.text) return;
    if (!editingMessageId) textVorBearbeiten = messageInput.value;
    editingMessageId = msg.id;
    messageInput.value = msg.text;
    feldhoehe();
    messageInput.focus();
    /** @type {HTMLTextAreaElement} */ (messageInput).setSelectionRange(msg.text.length, msg.text.length);
    if (editPreviewBanner) {
        document.getElementById("editBannerText").innerText = msg.text.replace(/\s+/g, " ").trim(); // mit Formatzeichen, so wie im Eingabefeld
        editPreviewBanner.style.display = "flex";
    }
}

// Eingabefeld, Antwort- und Bearbeiten-Leiste und Dateiauswahl auf einen Stand bringen (ohne Angabe: leer)
function eingabeSetzen(entwurf) {
    editingMessageId = entwurf?.bearbeitet || null;
    textVorBearbeiten = entwurf?.vorher || "";
    if (editPreviewBanner) {
        editPreviewBanner.style.display = editingMessageId ? "flex" : "none";
        if (editingMessageId) document.getElementById("editBannerText").innerText = "Deine Änderung ist noch nicht gespeichert.";
    }
    if (messageInput) {
        messageInput.value = entwurf?.text || "";
        feldhoehe();
    }
    replyingToId = entwurf?.antwort || null;
    if (replyBannerAuthor && replyBannerText && replyingToId) { replyBannerAuthor.innerText = entwurf.autor; replyBannerText.innerText = entwurf.zitat; }
    if (replyPreviewBanner) replyPreviewBanner.style.display = replyingToId ? "flex" : "none";
    if (imageUploadInput) imageUploadInput.value = "";
    if (previewThumbsList) previewThumbsList.innerHTML = "";
    if (imagePreviewContainer) imagePreviewContainer.style.display = "none";
    if (entwurf?.dateien?.length) addMediaFiles(entwurf.dateien);
    window.gsraSchreiben?.stand(); // „leise“ gilt nur für eine Nachricht
}

// Antwort, die gerade zu diesem Ort gehört – auch wenn inzwischen ein anderer Chat oder Kanal offen ist
function antwortFuer(ort) {
    return (eingabeOrt === ort ? replyingToId : chatEntwuerfe.get(ort)?.antwort) || null;
}

// Nach dem Senden: nur aufräumen, was zu diesem Ort gehört
function eingabeErledigt(ort, nurAntwort = false) {
    if (eingabeOrt !== ort) {
        const rest = chatEntwuerfe.get(ort);
        if (nurAntwort && rest?.text) chatEntwuerfe.set(ort, { ...rest, antwort: null }); else chatEntwuerfe.delete(ort);
    } else if (nurAntwort) {
        replyingToId = null;
        if (replyPreviewBanner) replyPreviewBanner.style.display = "none";
    } else {
        eingabeSetzen(textVorBearbeiten ? { text: textVorBearbeiten } : undefined);
        const rest = eingabeJetzt();
        if (rest) chatEntwuerfe.set(ort, rest); else chatEntwuerfe.delete(ort);
    }
    window.gsraAblage?.erledigt(ort);
}

// Senden-Knopf passend zum offenen Chat: gesperrt nur, solange dort gerade gesendet wird
function sendeknopfZeigen() {
    if (!sendBtn) return;
    const stand = laufendeSendungen.get(ortJetzt());
    sendBtn.disabled = stand !== undefined || (activeChatId === officialForumChatId && !isAdminUser);
    sendBtn.innerHTML = stand === undefined ? '<i class="fa-solid fa-paper-plane"></i>' : stand ? `<span class="send-progress">${escapeHtml(stand)}</span>` : '<i class="fa-solid fa-spinner fa-spin"></i>';
}

async function openChat(chatId, recipientName, chatTitle = null) {
    if (!chatId) return;
    activeChatId = chatId;
    markChatAsRead(chatId);

    const notizen = istNotizen(allChatsCache.find(c => c.id === chatId));
    const customName = getChatAlias(chatId) || chatTitle;
    const displayName = notizen ? NOTIZEN : customName ? `${customName} (${recipientName})` : `Chat mit ${recipientName}`;
    const chatObj = allChatsCache.find(c => c.id === chatId);
    const otherUserId = chatObj ? (chatObj.user1_id === currentUser.id ? chatObj.user2_id : chatObj.user1_id) : null;
    closeChatInfo();
    if (notizen) setChatHeader("fa-note-sticky icon-notizen", NOTIZEN, "Nur für dich – auf allen deinen Geräten");
    else setChatHeader("fa-user", displayName, "Klicke hier für die Kontaktinfo", otherUserId ? profileCache[otherUserId]?.avatar_url : null);
    activeGroupMembers = [];
    window.gsraGruppen?.leeren();
    activeGroupRole = null;
    window.gsraKanaele?.oeffnen(chatObj || null);
    if (typeof updateChatHeaderPresence === "function") updateChatHeaderPresence();
    marktLeisteZeigen(chatId, recipientName);

    if (chatActions) chatActions.style.display = "flex";
    if (addMemberBtn) addMemberBtn.style.display = "none";
    if (blockUserBtn) blockUserBtn.style.display = notizen ? "none" : "";
    if (editChatTitleBtn) editChatTitleBtn.style.display = notizen ? "none" : "";
    if (deleteChatBtn) deleteChatBtn.style.display = "";

    if (messageInput) { messageInput.disabled = false; messageInput.placeholder = notizen ? "Notiz schreiben …" : "Nachricht schreiben …"; }
    if (imageUploadInput) imageUploadInput.disabled = false;
    if (emojiToggleBtn) emojiToggleBtn.disabled = false;

    loadChatMessages(chatId);
    renderChatsList();
}

// Kopfzeile des Chats im WhatsApp-Stil: Bild bzw. Symbol, Name und eine Zeile darunter
function setChatHeader(iconClass, title, subtitle, avatarUrl = null) {
    if (chatHeaderAvatar) chatHeaderAvatar.innerHTML = avatarInner(window.gsraAvatarKlein(avatarUrl), iconClass);
    if (chatTitleText) chatTitleText.innerText = title;
    if (chatSubtitleText) {
        chatSubtitleText.innerText = subtitle;
        chatSubtitleText.classList.remove("is-online"); // gehörte zum vorigen Chat
    }
}

// Warum wurde eine Nachricht oder Datei abgelehnt? Verständliche Meldungen der Datenbank (Spam-Schutz, Langsam-Modus,
// Regeln, Rechte) direkt zeigen; bei Dateien nachfragen, ob die Tages- oder Monatsmenge erreicht ist (SQL 072).
window.gsraSendeGrund = async (err) => {
    const text = err?.message || "";
    if (/^(Zu viele|Langsam-Modus|In dieser Gruppe|Du bist in dieser Gruppe|In diesem Kanal|Diesen Kanal|Eine Umfrage|Jede Antwort|Die Frage|Das Ende der Umfrage|Diesen Sticker|Dieser Sticker|Ein Sticker|Eine Checkliste|Diese Checkliste|Jeder Punkt|Der Titel darf|Zu lang|Dateien müssen|Diese Sprachnachricht ist)/.test(text)) return text;
    if (!/row-level security|violates|unauthorized/i.test(text)) return "";
    const { data } = await (window.supabaseClient || window.supabase).rpc("chat_upload_block").then(r => r, () => ({ data: null }));
    if (data === "tag") return "Für heute hast du sehr viele Dateien gesendet. Morgen geht es weiter – Text kannst du weiterhin schreiben.";
    if (data === "monat") return "Du hast in den letzten 30 Tagen sehr viele Dateien gesendet. In den nächsten Tagen wird wieder Platz frei – Text kannst du weiterhin schreiben.";
    return "";
};

// Mitglieder einer Gruppe mit Rolle ("admin" = Gruppenadmin). Der Gründer ist immer Gruppenadmin – auch solange
// die Mitgliederliste (Tabelle chat_members) in der Datenbank noch nicht eingerichtet ist.
async function loadGroupMembers(chat) {
    const supabase = window.supabaseClient || window.supabase;
    let members = [];
    if (supabase) {
        const { data, error } = await supabase.from("chat_members").select("user_id, role").eq("chat_id", chat.id);
        if (!error && data) members = data.map(m => ({ user_id: m.user_id, role: m.role }));
    }
    if (!members.some(m => m.user_id === chat.user1_id)) members.push({ user_id: chat.user1_id, role: "admin" });

    const unknownIds = members.map(m => m.user_id).filter(id => !profileCache[id]);
    if (supabase && unknownIds.length > 0) {
        const { data: profiles } = await supabase.from("profiles").select("*").in("id", unknownIds);
        (profiles || []).forEach(p => {
            profileCache[p.id] = p;
            userNamesCache[p.id] = p.username || p.full_name || "Fahrer";
        });
    }
    members.forEach(m => { m.username = userNamesCache[m.user_id] || "Fahrer"; });

    // Reihenfolge wie bei WhatsApp: du zuerst, dann die Gruppenadmins, dann alle anderen alphabetisch
    const rank = (m) => (m.user_id === currentUser.id ? 0 : (m.role === "admin" ? 1 : 2));
    return members.sort((a, b) => rank(a) - rank(b) || a.username.localeCompare(b.username, "de"));
}

// Rechte in der geöffneten Gruppe (SQL 073, src/gruppen-rechte.ts). Ohne die neuen Rollen dürfen Gruppenadmins alles.
function darfInGruppe(recht) {
    const sonst = activeGroupRole === "admin" || recht === "schreiben" || recht === "dateien";
    return window.gsraGruppen?.gueltig(activeChatId) ? window.gsraGruppen.darf(recht, sonst) : sonst;
}

// Beiträge anderer löschen und Umfragen beenden: Recht in der ganzen Gruppe oder „Schreiben und moderieren“ im Kanal
function darfModerieren() {
    return Boolean(window.gsraMessenger.istGruppe(activeChatId) && (darfInGruppe("loeschen") || window.gsraKanaele?.moderiert()));
}

// Eingabefeld in Gruppen: gesperrt mit Grund (stumm, nur bestimmte Rollen) oder frei; Regeln vor dem ersten Beitrag
function gruppenEingabeZeigen(chat) {
    if (!messageInput || activeChatId !== chat.id) return;
    const sperre = window.gsraGruppen?.gueltig(chat.id) ? window.gsraGruppen.schreibSperre(window.gsraKanaele?.schreibSperre()) : null;
    messageInput.disabled = Boolean(sperre);
    messageInput.placeholder = sperre || window.gsraKanaele?.platzhalter() || "Nachricht schreiben …";
    if (imageUploadInput) imageUploadInput.disabled = Boolean(sperre) || !darfInGruppe("dateien");
    if (emojiToggleBtn) emojiToggleBtn.disabled = Boolean(sperre);
    sendeknopfZeigen();
}

// Lädt die Mitglieder der geöffneten Gruppe und zeigt die Knöpfe passend zur Rolle
async function refreshGroupMembers(chat) {
    const [members, stand] = await Promise.all([loadGroupMembers(chat), window.gsraGruppen?.laden(chat.id)]);
    if (activeChatId !== chat.id) return; // inzwischen wurde ein anderer Chat geöffnet
    activeGroupMembers = members;
    const me = members.find(m => m.user_id === currentUser.id);
    activeGroupRole = chat.user1_id === currentUser.id ? "admin" : (me ? me.role : null);

    if (addMemberBtn) addMemberBtn.style.display = darfInGruppe("einladen") ? "" : "none";
    if (editChatTitleBtn) editChatTitleBtn.style.display = darfInGruppe("gruppe") ? "" : "none";
    // Kanäle: Hat die Gruppe jetzt erst welche (oder keine mehr), zeigt der Verlauf etwas anderes
    const verlaufNeu = Boolean(window.gsraKanaele?.uebernehmen(chat.id, stand));
    gruppenEingabeZeigen(chat);
    rollenFarbenZeigen();
    if (chatSubtitleText) chatSubtitleText.innerText = members.map(m => (m.user_id === currentUser.id ? "Du" : anzeigeName(m.user_id))).join(", ");
    if (chatInfoPanel && chatInfoPanel.classList.contains("open")) renderChatInfo();
    if (typeof updateReadTicks === "function") updateReadTicks(); // Häkchen in Gruppen hängen von allen Mitgliedern ab
    const inListe = allChatsCache.find(c => c.id === chat.id), erwaehnt = Boolean(window.gsraKanaele?.erwaehnungOffen(chat.id));
    if (inListe && Boolean(inListe.erwaehnt) !== erwaehnt) { inListe.erwaehnt = erwaehnt; listeBaldZeigen(); }
    if (verlaufNeu) await loadChatMessages(chat.id);
}

// Name in der geöffneten Gruppe: Spitzname (SQL 091), sonst der echte
function anzeigeName(id) {
    return (window.gsraGruppen?.gueltig(activeChatId) && window.gsraGruppen.spitzname(id)) || userNamesCache[id] || (id === currentUser?.id ? currentUsername : "") || "Fahrer";
}
// Namen über den Nachrichten in der Farbe der höchsten Rolle
// Farbe über eine Variable: design.css dunkelt sie im hellen Modus so weit ab, dass der Name lesbar bleibt
function rollenFarbe(name, farbe) {
    if (farbe) name.style.setProperty("--rolle", farbe); else name.style.removeProperty("--rolle");
}
function rollenFarbenZeigen() {
    /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll(".msg-author[data-sender]")).forEach(name => {
        const farbe = window.gsraGruppen?.gueltig(activeChatId) ? window.gsraGruppen.farbeVon(name.dataset.sender) : "";
        rollenFarbe(name, farbe);
        name.innerText = anzeigeName(name.dataset.sender);
    });
}

// Gruppen- bzw. Kontaktinfo (WhatsApp-Stil): öffnet sich per Klick auf die Kopfzeile des Chats
function openChatInfo() {
    if (!chatInfoPanel || !activeChatId) return;
    renderChatInfo();
    chatInfoPanel.classList.add("open");
}

function closeChatInfo() {
    if (chatInfoPanel) chatInfoPanel.classList.remove("open");
}

function createInfoSection() {
    const section = document.createElement("div");
    section.className = "wa-info-section";
    return section;
}

function createInfoRow(iconClass, text, onClick, extraClass = "") {
    const row = document.createElement("button");
    row.type = "button";
    row.className = `wa-info-row ${extraClass}`.trim();
    row.innerHTML = `<i class="${iconClass}"></i><span></span>`;
    row.querySelector("span").textContent = text;
    row.addEventListener("click", onClick);
    return row;
}

const AUTO_DELETE_LABELS = { 3600: "1 Stunde", 86400: "1 Tag", 604800: "7 Tage", 2592000: "30 Tage" };

// Selbstlöschende Nachrichten einstellen – gilt für neue Nachrichten ab jetzt, alle im Chat sehen einen Hinweis
async function chooseAutoDelete(chat) {
    const supabase = window.supabaseClient || window.supabase;
    const choice = await showDialog({
        icon: "fa-stopwatch",
        title: "Selbstlöschende Nachrichten",
        message: "Neue Nachrichten in diesem Chat verschwinden nach der gewählten Zeit – bei allen. Ältere Nachrichten bleiben. "
            + "Zum Schutz vor Missbrauch bewahrt die GSRA eine Kopie für die Prüfung von Meldungen auf (nur Admins, höchstens 180 Tage).",
        choices: [
            { value: "aus", text: "Aus" }, { value: 3600, text: "1 Stunde" }, { value: 86400, text: "1 Tag" },
            { value: 604800, text: "7 Tage" }, { value: 2592000, text: "30 Tage" }
        ],
        cancelText: "Abbrechen"
    });
    if (choice === null || choice === undefined) return;
    const seconds = choice === "aus" ? null : Number(choice);
    const { error } = await supabase.rpc("chat_set_auto_delete", { _chat: chat.id, _seconds: seconds });
    if (error) {
        const missing = /could not find the function|schema cache/i.test(error.message || "");
        return showToast(missing ? "Selbstlöschende Nachrichten sind gleich verfügbar (Datenbank wird aktualisiert)." : gsraFriendlyError(error.message), "error");
    }
    chat.auto_delete_seconds = seconds;
    showToast(seconds ? `Neue Nachrichten verschwinden nach ${AUTO_DELETE_LABELS[seconds]}.` : "Selbstlöschende Nachrichten sind aus.", "success");
    renderChatInfo();
}

// Abgelaufene Nachrichten sofort ausblenden (die Datenbank löscht sie spätestens 5 Minuten später)
const isExpiredMessage = (msg) => Boolean(msg?.expires_at) && new Date(msg.expires_at).getTime() <= Date.now();
setInterval(() => {
    document.querySelectorAll("[data-expires]").forEach(el => {
        if (new Date(/** @type {HTMLElement} */ (el).dataset.expires).getTime() > Date.now()) return;
        const tag = el.closest(".chat-day-group");
        el.remove();
        if (tag && !tag.querySelector(".message-bubble")) tag.remove();
    });
    tageBeschriften();
}, 30000);

function renderChatInfo() {
    const chat = allChatsCache.find(c => c.id === activeChatId);
    if (!chat || !chatInfoBody) return;
    const isOfficial = isOfficialForum(chat.id), notizen = istNotizen(chat);
    const isDirect = chat.user1_id !== chat.user2_id;
    const isGroup = !isOfficial && !isDirect && !notizen;
    const isAdmin = isGroup && activeGroupRole === "admin";
    const darfVerwalten = isGroup && darfInGruppe("gruppe");
    const otherUserId = isDirect ? (chat.user1_id === currentUser.id ? chat.user2_id : chat.user1_id) : null;
    const otherName = otherUserId ? (userNamesCache[otherUserId] || "Fahrer") : "";
    const alias = isDirect ? getChatAlias(chat.id) : null;
    const memberCount = `${activeGroupMembers.length} ${activeGroupMembers.length === 1 ? "Mitglied" : "Mitglieder"}`;

    if (chatInfoHeading) chatInfoHeading.innerText = notizen ? NOTIZEN : isDirect ? "Kontaktinfo" : (isOfficial ? "Kanalinfo" : "Gruppeninfo");
    chatInfoBody.replaceChildren();

    // Kopfbereich: großes Bild bzw. Symbol, Name und Art des Chats
    const avatarUrl = isDirect ? profileCache[otherUserId]?.avatar_url : chat.image_url;
    const otherGsraId = isDirect ? profileCache[otherUserId]?.gsra_id : null;
    const hero = document.createElement("div");
    hero.className = "wa-info-hero";
    hero.innerHTML = `
        <div class="wa-avatar wa-info-avatar">${avatarInner(avatarUrl, chatIconClass(chat))}</div>
        <div class="wa-info-name"></div>
        <div class="wa-info-meta"></div>
    `;
    hero.querySelector(".wa-info-name").textContent = notizen ? NOTIZEN : isDirect ? (alias || otherName) : (isOfficial ? "GSRA Official / Community Forum" : chat.title);
    hero.querySelector(".wa-info-meta").textContent = notizen ? "Nur du siehst, was hier steht." : isOfficial
        ? "Offizieller Kanal · alle GSRA-Mitglieder"
        : (isDirect ? `${alias ? `~ ${otherName}` : "GSRA-Mitglied"}${otherGsraId ? ` · ID #${String(otherGsraId).padStart(6, "0")}` : ""}`
            : `${chat.is_public ? "Öffentliches Forum" : "Private Gruppe"} · ${memberCount}`);
    chatInfoBody.appendChild(hero);

    // Beschreibung (Gruppen & offizielles Forum) – Gruppenadmins bzw. beim Forum die Website-Admins können sie bearbeiten
    const canEditProfile = darfVerwalten || (isOfficial && isAdminUser);
    // Klick aufs Bild bzw. Symbol: vergrößern – Admins können es auch auswählen, ändern oder löschen
    if (typeof setupInfoAvatar === "function") setupInfoAvatar(hero.querySelector(".wa-info-avatar"), chat, { avatarUrl, canEdit: canEditProfile && socialReady && !isDirect });
    if (!isDirect && !notizen) {
        const about = createInfoSection();
        const text = document.createElement("p");
        text.className = "wa-info-text";
        text.textContent = chat.description || (isOfficial
            ? "Hier veröffentlicht das GSRA-Team Ankündigungen, Plattform-Updates, Reglement-Änderungen und Event-Infos. Schreiben können nur Administratoren – für den Austausch nutzt du deine Chats und Gruppen."
            : "Noch keine Beschreibung.");
        about.appendChild(text);
        if (canEditProfile && socialReady) {
            about.appendChild(createInfoRow("fa-solid fa-align-left", "Beschreibung bearbeiten", () => editGroupDescription(chat)));
            const imageNoun = isGroup && !chat.is_public ? "Gruppenbild" : "Forenbild";
            about.appendChild(createInfoRow("fa-solid fa-image", chat.image_url ? `${imageNoun} ändern` : `${imageNoun} hinzufügen`, () => changeGroupImage(chat)));
            if (isGroup) {
                about.appendChild(createInfoRow(chat.is_public ? "fa-solid fa-lock" : "fa-solid fa-globe",
                    chat.is_public ? "Wieder privat machen (wird zur Gruppe)" : "Öffentlich machen (wird zum Forum)", () => toggleGroupPublic(chat)));
            }
        }
        chatInfoBody.appendChild(about);
    }

    const general = createInfoSection();
    const isFav = userFavorites.has(chat.id);
    general.appendChild(createInfoRow("fa-solid fa-star", isFav ? "Aus Favoriten entfernen" : "Zu Favoriten hinzufügen", async () => {
        await toggleFavorite(chat.id);
        renderChatInfo();
    }, isFav ? "favorited" : ""));
    if (isDirect) general.appendChild(createInfoRow("fa-solid fa-id-card", `Profil von ${otherName} ansehen`, () => openUserProfile(otherUserId, { chatId: chat.id })));
    if (isDirect) general.appendChild(createInfoRow("fa-solid fa-pen", "Chat umbenennen (nur für dich sichtbar)", () => editChatTitleBtn?.click()));
    if (darfVerwalten) general.appendChild(createInfoRow("fa-solid fa-pen", "Gruppennamen ändern", () => editChatTitleBtn?.click()));
    if (window.gsraChatExtras && "kanal_stand" in chat && !notizen) {
        const stumm = istStumm(chat);
        general.appendChild(createInfoRow(`fa-solid ${stumm ? "fa-bell-slash" : "fa-bell"}`, window.gsraChatExtras.stummText(chat), async () => {
            if (!await window.gsraChatExtras.stummschalten(chat)) return;
            updateGlobalUnreadState();
            renderChatsList();
            renderChatInfo();
        }, stumm ? "favorited" : ""));
    }
    if (window.gsraLesen) general.appendChild(createInfoRow("fa-solid fa-magnifying-glass", "Im Chat suchen", () => { closeChatInfo(); window.gsraLesen.suche(); }));
    if (window.gsraChatExtras) general.appendChild(createInfoRow("fa-solid fa-photo-film", "Medien, Links und Setups", () => window.gsraChatExtras.medienUebersicht(chat)));
    if (window.gsraThemen?.moeglich(chat.id)) general.appendChild(createInfoRow("fa-solid fa-comments", "Themen der Gruppe", () => { closeChatInfo(); window.gsraThemen.uebersicht(); }));
    for (const [icon, text, tun, an] of window.gsraOrdnung?.infoZeilen(chat) ?? []) general.appendChild(createInfoRow(`fa-solid ${icon}`, text, tun, an ? "favorited" : ""));
    // Rollen, Rechte, Kanäle, Langsam-Modus, Regeln und Sperren (SQL 073 und 079)
    if (isGroup && window.gsraGruppen?.gueltig(chat.id)) {
        if (window.gsraGruppen.verwaltet()) {
            general.appendChild(createInfoRow("fa-solid fa-user-shield", "Rollen und Einstellungen",
                () => window.gsraGruppen.einstellungenOeffnen(chat, () => activeGroupMembers, () => refreshGroupMembers(chat))));
        }
        for (const p of window.gsraGruppen.fuerMich(chat, () => refreshGroupMembers(chat))) general.appendChild(createInfoRow(`fa-solid ${p.icon}`, p.text, p.handler));
        if (window.gsraGruppen.hatRegeln()) {
            general.appendChild(createInfoRow("fa-solid fa-scroll", "Regeln ansehen", () => window.gsraGruppen.regelnZeigen(chat, () => gruppenEingabeZeigen(chat))));
        }
    }
    // Selbstlöschende Nachrichten (SQL 047): Einzelchat beide, Gruppe nur Gruppenadmins, offizielles Forum nie
    if (!isOfficial) {
        const timerText = `Selbstlöschende Nachrichten: ${AUTO_DELETE_LABELS[chat.auto_delete_seconds] || "Aus"}`;
        general.appendChild(createInfoRow("fa-solid fa-stopwatch", timerText, () => {
            if (isGroup && !isAdmin) return showToast("Das können nur Gruppenadmins einstellen.", "info");
            chooseAutoDelete(chat);
        }, chat.auto_delete_seconds ? "favorited" : ""));
    }
    chatInfoBody.appendChild(general);

    if (isGroup) {
        const membersSection = createInfoSection();
        membersSection.appendChild(createSectionTitle(memberCount));
        if (darfInGruppe("einladen")) {
            const addRow = createPersonRow("Mitglied hinzufügen", { icon: "fa-user-plus", accent: true });
            addRow.addEventListener("click", () => openMemberPicker(chat));
            membersSection.appendChild(addRow);
        }
        if (window.gsraGruppen?.gueltig(chat.id) && window.gsraGruppen.kannEinladen()) {
            const linkRow = createPersonRow("Per Link einladen", { icon: "fa-link", accent: true });
            linkRow.addEventListener("click", () => window.gsraGruppen.einladen(chat));
            membersSection.appendChild(linkRow);
        }
        for (const teil of window.gsraGruppen?.gueltig(chat.id) ? window.gsraGruppen.abschnitte(activeGroupMembers) : [{ titel: "", farbe: "", leute: activeGroupMembers }]) {
            if (teil.titel) {
                const titel = createSectionTitle(`${teil.titel} – ${teil.leute.length}`);
                titel.classList.add("wa-rollen-titel");
                if (teil.farbe) rollenFarbe(titel, teil.farbe);
                membersSection.appendChild(titel);
            }
            teil.leute.forEach(member => membersSection.appendChild(createMemberRow(chat, member, isAdmin)));
        }
        chatInfoBody.appendChild(membersSection);
    }

    const dangerSection = createInfoSection();
    if (notizen) {
        dangerSection.appendChild(createInfoRow("fa-solid fa-trash", "Alle Notizen löschen", () => deleteChatBtn?.click(), "danger"));
    } else if (isDirect) {
        if (socialReady) dangerSection.appendChild(createInfoRow("fa-solid fa-flag", `${otherName} melden`, () => openReportDialog(otherUserId, { chatId: chat.id }), "danger"));
        dangerSection.appendChild(createInfoRow("fa-solid fa-ban", `${otherName} blockieren`, () => blockUserBtn?.click(), "danger"));
        dangerSection.appendChild(createInfoRow("fa-solid fa-trash", "Chat löschen", () => deleteChatBtn?.click(), "danger"));
    } else if (isGroup && chat.user1_id === currentUser.id) {
        dangerSection.appendChild(createInfoRow("fa-solid fa-trash", "Gruppe löschen", () => deleteChatBtn?.click(), "danger"));
    } else if (isGroup && activeGroupRole) {
        dangerSection.appendChild(createInfoRow("fa-solid fa-right-from-bracket", "Gruppe verlassen", () => leaveGroup(chat), "danger"));
    }
    if (dangerSection.hasChildNodes()) chatInfoBody.appendChild(dangerSection);
}

// Mitglied in der Gruppeninfo. Klick öffnet ein Menü: Nachricht schreiben; Gruppenadmins können zusätzlich Admins
// ernennen/entfernen und Mitglieder entfernen (der Gründer bleibt immer Gruppenadmin und Mitglied).
function createMemberRow(chat, member, iAmAdmin) {
    const isMe = member.user_id === currentUser.id;
    const spitz = window.gsraGruppen?.gueltig(chat.id) ? window.gsraGruppen.spitzname(member.user_id) : "";
    const row = createPersonRow(isMe ? "Du" : spitz || member.username, { note: [chat.user1_id === member.user_id ? "Gründer" : member.role === "admin" ? "Gruppenadmin" : "", spitz ? `eigentlich ${member.username}` : ""].filter(Boolean).join(" · "), avatarUrl: profileCache[member.user_id]?.avatar_url });
    row.classList.add("wa-member-row");
    if (window.gsraGruppen?.gueltig(chat.id)) {
        const farbe = window.gsraGruppen.farbeVon(member.user_id), schilder = window.gsraGruppen.schilder(member.user_id);
        if (farbe) rollenFarbe(row.querySelector(".wa-chat-name"), farbe);
        if (schilder) row.querySelector(".wa-chat-info").appendChild(schilder);
    }
    if (isMe) {
        row.style.cursor = "default";
        row.removeAttribute("tabindex"); // hier gibt es nichts zu öffnen
        row.removeAttribute("role");
        return row;
    }

    const menu = document.createElement("div");
    menu.className = "wa-menu";
    const addMenuItem = (iconClass, text, handler, danger = false) => {
        const item = document.createElement("button");
        item.type = "button";
        if (danger) item.className = "danger";
        item.innerHTML = `<i class="fa-solid ${iconClass}"></i><span></span>`;
        item.querySelector("span").textContent = text;
        item.addEventListener("click", (e) => {
            e.stopPropagation();
            menu.classList.remove("open");
            handler();
        });
        menu.appendChild(item);
    };
    addMenuItem("fa-id-card", "Profil ansehen", () => openUserProfile(member.user_id, { chatId: chat.id }));
    addMenuItem("fa-comment", `Nachricht an ${member.username}`, () => {
        closeChatInfo();
        openDirectChatWith({ id: member.user_id, username: member.username });
    });
    if (iAmAdmin && member.user_id !== chat.user1_id) {
        if (member.role === "admin") addMenuItem("fa-user-shield", "Als Gruppenadmin entfernen", () => setGroupRole(chat, member, "member"));
        else addMenuItem("fa-user-shield", "Zum Gruppenadmin ernennen", () => setGroupRole(chat, member, "admin"));
    }
    const punkte = window.gsraGruppen?.gueltig(chat.id) ? window.gsraGruppen.menue(chat, member, () => refreshGroupMembers(chat)) : [];
    punkte.filter(p => !p.danger).forEach(p => addMenuItem(p.icon, p.text, p.handler));
    if (member.user_id !== chat.user1_id && darfInGruppe("entfernen") && (iAmAdmin || window.gsraGruppen?.ueber(member.user_id))) {
        addMenuItem("fa-user-minus", `${member.username} entfernen`, () => removeGroupMember(chat, member), true);
    }
    punkte.filter(p => p.danger).forEach(p => addMenuItem(p.icon, p.text, p.handler, true));
    row.appendChild(menu);

    row.addEventListener("click", (e) => {
        e.stopPropagation();
        const wasOpen = menu.classList.contains("open");
        document.querySelectorAll(".wa-member-row .wa-menu.open").forEach(m => m.classList.remove("open"));
        if (wasOpen) return;
        menu.classList.remove("open-up");
        menu.classList.add("open");
        // Passt das Menü unten nicht mehr in die Info, klappt es nach oben auf
        if (chatInfoBody && menu.getBoundingClientRect().bottom > chatInfoBody.getBoundingClientRect().bottom) menu.classList.add("open-up");
    });
    return row;
}

// Auswahlfenster für Personen im GSRA-Dialogdesign: Suche über alle GSRA-Mitglieder, Kontakte zuerst
function showPeoplePicker({ icon, title, message, excludeIds, onPick, friendsOnly = false }) {
    const overlay = document.createElement("div");
    overlay.className = "gsra-dialog-overlay";
    overlay.innerHTML = `
        <div class="gsra-dialog gsra-people-dialog" role="dialog" aria-modal="true">
            <button type="button" class="gsra-dialog-close" title="Schließen"><i class="fa-solid fa-xmark"></i></button>
            <div class="gsra-dialog-icon"><i class="fa-solid ${icon}"></i></div>
            <h3 class="gsra-dialog-title"></h3>
            <p class="gsra-dialog-message"></p>
            <input type="text" class="gsra-dialog-input" placeholder="Namen suchen" autocomplete="off" maxlength="60">
            <div class="gsra-people-list"></div>
        </div>`;
    overlay.querySelector(".gsra-dialog-title").textContent = title;
    overlay.querySelector(".gsra-dialog-message").textContent = message;
    const input = overlay.querySelector(".gsra-dialog-input");
    const list = overlay.querySelector(".gsra-people-list");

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
    let searchTimer = null;
    const refresh = () => renderPeopleList(list, input.value, onPick, excludeIds, { friendsOnly });
    input.addEventListener("input", () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(refresh, 200);
    });
    overlay.querySelector(".gsra-dialog-close").addEventListener("click", close);
    overlay.addEventListener("mousedown", (e) => {
        if (e.target === overlay) close();
    });
    document.addEventListener("keydown", onKey, true);
    document.body.appendChild(overlay);
    refresh();
    input.focus();
}

// „Mitglied hinzufügen“: Personen suchen und per Klick hinzufügen – das Fenster bleibt offen, so gehen auch mehrere
function openMemberPicker(chat) {
    const excludeIds = new Set([currentUser.id, chat.user1_id, ...activeGroupMembers.map(m => m.user_id)]);
    showPeoplePicker({
        icon: "fa-user-plus",
        title: "Mitglied hinzufügen",
        message: socialReady ? `Wen möchtest du zu „${chat.title}“ hinzufügen? Hinzufügen kannst du deine Freunde.` : `Wen möchtest du zu „${chat.title}“ hinzufügen?`,
        excludeIds,
        friendsOnly: socialReady,
        onPick: async (person, row) => {
            if (row.classList.contains("wa-person-added")) return;
            if (await addGroupMember(chat, person)) {
                excludeIds.add(person.id);
                row.classList.add("wa-person-added");
                const note = document.createElement("span");
                note.className = "wa-person-note";
                note.textContent = "Hinzugefügt";
                row.appendChild(note);
            }
        }
    });
}

// Mitgliederverwaltung über Datenbank-Funktionen: Sie prüfen die Rolle und schreiben die Systemnachricht in den Chat.
// Fehlen die Funktionen noch (SQL nicht eingespielt), gibt es statt der technischen Meldung einen klaren Hinweis.
function memberErrorText(error) {
    return /could not find the function|schema cache/i.test(error?.message || "")
        ? "Die Mitgliederverwaltung ist in der Datenbank noch nicht eingerichtet."
        : error?.message;
}

async function addGroupMember(chat, person) {
    const supabase = window.supabaseClient || window.supabase;
    if (!supabase) return false;
    const { error } = await supabase.rpc("add_group_member", { _chat_id: chat.id, _user_id: person.id });
    if (error) {
        showToast(`${person.username} konnte nicht hinzugefügt werden: ${memberErrorText(error)}`, "error");
        return false;
    }
    showToast(`${person.username} wurde zur Gruppe hinzugefügt.`, "success");
    await refreshGroupMembers(chat);
    if (activeChatId === chat.id) loadChatMessages(chat.id);
    return true;
}

async function removeGroupMember(chat, member) {
    const supabase = window.supabaseClient || window.supabase;
    if (!supabase) return;
    const confirmed = await showDialog({
        icon: "fa-user-minus",
        title: "Mitglied entfernen?",
        message: `Möchtest du ${member.username} aus „${chat.title}“ entfernen?`,
        confirmText: "Entfernen",
        cancelText: "Abbrechen",
        danger: true
    });
    if (!confirmed) return;
    const { error } = await supabase.rpc("remove_group_member", { _chat_id: chat.id, _user_id: member.user_id });
    if (error) {
        showToast(`${member.username} konnte nicht entfernt werden: ${memberErrorText(error)}`, "error");
        return;
    }
    showToast(`${member.username} wurde aus der Gruppe entfernt.`, "success");
    await refreshGroupMembers(chat);
    if (activeChatId === chat.id) loadChatMessages(chat.id);
}

async function setGroupRole(chat, member, role) {
    const supabase = window.supabaseClient || window.supabase;
    if (!supabase) return;
    const { error } = await supabase.rpc("set_group_member_role", { _chat_id: chat.id, _user_id: member.user_id, _role: role });
    if (error) {
        showToast(`Die Rolle konnte nicht geändert werden: ${memberErrorText(error)}`, "error");
        return;
    }
    showToast(role === "admin" ? `${member.username} ist jetzt Gruppenadmin.` : `${member.username} ist kein Gruppenadmin mehr.`, "success");
    await refreshGroupMembers(chat);
}

async function leaveGroup(chat) {
    const supabase = window.supabaseClient || window.supabase;
    if (!supabase) return;
    const confirmed = await showDialog({
        icon: "fa-right-from-bracket",
        title: "Gruppe verlassen?",
        message: `Möchtest du „${chat.title}“ wirklich verlassen? Du siehst die Gruppe danach nicht mehr, bis dich ein Gruppenadmin wieder hinzufügt.`,
        confirmText: "Verlassen",
        cancelText: "Abbrechen",
        danger: true
    });
    if (!confirmed) return;
    const { error } = await supabase.rpc("remove_group_member", { _chat_id: chat.id, _user_id: currentUser.id });
    if (error) {
        showToast(`Du konntest die Gruppe nicht verlassen: ${memberErrorText(error)}`, "error");
        return;
    }
    chatSchliessen();
    await loadUserChats();
    showToast(`Du hast „${chat.title}“ verlassen.`, "success");
}

// Lange Chats seitenweise laden (Sicherheitsbericht Nr. 16, Teil 2):
//  * Beim Öffnen die neuesten 100 Nachrichten. Wer nach oben scrollt und nur noch etwa 20 Nachrichten vom Anfang
//    entfernt ist, bekommt automatisch die nächsten 100 – ohne Knopf, die Leseposition bleibt stehen.
//  * Neue und geänderte Nachrichten kommen direkt aus der Live-Verbindung (nachrichtLive). Der Verlauf wird dafür
//    nicht neu abgefragt – bei vielen Lesern in einem Forum spart das sehr viele Datenbank-Abfragen.
const MESSAGE_PAGE = 100;
const PRELOAD_DISTANCE = 20;
let messageWindow = { chatId: null, sicht: null, hasOlder: false, messages: [], loadingOlder: false, failed: false };
let olderObserver = null;

const byCreatedAt = (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime();

const AUFFRISCHEN = 1000;
// Nicht geladen ist nicht leer: Hinweis statt „Schreibe die erste Nachricht …“
function verlaufFehlt(chatId) {
    if (!chatMessages || messageWindow.messages.length) return;
    chatMessages.innerHTML = '<p class="chat-placeholder" role="alert" style="text-align: center; color: var(--text-muted); margin: auto;">Der Verlauf konnte gerade nicht geladen werden.<br><button type="button" class="chat-list-retry">Erneut versuchen</button></p>';
    chatMessages.querySelector("button").addEventListener("click", () => { if (chatId === activeChatId) loadChatMessages(chatId); });
}
// null = inzwischen ist ein anderer Chat offen. Fund 24.12.: Eine späte Antwort zeigte sonst den Verlauf des vorigen Chats an.
async function fetchMessageWindow(supabase, chatId) {
    const sicht = sichtJetzt(), base = () => nurDieserKanal(supabase.from("messages").select("*").eq("chat_id", chatId), chatId);
    const oldest = messageWindow.sicht === sicht && messageWindow.messages.length ? messageWindow.messages[0].created_at : null;
    // Derselbe Chat: den schon geladenen Ausschnitt auffrischen (ältere Seiten bleiben erhalten); erstes Öffnen: die neueste Seite
    // Beim Auffrischen vom Ende her: Mehr als 1000 Zeilen gibt die Datenbank nicht heraus – sonst fehlten die neuesten
    const { data, error } = oldest
        ? await base().gte("created_at", oldest).order("created_at", { ascending: false }).limit(AUFFRISCHEN)
        : await base().order("created_at", { ascending: false }).limit(MESSAGE_PAGE + 1);
    if (sicht !== sichtJetzt()) return null;
    if (oldest) {
        if (data?.length === AUFFRISCHEN) messageWindow.hasOlder = true;
        return data ? data.reverse() : messageWindow.messages;
    }
    if (error) {
        verlaufFehlt(chatId);
        return null;
    }
    const rows = data || [];
    messageWindow = { chatId, sicht, hasOlder: rows.length > MESSAGE_PAGE, messages: [], loadingOlder: false, failed: false };
    return rows.slice(0, MESSAGE_PAGE).reverse();
}

// Live: nur die eine Nachricht einarbeiten. false = nichts zu tun (schon bekannt oder älter als der geladene Ausschnitt)
function applyRealtimeChange(meldung) {
    const list = messageWindow.messages, i = list.findIndex(m => m.id === meldung.new.id);
    if (i >= 0) {
        // Sehr lange, unveränderte Texte fehlen in Änderungsmeldungen – deshalb ergänzen statt ersetzen
        const zeile = { ...list[i], ...meldung.new };
        if (JSON.stringify(zeile) === JSON.stringify(list[i])) return false;
        list[i] = zeile;
    } else if (meldung.eventType === "INSERT") list.push(meldung.new);
    else return false;
    list.sort(byCreatedAt);
    return true;
}

// Meldung für den geöffneten Chat. Kommt sie, während der Verlauf noch lädt, wird sie danach noch einmal eingearbeitet.
let verlaufLaedt = 0, liveWartend = [];
async function offenenChatLive(meldung) {
    const chatId = meldung.new.chat_id;
    if (chatId !== activeChatId) return;
    if (window.gsraKanaele && !window.gsraKanaele.passt(meldung.new)) { // aus einem anderen Kanal dieser Gruppe: nur dort den Punkt setzen
        window.gsraKanaele.anderswo(meldung);
        const chat = allChatsCache.find(c => c.id === chatId);
        if (chat) chat.erwaehnt = window.gsraKanaele.erwaehnungOffen(chatId);
        return;
    }
    if (verlaufLaedt) liveWartend.push(meldung);
    window.gsraThemen?.stand(meldung.new);
    if (messageWindow.sicht !== sichtJetzt() || !applyRealtimeChange(meldung)) return;
    if (meldung.eventType === "INSERT") window.gsraKanaele?.hier(meldung.new);
    const eigene = String(meldung.new.sender_id) === String(currentUser?.id), neu = meldung.eventType === "INSERT";
    await showMessageWindow(window.supabaseClient || window.supabase, chatId, messageWindow.messages, eigene && neu ? "bottom" : "live");
    if (neu) window.gsraMarkt?.leisteAuffrischen(chatId); // „Bewerten ab …“, „Verkauft“
    if (neu && !eigene && typeof scheduleMarkRead === "function") scheduleMarkRead();
}

// Zitierte Nachrichten, die weiter oben im Verlauf liegen, gezielt nachladen (nur für die Zitat-Anzeige).
// Einmal gefundene merkt sich der Chat – neue Nachrichten fragen sie nicht jedes Mal erneut ab.
const replyTargetCache = { chatId: null, map: new Map() };
async function loadReplyTargets(supabase, messages) {
    if (replyTargetCache.chatId !== messageWindow.chatId) replyTargetCache.chatId = messageWindow.chatId, replyTargetCache.map = new Map();
    replyTargetCache.map.forEach((m, id) => { if (!messagesCacheMap.has(id)) messagesCacheMap.set(id, m); });
    const missing = [...new Set(messages.map(m => m.reply_to).filter(id => id && !messagesCacheMap.has(id)))].slice(0, 200);
    if (!missing.length) return;
    const { data } = await supabase.from("messages").select("*").in("id", missing);
    (data || []).forEach(m => { messagesCacheMap.set(m.id, m); replyTargetCache.map.set(m.id, m); });
}

// scroll: „bottom“ = ans Ende (Öffnen), „keep“ = Leseposition halten (ältere geladen),
// „live“ = Echtzeit: unten bleiben, wer unten war – wer weiter oben liest, wird nicht weggerissen
async function showMessageWindow(supabase, chatId, messages, scroll = "bottom") {
    const sicht = sichtJetzt();
    messageWindow.chatId = chatId;
    messageWindow.messages = messages;
    messagesCacheMap.clear();
    messages.forEach(m => messagesCacheMap.set(m.id, m));
    await loadReplyTargets(supabase, messages);
    const before = { height: chatMessages.scrollHeight, top: chatMessages.scrollTop, atBottom: chatMessages.scrollHeight - chatMessages.scrollTop - chatMessages.clientHeight < 120 };
    // Von einem neueren Aufbau überholt: dessen Ansicht nicht verstellen
    if (await renderMessages(messages, chatId) === false || sicht !== sichtJetzt()) return;
    if (scroll === "keep") chatMessages.scrollTop = chatMessages.scrollHeight - before.height + before.top;
    else if (scroll === "live" && !before.atBottom) chatMessages.scrollTop = before.top;
    window.gsraLesen?.gezeichnet();
}

async function loadChatMessages(chatId) {
    const supabase = window.supabaseClient || window.supabase;
    if (!supabase || !chatId) return;
    eingabeWechseln(ortJetzt());
    if (typeof onChatOpened === "function") onChatOpened(chatId); // Häkchen & „gelesen“
    forumLiveHoeren(chatId);

    // Anderer Chat oder Kanal: wieder mit der neuesten Seite beginnen; derselbe behält bereits geladene ältere Nachrichten
    const sameChat = messageWindow.sicht === sichtJetzt();
    if (!sameChat) messageWindow = { chatId: null, sicht: null, hasOlder: false, messages: [], loadingOlder: false, failed: false };
    verlaufLaedt++;
    const messages = await fetchMessageWindow(supabase, chatId).finally(() => { verlaufLaedt--; });
    if (messages) {
        messageWindow.messages = messages;
        liveWartend.forEach(m => { if (m.new.chat_id === chatId && (!window.gsraKanaele || window.gsraKanaele.passt(m.new))) applyRealtimeChange(m); });
        await showMessageWindow(supabase, chatId, messageWindow.messages, sameChat ? "live" : "bottom");
    }
    if (!verlaufLaedt) liveWartend = [];
}

// Ältere Nachrichten: die nächste Seite davor holen und vorne anfügen, Leseposition beibehalten
async function loadOlderMessages() {
    const supabase = window.supabaseClient || window.supabase;
    const chatId = activeChatId, sicht = sichtJetzt();
    const oldest = messageWindow.messages[0]?.created_at;
    if (!supabase || !chatId || messageWindow.sicht !== sicht || !messageWindow.hasOlder || !oldest || messageWindow.loadingOlder) return false;
    messageWindow.loadingOlder = true;
    messageWindow.failed = false;
    setOlderLoaderState();
    const { data, error } = await nurDieserKanal(supabase.from("messages").select("*").eq("chat_id", chatId), chatId)
        .lt("created_at", oldest).order("created_at", { ascending: false }).limit(MESSAGE_PAGE + 1);
    messageWindow.loadingOlder = false;
    if (sicht !== sichtJetzt() || messageWindow.sicht !== sicht) return false;
    if (error) {
        messageWindow.failed = true;
        setOlderLoaderState();
        return false;
    }
    const rows = data || [];
    const known = new Set(messageWindow.messages.map(m => m.id));
    const older = rows.slice(0, MESSAGE_PAGE).reverse().filter(m => !known.has(m.id));
    // Nichts Neues dabei: Anfang erreicht – nicht endlos weiter nachladen
    messageWindow.hasOlder = rows.length > MESSAGE_PAGE && older.length > 0;
    await showMessageWindow(supabase, chatId, [...older, ...messageWindow.messages], "keep");
    return older.length > 0;
}

// Anzeige ganz oben im Verlauf: lädt gerade / Fehler mit „Erneut versuchen“
function setOlderLoaderState() {
    const loader = chatMessages?.querySelector(".chat-load-older");
    if (!loader) return;
    if (messageWindow.failed) {
        loader.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> Ältere Nachrichten konnten nicht geladen werden. <button type="button">Erneut versuchen</button>';
        loader.querySelector("button").addEventListener("click", () => loadOlderMessages());
    } else {
        loader.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Ältere Nachrichten werden geladen …';
    }
}

// Beobachtet die Nachricht etwa 20 Plätze vom Anfang: kommt sie ins Bild, lädt die nächste Seite
function watchForOlderMessages() {
    if (olderObserver) olderObserver.disconnect();
    olderObserver = null;
    if (!messageWindow.hasOlder || !chatMessages || typeof IntersectionObserver === "undefined") return;
    // Nachrichten liegen in Tagesgruppen (Datums-Leiste klebt oben) – gezählt werden die Nachrichten selbst
    const bubbles = [...chatMessages.querySelectorAll(":scope > .chat-day-group > div:not(.chat-day-separator), :scope > div:not(.chat-load-older):not(.chat-day-group)")];
    const trigger = bubbles[Math.min(PRELOAD_DISTANCE, bubbles.length - 1)];
    if (!trigger) return;
    olderObserver = new IntersectionObserver((entries) => {
        if (entries.some(e => e.isIntersecting) && !messageWindow.failed) loadOlderMessages();
    }, { root: chatMessages, rootMargin: "200px 0px 0px 0px" });
    olderObserver.observe(trigger);
}

// Zitat antippen: liegt die Nachricht weiter oben, wird bis dorthin nachgeladen (höchstens 10 Seiten)
async function jumpToMessage(id) {
    const chatId = activeChatId;
    // Liegt sie in einem anderen Kanal oder in einem Thema, zuerst dorthin wechseln
    if (!document.getElementById(`msg-${id}`)) await window.gsraKanaele?.dorthin(id);
    for (let pages = 0, waits = 0; pages <= 10 && waits < 100 && chatId === activeChatId;) {
        const target = document.getElementById(`msg-${id}`);
        if (target) {
            target.scrollIntoView({ behavior: "smooth", block: "center" });
            target.classList.add("message-highlight");
            setTimeout(() => target.classList.remove("message-highlight"), 1500);
            return;
        }
        if (!messageWindow.hasOlder) break;
        // Läuft das automatische Nachladen gerade, kurz abwarten statt aufzugeben
        if (messageWindow.loadingOlder) { waits++; await new Promise(r => setTimeout(r, 100)); continue; }
        pages++;
        if (!(await loadOlderMessages()) && !messageWindow.hasOlder) break;
    }
    if (chatId === activeChatId) showToast(messageWindow.hasOlder ? "Diese Nachricht liegt weit zurück. Über die Lupe oben kommst du mit dem Kalender dorthin." : "Diese Nachricht ist nicht mehr verfügbar.", "info");
}

// Stellt die persönliche Willkommensnachricht (Zeitpunkt = Registrierung) immer als oberste Nachricht ins offizielle Forum
function withWelcomeMessage(messages, chatId) {
    if (!chatId || chatId !== officialForumChatId || !currentUser?.created_at) return messages;
    // Erst ganz oben im Verlauf (wenn keine älteren Nachrichten mehr nachzuladen sind)
    if (messageWindow.chatId === chatId && messageWindow.hasOlder) return messages;
    const welcomeMsg = {
        id: WELCOME_MESSAGE_ID,
        chat_id: chatId,
        sender_id: null,
        created_at: currentUser.created_at,
        text: WELCOME_PREVIEW_TEXT,
        is_welcome: true
    };
    return [welcomeMsg, ...messages];
}

function appendWelcomeMessage(msg) {
    const placeholder = chatMessages.querySelector(".chat-placeholder");
    if (placeholder) placeholder.remove();

    const wrapperDiv = document.createElement("div");
    wrapperDiv.style.cssText = "display: flex; flex-direction: column; width: 100%; position: relative; align-items: flex-start;";

    const dateObj = new Date(msg.created_at);
    const dateStr = dateObj.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
    const timeStr = dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const bubble = document.createElement("div");
    bubble.id = `msg-${msg.id}`;
    bubble.className = "message-bubble message-other wa-welcome-bubble";
    bubble.innerHTML = `
        <div class="msg-author">GSRA-Team <i class="fa-solid fa-circle-check text-blue" title="Offizielle Nachricht"></i></div>
        ${WELCOME_MESSAGE_HTML}
        <div class="message-footer"><span class="message-time">${dateStr}, ${timeStr}</span></div>
    `;

    wrapperDiv.appendChild(bubble);
    dayGroupFor(dateObj).appendChild(wrapperDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

// Jeder Aufbau des Verlaufs bekommt eine Nummer. Startet ein neuer (z. B. Echtzeit-Nachricht während ältere
// nachladen), hört der alte sofort auf – sonst hängen beide ihre Nachrichten an und es entstehen Doppelte.
let renderGeneration = 0;

async function renderMessages(messages, chatId = activeChatId) {
    if (!chatMessages) return false;
    const generation = ++renderGeneration;
    const stale = () => generation !== renderGeneration;
    // Kurzlebige Links für alle Vorschaubilder auf einmal holen (privater Speicher, SQL 032)
    if (window.gsraChatMedia) {
        await window.gsraChatMedia.sign(messages.flatMap(m => String(m.image_url || "").split(",")).map(u => u.trim()).filter(Boolean));
        if (stale()) return false;
    }
    chatMediaItems = [];
    // „Für mich gelöschte“ Nachrichten ausblenden; offene Verwarnungen bleiben oben im Chat angeheftet
    messages = messages.filter(m => !hiddenMessageIds.has(String(m.id)) && !isExpiredMessage(m));
    if (typeof renderWarningBar === "function") renderWarningBar();
    messages = withWelcomeMessage(messages, chatId);
    const erwaehnte = messages.flatMap(m => m.erwaehnt || []);
    if (erwaehnte.length) {
        await fetchProfiles(erwaehnte);
        if (stale()) return false;
    }
    if (messages.length === 0) {
        chatMessages.innerHTML = `<p class="chat-placeholder" style="text-align: center; color: var(--text-muted); margin: auto;">${istNotizen(allChatsCache.find(c => c.id === chatId)) ? "Platz für Ideen, Links, Fotos und alles, was du dir merken willst." : "Schreibe die erste Nachricht …"}</p>`;
        return;
    }
    chatMessages.innerHTML = "";
    // Lange Chats: Hinweis ganz oben; geladen wird automatisch beim Hochscrollen (watchForOlderMessages)
    if (messageWindow.chatId === chatId && messageWindow.hasOlder) {
        const older = document.createElement("div");
        older.className = "chat-load-older";
        older.setAttribute("role", "status");
        chatMessages.appendChild(older);
        setOlderLoaderState();
    }
    const seenSystemTexts = new Set();
    for (const msg of messages) {
        const isSystem = istSystemText(msg);
        if (isSystem && !msg.image_url && !msg.reply_to && !/öffentlich gemacht|privat gemacht/.test(msg.text)) {
            const formatted = await formatSystemMessage(msg.text, msg.sender_id);
            if (stale()) return false;
            if (seenSystemTexts.has(formatted)) continue;
            seenSystemTexts.add(formatted);
        }
        await appendSingleMessage(msg, isSystem);
        if (stale()) return false;
    }
    watchForOlderMessages();

    // Erstes Öffnen des offiziellen Forums: zur Willkommensnachricht ganz oben springen statt ans Ende
    if (chatId === officialForumChatId && currentUser?.id) {
        const welcomeSeenKey = `gsra_welcome_seen_${currentUser.id}`;
        if (!localStorage.getItem(welcomeSeenKey)) {
            chatMessages.scrollTop = 0;
            localStorage.setItem(welcomeSeenKey, "true");
        }
    }
    return true;
}

// Hinweis im Verlauf („… hat das Forum erstellt.“) oder geschrieben? Das Muster steht in messenger-status.js
const istSystemText = (msg) => Boolean(msg.system_art) || SYSTEM_TEXT_PATTERN.test(msg.text || "");
window.istSystemNachricht = istSystemText;

// Private Gruppe = „Gruppe“, öffentlich geschaltet = „Forum“ (gespeicherte Systemtexte sagen immer „Forum“)
function isPrivateGroup(chatId = activeChatId) {
    const chat = allChatsCache.find(c => c.id === chatId);
    return Boolean(chat && chat.title !== null && chat.user1_id === chat.user2_id && !chat.is_public && !isOfficialForum(chat.id));
}

function asGroupWording(text, chatId = activeChatId) {
    if (!text || !isPrivateGroup(chatId)) return text;
    return text
        .replace(/zum Forum hinzugefügt/g, "zur Gruppe hinzugefügt")
        .replace(/dem Forum beigetreten/g, "der Gruppe beigetreten")
        .replace(/das Forum erstellt/g, "die Gruppe erstellt")
        .replace(/das Forum in "/g, 'die Gruppe in "');
}

async function formatSystemMessage(text, senderId) {
    // Öffentlich/privat schalten beschreibt den Wechsel selbst, alles andere heißt so, wie die Gruppe gerade ist
    if (/hat das Forum (öffentlich|wieder privat) gemacht/.test(text || "")) return formatSystemMessageText(text, senderId);
    return asGroupWording(await formatSystemMessageText(text, senderId));
}

async function formatSystemMessageText(text, senderId) {
    if (!text) return "";
    const isOwnAction = String(senderId) === String(currentUser?.id);
    const actorName = await fetchUserName(senderId);

    // Selbstlöschende Nachrichten (SQL 047): „Du hast …“ bzw. der aktuelle Name statt des gespeicherten
    const timerMatch = text.match(/hat (selbstlöschende Nachrichten (?:ein|aus)geschaltet.*)$/);
    if (timerMatch) return isOwnAction ? `Du hast ${timerMatch[1]}` : `${actorName} hat ${timerMatch[1]}`;

    if (/hat eine Nachricht angepinnt\.$/.test(text)) return isOwnAction ? "Du hast eine Nachricht angepinnt." : `${actorName} hat eine Nachricht angepinnt.`;

    if (text.includes("zum Forum hinzugefügt")) {
        const match = text.match(/^(.+?)\s+hat\s+(.+?)\s+zum Forum hinzugefügt/i);
        const target = match && match[2] ? match[2] : "jemanden";
        if (isOwnAction) return `Du hast ${target} zum Forum hinzugefügt.`;
        return target === currentUsername ? `Du wurdest von ${actorName} zum Forum hinzugefügt.` : `${actorName} hat ${target} zum Forum hinzugefügt.`;
    }
    if (text.includes("aus der Gruppe entfernt")) {
        const match = text.match(/^(.+?)\s+hat\s+(.+?)\s+aus der Gruppe entfernt/i);
        const target = match && match[2] ? match[2] : "jemanden";
        if (isOwnAction) return `Du hast ${target} aus der Gruppe entfernt.`;
        return target === currentUsername ? `${actorName} hat dich aus der Gruppe entfernt.` : `${actorName} hat ${target} aus der Gruppe entfernt.`;
    }
    if (text.includes("hat die Gruppe verlassen")) {
        return isOwnAction ? "Du hast die Gruppe verlassen." : `${actorName} hat die Gruppe verlassen.`;
    }
    if (text.includes("ist dem Forum beigetreten")) {
        return isOwnAction ? "Du bist dem Forum beigetreten." : `${actorName} ist dem Forum beigetreten.`;
    }
    if (text.includes("hat den Chat eröffnet")) {
        return isOwnAction ? "Du hast den Chat eröffnet." : `${actorName} hat den Chat mit dir eröffnet.`;
    }
    if (text.includes("hat das Forum erstellt")) {
        return isOwnAction ? "Du hast das Forum erstellt." : `${actorName} hat das Forum erstellt.`;
    }
    if (text.includes("hat das Forum öffentlich gemacht")) {
        const rest = text.slice(text.indexOf("öffentlich gemacht") + "öffentlich gemacht".length);
        return `${isOwnAction ? "Du hast" : `${actorName} hat`} die Gruppe öffentlich gemacht – sie ist jetzt ein Forum${rest}`;
    }
    if (text.includes("hat das Forum wieder privat gemacht")) {
        const rest = text.slice(text.indexOf("wieder privat gemacht") + "wieder privat gemacht".length);
        return `${isOwnAction ? "Du hast" : `${actorName} hat`} das Forum wieder privat gemacht – es ist jetzt eine Gruppe${rest}`;
    }
    if (text.includes("umbenannt")) {
        // Ohne Suchmuster aus dem Namen: „Max (GT3“ oder „a+b“ ließen sonst den ganzen Verlauf abbrechen
        return isOwnAction ? text.replace(/^.+? hat (das Forum|den Chat) in /, 'Du hast $1 in ') : text;
    }
    return text;
}

async function toggleReaction(msg, emoji) {
    const supabase = window.supabaseClient || window.supabase;
    if (!supabase || !currentUser?.id || !msg?.id) return;

    // Aktuellen Stand frisch laden, damit Reaktionen anderer Nutzer nicht überschrieben werden
    const { data: fresh } = await supabase.from("messages").select("*").eq("id", msg.id).maybeSingle();
    const currentReactions = { ...((fresh && fresh.reactions) || msg.reactions || {}) };

    let removed = false;
    if (currentReactions[currentUser.id] === emoji) {
        delete currentReactions[currentUser.id];
        removed = true;
    } else {
        currentReactions[currentUser.id] = emoji;
    }

    const payload = { reactions: currentReactions };
    if (!removed) {
        payload.last_reaction_user = currentUser.id;
        payload.last_reaction_emoji = emoji;
        payload.last_reaction_at = new Date().toISOString();
    } else if (fresh && String(fresh.last_reaction_user) === String(currentUser.id)) {
        payload.last_reaction_user = null;
        payload.last_reaction_emoji = null;
        payload.last_reaction_at = null;
    }

    let { data: updated, error } = await supabase.from("messages").update(payload).eq("id", msg.id).select("*");
    if (error) {
        // Fallback, falls die Zusatzspalten (reactions_setup.sql) noch nicht existieren
        ({ data: updated, error } = await supabase.from("messages").update({ reactions: currentReactions }).eq("id", msg.id).select("*"));
    }

    if (error || !updated || updated.length === 0) {
        console.error("Reaktion konnte nicht gespeichert werden:", error);
        showToast("Die Reaktion konnte nicht gespeichert werden. Bitte versuche es noch einmal.", "error");
        return;
    }
    eigeneNachricht("UPDATE", updated[0]);
}

// Text einer Nachricht: Links, *fett*, _kursiv_, Erwähnungen … (src/chat-extras.ts); ohne die Module schlicht als Text
function nachrichtentext(ziel, text, msg) {
    if (window.gsraChatExtras) window.gsraChatExtras.text(ziel, text, msg);
    else if (window.gsraTextMitLinks) window.gsraTextMitLinks(ziel, text);
    else ziel.innerText = text;
}

// Einladungslink aus dem Chat: Vorschau gleich hier zeigen, statt den Messenger ein zweites Mal zu öffnen
chatMessages?.addEventListener("click", (e) => {
    const a = e.target.closest?.("a[href*='messenger.html?einladung=']");
    if (!a || isMultiSelectMode || !window.gsraGruppen || new URL(a.href).origin !== window.location.origin) return;
    e.preventDefault();
    e.stopPropagation();
    window.gsraGruppen.einladungZeigen(new URL(a.href).searchParams.get("einladung") || "");
}, true);

async function appendSingleMessage(msg, isSystem = false) {
    if (!chatMessages) return;
    if (msg.is_welcome) {
        appendWelcomeMessage(msg);
        return;
    }
    if (isExpiredMessage(msg)) return; // selbstlöschend und abgelaufen (SQL 047)
    const placeholder = chatMessages.querySelector(".chat-placeholder");
    if (placeholder) placeholder.remove();

    const wrapperDiv = document.createElement("div");
    wrapperDiv.style.cssText = "display: flex; flex-direction: column; width: 100%; position: relative;";
    if (msg.expires_at) wrapperDiv.dataset.expires = msg.expires_at;
    const isOwn = String(msg.sender_id) === String(currentUser?.id);
    wrapperDiv.style.alignItems = isOwn ? "flex-end" : "flex-start";

    const bubble = document.createElement("div");
    bubble.id = `msg-${msg.id}`;
    bubble.className = `message-bubble ${isOwn ? 'message-own' : 'message-other'}`;
    if (isSystem && /öffentlich gemacht/.test(msg.text || "")) bubble.classList.add("system-alert");
    if (!isSystem && window.gsraKanaele?.meintMich(msg)) bubble.classList.add("meint-mich");

    const senderName = isOwn ? "Du" : await fetchUserName(msg.sender_id);
    const dateObj = msg.created_at ? new Date(msg.created_at) : new Date();
    const timeStr = dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const isDeleted = DELETED_TEXTS.includes(msg.text);
    const isSystemOrDeletedMsg = isSystem || isDeleted;

    const selectionCb = document.createElement("div");
    selectionCb.className = "msg-selection-checkbox";
    if (isOwn && !isSystemOrDeletedMsg) {
        bubble.appendChild(selectionCb);
    }

    bubble.addEventListener("click", (e) => {
        if (isMultiSelectMode && isOwn && !isSystemOrDeletedMsg) {
            e.stopPropagation();
            if (selectedMessageIds.has(msg.id)) {
                selectedMessageIds.delete(msg.id);
                bubble.classList.remove("selected-bubble");
                selectionCb.innerHTML = "";
            } else {
                selectedMessageIds.add(msg.id);
                bubble.classList.add("selected-bubble");
                selectionCb.innerHTML = '<i class="fa-solid fa-check"></i>';
            }
            updateMultiDeleteCount();
        }
    });

    if (!isSystem && !isDeleted) {
        const actionsDiv = document.createElement("div");
        actionsDiv.className = "message-actions";

        const emojiBtn = document.createElement("button");
        emojiBtn.className = "msg-action-btn";
        emojiBtn.title = "Mit Emoji reagieren";
        emojiBtn.innerHTML = '<i class="fa-regular fa-face-smile"></i>';

        const quickBar = document.createElement("div");
        quickBar.className = "wa-quick-reaction-bar";
        quickBar.addEventListener("click", (e) => e.stopPropagation());

        const topEmojis = ["👍", "❤️", "😂", "😮"];
        topEmojis.forEach(em => {
            const span = document.createElement("span");
            span.innerText = em;
            span.addEventListener("click", async (e) => {
                e.stopPropagation();
                quickBar.style.display = "none";
                await toggleReaction(msg, em);
            });
            quickBar.appendChild(span);
        });

        const plusSpan = document.createElement("span");
        plusSpan.innerHTML = '<i class="fa-solid fa-plus" style="font-size: 12px;"></i>';
        plusSpan.title = "Weitere Emojis";

        const pickerPopup = document.createElement("div");
        pickerPopup.className = "message-react-picker-popup";
        pickerPopup.addEventListener("click", (e) => e.stopPropagation());

        plusSpan.addEventListener("click", (e) => {
            e.stopPropagation();
            const isOpen = pickerPopup.style.display === "flex";
            closeReactionPickers();

            if (!isOpen) {
                // Große Emoji-Auswahl (alle Emojis, Kategorien, deutsche Suche); möglichst auf der Seite der Schnellleiste
                const picker = createReactionEmojiPicker(msg, pickerPopup);
                pickerPopup.appendChild(picker);
                placeReactionPicker(pickerPopup, actionsDiv, quickBar.classList.contains("bar-below"), picker);
                setTimeout(() => picker.shadowRoot?.querySelector("input")?.focus({ preventScroll: true }), 50);
            }
        });

        quickBar.appendChild(plusSpan);

        emojiBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            const isOpen = quickBar.style.display === "flex";
            document.querySelectorAll(".wa-quick-reaction-bar").forEach(b => b.style.display = "none");
            document.querySelectorAll(".wa-msg-dropdown").forEach(d => d.style.display = "none");
            document.querySelectorAll(".message-react-picker-popup").forEach(p => p.style.display = "none");
            
            if (!isOpen) {
                placeMessagePopup(quickBar, actionsDiv, "wa-quick-reaction-bar", "bar");
            } else {
                quickBar.style.display = "none";
            }
        });

        actionsDiv.appendChild(emojiBtn);
        actionsDiv.appendChild(quickBar);
        actionsDiv.appendChild(pickerPopup);

        const arrowBtn = document.createElement("button");
        arrowBtn.className = "msg-action-btn";
        arrowBtn.title = "Mehr Optionen";
        arrowBtn.innerHTML = '<i class="fa-solid fa-chevron-down" style="font-size: 11px;"></i>';

        const dropdownMenu = document.createElement("div");
        dropdownMenu.className = "wa-msg-dropdown";
        dropdownMenu.addEventListener("click", (e) => e.stopPropagation());

        const antworten = () => {
            if (!messageInput || messageInput.disabled) return;
            replyingToId = msg.id;
            if (replyPreviewBanner && replyBannerAuthor && replyBannerText) {
                replyBannerAuthor.innerText = `Antwort an ${senderName}`;
                replyBannerText.innerText = sanitizeQuoteText(msg.text || "[Medien]");
                replyPreviewBanner.style.display = "flex";
            }
            messageInput.focus();
        };
        const replyOption = document.createElement("button");
        replyOption.innerHTML = '<i class="fa-solid fa-reply"></i> Antworten';
        replyOption.addEventListener("click", (e) => {
            e.stopPropagation();
            dropdownMenu.style.display = "none";
            antworten();
        });
        dropdownMenu.appendChild(replyOption);
        window.gsraLesen?.nachricht(bubble, msg, antworten);

        const copyOption = document.createElement("button");
        copyOption.innerHTML = '<i class="fa-solid fa-copy"></i> Kopieren';
        copyOption.addEventListener("click", (e) => {
            e.stopPropagation();
            dropdownMenu.style.display = "none";
            navigator.clipboard.writeText((msg.audio_url && msg.transcript) || msg.text || "").then(() => showToast("Nachricht in die Zwischenablage kopiert.", "success"), () => showToast("Kopieren ist in diesem Browser gerade nicht möglich.", "error"));
        });
        copyOption.hidden = Boolean(msg.sticker || msg.anruf);
        dropdownMenu.appendChild(copyOption);

        // Neueste Nachricht der anderen: Chat wieder als ungelesen markieren
        if (!isOwn && typeof isNewestForeignMessage === "function" && isNewestForeignMessage(msg)) {
            const unreadOption = document.createElement("button");
            unreadOption.innerHTML = '<i class="fa-solid fa-envelope"></i> Als ungelesen markieren';
            unreadOption.dataset.mehr = "1";
            unreadOption.addEventListener("click", (e) => {
                e.stopPropagation();
                dropdownMenu.style.display = "none";
                markMessageUnread(msg);
            });
            dropdownMenu.appendChild(unreadOption);
        }

        if (isOwn) {
            if (msg.text && !msg.audio_url && !msg.umfrage && !msg.liste && !msg.termin && !msg.standort && !msg.sticker && !msg.anruf) {
                const editOption = document.createElement("button");
                editOption.innerHTML = '<i class="fa-solid fa-pen"></i> Bearbeiten';
                editOption.addEventListener("click", (e) => {
                    e.stopPropagation();
                    dropdownMenu.style.display = "none";
                    bearbeitenStarten(msg);
                });
                dropdownMenu.appendChild(editOption);
            }

            const deleteOption = document.createElement("button");
            deleteOption.style.color = "#ff4d4d";
            deleteOption.innerHTML = '<i class="fa-solid fa-trash"></i> Löschen';
            deleteOption.addEventListener("click", (e) => {
                e.stopPropagation();
                dropdownMenu.style.display = "none";
                isMultiSelectMode = true;
                document.body.classList.add("multi-select-active");
                selectedMessageIds.clear();
                selectedMessageIds.add(msg.id);

                if (multiDeleteBar) multiDeleteBar.style.display = "flex";
                updateMultiDeleteCount();

                document.querySelectorAll(".message-bubble.message-own").forEach(b => b.classList.add("selection-mode"));
                bubble.classList.add("selected-bubble");
                selectionCb.innerHTML = '<i class="fa-solid fa-check"></i>';
            });
            dropdownMenu.appendChild(deleteOption);
        } else if (socialReady && msg.sender_id) {
            // Fremde Nachrichten: nur für mich löschen – Gruppenadmins dürfen sie in ihrer Gruppe für alle löschen
            const addOption = (html, handler, danger = false) => {
                const option = document.createElement("button");
                if (danger) option.style.color = "#ff4d4d";
                option.innerHTML = html;
                option.addEventListener("click", (e) => {
                    e.stopPropagation();
                    dropdownMenu.style.display = "none";
                    handler();
                });
                dropdownMenu.appendChild(option);
            };
            addOption('<i class="fa-solid fa-eye-slash"></i> Für mich löschen', () => confirmHideMessage(msg));
            addOption('<i class="fa-solid fa-flag"></i> Melden', () => openReportDialog(msg.sender_id, { chatId: activeChatId, messageId: msg.id }), true);
        }

        // Was von Rechten abhängt, entsteht erst beim Öffnen: Beim Zeichnen sind Rollen und Kanäle oft noch nicht geladen
        const spaeteOptionen = () => {
            dropdownMenu.querySelectorAll("[data-spaeter]").forEach(b => b.remove());
            const dazu = (icon, text, vor, tun, danger = false, mehr = false) => {
                const option = document.createElement("button");
                option.dataset.spaeter = "1";
                if (mehr) option.dataset.mehr = "1";
                if (danger) option.style.color = "#ff4d4d";
                option.innerHTML = `<i class="fa-solid ${icon}"></i> ${text}`;
                option.addEventListener("click", (e) => {
                    e.stopPropagation();
                    dropdownMenu.style.display = "none";
                    tun();
                });
                dropdownMenu.insertBefore(option, vor);
            };
            const danach = copyOption.nextSibling;
            if (window.gsraChatExtras?.bereit() && !msg.umfrage && !msg.anruf && !msg.liste && !msg.termin && !msg.standort) dazu("fa-share", "Weiterleiten", danach, () => window.gsraChatExtras.weiterleiten(msg));
            if (window.gsraSticker?.kannBehalten(msg)) dazu("fa-note-sticky", msg.sticker.art === "gif" ? "Zu meinen GIFs" : "Zu meinen Stickern", danach, () => window.gsraSticker.behalten(msg), false, true);
            if (window.gsraKanaele?.darfAnpinnen()) {
                const an = window.gsraKanaele.istAngepinnt(msg.id);
                dazu("fa-thumbtack", an ? "Nicht mehr anpinnen" : "Anpinnen", danach, () => window.gsraKanaele.anpinnen(msg.id, !an), false, true);
            }
            if (!isOwn && socialReady && msg.sender_id && darfModerieren()) dazu("fa-trash", "Für alle löschen (Admin)", dropdownMenu.lastElementChild, () => deleteMessageForAllAsAdmin(msg), true);
            const thema = window.gsraThemen?.menue(msg);
            for (const [icon, text, tun, sofort] of [...(thema ? [thema] : []), ...(window.gsraLesen?.menue(msg, isOwn) ?? [])]) dazu(icon, text, danach, tun, false, !sofort);
            // Löschen und Melden bleiben ganz unten, davor klappt „Mehr“ den Rest auf
            const rest = [...dropdownMenu.querySelectorAll("[data-mehr]")];
            dropdownMenu.classList.remove("alles");
            if (rest.length < 2) return rest.forEach(b => b.removeAttribute("data-mehr"));
            const letzte = [...dropdownMenu.children].find(b => /Löschen|löschen|Melden/.test(b.textContent)) || null;
            dazu("fa-ellipsis", "Mehr …", letzte, () => {}, false);
            const mehrOption = letzte ? letzte.previousElementSibling : dropdownMenu.lastElementChild;
            mehrOption.classList.add("wa-mehr");
            rest.forEach(b => mehrOption.after(b));
            const aufklappen = mehrOption.cloneNode(true); // ohne den üblichen Klick: Das Menü bleibt offen
            aufklappen.addEventListener("click", (e) => {
                e.stopPropagation();
                dropdownMenu.classList.add("alles");
                placeMessagePopup(dropdownMenu, actionsDiv, "wa-msg-dropdown alles", "dropdown");
            });
            mehrOption.replaceWith(aufklappen);
        };

        arrowBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            const isOpen = dropdownMenu.style.display === "flex";
            document.querySelectorAll(".wa-msg-dropdown").forEach(d => d.style.display = "none");
            document.querySelectorAll(".wa-quick-reaction-bar").forEach(b => b.style.display = "none");
            document.querySelectorAll(".message-react-picker-popup").forEach(p => p.style.display = "none");

            if (!isOpen) {
                spaeteOptionen();
                placeMessagePopup(dropdownMenu, actionsDiv, "wa-msg-dropdown", "dropdown");
            } else {
                dropdownMenu.style.display = "none";
            }
        });

        // Rechtsklick bzw. langes Drücken: dieselben Einträge senkrecht, Reaktionen darunter
        // (bei Links bleibt das Browsermenü, z. B. zum Kopieren der Adresse)
        bubble.addEventListener("contextmenu", (e) => {
            if (isMultiSelectMode || e.target.closest("a")) return;
            e.preventDefault();
            spaeteOptionen();
            openMessageContextMenu(e.clientX, e.clientY, msg, [...dropdownMenu.children], topEmojis);
        });

        actionsDiv.appendChild(arrowBtn);
        actionsDiv.appendChild(dropdownMenu);
        bubble.appendChild(actionsDiv);
    }

    const authorDiv = document.createElement("div");
    authorDiv.className = "msg-author";
    authorDiv.innerText = senderName;
    if (msg.sender_id && window.gsraGruppen) {
        authorDiv.dataset.sender = msg.sender_id;
        if (window.gsraMessenger.istGruppe(activeChatId) && window.gsraGruppen.gueltig(activeChatId) && window.gsraGruppen.spitzname(msg.sender_id)) authorDiv.innerText = window.gsraGruppen.spitzname(msg.sender_id);
        if (window.gsraGruppen.gueltig(activeChatId)) rollenFarbe(authorDiv, window.gsraGruppen.farbeVon(msg.sender_id));
    }
    // Klick auf den Namen öffnet das Profil (Freundschaftsanfrage, Melden, Blockieren …)
    if (!isOwn && !isSystem && msg.sender_id) {
        authorDiv.classList.add("clickable");
        authorDiv.title = "Profil ansehen";
        mitTaste(authorDiv);
        authorDiv.addEventListener("click", (e) => {
            if (isMultiSelectMode) return;
            e.stopPropagation();
            openUserProfile(msg.sender_id, { chatId: activeChatId, messageId: msg.id });
        });
    }
    bubble.appendChild(authorDiv);
    if (!isDeleted && msg.weitergeleitet) bubble.insertAdjacentHTML("beforeend", '<div class="msg-weitergeleitet"><i class="fa-solid fa-share"></i> Weitergeleitet</div>');

    if (!isDeleted && msg.reply_to && messagesCacheMap.has(msg.reply_to)) {
        const quotedMsg = messagesCacheMap.get(msg.reply_to);
        const quotedAuthor = String(quotedMsg.sender_id) === String(currentUser?.id) ? "Du" : await fetchUserName(quotedMsg.sender_id);
        const sanitizedQuote = sanitizeQuoteText(quotedMsg.text || "[Medien]");
        
        const quoteDiv = document.createElement("div");
        quoteDiv.className = "message-quoted";
        mitTaste(quoteDiv);
        quoteDiv.innerHTML = `
            <div class="message-quoted-author">${escapeHtml(quotedAuthor)}</div>
            <div style="font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; opacity: 0.9;">${escapeHtml(sanitizedQuote)}</div>
        `;
        
        quoteDiv.addEventListener("click", (e) => {
            e.stopPropagation();
            jumpToMessage(msg.reply_to);
        });
        bubble.appendChild(quoteDiv);
    }

    if (!isDeleted && msg.image_url) {
        const media = window.gsraChatMedia;
        const toShow = (u) => (media ? media.url(u) : u);
        const rawUrls = msg.image_url.split(",").map(u => u.trim()).filter(Boolean);
        const urls = rawUrls.map(toShow);
        // Neue Anhänge haben ein kleines Vorschaubild; der Chat zeigt nur das, das Original lädt erst im Betrachter
        const thumbs = rawUrls.map(u => { const t = media?.thumbOf?.(u); return t ? toShow(t) : null; });
        const durations = rawUrls.map(u => media?.durationOf?.(u) ?? null);
        const displayCount = Math.min(urls.length, 4);
        const gridContainer = document.createElement("div");
        gridContainer.className = `wa-media-grid count-${displayCount}`;

        // WhatsApp-Rahmen: Medien füllen die Blase bis auf einen dünnen Rand
        bubble.classList.add("has-media");
        if (!msg.text || msg.text === "[Medien]") bubble.classList.add("media-only");

        // Alle Medien des Chats chronologisch sammeln – der Betrachter blättert durch den ganzen Chat
        const mediaList = chatMediaItems;
        const albumStart = mediaList.length;
        // Video oder Foto an der gespeicherten Adresse erkennen (der kurzlebige Link hat nicht immer eine Dateiendung)
        const videoFlags = rawUrls.map((u, i) => isVideoUrl(u) || isVideoUrl(urls[i]));
        urls.forEach((url, albumIndex) => mediaList.push({ url, adresse: rawUrls[albumIndex], thumb: thumbs[albumIndex], video: videoFlags[albumIndex], msgId: msg.id, sender: senderName, date: dateObj, albumIndex, albumSize: urls.length }));

        for (let i = 0; i < displayCount; i++) {
            const cleanUrl = urls[i];
            const thumbUrl = thumbs[i];
            const isVideo = videoFlags[i];
            const hasMoreOverlay = (i === 3 && urls.length > 4);

            // Fotos und Videos nutzen dieselbe einheitliche Kachel
            const tile = document.createElement("div");
            tile.className = `wa-media-item${isVideo ? " is-video" : ""}${hasMoreOverlay ? " has-more" : ""}`;
            mitTaste(tile, "button", hasMoreOverlay ? `${urls.length - 3} weitere Medien ansehen` : isVideo ? "Video ansehen" : "Foto ansehen");

            if (isVideo) {
                const durationTag = document.createElement("div");
                durationTag.className = "wa-media-duration";
                durationTag.innerHTML = '<i class="fa-solid fa-video"></i>';
                if (thumbUrl) {
                    // Nur das Standbild – das Video selbst lädt erst beim Abspielen im Betrachter
                    const poster = document.createElement("img");
                    poster.src = thumbUrl;
                    poster.alt = "Video";
                    poster.loading = "lazy";
                    poster.decoding = "async";
                    tile.appendChild(poster);
                    if (durations[i]) durationTag.innerHTML = `<i class="fa-solid fa-video"></i> ${formatDuration(durations[i])}`;
                } else {
                    const videoElem = document.createElement("video");
                    videoElem.src = `${cleanUrl}#t=0.1`;
                    videoElem.preload = "metadata";
                    videoElem.muted = true;
                    videoElem.playsInline = true;
                    tile.appendChild(videoElem);
                    videoElem.addEventListener("loadedmetadata", () => {
                        if (isFinite(videoElem.duration)) {
                            durationTag.innerHTML = `<i class="fa-solid fa-video"></i> ${formatDuration(videoElem.duration)}`;
                        }
                    });
                }

                if (!hasMoreOverlay) {
                    const playIcon = document.createElement("div");
                    playIcon.className = "wa-media-play";
                    playIcon.innerHTML = '<i class="fa-solid fa-play"></i>';
                    tile.appendChild(playIcon);
                    tile.appendChild(durationTag);
                }
            } else {
                const img = document.createElement("img");
                img.src = thumbUrl || cleanUrl;
                img.alt = "Bild";
                img.loading = "lazy";
                img.decoding = "async";
                tile.appendChild(img);
            }

            // Ab 5 Medien: 4. Kachel geblurrt mit +Anzahl der weiteren Medien (inkl. des geblurrten)
            if (hasMoreOverlay) {
                const overlay = document.createElement("div");
                overlay.className = "wa-media-overlay";
                overlay.innerText = `+${urls.length - 3}`;
                tile.appendChild(overlay);
            }

            tile.addEventListener("click", (e) => {
                if (isMultiSelectMode) return;
                e.stopPropagation();
                openMediaViewer(mediaList, albumStart + i);
            });
            gridContainer.appendChild(tile);
        }
        bubble.appendChild(gridContainer);
    }

    // Sprachnachricht: Abspielen mit Wellenform statt Text (Transkript zum Aufklappen)
    const isVoice = Boolean(!isDeleted && msg.audio_url && typeof renderVoiceMessage === "function");
    if (isVoice) renderVoiceMessage(bubble, msg);
    // Setup-Datei (SQL 041): Karte mit Herunterladen bzw. direkt in den Setup-Ordner speichern
    const isSetup = Boolean(!isDeleted && msg.file_path && msg.file_meta && window.gsraChatSetups);
    if (isSetup) window.gsraChatSetups.renderCard(bubble, msg);

    // Umfrage (SQL 079): Karte zum Abstimmen statt Text
    const isUmfrage = Boolean(!isDeleted && msg.umfrage && window.gsraChatExtras);
    if (isUmfrage) window.gsraChatExtras.umfrageKarte(bubble, msg);

    // Sticker und GIFs (SQL 080): Bild statt Text
    const isSticker = Boolean(!isDeleted && msg.sticker && window.gsraSticker);
    if (isSticker) window.gsraSticker.karte(bubble, msg);

    // Anruf (SQL 081): Dauer, verpasst oder „läuft gerade“ statt Text
    const isAnruf = Boolean(!isDeleted && msg.anruf && window.gsraAnruf);
    if (isAnruf) window.gsraAnruf.karte(bubble, msg);

    // Checkliste (SQL 085): zum Abhaken statt Text
    const isListe = Boolean(!isDeleted && msg.liste && window.gsraSchreiben);
    if (isListe) window.gsraSchreiben.karte(bubble, msg);

    // Termin (SQL 093): Karte mit Zu- und Absage statt Text
    const isTermin = Boolean(!isDeleted && msg.termin && window.gsraTermine);
    if (isTermin) window.gsraTermine.karte(bubble, msg);
    const isStandort = Boolean(!isDeleted && msg.standort && window.gsraStandort);
    if (isStandort) window.gsraStandort.karte(bubble, msg);

    let longTextDiv = null;
    if (msg.text && msg.text !== "[Medien]" && !isVoice && !isUmfrage && !isListe && !isTermin && !isStandort && !isSticker && !isAnruf && !(isSetup && msg.text.startsWith("[Setup] "))) {
        const textDiv = document.createElement("div");
        textDiv.className = "message-text";
        if (isSystem) {
            textDiv.innerText = await formatSystemMessage(msg.text, msg.sender_id);
            textDiv.style.fontStyle = "italic";
            textDiv.style.opacity = "0.85";
        } else if (isDeleted) {
            // „Du hast …“ nur für den Absender; alle anderen sehen den neutralen Hinweis
            textDiv.innerText = msg.text === ADMIN_DELETED_TEXT ? "Von einem Gruppenadmin gelöscht"
                : (isOwn ? "Du hast diese Nachricht gelöscht" : "Diese Nachricht wurde gelöscht");
            textDiv.style.fontStyle = "italic";
            textDiv.style.opacity = "0.7";
        } else {
            // Links anklickbar machen – mit Warnhinweis vor fremden Seiten (src/links.ts)
            nachrichtentext(textDiv, msg.text, msg);
            longTextDiv = textDiv;
        }
        bubble.appendChild(textDiv);
    }

    // Thema (SQL 093): Zahl der Antworten, öffnet die Unterhaltung dazu
    if (longTextDiv) window.gsraTermine?.vorschlag(bubble, msg);
    if (!isSystem && msg.thema_stand) window.gsraThemen?.zeile(bubble, msg);

    const footerDiv = document.createElement("div");
    footerDiv.className = "message-footer";
    // Lange Nachrichten gekürzt mit „Mehr lesen“ (links in der Fußzeile, getrennt von „bearbeitet“ und Uhrzeit)
    if (longTextDiv && typeof setupReadMore === "function") setupReadMore(msg, longTextDiv, footerDiv);

    if (!isDeleted && msg.is_edited) {
        const editedSpan = document.createElement("span");
        editedSpan.style.cssText = "font-size: 10px; opacity: 0.6; font-style: italic; line-height: 1;";
        editedSpan.innerText = (Number(msg.edit_count) > 1) ? "erneut bearbeitet" : "bearbeitet";
        footerDiv.appendChild(editedSpan);
    }

    const timeSpan = document.createElement("span");
    timeSpan.className = "message-time";
    timeSpan.innerText = timeStr;
    timeSpan.title = fullMessageDate(dateObj);
    footerDiv.appendChild(timeSpan);

    // Häkchen wie bei WhatsApp: gesendet, zugestellt, gelesen
    if (isOwn && !isSystem && !isDeleted && typeof createReadTicks === "function") {
        const ticks = createReadTicks(msg);
        if (ticks) footerDiv.appendChild(ticks);
    }

    bubble.appendChild(footerDiv);
    wrapperDiv.appendChild(bubble);

    if (!isDeleted && msg.reactions && typeof msg.reactions === 'object' && Object.keys(msg.reactions).length > 0) {
        const reactionsContainer = document.createElement("div");
        reactionsContainer.className = `message-reactions-container ${isOwn ? 'align-right' : 'align-left'}`;

        const counts = {};
        Object.entries(msg.reactions).forEach(([userId, emoji]) => {
            counts[emoji] = (counts[emoji] || 0) + 1;
        });

        const sortedEmojis = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 4);

        const pill = document.createElement("div");
        const hasUserReacted = Object.keys(msg.reactions).some(u => String(u) === String(currentUser?.id));
        pill.className = `whatsapp-reaction-pill ${hasUserReacted ? 'user-reacted' : ''}`;

        let emojisHtml = "";
        sortedEmojis.forEach(([emoji]) => {
            emojisHtml += `<span class="wa-pill-emoji">${escapeHtml(emoji)}</span>`; // kommt von anderen: nie als HTML
        });
        pill.innerHTML = emojisHtml;

        const totalReactionsCount = Object.keys(msg.reactions).length;
        if (totalReactionsCount > 1) {
            const countSpan = document.createElement("span");
            countSpan.className = "wa-pill-count";
            countSpan.innerText = formatCount(totalReactionsCount);
            pill.appendChild(countSpan);
        }

        pill.addEventListener("click", async (e) => {
            e.stopPropagation();
            const myCurrentEmoji = (msg.reactions || {})[currentUser.id];
            const targetEmoji = myCurrentEmoji || sortedEmojis[0][0];
            await toggleReaction(msg, targetEmoji);
        });

        reactionsContainer.appendChild(pill);
        wrapperDiv.appendChild(reactionsContainer);
    }

    dayGroupFor(dateObj).appendChild(wrapperDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

/* ---------- Datum im Verlauf (Wunsch 02.12.: „man sieht nur 15 Uhr, aber nicht welcher Tag“) ----------
   Wie bei WhatsApp: vor der ersten Nachricht eines Tages ein Trenner („Heute“, „Gestern“, „Montag“,
   „Samstag, 28. November“, in anderen Jahren mit Jahreszahl); an jeder Uhrzeit steht das volle Datum als Hinweis. */
function dayKey(d) {
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function dayLabel(d) {
    const heute = new Date();
    const tage = Math.round((new Date(heute.getFullYear(), heute.getMonth(), heute.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86400000);
    if (tage === 0) return "Heute";
    if (tage === 1) return "Gestern";
    if (tage > 1 && tage < 7) return d.toLocaleDateString("de-DE", { weekday: "long" });
    return d.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", ...(d.getFullYear() !== heute.getFullYear() ? { year: "numeric" } : {}) });
}

// Bleibt der Chat über Mitternacht offen, wird aus „Heute“ „Gestern“
let beschriftetAm = dayKey(new Date());
function tageBeschriften() {
    if (dayKey(new Date()) === beschriftetAm) return;
    beschriftetAm = dayKey(new Date());
    document.querySelectorAll("#chatMessages .chat-day-group").forEach(gruppe => {
        const [jahr, monat, tag] = String(/** @type {HTMLElement} */ (gruppe).dataset.day).split("-").map(Number), text = gruppe.querySelector(".chat-day-separator span");
        if (text) text.textContent = dayLabel(new Date(jahr, monat, tag));
    });
}

function fullMessageDate(d) {
    return d.toLocaleString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

// Jeder Tag ist eine eigene Gruppe: Ihre Datums-Leiste klebt beim Scrollen oben (Wunsch 02.12., wie bei WhatsApp)
// und wird vom nächsten Tag abgelöst. Nachrichten kommen immer der Zeit nach dazu – also an die letzte Gruppe.
function dayGroupFor(d) {
    if (Number.isNaN(d.getTime())) return chatMessages;
    const key = dayKey(d);
    const last = chatMessages.lastElementChild;
    if (last && last.classList.contains("chat-day-group") && last.dataset.day === key) return last;
    const group = document.createElement("div");
    group.className = "chat-day-group";
    group.dataset.day = key;
    const sep = document.createElement("div");
    sep.className = "chat-day-separator";
    sep.setAttribute("role", "separator");
    const label = document.createElement("span");
    label.textContent = dayLabel(d);
    sep.appendChild(label);
    group.appendChild(sep);
    chatMessages.appendChild(group);
    return group;
}

if (editChatTitleBtn) {
    editChatTitleBtn.addEventListener("click", async () => {
        const supabase = window.supabaseClient || window.supabase;
        if (!activeChatId || isOfficialForum(activeChatId)) {
            showToast("Das offizielle Forum kann nicht umbenannt werden.", "error");
            return;
        }

        const chatId = activeChatId; // steht fest, auch wenn eine Mitteilung inzwischen einen anderen Chat öffnet
        const chatObj = allChatsCache.find(c => c.id === chatId);
        const isForum = Boolean(chatObj && chatObj.user1_id === chatObj.user2_id);
        const newTitle = await showDialog({
            icon: "fa-pen",
            title: isForum ? (chatObj.is_public ? "Forum umbenennen" : "Gruppe umbenennen") : "Chat umbenennen",
            message: isForum ? "Gib einen neuen Namen ein:" : "Gib einen eigenen Namen für diesen Chat ein. Er ist nur für dich sichtbar.",
            input: { placeholder: "Neuer Name", value: (isForum ? null : getChatAlias(chatId)) || (chatObj && chatObj.title) || "", maxLength: 50 },
            confirmText: "Speichern",
            cancelText: "Abbrechen"
        });

        // Direktchats: nur eigener Anzeigename – die Datenbank (Titel = Forum/Gruppe) bleibt unverändert
        if (newTitle && !isForum) {
            setChatAlias(chatId, newTitle.trim());
            const otherUserId = chatObj ? (chatObj.user1_id === currentUser.id ? chatObj.user2_id : chatObj.user1_id) : null;
            if (chatTitleText && activeChatId === chatId) chatTitleText.innerText = `${newTitle.trim()} (${userNamesCache[otherUserId] || "Fahrer"})`;
            renderChatsList();
            if (chatInfoPanel && chatInfoPanel.classList.contains("open")) renderChatInfo();
            showToast("Der Name wurde geändert – er ist nur für dich sichtbar.", "success");
        } else if (newTitle) {
            const trimmedTitle = newTitle.trim();
            const articleText = isForum ? "das Forum" : "den Chat";

            // Nur Gruppenadmins dürfen umbenennen – ohne Berechtigung ändert die Datenbank nichts, dann auch keine Systemnachricht
            const { data: renamed, error: renameError } = await supabase.from("chats").update({ title: trimmedTitle }).eq("id", chatId).select("id");
            if (renameError || !renamed || renamed.length === 0) {
                showToast(renameError ? `Umbenennen nicht möglich: ${renameError.message}` : "Nur Gruppenadmins können die Gruppe umbenennen.", "error");
                return;
            }

            const sysMsg = `${currentUsername} hat ${articleText} in "${trimmedTitle}" umbenannt.`;
            await supabase.from("messages").insert([{ chat_id: chatId, sender_id: currentUser.id, text: sysMsg }]);

            if (chatObj) chatObj.title = trimmedTitle;
            if (chatTitleText && activeChatId === chatId) chatTitleText.innerText = trimmedTitle;
            if (chatInfoPanel && chatInfoPanel.classList.contains("open")) renderChatInfo();
            loadUserChats();
            showToast("Der Name wurde aktualisiert.", "success");
        }
    });
}

// Chat mit allen Nachrichten löschen. Die Datenbank entscheidet, ob das erlaubt ist – erst danach wird er geschlossen.
async function chatEntfernen(chatId) {
    const supabase = window.supabaseClient || window.supabase;
    const { error: nachrichtenFehler } = await supabase.from("messages").delete().eq("chat_id", chatId);
    await supabase.from("chat_favorites").delete().eq("chat_id", chatId);
    const { error } = nachrichtenFehler ? { error: nachrichtenFehler } : await supabase.from("chats").delete().eq("id", chatId);
    const { data: noch, error: leseFehler } = await supabase.from("chats").select("id").eq("id", chatId).maybeSingle();
    if (error || leseFehler || noch) {
        showToast("Der Chat konnte nicht gelöscht werden. Bitte versuche es später noch einmal.", "error");
        return false;
    }
    const imChat = (ort) => String(ort || "").split("/")[0] === chatId;
    if (imChat(eingabeOrt)) { eingabeSetzen(); eingabeOrt = null; }
    for (const ort of [...chatEntwuerfe.keys()]) if (imChat(ort)) { chatEntwuerfe.delete(ort); window.gsraAblage?.erledigt(ort); }
    if (activeChatId === chatId) chatSchliessen();
    await loadUserChats();
    return true;
}

if (deleteChatBtn) {
    deleteChatBtn.addEventListener("click", async () => {
        if (!activeChatId || isOfficialForum(activeChatId)) {
            showToast("Das offizielle Forum kann nicht gelöscht werden.", "error");
            return;
        }

        const chatId = activeChatId; // steht fest: nie einen anderen löschen, der inzwischen aufgegangen ist
        const chatToDelete = allChatsCache.find(c => c.id === chatId);
        const deleteKind = istNotizen(chatToDelete) ? ["Notizen", "alle deine Notizen"] : !chatToDelete || chatToDelete.user1_id !== chatToDelete.user2_id ? ["Chat", "diesen Chat"]
            : chatToDelete.is_public ? ["Forum", "dieses Forum"] : ["Gruppe", "diese Gruppe"];
        const confirmed = await showDialog({
            icon: "fa-trash",
            title: `${deleteKind[0]} löschen?`,
            message: `Möchtest du ${deleteKind[1]} wirklich löschen? Alle Nachrichten gehen dabei verloren.`,
            confirmText: "Löschen",
            cancelText: "Abbrechen",
            danger: true
        });
        if (confirmed) {
            if (!(await chatEntfernen(chatId))) return;
            showToast("Der Chat wurde gelöscht.", "success");
        }
    });
}

if (blockUserBtn) {
    blockUserBtn.addEventListener("click", async () => {
        if (!activeChatId || isOfficialForum(activeChatId)) return;

        // Mit Datenbank-Erweiterung: richtig blockieren – der Chat wird nur für dich ausgeblendet und bleibt
        // (z. B. als Verlauf für Meldungen) erhalten; von der Person kommen keine Nachrichten mehr an
        const chatId = activeChatId, chatObj = allChatsCache.find(c => c.id === chatId);
        if (socialReady && chatObj && chatObj.user1_id !== chatObj.user2_id) {
            blockUserById(chatObj.user1_id === currentUser.id ? chatObj.user2_id : chatObj.user1_id);
            return;
        }

        const confirmed = await showDialog({
            icon: "fa-ban",
            title: "Nutzer blockieren?",
            message: "Möchtest du diesen Nutzer blockieren und den Chat entfernen?",
            confirmText: "Blockieren",
            cancelText: "Abbrechen",
            danger: true
        });
        if (confirmed) {
            if (!(await chatEntfernen(chatId))) return;
            showToast("Der Nutzer wurde blockiert.", "success");
        }
    });
}

if (chatForm) {
    chatForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const supabase = window.supabaseClient || window.supabase;
        const text = messageInput ? messageInput.value.trim() : "";
        const files = imageUploadInput ? Array.from(imageUploadInput.files) : [];

        // Der Chat und die Antwort zum Zeitpunkt des Sendens – danach darf man in Ruhe den Chat wechseln
        const zielChat = activeChatId, zielKanal = kanalJetzt(), zielThema = themaJetzt(), zielOrt = ortJetzt(), antwortAuf = replyingToId;
        if ((!text && files.length === 0) || !zielChat || !currentUser?.id || !supabase || laufendeSendungen.has(zielOrt)) return;
        const zusatz = { ...(zielKanal ? { channel_id: zielKanal } : {}), ...(zielThema ? { thema: zielThema } : {}), ...window.gsraChatExtras?.erwaehnungen(text), ...window.gsraSchreiben?.zusatz() };

        for (const file of files) {
            if (file.size > medienGrenze(file)) {
                showToast(file.type.startsWith("video/") ? "Das Video ist zu groß. Bitte kürze es vor dem Senden." : "Die Datei ist größer als 50 MB und kann nicht gesendet werden.", "error");
                return;
            }
        }

        if (zielChat === officialForumChatId && !isAdminUser) {
            showToast("Nur Administratoren können im offiziellen Forum schreiben.", "error");
            return;
        }

        // Regeln der Gruppe (SQL 073) vor dem ersten Beitrag bestätigen; der Text bleibt im Eingabefeld stehen
        if (!editingMessageId && window.gsraGruppen?.gueltig(zielChat) && window.gsraGruppen.regelnOffen()) {
            const gruppe = allChatsCache.find(c => c.id === zielChat);
            if (gruppe) return window.gsraGruppen.regelnZeigen(gruppe, () => { if (ortJetzt() === zielOrt) sendBtn?.click(); });
        }

        const sendeStand = (stand) => {
            if (stand === null) laufendeSendungen.delete(zielOrt); else laufendeSendungen.set(zielOrt, stand);
            sendeknopfZeigen();
        };
        sendeStand("");

        try {
            if (editingMessageId) {
                // Erst wenn die Datenbank die Änderung angenommen hat, verschwindet der Text aus dem Eingabefeld
                const { data: geaendert, error: editError } = await supabase.from("messages").update({ text: text, is_edited: true }).eq("id", editingMessageId).select("*");
                if (editError || !geaendert?.length) throw editError || new Error("Nachricht nicht geändert");
                eingabeErledigt(zielOrt);
                eigeneNachricht("UPDATE", geaendert[0]);
                return;
            }

            let mediaUrls = [];
            const storage = supabase.storage.from("chat_attachments");
            const pathFor = (name) => window.gsraChatMedia ? window.gsraChatMedia.uploadPath(zielChat, currentUser.id, name, zielKanal) : name;
            const { mb } = files.length && window.gsraChatMedia ? await window.gsraChatMedia.regeln() : { mb: 50 };
            for (const [index, original] of files.entries()) {
                // Fotos verkleinern (höchstens 1920 px, ohne Standortdaten)
                let file = window.gsraShrinkImage ? await window.gsraShrinkImage(original, 1920) : original;
                let thumb = null;
                let duration = null;
                // Vorschaubild für Fotos und Videos, große Videos auf 720p verkleinern (src/medien-vorbereiten.ts)
                if (window.gsraMedienVorbereiten) {
                    const showProgress = (share) => sendeStand(`${Math.round(((index + share) / files.length) * 100)}%`);
                    if (file.type.startsWith("video/")) showToast("Das Video wird für den Versand verkleinert …", "info");
                    const prepared = await window.gsraMedienVorbereiten(file, showProgress, mb);
                    file = prepared.datei;
                    thumb = prepared.vorschau;
                    duration = prepared.dauer;
                    sendeStand("");
                }
                const ext = (file.type === "video/mp4" ? "mp4" : String(file.name.split(".").pop() || "")).toLowerCase();
                const fileExt = /^[a-z0-9]{1,5}$/.test(ext) ? ext : "bin";
                const id = `${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
                // Erst das Vorschaubild; klappt es, bekommt das Original den Namen „chatv_…“ (= hat Vorschau, siehe chat-medien.js)
                let prefix = "chat_";
                if (thumb) {
                    const { error: thumbErr } = await storage.upload(pathFor(`chatv_${id}.vorschau.jpg`), thumb, { contentType: "image/jpeg" });
                    if (!thumbErr) {
                        prefix = "chatv_";
                        window.gsraChatMedia?.behalten(pathFor(`chatv_${id}.vorschau.jpg`), thumb);
                    }
                }
                const durationPart = prefix === "chatv_" && duration ? `_${Math.min(99999, Math.round(duration))}s` : "";
                // Privater Speicher (SQL 032): Ordner des Chats und eigener Unterordner
                const fileName = pathFor(`${prefix}${id}${durationPart}.${fileExt}`);
                const { error: uploadErr } = await storage.upload(fileName, file, { contentType: file.type || undefined });
                if (uploadErr) throw uploadErr;
                window.gsraChatMedia?.behalten(fileName, file); // Selbst Gesendetes nie wieder herunterladen
                const { data: pubData } = storage.getPublicUrl(fileName);
                mediaUrls.push(pubData.publicUrl);
            }

            const finalMediaUrl = mediaUrls.length > 0 ? mediaUrls.join(",") : null;

            const { data: gesendet, error: sendError } = await supabase.from("messages").insert([{
                chat_id: zielChat,
                sender_id: currentUser.id,
                text: text || (finalMediaUrl ? "[Medien]" : ""),
                image_url: finalMediaUrl,
                reply_to: antwortAuf || null,
                ...zusatz
            }]).select("*");
            // Abgelehnt (z. B. Spam-Limit): Text bleibt im Eingabefeld, Hinweis statt stillem Verschwinden
            if (sendError) throw sendError;

            window.gsraLesen?.geantwortet();
            // Während des Sendens weitergeschrieben: Das Neue bleibt stehen
            const feld = eingabeOrt === zielOrt && !editingMessageId ? messageInput.value : "", weiter = feld.trim() === text ? "" : feld.trimStart().startsWith(text) ? feld.trimStart().slice(text.length).trimStart() : feld;
            eingabeErledigt(zielOrt);
            if (weiter.trim()) { eingabeSetzen({ text: weiter }); messageInput.dispatchEvent(new Event("input", { bubbles: true })); }
            if (emojiPickerWrapper && ortJetzt() === zielOrt) emojiPickerWrapper.style.display = "none";
            markChatAsRead(zielChat);
            eigeneNachricht("INSERT", gesendet?.[0]);
        } catch (err) {
            console.error("Fehler beim Senden:", err);
            const grund = await window.gsraSendeGrund?.(err);
            const eigenerText = grund || (window.gsraMedienFehler && err instanceof window.gsraMedienFehler ? err.message : "");
            showToast(eigenerText ? eigenerText : editingMessageId ? "Die Änderung konnte nicht gespeichert werden. Bitte versuche es erneut." : "Die Nachricht konnte nicht gesendet werden. Bitte versuche es erneut.", "error");
        } finally {
            sendeStand(null);
        }
    });
}