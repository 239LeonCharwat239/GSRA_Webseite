// Meldungen ohne Adressen und ohne Benutzernamen (Wunsch 01.01.): Technische Fehlertexte nennen oft die ganze Adresse
// einer Datei oder „C:\Users\<Name>\…“. Beides geht niemanden etwas an, der auf den Bildschirm oder in den Stream schaut.

/** Internetadressen entfernen und bei Windows-Pfaden den Teil bis einschließlich Benutzername weglassen */
export function ohnePfade(text: string): string {
  return text
    .replace(/\s*(?:for url\s*)?\(?\b(?:https?|wss?):\/\/[^\s"'<>“”„)]+\)?/gi, "")
    .replace(/(?:\\\\\?\\)?\b[a-z]:[\\/]+(?:users|benutzer)[\\/]+[^\\/:*?"<>|\r\n]+[\\/]+/gi, "")
    .replace(/ {2,}/g, " ")
    .trim();
}

/** Update-Fehler so, dass man weiß, was man tun kann */
export function updateFehler(e: unknown): string {
  const roh = typeof e === "string" ? e : e instanceof Error ? e.message : JSON.stringify(e) ?? "";
  if (/signature|minisign|verif/i.test(roh)) return "Die geladene Datei war beschädigt oder nicht echt und wurde verworfen.";
  if (/sending request|dns|connect|timed? ?out|network|offline/i.test(roh)) return "Keine Verbindung. Bitte prüfe dein Internet, die App versucht es später noch einmal.";
  if (/status|release json|404|50\d|decoding/i.test(roh)) return "Der Update-Dienst antwortet gerade nicht. Die App versucht es später noch einmal.";
  return ohnePfade(roh).replace(/\s+/g, " ").slice(0, 200) || "Unbekannter Fehler.";
}
