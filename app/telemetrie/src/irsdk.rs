//! Auswertung des iRacing-Datenformats (Version 2) – ohne Betriebssystem, ohne `unsafe`.
//!
//! Speicheraufbau (alle Zahlen Little Endian):
//! * Kopf, 112 Byte: ver, status, tickRate, sessionInfoUpdate, sessionInfoLen, sessionInfoOffset,
//!   numVars, varHeaderOffset, numBuf, bufLen, 2× Füllung, dann 4× { tickCount, bufOffset, 2× Füllung }
//! * Variablenbeschreibungen, je 144 Byte: type, offset, count, countAsTime(+3 Füllung), name[32], desc[64], unit[32]
//! * bis zu 4 Datenzeilen (Ringpuffer); gültig ist die mit dem höchsten tickCount
//! * Sitzungsinfo: Text im YAML-Format (Strecke, Fahrzeuge, Fahrer …); seit Dezember 2026 UTF-8 mit sauber
//!   geschützten Texten, davor Latin-1 – beides wird gelesen

use serde::Serialize;

pub const KOPF_LAENGE: usize = 112;
pub const VARIABLE_LAENGE: usize = 144;
pub const MAX_PUFFER: usize = 4;
pub const STATUS_VERBUNDEN: i32 = 1;
pub const VERSION: i32 = 2;

// Obergrenzen gegen unsinnige Werte (echte Werte liegen weit darunter)
pub const MAX_VARIABLEN: usize = 4096;
pub const MAX_ZEILE: usize = 1 << 20; // 1 MiB je Datenzeile
pub const MAX_SITZUNGSINFO: usize = 4 << 20; // 4 MiB Text

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Fehler {
    ZuKurz,
    Version(i32),
    Ungueltig(&'static str),
}

impl std::fmt::Display for Fehler {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Fehler::ZuKurz => write!(f, "Datenbereich zu kurz"),
            Fehler::Version(v) => write!(f, "unbekannte Datenversion {v}"),
            Fehler::Ungueltig(t) => write!(f, "ungültige Daten: {t}"),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Puffer {
    pub tick: i32,
    pub offset: i32,
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct Kopf {
    pub version: i32,
    pub status: i32,
    pub tick_rate: i32,
    pub sitzung_stand: i32,
    pub sitzung_laenge: i32,
    pub sitzung_offset: i32,
    pub anzahl_variablen: i32,
    pub variablen_offset: i32,
    pub anzahl_puffer: i32,
    pub zeilen_laenge: i32,
    pub puffer: [Puffer; MAX_PUFFER],
}

impl Kopf {
    pub fn verbunden(&self) -> bool {
        self.status & STATUS_VERBUNDEN != 0
    }

    /// Index der neuesten Datenzeile (höchster tickCount)
    pub fn neueste_zeile(&self) -> usize {
        let n = (self.anzahl_puffer.clamp(1, MAX_PUFFER as i32)) as usize;
        let mut beste = 0;
        for i in 1..n {
            if self.puffer[i].tick > self.puffer[beste].tick {
                beste = i;
            }
        }
        beste
    }

    /// Prüft alle Positionen gegen die Größe des Speicherbereichs.
    pub fn pruefen(&self, groesse: usize) -> Result<(), Fehler> {
        if self.version != VERSION {
            return Err(Fehler::Version(self.version));
        }
        let anzahl = nicht_negativ(self.anzahl_variablen, "Variablenanzahl")?;
        if anzahl == 0 || anzahl > MAX_VARIABLEN {
            return Err(Fehler::Ungueltig("Variablenanzahl"));
        }
        let start = nicht_negativ(self.variablen_offset, "Variablenposition")?;
        bereich(start, anzahl * VARIABLE_LAENGE, groesse, "Variablenbereich")?;

        let puffer = nicht_negativ(self.anzahl_puffer, "Pufferanzahl")?;
        if puffer == 0 || puffer > MAX_PUFFER {
            return Err(Fehler::Ungueltig("Pufferanzahl"));
        }
        let zeile = nicht_negativ(self.zeilen_laenge, "Zeilenlänge")?;
        if zeile == 0 || zeile > MAX_ZEILE {
            return Err(Fehler::Ungueltig("Zeilenlänge"));
        }
        for p in &self.puffer[..puffer] {
            let o = nicht_negativ(p.offset, "Zeilenposition")?;
            bereich(o, zeile, groesse, "Datenzeile")?;
        }

        let info = nicht_negativ(self.sitzung_laenge, "Sitzungsinfo-Länge")?;
        if info > MAX_SITZUNGSINFO {
            return Err(Fehler::Ungueltig("Sitzungsinfo zu groß"));
        }
        if info > 0 {
            let o = nicht_negativ(self.sitzung_offset, "Sitzungsinfo-Position")?;
            bereich(o, info, groesse, "Sitzungsinfo")?;
        }
        Ok(())
    }
}

fn nicht_negativ(v: i32, was: &'static str) -> Result<usize, Fehler> {
    usize::try_from(v).map_err(|_| Fehler::Ungueltig(was))
}

fn bereich(start: usize, laenge: usize, groesse: usize, was: &'static str) -> Result<(), Fehler> {
    match start.checked_add(laenge) {
        Some(ende) if ende <= groesse => Ok(()),
        _ => Err(Fehler::Ungueltig(was)),
    }
}

fn i32_bei(b: &[u8], pos: usize) -> Option<i32> {
    let s = b.get(pos..pos.checked_add(4)?)?;
    Some(i32::from_le_bytes([s[0], s[1], s[2], s[3]]))
}

pub fn kopf_lesen(b: &[u8]) -> Result<Kopf, Fehler> {
    if b.len() < KOPF_LAENGE {
        return Err(Fehler::ZuKurz);
    }
    let z = |i: usize| i32_bei(b, i * 4).unwrap_or(0);
    let mut puffer = [Puffer::default(); MAX_PUFFER];
    for (i, p) in puffer.iter_mut().enumerate() {
        let basis = 48 + i * 16;
        p.tick = i32_bei(b, basis).unwrap_or(0);
        p.offset = i32_bei(b, basis + 4).unwrap_or(0);
    }
    Ok(Kopf {
        version: z(0),
        status: z(1),
        tick_rate: z(2),
        sitzung_stand: z(3),
        sitzung_laenge: z(4),
        sitzung_offset: z(5),
        anzahl_variablen: z(6),
        variablen_offset: z(7),
        anzahl_puffer: z(8),
        zeilen_laenge: z(9),
        puffer,
    })
}

/// Position des tickCount der Datenzeile `i` im Kopf (zum Nachprüfen nach dem Kopieren)
pub fn tick_position(i: usize) -> usize {
    48 + i * 16
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Typ {
    Zeichen,
    Bool,
    Ganzzahl,
    Bitfeld,
    Zahl,
    Doppelt,
}

impl Typ {
    fn aus(v: i32) -> Option<Typ> {
        Some(match v {
            0 => Typ::Zeichen,
            1 => Typ::Bool,
            2 => Typ::Ganzzahl,
            3 => Typ::Bitfeld,
            4 => Typ::Zahl,
            5 => Typ::Doppelt,
            _ => return None,
        })
    }
    pub fn groesse(self) -> usize {
        match self {
            Typ::Zeichen | Typ::Bool => 1,
            Typ::Ganzzahl | Typ::Bitfeld | Typ::Zahl => 4,
            Typ::Doppelt => 8,
        }
    }
    pub fn nummer(self) -> i32 {
        match self {
            Typ::Zeichen => 0,
            Typ::Bool => 1,
            Typ::Ganzzahl => 2,
            Typ::Bitfeld => 3,
            Typ::Zahl => 4,
            Typ::Doppelt => 5,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Variable {
    pub name: String,
    pub typ: Typ,
    pub offset: usize,
    pub anzahl: usize,
}

/// Text aus einem festen Feld (endet am ersten Nullbyte); nur druckbare ASCII-Zeichen
fn feld_text(b: &[u8]) -> String {
    let ende = b.iter().position(|&c| c == 0).unwrap_or(b.len());
    b[..ende].iter().filter(|c| c.is_ascii_graphic() || **c == b' ').map(|&c| c as char).collect()
}

/// Liest alle Variablenbeschreibungen. Ungültige Einträge (falscher Typ, außerhalb der Zeile) werden
/// übersprungen statt die ganze Verbindung abzulehnen.
pub fn variablen_lesen(b: &[u8], anzahl: usize, zeilen_laenge: usize) -> Result<Vec<Variable>, Fehler> {
    if anzahl > MAX_VARIABLEN || b.len() < anzahl * VARIABLE_LAENGE {
        return Err(Fehler::ZuKurz);
    }
    let mut liste = Vec::with_capacity(anzahl);
    for i in 0..anzahl {
        let v = &b[i * VARIABLE_LAENGE..(i + 1) * VARIABLE_LAENGE];
        let Some(typ) = i32_bei(v, 0).and_then(Typ::aus) else { continue };
        let (Ok(offset), Ok(anzahl)) = (usize::try_from(i32_bei(v, 4).unwrap_or(-1)), usize::try_from(i32_bei(v, 8).unwrap_or(-1))) else { continue };
        if anzahl == 0 || anzahl > 4096 {
            continue;
        }
        match offset.checked_add(typ.groesse() * anzahl) {
            Some(ende) if ende <= zeilen_laenge => {}
            _ => continue,
        }
        let name = feld_text(&v[16..48]);
        if name.is_empty() {
            continue;
        }
        liste.push(Variable { name, typ, offset, anzahl });
    }
    Ok(liste)
}

/// Beschreibung und Einheit jeder Variablen (für die vollständige Liste „Alle Werte aus iRacing“, Wunsch 29.11.)
pub fn variablen_texte(b: &[u8], anzahl: usize) -> Vec<(String, String, String)> {
    (0..anzahl.min(MAX_VARIABLEN))
        .filter_map(|i| {
            let v = b.get(i * VARIABLE_LAENGE..(i + 1) * VARIABLE_LAENGE)?;
            let name = feld_text(&v[16..48]);
            (!name.is_empty()).then(|| (name, feld_text(&v[48..112]), feld_text(&v[112..144])))
        })
        .collect()
}

/// Wert einer Variablen (erstes Element) als Zahl; `None`, wenn nicht lesbar oder nicht endlich
pub fn wert(zeile: &[u8], v: &Variable) -> Option<f64> {
    let s = zeile.get(v.offset..v.offset.checked_add(v.typ.groesse())?)?;
    let x = match v.typ {
        Typ::Zeichen | Typ::Bool => s[0] as f64,
        Typ::Ganzzahl | Typ::Bitfeld => i32::from_le_bytes([s[0], s[1], s[2], s[3]]) as f64,
        Typ::Zahl => f32::from_le_bytes([s[0], s[1], s[2], s[3]]) as f64,
        Typ::Doppelt => f64::from_le_bytes([s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7]]),
    };
    x.is_finite().then_some(x)
}

/// Alle Elemente einer Feld-Variablen (z. B. je Auto), höchstens `max`; nicht lesbare Werte bleiben leer
pub fn werte(zeile: &[u8], v: &Variable, max: usize) -> Vec<Option<f64>> {
    (0..v.anzahl.min(max))
        .map(|i| {
            let einzeln = Variable { name: String::new(), typ: v.typ, offset: v.offset + i * v.typ.groesse(), anzahl: 1 };
            wert(zeile, &einzeln)
        })
        .collect()
}

/// Höchstens so viele Autos. Bis Dezember 2026 lieferte iRacing 64 Plätze, seitdem alle Autos der Sitzung (gesehen: 72)
pub const MAX_AUTOS: usize = 256;

/// Werte je Auto für Rennbericht und Zweikämpfe (Namen wie im iRacing-SDK)
const FELD_NAMEN: [&str; 23] = [
    "PlayerCarIdx",
    "CarIdxLapDistPct",
    "CarIdxLap",
    "CarIdxPosition",
    "CarIdxOnPitRoad",
    "CarIdxLastLapTime",
    "CarIdxBestLapTime",
    // Flaggen je Auto (Strafe = schwarze Flagge, Verwarnung, Fleischball) – Wunsch 28.11.
    "CarIdxSessionFlags",
    // Platz in der eigenen Klasse und Reifenmischung je Auto (21.12.: Renningenieur nutzt alle Daten)
    "CarIdxClassPosition",
    "CarIdxTireCompound",
    // 22.12. („alle Daten, die man überhaupt aus iRacing rausziehen kann“): Zeitabstände, wie iRacing sie selbst rechnet,
    // was die Gegner gerade tun (Gang, Drehzahl, Lenkung), wo sie sind (Lage, Belag), Klasse, Push-to-Pass, Fast Repairs
    "CarIdxEstTime",
    "CarIdxF2Time",
    "CarIdxGear",
    "CarIdxRPM",
    "CarIdxSteer",
    "CarIdxTrackSurface",
    "CarIdxTrackSurfaceMaterial",
    "CarIdxClass",
    "CarIdxBestLapNum",
    "CarIdxFastRepairsUsed",
    "CarIdxP2P_Status",
    "CarIdxP2P_Count",
    "CarIdxQualTireCompound",
];

/// Zustand des eigenen Autos (21.12., „alle Daten rausziehen“) – viermal je Sekunde mit dem Feld. Reifen: Rest und
/// Temperatur je Reifen aus drei Messstellen; iRacing aktualisiert sie nur in der Box.
const MAX_EINSTELLUNGEN: usize = 40;
const ZUSTAND_NAMEN: [&str; 67] = [
    "dcBrakeBias",
    "dcTractionControl",
    "dcABS",
    "OilTemp",
    "WaterTemp",
    "FuelUsePerHour",
    "TireSetsAvailable",
    "PlayerCarTowTime",
    "LFwearL",
    "LFwearM",
    "LFwearR",
    "RFwearL",
    "RFwearM",
    "RFwearR",
    "LRwearL",
    "LRwearM",
    "LRwearR",
    "RRwearL",
    "RRwearM",
    "RRwearR",
    "LFtempCL",
    "LFtempCM",
    "LFtempCR",
    "RFtempCL",
    "RFtempCM",
    "RFtempCR",
    "LRtempCL",
    "LRtempCM",
    "LRtempCR",
    "RRtempCL",
    "RRtempCM",
    "RRtempCR",
    // 22.12.: Motor und Flüssigkeiten
    "OilPress",
    "FuelPress",
    "Voltage",
    "WaterLevel",
    "OilLevel",
    // Reifendruck kalt (wie eingestellt) und gefahrene Meter je Reifen
    "LFcoldPressure",
    "RFcoldPressure",
    "LRcoldPressure",
    "RRcoldPressure",
    "LFodometer",
    "RFodometer",
    "LRodometer",
    "RRodometer",
    // Luft, Uhrzeit in der Simulation
    "AirPressure",
    "AirDensity",
    "FogLevel",
    "SessionTimeOfDay",
    // Zusatzgewicht und Leistungsanpassung der Serie
    "PlayerCarWeightPenalty",
    "PlayerCarPowerAdjust",
    // Abstand zur Bestzeit, wie iRacing ihn selbst mitrechnet (nur mit gesetztem _OK gültig)
    "LapDeltaToBestLap",
    "LapDeltaToBestLap_OK",
    "LapDeltaToSessionBestLap",
    "LapDeltaToSessionBestLap_OK",
    // Box: offen? wird gerade gearbeitet? – und ob hinter dem Führungsauto gefahren wird
    "PitsOpen",
    "PitstopActive",
    "PaceMode",
    // Telemetrie-Aufzeichnung von iRacing (Alt+L): eingeschaltet, schreibt gerade
    "IsDiskLoggingEnabled",
    "IsDiskLoggingActive",
    // Hybrid, Push-to-Pass, Schaltblitz
    "EnergyERSBatteryPct",
    "P2P_Count",
    "PlayerCarSLShiftRPM",
    "PlayerCarSLBlinkRPM",
    // Meter bis zum nächsten Auto vor und hinter dir
    "CarDistAhead",
    "CarDistBehind",
    // Bilder je Sekunde, die das Spiel gerade schafft (01.01.: bremsen die Anzeigen?)
    "FrameRate",
];

/// Zustand des eigenen Autos; fehlende Werte bleiben leer (nicht jedes Auto hat z. B. ABS)
#[derive(Debug, Clone, PartialEq, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Zustand {
    /// Bremsbalance vorn in Prozent
    pub bremsbalance: Option<f64>,
    /// eingestellte Stufe Traktionskontrolle / ABS
    pub tc: Option<f64>,
    pub abs: Option<f64>,
    pub oel_temp: Option<f64>,
    pub wasser_temp: Option<f64>,
    /// Sprit je Stunde in kg (Momentanwert)
    pub sprit_kg_h: Option<f64>,
    /// noch verfügbare Reifensätze
    pub reifensaetze: Option<i32>,
    /// Sekunden, die das Abschleppen noch dauert (0 = nicht abgeschleppt)
    pub abschleppen: Option<f64>,
    /// Profil je Reifen (VL, VR, HL, HR): 1 = neu, 0 = weg (schlechteste der drei Messstellen)
    pub reifen_rest: Vec<Option<f64>>,
    /// Temperatur je Reifen in °C (Mittel der drei Messstellen)
    pub reifen_temp: Vec<Option<f64>>,
    /// Temperatur innen, Mitte, außen je Reifen (VL, VR, HL, HR hintereinander: je links, Mitte, rechts) in °C
    pub reifen_temp_zonen: Vec<Option<f64>>,
    /// Öl- und Benzindruck in bar, Bordspannung, Kühlwasser und Öl in Litern
    pub oel_druck: Option<f64>,
    pub benzin_druck: Option<f64>,
    pub spannung: Option<f64>,
    pub wasser_stand: Option<f64>,
    pub oel_stand: Option<f64>,
    /// kalter Reifendruck je Reifen in kPa und gefahrene Meter je Reifen
    pub reifen_druck: Vec<Option<f64>>,
    pub reifen_meter: Vec<Option<f64>>,
    /// Luftdruck (Pa), Luftdichte (kg/m³), Nebel (Anteil), Uhrzeit in der Simulation (Sekunden seit Mitternacht)
    pub luft_druck: Option<f64>,
    pub luft_dichte: Option<f64>,
    pub nebel: Option<f64>,
    pub uhrzeit: Option<f64>,
    /// Zusatzgewicht (kg) und Leistungsanpassung (Prozent) der Serie
    pub zusatz_gewicht: Option<f64>,
    pub leistung: Option<f64>,
    /// Abstand zur eigenen Bestzeit und zur besten Runde der Sitzung (Sekunden, + = langsamer)
    pub delta_beste: Option<f64>,
    pub delta_sitzung: Option<f64>,
    pub box_offen: Option<bool>,
    pub box_arbeit: Option<bool>,
    /// 0/1 Start, 2/3 Neustart in einer bzw. zwei Reihen, 4 = nicht hinter dem Führungsauto
    pub fuehrung: Option<i32>,
    /// Telemetrie-Aufzeichnung von iRacing: eingeschaltet, schreibt gerade
    pub aufzeichnung_an: Option<bool>,
    pub aufzeichnung_laeuft: Option<bool>,
    /// Hybrid-Speicher (Anteil), Push-to-Pass, Schaltdrehzahlen
    pub batterie: Option<f64>,
    pub p2p: Option<i32>,
    pub schalt_drehzahl: Option<f64>,
    pub blitz_drehzahl: Option<f64>,
    /// Meter bis zum nächsten Auto davor und dahinter
    pub vorn_m: Option<f64>,
    pub hinten_m: Option<f64>,
    /// Bilder je Sekunde des Spiels
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bildrate: Option<f64>,
    /// alle Einstellungen im Auto, wie iRacing sie nennt (z. B. „dcAntiRollFront“ → 3)
    pub einstellungen: Vec<(String, f64)>,
    /// Reifenwerte gelten jetzt (andere Simulationen); fehlt bei iRacing: dort ist es der Stand vom letzten Halt in der Box
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reifen_live: Option<bool>,
    /// Regen in den nächsten Minuten, wenn die Simulation ihn vorhersagt: (Minuten, Anteil 0…1)
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub vorhersage: Vec<(f64, f64)>,
}

/// Stand aller Autos (Index = Startnummer-unabhängiger Platz im Feld der Simulation, „CarIdx“)
#[derive(Debug, Clone, PartialEq, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Feld {
    pub zeit: Option<f64>,
    /// eigener Index im Feld
    pub ich: Option<i32>,
    /// Streckenanteil 0…1 (negativ = Auto nicht auf der Strecke)
    pub anteil: Vec<Option<f64>>,
    pub runde: Vec<Option<f64>>,
    /// Gesamtplatz (0 = noch keiner)
    pub platz: Vec<Option<f64>>,
    pub in_box: Vec<Option<f64>>,
    /// letzte und beste Rundenzeit je Auto (Sekunden; -1 oder 0 = noch keine)
    pub letzte: Vec<Option<f64>>,
    pub beste: Vec<Option<f64>>,
    /// Flaggen je Auto (Bitfeld wie SessionFlags); leer, wenn die Simulation sie nicht liefert
    pub flaggen: Vec<Option<f64>>,
    /// Platz in der eigenen Fahrzeugklasse und Reifenmischung je Auto; leer, wenn nicht geliefert
    pub klassenplatz: Vec<Option<f64>>,
    pub mischung: Vec<Option<f64>>,
    /// Zeit bis zur jetzigen Stelle der Strecke, wie iRacing sie für das Auto schätzt (Sekunden) – Grundlage für Abstände
    pub schaetz_zeit: Vec<Option<f64>>,
    /// im Rennen: Rückstand auf den Führenden in Sekunden, sonst die schnellste Runde
    pub rueckstand: Vec<Option<f64>>,
    pub gang: Vec<Option<f64>>,
    pub drehzahl: Vec<Option<f64>>,
    pub lenkung: Vec<Option<f64>>,
    /// Lage je Auto (-1 nicht da, 0 neben der Strecke, 1 Box-Platz, 2 Boxeneinfahrt, 3 Strecke) und Belag darunter
    pub lage: Vec<Option<f64>>,
    pub belag: Vec<Option<f64>>,
    pub klasse: Vec<Option<f64>>,
    pub beste_nr: Vec<Option<f64>>,
    pub fast_repairs: Vec<Option<f64>>,
    pub p2p_an: Vec<Option<f64>>,
    pub p2p: Vec<Option<f64>>,
    pub quali_mischung: Vec<Option<f64>>,
    /// Zustand des eigenen Autos
    pub zustand: Zustand,
}

/// Die Werte, die die App braucht (Namen wie im iRacing-SDK)
const NAMEN: [&str; 78] = [
    "SessionTime",
    "Lap",
    "LapDistPct",
    "LapDist",
    "Speed",
    "RPM",
    "Gear",
    "Throttle",
    "Brake",
    "SteeringWheelAngle",
    "FuelLevel",
    "LapCurrentLapTime",
    "LapLastLapTime",
    "LapBestLapTime",
    "IsOnTrack",
    "OnPitRoad",
    "YawNorth",
    // Spotter: 0 aus, 1 frei, 2 Auto links, 3 Auto rechts, 4 links und rechts, 5 zwei links, 6 zwei rechts
    "CarLeftRight",
    // Schaden (Wunsch 27.11.): Sekunden Pflicht- bzw. optionale Reparatur, die gerade anstehen (0 = kein Schaden)
    "PitRepairLeft",
    "PitOptRepairLeft",
    // Crash und Schaden (Fund 28.11.: Achsen gebrochen, aber PitRepairLeft blieb leer – iRacing füllt es oft erst in
    // der Box): Beschleunigung quer/längs (m/s²), eigene Vorfallpunkte, Lage (neben der Strecke …), Flaggen
    // (Fleischball = Pflicht-Reparatur), Motor-Warnungen (Wasser, Öldruck …)
    "LatAccel",
    "LongAccel",
    "PlayerCarMyIncidentCount",
    "PlayerTrackSurface",
    "SessionFlags",
    "EngineWarnings",
    // Vorfallpunkte auch als Fahrer- und Team-Zähler (Fund 28.11.: die App sah 0 X) – es zählt der höchste
    "PlayerCarDriverIncidentCount",
    "PlayerCarTeamIncidentCount",
    // Boxenstopp per Zuruf (Wunsch 29.11.): was in der Box eingestellt ist, Fast Repair, Restzeit und Restrunden
    "PitSvFlags",
    "PitSvFuel",
    "FastRepairAvailable",
    "SessionTimeRemain",
    "SessionLapsRemainEx",
    // Fund 29.11. (offizielles Rennen): X je Vorfall mit Art, Rennende (karierte Flagge), Fahrhöhen für Schäden
    "PlayerIncidents",
    "SessionState",
    "LFrideHeight",
    "RFrideHeight",
    "LRrideHeight",
    "RRrideHeight",
    // Wetter (Wunsch 29.11.: „Wie ist das Wetter?“): Luft- und Streckentemperatur (°C), Wind (m/s, Richtung im
    // Bogenmaß), Luftfeuchte und Regen (Anteil), Himmel (0 klar … 3 bedeckt), Nässe der Strecke (1 trocken … 7 sehr nass),
    // „nass erklärt“ (Regenreifen erlaubt)
    "AirTemp",
    "TrackTempCrew",
    "WindVel",
    "WindDir",
    "RelativeHumidity",
    "Skies",
    "Precipitation",
    "TrackWetness",
    "WeatherDeclaredWet",
    // Reifenmischung jetzt und für den nächsten Stopp (Regenreifen per Zuruf), Kennung der Sitzung (Neustart erkennen)
    "PlayerTireCompound",
    "PitSvTireCompound",
    "SessionUniqueID",
    // Untergrund unter dem Auto (Wunsch 02.12.: Randsteine auf der Karte) – Asphalt, Randstein, Gras, Kies …
    "PlayerTrackSurfaceMaterial",
    // Bewegung des Autos (Fund 21.12., Fahrlinie 1:1 und echtes Über-/Untersteuern): Tempo längs, quer (+ = links) und
    // hoch gegenüber der Nase, dazu die Neigung längs
    "VelocityX",
    "VelocityY",
    "VelocityZ",
    "Pitch",
    // 22.12. (Wunsch: die Strecke so echt wie möglich): Neigung quer und Drehrate – daraus die Querneigung der Fahrbahn;
    // je Rad, ob es gerade über einen Randstein fährt (Tonhöhe des Rumpelns, 0 = nein)
    "Roll",
    "YawRate",
    "TireLF_RumblePitch",
    "TireRF_RumblePitch",
    "TireLR_RumblePitch",
    "TireRR_RumblePitch",
    // Kupplung, Handbremse (zwei Schreibweisen), ABS greift ein, Kraft am Lenkrad, Beschleunigung hoch
    "Clutch",
    "HandbrakeRaw",
    "HandBrakeRaw",
    "BrakeABSactive",
    "SteeringWheelTorque",
    "VertAccel",
    // Stand der Sonne in der Simulation (Höhe über dem Horizont, Richtung ab Nord im Uhrzeigersinn; Bogenmaß)
    "SolarAltitude",
    "SolarAzimuth",
    // Fahrwerk (Wunsch 24.12.): Weg (m) und Geschwindigkeit (m/s) der Dämpfer je Rad
    "LFshockDefl",
    "RFshockDefl",
    "LRshockDefl",
    "RRshockDefl",
    "LFshockVel",
    "RFshockVel",
    "LRshockVel",
    "RRshockVel",
];

/// Platz von „PlayerIncidents“ in NAMEN
const VORFALL_PLATZ: usize = 33;

/// Zuordnung Name → Variable (fehlende Werte bleiben leer)
#[derive(Debug, Clone, Default)]
pub struct Karte {
    // Vec statt Array: Arrays über 32 Einträge haben kein Default (je Name aus NAMEN ein Platz, gleiche Reihenfolge)
    felder: Vec<Option<Variable>>,
    feld: [Option<Variable>; 23],
    zustand: Vec<Option<Variable>>,
    /// alle Einstellungen im Auto („dc…“) – welche es gibt, ist je Auto verschieden
    einstellungen: Vec<Variable>,
}

impl Karte {
    pub fn aus(vars: &[Variable]) -> Karte {
        let mut k = Karte::default();
        k.felder = NAMEN.iter().map(|name| vars.iter().find(|v| v.name == *name).cloned()).collect();
        for (i, name) in FELD_NAMEN.iter().enumerate() {
            k.feld[i] = vars.iter().find(|v| v.name == *name).cloned();
        }
        k.zustand = ZUSTAND_NAMEN.iter().map(|name| vars.iter().find(|v| v.name == *name).cloned()).collect();
        k.einstellungen = vars
            .iter()
            .filter(|v| v.anzahl == 1 && v.name.len() > 2 && v.name.starts_with("dc") && v.name.as_bytes()[2].is_ascii_uppercase() && !matches!(v.typ, Typ::Bool))
            .take(MAX_EINSTELLUNGEN)
            .cloned()
            .collect();
        k
    }

    /// Zustand des eigenen Autos (Bremsbalance, Temperaturen, Reifen …)
    fn zustand(&self, zeile: &[u8]) -> Zustand {
        let z = |i: usize, von: f64, bis: f64| {
            self.zustand.get(i).and_then(|f| f.as_ref()).and_then(|v| wert(zeile, v)).filter(|x| (von..=bis).contains(x))
        };
        let ja = |i: usize| z(i, -1000.0, 1000.0).map(|x| x != 0.0);
        let reifen = |start: usize, von: f64, bis: f64, kleinster: bool| -> Vec<Option<f64>> {
            (0..4)
                .map(|r| {
                    let w: Vec<f64> = (0..3).filter_map(|k| z(start + r * 3 + k, von, bis)).collect();
                    if w.is_empty() {
                        None
                    } else if kleinster {
                        w.into_iter().reduce(f64::min)
                    } else {
                        Some(w.iter().sum::<f64>() / w.len() as f64)
                    }
                })
                .collect()
        };
        Zustand {
            bremsbalance: z(0, 20.0, 90.0),
            tc: z(1, 0.0, 50.0),
            abs: z(2, 0.0, 50.0),
            oel_temp: z(3, 1.0, 250.0),
            wasser_temp: z(4, 1.0, 250.0),
            sprit_kg_h: z(5, 0.0, 1000.0),
            reifensaetze: z(6, 0.0, 250.0).map(|x| x as i32),
            abschleppen: z(7, 0.0, 10_000.0),
            reifen_rest: reifen(8, 0.0, 1.0, true),
            reifen_temp: reifen(20, 1.0, 300.0, false),
            reifen_temp_zonen: (20..32).map(|i| z(i, 1.0, 300.0)).collect(),
            oel_druck: z(32, 0.0, 30.0),
            benzin_druck: z(33, 0.0, 400.0),
            spannung: z(34, 0.0, 100.0),
            wasser_stand: z(35, 0.0, 200.0),
            oel_stand: z(36, 0.0, 200.0),
            reifen_druck: (37..41).map(|i| z(i, 20.0, 1000.0)).collect(),
            reifen_meter: (41..45).map(|i| z(i, 0.0, 10_000_000.0)).collect(),
            luft_druck: z(45, 10_000.0, 200_000.0),
            luft_dichte: z(46, 0.1, 3.0),
            nebel: z(47, 0.0, 100.0),
            uhrzeit: z(48, 0.0, 86_400.0),
            zusatz_gewicht: z(49, -500.0, 500.0),
            leistung: z(50, -100.0, 100.0),
            delta_beste: z(51, -600.0, 600.0).filter(|_| z(52, 1.0, 255.0).is_some()),
            delta_sitzung: z(53, -600.0, 600.0).filter(|_| z(54, 1.0, 255.0).is_some()),
            box_offen: ja(55),
            box_arbeit: ja(56),
            fuehrung: z(57, 0.0, 10.0).map(|x| x as i32),
            aufzeichnung_an: ja(58),
            aufzeichnung_laeuft: ja(59),
            batterie: z(60, 0.0, 100.0),
            p2p: z(61, 0.0, 10_000.0).map(|x| x as i32),
            schalt_drehzahl: z(62, 500.0, 30_000.0),
            blitz_drehzahl: z(63, 500.0, 30_000.0),
            vorn_m: z(64, 0.1, 50_000.0),
            hinten_m: z(65, 0.1, 50_000.0),
            bildrate: z(66, 1.0, 1000.0),
            einstellungen: self
                .einstellungen
                .iter()
                .filter_map(|v| wert(zeile, v).filter(|x| x.is_finite() && x.abs() < 100_000.0).map(|x| (v.name.clone(), x)))
                .collect(),
            ..Default::default()
        }
    }

    /// Stand aller Autos; `None`, wenn die Simulation keine Werte je Auto liefert
    pub fn feld(&self, zeile: &[u8]) -> Option<Feld> {
        let anteil = self.feld[1].as_ref()?;
        let alle = |i: usize| self.feld[i].as_ref().map(|v| werte(zeile, v, MAX_AUTOS)).unwrap_or_default();
        Some(Feld {
            zeit: self.zahl(zeile, 0),
            ich: self.feld[0].as_ref().and_then(|v| wert(zeile, v)).map(|x| x as i32),
            anteil: werte(zeile, anteil, MAX_AUTOS),
            runde: alle(2),
            platz: alle(3),
            in_box: alle(4),
            letzte: alle(5),
            beste: alle(6),
            flaggen: alle(7),
            klassenplatz: alle(8),
            mischung: alle(9),
            schaetz_zeit: alle(10),
            rueckstand: alle(11),
            gang: alle(12),
            drehzahl: alle(13),
            lenkung: alle(14),
            lage: alle(15),
            belag: alle(16),
            klasse: alle(17),
            beste_nr: alle(18),
            fast_repairs: alle(19),
            p2p_an: alle(20),
            p2p: alle(21),
            quali_mischung: alle(22),
            zustand: self.zustand(zeile),
        })
    }
    pub fn vorhanden(&self) -> usize {
        self.felder.iter().filter(|f| f.is_some()).count()
    }
    /// Wo das Vorfall-Protokoll (PlayerIncidents) in der Datenzeile steht
    pub fn vorfall_stelle(&self) -> Option<usize> {
        self.felder.get(VORFALL_PLATZ).and_then(|f| f.as_ref()).filter(|v| matches!(v.typ, Typ::Bitfeld | Typ::Ganzzahl)).map(|v| v.offset)
    }
    fn zahl(&self, zeile: &[u8], i: usize) -> Option<f64> {
        self.felder.get(i).and_then(|f| f.as_ref()).and_then(|v| wert(zeile, v))
    }

    pub fn probe(&self, zeile: &[u8], tick: i32) -> Probe {
        let z = |i| self.zahl(zeile, i);
        let b = |i| self.zahl(zeile, i).map(|x| x != 0.0);
        // Dämpfer: auf Hundertstel-Millimeter gerundet (kürzere Nachrichten); liefert das Auto keinen Wert, bleibt die Liste leer
        let vier = |ab: usize, max: f64| {
            let w: Vec<Option<f64>> = (ab..ab + 4).map(|i| z(i).filter(|x| x.abs() < max).map(|x| (x * 1e5).round() / 1e5)).collect();
            if w.iter().any(|x| x.is_some()) { w } else { Vec::new() }
        };
        Probe {
            tick,
            zeit: z(0),
            runde: z(1).map(|x| x as i32),
            anteil: z(2),
            meter: z(3),
            tempo: z(4),
            drehzahl: z(5),
            gang: z(6).map(|x| x as i32),
            gas: z(7),
            bremse: z(8),
            lenkung: z(9),
            sprit: z(10),
            rundenzeit: z(11),
            letzte_runde: z(12),
            beste_runde: z(13),
            auf_strecke: b(14),
            in_box: b(15),
            richtung: z(16),
            seite: z(17).map(|x| x as i32).filter(|x| (0..=6).contains(x)),
            reparatur: z(18).filter(|x| x.is_finite() && *x >= 0.0),
            reparatur_optional: z(19).filter(|x| x.is_finite() && *x >= 0.0),
            quer_beschl: z(20).filter(|x| x.is_finite() && x.abs() < 2000.0),
            laengs_beschl: z(21).filter(|x| x.is_finite() && x.abs() < 2000.0),
            vorfaelle: [z(22), z(26), z(27)]
                .into_iter()
                .flatten()
                .filter(|x| x.is_finite() && (0.0..100_000.0).contains(x))
                .map(|x| x as i32)
                .max(),
            lage: z(23).map(|x| x as i32).filter(|x| (-1..=3).contains(x)),
            flaggen: z(24).filter(|x| x.is_finite()).map(|x| x as i64 as u32),
            motor_warnung: z(25).filter(|x| x.is_finite()).map(|x| (x as i64 as u32) & 0xff),
            box_haken: z(28).filter(|x| x.is_finite() && *x >= 0.0).map(|x| (x as i64 as u32) & 0xffff),
            box_sprit: z(29).filter(|x| x.is_finite() && (0.0..1000.0).contains(x)),
            fast_repair_frei: z(30).filter(|x| x.is_finite() && (0.0..100.0).contains(x)).map(|x| x as i32),
            rest_zeit: z(31).filter(|x| x.is_finite() && (0.0..604_000.0).contains(x)),
            rest_runden: z(32).filter(|x| x.is_finite() && (0.0..32_000.0).contains(x)).map(|x| x as i32),
            vorfall_log: z(VORFALL_PLATZ).filter(|x| x.is_finite() && *x >= 0.0).map(|x| (x as i64 as u32) & 0xffff),
            sitzung_status: z(34).map(|x| x as i32).filter(|x| (0..=7).contains(x)),
            fahrhoehe: (35..39).map(|i| z(i).filter(|x| x.is_finite() && x.abs() < 2.0)).collect(),
            luft_temp: z(39).filter(|x| x.is_finite() && (-60.0..70.0).contains(x)),
            strecke_temp: z(40).filter(|x| x.is_finite() && (-60.0..90.0).contains(x)),
            wind: z(41).filter(|x| x.is_finite() && (0.0..100.0).contains(x)),
            wind_richtung: z(42).filter(|x| x.is_finite() && x.abs() < 10.0),
            feuchte: z(43).filter(|x| x.is_finite() && (0.0..=100.0).contains(x)),
            himmel: z(44).map(|x| x as i32).filter(|x| (0..=3).contains(x)),
            regen: z(45).filter(|x| x.is_finite() && (0.0..=100.0).contains(x)),
            naesse: z(46).map(|x| x as i32).filter(|x| (0..=7).contains(x)),
            nass_erklaert: b(47),
            reifen_mischung: z(48).map(|x| x as i32).filter(|x| (0..10).contains(x)),
            box_mischung: z(49).map(|x| x as i32).filter(|x| (0..10).contains(x)),
            sitzung_id: z(50).filter(|x| x.is_finite()).map(|x| x as i64),
            untergrund: z(51).map(|x| x as i32).filter(|x| (-1..=40).contains(x)),
            tempo_laengs: z(52).filter(|x| x.abs() < 200.0),
            tempo_links: z(53).filter(|x| x.abs() < 200.0),
            tempo_hoch: z(54).filter(|x| x.abs() < 200.0),
            neigung: z(55).filter(|x| x.abs() < 3.2),
            wanken: z(56).filter(|x| x.abs() < 3.2),
            drehrate: z(57).filter(|x| x.abs() < 50.0),
            randstein_raeder: {
                let r: Vec<Option<f64>> = (58..62).map(z).collect();
                r.iter().any(|x| x.is_some()).then(|| r.iter().enumerate().map(|(i, x)| if x.is_some_and(|v| v.is_finite() && v > 0.0) { 1 << i } else { 0 }).sum())
            },
            kupplung: z(62).filter(|x| (0.0..=1.0).contains(x)),
            handbremse: z(63).or_else(|| z(64)).filter(|x| (0.0..=1.0).contains(x)),
            abs_greift: b(65),
            lenk_moment: z(66).filter(|x| x.abs() < 500.0),
            hoch_beschl: z(67).filter(|x| x.abs() < 2000.0),
            sonne_hoehe: z(68).filter(|x| x.abs() < 1.6),
            sonne_richtung: z(69).filter(|x| x.abs() < 6.4),
            daempfer_weg: vier(70, 2.0),
            daempfer_tempo: vier(74, 50.0),
            runde_gueltig: None,
        }
    }
}

/// Ein Messpunkt (Einheiten: Sekunden, Meter, m/s, U/min, Liter; Pedale 0…1; Lenkung im Bogenmaß)
#[derive(Debug, Clone, PartialEq, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Probe {
    pub tick: i32,
    pub zeit: Option<f64>,
    pub runde: Option<i32>,
    pub anteil: Option<f64>,
    pub meter: Option<f64>,
    pub tempo: Option<f64>,
    pub drehzahl: Option<f64>,
    pub gang: Option<i32>,
    pub gas: Option<f64>,
    pub bremse: Option<f64>,
    pub lenkung: Option<f64>,
    pub sprit: Option<f64>,
    pub rundenzeit: Option<f64>,
    pub letzte_runde: Option<f64>,
    pub beste_runde: Option<f64>,
    pub auf_strecke: Option<bool>,
    pub in_box: Option<bool>,
    /// Fahrtrichtung zur Nordrichtung (Bogenmaß) – daraus entsteht die Streckenkarte
    pub richtung: Option<f64>,
    /// Spotter (CarLeftRight): 0 aus, 1 frei, 2 links, 3 rechts, 4 beidseitig, 5 zwei links, 6 zwei rechts
    pub seite: Option<i32>,
    /// Schaden: anstehende Pflicht-Reparatur in Sekunden (PitRepairLeft); 0 = keine
    pub reparatur: Option<f64>,
    /// Schaden: anstehende optionale Reparatur in Sekunden (PitOptRepairLeft)
    pub reparatur_optional: Option<f64>,
    /// Beschleunigung quer / längs in m/s² (LatAccel, LongAccel) – ein Einschlag zeigt sich als Spitze
    pub quer_beschl: Option<f64>,
    pub laengs_beschl: Option<f64>,
    /// Eigene Vorfallpunkte der Sitzung (PlayerCarMyIncidentCount)
    pub vorfaelle: Option<i32>,
    /// Lage des Autos (PlayerTrackSurface): -1 nicht im Auto, 0 neben der Strecke, 1 Box-Platz, 2 Boxeneinfahrt, 3 Strecke
    pub lage: Option<i32>,
    /// Flaggen (SessionFlags, Bitfeld; 0x0010_0000 = Fleischball / Pflicht-Reparatur)
    pub flaggen: Option<u32>,
    /// Motor-Warnungen (EngineWarnings): 1 Wassertemperatur, 2 Benzindruck, 4 Öldruck, 8 abgewürgt, 0x40 Öltemperatur
    pub motor_warnung: Option<u32>,
    /// In der Box eingestellt (PitSvFlags): 1/2/4/8 Reifen VL/VR/HL/HR, 0x10 tanken, 0x20 Scheibe, 0x40 Fast Repair
    pub box_haken: Option<u32>,
    /// eingestellte Spritmenge in Litern (PitSvFuel)
    pub box_sprit: Option<f64>,
    /// noch verfügbare Fast Repairs (FastRepairAvailable)
    pub fast_repair_frei: Option<i32>,
    /// Restzeit der Sitzung in Sekunden (SessionTimeRemain; fehlt bei unbegrenzt)
    pub rest_zeit: Option<f64>,
    /// Restrunden der Sitzung (SessionLapsRemainEx; fehlt bei unbegrenzt)
    pub rest_runden: Option<i32>,
    /// letzter Vorfall (PlayerIncidents): unteres Byte Art (2 neben der Strecke, 4/5 Wand, 7/8 Auto …), oberes Byte X
    pub vorfall_log: Option<u32>,
    /// Zustand der Sitzung (SessionState): 4 Rennen läuft, 5 karierte Flagge, 6 Auslaufrunde
    pub sitzung_status: Option<i32>,
    /// Fahrhöhe je Ecke in Metern (VL, VR, HL, HR) – fehlt, wenn das Auto sie nicht liefert
    pub fahrhoehe: Vec<Option<f64>>,
    /// Wetter: Luft- und Streckentemperatur in °C (AirTemp, TrackTempCrew)
    pub luft_temp: Option<f64>,
    pub strecke_temp: Option<f64>,
    /// Wind in m/s und Richtung im Bogenmaß (woher er kommt, WindVel/WindDir)
    pub wind: Option<f64>,
    pub wind_richtung: Option<f64>,
    /// Luftfeuchte und Regen als Anteil 0…1 (manche Versionen: Prozent)
    pub feuchte: Option<f64>,
    pub regen: Option<f64>,
    /// Himmel (Skies): 0 klar, 1 leicht bewölkt, 2 stark bewölkt, 3 bedeckt
    pub himmel: Option<i32>,
    /// Nässe der Strecke (TrackWetness): 1 trocken, 2 fast trocken, 3 sehr leicht nass, 4 leicht nass, 5 mäßig nass, 6 sehr nass, 7 extrem nass
    pub naesse: Option<i32>,
    /// Rennleitung hat „nass“ erklärt (WeatherDeclaredWet)
    pub nass_erklaert: Option<bool>,
    /// Reifenmischung jetzt bzw. für den nächsten Stopp (Index wie in DriverTires)
    pub reifen_mischung: Option<i32>,
    pub box_mischung: Option<i32>,
    /// Kennung der Sitzung (SessionUniqueID) – ändert sich bei jeder neuen Sitzung
    pub sitzung_id: Option<i64>,
    /// Untergrund unter dem Auto (PlayerTrackSurfaceMaterial): 11–14 Randstein, 15–27 Gras, Erde, Sand, Kies, Kunstrasen
    pub untergrund: Option<i32>,
    /// Tempo gegenüber der Nase in m/s: längs, quer (+ = links), hoch (VelocityX/Y/Z)
    pub tempo_laengs: Option<f64>,
    pub tempo_links: Option<f64>,
    pub tempo_hoch: Option<f64>,
    /// Neigung längs im Bogenmaß (Pitch)
    pub neigung: Option<f64>,
    /// Neigung quer (Roll) im Bogenmaß und Drehrate (YawRate) in rad/s – Vorzeichen prüft die Oberfläche an den Daten
    pub wanken: Option<f64>,
    pub drehrate: Option<f64>,
    /// Räder auf dem Randstein (Bitfeld: 1 VL, 2 VR, 4 HL, 8 HR); fehlt, wenn iRacing es nicht liefert
    pub randstein_raeder: Option<i32>,
    /// Kupplung (1 = voll geschlossen), Handbremse 0…1, ABS greift gerade ein
    pub kupplung: Option<f64>,
    pub handbremse: Option<f64>,
    pub abs_greift: Option<bool>,
    /// Kraft an der Lenksäule in Nm, Beschleunigung hoch in m/s² (mit Schwerkraft)
    pub lenk_moment: Option<f64>,
    pub hoch_beschl: Option<f64>,
    /// Stand der Sonne in der Simulation (Bogenmaß): Höhe, Richtung ab Nord im Uhrzeigersinn
    pub sonne_hoehe: Option<f64>,
    pub sonne_richtung: Option<f64>,
    /// Dämpfer je Rad (VL, VR, HL, HR): Weg in Metern, Geschwindigkeit in m/s – leer, wenn das Auto sie nicht liefert
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub daempfer_weg: Vec<Option<f64>>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub daempfer_tempo: Vec<Option<f64>>,
    /// Sagt die Simulation selbst, ob die laufende Runde zählt (Streckenbegrenzung)? Fehlt bei iRacing
    #[serde(skip_serializing_if = "Option::is_none")]
    pub runde_gueltig: Option<bool>,
}

/// Strecke und Fahrzeug aus der Sitzungsinfo (nur, was die App anzeigt)
#[derive(Debug, Clone, PartialEq, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Sitzung {
    pub strecke: Option<String>,
    pub streckenlaenge_m: Option<f64>,
    pub fahrzeug: Option<String>,
    pub sitzungsart: Option<String>,
    /// Teilnehmer (ohne Pace-Car und Zuschauer) – für Zweikämpfe im Rennbericht
    pub fahrer: Vec<FahrerInfo>,
    /// nutzbare Tankgröße in Litern (für „volltanken“ und die Sprit-Empfehlung)
    pub tank_l: Option<f64>,
    /// offizielle Zahl der Kurven der Strecke (WeekendInfo › TrackNumTurns)
    pub kurven_anzahl: Option<i32>,
    /// Reifenmischungen des Autos nach iRacing-Index (z. B. „Hard“, „Wet“); leer = unbekannt
    pub reifen_mischungen: Vec<String>,
    /// Lackierung des eigenen Autos (CarDesignStr: „Muster,Farbe1,Farbe2,Farbe3“) – leer = unbekannt (Wunsch 07.12.)
    pub lack: String,
    /// Startnummer des eigenen Autos (für die Nummer auf dem 3D-Auto)
    pub nummer: String,
    /// Eckdaten der Veranstaltung für das gesprochene Briefing (21.12.)
    pub briefing: Briefing,
    /// Name des Autos im Ordner von iRacing („ferrari296gt3“, CarPath) – eindeutig, anders als der Anzeigename
    pub auto_pfad: String,
    /// Variante der Strecke („Grand Prix“) und wo sie in der Welt liegt
    pub variante: Option<String>,
    pub ort: Option<Ort>,
    /// Gummi auf der Strecke in der laufenden Sitzung („moderate usage“, SessionTrackRubberState)
    pub gummi: Option<String>,
    /// typische Rundenzeit dieses Autos hier (s), Höchst- und Schaltdrehzahl
    pub rundenzeit_typisch: Option<f64>,
    pub drehzahl_max: Option<f64>,
    pub schalt_drehzahl: Option<f64>,
    /// Kennung der Simulation („acc“, „ams2“ …); leer = iRacing
    #[serde(skip_serializing_if = "String::is_empty")]
    pub simulation: String,
}

/// Lage der Strecke in der Welt (Grad, Meter über dem Meer) und Drehung ihres Netzes gegen Nord (Bogenmaß)
#[derive(Debug, Clone, PartialEq, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Ort {
    pub lat: f64,
    pub lon: f64,
    pub hoehe_m: Option<f64>,
    pub nord: Option<f64>,
}

/// Eckdaten der Veranstaltung (WeekendInfo, WeekendOptions, SessionInfo) – fehlende Angaben bleiben leer
#[derive(Debug, Clone, PartialEq, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Briefing {
    pub ort: Option<String>,
    pub land: Option<String>,
    /// Tempolimit der Boxengasse in km/h
    pub box_tempo_kmh: Option<f64>,
    /// true = stehender Start, false = fliegend
    pub stehend: Option<bool>,
    /// ab so vielen X gibt es eine Strafe bzw. den Ausschluss (fehlt = unbegrenzt/unbekannt)
    pub vorfall_grenze: Option<i32>,
    /// Fast Repairs je Auto (fehlt = unbegrenzt/unbekannt)
    pub fast_repairs: Option<i32>,
    /// Anzahl Fahrzeugklassen
    pub klassen: Option<i32>,
    /// Nummer der laufenden Sitzung und alle Sitzungen der Veranstaltung
    pub aktuell: Option<i32>,
    pub sitzungen: Vec<SitzungsTeil>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SitzungsTeil {
    pub nr: i32,
    /// „Practice“, „Lone Qualify“, „Race“ …
    pub art: String,
    /// Länge: Runden und/oder Sekunden (fehlt = unbegrenzt)
    pub runden: Option<i32>,
    pub sekunden: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct FahrerInfo {
    pub idx: i32,
    pub name: String,
    pub nummer: String,
    /// Auto dieses Fahrers (CarScreenName) – in Rennen mit mehreren Klassen fährt nicht jeder dasselbe Auto
    pub fahrzeug: String,
    /// iRating (IRating) – Wunsch 28.11.: beim Vorder- und Hintermann ansagen
    pub irating: Option<i32>,
    /// Lizenz wie „A 4.99“ (LicString)
    pub lizenz: String,
    /// Vorfallpunkte („X“) in dieser Sitzung (CurDriverIncidentCount); fehlt, wenn iRacing sie nicht zeigt
    pub vorfaelle: Option<i32>,
    /// Fahrzeugklasse (CarClassID) – iRating wird je Klasse gewertet
    pub klasse: Option<i32>,
    /// Name der Klasse („GT3“, CarClassShortName) und des Autos im Ordner von iRacing (CarPath)
    pub klasse_name: String,
    pub auto_pfad: String,
    /// geschätzte Rundenzeit der Klasse auf dieser Strecke (CarClassEstLapTime, Sekunden)
    pub klasse_zeit: Option<f64>,
    /// X laut Ergebnisliste der laufenden Sitzung (ResultsPositions › Incidents) – zweite Quelle
    pub vorfaelle_ergebnis: Option<i32>,
    /// Lackierung (CarDesignStr), geprüft: „Muster,rrggbb,rrggbb,rrggbb“ – leer = unbekannt
    pub lack: String,
}

/// Lackierung aus „CarDesignStr: 22,ff0000,ffffff,000000“: nur Musternummer (1–3 Ziffern) und bis zu vier Farben aus je
/// sechs Hex-Ziffern – alles andere ergibt „“ (die Oberfläche zeigt dann ihre eigene Farbe)
pub fn lack_pruefen(w: &str) -> String {
    let w = yaml_text(w);
    let mut teile = w.split(',');
    let Some(muster) = teile.next().filter(|m| (1..=3).contains(&m.len()) && m.chars().all(|c| c.is_ascii_digit())) else { return String::new() };
    let farben: Vec<String> = teile.take(4).map(|f| f.trim().to_ascii_lowercase()).take_while(|f| f.len() == 6 && f.chars().all(|c| c.is_ascii_hexdigit())).collect();
    if farben.is_empty() {
        return String::new();
    }
    format!("{},{}", muster, farben.join(","))
}

/// Fahrerliste aus dem Block „Drivers:“ (je Eintrag „- CarIdx: …“, „UserName: …“, „CarNumber: …“)
fn fahrer_lesen(yaml: &str) -> Vec<FahrerInfo> {
    let mut liste: Vec<FahrerInfo> = Vec::new();
    let mut aktuell: Option<(FahrerInfo, bool)> = None; // (Eintrag, ausblenden)
    let abschliessen = |e: Option<(FahrerInfo, bool)>, liste: &mut Vec<FahrerInfo>| {
        if let Some((f, aus)) = e {
            if !aus && !f.name.is_empty() && liste.len() < MAX_AUTOS && !liste.iter().any(|x| x.idx == f.idx) {
                liste.push(f);
            }
        }
    };
    for z in yaml.lines() {
        let t = z.trim_start();
        if let Some(rest) = t.strip_prefix("- CarIdx:") {
            abschliessen(aktuell.take(), &mut liste);
            aktuell = rest.trim().parse::<i32>().ok().filter(|i| (0..MAX_AUTOS as i32).contains(i)).map(|idx| (FahrerInfo { idx, ..Default::default() }, false));
            continue;
        }
        let Some((f, aus)) = aktuell.as_mut() else { continue };
        if let Some(w) = t.strip_prefix("UserName:") {
            f.name = sauber(w).map(|s| s.chars().take(40).collect()).unwrap_or_default();
        } else if let Some(w) = t.strip_prefix("CarNumber:") {
            f.nummer = sauber(w).map(|s| s.chars().filter(|c| c.is_ascii_alphanumeric()).take(4).collect()).unwrap_or_default();
        } else if let Some(w) = t.strip_prefix("CarScreenName:") {
            f.fahrzeug = sauber(w).map(|s| s.chars().take(80).collect()).unwrap_or_default();
        } else if let Some(w) = t.strip_prefix("IRating:") {
            f.irating = w.trim().parse::<i32>().ok().filter(|x| (1..20_000).contains(x));
        } else if let Some(w) = t.strip_prefix("LicString:") {
            f.lizenz = sauber(w).map(|s| s.chars().filter(|c| c.is_ascii_alphanumeric() || *c == ' ' || *c == '.').take(12).collect()).unwrap_or_default();
        } else if let Some(w) = t.strip_prefix("CurDriverIncidentCount:") {
            f.vorfaelle = w.trim().parse::<i32>().ok().filter(|x| (0..1000).contains(x));
        } else if let Some(w) = t.strip_prefix("CarClassID:") {
            f.klasse = w.trim().parse::<i32>().ok().filter(|x| (0..100_000).contains(x));
        } else if let Some(w) = t.strip_prefix("CarClassShortName:") {
            f.klasse_name = sauber(w).map(|s| s.chars().take(30).collect()).unwrap_or_default();
        } else if let Some(w) = t.strip_prefix("CarPath:") {
            f.auto_pfad = pfad_name(w);
        } else if let Some(w) = t.strip_prefix("CarClassEstLapTime:") {
            f.klasse_zeit = w.trim().parse::<f64>().ok().filter(|x| (5.0..3600.0).contains(x));
        } else if let Some(w) = t.strip_prefix("CarDesignStr:") {
            f.lack = lack_pruefen(w);
        } else if t.starts_with("CarIsPaceCar: 1") || t.starts_with("IsSpectator: 1") {
            *aus = true;
        } else if !t.is_empty() && !z.starts_with(' ') {
            // nächster Hauptabschnitt (z. B. „SplitTimeInfo:“): Liste zu Ende
            abschliessen(aktuell.take(), &mut liste);
        }
    }
    abschliessen(aktuell.take(), &mut liste);
    liste
}

/// Ordnername eines Autos („ferrari296gt3“, manchmal „mercedes\\w13“): nur Kleinbuchstaben, Ziffern, _ - und ein Leerzeichen
fn pfad_name(w: &str) -> String {
    sauber(w)
        .map(|s| s.to_lowercase().chars().map(|c| if c == '\\' || c == '/' { ' ' } else { c }).filter(|c| c.is_ascii_alphanumeric() || matches!(c, ' ' | '_' | '-')).take(60).collect())
        .unwrap_or_default()
}

/// Wert aus dem Block der laufenden Sitzung („SessionInfo › Sessions › - SessionNum“)
fn aus_laufender_sitzung(yaml: &str, schluessel: &str) -> Option<String> {
    let nr = yaml_wert(yaml.lines(), "CurrentSessionNum")?;
    let mut im_block = false;
    for z in yaml.lines() {
        let t = z.trim_start();
        if let Some(rest) = t.strip_prefix("- SessionNum:") {
            im_block = rest.trim() == nr;
        } else if !z.starts_with(' ') && !t.is_empty() {
            im_block = false;
        } else if im_block {
            if let Some(w) = t.strip_prefix(schluessel).and_then(|w| w.strip_prefix(':')) {
                return sauber(w);
            }
        }
    }
    None
}

/// X je Auto aus der Ergebnisliste der laufenden Sitzung („SessionInfo › Sessions › ResultsPositions“)
fn ergebnis_vorfaelle(yaml: &str) -> Vec<(i32, i32)> {
    let aktuell = yaml_wert(yaml.lines(), "CurrentSessionNum").and_then(|w| w.trim().parse::<i32>().ok());
    let Some(aktuell) = aktuell else { return Vec::new() };
    let mut liste = Vec::new();
    let (mut in_sitzung, mut idx) = (false, None::<i32>);
    for z in yaml.lines() {
        let t = z.trim_start();
        if let Some(w) = t.strip_prefix("- SessionNum:") {
            in_sitzung = w.trim().parse::<i32>().ok() == Some(aktuell);
            continue;
        }
        if !z.starts_with(' ') && !t.is_empty() {
            in_sitzung = false; // nächster Hauptabschnitt
        }
        if !in_sitzung {
            continue;
        }
        if t.starts_with("- Position:") {
            idx = None;
        } else if let Some(w) = t.strip_prefix("CarIdx:") {
            idx = w.trim().parse::<i32>().ok().filter(|i| (0..MAX_AUTOS as i32).contains(i));
        } else if let Some(w) = t.strip_prefix("Incidents:") {
            if let (Some(i), Ok(x)) = (idx, w.trim().parse::<i32>()) {
                if (0..1000).contains(&x) && liste.len() < MAX_AUTOS {
                    liste.push((i, x));
                }
            }
        }
    }
    liste
}

/// Latin-1 → Text (jedes Byte ist ein Zeichen); endet am ersten Nullbyte
pub fn latin1(b: &[u8]) -> String {
    let ende = b.iter().position(|&c| c == 0).unwrap_or(b.len());
    b[..ende].iter().map(|&c| c as char).collect()
}

/// Sitzungsinfo als Text: gültiges UTF-8 (iRacing seit Dezember 2026), sonst Latin-1 (davor); endet am ersten Nullbyte.
/// Ein am Ende abgeschnittenes Zeichen zählt nicht als Fehler.
pub fn text_lesen(b: &[u8]) -> String {
    let ende = b.iter().position(|&c| c == 0).unwrap_or(b.len());
    match std::str::from_utf8(&b[..ende]) {
        Ok(t) => t.to_string(),
        Err(e) if e.error_len().is_none() => String::from_utf8_lossy(&b[..e.valid_up_to()]).into_owned(),
        Err(_) => latin1(b),
    }
}

/// Löst einen geschützten YAML-Text auf: "…" mit Rückstrich-Zeichen, '…' mit doppeltem Hochkomma; alles andere bleibt
fn yaml_text(s: &str) -> String {
    let s = s.trim();
    let innen = |c: char| (s.len() >= 2 && s.starts_with(c) && s.ends_with(c)).then(|| &s[1..s.len() - 1]);
    if let Some(t) = innen('\'') {
        return t.replace("''", "'");
    }
    let Some(t) = innen('"') else { return s.trim_matches('"').to_string() };
    let mut aus = String::with_capacity(t.len());
    let mut z = t.chars();
    while let Some(c) = z.next() {
        if c != '\\' {
            aus.push(c);
            continue;
        }
        let stellen = match z.next() {
            Some('x') => 2,
            Some('u') => 4,
            Some('U') => 8,
            Some(c @ ('"' | '\\' | '/')) => {
                aus.push(c);
                continue;
            }
            // Zeilenumbruch, Tabulator und Ähnliches: ein Leerzeichen genügt für die Anzeige
            Some(_) => {
                aus.push(' ');
                continue;
            }
            None => break,
        };
        let hex: String = z.by_ref().take(stellen).collect();
        if let Some(c) = u32::from_str_radix(&hex, 16).ok().and_then(char::from_u32) {
            aus.push(c);
        }
    }
    aus
}

/// Bereinigt einen Wert für die Anzeige: ohne Steuerzeichen, ohne Anführungszeichen außen, höchstens 80 Zeichen
pub(crate) fn sauber(s: &str) -> Option<String> {
    let t: String = yaml_text(s).chars().filter(|c| !c.is_control()).take(80).collect();
    let t = t.trim().to_string();
    (!t.is_empty()).then_some(t)
}

/// Ganze Zahl aus einem Wert („17“, "17"); „unlimited“ und Ähnliches ergibt nichts
fn ganzzahl(w: &str) -> Option<i32> {
    sauber(w)?.split_whitespace().next()?.parse::<i32>().ok()
}

/// Eckdaten der Veranstaltung für das Briefing
fn briefing_lesen(yaml: &str) -> Briefing {
    let wert = |name: &str| yaml_wert(yaml.lines(), name);
    let zahl = |name: &str, von: i32, bis: i32| wert(name).as_deref().and_then(ganzzahl).filter(|x| (von..=bis).contains(x));
    let box_tempo_kmh = wert("TrackPitSpeedLimit").and_then(|w| {
        let mut teile = w.split_whitespace();
        let v: f64 = teile.next()?.parse().ok()?;
        let kmh = match teile.next() {
            Some("mph") => v * 1.609_344,
            _ => v,
        };
        (kmh.is_finite() && (10.0..=200.0).contains(&kmh)).then_some(kmh)
    });
    let mut sitzungen: Vec<SitzungsTeil> = Vec::new();
    let mut drin = false;
    for z in yaml.lines() {
        let t = z.trim_start();
        if let Some(w) = t.strip_prefix("- SessionNum:") {
            drin = false;
            if let Some(nr) = ganzzahl(w).filter(|x| (0..100).contains(x)) {
                if sitzungen.len() < 20 {
                    sitzungen.push(SitzungsTeil { nr, ..Default::default() });
                    drin = true;
                }
            }
            continue;
        }
        if !z.starts_with(' ') && !t.is_empty() {
            drin = false;
        }
        let Some(s) = sitzungen.last_mut().filter(|_| drin) else { continue };
        if let Some(w) = t.strip_prefix("SessionLaps:") {
            s.runden = ganzzahl(w).filter(|x| (1..32_000).contains(x));
        } else if let Some(w) = t.strip_prefix("SessionTime:") {
            s.sekunden = sauber(w).and_then(|w| w.split_whitespace().next().and_then(|x| x.parse::<f64>().ok())).filter(|x| (1.0..604_000.0).contains(x));
        } else if let Some(w) = t.strip_prefix("SessionType:") {
            s.art = sauber(w).map(|x| x.chars().take(40).collect()).unwrap_or_default();
        }
    }
    Briefing {
        ort: wert("TrackCity"),
        land: wert("TrackCountry"),
        box_tempo_kmh,
        stehend: zahl("StandingStart", 0, 1).map(|x| x == 1),
        vorfall_grenze: zahl("IncidentLimit", 1, 10_000),
        fast_repairs: zahl("FastRepairsLimit", 0, 99).or_else(|| zahl("NumFastRepairs", 0, 99)),
        klassen: zahl("NumCarClasses", 1, 30),
        aktuell: zahl("CurrentSessionNum", 0, 99),
        sitzungen,
    }
}

/// Erster Wert zu `schluessel:` in den Zeilen (einfaches YAML, wie iRacing es schreibt)
pub(crate) fn yaml_wert<'a>(zeilen: impl Iterator<Item = &'a str>, schluessel: &str) -> Option<String> {
    for z in zeilen {
        let t = z.trim_start().trim_start_matches("- ");
        if let Some(rest) = t.strip_prefix(schluessel) {
            if let Some(w) = rest.strip_prefix(':') {
                return sauber(w);
            }
        }
    }
    None
}

/// iRacing-Kundennummer der angemeldeten Person – nur für die Probezeit (einmal je Person, 24.12.). Bewusst nicht Teil von
/// [`Sitzung`]: Die landet in Aufzeichnungen und geteilten Vergleichen. In Teamrennen steht im Fahrerblock, wer gerade
/// fährt; „DriverUserID“ ist immer die Person an diesem PC.
pub fn kundennummer(yaml: &str) -> Option<u32> {
    yaml_wert(yaml.lines(), "DriverUserID").and_then(|w| w.trim().parse().ok()).filter(|n| *n > 0)
}

pub fn sitzung_lesen(yaml: &str) -> Sitzung {
    let strecke = yaml_wert(yaml.lines(), "TrackDisplayName");
    // „TrackLength: 5.79 km“
    let streckenlaenge_m = yaml_wert(yaml.lines(), "TrackLength").and_then(|w| {
        let mut teile = w.split_whitespace();
        let zahl: f64 = teile.next()?.parse().ok()?;
        let faktor = match teile.next() {
            Some("km") | None => 1000.0,
            Some("mi") => 1609.344,
            Some("m") => 1.0,
            _ => return None,
        };
        let m = zahl * faktor;
        (m.is_finite() && m > 100.0 && m < 100_000.0).then_some(m)
    });
    // Fahrzeug: im Fahrerblock mit CarIdx == DriverCarIdx
    let fahrzeug = yaml_wert(yaml.lines(), "DriverCarIdx").and_then(|idx| {
        let mut im_block = false;
        for z in yaml.lines() {
            let t = z.trim_start();
            if let Some(rest) = t.strip_prefix("- CarIdx:") {
                im_block = rest.trim() == idx;
                continue;
            }
            if im_block {
                if let Some(w) = t.strip_prefix("CarScreenName:") {
                    return sauber(w);
                }
            }
        }
        None
    });
    // Art der aktuellen Sitzung: CurrentSessionNum → SessionType im passenden Block
    let sitzungsart = yaml_wert(yaml.lines(), "CurrentSessionNum").and_then(|nr| {
        let mut im_block = false;
        for z in yaml.lines() {
            let t = z.trim_start();
            if let Some(rest) = t.strip_prefix("- SessionNum:") {
                im_block = rest.trim() == nr;
                continue;
            }
            if im_block {
                if let Some(w) = t.strip_prefix("SessionType:") {
                    return sauber(w);
                }
            }
        }
        None
    });
    // Tankgröße: „DriverCarFuelMaxLtr: 120.000 l“ mal „DriverCarMaxFuelPct: 1.000 %“ (Anteil 0…1, Serie kann begrenzen)
    let zahl_vor = |name: &str| yaml_wert(yaml.lines(), name).and_then(|w| w.split_whitespace().next().and_then(|z| z.parse::<f64>().ok()));
    let tank_l = zahl_vor("DriverCarFuelMaxLtr")
        .map(|l| l * zahl_vor("DriverCarMaxFuelPct").filter(|p| *p > 0.0 && *p <= 1.0).unwrap_or(1.0))
        .filter(|l| l.is_finite() && *l > 1.0 && *l < 1000.0);
    let mut fahrer = fahrer_lesen(yaml);
    let ergebnis = ergebnis_vorfaelle(yaml);
    for f in &mut fahrer {
        f.vorfaelle_ergebnis = ergebnis.iter().find(|(i, _)| *i == f.idx).map(|(_, x)| *x);
    }
    // Wunsch 29.11.: offizielle Zahl der Kurven (für Kurvennummern wie auf dem Streckenplan) und die Reifenmischungen
    // des Autos (für „Regenreifen drauf“)
    let kurven_anzahl = yaml_wert(yaml.lines(), "TrackNumTurns").and_then(|w| w.parse::<i32>().ok()).filter(|n| (1..=60).contains(n));
    let reifen_mischungen = mischungen_lesen(yaml);
    // Lackierung und Startnummer des eigenen Autos (Fahrerblock mit CarIdx == DriverCarIdx)
    let ich = yaml_wert(yaml.lines(), "DriverCarIdx").and_then(|w| w.trim().parse::<i32>().ok());
    let eigen = ich.and_then(|i| fahrer.iter().find(|f| f.idx == i));
    let lack = eigen.map(|f| f.lack.clone()).unwrap_or_default();
    let nummer = eigen.map(|f| f.nummer.clone()).unwrap_or_default();
    let auto_pfad = eigen.map(|f| f.auto_pfad.clone()).unwrap_or_default();
    let briefing = briefing_lesen(yaml);
    // 22.12.: Lage der Strecke in der Welt („TrackLatitude: 45.620621 m“ – die Einheit dahinter ist Unsinn, es sind Grad)
    let ort = zahl_vor("TrackLatitude").zip(zahl_vor("TrackLongitude")).filter(|(a, o)| a.abs() <= 90.0 && o.abs() <= 180.0 && (*a != 0.0 || *o != 0.0)).map(|(lat, lon)| Ort {
        lat,
        lon,
        hoehe_m: zahl_vor("TrackAltitude").filter(|h| (-500.0..6000.0).contains(h)),
        nord: zahl_vor("TrackNorthOffset").filter(|n| n.abs() < 6.4),
    });
    let variante = yaml_wert(yaml.lines(), "TrackConfigName").filter(|v| !v.is_empty() && v != "null");
    let gummi = aus_laufender_sitzung(yaml, "SessionTrackRubberState").map(|s| s.chars().take(40).collect());
    Sitzung {
        strecke,
        streckenlaenge_m,
        fahrzeug,
        sitzungsart,
        fahrer,
        tank_l,
        kurven_anzahl,
        reifen_mischungen,
        lack,
        nummer,
        briefing,
        auto_pfad,
        variante,
        ort,
        gummi,
        rundenzeit_typisch: zahl_vor("DriverCarEstLapTime").filter(|x| (5.0..3600.0).contains(x)),
        drehzahl_max: zahl_vor("DriverCarRedLine").filter(|x| (500.0..30_000.0).contains(x)),
        schalt_drehzahl: zahl_vor("DriverCarSLShiftRPM").filter(|x| (500.0..30_000.0).contains(x)),
        simulation: String::new(),
    }
}

/// Reifenmischungen des eigenen Autos („DriverInfo › DriverTires: - TireIndex: 0 / TireCompoundType: "Hard"“), nach Index
fn mischungen_lesen(yaml: &str) -> Vec<String> {
    let mut liste: Vec<(i32, String)> = Vec::new();
    let (mut drin, mut index) = (false, None::<i32>);
    for z in yaml.lines() {
        let t = z.trim_start();
        if t.starts_with("DriverTires:") {
            drin = true;
            continue;
        }
        if !drin {
            continue;
        }
        if let Some(w) = t.strip_prefix("- TireIndex:") {
            index = w.trim().parse::<i32>().ok().filter(|i| (0..10).contains(i));
        } else if let Some(w) = t.strip_prefix("TireCompoundType:") {
            if let (Some(i), Some(name)) = (index, sauber(w)) {
                if liste.len() < 10 {
                    liste.push((i, name.chars().filter(|c| c.is_ascii_alphanumeric() || *c == ' ' || *c == '-').take(24).collect()));
                }
            }
        } else if !t.is_empty() && !t.starts_with('-') && !t.starts_with("TireIndex") {
            break; // nächster Eintrag im DriverInfo-Block
        }
    }
    liste.sort_by_key(|(i, _)| *i);
    liste.into_iter().map(|(_, n)| n).collect()
}

#[cfg(test)]
pub mod testdaten {
    //! Baut einen künstlichen iRacing-Speicherbereich für Tests.
    use super::*;

    pub struct Bau {
        pub vars: Vec<(String, Typ, usize)>, // Name, Typ, Offset in der Zeile
        pub zeilen_laenge: usize,
        pub sitzung: String,
    }

    pub const VAR_START: usize = 112;

    impl Bau {
        pub fn standard() -> Bau {
            let mut vars = Vec::new();
            let mut o = 0;
            for (n, t) in [
                ("SessionTime", Typ::Doppelt),
                ("Lap", Typ::Ganzzahl),
                ("LapDistPct", Typ::Zahl),
                ("LapDist", Typ::Zahl),
                ("Speed", Typ::Zahl),
                ("RPM", Typ::Zahl),
                ("Gear", Typ::Ganzzahl),
                ("Throttle", Typ::Zahl),
                ("Brake", Typ::Zahl),
                ("SteeringWheelAngle", Typ::Zahl),
                ("FuelLevel", Typ::Zahl),
                ("LapCurrentLapTime", Typ::Zahl),
                ("LapLastLapTime", Typ::Zahl),
                ("LapBestLapTime", Typ::Zahl),
                ("IsOnTrack", Typ::Bool),
                ("OnPitRoad", Typ::Bool),
                ("YawNorth", Typ::Zahl),
                ("CarLeftRight", Typ::Ganzzahl),
                ("LatAccel", Typ::Zahl),
                ("LongAccel", Typ::Zahl),
                ("PlayerCarMyIncidentCount", Typ::Ganzzahl),
                ("PlayerTrackSurface", Typ::Ganzzahl),
                ("SessionFlags", Typ::Ganzzahl),
                ("EngineWarnings", Typ::Ganzzahl),
                ("PlayerCarDriverIncidentCount", Typ::Ganzzahl),
                ("PlayerCarTeamIncidentCount", Typ::Ganzzahl),
                ("PlayerIncidents", Typ::Bitfeld),
                ("SessionState", Typ::Ganzzahl),
            ] {
                vars.push((n.to_string(), t, o));
                o += t.groesse();
            }
            Bau { vars, zeilen_laenge: 128, sitzung: String::new() }
        }

        pub fn zeilen_start(&self) -> usize {
            VAR_START + self.vars.len() * VARIABLE_LAENGE
        }
        pub fn sitzung_start(&self) -> usize {
            self.zeilen_start() + 3 * self.zeilen_laenge
        }

        /// Speicherbereich mit 3 Datenzeilen; Zeile `neu` bekommt den höchsten tickCount
        pub fn bauen(&self, neu: usize, werte: &[(&str, f64)]) -> Vec<u8> {
            let groesse = self.sitzung_start() + self.sitzung.len() + 1;
            let mut b = vec![0u8; groesse];
            let setze = |b: &mut Vec<u8>, pos: usize, v: i32| b[pos..pos + 4].copy_from_slice(&v.to_le_bytes());
            setze(&mut b, 0, VERSION);
            setze(&mut b, 4, STATUS_VERBUNDEN);
            setze(&mut b, 8, 60);
            setze(&mut b, 12, 1);
            setze(&mut b, 16, self.sitzung.len() as i32);
            setze(&mut b, 20, self.sitzung_start() as i32);
            setze(&mut b, 24, self.vars.len() as i32);
            setze(&mut b, 28, VAR_START as i32);
            setze(&mut b, 32, 3);
            setze(&mut b, 36, self.zeilen_laenge as i32);
            for i in 0..3 {
                setze(&mut b, 48 + i * 16, if i == neu { 100 } else { 10 + i as i32 });
                setze(&mut b, 52 + i * 16, (self.zeilen_start() + i * self.zeilen_laenge) as i32);
            }
            for (i, (name, typ, offset)) in self.vars.iter().enumerate() {
                let p = VAR_START + i * VARIABLE_LAENGE;
                setze(&mut b, p, typ.nummer());
                setze(&mut b, p + 4, *offset as i32);
                setze(&mut b, p + 8, 1);
                b[p + 16..p + 16 + name.len()].copy_from_slice(name.as_bytes());
            }
            // Werte in alle Zeilen schreiben – die neueste bekommt die echten, die anderen Unsinn
            for zeile in 0..3 {
                let basis = self.zeilen_start() + zeile * self.zeilen_laenge;
                for (name, typ, offset) in &self.vars {
                    let w = if zeile == neu { werte.iter().find(|(n, _)| n == name).map(|x| x.1).unwrap_or(0.0) } else { -999.0 };
                    let p = basis + offset;
                    if offset + typ.groesse() > self.zeilen_laenge {
                        continue; // absichtlich kaputte Testvariable: nichts schreiben
                    }
                    match typ {
                        Typ::Doppelt => b[p..p + 8].copy_from_slice(&w.to_le_bytes()),
                        Typ::Zahl => b[p..p + 4].copy_from_slice(&(w as f32).to_le_bytes()),
                        Typ::Ganzzahl | Typ::Bitfeld => b[p..p + 4].copy_from_slice(&(w as i32).to_le_bytes()),
                        Typ::Bool | Typ::Zeichen => b[p] = if w != 0.0 { 1 } else { 0 },
                    }
                }
            }
            let s = self.sitzung_start();
            b[s..s + self.sitzung.len()].copy_from_slice(self.sitzung.as_bytes());
            b
        }
    }
}

#[cfg(test)]
mod tests {
    use super::testdaten::*;
    use super::*;

    #[test]
    fn kopf_und_variablen_werden_gelesen() {
        let bau = Bau::standard();
        let b = bau.bauen(1, &[("Speed", 50.0)]);
        let k = kopf_lesen(&b).unwrap();
        assert!(k.verbunden());
        assert_eq!(k.anzahl_variablen, 28);
        assert_eq!(k.neueste_zeile(), 1);
        k.pruefen(b.len()).unwrap();
        let vars = variablen_lesen(&b[VAR_START..], 28, bau.zeilen_laenge).unwrap();
        assert_eq!(vars.len(), 28);
        assert_eq!(vars[0].name, "SessionTime");
        assert_eq!(vars[0].typ, Typ::Doppelt);
    }

    #[test]
    fn probe_liest_die_neueste_zeile_mit_allen_typen() {
        let bau = Bau::standard();
        let b = bau.bauen(2, &[
            ("SessionTime", 1234.5),
            ("Lap", 7.0),
            ("LapDistPct", 0.25),
            ("Speed", 61.5),
            ("Gear", 4.0),
            ("Throttle", 1.0),
            ("FuelLevel", 42.25),
            ("IsOnTrack", 1.0),
            ("OnPitRoad", 0.0),
            ("YawNorth", 1.5),
            ("CarLeftRight", 2.0),
        ]);
        let k = kopf_lesen(&b).unwrap();
        let vars = variablen_lesen(&b[VAR_START..], 28, bau.zeilen_laenge).unwrap();
        let karte = Karte::aus(&vars);
        assert_eq!(karte.vorhanden(), 28);
        let i = k.neueste_zeile();
        let o = k.puffer[i].offset as usize;
        let p = karte.probe(&b[o..o + bau.zeilen_laenge], k.puffer[i].tick);
        assert_eq!(p.zeit, Some(1234.5));
        assert_eq!(p.runde, Some(7));
        assert_eq!(p.anteil, Some(0.25));
        assert_eq!(p.tempo, Some(61.5));
        assert_eq!(p.gang, Some(4));
        assert_eq!(p.sprit, Some(42.25));
        assert_eq!(p.auf_strecke, Some(true));
        assert_eq!(p.in_box, Some(false));
        assert_eq!(p.richtung, Some(1.5));
        assert_eq!(p.seite, Some(2), "Spotter: Auto links");
        assert_eq!(p.tick, 100);
        assert_eq!(p.vorfaelle, Some(0), "nicht gesetzt = 0 in der Zeile");
    }

    #[test]
    fn crash_und_schaden_werte() {
        let bau = Bau::standard();
        let b = bau.bauen(0, &[
            ("LatAccel", -12.5),
            ("LongAccel", -95.0),
            ("PlayerCarMyIncidentCount", 4.0),
            ("PlayerTrackSurface", 0.0),
            ("SessionFlags", 1_048_576.0 + 4.0),
            ("EngineWarnings", 1.0 + 4.0 + 16.0),
        ]);
        let k = kopf_lesen(&b).unwrap();
        let vars = variablen_lesen(&b[VAR_START..], 28, bau.zeilen_laenge).unwrap();
        let karte = Karte::aus(&vars);
        let o = k.puffer[0].offset as usize;
        let p = karte.probe(&b[o..o + bau.zeilen_laenge], 1);
        assert_eq!(p.quer_beschl, Some(-12.5));
        assert_eq!(p.laengs_beschl, Some(-95.0));
        assert_eq!(p.vorfaelle, Some(4));
        // höchster der drei Zähler (eigener, Fahrer, Team)
        let b2 = bau.bauen(0, &[("PlayerCarMyIncidentCount", 0.0), ("PlayerCarDriverIncidentCount", 6.0), ("PlayerCarTeamIncidentCount", 2.0)]);
        let o2 = kopf_lesen(&b2).unwrap().puffer[0].offset as usize;
        assert_eq!(karte.probe(&b2[o2..o2 + bau.zeilen_laenge], 1).vorfaelle, Some(6));
        // letzter Vorfall: Kontakt mit Auto (8), 4 X (0x0400); Rennende (5 = karierte Flagge)
        let b3 = bau.bauen(0, &[("PlayerIncidents", (0x0400 | 0x0008) as f64), ("SessionState", 5.0)]);
        let o3 = kopf_lesen(&b3).unwrap().puffer[0].offset as usize;
        let p3 = karte.probe(&b3[o3..o3 + bau.zeilen_laenge], 1);
        assert_eq!(p3.vorfall_log, Some(0x0408));
        assert_eq!(p3.sitzung_status, Some(5));
        assert_eq!(p3.fahrhoehe, vec![None, None, None, None], "nicht geliefert = leer");
        assert_eq!(p.lage, Some(0), "neben der Strecke");
        assert_eq!(p.flaggen.map(|f| f & 0x0010_0000 != 0), Some(true), "Fleischball");
        assert_eq!(p.motor_warnung, Some(21));
    }

    #[test]
    fn spotter_nur_bekannte_werte() {
        let bau = Bau::standard();
        let vars = variablen_lesen(&bau.bauen(0, &[])[VAR_START..], 28, bau.zeilen_laenge).unwrap();
        let karte = Karte::aus(&vars);
        for (roh, erwartet) in [(0.0, Some(0)), (1.0, Some(1)), (6.0, Some(6)), (7.0, None), (-3.0, None), (99999.0, None)] {
            let b = bau.bauen(0, &[("CarLeftRight", roh)]);
            let k = kopf_lesen(&b).unwrap();
            let o = k.puffer[0].offset as usize;
            assert_eq!(karte.probe(&b[o..o + bau.zeilen_laenge], 1).seite, erwartet, "Rohwert {roh}");
        }
    }

    #[test]
    fn fehlende_variablen_bleiben_leer() {
        let mut bau = Bau::standard();
        bau.vars.retain(|(n, _, _)| n != "FuelLevel" && n != "RPM");
        let b = bau.bauen(0, &[("Speed", 10.0)]);
        let vars = variablen_lesen(&b[VAR_START..], bau.vars.len(), bau.zeilen_laenge).unwrap();
        let karte = Karte::aus(&vars);
        let k = kopf_lesen(&b).unwrap();
        let o = k.puffer[0].offset as usize;
        let p = karte.probe(&b[o..o + bau.zeilen_laenge], 1);
        assert_eq!(p.sprit, None);
        assert_eq!(p.drehzahl, None);
        assert_eq!(p.tempo, Some(10.0));
    }

    #[test]
    fn unendliche_und_nan_werte_werden_verworfen() {
        let bau = Bau::standard();
        let b = bau.bauen(0, &[("Speed", f64::NAN), ("SessionTime", f64::INFINITY)]);
        let vars = variablen_lesen(&b[VAR_START..], 28, bau.zeilen_laenge).unwrap();
        let k = kopf_lesen(&b).unwrap();
        let o = k.puffer[0].offset as usize;
        let p = Karte::aus(&vars).probe(&b[o..o + bau.zeilen_laenge], 1);
        assert_eq!(p.tempo, None);
        assert_eq!(p.zeit, None);
    }

    fn mit(b: &[u8], pos: usize, v: i32) -> Vec<u8> {
        let mut c = b.to_vec();
        c[pos..pos + 4].copy_from_slice(&v.to_le_bytes());
        c
    }

    #[test]
    fn kaputte_koepfe_werden_abgelehnt() {
        let mut bau = Bau::standard();
        bau.sitzung = "TrackDisplayName: Spa\n".into();
        let b = bau.bauen(0, &[]);
        let g = b.len();
        assert_eq!(kopf_lesen(&b[..50]).unwrap_err(), Fehler::ZuKurz);
        assert_eq!(kopf_lesen(&mit(&b, 0, 1)).unwrap().pruefen(g).unwrap_err(), Fehler::Version(1));
        // Variablen außerhalb des Bereichs, negative Werte, riesige Zahlen
        for (pos, wert) in [(24, -1), (24, 0), (24, 100_000), (28, -5), (28, g as i32), (32, 0), (32, 9), (36, 0), (36, -1), (36, 1 << 30), (52, -1), (52, g as i32 - 10), (16, -1), (16, 1 << 30), (20, g as i32)] {
            let k = kopf_lesen(&mit(&b, pos, wert)).unwrap();
            assert!(k.pruefen(g).is_err(), "Position {pos} mit {wert} hätte abgelehnt werden müssen");
        }
        // Überlauf bei Position + Länge
        let k = kopf_lesen(&mit(&mit(&b, 20, i32::MAX), 16, 100)).unwrap();
        assert!(k.pruefen(g).is_err());
    }

    #[test]
    fn variablen_ausserhalb_der_zeile_werden_uebersprungen() {
        let mut bau = Bau::standard();
        bau.vars.push(("Boese".into(), Typ::Doppelt, 125)); // 125 + 8 > 128
        let b = bau.bauen(0, &[]);
        let mut b2 = b.clone();
        // unbekannter Typ bei Variable 0
        b2[VAR_START..VAR_START + 4].copy_from_slice(&9i32.to_le_bytes());
        let vars = variablen_lesen(&b2[VAR_START..], bau.vars.len(), bau.zeilen_laenge).unwrap();
        assert!(vars.iter().all(|v| v.name != "Boese" && v.name != "SessionTime"));
        assert_eq!(vars.len(), bau.vars.len() - 2);
        // zu wenig Bytes für die angegebene Anzahl
        assert!(variablen_lesen(&b[VAR_START..VAR_START + 100], 2, 128).is_err());
    }

    #[test]
    fn variablennamen_ohne_steuerzeichen() {
        let mut feld = [0u8; 32];
        feld[..6].copy_from_slice(b"Sp\x07e<d");
        assert_eq!(feld_text(&feld), "Spe<d");
    }

    #[test]
    fn sitzungsinfo_strecke_fahrzeug_art() {
        let yaml = "---\nWeekendInfo:\n TrackName: spa\n TrackDisplayName: Circuit de Spa-Francorchamps\n TrackLength: 6.93 km\nSessionInfo:\n CurrentSessionNum: 1\n Sessions:\n - SessionNum: 0\n   SessionType: Practice\n - SessionNum: 1\n   SessionType: Race\nDriverInfo:\n DriverCarIdx: 2\n Drivers:\n - CarIdx: 0\n   CarScreenName: Pace Car\n - CarIdx: 2\n   CarScreenName: \"Porsche 911 GT3 R\"\n";
        let s = sitzung_lesen(yaml);
        // X aus der Ergebnisliste der laufenden Sitzung (nur SessionNum = CurrentSessionNum)
        let erg = "SessionInfo:\n CurrentSessionNum: 1\n Sessions:\n - SessionNum: 0\n   ResultsPositions:\n   - Position: 1\n     CarIdx: 2\n     Incidents: 9\n - SessionNum: 1\n   ResultsPositions:\n   - Position: 1\n     CarIdx: 2\n     Incidents: 4\n   - Position: 2\n     CarIdx: 5\n     Incidents: 0\nDriverInfo:\n Drivers:\n - CarIdx: 2\n   UserName: Ich\n   CarClassID: 77\n";
        assert_eq!(ergebnis_vorfaelle(erg), vec![(2, 4), (5, 0)]);
        let se = sitzung_lesen(erg);
        assert_eq!((se.fahrer[0].vorfaelle_ergebnis, se.fahrer[0].klasse), (Some(4), Some(77)));
        assert_eq!(sitzung_lesen("DriverCarFuelMaxLtr: 120.000 l\nDriverCarMaxFuelPct: 0.500 %\n").tank_l, Some(60.0));
        assert_eq!(sitzung_lesen("DriverCarFuelMaxLtr: 0.5 l\n").tank_l, None);
        // Wunsch 29.11.: offizielle Kurvenzahl und Reifenmischungen des Autos
        let reifen = "WeekendInfo:\n TrackNumTurns: 14\nDriverInfo:\n DriverCarIdx: 0\n DriverTires:\n - TireIndex: 1\n   TireCompoundType: \"Wet\"\n - TireIndex: 0\n   TireCompoundType: \"Hard\"\n DriverPitTrkPct: 0.5\n";
        let sr = sitzung_lesen(reifen);
        assert_eq!(sr.kurven_anzahl, Some(14));
        assert_eq!(sr.reifen_mischungen, vec!["Hard".to_string(), "Wet".to_string()]);
        assert_eq!(sitzung_lesen("TrackNumTurns: 999\n").kurven_anzahl, None);
        assert_eq!(s.strecke.as_deref(), Some("Circuit de Spa-Francorchamps"));
        assert_eq!(s.streckenlaenge_m, Some(6930.0));
        assert_eq!(s.fahrzeug.as_deref(), Some("Porsche 911 GT3 R"));
        assert_eq!(s.sitzungsart.as_deref(), Some("Race"));
    }

    #[test]
    fn kundennummer_der_person_am_pc() {
        let yaml = "DriverInfo:\n DriverCarIdx: 2\n DriverUserID: 654321\n Drivers:\n - CarIdx: 2\n   UserName: Teamkollege\n   UserID: 111111\n";
        assert_eq!(kundennummer(yaml), Some(654_321));
        for unsinn in ["", "DriverUserID: 0\n", "DriverUserID: -5\n", "DriverUserID: 99999999999\n", "DriverUserID: 12a\n", "UserID: 7\n"] {
            assert_eq!(kundennummer(unsinn), None, "{unsinn}");
        }
        assert!(!format!("{:?}", sitzung_lesen(yaml)).contains("654321"), "nie in Aufzeichnungen");
    }

    #[test]
    fn sitzungsinfo_mit_unsinn() {
        let s = sitzung_lesen("TrackLength: -3 km\nTrackDisplayName: \u{0007}\nDriverCarIdx: 9\n");
        assert_eq!(s.streckenlaenge_m, None);
        assert_eq!(s.strecke, None);
        assert_eq!(s.fahrzeug, None);
        let lang = format!("TrackDisplayName: {}\n", "x".repeat(500));
        assert_eq!(sitzung_lesen(&lang).strecke.map(|t| t.len()), Some(80));
        assert_eq!(sitzung_lesen("TrackLength: 3.2 mi").streckenlaenge_m.map(|m| m.round()), Some(5150.0));
    }

    #[test]
    fn feld_aller_autos() {
        let v = |name: &str, typ: Typ, offset: usize, anzahl: usize| Variable { name: name.into(), typ, offset, anzahl };
        let vars = vec![
            v("SessionTime", Typ::Doppelt, 0, 1),
            v("PlayerCarIdx", Typ::Ganzzahl, 8, 1),
            v("CarIdxLapDistPct", Typ::Zahl, 12, 64),
            v("CarIdxLap", Typ::Ganzzahl, 12 + 256, 64),
            v("CarIdxPosition", Typ::Ganzzahl, 12 + 512, 64),
            v("CarIdxLastLapTime", Typ::Zahl, 12 + 768, 64),
        ];
        let mut z = vec![0u8; 12 + 1024];
        z[780 + 3 * 4..780 + 4 * 4].copy_from_slice(&87.25f32.to_le_bytes());
        z[0..8].copy_from_slice(&100.5f64.to_le_bytes());
        z[8..12].copy_from_slice(&3i32.to_le_bytes());
        z[12 + 3 * 4..12 + 4 * 4].copy_from_slice(&0.25f32.to_le_bytes());
        z[12 + 5 * 4..12 + 6 * 4].copy_from_slice(&(-1.0f32).to_le_bytes());
        z[268 + 3 * 4..268 + 4 * 4].copy_from_slice(&7i32.to_le_bytes());
        z[524 + 3 * 4..524 + 4 * 4].copy_from_slice(&2i32.to_le_bytes());
        let f = Karte::aus(&vars).feld(&z).unwrap();
        assert_eq!(f.zeit, Some(100.5));
        assert_eq!(f.ich, Some(3));
        assert_eq!(f.anteil.len(), 64);
        assert_eq!(f.anteil[3], Some(0.25));
        assert_eq!(f.anteil[5], Some(-1.0));
        assert_eq!(f.runde[3], Some(7.0));
        assert_eq!(f.platz[3], Some(2.0));
        assert!(f.in_box.is_empty(), "fehlende Variable bleibt leer");
        assert_eq!(f.letzte[3], Some(87.25), "letzte Rundenzeit je Auto");
        assert!(f.beste.is_empty());
        // ohne Streckenanteile je Auto kein Feld
        assert!(Karte::aus(&vars[..2]).feld(&z).is_none());
        // zu kurze Zeile: kein Absturz, Werte leer
        let kurz = Karte::aus(&vars).feld(&z[..40]).unwrap();
        assert_eq!(kurz.anteil[20], None);
    }

    #[test]
    fn fahrerliste_ohne_pace_car_und_zuschauer() {
        let yaml = "DriverInfo:\n DriverCarIdx: 1\n Drivers:\n - CarIdx: 0\n   UserName: Pace Car\n   CarNumber: \"0\"\n   CarIsPaceCar: 1\n - CarIdx: 1\n   UserName: Anna Beispiel\n   CarNumber: \"27\"\n   CarScreenName: BMW M4 GT3\n   IRating: 2345\n   LicString: A 4.99\n   CurDriverIncidentCount: 3\n   CarIsPaceCar: 0\n   IsSpectator: 0\n - CarIdx: 2\n   UserName: <script>alert(1)</script>\u{0007}Böse\n   CarNumber: \"7<b>\"\n - CarIdx: 3\n   UserName: Zuschauer Zoe\n   IsSpectator: 1\n - CarIdx: 999\n   UserName: Zu Hoch\nSplitTimeInfo:\n Sectors:\n - CarIdx: 5\n";
        let f = fahrer_lesen(yaml);
        assert_eq!(f.len(), 2, "{f:?}");
        assert_eq!(f[0], FahrerInfo { idx: 1, name: "Anna Beispiel".into(), nummer: "27".into(), fahrzeug: "BMW M4 GT3".into(), irating: Some(2345), lizenz: "A 4.99".into(), vorfaelle: Some(3), klasse: None, vorfaelle_ergebnis: None, lack: String::new(), ..Default::default() });
        assert_eq!(f[1].idx, 2);
        assert!(!f[1].name.contains('\u{7}'));
        assert_eq!(f[1].nummer, "7b");
        let lang = format!("Drivers:\n - CarIdx: 4\n   UserName: {}\n", "x".repeat(300));
        assert_eq!(fahrer_lesen(&lang)[0].name.len(), 40);
    }

    #[test]
    fn lackierung_aus_der_sitzung() {
        assert_eq!(lack_pruefen("22,FF0000,ffffff,000000"), "22,ff0000,ffffff,000000");
        assert_eq!(lack_pruefen(" 3,0a0a0a,ffffff,e60000,111111,222222"), "3,0a0a0a,ffffff,e60000,111111");
        assert_eq!(lack_pruefen("\"5,ff0000\""), "5,ff0000");
        assert_eq!(lack_pruefen("1,ff00zz,ffffff"), "", "ungültige erste Farbe");
        assert_eq!(lack_pruefen("<script>,ff0000"), "");
        assert_eq!(lack_pruefen("1234,ff0000"), "");
        assert_eq!(lack_pruefen("7"), "");
        let yaml = "DriverInfo:\n DriverCarIdx: 3\n Drivers:\n - CarIdx: 3\n   UserName: Ich\n   CarNumber: \"42\"\n   CarDesignStr: 12,1e90ff,ffffff,ff4500\n - CarIdx: 5\n   UserName: Anna\n   CarDesignStr: <img>\n";
        let s = sitzung_lesen(yaml);
        assert_eq!((s.lack.as_str(), s.nummer.as_str()), ("12,1e90ff,ffffff,ff4500", "42"));
        assert_eq!(s.fahrer[1].lack, "");
    }

    #[test]
    fn latin1_wird_umgewandelt() {
        assert_eq!(latin1(&[0x4e, 0xfc, 0x72, 0x62, 0, 0x41]), "Nürb");
    }

    #[test]
    fn utf8_und_latin1_werden_beide_gelesen() {
        // iRacing seit Dezember 2026: UTF-8; ältere Stände: Latin-1
        assert_eq!(text_lesen("Lédenon Nürburgring 日本\0Rest".as_bytes()), "Lédenon Nürburgring 日本");
        assert_eq!(text_lesen(&[0x4e, 0xfc, 0x72, 0x62, 0, 0x41]), "Nürb");
        // mitten im Zeichen abgeschnitten: der gültige Anfang zählt
        assert_eq!(text_lesen(&"Nür".as_bytes()[..2]), "N");
        assert_eq!(text_lesen(&[]), "");
    }

    #[test]
    fn geschuetzte_yaml_texte() {
        let s = sitzung_lesen("TrackDisplayName: \"Circuit de L\\u00e9denon \\\"Nord\\\"\"\nTrackLength: \"3.15 km\"\nDriverCarIdx: 70\nDrivers:\n - CarIdx: 70\n   UserName: 'Pat O''Hara'\n   CarNumber: \"07\"\n   CarDesignStr: \"3,ff0000,ffffff\"\n   CarScreenName: \"Audi R8\"\n");
        assert_eq!(s.strecke.as_deref(), Some("Circuit de Lédenon \"Nord\""));
        assert_eq!(s.streckenlaenge_m, Some(3150.0));
        assert_eq!(s.fahrer[0].name, "Pat O'Hara", "Auto 70 (über 64) zählt mit");
        assert_eq!((s.lack.as_str(), s.nummer.as_str(), s.fahrzeug.as_deref()), ("3,ff0000,ffffff", "07", Some("Audi R8")));
        assert_eq!(yaml_text("\"a\\nb\\"), "\"a\\nb\\".trim_matches('"'));
        assert_eq!(yaml_text("\"\\u00zz!\""), "!", "kaputte Zeichen fallen weg");
        assert_eq!(yaml_text("\""), "");
        assert_eq!(yaml_text("'"), "'");
    }

    #[test]
    fn briefing_aus_der_sitzungsinfo() {
        let y = "WeekendInfo:\n TrackCity: Lédenon\n TrackCountry: France\n TrackPitSpeedLimit: 60.00 kph\n NumCarClasses: 1\n WeekendOptions:\n  StandingStart: 0\n  IncidentLimit: 17\n  FastRepairsLimit: 1\nSessionInfo:\n CurrentSessionNum: 1\n Sessions:\n - SessionNum: 0\n   SessionLaps: unlimited\n   SessionTime: 480.0000 sec\n   SessionType: Practice\n - SessionNum: 1\n   SessionLaps: 25\n   SessionTime: 2700.0000 sec\n   SessionType: Race\nDriverInfo:\n SessionLaps: 9\n";
        let b = sitzung_lesen(y).briefing;
        assert_eq!((b.ort.as_deref(), b.land.as_deref(), b.box_tempo_kmh), (Some("Lédenon"), Some("France"), Some(60.0)));
        assert_eq!((b.stehend, b.vorfall_grenze, b.fast_repairs, b.klassen, b.aktuell), (Some(false), Some(17), Some(1), Some(1), Some(1)));
        assert_eq!(b.sitzungen.len(), 2);
        assert_eq!(b.sitzungen[0], SitzungsTeil { nr: 0, art: "Practice".into(), runden: None, sekunden: Some(480.0) });
        assert_eq!(b.sitzungen[1], SitzungsTeil { nr: 1, art: "Race".into(), runden: Some(25), sekunden: Some(2700.0) });
        assert_eq!(sitzung_lesen("IncidentLimit: unlimited\nTrackPitSpeedLimit: 45.00 mph\n").briefing.vorfall_grenze, None);
        assert_eq!(sitzung_lesen("TrackPitSpeedLimit: 45.00 mph\n").briefing.box_tempo_kmh.map(|v| v.round()), Some(72.0));
        assert_eq!(sitzung_lesen("").briefing, Briefing::default());
    }

    #[test]
    fn bewegung_und_zustand_des_autos() {
        let v = |name: &str, offset: usize| Variable { name: name.into(), typ: Typ::Zahl, offset, anzahl: 1 };
        let vars = vec![
            Variable { name: "CarIdxLapDistPct".into(), typ: Typ::Zahl, offset: 64, anzahl: 72 },
            v("VelocityX", 0), v("VelocityY", 4), v("VelocityZ", 8), v("Pitch", 12),
            v("dcBrakeBias", 16), v("WaterTemp", 20), v("LFwearL", 24), v("LFwearM", 28), v("LFwearR", 32), v("RRtempCL", 36), v("RRtempCR", 40), v("dcABS", 44),
        ];
        let mut z = vec![0u8; 64 + 72 * 4];
        for (o, x) in [(0, 50.0f32), (4, -1.5), (8, 0.25), (12, -0.02), (16, 54.5), (20, 88.0), (24, 0.93), (28, 0.9), (32, 0.95), (36, 80.0), (40, 90.0), (44, 900.0)] {
            z[o..o + 4].copy_from_slice(&x.to_le_bytes());
        }
        let k = Karte::aus(&vars);
        let p = k.probe(&z, 1);
        assert_eq!((p.tempo_laengs, p.tempo_links, p.tempo_hoch), (Some(50.0), Some(-1.5), Some(0.25)));
        assert!((p.neigung.unwrap() + 0.02).abs() < 1e-6);
        let f = k.feld(&z).unwrap();
        assert_eq!(f.anteil.len(), 72, "mehr als 64 Autos");
        assert_eq!((f.zustand.bremsbalance, f.zustand.wasser_temp, f.zustand.abs), (Some(54.5), Some(88.0), None));
        assert!((f.zustand.reifen_rest[0].unwrap() - 0.9).abs() < 1e-6, "schlechteste Messstelle");
        assert_eq!(f.zustand.reifen_temp, vec![None, None, None, Some(85.0)]);
        assert_eq!(f.zustand.reifen_rest[1], None);
    }

    #[test]
    fn mehr_daten_fuer_strecke_renningenieur_und_stintplaner() {
        let v = |name: &str, typ: Typ, offset: usize, anzahl: usize| Variable { name: name.into(), typ, offset, anzahl };
        let z4 = |name: &str, offset: usize| v(name, Typ::Zahl, offset, 1);
        let vars = vec![
            z4("Roll", 0), z4("YawRate", 4), z4("TireLF_RumblePitch", 8), z4("TireRF_RumblePitch", 12), z4("TireLR_RumblePitch", 16), z4("TireRR_RumblePitch", 20),
            z4("HandBrakeRaw", 24), z4("OilPress", 28), z4("LFcoldPressure", 32), z4("LapDeltaToBestLap", 36), v("LapDeltaToBestLap_OK", Typ::Bool, 40, 1),
            z4("LapDeltaToSessionBestLap", 44), v("LapDeltaToSessionBestLap_OK", Typ::Bool, 41, 1), v("IsDiskLoggingEnabled", Typ::Bool, 42, 1),
            z4("dcAntiRollFront", 48), v("dcStarter", Typ::Bool, 43, 1), z4("dcx", 48), z4("SolarAltitude", 52),
            v("CarIdxLapDistPct", Typ::Zahl, 56, 2), v("CarIdxEstTime", Typ::Zahl, 64, 2), v("CarIdxGear", Typ::Ganzzahl, 72, 2),
        ];
        let mut z = vec![0u8; 80];
        for (o, x) in [(0, -0.05f32), (4, 0.4), (8, 0.0), (12, 210.0), (16, 0.0), (20, 190.0), (24, 0.5), (28, 5.5), (32, 172.0), (36, 0.321), (44, 0.9), (48, 3.0), (52, 0.8), (56, 0.5), (60, 0.6), (64, 41.5), (68, 43.0)] {
            z[o..o + 4].copy_from_slice(&x.to_le_bytes());
        }
        z[40] = 1; // Abstand zur Bestzeit gültig, der zur Sitzung nicht
        z[42] = 1;
        z[72..76].copy_from_slice(&4i32.to_le_bytes());
        z[76..80].copy_from_slice(&(-1i32).to_le_bytes());
        let k = Karte::aus(&vars);
        let p = k.probe(&z, 1);
        assert!((p.wanken.unwrap() + 0.05).abs() < 1e-6 && (p.drehrate.unwrap() - 0.4).abs() < 1e-6);
        assert_eq!(p.randstein_raeder, Some(2 + 8), "beide rechten Räder auf dem Randstein");
        assert_eq!((p.handbremse, p.kupplung, p.abs_greift), (Some(0.5), None, None));
        assert!((p.sonne_hoehe.unwrap() - 0.8).abs() < 1e-6);
        let f = k.feld(&z).unwrap();
        assert_eq!((f.schaetz_zeit[1], f.gang[0], f.gang[1]), (Some(43.0), Some(4.0), Some(-1.0)));
        assert!(f.rueckstand.is_empty());
        let a = &f.zustand;
        assert_eq!((a.oel_druck, a.reifen_druck[0], a.reifen_druck[1]), (Some(5.5), Some(172.0), None));
        assert!((a.delta_beste.unwrap() - 0.321).abs() < 1e-6 && a.delta_sitzung.is_none(), "nur gültige Abstände");
        assert_eq!((a.aufzeichnung_an, a.aufzeichnung_laeuft), (Some(true), None));
        assert_eq!(a.einstellungen, vec![("dcAntiRollFront".to_string(), 3.0)], "ohne Schalter und ohne fremde Namen");
        // liefert iRacing das Rumpeln nicht, bleibt es leer statt „kein Randstein“
        assert_eq!(Karte::aus(&vars[..2]).probe(&z, 1).randstein_raeder, None);
        assert!(p.daempfer_weg.is_empty() && p.daempfer_tempo.is_empty(), "keine Dämpferwerte: leer");
    }

    #[test]
    fn daempfer_weg_und_geschwindigkeit() {
        let mut bau = Bau::standard();
        let ab = bau.vars.iter().map(|(_, t, o)| o + t.groesse()).max().unwrap();
        for (i, n) in ["LFshockDefl", "RFshockDefl", "LRshockDefl", "LFshockVel", "RRshockVel"].iter().enumerate() {
            bau.vars.push((n.to_string(), Typ::Zahl, ab + i * 4));
        }
        bau.zeilen_laenge = ab + 5 * 4;
        let b = bau.bauen(0, &[("LFshockDefl", 0.0212345), ("RFshockDefl", 0.018), ("LRshockDefl", 7.5), ("LFshockVel", -0.0456), ("RRshockVel", 0.2)]);
        let vars = variablen_lesen(&b[VAR_START..], bau.vars.len(), bau.zeilen_laenge).unwrap();
        let o = kopf_lesen(&b).unwrap().puffer[0].offset as usize;
        let p = Karte::aus(&vars).probe(&b[o..o + bau.zeilen_laenge], 1);
        assert_eq!(p.daempfer_weg, vec![Some(0.02123), Some(0.018), None, None], "Unsinn und Fehlendes bleiben leer");
        assert_eq!(p.daempfer_tempo, vec![Some(-0.0456), None, None, Some(0.2)]);
    }

    #[test]
    fn strecke_klasse_und_gummi_aus_der_sitzungsinfo() {
        let yaml = "WeekendInfo:\n TrackDisplayName: Monza\n TrackConfigName: Grand Prix\n TrackAltitude: 187.32 m\n TrackLatitude: 45.620621 m\n TrackLongitude: 9.281124 m\n TrackNorthOffset: 1.5345 rad\nSessionInfo:\n CurrentSessionNum: 1\n Sessions:\n - SessionNum: 0\n   SessionTrackRubberState: clean\n - SessionNum: 1\n   SessionType: Race\n   SessionTrackRubberState: moderately high usage\nDriverInfo:\n DriverCarIdx: 2\n DriverCarRedLine: 8000.000\n DriverCarSLShiftRPM: 7600.000\n DriverCarEstLapTime: 107.9\n Drivers:\n - CarIdx: 2\n   UserName: Ich\n   CarPath: ferrari296gt3\n   CarClassID: 2708\n   CarClassShortName: GT3 Class\n   CarClassEstLapTime: 108.2\n - CarIdx: 3\n   UserName: Anna\n   CarPath: mercedes\\w13<b>\n";
        let s = sitzung_lesen(yaml);
        assert_eq!(s.ort, Some(Ort { lat: 45.620621, lon: 9.281124, hoehe_m: Some(187.32), nord: Some(1.5345) }));
        assert_eq!((s.variante.as_deref(), s.gummi.as_deref(), s.auto_pfad.as_str()), (Some("Grand Prix"), Some("moderately high usage"), "ferrari296gt3"));
        assert_eq!((s.rundenzeit_typisch, s.drehzahl_max, s.schalt_drehzahl), (Some(107.9), Some(8000.0), Some(7600.0)));
        assert_eq!((s.fahrer[0].klasse_name.as_str(), s.fahrer[0].klasse_zeit), ("GT3 Class", Some(108.2)));
        assert_eq!(s.fahrer[1].auto_pfad, "mercedes w13b");
        let leer = sitzung_lesen("WeekendInfo:\n TrackLatitude: 999 m\n TrackLongitude: 5 m\n");
        assert!(leer.ort.is_none() && leer.gummi.is_none() && leer.variante.is_none());
    }
}
