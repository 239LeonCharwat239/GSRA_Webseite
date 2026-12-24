//! Sauberer Satzanfang für die eigene Stimme (Fund 22.12.: „Neue Runde“ wurde zu „Eue Runde“, „Dir“ zu „Wir“).
//!
//! Das Stimm-Modell steigt oft mitten in den ersten Laut ein – beim Hersteller bekannt (kyutai-labs/pocket-tts, Meldungen
//! 70 und 91). Abhilfe: Es spricht zuerst ein kurzes „Okay.“, und dieses Wort wird an der Pause danach abgeschnitten.
//! Gemessen am 22.12. mit der Spracherkennung: ohne Vorspann begannen 4 von 12 Sätzen richtig. Mit „Ja,“ stimmte der
//! Anfang fast immer, aber das „Ja,“ blieb meist stehen (1 von 9 abgeschnitten); nach „Okay.“ macht das Modell eine
//! echte Pause (14 von 16 abgeschnitten, bei 15 von 16 stimmt der Satzanfang).
//! Abgeschnitten wird nur bei einer klaren Pause. Eine kürzere (unter 120 ms) kann auch mitten im ersten Wort liegen
//! („Rei-fen“, „La-ss“) – dann bleibt das „Okay.“ stehen. Das klingt natürlich, ein angeschnittenes Wort nicht.

const VORSPANN: &str = "Okay. ";
/// Abschnitte je Sekunde (10 ms)
const JE_SEKUNDE: usize = 100;
/// Kürzeste Pause, an der geschnitten wird
const PAUSE: usize = 12;
/// So viel Pause bleibt vor dem Satz stehen, damit leise erste Laute („D“, „W“) nicht verloren gehen
const LUFT: usize = 7;
/// So lange nach dem ersten Laut muss die Pause einsetzen: davor liegt die Lücke im Wort selbst („O-kay“), danach
/// schon der Satz
const BEGINN: std::ops::Range<usize> = 15..45;
/// Ab diesem Anteil der größten Lautstärke gilt ein Abschnitt als Sprache
const LAUT: f32 = 0.07;
/// So viel Sprache braucht ein Satz mindestens (Sekunden je Buchstabe; normal sind etwa 0,06)
const SPRACHE_JE_BUCHSTABE: f32 = 0.03;

/// Längste sinnvolle Dauer eines Satzes samt Vorspann: Sekunden je Buchstabe (normal sind 0,06 bis 0,09, langsame eigene
/// Stimmen etwas mehr) und ein fester Teil für Pausen. Was länger dauert, ist Geräusch (gemessen am 24.12.: 11 bis 14 s
/// statt 4 bis 5 s).
const HOECHSTENS_JE_BUCHSTABE: f32 = 0.1;
const HOECHSTENS_FEST: f32 = 3.0;
pub fn hoechstdauer(text: &str) -> f32 {
    HOECHSTENS_FEST + HOECHSTENS_JE_BUCHSTABE * buchstaben(text)
}
fn buchstaben(text: &str) -> f32 {
    text.chars().filter(|c| c.is_alphanumeric()).count() as f32
}

/// Text mit Vorspannwort; `false`, wenn der Satz schon so anfängt (sonst sagte die Stimme „Okay. Okay“)
pub fn mit_vorspann(text: &str) -> (String, bool) {
    let erstes = text.split(|c: char| !c.is_alphanumeric()).find(|w| !w.is_empty()).unwrap_or("").to_lowercase();
    if erstes == "okay" || erstes == "ok" {
        return (text.to_string(), false);
    }
    (format!("{VORSPANN}{text}"), true)
}

/// Je 10 ms: Ist etwas zu hören?
fn laute_abschnitte(ton: &[f32], rate: usize) -> Vec<bool> {
    let f = (rate / JE_SEKUNDE).max(1);
    let pegel: Vec<f32> = ton.chunks(f).map(|s| (s.iter().map(|x| x * x).sum::<f32>() / s.len() as f32).sqrt()).collect();
    let grenze = (pegel.iter().fold(0f32, |m, x| m.max(*x)) * LAUT).max(0.002);
    pegel.iter().map(|x| *x >= grenze).collect()
}

/// Stelle, an der nach dem Vorspannwort der Satz beginnt. None = keine klare Pause.
pub fn satz_beginn(ton: &[f32], rate: usize) -> Option<usize> {
    let laut = laute_abschnitte(ton, rate);
    let wort = laut.iter().position(|x| *x)?; // Stille davor zählt nicht (gemessen: bis 0,6 s)
    let mut i = wort + BEGINN.start;
    while i < laut.len().min(wort + BEGINN.end) {
        if laut[i] {
            i += 1;
            continue;
        }
        // läuft die Pause hier schon, ist es die Lücke im Vorspannwort
        let anfang = i;
        let ende = anfang + laut[anfang..].iter().position(|x| *x)?;
        if ende - anfang >= PAUSE && laut[anfang - 1] {
            return Some((ende - LUFT) * (rate / JE_SEKUNDE).max(1));
        }
        i = ende;
    }
    None
}

/// Wurde der Satz wirklich gesprochen? Selten bleibt das Modell nach dem ersten Wort stumm (1 von 20 Sätzen, 22.12.).
pub fn satz_gesprochen(ton: &[f32], rate: usize, text: &str) -> bool {
    let sprache = laute_abschnitte(ton, rate).iter().filter(|x| **x).count() as f32 / JE_SEKUNDE as f32;
    sprache >= SPRACHE_JE_BUCHSTABE * buchstaben(text)
}

/// Vorspannwort abschneiden, mit 10 ms Einblenden gegen ein Knacken
pub fn vorspann_weg(ton: &[f32], rate: usize) -> Vec<f32> {
    let Some(ab) = satz_beginn(ton, rate) else { return ton.to_vec() };
    let mut satz = ton[ab..].to_vec();
    let n = (rate / JE_SEKUNDE).clamp(1, satz.len().max(1));
    for (i, x) in satz.iter_mut().take(n).enumerate() {
        *x *= i as f32 / n as f32;
    }
    satz
}

#[cfg(test)]
mod tests {
    use super::*;
    const RATE: usize = 24_000;

    /// Abschnitte (Millisekunden, Lautstärke)
    fn ton(teile: &[(usize, f32)]) -> Vec<f32> {
        teile.iter().flat_map(|(ms, l)| (0..ms * 24).map(move |i| (i as f32 * 0.06).sin() * l)).collect()
    }
    fn sekunden(ab: Option<usize>) -> f32 {
        ab.expect("klare Pause") as f32 / RATE as f32
    }

    #[test]
    fn vorspann_nur_wenn_noetig() {
        assert_eq!(mit_vorspann("Neue Runde."), ("Okay. Neue Runde.".to_string(), true));
        assert_eq!(mit_vorspann("Ja, Box."), ("Okay. Ja, Box.".to_string(), true));
        assert_eq!(mit_vorspann("„Okay, Box.“"), ("„Okay, Box.“".to_string(), false));
        assert_eq!(mit_vorspann("OK."), ("OK.".to_string(), false));
        assert_eq!(mit_vorspann("").0, VORSPANN);
    }

    #[test]
    fn schneidet_an_der_pause() {
        let t = ton(&[(250, 0.3), (150, 0.0), (900, 0.3)]);
        assert!((sekunden(satz_beginn(&t, RATE)) - 0.33).abs() < 0.015, "70 ms vor dem Satz");
        let k = vorspann_weg(&t, RATE);
        assert!((k.len() as f32 / RATE as f32 - 0.97).abs() < 0.015);
        assert_eq!(k[0], 0.0, "blendet ein");
        // lange Pause nach dem Vorspannwort (gemessen: bis 1,5 s)
        assert!((sekunden(satz_beginn(&ton(&[(360, 0.3), (1500, 0.0), (900, 0.3)]), RATE)) - 1.79).abs() < 0.015);
        // leises Vorspannwort
    }

    #[test]
    fn stummer_satz_wird_erkannt() {
        let satz = "Weber ist zwei Komma fünf Sekunden vor dir.";
        assert!(satz_gesprochen(&ton(&[(2300, 0.3)]), RATE, satz));
        assert!(!satz_gesprochen(&ton(&[(300, 0.3), (2500, 0.0)]), RATE, satz), "nur „Okay.“ und dann Stille");
        assert!(!satz_gesprochen(&[], RATE, satz));
        assert!(satz_gesprochen(&ton(&[(250, 0.3)]), RATE, "Box."));
    }

    #[test]
    fn hoechstdauer_laesst_normale_saetze_durch() {
        // gemessene Längen (Sekunden, mit Vorspann) der beiden Stimmen vom 24.12.
        for (satz, normal, geraeusch) in [
            ("Okay. Vor dir fährt Weber, etwa eins Komma zwei Sekunden.", 3.1, None),
            ("Okay. Becker ist eins Komma zwei Sekunden vor dir, du holst drei Zehntel pro Runde.", 5.2, Some(11.8)),
            ("Okay. Du hast einunddreißig Komma fünf Liter im Tank und verbrauchst zwei Komma vier eins Liter pro Runde.", 5.8, Some(14.2)),
            ("Okay. Der Schnellste ist Schulz, dir fehlen vier Zehntel, am meisten in Kurve sieben.", 4.6, Some(12.8)),
            ("Okay. Ehrlich gesagt, dein Heck rutscht beim Herausbeschleunigen, gib später Gas.", 3.9, Some(10.7)),
        ] {
            let g = hoechstdauer(satz);
            assert!(normal * 1.4 < g, "{satz}: {g} s lässt auch einer langsamen Stimme Zeit");
            assert!(geraeusch.is_none_or(|x| x > g), "{satz}: Geräusch wird bei {g} s abgebrochen");
        }
        // ein Wort nach langer Pause (0,6 s Stille, „Okay“, bis 1,5 s Pause)
        assert!(hoechstdauer("Okay. Box.") >= 3.6);
    }

    #[test]
    fn stille_vor_und_luecke_im_vorspann_zaehlen_nicht() {
        assert!((sekunden(satz_beginn(&ton(&[(640, 0.0), (200, 0.3), (150, 0.0), (900, 0.3)]), RATE)) - 0.92).abs() < 0.015);
        // „O-kay“: 130 ms Lücke mitten im Wort, geschnitten wird erst danach
        assert!((sekunden(satz_beginn(&ton(&[(60, 0.3), (130, 0.0), (150, 0.3), (160, 0.0), (900, 0.3)]), RATE)) - 0.43).abs() < 0.015);
    }

    #[test]
    fn ohne_klare_pause_bleibt_alles() {
        for t in [
            ton(&[(1500, 0.3)]),                            // gar keine Pause
            ton(&[(310, 0.3), (90, 0.0), (900, 0.3)]),      // zu kurz (Laut mitten im Wort)
            ton(&[(500, 0.3), (150, 0.0), (900, 0.3)]),     // erst später – das ist schon der Satz
            ton(&[(250, 0.3), (400, 0.0)]),                 // danach kommt nichts mehr
            vec![0.0; RATE],
            Vec::new(),
        ] {
            assert_eq!(satz_beginn(&t, RATE), None);
            assert_eq!(vorspann_weg(&t, RATE), t);
        }
    }
}
