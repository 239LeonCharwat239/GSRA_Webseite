//! Probezeit nur einmal je Person (Wunsch 24.12.): Woran erkennt die Datenbank denselben PC und dasselbe iRacing-Konto?
//!
//! * PC: Prüfsumme der Windows-Kennung („MachineGuid“). Die Kennung selbst verlässt den PC nie.
//! * iRacing: Kundennummer der angemeldeten Person, sobald iRacing läuft. Sie geht nur wegen der Probezeit an die GSRA und
//!   wird auch dort nur als Prüfsumme mit geheimem Zusatz gespeichert (SQL 077).
//!
//! Fragen kann nur die Oberfläche der App selbst; eingebettete Webseiten erreichen keine Befehle.

use sha2::{Digest, Sha256};
use std::sync::atomic::{AtomicU32, Ordering};

/// iRacing-Kundennummer seit dem Start der App (0 = iRacing lief noch nicht)
static IRACING: AtomicU32 = AtomicU32::new(0);

/// Live-Thread: neue Sitzungsinfo gelesen
pub fn iracing_merken(nummer: Option<u32>) {
    if let Some(n) = nummer {
        IRACING.store(n, Ordering::Relaxed);
    }
}

/// Kundennummer für den Namen der Lackierungs-Datei (lackablage.rs) – bleibt auf diesem PC
pub fn iracing_nummer() -> Option<u32> {
    Some(IRACING.load(Ordering::Relaxed)).filter(|n| *n > 0)
}

#[derive(Debug, serde::Serialize)]
pub struct Kennung {
    /// 64 Hex-Zeichen; `None`, wenn Windows keine Kennung hergibt
    geraet: Option<String>,
    iracing: Option<String>,
}

fn pruefsumme(kennung: &str) -> String {
    Sha256::digest(format!("gsra-probezeit:{kennung}")).iter().map(|b| format!("{b:02x}")).collect()
}

#[cfg(windows)]
fn windows_kennung() -> Option<String> {
    use windows::core::w;
    use windows::Win32::Foundation::ERROR_SUCCESS;
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ, RRF_SUBKEY_WOW6464KEY};
    let mut puffer = [0u16; 128];
    let mut bytes = std::mem::size_of_val(&puffer) as u32;
    let antwort = unsafe {
        RegGetValueW(
            HKEY_LOCAL_MACHINE,
            w!("SOFTWARE\\Microsoft\\Cryptography"),
            w!("MachineGuid"),
            RRF_RT_REG_SZ | RRF_SUBKEY_WOW6464KEY,
            None,
            Some(puffer.as_mut_ptr().cast()),
            Some(&mut bytes),
        )
    };
    if antwort != ERROR_SUCCESS {
        return None;
    }
    let text = String::from_utf16_lossy(&puffer[..(bytes as usize / 2).min(puffer.len())]);
    let text = text.trim_end_matches('\0').trim().to_ascii_lowercase();
    (text.len() >= 16).then_some(text)
}

#[cfg(not(windows))]
fn windows_kennung() -> Option<String> {
    None
}

/// Für den Start der Probezeit (abo.ts); gelesen wird erst, wenn jemand sie startet oder sie schon läuft
#[tauri::command]
pub fn probe_kennung() -> Kennung {
    let nummer = IRACING.load(Ordering::Relaxed);
    Kennung { geraet: windows_kennung().map(|k| pruefsumme(&k)), iracing: (nummer > 0).then(|| nummer.to_string()) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kennung_ist_eine_pruefsumme() {
        let a = pruefsumme("0b9c7a52-1111-4222-8333-944445555666");
        assert!(a.len() == 64 && a.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)), "{a}");
        assert_eq!(a, pruefsumme("0b9c7a52-1111-4222-8333-944445555666"), "derselbe PC bleibt derselbe");
        assert_ne!(a, pruefsumme("0b9c7a52-1111-4222-8333-944445555667"));
        assert!(!a.contains("0b9c7a52"));
    }

    #[test]
    #[cfg(windows)]
    fn dieser_pc_hat_eine_kennung() {
        let (a, b) = (probe_kennung(), probe_kennung());
        assert!(a.geraet.as_ref().is_some_and(|g| g.len() == 64));
        assert_eq!(a.geraet, b.geraet);
        assert_ne!(a.geraet, windows_kennung(), "nie die Kennung selbst");
    }

    #[test]
    fn iracing_nummer_erst_wenn_bekannt() {
        iracing_merken(None);
        iracing_merken(Some(123_456));
        iracing_merken(None);
        assert_eq!(probe_kennung().iracing.as_deref(), Some("123456"), "bleibt nach dem Ende der Sitzung bekannt");
    }
}
