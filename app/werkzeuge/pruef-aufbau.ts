// Nur für die Entwicklung (wird nie mit ausgeliefert): spielt der Vorschau im Browser ein angemeldetes Konto mit einer Stufe vor, ohne den
// echten Server zu berühren – jede Anfrage an die Datenbank beantwortet dieses Skript selbst. Aufruf in der Vorschau:
//   const { pruefAufbau } = await import("/werkzeuge/pruef-aufbau.ts"); await pruefAufbau("pole");
// Mit geladener Fahrt (?ibt=monza-test.ibt) kommen Referenz- und Teamrunden aus dieser Fahrt dazu, ein Name enthält Schadcode.
import { aboLaden } from "../src/abo.ts";
import { abtasten } from "../src/analyse.ts";
import { sb } from "../src/konto.ts";
import { rundeKodieren } from "../src/konto-runden.ts";
import { genaueWerte } from "../src/referenz.ts";
import { alleRundenLeicht, alsRunde, rundenDerStrecke } from "../src/rundenarchiv.ts";

type Antworten = Record<string, (koerper: Record<string, unknown>) => unknown>;
const ICH = "99999999-9999-4999-8999-999999999999", BOESE = "<img src=x onerror=window.__boese=1>";
let echt: typeof fetch | null = null;

export async function pruefAufbau(plan: "paddock" | "pole" | "alliance", teile = false, mehr: Antworten = {}): Promise<{ rufe: Array<[string, unknown]> }> {
  localStorage.removeItem("gsra-app-auth");
  for (const e of ["pagehide", "beforeunload"]) addEventListener(e, () => localStorage.removeItem("gsra-app-auth"));
  const stand = { rufe: [] as Array<[string, unknown]>, teile }, antworten: Antworten = {
    app_zugang: () => ({ plan, admin: false, probe_bis: null, probe_tage: plan === "paddock" ? 14 : 0 }),
    user: () => ({ id: ICH, aud: "authenticated", email: "x@example.invalid", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" }),
    profiles: () => ({ username: "Testkonto" }),
  };
  let datei: BlobPart | null = null;
  const strecke = (await alleRundenLeicht())[0]?.strecke, runden = strecke ? (await rundenDerStrecke(strecke)).filter((r) => r.gueltig).sort((a, b) => a.zeit - b.zeit) : [];
  if (runden.length) {
    const schnell = runden[0], zweit = runden[1] ?? schnell, g = genaueWerte(abtasten(alsRunde(schnell).punkte)), L = schnell.laengeM, auto = schnell.fahrzeug, P = "11111111-1111-4111-8111-111111111111", Q = "22222222-2222-4222-8222-222222222222";
    datei = (await rundeKodieren({ daten: zweit.daten, bewegung: zweit.bewegung, flaechen: zweit.flaechen, grund: null, bedingungen: zweit.bedingungen, fahrwerk: zweit.fahrwerk } as never)) as unknown as BlobPart;
    const basis = { strecke, laenge_m: L, datum: "2026-12-24T20:00:00Z", nr: 3 }, ref = (n: number, zeit: number, x = {}) => ({ id: `aaaaaaaa-0000-4000-8000-00000000000${n}`, zeit_s: zeit, quelle: "eigen", eigene: false, laenge_m: L, zeitverlauf: null, bremse: null, naesse: null, genau: true, created_at: "2026-12-24", ...x });
    Object.assign(antworten, {
      team_runden_stand: () => ({ team: true, teile: stand.teile, mitglieder: [{ id: P, name: "Mia Schulz", teilt: true }, { id: Q, name: BOESE, teilt: true }, { id: ICH, name: "Ein wirklich sehr langer Fahrername 7", teilt: false }] }),
      team_runden_teilen: (k: Record<string, unknown>) => (stand.teile = k._an === true),
      team_runden: () => [{ ...basis, runde_id: 1, person: P, name: "Mia Schulz", fahrzeug: auto, zeit: zweit.zeit, naesse: null }, { ...basis, runde_id: 2, person: Q, name: BOESE, fahrzeug: "Porsche 911 GT3 R (992)", zeit: zweit.zeit + 1.5, naesse: 1 }],
      reference_laps_liste: (k: Record<string, unknown>) => (k._gruppe === "trocken" ? [ref(1, schnell.zeit * 0.994), ref(2, schnell.zeit - 0.21), ref(3, schnell.zeit + 2, { quelle: "feld", genau: false }), ref(4, schnell.zeit + 3, { eigene: true })] : [ref(5, schnell.zeit + 14, { naesse: 6 })]),
      reference_laps_karten: () => [{ strecke, fahrzeug: auto, gruppe: "trocken", anzahl: 4, offiziell: 3, aus_rennen: 1, bestzeit_s: schnell.zeit * 0.994, mit_pedalen: true, zuletzt: "2026-12-24" }],
      reference_lap_ganz: (k: Record<string, unknown>) => {
        const nass = String(k._id).endsWith("5"), f = nass ? (schnell.zeit + 14) / schnell.zeit : String(k._id).endsWith("2") ? (schnell.zeit - 0.21) / schnell.zeit : 0.994;
        return [{ id: k._id, strecke, fahrzeug: auto, laenge_m: L, zeit_s: schnell.zeit * f, naesse: nass ? 6 : null, schritt_ms: g.ms.map((x) => Math.round(x * f)), tempo_fein: g.tempo.map((x) => Math.round(x / f)), gas_fein: g.gas, bremse_fein: g.bremse, gang_fein: g.gang }];
      },
    } satisfies Antworten);
  }
  Object.assign(antworten, mehr);
  echt ??= window.fetch;
  const weiter = echt;
  window.fetch = async (u, o) => {
    const url = String(u instanceof Request ? u.url : u);
    if (!url.includes("supabase.co")) return weiter(u, o);
    const name = url.split("/").pop()!.split("?")[0], koerper = typeof o?.body === "string" ? (JSON.parse(o.body) as Record<string, unknown>) : {};
    stand.rufe.push([name, koerper]);
    if (url.includes("/storage/") && datei) return new Response(datei, { status: 200, headers: { "content-type": "application/octet-stream" } });
    return new Response(JSON.stringify(antworten[name]?.(koerper) ?? []), { status: 200, headers: { "content-type": "application/json" } });
  };
  const b = (x: object) => btoa(JSON.stringify(x)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_"), exp = Math.floor(Date.now() / 1000) + 3600;
  await sb().auth.setSession({ access_token: `${b({ alg: "HS256", typ: "JWT" })}.${b({ sub: ICH, exp, role: "authenticated", aal: "aal1" })}.${b(["x"])}`, refresh_token: "pruefung" });
  await aboLaden();
  return stand;
}
