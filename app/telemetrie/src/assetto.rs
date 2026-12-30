//! Assetto Corsa und Assetto Corsa Competizione: drei Speicherbereiche (Physik, Grafik, Festes).
//!
//! Aufbau nach „ACC Shared Memory v1.8.12“ (Beschreibung des Herstellers) bzw. der Beschreibung für Assetto Corsa. Nicht
//! beschrieben sind die Vorzeichen der Achsen – die prüft bewegung.rs an den Daten. Andere Autos nennt der Speicher nur mit
//! ihrem Ort (ACC): genug für den Spotter, nicht für eine Rangliste.

use crate::andere::{flagge, garage, schoen, strecke, stueck, Kennung, Linie, Quelle, SitzungsMelder, ABSTAND_S, LENKUNG_UNBEKANNT, PSI};
use crate::aufbau::{Bild, Plan};
use crate::bewegung::{Bewegung, Laengenmesser, Moment, Uhr};
use crate::irsdk::{FahrerInfo, Fehler, Feld, Probe, Sitzung, Zustand};
use crate::leser::{AlleWert, Lesung, Speicher};

const PHYSIK: &str = "packetId:i32, gas:f32, brake:f32, fuel:f32, gear:i32, rpm:i32, steerAngle:f32, speedKmh:f32, velocity:f32[3], accG:f32[3], \
wheelSlip:f32[4], wheelLoad:f32[4], wheelPressure:f32[4], wheelAngularSpeed:f32[4], tyreWear:f32[4], tyreDirtyLevel:f32[4], tyreCoreTemp:f32[4], \
camberRAD:f32[4], suspensionTravel:f32[4], drs:f32, tc:f32, heading:f32, pitch:f32, roll:f32, cgHeight:f32, carDamage:f32[5], numberOfTyresOut:i32, \
pitLimiterOn:i32, abs:f32, kersCharge:f32, kersInput:f32, autoShifterOn:i32, rideHeight:f32[2], turboBoost:f32, ballast:f32, airDensity:f32, \
airTemp:f32, roadTemp:f32, localAngularVel:f32[3], finalFF:f32, performanceMeter:f32, engineBrake:i32, ersRecoveryLevel:i32, ersPowerLevel:i32, \
ersHeatCharging:i32, ersIsCharging:i32, kersCurrentKJ:f32, drsAvailable:i32, drsEnabled:i32, brakeTemp:f32[4], clutch:f32, tyreTempI:f32[4], \
tyreTempM:f32[4], tyreTempO:f32[4], isAIControlled:i32, tyreContactPoint:f32[12], tyreContactNormal:f32[12], tyreContactHeading:f32[12], \
brakeBias:f32, localVelocity:f32[3], P2PActivation:i32, P2PStatus:i32, currentMaxRpm:i32, mz:f32[4], fx:f32[4], fy:f32[4], slipRatio:f32[4], \
slipAngle:f32[4], tcinAction:i32, absInAction:i32, suspensionDamage:f32[4], tyreTemp:f32[4], waterTemp:f32, brakePressure:f32[4], \
frontBrakeCompound:i32, rearBrakeCompound:i32, padLife:f32[4], discLife:f32[4], ignitionOn:i32, starterEngineOn:i32, isEngineRunning:i32, \
kerbVibration:f32, slipVibrations:f32, gVibrations:f32, absVibrations:f32";

const GRAFIK_ANFANG: &str = "packetId:i32, status:i32, session:i32, currentTime:w16[15], lastTime:w16[15], bestTime:w16[15], split:w16[15], \
completedLaps:i32, position:i32, iCurrentTime:i32, iLastTime:i32, iBestTime:i32, sessionTimeLeft:f32, distanceTraveled:f32, isInPit:i32, \
currentSectorIndex:i32, lastSectorTime:i32, numberOfLaps:i32, tyreCompound:w16[33], replayTimeMultiplier:f32, normalizedCarPosition:f32";

const GRAFIK_ACC: &str = "activeCars:i32, carCoordinates:f32[180], carID:i32[60], playerCarID:i32, penaltyTime:f32, flag:i32, penalty:i32, \
idealLineOn:i32, isInPitLane:i32, surfaceGrip:f32, mandatoryPitDone:i32, windSpeed:f32, windDirection:f32, isSetupMenuVisible:i32, \
mainDisplayIndex:i32, secondaryDisplayIndex:i32, TC:i32, TCCut:i32, EngineMap:i32, ABS:i32, fuelXLap:f32, rainLights:i32, flashingLights:i32, \
lightsStage:i32, exhaustTemperature:f32, wiperLV:i32, driverStintTotalTimeLeft:i32, driverStintTimeLeft:i32, rainTyres:i32, sessionIndex:i32, \
usedFuel:f32, deltaLapTime:w16[15], iDeltaLapTime:i32, estimatedLapTime:w16[15], iEstimatedLapTime:i32, isDeltaPositive:i32, iSplit:i32, \
isValidLap:i32, fuelEstimatedLaps:f32, trackStatus:w16[33], missingMandatoryPits:i32, Clock:f32, directionLightsLeft:i32, directionLightsRight:i32, \
GlobalYellow:i32, GlobalYellow1:i32, GlobalYellow2:i32, GlobalYellow3:i32, GlobalWhite:i32, GlobalGreen:i32, GlobalChequered:i32, GlobalRed:i32, \
mfdTyreSet:i32, mfdFuelToAdd:f32, mfdTyrePressure:f32[4], trackGripStatus:i32, rainIntensity:i32, rainIntensityIn10min:i32, \
rainIntensityIn30min:i32, currentTyreSet:i32, strategyTyreSet:i32, gapAhead:i32, gapBehind:i32";

const GRAFIK_AC: &str = "carCoordinates:f32[3], penaltyTime:f32, flag:i32, idealLineOn:i32, isInPitLane:i32, surfaceGrip:f32";

const FEST: &str = "smVersion:w16[15], acVersion:w16[15], numberOfSessions:i32, numCars:i32, carModel:w16[33], track:w16[33], playerName:w16[33], \
playerSurname:w16[33], playerNick:w16[33], sectorCount:i32, maxTorque:f32, maxPower:f32, maxRpm:i32, maxFuel:f32, suspensionMaxTravel:f32[4], \
tyreRadius:f32[4], maxTurboBoost:f32, deprecated1:f32, deprecated2:f32, penaltiesEnabled:i32, aidFuelRate:f32, aidTireRate:f32, \
aidMechanicalDamage:f32, aidAllowTyreBlankets:f32, aidStability:f32, aidAutoClutch:i32, aidAutoBlip:i32, hasDRS:i32, hasERS:i32, hasKERS:i32, \
kersMaxJ:f32, engineBrakeSettingsCount:i32, ersPowerControllerCount:i32, trackSplineLength:f32, trackConfiguration:w16[33]";

/// ACC je Auto (Anhang 4 und 5 der Beschreibung): Abzug bei der Bremsbalance, größter Lenkwinkel in Grad (von der Mitte aus)
const ACC_AUTOS: &[(&str, f64, f64)] = &[
    ("amr_v12_vantage_gt3", -7.0, 320.0), ("audi_r8_lms", -14.0, 360.0), ("bentley_continental_gt3_2016", -7.0, 320.0),
    ("bentley_continental_gt3_2018", -7.0, 320.0), ("bmw_m6_gt3", -15.0, 283.0), ("jaguar_g3", -7.0, 360.0), ("ferrari_488_gt3", -17.0, 240.0),
    ("honda_nsx_gt3", -14.0, 310.0), ("lamborghini_gallardo_rex", -14.0, 360.0), ("lamborghini_huracan_gt3", -14.0, 310.0),
    ("lamborghini_huracan_st", -14.0, 310.0), ("lexus_rc_f_gt3", -14.0, 320.0), ("mclaren_650s_gt3", -17.0, 240.0), ("mercedes_amg_gt3", -14.0, 320.0),
    ("nissan_gt_r_gt3_2017", -15.0, 320.0), ("nissan_gt_r_gt3_2018", -15.0, 320.0), ("porsche_991_gt3_r", -21.0, 400.0),
    ("porsche_991ii_gt3_cup", -5.0, 400.0), ("amr_v8_vantage_gt3", -7.0, 320.0), ("audi_r8_lms_evo", -14.0, 360.0), ("honda_nsx_gt3_evo", -14.0, 310.0),
    ("lamborghini_huracan_gt3_evo", -14.0, 310.0), ("mclaren_720s_gt3", -17.0, 240.0), ("porsche_991ii_gt3_r", -21.0, 400.0),
    ("alpine_a110_gt4", -15.0, 360.0), ("amr_v8_vantage_gt4", -20.0, 320.0), ("audi_r8_gt4", -15.0, 360.0), ("bmw_m4_gt4", -22.0, 246.0),
    ("chevrolet_camaro_gt4r", -18.0, 360.0), ("ginetta_g55_gt4", -18.0, 360.0), ("ktm_xbow_gt4", -20.0, 290.0), ("maserati_mc_gt4", -15.0, 450.0),
    ("mclaren_570s_gt4", -9.0, 240.0), ("mercedes_amg_gt4", -20.0, 246.0), ("porsche_718_cayman_gt4_mr", -20.0, 400.0),
    ("ferrari_488_gt3_evo", -17.0, 240.0), ("mercedes_amg_gt3_evo", -14.0, 320.0), ("bmw_m4_gt3", -14.0, 270.0), ("audi_r8_lms_evo_ii", -14.0, 360.0),
    ("bmw_m2_cs_racing", -17.0, 180.0), ("ferrari_488_challenge_evo", -13.0, 240.0), ("lamborghini_huracan_st_evo2", -14.0, 310.0),
    ("porsche_992_gt3_cup", -5.0, 270.0),
];

/// Kürzel der Strecken in ACC → Name
const ACC_STRECKEN: &[(&str, &str)] = &[
    ("barcelona", "Circuit de Barcelona-Catalunya"), ("brands_hatch", "Brands Hatch"), ("cota", "Circuit of the Americas"), ("donington", "Donington Park"),
    ("hungaroring", "Hungaroring"), ("imola", "Imola"), ("indianapolis", "Indianapolis"), ("kyalami", "Kyalami"), ("laguna_seca", "Laguna Seca"),
    ("misano", "Misano"), ("monza", "Monza"), ("mount_panorama", "Mount Panorama"), ("nurburgring", "Nürburgring"),
    ("nurburgring_24h", "Nürburgring 24h"), ("oulton_park", "Oulton Park"), ("paul_ricard", "Paul Ricard"), ("red_bull_ring", "Red Bull Ring"),
    ("silverstone", "Silverstone"), ("snetterton", "Snetterton"), ("spa", "Spa-Francorchamps"), ("suzuka", "Suzuka"), ("valencia", "Valencia"),
    ("watkins_glen", "Watkins Glen"), ("zandvoort", "Zandvoort"), ("zolder", "Zolder"),
];

const SITZUNGEN: &[(i64, &str)] =
    &[(0, "Practice"), (1, "Qualify"), (2, "Race"), (3, "Hotlap"), (4, "Time Attack"), (5, "Drift"), (6, "Drag"), (7, "Hotstint"), (8, "Superpole Qualify")];

pub struct Assetto {
    acc: bool,
    physik: Plan,
    grafik: Plan,
    fest: Plan,
    bewegung: Bewegung,
    uhr: Uhr,
    messer: Laengenmesser,
    kennung: Kennung,
    melder: SitzungsMelder,
    paket: Option<i64>,
    zuletzt: f64,
    tick: i32,
    linie: Linie,
    roh: (Vec<u8>, Vec<u8>, Vec<u8>),
}

impl Assetto {
    pub fn neu(acc: bool) -> Assetto {
        Assetto {
            acc,
            physik: Plan::neu(4, PHYSIK, &[]),
            grafik: Plan::neu(4, &format!("{GRAFIK_ANFANG}, {}", if acc { GRAFIK_ACC } else { GRAFIK_AC }), &[]),
            fest: Plan::neu(4, FEST, &[]),
            bewegung: Bewegung::neu(-1.0, false),
            uhr: Uhr::default(),
            messer: Laengenmesser::default(),
            kennung: Kennung::default(),
            melder: SitzungsMelder::default(),
            paket: None,
            zuletzt: 0.0,
            tick: 0,
            linie: Linie::default(),
            roh: Default::default(),
        }
    }

    fn sim(&self) -> &'static str {
        if self.acc { "acc" } else { "ac" }
    }

    fn sitzung(&self, g: &Bild, f: &Bild) -> Sitzung {
        let auto_roh = f.text("carModel");
        let bahn_roh = f.text("track");
        let (name, zusatz) = if self.acc {
            (ACC_STRECKEN.iter().find(|(k, _)| bahn_roh.eq_ignore_ascii_case(k)).map(|(_, n)| n.to_string()).unwrap_or_else(|| schoen(&bahn_roh)), String::new())
        } else {
            (schoen(&bahn_roh), schoen(f.text("trackConfiguration").trim_start_matches("layout_")))
        };
        let laenge = if self.acc { None } else { f.von_bis("trackSplineLength", 300.0, 80_000.0) }.or(self.messer.laenge);
        let fahrer = [f.text("playerName"), f.text("playerSurname")].join(" ").trim().to_string();
        let auto = schoen(&auto_roh);
        Sitzung {
            strecke: strecke(&name, &zusatz, self.sim()),
            streckenlaenge_m: laenge,
            fahrzeug: Some(auto.clone()).filter(|a| !a.is_empty()),
            sitzungsart: SITZUNGEN.iter().find(|(n, _)| Some(*n) == g.ganz("session")).map(|(_, n)| n.to_string()),
            fahrer: vec![FahrerInfo { idx: 0, name: if fahrer.is_empty() { "Du".into() } else { fahrer }, fahrzeug: auto, ..Default::default() }],
            tank_l: f.von_bis("maxFuel", 1.0, 500.0),
            reifen_mischungen: if self.acc { vec!["Dry".into(), "Wet".into()] } else { Some(g.text("tyreCompound")).filter(|t| !t.is_empty()).into_iter().collect() },
            auto_pfad: auto_roh,
            drehzahl_max: f.von_bis("maxRpm", 1000.0, 25_000.0),
            simulation: self.sim().into(),
            ..Default::default()
        }
    }

    fn zustand(&self, p: &Bild, g: &Bild, auto: &str) -> Zustand {
        let abzug = ACC_AUTOS.iter().find(|(k, _, _)| auto.eq_ignore_ascii_case(k)).map(|(_, a, _)| *a);
        let regen = |n: &str| g.ganz(n).and_then(regen_anteil);
        Zustand {
            bremsbalance: match (self.acc, abzug) {
                (true, Some(a)) => p.z("brakeBias").map(|b| b * 100.0 + a),
                (true, None) => None,
                _ => p.z("brakeBias").map(|b| b * 100.0),
            }
            .filter(|b| (20.0..90.0).contains(b)),
            tc: if self.acc { g.von_bis("TC", 0.0, 20.0) } else { None },
            abs: if self.acc { g.von_bis("ABS", 0.0, 20.0) } else { None },
            wasser_temp: p.von_bis("waterTemp", 1.0, 250.0),
            reifen_rest: if self.acc { Vec::new() } else { p.vier("tyreWear", 0.01, 1.0, 0.01, 0.0) },
            reifen_temp: p.vier("tyreCoreTemp", 1.0, 300.0, 1.0, 0.0),
            reifen_druck: p.vier("wheelPressure", 20.0, 1000.0, PSI, 0.0),
            reifen_live: Some(true),
            luft_dichte: p.von_bis("airDensity", 0.5, 2.0),
            uhrzeit: if self.acc { g.von_bis("Clock", 1.0, 86_400.0) } else { None },
            vorhersage: if self.acc { [(10.0, regen("rainIntensityIn10min")), (30.0, regen("rainIntensityIn30min"))].into_iter().filter_map(|(m, r)| r.map(|r| (m, r))).collect() } else { Vec::new() },
            aufzeichnung_an: None,
            ..Default::default()
        }
    }
}

/// Stufen von ACC (kein Regen … Gewitter) als Anteil 0…1
fn regen_anteil(stufe: i64) -> Option<f64> {
    [0.0, 0.1, 0.25, 0.5, 0.75, 1.0].get(usize::try_from(stufe).ok()?).copied()
}
/// Griffstufen von ACC auf der Skala der App (1 trocken … 7 extrem nass)
fn naesse(stufe: i64) -> Option<i32> {
    [1, 1, 1, 2, 4, 6, 7].get(usize::try_from(stufe).ok()?).copied()
}
fn sekunden(b: &Bild, name: &str) -> Option<f64> {
    b.z(name).filter(|t| *t > 0.0 && *t < 36_000_000.0).map(|t| t / 1000.0)
}

impl Quelle for Assetto {
    fn lesen(&mut self, bereiche: &[&dyn Speicher], pc: f64, feld: bool) -> Result<Lesung, Fehler> {
        let [physik, grafik, fest] = bereiche else { return Err(Fehler::ZuKurz) };
        // die Simulation schreibt gleichzeitig: gleicher Zähler vorher und nachher = ganzer Stand
        let mut gb = stueck(*grafik, 0, self.grafik.groesse)?;
        for _ in 0..3 {
            let nachher = stueck(*grafik, 0, 4)?;
            if gb[..4] == nachher[..] {
                break;
            }
            gb = stueck(*grafik, 0, self.grafik.groesse)?;
        }
        let pb = stueck(*physik, 0, self.physik.groesse)?;
        let g = Bild::neu(&self.grafik, &gb);
        let p = Bild::neu(&self.physik, &pb);
        let status = g.ganz("status").unwrap_or(0);
        if !(1..=3).contains(&status) {
            self.paket = None;
            self.linie.vergessen();
            return Ok(Lesung::default());
        }
        let mut lesung = Lesung { verbunden: true, ..Default::default() };
        let paket = g.ganz("packetId").unwrap_or(0);
        if self.paket == Some(paket) || pc - self.zuletzt < ABSTAND_S {
            return Ok(lesung);
        }
        self.paket = Some(paket);
        self.zuletzt = pc;
        let fb = stueck(*fest, 0, self.fest.groesse)?;
        let f = Bild::neu(&self.fest, &fb);
        let s = self.sitzung(&g, &f);
        if s.strecke.is_none() || s.fahrzeug.is_none() {
            return Ok(lesung); // lädt noch
        }
        let (auto_roh, tank) = (s.auto_pfad.clone(), s.tank_l);
        let laenge = s.streckenlaenge_m;
        let rennen = s.sitzungsart.as_deref() == Some("Race");
        lesung.sitzung = self.melder.neu(s);
        if status != 2 {
            return Ok(lesung); // Pause oder Wiederholung: die Uhr steht
        }

        let tempo = p.von_bis("speedKmh", 0.0, 700.0).map(|v| v / 3.6);
        let runden = g.ganz("completedLaps").filter(|r| (0..10_000).contains(r)).unwrap_or(0);
        let rundenzeit = g.z("iCurrentTime").filter(|t| (0.0..36_000_000.0).contains(t)).map(|t| t / 1000.0);
        let spur = g.von_bis("normalizedCarPosition", 0.0, 1.0);
        let anteil = self.linie.richten(spur, rundenzeit, tempo, laenge, runden);
        let zeit = self.uhr.stellen(pc, rundenzeit, runden, sekunden(&g, "iLastTime"));
        if let (Some(a), Some(v)) = (anteil, tempo) {
            self.messer.fahren(zeit, a, v);
        }

        let grad = ACC_AUTOS.iter().find(|(k, _, _)| auto_roh.eq_ignore_ascii_case(k)).map_or(LENKUNG_UNBEKANNT, |(_, _, l)| *l);
        let lenkung = p.von_bis("steerAngle", -1.5, 1.5).map(|l| -l * grad.to_radians());
        let lauf = self.bewegung.aufnehmen(Moment { zeit, v: p.drei("velocity").unwrap_or_default(), nase: p.z("heading"), lenkung });
        let boxengasse = g.ja("isInPitLane");
        let steht = g.ja("isInPit");
        let menue = self.acc && g.ja("isSetupMenuVisible");
        let draussen = p.ganz("numberOfTyresOut").is_some_and(|n| n >= 4);

        let mut fl = match g.ganz("flag") {
            Some(1) => flagge::BLAU,
            Some(2) => flagge::GELB,
            Some(3) | Some(6) => flagge::SCHWARZ,
            Some(5) => flagge::KARIERT,
            Some(7) => flagge::GRUEN,
            Some(8) => flagge::REPARATUR,
            _ => 0,
        };
        if self.acc {
            for (n, b) in [("GlobalYellow", flagge::GELB), ("GlobalGreen", flagge::GRUEN), ("GlobalChequered", flagge::KARIERT), ("GlobalRed", flagge::ROT)] {
                if g.ja(n) {
                    fl |= b;
                }
            }
        }
        self.tick += 1;
        let hoch = p.drei("velocity").map(|v| v[1]);
        let hoehe = |i| p.an("rideHeight", i).filter(|h: &f64| *h > 0.001 && *h < 0.6);
        let probe = Probe {
            tick: self.tick,
            zeit: Some(zeit),
            runde: Some(runden as i32 + 1),
            anteil,
            meter: anteil.zip(laenge).map(|(a, l)| a * l),
            tempo,
            drehzahl: p.von_bis("rpm", 0.0, 30_000.0),
            gang: p.ganz("gear").filter(|g| (0..=12).contains(g)).map(|g| g as i32 - 1), // 0 = rückwärts, 1 = Leerlauf
            gas: p.von_bis("gas", 0.0, 1.0),
            bremse: p.von_bis("brake", 0.0, 1.0),
            lenkung,
            sprit: p.von_bis("fuel", 0.0, tank.unwrap_or(500.0) + 5.0),
            rundenzeit,
            letzte_runde: sekunden(&g, "iLastTime"),
            beste_runde: sekunden(&g, "iBestTime"),
            auf_strecke: Some(!menue),
            in_box: Some(boxengasse || steht),
            richtung: lauf.richtung,
            quer_beschl: lauf.beschl_links,
            laengs_beschl: lauf.beschl_laengs,
            tempo_laengs: lauf.laengs,
            tempo_links: lauf.links,
            tempo_hoch: hoch,
            neigung: lauf.steigung,
            drehrate: lauf.drehrate,
            lage: Some(if steht { 1 } else if boxengasse { 2 } else if draussen { 0 } else { 3 }),
            flaggen: Some(fl),
            rest_zeit: g.von_bis("sessionTimeLeft", 1.0, 604_000_000.0).map(|t| t / 1000.0),
            rest_runden: if !self.acc && rennen { g.ganz("numberOfLaps").filter(|n| *n > 0).map(|n| (n - runden).max(0) as i32) } else { None },
            sitzung_status: Some(if fl & flagge::KARIERT != 0 { 5 } else { 4 }),
            fahrhoehe: vec![hoehe(0), hoehe(0), hoehe(1), hoehe(1)],
            daempfer_weg: Some(p.vier("suspensionTravel", -0.5, 0.5, 1.0, 0.0)).filter(|w| w.iter().any(|x| x.is_some_and(|x| x != 0.0))).unwrap_or_default(),
            luft_temp: p.von_bis("airTemp", -40.0, 60.0).filter(|t| *t != 0.0),
            strecke_temp: p.von_bis("roadTemp", -40.0, 90.0).filter(|t| *t != 0.0),
            wind: if self.acc { g.von_bis("windSpeed", 0.0, 100.0) } else { None },
            wind_richtung: if self.acc { g.von_bis("windDirection", -7.0, 7.0) } else { None },
            regen: if self.acc { g.ganz("rainIntensity").and_then(regen_anteil) } else { None },
            naesse: if self.acc { g.ganz("trackGripStatus").and_then(naesse) } else { None },
            reifen_mischung: Some(if self.acc && g.ja("rainTyres") { 1 } else { 0 }),
            box_sprit: if self.acc { g.von_bis("mfdFuelToAdd", 0.0, 500.0) } else { None },
            abs_greift: Some(p.von_bis("abs", 0.0, 10.0).is_some_and(|a| a > 0.01)),
            sitzung_id: Some(self.kennung.pruefen(g.ganz("session").unwrap_or(-1) * 100 + if self.acc { g.ganz("sessionIndex").unwrap_or(0).clamp(0, 99) } else { 0 }, runden)),
            runde_gueltig: if self.acc { Some(g.ja("isValidLap")) } else { None },
            seite: if self.acc { self.spotter(&g, lauf.richtung) } else { None },
            ..Default::default()
        };
        if feld {
            let wert = |x: Option<f64>| vec![x];
            lesung.feld = Some(Feld {
                zeit: Some(zeit),
                ich: Some(0),
                anteil: wert(probe.anteil),
                runde: wert(probe.runde.map(f64::from)),
                platz: wert(g.von_bis("position", 1.0, 200.0)),
                in_box: wert(Some(f64::from(u8::from(boxengasse || steht)))),
                letzte: wert(probe.letzte_runde),
                beste: wert(probe.beste_runde),
                lage: wert(probe.lage.map(f64::from)),
                zustand: self.zustand(&p, &g, &auto_roh),
                ..Default::default()
            });
        }
        lesung.probe = Some(if menue { garage(probe) } else { probe });
        self.roh = (pb, gb, fb);
        Ok(lesung)
    }

    fn alle(&self) -> Vec<AlleWert> {
        if self.roh.0.is_empty() {
            return Vec::new();
        }
        let mut l = Bild::neu(&self.physik, &self.roh.0).alle("physics.", 12);
        l.extend(Bild::neu(&self.grafik, &self.roh.1).alle("graphics.", 12));
        l.extend(Bild::neu(&self.fest, &self.roh.2).alle("static.", 4));
        l
    }
}

impl Assetto {
    fn spotter(&self, g: &Bild, richtung: Option<f64>) -> Option<i32> {
        let n = g.ganz("activeCars").filter(|n| (1..=60).contains(n))? as usize;
        let ich = g.ganz("playerCarID")?;
        let ort = |i: usize| Some([g.an("carCoordinates", i * 3)?, g.an("carCoordinates", i * 3 + 1)?, g.an("carCoordinates", i * 3 + 2)?]);
        let mein = (0..n).find(|&i| g.an("carID", i) == Some(ich as f64))?;
        self.bewegung.seite(richtung, ort(mein), (0..n).filter(|&i| i != mein).filter_map(ort).filter(|o| *o != [0.0; 3]))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::aufbau::{schreiben, text_schreiben};
    use crate::bewegung::{testfahrt, winkel};

    #[test]
    fn aufbau_wie_beschrieben() {
        let a = Assetto::neu(true);
        assert_eq!((a.physik.groesse, a.grafik.groesse), (800, 1588));
        let pos = |p: &Plan, n: &str| p.stelle(n).unwrap().pos;
        assert_eq!((pos(&a.physik, "fuel"), pos(&a.physik, "speedKmh"), pos(&a.physik, "accG"), pos(&a.physik, "brakeBias")), (12, 28, 44, 564));
        assert_eq!((pos(&a.grafik, "iCurrentTime"), pos(&a.grafik, "normalizedCarPosition"), pos(&a.grafik, "carCoordinates"), pos(&a.grafik, "carID")), (140, 248, 256, 976));
        assert_eq!(pos(&a.fest, "carModel"), 68);
        let ac = Assetto::neu(false);
        assert_eq!((ac.grafik.groesse, pos(&ac.grafik, "flag")), (284, 268));
        assert_eq!(ACC_AUTOS.len(), 43);
    }

    struct Bau {
        acc: bool,
        a: Assetto,
        b: [Vec<u8>; 3],
    }
    impl Bau {
        fn neu(acc: bool) -> Bau {
            let a = Assetto::neu(acc);
            let mut b = [vec![0u8; 4096], vec![0u8; 4096], vec![0u8; 4096]];
            text_schreiben(&a.fest, &mut b[2], 0, "carModel", if acc { "ferrari_488_gt3" } else { "ks_porsche_911_gt3_r_2016" });
            text_schreiben(&a.fest, &mut b[2], 0, "track", if acc { "monza" } else { "ks_nurburgring" });
            text_schreiben(&a.fest, &mut b[2], 0, "playerName", "Kim");
            text_schreiben(&a.fest, &mut b[2], 0, "playerSurname", "Test");
            schreiben(&a.fest, &mut b[2], 0, "maxFuel", 0, 110.0);
            schreiben(&a.fest, &mut b[2], 0, "maxRpm", 0, 7300.0);
            if !acc {
                text_schreiben(&a.fest, &mut b[2], 0, "trackConfiguration", "layout_gp_a");
                schreiben(&a.fest, &mut b[2], 0, "trackSplineLength", 0, 2000.0);
            }
            Bau { acc, a, b }
        }
        fn p(&mut self, n: &str, i: usize, x: f64) {
            schreiben(&self.a.physik, &mut self.b[0], 0, n, i, x);
        }
        fn g(&mut self, n: &str, i: usize, x: f64) {
            schreiben(&self.a.grafik, &mut self.b[1], 0, n, i, x);
        }
        fn lesen(&mut self, pc: f64, feld: bool) -> Lesung {
            let b: Vec<&dyn Speicher> = self.b.iter().map(|b| b as &dyn Speicher).collect();
            self.a.lesen(&b, pc, feld).unwrap()
        }
    }

    /// Eine ganze Fahrt so geschrieben, wie die Simulation es täte (z nach Süden, eigener Nasenwinkel, Linie bei 0,013)
    fn fahrt(acc: bool) {
        let mut bau = Bau::neu(acc);
        bau.g("status", 0, 2.0);
        bau.g("session", 0, 2.0);
        bau.p("fuel", 0, 60.0);
        let grad: f64 = if acc { 240.0 } else { LENKUNG_UNBEKANNT };
        let (mut linien, mut davor): (Vec<f64>, Option<Probe>) = (vec![], None);
        let mut sitzungen = 0;
        for (i, w) in testfahrt::fahren(4.0, 1.0 / 60.0).into_iter().enumerate() {
            bau.g("packetId", 0, i as f64 + 1.0);
            bau.g("completedLaps", 0, w.runde as f64);
            bau.g("iCurrentTime", 0, (w.anteil * 40_000.0).round());
            bau.g("iLastTime", 0, if w.runde > 0 { 40_000.0 } else { 2_147_483_647.0 });
            bau.g("normalizedCarPosition", 0, (w.anteil + 0.013).fract());
            bau.p("speedKmh", 0, w.tempo * 3.6);
            for (k, x) in [w.v[0], w.v[1], -w.v[2]].into_iter().enumerate() {
                bau.p("velocity", k, x);
            }
            bau.p("heading", 0, winkel(-w.nase + 1.570_796_326_8));
            bau.p("steerAngle", 0, -w.lenkung / grad.to_radians());
            bau.p("gear", 0, 4.0);
            bau.p("gas", 0, 0.7);
            if acc {
                bau.g("isValidLap", 0, 1.0);
                bau.g("activeCars", 0, 2.0);
                bau.g("carID", 0, 7.0);
                bau.g("carID", 1, 9.0);
                bau.g("playerCarID", 0, 9.0);
                bau.g("trackGripStatus", 0, 4.0);
                bau.g("rainIntensityIn10min", 0, 3.0);
                // das andere Auto fährt zwei Meter rechts neben dir
                let (s, c) = w.nase.sin_cos();
                for (k, x) in [w.ort[0] + 2.0 * c, w.ort[1], -(w.ort[2] - 2.0 * s)].into_iter().enumerate() {
                    bau.g("carCoordinates", k, x);
                }
                for (k, x) in [w.ort[0], w.ort[1], -w.ort[2]].into_iter().enumerate() {
                    bau.g("carCoordinates", 3 + k, x);
                }
            }
            let l = bau.lesen(1000.0 + w.zeit, i % 6 == 0);
            assert!(l.verbunden);
            sitzungen += usize::from(l.sitzung.is_some());
            let p = l.probe.unwrap();
            if let Some(q) = &davor {
                assert!(p.zeit.unwrap() > q.zeit.unwrap());
                if q.anteil.unwrap() > 0.9 && p.anteil.unwrap() < 0.1 {
                    // Zeitpunkt der Linie wie in der App
                    let (vor, nach) = (1.0 - q.anteil.unwrap(), p.anteil.unwrap());
                    linien.push(q.zeit.unwrap() + (p.zeit.unwrap() - q.zeit.unwrap()) * vor / (vor + nach));
                }
            }
            if w.zeit > 100.0 {
                assert!(winkel(p.richtung.unwrap() - w.nase).abs() < 1e-3);
                assert!((p.lenkung.unwrap() - w.lenkung).abs() < 1e-3 && p.gang == Some(3));
                assert!((p.anteil.unwrap() - w.anteil).abs() < 2e-3);
                if acc {
                    assert_eq!((p.seite, p.naesse, p.runde_gueltig), (Some(3), Some(4), Some(true)));
                }
            }
            if let Some(f) = l.feld {
                assert_eq!((f.ich, f.anteil.len()), (Some(0), 1));
                assert_eq!(f.zustand.vorhersage.first(), acc.then_some(&(10.0, 0.5)));
            }
            davor = Some(p);
        }
        // erste Linie mit der Zählung der Simulation, danach genau 40 s je Runde
        for w in linien.windows(2).skip(1) {
            assert!((w[1] - w[0] - 40.0).abs() < 0.003, "{linien:?}");
        }
        assert!(linien.len() >= 4 && sitzungen <= 2, "{} {sitzungen}", linien.len());
        assert_eq!(bau.acc, acc);
    }

    #[test]
    fn acc_ganze_fahrt() {
        fahrt(true);
    }
    #[test]
    fn assetto_corsa_ganze_fahrt() {
        fahrt(false);
    }

    #[test]
    fn sitzung_und_garage() {
        let mut bau = Bau::neu(true);
        assert_eq!(bau.lesen(1.0, false), Lesung::default(), "Status 0 = nicht verbunden");
        bau.g("status", 0, 3.0);
        bau.g("packetId", 0, 5.0);
        let l = bau.lesen(2.0, false);
        let s = l.sitzung.unwrap();
        assert!(l.probe.is_none(), "Pause: kein Messpunkt");
        assert_eq!((s.strecke.as_deref(), s.fahrzeug.as_deref(), s.sitzungsart.as_deref()), (Some("Monza · ACC"), Some("Ferrari 488 GT3"), Some("Practice")));
        assert_eq!((s.fahrer[0].name.as_str(), s.tank_l, s.simulation.as_str()), ("Kim Test", Some(110.0), "acc"));
        bau.g("status", 0, 2.0);
        bau.g("packetId", 0, 6.0);
        bau.g("isSetupMenuVisible", 0, 1.0);
        let p = bau.lesen(3.0, false).probe.unwrap();
        assert_eq!((p.lage, p.auf_strecke), (Some(-1), Some(false)));
        assert!(bau.lesen(4.0, false).probe.is_none(), "gleicher Zähler: nichts Neues");
        assert!(bau.a.lesen(&[&bau.b[0] as &dyn Speicher], 5.0, false).is_err());
        let mut ac = Bau::neu(false);
        ac.g("status", 0, 2.0);
        ac.g("packetId", 0, 1.0);
        let s = ac.lesen(1.0, false).sitzung.unwrap();
        assert_eq!((s.strecke.as_deref(), s.streckenlaenge_m, s.fahrzeug.as_deref()), (Some("Nurburgring GP A · AC"), Some(2000.0), Some("Porsche 911 GT3 R 2016")));
    }
}
