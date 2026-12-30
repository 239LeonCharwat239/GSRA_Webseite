//! F1 25: schickt seine Werte als Pakete über das Netz (UDP). Die App hört nur auf diesem PC zu (127.0.0.1, Port 20777) und
//! nimmt nur Pakete an, deren Format, Art und Länge genau passen.
//!
//! Alles ist lückenlos gepackt. Beschrieben sind: Welt in Metern, Richtung der Nase und der rechten Seite als Vektoren – damit
//! steht fest, wie herum die Karte liegt. Reifen in der Reihenfolge HL, HR, VL, VR. Wie nass die Strecke ist, nennt das Spiel
//! nicht, nur das Wetter und die Vorhersage. Sprit steht als Masse in den Daten; umgerechnet wird mit 0,75 kg je Liter.

use crate::andere::{flagge, garage, strecke, Kennung, Quelle, SitzungsMelder, ABSTAND_S, LENKUNG_UNBEKANNT, PSI};
use crate::aufbau::{Bild, Plan};
use crate::bewegung::{Bewegung, Moment};
use crate::irsdk::{Briefing, FahrerInfo, Fehler, Feld, Probe, Sitzung, Zustand};
use crate::leser::{AlleWert, Lesung, Speicher};

const FORMAT: u16 = 2025;
const AUTOS: usize = 22;
const KOPF: &str = "packetFormat:u16, gameYear:u8, major:u8, minor:u8, packetVersion:u8, packetId:u8, sessionUID:u64, sessionTime:f32, \
frame:u32, overallFrame:u32, ich:u8, zweiter:u8";
const BEWEGUNG: &str = "ort:f32[3], v:f32[3], vorn:i16[3], rechts:i16[3], gLateral:f32, gLongitudinal:f32, gVertical:f32, yaw:f32, pitch:f32, roll:f32";
const SITZUNG: &str = "kopf:@k, weather:u8, trackTemperature:i8, airTemperature:i8, totalLaps:u8, trackLength:u16, sessionType:u8, trackId:i8, \
formula:u8, sessionTimeLeft:u16, sessionDuration:u16, pitSpeedLimit:u8, gamePaused:u8, isSpectating:u8, spectatorCarIndex:u8, sliPro:u8, \
numMarshalZones:u8, marshalZones:@m[21], safetyCarStatus:u8, networkGame:u8, numForecast:u8, forecast:@w[64], forecastAccuracy:u8, aiDifficulty:u8, \
links:u32[3], pitStopWindowIdealLap:u8, pitStopWindowLatestLap:u8, pitStopRejoinPosition:u8, hilfen:u8[9], gameMode:u8, ruleSet:u8, timeOfDay:u32, \
einstellungen:u8[32], numSessionsInWeekend:u8, weekendStructure:u8[12], sector2Start:f32, sector3Start:f32";
const RUNDE: &str = "lastLapTimeInMS:u32, currentLapTimeInMS:u32, s1ms:u16, s1min:u8, s2ms:u16, s2min:u8, vornMs:u16, vornMin:u8, fuehrerMs:u16, \
fuehrerMin:u8, lapDistance:f32, totalDistance:f32, safetyCarDelta:f32, carPosition:u8, currentLapNum:u8, pitStatus:u8, numPitStops:u8, sector:u8, \
currentLapInvalid:u8, penalties:u8, totalWarnings:u8, cornerCuttingWarnings:u8, driveThrough:u8, stopGo:u8, gridPosition:u8, driverStatus:u8, \
resultStatus:u8, pitLaneTimerActive:u8, pitLaneTimeInLaneInMS:u16, pitStopTimerInMS:u16, pitStopShouldServePen:u8, speedTrap:f32, speedTrapLap:u8";
const TEILNEHMER: &str = "aiControlled:u8, driverId:u8, networkId:u8, teamId:u8, myTeam:u8, raceNumber:u8, nationality:u8, name:c8[32], \
yourTelemetry:u8, showOnlineNames:u8, techLevel:u16, platform:u8, numColours:u8, farben:u8[12]";
const TELEMETRIE: &str = "speed:u16, throttle:f32, steer:f32, brake:f32, clutch:u8, gear:i8, engineRPM:u16, drs:u8, revLightsPercent:u8, \
revLightsBitValue:u16, brakesTemperature:u16[4], tyresSurfaceTemperature:u8[4], tyresInnerTemperature:u8[4], engineTemperature:u16, \
tyresPressure:f32[4], surfaceType:u8[4]";
const STATUS: &str = "tractionControl:u8, antiLockBrakes:u8, fuelMix:u8, frontBrakeBias:u8, pitLimiterStatus:u8, fuelInTank:f32, fuelCapacity:f32, \
fuelRemainingLaps:f32, maxRPM:u16, idleRPM:u16, maxGears:u8, drsAllowed:u8, drsActivationDistance:u16, actualTyreCompound:u8, visualTyreCompound:u8, \
tyresAgeLaps:u8, vehicleFiaFlags:i8, enginePowerICE:f32, enginePowerMGUK:f32, ersStoreEnergy:f32, ersDeployMode:u8, ersHarvestedMGUK:f32, \
ersHarvestedMGUH:f32, ersDeployedThisLap:f32, networkPaused:u8";
const SCHADEN: &str = "tyresWear:f32[4], tyresDamage:u8[4], brakesDamage:u8[4], tyreBlisters:u8[4], teile:u8[18]";
const MEHR: &str = "kopf:@k, suspensionPosition:f32[4], suspensionVelocity:f32[4], suspensionAcceleration:f32[4], wheelSpeed:f32[4], \
wheelSlipRatio:f32[4], wheelSlipAngle:f32[4], wheelLatForce:f32[4], wheelLongForce:f32[4], heightOfCOGAboveGround:f32, localVelocity:f32[3], \
angularVelocity:f32[3], angularAcceleration:f32[3], frontWheelsAngle:f32, wheelVertForce:f32[4], frontAeroHeight:f32, rearAeroHeight:f32, \
frontRollAngle:f32, rearRollAngle:f32, chassisYaw:f32, chassisPitch:f32, wheelCamber:f32[4], wheelCamberGain:f32[4]";

/// Reifen: HL, HR, VL, VR → VL, VR, HL, HR
const RAD: [usize; 4] = [2, 3, 0, 1];
/// kg je Liter Benzin (üblicher Wert)
const DICHTE: f64 = 0.75;
/// voller Hybrid-Speicher (Regelwerk: 4 MJ)
const ERS_VOLL: f64 = 4_000_000.0;

const STRECKEN: &[(i64, &str)] = &[
    (0, "Melbourne"), (2, "Shanghai"), (3, "Bahrain"), (4, "Barcelona"), (5, "Monaco"), (6, "Montreal"), (7, "Silverstone"), (9, "Hungaroring"),
    (10, "Spa-Francorchamps"), (11, "Monza"), (12, "Singapur"), (13, "Suzuka"), (14, "Abu Dhabi"), (15, "Austin"), (16, "Interlagos"),
    (17, "Red Bull Ring"), (19, "Mexiko-Stadt"), (20, "Baku"), (26, "Zandvoort"), (27, "Imola"), (29, "Dschidda"), (30, "Miami"), (31, "Las Vegas"),
    (32, "Lusail"), (39, "Silverstone (rückwärts)"), (40, "Red Bull Ring (rückwärts)"), (41, "Zandvoort (rückwärts)"),
];
const TEAMS: &[(i64, &str)] = &[
    (0, "Mercedes"), (1, "Ferrari"), (2, "Red Bull Racing"), (3, "Williams"), (4, "Aston Martin"), (5, "Alpine"), (6, "RB"), (7, "Haas"), (8, "McLaren"),
    (9, "Sauber"), (41, "Einheitsauto"), (104, "Eigenes Team"), (129, "Konnersport"), (142, "APXGP 2024"), (154, "APXGP"), (155, "Konnersport 2024"),
    (158, "ART GP"), (159, "Campos"), (160, "Rodin Motorsport"), (161, "AIX Racing"), (162, "DAMS"), (163, "Hitech"), (164, "MP Motorsport"),
    (165, "Prema"), (166, "Trident"), (167, "Van Amersfoort Racing"), (168, "Invicta"), (185, "Mercedes 2024"), (186, "Ferrari 2024"),
    (187, "Red Bull Racing 2024"), (188, "Williams 2024"), (189, "Aston Martin 2024"), (190, "Alpine 2024"), (191, "RB 2024"), (192, "Haas 2024"),
    (193, "McLaren 2024"), (194, "Sauber 2024"),
];
/// Reifen, wie sie das Spiel zeigt
const MISCHUNGEN: [(i64, &str); 5] = [(16, "Soft"), (17, "Medium"), (18, "Hard"), (7, "Intermediate (Regen)"), (8, "Wet")];

fn auto(team: i64) -> String {
    let art = if (158..=168).contains(&team) { "Formel 2" } else { "Formel 1" };
    match TEAMS.iter().find(|(n, _)| *n == team) {
        Some((_, t)) => format!("{art} {t}"),
        None => "Formel 1".into(),
    }
}
fn mischung(x: Option<i64>) -> Option<i32> {
    MISCHUNGEN.iter().position(|(n, _)| Some(*n) == x).map(|i| i as i32)
}
/// Wetter 0 klar … 5 Gewitter als Anteil Regen
fn regen(wetter: i64) -> f64 {
    match wetter {
        3 => 0.25,
        4 => 0.6,
        5.. => 0.9,
        _ => 0.0,
    }
}
/// Untergrund: 0 Asphalt, 1 Randstein, 2 Beton, 3 Fels, 4 Kies, 5 Schlamm, 6 Sand, 7 Gras, 8 Wasser, 9 Pflaster, 10 Metall, 11 geriffelt
fn belag(x: i64) -> i32 {
    match x {
        1 | 11 => 11,
        3 | 5 => 19,
        4 => 24,
        6 => 23,
        7 => 15,
        _ => 1,
    }
}

/// je Paketart der letzte vollständige Inhalt
struct Art {
    nr: u8,
    plan: Plan,
    /// Plan eines Autos und wo die Liste beginnt
    je: Option<(Plan, usize)>,
    b: Vec<u8>,
}

pub struct F1 {
    kopf: Plan,
    zone: Plan,
    vorhersage: Plan,
    arten: Vec<Art>,
    bewegung: Bewegung,
    kennung: Kennung,
    melder: SitzungsMelder,
    neues: bool,
    fremd: bool,
    empfangen: Option<f64>,
    zuletzt: f64,
    bild: Option<i64>,
    zeit: f64,
    tick: i32,
}

const BEWEGT: u8 = 0;
const SITZT: u8 = 1;
const RUNDEN: u8 = 2;
const LEUTE: u8 = 4;
const FAHRT: u8 = 6;
const STAND: u8 = 7;
const KAPUTT: u8 = 10;
const GENAUER: u8 = 13;

impl F1 {
    pub fn neu() -> F1 {
        let kopf = Plan::neu(1, KOPF, &[]);
        let (zone, vorhersage) = (Plan::neu(1, "start:f32, flagge:i8", &[]), Plan::neu(1, "sessionType:u8, minuten:u8, wetter:u8, strecke:i8, streckeAend:i8, luft:i8, luftAend:i8, regen:u8", &[]));
        let liste = |nr: u8, vor: &str, je: &str, nach: &str| {
            let j = Plan::neu(1, je, &[]);
            let plan = Plan::neu(1, &format!("kopf:@k, {vor} autos:@a[22], {nach}"), &[("k", &kopf), ("a", &j)]);
            let ab = plan.block("autos", 0).unwrap_or(0);
            Art { nr, plan, je: Some((j, ab)), b: Vec::new() }
        };
        let arten = vec![
            liste(BEWEGT, "", BEWEGUNG, ""),
            Art { nr: SITZT, plan: Plan::neu(1, SITZUNG, &[("k", &kopf), ("m", &zone), ("w", &vorhersage)]), je: None, b: Vec::new() },
            liste(RUNDEN, "", RUNDE, "pb:u8, rivale:u8"),
            liste(LEUTE, "anzahl:u8,", TEILNEHMER, ""),
            liste(FAHRT, "", TELEMETRIE, "mfd:u8, mfd2:u8, suggestedGear:i8"),
            liste(STAND, "", STATUS, ""),
            liste(KAPUTT, "", SCHADEN, ""),
            Art { nr: GENAUER, plan: Plan::neu(1, MEHR, &[("k", &kopf)]), je: None, b: Vec::new() },
        ];
        F1 {
            kopf,
            zone,
            vorhersage,
            arten,
            bewegung: Bewegung::neu(1.0, false),
            kennung: Kennung::default(),
            melder: SitzungsMelder::default(),
            neues: false,
            fremd: false,
            empfangen: None,
            zuletzt: f64::MIN,
            bild: None,
            zeit: -1.0,
            tick: 0,
        }
    }
    fn art(&self, nr: u8) -> Option<&Art> {
        self.arten.iter().find(|a| a.nr == nr && !a.b.is_empty())
    }
    fn ganz(&self, nr: u8) -> Option<Bild<'_>> {
        self.art(nr).map(|a| Bild::neu(&a.plan, &a.b))
    }
    fn je(&self, nr: u8, i: usize) -> Option<Bild<'_>> {
        let a = self.art(nr)?;
        let (plan, ab) = a.je.as_ref()?;
        (i < AUTOS).then(|| Bild::ab(plan, &a.b, ab + i * plan.groesse))
    }
}

fn zeit(ms: Option<f64>) -> Option<f64> {
    ms.filter(|t| *t > 0.0 && *t < 36_000_000.0).map(|t| t / 1000.0)
}

impl Quelle for F1 {
    fn paket(&mut self, p: &[u8]) {
        let k = Bild::neu(&self.kopf, p);
        if p.len() < self.kopf.groesse {
            return;
        }
        if k.ganz("packetFormat") != Some(i64::from(FORMAT)) {
            self.fremd = true;
            return;
        }
        let nr = k.ganz("packetId").unwrap_or(255);
        if let Some(a) = self.arten.iter_mut().find(|a| i64::from(a.nr) == nr && a.plan.groesse == p.len()) {
            a.b = p.to_vec();
            self.neues = true;
            self.fremd = false;
        }
    }

    fn lesen(&mut self, _: &[&dyn Speicher], pc: f64, feld: bool) -> Result<Lesung, Fehler> {
        if self.neues {
            self.empfangen = Some(pc);
            self.neues = false;
        }
        if self.fremd {
            return Err(Fehler::Ungueltig("im Spiel bei „UDP-Format“ bitte 2025 wählen"));
        }
        // zwanzig Sekunden Stille: Hauptmenü oder Spiel beendet
        if self.empfangen.is_none_or(|e| pc - e > 20.0) {
            for a in &mut self.arten {
                a.b.clear();
            }
            self.empfangen = None;
            return Ok(Lesung::default());
        }
        let mut lesung = Lesung { verbunden: true, ..Default::default() };
        let (Some(b), Some(s), Some(r), Some(f)) = (self.ganz(BEWEGT), self.ganz(SITZT), self.ganz(RUNDEN), self.ganz(FAHRT)) else { return Ok(lesung) };
        // Bewegung, Runde und Pedale müssen aus demselben Bild stammen
        let bild = f.ganz("kopf.overallFrame");
        if bild.is_none() || b.ganz("kopf.overallFrame") != bild || r.ganz("kopf.overallFrame") != bild || self.bild == bild || (pc - self.zuletzt < ABSTAND_S && pc >= self.zuletzt) {
            return Ok(lesung);
        }
        let ich = f.ganz("kopf.ich").unwrap_or(255) as usize;
        let (Some(mb), Some(mr), Some(mf)) = (self.je(BEWEGT, ich), self.je(RUNDEN, ich), self.je(FAHRT, ich)) else { return Ok(lesung) };
        let jetzt = f.von_bis("kopf.sessionTime", 0.0, 1e6).unwrap_or(0.0);
        let meter = s.von_bis("trackLength", 200.0, 30_000.0);
        let sitzung = self.sitzung(&s, ich, meter);
        let rennen = sitzung.sitzungsart.as_deref() == Some("Race");
        let zuschauer = s.ja("isSpectating");
        let pause = s.ja("gamePaused");

        let weg = mr.von_bis("lapDistance", -100_000.0, 100_000.0);
        let runde = mr.ganz("currentLapNum").unwrap_or(0);
        // vor der ersten Linie zählt das Spiel negativ: das ist das Ende der Runde davor
        let (anteil, runde) = match weg.zip(meter) {
            Some((w, l)) if w < 0.0 => (Some((w / l).rem_euclid(1.0)), runde - 1),
            Some((w, l)) => (Some((w / l).clamp(0.0, 1.0)), runde),
            None => (None, runde),
        };
        let vorn = mb.drei("vorn").unwrap_or_default();
        let rechts = mb.drei("rechts").unwrap_or_default();
        let haendig = (rechts[0] * vorn[2] - rechts[2] * vorn[0]).signum();
        let v = mb.drei("v").unwrap_or_default();
        let lenkung = mf.von_bis("steer", -1.5, 1.5).map(|l| -l * LENKUNG_UNBEKANNT.to_radians());
        let tempo = v.iter().map(|x| x * x).sum::<f64>().sqrt();
        let boden: Vec<i32> = RAD.iter().map(|&i| belag(mf.an("surfaceType", i).unwrap_or(0.0) as i64)).collect();
        let daneben = boden.iter().all(|x| *x >= 15);
        let gasse = mr.ganz("pitStatus").unwrap_or(0);
        let in_garage = mr.ganz("driverStatus") == Some(0);
        let ergebnis = mr.ganz("resultStatus").unwrap_or(0);
        let status = self.je(STAND, ich);
        let mut fl = match status.as_ref().and_then(|x| x.ganz("vehicleFiaFlags")) {
            Some(1) => flagge::GRUEN,
            Some(2) => flagge::BLAU,
            Some(3) => flagge::GELB,
            _ => 0,
        };
        match s.ganz("safetyCarStatus") {
            Some(1) => fl |= flagge::SAFETY_CAR | flagge::GELB,
            Some(2) => fl |= flagge::GELB,
            _ => {}
        }
        if ergebnis == 3 {
            fl |= flagge::KARIERT;
        }
        if ergebnis == 5 {
            fl |= flagge::AUSSCHLUSS;
        }
        let wetter = s.ganz("weather").unwrap_or(0);
        let mehr = self.ganz(GENAUER).filter(|m| m.ganz("kopf.overallFrame") == bild);
        let vier = |b: &Bild, n: &str, von: f64, bis: f64, mal: f64, dazu: f64| -> Vec<Option<f64>> { RAD.iter().map(|&i| b.an(n, i).map(|x| x * mal + dazu).filter(|x| (von..=bis).contains(x))).collect() };
        let hoch = |n: &str| mehr.as_ref().and_then(|m| m.z(n)).filter(|h| *h > 0.001 && *h < 0.6);
        let orte: Vec<[f64; 3]> = (0..AUTOS)
            .filter(|&i| i != ich && self.je(RUNDEN, i).and_then(|x| x.ganz("resultStatus")).is_some_and(|x| (2..=3).contains(&x)))
            .filter_map(|i| self.je(BEWEGT, i)?.drei("ort"))
            .filter(|o| *o != [0.0; 3])
            .collect();
        let mein_ort = mb.drei("ort");
        let mut probe = Probe {
            zeit: Some(jetzt),
            runde: Some(runde.max(0) as i32),
            anteil,
            meter: anteil.zip(meter).map(|(a, l)| a * l),
            tempo: Some(tempo),
            drehzahl: mf.von_bis("engineRPM", 0.0, 30_000.0),
            gang: mf.ganz("gear").filter(|x| (-1..=12).contains(x)).map(|x| x as i32),
            gas: mf.von_bis("throttle", 0.0, 1.0),
            bremse: mf.von_bis("brake", 0.0, 1.0),
            lenkung,
            sprit: status.as_ref().and_then(|x| x.von_bis("fuelInTank", 0.0, 300.0)).map(|m| m / DICHTE),
            rundenzeit: mr.z("currentLapTimeInMS").map(|t| t / 1000.0),
            letzte_runde: zeit(mr.z("lastLapTimeInMS")),
            auf_strecke: Some(true),
            in_box: Some(gasse != 0),
            tempo_hoch: Some(v[1]),
            lage: Some(if gasse == 2 { 1 } else if gasse == 1 { 2 } else if daneben { 0 } else { 3 }),
            flaggen: Some(fl),
            rest_zeit: s.von_bis("sessionTimeLeft", 1.0, 65_535.0).filter(|_| !rennen),
            rest_runden: s.ganz("totalLaps").filter(|n| rennen && *n > 1).map(|n| (n - runde + 1).max(0) as i32),
            sitzung_status: Some(if ergebnis >= 3 { 5 } else if s.ganz("safetyCarStatus") == Some(3) { 3 } else { 4 }),
            fahrhoehe: vec![hoch("frontAeroHeight"), hoch("frontAeroHeight"), hoch("rearAeroHeight"), hoch("rearAeroHeight")],
            daempfer_weg: mehr.as_ref().map(|m| vier(m, "suspensionPosition", -1.0, 1.0, 0.001, 0.0)).unwrap_or_default(),
            daempfer_tempo: mehr.as_ref().map(|m| vier(m, "suspensionVelocity", -20.0, 20.0, 0.001, 0.0)).unwrap_or_default(),
            luft_temp: s.von_bis("airTemperature", -40.0, 60.0),
            strecke_temp: s.von_bis("trackTemperature", -40.0, 90.0),
            regen: Some(regen(wetter)),
            himmel: Some([0, 1, 3].get(wetter as usize).copied().unwrap_or(3)),
            reifen_mischung: status.as_ref().and_then(|x| mischung(x.ganz("visualTyreCompound"))),
            untergrund: Some(if daneben { boden[0] } else if boden.contains(&11) { 11 } else { 1 }),
            randstein_raeder: Some(boden.iter().enumerate().filter(|(_, x)| **x == 11).map(|(i, _)| 1 << i).sum()),
            kupplung: mf.von_bis("clutch", 0.0, 100.0).map(|c| 1.0 - c / 100.0),
            runde_gueltig: mr.ganz("currentLapInvalid").map(|x| x == 0),
            ..Default::default()
        };
        let felder = feld.then(|| self.feld(ich, meter, jetzt, rennen, &s));
        let uid = f.z("kopf.sessionUID").unwrap_or(0.0) as i64;
        let nase = (vorn[0] != 0.0 || vorn[2] != 0.0).then(|| vorn[0].atan2(vorn[2]));

        // ---- ab hier wird gemerkt
        self.bild = bild;
        self.zuletzt = pc;
        lesung.sitzung = self.melder.neu(sitzung);
        if zuschauer || pause || jetzt == self.zeit {
            return Ok(lesung);
        }
        if haendig != 0.0 && (haendig != self.bewegung.haendig || !self.bewegung.sicher) {
            self.bewegung = Bewegung::neu(haendig, true);
        }
        let lauf = self.bewegung.aufnehmen(Moment { zeit: jetzt, v, nase, lenkung });
        self.tick += 1;
        probe.tick = self.tick;
        probe.richtung = lauf.richtung;
        probe.quer_beschl = lauf.beschl_links;
        probe.laengs_beschl = lauf.beschl_laengs;
        probe.tempo_laengs = lauf.laengs;
        probe.tempo_links = lauf.links;
        probe.neigung = lauf.steigung;
        probe.drehrate = lauf.drehrate;
        probe.seite = self.bewegung.seite(lauf.richtung, mein_ort, orte.into_iter());
        // Neustart: gleiche Kennung, aber die Uhr beginnt von vorn (ein Rückblick springt nur ein Stück zurück)
        let neustart = jetzt < 3.0 && self.zeit > 10.0;
        self.zeit = jetzt;
        if neustart {
            self.kennung.pruefen(uid.wrapping_add(1), 0);
        }
        probe.sitzung_id = Some(self.kennung.pruefen(uid, 0));
        lesung.probe = Some(if in_garage { garage(probe) } else { probe });
        lesung.feld = felder;
        Ok(lesung)
    }

    fn alle(&self) -> Vec<AlleWert> {
        let ich = self.ganz(FAHRT).and_then(|f| f.ganz("kopf.ich")).unwrap_or(0) as usize;
        let mut l = Vec::new();
        for (nr, name) in [(BEWEGT, "motion."), (RUNDEN, "lap."), (FAHRT, "telemetry."), (STAND, "status."), (KAPUTT, "damage.")] {
            l.extend(self.je(nr, ich).map(|b| b.alle(name, 12)).unwrap_or_default());
        }
        for (nr, name) in [(SITZT, "session."), (GENAUER, "motionEx.")] {
            l.extend(self.ganz(nr).map(|b| b.alle(name, 12)).unwrap_or_default());
        }
        l
    }
}

impl F1 {
    fn sitzung(&self, s: &Bild, ich: usize, meter: Option<f64>) -> Sitzung {
        let bahn = s.ganz("trackId").unwrap_or(-1);
        let name = STRECKEN.iter().find(|(n, _)| *n == bahn).map(|(_, n)| n.to_string()).unwrap_or_else(|| format!("Strecke {bahn}"));
        let anzahl = self.ganz(LEUTE).and_then(|l| l.ganz("anzahl")).unwrap_or(0).clamp(0, AUTOS as i64) as usize;
        let fahrer: Vec<FahrerInfo> = (0..anzahl)
            .filter_map(|i| {
                let t = self.je(LEUTE, i)?;
                let name = t.text("name");
                (!name.is_empty()).then(|| FahrerInfo {
                    idx: i as i32,
                    name,
                    nummer: t.ganz("raceNumber").map(|n| n.to_string()).unwrap_or_default(),
                    fahrzeug: auto(t.ganz("teamId").unwrap_or(-1)),
                    ..Default::default()
                })
            })
            .collect();
        let team = self.je(LEUTE, ich).filter(|_| ich < anzahl).and_then(|t| t.ganz("teamId"));
        let status = self.je(STAND, ich);
        Sitzung {
            strecke: strecke(&name, "", "f1-25"),
            streckenlaenge_m: meter,
            fahrzeug: team.map(auto),
            sitzungsart: Some(
                match s.ganz("sessionType").unwrap_or(0) {
                    1..=4 => "Practice",
                    5..=9 => "Qualify",
                    10..=14 => "Sprint Qualify",
                    15..=17 => "Race",
                    18 => "Time Trial",
                    _ => "Practice",
                }
                .into(),
            ),
            nummer: fahrer.iter().find(|f| f.idx == ich as i32).map(|f| f.nummer.clone()).unwrap_or_default(),
            fahrer,
            tank_l: status.as_ref().and_then(|x| x.von_bis("fuelCapacity", 1.0, 300.0)).map(|m| m / DICHTE),
            reifen_mischungen: MISCHUNGEN.iter().map(|(_, n)| n.to_string()).collect(),
            briefing: Briefing { box_tempo_kmh: s.von_bis("pitSpeedLimit", 20.0, 200.0), ..Default::default() },
            drehzahl_max: status.as_ref().and_then(|x| x.von_bis("maxRPM", 1000.0, 25_000.0)),
            simulation: "f1-25".into(),
            ..Default::default()
        }
    }

    fn feld(&self, ich: usize, meter: Option<f64>, jetzt: f64, rennen: bool, s: &Bild) -> Feld {
        let da: Vec<Option<Bild>> = (0..AUTOS).map(|i| self.je(RUNDEN, i).filter(|r| r.ganz("resultStatus").is_some_and(|x| x >= 2))).collect();
        let je = |f: &dyn Fn(usize, &Bild) -> Option<f64>| -> Vec<Option<f64>> { da.iter().enumerate().map(|(i, r)| r.as_ref().and_then(|r| f(i, r))).collect() };
        Feld {
            zeit: Some(jetzt),
            ich: Some(ich as i32),
            anteil: da.iter().map(|r| r.as_ref().map_or(Some(-1.0), |r| r.z("lapDistance").zip(meter).map(|(w, l)| (w / l).rem_euclid(1.0)))).collect(),
            runde: je(&|_, r| r.z("currentLapNum").map(|n| if r.z("lapDistance").is_some_and(|w| w < 0.0) { (n - 1.0).max(0.0) } else { n })),
            platz: je(&|_, r| r.von_bis("carPosition", 1.0, 22.0)),
            in_box: je(&|_, r| r.z("pitStatus").map(|p| f64::from(u8::from(p != 0.0)))),
            letzte: je(&|_, r| zeit(r.z("lastLapTimeInMS"))),
            mischung: je(&|i, _| mischung(self.je(STAND, i)?.ganz("visualTyreCompound")).map(f64::from)),
            rueckstand: if rennen { je(&|_, r| Some(r.z("fuehrerMs")? / 1000.0 + r.z("fuehrerMin")? * 60.0)) } else { Vec::new() },
            lage: je(&|_, r| {
                Some(match r.ganz("pitStatus") {
                    Some(2) => 1.0,
                    Some(1) => 2.0,
                    _ => 3.0,
                })
            }),
            zustand: self.zustand(ich, s),
            ..Default::default()
        }
    }

    fn zustand(&self, ich: usize, s: &Bild) -> Zustand {
        let (f, st, k) = (self.je(FAHRT, ich), self.je(STAND, ich), self.je(KAPUTT, ich));
        let vier = |b: &Option<Bild>, n: &str, von: f64, bis: f64, mal: f64, dazu: f64| -> Vec<Option<f64>> {
            b.as_ref().map(|b| RAD.iter().map(|&i| b.an(n, i).map(|x| x * mal + dazu).filter(|x| (von..=bis).contains(x))).collect()).unwrap_or_default()
        };
        // Vorhersage für die laufende Sitzung
        let art = s.ganz("sessionType");
        let anzahl = s.ganz("numForecast").unwrap_or(0).clamp(0, 64) as usize;
        let mut vorhersage: Vec<(f64, f64)> = (0..anzahl)
            .filter_map(|i| s.plan.block("forecast", i).map(|p| Bild::ab(&self.vorhersage, s.b, s.basis + p)))
            .filter(|w| w.ganz("sessionType") == art)
            .filter_map(|w| Some((w.z("minuten")?, w.von_bis("regen", 0.0, 100.0)? / 100.0)))
            .collect();
        vorhersage.dedup_by_key(|x| x.0);
        vorhersage.truncate(12);
        debug_assert!(self.zone.groesse == 5);
        Zustand {
            bremsbalance: st.as_ref().and_then(|x| x.von_bis("frontBrakeBias", 20.0, 90.0)),
            wasser_temp: f.as_ref().and_then(|x| x.von_bis("engineTemperature", 1.0, 250.0)),
            reifen_rest: vier(&k, "tyresWear", 0.0, 1.0, -0.01, 1.0),
            reifen_temp: vier(&f, "tyresInnerTemperature", 1.0, 300.0, 1.0, 0.0),
            reifen_druck: vier(&f, "tyresPressure", 20.0, 1000.0, PSI, 0.0),
            reifen_live: Some(true),
            vorhersage,
            uhrzeit: s.von_bis("timeOfDay", 0.0, 1440.0).map(|m| m * 60.0),
            batterie: st.as_ref().and_then(|x| x.von_bis("ersStoreEnergy", 0.0, 1e7)).map(|e| (e / ERS_VOLL).min(1.0)),
            ..Default::default()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::aufbau::{schreiben, text_schreiben};
    use crate::bewegung::{testfahrt, winkel};

    #[test]
    fn paketgroessen_wie_beschrieben() {
        let f = F1::neu();
        assert_eq!(f.kopf.groesse, 29);
        for (nr, n) in [(BEWEGT, 1349), (SITZT, 753), (RUNDEN, 1285), (LEUTE, 1284), (FAHRT, 1352), (STAND, 1239), (KAPUTT, 1041), (GENAUER, 273)] {
            assert_eq!(f.arten.iter().find(|a| a.nr == nr).unwrap().plan.groesse, n, "Paket {nr}");
        }
    }

    struct Bau {
        f: F1,
        p: Vec<Vec<u8>>,
    }
    impl Bau {
        fn neu() -> Bau {
            let f = F1::neu();
            let p = f
                .arten
                .iter()
                .map(|a| {
                    let mut b = vec![0u8; a.plan.groesse];
                    schreiben(&f.kopf, &mut b, 0, "packetFormat", 0, 2025.0);
                    schreiben(&f.kopf, &mut b, 0, "packetId", 0, f64::from(a.nr));
                    schreiben(&f.kopf, &mut b, 0, "ich", 0, 3.0);
                    schreiben(&f.kopf, &mut b, 0, "sessionUID", 0, 4711.0);
                    b
                })
                .collect();
            Bau { f, p }
        }
        fn nr(&self, art: u8) -> usize {
            self.f.arten.iter().position(|a| a.nr == art).unwrap()
        }
        fn w(&mut self, art: u8, n: &str, i: usize, x: f64) {
            let k = self.nr(art);
            schreiben(&self.f.arten[k].plan, &mut self.p[k], 0, n, i, x);
        }
        fn auto(&mut self, art: u8, wer: usize, n: &str, i: usize, x: f64) {
            let k = self.nr(art);
            let (plan, ab) = self.f.arten[k].je.as_ref().unwrap();
            schreiben(plan, &mut self.p[k], ab + wer * plan.groesse, n, i, x);
        }
        fn senden(&mut self, zeit: f64, bild: f64) {
            for b in &mut self.p {
                schreiben(&self.f.kopf, b, 0, "sessionTime", 0, zeit);
                schreiben(&self.f.kopf, b, 0, "overallFrame", 0, bild);
            }
            for b in &self.p {
                self.f.paket(b);
            }
        }
    }

    #[test]
    fn ganze_fahrt_aus_paketen() {
        let mut x = Bau::neu();
        x.w(SITZT, "trackId", 0, 11.0);
        x.w(SITZT, "trackLength", 0, testfahrt::LAENGE);
        x.w(SITZT, "sessionType", 0, 15.0);
        x.w(SITZT, "totalLaps", 0, 8.0);
        x.w(SITZT, "weather", 0, 3.0);
        x.w(SITZT, "numForecast", 0, 2.0);
        let ab = x.f.arten[x.nr(SITZT)].plan.block("forecast", 0).unwrap();
        for (i, (min, reg)) in [(5.0, 40.0), (10.0, 70.0)].into_iter().enumerate() {
            let k = x.nr(SITZT);
            schreiben(&x.f.vorhersage, &mut x.p[k], ab + i * 8, "sessionType", 0, 15.0);
            schreiben(&x.f.vorhersage, &mut x.p[k], ab + i * 8, "minuten", 0, min);
            schreiben(&x.f.vorhersage, &mut x.p[k], ab + i * 8, "regen", 0, reg);
        }
        x.w(LEUTE, "anzahl", 0, 5.0);
        for i in 0..5 {
            x.auto(LEUTE, i, "teamId", 0, i as f64);
            x.auto(LEUTE, i, "raceNumber", 0, 10.0 + i as f64);
            let k = x.nr(LEUTE);
            let (plan, ab) = x.f.arten[k].je.as_ref().unwrap();
            text_schreiben(plan, &mut x.p[k], ab + i * plan.groesse, "name", ["VERSTAPPEN", "NORRIS", "PÉREZ", "Kim", "HAMILTON"][i]);
            x.auto(STAND, i, "visualTyreCompound", 0, 17.0);
        }
        x.auto(STAND, 3, "fuelInTank", 0, 30.0);
        x.auto(STAND, 3, "frontBrakeBias", 0, 57.0);
        for i in 0..4 {
            x.auto(KAPUTT, 3, "tyresWear", i, [10.0, 20.0, 30.0, 40.0][i]);
            x.auto(FAHRT, 3, "tyresInnerTemperature", i, 90.0 + i as f64);
        }
        let (mut linien, mut davor, mut feld, mut sitzung): (Vec<f64>, Option<Probe>, Option<Feld>, Option<Sitzung>) = (vec![], None, None, None);
        for (i, f) in testfahrt::fahren(4.0, 1.0 / 60.0).into_iter().enumerate() {
            let (s, c) = f.nase.sin_cos();
            // Welt mit z nach Süden
            for (k, y) in [s, 0.0, -c].into_iter().enumerate() {
                x.auto(BEWEGT, 3, "vorn", k, (y * 32767.0).round());
            }
            for (k, y) in [c, 0.0, s].into_iter().enumerate() {
                x.auto(BEWEGT, 3, "rechts", k, (y * 32767.0).round());
            }
            for (wer, seit) in [(3usize, 0.0), (1, 2.0)] {
                for (k, y) in [f.ort[0] + seit * c, f.ort[1], -(f.ort[2] - seit * s)].into_iter().enumerate() {
                    x.auto(BEWEGT, wer, "ort", k, y);
                }
                for (k, y) in [f.v[0], f.v[1], -f.v[2]].into_iter().enumerate() {
                    x.auto(BEWEGT, wer, "v", k, y);
                }
                x.auto(RUNDEN, wer, "resultStatus", 0, 2.0);
                x.auto(RUNDEN, wer, "driverStatus", 0, 4.0);
                x.auto(RUNDEN, wer, "carPosition", 0, if wer == 3 { 2.0 } else { 1.0 });
                // die erste Runde zählt vor der Linie negativ
                x.auto(RUNDEN, wer, "currentLapNum", 0, f.runde.max(1) as f64);
                x.auto(RUNDEN, wer, "lapDistance", 0, if f.runde == 0 { (f.anteil - 1.0) * testfahrt::LAENGE } else { f.anteil * testfahrt::LAENGE });
                x.auto(RUNDEN, wer, "currentLapTimeInMS", 0, (f.anteil * 40_000.0).round());
                x.auto(RUNDEN, wer, "lastLapTimeInMS", 0, if f.runde > 1 { 40_000.0 } else { 0.0 });
            }
            x.auto(FAHRT, 3, "steer", 0, -f.lenkung / LENKUNG_UNBEKANNT.to_radians());
            x.auto(FAHRT, 3, "gear", 0, 6.0);
            x.auto(FAHRT, 3, "throttle", 0, 1.0);
            x.senden(20.0 + f.zeit, i as f64 + 1.0);
            let l = x.f.lesen(&[], 3.0 + f.zeit, i % 6 == 0).unwrap();
            let p = l.probe.expect("Messpunkt");
            if let Some(q) = &davor {
                if q.anteil.unwrap() > 0.9 && p.anteil.unwrap() < 0.1 {
                    let (vor, nach) = (1.0 - q.anteil.unwrap(), p.anteil.unwrap());
                    linien.push(q.zeit.unwrap() + (p.zeit.unwrap() - q.zeit.unwrap()) * vor / (vor + nach));
                    assert_eq!(p.runde, q.runde.map(|r| r + 1));
                }
            }
            if f.zeit > 45.0 {
                assert_eq!(p.seite, Some(3), "NORRIS fährt rechts");
                assert!(winkel(p.richtung.unwrap() - f.nase).abs() < 1e-3);
            }
            feld = l.feld.or(feld);
            sitzung = l.sitzung.or(sitzung);
            davor = Some(p);
        }
        for w in linien.windows(2) {
            assert!((w[1] - w[0] - 40.0).abs() < 0.004, "{linien:?}");
        }
        assert!(linien.len() >= 4);
        let (p, f, s) = (davor.unwrap(), feld.unwrap(), sitzung.unwrap());
        assert_eq!((p.sprit, p.gang, p.regen, p.reifen_mischung, p.runde_gueltig, p.rest_runden), (Some(40.0), Some(6), Some(0.25), Some(1), Some(true), Some(5)));
        assert_eq!((f.ich, f.platz[3], f.platz[1], f.platz[0], f.anteil[0]), (Some(3), Some(2.0), Some(1.0), None, Some(-1.0)));
        assert_eq!(f.zustand.vorhersage, vec![(5.0, 0.4), (10.0, 0.7)]);
        assert_eq!(f.zustand.reifen_temp, vec![Some(92.0), Some(93.0), Some(90.0), Some(91.0)], "VL, VR, HL, HR");
        assert!((f.zustand.reifen_rest[0].unwrap() - 0.7).abs() < 1e-6);
        assert_eq!((s.strecke.as_deref(), s.fahrzeug.as_deref(), s.fahrer[2].name.as_str(), s.nummer.as_str()), (Some("Monza · F1 25"), Some("Formel 1 Williams"), "PÉREZ", "13"));
    }

    #[test]
    fn nur_passende_pakete() {
        let mut x = Bau::neu();
        assert_eq!(x.f.lesen(&[], 1.0, false), Ok(Lesung::default()), "nichts empfangen");
        let mut alt = x.p[0].clone();
        schreiben(&x.f.kopf, &mut alt, 0, "packetFormat", 0, 2024.0);
        x.f.paket(&alt);
        assert!(x.f.lesen(&[], 1.0, false).is_err(), "falsches Format wird gemeldet");
        x.f.paket(&x.p[0].clone()[..200]);
        x.f.paket(&[1, 2, 3]);
        assert!(x.f.art(BEWEGT).is_none());
        x.senden(5.0, 1.0);
        assert!(x.f.lesen(&[], 2.0, false).unwrap().verbunden);
        assert_eq!(x.f.lesen(&[], 30.0, false), Ok(Lesung::default()), "lange still");
    }
}
