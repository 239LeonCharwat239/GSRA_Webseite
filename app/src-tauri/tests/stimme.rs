//! Echter Test: Kann Pocket TTS (sherpa-onnx) eine Stimme aus einer kurzen Aufnahme nachbilden und DEUTSCH sprechen?
//! Prüfung ohne Ohren: Die Spracherkennung (Parakeet) schreibt mit, was herauskommt.
//! GSRA_TTS=<pocket-Ordner> GSRA_MODELL=<parakeet-Ordner> GSRA_REFERENZ=<wav> GSRA_AUSGABE=<wav>
//! Freiwillig: GSRA_SAETZE=<Textdatei, ein Satz je Zeile>, GSRA_SCHRITTE=<Rechenschritte, z. B. 2,5,8>, GSRA_EXTRA=<JSON>
//! cargo test --release --test stimme -- --ignored --nocapture

fn pfad(ordner: &str, datei: &str) -> Option<String> {
    Some(format!("{ordner}/{datei}"))
}

#[test]
#[ignore]
fn deutsch_mit_geklonter_stimme() {
    let tts_ordner = std::env::var("GSRA_TTS").expect("GSRA_TTS");
    let config = sherpa_onnx::OfflineTtsConfig {
        model: sherpa_onnx::OfflineTtsModelConfig {
            pocket: sherpa_onnx::OfflineTtsPocketModelConfig {
                lm_flow: pfad(&tts_ordner, "lm_flow.int8.onnx"),
                lm_main: pfad(&tts_ordner, "lm_main.int8.onnx"),
                encoder: pfad(&tts_ordner, "encoder.onnx"),
                decoder: pfad(&tts_ordner, "decoder.int8.onnx"),
                text_conditioner: pfad(&tts_ordner, "text_conditioner.onnx"),
                vocab_json: pfad(&tts_ordner, "vocab.json"),
                token_scores_json: pfad(&tts_ordner, "token_scores.json"),
                ..Default::default()
            },
            num_threads: 2,
            ..Default::default()
        },
        ..Default::default()
    };
    let start = std::time::Instant::now();
    let tts = sherpa_onnx::OfflineTts::create(&config).expect("TTS");
    let laden = start.elapsed();
    let referenz = sherpa_onnx::Wave::read(&std::env::var("GSRA_REFERENZ").expect("GSRA_REFERENZ")).expect("Referenz");
    let saetze: Vec<String> = match std::env::var("GSRA_SAETZE") {
        Ok(datei) => std::fs::read_to_string(datei).expect("GSRA_SAETZE").lines().map(str::trim).filter(|z| !z.is_empty()).map(str::to_string).collect(),
        Err(_) => vec![
            "Sprit reicht noch für sieben Runden. Wir holen dich in Runde dreiundzwanzig rein.".into(),
            "Fuel is good for seven more laps, box in lap twenty three.".into(),
        ],
    };
    let schritte: Vec<i32> = std::env::var("GSRA_SCHRITTE").unwrap_or_else(|_| "5".into()).split(',').filter_map(|z| z.trim().parse().ok()).collect();
    let mut c = sherpa_onnx::OfflineRecognizerConfig::default();
    let m = std::env::var("GSRA_MODELL").expect("GSRA_MODELL");
    c.model_config.transducer = sherpa_onnx::OfflineTransducerModelConfig {
        encoder: pfad(&m, "encoder.int8.onnx"),
        decoder: pfad(&m, "decoder.int8.onnx"),
        joiner: pfad(&m, "joiner.int8.onnx"),
    };
    c.model_config.tokens = pfad(&m, "tokens.txt");
    c.model_config.model_type = Some("nemo_transducer".into());
    c.model_config.num_threads = 2;
    let erkenner = sherpa_onnx::OfflineRecognizer::create(&c).expect("Erkenner");
    println!("Laden einmalig {laden:?}");
    // Weitere Werte zum Ausprobieren, z. B. GSRA_EXTRA={"frames_after_eos":8,"min_char_in_sentence":200}
    let extra = std::env::var("GSRA_EXTRA").ok().map(|t| serde_json::from_str(&t).expect("GSRA_EXTRA ist kein JSON"));
    for n in schritte {
        let gc = sherpa_onnx::GenerationConfig {
            reference_audio: Some(referenz.samples().to_vec()),
            reference_sample_rate: referenz.sample_rate(),
            num_steps: n,
            extra: extra.clone(),
            ..Default::default()
        };
        let (mut rechnen, mut ton) = (0.0, 0.0);
        for (i, satz) in saetze.iter().enumerate() {
            let t = std::time::Instant::now();
            let audio = tts.generate_with_config(satz, &gc, None::<fn(&[f32], f32) -> bool>).expect("generate");
            rechnen += t.elapsed().as_secs_f32();
            ton += audio.samples().len() as f32 / audio.sample_rate() as f32;
            if let Ok(ziel) = std::env::var("GSRA_AUSGABE") {
                let _ = audio.save(&ziel.replace(".wav", &format!("-{n}-{i:02}.wav")));
            }
            let s = erkenner.create_stream();
            s.accept_waveform(audio.sample_rate(), audio.samples());
            erkenner.decode(&s);
            println!("{n} Schritte | {satz} | {}", s.get_result().map(|r| r.text).unwrap_or_default());
        }
        println!("{n} Schritte: {rechnen:.1} s gerechnet für {ton:.1} s Ton ({:.2} s je Sekunde)", rechnen / ton.max(0.1));
    }
}
