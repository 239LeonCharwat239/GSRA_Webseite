// Rennbericht nach der Sitzung – das, was ein Renningenieur nach dem Rennen mit dir bespricht:
//  * Konstanz deiner Runden, Ideal-Runde aus deinen besten Abschnitten
//  * wo du im Schnitt Zeit lässt (Kurve für Kurve gegen deine Bestzeit) – mit dem passenden Tipp
//  * Plätze gutgemacht oder verloren, Zweikämpfe: mit wem, wie lange, wo überholt wurde
//  * Sprit und Boxenstopps
// Alles in kurzen Sätzen („Kurz gesagt“) und als Zahlen zum Nachsehen. Später formuliert der KI-Renningenieur
// daraus die Nachbesprechung – die Fakten bleiben dieselben (nichts wird erfunden).

import { gruppe } from "./naesse.ts";
import type { Feld, FahrerInfo } from "./typen.ts";
import type { Runde } from "./runden.ts";
import { abtasten, kurvenFinden, kurveText, vergleichen, zahl, RASTER, type Kurve, type Spur } from "./analyse.ts";
import { verbrauchProRunde } from "./sprit.ts";
import { Verkehrsbeobachter, verkehrAuswerten, type Verkehrsanalyse } from "./verkehr.ts";

const NAH = 1.0; // Sekunden: darunter gilt ein Auto als „im Zweikampf“
const PAUSE = 8; // Sekunden weiter weg, bis ein Zweikampf als beendet gilt
const MIN_DAUER = 10; // Sekunden – kürzere Begegnungen sind kein Zweikampf (außer es wurde überholt)
const ZUSAMMEN = 45; // Sekunden – neuer Kontakt mit demselben Auto kurz danach gehört zum selben Zweikampf

export type Ueberholung = { zeit: number; anteil: number; ichVorbei: boolean };
export type Zweikampf = { idx: number; von: number; bis: number; minAbstand: number; ueberholungen: Ueberholung[] };
type Offen = Zweikampf & { zuletzt: number; vorzeichen: number };

/** Beobachtet das Feld (viermal pro Sekunde) und merkt sich Plätze und Zweikämpfe */
export class Rennbeobachter {
  startPlatz: number | null = null;
  /** Startplatz in der eigenen Klasse */
  startKlasse: number | null = null;
  platz: number | null = null;
  readonly kaempfe: Zweikampf[] = [];
  /** Verkehr je Runde (Rennanalyse: Verkehr gegenüber freier Fahrt) */
  readonly verkehr = new Verkehrsbeobachter();
  private offen = new Map<number, Offen>();
  private letzteZeit: number | null = null;

  zuruecksetzen() {
    this.startPlatz = null;
    this.startKlasse = null;
    this.platz = null;
    this.kaempfe.length = 0;
    this.offen.clear();
    this.letzteZeit = null;
    this.verkehr.zuruecksetzen();
  }

  /** @param rundenzeit typische Rundenzeit in Sekunden (wandelt Abstände auf der Strecke in Sekunden um) */
  aufnehmen(f: Feld, rundenzeit: number) {
    const zeit = f.zeit;
    const ich = f.ich;
    if (zeit == null || !Number.isFinite(zeit) || ich == null || ich < 0 || ich >= f.anteil.length) return;
    if (!(rundenzeit > 10 && rundenzeit < 3600)) return;
    if (this.letzteZeit != null && zeit < this.letzteZeit - 1) this.zuruecksetzen(); // neue Sitzung
    this.letzteZeit = zeit;
    this.verkehr.aufnehmen(f, rundenzeit);
    const meinA = f.anteil[ich];
    const meineR = f.runde[ich];
    if (meinA == null || meinA < 0 || meineR == null) return;
    const p = f.platz[ich];
    if (p != null && p > 0) {
      this.platz = p;
      this.startPlatz ??= p;
    }
    const pk = f.klassenplatz?.[ich];
    if (pk != null && pk > 0) this.startKlasse ??= pk;
    const mein = meineR + meinA;
    for (let i = 0; i < f.anteil.length; i++) {
      if (i === ich) continue;
      const a = f.anteil[i];
      const r = f.runde[i];
      const offen = this.offen.get(i);
      const inBox = (f.inBox[i] ?? 0) !== 0;
      if (a == null || a < 0 || r == null || inBox) {
        if (offen && zeit - offen.zuletzt > PAUSE) this.schliessen(i);
        continue;
      }
      const d = r + a - mein; // Runden: positiv = vor mir
      const abstand = d * rundenzeit;
      if (Math.abs(d) < 0.5 && Math.abs(abstand) <= NAH) {
        const s = Math.sign(abstand);
        if (!offen) {
          this.offen.set(i, { idx: i, von: zeit, bis: zeit, zuletzt: zeit, minAbstand: Math.abs(abstand), vorzeichen: s, ueberholungen: [] });
        } else {
          if (s !== 0 && offen.vorzeichen !== 0 && s !== offen.vorzeichen) {
            // Reihenfolge gedreht: liegt das Auto jetzt hinter mir, war ich es, der vorbeigegangen ist
            offen.ueberholungen.push({ zeit, anteil: meinA, ichVorbei: s < 0 });
          }
          if (s !== 0) offen.vorzeichen = s;
          offen.zuletzt = zeit;
          offen.bis = zeit;
          offen.minAbstand = Math.min(offen.minAbstand, Math.abs(abstand));
        }
      } else if (offen && zeit - offen.zuletzt > PAUSE) {
        this.schliessen(i);
      }
    }
  }

  private schliessen(i: number) {
    const o = this.offen.get(i);
    if (!o) return;
    this.offen.delete(i);
    // Kurz zuvor schon mit demselben Auto gekämpft? Dann ist es derselbe Zweikampf (nur kurz über 1 s Abstand)
    const vorher = [...this.kaempfe].reverse().find((k) => k.idx === o.idx);
    if (vorher && o.von - vorher.bis < ZUSAMMEN) {
      vorher.bis = o.bis;
      vorher.minAbstand = Math.min(vorher.minAbstand, o.minAbstand);
      vorher.ueberholungen.push(...o.ueberholungen);
      return;
    }
    if (o.bis - o.von >= MIN_DAUER || o.ueberholungen.length) {
      this.kaempfe.push({ idx: o.idx, von: o.von, bis: o.bis, minAbstand: o.minAbstand, ueberholungen: o.ueberholungen });
    }
  }

  /** Alle Zweikämpfe inklusive der noch laufenden */
  alleKaempfe(): Zweikampf[] {
    const laufend = [...this.offen.values()]
      .filter((o) => o.bis - o.von >= MIN_DAUER || o.ueberholungen.length)
      .map((o) => ({ idx: o.idx, von: o.von, bis: o.bis, minAbstand: o.minAbstand, ueberholungen: o.ueberholungen }));
    return [...this.kaempfe, ...laufend].sort((a, b) => a.von - b.von);
  }
}

export type KurvenSchnitt = { kurve: Kurve; meter: number; schnitt: number; tipp: string; runden: number };
export type Bericht = {
  runden: number;
  gueltig: number;
  beste: number | null;
  ideal: number | null;
  schnitt: number | null;
  konstanz: number | null;
  sprit: number | null;
  stopps: number;
  startPlatz: number | null;
  endPlatz: number | null;
  kurven: KurvenSchnitt[];
  kaempfe: Array<Zweikampf & { name: string; dauerRunden: number }>;
  /** Verkehr gegenüber freier Fahrt, Platz nach jeder Runde */
  verkehr: Verkehrsanalyse;
  saetze: string[];
  /** Das Wichtigste für den Funk: höchstens fünf Sätze */
  kurz: string[];
};

export const rundenzeitText = (s: number | null) => {
  if (s == null || !Number.isFinite(s) || s <= 0) return "–";
  const ms = Math.round(s * 1000), m = Math.floor(ms / 60_000); // erst runden, dann teilen – sonst „1:60,000“
  return `${m}:${((ms - m * 60_000) / 1000).toFixed(3).padStart(6, "0").replace(".", ",")}`;
};

/** In welcher Kurve liegt die Stelle (Index im Raster)? */
export function stelleText(i: number, kurven: Kurve[]): string {
  const k = kurven.find((x) => i >= x.start && i < x.ende);
  return k ? `in ${kurveText(k)}` : "auf der Start-Ziel-Geraden";
}

export function berichtErstellen(alleRunden: Runde[], beob: Rennbeobachter | null, laengeM: number, fahrer: FahrerInfo[] = []): Bericht {
  const gueltig = alleRunden.filter((r) => r.gueltig && r.punkte.length > 10);
  const zeiten = gueltig.map((r) => r.zeit);
  const besteRunde = gueltig.reduce<Runde | null>((b, r) => (!b || r.zeit < b.zeit ? r : b), null);
  const beste = besteRunde?.zeit ?? null;
  const schnitt = zeiten.length ? zeiten.reduce((a, b) => a + b, 0) / zeiten.length : null;

  // Konstanz: Streuung der Rundenzeiten ohne Ausreißer (z. B. Verkehr, Dreher: mehr als 7 % über der Bestzeit)
  let konstanz: number | null = null;
  if (beste != null) {
    const normal = zeiten.filter((z) => z <= beste * 1.07);
    if (normal.length >= 3) {
      const m = normal.reduce((a, b) => a + b, 0) / normal.length;
      konstanz = Math.sqrt(normal.reduce((s, z) => s + (z - m) ** 2, 0) / normal.length);
    }
  }

  // Kurven aus der Bestzeit; Abschnitte = Grenzen der Kurven (lückenlos über die Runde)
  // nur Runden bei gleicher Nässe wie die Bestzeit – sonst sähe jede Kurve im Regen nach Fahrfehler aus (22.12.)
  const passend = gueltig.filter((r) => gruppe(r) === gruppe(besteRunde));
  const spuren = new Map<Runde, Spur>(passend.map((r) => [r, abtasten(r.punkte)]));
  const ref = besteRunde ? spuren.get(besteRunde)! : null;
  const kurven = ref ? kurvenFinden(ref, laengeM) : [];

  // Ideal-Runde: je Abschnitt die beste Zeit aus allen gültigen Runden
  let ideal: number | null = null;
  if (ref && passend.length >= 2 && kurven.length) {
    const grenzen = [...new Set([0, ...kurven.map((k) => k.start), kurven[kurven.length - 1].ende, RASTER])].sort((a, b) => a - b);
    ideal = 0;
    for (let j = 0; j + 1 < grenzen.length; j++) {
      let min = Infinity;
      for (const s of spuren.values()) min = Math.min(min, s.t[grenzen[j + 1]] - s.t[grenzen[j]]);
      ideal += min;
    }
    if (!(ideal > 0) || ideal > (beste ?? Infinity) + 0.001) ideal = beste;
  }

  // Wo du im Schnitt Zeit lässt: jede gültige Runde gegen die Bestzeit, Kurve für Kurve
  const summe = new Map<number, { verlust: number; n: number; tipps: Map<string, number> }>();
  if (ref) {
    for (const r of passend) {
      if (r === besteRunde) continue;
      const v = vergleichen(ref, spuren.get(r)!, laengeM);
      for (const b of v.alle) {
        const e = summe.get(b.kurve.nr) ?? { verlust: 0, n: 0, tipps: new Map<string, number>() };
        e.verlust += b.verlust;
        e.n++;
        if (b.verlust > 0.04) e.tipps.set(b.tipp, (e.tipps.get(b.tipp) ?? 0) + b.verlust);
        summe.set(b.kurve.nr, e);
      }
    }
  }
  const kurvenSchnitt: KurvenSchnitt[] = kurven
    .map((k) => {
      const e = summe.get(k.nr);
      const tipp = e ? [...e.tipps.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "" : "";
      return { kurve: k, meter: (k.scheitel / RASTER) * laengeM, schnitt: e && e.n ? e.verlust / e.n : 0, tipp, runden: e?.n ?? 0 };
    })
    .sort((a, b) => b.schnitt - a.schnitt);

  // Sprit und Boxenstopps (Einfahrt und Ausfahrt zählen als ein Stopp)
  const sprit = verbrauchProRunde(alleRunden, 1000);
  let stopps = 0;
  for (let i = 0; i < alleRunden.length; i++) if (alleRunden[i].inBox && !alleRunden[i - 1]?.inBox) stopps++;

  // Zweikämpfe mit Namen
  const name = (idx: number) => {
    const f = fahrer.find((x) => x.idx === idx);
    if (!f) return `Auto ${idx}`;
    return f.nummer ? `#${f.nummer} ${f.name}` : f.name;
  };
  const typisch = schnitt ?? beste ?? 90;
  const kaempfe = (beob?.alleKaempfe() ?? [])
    .map((k) => ({ ...k, name: name(k.idx), dauerRunden: Math.max(1, Math.round((k.bis - k.von) / typisch)) }))
    .sort((a, b) => b.bis - b.von - (a.bis - a.von));

  // Kurz gesagt – in der Reihenfolge, in der ein Renningenieur es sagen würde
  const saetze: string[] = [];
  if (!gueltig.length) {
    saetze.push(alleRunden.length ? "Noch keine gültige Runde – für einen Bericht brauche ich mindestens eine saubere Runde." : "Fahr ein paar Runden – danach bekommst du hier deinen Bericht.");
  } else {
    saetze.push(`${gueltig.length} gültige ${gueltig.length === 1 ? "Runde" : "Runden"}${alleRunden.length > gueltig.length ? ` von ${alleRunden.length}` : ""}, Bestzeit ${rundenzeitText(beste)}.`);
  }
  if (beob?.startPlatz != null && beob.platz != null) {
    const diff = beob.startPlatz - beob.platz;
    if (diff > 0) saetze.push(`Von Platz ${beob.startPlatz} auf Platz ${beob.platz} – ${diff} ${diff === 1 ? "Platz" : "Plätze"} gutgemacht.`);
    else if (diff < 0) saetze.push(`Von Platz ${beob.startPlatz} auf Platz ${beob.platz} – ${-diff} ${diff === -1 ? "Platz" : "Plätze"} verloren.`);
    else saetze.push(`Platz ${beob.platz} gehalten.`);
  }
  if (konstanz != null) {
    if (konstanz < 0.3) saetze.push(`Sehr konstant: Deine Runden lagen nur ±${zahl(konstanz, 2)} s auseinander.`);
    else if (konstanz < 0.7) saetze.push(`Ordentlich konstant (±${zahl(konstanz, 2)} s). Da geht noch etwas – gleichmäßige Runden bringen im Rennen oft mehr als eine schnelle.`);
    else saetze.push(`Deine Rundenzeiten schwankten um ±${zahl(konstanz, 2)} s. Gleichmäßige Runden bringen dir im Rennen mehr als eine einzelne schnelle.`);
  }
  if (ideal != null && beste != null && beste - ideal >= 0.05) {
    saetze.push(`Aus deinen besten Abschnitten ergibt sich eine Ideal-Runde von ${rundenzeitText(ideal)} – ${zahl(beste - ideal, 2)} s schneller als deine Bestzeit.`);
  }
  const top = kurvenSchnitt.find((k) => k.schnitt > 0.03);
  if (top) {
    saetze.push(`Im Schnitt lässt du am meisten in ${kurveText(top.kurve)} liegen (Ø ${zahl(top.schnitt, 2)} s pro Runde).${top.tipp ? ` ${top.tipp}` : ""}`);
  }
  // Zweikämpfe ohne Platzwechsel in einem Satz (Fund 22.12.: dreimal „Reihenfolge gehalten“ hintereinander)
  const gehalten = kaempfe.filter((k) => !k.ueberholungen.length).slice(0, 3);
  if (gehalten.length > 1) saetze.push(`Zweikämpfe mit ${gehalten.map((k) => k.name).join(", ").replace(/, ([^,]*)$/, " und $1")}, alle ohne Platzwechsel.`);
  for (const k of [...kaempfe.filter((x) => x.ueberholungen.length).slice(0, 3), ...(gehalten.length === 1 ? gehalten : [])]) {
    const runden = `etwa ${k.dauerRunden} ${k.dauerRunden === 1 ? "Runde" : "Runden"}`;
    // Beim Überholen ist der Abstand zwangsläufig null – dann nur die Dauer nennen
    let satz = `Zweikampf mit ${k.name} (${k.ueberholungen.length ? runden : `${runden}, knappster Abstand ${zahl(k.minAbstand, 1)} s`})`;
    if (!k.ueberholungen.length) satz += ": ohne Platzwechsel.";
    else {
      const teile = k.ueberholungen.slice(0, 3).map((u) => `${u.ichVorbei ? "vorbei" : "überholt worden"} ${stelleText(Math.round(u.anteil * RASTER), kurven)}`);
      satz += `: ${teile.join(", dann ")}.`;
    }
    saetze.push(satz);
  }
  const verkehr = verkehrAuswerten(alleRunden, beob?.verkehr.runden() ?? [], laengeM);
  saetze.push(...verkehr.saetze);
  if (sprit != null) saetze.push(`Verbrauch im Schnitt ${zahl(sprit, 2)} l pro Runde${stopps ? `, ${stopps} ${stopps === 1 ? "Boxenstopp" : "Boxenstopps"}` : ""}.`);

  // Funk-Fassung: Ergebnis, Plätze, die Kurve mit dem größten Verlust samt Tipp, sonst Konstanz; ein Zweikampf mit Überholung
  const finde = (r: RegExp) => saetze.find((s) => r.test(s));
  const kurz = [saetze[0], finde(/^(Von Platz|Platz) /), finde(/^Zweikampf mit .*(vorbei|überholt worden)/), finde(/^Im Schnitt lässt du/) ?? finde(/konstant|schwankten/), finde(/^Im Verkehr verlierst/), finde(/Ideal-Runde/)]
    .filter((s): s is string => Boolean(s)).slice(0, 5);
  return {
    runden: alleRunden.length,
    gueltig: gueltig.length,
    beste,
    ideal,
    schnitt,
    konstanz,
    sprit,
    stopps,
    startPlatz: beob?.startPlatz ?? null,
    endPlatz: beob?.platz ?? null,
    kurven: kurvenSchnitt,
    kaempfe,
    verkehr,
    saetze,
    kurz,
  };
}
