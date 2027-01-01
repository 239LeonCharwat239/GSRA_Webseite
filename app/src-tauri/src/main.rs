// GSRA-App: Fenster (Tauri) + Live-Daten aus der Simulation + Anmeldung über die Webseite + Sprechtaste.
// Im fertigen Programm kein zusätzliches Konsolenfenster unter Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod anmeldung;
mod anruffenster;
mod anzeigen;
mod aufnahme;
mod aufzeichnung;
mod boxenfunk;
mod lackablage;
mod lenkrad;
mod live;
mod probezeit;
mod satzanfang;
mod setupablage;
mod simbefehl;
mod simulation;
mod sprache;
mod stimme;
mod stimmpaket;
mod systemstimme;
mod telemetriedateien;
mod vr;
mod webbereich;

/// Schutz der eigenen Oberfläche: Niemand kann die Grundbausteine von JavaScript nachträglich verändern. Nur in der App selbst.
/// Fund 30.12.: Der Schalter „freezePrototype“ in tauri.conf.json gilt auch für eingebettete fremde Seiten. Die Bezahlseite
/// stürzte damit beim Start ab („Something went wrong“) – Abos ließen sich in der App nicht buchen.
const SCHUTZ: &str = "if(location.hostname==='tauri.localhost'||location.hostname==='localhost')Object.freeze(Object.prototype);";

fn schutz<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("gsra-schutz").js_init_script(SCHUTZ).build()
}

fn main() {
    tauri::Builder::default()
        .plugin(schutz())
        .plugin(tauri_plugin_opener::init())
        // Updates nur über die eigene Adresse (api/download.ts der Webseite) und nur mit gültiger Signatur (öffentlicher Schlüssel in tauri.conf.json)
        .plugin(tauri_plugin_updater::Builder::new().build())
        // Globale Sprechtaste: drücken = Mikrofon an, loslassen = erkennen (Tasten nur aus sprache::TASTEN)
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, taste, ereignis| {
                    use tauri_plugin_global_shortcut::ShortcutState;
                    let gedrueckt = ereignis.state() == ShortcutState::Pressed;
                    // erst die beiden festen Kürzel der Anzeigen, alles andere ist die Sprechtaste
                    if !anzeigen::taste(app, taste, gedrueckt) {
                        sprache::ausloesen(app, gedrueckt);
                    }
                })
                .build(),
        )
        .manage(live::Zustand::default())
        .manage(live::Roh::default())
        .manage(live::SetupStand::default())
        .manage(anzeigen::Anzeigen::default())
        .manage(vr::Vr::default())
        .manage(webbereich::Bereiche::default())
        .manage(anruffenster::AnrufFenster::default())
        .manage(sprache::Sprache::default())
        .manage(lenkrad::Lenkrad::default())
        .manage(stimme::Stimme::default())
        .manage(stimmpaket::Stimmpakete::default())
        .invoke_handler(tauri::generate_handler![
            live::status,
            live::setup_stand,
            live::telemetrie_alle,
            live::telemetrie_speichern,
            anzeigen::anzeigen_setzen,
            anzeigen::anzeigen_ausprobieren,
            anzeigen::anzeigen_bearbeiten,
            anzeigen::anzeigen_stand,
            anzeigen::anzeigen_neu,
            vr::anzeigen_vr,
            vr::anzeigen_vr_mitte,
            aufzeichnung::aufzeichnung_speichern,
            aufzeichnung::aufzeichnungen_ordner,
            anmeldung::anmeldung_starten,
            anmeldung::anmeldung_abbrechen,
            webbereich::bereich_zeigen,
            webbereich::bereich_flaeche,
            webbereich::bereich_loch,
            webbereich::bereich_verbergen,
            webbereich::bereich_aktion,
            webbereich::bereiche_anmelden,
            webbereich::bereiche_abmelden,
            webbereich::bereiche_farben,
            webbereich::bereiche_sprache,
            webbereich::anruf_tat,
            webbereich::messenger_bereithalten,
            anruffenster::anruf_fenster_bereit,
            anruffenster::anruf_fenster_wahl,
            anruffenster::hauptfenster_zeigen,
            anruffenster::nachricht_zeigen,
            sprache::sprache_status,
            sprache::sprache_installieren,
            sprache::sprache_vorbereiten,
            sprache::sprechtaste,
            sprache::einmal_hoeren,
            sprache::sprechtaste_belegen,
            sprache::hoermodus_setzen,
            sprache::mikrofone,
            sprache::mikrofon_setzen,
            sprache::sprachtest,
            lenkrad::lenkrad_lernen,
            lenkrad::lenkrad_belegen,
            simulation::simulation_erkennen,
            probezeit::probe_kennung,
            stimme::stimme_status,
            stimme::stimme_installieren,
            stimme::stimme_referenz_setzen,
            stimme::stimme_referenz_loeschen,
            stimme::stimme_sprechen,
            stimme::stimme_vorbereiten,
            stimme::stimme_abbrechen,
            stimmpaket::stimmpakete,
            stimmpaket::stimmpaket_installieren,
            stimmpaket::stimmpaket_oeffnen,
            stimmpaket::stimmpaket_schliessen,
            stimmpaket::stimmpaket_ton,
            systemstimme::systemstimme,
            boxenfunk::box_befehle,
            simbefehl::iracing_aufzeichnung,
            telemetriedateien::ibt_liste,
            telemetriedateien::ibt_datei,
            telemetriedateien::ibt_kopf
        ])
        // Hauptfenster geschlossen: Das Fenster über iRacing darf die App nicht am Leben halten
        .on_window_event(|fenster, ereignis| {
            if fenster.label() == "main" && matches!(ereignis, tauri::WindowEvent::Destroyed) {
                anzeigen::beenden(tauri::Manager::app_handle(fenster));
                anruffenster::beenden(tauri::Manager::app_handle(fenster));
            }
        })
        .setup(|app| {
            live::starten(app.handle().clone());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("GSRA-App konnte nicht starten");
}

#[cfg(test)]
mod tests {
    #[test]
    fn fremde_seiten_bleiben_unveraendert() {
        let e: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        assert!(e["app"]["security"].get("freezePrototype").is_none(), "gilt auch für die Bezahlseite und legt sie lahm – siehe SCHUTZ");
        assert!(super::SCHUTZ.starts_with("if(location.hostname==='tauri.localhost'"), "nur die eigene Oberfläche");
    }
}
