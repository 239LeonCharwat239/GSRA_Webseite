// GSRA – Globale Suche (SQL 040). Erste TypeScript-Datei der Webseite (Vite baut sie, siehe vite.config.ts).
// Die Wissens-Texte (Nachschlagewerk, Hilfe) werden erst beim ersten Suchen nachgeladen – jede Seite bleibt schlank.
import { passung, ZIELE, type Ziel } from "./suche-ziele";
import { begriffsName, t as inSprache, sprache } from "./sprache";
import "./mitteilungen-start"; // Mitteilungen aufs Gerät: gehört auf jede Seite, so wie die Suche
type WissenDaten = { HILFE: typeof import("./wissen-daten").HILFE; BEGRIFFE: typeof import("./wissen/begriffe").BEGRIFFE };
let wissenDaten: Promise<WissenDaten> | null = null;
const ladeWissen = () => (wissenDaten ??= Promise.all([import("./wissen-daten"), import("./wissen/begriffe")])
  .then(([hilfe, begriffe]) => ({ HILFE: hilfe.HILFE, BEGRIFFE: begriffe.BEGRIFFE }), (e) => { wissenDaten = null; throw e; })); // nächste Suche versucht es neu
//
// Eine Lupe oben auf jeder Seite (auch Strg+K oder „/“) öffnet das Suchfenster. Die Treffer kommen aus einer
// Datenbank-Funktion, die mit den Rechten der suchenden Person läuft: Gäste finden nur Öffentliches, Nachrichten
// gibt es nur aus eigenen Chats, Gruppen und Foren. Alles wird hier zusätzlich sicher ausgegeben (kein HTML aus Daten).

type Setup = { id: string; simulation: string | null; car_model: string | null; track_name: string | null; setup_type: string | null; is_pro: boolean };
type Inserat = { id: string; title: string | null; price: number | null; status: string | null; image: string | null };
type Mitglied = { id: string; username: string; gsra_id: number | null; avatar_url: string | null };
type Forum = { id: string; title: string; is_public: boolean; is_member: boolean };
type Nachricht = { id: string; chat_id: string; created_at: string; chat_title: string | null; partner: string | null; sender: string | null; mine: boolean; snippet: string };
type Coaching = { id: string; coach_id: string; title: string; category: string | null; simulation: string | null; price_cents: number; coach: string | null };
type Rennen = { id: string; title: string | null; simulation: string | null; track: string | null; event_date: string };
type Livery = { id: string; painter_id: string; title: string; price_from_cents: number | null; image: string | null; painter: string | null };
type Video = { id: string; uploader_id: string; title: string; thumbnail: string | null; created_at: string; creator: string | null };
type Ergebnis = {
  mitglieder?: Mitglied[]; nachrichten?: Nachricht[]; foren?: Forum[]; setups?: Setup[];
  marktplatz?: Inserat[]; coaching?: Coaching[]; liveries?: Livery[]; videos?: Video[]; rennen?: Rennen[];
};
// Öffentliche Bilder aus dem Speicher (Video-Vorschaubilder, Livery-Beispielbilder) – nur eigene Pfade, nie fremde Adressen
const speicherBild = (bucket: "videos" | "liveries", pfad: string | null): string | null => {
  if (!pfad || !/^[0-9a-f-]{36}\/[\w.-]+$/i.test(pfad)) return null;
  const sb = (window as unknown as { supabaseClient?: { storage: { from: (b: string) => { getPublicUrl: (p: string) => { data: { publicUrl: string } } } } } }).supabaseClient;
  return sb ? sicherBild(sb.storage.from(bucket).getPublicUrl(pfad).data.publicUrl) : null;
};
type Treffer = { href: string; icon: string; avatar?: string | null; titel: string; unter: string; markieren: boolean };
type WissenTreffer = { id: string; art: "begriff" | "hilfe"; titel: string; unter: string };

const MIN_ZEICHEN = 2;
const esc = (s: unknown): string =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[c] as string);
const sicherBild = (url: string | null | undefined): string | null => (url && /^https:\/\//i.test(url) ? url : null);
const datum = (iso: string): string => {
  const d = new Date(iso);
  const tage = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86400000);
  const zeit = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  if (tage === 0) return `heute, ${zeit}`;
  if (tage === 1) return `gestern, ${zeit}`;
  return d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
};
const euro = (cent: number): string => (cent / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });

// Rubriken in der Reihenfolge der Anzeige
const RUBRIKEN: Array<{ key: keyof Ergebnis; titel: string; icon: string; alle?: (q: string) => string; treffer: (x: any) => Treffer }> = [
  {
    key: "mitglieder", titel: "Mitglieder", icon: "fa-user",
    treffer: (m: Mitglied) => ({ href: `messenger.html?profil=${encodeURIComponent(m.id)}`, icon: "fa-user", avatar: sicherBild(m.avatar_url),
      titel: m.username, unter: m.gsra_id ? `GSRA-ID ${String(m.gsra_id).padStart(6, "0")}` : "Mitglied", markieren: true }),
  },
  {
    key: "nachrichten", titel: "Nachrichten", icon: "fa-comment",
    treffer: (n: Nachricht) => ({
      href: `messenger.html?chat=${encodeURIComponent(n.chat_id)}&msg=${encodeURIComponent(n.id)}`, icon: "fa-comment",
      // Gruppe/Forum: „Max in „GT3 Talk““ · Direktchat: „Max“ bzw. „Du an Max“
      titel: n.chat_title ? `${n.mine ? "Du" : n.sender || "Jemand"} in „${n.chat_title}“`
        : !n.mine ? n.sender || "Jemand" : n.partner && n.partner === n.sender ? "Notizen an mich" : `Du an ${n.partner || "deinen Chatpartner"}`,
      unter: `${n.snippet.length >= 150 ? "… " : ""}${n.snippet}${n.snippet.length >= 150 ? " …" : ""} · ${datum(n.created_at)}`, markieren: true,
    }),
  },
  {
    key: "foren", titel: "Foren und Gruppen", icon: "fa-users",
    treffer: (f: Forum) => ({
      href: f.is_member ? `messenger.html?chat=${encodeURIComponent(f.id)}` : `messenger.html?forum=${encodeURIComponent(f.id)}&titel=${encodeURIComponent(f.title)}`,
      icon: f.is_public ? "fa-bullhorn" : "fa-users", titel: f.title,
      unter: f.is_member ? (f.is_public ? "Forum · du bist Mitglied" : "Gruppe · du bist Mitglied") : "Öffentliches Forum · ansehen und beitreten", markieren: true,
    }),
  },
  {
    key: "setups", titel: "Setups", icon: "fa-sliders", alle: (q) => `setups.html?suche=${encodeURIComponent(q)}`,
    treffer: (s: Setup) => ({ href: `setups.html?suche=${encodeURIComponent(s.car_model || s.track_name || "")}`, icon: s.is_pro ? "fa-crown" : "fa-sliders",
      titel: `${s.car_model || "Setup"}`, unter: [s.simulation, s.track_name, s.setup_type, s.is_pro ? "Pro" : null].filter(Boolean).join(" · "), markieren: true }),
  },
  {
    key: "marktplatz", titel: "Marktplatz", icon: "fa-store",
    treffer: (m: Inserat) => ({ href: `marktplatz.html?inserat=${encodeURIComponent(m.id)}`, icon: "fa-store", avatar: sicherBild(m.image),
      titel: m.title || "Inserat", unter: [m.price != null ? euro(Number(m.price) * 100) : null, m.status === "reserviert" ? "reserviert" : null].filter(Boolean).join(" · "), markieren: true }),
  },
  {
    key: "coaching", titel: "Coaching", icon: "fa-chalkboard-user",
    treffer: (c: Coaching) => ({ href: `coaching.html?coach=${encodeURIComponent(c.coach_id)}`, icon: "fa-chalkboard-user",
      titel: c.title, unter: [c.coach ? `mit ${c.coach}` : null, c.category, c.simulation, euro(c.price_cents)].filter(Boolean).join(" · "), markieren: true }),
  },
  {
    key: "liveries", titel: "Liveries", icon: "fa-palette", alle: (q) => `liveries.html?suche=${encodeURIComponent(q)}`,
    treffer: (l: Livery) => ({ href: `liveries.html?angebot=${encodeURIComponent(l.id)}`, icon: "fa-palette",
      avatar: speicherBild("liveries", l.image ? l.image.replace(/\.(jpe?g|png|webp)$/i, ".vorschau.jpg") : null),
      titel: l.title, unter: [l.painter ? `von ${l.painter}` : null, l.price_from_cents != null ? `ab ${euro(l.price_from_cents)}` : "Preis auf Anfrage"].filter(Boolean).join(" · "), markieren: true }),
  },
  {
    key: "videos", titel: "Videos", icon: "fa-film", alle: (q) => `videos.html?suche=${encodeURIComponent(q)}`,
    treffer: (v: Video) => ({ href: `videos.html?video=${encodeURIComponent(v.id)}`, icon: "fa-film", avatar: speicherBild("videos", v.thumbnail),
      titel: v.title, unter: [v.creator ? `von ${v.creator}` : null, datum(v.created_at)].filter(Boolean).join(" · "), markieren: true }),
  },
  {
    key: "rennen", titel: "Rennen", icon: "fa-flag-checkered",
    treffer: (r: Rennen) => ({ href: "kalender.html", icon: "fa-flag-checkered", titel: r.title || "Rennen",
      unter: [datum(r.event_date), r.simulation, r.track].filter(Boolean).join(" · "), markieren: true }),
  },
];

// Seiten, Einstellungen und Wissen werden direkt hier durchsucht – ohne Datenbank-Abfrage. Auf Englisch zählt auch die Übersetzung
const beides = (s: string): string => { if (sprache() === "de") return s; const x = inSprache(s); return x === s ? s : `${x} ${s}`; };
type Bewertet<T> = { punkte: number; x: T };
const beste = <T>(liste: Bewertet<T>[], n: number): T[] => liste.filter((e) => e.punkte > 0).sort((x, y) => y.punkte - x.punkte).slice(0, n).map((e) => e.x);

function sucheZiele(begriff: string, angemeldet: boolean): Ziel[] {
  return beste(ZIELE.filter((z) => angemeldet || !z.konto).filter((z) => !(angemeldet && z.href === "login.html") && !(z.tat === "sprache" && !(window as unknown as Fenster).gsraSpracheWaehlen))
    .map((z) => ({ punkte: passung(begriff, [beides(z.titel), z.worte, beides(z.unter)]), x: z })), 4);
}
type Fenster = { gsraSpracheWaehlen?: () => void; gsraMitteilungen?: () => void; gsraMeldungen?: { oeffnen: () => unknown }; gsraLesen?: { sammlung: (seite: string) => void }; gsraAnruf?: { einstellungen?: () => unknown }; gsraMessenger?: { context?: () => { userId?: string | null } } };

async function sucheWissen(begriff: string): Promise<WissenTreffer[]> {
  if (begriff.trim().length < 2) return [];
  let daten: WissenDaten;
  try { daten = await ladeWissen(); } catch { return []; }
  const { BEGRIFFE, HILFE } = daten;
  const begriffe = beste(BEGRIFFE.map((b) => ({ punkte: passung(begriff, [`${begriffsName(b)} ${b.begriff} ${b.englisch || ""}`, beides(b.kurz)]),
    x: { id: b.id, art: "begriff" as const, titel: begriffsName(b) + (b.englisch && sprache() === "de" && b.englisch.toLowerCase() !== b.begriff.toLowerCase() ? ` (${b.englisch})` : ""), unter: `Nachschlagewerk · ${b.kurz}` } })), 4);
  const hilfe = beste(HILFE.map((a) => ({ punkte: passung(begriff, [beides(a.frage), beides(a.antwort[0]), a.antwort.slice(1).map(beides).join(" ")]),
    x: { id: a.id, art: "hilfe" as const, titel: a.frage, unter: `Hilfe-Center · ${a.antwort[0]}` } })), 5);
  return [...hilfe, ...begriffe];
}

function markiere(text: string, begriff: string): string {
  const sicher = esc(text);
  const muster = esc(begriff).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return muster ? sicher.replace(new RegExp(muster, "gi"), (m) => `<mark>${m}</mark>`) : sicher;
}

function baueOberflaeche() {
  const knopf = document.createElement("button");
  knopf.type = "button";
  knopf.className = "gsra-search-btn";
  knopf.title = "Suche (Strg+K)";
  knopf.setAttribute("aria-label", "Suche öffnen");
  knopf.innerHTML = '<i class="fa-solid fa-magnifying-glass"></i>';

  const fenster = document.createElement("div");
  fenster.className = "gsra-search";
  fenster.hidden = true;
  fenster.setAttribute("role", "dialog");
  fenster.setAttribute("aria-modal", "true");
  fenster.setAttribute("aria-label", "Suche");
  fenster.innerHTML = `
    <div class="gsra-search-panel">
      <div class="gsra-search-bar">
        <i class="fa-solid fa-magnifying-glass"></i>
        <input type="search" maxlength="60" autocomplete="off" spellcheck="false" aria-label="Suchbegriff"
               placeholder="Suche: Seiten, Einstellungen, Mitglieder, Nachrichten, Setups, Hilfe …">
        <button type="button" class="gsra-search-close" aria-label="Suche schließen"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <div class="gsra-search-results" role="listbox" aria-label="Suchergebnisse"></div>
      <div class="gsra-search-foot">
        <span><kbd>↑</kbd><kbd>↓</kbd> auswählen</span><span><kbd>Enter</kbd> öffnen</span><span><kbd>Esc</kbd> schließen</span>
      </div>
    </div>`;
  document.body.appendChild(fenster);

  // Rechts zu den Werkzeugen der Navigation (auth-nav.js); gibt es die noch nicht, holt auth-nav die Lupe später dorthin
  const header = document.querySelector("header");
  const nav = header?.querySelector("nav");
  const werkzeuge = header?.querySelector(".gsra-nav-tools");
  if (werkzeuge) werkzeuge.prepend(knopf);
  else if (header && nav) header.insertBefore(knopf, nav);
  return { knopf, fenster };
}

function starte() {
  const { knopf, fenster } = baueOberflaeche();
  const eingabe = fenster.querySelector("input") as HTMLInputElement;
  const liste = fenster.querySelector(".gsra-search-results") as HTMLElement;
  let angemeldet = false;
  let anfrage = 0;
  let timer: number | undefined;
  let aktiv = -1;
  let gesucht = ""; // zu diesem Text gehört die Liste

  const items = () => [...liste.querySelectorAll<HTMLAnchorElement>(".gsra-search-item")];
  const setzeAktiv = (i: number) => {
    const alle = items();
    if (!alle.length) return;
    aktiv = (i + alle.length) % alle.length;
    alle.forEach((el, n) => { el.classList.toggle("active", n === aktiv); el.id = `gsraTreffer${n}`; el.setAttribute("aria-selected", String(n === aktiv)); });
    eingabe.setAttribute("aria-activedescendant", alle[aktiv].id);
    alle[aktiv].scrollIntoView({ block: "nearest" });
  };

  const hinweis = () => {
    anfrage++; // eine laufende Suche nach dem alten Text zählt nicht mehr
    liste.classList.remove("loading");
    aktiv = -1;
    liste.innerHTML = `
      <div class="gsra-search-empty">
        <i class="fa-solid fa-magnifying-glass"></i>
        <strong>Durchsuche die ganze GSRA</strong>
        <span>${angemeldet ? "Mitglieder, deine Nachrichten, Foren und Gruppen, Setups, Inserate, Coaches und Rennen." : "Setups und Inserate – melde dich an, um auch Mitglieder, Nachrichten, Foren und Rennen zu finden."}</span>
      </div>`;
  };

  const zeige = (ergebnis: Ergebnis, begriff: string, wissen: WissenTreffer[], nurWissen = false) => {
    aktiv = -1;
    const teile: string[] = [], ziele = sucheZiele(begriff, angemeldet);
    if (ziele.length) {
      teile.push(`<section class="gsra-search-group"><h3><i class="fa-solid fa-compass"></i> Seiten und Einstellungen <span>${ziele.length}</span></h3>`);
      for (const z of ziele) teile.push(`<a class="gsra-search-item" role="option" href="${esc(z.href ?? "#")}"${z.tat ? ` data-tat="${esc(z.tat)}"` : ""}>
          <span class="gsra-search-icon"><i class="fa-solid ${esc(z.icon)}"></i></span>
          <span class="gsra-search-text"><strong>${esc(z.titel)}</strong><small>${esc(z.unter)}</small></span>
          <i class="fa-solid fa-arrow-right gsra-search-go"></i></a>`);
      teile.push("</section>");
    }
    for (const r of RUBRIKEN) {
      const daten = (ergebnis[r.key] || []) as any[];
      if (!daten.length) continue;
      teile.push(`<section class="gsra-search-group"><h3><i class="fa-solid ${r.icon}"></i> ${esc(r.titel)} <span>${daten.length}</span></h3>`);
      for (const d of daten) {
        const t = r.treffer(d);
        const bild = t.avatar ? `<img src="${esc(t.avatar)}" alt="" loading="lazy">` : `<i class="fa-solid ${t.icon}"></i>`;
        teile.push(`<a class="gsra-search-item" role="option" href="${esc(t.href)}">
          <span class="gsra-search-icon">${bild}</span>
          <span class="gsra-search-text"><strong>${t.markieren ? markiere(t.titel, begriff) : esc(t.titel)}</strong><small>${markiere(t.unter, begriff)}</small></span>
          <i class="fa-solid fa-arrow-right gsra-search-go"></i></a>`);
      }
      if (r.alle) teile.push(`<a class="gsra-search-all" href="${esc(r.alle(begriff))}">Alle ${esc(r.titel)} zu „${esc(begriff)}“ <i class="fa-solid fa-angle-right"></i></a>`);
      teile.push("</section>");
    }
    if (wissen.length) {
      teile.push(`<section class="gsra-search-group"><h3><i class="fa-solid fa-book-open"></i> Wissen <span>${wissen.length}</span></h3>`);
      for (const w of wissen) {
        const href = `${w.art === "begriff" ? "nachschlagewerk" : "hilfe"}.html#${encodeURIComponent(w.id)}`;
        teile.push(`<a class="gsra-search-item" role="option" href="${esc(href)}">
          <span class="gsra-search-icon"><i class="fa-solid ${w.art === "begriff" ? "fa-book" : "fa-circle-question"}"></i></span>
          <span class="gsra-search-text"><strong>${sprache() === "de" ? markiere(w.titel, begriff) : esc(w.titel)}</strong><small>${sprache() === "de" ? markiere(w.unter, begriff) : esc(w.unter)}</small></span>
          <i class="fa-solid fa-arrow-right gsra-search-go"></i></a>`);
      }
      teile.push("</section>");
    }
    if (!teile.length) {
      liste.innerHTML = `<div class="gsra-search-empty"><i class="fa-regular fa-face-meh"></i><strong>Keine Treffer für „${esc(begriff)}“</strong>
        <span>${begriff.length < 3 && angemeldet ? "Nachrichten werden ab 3 Zeichen durchsucht." : "Probiere einen anderen Begriff – kleine Tippfehler sind erlaubt."}</span></div>`;
      return;
    }
    if (nurWissen) teile.push('<p class="gsra-search-note"><i class="fa-solid fa-triangle-exclamation"></i> Mitglieder, Nachrichten, Setups und Inserate sind gerade nicht durchsuchbar – gezeigt werden nur Treffer aus dem Wissen.</p>');
    else if (!angemeldet) teile.push('<p class="gsra-search-note"><i class="fa-solid fa-lock"></i> <a href="login.html">Melde dich an</a>, um auch Mitglieder, Nachrichten, Foren und Rennen zu finden.</p>');
    liste.innerHTML = teile.join("");
  };

  const suche = async () => {
    const begriff = eingabe.value.trim().replace(/\s+/g, " ").slice(0, 60);
    if (begriff.length < MIN_ZEICHEN) return hinweis();
    const nr = ++anfrage;
    gesucht = eingabe.value;
    liste.classList.add("loading");
    try {
      const client = (window as any).supabaseClient;
      // Fällt die Datenbank-Suche aus, bleiben die Treffer aus dem Wissen trotzdem sichtbar (sie kommen ohne Server aus)
      const [{ data, error }, wissen] = await Promise.all([
        // GSRA-ID mit Nullen („#000007“, SQL 064): die Datenbank vergleicht die Zahl ohne Nullen
        Promise.resolve(client?.rpc("gsra_search", { _q: /^#?0*\d{1,12}$/.test(begriff) ? String(Number(begriff.replace("#", ""))) : begriff })).then((r) => r ?? { data: null, error: true }, () => ({ data: null, error: true })),
        sucheWissen(begriff),
      ]);
      if (nr !== anfrage) return; // eine neuere Eingabe ist schon unterwegs
      if (error && !wissen.length && !sucheZiele(begriff, angemeldet).length) throw error;
      zeige((error ? {} : data || {}) as Ergebnis, begriff, wissen, Boolean(error));
    } catch {
      if (nr === anfrage) liste.innerHTML = '<div class="gsra-search-empty"><i class="fa-solid fa-triangle-exclamation"></i><strong>Die Suche ist gerade nicht erreichbar</strong><span>Bitte versuche es gleich noch einmal.</span></div>';
    } finally {
      if (nr === anfrage) liste.classList.remove("loading");
    }
  };

  let vorher: Element | null = null;
  const oeffnen = async () => {
    if (!fenster.hidden) return eingabe.focus();
    vorher = document.activeElement;
    try {
      const { data } = await (window as any).supabaseClient?.auth.getSession();
      angemeldet = Boolean(data?.session);
    } catch { angemeldet = false; }
    fenster.hidden = false;
    document.body.classList.add("gsra-search-open");
    if (!eingabe.value.trim()) hinweis(); else suche();
    eingabe.focus();
    eingabe.select();
  };
  const schliessen = () => {
    fenster.hidden = true;
    document.body.classList.remove("gsra-search-open");
    if (vorher instanceof HTMLElement) vorher.focus();
  };

  knopf.addEventListener("click", oeffnen);
  // Die GSRA-App öffnet die Suche aus ihrer eigenen Kopfzeile (in der App ist der Kopf der Webseite ausgeblendet)
  (window as unknown as { gsraSucheOeffnen?: () => void }).gsraSucheOeffnen = oeffnen;
  // Einstellungen, die sich an Ort und Stelle öffnen
  liste.addEventListener("click", (e) => {
    const tat = (e.target as Element).closest<HTMLElement>("[data-tat]")?.dataset.tat, w = window as unknown as Fenster;
    if (!tat) return;
    e.preventDefault();
    schliessen();
    if (tat === "sprache") w.gsraSpracheWaehlen?.(); else if (tat === "mitteilungen") w.gsraMitteilungen?.();
  });
  fenster.querySelector(".gsra-search-close")?.addEventListener("click", schliessen);
  fenster.addEventListener("mousedown", (e) => { if (e.target === fenster) schliessen(); });
  eingabe.addEventListener("input", () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(suche, 220);
  });
  eingabe.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setzeAktiv(aktiv + 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setzeAktiv(aktiv - 1); }
    else if (e.key === "Enter") {
      // Schneller als die Suche getippt: Die Liste gehört noch zum alten Text – erst suchen, dann öffnen
      if (eingabe.value !== gesucht || liste.classList.contains("loading")) {
        e.preventDefault();
        window.clearTimeout(timer);
        void suche().then(() => { const erster = items()[0]; if (erster && !fenster.hidden && eingabe.value === gesucht && !liste.classList.contains("loading")) erster.click(); });
        return;
      }
      const ziel = items()[aktiv] || items()[0];
      if (ziel) { e.preventDefault(); ziel.click(); }
    }
  });
  document.addEventListener("keydown", (e) => {
    const tippt = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); oeffnen(); }
    else if (e.key === "/" && !tippt && fenster.hidden) { e.preventDefault(); oeffnen(); }
  });
  // Vor allen anderen: Escape schließt nur die Suche, nicht auch das Fenster darunter. Tab bleibt in der Suche
  window.addEventListener("keydown", (e) => {
    if (fenster.hidden) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); schliessen(); }
    else if (e.key === "Tab") {
      const ziele = [...fenster.querySelectorAll<HTMLElement>("input, button, a[href]")].filter((z) => z.getClientRects().length), i = ziele.indexOf(document.activeElement as HTMLElement);
      if (i < 0 || (e.shiftKey ? i === 0 : i === ziele.length - 1)) { e.preventDefault(); ziele.at(e.shiftKey ? -1 : 0)?.focus(); }
    }
  }, true);
}

/** Treffer wie „messenger.html?oeffnen=meldungen“: nach dem Laden gleich das Richtige öffnen, sobald die Anmeldung steht */
function gleichOeffnen(): void {
  const u = new URL(location.href), was = u.searchParams.get("oeffnen"), w = window as unknown as Fenster;
  if (was !== "meldungen" && was !== "anrufe" && was !== "termine") return;
  u.searchParams.delete("oeffnen");
  history.replaceState(history.state, "", u);
  const ende = Date.now() + 15_000, uhr = window.setInterval(() => {
    const tun = was === "meldungen" ? w.gsraMeldungen?.oeffnen : was === "termine" ? w.gsraLesen && (() => w.gsraLesen!.sammlung("termine")) : w.gsraAnruf?.einstellungen;
    if (Date.now() > ende) clearInterval(uhr);
    if (!tun || !w.gsraMessenger?.context?.().userId) return;
    clearInterval(uhr);
    void tun();
  }, 250);
}
gleichOeffnen();
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", starte);
else starte();

export {};
