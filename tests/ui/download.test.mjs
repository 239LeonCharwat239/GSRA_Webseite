// Downloads über die eigene Adresse (api/download.js) und Meldungen ohne Pfade (app/src/klartext.ts)
// Aufruf: node --test tests/ui/download.test.mjs   (mit ECHT=1 zusätzlich gegen die echte Ablage, nur lesend)
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { GET, ablagePfad, eigeneAdressen } from "../../api/download.js";
import { ohnePfade, updateFehler } from "../../app/src/klartext.ts";

const EIGEN = "https://gsra-webseite.vercel.app/download/";
const hole = (d) => GET(new Request(`https://gsra-webseite.vercel.app/api/download?datei=${encodeURIComponent(d)}`));
const mitNetz = async (antworten, tat) => {
  const echt = globalThis.fetch, gefragt = [];
  globalThis.fetch = async (u) => { gefragt.push(String(u)); const a = antworten.shift(); if (a instanceof Error) throw a; return a; };
  try { return [await tat(), gefragt]; } finally { globalThis.fetch = echt; }
};
const weiter = (ziel) => new Response(null, { status: 302, headers: { location: ziel } });

test("nur die vorgesehenen Dateien, nie eine freie Adresse", async () => {
  for (const d of ["GSRA-Setup.exe", "GSRA-Setup.exe.sha256", "latest.json", "app-v0.2.40/GSRA-Setup.exe", "stimmen-paket-3/w-klar-1.stimme"]) assert.ok(ablagePfad(d), d);
  for (const d of ["", "../x", "https://boese.example/a.exe", "//boese.example", "app-v0.2.40/../../x", "stimmen-paket-3/..%2f", "latest.json\n", "GSRA-Setup.exe?x", "archive/main.zip", "app-v0.2.40/Quelltext.zip"]) {
    assert.equal(ablagePfad(d), null, d);
    const [a, gefragt] = await mitNetz([], () => hole(d));
    assert.equal(a.status, 404); assert.equal(gefragt.length, 0);
  }
});

test("leitet nur zur fertigen Datei-Adresse, nie zur Ablage selbst und nie zu Fremden", async () => {
  const ablage = (p) => `https://github.com/239LeonCharwat239/GSRA_Webseite/releases/${p}`;
  const ziel = "https://release-assets.githubusercontent.com/x/1?sig=a";
  const [a, g] = await mitNetz([weiter(ablage("download/app-v0.2.40/GSRA-Setup.exe")), weiter(ziel)], () => hole("GSRA-Setup.exe"));
  assert.equal(a.status, 302); assert.equal(a.headers.get("location"), ziel); assert.equal(g.length, 2);
  for (const boese of ["https://boese.example/a.exe", "http://release-assets.githubusercontent.com/x", "https://github.com/andere/repo/releases/download/a/b", "https://release-assets.githubusercontent.com.boese.example/"]) {
    const [b] = await mitNetz([weiter(boese)], () => hole("GSRA-Setup.exe"));
    assert.equal(b.status, 502, boese); assert.equal(b.headers.get("location"), null);
  }
  for (const f of [new Response("x", { status: 404 }), new Error(`fetch failed ${ablage("x")}`)]) {
    const [c] = await mitNetz([f], () => hole("GSRA-Setup.exe"));
    assert.equal(c.status, 502); assert.doesNotMatch(await c.text(), /github|charwat/i);
  }
});

test("Update-Auskunft nennt unsere Adresse", async () => {
  const alt = '{"url":"https://github.com/239LeonCharwat239/GSRA_Webseite/releases/download/app-v0.2.40/GSRA-Setup.exe"}';
  assert.equal(JSON.parse(eigeneAdressen(alt)).url, `${EIGEN}app-v0.2.40/GSRA-Setup.exe`);
  const [a] = await mitNetz([weiter("https://release-assets.githubusercontent.com/x/2?sig=a"), new Response(alt)], () => hole("latest.json"));
  assert.equal(a.status, 200); assert.doesNotMatch(await a.text(), /github|charwat/i);
});

test("Meldungen ohne Adresse und ohne Windows-Namen", () => {
  assert.equal(ohnePfade("Gespeichert: C:\\Users\\Max Muster\\OneDrive\\GSRA\\Aufzeichnungen\\a.gsra"), "Gespeichert: OneDrive\\GSRA\\Aufzeichnungen\\a.gsra");
  assert.equal(ohnePfade("error sending request for url (https://github.com/a/b/releases/latest.json)"), "error sending request");
  assert.equal(ohnePfade("Du hast die neueste Version (0.2.40)."), "Du hast die neueste Version (0.2.40).");
  for (const f of ["error sending request for url (https://github.com/a/b)", "Could not fetch a valid release JSON from the remote", "signature mismatch", "C:\\Users\\Max\\x kaputt https://github.com/a"]) assert.doesNotMatch(updateFehler(f), /github|https|Max|Users/);
  assert.match(updateFehler(new Error("")), /Unbekannter/);
});

test("Ablage und Name stehen nirgends, wo Nutzer sie sehen", () => {
  const dateien = execFileSync(process.env.GIT || "git", ["ls-files", "-co", "--exclude-standard"], { encoding: "utf8" }).split("\n")
    .filter((d) => /\.(html|js|mjs|ts|css|json|rs|toml|webmanifest|svg|txt|yml)$/.test(d) && !/^(tests\/|\.github\/|api\/)/.test(d));
  assert.ok(dateien.length > 100);
  for (const d of dateien) {
    let t; try { t = readFileSync(d, "utf8"); } catch { continue; }
    assert.doesNotMatch(t, /charwat|[a-z]:[\\/]+users[\\/]+arapa/i, d);
  }
});

test("echte Ablage", { skip: process.env.ECHT !== "1" }, async () => {
  const j = await (await hole("latest.json")).json();
  assert.match(j.version, /^0\.2\.\d+$/);
  for (const p of Object.values(j.platforms)) assert.ok(p.url.startsWith(EIGEN) && p.signature.length > 100, p.url);
  for (const d of ["GSRA-Setup.exe", j.platforms["windows-x86_64"].url.slice(EIGEN.length), "stimmen-paket-3/w-klar-1.stimme"]) {
    const a = await hole(d), ort = a.headers.get("location") ?? "";
    assert.equal(a.status, 302, d); assert.doesNotMatch(decodeURIComponent(ort), /charwat|239leon/i);
    const teil = await fetch(ort, { headers: { Range: "bytes=0-3" } });
    assert.equal(teil.status, 206, d); assert.equal((await teil.arrayBuffer()).byteLength, 4);
  }
});
