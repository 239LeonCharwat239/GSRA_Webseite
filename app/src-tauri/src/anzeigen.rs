//! Anzeigen über dem Spiel (Wunsch 24.12.): ein durchsichtiges Fenster genau über iRacing.
//!
//! * Klicks gehen hindurch, das Fenster bekommt nie den Fokus und steht nicht in der Taskleiste.
//! * Es liegt genau auf dem Bild der Simulation – ein Bildschirm, drei Bildschirme oder Fensterbetrieb.
//! * Es ist nur da, wenn es eingeschaltet ist und iRacing läuft (oder kurz zum Ausprobieren), und verschwindet, sobald ein
//!   anderes Programm vor der Simulation liegt.
//! * Es greift nicht in iRacing ein: kein Einblenden in den Prozess, kein Lesen seines Bildes – nur Lage und Größe des Fensters.
//! * Verschieben direkt im Spiel (Wunsch 29.12.): Auf Knopf, Zuruf oder Strg+Umschalt+G nimmt es Klicks an, bis „Fertig“ kommt.
//! * In der VR-Brille zeigt vr.rs genau dieses Fenster.
//! * Exklusives Vollbild lässt Windows nichts darüber zu; das wird erkannt, angesagt und in der App erklärt (anzeigen-seite.ts).
//! * Liegt es richtig, fasst die App es nicht mehr an (Fund 01.01.): Jedes erneute Auflegen kann ein Spiel im Vollbild ausbremsen.

use serde::Serialize;
use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};

pub const FENSTER: &str = "anzeigen";
static OFFEN: AtomicBool = AtomicBool::new(false);
static UNSER: AtomicIsize = AtomicIsize::new(0);
/// Feste Kürzel, nur angemeldet, solange die Anzeigen (oder die Brille) eingeschaltet sind: greifen und wieder loslassen …
const TASTE_SCHIEBEN: &str = "Ctrl+Shift+G";
/// … und die Fläche in der Brille vor sich hinlegen
const TASTE_MITTE: &str = "Ctrl+Shift+H";
/// Fenstergriff für die Aufnahme in vr.rs, 0 = keins
pub fn griff() -> isize {
    UNSER.load(Ordering::Relaxed)
}
/// Ist das Fenster gerade zu sehen? Nur dann schickt live.rs die Messpunkte auch dorthin
pub fn offen() -> bool {
    OFFEN.load(Ordering::Relaxed)
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Rechteck {
    pub links: i32,
    pub oben: i32,
    pub rechts: i32,
    pub unten: i32,
}
impl Rechteck {
    pub fn breite(&self) -> i32 {
        (self.rechts - self.links).max(0)
    }
    pub fn hoehe(&self) -> i32 {
        (self.unten - self.oben).max(0)
    }
    pub fn flaeche(&self) -> i64 {
        i64::from(self.breite()) * i64::from(self.hoehe())
    }
    pub fn schnitt(&self, b: &Rechteck) -> i64 {
        Rechteck { links: self.links.max(b.links), oben: self.oben.max(b.oben), rechts: self.rechts.min(b.rechts), unten: self.unten.min(b.unten) }.flaeche()
    }
}

/// Das Bild der Simulation: das größte Fenster des Programms (kleine Lade- und Hinweisfenster zählen nicht)
pub fn spielfenster(alle: &[Rechteck]) -> Option<Rechteck> {
    alle.iter().filter(|r| r.breite() >= 640 && r.hoehe() >= 360).max_by_key(|r| r.flaeche()).copied()
}
/// Liegt ein anderes Programm vor der Simulation? Mehr als ein Viertel verdeckt = ja (z. B. Browser auf demselben Bildschirm)
pub fn verdeckt(spiel: &Rechteck, vorn: Option<&Rechteck>) -> bool {
    vorn.is_some_and(|v| v.schnitt(spiel) * 4 > spiel.flaeche())
}

#[derive(Debug, PartialEq, Eq)]
pub enum Tun {
    Zeigen(Rechteck),
    Verbergen,
    Schliessen,
}
/// Eingeschaltet und iRacing da → darüber; verdeckt → weg, aber bereit; sonst schließen. „Ausprobieren“ gilt immer, ohne
/// iRacing auf dem Hauptbildschirm.
pub fn entscheiden(an: bool, probe: bool, spiel: Option<Rechteck>, vorn: Option<Rechteck>, bildschirm: Rechteck) -> Tun {
    if probe {
        return Tun::Zeigen(spiel.unwrap_or(bildschirm));
    }
    match spiel {
        Some(s) if an => {
            if verdeckt(&s, vorn.as_ref()) {
                Tun::Verbergen
            } else {
                Tun::Zeigen(s)
            }
        }
        _ => Tun::Schliessen,
    }
}

/// Was die Einstellseite wissen will
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Stand {
    pub spiel: bool,
    /// iRacing im exklusiven Vollbild: darüber zeigt Windows nichts an
    pub vollbild: bool,
    pub offen: bool,
    pub breite: i32,
    pub hoehe: i32,
    /// Verschieben ist an
    pub bearbeiten: bool,
    /// Ein anderes Fenster liegt vor dem Spiel: die Anzeigen warten
    pub verdeckt: bool,
    /// Brille: siehe vr.rs („aus“, „wartet“, „laeuft“ …)
    pub vr: &'static str,
}

#[derive(Default)]
pub struct Anzeigen {
    an: AtomicBool,
    bearbeiten: AtomicBool,
    laeuft: AtomicBool,
    probe_bis: Mutex<Option<Instant>>,
    stand: Mutex<Stand>,
}

#[tauri::command]
pub fn anzeigen_setzen(app: AppHandle, s: State<'_, Anzeigen>, an: bool) {
    s.an.store(an, Ordering::SeqCst);
    tasten(&app);
    if an {
        starten(app);
    }
}

/// Verschieben: Das Fenster nimmt Klicks an und bleibt da, auch ohne iRacing – aber weiter ohne Fokus, das Lenkrad gehört dem Spiel
#[tauri::command]
pub fn anzeigen_bearbeiten(app: AppHandle, s: State<'_, Anzeigen>, an: bool) {
    s.bearbeiten.store(an, Ordering::SeqCst);
    if let Some(f) = app.get_webview_window(FENSTER) {
        let _ = f.set_ignore_cursor_events(!an);
    }
    starten(app);
}

/// Kürzel an- und abmelden, passend zu den Schaltern. Ist eins schon von einem anderen Programm belegt, gehen Knopf und Zuruf weiter
pub fn tasten(app: &AppHandle) {
    let (an, vr) = (app.state::<Anzeigen>().an.load(Ordering::SeqCst), app.state::<crate::vr::Vr>().an());
    let kurz = app.global_shortcut();
    for (taste, soll) in [(TASTE_SCHIEBEN, an), (TASTE_MITTE, vr)] {
        let Ok(t) = taste.parse::<Shortcut>() else { continue };
        let ist = kurz.is_registered(t);
        if soll && !ist {
            let _ = kurz.register(t);
        } else if !soll && ist {
            let _ = kurz.unregister(t);
        }
    }
}
/// Gehört die gedrückte Taste zu den Anzeigen? Dann hier erledigen
pub fn taste(app: &AppHandle, gedrueckt: &Shortcut, unten: bool) -> bool {
    let ist = |t: &str| t.parse::<Shortcut>().is_ok_and(|x| x == *gedrueckt);
    if ist(TASTE_SCHIEBEN) {
        if unten {
            let _ = app.emit_to("main", "gsra://anzeigen-taste", ());
        }
        return true;
    }
    if ist(TASTE_MITTE) {
        if unten {
            app.state::<crate::vr::Vr>().mitte();
        }
        return true;
    }
    false
}

/// Kurz zeigen, auch ohne iRacing (3 bis 30 Sekunden)
#[tauri::command]
pub fn anzeigen_ausprobieren(app: AppHandle, s: State<'_, Anzeigen>, sekunden: u64) {
    if let Ok(mut p) = s.probe_bis.lock() {
        *p = Some(Instant::now() + Duration::from_secs(sekunden.clamp(3, 30)));
    }
    starten(app);
}

/// Das Fenster antwortet nicht mehr (z. B. nach einem Neustart des Grafiktreibers): schließen, die Schleife öffnet ein frisches
#[tauri::command]
pub fn anzeigen_neu(app: AppHandle) {
    if let Some(f) = app.get_webview_window(FENSTER) {
        let _ = f.destroy();
    }
}

#[tauri::command]
pub fn anzeigen_stand(s: State<'_, Anzeigen>) -> Stand {
    s.stand.lock().map(|x| x.clone()).unwrap_or_default()
}

/// Hauptfenster zu → auch dieses Fenster zu, sonst liefe die App unsichtbar weiter
pub fn beenden(app: &AppHandle) {
    app.state::<Anzeigen>().an.store(false, Ordering::SeqCst);
    if let Some(f) = app.get_webview_window(FENSTER) {
        let _ = f.destroy();
    }
}

fn starten(app: AppHandle) {
    if app.state::<Anzeigen>().laeuft.swap(true, Ordering::SeqCst) {
        return;
    }
    let _ = std::thread::Builder::new().name("gsra-anzeigen".into()).spawn(move || {
        #[cfg(windows)]
        fenster::schleife(&app);
        app.state::<Anzeigen>().laeuft.store(false, Ordering::SeqCst);
    });
}

#[cfg(windows)]
mod fenster {
    use super::*;
    use windows::core::BOOL;
    use windows::Win32::Foundation::{HWND, LPARAM, POINT, RECT};
    use windows::Win32::Graphics::Gdi::ClientToScreen;
    use windows::Win32::UI::Shell::{SHQueryUserNotificationState, QUNS_RUNNING_D3D_FULL_SCREEN};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetClassNameW, GetClientRect, GetForegroundWindow, GetSystemMetrics, GetWindowLongPtrW, GetWindowRect, GetWindowThreadProcessId, IsIconic, IsWindow, IsWindowVisible,
        GWL_EXSTYLE, SetWindowPos, WS_EX_TRANSPARENT, ShowWindowAsync, HWND_TOPMOST, SM_CXSCREEN, SM_CYSCREEN, SWP_ASYNCWINDOWPOS, SWP_NOACTIVATE, SWP_SHOWWINDOW, SW_HIDE,
    };

    /// Simulation, über die sich die Anzeigen legen (nur die mit Live-Werten)
    fn spiele() -> Vec<&'static str> {
        crate::simulation::SIMULATIONEN.iter().filter(|(exe, _, live)| *live && *exe != "iracingui.exe").map(|(exe, _, _)| *exe).collect()
    }
    /// In der Brille immer gleich groß: Die Schrift soll dort nicht von der Größe des Spielfensters am Bildschirm abhängen
    const BRILLE: (i32, i32) = (1920, 1080);

    struct Suche {
        pids: Vec<u32>,
        gefunden: Vec<Rechteck>,
        /// unser Fenster liegt vor dem ersten Fenster des Spiels (Windows nennt die Fenster von vorn nach hinten)
        unser_vorn: bool,
    }
    fn pid(h: HWND) -> u32 {
        let mut p = 0u32;
        unsafe { GetWindowThreadProcessId(h, Some(&mut p)) };
        p
    }
    /// Inhalt des Fensters ohne Titelleiste, in Bildpunkten des Bildschirms
    fn inhalt(h: HWND) -> Option<Rechteck> {
        let (mut r, mut p) = (RECT::default(), POINT::default());
        unsafe {
            GetClientRect(h, &mut r).ok()?;
            if !ClientToScreen(h, &mut p).as_bool() {
                return None;
            }
        }
        Some(Rechteck { links: p.x, oben: p.y, rechts: p.x + r.right, unten: p.y + r.bottom })
    }
    fn aussen(h: HWND) -> Option<Rechteck> {
        let mut r = RECT::default();
        unsafe { GetWindowRect(h, &mut r).ok()? };
        Some(Rechteck { links: r.left, oben: r.top, rechts: r.right, unten: r.bottom })
    }
    unsafe extern "system" fn jedes(h: HWND, l: LPARAM) -> BOOL {
        let s = unsafe { &mut *(l.0 as *mut Suche) };
        if h.0 as isize == UNSER.load(Ordering::Relaxed) {
            s.unser_vorn = s.gefunden.is_empty();
        } else if unsafe { IsWindowVisible(h).as_bool() && !IsIconic(h).as_bool() } && s.pids.contains(&pid(h)) {
            if let Some(r) = inhalt(h) {
                s.gefunden.push(r);
            }
        }
        BOOL(1)
    }
    /// Bild des Spiels, und ob unser Fenster davor liegt
    fn spiel_suchen(pids: &[u32]) -> (Option<Rechteck>, bool) {
        if pids.is_empty() {
            return (None, false);
        }
        let mut s = Suche { pids: pids.to_vec(), gefunden: Vec::new(), unser_vorn: false };
        unsafe {
            let _ = EnumWindows(Some(jedes), LPARAM(&mut s as *mut Suche as isize));
        }
        (spielfenster(&s.gefunden), s.unser_vorn)
    }
    /// Fenster, das gerade vorne liegt – None, wenn es die Simulation selbst, der Schreibtisch oder die Taskleiste ist
    fn davor(pids: &[u32]) -> Option<Rechteck> {
        let h = unsafe { GetForegroundWindow() };
        if h.is_invalid() || h.0 as isize == UNSER.load(Ordering::Relaxed) || pids.contains(&pid(h)) {
            return None;
        }
        // Durchklickbare Fenster anderer Programme (Einblendungen wie unsere) verdecken nichts
        if unsafe { GetWindowLongPtrW(h, GWL_EXSTYLE) } as u32 & WS_EX_TRANSPARENT.0 != 0 {
            return None;
        }
        let mut name = [0u16; 64];
        let n = unsafe { GetClassNameW(h, &mut name) }.max(0) as usize;
        let klasse = String::from_utf16_lossy(&name[..n.min(64)]);
        if ["Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd"].contains(&klasse.as_str()) {
            return None;
        }
        aussen(h)
    }
    fn exklusiv() -> bool {
        unsafe { SHQueryUserNotificationState() }.is_ok_and(|q| q == QUNS_RUNNING_D3D_FULL_SCREEN)
    }
    fn hauptbildschirm() -> Rechteck {
        let (b, h) = unsafe { (GetSystemMetrics(SM_CXSCREEN), GetSystemMetrics(SM_CYSCREEN)) };
        Rechteck { links: 0, oben: 0, rechts: b, unten: h }
    }

    fn oeffnen(app: &AppHandle) -> tauri::Result<HWND> {
        let f = match app.get_webview_window(FENSTER) {
            Some(f) => f,
            None => {
                let f = tauri::WebviewWindowBuilder::new(app, FENSTER, tauri::WebviewUrl::App("anzeigen.html".into()))
                    .title("GSRA Anzeigen")
                    .inner_size(960.0, 540.0)
                    .decorations(false)
                    .transparent(true)
                    .shadow(false)
                    .always_on_top(true)
                    .skip_taskbar(true)
                    .resizable(false)
                    .focusable(false)
                    .focused(false)
                    .visible(false)
                    .build()?;
                f.set_ignore_cursor_events(!app.state::<Anzeigen>().bearbeiten.load(Ordering::SeqCst))?;
                f
            }
        };
        let h = f.hwnd()?;
        UNSER.store(h.0 as isize, Ordering::Relaxed);
        Ok(HWND(h.0))
    }
    fn legen(h: HWND, r: &Rechteck) {
        unsafe {
            // immer ganz oben, aber nie aktiv: die Simulation behält Tastatur und Lenkrad
            let _ = SetWindowPos(h, Some(HWND_TOPMOST), r.links, r.oben, r.breite(), r.hoehe(), SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_ASYNCWINDOWPOS);
        }
    }

    pub fn schleife(app: &AppHandle) {
        let (mut pids, mut gesucht): (Vec<u32>, Option<Instant>) = (Vec::new(), None);
        let mut nach_vorn = Instant::now();
        loop {
            if app.get_window("main").is_none() {
                super::beenden(app);
                OFFEN.store(false, Ordering::Relaxed);
                return;
            }
            let s = app.state::<Anzeigen>();
            let an = s.an.load(Ordering::SeqCst);
            let bearbeiten = s.bearbeiten.load(Ordering::SeqCst);
            let brille = crate::vr::aufgesetzt();
            let probe = bearbeiten || s.probe_bis.lock().map(|p| p.is_some_and(|t| Instant::now() < t)).unwrap_or(false);
            // Programmliste nur alle zwei Sekunden ansehen, die Lage des Fensters bei jedem Durchgang
            if gesucht.is_none_or(|t| t.elapsed() >= Duration::from_secs(2)) {
                pids = crate::simulation::pids(&spiele());
                gesucht = Some(Instant::now());
            }
            let (mut spiel, vorn) = spiel_suchen(&pids);
            if brille {
                // Mit Brille zählt, dass das Spiel läuft: Sein Fenster am Bildschirm darf klein, verdeckt oder minimiert sein
                let ort = spiel.or_else(|| (!pids.is_empty()).then(hauptbildschirm));
                spiel = ort.map(|r| Rechteck { rechts: r.links + BRILLE.0, unten: r.oben + BRILLE.1, ..r });
            }
            let vollbild = !brille && spiel.is_some() && exklusiv();
            let (mut sichtbar, mut verdeckt) = (false, false);
            match entscheiden(an, probe, spiel, if brille { None } else { davor(&pids) }, hauptbildschirm()) {
                Tun::Zeigen(r) => {
                    if let Ok(h) = oeffnen(app) {
                        let passt = OFFEN.load(Ordering::Relaxed) && aussen(h) == Some(r) && unsafe { IsWindowVisible(h).as_bool() };
                        // Nur nachlegen, wenn wirklich etwas nicht stimmt; im exklusiven Vollbild nie (dort stört es nur das Spiel)
                        if !passt || (!vorn && !vollbild && nach_vorn.elapsed() >= Duration::from_secs(2)) {
                            legen(h, &r);
                            nach_vorn = Instant::now();
                        }
                        sichtbar = true;
                    }
                }
                Tun::Verbergen => {
                    verdeckt = true;
                    let h = HWND(UNSER.load(Ordering::Relaxed) as *mut _);
                    if app.get_webview_window(FENSTER).is_some() && unsafe { IsWindow(Some(h)).as_bool() } {
                        unsafe {
                            let _ = ShowWindowAsync(h, SW_HIDE);
                        }
                    }
                }
                Tun::Schliessen => {
                    if let Some(f) = app.get_webview_window(FENSTER) {
                        let _ = f.destroy();
                    }
                    UNSER.store(0, Ordering::Relaxed);
                }
            }
            OFFEN.store(sichtbar, Ordering::Relaxed);
            let neu = Stand { spiel: spiel.is_some(), vollbild, offen: sichtbar, breite: spiel.map_or(0, |r| r.breite()), hoehe: spiel.map_or(0, |r| r.hoehe()), bearbeiten, verdeckt, vr: app.state::<crate::vr::Vr>().stand() };
            if let Ok(mut alt) = s.stand.lock() {
                if *alt != neu {
                    *alt = neu.clone();
                    let _ = app.emit_to("main", "gsra://anzeigen-stand", neu);
                }
            }
            if !an && !probe {
                if let Ok(mut alt) = s.stand.lock() {
                    *alt = Stand { vr: alt.vr, ..Stand::default() };
                }
                return; // ausgeschaltet: der Thread endet, das nächste Einschalten startet ihn neu
            }
            std::thread::sleep(Duration::from_millis(if sichtbar { 400 } else { 700 }));
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        #[test]
        fn echte_abfragen_stuerzen_nicht_ab() {
            assert!(hauptbildschirm().breite() >= 0);
            assert_eq!(spiel_suchen(&[]), (None, false));
            assert_eq!(spiel_suchen(&[u32::MAX]).0, None);
            let _ = (davor(&[]), exklusiv());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const fn r(links: i32, oben: i32, rechts: i32, unten: i32) -> Rechteck {
        Rechteck { links, oben, rechts, unten }
    }
    const SCHIRM: Rechteck = r(0, 0, 1920, 1080);

    #[test]
    fn groesstes_fenster_ist_das_spiel() {
        assert_eq!(spielfenster(&[r(0, 0, 400, 200), r(-1920, 0, 3840, 1080), SCHIRM]), Some(r(-1920, 0, 3840, 1080)));
        assert_eq!(spielfenster(&[r(0, 0, 300, 120), r(10, 10, 5, 5)]), None);
        assert_eq!(spielfenster(&[]), None);
    }

    #[test]
    fn verdeckt_erst_ab_einem_viertel() {
        assert!(!verdeckt(&SCHIRM, None));
        assert!(!verdeckt(&SCHIRM, Some(&r(1920, 0, 3840, 1080)))); // zweiter Bildschirm
        assert!(!verdeckt(&SCHIRM, Some(&r(1800, 100, 2600, 900)))); // ragt nur herein
        assert!(verdeckt(&SCHIRM, Some(&r(200, 100, 1600, 1000))));
        assert!(!verdeckt(&r(-1920, 0, 3840, 1080), Some(&r(0, 0, 1000, 1000)))); // kleines Fenster vor drei Bildschirmen
    }

    #[test]
    fn entscheidung() {
        assert_eq!(entscheiden(false, false, Some(SCHIRM), None, SCHIRM), Tun::Schliessen);
        assert_eq!(entscheiden(true, false, None, None, SCHIRM), Tun::Schliessen);
        assert_eq!(entscheiden(true, false, Some(SCHIRM), None, SCHIRM), Tun::Zeigen(SCHIRM));
        assert_eq!(entscheiden(true, false, Some(SCHIRM), Some(SCHIRM), SCHIRM), Tun::Verbergen);
        // Ausprobieren: ohne iRacing auf dem Hauptbildschirm, auch wenn die App selbst davor liegt
        assert_eq!(entscheiden(false, true, None, Some(SCHIRM), SCHIRM), Tun::Zeigen(SCHIRM));
        let drei = r(-1920, 0, 3840, 1080);
        assert_eq!(entscheiden(false, true, Some(drei), Some(SCHIRM), SCHIRM), Tun::Zeigen(drei));
    }

    #[test]
    fn kuerzel_sind_lesbar_und_verschieden() {
        let (a, b) = (TASTE_SCHIEBEN.parse::<Shortcut>().unwrap(), TASTE_MITTE.parse::<Shortcut>().unwrap());
        assert!(a != b);
        assert!(!crate::sprache::taste_gueltig(TASTE_SCHIEBEN) && !crate::sprache::taste_gueltig(TASTE_MITTE), "darf nicht zugleich Sprechtaste sein");
    }

    #[test]
    fn stand_heisst_wie_in_der_oberflaeche() {
        let t = serde_json::to_string(&Stand { spiel: true, vollbild: false, offen: true, breite: 1920, hoehe: 1080, bearbeiten: false, verdeckt: true, vr: "laeuft" }).unwrap();
        assert_eq!(t, r#"{"spiel":true,"vollbild":false,"offen":true,"breite":1920,"hoehe":1080,"bearbeiten":false,"verdeckt":true,"vr":"laeuft"}"#);
    }
}
