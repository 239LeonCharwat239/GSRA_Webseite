//! Automobilista 2: ein Speicherbereich („Shared Memory: Project CARS 2“ in den Einstellungen des Spiels).
//!
//! Die Reihenfolge der Felder steht in der öffentlichen Kopfdatei des Herstellers (Fassung 14). Achsen und Drehsinn sind dort
//! nicht beschrieben – das prüft bewegung.rs an den Daten. Wie nass die Strecke ist, verrät das Spiel nicht, nur den Regen.

use crate::andere::{flagge, garage, klassenplaetze, strecke, stueck, Kennung, Linie, Quelle, SitzungsMelder, ABSTAND_S, LENKUNG_UNBEKANNT, PSI};
use crate::aufbau::{Bild, Plan};
use crate::bewegung::{Bewegung, Moment, Restzeit, Uhr};
use crate::irsdk::{FahrerInfo, Fehler, Feld, Probe, Sitzung, Zustand};
use crate::leser::{AlleWert, Lesung, Speicher};

const FAHRER: usize = 64;
const TEILNEHMER: &str = "aktiv:b8, name:c8[64], ort:f32[3], strecke:f32, platz:u32, erledigt:u32, runde:u32, sektor:i32";
const AUFBAU: &str = "version:u32, bau:u32, gameState:u32, sessionState:u32, raceState:u32, ich:i32, anzahl:i32, teilnehmer:@t[64], \
unfilteredThrottle:f32, unfilteredBrake:f32, unfilteredSteering:f32, unfilteredClutch:f32, carName:c8[64], carClassName:c8[64], lapsInEvent:u32, \
trackLocation:c8[64], trackVariation:c8[64], trackLength:f32, numSectors:i32, lapInvalidated:b8, bestLapTime:f32, lastLapTime:f32, currentTime:f32, \
splitTimeAhead:f32, splitTimeBehind:f32, splitTime:f32, eventTimeRemaining:f32, personalFastestLapTime:f32, worldFastestLapTime:f32, \
currentSector1Time:f32, currentSector2Time:f32, currentSector3Time:f32, fastestSector1Time:f32, fastestSector2Time:f32, fastestSector3Time:f32, \
personalFastestSector1Time:f32, personalFastestSector2Time:f32, personalFastestSector3Time:f32, worldFastestSector1Time:f32, \
worldFastestSector2Time:f32, worldFastestSector3Time:f32, highestFlagColour:u32, highestFlagReason:u32, pitMode:u32, pitSchedule:u32, carFlags:u32, \
oilTempCelsius:f32, oilPressureKPa:f32, waterTempCelsius:f32, waterPressureKPa:f32, fuelPressureKPa:f32, fuelLevel:f32, fuelCapacity:f32, speed:f32, \
rpm:f32, maxRPM:f32, brake:f32, throttle:f32, clutch:f32, steering:f32, gear:i32, numGears:i32, odometerKM:f32, antiLockActive:b8, \
lastOpponentCollisionIndex:i32, lastOpponentCollisionMagnitude:f32, boostActive:b8, boostAmount:f32, orientation:f32[3], localVelocity:f32[3], \
worldVelocity:f32[3], angularVelocity:f32[3], localAcceleration:f32[3], worldAcceleration:f32[3], extentsCentre:f32[3], tyreFlags:u32[4], \
terrain:u32[4], tyreY:f32[4], tyreRPS:f32[4], tyreSlipSpeed:f32[4], tyreTemp:f32[4], tyreGrip:f32[4], tyreHeightAboveGround:f32[4], \
tyreLateralStiffness:f32[4], tyreWear:f32[4], brakeDamage:f32[4], suspensionDamage:f32[4], brakeTempCelsius:f32[4], tyreTreadTemp:f32[4], \
tyreLayerTemp:f32[4], tyreCarcassTemp:f32[4], tyreRimTemp:f32[4], tyreInternalAirTemp:f32[4], crashState:u32, aeroDamage:f32, engineDamage:f32, \
ambientTemperature:f32, trackTemperature:f32, rainDensity:f32, windSpeed:f32, windDirectionX:f32, windDirectionY:f32, cloudBrightness:f32, \
sequenceNumber:u32, wheelLocalPositionY:f32[4], suspensionTravel:f32[4], suspensionVelocity:f32[4], airPressure:f32[4], engineSpeed:f32, \
engineTorque:f32, wings:f32[2], handBrake:f32, currentSector1Times:f32[64], currentSector2Times:f32[64], currentSector3Times:f32[64], \
fastestSector1Times:f32[64], fastestSector2Times:f32[64], fastestSector3Times:f32[64], fastestLapTimes:f32[64], lastLapTimes:f32[64], \
lapsInvalidated:b8[64], raceStates:u32[64], pitModes:u32[64], orientations:@o[64], speeds:f32[64], carNames:@n[64], carClassNames:@n[64], \
enforcedPitStopLap:i32, translatedTrackLocation:c8[64], translatedTrackVariation:c8[64], brakeBias:f32, turboBoostPressure:f32, \
tyreCompound:c8[160], pitSchedules:u32[64], highestFlagColours:u32[64], highestFlagReasons:u32[64], nationalities:u32[64], snowDensity:f32, \
sessionDuration:f32, sessionAdditionalLaps:i32, tyreTempLeft:f32[4], tyreTempCenter:f32[4], tyreTempRight:f32[4], drsState:u32, rideHeight:f32[4], \
joyPad0:u32, dPad:u32, antiLockSetting:i32, tractionControlSetting:i32, ersDeploymentMode:i32, ersAutoModeEnabled:b8, clutchTemp:f32, \
clutchWear:f32, clutchOverheated:b8, clutchSlipping:b8, yellowFlagState:i32, sessionIsPrivate:b8, launchStage:i32";

/// Untergrund (Liste der Kopfdatei) → wie iRacing: 1 Asphalt, 11 Randstein, 15 Gras, 19 Erde, 23 Sand, 24 Kies …
fn belag(t: i64) -> i32 {
    match t {
        6 | 7 | 24 | 27 | 28 => 15,
        8 | 9 => 24,
        10 | 25 | 40 | 41 => 11,
        15 | 16 | 42 | 43 => 23,
        17 | 18 | 22 => 19,
        26 => 26,
        32 => 27,
        _ => 1,
    }
}

pub struct Ams2 {
    plan: Plan,
    teil: Plan,
    kern: Kern,
    folge: Option<i64>,
    zuletzt: f64,
    roh: Vec<u8>,
}

/// Was über mehrere Messpunkte hinweg gemerkt wird
struct Kern {
    bewegung: Bewegung,
    uhr: Uhr,
    rest: Restzeit,
    linie: Linie,
    kennung: Kennung,
    melder: SitzungsMelder,
    tick: i32,
}

impl Ams2 {
    pub fn neu() -> Ams2 {
        let teil = Plan::neu(8, TEILNEHMER, &[]);
        let (drei, name) = (Plan::neu(8, "x:f32[3]", &[]), Plan::neu(8, "t:c8[64]", &[]));
        Ams2 {
            plan: Plan::neu(8, AUFBAU, &[("t", &teil), ("o", &drei), ("n", &name)]),
            teil,
            kern: Kern {
                bewegung: Bewegung::neu(1.0, false),
                uhr: Uhr::default(),
                rest: Restzeit::default(),
                linie: Linie::default(),
                kennung: Kennung::default(),
                melder: SitzungsMelder::default(),
                tick: 0,
            },
            folge: None,
            zuletzt: f64::MIN,
            roh: Vec::new(),
        }
    }
}

struct Teilnehmer {
    aktiv: bool,
    name: String,
    ort: Option<[f64; 3]>,
    weg: Option<f64>,
    platz: Option<f64>,
    erledigt: i64,
    runde: Option<i64>,
}
fn teilnehmer(plan: &Plan, teil: &Plan, b: &[u8], i: usize) -> Option<Teilnehmer> {
    let t = Bild::ab(teil, b, plan.block("teilnehmer", i)?);
    Some(Teilnehmer {
        aktiv: t.ja("aktiv"),
        name: t.text("name"),
        ort: t.drei("ort"),
        weg: t.von_bis("strecke", -1000.0, 100_000.0),
        platz: t.von_bis("platz", 1.0, 200.0),
        erledigt: t.ganz("erledigt").filter(|r| (0..10_000).contains(r)).unwrap_or(0),
        runde: t.ganz("runde").filter(|r| (0..10_000).contains(r)),
    })
}
/// Name Nr. `i` aus einer Liste fester Länge
fn listenname(plan: &Plan, b: &[u8], liste: &str, i: usize) -> String {
    let Some(p) = plan.block(liste, i) else { return String::new() };
    let Some(b) = b.get(p..p + 64) else { return String::new() };
    let b = &b[..b.iter().position(|&c| c == 0).unwrap_or(b.len())];
    String::from_utf8_lossy(b).chars().filter(|c| !c.is_control()).collect::<String>().trim().to_string()
}
fn zeit(x: Option<f64>) -> Option<f64> {
    x.filter(|t| *t > 0.0 && *t < 36_000.0)
}

impl Quelle for Ams2 {
    fn lesen(&mut self, bereiche: &[&dyn Speicher], pc: f64, feld: bool) -> Result<Lesung, Fehler> {
        let [bereich] = bereiche else { return Err(Fehler::ZuKurz) };
        let laenge = self.plan.groesse.min(bereich.groesse());
        let zaehler = self.plan.stelle("sequenceNumber").map_or(0, |s| s.pos);
        // ungerade = das Spiel schreibt gerade; vorher und nachher gleich = ganzer Stand
        let mut b = Vec::new();
        for _ in 0..4 {
            let vorher = stueck(*bereich, zaehler, 4)?;
            b = stueck(*bereich, 0, laenge)?;
            if vorher[0] & 1 == 0 && stueck(*bereich, zaehler, 4)? == vorher {
                break;
            }
            b.clear();
        }
        if b.is_empty() {
            return Ok(Lesung { verbunden: true, ..Default::default() });
        }
        let g = Bild::neu(&self.plan, &b);
        let version = g.ganz("version").unwrap_or(0);
        let lage = g.ganz("gameState").unwrap_or(0);
        if version == 0 || !(2..=6).contains(&lage) {
            self.folge = None;
            self.kern.linie.vergessen();
            return Ok(Lesung::default());
        }
        if !(8..=99).contains(&version) {
            return Err(Fehler::Version(version as i32));
        }
        let mut lesung = Lesung { verbunden: true, ..Default::default() };
        let folge = g.ganz("sequenceNumber");
        if self.folge == folge || pc - self.zuletzt < ABSTAND_S {
            return Ok(lesung);
        }
        self.folge = folge;
        self.zuletzt = pc;

        let anzahl = g.ganz("anzahl").unwrap_or(0).clamp(0, FAHRER as i64) as usize;
        let ich = g.ganz("ich").and_then(|i| usize::try_from(i).ok()).filter(|i| *i < anzahl);
        let alle: Vec<Teilnehmer> = (0..anzahl).filter_map(|i| teilnehmer(&self.plan, &self.teil, &b, i)).collect();
        let meter = g.von_bis("trackLength", 200.0, 100_000.0);
        let art = match g.ganz("sessionState").unwrap_or(0) {
            1 | 2 => "Practice",
            3 => "Qualify",
            4 | 5 => "Race",
            6 => "Time Attack",
            _ => "",
        };
        let mut klassen: Vec<String> = Vec::new();
        let mut klasse_nr = |n: &str| -> Option<i32> {
            if n.is_empty() {
                return None;
            }
            if let Some(i) = klassen.iter().position(|k| k == n) {
                return Some(i as i32);
            }
            klassen.push(n.to_string());
            Some(klassen.len() as i32 - 1)
        };
        let auto = g.text("carName");
        let fahrer: Vec<FahrerInfo> = alle
            .iter()
            .enumerate()
            .filter(|(_, t)| t.aktiv && !t.name.is_empty())
            .map(|(i, t)| {
                let klasse_name = listenname(&self.plan, &b, "carClassNames", i);
                FahrerInfo { idx: i as i32, name: t.name.clone(), fahrzeug: listenname(&self.plan, &b, "carNames", i), klasse: klasse_nr(&klasse_name), klasse_name, ..Default::default() }
            })
            .collect();
        let tank = g.von_bis("fuelCapacity", 1.0, 500.0);
        let sauber = |t: String| t.replace('_', " ");
        let mischung: String = g.text("tyreCompound").chars().take(39).collect();
        let s = Sitzung {
            strecke: strecke(&sauber(g.text("trackLocation")), &sauber(g.text("trackVariation")), "ams2"),
            streckenlaenge_m: meter,
            fahrzeug: Some(auto).filter(|a| !a.is_empty()),
            sitzungsart: Some(art.to_string()).filter(|a| !a.is_empty()),
            fahrer,
            tank_l: tank,
            reifen_mischungen: Some(mischung).filter(|m| !m.is_empty()).into_iter().collect(),
            drehzahl_max: g.von_bis("maxRPM", 1000.0, 25_000.0),
            simulation: "ams2".into(),
            ..Default::default()
        };
        if s.strecke.is_none() || s.fahrzeug.is_none() {
            return Ok(lesung);
        }
        let klasse: Vec<Option<f64>> = (0..alle.len()).map(|i| s.fahrer.iter().find(|f| f.idx == i as i32).and_then(|f| f.klasse).map(f64::from)).collect();
        lesung.sitzung = self.kern.melder.neu(s);
        // Pause, Neustart, Wiederholung: die Uhr steht
        let (Some(ich), 2 | 4) = (ich, lage) else { return Ok(lesung) };
        let mein = &alle[ich];

        let k = &mut self.kern;
        let tempo = g.von_bis("speed", 0.0, 200.0);
        let rundenzeit = g.von_bis("currentTime", 0.0, 36_000.0);
        let letzte = zeit(g.z("lastLapTime")).or(zeit(g.an("lastLapTimes", ich)));
        let spur = mein.weg.zip(meter).map(|(w, l)| (w / l).clamp(0.0, 1.0));
        let anteil = k.linie.richten(spur, rundenzeit, tempo, meter, mein.erledigt);
        let uhr = k.uhr.stellen(pc, rundenzeit, mein.erledigt, letzte);
        let lenkung = g.von_bis("steering", -1.5, 1.5).map(|l| -l * LENKUNG_UNBEKANNT.to_radians());
        let lauf = k.bewegung.aufnehmen(Moment { zeit: uhr, v: g.drei("worldVelocity").unwrap_or_default(), nase: g.an("orientation", 1), lenkung });

        let gasse = g.ganz("pitMode").unwrap_or(0);
        let raeder: Vec<i32> = (0..4).map(|i| belag(g.an("terrain", i).unwrap_or(0.0) as i64)).collect();
        let daneben = raeder.iter().all(|b| *b >= 15);
        let mut fl = match g.ganz("highestFlagColour") {
            Some(1) => flagge::GRUEN,
            Some(2) => flagge::BLAU,
            Some(4) => flagge::LETZTE,
            Some(5) => flagge::ROT,
            Some(6 | 7) => flagge::GELB,
            Some(8) => flagge::VERWARNUNG,
            Some(9) => flagge::REPARATUR,
            Some(10) => flagge::SCHWARZ,
            Some(11) => flagge::KARIERT,
            _ => 0,
        };
        if version >= 10 && g.ganz("yellowFlagState").is_some_and(|y| (1..=6).contains(&y)) {
            fl |= flagge::SAFETY_CAR | flagge::GELB;
        }
        let rennen = art == "Race";
        let lauf_stand = g.ganz("raceState").unwrap_or(0);
        k.tick += 1;
        let probe = Probe {
            tick: k.tick,
            zeit: Some(uhr),
            runde: Some(mein.runde.unwrap_or(mein.erledigt + 1) as i32),
            anteil,
            meter: anteil.zip(meter).map(|(a, l)| a * l),
            tempo,
            drehzahl: g.von_bis("rpm", 0.0, 30_000.0),
            gang: g.ganz("gear").filter(|x| (-1..=12).contains(x)).map(|x| x as i32),
            gas: g.von_bis("throttle", 0.0, 1.0),
            bremse: g.von_bis("brake", 0.0, 1.0),
            lenkung,
            sprit: g.von_bis("fuelLevel", 0.0, 1.0).zip(tank).map(|(a, t)| a * t),
            rundenzeit,
            letzte_runde: letzte,
            beste_runde: zeit(g.an("fastestLapTimes", ich)).or(zeit(g.z("bestLapTime"))),
            auf_strecke: Some(true),
            in_box: Some(gasse != 0),
            richtung: lauf.richtung,
            seite: k.bewegung.seite(lauf.richtung, mein.ort, alle.iter().enumerate().filter(|(i, t)| *i != ich && t.aktiv).filter_map(|(_, t)| t.ort).filter(|o| *o != [0.0; 3])),
            quer_beschl: lauf.beschl_links,
            laengs_beschl: lauf.beschl_laengs,
            tempo_laengs: lauf.laengs,
            tempo_links: lauf.links,
            tempo_hoch: g.an("worldVelocity", 1),
            neigung: lauf.steigung,
            drehrate: lauf.drehrate,
            lage: Some(match gasse {
                2 => 1,
                1 | 3 | 5 => 2,
                _ if daneben => 0,
                _ => 3,
            }),
            flaggen: Some(fl),
            rest_zeit: k.rest.lesen(pc, g.z("eventTimeRemaining")),
            rest_runden: g.ganz("lapsInEvent").filter(|n| rennen && (1..10_000).contains(n)).map(|n| (n - mein.erledigt).max(0) as i32),
            sitzung_status: Some(if g.ganz("sessionState") == Some(4) { 3 } else if rennen && lauf_stand == 1 { 2 } else if fl & flagge::KARIERT != 0 || lauf_stand == 3 { 5 } else { 4 }),
            fahrhoehe: g.vier("rideHeight", 0.005, 0.6, 0.01, 0.0),
            daempfer_weg: Some(g.vier("suspensionTravel", -1.0, 1.0, 1.0, 0.0)).filter(|w| w.iter().any(|x| x.is_some_and(|x| x != 0.0))).unwrap_or_default(),
            luft_temp: g.von_bis("ambientTemperature", -40.0, 60.0),
            strecke_temp: g.von_bis("trackTemperature", -40.0, 90.0),
            wind: g.von_bis("windSpeed", 0.0, 100.0),
            regen: g.von_bis("rainDensity", 0.0, 1.0),
            reifen_mischung: Some(0),
            untergrund: Some(if daneben { raeder[0] } else if raeder.contains(&11) { 11 } else { 1 }),
            randstein_raeder: Some(raeder.iter().enumerate().filter(|(_, b)| **b == 11).map(|(i, _)| 1 << i).sum()),
            kupplung: g.von_bis("clutch", 0.0, 1.0).map(|c| 1.0 - c),
            handbremse: g.von_bis("handBrake", 0.0, 1.0),
            abs_greift: Some(g.ja("antiLockActive")),
            sitzung_id: Some(k.kennung.pruefen(g.ganz("sessionState").unwrap_or(0), mein.erledigt)),
            runde_gueltig: Some(!g.ja("lapInvalidated")),
            ..Default::default()
        };
        if feld {
            let je = |f: &dyn Fn(usize, &Teilnehmer) -> Option<f64>| -> Vec<Option<f64>> { alle.iter().enumerate().map(|(i, t)| if t.aktiv { f(i, t) } else { None }).collect() };
            let platz = je(&|_, t| t.platz);
            lesung.feld = Some(Feld {
                zeit: Some(uhr),
                ich: Some(ich as i32),
                anteil: alle.iter().map(|t| if t.aktiv { t.weg.zip(meter).map(|(w, l)| (w / l).clamp(0.0, 1.0)) } else { Some(-1.0) }).collect(),
                runde: je(&|_, t| t.runde.map(|r| r as f64)),
                klassenplatz: klassenplaetze(&platz, &klasse),
                platz,
                in_box: je(&|i, _| g.an("pitModes", i).map(|m| f64::from(u8::from(m != 0.0)))),
                letzte: je(&|i, _| zeit(g.an("lastLapTimes", i))),
                beste: je(&|i, _| zeit(g.an("fastestLapTimes", i))),
                lage: je(&|i, _| {
                    Some(match g.an("pitModes", i).unwrap_or(0.0) as i32 {
                        2 | 4 => 1.0,
                        1 | 3 | 5 => 2.0,
                        _ => 3.0,
                    })
                }),
                klasse,
                zustand: zustand(&g),
                ..Default::default()
            });
        }
        lesung.probe = Some(if gasse == 4 || lage == 4 { garage(probe) } else { probe });
        self.roh = b;
        Ok(lesung)
    }

    fn alle(&self) -> Vec<AlleWert> {
        Bild::neu(&self.plan, &self.roh).alle("", FAHRER).into_iter().filter(|_| !self.roh.is_empty()).collect()
    }
}

fn zustand(g: &Bild) -> Zustand {
    let zonen = ["tyreTempLeft", "tyreTempCenter", "tyreTempRight"].map(|n| g.vier(n, 1.0, 300.0, 1.0, 0.0));
    let drei: Vec<Option<f64>> = (0..4).flat_map(|i| zonen.iter().map(move |z| z[i])).collect();
    let mittel: Vec<Option<f64>> = (0..4).map(|i| zonen.iter().map(|z| z[i]).sum::<Option<f64>>().map(|s| s / 3.0)).collect();
    let da = mittel.iter().any(Option::is_some);
    Zustand {
        bremsbalance: g.von_bis("brakeBias", 0.2, 0.9).map(|b| b * 100.0),
        tc: g.von_bis("tractionControlSetting", 0.0, 20.0),
        abs: g.von_bis("antiLockSetting", 0.0, 20.0),
        oel_temp: g.von_bis("oilTempCelsius", 1.0, 250.0),
        wasser_temp: g.von_bis("waterTempCelsius", 1.0, 250.0),
        oel_druck: g.von_bis("oilPressureKPa", 1.0, 2000.0).map(|p| p / 100.0),
        benzin_druck: g.von_bis("fuelPressureKPa", 1.0, 2000.0).map(|p| p / 100.0),
        reifen_rest: g.vier("tyreWear", 0.0, 1.0, -1.0, 1.0),
        reifen_temp: if da { mittel } else { g.vier("tyreTemp", 1.0, 300.0, 1.0, 0.0) },
        reifen_temp_zonen: if da { drei } else { Vec::new() },
        reifen_druck: g.vier("airPressure", 20.0, 1000.0, PSI, 0.0),
        reifen_live: Some(true),
        ..Default::default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::aufbau::{schreiben, text_schreiben};
    use crate::bewegung::{testfahrt, winkel};

    #[test]
    fn aufbau_ohne_packung() {
        let a = Ams2::neu();
        let pos = |n: &str| a.plan.stelle(n).unwrap().pos;
        assert_eq!((a.teil.groesse, pos("teilnehmer"), pos("unfilteredThrottle")), (100, 28, 28 + 6400));
        // vor jeder Zahl nach einem Wahrheitswert liegen drei leere Bytes
        assert_eq!(pos("bestLapTime") - pos("lapInvalidated"), 4);
        assert_eq!(pos("raceStates") - pos("lapsInvalidated"), 64);
    }

    fn fahrt() -> (Ams2, Vec<u8>) {
        let a = Ams2::neu();
        let mut b = vec![0u8; a.plan.groesse + 200];
        let p = &a.plan;
        schreiben(p, &mut b, 0, "version", 0, 14.0);
        schreiben(p, &mut b, 0, "gameState", 0, 2.0);
        schreiben(p, &mut b, 0, "sessionState", 0, 5.0);
        schreiben(p, &mut b, 0, "raceState", 0, 2.0);
        schreiben(p, &mut b, 0, "ich", 0, 1.0);
        schreiben(p, &mut b, 0, "anzahl", 0, 3.0);
        schreiben(p, &mut b, 0, "trackLength", 0, testfahrt::LAENGE);
        schreiben(p, &mut b, 0, "fuelCapacity", 0, 80.0);
        schreiben(p, &mut b, 0, "fuelLevel", 0, 0.5);
        schreiben(p, &mut b, 0, "lapsInEvent", 0, 10.0);
        schreiben(p, &mut b, 0, "brakeBias", 0, 0.56);
        for i in 0..4 {
            schreiben(p, &mut b, 0, "tyreWear", i, 0.1);
            schreiben(p, &mut b, 0, "rideHeight", i, 6.0);
        }
        text_schreiben(p, &mut b, 0, "trackLocation", "Interlagos");
        text_schreiben(p, &mut b, 0, "trackVariation", "Interlagos_GP");
        text_schreiben(p, &mut b, 0, "carName", "Formula Trainer");
        text_schreiben(p, &mut b, 0, "tyreCompound", "Slick");
        for (i, n) in ["Anna", "Kim Test", "Ben"].iter().enumerate() {
            let t = p.block("teilnehmer", i).unwrap();
            schreiben(&a.teil, &mut b, t, "aktiv", 0, 1.0);
            text_schreiben(&a.teil, &mut b, t, "name", n);
            schreiben(&a.teil, &mut b, t, "platz", 0, [1.0, 3.0, 2.0][i]);
            let pos = p.block("carClassNames", i).unwrap();
            b[pos..pos + 3].copy_from_slice([b"GT3", b"GT3", b"GT4"][i]);
        }
        (a, b)
    }

    #[test]
    fn ganze_fahrt_mit_spiegelverkehrter_welt() {
        let (mut a, mut b) = fahrt();
        let (mut linien, mut davor): (Vec<f64>, Option<Probe>) = (vec![], None);
        let mut letztes_feld = None;
        for (i, w) in testfahrt::fahren(4.0, 1.0 / 60.0).into_iter().enumerate() {
            let p = &a.plan;
            schreiben(p, &mut b, 0, "sequenceNumber", 0, (i as f64 + 1.0) * 2.0);
            schreiben(p, &mut b, 0, "currentTime", 0, w.anteil * 40.0);
            schreiben(p, &mut b, 0, "lastLapTime", 0, if w.runde > 0 { 40.0 } else { -1.0 });
            schreiben(p, &mut b, 0, "eventTimeRemaining", 0, 900_000.0 - w.zeit * 1000.0);
            schreiben(p, &mut b, 0, "speed", 0, w.tempo);
            schreiben(p, &mut b, 0, "gear", 0, 3.0);
            schreiben(p, &mut b, 0, "steering", 0, -w.lenkung / LENKUNG_UNBEKANNT.to_radians());
            // Welt gespiegelt gegenüber der Annahme
            for (k, x) in [w.v[0], w.v[1], -w.v[2]].into_iter().enumerate() {
                schreiben(p, &mut b, 0, "worldVelocity", k, x);
            }
            schreiben(p, &mut b, 0, "orientation", 1, winkel(-w.nase));
            let (s, c) = w.nase.sin_cos();
            for (n, seit) in [(0usize, 2.2), (1, 0.0), (2, 60.0)] {
                let t = p.block("teilnehmer", n).unwrap();
                for (k, x) in [w.ort[0] - seit * c, w.ort[1], -(w.ort[2] + seit * s)].into_iter().enumerate() {
                    schreiben(&a.teil, &mut b, t, "ort", k, x);
                }
                schreiben(&a.teil, &mut b, t, "strecke", 0, w.anteil * testfahrt::LAENGE);
                schreiben(&a.teil, &mut b, t, "erledigt", 0, w.runde as f64);
                schreiben(&a.teil, &mut b, t, "runde", 0, w.runde as f64 + 1.0);
            }
            let l = a.lesen(&[&b as &dyn Speicher], 500.0 + w.zeit, i % 6 == 0).unwrap();
            let p = l.probe.expect("Messpunkt");
            if let Some(q) = &davor {
                if q.anteil.unwrap() > 0.9 && p.anteil.unwrap() < 0.1 {
                    let (vor, nach) = (1.0 - q.anteil.unwrap(), p.anteil.unwrap());
                    linien.push(q.zeit.unwrap() + (p.zeit.unwrap() - q.zeit.unwrap()) * vor / (vor + nach));
                }
            }
            if w.zeit > 60.0 {
                assert_eq!(p.seite, Some(2), "Anna fährt links");
                assert!(winkel(p.richtung.unwrap() - w.nase).abs() < 1e-3);
                assert!((p.rest_zeit.unwrap() - (900.0 - w.zeit)).abs() < 0.1);
            }
            letztes_feld = l.feld.or(letztes_feld);
            davor = Some(p);
        }
        for w in linien.windows(2).skip(1) {
            assert!((w[1] - w[0] - 40.0).abs() < 0.003, "{linien:?}");
        }
        let (p, f) = (davor.unwrap(), letztes_feld.unwrap());
        assert_eq!((p.sprit, p.gang, p.lage, p.sitzung_status, p.rest_runden, p.runde_gueltig), (Some(40.0), Some(3), Some(3), Some(4), Some(6), Some(true)));
        assert_eq!((f.ich, f.platz[1], f.klassenplatz[1], f.klassenplatz[2]), (Some(1), Some(3.0), Some(2.0), Some(1.0)));
        assert!((f.zustand.bremsbalance.unwrap() - 56.0).abs() < 1e-4 && (f.zustand.reifen_rest[0].unwrap() - 0.9).abs() < 1e-6);
        assert!((p.fahrhoehe[0].unwrap() - 0.06).abs() < 1e-6);
    }

    #[test]
    fn halbe_daten_menue_und_garage() {
        let (mut a, mut b) = fahrt();
        schreiben(&a.plan, &mut b, 0, "sequenceNumber", 0, 7.0);
        let l = a.lesen(&[&b as &dyn Speicher], 1.0, false).unwrap();
        assert!(l.verbunden && l.probe.is_none() && l.sitzung.is_none(), "ungerade: wird gerade geschrieben");
        schreiben(&a.plan, &mut b, 0, "sequenceNumber", 0, 8.0);
        schreiben(&a.plan, &mut b, 0, "pitMode", 0, 4.0);
        let l = a.lesen(&[&b as &dyn Speicher], 2.0, false).unwrap();
        let s = l.sitzung.unwrap();
        assert_eq!((s.strecke.as_deref(), s.sitzungsart.as_deref(), s.fahrer.len()), (Some("Interlagos GP · AMS2"), Some("Race"), 3));
        assert_eq!((s.fahrer[2].klasse_name.as_str(), s.reifen_mischungen.join("")), ("GT4", "Slick".into()));
        assert_eq!(l.probe.unwrap().lage, Some(-1));
        schreiben(&a.plan, &mut b, 0, "sequenceNumber", 0, 10.0);
        schreiben(&a.plan, &mut b, 0, "gameState", 0, 3.0);
        assert!(a.lesen(&[&b as &dyn Speicher], 3.0, false).unwrap().probe.is_none(), "Pause");
        schreiben(&a.plan, &mut b, 0, "gameState", 0, 1.0);
        assert!(!a.lesen(&[&b as &dyn Speicher], 4.0, false).unwrap().verbunden, "Hauptmenü");
        schreiben(&a.plan, &mut b, 0, "gameState", 0, 2.0);
        schreiben(&a.plan, &mut b, 0, "version", 0, 3.0);
        assert_eq!(a.lesen(&[&b as &dyn Speicher], 5.0, false), Err(Fehler::Version(3)));
    }
}
