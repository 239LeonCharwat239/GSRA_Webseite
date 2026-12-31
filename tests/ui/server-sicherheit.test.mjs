// Sicherheit der Server-Funktionen und Links (Prüfung vom 31.12.): Die echten Dateien laufen mit nachgebautem Netz und
// nachgebauter Datenbank – kein Netz, keine Schlüssel, keine Kosten.   node --no-warnings tests/ui/server-sicherheit.test.mjs
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { test } from "node:test";

const lesen = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const PERSON = "11111111-2222-4333-8444-555555555555", SPEICHER = "https://mqqyvpmddaastacldbyy.supabase.co";
const ausweis = (inhalt) => `Bearer kopf.${Buffer.from(JSON.stringify(inhalt)).toString("base64url")}.unterschrift`;

/** Eine Server-Funktion starten. netz(url, init) → { status, body }, db = Nachbau der Datenbank */
function funktion(name, { netz = () => ({ status: 500, body: {} }), db = {}, umgebung = (k) => `test-${k}`, mails = [], mehr = {} } = {}) {
  const quelle = stripTypeScriptTypes(lesen(`supabase/functions/${name}/index.ts`).replace(/^import .*$/gm, "").replace(/^export /gm, ""));
  let bedienen;
  const anfragen = [], stumm = { log() {}, error() {}, warn() {} };
  const fetch = async (url, init = {}) => { anfragen.push(`${init.method ?? "GET"} ${url}`); const r = netz(String(url), init); return new Response(JSON.stringify(r.body), { status: r.status }); };
  const nodemailer = { createTransport: () => ({ sendMail: async (m) => { mails.push(m); } }) };
  const werte = { Deno: { env: { get: umgebung }, serve: (f) => { bedienen = f; } }, createClient: typeof db === "function" ? db : () => db, fetch, console: stumm, nodemailer, ...mehr };
  new Function(...Object.keys(werte), quelle)(...Object.values(werte));
  const rufen = async (body, kopf = {}) => { const r = await bedienen(new Request("https://test.invalid/", { method: "POST", headers: kopf, body: typeof body === "string" ? body : JSON.stringify(body) })); const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch { /* reiner Text */ } return { ...j, status: r.status }; };
  return { rufen, anfragen, mails };
}

/** Tabellen-Nachbau: jede Abfrage lässt sich beliebig verketten und liefert den Wert der Tabelle */
const tabelle = (antwort, geschrieben = []) => {
  const k = new Proxy(function () {}, { get: (_, n) => (n === "then" ? (ok) => ok(antwort) : (...a) => { if (["insert", "update", "upsert"].includes(n)) geschrieben.push([n, a[0]]); return k; }) });
  return k;
};

const signiert = (ereignis, geheim = "test-STRIPE_WEBHOOK_SECRET", zeit = Math.floor(Date.now() / 1000)) => {
  const text = JSON.stringify(ereignis);
  return [text, { "Stripe-Signature": `t=${zeit},v1=${createHmac("sha256", geheim).update(`${zeit}.${text}`).digest("hex")}` }];
};
const webhook = (stand, status = 200) => {
  const rpc = [];
  const f = funktion("stripe-webhook", { netz: () => ({ status, body: stand }), db: { rpc: async (n, w) => { rpc.push([n, w]); return { error: null }; } } });
  return { ...f, rpc };
};
const abo = (mehr = {}) => ({ id: "sub_1", status: "active", customer: "cus_1", metadata: { kind: "pole", user_id: PERSON }, current_period_end: 1800000000, ...mehr });

test("Bezahlmeldung: falsche, alte und fehlende Unterschrift werden abgelehnt", async () => {
  const w = webhook(abo()), e = { type: "customer.subscription.updated", data: { object: abo() } };
  for (const [text, kopf] of [signiert(e, "falsch"), signiert(e, undefined, 1_700_000_000), [JSON.stringify(e), {}]]) assert.equal((await w.rufen(text, kopf)).status, 400);
  assert.equal(w.rpc.length + w.anfragen.length, 0);
});

test("Bezahlmeldung: es zählt der heutige Stand, nicht der Inhalt einer alten Meldung", async () => {
  const w = webhook(abo({ status: "canceled" }));
  assert.equal((await w.rufen(...signiert({ type: "customer.subscription.updated", data: { object: abo() } }))).status, 200);
  assert.deepEqual(w.rpc.map(([n, x]) => [n, x._status, x._user]), [["stripe_sync_subscription", "canceled", PERSON]]);
  assert.deepEqual(w.anfragen, ["GET https://api.stripe.com/v1/subscriptions/sub_1"]);
});

test("Bezahlmeldung: Stand nicht abrufbar oder komische Nummer → Fehler, damit sie wiederholt wird", async () => {
  const w = webhook({}, 503);
  assert.equal((await w.rufen(...signiert({ type: "customer.subscription.deleted", data: { object: abo() } }))).status, 500);
  assert.equal((await w.rufen(...signiert({ type: "checkout.session.completed", data: { object: { id: "cs_1", mode: "subscription", subscription: "sub_1", metadata: { kind: "support", user_id: PERSON } } } }))).status, 500);
  const komisch = webhook(abo());
  assert.equal((await komisch.rufen(...signiert({ type: "customer.subscription.updated", data: { object: abo({ id: "../customers/cus_1" }) } }))).status, 500);
  assert.equal(komisch.anfragen.length, 0);
});

test("Bezahlmeldung: verbundene Konten können kein Abo und keinen Bonus vortäuschen", async () => {
  const w = webhook(abo());
  for (const e of [{ type: "customer.subscription.created", data: { object: abo() } }, { type: "checkout.session.completed", data: { object: { id: "cs_1", mode: "payment", payment_status: "paid", metadata: { kind: "top", user_id: PERSON } } } }])
    assert.equal((await w.rufen(...signiert({ ...e, account: "acct_fremd" }))).status, 200);
  assert.equal(w.rpc.length + w.anfragen.length, 0);
});

test("Bezahlseite und Kündigung: Wörter wie „constructor“ sind kein Produkt und kein Vertrag", async () => {
  const b = funktion("create-checkout");
  for (const body of [{ kind: "constructor" }, { kind: "toString" }, { kind: "__proto__" }, { kinds: ["constructor"] }, { kinds: ["highlight", "valueOf"], listing_id: "1" }]) {
    const r = await b.rufen(body);
    assert.deepEqual([r.status, r.error], [400, "Unbekanntes Produkt."], JSON.stringify(body));
  }
  const k = funktion("cancel-contract");
  assert.equal((await k.rufen({ name: "A", email: "a@example.org", contract: "constructor" })).status, 400);
  assert.equal((await k.rufen({ name: "A", email: "a@example.org", contract: "pole", kind: "constructor" })).status, 400);
  assert.equal(b.anfragen.length + k.anfragen.length, 0);
});

test("Kündigung: freier Text geht nur an die Adresse des Kontos", async () => {
  const lauf = async (email, konto) => {
    const mails = [];
    const db = {
      auth: { getUser: async () => ({ data: { user: konto ? { id: PERSON, email: konto } : null } }) },
      rpc: async () => ({ data: PERSON }),
      from: (t) => tabelle(t === "user_plans" ? { data: { stripe_subscription_id: "sub_1", status: "active", current_period_end: "2027-01-31T00:00:00Z", cancel_at_period_end: false } } : { data: null, count: 0, error: null }),
    };
    const r = await funktion("cancel-contract", { db, mails, netz: () => ({ status: 200, body: { cancel_at: 1800000000 } }) }).rufen({ name: "KLICK HIER https://boese.example", email, contract: "pole", kind: "ausserordentlich", reason: "GEWINN https://boese.example" });
    assert.equal(r.status, 200, r.error);
    assert.equal(r.email_sent, true);
    return mails;
  };
  const fremd = await lauf("opfer@example.org", "Konto@example.org");
  assert.deepEqual(fremd.map((m) => m.to), ["konto@example.org", "opfer@example.org"]);
  assert.ok(fremd[0].text.includes("GEWINN") && fremd[0].text.includes("KLICK HIER"));
  assert.ok(!/boese|GEWINN|KLICK/.test(fremd[1].text + fremd[1].subject), fremd[1].text);
  assert.match(fremd[1].text, /Referenznummer: K-/);
  // gleiche Adresse, andere Schreibweise: nur eine E-Mail
  assert.equal((await lauf("KONTO@example.org", "konto@example.org")).length, 1);
  assert.equal((await lauf("konto@example.org", null)).length, 1);
});

test("Renningenieur: Kosten meldet der Server, nur vor SQL 090 noch die Anmeldung der Person", async () => {
  const lauf = async (anmeldung, neueDa, ohneSchluessel = false) => {
    const rufe = [];
    const createClient = (_url, schluessel) => ({ rpc: async (n, w) => {
      rufe.push([schluessel, n, w]);
      if (n === "race_engineer_kosten") return { data: null, error: neueDa ? null : { code: "PGRST202" } };
      return { data: { erlaubt: true, einstellungen: { name: "Kim", art: "kumpel", gespraechig: "normal", stimme: "ruhig", sprache: "de", themen: {} }, gedaechtnis: [] }, error: null };
    } });
    class Anthropic { messages = { create: async () => ({ stop_reason: "end_turn", usage: { input_tokens: 5000, output_tokens: 1000 }, content: [{ type: "text", text: "Kurve 4." }] }) }; }
    const f = funktion("renningenieur", { db: createClient, mehr: { Anthropic }, umgebung: (k) => (ohneSchluessel && k === "SUPABASE_SERVICE_ROLE_KEY" ? undefined : `test-${k}`) });
    assert.equal((await f.rufen({ art: "frage", lage: { runde: 1 }, frage: "Wie viel Sprit?" }, { authorization: anmeldung })).status, 200);
    await new Promise((ok) => setTimeout(ok, 20));
    return rufe.filter(([, n]) => n !== "race_engineer_turn");
  };
  const echt = ausweis({ sub: PERSON });
  const neu = await lauf(echt, true);
  assert.deepEqual(neu.map(([s, n, w]) => [s, n, w._user, w._art, w._usd > 0]), [["test-SUPABASE_SERVICE_ROLE_KEY", "race_engineer_kosten", PERSON, "frage", true]]);
  assert.deepEqual((await lauf(echt, false)).map(([, n]) => n), ["race_engineer_kosten", "race_engineer_cost"]);
  assert.deepEqual((await lauf(echt, true, true)).map(([, n]) => n), ["race_engineer_cost"]);
  assert.deepEqual((await lauf(ausweis({ sub: "x' or 1=1" }), true)).map(([, n]) => n), ["race_engineer_cost"]);
});

test("App-Anmeldung: ohne sichere Auskunft über Zwei-Faktor und Sperre gibt es keinen Schlüssel", async () => {
  const lauf = async ({ faktoren = [], faktorFehler = null, sperren = [], sperrFehler = null, aal = "aal1" } = {}) => {
    const db = {
      auth: { getUser: async () => ({ data: { user: { id: PERSON, email: "a@example.org" } }, error: null }), admin: { mfa: { listFactors: async () => ({ data: faktorFehler ? null : { factors: faktoren }, error: faktorFehler }) }, generateLink: async () => ({ data: { properties: { hashed_token: "einmal" } }, error: null }) } },
      from: () => tabelle({ data: sperrFehler ? null : sperren, error: sperrFehler }),
    };
    const r = await funktion("app-anmelden", { db }).rufen({ art: "webseite" }, { authorization: ausweis({ sub: PERSON, aal }).replace("unterschrift", "abc") });
    return [r.status, r.token_hash ?? null];
  };
  assert.deepEqual(await lauf(), [200, "einmal"]);
  assert.deepEqual(await lauf({ faktoren: [{ status: "verified" }], aal: "aal2" }), [200, "einmal"]);
  assert.deepEqual(await lauf({ faktoren: [{ status: "verified" }] }), [403, null]);
  assert.deepEqual(await lauf({ sperren: [{ banned_until: null }] }), [403, null]);
  assert.deepEqual(await lauf({ faktorFehler: { message: "x" } }), [500, null]);
  assert.deepEqual(await lauf({ sperrFehler: { message: "x" } }), [500, null]);
});

test("Links: nur die eigene Seite öffnet ohne Hinweis", () => {
  const q = lesen("src/links.ts"), teil = q.slice(q.indexOf("const EIGENE"), q.indexOf("async function warnen")).replace("export ", "");
  const eigene = new Function("window", `${stripTypeScriptTypes(teil)}; return eigeneSeite;`)({ location: { origin: "https://vorschau.example" } });
  for (const u of ["https://gsra-webseite.vercel.app/messenger.html", "https://vorschau.example/x"]) assert.equal(eigene(new URL(u)), true, u);
  for (const u of ["https://gsra.de/", "https://www.gsra.com/", "https://login.gsra.eu/", "https://gsra-webseite.vercel.app.boese.example/", "https://gsra-webseite.vercel.app@boese.example/", "http://gsra-webseite.vercel.app/", "https://gsra-webseite.vercel.app:8443/", "https://andere.vercel.app/"]) assert.equal(eigene(new URL(u)), false, u);
});

test("Setups: Herunterladen nur aus dem eigenen Setup-Speicher", () => {
  const q = lesen("setups.js"), von = q.indexOf("function safeDownloadUrl"), laden = new Function("SUPABASE_URL", `${q.slice(von, q.indexOf("\n}\n", von) + 2)}; return safeDownloadUrl;`)(SPEICHER);
  assert.equal(laden(`${SPEICHER}/storage/v1/object/public/setups/${PERSON}/a.sto`), `${SPEICHER}/storage/v1/object/public/setups/${PERSON}/a.sto`);
  for (const u of ["https://boese.example/virus.exe", "https://x.supabase.co/storage/v1/object/public/setups/a.sto", `${SPEICHER}/storage/v1/object/public/avatars/a.png`, `${SPEICHER}/storage/v1/object/public/setups/../avatars/a.png`, `${SPEICHER}@boese.example/storage/v1/object/public/setups/a.sto`, "javascript:alert(1)", "", null]) assert.equal(laden(u), null, String(u));
});

test("Kopfzeilen: Bilder nur von uns, keine eingebetteten Skripte, keine Einbettung in fremde Seiten", () => {
  const alle = JSON.parse(lesen("vercel.json")).headers.find((h) => h.source === "/(.*)").headers, wert = (n) => alle.find((h) => h.key === n)?.value ?? "";
  const csp = Object.fromEntries(wert("Content-Security-Policy").split(";").map((t) => t.trim().split(/\s+/)).map(([n, ...w]) => [n, w]));
  assert.deepEqual(csp["img-src"], ["'self'", "data:", "blob:", SPEICHER]);
  assert.ok(!csp["script-src"].some((w) => /unsafe|^https:$|\*/.test(w)) && !csp["connect-src"].some((w) => /^(https|wss):$|\*/.test(w)));
  assert.deepEqual([csp["object-src"], csp["base-uri"], csp["form-action"], csp["frame-ancestors"]], [["'none'"], ["'self'"], ["'self'"], ["'none'"]]);
  assert.equal(wert("X-Content-Type-Options"), "nosniff");
});

test("Meldungen aus SQL 090 kommen unverändert bei den Leuten an", () => {
  const q = lesen("ui-dialogs.js"), uebersetzen = new Function("window", "console", `${q.slice(q.indexOf("const GSRA_FRIENDLY_ERRORS"), q.indexOf("window.gsraFriendlyError"))}; return gsraFriendlyError;`)({}, { warn() {} });
  const texte = [...lesen("supabase/migrations/090_sicherheit_absender_adressen_grenzen.sql").matchAll(/(?:raise exception|then) '([A-ZÄÖÜ][^'%]{20,})'/g)].map((m) => m[1]);
  assert.ok(texte.length > 25, String(texte.length));
  for (const x of texte) assert.equal(uebersetzen(x), x);
});
