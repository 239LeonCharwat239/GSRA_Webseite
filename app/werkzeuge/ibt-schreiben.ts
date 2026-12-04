// Schreibt eine .ibt-Datei im Format von iRacing – nur für Tests und die Entwicklungs-Vorschau (Wunsch 04.12.).
// Aufbau: Kopf (112 Byte), Unterkopf (32 Byte: Startdatum, Startzeit, Endzeit, Runden, Zeilen), Variablen (je 144 Byte),
// Sitzungsinfo (YAML, Latin-1), dann alle Datenzeilen hintereinander.

/** Typ wie im iRacing-SDK: 0 Zeichen, 1 bool, 2 int, 3 Bitfeld, 4 float, 5 double */
export type IbtVar = { name: string; typ: 0 | 1 | 2 | 3 | 4 | 5 };
const GROESSE = [1, 1, 4, 4, 4, 8];

export function ibtSchreiben(o: { yaml: string; vars: IbtVar[]; zeilen: Array<Record<string, number>>; startSek?: number; startZeit?: number }): Uint8Array {
  const lage: number[] = [];
  let zeile = 0;
  for (const v of o.vars) {
    lage.push(zeile);
    zeile += GROESSE[v.typ];
  }
  zeile = Math.ceil(zeile / 16) * 16;
  const yaml = new Uint8Array([...o.yaml].map((c) => Math.min(255, c.charCodeAt(0))));
  const varPos = 144, infoPos = varPos + o.vars.length * 144, zeilenPos = Math.ceil((infoPos + yaml.length + 1) / 16) * 16;
  const b = new Uint8Array(zeilenPos + o.zeilen.length * zeile);
  const dv = new DataView(b.buffer);
  const i = (p: number, w: number) => dv.setInt32(p, w, true);
  i(0, 2); i(4, 1); i(8, 60); i(12, 1); i(16, yaml.length); i(20, infoPos); i(24, o.vars.length); i(28, varPos); i(32, 1); i(36, zeile);
  i(48, o.zeilen.length); i(52, zeilenPos);
  dv.setBigInt64(112, BigInt(Math.round(o.startSek ?? 1_764_700_000)), true);
  dv.setFloat64(120, o.startZeit ?? 0, true);
  dv.setFloat64(128, (o.startZeit ?? 0) + o.zeilen.length / 60, true);
  i(136, 0);
  i(140, o.zeilen.length);
  o.vars.forEach((v, k) => {
    const p = varPos + k * 144;
    i(p, v.typ); i(p + 4, lage[k]); i(p + 8, 1);
    b.set([...v.name].map((c) => c.charCodeAt(0)).slice(0, 31), p + 16);
  });
  b.set(yaml, infoPos);
  o.zeilen.forEach((z, k) => {
    const basis = zeilenPos + k * zeile;
    o.vars.forEach((v, n) => {
      const w = z[v.name] ?? 0, p = basis + lage[n];
      if (v.typ === 5) dv.setFloat64(p, w, true);
      else if (v.typ === 4) dv.setFloat32(p, w, true);
      else if (v.typ === 2 || v.typ === 3) dv.setInt32(p, Math.round(w), true);
      else b[p] = w ? 1 : 0;
    });
  });
  return b;
}

/** Die Variablen, die eine echte .ibt-Datei für die App mitbringt */
export const IBT_VARS: IbtVar[] = [
  { name: "SessionTime", typ: 5 }, { name: "Lap", typ: 2 }, { name: "LapDistPct", typ: 4 }, { name: "LapDist", typ: 4 }, { name: "Speed", typ: 4 },
  { name: "Throttle", typ: 4 }, { name: "Brake", typ: 4 }, { name: "Gear", typ: 2 }, { name: "SteeringWheelAngle", typ: 4 }, { name: "YawNorth", typ: 4 },
  { name: "Lat", typ: 5 }, { name: "Lon", typ: 5 }, { name: "Alt", typ: 4 }, { name: "PlayerTrackSurfaceMaterial", typ: 2 },
  { name: "PlayerTrackSurface", typ: 2 }, { name: "OnPitRoad", typ: 1 }, { name: "PlayerCarMyIncidentCount", typ: 2 },
];
