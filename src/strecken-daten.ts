// GSRA – Strecken und Layouts aller Simulationen im Setup Hub (29.12.). Nur Namen, je Zeile „Strecke|Layout;Layout“.
// Ohne Layout steht die Strecke allein: Dann gibt es nur eine Variante oder der Hersteller nennt keine; im Formular lässt sich
// jedes Layout frei eintragen, und der Filter kennt zusätzlich alle Layouts aus hochgeladenen Setups.
// Herkunft (Stand 29.12.2026): iRacing – offizielle Streckenseite, Saisonseiten und Listen der Rennen gegen Computergegner;
// RaceRoom – offizielle Datendatei des Herstellers; Le Mans Ultimate – offizielle Streckenseiten; Assetto Corsa EVO und
// Assetto Corsa Rally – Versionshinweise im Shop; übrige – veröffentlichte Inhaltslisten der Spiele.

const ROH: Record<string, string> = {
  "iRacing": `
Adelaide Street Circuit
Algarve International Circuit (Portimão)|Grand Prix;Moto
Auto Club Speedway|Oval;Competition;Interior;Moto
Autodromo Internazionale del Mugello|Grand Prix
Autodromo Internazionale Enzo e Dino Ferrari (Imola)|Grand Prix;Moto
Autódromo Hermanos Rodríguez|Grand Prix
Autódromo José Carlos Pace (Interlagos)|Grand Prix;Moto
Autodromo Nazionale di Monza|Grand Prix;Junior;Combined;Combined without Chicanes;GP without Chicanes;GP without first Chicane;Oval
Barber Motorsports Park|Full Course;Short Course
Bark River International Raceway
Brands Hatch Circuit|Grand Prix;Indy;Rallycross
Bristol Motor Speedway|Dual Pit Roads;Single Pit Road;Dirt
Cadwell Park Circuit|Full;Club;Woodland
Canadian Tire Motorsport Park (Mosport)|Grand Prix
Cedar Lake Speedway
Centripetal Circuit
Charlotte Motor Speedway|Oval;Roval;Roval Long;Roval 2025;Road Course;Legends Oval;Dirt Road;Rallycross
Chicago Street Course
Chicagoland Speedway
Chili Bowl
Circuit de Barcelona-Catalunya|Grand Prix;National;Club;Historic;Rallycross
Circuit de Lédenon
Circuit de Nevers Magny-Cours|Grand Prix
Circuit de Spa-Francorchamps|Grand Prix Pits;Endurance Pits;Classic Pits
Circuit des 24 Heures du Mans|24 Heures du Mans;Historic;Bugatti Circuit
Circuit Gilles Villeneuve
Circuit of the Americas|Grand Prix;East;West
Circuit Park Zandvoort|Grand Prix;Chicane;Club;National
Circuit Paul Ricard|Grand Prix
Circuit Zandvoort|Grand Prix
Circuit Zolder|Grand Prix;Alternate
Circuito de Jerez - Ángel Nieto|Grand Prix;Moto
Circuito de Navarra|Speed Circuit;Speed Circuit Medium;Speed Circuit Short
Concord Speedway
Crandon International Raceway|Full Course;Short Course
Darlington Raceway
Daytona International Speedway|Oval;Road Course;NASCAR Road Course;Moto;Rallycross
Detroit Grand Prix at Belle Isle
Donington Park Racing Circuit|Grand Prix;National
Dover Motor Speedway
EchoPark Speedway (Atlanta)|Oval;Oval 2008;Legends Oval;Legends Oval 2008
Eldora Speedway
Fairbury Speedway
Federated Auto Parts Raceway at I-55
Firebird Motorsports Park
Five Flags Speedway
Fuji International Speedway|Grand Prix;No Chicane
Hickory Motor Speedway
Hockenheimring Baden-Württemberg|Grand Prix;National;Short A;Short B
Homestead-Miami Speedway|Oval;Road Course A;Road Course B
Hungaroring
Huset's Speedway
Indianapolis Motor Speedway|Oval;Open Wheel Oval;Road Course
Iowa Speedway|Oval;Oval 2011;Legends Infield 2011
iRacing Superspeedway
Irwindale Speedway|Outer;Inner;Outer and Inner;Figure Eight
Kansas Speedway|Oval;Road Course;Infield Road Course
Kentucky Speedway|Oval;Legends
Kevin Harvick's Kern Raceway|Asphalt;Legends;Dirt
Knockhill Racing Circuit|International;International Reverse;National;National Reverse;Rallycross
Knoxville Raceway
Kokomo Speedway
LA Coliseum
Langley Speedway
Lanier National Speedway|Asphalt;Dirt
Lånkebanen (Hell RX)|Rallycross
Las Vegas Motor Speedway|Oval;Legends Oval;Road Course
Lernerville Speedway
Limaland Motorsports Park
Lime Rock Park|Classic;Grand Prix;Chicanes;West Bend Chicane
Lincoln Speedway
Long Beach Street Circuit
Lucas Oil Indianapolis Raceway Park|Oval;Road Course
Lucas Oil Speedway|Off-Road;Dirt Road
Martinsville Speedway
Miami International Autodrome|Grand Prix
Michelin Raceway Road Atlanta|Full Course;Short;Club
Michigan International Speedway
Michigan International Speedway 2009
Mid-Ohio Sports Car Course|Full Course;Chicane;Short Course
Millbridge Speedway
Misano World Circuit Marco Simoncelli
Mobility Resort Motegi|Grand Prix;East;West;Oval
MotorLand Aragón|Grand Prix;National;West;Outer
Motorsport Arena Oschersleben|Grand Prix;Alternate;B Course;C Course
Mount Panorama Circuit (Bathurst)
Mount Washington Auto Road|Climb to the Clouds;Descent
Myrtle Beach Speedway
Nashville Fairgrounds Speedway|Oval;1/4 Mile
Nashville Superspeedway
New Hampshire Motor Speedway|Oval;Road Course;Road Course with North Oval;Road Course with South Oval
New Jersey Motorsports Park|Thunderbolt
New Smyrna Speedway
North Wilkesboro Speedway
Nürburgring Combined|Gesamtstrecke 24h;Gesamtstrecke VLN;Gesamtstrecke Long
Nürburgring Grand-Prix-Strecke|Grand Prix;BES/WEC;Grand Prix without Arena;Kurzanbindung without Arena;Sprintstrecke
Nürburgring Nordschleife|Industriefahrten;Touristenfahrten
Okayama International Circuit|Full Course;Short
Oran Park Raceway|Grand Prix;North;North A;South;Moto
Oswego Speedway|Asphalt;Dirt
Oulton Park Circuit|International;Fosters;Island
Oxford Plains Speedway
Phillip Island Circuit
Phoenix Raceway
Phoenix Raceway 2008|Oval;Road Course
Pocono Raceway
Pocono Raceway 2009|Oval;International
Port Royal Speedway
Portland International Raceway
Qualcomm Circuit at Naval Base Coronado
Red Bull Ring|Grand Prix;National;North
Richmond Raceway
Road America|Full Course;Bend;Short East;Short West
Rockingham Speedway|Oval;Oval 2012;Infield Road Course
Rudskogen Motorsenter
Sachsenring
Sandown International Motor Raceway
Sebring International Raceway|International;Club;Modified
Shell V-Power Motorsport Park at The Bend|International Circuit
Silverstone Circuit|Grand Prix;International;National
Silverstone Circuit 2008|Grand Prix;Historic Grand Prix;International;National;Southern
Slinger Speedway
Snetterton Circuit|300;200;100
Sonoma Raceway|Cup;Cup Historic;IndyCar;Sportscar;Rallycross
South Boston Speedway
Southern National Motorsports Park
St. Petersburg Grand Prix
Stafford Motor Speedway|Full Course
Summit Point Motorsports Park|Summit Point Raceway;Short;School;Jefferson Circuit;Jefferson Reverse
Suzuka International Racing Course|Grand Prix;East;West;Moto
Talladega Superspeedway
Texas Motor Speedway|Oval;Legends;Road Course
Texas Motor Speedway 2009|Oval;Legends Oval
The Bullring at LVMS
The Dirt Track at Charlotte
The Milwaukee Mile|Oval;Road Course
Thompson Speedway Motorsports Park|Oval
Thruxton Circuit
Tsukuba Circuit|2000 Full;2000 Moto;1000 Full;1000 Outer;1000 Chicane
USA International Speedway|Asphalt;Dirt
Virginia International Raceway|Full Course;North Course;South Course;Patriot Course;Grand West;Grand East
Volusia Speedway Park
Watkins Glen International|Boot;Cup;Classic;Classic Boot
WeatherTech Raceway Laguna Seca|Full Course
Weedsport Speedway
Wild West Motorsports Park
Williams Grove Speedway
Willow Springs International Raceway
Winchester Speedway
Winton Motor Raceway|National;Club;Rallycross
World Wide Technology Raceway at Gateway|Oval;Road Course`,

  "ACC": `
Autodromo Enzo e Dino Ferrari (Imola)
Autodromo Nazionale di Monza
Brands Hatch Circuit
Circuit de Barcelona-Catalunya
Circuit de Spa-Francorchamps
Circuit of the Americas
Circuit Paul Ricard
Circuit Ricardo Tormo (Valencia)
Circuit Zandvoort
Circuit Zolder
Donington Park
Hungaroring
Indianapolis Motor Speedway
Kyalami Grand Prix Circuit
Misano World Circuit
Mount Panorama Circuit (Bathurst)
Nürburgring
Nürburgring Nordschleife|24h
Oulton Park
Red Bull Ring
Silverstone Circuit
Snetterton Circuit
Suzuka Circuit
Watkins Glen International
WeatherTech Raceway Laguna Seca`,

  "Assetto Corsa": `
Autodromo dell'Umbria (Magione)
Autodromo Enzo e Dino Ferrari (Imola)
Autodromo Internazionale del Mugello
Autodromo Nazionale di Monza|GP;1966 Full Course;1966 Junior Course;1966 Road Course
Autodromo Vallelunga Piero Taruffi|Normal;Classic;Club
Black Cat County|Normal;Long;Short
Brands Hatch Circuit|GP;Indy
Circuit de Barcelona-Catalunya|GP;Moto
Circuit de Spa-Francorchamps
Circuit Zandvoort
Drag Strip|200 m;400 m;500 m;1000 m;2000 m
Drift
Highlands|Normal;Long;Short;Drift
Nürburgring|GP;GP (GT);Sprint;Sprint (GT)
Nürburgring Nordschleife|Normal;Endurance;Endurance Cup;Touristenfahrten
Red Bull Ring|GP;Short
Silverstone Circuit|GP;International;National;1967
Trento-Bondone Hill Climb
WeatherTech Raceway Laguna Seca`,

  "Assetto Corsa EVO": `
Autodromo Enzo e Dino Ferrari (Imola)
Autodromo Nazionale di Monza
Brands Hatch Circuit|GP;Indy
Circuit de Spa-Francorchamps
Circuit of the Americas|GP;National
Circuit Paul Ricard
Donington Park|GP;National
Fuji International Speedway
Kyalami Grand Prix Circuit
Michelin Raceway Road Atlanta
Mount Panorama Circuit (Bathurst)
Nürburgring|GP;Sprint
Nürburgring Nordschleife|24h;Touristenfahrten
Oulton Park|International;Fosters
Red Bull Ring
Sebring International Raceway
Suzuka Circuit|GP;East;West
Watkins Glen International
WeatherTech Raceway Laguna Seca`,

  "Assetto Corsa Rally": `
Rallye Elsass (Frankreich)|Munster;Saverne
Rallye Griechenland|Elatia;Loutraki
Rallye Monte Carlo|Col de Turini;Sisteron
Rallye Schweden|Vargåsen;Fredriksberg
Rallye Wales|Hafren North;Hafren South
Eisring Livigno (Italien)`,

  "Le Mans Ultimate": `
Algarve International Circuit (Portimão)
Autodromo Enzo e Dino Ferrari (Imola)
Autodromo Nazionale di Monza|WEC;Curva Grande
Autódromo José Carlos Pace (Interlagos)
Bahrain International Circuit|WEC;Endurance;Outer;Paddock
Circuit de Barcelona-Catalunya
Circuit de la Sarthe (Le Mans)|24h;Mulsanne
Circuit de Spa-Francorchamps|WEC;Endurance
Circuit of the Americas|WEC;National
Circuit Paul Ricard
Daytona International Speedway|Road Course
Fuji Speedway|WEC;Classic
Indianapolis Motor Speedway
Long Beach Street Circuit
Lusail International Circuit (Katar)|WEC;Short
Michelin Raceway Road Atlanta|Grand Prix
Sebring International Raceway|WEC;School
Silverstone Circuit
Watkins Glen International
WeatherTech Raceway Laguna Seca`,

  "rFactor 2": `
Atlanta Motorsports Park
Autodromo Nazionale di Monza
Bahrain International Circuit
Berlin E-Prix
Botniaring
Brands Hatch Circuit|GP;Indy
Brianza (Monza 1966)|Grand Prix;Junior
Circuit d'Azur (Monaco)
Circuit de la Sarthe (Le Mans)|24h;Bugatti
Circuit Zandvoort
Circuit Zolder
Croft Circuit
Diriyah E-Prix
Donington Park
Guaporé
Hong Kong E-Prix
Ibarra
Autodromo Enzo e Dino Ferrari (Imola)
Indianapolis Motor Speedway
Lester
Lime Rock Park|Classic;Modern
London E-Prix (ExCeL)
Longford 1967
Malaysia 2007
Mills Metropark
Monaco E-Prix
Monte Carlo 1966
New York E-Prix
NOLA Motorsports Park
Nürburgring|Grand Prix;Nordschleife;Combined
Palm Beach International Raceway
Portland International Raceway
Portugal International 2009
Rom E-Prix
São Paulo 2013
Sebring International Raceway
Silverstone Circuit
Thruxton Circuit
Toban Raceway Park
Virginia International Raceway
World Wide Technology Raceway at Gateway`,

  "Automobilista 2": `
Adelaide Street Circuit|Modern;1988
Ascurra Dirt
Auto Club Speedway
Autodromo Enzo e Dino Ferrari (Imola)|Modern;1972;1988;2001;2005
Autodromo Nazionale di Monza|Modern;1971;1991
Autódromo José Carlos Pace (Interlagos)|Modern;1976;1991;1993;Outer Historic
Azure Circuit (Monaco)
Brands Hatch Circuit|GP;Indy
Brasília
Buenos Aires
Buskerud
Cadwell Park Circuit
Campo Grande
Canadian Tire Motorsport Park (Mosport)
Cascais (Estoril)|Modern;1988
Cascavel
Circuit de Barcelona-Catalunya|Modern;1991;1999;2001;Rallycross
Circuit de la Sarthe (Le Mans)|24h;Bugatti;2005
Circuit de Spa-Francorchamps|Modern;1971;1993;2005 GP;2005 Endurance;2020;Rallycross
Circuit Gilles Villeneuve|Modern;1988;1991
Cleveland Burke Lakefront
Córdoba
Curitiba|Modern;Oval
Curvelo|Long;Short
Daytona International Speedway|Road Course;Tri-Oval
Donington Park|GP;National
Foz
Goiânia|Oval;Short
Granja Viana
Guaporé
Hockenheimring|GP;National;Short;1977;1988;2001;Rallycross
Hungaroring
Ibarra
Indianapolis Motor Speedway|Modern;Road Course 2001;Speedway 2001
Interlagos Kart|Kart One;Kart Two;Kart Three
Jacarepaguá|1988;2005;Oval;Sul;Stock Car Roval
Jerez|Modern;1988
Kansai (Suzuka)|GP;East;West
Kyalami Grand Prix Circuit|Modern;1976
Londrina|Long;Short;Kart One;Kart Two
Long Beach Street Circuit
Michelin Raceway Road Atlanta|Modern;Full 2005;Short 2005
Mount Panorama Circuit (Bathurst)|Modern;1983
Nürburgring|GP;Veedol;Sprint;24h;Rallycross;Gesamtstrecke 1971;Südschleife 1971
Nürburgring Nordschleife|Modern;Touristenfahrten;1971
Ortona Kart|Kart One;Kart Two;Kart Three;Kart Four
Oulton Park|International;Classic;Island;Fosters
Pocono Raceway
Road America
Salvador
Santa Cruz do Sul
Sebring International Raceway
Silverstone Circuit|Modern;1975;1991;2001 GP;2001 International;2001 National
Snetterton Circuit|300;200;100
Speedland Kart
Spielberg (Red Bull Ring)|GP;Short;1974;1977;2001
Tarumã|Internacional;Chicane
Termas de Río Hondo
Tykki Dirt
Velo Città|Modern;Club Day
Velopark|2017;2010
Virginia International Raceway|Full;Grand;North;South;Patriot
Watkins Glen International
WeatherTech Raceway Laguna Seca
World Wide Technology Raceway at Gateway`,

  "RaceRoom": `
Adria International Raceway|2003;2021
Alemannenring|Full Circuit
Anderstorp|Grand Prix;South
Autodrom Brno|Grand Prix;Short Pit Entry
Autodrom Most|Grand Prix
Autodromo Enzo e Dino Ferrari (Imola)|Grand Prix
Autodromo Internacional do Algarve (Portimão)|Grand Prix;Moto;Chicane;Short
Autodromo Nazionale di Monza|Grand Prix;Junior
Autodromo Vallelunga Piero Taruffi|International;Short;Chicane;Classic
Autódromo José Carlos Pace (Interlagos)|Grand Prix
AVUS|1994;1998
Bilster Berg|Gesamtstrecke;Gesamtstrecke Schikane;Ostschleife;Ostschleife Schikane;Westschleife
Brands Hatch Circuit|Grand Prix;Indy
Chang International Circuit|Full Circuit;D Circuit
Circuit de Charade|Grand Prix;Classic Racing School
Circuit de Pau-Ville|Grand Prix
Circuit de Spa-Francorchamps|Grand Prix;Classic;Combined;Moto
Circuit de Spa-Francorchamps 1995|Grand Prix;Endurance
Circuit de Spa-Francorchamps 2015|Grand Prix;Classic;Combined
Circuit Dijon-Prenois|Grand Prix;Short
Circuit Paul Armagnac (Nogaro)|Grand Prix;Club;Caupenne;Moto
Circuit Paul Ricard|Solution 1A;Solution 1A-V2;Solution 1C-V2;Solution 2A short;Solution 3C
Circuit Zandvoort|Grand Prix;Short
Circuit Zandvoort 2019|Grand Prix;National;Club
Circuit Zolder|Grand Prix
Daytona International Speedway|Road Course;Road Course Moto 2006
DEKRA Lausitzring|DTM Short Course;Short Course;Grand Prix Course;DTM Grand Prix Course;GP Course Oval T1
Donington Park|Grand Prix;National
Dubai Autodrome|Grand Prix;Club;National;International
Estoril (Autódromo Fernanda Pires da Silva)|Grand Prix;Tanque
Falkenbergs Motorbana|Grand Prix
Fliegerhorst Diepholz|Full Circuit
Fliegerhorst Wunstorf|Full Circuit
Gelleråsen Arena|Grand Prix;Short
Genting Highlands|Stage;Circuit;Dual Stage;Short Stage
Glasbachrennen|Full Run
Guia Circuit (Macau)|Grand Prix
Hockenheimring|Grand Prix;National;Short;DMEC
Hockenheimring 2001|Grand Prix;Short
Hungaroring|Grand Prix
Indianapolis Motor Speedway|Road Course;Historic;Oval
Indianapolis Motor Speedway 2012|Grand Prix;Moto
Knutstorp Ring|GP
Lakeview Hillclimb|Full Run;Reverse
Mantorp Park|Long Circuit;Short Circuit
Mid-Ohio Sports Car Course|Full;Chicane;Short
Moscow Raceway|Full;Sprint;FIM
MotorLand Aragón|Grand Prix;National;Fast Circuit;WTCR;Moto Grand Prix;Moto National
Motorsport Arena Oschersleben|Grand Prix;Alternate;Short
Motorsport Arena Oschersleben (alt)|A Course;B Course;Motorcycle A Course;Motorcycle B Course
Mount Panorama Circuit (Bathurst)
Ningbo International Circuit|Full;Full no Chicane;Intermediate;Intermediate no Chicane;Short
Norisring|Grand Prix
Nürburgring|Grand Prix;Grand Prix Fast Chicane;Sprint;Sprint Fast Chicane;Müllenbachschleife
Nürburgring Nordschleife|Nordschleife;NLS;Tourist;24 Hours
RaceRoom Hillclimb|Full Run;Reverse
RaceRoom Raceway|Grand Prix;Bridge;Classic;Classic Sprint;National;Drift Area
Red Bull Ring|Grand Prix;Südschleife National;Moto
Road America|Grand Prix
Sachsenring|Grand Prix
Salzburgring|Grand Prix
Sepang International Circuit|Grand Prix;North;South
Shanghai International Circuit|Grand Prix;Intermediate (WTCC);West Long
Silverstone Circuit|Grand Prix;International;National;Historic Grand Prix
Silverstone Circuit 2001|Grand Prix;National;Moto International
Silverstone Stowe Circuit|Long;Short
Slovakia Ring|Grand Prix
Sonoma Raceway|WTCC;Sprint;Long;IRL
Suzuka Circuit|Grand Prix;East;West
TT Circuit Assen|Grand Prix;North Course;Motorcycle Course
Twin Forest|Duel
Twin Ring Motegi|Road Course;West;East
Vålerbanen|Full Circuit
Watkins Glen International|Grand Prix;Grand Prix with Inner Loop;Short;Short with Inner Loop
WeatherTech Raceway Laguna Seca|Grand Prix
WeatherTech Raceway Laguna Seca 1987|Grand Prix
Zhejiang International Circuit|Grand Prix;East
Zhuhai International Circuit|Grand Prix`,

  "Rennsport": `
8ETA
Autodromo Nazionale di Monza
Circuit de la Sarthe (Le Mans)
Circuit de Spa-Francorchamps
Crest da Cauras
Daytona International Speedway|Road Course
Founder's Track
Fuji Speedway|GP;GP with Shortcut
Goodwood Hillclimb
Hockenheimring
Jeddah Corniche Circuit
Michelin Raceway Road Atlanta|Full Course;Short Course
Nürburgring|GP
Nürburgring Nordschleife|24h
Orchard Road Street Circuit`,

  "Project Motor Racing": `
Brianza (Monza)|GP
Canadian Tire Motorsport Park (Mosport)|GP
Circuit de Spa-Francorchamps|GP
Circuit Zolder|GP
Daytona International Speedway|Road Course
Derby (Donington Park)|GP;National
Fuji Speedway
Fuji Speedway (historisch)
Kyalami Grand Prix Circuit|GP
Lexington (Mid-Ohio)|No Chicane;Chicane
Lime Rock Park|No Chicanes;West Chicane;South Chicane
Michelin Raceway Road Atlanta
Mount Panorama Circuit (Bathurst)|GP
Northampton (Silverstone)|GP;GP (Old Pit);International
Nürburgring|GP;Sprint
Nürburgring Nordschleife|Nordschleife;24h
Rocky Knoll Raceway
San Marino (Imola)|GP
São Paulo (Interlagos)|GP
Sebring International Raceway|GP;Short;Club
Spielberg (Red Bull Ring)|GP;National
Takimiya International Circuit`,

  "BeamNG.drive": `
Automation Test Track
Cliff
Derby Arenas
East Coast, USA
Grid Map
Hirochi Raceway
Industrial Site
Italy
Johnson Valley
Jungle Rock Island
Small Island, USA
Utah, USA
West Coast, USA`,

  "Gran Turismo 7": `
Alsace
Autodrome Lago Maggiore
Autodromo Nazionale di Monza
Autódromo José Carlos Pace (Interlagos)
Autopolis
Autumn Ring
Blue Moon Bay Speedway
Brands Hatch Circuit
Broad Bean Raceway
Circuit de Barcelona-Catalunya
Circuit de la Sarthe (Le Mans)
Circuit de Sainte-Croix
Circuit de Spa-Francorchamps
Circuit Gilles Villeneuve
Colorado Springs
Daytona International Speedway
Deep Forest Raceway
Dragon Trail
Eiger Nordwand
Fisherman's Ranch
Fuji International Speedway
Goodwood Motor Circuit
Grand Valley
High Speed Ring
Kyoto Driving Park
Lake Louise
Michelin Raceway Road Atlanta
Mount Panorama Circuit (Bathurst)
Northern Isle Speedway
Nürburgring|24h;GP;Nordschleife
Red Bull Ring
Sardegna Road Track
Sardegna Windmills
Special Stage Route X
Sportsland SUGO
Suzuka Circuit
Tokyo Expressway
Trial Mountain Circuit
Tsukuba Circuit
Watkins Glen International
WeatherTech Raceway Laguna Seca
Willow Springs International Raceway
Yas Marina Circuit`,

  "Forza Motorsport": `
Brands Hatch Circuit
Circuit de Barcelona-Catalunya
Circuit de la Sarthe (Le Mans)
Circuit de Spa-Francorchamps
Daytona International Speedway
Eaglerock Speedway
Fujimi Kaido
Grand Oak Raceway
Hakone Circuit
Hockenheimring
Homestead-Miami Speedway
Indianapolis Motor Speedway
Kyalami Grand Prix Circuit
Lime Rock Park
Maple Valley Raceway
Michelin Raceway Road Atlanta
Mid-Ohio Sports Car Course
Mount Panorama Circuit (Bathurst)
Mugello Circuit
Nürburgring
Nürburgring Nordschleife
Road America
Sebring International Raceway
Silverstone Circuit
Sunset Peninsula Raceway
Suzuka Circuit
Virginia International Raceway
Watkins Glen International
WeatherTech Raceway Laguna Seca
Yas Marina Circuit`,

  "F1 23": `
Albert Park Circuit (Melbourne)
Algarve International Circuit (Portimão)
Autodromo Enzo e Dino Ferrari (Imola)
Autodromo Nazionale di Monza
Autódromo Hermanos Rodríguez
Autódromo José Carlos Pace (Interlagos)|GP;Short
Bahrain International Circuit|GP;Short
Baku City Circuit
Circuit de Barcelona-Catalunya
Circuit de Monaco
Circuit de Spa-Francorchamps
Circuit Gilles Villeneuve
Circuit of the Americas|GP;Short
Circuit Paul Ricard
Circuit Zandvoort
Hungaroring
Jeddah Corniche Circuit
Las Vegas Strip Circuit
Lusail International Circuit (Katar)
Marina Bay Street Circuit
Miami International Autodrome
Red Bull Ring
Shanghai International Circuit
Silverstone Circuit|GP;Short
Suzuka Circuit|GP;Short
Yas Marina Circuit`,

  "F1 24": `
Albert Park Circuit (Melbourne)
Autodromo Enzo e Dino Ferrari (Imola)
Autodromo Nazionale di Monza
Autódromo Hermanos Rodríguez
Autódromo José Carlos Pace (Interlagos)
Bahrain International Circuit
Baku City Circuit
Circuit de Barcelona-Catalunya
Circuit de Monaco
Circuit de Spa-Francorchamps
Circuit Gilles Villeneuve
Circuit of the Americas
Circuit Zandvoort
Hungaroring
Jeddah Corniche Circuit
Las Vegas Strip Circuit
Lusail International Circuit (Katar)
Marina Bay Street Circuit
Miami International Autodrome
Red Bull Ring
Shanghai International Circuit
Silverstone Circuit
Suzuka Circuit
Yas Marina Circuit`,

  "F1 25": `
Albert Park Circuit (Melbourne)
Autodromo Enzo e Dino Ferrari (Imola)
Autodromo Nazionale di Monza
Autódromo Hermanos Rodríguez
Autódromo José Carlos Pace (Interlagos)
Bahrain International Circuit
Baku City Circuit
Circuit de Barcelona-Catalunya
Circuit de Monaco
Circuit de Spa-Francorchamps
Circuit Gilles Villeneuve
Circuit of the Americas
Circuit Zandvoort|GP;Rückwärts
Hungaroring
Jeddah Corniche Circuit
Las Vegas Strip Circuit
Lusail International Circuit (Katar)
Marina Bay Street Circuit
Miami International Autodrome
Red Bull Ring|GP;Rückwärts
Shanghai International Circuit
Silverstone Circuit|GP;Rückwärts
Suzuka Circuit
Yas Marina Circuit`,

  "F1 26": `
Albert Park Circuit (Melbourne)
Autodromo Enzo e Dino Ferrari (Imola)
Autodromo Nazionale di Monza
Autódromo Hermanos Rodríguez
Autódromo José Carlos Pace (Interlagos)
Bahrain International Circuit
Baku City Circuit
Circuit de Barcelona-Catalunya
Circuit de Monaco
Circuit de Spa-Francorchamps
Circuit Gilles Villeneuve
Circuit of the Americas
Circuit Zandvoort|GP;Rückwärts
Hungaroring
Jeddah Corniche Circuit
Las Vegas Strip Circuit
Lusail International Circuit (Katar)
Madring (Madrid)
Marina Bay Street Circuit
Miami International Autodrome
Red Bull Ring|GP;Rückwärts
Shanghai International Circuit
Silverstone Circuit|GP;Rückwärts
Suzuka Circuit
Yas Marina Circuit`,

  "EA SPORTS WRC": `
Rallye Monte Carlo
Rallye Schweden
Rallye Mexiko
Rallye Kroatien
Rallye Portugal
Rallye Italien (Sardinien)
Safari-Rallye Kenia
Rallye Estland
Rallye Finnland
Rallye Griechenland
Rallye Japan
Rallye Chile
Rallye Mitteleuropa
Rallye Lettland
Rallye Polen
Rally Iberia
Rally Mediterraneo
Rally Oceania
Rally Pacifico
Rally Scandia`,

  "DiRT Rally 2.0": `
Argentinien (Catamarca)
Australien (Monaro)
Deutschland (Baumholder)
Finnland (Jämsä)
Griechenland (Argolis)
Monte Carlo
Neuseeland (Hawke's Bay)
Polen (Łęczna)
Schottland (Perth and Kinross)
Schweden (Värmland)
Spanien (Ribadelles)
USA (Neuengland)
Wales (Powys)
Barcelona|Rallycross
Biķernieki|Rallycross
Estering|Rallycross
Hell|Rallycross
Höljes|Rallycross
Killarney|Rallycross
Lohéac|Rallycross
Lydden Hill|Rallycross
Mettet|Rallycross
Montalegre|Rallycross
Silverstone|Rallycross
Trois-Rivières|Rallycross
Yas Marina|Rallycross`,

  "Richard Burns Rally": `
Australien
Finnland
Frankreich
Großbritannien
Japan
USA`,
};

export type Strecke = { name: string; layouts: string[] };

const fertig = new Map<string, Strecke[]>();
/** Strecken einer Simulation (Schlüssel wie im Setup Hub), alphabetisch; leer, wenn die Simulation unbekannt ist */
export function streckenVon(sim: string): Strecke[] {
  let s = fertig.get(sim);
  if (!s) {
    s = (Object.hasOwn(ROH, sim) ? ROH[sim] : "").split("\n").map((z) => z.trim()).filter(Boolean).map((z) => {
      const [name, layouts = ""] = z.split("|");
      return { name, layouts: layouts.split(";").filter(Boolean) };
    }).sort((a, b) => a.name.localeCompare(b.name, "de"));
    fertig.set(sim, s);
  }
  return s;
}
export const SIMS_MIT_STRECKEN = Object.keys(ROH);

const glatt = (t: string) => t.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Derselbe Ort heißt je Simulation anders (auch wegen Lizenzen): „Northampton“ ist Silverstone, „Brianza“ ist Monza.
// Damit findet „Silverstone“ Setups aus allen Simulationen – und alte Einträge mit früheren Namen.
const ORTE: [string, RegExp][] = [
  ["Adelaide", /adelaide/], ["Algarve (Portimão)", /algarve|portimao|portugal international/], ["Atlanta (EchoPark Speedway)", /echopark|atlanta motor speedway/],
  ["Barcelona", /barcelona|catalunya/], ["Bahrain", /bahrain/], ["Bathurst (Mount Panorama)", /bathurst|mount panorama/], ["Brands Hatch", /brands hatch/], ["Bristol", /bristol/],
  ["Cadwell Park", /cadwell/], ["Mosport", /mosport|canadian tire/], ["COTA (Austin)", /circuit of the americas|cota\b/], ["Daytona", /daytona/], ["Donington Park", /donington|derby don/],
  ["Estoril", /estoril|cascais/], ["Fuji", /fuji (inter|speedway)|^fuji$/], ["Gateway", /gateway|world wide technology/], ["Hell", /lankebanen|^hell/], ["Hockenheim", /hockenheim/],
  ["Homestead-Miami", /homestead/], ["Hungaroring", /hungaroring/], ["Imola", /imola|enzo e dino/], ["Indianapolis Raceway Park", /indianapolis raceway park/], ["Indianapolis", /indianapolis/],
  ["Interlagos", /interlagos|carlos pace|sao paulo/], ["Jerez", /jerez/], ["Kyalami", /kyalami/], ["Laguna Seca", /laguna seca/], ["Le Mans", /le mans|sarthe|24 heures/], ["Lime Rock", /lime rock/],
  ["Long Beach", /long beach/], ["Magny-Cours", /magny/], ["Mexiko-Stadt", /hermanos rodriguez/], ["Mid-Ohio", /mid ohio/], ["Misano", /misano/], ["Monaco", /circuit de monaco|circuit d azur|azure circuit|monte carlo 1966/],
  ["Montreal", /gilles villeneuve|montreal/], ["Monza", /monza|brianza/], ["Motegi", /motegi/], ["Aragón", /aragon/], ["Mugello", /mugello/], ["Nordschleife", /nordschleife|nurburgring combined/],
  ["Nürburgring", /nurburgring/], ["Oschersleben", /oschersleben/], ["Oulton Park", /oulton/], ["Paul Ricard", /ricard(?!o)/], ["Pocono", /pocono/], ["Portland", /portland/], ["Red Bull Ring", /red bull ring|spielberg/],
  ["Road America", /road america/], ["Road Atlanta", /road atlanta/], ["Sebring", /sebring/], ["Sepang", /sepang|malaysia/], ["Silverstone", /silverstone|northampton/], ["Snetterton", /snetterton/], ["Sonoma", /sonoma/],
  ["Spa-Francorchamps", /\bspa\b/], ["Suzuka", /suzuka/], ["Thruxton", /thruxton/], ["Tsukuba", /tsukuba/], ["Vallelunga", /vallelunga/], ["Virginia (VIR)", /virginia international/], ["Watkins Glen", /watkins/],
  ["Willow Springs", /willow springs/], ["Zandvoort", /zandvoort/], ["Zolder", /zolder/], ["Katar (Lusail)", /lusail/], ["Miami", /miami international/], ["Melbourne", /albert park/], ["Shanghai", /shanghai/],
];
/** Name des Ortes unabhängig von Simulation, Jahr und Schreibweise */
export function ortVon(strecke: string): string {
  const g = glatt(strecke);
  return ORTE.find(([, r]) => r.test(g))?.[0] ?? strecke.replace(/\s+(19|20)\d\d$/, "").trim();
}

/** „Strecke - Layout“ trennen. Streckennamen dürfen selbst Bindestriche enthalten („Circuito de Jerez - Ángel Nieto“) */
export function zerlegen(text: string, sim: string): { strecke: string; layout: string } {
  const t = text.trim();
  const treffer = streckenVon(sim).filter((s) => t === s.name || t.startsWith(`${s.name} - `)).sort((a, b) => b.name.length - a.name.length)[0];
  if (treffer) return { strecke: treffer.name, layout: t.slice(treffer.name.length + 3).trim() };
  const i = t.lastIndexOf(" - ");
  return i > 0 ? { strecke: t.slice(0, i).trim(), layout: t.slice(i + 3).trim() } : { strecke: t, layout: "" };
}

/** Layouts gleich? „GP“ = „Grand Prix“, „Full“ = „Full Course“, Groß-/Kleinschreibung egal */
export function gleichesLayout(a: string, b: string): boolean {
  const kern = (t: string) => glatt(t).replace(/\bgrand prix\b/g, "gp").replace(/\b(course|circuit|pits|layout|strecke)\b/g, "").replace(/\s+/g, " ").trim();
  return (kern(a) || glatt(a)) === (kern(b) || glatt(b));
}

export type Wetter = "trocken" | "kuehl" | "heiss" | "feucht" | "nass" | "regen" | "schnee";
/** Wetterstufen eines Setups; „nur“ = nur für Rallye-Spiele sinnvoll */
export const WETTER: { wert: Wetter; text: string; kurz: string; icon: string; erklaert: string; nur?: "rallye" }[] = [
  { wert: "trocken", text: "Trocken", kurz: "Trocken", icon: "fa-sun", erklaert: "Normale Temperaturen, trockene Strecke" },
  { wert: "kuehl", text: "Trocken und kühl", kurz: "Kühl", icon: "fa-temperature-low", erklaert: "Strecke unter etwa 25 °C, zum Beispiel nachts" },
  { wert: "heiss", text: "Trocken und heiß", kurz: "Heiß", icon: "fa-temperature-high", erklaert: "Strecke über etwa 40 °C, die Reifen überhitzen leicht" },
  { wert: "feucht", text: "Feucht", kurz: "Feucht", icon: "fa-cloud-sun-rain", erklaert: "Wenig Wasser, die Strecke trocknet ab oder es nieselt" },
  { wert: "nass", text: "Nass", kurz: "Nass", icon: "fa-cloud-rain", erklaert: "Regenreifen nötig" },
  { wert: "regen", text: "Starkregen", kurz: "Starkregen", icon: "fa-cloud-showers-heavy", erklaert: "Viel Wasser, Pfützen und Aquaplaning" },
  { wert: "schnee", text: "Schnee und Eis", kurz: "Schnee", icon: "fa-snowflake", erklaert: "Winterrallye", nur: "rallye" },
];
export const RALLYE = new Set(["EA SPORTS WRC", "DiRT Rally 2.0", "Richard Burns Rally", "Assetto Corsa Rally"]);
export const wetterText = (w: unknown) => WETTER.find((x) => x.wert === w)?.text ?? "";

const NAHE: Record<Wetter, Wetter[]> = {
  trocken: ["trocken", "kuehl", "heiss"], kuehl: ["kuehl", "trocken"], heiss: ["heiss", "trocken"],
  feucht: ["feucht", "nass"], nass: ["nass", "regen", "feucht"], regen: ["regen", "nass"], schnee: ["schnee"],
};
/** Passt ein Setup zum gesuchten Wetter? 2 = genau, 1 = ähnlich, 0 = nein. Ältere Setups ohne Angabe zählen nur bei Art „Nass“ */
export function wetterPasst(gesucht: Wetter, hat: unknown, art?: unknown): 0 | 1 | 2 {
  const w = (WETTER.some((x) => x.wert === hat) ? hat : art === "Nass" ? "nass" : null) as Wetter | null;
  return !w ? 0 : w === gesucht ? 2 : NAHE[gesucht].includes(w) ? 1 : 0;
}

/** Wetterstufe aus den Messwerten: Nässe nach iRacing (1 trocken … 7 extrem nass), Streckentemperatur in °C */
export function wetterAus(naesse: number | null | undefined, streckeTemp: number | null | undefined): Wetter {
  if (naesse != null && naesse >= 6) return "regen";
  if (naesse != null && naesse >= 5) return "nass";
  if (naesse != null && naesse >= 3) return "feucht";
  return streckeTemp == null ? "trocken" : streckeTemp < 25 ? "kuehl" : streckeTemp > 40 ? "heiss" : "trocken";
}
