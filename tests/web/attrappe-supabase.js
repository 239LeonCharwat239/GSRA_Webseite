// Attrappe des Supabase-Skripts für Browser-Tests (siehe attrappe.mjs): Tabellen, Anmeldung und Echtzeit im Speicher.
// Testdaten enthalten absichtlich Schadcode – er muss überall als Text erscheinen und darf window.__boese nie setzen.
// Im Test ergänzen:  __attrappe.tabellen.setups = [...]; __attrappe.rpc.my_support = () => ({...});
(() => {
  // Fehlerbuch für rundgang-pruefung.js: Dieses Skript läuft auf jeder Seite als erstes und bekommt alles mit
  const fehler = [], notiz = (art, text) => { if (fehler.length < 60) fehler.push({ art, text: String(text ?? "").slice(0, 400) }); };
  window.addEventListener("error", (e) => { const z = /** @type {any} */ (e.target); notiz(z !== window && z?.tagName ? "Datei" : "Fehler", z !== window && z?.tagName ? `${z.tagName} ${z.src || z.href}` : e.error?.stack || e.message); }, true);
  window.addEventListener("unhandledrejection", (e) => notiz("Ablehnung", e.reason?.stack || e.reason?.message || JSON.stringify(e.reason) || e.reason));
  const konsole = console.error.bind(console);
  console.error = (...a) => { notiz("Konsole", a.map((x) => x?.stack || x?.message || (typeof x === "object" ? JSON.stringify(x) : x)).join(" ")); konsole(...a); };

  const gewuenscht = new URLSearchParams(location.search).get("als");
  if (gewuenscht) sessionStorage.setItem("attrappe-als", gewuenscht);
  const als = sessionStorage.getItem("attrappe-als") || "mitglied";
  const ID = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const BOESE = `<img src=x onerror="window.__boese=1">`, vor = (min) => new Date(Date.now() - min * 60000).toISOString();
  // ?ich=2: Testkonto ist die zweite Person (nur aus der Adresse – zwei Rahmen nebeneinander spielen einen Anruf durch)
  const ICH = ID(Number(new URLSearchParams(location.search).get("ich")) || 1), nutzer = { id: ICH, email: "test@example.test", created_at: vor(90000), user_metadata: { username: "TestFahrer" }, app_metadata: {}, aud: "authenticated" };
  const sitzung = als === "gast" ? null : { access_token: "attrappe", refresh_token: "attrappe", expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: "bearer", user: nutzer };
  const profil = (n, name, mehr = {}) => ({ id: ID(n), username: name, avatar_url: null, role: "member", bio: "", country: "DE", created_at: vor(80000), status: "online", plan: "free", ...mehr });

  const tabellen = {
    profiles: [profil(1, "TestFahrer", { role: als === "admin" ? "admin" : "member" }), profil(2, `Lena ${BOESE}`), profil(3, "Max Bremser")],
    chats: [
      { id: ID(101), title: "GSRA Official / Community Forum", user1_id: ID(3), user2_id: ID(3), is_public: true, created_at: vor(70000) },
      { id: ID(102), title: null, user1_id: ID(1), user2_id: ID(2), created_at: vor(5000) },
      { id: ID(103), title: `Rennteam ${BOESE}`, user1_id: ID(3), user2_id: ID(3), created_at: vor(4000) },
    ],
    chat_members: [
      { chat_id: ID(103), user_id: ID(3), role: "admin", joined_at: vor(4000) }, { chat_id: ID(103), user_id: ID(1), role: "member", joined_at: vor(3000) },
      { chat_id: ID(103), user_id: ID(2), role: "member", joined_at: vor(2000) },
    ],
    messages: [
      { id: ID(201), chat_id: ID(101), sender_id: ID(3), text: "Willkommen im Forum", created_at: vor(600) },
      { id: ID(202), chat_id: ID(102), sender_id: ID(2), text: `Hallo ${BOESE}`, created_at: vor(30) },
      { id: ID(203), chat_id: ID(103), sender_id: ID(2), text: "Wer fährt den ersten Stint?", created_at: vor(20) },
      { id: ID(204), chat_id: ID(103), sender_id: ID(3), text: "Ich – Start ist um 19 Uhr.", created_at: vor(10) },
    ],
    friendships: [{ id: ID(301), user_id: ID(1), friend_id: ID(2), status: "accepted", created_at: vor(4000) }],
  };

  // Beispiel-Inhalte für alle Seiten (?leer=1 zeigt die Seiten ohne Inhalte)
  if (new URLSearchParams(location.search).get("leer")) sessionStorage.setItem("attrappe-leer", "1");
  if (new URLSearchParams(location.search).get("leer") === "0") sessionStorage.removeItem("attrappe-leer");
  // ?stufe=pole|alliance|paddock: Abo des Testkontos (nicht „abo“ – das benutzt die Abo-Seite selbst nach dem Bezahlen)
  if (new URLSearchParams(location.search).get("stufe")) sessionStorage.setItem("attrappe-abo", new URLSearchParams(location.search).get("stufe"));
  // ?langsam=3000 antwortet erst nach 3 s (Ladeanzeigen ansehen), ?langsam=0 wieder schnell
if (new URLSearchParams(location.search).get("langsam")) sessionStorage.setItem("attrappe-langsam", new URLSearchParams(location.search).get("langsam"));
const DAUER = Number(sessionStorage.getItem("attrappe-langsam")) || 5;
const ADMIN_LIZENZ = { aktiv: true, pro: false, admin: true, erteilt_am: null, entzogen: null, regeln: { mitglied_tage: 90, setup_punkte: 25, bewertungen: 5, schnitt: 2.5, ruhe_tage: 90 }, fortschritt: { mitglied_tage: 10, setup_punkte: 0, bewertungen: 0, schnitt: 0, alle: false, erfuellt: { dauer: false, setups: false, bewertungen: false, verhalten: true } } };
  const leer = !!sessionStorage.getItem("attrappe-leer"), BILD = "/GSRA_Logo_ohne Hintergrund.png", in_ = (min) => vor(-min);
  const anzeige = (n, title, price, mehr = {}) => ({ id: ID(400 + n), seller_id: ID(3), seller_name: "Max Bremser", title, price, description: `${title} in gutem Zustand, Versand möglich.`, category: "wheelbases",
    condition: "used", location: "Köln, Deutschland", manufacturer: "GSRA Testwerk", model: "TW-1", image_urls: [BILD], status: "aktiv", highlighted: false, created_at: vor(n * 700), ...mehr });
  const anzeigen = [
    anzeige(1, "Direct-Drive-Lenkbasis 15 Nm mit Netzteil", 649, { torque_nm: 15, highlighted: true }), anzeige(2, "GT3-Lenkrad 300 mm, Carbon, sechs Drehregler", 329, { category: "steering_wheels", wheel_diameter_mm: 300 }),
    anzeige(3, `Loadcell-Pedale ${BOESE}`, 279.5, { category: "pedals", condition: "new" }), anzeige(4, "Aluprofil-Rig mit Sitz und Monitorhalter", 480, { category: "rigs", status: "reserviert" }),
    anzeige(5, "Triple-Monitore 32 Zoll, 165 Hz", 720, { category: "monitors", screen_size_inch: 32, status: "verkauft" }), anzeige(6, "Sequentieller Schalthebel", 145, { category: "shifters", seller_id: ICH, seller_name: "TestFahrer" }),
  ];
  for (const a of anzeigen) a.user_id = a.seller_id; // so heißt die Spalte in der Datenbank
  const setup = (n, car_model, track_name, mehr = {}) => ({ id: ID(500 + n), car_model, track_name, simulation: "iRacing", setup_type: "Rennen", description: "Stabil im Heck, schont die Hinterreifen im langen Stint.", likes: 12 - n, dislikes: n % 3,
    download_count: 90 - n * 7, file_name: "setup.sto", file_url: BILD, is_pro: false, uploader_id: ID(3), created_at: vor(n * 900), ...mehr });
  const angebot = (n, coach_id, title, category, duration_minutes, price_cents) => ({ id: ID(600 + n), coach_id, title, category, duration_minutes, price_cents, description: `${title}: Wir schauen deine Runden gemeinsam an.`, simulation: "iRacing", active: true, created_at: vor(n * 500), updated_at: vor(n * 500) });
  const buchung = (n, status, mehr = {}) => ({ id: ID(650 + n), offer_id: ID(601), coach_id: ID(3), buyer_id: ICH, offer_title: "Bremspunkte und Trailbraking", duration_minutes: 60, price_cents: 3500, fee_cents: 350, total_cents: 3850,
    preferred_time: null, message: "Ich verliere in schnellen Kurven Zeit.", status, scheduled_at: in_(2880), created_at: vor(n * 300), updated_at: vor(n * 300), ...mehr });
  if (!leer) Object.assign(tabellen, {
    marketplace: anzeigen,
    setups: [setup(1, "Porsche 911 GT3 R", "Autodromo Nazionale Monza"), setup(2, "Ferrari 296 GT3", "Spa-Francorchamps", { is_pro: true }), setup(3, `BMW M4 ${BOESE}`, "Motorsport Arena Oschersleben", { simulation: "ACC" }), setup(4, "Dallara P217", "Road Atlanta", { setup_type: "Qualifying", uploader_id: ICH }),
      setup(5, "Porsche 911 GT3 R (992)", "Autodromo Nazionale di Monza - Grand Prix", { wetter: "trocken" }), setup(6, "Porsche 911 GT3 R (992)", "Autodromo Nazionale di Monza - Junior", { wetter: "nass" }),
      setup(7, "BMW M4 GT3 EVO", "Silverstone Circuit - Grand Prix", { wetter: "heiss" }), setup(8, "BMW M4 GT3", "Silverstone Circuit", { simulation: "ACC", file_name: "setup.json", wetter: "regen" }),
      setup(9, "Ferrari 296 GT3", "Northampton (Silverstone) - GP", { simulation: "Project Motor Racing", file_url: null, file_name: null, wetter: "kuehl" }), setup(10, "Ferrari 499P", "Circuit de la Sarthe (Le Mans) - 24h", { simulation: "Le Mans Ultimate", file_name: "lm.svm", setup_type: "Nass" }),
      setup(11, "Cadillac V-Series.R GTP", `Strecke ${BOESE} - Layout ${BOESE}`, { wetter: BOESE }), setup(12, "Hyundai i20 N", "Rallye Schweden", { simulation: "EA SPORTS WRC", file_url: null, file_name: null, wetter: "schnee" })],
    coaching_offers: [angebot(1, ID(3), "Bremspunkte und Trailbraking", "Fahrtechnik", 60, 3500), angebot(2, ID(2), `Setup verstehen ${BOESE}`, "Setup", 45, 2500), angebot(3, ID(3), "Stint-Strategie für Langstrecke", "Rennstrategie", 90, 5900)],
    coaching_offer_variants: [{ offer_id: ID(601), duration_minutes: 60, price_cents: 3500 }, { offer_id: ID(601), duration_minutes: 90, price_cents: 4900 }],
    coaching_bookings: [buchung(1, "angefragt"), buchung(2, "bezahlt"), buchung(3, "erledigt"), buchung(4, "angenommen", { coach_id: ICH, buyer_id: ID(2) })],
    coaching_reviews: [{ id: ID(680), booking_id: ID(653), coach_id: ID(3), buyer_id: ID(2), rating: 1, tags: ["kompetent", "erklaert_gut"], comment: "Hat mir drei Zehntel gebracht.", created_at: vor(400), updated_at: vor(400) }],
    pro_creators: [{ user_id: ID(3) }], pro_painters: [{ user_id: ID(2) }],
    livery_offers: [
      { id: ID(701), painter_id: ID(2), title: "Teamdesign für GT3 mit Sponsoren", description: "Zwei Korrekturrunden inklusive.", classes: ["gt", "cup"], simulations: ["iRacing", "ACC"], price_from_cents: 4500, delivery_days: 7, images: ["a.jpg", "b.jpg"], active: true, created_at: vor(900), updated_at: vor(900) },
      { id: ID(702), painter_id: ID(3), title: `Retro-Look ${BOESE}`, description: "", classes: ["formel"], simulations: ["iRacing"], price_from_cents: null, delivery_days: null, images: ["c.jpg"], active: true, created_at: vor(1900), updated_at: vor(1900) },
    ],
    pro_videos: [
      { id: ID(751), uploader_id: ID(3), url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", title: "Hotlap Monza GT3 mit Erklärung", description: "Alle Bremspunkte.", tags: ["Hotlap", "Monza"], thumbnail: "v.jpg", created_at: vor(700), updated_at: vor(700) },
      { id: ID(752), uploader_id: ID(3), url: "https://www.twitch.tv/videos/1", title: `Onboard ${BOESE}`, description: "", tags: ["Rennen"], thumbnail: null, created_at: vor(2700), updated_at: vor(2700) },
    ],
    events: [
      { id: ID(801), title: "GSRA Endurance Cup – Lauf 3", simulation: "iRacing", track: "Spa-Francorchamps", event_date: in_(1500), description: "Vier Stunden, zwei Fahrer je Auto.", dauer_min: 240, password: null, server_password: null, created_at: vor(3000) },
      { id: ID(802), title: `Sprint ${BOESE}`, simulation: "ACC", track: "Monza", event_date: in_(9000), description: "Zwei Läufe zu 25 Minuten.", password: "gsra", server_password: "gsra", created_at: vor(3000) },
    ],
    reports: als !== "admin" ? [] : [{ id: ID(981), reporter_id: ICH, reported_id: ID(2), scope: "bewertung", reason: "Die Angaben stimmen nicht", details: `Das Paket kam an ${BOESE}`, status: "offen", created_at: vor(60),
      context: { rating_id: ID(972), listing_id: ID(403), title: `Pedale ${BOESE}`, art: "kauf", rating: -1, tags: ["nicht_wie_beschrieben"], comment: `Kratzer ${BOESE}`, created_at: vor(900) } }],
    home_posts: [{ id: ID(851), titel: "Die GSRA-App ist da", text: "Live-Telemetrie, Rundenvergleich und dein Renningenieur am Funk.", bilder: [], veroeffentlicht: true, angeheftet: true, created_at: vor(1200) }],
  });
  const rpc = {
    is_site_admin: () => als === "admin", ensure_official_forum: () => ID(101), username_available: () => true, plan_of: () => sessionStorage.getItem("attrappe-abo") || "paddock", coaching_fee_percent: () => 10,
    my_membership: () => (als === "admin" ? { plan: "pole", admin: true, pole: null, team: null, has_customer: false } : { plan: sessionStorage.getItem("attrappe-abo") || "paddock" }), coaching_calendar_coaches: () => (leer ? [] : [ID(3)]), coaching_away_coaches: () => [],
    search_marketplace: (w) => (tabellen.marketplace ?? []).filter((a) => !w?._top_only || a.highlighted).map((item) => ({ item, distance_km: null, total: 6 })),
    coaching_free_slots: () => ({ kalender: true, zeitzone: "Europe/Berlin", dauer: 60, slots: [600, 660, 1500, 1560, 3000].map((m) => new Date(Math.ceil((Date.now() + 864e5) / 36e5) * 36e5 + m * 6e4).toISOString()) }),
    coaching_book_at: (w) => ({ id: ID(990), total_cents: (tabellen.coaching_offers ?? []).find((o) => o.id === w?._offer_id)?.price_cents ?? 0 }),
    coaching_book: (w) => ({ id: ID(991), total_cents: (tabellen.coaching_offers ?? []).find((o) => o.id === w?._offer_id)?.price_cents ?? 0 }), my_support: () => [], supporter_badges: () => [], coach_license_status: () => (als === "admin" ? ADMIN_LIZENZ : null), painter_status: () => (als === "admin" ? { ...ADMIN_LIZENZ, coach: true } : null),
  };
  // Rollen und Rechte in Gruppen (SQL 073) – vereinfachter Nachbau. ?gruppe=mitglied|moderator|gruender|stumm|lesen: wer das Testkonto ist
  if (new URLSearchParams(location.search).get("gruppe")) sessionStorage.setItem("attrappe-gruppe", new URLSearchParams(location.search).get("gruppe"));
  const wer = sessionStorage.getItem("attrappe-gruppe") || "moderator", ALLE = ["schreiben", "dateien", "einladen", "loeschen", "stumm", "entfernen", "gruppe", "rollen"];
  // ?ohne079=1: Kanäle, Anpinnen, Umfragen … gibt es in der Datenbank noch nicht, ?ohne079=0: wieder da
  if (new URLSearchParams(location.search).get("ohne079")) sessionStorage.setItem("attrappe-ohne079", new URLSearchParams(location.search).get("ohne079"));
  const kann079 = sessionStorage.getItem("attrappe-ohne079") !== "1" && (new URLSearchParams(location.search).get("alt") ?? sessionStorage.getItem("attrappe-alt")) !== "1";
  if (kann079) ALLE.push("kanaele", "anpinnen", "alle");
  // ?ohne091=1: Rollen mit 21 Rechten, Spitznamen, Schutz und das neue Meldesystem gibt es noch nicht
  if (new URLSearchParams(location.search).get("ohne091")) sessionStorage.setItem("attrappe-ohne091", new URLSearchParams(location.search).get("ohne091"));
  const kann091 = kann079 && sessionStorage.getItem("attrappe-ohne091") !== "1";
  if (kann091) ALLE.push("links", "reagieren", "umfragen", "sprechen", "video", "spitzname", "langsam_frei", "sprachleitung", "spitznamen", "protokoll");
  if (wer === "gruender") { Object.assign(tabellen.chats.find((c) => c.id === ID(103)), { user1_id: ICH, user2_id: ICH }); tabellen.chat_members[0].role = "member"; tabellen.chat_members[1].role = "admin"; }
  const gruppe = { mitglied_rechte: wer === "lesen" ? [] : ["schreiben", "dateien", ...(kann091 ? ["links", "reagieren", "umfragen", "sprechen", "video", "spitzname"] : [])], langsam: 0, links_warten: 0, wortfilter: [], spitznamen: {}, bis: {}, regeln: `Seid nett zueinander.\n${BOESE}`, regeln_offen: wer === "mitglied", gesperrt: [{ user_id: ID(9), username: `Rambo ${BOESE}`, seit: vor(900) }],
    rollen: [{ id: ID(951), name: "Moderator", color: "#6ea8ff", rechte: ["loeschen", "stumm", "entfernen", "rollen", "einladen", ...(kann079 ? ["kanaele", "anpinnen", "alle"] : []), ...(kann091 ? ["spitznamen", "protokoll", "sprachleitung"] : [])], getrennt: kann091, erwaehnbar: kann091 }, { id: ID(952), name: BOESE.slice(0, 24), color: "#5ddb8f", rechte: ["einladen"] }],
    hat: { [ICH]: wer === "moderator" ? [ID(951)] : [], [ID(2)]: [ID(952)], [ID(3)]: [] }, stumm: { [ICH]: wer === "stumm" ? in_(90) : null } };
  const gruppenStand = () => {
    const rang = (r) => 1000 - gruppe.rollen.findIndex((x) => x.id === r), vonWem = (u) => (tabellen.chats.find((c) => c.id === ID(103)).user1_id === u ? 1e6 : Math.max(0, ...(gruppe.hat[u] ?? []).map(rang)));
    const ich = vonWem(ICH), rechte = ich === 1e6 ? ALLE : ALLE.filter((r) => gruppe.mitglied_rechte.includes(r) || gruppe.hat[ICH].some((x) => gruppe.rollen.find((y) => y.id === x)?.rechte.includes(r)));
    return structuredClone({ rang: ich, rechte, stumm_bis: gruppe.stumm[ICH] ?? null, mitglied_rechte: gruppe.mitglied_rechte, langsam: gruppe.langsam, regeln: gruppe.regeln, regeln_offen: gruppe.regeln_offen && ich < 1e5,
      ...(kann079 ? kanalTeil(ich === 1e6, rechte) : {}), ...(kann091 ? { links_warten: gruppe.links_warten, wortfilter: rechte.includes("gruppe") ? gruppe.wortfilter : null, spitznamen: gruppe.spitznamen } : {}),
      rollen: gruppe.rollen.map((r) => ({ ...r, rang: rang(r.id) })), gesperrt: rechte.includes("entfernen") ? gruppe.gesperrt : null,
      mitglieder: Object.fromEntries(tabellen.chat_members.filter((m) => m.chat_id === ID(103)).map((m) => [m.user_id, { rang: vonWem(m.user_id), stumm_bis: gruppe.stumm[m.user_id] ?? null, rollen: gruppe.hat[m.user_id] ?? [], bis: gruppe.bis[m.user_id] ?? {} }])) });
  };
  // Rundenvergleiche an der Coaching-Buchung (SQL 069/074)
  const vergleiche = leer ? [] : [
    { id: ID(961), strecke: "Spa-Francorchamps", fahrzeug: "Porsche 911 GT3 R (992)", ref_zeit: 137.912, du_zeit: 138.604, nur_mitglieder: true, gueltig_bis: in_(43200), created_at: vor(90), notizen: 2 },
    { id: ID(962), strecke: `Monza ${BOESE}`, fahrzeug: BOESE, ref_zeit: 106.2, du_zeit: 107.013, nur_mitglieder: true, gueltig_bis: in_(43200), created_at: vor(400), notizen: 0 },
  ];
  const angehaengt = leer ? new Map() : new Map([[ID(654), { ...vergleiche[1], notizen: 1 }]]);
  // Stint-Pläne: bleiben im Browser-Tab, damit sich „Plan zu diesem Rennen gibt es schon“ prüfen lässt
  const plaene = JSON.parse(sessionStorage.getItem("attrappe-plaene") || "[]");
  tabellen.stint_plans = plaene;
  // Meldesystem (SQL 092)
  const meldungen = { gemeldet: [
      { id: ID(971), am: vor(3000), grund: "Spam oder Werbung", wer: `Lena ${BOESE}`, wo: "profil", stand: "kein_verstoss", erledigt_am: vor(200), neu: true, einspruch: null, einspruch_moeglich: true },
      { id: ID(972), am: vor(900), grund: "Betrug oder Abzocke", wer: "Max", wo: "inserat", stand: "offen", erledigt_am: null, neu: false, einspruch: null, einspruch_moeglich: false }],
    massnahmen: [{ art: "verwarnung", am: vor(5000), text: `Bitte bleib freundlich ${BOESE}`, meldung: ID(973), grund: "Beleidigung oder Belästigung", einspruch: null, einspruch_moeglich: true }] };
  const einsprueche = [{ id: ID(975), meldung: ID(981), wer: ID(2), wer_name: `Lena ${BOESE}`, seite: "gemeldet", text: `Das war ich nicht ${BOESE}`, am: vor(70), status: "offen", antwort: null, entschieden_von: ID(3), entschieden_von_name: "Max", grund: "Spam oder Werbung", ergebnis: "gesperrt", begruendung: "Mehrfach Werbung gesendet" }];
  if (kann091) Object.assign(rpc, {
    meine_meldungen: () => structuredClone(meldungen), meldungen_gelesen: () => { meldungen.gemeldet.forEach((g) => (g.neu = false)); }, meldung_neu: () => meldungen.gemeldet.some((g) => g.neu),
    einspruch_einlegen: (w) => { for (const x of [...meldungen.gemeldet, ...meldungen.massnahmen]) if ((x.id ?? x.meldung) === w._meldung) Object.assign(x, { einspruch: { status: "offen", antwort: null, am: vor(0) }, einspruch_moeglich: false }); return ID(976); },
    einspruch_ansehen: (w) => (w._code === ID(977) ? { art: "sperre", am: vor(99), bis: in_(20000), grund: "Spam oder Werbung", text: `Mehrfach Werbung ${BOESE}`, einspruch: null, einspruch_moeglich: true } : null), einspruch_mit_code: () => null,
    admin_einsprueche: () => (als === "admin" ? structuredClone(einsprueche) : { __fehler: "Nur für das Moderationsteam." }),
    admin_einspruch_entscheiden: (w) => { Object.assign(einsprueche.find((x) => x.id === w._id), { status: w._stattgeben ? "stattgegeben" : "abgelehnt", antwort: w._antwort }); },
    admin_meldung_entscheiden: (w) => { Object.assign(tabellen.reports.find((x) => x.id === w._report_id), { status: { verwarnen: "verwarnt", sperren: "gesperrt", verwerfen: "verworfen" }[w._art], begruendung: w._text, resolved_at: vor(0), resolved_by: ICH }); },
    admin_meldung_aufbewahren: (w) => { tabellen.reports.find((x) => x.id === w._report_id).aufbewahren = w._an; }, admin_meldung_loeschen: (w) => { tabellen.reports = tabellen.reports.filter((x) => x.id !== w._report_id); },
  });
  if (kann091) Object.assign(rpc, {
    group_rolle_speichern: (w) => { const r = gruppe.rollen.find((x) => x.id === w._id), id = w._id ?? crypto.randomUUID(); if (r) Object.assign(r, w._werte); else gruppe.rollen.push({ id, ...w._werte }); return id; },
    group_rolle_vergeben: (w) => { const h = (gruppe.hat[w._user] ??= []).filter((x) => x !== w._role); gruppe.hat[w._user] = w._an ? [...h, w._role] : h; (gruppe.bis[w._user] ??= {})[w._role] = w._an && w._stunden ? in_(w._stunden * 60) : undefined; },
    group_rolle_selbst: (w) => { const r = gruppe.rollen.find((x) => x.id === w._role); if (!r?.selbst) return { __fehler: "Diese Rolle kannst du dir nicht selbst geben." }; return rpc.group_rolle_vergeben({ ...w, _user: ICH }); },
    group_einstellungen_speichern: (w) => { Object.assign(gruppe, w._werte); if ("regeln" in w._werte) gruppe.regeln = w._werte.regeln.trim() || null; },
    group_spitzname: (w) => { if (w._name) gruppe.spitznamen[w._user] = w._name; else delete gruppe.spitznamen[w._user]; },
    group_uebergeben: (w) => { tabellen.chats.find((c) => c.id === w._chat).user1_id = w._user; },
  });
  Object.assign(rpc, {
    stint_plan_list: () => plaene.map(({ data, nur, ...p }) => ({ ...p, role: nur ?? "eigentuemer", rolle: nur ?? "eigentuemer", owner_name: "Max Bremser" })),
    stint_plan_save: (w) => {
      let p = plaene.find((x) => x.id === w._id);
      if (!p) plaene.push((p = { id: crypto.randomUUID(), owner_id: ICH, version: 0 }));
      Object.assign(p, { name: w._name, data: w._data, version: p.version + 1, updated_at: vor(0) });
      sessionStorage.setItem("attrappe-plaene", JSON.stringify(plaene));
      return { id: p.id, version: p.version };
    },
    vergleich_meine: () => vergleiche,
    coaching_vergleiche_meine: () => [...angehaengt].map(([booking_id, v]) => ({ ...v, id: undefined, booking_id, vergleich_id: v.id })),
    coaching_vergleich_ziele: () => [{ booking_id: ID(652), titel: "Bremspunkte und Trailbraking", coach: "Max Bremser", termin: in_(2880), vergleich_id: null }],
    coaching_vergleich_setzen: (w) => { const v = vergleiche.find((x) => x.id === w?._vergleich); if (v) angehaengt.set(w._booking, v); else angehaengt.delete(w?._booking); return v ? in_(172800) : null; },
    group_state: (w) => (w?._chat === ID(103) ? gruppenStand() : { __fehler: "Du bist nicht in dieser Gruppe." }),
    group_role_save: (w) => { const r = gruppe.rollen.find((x) => x.id === w._id), neu = { name: w._name.trim(), color: w._color, rechte: w._rechte }; if (r) Object.assign(r, neu); else gruppe.rollen.push({ id: crypto.randomUUID(), ...neu }); return w._id; },
    group_role_move: (w) => { const i = gruppe.rollen.findIndex((x) => x.id === w._id), j = i + (w._hoch ? -1 : 1); [gruppe.rollen[i], gruppe.rollen[j]] = [gruppe.rollen[j], gruppe.rollen[i]]; },
    group_role_delete: (w) => { gruppe.rollen = gruppe.rollen.filter((x) => x.id !== w._id); },
    group_member_role_set: (w) => { const h = (gruppe.hat[w._user] ??= []); gruppe.hat[w._user] = w._an ? [...h, w._role] : h.filter((x) => x !== w._role); },
    group_member_mute: (w) => { gruppe.stumm[w._user] = w._minuten ? in_(w._minuten) : null; },
    group_member_ban: (w) => { if (w._an) { gruppe.gesperrt.push({ user_id: w._user, username: "Gesperrt", seit: vor(0) }); tabellen.chat_members = tabellen.chat_members.filter((m) => m.user_id !== w._user); } else gruppe.gesperrt = gruppe.gesperrt.filter((g) => g.user_id !== w._user); },
    group_settings_save: (w) => { Object.assign(gruppe, { mitglied_rechte: w._mitglied_rechte, langsam: w._langsam, regeln: w._regeln.trim() || null }); }, group_rules_accept: () => { gruppe.regeln_offen = false; }, chat_upload_block: () => null,
  });
  // Ehrliche Verkäufer-Bewertungen (SQL 075). ?markt=kein|antwort|warten|kontakt|still|keine|gekauft|kauf|ab: Stand des Testkontos als Käufer; ?markt=alt: SQL fehlt
  if (new URLSearchParams(location.search).get("markt")) sessionStorage.setItem("attrappe-markt", new URLSearchParams(location.search).get("markt"));
  const markt = { art: sessionStorage.getItem("attrappe-markt") || "kontakt", bewertung: null, verkauf: { gekauft: true, bestaetigt: false, abgelehnt: false } };
  const marktStand = () => {
    const s = { kein: { stand: "kein_kontakt" }, antwort: { stand: "warten", grund: "antwort", ab: in_(2600) }, warten: { stand: "warten", grund: "gespraech", ab: in_(700) }, keine: { stand: "keine_antwort" },
      kauf: { stand: "kauf", bis: in_(80000), still: false }, ab: { stand: "abgelaufen" } }[markt.art] ?? { stand: "kontakt", bis: in_(40000), still: markt.art === "still" };
    return { ...s, gekauft: ["gekauft", "kauf"].includes(markt.art), bestaetigt: markt.art === "kauf", abgelehnt: false, bewertung: markt.bewertung };
  };
  const erhalten = leer ? [] : [
    { id: ID(971), art: "kauf", rating: 1, tags: ["wie_beschrieben", "schnelle_antwort"], comment: "Lenkbasis kam nach zwei Tagen an, top verpackt.", monat: vor(20000).slice(0, 10), reply: "Danke, viel Spaß damit!", reply_offen: false, von: "Max Bremser", inserat: "Direct-Drive-Lenkbasis 15 Nm" },
    { id: ID(972), art: "kauf", rating: -1, tags: ["nicht_wie_beschrieben"], comment: `Kratzer am Gehäuse ${BOESE}`, monat: vor(50000).slice(0, 10), reply: null, reply_offen: true, von: `Lena ${BOESE}`, inserat: `Pedale ${BOESE}` },
    { id: ID(973), art: "kontakt", rating: -1, tags: ["keine_antwort"], comment: null, monat: vor(9000).slice(0, 10), reply: null, reply_offen: false, von: "Max Bremser", inserat: "Sequentieller Schalthebel" },
  ];
  if (markt.art === "alt") for (const n of ["markt_stand", "markt_chat", "markt_kontakt", "markt_interessenten", "seller_reviews"]) rpc[n] = () => ({ __fehler: `Could not find the function public.${n} in the schema cache` });
  else Object.assign(rpc, {
    markt_stand: marktStand, markt_kontakt: () => ID(102),
    rate_seller: (w) => {
      const s = marktStand();
      if (!["kauf", "kontakt", "keine_antwort"].includes(s.stand)) return { __fehler: "Bewerten kannst du, sobald du dem Verkäufer zu diesem Inserat geschrieben hast." };
      if (w._rating < 0 && !w._tags?.length) return { __fehler: "Bitte wähle einen Grund aus. So bleibt es auch für den Verkäufer fair." };
      markt.bewertung = { rating: w._rating, tags: w._tags, comment: w._comment, art: s.stand === "kauf" ? "kauf" : "kontakt" };
    },
    markt_gekauft: () => { markt.art = "gekauft"; }, markt_nicht_verkauft: () => { markt.verkauf.abgelehnt = true; },
    markt_verkauft: (w) => { const a = tabellen.marketplace?.find((x) => x.id === w._listing_id); if (a) a.status = "verkauft"; if (w._buyer) markt.verkauf.bestaetigt = true; },
    markt_interessenten: () => (leer ? [] : [{ user_id: ID(2), username: `Lena ${BOESE}`, zuletzt: vor(90), gekauft: true, bestaetigt: false }, { user_id: ID(3), username: "Max Bremser", zuletzt: vor(4000), gekauft: false, bestaetigt: false }]),
    markt_chat: (w) => (leer || w?._chat_id !== ID(102) ? [] : [
      { listing_id: ID(403), title: `Loadcell-Pedale ${BOESE}`, price: 279.5, status: "aktiv", image: BILD, rolle: "kaeufer", person: ID(2), ...marktStand(), bewertung: undefined, bewertet: Boolean(markt.bewertung) },
      { listing_id: ID(406), title: "Sequentieller Schalthebel", price: 145, status: tabellen.marketplace?.find((x) => x.id === ID(406))?.status ?? "weg", image: "javascript:alert(1)", rolle: "verkaeufer", person: ID(2), ...markt.verkauf, bewertet: false },
    ]),
    seller_reviews: (w) => (w?._user === ICH ? erhalten : erhalten.filter((b) => b.art === "kauf").map((b) => ({ ...b, id: null, reply_offen: false, von: null, inserat: null }))),
    markt_antwort: (w) => { Object.assign(erhalten.find((b) => b.id === w._rating_id), { reply: w._text, reply_offen: false }); },
    markt_bewertung_melden: () => null, markt_bewertung_entfernen: () => null,
    profile_reputation: () => ({
      marktplatz: { anzahl: 4, ideal: 3, in_ordnung: 0, mangelhaft: 1, schlecht: 0, freundlich: 3, zuverlaessig: 2, schnelle_antwort: 3, wie_beschrieben: 2 },
      zuverlaessigkeit: { anfragen: 14, beantwortet: 13, minuten: 48, gut: 3, schlecht: 0 }, setups: { anzahl: 0 }, setup_stimmen: { setups: 0, likes: 0, dislikes: 0 }, coaching: { angebote: 0 },
    }),
  });
  // Sparsamer Messenger (SQL 076): eine Abfrage für die ganze Chatliste, ein gemeinsames Lebenszeichen. ?alt=1: SQL 076 fehlt noch, ?alt=0: wieder da
  if (new URLSearchParams(location.search).get("alt")) sessionStorage.setItem("attrappe-alt", new URLSearchParams(location.search).get("alt"));
  tabellen.chat_reads = [[101, 1, 500], [103, 1, 15], [102, 2, 30], [103, 2, 5], [103, 3, 9]].map(([c, u, m]) => ({ chat_id: ID(c), user_id: ID(u), last_read_at: vor(m), last_delivered_at: vor(m) }));
  tabellen.user_presence = [[1, 0, null], [2, 0, "iRacing"], [3, 4000, null]].map(([u, m, spiel]) => ({ user_id: ID(u), last_seen_at: vor(m), offline_at: null, current_game: spiel, updated_at: vor(m) }));
  const meineChats = () => tabellen.chats.filter((c) => c.id === ID(101) || [c.user1_id, c.user2_id].includes(ICH) || tabellen.chat_members.some((m) => m.chat_id === c.id && m.user_id === ICH));
  const verlauf = (chat) => tabellen.messages.filter((m) => m.chat_id === chat).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  const neueste = (chat, feld) => verlauf(chat).filter((m) => m[feld]).sort((a, b) => (a[feld] < b[feld] ? 1 : -1)).slice(0, 5);
  const fremd = (chat) => verlauf(chat).find((m) => m.sender_id !== ICH)?.created_at ?? null, stand = (chat) => tabellen.chat_reads.find((g) => g.chat_id === chat && g.user_id === ICH);
  const lesen = (chat) => {
    let z = stand(chat);
    if (!z) tabellen.chat_reads.push((z = { chat_id: chat, user_id: ICH }));
    z.last_read_at = z.last_delivered_at = new Date().toISOString();
    melden("chat_reads", "UPDATE", z);
  };
  const ungelesen = () => meineChats().some((c) => (fremd(c.id) ?? "") > (stand(c.id)?.last_read_at ?? ""));
  let probeBis = null;
  const neu076 = {
    chat_uebersicht: () => structuredClone(meineChats().map((chat) => ({ chat: kann079 ? { ...chat, erwaehnt: chat.id === K && [null, ...kanalListe.map((k) => k.id)].some((k) => ortStand(K, k).erwaehnt) } : chat, letzte: verlauf(chat.id)[0] ?? null, reaktionen: neueste(chat.id, "last_reaction_at"), bearbeitet: neueste(chat.id, "edited_at"), fremd_am: fremd(chat.id), gelesen_am: stand(chat.id)?.last_read_at ?? null }))
      .sort((a, b) => ((a.letzte?.created_at ?? "") < (b.letzte?.created_at ?? "") ? 1 : -1))),
    gsra_puls: () => ({ ungelesen: ungelesen(), freunde: tabellen.friendships.filter((f) => f.user_id === ICH && f.status === "accepted").length, chats: meineChats().length }),
    freunde_online: () => structuredClone(tabellen.user_presence.filter((p) => p.user_id === ICH || tabellen.friendships.some((f) => f.status === "accepted" && [f.user_id, f.friend_id].includes(p.user_id)))),
    mark_chats_read: (w) => { w._chats.forEach(lesen); },
    app_zugang: () => ({ plan: als === "gast" ? "gast" : rpc.plan_of(), admin: als === "admin", probe_bis: probeBis, probe_tage: probeBis || (als !== "gast" && rpc.plan_of() !== "paddock") ? 0 : 14 }),
    app_probe_starten: (w) => {
      if (!/^[0-9a-f]{64}$/.test(w?._geraet ?? "")) return { __fehler: "Die Probezeit startest du in der GSRA-App auf deinem PC." };
      probeBis = in_(14 * 1440);
      return neu076.app_zugang();
    },
    app_probe_iracing: () => neu076.app_zugang(),
    chat_datei_regeln: () => (rpc.plan_of() === "paddock" ? { mb: 10, tage: 30, tage_abo: 365 } : { mb: 50, tage: 365, tage_abo: 365 }),
    kosten_uebersicht: () => (als !== "admin" ? { __fehler: "Nur für Admins mit Zwei-Faktor-Anmeldung." } : { konten: 12480, aktiv: 3150, pole: 96, alliance: 7, personen: 41, proben: 58, proben_ende: 212, proben_neu: 126, proben_abo: 9, ki_probe_usd: 7.86, probe_heute: 0.22, probe_topf_heute: 5.74, ki_frei_usd: 9.42, ki_usd: 39.66, ki_heute: 0.41, topf_heute: 3.24,
      anruf_an: true, anruf_frei_gb: 212.4, anruf_abo_gb: 38.9, anruf_topf_gb: 700, anruf_personen: 184, dateien: { chat_attachments: 6.4182, avatars: 0.8, setups: 0.31, liveries: 1.02, aufzeichnungen: 0.2, konto_runden: 2.75 }, datenbank_gb: 0.6134 }),
  };
  // ---------- SQL 079 ----------
  const K = ID(103), kanalListe = [
    { id: ID(921), name: "Ankündigungen", thema: "Termine und Wichtiges vom Team", langsam: null, rechte: [{ rolle: null, stufe: 1 }, { rolle: ID(951), stufe: 2 }] },
    { id: ID(922), name: "Setups <i>x</i>", thema: `Setups teilen ${BOESE}`, langsam: 30, rechte: [{ rolle: null, stufe: 2 }] },
    { id: ID(923), name: "Rennleitung", thema: null, langsam: null, rechte: [{ rolle: null, stufe: 0 }, { rolle: ID(951), stufe: 3 }] },
  ];
  const kanalGelesen = {}, kanalStufe = (k, chef) => {
    if (chef) return 3;
    const eigene = k.rechte.filter((r) => r.rolle && gruppe.hat[ICH].includes(r.rolle)).map((r) => r.stufe);
    return eigene.length ? Math.max(...eigene) : k.rechte.find((r) => !r.rolle)?.stufe ?? 2;
  };
  const imKanal = (chat, kanal) => tabellen.messages.filter((m) => m.chat_id === chat && (m.channel_id ?? null) === (kanal ?? null));
  const ortStand = (chat, kanal) => {
    const fremde = imKanal(chat, kanal).filter((m) => m.sender_id !== ICH), gelesen = kanalGelesen[kanal ?? chat] ?? vor(25);
    return { pins: angepinnt.filter((p) => p.chat === chat && (p.kanal ?? null) === (kanal ?? null)).length, neu_am: fremde.map((m) => m.created_at).sort().pop() ?? null, gelesen_am: gelesen,
      erwaehnt: fremde.some((m) => m.created_at > gelesen && (m.alle_erwaehnt || (m.erwaehnt ?? []).includes(ICH))) };
  };
  function kanalTeil(chef, rechte) {
    const sichtbar = kanalListe.map((k) => ({ k, stufe: kanalStufe(k, chef) })).filter((x) => x.stufe > 0);
    return { haupt: ortStand(K, null), kanaele: sichtbar.length ? sichtbar.map(({ k, stufe }) => ({ ...k, art: k.art ?? "text", stufe, alle: k.rechte.find((r) => !r.rolle)?.stufe ?? null, ...ortStand(K, k.id), rechte: rechte.includes("kanaele") ? k.rechte : null })) : null };
  }
  const angepinnt = [], einladungen = [{ code: "AltEinladung", bis: in_(9000), max: 5, genutzt: 2, von: ID(3), von_name: `Max ${BOESE}` }], stimmen = new Map(), CODE = "TestEinladung";
  const systemzeile = (text, mehr) => { const z = { id: crypto.randomUUID(), chat_id: K, sender_id: ICH, text, created_at: new Date().toISOString(), ...mehr }; tabellen.messages.push(z); melden("messages", "INSERT", z); };
  const umfrageStand = (id) => {
    const m = tabellen.messages.find((x) => String(x.id) === String(id));
    if (!m?.umfrage) return null;
    const s = [...(stimmen.get(m.id) ?? new Map())].filter(([, w]) => w.length);
    return { zahlen: m.umfrage.optionen.map((_, i) => s.filter(([, w]) => w.includes(i)).length), personen: s.length, meine: stimmen.get(m.id)?.get(ICH) ?? [], bis: m.umfrage.bis ?? null };
  };
  const protokoll = [
    ["nachricht_geloescht", ID(3), ID(2), { kanal: "Setups" }], ["kanal_neu", ICH, null, { name: `Neu ${BOESE}` }], ["stumm", ICH, ID(2), { bis: in_(60) }], ["rolle_geaendert", ID(3), null, { name: "Moderator", alt: "Mod", dazu: ["anpinnen"], weg: ["gruppe"] }],
    ["einladung_neu", ID(3), null, { bis: in_(9000), max: 1 }], ["beigetreten", ID(2), ID(2), { einladung_von: "Max Bremser" }], ["bild", ID(3), null, { weg: true }], ["name", ID(3), null, { alt: "Altes Team", neu: `Rennteam ${BOESE}` }],
    ...Array.from({ length: 50 }, (_, i) => ["angepinnt", i % 2 ? ICH : ID(3), null, {}]),
  ].map(([art, wer, ziel, details], i) => ({ id: 5000 - i, art, am: vor(i * 70), wer, wer_name: tabellen.profiles.find((p) => p.id === wer)?.username, ziel, ziel_name: tabellen.profiles.find((p) => p.id === ziel)?.username ?? null, details }));
  const neu079 = {
    group_channel_save: (w) => {
      if (kanalListe.some((k) => k.id !== w._id && k.name.toLowerCase() === w._name.trim().toLowerCase())) return { __fehler: "Diesen Kanal gibt es schon." };
      const k = kanalListe.find((x) => x.id === w._id), neu = { name: w._name.trim(), thema: w._thema?.trim() || null, langsam: w._langsam, rechte: w._rechte };
      if (k) Object.assign(k, neu); else kanalListe.push({ id: crypto.randomUUID(), ...neu });
    },
    group_channel_move: (w) => { const i = kanalListe.findIndex((x) => x.id === w._id), j = i + (w._hoch ? -1 : 1); [kanalListe[i], kanalListe[j]] = [kanalListe[j], kanalListe[i]]; },
    group_channel_delete: (w) => { kanalListe.splice(kanalListe.findIndex((x) => x.id === w._id), 1); tabellen.messages = tabellen.messages.filter((m) => m.channel_id !== w._id); },
    mark_channel_read: (w) => { kanalGelesen[w._channel ?? w._chat] = new Date().toISOString(); lesen(w._chat); },
    mark_channels_read: () => { for (const k of [K, ...kanalListe.map((x) => x.id)]) kanalGelesen[k] = new Date().toISOString(); },
    chat_mute: (w) => (tabellen.chats.find((c) => c.id === w._chat).stumm_bis = w._stunden ? in_(w._stunden * 60) : null),
    message_pin: (w) => {
      const m = tabellen.messages.find((x) => x.id === w._message), i = angepinnt.findIndex((p) => p.id === w._message);
      if (!m) return { __fehler: "Diese Nachricht gibt es nicht mehr." };
      if (!w._an) angepinnt.splice(i, 1);
      else if (i < 0) { angepinnt.unshift({ id: m.id, chat: m.chat_id, kanal: m.channel_id ?? null, am: new Date().toISOString() }); systemzeile("TestFahrer hat eine Nachricht angepinnt.", { chat_id: m.chat_id, channel_id: m.channel_id ?? null, reply_to: m.id, system_art: "pin" }); }
    },
    message_pins_list: (w) => ({ darf: true, liste: angepinnt.filter((p) => p.chat === w._chat && p.kanal === (w._channel ?? null)).map((p) => { const m = tabellen.messages.find((x) => x.id === p.id); return { id: p.id, sender_id: m.sender_id, text: m.text, created_at: m.created_at, bild: Boolean(m.image_url), ton: Boolean(m.audio_url), pinned_by: ICH, pinned_at: p.am }; }) }),
    group_invite_create: (w) => { const e = { code: `Neu${Math.random().toString(36).slice(2, 11).padEnd(9, "x")}`, bis: in_(w._stunden * 60), max: w._max, genutzt: 0, von: ICH, von_name: "TestFahrer" }; einladungen.unshift(e); return e; },
    group_invite_list: () => einladungen, group_invite_revoke: (w) => { einladungen.splice(einladungen.findIndex((e) => e.code === w._code), 1); },
    group_invite_info: (w) => (w._code !== CODE ? { __fehler: "Diese Einladung ist abgelaufen oder ungültig. Bitte lass dir einen neuen Link schicken." }
      : { chat: ID(104), titel: `Langstrecke ${BOESE}`, bild: "javascript:alert(1)", beschreibung: `Wir fahren 24 h. ${BOESE}`, oeffentlich: false, mitglieder: 12, von: `Lena ${BOESE}`, bis: in_(5000), dabei: tabellen.chats.some((c) => c.id === ID(104)) }),
    group_invite_join: () => { tabellen.chats.push({ id: ID(104), title: `Langstrecke ${BOESE}`, user1_id: ID(2), user2_id: ID(2), created_at: vor(9000), kanal_stand: null, pins: 0, stumm_bis: null }); tabellen.chat_members.push({ chat_id: ID(104), user_id: ICH, role: "member", joined_at: vor(0) }); return ID(104); },
    poll_state: (w) => Object.fromEntries(w._messages.map((id) => [id, umfrageStand(id)]).filter(([, s]) => s)),
    poll_vote: (w) => { const m = tabellen.messages.find((x) => String(x.id) === String(w._message)); if (!stimmen.has(m.id)) stimmen.set(m.id, new Map()); stimmen.get(m.id).set(ICH, w._wahl); return { [m.id]: umfrageStand(m.id) }; },
    poll_who: (w) => [...(stimmen.get(w._message) ?? new Map())].filter(([, x]) => x.length).map(([user_id, wahl]) => ({ user_id, username: tabellen.profiles.find((p) => p.id === user_id)?.username, wahl })),
    poll_end: (w) => { tabellen.messages.find((x) => x.id === w._message).umfrage.bis = new Date().toISOString(); },
    group_log_list: (w) => protokoll.filter((e) => !w._vor || e.id < w._vor).slice(0, 50),
  };
  if (kann079) {
    for (const c of tabellen.chats) Object.assign(c, { kanal_stand: c.id === K ? vor(3000) : null, pins: 0, stumm_bis: null });
    tabellen.messages.push(
      { id: ID(211), chat_id: K, channel_id: ID(921), sender_id: ID(3), text: "Training am *Donnerstag* um 20 Uhr, siehe https://example.com/plan – _bitte pünktlich_", created_at: vor(300) },
      { id: ID(212), chat_id: K, channel_id: ID(922), sender_id: ID(2), text: `@TestFahrer schau dir das an ${BOESE} ||Geheimer Flügelwert 7||`, erwaehnt: [ICH], created_at: vor(12) },
      { id: ID(213), chat_id: K, channel_id: ID(922), sender_id: ID(2), text: "📊 Welcher Reifen?", umfrage: { frage: `Welcher Reifen? ${BOESE}`, optionen: ["Weich", `Hart ${BOESE.slice(0, 30)}`, "Regen"], mehrfach: false, bis: in_(600) }, created_at: vor(11) },
    );
    stimmen.set(ID(213), new Map([[ID(2), [0]], [ID(3), [2]]]));
    angepinnt.push({ id: ID(211), chat: K, kanal: ID(921), am: vor(200) }, { id: ID(204), chat: K, kanal: null, am: vor(5) });
  }

  // ---------- SQL 080: Sticker und GIFs ----------
  // ?ohne080=1: gibt es in der Datenbank noch nicht, ?ohne080=0: wieder da
  if (new URLSearchParams(location.search).get("ohne080")) sessionStorage.setItem("attrappe-ohne080", new URLSearchParams(location.search).get("ohne080"));
  const kann080 = kann079 && sessionStorage.getItem("attrappe-ohne080") !== "1";
  const PROBE = "10000000-0000-4000-8000-000000000001.webp", stickerDateien = new Map(), stickerAlle = [
    { id: ID(941), pfad: PROBE, art: "sticker", b: 512, h: 512, eigen: true, bereit: true, da: true }, { id: ID(942), pfad: PROBE.replace("1.webp", "2.webp"), art: "sticker", b: 512, h: 512, eigen: false, bereit: true, da: false },
  ];
  const stickerOeffentlich = ({ id, pfad, art, b, h, eigen }) => ({ id, pfad, art, b, h, eigen });
  const neu080 = {
    sticker_liste: () => stickerAlle.filter((s) => s.da && s.bereit).map(stickerOeffentlich),
    sticker_neu: (w) => {
      if (w._endung !== (w._art === "gif" ? "mp4" : "webp") && !(w._art === "sticker" && w._endung === "png")) return { __fehler: "Dieses Format wird nicht unterstützt." };
      const s = { id: crypto.randomUUID(), pfad: `${crypto.randomUUID()}.${w._endung}`, art: w._art, b: w._breite, h: w._hoehe, eigen: true, bereit: false, da: true };
      stickerAlle.unshift(s);
      return { id: s.id, pfad: s.pfad };
    },
    sticker_fertig: (w) => { const s = stickerAlle.find((x) => x.id === w._id), d = stickerDateien.get(s.pfad); if (!d || d.size > (s.art === "gif" ? 2097152 : 409600)) return { __fehler: "Diese Datei passt nicht. Bitte versuche es noch einmal." }; s.bereit = true; return stickerOeffentlich(s); },
    sticker_merken: (w) => { const s = stickerAlle.find((x) => x.id === tabellen.messages.find((m) => m.id === w._message)?.sticker?.id); if (!s) return { __fehler: "Diesen Sticker gibt es nicht mehr." }; s.da = true; stickerAlle.unshift(...stickerAlle.splice(stickerAlle.indexOf(s), 1)); },
    sticker_loeschen: (w) => {
      const s = stickerAlle.find((x) => x.id === w._id);
      if (!w._ueberall) { s.da = false; return; }
      if (!s.eigen && als !== "admin") return { __fehler: "Überall löschen kann nur, wer den Sticker gemacht hat." };
      stickerAlle.splice(stickerAlle.indexOf(s), 1);
      for (const m of tabellen.messages) if (m.sticker?.id === s.id) { m.sticker = { ...m.sticker, weg: true }; melden("messages", "UPDATE", m); }
    },
    admin_sticker: (w) => (als !== "admin" ? { __fehler: "Nur für Administratoren." } : Object.fromEntries(w._messages.map((id) => [id, tabellen.messages.find((m) => m.id === id)?.sticker]).filter(([, s]) => s).map(([id, s]) => [id, { ...s, da: stickerAlle.some((x) => x.id === s.id) }]))),
  };
  /** Wie der Wächter in der Datenbank: aus dem Verweis wird der echte Sticker */
  const stickerPruefen = (z) => {
    if (!z.sticker) return null;
    if (!kann080) return "Could not find the 'sticker' column of 'messages' in the schema cache";
    const { gsra, id, aus } = z.sticker, s = gsra ? null : stickerAlle.find((x) => x.id === (aus ? tabellen.messages.find((m) => m.id === aus)?.sticker?.id : x.da && id));
    if (!gsra && !s) return "Diesen Sticker gibt es nicht mehr.";
    z.sticker = gsra ? { gsra, art: "sticker" } : { id: s.id, pfad: s.pfad, art: s.art, b: s.b, h: s.h };
    z.text = z.sticker.art === "gif" ? "🎞️ GIF" : "🏁 Sticker";
    return null;
  };
  if (kann080) tabellen.messages.push(
    { id: ID(231), chat_id: K, sender_id: ID(3), text: "🏁 Sticker", sticker: { gsra: "box-box", art: "sticker" }, created_at: vor(14.8) },
    { id: ID(232), chat_id: K, sender_id: ID(2), text: "🏁 Sticker", sticker: { id: ID(942), pfad: stickerAlle[1].pfad, art: "sticker", b: 512, h: 512 }, created_at: vor(14) },
    { id: ID(233), chat_id: K, sender_id: ID(2), text: "🏁 Sticker", sticker: { gsra: "gibt-es-nicht", art: "sticker" }, created_at: vor(13) },
    { id: ID(234), chat_id: K, sender_id: ID(2), text: "🏁 Sticker", sticker: { id: ID(943), pfad: "javascript:alert(1)", art: "sticker", b: 512, h: 512 }, created_at: vor(12) },
    { id: ID(235), chat_id: K, sender_id: ICH, text: "🎞️ GIF", sticker: { id: ID(944), pfad: PROBE.replace("1.webp", "4.mp4"), art: "gif", b: 480, h: 270, weg: true }, created_at: vor(11) },
  );
  const stickerSpeicher = {
    getPublicUrl: (p) => ({ data: { publicUrl: stickerDateien.has(p) ? URL.createObjectURL(stickerDateien.get(p)) : p.endsWith(".webp") ? encodeURI(BILD) : "/gibt-es-nicht.mp4" } }),
    upload: async (pfad, datei) => { aufrufe.push("speicher Sticker hochladen"); if (!stickerAlle.some((s) => s.pfad === pfad && !s.bereit)) return { data: null, error: { message: "new row violates row-level security policy" } }; stickerDateien.set(pfad, datei); return { data: { path: pfad }, error: null }; },
  };

  // ---------- SQL 082: Lackierungen ----------
  // ?ohne082=1: gibt es in der Datenbank noch nicht, ?ohne082=0: wieder da
  if (new URLSearchParams(location.search).get("ohne082")) sessionStorage.setItem("attrappe-ohne082", new URLSearchParams(location.search).get("ohne082"));
  const lackDateien = new Map(), lackBilder = new Map(), LK = (n, art) => `2000000${art}-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const lackMalen = (p) => { // Probebild: Farben je nach Datei, damit man sie auseinanderhält
    const n = Number(p.slice(24, 36)), jpg = p.endsWith(".jpg"), f = Object.assign(document.createElement("canvas"), { width: jpg ? 640 : 1024, height: jpg ? 360 : 1024 }), c = f.getContext("2d");
    c.fillStyle = `hsl(${(n * 67) % 360} 70% 32%)`; c.fillRect(0, 0, f.width, f.height);
    c.fillStyle = `hsl(${(n * 67 + 180) % 360} 85% 55%)`; for (let i = -2; i < 9; i += 2) { c.beginPath(); c.moveTo(i * f.width / 8, f.height); c.lineTo((i + 1) * f.width / 8, f.height); c.lineTo((i + 4) * f.width / 8, 0); c.lineTo((i + 3) * f.width / 8, 0); c.fill(); }
    c.fillStyle = "#fff"; c.font = `900 ${f.height / 3}px sans-serif`; c.textAlign = "center"; c.fillText(String(n), f.width / 2, f.height * 0.62);
    return f.toDataURL(jpg ? "image/jpeg" : "image/webp", 1);
  };
  const lack = (n, titel, ordner, auto_name, klasse, mehr = {}) => ({ id: ID(960 + n), titel, beschreibung: "Aus der letzten Saison.\nMit eigener Nummer.", auto_ordner: ordner, auto_name, klasse, eigene_nummer: false, kante: 1024, pfad: `${LK(n, 1)}.webp`, glanz: null,
    vorschau: `${LK(n, 2)}.jpg`, bilder: [`${LK(n, 2)}.jpg`], oeffentlich: true, bereit: true, benutzt: n * 3, gemerkt: n, ich_gemerkt: false, am: vor(n * 700), wer: 3, ...mehr });
  const lackAlle = [
    lack(1, "Blauer Blitz", "ferrari296gt3", "Ferrari 296 GT3", "gt", { bilder: [`${LK(1, 2)}.jpg`, `${LK(11, 2)}.jpg`], benutzt: 1284, gemerkt: 96 }),
    lack(2, `Regen ${BOESE}`, "bmwm4gt3", `BMW M4 GT3 ${BOESE}`, "gt", { beschreibung: `${BOESE} https://boese.example/klick`, wer: 2 }),
    lack(3, "Mein Kupfer", "porsche992cup", "Porsche 911 GT3 Cup (992)", "cup", { wer: 1, oeffentlich: false }),
    lack(4, "Nachtschicht", "formulair04", "Formula iR-04", "formel", { eigene_nummer: true, glanz: `${LK(14, 1)}.webp`, ich_gemerkt: true }),
    ...Array.from({ length: 27 }, (_, i) => lack(20 + i, `Serie ${i + 1}`, "toyotagr86", "Toyota GR86", "cup")),
  ];
  const lackRaus = (l) => { const { wer, bereit, ...rest } = l; return { ...rest, eigen: ID(wer) === ICH, person: { id: ID(wer), name: tabellen.profiles.find((p) => p.id === ID(wer))?.username, bild: null } }; };
  const lackDa = (id) => lackAlle.find((l) => l.id === id), weg = { __fehler: "Diese Lackierung gibt es nicht mehr." };
  const neu082 = {
    lack_liste: (w) => {
      const s = (w._suche || "").toLowerCase(), alle = lackAlle.filter((l) => l.bereit && (l.oeffentlich || ID(l.wer) === ICH) && (w._art !== "meine" || ID(l.wer) === ICH) && (w._art !== "gemerkt" || l.ich_gemerkt)
        && (!w._auto || l.auto_ordner === w._auto) && (!w._klasse || l.klasse === w._klasse) && `${l.titel} ${l.auto_name}`.toLowerCase().includes(s)).sort((a, b) => (w._sort === "beliebt" ? b.benutzt - a.benutzt : b.am.localeCompare(a.am)));
      return { liste: alle.slice(w._ab, w._ab + 24).map(lackRaus), mehr: alle.length > w._ab + 24 };
    },
    lack_eine: (w) => (lackDa(w._id) ? lackRaus(lackDa(w._id)) : null),
    lack_neu: (w) => {
      const d = w._daten, u = () => crypto.randomUUID();
      if (!["webp", "png"].includes(w._endung) || w._bilder > 3 || ![1024, 2048].includes(d.kante) || d.titel.length < 3) return { __fehler: "Diese Angaben passen nicht." };
      const { titel, beschreibung, auto_ordner, auto_name, klasse, eigene_nummer, kante, oeffentlich } = d;
      const l = { id: u(), titel, beschreibung, auto_ordner, auto_name, klasse, eigene_nummer, kante, oeffentlich, pfad: `${u()}.${w._endung}`, glanz: w._glanz ? `${u()}.${w._endung}` : null, vorschau: `${u()}.jpg`,
        bilder: Array.from({ length: w._bilder }, () => `${u()}.jpg`), bereit: false, benutzt: 0, gemerkt: 0, ich_gemerkt: false, am: vor(0), wer: Number(ICH.slice(-3)) };
      lackAlle.unshift(l);
      return { id: l.id, pfad: l.pfad, glanz: l.glanz, vorschau: l.vorschau, bilder: l.bilder };
    },
    lack_fertig: (w) => {
      const l = lackDa(w._id), gross = (p, max, typ) => { const d = lackDateien.get(p); return !d || d.size > max || !typ.includes(d.type); };
      if (gross(l.pfad, 6291456, ["image/webp", "image/png"]) || gross(l.vorschau, 262144, ["image/jpeg"]) || (l.glanz && gross(l.glanz, 6291456, ["image/webp", "image/png"])) || l.bilder.some((p) => gross(p, 1572864, ["image/jpeg"]))) return { __fehler: "Diese Dateien passen nicht." };
      l.bereit = true;
    },
    lack_aendern: (w) => { const l = lackDa(w._id); if (!l || ID(l.wer) !== ICH) return weg; Object.assign(l, { titel: w._titel, beschreibung: w._beschreibung, oeffentlich: w._oeffentlich, eigene_nummer: w._eigene_nummer }); },
    lack_loeschen: (w) => { const l = lackDa(w._id); if (!l || (ID(l.wer) !== ICH && als !== "admin")) return weg; lackAlle.splice(lackAlle.indexOf(l), 1); },
    lack_merken: (w) => { const l = lackDa(w._id); if (!l) return weg; l.gemerkt += w._an ? 1 : -1; l.ich_gemerkt = w._an; },
    lack_benutzt: (w) => { const l = lackDa(w._id); if (l) l.benutzt++; }, lack_melden: () => null,
  };
  const lackSpeicher = {
    getPublicUrl: (p) => {
      if (lackDateien.has(p)) return { data: { publicUrl: URL.createObjectURL(lackDateien.get(p)) } };
      if (!lackBilder.has(p)) lackBilder.set(p, lackMalen(p));
      return { data: { publicUrl: lackBilder.get(p) } };
    },
    upload: async (pfad, datei) => { aufrufe.push("speicher Lackierung hochladen"); if (!lackAlle.some((l) => !l.bereit && [l.pfad, l.glanz, l.vorschau, ...l.bilder].includes(pfad))) return { data: null, error: { message: "new row violates row-level security policy" } }; lackDateien.set(pfad, datei); return { data: { path: pfad }, error: null }; },
  };

  const fehlt = (n) => () => ({ __fehler: `Could not find the function public.${n} in the schema cache` });
  Object.assign(rpc, { presence_ping: () => null, messenger_hinweis: ungelesen, mark_chats_delivered: () => null, mark_chat_read: (w) => { lesen(w._chat_id); } },
    sessionStorage.getItem("attrappe-alt") === "1" ? Object.fromEntries(Object.keys(neu076).map((n) => [n, fehlt(n)])) : neu076,
    kann079 ? neu079 : Object.fromEntries(Object.keys(neu079).map((n) => [n, fehlt(n)])), kann080 ? neu080 : Object.fromEntries(Object.keys(neu080).map((n) => [n, fehlt(n)])),
    sessionStorage.getItem("attrappe-ohne082") !== "1" ? neu082 : Object.fromEntries(Object.keys(neu082).map((n) => [n, fehlt(n)])));

  // Live-Verbindungen: Änderungen kommen bei den Kanälen an wie in der echten Datenbank, auch die eigenen
  const kanaele = new Set();

  // ---------- SQL 081: Anrufe und Sprachräume ----------
  // Der Stand liegt im obersten Fenster: Zwei Rahmen (?ich=1 und ?ich=2) teilen ihn und können sich wirklich anrufen.
  // ?ohne081=1: gibt es in der Datenbank noch nicht. ?raum=1: das Rennteam hat einen Sprachraum und einen zum Zuhören
  if (new URLSearchParams(location.search).get("ohne081")) sessionStorage.setItem("attrappe-ohne081", new URLSearchParams(location.search).get("ohne081"));
  if (new URLSearchParams(location.search).get("raum")) sessionStorage.setItem("attrappe-raum", new URLSearchParams(location.search).get("raum"));
  const kann081 = kann080 && sessionStorage.getItem("attrappe-ohne081") !== "1";
  if (kann081 && sessionStorage.getItem("attrappe-raum") === "1") kanalListe.push({ id: ID(924), name: "Boxenfunk", art: "sprache", thema: `Für das Rennen ${BOESE}`, langsam: null, rechte: [{ rolle: null, stufe: 2 }] },
    { id: ID(925), name: "Durchsage", art: "sprache", thema: null, langsam: null, rechte: [{ rolle: null, stufe: 1 }] });
  const oben = (() => { try { return window.top.location.origin === location.origin ? window.top : window; } catch { return window; } })();
  const zentrale = (oben.__anrufZentrale ??= { anrufe: [], fenster: new Set(), personen: 8, signale: 0 });
  const meinRahmen = { ich: ICH, post: (p) => kanaele.forEach((k) => { if (k.topic === `person:${ICH}`) k.hoert.forEach(([art, o, f]) => { if (art === "broadcast" && o.event === "anruf") f({ event: "anruf", payload: structuredClone(p) }); }); }),
    zeile: (z) => { const da = tabellen.messages.find((m) => m.id === z.id); if (da) Object.assign(da, structuredClone(z)); else tabellen.messages.push(structuredClone(z)); melden("messages", da ? "UPDATE" : "INSERT", z); } };
  zentrale.fenster.add(meinRahmen);
  window.addEventListener("pagehide", () => zentrale.fenster.delete(meinRahmen));
  const anMich = (uid, p) => setTimeout(() => zentrale.fenster.forEach((f) => { if (f.ich === uid) f.post(p); }), 15);
  const anrufListe = (a) => a.leute.filter((t) => t.dabei).map(({ dabei, ...t }) => ({ ...t, spricht: anrufStufe(a.chat, a.kanal, t.id) >= 2 }));
  const anrufStufe = (chat, kanal, uid) => { const c = tabellen.chats.find((x) => x.id === chat); if (!c) return 0; if (c.title === null) return [c.user1_id, c.user2_id].includes(uid) ? 2 : 0; if (c.is_public) return 0; if (!kanal) return 2; const k = kanalListe.find((x) => x.id === kanal); return k?.art === "sprache" ? (uid === ICH ? kanalStufe(k, false) : k.rechte.find((r) => !r.rolle)?.stufe ?? 2) : 0; };
  const anrufMelden = (a, ausser) => anrufListe(a).forEach((t) => { if (t.id !== ausser) anMich(t.id, { art: "stand", anruf: a.id, liste: anrufListe(a) }); });
  const klingelZiele = (chat) => { const c = tabellen.chats.find((x) => x.id === chat); return (c.title === null ? [c.user1_id, c.user2_id] : tabellen.chat_members.filter((m) => m.chat_id === chat).map((m) => m.user_id)).filter((u) => u !== ICH); };
  const anrufZeile = (a, mehr) => { a.zeile = { ...a.zeile, ...mehr }; zentrale.fenster.forEach((f) => f.zeile(a.zeile)); };
  const anrufEnde = (a, ende) => {
    if (a.ended) return;
    a.ended = true;
    const art = a.angenommen ? "beendet" : ende === "abgelehnt" ? "abgelehnt" : "verpasst";
    a.leute.filter((t) => t.dabei).forEach((t) => anMich(t.id, { art: "ende", anruf: a.id, ende: art }));
    [...new Set([...klingelZiele(a.chat), ICH])].forEach((u) => anMich(u, { art: "still", anruf: a.id }));
    if (!a.kanal) anrufZeile(a, { text: art === "verpasst" ? "📞 Verpasster Anruf" : a.video ? "📹 Videoanruf" : "📞 Sprachanruf", anruf: { id: a.id, video: a.video, ende: art, personen: a.leute.length, dauer: a.angenommen ? Math.max(1, Math.round((Date.now() - a.angenommen) / 1000)) : 0 } });
    a.leute.forEach((t) => (t.dabei = false));
  };
  const anrufPruefen = (a) => { const n = a.leute.filter((t) => t.dabei).length; if (!n || (n === 1 && a.angenommen && tabellen.chats.find((c) => c.id === a.chat)?.title === null)) anrufEnde(a, "beendet"); };
  const anrufVon = (id) => zentrale.anrufe.find((a) => a.id === id && !a.ended);
  const neu081 = {
    anruf_beitreten: (w) => {
      const stufe = anrufStufe(w._chat, w._channel, ICH), wer = tabellen.profiles.find((p) => p.id === ICH);
      if (!stufe) return { __fehler: "Hier kannst du nicht anrufen." };
      let a = zentrale.anrufe.find((x) => x.chat === w._chat && x.kanal === (w._channel ?? null) && !x.ended), neu = false;
      if (!a) { a = { id: crypto.randomUUID(), chat: w._chat, kanal: w._channel ?? null, video: Boolean(w._video), leute: [], beginn: Date.now(), angenommen: 0, ended: false }; zentrale.anrufe.push(a); neu = true; }
      if (a.leute.some((t) => t.id === ICH && t.raus > Date.now())) return { __fehler: "Du wurdest aus diesem Raum entfernt. Bitte versuche es später noch einmal." };
      if (a.leute.filter((t) => t.dabei && t.id !== ICH).length >= zentrale.personen) return { __fehler: `Hier ist gerade alles voll (höchstens ${zentrale.personen} Personen).` };
      for (const x of zentrale.anrufe) if (x !== a && !x.ended && x.leute.some((t) => t.id === ICH && t.dabei)) { x.leute.find((t) => t.id === ICH).dabei = false; anrufPruefen(x); if (!x.ended) anrufMelden(x); }
      const alt = a.leute.find((t) => t.id === ICH), ich = { id: ICH, name: wer.username, avatar: null, sitzung: w._sitzung, seit: new Date().toISOString(), ton: true, bild: false, schirm: false, dabei: true };
      if (alt) { if (alt.dabei && alt.sitzung !== w._sitzung) anMich(ICH, { art: "abgeloest", anruf: a.id, sitzung: w._sitzung }); Object.assign(alt, ich); } else a.leute.push(ich);
      if (!a.angenommen && a.leute.filter((t) => t.dabei).length > 1) a.angenommen = Date.now();
      if (neu && !a.kanal) {
        const direkt = tabellen.chats.find((c) => c.id === w._chat).title === null;
        anrufZeile(a, { id: crypto.randomUUID(), chat_id: a.chat, sender_id: ICH, text: a.video ? "📹 Videoanruf" : "📞 Sprachanruf", created_at: new Date().toISOString(), anruf: { id: a.id, video: a.video } });
        klingelZiele(a.chat).forEach((u) => anMich(u, { art: "klingelt", anruf: a.id, chat: a.chat, video: a.video, von: ICH, name: wer.username, avatar: null, gruppe: direkt ? null : tabellen.chats.find((c) => c.id === a.chat).title }));
      } else { anrufMelden(a, ICH); if (!a.kanal) anMich(ICH, { art: "still", anruf: a.id }); }
      return structuredClone({ id: a.id, neu, video: a.video, seit: new Date(a.angenommen || a.beginn).toISOString(), spricht: stufe >= 2, liste: anrufListe(a), relay: Boolean(zentrale.vermittler), verbergen: Boolean(zentrale.vermittler?.verbergen), stufe: sessionStorage.getItem("attrappe-abo") || "paddock" });
    },
    anruf_puls: (w) => {
      const a = anrufVon(w._anruf), t = a?.leute.find((x) => x.id === ICH && x.dabei && x.sitzung === w._sitzung);
      if (!t) return null;
      const neu = { ton: w._ton, bild: w._bild, schirm: w._schirm }, anders = Object.keys(neu).some((k) => t[k] !== neu[k]);
      Object.assign(t, neu);
      if (anders) anrufMelden(a, ICH);
      return structuredClone(anrufListe(a));
    },
    // SQL 084: zentrale.vermittler = { zugang: async (wer) => ({ iceServers, bild, gueltig }), noch: 2 | 1 | 0, verbergen } schaltet den Vermittler in der Prüfung ein
    anruf_vermittelt: (w) => { (zentrale.gemeldet ??= []).push({ wer: ICH, mb: w._mb }); return zentrale.vermittler?.noch ?? 2; },
    anruf_verlassen: (w) => { const a = anrufVon(w._anruf), t = a?.leute.find((x) => x.id === ICH && x.dabei && (!w._sitzung || x.sitzung === w._sitzung)); if (t) { t.dabei = false; anrufPruefen(a); if (!a.ended) anrufMelden(a); } },
    anruf_signal: (w) => { const a = anrufVon(w._anruf), dabei = (id) => a?.leute.some((x) => x.id === id && x.dabei); zentrale.signale++; if (!dabei(ICH) || !dabei(w._an)) return { __fehler: "Diese Person ist nicht mehr im Anruf." }; anMich(w._an, { art: "signal", anruf: a.id, von: ICH, sitzung: w._sitzung, daten: w._daten }); },
    anruf_ablehnen: (w) => { const a = anrufVon(w._anruf); if (!a) return; if (!a.angenommen && tabellen.chats.find((c) => c.id === a.chat)?.title === null) anrufEnde(a, "abgelehnt"); else anMich(ICH, { art: "still", anruf: a.id }); },
    anruf_entfernen: (w) => { const a = anrufVon(w._anruf), t = a?.leute.find((x) => x.id === w._user && x.dabei); if (!t) return { __fehler: "Diese Person ist nicht mehr im Anruf." }; t.dabei = false; t.raus = Date.now() + 6e5; anMich(w._user, { art: "entfernt", anruf: a.id }); anrufPruefen(a); if (!a.ended) anrufMelden(a); },
    anruf_raeume: (w) => structuredClone(zentrale.anrufe.filter((a) => a.chat === w._chat && !a.ended && anrufStufe(a.chat, a.kanal, ICH)).map((a) => ({ id: a.id, kanal: a.kanal, video: a.video, seit: new Date(a.beginn).toISOString(), liste: anrufListe(a) })).filter((a) => a.liste.length)),
    // SQL 086: jemanden in den Gruppenanruf oder Raum holen; zentrale.ohne086 = true: gibt es noch nicht
    anruf_holen: (w) => {
      if (zentrale.ohne086) return fehlt("anruf_holen")();
      const a = anrufVon(w._anruf), wer = tabellen.profiles.find((p) => p.id === ICH);
      if (!w._user || w._user === ICH) return { __fehler: "Bitte wähle eine andere Person aus." };
      if (a?.leute.some((x) => x.id === w._user && x.dabei)) return { __fehler: "Diese Person ist schon dabei." };
      anMich(w._user, { art: "klingelt", anruf: a.id, chat: a.chat, video: a.video, von: ICH, name: wer.username, avatar: null, gruppe: tabellen.chats.find((c) => c.id === a.chat).title, kanal: a.kanal, raum: kanalListe.find((k) => k.id === a.kanal)?.name ?? null });
    },
    group_raum_neu: (w) => { const e = neu079.group_channel_save({ ...w, _id: null, _langsam: null }); if (e) return e; const k = kanalListe[kanalListe.length - 1]; k.art = "sprache"; return k.id; },
  };
  Object.assign(rpc, kann081 ? neu081 : Object.fromEntries(Object.keys(neu081).map((n) => [n, fehlt(n)])));

  // ---------- SQL 085: Notizen, Entwürfe, Merken, Erinnern, Später senden, Checklisten ----------
  // ?ohne085=1: gibt es in der Datenbank noch nicht, ?ohne085=0: wieder da. Der Stand liegt im obersten Fenster (überlebt ein Neuladen im Rahmen).
  if (new URLSearchParams(location.search).get("ohne085")) sessionStorage.setItem("attrappe-ohne085", new URLSearchParams(location.search).get("ohne085"));
  const kann085 = kann079 && sessionStorage.getItem("attrappe-ohne085") !== "1";
  const schreib = (oben.__schreib085 ??= { ablage: new Map(), marken: new Map(), geplant: [], notizen: null, planer: true });
  if (schreib.notizen && kann085) tabellen.chats.push(schreib.notizen);
  const kurz085 = (id) => { const m = tabellen.messages.find((x) => String(x.id) === String(id)); return m && { id: m.id, chat: m.chat_id, kanal: m.channel_id ?? null, text: String(m.text ?? "").slice(0, 300), am: m.created_at, von: m.sender_id, name: tabellen.profiles.find((p) => p.id === m.sender_id)?.username ?? null, datei: !!m.image_url, sprache: !!m.audio_url }; };
  const marke085 = (id, f) => { const k = String(id), z = { ...schreib.marken.get(k) }; f(z); if (z.gemerkt || z.erinnern) schreib.marken.set(k, z); else schreib.marken.delete(k); return null; };
  const liste085 = (id) => tabellen.messages.find((x) => String(x.id) === String(id));
  const listenText = (l) => `☑️ ${l.titel}${l.punkte.map((p) => `\n• ${p.t}`).join("")}`;
  const neu085 = {
    messenger_start: () => schreib.altesStart ?? ({ jetzt: Date.now(), planer: schreib.planer, ablage: [...schreib.ablage].map(([k, w]) => ({ k, w, s: vor(0) })), gemerkt: [...schreib.marken].filter(([, z]) => z.gemerkt).map(([id]) => id),
      erinnern: [...schreib.marken].filter(([id, z]) => z.erinnern && kurz085(id)).map(([id, z]) => ({ ...kurz085(id), faellig: z.erinnern })), geplant: structuredClone(schreib.geplant) }),
    messenger_ablegen: (w) => { if (w._wert === null) schreib.ablage.delete(w._schluessel); else schreib.ablage.set(w._schluessel, structuredClone(w._wert)); return null; },
    notizen_chat: () => { if (!schreib.notizen) { schreib.notizen = { id: ID(105), title: null, user1_id: ICH, user2_id: ICH, created_at: vor(0), kanal_stand: null, pins: 0, stumm_bis: null }; tabellen.chats.push(schreib.notizen); } return schreib.notizen.id; },
    nachricht_merken: (w) => marke085(w._message, (z) => { z.gemerkt = w._an ? z.gemerkt ?? new Date().toISOString() : null; }),
    nachricht_erinnern: (w) => marke085(w._message, (z) => { z.erinnern = w._am ?? null; }),
    gemerkte_liste: (w) => [...schreib.marken].filter(([id, z]) => z.gemerkt && (!w?._vor || z.gemerkt < w._vor) && kurz085(id)).map(([id, z]) => ({ ...kurz085(id), gemerkt: z.gemerkt })).sort((a, b) => (a.gemerkt < b.gemerkt ? 1 : -1)).slice(0, 50),
    nachricht_planen: (w) => {
      if (new Date(w._am) < Date.now()) return { __fehler: "Bitte wähle einen Zeitpunkt in den nächsten 12 Monaten." };
      const z = { id: w._id ?? crypto.randomUUID(), chat_id: w._chat, channel_id: w._channel ?? null, text: w._text.trim(), antwort: w._antwort ?? null, leise: !!w._leise, erwaehnt: w._erwaehnt ?? null, alle: !!w._alle, senden_am: new Date(Math.ceil(new Date(w._am) / 3e5) * 3e5).toISOString(), fehler: null };
      schreib.geplant = [...schreib.geplant.filter((g) => g.id !== z.id), z].sort((a, b) => (a.senden_am < b.senden_am ? -1 : 1));
      return structuredClone(z);
    },
    geplant_loeschen: (w) => { const da = schreib.geplant.some((g) => g.id === w._id); schreib.geplant = schreib.geplant.filter((g) => g.id !== w._id); return da; },
    liste_haken: (w) => { const m = liste085(w._message); if (!m?.liste) return { __fehler: "Diese Checkliste gibt es nicht mehr." }; if (m.sender_id !== ICH && !m.liste.alle) return { __fehler: "Nur wer die Checkliste geschickt hat, kann hier abhaken." };
      m.liste = structuredClone(m.liste); m.liste.punkte[w._nr] = { t: m.liste.punkte[w._nr].t, ok: !!w._an, ...(w._an ? { von: ICH } : {}) }; melden("messages", "UPDATE", m); return structuredClone(m.liste); },
    liste_punkt: (w) => { const m = liste085(w._message); m.liste = { ...structuredClone(m.liste), punkte: [...m.liste.punkte, { t: w._text, ok: false }] }; m.text = listenText(m.liste); melden("messages", "UPDATE", m); return structuredClone(m.liste); },
  };
  Object.assign(rpc, kann085 ? neu085 : Object.fromEntries(Object.keys(neu085).map((n) => [n, fehlt(n)])));

  // ---------- SQL 093: Themen und Termine ----------
  // ?ohne093=1: gibt es in der Datenbank noch nicht, ?ohne093=0: wieder da
  if (new URLSearchParams(location.search).get("ohne093")) sessionStorage.setItem("attrappe-ohne093", new URLSearchParams(location.search).get("ohne093"));
  const kann093 = kann085 && sessionStorage.getItem("attrappe-ohne093") !== "1", zusagen = new Map();
  const terminStand = (id) => { const z = [...(zusagen.get(String(id)) ?? new Map())]; return { zahlen: [1, 2, 3].map((n) => z.filter(([, x]) => x === n).length), meine: zusagen.get(String(id))?.get(ICH) ?? null }; };
  const livePunkte = new Map();
  const neu093 = {
    standort_live_setzen: (w) => { const m = liste085(w._message); if (!m?.standort?.live || new Date(m.standort.bis) <= new Date()) return false; livePunkte.set(String(m.id), { breite: w._breite, laenge: w._laenge, genau: w._genau, am: new Date().toISOString() }); return true; },
    standort_live_beenden: (w) => { const m = liste085(w._message); livePunkte.delete(String(m.id)); m.standort = { ...m.standort, bis: new Date().toISOString() }; melden("messages", "UPDATE", m); return structuredClone(m.standort); },
    standort_live_stand: (w) => Object.fromEntries(w._messages.filter((id) => livePunkte.has(id)).map((id) => [id, livePunkte.get(id)])),
    themen_liste: (w) => tabellen.messages.filter((m) => m.chat_id === w._chat && m.thema_stand).sort((x, y) => (x.thema_stand.am < y.thema_stand.am ? 1 : -1)).map((m) => ({ id: m.id, text: m.text, von: m.sender_id, kanal: m.channel_id ?? null, stand: m.thema_stand })),
    termin_stand: (w) => Object.fromEntries(w._messages.filter((id) => liste085(id)?.termin).map((id) => [id, terminStand(id)])),
    termin_wer: (w) => [...(zusagen.get(String(w._message)) ?? new Map())].map(([id, wahl]) => ({ id, name: tabellen.profiles.find((p) => p.id === id)?.username ?? null, wahl })),
    termin_zusage: (w) => {
      const id = String(w._message), m = liste085(id);
      if (!m?.termin) return { __fehler: "Diesen Termin gibt es nicht mehr." };
      if (!zusagen.has(id)) zusagen.set(id, new Map());
      if (w._wahl === null) zusagen.get(id).delete(ICH); else zusagen.get(id).set(ICH, w._wahl);
      return { [id]: terminStand(id) };
    },
    termin_aendern: (w) => { const m = liste085(w._message); if (m.sender_id !== ICH) return { __fehler: "Nur wer den Termin angelegt hat, kann ihn ändern." }; m.termin = w._termin ? { ...w._termin, abgesagt: false } : { ...m.termin, abgesagt: true }; m.text = "📅 " + m.termin.titel; melden("messages", "UPDATE", m); return structuredClone(m.termin); },
    termine_kommend: () => tabellen.messages.filter((m) => m.termin && !m.termin.abgesagt && +new Date(m.termin.am) + (m.termin.dauer || 120) * 60000 > Date.now()).sort((x, y) => (x.termin.am < y.termin.am ? -1 : 1)).map((m) => ({ ...kurz085(m.id), termin: m.termin, meine: terminStand(m.id).meine })),
  };
  Object.assign(rpc, kann093 ? neu093 : Object.fromEntries(Object.keys(neu093).map((n) => [n, fehlt(n)])));
  if (kann093) {
    for (const c of tabellen.chats) c.themen_seit = c.id === K ? vor(2000) : null;
    const wurzel = tabellen.messages.find((m) => m.chat_id === K && !m.channel_id && m.sender_id && m.sender_id !== ICH && !m.system_art && m.text);
    tabellen.messages.push(
      { id: ID(1231), chat_id: K, thema: wurzel.id, sender_id: ID(3), text: `Antwort im Thema ${BOESE}`, created_at: vor(13) }, { id: ID(1232), chat_id: K, thema: wurzel.id, sender_id: ID(2), text: "Zweite Antwort", created_at: in_(1) },
      { id: ID(1233), chat_id: K, sender_id: ID(3), text: `📅 Training ${BOESE}`, termin: { titel: `Training ${BOESE}`, am: in_(3000), dauer: 90, ort: `Server GSRA, https://example.com/server ${BOESE}`, text: `Bitte pünktlich.\n${BOESE}`, abgesagt: false }, created_at: vor(11) });
    wurzel.thema_stand = { n: 2, am: in_(1), von: ID(2) };
    zusagen.set(ID(1233), new Map([[ID(2), 1], [ID(3), 1]]));
  }
  const neu093Pruefen = (z) => {
    if (z.standort?.live) { z.standort = { live: z.standort.live, ungefaehr: !!z.standort.ungefaehr, bis: new Date(Date.now() + z.standort.live * 60000).toISOString() }; z.text = "📍 Live-Standort"; }
    else if (z.standort) z.text = "📍 " + (z.standort.name ?? "Standort");
    if (z.termin) { z.termin = { ...z.termin, abgesagt: false }; z.text = "📅 " + z.termin.titel; }
    const m = z.thema && liste085(z.thema);
    if (m) setTimeout(() => { m.thema_stand = { n: (m.thema_stand?.n ?? 0) + 1, am: z.created_at, von: z.sender_id }; melden("messages", "UPDATE", m); });
    return z;
  };
  const listePruefen = (z) => { neu093Pruefen(z); if (z.liste) { z.liste = { titel: z.liste.titel.trim(), punkte: z.liste.punkte.map((p) => ({ t: p.t.trim(), ok: false })), alle: !!z.liste.alle }; z.text = listenText(z.liste); } return z; };
  const passt = (filter, z) => { const t = /^(\w+)=(eq|in)\.(.*)$/.exec(filter ?? ""); return !t || (t[2] === "eq" ? String(z[t[1]]) === t[3] : t[3].slice(1, -1).split(",").includes(String(z[t[1]]))); };
  function melden(tabelle, eventType, zeile) {
    const neu = structuredClone(zeile);
    setTimeout(() => kanaele.forEach((k) => k.hoert.forEach(([art, o, f]) => {
      if (art === "postgres_changes" && o.table === tabelle && ["*", eventType].includes(o.event) && passt(o.filter, neu)) f({ eventType, schema: "public", table: tabelle, new: structuredClone(neu), old: {} });
    })), DAUER);
  }
  // Chat-Dateien bleiben im Speicher des Tabs: Pfad → Blob
  const dateien = new Map();
  const aufrufe = [];
  const wert = (z, feld) => feld.split("->").reduce((o, f) => o?.[f.replace(/^>/, "")], z);
  const PRUEFEN = {
    eq: (a, b) => String(a) === String(b), neq: (a, b) => String(a) !== String(b), gt: (a, b) => a > b, gte: (a, b) => a >= b, lt: (a, b) => a < b, lte: (a, b) => a <= b,
    is: (a, b) => (a ?? null) === b, in: (a, b) => b.map(String).includes(String(a)),
    ilike: (a, b) => new RegExp(`^${String(b).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*")}$`, "i").test(String(a ?? "")),
  };
  PRUEFEN.like = PRUEFEN.ilike;

  // ?ohne083=1: Setups haben in der Datenbank noch keine Wetterstufe
  if (new URLSearchParams(location.search).get("ohne083")) sessionStorage.setItem("attrappe-ohne083", new URLSearchParams(location.search).get("ohne083"));
  const ohne083 = sessionStorage.getItem("attrappe-ohne083") === "1";

  /** Abfrage wie bei supabase-js: verkettbar, wird beim Warten (await) ausgeführt */
  function abfrage(tabelle) {
    const filter = [];
    let art = "select", daten = null, einzeln = "", ordnen = null, grenze = Infinity, bereich = null, zaehlen = false, nurZahl = false;
    const laufen = () => {
      aufrufe.push(`${art} ${tabelle}`);
      const alle = (tabellen[tabelle] ??= []);
      if (art === "insert" || art === "upsert") {
        const neu = [daten].flat().map((z) => ({ id: crypto.randomUUID(), created_at: new Date().toISOString(), ...z })).map((z) => (tabelle === "messages" ? listePruefen(z) : z)), abgelehnt = tabelle === "messages" && neu.map(stickerPruefen).find(Boolean);
        if (abgelehnt) return { data: null, error: { message: abgelehnt }, count: null, status: 400 };
        if (ohne083 && tabelle === "setups" && neu.some((z) => "wetter" in z)) return { data: null, error: { code: "PGRST204", message: "Could not find the 'wetter' column of 'setups' in the schema cache" }, count: null, status: 400 };
        alle.push(...neu);
        neu.forEach((z) => melden(tabelle, "INSERT", z));
        return { data: structuredClone(einzeln ? neu[0] : neu), error: null, count: neu.length, status: 201 };
      }
      let z = alle.filter((r) => filter.every((f) => f(r)));
      if (art === "update") z.forEach((r) => { Object.assign(r, daten); melden(tabelle, "UPDATE", r); });
      if (art === "delete") tabellen[tabelle] = alle.filter((r) => !z.includes(r));
      const count = zaehlen ? z.length : null;
      if (ordnen) z = [...z].sort((a, b) => ((a[ordnen.f] > b[ordnen.f] ? 1 : a[ordnen.f] < b[ordnen.f] ? -1 : 0) * (ordnen.auf ? 1 : -1)));
      z = structuredClone(bereich ? z.slice(bereich[0], bereich[1] + 1) : z.slice(0, grenze));
      if (nurZahl) return { data: null, error: null, count };
      if (einzeln === "single" && z.length !== 1) return { data: null, error: { code: "PGRST116", message: "0 rows" }, count };
      return { data: einzeln ? z[0] ?? null : z, error: null, count, status: 200 };
    };
    const q = new Proxy({}, {
      get: (_, name) => {
        if (name === "then") return (ja, nein) => new Promise((f) => setTimeout(() => f(laufen()), DAUER)).then(ja, nein);
        if (name === "catch" || name === "finally") return () => q;
        return (...a) => {
          if (name === "select") { if (a[1]?.count) zaehlen = true; if (a[1]?.head) nurZahl = true; }
          else if (["insert", "upsert", "update", "delete"].includes(name)) { art = name; daten = a[0]; }
          else if (name === "single" || name === "maybeSingle") einzeln = name;
          else if (name === "order") ordnen ??= { f: a[0], auf: a[1]?.ascending !== false };
          else if (name === "limit") grenze = a[0];
          else if (name === "range") bereich = a;
          else if (name === "match") filter.push((r) => Object.entries(a[0]).every(([f, v]) => PRUEFEN.eq(r[f], v)));
          else if (name === "not") filter.push((r) => !(PRUEFEN[a[1]] ?? (() => false))(wert(r, a[0]), a[2]));
          else if (name === "or") {
            const teile = String(a[0]).split(/,(?![^(]*\))/).map((t) => /^([\w>-]+)\.(\w+)\.(.*)$/.exec(t)).filter(Boolean);
            filter.push((r) => teile.some(([, f, o, v]) => (PRUEFEN[o] ?? (() => true))(wert(r, f), v === "null" ? null : o === "in" ? v.slice(1, -1).split(",") : v)));
          } else if (PRUEFEN[name]) filter.push((r) => PRUEFEN[name](wert(r, a[0]), a[1]));
          return q;
        };
      },
    });
    return q;
  }
  const rpcRufen = (name, werte) => {
    let ein = false;
    const p = { then: (ja, nein) => new Promise((f) => setTimeout(() => {
      aufrufe.push(`rpc ${name}`);
      const e = name in rpc ? rpc[name](werte) : [];
      f(e?.__fehler ? { data: null, error: { message: e.__fehler } } : { data: ein && Array.isArray(e) ? e[0] ?? null : e, error: null });
    }, DAUER)).then(ja, nein) };
    p.single = p.maybeSingle = () => { ein = true; return p; };
    for (const n of ["select", "order", "limit", "eq", "abortSignal"]) p[n] = () => p;
    return p;
  };
  const kanal = (name) => {
    const k = { topic: name, state: "closed", hoert: [], on: (...a) => { k.hoert.push(a); return k; }, subscribe: (f) => { k.state = "joined"; kanaele.add(k); setTimeout(() => f?.(name.startsWith("person:") && !kann081 ? "CHANNEL_ERROR" : "SUBSCRIBED"), 10); return k; }, unsubscribe: async () => { kanaele.delete(k); return "ok"; },
      send: async () => "ok", track: async () => "ok", untrack: async () => "ok", presenceState: () => ({}) };
    return k;
  };
  const nichts = async () => ({ data: null, error: { message: "In der Attrappe nicht möglich" } });
  const chatDateien = {
    getPublicUrl: (p) => ({ data: { publicUrl: `https://attrappe.test/storage/v1/object/public/chat_attachments/${p}` } }),
    createSignedUrls: async (pfade) => {
      aufrufe.push(`speicher ${pfade.length} Links`);
      return { error: null, data: pfade.map((path) => (dateien.has(path) ? { path, signedUrl: URL.createObjectURL(dateien.get(path)), error: null } : { path, signedUrl: null, error: "Either the object does not exist or you do not have access to it" })) };
    },
    upload: async (pfad, datei) => { aufrufe.push("speicher hochladen"); dateien.set(pfad, datei); return { data: { path: pfad }, error: null }; },
    copy: async (von, nach) => { if (!dateien.has(von)) return { data: null, error: { message: "Object not found" } }; aufrufe.push("speicher kopieren"); dateien.set(nach, dateien.get(von)); return { data: { path: nach }, error: null }; },
    createSignedUrl: nichts, download: nichts, remove: nichts, list: async () => ({ data: [], error: null }),
  };
  const client = {
    from: abfrage, rpc: rpcRufen, channel: kanal, removeChannel: async (k) => { kanaele.delete(k); return "ok"; }, removeAllChannels: async () => [], getChannels: () => [],
    realtime: { setAuth: () => {}, connect: () => {}, disconnect: () => {}, isConnected: () => true },
    functions: { invoke: async (name) => {
      const v = zentrale.vermittler;
      if (name !== "anruf-verbindung" || !v) return nichts();
      zentrale.geholt = (zentrale.geholt ?? 0) + 1;
      return v.noch === 0 ? { data: null, error: { message: "Edge Function returned a non-2xx status code" } } : { data: structuredClone(await v.zugang(ICH)), error: null };
    } },
    storage: { from: (bereich) => (bereich === "chat_attachments" ? chatDateien : bereich === "sticker" ? stickerSpeicher : bereich === "lackierungen" ? lackSpeicher : { getPublicUrl: (p) => ({ data: { publicUrl: `/GSRA_Logo_ohne Hintergrund.png?${encodeURIComponent(p)}` } }), createSignedUrl: nichts, createSignedUrls: async () => ({ data: [], error: null }),
      // Setups wie im echten Speicher: nur im eigenen Ordner
      upload: async (pfad) => (bereich.startsWith("setups") && pfad.startsWith(`${ICH}/`) ? (aufrufe.push("speicher Setup hochladen"), { data: { path: pfad }, error: null }) : nichts()), download: nichts, remove: nichts, list: async () => ({ data: [], error: null }) }) },
    auth: {
      getSession: async () => ({ data: { session: sitzung }, error: null }), getUser: async () => ({ data: { user: sitzung?.user ?? null }, error: null }),
      onAuthStateChange: (f) => { setTimeout(() => f("INITIAL_SESSION", sitzung), 0); return { data: { subscription: { unsubscribe: () => {} } } }; },
      signOut: async () => { sessionStorage.setItem("attrappe-als", "gast"); return { error: null }; }, refreshSession: async () => ({ data: { session: sitzung }, error: null }),
      signInWithPassword: nichts, signUp: nichts, updateUser: nichts, resetPasswordForEmail: nichts,
      mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: als === "admin" ? { currentLevel: "aal2", nextLevel: "aal2" } : { currentLevel: "aal1", nextLevel: "aal1" }, error: null }), listFactors: async () => ({ data: { all: [], totp: [] }, error: null }), enroll: nichts, challenge: nichts, verify: nichts, unenroll: nichts },
    },
  };
  window.__attrappe = { fehler, zentrale, gruppe, kanalListe, angepinnt, melden, als, tabellen, rpc, aufrufe, client, dateien, stickerDateien, stickerAlle, lackDateien, lackAlle, kanaele, schreib, BOESE, ID };
  window.supabase = { createClient: () => client };
})();
