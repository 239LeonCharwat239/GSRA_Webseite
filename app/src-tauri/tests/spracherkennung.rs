//! Echter Test der Spracherkennung (nicht in CI: braucht das geladene Modell und eine Testaufnahme).
//! Start: GSRA_MODELL=<Ordner> GSRA_TON=<16-kHz-WAV> cargo test --test spracherkennung -- --ignored --nocapture
//! Viele Aufnahmen auf einmal (Stimmen-Werkstatt): GSRA_MODELL=… GSRA_ORDNER=<Ordner mit WAVs> GSRA_ERGEBNIS=<Datei>
//! cargo test --test spracherkennung ordner -- --ignored --nocapture

fn erkenner(threads: i32) -> sherpa_onnx::OfflineRecognizer {
    let ordner = std::env::var("GSRA_MODELL").expect("GSRA_MODELL fehlt");
    let pfad = |n: &str| Some(format!("{ordner}/{n}"));
    let mut c = sherpa_onnx::OfflineRecognizerConfig::default();
    c.model_config.transducer = sherpa_onnx::OfflineTransducerModelConfig {
        encoder: pfad("encoder.int8.onnx"),
        decoder: pfad("decoder.int8.onnx"),
        joiner: pfad("joiner.int8.onnx"),
    };
    c.model_config.tokens = pfad("tokens.txt");
    c.model_config.model_type = Some("nemo_transducer".into());
    c.model_config.num_threads = threads;
    sherpa_onnx::OfflineRecognizer::create(&c).expect("Erkenner")
}

#[test]
#[ignore]
fn deutsche_testaufnahme_wird_erkannt() {
    let datei = std::env::var("GSRA_TON").expect("GSRA_TON fehlt");
    let start = std::time::Instant::now();
    let erkenner = erkenner(2);
    let laden = start.elapsed();
    let ton = sherpa_onnx::Wave::read(&datei).expect("WAV lesbar");
    let start = std::time::Instant::now();
    let s = erkenner.create_stream();
    s.accept_waveform(ton.sample_rate(), ton.samples());
    erkenner.decode(&s);
    let text = s.get_result().expect("Ergebnis").text;
    println!("Laden: {laden:?}, Erkennen: {:?} für {:.1} s Ton", start.elapsed(), ton.samples().len() as f32 / ton.sample_rate() as f32);
    println!("Erkannt: {text}");
    let klein = text.to_lowercase();
    assert!(klein.contains("sprit") || klein.contains("vor mir"), "unerwarteter Text: {text}");
}

/// Schreibt jede Aufnahme eines Ordners mit: Text und wann der letzte Laut beginnt und endet (Sekunden)
#[test]
#[ignore]
fn ordner_mitschreiben() {
    let ordner = std::env::var("GSRA_ORDNER").expect("GSRA_ORDNER fehlt");
    let ziel = std::env::var("GSRA_ERGEBNIS").expect("GSRA_ERGEBNIS fehlt");
    let erkenner = erkenner(4);
    let mut dateien: Vec<_> = std::fs::read_dir(&ordner).expect("Ordner").flatten().map(|f| f.path()).filter(|p| p.extension().is_some_and(|e| e == "wav")).collect();
    dateien.sort();
    let (start, mut zeilen) = (std::time::Instant::now(), Vec::new());
    for (i, f) in dateien.iter().enumerate() {
        let Some(ton) = sherpa_onnx::Wave::read(&f.to_string_lossy()) else { continue };
        let rate = ton.sample_rate();
        // Stille am Rand wie bei der Aufnahme (funk.py), damit die Erkennung selbst nichts verliert
        let rand = vec![0f32; rate as usize / 2];
        let s = erkenner.create_stream();
        s.accept_waveform(rate, &[&rand[..], ton.samples(), &rand[..]].concat());
        erkenner.decode(&s);
        let Some(r) = s.get_result() else { continue };
        let beginn = r.timestamps.as_deref().and_then(|t| t.last()).map_or(0.0, |t| t - 0.5);
        let dauer = r.durations.as_deref().and_then(|t| t.last()).copied().unwrap_or(0.0);
        zeilen.push(serde_json::json!({ "datei": f.file_stem().map(|n| n.to_string_lossy()), "text": r.text.trim(), "letzter": r.tokens.last(), "von": beginn, "bis": beginn + dauer }).to_string());
        if (i + 1) % 100 == 0 {
            println!("{} von {} nach {:.0} s", i + 1, dateien.len(), start.elapsed().as_secs_f32());
        }
    }
    std::fs::write(ziel, format!("[\n{}\n]\n", zeilen.join(",\n"))).expect("schreiben");
    println!("{} Aufnahmen in {:.0} s", zeilen.len(), start.elapsed().as_secs_f32());
}
