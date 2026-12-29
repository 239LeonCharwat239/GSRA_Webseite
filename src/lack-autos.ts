// GSRA – Fahrzeugklassen der Liveries-Seite und die Autos, für die sich Lackierungen hochladen lassen.
// Anders als bei Setups zählt hier jede Karosserie einzeln: Ein Bild für den Chevrolet passt nicht auf den Ford. Darum gehört
// zu jedem Eintrag genau EIN Ordner, so wie iRacing ihn anlegt. Dieselben Ordner stehen in app/src-tauri/src/iracing-ordner.json –
// ein Test (app/tests/app.test.ts) hält beide Listen gleich.

export type Klasse = "formel" | "prototyp" | "gt" | "tourenwagen" | "cup" | "stockcar" | "rallye" | "kart" | "sonstige";

export const KLASSEN: Record<Klasse, { text: string; icon: string }> = {
  formel: { text: "Formelfahrzeuge", icon: "fa-flag-checkered" },
  prototyp: { text: "Prototypen", icon: "fa-gauge-high" },
  gt: { text: "GT-Fahrzeuge", icon: "fa-car" },
  tourenwagen: { text: "Tourenwagen", icon: "fa-car-side" },
  cup: { text: "Markenpokale", icon: "fa-trophy" },
  stockcar: { text: "Stock Cars", icon: "fa-road" },
  rallye: { text: "Rallye & Rallycross", icon: "fa-mountain" },
  kart: { text: "Kart", icon: "fa-circle-dot" },
  sonstige: { text: "Sonstige", icon: "fa-palette" },
};

export type LackAuto = { ordner: string; name: string; klasse: Klasse };

const reihe = (klasse: Klasse, eintraege: Record<string, string>): LackAuto[] => Object.entries(eintraege).map(([ordner, name]) => ({ ordner, name, klasse }));

export const LACK_AUTOS: LackAuto[] = [
  ...reihe("gt", {
    acuransxevo22gt3: "Acura NSX GT3 EVO 22", amvantageevogt3: "Aston Martin Vantage GT3 EVO", audir8lmsevo2gt3: "Audi R8 LMS EVO II GT3", bmwm4gt3: "BMW M4 GT3",
    chevyvettez06rgt3: "Chevrolet Corvette Z06 GT3.R", ferrari296gt3: "Ferrari 296 GT3", fordmustanggt3: "Ford Mustang GT3", lamborghinievogt3: "Lamborghini Huracán GT3 EVO",
    lamborghinitemerariogt3: "Lamborghini Temerario GT3", mclaren720sgt3: "McLaren 720S GT3 EVO", mclarenmp4: "McLaren MP4-12C GT3", mercedesamgevogt3: "Mercedes-AMG GT3 EVO",
    porsche992rgt3: "Porsche 911 GT3 R (992)",
    amvantagegt4: "Aston Martin Vantage GT4", bmwm4evogt4: "BMW M4 GT4 EVO", bmwm4gt4: "BMW M4 GT4", fordmustanggt4: "Ford Mustang GT4", mclaren570sgt4: "McLaren 570S GT4",
    mercedesamggt4: "Mercedes-AMG GT4", porsche718gt4: "Porsche 718 Cayman GT4 Clubsport",
    bmwm8gte: "BMW M8 GTE", c8rvettegte: "Chevrolet Corvette C8.R GTE", ferrari488gte: "Ferrari 488 GTE", fordgt2017: "Ford GT GTE", porsche991rsr: "Porsche 911 RSR",
    "astonmartin dbr9": "Aston Martin DBR9 GT1", c6r: "Chevrolet Corvette C6.R GT1", cadillacctsvr: "Cadillac CTS-V Racecar",
  }),
  ...reihe("prototyp", {
    acuraarx06gtp: "Acura ARX-06 GTP", amvalkyriegtp: "Aston Martin Valkyrie GTP", bmwlmdh: "BMW M Hybrid V8", cadillacvseriesrgtp: "Cadillac V-Series.R GTP", ferrari499p: "Ferrari 499P",
    porsche963gtp: "Porsche 963 GTP", dallarap217: "Dallara P217 LMP2", ligierjsp320: "Ligier JS P320", audir18: "Audi R18 e-tron quattro", porsche919: "Porsche 919 Hybrid",
    hpdarx01c: "HPD ARX-01c", "radical sr8": "Radical SR8 V8", radicalsr10: "Radical SR10",
  }),
  ...reihe("formel", {
    mercedesw12: "Mercedes-AMG W12", mercedesw13: "Mercedes-AMG W13", dallarair18: "Dallara IR18 IndyCar", dallaradw12: "Dallara DW12 IndyCar", dallarail15: "Dallara IL-15 Indy NXT",
    dallarair01: "Dallara iR-01", dallaraf3: "Dallara F3", "superformulasf23 honda": "Super Formula SF23 Honda", "superformulasf23 toyota": "Super Formula SF23 Toyota",
    superformulalights324: "Super Formula Lights", formularenault20: "Formula Renault 2.0", formularenault35: "Formula Renault 3.5", formulair04: "Formula iR-04", usf2000usf17: "USF 2000",
    raygr22: "Ray FF1600", formulavee: "Formula Vee", "formulavee formulavee2": "Formula Vee (Ausführung 2)", "formulavee formulavee3": "Formula Vee (Ausführung 3)",
  }),
  ...reihe("tourenwagen", {
    audirs3lms: "Audi RS 3 LMS TCR", audirs3lmsgen2: "Audi RS 3 LMS TCR Gen 2", hondacivictyper: "Honda Civic Type R TCR", hyundaielantracn7: "Hyundai Elantra N TCR",
    hyundaivelostern: "Hyundai Veloster N TCR", "supercars chevycamarogen3": "Supercars Gen3 Chevrolet Camaro", "supercars fordmustanggen3": "Supercars Gen3 Ford Mustang",
  }),
  ...reihe("cup", {
    ferrari296challenge: "Ferrari 296 Challenge", porsche9922cup: "Porsche 911 Cup (992.2)", porsche992cup: "Porsche 911 GT3 Cup (992)", "mx5 mx52016": "Mazda MX-5 Cup", toyotagr86: "Toyota GR86",
    renaultcliocup: "Renault Clio Cup", bmwm2csr: "BMW M2 CS Racing", bmwm2g87: "BMW M2 Racing (G87)", "caterham caterham420r": "Caterham 420R", "caterham caterhamacademy": "Caterham Academy",
    specracer: "SCCA Spec Racer Ford",
  }),
  ...reihe("stockcar", {
    "stockcars chevycamarozl12022": "NASCAR Cup Chevrolet Camaro ZL1", "stockcars fordmustang2022": "NASCAR Cup Ford Mustang", "stockcars toyotacamry2022": "NASCAR Cup Toyota Camry",
    "stockcars2 camaro2019": "NASCAR Xfinity Chevrolet Camaro", "stockcars2 mustang2019": "NASCAR Xfinity Ford Mustang", "stockcars2 supra2019": "NASCAR Xfinity Toyota Supra",
    "stockcars chevymontecarlo03": "NASCAR Gen 4 Chevrolet Monte Carlo", "stockcars fordtaurus03": "NASCAR Gen 4 Ford Taurus", euronascar: "Euro NASCAR V8GP",
  }),
];

/** Auto zu einem Ordner; unbekannte Ordner (noch nicht in der Liste) liefern undefined */
export const autoZuOrdner = (ordner: string) => LACK_AUTOS.find((a) => a.ordner === ordner);
