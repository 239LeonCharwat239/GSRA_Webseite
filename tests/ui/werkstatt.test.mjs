// Prüft die Rechenteile der Lackierungs-Werkstatt ohne Browser: Entwurf prüfen, Spiegeln, Treffer, geänderte Bereiche, Muster, Kacheln
//   node --no-warnings tests/ui/werkstatt.test.mjs
import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import { join, resolve } from "node:path";

// Die Bausteine der Seite nennen einander ohne Endung (so will es Vite)
registerHooks({ resolve: (ziel, wo, weiter) => { try { return weiter(ziel, wo); } catch (e) { if (/^\.\.?\//.test(ziel)) return weiter(`${ziel}.ts`, wo); throw e; } } });
const E = await import("../../src/werkstatt-ebenen.ts"), M = await import("../../src/werkstatt-muster.ts"), V = await import("../../src/lack-vorlage.ts");
let punkte = 0;
const pruefe = (name, tun) => { tun(); punkte++; console.log(`ok  ${name}`); };

const lage = { x: 700, y: 900, b: 300, h: 80, dreh: 0, spiegeln: false, um: false }, basis = { id: "ebene-1", name: "", an: true, fest: false, deck: 1 };
const text = (mehr = {}) => ({ ...basis, ...lage, art: "text", text: "Müller", schrift: "renn", schraeg: true, farbe: "3", rand: 0, randFarbe: "1", ...mehr });
const form = (mehr = {}) => ({ ...basis, ...lage, art: "form", form: "pfeil", farbe: "3", ...mehr });
const entwurf = (ebenen = [], mehr = {}) => ({ v: 1, id: "entwurf-1", name: "Test", auto: "bmwm4gt3", farben: ["#0055ff", "#0a1433", "#ffcc00"], ebenen, am: 5, ...mehr });

// ---------- Entwurf prüfen ----------
pruefe("gültiger Entwurf kommt unverändert zurück", () => {
  const e = entwurf([text(), form({ id: "ebene-2" }), { ...basis, id: "ebene-3", art: "farbe", farbe: "#ff0000" }, { ...basis, id: "ebene-4", art: "gsra", design: "topo" }, { ...basis, id: "ebene-5", art: "muster", muster: "welle", werte: { groesse: 1.2, neigung: -0.4, lage: 0.2, wurf: 77 } }, { ...basis, ...lage, id: "ebene-6", art: "bild", bild: "bild-1" }, { ...basis, ...lage, id: "ebene-7", art: "logo", bild: "" }]);
  assert.deepEqual(E.entwurfPruefen(JSON.parse(JSON.stringify(e)), new Set(["bild-1"])), e);
});
pruefe("Unsinn wird abgewiesen", () => { for (const w of [null, 1, "x", [], {}, { v: 2 }, entwurf([], { auto: "panzer" }), entwurf([], { id: "../../x" }), entwurf([], { id: "a" }), { ...entwurf(), ebenen: "viele" }, entwurf([], { auto: "__proto__" })]) assert.equal(E.entwurfPruefen(w), null); });
pruefe("unbekannte Ebenen, Formen, Designs und fremde Bilder fliegen raus", () => {
  const e = E.entwurfPruefen(entwurf([null, 5, { art: "skript" }, form({ form: "constructor" }), { ...basis, art: "gsra", design: "../geheim" }, { ...basis, art: "muster", muster: "toString", werte: {} }, { ...basis, ...lage, art: "sticker", bild: "javascript:alert(1)" }, { ...basis, ...lage, art: "bild", bild: "gibtsnicht" }, text()]));
  assert.deepEqual(e.ebenen.map((x) => x.art), ["text"]);
});
pruefe("Zahlen bleiben in ihren Grenzen", () => {
  const [t, m] = E.entwurfPruefen(entwurf([text({ x: 1e9, y: -1e9, b: 0, h: Infinity, dreh: 725, deck: 0, rand: 99 }), { ...basis, id: "m-1-1", art: "muster", muster: "karo", werte: { groesse: 0, neigung: 50, lage: "x", wurf: -4.5 } }])).ebenen;
  assert.deepEqual([t.x, t.y, t.b, t.h, t.dreh, t.deck, t.rand], [2560, -512, 8, 300, 5, 0.05, 1]);
  assert.deepEqual(m.werte, { groesse: 0.4, neigung: 1, lage: 0, wurf: 0 });
});
pruefe("höchstens 60 Ebenen, doppelte Kennungen werden neu vergeben", () => {
  const e = E.entwurfPruefen(entwurf(Array.from({ length: 500 }, () => text())));
  assert.equal(e.ebenen.length, E.EBENEN_MAX);
  assert.equal(new Set(e.ebenen.map((x) => x.id)).size, E.EBENEN_MAX);
});
pruefe("Texte: gekürzt, ohne Steuer- und Umkehrzeichen, Schadcode bleibt bloßer Text", () => {
  const [a, b] = E.entwurfPruefen(entwurf([text({ text: "A\u202eB\u0000C" + "x".repeat(200) }), text({ id: "ebene-2", text: "<img src=x onerror=1>" })])).ebenen;
  assert.equal(a.text.length, E.TEXT_MAX);
  assert.ok(a.text.startsWith("A B C"));
  assert.equal(b.text, "<img src=x onerror=1>");
  assert.equal(E.entwurfPruefen(entwurf([], { name: "  " })).name, "Entwurf");
});
pruefe("Farben: nur #rrggbb oder Palettenplatz", () => {
  const e = E.entwurfPruefen(entwurf([text({ farbe: "red;background:url(//x)" }), form({ id: "ebene-2", farbe: "#12345" })], { farben: ["#ABCDEF", "url(x)", 7] }));
  assert.deepEqual(e.farben, ["#abcdef", E.PALETTEN[0][1][1], E.PALETTEN[0][1][2]]);
  assert.deepEqual(e.ebenen.map((x) => x.farbe), ["3", "3"]);
});
pruefe("fertige Paletten sind gültige Farben", () => { for (const [name, p] of E.PALETTEN) assert.ok(p.length === 3 && p.every(E.istHex), name); });

// ---------- Spiegeln ----------
const nummern = (auto) => V.PLAENE[auto].nummern.map(([x, y, dreh]) => ({ x, y: y + V.PLAENE[auto].regeln[0][6], dreh }));
pruefe("Spiegelbild trifft die Startnummer der anderen Seite – Lage und Leserichtung, alle fünf Autos", () => {
  for (const auto of E.AUTO_IDS) {
    const [links, rechts] = nummern(auto), g = E.lageGespiegelt(auto, text({ ...links, b: 100, h: 50 }));
    assert.ok(Math.hypot(g.x - rechts.x, g.y - rechts.y) < 4, `${auto}: ${g.x}, ${g.y} statt ${rechts.x}, ${rechts.y}`);
    // F4 liegt auf dem Heckflügel: beide Zahlen stehen gleich herum
    assert.ok(Math.abs(E.winkel(g.dreh - rechts.dreh)) < 4, `${auto}: Drehung ${g.dreh} statt ${rechts.dreh}`);
  }
});
pruefe("zweimal gespiegelt ist wieder das Original", () => {
  for (const auto of E.AUTO_IDS) for (const e of [text({ ...nummern(auto)[0], dreh: 30 }), form({ ...nummern(auto)[0], dreh: -75 })]) {
    const z = E.lageGespiegelt(auto, { ...e, ...E.lageGespiegelt(auto, e) });
    assert.ok(Math.hypot(z.x - e.x, z.y - e.y) < 0.01 && Math.abs(E.winkel(z.dreh - e.dreh)) < 0.01 && z.um === e.um, auto);
  }
});
const seite = ([a, b, c, d]) => a * d - b * c;
pruefe("Text bleibt lesbar, Formen werden echt gespiegelt", () => {
  for (const auto of E.AUTO_IDS) {
    const o = nummern(auto)[0];
    assert.ok(seite(E.lagen(auto, text({ ...o, spiegeln: true }))[1]) > 0, auto);
    assert.ok(seite(E.lagen(auto, form({ ...o, spiegeln: true }))[1]) < 0, auto);
  }
});
pruefe("genau auf der Mitte malt Text nur einmal", () => { assert.equal(E.lagen("bmwm4gt3", text({ x: 900, y: 1312, spiegeln: true })).length, 1); assert.equal(E.lagen("bmwm4gt3", text({ spiegeln: true })).length, 2); });

// ---------- Treffer ----------
pruefe("Treffer: das Oberste, auch gedreht; Verstecktes und Gesperrtes nicht", () => {
  const unten = text({ id: "unten" }), oben = form({ id: "oben", b: 100 }), t = (l, x = 700, y = 900) => E.treffer("bmwm4gt3", l, x, y)?.e.id;
  assert.equal(t([unten, oben]), "oben");
  assert.equal(t([unten, oben], 820), "unten");
  assert.equal(t([unten, { ...oben, an: false }]), "unten");
  assert.equal(t([unten, { ...oben, fest: true }]), "unten");
  assert.equal(t([unten], 700, 1020), undefined);
  assert.equal(t([{ ...unten, dreh: 90 }], 700, 1020), "unten");
});
pruefe("Treffer auf dem Spiegelbild wird erkannt", () => assert.equal(E.treffer("bmwm4gt3", [text({ spiegeln: true })], 700, 2624 - 900).spiegel, true));

// ---------- Geänderte Bereiche ----------
const drin = (k, x, y) => k.some(([a, b, c, d]) => x >= a && y >= b && x <= a + c && y <= b + d);
pruefe("Verschieben: alter und neuer Platz werden neu gemalt, mit Spiegelbild", () => {
  const a = entwurf([text({ spiegeln: true })]), b = { ...a, ebenen: [{ ...a.ebenen[0], x: 1200 }] }, k = E.geaendert(a, b);
  for (const [x, y] of [[700, 900], [1200, 900], [700, 1724], [1200, 1724]]) assert.ok(drin(k, x, y), `${x}, ${y}`);
  assert.ok(k.reduce((s, r) => s + r[2] * r[3], 0) < 0.12 * 2048 * 2048, "sonst ruckelt es");
});
pruefe("Umlaut-Punkte und Unterlängen liegen im neu gemalten Bereich", () => { const [k] = E.kaestenVon("bmwm4gt3", text()); assert.ok(k[1] <= 900 - 40 - 80 * 0.4 && k[1] + k[3] >= 900 + 40 + 80 * 0.4); });
pruefe("Farben, Muster und Reihenfolge ändern alles; nichts geändert heißt nichts malen", () => {
  const a = entwurf([text(), form({ id: "ebene-2" }), { ...basis, id: "m-1-1", art: "muster", muster: "karo", werte: M.WERTE }]);
  assert.equal(E.geaendert(a, { ...a, farben: ["#000000", a.farben[1], a.farben[2]] }), null);
  assert.equal(E.geaendert(a, { ...a, ebenen: [a.ebenen[1], a.ebenen[0], a.ebenen[2]] }), null);
  assert.equal(E.geaendert(a, { ...a, ebenen: [a.ebenen[0], a.ebenen[1], { ...a.ebenen[2], muster: "keil" }] }), null);
  assert.deepEqual(E.geaendert(a, a), []);
  assert.deepEqual(E.geaendert(a, { ...a, name: "Neu" }), []);
});
pruefe("Rechtecke bleiben in der Vorlage", () => { assert.deepEqual(E.beschneiden([-50, -50, 100, 100]), [0, 0, 50, 50]); assert.equal(E.beschneiden([3000, 0, 10, 10]), null); });
pruefe("überlappende Bereiche werden eins, höchstens acht bleiben", () => {
  assert.deepEqual(V.zusammenfassen([[0, 0, 100, 100], [10, 0, 100, 100]]), [[0, 0, 110, 100]]);
  assert.equal(V.zusammenfassen([[0, 0, 10, 10], [500, 500, 10, 10]]).length, 2);
  assert.equal(V.zusammenfassen(Array.from({ length: 12 }, (_, i) => [i * 150, i * 150, 9, 9])).length, 1);
});

// ---------- Muster: ein einfaches Auto aus zwei Seiten und einem Dach ----------
const ecken = [];
const flaeche = (stelle, ort) => { const N = 8; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (const d of [[[0, 0], [1, 0], [1, 1]], [[0, 0], [1, 1], [0, 1]]]) for (const [a, b] of d) { const u = (i + a) / N, v = (j + b) / N; ecken.push(...stelle(u, v), ...ort(u, v)); } };
flaeche((u, v) => [u * 2048, v * 700], (u, v) => [u * 9, 0.1 + v * 1.3, -1]); // rechts, Dach oben zur Mitte
flaeche((u, v) => [u * 2048, 700 + v * 648], (u, v) => [u * 9, 1.4 + 0.5 * (1 - Math.abs(v * 2 - 1)), v * 2 - 1]);
flaeche((u, v) => [u * 2048, 1348 + v * 700], (u, v) => [u * 9, 1.4 - v * 1.3, 1]);
const karte = M.karteBauen(new Float32Array(ecken)), K = 256;
const rechnen = (art, werte = M.WERTE) => { const d = M.deckungNeu(K); M.musterRechnen(karte, art, werte, d); return d; };
pruefe("acht Muster: beide Farben kommen vor, die Hauptfarbe bleibt zu sehen", () => {
  assert.equal(M.MUSTER.length, 8);
  for (const { id } of M.MUSTER) { const d = rechnen(id), voll = (a) => a.filter((x) => x > 200).length / (K * K), z = voll(d.zweit), a = voll(d.akzent); assert.ok(z > 0.02 && a > 0.001 && z + a < 0.98, `${id}: ${z.toFixed(3)} / ${a.toFixed(3)}`); }
});
pruefe("links und rechts am Auto sind gleich", () => {
  for (const { id } of M.MUSTER) { const d = rechnen(id); let anders = 0; for (let y = 4; y < 84; y++) for (let x = 0; x < K; x++) if (Math.abs(d.zweit[y * K + x] - d.zweit[(K - 1 - y) * K + x]) > 40) anders++; assert.ok(anders / (80 * K) < 0.02, `${id}: ${anders}`); }
});
pruefe("nie mehr als volle Deckung, auch bei äußersten Reglern", () => {
  for (const { id } of M.MUSTER) for (const groesse of [0.4, 2.5]) for (const neigung of [-1, 1]) for (const lageW of [-1, 1]) { const d = rechnen(id, { groesse, neigung, lage: lageW, wurf: 9999 }); for (let i = 0; i < d.zweit.length; i++) if (d.zweit[i] + d.akzent[i] > 256) assert.fail(`${id} ${groesse} ${neigung} ${lageW}: ${d.zweit[i]} + ${d.akzent[i]}`); }
});
pruefe("„Neu würfeln“ ändert das Muster, derselbe Wurf ergibt immer dasselbe", () => {
  for (const { id } of M.MUSTER.filter((m) => m.wuerfeln)) { const a = rechnen(id), b = rechnen(id), c = rechnen(id, { ...M.WERTE, wurf: 2 }); assert.deepEqual(a.zweit, b.zweit); assert.notDeepEqual(a.zweit, c.zweit); }
});
pruefe("Teile werden gefunden: links steht Schrift aufrecht nach hinten, rechts nach vorn", () => {
  const t = M.teileFinden(karte, false), links = t.find((x) => x.text === "Linke Seite"), rechts = t.find((x) => x.text === "Rechte Seite");
  assert.ok(links.y > 1348 && links.dreh === 0 && rechts.y < 700 && Math.abs(rechts.dreh) === 180);
});
pruefe("Schablonen: Farbe überall weiß, Deckkraft im Alphawert", () => { const s = M.schablonen(rechnen("keil")); for (const p of s) { assert.equal(p.length, K * K * 4); assert.ok(p[0] === 255 && p[1] === 255 && p[2] === 255); } });

// ---------- Kacheln ----------
pruefe("je Auto eine Kachel für „Eine Farbe“ und jedes Muster, klein genug", () => {
  const ort = join(resolve(import.meta.dirname, "../.."), "lack/1/muster");
  for (const a of E.AUTO_IDS) for (const m of ["leer", ...M.MUSTER.map((x) => x.id)]) { const d = join(ort, `${a}-${m}.webp`); assert.ok(existsSync(d) && statSync(d).size > 1000 && statSync(d).size < 16_000, d); }
});
console.log(`\n${punkte} Punkte geprüft, alles in Ordnung`);
