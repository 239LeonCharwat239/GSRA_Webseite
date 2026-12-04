// Entwicklungswerkzeug (Wunsch 04.12.): macht aus einer eigenen Aufzeichnung (.gsra) eine Telemetrie-Datei im Format von
// iRacing (.ibt) – mit erfundener, aber stimmiger Lage (GPS), Höhe, Fahrlinie und Randsteinen. Damit lässt sich der
// .ibt-Import samt 3D-Ansicht am Laptop prüfen, ohne dass iRacing läuft. Die Datei landet wie die Aufzeichnung in
// ../privat-testdaten (nie im Repository).
//
//   node werkzeuge/ibt-aus-aufzeichnung.ts                       → privat-testdaten/monza-test.gsra
//   node werkzeuge/ibt-aus-aufzeichnung.ts pfad\zur\datei.gsra
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { lesen } from "../src/aufzeichnung.ts";
import { Rundenzaehler } from "../src/runden.ts";
import { karteBauen } from "../src/strecke.ts";
import { IBT_VARS, ibtSchreiben } from "./ibt-schreiben.ts";

const quelle = resolve(process.argv[2] ?? resolve(import.meta.dirname, "../../privat-testdaten/monza-test.gsra"));
const ziel = quelle.replace(/\.gsra$/i, ".ibt");
const a = await lesen(readFileSync(quelle));
const sitzung = a.sitzungen.at(-1)?.sitzung;
if (!sitzung?.strecke) throw new Error("Die Aufzeichnung enthält keine Sitzungsinfo mit Strecke.");

// Streckenmitte: Karte der besten gültigen Runde, nach Metern gleichmäßig neu verteilt
const zaehler = new Rundenzaehler(10_000);
for (const p of a.proben) zaehler.aufnehmen(p);
const beste = [...zaehler.runden].filter((r) => r.gueltig && r.punkte.length > 100).sort((x, y) => x.zeit - y.zeit)[0];
if (!beste) throw new Error("Keine gültige Runde in der Aufzeichnung.");
const karte = karteBauen(beste.punkte);
if (!karte) throw new Error("Aus der besten Runde lässt sich keine Karte bauen.");
const M = 4000;
const roh = Array.from({ length: karte.x.length }, (_, i) => [karte.x[i], karte.y[i]] as const);
const sk = [0];
for (let i = 1; i < roh.length; i++) sk.push(sk[i - 1] + Math.hypot(roh[i][0] - roh[i - 1][0], roh[i][1] - roh[i - 1][1]));
const L = sk.at(-1)!;
const cx = new Float64Array(M + 1), cy = new Float64Array(M + 1);
for (let i = 0, j = 0; i <= M; i++) {
  const s = (i / M) * L;
  while (j < roh.length - 2 && sk[j + 1] < s) j++;
  const f = sk[j + 1] > sk[j] ? (s - sk[j]) / (sk[j + 1] - sk[j]) : 0;
  cx[i] = roh[j][0] + (roh[j + 1][0] - roh[j][0]) * f;
  cy[i] = roh[j][1] + (roh[j + 1][1] - roh[j][1]) * f;
}
const ring = (i: number) => ((i % M) + M) % M;
const richtung = new Float64Array(M);
for (let i = 0; i < M; i++) richtung[i] = Math.atan2(cx[ring(i + 1)] - cx[ring(i - 1)], cy[ring(i + 1)] - cy[ring(i - 1)]);
const glatt = (w: Float64Array, r: number) => w.map((_, i) => { let s = 0; for (let k = -r; k <= r; k++) s += w[ring(i + k)]; return s / (2 * r + 1); });
// Krümmung (> 0 rechts) → Fahrlinie innen am Scheitel, geglättet
const schritt = L / M;
const kr = new Float64Array(M);
for (let i = 0; i < M; i++) {
  let d = richtung[ring(i + 5)] - richtung[ring(i - 5)];
  d = Math.atan2(Math.sin(d), Math.cos(d));
  kr[i] = d / (10 * schritt);
}
const versatz = glatt(glatt(kr.map((k) => Math.max(-4.5, Math.min(4.5, k * 900))), Math.round(25 / schritt)), Math.round(25 / schritt));
const hoehe = (u: number) => 160 + 12 * Math.sin(2 * Math.PI * u) + 4 * Math.sin(6 * Math.PI * u + 1);

const lat0 = 45.62, lon0 = 9.28, R = 6378137;
const kGrad = (Math.PI / 180) * R, cosB = Math.cos((lat0 * Math.PI) / 180);
const zeilen: Array<Record<string, number>> = [];
for (const p of a.proben) {
  if (p.zeit == null || p.anteil == null || p.tempo == null) continue;
  const u = ((p.anteil % 1) + 1) % 1;
  const f = u * M, i = Math.floor(f) % M, g = f - Math.floor(f);
  const x = cx[i] + (cx[i + 1] - cx[i]) * g, y = cy[i] + (cy[i + 1] - cy[i]) * g;
  const h = richtung[i], o = versatz[i] + (versatz[ring(i + 1)] - versatz[i]) * g;
  const px = x + Math.cos(h) * o, py = y - Math.sin(h) * o;
  zeilen.push({
    SessionTime: p.zeit, Lap: p.runde ?? 0, LapDistPct: u, LapDist: u * L, Speed: p.tempo,
    Throttle: p.gas ?? 0, Brake: p.bremse ?? 0, Gear: p.gang ?? 0, SteeringWheelAngle: p.lenkung ?? 0, YawNorth: p.richtung ?? h,
    Lat: lat0 + py / kGrad, Lon: lon0 + px / (kGrad * cosB), Alt: hoehe(u),
    PlayerTrackSurfaceMaterial: Math.abs(o) >= 4.2 ? 12 : 1,
    PlayerTrackSurface: p.lage ?? (p.inBox ? 1 : 3), OnPitRoad: p.inBox ? 1 : 0, PlayerCarMyIncidentCount: p.vorfaelle ?? 0,
  });
}
const yaml = `---\nWeekendInfo:\n TrackDisplayName: ${sitzung.strecke}\n TrackLength: ${(L / 1000).toFixed(2)} km\nDriverInfo:\n DriverCarIdx: 0\n Drivers:\n - CarIdx: 0\n   UserName: Test\n   CarScreenName: ${sitzung.fahrzeug ?? "Testwagen"}\n...\n`;
writeFileSync(ziel, ibtSchreiben({ yaml, vars: IBT_VARS, zeilen, startZeit: zeilen[0]?.SessionTime ?? 0 }));
console.log(`${ziel}: ${zeilen.length} Zeilen, Strecke ${sitzung.strecke} (${L.toFixed(0)} m), Auto ${sitzung.fahrzeug}, ${zaehler.runden.length} Runden in der Aufzeichnung`);
