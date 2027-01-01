// Prüft die Regeln für den Datenkanal der Anrufe (src/anruf-daten.ts):  node --no-warnings tests/ui/anruf-daten.test.mjs
import assert from "node:assert/strict";
import { bremse, gueteklasse, guetesatz, lesen, packen, REAKTION_NAMEN, REAKTIONEN, sprecherWahl, TEXT_HOECHSTENS } from "../../src/anruf-daten.ts";

let n = 0;
const pruefe = (was, f) => { try { f(); n++; } catch (e) { e.message = `${was}: ${e.message}`; throw e; } };

pruefe("Hin und zurück bleibt alles gleich", () => {
  for (const x of [{ art: "reaktion", nr: 0 }, { art: "reaktion", nr: 7 }, { art: "hand", oben: true }, { art: "stand", kamera: false, mikro: true, oben: false }, { art: "text", text: "Box, Box!\nIn zwei Runden." }]) assert.deepEqual(lesen(packen(x)), x);
  assert.equal(REAKTIONEN.length, REAKTION_NAMEN.length);
});
pruefe("Fremdes und Kaputtes zählt nicht", () => {
  for (const x of [null, undefined, 7, {}, new ArrayBuffer(8), "", "x", "null", "[]", "7", '{"a":"r"}', '{"a":"r","n":8}', '{"a":"r","n":-1}', '{"a":"r","n":1.5}', '{"a":"r","n":"<img src=x>"}', '{"a":"r","n":[0]}', '{"a":"h","o":1}', '{"a":"s","k":true,"m":true}', '{"a":"t","t":""}', '{"a":"t","t":"   "}', '{"a":"t","t":{"x":1}}', '{"a":"boese","t":"x"}', '{"__proto__":{"a":"r"},"n":1}', JSON.stringify({ a: "t", t: "x".repeat(3000) })]) assert.equal(lesen(x), null, String(x).slice(0, 40));
});
pruefe("Texte: gekürzt, ohne Steuerzeichen, Schadcode bleibt schlichter Text", () => {
  assert.equal(lesen(packen({ art: "text", text: "a".repeat(2000) })).text.length, TEXT_HOECHSTENS);
  assert.equal(lesen(JSON.stringify({ a: "t", t: "a\u0000b\u202Ec\u2066d\u0007" })).text, "abcd");
  assert.equal(lesen(JSON.stringify({ a: "t", t: "oben\n\n\n\n\nunten" })).text, "oben\n\nunten");
  assert.equal(lesen(JSON.stringify({ a: "t", t: "<img src=x onerror=alert(1)>" })).text, "<img src=x onerror=alert(1)>");
});
pruefe("Bremse: erst der Vorrat, dann nur noch das erlaubte Tempo", () => {
  let t = 0;
  const darf = bremse(5, 2, () => t);
  assert.equal(Array.from({ length: 100 }, darf).filter(Boolean).length, 5);
  t += 1000;
  assert.equal(Array.from({ length: 100 }, darf).filter(Boolean).length, 2);
  t += 3_600_000;
  assert.equal(Array.from({ length: 100 }, darf).filter(Boolean).length, 5, "der Vorrat wächst nicht über die Grenze");
});
pruefe("Verbindung: gut, mittel, schwach – und Sätze ohne Zahlen", () => {
  const gut = { weg: 30, schwanken: 5, verlustHer: 0, verlustHin: 0 };
  assert.equal(gueteklasse(gut), "gut");
  assert.equal(gueteklasse({ ...gut, verlustHin: 0.05 }), "mittel");
  assert.equal(gueteklasse({ ...gut, weg: 320 }), "mittel");
  for (const x of [{ verlustHer: 0.12 }, { verlustHin: 0.12 }, { weg: 700 }, { schwanken: 90 }]) assert.equal(gueteklasse({ ...gut, ...x }), "schwach");
  assert.equal(guetesatz([], 3, true), "");
  assert.match(guetesatz(["Lena"], 1, true), /zu Lena .*Ohne Kamera/);
  assert.match(guetesatz(["Lena", "Tom"], 2, false), /^Deine Verbindung/);
  assert.match(guetesatz(["Lena"], 3, false), /zu Lena/);
  assert.match(guetesatz(["Lena", "Tom"], 3, false), /2 Personen/);
});
pruefe("Sprecher-Ansicht: wechselt erst nach einer Weile, springt nicht hin und her", () => {
  const wahl = sprecherWahl(1000), p = (a, b) => new Map([["a", a], ["b", b]]);
  assert.equal(wahl(p(0, 0), 0), "a");
  assert.equal(wahl(p(0, 0.3), 100), "a");
  assert.equal(wahl(p(0.4, 0), 500), "a", "nur kurz dazwischengerufen");
  assert.equal(wahl(p(0, 0.3), 1200), "a");
  assert.equal(wahl(p(0, 0.3), 2300), "b");
  assert.equal(wahl(p(0, 0), 9000), "b", "in der Stille bleibt, wer zuletzt sprach");
  assert.equal(wahl(new Map([["a", 0]]), 9100), "a", "wer geht, steht nicht mehr vorn");
  assert.equal(wahl(new Map(), 9200), null);
});
console.log(`Anruf-Daten: ${n} Prüfungen bestanden`);

// ---------- Bildgrößen und Datensparen (src/anruf-bild.ts) ----------
{
  const { raster, stufeFuer, sendung, bitFuer, pausenSparen } = await import("../../src/anruf-bild.ts");
  const fehler = [], soll = (name, ok) => { if (!ok) fehler.push(name); };
  const fuellt = (b, h, n) => { const r = raster(b, h, n); return (r.breite * r.hoehe * n) / (b * h); };
  soll("zwei Personen füllen ein breites Fenster zu über 70 %", fuellt(1400, 700, 2) > 0.7);
  soll("eine Person fast ganz", fuellt(1280, 720, 1) > 0.97);
  soll("Handy hochkant: untereinander", raster(390, 700, 2).spalten === 1);
  for (const [b, h, n] of [[1400, 700, 2], [390, 700, 2], [900, 500, 5], [300, 200, 6]]) { const r = raster(b, h, n), reihen = Math.ceil(n / r.spalten); soll(`${n} auf ${b}×${h} ragt nicht heraus`, r.breite * r.spalten + 10 * (r.spalten - 1) <= b + 1 && r.hoehe * reihen + 10 * (reihen - 1) <= h + 1); }
  soll("verdeckt: wird nicht gesendet", sendung(720, 0, 1e6).aktiv === false && stufeFuer(0) === 0);
  soll("kleines Bild kostet wenig", sendung(720, 180, 3e6).bit <= 130_000 && sendung(720, 180, 3e6).teilen >= 4);
  soll("nie größer als die Quelle", sendung(360, 1080, 3e6).teilen === 1);
  soll("enge Leitung: kleiner statt verwaschen", sendung(720, 720, 300_000).teilen > 1.5);
  soll("Bildschirm bleibt lesbar", sendung(1080, 1080, 300_000, true).teilen <= 2);
  soll("mehr Bildpunkte, mehr Leitung", [180, 360, 720, 1080].every((h, i, l) => !i || bitFuer(h) > bitFuer(l[i - 1])));
  const sdp = "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=rtpmap:111 opus/48000/2\r\na=fmtp:111 minptime=10;useinbandfec=1\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=rtpmap:111 opus/48000/2\r\na=fmtp:111 minptime=10;useinbandfec=1\r\n", neu = pausenSparen(sdp);
  soll("Sprechpausen sparen: nur die Stimme, Rest unverändert", (neu.match(/usedtx=1/g) ?? []).length === 1 && neu.indexOf("usedtx") < neu.indexOf("m=video") && pausenSparen(neu) === neu && neu.endsWith("\r\n"));
  soll("ohne Ton bleibt alles gleich", pausenSparen("v=0\r\nm=video 9\r\n") === "v=0\r\nm=video 9\r\n");
  if (fehler.length) { console.error(`Bildgrößen: ${fehler.length} Fehler\n${fehler.join("\n")}`); process.exit(1); }
  console.log("Bildgrößen: 15 Prüfungen bestanden");
}
