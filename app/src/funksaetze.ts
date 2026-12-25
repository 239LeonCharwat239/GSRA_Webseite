// Kurze feste Funksprüche in allen 28 Sprachen (Fund 21.12.): Name, Start, letzte Runde, „gern“. Sachlich – sie sagen,
// was gerade passiert, ohne Anfeuern und ohne Floskeln („Es ist grün, auf geht's“ ergab am Funk keinen Sinn).
// Seit 22.12. auch die neue schnellste Runde im Feld (schnellste-runde.ts): von einem anderen oder von dir selbst.
type Satz = { name: string; start: string; letzte: string; gern: string; schnellste: string; schnellsteDu: string };

export const FUNKSAETZE: Record<string, Satz> = {
  de: { name: "Hier ist {name}, dein Renningenieur.", start: "Grüne Flagge, das Rennen läuft.", letzte: "Letzte Runde.", gern: "Gern.", schnellste: "Neue schnellste Runde: {wer}, {zeit}.", schnellsteDu: "Das ist die schnellste Runde im Feld." },
  en: { name: "I'm {name}, your race engineer.", start: "Green flag, the race is on.", letzte: "Last lap.", gern: "No problem.", schnellste: "New fastest lap: {wer}, {zeit}.", schnellsteDu: "That's the fastest lap in the field." },
  es: { name: "Soy {name}, tu ingeniero de pista.", start: "Bandera verde, la carrera está en marcha.", letzte: "Última vuelta.", gern: "De nada.", schnellste: "Nueva vuelta rápida: {wer}, {zeit}.", schnellsteDu: "Es la vuelta más rápida de todos." },
  fr: { name: "Je suis {name}, ton ingénieur de course.", start: "Drapeau vert, la course est lancée.", letzte: "Dernier tour.", gern: "De rien.", schnellste: "Nouveau meilleur tour : {wer}, {zeit}.", schnellsteDu: "C'est le meilleur tour du plateau." },
  it: { name: "Sono {name}, il tuo ingegnere di pista.", start: "Bandiera verde, la gara è iniziata.", letzte: "Ultimo giro.", gern: "Prego.", schnellste: "Nuovo giro veloce: {wer}, {zeit}.", schnellsteDu: "È il giro più veloce di tutti." },
  pt: { name: "Sou {name}, o teu engenheiro de corrida.", start: "Bandeira verde, a corrida começou.", letzte: "Última volta.", gern: "De nada.", schnellste: "Nova volta mais rápida: {wer}, {zeit}.", schnellsteDu: "É a volta mais rápida de todos." },
  nl: { name: "Ik ben {name}, je race-engineer.", start: "Groene vlag, de race is begonnen.", letzte: "Laatste ronde.", gern: "Graag gedaan.", schnellste: "Nieuwe snelste ronde: {wer}, {zeit}.", schnellsteDu: "Dat is de snelste ronde van het veld." },
  pl: { name: "Jestem {name}, twój inżynier wyścigowy.", start: "Zielona flaga, wyścig trwa.", letzte: "Ostatnie okrążenie.", gern: "Nie ma sprawy.", schnellste: "Nowe najszybsze okrążenie: {wer}, {zeit}.", schnellsteDu: "To najszybsze okrążenie w stawce." },
  ru: { name: "Я {name}, твой гоночный инженер.", start: "Зелёный флаг, гонка началась.", letzte: "Последний круг.", gern: "Пожалуйста.", schnellste: "Новый быстрейший круг: {wer}, {zeit}.", schnellsteDu: "Это быстрейший круг среди всех." },
  uk: { name: "Я {name}, твій гоночний інженер.", start: "Зелений прапор, гонка почалася.", letzte: "Останнє коло.", gern: "Будь ласка.", schnellste: "Нове найшвидше коло: {wer}, {zeit}.", schnellsteDu: "Це найшвидше коло серед усіх." },
  sv: { name: "Jag är {name}, din tävlingsingenjör.", start: "Grön flagg, loppet är igång.", letzte: "Sista varvet.", gern: "Varsågod.", schnellste: "Nytt snabbaste varv: {wer}, {zeit}.", schnellsteDu: "Det är fältets snabbaste varv." },
  da: { name: "Jeg er {name}, din løbsingeniør.", start: "Grønt flag, løbet er i gang.", letzte: "Sidste omgang.", gern: "Det var så lidt.", schnellste: "Ny hurtigste omgang: {wer}, {zeit}.", schnellsteDu: "Det er feltets hurtigste omgang." },
  fi: { name: "Olen {name}, kilpailuinsinöörisi.", start: "Vihreä lippu, kisa on käynnissä.", letzte: "Viimeinen kierros.", gern: "Ole hyvä.", schnellste: "Uusi nopein kierros: {wer}, {zeit}.", schnellsteDu: "Se on koko kentän nopein kierros." },
  cs: { name: "Jsem {name}, tvůj závodní inženýr.", start: "Zelená vlajka, závod běží.", letzte: "Poslední kolo.", gern: "Není zač.", schnellste: "Nové nejrychlejší kolo: {wer}, {zeit}.", schnellsteDu: "To je nejrychlejší kolo ze všech." },
  sk: { name: "Som {name}, tvoj závodný inžinier.", start: "Zelená vlajka, preteky bežia.", letzte: "Posledné kolo.", gern: "Nie je za čo.", schnellste: "Nové najrýchlejšie kolo: {wer}, {zeit}.", schnellsteDu: "To je najrýchlejšie kolo zo všetkých." },
  sl: { name: "Jaz sem {name}, tvoj dirkaški inženir.", start: "Zelena zastava, dirka poteka.", letzte: "Zadnji krog.", gern: "Ni za kaj.", schnellste: "Nov najhitrejši krog: {wer}, {zeit}.", schnellsteDu: "To je najhitrejši krog med vsemi." },
  hr: { name: "Ja sam {name}, tvoj trkaći inženjer.", start: "Zelena zastava, utrka je počela.", letzte: "Zadnji krug.", gern: "Nema na čemu.", schnellste: "Novi najbrži krug: {wer}, {zeit}.", schnellsteDu: "To je najbrži krug od svih." },
  hu: { name: "{name} vagyok, a versenymérnököd.", start: "Zöld zászló, elindult a verseny.", letzte: "Utolsó kör.", gern: "Szívesen.", schnellste: "Új leggyorsabb kör: {wer}, {zeit}.", schnellsteDu: "Ez a mezőny leggyorsabb köre." },
  ro: { name: "Sunt {name}, inginerul tău de cursă.", start: "Steag verde, cursa a început.", letzte: "Ultimul tur.", gern: "Cu plăcere.", schnellste: "Nou cel mai rapid tur: {wer}, {zeit}.", schnellsteDu: "Este cel mai rapid tur dintre toți." },
  bg: { name: "Аз съм {name}, твоят състезателен инженер.", start: "Зелен флаг, състезанието започна.", letzte: "Последна обиколка.", gern: "Моля.", schnellste: "Нова най-бърза обиколка: {wer}, {zeit}.", schnellsteDu: "Това е най-бързата обиколка от всички." },
  el: { name: "Είμαι ο/η {name}, μηχανικός αγώνα σου.", start: "Πράσινη σημαία, ο αγώνας ξεκίνησε.", letzte: "Τελευταίος γύρος.", gern: "Παρακαλώ.", schnellste: "Νέος ταχύτερος γύρος: {wer}, {zeit}.", schnellsteDu: "Είναι ο ταχύτερος γύρος όλων." },
  et: { name: "Mina olen {name}, sinu võistlusinsener.", start: "Roheline lipp, sõit käib.", letzte: "Viimane ring.", gern: "Pole tänu väärt.", schnellste: "Uus kiireim ring: {wer}, {zeit}.", schnellsteDu: "See on kõigi kiireim ring." },
  lv: { name: "Es esmu {name}, tavs sacīkšu inženieris.", start: "Zaļais karogs, sacīkstes ir sākušās.", letzte: "Pēdējais aplis.", gern: "Lūdzu.", schnellste: "Jauns ātrākais aplis: {wer}, {zeit}.", schnellsteDu: "Tas ir ātrākais aplis no visiem." },
  lt: { name: "Aš {name}, tavo lenktynių inžinierius.", start: "Žalia vėliava, lenktynės prasidėjo.", letzte: "Paskutinis ratas.", gern: "Prašom.", schnellste: "Naujas greičiausias ratas: {wer}, {zeit}.", schnellsteDu: "Tai greičiausias ratas iš visų." },
  mt: { name: "Jien {name}, l-inġinier tat-tiġrija tiegħek.", start: "Bandiera ħadra, it-tiġrija bdiet.", letzte: "L-aħħar dawra.", gern: "M'hemmx imniex.", schnellste: "L-aktar dawra mgħaġġla ġdida: {wer}, {zeit}.", schnellsteDu: "Din hija l-aktar dawra mgħaġġla minn kulħadd." },
  tr: { name: "Ben {name}, yarış mühendisin.", start: "Yeşil bayrak, yarış başladı.", letzte: "Son tur.", gern: "Rica ederim.", schnellste: "Yeni en hızlı tur: {wer}, {zeit}.", schnellsteDu: "Bu, herkesin en hızlı turu." },
  zh: { name: "我是{name}，你的比赛工程师。", start: "绿旗，比赛开始了。", letzte: "最后一圈。", gern: "不客气。", schnellste: "新的最快圈：{wer}，{zeit}。", schnellsteDu: "这是全场最快圈。" },
  ja: { name: "{name}です。あなたのレースエンジニアです。", start: "グリーンフラッグ、レース開始。", letzte: "ファイナルラップ。", gern: "どういたしまして。", schnellste: "ファステストラップ更新：{wer}、{zeit}。", schnellsteDu: "全体のファステストラップです。" },
};

/** „Neue schnellste Runde: Becker, 1:34,212, 0,42 schneller als deine Bestzeit.“ */
export function schnellsteSatz(code: string, wer: string, zeit: string, schnellerAlsDu: number | null): string {
  const satz = (FUNKSAETZE[code] ?? FUNKSAETZE.de).schnellste.replace("{wer}", wer).replace("{zeit}", zeit);
  if (schnellerAlsDu == null || schnellerAlsDu < 0.005) return satz;
  if (code === "de") return `${satz.slice(0, -1)}, ${schnellerAlsDu.toFixed(2).replace(".", ",")} schneller als deine Bestzeit.`;
  if (code === "en") return `${satz.slice(0, -1)}, ${schnellerAlsDu.toFixed(2)} quicker than your best.`;
  return satz;
}

/** „Deine Vorderreifen lassen nach.“ (reifen-stint.ts): vorn | hinten | alle | Rest des Satzes */
export const REIFENSAETZE: Record<string, string> = {
  de: "Deine Vorderreifen|Deine Hinterreifen|Deine Reifen| lassen nach.",
  en: "Your front tyres|Your rear tyres|Your tyres| are going off.",
  es: "Tus neumáticos delanteros|Tus neumáticos traseros|Tus neumáticos| pierden agarre.",
  fr: "Tes pneus avant|Tes pneus arrière|Tes pneus| perdent de l'adhérence.",
  it: "Le tue gomme anteriori|Le tue gomme posteriori|Le tue gomme| stanno perdendo aderenza.",
  pt: "Os teus pneus dianteiros|Os teus pneus traseiros|Os teus pneus| estão a perder aderência.",
  nl: "Je voorbanden|Je achterbanden|Je banden| verliezen grip.",
  pl: "Twoje przednie opony|Twoje tylne opony|Twoje opony| tracą przyczepność.",
  ru: "Твои передние шины|Твои задние шины|Твои шины| теряют сцепление.",
  uk: "Твої передні шини|Твої задні шини|Твої шини| втрачають зчеплення.",
  sv: "Dina framdäck|Dina bakdäck|Dina däck| tappar grepp.",
  da: "Dine fordæk|Dine bagdæk|Dine dæk| mister greb.",
  fi: "Eturenkaasi|Takarenkaasi|Renkaasi| menettävät pitoa.",
  cs: "Tvé přední pneumatiky|Tvé zadní pneumatiky|Tvé pneumatiky| ztrácejí přilnavost.",
  sk: "Tvoje predné pneumatiky|Tvoje zadné pneumatiky|Tvoje pneumatiky| strácajú priľnavosť.",
  sl: "Tvoje sprednje pnevmatike|Tvoje zadnje pnevmatike|Tvoje pnevmatike| izgubljajo oprijem.",
  hr: "Tvoje prednje gume|Tvoje stražnje gume|Tvoje gume| gube prianjanje.",
  hu: "Az első gumijaid|A hátsó gumijaid|A gumijaid| veszítik a tapadást.",
  ro: "Anvelopele tale din față|Anvelopele tale din spate|Anvelopele tale| pierd aderență.",
  bg: "Предните ти гуми|Задните ти гуми|Гумите ти| губят сцепление.",
  el: "Τα μπροστινά σου λάστιχα|Τα πίσω σου λάστιχα|Τα λάστιχά σου| χάνουν πρόσφυση.",
  et: "Sinu esirehvid|Sinu tagarehvid|Sinu rehvid| kaotavad haardumist.",
  lv: "Tavas priekšējās riepas|Tavas aizmugurējās riepas|Tavas riepas| zaudē saķeri.",
  lt: "Tavo priekinės padangos|Tavo galinės padangos|Tavo padangos| praranda sukibimą.",
  mt: "It-tajers ta' quddiem|It-tajers ta' wara|It-tajers| qed jitilfu l-grip.",
  tr: "Ön lastiklerin|Arka lastiklerin|Lastiklerin| tutuşunu kaybediyor.",
  zh: "你的前轮胎|你的后轮胎|你的轮胎|抓地力在下降。",
  ja: "フロントタイヤ|リアタイヤ|タイヤ|のグリップが落ちてきている。",
};
export function reifenSatz(code: string, achse: "vorn" | "hinten" | "alle"): string {
  const t = (REIFENSAETZE[code] ?? REIFENSAETZE.de).split("|");
  return t[achse === "vorn" ? 0 : achse === "hinten" ? 1 : 2] + t[3];
}

export const funksatz = (code: string, k: keyof Satz, name = ""): string => (FUNKSAETZE[code] ?? FUNKSAETZE.de)[k].replace("{name}", name);
