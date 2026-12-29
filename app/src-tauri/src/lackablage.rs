//! Lackierung mit einem Klick in iRacing (Wunsch 29.12.: „hochladen, ansehen und mit einem Klick ins Spiel legen“).
//!
//! iRacing liest eigene Lackierungen aus `Dokumente\iRacing\paint\<Auto>\car_<Kundennummer>.tga` (24 Bit, 1024 oder 2048
//! Pixel), mit eigener Startnummer im Bild aus `car_num_<…>.tga`, den Glanz aus `car_spec_<…>.tga` (daraus baut iRacing
//! selbst eine `.mip`). Quelle: https://support.iracing.com/support/solutions/articles/31000133480
//!
//! Weg: Die GSRA-Seite in der App rechnet das Bild um und „lädt“ ein Paket herunter (blob:-Adresse der Seite). Die App
//! nimmt es an einem Zwischenplatz entgegen, prüft es hier Byte für Byte und legt die Dateien an ihren Ort.
//!
//! Sicherheit:
//! * Nur Pakete, die eine GSRA-Seite selbst erzeugt hat; keine Adresse und kein Pfad daraus wird je benutzt.
//! * Der Ordner ist ein schlichter Name aus der festen Liste oder einer, den iRacing hier schon angelegt hat; die Dateinamen
//!   baut die App selbst aus der Kundennummer. Vor dem Schreiben wird der echte Pfad geprüft.
//! * Bilder werden vollständig geprüft (Kopf, Größe, jeder Block) – iRacing bekommt nie eine kaputte Datei.
//! * Eigene Dateien des Fahrers gehen nie verloren: Sie wandern nach `paint\GSRA-Sicherung` und kommen mit „Aus dem Spiel
//!   nehmen“ zurück.

use crate::anmeldung::WEBSEITE;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::{AppHandle, Manager, Url};

const KENNUNG: &[u8] = b"GSRALACK1\n";
const MAX_PAKET: u64 = 40 * 1024 * 1024;
const LISTE: &str = include_str!("iracing-ordner.json");
const SICHERUNG: &str = "GSRA-Sicherung";
const ZWISCHEN: &str = "gsra-lack";

/// Was die Seite möchte (der Kopf des Pakets)
#[derive(Debug, Deserialize)]
struct Auftrag {
    /// "legen" | "weg"
    tat: String,
    ordner: String,
    #[serde(default)]
    id: String,
    #[serde(default)]
    titel: String,
    #[serde(default)]
    eigene_nummer: bool,
    /// iRacing-Kundennummer, wenn die Person sie auf der Seite eingetippt hat
    #[serde(default)]
    nummer: Option<u32>,
}

/// Antwort an die Seite; die Texte dazu stehen dort
#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Antwort {
    /// "liegt" | "weg" | "nummer" (Kundennummer fehlt) | "fehler"
    pub art: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub grund: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub nummer: Option<u32>,
    /// iRacing läuft gerade und wurde gebeten, die Bilder neu zu laden
    pub neu_geladen: bool,
    /// Eigene Dateien des Fahrers wurden gesichert
    pub gesichert: bool,
    pub stand: BTreeMap<String, Gelegt>,
}

/// Was die App je Auto ins Spiel gelegt hat
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct Gelegt {
    pub id: String,
    pub titel: String,
    /// Dateiname → Prüfsumme; so erkennt die App ihre eigenen Dateien wieder
    dateien: BTreeMap<String, String>,
    /// Dateiname → Name in der Sicherung
    sicherung: BTreeMap<String, String>,
}

fn ordner_ok(o: &str) -> bool {
    let rand = |b: Option<u8>| b.is_some_and(|b| b.is_ascii_lowercase() || b.is_ascii_digit());
    o.len() <= 60 && rand(o.bytes().next()) && rand(o.bytes().last()) && o.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || matches!(b, b' ' | b'_' | b'-'))
}

fn bekannt(o: &str) -> bool {
    let liste: BTreeMap<String, Vec<String>> = serde_json::from_str(LISTE).unwrap_or_default();
    liste.values().any(|v| v.iter().any(|x| x == o))
}

/// Ein Paket der GSRA-Seite? (Adresse, die die Seite selbst erzeugt hat, und der feste Dateiname)
pub fn ist_paket(url: &Url, ziel: &Path) -> bool {
    url.scheme() == "blob"
        && url.path().starts_with(&format!("{WEBSEITE}/"))
        && ziel.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.starts_with("gsra-lackierung") && n.ends_with(".gsralack"))
}

pub fn zwischenplatz(temp: &Path) -> std::io::Result<PathBuf> {
    static NR: AtomicU64 = AtomicU64::new(0);
    let ordner = temp.join(ZWISCHEN);
    std::fs::create_dir_all(&ordner)?;
    let jetzt = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
    Ok(ordner.join(format!("{jetzt}-{}-{}.gsralack", std::process::id(), NR.fetch_add(1, Ordering::Relaxed))))
}

/// Liegt diese fertige Datei an unserem Zwischenplatz?
pub fn am_zwischenplatz(p: &Path) -> bool {
    p.extension().is_some_and(|e| e == "gsralack") && p.parent().is_some_and(|o| o.ends_with(ZWISCHEN))
}

/// TGA vollständig prüfen: Farbbild mit 24 Bit, 1024² oder 2048², unkomprimiert oder RLE, ohne Rest und ohne Lücke
fn tga_ok(b: &[u8]) -> bool {
    if b.len() < 18 || b[0] != 0 || b[1] != 0 || !matches!(b[2], 2 | 10) || b[16] != 24 || b[17] & 0xDF != 0 {
        return false;
    }
    let (breite, hoehe) = (u16::from_le_bytes([b[12], b[13]]) as usize, u16::from_le_bytes([b[14], b[15]]) as usize);
    if breite != hoehe || !matches!(breite, 1024 | 2048) {
        return false;
    }
    let punkte = breite * hoehe;
    if b[2] == 2 {
        return b.len() == 18 + punkte * 3;
    }
    let (mut i, mut n) = (18, 0);
    while n < punkte {
        let Some(&k) = b.get(i) else { return false };
        let zahl = (k & 0x7F) as usize + 1;
        i += 1 + if k & 0x80 != 0 { 3 } else { zahl * 3 };
        n += zahl;
    }
    n == punkte && i == b.len()
}

/// Paket → Auftrag und Bilder (Auto, Glanz)
fn auspacken(paket: &[u8]) -> Option<(Auftrag, Vec<&[u8]>)> {
    let mut rest = paket.strip_prefix(KENNUNG)?;
    let mut teil = |max: usize| -> Option<&[u8]> {
        let (l, r) = rest.split_at_checked(4)?;
        let laenge = u32::from_le_bytes([l[0], l[1], l[2], l[3]]) as usize;
        if laenge > max {
            return None;
        }
        let (t, r) = r.split_at_checked(laenge)?;
        rest = r;
        Some(t)
    };
    let auftrag: Auftrag = serde_json::from_slice(teil(4_000)?).ok()?;
    let mut bilder = Vec::new();
    for _ in 0..2 {
        bilder.push(teil(MAX_PAKET as usize)?);
    }
    rest.is_empty().then_some((auftrag, bilder))
}

fn summe(b: &[u8]) -> String {
    Sha256::digest(b).iter().take(16).map(|x| format!("{x:02x}")).collect()
}

fn stand_datei(paint: &Path) -> PathBuf {
    paint.join(SICHERUNG).join("stand.json")
}

fn stand_lesen(paint: &Path) -> BTreeMap<String, Gelegt> {
    std::fs::read(stand_datei(paint)).ok().filter(|b| b.len() < 1_000_000).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

fn stand_schreiben(paint: &Path, stand: &BTreeMap<String, Gelegt>) -> std::io::Result<()> {
    std::fs::create_dir_all(paint.join(SICHERUNG))?;
    schreiben(&stand_datei(paint), &serde_json::to_vec_pretty(stand).unwrap_or_default())
}

/// Erst daneben schreiben, dann umbenennen: iRacing sieht nie eine halbe Datei
fn schreiben(ziel: &Path, inhalt: &[u8]) -> std::io::Result<()> {
    let neu = ziel.with_extension("gsra-neu");
    std::fs::write(&neu, inhalt)?;
    std::fs::rename(&neu, ziel).inspect_err(|_| {
        let _ = std::fs::remove_file(&neu);
    })
}

/// Hat die App diese Datei hingelegt? Die `.mip` rechnet iRacing aus unserem Glanz aus, ihre Prüfsumme kennt die App nicht
fn unsere(g: &Gelegt, name: &str, pfad: &Path) -> bool {
    match g.dateien.get(name).map(String::as_str) {
        Some("*") => true,
        Some(s) => std::fs::read(pfad).is_ok_and(|b| summe(&b) == s),
        None => false,
    }
}

/// Alles, was iRacing für dieses Auto und diese Kundennummer liest
fn namen(n: u32) -> [String; 4] {
    [format!("car_{n}.tga"), format!("car_num_{n}.tga"), format!("car_spec_{n}.tga"), format!("car_spec_{n}.mip")]
}

/// Ordner des Autos, geprüft (keine Verknüpfung nach draußen)
fn auto_ordner(dokumente: &Path, ordner: &str) -> Result<(PathBuf, PathBuf), &'static str> {
    let iracing = dokumente.join("iRacing");
    if !iracing.is_dir() {
        return Err("kein-iracing");
    }
    let paint = iracing.join("paint");
    if !ordner_ok(ordner) || !(bekannt(ordner) || paint.join(ordner).is_dir()) {
        return Err("auto-unbekannt");
    }
    let auto = paint.join(ordner);
    std::fs::create_dir_all(&auto).map_err(|_| "datei")?;
    let basis = paint.canonicalize().map_err(|_| "datei")?;
    if auto.canonicalize().ok().as_deref().and_then(Path::parent) != Some(basis.as_path()) {
        return Err("datei");
    }
    Ok((paint, auto))
}

/// Datei des Fahrers in die Sicherung legen; liefert ihren Namen dort
fn sichern(paint: &Path, ordner: &str, name: &str) -> std::io::Result<String> {
    let platz = paint.join(SICHERUNG).join(ordner);
    std::fs::create_dir_all(&platz)?;
    let (stamm, endung) = name.rsplit_once('.').unwrap_or((name, "tga"));
    for nr in 1..=500 {
        let neu = if nr == 1 { name.to_string() } else { format!("{stamm} ({nr}).{endung}") };
        if !platz.join(&neu).exists() {
            std::fs::rename(paint.join(ordner).join(name), platz.join(&neu))?;
            return Ok(neu);
        }
    }
    Err(std::io::Error::other("kein freier Name"))
}

/// Lackierung ablegen; true = eigene Dateien des Fahrers wurden gesichert
fn legen(dokumente: &Path, a: &Auftrag, bild: &[u8], glanz: Option<&[u8]>, nummer: u32) -> Result<bool, &'static str> {
    if !tga_ok(bild) || glanz.is_some_and(|g| !tga_ok(g)) {
        return Err("bild");
    }
    let (paint, auto) = auto_ordner(dokumente, &a.ordner)?;
    let mut stand = stand_lesen(&paint);
    let alt = stand.remove(&a.ordner).unwrap_or_default();
    let mut neu = Gelegt { id: a.id.chars().filter(|c| c.is_ascii_hexdigit() || *c == '-').take(36).collect(), titel: a.titel.chars().filter(|c| !c.is_control()).take(60).collect(), sicherung: alt.sicherung.clone(), ..Default::default() };
    let mut gesichert = false;
    // Startnummer schon im Bild: iRacing nimmt die „num“-Datei, sobald eigene Nummern eingeschaltet sind, sonst die andere
    let inhalt: [Option<&[u8]>; 4] = [Some(bild), a.eigene_nummer.then_some(bild), glanz, None];
    // 1. Platz machen: Unsere alte Fassung weg, Eigenes in die Sicherung
    for name in namen(nummer) {
        let pfad = auto.join(&name);
        if !pfad.is_file() {
            continue;
        }
        if unsere(&alt, &name, &pfad) {
            std::fs::remove_file(&pfad).map_err(|_| "datei")?;
        } else {
            let platz = sichern(&paint, &a.ordner, &name).map_err(|_| "datei")?;
            neu.sicherung.insert(name, platz);
            gesichert = true;
            // sofort merken: Auch wenn gleich etwas schiefgeht, findet „Aus dem Spiel nehmen“ die Datei wieder
            stand.insert(a.ordner.clone(), Gelegt { sicherung: neu.sicherung.clone(), ..alt.clone() });
            stand_schreiben(&paint, &stand).map_err(|_| "datei")?;
        }
    }
    // Andere Kundennummer als beim letzten Mal: die alten Dateien der App nicht liegen lassen
    for name in alt.dateien.keys().filter(|n| !namen(nummer).contains(n)) {
        let pfad = auto.join(name);
        if pfad.is_file() && unsere(&alt, name, &pfad) {
            let _ = std::fs::remove_file(&pfad);
        }
    }
    // 2. Neu schreiben
    for (name, b) in namen(nummer).into_iter().zip(inhalt) {
        if let Some(b) = b {
            schreiben(&auto.join(&name), b).map_err(|_| "datei")?;
            neu.dateien.insert(name, summe(b));
        } else if name.ends_with(".mip") && glanz.is_some() {
            neu.dateien.insert(name, "*".into());
        }
    }
    stand.insert(a.ordner.clone(), neu);
    stand_schreiben(&paint, &stand).map_err(|_| "datei")?;
    Ok(gesichert)
}

/// Wieder herausnehmen und zurücklegen, was vorher da war
fn wegnehmen(dokumente: &Path, ordner: &str) -> Result<(), &'static str> {
    let (paint, auto) = auto_ordner(dokumente, ordner)?;
    let mut stand = stand_lesen(&paint);
    let Some(alt) = stand.get(ordner).cloned() else { return Ok(()) };
    for name in alt.dateien.keys() {
        let pfad = auto.join(name);
        if pfad.is_file() && unsere(&alt, name, &pfad) {
            std::fs::remove_file(&pfad).map_err(|_| "datei")?;
        }
    }
    for (name, platz) in &alt.sicherung {
        let (von, nach) = (paint.join(SICHERUNG).join(ordner).join(platz), auto.join(name));
        if von.is_file() && !nach.exists() {
            std::fs::rename(&von, &nach).map_err(|_| "datei")?;
        }
    }
    stand.remove(ordner);
    stand_schreiben(&paint, &stand).map_err(|_| "datei")
}

/// Kundennummer dieser Person: gerade in iRacing angemeldet → beim letzten Mal gemerkt → neueste Telemetrie-Datei
fn nummer_finden(app: &AppHandle) -> Option<u32> {
    let datei = app.path().app_config_dir().ok()?.join("iracing-nummer.txt");
    crate::probezeit::iracing_nummer()
        .or_else(|| std::fs::read_to_string(&datei).ok()?.trim().parse().ok().filter(|n| *n > 0))
        .or_else(|| crate::telemetriedateien::kundennummer(app))
}

fn nummer_merken(app: &AppHandle, n: u32) {
    if let Ok(o) = app.path().app_config_dir() {
        let _ = std::fs::create_dir_all(&o);
        let _ = std::fs::write(o.join("iracing-nummer.txt"), n.to_string());
    }
}

/// Stand für die Seite: welche Lackierung liegt in welchem Auto (ohne Dateinamen, die braucht sie nicht)
pub fn stand(app: &AppHandle) -> BTreeMap<String, Gelegt> {
    let Ok(d) = app.path().document_dir() else { return BTreeMap::new() };
    kurz(stand_lesen(&d.join("iRacing").join("paint")))
}

fn kurz(stand: BTreeMap<String, Gelegt>) -> BTreeMap<String, Gelegt> {
    stand.into_iter().filter(|(o, g)| ordner_ok(o) && !g.id.is_empty()).map(|(o, g)| (o, Gelegt { id: g.id, titel: g.titel, ..Default::default() })).collect()
}

/// Fertig empfangenes Paket ausführen; die Zwischendatei ist danach weg
pub fn ausfuehren(app: &AppHandle, zwischen: &Path) -> Antwort {
    let groesse = std::fs::metadata(zwischen).map(|m| if m.is_file() { m.len() } else { 0 }).unwrap_or(0);
    let paket = if (1..=MAX_PAKET).contains(&groesse) { std::fs::read(zwischen).ok() } else { None };
    let _ = std::fs::remove_file(zwischen);
    let mut antwort = Antwort { art: "fehler", grund: Some("datei"), nummer: None, neu_geladen: false, gesichert: false, stand: BTreeMap::new() };
    let Some((a, bilder)) = paket.as_deref().and_then(auspacken) else {
        antwort.grund = Some("bild");
        return antwort;
    };
    let Ok(dokumente) = app.path().document_dir() else { return antwort };
    let ergebnis = match a.tat.as_str() {
        "weg" => wegnehmen(&dokumente, &a.ordner).map(|_| "weg"),
        "legen" => {
            // Läuft iRacing, zählt immer die Nummer von dort; sonst die eingetippte, sonst die gemerkte
            let nummer = crate::probezeit::iracing_nummer().or(a.nummer.filter(|n| (1..=99_999_999).contains(n))).or_else(|| nummer_finden(app));
            match nummer {
                None if !dokumente.join("iRacing").is_dir() => Err("kein-iracing"),
                None => {
                    antwort.art = "nummer";
                    antwort.grund = None;
                    return antwort;
                }
                Some(n) => legen(&dokumente, &a, bilder[0], Some(bilder[1]).filter(|g| !g.is_empty()), n).map(|gesichert| {
                    nummer_merken(app, n);
                    antwort.nummer = Some(n);
                    antwort.gesichert = gesichert;
                    "liegt"
                }),
            }
        }
        _ => Err("datei"),
    };
    match ergebnis {
        Ok(art) => {
            antwort.art = art;
            antwort.grund = None;
            antwort.neu_geladen = crate::simulation::iracing_laeuft() && crate::simbefehl::bilder_neu_laden().is_ok();
        }
        Err(g) => antwort.grund = Some(g),
    }
    antwort.stand = stand(app);
    antwort
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ort(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("gsra-lackablage-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&p);
        std::fs::create_dir_all(p.join("iRacing")).unwrap();
        p
    }
    /// Einfarbiges TGA (RLE), 1024 × 1024
    fn tga(farbe: u8) -> Vec<u8> {
        let mut b = vec![0, 0, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4, 0, 4, 24, 0];
        for _ in 0..1024 * 8 {
            b.extend([0xFF, farbe, farbe, farbe]);
        }
        b
    }
    fn auftrag(ordner: &str, nr: bool) -> Auftrag {
        Auftrag { tat: "legen".into(), ordner: ordner.into(), id: "0b9c7a52-1111-4222-8333-944445555666".into(), titel: "Blauer Blitz".into(), eigene_nummer: nr, nummer: None }
    }
    fn paket(json: &str, bilder: &[&[u8]]) -> Vec<u8> {
        let mut p = KENNUNG.to_vec();
        for t in std::iter::once(json.as_bytes()).chain(bilder.iter().copied()) {
            p.extend((t.len() as u32).to_le_bytes());
            p.extend(t);
        }
        p
    }
    fn dateien(o: &Path) -> Vec<String> {
        let mut l: Vec<String> = std::fs::read_dir(o).map(|d| d.flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect()).unwrap_or_default();
        l.sort();
        l
    }

    #[test]
    fn nur_pakete_der_gsra_seite() {
        let u = |s: &str| s.parse::<Url>().unwrap();
        let ziel = Path::new("C:/x/Downloads/gsra-lackierung.gsralack");
        assert!(ist_paket(&u(&format!("blob:{WEBSEITE}/0b9c7a52")), ziel));
        assert!(ist_paket(&u(&format!("blob:{WEBSEITE}/0b9c7a52")), Path::new("C:/x/Downloads/gsra-lackierung (1).gsralack")));
        assert!(!ist_paket(&u("blob:https://boese.example/0b9c7a52"), ziel));
        assert!(!ist_paket(&u(&format!("{WEBSEITE}/gsra-lackierung.gsralack")), ziel));
        assert!(!ist_paket(&u(&format!("blob:{WEBSEITE}/0b9c7a52")), Path::new("C:/x/Downloads/bild.png")));
        assert!(am_zwischenplatz(&zwischenplatz(&std::env::temp_dir()).unwrap()));
        assert!(!am_zwischenplatz(ziel));
    }

    #[test]
    fn bilder_werden_vollstaendig_geprueft() {
        let gut = tga(9);
        assert!(tga_ok(&gut));
        let mit = |stelle: usize, wert: u8| {
            let mut b = gut.clone();
            b[stelle] = wert;
            b
        };
        for (was, b) in [("32 Bit", mit(16, 32)), ("Farbtabelle", mit(1, 1)), ("andere Art", mit(2, 11)), ("Breite", mit(13, 5)), ("Kennungsfeld", mit(0, 200)), ("gespiegelt", mit(17, 0x10)), ("zu kurz", gut[..gut.len() - 1].to_vec()), ("Rest dahinter", [&gut[..], &[0]].concat()), ("Block läuft über", mit(18, 0x7F)), ("leer", vec![])] {
            assert!(!tga_ok(&b), "{was}");
        }
        // unkomprimiert, oben beginnend
        let mut roh = vec![0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4, 0, 4, 24, 0x20];
        roh.resize(18 + 1024 * 1024 * 3, 7);
        assert!(tga_ok(&roh));
        roh.push(0);
        assert!(!tga_ok(&roh));
    }

    #[test]
    fn paket_auspacken() {
        let t = tga(1);
        let p = paket(r#"{"tat":"legen","ordner":"ferrari296gt3","nummer":123}"#, &[&t, b""]);
        let (a, b) = auspacken(&p).unwrap();
        assert_eq!((a.tat.as_str(), a.ordner.as_str(), a.nummer, b[0].len(), b[1].len()), ("legen", "ferrari296gt3", Some(123), t.len(), 0));
        assert!(auspacken(&p[..p.len() - 1]).is_none(), "abgeschnitten");
        assert!(auspacken(&[&p[..], b"x"].concat()).is_none(), "Rest dahinter");
        assert!(auspacken(b"PK\x03\x04").is_none());
        assert!(auspacken(&paket(r#"{"tat":"legen","ordner":"x","nummer":-5}"#, &[b"", b""])).is_none(), "keine Nummer");
        let mut riesig = KENNUNG.to_vec();
        riesig.extend(u32::MAX.to_le_bytes());
        assert!(auspacken(&riesig).is_none());
    }

    #[test]
    fn nur_schlichte_ordner() {
        for o in ["ferrari296gt3", "stockcars chevycamarozl12022", "mx5 mx52016"] {
            assert!(ordner_ok(o) && bekannt(o), "{o}");
        }
        for o in ["", "..", "a/b", "a\\b", " vorn", "hinten ", "GROSS", "c:", "a..", "GSRA-Sicherung", "x\0"] {
            assert!(!ordner_ok(o), "{o}");
        }
        let o = ort("ordner");
        assert_eq!(legen(&o, &auftrag("gibt es nicht", false), &tga(1), None, 5), Err("auto-unbekannt"));
        assert!(!o.join("iRacing/paint/gibt es nicht").exists());
        // Autos, die noch nicht in der Liste stehen, die iRacing hier aber schon angelegt hat
        std::fs::create_dir_all(o.join("iRacing/paint/neues auto")).unwrap();
        assert_eq!(legen(&o, &auftrag("neues auto", false), &tga(1), None, 5), Ok(false));
        assert_eq!(legen(&o.join("anderswo"), &auftrag("ferrari296gt3", false), &tga(1), None, 5), Err("kein-iracing"));
        assert_eq!(legen(&o, &auftrag("ferrari296gt3", false), b"kein bild", None, 5), Err("bild"));
        assert!(!o.join("iRacing/paint/ferrari296gt3").exists(), "bei kaputtem Bild bleibt alles, wie es war");
        let _ = std::fs::remove_dir_all(&o);
    }

    #[test]
    fn legen_tauschen_und_zurueck_ohne_verlust() {
        let o = ort("tausch");
        let auto = o.join("iRacing/paint/ferrari296gt3");
        std::fs::create_dir_all(&auto).unwrap();
        // Der Fahrer hat schon eine eigene Lackierung mit Glanz, und die eines Mitfahrers liegt auch da
        for (n, b) in [("car_77.tga", "eigenes"), ("car_spec_77.mip", "eigener glanz"), ("car_99.tga", "mitfahrer")] {
            std::fs::write(auto.join(n), b).unwrap();
        }
        assert_eq!(legen(&o, &auftrag("ferrari296gt3", false), &tga(1), None, 77), Ok(true));
        assert_eq!(dateien(&auto), ["car_77.tga", "car_99.tga"], "der alte Glanz wirkt nicht auf die neue Lackierung");
        assert_eq!(std::fs::read(auto.join("car_77.tga")).unwrap(), tga(1));
        // zweite GSRA-Lackierung mit Nummer und Glanz: ersetzt die erste, die Sicherung bleibt die eigene
        assert_eq!(legen(&o, &auftrag("ferrari296gt3", true), &tga(2), Some(&tga(3)), 77), Ok(false));
        assert_eq!(dateien(&auto), ["car_77.tga", "car_99.tga", "car_num_77.tga", "car_spec_77.tga"]);
        std::fs::write(auto.join("car_spec_77.mip"), "von iRacing aus unserem Glanz gerechnet").unwrap();
        let s = stand_lesen(&o.join("iRacing/paint"));
        assert_eq!((s.len(), s["ferrari296gt3"].titel.as_str(), s["ferrari296gt3"].sicherung.len()), (1, "Blauer Blitz", 2));
        // dritte ohne Glanz: alles von uns ist weg, auch die gerechnete Datei
        assert_eq!(legen(&o, &auftrag("ferrari296gt3", false), &tga(4), None, 77), Ok(false));
        assert_eq!(dateien(&auto), ["car_77.tga", "car_99.tga"]);
        // zurück: genau wie am Anfang
        assert_eq!(wegnehmen(&o, "ferrari296gt3"), Ok(()));
        assert_eq!(dateien(&auto), ["car_77.tga", "car_99.tga", "car_spec_77.mip"]);
        assert_eq!(std::fs::read(auto.join("car_77.tga")).unwrap(), b"eigenes");
        assert_eq!(std::fs::read(auto.join("car_spec_77.mip")).unwrap(), b"eigener glanz");
        assert!(stand_lesen(&o.join("iRacing/paint")).is_empty());
        assert_eq!(wegnehmen(&o, "ferrari296gt3"), Ok(()), "noch einmal schadet nicht");
        let _ = std::fs::remove_dir_all(&o);
    }

    #[test]
    fn eigenes_dazwischen_und_andere_nummer() {
        let o = ort("dazwischen");
        let auto = o.join("iRacing/paint/bmwm4gt3");
        assert_eq!(legen(&o, &auftrag("bmwm4gt3", false), &tga(1), None, 77), Ok(false));
        // Der Fahrer legt danach selbst etwas hin: nie überschreiben, nie löschen
        std::fs::write(auto.join("car_77.tga"), "selbst gemalt").unwrap();
        assert_eq!(wegnehmen(&o, "bmwm4gt3"), Ok(()));
        assert_eq!(std::fs::read(auto.join("car_77.tga")).unwrap(), b"selbst gemalt");
        assert_eq!(legen(&o, &auftrag("bmwm4gt3", false), &tga(2), None, 77), Ok(true));
        assert_eq!(std::fs::read(o.join("iRacing/paint/GSRA-Sicherung/bmwm4gt3/car_77.tga")).unwrap(), b"selbst gemalt");
        // zweite eigene Datei: bekommt in der Sicherung einen eigenen Namen, zurück kommt die neueste
        std::fs::write(auto.join("car_77.tga"), "noch eine").unwrap();
        assert_eq!(legen(&o, &auftrag("bmwm4gt3", false), &tga(3), None, 77), Ok(true));
        assert_eq!(dateien(&o.join("iRacing/paint/GSRA-Sicherung/bmwm4gt3")), ["car_77 (2).tga", "car_77.tga"]);
        // anderes iRacing-Konto: die Datei der alten Nummer bleibt nicht liegen
        assert_eq!(legen(&o, &auftrag("bmwm4gt3", false), &tga(4), None, 88), Ok(false));
        assert_eq!(dateien(&auto), ["car_88.tga"]);
        assert_eq!(wegnehmen(&o, "bmwm4gt3"), Ok(()));
        assert_eq!(std::fs::read(auto.join("car_77.tga")).unwrap(), b"noch eine");
        // Seite bekommt nur Kennung und Namen
        let s = kurz(BTreeMap::from([("bmwm4gt3".to_string(), Gelegt { id: "a".into(), titel: "t".into(), dateien: BTreeMap::from([("x".into(), "y".into())]), ..Default::default() })]));
        assert_eq!(serde_json::to_string(&s).unwrap(), r#"{"bmwm4gt3":{"id":"a","titel":"t","dateien":{},"sicherung":{}}}"#);
        let _ = std::fs::remove_dir_all(&o);
    }
}
