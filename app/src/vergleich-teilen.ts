// Vergleich per Link teilen, Notizen für den Coach, gemeinsam ansehen (SQL 069, Wunsch 07.12.: „Notizen für den Coach
// und gemeinsames Ansehen – Strecke, Diagramme und alles teilen, direkt im GSRA-Messenger und mit einem Link für
// WhatsApp, Discord …“).
//
// Ablauf: Die App packt beide Runden des Vergleichs (wie für das Konto, konto-runden.ts) und legt sie über die geprüfte
// Funktion vergleich_teilen ab; zurück kommt eine zufällige Kennung (uuid) – sie ist der Link. Wer den Link öffnet, holt
// die Runden über vergleich_holen (auch ohne Konto, wenn „alle mit dem Link“). Jede geholte Runde wird hier streng
// geprüft (rundeDekodieren: Größe, Aufbau, nur endliche Zahlen), bevor sie in den Vergleich kommt.
// Notizen hängen an einer Stelle der Runde (0 = Start, 1 = Ziel). „Gemeinsam ansehen“ gleicht nur den Stand des
// Abspielens ab (Zeit, läuft, Tempo) – über einen Kanal, dessen Name die Kennung enthält; keine Namen, nur die Anzahl.

import type { RealtimeChannel } from "@supabase/supabase-js";
import { sb, zufall, serverMeldung } from "./konto.ts";
import { MAX_DATEI, rundeDekodieren, rundeKodieren } from "./konto-runden.ts";
import { bewegungDazu, lackFelder, packen, type ArchivRunde } from "./rundenarchiv.ts";
import type { Runde } from "./runden.ts";

export const LINK_BASIS = "https://gsra-webseite.vercel.app/telemetrie/";
export const MAX_NOTIZ = 500;
export const MAX_NOTIZEN = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Base64 einer Runde: höchstens 1,5 MB gepackt → 2.097.152 Zeichen */
const MAX_BASE64 = Math.ceil(MAX_DATEI / 3) * 4;
/** Steuerzeichen (außer Zeilenumbruch) und Richtungszeichen, die Text „umdrehen“ können */
const UNERLAUBT = /[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g;

export const linkFuer = (id: string) => `${LINK_BASIS}?vergleich=${encodeURIComponent(id.toLowerCase())}`;

/** Kennung aus einem eingefügten Link (…?vergleich=<uuid>) oder der Kennung allein – sonst null */
export function kennungAus(text: string): string | null {
  const s = (text ?? "").trim();
  if (UUID.test(s)) return s.toLowerCase();
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const v = u.searchParams.get("vergleich") ?? "";
    return UUID.test(v) ? v.toLowerCase() : null;
  } catch {
    return null;
  }
}

export function zuBase64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
export function ausBase64(s: unknown): Uint8Array {
  if (typeof s !== "string") throw new Error("Die Rundendaten fehlen.");
  const rein = s.replace(/\s+/g, "");
  if (rein.length > MAX_BASE64 || !/^[A-Za-z0-9+/]*={0,2}$/.test(rein) || rein.length % 4 !== 0) throw new Error("Die Rundendaten sind beschädigt.");
  const bin = atob(rein);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Text für Notizen und Beschriftungen: ohne Steuer- und Richtungszeichen, gekürzt */
export function sauber(s: unknown, max: number, mitZeilen = false): string {
  if (typeof s !== "string") return "";
  const t = s.replace(UNERLAUBT, "").replace(mitZeilen ? /\n{3,}/g : /\n+/g, mitZeilen ? "\n\n" : " ").trim();
  return [...t].slice(0, max).join("");
}

/** Fehlermeldung der Datenbank für Menschen: eigene Meldungen der Funktionen bleiben, Technisches wird ersetzt */
export function meldung(e: { message?: unknown; code?: unknown } | null | undefined, ersatz: string): string {
  const m = sauber(e?.message, 200);
  if (!m) return ersatz;
  if (e?.code === "PGRST202" || /schema cache|could not find the function|does not exist|permission denied|JWT|fetch/i.test(m)) {
    return /permission denied|JWT/i.test(m) ? "Bitte melde dich (neu) an." : `${ersatz} Geteilte Vergleiche sind gerade nicht erreichbar – bitte später noch einmal versuchen.`;
  }
  return m;
}

// ---------------------------------------------------------------- teilen
export type TeilenRunde = { runde: Runde; info: string; lack?: string; nummer?: string };
export type TeilenAuftrag = { strecke: string; fahrzeug: string | null; laengeM: number | null; ref: TeilenRunde; du: TeilenRunde; nurMitglieder: boolean };

async function rundePacken(t: TeilenRunde): Promise<string> {
  const r = t.runde;
  const datei = await rundeKodieren({ daten: packen(r.punkte), ...bewegungDazu(r.punkte), linie: r.linie, flaechen: r.flaechen ?? [], grund: r.grund, bedingungen: r.bedingungen, quer: r.quer, ...lackFelder(t) });
  return zuBase64(datei);
}

/** Vergleich ablegen – liefert die Kennung für den Link */
export async function vergleichTeilen(a: TeilenAuftrag): Promise<string> {
  const zeitOk = (z: number) => Number.isFinite(z) && z >= 5 && z <= 3600;
  if (!zeitOk(a.ref.runde.zeit) || !zeitOk(a.du.runde.zeit)) throw new Error("Nur vollständige Runden lassen sich teilen.");
  const strecke = sauber(a.strecke, 120);
  if (!strecke) throw new Error("Die Strecke ist unbekannt – dieser Vergleich lässt sich nicht teilen.");
  const [ref, du] = await Promise.all([rundePacken(a.ref), rundePacken(a.du)]);
  const laenge = a.laengeM != null && a.laengeM >= 200 && a.laengeM <= 40000 ? a.laengeM : null;
  const { data, error } = await sb().rpc("vergleich_teilen", {
    _strecke: strecke, _fahrzeug: sauber(a.fahrzeug, 120) || null, _laenge_m: laenge,
    _ref_info: sauber(a.ref.info, 160) || "Referenz", _ref_zeit: a.ref.runde.zeit, _ref_daten: ref,
    _du_info: sauber(a.du.info, 160) || "Deine Runde", _du_zeit: a.du.runde.zeit, _du_daten: du,
    _nur_mitglieder: a.nurMitglieder,
  });
  if (error) throw new Error(await serverMeldung(meldung(error, "Der Vergleich ließ sich nicht teilen.")));
  const id = typeof data === "string" ? data : null;
  if (!id || !UUID.test(id)) throw new Error("Der Vergleich ließ sich nicht teilen.");
  return id.toLowerCase();
}

// ---------------------------------------------------------------- ansehen
export type GeteilterVergleich = {
  id: string; strecke: string; fahrzeug: string | null; laengeM: number | null; refInfo: string; duInfo: string;
  nurMitglieder: boolean; gueltigBis: string; erstellt: string; eigen: boolean; ref: ArchivRunde; du: ArchivRunde;
};
type Zeile = Omit<GeteilterVergleich, "id" | "ref" | "du"> & { refZeit: number; duZeit: number; refDaten: unknown; duDaten: unknown };

/** Antwort von vergleich_holen prüfen (ohne die Runden zu entpacken) – null, wenn etwas nicht passt */
export function zeilePruefen(z: unknown): Zeile | null {
  if (!z || typeof z !== "object") return null;
  const r = z as Record<string, unknown>;
  const zeit = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 5 && x <= 3600 ? x : null);
  const datum = (x: unknown) => (typeof x === "string" && !Number.isNaN(Date.parse(x)) ? new Date(x).toISOString() : null);
  const strecke = sauber(r.strecke, 120), refZeit = zeit(r.ref_zeit), duZeit = zeit(r.du_zeit), gueltigBis = datum(r.gueltig_bis), erstellt = datum(r.created_at);
  if (!strecke || refZeit == null || duZeit == null || !gueltigBis || !erstellt) return null;
  const laenge = typeof r.laenge_m === "number" && Number.isFinite(r.laenge_m) && r.laenge_m >= 200 && r.laenge_m <= 40000 ? r.laenge_m : null;
  return {
    strecke, fahrzeug: sauber(r.fahrzeug, 120) || null, laengeM: laenge, refInfo: sauber(r.ref_info, 160) || "Referenz", duInfo: sauber(r.du_info, 160) || "Runde",
    nurMitglieder: r.nur_mitglieder === true, gueltigBis, erstellt, eigen: r.eigen === true, refZeit, duZeit, refDaten: r.ref_daten, duDaten: r.du_daten,
  };
}

async function archivRunde(z: Zeile, daten: unknown, zeit: number, id: number): Promise<ArchivRunde> {
  const d = await rundeDekodieren(ausBase64(daten));
  return {
    id, strecke: z.strecke, fahrzeug: z.fahrzeug, laengeM: z.laengeM, sitzung: "Geteilt", datum: z.erstellt, nr: 0, zeit, gueltig: !d.grund, grund: d.grund,
    daten: d.daten, ...(d.bewegung ? { bewegung: d.bewegung } : {}), flaechen: d.flaechen, ...(d.linie ? { linie: d.linie } : {}), ...(d.bedingungen ? { bedingungen: d.bedingungen } : {}), ...(d.quer ? { quer: d.quer } : {}), ...lackFelder(d),
  };
}

/** Geteilten Vergleich holen (mit Kennung) – wirft mit verständlicher Meldung */
export async function vergleichHolen(kennung: string): Promise<GeteilterVergleich> {
  const id = kennungAus(kennung);
  if (!id) throw new Error("Das ist kein gültiger Link zu einem geteilten Vergleich.");
  const { data, error } = await sb().rpc("vergleich_holen", { _id: id });
  if (error) throw new Error(await serverMeldung(meldung(error, "Der Vergleich ließ sich nicht laden.")));
  const z = zeilePruefen(Array.isArray(data) ? data[0] : data);
  if (!z) throw new Error("Dieser Vergleich ist nicht (mehr) verfügbar.");
  // eigene, negative Kennungen: nie mit Runden aus dem Archiv verwechselbar (−1 = optimale Runde)
  const [ref, du] = await Promise.all([archivRunde(z, z.refDaten, z.refZeit, -2), archivRunde(z, z.duDaten, z.duZeit, -3)]);
  return { id, strecke: z.strecke, fahrzeug: z.fahrzeug, laengeM: z.laengeM, refInfo: z.refInfo, duInfo: z.duInfo, nurMitglieder: z.nurMitglieder,
    gueltigBis: z.gueltigBis, erstellt: z.erstellt, eigen: z.eigen, ref, du };
}

export type MeinVergleich = { id: string; strecke: string; fahrzeug: string | null; refZeit: number; duZeit: number; nurMitglieder: boolean; gueltigBis: string; erstellt: string; notizen: number };

export async function meineVergleiche(): Promise<MeinVergleich[]> {
  const { data, error } = await sb().rpc("vergleich_meine");
  if (error) throw new Error(await serverMeldung(meldung(error, "Die geteilten Vergleiche ließen sich nicht laden.")));
  return (Array.isArray(data) ? data : []).slice(0, 10).flatMap((x: Record<string, unknown>) => {
    const z = zeilePruefen(x);
    const id = typeof x.id === "string" && UUID.test(x.id) ? x.id.toLowerCase() : null;
    if (!z || !id) return [];
    return [{ id, strecke: z.strecke, fahrzeug: z.fahrzeug, refZeit: z.refZeit, duZeit: z.duZeit, nurMitglieder: z.nurMitglieder, gueltigBis: z.gueltigBis,
      erstellt: z.erstellt, notizen: Number.isSafeInteger(x.notizen) ? Math.max(0, x.notizen as number) : 0 }];
  });
}

/** Eigene offene Coaching-Buchungen, an die der Vergleich kann (SQL 074). Fehlt die Funktion noch oder geht etwas schief: keine */
export type CoachZiel = { id: string; titel: string; coach: string; termin: string | null; vergleich: string | null };
export function coachZielePruefen(data: unknown): CoachZiel[] {
  return (Array.isArray(data) ? data : []).slice(0, 20).flatMap((x: Record<string, unknown>) => {
    if (typeof x?.booking_id !== "string" || !UUID.test(x.booking_id)) return [];
    const termin = typeof x.termin === "string" && !Number.isNaN(Date.parse(x.termin)) ? new Date(x.termin).toISOString() : null;
    return [{ id: x.booking_id, titel: sauber(x.titel, 80) || "Coaching", coach: sauber(x.coach, 40) || "Coach", termin,
      vergleich: typeof x.vergleich_id === "string" && UUID.test(x.vergleich_id) ? x.vergleich_id.toLowerCase() : null }];
  });
}
export async function coachZiele(): Promise<CoachZiel[]> {
  const { data, error } = await sb().rpc("coaching_vergleich_ziele");
  return error ? [] : coachZielePruefen(data);
}

/** Geteilten Vergleich an die Buchung hängen – liefert, bis wann er dort sichtbar bleibt */
export async function anBuchungHaengen(buchung: string, vergleich: string): Promise<string | null> {
  const { data, error } = await sb().rpc("coaching_vergleich_setzen", { _booking: buchung, _vergleich: vergleich });
  if (error) throw new Error(await serverMeldung(meldung(error, "Der Vergleich ließ sich nicht an die Buchung hängen.")));
  return typeof data === "string" && !Number.isNaN(Date.parse(data)) ? data : null;
}

export async function vergleichLoeschen(id: string): Promise<void> {
  if (!UUID.test(id)) throw new Error("Ungültige Kennung.");
  const { error } = await sb().from("vergleich_freigaben").delete().eq("id", id);
  if (error) throw new Error("Der geteilte Vergleich ließ sich nicht löschen.");
}

// ---------------------------------------------------------------- Notizen
export type Notiz = { id: number; stelle: number; text: string; von: string | null; vomErsteller: boolean; eigen: boolean; loeschbar: boolean; erstellt: string };

export function notizenPruefen(daten: unknown): Notiz[] {
  if (!Array.isArray(daten)) return [];
  return daten.slice(0, MAX_NOTIZEN).flatMap((x: unknown) => {
    if (!x || typeof x !== "object") return [];
    const r = x as Record<string, unknown>;
    const id = Number(r.id), stelle = Number(r.stelle), text = sauber(r.text, MAX_NOTIZ, true);
    const erstellt = typeof r.created_at === "string" && !Number.isNaN(Date.parse(r.created_at)) ? new Date(r.created_at).toISOString() : null;
    if (!Number.isSafeInteger(id) || id <= 0 || !Number.isFinite(stelle) || stelle < 0 || stelle > 1 || !text || !erstellt) return [];
    return [{ id, stelle, text, von: sauber(r.von, 40) || null, vomErsteller: r.vom_ersteller === true, eigen: r.eigen === true, loeschbar: r.loeschbar === true, erstellt }];
  }).sort((a, b) => a.stelle - b.stelle || a.erstellt.localeCompare(b.erstellt));
}

export async function notizenHolen(id: string): Promise<Notiz[]> {
  const { data, error } = await sb().rpc("vergleich_notizen_holen", { _id: id });
  if (error) throw new Error(await serverMeldung(meldung(error, "Die Notizen ließen sich nicht laden.")));
  return notizenPruefen(data);
}

export async function notizSchreiben(id: string, stelle: number, text: string): Promise<void> {
  const t = sauber(text, MAX_NOTIZ + 1, true);
  if (!t) throw new Error("Schreib zuerst etwas in die Notiz.");
  if ([...t].length > MAX_NOTIZ) throw new Error(`Eine Notiz hat höchstens ${MAX_NOTIZ} Zeichen.`);
  if (!Number.isFinite(stelle)) throw new Error("Ungültige Stelle.");
  const { error } = await sb().rpc("vergleich_notiz_schreiben", { _id: id, _stelle: Math.max(0, Math.min(1, stelle)), _text: t });
  if (error) throw new Error(await serverMeldung(meldung(error, "Die Notiz ließ sich nicht speichern.")));
}

export async function notizLoeschen(notiz: number): Promise<void> {
  const { error } = await sb().rpc("vergleich_notiz_loeschen", { _notiz: notiz });
  if (error) throw new Error(await serverMeldung(meldung(error, "Die Notiz ließ sich nicht löschen.")));
}

// ---------------------------------------------------------------- gemeinsam ansehen
/** Stand des Abspielens: Zeit seit Rundenbeginn (s), läuft, Tempo */
export type AbspielStand = { z: number; l: boolean; t: number };
export const TEMPO_GRENZEN = [0.05, 16] as const;

export function standPruefen(p: unknown): AbspielStand | null {
  if (!p || typeof p !== "object") return null;
  const r = p as Record<string, unknown>;
  if (typeof r.z !== "number" || !Number.isFinite(r.z) || r.z < 0 || r.z > 3600) return null;
  if (typeof r.l !== "boolean") return null;
  if (typeof r.t !== "number" || !Number.isFinite(r.t) || r.t < TEMPO_GRENZEN[0] || r.t > TEMPO_GRENZEN[1]) return null;
  return { z: r.z, l: r.l, t: r.t };
}

/**
 * Wann wird der eigene Stand gemeldet, wann ein fremder übernommen? Gemeldet wird, was jemand selbst tut: Start, Pause,
 * Tempo, Springen (mehr als 0,25 s neben dem erwarteten Stand) – und beim Abspielen alle 2 s zum Abgleich. Nach einem
 * übernommenen Stand schweigt die eigene Seite kurz, damit kein Hin und Her entsteht.
 */
export class Gleichlauf {
  private letzter: (AbspielStand & { um: number }) | null = null;
  private stillBis = 0;
  private gesendet = 0;
  private readonly senden: (s: AbspielStand) => void;
  constructor(senden: (s: AbspielStand) => void) {
    this.senden = senden;
  }
  beobachten(s: AbspielStand, jetzt: number) {
    const v = this.letzter;
    this.letzter = { ...s, um: jetzt };
    if (!v || jetzt < this.stillBis) return;
    const erwartet = v.l ? v.z + ((jetzt - v.um) / 1000) * v.t : v.z;
    const melden = v.l !== s.l || v.t !== s.t || Math.abs(s.z - erwartet) > 0.25 || (s.l && jetzt - this.gesendet >= 2000);
    if (!melden) return;
    this.gesendet = jetzt;
    this.senden({ z: Math.round(s.z * 1000) / 1000, l: s.l, t: s.t });
  }
  /** Eigenen Stand sofort melden (z. B. wenn jemand dazugekommen ist) */
  melden(s: AbspielStand, jetzt: number) {
    this.letzter = { ...s, um: jetzt };
    this.gesendet = jetzt;
    this.senden({ z: Math.round(s.z * 1000) / 1000, l: s.l, t: s.t });
  }
  /** Fremden Stand übernehmen: was ist zu tun (Zeit setzen, starten, anhalten, Tempo)? */
  uebernehmen(fremd: AbspielStand, eigen: AbspielStand, jetzt: number): { zeit: number | null; start: boolean; pause: boolean; tempo: number | null } {
    this.stillBis = jetzt + 400;
    const grenze = fremd.l && eigen.l ? 0.3 : 0.02; // beim gemeinsamen Abspielen nur deutliche Abweichungen korrigieren
    return {
      zeit: Math.abs(fremd.z - eigen.z) > grenze ? fremd.z : null,
      start: fremd.l && !eigen.l,
      pause: !fremd.l && eigen.l,
      tempo: fremd.t !== eigen.t ? fremd.t : null,
    };
  }
  /** Neu verbunden: nächste Beobachtung ist die Grundlage, nicht ein Sprung */
  zuruecksetzen() {
    this.letzter = null;
    this.stillBis = 0;
  }
}

export type Verbindung = { senden(s: AbspielStand): void; trennen(): void };
export type Ereignisse = { stand(s: AbspielStand): void; anzahl(n: number): void; status(ok: boolean): void };

/** Kanal „gemeinsam ansehen“ – nur der Stand des Abspielens, höchstens 10 Meldungen je Sekunde in jede Richtung */
export function gemeinsamVerbinden(id: string, e: Ereignisse): Verbindung {
  if (!UUID.test(id)) throw new Error("Ungültige Kennung.");
  const ich = zufall(9);
  const kanal: RealtimeChannel = sb().channel(`gsra-vergleich-${id.toLowerCase()}`, { config: { broadcast: { self: false }, presence: { key: ich } } });
  const fenster = { an: 0, rein: 0, raus: 0 };
  const zaehlen = (richtung: "rein" | "raus") => {
    const jetzt = Date.now();
    if (jetzt - fenster.an > 1000) Object.assign(fenster, { an: jetzt, rein: 0, raus: 0 });
    return ++fenster[richtung] <= 10;
  };
  kanal.on("broadcast", { event: "stand" }, (m: { payload?: unknown }) => {
    if (!zaehlen("rein")) return;
    const s = standPruefen(m.payload);
    if (s) e.stand(s);
  });
  kanal.on("presence", { event: "sync" }, () => e.anzahl(Math.min(99, Object.keys(kanal.presenceState()).length)));
  kanal.subscribe((status: string) => {
    if (status === "SUBSCRIBED") {
      void kanal.track({ da: 1 });
      e.status(true);
    } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") e.status(false);
  });
  return {
    senden(s) {
      if (zaehlen("raus")) void kanal.send({ type: "broadcast", event: "stand", payload: { z: s.z, l: s.l, t: s.t } });
    },
    trennen() {
      void kanal.untrack().catch(() => undefined);
      void sb().removeChannel(kanal);
    },
  };
}
