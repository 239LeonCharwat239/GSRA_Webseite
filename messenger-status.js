/* =========================================
   GSRA - Messenger: Online-Status & „Spielt gerade …“, Häkchen (gesendet/zugestellt/gelesen),
   „Als ungelesen markieren“ und „Mehr lesen“ bei langen Nachrichten
   (ergänzt messenger.js – der gemeinsame Zustand steht dort)
========================================= */

const GSRA_GAMES = [
    "iRacing", "Assetto Corsa Competizione", "Le Mans Ultimate", "Assetto Corsa", "Assetto Corsa EVO",
    "Automobilista 2", "F1 25", "rFactor 2", "RaceRoom", "Gran Turismo 7", "Forza Motorsport", "BeamNG.drive"
];
const ONLINE_WINDOW_MS = 3 * 60 * 1000;

let presenceByUser = new Map();
let presenceReady = false;
let chatReads = [];
let readsReady = false;
let readsChannel = null;
let readsChatId = null;
let markReadTimer = null;
let gelesenWartet = null;              // Ort (Chat oder Chat/Kanal), dessen „gelesen“ gleich gemeldet wird
let gelesenZuletzt = { ort: null, am: 0 };
let presenceAm = 0;                    // wann der Online-Status zuletzt geholt wurde
let freundeOnlineNeu = true;           // false: Datenbank noch ohne SQL 076
const GROSSE_GRUPPE = 20;

function statusDb() {
    return window.supabaseClient || window.supabase;
}

/* ---------- Online-Status & Spielstatus (sichtbar für Freunde) ---------- */

// Holt nur die eigenen Freunde (freunde_online, SQL 076) – vorher prüfte die Datenbank dafür jede Minute jedes Mitglied.
// Der Takt kommt vom gemeinsamen Lebenszeichen (auth-nav.js, „gsra:puls“); im versteckten Tab ruht die Anzeige.
async function loadPresence(sofort = false) {
    const supabase = statusDb();
    if (!supabase || !currentUser?.id || (!sofort && (document.hidden || Date.now() - presenceAm < 20000))) return;
    presenceAm = Date.now();
    const felder = "user_id, last_seen_at, offline_at, current_game";
    let antwort = freundeOnlineNeu ? await supabase.rpc("freunde_online").select(felder) : null;
    if (antwort?.error && isMissingFunction(antwort.error)) freundeOnlineNeu = false;
    if (!freundeOnlineNeu) antwort = await supabase.from("user_presence").select(felder);
    if (antwort.error) return; // z. B. kurz kein Netz: der letzte Stand bleibt stehen
    presenceReady = true;
    presenceByUser = new Map((antwort.data || []).map(p => [p.user_id, p]));
    refreshPresenceViews();
}

async function refreshPresenceFor(userId) {
    const supabase = statusDb();
    if (!supabase || !presenceReady || !userId) return;
    const { data } = await supabase.from("user_presence").select("*").eq("user_id", userId).maybeSingle();
    if (data) presenceByUser.set(userId, data);
}

// Online: Lebenszeichen in den letzten 3 Minuten und nicht abgemeldet (offline_at, SQL 049)
function isUserOnline(userId) {
    const p = presenceByUser.get(userId);
    return Boolean(p && !p.offline_at && Date.now() - new Date(p.last_seen_at).getTime() < ONLINE_WINDOW_MS);
}

function currentGameOf(userId) {
    return isUserOnline(userId) ? (presenceByUser.get(userId)?.current_game || null) : null;
}

function lastSeenText(userId) {
    const p = presenceByUser.get(userId);
    if (!p) return "";
    if (isUserOnline(userId)) return "online";
    const seen = new Date(p.last_seen_at);
    // Unter 2 Minuten „gerade eben“, danach volle Minuten („vor 2 Min.“, „vor 3 Min.“ …)
    const minutes = Math.floor((Date.now() - seen.getTime()) / 60000);
    if (minutes < 2) return "zuletzt online gerade eben";
    if (minutes < 60) return `zuletzt online vor ${minutes} Min.`;
    const time = seen.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    if (seen.toDateString() === new Date().toDateString()) return `zuletzt online heute um ${time}`;
    const gestern = new Date();
    gestern.setDate(gestern.getDate() - 1);
    if (seen.toDateString() === gestern.toDateString()) return `zuletzt online gestern um ${time}`;
    return `zuletzt online am ${seen.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })}`;
}

function onlineFriendIds() {
    return friendshipRows
        .filter(f => f.status === "accepted")
        .map(f => (f.user_id === currentUser.id ? f.friend_id : f.user_id))
        .filter(isUserOnline);
}

// Grüner Punkt am Profilbild, Controller-Symbol, wenn gerade gespielt wird
function decorateChatItem(item, chat) {
    if (!presenceReady || chat.user1_id === chat.user2_id) return;
    const otherId = chat.user1_id === currentUser.id ? chat.user2_id : chat.user1_id;
    if (!isUserOnline(otherId)) return;
    item.querySelector(".wa-avatar")?.classList.add("is-online");
    const game = currentGameOf(otherId);
    const name = item.querySelector(".wa-chat-name");
    if (game && name) {
        const tag = document.createElement("i");
        tag.className = "fa-solid fa-gamepad wa-game-tag";
        tag.title = `Spielt gerade ${game}`;
        name.after(tag);
    }
}

function decoratePersonRow(row, userId) {
    if (!presenceReady || !isUserOnline(userId)) return;
    row.querySelector(".wa-avatar")?.classList.add("is-online");
    const game = currentGameOf(userId);
    if (game && !row.querySelector(".wa-person-note")) {
        const note = document.createElement("span");
        note.className = "wa-person-note wa-game-note";
        note.innerHTML = '<i class="fa-solid fa-gamepad"></i> <span></span>';
        note.querySelector("span").textContent = game;
        row.appendChild(note);
    }
}

// Kopfzeile im Direktchat: „online · spielt gerade iRacing“ bzw. „zuletzt online …“
function updateChatHeaderPresence() {
    const chat = allChatsCache.find(c => c.id === activeChatId);
    if (!presenceReady || !chat || chat.user1_id === chat.user2_id || !chatSubtitleText) return;
    const otherId = chat.user1_id === currentUser.id ? chat.user2_id : chat.user1_id;
    const seen = lastSeenText(otherId);
    const game = currentGameOf(otherId);
    if (!seen) return;
    chatSubtitleText.textContent = game ? `online · spielt gerade ${game}` : seen;
    chatSubtitleText.classList.toggle("is-online", isUserOnline(otherId));
}

function refreshPresenceViews() {
    renderChatsList();
    updateChatHeaderPresence();
    if (newChatPanel && newChatPanel.classList.contains("open")) renderNewChatPanel();
}

/* ---------- Spielstatus selbst wählen ---------- */

function openGameStatusDialog() {
    if (!presenceReady) {
        showToast("Der Spielstatus ist in der Datenbank noch nicht eingerichtet.", "info");
        return;
    }
    const current = presenceByUser.get(currentUser.id)?.current_game || "";
    const overlay = document.createElement("div");
    overlay.className = "gsra-dialog-overlay";
    overlay.innerHTML = `
        <div class="gsra-dialog gsra-game-dialog" role="dialog" aria-modal="true">
            <button type="button" class="gsra-dialog-close" title="Schließen"><i class="fa-solid fa-xmark"></i></button>
            <div class="gsra-dialog-icon"><i class="fa-solid fa-gamepad"></i></div>
            <h3 class="gsra-dialog-title">Was spielst du gerade?</h3>
            <p class="gsra-dialog-message">Deine Freunde sehen deinen Spielstatus, solange du online bist. Gehst du offline, verschwindet er automatisch.</p>
            <div class="gsra-game-grid"></div>
            <div class="gsra-game-custom">
                <input type="text" class="gsra-dialog-input" maxlength="40" placeholder="Anderes Spiel eingeben" autocomplete="off">
                <button type="button" class="gsra-dialog-btn primary">Übernehmen</button>
            </div>
            <div class="gsra-dialog-actions">
                ${current ? '<button type="button" class="gsra-dialog-btn secondary gsra-game-clear"><i class="fa-solid fa-xmark"></i> Spielstatus entfernen</button>' : ""}
            </div>
        </div>`;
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
    const pick = async (game) => {
        close();
        await setGameStatus(game);
    };
    const grid = overlay.querySelector(".gsra-game-grid");
    GSRA_GAMES.forEach(game => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `gsra-game-option${game === current ? " selected" : ""}`;
        btn.textContent = game;
        btn.addEventListener("click", () => pick(game));
        grid.appendChild(btn);
    });
    const input = overlay.querySelector(".gsra-game-custom input");
    if (current && !GSRA_GAMES.includes(current)) input.value = current;
    const applyCustom = () => {
        const value = input.value.trim();
        if (!value) {
            input.classList.add("invalid");
            input.focus();
            return;
        }
        pick(value);
    };
    overlay.querySelector(".gsra-game-custom button").addEventListener("click", applyCustom);
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); applyCustom(); } });
    input.addEventListener("input", () => input.classList.remove("invalid"));
    overlay.querySelector(".gsra-game-clear")?.addEventListener("click", () => pick(null));
    overlay.querySelector(".gsra-dialog-close").addEventListener("click", close);
    overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) close(); });
    document.addEventListener("keydown", onKey, true);
    document.body.appendChild(overlay);
}

async function setGameStatus(game) {
    const { error } = await statusDb().rpc("touch_presence", { _game: game, _set_game: true });
    if (error) {
        showToast(error.message, "error");
        return;
    }
    // Für das Lebenszeichen (auth-nav.js): Wer ein Spiel gesetzt hat, bleibt beim Fahren im Hintergrund online
    try { if (game) localStorage.setItem("gsra_eigenes_spiel", "1"); else localStorage.removeItem("gsra_eigenes_spiel"); } catch (e) { /* egal */ }
    await loadPresence(true);
    if (typeof renderWelcomeInfo === "function") renderWelcomeInfo();
    showToast(game ? `Dein Spielstatus: ${game}` : "Spielstatus entfernt.", "success");
}

/* ---------- Häkchen: gesendet (eins), zugestellt (zwei), gelesen (zwei gelbe) ---------- */

// Aufgerufen, sobald ein Chat geöffnet bzw. neu geladen wird
function onChatOpened(chatId) {
    if (typeof cancelVoiceRecordingFor === "function") cancelVoiceRecordingFor(ortJetzt());
    if (readsChatId !== chatId) subscribeChatReads(chatId);
    scheduleMarkRead();
}

async function lesestaendeHolen(chatId) {
    const { data, error } = await statusDb().from("chat_reads").select("user_id, last_read_at, last_delivered_at").eq("chat_id", chatId);
    if (readsChatId !== chatId) return false;
    readsReady = !error;
    if (error) return false;
    chatReads = data || [];
    updateReadTicks();
    return true;
}

// Häkchen im offenen Chat. Im offiziellen Forum gibt es keine (es lesen alle mit). Live nur in Direktchats und kleinen Gruppen:
// In einer Gruppe mit 500 Leuten löste sonst jede Nachricht 500 × 500 Meldungen aus – dort genügt der Stand jede Minute.
async function subscribeChatReads(chatId) {
    const supabase = statusDb();
    if (!supabase) return;
    if (readsChannel) {
        supabase.removeChannel(readsChannel);
        readsChannel = null;
    }
    readsChatId = chatId;
    chatReads = [];
    if (isOfficialForum(chatId) || !(await lesestaendeHolen(chatId)) || chatReads.length > GROSSE_GRUPPE) return;
    readsChannel = supabase
        .channel(`chat_reads_${chatId}_${Date.now()}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "chat_reads", filter: `chat_id=eq.${chatId}` }, (payload) => {
            const row = payload.new;
            if (readsChatId !== chatId || !row?.user_id) return;
            chatReads = chatReads.filter(r => r.user_id !== row.user_id).concat(row);
            updateReadTicks();
        })
        .subscribe();
}

// Geöffneten Chat als gelesen melden: kurz nach dem Öffnen, danach höchstens alle 5 Sekunden (große Gruppen: 30 Sekunden) –
// auch wenn in der Zwischenzeit viele Nachrichten kommen. Beim Chatwechsel und beim Verlassen der Seite sofort.
function scheduleMarkRead() {
    const ort = ortVon(activeChatId, kanalJetzt()); // ein Thema gehört zum Lesestand seines Kanals
    if (!activeChatId || document.hidden || gelesenWartet === ort) return;
    gelesenMelden();
    gelesenWartet = ort;
    const pause = isOfficialForum(activeChatId) || chatReads.length > GROSSE_GRUPPE ? 30000 : 5000;
    const seit = gelesenZuletzt.ort === ort ? Date.now() - gelesenZuletzt.am : pause;
    markReadTimer = setTimeout(gelesenMelden, Math.max(600, pause - seit));
}

function gelesenMelden() {
    clearTimeout(markReadTimer);
    const ort = gelesenWartet;
    gelesenWartet = null;
    if (!ort) return;
    gelesenZuletzt = { ort, am: Date.now() };
    const [chat, kanal] = ort.split("/");
    // Gruppen merken sich den Stand je Kanal (SQL 079); die Funktion meldet auch den ganzen Chat als gelesen
    const jeKanal = window.gsraMessenger.istGruppe(chat) && window.gsraMessenger.kann079();
    (jeKanal ? statusDb()?.rpc("mark_channel_read", { _chat: chat, _channel: kanal || null }) : statusDb()?.rpc("mark_chat_read", { _chat_id: chat }))?.then(() => {}, () => {});
}

function readStateFor(createdAt, chatId) {
    const chat = allChatsCache.find(c => c.id === chatId);
    if (!readsReady || !chat || isOfficialForum(chat.id) || window.gsraKanaele?.hatKanaele(chat.id)) return null; // mit Kanälen: Wer liest was, wäre geraten
    const recipients = chat.user1_id !== chat.user2_id
        ? [chat.user1_id === currentUser.id ? chat.user2_id : chat.user1_id]
        : activeGroupMembers.map(m => m.user_id).filter(id => id !== currentUser.id);
    if (recipients.length === 0) return "sent";
    const sentAt = new Date(createdAt).getTime();
    const byUser = new Map(chatReads.map(r => [r.user_id, r]));
    const reachedAll = (fields) => recipients.every(id => {
        const row = byUser.get(id);
        return fields.some(field => row?.[field] && new Date(row[field]).getTime() >= sentAt);
    });
    if (reachedAll(["last_read_at"])) return "read";
    if (reachedAll(["last_delivered_at", "last_read_at"])) return "delivered";
    return "sent";
}

function applyTickState(span, state) {
    span.className = `msg-ticks ${state}`;
    span.innerHTML = state === "sent" ? '<i class="fa-solid fa-check"></i>' : '<i class="fa-solid fa-check-double"></i>';
    span.title = state === "read" ? "Gelesen" : (state === "delivered" ? "Zugestellt" : "Gesendet");
}

function createReadTicks(msg) {
    if (istNotizen(allChatsCache.find(c => c.id === msg.chat_id))) return null; // an sich selbst: niemand, der lesen könnte
    const state = readStateFor(msg.created_at, msg.chat_id);
    if (!state) return null;
    const span = document.createElement("span");
    span.dataset.created = msg.created_at;
    span.dataset.chat = msg.chat_id;
    applyTickState(span, state);
    return span;
}

function updateReadTicks() {
    document.querySelectorAll("#chatMessages .msg-ticks").forEach(span => {
        const state = readStateFor(span.dataset.created, span.dataset.chat);
        if (state) applyTickState(span, state);
    });
}

/* ---------- Als ungelesen markieren (neueste Nachricht der anderen) ---------- */

// Hinweise wie „Max hat den Chat eröffnet.“ – der ganze Satz muss passen. Sonst gälte auch „Hab mein Setup umbenannt“ als Hinweis:
// ohne Menü, nicht zu melden und beim zweiten Mal ausgeblendet
const SYSTEM_TEXT_PATTERN = new RegExp("^[^\\n]{1,80}? (?:hat den Chat eröffnet\\.|hat das Forum erstellt\\.|hat (?:das Forum|den Chat) in \"[^\\n]*\" umbenannt\\.|hat [^\\n]{1,80} (?:zum Forum hinzugefügt|aus der Gruppe entfernt)\\."
    + "|hat die Gruppe verlassen\\.|ist dem Forum beigetreten\\.|hat das Forum (?:öffentlich|wieder privat) gemacht\\.[^\\n]*|hat selbstlöschende Nachrichten (?:ein|aus)geschaltet[^\\n]{0,40})$");

function isNewestForeignMessage(msg) {
    if (!msg || String(msg.sender_id) === String(currentUser?.id)) return false;
    /** @type {any} */
    let newest = null;
    messagesCacheMap.forEach(m => {
        if (!m.sender_id || String(m.sender_id) === String(currentUser.id) || hiddenMessageIds.has(String(m.id))) return;
        if (DELETED_TEXTS.includes(m.text) || (SYSTEM_TEXT_PATTERN.test(m.text || "") && !m.image_url && !m.audio_url)) return;
        if (!newest || new Date(m.created_at) >= new Date(newest.created_at)) newest = m;
    });
    return Boolean(newest && String(newest.id) === String(msg.id));
}

function markMessageUnread(msg) {
    if (!currentUser?.id || !msg?.chat_id) return;
    window.gsraMarkiert?.setzen(currentUser.id, msg.chat_id, true); // merkt sich dieser Browser, bis der Chat wieder geöffnet wird
    const chat = allChatsCache.find(c => c.id === msg.chat_id);
    if (chat) chat.unread = true;
    // Chat schließen – sonst wäre er sofort wieder gelesen
    readsChatId = null;
    chatSchliessen();
    updateGlobalUnreadState();
    renderChatsList();
    showToast("Der Chat ist wieder als ungelesen markiert.", "success");
}

/* ---------- „Mehr lesen“ bei langen Nachrichten (wie bei WhatsApp) ---------- */

// Zuerst höchstens 600 Zeichen bzw. 12 Zeilen, jeder Klick zeigt bis zu 1500 Zeichen bzw. 30 Zeilen mehr
const READ_MORE_FIRST = { chars: 600, lines: 12 };
const READ_MORE_STEP = { chars: 1500, lines: 30 };
const readMoreShown = new Map(); // Nachrichten-ID → angezeigte Zeichen (bleibt beim Neuzeichnen des Chats erhalten)

// Länge des nächsten Abschnitts – möglichst am Wortende geschnitten
function readMoreCut(text, { chars, lines }) {
    let end = Math.min(text.length, chars);
    let breaks = 0;
    for (let i = 0; i < end; i++) {
        if (text[i] === "\n" && ++breaks >= lines) {
            end = i;
            break;
        }
    }
    if (end >= text.length) return text.length;
    const space = text.lastIndexOf(" ", end);
    return Math.max(1, space > end - 60 && space > 0 ? space : end);
}

function setupReadMore(msg, textDiv, footerDiv) {
    const text = msg.text || "";
    const id = String(msg.id);
    let shown = readMoreShown.get(id) || readMoreCut(text, READ_MORE_FIRST);
    if (shown >= text.length) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "msg-read-more";
    button.innerHTML = '<i class="fa-solid fa-angles-down"></i> Mehr lesen';
    const render = () => {
        const done = shown >= text.length;
        nachrichtentext(textDiv, done ? text : `${text.slice(0, shown).trimEnd()} …`, msg);
        button.hidden = done;
    };
    button.addEventListener("click", (e) => {
        if (isMultiSelectMode) return;
        e.stopPropagation();
        shown += readMoreCut(text.slice(shown), READ_MORE_STEP);
        readMoreShown.set(id, shown);
        render();
    });
    footerDiv.prepend(button);
    render();
}

/* ---------- Start ---------- */

document.addEventListener("DOMContentLoaded", () => {
    // Zurück im Tab: geöffneten Chat als gelesen werten (wie bei WhatsApp)
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) { gelesenMelden(); return; } // schon gesehen, aber noch nicht gemeldet
        if (!currentUser?.id) return;
        loadPresence();
        if (!activeChatId) return;
        markChatAsRead(activeChatId);
        renderChatsList();
        scheduleMarkRead();
    });
    window.addEventListener("pagehide", gelesenMelden);
});

// Wird von messenger.js nach dem Laden der Chats aufgerufen
function initStatusFeatures() {
    loadPresence(true);
    document.addEventListener("gsra:puls", () => {
        loadPresence();
        // Große Gruppen: Häkchen ohne Live-Verbindung, dafür jede Minute aufgefrischt
        if (activeChatId && readsChatId === activeChatId && chatReads.length > GROSSE_GRUPPE && !document.hidden) lesestaendeHolen(activeChatId);
    });
}
