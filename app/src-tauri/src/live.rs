//! Live-Daten: eigener Hintergrund-Thread liest die Simulation (ca. 120× pro Sekunde nachsehen, iRacing liefert 60)
//! und schickt die Messpunkte gebündelt alle 50 ms an die Oberfläche.
//!
//! iRacing hat Vorrang. Läuft es nicht, wird nachgesehen, ob eine der weiteren Simulationen offen ist (gsra_telemetrie::andere):
//! gleiche Messpunkte, gleiche Ereignisse – der Rest der App merkt keinen Unterschied.
//!
//! Ereignisse an die Oberfläche:
//! * `gsra://status`  – { simulation, verbunden, meldung, einschalten }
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
    /// Das Spiel läuft, gibt aber keine Werte heraus: Die Oberfläche zeigt, wie man das im Spiel einschaltet
    pub einschalten: bool,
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
pub fn telemetrie_speichern(app: AppHandle, roh: State<'_, Roh>, zustand: State<'_, Zustand>) -> Result<String, String> {
    let stand = roh.0.lock().ok().and_then(|r| r.clone()).ok_or("Noch keine Daten – ist die Simulation verbunden?")?;
    let sim = zustand.0.lock().map(|z| z.simulation).unwrap_or("iracing");
    let ordner = app.path().document_dir().map_err(|e| e.to_string())?.join("GSRA");
    std::fs::create_dir_all(&ordner).map_err(|e| e.to_string())?;
    let sek = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let pfad = ordner.join(format!("{sim}-daten-{sek}.json"));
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
        if alt.verbunden != neu.verbunden {
            crate::webbereich::ruhen(app, neu.verbunden);
        }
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

/// Eine weitere Simulation, die gerade offen ist
#[cfg(windows)]
struct Andere {
    sim: &'static gsra_telemetrie::andere::Sim,
    quelle: Box<dyn gsra_telemetrie::andere::Quelle>,
    bereiche: Vec<gsra_telemetrie::windows::Bereich>,
    netz: Option<std::net::UdpSocket>,
    seit: std::time::Instant,
    oeffnen: std::time::Instant,
}

#[cfg(windows)]
impl Andere {
    fn neu(sim: &'static gsra_telemetrie::andere::Sim) -> Option<Andere> {
        let jetzt = std::time::Instant::now();
        Some(Andere { sim, quelle: gsra_telemetrie::andere::quelle(sim.kennung)?, bereiche: Vec::new(), netz: None, seit: jetzt, oeffnen: jetzt })
    }

    /// Speicherbereiche bzw. Netz-Eingang bereit? Fehlt etwas, alle zwei Sekunden neu versuchen
    fn bereit(&mut self) -> Result<bool, String> {
        let da = if self.sim.port.is_some() { self.netz.is_some() } else { self.bereiche.len() == self.sim.bereiche.len() };
        if da || std::time::Instant::now() < self.oeffnen {
            return Ok(da);
        }
        self.oeffnen = std::time::Instant::now() + std::time::Duration::from_secs(2);
        if let Some(port) = self.sim.port {
            // nur dieser PC (127.0.0.1): von außen ist nichts erreichbar, und die Windows-Firewall fragt nicht nach
            let n = std::net::UdpSocket::bind((std::net::Ipv4Addr::LOCALHOST, port)).map_err(|_| format!("Port {port} ist belegt – ein anderes Programm liest die Werte von {} schon", self.sim.name))?;
            n.set_nonblocking(true).map_err(|e| e.to_string())?;
            self.netz = Some(n);
            return Ok(true);
        }
        let offen: Option<Vec<_>> = self.sim.bereiche.iter().map(|b| gsra_telemetrie::windows::Bereich::oeffnen(b, 64)).collect();
        match offen {
            Some(b) => {
                self.bereiche = b;
                Ok(true)
            }
            None => Ok(false),
        }
    }

    fn lesen(&mut self, pc: f64, feld: bool) -> Result<gsra_telemetrie::Lesung, gsra_telemetrie::irsdk::Fehler> {
        if let Some(n) = &self.netz {
            let mut b = [0u8; 2048];
            // höchstens so viele, wie in einem Durchgang ankommen können; der Rest folgt in 8 ms
            for _ in 0..64 {
                match n.recv_from(&mut b) {
                    Ok((laenge, von)) if von.ip().is_loopback() => self.quelle.paket(&b[..laenge]),
                    Ok(_) => {}
                    Err(_) => break,
                }
            }
        }
        let b: Vec<&dyn gsra_telemetrie::Speicher> = self.bereiche.iter().map(|b| b as &dyn gsra_telemetrie::Speicher).collect();
        self.quelle.lesen(&b, pc, feld)
    }
}

/// Gelesenes an die Oberfläche geben (für jede Simulation gleich)
#[cfg(windows)]
fn verteilen(app: &AppHandle, l: gsra_telemetrie::Lesung, status: &mut Status, stapel: &mut Vec<Probe>) {
    status.verbunden = l.verbunden;
    status.meldung = None;
    if let Some(si) = l.sitzung {
        status.sitzung = Some(si.clone());
        let _ = app.emit_to("main", "gsra://sitzung", si);
    }
    if let Some(p) = l.probe {
        stapel.push(p);
    }
    if let Some(f) = l.feld {
        let _ = app.emit_to("main", "gsra://feld", f);
    }
}

#[cfg(windows)]
fn roh_ablegen(app: &AppHandle, werte: Vec<AlleWert>, sitzung: String) {
    if let Ok(mut r) = app.state::<Roh>().0.lock() {
        *r = Some(RohStand { werte, sitzung });
    }
}

#[cfg(windows)]
fn schleife(app: AppHandle) {
    use gsra_telemetrie::windows::Bereich;
    use gsra_telemetrie::Leser;
    use std::time::{Duration, Instant};

    let beginn = Instant::now();
    let mut speicher: Option<Bereich> = None;
    let mut leser = Leser::new();
    let mut andere: Option<Andere> = None;
    let mut stapel: Vec<Probe> = Vec::with_capacity(16);
    let mut versand = Instant::now();
    let mut feld_zeit = Instant::now();
    let mut naechster_versuch = Instant::now();
    let mut naechste_suche = Instant::now();
    let mut status = Status { simulation: "iracing", ..Default::default() };
    melden(&app, status.clone());

    loop {
        if speicher.is_none() && Instant::now() >= naechster_versuch {
            speicher = Bereich::iracing();
            naechster_versuch = Instant::now() + Duration::from_secs(2);
        }
        status.verbunden = false;
        status.einschalten = false;
        let feld_faellig = feld_zeit.elapsed() >= Duration::from_millis(100);
        if let Some(s) = speicher.as_ref() {
            match leser.lesen(s) {
                Ok(l) => {
                    if l.verbunden && andere.take().is_some() {
                        // iRacing ist gestartet, während die andere Simulation noch offen war
                        status.sitzung = None;
                        stapel.clear();
                    }
                    if l.sitzung.is_some() {
                        crate::probezeit::iracing_merken(gsra_telemetrie::irsdk::kundennummer(leser.sitzung_roh()));
                        setup_melden(&app, gsra_telemetrie::setup::setup_lesen(leser.sitzung_roh()));
                    }
                    if l.verbunden || andere.is_none() {
                        status.simulation = "iracing";
                        verteilen(&app, l, &mut status, &mut stapel);
                    }
                    if status.verbunden && ROH_WUNSCH.swap(false, Ordering::Relaxed) {
                        roh_ablegen(&app, leser.alle_werte(), leser.sitzung_roh().to_string());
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
        let iracing = status.verbunden;
        if !iracing {
            // Programmliste nur alle drei Sekunden ansehen
            if Instant::now() >= naechste_suche {
                naechste_suche = Instant::now() + Duration::from_secs(3);
                let sim = crate::simulation::andere_laufende();
                if sim.map(|s| s.kennung) != andere.as_ref().map(|a| a.sim.kennung) {
                    andere = sim.and_then(Andere::neu);
                    status.sitzung = None;
                    status.meldung = None;
                    stapel.clear();
                }
                status.simulation = andere.as_ref().map_or("iracing", |a| a.sim.kennung);
            }
            if let Some(a) = andere.as_mut() {
                match a.bereit() {
                    Ok(true) => match a.lesen(beginn.elapsed().as_secs_f64(), feld_faellig) {
                        Ok(l) => {
                            if l.feld.is_some() {
                                feld_zeit = Instant::now();
                            }
                            verteilen(&app, l, &mut status, &mut stapel);
                            // Pakete muss man im Spiel einschalten; im Menü schickt es keine
                            status.einschalten = !status.verbunden && a.netz.is_some() && a.seit.elapsed() >= Duration::from_secs(20);
                            if status.verbunden && ROH_WUNSCH.swap(false, Ordering::Relaxed) {
                                let sitzung = serde_json::to_string_pretty(&status.sitzung).unwrap_or_default();
                                roh_ablegen(&app, a.quelle.alle(), sitzung);
                            }
                        }
                        Err(e) => {
                            status.meldung = Some(format!("Werte von {} nicht lesbar ({e})", a.sim.name));
                            a.bereiche.clear(); // in 2 s neu öffnen; der Netz-Eingang bleibt
                        }
                    },
                    // Den Bereich legt das Spiel beim Start an: kurz Zeit lassen, dann zeigen, wie man ihn einschaltet
                    Ok(false) => {
                        status.einschalten = a.seit.elapsed() >= Duration::from_secs(12);
                    }
                    Err(e) => status.meldung = Some(e),
                }
            }
        }
        let verbunden = status.verbunden;
        if !verbunden {
            status.sitzung = None;
            stapel.clear();
        }
        if !iracing {
            setup_melden(&app, None);
        }
        melden(&app, status.clone());

        if iracing && feld_faellig {
            leser.feld_anfordern();
            feld_zeit = Instant::now();
        }
        if !stapel.is_empty() && versand.elapsed() >= Duration::from_millis(50) {
            let _ = app.emit_to("main", "gsra://proben", &stapel);
            if crate::anzeigen::offen() {
                // Pedale und Bremspunkt laufen im Fenster über dem Spiel direkt mit, ohne Umweg über das Hauptfenster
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
    melden(&app, Status { simulation: "iracing", verbunden: false, meldung: Some("Live-Werte gibt es nur unter Windows".into()), ..Default::default() });
}
