// Prüft die Mitteilungen aufs Gerät (SQL 089):  node --no-warnings tests/ui/mitteilungen.test.mjs
//  * Verschlüsselung gegen das Rechenbeispiel aus RFC 8291 (Anhang A) – stimmt ein Byte nicht, zeigt kein Browser etwas an
//  * Ausweis des Absenders (VAPID): Unterschrift und Inhalt
//  * erlaubte Adressen gleich in Datenbank und Server-Funktion, Aussehen und Ziele der Mitteilungen
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

let n = 0;
const schlecht = [];
const pruefe = async (was, f) => { try { await f(); n++; } catch (e) { schlecht.push(`${was}: ${String(e.message).slice(0, 400)}`); } };
const lies = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8").replace(/\r/g, "");

const quelle = lies("supabase/functions/mitteilungen/index.ts");
const teil = quelle.slice(quelle.indexOf("// ==== Web-Push: Anfang"), quelle.indexOf("// ==== Web-Push: Ende"));
const push = new Function(`${stripTypeScriptTypes(teil)}\nreturn { verschluesseln, ausweis, versandArt, ERLAUBT, b64, roh, zusammen, text };`)();
const { b64, roh } = push;

await pruefe("Rechenbeispiel aus RFC 8291", async () => {
  const oeffentlich = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8", geheim = "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw";
  const p = roh(oeffentlich), jwk = { kty: "EC", crv: "P-256", x: b64(p.slice(1, 33)), y: b64(p.slice(33)), ext: true }, art = { name: "ECDH", namedCurve: "P-256" };
  const paar = { publicKey: await crypto.subtle.importKey("jwk", jwk, art, true, []), privateKey: await crypto.subtle.importKey("jwk", { ...jwk, d: geheim }, art, true, ["deriveBits"]) };
  const aus = await push.verschluesseln(push.text("When I grow up, I want to be a watermelon"), "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", "BTBZMqHH6r4Tts7J_aSIgg", { paar, salz: roh("DGv6ra1nlYgDCS1FRnbzlw") });
  assert.equal(b64(aus), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
});

await pruefe("Hin und zurück mit frischem Gerät, jedes Mal ein anderer Schlüssel", async () => {
  const hmac = async (k, d) => new Uint8Array(await crypto.subtle.sign("HMAC", await crypto.subtle.importKey("raw", k, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), d));
  const geraet = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]), ua = new Uint8Array(await crypto.subtle.exportKey("raw", geraet.publicKey)), auth = crypto.getRandomValues(new Uint8Array(16));
  const was = JSON.stringify({ art: "anruf", titel: "Lena 🏁", text: "Sprachanruf für dich" }), bilder = new Set();
  for (let i = 0; i < 3; i++) {
    const c = await push.verschluesseln(push.text(was), b64(ua), b64(auth));
    bilder.add(b64(c));
    const salz = c.slice(0, 16), as = c.slice(21, 86), eins = Uint8Array.of(1);
    assert.equal(c[20], 65);
    const g = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", as, { name: "ECDH", namedCurve: "P-256" }, false, []) }, geraet.privateKey, 256));
    const prk = await hmac(salz, await hmac(await hmac(auth, g), push.zusammen(push.text("WebPush: info\0"), ua, as, eins)));
    const k = (await hmac(prk, push.zusammen(push.text("Content-Encoding: aes128gcm\0"), eins))).slice(0, 16), iv = (await hmac(prk, push.zusammen(push.text("Content-Encoding: nonce\0"), eins))).slice(0, 12);
    const klar = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await crypto.subtle.importKey("raw", k, "AES-GCM", false, ["decrypt"]), c.slice(86)));
    assert.equal(klar.at(-1), 2);
    assert.equal(new TextDecoder().decode(klar.slice(0, -1)), was);
  }
  assert.equal(bilder.size, 3);
});

await pruefe("Ausweis des Absenders", async () => {
  const paar = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]), o = b64(await crypto.subtle.exportKey("raw", paar.publicKey));
  assert.match(o, /^[A-Za-z0-9_-]{87}$/, "passt zur Prüfung in der Datenbank");
  const a = await push.ausweis("https://web.push.apple.com", o, await crypto.subtle.exportKey("jwk", paar.privateKey), "https://gsra-webseite.vercel.app", 1_798_600_000_000);
  const [, kopf, inhalt, u, k] = a.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/);
  assert.equal(k, o);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(roh(kopf))), { typ: "JWT", alg: "ES256" });
  assert.deepEqual(JSON.parse(new TextDecoder().decode(roh(inhalt))), { aud: "https://web.push.apple.com", exp: 1_798_643_200, sub: "https://gsra-webseite.vercel.app" });
  assert.ok(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, paar.publicKey, roh(u), push.text(`${kopf}.${inhalt}`)));
});

await pruefe("Dringlichkeit: Anrufe sofort, Nachrichten dürfen warten; Kennung höchstens 32 Zeichen", () => {
  const a = push.versandArt({ art: "anruf", marke: "anruf-0f8fad5b-d9cb-469f-a165-70867728950e" }), m = push.versandArt({ art: "nachricht", marke: "chat-0f8fad5b-d9cb-469f-a165-70867728950e" });
  assert.equal(a.Urgency, "high");
  assert.ok(Number(a.TTL) <= 60 && Number(m.TTL) >= 3600);
  for (const x of [a, m]) assert.match(x.Topic, /^[A-Za-z0-9_-]{1,32}$/);
  assert.notEqual(a.Topic, push.versandArt({ art: "anruf", marke: "anruf-1f8fad5b-d9cb-469f-a165-70867728950f" }).Topic);
});

await pruefe("Erlaubte Adressen: Datenbank und Server-Funktion gleich", () => {
  const sql = lies("supabase/migrations/089_mitteilungen_aufs_geraet.sql").match(/adresse ~ '(\^https[^']+)'/)[1];
  assert.equal(sql, push.ERLAUBT.source.replace(/\\\//g, "/"));
  for (const gut of ["https://fcm.googleapis.com/fcm/send/abc:APA91", "https://updates.push.services.mozilla.com/wpush/v2/gAAA", "https://web.push.apple.com/QGk3", "https://wns2-par02p.notify.windows.com/w/?token=BQY%2b"]) assert.ok(push.ERLAUBT.test(gut), gut);
  for (const b of ["https://localhost/x", "http://fcm.googleapis.com/x", "https://fcm.googleapis.com.boese.example/x", "https://x@fcm.googleapis.com/x", "https://a.b.notify.windows.com/x", "https://fcm.googleapis.com/"]) assert.ok(!push.ERLAUBT.test(b), b);
});

globalThis.self = globalThis;
const { aussehen, zielPruefen } = await import("../../src/sw-mitteilung.ts");
const H = "https://gsra-webseite.vercel.app";
await pruefe("Ziele bleiben auf der Seite und im Messenger", () => {
  assert.equal(zielPruefen("/messenger.html?chat=1&anruf=1", H), `${H}/messenger.html?chat=1&anruf=1`);
  for (const b of ["https://boese.example/messenger.html", "//boese.example/messenger.html", "javascript:alert(1)", "/admin.html", "", null, "http://["]) assert.equal(zielPruefen(b, H), `${H}/messenger.html`, String(b));
});
await pruefe("Anruf: bleibt stehen, vibriert, Annehmen und Ablehnen", () => {
  const { titel, o } = aussehen({ art: "anruf", titel: "Lena", text: "Sprachanruf für dich", marke: "anruf-1", ziel: "/messenger.html?chat=1&anruf=1", kennwort: "0f8fad5b-d9cb-469f-a165-70867728950e" }, H);
  assert.equal(titel, "Lena");
  assert.ok(o.requireInteraction && o.renotify && !o.silent && o.vibrate.length > 5);
  assert.deepEqual(o.actions.map((a) => a.action), ["annehmen", "ablehnen"]);
  assert.equal(o.data.kennwort, "0f8fad5b-d9cb-469f-a165-70867728950e");
});
await pruefe("Woanders angenommen: ersetzt still. Verpasst: meldet sich noch einmal", () => {
  assert.deepEqual([false, true].map((verpasst) => { const { o } = aussehen({ art: "anruf-ende", marke: "anruf-1", verpasst }, H); return [o.silent, o.renotify, o.requireInteraction, "actions" in o]; }), [[true, false, false, false], [false, true, false, false]]);
});
await pruefe("Kaputter oder fremder Inhalt: Hinweis statt Absturz, alles gekürzt", () => {
  const leer = aussehen({}, H);
  assert.equal(leer.titel, "GSRA");
  assert.equal(leer.o.data.ziel, `${H}/messenger.html`);
  const lang = aussehen({ titel: "x".repeat(500), text: "y".repeat(5000), kennwort: "'; drop", marke: 7 }, H);
  assert.equal(lang.titel.length, 80);
  assert.equal(lang.o.body.length, 300);
  assert.equal(lang.o.data.kennwort, "");
  assert.equal(lang.o.tag, "gsra");
});

Object.assign(globalThis, { window: Object.assign(globalThis, { addEventListener() {}, isSecureContext: false }), document: { documentElement: { classList: { add() {} } } }, location: { pathname: "/" }, localStorage: { getItem: () => null, setItem() {} } });
const { geraetename } = await import("../../src/mitteilungen-start.ts");
await pruefe("Gerätenamen zum Wiedererkennen", () => {
  assert.equal(geraetename("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"), "Chrome auf Android");
  assert.equal(geraetename("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"), "Safari auf iPhone");
  assert.equal(geraetename("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0"), "Edge auf Windows");
  assert.equal(geraetename("Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0"), "Firefox auf Windows");
  assert.equal(geraetename("irgendwas"), "Browser");
});

console.log(schlecht.length ? `MITTEILUNGEN: ${schlecht.length} FEHLER\n  ${schlecht.join("\n  ")}` : `MITTEILUNGEN: ALLE ${n} FÄLLE BESTANDEN`);
process.exitCode = schlecht.length ? 1 : 0;
