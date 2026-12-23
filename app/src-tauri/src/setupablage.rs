//! Setup mit einem Klick in iRacing (Wunsch 23.12.: „Der Nutzer darf nichts Komplexes haben – sobald man draufklickt,
//! muss es direkt in iRacing sein“). Die Webseite in der App lädt eine .sto-Datei aus dem GSRA-Speicher; die App legt sie
//! selbst in den Ordner des Autos: `Dokumente\iRacing\setups\<Auto>\GSRA`. In der Garage ist sie dann sofort auswählbar.
//!
//! Sicherheit:
//! * Nur Dateien aus den beiden Setup-Bereichen des GSRA-Speichers, nur Endung .sto, höchstens 2 MB. Alles andere landet
//!   wie bisher unter „Downloads“.
//! * Der Ordner kommt NIE aus der Adresse, sondern aus einer festen Liste (iracing-ordner.json, 1 Auto → 1–3 Ordner);
//!   der Dateiname wird aus geprüften Zeichen neu gebaut. Vor dem Schreiben wird der echte Pfad geprüft.
//! * Nichts wird überschrieben: Gleiche Datei = schon da, sonst bekommt die neue eine Nummer.

use serde::Serialize;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::Url;

const SPEICHER_HOST: &str = "mqqyvpmddaastacldbyy.supabase.co";
const MAX_GROESSE: u64 = 2 * 1024 * 1024;
const LISTE: &str = include_str!("iracing-ordner.json");
const UNTERORDNER: &str = "GSRA";

/// Ein Setup, wie es die Adresse verrät
#[derive(Debug, PartialEq, Eq)]
pub struct Setup {
    /// Ordner des Autos in iRacing; leer = Auto unbekannt
    pub ordner: Vec<String>,
    /// Dateiname in der Garage, mit Endung
    pub name: String,
}

/// Was die Webseite dazu anzeigt (die Texte stehen dort)
#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Meldung {
    /// "iracing" | "downloads" | "fehler"
    pub art: &'static str,
    pub datei: String,
    /// warum nicht direkt in iRacing: "kein-iracing" | "auto-unbekannt" | "datei"
    #[serde(skip_serializing_if = "Option::is_none")]
    pub grund: Option<&'static str>,
}

fn liste() -> BTreeMap<String, Vec<String>> {
    serde_json::from_str(LISTE).unwrap_or_default()
}

/// Datum aus Millisekunden seit 1970 (UTC) als „2026-12-23 1841“
fn datum(ms: u64) -> String {
    let s = ms / 1000;
    let (tage, rest) = ((s / 86_400) as i64, s % 86_400);
    // Tage → Jahr, Monat, Tag (gregorianisch, Verfahren von Howard Hinnant)
    let z = tage + 719_468;
    let aera = z.div_euclid(146_097);
    let t = z.rem_euclid(146_097);
    let j = (t - t / 1_460 + t / 36_524 - t / 146_096) / 365;
    let tj = t - (365 * j + j / 4 - j / 100);
    let mp = (5 * tj + 2) / 153;
    let tag = tj - (153 * mp + 2) / 5 + 1;
    let monat = if mp < 10 { mp + 3 } else { mp - 9 };
    let jahr = j + aera * 400 + i64::from(monat <= 2);
    format!("{jahr:04}-{monat:02}-{tag:02} {:02}{:02}", rest / 3_600, rest % 3_600 / 60)
}

/// Ist das ein iRacing-Setup aus dem GSRA-Speicher? (Dateiname der Webseite: `iRacing_<Auto>_<Strecke>_<Zeit>.sto`)
pub fn erkennen(url: &Url) -> Option<Setup> {
    if url.scheme() != "https" || url.host_str() != Some(SPEICHER_HOST) || url.port().is_some() {
        return None;
    }
    let teile: Vec<&str> = url.path_segments()?.collect();
    let (person, datei) = match teile.as_slice() {
        ["storage", "v1", "object", "public", "setups", p, d] | ["storage", "v1", "object", "sign", "setups-pro", p, d] => (*p, *d),
        _ => return None,
    };
    if person.len() != 36 || !person.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-') {
        return None;
    }
    if datei.len() > 220 || !datei.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-')) || datei.contains("..") {
        return None;
    }
    let kern = datei.strip_prefix("iRacing_")?.strip_suffix(".sto")?;
    let (kern, zeit) = kern.rsplit_once('_')?;
    if zeit.len() != 13 || !zeit.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    // längster passender Name zuerst („BMW_M4_GT4_EVO“ vor „BMW_M4_GT4“)
    let treffer = liste().into_iter().filter(|(k, _)| kern.strip_prefix(k.as_str()).is_some_and(|r| r.starts_with('_'))).max_by_key(|(k, _)| k.len());
    let (ordner, strecke) = match treffer {
        Some((k, o)) => (o, &kern[k.len() + 1..]),
        None => (Vec::new(), kern),
    };
    let strecke: String = strecke.replace('_', " ").trim_matches(['.', ' ']).chars().take(70).collect();
    let strecke = if strecke.is_empty() { "Setup".to_string() } else { strecke };
    Some(Setup { ordner, name: format!("{} {}.sto", strecke.trim_end(), datum(zeit.parse().ok()?)) })
}

/// Freier Platz für den Download, bevor die Datei an ihren Ort kommt
pub fn zwischenplatz(temp: &Path) -> std::io::Result<PathBuf> {
    static NR: AtomicU64 = AtomicU64::new(0);
    let ordner = temp.join("gsra-setups");
    std::fs::create_dir_all(&ordner)?;
    let jetzt = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
    Ok(ordner.join(format!("{jetzt}-{}-{}.sto", std::process::id(), NR.fetch_add(1, Ordering::Relaxed))))
}

/// Schreibt die Datei in den Ordner, ohne etwas zu überschreiben; liefert den Dateinamen
fn schreiben(ordner: &Path, name: &str, inhalt: &[u8]) -> std::io::Result<String> {
    use std::io::Write;
    let stamm = name.strip_suffix(".sto").unwrap_or(name);
    for nr in 1..=50 {
        let name = if nr == 1 { format!("{stamm}.sto") } else { format!("{stamm} ({nr}).sto") };
        let ziel = ordner.join(&name);
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&ziel) {
            Ok(mut f) => {
                f.write_all(inhalt)?;
                return Ok(name);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {
                if std::fs::read(&ziel).is_ok_and(|da| da == inhalt) {
                    return Ok(name); // genau dieses Setup liegt schon da
                }
            }
            Err(e) => return Err(e),
        }
    }
    Err(std::io::Error::other("kein freier Name"))
}

/// In die Ordner des Autos legen. Err = Grund, warum es nicht geht (dann nach „Downloads“)
fn in_iracing(dokumente: &Path, s: &Setup, inhalt: &[u8]) -> Result<String, &'static str> {
    let iracing = dokumente.join("iRacing");
    if !iracing.is_dir() {
        return Err("kein-iracing");
    }
    if s.ordner.is_empty() {
        return Err("auto-unbekannt");
    }
    let setups = iracing.join("setups");
    std::fs::create_dir_all(&setups).map_err(|_| "datei")?;
    let basis = setups.canonicalize().map_err(|_| "datei")?;
    // Autos, die iRacing hier schon angelegt hat; sonst alle, die zu diesem Namen gehören
    let da: Vec<&String> = s.ordner.iter().filter(|o| setups.join(o).is_dir()).collect();
    let ziele = if da.is_empty() { s.ordner.iter().collect() } else { da };
    let mut name = None;
    for o in ziele {
        let ordner = setups.join(o).join(UNTERORDNER);
        std::fs::create_dir_all(&ordner).map_err(|_| "datei")?;
        // keine Verknüpfung nach draußen
        if !ordner.canonicalize().is_ok_and(|p| p.starts_with(&basis)) {
            return Err("datei");
        }
        name = Some(schreiben(&ordner, &s.name, inhalt).map_err(|_| "datei")?);
    }
    name.ok_or("datei")
}

/// Fertig geladene Datei an ihren Ort bringen; die Zwischendatei ist danach weg
pub fn ablegen(dokumente: Option<&Path>, downloads: Option<&Path>, zwischen: &Path, s: &Setup) -> Meldung {
    let fehler = || Meldung { art: "fehler", datei: s.name.clone(), grund: None };
    let groesse = std::fs::metadata(zwischen).map(|m| if m.is_file() { m.len() } else { 0 }).unwrap_or(0);
    let inhalt = if (1..=MAX_GROESSE).contains(&groesse) { std::fs::read(zwischen).ok() } else { None };
    let _ = std::fs::remove_file(zwischen);
    let Some(inhalt) = inhalt else { return fehler() };
    let grund = match dokumente.map(|d| in_iracing(d, s, &inhalt)).unwrap_or(Err("kein-iracing")) {
        Ok(datei) => return Meldung { art: "iracing", datei, grund: None },
        Err(g) => g,
    };
    match downloads.map(|d| schreiben(d, &s.name, &inhalt)) {
        Some(Ok(datei)) => Meldung { art: "downloads", datei, grund: Some(grund) },
        _ => fehler(),
    }
}

/// Jeder andere Download (Anhang, Bild …): nur sagen, wo er liegt – das Fenster von Windows entfällt durch die eigene Ablage
pub fn anderer(pfad: Option<&Path>, erfolg: bool) -> Meldung {
    let datei: String = pfad.and_then(|p| p.file_name()).and_then(|n| n.to_str()).unwrap_or("").chars().take(120).collect();
    Meldung { art: if erfolg { "downloads" } else { "fehler" }, datei, grund: None }
}

#[cfg(test)]
mod tests {
    use super::*;

    const PERSON: &str = "0b9c7a52-1111-4222-8333-944445555666";
    fn u(s: &str) -> Url {
        s.parse().unwrap()
    }
    fn frei(datei: &str) -> Url {
        u(&format!("https://{SPEICHER_HOST}/storage/v1/object/public/setups/{PERSON}/{datei}"))
    }
    /// eigener leerer Ordner je Test
    fn ort(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("gsra-setupablage-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&p);
        std::fs::create_dir_all(&p).unwrap();
        p
    }
    fn laden(o: &Path, inhalt: &[u8]) -> PathBuf {
        let z = zwischenplatz(o).unwrap();
        std::fs::write(&z, inhalt).unwrap();
        z
    }

    #[test]
    fn setup_wird_am_dateinamen_erkannt() {
        let s = erkennen(&frei("iRacing_Ferrari_296_GT3_Autodromo_Nazionale_di_Monza_Grand_Prix_1798047000000.sto")).unwrap();
        assert_eq!(s, Setup { ordner: vec!["ferrari296gt3".into()], name: "Autodromo Nazionale di Monza Grand Prix 2026-12-23 1730.sto".into() });
        // Pro Setup mit Unterschrift in der Adresse
        let pro = u(&format!("https://{SPEICHER_HOST}/storage/v1/object/sign/setups-pro/{PERSON}/iRacing_BMW_M4_GT4_EVO_Spa_1798047000000.sto?token=abc&download=x.sto"));
        assert_eq!(erkennen(&pro).unwrap().ordner, vec!["bmwm4evogt4"], "längster Name gewinnt");
        assert_eq!(erkennen(&frei("iRacing_BMW_M4_GT4_Spa_1798047000000.sto")).unwrap().ordner, vec!["bmwm4gt4"]);
        assert_eq!(erkennen(&frei("iRacing_Lotus_79_Monza_1798047000000.sto")).unwrap(), Setup { ordner: vec![], name: "Lotus 79 Monza 2026-12-23 1730.sto".into() });
    }

    #[test]
    fn fremdes_und_schadhaftes_wird_nie_als_setup_behandelt() {
        for d in [
            "iRacing_Ferrari_296_GT3_Monza_1798047000000.exe",
            "iRacing_Ferrari_296_GT3_Monza_1798047000000.sto.exe",
            "iRacing_Ferrari_296_GT3_Monza_17980.sto",
            "iRacing_Ferrari_296_GT3_..%5C..%5Cboese_1798047000000.sto",
            "iRacing_Ferrari_296_GT3_%2e%2e_1798047000000.sto",
            "ACC_Ferrari_296_GT3_Monza_1798047000000.sto",
            "iRacing_.sto",
            "",
        ] {
            assert_eq!(erkennen(&frei(d)), None, "{d}");
        }
        for a in [
            format!("https://boese.example/storage/v1/object/public/setups/{PERSON}/iRacing_Ferrari_296_GT3_Monza_1798047000000.sto"),
            format!("http://{SPEICHER_HOST}/storage/v1/object/public/setups/{PERSON}/iRacing_Ferrari_296_GT3_Monza_1798047000000.sto"),
            format!("https://{SPEICHER_HOST}:8443/storage/v1/object/public/setups/{PERSON}/iRacing_Ferrari_296_GT3_Monza_1798047000000.sto"),
            format!("https://{SPEICHER_HOST}/storage/v1/object/public/chat/{PERSON}/iRacing_Ferrari_296_GT3_Monza_1798047000000.sto"),
            format!("https://{SPEICHER_HOST}/storage/v1/object/public/setups/x/iRacing_Ferrari_296_GT3_Monza_1798047000000.sto"),
        ] {
            assert_eq!(erkennen(&u(&a)), None, "{a}");
        }
    }

    #[test]
    fn liste_enthaelt_nur_schlichte_ordnernamen() {
        let l = liste();
        assert!(l.len() > 70, "Liste lesbar: {}", l.len());
        for (k, o) in &l {
            assert!(!k.is_empty() && k.len() <= 60 && !o.is_empty() && o.len() <= 3, "{k}");
            for x in o {
                assert!(!x.is_empty() && x.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b' '), "{k}: {x}");
            }
        }
    }

    #[test]
    fn setup_landet_im_ordner_des_autos_und_ueberschreibt_nichts() {
        let o = ort("ablage");
        std::fs::create_dir_all(o.join("iRacing/setups/ferrari296gt3")).unwrap();
        let s = Setup { ordner: vec!["ferrari296gt3".into()], name: "Monza 2026-12-23 1730.sto".into() };
        let ziel = o.join("iRacing/setups/ferrari296gt3/GSRA");
        let z = laden(&o, b"setup-a");
        let m = ablegen(Some(&o), Some(&o), &z, &s);
        assert_eq!((m.art, m.datei.as_str()), ("iracing", "Monza 2026-12-23 1730.sto"));
        assert_eq!(std::fs::read(ziel.join("Monza 2026-12-23 1730.sto")).unwrap(), b"setup-a");
        assert!(!z.exists(), "Zwischendatei weg");
        // noch einmal dasselbe: bleibt eine Datei
        assert_eq!(ablegen(Some(&o), Some(&o), &laden(&o, b"setup-a"), &s).datei, "Monza 2026-12-23 1730.sto");
        assert_eq!(std::fs::read_dir(&ziel).unwrap().count(), 1);
        // vom Fahrer geändert: das eigene bleibt, das neue bekommt eine Nummer
        std::fs::write(ziel.join("Monza 2026-12-23 1730.sto"), b"vom Fahrer angepasst").unwrap();
        assert_eq!(ablegen(Some(&o), Some(&o), &laden(&o, b"setup-a"), &s).datei, "Monza 2026-12-23 1730 (2).sto");
        assert_eq!(std::fs::read(ziel.join("Monza 2026-12-23 1730.sto")).unwrap(), b"vom Fahrer angepasst");
        let _ = std::fs::remove_dir_all(&o);
    }

    #[test]
    fn mehrere_moegliche_autos_nur_vorhandene() {
        let o = ort("mehrere");
        std::fs::create_dir_all(o.join("iRacing/setups/bmwm2g87")).unwrap();
        let s = Setup { ordner: vec!["bmwm2csr".into(), "bmwm2g87".into()], name: "Spa.sto".into() };
        assert_eq!(ablegen(Some(&o), None, &laden(&o, b"x"), &s).art, "iracing");
        assert!(o.join("iRacing/setups/bmwm2g87/GSRA/Spa.sto").is_file());
        assert!(!o.join("iRacing/setups/bmwm2csr").exists(), "kein Ordner für ein Auto, das es hier nicht gibt");
        let _ = std::fs::remove_dir_all(&o);
    }

    #[test]
    fn ohne_iracing_oder_bei_unbekanntem_auto_nach_downloads() {
        let o = ort("downloads");
        let (dok, down) = (o.join("dok"), o.join("down"));
        std::fs::create_dir_all(&dok).unwrap();
        std::fs::create_dir_all(&down).unwrap();
        let s = Setup { ordner: vec!["ferrari296gt3".into()], name: "Monza.sto".into() };
        let m = ablegen(Some(&dok), Some(&down), &laden(&o, b"x"), &s);
        assert_eq!((m.art, m.grund), ("downloads", Some("kein-iracing")));
        assert!(!dok.join("iRacing").exists(), "kein iRacing-Ordner aus dem Nichts");
        std::fs::create_dir_all(dok.join("iRacing")).unwrap();
        let m = ablegen(Some(&dok), Some(&down), &laden(&o, b"y"), &Setup { ordner: vec![], name: "Monza.sto".into() });
        assert_eq!((m.art, m.grund, m.datei.as_str()), ("downloads", Some("auto-unbekannt"), "Monza (2).sto"));
        // leer oder zu groß: gar nicht ablegen
        assert_eq!(ablegen(Some(&dok), Some(&down), &laden(&o, b""), &s).art, "fehler");
        assert_eq!(ablegen(Some(&dok), Some(&down), &laden(&o, &vec![0; MAX_GROESSE as usize + 1]), &s).art, "fehler");
        let _ = std::fs::remove_dir_all(&o);
    }

    #[test]
    fn meldung_fuer_andere_downloads() {
        assert_eq!(anderer(Some(Path::new("C:/x/Downloads/bild.png")), true), Meldung { art: "downloads", datei: "bild.png".into(), grund: None });
        assert_eq!(anderer(None, false).art, "fehler");
        assert_eq!(serde_json::to_string(&anderer(None, false)).unwrap(), r#"{"art":"fehler","datei":""}"#);
    }
}
