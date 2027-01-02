// Seiten, Funktionen und Einstellungen für die Hauptsuche (Wunsch 01.01.: „dass man alles finden kann“).
// Nur eigene Seiten. „worte“ sind Wörter, die Leute eintippen, auch englische; sie werden nie angezeigt.
// „tat“ öffnet etwas direkt hier; „?oeffnen=…“ öffnet es nach dem Laden (suche.ts).

export type Ziel = { titel: string; unter: string; icon: string; worte: string; href?: string; tat?: "sprache" | "mitteilungen"; /** nur mit Anmeldung sinnvoll */ konto?: true };

export const ZIELE: readonly Ziel[] = [
  // Seiten
  { titel: "Messenger", unter: "Chats, Gruppen und Foren", icon: "fa-comments", href: "messenger.html", worte: "chat nachricht schreiben dm whatsapp discord message groups" },
  { titel: "Rennkalender", unter: "Rennen, Countdown und Server-Passwörter", icon: "fa-flag-checkered", href: "kalender.html", worte: "termine events race calendar veranstaltung datum liga" },
  { titel: "Videos", unter: "Videos unserer Pro-Fahrer", icon: "fa-film", href: "videos.html", worte: "film youtube onboard" },
  { titel: "Setups", unter: "Setup Hub für alle Simulationen", icon: "fa-sliders", href: "setups.html", worte: "setup hub abstimmung einstellung auto pro setups" },
  { titel: "Setup hochladen", unter: "Setups teilen", icon: "fa-upload", href: "setups.html#setupUploadForm", konto: true, worte: "upload setup share teilen" },
  { titel: "Stint-Planer", unter: "Rennen mit Fahrern, Sprit und Reifen planen", icon: "fa-gas-pump", href: "stintplaner.html", worte: "strategie endurance langstrecke fahrerwechsel boxenstopp stint planner fuel strategy pit" },
  { titel: "GSRA-App", unter: "Telemetrie, Spotter und Funk am PC – herunterladen", icon: "fa-desktop", href: "app.html", worte: "download installieren windows programm telemetrie telemetry overlay anzeigen spotter install" },
  { titel: "Meine Runden", unter: "Vergleich, Diagramme und 3D – auch am Handy", icon: "fa-chart-line", href: "telemetrie/", konto: true, worte: "telemetrie rundenzeit laps telemetry vergleich analyse delta" },
  { titel: "Renningenieur", unter: "Deinen KI-Renningenieur einstellen und fragen", icon: "fa-headset", href: "renningenieur.html", worte: "ki ai race engineer stimme name sprache funk coach voice" },
  { titel: "Liveries", unter: "Lackierungen ansehen und ins Spiel legen", icon: "fa-palette", href: "liveries.html", worte: "lackierung design folierung skin paint livery wagenfarbe" },
  { titel: "Lackierung selbst gestalten", unter: "Werkstatt mit 3D-Ansicht", icon: "fa-paint-roller", href: "liveries.html?werkstatt", worte: "livery editor werkstatt malen erstellen design paint shop create" },
  { titel: "Painter finden", unter: "Lackierungen gestalten lassen", icon: "fa-brush", href: "liveries.html?tab=angebote", worte: "livery auftrag designer painter commission" },
  { titel: "Marktplatz", unter: "Hardware kaufen und verkaufen", icon: "fa-store", href: "marktplatz.html", worte: "kaufen verkaufen gebraucht lenkrad pedale wheelbase rig inserat anzeige marketplace sell buy" },
  { titel: "Coaching", unter: "Coach finden und Termin buchen", icon: "fa-chalkboard-user", href: "coaching.html", worte: "trainer training stunde buchen lernen lesson coach book" },
  { titel: "Nachschlagewerk", unter: "Motorsport- und Physik-Begriffe", icon: "fa-book", href: "nachschlagewerk.html", worte: "lexikon wiki begriffe glossar knowledge erklaerung" },
  { titel: "Hilfe-Center", unter: "So funktioniert die GSRA", icon: "fa-circle-question", href: "hilfe.html", worte: "hilfe support faq fragen anleitung help kontakt" },
  { titel: "Abos", unter: "Paddock, Pole und Alliance vergleichen", icon: "fa-crown", href: "abo.html", worte: "preis kosten premium mitgliedschaft pole alliance plan subscription price bezahlen upgrade" },
  { titel: "GSRA unterstützen", unter: "Freiwillig, einmalig oder monatlich", icon: "fa-heart", href: "unterstuetzen.html", worte: "spende spenden donate support trinkgeld" },
  // Konto und Einstellungen
  { titel: "Sprache und Einheiten", unter: "Deutsch oder Englisch, km/h oder mph", icon: "fa-globe", tat: "sprache", worte: "language english englisch deutsch german uebersetzen translate mph kmh fahrenheit meilen units miles" },
  { titel: "Mitteilungen", unter: "Meldungen auf diesem Gerät ein- oder ausschalten", icon: "fa-bell", tat: "mitteilungen", konto: true, worte: "push benachrichtigung benachrichtigungen notification ruhezeit stumm handy" },
  { titel: "Klingelton, Mikrofon und Kamera", unter: "Klänge und Geräte für Anrufe", icon: "fa-sliders", href: "messenger.html?oeffnen=anrufe", konto: true, worte: "ton klang sound ringtone anruf call mikro webcam kamera headset lautstaerke echo bildqualitaet datenvolumen settings" },
  { titel: "Termine und Kalender", unter: "Was steht an? Verabredungen aus deinen Chats", icon: "fa-calendar-days", href: "messenger.html?oeffnen=termine", konto: true, worte: "termin kalender verabredung meeting treffen event calendar appointment anruf planen uhrzeit" },
  { titel: "Meldungen und Entscheidungen", unter: "Stand deiner Meldungen, Einspruch einlegen", icon: "fa-flag", href: "messenger.html?oeffnen=meldungen", konto: true, worte: "melden report einspruch appeal verwarnung sperre ban gesperrt beschwerde" },
  { titel: "Profil bearbeiten", unter: "Bild, Name, Nation und Links", icon: "fa-user-gear", href: "dashboard.html#profil", konto: true, worte: "profilbild avatar fahrername name aendern username nation bio dashboard picture konto account" },
  { titel: "Meine Karriere", unter: "Stationen und Meilensteine", icon: "fa-road", href: "dashboard.html#karriere", konto: true, worte: "career timeline lebenslauf teams erfolge lizenz" },
  { titel: "Meine Inserate und Setups", unter: "Eigene Angebote verwalten", icon: "fa-tags", href: "dashboard.html#meins", konto: true, worte: "anzeige loeschen bearbeiten eigene listings my" },
  { titel: "Mein Abo und Team", unter: "Abo verwalten, Rechnungen, Team einladen", icon: "fa-users-gear", href: "dashboard.html#abo", konto: true, worte: "rechnung invoice zahlungsart kreditkarte alliance team mitglieder billing" },
  { titel: "Sicherheit", unter: "Passwort, Zwei-Faktor-Anmeldung und Geräte", icon: "fa-shield-halved", href: "dashboard.html#sicherheit", konto: true, worte: "passwort aendern password 2fa authenticator anmeldungen abmelden geraete security hacker sessions" },
  { titel: "Konto löschen", unter: "Im Dashboard unter „Sicherheit“", icon: "fa-user-xmark", href: "dashboard.html#sicherheit", konto: true, worte: "account delete loeschen entfernen daten dsgvo" },
  { titel: "Verträge kündigen", unter: "Abo, Unterstützung und mehr", icon: "fa-file-circle-xmark", href: "kuendigen.html", worte: "kuendigung abo beenden cancel subscription vertrag" },
  { titel: "Anmelden oder Konto erstellen", unter: "Login und Registrierung", icon: "fa-right-to-bracket", href: "login.html", worte: "login registrieren einloggen sign in up passwort vergessen account konto" },
  // Rechtliches
  { titel: "Datenschutz", unter: "Was mit deinen Daten passiert", icon: "fa-user-shield", href: "datenschutz.html", worte: "dsgvo gdpr privacy daten cookies" },
  { titel: "Nutzungsbedingungen", unter: "Regeln der GSRA", icon: "fa-file-contract", href: "nutzungsbedingungen.html", worte: "agb regeln terms rules" },
  { titel: "Impressum", unter: "Anbieter und Kontakt", icon: "fa-circle-info", href: "impressum.html", worte: "kontakt email adresse legal notice contact" },
];

// ---------------------------------------------------------------- Vergleichen
/** Klein, ohne Akzente; ä und ae zählen gleich */
export const normal = (s: string): string => s.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Höchstens ein Buchstabe falsch, zu viel, zu wenig oder zwei vertauscht */
export function fastGleich(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const ra = a.slice(i), rb = b.slice(i);
  return ra.slice(1) === rb.slice(1) || ra.slice(1) === rb || ra === rb.slice(1) || (ra[0] === rb[1] && ra[1] === rb[0] && ra.slice(2) === rb.slice(2));
}

const FUELL = new Set("wie was wo wer ich man mein meine meinen meiner kann den die das der dem ein eine einen zu im in am an auf fuer mit und oder ist sind geht mache machen aendern einstellen finden oeffnen bekomme gibt the a an my how to do i in on is can what where of change find open set".split(" "));

/** Wie gut passt ein Eintrag? 0 = gar nicht. Felder nach Wichtigkeit, das wichtigste zuerst; ab drei Suchwörtern darf eines fehlen */
export function passung(frage: string, felder: readonly string[]): number {
  const q = normal(frage).trim(), alle = q.split(/[^\p{L}\p{N}]+/u).filter(Boolean), sinn = alle.filter((w) => !FUELL.has(w)), worte = sinn.length ? sinn : alle;
  if (!worte.length) return 0;
  const texte = felder.map(normal);
  let punkte = 0, fehlt = 0;
  for (const w of worte) {
    let best = 0;
    texte.forEach((t, i) => {
      const wert = 10 / (i + 1), da = t.split(/[^\p{L}\p{N}]+/u);
      const hier = da.includes(w) ? wert * 1.5 : da.some((x) => x.startsWith(w)) ? wert * 1.2 : w.length >= 3 && (t.includes(w) || (w.length >= 6 && t.replace(/[- ]/g, "").includes(w))) ? wert : w.length >= 5 && i < 2 && da.some((x) => x.length >= 4 && fastGleich(x, w)) ? wert * 0.5 : 0;
      best = Math.max(best, hier);
    });
    if (!best && ++fehlt > (worte.length >= 3 ? 1 : 0)) return 0;
    punkte += best;
  }
  return punkte / worte.length + (texte[0].startsWith(q) ? 6 : texte[0].includes(q) ? 3 : 0);
}
