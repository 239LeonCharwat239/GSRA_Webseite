// Telemetrie-Dateien von iRacing (.ibt) für Höhenmeter, echte Fahrlinie und Randsteine (Wunsch 04.12.).
// iRacing schreibt sie bei eingeschalteter Telemetrie-Aufzeichnung nach Dokumente\iRacing\telemetry. Die Oberfläche
// bekommt nur die Liste und – auf Wunsch – die Bytes EINER Datei aus genau diesem Ordner; ausgewertet wird in ibt.ts.
// Kein Pfad aus der Oberfläche: nur ein Dateiname, ohne Ordnerteile, mit Endung .ibt, im Ordner geprüft.

use serde::Serialize;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

const MAX_GROESSE: u64 = 1024 * 1024 * 1024; // 1 GB
const MAX_LISTE: usize = 200;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TelemetrieDatei {
    pub name: String,
    pub groesse: u64,
    /// geändert, Millisekunden seit 1970
    pub geaendert: u64,
}

fn ordner(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().document_dir().map_err(|e| e.to_string())?.join("iRacing").join("telemetry"))
}

/// Nur ein schlichter Dateiname: keine Ordner, kein „..“, Endung .ibt, höchstens 200 Zeichen
pub fn name_ok(name: &str) -> bool {
    name.len() <= 200
        && name.to_ascii_lowercase().ends_with(".ibt")
        && !name.starts_with('.')
        && !name.contains("..")
        && name.chars().all(|c| c.is_ascii_alphanumeric() || " _-.,()+#&'".contains(c))
}

fn auflisten(dir: &std::path::Path) -> Vec<TelemetrieDatei> {
    let Ok(eintraege) = std::fs::read_dir(dir) else { return Vec::new() };
    let mut liste: Vec<TelemetrieDatei> = eintraege
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_str()?.to_string();
            let m = e.metadata().ok()?;
            if !m.is_file() || !name_ok(&name) {
                return None;
            }
            let geaendert = m.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis() as u64;
            Some(TelemetrieDatei { name, groesse: m.len(), geaendert })
        })
        .collect();
    liste.sort_by(|a, b| b.geaendert.cmp(&a.geaendert));
    liste.truncate(MAX_LISTE);
    liste
}

/// Die neuesten Telemetrie-Dateien (Name, Größe, Datum); leer, wenn der Ordner fehlt
#[tauri::command]
pub fn ibt_liste(app: AppHandle) -> Result<Vec<TelemetrieDatei>, String> {
    Ok(auflisten(&ordner(&app)?))
}

fn lesen(dir: &std::path::Path, name: &str) -> Result<Vec<u8>, String> {
    if !name_ok(name) {
        return Err("Ungültiger Dateiname".into());
    }
    let pfad = dir.join(name);
    // der echte Pfad muss im Ordner liegen (keine Verknüpfung nach draußen)
    let echt = pfad.canonicalize().map_err(|_| "Datei nicht gefunden".to_string())?;
    let basis = dir.canonicalize().map_err(|_| "Ordner nicht gefunden".to_string())?;
    if echt.parent() != Some(basis.as_path()) {
        return Err("Datei liegt nicht im Telemetrie-Ordner".into());
    }
    let m = std::fs::metadata(&echt).map_err(|e| e.to_string())?;
    if !m.is_file() || m.len() > MAX_GROESSE {
        return Err("Datei zu groß oder keine Datei".into());
    }
    std::fs::read(&echt).map_err(|e| e.to_string())
}

/// Bytes einer Telemetrie-Datei aus dem iRacing-Ordner (roh, ohne JSON)
#[tauri::command]
pub fn ibt_datei(app: AppHandle, name: String) -> Result<tauri::ipc::Response, String> {
    Ok(tauri::ipc::Response::new(lesen(&ordner(&app)?, &name)?))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nur_schlichte_ibt_namen() {
        assert!(name_ok("ferrari296gt3_monza full 2026-12-02 19-41-12.ibt"));
        assert!(name_ok("mx5 mx52016_okayama full.IBT"));
        assert!(!name_ok("..\\..\\Windows\\win.ini"));
        assert!(!name_ok("../geheim.ibt"));
        assert!(!name_ok("C:\\x.ibt"));
        assert!(!name_ok("ordner/x.ibt"));
        assert!(!name_ok("x.ibt.exe"));
        assert!(!name_ok(".ibt"));
        assert!(!name_ok(&format!("{}.ibt", "a".repeat(300))));
    }

    #[test]
    fn liest_nur_aus_dem_ordner() {
        let dir = std::env::temp_dir().join(format!("gsra-test-ibt-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("a.ibt"), b"IBT").unwrap();
        std::fs::write(dir.join("notiz.txt"), b"nein").unwrap();
        std::fs::write(dir.parent().unwrap().join(format!("draussen-{}.ibt", std::process::id())), b"nein").unwrap();
        assert_eq!(lesen(&dir, "a.ibt").unwrap(), b"IBT");
        assert!(lesen(&dir, "notiz.txt").is_err());
        assert!(lesen(&dir, &format!("..\\draussen-{}.ibt", std::process::id())).is_err());
        assert!(lesen(&dir, "fehlt.ibt").is_err());
        let liste = auflisten(&dir);
        assert_eq!(liste.len(), 1);
        assert_eq!(liste[0].name, "a.ibt");
        let _ = std::fs::remove_file(dir.parent().unwrap().join(format!("draussen-{}.ibt", std::process::id())));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
