//! Aufnahme für die eigene Stimme zuschneiden: Stille am Rand weg, dann höchstens etwa 6 Sekunden Sprache.
//!
//! Das Stimm-Modell verarbeitet die Aufnahme bei jedem Satz neu – eine lange Aufnahme macht also jeden Funkspruch
//! langsamer. Messung am 22.12. auf dem Laptop (zwei Stimmen, je zwei Sätze, zusammen mit weniger Rechenschritten):
//! 10 s Aufnahme → 5,1 s Rechenzeit je Satz, 5 s Aufnahme → 3,4 s. Die Spracherkennung verstand beides gleich gut.
//! Geschnitten wird in einer Sprechpause: Eine Aufnahme, die mitten im Wort endet, verwirrt das Modell.

/// So viele Sekunden Sprache werden höchstens genutzt …
pub const NUTZ_S: f32 = 6.0;
/// … und so viele mindestens, bevor eine Sprechpause zum Schneiden gesucht wird
pub const MIND_S: f32 = 4.0;
/// Abschnitte von 20 ms
const JE_SEKUNDE: usize = 50;
/// Sprechpause: mindestens 100 ms leise
const PAUSE: usize = 5;

pub fn referenz_kuerzen(ton: &[f32], rate: u32) -> Vec<f32> {
    let f = (rate as usize / JE_SEKUNDE).max(1);
    let pegel: Vec<f32> = ton.chunks(f).map(|s| (s.iter().map(|x| x * x).sum::<f32>() / s.len() as f32).sqrt()).collect();
    // Stille am Anfang und Ende (unter etwa −40 dBFS) weg, 100 ms Luft bleiben
    let anfang = pegel.iter().position(|x| *x > 0.01).unwrap_or(0).saturating_sub(5);
    let ende = pegel.iter().rposition(|x| *x > 0.01).map_or(pegel.len(), |i| (i + 6).min(pegel.len()));
    let stueck = |bis: usize| ton[anfang * f..(bis * f).clamp(anfang * f, ton.len())].to_vec();
    let max = anfang + (NUTZ_S * JE_SEKUNDE as f32) as usize;
    if ende <= max {
        return stueck(ende);
    }
    // letzte Sprechpause zwischen MIND_S und NUTZ_S; „leise“ richtet sich nach der Aufnahme (Grundrauschen)
    let leise = pegel[anfang..ende].iter().fold(0f32, |m, x| m.max(*x)) * 0.06;
    let leise = leise.max(0.01);
    let ab = anfang + (MIND_S * JE_SEKUNDE as f32) as usize;
    let schnitt = (ab..=max - PAUSE).rev().find(|i| pegel[*i..*i + PAUSE].iter().all(|x| *x <= leise)).map_or(max, |i| i + PAUSE);
    let mut s = stueck(schnitt);
    // 20 ms ausblenden, damit das Ende nicht knackt
    let n = s.len();
    for i in 0..f.min(n) {
        s[n - 1 - i] *= i as f32 / f as f32;
    }
    s
}

#[cfg(test)]
mod tests {
    use super::*;
    const RATE: u32 = 16_000;

    /// Abschnitte (Millisekunden, Lautstärke)
    fn ton(teile: &[(usize, f32)]) -> Vec<f32> {
        teile.iter().flat_map(|(ms, l)| (0..ms * 16).map(move |i| (i as f32 * 0.05).sin() * l)).collect()
    }
    fn s(t: &[f32]) -> f32 {
        t.len() as f32 / RATE as f32
    }

    #[test]
    fn stille_am_rand_weg_und_begrenzt() {
        let k = referenz_kuerzen(&ton(&[(2000, 0.0), (15_000, 0.3), (3000, 0.0)]), RATE);
        assert!((s(&k) - NUTZ_S).abs() < 0.03, "ohne Sprechpause auf {NUTZ_S} s begrenzt, war {}", s(&k));
        assert!(k[..RATE as usize / 5].iter().any(|x| x.abs() > 0.1), "Stille am Anfang entfernt");
        assert!(k.last().unwrap().abs() < 0.001, "am Ende ausgeblendet");
    }

    #[test]
    fn schneidet_in_der_sprechpause() {
        // Pausen bei 2 s, 4,5 s und 7 s: genommen wird die bei 4,5 s
        let k = referenz_kuerzen(&ton(&[(2000, 0.3), (300, 0.0), (2200, 0.3), (300, 0.0), (2200, 0.3), (300, 0.0), (3000, 0.3)]), RATE);
        assert!((4.5..=4.81).contains(&s(&k)), "war {}", s(&k));
        // auch mit Grundrauschen, das lauter ist als die feste Grenze
        let k = referenz_kuerzen(&ton(&[(4700, 0.5), (300, 0.02), (5000, 0.5)]), RATE);
        assert!((4.7..=5.01).contains(&s(&k)), "war {}", s(&k));
    }

    #[test]
    fn kurze_und_leere_aufnahmen_bleiben() {
        let kurz = ton(&[(4000, 0.3)]);
        assert_eq!(referenz_kuerzen(&kurz, RATE), kurz);
        assert!(referenz_kuerzen(&[0.0; 1000], RATE).len() <= 1000);
        assert!(referenz_kuerzen(&[], RATE).is_empty());
    }
}
