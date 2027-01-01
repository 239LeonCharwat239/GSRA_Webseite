// Datenformen zwischen Rust (gsra-telemetrie) und Oberfläche – Namen wie in Rust (camelCase)

/** Ein Messpunkt. Einheiten: Sekunden, Meter, m/s, U/min, Liter; Pedale 0…1; Lenkung im Bogenmaß */
export type Probe = {
  tick: number;
  zeit: number | null;
  runde: number | null;
  anteil: number | null;
  meter: number | null;
  tempo: number | null;
  drehzahl: number | null;
  gang: number | null;
  gas: number | null;
  bremse: number | null;
  lenkung: number | null;
  sprit: number | null;
  rundenzeit: number | null;
  letzteRunde: number | null;
  besteRunde: number | null;
  aufStrecke: boolean | null;
  inBox: boolean | null;
  /** Fahrtrichtung zur Nordrichtung (Bogenmaß, im Uhrzeigersinn) – daraus entsteht die Streckenkarte */
  richtung: number | null;
  /** Spotter (iRacing CarLeftRight): 0 aus, 1 frei, 2 links, 3 rechts, 4 beidseitig, 5 zwei links, 6 zwei rechts */
  seite?: number | null;
  /** Schaden: anstehende Pflicht- bzw. optionale Reparatur in Sekunden (0 = keine) */
  reparatur?: number | null;
  reparaturOptional?: number | null;
  /** Beschleunigung quer / längs in m/s² (Crash-Erkennung) */
  querBeschl?: number | null;
  laengsBeschl?: number | null;
  /** eigene Vorfallpunkte der Sitzung */
  vorfaelle?: number | null;
  /** Lage: -1 nicht im Auto, 0 neben der Strecke, 1 Box-Platz, 2 Boxeneinfahrt, 3 Strecke */
  lage?: number | null;
  /** Flaggen (Bitfeld; 0x100000 = Fleischball) */
  flaggen?: number | null;
  /** Motor-Warnungen (Bitfeld: 1 Wasser, 2 Benzindruck, 4 Öldruck, 8 abgewürgt, 0x40 Öltemperatur) */
  motorWarnung?: number | null;
  /** In der Box eingestellt (Bitfeld: 1/2/4/8 Reifen VL/VR/HL/HR, 0x10 tanken, 0x20 Scheibe, 0x40 Fast Repair) */
  boxHaken?: number | null;
  /** eingestellte Spritmenge in Litern */
  boxSprit?: number | null;
  /** noch verfügbare Fast Repairs */
  fastRepairFrei?: number | null;
  /** Restzeit (s) und Restrunden der Sitzung – fehlen bei unbegrenzt */
  restZeit?: number | null;
  restRunden?: number | null;
  /** letzter Vorfall: unteres Byte Art (1 Kontrolle verloren, 2 neben der Strecke, 4/5 Wand, 7/8 Auto), oberes Byte X-Stufe */
  vorfallLog?: number | null;
  /** Sitzung: 4 Rennen läuft, 5 karierte Flagge, 6 Auslaufrunde */
  sitzungStatus?: number | null;
  /** Fahrhöhe je Ecke in Metern (VL, VR, HL, HR) */
  fahrhoehe?: Array<number | null>;
  /** Wetter (Wunsch 29.11.): Luft- und Streckentemperatur °C, Wind m/s und Richtung (Bogenmaß, woher), Luftfeuchte und
   *  Regen (Anteil 0…1, manche Versionen Prozent), Himmel 0 klar … 3 bedeckt, Nässe 1 trocken … 7 extrem nass */
  luftTemp?: number | null;
  streckeTemp?: number | null;
  wind?: number | null;
  windRichtung?: number | null;
  feuchte?: number | null;
  regen?: number | null;
  himmel?: number | null;
  naesse?: number | null;
  nassErklaert?: boolean | null;
  /** Reifenmischung jetzt / für den nächsten Stopp (Index wie Sitzung.reifenMischungen) */
  reifenMischung?: number | null;
  boxMischung?: number | null;
  /** Kennung der Sitzung (SessionUniqueID) – neue Sitzung = neue Kennung */
  sitzungId?: number | null;
  /** Untergrund unter dem Auto (PlayerTrackSurfaceMaterial): 1–10 Asphalt/Beton, 11–14 Randstein, 15–27 Gras, Kies … */
  untergrund?: number | null;
  /** Tempo in den Achsen des Autos (m/s): längs, links, hoch – und Neigung längs (Bogenmaß); siehe bewegung.ts */
  tempoLaengs?: number | null;
  tempoLinks?: number | null;
  tempoHoch?: number | null;
  neigung?: number | null;
  /** Neigung quer (Bogenmaß) und Drehrate (rad/s) – Vorzeichen siehe querneigung.ts */
  wanken?: number | null;
  drehrate?: number | null;
  /** Räder auf dem Randstein (Bitfeld: 1 VL, 2 VR, 4 HL, 8 HR) */
  randsteinRaeder?: number | null;
  /** Kupplung (1 = geschlossen), Handbremse 0…1, ABS greift ein, Kraft an der Lenksäule (Nm), Beschleunigung hoch (m/s²) */
  kupplung?: number | null;
  handbremse?: number | null;
  absGreift?: boolean | null;
  lenkMoment?: number | null;
  hochBeschl?: number | null;
  /** Stand der Sonne in der Simulation (Bogenmaß): Höhe, Richtung ab Nord im Uhrzeigersinn */
  sonneHoehe?: number | null;
  sonneRichtung?: number | null;
  /** Dämpfer je Rad (VL, VR, HL, HR, seit 24.12.): Weg in Metern, Geschwindigkeit in m/s – fehlt, wenn das Auto sie nicht
   *  liefert. Was „einfedern“ heißt, prüft fahrwerk.ts an den Daten */
  daempferWeg?: Array<number | null>;
  daempferTempo?: Array<number | null>;
  /** Zählt die laufende Runde? Nur Simulationen, die es selbst melden (nicht iRacing, dort entscheidet das X) */
  rundeGueltig?: boolean | null;
  /** Die Nässe ist geschätzt (naesse-schaetzung.ts), weil die Simulation sie nicht meldet */
  naesseGeschaetzt?: true;
};

/** Zustand des eigenen Autos (viermal je Sekunde); fehlt, was das Auto nicht hat. Reifen: VL, VR, HL, HR – iRacing
 *  aktualisiert Profil (1 = neu) und Temperatur (°C) nur in der Box */
export type Zustand = {
  bremsbalance: number | null; tc: number | null; abs: number | null;
  oelTemp: number | null; wasserTemp: number | null; spritKgH: number | null;
  reifensaetze: number | null; abschleppen: number | null;
  reifenRest: Array<number | null>; reifenTemp: Array<number | null>;
  /** je Rad: seit dem letzten Halt neu – iRacing hat sein Profil noch nicht gemessen (setzt die App, reifen-messung.ts) */
  reifenNeu?: boolean[];
  /** seit 22.12. (fehlt bei älteren Ständen): Temperatur je Reifen links/Mitte/rechts (12 Werte), Drücke (bar), Spannung,
   *  Kühlwasser/Öl (Liter), kalter Reifendruck (kPa), Meter je Reifen */
  reifenTempZonen?: Array<number | null>;
  oelDruck?: number | null; benzinDruck?: number | null; spannung?: number | null; wasserStand?: number | null; oelStand?: number | null;
  reifenDruck?: Array<number | null>; reifenMeter?: Array<number | null>;
  /** Luftdruck (Pa), Luftdichte (kg/m³), Nebel, Uhrzeit in der Simulation (Sekunden seit Mitternacht) */
  luftDruck?: number | null; luftDichte?: number | null; nebel?: number | null; uhrzeit?: number | null;
  /** Zusatzgewicht (kg), Leistungsanpassung (%), Abstand zur eigenen Bestzeit / besten Runde der Sitzung (s, + = langsamer) */
  zusatzGewicht?: number | null; leistung?: number | null; deltaBeste?: number | null; deltaSitzung?: number | null;
  boxOffen?: boolean | null; boxArbeit?: boolean | null; fuehrung?: number | null;
  /** Telemetrie-Aufzeichnung von iRacing: eingeschaltet, schreibt gerade */
  aufzeichnungAn?: boolean | null; aufzeichnungLaeuft?: boolean | null;
  batterie?: number | null; p2p?: number | null; schaltDrehzahl?: number | null; blitzDrehzahl?: number | null;
  vornM?: number | null; hintenM?: number | null;
  /** Bilder je Sekunde, die das Spiel gerade schafft (nur iRacing) */
  bildrate?: number | null;
  /** alle Einstellungen im Auto, wie iRacing sie nennt: ["dcAntiRollFront", 3] */
  einstellungen?: Array<[string, number]>;
  /** Reifenwerte kommen laufend, nicht nur in der Box (alle Simulationen außer iRacing) */
  reifenLive?: boolean | null;
  /** Vorhersage: [in wie vielen Minuten, Regen 0…1] – nur, wenn die Simulation sie nennt */
  vorhersage?: Array<[number, number]>;
};

/** Eckdaten der Veranstaltung für das Briefing; fehlende Angaben = unbekannt oder unbegrenzt */
export type Briefing = {
  ort: string | null; land: string | null; boxTempoKmh: number | null; stehend: boolean | null;
  vorfallGrenze: number | null; fastRepairs: number | null; klassen: number | null; aktuell: number | null;
  sitzungen: Array<{ nr: number; art: string; runden: number | null; sekunden: number | null }>;
};

export type FahrerInfo = {
  idx: number; name: string; nummer: string;
  /** Auto des Fahrers (fehlt bei älteren Ständen) */
  fahrzeug?: string;
  /** iRating, Lizenz mit Safety Rating („A 4.99“), Vorfallpunkte („X“) – Wunsch 28.11. */
  irating?: number | null; lizenz?: string; vorfaelle?: number | null;
  /** Fahrzeugklasse (iRating wird je Klasse gewertet) und X laut Ergebnisliste der Sitzung */
  klasse?: number | null; vorfaelleErgebnis?: number | null;
  /** Name der Klasse („GT3 Class“), Ordnername des Autos („ferrari296gt3“), geschätzte Rundenzeit der Klasse hier (s) */
  klasseName?: string; autoPfad?: string; klasseZeit?: number | null;
  /** Lackierung (iRacing CarDesignStr, geprüft: „Muster,rrggbb,…“) – leer/fehlt = unbekannt; siehe lackierung.ts */
  lack?: string;
};

export type Sitzung = {
  /** Kennung der Simulation (simulationen.ts); fehlt bei iRacing */
  simulation?: string;
  strecke: string | null;
  streckenlaengeM: number | null;
  fahrzeug: string | null;
  sitzungsart: string | null;
  /** Teilnehmer (ohne Pace-Car und Zuschauer); fehlt bei älteren Ständen */
  fahrer?: FahrerInfo[];
  /** nutzbare Tankgröße in Litern */
  tankL?: number | null;
  /** offizielle Zahl der Kurven (TrackNumTurns) – für Kurvennummern wie auf dem Streckenplan */
  kurvenAnzahl?: number | null;
  /** Reifenmischungen des Autos nach iRacing-Index, z. B. ["Hard", "Wet"] */
  reifenMischungen?: string[];
  /** Lackierung und Startnummer des eigenen Autos (Wunsch 07.12.) – leer/fehlt = unbekannt */
  lack?: string;
  nummer?: string;
  /** fehlt bei älteren Ständen */
  briefing?: Briefing;
  /** seit 22.12.: Ordnername des Autos, Variante und Lage der Strecke, Gummi auf der Strecke, typische Rundenzeit, Drehzahlen */
  autoPfad?: string;
  variante?: string | null;
  ort?: { lat: number; lon: number; hoeheM: number | null; nord: number | null } | null;
  gummi?: string | null;
  rundenzeitTypisch?: number | null;
  drehzahlMax?: number | null;
  schaltDrehzahl?: number | null;
};

/** Stand aller Autos (Index = Auto im Feld der Simulation); viermal pro Sekunde */
export type Feld = {
  zeit: number | null;
  ich: number | null;
  /** Streckenanteil 0…1, negativ = Auto nicht auf der Strecke */
  anteil: Array<number | null>;
  runde: Array<number | null>;
  platz: Array<number | null>;
  inBox: Array<number | null>;
  /** letzte und beste Rundenzeit je Auto (Sekunden; ≤ 0 = noch keine) – fehlt bei älteren Ständen */
  letzte?: Array<number | null>;
  beste?: Array<number | null>;
  /** Flaggen je Auto (Strafe, Verwarnung, Fleischball) – fehlt bei älteren Ständen */
  flaggen?: Array<number | null>;
  /** Platz in der eigenen Klasse, Reifenmischung je Auto, Zustand des eigenen Autos (seit 21.12.) */
  klassenplatz?: Array<number | null>;
  mischung?: Array<number | null>;
  zustand?: Zustand;
  /** seit 22.12.: Zeit bis zur jetzigen Stelle (s), Rückstand auf den Führenden (s), Gang, Drehzahl, Lenkung, Lage (wie
   *  Probe.lage), Belag, Klasse, Nummer der besten Runde, Fast Repairs, Push-to-Pass, Reifen im Qualifying */
  schaetzZeit?: Array<number | null>;
  rueckstand?: Array<number | null>;
  gang?: Array<number | null>;
  drehzahl?: Array<number | null>;
  lenkung?: Array<number | null>;
  lage?: Array<number | null>;
  belag?: Array<number | null>;
  klasse?: Array<number | null>;
  besteNr?: Array<number | null>;
  fastRepairs?: Array<number | null>;
  p2pAn?: Array<number | null>;
  p2p?: Array<number | null>;
  qualiMischung?: Array<number | null>;
};

export type Status = {
  simulation: string;
  verbunden: boolean;
  meldung: string | null;
  sitzung: Sitzung | null;
  /** Das Spiel läuft, gibt aber keine Werte heraus: zeigen, wie man das im Spiel einschaltet */
  einschalten?: boolean;
};
