//! Das Setup des eigenen Autos aus der Sitzungsinfo (Block „CarSetup“, Wunsch 24.12.: Setup-Vorschläge aus den eigenen Messwerten).
//!
//! Bewusst nicht Teil von [`crate::Sitzung`]: Die landet in Aufzeichnungen und geteilten Vergleichen, ein Setup ist aber vertraulich.
//! Gleiche Regeln wie `setupAusYaml` in app/src/ibt.ts (dort für Telemetrie-Dateien).
use crate::irsdk::{sauber, yaml_wert};
use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Setup {
    /// Dateiname in der Garage („baseline.sto“)
    pub name: Option<String>,
    /// seit dem Laden verändert
    pub geaendert: bool,
    /// Ort und Wert, wie iRacing sie nennt: („Chassis.Front.ArbBlade“, „5“)
    pub werte: Vec<(String, String)>,
}

const MAX_WERTE: usize = 200;
const MAX_WERT: usize = 60;
const MAX_TIEFE: usize = 5;

fn schluessel_ok(s: &str) -> bool {
    (1..=40).contains(&s.len()) && s.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_')
}

/// Liest den Block „CarSetup:“; `None`, wenn es ihn nicht gibt (zum Beispiel als Zuschauer)
pub fn setup_lesen(yaml: &str) -> Option<Setup> {
    let mut werte: Vec<(String, String)> = Vec::new();
    // offene Abschnitte mit ihrer Einrückung
    let mut offen: Vec<(usize, &str)> = Vec::new();
    for zeile in yaml.lines().skip_while(|z| z.trim_end() != "CarSetup:").skip(1) {
        let text = zeile.trim_start();
        if text.is_empty() {
            continue;
        }
        let tiefe = zeile.len() - text.len();
        if tiefe == 0 || werte.len() >= MAX_WERTE {
            break;
        }
        while offen.last().is_some_and(|(t, _)| *t >= tiefe) {
            offen.pop();
        }
        let Some((schluessel, roh)) = text.split_once(':') else { continue };
        if !schluessel_ok(schluessel) {
            continue;
        }
        match sauber(roh) {
            None => offen.push((tiefe, schluessel)),
            Some(w) if !offen.is_empty() && offen.len() < MAX_TIEFE => {
                let mut pfad: Vec<&str> = offen.iter().map(|(_, s)| *s).collect();
                pfad.push(schluessel);
                let wert: String = w.chars().take(MAX_WERT).collect();
                werte.push((pfad.join("."), wert.trim_end().to_string()));
            }
            // direkt unter „CarSetup“ steht nur der Zähler „UpdateCount“
            Some(_) => {}
        }
    }
    (!werte.is_empty()).then(|| Setup {
        name: yaml_wert(yaml.lines(), "DriverSetupName"),
        geaendert: yaml_wert(yaml.lines(), "DriverSetupIsModified").as_deref() == Some("1"),
        werte,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const YAML: &str = "DriverInfo:\n DriverSetupName: hungaroring.sto\n DriverSetupIsModified: 1\nCarSetup:\n UpdateCount: 3\n TiresAero:\n  LeftFront:\n   ColdPressure: 117 kPa\n   LastTempsOMI: 68C, 68C, 68C\n  Aero:\n   RearWingAngle: 10°\n Chassis:\n  Front:\n   ArbBlade:  5 \n   BrakePressureBias: 58.7%\n   Leer:\n  LeftRear:\n   Camber: -3.9°\n\nRadioInfo:\n SelectedRadioNum: 0\n";

    #[test]
    fn liest_alle_werte_mit_ihrem_ort() {
        let s = setup_lesen(YAML).unwrap();
        assert_eq!((s.name.as_deref(), s.geaendert), (Some("hungaroring.sto"), true));
        let soll = [
            ("TiresAero.LeftFront.ColdPressure", "117 kPa"),
            ("TiresAero.LeftFront.LastTempsOMI", "68C, 68C, 68C"),
            ("TiresAero.Aero.RearWingAngle", "10°"),
            ("Chassis.Front.ArbBlade", "5"),
            ("Chassis.Front.BrakePressureBias", "58.7%"),
            ("Chassis.LeftRear.Camber", "-3.9°"),
        ];
        assert_eq!(s.werte, soll.map(|(p, w)| (p.to_string(), w.to_string())));
    }

    #[test]
    fn ohne_setup_oder_mit_unsinn() {
        assert_eq!(setup_lesen("DriverInfo:\n DriverSetupName: a.sto\n"), None);
        assert_eq!(setup_lesen("CarSetup:\nRadioInfo:\n A: 1\n"), None);
        assert_eq!(setup_lesen("CarSetup:\n UpdateCount: 1\n"), None);
        // fremde Schlüssel fallen heraus, zu tiefe Verschachtelung auch
        let boese = "CarSetup:\n Chassis:\n  <img src=x>: 1\n  A b: 2\n  Gut: 3\n  A:\n   B:\n    C:\n     D:\n      E: 4\n";
        assert_eq!(setup_lesen(boese).unwrap().werte, vec![("Chassis.Gut".to_string(), "3".to_string())]);
        // Menge und Länge sind begrenzt
        let viel = format!("CarSetup:\n A:\n{}", (0..500).map(|i| format!("  W{i}: {}\n", "x".repeat(300))).collect::<String>());
        let s = setup_lesen(&viel).unwrap();
        assert_eq!(s.werte.len(), 200);
        assert!(s.werte.iter().all(|(_, w)| w.len() <= 60));
    }

    #[test]
    fn steht_nie_in_der_sitzung() {
        let yaml = YAML.replace("CarSetup:", "WeekendInfo:\n TrackDisplayName: Monza\nCarSetup:");
        let sitzung = format!("{:?}", crate::irsdk::sitzung_lesen(&yaml));
        assert!(sitzung.contains("Monza") && !sitzung.contains("58.7") && !sitzung.contains("hungaroring"), "{sitzung}");
        assert!(setup_lesen(&yaml).is_some());
    }
}
