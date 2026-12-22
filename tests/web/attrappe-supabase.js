// Attrappe des Supabase-Skripts für Browser-Tests (siehe attrappe.mjs): Tabellen, Anmeldung und Echtzeit im Speicher.
// Testdaten enthalten absichtlich Schadcode – er muss überall als Text erscheinen und darf window.__boese nie setzen.
// Im Test ergänzen:  __attrappe.tabellen.setups = [...]; __attrappe.rpc.my_support = () => ({...});
(() => {
  const gewuenscht = new URLSearchParams(location.search).get("als");
  if (gewuenscht) sessionStorage.setItem("attrappe-als", gewuenscht);
  const als = sessionStorage.getItem("attrappe-als") || "mitglied";
  const ID = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const BOESE = `<img src=x onerror="window.__boese=1">`, vor = (min) => new Date(Date.now() - min * 60000).toISOString();
  const ICH = ID(1), nutzer = { id: ICH, email: "test@example.test", created_at: vor(90000), user_metadata: { username: "TestFahrer" }, app_metadata: {}, aud: "authenticated" };
  const sitzung = als === "gast" ? null : { access_token: "attrappe", refresh_token: "attrappe", expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: "bearer", user: nutzer };
  const profil = (n, name, mehr = {}) => ({ id: ID(n), username: name, avatar_url: null, role: "member", bio: "", country: "DE", created_at: vor(80000), status: "online", plan: "free", ...mehr });

  const tabellen = {
    profiles: [profil(1, "TestFahrer", { role: als === "admin" ? "admin" : "member" }), profil(2, `Lena ${BOESE}`), profil(3, "Max Bremser")],
    chats: [
      { id: ID(101), title: "GSRA Official / Community Forum", user1_id: ID(3), user2_id: ID(3), is_public: true, created_at: vor(70000) },
      { id: ID(102), title: null, user1_id: ICH, user2_id: ID(2), created_at: vor(5000) },
    ],
    messages: [
      { id: ID(201), chat_id: ID(101), sender_id: ID(3), text: "Willkommen im Forum", created_at: vor(600) },
      { id: ID(202), chat_id: ID(102), sender_id: ID(2), text: `Hallo ${BOESE}`, created_at: vor(30) },
    ],
    friendships: [{ id: ID(301), user_id: ICH, friend_id: ID(2), status: "accepted", created_at: vor(4000) }],
  };
  const rpc = {
    is_site_admin: () => als === "admin", ensure_official_forum: () => ID(101), username_available: () => true, plan_of: () => "free", coaching_fee_percent: () => 10,
    my_membership: () => ({ plan: "free" }), my_support: () => [], supporter_badges: () => [], coach_license_status: () => null,
  };
  const aufrufe = [];
  const wert = (z, feld) => feld.split("->").reduce((o, f) => o?.[f.replace(/^>/, "")], z);
  const PRUEFEN = {
    eq: (a, b) => String(a) === String(b), neq: (a, b) => String(a) !== String(b), gt: (a, b) => a > b, gte: (a, b) => a >= b, lt: (a, b) => a < b, lte: (a, b) => a <= b,
    is: (a, b) => (a ?? null) === b, in: (a, b) => b.map(String).includes(String(a)),
    ilike: (a, b) => new RegExp(`^${String(b).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*")}$`, "i").test(String(a ?? "")),
  };
  PRUEFEN.like = PRUEFEN.ilike;

  /** Abfrage wie bei supabase-js: verkettbar, wird beim Warten (await) ausgeführt */
  function abfrage(tabelle) {
    const filter = [];
    let art = "select", daten = null, einzeln = "", ordnen = null, grenze = Infinity, bereich = null, zaehlen = false, nurZahl = false;
    const laufen = () => {
      aufrufe.push(`${art} ${tabelle}`);
      const alle = (tabellen[tabelle] ??= []);
      if (art === "insert" || art === "upsert") {
        const neu = [daten].flat().map((z) => ({ id: crypto.randomUUID(), created_at: new Date().toISOString(), ...z }));
        alle.push(...neu);
        return { data: einzeln ? neu[0] : neu, error: null, count: neu.length, status: 201 };
      }
      let z = alle.filter((r) => filter.every((f) => f(r)));
      if (art === "update") z.forEach((r) => Object.assign(r, daten));
      if (art === "delete") tabellen[tabelle] = alle.filter((r) => !z.includes(r));
      const count = zaehlen ? z.length : null;
      if (ordnen) z = [...z].sort((a, b) => ((a[ordnen.f] > b[ordnen.f] ? 1 : a[ordnen.f] < b[ordnen.f] ? -1 : 0) * (ordnen.auf ? 1 : -1)));
      z = structuredClone(bereich ? z.slice(bereich[0], bereich[1] + 1) : z.slice(0, grenze));
      if (nurZahl) return { data: null, error: null, count };
      if (einzeln === "single" && z.length !== 1) return { data: null, error: { code: "PGRST116", message: "0 rows" }, count };
      return { data: einzeln ? z[0] ?? null : z, error: null, count, status: 200 };
    };
    const q = new Proxy({}, {
      get: (_, name) => {
        if (name === "then") return (ja, nein) => new Promise((f) => setTimeout(() => f(laufen()), 5)).then(ja, nein);
        if (name === "catch" || name === "finally") return () => q;
        return (...a) => {
          if (name === "select") { if (a[1]?.count) zaehlen = true; if (a[1]?.head) nurZahl = true; }
          else if (["insert", "upsert", "update", "delete"].includes(name)) { art = name; daten = a[0]; }
          else if (name === "single" || name === "maybeSingle") einzeln = name;
          else if (name === "order") ordnen ??= { f: a[0], auf: a[1]?.ascending !== false };
          else if (name === "limit") grenze = a[0];
          else if (name === "range") bereich = a;
          else if (name === "match") filter.push((r) => Object.entries(a[0]).every(([f, v]) => PRUEFEN.eq(r[f], v)));
          else if (name === "not") filter.push((r) => !(PRUEFEN[a[1]] ?? (() => false))(wert(r, a[0]), a[2]));
          else if (name === "or") {
            const teile = String(a[0]).split(/,(?![^(]*\))/).map((t) => /^([\w>-]+)\.(\w+)\.(.*)$/.exec(t)).filter(Boolean);
            filter.push((r) => teile.some(([, f, o, v]) => (PRUEFEN[o] ?? (() => true))(wert(r, f), v === "null" ? null : o === "in" ? v.slice(1, -1).split(",") : v)));
          } else if (PRUEFEN[name]) filter.push((r) => PRUEFEN[name](wert(r, a[0]), a[1]));
          return q;
        };
      },
    });
    return q;
  }
  const rpcRufen = (name, werte) => {
    let ein = false;
    const p = { then: (ja, nein) => new Promise((f) => setTimeout(() => {
      aufrufe.push(`rpc ${name}`);
      const e = name in rpc ? rpc[name](werte) : [];
      f(e?.__fehler ? { data: null, error: { message: e.__fehler } } : { data: ein && Array.isArray(e) ? e[0] ?? null : e, error: null });
    }, 5)).then(ja, nein) };
    p.single = p.maybeSingle = () => { ein = true; return p; };
    for (const n of ["select", "order", "limit", "eq", "abortSignal"]) p[n] = () => p;
    return p;
  };
  const kanal = (name) => {
    const k = { topic: name, state: "closed", on: () => k, subscribe: (f) => { k.state = "joined"; setTimeout(() => f?.("SUBSCRIBED"), 10); return k; }, unsubscribe: async () => "ok",
      send: async () => "ok", track: async () => "ok", untrack: async () => "ok", presenceState: () => ({}) };
    return k;
  };
  const nichts = async () => ({ data: null, error: { message: "In der Attrappe nicht möglich" } });
  const client = {
    from: abfrage, rpc: rpcRufen, channel: kanal, removeChannel: async () => "ok", removeAllChannels: async () => [], getChannels: () => [],
    realtime: { setAuth: () => {}, connect: () => {}, disconnect: () => {}, isConnected: () => true },
    functions: { invoke: nichts },
    storage: { from: () => ({ getPublicUrl: (p) => ({ data: { publicUrl: `/GSRA_Logo_ohne Hintergrund.png?${encodeURIComponent(p)}` } }), createSignedUrl: nichts, createSignedUrls: async () => ({ data: [], error: null }),
      upload: nichts, download: nichts, remove: nichts, list: async () => ({ data: [], error: null }) }) },
    auth: {
      getSession: async () => ({ data: { session: sitzung }, error: null }), getUser: async () => ({ data: { user: sitzung?.user ?? null }, error: null }),
      onAuthStateChange: (f) => { setTimeout(() => f("INITIAL_SESSION", sitzung), 0); return { data: { subscription: { unsubscribe: () => {} } } }; },
      signOut: async () => { sessionStorage.setItem("attrappe-als", "gast"); return { error: null }; }, refreshSession: async () => ({ data: { session: sitzung }, error: null }),
      signInWithPassword: nichts, signUp: nichts, updateUser: nichts, resetPasswordForEmail: nichts,
      mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: "aal1", nextLevel: "aal1" }, error: null }), listFactors: async () => ({ data: { all: [], totp: [] }, error: null }), enroll: nichts, challenge: nichts, verify: nichts, unenroll: nichts },
    },
  };
  window.__attrappe = { als, tabellen, rpc, aufrufe, client, BOESE, ID };
  window.supabase = { createClient: () => client };
})();
