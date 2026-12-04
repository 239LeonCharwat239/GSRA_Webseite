// .ibt-Datei in die App übernehmen (Wunsch 04.12.): Streckenprofil bauen bzw. ergänzen, Fahrlinien an vorhandene Runden
// hängen (dieselbe Runde kam schon live) und neue Runden ins Rundenarchiv legen – dort gilt dieselbe Regel wie immer
// (je Auto die 5 schnellsten gültigen und die 20 letzten).
import { ibtLesen, type IbtRunde } from "./ibt.ts";
import { linieFuer, profilBauen } from "./profil.ts";
import { ablegen, linieAnhaengen, profilLaden, profilSpeichern, rundenDerStrecke } from "./rundenarchiv.ts";
import type { Runde } from "./runden.ts";

export type ImportErgebnis = { strecke: string; fahrzeug: string | null; runden: number; neu: number; angehaengt: number; profil: boolean; mitGps: boolean;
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

export async function ibtEinlesen(daten: ArrayBuffer | Uint8Array, meldenRoh: (text: string) => void = () => {}): Promise<ImportErgebnis> {
  // nach jeder Meldung kurz abgeben, damit die Oberfläche den Stand zeigt, bevor das Rechnen weitergeht
  const melden = async (text: string) => {
    meldenRoh(text);
    await new Promise((r) => setTimeout(r, 0));
  };
  await melden("Datei wird gelesen …");
  const d = ibtLesen(daten);
  if (!d.strecke) throw new Error("In der Datei steht keine Strecke – ist es eine Telemetrie-Datei von iRacing?");
  if (!d.runden.length) throw new Error("In der Datei ist keine vollständige Runde (Aufzeichnung zu kurz oder nur Box).");
  const strecke = d.strecke.slice(0, 120);
  let profil = await profilLaden(strecke).catch(() => null);
  const vorhanden = await rundenDerStrecke(strecke).catch(() => []);
  // Datei schon übernommen (alle Runden mit Fahrlinie im Archiv)? Dann das Profil nicht noch einmal mitteln – sonst
  // zählten dieselben Runden doppelt
  const schonDa = !!profil && d.runden.every((r) => vorhanden.some((a) => !!a.linie && gleicheRunde(a, { fahrzeug: d.fahrzeug, zeit: r.zeit, datum: r.datum })));
  if (d.mitGps && !schonDa) {
    await melden("Streckenprofil wird berechnet …");
    const laeufe = d.runden.filter((r) => r.geo).map((r) => ({ geo: r.geo!, flaechen: r.flaechen, gueltig: r.gueltig }));
    const neu = profilBauen(strecke, laeufe, d.laengeM, profil);
    if (neu) {
      await profilSpeichern(neu);
      profil = neu;
    }
  }
  if (schonDa) return { strecke, fahrzeug: d.fahrzeug, runden: d.runden.length, neu: 0, angehaengt: 0, profil: false, mitGps: d.mitGps, schonDa: true };
  await melden("Runden werden übernommen …");
  let neu = 0, angehaengt = 0;
  const genommen = new Set<number>();
  for (const r of d.runden) {
    const linie = r.geo && profil ? linieFuer(r.geo, profil.ursprung) : undefined;
    const gleich = vorhanden.find((a) => a.id != null && !genommen.has(a.id) && gleicheRunde(a, { fahrzeug: d.fahrzeug, zeit: r.zeit, datum: r.datum }));
    if (gleich?.id != null) {
      genommen.add(gleich.id);
      if (linie) {
        await linieAnhaengen(gleich.id, linie);
        angehaengt++;
      }
    }
  }
  for (const r of auswaehlen(d.runden)) {
    if (vorhanden.some((a) => gleicheRunde(a, { fahrzeug: d.fahrzeug, zeit: r.zeit, datum: r.datum }))) continue;
    const runde: Runde = {
      nr: r.nr, zeit: r.zeit, gueltig: r.gueltig, grund: r.grund, sprit: null, spritEnde: null, inBox: false, punkte: r.punkte, flaechen: r.flaechen,
      linie: r.geo && profil ? linieFuer(r.geo, profil.ursprung) : undefined,
    };
    if (await ablegen(runde, { strecke, fahrzeug: d.fahrzeug, laengeM: d.laengeM, sitzung: "Telemetrie-Datei", datum: r.datum })) neu++;
  }
  return { strecke, fahrzeug: d.fahrzeug, runden: d.runden.length, neu, angehaengt, profil: !!profil && d.mitGps, mitGps: d.mitGps, schonDa: false };
}
