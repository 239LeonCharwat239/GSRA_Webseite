// Befehle an iRacing über die offizielle Broadcast-Nachricht des iRacing-SDK („IRSDK_BROADCASTMSG“). Erlaubt sind nur
// drei Dinge: Boxenstopp einstellen (boxenfunk.rs), die Telemetrie-Aufzeichnung ein- und ausschalten – das, was im Auto
// Alt+L macht (Wunsch 22.12.: die App soll daran denken, nicht der Fahrer) – und die Lackierungen neu laden, was im Spiel
// Strg+R macht (lackablage.rs, 29.12.).

/// irsdk_BroadcastMsg: ReloadTextures, PitCommand, TelemCommand
const RELOAD_TEXTURES: u16 = 7;
pub const PIT_COMMAND: u16 = 9;
const TELEM_COMMAND: u16 = 10;

/// irsdk_TelemCommandMode: Stop 0, Start 1
fn telemetrie_modus(an: bool) -> u16 {
    u16::from(an)
}

/// wParam der Nachricht: unten die Art, oben der Befehl
fn wparam(art: u16, befehl: u16) -> usize {
    (art as usize) | ((befehl as usize) << 16)
}

/// Aufzeichnung der Telemetrie-Datei in iRacing ein- oder ausschalten. Ob es geklappt hat, steht danach in der Telemetrie
/// selbst („IsDiskLoggingEnabled“).
#[tauri::command]
pub fn iracing_aufzeichnung(an: bool) -> Result<(), String> {
    senden(TELEM_COMMAND, telemetrie_modus(an), 0)
}

/// Alle Lackierungen neu laden (irsdk_ReloadTexturesMode: All 0)
pub fn bilder_neu_laden() -> Result<(), String> {
    senden(RELOAD_TEXTURES, 0, 0)
}

#[cfg(windows)]
pub fn senden(art: u16, befehl: u16, wert: i32) -> Result<(), String> {
    use windows::core::w;
    use windows::Win32::Foundation::{LPARAM, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{RegisterWindowMessageW, SendNotifyMessageW, HWND_BROADCAST};
    // wie irsdk_broadcastMsg im iRacing-SDK
    let nachricht = unsafe { RegisterWindowMessageW(w!("IRSDK_BROADCASTMSG")) };
    if nachricht == 0 {
        return Err("iRacing-Nachricht nicht verfügbar".into());
    }
    unsafe { SendNotifyMessageW(HWND_BROADCAST, nachricht, WPARAM(wparam(art, befehl)), LPARAM(wert as isize)) }.map_err(|e| format!("Befehl nicht gesendet: {}", e.message()))
}

#[cfg(not(windows))]
pub fn senden(_: u16, _: u16, _: i32) -> Result<(), String> {
    Err("Nur unter Windows".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nachricht_wie_im_sdk() {
        assert_eq!(wparam(TELEM_COMMAND, telemetrie_modus(true)), 0x0001_000A);
        assert_eq!(wparam(TELEM_COMMAND, telemetrie_modus(false)), 0x0000_000A);
        assert_eq!(wparam(PIT_COMMAND, 2), 0x0002_0009);
        assert_eq!(wparam(RELOAD_TEXTURES, 0), 0x0000_0007);
    }
}
