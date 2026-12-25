//! Live-Daten: eigener Hintergrund-Thread liest die Simulation (ca. 120× pro Sekunde nachsehen, iRacing liefert 60)
//! und schickt die Messpunkte gebündelt alle 50 ms an die Oberfläche.
//!
//! Ereignisse an die Oberfläche:
//! * `gsra://status`  – { simulation, verbunden, meldung }
//! * `gsra://sitzung` – Strecke, Streckenlänge, Fahrzeug, Sitzungsart
//! * `gsra://setup`   – Setup des eigenen Autos (nur, wenn es sich geändert hat)
//! * `gsra://proben`  – Liste von Messpunkten (siehe gsra_telemetrie::Probe)
//! * `gsra://feld`    – Stand aller Autos (zehnmal pro Sekunde) für Rennbericht, Zweikämpfe und die Referenz aus der Lobby

use gsra_telemetrie::{AlleWert, Probe, Setup, Sitzung};
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Debug, Clone, Serialize, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub simulation: &'static str,
    pub verbunden: bool,
    pub meldung: Option<String>,
    pub sitzung: Option<Sitzung>,
}

// „Alle Werte aus iRacing“ (Wunsch 29.11.: wirklich alle Daten): die Oberfläche fragt an, der Live-Thread legt beim
// nächsten Lesen einen Schnappschuss aller Variablen und der Sitzungsinfo ab. Bleibt auf dem PC.
static ROH_WUNSCH: AtomicBool = AtomicBool::new(false);

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RohStand {
    pub werte: Vec<AlleWert>,
    pub sitzung: String,
}

#[derive(Default)]
pub struct Roh(pub Mutex<Option<RohStand>>);

/// Letzter Schnappschuss; fordert zugleich einen neuen an (die Oberfläche fragt jede Sekunde, solange sie ihn zeigt)
#[tauri::command]
pub fn telemetrie_alle(roh: State<'_, Roh>) -> Option<RohStand> {
    ROH_WUNSCH.store(true, Ordering::Relaxed);
    roh.0.lock().ok().and_then(|r| r.clone())
}

/// Schnappschuss als Datei in „Dokumente/GSRA“ speichern (zum Auswerten oder Weitergeben); Antwort: Pfad
#[tauri::command]
pub fn telemetrie_speichern(app: AppHandle, roh: State<'_, Roh>) -> Result<String, String> {
    let stand = roh.0.lock().ok().and_then(|r| r.clone()).ok_or("Noch keine Daten – ist iRacing verbunden?")?;
    let ordner = app.path().document_dir().map_err(|e| e.to_string())?.join("GSRA");
    std::fs::create_dir_all(&ordner).map_err(|e| e.to_string())?;
    let sek = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let pfad = ordner.join(format!("iracing-daten-{sek}.json"));
    let text = serde_json::to_string_pretty(&stand).map_err(|e| e.to_string())?;
    std::fs::write(&pfad, text).map_err(|e| e.to_string())?;
    Ok(pfad.display().to_string())
}

/// Letzter Stand – die Oberfläche fragt ihn beim Start ab (Ereignisse davor hätte sie verpasst)
#[derive(Default)]
pub struct Zustand(pub Mutex<Status>);

#[tauri::command]
pub fn status(zustand: State<'_, Zustand>) -> Status {
    zustand.0.lock().map(|s| s.clone()).unwrap_or_default()
}

/// Setup des eigenen Autos; bleibt auf diesem PC und steht nie in der Sitzung (die landet in Aufzeichnungen)
#[derive(Default)]
pub struct SetupStand(pub Mutex<Option<Setup>>);

#[tauri::command]
pub fn setup_stand(stand: State<'_, SetupStand>) -> Option<Setup> {
    stand.0.lock().ok().and_then(|s| s.clone())
}

/// Merkt sich das Setup und meldet es, wenn es sich geändert hat
fn setup_melden(app: &AppHandle, neu: Option<Setup>) {
    let stand = app.state::<SetupStand>();
    let mut alt = match stand.0.lock() {
        Ok(g) => g,
        Err(p) => p.into_inner(),
    };
    if *alt != neu {
        *alt = neu.clone();
        let _ = app.emit_to("main", "gsra://setup", neu);
    }
}

fn melden(app: &AppHandle, neu: Status) {
    let zustand = app.state::<Zustand>();
    let mut alt = match zustand.0.lock() {
        Ok(g) => g,
        Err(p) => p.into_inner(),
    };
    if *alt != neu {
        *alt = neu.clone();
        let _ = app.emit_to("main", "gsra://status", neu);
    }
}

pub fn starten(app: AppHandle) {
    std::thread::Builder::new()
        .name("gsra-live".into())
        .spawn(move || schleife(app))
        .expect("Live-Thread konnte nicht starten");
}

#[cfg(windows)]
fn schleife(app: AppHandle) {
    use gsra_telemetrie::windows::IracingSpeicher;
    use gsra_telemetrie::Leser;
    use std::time::{Duration, Instant};

    let mut speicher: Option<IracingSpeicher> = None;
    let mut leser = Leser::new();
    let mut stapel: Vec<Probe> = Vec::with_capacity(16);
    let mut versand = Instant::now();
    let mut feld_zeit = Instant::now();
    let mut naechster_versuch = Instant::now();
    let mut status = Status { simulation: "iracing", ..Default::default() };
    melden(&app, status.clone());

    loop {
        if speicher.is_none() && Instant::now() >= naechster_versuch {
            speicher = IracingSpeicher::oeffnen();
            naechster_versuch = Instant::now() + Duration::from_secs(2);
        }
        let mut verbunden = false;
        if let Some(s) = speicher.as_ref() {
            match leser.lesen(s) {
                Ok(l) => {
                    verbunden = l.verbunden;
                    status.meldung = None;
                    if let Some(si) = l.sitzung {
                        crate::probezeit::iracing_merken(gsra_telemetrie::irsdk::kundennummer(leser.sitzung_roh()));
                        setup_melden(&app, gsra_telemetrie::setup::setup_lesen(leser.sitzung_roh()));
                        status.sitzung = Some(si.clone());
                        let _ = app.emit_to("main", "gsra://sitzung", si);
                    }
                    if let Some(p) = l.probe {
                        stapel.push(p);
                    }
                    if let Some(f) = l.feld {
                        let _ = app.emit_to("main", "gsra://feld", f);
                    }
                    if ROH_WUNSCH.swap(false, Ordering::Relaxed) {
                        let stand = RohStand { werte: leser.alle_werte(), sitzung: leser.sitzung_roh().to_string() };
                        if let Ok(mut r) = app.state::<Roh>().0.lock() {
                            *r = Some(stand);
                        }
                    }
                }
                Err(e) => {
                    // Unerwartete Daten: Verbindung schließen und in 2 s neu versuchen
                    status.meldung = Some(format!("Daten der Simulation nicht lesbar ({e})"));
                    speicher = None;
                    leser.zuruecksetzen();
                }
            }
        }
        if !verbunden {
            status.sitzung = None;
            setup_melden(&app, None);
            stapel.clear();
        }
        status.verbunden = verbunden;
        melden(&app, status.clone());

        if verbunden && feld_zeit.elapsed() >= Duration::from_millis(100) {
            leser.feld_anfordern();
            feld_zeit = Instant::now();
        }
        if !stapel.is_empty() && versand.elapsed() >= Duration::from_millis(50) {
            let _ = app.emit_to("main", "gsra://proben", &stapel);
            if crate::anzeigen::offen() {
                // Pedale und Bremspunkt laufen im Fenster über iRacing direkt mit, ohne Umweg über das Hauptfenster
                let _ = app.emit_to(crate::anzeigen::FENSTER, "gsra://proben", &stapel);
            }
            stapel.clear();
            versand = Instant::now();
        }
        std::thread::sleep(Duration::from_millis(if verbunden { 8 } else { 250 }));
    }
}

#[cfg(not(windows))]
fn schleife(app: AppHandle) {
    let _: Option<Probe> = None;
    melden(&app, Status { simulation: "iracing", verbunden: false, meldung: Some("iRacing gibt es nur unter Windows".into()), sitzung: None });
}
