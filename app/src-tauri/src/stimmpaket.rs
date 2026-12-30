//! KI-Stimmen für den Renningenieur (Wunsch 22.12.: menschlich, ohne Kosten je Satz): Je Stimme eine Datei mit allen
//! festen Ansagen und Rundenzeiten, fertig aufgenommen in der Stimmen-Werkstatt (werkzeuge/stimmen).
//!
//! Aufbau (packen.py): „GSRA“, 4 Byte Länge des Verzeichnisses (Little Endian), Verzeichnis als JSON
//! {"saetze": {Schlüssel: [Anfang, Länge]}}, danach die Töne (Ogg/Opus). „@vorlage“ ist die Stimmprobe (16 Bit, 24 kHz):
//! Damit spricht das kleine Stimm-Modell (stimme.rs) freie Sätze in derselben Stimme.
//!
//! Sicherheit: Geladen wird nur nach Klick, von fester Adresse und mit fester Größe und SHA-256 (beim Laden und vor der
//! Nutzung geprüft). Die Oberfläche nennt nur den Namen einer Stimme aus PAKETE – nie einen Pfad oder eine Adresse.
//! Die Stimmen sind frei erfunden, keine echten Personen; die App nennt sie „KI-Stimmen“.

use crate::aufnahme::referenz_kuerzen;
use crate::sprache::{laden, modell_pruefen, vollstaendig, Datei, Fortschritt};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager, State};

/// Fertige Stimmen: Datei „<Name>.stimme“ und wie sie in der App heißt. Größe und Prüfsumme stehen nach der Aufnahme im
/// Vorab-Release „stimmen-paket-<Nummer>“ (<Name>.json). Solange die Liste leer ist, zeigt die App die Auswahl nicht.
const PAKETE: &[(Datei, &str)] = &[
    (("w-klar-1.stimme", 32_065_456, "58dbfdd0d3c32c471aa1bfa8fd1f60a434a23e5b3a539136a96a179087525b72", RELEASE), "Klar 1 (Frau)"),
    (("w-klar-3.stimme", 26_484_155, "585ad1ddc2aaa6794b5c5faceaf1708affcdde57551207c260a84a81e63cfa9f", RELEASE), "Klar 2 (Frau)"),
    (("w-herzlich-1.stimme", 31_903_900, "3ffb7ec9d7edaa86e7f68ea9ac4fd69cb46568ef3ab6d24e1c32e8feb744ebd4", RELEASE), "Herzlich (Frau)"),
    (("w-wach-8.stimme", 29_333_066, "74709602970a9f9c819d896dae6db1262c5c3c4f2be392879a396c959af23fb8", RELEASE), "Wach (Frau)"),
    (("m-klar-2.stimme", 28_566_640, "2bef708e9089c41d8668ccb9112175a17c52be2b8087b9b6926635f3ad0f1c35", RELEASE), "Klar (Mann)"),
    (("m-warm-2.stimme", 30_759_297, "41218bd845a8d5c9f1002393a21dfbcbef1246d7f4d3a9b023e4d2dc1d3014f8", RELEASE), "Warm (Mann)"),
    (("m-trocken-1.stimme", 29_423_581, "2754c0c851b9e4d19f38d36475a0253327c1d6b579170a32843b306e03f972cc", RELEASE), "Trocken (Mann)"),
];
const RELEASE: &str = "https://github.com/239LeonCharwat239/GSRA_Webseite/releases/download/stimmen-paket-3";
const ENDUNG: &str = ".stimme";
const EREIGNIS: &str = "gsra://stimmpaket-laden";
const VORLAGE: &str = "@vorlage";
const VORLAGE_RATE: i32 = 24_000;

type Ton = Arc<(Vec<f32>, i32)>;

pub struct Paket {
    saetze: HashMap<String, (usize, usize)>,
    vorlage: Ton,
    daten: Vec<u8>,
}

#[derive(serde::Deserialize)]
struct Verzeichnis {
    saetze: HashMap<String, (usize, usize)>,
}

/// Paket prüfen und aufschlagen; None, wenn etwas nicht stimmt (jede Aufnahme muss ganz in der Datei liegen)
fn paket_lesen(mut daten: Vec<u8>) -> Option<Paket> {
    if daten.get(..4)? != b"GSRA" {
        return None;
    }
    let laenge = u32::from_le_bytes(daten.get(4..8)?.try_into().ok()?) as usize;
    let v: Verzeichnis = serde_json::from_slice(daten.get(8..laenge.checked_add(8)?)?).ok()?;
    daten.drain(..8 + laenge);
    if v.saetze.values().any(|(a, l)| *l == 0 || a.checked_add(*l).is_none_or(|e| e > daten.len())) {
        return None;
    }
    let mut saetze = v.saetze;
    let (a, l) = saetze.remove(VORLAGE)?;
    let ton: Vec<f32> = daten[a..a + l].chunks_exact(2).map(|b| f32::from(i16::from_le_bytes([b[0], b[1]])) / 32_768.0).collect();
    let vorlage = Arc::new((referenz_kuerzen(&ton, VORLAGE_RATE as u32), VORLAGE_RATE));
    Some(Paket { saetze, vorlage, daten })
}

#[derive(Default)]
pub struct Stimmpakete {
    offen: Mutex<Option<Arc<Paket>>>,
    laedt: AtomicBool,
}

#[derive(serde::Serialize)]
pub struct Eintrag {
    id: &'static str,
    titel: &'static str,
    groesse_mb: u64,
    installiert: bool,
}

#[derive(serde::Serialize)]
pub struct Liste {
    laedt: bool,
    stimmen: Vec<Eintrag>,
}

fn name(datei: &Datei) -> &'static str {
    datei.0.trim_end_matches(ENDUNG)
}

fn finden(id: &str) -> Result<&'static Datei, String> {
    PAKETE.iter().map(|p| &p.0).find(|d| name(d) == id).ok_or_else(|| "Diese Stimme gibt es nicht.".to_string())
}

/// Jede Stimme hat ihren eigenen Ordner (dort liegt auch der Vermerk der Prüfung)
fn ordner(app: &AppHandle, datei: &Datei) -> Result<PathBuf, String> {
    let basis = app.path().app_local_data_dir().map_err(|_| "Kein Speicherort für die Stimme.".to_string())?;
    Ok(basis.join("ki-stimmen").join(name(datei)))
}

#[tauri::command]
pub fn stimmpakete(app: AppHandle, s: State<'_, Stimmpakete>) -> Result<Liste, String> {
    let mut stimmen = Vec::new();
    for (d, titel) in PAKETE {
        let installiert = vollstaendig(&ordner(&app, d)?, d.0, d.1);
        stimmen.push(Eintrag { id: name(d), titel, groesse_mb: d.1.div_ceil(1_000_000), installiert });
    }
    Ok(Liste { laedt: s.laedt.load(Ordering::SeqCst), stimmen })
}

/// Lädt eine Stimme (nur nach Klick); Fortschritt über „gsra://stimmpaket-laden“
#[tauri::command]
pub fn stimmpaket_installieren(app: AppHandle, s: State<'_, Stimmpakete>, id: String) -> Result<(), String> {
    let d = finden(&id)?;
    let o = ordner(&app, d)?;
    if s.laedt.swap(true, Ordering::SeqCst) {
        return Err("Es wird schon eine Stimme geladen.".into());
    }
    std::thread::spawn(move || {
        let ergebnis = laden(&app, &o, std::slice::from_ref(d), EREIGNIS);
        app.state::<Stimmpakete>().laedt.store(false, Ordering::SeqCst);
        let f = match ergebnis {
            Ok(()) => Fortschritt { prozent: 100, fertig: true, fehler: None },
            Err(e) => Fortschritt { prozent: 0, fertig: false, fehler: Some(e) },
        };
        let _ = app.emit_to("main", EREIGNIS, f);
    });
    Ok(())
}

/// Stimme zum Sprechen öffnen; Antwort: die Schlüssel aller Aufnahmen
#[tauri::command]
pub async fn stimmpaket_oeffnen(app: AppHandle, id: String) -> Result<Vec<String>, String> {
    let d = finden(&id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let o = ordner(&app, d)?;
        modell_pruefen(&o, std::slice::from_ref(d), "bitte die Stimme neu laden.")?;
        let daten = fs::read(o.join(d.0)).map_err(|_| "Die Stimme lässt sich nicht lesen.".to_string())?;
        let p = paket_lesen(daten).ok_or_else(|| "Die Stimme ist beschädigt – bitte neu laden.".to_string())?;
        let schluessel = p.saetze.keys().cloned().collect();
        *app.state::<Stimmpakete>().offen.lock().map_err(|_| "Interner Fehler.".to_string())? = Some(Arc::new(p));
        Ok(schluessel)
    })
    .await
    .map_err(|_| "Interner Fehler.".to_string())?
}

/// Stimme nicht mehr benutzen (gibt den Arbeitsspeicher frei)
#[tauri::command]
pub fn stimmpaket_schliessen(s: State<'_, Stimmpakete>) {
    if let Ok(mut p) = s.offen.lock() {
        *p = None;
    }
}

fn offen(s: &Stimmpakete) -> Result<Arc<Paket>, String> {
    s.offen.lock().map_err(|_| "Interner Fehler.".to_string())?.clone().ok_or_else(|| "Keine KI-Stimme gewählt.".to_string())
}

/// Eine Aufnahme (Ogg/Opus) der geöffneten Stimme
#[tauri::command]
pub fn stimmpaket_ton(s: State<'_, Stimmpakete>, schluessel: String) -> Result<tauri::ipc::Response, String> {
    let p = offen(&s)?;
    let (a, l) = *p.saetze.get(&schluessel).ok_or_else(|| "Diese Aufnahme gibt es nicht.".to_string())?;
    Ok(tauri::ipc::Response::new(p.daten[a..a + l].to_vec()))
}

/// Stimmprobe der geöffneten Stimme für freie Sätze (stimme.rs)
pub fn vorlage(app: &AppHandle) -> Result<Ton, String> {
    Ok(offen(&app.state::<Stimmpakete>())?.vorlage.clone())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// wie packen.py
    fn packen(verzeichnis: &str, daten: &[u8]) -> Vec<u8> {
        let mut b = b"GSRA".to_vec();
        b.extend_from_slice(&(verzeichnis.len() as u32).to_le_bytes());
        b.extend_from_slice(verzeichnis.as_bytes());
        b.extend_from_slice(daten);
        b
    }

    #[test]
    fn paket_aufschlagen() {
        // 5 s Stimmprobe, danach zwei Aufnahmen
        let mut daten: Vec<u8> = (0..24_000 * 5).flat_map(|i| (((i as f32 * 0.05).sin() * 8_000.0) as i16).to_le_bytes()).collect();
        let n = daten.len();
        daten.extend_from_slice(b"OggS-einsOggS-zwei!");
        let v = |zwei: &str| format!(r#"{{"stimme":"w-test-1","titel":"Test","saetze":{{"@vorlage":[0,{n}],"stark":[{n},9],"letzte runde":{zwei}}}}}"#);
        let p = paket_lesen(packen(&v(&format!("[{},10]", n + 9)), &daten)).expect("lesbar");
        let (a, l) = p.saetze["letzte runde"];
        assert_eq!(&p.daten[a..a + l], b"OggS-zwei!");
        assert_eq!(p.saetze.len(), 2, "die Stimmprobe ist keine Ansage");
        assert_eq!(p.vorlage.1, 24_000);
        assert!(p.vorlage.0.len() > 24_000 * 4 && p.vorlage.0.iter().all(|x| x.abs() < 0.3));

        // zeigt über das Ende hinaus, Überlauf, leer, abgeschnitten, fremde Datei, ohne Stimmprobe
        for schlecht in [format!("[{},11]", n + 9), "[18446744073709551615,10]".to_string(), format!("[{n},0]"), "[-1,5]".to_string()] {
            assert!(paket_lesen(packen(&v(&schlecht), &daten)).is_none(), "{schlecht}");
        }
        let gut = packen(&v(&format!("[{},10]", n + 9)), &daten);
        assert!(paket_lesen(gut[..60].to_vec()).is_none());
        assert!(paket_lesen(b"GSRA\xff\xff\xff\xff{}".to_vec()).is_none());
        assert!(paket_lesen(b"RIFF".to_vec()).is_none());
        assert!(paket_lesen(Vec::new()).is_none());
        assert!(paket_lesen(packen(r#"{"saetze":{"stark":[0,4]}}"#, b"OggS")).is_none());
    }

    #[test]
    fn pakete_sind_fest_angegeben() {
        assert_eq!(PAKETE.len(), 7, "vier Frauen- und drei Männerstimmen");
        for (d, titel) in PAKETE {
            assert!(d.1 > 1_000_000 && d.1 < 40_000_000, "{}", d.0);
            assert!(d.2.len() == 64 && d.2.chars().all(|c| c.is_ascii_hexdigit()));
            assert!(d.3.starts_with("https://github.com/239LeonCharwat239/GSRA_Webseite/releases/download/stimmen-paket-"), "festes Release");
            // der Name wird zum Ordner – nur Kleinbuchstaben, Ziffern und Bindestriche
            assert!(d.0.ends_with(ENDUNG) && name(d).chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-'));
            assert!(!titel.is_empty());
            assert_eq!(PAKETE.iter().filter(|p| p.0 .0 == d.0).count(), 1);
        }
        assert!(finden("../../geheim").is_err());
    }

    /// Echte Pakete prüfen: GSRA_PAKETE=<Ordner mit *.stimme> cargo test echte_pakete -- --ignored --nocapture
    #[test]
    #[ignore = "braucht fertige Pakete"]
    fn echte_pakete() {
        for f in fs::read_dir(std::env::var("GSRA_PAKETE").expect("GSRA_PAKETE")).unwrap().flatten().map(|f| f.path()) {
            if f.extension().is_none_or(|e| e != "stimme") {
                continue;
            }
            let p = paket_lesen(fs::read(&f).unwrap()).expect("lesbar");
            assert!(p.saetze.values().all(|(a, _)| p.daten[*a..].starts_with(b"OggS")));
            println!("{}: {} Aufnahmen, Stimmprobe {:.1} s", f.display(), p.saetze.len(), p.vorlage.0.len() as f32 / 24_000.0);
        }
    }
}
