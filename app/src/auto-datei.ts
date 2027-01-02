// Automodelle aus Blender (Wünsche 22.12.: „3D-Automodelle nochmal überarbeiten“ und „zu jedem Auto aus iRacing … einen
// Prototypen bauen“). Gebaut werden sie mit werkzeuge/autos/: einzelne Autos nach ihrem Vorbild (ohne Schriftzüge und
// Markenzeichen) und allgemeine Bauformen für alle, die noch kein eigenes Modell haben. Hier werden die kleinen Dateien
// (autos/*.auto) geladen, geprüft und in das Format der Szene gebracht. Fehlt eine Datei oder ist sie kaputt, zeichnet die
// Szene das einfachere Modell aus automodelle.ts.
//
// Aufbau einer Datei (alles klein-endig): Kennung, Zahl der Ecken, der Dreiecke, der Dreiecke vor der Scheibe (Haube fürs
// Cockpit), der Werkstoffe; je Werkstoff Material-Nummer und Farbe; dann Ort (0,1 mm), Normale, Werkstoff und Himmelslicht je
// Ecke und drei Eckennummern je Dreieck. „GSA3“ (einzelne Autos) hängt die echten Maße an: masseLesen. Auf der Platte liegt
// das umsortiert und gepackt („GSZ1“, siehe werkzeuge/autos/packen.py): auspacken stellt genau diese Datei wieder her.
import type { AutoTyp, RadMass } from "./automodelle.ts";
import type { InnenMasse } from "./cockpit.ts";

/** Bauform: bei GT-Wagen nach der Lage des Motors – so unterscheiden sich die Autos auch innerhalb einer Klasse */
export type Bauform = "gt-front" | "gt-mitte" | "gt-heck" | "cup" | "prototyp" | "formel";
/** Autos mit eigenem Modell: Name der Datei und woran man das Auto erkennt (iRacing CarScreenName, klein geschrieben) */
const EINZELN = {
  "porsche-992-gt3r": /porsche.*gt3 r\b.*992/,
  "ferrari-296-gt3": /ferrari 296 gt3/,
  "bmw-m4-gt3": /bmw m4.* gt3/,
  "mercedes-amg-gt3": /mercedes.*amg gt3.*(2020|evo)/,
  "audi-r8-gt3-evo2": /audi r8 lms.*evo ii/,
  "lamborghini-huracan-gt3-evo": /lamborghini hurac.{1,2}n gt3/,
  "mclaren-720s-gt3-evo": /mclaren 720s gt3/,
  "corvette-z06-gt3r": /corvette z06 gt3/,
  "aston-martin-vantage-gt3-evo": /aston martin vantage gt3/,
  "ford-mustang-gt3": /ford mustang gt3/,
  "acura-nsx-gt3-evo": /(acura|honda) nsx gt3/,
  "lamborghini-temerario-gt3": /lamborghini temerario/,
  // GTE und GT3 der vorherigen Generation (nach den neuen GT3: die erste passende Zeile gilt)
  "porsche-911-gt3-r": /porsche.*gt3 r\b/,
  "porsche-911-rsr": /porsche.*\brsr\b/,
  "ferrari-488-gte": /ferrari 488 gte/,
  "ferrari-488-gt3": /ferrari 488 gt3/,
  "corvette-c8r": /corvette c8\.?r/,
  "bmw-m8-gte": /bmw m8/,
  "ford-gt-gte": /ford gt (gte|lm)|ford gt - 2017/,
  "mercedes-amg-gt3-2016": /mercedes.*amg gt3/,
  "audi-r8-lms-gt3": /audi r8/,
  "mclaren-mp4-12c-gt3": /mp4-?12c/,
  "bmw-z4-gt3": /bmw z4/,
  "ford-gt-gt3": /ford gt( ?r| ?-r| gt[23]|$)/,
  // GT1
  "corvette-c6r": /corvette c6\.?r/,
  "aston-martin-dbr9": /aston martin dbr9/,
  // GT4
  "bmw-m4-gt4-f82": /bmw m4.*gt4.*2018|bmw m4.*f82/,
  "bmw-m4-gt4": /bmw m4.*gt4/,
  "mercedes-amg-gt4": /mercedes.*gt4/,
  "aston-martin-vantage-gt4": /aston martin.*gt4/,
  "ford-mustang-gt4": /mustang gt4/,
  "mclaren-570s-gt4": /mclaren 570s/,
  "porsche-718-cayman-gt4": /cayman/,
  // Markenpokale
  "porsche-992-2-cup": /porsche.*\bcup\b.*992[ .-]2|porsche.*992[ .-]2.*\bcup\b/,
  "porsche-992-cup": /porsche.*\bcup\b.*992/,
  "porsche-991-cup": /porsche.*\bcup\b/,
  "ferrari-296-challenge": /ferrari 296 challenge/,
  "mazda-mx5-cup-2010": /mx-?5.*(2010|roadster)/,
  "mazda-mx5-cup": /mx-?5/,
  "toyota-gr86": /gr ?86/,
  "bmw-m2-racing": /bmw m2(?! cs).*(racing|g87)/,
  "bmw-m2-cs-racing": /bmw m2/,
  "renault-clio-cup": /clio/,
  // Tourenwagen (TCR)
  "audi-rs3-lms-tcr": /rs ?3 lms/,
  "honda-civic-tcr": /honda civic/,
  "hyundai-elantra-n-tcr": /hyundai (elantra|i30)/,
  "hyundai-veloster-n-tcr": /veloster/,
  // ältere Tourenwagen und Markenpokale (02.01.)
  "vw-jetta-tdi": /jetta/,
  "kia-optima": /kia optima/,
  "cadillac-cts-v": /cts-?v/,
  "ford-mustang-fr500s": /fr500s/,
  "pontiac-solstice": /solstice/,
  "audi-90-gto": /audi 90/,
  // brasilianische Stock Cars
  "stock-car-brasil-cruze": /stock ?car.*cruze/,
  "stock-car-brasil-corolla": /stock ?car.*corolla/,
  // amerikanische Prototypen vor der GTP-Zeit von heute
  "nissan-gtp-zx-t": /nissan gtp/,
  "corvette-c7-dp": /corvette c7.*(daytona|\bdp\b)/,
  "riley-mk-xx": /riley.*mk ?xx/,
  // Prototypen: GTP/Hypercar, LMP2, LMP3
  "porsche-963": /porsche 963/,
  "bmw-m-hybrid-v8": /bmw m hybrid/,
  "cadillac-v-series-r": /cadillac v-?series/,
  "acura-arx-06": /acura arx-?06/,
  "ferrari-499p": /ferrari 499p/,
  "aston-martin-valkyrie": /valkyrie/,
  // Le-Mans-Prototypen der LMP1-Zeit
  "porsche-919": /porsche.*\b919\b/,
  "audi-r18": /audi r18/,
  "hpd-arx-01c": /\barx[ -]?01/,
  // Offene Zweisitzer für die Rennstrecke
  "radical-sr10": /radical.*sr ?10/,
  "radical-sr8": /radical.*sr ?8/,
  "caterham-academy": /caterham.*academy/,
  "caterham-420r": /caterham/,
  "spec-racer-ford": /spec racer/,
  "dallara-p217": /dallara p217/,
  "ligier-js-p320": /ligier js ?p320/,
  // Australische Supercars der dritten Generation (ältere sehen anders aus)
  "supercars-camaro": /^(?=.*camaro)(?=.*(supercar|\bgen ?-?3\b))/,
  "supercars-mustang": /^(?=.*mustang)(?=.*\bgen ?-?3\b)/,
  // Euro NASCAR (Einheitskarosserie)
  "nascar-euro": /euro ?nascar|nascar.*euro/,
  // NASCAR Cup-Serie, Next Gen
  "nascar-camaro-zl1": /next ?gen.*camaro/,
  "nascar-mustang-dark-horse": /next ?gen.*mustang/,
  "nascar-camry-xse": /next ?gen.*camry/,
  // Ovalwagen: vierte NASCAR-Generation, ARCA, Late Models auf Asphalt (die Lehm-Fassungen stehen weiter unten)
  "nascar-gen4-monte-carlo": /^(?!.*1987).*monte carlo/,
  "nascar-gen4-taurus": /ford taurus/,
  "arca-chevrolet-ss": /\barca\b.*\bss\b/,
  "arca-ford-mustang": /\barca\b.*mustang/,
  "arca-toyota-camry": /\barca\b.*camry/,
  "super-late-model": /^(?!.*(dirt|outlaw)).*super late model/,
  "late-model-stock": /late model stock/,
  "tour-modified": /(tour|\bsk) modified/,
  "silver-crown": /silver crown/,
  "street-stock-eagle": /^(?!.*dirt).*street stock.*eagle/,
  "street-stock-casino": /^(?!.*dirt).*street stock.*casino/,
  "street-stock-panther": /^(?!.*dirt).*street stock/,
  // NASCAR Trucks und zweite Liga (O'Reilly, früher Xfinity); ältere Fassungen („Legacy“, Jahreszahl) sehen anders aus
  "nascar-truck-silverado": /^(?!.*(legacy|20[01]\d)).*silverado/,
  "nascar-truck-f150": /^(?!.*(legacy|20[01]\d)).*(truck|nascar).*\bf-?150\b/,
  "nascar-truck-tundra": /^(?!.*(legacy|20[01]\d)).*tundra/,
  "nascar-truck-ram": /^(?!.*(legacy|20[01]\d)).*(truck|nascar).*\bram\b/,
  "nascar-oreilly-camaro": /^(?!.*(legacy|20[01]\d)).*(o.?reilly|xfinity).*camaro/,
  "nascar-oreilly-mustang": /^(?!.*(legacy|20[01]\d)).*(o.?reilly|xfinity).*mustang/,
  "nascar-oreilly-supra": /^(?!.*(legacy|20[01]\d)).*(o.?reilly|xfinity).*supra/,
  // Formelwagen
  "fia-f4": /\bfia f4\b/,
  "super-formula-sf23": /\bsf ?23\b/,
  "dallara-ir18": /\bir-?18\b/,
  "dallara-f3": /\bdallara f3\b/,
  "super-formula-lights": /super formula lights/,
  "formula-renault-2-0": /formula renault 2|\bfr ?2\.0/,
  "formula-renault-3-5": /formula renault 3|\bfr ?3\.5/,
  "dallara-il-15": /\bil-?15\b|indy (nxt|lights)/,
  "indy-pro-2000": /indy pro 2000|\bpm-?18\b/,
  "usf-2000": /\busf ?2000/,
  "dallara-ir-01": /dallara ir-?01\b/,
  "dallara-ir-05": /dallara ir-?05\b/,
  "dallara-dw12": /\bdw-?12\b/,
  "pro-mazda": /(pro|star) mazda/,
  "mercedes-amg-w12": /mercedes.*\bw12\b/,
  "mercedes-amg-w13": /mercedes.*\bw13\b/,
  "mclaren-mp4-30": /mclaren.*mp4-?30/,
  "williams-fw31": /\bfw ?31\b/,
  "lotus-49": /lotus 49/,
  "lotus-79": /lotus 79/,
  "skip-barber-f2000": /skip barber/,
  "ray-ff1600": /\bff ?1600\b/,
  "formula-vee": /formula vee/,
  // Dirt: ohne Flügel jeweils vor der Fassung mit Flügeln (die erste passende Zeile gilt)
  "usac-sprint-410": /usac.*sprint|^(?!.*micro).*sprint car.*non.?wing|^(?!.*(micro|dirt)).*sprint car/,
  "dirt-sprint-410": /^(?!.*micro).*dirt.*sprint/,
  "dirt-micro-sprint-non-winged": /micro sprint.*non.?wing/,
  "dirt-micro-sprint": /micro sprint|outlaw micro/,
  "dirt-midget": /\bmidget\b/,
  "dirt-late-model": /dirt.*late model/,
  "dirt-ump-modified": /\bump\b.*modified/,
  "dirt-big-block-modified": /(big ?block|\b358\b).*modified/,
  "dirt-street-stock": /street stock/,
  "dirt-mini-stock": /mini stock/,
  "dirt-legends": /legends.*(ford|\b34\b)|legends (dirt )?car|dirt legends/,
  // Rallycross und Off-Road
  "fia-cross-car": /cross ?car/,
  "subaru-wrx-sti": /subaru.*wrx/,
  "ford-fiesta-rs-wrc": /ford fiesta/,
  "vw-beetle": /beetle/,
  "off-road-pro-2": /\bpro ?-?2\b/,
  "off-road-pro-4": /\bpro ?-?4\b/,
} as const satisfies Record<string, RegExp>;
export type Einzelauto = keyof typeof EINZELN;
export const EINZELAUTOS = Object.keys(EINZELN) as Einzelauto[];
export type AutoForm = Bauform | Einzelauto;
/** Wagen ohne Dach */
export const ohneDach = (f: AutoForm | undefined) => (!!f && /^(mazda-mx5|hpd-arx-01c|radical-|caterham-|spec-racer)/.test(f)) || imKaefig(f);
/** Einsitzer im Rohrkäfig: Fahrer, Sitz und Räder gehören wie beim Formelwagen zum Modell und sind immer zu sehen */
export const imKaefig = (f: AutoForm | undefined) => !!f && /^(usac-|dirt-(sprint|micro|midget)|fia-cross|silver-crown)/.test(f);
/** Vorderräder stehen frei neben der Haube: auch aus dem Cockpit zu sehen */
export const raederFrei = (f: AutoForm | undefined) => imKaefig(f) || (!!f && /^(dirt-(ump|big|legends)|caterham-|tour-modified)/.test(f));
/** Wagen, die ohne Scheiben fahren (Gitter oder nichts): die Fensterflächen bleiben offen */
export const ohneScheiben = (f: AutoForm | undefined) => !!f && /^(dirt-(late|ump|big|street|mini|legends)|off-road-|tour-modified)/.test(f);
export type Lenkradform = `lenkrad-${AutoTyp}`;
export type Felge = `felge-${number}`;
type Datei = AutoForm | Lenkradform | Felge;
/** Maße eines einzelnen Autos in Metern (y nach vorn, z nach oben) – die Szene stellt Räder, Kamera und Lenkrad danach */
export type AutoMasse = {
  vorn: RadMass; hinten: RadMass; halb: number; auge: { x: number; y: number; z: number }; lenkrad: { x: number; y: number; z: number; neigung: number };
  innen: Omit<InnenMasse, "form" | "fahrerX">;
  /** Startnummer: Seite [y0, y1, z0, z1] bei |x| von–bis, oben [halbe Breite, y0, y1, z ab] */
  seite: Vier; seiteX: [number, number]; dach: Vier;
  lichter: Array<[number, number, number]>; felge: Felge;
};
type Vier = [number, number, number, number];
/** ecken: zehn Werte wie in automodelle.ts; das Himmelslicht steckt im Nachkommateil der Material-Nummer (siehe LICHT_ANTEIL) */
export type AutoDatei = {
  ecken: Float32Array; folge: Uint32Array;
  /** nur die ersten haube Eckennummern: was man aus dem Cockpit sieht; ab glas: die Scheiben */
  haube: number; glas: number; masse?: AutoMasse;
};

/** Material + (1 − Himmelslicht) · LICHT_ANTEIL: ganze Zahlen (alle anderen Modelle) heißen volles Licht */
export const LICHT_ANTEIL = 0.9;
const MATERIALIEN = [0, 1, 4, 5, 9, 11, 12, 15];
const KOPF = 20, JE_WERKSTOFF = 4, JE_ECKE = 11, HOECHSTENS = 200_000, MASSE = 51, GROESSTE_DATEI = 6_000_000;
const EINZELN_KENNUNG = 0x47534133, GEPACKT_KENNUNG = 0x47535a31;

/** Bauform aus dem Namen des Autos (iRacing CarScreenName) und seiner Art */
export function bauformFuer(name: string | null | undefined, typ: AutoTyp): Bauform {
  if (typ !== "gt") return typ;
  const n = (name ?? "").toLowerCase();
  if (/cayman|718/.test(n)) return "gt-mitte";
  if (/porsche|\b911\b|\b99[12]\b|\bruf\b/.test(n)) return "gt-heck";
  if (/ferrari|lamborghini|hurac|mclaren|\br8\b|\bnsx\b|\bc8|z06|ford gt\b|\bmc20\b|maserati|lotus/.test(n)) return "gt-mitte";
  return "gt-front";
}

/** Modell für ein Auto: sein eigenes, sonst die passende Bauform */
export function autoForm(name: string | null | undefined, typ: AutoTyp): AutoForm {
  const n = (name ?? "").toLowerCase();
  for (const [form, muster] of Object.entries(EINZELN)) if (muster.test(n)) return form as Einzelauto;
  return bauformFuer(name, typ);
}

/** kleines Bild des Autos (gerechnet aus demselben Modell: app/werkzeuge/autobilder.ts) */
export const autoFoto = (form: AutoForm): string => new URL(`./autos/${form}.png`, import.meta.url).href;
/** dasselbe Auto von der Seite in GSRA-Farben: oben die Karosserie, darunter die Räder (app/werkzeuge/autoseiten.ts) */
export const autoSeite = (form: AutoForm): string => new URL(`./autos/seite-${form}.webp`, import.meta.url).href;
/** … und von oben, vorn ist oben */
export const autoOben = (form: AutoForm): string => new URL(`./autos/oben-${form}.webp`, import.meta.url).href;

/** angehängte Maße (Reihenfolge: masse_zahlen in werkzeuge/autos/bauen.py); null = unbrauchbar */
function masseLesen(z: Float32Array): AutoMasse | null {
  if (!z.every((x, i) => Number.isFinite(x) && Math.abs(x) < (i === MASSE - 1 ? 100 : 10))) return null; // Meter; zuletzt die Nummer der Felge
  const rad = (i: number): RadMass => ({ x: z[i], y: z[i + 1], r: z[i + 2], breite: z[i + 3] }), vier = (i: number): Vier => [z[i], z[i + 1], z[i + 2], z[i + 3]];
  const m: AutoMasse = {
    vorn: rad(0), hinten: rad(4), halb: z[8], auge: { x: z[9], y: z[10], z: z[11] }, lenkrad: { x: z[12], y: z[13], z: z[14], neigung: z[15] },
    innen: { hb: z[16], armZ: z[17], armY0: z[18], armY1: z[19], dachZ: z[20], dachY: z[21], saeuleX: z[22], saeuleEin: z[23], ...(z[26] > 0 ? { tafel: { y: z[24], z: z[25], breite: z[26] } } : {}) },
    seite: vier(27), seiteX: [z[31], z[32]], dach: vier(33), lichter: [0, 1, 2, 3].slice(0, z[37]).map((k) => [z[38 + k * 3], z[39 + k * 3], z[40 + k * 3]]), felge: `felge-${Math.round(z[50])}`,
  };
  return [m.vorn, m.hinten].every((r) => r.r > 0.15 && r.r < 0.8 && r.breite > 0.05) && m.halb > 0.8 ? m : null;
}

/** Scheiben (Werkstoff Glas, nicht das rote der Rückleuchten) ans Ende sortieren: durchsichtig gezeichnet werden sie zuletzt */
function scheibenAnsEnde(folge: Uint32Array, ab: number, scheibe: (ecke: number) => boolean): number {
  const fest: number[] = [], glas: number[] = [];
  for (let i = ab; i < folge.length; i += 3) (scheibe(folge[i]) ? glas : fest).push(folge[i], folge[i + 1], folge[i + 2]);
  folge.set(fest, ab);
  folge.set(glas, ab + fest.length);
  return ab + fest.length;
}

/** gepackte Datei wiederherstellen; ungepackte bleiben, wie sie sind. Nie mehr als GROESSTE_DATEI; null, wenn etwas nicht stimmt */
export async function auspacken(b: ArrayBuffer): Promise<ArrayBuffer | null> {
  if (b.byteLength < 8 || new DataView(b).getUint32(0, false) !== GEPACKT_KENNUNG) return b;
  const laenge = new DataView(b).getUint32(4, true);
  if (laenge < KOPF || laenge > GROESSTE_DATEI) return null;
  // Eckennummern brauchen gepackt drei statt zwei oder vier Byte: höchstens anderthalbmal so lang
  const grenze = laenge * 1.5 + 64, q = new Uint8Array(grenze);
  let lang = 0;
  const leser = new Blob([new Uint8Array(b, 8)]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
  for (;;) {
    const { done, value } = await leser.read();
    if (done) break;
    if (lang + value.length > grenze) { void leser.cancel(); return null; }
    q.set(value, lang);
    lang += value.length;
  }
  const k = new DataView(q.buffer), n = k.getUint32(4, true), nummern = k.getUint32(8, true) * 3, stoffe = k.getUint32(16, true);
  if (!n || n > HOECHSTENS || nummern > HOECHSTENS * 3 || stoffe > 64) return null;
  const einzeln = k.getUint32(0, false) === EINZELN_KENNUNG, kurz = n <= 65_536, vor = KOPF + stoffe * JE_WERKSTOFF;
  if (lang !== vor + n * JE_ECKE + nummern * 3 + (einzeln ? MASSE * 4 : 0)) return null;
  const ende = vor + n * JE_ECKE, ab = ende + ((4 - (ende % 4)) % 4), folgeEnde = ab + nummern * (kurz ? 2 : 4);
  if (laenge !== (einzeln ? folgeEnde + ((4 - (folgeEnde % 4)) % 4) + MASSE * 4 : folgeEnde)) return null;
  const aus = new Uint8Array(laenge), z = new DataView(aus.buffer);
  aus.set(q.subarray(0, vor));
  let p = vor;
  for (let a = 0; a < 3; a++, p += n * 2) {
    for (let i = 0, w = 0; i < n; i++) {
      const d = q[p + i] | (q[p + n + i] << 8);
      w = (w + ((d >>> 1) ^ -(d & 1))) & 0xffff;
      z.setUint16(vor + (i * 3 + a) * 2, w, true);
    }
  }
  for (let a = 0; a < 3; a++, p += n) for (let i = 0, w = 0; i < n; i++) aus[vor + n * 6 + i * 3 + a] = w = (w + q[p + i]) & 255;
  aus.set(q.subarray(p, p + n), vor + n * 9);
  p += n;
  for (let i = 0, w = 0; i < n; i++) aus[vor + n * 10 + i] = w = (w + q[p + i]) & 255;
  p += n;
  for (let i = 0, hoechste = 0; i < nummern; i++) {
    const nr = hoechste - (q[p + i] | (q[p + nummern + i] << 8) | (q[p + nummern * 2 + i] << 16));
    if (nr < 0 || nr >= n) return null;
    if (nr === hoechste) hoechste++;
    if (kurz) z.setUint16(ab + i * 2, nr, true); else z.setUint32(ab + i * 4, nr, true);
  }
  if (einzeln) aus.set(q.subarray(lang - MASSE * 4, lang), laenge - MASSE * 4);
  return aus.buffer;
}

/** Datei prüfen und in das Format der Szene bringen; null, wenn etwas nicht stimmt */
export function autoLesen(b: ArrayBuffer): AutoDatei | null {
  if (b.byteLength < KOPF) return null;
  const d = new DataView(b);
  // „GSA2“: Bauformen und „GSA3“: einzelne Autos mit Maßen, beide in 0,1 mm; „GSL2“: Lenkräder und Räder in 0,02 mm
  const kennung = d.getUint32(0, false), einzeln = kennung === EINZELN_KENNUNG, mass = kennung === 0x47534132 || einzeln ? 10_000 : kennung === 0x47534c32 ? 50_000 : 0;
  if (!mass) return null;
  const n = d.getUint32(4, true), dreiecke = d.getUint32(8, true), haube = d.getUint32(12, true), stoffe = d.getUint32(16, true);
  if (!n || !dreiecke || n > HOECHSTENS || dreiecke > HOECHSTENS || haube > dreiecke || !stoffe || stoffe > 64) return null;
  const kurz = n <= 65_536, vor = KOPF + stoffe * JE_WERKSTOFF, ende = vor + n * JE_ECKE, folgeAb = ende + ((4 - (ende % 4)) % 4);
  const folgeEnde = folgeAb + dreiecke * 3 * (kurz ? 2 : 4), masseAb = folgeEnde + ((4 - (folgeEnde % 4)) % 4);
  if (b.byteLength !== (einzeln ? masseAb + MASSE * 4 : folgeEnde)) return null;
  const masse = einzeln ? masseLesen(new Float32Array(b, masseAb, MASSE)) : undefined;
  if (masse === null) return null;
  const farben = new Uint8Array(b, KOPF, stoffe * JE_WERKSTOFF), norm = new Int8Array(b, vor + n * 6, n * 3), stoff = new Uint8Array(b, vor + n * 9, n), licht = new Uint8Array(b, vor + n * 10, n);
  for (let s = 0; s < stoffe; s++) if (!MATERIALIEN.includes(farben[s * 4])) return null;
  const ecken = new Float32Array(n * 10);
  for (let i = 0; i < n; i++) {
    const o = i * 10, s = stoff[i] * 4;
    if (stoff[i] >= stoffe) return null;
    for (let k = 0; k < 3; k++) ecken[o + k] = d.getInt16(vor + (i * 3 + k) * 2, true) / mass;
    const nx = norm[i * 3], ny = norm[i * 3 + 1], nz = norm[i * 3 + 2], l = Math.hypot(nx, ny, nz) || 1;
    ecken[o + 3] = nx / l;
    ecken[o + 4] = ny / l;
    ecken[o + 5] = l === 1 && !nx && !ny && !nz ? 1 : nz / l;
    for (let k = 0; k < 3; k++) ecken[o + 6 + k] = farben[s + 1 + k] / 255;
    ecken[o + 9] = farben[s] + (1 - licht[i] / 255) * LICHT_ANTEIL;
  }
  const folge = Uint32Array.from(kurz ? new Uint16Array(b, folgeAb, dreiecke * 3) : new Uint32Array(b, folgeAb, dreiecke * 3));
  for (let i = 0; i < folge.length; i++) if (folge[i] >= n) return null;
  const klar = scheibenAnsEnde(folge, haube * 3, (i) => { const s = stoff[i] * 4; return farben[s] === 4 && farben[s + 1] < 70; });
  return { ecken, folge, haube: haube * 3, glas: klar, ...(masse ? { masse } : {}) };
}

const geladen = new Map<Datei, AutoDatei | null | "laedt">();
/** Laden anstoßen; true = fertig (oder es gibt nichts zu laden). Bei einzelnen Autos gehören ihre Felgen dazu. */
export function autoBereit(form: Datei): boolean {
  const da = geladen.get(form);
  if (da !== undefined) return da !== "laedt" && (!da?.masse || autoBereit(da.masse.felge));
  if (typeof fetch !== "function") { geladen.set(form, null); return true; }
  geladen.set(form, "laedt");
  // (diese Schreibweise kennt Vite: beim Bauen nimmt es alle Dateien aus autos/ mit)
  const url = new URL(`./autos/${form}.auto`, import.meta.url).href;
  // höchstens vier Sekunden warten – dann geht es mit dem einfacheren Modell los
  void fetch(url, { signal: AbortSignal.timeout(4000) }).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then(auspacken)
    .then((b) => { geladen.set(form, b && autoLesen(b)); })
    .catch(() => { geladen.set(form, null); });
  return false;
}
/** geladenes Modell oder null (noch nicht da, fehlt, kaputt) */
export function autoFuer(form: Datei | undefined): AutoDatei | null {
  if (!form) return null;
  if (!geladen.has(form)) autoBereit(form);
  const da = geladen.get(form);
  return da && da !== "laedt" ? da : null;
}
