//! Bewegung und Uhr für Simulationen, die ihre Achsen nicht (vollständig) beschreiben (Wunsch 29.12.).
//!
//! Nur drei Dinge gelten als bekannt: die Geschwindigkeit in der Welt (m/s, eine Achse zeigt nach oben), ein Winkel, der die
//! Nase des Autos beschreibt, und die Lenkung (links/rechts). Was davon wie herum zählt, wird an den Daten geprüft statt
//! geraten:
//!  * Kompass: Fährt das Auto geradeaus, zeigt die Nase dahin, wohin es sich bewegt – daraus folgen Drehsinn und Nullpunkt
//!    des Winkels. Vorher gilt die Fahrtrichtung als Nase (kein Schräglauf, aber auch kein falscher).
//!  * Spiegelung: Wer nach rechts lenkt, fährt nach rechts. Passt das nicht zur Karte, liegt sie spiegelverkehrt und wird
//!    gedreht. Erst danach sagt der Spotter etwas – lieber stumm als die falsche Seite.

use std::f64::consts::{FRAC_PI_2, PI, TAU};

/// Winkel auf −π…π
pub fn winkel(x: f64) -> f64 {
    let r = (x + PI).rem_euclid(TAU) - PI;
    if r.is_finite() { r } else { 0.0 }
}

const G: f64 = 9.81;

/// Ein Moment, wie ihn die Simulation beschreibt
#[derive(Debug, Clone, Copy, Default)]
pub struct Moment {
    pub zeit: f64,
    /// Geschwindigkeit in der Welt: x, oben, z (m/s)
    pub v: [f64; 3],
    /// Winkel der Nase, wie die Simulation ihn nennt (Bogenmaß)
    pub nase: Option<f64>,
    /// Lenkung, + = links
    pub lenkung: Option<f64>,
}

/// Ergebnis in den Achsen der App
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Lauf {
    /// Fahrtrichtung der Nase ab „Nord“ der Karte, im Uhrzeigersinn
    pub richtung: Option<f64>,
    pub laengs: Option<f64>,
    pub links: Option<f64>,
    /// Beschleunigung längs (mit Schwerkraft am Hang, wie bei iRacing) und nach links (m/s²)
    pub beschl_laengs: Option<f64>,
    pub beschl_links: Option<f64>,
    /// Drehrate, + = links (rad/s)
    pub drehrate: Option<f64>,
    /// Steigung der Fahrt (Bogenmaß, + = bergauf)
    pub steigung: Option<f64>,
}

const KOMBI: usize = 8;

#[derive(Debug, Clone)]
pub struct Bewegung {
    /// +1: x zeigt nach Osten, z nach Norden; −1: z zeigt nach Süden
    pub haendig: f64,
    /// Spiegelung an der Lenkung geprüft (oder von der Simulation belegt)
    pub sicher: bool,
    links_rechts: (f64, u32),
    fehler: [f64; KOMBI],
    gezaehlt: u32,
    spanne: (f64, f64),
    summe: f64,
    /// (Drehsinn, Nullpunkt) des Winkels der Nase
    kompass: Option<(f64, f64)>,
    vorher: Option<(Moment, f64, f64)>,
    glatt: [f64; 3],
}

impl Bewegung {
    pub fn neu(haendig: f64, sicher: bool) -> Bewegung {
        Bewegung { haendig, sicher, links_rechts: (0.0, 0), fehler: [0.0; KOMBI], gezaehlt: 0, spanne: (0.0, 0.0), summe: 0.0, kompass: None, vorher: None, glatt: [0.0; 3] }
    }

    /// Richtung eines Vektors auf der Karte (ab Nord, im Uhrzeigersinn)
    fn kurs(&self, x: f64, z: f64) -> f64 {
        x.atan2(self.haendig * z)
    }

    fn versuch(i: usize) -> (f64, f64) {
        (if i < 4 { 1.0 } else { -1.0 }, (i % 4) as f64 * FRAC_PI_2)
    }

    /// Winkel, wie ihn die Simulation nennt → Richtung auf der Karte; nur, wenn der Kompass steht
    fn nase(&self, roh: Option<f64>) -> Option<f64> {
        let (s, o) = self.kompass?;
        roh.map(|r| winkel(s * r + o))
    }

    pub fn aufnehmen(&mut self, m: Moment) -> Lauf {
        let [vx, vy, vz] = m.v;
        let v = vx.hypot(vz);
        if !(v.is_finite() && vy.is_finite() && v < 200.0) {
            self.vorher = None;
            return Lauf::default();
        }
        let faehrt = v > 3.0;
        let mut kurs = self.kurs(vx, vz);
        let dt = self.vorher.map(|(a, _, _)| m.zeit - a.zeit).filter(|d| *d > 0.002 && *d < 0.5);

        // Spiegelung: lenkt es nach rechts und dreht die Karte nach links, liegt sie verkehrt herum
        if !self.sicher && v > 12.0 {
            if let (Some(dt), Some((_, k, _)), Some(l)) = (dt, self.vorher, m.lenkung) {
                let dreh = winkel(kurs - k) / dt; // + = rechtsherum
                if l.abs() > 0.06 && dreh.abs() > 0.06 && dreh.abs() < 3.0 {
                    self.links_rechts.0 += if (dreh > 0.0) == (l < 0.0) { 1.0 } else { -1.0 };
                    self.links_rechts.1 += 1;
                    if self.links_rechts.1 >= 90 {
                        let (s, n) = self.links_rechts;
                        if s.abs() > 0.6 * n as f64 {
                            if s < 0.0 {
                                self.haendig = -self.haendig;
                                self.kompass = None;
                                self.fehler = [0.0; KOMBI];
                                self.gezaehlt = 0;
                                self.vorher = None;
                                kurs = self.kurs(vx, vz);
                            }
                            self.sicher = true;
                        }
                        self.links_rechts = (0.0, 0);
                    }
                }
            }
        }

        // Kompass: welcher Drehsinn und Nullpunkt bringt die Nase dahin, wohin das Auto fährt?
        if self.kompass.is_none() && v > 14.0 {
            if let Some(r) = m.nase {
                if let Some((_, k, _)) = self.vorher {
                    self.summe += winkel(kurs - k);
                }
                if self.gezaehlt == 0 {
                    self.summe = 0.0;
                    self.spanne = (0.0, 0.0);
                }
                self.spanne = (self.spanne.0.min(self.summe), self.spanne.1.max(self.summe));
                for (i, f) in self.fehler.iter_mut().enumerate() {
                    let (s, o) = Self::versuch(i);
                    *f += winkel(s * r + o - kurs).abs();
                }
                self.gezaehlt += 1;
                if self.gezaehlt >= 90 && self.spanne.1 - self.spanne.0 > 0.5 {
                    let n = self.gezaehlt as f64;
                    let mut nach: Vec<(usize, f64)> = self.fehler.iter().map(|f| f / n).enumerate().collect();
                    nach.sort_by(|a, b| a.1.total_cmp(&b.1));
                    if nach[0].1 < 0.12 && nach[1].1 > 2.0 * nach[0].1 {
                        self.kompass = Some(Self::versuch(nach[0].0));
                    } else if self.gezaehlt > 3000 {
                        self.fehler = [0.0; KOMBI];
                        self.gezaehlt = 0;
                    }
                }
            }
        }

        let nase = self.nase(m.nase).or_else(|| faehrt.then_some(kurs));
        let mut l = Lauf { richtung: nase, steigung: faehrt.then(|| vy.atan2(v)), ..Default::default() };
        if let Some(n) = nase {
            let schraeg = winkel(kurs - n);
            l.laengs = Some(v * schraeg.cos());
            l.links = Some(if self.kompass.is_some() { -v * schraeg.sin() } else { 0.0 });
        }
        if self.kompass.is_none() {
            l.links = None; // ohne geprüften Kompass kein Schräglauf
            l.laengs = None;
        }
        if let (Some(dt), Some((a, _, n0)), Some(n)) = (dt, self.vorher, nase) {
            let (ax, az) = ((vx - a.v[0]) / dt, self.haendig * (vz - a.v[2]) / dt);
            let laengs = ax * n.sin() + az * n.cos() + G * vy.atan2(v.max(1.0)).sin();
            let links = -ax * n.cos() + az * n.sin();
            let dreh = -winkel(n - n0) / dt;
            // gut 30 ms geglättet: ruhig genug für Kurven, schnell genug für einen Einschlag
            let k = (dt / 0.03).min(1.0);
            for (g, x) in self.glatt.iter_mut().zip([laengs, links, dreh]) {
                *g += (x - *g) * k;
            }
            l.beschl_laengs = Some(self.glatt[0]);
            l.beschl_links = Some(self.glatt[1]);
            l.drehrate = Some(self.glatt[2]);
        }
        self.vorher = Some((m, kurs, nase.unwrap_or(kurs)));
        l
    }

    /// Lage eines anderen Autos: Meter voraus und Meter links (nur, wenn die Seite geprüft ist)
    pub fn neben(&self, richtung: f64, ich: [f64; 3], er: [f64; 3]) -> Option<(f64, f64, f64)> {
        if !self.sicher {
            return None;
        }
        let (dx, dz) = (er[0] - ich[0], self.haendig * (er[2] - ich[2]));
        let (s, c) = richtung.sin_cos();
        Some((dx * s + dz * c, -dx * c + dz * s, er[1] - ich[1]))
    }

    /// Spotter wie bei iRacing: 1 frei, 2 links, 3 rechts, 4 beidseitig, 5 zwei links, 6 zwei rechts
    pub fn seite(&self, richtung: Option<f64>, ich: Option<[f64; 3]>, andere: impl Iterator<Item = [f64; 3]>) -> Option<i32> {
        let (r, ich) = (richtung?, ich?);
        if !self.sicher {
            return None;
        }
        let (mut links, mut rechts) = (0, 0);
        for er in andere {
            let Some((vor, li, hoch)) = self.neben(r, ich, er) else { continue };
            // Mitte zu Mitte: gut eine Autolänge vor oder hinter dir und höchstens eine Fahrspur weiter
            if vor.abs() > 5.0 || !(1.2..5.5).contains(&li.abs()) || hoch.abs() > 3.0 {
                continue;
            }
            if li > 0.0 { links += 1 } else { rechts += 1 }
        }
        Some(match (links, rechts) {
            (0, 0) => 1,
            (0, 1) => 3,
            (0, _) => 6,
            (1, 0) => 2,
            (_, 0) => 5,
            _ => 4,
        })
    }
}

/// Fortlaufende Sitzungszeit für Simulationen, die nur die Zeit der laufenden Runde nennen. Beim Überfahren der Linie zählt
/// die amtliche Rundenzeit – so stimmen die Runden der App auf die Tausendstel mit der Simulation überein.
#[derive(Debug, Clone, Default)]
pub struct Uhr {
    zuletzt: Option<(f64, f64)>, // (Uhr des PCs, Sitzungszeit)
    start: Option<f64>,
    runde: i64,
}

impl Uhr {
    /// `pc` = Uhr des PCs (s, nur vorwärts), `rundenzeit` = seit der Linie (s), `letzte` = letzte Rundenzeit (s)
    pub fn stellen(&mut self, pc: f64, rundenzeit: Option<f64>, runde: i64, letzte: Option<f64>) -> f64 {
        let frei = self.zuletzt.map_or(0.0, |(p, z)| z + (pc - p).max(0.0));
        let zeit = match rundenzeit.filter(|t| *t >= 0.0) {
            None => {
                self.start = None;
                frei
            }
            Some(t) => {
                if let Some(s) = self.start.filter(|_| runde != self.runde) {
                    // neue Runde: Beginn = alter Beginn + amtliche Zeit, wenn sie schon da ist und passt
                    self.start = letzte.map(|l| s + l).filter(|n| (n + t - frei).abs() < 0.3);
                }
                let s = self.start.filter(|s| (s + t - frei).abs() < 0.5).unwrap_or(frei - t);
                self.start = Some(s);
                s + t
            }
        };
        self.runde = runde;
        let zeit = self.zuletzt.map_or(zeit, |(_, z)| zeit.max(z));
        self.zuletzt = Some((pc, zeit));
        zeit
    }
}

/// Restzeit, deren Einheit die Simulation nicht (eindeutig) nennt: läuft sie tausendmal schneller als die Uhr, sind es
/// Millisekunden. Vorher gibt es keine Angabe.
#[derive(Debug, Clone, Default)]
pub struct Restzeit {
    vorher: Option<(f64, f64)>,
    teiler: Option<f64>,
}

impl Restzeit {
    pub fn lesen(&mut self, pc: f64, wert: Option<f64>) -> Option<f64> {
        let w = wert.filter(|w| *w > 0.0)?;
        if self.teiler.is_none() {
            match self.vorher {
                Some((p, a)) if pc - p > 1.0 => {
                    let tempo = (a - w) / (pc - p);
                    self.teiler = if (0.7..1.4).contains(&tempo) { Some(1.0) } else if (700.0..1400.0).contains(&tempo) { Some(1000.0) } else { None };
                    self.vorher = Some((pc, w));
                }
                None => self.vorher = Some((pc, w)),
                _ => {}
            }
        }
        self.teiler.map(|t| w / t).filter(|s| *s < 604_000.0)
    }
}

/// Gefahrene Meter von Linie zu Linie – die Streckenlänge, wenn die Simulation keine nennt
#[derive(Debug, Clone, Default)]
pub struct Laengenmesser {
    vorher: Option<(f64, f64)>, // (Zeit, Anteil)
    meter: f64,
    ganz: bool,
    pub laenge: Option<f64>,
}

impl Laengenmesser {
    pub fn fahren(&mut self, zeit: f64, anteil: f64, tempo: f64) {
        if let Some((z, a)) = self.vorher {
            let dt = zeit - z;
            if !(0.0..1.0).contains(&dt) || (anteil < a - 0.02 && !(a > 0.95 && anteil < 0.05)) {
                self.ganz = false;
            }
            self.meter += tempo * dt.clamp(0.0, 1.0);
            if a > 0.95 && anteil < 0.05 {
                if self.ganz && (300.0..80_000.0).contains(&self.meter) && self.laenge.is_none() {
                    self.laenge = Some(self.meter.round());
                }
                self.meter = 0.0;
                self.ganz = true;
            }
        }
        self.vorher = Some((zeit, anteil));
    }
}

#[cfg(test)]
pub mod testfahrt {
    //! Eine Runde auf einem Rechtskurs mit bekannter Wahrheit: Oval mit Schlenker, im Uhrzeigersinn, mit Hügel
    use super::*;

    #[derive(Debug, Clone, Copy)]
    pub struct Wahr {
        pub zeit: f64,
        pub anteil: f64,
        pub runde: i64,
        /// Ost, hoch, Nord (m) und Geschwindigkeit
        pub ort: [f64; 3],
        pub v: [f64; 3],
        /// Nase ab Nord im Uhrzeigersinn – im Bogen zeigt sie leicht nach innen
        pub nase: f64,
        /// Lenkung + = links (rad)
        pub lenkung: f64,
        pub tempo: f64,
    }

    pub const LAENGE: f64 = 2000.0;
    const RX: f64 = 380.0;
    fn ort(a: f64) -> [f64; 3] {
        let w = a * TAU;
        // im Uhrzeigersinn: bei a = 0 ganz im Westen, erst nach Norden
        let r = RX * (1.0 + 0.22 * (2.0 * w).cos());
        [-r * w.cos(), 6.0 * w.sin(), r * w.sin()]
    }
    /// Alle `dt` Sekunden ein Moment, `runden` lang; gleichmäßig im Anteil, Tempo folgt aus dem Weg
    pub fn fahren(runden: f64, dt: f64) -> Vec<Wahr> {
        let dauer = 40.0;
        let n = (runden * dauer / dt) as usize;
        (0..n)
            .map(|i| {
                let zeit = i as f64 * dt;
                let ganz = 0.4 + zeit / dauer;
                let h = 1e-5;
                let (p, q, m) = (ort(ganz - h), ort(ganz + h), ort(ganz));
                let v: Vec<f64> = (0..3).map(|k| (q[k] - p[k]) / (2.0 * h) / dauer).collect();
                let kurs = |a: f64| {
                    let (p, q) = (ort(a - h), ort(a + h));
                    (q[0] - p[0]).atan2(q[2] - p[2])
                };
                let dreh = winkel(kurs(ganz + 1e-3) - kurs(ganz - 1e-3)) / 2e-3 / dauer; // + = rechts
                Wahr {
                    zeit,
                    anteil: ganz.fract(),
                    runde: ganz as i64,
                    ort: m,
                    v: [v[0], v[1], v[2]],
                    nase: winkel(kurs(ganz) + dreh * 0.12),
                    lenkung: -dreh * 0.9,
                    tempo: v[0].hypot(v[2]),
                }
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Dieselbe Fahrt, einmal in jeder denkbaren Schreibweise: Das Ergebnis muss immer dasselbe sein
    #[test]
    fn findet_drehsinn_nullpunkt_und_spiegelung_selbst() {
        for welt in [1.0, -1.0] {
            for angenommen in [1.0, -1.0] {
                for sinn in [1.0, -1.0] {
                    for null in [0.0, FRAC_PI_2, PI] {
                        let mut b = Bewegung::neu(angenommen, false);
                        let mut letzter = None;
                        for w in testfahrt::fahren(1.0, 1.0 / 60.0) {
                            let l = b.aufnehmen(Moment { zeit: w.zeit, v: [w.v[0], w.v[1], welt * w.v[2]], nase: Some(winkel(sinn * w.nase + null)), lenkung: Some(w.lenkung) });
                            letzter = Some((w, l));
                        }
                        let (w, l) = letzter.unwrap();
                        assert!(b.sicher && b.haendig == welt, "Spiegelung {welt} {angenommen}");
                        assert!(winkel(l.richtung.unwrap() - w.nase).abs() < 1e-6, "{welt} {angenommen} {sinn} {null}");
                        let schraeg = winkel(w.v[0].atan2(w.v[2]) - w.nase);
                        assert!((l.links.unwrap() + w.tempo * schraeg.sin()).abs() < 1e-6);
                        // Rechtskurs: Beschleunigung nach rechts, Drehrate nach rechts
                        assert!(l.beschl_links.unwrap() < -1.0 && l.drehrate.unwrap() < 0.0, "{l:?}");
                    }
                }
            }
        }
    }

    #[test]
    fn spotter_nennt_die_richtige_seite_und_schweigt_ungeprueft() {
        let fahrt = testfahrt::fahren(1.0, 1.0 / 60.0);
        let mut b = Bewegung::neu(-1.0, false);
        assert_eq!(b.seite(Some(0.0), Some([0.0; 3]), [[2.0, 0.0, 0.0]].into_iter()), None, "ungeprüft: lieber nichts");
        for w in &fahrt {
            b.aufnehmen(Moment { zeit: w.zeit, v: w.v, nase: Some(w.nase), lenkung: Some(w.lenkung) });
        }
        let (r, ich) = (Some(FRAC_PI_2), Some([10.0, 0.0, 10.0])); // Nase nach Osten: Norden ist links
        let bei = |p: &[[f64; 3]]| b.seite(r, ich, p.iter().copied()).unwrap();
        assert_eq!(bei(&[]), 1);
        assert_eq!(bei(&[[11.0, 0.0, 13.0]]), 2, "nördlich = links");
        assert_eq!(bei(&[[9.0, 0.0, 7.5]]), 3);
        assert_eq!(bei(&[[9.0, 0.0, 7.5], [11.0, 0.0, 13.0]]), 4);
        assert_eq!(bei(&[[9.0, 0.0, 13.0], [11.0, 0.0, 13.5]]), 5);
        assert_eq!(bei(&[[30.0, 0.0, 13.0], [10.0, 0.0, 30.0], [10.0, 8.0, 13.0]]), 1, "zu weit weg oder auf der Brücke");
    }

    #[test]
    fn uhr_uebernimmt_die_amtliche_rundenzeit() {
        let mut u = Uhr::default();
        // Runde 1 dauert amtlich 60,000 s; der PC liest mit bis zu 12 ms Verzug
        let mut linie = None;
        let mut davor = 0.0;
        for i in 0..7200 {
            let wahr = i as f64 / 60.0;
            let pc = 100.0 + wahr + 0.004 * ((i * 7) % 4) as f64;
            let (runde, t) = if wahr < 60.0 { (1, wahr) } else { (2, wahr - 60.0) };
            let z = u.stellen(pc, Some(t), runde, (runde == 2).then_some(60.0));
            assert!(z >= davor);
            if runde == 2 && linie.is_none() {
                linie = Some(z - t);
            }
            davor = z;
        }
        let start = u.start.unwrap();
        assert!((linie.unwrap() - 60.0).abs() < 0.013 && (start - linie.unwrap()).abs() < 1e-9);
        // ohne Rundenzeit (Garage) läuft sie einfach weiter
        let z = u.stellen(300.0, None, 2, None);
        assert!(z > davor);
    }

    #[test]
    fn restzeit_erkennt_die_einheit() {
        for teiler in [1.0, 1000.0] {
            let mut r = Restzeit::default();
            assert_eq!(r.lesen(10.0, Some(600.0 * teiler)), None);
            assert_eq!(r.lesen(10.5, Some(599.5 * teiler)), None);
            assert_eq!(r.lesen(11.2, Some(598.8 * teiler)), Some(598.8));
            assert_eq!(r.lesen(12.0, Some(-1.0)), None);
        }
    }

    #[test]
    fn misst_die_streckenlaenge() {
        let mut l = Laengenmesser::default();
        let fahrt = testfahrt::fahren(2.0, 1.0 / 60.0);
        let weg: f64 = fahrt.iter().take(2400).map(|w| w.tempo / 60.0).sum();
        for w in &fahrt {
            l.fahren(w.zeit, w.anteil, w.tempo);
        }
        assert!((l.laenge.unwrap() - weg).abs() < weg * 0.002, "{:?} statt {weg}", l.laenge);
    }
}
