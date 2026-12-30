//! Welche Simulation läuft gerade? (Wunsch 26.11.) – nur die Namen der laufenden Programme, sonst nichts.
//! Die App zeigt damit „iRacing läuft“ oder z. B. „BeamNG.drive erkannt – Live-Werte dafür kommen bald“, und der Live-Thread
//! weiß, welche Simulation er lesen soll (live.rs).

/// (Programmdatei in Kleinbuchstaben, Anzeigename, Live-Telemetrie in der App?)
pub const SIMULATIONEN: &[(&str, &str, bool)] = &[
    ("iracingsim64dx11.exe", "iRacing", true),
    ("iracingsim64.exe", "iRacing", true),
    ("ac2-win64-shipping.exe", "Assetto Corsa Competizione", true),
    ("acs.exe", "Assetto Corsa", true),
    ("acs_x86.exe", "Assetto Corsa", true),
    ("assettocorsaevo.exe", "Assetto Corsa EVO", false),
    ("le mans ultimate.exe", "Le Mans Ultimate", true),
    ("rfactor2.exe", "rFactor 2", true),
    ("ams2avx.exe", "Automobilista 2", true),
    ("ams2.exe", "Automobilista 2", true),
    ("rrre64.exe", "RaceRoom", true),
    ("rrre.exe", "RaceRoom", true),
    ("f1_25.exe", "F1 25", true),
    ("f1_24.exe", "F1 24", false),
    ("wrc.exe", "EA SPORTS WRC", false),
    ("dirtrally2.exe", "DiRT Rally 2.0", false),
    ("pcars2avx.exe", "Project CARS 2", false),
    ("beamng.drive.x64.exe", "BeamNG.drive", false),
    ("iracingui.exe", "iRacing (Startprogramm)", true),
];

#[derive(Clone, serde::Serialize, PartialEq, Debug)]
pub struct Erkannt {
    pub name: &'static str,
    pub live: bool,
}

/// Aus einer Liste von Programmnamen die erste bekannte Simulation (die Simulation selbst vor ihrem Startprogramm)
pub fn aus_programmen<'a>(programme: impl Iterator<Item = &'a str>) -> Option<Erkannt> {
    let laufend: Vec<String> = programme.map(|p| p.to_ascii_lowercase()).collect();
    SIMULATIONEN
        .iter()
        .find(|(exe, _, _)| laufend.iter().any(|p| p == exe))
        .map(|(_, name, live)| Erkannt { name, live: *live })
}

#[cfg(windows)]
fn programme() -> Vec<(String, u32)> {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS};
    let mut liste = Vec::new();
    unsafe {
        let Ok(bild) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return liste };
        let mut eintrag = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        if Process32FirstW(bild, &mut eintrag).is_ok() {
            loop {
                let ende = eintrag.szExeFile.iter().position(|&z| z == 0).unwrap_or(eintrag.szExeFile.len());
                liste.push((String::from_utf16_lossy(&eintrag.szExeFile[..ende]), eintrag.th32ProcessID));
                if Process32NextW(bild, &mut eintrag).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(bild);
    }
    liste
}

#[cfg(not(windows))]
fn programme() -> Vec<(String, u32)> {
    Vec::new()
}

/// Prozessnummern der genannten Programme (Namen in Kleinbuchstaben) – für die Lage des Spielfensters (anzeigen.rs)
#[cfg(windows)]
pub fn pids(namen: &[&str]) -> Vec<u32> {
    programme().into_iter().filter(|(n, _)| namen.iter().any(|m| n.eq_ignore_ascii_case(m))).map(|(_, p)| p).collect()
}

/// Läuft eine der weiteren Simulationen, die die App lesen kann (gsra_telemetrie::andere)?
pub fn andere_laufende() -> Option<&'static gsra_telemetrie::andere::Sim> {
    let namen: Vec<String> = programme().into_iter().map(|(n, _)| n.to_ascii_lowercase()).collect();
    gsra_telemetrie::andere::laufende(&namen)
}

/// Läuft das Spiel selbst (nicht nur sein Startprogramm)?
pub fn iracing_laeuft() -> bool {
    programme().iter().any(|(n, _)| SIMULATIONEN[..2].iter().any(|(exe, _, _)| n.eq_ignore_ascii_case(exe)))
}

/// Welche Simulation läuft? (None = keine bekannte)
#[tauri::command]
pub fn simulation_erkennen() -> Option<Erkannt> {
    let p = programme();
    aus_programmen(p.iter().map(|(n, _)| n.as_str()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn simulation_vor_startprogramm() {
        let p = ["explorer.exe", "iRacingUI.exe", "iRacingSim64DX11.exe"];
        assert_eq!(aus_programmen(p.into_iter()), Some(Erkannt { name: "iRacing", live: true }));
        assert_eq!(aus_programmen(["AC2-Win64-Shipping.exe"].into_iter()), Some(Erkannt { name: "Assetto Corsa Competizione", live: true }));
        assert_eq!(aus_programmen(["Le Mans Ultimate.exe"].into_iter()).map(|e| e.name), Some("Le Mans Ultimate"));
        assert_eq!(aus_programmen(["chrome.exe", "discord.exe"].into_iter()), None);
    }

    /// Was die App als „live“ ankündigt, kann der Live-Thread auch lesen – und umgekehrt
    #[test]
    fn live_heisst_auch_lesbar() {
        for (exe, name, live) in SIMULATIONEN.iter().filter(|(_, n, _)| !n.starts_with("iRacing")) {
            let sim = gsra_telemetrie::andere::laufende(&[exe.to_string()]);
            assert_eq!(sim.map(|s| s.name), live.then_some(*name), "{exe}");
        }
    }
}
