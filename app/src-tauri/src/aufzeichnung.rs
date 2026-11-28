// Sitzungs-Aufzeichnungen speichern (Wunsch 29.11.): Die Oberfläche packt die Aufzeichnung (aufzeichnung.ts) und schickt
// sie als rohe Bytes; hier wird sie in einen festen Ordner geschrieben – bevorzugt OneDrive\GSRA\Aufzeichnungen (dann
// liegt sie ohne Zutun auch auf dem Laptop), sonst Dokumente\GSRA\Aufzeichnungen. Es bleiben die 30 neuesten.
// Nur Dateien, die mit „aufzeichnung-“ beginnen und auf „.gsra“ enden, werden je angefasst.

use std::path::PathBuf;
use tauri::{AppHandle, Manager};

const MAX_GROESSE: usize = 300 * 1024 * 1024;
const BEHALTEN: usize = 30;

/// Zielordner: OneDrive (falls eingerichtet), sonst Dokumente
pub fn ordner(app: &AppHandle) -> Result<PathBuf, String> {
    let onedrive = ["OneDrive", "OneDriveConsumer", "OneDriveCommercial"]
        .iter()
        .filter_map(std::env::var_os)
        .map(PathBuf::from)
        .find(|p| p.is_dir());
    let basis = match onedrive {
        Some(p) => p,
        None => app.path().document_dir().map_err(|e| e.to_string())?,
    };
    Ok(basis.join("GSRA").join("Aufzeichnungen"))
}

/// Dateiname aus der Oberfläche bereinigen: nur Buchstaben, Ziffern, Bindestrich; immer „aufzeichnung-…​.gsra“
pub fn dateiname(roh: &str) -> String {
    let sauber: String = roh
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' { c } else { '-' })
        .collect::<String>()
        .split('-')
        .filter(|t| !t.is_empty())
        .collect::<Vec<_>>()
        .join("-")
        .chars()
        .take(80)
        .collect();
    let sauber = sauber.trim_start_matches("aufzeichnung-").to_string();
    format!("aufzeichnung-{}.gsra", if sauber.is_empty() { "sitzung".to_string() } else { sauber })
}

#[tauri::command]
pub fn aufzeichnung_speichern(app: AppHandle, request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(daten) = request.body() else {
        return Err("Keine Aufzeichnung erhalten".into());
    };
    if daten.len() < 8 || daten.len() > MAX_GROESSE {
        return Err("Aufzeichnung zu klein oder zu groß".into());
    }
    // gzip (1f 8b) oder ungepackt „GSRA“ – sonst nicht speichern
    if !(daten.starts_with(&[0x1f, 0x8b]) || daten.starts_with(b"GSRA")) {
        return Err("Unbekanntes Format".into());
    }
    let name = request.headers().get("x-name").and_then(|v| v.to_str().ok()).unwrap_or("sitzung");
    let ziel = ordner(&app)?;
    std::fs::create_dir_all(&ziel).map_err(|e| e.to_string())?;
    let pfad = ziel.join(dateiname(name));
    std::fs::write(&pfad, daten).map_err(|e| e.to_string())?;
    aufraeumen(&ziel);
    Ok(pfad.display().to_string())
}

/// Ordner der Aufzeichnungen im Explorer öffnen; Antwort: Pfad
#[tauri::command]
pub fn aufzeichnungen_ordner(app: AppHandle) -> Result<String, String> {
    use tauri_plugin_opener::OpenerExt;
    let ziel = ordner(&app)?;
    std::fs::create_dir_all(&ziel).map_err(|e| e.to_string())?;
    let text = ziel.display().to_string();
    app.opener().open_path(text.clone(), None::<&str>).map_err(|e| e.to_string())?;
    Ok(text)
}

/// nur eigene Aufzeichnungen, die neuesten BEHALTEN bleiben
fn aufraeumen(ziel: &PathBuf) {
    let Ok(eintraege) = std::fs::read_dir(ziel) else { return };
    let mut dateien: Vec<(std::time::SystemTime, PathBuf)> = eintraege
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            let eigen = name.starts_with("aufzeichnung-") && name.ends_with(".gsra");
            let zeit = e.metadata().ok()?.modified().ok()?;
            (eigen && e.path().is_file()).then_some((zeit, e.path()))
        })
        .collect();
    dateien.sort_by(|a, b| b.0.cmp(&a.0));
    for (_, alt) in dateien.into_iter().skip(BEHALTEN) {
        let _ = std::fs::remove_file(alt);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dateinamen_sind_sicher() {
        assert_eq!(dateiname("2026-11-29-Spa-Rennen"), "aufzeichnung-2026-11-29-Spa-Rennen.gsra");
        assert_eq!(dateiname("..\\..\\Windows\\system32"), "aufzeichnung-Windows-system32.gsra");
        assert_eq!(dateiname("Circuit de Spa-Francorchamps / GT3"), "aufzeichnung-Circuit-de-Spa-Francorchamps-GT3.gsra");
        assert_eq!(dateiname(""), "aufzeichnung-sitzung.gsra");
        assert_eq!(dateiname("aufzeichnung-x"), "aufzeichnung-x.gsra");
        assert!(dateiname(&"a".repeat(500)).len() < 110);
    }

    #[test]
    fn aufraeumen_loescht_nur_eigene_alte() {
        let dir = std::env::temp_dir().join(format!("gsra-test-aufz-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        for i in 0..(BEHALTEN + 3) {
            std::fs::write(dir.join(format!("aufzeichnung-{i:03}.gsra")), b"GSRA").unwrap();
            std::thread::sleep(std::time::Duration::from_millis(5));
        }
        std::fs::write(dir.join("meine-notizen.txt"), b"bleibt").unwrap();
        aufraeumen(&dir);
        let rest: Vec<String> = std::fs::read_dir(&dir).unwrap().flatten().map(|e| e.file_name().to_string_lossy().to_string()).collect();
        assert_eq!(rest.iter().filter(|n| n.ends_with(".gsra")).count(), BEHALTEN);
        assert!(rest.contains(&"meine-notizen.txt".to_string()), "fremde Dateien bleiben");
        assert!(!rest.contains(&"aufzeichnung-000.gsra".to_string()), "die ältesten gehen");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
