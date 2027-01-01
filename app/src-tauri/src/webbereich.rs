//! Die GSRA-Webseite DIREKT in der App (Wunsch 26.11.: „nicht weiterleiten – alle Funktionen in der App“).
//!
//! Messenger, Kalender, Setups, Marktplatz … laufen als eingebettete Bereiche im Hauptfenster: Jede Seite bekommt
//! eine eigene eingebettete Ansicht („web-messenger“ …), die passgenau über der Inhaltsfläche der App liegt
//! (Lage und Größe meldet die Oberfläche). So bleibt z. B. der Messenger offen, während man zur Telemetrie wechselt.
//!
//! Sicherheit:
//! * Die eingebetteten Seiten haben KEINE App-Rechte: Die Berechtigungen (capabilities/default.json) gelten nur für
//!   den eigenen Inhalt der App; Tauri lehnt Befehle von fremden Adressen ab. Ereignisse der App (Messwerte,
//!   Fahrernamen, Anmelde-Code) gehen nur an das Hauptfenster („main“), nie an die Webseite.
//! * Geladen wird nur, was `ziel()` erlaubt: die GSRA-Webseite (https), zum Bezahlen die Seiten des
//!   Zahlungsdienstleisters (*.stripe.com, die Adresse zeigt die App oben an) und Dateien aus dem GSRA-Speicher.
//!   Alles andere (Videos, fremde Links, E-Mail) öffnet sich im normalen Browser; javascript:, file:, data: … nie.
//! * Neue Fenster entstehen nicht: Erlaubtes öffnet sich im selben Bereich, anderes im normalen Browser.
//! * Seiten nur aus einer festen Liste; der Stint-Planer bekommt Messwerte nur als geprüften Anker (base64url).

use crate::anmeldung::{setup_anker, stint_anker, WEBSEITE};
use crate::{anruffenster, lackablage, setupablage};
use std::sync::Mutex;
use tauri::webview::{DownloadEvent, NewWindowResponse, PageLoadEvent, WebviewBuilder};
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Rect, State, Url, WebviewUrl};
use tauri_plugin_opener::OpenerExt;

const SUPABASE_HOST: &str = "mqqyvpmddaastacldbyy.supabase.co";
/// Höchstens so viele Bereiche bleiben gleichzeitig geöffnet (der Messenger zählt nicht mit und bleibt offen)
const OFFEN_MAX: usize = 4;

/// Seiten, die als Bereich in der App erscheinen (Dateinamen der Webseite)
pub const SEITEN: &[&str] = &[
    "index.html",
    "messenger.html",
    "kalender.html",
    "videos.html",
    "setups.html",
    "stintplaner.html",
    "liveries.html",
    "marktplatz.html",
    "coaching.html",
    "nachschlagewerk.html",
    "hilfe.html",
    "dashboard.html",
    "renningenieur.html",
    "abo.html",
    "login.html",
];

#[derive(Debug, PartialEq, Eq)]
pub enum Ziel {
    /// Bleibt in der App
    Innen,
    /// Öffnet sich im normalen Browser
    Extern,
    /// Wird nie geöffnet
    Gesperrt,
}

fn gsra_host() -> &'static str {
    WEBSEITE.trim_start_matches("https://")
}

/// Wohin gehört diese Adresse?
pub fn ziel(url: &Url) -> Ziel {
    match url.scheme() {
        "https" => {
            let host = url.host_str().unwrap_or("");
            if url.port().is_some() {
                Ziel::Extern
            } else if host == gsra_host() {
                Ziel::Innen
            } else if host == "stripe.com" || host.ends_with(".stripe.com") {
                Ziel::Innen // Bezahlen, Rechnungen, Auszahlungen für Coaches – in der App, Adresse sichtbar
            } else if host == SUPABASE_HOST && url.path().starts_with("/storage/v1/object/") {
                Ziel::Innen // Dateien der GSRA (Anhänge, Setups) – herunterladen statt Browser
            } else {
                Ziel::Extern
            }
        }
        "http" | "mailto" => Ziel::Extern,
        // Downloads, die die Webseite selbst erzeugt (blob:https://gsra-webseite.vercel.app/…)
        "blob" if url.path().starts_with(&format!("{WEBSEITE}/")) => Ziel::Innen,
        "about" if url.as_str() == "about:blank" => Ziel::Innen,
        _ => Ziel::Gesperrt,
    }
}

/// Adresse eines Bereichs (None = nicht in der Liste oder ungültiger Anker)
pub fn adresse(seite: &str, anker: Option<&str>) -> Option<String> {
    if !SEITEN.contains(&seite) {
        return None;
    }
    match anker {
        None => Some(format!("{WEBSEITE}/{seite}")),
        Some(a) if seite == "stintplaner.html" => stint_anker(a).map(|a| format!("{WEBSEITE}/{seite}#{a}")),
        // Setups für Auto und Strecke der letzten Fahrt (23.12.)
        Some(a) if seite == "setups.html" => setup_anker(a).map(|a| format!("{WEBSEITE}/{seite}#{a}")),
        // Begriff im Nachschlagewerk (Wunsch 06.12.: „Untersteuern“ aus der Telemetrie direkt aufschlagen)
        Some(a) if seite == "nachschlagewerk.html" && begriff_anker(a) => Some(format!("{WEBSEITE}/{seite}#{a}")),
        Some(_) => None,
    }
}

/// Kennung eines Begriffs im Nachschlagewerk: nur a–z, 0–9 und Bindestrich, höchstens 40 Zeichen
fn begriff_anker(a: &str) -> bool {
    !a.is_empty() && a.len() <= 40 && a.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// Web-Ansicht der App auf der GSRA-Seite (…/telemetrie/)
fn web_ansicht(url: &Url) -> bool {
    url.scheme() == "https" && url.host_str() == Some(gsra_host()) && url.port().is_none() && matches!(url.path(), "/telemetrie" | "/telemetrie/" | "/telemetrie/index.html")
}

/// „Pole testen“ auf der Abo-Seite (…/telemetrie/?probe=1, 24.12.): Den Dialog dazu zeigt die App. Gestartet wird erst mit
/// dem Knopf darin – ein verschickter Link löst also nichts aus.
fn probe_wunsch(url: &Url) -> bool {
    web_ansicht(url) && url.query() == Some("probe=1")
}

/// Was die App selbst zeigt statt der Webseite (true = erledigt)
fn selbst_zeigen(app: &AppHandle, url: &Url) -> bool {
    if let Some(k) = vergleich_kennung(url) {
        let _ = app.emit_to("main", "gsra://vergleich", k);
        true
    } else if probe_wunsch(url) {
        let _ = app.emit_to("main", "gsra://probe", ());
        true
    } else {
        false
    }
}

/// Geteilter Vergleich (…/telemetrie/?vergleich=<Kennung>): den zeigt die App selbst statt der Web-Ansicht (23.12.)
fn vergleich_kennung(url: &Url) -> Option<String> {
    if !web_ansicht(url) {
        return None;
    }
    let k = url.query_pairs().find(|(n, _)| n == "vergleich")?.1.to_ascii_lowercase();
    ist_kennung(&k).then_some(k)
}

/// Form einer Kennung (UUID, klein geschrieben): Nur so etwas gelangt aus der App in eine Seite
fn ist_kennung(k: &str) -> bool {
    k.len() == 36 && k.char_indices().all(|(i, c)| if matches!(i, 8 | 13 | 18 | 23) { c == '-' } else { matches!(c, '0'..='9' | 'a'..='f') })
}

/// Ordner für die Ablage der Setups (setupablage.rs) und Meldung an die Seite, wo die Datei liegt
fn download_fertig(app: &AppHandle, w: &tauri::Webview, url: &Url, pfad: Option<&std::path::Path>, erfolg: bool) {
    // Lackierung (lackablage.rs): eigene Antwort an die Seite, gerechnet wird neben der Oberfläche
    if let Some(p) = pfad.filter(|p| erfolg && lackablage::am_zwischenplatz(p)) {
        let (app, w, p) = (app.clone(), w.clone(), p.to_path_buf());
        std::thread::spawn(move || {
            let antwort = lackablage::ausfuehren(&app, &p);
            lack_melden(&w, &antwort);
        });
        return;
    }
    let setup = setupablage::erkennen(url).filter(|_| erfolg && pfad.is_some_and(|p| p.parent().is_some_and(|o| o.ends_with("gsra-setups"))));
    let meldung = match (setup, pfad) {
        (Some(s), Some(p)) => setupablage::ablegen(app.path().document_dir().ok().as_deref(), app.path().download_dir().ok().as_deref(), p, &s),
        _ => setupablage::anderer(pfad, erfolg),
    };
    if zeigt_gsra(w) {
        if let Ok(json) = serde_json::to_string(&meldung) {
            let _ = w.eval(format!("window.gsraAppDownload && window.gsraAppDownload({json})"));
        }
    }
}

/// Antwort zur Lackierung an die Seite – nur, solange sie eine GSRA-Seite zeigt
fn lack_melden<T: serde::Serialize>(w: &tauri::Webview, antwort: &T) {
    if zeigt_gsra(w) {
        if let Ok(json) = serde_json::to_string(antwort) {
            let _ = w.eval(format!("window.gsraLackStand=({json}).stand;window.gsraAppLack&&window.gsraAppLack({json})"));
        }
    }
}

/// Stand eines Anrufs im Messenger (29.12.), für die Anrufleiste der App. Die Seite hat keine App-Rechte und kann darum
/// nichts aufrufen: Sie schreibt den Stand in ihren Titel, die App liest ihn, prüft jedes Feld und zeigt ihn als Text.
#[derive(Clone, Debug, Default, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(default)]
struct AnrufStand {
    art: String,
    name: String,
    von: String,
    video: bool,
    leise: bool,
    erst: bool,
    stumm: bool,
    spricht: bool,
    zahl: u8,
    seit: f64,
    /// Klingelton und Lautstärke (0 bis 1) aus den Einstellungen im Messenger
    melodie: String,
    laut: Option<f64>,
}

fn anruf_stand(titel: &str) -> Option<AnrufStand> {
    let json = titel.strip_prefix("gsra-anruf:")?;
    if json.len() > 1_200 {
        return None;
    }
    let mut a: AnrufStand = serde_json::from_str(json).ok()?;
    if !matches!(a.art.as_str(), "klingelt" | "laeuft" | "aus") || !a.seit.is_finite() || a.seit < 0.0 {
        return None;
    }
    for t in [&mut a.name, &mut a.von] {
        *t = t.chars().filter(|c| !c.is_control()).take(80).collect();
    }
    a.melodie = a.melodie.chars().filter(char::is_ascii_lowercase).take(20).collect();
    a.laut = a.laut.filter(|l| (0.0..=1.0).contains(l));
    Some(a)
}

/// Neue Nachricht im Messenger (30.12.), für den Hinweis unten rechts: gleicher Weg und gleiche Prüfung wie beim Anruf
#[derive(Clone, Debug, Default, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(default)]
pub struct Nachricht {
    /// Absender, bei Gruppen der Name der Gruppe
    pub name: String,
    /// Nur bei Gruppen: wer geschrieben hat
    pub von: String,
    pub text: String,
    pub chat: String,
    /// Lautstärke aus den Einstellungen im Messenger (0 bis 1), None = Standard
    pub laut: Option<f64>,
}

impl Nachricht {
    pub fn geprueft(mut self) -> Option<Self> {
        for (t, hoechstens) in [(&mut self.name, 80), (&mut self.von, 80), (&mut self.text, 200)] {
            *t = t.chars().map(|c| if c.is_control() { ' ' } else { c }).take(hoechstens).collect();
        }
        self.laut = self.laut.filter(|l| (0.0..=1.0).contains(l));
        (ist_kennung(&self.chat) && !self.name.trim().is_empty()).then_some(self)
    }
}

fn nachricht_stand(titel: &str) -> Option<Nachricht> {
    let json = titel.strip_prefix("gsra-nachricht:").filter(|j| j.len() <= 2_000)?;
    serde_json::from_str::<Nachricht>(json).ok()?.geprueft()
}

/// Hinweis angeklickt: diesen Chat im Messenger öffnen
pub fn chat_oeffnen(app: &AppHandle, chat: &str) {
    if let Some(w) = app.get_webview("web-messenger").filter(zeigt_gsra).filter(|_| ist_kennung(chat)) {
        let _ = w.eval(format!("window.gsraMessenger && window.gsraMessenger.chatOeffnen('{chat}')"));
    }
}

/// Knöpfe der Anrufleiste → feste Wörter für den Messenger (nichts anderes gelangt in die Seite)
fn anruf_wort(tat: &str) -> Option<&'static str> {
    ["annehmen", "annehmen-video", "ablehnen", "stumm", "auflegen"].into_iter().find(|w| *w == tat)
}

#[tauri::command]
pub async fn anruf_tat(app: AppHandle, tat: String) -> Result<(), String> {
    let wort = anruf_wort(&tat).ok_or_else(|| "Unbekannte Aktion.".to_string())?;
    let w = app.get_webview("web-messenger").filter(zeigt_gsra).ok_or_else(|| "Der Messenger ist nicht geöffnet.".to_string())?;
    w.eval(format!("window.gsraAnruf && window.gsraAnruf.tat('{wort}')")).map_err(|_| "Das hat nicht geklappt.".to_string())
}

/// Messenger unsichtbar bereithalten, damit Anrufe ankommen, auch wenn er noch nicht geöffnet wurde (abschaltbar)
#[tauri::command]
pub async fn messenger_bereithalten(app: AppHandle, bereiche: State<'_, Bereiche>, x: f64, y: f64, breite: f64, hoehe: f64) -> Result<(), String> {
    let flaeche = grenzen(x, y, breite, hoehe)?;
    if app.get_webview("web-messenger").is_some() {
        return Ok(());
    }
    anlegen(&app, &bereiche, "messenger.html", format!("{WEBSEITE}/messenger.html"), flaeche)
}

fn kennung(seite: &str) -> String {
    format!("web-{}", seite.trim_end_matches(".html"))
}

fn grenzen(x: f64, y: f64, breite: f64, hoehe: f64) -> Result<Rect, String> {
    let ok = |v: f64| v.is_finite() && (0.0..=20_000.0).contains(&v);
    if !(ok(x) && ok(y) && ok(breite) && ok(hoehe)) || breite < 50.0 || hoehe < 50.0 {
        return Err("Ungültige Fläche.".into());
    }
    Ok(Rect { position: LogicalPosition::new(x, y).into(), size: LogicalSize::new(breite, hoehe).into() })
}

/// Zuletzt benutzte Bereiche (vorn = zuletzt)
#[derive(Default)]
pub struct Bereiche {
    /// Sprache der App („de“ oder „en“), leer = noch nicht gemeldet
    sprache: Mutex<String>,
    zuletzt: Mutex<Vec<String>>,
    /// Bereich, der gerade sichtbar sein soll (None = Telemetrie oder Dialog)
    aktiv: Mutex<Option<String>>,
    /// Bereiche, deren erste Seite fertig geladen ist – vorher bleiben sie versteckt (kein weißer Bildschirm)
    geladen: Mutex<std::collections::HashSet<String>>,
    /// Farben der App für die Seiten: fertiges, geprüftes Skript und ob der helle Modus gilt
    farben: Mutex<Option<(String, bool)>>,
}

/// Farbwelt und Modus der App (Wunsch 24.12.: „wenn ich Rot wähle, soll die ganze App so sein“)
#[derive(serde::Deserialize)]
pub struct Farben {
    modus: String,
    werte: std::collections::BTreeMap<String, String>,
}

/// Nur Farbnamen („--gsra-blue“) und reine Farbwerte („#c8102e“ oder „200, 16, 46“) – sonst gelangt nichts in die Seite
fn farbwert_ok(w: &str) -> bool {
    let hex = w.strip_prefix('#').is_some_and(|h| h.len() == 6 && h.bytes().all(|b| b.is_ascii_hexdigit()));
    let rgb = {
        let t: Vec<&str> = w.split(", ").collect();
        t.len() == 3 && t.iter().all(|z| !z.is_empty() && z.len() <= 3 && z.bytes().all(|b| b.is_ascii_digit()) && z.parse::<u16>().is_ok_and(|n| n <= 255))
    };
    hex || rgb
}

/// Skript, das die Farben setzt, sobald die Seite entsteht – nur auf der GSRA-Webseite, nie beim Zahlungsdienstleister
fn farben_skript(f: &Farben) -> Option<String> {
    let name_ok = |n: &str| n.len() <= 32 && n.strip_prefix("--").is_some_and(|r| !r.is_empty() && r.bytes().all(|b| b.is_ascii_lowercase() || b == b'-'));
    if !matches!(f.modus.as_str(), "dunkel" | "hell" | "schwarz") || f.werte.len() > 40 || !f.werte.iter().all(|(n, w)| name_ok(n) && farbwert_ok(w)) {
        return None;
    }
    let werte = serde_json::to_string(&f.werte).ok()?;
    Some(format!(
        "(()=>{{if(location.origin!=='{WEBSEITE}')return;const w={werte};const an=()=>{{const h=document.documentElement;if(!h)return false;\
         for(const k of window.gsraFarbNamen||[])if(!(k in w))h.style.removeProperty(k);for(const k in w)h.style.setProperty(k,w[k]);\
         window.gsraFarbNamen=Object.keys(w);h.dataset.modus='{}';return true;}};\
         if(!an())new MutationObserver((_,o)=>{{if(an())o.disconnect();}}).observe(document,{{childList:true}});}})()",
        f.modus
    ))
}

/// Solange gefahren wird, gehört der PC dem Spiel (Fund 01.01.: „30 Bilder je Sekunde, auch nachdem ich die Anzeigen ausgestellt
/// habe“): Jede einmal geöffnete Seite lief versteckt weiter und hielt Speicher der Grafikkarte fest. Jetzt schlafen versteckte
/// Seiten, bis man sie wieder öffnet – ihr Inhalt bleibt, wie er war. Der Messenger bleibt wach, sonst kämen keine Anrufe an.
static RUHE: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Die Simulation hat begonnen (an) oder aufgehört
pub fn ruhen(app: &AppHandle, an: bool) {
    RUHE.store(an, std::sync::atomic::Ordering::Relaxed);
    if !an {
        return;
    }
    let aktiv = app.state::<Bereiche>().aktiv.lock().map(|a| a.clone()).unwrap_or(None);
    for w in web_ansichten(app).into_iter().filter(|w| Some(w.label()) != aktiv.as_deref()) {
        schlafen(&w);
    }
}
/// Eine versteckte Seite anhalten; eine sichtbare lehnt Windows von selbst ab
fn schlafen(w: &tauri::Webview) {
    if !RUHE.load(std::sync::atomic::Ordering::Relaxed) {
        return;
    }
    #[cfg(windows)]
    {
        use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2_19, ICoreWebView2_3, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW};
        use webview2_com::TrySuspendCompletedHandler;
        use windows::core::Interface;
        let messenger = w.label() == "web-messenger";
        let _ = w.with_webview(move |pw| unsafe {
            let Ok(kern) = pw.controller().CoreWebView2() else { return };
            if let Ok(k) = kern.cast::<ICoreWebView2_19>() {
                let _ = k.SetMemoryUsageTargetLevel(COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW);
            }
            if messenger {
                return;
            }
            if let Ok(k) = kern.cast::<ICoreWebView2_3>() {
                let _ = k.TrySuspend(&TrySuspendCompletedHandler::create(Box::new(|_, _| Ok(()))));
            }
        });
    }
}
/// Wieder aufwecken: vor dem Zeigen und vor jedem Auftrag an die Seite (eine schlafende Seite bekäme eine Abmeldung nicht mit)
fn wecken(w: &tauri::Webview) {
    #[cfg(windows)]
    {
        use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2_19, ICoreWebView2_3, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL};
        use windows::core::Interface;
        let _ = w.with_webview(move |pw| unsafe {
            let Ok(kern) = pw.controller().CoreWebView2() else { return };
            if let Ok(k) = kern.cast::<ICoreWebView2_3>() {
                let _ = k.Resume();
            }
            if let Ok(k) = kern.cast::<ICoreWebView2_19>() {
                let _ = k.SetMemoryUsageTargetLevel(COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL);
            }
        });
    }
}

/// Die App meldet ihre Farben: gilt sofort in allen offenen Bereichen und für jede Seite, die danach geladen wird
#[tauri::command]
pub async fn bereiche_farben(app: AppHandle, bereiche: State<'_, Bereiche>, farben: Farben) -> Result<(), String> {
    let skript = farben_skript(&farben).ok_or_else(|| "Ungültige Farben.".to_string())?;
    *bereiche.farben.lock().map_err(|_| "Interner Fehler.".to_string())? = Some((skript.clone(), farben.modus == "hell"));
    for w in web_ansichten(&app).into_iter().filter(zeigt_gsra) {
        wecken(&w);
        let _ = w.eval(&skript);
    }
    Ok(())
}

/// Nur „de“ oder „en“ gelangt in die Seite. Sie merkt sich die Sprache in ihrem eigenen Speicher (src/sprache.ts der Webseite);
/// eine offene Seite lädt dafür einmal neu – außer jemand telefoniert dort gerade, sonst risse der Anruf ab
fn sprach_skript(sprache: &str, neu_laden: bool) -> Option<String> {
    if !matches!(sprache, "de" | "en") {
        return None;
    }
    let danach = if neu_laden { "if(a!=='SPRACHE'&&!document.querySelector('.an-fenster, .an-leiste-klein'))location.reload();" } else { "" };
    Some(format!("(()=>{{if(location.origin!=='{WEBSEITE}')return;try{{const a=localStorage.getItem('gsra.sprache')||'de';localStorage.setItem('gsra.sprache','SPRACHE');{danach}}}catch{{}}}})()").replace("SPRACHE", sprache))
}
#[tauri::command]
pub async fn bereiche_sprache(app: AppHandle, bereiche: State<'_, Bereiche>, sprache: String) -> Result<(), String> {
    let skript = sprach_skript(&sprache, true).ok_or_else(|| "Ungültige Anfrage.".to_string())?;
    *bereiche.sprache.lock().map_err(|_| "Interner Fehler.".to_string())? = sprache;
    for w in web_ansichten(&app).into_iter().filter(zeigt_gsra) {
        wecken(&w);
        let _ = w.eval(&skript);
    }
    Ok(())
}

/// Erst zeigen, wenn die Seite fertig ist UND der Bereich noch gewünscht ist
fn zeigen_wenn_bereit(app: &AppHandle, label: &str) {
    let b = app.state::<Bereiche>();
    let bereit = b.geladen.lock().map(|g| g.contains(label)).unwrap_or(false);
    let gewuenscht = b.aktiv.lock().map(|a| a.as_deref() == Some(label)).unwrap_or(false);
    if let Some(w) = app.get_webview(label) {
        if bereit && gewuenscht {
            let _ = w.show();
            let _ = w.set_focus();
        }
    }
}

#[derive(Clone, serde::Serialize)]
pub struct Ort {
    seite: String,
    host: String,
    gsra: bool,
    laedt: bool,
    /// Keine Verbindung: Die Seite bleibt versteckt, die App zeigt ihre eigene Offline-Ansicht (offline-ansicht.ts)
    fehler: bool,
}

fn ort(seite: &str, u: &Url, laedt: bool) -> Ort {
    Ort { seite: seite.to_string(), host: u.host_str().unwrap_or("").to_string(), gsra: u.scheme() == "https" && u.host_str() == Some(gsra_host()), laedt, fehler: false }
}

/// Liegt es an der Verbindung? Abgebrochenes zählt nicht: Links in den Browser und Downloads enden in WebView2 genauso
/// (OPERATION_CANCELED, CONNECTION_ABORTED). Zahlen aus COREWEBVIEW2_WEB_ERROR_STATUS.
fn verbindungsfehler(status: i32) -> bool {
    // Server nicht erreichbar, Zeit abgelaufen, getrennt (2×), keine Verbindung, Name nicht gefunden, unerwartet
    matches!(status, 6 | 7 | 10 | 11 | 12 | 13 | 16)
}

/// Meldet, wenn eine Seite ohne Verbindung nicht laden konnte, und schaltet die Fehlerseite des Browsers ab (Wunsch 30.12.)
#[cfg(windows)]
fn fehler_hoeren(app: &AppHandle, w: &tauri::Webview, seite: &str) {
    use webview2_com::Microsoft::Web::WebView2::Win32::COREWEBVIEW2_WEB_ERROR_STATUS;
    use webview2_com::NavigationCompletedEventHandler;
    let (app, label, seite) = (app.clone(), w.label().to_string(), seite.to_string());
    let _ = w.with_webview(move |pw| unsafe {
        let Ok(kern) = pw.controller().CoreWebView2() else { return };
        if let Ok(e) = kern.Settings() {
            let _ = e.SetIsBuiltInErrorPageEnabled(false);
        }
        let hoeren = NavigationCompletedEventHandler::create(Box::new(move |_, daten| {
            let Some(daten) = daten else { return Ok(()) };
            let (mut gut, mut status) = (windows::core::BOOL::default(), COREWEBVIEW2_WEB_ERROR_STATUS::default());
            daten.IsSuccess(&mut gut)?;
            daten.WebErrorStatus(&mut status)?;
            if !gut.as_bool() && verbindungsfehler(status.0) {
                laden_gescheitert(&app, &label, &seite);
            }
            Ok(())
        }));
        let mut marke = 0i64;
        let _ = kern.add_NavigationCompleted(&hoeren, &mut marke);
    });
}

fn laden_gescheitert(app: &AppHandle, label: &str, seite: &str) {
    if let Ok(mut g) = app.state::<Bereiche>().geladen.lock() {
        g.remove(label);
    }
    if let Some(w) = app.get_webview(label) {
        let _ = w.hide();
    }
    let _ = app.emit_to("main", "gsra://web", Ort { seite: seite.to_string(), host: String::new(), gsra: false, laedt: false, fehler: true });
}

fn web_ansichten(app: &AppHandle) -> Vec<tauri::Webview> {
    app.webviews().into_values().filter(|w| w.label().starts_with("web-")).collect()
}

/// Legt einen Bereich an (unsichtbar, bis seine erste Seite fertig und er gewünscht ist)
fn anlegen(app: &AppHandle, bereiche: &Bereiche, seite: &str, adresse: String, flaeche: Rect) -> Result<(), String> {
    let url: Url = adresse.parse().map_err(|_| "Ungültige Adresse.".to_string())?;
    let label = kennung(seite);
    let fenster = app.get_window("main").ok_or_else(|| "Hauptfenster fehlt.".to_string())?;
    let a_nav = app.clone();
    let a_neu = app.clone();
    let a_laden = app.clone();
    let a_down = app.clone();
    let l_neu = label.clone();
    let s_laden = seite.to_string();
    let (farb_skript, hell) = bereiche.farben.lock().ok().and_then(|f| f.clone()).unwrap_or_default();
    // Sprache beim ersten Öffnen mitgeben. Danach gilt, was bereiche_sprache in die Seite schreibt (dieses Skript läuft bei jedem Laden)
    let sprach_start = bereiche.sprache.lock().ok().and_then(|s| sprach_skript(&s, false)).map(|s| format!("if(!sessionStorage.getItem('gsra.app-sprache')){{sessionStorage.setItem('gsra.app-sprache','1');{s}}}")).map(|s| format!("try{{{s}}}catch{{}}")).unwrap_or_default();
    let bauplan = WebviewBuilder::new(&label, WebviewUrl::External(url))
        // sagt den GSRA-Seiten, was diese App-Fassung kann („In iRacing laden“, „Pole testen“, Anrufe in der App, Lackierungen ins
        // Spiel legen, in der App bezahlen, Hinweis auf neue Nachrichten); keine Rechte, keine Daten
        .initialization_script("window.gsraAppKann = Object.freeze(['setups','probe','anruf','lack','zahlung','nachricht']);")
        // Farbwelt der App, noch bevor die Seite gezeichnet wird (kein blaues Aufblitzen)
        .initialization_script(farb_skript)
        .initialization_script(sprach_start)
        .on_navigation(move |ziel_url| match ziel(ziel_url) {
            Ziel::Innen => !selbst_zeigen(&a_nav, ziel_url),
            Ziel::Extern => {
                let _ = a_nav.opener().open_url(ziel_url.as_str(), None::<&str>);
                false
            }
            Ziel::Gesperrt => false,
        })
        .on_new_window(move |ziel_url, _merkmale| {
            match ziel(&ziel_url) {
                Ziel::Innen => {
                    if !selbst_zeigen(&a_neu, &ziel_url) {
                        if let Some(w) = a_neu.get_webview(&l_neu) {
                            let _ = w.navigate(ziel_url);
                        }
                    }
                }
                Ziel::Extern => {
                    let _ = a_neu.opener().open_url(ziel_url.as_str(), None::<&str>);
                }
                Ziel::Gesperrt => {}
            }
            NewWindowResponse::Deny
        })
        .on_download(move |w, ereignis| {
            match ereignis {
                // iRacing-Setup: erst an einen Zwischenplatz, danach geprüft in den Ordner des Autos
                DownloadEvent::Requested { url, destination } if setupablage::erkennen(&url).is_some() => {
                    if let Ok(p) = a_down.path().temp_dir().map_err(|_| ()).and_then(|t| setupablage::zwischenplatz(&t).map_err(|_| ())) {
                        *destination = p;
                    }
                }
                // Lackierung, von der Seite fertig gerechnet: nur an den Zwischenplatz, geprüft wird danach
                DownloadEvent::Requested { url, destination } if lackablage::ist_paket(&url, destination) => {
                    match a_down.path().temp_dir().map_err(|_| ()).and_then(|t| lackablage::zwischenplatz(&t).map_err(|_| ())) {
                        Ok(p) => *destination = p,
                        Err(()) => return false,
                    }
                }
                DownloadEvent::Finished { url, path, success } => download_fertig(&a_down, &w, &url, path.as_deref(), success),
                _ => {}
            }
            true
        })
        // Stand des Anrufs für die Anrufleiste – nur vom Messenger und nur, solange er eine GSRA-Seite zeigt
        .on_document_title_changed(|w, titel| {
            if w.label() == "web-messenger" && zeigt_gsra(&w) {
                if let Some(stand) = anruf_stand(&titel) {
                    let app = w.app_handle();
                    // Kleines Fenster unten rechts, solange es klingelt und die App nicht vorne ist (Wunsch 30.12.)
                    anruffenster::melden(app, (stand.art == "klingelt").then(|| serde_json::to_value(&stand).ok()).flatten());
                    if stand.art == "klingelt" {
                        if let Some(f) = app.get_window("main").filter(|f| !f.is_focused().unwrap_or(true)) {
                            let _ = f.request_user_attention(Some(tauri::UserAttentionType::Informational));
                        }
                    }
                    let _ = app.emit_to("main", "gsra://anruf", stand);
                } else if let Some(n) = nachricht_stand(&titel) {
                    // Ob sie gezeigt wird, entscheidet die Oberfläche: Einstellung, auf der Strecke, Messenger schon offen
                    let _ = w.app_handle().emit_to("main", "gsra://nachricht", n);
                }
            }
        })
        .on_page_load(move |w, daten| {
            let fertig = matches!(daten.event(), PageLoadEvent::Finished);
            let ort = ort(&s_laden, daten.url(), !fertig);
            // Farben, die seit dem Anlegen dieses Bereichs geändert wurden
            if ort.gsra {
                if let Some((skript, _)) = a_laden.state::<Bereiche>().farben.lock().ok().and_then(|f| f.clone()) {
                    let _ = w.eval(&skript);
                }
            }
            // Welche Lackierungen liegen schon im Spiel?
            if fertig && ort.gsra && w.label() == "web-liveries" {
                lack_melden(&w, &serde_json::json!({ "art": "stand", "stand": lackablage::stand(&a_laden) }));
            }
            // Neu geladen oder woanders hin: Ein Anruf auf der alten Seite ist damit zu Ende
            if !fertig && w.label() == "web-messenger" {
                anruffenster::melden(&a_laden, None);
                let _ = a_laden.emit_to("main", "gsra://anruf", AnrufStand { art: "aus".into(), ..Default::default() });
            }
            // nur an die App selbst, nie an eingebettete Seiten
            let _ = a_laden.emit_to("main", "gsra://web", ort);
            if fertig {
                if let Ok(mut g) = a_laden.state::<Bereiche>().geladen.lock() {
                    g.insert(w.label().to_string());
                }
                zeigen_wenn_bereit(&a_laden, w.label());
            }
        })
        // Grund in der Farbe der App statt Weiß, solange noch nichts gezeichnet ist
        .background_color(if hell { tauri::window::Color(238, 241, 246, 255) } else { tauri::window::Color(11, 12, 16, 255) });
    let neu = fenster
        .add_child(bauplan, flaeche.position, flaeche.size)
        .map_err(|_| "Die Seite konnte nicht geöffnet werden.".to_string())?;
    #[cfg(windows)]
    fehler_hoeren(app, &neu, seite);
    // Versteckt, bis die erste Seite fertig ist – darunter zeigt die App ihre Ladeanimation
    let _ = neu.hide();
    Ok(())
}

/// Zeigt einen Bereich an der gemeldeten Stelle (legt ihn beim ersten Mal an). War er schon geladen, kommt keine Meldung
/// „gsra://web“ mehr – dann sagt die Antwort, was er zeigt (sonst wartete die App auf eine Meldung und zeigte „Offline“)
#[tauri::command]
pub async fn bereich_zeigen(
    app: AppHandle,
    bereiche: State<'_, Bereiche>,
    seite: String,
    anker: Option<String>,
    x: f64,
    y: f64,
    breite: f64,
    hoehe: f64,
) -> Result<Option<Ort>, String> {
    let adresse = adresse(&seite, anker.as_deref()).ok_or_else(|| "Diese Seite gibt es in der App nicht.".to_string())?;
    let url: Url = adresse.parse().map_err(|_| "Ungültige Adresse.".to_string())?;
    let flaeche = grenzen(x, y, breite, hoehe)?;
    let label = kennung(&seite);

    for w in web_ansichten(&app) {
        if w.label() != label {
            let _ = w.hide();
            schlafen(&w);
        }
    }
    *bereiche.aktiv.lock().map_err(|_| "Interner Fehler.".to_string())? = Some(label.clone());
    let mut schon_da = None;
    if let Some(w) = app.get_webview(&label) {
        wecken(&w);
        if bereiche.geladen.lock().map(|g| g.contains(&label)).unwrap_or(false) {
            schon_da = w.url().ok().map(|u| ort(&seite, &u, false));
        }
        w.set_bounds(flaeche).map_err(|_| "Die Seite konnte nicht angezeigt werden.".to_string())?;
        if anker.is_some() {
            w.navigate(url).map_err(|_| "Die Seite konnte nicht geöffnet werden.".to_string())?;
        }
        zeigen_wenn_bereit(&app, &label);
    } else {
        anlegen(&app, &bereiche, &seite, adresse, flaeche)?;
        zeigen_wenn_bereit(&app, &label);
    }

    // Zuletzt benutzt nach vorn; zu viele offene Bereiche schließen (Messenger bleibt)
    let zu_schliessen: Vec<String> = {
        let mut liste = bereiche.zuletzt.lock().map_err(|_| "Interner Fehler.".to_string())?;
        liste.retain(|l| l != &label);
        liste.insert(0, label.clone());
        let mut weg = Vec::new();
        while liste.iter().filter(|l| l.as_str() != "web-messenger").count() > OFFEN_MAX {
            if let Some(pos) = liste.iter().rposition(|l| l.as_str() != "web-messenger" && l != &label) {
                weg.push(liste.remove(pos));
            } else {
                break;
            }
        }
        weg
    };
    for l in zu_schliessen {
        if let Ok(mut g) = bereiche.geladen.lock() {
            g.remove(&l);
        }
        if let Some(w) = app.get_webview(&l) {
            let _ = w.close();
        }
    }
    Ok(schon_da)
}

/// Neue Lage/Größe der Inhaltsfläche (Fenster verändert)
#[tauri::command]
pub async fn bereich_flaeche(app: AppHandle, x: f64, y: f64, breite: f64, hoehe: f64) -> Result<(), String> {
    let flaeche = grenzen(x, y, breite, hoehe)?;
    for w in web_ansichten(&app) {
        let _ = w.set_bounds(flaeche);
    }
    Ok(())
}

/// Loch für ein Menü der App (Konto oben rechts), in CSS-Pixeln relativ zur Inhaltsfläche.
/// Wunsch 05.12.: „Die Karte soll einfach im Vordergrund sein, die Seite bleibt genauso.“ Eine eingebettete Seite liegt
/// technisch immer über der App – statt sie zu verschieben, bekommt sie genau dort ein Loch in Form der Karte, durch
/// das die App ihr Menü zeigt. Lage, Größe und Inhalt der Seite bleiben unverändert.
#[derive(serde::Deserialize)]
pub struct Loch {
    x: f64,
    y: f64,
    breite: f64,
    hoehe: f64,
    radius: f64,
}

fn loch_pruefen(l: &Loch) -> Result<(), String> {
    let lage = |v: f64| v.is_finite() && (-20_000.0..=20_000.0).contains(&v);
    let mass = |v: f64| v.is_finite() && (1.0..=4_000.0).contains(&v);
    if lage(l.x) && lage(l.y) && mass(l.breite) && mass(l.hoehe) && l.radius.is_finite() && (0.0..=64.0).contains(&l.radius) {
        Ok(())
    } else {
        Err("Ungültiger Ausschnitt.".into())
    }
}

/// Loch in physischen Pixeln: [links, oben, rechts, unten, Eckendurchmesser]
fn loch_pixel(l: &Loch, faktor: f64) -> [i32; 5] {
    let p = |v: f64| (v * faktor).round() as i32;
    [p(l.x), p(l.y), p(l.x + l.breite), p(l.y + l.hoehe), p(l.radius * 2.0)]
}

/// Menü-Loch setzen (Some) oder schließen (None). Antwort false = geht auf diesem System nicht, die App rückt dann
/// ersatzweise die Seite nach unten.
#[tauri::command]
pub async fn bereich_loch(app: AppHandle, loch: Option<Loch>) -> Result<bool, String> {
    if let Some(l) = &loch {
        loch_pruefen(l)?;
    }
    #[cfg(windows)]
    {
        for w in web_ansichten(&app) {
            let faktor = w.window().scale_factor().unwrap_or(1.0);
            let px = loch.as_ref().map(|l| loch_pixel(l, faktor));
            let _ = w.with_webview(move |pw| {
                let mut hwnd = windows::Win32::Foundation::HWND::default();
                // Das Trägerfenster der Seite (ein Kindfenster des Hauptfensters)
                if unsafe { pw.controller().ParentWindow(&mut hwnd) }.is_ok() {
                    loch_setzen(hwnd, px);
                }
            });
        }
        Ok(true)
    }
    #[cfg(not(windows))]
    {
        let _ = (app, loch);
        Ok(false)
    }
}

#[cfg(windows)]
fn loch_setzen(hwnd: windows::Win32::Foundation::HWND, px: Option<[i32; 5]>) {
    use windows::Win32::Foundation::RECT;
    use windows::Win32::Graphics::Gdi::{CombineRgn, CreateRectRgn, CreateRoundRectRgn, DeleteObject, SetWindowRgn, RGN_DIFF};
    use windows::Win32::UI::WindowsAndMessaging::GetClientRect;
    if hwnd.is_invalid() {
        return;
    }
    unsafe {
        match px {
            None => {
                SetWindowRgn(hwnd, None, true);
            }
            Some([x0, y0, x1, y1, d]) => {
                let mut r = RECT::default();
                if GetClientRect(hwnd, &mut r).is_err() {
                    return;
                }
                let ganz = CreateRectRgn(0, 0, r.right.max(1), r.bottom.max(1));
                let karte = CreateRoundRectRgn(x0, y0, x1 + 1, y1 + 1, d, d);
                CombineRgn(Some(ganz), Some(ganz), Some(karte), RGN_DIFF);
                let _ = DeleteObject(karte.into());
                // Gesetzt gehört die Fläche dem System – nur bei Fehlschlag selbst freigeben
                if SetWindowRgn(hwnd, Some(ganz), true) == 0 {
                    let _ = DeleteObject(ganz.into());
                }
            }
        }
    }
}

/// Alle Bereiche ausblenden (Telemetrie, Dialoge der App)
#[tauri::command]
pub async fn bereich_verbergen(app: AppHandle, bereiche: State<'_, Bereiche>) -> Result<(), String> {
    if let Ok(mut a) = bereiche.aktiv.lock() {
        *a = None;
    }
    for w in web_ansichten(&app) {
        let _ = w.hide();
        schlafen(&w);
    }
    Ok(())
}

/// Prüft den einmaligen Anmelde-Schlüssel (nur Hex-Zeichen, feste Länge wie bei Supabase) – nichts anderes gelangt
/// als Text in die Seite
pub fn schluessel_ok(s: &str) -> bool {
    (20..=128).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_hexdigit())
}

/// Zeigt der Bereich gerade eine GSRA-Seite? (nie an den Zahlungsdienstleister oder fremde Seiten weitergeben)
fn zeigt_gsra(w: &tauri::Webview) -> bool {
    w.url().map(|u| u.scheme() == "https" && u.host_str() == Some(gsra_host())).unwrap_or(false)
}

/// Eine Anmeldung für alles (Wunsch 02.12.): Die App gibt den Webseiten-Bereichen einen einmaligen Anmelde-Schlüssel
/// für das eigene Konto (geholt bei der Server-Funktion „app-anmelden“). Nur ein Bereich löst ihn ein (der Schlüssel
/// gilt einmal); die übrigen Bereiche laden kurz danach neu und sind über den gemeinsamen Speicher mit angemeldet.
#[tauri::command]
pub async fn bereiche_anmelden(app: AppHandle, bereiche: State<'_, Bereiche>, schluessel: String) -> Result<(), String> {
    if !schluessel_ok(&schluessel) {
        return Err("Ungültiger Schlüssel.".into());
    }
    let aktiv = bereiche.aktiv.lock().map(|a| a.clone()).unwrap_or(None);
    let mut gsra: Vec<tauri::Webview> = web_ansichten(&app).into_iter().filter(zeigt_gsra).collect();
    if gsra.is_empty() {
        return Err("Kein Webseiten-Bereich offen.".into());
    }
    // zuerst der sichtbare Bereich
    gsra.sort_by_key(|w| if Some(w.label().to_string()) == aktiv { 0 } else { 1 });
    let ziel = gsra.remove(0);
    wecken(&ziel);
    gsra.iter().for_each(wecken);
    let aufruf = format!("window.gsraAppAnmeldung && window.gsraAppAnmeldung(\"{schluessel}\")");
    ziel.eval(&aufruf).map_err(|_| "Die Anmeldung konnte nicht übergeben werden.".to_string())?;
    let andere: Vec<String> = gsra.iter().map(|w| w.label().to_string()).collect();
    if !andere.is_empty() {
        let a = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_secs(4));
            for l in andere {
                if let Some(w) = a.get_webview(&l) {
                    if zeigt_gsra(&w) {
                        let _ = w.reload();
                    }
                }
            }
        });
    }
    Ok(())
}

/// Abmelden in der App meldet auch die Webseiten-Bereiche ab (nur auf diesem PC)
#[tauri::command]
pub async fn bereiche_abmelden(app: AppHandle) -> Result<(), String> {
    for w in web_ansichten(&app).into_iter().filter(zeigt_gsra) {
        wecken(&w);
        let _ = w.eval("window.gsraAppAbmeldung && window.gsraAppAbmeldung()");
    }
    Ok(())
}

/// Zurück, vor, neu laden, zur Startseite des Bereichs
#[tauri::command]
pub async fn bereich_aktion(app: AppHandle, seite: String, aktion: String) -> Result<(), String> {
    let start = adresse(&seite, None).ok_or_else(|| "Diese Seite gibt es in der App nicht.".to_string())?;
    let w = app.get_webview(&kennung(&seite)).ok_or_else(|| "Die Seite ist nicht geöffnet.".to_string())?;
    let ergebnis = match aktion.as_str() {
        "zurueck" => w.eval("history.back()"),
        "vor" => w.eval("history.forward()"),
        "neu" => w.reload(),
        // Suche der Webseite öffnen (fester Aufruf, keine Daten von außen)
        "suche" => w.eval("window.gsraSucheOeffnen && window.gsraSucheOeffnen()"),
        "anfang" => w.navigate(start.parse().map_err(|_| "Ungültige Adresse.".to_string())?),
        _ => return Err("Unbekannte Aktion.".into()),
    };
    ergebnis.map_err(|_| "Das hat nicht geklappt.".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn u(s: &str) -> Url {
        s.parse().unwrap()
    }

    #[test]
    fn nur_seiten_aus_der_liste() {
        assert_eq!(adresse("messenger.html", None).as_deref(), Some("https://gsra-webseite.vercel.app/messenger.html"));
        assert_eq!(adresse("admin.html", None), None, "Admin-Bereich nicht über die App");
        assert_eq!(adresse("../etc/passwd", None), None);
        assert_eq!(adresse("https://boese.example", None), None);
        assert_eq!(adresse("messenger.html?x=1", None), None);
    }

    #[test]
    fn anker_nur_fuer_den_stint_planer_und_nur_geprueft() {
        let gut = "messwerte=AbCdEfGh_-12";
        assert_eq!(
            adresse("stintplaner.html", Some(gut)).as_deref(),
            Some("https://gsra-webseite.vercel.app/stintplaner.html#messwerte=AbCdEfGh_-12")
        );
        assert_eq!(adresse("messenger.html", Some(gut)), None);
        assert_eq!(adresse("stintplaner.html", Some("messwerte=<script>")), None);
        assert_eq!(adresse("stintplaner.html", Some("x=AbCdEfGh")), None);
    }

    #[test]
    fn setups_fuer_auto_und_strecke() {
        assert_eq!(
            adresse("setups.html", Some("fuer=eyJ2IjoxfQ_-")).as_deref(),
            Some("https://gsra-webseite.vercel.app/setups.html#fuer=eyJ2IjoxfQ_-")
        );
        assert_eq!(adresse("setups.html", Some("fuer=<script>")), None);
        assert_eq!(adresse("setups.html", Some("messwerte=AbCdEfGh")), None);
        assert_eq!(adresse("setups.html", Some(&format!("fuer={}", "a".repeat(601)))), None);
        assert_eq!(adresse("stintplaner.html", Some("fuer=AbCdEfGh")), None);
    }

    #[test]
    fn nachschlagewerk_mit_begriff() {
        assert_eq!(
            adresse("nachschlagewerk.html", Some("power-oversteer")).as_deref(),
            Some("https://gsra-webseite.vercel.app/nachschlagewerk.html#power-oversteer")
        );
        assert_eq!(adresse("nachschlagewerk.html", Some("Untersteuern")), None, "nur Kleinbuchstaben");
        assert_eq!(adresse("nachschlagewerk.html", Some("a\"><script>")), None);
        assert_eq!(adresse("nachschlagewerk.html", Some("")), None);
        assert_eq!(adresse("nachschlagewerk.html", Some(&"a".repeat(41))), None);
        assert_eq!(adresse("messenger.html", Some("untersteuern")), None, "Anker nur für Stint-Planer und Nachschlagewerk");
    }

    #[test]
    fn was_in_der_app_bleibt() {
        assert_eq!(ziel(&u("https://gsra-webseite.vercel.app/messenger.html")), Ziel::Innen);
        assert_eq!(ziel(&u("https://checkout.stripe.com/c/pay/cs_test_123")), Ziel::Innen);
        assert_eq!(ziel(&u("https://billing.stripe.com/p/session/x")), Ziel::Innen);
        assert_eq!(ziel(&u("https://mqqyvpmddaastacldbyy.supabase.co/storage/v1/object/public/setups/a.sto")), Ziel::Innen);
        assert_eq!(ziel(&u("blob:https://gsra-webseite.vercel.app/1234-5678")), Ziel::Innen);
    }

    #[test]
    fn geteilter_vergleich_oeffnet_in_der_app() {
        let k = "0b9c7a52-1111-4222-8333-944445555666";
        assert_eq!(vergleich_kennung(&u(&format!("https://gsra-webseite.vercel.app/telemetrie/?vergleich={}", k.to_uppercase()))).as_deref(), Some(k));
        for a in [
            "https://gsra-webseite.vercel.app/telemetrie/".to_string(),
            "https://gsra-webseite.vercel.app/telemetrie/?vergleich=<script>".to_string(),
            format!("https://gsra-webseite.vercel.app/messenger.html?vergleich={k}"),
            format!("https://boese.example/telemetrie/?vergleich={k}"),
            format!("https://gsra-webseite.vercel.app/telemetrie/?vergleich={k}0"),
        ] {
            assert_eq!(vergleich_kennung(&u(&a)), None, "{a}");
        }
    }

    #[test]
    fn pole_testen_oeffnet_den_dialog_der_app() {
        assert!(probe_wunsch(&u("https://gsra-webseite.vercel.app/telemetrie/?probe=1")));
        for a in [
            "https://gsra-webseite.vercel.app/telemetrie/",
            "https://gsra-webseite.vercel.app/telemetrie/?probe=2",
            "https://gsra-webseite.vercel.app/telemetrie/?probe=1&geraet=x",
            "https://gsra-webseite.vercel.app/abo.html?probe=1",
            "https://boese.example/telemetrie/?probe=1",
            "http://gsra-webseite.vercel.app/telemetrie/?probe=1",
        ] {
            assert!(!probe_wunsch(&u(a)), "{a}");
        }
    }

    #[test]
    fn was_in_den_browser_geht() {
        assert_eq!(ziel(&u("https://www.youtube.com/watch?v=x")), Ziel::Extern);
        assert_eq!(ziel(&u("http://gsra-webseite.vercel.app/")), Ziel::Extern, "nur https bleibt");
        assert_eq!(ziel(&u("https://gsra-webseite.vercel.app.boese.example/")), Ziel::Extern, "keine ähnlichen Namen");
        assert_eq!(ziel(&u("https://boese-stripe.com/")), Ziel::Extern, "kein ähnlicher Zahlungsname");
        assert_eq!(ziel(&u("https://stripe.com.boese.example/")), Ziel::Extern);
        assert_eq!(ziel(&u("https://gsra-webseite.vercel.app:8443/")), Ziel::Extern, "kein fremder Port");
        assert_eq!(ziel(&u("https://mqqyvpmddaastacldbyy.supabase.co/auth/v1/verify?token=x")), Ziel::Extern);
        assert_eq!(ziel(&u("https://andere.supabase.co/storage/v1/object/public/x")), Ziel::Extern);
        assert_eq!(ziel(&u("mailto:info@example.com")), Ziel::Extern);
    }

    #[test]
    fn was_nie_geoeffnet_wird() {
        assert_eq!(ziel(&u("javascript:alert(1)")), Ziel::Gesperrt);
        assert_eq!(ziel(&u("file:///C:/Windows/")), Ziel::Gesperrt);
        assert_eq!(ziel(&u("data:text/html,<script>alert(1)</script>")), Ziel::Gesperrt);
        assert_eq!(ziel(&u("blob:https://boese.example/1234")), Ziel::Gesperrt);
        assert_eq!(ziel(&u("ms-settings:privacy")), Ziel::Gesperrt);
    }

    #[test]
    fn farben_nur_geprueft_in_die_seite() {
        let f = |modus: &str, n: &str, w: &str| Farben { modus: modus.into(), werte: [(n.to_string(), w.to_string())].into() };
        let gut = farben_skript(&f("hell", "--gsra-blue", "#c8102e")).unwrap();
        assert!(gut.contains("https://gsra-webseite.vercel.app") && gut.contains("\"--gsra-blue\":\"#c8102e\"") && gut.contains("dataset.modus='hell'"));
        assert!(sprach_skript("en", true).is_some_and(|s| s.contains("'gsra.sprache','en'") && s.contains("a!=='en'") && s.contains(WEBSEITE)));
        assert!(sprach_skript("de", false).is_some_and(|s| !s.contains("reload")));
        for s in ["", "EN", "en'", "');alert(1)//"] {
            assert!(sprach_skript(s, true).is_none(), "{s}");
        }
        assert!(farben_skript(&f("dunkel", "--gsra-blue-rgb", "200, 16, 46")).is_some());
        assert!(farben_skript(&Farben { modus: "schwarz".into(), werte: Default::default() }).is_some(), "GSRA-Farben: nichts zu setzen");
        for (m, n, w) in [
            ("bunt", "--gsra-blue", "#c8102e"),
            ("hell", "gsra-blue", "#c8102e"),
            ("hell", "--x\"]);alert(1);//", "#c8102e"),
            ("hell", "--gsra-blue", "red"),
            ("hell", "--gsra-blue", "url(https://boese.example)"),
            ("hell", "--gsra-blue", "#c8102e;color:red"),
            ("hell", "--gsra-blue-rgb", "300, 0, 0"),
            ("hell", "--gsra-blue-rgb", "1, 2"),
        ] {
            assert!(farben_skript(&f(m, n, w)).is_none(), "{m} {n} {w}");
        }
    }

    #[test]
    fn anmelde_schluessel_nur_hex() {
        assert!(schluessel_ok(&"a1".repeat(28)));
        assert!(!schluessel_ok("abc"), "zu kurz");
        assert!(!schluessel_ok(&"a".repeat(200)), "zu lang");
        assert!(!schluessel_ok(&format!("{}\");alert(1);//", "a".repeat(30))), "kein Code in die Seite");
        assert!(!schluessel_ok(&"g".repeat(40)), "nur Hex");
    }

    #[test]
    fn flaeche_wird_geprueft() {
        assert!(grenzen(240.0, 64.0, 1000.0, 700.0).is_ok());
        assert!(grenzen(f64::NAN, 0.0, 100.0, 100.0).is_err());
        assert!(grenzen(-5.0, 0.0, 100.0, 100.0).is_err());
        assert!(grenzen(0.0, 0.0, 10.0, 100.0).is_err());
        assert!(grenzen(0.0, 0.0, 1e9, 100.0).is_err());
    }

    #[test]
    fn offline_nur_bei_fehlender_verbindung() {
        for s in [6, 7, 10, 11, 12, 13, 16] {
            assert!(verbindungsfehler(s), "{s}");
        }
        // unbekannt, Zertifikate, Download oder Link in den Browser, abgebrochen, Umleitung, Anmeldung
        for s in [0, 1, 2, 3, 4, 5, 8, 9, 14, 15, 17, 18, -1] {
            assert!(!verbindungsfehler(s), "{s}");
        }
        #[cfg(windows)]
        {
            use webview2_com::Microsoft::Web::WebView2::Win32 as w;
            assert_eq!([w::COREWEBVIEW2_WEB_ERROR_STATUS_SERVER_UNREACHABLE.0, w::COREWEBVIEW2_WEB_ERROR_STATUS_TIMEOUT.0, w::COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_RESET.0,
                w::COREWEBVIEW2_WEB_ERROR_STATUS_DISCONNECTED.0, w::COREWEBVIEW2_WEB_ERROR_STATUS_CANNOT_CONNECT.0, w::COREWEBVIEW2_WEB_ERROR_STATUS_HOST_NAME_NOT_RESOLVED.0,
                w::COREWEBVIEW2_WEB_ERROR_STATUS_UNEXPECTED_ERROR.0], [6, 7, 10, 11, 12, 13, 16]);
            assert_eq!([w::COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_ABORTED.0, w::COREWEBVIEW2_WEB_ERROR_STATUS_OPERATION_CANCELED.0], [9, 14]);
        }
    }

    #[test]
    fn anruf_stand_nur_geprueft() {
        let a = anruf_stand(r#"gsra-anruf:{"art":"klingelt","name":"Lena <img src=x onerror=alert(1)>","video":true,"zahl":2}"#).unwrap();
        assert!(a.art == "klingelt" && a.video && !a.stumm && a.name.starts_with("Lena <img"), "Text bleibt Text, die Leiste zeigt ihn mit textContent");
        assert_eq!(anruf_stand(r#"gsra-anruf:{"art":"aus"}"#), Some(AnrufStand { art: "aus".into(), ..Default::default() }));
        let lang = anruf_stand(&format!(r#"gsra-anruf:{{"art":"laeuft","name":"{}\n","seit":1798577978796}}"#, "ä".repeat(200))).unwrap();
        assert_eq!(lang.name.chars().count(), 80, "gekürzt, ohne Steuerzeichen");
        let ton = |json: &str| anruf_stand(&format!("gsra-anruf:{json}")).map(|a| (a.melodie, a.laut));
        assert_eq!(ton(r#"{"art":"klingelt","melodie":"ampel","laut":0.5}"#), Some(("ampel".into(), Some(0.5))));
        assert_eq!(ton(r#"{"art":"klingelt","melodie":"../<b>x","laut":7}"#), Some(("bx".into(), None)));
        assert_eq!(ton(r#"{"art":"klingelt","laut":null}"#), Some((String::new(), None)));
        for t in [
            "Messenger – GSRA",
            "gsra-anruf:",
            "gsra-anruf:[]",
            r#"gsra-anruf:{"art":"boese"}"#,
            r#"gsra-anruf:{"art":"laeuft","seit":-1}"#,
            r#"gsra-anruf:{"art":"laeuft","zahl":999}"#,
            r#"gsra-anruf:{"art":"laeuft","name":7}"#,
            r#" gsra-anruf:{"art":"aus"}"#,
        ] {
            assert_eq!(anruf_stand(t), None, "{t}");
        }
        assert_eq!(anruf_stand(&format!(r#"gsra-anruf:{{"art":"aus","name":"{}"}}"#, "a".repeat(2_000))), None, "zu lang");
    }

    #[test]
    fn nachricht_nur_geprueft() {
        let chat = "0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0";
        let titel = |json: String| nachricht_stand(&format!("gsra-nachricht:{json}"));
        let n = titel(format!(r#"{{"nr":3,"name":"Endurance Team","von":"Lena","text":"<img src=x onerror=alert(1)>\nzweite Zeile","chat":"{chat}","laut":0.5}}"#)).unwrap();
        assert_eq!((n.name.as_str(), n.von.as_str(), n.laut), ("Endurance Team", "Lena", Some(0.5)));
        assert_eq!(n.text, "<img src=x onerror=alert(1)> zweite Zeile", "Text bleibt Text, ohne Steuerzeichen");
        let lang = titel(format!(r#"{{"name":"{}","text":"{}","chat":"{chat}","laut":7}}"#, "ä".repeat(90), "x".repeat(900))).unwrap();
        assert_eq!((lang.name.chars().count(), lang.text.len(), lang.laut), (80, 200, None));
        for json in [
            String::new(),
            "[]".into(),
            r#"{"name":"Lena","text":"Hi"}"#.into(),
            format!(r#"{{"name":" ","text":"Hi","chat":"{chat}"}}"#),
            format!(r#"{{"name":7,"text":"Hi","chat":"{chat}"}}"#),
            r#"{"name":"Lena","text":"Hi","chat":"x'); alert(1); //0000-0000-000000000000"}"#.into(),
            format!(r#"{{"name":"Lena","text":"{}","chat":"{chat}"}}"#, "a".repeat(2_000)),
        ] {
            assert_eq!(titel(json.clone()), None, "{json}");
        }
        assert_eq!(nachricht_stand(&format!(r#" gsra-nachricht:{{"name":"Lena","chat":"{chat}"}}"#)), None);
        assert!(ist_kennung(chat) && !ist_kennung(&chat.to_uppercase()) && !ist_kennung(&chat.replace('-', "0")));
    }

    #[test]
    fn anruf_nur_mit_festen_woertern() {
        for w in ["annehmen", "annehmen-video", "ablehnen", "stumm", "auflegen"] {
            assert_eq!(anruf_wort(w), Some(w));
        }
        for w in ["", "Annehmen", "annehmen')", "x'); alert(1); //", "beitreten"] {
            assert_eq!(anruf_wort(w), None, "{w}");
        }
    }

    #[test]
    fn menue_loch_wird_geprueft_und_umgerechnet() {
        let l = |x: f64, y: f64, b: f64, h: f64, r: f64| Loch { x, y, breite: b, hoehe: h, radius: r };
        assert!(loch_pruefen(&l(700.0, -40.0, 250.0, 180.0, 12.0)).is_ok(), "Menü darf oben über die Seite hinausragen");
        assert!(loch_pruefen(&l(f64::NAN, 0.0, 250.0, 180.0, 12.0)).is_err());
        assert!(loch_pruefen(&l(0.0, 0.0, 0.0, 180.0, 12.0)).is_err(), "leeres Loch");
        assert!(loch_pruefen(&l(0.0, 0.0, 1e7, 180.0, 12.0)).is_err(), "riesiges Loch");
        assert!(loch_pruefen(&l(0.0, 0.0, 250.0, 180.0, 500.0)).is_err(), "unsinnige Ecken");
        assert!(loch_pruefen(&l(0.0, 0.0, 250.0, 180.0, f64::INFINITY)).is_err());
        // 150 % Bildschirmskalierung: CSS-Pixel → echte Pixel, Ecken als Durchmesser
        assert_eq!(loch_pixel(&l(700.0, 10.0, 250.0, 180.0, 12.0), 1.5), [1050, 15, 1425, 285, 36]);
    }
}
