//! rFactor 2 und Le Mans Ultimate: derselbe Unterbau, zwei Wege zu den Daten.
//!
//! * rFactor 2 braucht das freie Zusatzprogramm „rF2 Shared Memory Map Plugin“; es legt Telemetrie und Wertung in zwei
//!   Bereiche und zählt vor und nach jedem Schreiben hoch.
//! * Le Mans Ultimate bringt den Bereich „LMU_Data“ selbst mit (Einstellung „Enable Plugins“). Einen Zähler gibt es dort
//!   nicht, deshalb wird die Zeit vorher und nachher verglichen.
//!
//! Die Wertung (Platz, Strecke, Runden) kommt nur etwa fünfmal je Sekunde, die Telemetrie viel öfter: dazwischen wird der Weg
//! aus dem Tempo weitergezählt und bei jeder neuen Wertung sanft nachgeführt. Kopiert wird nur, was gebraucht wird.

use std::collections::HashMap;

use crate::andere::{flagge, garage, klassenplaetze, naesse_anteil, strecke, stueck, Kennung, Quelle, SitzungsMelder, ABSTAND_S, LENKUNG_UNBEKANNT};
use crate::aufbau::{Bild, Plan};
use crate::bewegung::{Bewegung, Moment};
use crate::irsdk::{FahrerInfo, Fehler, Feld, Probe, Sitzung, Zustand};
use crate::leser::{AlleWert, Lesung, Speicher};

const RAD: &str = "mSuspensionDeflection:f64, mRideHeight:f64, mSuspForce:f64, mBrakeTemp:f64, mBrakePressure:f64, mRotation:f64, \
mLateralPatchVel:f64, mLongitudinalPatchVel:f64, mLateralGroundVel:f64, mLongitudinalGroundVel:f64, mCamber:f64, mLateralForce:f64, \
mLongitudinalForce:f64, mTireLoad:f64, mGripFract:f64, mPressure:f64, mTemperature:f64[3], mWear:f64, mTerrainName:c8[16], mSurfaceType:u8, mFlat:b8, \
mDetached:b8, mStaticUndeflectedRadius:u8, mVerticalTireDeflection:f64, mWheelYLocation:f64, mToe:f64, mTireCarcassTemperature:f64, \
mTireInnerLayerTemperature:f64[3], mExpansion:c8[24]";
const AUTO_ANFANG: &str = "mID:i32, mDeltaTime:f64, mElapsedTime:f64, mLapNumber:i32, mLapStartET:f64, mVehicleName:c8[64], mTrackName:c8[64], \
mPos:f64[3], mLocalVel:f64[3], mLocalAccel:f64[3], mOri:f64[9], mLocalRot:f64[3], mLocalRotAccel:f64[3], mGear:i32, mEngineRPM:f64, \
mEngineWaterTemp:f64, mEngineOilTemp:f64, mClutchRPM:f64, mUnfilteredThrottle:f64, mUnfilteredBrake:f64, mUnfilteredSteering:f64, \
mUnfilteredClutch:f64, mFilteredThrottle:f64, mFilteredBrake:f64, mFilteredSteering:f64, mFilteredClutch:f64, mSteeringShaftTorque:f64, \
mFront3rdDeflection:f64, mRear3rdDeflection:f64, mFrontWingHeight:f64, mFrontRideHeight:f64, mRearRideHeight:f64, mDrag:f64, mFrontDownforce:f64, \
mRearDownforce:f64, mFuel:f64, mEngineMaxRPM:f64, mScheduledStops:u8, mOverheating:b8, mDetached:b8, mHeadlights:b8, mDentSeverity:u8[8], \
mLastImpactET:f64, mLastImpactMagnitude:f64, mLastImpactPos:f64[3], mEngineTorque:f64, mCurrentSector:i32, mSpeedLimiter:u8, mMaxGears:u8, \
mFrontTireCompoundIndex:u8, mRearTireCompoundIndex:u8, mFuelCapacity:f64, mFrontFlapActivated:u8, mRearFlapActivated:u8, mRearFlapLegalStatus:u8, \
mIgnitionStarter:u8, mFrontTireCompoundName:c8[18], mRearTireCompoundName:c8[18], mSpeedLimiterAvailable:u8, mAntiStallActivated:u8, mUnused:u8[2], \
mVisualSteeringWheelRange:f32, mRearBrakeBias:f64, mTurboBoostPressure:f64, mPhysicsToGraphicsOffset:f32[3], mPhysicalSteeringWheelRange:f32";
const AUTO_RF2: &str = "mBatteryChargeFraction:f64, mElectricBoostMotorTorque:f64, mElectricBoostMotorRPM:f64, mElectricBoostMotorTemperature:f64, \
mElectricBoostWaterTemperature:f64, mElectricBoostMotorState:u8, mExpansion:c8[111], mWheels:@r[4]";
const AUTO_LMU: &str = "mDeltaBest:f64, mBatteryChargeFraction:f64, mElectricBoostMotorTorque:f64, mElectricBoostMotorRPM:f64, \
mElectricBoostMotorTemperature:f64, mElectricBoostWaterTemperature:f64, mElectricBoostMotorState:u8, mLapInvalidated:b8, mABSActive:b8, mTCActive:b8, \
mSpeedLimiterActive:b8, mWiperState:u8, mTC:u8, mTCMax:u8, mTCSlip:u8, mTCSlipMax:u8, mTCCut:u8, mTCCutMax:u8, mABS:u8, mABSMax:u8, mMotorMap:u8, \
mMotorMapMax:u8, mMigration:u8, mMigrationMax:u8, mFrontAntiSway:u8, mFrontAntiSwayMax:u8, mRearAntiSway:u8, mRearAntiSwayMax:u8, \
mLiftAndCoastProgress:u8, mTrackLimitsSteps:u8, mRegen:f32, mStateOfCharge:f32, mVirtualEnergy:f32, mTimeGapCarAhead:f32, mTimeGapCarBehind:f32, \
mTimeGapPlaceAhead:f32, mTimeGapPlaceBehind:f32, mVehicleModel:c8[30], mVehicleClass:u8, mVehicleChampionship:u8, mExpansion:c8[20], mWheels:@r[4]";
const WERTUNG: &str = "mTrackName:c8[64], mSession:i32, mCurrentET:f64, mEndET:f64, mMaxLaps:i32, mLapDist:f64, zeiger1:c8[8], mNumVehicles:i32, \
mGamePhase:u8, mYellowFlagState:i8, mSectorFlag:u8[3], mStartLight:u8, mNumRedLights:u8, mInRealtime:b8, mPlayerName:c8[32], mPlrFileName:c8[64], \
mDarkCloud:f64, mRaining:f64, mAmbientTemp:f64, mTrackTemp:f64, mWind:f64[3], mMinPathWetness:f64, mMaxPathWetness:f64, mGameMode:u8, \
mIsPasswordProtected:b8, mServerPort:u16, mServerPublicIP:u32, mMaxPlayers:i32, mServerName:c8[32], mStartET:f32, mAvgPathWetness:f64";
const WERTUNG_RF2: &str = "mExpansion:c8[200], zeiger2:c8[8]";
const WERTUNG_LMU: &str = "mSessionTimeRemaining:f32, mTimeOfDay:f32, mIsFixedSetup:b8, mTrackGripLevel:u8, mCloudCoverage:u8, \
mTrackLimitsStepsPerPenalty:u8, mTrackLimitsStepsPerPoint:u8, mExpansion:c8[187], zeiger2:c8[8]";
const PLATZ: &str = "mID:i32, mDriverName:c8[32], mVehicleName:c8[64], mTotalLaps:i16, mSector:i8, mFinishStatus:i8, mLapDist:f64, mPathLateral:f64, \
mTrackEdge:f64, mBestSector1:f64, mBestSector2:f64, mBestLapTime:f64, mLastSector1:f64, mLastSector2:f64, mLastLapTime:f64, mCurSector1:f64, \
mCurSector2:f64, mNumPitstops:i16, mNumPenalties:i16, mIsPlayer:b8, mControl:i8, mInPits:b8, mPlace:u8, mVehicleClass:c8[32], mTimeBehindNext:f64, \
mLapsBehindNext:i32, mTimeBehindLeader:f64, mLapsBehindLeader:i32, mLapStartET:f64, mPos:f64[3], mLocalVel:f64[3], mLocalAccel:f64[3], mOri:f64[9], \
mLocalRot:f64[3], mLocalRotAccel:f64[3], mHeadlights:u8, mPitState:u8, mServerScored:u8, mIndividualPhase:u8, mQualification:i32, mTimeIntoLap:f64, \
mEstimatedLapTime:f64, mPitGroup:c8[24], mFlag:u8, mUnderYellow:b8, mCountLapFlag:u8, mInGarageStall:b8, mUpgradePack:c8[16], mPitLapDist:f32, \
mBestLapSector1:f32, mBestLapSector2:f32, rest:c8[48]";

/// Kelvin → °C
const K: f64 = -273.15;

/// Wo in den Bereichen die Blöcke liegen
struct Ort {
    /// Bereich und Anfang der Autos (Telemetrie), Zahl der Autos davor
    autos: usize,
    max: usize,
    /// Wertung: Bereich, Anfang der Angaben zur Sitzung, Anfang der Autos
    wertung: (usize, usize, usize),
}
const RF2: Ort = Ort { autos: 16, max: 128, wertung: (1, 12, 12 + 548) };
const LMU_WERTUNG: usize = 1632;
const LMU_TELEMETRIE: usize = LMU_WERTUNG + 560 + 104 * 584 + 65_536;
const LMU: Ort = Ort { autos: LMU_TELEMETRIE + 4, max: 104, wertung: (0, LMU_WERTUNG, LMU_WERTUNG + 560) };

pub struct Rfactor {
    lmu: bool,
    ort: &'static Ort,
    auto: Plan,
    rad: Plan,
    wertung: Plan,
    platz: Plan,
    bewegung: Bewegung,
    kennung: Kennung,
    melder: SitzungsMelder,
    zuletzt: f64,
    tick: i32,
    zeit: f64,
    weg: Weg,
    stand: Stand,
    /// Stelle des eigenen Autos in der Telemetrie
    stelle: usize,
    roh: (Vec<u8>, Vec<u8>),
}

/// Letzte Wertung: Sitzung und alle Autos, wie sie im Speicher stehen
#[derive(Default)]
struct Stand {
    info: Vec<u8>,
    autos: Vec<u8>,
    anzahl: usize,
    ich: Option<usize>,
    et: f64,
    gelesen: f64,
    modelle: HashMap<i32, String>,
}

/// Gefahrener Weg in der Runde, zwischen zwei Wertungen weitergezählt
#[derive(Default)]
struct Weg {
    meter: f64,
    zeit: f64,
    runde: Option<i64>,
    et: f64,
}
impl Weg {
    /// `beginn` = Zeit der letzten Linie, `wertung` = (Zeit, Meter) der neuesten Wertung
    fn zaehlen(&mut self, zeit: f64, tempo: f64, runde: i64, beginn: f64, wertung: Option<(f64, f64)>, laenge: f64) -> f64 {
        let dt = (zeit - self.zeit).clamp(0.0, 0.5);
        let gewesen = self.meter;
        if self.runde.is_some_and(|r| runde == r + 1) && zeit - beginn < 2.0 && zeit >= beginn {
            self.meter = tempo * (zeit - beginn); // genau über die Linie
        } else {
            self.meter = if self.runde == Some(runde) { (gewesen + tempo * dt).min(laenge * 0.9999) } else { f64::NAN };
            if let Some((et, m)) = wertung.filter(|w| w.0 != self.et || self.meter.is_nan()) {
                self.et = et;
                let soll = (m + tempo * (zeit - et).clamp(0.0, 1.0)).clamp(0.0, laenge * 0.9999);
                if self.meter.is_nan() || (soll - self.meter).abs() > 60.0 {
                    // kurz nach der Linie nennt die Wertung noch die alte Runde: nicht zurückspringen
                    if self.meter.is_nan() || !((zeit - beginn).abs() < 1.5 || soll < 60.0) {
                        self.meter = soll;
                    }
                } else {
                    self.meter = (self.meter + 0.25 * (soll - self.meter)).max(gewesen.min(self.meter));
                }
            }
        }
        if self.meter.is_nan() {
            self.meter = 0.0;
        }
        self.runde = Some(runde);
        self.zeit = zeit;
        self.meter
    }
}

impl Rfactor {
    pub fn neu(lmu: bool) -> Rfactor {
        let rad = Plan::neu(4, RAD, &[]);
        Rfactor {
            lmu,
            ort: if lmu { &LMU } else { &RF2 },
            auto: Plan::neu(4, &format!("{AUTO_ANFANG}, {}", if lmu { AUTO_LMU } else { AUTO_RF2 }), &[("r", &rad)]),
            rad,
            wertung: Plan::neu(4, &format!("{WERTUNG}, {}", if lmu { WERTUNG_LMU } else { WERTUNG_RF2 }), &[]),
            platz: Plan::neu(4, PLATZ, &[]),
            bewegung: Bewegung::neu(1.0, false),
            kennung: Kennung::default(),
            melder: SitzungsMelder::default(),
            zuletzt: f64::MIN,
            tick: 0,
            zeit: -1.0,
            weg: Weg::default(),
            stand: Stand::default(),
            stelle: 0,
            roh: Default::default(),
        }
    }
    fn sim(&self) -> &'static str {
        if self.lmu { "lmu" } else { "rf2" }
    }

    /// rFactor 2: steht der Zähler vor und nach dem Lesen gleich, war der Stand ganz
    fn ganz(&self, b: &dyn Speicher, lesen: &mut dyn FnMut() -> Result<(), Fehler>) -> Result<bool, Fehler> {
        if self.lmu {
            lesen()?;
            return Ok(true);
        }
        for _ in 0..4 {
            let vorher = stueck(b, 0, 8)?;
            lesen()?;
            if vorher[..4] == vorher[4..] && stueck(b, 0, 8)? == vorher {
                return Ok(true);
            }
        }
        Ok(false)
    }

    fn wertung_lesen(&mut self, bereiche: &[&dyn Speicher]) -> Result<bool, Fehler> {
        let (nr, info_ab, autos_ab) = self.ort.wertung;
        let b = *bereiche.get(nr).ok_or(Fehler::ZuKurz)?;
        let (mut info, mut autos, mut anzahl) = (Vec::new(), Vec::new(), 0usize);
        let (plan, je, max) = (&self.wertung, self.platz.groesse, self.ort.max);
        let gut = self.ganz(b, &mut || {
            info = stueck(b, info_ab, plan.groesse)?;
            anzahl = Bild::neu(plan, &info).ganz("mNumVehicles").unwrap_or(0).clamp(0, max as i64) as usize;
            autos = stueck(b, autos_ab, anzahl * je)?;
            Ok(())
        })?;
        if gut {
            let ich = (0..anzahl).find(|&i| Bild::ab(&self.platz, &autos, i * je).ja("mIsPlayer"));
            self.stand.et = Bild::neu(plan, &info).z("mCurrentET").unwrap_or(0.0);
            self.stand.info = info;
            self.stand.autos = autos;
            self.stand.anzahl = anzahl;
            self.stand.ich = ich;
        }
        Ok(gut)
    }

    /// Eigenes Auto in der Telemetrie: gemerkte Stelle, sonst nach der Nummer suchen
    fn auto_suchen(&mut self, b: &dyn Speicher, id: i64) -> bool {
        let je = self.auto.groesse;
        let nummer = |i: usize| stueck(b, self.ort.autos + i * je, 4).ok().map(|x| i64::from(i32::from_le_bytes([x[0], x[1], x[2], x[3]])));
        if nummer(self.stelle) == Some(id) {
            return true;
        }
        match (0..self.stand.anzahl.min(self.ort.max)).find(|&i| nummer(i) == Some(id)) {
            Some(i) => {
                self.stelle = i;
                true
            }
            None => false,
        }
    }

    fn platz(&self, i: usize) -> Bild<'_> {
        Bild::ab(&self.platz, &self.stand.autos, i * self.platz.groesse)
    }

    fn modell(&self, id: i64, wagen: &str) -> String {
        self.stand.modelle.get(&(id as i32)).filter(|m| !m.is_empty()).cloned().unwrap_or_else(|| ohne_nummer(wagen))
    }
}

/// „Porsche 911 GT3 R #912: Manthey“ → „Porsche 911 GT3 R“
fn ohne_nummer(name: &str) -> String {
    let vorn = name.split('#').next().unwrap_or("").trim().trim_end_matches([':', '-', ',']).trim();
    if vorn.len() >= 3 { vorn.to_string() } else { name.trim().to_string() }
}
fn startnummer(name: &str) -> String {
    name.split('#').nth(1).map(|r| r.chars().take_while(char::is_ascii_digit).take(4).collect()).unwrap_or_default()
}
fn zeit(x: Option<f64>) -> Option<f64> {
    x.filter(|t| *t > 0.0 && *t < 36_000.0)
}
/// Untergrund: 0 trocken, 1 nass, 2 Gras, 3 Erde, 4 Kies, 5 Randstein
fn belag(t: i64) -> i32 {
    match t {
        2 => 15,
        3 => 19,
        4 => 24,
        5 => 11,
        _ => 1,
    }
}

impl Quelle for Rfactor {
    fn lesen(&mut self, bereiche: &[&dyn Speicher], pc: f64, feld: bool) -> Result<Lesung, Fehler> {
        if bereiche.len() != if self.lmu { 1 } else { 2 } {
            return Err(Fehler::ZuKurz);
        }
        let telemetrie = bereiche[0];
        // Wertung: höchstens zehnmal je Sekunde nachsehen, sie ändert sich nur fünfmal
        if pc - self.stand.gelesen > 0.09 || self.stand.info.is_empty() || pc < self.stand.gelesen {
            if self.wertung_lesen(bereiche)? {
                self.stand.gelesen = pc;
            } else if self.stand.info.is_empty() {
                return Ok(Lesung { verbunden: true, ..Default::default() });
            }
        }
        let info = std::mem::take(&mut self.stand.info);
        let erg = self.auswerten(telemetrie, &Bild::neu(&Plan::clone(&self.wertung), &info), pc, feld);
        self.stand.info = info;
        erg
    }

    fn alle(&self) -> Vec<AlleWert> {
        if self.roh.0.is_empty() {
            return Vec::new();
        }
        let mut l = Bild::neu(&self.auto, &self.roh.0).alle("telemetry.", 9);
        for (i, r) in ["FL", "FR", "RL", "RR"].iter().enumerate() {
            if let Some(p) = self.auto.block("mWheels", i) {
                l.extend(Bild::ab(&self.rad, &self.roh.0, p).alle(&format!("wheel{r}."), 3));
            }
        }
        l.extend(Bild::neu(&self.wertung, &self.roh.1).alle("scoring.", 3));
        l
    }
}

impl Rfactor {
    fn auswerten(&mut self, telemetrie: &dyn Speicher, w: &Bild, pc: f64, feld: bool) -> Result<Lesung, Fehler> {
        let bahn = w.text("mTrackName");
        let Some(ich) = self.stand.ich.filter(|_| !bahn.is_empty()) else {
            return Ok(Lesung::default()); // Menü: keine Strecke geladen
        };
        let mut lesung = Lesung { verbunden: true, ..Default::default() };
        if pc - self.zuletzt < ABSTAND_S && pc >= self.zuletzt {
            return Ok(lesung);
        }
        let ich_platz = self.platz(ich);
        let (id, runden) = (ich_platz.ganz("mID").unwrap_or(-1), ich_platz.ganz("mTotalLaps").unwrap_or(0).max(0));
        if !self.auto_suchen(telemetrie, id) {
            return Ok(lesung);
        }
        let ab = self.ort.autos + self.stelle * self.auto.groesse;
        let mut b = Vec::new();
        let groesse = self.auto.groesse;
        let gut = self.ganz(telemetrie, &mut || {
            b = stueck(telemetrie, ab, groesse)?;
            Ok(())
        })?;
        // Le Mans Ultimate hat keinen Zähler: gleiche Zeit vorher und nachher (Stelle von mElapsedTime)
        let z = self.auto.stelle("mElapsedTime").map_or(12, |s| s.pos);
        if !gut || stueck(telemetrie, ab + z, 8)? != b[z..z + 8] {
            return Ok(lesung);
        }
        let auto = self.auto.clone();
        let t = Bild::neu(&auto, &b);
        let jetzt = t.von_bis("mElapsedTime", 0.0, 1e7).unwrap_or(0.0);
        let phase = w.ganz("mGamePhase").unwrap_or(0);
        if jetzt == self.zeit || phase == 9 {
            return Ok(lesung);
        }
        self.zeit = jetzt;
        self.zuletzt = pc;

        // Modellnamen der anderen (nur Le Mans Ultimate): neu holen, wenn ein Auto dazukommt
        if self.lmu {
            if let Some(m) = self.auto.stelle("mVehicleModel") {
                for i in 0..self.stand.anzahl {
                    let p = self.ort.autos + i * groesse;
                    let nr = i32::from_le_bytes(stueck(telemetrie, p, 4)?.try_into().unwrap_or_default());
                    if let std::collections::hash_map::Entry::Vacant(e) = self.stand.modelle.entry(nr) {
                        let roh = stueck(telemetrie, p + m.pos, 30)?;
                        let name: String = roh.iter().take_while(|c| **c != 0).map(|c| *c as char).filter(|c| !c.is_control()).collect();
                        if !name.trim().is_empty() {
                            e.insert(name.trim().to_string());
                        }
                    }
                }
            }
        }

        let s = self.sitzung(w, &t, &bahn, ich);
        let meter = s.streckenlaenge_m;
        let rennen = s.sitzungsart.as_deref() == Some("Race");
        let klasse: Vec<(i32, Option<i32>)> = s.fahrer.iter().map(|f| (f.idx, f.klasse)).collect();
        lesung.sitzung = self.melder.neu(s);

        // Fahrtrichtung aus der Lage im Raum: z zeigt im Auto nach hinten
        let o: Vec<f64> = (0..9).map(|i| t.an("mOri", i).unwrap_or(0.0)).collect();
        let lv = t.drei("mLocalVel").unwrap_or_default();
        let v = [0, 1, 2].map(|r| o[r * 3] * lv[0] + o[r * 3 + 1] * lv[1] + o[r * 3 + 2] * lv[2]);
        let nase = (o[2] != 0.0 || o[8] != 0.0).then(|| (-o[2]).atan2(-o[8]));
        let halb = t.von_bis("mPhysicalSteeringWheelRange", 90.0, 1800.0).map_or(LENKUNG_UNBEKANNT, |r| r / 2.0);
        let lenkung = t.von_bis("mUnfilteredSteering", -1.5, 1.5).map(|l| -l * halb.to_radians());
        let lauf = self.bewegung.aufnehmen(Moment { zeit: jetzt, v, nase, lenkung });
        let tempo = v.iter().map(|x| x * x).sum::<f64>().sqrt();

        let runde = t.ganz("mLapNumber").filter(|r| (0..10_000).contains(r)).unwrap_or(runden);
        let beginn = t.z("mLapStartET").unwrap_or(0.0);
        let wert = self.platz(ich);
        let soll = wert.von_bis("mLapDist", -5000.0, 100_000.0).map(|m| (self.stand.et, m));
        let weg = meter.map(|l| self.weg.zaehlen(jetzt, tempo, runde, beginn, soll, l));
        let anteil = weg.zip(meter).map(|(m, l)| m / l);

        let wert = self.platz(ich);
        let gasse = wert.ja("mInPits");
        let stall = wert.ja("mInGarageStall");
        let steht = gasse && wert.ganz("mPitState") == Some(3);
        let raeder: Vec<Bild> = (0..4).filter_map(|i| auto.block("mWheels", i)).map(|p| Bild::ab(&self.rad, &b, p)).collect();
        let boden: Vec<i32> = raeder.iter().map(|r| belag(r.ganz("mSurfaceType").unwrap_or(0))).collect();
        let daneben = boden.iter().all(|x| *x >= 15);
        let je_rad = |n: &str, von: f64, bis: f64, mal: f64, dazu: f64| -> Vec<Option<f64>> { raeder.iter().map(|r| r.z(n).map(|x| x * mal + dazu).filter(|x| (von..=bis).contains(x))).collect() };
        let mut fl = 0;
        if wert.ganz("mFlag") == Some(6) {
            fl |= flagge::BLAU;
        }
        match phase {
            6 => fl |= flagge::SAFETY_CAR | flagge::GELB,
            7 => fl |= flagge::ROT,
            8 => fl |= flagge::KARIERT,
            _ => {}
        }
        let wind = w.drei("mWind").filter(|x| x.iter().all(|x| x.abs() < 100.0));
        let regen = w.von_bis("mRaining", 0.0, 1.0);
        let nass = w.von_bis("mAvgPathWetness", 0.0, 1.0).or(w.von_bis("mMaxPathWetness", 0.0, 1.0));
        let meins = t.drei("mPos");
        let andere: Vec<[f64; 3]> = {
            let p = auto.stelle("mPos").map_or(160, |s| s.pos);
            (0..self.stand.anzahl)
                .filter(|i| *i != self.stelle)
                .filter_map(|i| {
                    let x = stueck(telemetrie, self.ort.autos + i * groesse + p, 24).ok()?;
                    let z = |k: usize| f64::from_le_bytes(x[k * 8..k * 8 + 8].try_into().unwrap_or_default());
                    Some([z(0), z(1), z(2)]).filter(|o| o.iter().all(|v| v.is_finite()) && *o != [0.0; 3])
                })
                .collect()
        };
        let letzte = zeit(wert.z("mLastLapTime"));
        let probe = Probe {
            tick: self.tick + 1,
            zeit: Some(jetzt),
            runde: Some(runde as i32 + 1),
            anteil,
            meter: weg,
            tempo: Some(tempo),
            drehzahl: t.von_bis("mEngineRPM", 0.0, 30_000.0),
            gang: t.ganz("mGear").filter(|x| (-1..=12).contains(x)).map(|x| x as i32),
            gas: t.von_bis("mUnfilteredThrottle", 0.0, 1.0),
            bremse: t.von_bis("mUnfilteredBrake", 0.0, 1.0),
            lenkung,
            sprit: t.von_bis("mFuel", 0.0, 500.0),
            rundenzeit: Some(jetzt - beginn).filter(|x| (0.0..36_000.0).contains(x)),
            letzte_runde: letzte,
            beste_runde: zeit(wert.z("mBestLapTime")),
            auf_strecke: Some(true),
            in_box: Some(gasse),
            richtung: lauf.richtung,
            seite: self.bewegung.seite(lauf.richtung, meins, andere.into_iter()),
            quer_beschl: lauf.beschl_links,
            laengs_beschl: lauf.beschl_laengs,
            tempo_laengs: lauf.laengs,
            tempo_links: lauf.links,
            tempo_hoch: Some(v[1]),
            neigung: lauf.steigung,
            drehrate: lauf.drehrate,
            lage: Some(if steht || stall { 1 } else if gasse { 2 } else if daneben { 0 } else { 3 }),
            flaggen: Some(fl),
            rest_zeit: w.z("mEndET").filter(|e| *e > 0.0 && *e < 604_000.0).map(|e| (e - jetzt).max(0.0)),
            rest_runden: w.ganz("mMaxLaps").filter(|n| rennen && (1..10_000).contains(n)).map(|n| (n - runden).max(0) as i32),
            sitzung_status: Some(match phase {
                0 => 1,
                1 | 3 => 3,
                2 | 4 => 2,
                8 => 5,
                _ => 4,
            }),
            fahrhoehe: je_rad("mRideHeight", 0.005, 0.6, 1.0, 0.0),
            daempfer_weg: Some(je_rad("mSuspensionDeflection", -1.0, 1.0, 1.0, 0.0)).filter(|w| w.iter().any(|x| x.is_some_and(|x| x != 0.0))).unwrap_or_default(),
            luft_temp: w.von_bis("mAmbientTemp", -40.0, 60.0),
            strecke_temp: w.von_bis("mTrackTemp", -40.0, 90.0),
            wind: wind.map(|x| x[0].hypot(x[2])),
            wind_richtung: wind.filter(|x| x[0].hypot(x[2]) > 0.2).map(|x| (-x[0]).atan2(-self.bewegung.haendig * x[2])),
            regen,
            himmel: w.von_bis("mDarkCloud", 0.0, 1.0).map(|d| if d < 0.25 { 0 } else if d < 0.5 { 1 } else if d < 0.75 { 2 } else { 3 }),
            naesse: nass.map(naesse_anteil),
            reifen_mischung: Some(0),
            untergrund: Some(if daneben { boden.first().copied().unwrap_or(1) } else if boden.contains(&11) { 11 } else { 1 }),
            randstein_raeder: Some(boden.iter().enumerate().filter(|(_, x)| **x == 11).map(|(i, _)| 1 << i).sum()),
            kupplung: t.von_bis("mUnfilteredClutch", 0.0, 1.0).map(|c| 1.0 - c),
            abs_greift: if self.lmu { Some(t.ja("mABSActive")) } else { None },
            lenk_moment: t.von_bis("mSteeringShaftTorque", -200.0, 200.0),
            sitzung_id: Some(self.kennung.pruefen(w.ganz("mSession").unwrap_or(0), runden)),
            runde_gueltig: if self.lmu { Some(!t.ja("mLapInvalidated")) } else { None },
            ..Default::default()
        };
        if feld {
            lesung.feld = Some(self.feld(&klasse, meter, jetzt, id, rennen, self.zustand(&t, &raeder, w)));
        }
        self.tick += 1;
        lesung.probe = Some(if stall || !w.ja("mInRealtime") { garage(probe) } else { probe });
        self.roh = (b, w.b.to_vec());
        Ok(lesung)
    }

    fn sitzung(&self, w: &Bild, t: &Bild, bahn: &str, ich: usize) -> Sitzung {
        let mut klassen: Vec<String> = Vec::new();
        let mut fahrer = Vec::new();
        for i in 0..self.stand.anzahl {
            let p = self.platz(i);
            let (id, name) = (p.ganz("mID").unwrap_or(-1), p.text("mDriverName"));
            if !(0..self.ort.max as i64).contains(&id) || name.is_empty() {
                continue;
            }
            let klasse_name = p.text("mVehicleClass");
            let klasse = (!klasse_name.is_empty()).then(|| {
                klassen.iter().position(|k| *k == klasse_name).unwrap_or_else(|| {
                    klassen.push(klasse_name.clone());
                    klassen.len() - 1
                }) as i32
            });
            let wagen = p.text("mVehicleName");
            fahrer.push(FahrerInfo { idx: id as i32, name, nummer: startnummer(&wagen), fahrzeug: self.modell(id, &wagen), klasse, klasse_name, ..Default::default() });
        }
        // Klassen nach Namen zählen, damit die Nummer beim Überholen gleich bleibt
        let mut sortiert = klassen.clone();
        sortiert.sort();
        for f in &mut fahrer {
            f.klasse = f.klasse.and_then(|_| sortiert.iter().position(|k| *k == f.klasse_name)).map(|i| i as i32);
        }
        fahrer.sort_by_key(|f| f.idx);
        let wagen = t.text("mVehicleName");
        let auto = self.modell(self.platz(ich).ganz("mID").unwrap_or(-1), &wagen);
        Sitzung {
            strecke: strecke(bahn, "", self.sim()),
            streckenlaenge_m: w.von_bis("mLapDist", 200.0, 100_000.0),
            fahrzeug: Some(auto).filter(|a| !a.is_empty()),
            sitzungsart: Some(
                match w.ganz("mSession").unwrap_or(0) {
                    5..=8 => "Qualify",
                    9 => "Warmup",
                    10..=13 => "Race",
                    _ => "Practice",
                }
                .into(),
            ),
            fahrer,
            tank_l: t.von_bis("mFuelCapacity", 1.0, 500.0),
            reifen_mischungen: Some(t.text("mFrontTireCompoundName")).filter(|m| !m.is_empty()).into_iter().collect(),
            nummer: startnummer(&wagen),
            drehzahl_max: t.von_bis("mEngineMaxRPM", 1000.0, 25_000.0),
            simulation: self.sim().into(),
            ..Default::default()
        }
    }

    fn feld(&self, klassen: &[(i32, Option<i32>)], meter: Option<f64>, jetzt: f64, ich: i64, rennen: bool, zustand: Zustand) -> Feld {
        let mut plaetze: Vec<Option<Bild>> = vec![None; self.ort.max];
        for i in 0..self.stand.anzahl {
            let p = self.platz(i);
            if let Some(id) = p.ganz("mID").and_then(|x| usize::try_from(x).ok()).filter(|x| *x < self.ort.max) {
                plaetze[id] = Some(p);
            }
        }
        plaetze.truncate(plaetze.iter().rposition(Option::is_some).map_or(0, |i| i + 1));
        let je = |f: &dyn Fn(&Bild) -> Option<f64>| -> Vec<Option<f64>> { plaetze.iter().map(|d| d.as_ref().and_then(f)).collect() };
        let platz = je(&|p| p.von_bis("mPlace", 1.0, 200.0));
        let klasse: Vec<Option<f64>> = (0..plaetze.len()).map(|i| klassen.iter().find(|(n, _)| *n == i as i32).and_then(|(_, k)| *k).map(f64::from)).collect();
        Feld {
            zeit: Some(jetzt),
            ich: i32::try_from(ich).ok(),
            anteil: plaetze.iter().map(|d| d.as_ref().map_or(Some(-1.0), |p| p.z("mLapDist").zip(meter).map(|(m, l)| (m / l).clamp(0.0, 1.0)))).collect(),
            runde: je(&|p| p.von_bis("mTotalLaps", 0.0, 10_000.0).map(|r| r + 1.0)),
            klassenplatz: klassenplaetze(&platz, &klasse),
            platz,
            in_box: je(&|p| Some(f64::from(u8::from(p.ja("mInPits"))))),
            letzte: je(&|p| zeit(p.z("mLastLapTime"))),
            beste: je(&|p| zeit(p.z("mBestLapTime"))),
            schaetz_zeit: je(&|p| p.von_bis("mTimeIntoLap", 0.0, 36_000.0)),
            rueckstand: if rennen { je(&|p| p.von_bis("mTimeBehindLeader", 0.0, 36_000.0).filter(|_| p.ganz("mLapsBehindLeader") == Some(0))) } else { Vec::new() },
            lage: je(&|p| Some(if p.ja("mInGarageStall") { 1.0 } else if p.ja("mInPits") { 2.0 } else { 3.0 })),
            klasse,
            zustand,
            ..Default::default()
        }
    }

    fn zustand(&self, t: &Bild, raeder: &[Bild], w: &Bild) -> Zustand {
        let zonen: Vec<Option<f64>> = raeder.iter().flat_map(|r| (0..3).map(move |i| r.an("mTemperature", i).map(|x| x + K).filter(|x| (1.0..300.0).contains(x)))).collect();
        let stufe = |n: &str, max: &str| if self.lmu { t.von_bis(max, 1.0, 50.0).and_then(|_| t.von_bis(n, 0.0, 50.0)) } else { None };
        Zustand {
            bremsbalance: t.von_bis("mRearBrakeBias", 0.05, 0.8).map(|b| (1.0 - b) * 100.0),
            tc: stufe("mTC", "mTCMax"),
            abs: stufe("mABS", "mABSMax"),
            oel_temp: t.von_bis("mEngineOilTemp", 1.0, 250.0),
            wasser_temp: t.von_bis("mEngineWaterTemp", 1.0, 250.0),
            reifen_rest: raeder.iter().map(|r| r.von_bis("mWear", 0.0, 1.0)).collect(),
            reifen_temp: zonen.chunks(3).map(|z| z.iter().copied().sum::<Option<f64>>().map(|s| s / 3.0)).collect(),
            reifen_temp_zonen: zonen,
            reifen_druck: raeder.iter().map(|r| r.von_bis("mPressure", 20.0, 1000.0)).collect(),
            reifen_live: Some(true),
            uhrzeit: if self.lmu { w.von_bis("mTimeOfDay", 1.0, 86_400.0) } else { None },
            delta_beste: if self.lmu { t.von_bis("mDeltaBest", -600.0, 600.0).filter(|d| *d != 0.0) } else { None },
            batterie: t.von_bis("mBatteryChargeFraction", 0.001, 1.0),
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
    fn aufbau_stimmt_mit_den_bekannten_groessen() {
        for lmu in [false, true] {
            let r = Rfactor::neu(lmu);
            assert_eq!((r.rad.groesse, r.auto.groesse, r.wertung.groesse, r.platz.groesse), (260, 1888, 548, 584), "{lmu}");
            let a = |n: &str| r.auto.stelle(n).unwrap().pos;
            assert_eq!((a("mElapsedTime"), a("mPos"), a("mGear"), a("mFuel"), a("mPhysicalSteeringWheelRange"), a("mWheels")), (12, 160, 352, 524, 692, 848));
            let w = |n: &str| r.wertung.stelle(n).unwrap().pos;
            assert_eq!((w("mCurrentET"), w("mNumVehicles"), w("mWind"), w("mAvgPathWetness")), (68, 104, 244, 332));
            let p = |n: &str| r.platz.stelle(n).unwrap().pos;
            assert_eq!((p("mLapDist"), p("mIsPlayer"), p("mPos"), p("mTimeIntoLap"), p("mPitLapDist")), (104, 196, 264, 464, 524));
        }
        let l = Rfactor::neu(true);
        let a = |n: &str| l.auto.stelle(n).unwrap().pos;
        assert_eq!((a("mDeltaBest"), a("mABS"), a("mRegen"), a("mVehicleModel")), (696, 756, 768, 796));
        assert_eq!((LMU_TELEMETRIE, LMU.autos + 104 * 1888), (128_464, 324_820));
        assert_eq!((ohne_nummer("Porsche 911 GT3 R #912: Manthey"), startnummer("Team X #051:LM")), ("Porsche 911 GT3 R".into(), "051".into()));
    }

    /// Schreibt eine Fahrt wie das Spiel: Telemetrie 50-mal, Wertung nur 5-mal je Sekunde
    fn fahrt(lmu: bool) {
        let mut r = Rfactor::neu(lmu);
        let mut b: Vec<Vec<u8>> = if lmu { vec![vec![0u8; 324_820]] } else { vec![vec![0u8; 16 + 128 * 1888], vec![0u8; 12 + 548 + 128 * 584]] };
        let (wn, wi, wa) = r.ort.wertung;
        let (mut linien, mut davor, mut feld, mut sitzung): (Vec<f64>, Option<Probe>, Option<Feld>, Option<Sitzung>) = (vec![], None, None, None);
        let start = 1234.5;
        // wirklicher Weg einer Runde: das Tempo aufsummiert, damit Meter und Tempo zusammenpassen
        let mut kum = vec![0.0];
        for f in testfahrt::fahren(2.0, 0.02).iter().filter(|f| f.runde == 1) {
            kum.push(kum[kum.len() - 1] + f.tempo * 0.02);
        }
        let laenge = kum[2000];
        let weg = |a: f64| {
            let i = (a * 2000.0).min(1999.999);
            kum[i as usize] + (kum[i as usize + 1] - kum[i as usize]) * i.fract()
        };
        for (i, f) in testfahrt::fahren(4.0, 0.02).into_iter().enumerate() {
            let et = start + f.zeit;
            // eigenes Auto Nummer 7 an zweiter Stelle, das andere Nummer 3 links daneben
            let (s, c) = f.nase.sin_cos();
            for (stelle, id, seit) in [(0usize, 3.0, 2.1), (1, 7.0, 0.0)] {
                let ab = r.ort.autos + stelle * 1888;
                let t = &mut b[0];
                let mut w = |n: &str, k: usize, x: f64| schreiben(&r.auto, t, ab, n, k, x);
                w("mID", 0, id);
                w("mElapsedTime", 0, et);
                w("mLapNumber", 0, f.runde as f64);
                w("mLapStartET", 0, et - f.anteil * 40.0);
                w("mFuel", 0, 55.0);
                w("mFuelCapacity", 0, 90.0);
                w("mGear", 0, 5.0);
                w("mPhysicalSteeringWheelRange", 0, 540.0);
                w("mUnfilteredSteering", 0, -f.lenkung / 270f64.to_radians());
                w("mRearBrakeBias", 0, 0.45);
                for (k, x) in [f.ort[0] - seit * c, f.ort[1], f.ort[2] + seit * s].into_iter().enumerate() {
                    w("mPos", k, x);
                }
                // Achsen des Autos in der Welt: x links, y oben, z hinten (Welt: x Ost, z Nord)
                for (k, x) in [-c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, -c].into_iter().enumerate() {
                    w("mOri", k, x);
                }
                let vor = f.v[0] * s + f.v[2] * c;
                let links = -f.v[0] * c + f.v[2] * s;
                for (k, x) in [links, f.v[1], -vor].into_iter().enumerate() {
                    w("mLocalVel", k, x);
                }
                if lmu {
                    w("mABS", 0, 4.0);
                    w("mABSMax", 0, 11.0);
                    text_schreiben(&r.auto, t, ab, "mVehicleModel", if id == 7.0 { "Ferrari 499P" } else { "Oreca 07" });
                } else {
                    text_schreiben(&r.auto, t, ab, "mVehicleName", "Porsche 911 GT3 R #12: Team");
                }
                for k in 0..4 {
                    let p = ab + r.auto.block("mWheels", k).unwrap();
                    schreiben(&r.rad, t, p, "mWear", 0, 0.9);
                    schreiben(&r.rad, t, p, "mPressure", 0, 180.0);
                    for z in 0..3 {
                        schreiben(&r.rad, t, p, "mTemperature", z, 360.0);
                    }
                }
            }
            if i % 10 == 0 {
                let t = &mut b[wn];
                let mut w = |n: &str, k: usize, x: f64| schreiben(&r.wertung, t, wi, n, k, x);
                w("mSession", 0, 10.0);
                w("mCurrentET", 0, et);
                w("mEndET", 0, start + 900.0);
                w("mMaxLaps", 0, 2_147_483_647.0);
                w("mLapDist", 0, laenge);
                w("mNumVehicles", 0, 2.0);
                w("mGamePhase", 0, 5.0);
                w("mInRealtime", 0, 1.0);
                w("mAvgPathWetness", 0, 0.3);
                text_schreiben(&r.wertung, t, wi, "mTrackName", "Circuit de la Sarthe");
                for (stelle, id) in [(0usize, 7.0), (1, 3.0)] {
                    let ab = wa + stelle * 584;
                    let mut w = |n: &str, k: usize, x: f64| schreiben(&r.platz, t, ab, n, k, x);
                    w("mID", 0, id);
                    w("mIsPlayer", 0, f64::from(u8::from(id == 7.0)));
                    w("mTotalLaps", 0, f.runde as f64);
                    w("mLapDist", 0, weg(f.anteil));
                    w("mPlace", 0, stelle as f64 + 1.0);
                    w("mLastLapTime", 0, if f.runde > 0 { 40.0 } else { -1.0 });
                    text_schreiben(&r.platz, t, ab, "mDriverName", if id == 7.0 { "Kim" } else { "Anna" });
                    text_schreiben(&r.platz, t, ab, "mVehicleName", "Porsche 911 GT3 R #12: Team");
                    text_schreiben(&r.platz, t, ab, "mVehicleClass", if id == 7.0 { "Hyper" } else { "LMP2" });
                }
            }
            let bereiche: Vec<&dyn Speicher> = b.iter().map(|b| b as &dyn Speicher).collect();
            let l = r.lesen(&bereiche, 77.0 + f.zeit, i % 5 == 0).unwrap();
            assert!(l.verbunden);
            let Some(p) = l.probe else { panic!("kein Messpunkt bei {}", f.zeit) };
            if let Some(q) = &davor {
                assert!(p.zeit > q.zeit);
                assert!(p.anteil.unwrap() >= q.anteil.unwrap() || (q.anteil.unwrap() > 0.9 && p.anteil.unwrap() < 0.1), "Rücksprung {:?} → {:?}", q.anteil, p.anteil);
                if q.anteil.unwrap() > 0.9 && p.anteil.unwrap() < 0.1 {
                    let (vor, nach) = (1.0 - q.anteil.unwrap(), p.anteil.unwrap());
                    linien.push(q.zeit.unwrap() + (p.zeit.unwrap() - q.zeit.unwrap()) * vor / (vor + nach));
                }
            }
            if f.zeit > 45.0 {
                let fehler = (p.meter.unwrap() - weg(f.anteil)).abs();
                assert!(fehler < 1.0 || fehler > laenge - 1.0, "{} {:?} statt {}", f.zeit, p.meter, weg(f.anteil));
                assert_eq!((p.seite, p.naesse, p.gang), (Some(2), Some(4), Some(5)));
                assert!(winkel(p.richtung.unwrap() - f.nase).abs() < 1e-6 && (p.lenkung.unwrap() - f.lenkung).abs() < 1e-6);
            }
            feld = l.feld.or(feld);
            sitzung = l.sitzung.or(sitzung);
            davor = Some(p);
        }
        assert!(linien.len() >= 4);
        for w in linien.windows(2) {
            assert!((w[1] - w[0] - 40.0).abs() < 0.021, "{linien:?}");
        }
        let (p, f, s) = (davor.unwrap(), feld.unwrap(), sitzung.unwrap());
        assert_eq!((p.sprit, p.rest_runden, p.sitzung_status, p.runde_gueltig), (Some(55.0), None, Some(4), lmu.then_some(true)));
        assert_eq!((f.ich, f.platz[7], f.platz[3], f.klassenplatz[3], f.anteil[0]), (Some(7), Some(1.0), Some(2.0), Some(1.0), Some(-1.0)));
        assert!((f.zustand.bremsbalance.unwrap() - 55.0).abs() < 1e-6 && (f.zustand.reifen_temp[0].unwrap() - 86.85).abs() < 1e-6);
        assert_eq!(f.zustand.abs, lmu.then_some(4.0));
        let (strecke, auto) = if lmu { ("Circuit de la Sarthe · LMU", "Ferrari 499P") } else { ("Circuit de la Sarthe · rF2", "Porsche 911 GT3 R") };
        assert_eq!((s.strecke.as_deref(), s.fahrzeug.as_deref(), s.sitzungsart.as_deref(), s.nummer.as_str()), (Some(strecke), Some(auto), Some("Race"), if lmu { "" } else { "12" }));
        assert_eq!((s.fahrer.len(), s.fahrer[0].idx, s.fahrer[0].klasse_name.as_str()), (2, 3, "LMP2"));
        if lmu {
            assert_eq!(s.fahrer[0].fahrzeug, "Oreca 07");
        }
    }

    #[test]
    fn rfactor_2_ganze_fahrt() {
        fahrt(false);
    }
    #[test]
    fn le_mans_ultimate_ganze_fahrt() {
        fahrt(true);
    }

    #[test]
    fn menue_und_halbe_daten() {
        let mut r = Rfactor::neu(true);
        let b = vec![0u8; 324_820];
        assert_eq!(r.lesen(&[&b as &dyn Speicher], 1.0, true), Ok(Lesung::default()));
        assert!(r.lesen(&[&b as &dyn Speicher, &b as &dyn Speicher], 1.0, true).is_err());
        let mut r = Rfactor::neu(false);
        let (t, mut w) = (vec![0u8; 16 + 128 * 1888], vec![0u8; 12 + 548 + 128 * 584]);
        w[0] = 5; // wird gerade geschrieben
        let l = r.lesen(&[&t as &dyn Speicher, &w as &dyn Speicher], 1.0, true).unwrap();
        assert!(l.verbunden && l.probe.is_none() && l.sitzung.is_none());
    }
}
