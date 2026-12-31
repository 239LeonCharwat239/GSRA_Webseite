// Sätze und Antwortwörter für Anrufe in allen Sprachen des Renningenieurs (anruf-ansage.ts). Eigene Datei, nicht in ansagen.ts:
// Die Sätze enthalten einen Namen, eine fertige Aufnahme davon kann es nicht geben.

type Texte = Record<string, string>;
/** Ansage und Frage; {name} = wer anruft */
export const RUFT: Record<string, [satz: string, frage: string]> = {
  de: ["{name} ruft dich an.", "Soll ich annehmen?"], en: ["{name} is calling you.", "Shall I answer?"],
  es: ["Te llama {name}.", "¿Contesto?"], fr: ["{name} t'appelle.", "Je décroche ?"],
  it: ["Ti chiama {name}.", "Rispondo?"], pt: ["{name} está a ligar-te.", "Atendo?"],
  nl: ["{name} belt je.", "Zal ik opnemen?"], pl: ["Dzwoni {name}.", "Odebrać?"],
  ru: ["Тебе звонит {name}.", "Ответить?"], uk: ["Тобі телефонує {name}.", "Відповісти?"],
  sv: ["{name} ringer dig.", "Ska jag svara?"], da: ["{name} ringer til dig.", "Skal jeg svare?"],
  fi: ["{name} soittaa sinulle.", "Vastaanko?"], cs: ["Volá ti {name}.", "Mám to vzít?"],
  sk: ["Volá ti {name}.", "Mám to zdvihnúť?"], sl: ["Kliče te {name}.", "Naj se oglasim?"],
  hr: ["Zove te {name}.", "Da se javim?"], hu: ["{name} hív téged.", "Felvegyem?"],
  ro: ["Te sună {name}.", "Să răspund?"], bg: ["Обажда ти се {name}.", "Да вдигна ли?"],
  el: ["Σε καλεί: {name}.", "Να απαντήσω;"], et: ["{name} helistab sulle.", "Kas võtan vastu?"],
  lv: ["Tev zvana {name}.", "Vai atbildēt?"], lt: ["Tau skambina {name}.", "Atsiliepti?"],
  mt: ["Qed iċempillek {name}.", "Nirrispondi?"], tr: ["{name} seni arıyor.", "Açayım mı?"],
  zh: ["{name}来电。", "要接听吗？"], ja: ["{name}さんから電話です。", "出ますか？"],
};
export const ZURUECK: Texte = {
  de: "Da bin ich wieder.", en: "I'm back with you.", es: "Ya estoy de vuelta.", fr: "Me revoilà.", it: "Eccomi di nuovo.", pt: "Estou de volta.",
  nl: "Ik ben er weer.", pl: "Już jestem z powrotem.", ru: "Я снова на связи.", uk: "Я знову на зв'язку.", sv: "Jag är tillbaka.", da: "Jeg er tilbage.",
  fi: "Täällä taas.", cs: "Jsem zpátky.", sk: "Som späť.", sl: "Spet sem tu.", hr: "Opet sam tu.", hu: "Itt vagyok újra.", ro: "Am revenit.",
  bg: "Отново съм на линия.", el: "Επέστρεψα.", et: "Olen tagasi.", lv: "Esmu atpakaļ.", lt: "Aš vėl čia.", mt: "Erġajt hawn.", tr: "Geri döndüm.",
  zh: "我回来了。", ja: "戻りました。",
};
export const ABGELEHNT: Texte = {
  de: "Alles klar, ich lehne ab.", en: "Copy, declining.", es: "Entendido, la rechazo.", fr: "Compris, je refuse.", it: "Ricevuto, rifiuto.",
  pt: "Entendido, recuso.", nl: "Begrepen, ik weiger.", pl: "Jasne, odrzucam.", ru: "Понял, отклоняю.", uk: "Зрозумів, відхиляю.", sv: "Okej, jag avvisar.",
  da: "Modtaget, jeg afviser.", fi: "Selvä, hylkään.", cs: "Jasně, odmítám.", sk: "Jasné, odmietam.", sl: "Razumem, zavračam.", hr: "U redu, odbijam.",
  hu: "Rendben, elutasítom.", ro: "Am înțeles, resping.", bg: "Разбрано, отказвам.", el: "Εντάξει, απορρίπτω.", et: "Selge, keeldun.", lv: "Skaidrs, noraidu.",
  lt: "Supratau, atmetu.", mt: "Mifhum, nirrifjuta.", tr: "Tamam, reddediyorum.", zh: "好的，已拒绝。", ja: "了解、拒否します。",
};

// Antworten, klein geschrieben, als regulärer Ausdruck. „Nein“ wird zuerst geprüft („nicht annehmen“, „不接“).
export const JA: Texte = {
  de: "ja+|jo|jep|jap|klar|gerne?|annehmen|nimm|geh ran|rangehen|verbinden?|okay|ok", en: "yes|yeah|yep|sure|accept|answer|take it|pick (it )?up|okay|ok",
  es: "s[ií]|contesta|acepta|claro|vale", fr: "oui|ouais|d[ée]croche|accepte|r[ée]ponds|d'accord", it: "s[iì]|rispondi|accetta|certo|va bene",
  pt: "sim|atende|aceita|claro", nl: "ja|neem op|opnemen|accepteer|graag", pl: "tak|odbierz|dawaj|dobrze", ru: "да|ответь|прими|бери|давай",
  uk: "так|відповідай|прийми|бери|давай", sv: "ja|jo|svara|ta det", da: "ja|jo|svar|tag den", fi: "kyllä|joo|vastaa", cs: "ano|jo|vezmi|přijmi|jasně",
  sk: "áno|hej|zdvihni|prijmi|jasné", sl: "ja|da|oglasi|sprejmi", hr: "da|javi|prihvati", hu: "igen|vedd fel|fogadd", ro: "da|răspunde|acceptă",
  bg: "да|вдигни|приеми", el: "ναι|απάντησε|δέξου", et: "jah|jaa|vasta|võta vastu", lv: "jā|atbildi|pieņem", lt: "taip|atsiliepk|priimk",
  mt: "iva|irrispondi|aċċetta", tr: "evet|aç|kabul", zh: "接|好|是|可以", ja: "はい|出て|出る|うん|お願い",
};
export const NEIN: Texte = {
  de: "nein|nee|nö|nicht|ablehnen|lehn|später|weg|wegdrücken", en: "no|nope|not|don't|decline|reject|ignore|later",
  es: "no|rechaza|cuelga|luego|despu[ée]s", fr: "non|refuse|raccroche|plus tard|pas", it: "no|non|rifiuta|dopo", pt: "n[ãa]o|recusa|depois",
  nl: "nee|weiger|niet|later", pl: "nie|odrzuć|później", ru: "нет|не|отклони|потом|позже", uk: "ні|не|відхили|потім|пізніше", sv: "nej|avvisa|inte|senare",
  da: "nej|afvis|ikke|senere", fi: "ei|hylkää|älä|myöhemmin", cs: "ne|nechci|odmítni|později", sk: "nie|nechcem|odmietni|neskôr", sl: "ne|zavrni|pozneje",
  hr: "ne|odbij|kasnije", hu: "nem|ne|utasítsd|később", ro: "nu|respinge|mai târziu", bg: "не|откажи|по-късно", el: "όχι|μην|απόρριψε|αργότερα",
  et: "ei|keeldu|hiljem", lv: "nē|noraidi|vēlāk", lt: "ne|atmesk|vėliau", mt: "le|irrifjuta|wara", tr: "hayır|reddet|sonra|açma",
  zh: "不|拒|别|等", ja: "いいえ|いや|拒否|後で|だめ|出ない",
};
export const AUFLEGEN: Texte = {
  de: "auflegen|leg auf|aufhängen|anruf beenden|beende den anruf", en: "hang up|end (the )?call", es: "cuelga|colgar", fr: "raccroche|raccrocher",
  it: "riaggancia|chiudi la chiamata", pt: "desliga|desligar", nl: "hang op|ophangen", pl: "rozłącz|zakończ rozmowę", ru: "повесь трубку|заверши звонок",
  uk: "поклади слухавку|заверши дзвінок", sv: "lägg på|avsluta samtalet", da: "læg på|afslut opkaldet", fi: "katkaise|lopeta puhelu", cs: "zavěs|ukonči hovor",
  sk: "zavesiť|zlož|ukonči hovor", sl: "odloži|končaj klic", hr: "poklopi|prekini poziv", hu: "tedd le|bontsd a hívást", ro: "închide|închide apelul",
  bg: "затвори|прекрати разговора", el: "κλείσε|τερμάτισε", et: "lõpeta kõne|pane ära", lv: "beidz zvanu|noliec", lt: "baik skambutį|padėk ragelį",
  mt: "aqta|għalaq", tr: "kapat|telefonu kapat", zh: "挂断|挂了", ja: "切って|電話を切",
};

/** Alle Sprachen vollständig, alle Ausdrücke gültig? Antwort: was fehlt (für Tests) */
export function ansagePruefen(sprachen: string[]): string[] {
  const fehlt: string[] = [];
  for (const s of sprachen) {
    for (const [n, t] of Object.entries({ ZURUECK, ABGELEHNT, JA, NEIN, AUFLEGEN })) {
      if (!t[s]) fehlt.push(`${n}.${s}`);
      else try { new RegExp(t[s], "u"); } catch { if (n === "JA" || n === "NEIN" || n === "AUFLEGEN") fehlt.push(`${n}.${s} ungültig`); }
    }
    if (!RUFT[s]?.[0]?.includes("{name}") || !RUFT[s][1]) fehlt.push(`RUFT.${s}`);
  }
  return fehlt;
}
