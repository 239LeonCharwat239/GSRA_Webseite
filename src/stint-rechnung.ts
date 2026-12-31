// GSRA – Rechnung des Stint-Planers: ohne Oberfläche und ohne Netz, getestet in tests/ui/stint.test.mjs.
// Zwei Arten: „auto“ (der Planer teilt alles selbst ein) und „eigen“ (eigene Stints; was dort leer bleibt, rechnet er aus).
// pruefen() begrenzt alles, was aus dem Konto, einem Link oder dem Gerätespeicher kommt.

export type Tempo = "normal" | "sparen" | "nass";
/** kann: eine Stelle je Rennstunde – j = kann, v = vielleicht, n = kann nicht; fehlende Stellen zählen als „kann“ */
export type Fahrer = { name: string; rundenzeit: number | null; verbrauch: number | null; kann: string };
/** Leere Werte (null) bestimmt der Planer. sprit: Liter im Tank zu Beginn. ist: so ist es im Rennen wirklich gelaufen */
export type EigenerStint = {
  fahrer: number | null; runden: number | null; sprit: number | null; reifen: boolean | null; tempo: Tempo;
  rundenzeit: number | null; spotter: number | null; notiz: string; ist: { zeit: number; runde: number } | null;
};
/** In Minuten, 0 = keine Vorgabe */
export type Regeln = { amStueck: number; gesamt: number; mindestens: number; pause: number };
export type Rennen = { simulation: string; fahrzeug: string; strecke: string; notizen: string };
export type Live = { aktiv: boolean; rennzeitMin: number; runde: number; sprit: number; stand: string };
export type Plan = {
  modus: "zeit" | "runden"; dauerMin: number; runden: number; start: string; startUtc: string;
  rundenzeit: number; verbrauch: number; tank: number; reserve: number; reifenRunden: number;
  boxgasse: number; tankrate: number; reifenzeit: number; fahrerwechsel: number; parallel: boolean;
  fahrer: Fahrer[]; stintsAmStueck: number; sparProzent: number; sparVerlust: number; nassProzent: number; nassVerlust: number;
  art: "auto" | "eigen"; eigene: EigenerStint[]; regeln: Regeln;
  rennen: Rennen; live: Live;
};
export type Stopp = { dauer: number; sprit: number; reifen: boolean; fahrerwechsel: boolean };
/** stopp: der Boxenstopp danach. moeglich: Runden, für die der Sprit reicht. */
export type Stint = {
  nr: number; fahrer: string; fahrerIdx: number; start: number; ende: number; startRunde: number; runden: number;
  spritStart: number; spritEnde: number; moeglich: number; rundenzeit: number; reifenNeu: boolean; reifenAlter: number;
  tempo: Tempo; gefahren: boolean; stopp: Stopp | null;
};
/** offen: was bis zum Ziel noch fehlt (eigene Stints reichen nicht). zuviel: eigene Stints hinter dem Ziel. */
export type Ergebnis = {
  stints: Stint[]; rennzeit: number; runden: number; boxzeit: number; sprit: number;
  offen: { sekunden: number; runden: number } | null; zuviel: number; fehler?: string;
};
/** Aktueller Stand im Rennen: von hier an wird neu gerechnet. ab: Nummer des laufenden eigenen Stints */
export type Ab = { zeit: number; runden: number; sprit: number; fahrerIdx: number; stintsDesFahrers: number; ab?: number; schon?: number };

export const MAX_STINTS = 300, MAX_FAHRER = 8, MAX_EIGENE = 120;
export const KEINE_REGELN: Regeln = { amStueck: 0, gesamt: 0, mindestens: 0, pause: 0 };
export const LEERER_STINT: EigenerStint = { fahrer: null, runden: null, sprit: null, reifen: null, tempo: "normal", rundenzeit: null, spotter: null, notiz: "", ist: null };
export const neuerFahrer = (nr: number): Fahrer => ({ name: `Fahrer ${nr}`, rundenzeit: null, verbrauch: null, kann: "" });
export const STANDARD: Plan = {
  modus: "zeit", dauerMin: 120, runden: 60, start: "", startUtc: "",
  rundenzeit: 105, verbrauch: 3.1, tank: 100, reserve: 1, reifenRunden: 0,
  boxgasse: 30, tankrate: 2.5, reifenzeit: 20, fahrerwechsel: 15, parallel: false,
  fahrer: [neuerFahrer(1), neuerFahrer(2)], stintsAmStueck: 1, sparProzent: 5, sparVerlust: 0.3, nassProzent: 8, nassVerlust: 12,
  art: "auto", eigene: [], regeln: KEINE_REGELN,
  rennen: { simulation: "", fahrzeug: "", strecke: "", notizen: "" },
  live: { aktiv: false, rennzeitMin: 0, runde: 0, sprit: 0, stand: "" },
};

// ---------- Werte prüfen ----------
/** Fehlende oder leere Werte → Standardwert (nicht 0), sonst auf die Grenzen begrenzen */
export function zahl(v: unknown, min: number, max: number, std: number): number {
  const roh = typeof v === "number" ? v : String(v ?? "").trim();
  if (roh === "") return std;
  const n = typeof roh === "number" ? roh : Number(roh.replace(",", "."));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : std;
}
const oder = (v: unknown, min: number, max: number): number | null => {
  if (v == null || v === "") return null;
  const n = zahl(v, min, max, NaN);
  return Number.isNaN(n) ? null : n;
};
export const text = (v: unknown, max: number): string => String(v ?? "").replace(/[\u0000-\u0008\u000b-\u001f<>]/g, "").trim().slice(0, max);
/** Ortszeit für das Feld „Start“ aus einem Zeitpunkt mit Zeitzone */
export function ortszeit(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function pruefen(roh: Partial<Plan>): Plan {
  const S = STANDARD;
  const fahrer = (Array.isArray(roh.fahrer) ? roh.fahrer.slice(0, MAX_FAHRER) : []).map((f, i): Fahrer => ({
    name: text(f?.name, 30) || `Fahrer ${i + 1}`, rundenzeit: oder(f?.rundenzeit, 20, 1200), verbrauch: oder(f?.verbrauch, 0.05, 50),
    kann: typeof f?.kann === "string" ? f.kann.replace(/[^jvn]/g, "j").slice(0, 48).replace(/j+$/, "") : "",
  }));
  const alle = fahrer.length ? fahrer : S.fahrer.map((f) => ({ ...f }));
  const wer = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v < alle.length ? v : null);
  const eigene = (Array.isArray(roh.eigene) ? roh.eigene.slice(0, MAX_EIGENE) : []).map((e): EigenerStint => {
    const runden = oder(e?.runden, 1, 2000), z = oder(e?.ist?.zeit, 0, 200_000), r = oder(e?.ist?.runde, 0, 5000);
    return {
      fahrer: wer(e?.fahrer), runden: runden == null ? null : Math.round(runden), sprit: oder(e?.sprit, 0, 500),
      reifen: typeof e?.reifen === "boolean" ? e.reifen : null, tempo: e?.tempo === "sparen" || e?.tempo === "nass" ? e.tempo : "normal",
      rundenzeit: oder(e?.rundenzeit, 20, 1200), spotter: wer(e?.spotter), notiz: text(e?.notiz, 120),
      ist: z == null || r == null ? null : { zeit: z, runde: Math.round(r) },
    };
  });
  const g = (roh.regeln || {}) as Partial<Regeln>, r = (roh.rennen || {}) as Partial<Rennen>, l = (roh.live || {}) as Partial<Live>;
  // Der Start liegt als fester Zeitpunkt im Plan: Wer in einer anderen Zeitzone mitplant, sieht seine eigene Uhrzeit
  const utc = typeof roh.startUtc === "string" && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(roh.startUtc) && !Number.isNaN(Date.parse(roh.startUtc)) ? roh.startUtc : "";
  const start = utc ? ortszeit(utc) : typeof roh.start === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(roh.start) && !Number.isNaN(Date.parse(roh.start)) ? roh.start : "";
  return {
    modus: roh.modus === "runden" ? "runden" : "zeit",
    dauerMin: zahl(roh.dauerMin, 5, 2000, S.dauerMin), runden: Math.round(zahl(roh.runden, 1, 5000, S.runden)),
    start, startUtc: start ? utc || new Date(start).toISOString() : "",
    rundenzeit: zahl(roh.rundenzeit, 20, 1200, S.rundenzeit), verbrauch: zahl(roh.verbrauch, 0.05, 50, S.verbrauch),
    tank: zahl(roh.tank, 1, 500, S.tank), reserve: zahl(roh.reserve, 0, 50, S.reserve), reifenRunden: Math.round(zahl(roh.reifenRunden, 0, 2000, 0)),
    boxgasse: zahl(roh.boxgasse, 0, 300, S.boxgasse), tankrate: zahl(roh.tankrate, 0.1, 20, S.tankrate),
    reifenzeit: zahl(roh.reifenzeit, 0, 120, S.reifenzeit), fahrerwechsel: zahl(roh.fahrerwechsel, 0, 120, S.fahrerwechsel), parallel: Boolean(roh.parallel),
    fahrer: alle, stintsAmStueck: Math.round(zahl(roh.stintsAmStueck, 1, 6, 1)),
    sparProzent: zahl(roh.sparProzent, 0, 30, S.sparProzent), sparVerlust: zahl(roh.sparVerlust, 0, 5, S.sparVerlust),
    nassProzent: zahl(roh.nassProzent, 0, 40, S.nassProzent), nassVerlust: zahl(roh.nassVerlust, 0, 120, S.nassVerlust),
    art: roh.art === "eigen" ? "eigen" : "auto", eigene,
    regeln: { amStueck: zahl(g.amStueck, 0, 1440, 0), gesamt: zahl(g.gesamt, 0, 2000, 0), mindestens: zahl(g.mindestens, 0, 2000, 0), pause: zahl(g.pause, 0, 1440, 0) },
    rennen: { simulation: text(r.simulation, 40), fahrzeug: text(r.fahrzeug, 60), strecke: text(r.strecke, 60), notizen: text(r.notizen, 500) },
    live: {
      aktiv: Boolean(l.aktiv), rennzeitMin: zahl(l.rennzeitMin, 0, 2000, 0), runde: Math.round(zahl(l.runde, 0, 5000, 0)),
      sprit: zahl(l.sprit, 0, 500, 0), stand: typeof l.stand === "string" && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(l.stand) ? l.stand : "",
    },
  };
}

// ---------- Fahrer ----------
/** Schlechteste Angabe in diesem Zeitraum (Sekunden seit dem Start): j, v oder n */
export function kannFahren(f: Fahrer | undefined, von: number, bis: number): "j" | "v" | "n" {
  if (!f?.kann) return "j";
  let ergebnis: "j" | "v" = "j";
  for (let h = Math.max(0, Math.floor(von / 3600)); h * 3600 < bis - 1; h++) {
    const z = f.kann[h];
    if (z === "n") return "n";
    if (z === "v") ergebnis = "v";
  }
  return ergebnis;
}
type Stand = { gesamt: number; ende: number };
const mitVorgaben = (p: Plan) => p.fahrer.some((f) => f.kann) || Object.values(p.regeln).some((v) => v > 0);

/** Wer fährt als Nächstes? Ohne Vorgaben reihum; sonst wer darf und kann, zuerst wer am dringendsten Fahrzeit braucht. */
function naechsterFahrer(p: Plan, stand: Stand[], jetzt: number, zeit: number, dauer: number, amStueck: { stints: number; zeit: number }, ende: number): number {
  const n = p.fahrer.length;
  if (n < 2) return 0;
  const bleiben = amStueck.stints > 0 && amStueck.stints < p.stintsAmStueck;
  if (!mitVorgaben(p)) return bleiben ? jetzt : amStueck.stints > 0 ? (jetzt + 1) % n : jetzt;
  const { gesamt, amStueck: stueck, pause } = p.regeln, anteil = ende / n;
  let bester = jetzt, note = -Infinity;
  for (let k = 0; k < n; k++) {
    const i = (jetzt + (amStueck.stints > 0 ? 1 : 0) + k) % n, selbst = i === jetzt && amStueck.stints > 0, s = stand[i], kann = kannFahren(p.fahrer[i], zeit, zeit + dauer);
    let frei = 0;
    for (let h = zeit; h < ende; h += 3600) if (p.fahrer[i].kann[Math.floor(h / 3600)] !== "n") frei += Math.min(3600, ende - h);
    let w = (anteil - s.gesamt) / Math.max(frei, dauer, 1) - k * 1e-6;
    if (kann === "n") w -= 1000; else if (kann === "v") w -= 2;
    if (gesamt && s.gesamt + dauer > gesamt * 60 + 1) w -= 300;
    if (selbst && stueck && amStueck.zeit + dauer > stueck * 60 + 1) w -= 200;
    if (!selbst && pause && s.gesamt > 0 && zeit - s.ende < pause * 60) w -= 100;
    if (selbst) w += bleiben && anteil - s.gesamt > dauer * 0.6 ? 50 : -10; // am Stück nur, solange noch Fahrzeit fehlt
    if (w > note) { note = w; bester = i; }
  }
  return bester;
}

// ---------- Berechnung ----------
const leer = (fehler?: string): Ergebnis => ({ stints: [], rennzeit: 0, runden: 0, boxzeit: 0, sprit: 0, offen: null, zuviel: 0, ...(fehler ? { fehler } : {}) });

export function berechnen(p: Plan, verbrauchFaktor = 1, zeitPlus = 0, ab?: Ab): Ergebnis {
  if (Math.floor((p.tank - p.reserve) / (p.verbrauch * verbrauchFaktor)) < 1) return leer("Mit dieser Tankgröße, Reserve und diesem Verbrauch schafft das Auto keine einzige Runde.");
  const eigen = p.art === "eigen", dauer = p.dauerMin * 60, reifenGrenze = p.reifenRunden > 0 ? p.reifenRunden : Infinity;
  const werte = (i: number, e?: EigenerStint) => {
    const tempo = e?.tempo ?? "normal", f = p.fahrer[i];
    return {
      lt: (e?.rundenzeit ?? (f?.rundenzeit ?? p.rundenzeit) + (tempo === "sparen" ? p.sparVerlust : tempo === "nass" ? p.nassVerlust : 0)) + zeitPlus,
      v: (f?.verbrauch ?? p.verbrauch) * verbrauchFaktor * (1 - (tempo === "sparen" ? p.sparProzent : tempo === "nass" ? p.nassProzent : 0) / 100),
    };
  };
  const rest = (zeit: number, runden: number, lt: number) => (p.modus === "runden" ? p.runden - runden : zeit >= dauer ? 0 : Math.ceil((dauer - zeit) / lt - 1e-9));
  const ungefaehr = p.modus === "zeit" ? dauer : p.runden * p.rundenzeit;
  const stand: Stand[] = p.fahrer.map(() => ({ gesamt: 0, ende: -Infinity }));

  const stints: Stint[] = [];
  let zeit = ab?.zeit ?? 0, runden = ab?.runden ?? 0, boxzeit = 0, verbraucht = 0, alter = 0, tankRest = ab?.sprit ?? 0;
  let fahrer = Math.min(ab?.fahrerIdx ?? 0, p.fahrer.length - 1), amStueck = { stints: ab?.stintsDesFahrers ?? 0, zeit: 0 }, k = ab?.ab ?? 0;
  // Erster Fahrer: der eigene, sonst wer zum Start kann
  if (!ab) fahrer = (eigen ? p.eigene[0]?.fahrer : null) ?? naechsterFahrer(p, stand, 0, 0, Math.min(ungefaehr, 3600), { stints: 0, zeit: 0 }, ungefaehr);
  let fertig = false;
  while (stints.length < MAX_STINTS && !(eigen && k >= p.eigene.length)) {
    const e = eigen ? p.eigene[k] : undefined, laeuft = Boolean(ab) && !stints.length;
    const { lt, v } = werte(fahrer, e), voll = Math.max(0, Math.floor((p.tank - p.reserve) / v + 1e-9));
    const bisZiel = rest(zeit, runden, lt);
    if (bisZiel <= 0) { fertig = true; break; }
    // Tank: der laufende Stint hat, was drin ist; sonst eigene Angabe oder genau so viel, wie er braucht
    const fest = laeuft ? tankRest : e?.sprit != null ? Math.min(p.tank, Math.max(tankRest, e.sprit)) : null;
    const moeglich = fest == null ? voll : Math.max(0, Math.floor((fest - p.reserve) / v + 1e-9));
    const ist = e?.ist && e.ist.runde >= runden && e.ist.zeit > zeit ? e.ist : null;
    const gewuenscht = e?.runden == null ? null : Math.max(1, e.runden - (laeuft ? ab?.schon ?? 0 : 0));
    const geplant = Math.min(gewuenscht ?? moeglich, bisZiel), r = ist ? ist.runde - runden : geplant;
    if (r <= 0 && !laeuft && !ist) break; // Tank zu klein für diesen Fahrer
    // Kam das Auto früher herein, war trotzdem der geplante Sprit im Tank
    const spritStart = fest ?? Math.max(tankRest, Math.min(p.tank, Math.max(geplant, r) * v + p.reserve));
    const ende = ist ? ist.zeit : zeit + r * lt;
    const s: Stint = {
      nr: k + 1, fahrer: p.fahrer[fahrer]?.name || `Fahrer ${fahrer + 1}`, fahrerIdx: fahrer, start: zeit, ende, startRunde: runden, runden: r,
      spritStart, spritEnde: Math.max(0, spritStart - r * v), moeglich, rundenzeit: ist && r > 0 ? (ist.zeit - zeit) / r : lt,
      reifenNeu: !stints.length && !ab ? true : alter === 0, reifenAlter: alter, tempo: e?.tempo ?? "normal", gefahren: Boolean(ist), stopp: null,
    };
    stints.push(s);
    zeit = ende; runden += r; alter += r; verbraucht += r * v; tankRest = s.spritEnde;
    stand[fahrer].gesamt += s.ende - s.start; stand[fahrer].ende = zeit;
    amStueck = { stints: amStueck.stints + 1, zeit: amStueck.zeit + s.ende - s.start };
    k++;

    // Boxenstopp, wenn noch gefahren wird
    const danach = eigen ? p.eigene[k] : undefined;
    if (rest(zeit, runden, lt) <= 0) { fertig = true; break; }
    if (eigen && !danach) break;
    const schaetz = Math.min(voll * lt, Math.max(0, ungefaehr - zeit));
    const naechster = danach?.fahrer ?? naechsterFahrer(p, stand, fahrer, zeit, schaetz, amStueck, ungefaehr);
    const wechsel = naechster !== fahrer, w = werte(naechster, danach), vollDann = Math.max(0, Math.floor((p.tank - p.reserve) / w.v + 1e-9));
    const box = (runde: number) => {
      const ziel = danach?.sprit != null ? Math.min(p.tank, Math.max(tankRest, danach.sprit)) : Math.max(tankRest, Math.min(p.tank, runde * w.v + p.reserve));
      const tanken = Math.max(0, ziel - tankRest), reifen = danach?.reifen ?? (alter + runde > reifenGrenze && alter > 0);
      const teile = [tanken / p.tankrate, reifen ? p.reifenzeit : 0, wechsel ? p.fahrerwechsel : 0];
      return { dauer: p.boxgasse + (p.parallel ? Math.max(...teile) : teile[0] + teile[1] + teile[2]), sprit: tanken, reifen, fahrerwechsel: wechsel };
    };
    // Zweimal rechnen: Während des Stopps läuft die Uhr, danach sind es oft weniger Runden – und weniger Sprit
    const plan = (z: number) => Math.min(danach?.runden ?? vollDann, Math.max(1, rest(z, runden, w.lt)));
    const erst = box(plan(zeit));
    if (rest(zeit + erst.dauer, runden, w.lt) <= 0) { fertig = true; break; } // Die Zeit läuft in der Box ab: kein weiterer Stint
    s.stopp = box(plan(zeit + erst.dauer));
    zeit += s.stopp.dauer; boxzeit += s.stopp.dauer; tankRest += s.stopp.sprit;
    if (s.stopp.reifen) alter = 0;
    if (wechsel) { fahrer = naechster; amStueck = { stints: 0, zeit: 0 }; }
  }
  const { lt } = werte(fahrer), fehlt = rest(zeit, runden, lt);
  const getankt = stints.reduce((a, s) => a + (s.stopp?.sprit ?? 0), 0);
  return {
    stints, rennzeit: zeit, runden, boxzeit, sprit: ab ? getankt : verbraucht + p.reserve,
    offen: !fertig && fehlt > 0 ? { runden: fehlt, sekunden: p.modus === "zeit" ? dauer - zeit : fehlt * lt } : null,
    zuviel: eigen ? Math.max(0, p.eigene.length - k) : 0,
  };
}

/** Wer fährt laut Plan zu diesem Zeitpunkt (Rennzeit in Sekunden)? */
export const stintZurZeit = (e: Ergebnis, sek: number): Stint | null => e.stints.find((s) => sek >= s.start && sek < (s.stopp ? s.ende + s.stopp.dauer : s.ende)) ?? null;

/** Eingetragener Live-Stand → Ausgangspunkt für die Neuberechnung */
export function liveAb(p: Plan, basis: Ergebnis): Ab | null {
  if (!p.live.aktiv || p.live.sprit <= 0) return null;
  const zeit = p.live.rennzeitMin * 60, runden = p.live.runde || (p.modus === "zeit" ? Math.floor(zeit / p.rundenzeit) : 0);
  const stelle = basis.stints.findIndex((s) => zeit >= s.start && zeit < (s.stopp ? s.ende + s.stopp.dauer : s.ende)), i = stelle < 0 ? basis.stints.length - 1 : stelle, jetzt = basis.stints[i];
  if (!jetzt) return null;
  let amStueck = 0;
  for (let j = i; j >= 0 && basis.stints[j].fahrerIdx === jetzt.fahrerIdx; j--) amStueck++;
  return { zeit, runden, sprit: p.live.sprit, fahrerIdx: jetzt.fahrerIdx, stintsDesFahrers: Math.max(0, amStueck - 1), ab: i, schon: Math.max(0, runden - jetzt.startRunde) };
}

// ---------- Eigene Stints ----------
/** Automatischen Plan als eigene Stints übernehmen: Die Fahrer stehen fest, alles andere rechnet weiter mit */
export function alsEigene(p: Plan, e: Ergebnis = berechnen(p)): EigenerStint[] {
  return e.stints.slice(0, MAX_EIGENE).map((s, i) => ({ ...(p.art === "eigen" && p.eigene[i] ? p.eigene[i] : LEERER_STINT), fahrer: s.fahrerIdx }));
}
/** Den offenen Rest bis zum Ziel mit Stints füllen */
export function restFuellen(p: Plan): EigenerStint[] {
  const eigene = p.eigene.map((e) => ({ ...e }));
  for (let i = 0; i < MAX_EIGENE && eigene.length < MAX_EIGENE; i++) {
    const e = berechnen({ ...p, art: "eigen", eigene });
    if (e.fehler || (eigene.length && !e.offen)) break;
    const letzter = e.stints[e.stints.length - 1];
    eigene.push({ ...LEERER_STINT });
    const neu = berechnen({ ...p, art: "eigen", eigene });
    if (neu.stints.length <= (letzter ? e.stints.length : 0)) { eigene.pop(); break; } // kein weiterer Stint möglich
    eigene[eigene.length - 1].fahrer = neu.stints[neu.stints.length - 1].fahrerIdx;
  }
  return eigene;
}
/** Fahrer neu und gerecht verteilen; Runden, Reifen und Notizen bleiben, gefahrene Stints auch */
export const gerechtVerteilen = (p: Plan): EigenerStint[] => {
  const offen = p.eigene.map((e) => (e.ist ? { ...e } : { ...e, fahrer: null }));
  const e = berechnen({ ...p, art: "eigen", eigene: offen });
  return offen.map((x, i) => ({ ...x, fahrer: x.ist ? x.fahrer : e.stints[i]?.fahrerIdx ?? p.eigene[i].fahrer }));
};
/** Einen Stint in zwei gleich lange teilen */
export function teilen(eigene: EigenerStint[], i: number, runden: number): EigenerStint[] {
  if (runden < 2 || !eigene[i] || eigene.length >= MAX_EIGENE) return eigene;
  const a = Math.ceil(runden / 2), e = eigene[i];
  return [...eigene.slice(0, i), { ...e, runden: a, ist: null }, { ...e, runden: runden - a, sprit: null, reifen: null, notiz: "", ist: null }, ...eigene.slice(i + 1)];
}
export function verschieben<T>(liste: T[], von: number, nach: number): T[] {
  if (von === nach || von < 0 || nach < 0 || von >= liste.length || nach >= liste.length) return liste;
  const neu = [...liste], [x] = neu.splice(von, 1);
  neu.splice(nach, 0, x);
  return neu;
}
/** Fahrer entfernt: Nummern in den eigenen Stints nachziehen */
export const ohneFahrer = (eigene: EigenerStint[], weg: number): EigenerStint[] => {
  const n = (v: number | null) => (v == null || v === weg ? null : v > weg ? v - 1 : v);
  return eigene.map((e) => ({ ...e, fahrer: n(e.fahrer), spotter: n(e.spotter) }));
};

// ---------- Hinweise ----------
/** loesung: Ein Klick behebt es – Runden kürzen oder einen anderen Fahrer einsetzen */
export type Hinweis = { stint: number | null; art: "fehler" | "warnung"; text: string; loesung?: { runden?: number; fahrer?: number; text: string } };

const std = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, "0")} h` : `${Math.round(min)} min`);

export function hinweise(p: Plan, e: Ergebnis): Hinweis[] {
  const out: Hinweis[] = [], gesamt = new Map<number, number>(), letztesEnde = new Map<number, number>();
  let stueck = 0;
  e.stints.forEach((s, i) => {
    const vor = e.stints[i - 1], name = s.fahrer, dauer = s.ende - s.start;
    stueck = vor && vor.fahrerIdx === s.fahrerIdx ? stueck + dauer : dauer;
    if (s.gefahren) { gesamt.set(s.fahrerIdx, (gesamt.get(s.fahrerIdx) ?? 0) + dauer); letztesEnde.set(s.fahrerIdx, s.ende); return; }
    if (s.runden > s.moeglich) out.push({ stint: s.nr, art: "fehler", text: `Stint ${s.nr}: Der Sprit reicht nur für ${s.moeglich} ${s.moeglich === 1 ? "Runde" : "Runden"}.`, ...(s.moeglich > 0 ? { loesung: { runden: s.moeglich, text: "Kürzen" } } : {}) });
    const kann = kannFahren(p.fahrer[s.fahrerIdx], s.start, s.ende);
    if (kann !== "j") {
      const frei = p.fahrer.findIndex((f, j) => j !== s.fahrerIdx && kannFahren(f, s.start, s.ende) === "j");
      out.push({ stint: s.nr, art: kann === "n" ? "fehler" : "warnung", text: kann === "n" ? `Stint ${s.nr}: ${name} kann in dieser Zeit nicht.` : `Stint ${s.nr}: ${name} kann in dieser Zeit nur vielleicht.`,
        ...(frei >= 0 ? { loesung: { fahrer: frei, text: `${p.fahrer[frei].name} einsetzen` } } : {}) });
    }
    if (p.regeln.amStueck && stueck > p.regeln.amStueck * 60 + 30 && !(vor && vor.fahrerIdx === s.fahrerIdx && stueck - dauer > p.regeln.amStueck * 60 + 30))
      out.push({ stint: s.nr, art: "warnung", text: `Stint ${s.nr}: ${name} fährt ${std(stueck / 60)} am Stück, erlaubt sind ${std(p.regeln.amStueck)}.` });
    if (p.regeln.pause && letztesEnde.has(s.fahrerIdx) && vor?.fahrerIdx !== s.fahrerIdx && s.start - (letztesEnde.get(s.fahrerIdx) ?? 0) < p.regeln.pause * 60 - 30)
      out.push({ stint: s.nr, art: "warnung", text: `Stint ${s.nr}: ${name} hatte erst ${std((s.start - (letztesEnde.get(s.fahrerIdx) ?? 0)) / 60)} Pause, vorgesehen sind ${std(p.regeln.pause)}.` });
    if (p.reifenRunden > 0 && s.reifenAlter + s.runden > p.reifenRunden && s.reifenAlter <= p.reifenRunden)
      out.push({ stint: s.nr, art: "warnung", text: `Stint ${s.nr}: Die Reifen wären am Ende ${s.reifenAlter + s.runden} Runden alt, sie halten laut Plan ${p.reifenRunden}.` });
    gesamt.set(s.fahrerIdx, (gesamt.get(s.fahrerIdx) ?? 0) + dauer);
    letztesEnde.set(s.fahrerIdx, s.ende);
  });
  if (p.fahrer.length > 1) p.fahrer.forEach((f, i) => {
    const g = (gesamt.get(i) ?? 0) / 60;
    if (p.regeln.gesamt && g > p.regeln.gesamt + 0.5) out.push({ stint: null, art: "warnung", text: `${f.name} fährt insgesamt ${std(g)}, erlaubt sind ${std(p.regeln.gesamt)}.` });
    if (p.regeln.mindestens && g < p.regeln.mindestens - 0.5 && !e.offen) out.push({ stint: null, art: "warnung", text: `${f.name} fährt insgesamt nur ${std(g)}, nötig sind ${std(p.regeln.mindestens)}.` });
  });
  return out;
}

// ---------- Weitergeben ----------
export type Termin = { titel: string; von: Date; bis: Date; text: string };
/** Kalenderdatei mit Erinnerung 15 Minuten vorher */
export function kalenderDatei(termine: Termin[], jetzt = new Date()): string {
  const z = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const t = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");
  // Zeilen über 75 Zeichen werden laut Standard umgebrochen
  const falten = (s: string) => { const teile: string[] = []; let r = s; while (r.length > 70) { teile.push(r.slice(0, 70)); r = ` ${r.slice(70)}`; } return [...teile, r].join("\r\n"); };
  const zeilen = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//GSRA//Stint-Planer//DE", "CALSCALE:GREGORIAN"];
  termine.forEach((x, i) => zeilen.push("BEGIN:VEVENT", `UID:${z(x.von)}-${i}@gsra-stintplan`, `DTSTAMP:${z(jetzt)}`, `DTSTART:${z(x.von)}`, `DTEND:${z(x.bis)}`,
    falten(`SUMMARY:${t(x.titel)}`), falten(`DESCRIPTION:${t(x.text)}`), "BEGIN:VALARM", "ACTION:DISPLAY", falten(`DESCRIPTION:${t(x.titel)}`), "TRIGGER:-PT15M", "END:VALARM", "END:VEVENT"));
  return [...zeilen, "END:VCALENDAR", ""].join("\r\n");
}
