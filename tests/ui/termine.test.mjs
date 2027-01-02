// Termine: Ende und Kalenderdatei; Standort: Runden und Kartenlink. Aufruf: node --test tests/ui/termine.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { alsKalender, endeVon } from "../../src/termin-rechnen.ts";
import { kartenLink, punktText, runden } from "../../src/standort-rechnen.ts";
import { terminErkennen } from "../../src/termin-erkennen.ts";

const T = { titel: "Training", am: "2027-01-09T19:00:00.000Z", dauer: 90 };

test("Ende: mit Dauer, ohne gilt zwei Stunden", () => {
  assert.equal(endeVon(T).toISOString(), "2027-01-09T20:30:00.000Z");
  assert.equal(endeVon({ ...T, dauer: null }).toISOString(), "2027-01-09T21:00:00.000Z");
});

test("Kalenderdatei: Zeiten in UTC, Erinnerung, Zeilenende nach Norm", () => {
  const k = alsKalender("abc", T, new Date("2027-01-02T10:00:00.000Z"));
  for (const z of ["BEGIN:VCALENDAR", "UID:abc@gsra", "DTSTAMP:20270102T100000Z", "DTSTART:20270109T190000Z", "DTEND:20270109T203000Z", "SUMMARY:Training", "TRIGGER:-PT15M", "END:VCALENDAR"]) assert.ok(k.split("\r\n").includes(z), z);
  assert.ok(!/[^\r]\n/.test(k));
});

test("Kalenderdatei: Fremder Text kann keine eigenen Zeilen einschleusen, lange Zeilen werden gefaltet", () => {
  const k = alsKalender("x", { ...T, titel: "A\r\nATTACH:https://boese.example;x,y\\z", ort: "Spa\u2028", text: `Zeile 1\nEND:VEVENT\n${"ä🏁".repeat(60)}` });
  const zeilen = k.split("\r\n");
  assert.ok(!zeilen.some((z) => z.startsWith("ATTACH") || z.startsWith(" ATTACH")));
  assert.equal(zeilen.filter((z) => z === "END:VEVENT").length, 1);
  assert.ok(k.includes("SUMMARY:A\\nATTACH:https://boese.example\\;x\\,y\\\\z"));
  assert.ok(zeilen.every((z) => new TextEncoder().encode(z).length <= 75));
  assert.ok(k.replace(/\r\n /g, "").includes("ä🏁".repeat(60)));
});

test("Standort: runden, Schreibweise und Link nur aus gültigen Zahlen", () => {
  assert.deepEqual(runden({ breite: 50.3356712, laenge: 6.9475099 }, false), { breite: 50.33567, laenge: 6.94751 });
  assert.deepEqual(runden({ breite: 50.3356712, laenge: -6.9475099 }, true), { breite: 50.34, laenge: -6.95 });
  assert.equal(punktText({ breite: -33.5, laenge: -70.25, ungefaehr: true }), "33.50° S, 70.25° W");
  assert.equal(kartenLink({ breite: 50.1, laenge: 6.9 }, false), "https://www.google.com/maps/search/?api=1&query=50.1%2C6.9");
  assert.ok(kartenLink({ breite: 50.1, laenge: 6.9 }, true).startsWith("https://maps.apple.com/?ll=50.1,6.9"));
  for (const boese of [{ breite: "1&x=javascript:alert(1)", laenge: 2 }, { breite: 91, laenge: 0 }, { breite: NaN, laenge: 0 }, {}]) assert.equal(kartenLink(boese, false), null);
});

test("Verabredung im Text erkennen – im Zweifel nicht", () => {
  const basis = new Date(2027, 0, 6, 15, 0); // Mittwoch, 6. Januar 2027, 15 Uhr
  const soll = (text, tag, h, m, art) => { const x = terminErkennen(text, basis); assert.ok(x, text); assert.deepEqual([x.am.getMonth(), x.am.getDate(), x.am.getHours(), x.am.getMinutes(), x.art], [0, tag, h, m, art], text); };
  soll("Samstag um 10:30 Uhr telefonieren?", 9, 10, 30, "sprache");
  soll("Meeting am Samstag 10.30 Uhr", 9, 10, 30, "video");
  soll("morgen um 20 Uhr Training in Spa", 7, 20, 0, "strecke");
  soll("übermorgen halb neun treffen", 8, 8, 30, "treffen");
  soll("Samstagabend um 8 im Sprachraum", 9, 20, 0, "raum");
  soll("heute um 8 reden?", 6, 20, 0, "sprache");
  soll("Mittwoch 18:00", 6, 18, 0, null);
  soll("Mittwoch um 10 Uhr", 13, 10, 0, null);
  soll("am 12.01. um 19 Uhr Rennen", 12, 19, 0, "strecke");
  soll("Let's talk tomorrow at 8 pm", 7, 20, 0, "sprache");
  soll("Saturday at 10:30 am, video call", 9, 10, 30, "video");
  soll("Um 21 Uhr anrufen?", 6, 21, 0, "sprache");
  for (const nix of ["Bin 1:45.3 gefahren", "Meine 1:52 in Spa", "gestern um 10 Uhr telefoniert", "Guten Morgen, 8 Uhr ist früh", "heute 3 Runden gefahren", "Platz 4 am Samstag", "am 31.02. um 10 Uhr", "Samstag fahren wir", "um 25 Uhr anrufen", "Das kostet 10.50 Euro", "", "x".repeat(400) + " morgen um 8 Uhr"]) assert.equal(terminErkennen(nix, basis), null, nix);
});
