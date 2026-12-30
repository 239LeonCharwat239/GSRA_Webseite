//! GSRA-Telemetrie: liest Live-Daten aus Simulationen.
//!
//! Zuerst iRacing: Die Simulation legt ihre Daten in einen gemeinsamen Speicherbereich
//! („Local\IRSDKMemMapFileName“). Wir öffnen ihn NUR LESEND, kopieren jeden Abschnitt in einen eigenen
//! Puffer und prüfen jede Position und Länge, bevor wir sie benutzen – kaputte oder bösartige Daten
//! führen zu einer Fehlermeldung, nie zu einem Absturz oder einem Lesen außerhalb des Bereichs.
//!
//! Aufbau:
//! * [`irsdk`]   – reine Auswertung (Kopf, Variablen, Datenzeile, Sitzungsinfo); überall testbar
//! * [`leser`]   – liest Schritt für Schritt aus einem [`leser::Speicher`] (echter Bereich oder Testdaten)
//! * [`setup`]   – Setup des eigenen Autos (vertraulich, nie Teil der Sitzung)
//! * [`andere`]  – weitere Simulationen: Liste und gemeinsame Hilfen; je Simulation ein Übersetzer ([`assetto`], [`ams2`],
//!   [`raceroom`], [`rfactor`], [`f1`]) auf Grundlage von [`aufbau`] (Speicherpläne) und [`bewegung`] (Achsen, Uhr)
//! * `windows`   – öffnet den echten Speicherbereich (nur unter Windows)

pub mod ams2;
pub mod andere;
pub mod assetto;
pub mod aufbau;
pub mod bewegung;
pub mod f1;
pub mod irsdk;
pub mod leser;
pub mod raceroom;
pub mod rfactor;
pub mod setup;
#[cfg(windows)]
pub mod windows;

pub use irsdk::{FahrerInfo, Feld, Probe, Sitzung};
pub use leser::{AlleWert, Lesung, Leser, Speicher};
pub use setup::Setup;
