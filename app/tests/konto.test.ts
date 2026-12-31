// Anmeldung der App (Fund 06.12.: „Er sagt, ich soll mich anmelden – obwohl ich angemeldet bin“).
// Eigene Datei, weil hier fetch und die Uhr ersetzt werden (Node startet jede Testdatei in einem eigenen Prozess).
// Kein Netz, keine echten Schlüssel: die Sitzung ist erfunden, fetch antwortet nur aus diesem Test.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { abmelden, KontoOffline, kontoLaden, sb, serverMeldung } from "../src/konto.ts";

const SPEICHER = "gsra-app-auth";
const echteUhr = Date.now;
const echtesFetch = globalThis.fetch;

/** erfundene, abgelaufene Sitzung (wie nach einer Nacht ohne App) */
function abgelaufen(refresh: string) {
  const jetzt = Math.floor(echteUhr() / 1000);
  return {
    access_token: "kein.echter.zugang",
    refresh_token: refresh,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: jetzt - 7200,
    user: { id: "00000000-0000-4000-8000-000000000001", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" },
  };
}

async function speichern(wert: unknown) {
  const s = (sb().auth as unknown as { storage: { setItem: (k: string, v: string) => unknown } }).storage;
  await s.setItem(SPEICHER, JSON.stringify(wert));
}
async function gespeichert(): Promise<unknown> {
  const s = (sb().auth as unknown as { storage: { getItem: (k: string) => unknown } }).storage;
  const v = await s.getItem(SPEICHER);
  return typeof v === "string" ? JSON.parse(v) : v;
}

/** die Uhr springt bei jedem Blick 10 s weiter – so gibt das Auffrischen ohne Netz nach wenigen Versuchen auf (statt 30 s) */
function schnelleUhr() {
  let t = echteUhr();
  Date.now = () => (t += 10_000);
}

after(() => {
  Date.now = echteUhr;
  globalThis.fetch = echtesFetch;
  sb().auth.stopAutoRefresh().catch(() => undefined);
});

test("Anmeldung: ohne Netz beim Start gilt die App nicht als abgemeldet (Fund 06.12.)", async () => {
  await sb().auth.initialize();
  // ohne gespeicherte Sitzung: wirklich abgemeldet
  assert.equal(await kontoLaden(), null);

  // gespeicherte, abgelaufene Sitzung + kein Netz → KontoOffline, Sitzung bleibt gespeichert
  await speichern(abgelaufen("auffrischen-ohne-netz"));
  globalThis.fetch = (async () => { throw new TypeError("Failed to fetch"); }) as typeof fetch;
  schnelleUhr();
  await assert.rejects(kontoLaden(), (e) => e instanceof KontoOffline);
  Date.now = echteUhr;
  const noch = (await gespeichert()) as { refresh_token?: string } | null;
  assert.equal(noch?.refresh_token, "auffrischen-ohne-netz", "die Anmeldung darf ohne Netz nicht gelöscht werden");

  // Server lehnt das Auffrischen ab (z. B. überall abgemeldet) → wirklich abgemeldet, kein Dauer-„Verbinde …“
  await speichern(abgelaufen("vom-server-abgelehnt"));
  globalThis.fetch = (async () => new Response(JSON.stringify({ code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" }),
    { status: 400, headers: { "Content-Type": "application/json" } })) as typeof fetch;
  assert.equal(await kontoLaden(), null);
  assert.equal(await gespeichert(), null, "abgelehnte Anmeldung wird entfernt");
});

test("Abmelden ohne Netz: die Anmeldung ist danach wirklich weg (Fund 31.12.)", async () => {
  await speichern(abgelaufen("abmelden-ohne-netz"));
  globalThis.fetch = (async () => { throw new TypeError("Failed to fetch"); }) as typeof fetch;
  schnelleUhr();
  await abmelden();
  Date.now = echteUhr;
  assert.equal(await gespeichert(), null, "sonst ist man nach dem nächsten Start wieder angemeldet");
});

test("Fehlender Zwei-Faktor-Code wird nicht als Sperre gemeldet (Fund 11.12.)", async () => {
  let aufgefrischt = 0;
  const auth = (faktor: string | null, stufe: string, kaputt = false) => ({
    refreshSession: async () => { aufgefrischt++; return { data: {}, error: null }; },
    mfa: {
      listFactors: async () => { if (kaputt) throw new TypeError("Failed to fetch"); return { data: { all: [], totp: faktor ? [{ id: "f", status: faktor }] : [] }, error: null }; },
      getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: stufe, nextLevel: stufe, currentAuthenticationMethods: [] }, error: null }),
    },
  }) as unknown as Parameters<typeof serverMeldung>[1];
  const sperre = "Dein Konto ist gesperrt.";
  assert.match(await serverMeldung(sperre, auth("verified", "aal1")), /Zwei-Faktor-Code/);
  assert.equal(aufgefrischt, 1, "Sitzung aufgefrischt, damit der Konto-Knopf nach dem Code fragt");
  assert.match(await serverMeldung("Hochladen nicht erlaubt – bitte lösche ältere Runden.", auth("verified", "aal1")), /Zwei-Faktor-Code/);
  // wirklich gesperrt: Code bestätigt, keiner oder nur angefangener Faktor – die Meldung bleibt
  for (const a of [auth("verified", "aal2"), auth(null, "aal1"), auth("unverified", "aal1"), auth("verified", "aal1", true)]) assert.equal(await serverMeldung(sperre, a), sperre);
  // andere Meldungen bleiben, ohne den Server zu fragen; Länge begrenzt
  assert.equal(await serverMeldung("Ungültige Strecke.", auth("verified", "aal1")), "Ungültige Strecke.");
  assert.equal((await serverMeldung("x".repeat(500), auth(null, "aal1"))).length, 200);
});
