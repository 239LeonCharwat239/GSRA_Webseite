//! Sauberer Satzanfang für die eigene Stimme (Fund 22.12.: „Neue Runde“ wurde zu „Eue Runde“, „Dir“ zu „Wir“).
//!
//! Das Stimm-Modell steigt oft mitten in den ersten Laut ein – beim Hersteller bekannt (kyutai-labs/pocket-tts, Meldungen
//! 70 und 91). Abhilfe: Es spricht zuerst ein kurzes „Ja,“, und dieses Wort wird an der Pause danach abgeschnitten.
//! Gemessen am 22.12. mit der Spracherkennung: ohne Vorspann begannen 4 von 12 Sätzen richtig, mit Vorspann 22 von 24.
//! Abgeschnitten wird nur bei einer klaren Pause. Eine kürzere (unter 120 ms) kann auch mitten im ersten Wort liegen
//! („Rei-fen“, „La-ss“) – dann bleibt das „Ja,“ stehen. Das klingt natürlich, ein angeschnittenes Wort nicht.

const VORSPANN: &str = "Ja, ";
/// Abschnitte je Sekunde (10 ms)
const JE_SEKUNDE: usize = 100;

/// Text mit Vorspannwort; `false`, wenn der Satz schon so anfängt (sonst sagte die Stimme „Ja, ja“)
pub fn mit_vorspann(text: &str) -> (String, bool) {
    let erstes = text.split(|c: char| !c.is_alphanumeric()).find(|w| !w.is_empty()).unwrap_or("").to_lowercase();
    if erstes == "ja" {
        return (text.to_string(), false);
    }
    (format!("{VORSPANN}{text}"), true)
}

/// Kürzeste Pause, an der geschnitten wird (in Abschnitten von 10 ms)
const PAUSE: usize = 12;
/// So viel Pause bleibt vor dem Satz stehen, damit leise erste Laute („D“, „W“) nicht verloren gehen
const LUFT: usize = 7;

/// Stelle, an der nach dem Vorspannwort der Satz beginnt: die erste klare Pause, die 0,1 bis 0,4 s nach dem Anfang
/// einsetzt. None = keine klare Pause.
pub fn satz_beginn(ton: &[f32], rate: usize) -> Option<usize> {
    let f = (rate / JE_SEKUNDE).max(1);
    let laut: Vec<f32> = ton.chunks(f).map(|s| (s.iter().map(|x| x * x).sum::<f32>() / s.len() as f32).sqrt()).collect();
    let grenze = laut.iter().fold(0f32, |m, x| m.max(*x)) * 0.12;
    let mut i = 10;
    while i < laut.len().min(40) {
        if laut[i] >= grenze {
            i += 1;
            continue;
        }
        // Pause, die schon vor 0,1 s lief, ist die Stille vor dem Vorspannwort
        let anfang = i;
        let ende = anfang + laut[anfang..].iter().position(|x| *x >= grenze)?;
        if ende - anfang >= PAUSE && (anfang > 10 || laut[anfang - 1] >= grenze) {
            return (ende < 100).then_some((ende - LUFT) * f);
        }
        i = ende;
    }
    None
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
    /// Abschnitte (Millisekunden, Lautstärke) zu einem Ton
    fn ton(teile: &[(usize, f32)]) -> Vec<f32> {
        teile.iter().flat_map(|(ms, l)| (0..RATE / 1000 * ms).map(move |i| (i as f32 * 0.06).sin() * l)).collect()
    }

    #[test]
    fn vorspann_nur_wenn_noetig() {
        assert_eq!(mit_vorspann("Neue Bestzeit."), ("Ja, Neue Bestzeit.".to_string(), true));
        assert!(!mit_vorspann("Ja, genau so!").1);
        assert!(!mit_vorspann("„Ja“, sagt er.").1);
        assert!(mit_vorspann("Januar war gut.").1, "nur das ganze Wort");
        assert!(mit_vorspann("").1);
    }

    #[test]
    fn schneidet_an_der_pause() {
        let t = ton(&[(250, 0.3), (150, 0.0), (900, 0.3)]);
        let ab = satz_beginn(&t, RATE).expect("Pause gefunden");
        assert!((ab as f32 / RATE as f32 - 0.33).abs() < 0.015, "70 ms vor dem Satz, war {ab}");
        let w = vorspann_weg(&t, RATE);
        assert_eq!(w.len(), t.len() - ab);
        assert_eq!(w[0], 0.0, "weich eingeblendet");
    }

    #[test]
    fn stille_vor_dem_vorspann_zaehlt_nicht() {
        let t = ton(&[(130, 0.0), (170, 0.3), (150, 0.0), (900, 0.3)]);
        let ab = satz_beginn(&t, RATE).expect("zweite Pause");
        assert!((ab as f32 / RATE as f32 - 0.38).abs() < 0.015, "war {ab}");
    }

    #[test]
    fn ohne_klare_pause_bleibt_alles() {
        for t in [
            ton(&[(1500, 0.3)]),                              // keine Pause
            ton(&[(310, 0.3), (90, 0.0), (900, 0.3)]),        // zu kurz (Laut mitten im Wort)
            ton(&[(450, 0.3), (150, 0.0), (900, 0.3)]),       // erst mitten im Satz
            ton(&[(250, 0.3), (2000, 0.0), (900, 0.3)]),      // ungewöhnlich lange Stille
            ton(&[(250, 0.3), (400, 0.0)]),                   // danach kommt nichts
            ton(&[(400, 0.0)]),                               // stumm
            Vec::new(),
        ] {
            assert_eq!(vorspann_weg(&t, RATE), t);
        }
    }
}
