// Misst die Klänge der Anrufe nach (src/klaenge-rechnen.ts):  node --no-warnings tests/ui/klaenge.test.mjs
// Zuhören kann eine Prüfung nicht. Messen kann sie, was einen Klang sauber macht: Spitze, Lautheit, Ausklingen, Tonhöhen,
// links und rechts, kein Knacken, keine schiefen Töne, nahtlose Wiederholung.
import assert from "node:assert/strict";
import { fuerSchluessel, KLAENGE, KLINGELTOENE, klingeltonRechnen, lautheit, RATE, rechnen, schleife } from "../../src/klaenge-rechnen.ts";

let n = 0;
const schlecht = [];
const pruefe = (was, f) => { try { f(); n++; } catch (e) { schlecht.push(`${was}: ${e.message}`); } };
const db = (x) => 20 * Math.log10(Math.max(1e-12, x)), hertz = (note) => 440 * 2 ** ((note - 69) / 12);
const groesste = (d, von = 0, bis = d.length) => { let m = 0; for (let i = von; i < bis; i++) m = Math.max(m, Math.abs(d[i])); return m; };

/** Lautheit ein zweites Mal, unabhängig: Zahlen aus der Norm ITU-R BS.1770 für 48 kHz */
function lufsNorm(kanaele) {
  const filter = (d, b, a) => { const y = new Float64Array(d.length); for (let i = 0; i < d.length; i++) y[i] = b[0] * d[i] + b[1] * (d[i - 1] ?? 0) + b[2] * (d[i - 2] ?? 0) - a[0] * (y[i - 1] ?? 0) - a[1] * (y[i - 2] ?? 0); return y; };
  const k = kanaele.map((d) => filter(filter(d, [1.53512485958697, -2.69169618940638, 1.19839281085285], [-1.69065929318241, 0.73248077421585]), [1, -2, 1], [-1.99004745483398, 0.99007225036621]));
  const w = 0.4 * RATE;
  let best = 1e-12;
  for (let ab = 0; ab === 0 || ab + w <= k[0].length; ab += 0.1 * RATE) { let s = 0; for (const d of k) for (let i = ab; i < Math.min(d.length, ab + w); i++) s += d[i] ** 2; best = Math.max(best, s / w); }
  return -0.691 + 10 * Math.log10(best);
}
/** Stärke einer Frequenz in einem Ausschnitt (Goertzel, weich gefenstert) */
function staerke(d, von, bis, f) {
  const c = 2 * Math.cos((2 * Math.PI * f) / RATE), m = bis - von;
  let a = 0, b = 0;
  for (let i = 0; i < m; i++) { const x = (d[von + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / m)) + c * a - b; b = a; a = x; }
  return Math.sqrt(Math.max(0, a * a + b * b - c * a * b)) / m;
}
const mono = (p) => p.links.map((x, i) => (x + p.rechts[i]) / 2);
const noten = (d, von, bis, ab = 45, ende = 98) => Array.from({ length: ende - ab + 1 }, (_, i) => [ab + i, staerke(d, Math.round(von * RATE), Math.round(bis * RATE), hertz(ab + i))]).sort((x, y) => y[1] - x[1]);

const kurze = Object.fromEntries(KLAENGE.map((k) => [k, rechnen(k, RATE)]));
const rufe = KLINGELTOENE.flatMap((k) => [false, true].map((g) => ({ id: k.id, gruppe: g, name: `${k.name}${g ? " (Gruppe)" : ""}`, p: klingeltonRechnen(k.id, g, RATE) })));
const alle = [...Object.entries(kurze).map(([name, p]) => ({ name, p })), ...rufe];

pruefe("Es gibt 6 Klingeltöne mit eigenem Namen und alle gebrauchten Klänge", () => {
  assert.equal(new Set(KLINGELTOENE.map((k) => k.name)).size, 6);
  for (const k of ["frei", "verbunden", "aufgelegt", "abgelehnt", "keine-antwort", "kommt", "geht", "raum-rein", "raum-raus", "stumm", "laut", "kamera", "schirm", "hand", "reaktion", "nachricht", "anklopfen", "erfolg", "funk-an", "funk-aus", "test"]) assert.ok(KLAENGE.includes(k), k);
});
for (const { name, p } of alle) {
  const s = p.takt ? schleife(p) : p;
  pruefe(`${name}: nie übersteuert, auch nicht zwischen den Proben und beim Überlappen`, () => {
    for (const d of [s.links, s.rechts]) {
      assert.ok(d.every(Number.isFinite));
      let zwischen = groesste(d);
      // Zwischenwerte: vier Nachbarn, kubisch
      for (let i = 1; i < d.length - 2; i++) if (Math.abs(d[i]) > 0.5) for (const t of [0.25, 0.5, 0.75]) { const [a, b, c, e] = [d[i - 1], d[i], d[i + 1], d[i + 2]]; zwischen = Math.max(zwischen, Math.abs(b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - e + t * (3 * (b - c) + e - a))))); }
      assert.ok(db(zwischen) < -1, `Spitze ${db(zwischen).toFixed(1)} dB`);
    }
  });
  pruefe(`${name}: beginnt und endet still, ohne Gleichanteil`, () => {
    for (const d of [p.links, p.rechts]) {
      assert.ok(Math.abs(d[0]) < 1e-3 && groesste(d, 0, 12) < 0.02 * groesste(d) + 1e-3, "Anfang");
      assert.ok(groesste(d, d.length - 48) < 1e-4, "Ende");
      assert.ok(Math.abs(d.reduce((a, x) => a + x, 0) / d.length) < 1e-3, "Gleichanteil");
      assert.ok(db(groesste(d, Math.round(d.length * 0.93)) / groesste(d)) < -26, "klingt nicht aus");
    }
  });
  pruefe(`${name}: kein Knacken`, () => {
    // Ein Knacks ist ein Schlag ganz oben im Hörbereich, viel stärker als alles um ihn herum
    for (const d of [s.links, s.rechts]) {
      const K = Math.tan((Math.PI * 11_000) / RATE), q = 1 + K * Math.SQRT2 + K * K;
      const hochpass = () => { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; return (x) => { const y = (x - 2 * x1 + x2 - 2 * (K * K - 1) * y1 - (1 - K * Math.SQRT2 + K * K) * y2) / q; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; }; };
      const [a, b] = [hochpass(), hochpass()];
      let oben = 0;
      for (const x of d) oben = Math.max(oben, Math.abs(b(a(x))));
      assert.ok(db(oben / groesste(d)) < -32, `${db(oben / groesste(d)).toFixed(1)} dB über 11 kHz`);
    }
  });
  pruefe(`${name}: links und rechts ausgewogen, breit, und zusammen nicht ausgelöscht`, () => {
    let l = 0, r = 0, lr = 0;
    for (let i = 0; i < p.links.length; i++) { l += p.links[i] ** 2; r += p.rechts[i] ** 2; lr += p.links[i] * p.rechts[i]; }
    assert.ok(Math.abs(10 * Math.log10(l / r)) < 3, `Schieflage ${(10 * Math.log10(l / r)).toFixed(1)} dB`);
    const k = lr / Math.sqrt(l * r);
    assert.ok(k > 0.2 && k < 0.995, `Zusammenhang ${k.toFixed(2)}`);
  });
}
pruefe("Gegenprobe: Ein eingebauter Knacks würde auffallen", () => {
  const d = Float64Array.from(kurze.hand.links), K = Math.tan((Math.PI * 11_000) / RATE), q = 1 + K * Math.SQRT2 + K * K, stelle = Math.round(0.5 * RATE);
  for (let i = stelle; i < d.length; i++) d[i] *= 0.4; // plötzlicher Sprung, wie bei einem abgeschnittenen Ton
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, da = 0, dort = 0;
  for (let i = 0; i < d.length; i++) { const y = (d[i] - 2 * x1 + x2 - 2 * (K * K - 1) * y1 - (1 - K * Math.SQRT2 + K * K) * y2) / q; x2 = x1; x1 = d[i]; y2 = y1; y1 = y; if (Math.abs(i - stelle) < 40) da = Math.max(da, Math.abs(y)); else if (Math.abs(i - stelle) < 4000) dort = Math.max(dort, Math.abs(y)); }
  assert.ok(da > 4 * dort, `${da} gegen ${dort}`);
});
pruefe("Gleich laut: alle Klingeltöne auf 1 LU genau, auch nach der Norm gerechnet", () => {
  for (const { name, p } of rufe) { const s = schleife(p), l = lufsNorm([s.links, s.rechts]); assert.ok(Math.abs(l + 17) < 1, `${name}: ${l.toFixed(1)}`); assert.ok(Math.abs(l - lautheit([s.links, s.rechts], RATE)) < 0.5, name); }
});
pruefe("Die kurzen Klänge sind leiser als das Klingeln und liegen in ihrer Gruppe dicht beieinander", () => {
  const l = Object.fromEntries(Object.entries(kurze).map(([k, p]) => [k, lufsNorm([p.links, p.rechts])]));
  for (const k of ["verbunden", "aufgelegt", "abgelehnt", "keine-antwort", "kommt", "geht", "raum-rein", "raum-raus", "schirm", "hand", "nachricht", "kamera", "reaktion"]) assert.ok(l[k] < -21 && l[k] > -26, `${k}: ${l[k].toFixed(1)}`);
  for (const k of ["stumm", "laut", "anklopfen", "frei"]) assert.ok(l[k] < -25 && l[k] > -30, `${k}: ${l[k].toFixed(1)}`);
  // Funk und Erfolg kommen beim Fahren: lauter als die übrigen, aber nie lauter als ein Klingeln
  for (const k of ["funk-an", "funk-aus", "erfolg"]) assert.ok(l[k] < -18 && l[k] > -21, `${k}: ${l[k].toFixed(1)}`);
});
pruefe("Tonhöhen: rauf heißt da, runter heißt weg", () => {
  const spielt = (name, folge) => { const d = mono(kurze[name]); for (const [note, von, bis] of folge) { const laut = noten(d, von, bis).slice(0, 3).map((x) => x[0]); assert.ok(laut.includes(note), `${name} bei ${von}: ${laut.join("/")} statt ${note}`); } };
  spielt("kommt", [[62, 0, 0.11], [69, 0.13, 0.35]]);
  spielt("geht", [[69, 0, 0.11], [62, 0.14, 0.4]]);
  spielt("stumm", [[64, 0, 0.085], [57, 0.1, 0.3]]);
  spielt("laut", [[57, 0, 0.085], [64, 0.1, 0.3]]);
  spielt("aufgelegt", [[62, 0, 0.14], [50, 0.16, 0.5]]);
  spielt("hand", [[64, 0, 0.15], [71, 0.17, 0.5]]);
  spielt("nachricht", [[62, 0.155, 0.27], [74, 0.29, 0.5]]);
  spielt("reaktion", [[69, 0.06, 0.25]]);
  spielt("erfolg", [[57, 0.66, 0.95], [81, 1.55, 1.9]]);
  spielt("funk-an", [[74, 0.01, 0.075], [81, 0.095, 0.185]]);
  spielt("funk-aus", [[81, 0, 0.062], [69, 0.085, 0.178]]);
  spielt("anklopfen", [[62, 0, 0.5], [69, 0.55, 1]]);
  spielt("frei", [[57, 0, 0.4], [62, 0.44, 0.9]]);
  spielt("verbunden", [[57, 0, 0.13], [50, 0.2, 0.7]]);
});
pruefe("Der Puls ist genau gestimmt (höchstens 6 Cent daneben)", () => {
  const d = mono(kurze.kommt), von = Math.round(0.14 * RATE), bis = Math.round(0.6 * RATE);
  let best = [0, 0];
  for (let c = -40; c <= 40; c++) { const s = staerke(d, von, bis, hertz(69) * 2 ** (c / 1200)); if (s > best[1]) best = [c, s]; }
  assert.ok(Math.abs(best[0]) <= 6, `${best[0]} Cent`);
});
pruefe("Keine schiefen Töne: Fast alles liegt in der Tonart", () => {
  const tonart = { formation: 5, ampel: 0, boxenfunk: 7, ueberholspur: 9, nacht: 2, ziel: 0 }, dur = [0, 2, 4, 5, 7, 9, 11];
  for (const { id, name, p } of rufe) {
    const d = mono(p);
    let drin = 0, draussen = 0;
    for (let t = 0; t + 0.5 < p.takt; t += 0.5) for (const [note, s] of noten(d, t, t + 0.5, 50, 98)) if (dur.includes((((note - tonart[id]) % 12) + 12) % 12)) drin += s * s; else draussen += s * s;
    assert.ok(draussen / drin < 0.03, `${name}: ${((100 * draussen) / drin).toFixed(1)} % daneben`);
  }
});
pruefe("Gruppenanruf klingt deutlich anders: mehrstimmig statt einstimmig, anderer Rhythmus", () => {
  const huelle = (p) => { const d = mono(p), b = Math.round(0.05 * RATE); return Array.from({ length: 80 }, (_, i) => { let s = 0; for (let k = i * b; k < (i + 1) * b; k++) s += (d[k] ?? 0) ** 2; return Math.sqrt(s / b); }); };
  const gleich = (a, b) => { const m = (x) => x.reduce((s, v) => s + v, 0) / x.length, ma = m(a), mb = m(b); let ab = 0, aa = 0, bb = 0; a.forEach((v, i) => { ab += (v - ma) * (b[i] - mb); aa += (v - ma) ** 2; bb += (b[i] - mb) ** 2; }); return ab / Math.sqrt(aa * bb); };
  for (const k of KLINGELTOENE) {
    const [e, g] = [false, true].map((x) => rufe.find((r) => r.id === k.id && r.gruppe === x).p);
    const stimmen = (p) => { const l = noten(mono(p), 0.01, 0.2, 50, 88); return l.filter((x) => db(x[1] / l[0][1]) > -11).length; };
    assert.ok(stimmen(g) >= 3 && stimmen(g) >= stimmen(e), `${k.name}: ${stimmen(e)} und ${stimmen(g)} Stimmen`);
    assert.ok(gleich(huelle(e), huelle(g)) < 0.75, `${k.name}: ${gleich(huelle(e), huelle(g)).toFixed(2)}`);
  }
  for (const a of KLINGELTOENE) for (const b of KLINGELTOENE) if (a.id < b.id) assert.ok(gleich(huelle(rufe.find((r) => r.id === a.id && !r.gruppe).p), huelle(rufe.find((r) => r.id === b.id && !r.gruppe).p)) < 0.85, `${a.name} und ${b.name} klingen zu ähnlich`);
});
pruefe("Endloses Klingeln ist nahtlos: an der Naht kein Sprung, zweiter Teil mit Nachklang", () => {
  for (const schluessel of ["endlos/frei", "ruf/formation/0", "ruf/ueberholspur/1"]) {
    const s = fuerSchluessel(schluessel), t = s.links.length / 2;
    for (const d of [s.links, s.rechts]) {
      let sonst = 0;
      for (let i = t + 1; i < d.length; i++) sonst = Math.max(sonst, Math.abs(d[i] - d[i - 1]));
      assert.ok(Math.abs(d[t] - d[d.length - 1]) <= sonst && Math.abs(d[t] - d[t - 1]) <= sonst, schluessel);
    }
  }
});
pruefe("Was vor dem Ton kommt, ist zu hören: Schlagschrauber und Gänge höchstens 9 dB unter dem Schlag", () => {
  const kraft = (k, von, bis) => { const d = mono(kurze[k]).slice(Math.round(von * RATE), Math.round(bis * RATE)); return 10 * Math.log10(d.reduce((s, x) => s + x * x, 0) / d.length); };
  for (const [k, a, b] of [["nachricht", [0.02, 0.14], [0.15, 0.27]], ["erfolg", [0.02, 0.6], [0.64, 0.9]]]) { const u = kraft(k, ...b) - kraft(k, ...a); assert.ok(u > 1 && u < 9, `${k}: ${u.toFixed(1)} dB`); }
});
// Nachricht, Reaktion, Erfolg und Funk sollen herausstechen (Wunsch 01.01.) und dürfen deshalb offener klingen
const OFFENER = { nachricht: 0.14, reaktion: 0.14, erfolg: 0.14, "funk-an": 0.28, "funk-aus": 0.28 };
pruefe("Erwachsen: tief gespielt, nichts klingelt wie ein Glöckchen (höchstens 4 % der Kraft über 1,2 kHz, lautester Ton unter c'')", () => {
  for (const { name, p } of alle) {
    const d = mono(p), K = Math.tan((Math.PI * 1200) / RATE), q = 1 + K * Math.SQRT2 + K * K;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, oben = 0, ganz = 0;
    for (const x of d) { const y = (x - 2 * x1 + x2 - 2 * (K * K - 1) * y1 - (1 - K * Math.SQRT2 + K * K) * y2) / q; x2 = x1; x1 = x; y2 = y1; y1 = y; oben += y * y; ganz += x * x; }
    assert.ok(oben / ganz < (OFFENER[name] ?? 0.04), `${name}: ${((100 * oben) / ganz).toFixed(1)} % hell`);
    assert.ok(noten(d, 0, Math.min(1.5, d.length / RATE), 33, 98)[0][0] <= (name.startsWith("funk") ? 81 : 74), `${name}: lautester Ton ${noten(d, 0, 1.5, 33, 98)[0][0]}`);
  }
});
pruefe("Immer gleich: zweimal gerechnet ergibt dieselben Zahlen", () => assert.deepEqual(rechnen("hand", RATE).links.slice(3000, 3100), kurze.hand.links.slice(3000, 3100)));

if (schlecht.length) { console.error(`${schlecht.length} Fehler:\n${schlecht.join("\n")}`); process.exit(1); }
console.log(`Klänge: ${n} Prüfungen bestanden (${KLAENGE.length} Klänge, ${rufe.length} Klingeltöne)`);
