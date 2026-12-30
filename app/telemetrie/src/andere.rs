//! Weitere Simulationen (Wunsch 29.12.): Jede bekommt einen Übersetzer, der ihre Werte in dieselben Messpunkte bringt, die
//! auch iRacing liefert. Runden, Vergleich, Tipps, Ansagen und Anzeigen arbeiten danach ohne Unterschied weiter – was eine
//! Simulation nicht nennt, bleibt leer und wird nirgends erfunden.
//!
//! Alles nur lesend: gemeinsame Speicherbereiche werden mit Leserecht geöffnet, F1 schickt seine Pakete an diesen PC.

use crate::irsdk::{Fehler, Probe, Sitzung};
use crate::leser::{AlleWert, Lesung, Speicher};

/// Was die App über eine Simulation wissen muss
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Sim {
    pub kennung: &'static str,
    pub name: &'static str,
    /// kurz, hinter dem Streckennamen – dieselbe Strecke ist in jeder Simulation eine eigene (andere Vermessung, andere Autos)
    pub kurz: &'static str,
    pub programme: &'static [&'static str],
    /// Speicherbereiche, alle nötig; leer = Pakete über das Netz
    pub bereiche: &'static [&'static str],
    /// Port für Pakete (nur dieser PC)
    pub port: Option<u16>,
}

pub const SIMS: &[Sim] = &[
    Sim { kennung: "acc", name: "Assetto Corsa Competizione", kurz: "ACC", programme: &["ac2-win64-shipping.exe"], bereiche: ASSETTO, port: None },
    Sim { kennung: "ac", name: "Assetto Corsa", kurz: "AC", programme: &["acs.exe", "acs_x86.exe"], bereiche: ASSETTO, port: None },
    Sim { kennung: "ams2", name: "Automobilista 2", kurz: "AMS2", programme: &["ams2avx.exe", "ams2.exe"], bereiche: &["Local\\$pcars2$"], port: None },
    Sim { kennung: "raceroom", name: "RaceRoom", kurz: "RaceRoom", programme: &["rrre64.exe", "rrre.exe"], bereiche: &["Local\\$R3E"], port: None },
    Sim { kennung: "lmu", name: "Le Mans Ultimate", kurz: "LMU", programme: &["le mans ultimate.exe"], bereiche: &["LMU_Data"], port: None },
    Sim {
        kennung: "rf2",
        name: "rFactor 2",
        kurz: "rF2",
        programme: &["rfactor2.exe"],
        bereiche: &["$rFactor2SMMP_Telemetry$", "$rFactor2SMMP_Scoring$"],
        port: None,
    },
    Sim { kennung: "f1-25", name: "F1 25", kurz: "F1 25", programme: &["f1_25.exe"], bereiche: &[], port: Some(20777) },
];
const ASSETTO: &[&str] = &["Local\\acpmf_physics", "Local\\acpmf_graphics", "Local\\acpmf_static"];

/// Übersetzer einer Simulation
pub trait Quelle: Send {
    /// Liest den jetzigen Stand; `pc` = Uhr dieses PCs in Sekunden (nur vorwärts), `feld` = auch alle Autos
    fn lesen(&mut self, bereiche: &[&dyn Speicher], pc: f64, feld: bool) -> Result<Lesung, Fehler>;
    /// Paket über das Netz (nur F1); danach `lesen` mit leerer Liste
    fn paket(&mut self, _paket: &[u8]) {}
    /// Alle Werte der letzten Messung mit ihren Namen (für „Alle Werte“)
    fn alle(&self) -> Vec<AlleWert>;
}

pub fn quelle(kennung: &str) -> Option<Box<dyn Quelle>> {
    Some(match kennung {
        "acc" => Box::new(crate::assetto::Assetto::neu(true)),
        "ac" => Box::new(crate::assetto::Assetto::neu(false)),
        "ams2" => Box::new(crate::ams2::Ams2::neu()),
        "raceroom" => Box::new(crate::raceroom::RaceRoom::neu()),
        "rf2" => Box::new(crate::rfactor::Rfactor::neu(false)),
        "lmu" => Box::new(crate::rfactor::Rfactor::neu(true)),
        "f1-25" => Box::new(crate::f1::F1::neu()),
        _ => return None,
    })
}

/// Welche davon läuft (Programmnamen in Kleinbuchstaben)?
pub fn laufende(programme: &[String]) -> Option<&'static Sim> {
    SIMS.iter().find(|s| s.programme.iter().any(|p| programme.iter().any(|l| l == p)))
}

// ---------------------------------------------------------------- gemeinsame Hilfen

pub fn stueck(s: &dyn Speicher, pos: usize, laenge: usize) -> Result<Vec<u8>, Fehler> {
    let mut b = vec![0u8; laenge];
    if s.kopieren(pos, &mut b) { Ok(b) } else { Err(Fehler::ZuKurz) }
}

/// Höchstens gut 60 Messpunkte je Sekunde, wie bei iRacing
pub const ABSTAND_S: f64 = 0.0135;

/// Wo auf ihrer eigenen Zählung (0…1) die Simulation die Runde wirklich beginnt: beim ersten Mal über die Linie gemerkt
/// (höchstens 6 % der Runde). Danach zählt der Anteil genau ab dort.
#[derive(Debug, Default, Clone)]
pub struct Linie {
    wo: f64,
    runden: Option<i64>,
}
impl Linie {
    pub fn richten(&mut self, spur: Option<f64>, rundenzeit: Option<f64>, tempo: Option<f64>, laenge: Option<f64>, runden: i64) -> Option<f64> {
        if let (Some(a), Some(t), Some(v)) = (spur, rundenzeit, tempo) {
            if self.runden.is_some_and(|r| r + 1 == runden) && t < 1.0 && v > 5.0 {
                let gefahren = laenge.map_or(0.0, |l| v * t / l);
                let d = if a > 0.5 { a - 1.0 } else { a } - gefahren;
                if d.abs() < 0.06 {
                    self.wo = d;
                }
            }
        }
        self.runden = Some(runden);
        spur.map(|a| (a - self.wo).rem_euclid(1.0))
    }
    pub fn vergessen(&mut self) {
        self.runden = None;
    }
}

/// Platz in der eigenen Klasse, aus den Gesamtplätzen gezählt (0 = keiner)
pub fn klassenplaetze(platz: &[Option<f64>], klasse: &[Option<f64>]) -> Vec<Option<f64>> {
    (0..platz.len())
        .map(|i| {
            let (p, k) = (platz[i].filter(|p| *p > 0.0)?, klasse.get(i).copied().flatten()?);
            Some(1.0 + (0..platz.len()).filter(|&j| klasse[j] == Some(k) && platz[j].is_some_and(|q| q > 0.0 && q < p)).count() as f64)
        })
        .collect()
}

/// Nässe der Strecke als Anteil 0…1 auf der Skala der App (1 trocken … 7 extrem nass)
pub fn naesse_anteil(x: f64) -> i32 {
    [0.02, 0.08, 0.18, 0.35, 0.6, 0.8].iter().position(|g| x < *g).map_or(7, |i| i as i32 + 1)
}

/// ohne Angabe: üblicher Einschlag eines Rennwagens von der Mitte aus (Grad) – nur für das gezeichnete Lenkrad und Vergleiche
/// mit sich selbst
pub const LENKUNG_UNBEKANNT: f64 = 270.0;

/// Neue Nummer, sobald sich die Sitzung ändert oder neu gestartet wird (die Rundenzahl springt zurück)
#[derive(Debug, Default, Clone)]
pub struct Kennung {
    letzte: Option<(i64, i64)>,
    nr: i64,
}
impl Kennung {
    pub fn pruefen(&mut self, schluessel: i64, runden: i64) -> i64 {
        if self.letzte.is_none_or(|(s, r)| s != schluessel || runden < r) {
            self.nr += 1;
        }
        self.letzte = Some((schluessel, runden));
        self.nr
    }
}

/// Sitzung nur melden, wenn sie sich geändert hat
#[derive(Default)]
pub struct SitzungsMelder(Option<Sitzung>);
impl SitzungsMelder {
    pub fn neu(&mut self, s: Sitzung) -> Option<Sitzung> {
        if self.0.as_ref() == Some(&s) {
            return None;
        }
        self.0 = Some(s.clone());
        Some(s)
    }
}

/// „Monza · ACC“: der Name, unter dem Runden, Bestzeiten und Kurven dieser Strecke gemerkt werden
pub fn strecke(name: &str, zusatz: &str, sim: &str) -> Option<String> {
    let kurz = SIMS.iter().find(|s| s.kennung == sim).map(|s| s.kurz)?;
    let (n, z) = (name.trim(), zusatz.trim());
    if n.is_empty() {
        return None;
    }
    let (nk, zk) = (n.to_lowercase(), z.to_lowercase());
    let mitte = if z.is_empty() || nk.contains(&zk) { n.to_string() } else if zk.contains(&nk) { z.to_string() } else { format!("{n} {z}") };
    Some(format!("{} · {kurz}", mitte.chars().take(90).collect::<String>()))
}

/// Aus „ks_ferrari_488_gt3“ wird „Ferrari 488 GT3“ – nur Groß-/Kleinschreibung und Trennzeichen, keine neuen Angaben
pub fn schoen(roh: &str) -> String {
    const GROSS: &[&str] = &["bmw", "amg", "amr", "gt", "gt1", "gt2", "gt3", "gt4", "gtr", "gte", "lms", "nsx", "ktm", "mc", "mc20", "rc", "st", "st2", "ii", "r8", "m2", "m3", "m4", "m6", "cs", "g3", "g55", "v8", "v10", "v12", "tcr", "rs", "rsr", "f40", "f1", "z4", "sls", "slr", "mp4", "lmp1", "gp", "vln", "cota", "s1", "r", "f", "mr", "a110", "lm"];
    let teile: Vec<String> = roh
        .trim()
        .trim_start_matches("ks_")
        .split(['_', ' '])
        .filter(|t| !t.is_empty())
        .map(|t| {
            let klein = t.to_lowercase();
            if GROSS.contains(&klein.as_str()) {
                return klein.to_uppercase();
            }
            let mut z = klein.chars();
            z.next().map(|c| c.to_uppercase().collect::<String>() + z.as_str()).unwrap_or_default()
        })
        .collect();
    teile.join(" ").replace("AMR V", "Aston Martin V").replace("Gt R ", "GT-R ").replace("GT R ", "GT-R ")
}

/// Ein Messpunkt ohne Auto auf der Strecke (Garage, Menü)
pub fn garage(p: Probe) -> Probe {
    Probe { lage: Some(-1), auf_strecke: Some(false), in_box: Some(true), ..p }
}

/// Flaggen wie bei iRacing
pub mod flagge {
    pub const KARIERT: u32 = 0x1;
    pub const LETZTE: u32 = 0x2;
    pub const GRUEN: u32 = 0x4;
    pub const GELB: u32 = 0x8;
    pub const ROT: u32 = 0x10;
    pub const BLAU: u32 = 0x20;
    pub const SAFETY_CAR: u32 = 0x4000;
    pub const SCHWARZ: u32 = 0x1_0000;
    pub const AUSSCHLUSS: u32 = 0x2_0000;
    pub const VERWARNUNG: u32 = 0x8_0000;
    pub const REPARATUR: u32 = 0x10_0000;
}

/// psi → kPa
pub const PSI: f64 = 6.894_757;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn namen_ohne_erfindung() {
        assert_eq!(schoen("ks_ferrari_488_gt3"), "Ferrari 488 GT3");
        assert_eq!(schoen("bmw_m4_gt3"), "BMW M4 GT3");
        assert_eq!(schoen("amr_v8_vantage_gt3"), "Aston Martin V8 Vantage GT3");
        assert_eq!(schoen("nissan_gt_r_gt3_2018"), "Nissan GT-R GT3 2018");
        assert_eq!(strecke("Monza", "", "acc").as_deref(), Some("Monza · ACC"));
        assert_eq!(strecke("Nürburgring", "Grand Prix", "ams2").as_deref(), Some("Nürburgring Grand Prix · AMS2"));
        assert_eq!(strecke("Interlagos", "Interlagos GP", "ams2").as_deref(), Some("Interlagos GP · AMS2"));
        assert_eq!(strecke("  ", "GP", "acc"), None);
        assert_eq!(strecke("Monza", "", "gibtsnicht"), None);
    }

    #[test]
    fn jede_simulation_hat_einen_uebersetzer() {
        for s in SIMS {
            assert!(quelle(s.kennung).is_some(), "{}", s.kennung);
            assert!(s.port.is_some() != !s.bereiche.is_empty());
            assert!(s.programme.iter().all(|p| *p == p.to_lowercase()));
        }
        assert_eq!(laufende(&["explorer.exe".into(), "ac2-win64-shipping.exe".into()]).map(|s| s.kennung), Some("acc"));
        assert_eq!(laufende(&["iracingsim64dx11.exe".into()]), None);
    }

    #[test]
    fn klassen_und_naesse() {
        let s = |x: &[f64]| x.iter().map(|v| Some(*v)).collect::<Vec<_>>();
        assert_eq!(klassenplaetze(&s(&[3.0, 1.0, 2.0, 0.0]), &s(&[7.0, 7.0, 9.0, 7.0])), vec![Some(2.0), Some(1.0), Some(1.0), None]);
        assert_eq!([0.0, 0.05, 0.3, 1.0].map(naesse_anteil), [1, 2, 4, 7]);
    }

    /// Kaputte Daten führen nie zum Absturz – egal, welche Simulation
    #[test]
    fn zufaellige_daten_fuehren_nie_zum_absturz() {
        let mut x: u64 = 0x1234_5678_9ABC_DEF1;
        let mut zufall = move || {
            x ^= x << 13;
            x ^= x >> 7;
            x ^= x << 17;
            x
        };
        for s in SIMS {
            for lauf in 0..40 {
                let mut q = quelle(s.kennung).unwrap();
                let laengen = [16usize, 700, 4096, 40_960, 500_000];
                for schritt in 0..4 {
                    let puffer: Vec<Vec<u8>> = s
                        .bereiche
                        .iter()
                        .map(|_| {
                            let n = laengen[(zufall() as usize) % laengen.len()];
                            let mut b = vec![0u8; n];
                            for _ in 0..(n / 8).min(4000) {
                                let p = (zufall() as usize) % n;
                                b[p] = zufall() as u8;
                            }
                            // die ersten Zahlen klein halten, damit auch die Wege dahinter drankommen
                            if n > 64 {
                                for k in 0..12 {
                                    b[k * 4..k * 4 + 4].copy_from_slice(&((zufall() % 5) as i32).to_le_bytes());
                                }
                            }
                            b
                        })
                        .collect();
                    let b: Vec<&dyn Speicher> = puffer.iter().map(|b| b as &dyn Speicher).collect();
                    if s.port.is_some() {
                        let mut p: Vec<u8> = (0..zufall() % 1500).map(|_| zufall() as u8).collect();
                        if p.len() > 30 && zufall() % 2 == 0 {
                            p[0..2].copy_from_slice(&2025u16.to_le_bytes());
                            p[6] = (zufall() % 16) as u8;
                        }
                        q.paket(&p);
                    }
                    let _ = q.lesen(&b, lauf as f64 + schritt as f64 * 0.02, true);
                    let _ = q.alle();
                }
            }
        }
    }
}
