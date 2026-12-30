//! RaceRoom: ein Speicherbereich („$R3E“), lückenlos gepackt, nach der öffentlichen Kopfdatei des Herstellers (Fassung 3).
//!
//! Beschrieben ist: Beschleunigung im Auto (+x links, +z hinten), Zeiten in Sekunden, Motor in rad/s, −1 = gibt es nicht.
//! Wetter kennt das Spiel nicht. Die Liste der Fahrer steht nach Plätzen sortiert – fest ist nur die Nummer des Startplatzes
//! (slot_id), danach wird hier geordnet. Die Autonamen kommen aus der öffentlichen Liste des Herstellers.

use crate::andere::{flagge, garage, strecke, stueck, Kennung, Linie, Quelle, SitzungsMelder, ABSTAND_S, LENKUNG_UNBEKANNT};
use crate::aufbau::{Bild, Plan};
use crate::bewegung::{Bewegung, Moment, Uhr};
use crate::irsdk::{Briefing, FahrerInfo, Fehler, Feld, Probe, Sitzung, Zustand};
use crate::leser::{AlleWert, Lesung, Speicher};

const FAHRER: usize = 128;
const AUTOS: &str = include_str!("raceroom-autos.txt");

const SPIELER: &str = "user_id:i32, ticks:i32, zeit:f64, position:f64[3], velocity:f64[3], local_velocity:f64[3], acceleration:f64[3], \
local_acceleration:f64[3], orientation:f64[3], rotation:f64[3], angular_acceleration:f64[3], angular_velocity:f64[3], local_angular_velocity:f64[3], \
local_g_force:f64[3], steering_force:f64, steering_force_percentage:f64, engine_torque:f64, current_downforce:f64, voltage:f64, ers_level:f64, \
power_mgu_h:f64, power_mgu_k:f64, torque_mgu_k:f64, suspension_deflection:f64[4], suspension_velocity:f64[4], camber:f64[4], ride_height:f64[4], \
front_wing_height:f64, front_roll_angle:f64, rear_roll_angle:f64, third_front:f64[2], third_rear:f64[2], unused:f64[3]";
const FAHRER_INFO: &str = "name:c8[64], car_number:i32, class_id:i32, model_id:i32, team_id:i32, livery_id:i32, manufacturer_id:i32, user_id:i32, \
slot_id:i32, class_performance_index:i32, engine_type:i32, car_width:f32, car_length:f32, rating:f32, reputation:f32, unused1:f32, unused2:f32";
const FAHRER_DATEN: &str = "info:@i, finish_status:i32, place:i32, place_class:i32, lap_distance:f32, lap_distance_fraction:f32, position:f32[3], \
track_sector:i32, completed_laps:i32, current_lap_valid:i32, lap_time_current_self:f32, sector_time_current_self:f32[3], \
sector_time_previous_self:f32[3], sector_time_best_self:f32[3], time_delta_front:f32, time_delta_behind:f32, pitstop_status:i32, in_pitlane:i32, \
num_pitstops:i32, penalties:f32[5], car_speed:f32, tire_type_front:i32, tire_type_rear:i32, tire_subtype_front:i32, tire_subtype_rear:i32, \
base_penalty_weight:f32, aid_penalty_weight:f32, drs_state:i32, ptp_state:i32, virtual_energy:f32, penaltyType:i32, penaltyReason:i32, \
engineState:i32, orientation:f32[3], start_group:i32, start_phase:i32, formation_slot:i32";
const AUFBAU: &str = "version_major:i32, version_minor:i32, all_drivers_offset:i32, driver_data_size:i32, game_mode:i32, game_paused:i32, \
game_in_menus:i32, game_in_replay:i32, game_using_vr:i32, game_player_in_garage:i32, player:@p, track_name:c8[64], layout_name:c8[64], track_id:i32, \
layout_id:i32, layout_length:f32, sector_start_factors:f32[3], race_session_laps:i32[3], race_session_minutes:i32[3], event_index:i32, \
session_type:i32, session_iteration:i32, session_length_format:i32, session_pit_speed_limit:f32, session_phase:i32, start_lights:i32, \
tire_wear_active:i32, fuel_use_active:i32, number_of_laps:i32, session_time_duration:f32, session_time_remaining:f32, max_incident_points:i32, \
start_mode:i32, start_group_count:i32, pit_window_status:i32, pit_window_start:i32, pit_window_end:i32, in_pitlane:i32, pit_menu_selection:i32, \
pit_menu_state:i32[12], pit_state:i32, pit_total_duration:f32, pit_elapsed_time:f32, pit_action:i32, num_pitstops:i32, pit_min_duration_total:f32, \
pit_min_duration_left:f32, yellow:i32, yellowCausedIt:i32, yellowOvertake:i32, yellowPositionsGained:i32, sector_yellow:i32[3], \
closest_yellow:f32, blue:i32, black:i32, green:i32, checkered:i32, white:i32, black_and_white:i32, position:i32, position_class:i32, \
finish_status:i32, cut_track_warnings:i32, penalties:f32[5], num_penalties:i32, completed_laps:i32, current_lap_valid:i32, track_sector:i32, \
lap_distance:f32, lap_distance_fraction:f32, lap_time_best_leader:f32, lap_time_best_leader_class:f32, session_best_lap_sector_times:f32[3], \
lap_time_best_self:f32, sector_time_best_self:f32[3], lap_time_previous_self:f32, sector_time_previous_self:f32[3], lap_time_current_self:f32, \
sector_time_current_self:f32[3], lap_time_delta_leader:f32, lap_time_delta_leader_class:f32, time_delta_front:f32, time_delta_behind:f32, \
time_delta_best_self:f32, best_individual_sector_time_self:f32[3], best_individual_sector_time_leader:f32[3], \
best_individual_sector_time_leader_class:f32[3], incident_points:i32, lap_valid_state:i32, prev_lap_valid:i32, discharge_rate:f32, brake_regen:f32, \
unused1:f32, vehicle_info:@i, player_name:c8[64], control_type:i32, car_speed:f32, engine_rps:f32, max_engine_rps:f32, upshift_rps:f32, gear:i32, \
num_gears:i32, car_cg_location:f32[3], car_orientation:f32[3], local_acceleration:f32[3], total_mass:f32, fuel_left:f32, fuel_capacity:f32, \
fuel_per_lap:f32, virtual_energy_left:f32, virtual_energy_capacity:f32, virtual_energy_per_lap:f32, engine_temp:f32, engine_oil_temp:f32, \
fuel_pressure:f32, engine_oil_pressure:f32, turbo_pressure:f32, throttle:f32, throttle_raw:f32, brake:f32, brake_raw:f32, clutch:f32, clutch_raw:f32, \
steer_input_raw:f32, steer_lock_degrees:i32, steer_wheel_range_degrees:i32, aid:i32[5], drs:i32[4], pit_limiter:i32, push_to_pass_available:i32, \
push_to_pass_engaged:i32, push_to_pass_left:i32, push_to_pass_times:f32[2], brake_bias:f32, drs_numActivationsTotal:i32, \
ptp_numActivationsTotal:i32, battery_soc:f32, water_left:f32, abs_setting:i32, headlights:i32, steer_wheel_max_rotation:i32, tire_type:i32, \
tire_rps:f32[4], tire_speed:f32[4], tire_grip:f32[4], tire_wear:f32[4], tire_flatspot:i32[4], tire_pressure:f32[4], tire_dirt:f32[4], \
tire_temp:f32[24], tire_type_front:i32, tire_type_rear:i32, tire_subtype_front:i32, tire_subtype_rear:i32, brake_temp:f32[16], brake_pressure:f32[4], \
traction_control_setting:i32, engine_map_setting:i32, engine_brake_setting:i32, traction_control_percent:f32, tire_on_mtrl:i32[4], tire_load:f32[4], \
car_damage:f32[6], num_cars:i32, fahrer:@d[128], formation_speed_limit:f32, formation_pace_floor:f32, start_corridor_lap_distance:f32, \
formation_side:i32, formation_follow_slot_id:i32, pitlane_start_delay_remaining:f32, start_penalty_pending:i32";

const MISCHUNGEN: [&str; 5] = ["Primary", "Alternate", "Soft", "Medium", "Hard"];

fn autoname(id: i64) -> String {
    let id = id.to_string();
    AUTOS.lines().find_map(|z| z.split_once('|').filter(|(n, _)| *n == id)).map(|(_, n)| n.trim().to_string()).unwrap_or_default()
}

pub struct RaceRoom {
    plan: Plan,
    daten: Plan,
    bewegung: Bewegung,
    uhr: Uhr,
    linie: Linie,
    kennung: Kennung,
    melder: SitzungsMelder,
    ticks: Option<i64>,
    zuletzt: f64,
    tick: i32,
    roh: Vec<u8>,
}

impl RaceRoom {
    pub fn neu() -> RaceRoom {
        let (spieler, info) = (Plan::neu(1, SPIELER, &[]), Plan::neu(1, FAHRER_INFO, &[]));
        let daten = Plan::neu(1, FAHRER_DATEN, &[("i", &info)]);
        RaceRoom {
            plan: Plan::neu(1, AUFBAU, &[("p", &spieler), ("i", &info), ("d", &daten)]),
            daten,
            bewegung: Bewegung::neu(1.0, false),
            uhr: Uhr::default(),
            linie: Linie::default(),
            kennung: Kennung::default(),
            melder: SitzungsMelder::default(),
            ticks: None,
            zuletzt: f64::MIN,
            tick: 0,
            roh: Vec::new(),
        }
    }
}

fn zeit(x: Option<f64>) -> Option<f64> {
    x.filter(|t| *t > 0.0 && *t < 36_000.0)
}
/// U/min aus rad/s
fn drehzahl(x: Option<f64>) -> Option<f64> {
    x.map(|w| w * 30.0 / std::f64::consts::PI).filter(|n| (0.0..30_000.0).contains(n))
}

impl Quelle for RaceRoom {
    fn lesen(&mut self, bereiche: &[&dyn Speicher], pc: f64, feld: bool) -> Result<Lesung, Fehler> {
        let [bereich] = bereiche else { return Err(Fehler::ZuKurz) };
        let kopf = stueck(*bereich, 0, 40)?;
        let version = Bild::neu(&self.plan, &kopf).ganz("version_major").unwrap_or(0);
        if version == 0 {
            return Ok(Lesung::default()); // noch nicht geschrieben
        }
        if version != 3 {
            return Err(Fehler::Version(version as i32));
        }
        let z = self.plan.stelle("player.ticks").map_or(0, |s| s.pos);
        // kein Zähler für „wird gerade geschrieben“: der Takt der Simulation muss vorher und nachher gleich sein
        let laenge = self.plan.groesse.min(bereich.groesse());
        let mut b = stueck(*bereich, 0, laenge)?;
        for _ in 0..3 {
            if b.get(z..z + 4) == Some(&stueck(*bereich, z, 4)?[..]) {
                break;
            }
            b = stueck(*bereich, 0, laenge)?;
        }
        let g = Bild::neu(&self.plan, &b);
        let art = match g.ganz("session_type") {
            Some(0) => "Practice",
            Some(1) => "Qualify",
            Some(2) => "Race",
            Some(3) => "Warmup",
            _ => "",
        };
        let name = g.text("track_name");
        if art.is_empty() || name.is_empty() || (g.ja("game_in_menus") && !g.ja("game_player_in_garage") && g.ganz("num_cars").unwrap_or(0) < 1) {
            self.linie.vergessen();
            return Ok(Lesung::default());
        }
        let mut lesung = Lesung { verbunden: true, ..Default::default() };
        let ticks = g.ganz("player.ticks");
        if self.ticks == ticks || pc - self.zuletzt < ABSTAND_S {
            return Ok(lesung);
        }
        self.ticks = ticks;
        self.zuletzt = pc;

        let anzahl = g.ganz("num_cars").unwrap_or(0).clamp(0, FAHRER as i64) as usize;
        let ich = g.ganz("vehicle_info.slot_id").filter(|i| (0..FAHRER as i64).contains(i)).map(|i| i as usize);
        // nach Startplatz geordnet: jeder behält seine Stelle, auch wenn er überholt
        let mut plaetze: Vec<Option<Bild>> = vec![None; FAHRER];
        for i in 0..anzahl {
            if let Some(d) = self.plan.block("fahrer", i).map(|p| Bild::ab(&self.daten, &b, p)) {
                if let Some(s) = d.ganz("info.slot_id").and_then(|s| usize::try_from(s).ok()).filter(|s| *s < FAHRER) {
                    plaetze[s] = Some(d);
                }
            }
        }
        plaetze.truncate(plaetze.iter().rposition(Option::is_some).map_or(0, |i| i + 1));

        let meter = g.von_bis("layout_length", 200.0, 100_000.0);
        let tank = g.von_bis("fuel_capacity", 1.0, 500.0);
        let mischung = g.ganz("tire_subtype_front").and_then(|i| usize::try_from(i).ok()).filter(|i| *i < 5);
        let fahrer = plaetze
            .iter()
            .enumerate()
            .filter_map(|(i, d)| {
                let d = d.as_ref()?;
                let name = d.text("info.name");
                let nr = d.ganz("info.car_number").filter(|n| *n >= 0);
                (!name.is_empty()).then(|| FahrerInfo {
                    idx: i as i32,
                    name,
                    nummer: nr.map(|n| n.to_string()).unwrap_or_default(),
                    fahrzeug: autoname(d.ganz("info.model_id").unwrap_or(-1)),
                    klasse: d.ganz("info.class_id").filter(|k| *k >= 0).map(|k| k as i32),
                    ..Default::default()
                })
            })
            .collect();
        let auto = autoname(g.ganz("vehicle_info.model_id").unwrap_or(-1));
        let s = Sitzung {
            strecke: strecke(&name, &g.text("layout_name"), "raceroom"),
            streckenlaenge_m: meter,
            fahrzeug: Some(if auto.is_empty() { format!("RaceRoom-Auto {}", g.ganz("vehicle_info.model_id").unwrap_or(0)) } else { auto }),
            sitzungsart: Some(art.into()),
            fahrer,
            tank_l: tank,
            reifen_mischungen: MISCHUNGEN.map(String::from).to_vec(),
            nummer: g.ganz("vehicle_info.car_number").filter(|n| *n >= 0).map(|n| n.to_string()).unwrap_or_default(),
            briefing: Briefing {
                box_tempo_kmh: g.von_bis("session_pit_speed_limit", 5.0, 60.0).map(|v| (v * 3.6).round()),
                stehend: g.ganz("start_mode").filter(|m| (0..=2).contains(m)).map(|m| m == 0),
                vorfall_grenze: g.ganz("max_incident_points").filter(|n| *n > 0).map(|n| n as i32),
                ..Default::default()
            },
            drehzahl_max: drehzahl(g.z("max_engine_rps")).filter(|n| *n > 1000.0),
            schalt_drehzahl: drehzahl(g.z("upshift_rps")).filter(|n| *n > 1000.0),
            simulation: "raceroom".into(),
            ..Default::default()
        };
        lesung.sitzung = self.melder.neu(s);
        let (Some(ich), false) = (ich, g.ja("game_paused") && g.ganz("game_paused") == Some(1) || g.ganz("game_in_replay") == Some(1)) else { return Ok(lesung) };

        let tempo = g.von_bis("car_speed", -20.0, 200.0).map(f64::abs);
        let runden = g.ganz("completed_laps").filter(|r| (0..10_000).contains(r)).unwrap_or(0);
        let rundenzeit = g.von_bis("lap_time_current_self", 0.0, 36_000.0);
        let letzte = zeit(g.z("lap_time_previous_self"));
        let anteil = self.linie.richten(g.von_bis("lap_distance_fraction", 0.0, 1.0), rundenzeit, tempo, meter, runden);
        let uhr = self.uhr.stellen(pc, rundenzeit, runden, letzte);
        let halb = g.von_bis("steer_wheel_range_degrees", 90.0, 1800.0).map_or(LENKUNG_UNBEKANNT, |r| r / 2.0);
        let lenkung = g.von_bis("steer_input_raw", -1.5, 1.5).map(|l| -l * halb.to_radians());
        let im_auto = g.drei("local_acceleration").filter(|a| a.iter().all(|x| x.abs() < 2000.0));
        // Welche Seite links ist, sagt hier die beschriebene Querbeschleunigung (+x = links) – sicherer als die Lenkung
        let seitlich = im_auto.map(|a| a[0] / 30.0).filter(|a| a.abs() > 0.06).or(Some(0.0));
        let v = g.drei("player.velocity").unwrap_or_default();
        let lauf = self.bewegung.aufnehmen(Moment { zeit: uhr, v, nase: g.an("car_orientation", 1), lenkung: seitlich });

        let boxengasse = g.ganz("in_pitlane") == Some(1);
        let steht = g.ganz("pit_state") == Some(3);
        let raeder: Vec<i32> = (0..4)
            .map(|i| match g.an("tire_on_mtrl", i).unwrap_or(-1.0) as i32 {
                2 => 15,
                3 => 19,
                4 => 24,
                5 => 11,
                _ => 1,
            })
            .collect();
        let daneben = raeder.iter().all(|b| *b >= 15);
        let mut fl = 0;
        for (n, f) in [("yellow", flagge::GELB), ("blue", flagge::BLAU), ("black", flagge::SCHWARZ), ("green", flagge::GRUEN), ("checkered", flagge::KARIERT), ("black_and_white", flagge::VERWARNUNG)] {
            if g.ganz(n).is_some_and(|x| x > 0) {
                fl |= f;
            }
        }
        let rennen = art == "Race";
        self.tick += 1;
        let zusammen = g.ganz("session_iteration").unwrap_or(0).clamp(0, 99) + 100 * g.ganz("session_type").unwrap_or(0) + 1000 * g.ganz("event_index").unwrap_or(0).clamp(0, 99);
        let probe = Probe {
            tick: self.tick,
            zeit: Some(uhr),
            runde: Some(runden as i32 + 1),
            anteil,
            meter: anteil.zip(meter).map(|(a, l)| a * l),
            tempo,
            drehzahl: drehzahl(g.z("engine_rps")),
            gang: g.ganz("gear").filter(|x| (-1..=12).contains(x)).map(|x| x as i32),
            gas: g.von_bis("throttle", 0.0, 1.0),
            bremse: g.von_bis("brake", 0.0, 1.0),
            lenkung,
            sprit: g.von_bis("fuel_left", 0.0, 500.0),
            rundenzeit,
            letzte_runde: letzte,
            beste_runde: zeit(g.z("lap_time_best_self")),
            auf_strecke: Some(true),
            in_box: Some(boxengasse || steht),
            richtung: lauf.richtung,
            seite: self.bewegung.seite(
                lauf.richtung,
                plaetze.get(ich).and_then(|d| d.as_ref()?.drei("position")),
                plaetze.iter().enumerate().filter(|(i, _)| *i != ich).filter_map(|(_, d)| d.as_ref()?.drei("position")).filter(|o| *o != [0.0; 3]),
            ),
            quer_beschl: im_auto.map(|a| a[0]),
            laengs_beschl: im_auto.map(|a| -a[2]),
            tempo_laengs: lauf.laengs,
            tempo_links: lauf.links,
            tempo_hoch: Some(v[1]),
            neigung: lauf.steigung,
            drehrate: lauf.drehrate,
            vorfaelle: g.ganz("incident_points").filter(|n| *n >= 0).map(|n| n as i32),
            lage: Some(if steht { 1 } else if boxengasse { 2 } else if daneben { 0 } else { 3 }),
            flaggen: Some(fl),
            rest_zeit: g.von_bis("session_time_remaining", 0.0, 604_000.0),
            rest_runden: g.ganz("number_of_laps").filter(|n| rennen && *n > 0).map(|n| (n - runden).max(0) as i32),
            sitzung_status: Some(match g.ganz("session_phase") {
                Some(1) => 1,
                Some(2 | 4) => 2,
                Some(3) => 3,
                Some(6) => 5,
                _ => 4,
            }),
            fahrhoehe: g.vier("player.ride_height", 0.005, 0.6, 1.0, 0.0),
            daempfer_weg: Some(g.vier("player.suspension_deflection", -1.0, 1.0, 1.0, 0.0)).filter(|w| w.iter().any(|x| x.is_some_and(|x| x != 0.0))).unwrap_or_default(),
            reifen_mischung: mischung.map(|m| m as i32),
            untergrund: Some(if daneben { raeder[0] } else if raeder.contains(&11) { 11 } else { 1 }),
            randstein_raeder: Some(raeder.iter().enumerate().filter(|(_, b)| **b == 11).map(|(i, _)| 1 << i).sum()),
            kupplung: g.von_bis("clutch", 0.0, 1.0).map(|c| 1.0 - c),
            sitzung_id: Some(self.kennung.pruefen(zusammen, runden)),
            runde_gueltig: g.ganz("current_lap_valid").filter(|x| *x >= 0).map(|x| x == 1),
            ..Default::default()
        };
        if feld {
            let je = |f: &dyn Fn(&Bild) -> Option<f64>| -> Vec<Option<f64>> { plaetze.iter().map(|d| d.as_ref().and_then(f)).collect() };
            lesung.feld = Some(Feld {
                zeit: Some(uhr),
                ich: Some(ich as i32),
                anteil: plaetze.iter().map(|d| d.as_ref().map_or(Some(-1.0), |d| d.von_bis("lap_distance_fraction", 0.0, 1.0))).collect(),
                runde: je(&|d| d.von_bis("completed_laps", 0.0, 10_000.0).map(|r| r + 1.0)),
                platz: je(&|d| d.von_bis("place", 1.0, 200.0)),
                klassenplatz: je(&|d| d.von_bis("place_class", 1.0, 200.0)),
                in_box: je(&|d| d.z("in_pitlane").map(|x| f64::from(u8::from(x == 1.0)))),
                letzte: je(&|d| zeit(d.an("sector_time_previous_self", 2))),
                beste: je(&|d| zeit(d.an("sector_time_best_self", 2))),
                mischung: je(&|d| d.von_bis("tire_subtype_front", 0.0, 4.0)),
                lage: je(&|d| Some(if d.z("in_pitlane") == Some(1.0) { 2.0 } else { 3.0 })),
                klasse: je(&|d| d.von_bis("info.class_id", 0.0, 1e9)),
                zustand: zustand(&g),
                ..Default::default()
            });
        }
        lesung.probe = Some(if g.ja("game_player_in_garage") && g.ganz("game_player_in_garage") == Some(1) { garage(probe) } else { probe });
        self.roh = b;
        Ok(lesung)
    }

    fn alle(&self) -> Vec<AlleWert> {
        if self.roh.is_empty() { Vec::new() } else { Bild::neu(&self.plan, &self.roh).alle("", 24) }
    }
}

fn zustand(g: &Bild) -> Zustand {
    // je Rad: links, Mitte, rechts, dann drei Richtwerte
    let zonen: Vec<Option<f64>> = (0..4).flat_map(|r| (0..3).map(move |k| r * 6 + k)).map(|i| g.an("tire_temp", i).filter(|t| (1.0..300.0).contains(t))).collect();
    let mittel = zonen.chunks(3).map(|z| z.iter().copied().sum::<Option<f64>>().map(|s| s / 3.0)).collect();
    Zustand {
        // Anteil vorn oder hinten? Bei Rennwagen liegt immer mehr vorn
        bremsbalance: g.von_bis("brake_bias", 0.05, 0.95).map(|b| b.max(1.0 - b) * 100.0),
        tc: g.von_bis("traction_control_setting", 0.0, 20.0),
        abs: g.von_bis("abs_setting", 0.0, 20.0),
        oel_temp: g.von_bis("engine_oil_temp", 1.0, 250.0),
        wasser_temp: g.von_bis("engine_temp", 1.0, 250.0),
        reifen_rest: g.vier("tire_wear", 0.0, 1.0, 1.0, 0.0),
        reifen_temp: mittel,
        reifen_temp_zonen: zonen,
        reifen_druck: g.vier("tire_pressure", 20.0, 1000.0, 1.0, 0.0),
        reifen_live: Some(true),
        delta_beste: g.von_bis("time_delta_best_self", -600.0, 600.0),
        batterie: g.von_bis("battery_soc", 0.0, 100.0).map(|b| b / 100.0),
        p2p: g.ganz("push_to_pass_left").filter(|n| *n >= 0).map(|n| n as i32),
        ..Default::default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::aufbau::{schreiben, text_schreiben};
    use crate::bewegung::{testfahrt, winkel};

    #[test]
    fn aufbau_und_autoliste() {
        let r = RaceRoom::neu();
        let pos = |n: &str| r.plan.stelle(n).unwrap().pos;
        assert_eq!((pos("player"), pos("player.zeit"), pos("player.position")), (40, 48, 56));
        assert_eq!(r.plan.block("fahrer", 1).unwrap() - r.plan.block("fahrer", 0).unwrap(), r.daten.groesse);
        assert_eq!(AUTOS.lines().count(), 362);
        assert_eq!((autoname(1686).as_str(), autoname(-1).as_str()), ("Saleen S7R", ""));
        assert!(AUTOS.lines().all(|z| z.split_once('|').is_some_and(|(n, t)| n.parse::<u32>().is_ok() && !t.trim().is_empty())));
    }

    #[test]
    fn ganze_fahrt() {
        let mut r = RaceRoom::neu();
        let mut b = vec![0u8; r.plan.groesse];
        macro_rules! w {
            ($n:expr, $i:expr, $x:expr) => {
                schreiben(&r.plan, &mut b, 0, $n, $i, $x)
            };
        }
        w!("version_major", 0, 3.0);
        w!("session_type", 0, 2.0);
        w!("session_phase", 0, 5.0);
        w!("layout_length", 0, testfahrt::LAENGE);
        w!("number_of_laps", 0, 12.0);
        w!("num_cars", 0, 2.0);
        w!("vehicle_info.slot_id", 0, 5.0);
        w!("vehicle_info.model_id", 0, 1686.0);
        w!("fuel_left", 0, 33.0);
        w!("steer_wheel_range_degrees", 0, 540.0);
        w!("brake_bias", 0, 0.42);
        for i in 0..4 {
            w!("tire_on_mtrl", i, 1.0);
            w!("tire_wear", i, 0.8);
        }
        text_schreiben(&r.plan, &mut b, 0, "track_name", "Hockenheimring");
        text_schreiben(&r.plan, &mut b, 0, "layout_name", "Grand Prix");
        let (mut linien, mut davor, mut feld, mut sitzung): (Vec<f64>, Option<Probe>, Option<Feld>, Option<Sitzung>) = (vec![], None, None, None);
        for (i, f) in testfahrt::fahren(4.0, 1.0 / 60.0).into_iter().enumerate() {
            w!("player.ticks", 0, i as f64 + 1.0);
            w!("completed_laps", 0, f.runde as f64);
            w!("current_lap_valid", 0, 1.0);
            w!("lap_time_current_self", 0, f.anteil * 40.0);
            w!("lap_time_previous_self", 0, if f.runde > 0 { 40.0 } else { -1.0 });
            w!("lap_distance_fraction", 0, f.anteil);
            w!("car_speed", 0, f.tempo);
            w!("engine_rps", 0, 700.0);
            w!("steer_input_raw", 0, -f.lenkung / 270f64.to_radians());
            w!("local_acceleration", 0, f.lenkung * f.tempo); // links = plus
            w!("local_acceleration", 2, -1.5); // z zeigt nach hinten: er beschleunigt
            w!("car_orientation", 1, winkel(f.nase + std::f64::consts::PI));
            for k in 0..3 {
                w!("player.velocity", k, f.v[k]);
            }
            // Fahrer stehen nach Plätzen: ab Runde 2 liegt der andere vorn
            let (s, c) = f.nase.sin_cos();
            for (stelle, slot) in [(usize::from(f.runde >= 2), 5.0), (usize::from(f.runde < 2), 2.0)] {
                let p = r.plan.block("fahrer", stelle).unwrap();
                let seit = if slot == 2.0 { 2.0 } else { 0.0 };
                schreiben(&r.daten, &mut b, p, "info.slot_id", 0, slot);
                schreiben(&r.daten, &mut b, p, "info.model_id", 0, 252.0);
                schreiben(&r.daten, &mut b, p, "place", 0, stelle as f64 + 1.0);
                schreiben(&r.daten, &mut b, p, "lap_distance_fraction", 0, f.anteil);
                schreiben(&r.daten, &mut b, p, "completed_laps", 0, f.runde as f64);
                text_schreiben(&r.daten, &mut b, p, "info.name", if slot == 2.0 { "Anna" } else { "Kim" });
                for (k, x) in [f.ort[0] + seit * c, f.ort[1], f.ort[2] - seit * s].into_iter().enumerate() {
                    schreiben(&r.daten, &mut b, p, "position", k, x);
                }
            }
            let l = r.lesen(&[&b as &dyn Speicher], 9.0 + f.zeit, i % 6 == 0).unwrap();
            let p = l.probe.expect("Messpunkt");
            if let Some(q) = &davor {
                if q.anteil.unwrap() > 0.9 && p.anteil.unwrap() < 0.1 {
                    let (vor, nach) = (1.0 - q.anteil.unwrap(), p.anteil.unwrap());
                    linien.push(q.zeit.unwrap() + (p.zeit.unwrap() - q.zeit.unwrap()) * vor / (vor + nach));
                }
            }
            if f.zeit > 60.0 {
                assert_eq!(p.seite, Some(3), "Anna fährt rechts");
                assert!(winkel(p.richtung.unwrap() - f.nase).abs() < 1e-3);
            }
            feld = l.feld.or(feld);
            sitzung = l.sitzung.or(sitzung);
            davor = Some(p);
        }
        for w in linien.windows(2).skip(1) {
            assert!((w[1] - w[0] - 40.0).abs() < 0.003, "{linien:?}");
        }
        let (p, f, s) = (davor.unwrap(), feld.unwrap(), sitzung.unwrap());
        assert!((p.drehzahl.unwrap() - 6684.5).abs() < 1.0 && (p.laengs_beschl.unwrap() - 1.5).abs() < 1e-6);
        assert_eq!((p.sprit, p.rest_runden, p.sitzung_status, p.runde_gueltig), (Some(33.0), Some(8), Some(4), Some(true)));
        assert_eq!((f.ich, f.platz.len(), f.platz[5], f.platz[2], f.anteil[0]), (Some(5), 6, Some(2.0), Some(1.0), Some(-1.0)));
        assert!((f.zustand.bremsbalance.unwrap() - 58.0).abs() < 1e-4);
        assert_eq!((s.strecke.as_deref(), s.fahrzeug.as_deref(), s.fahrer.len()), (Some("Hockenheimring Grand Prix · RaceRoom"), Some("Saleen S7R"), 2));
        assert_eq!((s.fahrer[0].idx, s.fahrer[0].fahrzeug.as_str()), (2, "Aquila CR1 Sports GT"));
    }

    #[test]
    fn menue_pause_und_fremde_fassung() {
        let mut r = RaceRoom::neu();
        let mut b = vec![0u8; r.plan.groesse];
        assert_eq!(r.lesen(&[&b as &dyn Speicher], 1.0, false), Ok(Lesung::default()));
        schreiben(&r.plan, &mut b, 0, "version_major", 0, 2.0);
        assert_eq!(r.lesen(&[&b as &dyn Speicher], 1.0, false), Err(Fehler::Version(2)));
        schreiben(&r.plan, &mut b, 0, "version_major", 0, 3.0);
        schreiben(&r.plan, &mut b, 0, "session_type", 0, -1.0);
        assert!(!r.lesen(&[&b as &dyn Speicher], 1.0, false).unwrap().verbunden);
        schreiben(&r.plan, &mut b, 0, "session_type", 0, 0.0);
        schreiben(&r.plan, &mut b, 0, "game_paused", 0, 1.0);
        schreiben(&r.plan, &mut b, 0, "player.ticks", 0, 4.0);
        text_schreiben(&r.plan, &mut b, 0, "track_name", "Spa");
        let l = r.lesen(&[&b as &dyn Speicher], 2.0, true).unwrap();
        assert!(l.verbunden && l.probe.is_none() && l.sitzung.is_some());
    }
}
