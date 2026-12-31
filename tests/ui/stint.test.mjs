// Prüft die Rechnung des Stint-Planers (src/stint-rechnung.ts):  node --no-warnings tests/ui/stint.test.mjs
import assert from "node:assert/strict";
import { alsEigene, berechnen, gerechtVerteilen, hinweise, kalenderDatei, kannFahren, LEERER_STINT, liveAb, MAX_EIGENE, ohneFahrer, pruefen, restFuellen, STANDARD, stintZurZeit, teilen, verschieben } from "../../src/stint-rechnung.ts";

let n = 0;
const pruefe = (was, f) => { try { f(); n++; } catch (e) { e.message = `${was}: ${e.message}`; throw e; } };
const plan = (x = {}) => pruefen({ ...STANDARD, ...x });
const namen = (...x) => x.map((name) => ({ name }));
const kern = (e) => e.stints.map((s) => `${s.fahrerIdx}:${s.runden}`).join(" ");
const stint = (x = {}) => ({ ...LEERER_STINT, ...x });

// ---------- Automatisch ----------
const sechs = plan({ dauerMin: 360, rundenzeit: 138, verbrauch: 3.4, tank: 100, reserve: 2, fahrer: namen("Lena", "Max", "Ole") });
pruefe("Sechs Stunden: volle Tanks, Fahrer reihum, Rennzeit erreicht", () => {
  const e = berechnen(sechs);
  assert.equal(e.stints[0].runden, 28);
  assert.deepEqual(e.stints.map((s) => s.fahrerIdx), e.stints.map((_, i) => i % 3));
  assert.ok(e.rennzeit >= 360 * 60 && e.rennzeit < 360 * 60 + 138);
  assert.equal(e.offen, null); assert.equal(e.zuviel, 0);
});
pruefe("Sprit geht auf: Rest plus Nachgetanktes ist der Tank im nächsten Stint, nie über Tankgröße, am Ende mindestens die Reserve", () => {
  for (const v of [2.1, 3.4, 5.7]) for (const dauerMin of [47, 120, 361]) {
    const p = plan({ ...sechs, verbrauch: v, dauerMin }), e = berechnen(p);
    e.stints.forEach((s, i) => {
      assert.ok(s.spritStart <= p.tank + 1e-9 && s.spritEnde >= p.reserve - 1e-6, `${v}/${dauerMin} Stint ${s.nr}: ${s.spritStart} → ${s.spritEnde}`);
      if (s.stopp) assert.ok(Math.abs(s.spritEnde + s.stopp.sprit - e.stints[i + 1].spritStart) < 1e-6);
    });
  }
});
pruefe("Läuft die Zeit in der Box ab, kommt kein weiterer Stopp dazu", () => {
  const p = plan({ dauerMin: 51, rundenzeit: 100, verbrauch: 3.3, tank: 100, reserve: 1, boxgasse: 90, fahrer: namen("A") }), e = berechnen(p);
  assert.equal(kern(e), "0:30"); // 30 Runden = 50 min, der Stopp dauert länger als die letzte Minute
});
pruefe("Nach Runden: genau so viele Runden", () => assert.equal(berechnen(plan({ modus: "runden", runden: 77 })).runden, 77));
pruefe("Zu kleiner Tank wird gemeldet", () => assert.ok(berechnen(plan({ tank: 3, reserve: 1 })).fehler));
pruefe("Eigener Verbrauch eines Fahrers zählt nur für seine Stints", () => {
  const e = berechnen(plan({ dauerMin: 300, fahrer: [{ name: "A" }, { name: "B", verbrauch: 6.2 }] }));
  assert.equal(e.stints[0].runden, 31); assert.equal(e.stints[1].runden, 15);
});

// ---------- Verfügbarkeit und Regeln ----------
pruefe("Verfügbarkeit: Stunden zählen ab dem Start, fehlende gelten als frei", () => {
  const f = { name: "A", kann: "jnv" };
  assert.equal(kannFahren(f, 0, 3600), "j"); assert.equal(kannFahren(f, 3000, 4000), "n"); assert.equal(kannFahren(f, 7200, 9000), "v"); assert.equal(kannFahren(f, 20000, 30000), "j");
});
const tag = plan({ dauerMin: 1440, rundenzeit: 138, verbrauch: 3.4, tank: 100, reserve: 2, fahrer: [{ name: "Lena", kann: "jjjjjjjjnnnnnnnnnnnnnnnn" }, { name: "Max", kann: "nnnnnnnn" }, { name: "Ole" }] });
pruefe("24 Stunden: niemand fährt, wenn er nicht kann, und alle kommen dran", () => {
  const e = berechnen(tag);
  assert.equal(hinweise(tag, e).filter((h) => /kann in dieser Zeit nicht/.test(h.text)).length, 0, kern(e));
  assert.equal(new Set(e.stints.map((s) => s.fahrerIdx)).size, 3);
});
pruefe("Regeln: höchstens am Stück und Pause werden eingehalten, wenn es geht", () => {
  const p = plan({ ...tag, fahrer: namen("A", "B", "C", "D"), stintsAmStueck: 3, regeln: { amStueck: 140, gesamt: 0, mindestens: 300, pause: 120 } }), e = berechnen(p);
  assert.deepEqual(hinweise(p, e), []);
  assert.ok(e.stints.some((s, i) => i && s.fahrerIdx === e.stints[i - 1].fahrerIdx), "Doppelstints kommen vor");
});
pruefe("Gerecht: zwischen meistem und wenigstem Fahrer liegt höchstens ein Stint", () => {
  const p = plan({ ...tag, fahrer: namen("A", "B", "C", "D", "E"), regeln: { amStueck: 0, gesamt: 400, mindestens: 0, pause: 0 } }), e = berechnen(p);
  const z = p.fahrer.map((_, i) => e.stints.filter((s) => s.fahrerIdx === i).length);
  assert.ok(Math.max(...z) - Math.min(...z) <= 1, String(z));
});

// ---------- Eigene Stints ----------
const eigen = (eigene, x = {}) => plan({ ...sechs, art: "eigen", eigene, ...x });
pruefe("Vorschlag als eigene Stints: derselbe Plan", () => { const e = berechnen(sechs); assert.equal(kern(berechnen(eigen(alsEigene(sechs, e)))), kern(e)); });
pruefe("Leerer Plan: alles ist noch offen", () => { const e = berechnen(eigen([])); assert.equal(e.stints.length, 0); assert.equal(e.offen.sekunden, 21600); });
pruefe("Eigene Stints: Fahrer, Runden, Reifen und Sprit gelten genau so", () => {
  const e = berechnen(eigen([stint({ fahrer: 2, runden: 10 }), stint({ fahrer: 2, runden: 12, sprit: 80, reifen: true }), stint({ fahrer: 0 })]));
  assert.equal(kern(e), "2:10 2:12 0:28");
  assert.equal(e.stints[1].spritStart, 80); assert.equal(e.stints[0].stopp.reifen, true); assert.equal(e.stints[0].stopp.fahrerwechsel, false);
  assert.ok(e.offen.runden > 90 && e.offen.sekunden > 0);
});
pruefe("Rest füllen reicht genau bis ins Ziel, die eigenen Stints bleiben unberührt", () => {
  const vorher = [stint({ fahrer: 1, runden: 9, notiz: "Start" })], p = eigen(vorher), voll = restFuellen(p), e = berechnen({ ...p, eigene: voll });
  assert.deepEqual(voll[0], vorher[0]); assert.equal(e.offen, null); assert.equal(e.zuviel, 0); assert.ok(voll.every((x) => x.fahrer != null));
});
pruefe("Zu viele Stints: hinter dem Ziel wird gezählt, nicht gefahren", () => { const p = eigen([...alsEigene(sechs), stint(), stint()]), e = berechnen(p); assert.equal(e.zuviel, 2); });
pruefe("Zu wenig Sprit wird gemeldet, mit passender Lösung", () => {
  const p = eigen([stint({ runden: 40 })]), h = hinweise(p, berechnen(p)).find((x) => x.art === "fehler");
  assert.match(h.text, /nur für 28 Runden/); assert.equal(h.loesung.runden, 28);
});
pruefe("Fahrer, der nicht kann: Hinweis mit Ersatz", () => {
  const p = eigen([stint({ fahrer: 0 })], { fahrer: [{ name: "Lena", kann: "n" }, { name: "Max", kann: "v" }, { name: "Ole" }] }), h = hinweise(p, berechnen(p))[0];
  assert.equal(h.art, "fehler"); assert.equal(h.loesung.fahrer, 2);
});
pruefe("Sprit sparen und Nass verändern Rundenzeit und Reichweite", () => {
  const e = berechnen(eigen([stint({ fahrer: 0 }), stint({ fahrer: 0, tempo: "sparen" }), stint({ fahrer: 0, tempo: "nass" })]));
  assert.deepEqual(e.stints.map((s) => s.rundenzeit), [138, 138.3, 150]); assert.ok(e.stints[1].runden > e.stints[0].runden && e.stints[2].runden > e.stints[1].runden);
});
pruefe("Teilen, verschieben und gerecht verteilen", () => {
  const zwei = teilen([stint({ runden: 27, notiz: "x" })], 0, 27);
  assert.deepEqual(zwei.map((x) => x.runden), [14, 13]); assert.equal(zwei[1].notiz, "");
  assert.deepEqual(verschieben(["a", "b", "c"], 0, 2), ["b", "c", "a"]); assert.deepEqual(verschieben(["a"], 0, 3), ["a"]);
  const p = eigen(alsEigene(sechs).map((x) => ({ ...x, fahrer: 0 }))), v = gerechtVerteilen(p);
  assert.equal(new Set(v.map((x) => x.fahrer)).size, 3);
});
pruefe("Fahrer entfernen zieht die Nummern nach", () => assert.deepEqual(ohneFahrer([stint({ fahrer: 0 }), stint({ fahrer: 1, spotter: 2 }), stint({ fahrer: 2 })], 1).map((x) => [x.fahrer, x.spotter]), [[0, null], [null, 1], [1, null]]));

// ---------- Im Rennen ----------
pruefe("Echter Boxenstopp: ab da rechnet der Plan mit der echten Zeit weiter", () => {
  const eigene = alsEigene(sechs), vorher = berechnen(eigen(eigene));
  eigene[0].ist = { zeit: 3000, runde: 20 };
  const e = berechnen(eigen(eigene));
  assert.equal(e.stints[0].ende, 3000); assert.equal(e.stints[0].runden, 20); assert.ok(e.stints[0].gefahren);
  assert.equal(e.stints[1].start, 3000 + e.stints[0].stopp.dauer); assert.ok(e.stints[1].start < vorher.stints[1].start);
  assert.ok(e.stints[0].spritEnde > vorher.stints[0].spritEnde);
});
pruefe("Live-Stand im eigenen Plan: laufender Stint wird nur zu Ende gefahren", () => {
  const p = eigen(alsEigene(sechs), { live: { aktiv: true, rennzeitMin: 23, runde: 10, sprit: 65, stand: "" } }), ab = liveAb(p, berechnen(p)), e = berechnen(p, 1, 0, ab);
  assert.equal(ab.ab, 0); assert.equal(ab.schon, 10); assert.equal(e.stints[0].runden, 18); assert.equal(e.stints[1].fahrerIdx, 1);
});
pruefe("Wer fährt gerade?", () => { const e = berechnen(sechs); assert.equal(stintZurZeit(e, 10).nr, 1); assert.equal(stintZurZeit(e, e.stints[0].ende + 5).nr, 1); assert.equal(stintZurZeit(e, 1e7), null); });

// ---------- Prüfen, was von außen kommt ----------
pruefe("Unsinn aus Links und Konto wird begrenzt", () => {
  const p = pruefen({ fahrer: Array.from({ length: 30 }, () => ({ name: "<img src=x>", kann: "jnx<v".repeat(40), verbrauch: "abc" })), eigene: Array.from({ length: 999 }, () => ({ fahrer: 77, runden: -5, sprit: 1e9, notiz: "<b>".repeat(99), tempo: "böse", ist: { zeit: "x" } })), art: "irgendwas", dauerMin: "NaN", regeln: "nein", live: null, startUtc: "2026-99-99T00:00:00Z" });
  assert.equal(p.fahrer.length, 8); assert.equal(p.fahrer[0].name, "img src=x"); assert.match(p.fahrer[0].kann, /^[jvn]{1,48}$/); assert.equal(p.fahrer[0].verbrauch, null);
  assert.equal(p.eigene.length, MAX_EIGENE); assert.deepEqual([p.eigene[0].fahrer, p.eigene[0].runden, p.eigene[0].sprit, p.eigene[0].tempo, p.eigene[0].ist], [null, 1, 500, "normal", null]); assert.ok(!/[<>]/.test(p.eigene[0].notiz));
  assert.equal(p.art, "auto"); assert.equal(p.dauerMin, 120); assert.equal(p.start, ""); assert.equal(berechnen(p).fehler, undefined);
  for (const x of [null, 5, "x", []]) assert.ok(berechnen(pruefen({ fahrer: x, eigene: x, regeln: x, live: x, rennen: x })).stints.length);
});
pruefe("Alte Pläne ohne die neuen Felder rechnen wie bisher", () => {
  const { art: _a, eigene: _e, regeln: _r, nassProzent: _n, nassVerlust: _v, startUtc: _u, ...alt } = STANDARD;
  assert.deepEqual(pruefen({ ...alt, start: "2026-06-13T16:00" }).startUtc, new Date("2026-06-13T16:00").toISOString());
  assert.equal(kern(berechnen(pruefen(alt))), kern(berechnen(plan())));
});
pruefe("Zeitzonen: Der Zeitpunkt zählt, nicht die Uhrzeit, die jemand anderes eingetragen hat", () => assert.equal(new Date(pruefen({ start: "2020-01-01T00:00", startUtc: "2027-01-01T13:00:00.000Z" }).start).toISOString(), "2027-01-01T13:00:00.000Z"));
pruefe("Ein großer Plan passt ins Konto (64 KB) und Prüfen ändert ihn nicht mehr", () => {
  const p = plan({ ...tag, art: "eigen", eigene: Array.from({ length: MAX_EIGENE }, () => stint({ fahrer: 1, runden: 28, sprit: 97.2, notiz: "ä".repeat(120), ist: { zeit: 12345.6, runde: 99 } })) });
  assert.ok(Buffer.byteLength(JSON.stringify(p)) < 60_000, String(Buffer.byteLength(JSON.stringify(p)))); assert.deepEqual(pruefen(p), p);
});
pruefe("Kalender: gültige Zeilen, Erinnerung, Sonderzeichen geschützt", () => {
  const t = kalenderDatei([{ titel: "Stint 1: 6h Spa; Team, A\nBEGIN:VEVENT", von: new Date("2026-12-31T23:30:00Z"), bis: new Date("2027-01-01T00:40:00Z"), text: "x".repeat(200) }], new Date("2026-12-31T10:00:00Z"));
  assert.equal(t.split("\r\n").filter((z) => z === "BEGIN:VEVENT").length, 1); assert.match(t, /DTSTART:20261231T233000Z\r\nDTEND:20270101T004000Z/); assert.match(t, /Spa\\; Team\\, A\\nBEGIN/); assert.match(t, /TRIGGER:-PT15M/);
  assert.ok(t.split("\r\n").every((z) => z.length <= 75));
});
// Beliebige Pläne: keine Endlosschleife, keine NaN, Zeiten lückenlos
pruefe("3.000 zufällige Pläne sind in sich stimmig", () => {
  let same = 7; const z = (a, b) => a + ((same = (same * 16807) % 2147483647) / 2147483647) * (b - a), g = (a, b) => Math.floor(z(a, b + 0.999));
  for (let i = 0; i < 3000; i++) {
    const fahrer = Array.from({ length: g(1, 8) }, (_, k) => ({ name: `F${k}`, rundenzeit: z(0, 1) > 0.5 ? z(40, 500) : null, verbrauch: z(0, 1) > 0.7 ? z(1, 20) : null, kann: z(0, 1) > 0.5 ? Array.from({ length: 24 }, () => "jvn"[g(0, 2)]).join("") : "" }));
    const p = pruefen({ modus: z(0, 1) > 0.5 ? "zeit" : "runden", dauerMin: z(5, 1500), runden: g(1, 900), rundenzeit: z(30, 600), verbrauch: z(0.5, 15), tank: z(20, 140), reserve: z(0, 6), reifenRunden: g(0, 80), stintsAmStueck: g(1, 4), fahrer, art: z(0, 1) > 0.4 ? "eigen" : "auto",
      eigene: Array.from({ length: g(0, 30) }, () => stint({ fahrer: z(0, 1) > 0.5 ? g(0, fahrer.length - 1) : null, runden: z(0, 1) > 0.5 ? g(1, 60) : null, sprit: z(0, 1) > 0.8 ? z(0, 140) : null, reifen: z(0, 1) > 0.7 ? true : null, tempo: ["normal", "sparen", "nass"][g(0, 2)] })), regeln: { amStueck: g(0, 200), gesamt: g(0, 600), mindestens: g(0, 100), pause: g(0, 200) } });
    const e = berechnen(p);
    if (e.fehler) continue;
    let zeit = 0, runde = 0;
    for (const s of e.stints) {
      assert.ok(Math.abs(s.start - zeit) < 1e-6 && s.startRunde === runde && s.ende >= s.start && s.runden >= 0 && Number.isFinite(s.spritStart), `Plan ${i}, Stint ${s.nr}`);
      zeit = s.ende + (s.stopp?.dauer ?? 0); runde += s.runden;
    }
    assert.ok([e.rennzeit, e.boxzeit, e.sprit].every(Number.isFinite) && hinweise(p, e).every((h) => !/NaN|undefined/.test(h.text)), `Plan ${i}`);
  }
});
console.log(`Stint-Planer: ${n} Prüfungen bestanden`);
