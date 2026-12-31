//! Kleines Fenster unten rechts, wenn jemand anruft (Wunsch 30.12.: „wie als ob ich in Discord angerufen werde“) oder schreibt.
//!
//! * Beim Anruf erscheint es, solange es klingelt und die App nicht selbst vorne ist – auch über einem Spiel im Fenster oder randlos.
//! * Bei einer Nachricht erscheint es sieben Sekunden lang. Ob überhaupt, entscheidet die Oberfläche (anrufleiste.ts): nie auf der
//!   Strecke und nicht, wenn man den Messenger gerade vor sich hat. Ein Anruf geht immer vor.
//! * Es bekommt nie den Fokus und steht nicht in der Taskleiste: Lenkrad und Tastatur bleiben beim Spiel, klicken geht trotzdem.
//! * Es zeigt nur den geprüften Stand aus webbereich.rs und schickt feste Wörter ans Hauptfenster; dort wird angenommen.
//! * Exklusives Vollbild lässt Windows nichts darüber zu. Dann sagt der Renningenieur den Anruf an (anruf-ansage.ts).

use crate::webbereich::{chat_oeffnen, Nachricht};
use serde_json::Value;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, State};

pub const FENSTER: &str = "anruf";
const BREITE: f64 = 380.0;
const HOEHE: f64 = 148.0;
const HOEHE_NACHRICHT: f64 = 92.0;
const NACHRICHT_ZEIGEN: Duration = Duration::from_secs(7);
const RAND: f64 = 16.0;

#[derive(Default)]
pub struct AnrufFenster {
    /// Der Anruf, der gerade klingelt, oder die letzte Nachricht
    stand: Mutex<Option<Value>>,
    /// Zählt die Nachrichten: Nur die letzte räumt das Fenster wieder weg
    nr: AtomicU64,
    /// Öffnen und Schließen nie gleichzeitig (Klingeln und Aufgeben können dicht aufeinander folgen)
    bau: Mutex<()>,
}

fn ist_nachricht(w: &Value) -> bool {
    w.get("art").and_then(Value::as_str) == Some("nachricht")
}

/// Neuer Stand eines Anrufs: Fenster zeigen, auffrischen oder schließen
pub fn melden(app: &AppHandle, klingelt: Option<Value>) {
    let s = app.state::<AnrufFenster>();
    let Ok(mut alt) = s.stand.lock() else { return };
    let vorn = app.get_window("main").is_some_and(|f| f.is_focused().unwrap_or(false));
    // Ist die App vorne, zeigt sie den Anruf selbst (Messenger oder Anrufleiste)
    let anruf = alt.as_ref().is_some_and(|a| !ist_nachricht(a));
    let neu = klingelt.filter(|_| anruf || !vorn);
    // Kein Anruf: Eine Nachricht, die gerade zu sehen ist, bleibt stehen
    if *alt == neu || (neu.is_none() && !anruf) {
        return;
    }
    *alt = neu;
    drop(alt);
    nebenher(app, abgleichen);
}

/// Fenster nie auf dem Weg einer Rückmeldung der Webansicht bauen – das hält unter Windows die Oberfläche an
fn nebenher(app: &AppHandle, tun: impl FnOnce(&AppHandle) + Send + 'static) {
    let app = app.clone();
    let _ = std::thread::Builder::new().name("gsra-anruf".into()).spawn(move || tun(&app));
}

/// Neue Nachricht zeigen. false = nicht gezeigt: Es klingelt gerade, oder der Messenger ist offen und die App vorne
#[tauri::command]
pub fn nachricht_zeigen(app: AppHandle, s: State<'_, AnrufFenster>, nachricht: Nachricht, offen: bool) -> bool {
    let vorn = app.get_window("main").is_some_and(|f| f.is_focused().unwrap_or(false));
    let Some(n) = nachricht.geprueft().filter(|_| !(vorn && offen)) else { return false };
    let Ok(mut wert) = serde_json::to_value(&n) else { return false };
    wert["art"] = "nachricht".into();
    let nr = {
        let Ok(mut alt) = s.stand.lock() else { return false };
        if alt.as_ref().is_some_and(|a| !ist_nachricht(a)) {
            return false;
        }
        *alt = Some(wert);
        s.nr.fetch_add(1, Ordering::SeqCst) + 1
    };
    nebenher(&app, move |app| {
        abgleichen(app);
        std::thread::sleep(NACHRICHT_ZEIGEN);
        if app.state::<AnrufFenster>().nr.load(Ordering::SeqCst) == nr {
            nachricht_weg(app);
        }
    });
    true
}

/// Nachricht ausblenden; klingelt es inzwischen, bleibt das Fenster
fn nachricht_weg(app: &AppHandle) {
    if let Ok(mut s) = app.state::<AnrufFenster>().stand.lock() {
        if !s.as_ref().is_some_and(ist_nachricht) {
            return;
        }
        *s = None;
    }
    abgleichen(app);
}

fn abgleichen(app: &AppHandle) {
    let s = app.state::<AnrufFenster>();
    let _allein = s.bau.lock().unwrap_or_else(|p| p.into_inner());
    let stand = s.stand.lock().map(|x| x.clone()).unwrap_or(None);
    match (stand, app.get_webview_window(FENSTER)) {
        (Some(w), Some(f)) => {
            let _ = stellen(app, &f, hoehe(&w));
            let _ = app.emit_to(FENSTER, "gsra://anruf", w);
        }
        (Some(w), None) => {
            let _ = oeffnen(app, hoehe(&w));
        }
        (None, Some(f)) => {
            let _ = f.destroy();
        }
        (None, None) => {}
    }
}

fn hoehe(w: &Value) -> f64 {
    if ist_nachricht(w) {
        HOEHE_NACHRICHT
    } else {
        HOEHE
    }
}

/// Unten rechts, über der Taskleiste (in Bildpunkten des Bildschirms)
fn lage(flaeche: (i32, i32, u32, u32), faktor: f64, hoehe: f64) -> (i32, i32) {
    let (x, y, b, h) = flaeche;
    let px = |v: f64| (v * faktor).round() as i32;
    (x + (b as i32 - px(BREITE + RAND)).max(0), y + (h as i32 - px(hoehe + RAND)).max(0))
}

fn stellen(app: &AppHandle, f: &tauri::WebviewWindow, hoehe: f64) -> tauri::Result<()> {
    f.set_size(LogicalSize::new(BREITE, hoehe))?;
    if let Some(m) = app.primary_monitor()? {
        let w = m.work_area();
        let (x, y) = lage((w.position.x, w.position.y, w.size.width, w.size.height), m.scale_factor(), hoehe);
        f.set_position(PhysicalPosition::new(x, y))?;
    }
    Ok(())
}

fn oeffnen(app: &AppHandle, hoehe: f64) -> tauri::Result<()> {
    let f = tauri::WebviewWindowBuilder::new(app, FENSTER, tauri::WebviewUrl::App("anruf.html".into()))
        .title("GSRA Anruf")
        .inner_size(BREITE, hoehe)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .focusable(false)
        .focused(false)
        .visible(false) // zeigt sich, sobald die Seite fertig ist (anruf_fenster_bereit)
        .build()?;
    stellen(app, &f, hoehe)
}

/// Das Fenster ist geladen: zeigen und den Stand mitgeben. None = inzwischen ist es vorbei
#[tauri::command]
pub fn anruf_fenster_bereit(app: AppHandle, s: State<'_, AnrufFenster>) -> Option<Value> {
    let stand = s.stand.lock().ok()?.clone()?;
    app.get_webview_window(FENSTER)?.show().ok()?;
    Some(stand)
}

/// Knöpfe im Anruf-Fenster → feste Wörter
fn wort(tat: &str) -> Option<&'static str> {
    ["annehmen", "annehmen-video", "ablehnen", "zeigen"].into_iter().find(|w| *w == tat)
}
#[tauri::command]
pub fn anruf_fenster_wahl(app: AppHandle, s: State<'_, AnrufFenster>, tat: String) -> Result<(), String> {
    // Hinweis auf eine Nachricht: ausblenden oder den Chat öffnen (welchen, weiß die App selbst)
    if tat == "schliessen" || tat == "nachricht" {
        let chat = s.stand.lock().ok().and_then(|w| w.as_ref().filter(|w| ist_nachricht(w)).and_then(|w| w["chat"].as_str().map(str::to_string)));
        nebenher(&app, nachricht_weg);
        if let Some(chat) = chat.filter(|_| tat == "nachricht") {
            chat_oeffnen(&app, &chat);
            return app.emit_to("main", "gsra://anruf-wahl", "zeigen").map_err(|_| "Das hat nicht geklappt.".to_string());
        }
        return Ok(());
    }
    let w = wort(&tat).ok_or_else(|| "Unbekannte Aktion.".to_string())?;
    app.emit_to("main", "gsra://anruf-wahl", w).map_err(|_| "Das hat nicht geklappt.".to_string())
}

/// Hauptfenster nach vorn holen – nur, wenn jemand im Anruf-Fenster darauf geklickt hat
#[tauri::command]
pub fn hauptfenster_zeigen(app: AppHandle) {
    if let Some(f) = app.get_window("main") {
        let _ = f.unminimize();
        let _ = f.show();
        let _ = f.set_focus();
    }
}

/// Hauptfenster zu → auch dieses Fenster zu
pub fn beenden(app: &AppHandle) {
    if let Ok(mut s) = app.state::<AnrufFenster>().stand.lock() {
        *s = None;
    }
    if let Some(f) = app.get_webview_window(FENSTER) {
        let _ = f.destroy();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unten_rechts_ueber_der_taskleiste() {
        assert_eq!(lage((0, 0, 1920, 1032), 1.0, HOEHE), (1920 - 396, 1032 - 164));
        assert_eq!(lage((0, 0, 3840, 2088), 2.0, HOEHE), (3840 - 792, 2088 - 328), "200 % Skalierung");
        assert_eq!(lage((-1920, 40, 1920, 1040), 1.0, HOEHE), (-396, 40 + 1040 - 164), "Bildschirm links daneben, Taskleiste oben");
        assert_eq!(lage((0, 0, 300, 100), 1.0, HOEHE), (0, 0), "winziger Bildschirm");
        let nachricht = serde_json::json!({ "art": "nachricht", "name": "Lena" });
        assert_eq!(lage((0, 0, 1920, 1032), 1.0, hoehe(&nachricht)), (1920 - 396, 1032 - 108), "eine Nachricht braucht weniger Platz");
        assert_eq!(hoehe(&serde_json::json!({ "art": "klingelt" })), HOEHE);
    }

    #[test]
    fn nur_feste_woerter() {
        for w in ["annehmen", "annehmen-video", "ablehnen", "zeigen"] {
            assert_eq!(wort(w), Some(w));
        }
        for w in ["", "auflegen", "stumm", "nachricht", "schliessen", "Annehmen", "annehmen'); alert(1)//"] {
            assert_eq!(wort(w), None, "{w}");
        }
    }
}
