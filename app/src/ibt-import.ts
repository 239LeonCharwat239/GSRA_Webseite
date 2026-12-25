// .ibt-Datei in die App übernehmen (Wunsch 04.12.): Streckenprofil bauen bzw. ergänzen, Fahrlinien an vorhandene Runden
// hängen (dieselbe Runde kam schon live) und neue Runden ins Rundenarchiv legen – dort gilt dieselbe Regel wie immer
// (je Auto die 5 schnellsten gültigen und die 20 letzten).
import { ibtLesen, type IbtDatei, type IbtRunde } from "./ibt.ts";
import { abtasten, kurvenFinden } from "./analyse.ts";
import { lenkModell, modellRunden } from "./fahrverhalten.ts";
import type { Setup } from "./fahrzeug-setup.ts";
import { gruppe } from "./naesse.ts";
import { alsKurven } from "./kurven-offiziell.ts";
import { kurvenLernen } from "./kurven-strecken.ts";
import { linieFuer, profilBauen } from "./profil.ts";
import { lohnt, stintBauen, stintsTeilen, type Stint } from "./reifen-stint.ts";
import { ablegen, rundeErgaenzen, profilLaden, profilSpeichern, rundenDerStrecke, type ArchivRunde } from "./rundenarchiv.ts";
import type { Runde } from "./runden.ts";
import type { SetupRunde } from "./setup-tagebuch.ts";

export type ImportErgebnis = { strecke: string; fahrzeug: string | null; runden: number; neu: number; angehaengt: number; profil: boolean; mitGps: boolean;
  /** Fahrhöhe oder Dämpfer stehen in der Datei */
  fahrwerk: boolean;
  /** Stints mit genug Runden für „Reifen über den Stint“ */
  stints: Stint[];
  /** Setup dieser Fahrt und alle ihre Runden fürs Setup-Tagebuch */
  setup: Setup | null; setupRunden: SetupRunde[];
  /** dieselbe Datei war schon übernommen: nichts geändert */
  schonDa: boolean };

/** Dieselbe Runde? Gleiches Auto, Zeit auf 5 Hundertstel gleich, höchstens 12 Stunden auseinander */
export function gleicheRunde(a: { fahrzeug: string | null; zeit: number; datum: string | null }, b: { fahrzeug: string | null; zeit: number; datum: string | null }): boolean {
  if ((a.fahrzeug ?? "") !== (b.fahrzeug ?? "") || Math.abs(a.zeit - b.zeit) > 0.05) return false;
  if (!a.datum || !b.datum) return true;
  return Math.abs(Date.parse(a.datum) - Date.parse(b.datum)) < 12 * 3600 * 1000;
}

/** Welche neuen Runden lohnen sich? Die 5 schnellsten gültigen und die 5 letzten (der Rest fiele ohnehin heraus) */
export function auswaehlen(runden: IbtRunde[]): IbtRunde[] {
  const beste = runden.filter((r) => r.gueltig).sort((a, b) => a.zeit - b.zeit).slice(0, 5);
  const letzte = runden.slice(-5);
  return runden.filter((r) => beste.includes(r) || letzte.includes(r));
}

/** Stints einer Datei, einer je Reifensatz – aus allen Runden, auch aus denen, die nicht ins Archiv kommen */
export function stintsAusDatei(d: IbtDatei): Stint[] {
  const L = d.laengeM, messung = new Map(d.reifen), quelle = new Map<Runde, IbtRunde>();
  if (!d.strecke || !d.fahrzeug || !L) return [];
  const runden = d.runden.map((r): Runde => {
    const x: Runde = { nr: r.nr, zeit: r.zeit, gueltig: r.gueltig, grund: r.grund, sprit: null, spritEnde: null, inBox: false, punkte: r.punkte, ...(r.bedingungen ? { bedingungen: r.bedingungen } : {}) };
    quelle.set(x, r);
    return x;
  });
  const gut = runden.filter((r) => r.gueltig).sort((a, b) => a.zeit - b.zeit).slice(0, 10);
  if (!gut.length) return [];
  const offiziell = kurvenLernen(d.strecke, L, d.kurvenAnzahl, runden)?.kurven, kurven = offiziell?.length ? alsKurven(offiziell) : kurvenFinden(abtasten(gut[0].punkte), L);
  return stintsTeilen(runden, (r) => quelle.get(r)!.satz).flatMap((g, i) => {
    // Lenkmodell bei der Nässe dieses Stints: Im Regen liegt die Grenze der Haftung tiefer
    const m = modellRunden(gut, (r) => gruppe(r) === gruppe(g[0])), modell = lenkModell(m.runden.map((r) => r.punkte), m.grenze?.map((r) => r.punkte));
    const q = quelle.get(g[0])!, beginn = Date.parse(q.datum ?? d.datum ?? "");
    const s = stintBauen(g, { d: Number.isFinite(beginn) ? beginn : Date.now() + i, strecke: d.strecke!, auto: d.fahrzeug!, sitzung: null, quelle: "datei", laengeM: L, kurven, modell, messung: q.satz != null ? messung.get(q.satz) : null, reifen: (r) => quelle.get(r)!.reifen });
    return s && lohnt(s) ? [s] : [];
  });
}

/** Alle Runden einer Datei fürs Setup-Tagebuch; Uhrzeit am Rundenende wie bei den Live-Runden */
export const setupRundenAusDatei = (d: IbtDatei): SetupRunde[] => d.runden.flatMap((r) => {
  const beginn = Date.parse(r.datum ?? "");
  return Number.isFinite(beginn) ? [{ d: Math.round(beginn + r.zeit * 1000), zeit: r.zeit, gueltig: r.gueltig, fahrbahn: gruppe(r), temp: r.bedingungen?.streckeTemp ?? null, sprit: r.bedingungen?.sprit ?? null }] : [];
});

/** Datei lesen – im Hintergrund (Web Worker), damit die Oberfläche flüssig bleibt; ohne Worker (Tests, alte Umgebung)
 *  direkt. Bei einem Fehler im Worker selbst (nicht in der Datei) ebenfalls direkt. */
export function ibtLesenImHintergrund(daten: ArrayBuffer | Uint8Array): Promise<IbtDatei> {
  if (typeof Worker === "undefined") return Promise.resolve(ibtLesen(daten));
  const puffer = daten instanceof Uint8Array ? daten.slice().buffer : daten;
  // große Dateien (lange Sitzungen, Hunderte MB) nicht doppelt im Speicher halten: übergeben statt kopieren
  const uebergeben = puffer.byteLength > 64 * 1024 * 1024;
  return new Promise((ok, fehler) => {
    let w: Worker;
    try {
      w = new Worker(new URL("./ibt-worker.ts", import.meta.url), { type: "module" });
    } catch {
      ok(ibtLesen(puffer));
      return;
    }
    w.onmessage = (e: MessageEvent<{ ok: boolean; datei?: IbtDatei; fehler?: string }>) => {
      w.terminate();
      if (e.data.ok && e.data.datei) ok(e.data.datei);
      else fehler(new Error(e.data.fehler ?? "Die Datei ließ sich nicht lesen."));
    };
    w.onerror = (e) => {
      e.preventDefault();
      w.terminate();
      if (uebergeben) return fehler(new Error("Die Datei ließ sich im Hintergrund nicht lesen – bitte noch einmal versuchen."));
      try {
        ok(ibtLesen(puffer));
      } catch (err) {
        fehler(err);
      }
    };
    // kleine Dateien kopieren (Notfall: direkt lesen, falls der Worker nicht startet), große übergeben
    w.postMessage({ daten: puffer }, uebergeben ? [puffer] : []);
  });
}

export async function ibtEinlesen(daten: ArrayBuffer | Uint8Array, meldenRoh: (text: string) => void = () => {}): Promise<ImportErgebnis> {
  // nach jeder Meldung kurz abgeben, damit die Oberfläche den Stand zeigt, bevor das Rechnen weitergeht
  const melden = async (text: string) => {
    meldenRoh(text);
    await new Promise((r) => setTimeout(r, 0));
  };
  await melden("Datei wird gelesen …");
  const d = await ibtLesenImHintergrund(daten);
  if (!d.strecke) throw new Error("In der Datei steht keine Strecke – ist es eine Telemetrie-Datei von iRacing?");
  if (!d.runden.length) throw new Error("In der Datei ist keine vollständige Runde (Aufzeichnung zu kurz oder nur Box).");
  const strecke = d.strecke.slice(0, 120);
  let profil = await profilLaden(strecke).catch(() => null);
  const vorhanden = await rundenDerStrecke(strecke).catch(() => []);
  // Datei schon übernommen (alle Runden mit Fahrlinie im Archiv)? Dann das Profil nicht noch einmal mitteln – sonst
  // zählten dieselben Runden doppelt. Das Fahrwerk (seit 24.12.) kommt bei älteren Übernahmen trotzdem noch dazu
  const gleiche = (r: IbtRunde, passt: (a: ArchivRunde) => boolean) => vorhanden.some((a) => passt(a) && gleicheRunde(a, { fahrzeug: d.fahrzeug, zeit: r.zeit, datum: r.datum }));
  const profilDa = !!profil && d.runden.every((r) => gleiche(r, (a) => !!a.linie)), schonDa = profilDa && d.runden.every((r) => !r.fahrwerk || gleiche(r, (a) => !!a.fahrwerk));
  const mitFahrwerk = d.runden.some((r) => !!r.fahrwerk), stints = stintsAusDatei(d), dazu = { stints, setup: d.setup, setupRunden: d.setup ? setupRundenAusDatei(d) : [] };
  if (d.mitGps && !profilDa) {
    await melden("Streckenprofil wird berechnet …");
    const laeufe = d.runden.filter((r) => r.geo).map((r) => ({ geo: r.geo!, flaechen: r.flaechen, gueltig: r.gueltig, quer: r.quer }));
    const neu = profilBauen(strecke, laeufe, d.laengeM, profil);
    if (neu) {
      await profilSpeichern(neu);
      profil = neu;
    }
  }
  if (schonDa) return { strecke, fahrzeug: d.fahrzeug, runden: d.runden.length, neu: 0, angehaengt: 0, profil: false, mitGps: d.mitGps, fahrwerk: mitFahrwerk, ...dazu, schonDa: true };
  await melden("Runden werden übernommen …");
  let neu = 0, angehaengt = 0;
  const genommen = new Set<number>();
  for (const r of d.runden) {
    const linie = r.geo && profil ? linieFuer(r.geo, profil.ursprung) : undefined;
    const gleich = vorhanden.find((a) => a.id != null && !genommen.has(a.id) && gleicheRunde(a, { fahrzeug: d.fahrzeug, zeit: r.zeit, datum: r.datum }));
    if (gleich?.id != null) {
      genommen.add(gleich.id);
      if (linie || r.fahrwerk || r.vorfaelle.length) {
        await rundeErgaenzen(gleich.id, { linie, fahrwerk: r.fahrwerk, vorfaelle: r.vorfaelle });
        angehaengt++;
      }
    }
  }
  for (const r of auswaehlen(d.runden)) {
    if (vorhanden.some((a) => gleicheRunde(a, { fahrzeug: d.fahrzeug, zeit: r.zeit, datum: r.datum }))) continue;
    const runde: Runde = {
      nr: r.nr, zeit: r.zeit, gueltig: r.gueltig, grund: r.grund, sprit: null, spritEnde: null, inBox: false, punkte: r.punkte, flaechen: r.flaechen,
      linie: r.geo && profil ? linieFuer(r.geo, profil.ursprung) : undefined,
      ...(r.bedingungen ? { bedingungen: r.bedingungen } : {}), ...(r.quer ? { quer: r.quer } : {}), ...(r.fahrwerk ? { fahrwerk: r.fahrwerk } : {}), vorfaelle: r.vorfaelle,
    };
    if (await ablegen(runde, { strecke, fahrzeug: d.fahrzeug, laengeM: d.laengeM, sitzung: "Telemetrie-Datei", datum: r.datum, lack: d.lack, nummer: d.nummer })) neu++;
  }
  return { strecke, fahrzeug: d.fahrzeug, runden: d.runden.length, neu, angehaengt, profil: !!profil && d.mitGps && !profilDa, mitGps: d.mitGps, fahrwerk: mitFahrwerk, ...dazu, schonDa: false };
}
