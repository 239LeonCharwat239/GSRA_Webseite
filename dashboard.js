/* =========================================
   GSRA - Dashboard Steuerung & Profil
========================================= */

document.addEventListener("DOMContentLoaded", async () => {
    const client = window.supabaseClient || window.supabase;
    if (!client) return;

    const userContent = document.getElementById("userContent");
    const dashUsername = document.getElementById("dashUsername");
    const dashEmail = document.getElementById("dashEmail");
    const dashCreated = document.getElementById("dashCreated");
    const dashAvatar = document.getElementById("dashAvatar");
    const dashGsraId = document.getElementById("dashGsraId");
    const editAvatarFile = document.getElementById("editAvatarFile");
    const socialLinksEditor = document.getElementById("socialLinksEditor");
    const addSocialLinkBtn = document.getElementById("addSocialLinkBtn");
    const editUsername = document.getElementById("editUsername");
    const editBio = document.getElementById("editBio");
    const profileForm = document.getElementById("profileForm");
    const friendRequestForm = document.getElementById("friendRequestForm");
    const friendUsernameInput = document.getElementById("friendUsernameInput");
    const friendsListContainer = document.getElementById("friendsListContainer");

    let currentUser = null;

    try {
        const { data: { session }, error } = await client.auth.getSession();
        // Nicht angemeldet: Den Anmelde-Hinweis über der Seite zeigt auth-nav.js
        if (error || !session || !session.user) return;

        currentUser = session.user;
        dashEmail.textContent = currentUser.email || "";
        // Immer zweistellig: 01.09.2026 statt 1.9.2026
        dashCreated.textContent = new Date(currentUser.created_at).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
        // Abo-Stufe (Paddock, Pole oder Alliance) – Details und Verwaltung auf der Abo-Seite
        if (typeof window.showPlanBadge === "function") window.showPlanBadge(document.getElementById("dashPlan"), currentUser.id);
        if (typeof window.gsraRenderReputation === "function") window.gsraRenderReputation(document.getElementById("dashReputation"), currentUser.id);
    const marktZeigen = () => window.gsraMarkt.bewertungen(document.getElementById("dashMarkt"), currentUser.id, true);
    if (window.gsraMarkt) marktZeigen(); else document.addEventListener("gsra-markt-bereit", marktZeigen, { once: true });

        // Profil aus Tabelle laden
        let { data: profile, error: profilFehler } = await client
            .from("profiles")
            .select("*")
            .eq("id", currentUser.id)
            .maybeSingle();
        // Ohne geladenes Profil stünde das Formular leer da – „Speichern“ würde Text, Links und Sprachen löschen
        if (profilFehler) throw profilFehler;

        // Visibility-Header: eigenen Namen zeigen oder nicht (Standard: an; wirkt nur mit Pole oder Alliance)
        const showInHeader = document.getElementById("dashShowInHeader");
        if (showInHeader) {
            const supported = profile && Object.prototype.hasOwnProperty.call(profile, "show_in_header");
            showInHeader.closest(".dash-visibility-toggle").hidden = !supported;
            showInHeader.checked = profile?.show_in_header !== false;
            showInHeader.addEventListener("change", async () => {
                const { error } = await client.from("profiles").update({ show_in_header: showInHeader.checked }).eq("id", currentUser.id);
                if (error) {
                    showInHeader.checked = !showInHeader.checked;
                    showToast("Die Einstellung konnte nicht gespeichert werden.", "error");
                    return;
                }
                window.gsraMerker?.weg("namen");
                showToast(showInHeader.checked ? "Dein Name schwebt jetzt im Visibility-Header mit (mit Pole oder Alliance)." : "Dein Name erscheint nicht mehr im Visibility-Header.", "success");
            });
        }

        let username = profile?.username || currentUser.user_metadata?.username || currentUser.email.split("@")[0];
        dashUsername.textContent = username;
        if (editUsername) editUsername.value = username;
        if (editBio && profile?.bio) editBio.value = profile.bio;

        // Benutzername: einmal im Monat änderbar (die Datenbank prüft das zusätzlich)
        const usernameHint = document.querySelector("#usernameHint span");
        const nextNameChange = profile?.username_changed_at ? new Date(new Date(profile.username_changed_at).getTime() + 30 * 86400000) : null;
        if (nextNameChange && nextNameChange > new Date() && profile?.role !== "admin") {
            if (editUsername) editUsername.readOnly = true;
            if (usernameHint) usernameHint.textContent = `Du hast deinen Namen kürzlich geändert – die nächste Änderung ist ab dem ${nextNameChange.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })} möglich.`;
        }
        const showAvatar = (url) => {
            if (!dashAvatar) return;
            if (!url) {
                dashAvatar.innerHTML = '<i class="fa-solid fa-user"></i>';
                return;
            }
            const img = document.createElement("img");
            img.src = url;
            img.alt = "Profilbild";
            dashAvatar.replaceChildren(img);
        };
        showAvatar(profile?.avatar_url);

        // GSRA-ID: kurze, eindeutige Nummer – per Klick kopieren
        if (dashGsraId && profile?.gsra_id) {
            dashGsraId.innerHTML = `<i class="fa-solid fa-id-badge"></i> GSRA-ID #${String(profile.gsra_id).padStart(6, "0")} <i class="fa-regular fa-copy"></i>`;
            dashGsraId.style.display = "";
            dashGsraId.addEventListener("click", () => {
                navigator.clipboard.writeText(String(profile.gsra_id).padStart(6, "0")).then(
                    () => showToast("GSRA-ID kopiert.", "success"),
                    () => showToast("Kopieren nicht möglich.", "error")
                );
            });
        }

        // Rolle, Coach-Abzeichen und Herkunft wie im Profil für andere
        const dashBadges = document.getElementById("dashBadges");
        if (dashBadges && typeof window.gsraProfileBadges === "function") window.gsraProfileBadges(dashBadges, currentUser.id, profile);
        const dashOrigin = document.getElementById("dashOrigin");
        if (dashOrigin) {
            const origin = typeof window.gsraOriginLine === "function" ? window.gsraOriginLine(profile) : null;
            if (origin) dashOrigin.replaceChildren(origin);
            else dashOrigin.innerHTML = '<span class="dash-origin-empty"><i class="fa-solid fa-location-dot"></i> Nation und Sprachen kannst du unter „Profil bearbeiten“ angeben.</span>';
        }

        // Profil aktualisieren (Rolle und GSRA-ID schützt die Datenbank); fehlt es noch, wird es angelegt
        const saveProfile = async (changes) => {
            let { data: updatedRows, error: saveErr } = await client.from("profiles").update(changes).eq("id", currentUser.id).select("id");
            if (!saveErr && (!updatedRows || updatedRows.length === 0)) {
                ({ error: saveErr } = await client.from("profiles").upsert({ id: currentUser.id, username, ...changes }));
            }
            return saveErr;
        };

        // Profilbild: Klick öffnet Hochladen / Ändern / Löschen / Vergrößern – Drag & Drop eines Bildes ändert es direkt
        const uploadAvatar = async (file) => {
            if (!file) return;
            if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
                showToast("Bitte wähle ein Bild (PNG, JPG, WebP oder GIF).", "error");
                return;
            }
            // Ausschnitt wählen (nicht bei GIF, damit Animationen erhalten bleiben) – ergibt 512 × 512 px ohne Metadaten
            if (file.type !== "image/gif" && window.gsraCropImage) {
                const cropped = await window.gsraCropImage(file, { size: 512, title: "Profilbild zuschneiden" });
                if (!cropped) return; // abgebrochen
                file = cropped;
            } else if (window.gsraShrinkImage) {
                // Profilbilder werden höchstens 512 px groß angezeigt – kleiner hochladen spart Ladezeit und entfernt Standortdaten
                file = await window.gsraShrinkImage(file, 512, 0.88);
            }
            if (file.size > 5 * 1024 * 1024) {
                showToast("Das Bild darf höchstens 5 MB groß sein.", "error");
                return;
            }
            const fileExt = (file.name.split(".").pop() || "png").toLowerCase();
            dashAvatar.classList.add("loading");
            // Eigener Ordner je Nutzer (avatars/<Nutzer-ID>/…) – nur dort darf man selbst hochladen.
            // Zuerst die kleine Fassung für Listen (128 px, src/bilder.ts); klappt sie, bekommt das Bild das Kennzeichen „_k“.
            const stamp = Date.now();
            let suffix = "";
            const small = file.type !== "image/gif" && window.gsraBilder ? await window.gsraBilder.klein(file, 128) : null;
            if (small) {
                const { error: smallErr } = await client.storage.from("avatars").upload(`${currentUser.id}/${stamp}_k.klein.jpg`, small, { contentType: "image/jpeg", cacheControl: window.gsraBilder.cache });
                if (!smallErr) suffix = "_k";
            }
            const fileName = `${currentUser.id}/${stamp}${suffix}.${fileExt}`;
            const { error: uploadErr } = await client.storage.from("avatars").upload(fileName, file, { contentType: file.type, cacheControl: window.gsraBilder?.cache || "3600" });
            if (uploadErr) {
                dashAvatar.classList.remove("loading");
                showToast("Das Profilbild konnte nicht hochgeladen werden: " + uploadErr.message, "error");
                return;
            }
            const { data: pubData } = client.storage.from("avatars").getPublicUrl(fileName);
            const saveErr = await saveProfile({ avatar_url: pubData.publicUrl });
            dashAvatar.classList.remove("loading");
            if (saveErr) {
                showToast("Das Profilbild konnte nicht gespeichert werden.", "error");
                return;
            }
            profile = { ...(profile || {}), avatar_url: pubData.publicUrl };
            showAvatar(pubData.publicUrl);
            showToast("Dein Profilbild wurde aktualisiert.", "success");
        };

        const deleteAvatar = async () => {
            const confirmed = await showDialog({
                icon: "fa-trash",
                title: "Profilbild löschen?",
                message: "Statt deines Bildes erscheint dann wieder das Standard-Symbol.",
                confirmText: "Löschen",
                cancelText: "Abbrechen",
                danger: true
            });
            if (!confirmed) return;
            const oldUrl = profile?.avatar_url;
            const saveErr = await saveProfile({ avatar_url: null });
            if (saveErr) {
                showToast("Das Profilbild konnte nicht gelöscht werden.", "error");
                return;
            }
            // Datei im eigenen Ordner ebenfalls entfernen
            const path = oldUrl && oldUrl.split("/avatars/")[1];
            if (path && path.startsWith(`${currentUser.id}/`)) {
                const smallPath = /_k\.\w+$/.test(path) ? path.replace(/_k\.\w+$/, "_k.klein.jpg") : null;
                client.storage.from("avatars").remove([decodeURIComponent(path), ...(smallPath ? [decodeURIComponent(smallPath)] : [])]).catch(() => {});
            }
            profile = { ...(profile || {}), avatar_url: null };
            showAvatar(null);
            showToast("Dein Profilbild wurde gelöscht.", "success");
        };

        if (dashAvatar && editAvatarFile) {
            editAvatarFile.addEventListener("change", () => {
                uploadAvatar(editAvatarFile.files[0]);
                editAvatarFile.value = "";
            });
            dashAvatar.addEventListener("click", () => {
                const hasAvatar = Boolean(profile?.avatar_url);
                const items = [];
                if (hasAvatar) items.push({ icon: "fa-expand", text: "Vergrößern", onClick: () => showImageLightbox(profile.avatar_url) });
                items.push({ icon: "fa-upload", text: hasAvatar ? "Bild ändern" : "Bild hochladen", onClick: () => editAvatarFile.click() });
                // Aktuelles Bild neu zuschneiden (z. B. anderer Ausschnitt in der Schnellanzeige)
                if (hasAvatar && window.gsraCropImage && !/\.gif($|\?)/i.test(profile.avatar_url)) {
                    items.push({ icon: "fa-crop-simple", text: "Ausschnitt ändern", onClick: async () => {
                        try {
                            const res = await fetch(profile.avatar_url, { cache: "no-store" });
                            if (!res.ok) throw new Error(String(res.status));
                            const blob = await res.blob();
                            uploadAvatar(new File([blob], "profilbild", { type: blob.type || "image/jpeg" }));
                        } catch (err) {
                            showToast("Das aktuelle Profilbild konnte nicht geladen werden. Lade es bitte neu hoch.", "error");
                        }
                    } });
                }
                if (hasAvatar) items.push({ icon: "fa-trash", text: "Bild löschen", danger: true, onClick: deleteAvatar });
                showActionMenu(dashAvatar, items);
            });
            const wrap = dashAvatar.parentElement;
            wrap.addEventListener("dragover", (e) => {
                if (!Array.from(e.dataTransfer?.types || []).includes("Files")) return;
                e.preventDefault();
                wrap.classList.add("drop-target");
            });
            wrap.addEventListener("dragleave", () => wrap.classList.remove("drop-target"));
            wrap.addEventListener("drop", (e) => {
                e.preventDefault();
                wrap.classList.remove("drop-target");
                uploadAvatar(e.dataTransfer?.files?.[0]);
            });
        }

        // Social-Media-Links: je Link ein eigenes Feld, das Logo der Plattform erscheint automatisch
        const addSocialRow = (value = "") => {
            if (!socialLinksEditor || socialLinksEditor.children.length >= 8) return;
            const row = document.createElement("div");
            row.className = "dash-social-row";
            row.innerHTML = `
                <span class="dash-social-icon"></span>
                <input type="text" inputmode="url" maxlength="300" aria-label="Link zu deinem Kanal oder Profil" placeholder="z. B. youtube.com/@deinkanal">
                <button type="button" class="dash-social-remove" title="Link entfernen"><i class="fa-solid fa-xmark"></i></button>`;
            const input = row.querySelector("input");
            const icon = row.querySelector(".dash-social-icon");
            const syncIcon = () => {
                const link = normalizeSocialUrl(input.value);
                const platform = link ? socialPlatformOf(link) : { name: "", icon: "fa-solid fa-link", color: "#a0a5b1" };
                icon.innerHTML = socialIconHtml(platform);
                icon.style.color = platform.color;
                icon.title = link ? platform.name : "";
                input.classList.remove("invalid");
            };
            input.value = value;
            input.addEventListener("input", syncIcon);
            row.querySelector(".dash-social-remove").addEventListener("click", () => {
                row.remove();
                if (addSocialLinkBtn) addSocialLinkBtn.style.display = "";
                if (socialLinksEditor.children.length === 0) addSocialRow();
            });
            syncIcon();
            socialLinksEditor.appendChild(row);
            if (addSocialLinkBtn) addSocialLinkBtn.style.display = socialLinksEditor.children.length >= 8 ? "none" : "";
            return input;
        };
        const savedLinks = Array.isArray(profile?.social_links) ? profile.social_links : [];
        savedLinks.forEach(link => addSocialRow(link));
        if (savedLinks.length === 0) addSocialRow();
        if (addSocialLinkBtn) addSocialLinkBtn.addEventListener("click", () => addSocialRow()?.focus());

        // Nation und Sprachen (029/031): alle Länder und Sprachen, zum Eintippen mit Vorschlägen (höchstens 8 Sprachen)
        const countryInput = document.getElementById("editCountry");
        const languageBox = document.getElementById("editLanguages");
        const languageInput = document.getElementById("editLanguageInput");
        const languageQuick = document.getElementById("editLanguageQuick");
        const chosenLanguages = new Set(Array.isArray(profile?.languages) ? profile.languages : []);
        const profileHasOrigin = profile && Object.prototype.hasOwnProperty.call(profile, "languages");
        const countries = window.GSRA_COUNTRIES || [];
        const languages = window.GSRA_LANGUAGES || [];
        const countryByName = new Map(countries.map(([code, label]) => [label.toLocaleLowerCase("de"), code]));
        const languageByName = new Map(languages.map(([code, label]) => [label.toLocaleLowerCase("de"), code]));
        // Eigene Auswahllisten im GSRA-Stil (bewertungen.js) statt der Vorschläge des Browsers
        const combo = typeof window.gsraCombobox === "function" ? window.gsraCombobox : () => null;
        // Eingetippter Ländername → Code (leer = keine Angabe, unbekannt = Hinweis beim Speichern)
        const countryCode = () => {
            const value = (countryInput?.value || "").trim();
            return value ? countryByName.get(value.toLocaleLowerCase("de")) || null : "";
        };
        if (countryInput) {
            countryInput.value = profile?.country && typeof window.gsraCountryName === "function" ? window.gsraCountryName(profile.country) : "";
            countryInput.addEventListener("input", () => countryInput.classList.toggle("invalid", countryCode() === null && countryInput.value.trim().length > 3));
            countryInput.addEventListener("change", () => countryInput.classList.toggle("invalid", countryCode() === null));
            combo(countryInput, countries, {
                pinned: ["DE", "AT", "CH"], pinnedLabel: "Häufig", allLabel: "Alle Länder", showCode: true,
                onPick: (code, label) => {
                    countryInput.value = label;
                    countryInput.classList.remove("invalid");
                }
            });
        }

        const addLanguage = (code) => {
            if (chosenLanguages.has(code)) return true;
            if (chosenLanguages.size >= 8) {
                showToast("Du kannst höchstens 8 Sprachen auswählen.", "error");
                return false;
            }
            chosenLanguages.add(code);
            renderLanguages();
            return true;
        };
        const renderLanguages = () => {
            if (!languageBox) return;
            languageBox.replaceChildren();
            if (!chosenLanguages.size) {
                const none = document.createElement("span");
                none.className = "dash-lang-none";
                none.textContent = "Noch keine Sprache gewählt";
                languageBox.appendChild(none);
            }
            chosenLanguages.forEach(code => {
                const chip = document.createElement("button");
                chip.type = "button";
                chip.className = "dash-lang-chip active";
                chip.title = "Sprache entfernen";
                chip.textContent = typeof window.gsraLanguageName === "function" ? window.gsraLanguageName(code) : code;
                chip.insertAdjacentHTML("beforeend", ' <i class="fa-solid fa-xmark"></i>');
                chip.setAttribute("aria-label", `${chip.textContent.trim()} entfernen`);
                chip.addEventListener("click", () => {
                    chosenLanguages.delete(code);
                    renderLanguages();
                });
                languageBox.appendChild(chip);
            });
            // Schnellauswahl: häufige Sprachen, die noch fehlen
            if (languageQuick) {
                languageQuick.replaceChildren();
                (window.GSRA_COMMON_LANGUAGES || []).filter(code => !chosenLanguages.has(code)).forEach(code => {
                    const quick = document.createElement("button");
                    quick.type = "button";
                    quick.className = "dash-lang-chip";
                    quick.innerHTML = '<i class="fa-solid fa-plus"></i> ';
                    quick.append(typeof window.gsraLanguageName === "function" ? window.gsraLanguageName(code) : code);
                    quick.addEventListener("click", () => addLanguage(code));
                    languageQuick.appendChild(quick);
                });
            }
        };
        renderLanguages();
        if (languageInput) {
            const languageCombo = combo(languageInput, languages, {
                pinned: window.GSRA_COMMON_LANGUAGES || [], pinnedLabel: "Häufig", allLabel: "Alle Sprachen",
                onPick: (code) => {
                    if (addLanguage(code)) languageInput.value = "";
                    // Liste offen lassen, damit man gleich die nächste Sprache wählen kann
                    if (document.activeElement === languageInput) setTimeout(() => languageCombo?.refresh(), 0);
                }
            });
            languageInput.addEventListener("keydown", (e) => {
                if (e.key !== "Enter" || e.defaultPrevented) return;
                e.preventDefault(); // Enter speichert hier nicht das ganze Profil
                const code = languageByName.get(languageInput.value.trim().toLocaleLowerCase("de"));
                if (code) {
                    if (addLanguage(code)) languageInput.value = "";
                } else if (languageInput.value.trim()) {
                    showToast("Bitte wähle eine Sprache aus der Liste.", "error");
                }
            });
        }

        document.getElementById("dashLaden")?.remove();
        if (userContent) userContent.style.display = "block";

        // Profil speichern
        if (profileForm) {
            const speichernKnopf = profileForm.querySelector('button[type="submit"]');
            profileForm.addEventListener("submit", async (e) => {
                e.preventDefault();
                if (speichernKnopf.disabled) return; // Doppelklick
                const newUsername = editUsername.value.trim();
                const newBio = editBio.value.trim();

                // Links prüfen: nur echte Webadressen (ohne „https://“ wird es ergänzt)
                const socialLinks = [];
                /** @type {HTMLInputElement | null} */
                let invalidInput = null;
                (socialLinksEditor ? [...socialLinksEditor.querySelectorAll("input")] : []).forEach(input => {
                    if (!input.value.trim()) return;
                    const link = normalizeSocialUrl(input.value);
                    if (link) socialLinks.push(link);
                    else if (!invalidInput) invalidInput = input;
                });
                if (invalidInput) {
                    invalidInput.classList.add("invalid");
                    invalidInput.focus();
                    showToast("Bitte gib einen gültigen Link ein, z. B. youtube.com/@deinkanal.", "error");
                    return;
                }

                // Neuer Benutzername: vorher bestätigen, weil die nächste Änderung erst in 30 Tagen möglich ist
                if (newUsername !== username) {
                    const confirmed = await showDialog({
                        icon: "fa-signature",
                        title: "Benutzernamen ändern?",
                        message: `Dein neuer Name: „${newUsername}“\n\nDanach kannst du ihn erst in 30 Tagen wieder ändern.`,
                        confirmText: "Namen ändern",
                        cancelText: "Abbrechen"
                    });
                    if (!confirmed) return;
                }

                const changes = { username: newUsername, bio: newBio };
                // Nation und Sprachen nur mitschicken, wenn die Datenbank sie schon kennt (SQL 029)
                if (profileHasOrigin) {
                    const code = countryCode();
                    if (code === null) {
                        countryInput.classList.add("invalid");
                        countryInput.focus();
                        showToast("Bitte wähle deine Nation aus der Vorschlagsliste (oder lass das Feld leer).", "error");
                        return;
                    }
                    changes.country = code || null;
                    changes.languages = [...chosenLanguages];
                }
                speichernKnopf.disabled = true;
                let upsertErr = await saveProfile({ ...changes, social_links: socialLinks });
                // Social-Media-Links noch nicht in der Datenbank eingerichtet: Rest trotzdem speichern
                if (upsertErr && /social_links/i.test(upsertErr.message || "")) {
                    upsertErr = await saveProfile(changes);
                    if (!upsertErr) showToast("Hinweis: Social-Media-Links sind in der Datenbank noch nicht eingerichtet.", "info");
                }

                if (upsertErr) {
                    speichernKnopf.disabled = false;
                    // Verständliche Hinweise der Datenbank (z. B. Name nur einmal im Monat) direkt anzeigen
                    showToast(/Benutzername|^Zu lang|^Bitte gib|^Das Profilbild/.test(upsertErr.message || "") ? upsertErr.message : "Fehler beim Speichern des Profils.", "error");
                } else {
                    showToast("Profil erfolgreich aktualisiert!", "success");
                    setTimeout(() => location.reload(), 1200);
                }
            });
        }

        // Eigene Inserate und Setups im Überblick (mit Hinweis, wenn noch nichts da ist)
        const renderOwnList = (containerId, countId, rows, error, emptyHtml, rowHtml) => {
            const container = document.getElementById(containerId);
            const count = document.getElementById(countId);
            if (!container) return;
            if (error) {
                container.innerHTML = '<p class="dash-own-empty">Konnte nicht geladen werden.</p>';
                return;
            }
            if (count) count.textContent = rows.length ? `(${rows.length})` : "";
            container.innerHTML = rows.length ? rows.map(rowHtml).join("") : emptyHtml;
        };
        const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c]));
        const shortDate = (value) => (value ? new Date(value).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "");

        const [ownListings, ownSetups] = await Promise.all([
            client.from("marketplace").select("*").eq("user_id", currentUser.id).order("created_at", { ascending: false }),
            client.from("setups").select("id, simulation, car_model, track_name, likes, dislikes, created_at").eq("uploader_id", currentUser.id)
        ]);
        renderOwnList("ownListings", "ownListingsCount", ownListings.data || [], ownListings.error,
            `<div class="dash-own-empty"><p>Du hast noch keine Inserate.</p><a href="marktplatz.html?neu=1" class="login-btn">Erstes Inserat erstellen</a></div>`,
            (item) => {
                const image = (item.images || [])[0];
                return `
                <a class="dash-own-item" href="marktplatz.html?inserat=${encodeURIComponent(item.id)}">
                    <span class="dash-own-thumb">${/^https?:\/\//i.test(image || "") ? `<img src="${esc(image)}" alt="">` : '<i class="fa-solid fa-image"></i>'}</span>
                    <span class="dash-own-text"><strong>${esc(item.title)}</strong><small>${esc(shortDate(item.created_at))}${item.status === "reserviert" ? " · Reserviert" : item.status === "verkauft" ? " · Verkauft" : ""}</small></span>
                    <span class="dash-own-meta text-yellow">${(parseFloat(item.price) || 0).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €</span>
                </a>`;
            });
        const setupRows = (ownSetups.data || []).sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
        renderOwnList("ownSetups", "ownSetupsCount", setupRows, ownSetups.error,
            `<div class="dash-own-empty"><p>Du hast noch keine Setups hochgeladen.</p><a href="setups.html#setupUploadForm" class="login-btn">Setup hochladen</a></div>`,
            (item) => `
                <a class="dash-own-item" href="setups.html">
                    <span class="dash-own-thumb"><i class="fa-solid fa-sliders"></i></span>
                    <span class="dash-own-text"><strong>${esc(item.car_model)}</strong><small>${esc(item.simulation || "iRacing")} · ${esc(item.track_name)}</small></span>
                    <span class="dash-own-meta"><i class="fa-solid fa-thumbs-up"></i> ${Number(item.likes) || 0} <i class="fa-solid fa-thumbs-down"></i> ${Number(item.dislikes) || 0}</span>
                </a>`);

        // Zwei-Faktor-Anmeldung freiwillig für alle (Admins und Moderatoren: Pflicht, nicht abschaltbar)
        const mfaBtn = document.getElementById("mfaToggleBtn");
        const mfaGate = document.getElementById("mfaGate");
        const mfaStatus = document.getElementById("mfaStatus");
        const mustHaveMfa = ["admin", "moderator"].includes(profile?.role);
        const showMfaState = async () => {
            if (!window.gsraMfa || !mfaBtn) return;
            const { verified } = await window.gsraMfa.factors(client);
            mfaStatus.textContent = verified ? "Aktiv" : "Aus";
            mfaStatus.classList.toggle("on", Boolean(verified));
            mfaBtn.hidden = Boolean(verified && mustHaveMfa);
            mfaBtn.dataset.state = verified ? "on" : "off";
            mfaBtn.innerHTML = verified ? '<i class="fa-solid fa-power-off"></i> Ausschalten' : '<i class="fa-solid fa-shield-halved"></i> Einrichten';
        };
        mfaBtn?.addEventListener("click", async () => {
            if (mfaBtn.dataset.state === "on") {
                const ok = await showDialog({ icon: "fa-shield-halved", title: "Zwei-Faktor-Anmeldung ausschalten?", danger: true,
                    message: "Dein Konto ist dann nur noch mit dem Passwort geschützt.", confirmText: "Ausschalten", cancelText: "Abbrechen" });
                if (!ok) return;
                const error = await window.gsraMfa.disableMember(client);
                if (error) return showToast("Das hat nicht geklappt. Melde dich neu an und versuche es noch einmal.", "error");
                showToast("Zwei-Faktor-Anmeldung ist ausgeschaltet.", "success");
                return showMfaState();
            }
            mfaBtn.hidden = true;
            const done = await window.gsraMfa.enrollMember(client, mfaGate);
            mfaGate.style.display = "none";
            mfaGate.innerHTML = "";
            mfaBtn.hidden = false;
            if (done) showToast("Zwei-Faktor-Anmeldung ist eingerichtet. Ab jetzt fragt die GSRA bei der Anmeldung nach dem Code.", "success");
            showMfaState();
        });
        showMfaState();

        // Auf allen Geräten abmelden (wie „Alle Geräte abmelden“ bei WhatsApp): beendet jede Anmeldung dieses Kontos
        document.getElementById("signOutEverywhereBtn")?.addEventListener("click", async () => {
            const ok = await showDialog({
                icon: "fa-right-from-bracket",
                title: "Auf allen Geräten abmelden?",
                message: "Du wirst überall abgemeldet – auch hier. Danach meldest du dich einfach neu an.",
                confirmText: "Überall abmelden",
                cancelText: "Abbrechen"
            });
            if (!ok) return;
            const { error } = await client.auth.signOut({ scope: "global" });
            if (error) return showToast("Das Abmelden hat nicht geklappt. Bitte versuche es erneut.", "error");
            if (typeof window.gsraClearDeviceMedia === "function") await window.gsraClearDeviceMedia();
            window.location.href = "login.html";
        });

        // Bekannte Geräte (SQL 042): Meldet sich jemand mit einem anderen Gerät an, kommt eine E-Mail
        (async () => {
            const box = document.getElementById("knownDevices");
            const card = document.getElementById("knownDevicesCard");
            if (!box || !card) return;
            const { data, error } = await client.from("known_devices").select("label, first_seen, last_seen").order("last_seen", { ascending: false }).limit(30);
            if (error) return; // SQL 042 noch nicht ausgeführt: Karte bleibt verborgen
            const day = (iso) => new Date(iso).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
            box.replaceChildren();
            if (!data?.length) {
                const empty = document.createElement("li");
                empty.className = "dash-device-empty";
                empty.textContent = "Noch keine Geräte erfasst – sie erscheinen nach deiner nächsten Anmeldung.";
                box.appendChild(empty);
            }
            (data || []).forEach(d => {
                const li = document.createElement("li");
                const icon = document.createElement("i");
                icon.className = `fa-solid ${/Handy/.test(d.label) ? "fa-mobile-screen" : /Tablet/.test(d.label) ? "fa-tablet-screen-button" : "fa-desktop"}`;
                icon.setAttribute("aria-hidden", "true");
                const text = document.createElement("span");
                const name = document.createElement("strong");
                name.textContent = d.label;
                const when = document.createElement("small");
                when.textContent = `zuletzt angemeldet am ${day(d.last_seen)} · bekannt seit ${day(d.first_seen)}`;
                text.append(name, when);
                li.append(icon, text);
                box.appendChild(li);
            });
            card.hidden = false;
        })();

        // Konto löschen: Passwort bestätigen, dann endgültig löschen (die Datenbank prüft, dass das Passwort gerade eben bestätigt wurde)
        const deleteAccountBtn = document.getElementById("deleteAccountBtn");
        if (deleteAccountBtn) {
            deleteAccountBtn.addEventListener("click", () => {
                const overlay = document.createElement("div");
                overlay.className = "gsra-dialog-overlay";
                overlay.innerHTML = `
                    <div class="gsra-dialog danger" role="dialog" aria-modal="true">
                        <button type="button" class="gsra-dialog-close" title="Schließen"><i class="fa-solid fa-xmark"></i></button>
                        <div class="gsra-dialog-icon"><i class="fa-solid fa-user-xmark"></i></div>
                        <h3 class="gsra-dialog-title">Konto endgültig löschen?</h3>
                        <p class="gsra-dialog-message">Gelöscht werden dein Profil, deine Chats und Nachrichten, Freundschaften, Inserate und Setups. Gruppen, die du gegründet hast, gehen an ein anderes Mitglied über. Das lässt sich nicht rückgängig machen.\n\nBitte bestätige mit deinem Passwort:</p>
                        <input type="password" class="gsra-dialog-input" autocomplete="current-password" placeholder="Dein Passwort">
                        <div class="dash-captcha"></div>
                        <p class="dash-dialog-error" hidden></p>
                        <div class="gsra-dialog-actions">
                            <button type="button" class="gsra-dialog-btn secondary">Abbrechen</button>
                            <button type="button" class="gsra-dialog-btn primary">Endgültig löschen</button>
                        </div>
                    </div>`;
                const input = overlay.querySelector("input");
                const errorText = overlay.querySelector(".dash-dialog-error");
                const confirmBtn = overlay.querySelector(".gsra-dialog-btn.primary");
                // Bot-Schutz (captcha.js): das Passwort wird über eine Anmeldung geprüft
                let captcha = null;
                if (window.gsraCaptcha?.enabled) {
                    window.gsraCaptcha.mount(overlay.querySelector(".dash-captcha")).then(w => { captcha = w; }, () => {});
                }
                const close = () => {
                    document.removeEventListener("keydown", onKey, true);
                    captcha?.remove();
                    overlay.remove();
                };
                const onKey = (e) => {
                    if (e.key === "Escape" && !confirmBtn.disabled) {
                        e.preventDefault();
                        close();
                    } else if (e.key === "Enter" && e.target === input) {
                        e.preventDefault();
                        confirmBtn.click();
                    }
                };
                const fail = (message) => {
                    confirmBtn.disabled = false;
                    confirmBtn.textContent = "Endgültig löschen";
                    errorText.textContent = message;
                    errorText.hidden = false;
                };
                confirmBtn.addEventListener("click", async () => {
                    if (!input.value) {
                        input.classList.add("invalid");
                        input.focus();
                        return;
                    }
                    confirmBtn.disabled = true;
                    confirmBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Wird gelöscht …';
                    errorText.hidden = true;
                    let captchaToken;
                    if (window.gsraCaptcha?.enabled) {
                        captchaToken = captcha ? await captcha.token() : null;
                        if (!captchaToken) {
                            const gescheitert = captcha?.failed();
                            if (gescheitert) captcha.reset(); // nächster Versuch mit neuer Prüfung
                            fail(gescheitert
                                ? "Der Bot-Schutz konnte deinen Browser gerade nicht prüfen. Bitte lade die Seite neu und versuche es erneut."
                                : "Bitte bestätige kurz über dem Knopf, dass du kein Bot bist, und versuche es erneut.");
                            return;
                        }
                    }
                    const { error: authError } = await client.auth.signInWithPassword({ email: currentUser.email, password: input.value, options: { captchaToken } });
                    captcha?.reset();
                    if (authError) {
                        input.classList.add("invalid");
                        fail(/captcha/i.test(authError.message || "") ? "Der Bot-Schutz hat nicht geklappt. Bitte versuche es erneut." : "Das Passwort ist nicht korrekt.");
                        return;
                    }
                    const { error } = await client.rpc("delete_own_account");
                    if (error) {
                        fail(/could not find the function|schema cache/i.test(error.message || "")
                            ? "Das Löschen von Konten ist in der Datenbank noch nicht eingerichtet."
                            : `Das Konto konnte nicht gelöscht werden: ${error.message}`);
                        return;
                    }
                    // Profilbild im eigenen Ordner entfernen (das Konto ist bereits gelöscht)
                    const avatarPath = profile?.avatar_url && profile.avatar_url.split("/avatars/")[1];
                    if (avatarPath && avatarPath.startsWith(`${currentUser.id}/`)) {
                        const bild = decodeURIComponent(avatarPath);
                        // Neue Bilder haben eine zweite, kleine Fassung (src/bilder.ts)
                        const klein = /_k\.(png|jpe?g|webp)$/i.test(bild) ? [bild.replace(/_k\.(png|jpe?g|webp)$/i, "_k.klein.jpg")] : [];
                        await client.storage.from("avatars").remove([bild, ...klein]).catch(() => {});
                    }
                    close();
                    await client.auth.signOut().catch(() => {});
                    Object.keys(localStorage).filter(key => key.startsWith("gsra_")).forEach(key => localStorage.removeItem(key));
                    if (typeof window.gsraClearDeviceMedia === "function") await window.gsraClearDeviceMedia();
                    await showDialog({
                        icon: "fa-circle-check",
                        title: "Dein Konto wurde gelöscht",
                        message: "Schade, dass du gehst – du bist jederzeit wieder willkommen in der GSRA.",
                        confirmText: "Zur Startseite"
                    });
                    window.location.href = "index.html";
                });
                input.addEventListener("input", () => input.classList.remove("invalid"));
                overlay.querySelector(".gsra-dialog-btn.secondary").addEventListener("click", close);
                overlay.querySelector(".gsra-dialog-close").addEventListener("click", close);
                document.addEventListener("keydown", onKey, true);
                document.body.appendChild(overlay);
                input.focus();
            });
        }

        // Freundschaftsanfrage senden
        if (friendRequestForm) {
            friendRequestForm.addEventListener("submit", async (e) => {
                e.preventDefault();
                const targetId = friendUsernameInput.value.trim();
                if (targetId === currentUser.id) {
                    showToast("Du kannst dir nicht selbst eine Anfrage senden.", "error");
                    return;
                }

                const { error } = await client.from("friendships").insert([{
                    user_id: currentUser.id,
                    friend_id: targetId,
                    status: "pending"
                }]);

                if (error) {
                    showToast("Fehler beim Senden der Anfrage (Existiert sie bereits?).", "error");
                } else {
                    showToast("Freundschaftsanfrage gesendet!", "success");
                    friendUsernameInput.value = "";
                    loadFriends();
                }
            });
        }

        loadFriends();

    } catch (err) {
        console.error("Dashboard Fehler:", err);
        const laden = document.getElementById("dashLaden");
        if (laden) {
            const hinweis = document.createElement("div"), nochmal = document.createElement("button");
            hinweis.className = "dash-own-empty";
            hinweis.setAttribute("role", "alert");
            hinweis.append(Object.assign(document.createElement("p"), { textContent: "Dein Dashboard konnte gerade nicht geladen werden. Bitte prüfe deine Internetverbindung." }), nochmal);
            nochmal.type = "button";
            nochmal.className = "login-btn";
            nochmal.textContent = "Noch einmal versuchen";
            nochmal.addEventListener("click", () => window.location.reload());
            laden.replaceWith(hinweis);
        }
    }

    async function loadFriends() {
        if (!friendsListContainer || !currentUser) return;
        const { data: friendships, error } = await client
            .from("friendships")
            .select("*")
            .or(`user_id.eq.${currentUser.id},friend_id.eq.${currentUser.id}`);

        if (error || !friendships || friendships.length === 0) {
            friendsListContainer.innerHTML = `<p style="font-size: 12px; color: var(--text-muted);">Keine Freunde oder Anfragen.</p>`;
            return;
        }

        friendsListContainer.innerHTML = "";
        friendships.forEach(f => {
            const isSender = f.user_id === currentUser.id;
            const otherId = isSender ? f.friend_id : f.user_id;
            const shortId = otherId.substring(0, 8);

            const div = document.createElement("div");
            div.style.cssText = "display: flex; justify-content: space-between; align-items: center; padding: 6px 0; border-bottom: 1px solid rgba(255,255,255,0.05); font-size: 12px;";
            
            let statusText = f.status === 'accepted' ? '<span style="color: var(--h-gruen, #00ff88);">Freund</span>' : (isSender ? '<span style="color: var(--gelb-schrift);">Ausgehend</span>' : '<span style="color: var(--gsra-blue-light);">Erhalten</span>');

            div.innerHTML = `
                <span>ID: ${shortId}... (${statusText})</span>
                <div style="display: flex; gap: 5px;">
                    ${f.status === 'pending' && !isSender ? `<button class="accept-btn" style="background:#00ff88; color:#000; border:none; padding:2px 6px; border-radius:3px; cursor:pointer;">Annehmen</button>` : ''}
                    <button class="chat-friend-btn" style="background:var(--gsra-blue); color:var(--auf-blau); border:none; padding:2px 6px; border-radius:3px; cursor:pointer;"><i class="fa-solid fa-comments"></i></button>
                </div>
            `;

            if (f.status === 'pending' && !isSender) {
                div.querySelector(".accept-btn").addEventListener("click", async () => {
                    const { error } = await client.from("friendships").update({ status: 'accepted' }).eq("id", f.id);
                    if (error) showToast("Die Anfrage konnte nicht angenommen werden. Bitte versuche es erneut.", "error");
                    loadFriends();
                });
            }

            div.querySelector(".chat-friend-btn").addEventListener("click", () => {
                window.location.href = `messenger.html?friendId=${otherId}`;
            });

            friendsListContainer.appendChild(div);
        });
    }
});